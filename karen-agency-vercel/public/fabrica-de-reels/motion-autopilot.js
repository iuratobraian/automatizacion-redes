/* motion-autopilot.js — Motion automático: coloca TODOS los modelos de la Fábrica en su momento.
 *
 * Recorre los tramos de la narración (escenas de Motion Studio o etapas de Producción Premium) y a cada
 * uno le suma lo que le corresponde según lo que dice la frase:
 *   - escena/widget animado (ms-*, UI, 3D) SOLO si DirectorDesign.sceneFor devuelve una escena para la frase
 *   - sticker animado al costado solo si la frase lo justifica (números, comparación, pregunta, lista, tip...)
 *   - sonido solo cuando entra un elemento visual (máx. 1 cada 2,5 s, sin repetir preset seguido)
 *   - widget 3D social (guardar / like / seguir / comentar) en el cierre
 * Regla anti-encimado: nunca pone un widget central en un tramo que ya tiene widget o tarjeta,
 * nunca repite el mismo modelo en un reel y respeta la zona de la descripción (y>0.80).
 *
 * window.MotionAutopilot = { place(row, segments, opts), segmentsFromScenes(scenes), segmentsFromStages(stages), strip(cfg) }
 * Todo lo que genera lleva `auto: true, motionAuto: true` para poder rehacerlo o quitarlo sin tocar lo manual.
 */
(() => {
  'use strict';

  function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const pick = (arr, r) => arr[Math.floor(r() * arr.length) % arr.length];
  const round2 = n => Math.round(n * 100) / 100;
  // Elige por intención: el menos usado hasta ahora; el azar (r) solo desempata
  const choose = (list, count, keyOf, r) => {
    const min = Math.min(...list.map(x => count.get(keyOf(x)) || 0));
    const tied = list.filter(x => (count.get(keyOf(x)) || 0) === min);
    const got = tied[Math.floor(r() * tied.length) % tied.length];
    count.set(keyOf(got), (count.get(keyOf(got)) || 0) + 1);
    return got;
  };

  // Intención de la frase → stickers y sonidos que la justifican. Sin señal semántica no hay sticker.
  // El orden importa: gana la primera que coincide.
  const INTENTS = [
    { re: /\b(paso|pasos|primero|segundo|tercero|checklist|lista)\b|\b\d+\s+(cosas|errores|tips|formas|razones|claves|pasos|ideas)\b/i, stickers: [['check-pop', '✅'], ['star-twinkle', '⭐']], sfx: ['ui-click', 'pop'] }, // lista → pasos
    { re: /\bvs\b|versus|comparad|en vez de|mejor que|peor que|diferencia|\bcontra\b/i, stickers: [['think-tilt', '🤔'], ['comic-burst', '💥']], sfx: ['pop', 'ui-click'] }, // comparación → versus
    { re: /\?|¿|\bsab[ée]s\b|qu[eé] pasa si/i, stickers: [['typing-bubble', '💬'], ['think-tilt', '🤔']], sfx: ['notification', 'bubble-pop'] }, // pregunta
    { re: /\$|usd|d[oó]lar|plata|dinero|ganar|ingres|factur/i, stickers: [['money-bounce', '💸'], ['hundred-stamp', '💯']], sfx: ['cash-register', 'stamp-thud'] },
    { re: /\d/, stickers: [['hundred-stamp', '💯'], ['rocket-launch', '🚀']], sfx: ['stamp-thud', 'ding-bright'] }, // números → contador
    { re: /error|cuidado|no hagas|problema|mito|peligro|nunca/i, stickers: [['alert-shake', '⚠️']], sfx: ['error-buzz', 'pop'] },
    { re: /\b(tip|truco|idea|consejo|secreto|clave|hack)\b/i, stickers: [['bulb-flicker', '💡'], ['star-twinkle', '⭐']], sfx: ['ding-bright', 'magic-wand'] },
    { re: /nadie|incre[ií]ble|sorpresa|locura|no vas a creer|impresion/i, stickers: [['mind-blown', '🤯'], ['eyes-look', '👀'], ['comic-burst', '💥']], sfx: ['whoosh-deep', 'dramatic-hit'] },
    { re: /logr|resultado|funcion|[eé]xito|consegu|listo/i, stickers: [['check-pop', '✅'], ['clap-hands', '👏'], ['target-hit', '🎯']], sfx: ['correct-chime', 'ding-bright'] }
  ];
  // Cierre: el sticker acompaña la acción que pide el CTA (sin pedido explícito no hay sticker)
  const CTA_INTENTS = [
    { re: /guard|save|volv[eé] a ver/i, stickers: [['arrow-down', '⬇️']], sfx: ['pop-triple', 'sparkle-rise'] },
    { re: /segu[ií]|follow|perfil/i, stickers: [['tap-finger', '👆'], ['heart-pop', '❤️']], sfx: ['pop-triple', 'sparkle-rise'] },
    { re: /compart|envi[aá]|share|mand[aá]/i, stickers: [['tap-finger', '👆']], sfx: ['sparkle-rise', 'pop-triple'] },
    { re: /coment|escrib|dm|mensaje|pregunt/i, stickers: [['typing-bubble', '💬']], sfx: ['notification', 'bubble-pop'] },
    { re: /like|me gusta|coraz/i, stickers: [['heart-pop', '❤️']], sfx: ['pop-triple', 'sparkle-rise'] }
  ];
  // Sonido al entrar un widget, según el rol del tramo
  const WIDGET_SFX = {
    hook: ['whoosh-deep', 'riser-snap', 'dramatic-hit'], problem: ['error-buzz', 'pop', 'ui-click'], value: ['ding-bright', 'correct-chime', 'magic-wand', 'pop'],
    data: ['stamp-thud', 'cash-register', 'ding-bright'], question: ['notification', 'bubble-pop'], cta: ['pop-triple', 'sparkle-rise', 'ding-bright']
  };
  const SFX_GAP = 2.5; // s mínimos entre sonidos
  // Widgets 3D del cierre según lo que pide el CTA
  const CTA_3D = [
    [/guard|save|volv[eé] a ver/i, ['crystal-save', 'save-this']],
    [/segu[ií]|follow|perfil/i, ['glass-follow-card', 'glass-follow', 'instagram-follow']],
    [/compart|envi[aá]|share|mand[aá]/i, ['hologram-repost', 'send-someone']],
    [/coment|escrib|dm|mensaje|pregunt/i, ['liquid-comment', 'comment-dm']],
    [/like|me gusta|coraz/i, ['neon-heart']]
  ];
  const CTA_3D_DEFAULT = ['magnetic-cta', 'crystal-save', 'neon-heart', 'glass-follow-card'];

  function roleOf(seg, idx, total) {
    if (seg.role) return seg.role;
    const t = String(seg.text || '').toLowerCase();
    if (idx === 0) return 'hook';
    if (idx === total - 1) return 'cta';
    if (/\?\s*$|¿/.test(t)) return 'question';
    if (/\d/.test(t)) return 'data';
    if (/(error|problema|nunca|no hagas|pierd|falla|mito|cuidado)/.test(t)) return 'problem';
    return 'value';
  }

  const overlaps = (a0, a1, list) => list.some(([b0, b1]) => a0 < b1 - 0.05 && a1 > b0 + 0.05);

  /**
   * @param {object} row
   * @param {Array<{text:string,start:number,dur:number,role?:string}>} segments tramos de la narración
   * @param {{ busy?: number[][], sfxTimes?: number[], widgetY?: number, maxWidgets?: number, salt?: number, total?: number }} opts
   *   busy: intervalos [inicio, fin] que ya tienen widget o tarjeta en el centro
   * @returns {{ fx: object[], stickers: object[], sfx: object[], counts: object }}
   */
  function place(row, segments = [], opts = {}) {
    const DX = window.DynamicFX;
    const MS = window.MotionStickers;
    const sceneFor = window.DirectorDesign?.sceneFor;
    const r = rng(hashStr(`${row?.id || ''}|${row?.hook || ''}|${opts.salt || 0}`));
    const busy = (opts.busy || []).slice();
    const widgetY = Number(opts.widgetY) || 0.58;
    const maxWidgets = Number.isFinite(opts.maxWidgets) ? opts.maxWidgets : 6;
    const fx = [], stickers = [], sfx = [];
    const used = new Set((row?.cfg?.dynamicFx || []).map(f => f.preset || f.modelId));
    let widgets = 0, side = r() < 0.5 ? 0 : 1;
    const segs = segments.filter(s => s && Number(s.dur) > 0.5 && Number.isFinite(Number(s.start)));
    const has = id => Boolean(DX?.byId?.[id]) && !used.has(id);
    const stickerUse = new Map();
    const events = []; // elementos visuales que entran: { time, w (peso: widget > sticker), sfx: [presets] }
    const addFx = (id, props, role) => {
      used.add(id); fx.push(DX.createEffect(id, { theme: 'dark', ...props, auto: true, motionAuto: true }));
      events.push({ time: props.start, w: 2, sfx: WIDGET_SFX[role] || WIDGET_SFX.value });
    };
    // Sticker solo si hay una intención que lo justifique (no hay sticker "de relleno")
    const addSticker = (intents, text, props) => {
      const hit = intents.find(i => i.re.test(String(text || '')));
      if (!hit) return false;
      const ok = hit.stickers.filter(([id]) => !MS?.byId || MS.byId[id]);
      if (!ok.length) return false;
      const [id, emoji] = choose(ok, stickerUse, x => x[0], r);
      stickers.push({ id: `ma-stk-${stickers.length}-${id}`, motionPreset: id, emoji, anim: MS?.byId?.[id]?.anim, transition: pick(['pop', 'bounce', 'zoom'], r), auto: true, motionAuto: true, ...props });
      events.push({ time: props.start, w: 1, sfx: hit.sfx });
      return true;
    };

    segs.forEach((seg, idx) => {
      const start = Number(seg.start), dur = Number(seg.dur), end = start + dur;
      const role = roleOf(seg, idx, segs.length);

      if (role === 'hook') {
        addSticker(INTENTS, seg.text, { x: 0.85, y: 0.105, scale: 0.6, start: round2(start + 0.45), duration: round2(Math.max(0.9, dur - 0.6)) });
        return;
      }

      const centerBusy = overlaps(start, end, busy);
      if (role === 'cta') {
        const want = (CTA_3D.find(([re]) => re.test(seg.text || '')) || [null, CTA_3D_DEFAULT])[1];
        const id = want.find(has) || CTA_3D_DEFAULT.find(has);
        if (DX?.createEffect && id) {
          // Arriba si el centro ya tiene la tarjeta del CTA; así el botón 3D acompaña sin taparla
          addFx(id, { start: round2(start + 0.1), duration: round2(Math.max(1.2, dur + 0.3)), x: 0.5, y: centerBusy ? 0.24 : widgetY, scale: centerBusy ? 0.9 : 1.05 }, 'cta');
          busy.push([start, end]);
        }
        addSticker(CTA_INTENTS, seg.text, { x: 0.74, y: 0.72, scale: 0.7, start: round2(start + 0.7), duration: round2(Math.max(0.8, dur - 0.6)) });
        return;
      }

      if (!centerBusy && widgets < maxWidgets && DX?.createEffect && dur >= 1.2) {
        // Widget solo si DirectorDesign.sceneFor devuelve una escena para esta frase (sin widgets de reserva)
        let scene = typeof sceneFor === 'function' ? sceneFor(seg.text || '') : null;
        if (scene && !has(scene.id)) scene = null;
        if (scene) {
          addFx(scene.id, { start: round2(start + 0.05), duration: round2(Math.max(1, dur - 0.1)), x: 0.5, y: scene.full ? 0.5 : widgetY, scale: scene.full ? 1.1 : 1.02, ...scene.props }, role);
          busy.push([start, end]);
          widgets++;
          return; // con widget central no va sticker: ocuparía el mismo ancho
        }
      }
      if (addSticker(INTENTS, seg.text, { x: (side = 1 - side) ? 0.84 : 0.16, y: 0.43, scale: 0.6, start: round2(start + 0.35), duration: round2(Math.max(0.8, dur - 0.5)) })) return;
    });

    // Sonido solo cuando entra un elemento visual (tiempo = su inicio), con 2,5 s entre sonidos y sin repetir preset seguido
    const sfxTimes = (opts.sfxTimes || []).slice();
    const sfxCount = new Map();
    let lastPreset = '';
    events.slice().sort((a, b) => b.w - a.w || a.time - b.time).forEach(ev => {
      if (sfxTimes.some(t => Math.abs(t - ev.time) < SFX_GAP)) return;
      sfxTimes.push(ev.time); ev.ok = true;
    });
    events.filter(ev => ev.ok).sort((a, b) => a.time - b.time).forEach(ev => {
      const pool = ev.sfx.filter(p => p !== lastPreset);
      const preset = choose(pool.length ? pool : ev.sfx, sfxCount, x => x, r);
      lastPreset = preset;
      sfx.push({ id: `ma-sfx-${sfx.length}-${Math.round(ev.time * 100)}`, preset, time: round2(Math.max(0.03, ev.time)), auto: true, autoFx: true, motionAuto: true });
    });

    return { fx, stickers, sfx, counts: { widgets: fx.length, stickers: stickers.length, sfx: sfx.length } };
  }

  /** Escenas de Motion Studio (con __start o start y dur) → tramos. */
  function segmentsFromScenes(scenes = []) {
    let at = 0;
    return scenes.map(s => {
      const dur = Math.max(0.8, Number(s?.dur ?? s?.duration) || 2.8);
      const st = Number.isFinite(Number(s?.__start)) ? Number(s.__start) : (Number.isFinite(Number(s?.start ?? s?.t)) ? Number(s.start ?? s.t) : at);
      at = st + dur;
      const type = String(s?.type || '');
      const role = type === 'cta' ? 'cta' : type === 'poll' ? 'question' : type === 'counter' ? 'data' : type === 'list' ? 'problem' : undefined;
      return { text: s?.caption || s?.vo || '', start: st, dur, role };
    }).map((seg, idx) => (idx === 0 && !seg.role ? { ...seg, role: 'hook' } : seg));
  }

  /** Etapas de Producción Premium → tramos. */
  function segmentsFromStages(stages = []) {
    const ROLE = { HOOK: 'hook', PROBLEMA: 'problem', CTA: 'cta' };
    return stages.map(s => ({ text: s.headline || s.narration || '', start: Number(s.start) || 0, dur: Number(s.dur) || 0, role: ROLE[s.stage] }));
  }

  /** Quita lo que puso el piloto automático (para rehacerlo sin duplicar). */
  function strip(cfg = {}) {
    const keep = x => x && (x.locked === true || !x.motionAuto); // lo bloqueado por el usuario no se quita
    cfg.dynamicFx = (cfg.dynamicFx || []).filter(keep);
    cfg.stickers = (cfg.stickers || []).filter(keep);
    cfg.customSfx = (cfg.customSfx || []).filter(keep);
    return cfg;
  }

  window.MotionAutopilot = Object.freeze({ place, segmentsFromScenes, segmentsFromStages, strip });
})();
