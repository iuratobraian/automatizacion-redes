/* Layouts «pausa» de la Fábrica de Reels (pack de 20 plantillas).
 *
 * Cada layout dibuja una arquitectura propia (paneles divididos, tarjetas, checklist,
 * KPI, terminal…) alrededor del gancho y la revelación que dibuja reel-renderer.js.
 * El renderer llama:
 *   ReelLayoutsExtra.place(layout, m)  -> { topY, revealY } | null  (reubica los textos)
 *   ReelLayoutsExtra.draw(ctx, t, preset, colors, o, row, index, box, h) -> archInfo
 * `h` trae los helpers del renderer (W, H, setFont, rgba, clamp, easeOutCubic, wrapLines).
 * Si este archivo no carga, el renderer sigue con sus layouts de siempre.
 */
(() => {
  const LAYOUTS = new Set([
    'noir-pill', 'issue-rule', 'swipe-cta', 'capsule-stack', 'impact-poster', 'split-myth',
    'question-mark', 'bento-duo', 'offer-card', 'checklist', 'before-after', 'glass-card',
    'kpi-hud', 'terminal', 'big-number', 'organic-blob', 'alert-banner', 'carousel-progress'
  ]);

  const num = (v, d) => (v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  // Igual que el renderer: sin hookStart propio, el pack arranca ya armado en el primer cuadro
  const hookStartOf = o => { const v = num(o.hookStart, -0.6); return v > 0.08 ? v : -0.6; };
  const revealStartOf = o => num(o.revealStart, Math.max(0.85, Math.max(3, Number(o.duration) || 8) * 0.34));
  const KPI_RE = /([+\-−]?)(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?|\d+(?:[.,]\d+)?)(\s?(?:%|x|k|K|M|mil)?)/;

  // «1.234», «1,234.56», «12,5», «340» → número; el separador que aparece último con 1-2 dígitos detrás es el decimal
  function parseKpi(raw) {
    const str = String(raw || '');
    const last = Math.max(str.lastIndexOf('.'), str.lastIndexOf(','));
    const tail = last >= 0 ? str.slice(last + 1) : '';
    const isDecimal = last >= 0 && tail.length > 0 && tail.length !== 3;
    const intPart = (isDecimal ? str.slice(0, last) : str).replace(/[.,]/g, '');
    const value = Number(isDecimal ? `${intPart}.${tail}` : intPart);
    return { value: Number.isFinite(value) ? value : 0, decimals: isDecimal ? Math.min(2, tail.length) : 0, comma: isDecimal && str[last] === ',' };
  }

  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

  function chip(ctx, h, text, x, y, opt = {}) {
    if (!text) return 0;
    const size = opt.size || 10.5;
    h.setFont(ctx, size, opt.weight || 800, opt.font || 'plus-jakarta');
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${opt.spacing ?? 1.6}px`;
    const label = opt.upper === false ? text : text.toUpperCase();
    const tw = ctx.measureText(label).width;
    const padX = opt.padX ?? 12;
    const bw = tw + padX * 2;
    const bh = opt.h || size * 2.2;
    const bx = opt.align === 'left' ? x : opt.align === 'right' ? x - bw : x - bw / 2;
    if (opt.bg) { ctx.fillStyle = opt.bg; rr(ctx, bx, y - bh / 2, bw, bh, opt.radius ?? bh / 2); ctx.fill(); }
    if (opt.stroke) { ctx.strokeStyle = opt.stroke; ctx.lineWidth = opt.lineWidth || 1.2; rr(ctx, bx, y - bh / 2, bw, bh, opt.radius ?? bh / 2); ctx.stroke(); }
    ctx.fillStyle = opt.ink || '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + bw / 2, y + 0.5);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.textBaseline = 'alphabetic';
    return bw;
  }

  function softShadow(ctx, blur = 28, y = 12, a = 0.16) {
    ctx.shadowColor = `rgba(11,28,48,${a})`;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetY = y;
  }
  function noShadow(ctx) { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }

  /* Panel de lectura: si la plantilla es clara y hay video/foto debajo, el texto va sobre papel */
  function readingPanel(ctx, h, box, preset, colors, enter, pad = 26) {
    if (!box.hasMedia) return;
    const x = 22, w = h.W - 44;
    const y = box.top - pad - 30, hh = box.height + pad * 2 + 54;
    ctx.save();
    ctx.globalAlpha = 0.94 * enter;
    softShadow(ctx, 34, 14, 0.24);
    ctx.fillStyle = preset.panelFill || colors.tint[0];
    rr(ctx, x, y, w, hh, 26);
    ctx.fill();
    ctx.restore();
  }

  function fullWash(ctx, h, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, h.W, h.H);
    ctx.restore();
  }

  function itemsFrom(text) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    let parts = raw.split(/\s*(?:\n|\s\/\s|\/|;|•|·)\s*/).filter(Boolean);
    if (parts.length < 2) parts = raw.split(/\s*(?=\b\d{1,2}[.)]\s)/).filter(Boolean);
    if (parts.length < 2) parts = raw.split(/(?<=[.!?])\s+/).filter(Boolean);
    return parts.map(p => p.replace(/^\d{1,2}[.)]\s*/, '').trim()).filter(Boolean).slice(0, 4);
  }

  /* --- Zonas de texto: plantillas de DOS bloques (gancho arriba, revelación abajo).
   * El renderer achica cada texto hasta que entre en su zona, centra ahí las etapas de la
   * revelación y mantiene el gancho visible mientras pasan (sino la mitad de arriba queda vacía). */
  function zones(layout, H, m = {}) {
    const half = H / 2;
    if (layout === 'split-myth') return { hook: { top: 142, maxH: half - 40 - 142 }, reveal: { top: half + 72, maxH: H - 196 - (half + 72) } };
    if (layout === 'before-after') return { hook: { top: 158, maxH: half - 40 - 158 }, reveal: { top: half + 66, maxH: H - 184 - (half + 66) } };
    if (layout === 'bento-duo') return { hook: { top: 214, maxH: 150 }, reveal: { top: 500, maxH: 170 } };
    if (layout === 'capsule-stack') return { hook: { top: 230, maxH: 230 }, reveal: { top: 500, maxH: 190 } };
    if (layout === 'kpi-hud' && m.kpi) return { hook: { top: H * 0.4 - 60, maxH: 120 }, reveal: { top: H * 0.4 + 84, maxH: 170 } };
    if (layout === 'checklist') return { hook: { top: 168, maxH: 130 }, reveal: { top: 330, maxH: H - 170 - 330 }, own: true };
    return null;
  }

  /* --- Reubicación de textos por layout --- */
  function place(layout, m) {
    const z = zones(layout, m.H, m);
    if (z) {
      const center = (zone, hh) => zone.top + Math.max(0, (zone.maxH - hh) / 2);
      const topY = layout === 'checklist' ? z.hook.top : center(z.hook, m.hookH);
      const revealY = layout === 'checklist' ? topY + m.hookH + 40 : center(z.reveal, m.revealH);
      return { topY, revealY };
    }
    if (layout === 'big-number') {
      const topY = Math.max(m.topY, 340);
      return { topY, revealY: topY + m.hookH + m.sepGap };
    }
    if (layout === 'question-mark') {
      const topY = Math.max(m.topY, 404);
      return { topY, revealY: topY + m.hookH + m.sepGap };
    }
    return null;
  }

  function draw(ctx, t, preset, colors, o, row, index, box, h) {
    const { W, H, clamp, easeOutCubic, rgba } = h;
    // Las tarjetas abrazan el texto que se ve de verdad (incluida una etapa larga de la revelación)
    if (Number.isFinite(box.revealY) && Number.isFinite(box.revealH) && box.revealH > 0) {
      box = { ...box, height: Math.max(box.height, box.revealY + box.revealH - box.top) };
    }
    const layout = preset.layout;
    const accent = colors.accent;
    const enter = easeOutCubic(clamp((t - hookStartOf(o) + 0.08) / 0.5, 0, 1));
    // Si la revelación viene en etapas, la zona de abajo entra con la primera etapa
    const stageStarts = (Array.isArray(o.extraTexts) ? o.extraTexts : [])
      .filter(b => b && b.kind !== 'hook' && String(b.text || '').trim()).map(b => Number(b.start) || 0);
    const revT = stageStarts.length ? Math.min(revealStartOf(o), ...stageStarts) : revealStartOf(o);
    const curRevT = box.stageStart != null ? box.stageStart : revT;
    const revIn = easeOutCubic(clamp((t - revT + 0.3) / 0.55, 0, 1));
    const tag = String(row.badge || preset.tag || '').trim();
    const cta = String(row.cta || preset.ctaLabel || '').trim();
    const handle = String(o.handle || preset.signature || '').trim();
    const numStr = String(index + 1).padStart(2, '0');
    const ink = preset.boxInk || preset.hookInk || colors.fg;
    ctx.save();

    if (layout === 'noir-pill') {
      if (box.hasMedia) fullWash(ctx, h, colors.tint[0], 0.5);
      ctx.globalAlpha = enter;
      const ty = 122;
      h.setFont(ctx, 10, 700, 'plus-jakarta');
      if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';
      const label = (tag || 'AUTOR').toUpperCase();
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = rgba(colors.fg, 0.86);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, W / 2, ty);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.strokeStyle = rgba(colors.fg, 0.4);
      ctx.lineWidth = 1;
      const arm = 54 * enter;
      ctx.beginPath();
      ctx.moveTo(W / 2 - tw / 2 - 14 - arm, ty); ctx.lineTo(W / 2 - tw / 2 - 14, ty);
      ctx.moveTo(W / 2 + tw / 2 + 14, ty); ctx.lineTo(W / 2 + tw / 2 + 14 + arm, ty);
      ctx.stroke();
      h.setFont(ctx, 120, 400, 'playfair', true);
      ctx.fillStyle = rgba(accent, 0.16);
      ctx.fillText('“', W / 2, box.top - 22);
      if (handle || preset.signature) {
        chip(ctx, h, handle || preset.signature, W / 2, H - 196, { bg: preset.pillFill || '#F8F9FF', ink: preset.pillInk || '#0B1C30', size: 11, padX: 18, upper: false, spacing: 0.4 });
      }
      ctx.restore();
      return { badgeHandled: true, watermarkHandled: Boolean(handle) };
    }

    if (layout === 'issue-rule') {
      readingPanel(ctx, h, box, preset, colors, enter);
      ctx.globalAlpha = enter;
      const x0 = 40;
      h.setFont(ctx, 10.5, 800, 'plus-jakarta');
      if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
      ctx.fillStyle = ink;
      ctx.textAlign = 'left';
      ctx.fillText((tag || `EDICIÓN ${numStr}`).toUpperCase(), x0, 112);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      h.setFont(ctx, 46, 700, 'playfair', true);
      ctx.fillStyle = accent;
      ctx.textAlign = 'right';
      ctx.fillText(numStr, W - x0, 120);
      ctx.fillStyle = rgba(ink, 0.85);
      ctx.fillRect(x0, 134, (W - x0 * 2) * enter, 1.4);
      ctx.fillRect(x0, 138, (W - x0 * 2) * enter, 0.6);
      ctx.fillStyle = accent;
      ctx.fillRect(x0, box.sepY - 1, (W - x0 * 2) * revIn, 2);
      h.setFont(ctx, 10, 600, 'plus-jakarta');
      ctx.fillStyle = rgba(ink, 0.7);
      ctx.textAlign = 'left';
      ctx.fillText(handle ? `N° ${numStr} — ${handle}` : `N° ${numStr} — Revista`, x0, H - 186);
      ctx.restore();
      return { badgeHandled: true, watermarkHandled: Boolean(handle) };
    }

    if (layout === 'swipe-cta') {
      readingPanel(ctx, h, box, preset, colors, enter);
      ctx.globalAlpha = enter;
      ctx.fillStyle = accent;
      ctx.fillRect(40, 108, 8, 8);
      h.setFont(ctx, 10.5, 800, 'plus-jakarta');
      if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
      ctx.fillStyle = ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText((tag || 'MARCA').toUpperCase(), 56, 112.5);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.fillStyle = rgba(accent, 0.9);
      ctx.fillRect(28, box.top + 4, 2.5, box.height * enter);
      const label = cta || 'Deslizá →';
      const nudge = Math.sin(t * 3.2) * 4;
      chip(ctx, h, label, W - 40 + nudge, H - 200, { align: 'right', bg: accent, ink: preset.accentInk || '#ffffff', size: 12, padX: 18, upper: false, spacing: 0.3, h: 34 });
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'capsule-stack') {
      const lines = box.hookLines || [];
      const size = box.gSize || 30;
      const lh = box.lineH || size * 1.22;
      h.setFont(ctx, size, 800, box.hookFont || 'plus-jakarta', box.hookItalic);
      lines.forEach((line, i) => {
        const lw = ctx.measureText(line).width;
        const p = easeOutCubic(clamp((t - hookStartOf(o) - i * 0.18) / 0.35, 0, 1));
        if (p <= 0) return;
        const cy = box.top + i * lh + size / 2;
        const bw = (lw + size * 0.9) * (0.7 + 0.3 * p);
        const bh = size * 1.36;
        ctx.globalAlpha = p;
        softShadow(ctx, 18, 8, 0.28);
        ctx.fillStyle = accent;
        rr(ctx, W / 2 - bw / 2, cy - bh / 2, bw, bh, bh / 2);
        ctx.fill();
      });
      noShadow(ctx);
      const rLines = box.revealLines || [];
      const rs = box.rSize || 18;
      const rlh = box.rLineH || rs * 1.38;
      h.setFont(ctx, rs, 500, box.revealFont || 'plus-jakarta');
      rLines.forEach((line, i) => {
        const lw = ctx.measureText(line).width;
        const p = easeOutCubic(clamp((t - curRevT - i * 0.12) / 0.35, 0, 1));
        if (p <= 0) return;
        const cy = box.revealY + i * rlh + rs / 2;
        const bw = lw + rs * 1.1;
        const bh = rs * 1.6;
        ctx.globalAlpha = p;
        softShadow(ctx, 14, 6, 0.22);
        ctx.fillStyle = preset.capsuleAlt || '#ffffff';
        rr(ctx, W / 2 - bw / 2, cy - bh / 2, bw, bh, bh / 2);
        ctx.fill();
      });
      ctx.restore();
      return { badgeHandled: false };
    }

    if (layout === 'impact-poster') {
      if (box.hasMedia) {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, rgba(colors.tint[0], 0.72));
        g.addColorStop(1, rgba(colors.tint[1], 0.82));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      // rayos diagonales de fondo
      ctx.globalAlpha = 0.08 * enter;
      ctx.fillStyle = '#ffffff';
      for (let k = -2; k < 8; k++) {
        const x = k * 96 + ((t * 18) % 96);
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x + 34, 0); ctx.lineTo(x - 180, H); ctx.lineTo(x - 214, H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = enter;
      const pulse = 0.5 + 0.5 * Math.sin(t * 6);
      const bw = chip(ctx, h, tag || 'ATENCIÓN', W / 2 + 8, 122, { stroke: '#ffffff', ink: '#ffffff', size: 11, padX: 22, lineWidth: 1.6 });
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = enter * (0.5 + 0.5 * pulse);
      ctx.beginPath();
      ctx.arc(W / 2 + 8 - bw / 2 + 11, 122, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = revIn;
      const bounce = Math.abs(Math.sin(t * 3)) * -5;
      softShadow(ctx, 24, 10, 0.3);
      chip(ctx, h, cta || 'Mirá cómo ↓', W / 2, H - 206 + bounce, { bg: '#ffffff', ink: preset.accentInk || colors.tint[1], size: 13, padX: 24, upper: false, spacing: 0.2, h: 40 });
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'split-myth' || layout === 'before-after') {
      const isBA = layout === 'before-after';
      const a = box.hasMedia ? 0.95 : 1;
      const mid = H / 2;
      const topFill = preset.panelTop || '#FFDADC';
      const botFill = preset.panelBottom || '#D1FAE5';
      if (isBA) {
        const x = 26, w = W - 52;
        const y1 = 112, h1 = mid - 22 - y1;
        const y2 = mid + 22, h2 = H - 160 - y2;
        if (box.hasMedia) fullWash(ctx, h, colors.tint[0], 0.9);
        ctx.globalAlpha = a * enter;
        softShadow(ctx, 26, 10, 0.12);
        ctx.fillStyle = topFill; rr(ctx, x, y1, w, h1, 26); ctx.fill();
        ctx.globalAlpha = a;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, y2 - 4, W, (h2 + 30) * revIn); ctx.clip();
        ctx.fillStyle = botFill; rr(ctx, x, y2, w, h2, 26); ctx.fill();
        ctx.restore();
        noShadow(ctx);
        ctx.globalAlpha = enter;
        chip(ctx, h, preset.labelTop || 'ANTES', x + 22, y1 + 30, { align: 'left', bg: '#ffffff', ink: preset.labelTopInk || '#46546a', size: 10, padX: 12 });
        ctx.globalAlpha = revIn;
        chip(ctx, h, preset.labelBottom || 'DESPUÉS', x + 22, y2 + 30, { align: 'left', bg: preset.labelBottomBg || '#004D33', ink: '#ffffff', size: 10, padX: 12 });
        // flecha central
        ctx.globalAlpha = enter;
        softShadow(ctx, 16, 6, 0.2);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(W / 2, mid, 20, 0, Math.PI * 2); ctx.fill();
        noShadow(ctx);
        ctx.fillStyle = preset.labelBottomBg || '#004D33';
        h.setFont(ctx, 18, 800, 'plus-jakarta');
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('↓', W / 2, mid + 1 + Math.sin(t * 4) * 2);
      } else {
        ctx.globalAlpha = a;
        ctx.fillStyle = topFill; ctx.fillRect(0, 0, W, mid);
        ctx.save();
        ctx.beginPath(); ctx.rect(0, mid + (H - mid) * (1 - Math.max(0.0001, revIn)), W, H - mid); ctx.clip();
        ctx.fillStyle = botFill; ctx.fillRect(0, mid, W, H - mid);
        ctx.restore();
        if (revIn < 1) { ctx.globalAlpha = a * (1 - revIn) * 0.9; ctx.fillStyle = rgba(botFill, 0.55); ctx.fillRect(0, mid, W, H - mid); }
        ctx.globalAlpha = enter;
        chip(ctx, h, `✕  ${preset.labelTop || 'MITO'}`, W / 2, 112, { bg: preset.labelTopInk || '#891933', ink: '#ffffff', size: 11, padX: 16 });
        ctx.globalAlpha = Math.max(0.35, revIn);
        chip(ctx, h, `✓  ${preset.labelBottom || 'REALIDAD'}`, W / 2, mid + 50, { bg: preset.labelBottomBg || '#004D33', ink: '#ffffff', size: 11, padX: 16 });
        ctx.globalAlpha = 1;
        softShadow(ctx, 14, 4, 0.22);
        ctx.fillStyle = '#0B1C30';
        ctx.beginPath(); ctx.arc(W / 2, mid, 22, 0, Math.PI * 2); ctx.fill();
        noShadow(ctx);
        h.setFont(ctx, 12, 800, 'plus-jakarta');
        ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('VS', W / 2, mid + 0.5);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'question-mark') {
      readingPanel(ctx, h, { ...box, top: 150, height: box.top + box.height - 150 }, preset, colors, enter);
      const bob = Math.sin(t * 2.4) * 6;
      const p = easeOutCubic(clamp((t - hookStartOf(o)) / 0.6, 0, 1));
      ctx.globalAlpha = 0.14 * p;
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(W / 2, 262 + bob * 0.4, 112 * (0.6 + 0.4 * p), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = p;
      ctx.save();
      ctx.translate(W / 2, 262 + bob);
      ctx.rotate(Math.sin(t * 1.6) * 0.06);
      ctx.scale(0.7 + 0.3 * p, 0.7 + 0.3 * p);
      h.setFont(ctx, 190, 800, 'plus-jakarta');
      ctx.fillStyle = accent;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 8);
      ctx.restore();
      ctx.globalAlpha = revIn;
      softShadow(ctx, 20, 8, 0.2);
      chip(ctx, h, cta || 'Te explico →', W / 2, H - 200, { bg: accent, ink: preset.accentInk || '#ffffff', size: 13, padX: 22, upper: false, spacing: 0.2, h: 38 });
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'bento-duo') {
      const x = 26, w = W - 52;
      const cardA = { y: box.top - 64, h: box.hookH + 98 };
      const cardB = { y: box.revealY - 30, h: box.revealH + 104 };
      if (box.hasMedia) fullWash(ctx, h, colors.tint[0], 0.55);
      ctx.globalAlpha = enter;
      softShadow(ctx, 30, 12, 0.12);
      ctx.fillStyle = preset.cardFill || '#ffffff';
      rr(ctx, x, cardA.y, w, cardA.h, 28); ctx.fill();
      noShadow(ctx);
      chip(ctx, h, tag || 'GRATIS', x + 24, cardA.y + 30, { align: 'left', bg: rgba(accent, 0.12), ink: accent, size: 10, padX: 12 });
      const slide = (1 - revIn) * 40;
      ctx.globalAlpha = Math.max(0.0001, revIn);
      softShadow(ctx, 30, 12, 0.12);
      ctx.fillStyle = preset.cardFill || '#ffffff';
      rr(ctx, x, cardB.y + slide, w, cardB.h, 28); ctx.fill();
      noShadow(ctx);
      const kw = String(preset.keyword || cta || 'QUIERO').toUpperCase();
      chip(ctx, h, `Comentá  ${kw}`, x + 24, cardB.y + cardB.h - 30 + slide, { align: 'left', bg: accent, ink: '#ffffff', size: 11, padX: 16, upper: false, h: 30 });
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'offer-card') {
      if (box.hasMedia) fullWash(ctx, h, colors.tint[0], 0.45);
      const x = 32, w = W - 64;
      const y = box.top - 88, ch = box.height + 196;
      const pop = 0.92 + 0.08 * enter;
      ctx.translate(W / 2, y + ch / 2);
      ctx.scale(pop, pop);
      ctx.translate(-W / 2, -(y + ch / 2));
      ctx.globalAlpha = enter;
      softShadow(ctx, 44, 18, 0.3);
      ctx.fillStyle = preset.cardFill || '#ffffff';
      rr(ctx, x, y, w, ch, 32); ctx.fill();
      noShadow(ctx);
      chip(ctx, h, tag || 'OFERTA', W / 2, y + 38, { bg: accent, ink: '#ffffff', size: 10.5, padX: 16 });
      const by = y + ch - 62;
      const bw = w - 64;
      ctx.globalAlpha = enter * Math.max(0.4, revIn);
      ctx.fillStyle = accent;
      rr(ctx, W / 2 - bw / 2, by, bw, 42, 21); ctx.fill();
      h.setFont(ctx, 14, 800, 'plus-jakarta');
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(cta || 'Link en bio ↗', W / 2, by + 21.5);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'checklist') {
      if (box.hasMedia) fullWash(ctx, h, colors.tint[0], 0.93);
      ctx.globalAlpha = enter;
      chip(ctx, h, tag || 'CHECKLIST', 40, 124, { align: 'left', bg: preset.checkFill || '#D1FAE5', ink: preset.checkInk || '#004D33', size: 10, padX: 12 });
      const items = itemsFrom(box.stageText || row.reveal);
      // En una pausa corta los ítems se apuran para que entren todos
      const revDur = box.stageDur || (Number(o.revealDuration) > 0.2 ? Number(o.revealDuration) : 3);
      const stagger = Math.min(0.45, Math.max(0.12, (revDur - 0.5) / Math.max(1, items.length)));
      let y = box.revealY;
      const x = 28, w = W - 56;
      const fontId = box.revealFont || 'plus-jakarta';
      let fs = 18;
      const measureAll = size => items.reduce((acc, txt) => acc + Math.max(size * 3.2, h.wrapLines(ctx, txt, w - 92, fontId, size, 700, false).length * size * 1.33 + size * 1.8) + 12, 0);
      while (fs > 12 && box.revealY + measureAll(fs) > H - 170) fs -= 1;
      const lh = fs * 1.33;
      items.forEach((txt, k) => {
        const p = easeOutCubic(clamp((t - curRevT - k * stagger) / 0.4, 0, 1));
        const lines = h.wrapLines(ctx, txt, w - 92, fontId, fs, 700, false);
        const ih = Math.max(fs * 3.2, lines.length * lh + fs * 1.8);
        if (p > 0) {
          ctx.save();
          ctx.globalAlpha = p;
          ctx.translate((1 - p) * -30, 0);
          softShadow(ctx, 18, 6, 0.08);
          ctx.fillStyle = preset.cardFill || '#ffffff';
          rr(ctx, x, y, w, ih, 18); ctx.fill();
          noShadow(ctx);
          ctx.strokeStyle = rgba(ink, 0.08); ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = preset.checkFill || '#D1FAE5';
          ctx.beginPath(); ctx.arc(x + 32, y + ih / 2, 15, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = preset.checkInk || '#004D33';
          ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          const cp = clamp(p * 1.4 - 0.3, 0, 1);
          ctx.beginPath();
          ctx.moveTo(x + 25, y + ih / 2 + 0.5);
          ctx.lineTo(x + 25 + 5 * Math.min(1, cp * 2), y + ih / 2 + 0.5 + 5 * Math.min(1, cp * 2));
          if (cp > 0.5) ctx.lineTo(x + 30 + 9 * (cp - 0.5) * 2, y + ih / 2 + 5.5 - 11 * (cp - 0.5) * 2);
          ctx.stroke();
          h.setFont(ctx, fs, 700, fontId);
          ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          lines.forEach((l, li) => ctx.fillText(l, x + 62, y + ih / 2 + (li - (lines.length - 1) / 2) * lh));
          ctx.restore();
        }
        y += ih + 12;
      });
      ctx.restore();
      return { badgeHandled: true, revealHandled: items.length > 0, stageHandled: Boolean(box.stageText) && items.length > 0 };
    }

    if (layout === 'glass-card') {
      // manchas de color que se mueven detrás del cristal
      const blobs = [
        [0.22 + 0.06 * Math.sin(t * 0.5), 0.3, preset.blobA || '#DCE7FF', 210],
        [0.8 - 0.06 * Math.cos(t * 0.42), 0.46, preset.blobB || '#FFECF0', 220],
        [0.5, 0.74 + 0.04 * Math.sin(t * 0.6), rgba(accent, 0.55), 170]
      ];
      if (!box.hasMedia) {
        blobs.forEach(([bx, by, col, r]) => {
          const g = ctx.createRadialGradient(bx * W, by * H, 6, bx * W, by * H, r);
          g.addColorStop(0, col.startsWith('#') ? rgba(col, 0.95) : col);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
        });
      }
      const x = 30, w = W - 60;
      const drift = Math.sin(t * 1.1) * 4;
      const y = box.top - 76 + drift, ch = box.height + 140;
      ctx.globalAlpha = enter;
      ctx.save();
      rr(ctx, x, y, w, ch, 30);
      ctx.clip();
      try {
        const cv = ctx.canvas;
        ctx.filter = 'blur(16px)';
        ctx.drawImage(cv, 0, 0, cv.width, cv.height, 0, 0, W, H);
      } catch { /* lienzo sin acceso: queda el velo blanco */ }
      ctx.filter = 'none';
      ctx.fillStyle = preset.cardFill || 'rgba(255,255,255,0.62)';
      ctx.fillRect(x, y, w, ch);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 1.3;
      rr(ctx, x, y, w, ch, 30); ctx.stroke();
      const sh = ctx.createLinearGradient(x, y, x, y + 60);
      sh.addColorStop(0, 'rgba(255,255,255,0.55)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sh;
      rr(ctx, x + 1, y + 1, w - 2, 60, 29); ctx.fill();
      chip(ctx, h, tag || 'GLASS', W / 2, y + 34, { bg: rgba(accent, 0.12), ink: accent, size: 10, padX: 14 });
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'kpi-hud') {
      const m = String(row.hook || '').match(KPI_RE);
      const x0 = 30, x1 = W - 30;
      const y0 = (box.kpi ? H * 0.4 - 150 : box.top - 90), y1 = (box.kpi ? box.revealY + box.revealH + 50 : box.top + box.height + 60);
      if (box.hasMedia) fullWash(ctx, h, colors.tint[0], 0.6);
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = colors.fg;
      for (let yy = 0; yy < H; yy += 4) ctx.fillRect(0, yy, W, 1);
      ctx.globalAlpha = enter;
      ctx.strokeStyle = rgba(accent, 0.85); ctx.lineWidth = 2; ctx.lineCap = 'square';
      const L = 22;
      [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]].forEach(([cx, cy, sx, sy]) => {
        ctx.beginPath(); ctx.moveTo(cx, cy + L * sy); ctx.lineTo(cx, cy); ctx.lineTo(cx + L * sx, cy); ctx.stroke();
      });
      chip(ctx, h, tag || 'RESULTADO', W / 2, y0 + 34, { bg: accent, ink: preset.accentInk || '#004D33', size: 10, padX: 14 });
      h.setFont(ctx, 9, 600, 'jetbrains-mono');
      ctx.fillStyle = rgba(colors.fg, 0.55); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(`REC ● ${String(Math.floor(t)).padStart(2, '0')}:${String(Math.floor((t % 1) * 60)).padStart(2, '0')}`, x0 + 4, y1 + 22);
      ctx.textAlign = 'right';
      ctx.fillText(`KPI-${numStr}`, x1 - 4, y1 + 22);
      if (m && box.kpi) {
        const { value: target, decimals, comma } = parseKpi(m[2]);
        const c = easeOutCubic(clamp((t - Math.max(0, hookStartOf(o))) / 1.4, 0, 1));
        const shown = (target * c).toFixed(decimals).replace('.', comma ? ',' : '.');
        const big = row.hook.replace(m[0], `${m[1]}${shown}${m[3]}`).trim();
        let size = 112;
        h.setFont(ctx, size, 700, box.hookFont || 'playfair', true);
        while (ctx.measureText(big).width > W - 90 && size > 40) { size -= 4; h.setFont(ctx, size, 700, box.hookFont || 'playfair', true); }
        ctx.globalAlpha = clamp((t - hookStartOf(o)) / 0.3, 0, 1);
        ctx.fillStyle = box.hookColor || colors.fg;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = rgba(accent, 0.45); ctx.shadowBlur = 24;
        ctx.fillText(big, W / 2, H * 0.4);
        noShadow(ctx);
        ctx.fillStyle = accent;
        ctx.fillRect(W / 2 - 90, H * 0.4 + size * 0.5 + 8, 180 * c, 3);
        ctx.restore();
        return { badgeHandled: true, hookHandled: true };
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'terminal') {
      const x = 24, w = W - 48;
      const y = box.top - 78, ch = box.height + 158;
      if (box.hasMedia) fullWash(ctx, h, colors.tint[0], 0.55);
      ctx.globalAlpha = enter;
      softShadow(ctx, 40, 16, 0.45);
      ctx.fillStyle = preset.cardFill || '#10243d';
      rr(ctx, x, y, w, ch, 18); ctx.fill();
      noShadow(ctx);
      ctx.strokeStyle = rgba(accent, 0.28); ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      rr(ctx, x, y, w, 38, [18, 18, 0, 0]); ctx.fill();
      ['#ff5f57', '#febc2e', '#28c840'].forEach((c, k) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x + 22 + k * 18, y + 19, 5.5, 0, Math.PI * 2); ctx.fill(); });
      h.setFont(ctx, 10, 600, 'jetbrains-mono');
      ctx.fillStyle = rgba(colors.fg, 0.7); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText((tag || 'IA · SYSTEM 01').toUpperCase(), W / 2, y + 19.5);
      ctx.globalAlpha = 0.05;
      ctx.fillStyle = accent;
      for (let yy = y + 40; yy < y + ch; yy += 3) ctx.fillRect(x, yy, w, 1);
      ctx.globalAlpha = enter;
      const fy = y + ch - 30;
      h.setFont(ctx, 12, 600, 'jetbrains-mono');
      ctx.fillStyle = accent; ctx.textAlign = 'left';
      const blink = Math.floor(t * 2) % 2 === 0;
      ctx.fillText(`$ ${blink ? '█' : ' '}`, x + 22, fy);
      chip(ctx, h, cta || 'Run →', x + w - 18, fy, { align: 'right', bg: accent, ink: preset.accentInk || '#0B1C30', size: 11, padX: 14, upper: false, spacing: 0.4, font: 'jetbrains-mono' });
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'big-number') {
      readingPanel(ctx, h, { ...box, top: 150, height: box.top + box.height - 150 }, preset, colors, enter);
      const p = easeOutCubic(clamp((t - hookStartOf(o)) / 0.7, 0, 1));
      ctx.globalAlpha = p;
      h.setFont(ctx, 190, 700, 'playfair', true);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = accent;
      ctx.fillText(preset.bigNumber || numStr, 32 + (1 - p) * -40, 304);
      ctx.fillStyle = rgba(ink, 0.85);
      ctx.fillRect(44, 322, 64 * p, 2);
      h.setFont(ctx, 13, 500, 'playfair', true);
      ctx.fillStyle = rgba(ink, 0.7);
      ctx.fillText(handle ? `— ${handle}` : '— Tip del día', 44, H - 190);
      ctx.restore();
      return { badgeHandled: true, watermarkHandled: Boolean(handle) };
    }

    if (layout === 'organic-blob') {
      if (box.hasMedia) fullWash(ctx, h, colors.tint[0], 0.35);
      [[0.15, 0.2, 150, 0.6], [0.9, 0.36, 120, 1.1], [0.2, 0.82, 170, 0.8], [0.84, 0.86, 90, 1.4]].forEach(([bx, by, r, sp], k) => {
        ctx.save();
        ctx.translate(bx * W + Math.sin(t * sp + k) * 10, by * H + Math.cos(t * sp * 0.8 + k) * 12);
        ctx.rotate(t * 0.1 * (k % 2 ? 1 : -1));
        ctx.globalAlpha = (k % 2 ? 0.1 : 0.16) * enter;
        ctx.fillStyle = k % 2 ? accent : (preset.blobA || '#ffffff');
        ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.78, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      });
      readingPanel(ctx, h, box, preset, colors, enter);
      ctx.globalAlpha = enter;
      chip(ctx, h, tag || 'RUTINA', W / 2, box.top - 42, { bg: accent, ink: '#ffffff', size: 10, padX: 14 });
      ctx.globalAlpha = revIn;
      chip(ctx, h, cta || '🔖  Guardalo', W / 2, H - 200, { stroke: accent, ink: accent, size: 12.5, padX: 20, upper: false, spacing: 0.3, lineWidth: 1.6, h: 36 });
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'alert-banner') {
      const x = 28, w = W - 56;
      const y = box.top - 34, ch = box.height + 70;
      if (box.hasMedia) fullWash(ctx, h, colors.tint[0], 0.5);
      const since = t - hookStartOf(o);
      const shake = (since < 0.7 ? Math.sin(since * 46) * 5 * (1 - since / 0.7) : 0) + ((t % 3) < 0.25 ? Math.sin(t * 60) * 2 : 0);
      ctx.globalAlpha = enter;
      softShadow(ctx, 30, 12, 0.14);
      ctx.fillStyle = preset.cardFill || '#ffffff';
      rr(ctx, x, y, w, ch, 22); ctx.fill();
      noShadow(ctx);
      ctx.fillStyle = preset.alertInk || '#891933';
      rr(ctx, x, y, 6, ch, [22, 0, 0, 22]); ctx.fill();
      ctx.save();
      ctx.translate(shake, 0);
      ctx.fillStyle = preset.alertFill || '#FFDADC';
      ctx.beginPath(); ctx.arc(W / 2, y - 86, 34, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = preset.alertInk || '#891933'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(W / 2 - 11, y - 97); ctx.lineTo(W / 2 + 11, y - 75); ctx.moveTo(W / 2 + 11, y - 97); ctx.lineTo(W / 2 - 11, y - 75); ctx.stroke();
      chip(ctx, h, `⚠  ${tag || 'NO HAGAS ESTO'}`, W / 2, y - 30, { bg: preset.alertFill || '#FFDADC', ink: preset.alertInk || '#891933', size: 11, padX: 16 });
      ctx.restore();
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'carousel-progress') {
      readingPanel(ctx, h, box, preset, colors, enter);
      const steps = Math.max(2, Math.min(6, Number(preset.steps) || 4));
      const dur = Math.max(3, Number(o.duration) || 8);
      const prog = clamp(t / dur, 0, 1) * steps;
      const cur = Math.min(steps, Math.floor(prog) + 1);
      const gap = 6, x0 = 28, sw = (W - 56 - gap * (steps - 1)) / steps;
      for (let k = 0; k < steps; k++) {
        const xx = x0 + k * (sw + gap);
        ctx.fillStyle = rgba(ink, 0.14);
        rr(ctx, xx, 76, sw, 4, 2); ctx.fill();
        const fill = clamp(prog - k, 0, 1);
        if (fill > 0) { ctx.fillStyle = accent; rr(ctx, xx, 76, sw * fill, 4, 2); ctx.fill(); }
      }
      ctx.globalAlpha = enter;
      if (tag) chip(ctx, h, tag, W / 2, box.top - 40, { bg: rgba(accent, 0.12), ink: accent, size: 10, padX: 12 });
      const label = `${cur} / ${steps}  →`;
      chip(ctx, h, label, W / 2, H - 200, { bg: ink, ink: colors.tint[0], size: 12, padX: 18, upper: false, spacing: 0.6, h: 34 });
      for (let k = 0; k < steps; k++) {
        ctx.fillStyle = k + 1 === cur ? accent : rgba(ink, 0.2);
        ctx.beginPath(); ctx.arc(W / 2 - ((steps - 1) * 14) / 2 + k * 14, H - 168, k + 1 === cur ? 3.6 : 2.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    ctx.restore();
    return { badgeHandled: false };
  }

  window.ReelLayoutsExtra = Object.freeze({ has: id => LAYOUTS.has(id), list: [...LAYOUTS], place, zones, draw, kpiOf: text => KPI_RE.test(String(text || '')) });
})();
