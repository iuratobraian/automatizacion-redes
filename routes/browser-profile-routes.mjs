// Perfiles de navegador por cliente (conectar, verificar, lanzar) y TikTok
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { openClientChromeProfile } from '../chrome-profiles.mjs';
import { readAgencyDB, saveAgencyDB, sanitizeClientForPublic, computeClientBotConfig } from '../agency-manager.mjs';
import { scrapeInstagramAccount } from '../instagram-account-scraper.mjs';
import {
  listAvailableBrowserProfiles, resolveClientBrowserConfig, verifyInstagramSessionInProfile,
  connectInstagramWithObserverBot
} from '../browser-profile-resolver.mjs';

export function mountBrowserProfileRoutes(app, deps) {
  const {
    activeBrowsers, activeProcesses, appendLog, startProvision, collectRobustClientInstagramStats,
    isIgBrowserBotsSuspended, tiktokSessionFileFor, __dirname, markTikTokConnection, tiktokSessionFileHasLogin,
    spawnTikTokBot, spawnTikTokPublisherForPost
  } = deps;

  // ── 4. ISOLATED & SYSTEM BROWSER PROFILE LAUNCHER & LOCAL BOTS ─────────
  app.get('/api/agency/admin/browser-profiles', (req, res) => {
    const db = readAgencyDB();
    const discovered = listAvailableBrowserProfiles();
    const assignedMap = {};
    for (const c of db.clients || []) {
      const cfg = resolveClientBrowserConfig(c);
      assignedMap[c.id] = {
        clientId: c.id,
        businessName: c.businessName,
        igHandle: c.igHandle,
        igConnected: Boolean(c.igConnected),
        loggedInAs: c.loggedInAs || null,
        profileDir: cfg.profileDir,
        profileName: cfg.profileName || 'Default',
        executablePath: cfg.executablePath || ''
      };
    }
    res.json({ success: true, profiles: discovered, clientAssignments: assignedMap });
  });

  app.put('/api/agency/admin/clients/:id/browser-profile', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { browserProfileDir, browserProfileName, browserExecutable, resetToIsolated } = req.body || {};
    if (resetToIsolated) {
      client.browserProfileDir = `.agent/browser-profiles/${client.id}`;
      client.browserProfileName = '';
      client.browserExecutable = '';
    } else {
      if (browserProfileDir !== undefined) client.browserProfileDir = String(browserProfileDir).trim();
      if (browserProfileName !== undefined) client.browserProfileName = String(browserProfileName).trim();
      if (browserExecutable !== undefined) client.browserExecutable = String(browserExecutable).trim();
    }
    saveAgencyDB(db);
    const resolved = resolveClientBrowserConfig(client);
    res.json({ success: true, client: sanitizeClientForPublic(client), resolved });
  });

  app.post('/api/agency/admin/clients/:id/browser-profile/verify', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (activeBrowsers.has(client.id)) {
      return res.status(409).json({ success: false, error: 'Cerrá primero la ventana abierta de 🌐 Perfil IG para verificar la sesión.' });
    }
    try {
      const result = await verifyInstagramSessionInProfile(client);
      const freshDb = readAgencyDB();
      const target = freshDb.clients.find(c => c.id === client.id);
      if (target) {
        target.igConnected = Boolean(result.loggedIn);
        if (result.loggedInAs) target.loggedInAs = result.loggedInAs;
        if (result.loggedIn && target.status === 'pending_setup') target.status = 'active';
        saveAgencyDB(freshDb);
      }
      res.json({ success: true, ...result, client: sanitizeClientForPublic(target) });
    } catch (err) {
      res.status(err.status === 400 ? 400 : 502).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/browser-profile/connect-bot', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (activeBrowsers.has(client.id)) {
      return res.status(409).json({ success: false, error: 'Ya hay una ventana de navegador abierta para este cliente.' });
    }

    const key = `${client.id}:connect_ig`;

    // El botón de conexión debe aprovechar la credencial cifrada ya cargada por
    // el cliente. El Bot Observador queda como fallback únicamente cuando no hay
    // credencial disponible (por ejemplo, primera configuración manual).
    if (client.igCredential?.data) {
      const procInfo = {
        pid: process.pid,
        status: 'running',
        startedAt: new Date().toISOString(),
        logs: [`🤖 Iniciando sesión automática de @${client.igHandle || client.businessName} con la clave cifrada guardada...`]
      };
      activeProcesses.set(key, procInfo);
      const appendProvisionLog = msg => appendLog(key, msg);
      const started = startProvision(client.id, { force: true, onLog: appendProvisionLog });
      if (!started.started) {
        procInfo.status = started.reason === 'en curso' ? 'running' : 'error';
        appendLog(key, `⚠️ No se pudo iniciar la conexión automática: ${started.reason}`);
        return res.json({ success: started.reason === 'en curso', started: started.reason === 'en curso', key, message: started.reason });
      }
      res.json({ success: true, started: true, key, message: 'El bot está iniciando sesión con la clave guardada.' });
      started.job.promise.then(async () => {
        if (started.job.state !== 'done') {
          procInfo.status = 'error';
          procInfo.endedAt = new Date().toISOString();
          appendLog(key, `❌ La conexión automática no terminó correctamente: ${started.job.error || 'error desconocido'}`);
          return;
        }
        procInfo.status = 'done';
        procInfo.endedAt = new Date().toISOString();
        appendLog(key, '✅ Sesión de Instagram conectada automáticamente.');
        try {
          const result = await collectRobustClientInstagramStats(client.id, { preferComposio: false });
          appendLog(key, `✅ Estadísticas guardadas: ${result.entry?.followers ?? '?'} seguidores.`);
        } catch (err) {
          appendLog(key, `⚠️ Sesión conectada, pero no se pudieron recolectar estadísticas: ${err.message}`);
        }
      }).catch(() => {});
      return;
    }

    activeBrowsers.set(client.id, { status: 'connecting', startedAt: new Date().toISOString() });
    activeProcesses.set(key, {
      pid: process.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🧑‍💻 Conectando @${client.igHandle || client.businessName} en tu Chrome (sin clave guardada: iniciá sesión a mano en la pestaña de Instagram)...`]
    });

    res.json({ success: true, started: true, key, message: 'Abrí Instagram en tu Chrome: iniciá sesión con la cuenta del cliente (Más → Cambiar de cuenta → Iniciar sesión en una cuenta).' });

    (async () => {
      let shouldAutoScrape = false;
      try {
        const result = await connectInstagramWithObserverBot(client, {
          onLog: (msg) => appendLog(key, msg)
        });
        const freshDb = readAgencyDB();
        const target = freshDb.clients.find(c => c.id === client.id);
        if (target) {
          target.igConnected = Boolean(result.loggedIn);
          if (result.loggedInAs) target.loggedInAs = result.loggedInAs;
          target.igSessionMatches = Boolean(result.matchesExpected);
          if (result.profileDir) target.browserProfileDir = result.profileDir;
          if (result.profileName) target.browserProfileName = result.profileName;
          target.igSessionVerifiedAt = new Date().toISOString();
          if (result.loggedIn && target.status === 'pending_setup') target.status = 'active';
          saveAgencyDB(freshDb);
          shouldAutoScrape = Boolean(result.loggedIn && target.igHandle);
        }
        activeBrowsers.delete(client.id);

        if (shouldAutoScrape && !isIgBrowserBotsSuspended()) {
          try {
            appendLog(key, `🔍 Recolectando automáticamente perfil, bio original y stats de @${client.igHandle}...`);
            const cfg = resolveClientBrowserConfig(target);
            const snapshot = await scrapeInstagramAccount({
              handle: target.igHandle,
              ...cfg,
              useMyChrome: target.igPublishMode === 'chrome' || Boolean(target.chromeProfile?.loggedInAt && !target.botBrowserProfile?.loggedInAt)
            });
            const db2 = readAgencyDB();
            const t2 = db2.clients.find(c => c.id === client.id);
            if (t2 && snapshot) {
              t2.instagramSnapshot = snapshot;
              if (snapshot.bio) {
                if (!t2.originalBio) t2.originalBio = snapshot.bio;
                t2.currentBio = snapshot.bio;
              }
              if (snapshot.profilePicUrl) t2.profilePicUrl = snapshot.profilePicUrl;
              t2.metrics = t2.metrics || {};
              if (Number.isFinite(snapshot.followers)) {
                if (!(t2.metrics.followersStart > 0)) t2.metrics.followersStart = snapshot.followers;
                t2.metrics.followers = snapshot.followers;
              }
              if (Number.isFinite(snapshot.postsTotal)) t2.metrics.igPostsTotal = snapshot.postsTotal;
              if (Array.isArray(snapshot.visiblePosts) && snapshot.visiblePosts.length) {
                t2.posts = Array.isArray(t2.posts) ? t2.posts : [];
                const deletedSet = new Set((t2.deletedPostIds || []).map(x => String(x || '').replace(/\/+$/, '')));
                for (const vp of snapshot.visiblePosts) {
                  if (!vp?.url || !vp?.mediaUrl) continue;
                  const cleanUrl = vp.url.replace(/\/+$/, '') + '/';
                  if (deletedSet.has(cleanUrl.replace(/\/+$/, '')) || deletedSet.has(cleanUrl)) continue;
                  const existing = t2.posts.find(p => (p.igPostUrl || '').replace(/\/+$/, '') + '/' === cleanUrl);
                  if (!existing) {
                    t2.posts.push({
                      id: `ig_${Buffer.from(cleanUrl).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(-10)}`,
                      type: vp.type || 'feed',
                      title: (vp.caption || 'Publicación IG').slice(0, 60),
                      caption: vp.caption || '',
                      mediaUrl: vp.mediaUrl,
                      igPostUrl: cleanUrl,
                      status: 'published',
                      publishedAt: snapshot.scrapedAt || new Date().toISOString(),
                      importedFromIg: true
                    });
                  }
                }
              }
              saveAgencyDB(db2);
              appendLog(key, `✅ Recolección automática lista: ${snapshot.followers ?? '?'} seg. · ${snapshot.postsTotal ?? '?'} posts${snapshot.bio ? ' · Bio original guardada' : ''}.`);
            }
          } catch (scrapeErr) {
            appendLog(key, `⚠️ Conexión OK, pero la recolección automática falló: ${scrapeErr.message}`);
          }
        }

        const proc = activeProcesses.get(key);
        if (proc) {
          proc.status = result.ok ? 'done' : 'error';
          proc.endedAt = new Date().toISOString();
          if (!result.ok && result.error) appendLog(key, `❌ ${result.error}`);
        }
      } catch (err) {
        appendLog(key, `❌ Error en Bot Observador: ${err.message}`);
        const proc = activeProcesses.get(key);
        if (proc) {
          proc.status = 'error';
          proc.endedAt = new Date().toISOString();
        }
      } finally {
        activeBrowsers.delete(client.id);
      }
    })();
  });

  app.put('/api/agency/admin/clients/:id/posts/:postId/ad-status', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    post.isAdActive = Boolean(req.body?.isAdActive);
    if (req.body?.adNote !== undefined) post.adNote = String(req.body.adNote || '').slice(0, 200);
    post.adUpdatedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, post, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/browser-profile/launch', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    // platform: 'instagram' (por defecto) | 'tiktok' — misma ventana/perfil, distinta red y archivo de sesión
    const platform = req.body?.platform === 'tiktok' ? 'tiktok' : 'instagram';
    const isTikTok = platform === 'tiktok';
    const cfg = resolveClientBrowserConfig(client);
    const profileDir = cfg.profileDir;
    if (!fs.existsSync(profileDir)) fs.mkdirSync(profileDir, { recursive: true });
    const sessionOut = isTikTok ? tiktokSessionFileFor(client) : cfg.sessionFile;
    const startUrl = isTikTok ? 'https://www.tiktok.com/login' : 'https://www.instagram.com/';

    // Instagram abre el perfil real de Google Chrome dedicado al cliente (KS-<usuario>, sin navegador bot).
    if (!isTikTok) {
      if (!client.igHandle) return res.status(400).json({ success: false, error: 'El cliente no tiene @usuario de Instagram.' });
      try {
        const r = openClientChromeProfile(client, { force: true, manual: true });
        client.chromeProfile = { ...(client.chromeProfile || {}), name: r.profile, createdAt: client.chromeProfile?.createdAt || new Date().toISOString() };
        saveAgencyDB(db);
        return res.json({ success: true, profile: r.profile, message: `Abrí el perfil real de Google Chrome "${r.profile}" para @${String(client.igHandle).replace(/^@/, '')} (sin navegador bot).` });
      } catch (err) {
        return res.status(err.status || 500).json({ success: false, error: err.message });
      }
    }

    if (activeBrowsers.has(client.id)) {
      return res.json({ success: true, message: `El perfil de @${client.igHandle} ya está abierto en tu PC. Cerralo y volvé a intentar para abrir ${isTikTok ? 'TikTok' : 'Instagram'}.` });
    }

    activeBrowsers.set(client.id, { status: 'open', startedAt: new Date().toISOString() });

    const launchArgs = ['--disable-blink-features=AutomationControlled'];
    if (cfg.profileName) launchArgs.push(`--profile-directory=${cfg.profileName}`);
    const launchOpts = {
      headless: false,
      viewport: { width: 1280, height: 820 },
      args: launchArgs
    };
    if (cfg.executablePath && fs.existsSync(cfg.executablePath)) {
      launchOpts.executablePath = cfg.executablePath;
    }

    // Lanzar Playwright con perfil persistente (aislado o perfil asignado) en segundo plano
    const runnerScript = `
      import { chromium } from 'playwright';
      const context = await chromium.launchPersistentContext(${JSON.stringify(profileDir)}, ${JSON.stringify(launchOpts)});
      const page = context.pages()[0] || await context.newPage();
      await page.goto(${JSON.stringify(startUrl)}, { waitUntil: 'domcontentloaded' }).catch(() => {});
      context.on('close', async () => {
        try { await context.storageState({ path: ${JSON.stringify(sessionOut)} }); } catch {}
        process.exit(0);
      });
      setInterval(async () => {
        try { await context.storageState({ path: ${JSON.stringify(sessionOut)} }); } catch {}
      }, 10000);
    `;

    const child = spawn('node', ['--input-type=module', '-e', runnerScript], { cwd: __dirname });
    const key = `${client.id}:browser_profile`;
    activeProcesses.set(key, {
      pid: child.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🌐 Perfil abierto para @${client.igHandle}: ${profileDir}${cfg.profileName ? ` (${cfg.profileName})` : ''}`]
    });

    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', () => {
      activeBrowsers.delete(client.id);
      const proc = activeProcesses.get(key);
      if (proc) {
        proc.status = 'completed';
        appendLog(key, 'Perfil cerrado y sesión guardada.');
      }
      if (isTikTok) {
        markTikTokConnection(client.id, tiktokSessionFileHasLogin(sessionOut));
        return;
      }
      if (fs.existsSync(sessionOut)) {
        const freshDb = readAgencyDB();
        const c = freshDb.clients.find(x => x.id === client.id);
        if (c) {
          c.igConnected = true;
          c.status = 'active';
          saveAgencyDB(freshDb);
        }
      }
    });

    res.json({
      success: true,
      platform,
      message: `Perfil abierto para @${client.igHandle} (${cfg.profileName || path.basename(profileDir)}). Iniciá sesión en ${isTikTok ? 'TikTok' : 'Instagram'} y al cerrar la ventana se guardará automáticamente.`,
      profileDir,
      profileName: cfg.profileName || 'Default'
    });
  });

  // TikTok: estado de la sesión guardada (rápido, sin abrir navegador)
  app.get('/api/agency/admin/clients/:id/tiktok/status', (req, res) => {
    const client = readAgencyDB().clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const file = tiktokSessionFileFor(client);
    res.json({
      success: true,
      hasSavedSession: tiktokSessionFileHasLogin(file),
      connected: Boolean(client.socialAccounts?.tiktok?.connected),
      checkedAt: client.socialAccounts?.tiktok?.checkedAt || null,
      running: ['check', 'publish'].filter(m => activeProcesses.get(`${client.id}:tiktok_${m}`)?.status === 'running')
    });
  });

  // TikTok: verificar en vivo si el perfil tiene sesión iniciada (abre el navegador oculto)
  app.post('/api/agency/admin/clients/:id/tiktok/verify', (req, res) => {
    const client = readAgencyDB().clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (activeBrowsers.has(client.id)) {
      return res.status(409).json({ success: false, error: 'Cerrá primero la ventana abierta del perfil para verificar TikTok.' });
    }
    let answered = false;
    const started = spawnTikTokBot(client, {
      mode: 'check',
      onDone: code => {
        if (answered) return;
        answered = true;
        res.json({
          success: true,
          loggedIn: code === 0,
          message: code === 0 ? 'Sesión de TikTok activa y guardada.' : (code === 2 ? 'No hay sesión de TikTok. Usá "Iniciar sesión TikTok".' : 'No se pudo verificar TikTok (revisá los logs del bot).')
        });
      }
    });
    if (!started) {
      answered = true;
      res.status(409).json({ success: false, error: 'Ya hay un bot de TikTok corriendo para esta cuenta.' });
    }
  });

  // TikTok: publicar ya un reel (postId opcional; si no viene, el último reel con video)
  app.post('/api/agency/admin/clients/:id/tiktok/publish', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const reels = (client.posts || []).filter(p => p.type === 'reel' && p.mediaUrl && /\.(mp4|mov|webm|m4v)(\?|$)|\/video\/upload\//i.test(p.mediaUrl));
    const post = req.body?.postId ? reels.find(p => p.id === req.body.postId) : reels[0];
    if (!post) return res.status(404).json({ success: false, error: 'No hay ningún reel con video para publicar en TikTok.' });
    if (!computeClientBotConfig(client).tiktokPublisher && !req.body?.force) {
      return res.status(409).json({ success: false, error: 'La publicación en TikTok está deshabilitada para esta cuenta. Habilitala en "Bots de esta Cuenta".' });
    }
    if (!tiktokSessionFileHasLogin(tiktokSessionFileFor(client)) && !client.socialAccounts?.tiktok?.connected) {
      return res.status(409).json({ success: false, error: 'Primero iniciá sesión en TikTok para esta cuenta (Acciones → TikTok → Iniciar sesión).' });
    }
    const started = spawnTikTokPublisherForPost(client, post);
    if (!started) return res.status(409).json({ success: false, error: 'Ya hay un bot usando el perfil de esta cuenta. Esperá a que termine.' });
    saveAgencyDB(db);
    res.json({ success: true, message: `Publicando "${post.title}" en TikTok… seguí el progreso en el monitor de bots.`, postId: post.id, key: started.key });
  });
}
