/* director-design.js — Arte del Director: usa las piezas de la Fábrica (tarjetas de mensajes de
 * reel-dynamics.js, widgets 3D de Motion Studio en dynamic-fx.js, stickers animados de
 * motion-stickers.js, transiciones y sonidos) sobre el guion de pantalla del Director.
 *
 * Regla anti-encimado: cada pieza tiene ZONA y TIEMPO propios.
 *   arriba (y≈0.22–0.34): gancho / widget «Guardá este video» en el cierre
 *   centro (y≈0.58):      una tarjeta de mensaje o el widget del regalo, nunca dos a la vez
 *   abajo (y≈0.74):       flecha animada del cierre
 *   costado (x≈0.84):     sticker chico, solo junto a la tarjeta que le corresponde
 * La barra derecha de Instagram (x>0.86, y>0.55) y la descripción (y>0.80) quedan libres.
 *
 * window.DirectorDesign = { build(row, plan, index), draw(ctx, row, t, W, H, opts), sceneFor(text) }
 */
(() => {
  'use strict';

  function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const pick = (arr, r) => arr[Math.floor(r() * arr.length) % arr.length];

  // Rol de cada frase de pantalla → tarjeta, emoji y sonido
  const SCREEN_ROLES = [
    { skin: 'card-alert', emoji: '😩', sfx: 'pop' },          // situación / problema
    { skins: ['glass', 'rounded', 'gradient', 'bubble'], emoji: '🤔', sfx: 'ui-click' }, // por qué pasa
    { skin: 'tag', emoji: '⚠️', sfx: 'error-buzz', sticker: 'alert-shake' },            // el error común
    { skin: 'card-step', emoji: '💡', sfx: 'ding-bright' },   // pista sin revelar
    { skins: ['outline', 'neon', 'pill'], emoji: '👀', sfx: 'pop' }
  ];
  // Tarjetas según el tipo de contenido de la Biblia (A–G)
  const ROLES_BY_TYPE = {
    B: ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'].map(e => ({ skin: 'card-step', emoji: e, sfx: 'ui-click' })),          // educación: pasos
    C: [{ skin: 'card-stamp', emoji: '❌', sfx: 'error-buzz' }, { skins: ['glass', 'rounded'], emoji: '🤔', sfx: 'ui-click' },
      { skin: 'tag', emoji: '⚠️', sfx: 'pop' }, { skin: 'card-check', emoji: '✅', sfx: 'correct-chime' }],       // mito → realidad
    D: [{ skins: ['bubble', 'glass'], emoji: '💬', sfx: 'pop' }, { skin: 'card-alert', emoji: '🤔', sfx: 'ui-click' },
      { skins: ['outline', 'gradient'], emoji: '⚖️', sfx: 'pop' }, { skin: 'card-poll', emoji: '🗳️', sfx: 'ding-bright' }], // debate
    E: [{ skins: ['sticker', 'neon'], emoji: '😅', sfx: 'pop' }, { skins: ['bubble', 'pill'], emoji: '🙃', sfx: 'bubble-pop' },
      { skins: ['sticker', 'gradient'], emoji: '😂', sfx: 'pop' }, { skin: 'badge', emoji: '🔥', sfx: 'sparkle' }], // entretenimiento
    F: ['👀', '🛠️', '⚡', '✅'].map((e, n) => ({ skin: n === 3 ? 'card-check' : 'card-step', emoji: e, sfx: 'ui-click' })), // demostración
    G: [{ skins: ['glass', 'rounded'], emoji: '📍', sfx: 'pop' }, { skin: 'card-alert', emoji: '😬', sfx: 'ui-click' },
      { skins: ['outline', 'glass'], emoji: '🔄', sfx: 'pop' }, { skin: 'card-check', emoji: '🙌', sfx: 'correct-chime' }]  // historia
  };
  const IN_ANIMS = ['pop', 'slide-left', 'slide-right', 'zoom-punch', 'bounce-up', 'drop', 'rotate'];
  // Las tarjetas de reel-dynamics se diseñaron chicas (20 px sobre 540): en el Director van 1,5×
  const SCALE = 1.5;
  const CLOSE_BUTTONS = ['btn-glow', 'btn-3d', 'btn-gradient', 'btn-arrow', 'btn-ig', 'btn-tap'];
  // Todas existen en reel-renderer.js; se sortean por reel, así no se repite siempre el mismo corte
  const TRANSITIONS = ['zoom-in', 'whip-pan', 'slide-up', 'flash-white', 'crossfade', 'whip-up', 'scroll-down', 'spin-zoom', 'light-leak', 'glitch-cut', 'circle-reveal', 'wipe-diagonal', 'stack-up', 'portal-iris', 'laser-slice',
    'zoom-blur', 'shake-cut', 'door-open', 'stripes', 'cube-spin', 'blinds-3d', 'diamond-wipe', 'curtain-split', 'whirl-zoom', 'rgb-wave', 'pixelate'];
  // Orden de transiciones sin repetir la misma dos veces seguidas (ni la misma familia: zoom tras zoom)
  const txFamily = id => (/zoom|whirl/.test(id) ? 'zoom' : /whip|slide|scroll|stack/.test(id) ? 'move' : /flash|leak|glitch|rgb|pixel|shake/.test(id) ? 'hit' : 'reveal');
  function transitionSequence(r, n) {
    const out = [];
    for (let k = 0; k < n; k++) {
      let pickId = pick(TRANSITIONS, r);
      for (let tries = 0; tries < 8 && out.length && (pickId === out[out.length - 1] || txFamily(pickId) === txFamily(out[out.length - 1]) || out.includes(pickId)); tries++) pickId = pick(TRANSITIONS, r);
      out.push(pickId);
    }
    return out;
  }
  // Emoji vivo (sticker animado) que acompaña a cada rol de tarjeta
  const LIVE_EMOJI = { '🤔': 'think-tilt', '💡': 'bulb-flicker', '✅': 'clap-hands', '🙌': 'clap-hands', '😂': 'laugh-wobble', '😅': 'laugh-wobble', '🙃': 'laugh-wobble',
    '🔥': 'fire-pulse', '⚠️': 'alert-shake', '❌': 'alert-shake', '👀': 'eyes-look', '💬': 'typing-bubble', '😩': 'mind-blown', '😬': 'mind-blown', '⚡': 'lightning-zap',
    '🛠️': 'star-twinkle', '📍': 'target-hit', '⚖️': 'coin-spin', '🗳️': 'hundred-stamp', '🔄': 'star-twinkle' };
  const LIVE_FALLBACK = ['star-twinkle', 'clap-hands', 'mind-blown', 'bulb-flicker', 'hundred-stamp', 'target-hit'];
  const TOPIC_KEYS = { gastronomia: /gastro|pizza|comida|restaur|cafe|cocina/i, estetica: /estet|belle|spa|uñas|skin/i, fitness: /fit|gym|entren/i, trading: /trading|invers|cripto/i };

  // Escenas animadas (Motion Studio) estilo explicativo: se eligen por lo que dice la frase y se
  // llenan con SUS palabras (los valores de ejemplo de los modelos traen números inventados).
  // Frase COMPLETA (sin cortar a la mitad tipo "TENER UN"): con ScriptClarity se toma la primera idea entera;
  // en etiquetas cortas se sacan las palabras colgadas del final ("de", "un", "para"…).
  const DANGLE = /^(a|al|de|del|el|la|las|lo|los|un|una|unos|unas|y|o|e|u|que|con|sin|en|por|para|tu|tus|su|sus|mi|mis|se|te|me|no|muy|más|mas|es|si|ni|pero|como|cuando)$/i;
  const firstWords = (t, n) => {
    const src = String(t || '').replace(/\s+/g, ' ').trim();
    const C = window.ScriptClarity;
    let out = n >= 5 && C?.phrase ? C.phrase(src, n, { hardMax: n + 3, minWords: 3 }) : '';
    if (!out) {
      const ws = src.replace(/[¿?¡!.,;:]/g, '').split(/\s+/).filter(Boolean).slice(0, n);
      while (ws.length > 1 && DANGLE.test(ws[ws.length - 1])) ws.pop();
      out = ws.join(' ');
    }
    return out.replace(/[¿?¡!.,;:]+$/g, '').replace(/^[¿¡]/, '');
  };
  // Palabra fuerte de la frase (la más larga que no sea relleno) para resaltar
  const STOP = /^(para|como|cuando|porque|sobre|entre|desde|hasta|donde|tenés|tiene|hacer|estás|están|todos|todas|esto|esta|este|pero|más|muy)$/i;
  const keyWord = t => String(t || '').replace(/[¿?¡!.,;:«»"]/g, '').split(/\s+/).filter(w => w.length > 4 && !STOP.test(w)).sort((a, b) => b.length - a.length)[0] || '';
  function sceneFor(text) {
    const t = String(text || '').toLowerCase();
    const pct = t.match(/\b(\d{1,3})\s*%/);
    if (/\bmito|\bmitos\b|te dijeron|no es verdad|falso que/.test(t)) return { id: 'ms-myth-fact', full: true, props: { title: String(text), subtitle: 'Te cuento lo que sí funciona 👇', badge: 'REALIDAD' } };
    if (/(no hagas|error|errores|evitá|dejá de|nunca)/.test(t)) return { id: 'ms-error-dialog', props: { title: firstWords(text, 7), subtitle: '', badge: 'Error común', value: 'Corregirlo' } };
    if (pct && Number(pct[1]) <= 100) return { id: 'ms-progress-ring', props: { title: firstWords(text.replace(pct[0], ''), 3) || 'Resultado', value: pct[1], subtitle: '' } };
    if (/(tip|truco|consejo|hack)/.test(t)) return { id: 'ms-tip-bulb', full: true, props: { title: String(text), value: '1', badge: 'TIP' } };
    if (/(google|buscá|buscando|busca )/.test(t)) return { id: 'ms-search-bar', props: { title: firstWords(text, 6).toLowerCase(), subtitle: '' } };
    if (/(local|dirección|direccion|vení|visitanos|estamos en|sucursal)/.test(t)) return { id: 'ms-map-pin', props: { title: firstWords(text, 5), subtitle: 'Te esperamos' } };
    const daysN = t.match(/\b(\d{1,2})\s*d[ií]as\s+seguid/);
    if (daysN) return { id: 'ms-streak-grid', props: { title: firstWords(text, 5), value: daysN[1] } };
    if (/(secreto|clave|lo importante|la diferencia)/.test(t) && keyWord(text)) return { id: 'ms-highlighter', full: true, props: { title: String(text), value: keyWord(text) } };
    const days = t.match(/\b(\d{1,3})\s*d[ií]as?\b/);
    if (days) return { id: 'calendar-flip', props: { title: firstWords(text, 2).toUpperCase(), subtitle: 'días', value: days[1], badge: 'DÍA' } };
    if (/\b(ia|inteligencia artificial|autom\w*|agente|robot|bot|sistema)\b/.test(t)) return { id: 'terminal-window', props: { title: 'Asistente', subtitle: firstWords(text, 5), value: firstWords(text, 6), badge: 'activo' } };
    if (/(mensaje|\bdm\b|whatsapp|consulta|coment|pregunt)/.test(t)) return { id: t.length % 2 ? 'comment-dm' : 'notif-burst', props: { title: firstWords(text, 3), subtitle: firstWords(text, 6), value: '', badge: 'NUEVO' } };
    if (/(public|aprob|subí|lanz|sacá)/.test(t)) return { id: 'approval-modal', props: { title: `¿${firstWords(text, 5)}?`, subtitle: '', value: 'Aprobar', badge: 'Listo ✓' } };
    if (/(busc|encontr|descubr|revis|mir[aá])/.test(t)) return { id: 'magnifier-scan', props: { title: firstWords(text, 2).toUpperCase(), subtitle: firstWords(text, 6), value: '', badge: 'CLAVE' } };
    if (/(guion|escrib|texto|gancho|frase)/.test(t)) return { id: 'script-rewrite', props: { title: 'guion', subtitle: 'reescribiendo', value: firstWords(text, 7), badge: 'GANCHO' } };
    if (/(video|reel|edit|grab)/.test(t)) return { id: 'timeline-card', props: { title: 'reel.mp4', subtitle: firstWords(text, 5), value: 'Listo', badge: 'EDICIÓN' } };
    return null;
  }

  /* ---------- Escenas variadas: varias opciones por intención + rotación entre reels ----------
   * sceneFor da UNA escena fija por regla (salían siempre las mismas). sceneOptions arma una lista de escenas que
   * encajan con la frase (llenas con SUS palabras, sin inventar cifras) y pickScene elige la menos usada en los
   * reels anteriores (contador guardado), sin repetir dentro del mismo reel. */
  const SCENE_USES_KEY = 'ks-director-scene-uses';
  const readSceneUses = () => { try { return JSON.parse(localStorage.getItem(SCENE_USES_KEY) || '{}') || {}; } catch { return {}; } };
  function countScene(id) {
    const u = readSceneUses();
    u[id] = (Number(u[id]) || 0) + 1;
    try { localStorage.setItem(SCENE_USES_KEY, JSON.stringify(u)); } catch {}
  }
  // «A, B y C» → ['A','B','C'] (2–4 ítems cortos); si no es una lista, []
  function listItems(text) {
    if (!/,/.test(String(text || ''))) return []; // sin comas es una frase con «y», no una lista
    const parts = String(text || '').replace(/[¿?¡!.]/g, '').split(/\s*(?:,|;|\by\b|\be\b)\s*/i).map(s => s.trim()).filter(Boolean);
    if (parts.length < 2 || parts.length > 4 || parts.some(p => p.split(/\s+/).length > 6)) return [];
    return parts.map(p => p[0].toUpperCase() + p.slice(1));
  }
  function sceneOptions(text) {
    const src = String(text || '').trim();
    const t = src.toLowerCase();
    if (!src) return [];
    const out = [];
    const add = (rank, id, props, full = false) => out.push({ rank, id, props, full });
    const base = sceneFor(src);
    if (base) add(0, base.id, base.props, base.full);
    const kw = keyWord(src);
    const pct = t.match(/\b(\d{1,3})\s*%/);
    const num = !pct && t.match(/\b(\d+(?:[.,]\d+)?)\s*(k|mil|x|veces|h|horas|minutos|d[ií]as|clientes|trades|operaciones|seguidores)?\b/);
    if (/\bmito|te dijeron|no es verdad|falso que|nadie te dice/.test(t)) add(0, 'ms-myth-fact', { title: src, subtitle: 'Te cuento lo que sí funciona 👇', badge: 'REALIDAD' }, true);
    if (/(no hagas|error|errores|evitá|evita|dejá de|nunca|peligro|cuidado|riesgo|perd[eé]s|p[eé]rdida|quem)/.test(t)) {
      add(0, 'ms-error-dialog', { title: firstWords(src, 7), subtitle: '', badge: /riesgo|perd|p[eé]rdida|quem/.test(t) ? 'Riesgo' : 'Error común', value: 'Corregirlo' });
    }
    if (/(drawdown|consistencia|cuenta.*cerrada|no pod[eé]s cobrar|l[ií]mite.*p[eé]rdida|fondeo|propfirm)/.test(t)) {
      add(0, 'ms-gauge', { title: firstWords(src, 5) || 'Límite real', value: pct ? pct[1] : '80', subtitle: 'Atención al límite' });
      add(1, 'ms-error-dialog', { title: firstWords(src, 7), subtitle: '', badge: 'Regla clave', value: 'Revisar' });
    }
    if (/(buena decisi[oó]n|mala decisi[oó]n|no operaste|cumplir tu plan|cumpl[ií] mi plan)/.test(t)) {
      add(0, 'ms-versus', { title: 'Buena decisión', badge: 'Mala decisión', subtitle: 'Respetar el plan', value: 'Operar por impulso' });
      add(1, 'ms-checklist', { title: 'Tu regla de hoy', subtitle: 'Escribir 1 regla | Esperar setup | Evaluar plan' });
    }
    if (/(ballena|wyckoff|liquidez|spring|upthrust|canal bajista|rango)/.test(t)) {
      add(0, 'ms-steps', { title: 'Cómo acumulan', subtitle: 'Canal bajista | Rango | Spring | Suba' });
      add(1, 'ms-highlighter', { title: src, value: kw || 'liquidez' }, true);
    }
    if (pct && Number(pct[1]) <= 100) {
      add(0, 'ms-progress-ring', { title: firstWords(src.replace(pct[0], ''), 3) || 'Resultado', value: pct[1], subtitle: '' });
      add(1, 'ms-gauge', { title: firstWords(src.replace(pct[0], ''), 4) || 'Nivel', value: pct[1], subtitle: '' });
    }
    if (num) add(1, 'ms-counter', { title: firstWords(src.replace(num[0], ''), 4) || 'Dato', value: num[0].trim(), subtitle: '' });
    if (/(tip|truco|consejo|hack|regla)/.test(t)) {
      add(0, 'ms-tip-bulb', { title: src, value: '1', badge: 'TIP' }, true);
      if (kw) add(1, 'ms-highlighter', { title: src, value: kw }, true);
    }
    const vs = src.split(/\s+(?:vs\.?|versus|en vez de|en lugar de)\s+/i);
    if (vs.length === 2 && vs.every(x => x.trim())) add(0, 'ms-versus', { title: 'Antes', badge: 'Después', subtitle: firstWords(vs[0], 6), value: firstWords(vs[1], 6) });
    const items = listItems(src);
    if (items.length) {
      add(0, 'ms-checklist', { title: firstWords(src, 3) || 'La clave', subtitle: items.join(' | ') });
      add(1, 'ms-steps', { title: 'Así se hace', subtitle: items.join(' | ') });
      add(1, 'ms-sticky-notes', { title: 'Anotá esto', subtitle: items.join(' | ') });
    }
    if (/[?¿]/.test(src)) {
      add(1, 'ms-quote', { title: src, badge: 'LA PREGUNTA' }, true);
      add(2, 'ms-search-bar', { title: firstWords(src, 6).toLowerCase(), subtitle: '' });
    }
    if (/(secreto|clave|lo importante|la diferencia|lo que nadie)/.test(t) && kw) {
      add(0, 'ms-highlighter', { title: src, value: kw }, true);
    }
    if (/(espera|esper[aá]|paciencia|tiempo|tarda|cargando|proceso)/.test(t)) add(1, 'ms-loading-bar', { title: firstWords(src, 7), value: 'Listo ✓', subtitle: '' });
    // Opciones generales variadas para que cada bloque de apoyo tenga su propia escena 3D sin repetirse ni quedar vacío
    add(3, 'ms-quote', { title: src, badge: 'CLAVE' }, true);
    if (kw) add(3, 'ms-highlighter', { title: src, value: kw }, true);
    add(3, 'ms-tip-bulb', { title: firstWords(src, 8), value: '1', badge: 'IDEA CLAVE' }, true);
    add(3, 'ms-qa-card', { title: firstWords(src, 6), subtitle: 'Idea clave', badge: 'ANÁLISIS' });
    if (kw) add(4, 'ms-slot-word', { title: firstWords(src, 6), value: kw.toUpperCase(), badge: 'FOCO' });
    add(4, 'ms-loading-bar', { title: firstWords(src, 7), value: '100%', subtitle: '' });
    add(4, 'ms-search-bar', { title: firstWords(src, 6).toLowerCase(), subtitle: '' });
    return out;
  }
  /** Elige escena para la frase: la que mejor encaja y menos se usó antes; nunca una ya usada en este reel. */
  /** Rubro del cliente para la red del Director (trading, fitness…). */
  const brainNiche = row => window.DirectorBrain?.nicheOf?.(row) || String(row?.topicId || window.__reelsClientTopic || 'general');

  function pickScene(text, usedInReel, r = Math.random, ctx = null) {
    const DX = window.DynamicFX;
    const uses = readSceneUses();
    const opts = sceneOptions(text).filter(o => !usedInReel.has(o.id) && DX?.byId?.[o.id]);
    if (!opts.length) return null;
    let best = null, bestScore = Infinity;
    const B = window.DirectorBrain;
    if (B && ctx) {
      // La red neuronal elige: las reglas (rank) son el punto de partida y lo aprendido de lotes anteriores decide
      const id = B.choose('scene', opts.map(o => ({ id: o.id, prior: -(o.rank + Math.min(4, (Number(uses[o.id]) || 0) * 0.35)) })),
        { ...ctx, text }, { reel: ctx.reel, avoid: [...usedInReel], rand: r, explore: 0.4 });
      best = opts.find(o => o.id === id) || null;
      if (best) ctx.prev = best.id;
    }
    if (!best) for (const o of opts) {
      const score = o.rank + Math.min(4, (Number(uses[o.id]) || 0) * 0.35) + r() * 0.9;
      if (score < bestScore) { bestScore = score; best = o; }
    }
    usedInReel.add(best.id);
    countScene(best.id);
    return best;
  }

  /**
   * Arte de los tramos de APOYO del estilo Avatar (antes ese estilo no llevaba ninguna escena ni botón).
   * Sobre el avatar no va nada (la cara); en cada apoyo una escena 3D distinta arriba del texto y un emoji vivo;
   * en el cierre CTA, la manito tocando y un widget social.
   * @param {Array<{kind,text,start,dur}>} beats  beats del plan avatar (avatar | broll | template | cta)
   */
  function buildBroll(row, beats, index = 0, { keyword = '' } = {}) {
    const r = rng(hashStr(`${row.hook}|${index}|${Date.now()}`));
    const DX = window.DynamicFX;
    const fx = [], stickers = [], sfx = [];
    const usedScenes = new Set();
    const total = beats.reduce((m, x) => Math.max(m, x.start + x.dur), 1);
    const brain = { niche: brainNiche(row), style: 'avatar', reel: window.DirectorBrain?.reelKey?.(row, index) };
    let side = r() < 0.5 ? 0 : 1;
    const id = (p, k) => `dir-av-${p}-${index}-${k}`;
    const seenBlockScene = new Set();
    const hasVoiceSubs = Boolean(row?.cfg?.lastDirectorStyle === 'asistente' || row?.directorPlan?.style === 'asistente' || (Array.isArray(row?.subtitles) && row.subtitles.length > 0 && window.StudioAudio?.subtitlesOn?.() !== false));
    // En videos con subtítulos hablados, SOLO widgets visuales de datos/pasos (nunca tarjetas que repitan toda la frase)
    const VISUAL_ONLY_IDS = new Set(['ms-progress-ring', 'ms-gauge', 'ms-counter', 'ms-versus', 'ms-checklist', 'ms-steps', 'ms-loading-bar', 'ms-streak-grid', 'calendar-flip']);
    const isTrading = /trading|cripto|propfirm|fondeo|finanza|forex|nasdaq/i.test(`${row?.topicId || ''} ${row?.topic || ''} ${row?.niche || ''} ${window.__reelsClientTopic || ''}`);
    const stepSfx = isTrading ? ['data-tick', 'soft-whoosh-dark', 'check-crystal', 'riser-hit-dark'] : ['soft-whoosh-dark', 'ui-click', 'data-tick', 'check-crystal'];
    const ctaSfx = isTrading ? ['check-crystal', 'riser-hit-dark', 'stamp-slam'] : ['check-crystal', 'ding-bright', 'soft-whoosh-dark'];
    beats.forEach((b, k) => {
      if (b.kind === 'broll' && b.text && b.dur >= 1.5 && DX?.createEffect) {
        const blockKey = b.block !== undefined ? `b:${b.block}` : `k:${k}`;
        if (seenBlockScene.has(blockKey)) return;
        seenBlockScene.add(blockKey);
        const scene = pickScene(b.text, usedScenes, r, Object.assign(brain, { position: b.start / total }));
        const allowScene = scene && (!hasVoiceSubs || VISUAL_ONLY_IDS.has(scene.id));
        if (allowScene) {
          // Zona segura SUPERIOR (y=0.20): nunca tapa la cara, el pecho ni los subtítulos de abajo (0.64–0.80)
          fx.push(DX.createEffect(scene.id, { start: b.start + 0.12, duration: Math.max(1.3, Math.min(3.2, b.dur - 0.18)), x: 0.5, y: hasVoiceSubs ? 0.20 : 0.28, scale: hasVoiceSubs ? 0.84 : 0.92,
            theme: 'dark', auto: true, autoDirector: true, ...scene.props }));
          sfx.push({ id: id('sfx', k), preset: pick(stepSfx, r), time: b.start + 0.1, auto: true, autoDirector: true });
        } else {
          // Solo aire sutil al cambiar de tramo: sin cartel repetido encima de la cara ni de los subtítulos
          sfx.push({ id: id('sfx', k), preset: 'soft-whoosh-dark', time: b.start + 0.05, auto: true, autoDirector: true });
        }
      } else if (b.kind === 'cta') {
        stickers.push({ id: id('tap', k), motionPreset: 'tap-finger', emoji: '👆', x: 0.72, y: 0.68, scale: 0.68, start: b.start + 0.6, duration: Math.max(0.8, b.dur - 0.7), transition: 'pop', autoDirector: true });
        if (DX?.createEffect && DX.byId?.['save-this']) fx.push(DX.createEffect(keyword && DX.byId['ms-keyword-cta'] ? 'ms-keyword-cta' : 'save-this',
          { start: b.start + 0.35, duration: Math.max(0.8, b.dur - 0.35), x: 0.5, y: 0.22, scale: 0.88, theme: 'dark', auto: true, autoDirector: true,
            ...(keyword ? { title: 'Comentá', value: String(keyword).toUpperCase().slice(0, 14), subtitle: 'y te lo mando por mensaje' } : {}) }));
        sfx.push({ id: id('sfx', k), preset: pick(ctaSfx, r), time: b.start + 0.05, auto: true, autoDirector: true });
      } else if (b.kind === 'template') {
        sfx.push({ id: id('sfx', k), preset: 'soft-whoosh-dark', time: b.start + 0.02, auto: true, autoDirector: true });
      }
    });
    return { fx, stickers, sfx };
  }

  function topicEmojis(row) {
    const all = window.ReelDynamics?.TOPIC_EMOJI || {};
    const hay = `${row.topicId || ''} ${row.topic || ''} ${row.niche || ''}`;
    const key = Object.keys(TOPIC_KEYS).find(k => TOPIC_KEYS[k].test(hay));
    return all[key] || all[row.topicId] || all.default || ['✨', '🔥', '💡'];
  }

  /**
   * @param {object} row
   * @param {{ beats: Array<{kind,text,sub?,start,dur}>, keyword: string }} plan beats con start/dur
   * @returns {{ dyn: object[], fx: object[], stickers: object[], sfx: object[], transitions: string[] }}
   */
  function build(row, plan, index = 0) {
    const r = rng(hashStr(`${row.hook}|${index}`));
    const DX = window.DynamicFX;
    const emojis = topicEmojis(row);
    const dyn = [], fx = [], stickers = [], sfx = [];
    let screenN = 0;
    const usedScenes = new Set();
    let liveSide = r() < 0.5 ? 0 : 1;
    const MAX_SCENES = 4;
    const brain = { niche: brainNiche(row), style: 'tarjetas', reel: window.DirectorBrain?.reelKey?.(row, index) };
    const beatsEnd = (plan?.beats || []).reduce((m, x) => Math.max(m, (Number(x.start) || 0) + (Number(x.dur) || 0)), 1);
    const id = (p, k) => `dir-${p}-${index}-${k}`;

    plan.beats.forEach((b, k) => {
      const end = b.start + b.dur;
      if (b.kind === 'hook') {
        sfx.push({ id: id('sfx', k), preset: 'sub-drop', time: Math.max(0.02, b.start), auto: true, autoDirector: true });
        // El sticker acompaña lo que dice el gancho (pregunta → 🤔, error → ⚠️, número → 🤯); si no pide nada, va limpio
        const hookStk = window.PhraseIntent?.hookStickerFor?.(b.text) || null;
        if (hookStk) stickers.push({ id: id('stk', k), motionPreset: hookStk[0], emoji: hookStk[1], x: 0.85, y: 0.105, scale: 0.62, start: b.start + 0.5, duration: Math.max(1, b.dur - 0.6), transition: 'pop', autoDirector: true });
        return;
      }
      if (b.kind === 'close') {
        if (b.variant === 'seguir' && DX?.createEffect) {
          fx.push(DX.createEffect(pick(['instagram-follow', 'glass-follow-card'], r), { start: b.start + 0.05, duration: b.dur + 0.4, x: 0.5, y: 0.56, scale: 1.1, theme: 'dark', auto: true, title: 'SEGUIME PARA MÁS', subtitle: 'Contenido nuevo cada semana' }));
        } else if (b.variant === 'guardar') {
          if (DX?.createEffect) fx.push(DX.createEffect('save-this', { start: b.start + 0.05, duration: b.dur + 0.4, x: 0.5, y: 0.36, scale: 1.15, theme: 'dark', auto: true }));
          dyn.push({ id: id('dyn', k), kind: 'cta', emoji: '📌', text: b.text, start: b.start + 0.4, dur: b.dur, inAnim: 'bounce-up', outAnim: 'fade-slide', align: 'center', zone: 6, variant: 0, skin: pick(CLOSE_BUTTONS, r), tilt: 0, rain: false, scale: SCALE, maxTextW: 240 });
          stickers.push({ id: id('stk', k), motionPreset: 'tap-finger', emoji: '👆', x: 0.72, y: 0.77, scale: 0.7, start: b.start + 0.8, duration: b.dur - 0.4, transition: 'pop', autoDirector: true });
        } else {
          dyn.push({ id: id('dyn', k), kind: 'phrase', emoji: '🗳️', text: b.text, start: b.start + 0.05, dur: b.dur + 0.4, inAnim: 'zoom-punch', outAnim: 'fade-slide', align: 'center', zone: 4, variant: 0, skin: 'card-poll', tilt: 0, rain: false, scale: SCALE, maxTextW: 240 });
          dyn.push({ id: id('btn', k), kind: 'cta', emoji: '💬', text: 'Te leo en comentarios', start: b.start + 0.6, dur: b.dur - 0.2, inAnim: 'bounce-up', outAnim: 'fade-slide', align: 'center', zone: 6, variant: 0, skin: pick(['btn-ig', 'btn-outline', 'btn-glow'], r), tilt: 0, rain: false, scale: SCALE, maxTextW: 240 });
        }
        sfx.push({ id: id('sfx', k), preset: pick(['check-crystal', 'riser-hit-dark', 'data-tick'], r), time: b.start + 0.05, auto: true, autoDirector: true });
        return;
      }
      if (b.kind === 'screen') {
        const roles = ROLES_BY_TYPE[plan.typeCode] || SCREEN_ROLES;
        const role = roles[Math.min(screenN, roles.length - 1)];
        // Escena animada arriba-centro (y≈0.36) y la frase como tarjeta abajo (zona 5): nunca se tocan
        // Máx. 3 escenas por reel y nunca la misma dos veces: el resto va como tarjeta + emoji vivo
        // Escena por lo que dice la frase, rotando entre reels (antes sceneFor daba siempre la misma o ninguna)
        const scene = DX?.createEffect && usedScenes.size < MAX_SCENES ? pickScene(b.text, usedScenes, r, Object.assign(brain, { position: (Number(b.start) || 0) / beatsEnd })) : null;
        if (scene) {
          // Las escenas que ya muestran la frase completa reemplazan la tarjeta (sin texto repetido)
          fx.push(DX.createEffect(scene.id, { start: b.start + 0.05, duration: b.dur - 0.1, x: 0.5, y: scene.full ? 0.5 : 0.36, scale: scene.full ? 1.18 : 1.12, theme: 'dark', auto: true, ...scene.props }));
        }
        screenN++;
        if (!role.sticker && !scene) { // con escena no va: el widget ocupa el ancho y el emoji quedaría encima
          const live = LIVE_EMOJI[role.emoji] || pick(LIVE_FALLBACK, r);
          const ms = window.MotionStickers?.byId?.[live];
          if (ms) {
            liveSide = 1 - liveSide;
            stickers.push({ id: id('live', k), motionPreset: live, emoji: ms.emoji, anim: ms.anim, x: liveSide ? 0.84 : 0.16, y: 0.43, scale: 0.62, start: b.start + 0.35, duration: Math.max(0.8, b.dur - 0.5), transition: pick(['pop', 'bounce', 'zoom'], r), autoDirector: true });
          }
        }
        if (!scene?.full) dyn.push({
          id: id('dyn', k), kind: 'phrase', emoji: (!ROLES_BY_TYPE[plan.typeCode] && screenN === 1) ? pick(emojis, r) : role.emoji, text: b.text,
          start: b.start + 0.05, dur: Math.max(0.9, b.dur - 0.2), inAnim: pick(IN_ANIMS, r), outAnim: 'fade-slide',
          align: 'center', zone: scene ? 5 : 4, variant: k % 3, skin: role.skin || pick(role.skins, r), tilt: 0, rain: false, stepNum: screenN, scale: SCALE, maxTextW: 240
        });
        sfx.push({ id: id('sfx', k), preset: role.sfx, time: b.start + 0.05, auto: true, autoDirector: true });
        if (role.sticker && !scene) stickers.push({ id: id('stk', k), motionPreset: role.sticker, emoji: '⚠️', x: 0.84, y: 0.47, scale: 0.6, start: b.start + 0.3, duration: Math.max(0.8, b.dur - 0.5), transition: 'pop', autoDirector: true });
        return;
      }
      if (b.kind === 'gift') {
        // Regalo legible: tarjeta con lo que se regala (zona media-alta) + botón 3D para comentar
        // (zona media) + manito tocando el botón. Los widgets de Motion Studio son decorativos y su letra no se leía.
        dyn.push({
          id: id('gift', k), kind: 'phrase', emoji: '🎁', text: String(b.text || '').replace(/^🎁\s*/, ''),
          start: b.start + 0.05, dur: b.dur - 0.1, inAnim: 'zoom-punch', outAnim: 'fade-slide', align: 'center', zone: 3, variant: 0,
          skin: 'card-check', tilt: 0, rain: false, scale: SCALE, maxTextW: 240
        });
        dyn.push({
          id: id('btn', k), kind: 'cta', emoji: '💬', text: `Comentá «${plan.keyword}»`,
          start: b.start + 0.45, dur: b.dur - 0.5, inAnim: 'bounce-up', outAnim: 'fade-slide', align: 'center', zone: 5, variant: 0,
          skin: pick(['btn-ig', 'btn-3d', 'btn-glow'], r), tilt: 0, rain: false, scale: SCALE, maxTextW: 240
        });
        // Tarjeta + botón + manito: un solo foco (antes sumaba un cuarto sticker decorativo que competía con el botón)
        stickers.push({ id: id('stk', k), motionPreset: 'tap-finger', emoji: '👆', x: 0.74, y: 0.71, scale: 0.75, start: b.start + 0.8, duration: b.dur - 0.9, transition: 'pop', autoDirector: true });
        sfx.push({ id: id('sfx', k), preset: 'ding-bright', time: b.start + 0.05, auto: true, autoDirector: true });
        return;
      }
      // Cierre: botón «la solución está en la descripción» + flecha + «Guardá este video» arriba
      dyn.push({
        id: id('dyn', k), kind: 'cta', emoji: '👇', text: 'La solución completa está en la descripción',
        start: b.start + 0.05, dur: b.dur + 0.6, inAnim: 'bounce-up', outAnim: 'fade-slide', align: 'center', zone: 4, variant: 0,
        skin: pick(CLOSE_BUTTONS, r), tilt: 0, rain: false, scale: SCALE, maxTextW: 240
      });
      // Un solo pedido por pantalla: botón + flecha a la descripción (antes sumaba «Guardá este video» arriba,
      // dos acciones distintas a la vez y ninguna se hacía)
      stickers.push({ id: id('stk', k), motionPreset: 'arrow-down', emoji: '⬇️', x: 0.5, y: 0.73, scale: 0.75, start: b.start + 0.35, duration: b.dur + 0.3, transition: 'pop', autoDirector: true });
      sfx.push({ id: id('sfx', k), preset: 'check-crystal', time: b.start + 0.05, auto: true, autoDirector: true });
    });

    return { dyn, fx, stickers, sfx, transitions: transitionSequence(r, 8) };
  }

  /** Dibuja tarjetas, widgets 3D y stickers del plan (el gancho lo dibuja reel-director.js). */
  function draw(ctx, row, t, W, H, opts = {}) {
    const d = row?.directorPlan?.design;
    if (!d) return;
    const accent = opts.accent || '#ffd84d';
    try { window.ReelDynamics?.draw(ctx, t, d.dyn, { W, H, colors: { accent } }); } catch (err) { console.warn('[Director dyn]', err); }
    (d.fx || []).forEach(fx => { try { window.DynamicFX?.draw(ctx, fx, t, W, H, accent); } catch (err) { console.warn('[Director fx]', err); } });
    (d.stickers || []).forEach((s, k) => { try { window.MotionStickers?.drawSticker(ctx, s, t, W, H, k, accent); } catch (err) { console.warn('[Director stk]', err); } });
  }

  window.DirectorDesign = Object.freeze({ build, buildBroll, draw, sceneFor, sceneOptions, pickScene });
})();
