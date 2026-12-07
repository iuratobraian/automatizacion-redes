/* Motor de renderizado Canvas 2D Pro para Fábrica de Reels.
 * Soporta 14 arquitecturas editoriales distintas, parejas tipográficas (Google Fonts + sistema),
 * marca de agua redimensionable, 8 modos de letras, 6 acabados, 6 encuadres y simulación IG/TikTok.
 */
(() => {
  const W = 540;
  const H = 960;

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeOutBack = t => {
    const p = clamp(t, 0, 1) - 1;
    const s = 1.70158;
    return 1 + p * p * ((s + 1) * p + s);
  };

  function hash2(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#ffffff').replace('#', '');
    const full = clean.length === 3
      ? clean.split('').map(c => c + c).join('')
      : clean.padEnd(6, 'f').slice(0, 6);
    const num = parseInt(full, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function rgba(hex, alpha) {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`;
  }

  function fontStack(fontId) {
    return window.ReelPresets.fontById[fontId]?.stack || window.ReelPresets.fontById['plus-jakarta']?.stack || 'sans-serif';
  }

  function setFont(ctx, size, weight, fontId, italic = false) {
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${Math.round(size)}px ${fontStack(fontId)}`;
  }

  function wrapLines(ctx, text, maxWidth, fontId, size, weight = 700, italic = false) {
    setFont(ctx, size, weight, fontId, italic);
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (ctx.measureText(trial).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = trial;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function resolveColors(preset, paletteId) {
    const pal = paletteId && paletteId !== 'auto' ? window.ReelPresets.paletteById[paletteId] : null;
    const fixedLightModes = ['paper', 'card', 'polaroid'];
    if (!pal) {
      return {
        fg: preset.fg,
        secondary: preset.secondary,
        accent: preset.accent,
        tint: preset.tint || ['#141821', '#222834'],
        isLightSurface: fixedLightModes.includes(preset.mode) || preset.mode === 'pastel'
      };
    }
    const forceDarkText = fixedLightModes.includes(preset.mode);
    return {
      fg: forceDarkText ? preset.fg : pal.fg,
      secondary: forceDarkText ? preset.secondary : pal.secondary,
      accent: pal.accent,
      tint: pal.tint,
      isLightSurface: forceDarkText || Boolean(pal.lightCard) || preset.mode === 'pastel'
    };
  }

  function videoFilterString(colorGrade) {
    switch (colorGrade) {
      case 'vivid': return 'saturate(1.32) contrast(1.08)';
      case 'warm-cine': return 'sepia(0.16) saturate(1.15) contrast(1.1) brightness(0.96)';
      case 'cool-tech': return 'hue-rotate(10deg) saturate(1.1) contrast(1.12) brightness(0.95)';
      case 'noir': return 'grayscale(1) contrast(1.3) brightness(0.94)';
      case 'retro-sepia': return 'sepia(0.4) contrast(1.06) saturate(0.92)';
      case 'duotone': return 'grayscale(0.85) contrast(1.22)';
      default: return 'none';
    }
  }

  function drawVideoCover(ctx, video, rx, ry, rw, rh, zoom = 1, panX = 0, panY = 0) {
    const vw = video.videoWidth || 540;
    const vh = video.videoHeight || 960;
    const s = Math.max(rw / vw, rh / vh) * zoom;
    const dw = vw * s;
    const dh = vh * s;
    const dx = rx + (rw - dw) / 2 + panX;
    const dy = ry + (rh - dh) / 2 + panY;
    ctx.drawImage(video, dx, dy, dw, dh);
  }

  function drawProceduralBackground(ctx, t, preset, colors) {
    if (preset.mode === 'paper') {
      ctx.fillStyle = '#f5f0e3';
      ctx.fillRect(0, 0, W, H);
      return;
    }

    const [c0, c1] = colors.tint;
    const bgGrad = ctx.createLinearGradient(0, 0, W * 0.45, H);
    bgGrad.addColorStop(0, c0);
    bgGrad.addColorStop(1, c1);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Halo de luz sutil y elegante según arquitectura
    for (let i = 0; i < 3; i++) {
      const cx = W * (0.28 + 0.44 * Math.sin(t * 0.22 + i * 2.1));
      const cy = H * (0.24 + 0.52 * Math.cos(t * 0.18 + i * 1.7));
      const rad = Math.max(W, H) * 0.56;
      const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, rad);
      g.addColorStop(0, i === 0 ? rgba(colors.accent, 0.22) : rgba(i === 1 ? c1 : c0, 0.5));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    if (preset.mode === 'oceano') {
      for (let layer = 0; layer < 3; layer++) {
        ctx.beginPath();
        const baseY = H * (0.64 + layer * 0.1);
        ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += 24) {
          const y = baseY + Math.sin(x * 0.014 + t * (0.75 + layer * 0.2) + layer) * (14 + layer * 4);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fillStyle = rgba(colors.accent, 0.06 + layer * 0.03);
        ctx.fill();
      }
    }
  }

  function paintBackground(ctx, t, preset, colors, o, video) {
    const hasVideo = Boolean(video && video.src && video.readyState >= 2);
    const dur = Math.max(1, Number(o.duration) || 8);
    const prog = clamp(t / dur, 0, 1);
    const layout = preset.layout || 'vogue';
    const framing = layout === 'split-sheet' ? 'split-top' : layout === 'polaroid-luxe' ? 'polaroid' : (o.framing || 'full');

    drawProceduralBackground(ctx, t, preset, colors);

    let mediaBounds = null;

    if (hasVideo) {
      const gradeFilter = videoFilterString(o.colorGrade);
      ctx.save();

      if (framing === 'polaroid') {
        ctx.filter = `blur(20px) brightness(0.48) ${gradeFilter === 'none' ? '' : gradeFilter}`.trim();
        drawVideoCover(ctx, video, 0, 0, W, H, 1.08);
        ctx.restore();

        ctx.save();
        ctx.filter = gradeFilter;
        const pw = W - 92;
        const ph = 410;
        const py = 62;
        ctx.translate(W / 2, py + ph / 2);
        ctx.rotate(-0.022 + Math.sin(t * 0.5) * 0.004);
        ctx.shadowColor = 'rgba(0,0,0,0.52)';
        ctx.shadowBlur = 32;
        ctx.shadowOffsetY = 16;
        ctx.fillStyle = '#faf8f3';
        ctx.beginPath();
        ctx.roundRect(-pw / 2, -ph / 2, pw, ph + 52, 6);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.beginPath();
        ctx.rect(-pw / 2 + 16, -ph / 2 + 16, pw - 32, ph - 16);
        ctx.clip();
        drawVideoCover(ctx, video, -pw / 2 + 16, -ph / 2 + 16, pw - 32, ph - 16, 1.04 + prog * 0.04);
        ctx.restore();
        mediaBounds = { x: 46, y: py, w: pw, h: ph + 52, mode: 'polaroid' };
      } else if (framing === 'tilt-card') {
        ctx.filter = `blur(20px) brightness(0.5) ${gradeFilter === 'none' ? '' : gradeFilter}`.trim();
        drawVideoCover(ctx, video, 0, 0, W, H, 1.08);
        ctx.restore();

        ctx.save();
        ctx.filter = gradeFilter;
        const cw = W - 96;
        const ch = 430;
        ctx.translate(W / 2, 276);
        ctx.rotate(-0.025);
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 28;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(-cw / 2 - 5, -ch / 2 - 5, cw + 10, ch + 10, 18);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.roundRect(-cw / 2, -ch / 2, cw, ch, 14);
        ctx.clip();
        drawVideoCover(ctx, video, -cw / 2, -ch / 2, cw, ch, 1.03 + prog * 0.04);
        ctx.restore();
        mediaBounds = { x: 48, y: 60, w: cw, h: ch, mode: 'top-card' };
      } else if (framing === 'framed-blur') {
        ctx.filter = `blur(22px) brightness(0.52) ${gradeFilter === 'none' ? '' : gradeFilter}`.trim();
        drawVideoCover(ctx, video, 0, 0, W, H, 1.1);
        ctx.restore();

        ctx.save();
        ctx.filter = gradeFilter;
        const mx = 26, my = 52, mw = W - 52, mh = H - 104;
        ctx.shadowColor = 'rgba(0,0,0,0.52)';
        ctx.shadowBlur = 36;
        ctx.fillStyle = '#090b0f';
        ctx.beginPath();
        ctx.roundRect(mx, my, mw, mh, 26);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.roundRect(mx, my, mw, mh, 26);
        ctx.clip();
        drawVideoCover(ctx, video, mx, my, mw, mh, 1.02 + prog * 0.05);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(mx, my, mw, mh, 26);
        ctx.stroke();
        ctx.restore();
      } else if (framing === 'split-top') {
        const mh = Math.round(H * 0.47);
        ctx.filter = gradeFilter;
        ctx.beginPath();
        ctx.roundRect(20, 22, W - 40, mh, 22);
        ctx.clip();
        drawVideoCover(ctx, video, 20, 22, W - 40, mh, 1.02 + prog * 0.05);
        ctx.restore();
        mediaBounds = { x: 20, y: 22, w: W - 40, h: mh, mode: 'split-top' };
      } else if (framing === 'cinema-wide') {
        ctx.filter = gradeFilter;
        const barH = 126;
        ctx.beginPath();
        ctx.rect(0, barH, W, H - barH * 2);
        ctx.clip();
        drawVideoCover(ctx, video, 0, barH, W, H - barH * 2, 1.02 + prog * 0.06);
        ctx.restore();
        ctx.fillStyle = '#050608';
        ctx.fillRect(0, 0, W, barH);
        ctx.fillRect(0, H - barH, W, barH);
      } else {
        ctx.filter = gradeFilter;
        const zoom = framing === 'ken-burns' ? lerp(1.0, 1.12, prog) : 1.0;
        const panX = framing === 'ken-burns' ? Math.sin(prog * Math.PI) * -12 : 0;
        const panY = framing === 'ken-burns' ? Math.cos(prog * Math.PI) * -7 : 0;
        drawVideoCover(ctx, video, 0, 0, W, H, zoom, panX, panY);
        ctx.restore();
      }
    } else if (layout === 'polaroid-luxe') {
      // Ventana artística de galería aun sin video cargado
      const pw = W - 96, ph = 360, py = 64;
      ctx.save();
      ctx.translate(W / 2, py + ph / 2);
      ctx.rotate(-0.02);
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 28;
      ctx.fillStyle = '#faf8f3';
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -ph / 2, pw, ph + 44, 6);
      ctx.fill();
      ctx.shadowBlur = 0;
      const artGrad = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
      artGrad.addColorStop(0, colors.accent);
      artGrad.addColorStop(1, colors.tint[0]);
      ctx.fillStyle = artGrad;
      ctx.fillRect(-pw / 2 + 16, -ph / 2 + 16, pw - 32, ph - 18);
      ctx.restore();
      mediaBounds = { x: 48, y: py, w: pw, h: ph + 44, mode: 'polaroid' };
    } else if (layout === 'split-sheet') {
      const mh = Math.round(H * 0.45);
      ctx.save();
      const artG = ctx.createLinearGradient(20, 22, W - 20, mh);
      artG.addColorStop(0, rgba(colors.accent, 0.42));
      artG.addColorStop(1, colors.tint[0]);
      ctx.fillStyle = artG;
      ctx.beginPath();
      ctx.roundRect(20, 22, W - 40, mh, 22);
      ctx.fill();
      ctx.strokeStyle = rgba(colors.accent, 0.35);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      mediaBounds = { x: 20, y: 22, w: W - 40, h: mh, mode: 'split-top' };
    }

    if (o.grid > 0 && preset.mode !== 'paper' && !mediaBounds) {
      ctx.strokeStyle = `rgba(255,255,255,${o.grid * 0.14})`;
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 45) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += 45) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    }

    if (preset.mode !== 'paper') {
      const shadeStrength = mediaBounds ? o.shade * 0.35 : o.shade;
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, `rgba(0,0,0,${shadeStrength * 0.68})`);
      grad.addColorStop(0.5, `rgba(0,0,0,${shadeStrength * 0.42})`);
      grad.addColorStop(1, `rgba(0,0,0,${shadeStrength * 0.86})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    const [t0, t1] = colors.tint;
    const tintGrad = ctx.createLinearGradient(0, 0, W, H);
    tintGrad.addColorStop(0, t0);
    tintGrad.addColorStop(1, t1);
    const tintAlpha = o.colorGrade === 'duotone'
      ? (hasVideo ? 0.46 : 0.65)
      : (hasVideo ? 0.16 : 0.28);
    if (preset.mode !== 'paper' && !mediaBounds) {
      ctx.save();
      ctx.globalAlpha = tintAlpha;
      ctx.fillStyle = tintGrad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    return mediaBounds;
  }

  /* Dibuja la arquitectura estructural distintiva de cada plantilla */
  function drawLayoutArchitecture(ctx, t, preset, colors, o, row, index, layoutBox, mediaBounds) {
    const layout = preset.layout || 'vogue';
    const accent = colors.accent;
    const numStr = String(index + 1).padStart(2, '0');
    const badge = (row.badge || '').trim();

    if (layout === 'vogue') {
      // Cabecera editorial de lujo + texto vertical en lomo derecho + filete fino
      ctx.save();
      ctx.strokeStyle = rgba(accent, 0.45);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(42, 54);
      ctx.lineTo(W - 42, 54);
      ctx.stroke();

      setFont(ctx, 10, 600, 'plus-jakarta');
      ctx.fillStyle = rgba(colors.fg, 0.82);
      ctx.textAlign = 'left';
      ctx.fillText((badge || `EDICIÓN N° ${numStr}`).toUpperCase(), 42, 44);
      ctx.fillStyle = accent;
      ctx.textAlign = 'right';
      ctx.fillText('◆  COLECCIÓN', W - 42, 44);

      // Texto de lomo vertical tipo revista de autor
      ctx.save();
      ctx.translate(W - 22, H / 2);
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = rgba(colors.fg, 0.34);
      setFont(ctx, 9, 600, 'plus-jakarta');
      ctx.textAlign = 'center';
      ctx.fillText(`ESTUDIO EDITORIAL  ·  SERIE ${numStr}`, 0, 0);
      ctx.restore();

      // Ornamento entre gancho y revelación
      const divY = layoutBox.sepY;
      if (preset.align === 'center') {
        ctx.strokeStyle = rgba(accent, 0.65);
        ctx.beginPath();
        ctx.moveTo(W / 2 - 58, divY); ctx.lineTo(W / 2 - 12, divY);
        ctx.moveTo(W / 2 + 12, divY); ctx.lineTo(W / 2 + 58, divY);
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.font = '10px serif';
        ctx.fillText('◆', W / 2, divY + 3.5);
      } else {
        ctx.fillStyle = accent;
        ctx.fillRect(44, divY - 1, 74, 2);
        ctx.fillStyle = rgba(accent, 0.35);
        ctx.fillRect(124, divY - 0.5, 110, 1);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'bento') {
      const isLight = colors.isLightSurface;
      const bx = 26, by = layoutBox.top - 58, bw = W - 52, bh = layoutBox.height + 92;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.42)';
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 14;
      const cardG = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      if (isLight) {
        cardG.addColorStop(0, 'rgba(255, 250, 253, 0.94)');
        cardG.addColorStop(1, 'rgba(245, 238, 252, 0.90)');
      } else {
        cardG.addColorStop(0, 'rgba(24, 34, 50, 0.78)');
        cardG.addColorStop(1, 'rgba(13, 18, 29, 0.86)');
      }
      ctx.fillStyle = cardG;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 26);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      // Borde especular Apple Bento
      const rim = ctx.createLinearGradient(bx, by, bx, by + bh);
      rim.addColorStop(0, isLight ? rgba(accent, 0.45) : 'rgba(255,255,255,0.38)');
      rim.addColorStop(1, isLight ? rgba(accent, 0.12) : 'rgba(255,255,255,0.06)');
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Píldora interna superior Bento
      const pillLabel = (badge || `NOTA ${numStr}`).toUpperCase();
      setFont(ctx, 10, 700, 'plus-jakarta');
      const pw = ctx.measureText(pillLabel).width + 26;
      const px = preset.align === 'center' ? W / 2 - pw / 2 : bx + 22;
      ctx.fillStyle = rgba(accent, isLight ? 0.15 : 0.2);
      ctx.beginPath();
      ctx.roundRect(px, by + 18, pw, 22, 11);
      ctx.fill();
      ctx.fillStyle = isLight ? accent : '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`● ${pillLabel}`, px + pw / 2, by + 29.5);

      // Sub-caja sutil para la revelación
      const revBoxY = layoutBox.revealY - 12;
      const revBoxH = layoutBox.revealH + 22;
      ctx.fillStyle = isLight ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.roundRect(bx + 16, revBoxY, bw - 32, revBoxH, 16);
      ctx.fill();
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'split-sheet') {
      const sheetY = mediaBounds ? mediaBounds.y + mediaBounds.h - 14 : Math.round(H * 0.46);
      const sheetH = H - sheetY - 20;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 30;
      const sg = ctx.createLinearGradient(0, sheetY, 0, H);
      sg.addColorStop(0, colors.isLightSurface ? '#faf7f2' : '#111622');
      sg.addColorStop(1, colors.isLightSurface ? '#f0eae1' : '#0b0e16');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.roundRect(20, sheetY, W - 40, sheetH, 26);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba(accent, 0.35);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Cápsula cabalgando sobre la unión entre video y ficha editorial
      const seamText = (badge || `CAPÍTULO ${numStr}`).toUpperCase();
      setFont(ctx, 10, 800, 'plus-jakarta');
      const sw = ctx.measureText(seamText).width + 28;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(42, sheetY - 13, sw, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#0e1116';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(seamText, 42 + sw / 2, sheetY);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'cinema') {
      const barH = 122;
      if (o.framing !== 'cinema-wide') {
        ctx.fillStyle = '#050608';
        ctx.fillRect(0, 0, W, barH);
        ctx.fillRect(0, H - barH, W, barH);
      }
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, barH); ctx.lineTo(W, barH);
      ctx.moveTo(0, H - barH); ctx.lineTo(W, H - barH);
      ctx.stroke();

      setFont(ctx, 10, 600, 'plus-jakarta');
      ctx.fillStyle = rgba(accent, 0.82);
      ctx.textAlign = 'left';
      ctx.fillText(badge ? badge.toUpperCase() : 'A24 · CRITERION 35MM', 28, 98);
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillText(`ESCENA ${numStr}`, W - 28, 98);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'brutalist') {
      ctx.save();
      // Barra arquitectónica suiza superior
      ctx.strokeStyle = rgba(colors.fg, 0.25);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(32, 34, W - 64, 34);
      ctx.fillStyle = accent;
      ctx.fillRect(32, 34, 62, 34);
      setFont(ctx, 12, 800, 'space-grotesk');
      ctx.fillStyle = '#111215';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`#${numStr}`, 63, 51);

      ctx.fillStyle = colors.fg;
      ctx.textAlign = 'left';
      setFont(ctx, 10, 700, 'space-grotesk');
      ctx.fillText((badge || 'EDICIÓN IMPACTO').toUpperCase(), 108, 51);
      ctx.textAlign = 'right';
      ctx.fillStyle = rgba(colors.fg, 0.6);
      ctx.fillText('9:16 // PRO', W - 44, 51);

      // Barra vertical de acento junto a la revelación
      ctx.fillStyle = accent;
      ctx.fillRect(42, layoutBox.revealY + 2, 4, Math.max(24, layoutBox.revealH - 4));
      ctx.restore();
      return { badgeHandled: true, revealIndent: 16 };
    }

    if (layout === 'social-verified') {
      const ch = clamp(layoutBox.height + 148, 270, H - 110);
      const cy = clamp(layoutBox.top - 82, 52, H - ch - 52);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 38;
      ctx.shadowOffsetY = 16;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(26, cy, W - 52, ch, 24);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      // Anillo degradado de avatar
      const avX = 64, avY = cy + 42;
      const ringG = ctx.createLinearGradient(avX - 20, avY - 20, avX + 20, avY + 20);
      ringG.addColorStop(0, accent);
      ringG.addColorStop(1, '#a855f7');
      ctx.fillStyle = ringG;
      ctx.beginPath(); ctx.arc(avX, avY, 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#14171f';
      ctx.beginPath(); ctx.arc(avX, avY, 17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      setFont(ctx, 14, 800, 'plus-jakarta');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const cleanHandle = (o.handle || '@tu_marca').replace(/^@/, '');
      ctx.fillText((cleanHandle[0] || 'M').toUpperCase(), avX, avY + 1);

      // Nombre + Check verificado vectorial
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const nameSize = clamp((Number(o.watermarkSize) || 14) * 0.95, 12, 18);
      setFont(ctx, nameSize, 800, 'plus-jakarta');
      ctx.fillStyle = '#111827';
      const dispName = badge || cleanHandle;
      ctx.fillText(dispName, 94, cy + 39);
      const nw = ctx.measureText(dispName).width;

      // Insignia verificada
      const vx = 94 + nw + 12, vy = cy + 34;
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(vx, vy, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(vx - 3.2, vy + 0.2);
      ctx.lineTo(vx - 0.8, vy + 2.8);
      ctx.lineTo(vx + 3.6, vy - 2.4);
      ctx.stroke();

      setFont(ctx, 11, 500, 'plus-jakarta');
      ctx.fillStyle = '#6b7280';
      ctx.fillText(`@${cleanHandle} · Destacado`, 94, cy + 55);

      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(44, cy + 70); ctx.lineTo(W - 44, cy + 70);
      ctx.moveTo(44, cy + ch - 42); ctx.lineTo(W - 44, cy + ch - 42);
      ctx.stroke();

      // Barra minimalista de interacción social
      setFont(ctx, 11, 600, 'plus-jakarta');
      ctx.fillStyle = '#64748b';
      ctx.fillText('♡  Destacado      💬  Debate      ↗  Compartir', 46, cy + ch - 19);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'monument-quote') {
      ctx.save();
      ctx.fillStyle = rgba(accent, 0.35);
      setFont(ctx, 92, 700, 'playfair', true);
      ctx.textAlign = 'center';
      ctx.fillText('“', W / 2, layoutBox.top - 6);

      const divY = layoutBox.sepY;
      ctx.fillStyle = rgba(accent, 0.8);
      setFont(ctx, 12, 600, 'plus-jakarta');
      ctx.fillText('—  ✦  —', W / 2, divY + 4);
      ctx.restore();
      return { badgeHandled: false };
    }

    if (layout === 'magazine-cover') {
      ctx.save();
      ctx.strokeStyle = rgba(colors.fg, 0.28);
      ctx.lineWidth = 1.2;
      ctx.strokeRect(22, 22, W - 44, H - 44);

      // Cabecera Masthead de portada
      setFont(ctx, 30, 900, 'bodoni');
      ctx.fillStyle = rgba(colors.fg, 0.92);
      ctx.textAlign = 'center';
      ctx.fillText((badge || 'THE EDITION').toUpperCase(), W / 2, 68);

      ctx.fillStyle = accent;
      ctx.fillRect(W / 2 - 44, 78, 88, 2.5);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'swiss-index') {
      ctx.save();
      setFont(ctx, 52, 400, 'instrument-serif', true);
      ctx.fillStyle = accent;
      ctx.textAlign = 'left';
      ctx.fillText(`${numStr}.`, 42, layoutBox.top - 18);

      ctx.strokeStyle = rgba(colors.fg, 0.22);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(112, layoutBox.top - 32);
      ctx.lineTo(W - 42, layoutBox.top - 32);
      ctx.stroke();

      if (badge) {
        setFont(ctx, 10, 600, 'space-grotesk');
        ctx.fillStyle = rgba(colors.fg, 0.72);
        ctx.textAlign = 'right';
        ctx.fillText(badge.toUpperCase(), W - 42, layoutBox.top - 39);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'cyber-hud') {
      ctx.save();
      const pad = 22, cut = 18;
      ctx.strokeStyle = rgba(accent, 0.75);
      ctx.lineWidth = 1.8;
      if (preset.mode === 'neon') {
        ctx.shadowColor = accent;
        ctx.shadowBlur = 14;
      }
      ctx.beginPath();
      ctx.moveTo(pad + cut, pad);
      ctx.lineTo(W - pad - cut, pad);
      ctx.lineTo(W - pad, pad + cut);
      ctx.lineTo(W - pad, H - pad - cut);
      ctx.lineTo(W - pad - cut, H - pad);
      ctx.lineTo(pad + cut, H - pad);
      ctx.lineTo(pad, H - pad - cut);
      ctx.lineTo(pad, pad + cut);
      ctx.closePath();
      ctx.stroke();
      ctx.shadowBlur = 0;

      const secs = Math.floor(t);
      const ms = Math.floor((t % 1) * 100);
      setFont(ctx, 10, 700, 'jetbrains-mono');
      ctx.fillStyle = accent;
      ctx.textAlign = 'left';
      ctx.fillText(`SYS.${numStr} // ${(badge || preset.label).toUpperCase()}`, 40, 48);
      ctx.textAlign = 'right';
      ctx.fillStyle = rgba(colors.fg, 0.75);
      ctx.fillText(`00:${String(secs).padStart(2, '0')}:${String(ms).padStart(2, '0')}`, W - 40, 48);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'journal') {
      ctx.save();
      ctx.strokeStyle = '#d6cfc2';
      ctx.lineWidth = 1;
      for (let yy = 36; yy < H; yy += 34) {
        ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,253,248,0.96)';
      ctx.shadowColor = 'rgba(30,25,20,0.12)';
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.roundRect(34, layoutBox.top - 52, W - 68, layoutBox.height + 92, 16);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#e5dfd3';
      ctx.stroke();

      // Nota manuscrita Caveat arriba
      setFont(ctx, 22, 700, 'caveat');
      ctx.fillStyle = accent;
      ctx.textAlign = 'left';
      ctx.fillText(badge || `Apunte #${numStr}`, 54, layoutBox.top - 20);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'polaroid-luxe') {
      const cx = 32, cy = layoutBox.top - 28, cw = W - 64, ch = layoutBox.height + 56;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.34)';
      ctx.shadowBlur = 26;
      ctx.fillStyle = 'rgba(252, 250, 245, 0.96)';
      ctx.beginPath();
      ctx.roundRect(cx, cy, cw, ch, 14);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (badge) {
        setFont(ctx, 20, 700, 'caveat');
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.fillText(badge, W / 2, cy + 22);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'sticker-pop') {
      const sx = 28, sy = layoutBox.top - 36, sw = W - 56, sh = layoutBox.height + 72;
      ctx.save();
      // Sombra dura desplazada 3D
      ctx.fillStyle = '#090a0e';
      ctx.beginPath();
      ctx.roundRect(sx + 8, sy + 8, sw, sh, 20);
      ctx.fill();

      ctx.fillStyle = rgba(colors.tint[0], 0.92);
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, 20);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
      return { badgeHandled: false };
    }

    // Layout 'viral' (Creator Viral Pro): degradado inferior envolvente limpio
    if (layout === 'viral') {
      const grad = ctx.createLinearGradient(0, Math.max(0, layoutBox.top - 90), 0, H);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.28, 'rgba(0,0,0,0.58)');
      grad.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, Math.max(0, layoutBox.top - 90), W, H);
      return { badgeHandled: false };
    }

    return { badgeHandled: false };
  }

  function drawAmbientEffects(ctx, t, o, colors) {
    const eff = o.bgEffect || 'none';
    if (eff === 'none') return;

    if (eff === 'particles') {
      ctx.save();
      for (let i = 0; i < 18; i++) {
        const px = (hash2(i * 3.1) * W + Math.sin(t * (0.25 + hash2(i)) + i) * 26 + W) % W;
        const py = ((hash2(i * 7.3) * H - t * (14 + hash2(i * 2) * 20)) % H + H) % H;
        const rad = 1.8 + hash2(i * 5.2) * 5.5;
        ctx.fillStyle = rgba(i % 3 === 0 ? colors.accent : '#ffffff', 0.07 + hash2(i * 9) * 0.13);
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (eff === 'scanlines') {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
      ctx.restore();
    } else if (eff === 'vignette') {
      const vg = ctx.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, H * 0.66);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.58)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    } else if (eff === 'light-leak') {
      ctx.save();
      const lx = W * (0.86 + 0.14 * Math.sin(t * 0.7));
      const ly = H * (0.26 + 0.18 * Math.cos(t * 0.55));
      const lg = ctx.createRadialGradient(lx, ly, 4, lx, ly, W * 0.62);
      lg.addColorStop(0, rgba(colors.accent, 0.24));
      lg.addColorStop(0.5, 'rgba(255,150,90,0.08)');
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    } else if (eff === 'grain') {
      ctx.save();
      const bucket = Math.floor(t * 14);
      for (let i = 0; i < 140; i++) {
        const gx = hash2(bucket * 131 + i * 3.7) * W;
        const gy = hash2(bucket * 97 + i * 7.1) * H;
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(gx, gy, 1.4, 1.4);
      }
      ctx.restore();
    } else if (eff === 'pulse-beat') {
      const beat = Math.pow(Math.abs(Math.sin(t * Math.PI * 1.8)), 6);
      if (beat > 0.04) {
        const g = ctx.createRadialGradient(W / 2, H / 2, W * 0.15, W / 2, H / 2, H * 0.62);
        g.addColorStop(0, rgba(colors.accent, beat * 0.11));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }

  function transitionFrame(id, progress, index) {
    const p = clamp(progress, 0, 1);
    const e = easeOutCubic(p);
    const q = 1 - e;
    let alpha = e, dx = 0, dy = 0, scale = 1, scaleY = 1, angle = 0, blur = 0, glow = 0;

    switch (id) {
      case 'fade-down': dy = -26 * q; break;
      case 'slide-left': dx = -76 * q; break;
      case 'slide-right': dx = 76 * q; break;
      case 'zoom-in': scale = 0.72 + 0.28 * easeOutBack(p); break;
      case 'zoom-out': scale = 1.28 - 0.28 * e; break;
      case 'pop': scale = 0.48 + 0.52 * easeOutBack(p); break;
      case 'bounce-up': dy = 34 * (1 - easeOutBack(p)); break;
      case 'rotate-in': angle = -0.16 * q; scale = 0.86 + 0.14 * e; break;
      case 'flip-horizontal': scale = Math.max(0.04, Math.abs(Math.cos((1 - e) * Math.PI * 0.5))); break;
      case 'flip-vertical': scaleY = Math.max(0.04, Math.abs(Math.cos((1 - e) * Math.PI * 0.5))); break;
      case 'blur-in': blur = Math.ceil(8 * q); break;
      case 'glitch':
        if (p < 0.78) { dx = (index % 2 ? 1 : -1) * (1 - p) * 12; dy = (index % 3 - 1) * (1 - p) * 3; }
        alpha = p < 0.18 ? 0.35 : 1;
        break;
      case 'neon-pulse': glow = 18 * Math.sin(p * Math.PI); break;
      case 'drop-in': dy = -82 * Math.pow(1 - p, 2); scale = 0.94 + 0.06 * e; break;
      case 'elastic': scale = 1 + 0.2 * Math.sin(p * Math.PI * 2.5) * (1 - p); break;
      case 'tracking': scale = 1 + 0.3 * q; break;
      case 'swing': angle = 0.15 * Math.sin(p * Math.PI * 3) * (1 - p); break;
      case 'stamp': scale = 1.55 - 0.55 * easeOutBack(p); angle = -0.08 * q; break;
      case 'fade-up':
      default: dy = 24 * q; break;
    }

    const clip = ['wipe-left', 'wipe-right', 'wipe-up', 'wipe-down', 'mask-center', 'typewriter'].includes(id) ? id : null;
    return { alpha, dx, dy, scale, scaleY, angle, blur, glow, clip };
  }

  function applyTextEffectAndDraw(ctx, text, x, y, size, color, effect, accent, isHook, isLightSurface) {
    ctx.save();
    if (effect === 'hard-shadow') {
      ctx.fillStyle = isLightSurface ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.82)';
      ctx.fillText(text, x + 3, y + 3.5);
    } else if (effect === 'outline') {
      ctx.strokeStyle = isLightSurface ? '#ffffff' : '#080a0f';
      ctx.lineWidth = Math.max(3.5, size * 0.16);
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y);
    } else if (effect === 'neon-glow') {
      ctx.shadowColor = accent;
      ctx.shadowBlur = 16;
    } else if (!isLightSurface) {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 9;
      ctx.shadowOffsetY = 2;
    }

    if (effect === 'gradient-fill' && isHook) {
      const tw = Math.max(40, ctx.measureText(text).width);
      const grad = ctx.createLinearGradient(x - tw / 2, y, x + tw / 2, y + size);
      grad.addColorStop(0, color);
      grad.addColorStop(0.5, accent);
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = color;
    }

    ctx.fillText(text, x, y);
    ctx.restore();
  }

  /* Simulación visual clara de la interfaz de Instagram Reels / TikTok (solo vista previa) */
  function drawSocialUIOverlay(ctx, handle) {
    ctx.save();
    // Zonas sombreadas donde IG / TikTok colocan elementos fijos
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(0, 0, W, 78);
    ctx.fillRect(0, H - 156, W, 156);

    // Marco punteado del área libre recomendada
    ctx.strokeStyle = 'rgba(169, 219, 114, 0.65)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(20, 82, W - 92, H - 242);
    ctx.setLineDash([]);

    // Cabecera simulada Reels
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    setFont(ctx, 15, 800, 'plus-jakarta');
    ctx.textAlign = 'left';
    ctx.fillText('Reels', 24, 48);
    ctx.fillStyle = 'rgba(169, 219, 114, 0.95)';
    setFont(ctx, 10, 700, 'plus-jakarta');
    ctx.textAlign = 'right';
    ctx.fillText('SIMULACIÓN IG/TIKTOK (no sale en el video)', W - 20, 46);

    // Columna derecha de iconos (Like, Comentarios, Compartir, Audio)
    const icons = [
      ['♥', '12.4 mil'],
      ['💬', '348'],
      ['↗', 'Enviar'],
      ['♫', 'Audio']
    ];
    icons.forEach(([glyph, lbl], idx) => {
      const ix = W - 38;
      const iy = H - 380 + idx * 62;
      ctx.fillStyle = 'rgba(20, 24, 30, 0.65)';
      ctx.beginPath(); ctx.arc(ix, iy, 18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      setFont(ctx, 14, 700, 'plus-jakarta');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph, ix, iy + 1);
      setFont(ctx, 9, 600, 'plus-jakarta');
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(lbl, ix, iy + 27);
    });

    // Pie inferior simulado (usuario + descripción de la app social)
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    setFont(ctx, 12, 700, 'plus-jakarta');
    ctx.fillText(`${handle || '@tu_cuenta'}  ·  Seguir`, 24, H - 108);
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    setFont(ctx, 11, 400, 'plus-jakarta');
    ctx.fillText('Aquí aparece la descripción y música en Instagram/TikTok…', 24, H - 86);
    ctx.restore();
  }

  function draw(ctx, row, index, t, o, video, renderOpts = {}) {
    const targetW = ctx.canvas.width || renderOpts.pixelWidth || 1080;
    const targetH = ctx.canvas.height || renderOpts.pixelHeight || 1920;
    ctx.setTransform(targetW / W, 0, 0, targetH / H, 0, 0);
    ctx.filter = 'none';
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;

    if (!row) {
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#12161f');
      bg.addColorStop(1, '#1a202c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#f0f2f3';
      ctx.textAlign = 'center';
      setFont(ctx, 25, 700, 'playfair', true);
      ctx.fillText('Sube tus videos o carga ideas', W / 2, H / 2 - 10);
      ctx.fillStyle = '#9ba3aa';
      setFont(ctx, 13, 500, 'plus-jakarta');
      ctx.fillText('Cada reel recibirá un diseño editorial único', W / 2, H / 2 + 18);
      return;
    }

    const preset = window.ReelPresets.templateById[o.style] || window.ReelPresets.templates[0];
    const colors = resolveColors(preset, o.palette);
    const mediaBounds = paintBackground(ctx, t, preset, colors, o, video);

    const hookFont = o.font || preset.defaults?.font || 'playfair';
    const revealFont = (!o.bodyFont || o.bodyFont === 'auto')
      ? (preset.defaults?.bodyFont || 'plus-jakarta')
      : o.bodyFont;
    const hookItalic = Boolean(preset.italicHook) && !preset.upper && !o.uppercaseHook;
    const revealItalic = preset.layout === 'cinema' || preset.mode === 'paper';

    const align = preset.align || 'left';
    const marginX = preset.layout === 'bento' || preset.layout === 'journal' ? 52 : 44;
    const maxW = W - marginX * 2 - (preset.layout === 'vogue' ? 14 : 0);
    const x = align === 'center' ? W / 2 : marginX;
    const textScale = Number(o.textScale) || 1;
    const scale = (preset.scale || 1) * textScale;

    let gSize = (preset.layout === 'brutalist' ? 40 : preset.layout === 'social-verified' ? 24 : 31) * scale;
    let rSize = (preset.layout === 'cinema' ? 21 : preset.layout === 'social-verified' ? 17 : 18.5) * scale;

    const hookText = (preset.upper || o.uppercaseHook) ? row.hook.toLocaleUpperCase() : row.hook;
    const revealText = row.reveal || '';

    const textMode = o.textMode || 'word';
    const isTwoAct = textMode === 'two-act';
    const availableH = mediaBounds ? (H - (mediaBounds.y + mediaBounds.h) - 115) : (H - 250);

    const hookLineFactor = preset.layout === 'brutalist' ? 1.08 : 1.22;
    const revLineFactor = 1.38;
    const sepGap = preset.layout === 'vogue' || preset.layout === 'monument-quote' ? 34 : 24;

    let gLines = [];
    let rLines = [];
    for (let attempt = 0; attempt < 14; attempt++) {
      gLines = wrapLines(ctx, hookText, maxW - 8, hookFont, gSize, 800, hookItalic);
      rLines = wrapLines(ctx, revealText, maxW - 18, revealFont, rSize, 500, revealItalic);
      const gH = gLines.length * gSize * hookLineFactor;
      const rH = rLines.length * rSize * revLineFactor;
      const total = isTwoAct ? Math.max(gH, rH + gH * 0.76 + sepGap) : (gH + sepGap + rH);
      if (total <= availableH || gSize <= 15) break;
      gSize *= 0.92;
      rSize *= 0.92;
    }

    const lineH = gSize * hookLineFactor;
    const rLineH = rSize * revLineFactor;
    const hookBlockH = gLines.length * lineH;
    const revealBlockH = rLines.length * rLineH;
    const blockH = hookBlockH + sepGap + revealBlockH;

    let posFrac = o.position === 'top' ? 0.22 : o.position === 'bottom' ? 0.68 : 0.46;
    if (preset.layout === 'viral') posFrac = 0.63;
    let topY = clamp(H * posFrac - blockH * 0.44, 112, Math.max(112, H - 125 - blockH));

    if (mediaBounds) {
      const belowMedia = mediaBounds.y + mediaBounds.h + (preset.layout === 'split-sheet' ? 28 : 44);
      topY = clamp(belowMedia, 110, Math.max(110, H - 102 - blockH));
    } else if (preset.layout === 'cinema') {
      topY = clamp(H * 0.44 - blockH * 0.42, 146, H - 146 - blockH);
    } else if (preset.layout === 'magazine-cover') {
      topY = clamp(H * 0.62 - blockH * 0.4, 140, H - 115 - blockH);
    }

    const effectiveHookH = isTwoAct ? hookBlockH * 0.78 : hookBlockH;
    const revealStartY = topY + effectiveHookH + sepGap;
    const archInfo = drawLayoutArchitecture(ctx, t, preset, colors, o, row, index, {
      top: topY,
      height: effectiveHookH + sepGap + revealBlockH,
      sepY: topY + effectiveHookH + sepGap * 0.48,
      revealY: revealStartY,
      revealH: revealBlockH
    }, mediaBounds);

    let hookColor = colors.fg;
    let revealColor = colors.secondary;
    if (preset.mode === 'card') { hookColor = '#111827'; revealColor = '#4b5563'; }
    if (preset.mode === 'paper') { hookColor = '#1e242b'; revealColor = '#7f352e'; }
    if (preset.mode === 'polaroid') { hookColor = '#1b1d22'; revealColor = '#4e5563'; }

    // Etiqueta superior estándar si la arquitectura no la integró ya
    const badgeText = (row.badge || '').trim();
    if (badgeText && !archInfo.badgeHandled) {
      ctx.save();
      setFont(ctx, 10.5, 700, 'plus-jakarta');
      const bw = ctx.measureText(badgeText.toUpperCase()).width + 24;
      const bx = align === 'center' ? W / 2 - bw / 2 : marginX;
      const by = topY - 40;
      ctx.fillStyle = colors.accent;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#101216';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText.toUpperCase(), bx + bw / 2, by + 11.5);
      ctx.restore();
    }

    const duration = Math.max(3, Number(o.duration) || 8);
    const revealStart = Math.max(0.85, duration * 0.34);
    const effect = o.transition || 'fade-up';
    const textEffect = o.textEffect || 'clean';

    function renderTextBlock(lines, startT, blockDur, baseY, size, lineHeight, color, weight, fontId, isHook, italic = false, xOffset = 0) {
      let curY = baseY;
      const allWords = lines.flatMap(l => l.split(' '));
      const totalWords = Math.max(1, allWords.length);
      let globalWordIdx = 0;
      const activeWordFloat = clamp((t - startT) / Math.max(0.4, blockDur * 0.85), 0, 1) * totalWords;

      lines.forEach((line, li) => {
        setFont(ctx, size, weight, fontId, italic);
        const lineW = ctx.measureText(line).width;
        const anchorX = (align === 'center' ? x - lineW / 2 : x) + xOffset;

        if (textMode === 'boxed-lines' || textEffect === 'pill-bg') {
          const lineBegin = startT + li * 0.15;
          const la = clamp((t - lineBegin) / 0.32, 0, 1);
          if (la > 0) {
            const f = transitionFrame(effect, la, li);
            ctx.save();
            ctx.globalAlpha = f.alpha;
            ctx.translate(anchorX + lineW / 2 + f.dx, curY + lineHeight / 2 + f.dy);
            ctx.rotate(f.angle);
            ctx.scale(f.scale, f.scaleY);
            const padX = 14, padY = 5;
            ctx.fillStyle = textMode === 'boxed-lines'
              ? (isHook ? colors.accent : rgba('#0d1016', 0.86))
              : rgba('#090b10', 0.68);
            ctx.beginPath();
            ctx.roundRect(-lineW / 2 - padX, -size / 2 - padY, lineW + padX * 2, size + padY * 2, 8);
            ctx.fill();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const fgCol = textMode === 'boxed-lines' && isHook ? '#101215' : color;
            applyTextEffectAndDraw(ctx, line, 0, 1, size, fgCol, 'clean', colors.accent, isHook, colors.isLightSurface);
            ctx.restore();
          }
          curY += lineHeight + (textMode === 'boxed-lines' ? 5 : 2);
          return;
        }

        if (textMode === 'line-by-line' || textMode === 'block') {
          const lineBegin = textMode === 'block' ? startT : startT + li * 0.18;
          const la = clamp((t - lineBegin) / 0.36, 0, 1);
          if (la > 0) {
            const f = transitionFrame(effect, la, li);
            ctx.save();
            ctx.globalAlpha = f.alpha;
            if (f.blur) ctx.filter = `blur(${f.blur}px)`;
            ctx.translate(anchorX + lineW / 2 + f.dx, curY + size / 2 + f.dy);
            ctx.rotate(f.angle);
            ctx.scale(f.scale, f.scaleY);
            if (f.clip) {
              ctx.beginPath();
              if (f.clip === 'wipe-left' || f.clip === 'typewriter') ctx.rect(-lineW / 2 - 4, -size, (lineW + 8) * la, size * 2);
              else if (f.clip === 'wipe-right') ctx.rect(lineW / 2 - lineW * la, -size, lineW * la + 4, size * 2);
              else if (f.clip === 'wipe-up') ctx.rect(-lineW / 2, size / 2 - size * la, lineW, size * la + 4);
              else if (f.clip === 'wipe-down') ctx.rect(-lineW / 2, -size / 2, lineW, size * la + 4);
              else ctx.rect(-(lineW * la) / 2, -size, lineW * la, size * 2);
              ctx.clip();
            }
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            applyTextEffectAndDraw(ctx, line, 0, 0, size, color, textEffect, colors.accent, isHook, colors.isLightSurface);
            ctx.restore();
          }
          curY += lineHeight;
          return;
        }

        if (textMode === 'typewriter') {
          const totalChars = Math.max(1, lines.join('').length);
          const charsBefore = lines.slice(0, li).join('').length;
          const elapsedChars = Math.floor(clamp((t - startT) / Math.max(0.6, blockDur * 0.78), 0, 1) * totalChars);
          const showCount = clamp(elapsedChars - charsBefore, 0, line.length);
          if (showCount > 0) {
            const visibleSlice = line.slice(0, showCount);
            const showCursor = showCount < line.length || (li === lines.length - 1 && Math.floor(t * 3) % 2 === 0 && t < startT + blockDur);
            ctx.save();
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            applyTextEffectAndDraw(ctx, visibleSlice + (showCursor ? '|' : ''), anchorX, curY, size, color, textEffect, colors.accent, isHook, colors.isLightSurface);
            ctx.restore();
          }
          curY += lineHeight;
          return;
        }

        // Palabra por palabra / Karaoke cápsula / Karaoke iluminado
        const words = line.split(' ');
        let cursor = anchorX;
        const spaceW = ctx.measureText(' ').width;
        for (const word of words) {
          const wi = globalWordIdx++;
          const wordW = ctx.measureText(word).width;
          const isKaraoke = textMode === 'karaoke-pill' || textMode === 'karaoke-color';

          if (isKaraoke) {
            if (t >= startT) {
              const isActive = Math.floor(activeWordFloat) === wi && t >= startT && t <= startT + blockDur;
              const isPast = wi < Math.floor(activeWordFloat);
              ctx.save();
              ctx.translate(cursor + wordW / 2, curY + size / 2);
              if (isActive) ctx.scale(1.07, 1.07);
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';

              if (textMode === 'karaoke-pill' && isActive) {
                ctx.fillStyle = colors.accent;
                ctx.beginPath();
                ctx.roundRect(-wordW / 2 - 9, -size * 0.58, wordW + 18, size * 1.16, 9);
                ctx.fill();
                applyTextEffectAndDraw(ctx, word, 0, 1, size, '#101216', 'clean', colors.accent, false, true);
              } else if (textMode === 'karaoke-color') {
                ctx.globalAlpha = isActive || isPast ? 1 : 0.42;
                const col = isActive ? colors.accent : color;
                applyTextEffectAndDraw(ctx, word, 0, 0, size, col, textEffect, colors.accent, isHook, colors.isLightSurface);
              } else {
                ctx.globalAlpha = isPast || isActive ? 1 : 0.74;
                applyTextEffectAndDraw(ctx, word, 0, 0, size, color, textEffect, colors.accent, isHook, colors.isLightSurface);
              }
              ctx.restore();
            }
          } else {
            const wordBegin = startT + wi * 0.095;
            const a = clamp((t - wordBegin) / 0.3, 0, 1);
            if (a > 0) {
              const f = transitionFrame(effect, a, wi);
              ctx.save();
              ctx.globalAlpha = f.alpha;
              if (f.blur) ctx.filter = `blur(${f.blur}px)`;
              ctx.translate(cursor + wordW / 2 + f.dx, curY + size / 2 + f.dy);
              ctx.rotate(f.angle);
              ctx.scale(f.scale, f.scaleY);
              if (f.clip) {
                ctx.beginPath();
                if (f.clip === 'wipe-left' || f.clip === 'typewriter') ctx.rect(-wordW / 2 - 2, -size, (wordW + 4) * a, size * 2);
                else if (f.clip === 'wipe-right') ctx.rect(wordW / 2 - wordW * a, -size, wordW * a + 2, size * 2);
                else if (f.clip === 'wipe-up') ctx.rect(-wordW / 2, size / 2 - size * a, wordW, size * a + 2);
                else if (f.clip === 'wipe-down') ctx.rect(-wordW / 2, -size / 2, wordW, size * a + 2);
                else ctx.rect(-(wordW * a) / 2, -size, wordW * a, size * 2);
                ctx.clip();
              }
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              if (effect === 'glitch') {
                ctx.fillStyle = '#ff3f9b'; ctx.fillText(word, -2.5, 0);
                ctx.fillStyle = '#36f4ff'; ctx.fillText(word, 2.5, 0);
              }
              if (f.glow > 0) {
                ctx.shadowColor = colors.accent;
                ctx.shadowBlur = f.glow;
              }
              applyTextEffectAndDraw(ctx, word, 0, 0, size, color, textEffect, colors.accent, isHook, colors.isLightSurface);
              ctx.restore();
            }
          }
          cursor += wordW + spaceW;
        }
        curY += lineHeight;
      });
    }

    const revIndent = archInfo.revealIndent || 0;
    if (isTwoAct) {
      const actBlend = easeOutCubic(clamp((t - (revealStart - 0.35)) / 0.45, 0, 1));
      const hookScale = lerp(1.05, 0.78, actBlend);
      const hookYShift = lerp(blockH * 0.12, 0, actBlend);
      ctx.save();
      ctx.globalAlpha = lerp(1, 0.82, actBlend);
      renderTextBlock(gLines, 0.08, revealStart - 0.2, topY + hookYShift, gSize * hookScale, lineH * hookScale, hookColor, 800, hookFont, true, hookItalic, 0);
      ctx.restore();
      renderTextBlock(rLines, revealStart, duration - revealStart - 0.35, revealStartY, rSize * 1.04, rLineH * 1.04, revealColor, 500, revealFont, false, revealItalic, revIndent);
    } else {
      renderTextBlock(gLines, 0.08, revealStart - 0.15, topY, gSize, lineH, hookColor, 800, hookFont, true, hookItalic, 0);
      renderTextBlock(rLines, revealStart, duration - revealStart - 0.3, revealStartY, rSize, rLineH, revealColor, 500, revealFont, false, revealItalic, revIndent);
    }

    drawAmbientEffects(ctx, t, o, colors);

    // Barra de progreso elegante
    if (o.progressBar) {
      const pct = clamp(t / duration, 0, 1);
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(24, H - 16, W - 48, 3);
      ctx.fillStyle = colors.accent;
      ctx.fillRect(24, H - 16, (W - 48) * pct, 3);
      ctx.restore();
    }

    // Marca de agua redimensionable por el usuario
    if (o.handle && preset.layout !== 'social-verified') {
      const wmSize = clamp(Number(o.watermarkSize) || 14, 8, 36);
      ctx.save();
      setFont(ctx, wmSize, 600, revealFont);
      const textW = ctx.measureText(o.handle).width;
      const wy = H - Math.max(36, wmSize + 22);

      // Fondo sutil tipo cápsula de cristal para legibilidad perfecta a cualquier tamaño
      ctx.fillStyle = colors.isLightSurface ? 'rgba(255,255,255,0.72)' : 'rgba(10,12,16,0.52)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - textW / 2 - 12, wy - wmSize * 0.82, textW + 24, wmSize * 1.38, wmSize * 0.7);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = colors.isLightSurface ? '#1f242c' : 'rgba(255,255,255,0.92)';
      ctx.fillText(o.handle, W / 2, wy + wmSize * 0.12);
      ctx.restore();
    }

    if (renderOpts.showSafeZones) {
      drawSocialUIOverlay(ctx, o.handle);
    }

    ctx.filter = 'none';
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  window.ReelRenderer = Object.freeze({ W, H, draw });
})();
