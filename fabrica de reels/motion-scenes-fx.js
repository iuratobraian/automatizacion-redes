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

  const WIDGETS = [
    { id: 'ms-list', icon: '🤯', label: 'Lista de problemas', desc: 'Tarjeta con ✕ que entran una por una (ítems en el subtítulo separados por |)', render: renderList, defaultY: 0.42, defaultDur: 4, defaults: { title: 'Lo que pasa hoy', subtitle: 'Publicás sin estrategia | Cada reel te lleva horas | No sabés qué funciona', theme: 'dark' } },
    { id: 'ms-checklist', icon: '✅', label: 'Checklist que se tilda', desc: 'Ítems que se van tildando con contador (subtítulo separado por |)', render: renderChecklist, defaultY: 0.42, defaultDur: 4.4, defaults: { title: 'En 3 pasos', subtitle: 'Definí 1 objetivo | Hacé los reels en lote | Medí lo que importa', theme: 'dark' } },
    { id: 'ms-counter', icon: '🔢', label: 'Contador de dato', desc: 'Número grande que sube hasta el valor (usá solo cifras reales)', render: renderCounter, defaultY: 0.36, defaultDur: 3.4, defaults: { title: 'Horas por semana', value: '12 h', subtitle: '', theme: 'dark' } },
    { id: 'ms-poll', icon: '🗳️', label: 'Encuesta', desc: 'Pregunta con opciones que se llenan (opciones en el subtítulo con |)', render: renderPoll, defaultY: 0.44, defaultDur: 3.6, defaults: { title: '¿Cuál te frena más?', subtitle: 'Falta de tiempo | Falta de orden', theme: 'dark' } },
    { id: 'ms-versus', icon: '⚖️', label: 'Antes vs. después', desc: 'Dos tarjetas: antes (subtítulo) y después (valor), ítems con |', render: renderVersus, defaultY: 0.42, defaultDur: 4.4, defaults: { title: 'Antes', badge: 'Después', subtitle: 'Improvisás cada día | Sin métricas', value: 'Calendario semanal | Decisiones con datos', theme: 'dark' } },
    { id: 'ms-stamp', icon: '🟩', label: 'Sello de impacto', desc: 'Palabra que golpea como sello con temblor', render: renderStamp, defaultY: 0.4, defaultDur: 2.6, defaults: { title: 'Solución', subtitle: 'y no requiere más tiempo', theme: 'dark' } },
    { id: 'ms-quote', icon: '💬', label: 'Cita clave', desc: 'Frase destacada con comillas grandes', render: renderQuote, defaultY: 0.42, defaultDur: 4, defaults: { title: 'El problema no es la falta de ganas, sino trabajar sin un sistema claro.', badge: 'EL DETALLE CLAVE', theme: 'dark' } },
    { id: 'ms-keyword-cta', icon: '👇', label: 'Comentá PALABRA', desc: 'Llamado a comentar con la palabra clave y un comentario que se escribe solo', render: renderKeywordCta, defaultY: 0.6, defaultDur: 3.6, defaults: { title: 'Comentá', value: 'GUIA', subtitle: 'y te lo mando por mensaje', theme: 'dark' } },
    { id: 'ms-steps', icon: '🚀', label: 'Pasos en zigzag', desc: 'Chips numerados que entran alternando lados (pasos en el subtítulo con |)', render: renderSteps, defaultY: 0.44, defaultDur: 4, defaults: { title: 'Así se hace', subtitle: 'Detectá el problema | Ordená el proceso | Medí el resultado', theme: 'dark' } }
  ];
  WIDGETS.forEach(w => FX.registerWidget({ ...w, category: 'Motion Studio', motionScene: true, defaultX: 0.5, defaultScale: 1 }));
})();
