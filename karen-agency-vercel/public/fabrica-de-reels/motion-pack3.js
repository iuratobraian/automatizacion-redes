/* motion-pack3.js — Pack «Fábrica Motion 03»: stickers de historia, gráficos que se arman solos y dibujos
 * animados (Lottie) para reels, historias y feed. Igual que text-fx.js: todo depende del segundo del efecto
 * (lp), así la vista previa y el MP4 coinciden. Las salidas de texto están en text-fx3.js; la cámara y las
 * texturas en reel-renderer.js; los sonidos en sfx-engine.js.
 *
 * Stickers de historia (imitación visual, no interactivos): título → texto · subtítulo → opciones con |
 * Gráficos: título → rótulo · subtítulo → valores con | (p. ej. 30|55|80|45) · nunca inventa cifras: los
 *           elige la persona, el autopiloto no los usa.
 * Dibujos (Lottie): valor → color #hex del trazo (por defecto el acento del reel).
 */
(() => {
  'use strict';
  const FX = window.DynamicFX;
  if (!FX?.registerWidget || !FX.helpers) return;
  const { clamp, easeOutCubic, easeOutBack, roundRectPath } = FX.helpers;
  const hexOk = v => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(v || '').trim());
  const ease = t => easeOutCubic(clamp(t, 0, 1));
  const rr = (ctx, x, y, w, h, r) => { if (roundRectPath) roundRectPath(ctx, x, y, w, h, r); else { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); } };
  const FONT = '"Plus Jakarta Sans","Montserrat",system-ui,sans-serif';
  const HEAD = id => window.EditorPlantillas?.fontStack?.(id) || '"Archivo Black",Impact,sans-serif';
  const parts = (s, def) => { const a = String(s || '').split('|').map(x => x.trim()).filter(Boolean); return a.length ? a : def; };

  function fitFont(ctx, text, weight, size, family, maxW) {
    let sz = size;
    ctx.font = `${weight} ${sz}px ${family}`;
    while (ctx.measureText(text).width > maxW && sz > 12) { sz -= 1; ctx.font = `${weight} ${sz}px ${family}`; }
    return sz;
  }
  function card(ctx, x, y, w, h, r = 26, fill = '#ffffff') {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
    ctx.fillStyle = fill; rr(ctx, x, y, w, h, r); ctx.fill(); ctx.restore();
  }
  // Entrada tipo sticker de Instagram: aparece con un rebote corto
  const pop = (ctx, lp) => { const k = lp < 0.45 ? 0.6 + 0.4 * easeOutBack(clamp(lp / 0.45, 0, 1)) : 1; ctx.scale(k, k); };

  /* ── Stickers de historia ── */
  function poll(ctx, fx, lp, dur, pal) {
    pop(ctx, lp);
    const opts = parts(fx.subtitle, ['SÍ', 'NO']).slice(0, 2), w = 380, h = 230;
    card(ctx, -w / 2, -h / 2, w, h);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#151517';
    fitFont(ctx, String(fx.title || '¿QUÉ PENSÁS?'), 800, 30, FONT, w - 50);
    ctx.fillText(String(fx.title || '¿QUÉ PENSÁS?'), 0, -h / 2 + 52);
    // Barras que se llenan como si la gente votara
    const vote = ease((lp - 0.6) / 1.2), pcts = [0.64, 0.36];
    opts.forEach((o, i) => {
      const y = -10 + i * 70, bw = w - 50;
      ctx.fillStyle = '#efeff1'; rr(ctx, -bw / 2, y, bw, 54, 27); ctx.fill();
      ctx.fillStyle = i === 0 ? pal.accent : '#d4d4d8'; rr(ctx, -bw / 2, y, Math.max(54, bw * pcts[i] * vote), 54, 27); ctx.fill();
      ctx.fillStyle = '#151517'; ctx.font = `800 22px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(o.toUpperCase().slice(0, 18), -bw / 2 + 22, y + 28);
      ctx.textAlign = 'right'; ctx.globalAlpha *= vote; ctx.fillText(`${Math.round(pcts[i] * 100 * vote)}%`, bw / 2 - 20, y + 28); ctx.globalAlpha /= Math.max(0.001, vote) || 1;
    });
    return { w, h };
  }
  function question(ctx, fx, lp, dur, pal) {
    pop(ctx, lp);
    const w = 380, h = 190, t = String(fx.title || 'HACÉ TU PREGUNTA');
    card(ctx, -w / 2, -h / 2, w, h);
    ctx.fillStyle = pal.accent; rr(ctx, -w / 2, -h / 2, w, 92, 26); ctx.fill(); ctx.fillRect(-w / 2, -h / 2 + 60, w, 32);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
    fitFont(ctx, t, 800, 28, FONT, w - 40); ctx.fillText(t, 0, -h / 2 + 46);
    ctx.fillStyle = '#efeff1'; rr(ctx, -w / 2 + 24, 12, w - 48, 56, 16); ctx.fill();
    // Texto que se escribe solo
    const hint = String(fx.subtitle || 'Escribí acá…'), n = Math.floor(clamp((lp - 0.5) / 1.4, 0, 1) * hint.length);
    ctx.fillStyle = '#71717a'; ctx.font = `600 21px ${FONT}`; ctx.fillText(hint.slice(0, n) + (Math.floor(lp * 2) % 2 ? '|' : ''), 0, 41);
    return { w, h };
  }
  function countdown(ctx, fx, lp, dur, pal) {
    pop(ctx, lp);
    const w = 380, h = 200, t = String(fx.title || 'CUENTA REGRESIVA');
    card(ctx, -w / 2, -h / 2, w, h, 26, '#151517');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
    fitFont(ctx, t, 800, 24, FONT, w - 40); ctx.fillText(t.toUpperCase(), 0, -h / 2 + 40);
    // Ilustración: los segundos bajan en vivo desde la etiqueta (o 10)
    const from = Math.max(1, Math.min(99, parseInt(fx.badge, 10) || 10)), left = Math.max(0, Math.ceil(from - lp));
    const cells = ['00', '00', String(left).padStart(2, '0')];
    cells.forEach((v, i) => {
      const x = -120 + i * 120;
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; rr(ctx, x - 48, -18, 96, 84, 14); ctx.fill();
      ctx.fillStyle = i === 2 ? pal.accent : '#ffffff'; ctx.font = `800 46px ${FONT}`; ctx.fillText(v, x, 26);
      if (i < 2) { ctx.fillStyle = '#ffffff'; ctx.fillText(':', x + 60, 22); }
    });
    return { w, h };
  }
  function tapFollow(ctx, fx, lp, dur, pal) {
    const t = String(fx.title || 'TOCÁ PARA SEGUIR');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 14; ctx.fillStyle = hexOk(fx.value) ? fx.value : '#ffffff';
    fitFont(ctx, t, 900, 38, HEAD('russo-one'), 440); ctx.globalAlpha *= ease(lp / 0.4); ctx.fillText(t, 0, -40);
    const b = Math.abs(Math.sin(lp * 3.2)) * 22;
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-34, 20 + b); ctx.lineTo(0, 56 + b); ctx.lineTo(34, 20 + b); ctx.stroke();
    // Toque: círculo que se expande
    const r = (lp % 1.2) / 1.2; ctx.globalAlpha *= 1 - r; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 90 + b, 18 + 40 * r, 0, Math.PI * 2); ctx.stroke();
    return { w: 460, h: 220 };
  }
  function linkSticker(ctx, fx, lp, dur, pal) {
    pop(ctx, lp);
    const t = String(fx.title || 'VISITÁ EL LINK').replace(/\s*↗\s*$/, '');
    ctx.font = `800 26px ${FONT}`; const w = Math.min(460, ctx.measureText(t).width + 110), h = 66;
    card(ctx, -w / 2, -h / 2, w, h, 33);
    ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(-w / 2 + 36, 0, 18, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-w / 2 + 29, 7); ctx.lineTo(-w / 2 + 43, -7); ctx.moveTo(-w / 2 + 33, -7); ctx.lineTo(-w / 2 + 43, -7); ctx.lineTo(-w / 2 + 43, 3); ctx.stroke();
    ctx.fillStyle = pal.accent; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(t.toUpperCase(), -w / 2 + 66, 2);
    return { w, h };
  }
  function reactions(ctx, fx, lp, dur, pal) {
    pop(ctx, lp);
    const em = parts(String(fx.subtitle || '😍|🔥|👏|❤️').replace(/\s+/g, '|'), ['😍', '🔥', '👏', '❤️']).slice(0, 5);
    const w = 90 * em.length + 40, h = 104;
    card(ctx, -w / 2, -h / 2, w, h, 52, 'rgba(255,255,255,0.92)');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `54px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    em.forEach((e, i) => {
      const d = 0.15 + i * 0.12, k = lp < d ? 0 : 1 + 0.25 * Math.sin(clamp((lp - d) / 0.35, 0, 1) * Math.PI);
      const x = -w / 2 + 65 + i * 90;
      ctx.save(); ctx.translate(x, 2); ctx.scale(k, k); ctx.fillText(e, 0, 0); ctx.restore();
    });
    // Corazones que suben (como cuando reaccionan)
    for (let i = 0; i < 6; i++) {
      const s = ((lp * 0.8 + i / 6) % 1);
      ctx.save(); ctx.globalAlpha *= 1 - s; ctx.font = `30px "Noto Color Emoji",sans-serif`;
      ctx.fillText(em[i % em.length], -w / 2 + 65 + (i % em.length) * 90 + Math.sin(s * 6 + i) * 12, -h / 2 - s * 160); ctx.restore();
    }
    return { w, h };
  }

  /* ── Gráficos (los datos los pone la persona) ── */
  const nums = (s, def) => { const v = parts(s, []).map(x => Number(String(x).replace(',', '.'))).filter(Number.isFinite); return v.length ? v : def; };
  function chartFrame(ctx, fx, pal, w, h) {
    card(ctx, -w / 2, -h / 2, w, h, 26, 'rgba(15,15,20,0.78)');
    const t = String(fx.title || '');
    if (t) { ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; fitFont(ctx, t, 800, 24, FONT, w - 48); ctx.fillText(t, -w / 2 + 24, -h / 2 + 34); }
  }
  function bars(ctx, fx, lp, dur, pal) {
    const v = nums(fx.subtitle, [28, 48, 65, 39]).slice(0, 6), w = 420, h = 320, p = ease((lp - 0.2) / 1.4);
    chartFrame(ctx, fx, pal, w, h);
    const max = Math.max(...v, 1), bw = (w - 60) / v.length, base = h / 2 - 34, top = -h / 2 + 70;
    v.forEach((x, i) => {
      const bh = (base - top) * (x / max) * p, bx = -w / 2 + 30 + i * bw + bw * 0.18;
      ctx.fillStyle = x === max ? pal.accent : 'rgba(255,255,255,0.82)'; rr(ctx, bx, base - bh, bw * 0.64, bh, 8); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = `700 16px ${FONT}`; ctx.textAlign = 'center'; ctx.globalAlpha *= p; ctx.fillText(String(Math.round(x * p)), bx + bw * 0.32, base - bh - 14); ctx.globalAlpha /= Math.max(0.001, p);
    });
    return { w, h };
  }
  function pie(ctx, fx, lp, dur, pal) {
    const v = nums(fx.subtitle, [70, 30]).slice(0, 5), w = 340, h = 360, p = ease((lp - 0.2) / 1.4);
    chartFrame(ctx, fx, pal, w, h);
    const tot = v.reduce((a, b) => a + Math.max(0, b), 0) || 1, cols = [pal.accent, '#ffffff', '#a1a1aa', '#52525b', '#d4d4d8'];
    let a0 = -Math.PI / 2; const R = 110, cy = 24;
    v.forEach((x, i) => {
      const a1 = a0 + (Math.max(0, x) / tot) * Math.PI * 2 * p;
      ctx.fillStyle = cols[i % cols.length]; ctx.beginPath(); ctx.moveTo(0, cy); ctx.arc(0, cy, R, a0, a1); ctx.closePath(); ctx.fill(); a0 = a1;
    });
    ctx.fillStyle = 'rgba(15,15,20,0.95)'; ctx.beginPath(); ctx.arc(0, cy, R * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = `800 34px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round((v[0] / tot) * 100 * p)}%`, 0, cy);
    return { w, h };
  }
  function line(ctx, fx, lp, dur, pal) {
    const v = nums(fx.subtitle, [12, 18, 15, 30, 42, 60]).slice(0, 10), w = 420, h = 300, p = ease((lp - 0.2) / 1.6);
    chartFrame(ctx, fx, pal, w, h);
    const min = Math.min(...v), max = Math.max(...v), x0 = -w / 2 + 34, x1 = w / 2 - 34, y0 = h / 2 - 34, y1 = -h / 2 + 76;
    const pt = i => [x0 + (x1 - x0) * (i / Math.max(1, v.length - 1)), y0 - (y0 - y1) * ((v[i] - min) / Math.max(1e-6, max - min))];
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1; for (let k = 0; k < 4; k++) { const y = y1 + (y0 - y1) * k / 3; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
    const segs = (v.length - 1) * p;
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
    for (let i = 0; i <= Math.floor(segs); i++) { const [x, y] = pt(i); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    const f = segs - Math.floor(segs), k = Math.floor(segs);
    if (k < v.length - 1 && f > 0) { const [ax, ay] = pt(k), [bx, by] = pt(k + 1); ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f); }
    ctx.stroke();
    return { w, h };
  }
  function quote(ctx, fx, lp, dur, pal) {
    const t = String(fx.title || 'Una idea que importa'), a = ease(lp / 0.6);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = pal.accent; ctx.font = `900 150px Georgia,serif`;
    ctx.translate(0, -70 + (1 - a) * -30); ctx.scale(0.6 + 0.4 * a, 0.6 + 0.4 * a); ctx.fillText('“', 0, 0); ctx.restore();
    ctx.fillStyle = hexOk(fx.value) ? fx.value : '#ffffff'; ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 12;
    // Frase en hasta 3 renglones, que aparecen uno detrás de otro
    ctx.font = `800 38px ${HEAD('barlow-extrabold-italic')}`;
    const words = t.split(/\s+/), lines = []; let cur = '';
    words.forEach(w => { const x = cur ? `${cur} ${w}` : w; if (ctx.measureText(x).width > 430 && cur) { lines.push(cur); cur = w; } else cur = x; });
    if (cur) lines.push(cur);
    lines.slice(0, 4).forEach((l, i) => { ctx.save(); ctx.globalAlpha *= ease((lp - 0.3 - i * 0.25) / 0.4); ctx.fillText(l, 0, 10 + i * 46); ctx.restore(); });
    return { w: 460, h: 120 + lines.length * 46 };
  }
  function swipe(ctx, fx, lp, dur, pal) {
    const t = String(fx.title || 'DESLIZÁ'), dx = Math.sin(lp * 6) * 18;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = hexOk(fx.value) ? fx.value : '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 12; ctx.globalAlpha *= ease(lp / 0.4);
    ctx.font = `900 44px ${HEAD('russo-one')}`; const tw = ctx.measureText(t).width;
    ctx.fillText(t, -40 + dx * 0.3, 0);
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const ax = tw / 2 - 10 + dx; ctx.beginPath(); ctx.moveTo(ax, 0); ctx.lineTo(ax + 50, 0); ctx.moveTo(ax + 30, -20); ctx.lineTo(ax + 50, 0); ctx.lineTo(ax + 30, 20); ctx.stroke();
    return { w: tw + 160, h: 90 };
  }

  /* ── Lottie mínimo (capas de forma: trazo, relleno, rectángulo, recorte animado, grupos con transformación) ── */
  const lottieCache = new Map();
  const base = (() => { try { return new URL('assets/motion/lottie/', document.currentScript?.src || location.href).href; } catch { return 'assets/motion/lottie/'; } })();
  function loadLottie(name) {
    if (lottieCache.has(name)) return lottieCache.get(name).data;
    const entry = { data: null };
    lottieCache.set(name, entry);
    fetch(`${base}${name}.json`).then(r => (r.ok ? r.json() : null)).then(j => { entry.data = j; }).catch(() => {});
    return null;
  }
  const bez = (t, o, i) => { // ease de Lottie aproximado con el bezier cúbico (x≈t)
    const ox = Number(o?.x?.[0] ?? 0.33), oy = Number(o?.y?.[0] ?? 0), ix = Number(i?.x?.[0] ?? 0.67), iy = Number(i?.y?.[0] ?? 1);
    let u = t; for (let k = 0; k < 6; k++) { const x = 3 * (1 - u) ** 2 * u * ox + 3 * (1 - u) * u * u * ix + u ** 3 - t; const dx = 3 * (1 - u) ** 2 * ox + 6 * (1 - u) * u * (ix - ox) + 3 * u * u * (1 - ix); if (Math.abs(dx) < 1e-6) break; u = clamp(u - x / dx, 0, 1); }
    return 3 * (1 - u) ** 2 * u * oy + 3 * (1 - u) * u * u * iy + u ** 3;
  };
  function val(prop, f) {
    if (!prop) return undefined;
    if (!prop.a) return prop.k;
    const ks = prop.k;
    if (!Array.isArray(ks) || !ks.length) return undefined;
    // Algunos exportadores envuelven el valor en una lista más: [[x, y, z]]
    const un = v => (Array.isArray(v) && v.length === 1 && Array.isArray(v[0]) ? v[0] : v);
    if (f <= ks[0].t) return un(ks[0].s);
    for (let i = 0; i < ks.length - 1; i++) {
      const a = ks[i], b = ks[i + 1];
      if (f < b.t) {
        const u = bez((f - a.t) / Math.max(1e-6, b.t - a.t), a.o, a.i);
        const s = un(a.s), e = un(a.e || b.s);
        return Array.isArray(s) ? s.map((x, j) => x + ((e?.[j] ?? x) - x) * u) : s + (e - s) * u;
      }
    }
    return un(ks[ks.length - 1].s);
  }
  const rgb = c => (Array.isArray(c) ? `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})` : '');
  const num = v => (Array.isArray(v) ? v[0] : v);
  function pathLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
  function drawShapes(ctx, shapes, f, colors, depth = 0) {
    const paths = [], rects = [], ells = [];
    let stroke = null, fill = null, trimE = 100, trimS = 0;
    shapes.forEach(sh => {
      if (sh.ty === 'sh') paths.push(val(sh.ks, f));
      else if (sh.ty === 'rc') rects.push({ p: val(sh.p, f), s: val(sh.s, f), r: num(val(sh.r, f)) || 0 });
      else if (sh.ty === 'el') ells.push({ p: val(sh.p, f) || [0, 0], s: val(sh.s, f) || [10, 10] });
      else if (sh.ty === 'st') stroke = { w: num(val(sh.w, f)) || 6, o: (num(val(sh.o, f)) ?? 100) / 100, c: rgb(val(sh.c, f)) };
      else if (sh.ty === 'fl') fill = { o: (num(val(sh.o, f)) ?? 100) / 100, c: rgb(val(sh.c, f)) };
      else if (sh.ty === 'tm') { trimS = num(val(sh.s, f)) || 0; trimE = num(val(sh.e, f)) ?? 100; }
    });
    shapes.forEach((sh, gi) => {
      if (sh.ty !== 'gr') return;
      const tr = (sh.it || []).find(x => x.ty === 'tr') || {};
      const p = val(tr.p, f) || [0, 0], s = val(tr.s, f) || [100, 100], r = num(val(tr.r, f)) || 0, o = (num(val(tr.o, f)) ?? 100) / 100;
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(r * Math.PI / 180); ctx.scale(s[0] / 100, s[1] / 100); ctx.globalAlpha *= o;
      drawShapes(ctx, (sh.it || []).filter(x => x.ty !== 'tr'), f, { ...colors, idx: (colors.idx || 0) + gi }, depth + 1);
      ctx.restore();
    });
    // Emojis: colores propios del Lottie · flechas y trazos: color del reel (o el elegido en «Valor»)
    const col = colors.original && fill?.c ? fill.c : colors.list[(colors.idx || 0) % colors.list.length];
    const strokeCol = colors.original && stroke?.c ? stroke.c : colors.stroke;
    ells.forEach(e => {
      ctx.save(); ctx.beginPath(); ctx.ellipse(e.p[0], e.p[1], Math.abs(e.s[0]) / 2, Math.abs(e.s[1]) / 2, 0, 0, Math.PI * 2);
      if (fill) { ctx.globalAlpha *= fill.o; ctx.fillStyle = colors.original && fill.c ? fill.c : colors.stroke; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = strokeCol; ctx.lineWidth = stroke.w; ctx.stroke(); }
      ctx.restore();
    });
    rects.forEach(rc => {
      if (!fill) return;
      ctx.save(); ctx.globalAlpha *= fill.o; ctx.fillStyle = col; rr(ctx, rc.p[0] - rc.s[0] / 2, rc.p[1] - rc.s[1] / 2, rc.s[0], rc.s[1], rc.r); ctx.fill(); ctx.restore();
    });
    paths.forEach(pv0 => {
      let pv = pv0;
      if (!pv?.v?.length) return;
      // Curvas de Lottie (vértice + tangentes de entrada/salida) aplanadas en 14 tramos por segmento
      const pts = [], n = pv.v.length, segs = pv.c ? n : n - 1;
      // Trazos a mano hechos solo con vértices (sin tangentes): se suavizan con Catmull-Rom para que no se vean poligonales
      if (n >= 6 && ![...(pv.i || []), ...(pv.o || [])].some(t => t && (t[0] || t[1]))) {
        const at = k => pv.v[pv.c ? (k + n) % n : clamp(k, 0, n - 1)];
        pv = { ...pv, o: pv.v.map((_, k) => [(at(k + 1)[0] - at(k - 1)[0]) / 6, (at(k + 1)[1] - at(k - 1)[1]) / 6]) };
        pv.i = pv.o.map(t => [-t[0], -t[1]]);
      }
      pts.push([pv.v[0][0], pv.v[0][1]]);
      for (let k = 0; k < segs; k++) {
        const a = pv.v[k], b = pv.v[(k + 1) % n], o = pv.o?.[k] || [0, 0], ii = pv.i?.[(k + 1) % n] || [0, 0];
        const c1 = [a[0] + o[0], a[1] + o[1]], c2 = [b[0] + ii[0], b[1] + ii[1]];
        const straight = !o[0] && !o[1] && !ii[0] && !ii[1];
        const steps = straight ? 1 : 14;
        for (let q = 1; q <= steps; q++) {
          const u = q / steps, m = 1 - u;
          pts.push([m * m * m * a[0] + 3 * m * m * u * c1[0] + 3 * m * u * u * c2[0] + u * u * u * b[0],
            m * m * m * a[1] + 3 * m * m * u * c1[1] + 3 * m * u * u * c2[1] + u * u * u * b[1]]);
        }
      }
      const L = pathLen(pts), from = L * clamp(trimS, 0, 100) / 100, to = L * clamp(trimE, 0, 100) / 100;
      if (to - from < 0.5) return;
      ctx.save(); ctx.beginPath();
      let acc = 0, started = false;
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i], seg = Math.hypot(bx - ax, by - ay);
        const s0 = clamp((from - acc) / seg, 0, 1), s1 = clamp((to - acc) / seg, 0, 1);
        if (s1 > s0) {
          if (!started) { ctx.moveTo(ax + (bx - ax) * s0, ay + (by - ay) * s0); started = true; }
          ctx.lineTo(ax + (bx - ax) * s1, ay + (by - ay) * s1);
        }
        acc += seg;
      }
      if (stroke) { ctx.globalAlpha *= stroke.o; ctx.strokeStyle = strokeCol; ctx.lineWidth = stroke.w * (colors.original ? 1 : 1.6); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); }
      if (fill && pv.c) { ctx.fillStyle = colors.original && fill.c ? fill.c : colors.stroke; ctx.fill(); }
      ctx.restore();
    });
  }
  function lottieWidget(name, box, original = false) {
    return (ctx, fx, lp, dur, pal) => {
      const j = loadLottie(name);
      if (!j) return box;
      const fr = Number(j.fr) || 30, op = Number(j.op) || 120, f = Math.min(op - 1, lp * fr);
      const stroke = hexOk(fx.value) ? fx.value : pal.accent;
      const colors = { stroke, list: [pal.accent, '#ffffff', '#ff6b6b', '#4ade80', '#60a5fa', '#facc15'], idx: 0, original: original && !hexOk(fx.value) };
      ctx.save(); ctx.scale(0.5, 0.5); // el Lottie está hecho para 1080×1920; el reel trabaja en 540×960
      (j.layers || []).forEach(L => {
        if (L.ty !== 4) return;
        const p = val(L.ks?.p, f) || [540, 960], a = val(L.ks?.a, f) || [0, 0], s = val(L.ks?.s, f) || [100, 100], r = num(val(L.ks?.r, f)) || 0;
        ctx.save(); ctx.translate(p[0] - 540, p[1] - 960); ctx.rotate(r * Math.PI / 180); ctx.scale(s[0] / 100, s[1] / 100); ctx.translate(-a[0], -a[1]);
        ctx.globalAlpha *= (num(val(L.ks?.o, f)) ?? 100) / 100;
        drawShapes(ctx, L.shapes || [], f, colors);
        ctx.restore();
      });
      ctx.restore();
      return box;
    };
  }

  const W = [
    // Historias
    ['st-encuesta', '📊', 'Sticker encuesta', 'Historias', poll, { title: '¿QUÉ PENSÁS?', subtitle: 'SÍ | NO' }, 'Título = pregunta · Subtítulo = dos opciones con |'],
    ['st-pregunta', '❓', 'Sticker pregunta', 'Historias', question, { title: 'HACÉ TU PREGUNTA', subtitle: 'Escribí acá…' }, 'Título = pregunta · Subtítulo = texto de ayuda'],
    ['st-cuenta-regresiva', '⏱️', 'Sticker cuenta regresiva', 'Historias', countdown, { title: 'CUENTA REGRESIVA', badge: '10' }, 'Título = evento · Etiqueta = segundos (ilustración, no es real)'],
    ['st-tocar-seguir', '👇', 'Tocá para seguir', 'Historias', tapFollow, { title: 'TOCÁ PARA SEGUIR' }, 'Indicador animado para la siguiente historia'],
    ['st-link', '🔗', 'Sticker link', 'Historias', linkSticker, { title: 'VISITÁ EL LINK' }, 'Título = texto del link'],
    ['st-reaccion', '😍', 'Barra de reacciones', 'Historias', reactions, { subtitle: '😍 🔥 👏 ❤️' }, 'Subtítulo = emojis'],
    // Feed / reels
    ['gr-barras', '📶', 'Gráfico de barras', 'Gráficos', bars, { title: 'Resultados', subtitle: '28 | 48 | 65 | 39' }, 'Subtítulo = valores con | (poné cifras reales)'],
    ['gr-torta', '🥧', 'Gráfico de torta', 'Gráficos', pie, { title: 'Reparto', subtitle: '70 | 30' }, 'Subtítulo = valores con | (poné cifras reales)'],
    ['gr-linea', '📈', 'Línea que crece', 'Gráficos', line, { title: 'Crecimiento', subtitle: '12 | 18 | 15 | 30 | 42 | 60' }, 'Subtítulo = valores con | (poné cifras reales)'],
    ['gr-comillas', '❝', 'Frase con comillas', 'Gráficos', quote, { title: 'Una idea que importa' }, 'Título = la frase · Valor = color del texto'],
    ['gr-deslizar', '👉', 'Flecha «deslizá»', 'Gráficos', swipe, { title: 'DESLIZÁ' }, 'Para carruseles y feed'],
    // Dibujos animados (Lottie del pack)
    ['lt-flecha-mano', '↪️', 'Flecha dibujada', 'Dibujos animados', lottieWidget('flecha_mano', { w: 300, h: 140 }), {}, 'Valor = color del trazo'],
    ['lt-subrayado-mano', '〰️', 'Subrayado dibujado', 'Dibujos animados', lottieWidget('subrayado_mano', { w: 320, h: 60 }), {}, 'Valor = color del trazo'],
    ['lt-circulo-mano', '⭕', 'Círculo dibujado', 'Dibujos animados', lottieWidget('circulo_mano', { w: 320, h: 200 }), {}, 'Valor = color del trazo'],
    ['lt-estrella', '⭐', 'Estrella dibujada', 'Dibujos animados', lottieWidget('estrella', { w: 220, h: 220 }), {}, 'Valor = color del trazo'],
    ['lt-check', '✅', 'Check dibujado', 'Dibujos animados', lottieWidget('check', { w: 260, h: 180 }), {}, 'Valor = color del trazo'],
    ['lt-confeti', '🎉', 'Confeti', 'Dibujos animados', lottieWidget('confeti', { w: 540, h: 600 }), {}, 'Lluvia de papelitos de colores'],
    // Pack Motion 05: flechas y emojis dibujados
    ['lt-flecha-abajo', '⬇️', 'Flecha hacia abajo', 'Dibujos animados', lottieWidget('flecha_abajo', { w: 200, h: 300 }), {}, 'Valor = color del trazo'],
    ['lt-flecha-curva', '↩️', 'Flecha curva', 'Dibujos animados', lottieWidget('flecha_curva', { w: 300, h: 220 }), {}, 'Valor = color del trazo'],
    ['lt-flecha-doble', '⏬', 'Flecha doble', 'Dibujos animados', lottieWidget('flecha_doble', { w: 220, h: 300 }), {}, 'Valor = color del trazo'],
    ['lt-flecha-rebote', '👇', 'Flecha que rebota', 'Dibujos animados', lottieWidget('flecha_rebote', { w: 200, h: 300 }), {}, 'Valor = color del trazo'],
    ['lt-emoji-risa', '😂', 'Emoji risa', 'Emojis animados', lottieWidget('emoji_risa', { w: 160, h: 160 }, true), {}, 'Valor = un color para pintarlo entero'],
    ['lt-emoji-sonrisa', '😊', 'Emoji sonrisa', 'Emojis animados', lottieWidget('emoji_sonrisa', { w: 160, h: 160 }, true), {}, 'Valor = un color para pintarlo entero'],
    ['lt-emoji-sorpresa', '😮', 'Emoji sorpresa', 'Emojis animados', lottieWidget('emoji_sorpresa', { w: 160, h: 160 }, true), {}, 'Valor = un color para pintarlo entero'],
    ['lt-emoji-guino', '😉', 'Emoji guiño', 'Emojis animados', lottieWidget('emoji_guino', { w: 160, h: 160 }, true), {}, 'Valor = un color para pintarlo entero'],
    ['lt-emoji-corazon', '❤️', 'Emoji corazón', 'Emojis animados', lottieWidget('emoji_corazon', { w: 180, h: 180 }, true), {}, 'Valor = un color para pintarlo entero'],
    ['lt-emoji-fuego', '🔥', 'Emoji fuego', 'Emojis animados', lottieWidget('emoji_fuego', { w: 180, h: 200 }, true), {}, 'Valor = un color para pintarlo entero']
  ];
  W.forEach(([id, icon, label, category, render, defaults, desc]) => FX.registerWidget({
    id: `mp3-${id}`, icon, label, desc, category, render, defaultX: 0.5, defaultY: id.startsWith('lt-confeti') ? 0.35 : 0.5, defaultScale: 1, defaultDur: 3.5,
    defaults: { title: '', subtitle: '', value: '', badge: '', theme: 'dark', ...defaults }
  }));
  // Los Lottie se bajan apenas carga la Fábrica, así ya están listos al exportar
  ['flecha_mano', 'subrayado_mano', 'circulo_mano', 'estrella', 'check', 'confeti', 'flecha_abajo', 'flecha_curva', 'flecha_doble', 'flecha_rebote',
    'emoji_risa', 'emoji_sonrisa', 'emoji_sorpresa', 'emoji_guino', 'emoji_corazon', 'emoji_fuego'].forEach(loadLottie);
})();
