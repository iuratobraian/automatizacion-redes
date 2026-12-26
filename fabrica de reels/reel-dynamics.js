/* Capa dinámica de mensajes para Fábrica de Reels.
 *
 * Crea, para cada reel, una secuencia de mensajes cortos que ENTRAN Y SALEN
 * (gancho de apertura, frases clave, teasers y llamado a la acción final) con
 * emojis animados. Todo es determinista: el mismo reel produce siempre los
 * mismos mensajes, así la vista previa y la exportación coinciden cuadro a cuadro.
 *
 * Los mensajes se dibujan sobre cápsulas de color sólido cuyo texto se elige
 * por luminancia, por eso siempre se leen sin importar el fondo del video.
 *
 * API:  ReelDynamics.beatsFor(row, index, duration, topicId, seed) -> beats[]
 *       ReelDynamics.draw(ctx, t, beats, { colors, avoid, W, H })
 */
(() => {
  const W0 = 540;
  const H0 = 960;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInCubic = t => Math.pow(clamp(t, 0, 1), 3);
  const easeOutBack = t => {
    const p = clamp(t, 0, 1) - 1;
    const s = 1.70158;
    return 1 + p * p * ((s + 1) * p + s);
  };

  /**
   * Frase corta para un chip sin cortar palabras: si no entra, la primera parte completa (hasta «:», «,» o «;»);
   * si tampoco, hasta la última palabra entera con «…». Antes se cortaba a 58 letras («…dolor casi n»).
   */
  const DANGLING = new Set(['a', 'al', 'el', 'la', 'los', 'las', 'lo', 'un', 'una', 'de', 'del', 'en', 'con', 'por', 'para', 'y', 'o', 'que', 'se', 'su', 'tu', 'tus', 'sin', 'pero', 'es', 'no', 'te', 'como', 'más', 'cuando', 'si', 'ni']);
  function shortLine(text, max = 58) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (s.length <= max) return s;
    const clause = s.split(/(?<=[:;,.!?])\s/)[0].replace(/[:;,]$/, '');
    if (clause.length >= 18 && clause.length <= max) return clause;
    const words = s.slice(0, max).split(' ');
    words.pop(); // la última puede venir cortada
    while (words.length > 3 && DANGLING.has(words[words.length - 1].toLowerCase().replace(/[^\p{L}]/gu, ''))) words.pop();
    return `${words.join(' ').replace(/[:;,]$/, '')}…`;
  }

  function hashStr(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const pickFrom = (arr, rnd) => arr[Math.floor(rnd() * arr.length) % arr.length];

  /* ---------- Bancos de contenido ---------- */

  const TOPIC_EMOJI = {
    trading: ['📈', '💹', '🔥', '💰', '⚡'],
    estetica: ['✨', '💅', '💖', '🌸', '😍'],
    gastronomia: ['🍕', '🔥', '😋', '👨‍🍳', '🤤'],
    fitness: ['💪', '🔥', '🏋️', '⚡', '🥇'],
    inmobiliaria: ['🏠', '🔑', '📍', '💎', '✅'],
    ia: ['🤖', '⚡', '🧠', '🚀', '💡'],
    finanzas: ['💸', '📊', '🧾', '💡', '✅'],
    dinero: ['💰', '💸', '📉', '🤑', '💡'],
    psicologia: ['🧠', '💭', '🌱', '❤️', '✨'],
    creadores: ['🎬', '📱', '🔥', '🚀', '⭐'],
    productividad: ['⏱️', '✅', '🎯', '⚡', '🧩'],
    emprendimiento: ['🚀', '💡', '🛒', '💪', '📦'],
    marketing: ['📣', '🎯', '🔥', '💡', '📈'],
    default: ['🔥', '👀', '💡', '🚀', '✨']
  };

  const OPENERS = [
    { e: '👀', t: 'Mirá esto' },
    { e: '⚠️', t: 'Ojo con esto' },
    { e: '🛑', t: 'Pará un segundo' },
    { e: '🤯', t: 'Esto casi nadie lo cuenta' },
    { e: '⏳', t: 'Te lo explico en segundos' },
    { e: '❗', t: 'Error muy común' },
    { e: '🔥', t: 'Si te pasa esto, quedate' },
    { e: '🎯', t: 'Esto es para vos' }
  ];

  const TEASERS = [
    { e: '👇', t: 'Y ahora viene lo importante' },
    { e: '🤫', t: 'Esto cambia todo' },
    { e: '⏭️', t: 'Quedate hasta el final' },
    { e: '✅', t: 'Spoiler: sí funciona' },
    { e: '🧠', t: 'Dato que casi nadie sabe' },
    { e: '😮', t: 'No te lo pierdas' },
    { e: '⚡', t: 'Paso clave' }
  ];

  const CTAS = [
    { e: '💬', t: 'Comentá "QUIERO" y te cuento' },
    { e: '🔖', t: 'Guardalo para no olvidarlo' },
    { e: '📤', t: 'Mandáselo a quien lo necesita' },
    { e: '👇', t: 'Contame tu caso en comentarios' },
    { e: '❤️', t: 'Doble toque si te pasó' },
    { e: '🔁', t: 'Compartilo en tus historias' },
    { e: '🗳️', t: '¿Y vos? Respondé A o B' },
    { e: '🔔', t: 'Seguinos para la parte 2' }
  ];

  const IN_ANIMS = ['pop', 'slide-left', 'slide-right', 'drop', 'zoom-punch', 'rotate', 'bounce-up'];
  const OUT_ANIMS = ['fade-slide', 'shrink', 'slide-out', 'fall'];
  // Alturas seguras (sobre 960 px): por encima de la marca de agua (y≈776) y pie IG.
  const ZONES = [128, 184, 244, 306, 520, 578, 636, 692];
  const ALIGNS = ['left', 'right', 'center', 'left-in', 'right-in'];

  /* Estilos de fondo de los mensajes (todos con bordes redondeados + tarjetas interactivas HyperFrames) */
  const SKINS = [
    { id: 'pill', label: 'Cápsula' },
    { id: 'rounded', label: 'Tarjeta redondeada' },
    { id: 'bubble', label: 'Globo de chat' },
    { id: 'glass', label: 'Vidrio oscuro' },
    { id: 'outline', label: 'Contorno' },
    { id: 'gradient', label: 'Degradé' },
    { id: 'sticker', label: 'Sticker inclinado' },
    { id: 'tag', label: 'Etiqueta con barra' },
    { id: 'badge', label: 'Emoji en círculo' },
    { id: 'neon', label: 'Neón' },
    { id: 'card-alert', label: 'Tarjeta Problema / Alerta' },
    { id: 'card-step', label: 'Tarjeta Paso Numerado' },
    { id: 'card-check', label: 'Tarjeta Solución / Check' },
    { id: 'card-poll', label: 'Tarjeta Encuesta Interactiva' },
    { id: 'card-stamp', label: 'Sello Cinético' }
  ];
  /* Botones para el llamado a la acción final */
  const BUTTONS = [
    { id: 'btn-solid', label: 'Botón sólido' },
    { id: 'btn-3d', label: 'Botón 3D' },
    { id: 'btn-outline', label: 'Botón contorno' },
    { id: 'btn-gradient', label: 'Botón degradé' },
    { id: 'btn-arrow', label: 'Botón con flecha' },
    { id: 'btn-glow', label: 'Botón brillante' },
    { id: 'btn-ig', label: 'Botón estilo Instagram' },
    { id: 'btn-tap', label: 'Botón con manito' }
  ];
  const ALL_STYLES = [...SKINS, ...BUTTONS];

  function keyPhrases(reveal) {
    const out = [];
    String(reveal || '')
      .split(/(?<=[.!?¿¡:;])\s+|\s[—–-]\s/)
      .map(s => s.replace(/^[¿¡"'\s]+|["'\s.]+$/g, '').trim())
      .forEach(sentence => {
        const words = sentence.split(/\s+/);
        if (words.length < 3) return;
        if (words.length <= 11) { out.push(sentence); return; }
        // Frase larga: usar la cláusula más corta que tenga sentido (separada por coma) o recortar
        const clauses = sentence.split(/,\s+/).filter(c => c.split(/\s+/).length >= 3);
        const best = clauses.find(c => c.split(/\s+/).length <= 11);
        out.push(best || (window.ScriptClarity ? window.ScriptClarity.phrase(sentence, 11) : sentence));
      });
    return out;
  }

  const cache = new Map();

  /** Frases del guion para el medio de un reel: problema, desarrollo, mensajes, valor, solución, revelación y pregunta. */
  function storyPhrases(row) {
    const pushItem = (arr, txt, role) => {
      const s = String(txt || '').replace(/\s+/g, ' ').trim();
      if (!s) return;
      if (s.length <= 94) { arr.push({ text: s, role }); return; }
      keyPhrases(s).forEach(k => arr.push({ text: k, role }));
    };
    const items = [];
    (Array.isArray(row.motionScenes) ? row.motionScenes : []).forEach(scene => {
      const role = scene.type === 'list' ? 'problem' : scene.type === 'checklist' || scene.type === 'versus' ? 'value' : scene.type === 'poll' ? 'poll' : scene.type === 'cta' ? 'poll' : 'step';
      pushItem(items, scene.caption || scene.vo, role);
    });
    pushItem(items, row.problem, 'problem');
    pushItem(items, row.development, 'step');
    (Array.isArray(row.messages) ? row.messages : []).slice(0, 6).forEach((m, idx) => {
      const role = idx === 0 && !row.problem ? 'problem' : idx === (row.messages.length - 1) && /\?$/.test(String(m)) ? 'poll' : 'step';
      pushItem(items, m, role);
    });
    pushItem(items, row.value, 'value');
    pushItem(items, row.solution, 'value');
    keyPhrases(row.reveal).forEach(p => items.push({ text: p, role: 'value' }));
    pushItem(items, row.question, 'poll');

    const seen = new Set();
    return items.filter(it => {
      const k = it.text.toLowerCase();
      if (seen.has(k) || it.text.length > 96) return false;
      seen.add(k);
      return true;
    });
  }

  function skinForRole(role, fallbackSkin) {
    if (role === 'problem') return 'card-alert';
    if (role === 'step') return 'card-step';
    if (role === 'value') return 'card-check';
    if (role === 'poll') return 'card-poll';
    return fallbackSkin;
  }

  /**
   * Reel largo (opts.from/opts.to): llena el tramo entre el gancho y la revelación con mensajes que
   * entran y salen, uno por cada corte de clip (opts.cuts) o cada ~2,6 s.
   */
  function longBeats(row, D, rnd, mk, emojis, opts) {
    const from = clamp(Number(opts.from) || 3, 0.5, D);
    const to = clamp(Number(opts.to) || D - 4, from, D);
    const phrases = storyPhrases(row);
    const teasers = TEASERS.slice().sort(() => rnd() - 0.5);
    const out = [];
    // Momentos de entrada: apenas termina el gancho, en cada corte de clip y, si queda un hueco largo, cada ~2,6 s
    const base = [from + 0.2, ...(opts.cuts || []).filter(c => c > from + 1.2 && c < to - 1.2).map(c => c + 0.15)].sort((a, b) => a - b);
    const marks = [];
    base.forEach((m, k) => {
      const end = k + 1 < base.length ? base[k + 1] : to;
      for (let t = m; t < end - 1.3; t += 2.6) marks.push(Number(t.toFixed(2)));
    });
    marks.forEach((start, k) => {
      const next = k + 1 < marks.length ? marks[k + 1] : to;
      const life = clamp(next - start - 0.25, 1.2, 3.4);
      const item = phrases.length && (k % 4 !== 3 || !teasers.length) ? phrases.shift() : null;
      if (item) out.push(mk('phrase', pickFrom(emojis, rnd), item.text, start, life, { skin: skinForRole(item.role, undefined), stepNum: k + 1 }));
      else { const tz = teasers[k % teasers.length]; out.push(mk('teaser', tz.e, tz.t, start, life)); }
    });
    return out;
  }

  const INTERACTION_EMOJI = {
    'palabra-clave': '💬',
    encuesta: '🗳️',
    guardar: '🔖',
    etiquetar: '📤',
    opinion: '👇',
    completar: '✍️',
    experiencia: '💭',
    reto: '⚡',
    dm: '📩',
    adivinar: '🤔'
  };

  const STYLE_BEAT_MAP = {
    'impacto-viral': { skins: ['sticker', 'gradient', 'neon', 'pill'], buttons: ['btn-3d', 'btn-solid', 'btn-glow'] },
    'editorial-lujo': { skins: ['glass', 'outline', 'tag'], buttons: ['btn-outline', 'btn-glow', 'btn-arrow'] },
    'canva-dinamico': { skins: ['bubble', 'rounded', 'sticker', 'gradient'], buttons: ['btn-tap', 'btn-ig', 'btn-gradient'] },
    'educativo-estructurado': { skins: ['rounded', 'tag', 'pill', 'glass'], buttons: ['btn-arrow', 'btn-solid', 'btn-3d'] },
    'cine-storytelling': { skins: ['glass', 'rounded', 'outline'], buttons: ['btn-glow', 'btn-outline', 'btn-solid'] },
    'tech-futuro': { skins: ['neon', 'glass', 'gradient'], buttons: ['btn-gradient', 'btn-glow', 'btn-3d'] },
    'ks-alto-impacto': { skins: ['gradient', 'neon', 'glass'], buttons: ['btn-gradient', 'btn-tap', 'btn-ig'] },
    'limpio-organico': { skins: ['pill', 'glass', 'rounded'], buttons: ['btn-solid', 'btn-tap', 'btn-arrow'] }
  };

  function resolveCtaBeat(row, index) {
    const rawCta = String(row.cta || '').replace(/[📩👇✅❌💾📤🚀]/g, '').trim();
    const interKey = String(row.interaction || '').toLowerCase();
    let emoji = '👇';
    for (const [k, em] of Object.entries(INTERACTION_EMOJI)) {
      if (interKey.includes(k)) { emoji = em; break; }
    }
    if (rawCta) {
      const short = rawCta.length > 46 && window.ScriptClarity ? window.ScriptClarity.fitChars(rawCta, 46) : rawCta;
      return { e: emoji, t: short };
    }
    return CTAS[(hashStr(row.hook || '') + index) % CTAS.length];
  }

  function beatsFor(row, index = 0, duration = 8, topicId = '', seed = 0, opts = {}) {
    if (!row) return [];
    const D = clamp(Number(duration) || 8, 3, 90);
    const isLong = Number.isFinite(Number(opts.from)) && Number.isFinite(Number(opts.to));
    const msgs = Array.isArray(row.messages) ? row.messages.join('|') : '';
    const mode = String(row.narrativeMode || '').toLowerCase() || (index % 4 === 0 ? 'problema' : index % 4 === 1 ? 'tutorial' : index % 4 === 2 ? 'contraste' : 'historia');
    const key = `${row.id || ''}|${index}|${mode}|${D.toFixed(1)}|${row.hook}|${row.hook2 || ''}|${row.cta || ''}|${row.reveal}|${row.visualStyle || ''}|${topicId}|${seed}|${isLong ? `${opts.from}-${opts.to}-${(opts.cuts || []).join(',')}` : ''}|${msgs}`;
    if (cache.has(key)) return cache.get(key);
    if (cache.size > 300) cache.clear();

    const rnd = mulberry32(hashStr(key));
    const emojis = TOPIC_EMOJI[topicId] || TOPIC_EMOJI.default;
    const beats = [];
    let n = 0;
    const styleProfile = STYLE_BEAT_MAP[row.visualStyle] || null;
    const skinsPool = styleProfile ? styleProfile.skins : SKINS.map(s => s.id);
    const btnsPool = styleProfile ? styleProfile.buttons : BUTTONS.map(b => b.id);
    // Cada reel tiene un estilo "principal" (70% de sus mensajes) alineado a su visualStyle
    const reelSkin = row.beatSkin || pickFrom(skinsPool, rnd);

    const mk = (kind, e, text, start, dur, extra = {}) => {
      n += 1;
      return {
        id: `${kind}-${n}`,
        kind,
        emoji: e,
        text,
        start: Math.max(0, start),
        dur: Math.max(0.9, dur),
        inAnim: pickFrom(IN_ANIMS, rnd),
        outAnim: pickFrom(OUT_ANIMS, rnd),
        align: pickFrom(ALIGNS, rnd),
        zone: Math.floor(rnd() * ZONES.length),
        variant: Math.floor(rnd() * 3),
        skin: kind === 'cta' ? pickFrom(btnsPool, rnd) : (reelSkin && rnd() < 0.44 ? reelSkin : pickFrom(skinsPool, rnd)),
        tilt: (rnd() - 0.5) * 0.12,
        rain: false,
        ...extra
      };
    };

    if (isLong) {
      // El gancho y la revelación del reel ya ocupan el principio y el final: acá va hook2 + desarrollo + CTA
      const longList = longBeats(row, D, rnd, mk, emojis, opts);
      if (row.hook2 && longList.length && longList[0].kind === 'teaser') {
        longList[0].kind = 'opener';
        longList[0].text = shortLine(row.hook2);
      } else if (row.hook2 && (!longList.length || longList[0].start > 2.2)) {
        longList.unshift(mk('opener', pickFrom(emojis, rnd), shortLine(row.hook2), Math.max(1.2, (Number(opts.from) || 2.5) - 0.4), 1.8, { inAnim: 'zoom-punch' }));
      }
      beats.push(...longList);
      const cta = resolveCtaBeat(row, index);
      const ctaDur = clamp(D * 0.12, 2, 3);
      beats.push(mk('cta', cta.e, cta.t, Math.max(D - ctaDur - 0.1, Number(opts.to) || 0), ctaDur, { inAnim: pickFrom(['bounce-up', 'pop', 'zoom-punch'], rnd), outAnim: 'fade-slide', rain: false, zone: pickFrom([5, 6, 7], rnd), align: 'center', variant: 0 }));
      cache.set(key, beats);
      return beats;
    }

    // 1) Apertura: prioriza hook2 real del guion para sostener la intriga en el primer tramo
    const op = row.hook2 ? { e: pickFrom(emojis, rnd), t: shortLine(row.hook2) } : pickFrom(OPENERS, rnd);
    beats.push(mk('opener', op.e, op.t, 0.16, Math.min(1.85, D * 0.24), { inAnim: 'zoom-punch', rain: false }));

    // 2) Mensajes intermedios con frases reales (problema, pasos, valor, pregunta) + teasers, escalando hasta 14 beats
    const ctaDur = clamp(D * 0.2, 2.0, 3.2);
    const ctaStart = Math.max(D - ctaDur - 0.1, 2.3);
    const phrases = storyPhrases(row);
    const teasers = TEASERS.slice().sort(() => rnd() - 0.5);
    const usedTeasers = new Set();
    const allowTeasers = !row?.directorPlan;
    const maxByMode = { problema: 9, tutorial: 9, contraste: 8, historia: 8 };
    const maxBeats = Math.min(maxByMode[mode] || 6, clamp(Math.floor(D / 4.2) + 2, 3, 9));
    const gap = mode === 'tutorial' ? (D > 24 ? 4.2 : 3.4) : mode === 'historia' ? 4.6 : (D > 18 ? 4.2 : 2.8);
    let cursor = 1.05 + Math.min(1.85, D * 0.24) + 0.15;
    let mi = 0;
    while (cursor + 1.2 < ctaStart - 0.12 && mi < maxBeats) {
      const usePhrase = phrases.length && (mode === 'tutorial' || mi % (mode === 'historia' ? 5 : 4) !== 3);
      const life = clamp(ctaStart - cursor - 0.15, 1.2, D > 18 ? 2.3 : 1.7);
      if (usePhrase) {
        const item = phrases.shift();
        const sk = skinForRole(item.role, undefined);
        beats.push(mk('phrase', pickFrom(emojis, rnd), item.text, cursor, life, { skin: sk, stepNum: mi + 1 }));
      } else if (allowTeasers) {
        const tz = teasers.find(x => !usedTeasers.has(x.t));
        if (tz) {
          usedTeasers.add(tz.t);
          beats.push(mk('teaser', tz.e, tz.t, cursor, life));
        }
      }
      cursor += gap;
      mi += 1;
    }

    // 3) Llamado a la acción final real del guion
    const cta = resolveCtaBeat(row, index);
    beats.push(mk('cta', cta.e, cta.t, ctaStart, ctaDur, { inAnim: pickFrom(['bounce-up', 'pop', 'zoom-punch'], rnd), outAnim: 'fade-slide', rain: false, zone: pickFrom([5, 6, 7, 1], rnd), align: pickFrom(['center', 'center', 'left-in', 'right-in'], rnd), variant: 0 }));

    cache.set(key, beats);
    return beats;
  }

  /* ---------- Dibujo ---------- */

  function relLumHex(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return 0.5;
    const n = parseInt(m[1], 16);
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
  }

  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  const TEXT_FONT = '"Plus Jakarta Sans","Montserrat","Segoe UI",system-ui,sans-serif';

  function wrap(ctx, text, maxW) {
    const words = String(text).split(/\s+/);
    const lines = [];
    let cur = '';
    words.forEach(w => {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else cur = test;
    });
    if (cur) lines.push(cur);
    return lines; // quien llama decide cuántos renglones entran (nunca se tiran palabras en silencio)
  }

  function animState(b, t) {
    const lp = t - b.start;
    const inP = clamp(lp / 0.4, 0, 1);
    const outP = clamp((b.dur - lp) / 0.32, 0, 1);
    let alpha = 1, dx = 0, dy = 0, sc = 1, rot = 0;

    const e = easeOutCubic(inP);
    const q = 1 - e;
    switch (b.inAnim) {
      case 'slide-left': dx = -170 * q; alpha = e; break;
      case 'slide-right': dx = 170 * q; alpha = e; break;
      case 'drop': dy = -110 * q; alpha = clamp(inP * 2, 0, 1); sc = 0.92 + 0.08 * e; break;
      case 'zoom-punch': sc = 1.7 - 0.7 * easeOutBack(inP); alpha = clamp(inP * 2.5, 0, 1); break;
      case 'rotate': rot = -0.28 * q; sc = 0.6 + 0.4 * easeOutBack(inP); alpha = clamp(inP * 2, 0, 1); break;
      case 'bounce-up': dy = 90 * (1 - easeOutBack(inP)); alpha = clamp(inP * 2.2, 0, 1); break;
      case 'pop':
      default: sc = 0.35 + 0.65 * easeOutBack(inP); alpha = clamp(inP * 2.4, 0, 1); break;
    }

    if (outP < 1) {
      const o = easeInCubic(1 - outP);
      switch (b.outAnim) {
        case 'shrink': sc *= 1 - 0.4 * o; alpha *= outP; break;
        case 'slide-out': dx += (b.align === 'right' ? 1 : -1) * 190 * o; alpha *= clamp(outP * 1.6, 0, 1); break;
        case 'fall': dy += 70 * o; rot += 0.12 * o; alpha *= outP; break;
        case 'fade-slide':
        default: dy -= 36 * o; alpha *= outP; break;
      }
    }
    return { alpha, dx, dy, sc, rot, lp };
  }

  function pickZoneY(b, avoid, usedYs) {
    const pad = 46;
    for (let k = 0; k < ZONES.length; k++) {
      const y = ZONES[(b.zone + k) % ZONES.length];
      const clashAvoid = avoid && y + pad > avoid.y0 && y - pad < avoid.y1;
      const clashUsed = usedYs.some(u => Math.abs(u - y) < 70);
      if (!clashAvoid && !clashUsed) return y;
    }
    return ZONES[b.zone % ZONES.length];
  }

  function drawRain(ctx, b, t, W, H, accent) {
    const lp = t - b.start;
    if (lp < 0 || lp > b.dur + 0.4) return;
    for (let i = 0; i < 6; i++) {
      const delay = i * 0.16;
      const p = clamp((lp - delay) / 1.5, 0, 1);
      if (p <= 0 || p >= 1) continue;
      const h = hashStr(`${b.id}-${i}`);
      const x = 40 + (h % (W - 80));
      const y = H - 170 - 230 * easeOutCubic(p);
      const sway = Math.sin(p * 7 + i) * 16;
      ctx.save();
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.95;
      ctx.translate(x + sway, y);
      ctx.rotate(Math.sin(p * 6 + i) * 0.35);
      const s = 0.8 + 0.5 * Math.sin(p * Math.PI);
      ctx.scale(s, s);
      ctx.font = `30px ${EMOJI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.emoji, 0, 0);
      ctx.restore();
    }
  }

  function draw(ctx, t, beats, opts = {}) {
    if (!Array.isArray(beats) || !beats.length) return;
    const W = opts.W || W0;
    const colors = opts.colors || {};
    const accent = /^#[0-9a-f]{6}$/i.test(colors.accent || '') ? colors.accent : '#ffd84d';
    const usedYs = [];

    beats.forEach(b => {
      if (t < b.start || t > b.start + b.dur + 0.4) return;
      if (b.rain) drawRain(ctx, b, t, W, opts.H || H0, accent);
      if (t > b.start + b.dur) return;

      const st = animState(b, t);
      if (st.alpha <= 0.01) return;

      const isCta = b.kind === 'cta';
      const baseSize = isCta ? 21 : b.kind === 'opener' ? 24 : 20;
      let size = baseSize;
      const maxTextW = Number(b.maxTextW) > 0 ? Number(b.maxTextW) : 330; // el Director lo achica al escalar
      ctx.save();
      ctx.font = `800 ${size}px ${TEXT_FONT}`;
      // Hasta 3 renglones; si la frase es más larga se achica la letra en vez de cortar palabras («…respuesta y»)
      let lines = wrap(ctx, b.text, maxTextW);
      while (lines.length > 3 && size > baseSize * 0.72) {
        size = Math.round(size * 0.9);
        ctx.font = `800 ${size}px ${TEXT_FONT}`;
        lines = wrap(ctx, b.text, maxTextW);
      }
      if (lines.length > 3) lines = [...lines.slice(0, 2), lines.slice(2).join(' ')];
      const lh = size * 1.22;
      const textW = Math.max(...lines.map(l => ctx.measureText(l).width));
      const emojiSize = isCta ? 34 : 38;
      const padX = 20;
      const padY = 13;
      const boxW = textW + padX * 2 + emojiSize + 6 + (b.skin === 'btn-arrow' ? 30 : 0);
      const boxH = Math.max(lines.length * lh + padY * 2, emojiSize + padY);

      const zoneY = pickZoneY(b, opts.avoid, usedYs);
      usedYs.push(zoneY);
      // dx, dy y scale son los ajustes hechos a mano en la vista previa
      const userScale = Number(b.scale) || 1;
      const y = zoneY + (Number(b.dy) || 0);
      const rawCx = (b.align === 'left' ? 24 + boxW / 2
        : b.align === 'right' ? W - 24 - boxW / 2
        : b.align === 'left-in' ? Math.min(W / 2, 70 + boxW / 2)
        : b.align === 'right-in' ? Math.max(W / 2, W - 70 - boxW / 2)
        : W / 2) + (Number(b.dx) || 0);
      const w = boxW * userScale;
      const h = boxH * userScale;
      const maxRight = y > 410 ? W - 68 : W - 20;
      const minLeft = 20;
      const cx = clamp(rawCx, minLeft + w / 2, Math.max(minLeft + w / 2, maxRight - w / 2));
      if (opts.hitBoxes) {
        opts.hitBoxes[`beat:${b.id}`] = { x: cx - w / 2, y: y - h / 2, w, h };
      }

      ctx.globalAlpha = st.alpha;
      ctx.translate(cx + st.dx, y + st.dy);
      ctx.rotate(st.rot + (b.skin === 'sticker' ? (Number(b.tilt) || 0.05) * 1.6 : 0));
      ctx.scale(st.sc * userScale, st.sc * userScale);

      // Fondo: color elegido a mano (b.bg) o automático; el texto se elige por luminancia para que siempre se lea
      const fills = [accent, '#ffffff', '#0e1118'];
      const fill = /^#[0-9a-f]{6}$/i.test(b.bg || '') ? b.bg : (isCta ? accent : fills[b.variant % fills.length]);
      const ink = drawSkin(ctx, b.skin || (isCta ? 'btn-solid' : 'pill'), fill, accent, boxW, boxH, st.lp);

      // Emoji con movimiento propio (rebote + sacudida)
      const ex = -boxW / 2 + padX + emojiSize / 2 - 2;
      const bob = Math.sin(st.lp * 8 + b.zone) * 3.2;
      const shake = Math.sin(st.lp * 14) * 0.14 * (isCta ? 0.5 : 1);
      ctx.save();
      ctx.translate(ex, bob);
      ctx.rotate(shake);
      const pulse = 1 + 0.08 * Math.sin(st.lp * 9);
      ctx.scale(pulse, pulse);
      ctx.font = `${emojiSize - 6}px ${EMOJI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000';
      ctx.fillText(b.emoji, 0, 1);
      ctx.restore();

      // Texto
      ctx.font = `800 ${size}px ${TEXT_FONT}`;
      ctx.fillStyle = ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const tx = -boxW / 2 + padX + emojiSize + 6;
      const top = -((lines.length - 1) * lh) / 2;
      lines.forEach((l, i) => ctx.fillText(l, tx, top + i * lh + 1));
      // Detalles de botón: flecha o manito que "toca"
      if (b.skin === 'btn-arrow') {
        ctx.font = `900 ${size + 2}px ${TEXT_FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText('➜', boxW / 2 - 12 + Math.sin(st.lp * 7) * 3, 1);
      } else if (b.skin === 'btn-tap') {
        const tapP = (st.lp * 1.4) % 1;
        ctx.font = `30px ${EMOJI_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('👆', boxW / 2 - 16, boxH / 2 + 18 - Math.sin(tapP * Math.PI) * 10);
      }
      ctx.restore();
    });
  }

  /** Dibuja el fondo del mensaje según su estilo y devuelve el color de texto legible. */
  function drawSkin(ctx, skin, fill, accent, w, h, lp) {
    const r = Math.min(26, h / 2);
    const x = -w / 2;
    const yTop = -h / 2;
    const darkInk = '#0e1118';
    const inkFor = c => (relLumHex(c) > 0.36 ? darkInk : '#ffffff');
    const shadow = (blur = 16, off = 5, color = 'rgba(0,0,0,0.38)') => { ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.shadowOffsetY = off; };
    const noShadow = () => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; };
    const path = (rad = r, extraH = 0) => { ctx.beginPath(); ctx.roundRect(x, yTop, w, h + extraH, rad); };
    const lighten = (hex, amt) => {
      const n = parseInt(String(hex).slice(1), 16);
      const f = v => Math.max(0, Math.min(255, Math.round(v + 255 * amt)));
      return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
    };
    switch (skin) {
      case 'rounded': shadow(); ctx.fillStyle = fill; path(14); ctx.fill(); noShadow(); return inkFor(fill);
      case 'bubble': {
        shadow(); ctx.fillStyle = fill; path(20); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x + 26, -yTop - 2); ctx.lineTo(x + 18, -yTop + 14); ctx.lineTo(x + 42, -yTop - 2); ctx.closePath(); ctx.fill();
        noShadow(); return inkFor(fill);
      }
      case 'glass':
        shadow(20, 6, 'rgba(0,0,0,0.45)'); ctx.fillStyle = 'rgba(12,14,22,0.62)'; path(); ctx.fill(); noShadow();
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.stroke(); return '#ffffff';
      case 'outline':
        ctx.fillStyle = 'rgba(0,0,0,0.38)'; path(); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = fill === '#0e1118' ? accent : fill; ctx.stroke(); return '#ffffff';
      case 'gradient': {
        const g = ctx.createLinearGradient(x, 0, -x, 0);
        g.addColorStop(0, fill); g.addColorStop(1, lighten(fill === '#ffffff' ? accent : fill, 0.22));
        shadow(); ctx.fillStyle = g; path(); ctx.fill(); noShadow(); return inkFor(fill === '#ffffff' ? accent : fill);
      }
      case 'sticker':
        shadow(10, 4); ctx.fillStyle = '#ffffff'; path(18); ctx.fill(); noShadow();
        ctx.lineWidth = 5; ctx.strokeStyle = fill === '#ffffff' ? accent : fill; ctx.stroke(); return darkInk;
      case 'tag':
        shadow(); ctx.fillStyle = fill; path(12); ctx.fill(); noShadow();
        ctx.fillStyle = fill === accent ? darkInk : accent; ctx.beginPath(); ctx.roundRect(x, yTop, 8, h, [12, 0, 0, 12]); ctx.fill();
        return inkFor(fill);
      case 'badge':
        shadow(); ctx.fillStyle = fill; path(); ctx.fill(); noShadow();
        ctx.fillStyle = fill === '#ffffff' ? accent : '#ffffff';
        ctx.beginPath(); ctx.arc(x + 20 + 17, 0, Math.min(h / 2 - 3, 22), 0, Math.PI * 2); ctx.fill();
        return inkFor(fill);
      case 'neon': {
        const c = fill === '#0e1118' || fill === '#ffffff' ? accent : fill;
        ctx.fillStyle = 'rgba(6,8,14,0.78)'; path(); ctx.fill();
        shadow(18 + Math.sin(lp * 6) * 6, 0, c); ctx.lineWidth = 3; ctx.strokeStyle = c; ctx.stroke(); noShadow(); return '#ffffff';
      }
      /* ---- Botones (llamado a la acción) ---- */
      case 'btn-3d':
        ctx.fillStyle = lighten(fill, -0.25); path(r, 7); ctx.fill();
        ctx.fillStyle = fill; path(); ctx.fill(); return inkFor(fill);
      case 'btn-outline':
        ctx.fillStyle = 'rgba(255,255,255,0.10)'; path(); ctx.fill();
        ctx.lineWidth = 3.5; ctx.strokeStyle = '#ffffff'; ctx.stroke(); return '#ffffff';
      case 'btn-gradient': {
        const g = ctx.createLinearGradient(x, yTop, -x, -yTop);
        g.addColorStop(0, '#ff5f6d'); g.addColorStop(0.5, fill); g.addColorStop(1, '#7b61ff');
        shadow(); ctx.fillStyle = g; path(); ctx.fill(); noShadow(); return '#ffffff';
      }
      case 'btn-glow':
        shadow(26 + Math.sin(lp * 5) * 10, 0, fill); ctx.fillStyle = fill; path(); ctx.fill(); noShadow(); return inkFor(fill);
      case 'btn-ig': {
        const g = ctx.createLinearGradient(x, 0, -x, 0);
        g.addColorStop(0, '#feda75'); g.addColorStop(0.35, '#fa7e1e'); g.addColorStop(0.65, '#d62976'); g.addColorStop(1, '#962fbf');
        shadow(); ctx.fillStyle = g; path(12); ctx.fill(); noShadow(); return '#ffffff';
      }
      case 'btn-arrow': case 'btn-tap': case 'btn-solid':
        shadow(); ctx.fillStyle = fill; path(); ctx.fill(); noShadow();
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke(); return inkFor(fill);
      case 'card-alert':
        shadow(20, 6, 'rgba(0,0,0,0.45)'); ctx.fillStyle = 'rgba(20,12,14,0.88)'; path(14); ctx.fill(); noShadow();
        ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.roundRect(x, yTop, 10, h, [14, 0, 0, 14]); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(239,68,68,0.45)'; path(14); ctx.stroke();
        return '#ffffff';
      case 'card-step':
        shadow(18, 6, 'rgba(0,0,0,0.42)'); ctx.fillStyle = 'rgba(14,18,28,0.86)'; path(16); ctx.fill(); noShadow();
        ctx.fillStyle = accent; ctx.beginPath(); ctx.roundRect(x, yTop, 10, h, [16, 0, 0, 16]); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.beginPath(); ctx.roundRect(x + 14, yTop + h - 5, (w - 28) * clamp(lp / 2.2, 0.15, 1), 3, 2); ctx.fill();
        return '#ffffff';
      case 'card-check':
        shadow(18, 6, 'rgba(0,0,0,0.42)'); ctx.fillStyle = 'rgba(10,24,18,0.86)'; path(16); ctx.fill(); noShadow();
        ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.roundRect(x, yTop, 10, h, [16, 0, 0, 16]); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(34,197,94,0.45)'; path(16); ctx.stroke();
        return '#ffffff';
      case 'card-poll': {
        shadow(20, 6, 'rgba(0,0,0,0.45)'); ctx.fillStyle = 'rgba(14,16,26,0.88)'; path(18); ctx.fill(); noShadow();
        const barP = clamp((lp - 0.35) / 0.8, 0, 1);
        ctx.fillStyle = accent; ctx.globalAlpha *= 0.25;
        ctx.beginPath(); ctx.roundRect(x + 6, yTop + 6, (w - 12) * 0.72 * barP, h - 12, 12); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 2.5; ctx.strokeStyle = accent; path(18); ctx.stroke();
        return '#ffffff';
      }
      case 'card-stamp':
        shadow(12, 4); ctx.fillStyle = 'rgba(12,14,20,0.82)'; path(12); ctx.fill(); noShadow();
        ctx.lineWidth = 4; ctx.strokeStyle = accent; path(12); ctx.stroke();
        return '#ffffff';
      case 'pill':
      default:
        shadow(); ctx.fillStyle = fill; path(); ctx.fill(); noShadow();
        ctx.lineWidth = 2; ctx.strokeStyle = inkFor(fill) === '#ffffff' ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.18)'; ctx.stroke();
        return inkFor(fill);
    }
  }

  window.ReelDynamics = Object.freeze({ beatsFor, draw, shortLine, ZONES, ALIGNS, SKINS, BUTTONS, ALL_STYLES, TOPIC_EMOJI });
})();
