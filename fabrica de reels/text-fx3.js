/* text-fx3.js — 55 efectos de entrada de texto para reels e historias (pack «25 efectos para Reels» +
 * «Viral Motion Pack 02 · Attention Grabbers»), pasados de animaciones CSS a canvas.
 * Igual que text-fx.js: todo depende del segundo del efecto (lp), así la vista previa y el MP4 coinciden.
 *
 * Campos: título → texto (| corta línea; en «Antes / Después» separa las dos palabras)
 *         valor → color #hex del texto (por defecto blanco) · etiqueta → segundos de la entrada (p. ej. 0.9)
 *         El color de acento es el del tema del reel.
 */
(() => {
  'use strict';
  const FX = window.DynamicFX;
  const K = window.FabricaTextKit;
  if (!FX?.registerWidget || !FX.helpers || !K) return;
  const { clamp, easeOutCubic, easeOutBack, TEXT_FONT, roundRectPath } = FX.helpers;
  const { layout, hexOk, noShadow } = K;
  const PX = 1.08;                 // px del editor CSS (≈500 de ancho) → unidades del reel (540)
  const CQ = 5.4;                  // 1cqw del escenario 9:16 → unidades del reel
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => easeOutCubic(clamp(t, 0, 1));
  const rr = (ctx, x, y, w, h, r) => { if (roundRectPath) roundRectPath(ctx, x, y, w, h, r); else { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); } };

  /* ── Animaciones (keyframes de los dos packs) → estado del bloque para el progreso p (0…1) ── */
  const A = {
    up: p => ({ a: ease(p), ty: 80 * PX * (1 - ease(p)) }),
    down: p => ({ a: ease(p), ty: -80 * PX * (1 - ease(p)) }),
    left: p => ({ a: ease(p), tx: -120 * PX * (1 - ease(p)) }),
    right: p => ({ a: ease(p), tx: 120 * PX * (1 - ease(p)) }),
    zoom: p => ({ a: ease(p), s: lerp(0.5, 1, ease(p)) }),
    zoomIn: p => ({ a: ease(p), s: lerp(1.7, 1, ease(p)) }),
    pop: p => p < 0.75 ? { a: clamp(p / 0.4, 0, 1), s: lerp(0.4, 1.1, ease(p / 0.75)) } : { a: 1, s: lerp(1.1, 1, ease((p - 0.75) / 0.25)) },
    popSoft: p => ({ a: ease(p), s: lerp(0.5, 1, ease(p)) }),
    blur: p => ({ a: ease(p), blur: 20 * (1 - ease(p)), s: lerp(1.2, 1, ease(p)) }),
    blurHard: p => ({ a: ease(p), blur: 25 * (1 - ease(p)), s: lerp(1.3, 1, ease(p)) }),
    flip: p => ({ a: ease(p), sy: Math.max(0.02, Math.sin(ease(p) * Math.PI / 2)) }),
    rotate: p => ({ a: ease(p), rot: -12 * (1 - ease(p)), s: lerp(0.7, 1, ease(p)) }),
    reveal: p => ({ clipR: 1 - ease(p) }),
    bounce: p => p < 0.65 ? { a: clamp(p / 0.65, 0, 1), ty: lerp(-120, 12, ease(p / 0.65)) * PX }
      : p < 0.85 ? { ty: lerp(12, -8, (p - 0.65) / 0.2) * PX } : { ty: lerp(-8, 0, (p - 0.85) / 0.15) * PX },
    flash: p => ({ a: p < 0.2 ? p / 0.2 : p < 0.35 ? lerp(1, 0.2, (p - 0.2) / 0.15) : p < 0.6 ? lerp(0.2, 1, (p - 0.35) / 0.25) : 1 }),
    flashCut: p => ({ a: p < 0.2 ? 0 : p < 0.4 ? 1 : p < 0.6 ? 0 : 1 }),
    stretch: p => ({ a: ease(p), sx: lerp(0.1, 1, ease(p)) }),
    stretchWide: p => ({ a: ease(p), sx: lerp(0.05, 1, ease(p)) }),
    wipe: p => ({ clipT: 1 - ease(p) }),
    curtain: p => ({ clipB: 1 - ease(p) }),
    focus: p => ({ a: ease(p), blur: 15 * (1 - ease(p)), ls: 0.25 * (1 - ease(p)) }),
    skew: p => ({ a: ease(p), skew: -25 * (1 - ease(p)), tx: -80 * PX * (1 - ease(p)) }),
    slidepop: p => p < 0.8 ? { a: clamp(p / 0.5, 0, 1), tx: lerp(100, -8, ease(p / 0.8)) * PX, s: lerp(0.8, 1.05, ease(p / 0.8)) } : { tx: lerp(-8, 0, (p - 0.8) / 0.2) * PX, s: lerp(1.05, 1, (p - 0.8) / 0.2) },
    elastic: p => p < 0.6 ? { a: clamp(p / 0.6, 0, 1), sx: lerp(0.3, 1.2, ease(p / 0.6)), sy: lerp(0.3, 0.8, ease(p / 0.6)) } : { sx: lerp(1.2, 1, ease((p - 0.6) / 0.4)), sy: lerp(0.8, 1, ease((p - 0.6) / 0.4)) },
    elasticPop: p => p < 0.7 ? { a: clamp(p / 0.7, 0, 1), s: lerp(0.3, 1.15, ease(p / 0.7)) } : { s: lerp(1.15, 1, ease((p - 0.7) / 0.3)) },
    fade: p => ({ a: ease(p) }),
    diagonal: p => ({ a: ease(p), tx: -70 * PX * (1 - ease(p)), ty: 70 * PX * (1 - ease(p)) }),
    drop: p => ({ a: ease(p), ty: -150 * PX * (1 - ease(p)), s: lerp(1.3, 1, ease(p)) }),
    dropTilt: p => ({ a: ease(p), ty: -120 * PX * (1 - ease(p)), rot: -15 * (1 - ease(p)) }),
    compress: p => ({ a: ease(p), sy: lerp(0.1, 1, ease(p)) }),
    spin: p => ({ a: ease(p), rot: -180 * (1 - ease(p)), s: Math.max(0.01, ease(p)) }),
    spinSoft: p => ({ a: ease(p), rot: -100 * (1 - ease(p)), s: lerp(0.2, 1, ease(p)) }),
    pulse: p => p < 0.5 ? { a: p / 0.5, s: lerp(0.5, 1.12, ease(p / 0.5)) } : { s: lerp(1.12, 1, ease((p - 0.5) / 0.5)) },
    slide: p => ({ a: ease(p), txW: -(1 - ease(p)) }),
    echo: p => ({ a: ease(p), tx: -30 * PX * (1 - ease(p)), ty: -30 * PX * (1 - ease(p)), echo: lerp(8, 1, ease(p)) }),
    count: p => ({ a: ease(p), ty: 40 * PX * (1 - ease(p)) }),
    magnetic: p => ({ a: ease(p), tx: 50 * PX * (1 - ease(p)), s: lerp(0.8, 1, ease(p)) }),
    arrow: p => ({ a: ease(p), tx: -80 * PX * (1 - ease(p)) }),
    border: p => ({ a: ease(p), clipMid: 1 - ease(p) }),
    swipe: p => ({ a: ease(p), ty: 70 * PX * (1 - ease(p)) }),
    none: () => ({})
  };

  /* ── Dibujo de cada estilo (centrado en 0,0); devuelve el tamaño ── */
  const up = s => String(s || '').toUpperCase();
  /* Texto legible sobre un relleno: oscuro sobre claro, blanco sobre oscuro (antes iba siempre oscuro) */
  function on(fill) {
    const h = String(fill || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(h)) return '#151515';
    const n = parseInt(h, 16), lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
    return lum > 0.55 ? '#151515' : '#ffffff';
  }
  const fontOf = (lay, italic) => (italic ? `italic ${lay.font}` : lay.font);
  function lines(ctx, lay, color, { italic = false, stroke = false, ls = 0, shadow = true } = {}) {
    ctx.save();
    ctx.font = fontOf(lay, italic); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(ls * lay.size).toFixed(1)}px`;
    if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3; }
    if (stroke) { ctx.lineWidth = 2.2; ctx.strokeStyle = color; lay.lines.forEach(l => ctx.strokeText(l.text, 0, l.y)); }
    else { ctx.fillStyle = color; lay.lines.forEach(l => ctx.fillText(l.text, 0, l.y)); }
    ctx.restore();
  }
  /* Fuente por estilo (fuentes del editor) cuando el efecto no trae una elegida a mano */
  const STYLE_FONT = {
    impact: 'archivo-expanded-black', big: 'archivo-expanded-black-italic', italic: 'rubik-black-italic', outline: 'archivo-expanded-black',
    glow: 'russo-one', button: 'russo-one', box: 'barlow-extrabold-italic', mask: 'archivo-expanded-black', tag: 'russo-one',
    caption: 'barlow-extrabold-italic', bar: 'barlow-extrabold-italic', label: 'russo-one', labelSolid: 'russo-one', notification: 'russo-one',
    sticker: 'fugaz-one', cropped: 'archivo-expanded-black', echo: 'rubik-black-italic', censored: 'archivo-expanded-black',
    highlight: 'changa-one-italic', words: 'barlow-extrabold-italic', mix: 'rubik-black-italic', underline: 'racing-sans-one',
    circle: 'changa-one-italic', border: 'russo-one', arrow: 'racing-sans-one', round: 'russo-one', star: 'fugaz-one',
    line: 'barlow-extrabold-italic', counter: 'archivo-expanded-black', loading: 'russo-one', split: 'russo-one'
  };
  let curStyle = 'impact';
  const fontFor = fx => fx.font || (window.ReelPresets?.fontById?.[STYLE_FONT[curStyle]] ? STYLE_FONT[curStyle] : '');
  const lay = (text, fx, sizeCq, maxW = 470) => layout(up(text) || 'TEXTO', { size: sizeCq * CQ, maxW, font: fontFor(fx), weight: 900 });
  function pillBox(ctx, L, padX, padY, fill, radius, stroke) {
    const w = L.w + padX * 2, h = L.h + padY * 2;
    ctx.save(); noShadow(ctx);
    if (fill) { ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 5; ctx.fillStyle = fill; rr(ctx, -w / 2, -h / 2, w, h, radius); ctx.fill(); }
    if (stroke) { ctx.shadowColor = 'transparent'; ctx.lineWidth = 2; ctx.strokeStyle = stroke; rr(ctx, -w / 2, -h / 2, w, h, radius); ctx.stroke(); }
    ctx.restore();
    return { w, h };
  }

  const STYLES = {
    impact: (ctx, fx, c, st) => { const L = lay(fx.title, fx, 13); lines(ctx, L, c.ink, { ls: st.ls }); return { w: L.w, h: L.h }; },
    big: (ctx, fx, c, st) => { const L = lay(fx.title, fx, 14); lines(ctx, L, c.ink, { ls: st.ls }); return { w: L.w, h: L.h }; },
    italic: (ctx, fx, c) => { const L = lay(fx.title, fx, 14); lines(ctx, L, c.ink, { italic: true }); return { w: L.w, h: L.h }; },
    outline: (ctx, fx, c) => { const L = lay(fx.title, fx, 13); lines(ctx, L, c.ink, { stroke: true }); return { w: L.w, h: L.h }; },
    glow: (ctx, fx, c) => {
      const L = lay(fx.title, fx, 13);
      ctx.save(); ctx.shadowColor = c.accent; ctx.shadowBlur = 24; ctx.font = L.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = c.ink;
      L.lines.forEach(l => ctx.fillText(l.text, 0, l.y)); ctx.restore();
      return { w: L.w, h: L.h };
    },
    button: (ctx, fx, c) => { const L = lay(fx.title, fx, 6); const b = pillBox(ctx, L, 6 * CQ, 4 * CQ, c.accent, 999); lines(ctx, L, on(c.accent), { shadow: false }); return b; },
    box: (ctx, fx, c) => { const L = lay(fx.title, fx, 7); const b = pillBox(ctx, L, 4 * CQ, 4 * CQ, c.ink, 2 * CQ); lines(ctx, L, on(c.ink), { shadow: false }); return b; },
    mask: (ctx, fx, c) => { const L = lay(fx.title, fx, 10); const b = pillBox(ctx, L, 4 * CQ, 4 * CQ, c.ink, 0); lines(ctx, L, on(c.ink), { shadow: false }); return b; },
    tag: (ctx, fx, c) => { const L = lay(fx.title, fx, 5); const b = pillBox(ctx, L, 4 * CQ, 2 * CQ, c.accent, 0); lines(ctx, L, on(c.accent), { shadow: false, ls: 0.05 }); return b; },
    caption: (ctx, fx, c) => { const L = lay(fx.title, fx, 7); lines(ctx, L, c.ink); return { w: L.w, h: L.h }; },
    bar: (ctx, fx, c) => {
      const L = lay(fx.title, fx, 7), w = L.w + 6 * CQ, h = L.h + 6 * CQ;
      ctx.save(); noShadow(ctx); ctx.fillStyle = '#111111'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.fillStyle = c.accent; ctx.fillRect(-w / 2, -h / 2, 1.5 * CQ, h); ctx.restore();
      lines(ctx, L, c.ink, { shadow: false }); return { w, h };
    },
    label: (ctx, fx, c) => { const L = lay(fx.title, fx, 4); const b = pillBox(ctx, L, 4 * CQ, 2 * CQ, null, 999, c.ink); lines(ctx, L, c.ink, { ls: 0.12 }); return b; },
    labelSolid: (ctx, fx, c) => { const L = lay(fx.title, fx, 5); const b = pillBox(ctx, L, 4 * CQ, 3 * CQ, c.ink, 3 * CQ); lines(ctx, L, on(c.ink), { shadow: false }); return b; },
    notification: (ctx, fx, c) => STYLES.labelSolid(ctx, fx, c),
    sticker: (ctx, fx, c) => {
      ctx.save(); ctx.rotate(-5 * Math.PI / 180);
      const L = lay(fx.title, fx, 5), w = L.w + 8 * CQ, h = L.h + 6 * CQ;
      ctx.fillStyle = 'rgba(0,0,0,0.27)'; ctx.fillRect(-w / 2 + 3, -h / 2 + 5, w, h);
      ctx.fillStyle = c.accent; ctx.fillRect(-w / 2, -h / 2, w, h);
      lines(ctx, L, on(c.accent), { shadow: false }); ctx.restore(); return { w, h };
    },
    cropped: (ctx, fx, c) => { const L = layout(up(String(fx.title || '').replace(/\|/g, ' ')), { size: 22 * CQ, maxW: 900, font: fontFor(fx), weight: 900 }); lines(ctx, L, c.ink); return { w: 540, h: L.h }; },
    echo: (ctx, fx, c, st) => {
      const L = lay(fx.title, fx, 14), k = st.echo || 1;
      ctx.save(); ctx.translate(6 * k, 6 * k); lines(ctx, L, '#777777', { shadow: false }); ctx.restore();
      ctx.save(); ctx.translate(3 * k, 3 * k); lines(ctx, L, c.accent, { shadow: false }); ctx.restore();
      lines(ctx, L, c.ink, { shadow: false }); return { w: L.w + 12, h: L.h + 12 };
    },
    censored: (ctx, fx, c, st) => {
      const L = lay(fx.title, fx, 9); lines(ctx, L, c.ink);
      const cover = st.p < 0.7 ? 1 : 1 - ease((st.p - 0.7) / 0.3); // el bloque se corre al final de la entrada
      if (cover > 0.001) { ctx.save(); noShadow(ctx); ctx.fillStyle = c.accent; const w = L.w + 16; ctx.fillRect(-w / 2 + w * (1 - cover), -L.h / 2 - 6, w * cover, L.h + 12); ctx.restore(); }
      return { w: L.w + 16, h: L.h + 12 };
    },
    highlight: (ctx, fx, c) => { const L = lay(fx.title, fx, 9); const b = pillBox(ctx, L, 3 * CQ, 2 * CQ, c.accent, 0); lines(ctx, L, on(c.accent), { shadow: false }); return b; },
    words: (ctx, fx, c, st) => wordByWord(ctx, fx, c, st, false),
    mix: (ctx, fx, c, st) => wordByWord(ctx, fx, c, st, true),
    underline: (ctx, fx, c, st) => {
      const L = lay(fx.title, fx, 13); lines(ctx, L, c.ink);
      const w = L.w * ease(st.p), y = L.h / 2 + 2 * CQ;
      ctx.save(); noShadow(ctx); ctx.fillStyle = c.accent; ctx.fillRect(-L.w / 2, y, w, 1.2 * CQ); ctx.restore();
      return { w: L.w, h: L.h + 6 * CQ };
    },
    circle: (ctx, fx, c, st) => {
      const L = lay(fx.title, fx, 9); lines(ctx, L, c.ink);
      const rx = L.w / 2 + 5 * CQ, ry = L.h / 2 + 5 * CQ;
      ctx.save(); noShadow(ctx); ctx.strokeStyle = c.accent; ctx.lineWidth = 2.5; ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, -0.06, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ease(st.p)); ctx.stroke(); ctx.restore();
      return { w: rx * 2, h: ry * 2 };
    },
    border: (ctx, fx, c) => { const L = lay(fx.title, fx, 6); const b = pillBox(ctx, L, 6 * CQ, 4 * CQ, null, 999, c.ink); lines(ctx, L, c.ink); return b; },
    arrow: (ctx, fx, c, st) => {
      const L = lay(`${String(fx.title || '').replace(/\s*→\s*$/, '')} →`, fx, 8);
      if (st.drawArrow) { // flecha dibujada a mano: el texto aparece y la flecha se traza
        lines(ctx, lay(fx.title, fx, 8), c.ink);
        const L2 = lay(fx.title, fx, 8), x0 = -L2.w / 2, y0 = L2.h / 2 + 4 * CQ, len = L2.w * ease(st.p);
        ctx.save(); noShadow(ctx); ctx.strokeStyle = c.accent; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath();
        for (let x = 0; x <= len; x += 6) ctx.lineTo(x0 + x, y0 + Math.sin(x / 18) * 4);
        ctx.stroke();
        if (st.p > 0.85) { const ex = x0 + len; ctx.beginPath(); ctx.moveTo(ex - 18, y0 - 12); ctx.lineTo(ex, y0); ctx.lineTo(ex - 18, y0 + 12); ctx.stroke(); }
        ctx.restore(); return { w: L2.w, h: L2.h + 10 * CQ };
      }
      lines(ctx, L, c.ink); return { w: L.w, h: L.h };
    },
    round: (ctx, fx, c) => {
      const r = 17 * CQ, L = layout(up(fx.title) || 'TEXTO', { size: 5 * CQ, maxW: r * 1.5, font: fontFor(fx), weight: 900 });
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 16; ctx.fillStyle = c.accent; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      lines(ctx, L, on(c.accent), { shadow: false }); return { w: r * 2, h: r * 2 };
    },
    star: (ctx, fx, c) => { const L = lay(`✳ ${fx.title || ''}`, fx, 10); lines(ctx, L, c.accent); return { w: L.w, h: L.h }; },
    line: (ctx, fx, c) => {
      const L = lay(fx.title, fx, 8);
      ctx.save(); noShadow(ctx); ctx.fillStyle = c.accent; ctx.fillRect(-L.w / 2 - 4 * CQ, -L.h / 2, 2, L.h); ctx.restore();
      lines(ctx, L, c.ink); return { w: L.w + 8 * CQ, h: L.h };
    },
    counter: (ctx, fx, c, st) => {
      const raw = String(fx.title || ''), m = raw.match(/-?\d[\d.,]*/);
      const target = m ? Number(m[0].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.')) || 0 : 100;
      const n = Math.round(target * clamp(st.p, 0, 1));
      const txt = m ? raw.replace(m[0], n.toLocaleString('es-AR')) : String(n);
      const L = lay(txt, fx, 14); lines(ctx, L, c.ink); return { w: L.w, h: L.h };
    },
    loading: (ctx, fx, c, st) => {
      const L = lay(fx.title, fx, 6), w = 0.75 * 540, y = L.h / 2 + 2 * CQ;
      lines(ctx, L, c.ink);
      ctx.save(); noShadow(ctx); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-w / 2, y, w, 2 * CQ);
      ctx.fillStyle = c.accent; ctx.fillRect(-w / 2, y, w * clamp(st.p, 0, 1), 2 * CQ); ctx.restore();
      return { w, h: L.h + 6 * CQ };
    },
    split: (ctx, fx, c) => {
      const parts = String(fx.title || '').split('|').map(s => s.trim()).filter(Boolean);
      const [a, b] = parts.length >= 2 ? parts : ['ANTES', 'DESPUÉS'];
      const La = lay(a, fx, 7, 230), Lb = lay(b, fx, 7, 230), pad = 3 * CQ, gap = CQ;
      const wa = La.w + pad * 2, wb = Lb.w + pad * 2, h = Math.max(La.h, Lb.h) + pad * 2, x0 = -(wa + gap + wb) / 2;
      ctx.save(); noShadow(ctx);
      ctx.fillStyle = c.ink; ctx.fillRect(x0, -h / 2, wa, h); ctx.fillStyle = c.accent; ctx.fillRect(x0 + wa + gap, -h / 2, wb, h);
      ctx.translate(x0 + wa / 2, 0); lines(ctx, La, on(c.ink), { shadow: false });
      ctx.translate(wa / 2 + gap + wb / 2, 0); lines(ctx, Lb, on(c.accent), { shadow: false });
      ctx.restore(); return { w: wa + gap + wb, h };
    }
  };

  /* Palabra por palabra (y «tipografía mixta»: una palabra cursiva blanca, otra normal en acento) */
  function wordByWord(ctx, fx, c, st, mixed) {
    const L = lay(fx.title, fx, mixed ? 12 : 10);
    const ws = L.lines.flatMap((l, li) => l.text.split(' ').map(w => ({ w, li })));
    const n = Math.max(1, ws.length);
    ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
    let k = 0;
    L.lines.forEach((l, li) => {
      const words = l.text.split(' ');
      const fonts = words.map((_, wi) => (mixed ? ((k + wi) % 2 ? L.font.replace(/^\d+/, '400') : `italic ${L.font}`) : L.font));
      const widths = words.map((w, wi) => { ctx.font = fonts[wi]; return ctx.measureText(w).width; });
      ctx.font = L.font; const sp = ctx.measureText(' ').width * 1.4;
      let x = -(widths.reduce((a, b) => a + b, 0) + sp * (words.length - 1)) / 2;
      words.forEach((w, wi) => {
        const i = k + wi, q = mixed ? 1 : clamp((st.p * n - i) / 1, 0, 1); // en «mixta» entra todo junto
        if (q > 0) {
          ctx.save(); ctx.globalAlpha *= ease(q); ctx.font = fonts[wi];
          ctx.fillStyle = mixed && (i % 2) ? c.accent : c.ink;
          ctx.fillText(w, x, l.y + 20 * PX * (1 - ease(q))); ctx.restore();
        }
        x += widths[wi] + sp;
      });
      k += words.length;
    });
    ctx.restore();
    return { w: L.w, h: L.h };
  }

  /* ── Salidas (pack Fábrica Motion 03): cada entrada tiene la suya a juego ── */
  const EXIT_LEN = 0.45;
  const easeInCubic = t => t * t * t;
  const noiseF = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const EXITS = {
    arriba: q => ({ a: 1 - q, ty: -225 * q }),
    zoom: q => ({ a: 1 - q, s: 1 + 0.7 * q }),
    borroso: q => ({ a: 1 - q, blur: 18 * q }),
    barrido: q => ({ a: 1 - q * 0.6, tx: 650 * q }),
    pedazos: q => ({ a: 1 - Math.max(0, q - 0.6) / 0.4, shatter: q }),
    fundido: q => ({ a: 1 - q })
  };
  function exitFor(anim) {
    if (/^(up|down|swipe|count|bounce|drop|dropTilt)$/.test(anim)) return 'arriba';
    if (/^(zoom|zoomIn|pop|popSoft|elastic|elasticPop|pulse|spin|spinSoft|stretch|stretchWide|compress)$/.test(anim)) return 'zoom';
    if (/^(blur|blurHard|focus|fade|flip)$/.test(anim)) return 'borroso';
    if (/^(left|right|slide|skew|diagonal|magnetic|arrow|slidepop|mixIn)$/.test(anim)) return 'barrido';
    if (/^(flash|flashCut)$/.test(anim)) return 'pedazos';
    return 'fundido';
  }

  /* ── Motor común: entrada + transformaciones + recorte ── */
  function renderEntry(spec) {
    return (ctx, fx, lp, dur, pal) => {
      // Etiqueta: un número = segundos de la entrada; una palabra = la salida (arriba, zoom, borroso, barrido, pedazos, fundido)
      const badge = String(fx.badge || '').trim().toLowerCase();
      const entry = clamp(Number(badge) > 0 ? Number(badge) : spec.entry || 0.7, 0.1, 6);
      const exitKind = EXITS[badge] ? badge : (spec.exit || exitFor(spec.anim));
      const p = clamp(lp / entry, 0, 1);
      const st = { p, ls: 0, drawArrow: spec.drawArrow, ...(A[spec.anim] || A.fade)(p) };
      const c = { ink: hexOk(fx.value) ? String(fx.value).trim() : '#ffffff', accent: pal.accent || '#e4d2b0' };
      // dynamic-fx.js ya hace un «pop», un fundido de entrada y una salida genérica: se anulan para que mande el efecto
      const inP = clamp(lp / 0.36, 0, 1), outP = clamp((dur - lp) / 0.26, 0, 1);
      const outer = inP < 1 ? 0.82 + 0.18 * easeOutBack(inP) : (outP < 1 ? 0.94 + 0.06 * outP : 1);
      const exitLen = Math.min(EXIT_LEN, dur * 0.3);
      const q = clamp((lp - (dur - exitLen)) / exitLen, 0, 1);
      const ex = q > 0 ? EXITS[exitKind](easeInCubic(q)) : {};
      ctx.save();
      if (outer !== 1) ctx.scale(1 / outer, 1 / outer);
      ctx.globalAlpha = clamp(st.a ?? 1, 0, 1) * clamp(ex.a ?? 1, 0, 1);
      if (ctx.globalAlpha <= 0.002) { ctx.restore(); return { w: 300, h: 120 }; }
      const probe = spec.size || { w: 400, h: 140 };
      ctx.translate((st.tx || 0) + (st.txW || 0) * 540 + (ex.tx || 0), (st.ty || 0) + (ex.ty || 0));
      if (st.rot) ctx.rotate(st.rot * Math.PI / 180);
      if (st.skew) ctx.transform(1, 0, Math.tan(st.skew * Math.PI / 180), 1, 0, 0);
      const sx = (st.s ?? 1) * (st.sx ?? 1) * (ex.s ?? 1), sy = (st.s ?? 1) * (st.sy ?? 1) * (ex.s ?? 1);
      if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
      const blur = (st.blur || 0) + (ex.blur || 0);
      if (blur > 0.2 && 'filter' in ctx) ctx.filter = `blur(${blur.toFixed(1)}px)`;
      const W2 = 300, H2 = 200; // recorte en fracciones de un rectángulo amplio alrededor del bloque
      if (st.clipR > 0 || st.clipT > 0 || st.clipB > 0 || st.clipMid > 0) {
        ctx.beginPath();
        if (st.clipMid > 0) { const hw = W2 * (1 - st.clipMid); ctx.rect(-hw, -H2, hw * 2, H2 * 2); }
        else ctx.rect(-W2, -H2 + (st.clipT || 0) * 2 * H2, 2 * W2 * (1 - (st.clipR || 0)), 2 * H2 * (1 - (st.clipT || 0) - (st.clipB || 0)));
        ctx.clip();
      }
      let style = spec.style;
      const title = String(fx.title || '');
      if (style === 'counter' && !/\d/.test(title)) style = 'big';                       // sin cifra no hay qué contar
      if (style === 'split' && !/\||\bvs\.?\b/i.test(title)) style = 'highlight';        // necesita «A | B» o «A vs B»
      curStyle = style;
      const fxN = style === 'split' && !title.includes('|') ? { ...fx, title: title.replace(/\s*\bvs\.?\s*/i, ' | ') } : fx;
      const drawIt = () => (STYLES[style] || STYLES.impact)(ctx, fxN, c, st) || probe;
      let dim;
      if (ex.shatter > 0) {
        // Rotura en pedazos: 20 fragmentos (5×4) del bloque que salen volando y girando
        const fw = 120, fh = 70;
        for (let i = 0; i < 20; i++) {
          const col = i % 5, row = Math.floor(i / 5);
          ctx.save();
          ctx.translate((noiseF(i) - 0.5) * 560 * ex.shatter, (noiseF(i + 40) - 0.5) * 520 * ex.shatter + 160 * ex.shatter * ex.shatter);
          ctx.rotate((noiseF(i + 80) - 0.5) * 2 * ex.shatter);
          ctx.beginPath(); ctx.rect(-300 + col * fw, -140 + row * fh, fw + 0.5, fh + 0.5); ctx.clip();
          dim = drawIt();
          ctx.restore();
        }
      } else dim = drawIt();
      ctx.restore();
      return { w: dim.w + 20, h: dim.h + 20 };
    };
  }

  /* ── Catálogo: [id, nombre, estilo, animación, extras] ── */
  const PACK1 = [
    ['impacto-vertical', 'Impacto vertical', 'impact', 'up', { auto: true }], ['entrada-superior', 'Entrada superior', 'impact', 'down'],
    ['desliza-izquierda', 'Deslizamiento izquierda', 'impact', 'left'], ['desliza-derecha', 'Deslizamiento derecha', 'impact', 'right'],
    ['zoom-cine', 'Zoom cinematográfico', 'impact', 'zoom', { auto: true }], ['rebote', 'Rebote', 'impact', 'bounce', { exit: 'pedazos' }],
    ['cursiva-editorial', 'Cursiva editorial', 'italic', 'skew'], ['desenfoque-moderno', 'Desenfoque moderno', 'italic', 'blur'],
    ['contorno-revelado', 'Contorno revelado', 'outline', 'reveal'], ['texto-3d', 'Texto 3D simulado', 'impact', 'flip'],
    ['aparicion-giratoria', 'Aparición giratoria', 'impact', 'rotate'], ['palabra-protagonista', 'Palabra protagonista', 'impact', 'focus', { auto: true }],
    ['destello', 'Destello', 'glow', 'flash'], ['estiramiento', 'Estiramiento', 'impact', 'stretch'], ['cortina-vertical', 'Cortina vertical', 'impact', 'wipe'],
    ['boton-rebote', 'Botón rebote', 'button', 'pop'], ['boton-elastico', 'Botón elástico', 'button', 'elastic'],
    ['boton-deslizante', 'Botón deslizante', 'button', 'slidepop'], ['boton-pulsante', 'Botón pulsante de entrada', 'button', 'pulse'],
    ['caja-editorial', 'Caja editorial', 'box', 'up'], ['etiqueta-minimal', 'Etiqueta minimal', 'label', 'fade'], ['sticker', 'Sticker', 'tag', 'rotate'],
    ['subtitulo', 'Subtítulo', 'caption', 'fade'], ['barra-informativa', 'Barra informativa', 'bar', 'left'], ['diagonal-dinamica', 'Diagonal dinámica', 'impact', 'diagonal']
  ];
  const PACK2 = [
    ['gran-impacto', 'Gran impacto (Big Impact)', 'big', 'zoomIn', { auto: true, exit: 'pedazos' }], ['texto-recortado', 'Texto recortado (Cropped)', 'cropped', 'slide'],
    ['eco', 'Texto con eco (Echo)', 'echo', 'echo'], ['blur-nitido', 'De borroso a nítido', 'big', 'blurHard', { auto: true }],
    ['estirar-ancho', 'Estirar (Stretch)', 'big', 'stretchWide'], ['corte-flash', 'Corte flash', 'big', 'flashCut'],
    ['mascara', 'Revelado en caja (Reveal Mask)', 'mask', 'reveal'], ['censurado', 'Censurado que se revela', 'censored', 'none', { entry: 1 }],
    ['pregunta-pop', 'Pregunta pop', 'big', 'elasticPop'], ['cuenta-regresiva', 'Cuenta (Countdown)', 'counter', 'count', { entry: 1.2, title: '10' }],
    ['barra-carga', 'Barra de carga', 'loading', 'fade', { entry: 1.6, title: 'CARGANDO RESULTADOS' }],
    ['antes-despues', 'Antes / Después', 'split', 'stretch', { title: 'ANTES | DESPUÉS' }],
    ['palabra-clave', 'Palabra clave resaltada', 'highlight', 'popSoft'], ['palabra-por-palabra', 'Palabra por palabra', 'words', 'none', { entry: 1.4 }],
    ['caja-resaltada', 'Caja resaltada (deslizante)', 'highlight', 'slide'], ['tipografia-mixta', 'Tipografía mixta', 'mix', 'mixIn'],
    ['subrayado', 'Subrayado que se dibuja', 'underline', 'fade', { entry: 0.9 }], ['circulo', 'Círculo de énfasis', 'circle', 'fade', { entry: 0.9 }],
    ['boton-magnetico', 'Botón magnético', 'button', 'magnetic'], ['flecha', 'Flecha que entra', 'arrow', 'arrow'],
    ['borde-dibujado', 'Borde que se abre', 'border', 'border'], ['notificacion-pop', 'Notificación pop', 'notification', 'elasticPop'],
    ['indicador-deslizar', 'Indicador «deslizá»', 'arrow', 'swipe', { title: 'DESLIZÁ' }], ['cta-circular', 'CTA circular', 'round', 'spinSoft', { title: 'SEGUIME' }],
    ['flecha-a-mano', 'Flecha dibujada a mano', 'arrow', 'fade', { drawArrow: true, entry: 1 }], ['estallido', 'Estallido (Starburst)', 'star', 'spinSoft'],
    ['etiqueta-flotante', 'Etiqueta flotante', 'labelSolid', 'swipe'], ['linea-lateral', 'Línea lateral', 'line', 'reveal'],
    ['contador', 'Contador de números', 'counter', 'count', { entry: 1.4, title: '+1500 CLIENTES' }], ['sticker-papel', 'Sticker de papel', 'sticker', 'dropTilt']
  ];
  A.mixIn = p => ({ a: ease(p), skew: -12 * (1 - ease(p)), ty: 50 * PX * (1 - ease(p)) });

  const ALL = [
    ...PACK1.map(([id, label, style, anim, x = {}]) => ({ id: `fx-entrada-${id}`, label, style, anim, pack: '25 efectos', ...x })),
    ...PACK2.map(([id, label, style, anim, x = {}]) => ({ id: `fx-viral-${id}`, label, style, anim, pack: 'Viral Motion 02', ...x }))
  ];
  ALL.forEach(e => FX.registerWidget({
    id: e.id, icon: e.pack === '25 efectos' ? '✨' : '⚡', label: e.label,
    desc: `Texto «${e.label}» (${e.pack}). Valor: color del texto · Etiqueta: segundos de la entrada o la salida (arriba, zoom, borroso, barrido, pedazos, fundido).`,
    category: e.pack === '25 efectos' ? 'Efectos de entrada' : 'Efectos virales', render: renderEntry(e),
    defaultX: 0.5, defaultY: 0.42, defaultScale: 1, defaultDur: 3, autoHeadline: Boolean(e.auto),
    defaults: { title: e.title || (e.style === 'button' ? 'SEGUIME' : 'CAMBIÁ LAS REGLAS'), subtitle: '', value: '', badge: '', theme: 'dark' }
  }));
  /* ── Cuándo usar cada uno (lo consulta el autopiloto en dynamic-fx.js) ──
   * El título del autopiloto es corto («5 ERRORES», «¿TE PASA?», «MITO VS REALIDAD»): cada regla mira el guion y ese
   * título. Devuelve ids ordenados del más al menos indicado. */
  const RULES = [
    [/\b\d+\s*(errores|pasos|claves|tips|consejos|formas|razones|se[nñ]ales|mitos|h[aá]bitos|%|clientes|ventas|d[ií]as)\b/i, ['fx-viral-contador', 'fx-viral-gran-impacto', 'fx-viral-palabra-clave']],
    [/\b(mito|vs|antes|despu[eé]s|realidad|en cambio)\b/i, ['fx-viral-antes-despues', 'fx-viral-eco', 'fx-entrada-contorno-revelado']],
    [/\?|\b(te pasa|sab[ií]as|por qu[eé]|nadie te dice|secreto|verdad)\b/i, ['fx-viral-censurado', 'fx-viral-pregunta-pop', 'fx-entrada-palabra-protagonista', 'fx-viral-blur-nitido']],
    [/\b(error|errores|ojo|cuidado|basta|stop|alerta|urgente|nunca|dej[aá] de)\b/i, ['fx-viral-corte-flash', 'fx-viral-gran-impacto', 'fx-entrada-rebote', 'fx-viral-circulo']],
    [/\b(paso|pasos|c[oó]mo|tutorial|tom[aá] nota|gu[ií]a|aprend)\w*/i, ['fx-viral-subrayado', 'fx-entrada-caja-editorial', 'fx-viral-linea-lateral', 'fx-viral-barra-carga']],
    [/\b(historia|te cuento|cuando|me pas[oó]|pov)\b/i, ['fx-viral-palabra-por-palabra', 'fx-entrada-cursiva-editorial', 'fx-viral-tipografia-mixta']],
    [/\b(lujo|premium|marca|precio|valor|exclusiv|calidad|[eé]xito)\w*/i, ['fx-entrada-palabra-protagonista', 'fx-entrada-destello', 'fx-viral-blur-nitido', 'fx-entrada-zoom-cine']],
    [/\b(clave|importante|la verdad|atenci[oó]n|prest[aá])\w*/i, ['fx-viral-palabra-clave', 'fx-viral-caja-resaltada', 'fx-viral-mascara', 'fx-entrada-impacto-vertical']]
  ];
  function forContext(text) {
    const t = String(text || '');
    const out = [];
    RULES.forEach(([re, ids]) => { if (re.test(t)) ids.forEach(id => { if (!out.includes(id)) out.push(id); }); });
    return out;
  }
  /* Cierre: solo efectos cuyo texto por defecto dice lo correcto para ese llamado */
  function ctaFor(text) {
    const t = String(text || '').toLowerCase();
    if (/segu|perfil|cuenta|comunidad/.test(t)) return ['fx-viral-cta-circular', 'fx-entrada-boton-rebote', 'fx-viral-boton-magnetico'];
    if (/desliz|swipe|carrusel/.test(t)) return ['fx-viral-indicador-deslizar'];
    return [];
  }

  window.FabricaEntryFx = Object.freeze({ forContext, ctaFor, STYLE_FONT, EXITS: Object.keys(EXITS), exitFor, list: ALL.map(e => ({ id: e.id, label: e.label, style: e.style, anim: e.anim, pack: e.pack })), ANIMS: Object.keys(A), STYLES: Object.keys(STYLES) });
})();
