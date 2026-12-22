/* motion-autopilot.js — Motion automático: coloca TODOS los modelos de la Fábrica en su momento.
 *
 * Recorre los tramos de la narración (escenas de Motion Studio o etapas de Producción Premium) y a cada
 * uno le suma lo que le corresponde según lo que dice la frase:
 *   - escena/widget animado (ms-*, UI, 3D) elegido por DirectorDesign.sceneFor (o cinematográfico de reserva)
 *   - sticker animado al costado cuando el centro ya tiene tarjeta
 *   - sonido al entrar el tramo (respetando 1,1 s entre sonidos)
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
  // Titular con la idea COMPLETA de la frase (no las 6 primeras palabras): null si es muy larga para un titular
  const headline = text => {
    const src = String(text || '').replace(/\s+/g, ' ').trim();
    const C = window.ScriptClarity;
    const out = (C?.phrase ? C.phrase(src, 7, { hardMax: 10, minWords: 3 }) : src).replace(/[.;:,]+$/, '');
    const n = out.split(' ').filter(Boolean).length;
    return n >= 2 && n <= 10 ? out : null;
  };

  // Escenas Motion Studio que sirven para CUALQUIER frase (se llenan con la idea completa del tramo):
  // se prefieren a los titulares cinematográficos porque son lo más vistoso de la Fábrica.
  const STOPW = /^(para|como|cuando|porque|sobre|entre|desde|hasta|donde|tenés|tiene|hacer|estás|están|todos|todas|esto|esta|este|pero|más|muy|siempre|nunca)$/i;
  const keyWordOf = t => String(t || '').replace(/[¿?¡!.,;:«»"]/g, '').split(/\s+/).filter(w => w.length > 4 && !STOPW.test(w)).sort((a, b) => b.length - a.length)[0] || '';
  function genericScene(text, role, has, r) {
    const C = window.ScriptClarity;
    const src = String(text || '').replace(/\s+/g, ' ').trim();
    const full = (C?.phrase ? C.phrase(src, 14, { hardMax: 18, minWords: 4 }) : src).replace(/[.;:,]+$/, '');
    const n = full.split(' ').filter(Boolean).length;
    if (n < 3) return null;
    const kw = keyWordOf(full);
    const opts = [];
    if (has('ms-quote')) opts.push({ id: 'ms-quote', props: { title: full, subtitle: '', badge: role === 'problem' ? 'OJO CON ESTO' : 'LA CLAVE', value: '' } });
    if (kw && n <= 12 && has('ms-highlighter')) opts.push({ id: 'ms-highlighter', full: true, props: { title: full, value: kw, subtitle: '', badge: '' } });
    if (role === 'value' && has('ms-tip-bulb')) opts.push({ id: 'ms-tip-bulb', full: true, props: { title: full, value: '1', badge: 'TIP', subtitle: '' } });
    return opts.length ? pick(opts, r) : null;
  }

  // Sticker y sonido según el rol del tramo
  const ROLE_KIT = {
    hook: { stickers: [['eyes-look', '👀'], ['mind-blown', '🤯'], ['hand-wave', '👋'], ['comic-burst', '💥'], ['think-tilt', '🤔']], sfx: ['whoosh-deep', 'riser-snap', 'dramatic-hit'] },
    problem: { stickers: [['alert-shake', '⚠️'], ['think-tilt', '🤔'], ['eyes-look', '👀']], sfx: ['error-buzz', 'pop', 'ui-click'] },
    value: { stickers: [['bulb-flicker', '💡'], ['check-pop', '✅'], ['star-twinkle', '⭐'], ['target-hit', '🎯'], ['clap-hands', '👏']], sfx: ['ding-bright', 'correct-chime', 'pop', 'magic-wand'] },
    data: { stickers: [['hundred-stamp', '💯'], ['money-bounce', '💸'], ['rocket-launch', '🚀']], sfx: ['stamp-thud', 'cash-register', 'ding-bright'] },
    question: { stickers: [['typing-bubble', '💬'], ['think-tilt', '🤔']], sfx: ['notification', 'bubble-pop'] },
    cta: { stickers: [['tap-finger', '👆'], ['arrow-down', '⬇️'], ['heart-pop', '❤️']], sfx: ['pop-triple', 'sparkle-rise', 'ding-bright'] }
  };
  // Widgets 3D del cierre según lo que pide el CTA
  const CTA_3D = [
    [/guard|save|volv[eé] a ver/i, ['crystal-save', 'save-this']],
    [/segu[ií]|follow|perfil/i, ['glass-follow-card', 'glass-follow', 'instagram-follow']],
    [/compart|envi[aá]|share|mand[aá]/i, ['hologram-repost', 'send-someone']],
    [/coment|escrib|dm|mensaje|pregunt/i, ['liquid-comment', 'comment-dm']],
    [/like|me gusta|coraz/i, ['neon-heart']]
  ];
  const CTA_3D_DEFAULT = ['magnetic-cta', 'crystal-save', 'neon-heart', 'glass-follow-card'];
  // Reserva cuando la frase no dispara ninguna escena: titular cinematográfico con la idea del tramo
  const CINEMATIC = ['cinematic-headline', 'spotlight-reveal', 'particle-reveal', 'chrome-typography'];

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
    const sfxTimes = (opts.sfxTimes || []).slice();
    const widgetY = Number(opts.widgetY) || 0.58;
    const maxWidgets = Number.isFinite(opts.maxWidgets) ? opts.maxWidgets : 6;
    const fx = [], stickers = [], sfx = [];
    const used = new Set((row?.cfg?.dynamicFx || []).map(f => f.preset || f.modelId));
    let widgets = 0, side = r() < 0.5 ? 0 : 1;
    const segs = segments.filter(s => s && Number(s.dur) > 0.5 && Number.isFinite(Number(s.start)));
    const has = id => Boolean(DX?.byId?.[id]) && !used.has(id);
    const addFx = (id, props) => { used.add(id); fx.push(DX.createEffect(id, { theme: 'dark', ...props, auto: true, motionAuto: true })); };
    const addSfx = (presets, time) => {
      if (sfxTimes.some(t => Math.abs(t - time) < 1.1)) return;
      sfxTimes.push(time);
      sfx.push({ id: `ma-sfx-${sfx.length}-${Math.round(time * 100)}`, preset: pick(presets, r), time: round2(time), auto: true, autoFx: true, motionAuto: true });
    };
    const addSticker = (choices, props) => {
      const ok = choices.filter(([id]) => !MS?.byId || MS.byId[id]);
      if (!ok.length) return;
      const [id, emoji] = pick(ok, r);
      stickers.push({ id: `ma-stk-${stickers.length}-${id}`, motionPreset: id, emoji, anim: MS?.byId?.[id]?.anim, transition: pick(['pop', 'bounce', 'zoom'], r), auto: true, motionAuto: true, ...props });
    };

    segs.forEach((seg, idx) => {
      const start = Number(seg.start), dur = Number(seg.dur), end = start + dur;
      const role = roleOf(seg, idx, segs.length);
      const kit = ROLE_KIT[role] || ROLE_KIT.value;
      addSfx(kit.sfx, Math.max(0.03, start + 0.05));

      if (role === 'hook') {
        addSticker(kit.stickers, { x: 0.85, y: 0.105, scale: 0.6, start: round2(start + 0.45), duration: round2(Math.max(0.9, dur - 0.6)) });
        return;
      }

      const centerBusy = overlaps(start, end, busy);
      if (role === 'cta') {
        const want = (CTA_3D.find(([re]) => re.test(seg.text || '')) || [null, CTA_3D_DEFAULT])[1];
        const id = want.find(has) || CTA_3D_DEFAULT.find(has);
        if (DX?.createEffect && id) {
          // Arriba si el centro ya tiene la tarjeta del CTA; así el botón 3D acompaña sin taparla
          addFx(id, { start: round2(start + 0.1), duration: round2(Math.max(1.2, dur + 0.3)), x: 0.5, y: centerBusy ? 0.24 : widgetY, scale: centerBusy ? 0.9 : 1.05 });
          busy.push([start, end]);
        }
        addSticker(kit.stickers, { x: 0.74, y: 0.72, scale: 0.7, start: round2(start + 0.7), duration: round2(Math.max(0.8, dur - 0.6)) });
        return;
      }

      if (!centerBusy && widgets < maxWidgets && DX?.createEffect && dur >= 1.2) {
        let scene = typeof sceneFor === 'function' ? sceneFor(seg.text || '') : null;
        if (scene && !has(scene.id)) scene = null;
        if (!scene && dur >= 1.6 && r() < 0.75) scene = genericScene(seg.text, role, has, r);
        if (!scene && dur >= 1.8) {
          const pool = CINEMATIC.filter(has);
          const id = pool.length ? pick(pool, r) : null;
          const title = headline(seg.text);
          // value y badge vacíos: si no, el modelo mostraba su texto de ejemplo ("EVOLUCIONÁ", "NEXT LEVEL")
          if (id && title) scene = { id, props: { title: title.toUpperCase(), subtitle: '', badge: '', value: '' } };
        }
        if (scene) {
          addFx(scene.id, { start: round2(start + 0.05), duration: round2(Math.max(1, dur - 0.1)), x: 0.5, y: scene.full ? 0.5 : widgetY, scale: scene.full ? 1.1 : 1.02, ...scene.props });
          busy.push([start, end]);
          widgets++;
          return; // con widget central no va sticker: ocuparía el mismo ancho
        }
      }
      side = 1 - side;
      addSticker(kit.stickers, { x: side ? 0.84 : 0.16, y: 0.43, scale: 0.6, start: round2(start + 0.35), duration: round2(Math.max(0.8, dur - 0.5)) });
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
    const keep = x => x && !x.motionAuto;
    cfg.dynamicFx = (cfg.dynamicFx || []).filter(keep);
    cfg.stickers = (cfg.stickers || []).filter(keep);
    cfg.customSfx = (cfg.customSfx || []).filter(keep);
    return cfg;
  }

  window.MotionAutopilot = Object.freeze({ place, segmentsFromScenes, segmentsFromStages, strip });
})();
