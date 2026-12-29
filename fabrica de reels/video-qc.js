/* VQC — Video Quality Control de la Fábrica de Reels.
 *
 * Revisa el PLAN de un reel (clips, voz, subtítulos, textos editoriales, capas, SFX) con chequeos programáticos
 * medibles, no con una nota inventada por la IA. Los errores críticos bloquean la aprobación aunque el resto sea
 * perfecto. repair() corrige lo seguro (sin tocar nada manual ni bloqueado) con un límite de pasadas.
 *
 *   ReelQC.evaluate(row, { total, voiceRequired, maxDuration, clipDuration }) → { status, score, critical[], issues[], categories }
 *   ReelQC.repair(row, opts)  → { report, repairs[] }   (muta row solo en lo autorizado)
 *
 * status: 'aprobado' | 'aprobado-con-observaciones' | 'requiere-revision' | 'rechazado'
 * Funciona en el navegador (window.ReelQC) y en Node (module.exports). */
(root => {
  'use strict';

  const WEIGHTS = Object.freeze({ narrativa: 20, visual: 25, tipografia: 20, movimiento: 15, audio: 20 });
  const MIN_SCRIPT_SECONDS = 15; // con un guion para contar, menos que esto no desarrolla la idea
  const MAX_PASSES = 2;
  const round2 = n => Math.round(Number(n || 0) * 100) / 100;
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();

  const Locks = () => root.ReelAILocks || (typeof require === 'function' ? (() => { try { return require('./ai-locks.js'); } catch { return null; } })() : null);
  const isLocked = (row, key) => Boolean(Locks()?.isLocked(row, key));
  const canTouch = el => Boolean(el) && el.locked !== true && Boolean(el.auto || el.autoDirector || el.motionAuto);

  /** Parecido entre dos textos (0–1) por palabras compartidas. */
  function similarity(a, b) {
    const A = new Set(norm(a).split(' ').filter(w => w.length > 2));
    const B = new Set(norm(b).split(' ').filter(w => w.length > 2));
    if (!A.size || !B.size) return 0;
    let shared = 0;
    for (const w of A) if (B.has(w)) shared++;
    return shared / Math.min(A.size, B.size);
  }

  // Duración de un clip en el reel. Las fotos usan `duration` y un video sin recorte dura lo que el archivo
  // (que acá no se conoce): la Fábrica pasa opts.clipDuration con su propio cálculo. Sin eso, NaN = desconocida.
  const clipDur = (c, durOf) => {
    const fromApp = typeof durOf === 'function' ? Number(durOf(c)) : NaN;
    if (Number.isFinite(fromApp) && fromApp >= 0) return fromApp;
    if (c?.type === 'image') return Math.max(0.5, num(c.duration, 1.8));
    const span = num(c?.trimEnd) - num(c?.trimStart);
    return span > 0 ? span / Math.max(0.25, num(c?.speed, 1) || 1) : NaN;
  };

  /** Textos editoriales con tiempo (tarjetas del Director/Premium y textos extra). */
  function editorialTexts(row) {
    const out = [];
    for (const b of row?.cfg?.beats || []) {
      if (b?.text) out.push({ ref: b, list: 'beats', text: b.text, start: num(b.start), end: num(b.start) + num(b.dur, 1.5) });
    }
    for (const x of row?.cfg?.extraTexts || []) {
      if (x?.text && x.start != null) out.push({ ref: x, list: 'extraTexts', text: x.text, start: num(x.start), end: x.end != null ? num(x.end) : num(x.start) + num(x.dur, 2) });
    }
    return out;
  }

  function voiceEnd(row) {
    if (!row?.voice) return 0;
    const md = num(row.voice.duration);
    const clips = Array.isArray(row.voiceClips) && row.voiceClips.length ? row.voiceClips : [{ start: 0, srcIn: 0, dur: null }];
    return clips.reduce((m, c) => {
      const d = num(c.dur) > 0 ? num(c.dur) : Math.max(0, (md - num(c.srcIn)) / (num(c.rate, 1) || 1));
      return Math.max(m, num(c.start) + d);
    }, 0);
  }

  const isHidden = el => !el || el.hidden === true || el.visible === false || el.enabled === false;
  const hasNumericY = el => el && el.y !== null && el.y !== undefined && el.y !== '' && Number.isFinite(Number(el.y));

  /** Elementos visuales que pisan la zona facial (y < 0.58) durante un plano avatar. */
  function avatarFaceOverlaps(row, T = 0) {
    const cfg = row?.cfg || {};
    const avatarBeats = (row?.directorPlan?.beats || []).filter(b => b?.kind === 'avatar');
    if (!avatarBeats.length) return [];
    const spans = [
      { list: 'dynamicFx', items: cfg.dynamicFx || [], defDur: 3 },
      { list: 'stickers', items: cfg.stickers || [], defDur: 2 },
      { list: 'extraTexts', items: cfg.extraTexts || [], defDur: 2 },
      { list: 'ksElements', items: cfg.ksElements || [], defDur: null }
    ];
    const hits = [];
    for (const { list, items, defDur } of spans) {
      for (const el of items) {
        if (isHidden(el) || !hasNumericY(el) || el.autoHookBanner || Number(el.y) >= 0.58 || Number(el.y) <= 0.15) continue;
        const start = num(el.start);
        const end = el.end != null
          ? num(el.end)
          : defDur != null
            ? start + num(el.duration ?? el.dur, defDur)
            : num(el.dur ?? el.duration) > 0
              ? start + num(el.dur ?? el.duration)
              : Math.max(start + 0.5, T || start + 2);
        const overlaps = avatarBeats.some(b => {
          const bs = num(b.start);
          const be = bs + num(b.dur);
          return start < be && end > bs;
        });
        if (overlaps) hits.push({ list, el, start, end });
      }
    }
    return hits;
  }

  /** Puerta de calidad editorial del guion (sin depender del render ni de la duración). */
  function evaluateScript(row) {
    const issues = [];
    const add = (code, message, fix = '') => issues.push({ category: 'narrativa', severity: 'warning', code, message, fix });
    const hook = String(row?.hook || '').trim();
    if (hook && /^(hola|buen\s+d[ií]a|buenas\s+tardes|buenas\s+noches|bienvenidos?|en\s+este\s+video|hoy\s+te\s+voy\s+a\s+hablar)\b/i.test(hook)) {
      add('hook-saludo', 'El gancho arranca con un saludo corporativo: pierde retención en los primeros segundos.', 'Arrancar directo con el problema, un dato o una promesa concreta.');
    }
    const hookWords = hook ? hook.split(/\s+/).filter(Boolean).length : 0;
    if (hookWords > 15) {
      add('hook-largo', `El gancho tiene ${hookWords} palabras (máximo recomendado: 15).`, 'Recortar el gancho a una idea corta y directa.');
    }
    const deliveryText = String(row?.delivery || '').trim() || String(row?.reveal || '').trim();
    const parts = [
      { name: 'problem', text: String(row?.problem || '').trim() },
      { name: 'development', text: String(row?.development || '').trim() },
      { name: 'delivery', text: deliveryText }
    ].filter(p => p.text.length > 0);
    let repeatedPair = null;
    for (let i = 0; i < parts.length && !repeatedPair; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        if (similarity(parts[i].text, parts[j].text) >= 0.75) {
          repeatedPair = [parts[i].name, parts[j].name];
          break;
        }
      }
    }
    if (repeatedPair) {
      add('guion-repetitivo', `Los tramos "${repeatedPair[0]}" y "${repeatedPair[1]}" repiten casi el mismo texto (similitud >= 75 %).`, 'Diferenciar lo que aporta cada bloque del guion.');
    }
    const hasInteractionSpec = Boolean(
      String(row?.interaction || '').trim() ||
      String(row?.interactionType || '').trim() ||
      String(row?.question || '').trim() ||
      String(row?.commentKeyword || '').trim()
    );
    if (hasInteractionSpec) {
      const cfgBeats = Array.isArray(row?.cfg?.beats) ? row.cfg.beats : [];
      const planBeats = Array.isArray(row?.directorPlan?.beats) ? row.directorPlan.beats : [];
      const finalBeatText = [
        cfgBeats.length ? cfgBeats[cfgBeats.length - 1]?.text : '',
        planBeats.length ? planBeats[planBeats.length - 1]?.text : ''
      ].filter(Boolean).join(' ');
      const combinedCta = [row?.cta, row?.question, finalBeatText].filter(Boolean).join(' ');
      const normCta = norm(combinedCta);
      const kw = norm(row?.commentKeyword);
      const hasKeyword = kw.length > 0 && normCta.includes(kw);
      const hasTrigger = hasKeyword
        || /\?/.test(combinedCta)
        || /\b(comenta|comentame|comenten|1 o 2|opcion|opciones|elegi|elegis|a o b|guarda|guardalo|guardar|comparti|compartilo|manda|mandalo|dm|escribime|escribinos|mensaje|privado|etiqueta|etiquetalo|completa|contame|contanos|probalo|reto|adivina)\b/.test(normCta);
      if (!hasTrigger) {
        add('cta-sin-interaccion', 'El guion define una interacción, pero ni el CTA ni el cierre disparan una acción clara.', 'Sumar una pregunta, palabra clave o verbo de acción en el cierre.');
      }
    }
    const score = Math.max(0, 100 - issues.length * 25);
    return { ok: issues.length === 0, issues, score };
  }

  function evaluate(row, { total, voiceRequired = false, maxDuration = 90, clipDuration = null } = {}) {
    const issues = [];
    const add = (category, severity, code, message, fix = '') => issues.push({ category, severity, code, message, fix });
    const cfg = row?.cfg || {};
    const clips = Array.isArray(row?.clips) ? row.clips : [];
    const vEnd = voiceEnd(row);
    const durs = clips.map(c => clipDur(c, clipDuration));
    const clipsKnown = durs.every(Number.isFinite); // con alguna duración desconocida no se puede afirmar que falte imagen
    const clipsTotal = durs.reduce((s, d) => s + (Number.isFinite(d) ? d : 0), 0);
    const T = num(total) || Math.max(clipsTotal, vEnd, num(row?.directorPlan?.total)) || 0;
    const isAvatarSpoken = row?.directorPlan?.style === 'avatar' || Boolean(row?.avatarMode && clips.some(c => c?.avatar));
    const isCharlaSpoken = row?.directorPlan?.style === 'charla';
    const isClipSpoken = isAvatarSpoken || isCharlaSpoken;
    const hasSpokenClip = clips.some((c, idx) => {
      if (!c || c.type === 'image' || c.muted === true) return false;
      if (isAvatarSpoken && !c.avatar) return false;
      return Number.isFinite(durs[idx]) ? durs[idx] > 0 : true;
    });

    /* ---------- Audio ---------- */
    if (voiceRequired && !row?.voice?.url && !(isClipSpoken && hasSpokenClip)) add('audio', 'critical', 'voz-faltante', 'El reel necesita voz en off y no tiene.', 'Generar la voz o cargar el audio.');
    if (row?.voice?.url && !(num(row.voice.duration) > 0)) add('audio', 'warning', 'voz-sin-duracion', 'No se conoce la duración de la voz: no se puede verificar la sincronía.');
    if (vEnd > maxDuration + 0.05) add('audio', 'critical', 'voz-excede-maximo', `La voz dura ${vEnd.toFixed(1)} s y el reel tiene un máximo de ${maxDuration} s: el final queda cortado.`, 'Acortar el guion o quitar silencios.');
    else if (vEnd > T + 0.3) add('audio', 'critical', 'voz-cortada', `La voz termina en ${vEnd.toFixed(1)} s pero el reel dura ${T.toFixed(1)} s.`, 'Alargar el montaje hasta el final de la voz.');
    if (row?.voice?.url && vEnd > 0 && T - vEnd > 3) add('audio', 'warning', 'cola-sin-voz', `La voz termina en ${vEnd.toFixed(1)} s y el reel sigue ${(T - vEnd).toFixed(1)} s más sin narración.`, 'Acortar el reel al cierre.');
    const sfx = (cfg.customSfx || []).map(s => num(s.time)).sort((a, b) => a - b);
    if (T > 0 && sfx.length / T > 0.5) add('audio', 'warning', 'sfx-saturados', `${sfx.length} efectos de sonido en ${T.toFixed(0)} s (más de 1 cada 2 s).`, 'Dejar solo los que acompañan una entrada visual.');
    for (let i = 1; i < sfx.length; i++) {
      if (sfx[i] - sfx[i - 1] < 0.35) { add('audio', 'warning', 'sfx-encimados', `Dos efectos de sonido casi juntos en ${sfx[i].toFixed(1)} s.`); break; }
    }

    /* ---------- Subtítulos y sincronía ---------- */
    const subs = Array.isArray(row?.subtitles) ? row.subtitles : [];
    const badCues = subs.filter(c => !(num(c.end) > num(c.start)));
    if (badCues.length) add('tipografia', 'warning', 'subtitulo-invalido', `${badCues.length} subtítulo(s) con fin antes del inicio.`);
    if (row?.voice?.url && subs.length && vEnd > 0) {
      const lastSub = Math.max(...subs.map(c => num(c.end)));
      const firstSub = Math.min(...subs.map(c => num(c.start)));
      if (lastSub > vEnd + 1.5 || firstSub > vEnd) add('audio', 'critical', 'subtitulos-desincronizados', `Los subtítulos siguen hasta ${lastSub.toFixed(1)} s y la voz termina en ${vEnd.toFixed(1)} s.`, 'Regenerar los subtítulos desde la voz.');
    }
    if (subs.some(c => num(c.end) > T + 0.2)) add('tipografia', 'warning', 'subtitulo-fuera-de-tiempo', 'Hay subtítulos después del final del reel.', 'Recortarlos al final.');
    const longCues = subs.filter(c => String(c.text || '').length > 84 || (String(c.text || '').length / Math.max(0.2, num(c.end) - num(c.start))) > 22);
    if (longCues.length) add('tipografia', 'warning', 'subtitulo-ilegible', `${longCues.length} subtítulo(s) demasiado largos para leerse a tiempo (>22 caracteres/s).`);

    /* ---------- Texto editorial ---------- */
    const eds = editorialTexts(row);
    const dups = [];
    for (const e of eds) {
      const hit = subs.find(c => num(c.start) < e.end && num(c.end) > e.start && similarity(c.text, e.text) >= 0.8);
      if (hit) dups.push({ e, cue: hit });
    }
    if (dups.length) add('tipografia', 'warning', 'texto-duplicado', `${dups.length} texto(s) editoriales repiten el subtítulo que se ve al mismo tiempo.`, 'Ocultar el subtítulo durante la tarjeta.');
    const longEd = eds.filter(e => String(e.text).length > 70);
    if (longEd.length) add('tipografia', 'warning', 'texto-editorial-largo', `${longEd.length} texto(s) editoriales de más de 70 caracteres: no es un subtítulo, debería ser una idea corta.`);
    const shortEd = eds.filter(e => e.end - e.start < Math.max(0.9, String(e.text).length / 18));
    if (shortEd.length) add('tipografia', 'warning', 'texto-poco-tiempo', `${shortEd.length} texto(s) en pantalla menos tiempo del que lleva leerlos.`);

    /* ---------- Visual ---------- */
    // Sin clips el reel es plantilla sobre fondo: en piezas largas quedan tramos sin nada que mirar
    const imgCount = (row?.cfg?.images || row?.images || []).length;
    if (!clips.length && !imgCount && T > 10) add('visual', 'warning', 'sin-material', `${T.toFixed(0)} s sin clips ni fotos: gran parte del reel es fondo vacío con subtítulos.`, 'Sumar material del cliente o de Pixabay.');
    if (clips.length && clipsKnown && T > 0 && clipsTotal < T - 0.6) add('visual', 'critical', 'fondo-vacio', `Los clips cubren ${clipsTotal.toFixed(1)} s de ${T.toFixed(1)} s: el final queda sin imagen.`, 'Sumar o alargar clips.');
    const tiny = durs.filter(d => d > 0 && d < 0.35);
    if (tiny.length) add('visual', 'warning', 'corte-flash', `${tiny.length} corte(s) de menos de 0,35 s (se ven como un parpadeo).`);
    for (let i = 1; i < clips.length; i++) {
      const a = clips[i - 1], b = clips[i];
      if (a.mediaIndex === b.mediaIndex && Math.abs(num(a.trimEnd) - num(b.trimStart)) < 0.05 && (a.transition || 'none') === 'none') {
        add('visual', 'warning', 'corte-invisible', `Clips ${i} y ${i + 1} son el mismo plano continuo: el corte no aporta.`);
        break;
      }
    }
    if (clips.length >= 5 && clipsKnown) {
      const d = durs;
      const mean = d.reduce((s, x) => s + x, 0) / d.length;
      const sd = Math.sqrt(d.reduce((s, x) => s + (x - mean) ** 2, 0) / d.length);
      if (mean > 0 && sd / mean < 0.12) add('movimiento', 'warning', 'ritmo-monotono', 'Todos los cortes duran casi lo mismo: el ritmo se siente mecánico.');
    }
    const fps = clips.map(c => c.fingerprint || `m${c.mediaIndex}`);
    const uniq = new Set(fps).size;
    if (clips.length >= 6 && uniq / clips.length < 0.34) add('visual', 'warning', 'material-repetido', `Solo ${uniq} fuente(s) distintas para ${clips.length} cortes.`);

    /* ---------- Movimiento y gráficos ---------- */
    const autoStickers = (cfg.stickers || []).filter(s => s && (s.auto || s.autoDirector || s.motionAuto));
    if (autoStickers.length > 3) add('movimiento', 'warning', 'stickers-de-mas', `${autoStickers.length} stickers automáticos: parecen pegados, no parte de la composición.`, 'Dejar como máximo 3.');
    const strong = clips.filter(c => c.transition && !['none', 'crossfade', 'fade-black'].includes(c.transition)).length;
    if (clips.length >= 4 && strong / (clips.length - 1 || 1) > 0.6) add('movimiento', 'warning', 'transiciones-de-mas', 'Más del 60 % de los cambios de plano usan una transición fuerte.', 'Preferir cortes limpios.');

    /* ---------- Avatar (subtítulos por clip, zona segura facial y ritmo) ---------- */
    const plan = row?.directorPlan;
    const avatarBeats = (plan?.beats || []).filter(b => b?.kind === 'avatar');
    if (plan?.subs && typeof plan.subs === 'object') {
      let avBad = 0, avLong = 0, avOut = 0;
      for (const [mediaKey, cueList] of Object.entries(plan.subs)) {
        if (!Array.isArray(cueList)) continue;
        const matchingBeats = avatarBeats.filter(b => String(b.mediaIndex) === String(mediaKey));
        const maxBeatEnd = matchingBeats.length ? Math.max(...matchingBeats.map(b => num(b.src) + num(b.dur))) : null;
        for (const c of cueList) {
          const s = num(c?.start), e = num(c?.end);
          const text = String(c?.text || '');
          if (!(e > s)) avBad++;
          if (text.length > 84 || text.length / Math.max(0.2, e - s) > 22) avLong++;
          if (maxBeatEnd !== null && e > maxBeatEnd + 0.4) avOut++;
        }
      }
      if (avBad) add('tipografia', 'warning', 'avatar-subtitulo-invalido', `${avBad} subtítulo(s) del avatar con fin antes o igual al inicio.`);
      if (avLong) add('tipografia', 'warning', 'avatar-subtitulo-ilegible', `${avLong} subtítulo(s) del avatar demasiado largos para leerse a tiempo (>22 caracteres/s o >84).`);
      if (avOut) add('tipografia', 'warning', 'avatar-subtitulo-fuera-de-tiempo', `${avOut} subtítulo(s) del avatar exceden la duración del plano avatar.`);
    }
    const faceHits = avatarFaceOverlaps(row, T);
    if (faceHits.length) add('visual', 'warning', 'avatar-cara-tapada', `${faceHits.length} elemento(s) superpuesto(s) en la zona facial del avatar (y < 0,58).`, 'Moverlos debajo de la cara (y = 0,72).');
    const longAvatarBeats = avatarBeats.filter(b => num(b?.dur) > 5.5);
    if (longAvatarBeats.length) add('movimiento', 'warning', 'avatar-tramo-largo', `${longAvatarBeats.length} tramo(s) de avatar duran más de 5,5 s sin corte ni apoyo visual.`, 'Intercalar b-roll o reencuadre cada ≤ 5,5 s.');

    /* ---------- Narrativa ---------- */
    // El gancho del Director/Premium lo dibuja la plantilla (directorPlan.beats), no es tarjeta ni subtítulo
    const planHook = (row?.directorPlan?.beats || []).filter(b => b?.text && (b.kind === 'hook' || b.stage === 'HOOK')).map(b => num(b.start));
    const firstVisual = Math.min(...[...planHook, ...eds.map(e => e.start), ...subs.map(c => num(c.start))].filter(Number.isFinite), Infinity);
    if (Number.isFinite(firstVisual) && firstVisual > 1.2) add('narrativa', 'warning', 'hook-tarde', `El primer texto aparece a los ${firstVisual.toFixed(1)} s: el gancho tiene que estar en el primer segundo.`);
    const close = (cfg.beats || []).filter(b => b?.kind === 'close' || /cta/i.test(String(b?.stage || ''))).pop();
    if (close && T > 0 && num(close.start) + Math.min(1.2, num(close.dur, 1.2)) > T + 0.05) add('narrativa', 'critical', 'cta-cortado', 'El cierre/CTA empieza demasiado cerca del final y queda cortado.', 'Darle al menos 1,2 s.');
    // Con guion para desarrollar, menos de 15 s no alcanza para contarlo (salían reels de 8 s que no explicaban nada)
    const scriptWords = [row?.hook2 || row?.bridge, row?.problem, row?.development, row?.value, row?.delivery || row?.reveal]
      .filter(Boolean).join(' ').split(/\s+/).filter(Boolean).length;
    if (T > 0 && T < MIN_SCRIPT_SECONDS && scriptWords >= 35) { // 35+: hay algo que desarrollar (las frases cotidianas cortas no entran)
      add('narrativa', 'critical', 'guion-sin-desarrollar', `Dura ${T.toFixed(1)} s y el guion tiene ${scriptWords} palabras para contar: no alcanza (mínimo ${MIN_SCRIPT_SECONDS} s).`, 'Rehacerlo con voz en off que cuente el guion, o con más material.');
    } else if (T > 0 && T < 5) add('narrativa', 'warning', 'muy-corto', `Dura ${T.toFixed(1)} s: poco para desarrollar una idea.`);
    for (const iss of evaluateScript(row).issues) issues.push(iss);

    /* ---------- Rendimiento real de grabación (FPS) ---------- */
    const renderFps = num(row?.lastRender?.fps);
    if (renderFps > 0 && renderFps < 18) {
      add('movimiento', 'critical', 'fps-bajo', `El video se grabó a ${renderFps.toFixed(1)} FPS (mínimo 18 FPS): se ve trabado.`, 'Grabar con aceleración gráfica activa o en pestaña visible.');
    } else if (renderFps > 0 && renderFps < 24) {
      add('movimiento', 'warning', 'fps-justo', `El video se grabó a ${renderFps.toFixed(1)} FPS (ideal: 28–30 FPS).`, 'Reducir peso de efectos o usar aceleración gráfica.');
    }

    /* ---------- Duración y ritmo real ---------- */
    const isShortTarget = row?.cfg?.reelLength !== 'largo';
    if (T > 0 && isShortTarget && T > 58) {
      add('narrativa', 'critical', 'demasiado-largo', `Dura ${T.toFixed(1)} s en modo corto (máximo ideal 35–45 s): pierde dinamismo.`, 'Acortar explicaciones y quitar pausas o clips intermedios.');
    } else if (T > 0 && isShortTarget && T > 45) {
      add('narrativa', 'warning', 'largo-excedido', `Dura ${T.toFixed(1)} s (para un reel ágil conviene ≤ 45 s).`, 'Recortar frases largas.');
    } else if (T > 0 && T > 80) {
      add('narrativa', 'critical', 'demasiado-largo', `Dura ${T.toFixed(1)} s: demasiado extenso para retención en Reels.`, 'Dividir en 2 reels o acortar.');
    } else if (T > 0 && T > 65) {
      add('narrativa', 'warning', 'largo-excedido', `Dura ${T.toFixed(1)} s: conviene compactar a ≤ 60 s.`);
    }

    /* ---------- Silencios, repetición avatar/voz y split-screen mudo ---------- */
    const voiceSpans = Array.isArray(plan?.voiceSpans) ? plan.voiceSpans : [];
    const avatarRanges = avatarBeats.map(b => [num(b.start), num(b.start) + num(b.dur)]);
    const followRanges = [
      ...(cfg.dynamicFx || []).filter(f => f && (f.autoFollowPopup || f.keepInEditorial)).map(f => [num(f.start), num(f.start) + num(f.duration ?? f.dur, 2.5)]),
      ...(plan?.followBridge ? [[num(plan.followBridge.start), num(plan.followBridge.end)]] : [])
    ].filter(([s, e]) => e > s);
    const coveredByRanges = (a, b, ranges) => {
      const merged = ranges
        .map(([s, e]) => [Math.max(a, s), Math.min(b, e)])
        .filter(([s, e]) => e > s)
        .sort((x, y) => x[0] - y[0]);
      let cov = 0, curS = null, curE = null;
      for (const [s, e] of merged) {
        if (curS === null) { curS = s; curE = e; }
        else if (s <= curE + 0.05) curE = Math.max(curE, e);
        else { cov += curE - curS; curS = s; curE = e; }
      }
      if (curS !== null) cov += curE - curS;
      return cov;
    };
    const inAvatar = (a, b) => avatarRanges.some(([as, ae]) => Math.min(b, ae) - Math.max(a, as) > Math.max(0.2, (b - a) * 0.5));
    if (voiceSpans.length) {
      const sortedSpans = [...voiceSpans].sort((a, b) => num(a.at) - num(b.at));
      const firstAt = num(sortedSpans[0].at);
      if (firstAt > 1.8 && !inAvatar(0, firstAt)) {
        add('audio', 'critical', 'voz-tarde', `La voz empieza recién en ${firstAt.toFixed(1)} s sin audio de apertura: hay silencio al inicio.`, 'Arrancar voz o avatar desde 0 s.');
      }
      let deadGap = 0;
      for (let k = 1; k < sortedSpans.length; k++) {
        const prevEnd = num(sortedSpans[k - 1].at) + num(sortedSpans[k - 1].dur);
        const nextStart = num(sortedSpans[k].at);
        const gap = nextStart - prevEnd;
        if (gap > 1.5 && !inAvatar(prevEnd, nextStart)) deadGap = Math.max(deadGap, gap);
      }
      if (deadGap > 1.5) {
        add('audio', deadGap > 2.5 ? 'critical' : 'warning', 'silencio-largo', `Se detectó un hueco sin voz de ${deadGap.toFixed(1)} s en medio del reel.`, 'Unir mejor las explicaciones.');
      }
      const lastVoiceEnd = Math.max(...sortedSpans.map(s => num(s.at) + num(s.dur)));
      const uncoveredTail = Math.max(0, (T - lastVoiceEnd) - coveredByRanges(lastVoiceEnd, T, [...avatarRanges, ...followRanges]));
      if (T - lastVoiceEnd > 3.5 && uncoveredTail > 1.8) {
        add('audio', 'critical', 'voz-termina-antes', `La voz termina en ${lastVoiceEnd.toFixed(1)} s pero el reel sigue hasta ${T.toFixed(1)} s.`, 'Sincronizar el cierre con el final del audio.');
      }
    }
    const silentSplits = clips.filter(c => c?.overlayMedia?.role === 'silent-avatar');
    if (silentSplits.length) {
      add('visual', 'warning', 'avatar-silencio-dividido', `Hay ${silentSplits.length} toma(s) con pantalla dividida y avatar en silencio.`, 'Mostrar video limpio a pantalla completa o avatar hablando con su voz.');
    }
    if (plan?.subs && Array.isArray(plan?.blocks) && plan.blocks.length) {
      const cueTexts = Object.values(plan.subs).flat().map(x => String(x?.text || '')).join(' ');
      const cueChunks = Object.values(plan.subs).map(arr => arr.map(x => x?.text || '').join(' ')).filter(Boolean);
      const repeated = plan.blocks.filter(bl => cueChunks.some(ct => similarity(bl?.voice || '', ct) >= 0.6));
      if (repeated.length) {
        add('narrativa', 'warning', 'voz-repite-avatar', `La voz en off repite una frase ya dicha por el avatar (${repeated.length} bloque/s).`, 'Quitar frases repetidas para dar dinamismo.');
      }
      void cueTexts;
    }

    /* ---------- Puntaje REALISTA ---------- */
    const critCount = issues.filter(x => x.severity === 'critical').length;
    const warnCount = issues.filter(x => x.severity === 'warning').length;
    const categories = {};
    for (const [cat, w] of Object.entries(WEIGHTS)) {
      const mine = issues.filter(x => x.category === cat);
      const lost = mine.reduce((s, x) => s + (x.severity === 'critical' ? 0.75 : 0.25), 0);
      categories[cat] = round2(Math.max(0, w * (1 - lost)));
    }
    const score = Math.max(0, Math.min(100, Math.round(100 - critCount * 24 - warnCount * 8)));
    const critical = issues.filter(x => x.severity === 'critical');
    const status = critical.length ? 'rechazado' : score < 70 ? 'requiere-revision' : issues.length ? 'aprobado-con-observaciones' : 'aprobado';
    return { status, score, total: round2(T), critical, issues, categories, checkedAt: new Date().toISOString() };
  }

  /** Corrige lo que es seguro corregir. Nunca toca capas manuales ni lo bloqueado. */
  function repair(row, opts = {}) {
    const repairs = [];
    let report = evaluate(row, opts);
    for (let pass = 0; pass < MAX_PASSES && report.issues.length; pass++) {
      const codes = new Set(report.issues.map(x => x.code));
      const before = repairs.length;
      const cfg = row.cfg || (row.cfg = {});
      const T = report.total;

      if (!isLocked(row, 'subtitles') && Array.isArray(row.subtitles)) {
        if (codes.has('texto-duplicado')) {
          const eds = editorialTexts(row);
          const n0 = row.subtitles.length;
          row.subtitles = row.subtitles.filter(c => !eds.some(e => num(c.start) < e.end && num(c.end) > e.start && similarity(c.text, e.text) >= 0.8));
          if (row.subtitles.length < n0) repairs.push(`Ocultados ${n0 - row.subtitles.length} subtítulo(s) que repetían la tarjeta en pantalla`);
        }
        if (codes.has('subtitulo-fuera-de-tiempo') && T > 0) {
          const n0 = row.subtitles.length;
          row.subtitles = row.subtitles.filter(c => num(c.start) < T - 0.2).map(c => (num(c.end) > T ? { ...c, end: round2(T) } : c));
          repairs.push(`Subtítulos recortados al final del reel (${n0 - row.subtitles.length} quitados)`);
        }
        if (codes.has('subtitulo-invalido')) {
          row.subtitles = row.subtitles.filter(c => num(c.end) > num(c.start));
          repairs.push('Quitados subtítulos con tiempos inválidos');
        }
      }
      if (codes.has('sfx-saturados') || codes.has('sfx-encimados')) {
        const list = [...(cfg.customSfx || [])].sort((a, b) => num(a.time) - num(b.time));
        const out = [];
        for (const s of list) {
          const prev = out[out.length - 1];
          if (canTouch(s) && prev && num(s.time) - num(prev.time) < 2) continue;
          out.push(s);
        }
        if (out.length < list.length) { repairs.push(`Quitados ${list.length - out.length} efecto(s) de sonido automáticos de más`); cfg.customSfx = out; }
      }
      if (codes.has('stickers-de-mas')) {
        let autos = 0;
        const n0 = (cfg.stickers || []).length;
        cfg.stickers = (cfg.stickers || []).filter(s => !canTouch(s) || ++autos <= 3);
        if (cfg.stickers.length < n0) repairs.push(`Quitados ${n0 - cfg.stickers.length} sticker(s) automáticos sin función`);
      }
      if (codes.has('avatar-cara-tapada')) {
        let moved = 0;
        for (const hit of avatarFaceOverlaps(row, T)) {
          if (!canTouch(hit.el)) continue;
          hit.el.y = 0.72;
          moved++;
        }
        if (moved) repairs.push(`Reposicionados ${moved} elemento(s) debajo de la cara del avatar (y = 0,72)`);
      }
      if (codes.has('transiciones-de-mas') && !isLocked(row, 'clips') && Array.isArray(row.clips)) {
        let k = 0;
        row.clips = row.clips.map(c => (c.transition && !['none', 'crossfade', 'fade-black'].includes(c.transition) && (k++ % 2 === 1) ? { ...c, transition: 'none', sfx: 'none' } : c));
        repairs.push('La mitad de las transiciones fuertes pasaron a corte limpio');
      }
      if (codes.has('fondo-vacio') && !isLocked(row, 'clips') && Array.isArray(row.clips) && row.clips.length && T > 0) {
        const durs = row.clips.map(c => clipDur(c, opts.clipDuration));
        if (durs.every(d => Number.isFinite(d) && d >= 0)) {
          const covered = durs.reduce((s, d) => s + d, 0);
          let gap = round2(T - covered);
          if (gap > 0.2 && gap <= 8) {
            const last = row.clips[row.clips.length - 1];
            const lastDur = durs[durs.length - 1];
            if (last && last.type === 'image') {
              last.duration = round2(Math.max(0.5, num(last.duration, lastDur)) + gap + 0.1);
              repairs.push(`Imagen final extendida +${gap.toFixed(1)} s para cubrir el cierre sin fondo vacío`);
            } else if (last && lastDur > 0.4) {
              const baseStart = num(last.trimStart);
              const speed = Math.max(0.25, num(last.speed, 1) || 1);
              const added = [];
              let remaining = gap + 0.1;
              while (remaining > 0.1 && added.length < 3) {
                const take = round2(Math.min(remaining, lastDur));
                added.push({ ...last, trimStart: baseStart, trimEnd: round2(baseStart + take * speed), transition: 'none', sfx: 'none', muted: true });
                remaining = round2(remaining - take);
              }
              if (added.length) {
                row.clips.push(...added);
                repairs.push(`Clip de cierre extendido +${gap.toFixed(1)} s para evitar fondo vacío al final`);
              }
            }
          }
        }
      }
      if (repairs.length === before) break; // nada más que se pueda arreglar solo
      report = evaluate(row, opts);
    }
    report.repairs = repairs;
    return { report, repairs };
  }

  const api = Object.freeze({ evaluate, evaluateScript, repair, similarity, voiceEnd, WEIGHTS, MAX_PASSES, MIN_SCRIPT_SECONDS });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReelQC = api;
})(typeof window !== 'undefined' ? window : globalThis);
