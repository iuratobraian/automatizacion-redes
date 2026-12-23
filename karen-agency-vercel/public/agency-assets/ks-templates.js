/* ks-templates.js — Plantillas de feed con el estilo Karen Studio (negro + violeta con brillo).
 * Dibuja en Canvas 2D, sin servidor, láminas de 1080 × 1350 (4:5, feed) listas para publicar.
 * La marca (KS · KAREN STUDIO · frase) es de cada cliente: se pasa en `brand`, nada está fijo.
 *
 * Tipografías: Títulos Montserrat ExtraBold · Subtítulos Poppins Medium · Textos DM Sans ·
 *              Manuscrita Caveat · Palabra destacada Montserrat Bold Italic.
 *
 * API:
 *   KSTemplates.list                         → [{ id, name, photo, fields }]
 *   KSTemplates.render(slide, brand, opts)   → Promise<canvas>   (slide: { template, img, title, highlight, ... })
 *   KSTemplates.ring(img, styleId, brand)    → Promise<canvas>   (foto de perfil con aro de color, 1080 × 1080)
 *   KSTemplates.rings                        → [{ id, name }]
 *   KSTemplates.defaultBrand                 → marca de la agencia (se puede cambiar por cliente)
 *   KSTemplates.loadImage(url|File)          → Promise<HTMLImageElement>
 */
(() => {
  'use strict';
  const W = 1080, H = 1350;
  const F = {
    title: '"Montserrat", "Plus Jakarta Sans", sans-serif',
    sub: '"Poppins", "Plus Jakarta Sans", sans-serif',
    body: '"DM Sans", "Plus Jakarta Sans", sans-serif',
    script: '"Caveat", "Segoe Script", cursive'
  };
  // Sin marca fija: cada cliente pone la suya (sigla, nombre, frase, logo). Vacío = no se dibuja.
  const defaultBrand = { mono: '', name: '', tagline: '', accent: '#8b3dff', accent2: '#c084fc', logoUrl: '', signature: '', cta: 'Hablemos de tu proyecto' };
  // Firma de la agencia: solo para el aro de la foto de perfil
  const agencyBrand = { ...defaultBrand, mono: 'KS', name: 'KAREN STUDIO' };

  // ── Fuentes ──
  let fontsReady = null;
  function loadFonts() {
    if (fontsReady) return fontsReady;
    if (!document.getElementById('ksTplFonts')) {
      const l = document.createElement('link');
      l.id = 'ksTplFonts'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,300;0,500;0,700;0,800;0,900;1,700;1,800&family=Poppins:wght@400;500;600&family=DM+Sans:wght@400;500;700&family=Caveat:wght@600;700&display=swap';
      document.head.appendChild(l);
    }
    const want = ['800 40px Montserrat', 'italic 700 40px Montserrat', '300 40px Montserrat', '500 40px Montserrat', '500 40px Poppins', '400 40px "DM Sans"', '700 40px Caveat'];
    fontsReady = Promise.race([
      Promise.all(want.map(f => document.fonts.load(f).catch(() => null))),
      new Promise(r => setTimeout(r, 4000))
    ]);
    return fontsReady;
  }

  // ── Íconos de línea (24 × 24) ──
  const ICONS = {
    chart: 'M3 21h18 M6 17v-3 M10 17V11 M14 17V8 M18 17V5 M14 5h4v4',
    web: 'M3 4h18v12H3z M8 20h8 M12 16v4 M12 6.5a3.5 3.5 0 1 0 0.01 0 M8.5 10h7 M12 6.5c-1.2 1-1.2 6 0 7 M12 6.5c1.2 1 1.2 6 0 7',
    cart: 'M2 4h3l2.5 11h11l2.2-8H6.3 M9 20.2a1.2 1.2 0 1 0 0.01 0 M17 20.2a1.2 1.2 0 1 0 0.01 0',
    megaphone: 'M3 10v4h3l6 4V6L6 10z M15 9.5a3 3 0 0 1 0 5 M17.5 7a6.5 6.5 0 0 1 0 10 M7 14l1 5h2.5',
    code: 'M3 5h18v14H3z M3 9h18 M6 7h.01 M8 7h.01 M10.5 13l-2 2 2 2 M13.5 13l2 2-2 2',
    bag: 'M5 8h14l-1.2 12H6.2z M9 8V6.5a3 3 0 0 1 6 0V8',
    check: 'M12 3a9 9 0 1 0 0.01 0 M8 12.3l2.8 2.8L16.5 9',
    bulb: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.8 10.6c.7.6 1 1.4 1 2.4h5.6c0-1 .3-1.8 1-2.4A6 6 0 0 0 12 3z',
    heart: 'M12 20s-7.5-4.6-9.2-9.3A4.6 4.6 0 0 1 12 7.4a4.6 4.6 0 0 1 9.2 3.3C19.5 15.4 12 20 12 20z',
    users: 'M9 11.5a3.2 3.2 0 1 0 0.01 0 M3 20a6 6 0 0 1 12 0 M17 11a2.6 2.6 0 1 0 0.01 0 M16 14.2a5 5 0 0 1 5.5 5.3',
    target: 'M12 3a9 9 0 1 0 0.01 0 M12 7.5a4.5 4.5 0 1 0 0.01 0 M12 11a1 1 0 1 0 0.01 0',
    chat: 'M4 4h16v11H9l-5 4z M8 9h8 M8 12h5',
    ai: 'M7 7h10v10H7z M10 3v4 M14 3v4 M10 17v4 M14 17v4 M3 10h4 M3 14h4 M17 10h4 M17 14h4',
    whatsapp: 'M12 3a9 9 0 0 0-7.8 13.4L3 21l4.7-1.2A9 9 0 1 0 12 3z M9.2 8.3c-.4.5-.6 1.3-.2 2.4 1 2.6 3.1 4.4 5.5 5 1 .3 1.8 0 2.2-.5l.3-1-2-1-.9 1c-1.4-.5-2.6-1.7-3.1-3.1l1-.9-1-2z',
    star: 'M12 3l2.7 5.6 6.1.8-4.4 4.2 1.1 6-5.5-3-5.5 3 1.1-6L3.2 9.4l6.1-.8z',
    arrow: 'M5 12h14 M13 6l6 6-6 6',
    cursor: 'M5 3l13 6.5-5.5 1.8L10.7 17z M13 13l5 5'
  };
  const ICON_LIST = Object.keys(ICONS);
  const iconPath = {};
  function icon(ctx, name, x, y, size, color, lw = 1.7) {
    if (!ICONS[name]) return;
    iconPath[name] = iconPath[name] || new Path2D(ICONS[name]);
    ctx.save();
    ctx.translate(x, y); ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.stroke(iconPath[name]);
    ctx.restore();
  }

  // ── Utilidades ──
  const hexOk = v => /^#[0-9a-f]{6}$/i.test(String(v || ''));
  function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
  function brandOf(b) {
    const x = { ...defaultBrand, ...(b || {}) };
    if (!hexOk(x.accent)) x.accent = defaultBrand.accent;
    if (!hexOk(x.accent2)) x.accent2 = defaultBrand.accent2;
    return x;
  }
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('No se pudo cargar la imagen'));
      img.src = src instanceof Blob ? URL.createObjectURL(src) : src;
    });
  }
  function roundPoly(ctx, pts, r) {
    ctx.beginPath();
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
      const mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      if (i === 0) ctx.moveTo(mid[0], mid[1]);
      ctx.arcTo(p1[0], p1[1], (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, r);
    }
    ctx.closePath();
  }
  function wrap(ctx, text, maxW) {
    const out = [];
    String(text || '').split('\n').forEach(par => {
      let cur = '';
      par.split(/\s+/).filter(Boolean).forEach(w => {
        const t = cur ? `${cur} ${w}` : w;
        if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t;
      });
      if (cur) out.push(cur);
    });
    return out;
  }
  // Ajusta el tamaño de letra para que entre en `maxW` y no supere `maxLines`.
  function fit(ctx, text, font, size, maxW, maxLines, min = 28) {
    let s = size, lines;
    for (; s >= min; s -= 4) {
      ctx.font = font(s);
      lines = wrap(ctx, text, maxW);
      if (lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= maxW)) break;
    }
    return { size: Math.max(s, min), lines: lines || [] };
  }

  // ── Fondo: negro con brillos violetas y trazos de luz ──
  function background(ctx, b, seed = 1, H = 1350) {
    ctx.fillStyle = '#07060c'; ctx.fillRect(0, 0, W, H);
    const g1 = ctx.createRadialGradient(W * 0.95, -40, 10, W * 0.95, -40, 700);
    g1.addColorStop(0, rgba(b.accent, 0.42)); g1.addColorStop(1, rgba(b.accent, 0));
    ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H);
    const g2 = ctx.createRadialGradient(-60, H + 40, 10, -60, H + 40, 760);
    g2.addColorStop(0, rgba(b.accent, 0.38)); g2.addColorStop(1, rgba(b.accent, 0));
    ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);
    streak(ctx, b, [[W * 0.55, -20], [W * 0.82, 60], [W + 30, 230]], 4);
    streak(ctx, b, [[-30, H - 260], [W * 0.18, H - 90], [W * 0.42, H + 30]], 5);
    if (seed % 2) streak(ctx, b, [[W * 0.7, H + 20], [W * 0.9, H - 120], [W + 40, H - 160]], 3);
  }
  function streak(ctx, b, [p0, c, p1], width) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowColor = b.accent; ctx.shadowBlur = 30;
    ctx.strokeStyle = rgba(b.accent2, 0.9); ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.quadraticCurveTo(c[0], c[1], p1[0], p1[1]); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = Math.max(1, width / 3);
    ctx.stroke();
    ctx.restore();
  }

  // ── Foto dentro de una forma, con ajustes (zoom, encuadre, brillo, contraste, color, calidez) ──
  function adjFilter(a = {}) {
    const f = [];
    if (a.bright != null && a.bright !== 100) f.push(`brightness(${a.bright}%)`);
    if (a.contrast != null && a.contrast !== 100) f.push(`contrast(${a.contrast}%)`);
    if (a.sat != null && a.sat !== 100) f.push(`saturate(${a.sat}%)`);
    if (a.bw) f.push('grayscale(100%)');
    if (a.blur) f.push(`blur(${a.blur}px)`);
    return f.join(' ') || 'none';
  }
  function drawPhoto(ctx, img, x, y, w, h, a = {}) {
    if (!img) {
      ctx.fillStyle = '#16131f'; ctx.fillRect(x, y, w, h);
      icon(ctx, 'web', x + w / 2 - 40, y + h / 2 - 40, 80, 'rgba(255,255,255,0.25)', 1.2);
      return;
    }
    const zoom = Math.max(1, (a.zoom || 100) / 100);
    const s = Math.max(w / img.width, h / img.height) * zoom;
    const dw = img.width * s, dh = img.height * s;
    const ox = (dw - w) * (0.5 + (a.x || 0) / 200), oy = (dh - h) * (0.5 + (a.y || 0) / 200);
    ctx.save();
    ctx.filter = adjFilter(a);
    ctx.drawImage(img, x - ox, y - oy, dw, dh);
    ctx.filter = 'none';
    if (a.warm) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = a.warm > 0 ? `rgba(255,150,40,${Math.min(0.6, a.warm / 100)})` : `rgba(40,120,255,${Math.min(0.6, -a.warm / 100)})`;
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
  }
  function framedPhoto(ctx, b, img, pts, a, r = 60) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const bx = Math.min(...xs), by = Math.min(...ys), bw = Math.max(...xs) - bx, bh = Math.max(...ys) - by;
    ctx.save();
    roundPoly(ctx, pts, r); ctx.clip();
    drawPhoto(ctx, img, bx, by, bw, bh, a);
    ctx.restore();
    ctx.save();
    roundPoly(ctx, pts, r);
    ctx.shadowColor = b.accent; ctx.shadowBlur = 40;
    ctx.strokeStyle = b.accent; ctx.lineWidth = 8; ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = rgba(b.accent2, 0.9); ctx.lineWidth = 3; ctx.stroke();
    ctx.restore();
  }
  function circlePhoto(ctx, b, img, cx, cy, r, a, arc = true) {
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    drawPhoto(ctx, img, cx - r, cy - r, r * 2, r * 2, a); ctx.restore();
    ctx.save(); ctx.shadowColor = b.accent; ctx.shadowBlur = 40; ctx.strokeStyle = b.accent; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    if (arc) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.shadowColor = '#fff'; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(cx, cy, r + 26, 0.05 * Math.PI, 0.55 * Math.PI); ctx.stroke(); ctx.restore();
    }
  }

  // ── Bloques de texto ──
  function brandBlock(ctx, b, x, y, align = 'left', scale = 1, textColor = null) {
    ctx.save();
    ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = textColor || '#fff';
    let top = y;
    if (b._logo) {
      const h = 110 * scale, w = b._logo.width * (h / b._logo.height);
      const lx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
      ctx.drawImage(b._logo, lx, top, w, h); top += h + 18 * scale;
    } else if (b.mono) {
      ctx.font = `300 ${110 * scale}px ${F.title}`;
      ctx.fillText(b.mono, x, top + 95 * scale); top += 120 * scale;
    }
    if (b.name) {
      ctx.font = `500 ${30 * scale}px ${F.title}`;
      ctx.letterSpacing = `${9 * scale}px`;
      ctx.fillText(b.name, x, top + 26 * scale); top += 44 * scale;
    }
    if (b.tagline) {
      ctx.font = `600 ${15 * scale}px ${F.title}`;
      ctx.letterSpacing = `${2.5 * scale}px`; ctx.fillStyle = textColor || 'rgba(255,255,255,0.75)';
      ctx.fillText(b.tagline, x, top + 12 * scale); top += 26 * scale;
    }
    ctx.restore();
    return top;
  }
  // Título blanco + palabra destacada en violeta (Montserrat Bold Italic). Devuelve el y final.
  function titleBlock(ctx, b, title, highlight, x, y, maxW, align = 'left', size = 104) {
    ctx.save(); ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    let cy = y;
    if (title) {
      const t = fit(ctx, title, s => `800 ${s}px ${F.title}`, size, maxW, 3, 44);
      ctx.font = `800 ${t.size}px ${F.title}`; ctx.fillStyle = '#fff';
      ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 18;
      t.lines.forEach(l => { cy += t.size * 1.02; ctx.fillText(l, x, cy); });
      size = t.size;
    }
    if (highlight) {
      const t = fit(ctx, highlight, s => `italic 800 ${s}px ${F.title}`, size * 1.05, maxW, 2, 44);
      ctx.font = `italic 800 ${t.size}px ${F.title}`;
      t.lines.forEach(l => {
        cy += t.size * 1.02;
        const w = ctx.measureText(l).width;
        const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
        const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
        g.addColorStop(0, b.accent); g.addColorStop(1, b.accent2);
        ctx.fillStyle = g; ctx.shadowColor = rgba(b.accent, 0.6); ctx.shadowBlur = 24;
        ctx.fillText(l, x, cy);
      });
    }
    ctx.restore();
    return cy;
  }
  function textBlock(ctx, text, x, y, maxW, { size = 38, font = F.body, weight = 400, color = 'rgba(255,255,255,0.88)', align = 'left', lh = 1.3, maxLines = 4 } = {}) {
    if (!text) return y;
    ctx.save(); ctx.textAlign = align; ctx.fillStyle = color;
    const t = fit(ctx, text, s => `${weight} ${s}px ${font}`, size, maxW, maxLines, 22);
    ctx.font = `${weight} ${t.size}px ${font}`;
    let cy = y;
    t.lines.forEach(l => { cy += t.size * lh; ctx.fillText(l, x, cy); });
    ctx.restore();
    return cy;
  }
  function scriptText(ctx, b, text, x, y, align = 'left', size = 64, heart = false) {
    if (!text) return y;
    ctx.save(); ctx.textAlign = align; ctx.fillStyle = '#fff'; ctx.font = `700 ${size}px ${F.script}`;
    ctx.translate(x, y); ctx.rotate(-0.05);
    const lines = wrap(ctx, text, 620);
    lines.forEach((l, i) => ctx.fillText(l, 0, i * size * 0.95));
    if (heart) {
      const last = lines[lines.length - 1] || '';
      const w = ctx.measureText(last).width;
      const hx = align === 'center' ? w / 2 + 16 : w + 16;
      ctx.fillStyle = b.accent2;
      ctx.save(); ctx.translate(hx, (lines.length - 1) * size * 0.95 - size * 0.62); ctx.scale(size / 34, size / 34);
      ctx.fill(new Path2D(ICONS.heart)); ctx.restore();
    }
    ctx.restore();
    return y + lines.length * size * 0.95;
  }
  function underline(ctx, b, x, y, w) {
    ctx.save(); ctx.strokeStyle = b.accent; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.shadowColor = b.accent; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.stroke(); ctx.restore();
  }
  function pill(ctx, b, text, x, y, { filled = false, size = 34, arrow = false, align = 'left', white = false } = {}) {
    if (!text) return;
    ctx.save(); ctx.font = `600 ${size}px ${F.sub}`;
    const w = ctx.measureText(text).width + size * 1.6 + (arrow ? size : 0), h = size * 2;
    const x0 = align === 'center' ? x - w / 2 : x;
    ctx.beginPath(); ctx.roundRect(x0, y, w, h, h / 2);
    if (white) { ctx.fillStyle = '#fff'; ctx.shadowColor = b.accent; ctx.shadowBlur = 40; ctx.fill(); }
    else if (filled) { const g = ctx.createLinearGradient(x0, 0, x0 + w, 0); g.addColorStop(0, b.accent); g.addColorStop(1, b.accent2); ctx.fillStyle = g; ctx.shadowColor = b.accent; ctx.shadowBlur = 30; ctx.fill(); }
    else { ctx.fillStyle = 'rgba(10,8,18,0.6)'; ctx.fill(); ctx.shadowColor = b.accent; ctx.shadowBlur = 18; ctx.strokeStyle = b.accent; ctx.lineWidth = 4; ctx.stroke(); }
    ctx.shadowBlur = 0;
    ctx.fillStyle = white ? '#0b0712' : '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x0 + size * 0.8, y + h / 2 + 1);
    if (arrow) icon(ctx, 'arrow', x0 + w - size * 1.55, y + h / 2 - size * 0.4, size * 0.8, '#fff', 2.4);
    ctx.restore();
    return w;
  }
  function brush(ctx, b, x, y, w, h) {
    ctx.save();
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, rgba(b.accent, 0.95)); g.addColorStop(0.8, rgba(b.accent, 0.85)); g.addColorStop(1, rgba(b.accent, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x + 20, y + 10);
    for (let i = 0; i <= 10; i++) ctx.lineTo(x + (w * i) / 10, y + (i % 2 ? 0 : 14) - 4);
    ctx.lineTo(x + w * 0.96, y + h * 0.5);
    for (let i = 10; i >= 0; i--) ctx.lineTo(x + (w * i) / 10 - 10, y + h - (i % 2 ? 0 : 16));
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.35;
    for (let k = 0; k < 6; k++) { ctx.fillRect(x + w * (0.7 + k * 0.04), y + 18 + k * 12, w * 0.12, 4); }
    ctx.restore();
  }
  function sparks(ctx, b, x, y, s = 1) {
    ctx.save(); ctx.strokeStyle = b.accent2; ctx.lineWidth = 9 * s; ctx.lineCap = 'round'; ctx.shadowColor = b.accent; ctx.shadowBlur = 14;
    [[0, 0, -8, 40], [40, 22, 24, 62], [58, 70, 20, 82]].forEach(([a, c, d, e]) => { ctx.beginPath(); ctx.moveTo(x + a * s, y + c * s); ctx.lineTo(x + d * s, y + e * s); ctx.stroke(); });
    ctx.restore();
  }
  function checks(ctx, b, items, x, y, size = 36) {
    let cy = y;
    (items || []).filter(Boolean).slice(0, 4).forEach(t => {
      icon(ctx, 'check', x, cy - size * 0.95, size * 1.25, b.accent2, 2.2);
      ctx.save(); ctx.font = `500 ${size}px ${F.body}`; ctx.fillStyle = '#fff'; ctx.fillText(t, x + size * 1.7, cy); ctx.restore();
      cy += size * 1.9;
    });
    return cy;
  }
  function serviceRow(ctx, b, items, y) {
    const list = (items || []).filter(x => x && x.label).slice(0, 4);
    if (!list.length) return;
    const colW = (W - 160) / list.length;
    list.forEach((it, i) => {
      const cx = 80 + colW * i + colW / 2;
      icon(ctx, it.icon || ICON_LIST[i], cx - 34, y, 68, '#fff', 1.4);
      ctx.save(); ctx.font = `500 26px ${F.body}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      wrap(ctx, it.label, colW - 20).slice(0, 2).forEach((l, k) => ctx.fillText(l, cx, y + 110 + k * 32));
      ctx.restore();
      if (i) { ctx.save(); ctx.strokeStyle = rgba(b.accent2, 0.6); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(80 + colW * i, y - 6); ctx.lineTo(80 + colW * i, y + 150); ctx.stroke(); ctx.restore(); }
    });
  }
  function neonIcon(ctx, b, name, cx, cy, r, square = false) {
    ctx.save();
    ctx.beginPath(); square ? ctx.roundRect(cx - r, cy - r, r * 2, r * 2, r * 0.35) : ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(14,8,28,0.75)'; ctx.fill();
    const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r); g.addColorStop(0, b.accent); g.addColorStop(1, '#22d3ee');
    ctx.strokeStyle = g; ctx.lineWidth = 6; ctx.shadowColor = b.accent; ctx.shadowBlur = 30; ctx.stroke();
    ctx.restore();
    icon(ctx, name, cx - r * 0.55, cy - r * 0.55, r * 1.1, b.accent2, 1.8);
  }
  function darken(ctx, from = 0.15, to = 0.85, dir = 'v') {
    const g = dir === 'v' ? ctx.createLinearGradient(0, 0, 0, H) : ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, `rgba(5,4,10,${from})`); g.addColorStop(0.5, `rgba(5,4,10,${(from + to) / 3})`); g.addColorStop(1, `rgba(5,4,10,${to})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  // ── Las plantillas ──
  // fields: qué textos usa cada una (para que el editor muestre solo esos campos)
  const T = {
    foto_izquierda: { name: 'Foto a la izquierda', photo: true, fields: ['title', 'highlight', 'subtitle', 'script'],
      async draw(ctx, s, b) {
        background(ctx, b, 1);
        framedPhoto(ctx, b, s.img, [[-60, 150], [430, 210], [560, 1010], [-60, 1100]], s.adjust, 70);
        await brandBlock(ctx, b, W - 70, 80, 'right', 0.9);
        const y = titleBlock(ctx, b, s.title, s.highlight, W - 70, 520, 470, 'right', 100);
        underline(ctx, b, W - 230, y + 50, 160);
        textBlock(ctx, s.subtitle, W - 70, y + 70, 420, { size: 34, align: 'right', font: F.sub, weight: 500 });
        scriptText(ctx, b, s.script ?? b.signature, 330, 1180, 'left', 60, true);
      } },
    titulo_arriba: { name: 'Título arriba, foto abajo', photo: true, fields: ['title', 'highlight', 'subtitle'],
      async draw(ctx, s, b) {
        background(ctx, b, 2);
        await brandBlock(ctx, b, W / 2, 50, 'center', 0.8);
        const y = titleBlock(ctx, b, s.title, s.highlight, W / 2, 300, 900, 'center', 92);
        const y2 = textBlock(ctx, s.subtitle, W / 2, y + 20, 760, { size: 36, align: 'center', font: F.sub, weight: 500, maxLines: 2 });
        underline(ctx, b, W / 2 - 90, y2 + 44, 180);
        framedPhoto(ctx, b, s.img, [[110, y2 + 110], [W - 110, y2 + 110], [W - 110, H - 70], [110, H - 70]], s.adjust, 70);
      } },
    nuevo_derecha: { name: 'Nuevo · foto a la derecha', photo: true, fields: ['badge', 'title', 'highlight', 'subtitle', 'cta'],
      async draw(ctx, s, b) {
        background(ctx, b, 3);
        framedPhoto(ctx, b, s.img, [[700, 40], [W + 60, 40], [W + 60, H - 40], [560, 1010]], s.adjust, 80);
        pill(ctx, b, s.badge || 'NUEVO', 80, 210, { size: 32 });
        const y = titleBlock(ctx, b, s.title, s.highlight, 80, 330, 560, 'left', 104);
        const y2 = textBlock(ctx, s.subtitle, 80, y + 30, 480, { size: 36, maxLines: 3 });
        pill(ctx, b, s.cta || 'Descubrí más', 80, y2 + 80, { size: 32, arrow: true });
        await brandBlock(ctx, b, W - 220, H - 230, 'center', 0.55);
      } },
    circulo_marca: { name: 'Círculo · nombre o marca', photo: true, fields: ['title', 'highlight', 'subtitle', 'services'],
      async draw(ctx, s, b) {
        background(ctx, b, 4);
        sparks(ctx, b, W - 230, 110, 1.2);
        circlePhoto(ctx, b, s.img, W / 2, 470, 300, s.adjust);
        const y = titleBlock(ctx, b, s.title || 'Tu nombre', s.highlight || 'o marca', W / 2, 800, 900, 'center', 84);
        textBlock(ctx, s.subtitle, W / 2, y + 10, 860, { size: 36, align: 'center', maxLines: 2 });
        serviceRow(ctx, b, s.services, H - 260);
      } },
    foto_derecha_firma: { name: 'Foto a la derecha · frase', photo: true, fields: ['title', 'highlight', 'subtitle', 'script'],
      async draw(ctx, s, b) {
        background(ctx, b, 5);
        framedPhoto(ctx, b, s.img, [[620, 60], [W + 60, 60], [W + 60, 1180], [520, 1090]], s.adjust, 80);
        const yb = await brandBlock(ctx, b, 80, 90, 'left', 0.9);
        const y = titleBlock(ctx, b, s.title, s.highlight, 80, Math.max(yb + 120, 420), 440, 'left', 100);
        const y2 = textBlock(ctx, s.subtitle, 80, y + 30, 420, { size: 36, maxLines: 4 });
        underline(ctx, b, 80, y2 + 50, 120);
        scriptText(ctx, b, s.script ?? 'Creá, Conectá, Crecé', 90, 1170, 'left', 60);
      } },
    pincelada_beneficios: { name: 'Pincelada · beneficios', photo: true, fields: ['title', 'highlight', 'subtitle', 'bullets'],
      async draw(ctx, s, b) {
        background(ctx, b, 6);
        sparks(ctx, b, W - 160, 90, 1);
        brush(ctx, b, 40, 160, 760, 300);
        titleBlock(ctx, b, s.title, s.highlight, 110, 170, 640, 'left', 104);
        const y = textBlock(ctx, s.subtitle, 110, 500, 560, { size: 40, maxLines: 3 });
        checks(ctx, b, s.bullets, 110, y + 120, 36);
        circlePhoto(ctx, b, s.img, W + 60, H - 300, 400, s.adjust, false);
      } },
    tip: { name: 'Tip', photo: true, fields: ['badge', 'title', 'highlight', 'subtitle'],
      async draw(ctx, s, b) {
        background(ctx, b, 7);
        framedPhoto(ctx, b, s.img, [[-60, 60], [440, 60], [560, 1160], [-60, 1230]], s.adjust, 80);
        const bx = 620;
        ctx.save(); ctx.font = `700 38px ${F.title}`;
        const bw = ctx.measureText(s.badge || 'TIPS').width + 130; ctx.restore();
        ctx.save(); ctx.beginPath(); ctx.roundRect(bx, 230, bw, 84, 42); ctx.strokeStyle = b.accent; ctx.lineWidth = 4; ctx.shadowColor = b.accent; ctx.shadowBlur = 18; ctx.stroke();
        ctx.fillStyle = b.accent2; ctx.font = `700 38px ${F.title}`; ctx.textBaseline = 'middle'; ctx.fillText(s.badge || 'TIPS', bx + 96, 273); ctx.restore();
        icon(ctx, 'bulb', bx + 26, 245, 56, b.accent2, 2);
        const y = titleBlock(ctx, b, s.title, s.highlight, 620, 380, 400, 'left', 110);
        textBlock(ctx, s.subtitle, 620, y + 30, 390, { size: 36, maxLines: 4 });
        ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(640, 1180); ctx.quadraticCurveTo(820, 1180, 860, 1020); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(830, 1040); ctx.lineTo(862, 1012); ctx.lineTo(880, 1052); ctx.stroke(); ctx.restore();
      } },
    frase: { name: 'Frase inspiradora', photo: true, fields: ['script', 'highlight', 'subtitle'],
      async draw(ctx, s, b) {
        background(ctx, b, 8);
        sparks(ctx, b, W - 230, 110, 1);
        ctx.save(); ctx.textAlign = 'center'; ctx.font = `700 96px ${F.script}`; ctx.fillStyle = '#fff';
        const lines = wrap(ctx, s.script || 'Tu mensaje inspirador', 860).slice(0, 2);
        lines.forEach((l, i) => ctx.fillText(l, W / 2, 210 + i * 100));
        if (s.highlight) { ctx.fillStyle = b.accent2; ctx.shadowColor = b.accent; ctx.shadowBlur = 24; ctx.fillText(s.highlight, W / 2, 210 + lines.length * 100); }
        ctx.restore();
        const y = textBlock(ctx, s.subtitle, W / 2, 250 + (lines.length + (s.highlight ? 1 : 0)) * 100 - 60, 760, { size: 36, align: 'center', maxLines: 2 });
        framedPhoto(ctx, b, s.img, [[110, y + 70], [W - 90, y + 110], [W - 110, H - 230], [130, H - 260]], s.adjust, 60);
        await brandBlock(ctx, b, W / 2, H - 200, 'center', 0.55);
      } },
    gracias: { name: 'Gracias (sin foto)', photo: false, fields: ['title', 'highlight', 'script'],
      async draw(ctx, s, b) {
        background(ctx, b, 9);
        await brandBlock(ctx, b, W / 2, 140, 'center', 0.9);
        const y = titleBlock(ctx, b, s.title || 'Gracias', s.highlight || 'por ser parte', W / 2, 560, 920, 'center', 130);
        ctx.save(); ctx.strokeStyle = b.accent; ctx.lineWidth = 5; ctx.shadowColor = b.accent; ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.moveTo(W / 2 - 220, y + 110); ctx.lineTo(W / 2 - 60, y + 100); ctx.moveTo(W / 2 + 60, y + 100); ctx.lineTo(W / 2 + 220, y + 110); ctx.stroke();
        ctx.translate(W / 2 - 44, y + 52); ctx.scale(3.7, 3.7); ctx.lineWidth = 1.8; ctx.stroke(new Path2D(ICONS.heart)); ctx.restore();
        scriptText(ctx, b, s.script || 'Seguimos creando juntos', W / 2, y + 290, 'center', 70);
      } },
    neon_servicios: { name: 'Foto completa · neón', photo: true, fields: ['title', 'highlight', 'subtitle', 'services', 'cta'],
      async draw(ctx, s, b) {
        drawPhoto(ctx, s.img, 0, 0, W, H, s.adjust);
        darken(ctx, 0.45, 0.55);
        titleBlock(ctx, b, s.title, s.highlight, W / 2, 120, 940, 'center', 112);
        textBlock(ctx, s.subtitle, W / 2, 380, 880, { size: 44, align: 'center', font: F.sub, weight: 500, color: '#fff', maxLines: 2 });
        const list = (s.services || []).filter(x => x && x.label).slice(0, 3);
        list.forEach((it, i) => {
          const cy = 600 + i * 190;
          neonIcon(ctx, b, it.icon || 'megaphone', 190, cy, 68, i === 1);
          ctx.save(); ctx.font = `italic 800 52px ${F.title}`; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 12;
          wrap(ctx, it.label, 600).slice(0, 2).forEach((l, k, arr) => ctx.fillText(l, 300, cy + 18 - (arr.length - 1) * 26 + k * 54)); ctx.restore();
        });
        const cta = s.cta || b.cta || '¡Hablemos de tu proyecto!';
        ctx.save(); ctx.font = `italic 800 52px ${F.title}`;
        const lines = wrap(ctx, cta.toUpperCase(), 520).slice(0, 2);
        const bw = 640, bh = 70 + lines.length * 58, bx = W / 2 - bw / 2, by = H - 90 - bh;
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 34); ctx.fillStyle = 'rgba(14,8,28,0.82)'; ctx.fill();
        const g = ctx.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, b.accent); g.addColorStop(1, '#22d3ee');
        ctx.strokeStyle = g; ctx.lineWidth = 7; ctx.shadowColor = b.accent; ctx.shadowBlur = 40; ctx.stroke(); ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
        lines.forEach((l, i) => ctx.fillText(l, W / 2 - 30, by + 82 + i * 58)); ctx.restore();
        icon(ctx, 'whatsapp', bx + bw - 110, by + bh / 2 - 34, 68, '#fff', 1.8);
      } },
    clasica_servicios: { name: 'Foto completa · clásica', photo: true, fields: ['title', 'highlight', 'subtitle', 'services', 'cta'],
      async draw(ctx, s, b) {
        drawPhoto(ctx, s.img, 0, 0, W, H, s.adjust);
        darken(ctx, 0.4, 0.6);
        titleBlock(ctx, b, s.title, s.highlight, W / 2, 110, 960, 'center', 116);
        textBlock(ctx, s.subtitle, W / 2, 360, 900, { size: 44, align: 'center', font: F.sub, weight: 500, color: '#fff', maxLines: 2 });
        (s.services || []).filter(x => x && x.label).slice(0, 4).forEach((it, i) => {
          const cy = 820 + i * 120;
          icon(ctx, it.icon || 'chat', 110, cy - 50, 80, b.accent2, 1.8);
          ctx.save(); ctx.font = `600 50px ${F.sub}`; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 14; ctx.fillText(it.label, 230, cy + 8); ctx.restore();
        });
        pill(ctx, b, (s.cta || b.cta || '¡Hablemos de tu proyecto!').toUpperCase(), W / 2, H - 200, { white: true, size: 40, align: 'center' });
      } },
    retrato_tips: { name: 'Retrato · tips y servicios', photo: true, fields: ['title', 'highlight', 'bullets', 'cta', 'script', 'services'],
      async draw(ctx, s, b) {
        drawPhoto(ctx, s.img, 0, 0, W, H, s.adjust);
        const g = ctx.createLinearGradient(W * 0.3, 0, W, 0); g.addColorStop(0, 'rgba(10,8,16,0)'); g.addColorStop(0.55, 'rgba(10,8,16,0.82)'); g.addColorStop(1, 'rgba(10,8,16,0.95)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        darken(ctx, 0, 0.6);
        await brandBlock(ctx, b, W - 70, 50, 'right', 0.75);
        brush(ctx, b, W - 480, 300, 440, 150);
        ctx.save(); ctx.font = `700 120px ${F.script}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.fillText(s.title || 'Tips', W - 120, 410); ctx.restore();
        textBlock(ctx, s.highlight, W - 70, 450, 520, { size: 52, align: 'right', font: F.title, weight: 700, color: b.accent2, maxLines: 2 });
        checks(ctx, b, s.bullets, W - 450, 690, 32);
        if (s.cta) {
          ctx.save(); ctx.beginPath(); ctx.roundRect(W - 520, 930, 460, 160, 26); ctx.fillStyle = 'rgba(10,8,16,0.75)'; ctx.fill(); ctx.strokeStyle = b.accent; ctx.lineWidth = 4; ctx.shadowColor = b.accent; ctx.shadowBlur = 20; ctx.stroke(); ctx.restore();
          textBlock(ctx, s.cta, W - 290, 930, 400, { size: 38, align: 'center', font: F.sub, weight: 500, color: '#fff', maxLines: 3, lh: 1.2 });
        }
        if (s.script) {
          ctx.save(); ctx.translate(W - 290, 1170); ctx.rotate(-0.04); ctx.beginPath(); ctx.roundRect(-240, -70, 480, 130, 18); ctx.fillStyle = '#f4f1f8'; ctx.fill(); ctx.restore();
          ctx.save(); ctx.font = `700 52px ${F.script}`; ctx.fillStyle = '#16121f'; ctx.textAlign = 'center';
          wrap(ctx, s.script, 440).slice(0, 2).forEach((l, i, arr) => ctx.fillText(l, W - 290, 1165 - (arr.length - 1) * 24 + i * 48)); ctx.restore();
        }
        const list = (s.services || []).filter(x => x && x.label).slice(0, 4);
        list.forEach((it, i) => {
          const cx = 90 + i * 120;
          icon(ctx, it.icon || ICON_LIST[i], cx - 28, H - 200, 56, '#fff', 1.4);
          ctx.save(); ctx.font = `600 17px ${F.body}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
          wrap(ctx, it.label.toUpperCase(), 110).slice(0, 2).forEach((l, k) => ctx.fillText(l, cx, H - 110 + k * 22)); ctx.restore();
        });
      } }
  };

  // ── Plantillas LIBRES: foto del cliente de fondo + elementos que se mueven (textos, íconos, botones…) ──
  // Cada elemento: { kind, x, y (0..1), size, color, text, font, icon, rot, align }
  // Formas de marco para la foto (en proporción de su caja)
  const PHOTO_SHAPES = {
    rect: [[0, 0], [1, 0], [1, 1], [0, 1]],
    'tilt-left': [[0, 0], [0.79, 0.063], [1, 0.905], [0, 1]],
    'tilt-right': [[0.24, 0], [1, 0], [1, 1], [0, 0.76]],
    'tilt-right2': [[0.16, 0], [1, 0], [1, 1], [0, 0.92]],
    'tip-left': [[0, 0], [0.81, 0], [1, 0.94], [0, 1]],
    'card-tilt': [[0.02, 0], [1, 0.06], [0.98, 1], [0.03, 0.95]]
  };
  const FONTS = {
    titulo: s => `800 ${s}px ${F.title}`, destacado: s => `italic 800 ${s}px ${F.title}`, subtitulo: s => `500 ${s}px ${F.sub}`,
    texto: s => `400 ${s}px ${F.body}`, manuscrita: s => `700 ${s}px ${F.script}`
  };
  function layoutTextElement(ctx, el, HH = H) {
    const x = el.x * W + (Number(el.dx) || 0) * 2;
    const y = el.y * HH + (Number(el.dy) || 0) * 2;
    const baseS = Math.max(16, (el.size || 60) * (Number(el.scale) || 1));
    const isBox = el.kind === 'button' || el.kind === 'badge';
    const isTallBox = isBox && (el.style === 'card' || el.style === 'bubble');
    const align = el.align || 'center';
    const maxAllowedW = Number(el.maxW) > 0
      ? Number(el.maxW)
      : (align === 'left'
          ? Math.max(240, Math.min(W - 100, (W - 64) - x))
          : align === 'right'
            ? Math.max(240, Math.min(W - 100, x - 64))
            : Math.max(280, Math.min(W - 110, 2 * Math.min(x - 48, W - 48 - x))));
    const maxLines = Number(el.maxLines) > 0 ? Number(el.maxLines) : (isTallBox ? 4 : isBox ? 2 : baseS >= 80 ? 3 : 4);
    const minS = Math.max(22, baseS * 0.45);
    const fontMaker = FONTS[el.font] || (isBox ? FONTS.subtitulo : FONTS.titulo);
    const rawParas = String(el.text || '').split('\n');

    let s = baseS;
    let lines = rawParas;
    for (let attempt = 0; attempt < 12; attempt++) {
      const innerMaxW = isBox ? Math.max(140, maxAllowedW - s * 1.4) : maxAllowedW;
      ctx.font = fontMaker(s);
      const wrapped = [];
      let overflowWord = false;
      for (const para of rawParas) {
        const words = para.trim().split(/\s+/).filter(Boolean);
        if (!words.length) { wrapped.push(''); continue; }
        let cur = '';
        for (const word of words) {
          const cand = cur ? `${cur} ${word}` : word;
          if (ctx.measureText(cand).width <= innerMaxW || !cur) {
            cur = cand;
          } else {
            wrapped.push(cur);
            cur = word;
          }
          if (ctx.measureText(word).width > innerMaxW) overflowWord = true;
        }
        if (cur) wrapped.push(cur);
      }
      lines = wrapped.length ? wrapped : [''];
      if (!overflowWord && lines.length <= maxLines) break;
      if (s <= minS) break;
      s = Math.max(minS, s * 0.9);
    }
    if (lines.length > maxLines) {
      const head = lines.slice(0, maxLines);
      head[maxLines - 1] = head[maxLines - 1].replace(/\s+\S*$/, '') + '…';
      lines = head;
    }

    ctx.font = fontMaker(s);
    const maxLineW = Math.max(...lines.map(l => ctx.measureText(l).width), 10);
    const w = Math.min(maxAllowedW, maxLineW + (isBox ? s * 1.6 : 0));
    const h = lines.length * s * 1.12 + (isBox ? s * 0.9 : 0);
    const x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
    return { x: x0, y: y - h / 2, w, h, s, lines, align };
  }

  function elBox(ctx, el, HH = H) {
    const x = el.x * W + (Number(el.dx) || 0) * 2, y = el.y * HH + (Number(el.dy) || 0) * 2, s = (el.size || 60) * (Number(el.scale) || 1);
    if (el.kind === 'icon' || el.kind === 'iconRing') { const d = el.kind === 'iconRing' ? s * 1.6 : s; return { x: x - d / 2, y: y - d / 2, w: d, h: d }; }
    if (el.kind === 'glowline') return { x: x - s * 3, y: y - 12, w: s * 6, h: 24 };
    if (el.kind === 'background') return { x: 0, y: 0, w: 0, h: 0 };
    if (el.kind === 'photo' || el.kind === 'brush') { const k = Number(el.scale) || 1; const w = (el.w || 0.5) * W * k, h = (el.h || 0.4) * HH * k; return { x: x - w / 2, y: y - h / 2, w, h }; }
    if (el.kind === 'sparks') return { x: x - s * 0.4, y: y - s * 0.4, w: s * 0.9, h: s * 0.9 };
    if (el.kind === 'brandBlock') {
      const k = s / 100, w = 420 * k, h = 230 * k;
      const x0 = el.align === 'right' ? x - w : el.align === 'left' ? x : x - w / 2;
      return { x: x0, y, w, h };
    }
    if (el.kind === 'logo') { const img = el._img; const h = s * 2; const w = img ? img.width * (h / img.height) : h; return { x: x - w / 2, y: y - h / 2, w, h }; }
    ctx.save();
    const laid = layoutTextElement(ctx, el, HH);
    ctx.restore();
    return { x: laid.x, y: laid.y, w: laid.w, h: laid.h };
  }
  const BACKDROP_KINDS = new Set(['background', 'photo', 'brush']);
  // Estilos extra de cajas / botones / etiquetas (el.style). Cada uno dibuja el fondo y el texto.
  function boxText(ctx, laid, ls, fill, left = false) {
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.fillStyle = fill; ctx.textBaseline = 'middle';
    ctx.textAlign = left ? 'left' : 'center';
    const cx = left ? laid.x + ls * 0.95 : laid.x + laid.w / 2, cy = laid.y + laid.h / 2;
    laid.lines.forEach((l, i, arr) => ctx.fillText(l, cx, cy - (arr.length - 1) * ls * 0.56 + i * ls * 1.12));
  }
  const lightOf = c => (/^#[0-9a-f]{6}$/i.test(c || '') && c.toLowerCase() !== '#ffffff' ? c : null);
  const BOX_STYLES = {
    glass(ctx, b, el, L, ls) {
      ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, Math.min(L.h / 2, ls * 0.6));
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 30; ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
      ctx.shadowBlur = 0; const g = ctx.createLinearGradient(0, L.y, 0, L.y + L.h); g.addColorStop(0, 'rgba(255,255,255,0.28)'); g.addColorStop(0.5, 'rgba(255,255,255,0.04)'); g.addColorStop(1, 'rgba(255,255,255,0.1)');
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(2, ls / 18); ctx.stroke();
      boxText(ctx, L, ls, '#fff');
    },
    outline(ctx, b, el, L, ls, color) {
      ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, Math.min(L.h / 2, ls * 0.7));
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(3, ls / 10); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 14; ctx.stroke();
      boxText(ctx, L, ls, color);
    },
    '3d'(ctx, b, el, L, ls) {
      const d = Math.max(6, ls * 0.2), r = Math.min(L.h / 2, ls * 0.55), base = lightOf(el.color) || b.accent;
      ctx.beginPath(); ctx.roundRect(L.x, L.y + d, L.w, L.h, r); ctx.fillStyle = base; ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8; ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fill();
      ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, r); ctx.fillStyle = base; ctx.fill();
      const g = ctx.createLinearGradient(0, L.y, 0, L.y + L.h); g.addColorStop(0, 'rgba(255,255,255,0.32)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fill();
      boxText(ctx, L, ls, '#fff');
    },
    sticker(ctx, b, el, L, ls) {
      const cx = L.x + L.w / 2, cy = L.y + L.h / 2; ctx.translate(cx, cy); ctx.rotate(-0.05); ctx.translate(-cx, -cy);
      ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, ls * 0.35);
      ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6; ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.strokeStyle = lightOf(el.color) || b.accent; ctx.lineWidth = Math.max(4, ls / 7); ctx.stroke();
      boxText(ctx, L, ls, '#0b0712');
    },
    marker(ctx, b, el, L, ls) {
      const col = lightOf(el.color) || '#fde047', j = ls * 0.12;
      ctx.fillStyle = col; ctx.globalAlpha *= 0.92;
      ctx.beginPath(); ctx.moveTo(L.x + j, L.y + j); ctx.lineTo(L.x + L.w, L.y); ctx.lineTo(L.x + L.w - j, L.y + L.h - j * 0.5); ctx.lineTo(L.x, L.y + L.h); ctx.closePath(); ctx.fill();
      ctx.globalAlpha /= 0.92; boxText(ctx, L, ls, '#0b0712');
    },
    card(ctx, b, el, L, ls) {
      ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, ls * 0.4);
      ctx.fillStyle = 'rgba(12,8,24,0.84)'; ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 26; ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = lightOf(el.color) || b.accent; ctx.beginPath(); ctx.roundRect(L.x + ls * 0.32, L.y + ls * 0.4, ls * 0.16, L.h - ls * 0.8, ls * 0.08); ctx.fill();
      boxText(ctx, L, ls, '#fff', true);
    },
    bubble(ctx, b, el, L, ls) {
      const r = ls * 0.6, tx = L.x + L.w * 0.18;
      ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, r);
      ctx.moveTo(tx, L.y + L.h - 1); ctx.lineTo(tx - ls * 0.25, L.y + L.h + ls * 0.6); ctx.lineTo(tx + ls * 0.55, L.y + L.h - 1);
      ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 6; ctx.fill();
      boxText(ctx, L, ls, '#0b0712');
    },
    shine(ctx, b, el, L, ls) {
      const r = Math.min(L.h / 2, ls * 0.7);
      ctx.beginPath(); ctx.roundRect(L.x, L.y, L.w, L.h, r);
      const g = ctx.createLinearGradient(L.x, 0, L.x + L.w, 0); g.addColorStop(0, b.accent); g.addColorStop(1, b.accent2);
      ctx.fillStyle = g; ctx.shadowColor = b.accent; ctx.shadowBlur = 30; ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.save(); ctx.clip();
      const ph = ((Number(b._t) || 0) % 2.2) / 2.2, sx = L.x - L.w * 0.4 + ph * L.w * 1.8;
      const sg = ctx.createLinearGradient(sx, 0, sx + L.w * 0.3, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.55)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg; ctx.fillRect(L.x, L.y, L.w, L.h); ctx.restore();
      boxText(ctx, L, ls, '#fff');
    }
  };
  // Movimiento continuo opcional (el.idle) una vez que el elemento ya entró
  function idleMotion(ctx, el, t, cx, cy) {
    const k = el.idle; if (!k || k === 'none') return;
    if (k === 'pulse') { const s = 1 + Math.max(0, Math.sin(t * 5)) * 0.05; ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); }
    else if (k === 'float') ctx.translate(0, Math.sin(t * 2.4) * 10);
    else if (k === 'wiggle') { ctx.translate(cx, cy); ctx.rotate(Math.sin(t * 7) * 0.035); ctx.translate(-cx, -cy); }
    else if (k === 'breathe') ctx.globalAlpha *= 0.82 + 0.18 * (0.5 + 0.5 * Math.sin(t * 3));
  }
  const ANIMS = [['pop', 'Pop'], ['fade', 'Aparecer'], ['slide-up', 'Subir'], ['slide-down', 'Bajar'], ['slide-left', 'Entrar de costado'], ['slide-right', 'Entrar desde la izquierda'],
    ['zoom', 'Zoom'], ['bounce', 'Rebote'], ['drop', 'Caer y rebotar'], ['flip', 'Girar (flip)'], ['spin', 'Girar y crecer'], ['blur', 'Desenfoque a nítido'], ['typewriter', 'Máquina de escribir'], ['stamp', 'Sello'], ['none', 'Sin animación']];
  const BOX_STYLE_LIST = [['', 'Neón (por defecto)'], ['filled', 'Relleno degradé'], ['white', 'Blanco'], ['glass', 'Vidrio'], ['outline', 'Contorno'], ['3d', 'Botón 3D'], ['sticker', 'Sticker'], ['marker', 'Marcador'], ['card', 'Caja de texto'], ['bubble', 'Globo de diálogo'], ['shine', 'Brillo que pasa']];
  function drawElement(ctx, b, el, HH = H) {
    if (el.hidden) return;
    const box = elBox(ctx, el, HH), s = (el.size || 60) * (Number(el.scale) || 1), color = el.color || '#ffffff';
    ctx.save();
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    if (el.rot) { ctx.translate(cx, cy); ctx.rotate(el.rot * Math.PI / 180); ctx.translate(-cx, -cy); }
    if (el.kind === 'background') {
      ctx.restore(); ctx.save();
      const op = el.opacity != null ? Math.max(0, Math.min(1, Number(el.opacity))) : 1;
      if (op <= 0) { ctx.restore(); return; }
      ctx.globalAlpha *= op;
      if (el.bgColor) {
        if (el.bgColor2 && el.bgColor2 !== el.bgColor) {
          const g = ctx.createLinearGradient(0, 0, 0, HH);
          g.addColorStop(0, el.bgColor); g.addColorStop(1, el.bgColor2);
          ctx.fillStyle = g;
        } else ctx.fillStyle = el.bgColor;
        ctx.fillRect(0, 0, W, HH);
      } else {
        background(ctx, b, el.seed || 1, HH);
      }
    }
    else if (el.kind === 'photo') {
      const img = b._media || null;
      if (el.shape === 'circle') { ctx.restore(); ctx.save(); circlePhoto(ctx, b, img, cx, cy, Math.min(box.w, box.h) / 2, el.adjust || {}, el.arc !== false); }
      else {
        const rel = PHOTO_SHAPES[el.shape] || PHOTO_SHAPES.rect;
        if (!img) { ctx.save(); roundPoly(ctx, rel.map(([u, v]) => [box.x + u * box.w, box.y + v * box.h]), 60); ctx.fillStyle = '#16131f'; ctx.fill(); ctx.restore(); }
        framedPhoto(ctx, b, img, rel.map(([u, v]) => [box.x + u * box.w, box.y + v * box.h]), el.adjust || {}, Math.min(80, box.w * 0.12));
      }
    }
    else if (el.kind === 'brush') {
      const effB = el.color ? { ...b, accent: el.color, accent2: el.color } : b;
      brush(ctx, effB, box.x, box.y, box.w, box.h);
    }
    else if (el.kind === 'sparks') {
      const effB = el.color ? { ...b, accent: el.color, accent2: el.color } : b;
      sparks(ctx, effB, box.x + box.w * 0.4, box.y + box.h * 0.1, s / 100);
    }
    else if (el.kind === 'brandBlock') {
      let effB = b;
      if (typeof el.text === 'string' && el.text.trim()) {
        const parts = el.text.split('\n');
        effB = { ...b, mono: parts[0] || '', name: parts[1] ?? '', tagline: parts[2] ?? '', _logo: parts[0] && parts[0] !== b.mono ? null : b._logo };
      }
      const textColor = el.color && /^#[0-9a-f]{6}$/i.test(el.color) && el.color.toLowerCase() !== '#ffffff' ? el.color : null;
      brandBlock(ctx, effB, el.align === 'right' ? box.x + box.w : el.align === 'left' ? box.x : cx, box.y, el.align || 'center', s / 100, textColor);
    }
    else if (el.kind === 'text') {
      const laid = layoutTextElement(ctx, el, HH);
      const ls = laid.s;
      ctx.font = (FONTS[el.font] || FONTS.titulo)(ls); ctx.textBaseline = 'middle';
      ctx.textAlign = el.align === 'left' ? 'left' : el.align === 'right' ? 'right' : 'center';
      const tx = el.align === 'left' ? laid.x : el.align === 'right' ? laid.x + laid.w : laid.x + laid.w / 2;
      laid.lines.forEach((l, i) => {
        const ly = laid.y + ls * 0.56 + i * ls * 1.12;
        if (el.gradient) { const g = ctx.createLinearGradient(laid.x, 0, laid.x + laid.w, 0); g.addColorStop(0, b.accent); g.addColorStop(0.5, b.accent2); g.addColorStop(1, '#22d3ee'); ctx.fillStyle = g; }
        else ctx.fillStyle = color;
        ctx.shadowColor = el.glow ? (el.gradient ? b.accent : color) : 'rgba(0,0,0,0.55)'; ctx.shadowBlur = el.glow ? 30 : 16;
        ctx.fillText(l, tx, ly);
      });
    } else if (el.kind === 'button' || el.kind === 'badge') {
      const laid = layoutTextElement(ctx, el, HH);
      const ls = laid.s;
      const bCx = laid.x + laid.w / 2, bCy = laid.y + laid.h / 2;
      ctx.font = (FONTS[el.font] || FONTS.subtitulo)(ls);
      if (BOX_STYLES[el.style]) { BOX_STYLES[el.style](ctx, b, el, laid, ls, color); ctx.restore(); return; }
      ctx.beginPath(); ctx.roundRect(laid.x, laid.y, laid.w, laid.h, el.kind === 'badge' ? laid.h / 2 : Math.min(laid.h / 2, ls * 0.7));
      if (el.style === 'white') { ctx.fillStyle = '#fff'; ctx.shadowColor = b.accent; ctx.shadowBlur = 36; ctx.fill(); }
      else if (el.style === 'filled') { const g = ctx.createLinearGradient(laid.x, 0, laid.x + laid.w, 0); g.addColorStop(0, b.accent); g.addColorStop(1, b.accent2); ctx.fillStyle = g; ctx.shadowColor = b.accent; ctx.shadowBlur = 30; ctx.fill(); }
      else { ctx.fillStyle = 'rgba(12,8,24,0.78)'; ctx.fill(); const g = ctx.createLinearGradient(laid.x, 0, laid.x + laid.w, 0); g.addColorStop(0, b.accent); g.addColorStop(1, '#22d3ee'); ctx.strokeStyle = g; ctx.lineWidth = Math.max(3, ls / 9); ctx.shadowColor = b.accent; ctx.shadowBlur = 34; ctx.stroke(); }
      ctx.shadowBlur = 0; ctx.fillStyle = el.style === 'white' ? '#0b0712' : '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      laid.lines.forEach((l, i, arr) => ctx.fillText(l, bCx, bCy - (arr.length - 1) * ls * 0.56 + i * ls * 1.12));
    } else if (el.kind === 'icon') {
      ctx.shadowColor = el.glow ? color : 'transparent'; ctx.shadowBlur = el.glow ? 18 : 0;
      icon(ctx, el.icon || 'star', box.x, box.y, box.w, color, 1.8);
    } else if (el.kind === 'iconRing') {
      ctx.restore(); ctx.save();
      neonIcon(ctx, b, el.icon || 'megaphone', cx, cy, box.w / 2, el.square);
    } else if (el.kind === 'glowline') {
      ctx.strokeStyle = color === '#ffffff' ? b.accent2 : color; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.shadowColor = b.accent; ctx.shadowBlur = 20;
      ctx.beginPath(); ctx.moveTo(box.x, cy); ctx.lineTo(box.x + box.w, cy); ctx.stroke();
    } else if (el.kind === 'logo') {
      if (el._img) ctx.drawImage(el._img, box.x, box.y, box.w, box.h);
      else if (b._logo) ctx.drawImage(b._logo, box.x, box.y, b._logo.width * (box.h / b._logo.height), box.h);
      else if (b.mono) { ctx.font = `300 ${s * 1.6}px ${F.title}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(b.mono, cx, cy); }
    }
    ctx.restore();
  }
  function drawFree(ctx, s, b) {
    if (s.img) { drawPhoto(ctx, s.img, 0, 0, W, H, s.adjust); darken(ctx, (s.shade ?? 40) / 100 * 0.8, (s.shade ?? 40) / 100 * 1.4); }
    else background(ctx, b, 1);
    if (s.frame) { ctx.save(); ctx.strokeStyle = b.accent; ctx.lineWidth = 6; ctx.shadowColor = b.accent; ctx.shadowBlur = 30; ctx.beginPath(); ctx.roundRect(36, 36, W - 72, H - 72, 40); ctx.stroke(); ctx.restore(); }
    if (s.streaks) { streak(ctx, b, [[W * 0.55, -20], [W * 0.82, 60], [W + 30, 230]], 4); streak(ctx, b, [[-30, H - 260], [W * 0.18, H - 90], [W * 0.42, H + 30]], 5); }
    (s.elements || []).forEach(el => drawElement(ctx, b, el));
  }
  // Capa para la Fábrica: dibuja los elementos en un espacio virtual de 1080 × HH, con entrada animada según el tiempo.
  // Devuelve las cajas de cada elemento (en el mismo espacio) para poder tocarlos y arrastrarlos.
  function drawLayer(ctx, elements, brand, { height = 1920, t = 99, shade = 0, frame = false, streaks = false, settle = false, media = null, pass = 'all' } = {}) {
    const b = brandOf(brand); if (brand?._logo) b._logo = brand._logo; b._media = media;
    const HH = height, boxes = [];
    if (pass !== 'foreground') {
      if (shade) { const g = ctx.createLinearGradient(0, 0, 0, HH); g.addColorStop(0, `rgba(5,4,10,${shade / 100 * 0.8})`); g.addColorStop(1, `rgba(5,4,10,${Math.min(0.95, shade / 100 * 1.4)})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, HH); }
      if (frame) { ctx.save(); ctx.strokeStyle = b.accent; ctx.lineWidth = 6; ctx.shadowColor = b.accent; ctx.shadowBlur = 30; ctx.beginPath(); ctx.roundRect(36, 36, W - 72, HH - 72, 40); ctx.stroke(); ctx.restore(); }
      if (streaks) { streak(ctx, b, [[W * 0.55, -20], [W * 0.82, 60], [W + 30, 230]], 4); streak(ctx, b, [[-30, HH - 260], [W * 0.18, HH - 90], [W * 0.42, HH + 30]], 5); }
    }
    (elements || []).forEach(el => {
      const isBackdrop = BACKDROP_KINDS.has(el.kind);
      if (pass === 'backdrop' && !isBackdrop) return;
      if (pass === 'foreground' && isBackdrop) return;
      if (el.hidden) return;
      const start = Number(el.start) || 0, dur = Number(el.dur) || 0;
      const outOfWindow = t < start || (dur > 0 && t > start + dur);
      // Las escenas secuenciales (Motion Studio) comparten coordenadas en distintos tiempos:
      // en pausa no deben apilarse como fantasmas encima de la escena activa.
      if (settle && el.motionScene && outOfWindow) return;
      const box = elBox(ctx, el, HH);
      boxes.push({ id: el.id, box });
      // settle: edición en pausa → todo se ve quieto y completo (lo que todavía no entró, más tenue)
      if (settle) { ctx.save(); ctx.globalAlpha = outOfWindow ? 0.35 : 1; drawElement(ctx, b, el, HH); ctx.restore(); return; }
      if (outOfWindow) return;
      const p = Math.min(1, (t - start) / 0.45), e = 1 - Math.pow(1 - p, 3);
      const out = dur > 0 ? Math.min(1, (start + dur - t) / 0.3) : 1;
      const anim = el.anim || 'pop';
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, anim === 'none' ? out : Math.min(e, out)));
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      const scaleAt = k => { ctx.translate(cx, cy); ctx.scale(k, k); ctx.translate(-cx, -cy); };
      const back = q => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(q - 1, 3) + c1 * Math.pow(q - 1, 2); };
      const bounceOut = q => { const n = 7.5625, d = 2.75; if (q < 1 / d) return n * q * q; if (q < 2 / d) return n * (q -= 1.5 / d) * q + 0.75; if (q < 2.5 / d) return n * (q -= 2.25 / d) * q + 0.9375; return n * (q -= 2.625 / d) * q + 0.984375; };
      const p2 = Math.min(1, (t - start) / 0.7);
      if (anim === 'pop' && p < 1) scaleAt(0.6 + 0.4 * e + Math.sin(p * Math.PI) * 0.08);
      else if (anim === 'zoom' && p < 1) scaleAt(1.6 - 0.6 * e);
      else if (anim === 'slide-up' && p < 1) ctx.translate(0, (1 - e) * 90);
      else if (anim === 'slide-down' && p < 1) ctx.translate(0, (e - 1) * 90);
      else if (anim === 'slide-left' && p < 1) ctx.translate((1 - e) * 160, 0);
      else if (anim === 'slide-right' && p < 1) ctx.translate((e - 1) * 160, 0);
      else if (anim === 'bounce' && p2 < 1) scaleAt(Math.max(0.01, back(p2)));
      else if (anim === 'drop' && p2 < 1) { ctx.globalAlpha = Math.min(1, out, p2 * 4); ctx.translate(0, (bounceOut(p2) - 1) * 260); }
      else if (anim === 'flip' && p < 1) { ctx.translate(cx, cy); ctx.scale(Math.max(0.02, e), 1); ctx.translate(-cx, -cy); }
      else if (anim === 'spin' && p2 < 1) { const q = 1 - Math.pow(1 - p2, 3); ctx.translate(cx, cy); ctx.rotate((1 - q) * -Math.PI * 0.9); ctx.scale(0.2 + 0.8 * q, 0.2 + 0.8 * q); ctx.translate(-cx, -cy); }
      else if (anim === 'blur' && p < 1 && 'filter' in ctx) ctx.filter = `blur(${((1 - e) * 18).toFixed(1)}px)`;
      else if (anim === 'stamp' && p < 1) { ctx.globalAlpha = Math.min(1, out, p * 3); scaleAt(2.2 - 1.2 * e); if (p > 0.6) ctx.translate(Math.sin(p * 70) * 6 * (1 - p), 0); }
      else if (anim === 'typewriter') ctx.globalAlpha = out;
      idleMotion(ctx, el, t - start, cx, cy);
      b._t = t - start;
      if (anim === 'typewriter' && typeof el.text === 'string' && ['text', 'button', 'badge'].includes(el.kind)) {
        const n = Math.floor((t - start) * 24);
        drawElement(ctx, b, n >= el.text.length ? el : { ...el, text: el.text.slice(0, Math.max(1, n)), maxW: el.maxW || elBox(ctx, el, HH).w + 2 }, HH);
      } else drawElement(ctx, b, el, HH);
      ctx.restore();
    });
    return boxes;
  }
  const E = (kind, x, y, size, extra = {}) => ({ kind, x, y, size, ...extra });
  const X = px => px / 1080, Y = py => py / 1350;
  const BG = (seed = 1) => ({ kind: 'background', x: 0.5, y: 0.5, size: 60, seed });
  const PH = (shape, cx, cy, w, h) => ({ kind: 'photo', shape, x: X(cx), y: Y(cy), w: w / 1080, h: h / 1350, size: 60 });
  const TX = (text, font, size, cx, cy, extra = {}) => E('text', X(cx), Y(cy), size, { text, font, ...extra });
  const HL = (text, size, cx, cy, extra = {}) => TX(text, 'destacado', size, cx, cy, { gradient: true, glow: true, ...extra });
  const BB = (cx, cy, size, align = 'center') => ({ kind: 'brandBlock', x: X(cx), y: Y(cy), size, align });
  const CHECK = (text, cx, cy) => [E('icon', X(cx), Y(cy), 46, { icon: 'check', color: '#c084fc' }), TX(text, 'texto', 36, cx + 60, cy, { align: 'left' })];
  const FIXED_PRESETS = {
    foto_izquierda: { name: 'Foto a la izquierda', elements: [BG(1), PH('tilt-left', 250, 625, 620, 950), BB(1010, 80, 90, 'right'),
      TX('Tu título', 'titulo', 100, 1010, 600, { align: 'right' }), HL('aquí', 104, 1010, 705, { align: 'right' }), E('glowline', X(930), Y(775), 27),
      TX('Tu subtítulo o mensaje principal', 'texto', 34, 1010, 845, { align: 'right' }), TX('Tu frase aquí', 'manuscrita', 60, 620, 1200), E('icon', X(860), Y(1195), 44, { icon: 'heart', color: '#c084fc' })] },
    titulo_arriba: { name: 'Título arriba, foto abajo', elements: [BG(2), BB(540, 45, 80), TX('Título principal', 'titulo', 92, 540, 360), HL('aquí', 96, 540, 455),
      TX('Tu mensaje clave en una frase corta y atractiva.', 'subtitulo', 34, 540, 545), E('glowline', X(540), Y(605), 30), PH('rect', 540, 965, 860, 650)] },
    nuevo_derecha: { name: 'Nuevo · foto a la derecha', elements: [BG(3), PH('tilt-right', 850, 675, 580, 1270), E('badge', X(80), Y(250), 32, { text: 'NUEVO', align: 'left' }),
      TX('Tu título', 'titulo', 104, 80, 420, { align: 'left' }), HL('aquí', 108, 80, 530, { align: 'left' }), TX('Descripción breve de tu contenido.', 'texto', 36, 80, 650, { align: 'left' }),
      E('button', X(80), Y(790), 32, { text: 'Descubrí más →', align: 'left' }), BB(860, 1120, 55)] },
    circulo_marca: { name: 'Círculo · nombre o marca', elements: [BG(4), { kind: 'sparks', x: X(880), y: Y(150), size: 120 }, PH('circle', 540, 470, 600, 600),
      TX('Tu nombre', 'titulo', 84, 540, 860), HL('o marca', 88, 540, 950), TX('Tu mensaje o descripción breve', 'texto', 36, 540, 1040),
      E('icon', X(230), Y(1140), 68, { icon: 'chart' }), E('icon', X(540), Y(1140), 68, { icon: 'web' }), E('icon', X(850), Y(1140), 68, { icon: 'cart' }),
      TX('Marketing Digital', 'texto', 26, 230, 1245), TX('Diseño Web', 'texto', 26, 540, 1245), TX('Tiendas Online', 'texto', 26, 850, 1245)] },
    foto_derecha_firma: { name: 'Foto a la derecha · frase', elements: [BG(5), PH('tilt-right2', 830, 620, 620, 1120), BB(80, 90, 90, 'left'),
      TX('Tu título', 'titulo', 100, 80, 520, { align: 'left' }), HL('aquí', 104, 80, 625, { align: 'left' }), TX('Añadí aquí un mensaje corto y atractivo.', 'texto', 34, 80, 740, { align: 'left' }),
      E('glowline', X(140), Y(820), 20), TX('Creá, Conectá, Crecé', 'manuscrita', 60, 80, 1180, { align: 'left' })] },
    pincelada_beneficios: { name: 'Pincelada · beneficios', elements: [BG(6), { kind: 'sparks', x: X(940), y: Y(120), size: 100 },
      { kind: 'brush', x: X(420), y: Y(310), w: 760 / 1080, h: 300 / 1350, size: 60 }, TX('Tu título', 'titulo', 104, 110, 250, { align: 'left' }), HL('aquí', 108, 110, 360, { align: 'left', gradient: false, color: '#ede4ff' }),
      TX('Tu mensaje principal en pocas palabras.', 'texto', 40, 110, 560, { align: 'left' }), ...CHECK('Beneficio clave', 130, 700), ...CHECK('Otro beneficio', 130, 790), ...CHECK('Más ventajas', 130, 880),
      PH('circle', 1140, 1050, 800, 800)] },
    tip: { name: 'Tip', elements: [BG(7), PH('tip-left', 250, 645, 620, 1170), E('icon', X(640), Y(273), 56, { icon: 'bulb', color: '#c084fc' }), E('badge', X(690), Y(273), 38, { text: 'TIPS', align: 'left' }),
      TX('Tu tip', 'titulo', 110, 620, 460, { align: 'left' }), HL('aquí', 114, 620, 575, { align: 'left' }), TX('Un consejo breve para tu audiencia.', 'texto', 36, 620, 690, { align: 'left' }),
      E('icon', X(780), Y(1100), 130, { icon: 'arrow', rot: -40 })] },
    frase: { name: 'Frase inspiradora', elements: [BG(8), { kind: 'sparks', x: X(880), y: Y(140), size: 100 }, TX('Tu mensaje inspirador', 'manuscrita', 96, 540, 190),
      TX('aquí', 'manuscrita', 96, 540, 290, { color: '#c084fc', glow: true }), TX('Una frase que conecte con tu comunidad.', 'texto', 36, 540, 385),
      PH('card-tilt', 545, 800, 860, 640), BB(540, 1150, 55)] },
    gracias: { name: 'Gracias', elements: [BG(9), BB(540, 140, 90), TX('Gracias', 'titulo', 130, 540, 620), HL('por ser parte', 110, 540, 750),
      E('glowline', X(380), Y(870), 25), E('glowline', X(700), Y(870), 25), E('icon', X(540), Y(865), 90, { icon: 'heart', color: '#c084fc' }), TX('Seguimos creando juntos', 'manuscrita', 70, 540, 1000)] },
    retrato_tips: { name: 'Retrato · tips y servicios', shade: 45, elements: [BB(1010, 50, 75, 'right'), { kind: 'brush', x: X(820), y: Y(375), w: 440 / 1080, h: 150 / 1350, size: 60 },
      TX('Tips', 'manuscrita', 120, 960, 370, { align: 'right' }), TX('para potenciar tu presencia digital', 'subtitulo', 46, 1010, 500, { align: 'right', color: '#c084fc' }),
      ...CHECK('Creá contenido de valor', 630, 690), ...CHECK('Conectá con tu audiencia', 630, 780), ...CHECK('Diseñá una estrategia', 630, 870),
      E('button', X(780), Y(1010), 36, { text: '¿Querés llevar tu negocio\nal siguiente nivel?' }), TX('Te ayudamos', 'manuscrita', 56, 780, 1170),
      E('icon', X(90), Y(1200), 56, { icon: 'chart' }), E('icon', X(210), Y(1200), 56, { icon: 'web' }), E('icon', X(330), Y(1200), 56, { icon: 'cart' }), E('icon', X(450), Y(1200), 56, { icon: 'ai' })] }
  };
  const FREE_PRESETS = {
    libre_neon: { name: 'Libre · neón con servicios', shade: 45, elements: [
      E('text', 0.5, 0.1, 104, { text: 'TU NEGOCIO', font: 'destacado' }),
      E('text', 0.5, 0.19, 110, { text: 'MERECE CRECER', font: 'destacado', gradient: true, glow: true }),
      E('text', 0.5, 0.265, 46, { text: 'Potenciamos tu presencia digital.', font: 'subtitulo' }),
      E('iconRing', 0.17, 0.44, 82, { icon: 'megaphone' }), E('text', 0.3, 0.44, 54, { text: 'Community\nManager', font: 'destacado', align: 'left' }),
      E('iconRing', 0.17, 0.58, 82, { icon: 'code', square: true }), E('text', 0.3, 0.58, 54, { text: 'Landing\nPages', font: 'destacado', align: 'left' }),
      E('iconRing', 0.17, 0.72, 82, { icon: 'bag' }), E('text', 0.3, 0.72, 54, { text: 'Tiendas Online', font: 'destacado', align: 'left' }),
      E('button', 0.5, 0.89, 54, { text: '¡HABLEMOS DE\nTU PROYECTO!', font: 'destacado' }), E('icon', 0.75, 0.89, 64, { icon: 'whatsapp' })] },
    libre_clasica: { name: 'Libre · clásica con íconos', shade: 40, elements: [
      E('text', 0.5, 0.11, 112, { text: 'TU NEGOCIO', font: 'titulo' }),
      E('text', 0.5, 0.2, 112, { text: 'MERECE ', font: 'titulo' }),
      E('text', 0.5, 0.29, 48, { text: 'Potenciamos tu presencia digital.', font: 'subtitulo' }),
      E('icon', 0.14, 0.58, 86, { icon: 'chat', color: '#c084fc' }), E('text', 0.22, 0.58, 50, { text: 'Community Manager', font: 'subtitulo', align: 'left' }),
      E('icon', 0.14, 0.67, 86, { icon: 'web', color: '#c084fc' }), E('text', 0.22, 0.67, 50, { text: 'Landing Pages', font: 'subtitulo', align: 'left' }),
      E('icon', 0.14, 0.76, 86, { icon: 'cart', color: '#c084fc' }), E('text', 0.22, 0.76, 50, { text: 'Tiendas Online', font: 'subtitulo', align: 'left' }),
      E('button', 0.5, 0.9, 42, { text: '¡HABLEMOS DE TU PROYECTO!', style: 'white', font: 'subtitulo' })] },
    libre_oferta: { name: 'Libre · oferta / promo', shade: 50, frame: true, elements: [
      E('badge', 0.5, 0.1, 40, { text: 'PROMO', style: 'filled' }),
      E('text', 0.5, 0.25, 130, { text: '-30%', font: 'titulo', gradient: true, glow: true }),
      E('text', 0.5, 0.36, 60, { text: 'en toda la tienda', font: 'manuscrita' }),
      E('text', 0.5, 0.8, 44, { text: 'Solo por esta semana', font: 'subtitulo' }),
      E('button', 0.5, 0.89, 44, { text: 'Comprá ahora', style: 'filled' })] },
    libre_tips: { name: 'Libre · tips con checks', shade: 55, streaks: true, elements: [
      E('text', 0.66, 0.16, 120, { text: 'Tips', font: 'manuscrita' }),
      E('text', 0.66, 0.26, 52, { text: 'para potenciar tu negocio', font: 'subtitulo', color: '#c084fc' }),
      E('icon', 0.48, 0.42, 54, { icon: 'check', color: '#c084fc' }), E('text', 0.53, 0.42, 40, { text: 'Primer consejo', font: 'texto', align: 'left' }),
      E('icon', 0.48, 0.5, 54, { icon: 'check', color: '#c084fc' }), E('text', 0.53, 0.5, 40, { text: 'Segundo consejo', font: 'texto', align: 'left' }),
      E('icon', 0.48, 0.58, 54, { icon: 'check', color: '#c084fc' }), E('text', 0.53, 0.58, 40, { text: 'Tercer consejo', font: 'texto', align: 'left' }),
      E('button', 0.7, 0.8, 40, { text: '¿Querés saber más?' })] },
    libre_vacia: { name: 'Libre · en blanco', shade: 25, elements: [E('text', 0.5, 0.5, 90, { text: 'Tu texto', font: 'titulo' })] }
  };
  Object.entries(FIXED_PRESETS).forEach(([id, p]) => { FREE_PRESETS[`libre_${id}`] = { ...p, name: `Libre · ${p.name}`, shade: p.shade ?? 0 }; });
  Object.entries(FREE_PRESETS).forEach(([id, p]) => {
    T[id] = { name: p.name, photo: true, free: true, fields: [], draw: async (ctx, s, b) => drawFree(ctx, s, b) };
  });
  function freePreset(id) { const p = FREE_PRESETS[id]; return p ? { shade: p.shade, frame: !!p.frame, streaks: !!p.streaks, elements: JSON.parse(JSON.stringify(p.elements)) } : null; }
  // Qué elemento hay en un punto (para tocar y arrastrar en el editor). Devuelve el índice o -1.
  function hit(slide, brand, px, py) {
    const c = document.createElement('canvas').getContext('2d');
    const els = slide.elements || [];
    for (let i = els.length - 1; i >= 0; i--) {
      const b = elBox(c, els[i]);
      if (px >= b.x - 12 && px <= b.x + b.w + 12 && py >= b.y - 12 && py <= b.y + b.h + 12) return i;
    }
    return -1;
  }
  function boxOf(el) { return elBox(document.createElement('canvas').getContext('2d'), el); }

  const DEFAULTS = {
    title: 'Tu título', highlight: 'aquí', subtitle: 'Tu mensaje clave en una frase corta y atractiva.',
    bullets: ['Beneficio clave', 'Otro beneficio', 'Más ventajas'],
    services: [{ icon: 'chart', label: 'Marketing Digital' }, { icon: 'web', label: 'Diseño Web' }, { icon: 'cart', label: 'Tiendas Online' }],
    badge: '', cta: '', script: undefined
  };

  async function render(slide, brand, opts = {}) {
    await loadFonts();
    const b = brandOf(brand);
    if (b.logoUrl && !b._logo) { try { b._logo = await loadImage(b.logoUrl); } catch { b._logo = null; } }
    const s = { ...DEFAULTS, ...slide };
    const tpl = T[s.template] || T.foto_izquierda;
    const c = opts.canvas || document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.save();
    await tpl.draw(ctx, s, b);
    ctx.restore();
    if (opts.index != null && opts.total > 1) {
      ctx.save(); ctx.font = `600 24px ${F.body}`; ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.textAlign = 'right';
      ctx.fillText(`${opts.index + 1}/${opts.total}`, W - 34, H - 30); ctx.restore();
    }
    return c;
  }

  // ── Aro para la foto de perfil (1080 × 1080; Instagram la muestra en círculo) ──
  const RINGS = {
    instagram: {
      name: 'Sunset IG',
      colors: ['#feda75', '#fa7e1e', '#d62976', '#962fbf', '#4f5bd5', '#feda75'],
      glow: '#d62976',
      inner: 'rgba(255,255,255,0.9)',
      bg: '#090611'
    },
    neon_violeta: {
      name: 'Violeta pro',
      colors: ['#7c3aed', '#c084fc', '#e879f9', '#6366f1', '#7c3aed'],
      glow: '#a855f7',
      inner: 'rgba(243,232,255,0.88)',
      bg: '#070511'
    },
    neon_azul: {
      name: 'Cian neón',
      colors: ['#0ea5e9', '#38bdf8', '#22d3ee', '#3b82f6', '#0ea5e9'],
      glow: '#22d3ee',
      inner: 'rgba(224,242,254,0.9)',
      bg: '#040914'
    },
    dorado: {
      name: 'Oro lujo',
      colors: ['#fef08a', '#f5b942', '#b7791f', '#fde68a', '#d97706', '#fef08a'],
      glow: '#f5b942',
      inner: 'rgba(254,243,199,0.72)',
      bg: '#0b0804'
    },
    oro_rosa: {
      name: 'Oro rosa',
      colors: ['#fde2e4', '#f9a8d4', '#e879a8', '#f5c6aa', '#fde2e4'],
      glow: '#f472b6',
      inner: 'rgba(255,241,242,0.88)',
      bg: '#0c0609'
    },
    rosa_coral: {
      name: 'Fucsia coral',
      colors: ['#ff8fcb', '#e11d89', '#ff6b4a', '#f59e0b', '#ff8fcb'],
      glow: '#e11d89',
      inner: 'rgba(255,241,242,0.9)',
      bg: '#0c050a'
    },
    doble: {
      name: 'Doble aro',
      colors: ['#8b3dff', '#22d3ee', '#c084fc', '#38bdf8', '#8b3dff'],
      glow: '#22d3ee',
      inner: 'rgba(255,255,255,0.88)',
      bg: '#050814',
      double: true
    },
    verde: {
      name: 'Esmeralda',
      colors: ['#a7f3d0', '#10b981', '#0d9488', '#34d399', '#a7f3d0'],
      glow: '#10b981',
      inner: 'rgba(236,253,245,0.88)',
      bg: '#040c0a'
    },
    arcoiris: {
      name: 'Prisma',
      colors: ['#f43f5e', '#f59e0b', '#eab308', '#10b981', '#06b6d4', '#6366f1', '#d946ef', '#f43f5e'],
      glow: '#a855f7',
      inner: 'rgba(255,255,255,0.9)',
      bg: '#07060e'
    },
    minimal_blanco: {
      name: 'Blanco puro',
      colors: ['#ffffff', '#cbd5e1', '#f8fafc', '#94a3b8', '#ffffff'],
      glow: '#e2e8f0',
      inner: 'rgba(255,255,255,0.45)',
      bg: '#07090f'
    }
  };
  const ringPreview = (r) => `conic-gradient(from 215deg, ${r.colors.join(', ')})`;
  function makeRingGrad(ctx, r, cx, cy, S) {
    const grad = ctx.createConicGradient ? ctx.createConicGradient(-Math.PI * 0.65, cx, cy) : ctx.createLinearGradient(0, 0, S, S);
    const n = Math.max(1, r.colors.length - 1);
    r.colors.forEach((col, i) => grad.addColorStop(i / n, col));
    return grad;
  }
  function drawRingPlaceholder(ctx, cx, cy, rad) {
    const g = ctx.createRadialGradient(cx, cy - rad * 0.25, rad * 0.1, cx, cy, rad);
    g.addColorStop(0, '#2a2440');
    g.addColorStop(1, '#100d1a');
    ctx.fillStyle = g;
    ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    // Silueta minimalista de persona
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.arc(cx, cy - rad * 0.14, rad * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy + rad * 0.56, rad * 0.44, Math.PI, 0, false);
    ctx.fill();
  }
  async function ring(img, styleId = 'instagram', brand, opts = {}) {
    await loadFonts();
    const S = 1080, r = RINGS[styleId] || RINGS.instagram, b = brandOf(brand || agencyBrand);
    const c = opts.canvas || document.createElement('canvas'); c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const cx = S / 2, cy = S / 2;
    const isDouble = Boolean(r.double);
    const photoR = isDouble ? 416 : 434;
    const ringR = isDouble ? 454 : 482;
    const ringW = isDouble ? 36 : 52;
    const moatColor = r.bg || '#06070f';

    // Fondo circular oscuro compatible con el recorte de Instagram (evita bordes blancos al subir PNG)
    if (opts.transparent !== true) {
      const bgGrad = ctx.createRadialGradient(cx, cy, photoR * 0.7, cx, cy, S * 0.72);
      bgGrad.addColorStop(0, moatColor);
      bgGrad.addColorStop(1, '#04050a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, S, S);
    }

    // Foto circular + viñeta sutil interna para que el aro tenga profundidad
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, photoR, 0, Math.PI * 2);
    ctx.clip();
    if (img) {
      drawPhoto(ctx, img, cx - photoR, cy - photoR, photoR * 2, photoR * 2, opts.adjust || {});
    } else {
      drawRingPlaceholder(ctx, cx, cy, photoR);
    }
    const vig = ctx.createRadialGradient(cx, cy, photoR * 0.78, cx, cy, photoR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = vig;
    ctx.fillRect(cx - photoR, cy - photoR, photoR * 2, photoR * 2);
    ctx.restore();

    const grad = makeRingGrad(ctx, r, cx, cy, S);

    // Separación oscura limpia entre la foto y el aro (estilo IG pro)
    ctx.save();
    ctx.strokeStyle = moatColor;
    ctx.lineWidth = isDouble ? 24 : 26;
    ctx.beginPath();
    ctx.arc(cx, cy, photoR + 10, 0, Math.PI * 2);
    ctx.stroke();

    // Halo exterior enfocado (sin desbordar el recorte circular de IG)
    ctx.shadowColor = rgba(r.glow, 0.72);
    ctx.shadowBlur = isDouble ? 22 : 30;
    ctx.strokeStyle = grad;
    ctx.lineWidth = ringW;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Aro principal nítido encima del halo
    ctx.strokeStyle = grad;
    ctx.lineWidth = ringW;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Brillo especular sutil (acabado satinado) en la parte superior izquierda
    const sheen = ctx.createLinearGradient(cx - ringR, cy - ringR, cx + ringR * 0.4, cy + ringR * 0.2);
    sheen.addColorStop(0, 'rgba(255,255,255,0.48)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.1)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = sheen;
    ctx.lineWidth = Math.max(8, ringW * 0.22);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, ringR + ringW * 0.16, Math.PI * 1.08, Math.PI * 1.78);
    ctx.stroke();

    // Filete fino interior
    ctx.strokeStyle = r.inner || 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, photoR + 1, 0, Math.PI * 2);
    ctx.stroke();

    // Segundo aro exterior dentro de la zona segura de Instagram (r_max ~520)
    if (isDouble) {
      ctx.strokeStyle = grad;
      ctx.lineWidth = 14;
      ctx.shadowColor = rgba(r.glow, 0.55);
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(cx, cy, 498, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.restore();

    // Firma elegante de la agencia sobre la parte inferior del aro (opcional)
    if (opts.signature !== false && b.mono) {
      const a = Math.PI * 0.72;
      const anchorR = isDouble ? 476 : ringR;
      const bx = cx + Math.cos(a) * anchorR, by = cy + Math.sin(a) * anchorR;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      ctx.beginPath();
      ctx.arc(bx, by, 40, 0, Math.PI * 2);
      ctx.fillStyle = '#090710';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = grad;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `800 28px ${F.title}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(b.mono).slice(0, 3), bx, by + 1);
      ctx.restore();
    }
    return c;
  }

  window.KSTemplates = Object.freeze({
    list: Object.entries(T).map(([id, t]) => ({ id, name: t.name, photo: t.photo, fields: t.fields, free: !!t.free })),
    fonts: Object.keys(FONTS), freePreset, hit, boxOf, agencyBrand, drawLayer, isBackdropKind: kind => BACKDROP_KINDS.has(kind),
    presets: Object.entries(FREE_PRESETS).map(([id, p]) => ({ id, name: p.name.replace(/^Libre · /, '') })),
    rings: Object.entries(RINGS).map(([id, r]) => ({ id, name: r.name, colors: r.colors.slice(), preview: ringPreview(r), double: Boolean(r.double) })),
    icons: ICON_LIST,
    anims: ANIMS.map(([id, label]) => ({ id, label })),
    boxStyles: BOX_STYLE_LIST.map(([id, label]) => ({ id, label })),
    idles: [{ id: "", label: "Quieto" }, { id: "pulse", label: "Latido" }, { id: "float", label: "Flotar" }, { id: "wiggle", label: "Vibrar" }, { id: "breathe", label: "Respirar" }],
    defaults: DEFAULTS,
    defaultBrand,
    size: { width: W, height: H },
    render, ring, loadImage, loadFonts
  });
})();
