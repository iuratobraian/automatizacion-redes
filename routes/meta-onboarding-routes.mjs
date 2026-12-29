// Alta automática en Meta, cambio de cuenta, analíticas/publicación por Meta, Composio y perfiles de Chrome
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import path from 'path';
import { spawn } from 'child_process';
import { getCredentialPublicKey, decryptCredential } from '../ig-credentials.mjs';
import { openClientChromeProfile } from '../chrome-profiles.mjs';
import { readAgencyDB, addAdminNotification, saveAgencyDB, sanitizeClientForPublic } from '../agency-manager.mjs';
import { loginInstagramInBotBrowser } from '../browser-profile-resolver.mjs';
import { resolveComposioApiKey, getClientInstagramConnection, createInstagramAuthLink } from '../composio-instagram.mjs';
import {
  resolveMetaConfig, createInstagramOAuthUrl, refreshLongLivedToken, getInstagramAnalytics,
  getInstagramPublishingLimit, applyMetaAnalyticsToClient, publishToInstagram
} from '../meta-instagram-api.mjs';

export function mountMetaOnboardingRoutes(app, deps) {
  const {
    signMetaOAuthState, metaOAuthRedirectUri, __dirname, normalizeCleanIgHandle, isValidIgHandleFormat,
    inviteMetaTesterForClient, isIgBrowserBotsSuspended, isValidInstagramOAuthUrl,
    collectRobustClientInstagramStats, shouldPublishViaApi
  } = deps;

  app.post('/api/agency/admin/clients/:id/meta/connect', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const meta = resolveMetaConfig(db.settings);
      if (!meta.appId || !meta.appSecret) {
        return res.status(503).json({ success: false, error: 'Faltan META_APP_ID y META_APP_SECRET en .env o settings.' });
      }
      const returnUrl = String(req.body?.returnUrl || '/').slice(0, 500);
      const state = signMetaOAuthState({ clientId: client.id, returnUrl, exp: Date.now() + 15 * 60_000 });
      const redirectUrl = createInstagramOAuthUrl({ appId: meta.appId, redirectUri: metaOAuthRedirectUri(req), state });
      res.json({ success: true, redirectUrl });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ── Cambio de cuenta en tu Chrome (Más → Cambiar de cuenta) y conexión de la API de Meta con el bot ──
  const switchAccountJobs = new Map(); // clientId -> { running, startedAt, finishedAt, ok, error, log[], result, promise }
  function startSwitchAccountJob(client, { oauthUrl = '', acceptInvitesOnly = false } = {}) {
    const prev = switchAccountJobs.get(client.id);
    if (prev?.running) {
      if (prev.withMeta !== Boolean(oauthUrl) && !acceptInvitesOnly) throw Object.assign(new Error(`Ya hay un bot ${prev.withMeta ? 'conectando Meta' : 'cambiando de cuenta'} para este cliente. Esperá a que termine.`), { status: 409 });
      return prev;
    }
    const handle = String(client.igHandle || '').replace(/^@+/, '').trim();
    const job = { running: true, startedAt: new Date().toISOString(), handle, withMeta: Boolean(oauthUrl), acceptInvitesOnly: Boolean(acceptInvitesOnly), log: [], ok: null, error: '', result: null, promise: null };
    switchAccountJobs.set(client.id, job);
    const args = [path.join(__dirname, 'ig-switch-account-bot.mjs'), `--handle=${handle}`];
    if (!oauthUrl && acceptInvitesOnly) args.push('--accept-invites-only');
    const child = spawn(process.execPath, args, {
      cwd: __dirname,
      env: { ...process.env, KS_OAUTH_URL: oauthUrl },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const pending = { out: '', err: '' };
    const lineReader = (key) => (buf) => {
      const parts = (pending[key] + String(buf)).split(/\r?\n/);
      pending[key] = parts.pop() || '';
      for (const line of parts.filter(Boolean)) {
        if (line.startsWith('SWITCH_RESULT:')) { try { job.result = JSON.parse(line.slice(14)); } catch {} continue; }
        job.log.push(line.slice(0, 400));
        if (job.log.length > 60) job.log.shift();
      }
    };
    const onOut = lineReader('out');
    const onErr = lineReader('err');
    child.stdout.on('data', onOut);
    child.stderr.on('data', onErr);
    const timer = setTimeout(() => child.kill('SIGTERM'), 12 * 60_000);
    job.promise = new Promise((resolve) => {
      child.on('close', (code) => {
        clearTimeout(timer);
        if (pending.out) onOut('\n');
        if (pending.err) onErr('\n');
        job.running = false;
        job.finishedAt = new Date().toISOString();
        job.ok = code === 0 && job.result?.ok !== false;
        job.error = job.ok ? '' : (job.result?.error || job.log.filter(l => l.startsWith('❌')).pop() || `El bot terminó con código ${code}`);
        resolve(job);
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        job.running = false;
        job.finishedAt = new Date().toISOString();
        job.ok = false;
        job.error = err.message;
        resolve(job);
      });
    });
    return job;
  }

  // Orquestador automático: Invitación en Meta → Login en Chrome → Aceptación en manage_access → Autorización OAuth.
  // Serializado para que nunca choquen dos bots sobre Chrome/Playwriter al mismo tiempo.
  const metaOnboardingChain = { p: Promise.resolve() };
  const metaOnboardingNotified = new Set();
  function runAutoMetaOnboarding(clientId, { oauthUrl = '', force = false } = {}) {
    const task = metaOnboardingChain.p.catch(() => {}).then(async () => {
      let db = readAgencyDB();
      let client = (db.clients || []).find(c => c.id === clientId);
      if (!client) return { skipped: true, reason: 'no_client' };
      const st = String(client.status || '').toLowerCase();
      if (client.archived || ['paused', 'inactive', 'cancelled', 'archived'].includes(st)) return { skipped: true, reason: 'inactive' };
      if (client.id === db.settings?.agencyAccountClientId) return { skipped: true, reason: 'agency_account' };
      const handle = normalizeCleanIgHandle(client.igHandle || '');
      if (!isValidIgHandleFormat(handle)) return { skipped: true, reason: 'invalid_handle' };
      if (client.metaInstagram?.accessToken) return { skipped: true, reason: 'already_connected' };

      // Paso A: invitación automática en Meta si el handle actual todavía no fue invitado
      const testerHandle = normalizeCleanIgHandle(client.metaTester?.handle || '').toLowerCase();
      if (testerHandle !== handle.toLowerCase()) {
        const inv = await inviteMetaTesterForClient(clientId, { handle, force });
        if (!inv.ok) {
          if (!inv.skipped) {
            const notifyKey = `invite:${clientId}:${handle.toLowerCase()}`;
            if (!metaOnboardingNotified.has(notifyKey)) {
              metaOnboardingNotified.add(notifyKey);
              const fdb = readAgencyDB();
              addAdminNotification(fdb, {
                clientId,
                clientName: client.businessName || handle,
                type: 'meta_onboarding_error',
                message: `No se pudo invitar automáticamente a @${handle} en Meta: ${inv.error}`
              });
              saveAgencyDB(fdb);
            }
          }
          return { step: 'invite', ok: false, error: inv.error };
        }
        console.log(`✅ [META-ONBOARD] @${handle} invitado automáticamente en Meta.`);
      }

      // Paso B: si ya cargó la clave cifrada y todavía no conectó la API, aceptar invitación en Instagram y autorizar OAuth
      db = readAgencyDB();
      client = (db.clients || []).find(c => c.id === clientId);
      if (!client || !client.igCredential?.data || client.metaInstagram?.accessToken) {
        return { step: 'invite_done', ok: true, waitingForCredential: !client?.igCredential?.data };
      }
      if (isIgBrowserBotsSuspended()) {
        return { step: 'connect', skipped: true, reason: 'ig_browser_suspended' };
      }
      const ob = client.metaOnboarding || {};
      const sameCred = ob.lastConnectCredSavedAt && ob.lastConnectCredSavedAt === client.igCredential.savedAt;
      const lastConnectTs = ob.lastConnectAttemptAt ? Date.parse(ob.lastConnectAttemptAt) : 0;
      if (!force && sameCred && ob.lastConnectError && lastConnectTs && Date.now() - lastConnectTs < 2 * 3600_000) {
        return { step: 'connect', skipped: true, reason: 'cooldown' };
      }

      // Si ya aceptó la invitación pero no tenemos oauthUrl ni config local para OAuth, no re-correr en loop
      const meta = resolveMetaConfig(db.settings);
      let effectiveOauthUrl = isValidInstagramOAuthUrl(oauthUrl) ? String(oauthUrl).trim() : '';
      if (!effectiveOauthUrl && meta.appId && meta.appSecret) {
        const redirectUri = String(process.env.META_REDIRECT_URI || `http://127.0.0.1:${process.env.PORT || 3030}/api/agency/meta/callback`).trim();
        const state = signMetaOAuthState({ clientId: client.id, returnUrl: '/admin', exp: Date.now() + 15 * 60_000 });
        effectiveOauthUrl = createInstagramOAuthUrl({ appId: meta.appId, redirectUri, state });
      }
      if (!effectiveOauthUrl && ob.lastInviteAcceptedCredSavedAt === client.igCredential.savedAt && !force) {
        return { step: 'connect', skipped: true, reason: 'invite_already_accepted_no_oauth_url' };
      }

      // Asegurar login en Chrome primero
      const pre = startProvision(clientId);
      if (pre.started && pre.job?.promise) await pre.job.promise;
      else if (pre.reason === 'en curso' && chromeLoginJobs.get(clientId)?.promise) await chromeLoginJobs.get(clientId).promise;

      db = readAgencyDB();
      client = (db.clients || []).find(c => c.id === clientId);
      if (!client || client.metaInstagram?.accessToken) return { step: 'connect', ok: true, alreadyConnected: true };

      const job = startSwitchAccountJob(client, {
        oauthUrl: effectiveOauthUrl,
        acceptInvitesOnly: !effectiveOauthUrl
      });
      await job.promise;

      const fdb = readAgencyDB();
      const fc = (fdb.clients || []).find(c => c.id === clientId);
      if (fc) {
        const nowIso = new Date().toISOString();
        fc.metaOnboarding = {
          ...(fc.metaOnboarding || {}),
          lastConnectAttemptAt: nowIso,
          lastConnectCredSavedAt: fc.igCredential?.savedAt || '',
          lastConnectError: job.ok ? '' : (job.error || 'No se pudo completar la conexión automática.'),
          ...((job.ok && (job.result?.acceptedInvites > 0 || !effectiveOauthUrl)) ? { lastInviteAcceptedCredSavedAt: fc.igCredential?.savedAt || '' } : {})
        };
        if (job.ok && job.result?.authorized) {
          addAdminNotification(fdb, {
            clientId,
            clientName: fc.businessName || handle,
            type: 'meta_connected',
            message: `✅ @${handle} aceptó la invitación y quedó conectado automáticamente a la API oficial de Meta.`
          });
        } else if (!job.ok) {
          const errText = String(job.error || '');
          const needs2fa = /código|codigo|aprobar|verificaci|contrase|clave|password/i.test(errText);
          addAdminNotification(fdb, {
            clientId,
            clientName: fc.businessName || handle,
            type: 'meta_onboarding_error',
            message: needs2fa
              ? `⚠️ @${handle} necesita aprobación en su celular o revisar su contraseña para completar la conexión a Meta: ${errText.slice(0, 220)}`
              : `⚠️ No se pudo completar la conexión automática de @${handle} con Meta: ${errText.slice(0, 220)}`
          });
        }
        saveAgencyDB(fdb);
      }
      return { step: 'connect', ok: Boolean(job.ok), error: job.error || '', authorized: Boolean(job.result?.authorized), acceptedInvites: Number(job.result?.acceptedInvites || 0) };
    });
    metaOnboardingChain.p = task;
    return task;
  }

  app.post('/api/agency/admin/clients/:id/chrome/switch-account', (req, res) => {
    const client = readAgencyDB().clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (!client.igHandle) return res.status(400).json({ success: false, error: 'El cliente no tiene @usuario de Instagram.' });
    try { res.json({ success: true, job: startSwitchAccountJob(client) }); }
    catch (err) { res.status(err.status || 500).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/clients/:id/meta/connect-bot', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      if (!client.igHandle) return res.status(400).json({ success: false, error: 'El cliente no tiene @usuario de Instagram.' });
      const providedOauthUrl = String(req.body?.oauthUrl || '').trim();
      let oauthUrl = '';
      if (providedOauthUrl) {
        let parsedUrl = null;
        try { parsedUrl = new URL(providedOauthUrl); } catch {}
        const validOauthUrl = Boolean(
          parsedUrl &&
          parsedUrl.protocol === 'https:' &&
          parsedUrl.hostname === 'www.instagram.com' &&
          parsedUrl.pathname === '/oauth/authorize' &&
          parsedUrl.searchParams.get('client_id') &&
          parsedUrl.searchParams.get('redirect_uri') &&
          parsedUrl.searchParams.get('response_type') === 'code' &&
          providedOauthUrl.length <= 2500
        );
        if (!validOauthUrl) {
          return res.status(400).json({ success: false, error: 'oauthUrl inválido.' });
        }
        oauthUrl = providedOauthUrl;
      } else {
        const meta = resolveMetaConfig(db.settings);
        if (!meta.appId || !meta.appSecret) {
          return res.status(503).json({ success: false, error: 'Faltan META_APP_ID y META_APP_SECRET en .env o settings.' });
        }
        const returnUrl = String(req.body?.returnUrl || '/admin').slice(0, 500);
        const state = signMetaOAuthState({ clientId: client.id, returnUrl, exp: Date.now() + 15 * 60_000 });
        oauthUrl = createInstagramOAuthUrl({ appId: meta.appId, redirectUri: metaOAuthRedirectUri(req), state });
      }
      res.json({ success: true, job: startSwitchAccountJob(client, { oauthUrl }) });
    } catch (err) {
      res.status(err.status || 500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/clients/:id/chrome/switch-account', (req, res) => {
    res.json({ success: true, job: switchAccountJobs.get(req.params.id) || null });
  });

  app.post('/api/agency/admin/clients/:id/meta/refresh', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client?.metaInstagram?.accessToken) {
        return res.status(400).json({ success: false, error: 'El cliente no tiene Instagram conectado por API directa de Meta.' });
      }
      const renewed = await refreshLongLivedToken({ accessToken: client.metaInstagram.accessToken });
      client.metaInstagram.accessToken = renewed.accessToken;
      client.metaInstagram.expiresAt = renewed.expiresAt;
      client.metaInstagram.refreshedAt = new Date().toISOString();
      saveAgencyDB(db);
      res.json({ success: true, expiresAt: renewed.expiresAt });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/clients/:id/meta/analytics', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client?.metaInstagram?.accessToken) {
        return res.status(400).json({ success: false, error: 'El cliente no tiene Instagram conectado por API directa de Meta.' });
      }
      const meta = resolveMetaConfig(db.settings);
      const [analytics, limit] = await Promise.all([
        getInstagramAnalytics({ accessToken: client.metaInstagram.accessToken, igUserId: client.metaInstagram.igUserId || 'me', mediaLimit: 25, apiVersion: meta.apiVersion }),
        getInstagramPublishingLimit({ accessToken: client.metaInstagram.accessToken, igUserId: client.metaInstagram.igUserId || 'me', apiVersion: meta.apiVersion }).catch(() => null)
      ]);
      applyMetaAnalyticsToClient(client, analytics);
      saveAgencyDB(db);
      res.json({ success: true, analytics, limit, client: sanitizeClientForPublic(client) });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/meta/publish', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client?.metaInstagram?.accessToken) {
        return res.status(400).json({ success: false, error: 'El cliente no tiene Instagram conectado por API directa de Meta.' });
      }
      const meta = resolveMetaConfig(db.settings);
      const { kind = 'feed', caption = '', imageUrl = '', videoUrl = '', items = [], shareToFeed = true, coverUrl = '', thumbOffset } = req.body || {};
      const result = await publishToInstagram({
        accessToken: client.metaInstagram.accessToken,
        igUserId: client.metaInstagram.igUserId || 'me',
        kind,
        caption,
        imageUrl,
        videoUrl,
        items,
        shareToFeed,
        coverUrl,
        thumbOffset,
        apiVersion: meta.apiVersion
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/clients/:id/composio/status', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const apiKey = resolveComposioApiKey(db.settings);
      if (!apiKey) return res.json({ success: true, configured: false, connected: false, status: 'NO_API_KEY' });
      const status = await getClientInstagramConnection({ apiKey, userId: client.composioUserId || client.id });
      if (client.composioConnected !== status.connected) {
        client.composioConnected = status.connected;
        if (status.connectionId) client.composioConnectionId = status.connectionId;
        saveAgencyDB(db);
      }
      res.json({ success: true, configured: true, ...status });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/composio/connect', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const apiKey = resolveComposioApiKey(db.settings);
      if (!apiKey) {
        return res.status(400).json({ success: false, error: 'Configurá primero tu COMPOSIO_API_KEY en Ajustes de Conexiones.' });
      }
      const userId = client.composioUserId || client.id;
      const origin = `${req.protocol}://${req.get('host')}`;
      const callbackUrl = String(req.body?.callbackUrl || `${origin}/admin`);
      const auth = await createInstagramAuthLink({
        apiKey,
        userId,
        callbackUrl,
        authConfigId: db.settings?.composioAuthConfigId || undefined
      });
      client.composioUserId = userId;
      saveAgencyDB(db);
      res.json({ success: true, ...auth });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/composio/sync', async (req, res) => {
    try {
      const result = await collectRobustClientInstagramStats(req.params.id, { preferComposio: true });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(err.message === 'Cliente no encontrado' ? 404 : 500).json({ success: false, error: err.message });
    }
  });

  // Cómo publica en Instagram: 'auto' (API si está conectada), 'api' (siempre API) o 'browser' (bot de navegador)
  app.put('/api/agency/admin/clients/:id/ig-publish-mode', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    // 'browser' (navegador robot) ya no existe: se guarda como 'chrome' (tu Chrome con Playwriter).
    const asked = req.body?.mode === 'browser' ? 'chrome' : req.body?.mode;
    const mode = ['auto', 'api', 'chrome'].includes(asked) ? asked : 'auto';
    client.igPublishMode = mode;
    client.igPublishModeUpdatedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, mode, viaApi: shouldPublishViaApi(client, 'reel') });
  });

  // ── CLAVE CIFRADA + PERFIL DE CHROME POR CLIENTE ────────────────────────
  app.get('/api/agency/admin/ig-cred/public-key', (req, res) => {
    try { res.json({ success: true, ...getCredentialPublicKey() }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
  });

  app.put('/api/agency/admin/clients/:id/cross-post', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.crossPost = { facebook: req.body?.facebook === true, threads: req.body?.threads === true, answeredAt: new Date().toISOString() };
    saveAgencyDB(db);
    res.json({ success: true, crossPost: client.crossPost });
  });

  const chromeLoginJobs = new Map(); // clientId -> { state, log[], error }
  app.post('/api/agency/admin/clients/:id/chrome-profile/open', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const r = openClientChromeProfile(client, { force: true, manual: true });
      client.chromeProfile = { ...(client.chromeProfile || {}), name: r.profile, createdAt: client.chromeProfile?.createdAt || new Date().toISOString() };
      saveAgencyDB(db);
      res.json({ success: true, profile: r.profile });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
  });

  // Abre el perfil de Chrome del cliente (KS-usuario, se crea solo) e inicia sesión con su clave cifrada, usando tu Chrome real con Playwriter.
  // Un solo perfil a la vez; si falla no insiste más de 1 vez cada 6 h (salvo que el cliente cargue una clave nueva).
  const provisionChain = { p: Promise.resolve() };
  function startProvision(clientId, { force = false, onLog = null } = {}) {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === clientId);
    if (!client?.igCredential?.data) return { started: false, reason: 'sin clave' };
    // La cuenta de la agencia se conecta solo en TU Chrome (PROSPECTOS → 🔑 Conectar cuenta), nunca en el navegador bot.
    if (client.id === db.settings?.agencyAccountClientId) return { started: false, reason: 'cuenta de la agencia: se conecta en tu Chrome' };
    const running = chromeLoginJobs.get(clientId);
    if (running?.state === 'running') return { started: false, reason: 'en curso', job: running };
    const cp = client.botBrowserProfile || client.chromeProfile || {};
    const sameCred = cp.credSavedAt && cp.credSavedAt === client.igCredential.savedAt;
    if (!force) {
      if (cp.loggedInAt && sameCred) return { started: false, reason: 'ya conectado' };
      if (cp.lastError && sameCred && Date.now() - Date.parse(cp.lastAttemptAt || 0) < 6 * 3600_000) return { started: false, reason: 'falló hace poco' };
    }
    let cred;
    try { cred = decryptCredential(client.igCredential); } catch (err) { return { started: false, reason: err.message }; }
    const job = { state: 'running', log: [], error: '' };
    chromeLoginJobs.set(clientId, job);
    const writeLog = m => {
      job.log.push(m);
      if (job.log.length > 30) job.log.shift();
      if (typeof onLog === 'function') onLog(m);
      console.log(`[PERFIL ${client.igHandle}] ${m}`);
    };
    const savedAt = client.igCredential.savedAt;
    job.promise = provisionChain.p = provisionChain.p.catch(() => {}).then(() => loginInstagramInBotBrowser(client, cred, writeLog))
      .then((result) => {
        job.state = 'done';
        const d = readAgencyDB();
        const c = d.clients.find(x => x.id === clientId);
        if (c) {
          // Conectada en TU Chrome (Más → Cambiar de cuenta). Ya no se crea ni se usa un perfil de navegador bot.
          const nowIso = new Date().toISOString();
          c.chromeProfile = { ...(c.chromeProfile || {}), personal: true, loggedInAt: nowIso, credSavedAt: savedAt };
          c.botBrowserProfile = { ...(c.botBrowserProfile || {}), loggedInAt: nowIso, credSavedAt: savedAt, lastError: '', lastAttemptAt: nowIso, viaPersonalChrome: true };
          c.igConnected = true;
          if (result?.loggedInAs) c.loggedInAs = result.loggedInAs;
          if (!c.igPublishMode || c.igPublishMode === 'browser') { c.igPublishMode = 'chrome'; c.igPublishModeUpdatedAt = new Date().toISOString(); }
          if (c.status === 'pending_setup') c.status = 'active';
          saveAgencyDB(d);
        }
      }).catch(err => {
        job.state = 'error'; job.error = err.message; writeLog('❌ ' + err.message);
        const d = readAgencyDB();
        const c = d.clients.find(x => x.id === clientId);
        if (c) { c.botBrowserProfile = { ...(c.botBrowserProfile || {}), lastError: err.message, lastAttemptAt: new Date().toISOString(), credSavedAt: savedAt }; saveAgencyDB(d); }
      });
    return { started: true, job };
  }

  // El panel de admin pasa acá la clave cifrada que cargó el cliente en la nube → se crea el perfil solo.
  app.post('/api/agency/admin/clients/:id/ig-credential-sync', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const enc = req.body?.enc;
    if (!enc?.data) return res.json({ success: true, state: 'sin clave' });
    const credChanged = client.igCredential?.savedAt !== enc.savedAt || client.igCredential?.data !== enc.data;
    if (credChanged) {
      client.igCredential = enc;
      saveAgencyDB(db);
    }
    const providedOauthUrl = isValidInstagramOAuthUrl(req.body?.oauthUrl) ? String(req.body.oauthUrl).trim() : '';
    if (!client.metaInstagram?.accessToken && normalizeCleanIgHandle(client.igHandle || '')) {
      runAutoMetaOnboarding(client.id, { oauthUrl: providedOauthUrl, force: credChanged }).catch(e => console.warn('[META-ONBOARD]', e.message));
      return res.json({ success: true, state: 'onboarding_running' });
    }
    if (isIgBrowserBotsSuspended()) {
      return res.json({ success: true, state: 'suspendido' });
    }
    const r = startProvision(client.id);
    res.json({ success: true, state: r.started ? 'running' : r.reason });
  });

  app.post('/api/agency/admin/clients/:id/chrome-profile/login', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (req.body?.enc?.data) { client.igCredential = req.body.enc; saveAgencyDB(db); }
    if (!client.igCredential?.data) return res.status(400).json({ success: false, error: 'El cliente todavía no cargó su clave de Instagram.' });
    const r = startProvision(client.id, { force: true });
    res.json({ success: true, state: r.started || r.reason === 'en curso' ? 'running' : r.reason });
  });

  app.get('/api/agency/admin/clients/:id/chrome-profile/login', (req, res) => {
    const job = chromeLoginJobs.get(req.params.id);
    res.json({ success: true, ...(job || { state: 'idle', log: [] }) });
  });
  return { runAutoMetaOnboarding, startProvision, chromeLoginJobs };
}
