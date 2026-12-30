// Prospectos de la agencia: plantillas, cuenta de la agencia, Meta Discovery y nichos
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { decryptCredential } from '../ig-credentials.mjs';
import { loginClientInChrome } from '../chrome-profiles.mjs';
import { readAgencyDB, saveAgencyDB } from '../agency-manager.mjs';
import { SHOT_FILE_RE, SHOTS_DIR as PROSPECT_SHOTS_DIR } from '../prospect-screenshots.mjs';
import {
  detectCountry, recommendServices, MESSAGE_VERSION, buildOutreachMessage, planForPanel, normalizeCustomNiche,
  nicheList
} from '../prospect-search-plan.mjs';
import { isSameLocalDay, isFollowUpDue } from '../prospect-messages.mjs';
import {
  discoveryConfig, exchangeLongLivedUserToken, listInstagramBusinessAccounts, discoverProfile,
  facebookOAuthUrl, exchangeOAuthCode
} from '../meta-business-discovery.mjs';

export function mountProspectsRoutes(app, deps) {
  const {
    activeProcesses, signMetaOAuthState, verifyMetaOAuthState
  } = deps;

  // ── PROSPECCIÓN DE LA AGENCIA: buscar negocios que necesitan marketing y escribirles por DM ──
  // Se usa UNA cuenta de cliente designada como "cuenta de la agencia" (su perfil de navegador y sesión IG).
  const AGENCY_DM_TEMPLATES = [
    'Hola {nombre}! 👋 Estuve viendo {usuario} y me gustó mucho lo que hacen{rubro}. Soy de {agencia}: ayudamos a negocios a crecer en Instagram con reels y contenido constante. ¿Te puedo pasar 2 ideas gratis para tu perfil?',
    'Hola {nombre}! Te escribo de {agencia} ✨ Vi tu cuenta{rubro} y creo que con reels pensados para tu público podrían llegar a mucha más gente. ¿Querés que te mande una idea concreta sin compromiso?',
    '¡Hola {nombre}! 🙌 Encontré {usuario} buscando emprendimientos{rubro}. En {agencia} armamos el contenido y la estrategia para que vos te ocupes del negocio. ¿Te interesa que te cuente cómo trabajamos?',
    'Hola {nombre}, ¿cómo estás? Soy de {agencia}. Me encantó tu propuesta{rubro} 💛 ¿Te gustaría recibir un mini diagnóstico gratis de tu Instagram con 3 mejoras rápidas?'
  ];
  function buildAgencyDm(prospect, agencyName) {
    const first = String(prospect.fullName || '').trim().split(/\s+/)[0];
    const nombre = first && first.length <= 18 && !/\d/.test(first) ? first : '';
    const tpl = AGENCY_DM_TEMPLATES[Math.floor(Math.random() * AGENCY_DM_TEMPLATES.length)];
    return tpl
      .replace('{nombre}', nombre).replace('Hola !', 'Hola!').replace('¡Hola !', '¡Hola!').replace('Hola ,', 'Hola,')
      .replace('{usuario}', `@${prospect.username}`)
      .replace('{rubro}', prospect.category ? ` (${String(prospect.category).toLowerCase()})` : '')
      .replace(/\{agencia\}/g, agencyName);
  }
  function agencyAccountClient(db) {
    const id = db.settings?.agencyAccountClientId;
    return id ? (db.clients || []).find(c => c.id === id) : null;
  }
  const agencyDmState = { running: false, stopRequested: false };
  // DMs enviados hoy (día LOCAL, no UTC): primer mensaje + seguimientos cuentan para el tope diario
  const countSentToday = (prospects = []) => prospects.reduce((n, p) => n + (isSameLocalDay(p.contactedAt) ? 1 : 0) + (isSameLocalDay(p.followUpSentAt) ? 1 : 0), 0);
  const AP_HOT_SCORE = 70;

  app.get('/api/agency/admin/agency-prospects', (req, res) => {
    const db = readAgencyDB();
    // Carpetas viejas (antes de Brasil, del catálogo de servicios y de los mensajes variados): se completan y se guardan
    const agencyName = db.settings?.agencyName || 'Karen Studio';
    let migrated = false;
    for (const p of db.agencyProspects || []) {
      if (!p.country) { p.country = detectCountry(p); migrated = true; }
      if (!p.services) { p.services = recommendServices(p, p.flags || {}); migrated = true; }
      if (p.messageVersion !== MESSAGE_VERSION && !p.messageEdited && ['new', 'approved'].includes(p.status)) {
        p.services = recommendServices(p, p.flags || {});
        p.message = buildOutreachMessage(p, agencyName, { variant: p.messageVariant || 0, senderName: db.settings?.agencySenderName || '' });
        p.messageVersion = MESSAGE_VERSION;
        migrated = true;
      }
    }
    if (migrated) saveAgencyDB(db);
    const prospects = db.agencyProspects || [];
    const auto = agencyProspectAutoSettings(db);
    res.json({
      success: true,
      agencyAccountClientId: db.settings?.agencyAccountClientId || '',
      dailyLimit: Number(db.settings?.agencyDmDailyLimit || 15),
      sentToday: countSentToday(prospects),
      followUpsDue: prospects.filter(p => isFollowUpDue(p)).length,
      hotNew: prospects.filter(p => p.status === 'new' && (p.score || 0) >= AP_HOT_SCORE).length,
      hotScore: AP_HOT_SCORE,
      hunting: activeProcesses.get('agency:prospect_hunt')?.status === 'running',
      dmRunning: agencyDmState.running,
      dmLog: (activeProcesses.get('agency:dm_round')?.logs || []).slice(-6),
      auto,
      plan: planForPanel(new Date(), auto.countries, db.settings?.agencyProspectNiches || []),
      runs: (db.agencyProspectRuns || []).slice(0, 14),
      prospects
    });
  });

  // ── Conectar la cuenta de la agencia en TU Chrome (Playwriter) con su clave cifrada ──
  // POST { enc? }: si viene una clave nueva (cifrada en el navegador con la llave pública de esta PC) se guarda y se usa.
  const agencyConnectJob = { state: 'idle', log: [], error: '' };
  app.post('/api/agency/admin/agency-account/connect', (req, res) => {
    const db = readAgencyDB();
    const acc = agencyAccountClient(db);
    if (!acc) return res.status(400).json({ success: false, error: 'Primero elegí la cuenta de la agencia.' });
    if (agencyConnectJob.state === 'running') return res.json({ success: true, state: 'running' });
    const enc = req.body?.enc;
    if (enc?.data) {
      acc.igCredential = { data: String(enc.data), keyId: String(enc.keyId || ''), savedAt: new Date().toISOString(), username: String(req.body?.username || acc.igHandle || '').replace(/^@/, '').slice(0, 60) };
      saveAgencyDB(db);
    }
    if (!acc.igCredential?.data) return res.status(400).json({ success: false, error: 'Cargá usuario y contraseña de la cuenta de la agencia.' });
    let cred;
    try { cred = decryptCredential(acc.igCredential); } catch (err) { return res.status(400).json({ success: false, error: err.message }); }
    Object.assign(agencyConnectJob, { state: 'running', log: [], error: '', startedAt: new Date().toISOString() });
    const log = m => { agencyConnectJob.log.push(m); if (agencyConnectJob.log.length > 30) agencyConnectJob.log.shift(); console.log(`[AGENCIA @${acc.igHandle}] ${m}`); };
    log(`🔑 Conectando @${acc.igHandle} en tu Chrome…`);
    loginClientInChrome(acc, cred, log)
      .then(() => {
        agencyConnectJob.state = 'done';
        const d = readAgencyDB();
        const c = (d.clients || []).find(x => x.id === acc.id);
        if (c) { c.chromeProfile = { ...(c.chromeProfile || {}), loggedInAt: new Date().toISOString(), lastError: '' }; saveAgencyDB(d); }
      })
      .catch(err => { agencyConnectJob.state = 'error'; agencyConnectJob.error = err.message; log('❌ ' + err.message); });
    res.json({ success: true, state: 'running' });
  });
  app.get('/api/agency/admin/agency-account/connect', (req, res) => {
    const acc = agencyAccountClient(readAgencyDB());
    res.json({ success: true, ...agencyConnectJob, handle: acc?.igHandle || '', hasCredential: Boolean(acc?.igCredential?.data), loggedInAt: acc?.chromeProfile?.loggedInAt || '' });
  });

  // ── API oficial de Meta (Facebook Login · Business Discovery): leer prospectos sin abrir el navegador ──
  function metaDiscoveryRedirectUri(req) {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    return String(process.env.META_DISCOVERY_REDIRECT_URI || `${proto}://${req.get('host')}/api/agency/meta-discovery/callback`).trim();
  }
  function metaDiscoveryPublic(db, req) {
    const c = db.settings?.metaDiscovery || {};
    return {
      connected: Boolean(discoveryConfig(db)), igUsername: c.igUsername || '', igBusinessId: c.igBusinessId || '', pageName: c.pageName || '',
      expiresAt: c.expiresAt || '', expired: Boolean(c.token && c.expiresAt && Date.parse(c.expiresAt) < Date.now()),
      appId: c.appId || '', hasAppSecret: Boolean(c.appSecret), accounts: c.accounts || [], note: c.note || '',
      redirectUri: req ? metaDiscoveryRedirectUri(req) : ''
    };
  }
  /** Guarda el token (lo alarga a 60 días si hay App Secret) y elige la cuenta de Instagram profesional. */
  async function saveMetaDiscoveryToken(token, { igBusinessId = '' } = {}) {
    const db = readAgencyDB();
    const cur = db.settings?.metaDiscovery || {};
    let finalToken = String(token).trim();
    let expiresAt = '';
    let note = '';
    if (cur.appId && cur.appSecret) {
      try { const ll = await exchangeLongLivedUserToken({ appId: cur.appId, appSecret: cur.appSecret, token: finalToken }); finalToken = ll.token; expiresAt = ll.expiresAt; }
      catch (err) { note = `No se pudo alargar el token (${err.message}): dura 1-2 horas.`; expiresAt = new Date(Date.now() + 3600_000).toISOString(); }
    } else {
      note = 'Sin App Secret el token dura 1-2 horas. Cargá App ID y App Secret para que dure 60 días.';
      expiresAt = new Date(Date.now() + 3600_000).toISOString();
    }
    const accounts = await listInstagramBusinessAccounts(finalToken);
    if (!accounts.length) throw new Error('Ese usuario de Facebook no tiene páginas con una cuenta de Instagram profesional vinculada (o faltan los permisos pages_show_list e instagram_basic).');
    const agencyHandle = String(agencyAccountClient(db)?.igHandle || '').replace(/^@/, '').toLowerCase();
    const pick = accounts.find(a => a.igBusinessId === igBusinessId) || accounts.find(a => a.igUsername.toLowerCase() === agencyHandle) || accounts[0];
    const fresh = readAgencyDB();
    fresh.settings = { ...(fresh.settings || {}), metaDiscovery: { ...(fresh.settings?.metaDiscovery || {}), token: finalToken, expiresAt, igBusinessId: pick.igBusinessId, igUsername: pick.igUsername, pageName: pick.pageName, accounts, note, connectedAt: new Date().toISOString() } };
    saveAgencyDB(fresh);
    return fresh;
  }
  app.get('/api/agency/admin/meta-discovery', (req, res) => res.json({ success: true, ...metaDiscoveryPublic(readAgencyDB(), req) }));
  app.put('/api/agency/admin/meta-discovery', async (req, res) => {
    try {
      const b = req.body || {};
      const db = readAgencyDB();
      const cur = db.settings?.metaDiscovery || {};
      const next = { ...cur };
      if (b.appId !== undefined) next.appId = String(b.appId).replace(/\D/g, '').slice(0, 30);
      if (b.appSecret) next.appSecret = String(b.appSecret).trim().slice(0, 80);
      if (b.igBusinessId && (cur.accounts || []).some(a => a.igBusinessId === b.igBusinessId)) {
        const a = cur.accounts.find(x => x.igBusinessId === b.igBusinessId);
        Object.assign(next, { igBusinessId: a.igBusinessId, igUsername: a.igUsername, pageName: a.pageName });
      }
      db.settings = { ...(db.settings || {}), metaDiscovery: next };
      saveAgencyDB(db);
      const saved = b.token ? await saveMetaDiscoveryToken(b.token, { igBusinessId: b.igBusinessId }) : db;
      res.json({ success: true, ...metaDiscoveryPublic(saved, req) });
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });
  app.delete('/api/agency/admin/meta-discovery', (req, res) => {
    const db = readAgencyDB();
    const { appId, appSecret } = db.settings?.metaDiscovery || {};
    db.settings = { ...(db.settings || {}), metaDiscovery: { appId, appSecret } };
    saveAgencyDB(db);
    res.json({ success: true, ...metaDiscoveryPublic(db, req) });
  });
  app.post('/api/agency/admin/meta-discovery/test', async (req, res) => {
    const cfg = discoveryConfig(readAgencyDB());
    if (!cfg) return res.status(400).json({ success: false, error: 'La API de Meta no está conectada (o el token venció).' });
    const username = String(req.body?.username || '').replace(/^@/, '').trim().toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(username)) return res.status(400).json({ success: false, error: 'Usuario inválido.' });
    try {
      const r = await discoverProfile({ igBusinessId: cfg.igBusinessId, token: cfg.token, username });
      res.json({ success: true, ...r });
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });
  app.get('/api/agency/admin/meta-discovery/oauth-url', (req, res) => {
    const c = readAgencyDB().settings?.metaDiscovery || {};
    if (!c.appId || !c.appSecret) return res.status(400).json({ success: false, error: 'Primero cargá App ID y App Secret de tu app de Meta.' });
    const state = signMetaOAuthState({ clientId: 'meta-discovery', exp: Date.now() + 15 * 60_000, returnUrl: String(req.query.returnUrl || '') });
    res.json({ success: true, url: facebookOAuthUrl({ appId: c.appId, redirectUri: metaDiscoveryRedirectUri(req), state }), redirectUri: metaDiscoveryRedirectUri(req) });
  });
  app.get('/api/agency/meta-discovery/callback', async (req, res) => {
    const page = (msg, ok) => res.status(ok ? 200 : 400).send(`<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;background:#0b1228;color:#eef0f8;display:grid;place-items:center;min-height:100vh;text-align:center"><div><h2>${ok ? '✅' : '⚠️'} ${msg}</h2><p>Podés cerrar esta pestaña y volver al panel.</p></div></body>`);
    try {
      const { code, state, error, error_description } = req.query;
      if (error) return page(`Meta no autorizó: ${String(error_description || error).replace(/[<>]/g, '')}`, false);
      const st = verifyMetaOAuthState(state);
      if (!st || st.clientId !== 'meta-discovery' || !code) return page('El enlace venció o es inválido. Volvé a tocar "Conectar con Facebook".', false);
      const c = readAgencyDB().settings?.metaDiscovery || {};
      const tok = await exchangeOAuthCode({ appId: c.appId, appSecret: c.appSecret, redirectUri: metaDiscoveryRedirectUri(req), code: String(code) });
      const saved = await saveMetaDiscoveryToken(tok.token);
      const info = metaDiscoveryPublic(saved);
      return page(`API de Meta conectada con @${info.igUsername}. Los prospectos ya se leen sin abrir el navegador.`, true);
    } catch (err) { return page(`No se pudo conectar: ${String(err.message).replace(/[<>]/g, '')}`, false); }
  });

  // Búsqueda automática diaria: { enabled, hour (0-23), max }
  app.put('/api/agency/admin/agency-prospects-auto', (req, res) => {
    const db = readAgencyDB();
    const cur = agencyProspectAutoSettings(db);
    const b = req.body || {};
    db.settings = { ...(db.settings || {}), agencyProspectAuto: {
      ...cur,
      ...(b.enabled !== undefined ? { enabled: Boolean(b.enabled) } : {}),
      ...(b.hour !== undefined ? { hour: Math.max(0, Math.min(23, Number(b.hour) || 0)) } : {}),
      ...(b.max !== undefined ? { max: Math.max(5, Math.min(60, Number(b.max) || 25)) } : {}),
      ...(Array.isArray(b.countries) ? { countries: b.countries.filter(c => ['AR', 'BR'].includes(c)).length ? b.countries.filter(c => ['AR', 'BR'].includes(c)) : ['AR', 'BR'] } : {})
    } };
    saveAgencyDB(db);
    res.json({ success: true, auto: agencyProspectAutoSettings(db) });
  });

  // Rubros agregados a mano: { label, keywords, hashtagsAR, hashtagsBR } → entran en la rotación diaria
  app.post('/api/agency/admin/agency-prospects-niches', (req, res) => {
    const db = readAgencyDB();
    const cur = Array.isArray(db.settings?.agencyProspectNiches) ? db.settings.agencyProspectNiches : [];
    let niche;
    try { niche = normalizeCustomNiche({ ...(req.body || {}), id: '' }); } catch (e) { return res.status(400).json({ success: false, error: e.message }); }
    if (nicheList(cur).some(n => n.id === niche.id || n.label.toLowerCase() === niche.label.toLowerCase())) return res.status(409).json({ success: false, error: 'Ese rubro ya está en la lista.' });
    if (cur.length >= 30) return res.status(400).json({ success: false, error: 'Máximo 30 rubros agregados a mano.' });
    db.settings = { ...(db.settings || {}), agencyProspectNiches: [...cur, niche] };
    saveAgencyDB(db);
    res.json({ success: true, niche });
  });

  app.delete('/api/agency/admin/agency-prospects-niches/:id', (req, res) => {
    const db = readAgencyDB();
    const cur = Array.isArray(db.settings?.agencyProspectNiches) ? db.settings.agencyProspectNiches : [];
    const next = cur.filter(n => n.id !== req.params.id);
    if (next.length === cur.length) return res.status(404).json({ success: false, error: 'Rubro no encontrado (los rubros fijos no se borran).' });
    db.settings = { ...(db.settings || {}), agencyProspectNiches: next };
    saveAgencyDB(db);
    res.json({ success: true });
  });

  // Captura de un prospecto (Instagram o web) como data URL, para verla en su carpeta del panel
  app.get('/api/agency/admin/agency-prospects-shot/:file', (req, res) => {
    const file = String(req.params.file || '');
    if (!SHOT_FILE_RE.test(file)) return res.status(400).json({ success: false, error: 'Captura inválida' });
    const full = path.join(PROSPECT_SHOTS_DIR, file);
    if (!fs.existsSync(full)) return res.status(404).json({ success: false, error: 'La captura ya no está en esta PC' });
    res.json({ success: true, dataUrl: `data:image/jpeg;base64,${fs.readFileSync(full).toString('base64')}` });
  });

  app.put('/api/agency/admin/agency-account', (req, res) => {
    const db = readAgencyDB();
    const clientId = String(req.body?.clientId || '');
    if (clientId && !(db.clients || []).some(c => c.id === clientId)) return res.status(404).json({ success: false, error: 'Cuenta no encontrada' });
    db.settings = { ...(db.settings || {}), agencyAccountClientId: clientId };
    if (req.body?.dailyLimit !== undefined) db.settings.agencyDmDailyLimit = Math.max(1, Math.min(40, Number(req.body.dailyLimit) || 15));
    if (req.body?.agencyName !== undefined) db.settings.agencyName = String(req.body.agencyName || '').slice(0, 60);
    saveAgencyDB(db);
    res.json({ success: true, agencyAccountClientId: clientId });
  });

  function agencyProspectAutoSettings(db) {
    const a = db.settings?.agencyProspectAuto || {};
    const countries = Array.isArray(a.countries) && a.countries.length ? a.countries : ['AR', 'BR'];
    return { enabled: a.enabled !== false, hour: Number.isFinite(Number(a.hour)) ? Number(a.hour) : 10, max: Number(a.max) || 25, countries, lastRunDate: a.lastRunDate || '', lastSkip: a.lastSkip || '' };
  }
  return { agencyAccountClient, agencyProspectAutoSettings, AP_HOT_SCORE, agencyDmState, countSentToday, buildAgencyDm };
}
