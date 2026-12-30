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

  /**
   * Tiempos ESTIMADOS por palabra cuando la voz no los trae (VoxStudio/Gemini): reparte las palabras del guion
   * solo sobre los tramos con voz (los silencios reales del audio quedan como pausas) según el peso de cada palabra.
   * Una palabra nunca queda partida por un silencio. Cada palabra lleva `estimated: true`.
   */
  function estimateWordTimings(text, duration, silences = []) {
    const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    const total = Number(duration) || 0;
    if (!words.length || total <= 0) return [];
    const sil = [...silences].filter(x => x.end > x.start).sort((a, b) => a.start - b.start);
    const lead = sil.find(x => x.start <= 0.02);
    const tail = sil.find(x => x.end >= total - 0.05);
    const from = lead ? lead.end : 0;
    const to = tail && tail.start > from ? tail.start : total;
    const inner = sil.filter(x => x.start > from && x.end < to);
    const weights = words.map(wordWeight); // mismo peso que fromScript: palabras y subtítulos coinciden

    /** Reparte words[i0..i1) sobre [a, b] saltando los silencios de ese tramo; ninguna palabra queda partida. */
    const distribute = (i0, i1, a, b, sils, out) => {
      const segs = [];
      let cur = a;
      for (const x of sils) {
        if (x.start <= a || x.end >= b) continue;
        if (x.start > cur + 0.05) segs.push([cur, x.start]);
        cur = Math.max(cur, x.end);
      }
      if (b > cur + 0.05) segs.push([cur, b]);
      if (!segs.length) segs.push([a, Math.max(b, a + 0.05)]);
      const voiced = segs.reduce((n, [p, q]) => n + (q - p), 0);
      const toReal = v => {
        let left = v;
        for (const [p, q] of segs) { if (left <= q - p + 1e-6) return p + left; left -= q - p; }
        return segs[segs.length - 1][1];
      };
      const segOf = t => segs.findIndex(([p, q]) => t >= p - 1e-6 && t <= q + 1e-6);
      const sum = weights.slice(i0, i1).reduce((n, w) => n + w, 0) || 1;
      let acc = 0;
      for (let i = i0; i < i1; i++) {
        let start = toReal((acc / sum) * voiced);
        acc += weights[i];
        let end = toReal((acc / sum) * voiced - 0.001);
        const ks = segOf(start), ke = segOf(end);
        if (ks >= 0 && ke >= 0 && ks !== ke) {
          if (segs[ks][1] - start >= end - segs[ke][0]) end = segs[ks][1]; else start = segs[ke][0];
        }
        out[i] = { text: words[i], start: round(start), end: round(Math.max(end, start + 0.05)), estimated: true };
      }
    };

    // 1) Reparto parejo sobre toda la voz
    const naive = [];
    distribute(0, words.length, from, to, inner, naive);
    // 2) Cada fin de oración se ancla al silencio real más cercano (a menos de 1,2 s) y se reparte por tramos
    const anchors = [];
    const used = new Set();
    words.forEach((w, i) => {
      if (i === words.length - 1 || !/[.!?…:;]$/.test(w)) return;
      let best = -1;
      inner.forEach((x, k) => {
        if (used.has(k) || (anchors.length && x.start <= anchors[anchors.length - 1].sil.end)) return;
        const d = Math.abs(x.start - naive[i].end);
        if (d < 1.2 && (best < 0 || d < Math.abs(inner[best].start - naive[i].end))) best = k;
      });
      if (best >= 0) { used.add(best); anchors.push({ i, sil: inner[best] }); }
    });
    if (!anchors.length) return naive;
    const out = [];
    let i0 = 0;
    let a = from;
    for (const an of anchors) {
      distribute(i0, an.i + 1, a, an.sil.start, inner, out);
      i0 = an.i + 1;
      a = an.sil.end;
    }
    distribute(i0, words.length, a, to, inner, out);
    return out;
  }

  /**
   * Agrupa timestamps reales por palabra (WordBoundary de Edge TTS) en bloques de hasta maxWords
   * palabras, cortando ante puntuación fuerte, pausas > 0.35s o > 34 caracteres.
   */
  function fromWordTimings(wordTimings = [], maxWords = 4) {
    const clean = (Array.isArray(wordTimings) ? wordTimings : [])
      .filter(w => w && String(w.text || '').trim() && Number.isFinite(Number(w.start)) && Number.isFinite(Number(w.end)))
      .map(w => ({
        text: String(w.text).trim(),
        start: Math.max(0, Number(w.start)),
        end: Math.max(Number(w.start) + 0.08, Number(w.end))
      }))
      .sort((a, b) => a.start - b.start);
    if (!clean.length) return [];

    const cues = [];
    let group = [];
    const flush = () => {
      if (!group.length) return;
      const start = round(group[0].start);
      const end = round(Math.max(start + 0.2, group[group.length - 1].end));
      const text = group.map(x => x.text).join(' ').replace(/\s+([.,?!;:¡¿])/g, '$1').trim();
      if (text) cues.push({ start, end, text });
      group = [];
    };

    for (let i = 0; i < clean.length; i++) {
      const w = clean[i];
      const prev = group[group.length - 1];
      if (prev && w.start - prev.end > 0.35) flush();
      const nextText = [...group, w].map(x => x.text).join(' ');
      if (group.length >= maxWords || (group.length >= 2 && nextText.length > 34)) {
        flush();
      }
      group.push(w);
      if (/[.?!;:]$/.test(w.text)) flush();
    }
    flush();

    // Fusionar subtítulos huérfanos de 1 palabra (ej. «esto.», «que...») o que terminan en conector colgado
    const DANGLING_SUB = /^(a|al|de|del|el|la|los|las|un|una|y|o|u|e|que|con|sin|en|por|para|pero|si|no|es|son|se|te|me|su|tu|mi)$/i;
    const merged = [];
    for (let i = 0; i < cues.length; i++) {
      const cur = cues[i];
      const prev = merged[merged.length - 1];
      const curWords = cur.text.split(/\s+/).filter(Boolean);
      const prevWords = prev ? prev.text.split(/\s+/).filter(Boolean) : [];
      const prevEndsDangling = prev && DANGLING_SUB.test(prevWords[prevWords.length - 1].replace(/[^\p{L}]/gu, ''));
      const gap = prev ? cur.start - prev.end : Infinity;
      const combinedLen = prev ? `${prev.text} ${cur.text}`.length : Infinity;
      const combinedWords = prevWords.length + curWords.length;
      if (prev && gap <= 0.45 && combinedLen <= 42 && combinedWords <= 6 && (curWords.length === 1 || prevEndsDangling || /^\.{2,}$/.test(cur.text))) {
        prev.end = cur.end;
        prev.text = `${prev.text} ${cur.text}`.replace(/\s+([.,?!;:¡¿])/g, '$1').trim();
      } else {
        merged.push({ ...cur });
      }
    }

    for (let i = 0; i < merged.length - 1; i++) {
      if (merged[i].end > merged[i + 1].start) {
        merged[i].end = round(Math.max(merged[i].start + 0.16, merged[i + 1].start));
      }
    }
    return merged;
  }

  const textAt = (cues, t) => (cues || []).find(c => t >= c.start && t < c.end)?.text || '';

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const easeOutCubic = p => 1 - Math.pow(1 - clamp(p, 0, 1), 3);

  const STOPWORDS_ES = new Set([
    'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a', 'en', 'con', 'por', 'para',
    'sin', 'sobre', 'entre', 'hacia', 'desde', 'hasta', 'que', 'qué', 'como', 'cómo', 'cuando', 'cuándo',
    'donde', 'dónde', 'quien', 'quién', 'cual', 'cuál', 'y', 'o', 'u', 'e', 'ni', 'pero', 'sino', 'aunque',
    'porque', 'si', 'sí', 'no', 'ya', 'muy', 'más', 'menos', 'tan', 'todo', 'toda', 'todos', 'todas',
    'este', 'esta', 'esto', 'estos', 'estas', 'ese', 'esa', 'eso', 'esos', 'esas', 'aquel', 'mi', 'tu', 'su',
    'mis', 'tus', 'sus', 'nuestro', 'nuestra', 'me', 'te', 'se', 'nos', 'le', 'les', 'lo', 'te', 'vos', 'yo',
    'él', 'ella', 'ellos', 'ellas', 'es', 'son', 'fue', 'era', 'ser', 'está', 'están', 'estar', 'hay',
    'tiene', 'tienen', 'tener', 'hace', 'hacen', 'hacer', 'puede', 'pueden', 'poder', 'va', 'van', 'ir',
    'alguien', 'algo', 'nada', 'cada', 'solo', 'sólo', 'también', 'además'
  ]);

  const normWord = w => String(w || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

  /**
   * Selecciona únicamente 1 palabra clave semántica (o máx. `max`) para resaltar,
   * evitando animar o pintar demasiadas palabras.
   */
  function pickImportantWords(text, { highlight = '', max = 1 } = {}) {
    const tokens = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return new Set();
    const limit = clamp(Number(max) || (tokens.length >= 6 ? 2 : 1), 1, 2);
    const hlSet = new Set(
      String(highlight || '').split(/\s+/).map(normWord).filter(w => w.length > 2 && !STOPWORDS_ES.has(w))
    );

    const candidates = [];
    tokens.forEach((raw, idx) => {
      const clean = normWord(raw);
      if (!clean || clean.length < 3 || STOPWORDS_ES.has(clean)) return;
      let score = clean.length;
      if (hlSet.has(clean)) score += 20;
      if (/\d/.test(clean)) score += 12;
      if (idx >= Math.floor(tokens.length / 2)) score += 3;
      candidates.push({ clean, score });
    });

    candidates.sort((a, b) => b.score - a.score);
    const out = new Set();
    for (const c of candidates) {
      if (out.size >= limit) break;
      out.add(c.clean);
    }
    return out;
  }

  /** Devuelve el subtítulo activo con progreso y factores de entrada/salida sincronizados. */
  function cueDetailAt(cues, t) {
    if (!Array.isArray(cues) || !cues.length) return null;
    const idx = cues.findIndex(c => t >= c.start && t < c.end);
    if (idx < 0) return null;
    const cue = cues[idx];
    const dur = Math.max(0.2, cue.end - cue.start);
    return {
      cue,
      index: idx,
      text: cue.text,
      progress: clamp((t - cue.start) / dur, 0, 1),
      enterP: clamp((t - cue.start) / 0.14, 0, 1),
      exitP: clamp((cue.end - t) / 0.11, 0, 1)
    };
  }

  const SUBTITLE_STYLES = Object.freeze({
    'editorial-clean': { font: '"Plus Jakarta Sans","Montserrat",system-ui,sans-serif', bg: 'rgba(10,12,18,0.72)', fg: '#ffffff', radius: 14, border: 'rgba(255,255,255,0.14)', upper: false, italicAccent: false },
    'cinema-minimal': { font: '"Fraunces","Playfair Display",Georgia,serif', bg: 'rgba(8,10,14,0.48)', fg: '#faf7f2', radius: 10, border: '', upper: false, italicAccent: true },
    'authority-pill': { font: '"Montserrat","Plus Jakarta Sans",system-ui,sans-serif', bg: 'rgba(12,17,28,0.84)', fg: '#f8fafc', radius: 16, border: 'rgba(255,255,255,0.2)', upper: false, italicAccent: false },
    'kinetic-duo': { font: '"Syne","Outfit",system-ui,sans-serif', bg: 'rgba(14,14,22,0.82)', fg: '#ffffff', radius: 12, border: '', upper: false, italicAccent: false },
    'contrast-strip': { font: '"Outfit","Montserrat",system-ui,sans-serif', bg: 'rgba(15,15,20,0.92)', fg: '#ffffff', radius: 8, border: 'rgba(255,255,255,0.24)', upper: true, italicAccent: false },
    'organic-story': { font: '"Plus Jakarta Sans","Segoe UI",system-ui,sans-serif', bg: 'rgba(24,20,18,0.62)', fg: '#fffaf3', radius: 18, border: '', upper: false, italicAccent: true },
    // Modelos con dibujo propio (mode): karaoke palabra a palabra, caja resaltada y palabra que salta
    'karaoke-pill': { mode: 'karaoke', font: '"Montserrat","Plus Jakarta Sans",system-ui,sans-serif', bg: 'rgba(10,12,18,0.78)', fg: '#ffffff', radius: 14, border: '', upper: false, italicAccent: false },
    'highlight-box': { mode: 'highlight', font: '"Montserrat","Outfit",system-ui,sans-serif', bg: '', fg: '#ffffff', radius: 6, border: '', upper: false, italicAccent: false },
    'word-pop': { mode: 'pop', font: '"Montserrat","Outfit",system-ui,sans-serif', bg: '', fg: '#ffffff', radius: 0, border: '', upper: true, italicAccent: false },
    // Pack «Subtítulos para avatar»: palabra activa, caja activa, de a dos, palabra clave y rebote con emoji
    'palabra-activa': { mode: 'active', font: '"KS Anton","Anton","Montserrat",Impact,sans-serif', bg: '', fg: '#ffffff', radius: 0, border: '', upper: true, italicAccent: false },
    'caja-activa': { mode: 'box', font: '"Montserrat","Outfit",system-ui,sans-serif', bg: '', fg: '#ffffff', radius: 10, border: '', upper: true, italicAccent: false },
    'de-a-dos': { mode: 'duo', font: '"KS Archivo Expanded","Archivo Black","Montserrat",Impact,sans-serif', bg: '', fg: '#ffffff', radius: 0, border: '', upper: true, italicAccent: false },
    'palabra-clave': { mode: 'keyword', font: '"Montserrat","Outfit",system-ui,sans-serif', bg: '', fg: '#ffffff', radius: 0, border: '', upper: true, italicAccent: false },
    'rebote-emoji': { mode: 'bounce', font: '"KS Rubik","Rubik","Montserrat",system-ui,sans-serif', bg: '', fg: '#ffffff', radius: 0, border: '', upper: true, italicAccent: false }
  });

  /** Emoji que acompaña a la palabra clave (estilo «rebote con emoji»). Solo palabras con sentido claro. */
  const EMOJI_WORDS = Object.freeze({
    dinero: '💰', plata: '💰', ganar: '💰', ventas: '💰', precio: '💰', error: '⚠️', errores: '⚠️', cuidado: '⚠️',
    importante: '🔥', clave: '🔑', secreto: '🤫', idea: '💡', ideas: '💡', tiempo: '⏱️', rapido: '⚡', rápido: '⚡',
    exito: '🚀', éxito: '🚀', crecer: '📈', crecimiento: '📈', resultados: '📈', amor: '❤️', clientes: '🤝',
    atencion: '👀', atención: '👀', mira: '👀', gratis: '🎁', regalo: '🎁', nuevo: '✨', nueva: '✨', meta: '🎯', objetivo: '🎯'
  });
  const emojiFor = w => EMOJI_WORDS[String(w || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')] || '';

  /** Índice de la palabra que se está diciendo (aprox. por letras según el avance del subtítulo). */
  function activeWordIndex(words, progress) {
    const lens = words.map(w => w.length + 1);
    const total = lens.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    const target = clamp(Number(progress) || 0, 0, 1) * total;
    for (let i = 0; i < lens.length; i++) { acc += lens[i]; if (target < acc) return i; }
    return words.length - 1;
  }

  /** Dibujo de los modelos con `mode`: devuelve la caja ocupada. */
  function drawModeStyle(ctx, st, lines, { cx, cy, size, lineH, scale, fg, accent, important, progress, actIndex }) {
    const words = lines.flat();
    const act = Number.isFinite(actIndex) ? actIndex : activeWordIndex(words.map(w => w.text), progress);
    const space = ctx.measureText(' ').width;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const grow = (x, y, w, h) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x + w); minY = Math.min(minY, y); maxY = Math.max(maxY, y + h); };
    let n = 0;
    lines.forEach((ln, li) => {
      const gap = st.mode === 'karaoke' ? size * 0.64 + space * 0.4 : st.mode === 'pop' ? space * 2 : space;
      const lineW = ln.reduce((a, w) => a + w.w, 0) + gap * (ln.length - 1);
      let x = cx - lineW / 2;
      const y = cy - ((lines.length - 1) * lineH) / 2 + li * lineH + 1;
      ln.forEach(w => {
        const idx = n++;
        const isAct = idx === act, isPast = idx < act;
        const isKey = important.has(normWord(w.text));
        ctx.save();
        if (st.mode === 'karaoke') {
          const ph = size * 0.32, pw = w.w + ph * 2, hh = size * 1.3;
          const pop = isAct ? 1 + 0.08 * Math.sin(clamp(progress * 40, 0, Math.PI)) : 1;
          ctx.translate(x + w.w / 2, y); ctx.scale(pop, pop);
          ctx.fillStyle = isAct ? accent : 'rgba(10,12,18,0.78)';
          ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-pw / 2, -hh / 2, pw, hh, hh / 2); else ctx.rect(-pw / 2, -hh / 2, pw, hh); ctx.fill();
          ctx.fillStyle = isAct ? '#0b0712' : (isPast ? fg : 'rgba(255,255,255,0.62)');
          ctx.textAlign = 'center'; ctx.fillText(w.text, 0, 1);
          grow(x - ph, y - hh / 2, pw, hh);
        } else if (st.mode === 'highlight') {
          ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size * 0.2); ctx.strokeStyle = 'rgba(0,0,0,0.85)';
          if (isKey || isAct) {
            const px = size * 0.18, hh = size * 1.18;
            ctx.save(); ctx.translate(x + w.w / 2, y); ctx.rotate(isKey ? -0.035 : 0);
            ctx.fillStyle = isKey ? accent : 'rgba(255,255,255,0.18)';
            ctx.fillRect(-w.w / 2 - px, -hh / 2, w.w + px * 2, hh); ctx.restore();
            ctx.fillStyle = isKey ? '#0b0712' : fg;
            ctx.textAlign = 'left'; ctx.fillText(w.text, x, y);
          } else {
            ctx.textAlign = 'left'; ctx.strokeText(w.text, x, y); ctx.fillStyle = fg; ctx.fillText(w.text, x, y);
          }
          grow(x - size * 0.2, y - size * 0.65, w.w + size * 0.4, size * 1.3);
        } else if (st.mode === 'active' || st.mode === 'duo' || st.mode === 'keyword' || st.mode === 'bounce') {
          // Contorno grueso; la palabra que se dice va en color (activa), salta (rebote) o crece (clave)
          let k = 1, lift = 0;
          if (st.mode === 'active' && isAct) k = 1.12;
          if (st.mode === 'duo') k = 1 + 0.15 * Math.max(0, 1 - progress * 6);
          if (st.mode === 'keyword') k = isKey ? 1.45 : 0.82;
          if (st.mode === 'bounce' && isAct) { const b = Math.sin(((progress * words.length) % 1) * Math.PI); lift = -size * 0.35 * b; k = 1 + 0.1 * b; }
          ctx.translate(x + w.w / 2, y + lift); ctx.scale(k, k);
          ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(5, size * 0.3); ctx.strokeStyle = '#000';
          ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 10 * scale;
          ctx.textAlign = 'center'; ctx.strokeText(w.text, 0, 1); ctx.shadowBlur = 0;
          const lit = st.mode === 'keyword' ? isKey : st.mode === 'duo' ? (isKey || idx === words.length - 1) : (isAct || (st.mode === 'bounce' && isKey));
          ctx.fillStyle = lit ? accent : (st.mode === 'active' && isPast ? fg : (st.mode === 'active' ? 'rgba(255,255,255,0.78)' : fg));
          ctx.fillText(w.text, 0, 1);
          const em = st.mode === 'bounce' && (isAct || isKey) ? emojiFor(w.text) : '';
          if (em) { ctx.font = `${Math.round(size * 1.1)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.fillText(em, 0, -size * 1.15); }
          grow(x - 6, y - size * (em ? 1.8 : 0.75), w.w + 12, size * (em ? 2.5 : 1.5));
        } else if (st.mode === 'box') {
          // Caja de color solo detrás de la palabra que se dice
          const px = size * 0.22, hh = size * 1.22;
          ctx.translate(x + w.w / 2, y);
          if (isAct) { ctx.fillStyle = accent; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-w.w / 2 - px, -hh / 2, w.w + px * 2, hh, st.radius * scale); else ctx.rect(-w.w / 2 - px, -hh / 2, w.w + px * 2, hh); ctx.fill(); }
          ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, size * 0.22); ctx.strokeStyle = 'rgba(0,0,0,0.9)';
          ctx.textAlign = 'center'; if (!isAct) ctx.strokeText(w.text, 0, 1);
          ctx.fillStyle = isAct ? '#0b0712' : fg; ctx.fillText(w.text, 0, 1);
          grow(x - px, y - hh / 2, w.w + px * 2, hh);
        } else {
          const k = isAct ? 1.18 : 1;
          ctx.translate(x + w.w / 2, y); ctx.scale(k, k);
          ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, size * 0.26); ctx.strokeStyle = '#000';
          ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 8 * scale;
          ctx.textAlign = 'center'; ctx.strokeText(w.text, 0, 1); ctx.shadowBlur = 0;
          ctx.fillStyle = isAct ? accent : (isKey ? accent : fg);
          ctx.fillText(w.text, 0, 1);
          grow(x - 4, y - size * 0.7, w.w + 8, size * 1.4);
        }
        ctx.restore();
        x += w.w + gap;
      });
    });
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  function boxesOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  /** Dibuja el subtítulo con jerarquía tipográfica, resaltado selectivo y anti-colisión móvil. */
  function draw(ctx, textOrCue, {
    W = 540, H = 960, dx = 0, dy = 0, scale = 1,
    color = '#ffffff', accent = '#ffd84d', highlight = '',
    styleId = 'editorial-clean', avoidBoxes = []
  } = {}) {
    const detail = textOrCue && typeof textOrCue === 'object' ? textOrCue : { text: textOrCue, enterP: 1, exitP: 1 };
    const rawText = String(detail.text || '').trim();
    if (!rawText) return null;

    const st = SUBTITLE_STYLES[styleId] || SUBTITLE_STYLES['editorial-clean'];
    const text = st.upper ? rawText.toUpperCase() : rawText;
    const size = Math.round(23 * scale);
    const lineH = size * 1.3;
    // Margen seguro móvil: deja libre la columna de iconos derecha de IG (x > W*0.86)
    const maxW = Math.min(W * 0.76, 420 * Math.max(1, scale));

    const enterEase = easeOutCubic(detail.enterP ?? 1);
    const alpha = clamp(Math.min(enterEase, detail.exitP ?? 1), 0, 1);
    const slideY = (1 - enterEase) * 6 * scale;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 ${size}px ${st.font}`;

    const lines = [];
    let cur = '';
    text.split(/\s+/).forEach(w => {
      const test = cur ? `${cur} ${w}` : w;
      if (cur && ctx.measureText(test).width > maxW) { lines.push(cur); cur = w; } else cur = test;
    });
    if (cur) lines.push(cur);

    const padX = Math.round(16 * scale);
    const padY = Math.round(9 * scale);
    const boxW = Math.min(W * 0.82, Math.max(...lines.map(l => ctx.measureText(l).width)) + padX * 2);
    const boxH = lines.length * lineH + padY * 2;

    const cx = clamp(W / 2 + dx, 24 + boxW / 2, W * 0.88 - boxW / 2);
    let cy = clamp(H - 215 + dy, H * 0.54, H * 0.78) + slideY;

    // Esquivar dinámicamente tarjetas/gráficos activos dentro de la zona segura
    if (Array.isArray(avoidBoxes) && avoidBoxes.length) {
      const candidatesY = [cy, H * 0.74, H * 0.65, H * 0.56, H * 0.78];
      for (const candY of candidatesY) {
        const probe = { x: cx - boxW / 2, y: candY - boxH / 2, w: boxW, h: boxH };
        if (!avoidBoxes.some(b => b && boxesOverlap(probe, b))) {
          cy = candY;
          break;
        }
      }
    }

    const bx = cx - boxW / 2;
    const by = cy - boxH / 2;

    if (st.mode) {
      const important = pickImportantWords(rawText, { highlight, max: rawText.split(/\s+/).length >= 6 ? 2 : 1 });
      const BIG = { pop: 1.25, highlight: 1.12, active: 1.3, box: 1.12, duo: 1.75, keyword: 1.2, bounce: 1.25 };
      const bigSize = Math.round(size * (BIG[st.mode] || 1));
      ctx.font = `900 ${bigSize}px ${st.font}`;
      ctx.textBaseline = 'middle';
      const extra = st.mode === 'karaoke' ? bigSize * 0.64 + ctx.measureText(' ').width * 0.4 : ctx.measureText(' ').width * (st.mode === 'pop' ? 2 : 1);
      const budget = Math.min(W * 0.8, maxW * (st.mode === 'pop' ? 1.05 : 1));
      const wl = [[]]; let lw = 0;
      text.split(/\s+/).filter(Boolean).forEach(t => {
        // «palabra clave»: la clave se dibuja 1,45× y el resto 0,82×; se reserva ese ancho para que no se pisen
        const kf = st.mode === 'keyword' ? (important.has(normWord(t)) ? 1.45 : 0.82) : 1;
        const w = ctx.measureText(t).width * kf;
        if (wl[wl.length - 1].length && lw + extra + w > budget) { wl.push([]); lw = 0; }
        lw += (wl[wl.length - 1].length ? extra : 0) + w;
        wl[wl.length - 1].push({ text: t, w });
      });
      let actIndex;
      // La palabra-pop muestra solo la línea que se está diciendo (más grande y legible)
      let show = wl;
      if (st.mode === 'duo') {
        // De a dos palabras, grandes, como en los reels de avatar
        const flat = wl.flat(), act = activeWordIndex(flat.map(w => w.text), detail.progress), g = Math.floor(act / 2) * 2;
        const group = flat.slice(g, g + 2), gw = group.reduce((a, w) => a + w.w, 0) + extra;
        show = gw > budget * 1.05 ? group.map(w => [w]) : [group];
        actIndex = act - g;
      } else if ((st.mode === 'pop' || st.mode === 'active' || st.mode === 'bounce') && wl.length > 1) {
        const act = activeWordIndex(wl.flat().map(w => w.text), detail.progress);
        let acc = 0; const li = wl.findIndex(l => (acc += l.length) > act);
        show = [wl[Math.max(0, li)]];
        actIndex = act - wl.slice(0, Math.max(0, li)).reduce((a, l) => a + l.length, 0);
      }
      const box = drawModeStyle(ctx, st, show, { cx, cy, size: bigSize, lineH: bigSize * (st.mode === 'karaoke' ? 1.55 : 1.3), scale, groupProgress: detail.progress ?? 1, fg: color !== '#ffffff' ? color : st.fg, accent, important, progress: detail.progress ?? 1, actIndex });
      ctx.restore();
      return box;
    }

    ctx.fillStyle = st.bg;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, boxW, boxH, st.radius * scale);
    else ctx.rect(bx, by, boxW, boxH);
    ctx.fill();

    if (st.border) {
      ctx.lineWidth = Math.max(1, scale);
      ctx.strokeStyle = st.border;
      ctx.stroke();
    }

    const important = pickImportantWords(rawText, { highlight, max: rawText.split(/\s+/).length >= 6 ? 2 : 1 });
    const fg = color !== '#ffffff' ? color : st.fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    lines.forEach((ln, li) => {
      const tokens = ln.split(' ');
      const lineW = ctx.measureText(ln).width;
      let x = cx - lineW / 2;
      const y = cy - ((lines.length - 1) * lineH) / 2 + li * lineH + 1;
      for (const tok of tokens) {
        const isKey = important.has(normWord(tok));
        ctx.font = `${isKey ? (st.italicAccent ? 'italic 800' : '800') : '600'} ${size}px ${st.font}`;
        ctx.fillStyle = isKey ? accent : fg;
        ctx.fillText(tok, x, y);
        x += ctx.measureText(`${tok} `).width;
      }
    });

    ctx.restore();
    return { x: bx, y: by, w: boxW, h: boxH };
  }

  const api = Object.freeze({
    parse,
    stringify,
    formatTime,
    splitScript,
    detectSilences,
    estimateWordTimings,
    fromScript,
    fromWordTimings,
    textAt,
    cueDetailAt,
    pickImportantWords,
    SUBTITLE_STYLES,
    draw
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReelSubtitles = api;
})(typeof window !== 'undefined' ? window : globalThis);
