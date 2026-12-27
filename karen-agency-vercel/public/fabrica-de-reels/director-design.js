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

  // Lista blanca editorial: únicamente gráficos/titulares sobrios y útiles (cero neón, glitch, explosiones ni emojis 3D)
  const CLEAN_EDITORIAL_FX = new Set([
    'ms-myth-fact', 'ms-versus', 'ms-checklist', 'ms-steps', 'ms-progress-ring',
    'ms-gauge', 'ms-counter', 'ms-highlighter', 'ms-quote',
    'growth-curve', 'glass-metric', 'cinematic-headline', 'spotlight-reveal'
  ]);
  const SOBER_SFX_POOL = ['sub-drop', 'soft-whoosh-dark', 'data-tick', 'check-crystal', 'ui-click'];
  const MAX_CLEAN_FX = 2;
  const MAX_SOBER_SFX = 3;
  const MIN_SFX_GAP = 3.5;

  function trimSfx(list = [], maxCount = MAX_SOBER_SFX, minGap = MIN_SFX_GAP) {
    const allowed = new Set(SOBER_SFX_POOL);
    const cleaned = (Array.isArray(list) ? list : [])
      .filter(Boolean)
      .map(s => ({ ...s, preset: allowed.has(s.preset) ? s.preset : 'soft-whoosh-dark' }))
      .sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
    const spaced = [];
    for (const s of cleaned) {
      if (!spaced.length || (Number(s.time) || 0) - (Number(spaced[spaced.length - 1].time) || 0) >= minGap) {
        spaced.push(s);
      }
    }
    if (spaced.length <= maxCount) return spaced;
    // Priorizar inicio, punto medio y cierre
    return [spaced[0], spaced[Math.floor(spaced.length / 2)], spaced[spaced.length - 1]].slice(0, maxCount);
  }

  // Rol de cada frase de pantalla → tarjeta sobria y sonido discreto
  const SCREEN_ROLES = [
    { skin: 'card-alert', emoji: '', sfx: 'ui-click' },
    { skins: ['glass', 'rounded'], emoji: '', sfx: 'soft-whoosh-dark' },
    { skin: 'tag', emoji: '', sfx: 'data-tick' },
    { skin: 'card-step', emoji: '', sfx: 'ui-click' },
    { skins: ['outline', 'glass'], emoji: '', sfx: 'soft-whoosh-dark' }
  ];
  // Tarjetas según el tipo de contenido de la Biblia (A–G), limpias sin emojis de relleno
  const ROLES_BY_TYPE = {
    B: [1, 2, 3, 4, 5].map(() => ({ skin: 'card-step', emoji: '', sfx: 'ui-click' })),
    C: [{ skin: 'card-stamp', emoji: '', sfx: 'data-tick' }, { skins: ['glass', 'rounded'], emoji: '', sfx: 'soft-whoosh-dark' },
      { skin: 'tag', emoji: '', sfx: 'ui-click' }, { skin: 'card-check', emoji: '', sfx: 'check-crystal' }],
    D: [{ skins: ['glass', 'rounded'], emoji: '', sfx: 'ui-click' }, { skin: 'card-alert', emoji: '', sfx: 'soft-whoosh-dark' },
      { skins: ['outline', 'glass'], emoji: '', sfx: 'ui-click' }, { skin: 'card-poll', emoji: '', sfx: 'check-crystal' }],
    E: [{ skins: ['glass', 'rounded'], emoji: '', sfx: 'ui-click' }, { skins: ['outline', 'glass'], emoji: '', sfx: 'soft-whoosh-dark' },
      { skins: ['glass', 'rounded'], emoji: '', sfx: 'ui-click' }, { skin: 'badge', emoji: '', sfx: 'check-crystal' }],
    F: [0, 1, 2, 3].map(n => ({ skin: n === 3 ? 'card-check' : 'card-step', emoji: '', sfx: 'ui-click' })),
    G: [{ skins: ['glass', 'rounded'], emoji: '', sfx: 'soft-whoosh-dark' }, { skin: 'card-alert', emoji: '', sfx: 'ui-click' },
      { skins: ['outline', 'glass'], emoji: '', sfx: 'soft-whoosh-dark' }, { skin: 'card-check', emoji: '', sfx: 'check-crystal' }]
  };
  const IN_ANIMS = ['fade-slide', 'slide-up'];
  // Las tarjetas de reel-dynamics se diseñaron chicas (20 px sobre 540): en el Director van 1,5×
  const SCALE = 1.5;
  const CLOSE_BUTTONS = ['btn-outline', 'btn-arrow', 'btn-ig'];
  // Corte seco predominante; transiciones suaves solo de forma ocasional
  const TRANSITIONS = ['none', 'none', 'none', 'crossfade', 'slide-up'];
  function transitionSequence(r, n) {
    const out = [];
    for (let k = 0; k < n; k++) {
      let pickId = pick(TRANSITIONS, r);
      if (out.length && pickId !== 'none' && out[out.length - 1] !== 'none') pickId = 'none';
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
    if (/\bmito|\bmitos\b|te dijeron|no es verdad|falso que/.test(t)) return { id: 'ms-myth-fact', full: true, props: { title: firstWords(text, 6), subtitle: '', badge: 'REALIDAD' } };
    if (pct && Number(pct[1]) <= 100) return { id: 'ms-progress-ring', props: { title: firstWords(text.replace(pct[0], ''), 3) || 'Resultado', value: pct[1], subtitle: '' } };
    if (/(secreto|clave|lo importante|la diferencia)/.test(t) && keyWord(text)) return { id: 'ms-highlighter', full: true, props: { title: firstWords(text, 6), value: keyWord(text) } };
    const vs = String(text || '').split(/\s+(?:vs\.?|versus|en vez de|en lugar de)\s+/i);
    if (vs.length === 2 && vs.every(x => x.trim())) return { id: 'ms-versus', props: { title: 'Antes', badge: 'Después', subtitle: firstWords(vs[0], 4), value: firstWords(vs[1], 4) } };
    const items = listItems(text);
    if (items.length) return { id: 'ms-checklist', props: { title: firstWords(text, 3) || 'Clave', subtitle: items.join(' | ') } };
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
    const add = (rank, id, props, full = false) => {
      if (CLEAN_EDITORIAL_FX.has(id)) out.push({ rank, id, props, full });
    };
    const kw = keyWord(src);
    const pct = t.match(/\b(\d{1,3})\s*%/);
    const num = !pct && t.match(/\b(\d+(?:[.,]\d+)?)\s*(k|mil|x|veces|h|horas|minutos|d[ií]as|clientes|trades|operaciones|seguidores)\b/);
    const shortHead = firstWords(src, 5);
    const shortKey = (kw || firstWords(src, 2)).toUpperCase().slice(0, 18);

    // Solo señales estructurales reales: mito, porcentaje/cifra comprobada, comparación, lista o titular clave
    if (/\bmito|te dijeron|no es verdad|falso que|nadie te dice/.test(t)) {
      add(0, 'ms-myth-fact', { title: shortHead, subtitle: '', badge: 'REALIDAD' }, true);
    }
    if (/(buena decisi[oó]n|mala decisi[oó]n|no operaste|cumplir tu plan|cumpl[ií] mi plan)/.test(t)) {
      add(0, 'ms-versus', { title: 'Buena decisión', badge: 'Mala decisión', subtitle: 'Respetar el plan', value: 'Operar por impulso' });
      add(1, 'ms-checklist', { title: 'Tu regla de hoy', subtitle: 'Escribir 1 regla | Esperar setup | Evaluar plan' });
    }
    if (/(drawdown|consistencia|cuenta.*cerrada|no pod[eé]s cobrar|l[ií]mite.*p[eé]rdida|fondeo|propfirm)/.test(t)) {
      add(0, 'ms-gauge', { title: shortHead || 'Límite real', value: pct ? pct[1] : '80', subtitle: 'Atención al límite' });
    }
    if (pct && Number(pct[1]) <= 100) {
      add(0, 'ms-progress-ring', { title: firstWords(src.replace(pct[0], ''), 3) || 'Resultado', value: pct[1], subtitle: '' });
      add(1, 'ms-gauge', { title: firstWords(src.replace(pct[0], ''), 4) || 'Nivel', value: pct[1], subtitle: '' });
    } else if (num) {
      add(0, 'ms-counter', { title: firstWords(src.replace(num[0], ''), 3) || 'Dato', value: num[0].trim(), subtitle: '' });
      const posNum = t.match(/\+\s?\d+(?:[.,]\d+)?\s*%?|\b\d+(?:[.,]\d+)?\s*(?:%|k|mil|x|veces|clientes|seguidores|ventas)\b/);
      if (posNum && /(gan|crec|sub|m[aá]s|result|factur|vend|seguidor|client)/.test(t)) {
        const v = posNum[0].replace(/\s/g, '');
        add(1, 'growth-curve', { title: shortHead.toUpperCase(), subtitle: '', value: v.startsWith('+') ? v : `+${v}`, badge: 'DATO' });
        add(1, 'glass-metric', { title: shortHead.toUpperCase(), subtitle: '', value: v, badge: 'DATO' });
      }
    }
    const vs = src.split(/\s+(?:vs\.?|versus|en vez de|en lugar de)\s+/i);
    if (vs.length === 2 && vs.every(x => x.trim())) {
      add(0, 'ms-versus', { title: 'Antes', badge: 'Después', subtitle: firstWords(vs[0], 4), value: firstWords(vs[1], 4) });
    }
    const items = listItems(src);
    if (items.length) {
      add(0, 'ms-checklist', { title: firstWords(src, 3) || 'Clave', subtitle: items.join(' | ') });
      add(1, 'ms-steps', { title: 'Paso a paso', subtitle: items.join(' | ') });
    }
    if (/(secreto|clave|lo importante|la diferencia|lo que nadie)/.test(t) && kw) {
      add(1, 'ms-highlighter', { title: shortHead, value: kw }, true);
      add(2, 'spotlight-reveal', { title: shortKey, subtitle: '', value: '', badge: 'CLAVE' });
    }
    if (/(en realidad|la diferencia|en cambio|distinto)/.test(t) && kw) {
      add(2, 'cinematic-headline', { title: shortKey, subtitle: '', value: '', badge: 'CLAVE' });
    }
    if (/[?¿]/.test(src) && src.length <= 70) {
      add(2, 'ms-quote', { title: firstWords(src, 6), badge: '' }, true);
    }
    return out;
  }
  /** Elige escena para la frase: la que mejor encaja y menos se usó antes; nunca una ya usada en este reel. */
  /** Rubro del cliente para la red del Director (trading, fitness…). */
  const brainNiche = row => window.DirectorBrain?.nicheOf?.(row) || String(row?.topicId || window.__reelsClientTopic || 'general');

  function pickScene(text, usedInReel, r = Math.random, ctx = null, allow = null) {
    const DX = window.DynamicFX;
    const uses = readSceneUses();
    const seen = new Set();
    const opts = sceneOptions(text).filter(o => !usedInReel.has(o.id) && DX?.byId?.[o.id] && (!allow || allow(o.id)) && !seen.has(o.id) && seen.add(o.id));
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

  // Botones CTA sobrios: sin corazones neón, hologramas ni explosiones
  const CTA_POOLS = {
    keyword: ['ms-keyword-cta', 'comment-below'],
    guardar: ['save-this'],
    seguir: ['instagram-follow', 'glass-follow-card']
  };
  function pickCta(kind, r = Math.random) {
    const DX = window.DynamicFX;
    if (!DX?.createEffect) return null;
    const uses = readSceneUses();
    const pool = (CTA_POOLS[kind] || CTA_POOLS.guardar).filter(x => DX.byId?.[x]);
    if (!pool.length) return null;
    let best = pool[0], bestScore = Infinity;
    for (const x of pool) { const sc = (Number(uses[x]) || 0) + r() * 1.5; if (sc < bestScore) { bestScore = sc; best = x; } }
    countScene(best);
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
    const id = (p, k) => `dir-av-${p}-${index}-${k}`;
    const seenBlockScene = new Set();
    const hasVoiceSubs = Boolean(row?.cfg?.lastDirectorStyle === 'asistente' || row?.directorPlan?.style === 'asistente' || (Array.isArray(row?.subtitles) && row.subtitles.length > 0 && window.StudioAudio?.subtitlesOn?.() !== false));
    // Solo gráficos editoriales limpios (datos, comparación, mito, pasos, titular corto) — máx. 2 por reel
    const allowClean = fid => CLEAN_EDITORIAL_FX.has(fid);
    beats.forEach((b, k) => {
      if (b.kind === 'broll' && b.text && b.dur >= 1.8 && DX?.createEffect && fx.length < MAX_CLEAN_FX) {
        const blockKey = b.block !== undefined ? `b:${b.block}` : `k:${k}`;
        if (seenBlockScene.has(blockKey)) return;
        seenBlockScene.add(blockKey);
        const scene = pickScene(b.text, usedScenes, r, Object.assign(brain, { position: b.start / total }), allowClean);
        if (scene) {
          const props = hasVoiceSubs && scene.props?.title
            ? { ...scene.props, title: firstWords(scene.props.title, 4) }
            : scene.props;
          fx.push(DX.createEffect(scene.id, {
            start: b.start + 0.12, duration: Math.max(1.4, Math.min(3.0, b.dur - 0.18)),
            x: 0.5, y: hasVoiceSubs ? 0.20 : 0.28, scale: hasVoiceSubs ? 0.84 : 0.90,
            theme: 'dark', auto: true, autoDirector: true, ...props
          }));
          sfx.push({ id: id('sfx', k), preset: 'data-tick', time: b.start + 0.12, auto: true, autoDirector: true });
        }
      } else if (b.kind === 'cta') {
        const ctaId = pickCta(keyword ? 'keyword' : 'guardar', r);
        if (ctaId) fx.push(DX.createEffect(ctaId, {
          start: b.start + 0.3, duration: Math.max(0.8, b.dur - 0.3), x: 0.5, y: 0.22, scale: 0.86,
          theme: 'dark', auto: true, autoDirector: true,
          ...(keyword ? { title: 'COMENTÁ', value: String(keyword).toUpperCase().slice(0, 14), subtitle: 'y te lo mando por mensaje' } : {})
        }));
        sfx.push({ id: id('sfx', k), preset: 'check-crystal', time: b.start + 0.1, auto: true, autoDirector: true });
      }
    });
    return { fx, stickers, sfx: trimSfx(sfx, MAX_SOBER_SFX, MIN_SFX_GAP) };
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
    const dyn = [], fx = [], stickers = [], sfx = [];
    let screenN = 0;
    const usedScenes = new Set();
    const hasSubs = Boolean(Array.isArray(row?.subtitles) && row.subtitles.length > 0 && window.StudioAudio?.subtitlesOn?.() !== false);
    const brain = { niche: brainNiche(row), style: 'tarjetas', reel: window.DirectorBrain?.reelKey?.(row, index) };
    const beatsEnd = (plan?.beats || []).reduce((m, x) => Math.max(m, (Number(x.start) || 0) + (Number(x.dur) || 0)), 1);
    const id = (p, k) => `dir-${p}-${index}-${k}`;
    const cardText = t => (hasSubs ? firstWords(t, 5) : firstWords(t, 7));

    plan.beats.forEach((b, k) => {
      if (b.kind === 'hook') {
        sfx.push({ id: id('sfx', k), preset: 'sub-drop', time: Math.max(0.02, b.start), auto: true, autoDirector: true });
        return;
      }
      if (b.kind === 'close') {
        if (b.variant === 'seguir' && DX?.createEffect) {
          fx.push(DX.createEffect(pickCta('seguir', r) || 'instagram-follow', { start: b.start + 0.05, duration: b.dur + 0.4, x: 0.5, y: 0.56, scale: 1.0, theme: 'dark', auto: true, title: 'SEGUIME PARA MÁS', subtitle: 'Contenido nuevo cada semana' }));
        } else if (b.variant === 'guardar') {
          if (DX?.createEffect) fx.push(DX.createEffect(pickCta('guardar', r) || 'save-this', { start: b.start + 0.05, duration: b.dur + 0.4, x: 0.5, y: 0.36, scale: 1.0, theme: 'dark', auto: true }));
          dyn.push({ id: id('dyn', k), kind: 'cta', emoji: '', text: cardText(b.text), start: b.start + 0.4, dur: b.dur, inAnim: 'fade-slide', outAnim: 'fade-slide', align: 'center', zone: 6, variant: 0, skin: pick(CLOSE_BUTTONS, r), tilt: 0, rain: false, scale: SCALE, maxTextW: 240 });
        } else {
          dyn.push({ id: id('dyn', k), kind: 'phrase', emoji: '', text: cardText(b.text), start: b.start + 0.05, dur: b.dur + 0.4, inAnim: 'fade-slide', outAnim: 'fade-slide', align: 'center', zone: 4, variant: 0, skin: 'card-poll', tilt: 0, rain: false, scale: SCALE, maxTextW: 240 });
          dyn.push({ id: id('btn', k), kind: 'cta', emoji: '', text: 'Te leo en comentarios', start: b.start + 0.6, dur: b.dur - 0.2, inAnim: 'fade-slide', outAnim: 'fade-slide', align: 'center', zone: 6, variant: 0, skin: 'btn-outline', tilt: 0, rain: false, scale: SCALE, maxTextW: 240 });
        }
        sfx.push({ id: id('sfx', k), preset: 'check-crystal', time: b.start + 0.05, auto: true, autoDirector: true });
        return;
      }
      if (b.kind === 'screen') {
        const roles = ROLES_BY_TYPE[plan.typeCode] || SCREEN_ROLES;
        const role = roles[Math.min(screenN, roles.length - 1)];
        const scene = DX?.createEffect && usedScenes.size < MAX_CLEAN_FX
          ? pickScene(b.text, usedScenes, r, Object.assign(brain, { position: (Number(b.start) || 0) / beatsEnd }), fid => CLEAN_EDITORIAL_FX.has(fid))
          : null;
        if (scene) {
          fx.push(DX.createEffect(scene.id, { start: b.start + 0.05, duration: b.dur - 0.1, x: 0.5, y: scene.full ? 0.5 : 0.36, scale: scene.full ? 1.08 : 1.0, theme: 'dark', auto: true, ...scene.props }));
        }
        screenN++;
        if (!scene?.full) dyn.push({
          id: id('dyn', k), kind: 'phrase', emoji: '', text: cardText(b.text),
          start: b.start + 0.05, dur: Math.max(0.9, b.dur - 0.2), inAnim: pick(IN_ANIMS, r), outAnim: 'fade-slide',
          align: 'center', zone: scene ? 5 : 4, variant: k % 3, skin: role.skin || pick(role.skins, r), tilt: 0, rain: false, stepNum: screenN, scale: SCALE, maxTextW: 240
        });
        if (scene) sfx.push({ id: id('sfx', k), preset: role.sfx, time: b.start + 0.05, auto: true, autoDirector: true });
        return;
      }
      if (b.kind === 'gift') {
        dyn.push({
          id: id('gift', k), kind: 'phrase', emoji: '', text: cardText(String(b.text || '').replace(/^🎁\s*/, '')),
          start: b.start + 0.05, dur: b.dur - 0.1, inAnim: 'fade-slide', outAnim: 'fade-slide', align: 'center', zone: 3, variant: 0,
          skin: 'card-check', tilt: 0, rain: false, scale: SCALE, maxTextW: 240
        });
        dyn.push({
          id: id('btn', k), kind: 'cta', emoji: '', text: `Comentá «${plan.keyword}»`,
          start: b.start + 0.45, dur: b.dur - 0.5, inAnim: 'fade-slide', outAnim: 'fade-slide', align: 'center', zone: 5, variant: 0,
          skin: 'btn-ig', tilt: 0, rain: false, scale: SCALE, maxTextW: 240
        });
        sfx.push({ id: id('sfx', k), preset: 'check-crystal', time: b.start + 0.05, auto: true, autoDirector: true });
        return;
      }
      dyn.push({
        id: id('dyn', k), kind: 'cta', emoji: '', text: 'La solución está en la descripción',
        start: b.start + 0.05, dur: b.dur + 0.6, inAnim: 'fade-slide', outAnim: 'fade-slide', align: 'center', zone: 4, variant: 0,
        skin: pick(CLOSE_BUTTONS, r), tilt: 0, rain: false, scale: SCALE, maxTextW: 240
      });
      sfx.push({ id: id('sfx', k), preset: 'check-crystal', time: b.start + 0.05, auto: true, autoDirector: true });
    });

    return { dyn, fx, stickers, sfx: trimSfx(sfx, MAX_SOBER_SFX, MIN_SFX_GAP), transitions: transitionSequence(r, 8) };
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

  const api = Object.freeze({ build, buildBroll, draw, sceneFor, sceneOptions, pickScene, CLEAN_EDITORIAL_FX, SOBER_SFX_POOL });
  window.DirectorDesign = api;
  if (typeof globalThis !== 'undefined') globalThis.__DirectorDesignForTests = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
