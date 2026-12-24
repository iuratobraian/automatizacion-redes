/* scene-fx.js — Escenas visuales para Motion Studio: imagen que se revela desde la niebla
 * (Refine Frame, como una IA que "genera" el resultado) y pared de tarjetas en 3D que se desliza
 * en columnas (Drift Wall). Todo en Canvas 2D y según el segundo del efecto (lp): la vista previa
 * y el MP4 exportado coinciden.
 */
(() => {
  'use strict';
  const FX = window.DynamicFX;
  if (!FX?.registerWidget || !FX.helpers) return;
  const { fitText, roundRectPath, easeOutCubic, clamp, TEXT_FONT } = FX.helpers;
  const RES = 2;
  const seg = (lp, at, len) => clamp((lp - at) / len, 0, 1);
  const parts = (t, max) => String(t || '').split('|').map(s => s.trim()).filter(Boolean).slice(0, max);
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const scaleOf = ctx => { try { const m = ctx.getTransform(); return Math.hypot(m.a, m.b) || 1; } catch (_) { return 1; } };
  function noise(...v) {
    let h = 2166136261;
    for (const x of v) { h = Math.imul(h ^ (x | 0), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; }
    return (h >>> 0) / 4294967296;
  }
  function hueOf(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return 24;
    const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (!d) return 24;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  }
  function wrapLines(ctx, text, maxW, maxLines) {
    const out = []; let line = '';
    for (const w of String(text || '').split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${w}` : w;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    }
    if (line) out.push(line);
    return out.slice(0, maxLines);
  }

  /* ================= Refine Frame ================= */
  const artCache = new Map();
  function artFor(title, emoji, accent, w, h) {
    const key = `${title}|${emoji}|${accent}`;
    if (artCache.has(key)) return artCache.get(key);
    const c = document.createElement('canvas'); c.width = w * RES; c.height = h * RES;
    const g = c.getContext('2d'); g.scale(RES, RES);
    const hue = hueOf(accent);
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, `hsl(${hue},70%,55%)`); bg.addColorStop(1, `hsl(${(hue + 250) % 360},60%,22%)`);
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 5; k++) {
      const x = noise(k, 1) * w, y = noise(k, 2) * h, r = 60 + noise(k, 3) * 120;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `hsla(${(hue + k * 47) % 360},85%,${55 + k * 6}%,0.75)`); rg.addColorStop(1, 'hsla(0,0%,100%,0)');
      g.fillStyle = rg; g.fillRect(0, 0, w, h);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 18; g.shadowOffsetY = 4;
    if (emoji) { g.font = `64px ${TEXT_FONT}`; g.fillText(emoji, w / 2, h * 0.3); }
    g.font = `900 40px ${TEXT_FONT}`;
    const lines = wrapLines(g, String(title || '').toUpperCase(), w - 50, 3), lh = 44, y0 = (emoji ? h * 0.62 : h / 2) - ((lines.length - 1) * lh) / 2;
    lines.forEach((l, i) => g.fillText(fitText(g, l, w - 40), w / 2, y0 + i * lh));
    if (artCache.size > 12) artCache.delete(artCache.keys().next().value);
    artCache.set(key, c);
    return c;
  }
  function renderRefine(ctx, fx, lp, dur, pal) {
    const w = 400, h = 300, r = 18, A = ctx.globalAlpha, sc = scaleOf(ctx), canFilter = typeof ctx.filter === 'string';
    const art = artFor(fx.title || 'Tu nuevo diseño', String(fx.badge || '✨'), pal.accent, w, h);
    const labels = parts(fx.subtitle || 'En cola|Generando|Refinando|Listo', 4);
    while (labels.length < 4) labels.push(['En cola', 'Generando', 'Refinando', 'Listo'][labels.length]);
    const D = Math.max(1.2, dur * 0.62), amount = easeInOut(seg(lp, 0.5, D)), rem = 1 - amount;
    const stage = lp < 0.5 ? 0 : amount < 0.47 ? 1 : amount < 1 ? 2 : 3;
    const doneAt = 0.5 + D;
    const pop = easeOutCubic(seg(lp, 0, 0.35));
    ctx.save(); ctx.globalAlpha = A * pop; ctx.scale(0.96 + 0.04 * pop, 0.96 + 0.04 * pop);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#1c1c1e'; roundRectPath(ctx, -w / 2, -h / 2, w, h, r); ctx.fill(); ctx.restore();
    ctx.save(); roundRectPath(ctx, -w / 2, -h / 2, w, h, r); ctx.clip();
    // Base borrosa y desaturada (la "niebla")
    const wait = stage === 0 ? 0.45 + 0.2 * (0.5 + 0.5 * Math.sin(lp * 2.6)) : 0.55 + 0.45 * amount;
    if (rem > 0.002) {
      ctx.save(); ctx.globalAlpha = A * pop * wait; const k = 1 + 0.04 * rem; ctx.scale(k, k);
      if (canFilter) ctx.filter = `blur(${(24 * rem * sc).toFixed(1)}px) saturate(${(0.6 + 0.4 * amount).toFixed(2)})`;
      ctx.drawImage(art, -w / 2, -h / 2, w, h); ctx.restore();
    }
    // Frente ondulado en diagonal que va dejando la imagen nítida
    const Dx = 0.48, Dy = -0.88, Px = 0.88, Py = 0.48, L = w / 2 * Dx + h / 2 * -Dy + 40, pos = -L + 2 * L * amount;
    const front = (extra) => {
      ctx.beginPath();
      for (let s = -360; s <= 360; s += 12) {
        const wob = 14 * Math.sin(s * 0.03 + lp * 2) + 8 * Math.sin(s * 0.07 - lp * 3);
        const d = pos + extra + wob, x = Dx * d + Px * s, y = Dy * d + Py * s;
        s === -360 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.lineTo(Dx * -900 + Px * 360, Dy * -900 + Py * 360); ctx.lineTo(Dx * -900 - Px * 360, Dy * -900 - Py * 360); ctx.closePath();
    };
    if (amount > 0.001) {
      if (rem > 0.002) {
        ctx.save(); front(18); ctx.clip(); ctx.globalAlpha = A * pop * 0.6;
        if (canFilter) ctx.filter = `blur(${(6 * sc).toFixed(1)}px)`;
        ctx.drawImage(art, -w / 2, -h / 2, w, h); ctx.restore();
        ctx.save(); front(0); ctx.clip(); ctx.drawImage(art, -w / 2, -h / 2, w, h); ctx.restore();
      } else ctx.drawImage(art, -w / 2, -h / 2, w, h);
    }
    // Niebla de colores y destellos que se van apagando
    if (rem > 0.01) {
      ctx.save(); ctx.globalCompositeOperation = 'screen'; const hue = hueOf(pal.accent);
      for (let k = 0; k < 5; k++) {
        const x = Math.sin(lp * (0.5 + k * 0.13) + k * 2) * w * 0.35, y = Math.cos(lp * (0.4 + k * 0.11) + k) * h * 0.32, rr = 90 + k * 22;
        const rg = ctx.createRadialGradient(x, y, 0, x, y, rr);
        rg.addColorStop(0, `hsla(${(hue + k * 60) % 360},80%,65%,${(0.32 * rem).toFixed(3)})`); rg.addColorStop(1, 'hsla(0,0%,100%,0)');
        ctx.fillStyle = rg; ctx.fillRect(-w / 2, -h / 2, w, h);
      }
      ctx.fillStyle = '#ffffff';
      for (let k = 0; k < 46; k++) {
        const blink = Math.pow(Math.max(0, 0.5 + 0.5 * Math.sin(noise(k, 4) * 62 + 2.8 * lp)), 3);
        ctx.globalAlpha = A * pop * rem * blink * 0.8;
        ctx.beginPath(); ctx.arc((noise(k, 1) - 0.5) * w, (noise(k, 2) - 0.5) * h, 1 + noise(k, 3) * 1.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
    // Estado abajo a la izquierda: gira mientras trabaja y se va 1,2 s después de "Listo"
    const hide = seg(lp, doneAt + 1.2, 0.2);
    if (hide < 1) {
      const label = labels[stage];
      ctx.font = `500 13px ${TEXT_FONT}`;
      const cw = ctx.measureText(label).width + 44, cx = -w / 2 + 10, cy = h / 2 - 40 + hide * 4;
      ctx.save(); ctx.globalAlpha = A * pop * (1 - hide);
      ctx.fillStyle = 'rgba(28,28,30,0.84)'; roundRectPath(ctx, cx, cy, cw, 30, 10); ctx.fill();
      ctx.lineWidth = 2; ctx.lineCap = 'round';
      if (stage === 3) {
        ctx.strokeStyle = '#4ade80'; ctx.beginPath(); ctx.moveTo(cx + 11, cy + 15); ctx.lineTo(cx + 15, cy + 19); ctx.lineTo(cx + 23, cy + 11); ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(245,245,245,0.8)'; const a = lp * Math.PI * 2 / 1.1;
        ctx.beginPath(); ctx.arc(cx + 17, cy + 15, 6, a, a + Math.PI * 1.4); ctx.stroke();
      }
      const lf = seg(lp, [0, 0.5, 0.5 + D * 0.47, doneAt][stage] - 0.001, 0.2);
      ctx.globalAlpha *= lf; ctx.fillStyle = '#f5f5f5'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(label, cx + 31, cy + 15.5);
      ctx.restore();
    }
    ctx.restore(); ctx.globalAlpha = A;
    return { w: w + 20, h: h + 20 };
  }

  /* ================= Drift Wall ================= */
  const DEF_ITEMS = 'Reels|Carruseles|Historias|Lives|Tutoriales|Testimonios|Detrás de escena|Tips|Ofertas|Preguntas|Antes y después|Novedades';
  const DEF_ICONS = '🎬|🖼️|📱|🔴|🎓|⭐|🎥|💡|🏷️|❓|✨|📣';
  let wallCanvas = null;
  const tileCache = new Map();
  let maskCanvas = null;
  function wallMask(W, H) {
    if (maskCanvas) return maskCanvas;
    const c = document.createElement('canvas'); c.width = W * RES; c.height = H * RES;
    const m = c.getContext('2d');
    m.setTransform(RES * 0.5 * W, 0, 0, RES * 0.54 * H, RES * W / 2, RES * 0.46 * H);
    const rg = m.createRadialGradient(0, 0, 0, 0, 0, 1); rg.addColorStop(0, '#000'); rg.addColorStop(0.55, '#000'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = rg; m.fillRect(-1, -1, 2, 2);
    m.globalCompositeOperation = 'destination-in'; m.setTransform(RES, 0, 0, RES, 0, 0);
    const lg = m.createLinearGradient(0, H, 0, 0); lg.addColorStop(0, '#000'); lg.addColorStop(0.4, '#000'); lg.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = lg; m.fillRect(0, 0, W, H);
    maskCanvas = c;
    return c;
  }
  function tileSprite(hue, icon, label, tw, th) {
    const key = `${hue}|${icon}|${label}`;
    if (tileCache.has(key)) return tileCache.get(key);
    const S = 2, c = document.createElement('canvas'); c.width = tw * S; c.height = th * S;
    const t = c.getContext('2d'); t.scale(S, S);
    const gr = t.createLinearGradient(0, 0, tw, th);
    gr.addColorStop(0, `hsl(${hue},65%,52%)`); gr.addColorStop(1, `hsl(${(hue + 25) % 360},70%,30%)`);
    t.fillStyle = gr; roundRectPath(t, 0, 0, tw, th, 14); t.fill();
    t.textAlign = 'center'; t.textBaseline = 'middle'; t.fillStyle = '#ffffff';
    if (icon) { t.font = `32px ${TEXT_FONT}`; t.fillText(icon, tw / 2, th * 0.38); }
    t.font = `700 16px ${TEXT_FONT}`; t.fillText(fitText(t, label, tw - 18), tw / 2, icon ? th * 0.74 : th / 2);
    if (tileCache.size > 60) tileCache.delete(tileCache.keys().next().value);
    tileCache.set(key, c);
    return c;
  }
  function renderDriftWall(ctx, fx, lp, dur, pal) {
    const W = 540, H = 760, A = ctx.globalAlpha;
    const items = parts(fx.subtitle || DEF_ITEMS, 18), icons = parts(fx.badge || DEF_ICONS, 18);
    if (!items.length) items.push('Tu contenido');
    if (!wallCanvas) wallCanvas = document.createElement('canvas');
    const cv = wallCanvas;
    if (cv.width !== W * RES || cv.height !== H * RES) { cv.width = W * RES; cv.height = H * RES; }
    const g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, cv.width, cv.height);
    const cols = 5, tw = 150, th = 100, gap = 14, unit = th + gap, colW = tw + gap;
    const P = 1200, depth = 120, sc0 = 1.18;
    const tilt = (16 + Math.sin(lp * 0.6) * 2) * Math.PI / 180, turn = (-14 + Math.sin(lp * 0.45) * 3) * Math.PI / 180;
    const cT = Math.cos(tilt), sT = Math.sin(tilt), cY = Math.cos(turn), sY = Math.sin(turn);
    const proj = (x, y, z) => {
      z -= depth;
      const x1 = x * cY + z * sY, z1 = -x * sY + z * cY;
      const y2 = y * cT - z1 * sT, z2 = y * sT + z1 * cT;
      const s = P / (P - z2 * sc0);
      return [x1 * sc0 * s + W / 2, y2 * sc0 * s + H * 0.46];
    };
    const hue0 = hueOf(pal.accent);
    // Una tarjeta "activa" se acerca a cámara cada 1,3 s
    const per = 1.3, slot = Math.floor(lp / per), local = lp - slot * per, actCol = [2, 1, 3, 2, 0, 4][slot % 6];
    const colItems = c => { const l = items.filter((_, i) => i % cols === c); return l.length ? l : [items[c % items.length]]; };
    const offsetOf = (c, t) => {
      const len = colItems(c).length, copyH = len * unit, v = 42 * (1 + 0.45 * (((c * 0.6180339887 + 0.35) % 1) * 2 - 1)) * (c % 2 ? -1 : 1);
      return copyH * ((c * 0.37) % 1) + v * t;
    };
    const actIdx = Math.round(offsetOf(actCol, slot * per) / unit);
    const lift = easeOutCubic(seg(local, 0, 0.42)) * (1 - seg(local, per - 0.35, 0.35));
    const drawTile = (c, idx, active) => {
      const list = colItems(c), j = ((idx % list.length) + list.length) % list.length, gi = items.indexOf(list[j]);
      const x0 = (c - (cols - 1) / 2) * colW - tw / 2, y0 = idx * unit - offsetOf(c, lp) - th / 2;
      const z = active ? 64 * lift : 0;
      const p00 = proj(x0, y0, z), p10 = proj(x0 + tw, y0, z), p01 = proj(x0, y0 + th, z);
      const mx = (p10[0] + p01[0]) / 2 - W / 2, my = (p10[1] + p01[1]) / 2 - H * 0.46;
      if ((mx / (0.5 * W + 110)) ** 2 + (my / (0.54 * H + 90)) ** 2 > 1 || my > H * 0.54 + 60) return;
      g.setTransform(RES * (p10[0] - p00[0]) / tw, RES * (p10[1] - p00[1]) / tw, RES * (p01[0] - p00[0]) / th, RES * (p01[1] - p00[1]) / th, RES * p00[0], RES * p00[1]);
      g.globalAlpha = active ? 0.55 + 0.45 * lift : 0.55;
      const hue = (hue0 + ((gi * 37) % 120) - 60 + 360) % 360, icon = icons.length ? icons[gi % icons.length] : '';
      const spr = tileSprite(hue, icon, list[j], tw, th);
      if (active && lift > 0.01) { g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 30 * lift * RES; g.shadowOffsetY = 14 * lift * RES; }
      g.drawImage(spr, 0, 0, tw, th);
      g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
    };
    let activeTile = null;
    for (let c = 0; c < cols; c++) {
      const off = offsetOf(c, lp), from = Math.floor((off - 640) / unit), to = Math.ceil((off + 640) / unit);
      for (let idx = from; idx <= to; idx++) {
        if (c === actCol && idx === actIdx) { activeTile = [c, idx]; continue; }
        drawTile(c, idx, false);
      }
    }
    if (activeTile) drawTile(activeTile[0], activeTile[1], true);
    // Bordes que se desvanecen (óvalo + degradé hacia arriba)
    g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in';
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(wallMask(W, H), 0, 0);
    g.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = A * seg(lp, 0, 0.6);
    ctx.drawImage(cv, -W / 2, -H / 2, W, H);
    // Título encima (opcional)
    const title = String(fx.title || '').trim();
    if (title) {
      const e = easeOutCubic(seg(lp, 0.4, 0.6));
      ctx.save(); ctx.globalAlpha = A * e; ctx.font = `900 54px ${TEXT_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 4; ctx.fillStyle = '#ffffff';
      const lines = wrapLines(ctx, title, W - 60, 3);
      lines.forEach((l, i) => ctx.fillText(fitText(ctx, l, W - 40), 0, (i - (lines.length - 1) / 2) * 60 + (1 - e) * 20));
      ctx.restore();
    }
    ctx.globalAlpha = A;
    return { w: W, h: H };
  }

  const WIDGETS = [
    { id: 'mx-refine-frame', icon: '🪄', label: 'Imagen que se revela (IA)', desc: 'Sale de una niebla de colores y se vuelve nítida, con estado «Generando → Listo». Título = texto de la imagen, etiqueta = emoji, subtítulo = 4 estados con |', render: renderRefine, defaultY: 0.42, defaultDur: 4.4, defaults: { title: 'Tu nuevo diseño', badge: '✨', subtitle: 'En cola|Generando|Refinando|Listo', theme: 'dark' } },
    { id: 'mx-drift-wall', icon: '🧱', label: 'Pared de tarjetas 3D', desc: 'Columnas de tarjetas que se deslizan en 3D y una se acerca a cámara. Subtítulo = tarjetas con |, etiqueta = íconos con |, título encima (opcional)', render: renderDriftWall, defaultY: 0.5, defaultDur: 5, defaults: { title: 'Todo lo que hacemos', subtitle: DEF_ITEMS, badge: DEF_ICONS, theme: 'dark' } }
  ];
  WIDGETS.forEach(w => FX.registerWidget({ ...w, category: 'Motion Studio', motionScene: true, defaultX: 0.5, defaultScale: 1 }));
})();
