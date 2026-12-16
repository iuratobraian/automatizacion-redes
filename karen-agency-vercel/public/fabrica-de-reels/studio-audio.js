/* Audio del reel: música (con punto de inicio y cortes), voz en off aparte, subtítulos SRT
 * y mezclador de volúmenes. La música es común al lote; la voz y los subtítulos son de cada reel. */
(() => {
  'use strict';

  const studio = () => window.ReelStudio;
  const TL = window.ReelAudioTimeline;
  const SRT = window.ReelSubtitles;
  const $ = id => document.getElementById(id);
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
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
    const videoGain = s.state.mix.video * (clip?.volume ?? 1);
    graph.videoExportGain.gain.value = videoGain;
    graph.videoMonitorGain.gain.value = s.state.playing && !exporting ? videoGain : 0;

    const r = row();
    const voiceTr = track('voice');
    const voiceDur = voiceTr.media?.duration || voiceTr.el.duration || 0;
    const voiceHit = live && voiceTr.media ? TL.playingAt(voiceTr.clips, t, total, voiceDur, false) : null;
    const isSpeechActive = Boolean(voiceHit) || r?.directorPlan?.style === 'charla';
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

  /** Texto del subtítulo en el segundo t. Con voz en off, sigue sus cortes y movimientos. */
  function cueAt(t) {
    const r = row();
    if (!r?.subtitles?.length) return '';
    if (!r.voice) return SRT.textAt(r.subtitles, t);
    const hit = TL.playingAt(r.voiceClips, t, studio().effectiveReelDuration(studio().state.current), r.voice.duration, false);
    return hit ? SRT.textAt(r.subtitles, hit.src) : '';
  }

  /** Detalle del subtítulo activo (para animaciones de entrada/salida y resaltado selectivo). */
  function cueDetailAt(t) {
    const r = row();
    if (!r?.subtitles?.length) return null;
    const localT = r.voice
      ? TL.playingAt(r.voiceClips, t, studio().effectiveReelDuration(studio().state.current), r.voice.duration, false)?.src
      : t;
    if (localT === undefined || localT === null) return null;
    if (typeof SRT.cueDetailAt === 'function') return SRT.cueDetailAt(r.subtitles, localT);
    const text = SRT.textAt(r.subtitles, localT);
    return text ? { text, enterP: 1, exitP: 1 } : null;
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
    if (Array.isArray(wordTimings) && wordTimings.length >= 2 && typeof SRT.fromWordTimings === 'function') {
      r.voiceWordTimings = wordTimings;
      r.subtitles = SRT.fromWordTimings(wordTimings, 4);
    } else {
      let silences = [];
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC && typeof SRT.detectSilences === 'function') {
          const ac = new AC();
          const buf = await ac.decodeAudioData(await file.arrayBuffer());
          silences = SRT.detectSilences(buf.getChannelData(0), buf.sampleRate);
          ac.close?.().catch?.(() => {});
        }
      } catch {}
      if (scriptText && typeof SRT.fromScript === 'function') {
        r.subtitles = SRT.fromScript(scriptText, duration, silences, 4);
      }
    }
    s.refreshTimeline();
    s.changed();
    return true;
  }

  /* ---------- Cargar / quitar ---------- */

  const probeDuration = url => new Promise(resolve => {
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => resolve(Number.isFinite(probe.duration) ? probe.duration : 0);
    probe.onerror = () => resolve(0);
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

  async function setVoice(file, index = null) {
    const s = studio();
    const r = index === null ? row() : s.state.rows[index];
    if (!r) return s.toast('Crea o selecciona un reel antes de subir la voz en off');
    const url = URL.createObjectURL(file);
    const duration = await probeDuration(url);
    if (!duration) { URL.revokeObjectURL(url); return s.toast('No pude leer ese audio'); }
    r.voice = { name: file.name, url, duration };
    r.voiceClips = [TL.newClip()];
    s.refreshTimeline();
    s.changed();
    const total = s.effectiveReelDuration(index === null ? s.state.current : index);
    s.toast(duration > total + 0.2
      ? `La voz dura ${duration.toFixed(1)} s y el reel ${total.toFixed(1)} s: sumá clips para que entre completa`
      : '🎙 Voz en off cargada');
  }

  function clearVoice() {
    const r = row();
    if (!r?.voice) return;
    voiceEl.pause();
    delete r.voice;
    delete r.voiceClips;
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
    s.refreshTimeline();
    s.changed();
    s.toast(`💬 ${cues.length} subtítulos cargados`);
  }

  /* ---------- Línea de tiempo e inspector ---------- */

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
        bar.innerHTML = '<span class="layer-handle left"></span><span class="layer-bar-text"></span><span class="layer-bar-time"></span><span class="layer-handle right"></span>';
        bar.querySelector('.layer-bar-text').textContent = `${n + 1}. ${tr.media.name}`;
        bar.querySelector('.layer-bar-time').textContent = `desde ${mmss(clip.srcIn)}`;
        const orig = { ...clip };
        s.setupLayerBarInteraction(bar, lane, {
          key, start: clip.start, dur, freeMove: true,
          onTimingChange: (start, d, mode) => Object.assign(clip, TL.applyDrag(orig, mode, start, d))
        }, totalDur);
        bar.onclick = () => { s.state.selectedTimelineLayer = key; s.renderLayersTimeline(); };
        lane.append(bar);
      });
      rowEl.append(lbl, lane);
      body.append(rowEl);
    }

    const r = row();
    if (r?.subtitles?.length) {
      const rowEl = document.createElement('div');
      rowEl.className = 'layer-track-row';
      rowEl.innerHTML = '<div class="layer-track-label">💬 Subtítulos</div><div class="layer-track-lane"></div>';
      const lane = rowEl.lastElementChild;
      r.subtitles.forEach(cue => {
        let at = cue.start;
        if (r.voice) {
          const clip = r.voiceClips.find(c => cue.start >= c.srcIn && cue.start < c.srcIn + TL.clipDuration(c, totalDur, r.voice.duration, false));
          if (!clip) return;
          at = clip.start + (cue.start - clip.srcIn);
        }
        if (at >= totalDur) return;
        const seg = document.createElement('button');
        seg.type = 'button';
        seg.className = 'layer-bar layer-sub';
        seg.style.left = `${(at / totalDur) * 100}%`;
        seg.style.width = `${(Math.min(cue.end - cue.start, totalDur - at) / totalDur) * 100}%`;
        seg.title = cue.text;
        seg.textContent = cue.text;
        seg.onclick = () => s.drawCurrent(at + 0.05);
        lane.append(seg);
      });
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
    setClips(kind, next);
    s.state.selectedTimelineLayer = `audio:${kind}:${next.find(c => Math.abs(c.start - t) < 0.02)?.id}`;
    s.renderLayersTimeline();
    s.changed();
    s.toast(`✂ ${LABELS[kind]} cortada en ${t.toFixed(1)} s`);
  }

  function removeSelected() {
    const s = studio();
    const found = parseKey(s.state.selectedTimelineLayer);
    if (!found) return;
    setClips(found.kind, found.tr.clips.filter(c => c !== found.clip));
    s.state.selectedTimelineLayer = null;
    s.renderLayersTimeline();
    s.changed();
  }

  /** Cambia inicio, duración o punto de partida del corte seleccionado desde el inspector. */
  function editSelected(field, value) {
    const found = parseKey(studio().state.selectedTimelineLayer);
    if (!found) return false;
    found.clip[field] = Math.max(0, Number(value) || 0);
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
    onFile('voiceFile', setVoice);
    onFile('srtFile', loadSrt);
    $('clearAudio').onclick = () => { $('musicLibrary').value = ''; setMusic(null); };
    $('clearVoice').onclick = clearVoice;
    $('clearSrt').onclick = () => { delete row()?.subtitles; s.refreshTimeline(); s.changed(); };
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
  window.StudioAudio = Object.freeze({ sync, prepare, stop, hasAudio, voiceEnd, cueAt, cueDetailAt, setMusic, setVoice, setGeneratedVoiceAndSubtitles, renderRows, parseKey, splitSelected, removeSelected, editSelected, refreshPanel });
  refreshPanel();
})();
