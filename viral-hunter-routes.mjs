/**
 * viral-hunter-routes.mjs — Rutas del sector 🔥 Virales en el puente de la PC.
 *
 *   GET  /api/agency/admin/virales?clientId=&niche=   lista de virales del nicho + estado del bot
 *   POST /api/agency/admin/virales/run                {clientId|niche} busca ahora (en segundo plano)
 *   PUT  /api/agency/admin/virales/config             {niche, accounts, hashtags, keywords, youtube}
 *   POST /api/agency/admin/virales/feedback           {niche, itemId, action: extract|create|hide}
 *   POST /api/agency/admin/virales/create-reel        {clientId, niche, itemId, idea} → cola de creación
 *
 * La extracción y reescritura del guion usan las rutas que ya existen: /api/agency/admin/fabrica/viral/{extract,rewrite}.
 * La corrida diaria (una vez por día desde las 7) la arranca startScheduler().
 */
import path from 'node:path';
import { createViralStore, huntNiche, normalizeConfig, applyFeedback, nicheKey, dailyDue, emptyNiche } from './viral-hunter.mjs';
import { discoveryConfig } from './meta-business-discovery.mjs';
import { callFreeLlmApi } from './llm-router.mjs';
import { researchNicheProblems } from './niche-problems.mjs';
import { recordEvolutionEvent } from './evolution-memory.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { postTeamMessage } from './team-chat-bus.mjs';
import { pcAllows } from './pc-roles.mjs';

const str = (v, max = 200) => (v == null || typeof v === 'object') ? '' : String(v).trim().slice(0, max);

/** Guion de la biblioteca (toLibraryItems) → "idea" que entiende fabrica-auto-render.mjs. */
export function viralIdeaFromScript(s = {}) {
  const hook = str(s.hook, 160);
  if (!hook) return null;
  return {
    hook,
    hook2: str(s.hook2, 200),
    bridge: str(s.bridge || s.hook2, 200),
    problem: str(s.problem, 600),
    development: str(s.development, 1200),
    delivery: str(s.delivery || s.reveal, 800),
    reveal: str(s.reveal, 800),
    cta: str(s.cta, 200),
    caption: str(s.description, 2000),
    hashtags: str(s.hashtags, 400),
    description: `Guion viral: ${hook}`,
    usable: true,
    viral: true,
    source: str(s.pinnedComment, 300)
  };
}

/**
 * La corrida tarda minutos: lo que el usuario guardó mientras tanto (ajustes, ocultos, extraídos) no se pisa.
 * `ran` es la entrada que corrió, `latest` la que está guardada ahora, `startCfg` la config al arrancar (JSON).
 */
const cleanList = (arr, max = 5) => (Array.isArray(arr) ? arr : [])
  .map(x => (typeof x === 'object' && x ? (x.problem || x.hook || x.text || x.title || '') : x))
  .map(x => str(x, 220))
  .filter(Boolean)
  .slice(0, max);

/**
 * Inteligencia diaria del nicho: analiza los virales recién encontrados + problemáticas reales
 * para aprender qué ganchos y ángulos están funcionando hoy en ese nicho.
 */
export async function buildViralNicheIntelligence({
  niche,
  items = [],
  prevInsights = null,
  llmFn = callFreeLlmApi,
  problemsFn = researchNicheProblems
} = {}) {
  const cleanNiche = str(niche, 120);
  if (!cleanNiche) return null;

  let problems = [];
  try {
    const raw = await problemsFn({ niche: cleanNiche });
    problems = Array.isArray(raw) ? raw : [];
  } catch {
    problems = [];
  }
  const fallbackProblems = problems.map(p => str(p?.problem || p, 200)).filter(Boolean).slice(0, 5);
  const topItems = [...(Array.isArray(items) ? items : [])]
    .sort((a, b) => (Number(b?.viralScore) || 0) - (Number(a?.viralScore) || 0))
    .slice(0, 10)
    .map(i => ({
      platform: i?.platform || '',
      views: Number(i?.views) || 0,
      outlier: Number(i?.outlier) || 0,
      caption: str(i?.caption, 180)
    }));

  const prevPatterns = cleanList(prevInsights?.learnedPatterns, 5);
  const fallback = {
    updatedAt: new Date().toISOString(),
    trendSummary: topItems.length
      ? `Se detectaron ${topItems.length} piezas destacadas en "${cleanNiche}". Enfocate en responder dolores concretos con ganchos directos.`
      : `Investigación inicial de "${cleanNiche}" lista con ${fallbackProblems.length} problemáticas frecuentes para trabajar.`,
    winningHooks: topItems.map(t => t.caption).filter(Boolean).slice(0, 3),
    nicheProblems: fallbackProblems,
    learnedPatterns: prevPatterns,
    recommendedAngles: problems.map(p => str(p?.debateAngle, 160)).filter(Boolean).slice(0, 4)
  };

  try {
    const prompt = JSON.stringify({
      niche: cleanNiche,
      topVirals: topItems,
      detectedProblems: fallbackProblems,
      previousLearnedPatterns: prevPatterns
    });
    const res = await llmFn({
      systemPrompt: buildTrainedSystemPrompt('viral_researcher', {
        niche: cleanNiche,
        extraRules: 'Devolvé SOLO JSON válido con esta estructura exacta: {"trendSummary":"resumen corto de qué está pasando hoy en este nicho (máx 2 frases)","winningHooks":["3 a 5 ideas de ganchos cortos que están ganando hoy"],"nicheProblems":["3 a 5 problemáticas reales del público de este nicho"],"learnedPatterns":["3 a 5 reglas prácticas aprendidas combinando los virales con lo previo"],"recommendedAngles":["3 a 4 ángulos de contenido para reels o carruseles"]}.'
      }),
      userPrompt: prompt,
      profile: 'viral',
      json: true,
      temperature: 0.4,
      maxTokens: 700,
      timeoutMs: 25_000
    });
    let parsed = res?.parsed || null;
    if (!parsed && res?.text) {
      try {
        const cleaned = String(res.text).replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
        parsed = JSON.parse(cleaned);
      } catch { parsed = null; }
    }
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      updatedAt: new Date().toISOString(),
      trendSummary: str(parsed.trendSummary, 380) || fallback.trendSummary,
      winningHooks: cleanList(parsed.winningHooks, 5).length ? cleanList(parsed.winningHooks, 5) : fallback.winningHooks,
      nicheProblems: cleanList(parsed.nicheProblems, 5).length ? cleanList(parsed.nicheProblems, 5) : fallback.nicheProblems,
      learnedPatterns: cleanList(parsed.learnedPatterns, 5).length ? cleanList(parsed.learnedPatterns, 5) : fallback.learnedPatterns,
      recommendedAngles: cleanList(parsed.recommendedAngles, 4).length ? cleanList(parsed.recommendedAngles, 4) : fallback.recommendedAngles
    };
  } catch {
    return fallback;
  }
}

export function mergeConcurrent(ran, latest, startCfg) {
  if (!latest) return ran;
  if (JSON.stringify(latest.config) !== startCfg) {
    ran.config = latest.config;
    ran.manual = latest.manual || ran.manual;
    ran.dropped = [...new Set([...(ran.dropped || []), ...(latest.dropped || [])])].filter(a => !latest.config.accounts?.includes(a)).slice(-200);
    for (const [a, w] of Object.entries(latest.weights || {})) if (!(a in ran.weights)) ran.weights[a] = w;
  }
  const hidden = new Set([...(ran.hidden || []), ...(latest.hidden || [])]);
  ran.hidden = [...hidden].slice(-300);
  const fb = new Map((latest.items || []).filter(i => i.feedback).map(i => [i.id, i.feedback]));
  ran.items = (ran.items || []).filter(i => !hidden.has(i.id)).map(i => (fb.has(i.id) ? { ...i, feedback: fb.get(i.id) } : i));
  if (!ran.aiInsights && latest.aiInsights) ran.aiInsights = latest.aiInsights;
  return ran;
}

/** Video del cliente que todavía no se usó ni pasó por la cola (el más nuevo primero). */
export function pickFreeVideo(client, { isReserved = () => false, isMaterial = () => false } = {}) {
  const list = (client?.uploads || []).filter(up => up && up.type === 'video' && up.status === 'pending'
    && up.targetFormat !== 'logo_business' && up.targetFormat !== 'photo_bank'
    && !isMaterial(up) && !isReserved(up.id));
  list.sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));
  return list[0] || null;
}

export function mountViralHunterRoutes(app, deps) {
  const { readAgencyDB, DATA_DIR, contentQueue, nicheOf, isMaterial, searchViralVideos, geminiJson, geminiKey, log = m => console.log(m), postChatFn = postTeamMessage } = deps;
  const store = createViralStore(path.join(DATA_DIR, 'virales.json'));
  const chatFilePath = path.join(DATA_DIR, 'team-chat-history.json');
  const running = new Set();

  const findClient = id => (readAgencyDB().clients || []).find(c => c.id === id) || null;
  const resolveNiche = (input = {}) => {
    const client = input.clientId ? findClient(str(input.clientId, 80)) : null;
    return str(input.niche, 120) || (client ? str(nicheOf(client), 120) : '');
  };

  /** Nichos de los clientes activos (sin repetir). */
  function activeNiches() {
    const map = new Map();
    for (const c of readAgencyDB().clients || []) {
      if (c.archived || c.status === 'cancelled' || c.status === 'inactive') continue;
      const niche = str(nicheOf(c), 120);
      const key = nicheKey(niche);
      if (!key) continue;
      if (!map.has(key)) map.set(key, { niche, clients: [] });
      map.get(key).clients.push(c.businessName || c.id);
    }
    return [...map.values()];
  }

  async function run(niche, { forceRefresh = false } = {}) {
    const key = nicheKey(niche);
    if (!key || running.has(key)) return false;
    running.add(key);
    try {
      const entry = store.get(niche);
      const startCfg = JSON.stringify(entry.config);
      await huntNiche(entry, {
        discovery: discoveryConfig(readAgencyDB()),
        searchViralVideos, geminiJson, apiKey: geminiKey(), log, forceRefresh
      });
      const merged = mergeConcurrent(entry, store.get(niche), startCfg);
      store.save(merged);
      try {
        const aiInsights = await buildViralNicheIntelligence({ niche, items: merged.items, prevInsights: merged.aiInsights });
        if (aiInsights) {
          const cleanSummary = String(aiInsights.trendSummary || '').replace(/[.\s…-]/g, '');
          const realHooks = (aiInsights.winningHooks || []).filter(h => String(h || '').replace(/[.\s…-]/g, '').length >= 8);
          if (cleanSummary.length >= 12 || realHooks.length) {
            const fresh = store.get(niche);
            fresh.aiInsights = aiInsights;
            store.save(fresh);
            recordEvolutionEvent('viral_intelligence', {
              niche,
              hooks: realHooks.slice(0, 3),
              summary: String(aiInsights.trendSummary || '').slice(0, 180)
            });
            try {
              const topHook = realHooks[0] || '';
              const shortNiche = String(niche || '').slice(0, 48);
              const chatMsg = `Hallazgos virales nuevos en "${shortNiche}": ${String(aiInsights.trendSummary || '').slice(0, 240)}${topHook ? ` · Gancho fuerte: "${String(topHook).slice(0, 140)}"` : ''}`;
              postChatFn?.({ from: 'martin-pereyra', text: chatMsg, tag: 'viral', filePath: chatFilePath });
            } catch {}
          }
        }
      } catch (aiErr) {
        log(`🧠 Virales "${niche}": inteligencia diaria omitida (${aiErr.message})`);
      }
      return true;
    } catch (err) {
      log(`🔥 Virales "${niche}": falló (${err.message})`);
      return false;
    } finally { running.delete(key); }
  }

  async function runAll() {
    for (const { niche } of activeNiches()) await run(niche);
    store.markDaily();
  }

  app.get('/api/agency/admin/virales', (req, res) => {
    const niche = resolveNiche(req.query || {});
    const niches = activeNiches().map(n => {
      const e = store.read().niches[nicheKey(n.niche)];
      return { ...n, key: nicheKey(n.niche), count: e?.items?.length || 0, lastRunAt: e?.lastRunAt || null };
    });
    const entry = niche ? store.get(niche) : null;
    const weights = entry ? Object.entries(entry.weights || {}).sort((a, b) => b[1] - a[1]).slice(0, 30) : [];
    res.json({
      success: true,
      niche, niches,
      discoveryReady: Boolean(discoveryConfig(readAgencyDB())),
      running: entry ? running.has(entry.key) : false,
      lastDailyRunAt: store.lastRunAt(),
      entry: entry ? { key: entry.key, config: entry.config, items: entry.items, candidates: entry.candidates, weights, lastRunAt: entry.lastRunAt, lastError: entry.lastError, sources: entry.sources, seeded: entry.seeded, refsRefreshedAt: entry.refsRefreshedAt || null, refsLog: entry.refsLog || null, manual: entry.manual || null, aiInsights: entry.aiInsights || null } : null
    });
  });

  app.post('/api/agency/admin/virales/run', (req, res) => {
    const niche = resolveNiche(req.body || {});
    if (!nicheKey(niche)) return res.status(400).json({ success: false, error: 'El cliente no tiene nicho cargado. Escribilo en su ficha o en el buscador.' });
    if (running.has(nicheKey(niche))) return res.json({ success: true, started: false, running: true });
    run(niche, { forceRefresh: req.body?.refreshRefs === true });
    res.json({ success: true, started: true, niche });
  });

  app.put('/api/agency/admin/virales/config', (req, res) => {
    const niche = resolveNiche(req.body || {});
    if (!nicheKey(niche)) return res.status(400).json({ success: false, error: 'Falta el nicho.' });
    const entry = store.get(niche);
    const prev = entry.config;
    entry.config = normalizeConfig({ ...prev, ...req.body });
    // Lo que el usuario agrega a mano queda protegido de la renovación semanal de la IA; lo que borra, no vuelve
    const manual = { accounts: [], hashtags: [], keywords: [], ...(entry.manual || {}) };
    for (const k of ['accounts', 'hashtags', 'keywords']) {
      const added = entry.config[k].filter(x => !prev[k].includes(x));
      manual[k] = [...new Set([...manual[k].filter(x => entry.config[k].includes(x)), ...added])];
    }
    entry.manual = manual;
    const removed = prev.accounts.filter(a => !entry.config.accounts.includes(a));
    entry.dropped = [...new Set([...(entry.dropped || []), ...removed])].slice(-200);
    // Una cuenta que el usuario agrega a mano arranca con peso alto (confía en su criterio)
    for (const a of entry.config.accounts) if (!prev.accounts.includes(a)) entry.weights[a] = Math.max(entry.weights[a] ?? 0, 1.5);
    entry.dropped = entry.dropped.filter(a => !entry.config.accounts.includes(a));
    store.save(entry);
    res.json({ success: true, config: entry.config });
  });

  app.post('/api/agency/admin/virales/feedback', (req, res) => {
    const niche = resolveNiche(req.body || {});
    const action = str(req.body?.action, 20);
    if (!['extract', 'create', 'hide'].includes(action)) return res.status(400).json({ success: false, error: 'Acción inválida.' });
    const entry = store.get(niche);
    if (!entry || !applyFeedback(entry, str(req.body?.itemId, 300), action)) return res.status(404).json({ success: false, error: 'Ese viral ya no está en la lista.' });
    store.save(entry);
    res.json({ success: true });
  });

  app.post('/api/agency/admin/virales/create-reel', (req, res) => {
    const body = req.body || {};
    const client = findClient(str(body.clientId, 80));
    if (!client) return res.status(404).json({ success: false, error: 'Elegí un cliente para crear el reel.' });
    const idea = viralIdeaFromScript(body.idea || {});
    if (!idea) return res.status(400).json({ success: false, error: 'Primero extraé el guion y elegí uno de los guiones virales.' });
    const niche = resolveNiche(body);
    const video = pickFreeVideo(client, { isReserved: id => contentQueue.has(id), isMaterial });
    if (!video) return res.json({ success: true, queued: false, reason: 'sin-videos' });
    const item = contentQueue.enqueue({ clientId: client.id, uploadId: video.id, kind: 'reel', idea });
    if (!item) return res.json({ success: true, queued: false, reason: 'ocupado' });
    // Recién cuando quedó en la cola cuenta como "creado" (entrena al bot)
    if (body.itemId && nicheKey(niche)) {
      const entry = store.get(niche);
      if (applyFeedback(entry, str(body.itemId, 300), 'create')) store.save(entry);
    }
    log(`[COLA] ${client.businessName}: reel desde un viral con "${video.filename || video.id}".`);
    res.json({ success: true, queued: true, queueItemId: item.id, video: { id: video.id, name: video.filename || '' } });
  });

  function startScheduler() {
    const tick = () => {
      if (!pcAllows('principal')) return;
      if (!dailyDue(store.lastRunAt())) return;
      store.markDaily(); // se marca antes para que dos ticks no arranquen dos corridas
      runAll().catch(err => {
        store.markDaily(null); // se reintenta en el próximo tick
        log(`🔥 Virales: corrida diaria falló (${err.message})`);
      });
    };
    setTimeout(tick, 6 * 60_000).unref?.();
    setInterval(tick, 30 * 60_000).unref?.();
  }

  return { run, runAll, startScheduler, store, emptyNiche };
}
