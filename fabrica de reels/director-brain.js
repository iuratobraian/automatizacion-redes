/* Cerebro del Director: una red neuronal chica (perceptrón de una capa oculta) que aprende qué elegir.
 *
 * Para cada decisión (escena 3D, plantilla, transición, estilo, botón de CTA…) el Director le pasa las opciones
 * posibles con su puntaje de reglas (prior). La red puntúa cada par «contexto + opción» y elige mezclando:
 *   puntaje = prior + red(contexto, opción) − castigo por repetir + un poco de azar (para probar cosas nuevas).
 * Contexto: rubro del cliente, intención de la frase (mito, error, número, pregunta…), estilo, posición en el
 * reel y la elección anterior del mismo tipo (así aprende qué combina con qué: «sabe unir»).
 * Aprende con premios de 0 a 1: el control de calidad de la AI Video Factory, si el reel se exportó, o si el
 * usuario lo borró / lo rehízo. Los pesos se guardan en localStorage, así mejora con cada lote.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DirectorBrain = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const KEY = 'ks-director-brain-v1';
  const D = 512; // tamaño del vector de entrada (atributos «hasheados»; grande para que no choquen)
  const H = 16; // neuronas ocultas
  const LR = 0.08;
  const MAX_PENDING = 400;

  const store = (() => {
    try { if (typeof localStorage !== 'undefined') return localStorage; } catch (_) {}
    const mem = new Map();
    return { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  })();

  // Azar con semilla: los pesos iniciales son siempre los mismos (resultados reproducibles)
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function freshModel() {
    const r = rng(7);
    const w1 = Array.from({ length: H }, () => Array.from({ length: D }, () => (r() - 0.5) * 0.2));
    return { v: 1, w1, b1: new Array(H).fill(0), w2: Array.from({ length: H }, () => (r() - 0.5) * 0.2), b2: 0, trained: 0, uses: {}, stats: {}, counts: { base: 0, self: 0, real: 0, edits: 0 }, baseVersion: 0, recent: 0.5 };
  }

  let model = null;
  let pending = []; // decisiones esperando premio: { reel, x, type, option }
  function load() {
    if (model) return model;
    try {
      const saved = JSON.parse(store.getItem(KEY) || 'null');
      const fin = a => Array.isArray(a) && a.every(Number.isFinite);
      const ok = saved && saved.v === 1 && Array.isArray(saved.w1) && saved.w1.length === H && saved.w1.every(r => r?.length === D && fin(r))
        && fin(saved.b1) && saved.b1.length === H && fin(saved.w2) && saved.w2.length === H && Number.isFinite(saved.b2);
      if (ok) {
        model = saved;
        model.trained = Number.isFinite(saved.trained) ? saved.trained : 0;
        // Solo decisiones bien formadas (un dato roto no puede trabar el borrado de un reel)
        pending = (Array.isArray(saved.pending) ? saved.pending : [])
          .filter(p => p && typeof p.reel === 'string' && Array.isArray(p.x) && p.x.every(e => Array.isArray(e) && Number.isInteger(e[0]) && e[0] >= 0 && e[0] < D && Number.isFinite(e[1])))
          .slice(-MAX_PENDING);
        model.uses = model.uses || {};
        model.stats = model.stats || {};
        const c = model.counts || {};
        model.counts = { base: +c.base || 0, self: +c.self || 0, real: +c.real || 0, edits: +c.edits || 0 };
        model.baseVersion = Number(model.baseVersion) || 0;
        model.recent = Number.isFinite(model.recent) ? model.recent : 0.5;
        delete model.pending;
        return model;
      }
    } catch (_) {}
    model = freshModel();
    return model;
  }
  function save() {
    // Pesos redondeados a 4 decimales: ocupa menos de la mitad y no cambia lo aprendido
    const r4 = n => Math.round(n * 1e4) / 1e4;
    const slim = { ...model, w1: model.w1.map(r => r.map(r4)), b1: model.b1.map(r4), w2: model.w2.map(r4), b2: r4(model.b2), pending: pending.slice(-MAX_PENDING) };
    try { store.setItem(KEY, JSON.stringify(slim)); } catch (_) {
      // Sin lugar: se guarda sin las decisiones pendientes antes que perder lo aprendido
      try { store.setItem(KEY, JSON.stringify({ ...slim, pending: [] })); } catch (__) {}
    }
  }

  /* ---------- Atributos ---------- */

  function hash(str) {
    let h = 2166136261;
    for (let k = 0; k < str.length; k++) { h ^= str.charCodeAt(k); h = Math.imul(h, 16777619); }
    return (h >>> 0) % D;
  }
  function hashLong(str) {
    let h = 2166136261;
    for (let k = 0; k < str.length; k++) { h ^= str.charCodeAt(k); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  /** Intenciones de una frase del guion (lo que el Director «entiende» del texto). */
  function intents(text) {
    const s = norm(text);
    const out = [];
    if (/mito|te dijeron|no es verdad|falso/.test(s)) out.push('mito');
    if (/error|no hagas|evit|nunca|cuidado|riesgo|perd|pierd/.test(s)) out.push('error');
    if (/\d/.test(s)) out.push('numero');
    if (/%/.test(s)) out.push('porcentaje');
    if (/[?¿]/.test(String(text || ''))) out.push('pregunta');
    if (/tip|truco|consejo|paso|primero|clave/.test(s)) out.push('tip');
    if (/,.*,|\|/.test(s)) out.push('lista');
    if (/ vs |antes|despues|en vez de/.test(s)) out.push('comparacion');
    if (/secreto|nadie te|lo que no/.test(s)) out.push('secreto');
    if (/comenta|guarda|segui|link|escribi|dm/.test(s)) out.push('cta');
    if (!out.length) out.push('general');
    return out;
  }

  /** Vector de entrada para el par contexto + opción (atributos cruzados, así aprende combinaciones). */
  function featurize(ctx = {}, type, option) {
    const x = new Array(D).fill(0);
    const add = (f, v = 1) => { x[hash(f)] += v; };
    const opt = String(option);
    const its = ctx.intents || intents(ctx.text);
    const niche = norm(ctx.niche || 'general').split(/\s+/)[0] || 'general';
    const pos = ctx.position == null ? 'na' : ctx.position < 0.2 ? 'inicio' : ctx.position > 0.8 ? 'final' : 'medio';
    add(`b:${type}`);
    add(`o:${type}:${opt}`);
    add(`on:${type}:${opt}:${niche}`);
    add(`op:${type}:${opt}:${pos}`, 0.7);
    if (ctx.style) add(`os:${type}:${opt}:${ctx.style}`, 0.7);
    if (ctx.prev) add(`seq:${type}:${ctx.prev}>${opt}`, 0.8); // qué combina después de qué
    for (const it of its) add(`oi:${type}:${opt}:${it}`, 1 / its.length + 0.3);
    return x;
  }

  /* ---------- Red ---------- */

  const sig = z => 1 / (1 + Math.exp(-z));
  function forward(x) {
    const m = load();
    const h = new Array(H);
    for (let j = 0; j < H; j++) {
      let z = m.b1[j];
      const w = m.w1[j];
      for (let k = 0; k < D; k++) if (x[k]) z += w[k] * x[k];
      h[j] = Math.tanh(z);
    }
    let o = m.b2;
    for (let j = 0; j < H; j++) o += m.w2[j] * h[j];
    return { h, y: sig(o) };
  }

  /** Un paso de descenso de gradiente (entropía cruzada) hacia el premio `target` (0..1). */
  function trainOne(x, target) {
    const m = load();
    const { h, y } = forward(x);
    const g = y - Math.max(0, Math.min(1, target));
    for (let j = 0; j < H; j++) {
      const gh = g * m.w2[j] * (1 - h[j] * h[j]);
      m.w2[j] -= LR * g * h[j];
      m.b1[j] -= LR * gh;
      const w = m.w1[j];
      for (let k = 0; k < D; k++) if (x[k]) w[k] -= LR * gh * x[k];
    }
    m.b2 -= LR * g;
    m.trained++;
    return y;
  }

  /** Qué tan buena cree la red que es esta opción en este contexto (0..1; 0,5 = no sabe). */
  function predict(ctx, type, option) {
    return forward(featurize(ctx, type, option)).y;
  }

  /**
   * Elige entre opciones. options: [{ id, prior? }] o ids. prior = puntaje de las reglas (más alto = mejor).
   * opts: { reel (clave del reel para el premio), avoid: ids ya usados en el reel, explore (0..1), rand }.
   * Devuelve el id elegido y deja la decisión anotada esperando premio.
   */
  function choose(type, options, ctx = {}, opts = {}) {
    const list = (options || []).map(o => (typeof o === 'object' ? o : { id: o })).filter(o => o && o.id != null);
    if (!list.length) return null;
    const m = load();
    const rand = opts.rand || Math.random;
    // Si lo último salió bien explora menos; si salió mal, prueba más cosas nuevas
    const explore = (opts.explore ?? 0.35) * (1.4 - 0.8 * m.recent);
    const avoid = new Set(opts.avoid || []);
    const priors = list.map(o => Number(o.prior) || 0);
    const pMax = Math.max(...priors), pMin = Math.min(0, ...priors);
    let best = null;
    const scored = [];
    for (let n = 0; n < list.length; n++) {
      const o = list[n];
      const prior = pMax > pMin ? (priors[n] - pMin) / (pMax - pMin) : 0.5;
      const net = predict(ctx, type, o.id);
      const uses = Number(m.uses[`${type}:${o.id}`]) || 0;
      // La red pesa más a medida que aprende: el conocimiento base le da la mitad; tus videos, el resto
      const trust = trustLevel(m);
      const score = (1 - trust) * prior + trust * net * 1.4
        - (avoid.has(o.id) ? 0.9 : 0) - Math.min(0.4, uses * 0.012) + rand() * explore;
      scored.push({ id: String(o.id), net: Math.round(net * 100) / 100, prior: Math.round(prior * 100) / 100 });
      if (!best || score > best.score) best = { id: o.id, score, net, prior };
    }
    m.uses[`${type}:${best.id}`] = (Number(m.uses[`${type}:${best.id}`]) || 0) + 1;
    if (opts.reel) {
      // Por qué la eligió: lo que creía la red, lo que decían las reglas y las otras opciones que pesó
      const alt = scored.filter(x => x.id !== String(best.id)).sort((a, b) => b.net - a.net).slice(0, 2);
      pending.push({ reel: String(opts.reel), type, option: String(best.id), x: sparse(featurize(ctx, type, best.id)),
        why: { net: Math.round(best.net * 100) / 100, prior: Math.round(best.prior * 100) / 100, text: String(ctx.text || '').slice(0, 80), alt } });
      if (pending.length > MAX_PENDING) pending = pending.slice(-MAX_PENDING);
    }
    save();
    return best.id;
  }

  // Los vectores se guardan como pares [índice, valor] (son casi todo ceros)
  const sparse = x => x.map((v, k) => [k, v]).filter(([, v]) => v);
  const dense = sp => { const x = new Array(D).fill(0); for (const [k, v] of sp) x[k] = v; return x; };

  /**
   * Premio para todas las decisiones de un reel (0 = malo, 1 = excelente). Entrena la red y las borra de la espera.
   * keep: true deja las decisiones (para sumar otro premio después, p. ej. QC y luego exportado).
   */
  function reward(reel, value, { keep = false, source = 'real' } = {}) {
    const key = String(reel);
    const mine = pending.filter(p => p.reel === key);
    if (!mine.length) return 0;
    const target = Math.max(0, Math.min(1, Number(value) || 0));
    const m = load();
    try {
      for (let epoch = 0; epoch < 2; epoch++) for (const p of mine) trainOne(dense(p.x), target);
    } catch (_) { pending = pending.filter(p => p.reel !== key); save(); return 0; }
    m.counts[source] = (m.counts[source] || 0) + mine.length;
    if (source === 'real') m.recent = m.recent * 0.85 + target * 0.15;
    // Las estadísticas que se muestran cuentan solo el premio final (no QC + exportado dos veces)
    if (!keep) for (const p of mine) {
      const st = m.stats[`${p.type}:${p.option}`] || (m.stats[`${p.type}:${p.option}`] = { n: 0, sum: 0 });
      st.n++; st.sum += target;
    }
    if (!keep) pending = pending.filter(p => p.reel !== key);
    save();
    return mine.length;
  }

  const trustLevel = m => Math.min(0.8, (m.counts.base > 0 ? 0.45 : Math.min(0.45, m.trained / 300)) + (m.counts.real + m.counts.edits + m.counts.self * 0.3) / 250);

  /** Enseña un ejemplo directo (conocimiento base, autocrítica o una corrección tuya). */
  function teach(type, option, ctx, value, { source = 'base', epochs = 1, persist = true, count = true } = {}) {
    const m = load();
    const x = featurize(ctx || {}, type, option);
    const t = Math.max(0, Math.min(1, Number(value) || 0));
    for (let e = 0; e < epochs; e++) trainOne(x, t);
    if (!count) { if (persist) save(); return; }
    m.counts[source] = (m.counts[source] || 0) + 1;
    if (source === 'edits') {
      const st = m.stats[`${type}:${option}`] || (m.stats[`${type}:${option}`] = { n: 0, sum: 0 });
      st.n++; st.sum += t;
    }
    if (persist) save();
  }

  /** Rubro con el que se aprende y se consulta (una sola fuente para elegir, criticar y aprender). */
  function nicheOf(row) {
    const g = typeof window !== 'undefined' ? window : globalThis;
    return String(row?.topicId || g.__reelsClientTopic || 'general');
  }

  /** Premio para UNA decisión de un reel (la autocrítica juzga cada elección por separado, una sola vez). */
  function rewardChoice(reel, type, option, value, { source = 'self' } = {}) {
    const mine = pending.filter(p => p.reel === String(reel) && p.type === type && p.option === String(option) && !p.selfScored);
    if (!mine.length) return 0;
    const m = load();
    const t = Math.max(0, Math.min(1, Number(value) || 0));
    try { for (const p of mine) { trainOne(dense(p.x), t); p.selfScored = true; } } catch (_) { return 0; }
    m.counts[source] = (m.counts[source] || 0) + mine.length;
    save();
    return mine.length;
  }

  /** Las decisiones de un reel con su «por qué» (para mostrar lo que pensó el Director). */
  function decisionsFor(reel) {
    return pending.filter(p => p.reel === String(reel)).map(p => ({ type: p.type, option: p.option, why: p.why || null }));
  }

  /** Versión del conocimiento base ya cargado (para no repetir el preentrenamiento). */
  function baseVersion(v) {
    const m = load();
    if (v != null) { m.baseVersion = v; save(); }
    return m.baseVersion;
  }

  /** Olvida las decisiones de un reel que se rehízo sin premio (no se le atribuye nada). */
  function forget(reel) {
    pending = pending.filter(p => p.reel !== String(reel));
    save();
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** Puntaje 0–10 desde métricas reales (misma fórmula que ReelBrain). */
  function perfScore(metrics = {}, baseline = 0) {
    const views = Number(metrics.views || metrics.plays || 0);
    const inter = Number(metrics.likes || 0) + 3 * Number(metrics.comments || 0)
      + 4 * Number(metrics.saves || 0) + 5 * Number(metrics.shares || 0);
    const base = Number(baseline) > 0 ? Number(baseline) : Math.max(1, views);
    const reach = clamp(5 + 2.5 * Math.log2(Math.max(0.05, views / base)), 0, 10);
    const engage = views > 0 ? clamp((inter / views) * 100, 0, 10) : 5;
    return Number((reach * 0.55 + engage * 0.45).toFixed(2));
  }

  /**
   * Premia las decisiones de un reel con métricas reales (peso doble frente a una autocrítica).
   * Delega en ReelBrain.learnFromPerformance cuando está disponible; si no, usa la misma fórmula.
   */
  function rewardFromPerformance(reel, { metrics = {}, baseline = 0, features = null } = {}) {
    const rb = globalThis.ReelBrain;
    const fromRb = typeof rb?.learnFromPerformance === 'function'
      ? rb.learnFromPerformance({ id: reel, metrics, baseline, features })
      : null;
    const score = Number.isFinite(fromRb) ? fromRb : perfScore(metrics, baseline);
    const target = clamp(score / 10, 0, 1);
    const first = reward(reel, target, { source: 'real', keep: true });
    const rewarded = first > 0 ? reward(reel, target, { source: 'real', keep: false }) : 0;
    return { score, rewarded };
  }

  /** Resumen para mostrar en la AI Video Factory: qué aprendió y qué le está funcionando. */
  function summary(limit = 3) {
    const m = load();
    const ranked = Object.entries(m.stats).filter(([, s]) => s.n >= 2)
      .map(([k, s]) => ({ key: k, avg: s.sum / s.n, n: s.n })).sort((a, b) => b.avg - a.avg);
    return { trained: m.trained, counts: { ...m.counts }, trust: Math.round(trustLevel(m) * 100) / 100, mood: Math.round(m.recent * 100) / 100, pending: pending.length, best: ranked.slice(0, limit), worst: ranked.slice(-limit).reverse().filter(r => r.avg < 0.5) };
  }

  /** Resumen unificado: DirectorBrain.summary() + ReelBrain.summary() (si está cargado). */
  function unifiedSummary(limit = 3) {
    const rb = globalThis.ReelBrain;
    return { ...summary(limit), reelBrain: typeof rb?.summary === 'function' ? rb.summary() : null };
  }

  /** Clave estable de un reel para anotar sus decisiones y darle el premio después. */
  function reelKey(row, index = 0) {
    if (!row) return `i${index}`;
    // id + guion: los ids posicionales («reel-1») se repiten entre lotes y el índice cambia al borrar filas
    return `r:${row.id || ''}:${hashLong(String(row.hook || row.voiceover || index))}`;
  }

  function reset() {
    model = freshModel();
    pending = [];
    try { store.removeItem(KEY); } catch (_) {}
  }

  return Object.freeze({ flush: () => save(), nicheOf, reelKey, teach, rewardChoice, decisionsFor, baseVersion, choose, reward, rewardFromPerformance, forget, predict, intents, featurize, summary, unifiedSummary, reset, _trainOne: trainOne });
});
