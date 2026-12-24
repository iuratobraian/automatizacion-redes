/* Audio del reel: música (con punto de inicio y cortes), voz en off aparte, subtítulos SRT
 * y mezclador de volúmenes. La música es común al lote; la voz y los subtítulos son de cada reel. */
(() => {
  'use strict';

  const studio = () => window.ReelStudio;
  const TL = window.ReelAudioTimeline;
  const SRT = window.ReelSubtitles;
  const $ = id => document.getElementById(id);
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // Subtítulos visibles sí/no (para todos los reels, en la vista previa y en el video exportado).
  // Apagarlos no borra nada: al volver a prenderlos aparecen los mismos.
  const SUBS_KEY = 'reels-factory-subtitles-on';
  let subsOn = (() => { try { return localStorage.getItem(SUBS_KEY) !== '0'; } catch { return true; } })();
  const subtitlesOn = () => subsOn;
  function setSubtitlesOn(on) {
    subsOn = Boolean(on);
    try { localStorage.setItem(SUBS_KEY, subsOn ? '1' : '0'); } catch {}
    document.querySelectorAll('[data-subtitles-toggle]').forEach(el => { el.checked = subsOn; });
    studio()?.drawCurrent?.(studio().state.scrubT || 0);
  }
  const voiceEl = $('voiceAudio');
  const LABELS = { music: '🎵 Música', voice: '🎙 Voz en off' };

  const row = () => studio().state.rows[studio().state.current] || null;

  function track(kind, i = studio().state.current) {
    const { state } = studio();
    if (kind === 'music') {
      return { kind, media: state.audio, clips: state.musicClips, loop: true, fade: state.audioFade, el: $('bgAudio'), volume: state.audioVolume };
    }
    const r = state.rows[i];
    return { kind, media: r?.voice, clips: r?.voiceClips || [], loop: false, fade: false, el: voiceEl, volume: state.mix.voice };
  }

  function setClips(kind, clips) {
    if (kind === 'music') studio().state.musicClips = clips;
    else if (row()) row().voiceClips = clips;
  }

  /* ---------- Reproducción y exportación ---------- */

  /** Se llama en cada cuadro: hace sonar el corte que toca y aplica el volumen. */
  function sync(t, { exporting = false } = {}) {
    const s = studio();
    const graph = s.getAudioGraph();
    if (!graph) return;
    const total = s.effectiveReelDuration(s.state.current);
    const live = s.state.playing || exporting;
    const clip = s.activeClip(t);
    // La voz del avatar siempre se oye: no baja con el volumen general de videos (el apoyo sí)
    const avatarTalking = Boolean(clip && !clip.muted && s.isAvatarClip?.(clip));
    const videoBase = avatarTalking ? Math.max(1, s.state.mix.video) : s.state.mix.video;
    const videoGain = videoBase * (clip?.muted ? 0 : (clip?.volume ?? 1));
    graph.videoExportGain.gain.value = videoGain;
    graph.videoMonitorGain.gain.value = s.state.playing && !exporting ? videoGain : 0;

    const r = row();
    const voiceTr = track('voice');
    const voiceDur = voiceTr.media?.duration || voiceTr.el.duration || 0;
    const voiceHit = live && voiceTr.media ? TL.playingAt(voiceTr.clips, t, total, voiceDur, false) : null;
    const isSpeechActive = Boolean(voiceHit) || avatarTalking || r?.directorPlan?.style === 'charla';
    const sil = r?.directorPlan?.strategicSilence;
    const inStrategicSilence = Boolean(sil && t >= sil.start && t <= sil.start + (sil.dur || 0.3));

    for (const kind of ['music', 'voice']) {
      const tr = track(kind);
      const exportGain = kind === 'music' ? graph.exportGain : graph.voiceExportGain;
      const monitorGain = kind === 'music' ? graph.monitorGain : graph.voiceMonitorGain;
      const dur = tr.media?.duration || tr.el.duration || 0;
      const hit = live && tr.media ? TL.playingAt(tr.clips, t, total, dur, tr.loop) : null;
      if (hit) {
        if (tr.el.dataset.url !== tr.media.url) { tr.el.src = tr.media.url; tr.el.dataset.url = tr.media.url; }
        const rate = TL.rateOf(hit.clip);
        if (tr.el.playbackRate !== rate) {
          // Misma velocidad en la vista previa y en el export (mismo elemento); sin cambiar el tono
          tr.el.preservesPitch = tr.el.mozPreservesPitch = tr.el.webkitPreservesPitch = true;
          tr.el.playbackRate = rate;
        }
        if (tr.el.dataset.clip !== hit.clip.id || tr.el.paused || Math.abs(tr.el.currentTime - hit.src) > 0.3) {
          tr.el.dataset.clip = hit.clip.id;
          try { tr.el.currentTime = hit.src; } catch (_) {}
          tr.el.play().catch(() => {});
        }
      } else if (!tr.el.paused) {
        tr.el.pause();
      }
      let gain = TL.gainFor(hit, tr.volume, tr.fade);
      if (kind === 'music') {
        if (inStrategicSilence) gain *= 0.12;
        else if (isSpeechActive) gain *= 0.28; // ducking automático suave para que la voz siempre se escuche clara
      }
      exportGain.gain.value = gain;
      monitorGain.gain.value = s.state.playing && !exporting ? gain : 0;
    }
  }

  /** Deja música y voz cargadas y sin corte activo antes de previsualizar o grabar. */
  async function prepare() {
    const waits = ['music', 'voice'].map(kind => {
      const tr = track(kind);
      tr.el.dataset.clip = '';
      if (!tr.media) return null;
      if (tr.el.dataset.url !== tr.media.url) { tr.el.src = tr.media.url; tr.el.dataset.url = tr.media.url; }
      if (tr.el.readyState >= 3) return null;
      return new Promise(resolve => {
        tr.el.addEventListener('canplay', resolve, { once: true });
        setTimeout(resolve, 2500);
        tr.el.load();
      });
    });
    await Promise.all(waits);
  }

  const stop = () => { voiceEl.pause(); $('bgAudio').pause(); };
  const hasAudio = i => Boolean(studio().state.audio || studio().state.rows[i]?.voice);

  /** Cuánto necesita durar el reel i para que la voz en off no se corte. */
  function voiceEnd(i) {
    const r = studio().state.rows[i];
    return r?.voice ? TL.endOf(r.voiceClips, r.voice.duration) : 0;
  }

  /** Texto del subtítulo en el segundo t (reloj propio del reel, independiente de los movimientos de la voz). */
  function cueAt(t) {
    const r = row();
    if (!subsOn || !r?.subtitles?.length) return '';
    return SRT.textAt(r.subtitles, t);
  }

  /** Detalle del subtítulo activo (para animaciones de entrada/salida y resaltado selectivo). */
  function cueDetailAt(t) {
    const r = row();
    if (!subsOn || !r?.subtitles?.length) return null;
    if (typeof SRT.cueDetailAt === 'function') return SRT.cueDetailAt(r.subtitles, t);
    const text = SRT.textAt(r.subtitles, t);
    return text ? { text, enterP: 1, exitP: 1 } : null;
  }

  /** Texto que lee la voz por defecto (el mismo que propone VoxStudio): voiceover, secciones completas o fallback manual. */
  function defaultScriptText(r) {
    if (typeof window !== 'undefined' && typeof window.VoxPanel?.buildVoiceScript === 'function') {
      return window.VoxPanel.buildVoiceScript(r);
    }
    if (!r) return '';
    const clean = s => String(s || '')
      .replace(/\p{Extended_Pictographic}|\uFE0F/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/([?!])\s*\.+/g, '$1')
      .replace(/\.{2,}/g, m => (m.length === 2 ? '.' : m))
      .replace(/\s+([.,?!;:])/g, '$1');
    const vo = clean(r.voiceover);
    if (vo) return vo;
    const normKey = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    const joinParts = parts => {
      const seen = new Set();
      let accNorm = '';
      let out = '';
      for (const raw of parts) {
        const t = clean(raw);
        if (!t) continue;
        const key = normKey(t);
        if (!key || seen.has(key)) continue;
        if (key.length >= 12 && accNorm.includes(key)) continue;
        seen.add(key);
        accNorm = accNorm ? `${accNorm} ${key}` : key;
        out = out ? (/[.?!…:;]$/.test(out) ? `${out} ${t}` : `${out}. ${t}`) : t;
      }
      return clean(out);
    };
    const hasSections = Boolean(
      clean(r.bridge) || clean(r.problem) || clean(r.development)
      || clean(r.delivery) || clean(r.value) || clean(r.solution) || clean(r.application)
    );
    if (hasSections) {
      return joinParts([r.hook, r.bridge || r.hook2, r.problem, r.development, r.delivery, r.value, r.solution, r.application, r.reveal, r.question, r.cta]);
    }
    return joinParts([r.hook, r.hook2, ...(Array.isArray(r.messages) ? r.messages : []), r.reveal, r.cta]);
  }

  /**
   * Subtítulos en el MISMO reloj que la voz: con tiempos por palabra (voz gratis / Premium) son exactos;
   * si no, se reparte el texto según las pausas reales del audio. Reemplaza a los subtítulos que el armado
   * automático había hecho con las etapas del guion (esos iban en otro reloj y con otro texto).
   */
  async function buildVoiceSubtitles(r, file, duration, scriptText = '', wordTimings = []) {
    if (Array.isArray(wordTimings) && wordTimings.length >= 2 && typeof SRT.fromWordTimings === 'function') {
      r.voiceWordTimings = wordTimings;
      r.subtitles = SRT.fromWordTimings(wordTimings, 4);
      r.subtitlesSource = 'voice';
      return 'palabras';
    }
    delete r.voiceWordTimings;
    const text = String(scriptText || '').trim() || defaultScriptText(r);
    if (!text || typeof SRT.fromScript !== 'function') return '';
    let silences = [];
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && typeof SRT.detectSilences === 'function') {
        const ac = new AC();
        try {
          const buf = await ac.decodeAudioData(await file.arrayBuffer());
          silences = SRT.detectSilences(buf.getChannelData(0), buf.sampleRate);
        } finally {
          ac.close?.().catch?.(() => {}); // también si el audio no se pudo decodificar
        }
      }
    } catch {}
    r.subtitles = SRT.fromScript(text, duration, silences, 4);
    r.subtitlesSource = 'voice';
    // Sin tiempos reales por palabra: se estiman sobre los tramos con voz para que el montaje pueda cortar en las pausas
    if (typeof SRT.estimateWordTimings === 'function') {
      const est = SRT.estimateWordTimings(text, duration, silences);
      if (est.length >= 4) r.voiceWordTimings = est;
    }
    return 'pausas';
  }

  /** Carga voz generada automáticamente y crea subtítulos SRT sincronizados con pausas reales o WordBoundary. */
  async function setGeneratedVoiceAndSubtitles(index, { file, scriptText = '', wordTimings = [] } = {}) {
    const s = studio();
    const r = s.state.rows[index];
    if (!r || !file) return false;
    const url = URL.createObjectURL(file);
    const duration = await probeDuration(url);
    if (!duration) { URL.revokeObjectURL(url); return false; }
    r.voice = { name: file.name, url, duration };
    r.voiceClips = [TL.newClip()];
    await buildVoiceSubtitles(r, file, duration, scriptText, wordTimings);
    window.VoiceEdit?.reset(r);
    s.refreshTimeline();
    s.changed();
    return true;
  }

  /* ---------- Cargar / quitar ---------- */

  // Con tope de 10 s: un audio que nunca avisa no deja colgada la carga de la voz o la música
  const probeDuration = url => new Promise(resolve => {
    const probe = new Audio();
    let timer = 0;
    const finish = d => {
      clearTimeout(timer);
      probe.onloadedmetadata = probe.onerror = null;
      try { probe.removeAttribute('src'); probe.load(); } catch (_) {}
      resolve(d);
    };
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => finish(Number.isFinite(probe.duration) ? probe.duration : 0);
    probe.onerror = () => finish(0);
    timer = setTimeout(() => finish(0), 10_000);
    probe.src = url;
  });

  async function setMusic(media) {
    const s = studio();
    if (s.state.audio?.url && s.state.audio.url !== media?.url) URL.revokeObjectURL(s.state.audio.url);
    s.state.audio = media;
    s.state.musicClips = media ? [TL.newClip()] : [];
    const el = $('bgAudio');
    el.pause();
    if (media) {
      el.src = media.url;
      el.dataset.url = media.url;
      media.duration = media.duration || await probeDuration(media.url);
    } else {
      el.removeAttribute('src');
      el.dataset.url = '';
    }
    s.refreshTimeline();
  }

  async function setVoice(file, index = null, { text = '', wordTimings = null } = {}) {
    const s = studio();
    const r = index === null ? row() : s.state.rows[index];
    if (!r) return s.toast('Crea o selecciona un reel antes de subir la voz en off');
    const url = URL.createObjectURL(file);
    const duration = await probeDuration(url);
    if (!duration) { URL.revokeObjectURL(url); return s.toast('No pude leer ese audio'); }
    r.voice = { name: file.name, url, duration };
    r.voiceClips = [TL.newClip()];
    // Los subtítulos se rehacen con la voz nueva (salvo un .srt que subiste vos)
    if (r.subtitlesSource === 'srt') delete r.voiceWordTimings; // eran de la voz anterior
    const how = r.subtitlesSource === 'srt'
      ? ''
      : await buildVoiceSubtitles(r, file, duration, text, wordTimings || file.wordTimings || []);
    window.VoiceEdit?.reset(r);
    s.refreshTimeline();
    s.changed();
    const total = s.effectiveReelDuration(index === null ? s.state.current : index);
    const subs = how === 'palabras' ? ' · subtítulos sincronizados palabra por palabra' : how === 'pausas' ? ' · subtítulos ajustados a las pausas de la voz' : '';
    s.toast(duration > total + 0.2
      ? `La voz dura ${duration.toFixed(1)} s y el reel ${total.toFixed(1)} s: sumá clips para que entre completa${subs}`
      : `🎙 Voz en off cargada${subs}`);
  }

  function clearVoice() {
    const r = row();
    if (!r?.voice) return;
    voiceEl.pause();
    delete r.voice;
    delete r.voiceClips;
    for (const k of ['_voiceMapClips', 'voiceCutCues', 'voiceWordTimings', 'voiceWordTimingsSrc', '_voiceWordsSig']) delete r[k];
    studio().refreshTimeline();
    studio().changed();
  }

  async function loadSrt(file) {
    const s = studio();
    const r = row();
    if (!r) return s.toast('Crea o selecciona un reel antes de subir subtítulos');
    const cues = SRT.parse(await file.text());
    if (!cues.length) return s.toast('Ese archivo no tiene subtítulos SRT válidos');
    r.subtitles = cues;
    r.subtitlesSource = 'srt';
    s.refreshTimeline();
    s.changed();
    s.toast(`💬 ${cues.length} subtítulos cargados`);
  }

  /* ---------- Línea de tiempo e inspector ---------- */

  const round2 = n => Math.round(n * 100) / 100;

  function ensureSubtitleIds(r) {
    if (!Array.isArray(r?.subtitles)) return;
    r.subtitles.forEach((cue, idx) => {
      if (!cue.id) cue.id = `sub_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`;
    });
  }

  function findSubtitle(key) {
    const r = row();
    if (!r?.subtitles?.length || !String(key || '').startsWith('sub:')) return null;
    ensureSubtitleIds(r);
    const id = String(key).slice(4);
    return r.subtitles.find(c => c.id === id) || null;
  }

  function removeSubtitle(key) {
    const s = studio();
    const r = row();
    if (!r?.subtitles?.length) return false;
    ensureSubtitleIds(r);
    const id = String(key || '').startsWith('sub:') ? String(key).slice(4) : String(key || '');
    const next = r.subtitles.filter(c => c.id !== id);
    if (next.length === r.subtitles.length) return false;
    r.subtitles = next;
    if (s.state.selectedTimelineLayer === `sub:${id}`) s.state.selectedTimelineLayer = null;
    s.state.selectedTimelineLayers?.delete?.(`sub:${id}`);
    s.refreshTimeline();
    s.changed();
    s.toast('Subtítulo eliminado');
    return true;
  }

  function shiftAllSubtitles(deltaSec) {
    const s = studio();
    const r = row();
    if (!r?.subtitles?.length) return;
    const total = Math.max(3, s.effectiveReelDuration(s.state.current));
    r.subtitles.forEach(c => {
      const dur = Math.max(0.2, (Number(c.end) || 0) - (Number(c.start) || 0));
      const ns = Math.max(0, Math.min(total - 0.2, round2((Number(c.start) || 0) + deltaSec)));
      c.start = ns;
      c.end = Math.min(total, round2(ns + dur));
    });
    s.refreshTimeline();
    s.changed();
  }

  function parseKey(key) {
    const [tag, kind, id] = String(key || '').split(':');
    if (tag !== 'audio' || !id) return null;
    const tr = track(kind);
    const clip = tr.clips.find(c => c.id === id);
    return clip ? { kind, clip, tr } : null;
  }

  function renderRows(body, totalDur) {
    const s = studio();
    for (const kind of ['music', 'voice']) {
      const tr = track(kind);
      if (!tr.media) continue;
      const rowEl = document.createElement('div');
      rowEl.className = 'layer-track-row';
      const lbl = document.createElement('div');
      lbl.className = 'layer-track-label';
      lbl.textContent = LABELS[kind];
      const lane = document.createElement('div');
      lane.className = 'layer-track-lane';
      if (kind === 'voice') window.VoiceEdit?.ensureSnapshot(row());

      tr.clips.forEach((clip, n) => {
        if (clip.start >= totalDur) return;
        const key = `audio:${kind}:${clip.id}`;
        const dur = Math.max(TL.MIN, Math.min(TL.clipDuration(clip, totalDur, tr.media.duration, tr.loop), totalDur - clip.start));
        const bar = document.createElement('div');
        bar.role = 'button';
        bar.tabIndex = 0;
        bar.className = `layer-bar layer-audio is-draggable${kind === 'voice' ? ' layer-voice' : ''}${s.state.selectedTimelineLayer === key ? ' active' : ''}`;
        bar.style.left = `${(clip.start / totalDur) * 100}%`;
        bar.style.width = `${(dur / totalDur) * 100}%`;
        bar.title = 'Arrastra para mover, usa los bordes para recortar';
        bar.innerHTML = '<span class="layer-handle left"></span><span class="layer-bar-text"></span><span class="layer-bar-time"></span><span class="layer-bar-del" title="Eliminar corte">✕</span><span class="layer-handle right"></span>';
        bar.querySelector('.layer-bar-text').textContent = `${n + 1}. ${tr.media.name}`;
        bar.querySelector('.layer-bar-time').textContent = `desde ${mmss(clip.srcIn)}${TL.rateOf(clip) !== 1 ? ` · ${TL.rateOf(clip).toFixed(2)}×` : ''}`;
        const delEl = bar.querySelector('.layer-bar-del');
        delEl.addEventListener('pointerdown', e => e.stopPropagation());
        if (kind === 'voice') delEl.title = 'Borrar este tramo y cerrar el hueco';
        delEl.onclick = e => {
          e.stopPropagation();
          if (kind === 'voice' && window.VoiceEdit) return window.VoiceEdit.rippleDelete(clip.id);
          setClips(kind, tr.clips.filter(c => c !== clip));
          if (s.state.selectedTimelineLayer === key) s.state.selectedTimelineLayer = null;
          s.renderLayersTimeline();
          s.changed();
          s.toast(`Corte de ${kind === 'music' ? 'música' : 'voz'} eliminado`);
        };
        const orig = { ...clip };
        const audioTr = {
          key, start: clip.start, dur, freeMove: true,
          onTimingChange: (start, d, mode) => {
            if (kind === 'voice') window.VoiceEdit?.ensureSnapshot(row());
            Object.assign(clip, TL.applyDrag(orig, mode, start, d));
            if (kind === 'voice') window.VoiceEdit?.remap(row());
          }
        };
        s.setupLayerBarInteraction(bar, lane, audioTr, totalDur);
        s.registerTimelineBar?.(key, { bar, tr: audioTr, applyTiming: audioTr.onTimingChange });
        bar.onclick = () => { s.state.selectedTimelineLayer = key; s.renderLayersTimeline(); };
        lane.append(bar);
      });
      rowEl.append(lbl, lane);
      body.append(rowEl);
    }

    const r = row();
    if (r?.subtitles?.length) {
      ensureSubtitleIds(r);
      const rowEl = document.createElement('div');
      rowEl.className = 'layer-track-row';
      const lbl = document.createElement('div');
      lbl.className = 'layer-track-label';
      const lblTxt = document.createElement('span');
      lblTxt.textContent = '💬 Subtítulos';
      const shiftWrap = document.createElement('span');
      shiftWrap.className = 'tl-sub-shift-wrap';
      const mkShift = (txt, title, delta) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tl-sub-shift-btn';
        b.textContent = txt;
        b.title = title;
        b.onclick = e => { e.stopPropagation(); shiftAllSubtitles(delta); };
        return b;
      };
      shiftWrap.append(
        mkShift('−0.5s', 'Adelantar todos los subtítulos 0.5s', -0.5),
        mkShift('+0.5s', 'Atrasar todos los subtítulos 0.5s', 0.5)
      );
      lbl.append(lblTxt, shiftWrap);

      const lane = document.createElement('div');
      lane.className = 'layer-track-lane';
      lane.title = 'Arrastra un subtítulo para moverlo, usa sus bordes para ajustar tiempo o doble clic en espacio vacío para agregar uno';
      lane.ondblclick = ev => {
        if (ev.target !== lane) return;
        const rect = lane.getBoundingClientRect();
        if (!rect.width) return;
        const tClick = round2(Math.max(0, Math.min(totalDur - 0.4, ((ev.clientX - rect.left) / rect.width) * totalDur)));
        const newCue = {
          id: `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          start: tClick,
          end: round2(Math.min(totalDur, tClick + 1.8)),
          text: 'Nuevo subtítulo'
        };
        r.subtitles.push(newCue);
        r.subtitles.sort((a, b) => a.start - b.start);
        s.state.selectedTimelineLayer = `sub:${newCue.id}`;
        s.renderLayersTimeline();
        s.drawCurrent(tClick + 0.05);
        s.changed();
        s.toast('💬 Subtítulo agregado');
      };

      r.subtitles.forEach(cue => {
        const at = Math.max(0, Number(cue.start) || 0);
        if (at >= totalDur) return;
        const cueDur = Math.max(0.2, Math.min((Number(cue.end) || at + 0.5) - at, totalDur - at));
        const subKey = `sub:${cue.id}`;
        const isMulti = s.state.selectedTimelineLayers?.has?.(subKey);
        const seg = document.createElement('div');
        seg.role = 'button';
        seg.tabIndex = 0;
        seg.className = `layer-bar layer-sub is-draggable${s.state.selectedTimelineLayer === subKey ? ' active' : ''}${isMulti ? ' is-multi-selected' : ''}`;
        seg.style.left = `${(at / totalDur) * 100}%`;
        seg.style.width = `${Math.max(2.5, (cueDur / totalDur) * 100)}%`;
        seg.title = `${cue.text} (${at.toFixed(1)}s–${(at + cueDur).toFixed(1)}s) · Arrastra para mover, bordes para recortar, clic para editar`;

        const hLeft = document.createElement('span');
        hLeft.className = 'layer-handle left';
        hLeft.title = 'Ajustar inicio del subtítulo';
        const txtSpan = document.createElement('span');
        txtSpan.className = 'layer-bar-text';
        txtSpan.textContent = cue.text;
        const delBtn = document.createElement('span');
        delBtn.className = 'layer-bar-del';
        delBtn.textContent = '✕';
        delBtn.title = 'Eliminar este subtítulo';
        delBtn.addEventListener('pointerdown', e => e.stopPropagation());
        delBtn.onclick = e => {
          e.stopPropagation();
          removeSubtitle(subKey);
        };
        const hRight = document.createElement('span');
        hRight.className = 'layer-handle right';
        hRight.title = 'Ajustar final del subtítulo';
        seg.append(hLeft, txtSpan, delBtn, hRight);

        const subTr = {
          key: subKey,
          start: at,
          dur: cueDur,
          freeMove: true,
          onTimingChange: (ns, nd) => {
            cue.start = round2(Math.max(0, ns));
            cue.end = round2(Math.min(totalDur, cue.start + Math.max(0.2, nd)));
          }
        };
        s.setupLayerBarInteraction(seg, lane, subTr, totalDur);
        s.registerTimelineBar?.(subKey, { bar: seg, tr: subTr, applyTiming: subTr.onTimingChange });
        seg.onclick = e => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) {
            if (s.state.selectedTimelineLayers.has(subKey)) s.state.selectedTimelineLayers.delete(subKey);
            else {
              if (!s.state.selectedTimelineLayers.size && s.state.selectedTimelineLayer) s.state.selectedTimelineLayers.add(s.state.selectedTimelineLayer);
              s.state.selectedTimelineLayers.add(subKey);
            }
            s.renderLayersTimeline();
            return;
          }
          s.state.selectedTimelineLayer = subKey;
          s.renderLayersTimeline();
          s.drawCurrent(at + 0.05);
        };
        lane.append(seg);
      });
      rowEl.append(lbl, lane);
      body.append(rowEl);
    }
  }

  function splitSelected() {
    const s = studio();
    const t = s.state.scrubT;
    const total = s.effectiveReelDuration(s.state.current);
    const kind = parseKey(s.state.selectedTimelineLayer)?.kind || (s.state.audio ? 'music' : 'voice');
    const tr = track(kind);
    const next = tr.media && TL.splitAt(tr.clips, t, total, tr.media.duration, tr.loop);
    if (!next) return s.toast('Poné el cabezal en medio del audio que querés cortar');
    if (kind === 'voice') window.VoiceEdit?.ensureSnapshot(row());
    setClips(kind, next);
    if (kind === 'voice') window.VoiceEdit?.remap(row());
    s.state.selectedTimelineLayer = `audio:${kind}:${next.find(c => Math.abs(c.start - t) < 0.02)?.id}`;
    s.renderLayersTimeline();
    s.changed();
    s.toast(`✂ ${LABELS[kind]} cortada en ${t.toFixed(1)} s`);
  }

  function removeSelected() {
    const s = studio();
    const found = parseKey(s.state.selectedTimelineLayer);
    if (!found) return;
    if (found.kind === 'voice' && window.VoiceEdit) return window.VoiceEdit.rippleDelete(found.clip.id);
    setClips(found.kind, found.tr.clips.filter(c => c !== found.clip));
    s.state.selectedTimelineLayer = null;
    s.renderLayersTimeline();
    s.changed();
  }

  /** Cambia inicio, duración o punto de partida del corte seleccionado desde el inspector. */
  function editSelected(field, value) {
    const found = parseKey(studio().state.selectedTimelineLayer);
    if (!found) return false;
    if (found.kind === 'voice') window.VoiceEdit?.ensureSnapshot(row());
    found.clip[field] = Math.max(0, Number(value) || 0);
    if (found.kind === 'voice') window.VoiceEdit?.remap(row());
    studio().renderLayersTimeline();
    studio().changed();
    return true;
  }

  /* ---------- Panel ---------- */

  function refreshPanel() {
    const { state } = studio();
    const r = row();
    $('audioName').textContent = state.audio?.name || 'Sin música';
    $('voiceName').textContent = r?.voice ? `${r.voice.name} · ${r.voice.duration.toFixed(1)} s` : 'Sin voz';
    $('srtName').textContent = r?.subtitles?.length ? `${r.subtitles.length} líneas` : 'Sin subtítulos';
    $('clearVoice').disabled = !r?.voice;
    $('downloadSrt').disabled = $('clearSrt').disabled = !r?.subtitles?.length;
    window.VoiceEdit?.refreshPanel();

    const start = $('musicStart');
    start.disabled = !state.audio;
    start.max = String(Math.max(0, Math.floor((state.audio?.duration || 0) - 1)));
    start.value = String(state.musicClips[0]?.srcIn || 0);
    $('musicStartVal').textContent = mmss(Number(start.value));

    const mix = { mixVideo: state.mix.video, audioVolume: state.audioVolume, mixVoice: state.mix.voice, mixSfx: Number($('sfxVolume').value) };
    for (const [id, v] of Object.entries(mix)) {
      $(id).value = String(v);
      $(`${id}Val`).textContent = `${Math.round(v * 100)}%`;
    }
  }

  function bind() {
    const s = studio();
    const onFile = (id, fn) => $(id).addEventListener('change', e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) fn(f);
    });
    onFile('audioFile', f => {
      $('musicLibrary').value = '';
      setMusic({ name: f.name, url: URL.createObjectURL(f) }).then(() => s.toast('🎵 Música cargada'));
    });
    const ytInput = $('ytMusicUrl');
    const ytBtn = $('ytMusicLoadBtn');
    if (ytInput && ytBtn) {
      let ytBusy = false;
      const loadYoutubeMusic = async () => {
        if (ytBusy) return;
        const rawUrl = ytInput.value.trim();
        if (!rawUrl) {
          s.toast('Pegá un link de YouTube');
          ytInput.focus();
          return;
        }
        const prevText = ytBtn.textContent;
        ytBusy = true;
        ytBtn.disabled = true;
        ytInput.disabled = true;
        ytBtn.textContent = '⏳…';
        $('audioName').textContent = 'Descargando de YouTube…';
        try {
          const init = {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ url: rawUrl }),
            signal: AbortSignal.timeout(4 * 60_000)
          };
          const res = window.__reelsLocalApiFetch
            ? (await window.__reelsLocalApiFetch('/api/agency/admin/fabrica/youtube-audio', init)).res
            : await fetch('/api/agency/admin/fabrica/youtube-audio', init);
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.error || `Error ${res.status}`);
          }
          const blob = await res.blob();
          if (!blob.size) throw new Error('El audio descargado está vacío.');
          const rawTitle = res.headers.get('X-Audio-Title') || '';
          let title = 'Música de YouTube';
          if (rawTitle) {
            try { title = decodeURIComponent(rawTitle) || title; } catch { title = rawTitle; }
          }
          const headerDur = Number(res.headers.get('X-Audio-Duration')) || 0;
          const objectUrl = URL.createObjectURL(blob);
          $('musicLibrary').value = '';
          await setMusic({ name: `YT · ${title}`, url: objectUrl, source: 'youtube', sourceUrl: rawUrl });
          if (s.state.audio && !s.state.audio.duration && headerDur) {
            s.state.audio.duration = headerDur;
            refreshPanel();
          }
          s.changed();
          ytInput.value = '';
          s.toast(`🎵 Música de YouTube cargada: ${title}`);
        } catch (err) {
          refreshPanel();
          s.toast(err.name === 'TimeoutError'
            ? 'YouTube tardó demasiado en responder.'
            : (err.message || 'No se pudo cargar el audio de YouTube'));
        } finally {
          ytBusy = false;
          ytBtn.disabled = false;
          ytInput.disabled = false;
          ytBtn.textContent = prevText;
        }
      };
      ytBtn.addEventListener('click', loadYoutubeMusic);
      ytInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          loadYoutubeMusic();
        }
      });
    }
    onFile('voiceFile', setVoice);
    onFile('srtFile', loadSrt);
    $('clearAudio').onclick = () => { $('musicLibrary').value = ''; setMusic(null); };
    $('clearVoice').onclick = clearVoice;
    $('clearSrt').onclick = () => { delete row()?.subtitles; delete row()?.voiceCutCues; s.refreshTimeline(); s.changed(); };
    $('downloadSrt').onclick = () => s.download(new Blob([SRT.stringify(row().subtitles)], { type: 'application/x-subrip' }), `subtitulos-reel-${s.state.current + 1}.srt`);

    $('musicStart').addEventListener('input', () => {
      const first = s.state.musicClips[0];
      if (!first) return;
      first.srcIn = Number($('musicStart').value) || 0;
      $('musicStartVal').textContent = mmss(first.srcIn);
      s.renderLayersTimeline();
    });
    const volume = (id, apply) => $(id).addEventListener('input', () => {
      apply(Number($(id).value));
      $(`${id}Val`).textContent = `${Math.round(Number($(id).value) * 100)}%`;
      s.renderLayersTimeline();
      s.drawCurrent(s.state.scrubT);
      s.changed();
    });
    volume('mixVideo', v => { s.state.mix.video = v; });
    volume('audioVolume', v => { s.state.audioVolume = v; });
    volume('mixVoice', v => { s.state.mix.voice = v; });
    volume('mixSfx', v => {
      $('sfxVolume').value = String(v);
      $('sfxVolume').dispatchEvent(new Event('input'));
    });
  }

  bind();
  document.querySelectorAll('[data-subtitles-toggle]').forEach(el => {
    el.checked = subsOn;
    el.addEventListener('change', () => setSubtitlesOn(el.checked));
  });
  window.StudioAudio = Object.freeze({ sync, prepare, stop, hasAudio, voiceEnd, cueAt, cueDetailAt, subtitlesOn, setSubtitlesOn, setMusic, setVoice, setGeneratedVoiceAndSubtitles, renderRows, parseKey, splitSelected, removeSelected, editSelected, findSubtitle, removeSubtitle, shiftAllSubtitles, refreshPanel });
  refreshPanel();
})();
