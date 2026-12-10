/* Cálculos de las pistas de audio (música y voz en off) con cortes, como los clips de video.
 * Cada corte: { id, start (segundo del reel), srcIn (segundo del audio), dur (null = hasta el final) }.
 * Funciona en el navegador (window.ReelAudioTimeline) y en Node para las pruebas. */
(root => {
  'use strict';

  const MIN = 0.3;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const round = n => Math.round(n * 100) / 100;
  const uid = () => `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const newClip = (extra = {}) => ({ id: uid(), start: 0, srcIn: 0, dur: null, ...extra });

  /** Duración efectiva de un corte. La música (loop) llena el reel; la voz termina con su audio. */
  function clipDuration(clip, total, mediaDur, loop) {
    if (Number(clip.dur) > 0) return Number(clip.dur);
    const left = Math.max(0, total - clip.start);
    return loop || !(mediaDur > 0) ? left : Math.max(0, mediaDur - clip.srcIn);
  }

  /** Corte que suena en el segundo t, con la posición dentro del audio; null si hay silencio. */
  function playingAt(clips, t, total, mediaDur, loop) {
    for (const clip of clips || []) {
      const dur = clipDuration(clip, total, mediaDur, loop);
      if (t < clip.start || t >= clip.start + dur) continue;
      let src = clip.srcIn + (t - clip.start);
      if (mediaDur > 0 && src >= mediaDur) {
        if (!loop) continue;
        src %= mediaDur;
      }
      return { clip, src, remaining: clip.start + dur - t };
    }
    return null;
  }

  /** Divide en dos el corte que está bajo el segundo t. Devuelve la lista nueva o null. */
  function splitAt(clips, t, total, mediaDur, loop) {
    const i = (clips || []).findIndex(c => t >= c.start + MIN && t <= c.start + clipDuration(c, total, mediaDur, loop) - MIN);
    if (i < 0) return null;
    const c = clips[i];
    const dur = clipDuration(c, total, mediaDur, loop);
    const head = round(t - c.start);
    const left = { ...c, dur: head };
    const right = newClip({ start: round(t), srcIn: round(c.srcIn + head), dur: round(dur - head) });
    return [...clips.slice(0, i), left, right, ...clips.slice(i + 1)];
  }

  /**
   * Aplica un arrastre de la línea de tiempo sobre el corte original.
   * mode: 'move' (mover), 'left' (recortar el principio), 'right' (recortar el final).
   */
  function applyDrag(orig, mode, start, dur) {
    const next = { ...orig, start: round(Math.max(0, start)) };
    if (mode === 'right') next.dur = round(Math.max(MIN, dur));
    if (mode === 'left') {
      next.srcIn = round(Math.max(0, orig.srcIn + (next.start - orig.start)));
      next.dur = round(Math.max(MIN, dur));
    }
    return next;
  }

  /** Último segundo en el que suena algo (solo para pistas sin loop, como la voz). */
  function endOf(clips, mediaDur) {
    return (clips || []).reduce((max, c) => Math.max(max, c.start + clipDuration(c, 0, mediaDur, false)), 0);
  }

  function gainFor(hit, volume, fadeOut) {
    if (!hit) return 0;
    const fade = fadeOut ? clamp(hit.remaining / 0.8, 0, 1) : 1;
    return Math.max(0, Number(volume) || 0) * fade;
  }

  const api = Object.freeze({ MIN, newClip, clipDuration, playingAt, splitAt, applyDrag, endOf, gainFor });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReelAudioTimeline = api;
})(typeof window !== 'undefined' ? window : globalThis);
