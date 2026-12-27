/* text-fx.js — Textos animados para la Fábrica de Reels (Tech Text, Split, Blur, Shiny, Decrypt,
 * Glitch y Palabras que rotan). Cada efecto es un widget más: se agrega a mano desde el catálogo,
 * se mueve y se edita en la línea de tiempo, y el autopiloto lo puede elegir como titular.
 * Todo depende solo del segundo del efecto (lp): la vista previa y el MP4 exportado coinciden.
 *
 * Campos: título → texto (| corta línea) · subtítulo → palabras que rotan (con |)
 *         etiqueta → variante (Tech Text: armado | medidas | tipeo) · valor → color #hex del texto
 */
(() => {
  'use strict';
  const FX = window.DynamicFX;
  if (!FX?.registerWidget || !FX.helpers) return;
  const { clamp, easeOutCubic, easeOutBack, TEXT_FONT } = FX.helpers;

  const MONO = '"JetBrains Mono","SFMono-Regular",Menlo,Consolas,monospace';
  const RES = 2;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function noise(...v) {
    let h = 2166136261;
    for (const x of v) { h = Math.imul(h ^ (x | 0), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; }
    return (h >>> 0) / 4294967296;
  }
  const hexOk = v => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(v || '').trim());
  const inkOf = (fx, pal) => (hexOk(fx.value) ? String(fx.value).trim() : pal.ink);

  /* ---------- Diagramación por letra (cacheada) ---------- */
  const meas = document.createElement('canvas').getContext('2d');
  const layouts = new Map();
  // Hasta 3 renglones: si la frase no entra se ensanchan los renglones (la letra se achica sola en layout),
  // nunca se descarta el final de la frase.
  function splitLines(text, maxChars = 14) {
    const forced = String(text || '').split(/\||\n/).map(s => s.trim()).filter(Boolean);
    const wrap = mc => {
      const out = [];
      for (const part of forced) {
        let line = '';
        for (const w of part.split(/\s+/)) {
          if (line && (line + ' ' + w).length > mc) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
        }
        if (line) out.push(line);
      }
      return out;
    };
    for (let mc = maxChars; mc <= 40; mc += 4) {
      const out = wrap(mc);
      if (out.length <= 3) return out;
    }
    const out = wrap(40);
    return out.length <= 4 ? out : [...out.slice(0, 3), out.slice(3).join(' ')];
  }
  function resolveFont(fontId, baseWeight = 900) {
    const meta = fontId && window.ReelPresets?.fontById?.[fontId];
    return {
      stack: meta?.stack || TEXT_FONT,
      weight: meta?.weight || baseWeight,
      sizeBoost: Number(meta?.sizeBoost) || 1
    };
  }
  function layout(text, { weight = 900, size = 96, maxW = 470, font = '' } = {}) {
    const key = `${text}|${weight}|${size}|${maxW}|${font || ''}`;
    if (layouts.has(key)) return layouts.get(key);
    const lines = splitLines(text);
    if (!lines.length) lines.push(' ');
    const { stack, weight: effW, sizeBoost } = resolveFont(font, weight);
    const reqSize = Math.min(130, size * sizeBoost);
    meas.font = `${effW} ${reqSize}px ${stack}`;
    const widest = Math.max(1, ...lines.map(l => meas.measureText(l).width));
    const fs = Math.min(reqSize, reqSize * maxW / widest, 260 / lines.length);
    meas.font = `${effW} ${fs}px ${stack}`;
    meas.textBaseline = 'middle';
    const lineH = fs * 1.08, n = lines.length;
    const glyphs = [];
    const L = lines.map((line, li) => {
      const lw = meas.measureText(line).width, y = (li - (n - 1) / 2) * lineH;
      let prefix = '';
      for (const ch of Array.from(line)) {
        const before = meas.measureText(prefix).width; prefix += ch;
        const m = meas.measureText(ch);
        if (ch.trim()) glyphs.push({ ch, x: -lw / 2 + before, y, cw: m.width, asc: m.actualBoundingBoxAscent || fs * 0.36, desc: m.actualBoundingBoxDescent || fs * 0.36, line: li, i: glyphs.length });
      }
      return { text: line, y, w: lw };
    });
    const res = { font: `${effW} ${fs}px ${stack}`, size: fs, lines: L, glyphs, w: Math.max(...L.map(l => l.w)), h: n * lineH };
    if (layouts.size > 60) layouts.delete(layouts.keys().next().value);
    layouts.set(key, res);
    return res;
  }
  const textSetup = (ctx, lay) => { ctx.font = lay.font; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; };
  function legible(ctx, pal, on = true) {
    if (!on) return;
    const dark = pal.ink === '#f8fafc';
    ctx.shadowColor = dark ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.12)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 3;
  }
  const noShadow = ctx => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; };
  const scaleOf = ctx => { try { const m = ctx.getTransform(); return Math.hypot(m.a, m.b) || 1; } catch (_) { return 1; } };

  /* ================= Tech Text ================= */
  const cellCache = new Map();
  function cellsFor(lay) {
    const key = lay.font + lay.glyphs.map(g => g.ch).join('') + lay.lines.length;
    if (cellCache.has(key)) return cellCache.get(key);
    const pad = 20, W = Math.ceil((lay.w + pad * 2) * RES), H = Math.ceil((lay.h + pad * 2) * RES);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(RES, 0, 0, RES, (lay.w / 2 + pad) * RES, (lay.h / 2 + pad) * RES);
    textSetup(g, lay); g.fillStyle = '#fff';
    lay.glyphs.forEach(gl => g.fillText(gl.ch, gl.x, gl.y));
    const data = g.getImageData(0, 0, W, H).data;
    const cs = Math.max(3, Math.round(lay.size / 24)), cols = Math.ceil((lay.w + pad * 2) / cs), rows = Math.ceil((lay.h + pad * 2) / cs);
    const cells = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      let hit = false;
      for (let y = j * cs * RES; y < Math.min(H, (j + 1) * cs * RES) && !hit; y += 2) for (let x = i * cs * RES; x < Math.min(W, (i + 1) * cs * RES); x += 2) if (data[(y * W + x) * 4 + 3] > 24) { hit = true; break; }
      if (!hit) continue;
      const k = j * cols + i, x = -lay.w / 2 - pad + i * cs, y = -lay.h / 2 - pad + j * cs;
      const along = clamp((x + lay.w / 2) / Math.max(1, lay.w), 0, 1);
      const ang = noise(k, 1) * Math.PI * 2, dist = lay.size * (0.25 + 0.6 * noise(k, 2));
      const start = 0.03 + 0.36 * along + 0.12 * noise(k, 3);
      cells.push({ x, y, s: cs, dx: Math.cos(ang) * dist, dy: Math.sin(ang) * dist * 0.7, start, land: start + 0.3 + 0.14 * noise(k, 4) });
    }
    if (cellCache.size > 20) cellCache.delete(cellCache.keys().next().value);
    cellCache.set(key, cells);
    return cells;
  }
  const boxOf = g => ({ x1: g.x - 6, y1: g.y - g.asc - 6, x2: g.x + g.cw + 6, y2: g.y + g.desc + 6 });
  function dashed(ctx, g, ink, dy = 0) {
    ctx.save(); noShadow(ctx); ctx.setLineDash([4, 2]); ctx.lineWidth = 1.6; ctx.strokeStyle = ink; ctx.lineJoin = 'round';
    ctx.strokeText(g.ch, g.x, g.y + dy); ctx.restore();
  }
  function perimeter(b, d) {
    const w = b.x2 - b.x1, h = b.y2 - b.y1, P = 2 * (w + h); d = ((d % P) + P) % P;
    if (d < w) return [b.x1 + d, b.y1, 0, -1]; d -= w;
    if (d < h) return [b.x2, b.y1 + d, 1, 0]; d -= h;
    if (d < w) return [b.x2 - d, b.y2, 0, 1]; d -= w;
    return [b.x1, b.y2 - d, -1, 0];
  }
  function drawFrame(ctx, b, g, a, accent, lp, seed, dy) {
    if (a < 0.01) return;
    ctx.save(); noShadow(ctx); ctx.strokeStyle = accent; ctx.fillStyle = accent; ctx.lineWidth = 1.2;
    const A = ctx.globalAlpha;
    ctx.globalAlpha = A * 0.55 * a; ctx.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
    ctx.globalAlpha = A * 0.95 * a;
    for (const [x, y] of [[b.x1, b.y1], [b.x2, b.y1], [b.x2, b.y2], [b.x1, b.y2]]) ctx.fillRect(x - 2.5, y - 2.5, 5, 5);
    const w = b.x2 - b.x1, h = b.y2 - b.y1, P = 2 * (w + h);
    for (let k = 0; k < 14; k++) {   // partículas que titilan alrededor del cuadro
      const period = 0.5 + noise(seed, k, 11) * 1.2, t = lp / period + noise(seed, k, 17), cyc = Math.floor(t), life = t - cyc;
      if (life > 0.7) continue;
      const [px, py, nx, ny] = perimeter(b, noise(seed, k, cyc) * P);
      const pick = noise(seed, k, cyc, 2), size = pick < 0.5 ? 2 : pick < 0.75 ? 3 : pick < 0.9 ? 5 : 8;
      const out = (size >= 8 ? 9 : 4) + Math.floor(noise(seed, k, cyc, 1) * 5) * 3, tone = noise(seed, k, cyc, 3);
      ctx.globalAlpha = A * a * (0.3 + 0.6 * tone) * (life < 0.06 || (life > 0.32 && life < 0.36) ? 0.35 : 1);
      const x = px + nx * out - size / 2, y = py + ny * out - size / 2;
      if (tone < 0.3 || size >= 8) ctx.strokeRect(x, y, size, size); else ctx.fillRect(x, y, size, size);
    }
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) {   // dos "cometas" recorriendo el borde
      const [x, y] = perimeter(b, (lp * 0.42 + j * 0.5) * P - i * 6), s = i ? 2 : 3;
      ctx.globalAlpha = A * a * [0.95, 0.55, 0.32, 0.16][i]; ctx.fillRect(x - s / 2, y - s / 2, s, s);
    }
    ctx.globalAlpha = A * 0.7 * a; ctx.font = `600 11px ${MONO}`; ctx.textBaseline = 'bottom'; ctx.textAlign = 'left';
    ctx.fillText(Math.abs(dy) > 1 ? `0, ${dy > 0 ? '−' : '+'}${Math.abs(Math.round(dy))}` : `${g.ch}  ${Math.round(g.cw)} × ${Math.round(g.asc + g.desc)}`, b.x1, b.y1 - 6);
    ctx.restore();
  }
  function metricLines(ctx, lay, accent, alpha, grow) {
    const L0 = lay.lines[0], g0 = lay.glyphs.find(g => g.line === 0) || lay.glyphs[0];
    if (!g0) return;
    meas.font = lay.font; meas.textBaseline = 'middle';
    const y = L0.y, mx = meas.measureText('x'), mH = meas.measureText('H'), mp = meas.measureText('p');
    const base = y + (mH.actualBoundingBoxDescent || 0);
    const rows = [[base, 'baseline'], [y - (mx.actualBoundingBoxAscent || lay.size * 0.2), 'x-height'], [y - (mH.actualBoundingBoxAscent || lay.size * 0.36), 'cap height'], [y + (mp.actualBoundingBoxDescent || lay.size * 0.5), 'descender']];
    const x1 = -L0.w / 2 - 14, x2 = L0.w / 2 + 14;
    ctx.save(); noShadow(ctx); ctx.strokeStyle = accent; ctx.fillStyle = accent; ctx.lineWidth = 1; ctx.font = `600 11px ${MONO}`; ctx.textBaseline = 'middle';
    const A = ctx.globalAlpha;
    rows.forEach(([ly, label], k) => {
      const gr = grow(k); if (gr <= 0.001) return;
      const end = x1 + (x2 - x1) * gr;
      ctx.globalAlpha = A * alpha * 0.45; ctx.beginPath(); ctx.moveTo(x1, ly); ctx.lineTo(end, ly); ctx.stroke();
      ctx.globalAlpha = A * alpha * 0.9; ctx.fillRect(x1 - 1.5, ly - 1.5, 3, 3); ctx.fillRect(end - 1.5, ly - 1.5, 3, 3);
      ctx.globalAlpha = A * alpha * 0.7 * sstep(0.7, 1, gr); ctx.textAlign = 'right'; ctx.fillText(label, x1 - 8, ly);
    });
    ctx.restore();
  }
  function renderTechText(ctx, fx, lp, dur, pal) {
    const lay = layout(String(fx.title || 'TU MARCA'), { weight: 700, size: 104, font: fx.font });
    const ink = inkOf(fx, pal), accent = pal.accent, G = lay.glyphs, n = G.length;
    const kind = /medid|metric/i.test(fx.badge) ? 'metrics' : /tipe|type/i.test(fx.badge) ? 'type' : 'assemble';
    const introDur = Math.min(1.6, dur * 0.4), prog = clamp((lp - 0.12) / introDur, 0, 1), intro = prog < 1;
    textSetup(ctx, lay);

    // Salto en ola después del intro (como un toque sobre una letra)
    const kickT = introDur + 0.12 + Math.max(0.6, (dur - introDur) * 0.5), k0 = Math.floor(noise(n, 7) * n);
    const lift = i => {
      const d = Math.abs(i - k0), tau = lp - kickT - d * 0.055;
      if (tau <= 0) return 0;
      const v = lay.size * 0.42 * Math.pow(0.62, d), om = 17.9, ze = 0.5, wd = om * Math.sqrt(1 - ze * ze);
      return -v * Math.exp(-ze * om * tau) * Math.sin(wd * tau);
    };

    // Recorrido del cuadro de selección (barrido ida y vuelta por las letras)
    const sweepT = Math.max(0, lp - 0.12 - introDur);
    let focusP = (0.5 - 0.5 * Math.cos(sweepT * 0.9)) * (n - 1);
    if (intro && kind === 'type') focusP = Math.min(n - 1, prog / 0.86 * n);
    const frameA = intro ? (kind === 'type' ? 1 : 0) : sstep(0, 0.25, sweepT) * (lp > dur - 0.5 ? clamp((dur - lp) / 0.3, 0, 1) : 1);

    const A = ctx.globalAlpha;
    if (intro && kind === 'metrics') metricLines(ctx, lay, accent, 1 - sstep(0.84, 1, prog), k => sstep(0.02 + 0.04 * k, 0.2 + 0.04 * k, prog));
    if (intro && kind === 'assemble') {
      const cells = cellsFor(lay);
      ctx.save(); legible(ctx, pal); ctx.beginPath();
      let landed = 0;
      for (const c of cells) if (prog >= c.land) { ctx.rect(c.x, c.y, c.s + 0.4, c.s + 0.4); landed++; }
      if (landed) { ctx.clip(); ctx.fillStyle = ink; G.forEach(g => ctx.fillText(g.ch, g.x, g.y)); }
      ctx.restore();
      ctx.save(); ctx.fillStyle = accent;
      for (const c of cells) {
        if (prog < c.start || prog >= c.land) continue;
        const u = (prog - c.start) / (c.land - c.start), e = 1 - Math.pow(1 - u, 4), s = c.s * (0.4 + 0.6 * e);
        ctx.globalAlpha = A * Math.min(1, u * 4) * (0.55 + 0.45 * e);
        ctx.fillRect(c.x + (c.s - s) / 2 + c.dx * (1 - e), c.y + (c.s - s) / 2 + c.dy * (1 - e), s, s);
      }
      ctx.restore();
      return { w: lay.w + 40, h: lay.h + 40 };
    }

    G.forEach((g, i) => {
      const dy = lift(i);
      let shown = 1, outline = !intro ? clamp(1 - Math.abs(focusP - i) * 1.6, 0, 1) * frameA : 0;
      if (intro && kind === 'type') {
        const step = 0.86 / n, cur = Math.min(n - 1, Math.floor(prog / step));
        shown = i < cur ? 1 : i === cur ? sstep(0, step * 0.3, prog - i * step) : 0;
        outline = i === cur ? 1 : 0;
        if (!shown) return;
      }
      if (intro && kind === 'metrics') {
        const lead = n > 1 ? i / (n - 1) : 0, fill = clamp((prog - 0.24 - 0.28 * lead) / 0.48, 0, 1);
        const ol = sstep(0.08 + 0.2 * lead, 0.22 + 0.2 * lead, prog);
        if (ol > 0.001) { ctx.globalAlpha = A * ol * (1 - fill); dashed(ctx, g, ink); }
        if (fill > 0) {   // se llena de abajo hacia arriba
          const top = g.y - g.asc - 2, bot = g.y + g.desc + 2, cut = bot - (bot - top) * easeOutCubic(fill);
          ctx.save(); ctx.beginPath(); ctx.rect(g.x - 4, cut, g.cw + 8, bot - cut + 2); ctx.clip();
          ctx.globalAlpha = A; legible(ctx, pal); ctx.fillStyle = ink; ctx.fillText(g.ch, g.x, g.y); ctx.restore();
        }
        ctx.globalAlpha = A;
        return;
      }
      ctx.save(); legible(ctx, pal);
      ctx.globalAlpha = A * (1 - outline) * shown; ctx.fillStyle = ink; ctx.fillText(g.ch, g.x, g.y + dy);
      ctx.restore();
      if (Math.abs(dy) > 1) { ctx.globalAlpha = A * Math.min(1, Math.abs(dy) / 24) * 0.5; dashed(ctx, g, ink); }
      if (outline > 0.001) { ctx.globalAlpha = A * outline * shown; dashed(ctx, g, ink, dy); }
      ctx.globalAlpha = A;
    });
    if (frameA > 0.01 && n) {
      const i0 = Math.floor(focusP), i1 = Math.min(n - 1, i0 + 1), f = sstep(0, 1, focusP - i0);
      const a = boxOf(G[i0]), b = boxOf(G[i1]), d0 = lift(i0), d1 = lift(i1), dy = d0 + (d1 - d0) * f;
      const box = { x1: a.x1 + (b.x1 - a.x1) * f, y1: a.y1 + (b.y1 - a.y1) * f + dy, x2: a.x2 + (b.x2 - a.x2) * f, y2: a.y2 + (b.y2 - a.y2) * f + dy };
      drawFrame(ctx, box, f < 0.5 ? G[i0] : G[i1], frameA, accent, lp, Math.round(focusP) + 1, dy);
    }
    return { w: lay.w + 40, h: lay.h + 40 };
  }

  /* ================= Efectos clásicos por letra ================= */
  function renderSplit(ctx, fx, lp, dur, pal) {
    const lay = layout(String(fx.title || 'SPLIT TEXT'), { font: fx.font }), ink = inkOf(fx, pal), A = ctx.globalAlpha;
    textSetup(ctx, lay); legible(ctx, pal); ctx.fillStyle = ink;
    lay.glyphs.forEach((g, i) => {
      const d = clamp((lp - 0.05 - i * 0.045) / 0.55, 0, 1);
      if (!d) return;
      ctx.globalAlpha = A * Math.min(1, d * 2.2);
      ctx.fillText(g.ch, g.x, g.y + (1 - easeOutBack(d)) * lay.size * 0.7);
    });
    ctx.globalAlpha = A;
    return { w: lay.w + 30, h: lay.h + 30 };
  }

  function renderBlur(ctx, fx, lp, dur, pal) {
    const lay = layout(String(fx.title || 'BLUR TEXT'), { font: fx.font }), ink = inkOf(fx, pal), A = ctx.globalAlpha, sc = scaleOf(ctx);
    const canFilter = typeof ctx.filter === 'string';
    textSetup(ctx, lay); ctx.fillStyle = ink;
    // Por palabra: entra desenfocada desde arriba y se aclara
    let word = 0, prevLine = -1, prevX = -Infinity;
    lay.glyphs.forEach(g => {
      if (g.line !== prevLine || g.x - prevX > g.cw * 0.2 + lay.size * 0.22) { if (prevLine !== -1) word++; }
      prevLine = g.line; prevX = g.x + g.cw;
      const e = easeOutCubic(clamp((lp - 0.05 - word * 0.16) / 0.7, 0, 1));
      if (e <= 0) return;
      ctx.save(); legible(ctx, pal, e > 0.9);
      if (canFilter && e < 1) ctx.filter = `blur(${((1 - e) * 10 * sc).toFixed(2)}px)`;
      ctx.globalAlpha = A * e; ctx.fillText(g.ch, g.x, g.y - (1 - e) * 26);
      ctx.restore();
    });
    return { w: lay.w + 30, h: lay.h + 30 };
  }

  function renderShiny(ctx, fx, lp, dur, pal) {
    const lay = layout(String(fx.title || 'SHINY TEXT'), { font: fx.font }), A = ctx.globalAlpha;
    const base = hexOk(fx.value) ? String(fx.value).trim() : (pal.ink === '#f8fafc' ? '#a3a3a3' : '#57534e');
    const band = -lay.w * 0.9 + ((lp * 0.55) % 1) * lay.w * 1.8;
    const gr = ctx.createLinearGradient(band - 90, 0, band + 90, 0);
    gr.addColorStop(0, base); gr.addColorStop(0.5, pal.ink === '#f8fafc' ? '#ffffff' : '#1f1a16'); gr.addColorStop(1, base);
    textSetup(ctx, lay); legible(ctx, pal); ctx.fillStyle = gr;
    ctx.globalAlpha = A * sstep(0, 0.4, lp);
    lay.glyphs.forEach(g => ctx.fillText(g.ch, g.x, g.y));
    ctx.globalAlpha = A;
    return { w: lay.w + 30, h: lay.h + 30 };
  }

  const SCRAMBLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&$@!?*<>/';
  function renderDecrypt(ctx, fx, lp, dur, pal) {
    const lay = layout(String(fx.title || 'DECRYPTED'), { font: fx.font }), ink = inkOf(fx, pal), A = ctx.globalAlpha;
    const n = lay.glyphs.length, revealDur = Math.min(1.6, dur * 0.45), tick = Math.floor(lp * 18);
    textSetup(ctx, lay); legible(ctx, pal);
    lay.glyphs.forEach((g, i) => {
      const at = 0.15 + (i / Math.max(1, n)) * revealDur;
      if (lp >= at) { ctx.fillStyle = ink; ctx.globalAlpha = A; ctx.fillText(g.ch, g.x, g.y); return; }
      const r = SCRAMBLE[Math.floor(noise(i, tick, 5) * SCRAMBLE.length)];
      meas.font = lay.font; const rw = meas.measureText(r).width;
      ctx.fillStyle = pal.accent; ctx.globalAlpha = A * (0.55 + 0.45 * noise(i, tick, 9));
      ctx.fillText(r, g.x + (g.cw - rw) / 2, g.y);
    });
    ctx.globalAlpha = A;
    return { w: lay.w + 30, h: lay.h + 30 };
  }

  function renderGlitch(ctx, fx, lp, dur, pal) {
    const lay = layout(String(fx.title || 'GLITCH'), { font: fx.font }), ink = inkOf(fx, pal), A = ctx.globalAlpha;
    const slot = Math.floor(lp * 9), hot = lp < 0.45 || noise(slot, 3) > 0.62, amp = hot ? 4 + noise(slot, 4) * 8 : 0;
    const draw = (color, dx, dy = 0) => { ctx.fillStyle = color; lay.glyphs.forEach(g => ctx.fillText(g.ch, g.x + dx, g.y + dy)); };
    textSetup(ctx, lay);
    if (amp) {
      ctx.save(); ctx.globalAlpha = A * 0.85; draw('#ff2d55', -amp); draw('#22d3ee', amp, amp * 0.2); ctx.restore();
    }
    ctx.save(); legible(ctx, pal); ctx.globalAlpha = A; draw(ink, 0); ctx.restore();
    if (amp) {   // franjas desplazadas
      for (let k = 0; k < 3; k++) {
        const y = -lay.h / 2 + noise(slot, k, 1) * lay.h, hh = 4 + noise(slot, k, 2) * 14, dx = (noise(slot, k, 3) - 0.5) * amp * 5;
        ctx.save(); ctx.beginPath(); ctx.rect(-lay.w, y, lay.w * 2, hh); ctx.clip();
        ctx.globalAlpha = A; draw(k % 2 ? '#22d3ee' : ink, dx); ctx.restore();
      }
    }
    return { w: lay.w + 30, h: lay.h + 30 };
  }

  function renderRotating(ctx, fx, lp, dur, pal) {
    const words = String(fx.subtitle || 'crece|vende|enamora').split('|').map(s => s.trim()).filter(Boolean);
    const head = layout(String(fx.title || 'Tu marca'), { weight: 800, size: 64, font: fx.font });
    const per = Math.max(0.8, (dur - 0.3) / words.length), idx = Math.min(words.length - 1, Math.floor(lp / per)), local = lp - idx * per;
    const lays = words.map(w => layout(w, { weight: 900, size: 76, maxW: 420, font: fx.font }));
    const cur = lays[idx], prev = lays[Math.max(0, idx - 1)], A = ctx.globalAlpha;
    const pillW = (idx ? prev.w + (cur.w - prev.w) * easeOutCubic(clamp(local / 0.35, 0, 1)) : cur.w) + 44, pillH = cur.size * 1.25;
    const hy = -pillH / 2 - head.h / 2 - 8, py = head.h / 2 - 2;
    ctx.save(); ctx.translate(0, hy); textSetup(ctx, head); legible(ctx, pal); ctx.fillStyle = inkOf(fx, pal);
    head.glyphs.forEach(g => ctx.fillText(g.ch, g.x, g.y)); ctx.restore();
    ctx.save(); ctx.translate(0, py);
    ctx.fillStyle = pal.accent; ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 18) : ctx.rect(-pillW / 2, -pillH / 2, pillW, pillH); ctx.fill();
    noShadow(ctx); ctx.beginPath(); ctx.rect(-pillW / 2, -pillH / 2, pillW, pillH); ctx.clip();
    ctx.fillStyle = '#ffffff';
    // Etiqueta = cómo cambia la palabra: subir (por defecto) | girar | enfocar | escala | caer
    const mode = String(fx.badge || '').toLowerCase(), sc = scaleOf(ctx), canFilter = typeof ctx.filter === 'string';
    const easeIn = p => p * p * p;
    const drawWord = (lay, phase, out) => {
      textSetup(ctx, lay);
      lay.glyphs.forEach((g, i) => {
        const p = clamp((phase - i * 0.03) / (out ? 0.3 : 0.45), 0, 1);
        let y = 0, sy = 1, k = 1, a, blur = 0;
        if (/gir|flip/.test(mode)) {
          const ang = out ? easeIn(p) * 90 : (1 - easeOutBack(p)) * -90, r = ang * Math.PI / 180;
          sy = Math.max(0.02, Math.cos(r)); y = Math.sin(r) * lay.size * 0.45; a = out ? 1 - p : Math.min(1, p * 2);
        } else if (/enfoc|blur/.test(mode)) {
          const e = easeOutCubic(p); y = (out ? -e : 1 - e) * pillH * 0.45; blur = (out ? e : 1 - e) * 10; a = out ? 1 - e : e;
        } else if (/escala|scale/.test(mode)) {
          const e = out ? easeOutCubic(p) : easeOutBack(p); k = out ? 1 + 0.7 * e : 0.35 + 0.65 * e; a = out ? 1 - e : Math.min(1, p * 1.6);
        } else if (/ca[eí]|drop/.test(mode)) {
          y = out ? easeIn(p) * pillH * 1.1 : -(1 - easeOutBack(p)) * pillH * 1.1; a = out ? 1 - p : Math.min(1, p * 2.5);
        } else {
          const e = easeOutCubic(clamp((phase - i * 0.03) / 0.35, 0, 1)); y = out ? -e * pillH : (1 - e) * pillH; a = out ? 1 - e : e;
        }
        if (a <= 0.003) return;
        ctx.save(); ctx.translate(g.x + g.cw / 2, g.y + y); ctx.scale(k, k * sy);
        if (blur > 0.2 && canFilter) ctx.filter = `blur(${(blur * sc).toFixed(2)}px)`;
        ctx.globalAlpha = A * a; ctx.fillText(g.ch, -g.cw / 2, 0); ctx.restore();
      });
    };
    if (idx > 0 && local < 0.6) drawWord(prev, local, true);
    drawWord(cur, idx === 0 ? local + 0.1 : local, false);
    ctx.restore(); ctx.globalAlpha = A;
    return { w: Math.max(head.w, pillW) + 30, h: head.h + pillH + 30 };
  }

  const W = [
    { id: 'tx-tech-text', icon: '📐', label: 'Tech Text (diseñador)', desc: 'Letras que se arman en píxeles, cuadro de selección que recorre el texto y salto en ola. Etiqueta: armado | medidas | tipeo', render: renderTechText, defaultDur: 4.4, defaults: { title: 'TU MARCA', badge: 'armado' } },
    { id: 'tx-split', icon: '🔠', label: 'Letras que suben (Split)', desc: 'Cada letra sube con rebote, una tras otra', render: renderSplit, defaultDur: 3, defaults: { title: 'EMPEZÁ HOY' } },
    { id: 'tx-blur', icon: '🌫️', label: 'Texto que se enfoca (Blur)', desc: 'Las palabras entran desenfocadas y se aclaran', render: renderBlur, defaultDur: 3, defaults: { title: 'ESTO CAMBIA TODO' } },
    { id: 'tx-shiny', icon: '✨', label: 'Texto con brillo (Shiny)', desc: 'Un destello recorre el texto en loop', render: renderShiny, defaultDur: 3.4, defaults: { title: 'PREMIUM' } },
    { id: 'tx-decrypt', icon: '🔐', label: 'Texto que se descifra', desc: 'Símbolos al azar que se revelan letra por letra', render: renderDecrypt, defaultDur: 3.2, defaults: { title: 'EL SECRETO' } },
    { id: 'tx-glitch', icon: '📺', label: 'Texto glitch', desc: 'Separación RGB y franjas con cortes digitales', render: renderGlitch, defaultDur: 3, defaults: { title: 'ERROR 404' } },
    { id: 'tx-rotating', icon: '🔁', label: 'Palabras que rotan', desc: 'Frase fija (título) + palabras que cambian en una píldora (subtítulo con |). Etiqueta: subir | girar | enfocar | escala | caer', render: renderRotating, defaultDur: 4.2, defaults: { title: 'Tu marca', subtitle: 'crece|vende|enamora' } }
  ];
  // Herramientas compartidas con text-fx2.js (Fuzzy, True Focus, Shatter)
  window.FabricaTextKit = { layout, splitLines, textSetup, legible, noShadow, scaleOf, noise, sstep, hexOk, inkOf, meas, RES, resolveFont };
  W.forEach(w => FX.registerWidget({ ...w, category: 'Textos animados', defaultX: 0.5, defaultY: 0.4, defaultScale: 1, autoHeadline: w.id !== 'tx-rotating',
    defaults: { subtitle: '', value: '', badge: '', theme: 'dark', ...w.defaults } }));
})();
