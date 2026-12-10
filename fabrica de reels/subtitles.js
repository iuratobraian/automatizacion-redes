/* Subtítulos SRT: leer, escribir, generar a partir del guion de la voz y dibujar en el lienzo.
 * Funciona en el navegador (window.ReelSubtitles) y en Node (module.exports) para las pruebas. */
(root => {
  'use strict';

  const round = n => Math.round(n * 1000) / 1000;

  function parseTime(str) {
    const m = /(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[,.](\d{1,3}))?/.exec(String(str || '').trim());
    if (!m) return null;
    const ms = Number(String(m[4] || '0').padEnd(3, '0'));
    return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + ms / 1000;
  }

  /** Acepta SRT y también VTT. Devuelve [{start, end, text}] ordenados. */
  function parse(source) {
    const blocks = String(source || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
    const cues = [];
    blocks.forEach(block => {
      const lines = block.split('\n');
      const at = lines.findIndex(l => l.includes('-->'));
      if (at < 0) return;
      const [a, b] = lines[at].split('-->');
      const start = parseTime(a);
      const end = parseTime(b);
      const text = lines.slice(at + 1).join(' ').replace(/<[^>]*>|\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
      if (start === null || end === null || end <= start || !text) return;
      cues.push({ start, end, text });
    });
    return cues.sort((x, y) => x.start - y.start);
  }

  function formatTime(sec) {
    const total = Math.max(0, Math.round(sec * 1000));
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    return `${pad(Math.floor(total / 3600000))}:${pad(Math.floor(total / 60000) % 60)}:${pad(Math.floor(total / 1000) % 60)},${pad(total % 1000, 3)}`;
  }

  function stringify(cues) {
    return (cues || []).map((c, i) => `${i + 1}\n${formatTime(c.start)} --> ${formatTime(c.end)}\n${c.text}\n`).join('\n');
  }

  /* Mismo método que VoxStudio (src/components/AudioPlayer.tsx): frases de hasta 4 palabras
   * o hasta el punto, y tiempo según el largo de cada palabra más un extra por puntuación. */
  const wordWeight = word => Math.max(2, word.length) + (/[.,?!;:¡¿]/.test(word) ? 3 : 0);

  function splitScript(text, maxWords = 4) {
    const words = String(text || '').replace(/<[^>]+>/g, '').replace(/\|[^|]+\|/g, '').split(/\s+/).filter(Boolean);
    const out = [];
    let chunk = [];
    words.forEach(word => {
      chunk.push(word);
      if (chunk.length >= maxWords || /[.?!]/.test(word)) {
        out.push(chunk.join(' '));
        chunk = [];
      }
    });
    if (chunk.length) out.push(chunk.join(' '));
    return out;
  }

  /** Pausas del audio: tramos de al menos minLen segundos por debajo del umbral. */
  function detectSilences(samples, sampleRate, { minLen = 0.18, ratio = 0.07 } = {}) {
    const win = Math.max(1, Math.floor(sampleRate * 0.02));
    const levels = [];
    let peak = 0;
    for (let i = 0; i < samples.length; i += win) {
      let sum = 0;
      const end = Math.min(samples.length, i + win);
      for (let k = i; k < end; k++) sum += samples[k] * samples[k];
      const rms = Math.sqrt(sum / Math.max(1, end - i));
      levels.push(rms);
      if (rms > peak) peak = rms;
    }
    const limit = peak * ratio;
    const silences = [];
    let from = -1;
    for (let i = 0; i <= levels.length; i++) {
      const quiet = i < levels.length && levels[i] <= limit;
      if (quiet && from < 0) from = i;
      if (!quiet && from >= 0) {
        const start = (from * win) / sampleRate;
        const end = Math.min(samples.length, i * win) / sampleRate;
        if (end - start >= minLen) silences.push({ start: round(start), end: round(end) });
        from = -1;
      }
    }
    return silences;
  }

  /**
   * Reparte el guion a lo largo de la voz (como VoxStudio) y además ajusta cada corte a la
   * pausa real más cercana del audio, si hay una a menos de 0,7 s.
   */
  function fromScript(text, duration, silences = [], maxWords = 4) {
    const parts = splitScript(text, maxWords);
    const total = Number(duration) || 0;
    if (!parts.length || total <= 0) return [];
    const lead = silences.find(s => s.start <= 0.02);
    const tail = silences.find(s => s.end >= total - 0.05);
    const from = lead ? lead.end : 0;
    const to = tail && tail.start > from ? tail.start : total;
    const inner = silences.filter(s => s.start > from && s.end < to);
    const weight = part => part.split(' ').reduce((n, w) => n + wordWeight(w), 0);
    const totalWeight = parts.reduce((n, p) => n + weight(p), 0);

    const cues = [];
    let start = from;
    let done = 0;
    const used = new Set();
    parts.forEach((part, i) => {
      done += weight(part);
      let end = from + (to - from) * (done / totalWeight);
      let next = end;
      if (i < parts.length - 1) {
        let best = -1;
        inner.forEach((s, k) => {
          const mid = (s.start + s.end) / 2;
          if (used.has(k) || mid <= start + 0.3) return;
          const dist = Math.abs(mid - end);
          if (dist < 0.7 && (best < 0 || dist < Math.abs((inner[best].start + inner[best].end) / 2 - end))) best = k;
        });
        if (best >= 0) {
          used.add(best);
          end = inner[best].start;
          next = inner[best].end;
        } else {
          next = end;
        }
      } else {
        end = to;
      }
      cues.push({ start: round(start), end: round(Math.max(end, start + 0.2)), text: part });
      start = Math.max(next, start + 0.2);
    });
    return cues;
  }

  const textAt = (cues, t) => (cues || []).find(c => t >= c.start && t < c.end)?.text || '';

  /** Dibuja el subtítulo centrado abajo (o donde lo hayan movido) y devuelve su caja. */
  function draw(ctx, text, { W = 540, H = 960, dx = 0, dy = 0, scale = 1, color = '#ffffff' } = {}) {
    if (!text) return null;
    const size = 24 * scale;
    const lineH = size * 1.28;
    const maxW = Math.min(W - 56, 430 * Math.max(1, scale));
    ctx.save();
    ctx.font = `800 ${size}px "Plus Jakarta Sans","Montserrat","Segoe UI",system-ui,sans-serif`;
    const lines = [];
    let cur = '';
    text.split(/\s+/).forEach(w => {
      const test = cur ? `${cur} ${w}` : w;
      if (cur && ctx.measureText(test).width > maxW) { lines.push(cur); cur = w; } else cur = test;
    });
    if (cur) lines.push(cur);
    const boxW = Math.max(...lines.map(l => ctx.measureText(l).width)) + 28;
    const boxH = lines.length * lineH + 14;
    const cx = W / 2 + dx;
    const cy = H - 215 + dy;
    ctx.fillStyle = 'rgba(8,10,14,0.62)';
    ctx.beginPath();
    ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 12 * scale);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    lines.forEach((l, i) => ctx.fillText(l, cx, cy - ((lines.length - 1) * lineH) / 2 + i * lineH + 1));
    ctx.restore();
    return { x: cx - boxW / 2, y: cy - boxH / 2, w: boxW, h: boxH };
  }

  const api = Object.freeze({ parse, stringify, formatTime, splitScript, detectSilences, fromScript, textAt, draw });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReelSubtitles = api;
})(typeof window !== 'undefined' ? window : globalThis);
