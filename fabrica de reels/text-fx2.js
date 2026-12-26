/* text-fx2.js — Más textos animados para la Fábrica de Reels: Fuzzy (texto con interferencia),
 * True Focus (palabras que se enfocan con un marco) y Shatter (letras que se arman y se rompen en
 * pedazos). Igual que text-fx.js: todo depende del segundo del efecto (lp), así la vista previa y el
 * MP4 exportado son idénticos, y el autopiloto los puede elegir como titular.
 *
 * Campos: título → texto (| corta línea) · valor → color #hex del texto · etiqueta → variante
 *   Fuzzy: suave | fuerte | rgb | glitch · True Focus: esquinas | caja | subrayado | resaltado
 *   Shatter: completo | armar | romper
 */
(() => {
  'use strict';
  const FX = window.DynamicFX;
  const K = window.FabricaTextKit;
  if (!FX?.registerWidget || !FX.helpers || !K) return;
  const { clamp, easeOutCubic, TEXT_FONT } = FX.helpers;
  const { layout, textSetup, legible, noShadow, scaleOf, noise, inkOf, meas, RES } = K;
  const resolveFont = K.resolveFont || ((_, w = 900) => ({ stack: TEXT_FONT, weight: w, sizeBoost: 1 }));
  const isDark = pal => pal.ink === '#f8fafc';
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  /* Texto pre-dibujado (con sombra) en un canvas auxiliar, cacheado */
  const texCache = new Map();
  function textTex(lay, ink, dark) {
    const key = `${lay.font}|${lay.lines.map(l => l.text).join('/')}|${ink}|${dark}`;
    if (texCache.has(key)) return texCache.get(key);
    const pad = 26, c = document.createElement('canvas');
    c.width = Math.ceil((lay.w + pad * 2) * RES); c.height = Math.ceil((lay.h + pad * 2) * RES);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(RES, 0, 0, RES, (lay.w / 2 + pad) * RES, (lay.h / 2 + pad) * RES);
    textSetup(g, lay); g.fillStyle = ink;
    g.shadowColor = dark ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.12)'; g.shadowBlur = 14 * RES; g.shadowOffsetY = 3 * RES;
    lay.glyphs.forEach(gl => g.fillText(gl.ch, gl.x, gl.y));
    const tex = { c, g, pad, key, w: lay.w + pad * 2, h: lay.h + pad * 2 };
    if (texCache.size > 30) texCache.delete(texCache.keys().next().value);
    texCache.set(key, tex);
    return tex;
  }

  /* ================= Fuzzy ================= */
  function renderFuzzy(ctx, fx, lp, dur, pal) {
    const lay = layout(String(fx.title || 'SIN SEÑAL'), { font: fx.font }), A = ctx.globalAlpha, dark = isDark(pal);
    const mode = String(fx.badge || 'suave').toLowerCase();
    const base = /fuerte/.test(mode) ? 0.45 : 0.18, range = 30;
    // Entrada: arranca muy borroso (2×) y se calma; el modo glitch mete golpes cada 2 s
    const ip = clamp(lp / 1.4, 0, 1), env = Math.pow(1 - ip, 2.5);
    let level = base + (2 - base) * env, energy = env;
    if (/glitch/.test(mode) && lp > 1.4) {
      const ph = (lp - 1.4) % 2;
      if (ph > 1.78) { level = 1.2; energy = Math.max(energy, 0.6); }
    }
    const step = 1.5 * (1 + 3 * energy * energy), amp = level * range, tick = Math.floor(lp * 30);
    const split = /rgb|glitch/.test(mode);
    const fade = ip < 0.3 ? 1 - Math.pow(1 - ip / 0.3, 2) : 1;
    const ox = -lay.w / 2, oy = -lay.h / 2;
    const slices = (tex, shift, seed) => {
      for (let y = 0, k = 0; y < tex.h; y += step, k++) {
        const off = amp < 0.5 ? 0 : Math.round((noise(k, tick, seed) - 0.5) * amp);
        const h = Math.min(step, tex.h - y);
        ctx.drawImage(tex.c, 0, y * RES, tex.c.width, h * RES, ox - tex.pad + off + shift, oy - tex.pad + y, tex.w, h);
      }
    };
    if (split) {
      const s = 2 + level * range * 0.18;
      ctx.globalAlpha = A * fade * 0.8;
      slices(textTex(lay, '#ff2d55', dark), -s, 11);
      slices(textTex(lay, '#22d3ee', dark), s, 13);
    }
    ctx.globalAlpha = A * fade;
    slices(textTex(lay, inkOf(fx, pal), dark), 0, 7);
    ctx.globalAlpha = A;
    return { w: lay.w + range + 30, h: lay.h + 30 };
  }

  /* ================= True Focus ================= */
  const focusCache = new Map();
  function focusLayout(text, font = '') {
    const key = `${text}|${font || ''}`;
    if (focusCache.has(key)) return focusCache.get(key);
    const words = String(text || '').split(/[\s|]+/).filter(Boolean).slice(0, 8);
    if (!words.length) words.push('Foco');
    const { stack, weight: effW, sizeBoost } = resolveFont(font, 900);
    let size = Math.min(110, Math.round(92 * sizeBoost)), lines;
    for (;;) {
      meas.font = `${effW} ${size}px ${stack}`;
      const gap = size * 0.32, maxW = 460;
      lines = []; let cur = [], curW = 0;
      for (const t of words) {
        const w = meas.measureText(t).width;
        if (cur.length && curW + gap + w > maxW) { lines.push({ items: cur, w: curW }); cur = []; curW = 0; }
        curW += (cur.length ? gap : 0) + w; cur.push({ t, w });
      }
      lines.push({ items: cur, w: curW });
      if ((lines.length <= 3 && lines.every(l => l.w <= maxW)) || size <= 30) break;
      size -= 4;
    }
    const gap = size * 0.32, lineH = size * 1.3, out = [];
    lines.forEach((l, li) => {
      let x = -l.w / 2;
      const y = (li - (lines.length - 1) / 2) * lineH;
      l.items.forEach(it => { out.push({ t: it.t, x, y, w: it.w }); x += it.w + gap; });
    });
    const res = { font: `${effW} ${size}px ${stack}`, size, words: out, w: Math.max(...lines.map(l => l.w)), h: lines.length * lineH };
    if (focusCache.size > 40) focusCache.delete(focusCache.keys().next().value);
    focusCache.set(key, res);
    return res;
  }
  function renderTrueFocus(ctx, fx, lp, dur, pal) {
    const lay = focusLayout(String(fx.title || 'Enfocate en lo importante'), fx.font), A = ctx.globalAlpha;
    const ink = inkOf(fx, pal), sc = scaleOf(ctx), canFilter = typeof ctx.filter === 'string';
    const n = lay.words.length, per = clamp((dur - 0.3) / Math.max(1, n), 0.9, 1.6), anim = Math.min(0.5, per * 0.4);
    const slot = Math.floor(lp / per), idx = slot % n, prev = (idx - 1 + n) % n, local = lp - slot * per;
    const e = slot === 0 ? 1 : easeInOut(clamp(local / anim, 0, 1));
    const intro = easeOutCubic(clamp(lp / 0.4, 0, 1));
    const rect = w => ({ x: w.x, y: w.y - lay.size * 0.42, w: w.w, h: lay.size * 0.84 });
    const r0 = rect(lay.words[slot === 0 ? idx : prev]), r1 = rect(lay.words[idx]);
    const R = { x: r0.x + (r1.x - r0.x) * e, y: r0.y + (r1.y - r0.y) * e, w: r0.w + (r1.w - r0.w) * e, h: r0.h + (r1.h - r0.h) * e };
    const mode = String(fx.badge || 'esquinas').toLowerCase(), G = 10;
    ctx.globalAlpha = A * intro;
    if (/resalt/.test(mode)) {
      ctx.save(); ctx.fillStyle = pal.accent; ctx.globalAlpha = A * intro * 0.35;
      ctx.beginPath(); ctx.roundRect(R.x - R.h * 0.14, R.y + R.h * 0.04, R.w + R.h * 0.28, R.h * 0.92, 8); ctx.fill(); ctx.restore();
    }
    ctx.font = lay.font; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = ink;
    lay.words.forEach((w, i) => {
      const focus = i === idx ? e : (i === prev && slot > 0 ? 1 - e : 0);
      ctx.save(); legible(ctx, pal, focus > 0.6);
      const b = (1 - focus) * 5;
      if (canFilter && b > 0.2) ctx.filter = `blur(${(b * sc).toFixed(2)}px)`;
      ctx.globalAlpha = A * intro; ctx.fillText(w.t, w.x, w.y); ctx.restore();
    });
    ctx.save(); noShadow(ctx); ctx.strokeStyle = pal.accent; ctx.fillStyle = pal.accent; ctx.lineWidth = 3;
    ctx.shadowColor = pal.accent; ctx.shadowBlur = 8 * sc; ctx.globalAlpha = A * intro;
    const x1 = R.x - G, y1 = R.y - G, x2 = R.x + R.w + G, y2 = R.y + R.h + G, c = 16;
    if (/caja/.test(mode)) { ctx.beginPath(); ctx.roundRect(x1, y1, x2 - x1, y2 - y1, 6); ctx.stroke(); }
    else if (/subray/.test(mode)) { ctx.beginPath(); ctx.roundRect(R.x, R.y + R.h + G * 0.4, R.w, 4, 2); ctx.fill(); }
    else if (!/resalt/.test(mode)) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
      [[x1, y1, 1, 1], [x2, y1, -1, 1], [x1, y2, 1, -1], [x2, y2, -1, -1]].forEach(([x, y, sx, sy]) => {
        ctx.moveTo(x + sx * c, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * c);
      });
      ctx.stroke();
    }
    ctx.restore(); ctx.globalAlpha = A;
    return { w: lay.w + 50, h: lay.h + 40 };
  }

  /* ================= Shatter ================= */
  const shardCache = new Map();
  function shardsFor(lay, tex) {
    if (shardCache.has(tex.key)) return shardCache.get(tex.key);
    const cs = Math.max(14, lay.size * 0.34), cols = Math.max(4, Math.ceil(lay.w / cs)), rows = Math.max(2, Math.ceil(lay.h / cs));
    const x0 = -lay.w / 2 - 6, y0 = -lay.h / 2 - 6, cw = (lay.w + 12) / cols, ch = (lay.h + 12) / rows;
    const V = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const edge = i === 0 || j === 0 || i === cols || j === rows;
      V.push([x0 + i * cw + (edge ? 0 : (noise(i, j, 1) - 0.5) * cw * 0.6), y0 + j * ch + (edge ? 0 : (noise(i, j, 2) - 0.5) * ch * 0.6)]);
    }
    const data = tex.g.getImageData(0, 0, tex.c.width, tex.c.height).data;
    const alphaAt = (x, y) => {
      const px = Math.round((x + tex.w / 2) * RES), py = Math.round((y + tex.h / 2) * RES);
      if (px < 0 || py < 0 || px >= tex.c.width || py >= tex.c.height) return 0;
      return data[(py * tex.c.width + px) * 4 + 3];
    };
    const out = [];
    const v = (i, j) => V[j * (cols + 1) + i];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
      const tris = (i + j) % 2 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
      tris.forEach((p, t) => {
        const cx = (p[0][0] + p[1][0] + p[2][0]) / 3, cy = (p[0][1] + p[1][1] + p[2][1]) / 3;
        const probes = [[cx, cy], ...p.map(q => [(q[0] + cx) / 2, (q[1] + cy) / 2])];
        if (!probes.some(([x, y]) => alphaAt(x, y) > 60)) return;
        const k = out.length + 1;
        const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
        const bx = Math.max(-tex.w / 2, Math.min(...xs) - 2), by = Math.max(-tex.h / 2, Math.min(...ys) - 2);
        const bw = Math.min(tex.w / 2, Math.max(...xs) + 2) - bx, bh = Math.min(tex.h / 2, Math.max(...ys) + 2) - by;
        out.push({ p, cx, cy, k, bb: [bx, by, bw, bh], along: clamp((cx + lay.w / 2) / Math.max(1, lay.w), 0, 1),
          dir: Math.atan2(cy + 0.001, cx) + (noise(k, i, j, t) - 0.5) * 1.3, dist: lay.size * (0.8 + 1.4 * noise(k, 7)),
          rot: (noise(k, 8) - 0.5) * 2.4, rot2: (noise(k, 9) - 0.5) * 3 });
      });
    }
    if (shardCache.size > 20) shardCache.delete(shardCache.keys().next().value);
    shardCache.set(tex.key, out);
    return out;
  }
  function renderShatter(ctx, fx, lp, dur, pal) {
    const lay = layout(String(fx.title || 'ROMPÉ LAS REGLAS'), { font: fx.font }), A = ctx.globalAlpha;
    const tex = textTex(lay, inkOf(fx, pal), isDark(pal)), shards = shardsFor(lay, tex);
    const mode = String(fx.badge || 'completo').toLowerCase();
    const assemble = !/romper/.test(mode);
    const exitAt = /armar/.test(mode) ? Infinity : /romper/.test(mode) ? clamp(dur * 0.45, 1, Math.max(1, dur - 1)) : Math.max(1.8, dur - 1.1);
    const drawWhole = () => ctx.drawImage(tex.c, -tex.w / 2, -tex.h / 2, tex.w, tex.h);
    // Golpe antes de romperse: grietas de color y temblor
    const crack = lp > exitAt - 0.2 && lp < exitAt + 0.12 ? Math.sin(clamp((lp - exitAt + 0.2) / 0.32, 0, 1) * Math.PI) : 0;
    ctx.save();
    if (crack) ctx.translate((noise(Math.floor(lp * 40), 1) - 0.5) * 6 * crack, (noise(Math.floor(lp * 40), 2) - 0.5) * 6 * crack);
    const settled = (assemble ? lp > 1.25 : lp > 0.2) && lp < exitAt;
    if (settled) {
      drawWhole();
    } else {
      shards.forEach(s => {
        const d = 0.05 + 0.45 * s.along + 0.12 * noise(s.k, 3);
        const u = assemble ? 1 - easeOutCubic(clamp((lp - d) / 0.6, 0, 1)) : 0;
        const vv = Number.isFinite(exitAt) ? clamp((lp - exitAt - 0.1 * noise(s.k, 5)) / 0.9, 0, 1) : 0, ve = vv * vv;
        const alpha = (assemble ? Math.sqrt(1 - u) : clamp(lp / 0.2, 0, 1)) * (1 - vv);
        if (alpha <= 0.01) return;
        const ox = Math.cos(s.dir) * s.dist * (u + ve * 1.6), oy = Math.sin(s.dir) * s.dist * (u * 0.8 + ve * 1.2) + 320 * ve;
        ctx.save(); ctx.globalAlpha = A * alpha;
        ctx.translate(s.cx + ox, s.cy + oy); ctx.rotate(s.rot * u + s.rot2 * ve * 3);
        const k = 1 - 0.3 * vv; ctx.scale(k, k); ctx.translate(-s.cx, -s.cy);
        ctx.beginPath(); ctx.moveTo(s.p[0][0], s.p[0][1]); ctx.lineTo(s.p[1][0], s.p[1][1]); ctx.lineTo(s.p[2][0], s.p[2][1]); ctx.closePath();
        ctx.clip();
        const [bx, by, bw, bh] = s.bb;
        if (bw > 0 && bh > 0) ctx.drawImage(tex.c, (bx + tex.w / 2) * RES, (by + tex.h / 2) * RES, bw * RES, bh * RES, bx, by, bw, bh);
        ctx.restore();
      });
    }
    if (crack > 0.02) {
      ctx.save(); noShadow(ctx); ctx.strokeStyle = pal.accent; ctx.lineWidth = 1.4; ctx.globalAlpha = A * crack;
      ctx.beginPath();
      shards.forEach(s => { if (noise(s.k, 21) < 0.55) { ctx.moveTo(s.p[0][0], s.p[0][1]); ctx.lineTo(s.p[1][0], s.p[1][1]); ctx.lineTo(s.p[2][0], s.p[2][1]); } });
      ctx.stroke(); ctx.restore();
    }
    ctx.restore(); ctx.globalAlpha = A;
    return { w: lay.w + 40, h: lay.h + 40 };
  }

  const W = [
    { id: 'tx-fuzzy', icon: '📡', label: 'Texto con interferencia (Fuzzy)', desc: 'Franjas que tiemblan como señal de TV, entra muy distorsionado y se calma. Etiqueta: suave | fuerte | rgb | glitch', render: renderFuzzy, defaultDur: 3.4, defaults: { title: 'SIN SEÑAL', badge: 'rgb' } },
    { id: 'tx-true-focus', icon: '🎯', label: 'Palabras en foco (True Focus)', desc: 'Un marco salta de palabra en palabra y solo esa queda nítida. Etiqueta: esquinas | caja | subrayado | resaltado', render: renderTrueFocus, defaultDur: 4.4, defaults: { title: 'Enfocate en lo importante', badge: 'esquinas' } },
    { id: 'tx-shatter', icon: '💥', label: 'Texto que se rompe (Shatter)', desc: 'Los pedazos vuelan y arman el texto; al final se agrieta y estalla. Etiqueta: completo | armar | romper', render: renderShatter, defaultDur: 4, defaults: { title: 'ROMPÉ LAS REGLAS', badge: 'completo' } }
  ];
  W.forEach(w => FX.registerWidget({ ...w, category: 'Textos animados', defaultX: 0.5, defaultY: 0.4, defaultScale: 1, autoHeadline: true,
    defaults: { subtitle: '', value: '', badge: '', theme: 'dark', ...w.defaults } }));
})();
