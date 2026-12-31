// Portal del cliente: tema, precios, presupuestos, login, Instagram y cuenta
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import { getCredentialPublicKey } from '../ig-credentials.mjs';
import {
  readAgencyDB, getEffectivePricingConfig, getEffectiveServicesCatalog, calculateQuotePrice,
  addAdminNotification, saveAgencyDB, createClientFromQuote, authenticateClient, getClientByToken,
  sanitizeClientForPublic
} from '../agency-manager.mjs';
import { discoveryConfig, discoverProfile } from '../meta-business-discovery.mjs';
import { mountReferralRoutes } from '../karen-agency-vercel/api/_shared/referrals.mjs';

export function mountClientAccountRoutes(app, deps) {
  const {
    getClientTokenFromReq, isIgBrowserBotsSuspended, isAdminToken, verifyTokenWithCloud, runAutoMetaOnboarding
  } = deps;

  // Endpoint público para fuente / tema global del sitio
  app.get('/api/agency/theme', (req, res) => {
    const db = readAgencyDB();
    res.json({
      success: true,
      fontPreset: db.settings?.fontPreset || 'classic',
      botStaggerMinutes: db.settings?.botStaggerMinutes ?? 5
    });
  });

  // ── 1. PUBLIC PORTAL & QUOTES ──────────────────────────────────────────
  app.get('/api/agency/pricing-config', (req, res) => {
    const db = readAgencyDB();
    res.json({
      success: true,
      config: getEffectivePricingConfig(db),
      services: getEffectiveServicesCatalog(db).filter(s => s.visible)
    });
  });

  app.post('/api/agency/quotes/calculate', (req, res) => {
    const db = readAgencyDB();
    const pricing = calculateQuotePrice(req.body || {}, getEffectivePricingConfig(db));
    res.json({ success: true, pricing });
  });

  app.post('/api/agency/quotes', (req, res) => {
    try {
      const payload = req.body || {};
      if (!payload.email || !payload.businessName || String(payload.password || '').length < 12) {
        return res.status(400).json({ success: false, error: 'Email, businessName y una contraseña de al menos 12 caracteres son requeridos.' });
      }
      if (payload.acceptImmediately === false) {
        const db = readAgencyDB();
        const pricing = calculateQuotePrice(payload.plan || {}, getEffectivePricingConfig(db));
        const quote = {
          id: `quo_${Date.now().toString(36)}`,
          businessName: payload.businessName,
          ...(payload.referralCode ? { referralCode: String(payload.referralCode).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) } : {}),
          email: payload.email,
          igHandle: payload.igHandle || '',
          pricing,
          status: 'pending',
          createdAt: new Date().toISOString()
        };
        db.quotes.unshift(quote);
        addAdminNotification(db, {
          clientId: null,
          clientName: payload.businessName,
          type: 'new_quote',
          message: `Nueva solicitud de presupuesto de ${payload.businessName} (US$ ${pricing.totalUSD}/mes).`
        });
        saveAgencyDB(db);
        return res.json({ success: true, quote, pricing });
      }

      // Aceptación inmediata: crea usuario, perfil aislado y objetivos
      const result = createClientFromQuote(payload);
      return res.json({ success: true, ...result });
    } catch (err) {
      console.error('[AGENCY] Error en /api/agency/quotes:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Referidos: código del cliente y a quiénes trajo (misma lógica que la nube, _shared/referrals.mjs)
  mountReferralRoutes(app, { readDB: readAgencyDB, tokenFromReq: req => getClientTokenFromReq(req) });

  // ── 2. CLIENT AUTH & PANEL ─────────────────────────────────────────────
  app.post('/api/agency/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    const auth = authenticateClient(email, password);
    if (!auth) {
      return res.status(401).json({ success: false, error: 'Credenciales inválidas / Credenciais inválidas' });
    }
    res.json({ success: true, ...auth });
  });

  app.get('/api/agency/client/instagram/credential-key', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    try {
      const key = getCredentialPublicKey();
      res.json({ success: true, available: Boolean(key.spki), ...key, saved: Boolean(client.igCredential?.data), savedAt: client.igCredential?.savedAt || null, crossPost: client.crossPost || null, publishMode: client.igPublishMode || 'auto' });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
  });

  const igHandleVerifyCache = new Map();
  const IG_HANDLE_CACHE_TTL_MS = 10 * 60_000;

  function normalizeCleanIgHandle(raw) {
    return String(raw || '').trim().replace(/^@+/, '').trim();
  }

  function isValidIgHandleFormat(raw) {
    const s = String(raw || '').trim();
    if (!s || /@/.test(s)) return false;
    if (/^\d+$/.test(s)) return false;
    if (!/^[a-zA-Z0-9._]{1,30}$/.test(s)) return false;
    if (s.startsWith('.') || s.endsWith('.') || s.includes('..')) return false;
    return true;
  }

  function canClientPublishOrAutomate(client, { forPublishing = false } = {}) {
    const hasApi = Boolean(client?.metaInstagram?.accessToken || client?.metaInstagramConnected || client?.composioConnected);
    const hasCred = Boolean(client?.igCredential?.data);
    if (!client || !normalizeCleanIgHandle(client.igHandle) || (!hasApi && !hasCred)) {
      return { ready: false, reason: 'Sin API oficial conectada ni clave de Instagram cargada' };
    }
    if (forPublishing && (isIgBrowserBotsSuspended() || (client.igPublishMode || 'auto') === 'api') && !hasApi) {
      return { ready: false, reason: 'API oficial de Meta pendiente de conexión' };
    }
    return { ready: true, reason: '' };
  }

  function isValidInstagramOAuthUrl(rawUrl) {
    const s = String(rawUrl || '').trim();
    if (!s || s.length > 2500) return false;
    try {
      const parsed = new URL(s);
      return Boolean(
        parsed.protocol === 'https:' &&
        parsed.hostname === 'www.instagram.com' &&
        parsed.pathname === '/oauth/authorize' &&
        parsed.searchParams.get('client_id') &&
        parsed.searchParams.get('redirect_uri') &&
        parsed.searchParams.get('response_type') === 'code'
      );
    } catch {
      return false;
    }
  }

  function decodeHtmlEntitiesBasic(str) {
    return String(str || '')
      .replace(/&#0*64;|&#x0*40;/gi, '@')
      .replace(/&#x2022;|&#8226;/gi, '•')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#0*39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
  }

  function parseIgProfileFromHtml(html, clean) {
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const handleRe = new RegExp(`\\(@${escaped}\\)`, 'i');
    const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(html);
    const ogTitleMatch = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html)
      || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i.exec(html);
    const candidates = [titleMatch?.[1], ogTitleMatch?.[1]].filter(Boolean).map(decodeHtmlEntitiesBasic);
    for (const text of candidates) {
      if (handleRe.test(text)) {
        const fullName = text.split(/\s*\(@/i)[0].trim();
        return { validFormat: true, exists: true, username: clean, fullName, verifiedVia: 'ig_html' };
      }
    }
    const ogUrlMatch = /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i.exec(html)
      || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:url["']/i.exec(html);
    if (ogUrlMatch?.[1] && new RegExp(`^https?://(?:www\\.)?instagram\\.com/${escaped}/?(?:[?#]|$)`, 'i').test(decodeHtmlEntitiesBasic(ogUrlMatch[1]).trim())) {
      return { validFormat: true, exists: true, username: clean, fullName: '', verifiedVia: 'ig_html' };
    }
    return null;
  }

  async function verifyInstagramHandle(rawHandle, { db = null } = {}) {
    const clean = normalizeCleanIgHandle(rawHandle);
    if (!isValidIgHandleFormat(clean)) {
      return {
        validFormat: false,
        exists: false,
        username: clean,
        error: 'El usuario de Instagram solo puede tener letras, números, puntos y guiones bajos (sin espacios, emails ni teléfono).'
      };
    }
    const cacheKey = clean.toLowerCase();
    const cached = igHandleVerifyCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.result, cached: true };
    }
    let result = null;
    try {
      const localDb = db || readAgencyDB();
      const dCfg = discoveryConfig(localDb);
      if (dCfg) {
        const dRes = await discoverProfile({ igBusinessId: dCfg.igBusinessId, token: dCfg.token, username: clean });
        if (dRes?.profile?.username) {
          result = {
            validFormat: true,
            exists: true,
            username: dRes.profile.username,
            fullName: dRes.profile.fullName || '',
            profilePicUrl: dRes.profile.profilePic || '',
            isPrivate: Boolean(dRes.profile.isPrivate),
            verifiedVia: 'meta_discovery'
          };
        }
      }
    } catch {}

    if (!result) {
      try {
        const resp = await fetch(`https://www.instagram.com/${encodeURIComponent(clean)}/`, {
          headers: { Accept: 'text/html' },
          signal: AbortSignal.timeout(5000)
        });
        if (resp.ok) {
          const html = await resp.text().catch(() => '');
          result = parseIgProfileFromHtml(html, clean);
        }
      } catch {}
    }

    if (!result) {
      try {
        const resp = await fetch(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(clean)}`, {
          headers: {
            'x-ig-app-id': '936619743392459',
            Accept: 'application/json'
          },
          signal: AbortSignal.timeout(6000)
        });
        const ct = String(resp.headers.get('content-type') || '');
        if (ct.includes('json')) {
          const data = await resp.json().catch(() => null);
          const u = data?.data?.user;
          if (u && u.username) {
            result = {
              validFormat: true,
              exists: true,
              username: u.username,
              fullName: u.full_name || '',
              profilePicUrl: u.profile_pic_url || '',
              isPrivate: Boolean(u.is_private),
              verifiedVia: 'ig_web'
            };
          } else if (data?.data && data.data.user === null) {
            result = { validFormat: true, exists: false, username: clean, verifiedVia: 'ig_web' };
          }
        }
      } catch {}
    }

    if (!result) {
      result = {
        validFormat: true,
        exists: null,
        username: clean,
        warning: 'No pudimos verificarlo automáticamente en este momento; revisá letra por letra que sea exacto.'
      };
    }
    igHandleVerifyCache.set(cacheKey, { expiresAt: Date.now() + IG_HANDLE_CACHE_TTL_MS, result });
    return result;
  }

  app.get('/api/agency/instagram/verify-handle', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const isAdmin = isAdminToken(token) || Boolean(token && await verifyTokenWithCloud(token, req));
      const isClient = !isAdmin && Boolean(token && getClientByToken(token));
      if (!isAdmin && !isClient) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
      }
      const result = await verifyInstagramHandle(req.query?.handle || '');
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/client/instagram/credential', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const data = String(req.body?.enc?.data || '');
    const keyId = String(req.body?.enc?.keyId || '');
    const key = getCredentialPublicKey();
    if (!/^[A-Za-z0-9+/=]{200,1200}$/.test(data) || keyId !== key.keyId) return res.status(400).json({ success: false, error: 'Dato cifrado inválido o llave desactualizada.' });
    const rawUser = normalizeCleanIgHandle(req.body?.username || '');
    if (rawUser && isValidIgHandleFormat(rawUser)) {
      const prevHandle = normalizeCleanIgHandle(client.igHandle || '');
      if (prevHandle.toLowerCase() !== rawUser.toLowerCase()) {
        client.igHandle = rawUser;
        client.sessionFile = `instagram_auth_${rawUser}.json`;
        client.socialAccounts = {
          ...(client.socialAccounts || {}),
          instagram: { ...(client.socialAccounts?.instagram || {}), handle: rawUser }
        };
        const testerHandle = normalizeCleanIgHandle(client.metaTester?.handle || '').toLowerCase();
        if (client.metaTester && (!testerHandle || testerHandle !== rawUser.toLowerCase())) {
          delete client.metaTester;
        }
        const metaUser = normalizeCleanIgHandle(client.metaInstagram?.username || client.metaInstagramUsername || '').toLowerCase();
        if ((client.metaInstagram || client.metaInstagramConnected) && metaUser && metaUser !== rawUser.toLowerCase()) {
          delete client.metaInstagram;
          delete client.metaInstagramUsername;
          delete client.metaInstagramId;
          delete client.metaInstagramExpiresAt;
          client.metaInstagramConnected = false;
          client.metaInstagramDisconnectedAt = new Date().toISOString();
        }
        client.socialAccountsUpdatedAt = new Date().toISOString();
      }
      if (req.body?.verified === true) {
        client.igHandleVerified = true;
        client.igHandleVerifiedAt = new Date().toISOString();
      }
    }
    client.igCredential = { data, keyId, savedAt: new Date().toISOString() };
    saveAgencyDB(db);
    const providedOauthUrl = isValidInstagramOAuthUrl(req.body?.oauthUrl) ? String(req.body.oauthUrl).trim() : '';
    setImmediate(() => {
      if (typeof runAutoMetaOnboarding === 'function') {
        runAutoMetaOnboarding(client.id, { oauthUrl: providedOauthUrl }).catch(e => console.warn('[META-ONBOARD]', e.message));
      }
    });
    res.json({ success: true, savedAt: client.igCredential.savedAt, igHandle: client.igHandle || '' });
  });

  app.post('/api/agency/client/instagram/preferences', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    client.crossPost = { facebook: req.body?.facebook === true, threads: req.body?.threads === true, answeredAt: new Date().toISOString() };
    saveAgencyDB(db);
    res.json({ success: true, crossPost: client.crossPost });
  });

  app.get('/api/agency/client/me', (req, res) => {
    const token = getClientTokenFromReq(req);
    const client = getClientByToken(token);
    if (!client) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/account', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { igHandle, niche, category, accountType, brandTone, targetAudience, aiContentBrief, accessNotes, storyAutoOverlays } = req.body || {};
    let igHandleChanged = false;
    if (igHandle) {
      const prevHandle = String(client.igHandle || '').replace(/^@+/, '').trim();
      const cleanHandle = String(igHandle).replace(/^@/, '').replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase();
      if (cleanHandle) {
        client.igHandle = cleanHandle;
        client.sessionFile = `instagram_auth_${cleanHandle}.json`;
        if (client.socialAccounts?.instagram) {
          client.socialAccounts.instagram = { ...client.socialAccounts.instagram, handle: cleanHandle };
        }
        if (prevHandle.toLowerCase() !== cleanHandle.toLowerCase()) {
          igHandleChanged = true;
          const testerHandle = String(client.metaTester?.handle || '').replace(/^@+/, '').trim().toLowerCase();
          if (client.metaTester && (!testerHandle || testerHandle !== cleanHandle.toLowerCase())) {
            delete client.metaTester;
          }
          const metaUser = String(client.metaInstagram?.username || client.metaInstagramUsername || '').replace(/^@+/, '').trim().toLowerCase();
          if ((client.metaInstagram || client.metaInstagramConnected) && metaUser && metaUser !== cleanHandle.toLowerCase()) {
            delete client.metaInstagram;
            delete client.metaInstagramUsername;
            delete client.metaInstagramId;
            delete client.metaInstagramExpiresAt;
            client.metaInstagramConnected = false;
            client.metaInstagramDisconnectedAt = new Date().toISOString();
          }
        }
        client.socialAccountsUpdatedAt = new Date().toISOString();
      }
    }
    if (accountType === 'personal' || accountType === 'business') client.accountType = accountType;
    if (category !== undefined) client.category = String(category).trim().slice(0, 80);
    if (niche !== undefined) client.niche = String(niche).trim().slice(0, 120);
    if (brandTone !== undefined) client.brandTone = String(brandTone).trim().slice(0, 240);
    if (targetAudience !== undefined) client.targetAudience = String(targetAudience).trim().slice(0, 240);
    if (aiContentBrief !== undefined) client.aiContentBrief = String(aiContentBrief).trim().slice(0, 1000);
    if (accessNotes !== undefined) client.accessNotes = String(accessNotes);
    if (typeof storyAutoOverlays === 'boolean') {
      client.storyAutoOverlays = storyAutoOverlays;
      client.socialAccountsUpdatedAt = new Date().toISOString();
    }

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'credentials_updated',
      message: `${client.businessName} (@${client.igHandle}) actualizó los datos de su cuenta para conexión.`
    });

    saveAgencyDB(db);
    if (igHandleChanged && client.igHandle) {
      setImmediate(() => {
        if (typeof runAutoMetaOnboarding === 'function') {
          runAutoMetaOnboarding(client.id).catch(e => console.warn('[META-ONBOARD]', e.message));
        }
      });
    }
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });
  return { canClientPublishOrAutomate, normalizeCleanIgHandle, isValidIgHandleFormat, isValidInstagramOAuthUrl };
}
