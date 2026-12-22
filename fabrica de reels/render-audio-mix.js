/* Mezcla offline de la pista de audio del editor (voz en off con sus cortes + música) para motores que
 * renderizan solo imagen, como HyperFrames. Respeta cortes, velocidad, volúmenes y baja la música
 * mientras habla la voz (ducking). Sale un WAV mono listo para pegar al MP4 con ffmpeg.
 * window.ReelAudioMix.renderWav({...}) → { blob, peak, duration } o null si no hay nada que mezclar. */
(root => {
  'use strict';

  const SR = 32000;
  const DUCK = 0.35;          // la música baja al 35 % bajo la voz
  const DUCK_RAMP = 0.18;     // segundos de rampa al bajar/subir
  const EDGE_FADE = 0.35;     // entrada/salida suave de la música

  async function decode(ctx, url) {
    const buf = await (await fetch(url)).arrayBuffer();
    return ctx.decodeAudioData(buf);
  }

  /** Tramos del reel [start, end) en los que suena la voz, para el ducking. */
  function voiceSpans(clips, total, mediaDur, TL) {
    return (clips || [])
      .map(c => [Number(c.start) || 0, (Number(c.start) || 0) + TL.clipDuration(c, total, mediaDur, false)])
      .filter(([a, b]) => b > a && a < total)
      .sort((x, y) => x[0] - y[0])
      // Pausas cortas entre frases no suben la música: se unen los tramos separados por menos de 0,5 s
      .reduce((acc, s) => {
        const last = acc[acc.length - 1];
        if (last && s[0] - last[1] < 2 * DUCK_RAMP + 0.14) last[1] = Math.max(last[1], s[1]);
        else acc.push([...s]);
        return acc;
      }, []);
  }

  async function renderWav({ total, voice, voiceClips, voiceVolume = 1, music, musicClips, musicVolume = 0.6, musicFade = false } = {}) {
    const TL = root.ReelAudioTimeline;
    const Offline = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    const encode = root.ReelMusic?._encodeWav;
    if (!TL || !Offline || !encode) throw new Error('Falta el motor de audio del navegador (usá Chrome o Edge).');
    const dur = Math.max(0.5, Number(total) || 0);
    if (!voice?.url && !music?.url) return null;

    const ctx = new Offline(1, Math.ceil(SR * dur), SR);
    const master = ctx.createGain();
    master.connect(ctx.destination);
    let spans = [];

    if (voice?.url) {
      const buf = await decode(ctx, voice.url);
      const md = Number(voice.duration) || buf.duration;
      const clips = voiceClips?.length ? voiceClips : [TL.newClip()];
      const g = ctx.createGain();
      g.gain.value = Math.max(0, Number(voiceVolume) || 0);
      g.connect(master);
      for (const c of clips) {
        const start = Number(c.start) || 0;
        const len = Math.min(TL.clipDuration(c, dur, md, false), dur - start);
        if (!(len > 0.01)) continue;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = Math.max(0.5, Math.min(2, Number(c.rate) || 1));
        src.connect(g);
        src.start(start, Math.max(0, Number(c.srcIn) || 0), len * src.playbackRate.value);
      }
      spans = voiceSpans(clips, dur, md, TL);
    }

    if (music?.url) {
      const buf = await decode(ctx, music.url);
      const md = Number(music.duration) || buf.duration;
      const vol = Math.max(0, Number(musicVolume) || 0);
      const g = ctx.createGain();
      g.connect(master);
      // Envolvente: entrada suave, ducking bajo la voz y salida suave (o fade largo si el usuario lo pidió)
      const level = t => (spans.some(([a, b]) => t >= a && t < b) ? vol * DUCK : vol);
      g.gain.setValueAtTime(0, 0);
      g.gain.linearRampToValueAtTime(level(0), Math.min(EDGE_FADE, dur / 4));
      for (const [a, b] of spans) {
        if (a > EDGE_FADE) {
          g.gain.setValueAtTime(vol, Math.max(EDGE_FADE, a - DUCK_RAMP));
          g.gain.linearRampToValueAtTime(vol * DUCK, a);
        }
        if (b < dur - EDGE_FADE) {
          g.gain.setValueAtTime(vol * DUCK, b);
          g.gain.linearRampToValueAtTime(level(b + DUCK_RAMP + 0.01), b + DUCK_RAMP);
        }
      }
      const out = musicFade ? Math.min(1.5, dur / 3) : EDGE_FADE;
      // El fade final manda sobre cualquier rampa de ducking que caiga después de su inicio
      g.gain.cancelScheduledValues(dur - out);
      g.gain.setValueAtTime(level(dur - out), dur - out);
      g.gain.linearRampToValueAtTime(0, dur);
      for (const c of musicClips?.length ? musicClips : [TL.newClip()]) {
        const start = Number(c.start) || 0;
        const len = Math.min(TL.clipDuration(c, dur, md, true), dur - start);
        if (!(len > 0.01)) continue;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(g);
        src.start(start, (Number(c.srcIn) || 0) % (md || 1), len);
      }
    }

    const rendered = await ctx.startRendering();
    // Anti-clipping: si algún pico supera -0,2 dBFS, se baja todo lo justo
    const data = rendered.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < data.length; i++) { const v = Math.abs(data[i]); if (v > peak) peak = v; }
    if (peak > 0.977) { const k = 0.977 / peak; for (let i = 0; i < data.length; i++) data[i] *= k; }
    return { blob: encode(rendered), peak: Math.min(peak, 0.977), rawPeak: peak, duration: dur };
  }

  async function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
  }

  root.ReelAudioMix = Object.freeze({ renderWav, blobToDataUrl, voiceSpans });
})(typeof window !== 'undefined' ? window : globalThis);
