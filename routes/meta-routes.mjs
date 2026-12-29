// Estadísticas de Instagram, Composio y conexión OAuth con Meta (callback, estado, testers, proveedor)
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { readAgencyDB, upsertClientMonthlyStats, saveAgencyDB, sanitizeClientForPublic } from '../agency-manager.mjs';
import { scrapeInstagramAccount } from '../instagram-account-scraper.mjs';
import { resolveBotBrowserConfig } from '../browser-profile-resolver.mjs';
import { resolveComposioApiKey, getClientInstagramConnection, fetchComposioInstagramAnalytics } from '../composio-instagram.mjs';
import {
  resolveMetaConfig, getInstagramAnalytics, applyMetaAnalyticsToClient, connectWithAuthCode
} from '../meta-instagram-api.mjs';

export function mountMetaRoutes(app, deps) {
  const {
    isIgBrowserBotsSuspended, activeBrowsers, LOCAL_GOOGLE_CLIENT_ID, normalizeCleanIgHandle, execFileAsync,
    __dirname
  } = deps;

  // ── ESTADÍSTICAS PROPIAS: BOT SCRAPER PLAYWRIGHT (IG + INSIGHTS) + CRM ──
  async function collectRobustClientInstagramStats(clientId, { preferComposio = false } = {}) {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === clientId);
    if (!client) throw new Error('Cliente no encontrado');

    const apiKey = resolveComposioApiKey(db.settings);
    const composioUserId = client.composioUserId || client.id;
    const today = new Date().toISOString().slice(0, 10);

    let metaAnalytics = null;
    let metaError = null;
    if (client.metaInstagram?.accessToken) {
      try {
        const metaCfg = resolveMetaConfig(db.settings);
        metaAnalytics = await getInstagramAnalytics({
          accessToken: client.metaInstagram.accessToken,
          igUserId: client.metaInstagram.igUserId || 'me',
          mediaLimit: 25,
          apiVersion: metaCfg.apiVersion
        });
      } catch (e) {
        metaError = e.message;
        console.warn('[STATS-META-API] Error, usando bot como respaldo:', e.message);
      }
    }

    let snapshot = null;
    let scrapeError = null;
    if (!metaAnalytics && client.igHandle) {
      if (isIgBrowserBotsSuspended('ig_browser_stats')) {
        scrapeError = metaError
          ? `Falló la API oficial de Meta (${metaError}). No se abrió el navegador porque los bots de IG en navegador están suspendidos.`
          : 'Bots de Instagram en el navegador suspendidos (sin API oficial de Meta conectada).';
      } else {
        // Respaldo con bot Playwright si Meta API no está conectada o falló.
        const cfg = resolveBotBrowserConfig(client);
        if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
        try {
          if (activeBrowsers.has(client.id)) {
            scrapeError = 'Cerrá la ventana de 🌐 Perfil IG antes de recolectar estadísticas.';
          } else {
            snapshot = await scrapeInstagramAccount({
              handle: client.igHandle,
              ...cfg,
              useMyChrome: false
            });
          }
        } catch (e) {
          scrapeError = e.message;
          console.warn('[STATS-BOT] Scrape error:', e.message);
        }
      }
    }

    let composioData = null;
    let composioError = null;
    if (!metaAnalytics && !snapshot && preferComposio && apiKey && client.composioConnected) {
      try {
        const conn = await getClientInstagramConnection({ apiKey, userId: composioUserId });
        if (conn.connected) {
          composioData = await fetchComposioInstagramAnalytics({ apiKey, userId: composioUserId, mediaLimit: 12 });
        }
      } catch (e) {
        composioError = e.message;
      }
    }

    const freshDb = readAgencyDB();
    const target = freshDb.clients.find(c => c.id === clientId);
    target.metrics = target.metrics || {};

    if (metaAnalytics) {
      applyMetaAnalyticsToClient(target, metaAnalytics);
    } else if (snapshot) {
      target.instagramSnapshot = snapshot;
      if (snapshot.bio) {
        if (!target.originalBio) target.originalBio = snapshot.bio;
        target.currentBio = snapshot.bio;
      }
      if (snapshot.profilePicUrl) target.profilePicUrl = snapshot.profilePicUrl;
      if (Number.isFinite(snapshot.followers)) {
        if (!(target.metrics.followersStart > 0)) target.metrics.followersStart = snapshot.followers;
        target.metrics.followers = snapshot.followers;
      }
      if (Number.isFinite(snapshot.postsTotal)) target.metrics.igPostsTotal = snapshot.postsTotal;
      if (snapshot.isLoggedIn || snapshot.followers !== null || snapshot.postsTotal !== null) {
        target.igConnected = true;
        if (target.status === 'pending_setup') target.status = 'active';
      }
      if (snapshot.insights?.account) {
        const acc = snapshot.insights.account;
        if (acc.reach28d > 0) target.metrics.reachMonthly = acc.reach28d;
        let eng = Number(acc.engagementRate || 0);
        if (!eng && Number(acc.followers || snapshot.followers || 0) > 0) {
          const f = Number(acc.followers || snapshot.followers);
          const inter = Number(acc.totalInteractions28d || acc.accountsEngaged28d || 0);
          if (inter > 0) eng = Number(((inter / f) * 100).toFixed(2));
        }
        if (eng > 0) target.metrics.engagementRate = eng;
        target.igAnalytics = {
          ...snapshot.insights,
          account: { ...acc, engagementRate: eng || acc.engagementRate || 0 },
          dmSalesCount: target.metrics.dmSalesCount || 0,
          postsPublishedInternal: (target.posts || []).filter(p => p.status === 'published').length
        };
      }
    } else if (target.instagramSnapshot?.insights?.account) {
      const acc = target.instagramSnapshot.insights.account;
      if (acc.reach28d > 0) target.metrics.reachMonthly = acc.reach28d;
      let eng = Number(acc.engagementRate || 0);
      if (!eng && Number(acc.followers || target.metrics.followers || 0) > 0) {
        const f = Number(acc.followers || target.metrics.followers);
        const inter = Number(acc.totalInteractions28d || acc.accountsEngaged28d || 0);
        if (inter > 0) eng = Number(((inter / f) * 100).toFixed(2));
      }
      if (eng > 0) target.metrics.engagementRate = eng;
      target.igAnalytics = {
        ...target.instagramSnapshot.insights,
        account: { ...acc, engagementRate: eng || acc.engagementRate || 0 },
        dmSalesCount: target.metrics.dmSalesCount || 0,
        postsPublishedInternal: (target.posts || []).filter(p => p.status === 'published').length
      };
    }

    const sourceLabel = metaAnalytics
      ? 'Meta Instagram API'
      : ((snapshot || target.instagramSnapshot) ? 'Bot Scraper IG (Playwright Local)' : 'Gestor Interno');

    const entry = {
      date: today,
      followers: target.metrics.followers || 0,
      postsPublished: (target.posts || []).filter(p => p.status === 'published').length,
      dmSalesCount: target.metrics.dmSalesCount || 0,
      reachMonthly: target.metrics.reachMonthly || 0,
      engagementRate: target.metrics.engagementRate || 0,
      source: sourceLabel,
      collectedAt: new Date().toISOString()
    };

    target.statsHistory = Array.isArray(target.statsHistory) ? target.statsHistory : [];
    const idx = target.statsHistory.findIndex(s => s.date === today);
    if (idx >= 0) target.statsHistory[idx] = entry;
    else target.statsHistory.unshift(entry);
    target.statsHistory = target.statsHistory.slice(0, 30);
    upsertClientMonthlyStats(target, {
      followersEnd: target.metrics.followers || 0,
      postsPublished: entry.postsPublished,
      dmSalesCount: entry.dmSalesCount,
      reachMonthly: target.metrics.reachMonthly || 0,
      engagementRate: target.metrics.engagementRate || 0
    });

    saveAgencyDB(freshDb);
    return {
      entry,
      statsHistory: target.statsHistory,
      monthlyStats: target.monthlyStats,
      snapshot: target.instagramSnapshot,
      igAnalytics: target.igAnalytics || null,
      scrapeError,
      client: sanitizeClientForPublic(target)
    };
  }

  // ── COMPOSIO CONFIGURACIÓN & CONEXIÓN INSTAGRAM ────────────────────────
  app.get('/api/agency/admin/composio/status', (req, res) => {
    const db = readAgencyDB();
    const apiKey = resolveComposioApiKey(db.settings);
    const masked = apiKey ? `${apiKey.slice(0, 6)}…${apiKey.slice(-4)}` : '';
    res.json({
      success: true,
      configured: Boolean(apiKey),
      apiKeyMasked: masked,
      authConfigId: db.settings?.composioAuthConfigId || '',
      googleClientId: LOCAL_GOOGLE_CLIENT_ID(db)
    });
  });

  app.put('/api/agency/admin/composio/config', (req, res) => {
    const db = readAgencyDB();
    db.settings = db.settings || {};
    if (req.body?.composioApiKey !== undefined) {
      const k = String(req.body.composioApiKey || '').trim();
      if (k && !k.includes('…')) db.settings.composioApiKey = k;
      else if (k === '') delete db.settings.composioApiKey;
    }
    if (req.body?.composioAuthConfigId !== undefined) {
      db.settings.composioAuthConfigId = String(req.body.composioAuthConfigId || '').trim();
    }
    if (req.body?.googleClientId !== undefined) {
      const g = String(req.body.googleClientId || '').trim();
      if (g) db.settings.googleClientId = g;
      else delete db.settings.googleClientId;
    }
    saveAgencyDB(db);
    const activeKey = resolveComposioApiKey(db.settings);
    res.json({
      success: true,
      configured: Boolean(activeKey),
      apiKeyMasked: activeKey ? `${activeKey.slice(0, 6)}…${activeKey.slice(-4)}` : '',
      authConfigId: db.settings?.composioAuthConfigId || '',
      googleClientId: LOCAL_GOOGLE_CLIENT_ID(db)
    });
  });

  function metaOAuthRedirectUri(req) {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    return String(process.env.META_REDIRECT_URI || `${forwardedProto}://${req.get('host')}/api/agency/meta/callback`).trim();
  }

  function signMetaOAuthState(payload) {
    const secret = String(process.env.ADMIN_SESSION_SECRET || 'karen-meta-local-state');
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
    return `${data}.${sig}`;
  }

  function verifyMetaOAuthState(stateStr) {
    const secret = String(process.env.ADMIN_SESSION_SECRET || 'karen-meta-local-state');
    const [data, sig] = String(stateStr || '').split('.');
    if (!data || !sig) return null;
    const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url');
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    try {
      const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
      if (!parsed?.clientId || (parsed.exp && Date.now() > Number(parsed.exp))) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  app.get('/api/agency/meta/callback', async (req, res) => {
    try {
      const { code, state, error, error_description } = req.query;
      if (error) return res.status(400).send(`Error de autorización en Meta: ${String(error_description || error)}`);
      const parsedState = verifyMetaOAuthState(state);
      if (!parsedState || !code) return res.status(400).send('Falta el código OAuth o el estado es inválido/expirado.');
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === parsedState.clientId);
      if (!client) return res.status(404).send('Cliente no encontrado.');
      const meta = resolveMetaConfig(db.settings);
      const conn = await connectWithAuthCode({
        appId: meta.appId,
        appSecret: meta.appSecret,
        redirectUri: metaOAuthRedirectUri(req),
        code: String(code),
        apiVersion: meta.apiVersion
      });
      const nowIso = new Date().toISOString();
      client.metaInstagram = { ...conn, connectedAt: nowIso };
      client.metaInstagramConnected = true;
      delete client.metaInstagramDisconnectedAt;
      client.igPublishMode = 'api';
      client.igPublishModeUpdatedAt = nowIso;
      client.igApiProvider = 'meta';
      client.igApiProviderUpdatedAt = nowIso;
      if (!client.igHandle && conn.username) client.igHandle = `@${conn.username}`;
      saveAgencyDB(db);
      const target = /^https?:\/\/|^\//i.test(parsedState.returnUrl || '') ? parsedState.returnUrl : '/';
      const sep = target.includes('?') ? '&' : '?';
      return res.redirect(`${target}${sep}meta_ig=connected`);
    } catch (err) {
      return res.status(500).send(`No se pudo completar la conexión con Instagram: ${err.message}`);
    }
  });

  app.get('/api/agency/admin/clients/:id/meta/status', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const meta = resolveMetaConfig(db.settings);
      const hasAccessToken = Boolean(client.metaInstagram?.accessToken);
      res.json({
        success: true,
        configured: Boolean(meta.appId && meta.appSecret),
        appId: meta.appId || null,
        connected: Boolean(hasAccessToken || client.metaInstagramConnected),
        hasAccessToken,
        username: client.metaInstagram?.username || client.metaInstagramUsername || null,
        igUserId: client.metaInstagram?.igUserId || client.metaInstagramId || null,
        accountType: client.metaInstagram?.accountType || null,
        expiresAt: client.metaInstagram?.expiresAt || client.metaInstagramExpiresAt || null,
        connectedAt: client.metaInstagram?.connectedAt || null,
        apiProvider: client.igApiProvider || 'auto',
        disconnectedAt: client.metaInstagramDisconnectedAt || null,
        metaTester: client.metaTester || null
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/agency/admin/clients/:id/meta/tester-status', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const status = String(req.body?.status || 'invited').trim();
      const handle = String(req.body?.handle || client.igHandle || '').replace(/^@+/, '').trim();
      client.metaTester = {
        status,
        handle,
        invitedAt: req.body?.invitedAt || new Date().toISOString()
      };
      saveAgencyDB(db);
      res.json({ success: true, metaTester: client.metaTester });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  async function inviteMetaTesterForClient(clientId, { handle = '', force = false } = {}) {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === clientId);
    if (!client) return { ok: false, notFound: true, error: 'Cliente no encontrado' };
    const cleanHandle = normalizeCleanIgHandle(handle || client.igHandle || '');
    if (!cleanHandle) {
      return { ok: false, status: 400, error: 'Falta el usuario de Instagram (@handle) del cliente.' };
    }
    const ob = client.metaOnboarding || {};
    const lastTs = ob.lastInviteAttemptAt ? Date.parse(ob.lastInviteAttemptAt) : 0;
    if (!force && ob.lastInviteHandle && ob.lastInviteHandle.toLowerCase() === cleanHandle.toLowerCase() && ob.lastInviteError && lastTs && Date.now() - lastTs < 30 * 60_000) {
      return { ok: false, skipped: true, reason: 'cooldown', error: ob.lastInviteError };
    }
    const metaAppDashboardId = String(process.env.META_DASHBOARD_APP_ID || '774728925442791').trim();
    const metaBusinessId = String(process.env.META_BUSINESS_ID || '153289686011783').trim();
    try {
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [
          path.join(__dirname, 'meta-tester-bot.mjs'),
          `--handle=${cleanHandle}`,
          `--app-id=${metaAppDashboardId}`,
          `--business-id=${metaBusinessId}`
        ],
        { cwd: __dirname, timeout: 120_000 }
      );
      const line = String(stdout || '').split(/\r?\n/).find((l) => l.startsWith('META_TESTER_RESULT:'));
      let result = null;
      if (line) {
        try { result = JSON.parse(line.slice('META_TESTER_RESULT:'.length)); } catch {}
      }
      if (!line || !result?.ok || !result?.verified) {
        const errMsg = 'El bot no pudo confirmar en Meta que la invitación haya quedado registrada en Evaluadores de Instagram.';
        const fdb = readAgencyDB();
        const fc = fdb.clients.find(c => c.id === clientId);
        if (fc) {
          fc.metaOnboarding = { ...(fc.metaOnboarding || {}), lastInviteAttemptAt: new Date().toISOString(), lastInviteHandle: cleanHandle, lastInviteError: errMsg };
          saveAgencyDB(fdb);
        }
        return { ok: false, status: 500, error: errMsg, logs: [stdout, stderr].filter(Boolean).join('\n') };
      }
      const freshDb = readAgencyDB();
      const freshClient = freshDb.clients.find(c => c.id === clientId);
      if (freshClient) {
        freshClient.metaTester = {
          status: result.status || 'invited',
          handle: cleanHandle,
          invitedAt: new Date().toISOString(),
          verified: true,
          pending: Boolean(result.pending),
          evidence: result.evidence || ''
        };
        freshClient.metaOnboarding = {
          ...(freshClient.metaOnboarding || {}),
          lastInviteAttemptAt: new Date().toISOString(),
          lastInviteHandle: cleanHandle,
          lastInviteError: ''
        };
        saveAgencyDB(freshDb);
      }
      return { ok: true, result, metaTester: freshClient?.metaTester || null, logs: [stdout, stderr].filter(Boolean).join('\n') };
    } catch (err) {
      const errMsg = String(err?.stderr || err?.message || 'Falló el bot de invitación en Meta.').slice(0, 500);
      const fdb = readAgencyDB();
      const fc = fdb.clients.find(c => c.id === clientId);
      if (fc) {
        fc.metaOnboarding = { ...(fc.metaOnboarding || {}), lastInviteAttemptAt: new Date().toISOString(), lastInviteHandle: cleanHandle, lastInviteError: errMsg };
        saveAgencyDB(fdb);
      }
      return { ok: false, status: 500, error: errMsg };
    }
  }

  app.post('/api/agency/admin/clients/:id/meta/invite-tester', async (req, res) => {
    const out = await inviteMetaTesterForClient(req.params.id, { handle: req.body?.handle || '', force: true });
    if (out.notFound) return res.status(404).json({ success: false, error: out.error });
    if (!out.ok) return res.status(out.status || 500).json({ success: false, error: out.error });
    res.json({ success: true, result: out.result, metaTester: out.metaTester, logs: out.logs });
  });

  app.delete('/api/agency/admin/clients/:id/meta/disconnect', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      delete client.metaInstagram;
      delete client.metaInstagramUsername;
      delete client.metaInstagramId;
      delete client.metaInstagramExpiresAt;
      client.metaInstagramConnected = false;
      client.metaInstagramDisconnectedAt = new Date().toISOString();
      saveAgencyDB(db);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/agency/admin/clients/:id/ig-api-provider', (req, res) => {
    try {
      const provider = String(req.body?.provider || 'auto').toLowerCase();
      if (!['auto', 'meta', 'composio'].includes(provider)) {
        return res.status(400).json({ success: false, error: 'Proveedor inválido (auto | meta | composio).' });
      }
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      client.igApiProvider = provider;
      client.igApiProviderUpdatedAt = new Date().toISOString();
      saveAgencyDB(db);
      res.json({ success: true, provider });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/meta/switch-all-to-api', (req, res) => {
    try {
      const db = readAgencyDB();
      const nowIso = new Date().toISOString();
      let updated = 0;
      for (const c of db.clients || []) {
        c.igPublishMode = 'api';
        c.igPublishModeUpdatedAt = nowIso;
        c.igApiProvider = 'meta';
        c.igApiProviderUpdatedAt = nowIso;
        updated++;
      }
      saveAgencyDB(db);
      res.json({ success: true, updated });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
  return { collectRobustClientInstagramStats, signMetaOAuthState, metaOAuthRedirectUri, inviteMetaTesterForClient, verifyMetaOAuthState };
}
