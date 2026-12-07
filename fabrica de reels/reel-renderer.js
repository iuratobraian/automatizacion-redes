/* Motor de renderizado Canvas 2D para Fábrica de Reels.
 * Maneja fondos procedurales, encuadres de video, gradación de color,
 * 28 plantillas arquitectónicas, 8 formas de mostrar letras, 6 acabados,
 * 25 transiciones suaves y efectos ambientales.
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
    return window.ReelPresets.fontById[fontId]?.stack || window.ReelPresets.fontById['open-sans'].stack;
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
    if (!pal) {
      return {
        fg: preset.fg,
        secondary: preset.secondary,
        accent: preset.accent,
        tint: preset.tint || ['#141821', '#222834'],
        isLightSurface: preset.mode === 'paper' || preset.mode === 'card' || preset.mode === 'pastel' || preset.mode === 'polaroid'
      };
    }
    const forceDarkText = preset.mode === 'paper' || preset.mode === 'card' || preset.mode === 'polaroid';
    return {
      fg: forceDarkText ? preset.fg : pal.fg,
      secondary: forceDarkText ? preset.secondary : pal.secondary,
      accent: pal.accent,
      tint: pal.tint,
      isLightSurface: forceDarkText || Boolean(pal.lightCard)
    };
  }

  function videoFilterString(colorGrade) {
    switch (colorGrade) {
      case 'vivid': return 'saturate(1.38) contrast(1.1)';
      case 'warm-cine': return 'sepia(0.18) saturate(1.18) contrast(1.12) brightness(0.96)';
      case 'cool-tech': return 'hue-rotate(12deg) saturate(1.12) contrast(1.14) brightness(0.95)';
      case 'noir': return 'grayscale(1) contrast(1.32) brightness(0.95)';
      case 'retro-sepia': return 'sepia(0.45) contrast(1.08) saturate(0.92)';
      case 'duotone': return 'grayscale(0.85) contrast(1.25)';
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

  function drawProceduralBackground(ctx, t, preset, colors, o) {
    const [c0, c1] = colors.tint;
    const bgGrad = ctx.createLinearGradient(0, 0, W * 0.4, H);
    bgGrad.addColorStop(0, c0);
    bgGrad.addColorStop(1, c1);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    if (preset.mode === 'paper') {
      ctx.fillStyle = '#f4efdf';
      ctx.fillRect(0, 0, W, H);
      return;
    }

    if (preset.decor === 'sunburst') {
      ctx.save();
      ctx.translate(W * 0.5, H * 0.36);
      ctx.rotate(t * 0.08);
      for (let i = 0; i < 16; i++) {
        ctx.rotate((Math.PI * 2) / 16);
        ctx.fillStyle = i % 2 === 0 ? rgba(colors.accent, 0.08) : 'transparent';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-42, -H);
        ctx.lineTo(42, -H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    } else if (preset.decor === 'waves') {
      for (let layer = 0; layer < 4; layer++) {
        ctx.beginPath();
        const baseY = H * (0.58 + layer * 0.1);
        ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += 24) {
          const y = baseY + Math.sin(x * 0.015 + t * (0.9 + layer * 0.25) + layer) * (16 + layer * 4);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fillStyle = rgba(colors.accent, 0.07 + layer * 0.035);
        ctx.fill();
      }
    } else {
      for (let i = 0; i < 3; i++) {
        const cx = W * (0.25 + 0.45 * Math.sin(t * 0.28 + i * 2.1));
        const cy = H * (0.22 + 0.55 * Math.cos(t * 0.22 + i * 1.6));
        const rad = Math.max(W, H) * 0.52;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
        g.addColorStop(0, i === 0 ? rgba(colors.accent, 0.28) : rgba(i === 1 ? c1 : c0, 0.48));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }

  function paintBackground(ctx, t, preset, colors, o, video) {
    const hasVideo = Boolean(video && video.src && video.readyState >= 2);
    const dur = Math.max(1, Number(o.duration) || 8);
    const prog = clamp(t / dur, 0, 1);
    const framing = o.framing || 'full';

    drawProceduralBackground(ctx, t, preset, colors, o);

    let mediaBounds = null;

    if (hasVideo) {
      const gradeFilter = videoFilterString(o.colorGrade);
      ctx.save();
      if (framing === 'framed-blur' || framing === 'tilt-card' || framing === 'polaroid') {
        ctx.filter = `blur(18px) brightness(0.55) ${gradeFilter === 'none' ? '' : gradeFilter}`.trim();
        drawVideoCover(ctx, video, 0, 0, W, H, 1.08);
        ctx.restore();

        ctx.save();
        ctx.filter = gradeFilter;
        if (framing === 'polaroid' || preset.mode === 'polaroid') {
          const pw = W - 88;
          const ph = 420;
          const px = 44;
          const py = 68;
          ctx.translate(W / 2, py + ph / 2);
          ctx.rotate(-0.025 + Math.sin(t * 0.6) * 0.005);
          ctx.shadowColor = 'rgba(0,0,0,0.48)';
          ctx.shadowBlur = 28;
          ctx.shadowOffsetY = 14;
          ctx.fillStyle = '#faf8f2';
          ctx.beginPath();
          ctx.roundRect(-pw / 2, -ph / 2, pw, ph + 56, 8);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.beginPath();
          ctx.roundRect(-pw / 2 + 18, -ph / 2 + 18, pw - 36, ph - 20, 4);
          ctx.clip();
          drawVideoCover(ctx, video, -pw / 2 + 18, -ph / 2 + 18, pw - 36, ph - 20, 1.04);
          mediaBounds = { x: px, y: py, w: pw, h: ph + 56, mode: 'top-card' };
        } else if (framing === 'tilt-card') {
          const cw = W - 96;
          const ch = 460;
          ctx.translate(W / 2, 290);
          ctx.rotate(-0.03);
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 24;
          ctx.fillStyle = colors.accent;
          ctx.beginPath();
          ctx.roundRect(-cw / 2 + 8, -ch / 2 + 8, cw, ch, 20);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.roundRect(-cw / 2, -ch / 2, cw, ch, 20);
          ctx.clip();
          drawVideoCover(ctx, video, -cw / 2, -ch / 2, cw, ch, 1.03);
          ctx.strokeStyle = 'rgba(255,255,255,0.6)';
          ctx.lineWidth = 3;
          ctx.strokeRect(-cw / 2, -ch / 2, cw, ch);
          mediaBounds = { x: 48, y: 60, w: cw, h: ch, mode: 'top-card' };
        } else {
          const mx = 28, my = 56, mw = W - 56, mh = H - 112;
          ctx.shadowColor = 'rgba(0,0,0,0.5)';
          ctx.shadowBlur = 32;
          ctx.fillStyle = '#090b0e';
          ctx.beginPath();
          ctx.roundRect(mx, my, mw, mh, 26);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.roundRect(mx, my, mw, mh, 26);
          ctx.clip();
          drawVideoCover(ctx, video, mx, my, mw, mh, 1.02 + prog * 0.05);
          ctx.strokeStyle = rgba(colors.accent, 0.5);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(mx, my, mw, mh, 26);
          ctx.stroke();
        }
        ctx.restore();
      } else if (framing === 'split-top') {
        const mh = Math.round(H * 0.44);
        ctx.filter = gradeFilter;
        ctx.beginPath();
        ctx.roundRect(24, 28, W - 48, mh, 20);
        ctx.clip();
        drawVideoCover(ctx, video, 24, 28, W - 48, mh, 1.03 + prog * 0.04);
        ctx.restore();
        ctx.strokeStyle = rgba(colors.accent, 0.65);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(24, 28, W - 48, mh, 20);
        ctx.stroke();
        mediaBounds = { x: 24, y: 28, w: W - 48, h: mh, mode: 'split-top' };
      } else if (framing === 'cinema-wide') {
        ctx.filter = gradeFilter;
        const barH = 128;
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
        const zoom = framing === 'ken-burns' ? lerp(1.0, 1.13, prog) : 1.0;
        const panX = framing === 'ken-burns' ? Math.sin(prog * Math.PI) * -14 : 0;
        const panY = framing === 'ken-burns' ? Math.cos(prog * Math.PI) * -8 : 0;
        drawVideoCover(ctx, video, 0, 0, W, H, zoom, panX, panY);
        ctx.restore();
      }
    }

    if (o.bgEffect === 'pulse-beat') {
      const beat = Math.pow(Math.abs(Math.sin(t * Math.PI * 1.9)), 6);
      if (beat > 0.05) {
        const g = ctx.createRadialGradient(W / 2, H / 2, W * 0.15, W / 2, H / 2, H * 0.65);
        g.addColorStop(0, rgba(colors.accent, beat * 0.12));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
    }

    if (preset.mode === 'neon') {
      ctx.strokeStyle = rgba(colors.accent, 0.16);
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    } else if (o.grid > 0 && preset.mode !== 'paper' && framing !== 'split-top') {
      ctx.strokeStyle = `rgba(255,255,255,${o.grid * 0.2})`;
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    }

    if (preset.mode !== 'paper') {
      const shadeStrength = framing === 'split-top' ? o.shade * 0.35 : o.shade;
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, `rgba(0,0,0,${shadeStrength * 0.72})`);
      grad.addColorStop(0.5, `rgba(0,0,0,${shadeStrength * 0.45})`);
      grad.addColorStop(1, `rgba(0,0,0,${shadeStrength * 0.85})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    const [t0, t1] = colors.tint;
    const tintGrad = ctx.createLinearGradient(0, 0, W, H);
    tintGrad.addColorStop(0, t0);
    tintGrad.addColorStop(1, t1);
    const tintAlpha = o.colorGrade === 'duotone'
      ? (hasVideo ? 0.46 : 0.7)
      : (hasVideo ? 0.18 : 0.35);
    if (preset.mode !== 'paper') {
      ctx.save();
      ctx.globalAlpha = tintAlpha;
      ctx.fillStyle = tintGrad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    return mediaBounds;
  }

  function drawTemplateDecor(ctx, t, preset, colors, o, index, blockInfo, mediaBounds) {
    const decor = preset.decor;
    const accent = colors.accent;

    if (preset.mode === 'paper') {
      ctx.strokeStyle = '#c4d1da';
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      for (let yy = 28; yy < H; yy += 32) {
        ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#d78484';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(36, 0); ctx.lineTo(36, H); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.shadowColor = 'rgba(0,0,0,0.08)';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.roundRect(48, blockInfo.top - 42, W - 90, blockInfo.height + 84, 14);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = rgba(accent, 0.28);
      ctx.save();
      ctx.translate(W / 2, blockInfo.top - 44);
      ctx.rotate(-0.04);
      ctx.fillRect(-52, -10, 104, 22);
      ctx.restore();
    }

    if (preset.mode === 'cinema' && o.framing !== 'cinema-wide') {
      ctx.fillStyle = '#060608';
      ctx.fillRect(0, 0, W, 114);
      ctx.fillRect(0, H - 114, W, 114);
      ctx.fillStyle = rgba(accent, 0.65);
      ctx.font = '600 10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('2.39:1 · 24FPS', 28, 92);
      ctx.textAlign = 'right';
      ctx.fillText(`REEL // ${String(index + 1).padStart(2, '0')}`, W - 28, 92);
    }

    if (decor === 'frame' || decor === 'outline') {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = preset.mode === 'neon' ? 0.9 : 0.72;
      ctx.lineWidth = preset.mode === 'outline' ? 4 : 2.5;
      if (preset.mode === 'neon') {
        ctx.shadowColor = accent;
        ctx.shadowBlur = 16;
      }
      ctx.beginPath();
      ctx.roundRect(22, 24, W - 44, H - 48, preset.mode === 'neon' ? 14 : 6);
      ctx.stroke();
      ctx.restore();
    }

    if (decor === 'glass' || decor === 'soft-card' || decor === 'polaroid' || (colors.isLightSurface && !['paper', 'card'].includes(preset.mode))) {
      const isLightCard = decor === 'soft-card' || decor === 'polaroid' || colors.isLightSurface;
      const gx = 28;
      const gy = blockInfo.top - 30;
      const gw = W - 56;
      const gh = blockInfo.height + 60;
      ctx.save();
      ctx.fillStyle = decor === 'polaroid'
        ? 'rgba(252, 250, 244, 0.95)'
        : isLightCard
          ? 'rgba(255, 246, 252, 0.9)'
          : 'rgba(18, 25, 38, 0.58)';
      ctx.shadowColor = 'rgba(0,0,0,0.32)';
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.roundRect(gx, gy, gw, gh, decor === 'polaroid' ? 10 : 22);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = isLightCard ? rgba(accent, 0.45) : 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    if (decor === 'card') {
      const ch = clamp(blockInfo.height + 120, 250, H - 120);
      const cy = clamp(blockInfo.top - 78, 56, H - ch - 56);
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 30;
      ctx.beginPath();
      ctx.roundRect(28, cy, W - 56, ch, 20);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(64, cy + 40, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = '700 14px sans-serif';
      ctx.fillText((o.handle.replace(/^@/, '')[0] || 'R').toUpperCase(), 64, cy + 45);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1b1d24';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(o.handle || '@tu_cuenta', 92, cy + 37);
      ctx.fillStyle = '#6c7480';
      ctx.font = '500 10px sans-serif';
      ctx.fillText(`Reel #${String(index + 1).padStart(2, '0')} · Publicación`, 92, cy + 52);
      ctx.strokeStyle = '#eaedf2';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(46, cy + 68); ctx.lineTo(W - 46, cy + 68); ctx.stroke();
      ctx.restore();
    }

    if (decor === 'lower-box') {
      const boxY = clamp(blockInfo.top - 28, H * 0.42, H - blockInfo.height - 90);
      ctx.save();
      const grad = ctx.createLinearGradient(0, boxY - 40, 0, H);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.18, 'rgba(0,0,0,0.68)');
      grad.addColorStop(1, 'rgba(0,0,0,0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, boxY - 40, W, H - (boxY - 40));
      ctx.restore();
    }

    if (decor === 'poster-bar' || decor === 'editorial') {
      ctx.fillStyle = accent;
      ctx.fillRect(42, blockInfo.top - 22, 108, decor === 'poster-bar' ? 6 : 2);
      if (decor === 'poster-bar') {
        ctx.save();
        ctx.fillStyle = rgba(accent, 0.1);
        ctx.font = '900 140px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(String(index + 1).padStart(2, '0'), W - 24, 150);
        ctx.restore();
      }
    }

    if (decor === 'corner') {
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, 38);
      ctx.fillStyle = '#fff';
      ctx.font = '700 10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`FÁBRICA EDITION · #${String(index + 1).padStart(2, '0')}`, 20, 23);
      ctx.textAlign = 'right';
      ctx.fillText(o.handle || '@STUDIO', W - 20, 23);
    }

    if (decor === 'minimal') {
      ctx.strokeStyle = rgba(colors.fg, 0.35);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(42, 62); ctx.lineTo(W - 42, 62); ctx.stroke();
      ctx.fillStyle = colors.fg;
      ctx.font = '600 10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`INDEX / ${String(index + 1).padStart(2, '0')}`, 42, 50);
    }

    if (decor === 'terminal') {
      ctx.fillStyle = 'rgba(4,12,8,0.82)';
      ctx.strokeStyle = rgba(accent, 0.55);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(24, blockInfo.top - 64, W - 48, blockInfo.height + 104, 10);
      ctx.fill();
      ctx.stroke();
      ['#ff5f57', '#febc2e', '#28c840'].forEach((c, idx) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(46 + idx * 16, blockInfo.top - 42, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = rgba(accent, 0.85);
      ctx.font = '600 11px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`> ./reel_${String(index + 1).padStart(2, '0')}.sh`, 104, blockInfo.top - 38);
    }

    if (decor === 'vhs') {
      const secs = Math.floor(t);
      const ms = Math.floor((t % 1) * 100);
      const tc = `00:00:${String(secs).padStart(2, '0')}:${String(ms).padStart(2, '0')}`;
      ctx.save();
      ctx.fillStyle = '#ff4444';
      if (Math.floor(t * 2) % 2 === 0) {
        ctx.beginPath(); ctx.arc(40, 44, 6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 13px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('REC', 54, 48);
      ctx.textAlign = 'right';
      ctx.fillText(tc, W - 32, 48);
      ctx.fillText('SP · PLAY ▶', W - 32, H - 36);
      ctx.restore();
    }

    if (decor === 'rings') {
      ctx.save();
      ctx.strokeStyle = rgba(accent, 0.18);
      ctx.lineWidth = 1.5;
      for (let r = 90; r <= 320; r += 55) {
        ctx.beginPath();
        ctx.arc(W - 30, 80, r + Math.sin(t + r) * 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (decor === 'dots' || decor === 'halftone') {
      ctx.save();
      ctx.fillStyle = rgba(accent, decor === 'halftone' ? 0.24 : 0.18);
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 6; col++) {
          ctx.beginPath();
          ctx.arc(32 + col * 18, 36 + row * 18, 3.2 - row * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (decor === 'halftone') {
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 6;
        ctx.strokeRect(18, 18, W - 36, H - 36);
      }
      ctx.restore();
    }

    if (decor === 'diagonal') {
      ctx.save();
      ctx.fillStyle = rgba(accent, 0.85);
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        const x0 = W - 130 + k * 28;
        ctx.moveTo(x0, 0); ctx.lineTo(x0 + 14, 0); ctx.lineTo(x0 - 44, 90); ctx.lineTo(x0 - 58, 90);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    if (decor === 'duotone') {
      ctx.save();
      ctx.strokeStyle = rgba(accent, 0.75);
      ctx.lineWidth = 3;
      ctx.strokeRect(26, 26, W - 52, H - 52);
      ctx.fillStyle = accent;
      ctx.fillRect(26, 26, 92, 10);
      ctx.fillRect(W - 118, H - 36, 92, 10);
      ctx.restore();
    }

    if (decor === 'quote-marks') {
      ctx.save();
      ctx.fillStyle = rgba(accent, 0.3);
      ctx.font = '700 120px Georgia,serif';
      ctx.textAlign = 'left';
      ctx.fillText('“', 34, blockInfo.top + 36);
      ctx.restore();
    }

    if (decor === 'split-panel' && !mediaBounds) {
      ctx.save();
      ctx.fillStyle = rgba('#0b0e14', 0.78);
      ctx.beginPath();
      ctx.roundRect(22, blockInfo.top - 30, W - 44, blockInfo.height + 64, 18);
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.5);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawAmbientEffects(ctx, t, o, colors) {
    const eff = o.bgEffect || 'none';
    if (eff === 'none') return;

    if (eff === 'particles') {
      ctx.save();
      for (let i = 0; i < 20; i++) {
        const px = (hash2(i * 3.1) * W + Math.sin(t * (0.3 + hash2(i)) + i) * 28 + W) % W;
        const py = ((hash2(i * 7.3) * H - t * (16 + hash2(i * 2) * 24)) % H + H) % H;
        const rad = 2 + hash2(i * 5.2) * 6;
        ctx.fillStyle = rgba(i % 3 === 0 ? colors.accent : '#ffffff', 0.08 + hash2(i * 9) * 0.14);
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (eff === 'scanlines') {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let y = 0; y < H; y += 4) {
        ctx.fillRect(0, y, W, 1);
      }
      ctx.restore();
    } else if (eff === 'vignette') {
      const vg = ctx.createRadialGradient(W / 2, H / 2, W * 0.28, W / 2, H / 2, H * 0.65);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.62)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    } else if (eff === 'light-leak') {
      ctx.save();
      const lx = W * (0.85 + 0.15 * Math.sin(t * 0.8));
      const ly = H * (0.25 + 0.2 * Math.cos(t * 0.6));
      const lg = ctx.createRadialGradient(lx, ly, 4, lx, ly, W * 0.65);
      lg.addColorStop(0, rgba(colors.accent, 0.25));
      lg.addColorStop(0.5, 'rgba(255,140,80,0.08)');
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    } else if (eff === 'grain') {
      ctx.save();
      const bucket = Math.floor(t * 14);
      for (let i = 0; i < 160; i++) {
        const gx = hash2(bucket * 131 + i * 3.7) * W;
        const gy = hash2(bucket * 97 + i * 7.1) * H;
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.09)';
        ctx.fillRect(gx, gy, 1.5, 1.5);
      }
      ctx.restore();
    }
  }

  function transitionFrame(id, progress, index) {
    const p = clamp(progress, 0, 1);
    const e = easeOutCubic(p);
    const q = 1 - e;
    let alpha = e, dx = 0, dy = 0, scale = 1, scaleY = 1, angle = 0, blur = 0, glow = 0;

    switch (id) {
      case 'fade-down': dy = -28 * q; break;
      case 'slide-left': dx = -84 * q; break;
      case 'slide-right': dx = 84 * q; break;
      case 'zoom-in': scale = 0.68 + 0.32 * easeOutBack(p); break;
      case 'zoom-out': scale = 1.32 - 0.32 * e; break;
      case 'pop': scale = 0.45 + 0.55 * easeOutBack(p); break;
      case 'bounce-up': dy = 38 * (1 - easeOutBack(p)); break;
      case 'rotate-in': angle = -0.2 * q; scale = 0.84 + 0.16 * e; break;
      case 'flip-horizontal': scale = Math.max(0.04, Math.abs(Math.cos((1 - e) * Math.PI * 0.5))); break;
      case 'flip-vertical': scaleY = Math.max(0.04, Math.abs(Math.cos((1 - e) * Math.PI * 0.5))); break;
      case 'blur-in': blur = Math.ceil(9 * q); break;
      case 'glitch':
        if (p < 0.78) { dx = (index % 2 ? 1 : -1) * (1 - p) * 14; dy = (index % 3 - 1) * (1 - p) * 4; }
        alpha = p < 0.18 ? 0.3 : 1;
        break;
      case 'neon-pulse': glow = 20 * Math.sin(p * Math.PI); break;
      case 'drop-in': dy = -90 * Math.pow(1 - p, 2); scale = 0.92 + 0.08 * e; break;
      case 'elastic': scale = 1 + 0.22 * Math.sin(p * Math.PI * 2.5) * (1 - p); break;
      case 'tracking': scale = 1 + 0.34 * q; break;
      case 'swing': angle = 0.18 * Math.sin(p * Math.PI * 3) * (1 - p); break;
      case 'stamp': scale = 1.65 - 0.65 * easeOutBack(p); angle = -0.1 * q; break;
      case 'fade-up':
      default: dy = 26 * q; break;
    }

    const clip = ['wipe-left', 'wipe-right', 'wipe-up', 'wipe-down', 'mask-center', 'typewriter'].includes(id) ? id : null;
    return { alpha, dx, dy, scale, scaleY, angle, blur, glow, clip };
  }

  function applyTextEffectAndDraw(ctx, text, x, y, size, color, effect, accent, fontId, isHook) {
    ctx.save();
    if (effect === 'hard-shadow') {
      ctx.fillStyle = rgba('#000000', 0.78);
      ctx.fillText(text, x + 3, y + 3.5);
    } else if (effect === 'outline') {
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = Math.max(4, size * 0.18);
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y);
    } else if (effect === 'neon-glow') {
      ctx.shadowColor = accent;
      ctx.shadowBlur = 16;
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.42)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
    }

    if (effect === 'gradient-fill' && isHook) {
      const tw = Math.max(40, ctx.measureText(text).width);
      const grad = ctx.createLinearGradient(x - tw / 2, y, x + tw / 2, y + size);
      grad.addColorStop(0, color);
      grad.addColorStop(0.55, accent);
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = color;
    }

    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function drawSafeZones(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(169, 219, 114, 0.55)';
    ctx.fillStyle = 'rgba(169, 219, 114, 0.08)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    // Zona libre segura para TikTok / Reels: arriba 110px, abajo 190px, derecha 86px
    ctx.fillRect(0, 0, W, 105);
    ctx.fillRect(0, H - 190, W, 190);
    ctx.fillRect(W - 86, 105, 86, H - 295);
    ctx.strokeRect(24, 105, W - 110, H - 295);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(169, 219, 114, 0.9)';
    ctx.font = '600 10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ZONA SEGURA REELS / TIKTOK (solo vista previa)', 32, 122);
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
      ctx.font = '700 24px sans-serif';
      ctx.fillText('Importa o genera ideas', W / 2, H / 2 - 10);
      ctx.fillStyle = '#9ba3aa';
      ctx.font = '13px sans-serif';
      ctx.fillText('para ver la magia en tiempo real', W / 2, H / 2 + 18);
      return;
    }

    const preset = window.ReelPresets.templateById[o.style] || window.ReelPresets.templates[0];
    const colors = resolveColors(preset, o.palette);
    const mediaBounds = paintBackground(ctx, t, preset, colors, o, video);

    const align = preset.align || 'left';
    const marginX = 44;
    const maxW = W - marginX * 2;
    const x = align === 'center' ? W / 2 : marginX;
    const textScale = Number(o.textScale) || 1;
    const scale = (preset.scale || 1) * textScale;

    let gSize = (preset.mode === 'poster' ? 38 : preset.mode === 'subtitle' ? 27 : preset.mode === 'card' ? 25 : 30) * scale;
    let rSize = (preset.mode === 'paper' ? 25 : preset.mode === 'subtitle' ? 23 : 19) * scale;

    const hookText = (preset.upper || o.uppercaseHook) ? row.hook.toLocaleUpperCase() : row.hook;
    const revealText = row.reveal || '';

    const textMode = o.textMode || 'word';
    const isTwoAct = textMode === 'two-act';
    const availableH = mediaBounds ? (H - (mediaBounds.y + mediaBounds.h) - 110) : (H - 220);

    let gLines = [];
    let rLines = [];
    for (let attempt = 0; attempt < 14; attempt++) {
      gLines = wrapLines(ctx, hookText, maxW - 12, o.font, gSize, 800);
      rLines = wrapLines(ctx, revealText, maxW - 12, o.font, rSize, 600, preset.mode === 'paper');
      const gH = gLines.length * gSize * 1.22;
      const rH = rLines.length * rSize * 1.36;
      const total = isTwoAct ? Math.max(gH, rH + gH * 0.72 + 24) : (gH + 26 + rH);
      if (total <= availableH || gSize <= 15) break;
      gSize *= 0.92;
      rSize *= 0.92;
    }

    const lineH = gSize * 1.24;
    const rLineH = rSize * 1.36;
    const blockH = gLines.length * lineH + 24 + rLines.length * rLineH;

    let posFrac = o.position === 'top' ? 0.19 : o.position === 'bottom' ? 0.68 : 0.45;
    if (preset.mode === 'subtitle') posFrac = 0.62;
    let topY = clamp(H * posFrac - blockH * 0.44, 96, Math.max(96, H - 115 - blockH));

    if (mediaBounds) {
      const belowMedia = mediaBounds.y + mediaBounds.h + 46;
      topY = clamp(belowMedia, 96, Math.max(96, H - 105 - blockH));
    } else if (preset.mode === 'cinema') {
      topY = clamp(H * 0.42 - blockH * 0.42, 134, H - 134 - blockH);
    }

    drawTemplateDecor(ctx, t, preset, colors, o, index, { top: topY, height: blockH }, mediaBounds);

    let hookColor = colors.fg;
    let revealColor = colors.secondary;
    if (preset.mode === 'card') { hookColor = '#1c2028'; revealColor = '#4c5460'; }
    if (preset.mode === 'paper') { hookColor = '#1f2833'; revealColor = '#a83c36'; }

    // Etiqueta opcional sobre el gancho
    const badgeText = (row.badge || '').trim();
    if (badgeText) {
      ctx.save();
      setFont(ctx, 11, 700, o.font);
      const bw = ctx.measureText(badgeText.toUpperCase()).width + 22;
      const bx = align === 'center' ? W / 2 - bw / 2 : marginX;
      const by = topY - 46;
      ctx.fillStyle = rgba(colors.accent, preset.mode === 'card' || preset.mode === 'paper' ? 0.16 : 0.92);
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 22, 11);
      ctx.fill();
      ctx.fillStyle = preset.mode === 'card' || preset.mode === 'paper' ? colors.accent : '#101216';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText.toUpperCase(), bx + bw / 2, by + 11.5);
      ctx.restore();
    }

    const duration = Math.max(3, Number(o.duration) || 8);
    const revealStart = Math.max(0.85, duration * 0.34);
    const effect = o.transition || 'fade-up';
    const textEffect = o.textEffect || 'clean';

    // Función auxiliar para dibujar bloque de líneas según textMode
    function renderTextBlock(lines, startT, blockDur, baseY, size, lineHeight, color, weight, isHook, italic = false) {
      let curY = baseY;
      const allWords = lines.flatMap(l => l.split(' '));
      const totalWords = Math.max(1, allWords.length);
      let globalWordIdx = 0;
      const activeWordFloat = clamp((t - startT) / Math.max(0.4, blockDur * 0.85), 0, 1) * totalWords;

      lines.forEach((line, li) => {
        setFont(ctx, size, weight, o.font, italic);
        const lineW = ctx.measureText(line).width;
        const lineStartX = align === 'center' ? x - lineW / 2 : x;

        if (textMode === 'boxed-lines' || textEffect === 'pill-bg') {
          const lineBegin = startT + li * 0.16;
          const la = clamp((t - lineBegin) / 0.32, 0, 1);
          if (la > 0) {
            const f = transitionFrame(effect, la, li);
            ctx.save();
            ctx.globalAlpha = f.alpha;
            ctx.translate(lineStartX + lineW / 2 + f.dx, curY + lineHeight / 2 + f.dy);
            ctx.rotate(f.angle);
            ctx.scale(f.scale, f.scaleY);
            const padX = 14, padY = 6;
            ctx.fillStyle = textMode === 'boxed-lines'
              ? (isHook ? colors.accent : rgba('#0d1016', 0.86))
              : rgba('#090b10', 0.72);
            ctx.beginPath();
            ctx.roundRect(-lineW / 2 - padX, -size / 2 - padY, lineW + padX * 2, size + padY * 2, 10);
            ctx.fill();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const fgColor = textMode === 'boxed-lines' && isHook ? '#111317' : color;
            applyTextEffectAndDraw(ctx, line, 0, 1, size, fgColor, textEffect === 'pill-bg' ? 'clean' : textEffect, colors.accent, o.font, isHook);
            ctx.restore();
          }
          curY += lineHeight + (textMode === 'boxed-lines' ? 6 : 2);
          return;
        }

        if (textMode === 'line-by-line' || textMode === 'block') {
          const lineBegin = textMode === 'block' ? startT : startT + li * 0.2;
          const la = clamp((t - lineBegin) / 0.36, 0, 1);
          if (la > 0) {
            const f = transitionFrame(effect, la, li);
            ctx.save();
            ctx.globalAlpha = f.alpha;
            if (f.blur) ctx.filter = `blur(${f.blur}px)`;
            ctx.translate(lineStartX + lineW / 2 + f.dx, curY + size / 2 + f.dy);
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
            applyTextEffectAndDraw(ctx, line, 0, 0, size, color, textEffect, colors.accent, o.font, isHook);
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
            applyTextEffectAndDraw(ctx, visibleSlice + (showCursor ? '|' : ''), lineStartX, curY, size, color, textEffect, colors.accent, o.font, isHook);
            ctx.restore();
          }
          curY += lineHeight;
          return;
        }

        // Palabra por palabra / Karaoke cápsula / Karaoke iluminado
        const words = line.split(' ');
        let cursor = lineStartX;
        const spaceW = ctx.measureText(' ').width;
        for (const word of words) {
          const wi = globalWordIdx++;
          const wordW = ctx.measureText(word).width;
          const isKaraoke = textMode === 'karaoke-pill' || textMode === 'karaoke-color';

          if (isKaraoke) {
            const appeared = t >= startT;
            if (appeared) {
              const isActive = Math.floor(activeWordFloat) === wi && t >= startT && t <= startT + blockDur;
              const isPast = wi < Math.floor(activeWordFloat);
              ctx.save();
              ctx.translate(cursor + wordW / 2, curY + size / 2);
              if (isActive) ctx.scale(1.08, 1.08);
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';

              if (textMode === 'karaoke-pill' && isActive) {
                ctx.fillStyle = colors.accent;
                ctx.beginPath();
                ctx.roundRect(-wordW / 2 - 9, -size * 0.58, wordW + 18, size * 1.16, 9);
                ctx.fill();
                applyTextEffectAndDraw(ctx, word, 0, 1, size, '#101216', 'clean', colors.accent, o.font, false);
              } else if (textMode === 'karaoke-color') {
                ctx.globalAlpha = isActive || isPast ? 1 : 0.42;
                const col = isActive ? colors.accent : color;
                applyTextEffectAndDraw(ctx, word, 0, 0, size, col, textEffect, colors.accent, o.font, isHook);
              } else {
                ctx.globalAlpha = isPast || isActive ? 1 : 0.72;
                applyTextEffectAndDraw(ctx, word, 0, 0, size, color, textEffect, colors.accent, o.font, isHook);
              }
              ctx.restore();
            }
          } else {
            const wordBegin = startT + wi * 0.1;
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
                ctx.fillStyle = '#ff3f9b'; ctx.fillText(word, -3, 0);
                ctx.fillStyle = '#36f4ff'; ctx.fillText(word, 3, 0);
              }
              if (f.glow > 0) {
                ctx.shadowColor = colors.accent;
                ctx.shadowBlur = f.glow;
              }
              applyTextEffectAndDraw(ctx, word, 0, 0, size, color, textEffect, colors.accent, o.font, isHook);
              ctx.restore();
            }
          }
          cursor += wordW + spaceW;
        }
        curY += lineHeight;
      });
    }

    if (isTwoAct) {
      // Escena 1: Gancho protagonista; luego sube ligeramente / se compacta mientras entra la Revelación
      const actBlend = easeOutCubic(clamp((t - (revealStart - 0.35)) / 0.45, 0, 1));
      const hookScale = lerp(1.06, 0.78, actBlend);
      const hookYShift = lerp(blockH * 0.14, 0, actBlend);
      ctx.save();
      ctx.globalAlpha = lerp(1, 0.78, actBlend);
      renderTextBlock(gLines, 0.08, revealStart - 0.2, topY + hookYShift, gSize * hookScale, lineH * hookScale, hookColor, 800, true, false);
      ctx.restore();
      const revealY = topY + gLines.length * lineH * 0.78 + 20;
      renderTextBlock(rLines, revealStart, duration - revealStart - 0.4, revealY, rSize * 1.06, rLineH * 1.06, revealColor, 600, false, preset.mode === 'paper');
    } else {
      renderTextBlock(gLines, 0.1, revealStart - 0.15, topY, gSize, lineH, hookColor, 800, true, false);
      const revealY = topY + gLines.length * lineH + (textMode === 'boxed-lines' ? 24 : 18);
      renderTextBlock(rLines, revealStart, duration - revealStart - 0.3, revealY, rSize, rLineH, revealColor, 600, false, preset.mode === 'paper');
    }

    drawAmbientEffects(ctx, t, o, colors);

    // Barra de progreso integrada en el reel
    if (o.progressBar) {
      const pct = clamp(t / duration, 0, 1);
      ctx.save();
      ctx.fillStyle = rgba('#ffffff', 0.16);
      ctx.fillRect(24, H - 18, W - 48, 3.5);
      ctx.fillStyle = colors.accent;
      ctx.fillRect(24, H - 18, (W - 48) * pct, 3.5);
      ctx.restore();
    }

    if (o.handle && preset.mode !== 'card') {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.globalAlpha = 0.88;
      setFont(ctx, 12, 600, o.font);
      ctx.fillStyle = colors.isLightSurface ? '#2d333b' : '#ffffff';
      ctx.fillText(o.handle, W / 2, H - 36);
      ctx.restore();
    }

    if (renderOpts.showSafeZones) {
      drawSafeZones(ctx);
    }

    ctx.filter = 'none';
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  window.ReelRenderer = Object.freeze({ W, H, draw });
})();
