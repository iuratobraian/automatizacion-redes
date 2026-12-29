/* Edición de la voz en off: velocidad por corte, borrar tramos cerrando el hueco, quitar silencios y
 * mantener sincronizados los subtítulos y los tiempos por palabra con lo que realmente suena.
 *
 * Cómo se mantiene la sincronía: cada subtítulo y cada palabra guarda en qué segundo DEL AUDIO está
 * (srcStart/srcEnd). Después de cualquier cambio en los cortes se vuelve a llevar ese tramo al reloj del
 * reel con los cortes nuevos. Lo que queda dentro de un tramo borrado se guarda aparte (voiceCutCues)
 * por si se restaura la voz. */
(() => {
  'use strict';

  const TL = window.ReelAudioTimeline;
  const SRT = window.ReelSubtitles;
  const studio = () => window.ReelStudio;
  const $ = id => document.getElementById(id);
  const round = n => Math.round(n * 100) / 100;
  const clone = clips => (clips || []).map(c => ({ ...c }));
  const row = () => studio()?.state.rows[studio().state.current] || null;
  const fmtRate = r => `${Number(r).toFixed(2)}×`;

  /* ---------- Sincronía ---------- */

  /** Segundo del audio en t; si t cae en un hueco, el borde más cercano del lado indicado (dentro de [lo, hi]). */
  function srcNear(clips, t, md, dir, lo, hi) {
    const exact = TL.reelToSrc(clips, t, md);
    if (exact !== null) return exact;
    let best = null;
    for (const c of clips) {
      const d = TL.clipDuration(c, 0, md, false);
      if (dir > 0 && c.start >= t && c.start <= hi && (!best || c.start < best.at)) best = { at: c.start, src: c.srcIn };
      const end = c.start + d;
      if (dir < 0 && end <= t && end >= lo && (!best || end > best.at)) best = { at: end, src: c.srcIn + d * TL.rateOf(c) };
    }
    return best ? best.src : null;
  }

  const wordsSig = words => (Array.isArray(words) ? words.map(w => `${w.start},${w.end}`).join('|') : '');

  /** Cuánto de [a, b] del reel cae dentro de algún corte de voz (0–1). */
  function voicedShare(clips, a, b, md) {
    if (!(b > a)) return 0;
    let on = 0;
    for (const c of clips) on += Math.max(0, Math.min(b, c.start + TL.clipDuration(c, 0, md, false)) - Math.max(a, c.start));
    return on / (b - a);
  }

  /** Guarda el estado de cortes con el que están calculados los tiempos actuales (antes de editar). */
  function ensureSnapshot(r) {
    if (r?.voice && !Array.isArray(r._voiceMapClips)) r._voiceMapClips = clone(r.voiceClips);
  }

  /** Vuelve a ubicar subtítulos y palabras según los cortes actuales de la voz. */
  function remap(r = row()) {
    if (!r?.voice) return;
    const md = Number(r.voice.duration) || 0;
    if (!(md > 0)) return; // sin duración del audio no se puede mapear nada: no tocar
    const clips = r.voiceClips || [];
    const old = Array.isArray(r._voiceMapClips) ? r._voiceMapClips : clips;

    // 1) Lo que se movió a mano (o llegó sin tiempos del audio) toma su tiempo de audio con los cortes viejos
    const cut = Array.isArray(r.voiceCutCues) ? r.voiceCutCues : [];
    for (const cue of r.subtitles || []) {
      const edited = cue.srcStart == null || Math.abs(cue.start - cue._rs) > 0.005 || Math.abs(cue.end - cue._re) > 0.005;
      if (!edited) continue;
      // Un subtítulo que está mayormente sobre un hueco sin voz no se ata al audio vecino: queda fijo en el reel
      const a = voicedShare(old, cue.start, cue.end, md) >= 0.5 ? srcNear(old, cue.start, md, 1, cue.start, cue.end) : null;
      const b = a === null ? null : srcNear(old, cue.end, md, -1, cue.start, cue.end);
      if (a !== null && b !== null && b > a) { cue.srcStart = a; cue.srcEnd = b; }
      else { delete cue.srcStart; delete cue.srcEnd; }
    }

    // 2) Llevar cada subtítulo al reloj nuevo; los que quedan enteros en un tramo borrado se apartan
    const keep = [];
    const away = [];
    for (const cue of [...(r.subtitles || []), ...cut]) {
      if (cue.srcStart == null) { keep.push(cue); continue; }
      const m = TL.srcRangeToReel(clips, cue.srcStart, cue.srcEnd, md);
      if (!m || m.end - m.start < 0.03) { away.push(cue); continue; }
      cue.start = m.start;
      cue.end = m.end;
      keep.push(cue);
    }
    keep.sort((x, y) => x.start - y.start);
    for (let i = 0; i < keep.length - 1; i++) {
      if (keep[i].end > keep[i + 1].start) keep[i].end = round(Math.max(keep[i].start + 0.1, keep[i + 1].start));
    }
    keep.forEach(c => { c._rs = c.start; c._re = c.end; });
    if (r.subtitles || keep.length) r.subtitles = keep;
    if (away.length) r.voiceCutCues = away; else delete r.voiceCutCues;

    // 3) Palabras (las usan los subtítulos palabra por palabra y las etapas Premium)
    if (Array.isArray(r.voiceWordTimings) && wordsSig(r.voiceWordTimings) !== r._voiceWordsSig) {
      r.voiceWordTimingsSrc = r.voiceWordTimings.map(w => {
        const a = srcNear(old, Number(w.start), md, 1, Number(w.start), Number(w.end));
        const b = srcNear(old, Number(w.end), md, -1, Number(w.start), Number(w.end));
        return a !== null && b !== null && b > a ? { ...w, start: a, end: b } : null;
      }).filter(Boolean);
    }
    if (Array.isArray(r.voiceWordTimingsSrc)) {
      r.voiceWordTimings = r.voiceWordTimingsSrc.map(w => {
        const m = TL.srcRangeToReel(clips, w.start, w.end, md);
        return m && m.end > m.start ? { ...w, start: m.start, end: m.end } : null;
      }).filter(Boolean);
      r._voiceWordsSig = wordsSig(r.voiceWordTimings);
    }
    r._voiceMapClips = clone(clips);
  }

  /** Voz recién cargada: los tiempos actuales son los del audio tal cual. */
  function reset(r) {
    if (!r) return;
    delete r._voiceMapClips;
    delete r.voiceCutCues;
    delete r.voiceWordTimingsSrc;
    delete r._voiceWordsSig;
    (r.subtitles || []).forEach(c => { delete c.srcStart; delete c.srcEnd; delete c._rs; delete c._re; });
    if (r.voice) remap(r);
  }

  /** Aplica un cambio a los cortes de voz y deja todo sincronizado y redibujado. */
  function commit(r, clips, msg) {
    const s = studio();
    ensureSnapshot(r);
    r.voiceClips = clips;
    remap(r);
    s.refreshTimeline?.();
    s.renderLayersTimeline?.();
    s.drawCurrent?.(s.state.scrubT || 0);
    s.changed?.();
    refreshPanel();
    if (msg) s.toast(msg);
  }

  /* ---------- Acciones ---------- */

  const selectedVoiceClip = () => {
    const found = window.StudioAudio?.parseKey?.(studio().state.selectedTimelineLayer);
    return found?.kind === 'voice' ? found.clip : null;
  };

  /** Ventanas [inicio, fin] donde habla el avatar en el reel (para que la voz nunca se le encime). */
  function avatarWindowsOf(r) {
    const out = [];
    // Con el editor cargado se usa la fila real (incluye las pausas-plantilla entre clips, que antes no se contaban)
    const s = studio();
    const idx = s?.state?.rows ? s.state.rows.indexOf(r) : -1;
    if (idx >= 0 && s.timelineEntries) {
      let cur = 0;
      for (const e of s.timelineEntries(idx)) {
        const d = Number(e.duration) || 0;
        if (e.kind === 'media' && e.clip?.avatar === true && !e.clip.muted && d > 0) out.push([round(cur), round(cur + d)]);
        cur += Math.max(0, d);
      }
      if (out.length) return out;
    }
    const baseSpeed = Number(r?.cfg?.speed) || 1;
    if (Array.isArray(r?.clips) && r.clips.length) {
      let cur = 0;
      for (const c of r.clips) {
        const clipSpeed = Math.max(0.0625, baseSpeed * (Number(c.speed) || 1));
        const d = c.type === 'image'
          ? (Number(c.duration) || 3)
          : Math.max(0, (Number(c.trimEnd) || 0) - (Number(c.trimStart) || 0)) / clipSpeed || (Number(c.duration) || 0);
        if (c.avatar === true && d > 0) out.push([round(cur), round(cur + d)]);
        cur += Math.max(0, d);
      }
    }
    if (!out.length && Array.isArray(r?.directorPlan?.beats)) {
      for (const b of r.directorPlan.beats) {
        if (b?.kind === 'avatar' && Number(b.dur) > 0) {
          out.push([round(Number(b.start) || 0), round((Number(b.start) || 0) + Number(b.dur))]);
        }
      }
    }
    return out.sort((a, b) => a[0] - b[0]);
  }

  /** Un corte por bloque de voz del Director: arranca donde estaba y dura menos (o más) según la velocidad, sin pisar nunca al avatar. */
  function spansAtRate(spans, rate, mediaDur, avatarWins = []) {
    const k = Math.max(TL.RATE_MIN, Math.min(TL.RATE_MAX, Number(rate) || 1));
    const list = spans.filter(sp => Number(sp.dur) > 0 && Number(sp.at) >= 0 && (!(mediaDur > 0) || sp.at < mediaDur))
      .sort((a, b) => a.at - b.at)
      .filter(sp => !avatarWins.some(([as, ae]) => sp.at >= as - 0.02 && sp.at < ae - 0.02));
    return list
      .map((sp, n) => {
        const span = mediaDur > 0 ? Math.min(Number(sp.dur), mediaDur - sp.at) : Number(sp.dur);
        const nextSpanRoom = list[n + 1] ? list[n + 1].at - sp.at - 0.05 : Infinity;
        const nextAvatar = avatarWins.find(([as]) => as >= sp.at - 0.02);
        const avatarRoom = nextAvatar ? nextAvatar[0] - sp.at - 0.06 : Infinity;
        const room = Math.min(nextSpanRoom, avatarRoom);
        if (room <= 0.02) return null;
        const c = TL.newClip({ start: round(sp.at), srcIn: round(sp.at), dur: round(Math.min(span / k, room)) });
        if (Math.abs(k - 1) >= 0.001) c.rate = k;
        return c;
      })
      .filter(Boolean);
  }

  function setRate(rate, { all = false } = {}) {
    const r = row();
    if (!r?.voice) return studio().toast('Cargá una voz en off primero');
    const clip = all ? null : selectedVoiceClip();
    const before = TL.endOf(r.voiceClips, r.voice.duration);
    const spans = r.directorPlan?.voiceSpans;
    const hasDirectorSpans = Array.isArray(spans) && spans.length > 0;
    const singleMasterClip = !Array.isArray(r.voiceClips) || r.voiceClips.length <= 1;
    const avatarWins = avatarWindowsOf(r);
    // Voz del Director: siempre se acelera cada bloque en su lugar (no se corre), sin pisar jamás los tramos del avatar
    let next;
    if (hasDirectorSpans && (all || singleMasterClip)) {
      next = spansAtRate(spans, rate, r.voice.duration, avatarWins);
    } else if (hasDirectorSpans && clip) {
      // Un solo tramo en reel con avatar: cambiar velocidad sin correr los tramos siguientes encima del avatar
      const k = Math.max(TL.RATE_MIN, Math.min(TL.RATE_MAX, Number(rate) || 1));
      const curSpan = TL.clipDuration(clip, 0, r.voice.duration, false) * TL.rateOf(clip);
      const nextClipStart = (r.voiceClips || []).filter(c => c.id !== clip.id && c.start > clip.start + 0.001).reduce((m, c) => Math.min(m, c.start), Infinity);
      const nextAvatar = avatarWins.find(([as]) => as >= clip.start - 0.02);
      const room = Math.min(nextClipStart - clip.start - 0.05, nextAvatar ? nextAvatar[0] - clip.start - 0.06 : Infinity);
      next = (r.voiceClips || []).map(c => {
        if (c.id !== clip.id) return c;
        if (room <= 0.02) return null;
        const upd = { ...c, dur: round(Math.min(curSpan / k, room)) };
        if (Math.abs(k - 1) < 0.001) delete upd.rate; else upd.rate = k;
        return upd;
      }).filter(Boolean);
    } else {
      next = TL.setRate(r.voiceClips || [], clip ? clip.id : null, rate, r.voice.duration);
    }
    commit(r, next);
    const after = TL.endOf(r.voiceClips, r.voice.duration);
    return { before, after };
  }

  /** Borra el corte de voz seleccionado (o el que se indique) y corre lo que sigue para no dejar silencio. */
  function rippleDelete(id = selectedVoiceClip()?.id) {
    const r = row();
    if (!r?.voice || !id) return false;
    const s = studio();
    if (s.state.selectedTimelineLayer === `audio:voice:${id}`) s.state.selectedTimelineLayer = null;
    commit(r, TL.rippleDelete(r.voiceClips || [], id, r.voice.duration), '🗑 Tramo de voz borrado: lo que seguía se corrió para cerrar el hueco');
    return true;
  }

  let decoded = { url: '', samples: null, rate: 0 };
  async function samplesFor(voice) {
    if (decoded.url === voice.url) return decoded;
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    try {
      const buf = await ac.decodeAudioData(await (await fetch(voice.url)).arrayBuffer());
      decoded = { url: voice.url, samples: buf.getChannelData(0), rate: buf.sampleRate };
    } finally {
      ac.close?.().catch?.(() => {});
    }
    return decoded;
  }

  async function removeSilences({ gap = Number($('voiceSilenceGap')?.value) || 0.2, ratio = Number($('voiceSilenceLevel')?.value) || 0.07 } = {}) {
    const s = studio();
    const r = row();
    if (!r?.voice) return s.toast('Cargá una voz en off primero');
    if (Array.isArray(r.directorPlan?.voiceSpans) && r.directorPlan.voiceSpans.length && avatarWindowsOf(r).length) {
      return s.toast('⚠️ Este reel tiene avatar: no se quitan silencios automáticos para no encimar la voz con el avatar. Usá la velocidad de la voz.');
    }
    const btn = $('voiceRemoveSilences');
    if (btn) btn.disabled = true;
    try {
      const { samples, rate } = await samplesFor(r.voice);
      const silences = SRT.detectSilences(samples, rate, { minLen: 0.18, ratio });
      const before = TL.endOf(r.voiceClips, r.voice.duration);
      const next = TL.removeSilences(r.voiceClips || [], silences, r.voice.duration, { gap, minSilence: gap + 0.12 });
      if (!next.length) return s.toast('No encontré voz con ese umbral: bajalo un poco');
      const after = TL.endOf(next, r.voice.duration);
      if (before - after < 0.05) return s.toast('No hay silencios largos para quitar con ese umbral');
      s.state.selectedTimelineLayer = null;
      commit(r, next, `✂ Silencios quitados: la voz pasó de ${before.toFixed(1)} s a ${after.toFixed(1)} s y los subtítulos siguen sincronizados`);
    } catch (err) {
      s.toast(`No pude analizar la voz: ${err.message || err}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function restore() {
    const r = row();
    if (!r?.voice) return;
    studio().state.selectedTimelineLayer = null;
    commit(r, [TL.newClip()], '↺ Voz original restaurada (velocidad normal, sin cortes)');
  }

  /* ---------- Paneles ---------- */

  /** Velocidad que muestra el panel: la del primer corte si todos coinciden. */
  function voiceRate(r) {
    const rates = [...new Set((r?.voiceClips || []).map(c => TL.rateOf(c)))];
    return rates.length === 1 ? rates[0] : null;
  }

  function refreshPanel() {
    const r = row();
    const has = Boolean(r?.voice);
    const box = $('voiceEditBox');
    if (box) box.hidden = !has;
    if (!has) return;
    const rate = voiceRate(r);
    if ($('voiceRate')) $('voiceRate').value = String(rate ?? 1);
    if ($('voiceRateVal')) $('voiceRateVal').textContent = rate ? fmtRate(rate) : 'mixta';
    if ($('voiceEditInfo')) {
      const end = TL.endOf(r.voiceClips, r.voice.duration);
      const n = (r.voiceClips || []).length;
      $('voiceEditInfo').textContent = `Suena ${end.toFixed(1)} s de ${r.voice.duration.toFixed(1)} s · ${n} ${n === 1 ? 'tramo' : 'tramos'}`;
    }
  }

  /** El inspector de capas llama a esto al seleccionar una capa: muestra los controles si es un corte de voz. */
  function refreshInspector(audioSel) {
    const wrap = $('layerInspVoiceWrap');
    if (!wrap) return;
    const isVoice = audioSel?.kind === 'voice';
    wrap.hidden = !isVoice;
    if (!isVoice) return;
    const rate = TL.rateOf(audioSel.clip);
    $('tlVoiceRate').value = String(rate);
    $('tlVoiceRateVal').textContent = fmtRate(rate);
  }

  function bind() {
    const onRate = (el, all) => el && el.addEventListener('input', () => {
      setRate(el.value, { all });
      const label = all ? $('voiceRateVal') : $('tlVoiceRateVal');
      if (label) label.textContent = fmtRate(el.value);
    });
    onRate($('voiceRate'), true);
    onRate($('tlVoiceRate'), false);
    document.querySelectorAll('#voiceRatePresets [data-rate]').forEach(b => {
      b.onclick = () => {
        const res = setRate(b.dataset.rate, { all: true });
        if (res) studio().toast(`🎙 Voz al ${fmtRate(b.dataset.rate)}: dura ${res.after.toFixed(1)} s (antes ${res.before.toFixed(1)} s)`);
      };
    });
    const range = (id, fmt) => $(id) && $(id).addEventListener('input', () => { $(`${id}Val`).textContent = fmt(Number($(id).value)); });
    range('voiceSilenceGap', v => `${v.toFixed(2)} s`);
    range('voiceSilenceLevel', v => `${Math.round(v * 100)}%`);
    if ($('voiceRemoveSilences')) $('voiceRemoveSilences').onclick = () => removeSilences();
    if ($('voiceRestore')) $('voiceRestore').onclick = restore;
    if ($('tlVoiceSplit')) $('tlVoiceSplit').onclick = () => window.StudioAudio.splitSelected();
    if ($('tlVoiceRipple')) $('tlVoiceRipple').onclick = () => rippleDelete();
  }

  /* ---------- La voz (y las capas del Director) siguen a los clips de video ----------
   * Al achicar, borrar o mover un clip, lo que viene después se corre en el video; la voz en off y los
   * textos/stickers/sonidos del Director tienen tiempos fijos y quedaban encima del avatar. Acá se guarda
   * una foto de la fila de clips y, en cada cambio, se lleva todo al reloj nuevo sin pisar al avatar. */

  const clipSnaps = new WeakMap(); // row → { layout, voiceRef }

  /** Fila de clips del reel i (sin la pantalla final, que se estira sola). */
  function layoutOf(i) {
    const s = studio();
    const entries = s?.timelineEntries?.(i) || [];
    const speed = Number(s.value?.(i, 'speed')) || 1;
    return entries.filter(e => !e.tail).map(e => {
      if (e.kind !== 'media') return { key: e.segment || e.templateId, dur: Number(e.duration) || 0, avatar: false, cap: 0 };
      const c = e.clip;
      const factor = speed * Math.max(0.25, Number(c.speed) || 1);
      const talking = Boolean(s.isAvatarClip?.(c) && !c.muted);
      let cap = 0;
      if (!talking && c.type === 'image') cap = Math.max(0, 12 - (Number(e.duration) || 0));
      else if (!talking && c.type === 'video') {
        const src = Number(s.clipSourceDuration?.(c)) || 0;
        const len = Math.max(0, (Number(c.trimEnd) || src) - (Number(c.trimStart) || 0));
        // Puede mostrar más de su video (hasta el principio y el final) y, si no alcanza, ir más lento (hasta 0,6×)
        cap = Math.max(0, (src / factor) / 0.6 - len / factor);
      }
      return { key: c, dur: Number(e.duration) || 0, avatar: talking, trimStart: Number(c.trimStart) || 0, factor, cap };
    });
  }

  /** Estira un apoyo `sec` segundos del reel: primero más video, después cámara lenta suave. */
  function growClip(c, sec, speed, srcDur) {
    if (!(sec > 0)) return;
    if (c.type === 'image') { c.duration = round((Number(c.duration) || 1.8) + sec); return; }
    const factor = speed * Math.max(0.25, Number(c.speed) || 1);
    let a = Number(c.trimStart) || 0;
    let b = Number(c.trimEnd) > 0 ? Number(c.trimEnd) : srcDur;
    const target = (b - a) / factor + sec;
    const more = Math.min(srcDur - b, sec * factor);
    b += more;
    a = Math.max(0, a - Math.max(0, sec * factor - more));
    c.trimStart = round(a);
    c.trimEnd = round(b);
    if ((b - a) / factor < target - 0.02) c.speed = round(Math.max(0.6, (b - a) / (target * speed)));
  }

  /** Mueve los textos, stickers, escenas y sonidos que puso el Director (los del usuario no se tocan). */
  function remapDirectorLayers(r, map) {
    const cfg = r.cfg || {};
    for (const k of ['dynamicFx', 'ksElements', 'stickers', 'customSfx']) {
      for (const it of Array.isArray(cfg[k]) ? cfg[k] : []) {
        // Solo lo del Director: las etapas de texto automáticas se reacomodan solas por duración (moverlas acá las congelaría)
        if (!it?.autoDirector) continue;
        if (Number.isFinite(Number(it.time))) it.time = map(Number(it.time));
        if (Number.isFinite(Number(it.start))) {
          const a = Number(it.start);
          const lenKey = Number.isFinite(Number(it.duration)) ? 'duration' : Number.isFinite(Number(it.dur)) ? 'dur' : null;
          it.start = map(a);
          if (lenKey) it[lenKey] = round(Math.max(0.3, map(a + Number(it[lenKey])) - it.start));
        }
      }
    }
    const plan = r.directorPlan;
    if (Array.isArray(plan?.beats)) {
      plan.beats = plan.beats.map(b => {
        const a = map(Number(b.start) || 0);
        const e = map((Number(b.start) || 0) + (Number(b.dur) || 0));
        return { ...b, start: a, dur: round(Math.max(0, e - a)) };
      }).filter(b => b.dur > 0.05 || b.kind === 'cta');
    }
    const sil = plan?.strategicSilence;
    if (sil && Number.isFinite(Number(sil.start))) sil.start = map(Number(sil.start));
  }

  /**
   * Se llama en cada cambio del proyecto. Si cambió la fila de clips (y no fue un rearmado completo),
   * corre la voz y las capas del Director con su clip y se asegura de que la voz no pise al avatar.
   */
  function followClips(i = studio()?.state.current) {
    const s = studio();
    const r = s?.state.rows[i];
    if (!r || !Array.isArray(r.clips) || !r.clips.length || !s.timelineEntries) return null;
    const now = layoutOf(i);
    const snap = clipSnaps.get(r);
    const save = layout => clipSnaps.set(r, { layout, voiceRef: r.voiceClips });
    const sameLayout = snap && snap.layout.length === now.length
      && snap.layout.every((e, k) => e.key === now[k].key && Math.abs(e.dur - now[k].dur) < 0.005 && Math.abs((e.trimStart || 0) - (now[k].trimStart || 0)) < 0.005);
    // Primera vez, sin cambios, reel rearmado entero o voz cambiada a mano (eso manda el usuario): solo se anota
    if (!snap || sameLayout || !TL.sharedKeys(snap.layout, now) || snap.voiceRef !== r.voiceClips) { save(now); return null; }
    // Solo se reordenaron clips (mismos clips, mismas duraciones): la voz no viaja con el apoyo movido, solo evita al avatar
    const reordered = snap.layout.length === now.length && now.every(e => snap.layout.some(o => o.key === e.key && Math.abs(o.dur - e.dur) < 0.005));
    return applyFollow(r, i, snap.layout, now, reordered ? now : snap.layout);
  }

  /** Lleva voz, capas del Director y duración de la fila `old` a la fila `now` (estirando apoyos si hace falta). */
  function applyFollow(r, i, old, now, voiceOld = old) {
    const s = studio();
    const hasVoice = Boolean(r.voice && Array.isArray(r.voiceClips) && r.voiceClips.length);
    const res = hasVoice ? TL.followLayout(voiceOld, now, r.voiceClips, Number(r.voice.duration) || 0) : null;
    // Estirar los apoyos que hacen falta para que el avatar espere a que la voz termine
    if (res) {
      const speed = Number(s.value?.(i, 'speed')) || 1;
      res.grow.forEach((g, k) => { if (g > 0 && now[k].key?.type) growClip(now[k].key, g, speed, Number(s.clipSourceDuration?.(now[k].key)) || 0); });
    }
    const after = layoutOf(i);
    // Capas del Director: se mueven con su clip (calculado contra la fila ya estirada)
    remapDirectorLayers(r, t => TL.mapTime(old, after, t));
    // El reel dura lo que duran ahora sus clips (antes la pantalla final se estiraba para rellenar)
    const delta = TL.totalOf(after) - TL.totalOf(old);
    if (Math.abs(delta) > 0.005) {
      if (r.cfg?.director && Number(r.cfg.duration) > 0) r.cfg.duration = round(Math.max(1.5, Number(r.cfg.duration) + delta));
      if (Number(r.directorPlan?.total) > 0) r.directorPlan.total = round(Math.max(1.5, Number(r.directorPlan.total) + delta));
    }
    if (res) {
      // La voz se calcula contra la fila sin estirar y followLayout ya sumó lo que se estiró
      ensureSnapshot(r);
      r.voiceClips = res.clips;
      remap(r);
      refreshPanel();
    }
    clipSnaps.set(r, { layout: layoutOf(i), voiceRef: r.voiceClips });
    if (res?.short > 0.05) s.toast?.('🎙 No había apoyo para estirar: un tramo de la voz pasó a después del avatar para no pisarlo.');
    else if (res?.grow.some(g => g > 0)) s.toast?.('🎙 La voz necesitaba más lugar: estiré el apoyo para que el avatar no la pise.');
    return { moved: Boolean(res), grow: res?.grow || [], short: res?.short || 0 };
  }

  /** ¿Algún tramo de la voz en off suena encima del avatar que habla? */
  function voiceClashes(r) {
    const md = Number(r?.voice?.duration) || 0;
    const wins = avatarWindowsOf(r);
    const clash = (a, b) => wins.some(([x, y]) => a < y - 0.02 && b > x + 0.02);
    return (r?.voiceClips || []).filter(c => clash(Number(c.start) || 0, (Number(c.start) || 0) + TL.clipDuration(c, 0, md, false))).length;
  }

  /** Corrige un reel ya armado cuya voz pisa al avatar (p. ej. la voz generada salió más larga que lo planeado). */
  function fixAvatarOverlap(i = studio()?.state.current) {
    const s = studio();
    const r = s?.state.rows[i];
    if (!r?.voice || !r.voiceClips?.length || !s?.timelineEntries || !voiceClashes(r)) return null;
    const now = layoutOf(i);
    return applyFollow(r, i, now, now);
  }

  /** Anota la fila de clips actual sin mover nada (al dibujar la línea de tiempo, antes de editar). */
  function noteClips(i = studio()?.state.current) {
    const r = studio()?.state.rows[i];
    if (r && !clipSnaps.has(r) && studio().timelineEntries) clipSnaps.set(r, { layout: layoutOf(i), voiceRef: r.voiceClips });
  }

  bind();
  window.VoiceEdit = Object.freeze({ remap, reset, ensureSnapshot, setRate, rippleDelete, removeSilences, restore, refreshPanel, refreshInspector, avatarWindowsOf, spansAtRate, followClips, noteClips, voiceClashes, fixAvatarOverlap });
  refreshPanel();
})();
