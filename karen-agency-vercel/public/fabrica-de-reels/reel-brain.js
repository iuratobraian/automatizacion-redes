/* reel-brain.js — Memoria que aprende de la Fábrica de Reels (el "bot" del Director/Producción Premium).
 *
 * Aprende de tres señales y las usa en los próximos reels:
 *  1. Correcciones de la persona: cuando reescribe un texto de pantalla o un gancho, el bot aprende
 *     el largo de frase que prefiere, qué frases no le gustan (no las vuelve a proponer) y por cuál
 *     las cambió (la próxima vez usa directamente esa versión).
 *  2. Control de calidad: cada reel evaluado (1–10) suma puntaje a sus decisiones creativas
 *     (arquetipo, diseño de gancho, paleta, música, subtítulos, plantilla).
 *  3. Rendimiento real: si se cargan métricas (vistas, comentarios, guardados…) de un reel publicado,
 *     pesan el triple que el control de calidad, y sus ganchos quedan como ejemplos para la IA.
 *
 * Con eso: ordena las opciones de mejor a peor dejando un 20 % de exploración para no repetirse,
 * ajusta cuántas palabras pone por pantalla y arma "pistas" para que la IA escriba mejores guiones.
 * Universal: navegador (window.ReelBrain, guarda en localStorage) y Node (module.exports).
 */
(root => {
  'use strict';

  const STORAGE_KEY = 'ks-reel-brain-v1';
  const MAX_PRODUCTIONS = 300;
  const MAX_PHRASES = 200;
  const MAX_EXAMPLES = 20;
  const MAX_VALUES_PER_FEATURE = 60;
  const ALPHA = 0.25; // peso de lo nuevo frente a lo aprendido (media móvil)
  const FEATURES = ['archetype', 'hookLayout', 'palette', 'musicTrackId', 'subtitleStyle', 'template', 'pillar', 'contentTypeCode', 'hookFormula', 'interactionType', 'directorStyle'];

  const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const norm = s => clean(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const wordCount = s => clean(s).split(' ').filter(Boolean).length;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function emptyState() {
    return {
      version: 1,
      wordsPerScreen: { value: 0, n: 0 },
      // stats[feature][valor] = { score (0–10), n, perf (0–10 o null), perfN }
      stats: {},
      bannedPhrases: {},   // norm(texto) → { text, n, at }
      replacements: {},    // norm(texto original) → { to, n, at }
      productions: {},     // id del reel → rasgos usados, para atribuir métricas que lleguen después
      bestHooks: [],       // [{ hook, score, at }]
      weakHooks: [],
      updatedAt: ''
    };
  }

  /** Normaliza lo leído de localStorage o importado: tipos correctos y topes de tamaño. */
  function sanitize(data) {
    const base = emptyState();
    if (!data || typeof data !== 'object') return base;
    const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
    const limit = (o, max) => Object.fromEntries(Object.entries(obj(o)).slice(-max));
    const hooks = l => (Array.isArray(l) ? l : []).filter(x => x && typeof x.hook === 'string')
      .slice(0, MAX_EXAMPLES).map(x => ({ hook: clean(x.hook).slice(0, 200), score: num(x.score), at: String(x.at || '') }));
    const stats = {};
    for (const f of FEATURES) {
      const src = limit(obj(data.stats)[f], MAX_VALUES_PER_FEATURE);
      const out = {};
      for (const [k, v] of Object.entries(src)) {
        const s = obj(v);
        out[String(k).slice(0, 80)] = { score: clamp(num(s.score), 0, 10), n: Math.max(0, num(s.n)), perf: s.perf == null ? null : clamp(num(s.perf), 0, 10), perfN: Math.max(0, num(s.perfN)), at: String(s.at || '') };
      }
      if (Object.keys(out).length) stats[f] = out;
    }
    const wp = obj(data.wordsPerScreen);
    return {
      ...base,
      wordsPerScreen: { value: clamp(num(wp.value), 0, 40), n: Math.max(0, num(wp.n)) },
      stats,
      bannedPhrases: limit(data.bannedPhrases, MAX_PHRASES),
      replacements: Object.fromEntries(Object.entries(limit(data.replacements, MAX_PHRASES)).filter(([, v]) => v && typeof v.to === 'string')),
      productions: limit(data.productions, MAX_PRODUCTIONS),
      bestHooks: hooks(data.bestHooks),
      weakHooks: hooks(data.weakHooks),
      updatedAt: String(data.updatedAt || '')
    };
  }

  function createBrain(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
    let state = emptyState();
    try {
      const raw = storage?.getItem(STORAGE_KEY);
      if (raw) state = sanitize(JSON.parse(raw));
    } catch { state = emptyState(); }

    const save = () => {
      state.updatedAt = new Date().toISOString();
      try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
    };

    const ema = (prev, next, n) => (n <= 0 ? next : prev + (next - prev) * Math.max(ALPHA, 1 / (n + 1)));

    function prune(obj, max) {
      const keys = Object.keys(obj);
      if (keys.length <= max) return;
      keys.sort((a, b) => String(obj[a].at || '').localeCompare(String(obj[b].at || '')))
        .slice(0, keys.length - max).forEach(k => delete obj[k]);
    }

    function bump(feature, value, score, kind = 'score') {
      if (!value || !Number.isFinite(score)) return;
      const f = (state.stats[feature] ||= {});
      const key = String(value).slice(0, 80);
      const s = (f[key] ||= { score: 0, n: 0, perf: null, perfN: 0, at: '' });
      s.at = new Date().toISOString();
      prune(f, MAX_VALUES_PER_FEATURE);
      if (kind === 'perf') {
        s.perf = s.perf == null ? score : ema(s.perf, score, s.perfN);
        s.perfN += 1;
      } else {
        s.score = ema(s.score, score, s.n);
        s.n += 1;
      }
    }

    /** Puntaje aprendido de una opción (null si nunca se probó). El rendimiento real pesa 3×. */
    function valueOf(feature, value) {
      const s = state.stats[feature]?.[String(value)];
      if (!s || (!s.n && !s.perfN)) return null;
      const wq = s.n, wp = s.perfN * 3;
      return ((s.score || 0) * wq + (s.perf || 0) * wp) / Math.max(1, wq + wp);
    }

    const api = {
      /** 1. La persona corrigió un texto (gancho, mensaje, etapa en pantalla). */
      learnFromEdit({ field = 'screen', before = '', after = '' } = {}) {
        const b = clean(before), a = clean(after);
        if (!b || norm(a) === norm(b)) return false;
        const at = new Date().toISOString();
        if (a) {
          const w = wordCount(a);
          if (field !== 'hook' && w >= 2 && w <= 30) {
            const wp = state.wordsPerScreen;
            wp.value = ema(wp.value, w, wp.n);
            wp.n += 1;
          }
          state.replacements[norm(b)] = { to: a, n: (state.replacements[norm(b)]?.n || 0) + 1, at };
          prune(state.replacements, MAX_PHRASES);
        }
        // Lo borrado o reescrito por completo no se vuelve a proponer
        const overlap = a ? norm(a).split(' ').filter(x => norm(b).split(' ').includes(x)).length / Math.max(1, wordCount(b)) : 0;
        if (!a || overlap < 0.35) {
          state.bannedPhrases[norm(b)] = { text: b, n: (state.bannedPhrases[norm(b)]?.n || 0) + 1, at };
          prune(state.bannedPhrases, MAX_PHRASES);
        }
        if (field === 'hook' && a) api.rememberHook(a, 8.5, 'best');
        save();
        return true;
      },

      /** 2. Resultado del control de calidad de un reel (0–10) y las decisiones que se usaron. */
      learnFromEvaluation(features = {}, score = 0) {
        const sc = Number(score);
        if (!Number.isFinite(sc) || sc <= 0) return;
        if (features.id) {
          state.productions[features.id] = { ...pickFeatures(features), hook: clean(features.hook).slice(0, 160), at: new Date().toISOString() };
          prune(state.productions, MAX_PRODUCTIONS);
        }
        for (const k of FEATURES) bump(k, features[k], sc);
        save();
      },

      /**
       * 3. Métricas reales de un reel publicado. Se convierten a 0–10 comparando con la mediana de
       * vistas de la cuenta (`baseline`); comentarios, guardados y compartidos pesan más que likes.
       */
      learnFromPerformance({ id = '', metrics = {}, baseline = 0, features = null } = {}) {
        const f = features || state.productions[id];
        if (!f) return null;
        const views = Number(metrics.views || metrics.plays || 0);
        const inter = Number(metrics.likes || 0) + 3 * Number(metrics.comments || 0)
          + 4 * Number(metrics.saves || 0) + 5 * Number(metrics.shares || 0);
        const base = Number(baseline) > 0 ? Number(baseline) : Math.max(1, views);
        const reach = clamp(5 + 2.5 * Math.log2(Math.max(0.05, views / base)), 0, 10);
        const engage = views > 0 ? clamp((inter / views) * 100, 0, 10) : 5;
        const score = Number((reach * 0.55 + engage * 0.45).toFixed(2));
        for (const k of FEATURES) bump(k, f[k], score, 'perf');
        if (f.hook) api.rememberHook(f.hook, score, score >= 6.5 ? 'best' : score < 4 ? 'weak' : '');
        save();
        return score;
      },

      rememberHook(hook, score, bucket = 'best') {
        const h = clean(hook);
        if (!h || !bucket) return;
        const list = bucket === 'weak' ? state.weakHooks : state.bestHooks;
        const i = list.findIndex(x => norm(x.hook) === norm(h));
        if (i >= 0) list.splice(i, 1);
        list.push({ hook: h, score: Number(score) || 0, at: new Date().toISOString() });
        list.sort((a, b) => b.score - a.score);
        list.splice(MAX_EXAMPLES);
      },

      /**
       * Ordena opciones de mejor a peor según lo aprendido. Lo nunca probado recibe un bono de
       * curiosidad y, con probabilidad `explore`, se deja el orden original para seguir probando.
       */
      rank(feature, candidates = [], { explore = 0.2, rnd = Math.random } = {}) {
        const list = [...new Set(candidates.filter(Boolean))];
        if (list.length < 2) return list;
        if (rnd() < explore) {
          // Exploración: orden al azar para seguir probando opciones nuevas
          const sh = list.slice();
          for (let k = sh.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [sh[k], sh[j]] = [sh[j], sh[k]]; }
          return sh;
        }
        const scored = list.map((c, idx) => {
          const v = valueOf(feature, c);
          const n = (state.stats[feature]?.[c]?.n || 0) + (state.stats[feature]?.[c]?.perfN || 0);
          // Sin datos: puntaje neutro 8 + bono que baja a medida que se prueba
          const val = v == null ? 8.4 : v + 1.2 / Math.sqrt(n + 1);
          return { c, val, idx };
        });
        scored.sort((a, b) => (b.val - a.val) || (a.idx - b.idx));
        return scored.map(x => x.c);
      },

      /** Palabras por pantalla que prefiere la persona (o el valor por defecto si no hay datos). */
      wordsPerScreen(fallback = 11) {
        const wp = state.wordsPerScreen;
        if (wp.n < 3) return fallback;
        return Math.round(clamp(wp.value + 1, 6, 16));
      },

      /** ¿Hay algo aprendido sobre esta opción? */
      known(feature, value) {
        return valueOf(feature, value) != null;
      },

      isBanned(text) {
        return Boolean(state.bannedPhrases[norm(text)]);
      },

      /** Si la persona ya corrigió este mismo texto antes, devuelve su versión. */
      rewrite(text) {
        const r = state.replacements[norm(text)];
        return r ? r.to : text;
      },

      /** Pistas breves para el generador de guiones con IA (se mandan junto al pedido). */
      promptHints(maxChars = 600) {
        const lines = [];
        const best = state.bestHooks.slice(0, 4).map(x => `"${x.hook}"`);
        if (best.length) lines.push(`Ganchos que mejor funcionaron (imitá el estilo, no los copies): ${best.join(' · ')}`);
        const weak = state.weakHooks.slice(0, 3).map(x => `"${x.hook}"`);
        if (weak.length) lines.push(`Ganchos que rindieron poco (evitá ese estilo): ${weak.join(' · ')}`);
        if (state.wordsPerScreen.n >= 3) lines.push(`Textos de pantalla de ~${api.wordsPerScreen()} palabras, siempre frases completas.`);
        const banned = Object.values(state.bannedPhrases).sort((a, b) => b.n - a.n).slice(0, 4).map(x => `"${x.text}"`);
        if (banned.length) lines.push(`Frases que la marca descartó (no las uses): ${banned.join(' · ')}`);
        const top = feature => {
          const ranked = Object.keys(state.stats[feature] || {}).map(k => ({ k, v: valueOf(feature, k) })).filter(x => x.v != null && x.v >= 8).sort((a, b) => b.v - a.v);
          return ranked.slice(0, 2).map(x => x.k);
        };
        const pillars = top('pillar');
        if (pillars.length) lines.push(`Pilares con mejores resultados: ${pillars.join(', ')}.`);
        const interactions = top('interactionType');
        if (interactions.length) lines.push(`Tipos de interacción con mejor respuesta: ${interactions.join(', ')}.`);
        const styles = top('directorStyle');
        if (styles.length) lines.push(`Estilos de dirección con mejores resultados: ${styles.join(', ')}.`);
        const kept = [];
        for (const l of lines) {
          if ([...kept, l].join('\n').length > maxChars) break;
          kept.push(l);
        }
        return kept.join('\n');
      },

      summary() {
        const top = feature => Object.keys(state.stats[feature] || {})
          .map(k => ({ value: k, score: Number((valueOf(feature, k) || 0).toFixed(2)), n: (state.stats[feature][k].n || 0) + (state.stats[feature][k].perfN || 0) }))
          .sort((a, b) => b.score - a.score).slice(0, 3);
        return {
          productions: Object.keys(state.productions).length,
          edits: Object.keys(state.replacements).length,
          wordsPerScreen: api.wordsPerScreen(),
          bestHooks: state.bestHooks.slice(0, 5),
          best: Object.fromEntries(FEATURES.map(f => [f, top(f)]).filter(([, v]) => v.length)),
          updatedAt: state.updatedAt
        };
      },

      export() { return JSON.parse(JSON.stringify(state)); },
      import(data) {
        if (!data || typeof data !== 'object') return false;
        state = sanitize(data);
        save();
        return true;
      },
      reset() { state = emptyState(); save(); }
    };

    function pickFeatures(f) {
      return Object.fromEntries(FEATURES.filter(k => f[k]).map(k => [k, String(f[k])]));
    }

    return api;
  }

  const defaultBrain = createBrain();
  const api = Object.assign(defaultBrain, { createBrain, STORAGE_KEY });

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ReelBrain = api;
})(typeof window !== 'undefined' ? window : globalThis);
