/* motion-scenes-fx.js — Las escenas de Motion Studio como widgets de la Fábrica de Reels.
 *
 * Lista, checklist, contador, encuesta, antes/después, sello, cita, CTA con palabra clave y
 * pasos: las mismas tarjetas animadas de los reels de Motion Studio, dibujadas en Canvas para
 * usarlas en cualquier reel (manual o automático). Se editan desde la línea de tiempo:
 *   título → titular · subtítulo → ítems separados por "|" · valor → número / palabra / ítems
 *   de la derecha · etiqueta → etiqueta superior.
 * Se registran en DynamicFX con categoría "Motion Studio".
 */
(() => {
  'use strict';
  const FX = window.DynamicFX;
  if (!FX?.registerWidget || !FX.helpers) return;
  const { drawCardBase, fitText, roundRectPath, easeOutCubic, easeOutBack, clamp, formatEs, TEXT_FONT } = FX.helpers;

  const items = (txt, max = 5) => String(txt || '').split('|').map(s => s.trim()).filter(Boolean).slice(0, max);
  const seg = (lp, at, len = 0.4) => clamp((lp - at) / len, 0, 1);

  // Texto en varias líneas dentro de un ancho (devuelve las líneas)
  function wrap(ctx, text, maxW, maxLines = 3) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const w of words) {
      const trial = line ? `${line} ${w}` : w;
      if (ctx.measureText(trial).width > maxW && line) { lines.push(line); line = w; } else line = trial;
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      const keep = lines.slice(0, maxLines);
      keep[maxLines - 1] = fitText(ctx, `${keep[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, maxW);
      return keep;
    }
    return lines;
  }

  function header(ctx, x, y, w, title, pal, right = '') {
    [0, 1, 2].forEach(k => {
      ctx.fillStyle = 'rgba(127,127,127,0.4)';
      ctx.beginPath();
      ctx.arc(x + 22 + k * 13, y + 26, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = pal.ink;
    ctx.font = `800 19px ${TEXT_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, title, w - 120 - (right ? 60 : 0)), x + 66, y + 27);
    if (right) {
      ctx.fillStyle = pal.accent;
      ctx.textAlign = 'right';
      ctx.fillText(right, x + w - 20, y + 27);
    }
  }

  function badge(ctx, x, y, size, fill, glyph, ink = '#fff') {
    ctx.fillStyle = fill;
    roundRectPath(ctx, x, y, size, size, size * 0.28);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = `900 ${Math.round(size * 0.55)}px ${TEXT_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, x + size / 2, y + size / 2 + 1);
  }

  /* Lista de problemas: cada ✕ entra deslizando, una por vez */
  function renderList(ctx, fx, lp, dur, pal, good = false) {
    const rows = items(fx.subtitle, 4);
    const w = 420, rowH = 52, h = 64 + rows.length * (rowH + 8) + 12;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 22, pal);
    header(ctx, x, y, w, fx.title || 'Lo que pasa hoy', pal);
    const step = Math.min(0.6, (dur - 1) / Math.max(1, rows.length));
    rows.forEach((txt, i) => {
      const p = seg(lp, 0.4 + i * step, 0.35);
      if (p <= 0) return;
      const ry = y + 60 + i * (rowH + 8);
      ctx.save();
      ctx.globalAlpha *= clamp(p * 2, 0, 1);
      ctx.translate((1 - easeOutCubic(p)) * -40, 0);
      ctx.fillStyle = pal.cardSoft;
      roundRectPath(ctx, x + 14, ry, w - 28, rowH, 14);
      ctx.fill();
      badge(ctx, x + 24, ry + 9, 34, good ? pal.good : pal.bad, good ? '✓' : '✕');
      ctx.fillStyle = pal.ink;
      ctx.font = `700 17px ${TEXT_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, txt, w - 100), x + 72, ry + rowH / 2 + 1);
      ctx.restore();
    });
    return { w, h };
  }

  /* Checklist: se va tildando con contador n/N */
  function renderChecklist(ctx, fx, lp, dur, pal) {
    const rows = items(fx.subtitle, 5);
    const w = 420, rowH = 50, h = 64 + rows.length * (rowH + 8) + 12;
    const x = -w / 2, y = -h / 2;
    const step = Math.min(0.65, (dur - 1.1) / Math.max(1, rows.length));
    const checked = rows.filter((_, i) => lp >= 0.75 + i * step).length;
    drawCardBase(ctx, x, y, w, h, 22, pal);
    header(ctx, x, y, w, fx.title || 'Checklist', pal, `${checked}/${rows.length}`);
    rows.forEach((txt, i) => {
      const p = seg(lp, 0.4 + i * step, 0.35);
      if (p <= 0) return;
      const done = lp >= 0.75 + i * step;
      const pop = done ? easeOutBack(seg(lp, 0.75 + i * step, 0.25)) : 1;
      const ry = y + 60 + i * (rowH + 8);
      ctx.save();
      ctx.globalAlpha *= clamp(p * 2, 0, 1);
      ctx.translate((1 - easeOutCubic(p)) * -36, 0);
      ctx.fillStyle = pal.cardSoft;
      roundRectPath(ctx, x + 14, ry, w - 28, rowH, 14);
      ctx.fill();
      ctx.save();
      ctx.translate(x + 41, ry + rowH / 2);
      ctx.scale(pop, pop);
      badge(ctx, -16, -16, 32, done ? pal.good : 'rgba(127,127,127,0.3)', done ? '✓' : '•');
      ctx.restore();
      ctx.fillStyle = pal.ink;
      ctx.font = `700 17px ${TEXT_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, txt, w - 100), x + 70, ry + rowH / 2 + 1);
      if (done) {
        ctx.strokeStyle = 'rgba(127,127,127,0.55)';
        ctx.lineWidth = 2;
        const tw = Math.min(w - 100, ctx.measureText(txt).width) * seg(lp, 0.8 + i * step, 0.3);
        ctx.beginPath();
        ctx.moveTo(x + 70, ry + rowH / 2 + 1);
        ctx.lineTo(x + 70 + tw, ry + rowH / 2 + 1);
        ctx.stroke();
      }
      ctx.restore();
    });
    return { w, h };
  }

  /* Contador grande que sube hasta el valor (solo cifras reales del cliente) */
  function renderCounter(ctx, fx, lp, dur, pal) {
    const w = 360, h = 230;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 26, pal);
    const raw = String(fx.value || '0');
    const m = raw.match(/^([^\d-]*)(-?[\d.,]+)(.*)$/);
    const target = m ? Number(m[2].replace(/\./g, '').replace(',', '.')) || 0 : 0;
    const p = easeOutCubic(seg(lp, 0.3, Math.max(0.8, dur * 0.55)));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.muted;
    ctx.font = `800 15px ${TEXT_FONT}`;
    ctx.fillText(fitText(ctx, String(fx.title || 'El dato').toUpperCase(), w - 40), 0, y + 38);
    ctx.fillStyle = fx.badge === 'bien' ? pal.good : pal.accent;
    ctx.font = `900 92px ${TEXT_FONT}`;
    const shown = m ? `${m[1]}${formatEs(target * p)}${m[3]}` : raw;
    ctx.fillText(fitText(ctx, shown, w - 30), 0, y + 122);
    if (fx.subtitle) {
      ctx.fillStyle = pal.ink;
      ctx.font = `700 15px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, fx.subtitle, w - 40), 0, y + 196);
    }
    return { w, h };
  }

  /* Encuesta con barras que se llenan */
  function renderPoll(ctx, fx, lp, dur, pal) {
    const opts = items(fx.subtitle, 3);
    const list = opts.length >= 2 ? opts : ['Sí, me pasa', 'No, para nada'];
    ctx.font = `800 19px ${TEXT_FONT}`;
    const tLines = wrap(ctx, fx.title || '¿Vos qué elegís?', 360, 2);
    const w = 420, h = 40 + tLines.length * 26 + list.length * 62 + 18;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 22, pal);
    ctx.fillStyle = pal.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    tLines.forEach((ln, k) => ctx.fillText(ln, x + 22, y + 20 + k * 26));
    const pcts = [0.68, 0.32, 0.22];
    list.forEach((opt, i) => {
      const oy = y + 30 + tLines.length * 26 + i * 62;
      const p = seg(lp, 0.3 + i * 0.2, 0.35);
      if (p <= 0) return;
      ctx.save();
      ctx.globalAlpha *= clamp(p * 2, 0, 1);
      ctx.fillStyle = pal.cardSoft;
      roundRectPath(ctx, x + 14, oy, w - 28, 52, 16);
      ctx.fill();
      const fill = easeOutCubic(seg(lp, 0.8 + i * 0.15, Math.max(0.7, dur * 0.35))) * pcts[i];
      ctx.save();
      roundRectPath(ctx, x + 14, oy, w - 28, 52, 16);
      ctx.clip();
      ctx.fillStyle = pal.accent;
      ctx.globalAlpha *= 0.3;
      ctx.fillRect(x + 14, oy, (w - 28) * fill, 52);
      ctx.restore();
      ctx.fillStyle = pal.ink;
      ctx.font = `800 17px ${TEXT_FONT}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(fitText(ctx, opt, w - 130), x + 30, oy + 27);
      ctx.fillStyle = pal.accent;
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(fill * 100)}%`, x + w - 30, oy + 27);
      ctx.restore();
    });
    return { w, h };
  }

  /* Antes vs. después: dos tarjetas que entran una tras otra */
  function renderVersus(ctx, fx, lp, dur, pal) {
    const left = items(fx.subtitle, 3);
    const right = items(fx.value, 3);
    const L = left.length ? left : ['Sin método', 'Resultados al azar'];
    const R = right.length ? right : ['Proceso claro', 'Resultados medibles'];
    const cw = 214, rows = Math.max(L.length, R.length);
    const h = 64 + rows * 50 + 14, w = cw * 2 + 14;
    const draw = (list, ox, title, good, at) => {
      const p = seg(lp, at, 0.45);
      if (p <= 0) return;
      ctx.save();
      ctx.globalAlpha *= clamp(p * 2, 0, 1);
      ctx.translate(0, (1 - easeOutCubic(p)) * 30);
      drawCardBase(ctx, ox, -h / 2, cw, h, 20, pal);
      ctx.fillStyle = good ? pal.good : pal.bad;
      ctx.font = `900 19px ${TEXT_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, ox + 18, -h / 2 + 30);
      list.forEach((txt, i) => {
        const rp = seg(lp, at + 0.35 + i * 0.22, 0.3);
        if (rp <= 0) return;
        const ry = -h / 2 + 56 + i * 50;
        ctx.save();
        ctx.globalAlpha *= rp;
        badge(ctx, ox + 14, ry + 6, 28, good ? pal.good : pal.bad, good ? '✓' : '✕');
        ctx.fillStyle = pal.ink;
        ctx.font = `700 14px ${TEXT_FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(fitText(ctx, txt, cw - 64), ox + 52, ry + 21);
        ctx.restore();
      });
      ctx.restore();
    };
    draw(L, -w / 2, String(fx.title || 'Antes'), false, 0.15);
    draw(R, -w / 2 + cw + 14, String(fx.badge || 'Después'), true, 0.65);
    return { w, h };
  }

  /* Sello que golpea con temblor */
  function renderStamp(ctx, fx, lp, dur, pal) {
    const text = String(fx.title || 'SOLUCIÓN').toUpperCase();
    ctx.font = `900 60px ${TEXT_FONT}`;
    const tw = Math.min(420, ctx.measureText(text).width);
    const w = tw + 70, h = 100;
    const p = seg(lp, 0.12, 0.28);
    const shake = lp > 0.4 && lp < 0.7 ? Math.sin(lp * 90) * 8 * (0.7 - lp) : 0;
    ctx.save();
    ctx.globalAlpha *= clamp(p * 3, 0, 1);
    ctx.translate(shake, 0);
    ctx.rotate(-0.12);
    const sc = 2.4 - 1.4 * easeOutCubic(p);
    ctx.scale(sc, sc);
    ctx.strokeStyle = pal.good;
    ctx.lineWidth = 7;
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 16);
    ctx.stroke();
    ctx.fillStyle = pal.good;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, text, 420), 0, 3);
    ctx.restore();
    if (fx.subtitle) {
      const sp = seg(lp, 0.65, 0.4);
      ctx.save();
      ctx.globalAlpha *= sp;
      ctx.fillStyle = pal.ink;
      ctx.font = `800 20px ${TEXT_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, fx.subtitle, 440), 0, h / 2 + 34 + (1 - easeOutCubic(sp)) * 12);
      ctx.restore();
    }
    return { w: Math.max(w, 300), h: h + 60 };
  }

  /* Cita con comillas grandes */
  function renderQuote(ctx, fx, lp, dur, pal) {
    ctx.font = `800 22px ${TEXT_FONT}`;
    const lines = wrap(ctx, fx.title || 'El problema no es la falta de ganas, es trabajar sin un sistema.', 360, 4);
    const w = 420, h = 110 + lines.length * 32;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 24, pal);
    ctx.textAlign = 'center';
    if (fx.badge) {
      ctx.fillStyle = pal.accent;
      ctx.font = `900 13px ${TEXT_FONT}`;
      ctx.fillText(String(fx.badge).toUpperCase(), 0, y + 28);
    }
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha *= 1;
    ctx.font = `900 80px Georgia,serif`;
    ctx.save();
    ctx.globalAlpha *= 0.4;
    ctx.fillText('“', 0, y + 86);
    ctx.restore();
    ctx.fillStyle = pal.ink;
    ctx.font = `800 22px ${TEXT_FONT}`;
    ctx.textBaseline = 'middle';
    lines.forEach((ln, k) => {
      const p = seg(lp, 0.25 + k * 0.18, 0.35);
      ctx.save();
      ctx.globalAlpha *= p;
      ctx.fillText(ln, 0, y + 84 + k * 32 + (1 - easeOutCubic(p)) * 10);
      ctx.restore();
    });
    return { w, h };
  }

  /* CTA: "Comentá" + palabra clave gigante + comentario que se escribe solo */
  function renderKeywordCta(ctx, fx, lp, dur, pal) {
    const kw = String(fx.value || 'GUIA').toUpperCase();
    const w = 400, h = 300;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const a = seg(lp, 0.05, 0.4);
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillStyle = pal.ink;
    ctx.font = `900 44px ${TEXT_FONT}`;
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 10;
    ctx.fillText(fitText(ctx, fx.title || 'Comentá', 380), 0, -h / 2 + 30 + (1 - easeOutCubic(a)) * 16);
    ctx.restore();
    const kp = seg(lp, 0.4, 0.4);
    if (kp > 0) {
      ctx.save();
      ctx.font = `900 62px ${TEXT_FONT}`;
      const kw2 = fitText(ctx, kw, 340);
      const kwW = ctx.measureText(kw2).width + 60;
      const sc = (0.4 + 0.6 * easeOutBack(kp)) * (1 + (lp > 0.9 ? Math.sin(lp * 6) * 0.025 : 0));
      ctx.translate(0, -h / 2 + 108);
      ctx.scale(sc, sc);
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      ctx.fillStyle = pal.accent;
      roundRectPath(ctx, -kwW / 2, -42, kwW, 84, 26);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(kw2, 0, 3);
      ctx.restore();
    }
    const bp = seg(lp, 1.0, 0.35);
    if (bp > 0) {
      ctx.save();
      ctx.globalAlpha *= bp;
      const by = -h / 2 + 182 + (1 - easeOutCubic(bp)) * 16;
      drawCardBase(ctx, -170, by, 300, 58, 29, pal);
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(-138, by + 29, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `900 16px ${TEXT_FONT}`;
      ctx.fillText('V', -138, by + 30);
      const n = clamp(Math.floor((lp - 1.3) / 0.09), 0, kw.length);
      ctx.fillStyle = pal.ink;
      ctx.font = `800 20px ${TEXT_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(kw.slice(0, n) + (n < kw.length && lp > 1.3 && Math.floor(lp * 3) % 2 ? '▍' : ''), -108, by + 30);
      ctx.restore();
    }
    if (fx.subtitle) {
      const sp = seg(lp, 1.8, 0.45);
      ctx.save();
      ctx.globalAlpha *= sp;
      ctx.fillStyle = pal.ink;
      ctx.font = `700 18px ${TEXT_FONT}`;
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 8;
      ctx.fillText(fitText(ctx, fx.subtitle, 380), 0, h / 2 - 22);
      ctx.restore();
    }
    return { w, h };
  }

  /* Pasos en zigzag: chips numerados que entran alternando lados */
  function renderSteps(ctx, fx, lp, dur, pal) {
    const list = items(fx.subtitle, 4);
    const steps = list.length ? list : ['Detectá el problema', 'Ordená el proceso', 'Medí el resultado'];
    const chipH = 56, gap = 12;
    const titleH = fx.title ? 50 : 0;
    const w = 430, h = titleH + steps.length * (chipH + gap);
    let y = -h / 2;
    if (fx.title) {
      const tp = seg(lp, 0.05, 0.4);
      ctx.save();
      ctx.globalAlpha *= tp;
      ctx.fillStyle = pal.ink;
      ctx.font = `900 30px ${TEXT_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 10;
      ctx.fillText(fitText(ctx, fx.title, w), 0, y + 20);
      ctx.restore();
      y += titleH;
    }
    const step = Math.min(0.7, (dur - 1) / Math.max(1, steps.length));
    steps.forEach((txt, i) => {
      const p = seg(lp, 0.45 + i * step, 0.4);
      if (p <= 0) return;
      ctx.font = `800 18px ${TEXT_FONT}`;
      const cw = Math.min(w, ctx.measureText(txt).width + 90);
      const cx = i % 2 ? w / 2 - cw : -w / 2;
      const cy = y + i * (chipH + gap);
      ctx.save();
      ctx.globalAlpha *= clamp(p * 2, 0, 1);
      ctx.translate((1 - easeOutCubic(p)) * (i % 2 ? 60 : -60), 0);
      ctx.rotate(Math.sin(p * Math.PI) * (i % 2 ? 0.03 : -0.03));
      drawCardBase(ctx, cx, cy, cw, chipH, 18, pal);
      badge(ctx, cx + 12, cy + 11, 34, pal.accent, String(i + 1));
      ctx.fillStyle = pal.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `800 18px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, txt, cw - 70), cx + 58, cy + chipH / 2 + 1);
      ctx.restore();
    });
    return { w, h };
  }

  /* ================= 20 escenas nuevas (dic-2026) ================= */
  const txt = (ctx, s, x, y, font, color, align = 'center', base = 'middle') => {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(s, x, y);
  };
  const fade = (ctx, p, dy = 0, fn) => {
    if (p <= 0) return;
    ctx.save(); ctx.globalAlpha *= clamp(p * 1.6, 0, 1); ctx.translate(0, (1 - easeOutCubic(p)) * dy); fn(); ctx.restore();
  };
  const num = s => { const m = String(s || '').match(/-?[\d.,]+/); return m ? Number(m[0].replace(/\.(?=\d{3})/g, '').replace(',', '.')) || 0 : 0; };

  /* 1 · Mito vs. realidad: "MITO" se tacha y da vuelta a "REALIDAD" */
  function renderMythFact(ctx, fx, lp, dur, pal) {
    const w = 420, h = 230, x = -w / 2, y = -h / 2;
    const flip = seg(lp, Math.max(1.1, dur * 0.42), 0.5);
    const sx = Math.abs(Math.cos(flip * Math.PI));
    const back = flip > 0.5;
    ctx.save(); ctx.scale(Math.max(0.02, sx), 1);
    drawCardBase(ctx, x, y, w, h, 24, pal);
    const col = back ? pal.good : pal.bad;
    ctx.fillStyle = col; roundRectPath(ctx, -70, y + 18, 140, 34, 17); ctx.fill();
    txt(ctx, back ? (fx.badge || 'REALIDAD') : 'MITO', 0, y + 36, `900 16px ${TEXT_FONT}`, '#fff');
    ctx.font = `800 23px ${TEXT_FONT}`;
    const lines = wrap(ctx, back ? (fx.subtitle || 'Lo que funciona es la constancia con un sistema.') : (fx.title || 'Necesitás publicar todos los días.'), w - 50, 3);
    lines.forEach((ln, k) => txt(ctx, ln, 0, y + 100 + k * 32, `800 23px ${TEXT_FONT}`, pal.ink));
    if (!back) {
      const sp = seg(lp, 0.6, 0.4);
      ctx.strokeStyle = pal.bad; ctx.lineWidth = 5; ctx.lineCap = 'round';
      lines.forEach((ln, k) => { const lw = ctx.measureText(ln).width; ctx.beginPath(); ctx.moveTo(-lw / 2, y + 100 + k * 32); ctx.lineTo(-lw / 2 + lw * sp, y + 100 + k * 32); ctx.stroke(); });
    }
    ctx.restore();
    return { w, h };
  }

  /* 2 · Podio top 3: barras que suben con medallas */
  function renderPodium(ctx, fx, lp, dur, pal) {
    const names = items(fx.subtitle, 3);
    const L = [names[1] || 'Segundo', names[0] || 'Primero', names[2] || 'Tercero'];
    const H = [120, 170, 90], medals = ['🥈', '🥇', '🥉'], w = 420, h = 290;
    txt(ctx, fitText((ctx.font = `900 26px ${TEXT_FONT}`, ctx), fx.title || 'Top 3', w), 0, -h / 2 + 18, `900 26px ${TEXT_FONT}`, pal.ink);
    [0, 2, 1].forEach((i, order) => {
      const p = easeOutBack(seg(lp, 0.3 + order * 0.35, 0.5));
      const bw = 120, bx = -w / 2 + 10 + i * 136, bh = H[i] * clamp(p, 0, 1.08), by = h / 2 - bh;
      if (p <= 0) return;
      ctx.save();
      ctx.fillStyle = i === 1 ? pal.accent : pal.cardSoft;
      ctx.strokeStyle = pal.border; roundRectPath(ctx, bx, by, bw, bh, 14); ctx.fill(); ctx.stroke();
      txt(ctx, i === 1 ? '1' : i === 0 ? '2' : '3', bx + bw / 2, by + 30, `900 30px ${TEXT_FONT}`, i === 1 ? '#fff' : pal.ink);
      ctx.font = `800 15px ${TEXT_FONT}`;
      txt(ctx, fitText(ctx, L[i], bw - 8), bx + bw / 2, by - 58, `800 15px ${TEXT_FONT}`, pal.ink);
      txt(ctx, medals[i], bx + bw / 2, by - 28 - Math.sin(lp * 4 + i) * 3, `30px ${TEXT_FONT}`, pal.ink);
      ctx.restore();
    });
    return { w, h };
  }

  /* 3 · Anillo de progreso con porcentaje */
  function renderProgressRing(ctx, fx, lp, dur, pal) {
    const w = 320, h = 320, r = 110;
    const target = clamp(num(fx.value || '80'), 0, 100) / 100;
    const p = easeOutCubic(seg(lp, 0.25, Math.max(0.9, dur * 0.5))) * target;
    drawCardBase(ctx, -w / 2, -h / 2, w, h, 40, pal);
    ctx.save(); ctx.lineWidth = 20; ctx.lineCap = 'round';
    ctx.strokeStyle = pal.cardSoft; ctx.beginPath(); ctx.arc(0, -8, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = fx.badge === 'mal' ? pal.bad : pal.accent;
    ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(0, -8, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, p)); ctx.stroke();
    ctx.restore();
    txt(ctx, `${Math.round(p * 100)}%`, 0, -14, `900 64px ${TEXT_FONT}`, pal.ink);
    ctx.font = `800 15px ${TEXT_FONT}`;
    txt(ctx, fitText(ctx, String(fx.title || 'Completado').toUpperCase(), 180), 0, 34, `800 15px ${TEXT_FONT}`, pal.muted);
    if (fx.subtitle) { ctx.font = `700 16px ${TEXT_FONT}`; txt(ctx, fitText(ctx, fx.subtitle, w - 40), 0, h / 2 - 20, `700 16px ${TEXT_FONT}`, pal.ink); }
    return { w, h };
  }

  /* 4 · Buscador que se escribe solo + sugerencias */
  function renderSearchBar(ctx, fx, lp, dur, pal) {
    const q = String(fx.title || 'cómo conseguir más clientes');
    const sug = items(fx.subtitle, 3);
    const S = sug.length ? sug : [`${q} rápido`, `${q} sin anuncios`, `${q} en 2027`];
    const w = 440, h = 80 + S.length * 48, x = -w / 2, y = -h / 2;
    const n = clamp(Math.floor((lp - 0.3) / 0.06), 0, q.length);
    drawCardBase(ctx, x, y, w, 62, 31, pal);
    ctx.save(); ctx.strokeStyle = pal.muted; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x + 32, y + 29, 9, 0, Math.PI * 2); ctx.moveTo(x + 39, y + 36); ctx.lineTo(x + 46, y + 43); ctx.stroke(); ctx.restore();
    ctx.font = `700 19px ${TEXT_FONT}`;
    const shown = fitText(ctx, q.slice(0, n), w - 90) + (Math.floor(lp * 3) % 2 && n < q.length ? '|' : '');
    txt(ctx, shown, x + 60, y + 31, `700 19px ${TEXT_FONT}`, pal.ink, 'left');
    const after = 0.4 + q.length * 0.06;
    S.forEach((s, i) => fade(ctx, seg(lp, after + i * 0.18, 0.3), -10, () => {
      const ry = y + 74 + i * 48;
      ctx.fillStyle = pal.cardBg; roundRectPath(ctx, x + 10, ry, w - 20, 42, 12); ctx.fill();
      ctx.font = `700 16px ${TEXT_FONT}`;
      txt(ctx, '↗', x + 30, ry + 21, `800 16px ${TEXT_FONT}`, pal.accent);
      txt(ctx, fitText(ctx, s, w - 80), x + 52, ry + 22, `700 16px ${TEXT_FONT}`, pal.ink, 'left');
    }));
    return { w, h };
  }

  /* 5 · Publicación con reacciones que suben (genérica, sin marca) */
  function renderPostCard(ctx, fx, lp, dur, pal) {
    ctx.font = `700 19px ${TEXT_FONT}`;
    const lines = wrap(ctx, fx.title || 'Nadie te dice esto: el contenido que vende es el que responde dudas reales.', 370, 4);
    const w = 420, h = 132 + lines.length * 28, x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 22, pal);
    ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(x + 40, y + 40, 20, 0, Math.PI * 2); ctx.fill();
    txt(ctx, String(fx.badge || 'V').slice(0, 1).toUpperCase(), x + 40, y + 41, `900 18px ${TEXT_FONT}`, '#fff');
    txt(ctx, fitText(ctx, fx.subtitle || '@tucuenta', 280), x + 72, y + 40, `800 16px ${TEXT_FONT}`, pal.ink, 'left');
    lines.forEach((ln, k) => fade(ctx, seg(lp, 0.2 + k * 0.15, 0.3), 6, () => txt(ctx, ln, x + 22, y + 86 + k * 28, `700 19px ${TEXT_FONT}`, pal.ink, 'left')));
    const target = num(fx.value);
    const p = easeOutCubic(seg(lp, 0.9, Math.max(0.8, dur * 0.5)));
    const fy = y + h - 30;
    const heart = 1 + Math.max(0, Math.sin(lp * 9)) * 0.15 * (lp > 0.9 ? 1 : 0);
    ctx.save(); ctx.translate(x + 36, fy); ctx.scale(heart, heart); txt(ctx, '❤', 0, 0, `22px ${TEXT_FONT}`, pal.bad); ctx.restore();
    // Solo muestra cifras si el usuario cargó una real (valor); si no, «Me gusta» sin números
    txt(ctx, target ? formatEs(target * p) : 'Me gusta', x + 56, fy + 1, `800 16px ${TEXT_FONT}`, pal.ink, 'left');
    txt(ctx, '💬 Comentar   ↻ Compartir', x + w - 22, fy + 1, `700 15px ${TEXT_FONT}`, pal.muted, 'right');
    return { w, h };
  }

  /* 6 · Ticket que se imprime con ítems y total */
  function renderReceipt(ctx, fx, lp, dur, pal) {
    const rows = items(fx.subtitle, 5);
    const R = rows.length ? rows : ['Horas perdidas: muchas', 'Ideas sin usar: un montón', 'Posts sin respuesta: varios'];
    const w = 360, full = 120 + R.length * 36, x = -w / 2;
    const p = easeOutCubic(seg(lp, 0.15, Math.max(0.8, dur * 0.45)));
    const h = full * p, y = -full / 2;
    ctx.save();
    ctx.beginPath(); ctx.rect(x - 20, y - 10, w + 40, h + 20); ctx.clip();
    ctx.fillStyle = '#fbfaf6'; ctx.shadowColor = pal.shadow; ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + full);
    for (let i = 0; i <= 18; i++) ctx.lineTo(x + w - (i * w) / 18, y + full + (i % 2 ? -8 : 0));
    ctx.closePath(); ctx.fill(); ctx.shadowColor = 'transparent';
    const ink = '#1f1a16';
    txt(ctx, String(fx.title || 'LA CUENTA DE IMPROVISAR').toUpperCase(), 0, y + 30, `900 17px "Courier New",monospace`, ink);
    ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.moveTo(x + 20, y + 52); ctx.lineTo(x + w - 20, y + 52); ctx.stroke();
    R.forEach((r, i) => {
      const [a, b] = r.split(':');
      ctx.font = `700 15px "Courier New",monospace`;
      txt(ctx, fitText(ctx, a.trim(), w - 120), x + 22, y + 76 + i * 36, ctx.font, ink, 'left');
      if (b) txt(ctx, b.trim(), x + w - 22, y + 76 + i * 36, ctx.font, ink, 'right');
    });
    ctx.beginPath(); ctx.moveTo(x + 20, y + full - 48); ctx.lineTo(x + w - 20, y + full - 48); ctx.stroke(); ctx.setLineDash([]);
    txt(ctx, 'TOTAL', x + 22, y + full - 26, `900 18px "Courier New",monospace`, ink, 'left');
    txt(ctx, String(fx.value || 'DEMASIADO'), x + w - 22, y + full - 26, `900 18px "Courier New",monospace`, '#e5484d', 'right');
    ctx.restore();
    return { w, h: full };
  }

  /* 7 · Tragamonedas: la palabra gira y frena en el valor */
  function renderSlotWord(ctx, fx, lp, dur, pal) {
    const opts = items(fx.subtitle, 6);
    const pool = opts.length ? opts : ['Suerte', 'Talento', 'Dinero', 'Contactos'];
    const final = String(fx.value || 'Constancia');
    const w = 420, h = 200, x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 26, pal);
    txt(ctx, fitText((ctx.font = `800 17px ${TEXT_FONT}`, ctx), fx.title || 'El secreto no es...', w - 40), 0, y + 32, `800 17px ${TEXT_FONT}`, pal.muted);
    const stopAt = Math.max(1.2, dur * 0.55);
    const t = clamp(lp / stopAt, 0, 1), speed = (1 - easeOutCubic(t));
    const list = [...pool, final];
    const pos = t >= 1 ? list.length - 1 : (lp * 14 * speed + t * (list.length - 1)) % list.length;
    const i0 = Math.floor(pos), frac = pos - i0;
    ctx.save(); roundRectPath(ctx, x + 20, y + 58, w - 40, 110, 18); ctx.clip();
    ctx.fillStyle = pal.cardSoft; ctx.fillRect(x + 20, y + 58, w - 40, 110);
    [0, 1].forEach(k => {
      const word = list[(i0 + k) % list.length];
      const isFinal = t >= 1 && k === 0;
      ctx.font = `900 46px ${TEXT_FONT}`;
      txt(ctx, fitText(ctx, isFinal ? final.toUpperCase() : word.toUpperCase(), w - 70), 0, y + 113 + (k - frac) * 90, ctx.font, isFinal ? pal.accent : pal.ink);
    });
    ctx.restore();
    if (t >= 1) { const g = seg(lp, stopAt, 0.4); ctx.save(); ctx.globalAlpha *= 1 - g; ctx.strokeStyle = pal.accent; ctx.lineWidth = 4; roundRectPath(ctx, x + 20 - g * 14, y + 58 - g * 14, w - 40 + g * 28, 110 + g * 28, 22); ctx.stroke(); ctx.restore(); }
    return { w, h };
  }

  /* 8 · Cuenta regresiva circular */
  function renderCountdown(ctx, fx, lp, dur, pal) {
    const total = Math.max(1, Math.round(num(fx.value) || 3));
    const span = Math.max(0.5, (dur - 0.8) / total);
    const k = Math.floor(lp / span), local = (lp % span) / span;
    const w = 300, h = 320;
    txt(ctx, fitText((ctx.font = `900 22px ${TEXT_FONT}`, ctx), fx.title || 'Prestá atención en...', w + 60), 0, -h / 2 + 14, `900 22px ${TEXT_FONT}`, pal.ink);
    ctx.save(); ctx.translate(0, 20);
    ctx.fillStyle = pal.cardBg; ctx.shadowColor = pal.shadow; ctx.shadowBlur = 24;
    ctx.beginPath(); ctx.arc(0, 0, 110, 0, Math.PI * 2); ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = pal.accent; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 96, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - local)); ctx.stroke();
    const n = total - k;
    const label = n > 0 ? String(n) : String(fx.subtitle || '¡YA!');
    const sc = 1.4 - 0.4 * easeOutBack(clamp(local * 3, 0, 1));
    ctx.scale(sc, sc);
    ctx.font = `900 ${n > 0 ? 92 : 44}px ${TEXT_FONT}`;
    txt(ctx, fitText(ctx, label, 170), 0, 4, ctx.font, n > 0 ? pal.ink : pal.accent);
    ctx.restore();
    return { w, h };
  }

  /* 9 · Carrera de barras horizontales ("Etiqueta: valor" separados por |) */
  function renderBarRace(ctx, fx, lp, dur, pal) {
    const raw = items(fx.subtitle, 5);
    const rows = (raw.length ? raw : ['Reels: 80', 'Carruseles: 55', 'Historias: 30', 'Posts fijos: 15']).map(r => { const [a, b] = r.split(':'); return { a: a.trim(), v: num(b) }; });
    const max = Math.max(1, ...rows.map(r => r.v));
    const w = 440, h = 70 + rows.length * 54, x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 22, pal);
    header(ctx, x, y, w, fx.title || 'Qué rinde más', pal);
    rows.forEach((r, i) => {
      const p = easeOutCubic(seg(lp, 0.4 + i * 0.15, Math.max(0.8, dur * 0.4)));
      const ry = y + 62 + i * 54, bw = (w - 150) * (r.v / max) * p;
      ctx.font = `800 14px ${TEXT_FONT}`;
      txt(ctx, fitText(ctx, r.a, 100), x + 18, ry + 17, ctx.font, pal.ink, 'left');
      ctx.fillStyle = pal.cardSoft; roundRectPath(ctx, x + 124, ry + 4, w - 150, 26, 13); ctx.fill();
      ctx.fillStyle = i === 0 ? pal.accent : pal.muted; roundRectPath(ctx, x + 124, ry + 4, Math.max(26, bw), 26, 13); ctx.fill();
      txt(ctx, formatEs(r.v * p), x + 124 + Math.max(26, bw) - 10, ry + 18, `900 13px ${TEXT_FONT}`, '#fff', 'right');
    });
    return { w, h };
  }

  /* 10 · Raspadita: la capa plateada se raspa y aparece el valor */
  function renderScratch(ctx, fx, lp, dur, pal) {
    const w = 400, h = 220, x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 24, pal);
    txt(ctx, fitText((ctx.font = `800 16px ${TEXT_FONT}`, ctx), String(fx.title || 'Raspá y descubrí').toUpperCase(), w - 40), 0, y + 30, ctx.font, pal.muted);
    const ax = x + 24, ay = y + 56, aw = w - 48, ah = 130;
    ctx.font = `900 50px ${TEXT_FONT}`;
    txt(ctx, fitText(ctx, String(fx.value || 'TU REGALO'), aw - 20), 0, ay + ah / 2, ctx.font, pal.accent);
    const p = seg(lp, 0.5, Math.max(1, dur * 0.5));
    ctx.save();
    roundRectPath(ctx, ax, ay, aw, ah, 16); ctx.clip();
    const g = ctx.createLinearGradient(ax, ay, ax + aw, ay + ah);
    g.addColorStop(0, '#b8bcc6'); g.addColorStop(0.5, '#eef0f4'); g.addColorStop(1, '#9aa0ab');
    ctx.fillStyle = g; ctx.fillRect(ax, ay, aw, ah);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = 46; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    const steps = Math.floor(p * 60);
    for (let i = 0; i <= steps; i++) {
      const t = i / 60, px = ax + 20 + (aw - 40) * (0.5 + 0.5 * Math.sin(t * Math.PI * 7)), py = ay + 10 + (ah - 20) * t;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.stroke();
    if (p >= 1) ctx.fillRect(ax, ay, aw, ah);
    ctx.restore();
    if (p > 0 && p < 1) txt(ctx, '🪙', ax + 20 + (aw - 40) * (0.5 + 0.5 * Math.sin(p * Math.PI * 7)), ay + 10 + (ah - 20) * p, `34px ${TEXT_FONT}`, pal.ink);
    return { w, h };
  }

  /* 11 · Notas adhesivas que caen y se pegan */
  function renderStickyNotes(ctx, fx, lp, dur, pal) {
    const notes = items(fx.subtitle, 4);
    const N = notes.length ? notes : ['Grabar 3 reels', 'Responder DMs', 'Publicar a las 19 h'];
    const cols = ['#fde68a', '#fbcfe8', '#bbf7d0', '#bfdbfe'];
    const sz = 150, w = 420, h = N.length > 2 ? 360 : 200;
    if (fx.title) txt(ctx, fitText((ctx.font = `900 24px ${TEXT_FONT}`, ctx), fx.title, w), 0, -h / 2 + 4, ctx.font, pal.ink);
    N.forEach((n, i) => {
      const p = seg(lp, 0.25 + i * 0.35, 0.45);
      if (p <= 0) return;
      const cx = (i % 2 ? 1 : -1) * 92, cy = -h / 2 + 40 + Math.floor(i / 2) * 165 + sz / 2;
      const rot = ((i * 37) % 11 - 5) * 0.012 + (1 - easeOutBack(p)) * 0.4;
      ctx.save(); ctx.translate(cx, cy - (1 - easeOutCubic(p)) * 120); ctx.rotate(rot);
      ctx.globalAlpha *= clamp(p * 2, 0, 1);
      ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 8;
      ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(-28, -sz / 2 - 8, 56, 18);
      ctx.font = `700 19px "Comic Sans MS","Segoe Print",${TEXT_FONT}`;
      const ls = wrap(ctx, n, sz - 24, 4);
      ls.forEach((ln, k) => txt(ctx, ln, 0, (k - (ls.length - 1) / 2) * 24, ctx.font, '#1f1a16'));
      ctx.restore();
    });
    return { w, h };
  }

  /* 12 · Pregunta y respuesta: el "?" gira y se revela la respuesta */
  function renderQaCard(ctx, fx, lp, dur, pal) {
    ctx.font = `900 24px ${TEXT_FONT}`;
    const q = wrap(ctx, fx.title || '¿Cuántas veces hay que publicar por semana?', 360, 3);
    ctx.font = `700 19px ${TEXT_FONT}`;
    const a = wrap(ctx, fx.subtitle || 'Las que puedas sostener. 3 bien hechas le ganan a 7 apuradas.', 360, 3);
    const w = 420, h = 110 + q.length * 30 + a.length * 26 + 30, x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 24, pal);
    ctx.save(); ctx.translate(x + w - 46, y + 44); ctx.rotate(Math.sin(lp * 3) * 0.15);
    ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill();
    txt(ctx, '?', 0, 2, `900 28px ${TEXT_FONT}`, '#fff'); ctx.restore();
    txt(ctx, String(fx.badge || 'PREGUNTA FRECUENTE'), x + 24, y + 36, `900 13px ${TEXT_FONT}`, pal.accent, 'left');
    q.forEach((ln, k) => txt(ctx, ln, x + 24, y + 76 + k * 30, `900 24px ${TEXT_FONT}`, pal.ink, 'left'));
    const ay = y + 86 + q.length * 30;
    const p = seg(lp, Math.max(1, dur * 0.38), 0.45);
    fade(ctx, p, 12, () => {
      ctx.fillStyle = pal.cardSoft; roundRectPath(ctx, x + 14, ay, w - 28, a.length * 26 + 26, 16); ctx.fill();
      ctx.fillStyle = pal.good; ctx.fillRect(x + 14, ay + 10, 4, a.length * 26 + 6);
      a.forEach((ln, k) => txt(ctx, ln, x + 32, ay + 25 + k * 26, `700 19px ${TEXT_FONT}`, pal.ink, 'left'));
    });
    return { w, h };
  }

  /* 13 · Ventana de error del sistema ("No hagas esto") */
  function renderErrorDialog(ctx, fx, lp, dur, pal) {
    const w = 420, h = 230, x = -w / 2, y = -h / 2;
    const p = seg(lp, 0.1, 0.3);
    const shake = lp > 0.35 && lp < 0.75 ? Math.sin(lp * 80) * 7 * (0.75 - lp) * 2.5 : 0;
    ctx.save(); ctx.translate(shake, 0); ctx.scale(0.9 + 0.1 * easeOutBack(p), 0.9 + 0.1 * easeOutBack(p));
    drawCardBase(ctx, x, y, w, h, 14, pal);
    ctx.fillStyle = pal.bad; roundRectPath(ctx, x, y, w, 40, 14); ctx.fill(); ctx.fillRect(x, y + 24, w, 16);
    txt(ctx, fitText((ctx.font = `800 15px ${TEXT_FONT}`, ctx), fx.badge || 'Error crítico', w - 80), x + 18, y + 21, ctx.font, '#fff', 'left');
    txt(ctx, '✕', x + w - 22, y + 21, `900 16px ${TEXT_FONT}`, '#fff');
    txt(ctx, '⚠️', x + 50, y + 100, `44px ${TEXT_FONT}`, pal.ink);
    ctx.font = `800 20px ${TEXT_FONT}`;
    wrap(ctx, fx.title || 'Estás publicando sin estrategia', w - 130, 2).forEach((ln, k) => txt(ctx, ln, x + 100, y + 84 + k * 26, `800 20px ${TEXT_FONT}`, pal.ink, 'left'));
    ctx.font = `600 15px ${TEXT_FONT}`;
    if (fx.subtitle) txt(ctx, fitText(ctx, fx.subtitle, w - 130), x + 100, y + 146, ctx.font, pal.muted, 'left');
    const bp = seg(lp, 0.9, 0.3);
    const press = lp > 1.6 && lp < 1.8 ? 0.94 : 1;
    fade(ctx, bp, 8, () => {
      ctx.save(); ctx.translate(x + w - 100, y + h - 36); ctx.scale(press, press);
      ctx.fillStyle = pal.accent; roundRectPath(ctx, -80, -20, 160, 40, 12); ctx.fill();
      txt(ctx, fitText((ctx.font = `800 15px ${TEXT_FONT}`, ctx), fx.value || 'Arreglarlo', 140), 0, 1, ctx.font, '#fff'); ctx.restore();
    });
    ctx.restore();
    return { w, h };
  }

  /* 14 · Resaltador: frase con la palabra clave marcada a mano */
  function renderHighlighter(ctx, fx, lp, dur, pal) {
    const phrase = String(fx.title || 'Lo que te hace vender es la confianza, no el precio');
    const key = String(fx.value || 'la confianza').toLowerCase();
    ctx.font = `900 34px ${TEXT_FONT}`;
    const lines = wrap(ctx, phrase, 420, 4), lh = 50;
    const w = 460, h = lines.length * lh + 20, y0 = -h / 2 + 30;
    const p = seg(lp, 0.5, Math.max(0.6, dur * 0.3));
    lines.forEach((ln, k) => {
      const ly = y0 + k * lh, lw = ctx.measureText(ln).width, lx = -lw / 2;
      const ix = ln.toLowerCase().indexOf(key);
      if (ix >= 0 || (key && key.split(' ').some(wd => wd.length > 3 && ln.toLowerCase().includes(wd)))) {
        const start = ix >= 0 ? ix : ln.toLowerCase().indexOf(key.split(' ').find(wd => wd.length > 3 && ln.toLowerCase().includes(wd)));
        const end = ix >= 0 ? ix + key.length : ln.length;
        const hx = lx + ctx.measureText(ln.slice(0, start)).width - 6;
        const hw = ctx.measureText(ln.slice(start, end)).width + 12;
        ctx.save(); ctx.fillStyle = pal.accent; ctx.globalAlpha *= 0.85;
        ctx.beginPath(); ctx.moveTo(hx, ly - 16); ctx.lineTo(hx + hw * p, ly - 19); ctx.lineTo(hx + hw * p + 4, ly + 18); ctx.lineTo(hx - 3, ly + 20); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.72)'; ctx.shadowBlur = 12; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineJoin = 'round';
      ctx.font = `900 34px ${TEXT_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.strokeText(ln, 0, ly);
      txt(ctx, ln, 0, ly, `900 34px ${TEXT_FONT}`, '#f8fafc'); ctx.restore();
    });
    return { w, h };
  }

  /* 15 · Barra de carga que llega a 100 % y tilda */
  function renderLoadingBar(ctx, fx, lp, dur, pal) {
    const w = 420, h = 150, x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 22, pal);
    const p = clamp(easeOutCubic(seg(lp, 0.25, Math.max(1, dur * 0.6))) + Math.sin(lp * 20) * 0.004, 0, 1);
    const done = p >= 0.999;
    txt(ctx, fitText((ctx.font = `800 18px ${TEXT_FONT}`, ctx), done ? (fx.value || 'Listo ✓') : (fx.title || 'Cargando tu próximo reel viral...'), w - 110), x + 22, y + 40, ctx.font, done ? pal.good : pal.ink, 'left');
    txt(ctx, `${Math.round(p * 100)}%`, x + w - 22, y + 40, `900 20px ${TEXT_FONT}`, pal.accent, 'right');
    ctx.fillStyle = pal.cardSoft; roundRectPath(ctx, x + 22, y + 70, w - 44, 26, 13); ctx.fill();
    ctx.save(); roundRectPath(ctx, x + 22, y + 70, Math.max(26, (w - 44) * p), 26, 13); ctx.clip();
    ctx.fillStyle = done ? pal.good : pal.accent; ctx.fillRect(x + 22, y + 70, w - 44, 26);
    ctx.globalAlpha *= 0.25; ctx.fillStyle = '#fff';
    for (let s = -2; s < 22; s++) { const sx = x + 22 + s * 24 + ((lp * 60) % 24); ctx.beginPath(); ctx.moveTo(sx, y + 96); ctx.lineTo(sx + 12, y + 70); ctx.lineTo(sx + 24, y + 70); ctx.lineTo(sx + 12, y + 96); ctx.fill(); }
    ctx.restore();
    if (fx.subtitle) txt(ctx, fitText((ctx.font = `600 14px ${TEXT_FONT}`, ctx), fx.subtitle, w - 44), x + 22, y + 122, ctx.font, pal.muted, 'left');
    return { w, h };
  }

  /* 16 · Tip con lamparita que se enciende */
  function renderTipBulb(ctx, fx, lp, dur, pal) {
    ctx.font = `800 21px ${TEXT_FONT}`;
    const lines = wrap(ctx, fx.title || 'Grabá 5 ganchos distintos para el mismo video y quedate con el que más retiene.', 300, 4);
    const w = 430, h = Math.max(170, 70 + lines.length * 30), x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 24, pal);
    const on = seg(lp, 0.45, 0.25), flick = lp < 0.7 && Math.floor(lp * 30) % 3 === 0 ? 0.3 : 1;
    ctx.save(); ctx.translate(x + 58, y + h / 2);
    if (on > 0) { const g = ctx.createRadialGradient(0, -6, 4, 0, -6, 70); g.addColorStop(0, `rgba(253,224,71,${0.55 * on * flick})`); g.addColorStop(1, 'rgba(253,224,71,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -6, 70, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha *= 0.35 + 0.65 * on * flick;
    txt(ctx, '💡', 0, 0, `52px ${TEXT_FONT}`, pal.ink); ctx.restore();
    txt(ctx, String(fx.badge || `TIP #${fx.value || 1}`).toUpperCase(), x + 110, y + h / 2 - lines.length * 15 - 14, `900 14px ${TEXT_FONT}`, pal.accent, 'left');
    lines.forEach((ln, k) => fade(ctx, seg(lp, 0.6 + k * 0.15, 0.3), 8, () => txt(ctx, ln, x + 110, y + h / 2 - lines.length * 15 + 16 + k * 30, `800 21px ${TEXT_FONT}`, pal.ink, 'left')));
    return { w, h };
  }

  /* 17 · Racha: grilla de días que se van marcando */
  function renderStreakGrid(ctx, fx, lp, dur, pal) {
    const days = clamp(Math.round(num(fx.value) || 21), 5, 35);
    const cols = 7, rows = Math.ceil(days / cols), cell = 46, gap = 8;
    const w = cols * (cell + gap) + 32, h = 80 + rows * (cell + gap) + 10, x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 22, pal);
    const per = Math.max(0.03, (dur * 0.6) / days);
    const marked = clamp(Math.floor((lp - 0.3) / per), 0, days);
    header(ctx, x, y, w, fx.title || 'Racha de publicación', pal, `🔥 ${marked}`);
    for (let i = 0; i < days; i++) {
      const cx = x + 16 + (i % cols) * (cell + gap), cy = y + 62 + Math.floor(i / cols) * (cell + gap);
      const on = i < marked, pop = on ? easeOutBack(seg(lp, 0.3 + i * per, 0.2)) : 1;
      ctx.save(); ctx.translate(cx + cell / 2, cy + cell / 2); ctx.scale(pop, pop);
      ctx.fillStyle = on ? pal.accent : pal.cardSoft; roundRectPath(ctx, -cell / 2, -cell / 2, cell, cell, 10); ctx.fill();
      txt(ctx, on ? '✓' : String(i + 1), 0, 1, `800 ${on ? 20 : 13}px ${TEXT_FONT}`, on ? '#fff' : pal.muted);
      ctx.restore();
    }
    return { w, h };
  }

  /* 18 · Ecuación: A + B = resultado (chips que se suman) */
  function renderEquation(ctx, fx, lp, dur, pal) {
    const parts = items(fx.subtitle, 3);
    const P = parts.length >= 2 ? parts : ['Gancho', 'Valor', 'CTA'];
    const res = String(fx.value || 'Ventas');
    const all = [];
    P.forEach((p, i) => { all.push({ t: p, k: 'chip' }); if (i < P.length - 1) all.push({ t: '+', k: 'op' }); });
    all.push({ t: '=', k: 'op' }, { t: res, k: 'res' });
    const w = 460, rowH = 58, h = (fx.title ? 50 : 0) + all.length * 0 + rowH * 2 + 70, y0 = -h / 2 + (fx.title ? 50 : 0);
    if (fx.title) txt(ctx, fitText((ctx.font = `900 24px ${TEXT_FONT}`, ctx), fx.title, w), 0, -h / 2 + 18, ctx.font, pal.ink);
    ctx.font = `800 18px ${TEXT_FONT}`;
    const chipsW = P.map(p => Math.min(150, ctx.measureText(p).width + 34));
    const rowW = chipsW.reduce((a, b) => a + b, 0) + (P.length - 1) * 36;
    let cx = -rowW / 2, step = 0;
    P.forEach((p, i) => {
      const pp = seg(lp, 0.2 + step * 0.3, 0.35); step++;
      fade(ctx, pp, 14, () => { drawCardBase(ctx, cx, y0, chipsW[i], rowH, 16, pal); txt(ctx, fitText((ctx.font = `800 18px ${TEXT_FONT}`, ctx), p, chipsW[i] - 16), cx + chipsW[i] / 2, y0 + rowH / 2, ctx.font, pal.ink); });
      cx += chipsW[i];
      if (i < P.length - 1) { fade(ctx, seg(lp, 0.35 + i * 0.3, 0.3), 0, () => txt(ctx, '+', cx + 18, y0 + rowH / 2, `900 30px ${TEXT_FONT}`, pal.accent)); cx += 36; }
    });
    const rp = seg(lp, 0.3 + P.length * 0.3, 0.45);
    fade(ctx, rp, 0, () => {
      txt(ctx, '=', 0, y0 + rowH + 26, `900 34px ${TEXT_FONT}`, pal.accent);
      ctx.save(); ctx.translate(0, y0 + rowH + 52 + rowH / 2); const s = easeOutBack(rp); ctx.scale(s, s);
      ctx.font = `900 30px ${TEXT_FONT}`; const rw = Math.min(w, ctx.measureText(res).width + 60);
      ctx.fillStyle = pal.accent; ctx.shadowColor = pal.accent; ctx.shadowBlur = 20; roundRectPath(ctx, -rw / 2, -rowH / 2, rw, rowH, 20); ctx.fill(); ctx.shadowColor = 'transparent';
      txt(ctx, fitText(ctx, res.toUpperCase(), rw - 30), 0, 2, ctx.font, '#fff'); ctx.restore();
    });
    return { w, h: h + 30 };
  }

  /* 19 · Pin en el mapa (negocio local): el pin cae y rebota */
  function renderMapPin(ctx, fx, lp, dur, pal) {
    const w = 420, h = 280, x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 24, pal);
    ctx.save(); roundRectPath(ctx, x + 10, y + 10, w - 20, 180, 18); ctx.clip();
    ctx.fillStyle = pal.cardSoft; ctx.fillRect(x, y, w, 200);
    ctx.strokeStyle = 'rgba(127,127,127,0.35)'; ctx.lineWidth = 10;
    [[x, y + 70, x + w, y + 110], [x + 120, y, x + 170, y + 200], [x + 300, y, x + 260, y + 200]].forEach(([a, b, c, d]) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); });
    ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, y + 160); ctx.quadraticCurveTo(x + 200, y + 120, x + w, y + 170); ctx.stroke();
    const p = seg(lp, 0.3, 0.55), bounce = p < 1 ? (1 - easeOutBack(p)) * -140 : 0;
    const ring = seg(lp, 0.85, 0.9);
    ctx.globalAlpha *= 1 - ring; ctx.strokeStyle = pal.accent; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, y + 120, 12 + ring * 50, 5 + ring * 18, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.translate(0, y + 120 + bounce);
    ctx.fillStyle = pal.accent; ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(0, -42, 22, Math.PI * 0.82, Math.PI * 0.18); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, -42, 8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    fade(ctx, seg(lp, 0.9, 0.4), 10, () => {
      txt(ctx, fitText((ctx.font = `900 22px ${TEXT_FONT}`, ctx), fx.title || 'Te esperamos acá', w - 40), x + 22, y + 220, ctx.font, pal.ink, 'left');
      txt(ctx, fitText((ctx.font = `600 15px ${TEXT_FONT}`, ctx), fx.subtitle || 'Tu dirección · Abierto hoy', w - 40), x + 22, y + 252, ctx.font, pal.muted, 'left');
    });
    return { w, h };
  }

  /* 20 · Medidor tipo velocímetro con aguja */
  function renderGauge(ctx, fx, lp, dur, pal) {
    const w = 380, h = 260, r = 130;
    const target = clamp(num(fx.value || '85'), 0, 100) / 100;
    const p = easeOutBack(seg(lp, 0.3, Math.max(1, dur * 0.5))) * target;
    drawCardBase(ctx, -w / 2, -h / 2, w, h, 26, pal);
    const cy = h / 2 - 70;
    ctx.save(); ctx.lineWidth = 22;
    [[pal.bad, 0, 0.33], ['#f59e0b', 0.33, 0.66], [pal.good, 0.66, 1]].forEach(([c, a, b]) => { ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(0, cy, r - 20, Math.PI + Math.PI * a + 0.02, Math.PI + Math.PI * b - 0.02); ctx.stroke(); });
    const ang = Math.PI + Math.PI * clamp(p, 0, 1.02) + Math.sin(lp * 18) * 0.01;
    ctx.strokeStyle = pal.ink; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(Math.cos(ang) * (r - 34), cy + Math.sin(ang) * (r - 34)); ctx.stroke();
    ctx.fillStyle = pal.ink; ctx.beginPath(); ctx.arc(0, cy, 11, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    txt(ctx, fitText((ctx.font = `800 15px ${TEXT_FONT}`, ctx), String(fx.title || 'Nivel de impacto').toUpperCase(), w - 40), 0, -h / 2 + 26, ctx.font, pal.muted);
    txt(ctx, fitText((ctx.font = `900 24px ${TEXT_FONT}`, ctx), fx.subtitle || `${Math.round(clamp(p, 0, 1) * 100)}%`, w - 40), 0, cy + 42, ctx.font, pal.ink);
    return { w, h };
  }

  const WIDGETS = [
    { id: 'ms-list', icon: '🤯', label: 'Lista de problemas', desc: 'Tarjeta con ✕ que entran una por una (ítems en el subtítulo separados por |)', render: renderList, defaultY: 0.42, defaultDur: 4, defaults: { title: 'Lo que pasa hoy', subtitle: 'Publicás sin estrategia | Cada reel te lleva horas | No sabés qué funciona', theme: 'dark' } },
    { id: 'ms-checklist', icon: '✅', label: 'Checklist que se tilda', desc: 'Ítems que se van tildando con contador (subtítulo separado por |)', render: renderChecklist, defaultY: 0.42, defaultDur: 4.4, defaults: { title: 'En 3 pasos', subtitle: 'Definí 1 objetivo | Hacé los reels en lote | Medí lo que importa', theme: 'dark' } },
    { id: 'ms-counter', icon: '🔢', label: 'Contador de dato', desc: 'Número grande que sube hasta el valor (usá solo cifras reales)', render: renderCounter, defaultY: 0.36, defaultDur: 3.4, defaults: { title: 'Horas por semana', value: '12 h', subtitle: '', theme: 'dark' } },
    { id: 'ms-poll', icon: '🗳️', label: 'Encuesta', desc: 'Pregunta con opciones que se llenan (opciones en el subtítulo con |)', render: renderPoll, defaultY: 0.44, defaultDur: 3.6, defaults: { title: '¿Cuál te frena más?', subtitle: 'Falta de tiempo | Falta de orden', theme: 'dark' } },
    { id: 'ms-versus', icon: '⚖️', label: 'Antes vs. después', desc: 'Dos tarjetas: antes (subtítulo) y después (valor), ítems con |', render: renderVersus, defaultY: 0.42, defaultDur: 4.4, defaults: { title: 'Antes', badge: 'Después', subtitle: 'Improvisás cada día | Sin métricas', value: 'Calendario semanal | Decisiones con datos', theme: 'dark' } },
    { id: 'ms-stamp', icon: '🟩', label: 'Sello de impacto', desc: 'Palabra que golpea como sello con temblor', render: renderStamp, defaultY: 0.4, defaultDur: 2.6, defaults: { title: 'Solución', subtitle: 'y no requiere más tiempo', theme: 'dark' } },
    { id: 'ms-quote', icon: '💬', label: 'Cita clave', desc: 'Frase destacada con comillas grandes', render: renderQuote, defaultY: 0.42, defaultDur: 4, defaults: { title: 'El problema no es la falta de ganas, sino trabajar sin un sistema claro.', badge: 'EL DETALLE CLAVE', theme: 'dark' } },
    { id: 'ms-keyword-cta', icon: '👇', label: 'Comentá PALABRA', desc: 'Llamado a comentar con la palabra clave y un comentario que se escribe solo', render: renderKeywordCta, defaultY: 0.6, defaultDur: 3.6, defaults: { title: 'Comentá', value: 'GUIA', subtitle: 'y te lo mando por mensaje', theme: 'dark' } },
    { id: 'ms-steps', icon: '🚀', label: 'Pasos en zigzag', desc: 'Chips numerados que entran alternando lados (pasos en el subtítulo con |)', render: renderSteps, defaultY: 0.44, defaultDur: 4, defaults: { title: 'Así se hace', subtitle: 'Detectá el problema | Ordená el proceso | Medí el resultado', theme: 'dark' } },
    { id: 'ms-myth-fact', icon: '🙅', label: 'Mito vs. realidad', desc: 'El mito (título) se tacha y la tarjeta gira a la realidad (subtítulo)', render: renderMythFact, defaultY: 0.42, defaultDur: 4.2, defaults: { title: 'Necesitás publicar todos los días.', subtitle: 'Lo que funciona es la constancia con un sistema.', badge: 'REALIDAD', theme: 'dark' } },
    { id: 'ms-podium', icon: '🏆', label: 'Podio top 3', desc: 'Tres barras que suben con medallas (subtítulo: 1.º | 2.º | 3.º)', render: renderPodium, defaultY: 0.46, defaultDur: 3.8, defaults: { title: 'Lo que más funciona', subtitle: 'Reels cortos | Carruseles | Historias', theme: 'dark' } },
    { id: 'ms-progress-ring', icon: '⭕', label: 'Anillo de progreso', desc: 'Porcentaje que llena un anillo (valor = %)', render: renderProgressRing, defaultY: 0.4, defaultDur: 3.4, defaults: { title: 'Completado', value: '80', subtitle: '', theme: 'dark' } },
    { id: 'ms-search-bar', icon: '🔎', label: 'Buscador que se escribe', desc: 'La búsqueda se tipea sola y aparecen sugerencias (subtítulo con |)', render: renderSearchBar, defaultY: 0.38, defaultDur: 4.4, defaults: { title: 'cómo conseguir más clientes', subtitle: '', theme: 'dark' } },
    { id: 'ms-post-card', icon: '📝', label: 'Publicación con likes', desc: 'Post genérico con texto y reacciones que suben (valor = likes)', render: renderPostCard, defaultY: 0.42, defaultDur: 4, defaults: { title: 'Nadie te dice esto: el contenido que vende es el que responde dudas reales.', subtitle: '@tucuenta', value: '', badge: 'V', theme: 'dark' } },
    { id: 'ms-receipt', icon: '🧾', label: 'Ticket que se imprime', desc: 'Ticket con ítems «concepto: monto» separados por | y total (valor)', render: renderReceipt, defaultY: 0.42, defaultDur: 4.2, defaults: { title: 'La cuenta de improvisar', subtitle: 'Horas perdidas: muchas | Ideas sin usar: un montón | Posts sin respuesta: varios', value: 'DEMASIADO', theme: 'cream' } },
    { id: 'ms-slot-word', icon: '🎰', label: 'Tragamonedas de palabras', desc: 'Las palabras giran (subtítulo con |) y frenan en la respuesta (valor)', render: renderSlotWord, defaultY: 0.4, defaultDur: 3.6, defaults: { title: 'El secreto no es...', subtitle: 'Suerte | Talento | Dinero | Contactos', value: 'Constancia', theme: 'dark' } },
    { id: 'ms-countdown', icon: '⏱️', label: 'Cuenta regresiva', desc: 'Números que bajan en un reloj circular (valor = desde) y cierre (subtítulo)', render: renderCountdown, defaultY: 0.42, defaultDur: 3.6, defaults: { title: 'Prestá atención en...', value: '3', subtitle: '¡YA!', theme: 'dark' } },
    { id: 'ms-bar-race', icon: '📊', label: 'Barras comparativas', desc: 'Barras horizontales «Etiqueta: número» separadas por | que crecen', render: renderBarRace, defaultY: 0.42, defaultDur: 4, defaults: { title: 'Qué rinde más', subtitle: 'Reels: 80 | Carruseles: 55 | Historias: 30 | Posts fijos: 15', theme: 'dark' } },
    { id: 'ms-scratch', icon: '🪙', label: 'Raspadita', desc: 'Una capa plateada se raspa y revela el valor', render: renderScratch, defaultY: 0.42, defaultDur: 3.8, defaults: { title: 'Raspá y descubrí', value: 'TU REGALO', theme: 'dark' } },
    { id: 'ms-sticky-notes', icon: '🗒️', label: 'Notas adhesivas', desc: 'Post-its que caen y se pegan (subtítulo con |, hasta 4)', render: renderStickyNotes, defaultY: 0.44, defaultDur: 4, defaults: { title: 'Mi semana', subtitle: 'Grabar 3 reels | Responder DMs | Publicar 19 h | Medir', theme: 'dark' } },
    { id: 'ms-qa-card', icon: '❓', label: 'Pregunta y respuesta', desc: 'Pregunta (título) y la respuesta (subtítulo) que aparece después', render: renderQaCard, defaultY: 0.42, defaultDur: 4.4, defaults: { title: '¿Cuántas veces hay que publicar por semana?', subtitle: 'Las que puedas sostener. 3 bien hechas le ganan a 7 apuradas.', badge: 'PREGUNTA FRECUENTE', theme: 'dark' } },
    { id: 'ms-error-dialog', icon: '⚠️', label: 'Ventana de error', desc: 'Alerta del sistema que tiembla, con botón (valor) para arreglarlo', render: renderErrorDialog, defaultY: 0.4, defaultDur: 3.6, defaults: { title: 'Estás publicando sin estrategia', subtitle: 'Esto te cuesta alcance', badge: 'Error crítico', value: 'Arreglarlo', theme: 'cream' } },
    { id: 'ms-highlighter', icon: '🖍️', label: 'Frase resaltada', desc: 'Frase grande con la palabra clave (valor) pintada con resaltador', noCard: true, render: renderHighlighter, defaultY: 0.4, defaultDur: 3.4, defaults: { title: 'Lo que te hace vender es la confianza, no el precio', value: 'la confianza', theme: 'dark' } },
    { id: 'ms-loading-bar', icon: '⏳', label: 'Barra de carga', desc: 'Barra que llega al 100 % y cambia al texto final (valor)', render: renderLoadingBar, defaultY: 0.4, defaultDur: 3.6, defaults: { title: 'Cargando tu próximo reel viral...', value: 'Listo ✓', subtitle: '', theme: 'dark' } },
    { id: 'ms-tip-bulb', icon: '💡', label: 'Tip con lamparita', desc: 'Tip (título) con una lamparita que se enciende; valor = número de tip', render: renderTipBulb, defaultY: 0.42, defaultDur: 4, defaults: { title: 'Grabá 5 ganchos distintos para el mismo video y quedate con el que más retiene.', value: '1', badge: 'TIP #1', theme: 'dark' } },
    { id: 'ms-streak-grid', icon: '🔥', label: 'Racha de días', desc: 'Grilla de días que se van tildando (valor = cantidad de días)', render: renderStreakGrid, defaultY: 0.42, defaultDur: 4, defaults: { title: 'Racha de publicación', value: '21', theme: 'dark' } },
    { id: 'ms-equation', icon: '➕', label: 'Fórmula A + B = C', desc: 'Chips que se suman (subtítulo con |) y dan el resultado (valor)', render: renderEquation, defaultY: 0.42, defaultDur: 3.8, defaults: { title: 'La fórmula', subtitle: 'Gancho | Valor | CTA', value: 'Ventas', theme: 'dark' } },
    { id: 'ms-map-pin', icon: '📍', label: 'Pin en el mapa', desc: 'Pin que cae sobre un mapa con nombre (título) y dirección (subtítulo)', render: renderMapPin, defaultY: 0.44, defaultDur: 3.6, defaults: { title: 'Te esperamos acá', subtitle: 'Tu dirección · Abierto hoy', theme: 'dark' } },
    { id: 'ms-gauge', icon: '🎚️', label: 'Medidor con aguja', desc: 'Velocímetro rojo/amarillo/verde que sube al valor (%)', render: renderGauge, defaultY: 0.42, defaultDur: 3.4, defaults: { title: 'Nivel de impacto', value: '85', subtitle: '', theme: 'dark' } }
  ];
  WIDGETS.forEach(w => FX.registerWidget({ ...w, category: 'Motion Studio', motionScene: true, defaultX: 0.5, defaultScale: 1 }));
})();
