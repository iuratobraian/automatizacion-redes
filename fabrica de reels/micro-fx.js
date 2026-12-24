/* micro-fx.js — Micro animaciones de interfaz para Motion Studio: gráfico con lector de valor
 * (Activity Ribbon), notificaciones que llegan (Swipe Toast), botón de me gusta (Pulse Heart),
 * checklist con resorte (Spring Check) y medidor de reparto (Context Meter).
 * Se reproducen solos: el "toque", el cursor y los cambios están agendados por tiempo, así lo que
 * se ve en la vista previa queda igual en el MP4 exportado. Categoría "Motion Studio".
 */
(() => {
  'use strict';
  const FX = window.DynamicFX;
  if (!FX?.registerWidget || !FX.helpers) return;
  const { drawCardBase, fitText, roundRectPath, easeOutCubic, easeOutBack, clamp, formatEs, TEXT_FONT } = FX.helpers;

  const seg = (lp, at, len) => clamp((lp - at) / len, 0, 1);
  const parts = (t, max = 6) => String(t || '').split('|').map(s => s.trim()).filter(Boolean).slice(0, max);
  const num = s => { const n = Number(String(s || '').replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : 0; };
  const compact = v => (v >= 1e6 ? `${(v / 1e6).toFixed(1).replace('.', ',')} M` : v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1).replace('.', ',')} k` : String(Math.round(v)));
  // Resorte amortiguado (como los de motion): visual ≈ duración percibida, bounce 0..1
  function spring(t, visual = 0.24, bounce = 0.2) {
    if (t <= 0) return 0;
    const z = 1 - bounce, w = (2 * Math.PI) / (2 * visual);
    if (z >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
    const wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t));
  }
  function txt(ctx, s, x, y, font, color, align = 'left', base = 'middle') {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(s, x, y);
  }
  const dark = pal => pal.ink === '#f8fafc';
  // Color con transparencia (solo si es #rrggbb; si no, se usa tal cual)
  const ha = (c, aa) => (/^#[0-9a-f]{6}$/i.test(String(c)) ? c + aa : c);

  /* ================= Activity Ribbon ================= */
  const SAMPLE = [1840, 2120, 2590, 2110, 2160, 1370, 1720, 3310, 3940, 3580, 3020, 3120, 2840, 3430, 4860, 4570, 5440, 6170, 5820, 6530, 5860, 4720, 3910, 4370, 4140, 3810, 4990, 5560, 6120, 5880, 7130, 7590, 8240, 7530];
  function trace(vals) {
    const peak = Math.max(1, ...vals), order = 10 ** Math.floor(Math.log10(peak)), top = Math.ceil(peak / order) * order;
    const y = vals.map(v => 1 - v / top), last = vals.length - 1;
    const tan = y.map((v, i) => {
      const l = v - y[i - 1], r = y[i + 1] - v;
      if (i === 0) return r; if (i === last) return l;
      return l * r > 0 ? (2 * l * r) / (l + r) : 0;
    });
    const at = f => {
      if (last < 1) return y[0];
      const i = Math.min(Math.floor(f * last), last - 1), u = f * last - i;
      return y[i] + (y[i + 1] - y[i]) * u * u * (3 - 2 * u) + u * (1 - u) * ((1 - u) * tan[i] - u * tan[i + 1]);
    };
    return { y, tan, top, at, last };
  }
  function renderRibbon(ctx, fx, lp, dur, pal) {
    const w = 430, h = 330, x0 = -w / 2 + 26, x1 = w / 2 - 70, top = -h / 2 + 140, bot = h / 2 - 56;
    let vals = String(fx.subtitle || '').split(/[|,;]/).map(num).filter(v => v > 0);
    if (vals.length < 3) vals = SAMPLE;
    const T = trace(vals), n = vals.length, ink = pal.accent;
    drawCardBase(ctx, -w / 2, -h / 2, w, h, 26, pal);
    // Cursor: recorre la curva hasta el pico, descansa y salta al último dato
    const peak = vals.indexOf(Math.max(...vals)), stops = peak === n - 1 ? [Math.round((n - 1) * 0.55), n - 1] : [peak, n - 1];
    const avail = Math.max(2, dur - 0.8), sw0 = 0.4, sw1 = 0.4 + avail * 0.45, hop = 0.4 + avail * 0.7;
    const fA = stops[0] / (n - 1), fB = stops[1] / (n - 1);
    let f, roll = -1;
    if (lp < sw1) f = fA * (1 - Math.pow(1 - seg(lp, sw0, sw1 - sw0), 3));
    else { const g = seg(lp, hop, 0.45); f = fA + (fB - fA) * easeOutCubic(g); if (g > 0 && g < 1) roll = g; }
    const sel = Math.round(f * (n - 1));
    const X = fr => x0 + (x1 - x0) * fr, Y = v => top + (bot - top) * v;
    // Encabezado
    ctx.save(); ctx.strokeStyle = pal.muted; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath();
    [[0, 8, 5], [6, 8, -3], [12, 8, 2], [18, 8, -8]].forEach(([dx, , y2]) => { ctx.moveTo(x0 + dx, -h / 2 + 42); ctx.lineTo(x0 + dx, -h / 2 + 34 + y2 * 0.6 - 4); });
    ctx.stroke(); ctx.restore();
    ctx.font = `600 17px ${TEXT_FONT}`;
    txt(ctx, fitText(ctx, fx.title || 'Seguidores', 220), x0 + 30, -h / 2 + 36, ctx.font, pal.ink);
    const prev = vals[sel - 1];
    if (prev > 0 && lp > 0.5) {
      const d = ((vals[sel] - prev) / prev) * 100, up = d >= 0, s = `${up ? '+' : ''}${d.toFixed(1).replace('.', ',')}%`;
      ctx.font = `600 14px ${TEXT_FONT}`; const tw = ctx.measureText(s).width + 32, col = up ? pal.good : pal.bad;
      ctx.save(); ctx.globalAlpha *= 0.16; ctx.fillStyle = col; roundRectPath(ctx, w / 2 - 26 - tw, -h / 2 + 22, tw, 28, 9); ctx.fill(); ctx.restore();
      ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.beginPath();
      const ax = w / 2 - 26 - tw + 10, ay = -h / 2 + 36, sy = up ? 1 : -1;
      ctx.moveTo(ax, ay + 4 * sy); ctx.lineTo(ax + 5, ay - 1 * sy); ctx.lineTo(ax + 8, ay + 2 * sy); ctx.lineTo(ax + 13, ay - 4 * sy); ctx.stroke(); ctx.restore();
      txt(ctx, s, w / 2 - 34, -h / 2 + 37, ctx.font, col, 'right');
    }
    // Lector del número: cuenta mientras recorre y rueda dígito a dígito al saltar
    const unit = String(fx.value || 'nuevos'), ry = -h / 2 + 92, font = `600 46px ${TEXT_FONT}`;
    ctx.save(); ctx.beginPath(); ctx.rect(x0 - 4, ry - 30, w - 40, 60); ctx.clip();
    if (roll < 0) {
      const cont = lp < sw1 ? T.last * f : sel, i0 = Math.floor(cont), u = cont - i0;
      const v = lp < sw1 ? vals[i0] + ((vals[Math.min(n - 1, i0 + 1)] || vals[i0]) - vals[i0]) * u : vals[sel];
      txt(ctx, formatEs(v), x0, ry, font, pal.ink);
    } else {
      const a = formatEs(vals[stops[0]]), b = formatEs(vals[stops[1]]), e = easeOutCubic(clamp(roll * 1.6, 0, 1));
      ctx.font = font; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const same = a.length === b.length;
      let x = x0;
      const chars = same ? Array.from(b) : [b];
      chars.forEach((ch, i) => {
        const old = same ? a[i] : a, cw = ctx.measureText(ch).width;
        if (old === ch) { ctx.fillStyle = pal.ink; ctx.fillText(ch, x, ry); x += cw; return; }
        ctx.fillStyle = pal.ink;
        ctx.globalAlpha = 1 - e; ctx.fillText(old, x, ry - e * 40);
        ctx.globalAlpha = e; ctx.fillText(ch, x, ry + (1 - e) * 40);
        ctx.globalAlpha = 1; x += cw;
      });
    }
    ctx.font = font; const nw = ctx.measureText(formatEs(vals[sel])).width;
    ctx.restore();
    txt(ctx, unit, x0 + nw + 10, ry + 8, `500 16px ${TEXT_FONT}`, pal.muted);
    // Grilla punteada y escala
    ctx.save(); ctx.strokeStyle = pal.ink; ctx.globalAlpha *= 0.13; ctx.setLineDash([3, 4]); ctx.lineWidth = 1;
    [0, 0.5, 1].forEach(k => { ctx.beginPath(); ctx.moveTo(x0, Y(k)); ctx.lineTo(x1, Y(k)); ctx.stroke(); });
    ctx.restore();
    [T.top, T.top / 2, 0].forEach((v, k) => txt(ctx, compact(v), w / 2 - 22, Y(k * 0.5), `500 12px ${TEXT_FONT}`, pal.muted, 'right'));
    // Curva: gris completa (se dibuja al entrar) y de color hasta el cursor
    const path = () => {
      ctx.beginPath(); ctx.moveTo(X(0), Y(T.y[0]));
      const step = 1 / Math.max(1, T.last);
      for (let i = 1; i <= T.last; i++) ctx.bezierCurveTo(X((i - 2 / 3) * step), Y(T.y[i - 1] + T.tan[i - 1] / 3), X((i - 1 / 3) * step), Y(T.y[i] - T.tan[i] / 3), X(i * step), Y(T.y[i]));
    };
    const draw0 = seg(lp, 0.05, 0.8);
    ctx.save(); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.save(); ctx.beginPath(); ctx.rect(x0 - 4, top - 20, (x1 - x0 + 8) * draw0, bot - top + 40); ctx.clip();
    path(); ctx.strokeStyle = pal.ink; ctx.globalAlpha *= 0.23; ctx.stroke(); ctx.restore();
    const cx = X(f);
    ctx.save(); ctx.beginPath(); ctx.rect(x0 - 4, top - 20, cx - x0 + 4, bot - top + 40); ctx.clip();
    path(); ctx.lineTo(X(1), bot); ctx.lineTo(X(0), bot); ctx.closePath();
    const gr = ctx.createLinearGradient(0, top, 0, bot); gr.addColorStop(0, ha(ink, '66')); gr.addColorStop(1, ha(ink, '04'));
    ctx.fillStyle = gr; ctx.fill(); path(); ctx.strokeStyle = ink; ctx.stroke(); ctx.restore();
    ctx.restore();
    if (lp > sw0 - 0.1) {
      const py = Y(T.at(f)), a0 = clamp((lp - sw0 + 0.1) / 0.25, 0, 1);
      ctx.save(); ctx.globalAlpha *= a0;
      const hl = ctx.createLinearGradient(0, top - 6, 0, bot + 6); hl.addColorStop(0, ha(ink, '00')); hl.addColorStop(0.32, ink); hl.addColorStop(0.68, ink); hl.addColorStop(1, ha(ink, '00'));
      ctx.fillStyle = hl; ctx.globalAlpha *= 0.64; ctx.fillRect(cx - 0.5, top - 6, 1, bot - top + 12); ctx.globalAlpha /= 0.64;
      ctx.fillStyle = ha(ink, '2e'); ctx.beginPath(); ctx.arc(cx, py, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.cardBg; ctx.beginPath(); ctx.arc(cx, py, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(cx, py, 5.5, 0, Math.PI * 2); ctx.fill();
      // Etiqueta del punto (abajo) y extremos
      const lbl = `${fx.badge || 'Día'} ${sel + 1}`;
      ctx.font = `600 12px ${TEXT_FONT}`; const lw = Math.max(52, ctx.measureText(lbl).width + 16), lx = clamp(cx, x0 + lw / 2, x1 - lw / 2);
      [[0, x0, 'left'], [n - 1, x1, 'right']].forEach(([i, xx, al]) => {
        const gap = Math.abs((al === 'left' ? xx + 24 : xx - 24) - lx) - lw / 2;
        ctx.save(); ctx.globalAlpha *= clamp((gap - 4) / 12, 0, 1); txt(ctx, `${fx.badge || 'Día'} ${i + 1}`, xx, bot + 26, `500 12px ${TEXT_FONT}`, pal.muted, al); ctx.restore();
      });
      ctx.fillStyle = pal.ink; roundRectPath(ctx, lx - lw / 2, bot + 14, lw, 24, 7); ctx.fill();
      txt(ctx, lbl, lx, bot + 26, ctx.font, pal.cardBg.startsWith('rgba') ? '#0f131e' : pal.cardBg, 'center');
      ctx.restore();
    }
    return { w, h };
  }

  /* ================= Swipe Toast ================= */
  function renderToast(ctx, fx, lp, dur, pal) {
    const titles = parts(fx.title || 'Nuevo mensaje', 4), descs = parts(fx.subtitle, 4), icons = parts(fx.badge || '🔔', 4);
    const n = titles.length, w = 390, h = descs.length ? 84 : 70, gapY = 12;
    const every = n > 1 ? clamp((dur - 1.4) / n, 0.45, 0.9) : 0, exit = Math.max(1.2, dur - 0.55);
    const ex = seg(lp, exit, 0.45), A = ctx.globalAlpha;
    const totalH = n * h + (n - 1) * gapY;
    for (let i = 0; i < n; i++) {
      const at = 0.15 + i * every, t = lp - at;
      if (t <= 0) continue;
      // Sube con un rebote corto; los anteriores se corren hacia arriba con el mismo resorte
      const enter = spring(t, 0.3, 0.18);
      let push = 0;
      for (let j = i + 1; j < n; j++) push += spring(lp - (0.15 + j * every), 0.3, 0.12);
      const y = totalH / 2 - h / 2 - push * (h + gapY) + (1 - enter) * (h + 60) + ex * (h + 120);
      ctx.save(); ctx.globalAlpha = A * clamp(t / 0.24, 0, 1) * (1 - ex); ctx.translate(0, y);
      const x = -w / 2, top = -h / 2;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8;
      ctx.fillStyle = dark(pal) ? '#1c1c1e' : '#ffffff'; roundRectPath(ctx, x, top, w, h, 14); ctx.fill(); ctx.restore();
      ctx.save(); roundRectPath(ctx, x, top, w, h, 14); ctx.clip();
      ctx.fillStyle = ha(pal.accent, '1f'); roundRectPath(ctx, x + 14, -22, 44, 44, 10); ctx.fill();
      txt(ctx, icons[i] || icons[0], x + 36, 1, `24px ${TEXT_FONT}`, pal.accent, 'center');
      const action = String(fx.value || ''), aw = action ? (ctx.font = `600 14px ${TEXT_FONT}`, ctx.measureText(action).width + 26) : 0;
      const tx = x + 70, tw = w - 84 - (aw ? aw + 10 : 0);
      ctx.font = `600 17px ${TEXT_FONT}`;
      txt(ctx, fitText(ctx, titles[i], tw), tx, descs[i] ? -11 : 0, ctx.font, pal.ink);
      if (descs[i]) { ctx.font = `400 15px ${TEXT_FONT}`; txt(ctx, fitText(ctx, descs[i], tw), tx, 13, ctx.font, pal.muted); }
      if (aw) {
        ctx.fillStyle = pal.ink; roundRectPath(ctx, x + w - 14 - aw, -16, aw, 32, 9); ctx.fill();
        txt(ctx, action, x + w - 14 - aw / 2, 1, `600 14px ${TEXT_FONT}`, dark(pal) ? '#1c1c1e' : '#ffffff', 'center');
      }
      // Mecha que se consume (solo en la última que llegó)
      const newest = i === n - 1 || lp < 0.15 + (i + 1) * every;
      if (newest) {
        const life = Math.max(0.8, exit - at), k = 1 - clamp(t / life, 0, 1), fw = w * k;
        const g = ctx.createLinearGradient(x, 0, x + fw, 0);
        g.addColorStop(0, ha(pal.accent, '00')); g.addColorStop(0.3, pal.accent); g.addColorStop(0.7, pal.accent); g.addColorStop(1, ha(pal.accent, '00'));
        ctx.fillStyle = g; ctx.fillRect(x, h / 2 - 3, fw, 3);
      }
      ctx.restore(); ctx.restore();
    }
    ctx.globalAlpha = A;
    return { w, h: totalH + 40 };
  }

  /* ================= Pulse Heart ================= */
  const OUT = 0.4;
  const back = (k, c) => { const u = k - 1; return 1 + (c + 1) * u ** 3 + c * u ** 2; };
  const swellOf = (t, c) => (t <= 0 ? 0 : t < OUT ? 1 - (1 - t / OUT) ** 3 : 1 - back((t - OUT) / (1 - OUT), c));
  function heartPath(ctx, s) {
    ctx.beginPath(); ctx.moveTo(0, s * 0.34);
    ctx.bezierCurveTo(-s * 0.62, -s * 0.06, -s * 0.46, -s * 0.5, -s * 0.22, -s * 0.46);
    ctx.bezierCurveTo(-s * 0.1, -s * 0.44, -s * 0.02, -s * 0.36, 0, -s * 0.26);
    ctx.bezierCurveTo(s * 0.02, -s * 0.36, s * 0.1, -s * 0.44, s * 0.22, -s * 0.46);
    ctx.bezierCurveTo(s * 0.46, -s * 0.5, s * 0.62, -s * 0.06, 0, s * 0.34); ctx.closePath();
  }
  function starPath(ctx, s) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.2 : s * 0.46, a = -Math.PI / 2 + i * Math.PI / 5; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r + s * 0.03); }
    ctx.closePath();
  }
  function renderHeart(ctx, fx, lp, dur, pal) {
    const kind = String(fx.badge || 'corazón').toLowerCase(), star = /estrella|star/.test(kind), thumb = /pulgar|thumb|like/.test(kind);
    const liked0 = star ? '#fbbf24' : thumb ? pal.accent : '#ff4d6d', idle = '#a1a1aa';
    const size = 64, tap = 0.7, D = 0.56, t = (lp - tap) / D;
    const s = t <= 0 ? 0 : t >= 1 ? 0 : swellOf(t, 1.7), liked = t >= OUT;
    const base = Math.max(0, Math.round(num(fx.value || '1248'))), shownN = liked ? base + 1 : base;
    const label = String(fx.title || '');
    ctx.font = `600 ${size * 0.5}px ${TEXT_FONT}`;
    const cw = ctx.measureText(formatEs(base + 1)).width;
    const padX = size * 0.3, pw = padX + size + size * 0.25 + cw + size * 0.4, ph = size * 1.6;
    const pop = easeOutBack(seg(lp, 0, 0.35)), A = ctx.globalAlpha;
    ctx.save(); ctx.globalAlpha = A * seg(lp, 0, 0.2); ctx.scale(pop * (1 - 0.03 * s), pop * (1 - 0.03 * s));
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillStyle = dark(pal) ? (liked ? '#2b1c22' : '#1c1c1f') : (liked ? '#fff1f3' : '#ffffff');
    roundRectPath(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2); ctx.fill(); ctx.restore();
    const hx = -pw / 2 + padX + size / 2;
    // Corazones que flotan después del me gusta
    if (liked && !thumb) {
      for (let k = 0; k < 7; k++) {
        const born = tap + D * OUT + k * 0.32, u = (lp - born) / 1.6;
        if (u <= 0 || u >= 1) continue;
        ctx.save(); ctx.globalAlpha = A * (1 - u) * 0.9; ctx.translate(hx + Math.sin(u * 6 + k) * 16, -u * 150 - 20);
        ctx.fillStyle = liked0; const ss = 18 + (k % 3) * 5; star ? starPath(ctx, ss) : heartPath(ctx, ss); ctx.fill(); ctx.restore();
      }
    }
    // Estallido de puntitos y anillo al tildar
    const bt = lp - (tap + D * OUT);
    if (bt > 0 && bt < 0.55) {
      const u = bt / 0.55;
      ctx.save(); ctx.strokeStyle = liked0; ctx.lineWidth = 3 * (1 - u); ctx.globalAlpha = A * (1 - u);
      ctx.beginPath(); ctx.arc(hx, 0, size * (0.4 + 0.5 * easeOutCubic(u)), 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = liked0;
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, r = size * (0.5 + 0.45 * easeOutCubic(u)); ctx.beginPath(); ctx.arc(hx + Math.cos(a) * r, Math.sin(a) * r, 4 * (1 - u), 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    const k = 1 - 0.7 * s;
    ctx.save(); ctx.translate(hx, 0); ctx.scale(k, k);
    if (thumb) {
      if (!liked && typeof ctx.filter === 'string') ctx.filter = 'grayscale(1) opacity(0.7)';
      txt(ctx, '👍', 0, 4, `${size * 0.82}px ${TEXT_FONT}`, '#fff', 'center');
    } else {
      star ? starPath(ctx, size) : heartPath(ctx, size);
      if (liked) { ctx.shadowColor = ha(liked0, '55'); ctx.shadowBlur = 10; ctx.shadowOffsetY = 2; ctx.fillStyle = liked0; ctx.fill(); }
      else { ctx.strokeStyle = idle; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke(); }
    }
    ctx.restore();
    // Contador que rueda
    const cx = hx + size / 2 + size * 0.25, a = formatEs(base), b = formatEs(base + 1);
    const r = easeOutCubic(seg(lp, tap + D * OUT, 0.35)), fs = size * 0.5;
    ctx.save(); ctx.beginPath(); ctx.rect(cx - 4, -fs * 0.62, cw + 12, fs * 1.24); ctx.clip();
    ctx.font = `600 ${fs}px ${TEXT_FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = dark(pal) ? '#f5f5f5' : '#1c1c1f';
    if (!liked || r >= 1 || a.length !== b.length) ctx.fillText(formatEs(shownN), cx, 2);
    else {
      let x = cx;
      Array.from(b).forEach((ch, i) => {
        const cw2 = ctx.measureText(ch).width;
        if (ch === a[i]) ctx.fillText(ch, x, 2);
        else { ctx.fillText(a[i], x, 2 - r * fs); ctx.fillText(ch, x, 2 + (1 - r) * fs); }
        x += cw2;
      });
    }
    ctx.restore(); ctx.restore();
    if (label) txt(ctx, fitText((ctx.font = `700 20px ${TEXT_FONT}`, ctx), label, 360), 0, ph / 2 + 26, ctx.font, pal.ink, 'center');
    ctx.globalAlpha = A;
    return { w: pw + 30, h: ph + (label ? 70 : 30) };
  }

  /* ================= Spring Check ================= */
  function renderSpringCheck(ctx, fx, lp, dur, pal) {
    const list = parts(fx.subtitle || 'Grabar el reel | Editar en la Fábrica | Publicar y medir', 5);
    const title = String(fx.title || ''), w = 440, rowH = 66, headH = title ? 58 : 18, h = headH + list.length * rowH + 18;
    drawCardBase(ctx, -w / 2, -h / 2, w, h, 26, pal);
    if (title) { ctx.font = `800 21px ${TEXT_FONT}`; txt(ctx, fitText(ctx, title, w - 56), -w / 2 + 28, -h / 2 + 36, ctx.font, pal.ink); }
    const every = clamp((dur - 1.4) / list.length, 0.45, 0.85), box = 34;
    list.forEach((item, i) => {
      const y = -h / 2 + headH + rowH * i + rowH / 2 + 4, x = -w / 2 + 28;
      const enter = easeOutCubic(seg(lp, 0.1 + i * 0.08, 0.4));
      const at = 0.75 + i * every, t = spring(lp - at, 0.24, 0.2), held = clamp(t, 0, 1);
      const press = lp > at - 0.12 && lp < at ? 0.91 : 1;
      ctx.save(); ctx.globalAlpha *= enter; ctx.translate((1 - enter) * -20, 0);
      ctx.save(); ctx.translate(x + box / 2, y); const sw = press * (1 + 0.35 * Math.max(0, t - 1)); ctx.scale(sw, sw);
      ctx.fillStyle = ha(pal.ink, '29'); ctx.strokeStyle = pal.ink; ctx.lineWidth = 1.5;
      ctx.save(); ctx.globalAlpha *= 0.32; roundRectPath(ctx, -box / 2, -box / 2, box, box, 11); ctx.fill(); ctx.stroke(); ctx.restore();
      if (t > 0) {
        ctx.save(); roundRectPath(ctx, -box / 2, -box / 2, box, box, 11); ctx.clip();
        ctx.scale(Math.max(0, t), Math.max(0, t)); ctx.fillStyle = pal.accent; roundRectPath(ctx, -box / 2, -box / 2, box, box, 11); ctx.fill(); ctx.restore();
        const tick = clamp((held - 0.26) / 0.74, 0, 1);
        if (tick > 0) {
          const s = box * 0.68 / 24, P = [[5, 13.5], [9.5, 18], [19, 6.5]].map(([a, b]) => [(a - 12) * s, (b - 12) * s]);
          const L1 = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]), L2 = Math.hypot(P[2][0] - P[1][0], P[2][1] - P[1][1]), L = (L1 + L2) * tick;
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]);
          if (L <= L1) ctx.lineTo(P[0][0] + (P[1][0] - P[0][0]) * L / L1, P[0][1] + (P[1][1] - P[0][1]) * L / L1);
          else { ctx.lineTo(P[1][0], P[1][1]); const u = (L - L1) / L2; ctx.lineTo(P[1][0] + (P[2][0] - P[1][0]) * u, P[1][1] + (P[2][1] - P[1][1]) * u); }
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.font = `500 21px ${TEXT_FONT}`; const label = fitText(ctx, item, w - 110), lw = ctx.measureText(label).width, lx = x + box + 16;
      ctx.save(); ctx.globalAlpha *= 1 - 0.45 * held; txt(ctx, label, lx, y, ctx.font, pal.ink); ctx.restore();
      const rule = clamp((held - 0.12) / (0.84 - 0.12), 0, 1);
      if (rule > 0) { ctx.save(); ctx.globalAlpha *= 0.72; ctx.fillStyle = pal.ink; roundRectPath(ctx, lx, y - 1.5, lw * rule, 3, 1.5); ctx.fill(); ctx.restore(); }
      ctx.restore();
    });
    return { w, h };
  }

  /* ================= Context Meter ================= */
  const PALETTE = ['#688dff', '#3ec8ab', '#ffb254', '#c68fff', '#ff7a90', '#9bd65a'];
  function renderMeter(ctx, fx, lp, dur, pal) {
    const rows = parts(fx.subtitle || 'Contenido: 12 | Clientes: 9 | Reuniones: 6 | Admin: 4', 6).map((p, i) => {
      const m = p.match(/^(.*?)[:=]\s*([\d.,]+)\s*$/);
      return { label: m ? m[1].trim() : p, v: m ? num(m[2]) : 0, color: PALETTE[i % PALETTE.length] };
    }).filter(r => r.v > 0);
    if (!rows.length) rows.push({ label: 'Uso', v: 1, color: PALETTE[0] });
    const total = rows.reduce((s, r) => s + r.v, 0), max = Math.max(1, num(fx.value) || total), unit = String(fx.badge || 'h');
    const pct = v => `${Math.round((v / max) * 100)}%`, title = String(fx.title || 'Tu semana');
    let acc = 0; const ends = rows.map(r => (acc += r.v) / max);
    // Abre a los 0,8 s y después resalta cada fila
    const open = spring(lp - 0.8, 0.36, 0), o = clamp(open, 0, 1);
    const hiStart = 2.0, per = clamp((dur - hiStart - 0.4) / rows.length, 0.5, 1);
    const cur = lp >= hiStart && lp < hiStart + per * rows.length ? Math.floor((lp - hiStart) / per) : -1, chosen = rows[cur];
    const W = 168 + (400 - 168) * o, headH = 44 + 36 * o, rowH = 40, listH = (rows.length + 1) * rowH + 14, H = headH + 12 + listH * o;
    const pop = easeOutBack(seg(lp, 0, 0.35)), A = ctx.globalAlpha;
    ctx.save(); ctx.globalAlpha = A * seg(lp, 0, 0.2); ctx.scale(pop, pop); ctx.translate(0, -(listH * o) / 2);
    const x = -W / 2, y = -(headH + 12) / 2;
    drawCardBase(ctx, x, y, W, H, 22, pal);
    ctx.save(); roundRectPath(ctx, x, y, W, H, 22); ctx.clip();
    const dial = 32 + 36 * o, dcx = x + 12 + dial / 2, dcy = y + 6 + headH / 2, R = dial / 2, count = 48;
    for (let i = 0; i < count; i++) {
      const owner = ends.findIndex(e => e > (i + 0.5) / count), seg0 = rows[owner], lit = chosen && owner === cur;
      const a = (i / count) * Math.PI * 2 - Math.PI / 2, r1 = R * (1 - 3 / 40), r2 = R * (1 - (lit ? 15 : 12 + 2 * (1 - o)) / 40);
      ctx.strokeStyle = seg0 ? seg0.color : ha(pal.ink, '24'); ctx.lineWidth = Math.min(5, 138 / count) * dial / 80; ctx.lineCap = 'round';
      ctx.save(); ctx.globalAlpha *= chosen && !lit ? 0.24 : 1;
      ctx.beginPath(); ctx.moveTo(dcx + Math.cos(a) * r1, dcy + Math.sin(a) * r1); ctx.lineTo(dcx + Math.cos(a) * r2, dcy + Math.sin(a) * r2); ctx.stroke(); ctx.restore();
    }
    ctx.save(); ctx.globalAlpha *= o; txt(ctx, pct(chosen ? chosen.v : total), dcx, dcy + 1, `600 ${13 * (0.6 + 0.4 * o)}px ${TEXT_FONT}`, total > max && !chosen ? pal.bad : pal.ink, 'center'); ctx.restore();
    const tx = dcx + R + 14;
    ctx.save(); ctx.globalAlpha *= 1 - clamp(o * 2, 0, 1); txt(ctx, `${pct(total)} usado`, tx, dcy, `600 15px ${TEXT_FONT}`, pal.ink); ctx.restore();
    ctx.save(); ctx.globalAlpha *= clamp((o - 0.3) / 0.7, 0, 1);
    txt(ctx, fitText((ctx.font = `600 16px ${TEXT_FONT}`, ctx), chosen ? chosen.label : title, W - 150), tx, dcy - 11, ctx.font, pal.ink);
    txt(ctx, chosen ? `${formatEs(chosen.v)} ${unit}` : `${formatEs(total)} / ${formatEs(max)} ${unit}`, tx, dcy + 13, `500 13px ${TEXT_FONT}`, pal.muted);
    ctx.restore();
    ctx.save(); ctx.translate(x + W - 22, dcy); ctx.rotate(Math.PI * o); ctx.strokeStyle = pal.muted; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-5, -2.5); ctx.lineTo(0, 2.5); ctx.lineTo(5, -2.5); ctx.stroke(); ctx.restore();
    if (o > 0.01) {
      const ly = y + headH + 12;
      ctx.save(); ctx.globalAlpha *= o; ctx.fillStyle = dark(pal) ? 'rgba(0,0,0,0.35)' : '#ffffff';
      roundRectPath(ctx, x + 6, ly, W - 12, listH - 6, 16); ctx.fill();
      rows.forEach((r, i) => {
        const ry = ly + 7 + i * rowH + rowH / 2;
        if (i === cur) { ctx.fillStyle = ha(pal.ink, '12'); roundRectPath(ctx, x + 11, ry - 18, W - 22, 36, 10); ctx.fill(); }
        ctx.fillStyle = r.color; roundRectPath(ctx, x + 22, ry - 4.5, 9, 9, 3); ctx.fill();
        txt(ctx, fitText((ctx.font = `500 14px ${TEXT_FONT}`, ctx), r.label, W * 0.36), x + 40, ry, ctx.font, pal.ink);
        const bx = x + W * 0.56, bw = W * 0.24, fill = easeOutCubic(seg(open, 0.2 + 0.08 * Math.min(i, 5), 0.8)) * Math.min(1, r.v / max);
        ctx.fillStyle = ha(pal.ink, '24'); roundRectPath(ctx, bx, ry - 2.5, bw, 5, 2.5); ctx.fill();
        ctx.save(); ctx.globalAlpha *= chosen && i !== cur ? 0.45 : 1; ctx.fillStyle = r.color; roundRectPath(ctx, bx, ry - 2.5, Math.max(5, bw * fill), 5, 2.5); ctx.fill(); ctx.restore();
        txt(ctx, formatEs(r.v), x + W - 22, ry, `500 13px ${TEXT_FONT}`, pal.ink, 'right');
      });
      const fy = ly + 7 + rows.length * rowH + rowH / 2 - 4, over = total > max;
      txt(ctx, over ? 'Pasado del límite' : 'Disponible', x + 22, fy, `500 13px ${TEXT_FONT}`, over ? pal.bad : pal.muted);
      txt(ctx, `${formatEs(Math.abs(max - total))} ${unit}`, x + W - 22, fy, `500 13px ${TEXT_FONT}`, over ? pal.bad : pal.muted, 'right');
      ctx.restore();
    }
    ctx.restore(); ctx.restore(); ctx.globalAlpha = A;
    return { w: 420, h: headH + 12 + listH + 30 };
  }

  const WIDGETS = [
    { id: 'mx-activity-ribbon', icon: '📈', label: 'Gráfico con lector (Activity)', desc: 'Curva que se dibuja, el punto la recorre y el número rueda. Datos en el subtítulo con | (solo cifras reales), valor = unidad, etiqueta = eje («Día»)', render: renderRibbon, defaultY: 0.42, defaultDur: 4.6, defaults: { title: 'Seguidores', subtitle: '', value: 'nuevos', badge: 'Día', theme: 'dark' } },
    { id: 'mx-swipe-toast', icon: '🔔', label: 'Notificaciones que llegan', desc: 'Avisos que suben con rebote y se apilan, con mecha que se consume. Título y subtítulo con | para varios, etiqueta = íconos con |, valor = botón', render: renderToast, defaultY: 0.3, defaultDur: 4, defaults: { title: 'Nuevo mensaje|Turno reservado|Nueva reseña', subtitle: 'Te escribieron por WhatsApp|Se agendó para mañana|Te dejaron 5 estrellas', badge: '💬|📅|⭐', value: 'Ver', theme: 'dark' } },
    { id: 'mx-pulse-heart', icon: '❤️', label: 'Botón de me gusta', desc: 'Se toca solo: late, se pinta, el contador sube 1 y salen corazones. Valor = número inicial, etiqueta = corazón | estrella | pulgar, título = texto abajo', render: renderHeart, defaultY: 0.62, defaultDur: 3.2, defaults: { title: '', value: '1.248', badge: 'corazón', theme: 'dark' } },
    { id: 'mx-spring-check', icon: '☑️', label: 'Tareas que se tachan', desc: 'Cada ítem se tilda con resorte y se tacha (ítems en el subtítulo con |)', render: renderSpringCheck, defaultY: 0.42, defaultDur: 4, defaults: { title: 'Hoy toca', subtitle: 'Grabar el reel | Editar en la Fábrica | Publicar y medir', theme: 'dark' } },
    { id: 'mx-context-meter', icon: '🧭', label: 'Medidor de reparto', desc: 'Dial que se abre en una lista con barras y resalta cada parte. Subtítulo «Parte: número» con |, valor = total, etiqueta = unidad', render: renderMeter, defaultY: 0.42, defaultDur: 4.6, defaults: { title: 'Tu semana', subtitle: 'Contenido: 12 | Clientes: 9 | Reuniones: 6 | Admin: 4', value: '40', badge: 'h', theme: 'dark' } }
  ];
  WIDGETS.forEach(w => FX.registerWidget({ ...w, category: 'Motion Studio', motionScene: true, defaultX: 0.5, defaultScale: 1 }));
})();
