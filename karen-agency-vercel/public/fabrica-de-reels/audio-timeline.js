/* Cálculos de las pistas de audio (música y voz en off) con cortes, como los clips de video.
 * Cada corte: { id, start (segundo del reel), srcIn (segundo del audio), dur (segundos del reel, null = hasta el final),
 *   rate (velocidad opcional, 1 = normal) }. Con rate el corte consume dur × rate segundos del audio.
 * Funciona en el navegador (window.ReelAudioTimeline) y en Node para las pruebas. */
(root => {
  'use strict';

  const MIN = 0.3;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const round = n => Math.round(n * 100) / 100;
  const uid = () => `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const RATE_MIN = 0.5;
  const RATE_MAX = 2;

  const newClip = (extra = {}) => ({ id: uid(), start: 0, srcIn: 0, dur: null, ...extra });

  /** Velocidad del corte (1 si no tiene). */
  const rateOf = clip => clamp(Number(clip?.rate) || 1, RATE_MIN, RATE_MAX);

  /** Duración efectiva de un corte en el reel. La música (loop) llena el reel; la voz termina con su audio. */
  function clipDuration(clip, total, mediaDur, loop) {
    if (Number(clip.dur) > 0) return Number(clip.dur);
    const left = Math.max(0, total - clip.start);
    return loop || !(mediaDur > 0) ? left : Math.max(0, (mediaDur - clip.srcIn) / rateOf(clip));
  }

  /** Corte que suena en el segundo t, con la posición dentro del audio; null si hay silencio. */
  function playingAt(clips, t, total, mediaDur, loop) {
    for (const clip of clips || []) {
      const dur = clipDuration(clip, total, mediaDur, loop);
      if (t < clip.start || t >= clip.start + dur) continue;
      let src = clip.srcIn + (t - clip.start) * rateOf(clip);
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
    const right = newClip({ start: round(t), srcIn: round(c.srcIn + head * rateOf(c)), dur: round(dur - head) });
    if (c.rate) right.rate = c.rate;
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
      next.srcIn = round(Math.max(0, orig.srcIn + (next.start - orig.start) * rateOf(orig)));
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

  /* ---------- Edición de la voz: velocidad, borrado con ripple, quitar silencios y remapeo ---------- */

  const byStart = clips => [...(clips || [])].sort((a, b) => a.start - b.start);
  /** Tramo del audio [a, b) que usa un corte. */
  const srcSpan = (c, mediaDur) => {
    const a = Number(c.srcIn) || 0;
    return [a, a + clipDuration(c, 0, mediaDur, false) * rateOf(c)];
  };

  /** Corre `delta` segundos los cortes que empiezan después de `after` (cierra o abre huecos), aunque se solapen. */
  function shiftFrom(clips, after, delta, skipId = null) {
    return clips.map(c => (c.id !== skipId && c.start > after + 0.001 ? { ...c, start: round(Math.max(0, c.start + delta)) } : c));
  }

  /** Cambia la velocidad de un corte (o de todos si id es null) sin cambiar qué parte del audio suena, y corre lo que sigue. */
  function setRate(clips, id, rate, mediaDur) {
    const r = clamp(Number(rate) || 1, RATE_MIN, RATE_MAX);
    let out = byStart(clips);
    for (const c of byStart(clips)) {
      if (id && c.id !== id) continue;
      const cur = out.find(x => x.id === c.id);
      const oldDur = clipDuration(cur, 0, mediaDur, false);
      const span = oldDur * rateOf(cur);
      const next = { ...cur, rate: r };
      if (Math.abs(r - 1) < 0.001) delete next.rate;
      if (Number(cur.dur) > 0) next.dur = round(span / r);
      const newDur = clipDuration(next, 0, mediaDur, false);
      out = shiftFrom(out.map(x => (x.id === c.id ? next : x)), cur.start, newDur - oldDur, c.id);
    }
    return out;
  }

  /** Borra un corte y cierra el hueco: lo que venía después se corre hacia atrás. */
  function rippleDelete(clips, id, mediaDur) {
    const gone = (clips || []).find(c => c.id === id);
    if (!gone) return clips || [];
    const rest = (clips || []).filter(c => c.id !== id);
    // Lo que sigue arranca donde arrancaba el tramo borrado (queda solo la pausa que había antes)
    const next = rest.filter(c => c.start > gone.start + 0.001).reduce((m, c) => Math.min(m, c.start), Infinity);
    return Number.isFinite(next) ? shiftFrom(rest, gone.start, gone.start - next) : rest;
  }

  /**
   * Arma cortes nuevos sin los silencios largos (silences en segundos del audio) y los pega uno tras otro
   * dejando una pausa corta `gap`. Respeta la velocidad de cada corte y lo que ya estaba recortado.
   */
  function removeSilences(clips, silences, mediaDur, { gap = 0.2, minSilence = 0.35, pad = 0.06 } = {}) {
    const cuts = (silences || [])
      .filter(s => s.end - s.start >= Math.max(minSilence, 2 * pad + 0.02))
      .map(s => [s.start + pad, s.end - pad]);
    const sorted = byStart(clips);
    if (!sorted.length) return [];
    const out = [];
    let cursor = sorted[0].start;
    let prev = null;
    for (const c of sorted) {
      const rate = rateOf(c);
      const [a, b] = srcSpan(c, mediaDur);
      let segs = [[a, b]];
      for (const [s0, s1] of cuts) {
        segs = segs.flatMap(([x, y]) => (s1 <= x || s0 >= y ? [[x, y]] : [[x, s0], [s1, y]].filter(([p, q]) => q - p > 0.001)));
      }
      segs = segs.filter(([x, y]) => y - x >= 0.12);
      segs.forEach(([x, y], k) => {
        if (prev) {
          // Pausa corta donde se quitó silencio; si los cortes originales estaban más juntos, se respeta eso
          const trimmed = k > 0 || x > a + 0.001 || prev.trimmedTail;
          cursor += trimmed ? gap : Math.min(gap, Math.max(0, c.start - prev.reelEnd));
        }
        const dur = round((y - x) / rate);
        const clip = newClip({ start: round(cursor), srcIn: round(x), dur });
        if (c.rate) clip.rate = c.rate;
        out.push(clip);
        cursor += dur;
        prev = { reelEnd: c.start + clipDuration(c, 0, mediaDur, false), trimmedTail: y < b - 0.001 };
      });
    }
    return out;
  }

  /** Segundo del audio que suena en el segundo t del reel (null si ahí no suena la voz). */
  function reelToSrc(clips, t, mediaDur) {
    const hit = playingAt(clips, t, Infinity, mediaDur, false);
    if (hit) return hit.src;
    // Justo en el final de un corte también vale
    for (const c of clips || []) {
      const d = clipDuration(c, 0, mediaDur, false);
      if (Math.abs(t - (c.start + d)) < 0.011) return c.srcIn + d * rateOf(c);
    }
    return null;
  }

  /**
   * Lleva el tramo [a, b] del audio al reloj del reel con los cortes actuales; null si quedó todo afuera.
   * Si el tramo quedó repartido en cortes seguidos (pausa corta entre medio) se une; si quedó en lugares
   * lejanos del reel se usa la parte con más audio, para no mostrar el texto sobre un hueco largo.
   */
  function srcRangeToReel(clips, a, b, mediaDur, joinGap = 0.6) {
    const pieces = [];
    for (const c of clips || []) {
      const [cs, ce] = srcSpan(c, mediaDur);
      const ia = Math.max(a, cs);
      const ib = Math.min(b, ce);
      if (ib < ia || (ib === ia && a !== b)) continue;
      const rate = rateOf(c);
      pieces.push({ start: c.start + (ia - cs) / rate, end: c.start + (ib - cs) / rate, src: ib - ia });
    }
    if (!pieces.length) return null;
    pieces.sort((x, y) => x.start - y.start);
    const groups = [{ ...pieces[0] }];
    for (const p of pieces.slice(1)) {
      const g = groups[groups.length - 1];
      if (p.start - g.end <= joinGap) { g.end = Math.max(g.end, p.end); g.src += p.src; } else groups.push({ ...p });
    }
    const best = groups.reduce((m, g) => (g.src > m.src ? g : m));
    return { start: round(best.start), end: round(best.end) };
  }

  const api = Object.freeze({
    MIN, RATE_MIN, RATE_MAX, newClip, rateOf, clipDuration, playingAt, splitAt, applyDrag, endOf, gainFor,
    setRate, rippleDelete, removeSilences, reelToSrc, srcRangeToReel
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReelAudioTimeline = api;
})(typeof window !== 'undefined' ? window : globalThis);
