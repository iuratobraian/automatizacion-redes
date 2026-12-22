/* Director narrativo: analiza el guion y decide CÓMO se edita cada tramo, antes de montar.
 *
 *  - classifyVideoType(row)          → 'educativo' | 'comercial' | 'storytelling' | 'testimonial' | 'entretenimiento' | 'opinion'
 *  - durationProfile(seconds)        → perfil de ritmo según la duración (ultracorto, corto, medio, largo)
 *  - detectHookType(text, ctx)       → uno de los 10 tipos de apertura (HOOK_TYPES)
 *  - hookVariants(row, n)            → aperturas alternativas tomadas del PROPIO guion (no inventa datos)
 *  - annotateStages(narrative, row)  → a cada etapa le suma emoción, intensidad, plano, texto editorial y SFX sugerido
 *  - shotsFromWords(stages, words)   → planos que cortan en las pausas de la voz, nunca a mitad de palabra
 *  - transitionFor(prev, next, ctx)  → transición elegida por el cambio de etapa (corte limpio por defecto)
 *  - assignSources(shots, sources)   → qué material va en cada plano según su puntaje por etapa
 *
 * Funciona en el navegador (window.NarrativeDirector) y en Node (module.exports). Sin dependencias. */
(root => {
  'use strict';

  const round2 = n => Math.round(Number(n || 0) * 100) / 100;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

  /* ---------- Tipo de video ---------- */

  const TYPE_RULES = [
    ['testimonial', /\b(testimonio|cliente (me|nos) dijo|caso real|rese(ñ|n)a|opini(o|ó)n de|lo que dice)\b/],
    ['storytelling', /\b(historia|cuando (yo|empec|tenia)|hace (\d+|unos|un) (a(ñ|n)os|meses)|me pas(o|ó)|un d(i|í)a|empec(e|é))\b/],
    ['comercial', /\b(oferta|promo|descuento|comprar?|precio|reserv(a|á)|turno|cupos?|nuevo producto|lanzamos|servicio|env(i|í)o)\b/],
    ['opinion', /\b(mito|nadie te dice|la verdad|pol(e|é)mic|no estoy de acuerdo|deja de|basta de|error que)\b/],
    ['entretenimiento', /\b(jaja|meme|cuando tu|pov|reto|challenge|plot twist)\b/],
    ['educativo', /\b(c(o|ó)mo|paso(s)?|tips?|aprend|gu(i|í)a|tutorial|claves?|errores?|por qu(e|é))\b/]
  ];
  const CODE_TYPES = { A: 'educativo', B: 'educativo', C: 'opinion', D: 'opinion', E: 'entretenimiento', F: 'comercial', G: 'storytelling', H: 'testimonial' };

  function classifyVideoType(row = {}) {
    const code = String(row.contentTypeCode || row.contentType || '').trim().charAt(0).toUpperCase();
    const text = norm([row.hook, row.body, row.development, row.problem, row.reveal, row.cta, ...(row.screens || []), ...(row.messages || [])].join(' '));
    for (const [type, re] of TYPE_RULES) if (re.test(text)) return type;
    return CODE_TYPES[code] || 'educativo';
  }

  /* ---------- Duración ---------- */

  const DURATION_PROFILES = Object.freeze({
    ultracorto: { id: 'ultracorto', max: 15, shot: [0.7, 2.0], strongTxRatio: 0.35, maxStages: 4, editorialEvery: 2.5 },
    corto: { id: 'corto', max: 35, shot: [0.9, 2.8], strongTxRatio: 0.3, maxStages: 7, editorialEvery: 4 },
    medio: { id: 'medio', max: 60, shot: [1.2, 3.6], strongTxRatio: 0.25, maxStages: 10, editorialEvery: 6 },
    largo: { id: 'largo', max: Infinity, shot: [1.5, 4.5], strongTxRatio: 0.2, maxStages: 14, editorialEvery: 8 }
  });
  const durationProfile = seconds => Object.values(DURATION_PROFILES).find(p => Number(seconds) <= p.max) || DURATION_PROFILES.largo;

  /* ---------- Aperturas (hooks) ---------- */

  const HOOK_TYPES = Object.freeze({
    visual: 'Imagen o acción sorprendente',
    tipografico: 'Frase corta y contundente',
    pregunta: 'Pregunta que despierta curiosidad',
    contraste: 'Contradicción, error o comparación',
    resultado: 'Primero el resultado, después el cómo',
    problema: 'Situación con la que el público se identifica',
    narrativo: 'Arranca en medio de una historia',
    demostracion: 'Muestra una acción, proceso o producto',
    controvertida: 'Afirmación llamativa que el video defiende',
    transformacion: 'Antes y después'
  });

  const HOOK_RULES = [
    ['transformacion', /\b(antes y despu(e|é)s|antes\b.*\b(ahora|despu(e|é)s)|pas(e|é) de|de \d+ a \d+|transform)/],
    ['contraste', /\b(vs\.?|versus|en vez de|en lugar de|no es .* es|mientras (que )?|la diferencia entre|error)\b/],
    ['resultado', /(\d+\s?(%|k|mil|clientes|ventas|seguidores|kg|d(i|í)as|consultas|pedidos|turnos|reservas|personas|alumnos))|\b(logr(e|é|amos)|consegu(i|í)|result(o|ó|ado))\b/],
    ['controvertida', /\b(mito|nadie te dice|la verdad|deja de|basta de|nunca|jam(a|á)s|est(a|á)s haciendo mal)\b/],
    ['pregunta', /\?|^\s*(¿|por qu(e|é)|c(o|ó)mo|sab(i|í)as)/],
    ['narrativo', /\b(cuando|ayer|hace \d+|un d(i|í)a|me pas(o|ó)|estaba)\b/],
    ['demostracion', /\b(mir(a|á)|as(i|í) se|te muestro|paso a paso|c(o|ó)mo se hace)\b/],
    ['problema', /\b(te pasa|cansad|no (te )?(vende|funciona|alcanza)|siempre te|sent(i|í)s que|frustr)/]
  ];

  /** Tipo de apertura según el texto del gancho y lo que hay disponible (material propio favorece visual/demostración). */
  function detectHookType(text, { hasOwnVideo = false, videoType = '' } = {}) {
    const t = norm(text);
    for (const [type, re] of HOOK_RULES) if (re.test(t)) return type;
    if (hasOwnVideo && (videoType === 'comercial' || videoType === 'testimonial')) return 'demostracion';
    if (hasOwnVideo) return 'visual';
    return String(text || '').split(/\s+/).length <= 7 ? 'tipografico' : 'problema';
  }

  const sentencesOf = text => String(text || '').split(/(?<=[.!?¿])\s+|\n+/).map(s => s.replace(/^[¿¡\s]+|[\s.]+$/g, '').trim()).filter(s => s.split(/\s+/).length >= 3 && s.split(/\s+/).length <= 16);

  /**
   * Aperturas alternativas. Regla: solo reordena o reutiliza frases del propio guion; nunca inventa cifras,
   * resultados ni promesas. Cada variante dice de qué tipo es para poder probarlas en un lote.
   */
  function hookVariants(row = {}, n = 3) {
    const base = String(row.hook || '').trim();
    const pool = [
      ...sentencesOf(row.reveal || row.delivery || ''),
      ...sentencesOf(row.problem || ''),
      ...sentencesOf(row.body || row.development || ''),
      ...(row.screens || []).flatMap(sentencesOf)
    ];
    const out = [];
    const seen = new Set([norm(base)]);
    const push = (text, type, from) => {
      const k = norm(text);
      if (!text || seen.has(k)) return;
      seen.add(k);
      out.push({ text, type, from });
    };
    // 1) Resultado primero: una frase del guion que ya trae un número o un logro
    const withResult = pool.find(s => HOOK_RULES.find(r => r[0] === 'resultado')[1].test(norm(s)));
    if (withResult) push(withResult, 'resultado', 'guion');
    // 2) Pregunta: si el guion ya formula una, se usa tal cual
    const question = pool.find(s => /\?/.test(s)) || (/\?/.test(row.question || '') ? row.question : '');
    if (question) push(question.trim(), 'pregunta', 'guion');
    // 3) Contraste o problema reconocible tomados del cuerpo
    const contrast = pool.find(s => /\b(vs|en vez de|en lugar de|no es|error)\b/i.test(s));
    if (contrast) push(contrast, 'contraste', 'guion');
    const problem = sentencesOf(row.problem || '')[0];
    if (problem) push(problem, 'problema', 'guion');
    // 4) Tipográfico: el mismo gancho recortado a su núcleo (las primeras palabras con sentido completo)
    const words = base.replace(/[¿?¡!.]/g, '').split(/\s+/).filter(Boolean);
    if (words.length > 7) {
      // El recorte no puede terminar en un artículo, preposición o conector («…todos los»): se achica hasta una palabra plena
      const WEAK = /^(el|la|los|las|un|una|unos|unas|de|del|al|a|en|y|o|que|con|por|para|sin|sobre|tu|tus|su|sus|mi|mis|todos|todas|todo|toda|es|son|se|lo|le|les|no|muy|mas|más)$/i;
      let cut = words.slice(0, 6);
      while (cut.length > 3 && WEAK.test(cut[cut.length - 1])) cut = cut.slice(0, -1);
      if (cut.length >= 3 && !WEAK.test(cut[cut.length - 1])) push(cut.join(' '), 'tipografico', 'gancho');
    }
    return out.slice(0, Math.max(0, n));
  }

  /* ---------- Dirección por etapa ---------- */

  const STAGE_DIRECTION = {
    HOOK: { emotion: 'sorpresa', intensity: 0.95, shot: 'detalle/primer plano', editorial: true, sfx: 'impacto' },
    PUENTE: { emotion: 'curiosidad', intensity: 0.6, shot: 'medio', editorial: false, sfx: '' },
    PROBLEMA: { emotion: 'identificación', intensity: 0.55, shot: 'medio', editorial: true, sfx: '' },
    DESARROLLO: { emotion: 'comprensión', intensity: 0.4, shot: 'detalle de proceso', editorial: false, sfx: '' },
    ENTREGA: { emotion: 'claridad', intensity: 0.8, shot: 'plano limpio', editorial: true, sfx: 'revelación' },
    CTA: { emotion: 'confianza', intensity: 0.65, shot: 'plano de marca', editorial: true, sfx: 'cierre' }
  };
  const TYPE_INTENSITY = { entretenimiento: 1.15, opinion: 1.1, comercial: 1.05, educativo: 0.95, storytelling: 0.85, testimonial: 0.8 };

  function annotateStages(narrative, row = {}, { hasOwnVideo = false } = {}) {
    const videoType = classifyVideoType(row);
    const profile = durationProfile(narrative?.total || 0);
    const k = TYPE_INTENSITY[videoType] || 1;
    const hookText = narrative?.stages?.[0]?.narration || row.hook || '';
    const hookType = detectHookType(hookText, { hasOwnVideo, videoType });
    let lastEditorial = -Infinity;
    for (const st of narrative?.stages || []) {
      const d = STAGE_DIRECTION[st.stage] || STAGE_DIRECTION.DESARROLLO;
      const text = norm(st.narration);
      const hasNumber = /\d/.test(text);
      const isComparison = /\b(vs|versus|en vez de|antes|despues|no es)\b/.test(text);
      const isList = /\b(primero|segundo|tercero|paso \d)\b/.test(text);
      // El texto editorial no se repite cada tramo: solo donde hay una idea que destacar y respetando la frecuencia del perfil
      const wantsEditorial = d.editorial || hasNumber || isComparison;
      const editorial = wantsEditorial && (st.stage === 'HOOK' || st.stage === 'CTA' || Number(st.start) - lastEditorial >= profile.editorialEvery);
      if (editorial) lastEditorial = Number(st.start) || 0;
      st.direction = {
        emotion: d.emotion,
        intensity: round2(clamp(d.intensity * k + (hasNumber || isComparison ? 0.1 : 0), 0.2, 1)),
        shot: d.shot,
        editorial,
        graphic: hasNumber ? 'contador' : isComparison ? 'versus' : isList ? 'pasos' : '',
        sfx: d.sfx
      };
    }
    narrative.videoType = videoType;
    narrative.hookType = hookType;
    narrative.profile = profile.id;
    return narrative;
  }

  /* ---------- Planos sincronizados con la voz ---------- */

  const cleanWord = w => String(w || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

  /** Si t cae dentro de una palabra, lo lleva a la mitad de la pausa más cercana (antes o después de esa palabra). */
  function snapToGap(t, words) {
    const i = words.findIndex(w => t > Number(w.start) + 0.01 && t < Number(w.end) - 0.01);
    if (i < 0) return t;
    const before = i > 0 ? (Number(words[i - 1].end) + Number(words[i].start)) / 2 : Number(words[i].start);
    const after = i < words.length - 1 ? (Number(words[i].end) + Number(words[i + 1].start)) / 2 : Number(words[i].end);
    return round2(Math.abs(t - before) <= Math.abs(after - t) ? before : after);
  }

  /**
   * Ajusta las etapas a la voz real: si terminan mucho después de que la voz se calla (etapas que no se encontraron
   * en el audio), se comprimen para que el cierre quede ~1,6 s después de la última palabra; y ningún límite de etapa
   * cae a mitad de palabra. Devuelve true si cambió algo.
   */
  function fitStagesToVoice(narrative, wordTimings = [], voiceDuration = 0) {
    const stages = narrative?.stages || [];
    const words = (wordTimings || []).filter(w => Number(w.end) > Number(w.start)).sort((a, b) => a.start - b.start);
    if (!stages.length || words.length < 4) return false;
    const voiceEnd = Math.max(Number(voiceDuration) || 0, Number(words[words.length - 1].end));
    const last = stages[stages.length - 1];
    let changed = false;
    const total = Number(last.end) || Number(last.start) + Number(last.dur) || 0;
    const target = voiceEnd + 1.6;
    if (total > target + 0.6) {
      const f = target / total;
      for (const st of stages) { st.start = round2(st.start * f); st.end = round2((Number(st.end) || st.start + st.dur) * f); }
      changed = true;
    }
    for (let k = 1; k < stages.length; k++) {
      const snapped = snapToGap(Number(stages[k].start), words);
      if (snapped !== stages[k].start) { stages[k].start = snapped; changed = true; }
      if (stages[k].start < stages[k - 1].start + 0.6) {
        // Separación mínima: se pasa a la primera pausa después de ese punto (nunca a mitad de palabra)
        const min = stages[k - 1].start + 0.6;
        const gap = words.findIndex(w => Number(w.start) >= min);
        stages[k].start = round2(gap > 0 ? (Number(words[gap - 1].end) + Number(words[gap].start)) / 2 : min);
        if (stages[k].start < min) stages[k].start = round2(gap >= 0 ? Number(words[gap].start) - 0.01 : min);
        changed = true;
      }
    }
    // El cierre nunca termina antes de la última palabra
    if ((Number(last.end) || 0) < voiceEnd + 0.2) { last.end = round2(voiceEnd + 0.2); changed = true; }
    for (let k = 0; k < stages.length; k++) {
      const end = k < stages.length - 1 ? stages[k + 1].start : Math.max(Number(stages[k].end) || 0, stages[k].start + 0.8);
      stages[k].end = round2(end);
      stages[k].dur = round2(end - stages[k].start);
    }
    narrative.total = round2(stages[stages.length - 1].end);
    narrative.hookEnd = stages[0].end;
    narrative.deliveryStart = (stages.find(x => x.stage === 'ENTREGA') || {}).start ?? narrative.deliveryStart;
    narrative.ctaStart = last.start;
    return changed;
  }

  /**
   * Divide cada etapa en planos que cortan en las pausas de la voz (o después de una coma/punto), con la
   * duración mínima y máxima del perfil. Sin tiempos por palabra devuelve un plano por etapa (comportamiento anterior).
   */
  function shotsFromWords(stages = [], wordTimings = [], { profile = durationProfile(0), seed = 0 } = {}) {
    const words = (wordTimings || []).filter(w => cleanWord(w.text) && Number(w.end) > Number(w.start));
    if (words.length < 4) return stages.map(st => ({ stage: st.stage, start: st.start, dur: st.dur, stageRef: st }));
    const [minShot, maxShot] = profile.shot;
    const shots = [];
    const bounds = stages.map((st, k) => (k === 0 ? 0 : snapToGap(Number(st.start) || 0, words)));
    stages.forEach((st, sIdx) => {
      const a = bounds[sIdx];
      const b = sIdx === stages.length - 1 ? Math.max(Number(st.end) || 0, a + 0.5) : bounds[sIdx + 1];
      if (!(b > a)) return;
      // Puntos de corte candidatos: mitad de cada pausa entre palabras dentro de la etapa
      const inside = words.filter(w => Number(w.start) >= a - 0.01 && Number(w.end) <= b + 0.01);
      const cuts = [];
      for (let i = 0; i < inside.length - 1; i++) {
        const gap = Number(inside[i + 1].start) - Number(inside[i].end);
        const punct = /[,.;:!?]$/.test(String(inside[i].text).trim());
        // Todo límite entre palabras es un corte posible (nunca a mitad de palabra); las pausas y la puntuación pesan más
        cuts.push({ t: (Number(inside[i].end) + Number(inside[i + 1].start)) / 2, weight: Math.max(0, gap) + (punct ? 0.25 : 0) + (gap >= 0.12 ? 0.2 : 0) });
      }
      // Intensidad alta → planos más cortos; ritmo no uniforme: el objetivo varía con la semilla
      const intensity = st.direction?.intensity ?? 0.5;
      let cursor = a;
      let k = 0;
      while (b - cursor > maxShot) {
        const jitter = ((hash(`${seed}|${sIdx}|${k}`) % 100) / 100) * 0.6 - 0.3;
        const target = clamp(maxShot - (maxShot - minShot) * intensity + jitter, minShot, maxShot);
        const options = cuts.filter(c => c.t - cursor >= minShot && c.t - cursor <= maxShot && b - c.t >= minShot);
        if (!options.length) break;
        // La pausa más marcada cerca del objetivo
        options.sort((x, y) => (Math.abs(x.t - cursor - target) - x.weight) - (Math.abs(y.t - cursor - target) - y.weight));
        const cut = round2(options[0].t);
        shots.push({ stage: st.stage, start: round2(cursor), dur: round2(cut - cursor), stageRef: st });
        cursor = cut;
        k++;
      }
      shots.push({ stage: st.stage, start: round2(cursor), dur: round2(b - cursor), stageRef: st });
    });
    return shots.filter(s => s.dur > 0.05);
  }

  /* ---------- Transiciones por contexto ---------- */

  const TX_STRONG = new Set(['whip-pan', 'whip-up', 'whip-down', 'flash-white', 'glitch-cut', 'spin-zoom', 'shake-cut', 'zoom-blur', 'laser-slice', 'rgb-wave', 'prism-split', 'cube-spin', 'tetris-blocks', 'glass-shatter', 'pixelate']);
  const TX_BY_CONTEXT = {
    hookOut: ['whip-pan', 'zoom-in', 'flash-white', 'spin-zoom', 'whip-up'],
    toProblem: ['fade-black', 'slide-left', 'crossfade', 'zoom-out'],
    toDevelopment: ['slide-left', 'slide-up', 'crossfade', 'scroll-down'],
    reveal: ['circle-reveal', 'light-leak', 'flash-white', 'portal-iris', 'zoom-in'],
    comparison: ['wipe-diagonal', 'curtain-split', 'slide-right', 'door-open'],
    toCta: ['crossfade', 'zoom-in', 'light-leak', 'stack-up'],
    sameStage: ['none']
  };

  /**
   * Corte limpio dentro de una misma etapa; transición solo en los cambios de etapa, elegida por lo que pasa
   * (gancho → desarrollo, revelación, comparación, cierre). Prefiere las del arquetipo y evita repetir la anterior.
   */
  function transitionFor(prev, next, { archTransitions = [], prevTx = '', seed = 0, strongBudget = Infinity } = {}) {
    if (!prev) return 'none';
    if (prev.stage === next.stage) return 'none';
    const text = norm(next.stageRef?.narration || '');
    let ctx = 'toDevelopment';
    if (prev.stage === 'HOOK') ctx = 'hookOut';
    if (next.stage === 'PROBLEMA') ctx = 'toProblem';
    if (/\b(vs|versus|en vez de|antes|despues|no es)\b/.test(text)) ctx = 'comparison';
    if (next.stage === 'ENTREGA') ctx = 'reveal';
    if (next.stage === 'CTA') ctx = 'toCta';
    let pool = TX_BY_CONTEXT[ctx].filter(t => t !== prevTx);
    if (strongBudget <= 0) pool = pool.filter(t => !TX_STRONG.has(t));
    const preferred = pool.filter(t => archTransitions.includes(t));
    const list = preferred.length ? preferred : pool;
    return list.length ? list[seed % list.length] : 'crossfade';
  }
  const isStrongTransition = t => TX_STRONG.has(t);

  /* ---------- Material por plano ---------- */

  /**
   * sources: [{ mediaIndex, stageScores?: { HOOK: 80, ... } }]. Cada plano toma la fuente con mejor puntaje para su
   * etapa, sin repetir la del plano anterior; sin puntajes, alterna en orden (comportamiento anterior).
   */
  function assignSources(shots = [], sources = []) {
    if (!sources.length) return [];
    const used = new Map();
    let prev = null;
    return shots.map((shot, idx) => {
      const scored = sources.map((s, k) => ({ s, k, score: Number(s.stageScores?.[shot.stage]) || 0 }));
      const anyScore = scored.some(x => x.score > 0);
      let pick;
      if (!anyScore) pick = sources[idx % sources.length];
      else {
        const ranked = scored
          .filter(x => sources.length < 2 || x.s !== prev)
          .sort((a, b) => (b.score - (used.get(b.s) || 0) * 6) - (a.score - (used.get(a.s) || 0) * 6));
        pick = ranked[0]?.s || sources[idx % sources.length];
      }
      used.set(pick, (used.get(pick) || 0) + 1);
      prev = pick;
      return pick;
    });
  }

  const api = Object.freeze({
    HOOK_TYPES, DURATION_PROFILES, classifyVideoType, durationProfile, detectHookType, hookVariants,
    annotateStages, shotsFromWords, fitStagesToVoice, snapToGap, transitionFor, isStrongTransition, assignSources
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NarrativeDirector = api;
})(typeof window !== 'undefined' ? window : globalThis);
