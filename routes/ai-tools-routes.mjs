// Interruptor de producción, agenda de automatizaciones, chat IA, crítica del director, evolución, stock, estudio de imágenes y pool de LLM local
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import { updateAgencyDB, readAgencyDB } from '../agency-manager.mjs';
import { searchStock, pixabayKey, pexelsKey } from '../karen-agency-vercel/api/_shared/pixabay.mjs';
import { AGENCY_TIMEZONE, getAutomationScheduleView } from '../daily-automation-schedule.mjs';
import { callFreeLlmApi } from '../llm-router.mjs';
import { evaluateContentQuality } from '../gemini-decisions.mjs';
import { recordEvolutionEvent, getEvolutionState, buildDailyExecutiveSummary } from '../evolution-memory.mjs';
import { curateStockMedia } from '../stock-curator.mjs';
import {
  getCloudflareImageStatus, listCloudflareGallery, generateCloudflareImage, planDailyCloudflareBatch,
  generateClientImagePack
} from '../cloudflare-image-studio.mjs';
import { buildTrainedSystemPrompt } from '../agency-ai-bible.mjs';
import { postTeamMessage } from '../team-chat-bus.mjs';
import { mergeSystemControlsPatch } from '../system-controls.mjs';

export function mountAiToolsRoutes(app, deps) {
  const {
    productionOn, activeBrowsers, contentQueue, runContentQueueTick
  } = deps;

  // Botones "Parar producción" / "Arrancar producción" del panel (interruptor general content_production)
  app.get('/api/agency/admin/production/switch', (req, res) => {
    res.json({ success: true, on: productionOn(), running: Boolean(deps.contentJobRunning), browsers: activeBrowsers.size, pending: contentQueue.pending().length });
  });
  app.post('/api/agency/admin/production/switch', (req, res) => {
    const on = req.body?.on === true || req.body?.action === 'start';
    updateAgencyDB((fresh) => {
      fresh.settings = fresh.settings || {};
      fresh.settings.systemControls = mergeSystemControlsPatch(fresh.settings.systemControls || {}, {
        content_production: { enabled: on, reason: on ? 'Arrancada desde el panel.' : 'Pausada desde el panel.' }
      });
    });
    deps.productionCache = { at: Date.now(), on };
    console.log(on ? '▶️ [PRODUCCIÓN] Arrancada desde el panel: la cola vuelve a producir en bucle.' : '⏸️ [PRODUCCIÓN] Pausada desde el panel: no arranca nada nuevo (lo que está en curso termina).');
    try { postTeamMessage({ from: 'claude-boss', room: 'general', tag: 'control', engine: 'panel', text: on ? '▶️ Producción automática arrancada: la cola vuelve a trabajar en bucle.' : '⏸️ Producción automática pausada por el dueño.' }); } catch {}
    if (on) setImmediate(() => runContentQueueTick().catch(e => console.warn('[COLA]', e.message)));
    res.json({ success: true, on, running: Boolean(deps.contentJobRunning), pending: contentQueue.pending().length });
  });

  // Consulta del cronograma diario ordenado de automatizaciones (sin choques de navegador)
  app.get('/api/agency/admin/automation-schedule', (req, res) => {
    res.json({
      success: true,
      timezone: AGENCY_TIMEZONE,
      schedule: getAutomationScheduleView(new Date(), AGENCY_TIMEZONE)
    });
  });

  // 11. Asistente IA local + Mentor del Director + Memoria Evolutiva (usa pool FreeLLMAPI)
  // Fuera del guard de schedulers para que las rutas se registren siempre al montar la app.
  const isLocalReq = (req) => {
    const addr = String(req.socket?.remoteAddress || req.ip || '');
    return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  };

  app.post('/api/ai/chat', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const message = String(req.body?.message || '').trim();
    if (!message) return res.status(400).json({ success: false, error: 'Falta message' });
    const systemPrompt = String(req.body?.systemPrompt || '').trim();
    const profile = req.body?.profile === 'quality' ? 'quality' : 'fast';
    const pooled = await callFreeLlmApi({
      systemPrompt,
      userPrompt: message,
      profile,
      temperature: 0.8,
      maxTokens: 220,
      timeoutMs: 12_000
    });
    if (!pooled?.text) return res.json({ success: false, error: 'Pool IA no disponible' });
    return res.json({ success: true, reply: pooled.text, model: pooled.model });
  });

  app.post('/api/director/ai-critique', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const { hook = '', niche = 'general', videoType = '', beats = [], decisions = [], localScore = null, localThoughts = [] } = req.body || {};
    const sysPrompt = buildTrainedSystemPrompt('director_mentor', {
      niche,
      extraRules: `Evaluá el plan y ayudalo a mejorar. Respondé SIEMPRE en español rioplatense claro, corto y sin tecnicismos.\nDevolvé SOLO JSON válido:\n{"score":0-100,"verdict":"frase corta de evaluación","strengths":["..."],"improvements":["..."],"hookSuggestion":"apertura mejorada si hace falta o cadena vacía","decisionFeedback":[{"type":"scene|template|transition","option":"nombre exacto","good":true,"reason":"motivo corto"}]}`
    });
    const userPrompt = [
      `Rubro: ${String(niche).slice(0, 60)} | Formato: ${String(videoType || 'auto').slice(0, 40)}`,
      `Apertura (hook): "${String(hook).slice(0, 220)}"`,
      localScore != null ? `Nota local del Director: ${Number(localScore)}/100` : '',
      Array.isArray(localThoughts) && localThoughts.length ? `Lo que pensó el Director: ${localThoughts.slice(0, 4).join(' · ')}` : '',
      Array.isArray(beats) && beats.length ? `Bloques del reel:\n${beats.slice(0, 8).map((b, i) => `${i + 1}. [${b.role || ''}] ${b.text || ''}`).join('\n')}` : '',
      Array.isArray(decisions) && decisions.length ? `Decisiones a evaluar:\n${decisions.slice(0, 8).map(d => `- ${d.type} "${d.option}" (texto: "${d.text || ''}")`).join('\n')}` : ''
    ].filter(Boolean).join('\n');

    const decisionContent = Array.isArray(beats) && beats.length
      ? beats.slice(0, 10).map((b, i) => `${i + 1}. [${b.role || ''}] ${b.text || ''}`).join('\n')
      : String(hook || '').slice(0, 400);

    const [pooled, decisionQuality] = await Promise.all([
      callFreeLlmApi({
        systemPrompt: sysPrompt,
        userPrompt,
        profile: 'quality',
        json: true,
        temperature: 0.4,
        maxTokens: 900,
        timeoutMs: 35_000
      }),
      evaluateContentQuality(decisionContent, {
        contentType: String(videoType || 'reel').slice(0, 40),
        niche: String(niche).slice(0, 60),
        hook: String(hook).slice(0, 220)
      }).catch(() => null)
    ]);

    if (!pooled?.json && !decisionQuality) {
      return res.json({ success: false, error: 'El Mentor IA no respondió en este momento.' });
    }
    const c = pooled?.json || {};
    const critique = pooled?.json ? {
      score: Number.isFinite(Number(c.score))
        ? Math.max(0, Math.min(100, Math.round(decisionQuality ? (Number(c.score) * 0.6 + decisionQuality.score * 0.4) : Number(c.score))))
        : (decisionQuality?.score ?? null),
      verdict: String(c.verdict || '').slice(0, 220),
      strengths: Array.isArray(c.strengths) ? c.strengths.map(s => String(s).slice(0, 140)).slice(0, 3) : [],
      improvements: Array.isArray(c.improvements) && c.improvements.length
        ? c.improvements.map(s => String(s).slice(0, 160)).slice(0, 3)
        : (decisionQuality?.weakestAreas || []),
      hookSuggestion: String(c.hookSuggestion || '').slice(0, 180),
      decisionFeedback: Array.isArray(c.decisionFeedback) ? c.decisionFeedback.slice(0, 6) : [],
      ...(decisionQuality ? { decisionQuality } : {})
    } : {
      score: decisionQuality.score,
      verdict: decisionQuality.verdict === 'viral_ready'
        ? 'Listo con nivel viral según el control de calidad automático.'
        : decisionQuality.verdict === 'approved'
          ? 'Aprueba la vara mínima de publicación.'
          : 'Todavía no llega a la vara mínima: conviene reforzar los puntos débiles.',
      strengths: [],
      improvements: decisionQuality.weakestAreas,
      hookSuggestion: '',
      decisionFeedback: [],
      decisionQuality
    };
    recordEvolutionEvent('director', {
      niche: String(niche).slice(0, 60),
      score: critique.score,
      verdict: critique.verdict,
      improvement: critique.improvements[0] || ''
    });
    return res.json({
      success: true,
      critique,
      model: pooled?.model || decisionQuality?.engine
    });
  });

  app.get('/api/evolution/summary', (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    return res.json({ success: true, ...getEvolutionState() });
  });

  app.post('/api/evolution/summary/refresh', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const summary = await buildDailyExecutiveSummary({ db: readAgencyDB() });
    return res.json({ success: true, summary });
  });

  app.post('/api/agency/admin/stock/curate', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    try {
      const input = req.body && typeof req.body === 'object' ? req.body : {};
      const out = await curateStockMedia({
        query: input.query,
        phrase: input.phrase,
        niche: input.niche,
        clientId: input.clientId,
        kind: input.kind || 'video',
        need: input.need || 3,
        excludeIds: input.excludeIds || [],
        provider: input.provider || 'all',
        planQuery: Boolean(input.planQuery),
        searchFn: (opts) => searchStock({ ...opts, key: pixabayKey(), pexels: pexelsKey() })
      });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(502).json({ success: false, error: err.message });
    }
  });

  // Estudio gratuito de generación de imágenes diarias (Cloudflare Workers AI · FLUX / Phoenix)
  app.get('/api/agency/admin/image-studio/status', (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    return res.json({ success: true, ...getCloudflareImageStatus() });
  });

  app.get('/api/agency/admin/image-studio/gallery', (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const items = listCloudflareGallery({
      limit: Number(req.query?.limit) || 40,
      clientId: String(req.query?.clientId || '').trim(),
      niche: String(req.query?.niche || '').trim()
    });
    return res.json({ success: true, items, total: items.length });
  });

  app.post('/api/agency/admin/image-studio/generate', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const out = await generateCloudflareImage({
      prompt: body.prompt,
      niche: body.niche || 'general',
      format: body.format || 'carousel',
      model: body.model || 'auto',
      style: body.style || '',
      clientId: body.clientId || '',
      purpose: body.purpose || 'contenido'
    });
    if (!out.ok) {
      return res.status(out.status || 502).json({ success: false, error: out.error, ...(out.quota ? { quota: out.quota } : {}) });
    }
    return res.json({ success: true, item: out.item, quota: out.quota });
  });

  app.get('/api/agency/admin/image-studio/plan-daily', (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const db = readAgencyDB();
    const plan = planDailyCloudflareBatch(db.clients || []);
    return res.json({ success: true, ...plan });
  });

  app.post('/api/agency/admin/image-studio/fill-daily', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const db = readAgencyDB();
    if (body.clientId) {
      const client = (db.clients || []).find(c => String(c.id) === String(body.clientId));
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const pack = await generateClientImagePack({
        client,
        count: Math.max(1, Math.min(12, Number(body.count) || 4)),
        format: body.format || 'carousel',
        purpose: body.purpose || 'banco-marca'
      });
      return res.json({ success: pack.ok, ...pack });
    }
    const plan = planDailyCloudflareBatch(db.clients || [], {
      maxPerClientPerRun: Math.max(1, Math.min(8, Number(body.maxPerClient) || 4)),
      reserveImages: Math.max(0, Number(body.reserveImages ?? 25))
    });
    const results = [];
    for (const alloc of plan.allocations) {
      const client = (db.clients || []).find(c => String(c.id) === String(alloc.clientId));
      if (!client) continue;
      const pack = await generateClientImagePack({
        client,
        count: alloc.imagesToGenerate,
        format: 'carousel',
        purpose: alloc.purpose
      });
      results.push({ clientId: alloc.clientId, name: alloc.name, created: pack.created.length, errors: pack.errors });
    }
    return res.json({ success: true, results, quota: getCloudflareImageStatus() });
  });

  // Puente Wi-Fi de red local privada para compartir FreeLLMAPI (127.0.0.1:31415) con la otra PC de casa.
  // Solo acepta IPs de loopback o red privada (RFC1918) y exige la misma Authorization que FreeLLMAPI.
  const isPrivateLanReq = (req) => {
    const raw = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
    if (raw === '127.0.0.1' || raw === '::1') return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(raw)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(raw)) return true;
    const m172 = raw.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
    if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
    return false;
  };
  const FREELLMAPI_LOCAL_ROOT = String(process.env.FREELLMAPI_LOCAL_ROOT || 'http://127.0.0.1:31415').replace(/\/+$/, '');
  const forwardToFreeLlmPool = async (req, res, targetPath, { method = 'GET', timeoutMs = 60_000 } = {}) => {
    if (!isPrivateLanReq(req)) return res.status(403).json({ error: { message: 'Solo disponible en red local privada' } });
    const headers = {};
    if (req.headers.authorization) headers.Authorization = String(req.headers.authorization);
    let body;
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(req.body && typeof req.body === 'object' ? req.body : {});
    }
    try {
      const upstream = await fetch(`${FREELLMAPI_LOCAL_ROOT}${targetPath}`, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs)
      });
      const text = await upstream.text();
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
      return res.send(text);
    } catch {
      return res.status(503).json({ error: { message: 'Pool local no disponible' } });
    }
  };
  app.get('/api/llm-pool/v1/models', (req, res) => forwardToFreeLlmPool(req, res, '/v1/models', { method: 'GET', timeoutMs: 10_000 }));
  app.post('/api/llm-pool/v1/chat/completions', (req, res) => forwardToFreeLlmPool(req, res, '/v1/chat/completions', { method: 'POST', timeoutMs: 60_000 }));
}
