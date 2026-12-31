// Portal del cliente: extras, foto de perfil, proxy de media, pedidos y dossier
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import {
  EXTRAS_CATALOG, readAgencyDB, addAdminNotification, saveAgencyDB, sanitizeClientForPublic,
  uploadBase64ToCloudinary
} from '../agency-manager.mjs';
import {
  BIBLE_VERSION, CONTENT_TYPES_KS, NARRATIVE_STEPS_KS, NICHE_ADAPTATION_QUESTIONS, PREPRODUCTION_SHEET_FIELDS,
  QUALITY_SELF_CHECK_10, normalizeNicheDossier, computeContentTypeBalance, mergeClientSelfProfileIntoDossier,
  buildDossierResearchPrompt, callStudioAiJson, fallbackResearchDossier
} from '../karen-agency-vercel/api/_shared/studio-ks-bible.mjs';

export function mountClientProfileRoutes(app, deps) {
  const {
    getClientTokenFromReq, isAdminToken, __dirname, geminiKey
  } = deps;

  app.get('/api/agency/extras', (req, res) => {
    res.json({ success: true, extras: EXTRAS_CATALOG });
  });

  app.post('/api/agency/client/extras', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { extraId } = req.body || {};
    const item = EXTRAS_CATALOG.find(e => e.id === extraId);
    if (!item) return res.status(404).json({ success: false, error: 'Extra no encontrado' });

    if (!Array.isArray(client.extras)) client.extras = [];
    const added = {
      id: `ext_${Date.now().toString(36)}`,
      extraId: item.id,
      title: item.title,
      priceUSD: item.priceUSD,
      addedAt: new Date().toISOString()
    };
    client.extras.unshift(added);
    client.plan.monthlyPriceUSD = (Number(client.plan.monthlyPriceUSD) || 0) + item.priceUSD;

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'extra_purchased',
      message: `💎 ${client.businessName} (@${client.igHandle}) sumó el extra "${item.title}" (+US$ ${item.priceUSD}/mes).`
    });

    saveAgencyDB(db);
    res.json({ success: true, extra: added, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/profile-photo', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const db0 = readAgencyDB();
    const initialClient = (db0.clients || []).find(c => c.token === token);
    if (!initialClient) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const b = req.body || {};
    if (b.resetToOriginal) {
      const orig = initialClient.profilePicOriginalUrl || initialClient.instagramSnapshot?.profilePicUrl || '';
      if (!orig) return res.status(400).json({ success: false, error: 'No hay foto original guardada.' });
      initialClient.profilePicUrl = orig;
      initialClient.profileRingStyle = '';
      saveAgencyDB(db0);
      return res.json({ success: true, profilePicUrl: initialClient.profilePicUrl, profilePicOriginalUrl: orig, client: sanitizeClientForPublic(initialClient) });
    }
    let finalUrl = '';
    if (b.photoDataUrl !== undefined) {
      const dataUrl = String(b.photoDataUrl || '');
      const m = dataUrl.match(/^data:image\/(png|jpe?g|webp);base64,/i);
      if (!m) return res.status(400).json({ success: false, error: 'Formato de imagen no válido (usá PNG, JPG o WebP).' });
      if (dataUrl.length > 12 * 1024 * 1024) return res.status(413).json({ success: false, error: 'La imagen supera el máximo permitido.' });
      const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
      const up = await uploadBase64ToCloudinary(dataUrl, `profile-${initialClient.id}-${Date.now()}.${ext}`, 'image');
      if (!up?.url) return res.status(502).json({ success: false, error: up?.error || 'No se pudo subir la imagen.' });
      finalUrl = up.url;
    } else if (b.photoUrl) {
      let parsed;
      try { parsed = new URL(String(b.photoUrl).trim()); } catch { parsed = null; }
      if (!parsed || parsed.protocol !== 'https:' || !deps.MEDIA_PROXY_HOSTS.test(parsed.hostname)) {
        return res.status(400).json({ success: false, error: 'URL de imagen inválida o dominio no permitido.' });
      }
      finalUrl = parsed.toString();
    } else {
      return res.status(400).json({ success: false, error: 'Falta la imagen de perfil.' });
    }
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    if (!client.profilePicOriginalUrl && client.profilePicUrl && client.profilePicUrl !== finalUrl) {
      client.profilePicOriginalUrl = client.profilePicUrl;
    }
    client.profilePicUrl = finalUrl;
    if (b.ringStyle !== undefined) {
      const rs = String(b.ringStyle || '').trim();
      client.profileRingStyle = /^[a-z0-9_-]{1,32}$/i.test(rs) ? rs : '';
    }
    saveAgencyDB(db);
    return res.json({
      success: true,
      profilePicUrl: client.profilePicUrl,
      profilePicOriginalUrl: client.profilePicOriginalUrl || '',
      profileRingStyle: client.profileRingStyle || '',
      client: sanitizeClientForPublic(client)
    });
  });

  app.get('/api/agency/client/media-proxy', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const isClient = (db.clients || []).some(c => c.token === token);
      if (!isClient && !isAdminToken(token)) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const MAX_BYTES = 10 * 1024 * 1024;
      let targetUrl = String(req.query.url || '').trim();
      let upstream = null;
      for (let hop = 0; hop <= 3; hop++) {
        let parsed;
        try { parsed = new URL(targetUrl); } catch { return res.status(400).json({ success: false, error: 'URL inválida' }); }
        if (parsed.protocol !== 'https:' || !deps.MEDIA_PROXY_HOSTS.test(parsed.hostname)) {
          return res.status(403).json({ success: false, error: 'Dominio no permitido' });
        }
        upstream = await fetch(parsed.toString(), {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KarenStudioProxy/1.0)' },
          redirect: 'manual',
          signal: AbortSignal.timeout(15000)
        });
        if (upstream.status >= 300 && upstream.status < 400) {
          const loc = upstream.headers.get('location');
          if (!loc || hop === 3) return res.status(502).json({ success: false, error: 'Demasiadas redirecciones' });
          targetUrl = new URL(loc, parsed).toString();
          continue;
        }
        break;
      }
      if (!upstream || !upstream.ok) return res.status(upstream?.status || 502).json({ success: false, error: `Error trayendo imagen (${upstream?.status || 0})` });
      const contentType = String(upstream.headers.get('content-type') || '');
      if (!/^image\/(png|jpe?g|webp|gif|avif|bmp)/i.test(contentType)) {
        return res.status(415).json({ success: false, error: 'Tipo de contenido no permitido' });
      }
      const contentLen = Number(upstream.headers.get('content-length') || 0);
      if (contentLen > MAX_BYTES) return res.status(413).json({ success: false, error: 'La imagen supera el máximo de 10 MB' });
      const chunks = [];
      let total = 0;
      const reader = upstream.body?.getReader?.();
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > MAX_BYTES) {
            try { await reader.cancel(); } catch {}
            return res.status(413).json({ success: false, error: 'La imagen supera el máximo de 10 MB' });
          }
          chunks.push(Buffer.from(value));
        }
      } else {
        const b = Buffer.from(await upstream.arrayBuffer());
        if (b.length > MAX_BYTES) return res.status(413).json({ success: false, error: 'La imagen supera el máximo de 10 MB' });
        chunks.push(b);
      }
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      return res.send(Buffer.concat(chunks));
    } catch (err) {
      return res.status(502).json({ success: false, error: err?.message || 'Error en proxy de imagen' });
    }
  });

  app.post('/api/agency/client/content-requests', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { topic, format, description, styleReference, imageUrl } = req.body || {};
    if (!topic) {
      return res.status(400).json({ success: false, error: 'Indicá el tema o cambio que buscás.' });
    }
    const rawImg = String(imageUrl || '').trim();
    let safeImageUrl = '';
    if (rawImg) {
      try {
        const u = new URL(rawImg);
        if (u.protocol === 'https:' && deps.MEDIA_PROXY_HOSTS.test(u.hostname)) safeImageUrl = u.toString().slice(0, 600);
      } catch {}
    }

    if (!Array.isArray(client.contentRequests)) client.contentRequests = [];
    const safeFormat = String(format || 'reel').trim().slice(0, 32) || 'reel';
    const reqItem = {
      id: `creq_${Date.now().toString(36)}`,
      topic: String(topic).slice(0, 140),
      format: safeFormat,
      description: String(description || topic).slice(0, 800),
      styleReference: String(styleReference || '').slice(0, 200),
      ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    client.contentRequests.unshift(reqItem);

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'content_request',
      message: `✨ ${client.businessName} (@${client.igHandle}) solicitó creación de ${reqItem.format.toUpperCase()}: "${reqItem.topic}".`
    });

    saveAgencyDB(db);
    res.json({ success: true, request: reqItem });
  });

  // Preferencia del cliente para mejorar sus fotos antes de subirlas (auto / preguntar / no tocar + filtro)
  app.put('/api/agency/client/photo-settings', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const b = req.body || {};
    client.photoSettings = {
      mode: ['auto', 'ask', 'off'].includes(b.mode) ? b.mode : 'ask',
      enhance: b.enhance !== false,
      filter: String(b.filter || 'none').slice(0, 20),
      updatedAt: new Date().toISOString()
    };
    saveAgencyDB(db);
    res.json({ success: true, photoSettings: client.photoSettings });
  });

  // Biblia operativa de Studio KS Marketing (consulta pública para el equipo/portal)
  app.get('/api/agency/bible', (req, res) => {
    let markdown = '';
    try {
      const mdPath = path.join(__dirname, 'GUIAS', 'BIBLIA-STUDIO-KS.md');
      if (fs.existsSync(mdPath)) markdown = fs.readFileSync(mdPath, 'utf8');
    } catch {}
    res.json({
      success: true,
      version: BIBLE_VERSION,
      contentTypes: CONTENT_TYPES_KS,
      narrativeSteps: NARRATIVE_STEPS_KS,
      adaptationQuestions: NICHE_ADAPTATION_QUESTIONS,
      preproductionFields: PREPRODUCTION_SHEET_FIELDS,
      checklist10: QUALITY_SELF_CHECK_10,
      markdown
    });
  });

  // Dossier de nicho desde el portal del cliente (datos reales de su negocio)
  app.get('/api/agency/client/dossier', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const dossier = normalizeNicheDossier(client.nicheDossier || {}, { niche: client.niche || '' });
    const balance = computeContentTypeBalance(client.posts || [], dossier.contentMixTargets, { niche: client.niche || '' });
    res.json({ success: true, dossier, balance });
  });

  app.put('/api/agency/client/dossier', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    client.nicheDossier = mergeClientSelfProfileIntoDossier(client.nicheDossier || {}, req.body || {}, client.niche || '');
    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'dossier_updated',
      message: `🧠 ${client.businessName} (@${client.igHandle}) cargó datos reales de su negocio para mejorar el contenido.`
    });
    saveAgencyDB(db);
    const balance = computeContentTypeBalance(client.posts || [], client.nicheDossier.contentMixTargets, { niche: client.niche || '' });
    res.json({ success: true, dossier: client.nicheDossier, balance });
  });

  // Gestión de Dossier & Biblia por cliente desde Admin
  app.get('/api/agency/admin/clients/:id/dossier', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const dossier = normalizeNicheDossier(client.nicheDossier || {}, { niche: client.niche || '' });
    const balance = computeContentTypeBalance(client.posts || [], dossier.contentMixTargets, { niche: client.niche || '' });
    const needsResearch = !client.nicheDossier?.researchedAt && !client.nicheDossier?.clientCompletedAt;
    res.json({ success: true, dossier, balance, needsResearch });
  });

  app.put('/api/agency/admin/clients/:id/dossier', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.nicheDossier = normalizeNicheDossier(req.body || {}, { niche: client.niche || '', preserveExisting: client.nicheDossier });
    saveAgencyDB(db);
    const balance = computeContentTypeBalance(client.posts || [], client.nicheDossier.contentMixTargets, { niche: client.niche || '' });
    res.json({ success: true, dossier: client.nicheDossier, balance });
  });

  app.post('/api/agency/admin/clients/:id/dossier/research', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const recentDms = (client.inbox || client.dmLogs || []).slice(-8).map(m => m.text || m.message || '').filter(Boolean);
    const recentComments = (client.commentsLog || []).slice(-8).map(m => m.text || m.comment || '').filter(Boolean);
    const prompt = buildDossierResearchPrompt(client, { recentComments, recentDms });

    let dossier;
    let provider = 'Plantilla local Studio KS';
    let model = 'offline';
    let fallbackUsed = true;

    try {
      const aiRes = await callStudioAiJson({
        prompt,
        expectArray: false,
        temperature: 0.5,
        maxOutputTokens: 3500,
        geminiKey: geminiKey()
      });
      provider = aiRes.provider;
      model = aiRes.model;
      fallbackUsed = aiRes.fallbackUsed;
      const existingClientFacts = (client.nicheDossier?.verifiedFacts || []).filter(f => f.startsWith('[Cliente ·'));
      const aiFacts = Array.isArray(aiRes.data?.verifiedFacts) ? aiRes.data.verifiedFacts : [];
      dossier = normalizeNicheDossier({
        ...aiRes.data,
        verifiedFacts: [...existingClientFacts, ...aiFacts],
        recurringSeries: Array.isArray(client.nicheDossier?.recurringSeries) && client.nicheDossier.recurringSeries.length
          ? client.nicheDossier.recurringSeries
          : (aiRes.data?.recurringSeries || []),
        researchedAt: new Date().toISOString(),
        researchProvider: `${provider} (${model})`
      }, { niche: client.niche || '', preserveExisting: client.nicheDossier });
    } catch {
      dossier = fallbackResearchDossier(client);
    }

    // La investigación de IA no toca los datos de contacto que cargó el cliente
    if (dossier && !dossier.business && client.nicheDossier?.business) dossier.business = client.nicheDossier.business;
    client.nicheDossier = dossier;
    saveAgencyDB(db);
    const balance = computeContentTypeBalance(client.posts || [], dossier.contentMixTargets, { niche: client.niche || '' });
    res.json({ success: true, dossier, balance, provider, model, fallbackUsed });
  });
}
