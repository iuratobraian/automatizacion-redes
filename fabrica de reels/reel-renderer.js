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
    const fixedLightModes = ['paper', 'card', 'polaroid', 'aesthetic-play', 'scrapbook', 'arch', 'story-card'];
    if (!pal) {
      return {
        fg: preset.fg,
        secondary: preset.secondary,
        accent: preset.accent,
        tint: preset.tint || ['#141821', '#222834'],
        isLightSurface: fixedLightModes.includes(preset.mode) || preset.mode === 'pastel'
      };
    }
    const forceDarkText = ['paper', 'card', 'polaroid', 'story-card'].includes(preset.mode);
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
      // Filtros de la mejora de fotos (aproximación con filtros CSS, sirven para fotos y videos)
      case 'f-mejorada': return 'brightness(1.04) contrast(1.06) saturate(1.1)';
      case 'f-calido': return 'brightness(1.04) contrast(1.05) saturate(1.12) sepia(0.18)';
      case 'f-frio': return 'brightness(1.03) contrast(1.05) saturate(1.04) hue-rotate(-12deg)';
      case 'f-vivido': return 'brightness(1.03) contrast(1.1) saturate(1.38)';
      case 'f-suave': return 'brightness(1.08) contrast(0.9) saturate(0.88)';
      case 'f-cine': return 'brightness(0.95) contrast(1.16) saturate(0.86) sepia(0.1)';
      case 'f-vintage': return 'brightness(1.05) contrast(0.94) saturate(0.8) sepia(0.36)';
      case 'f-luminoso': return 'brightness(1.13) contrast(1.02) saturate(1.06)';
      case 'f-bn': return 'grayscale(1) contrast(1.06) brightness(1.03)';
      default: return 'none';
    }
  }

  function computeCameraMotion(t, dur, motionId, framing, preset) {
    const prog = clamp(t / Math.max(1, dur), 0, 1);
    const resolved = (!motionId || motionId === 'auto')
      ? (preset?.defaults?.cameraMotion || (framing === 'ken-burns' ? 'zoom-in-slow' : 'static'))
      : motionId;

    let zoom = 1.02;
    let panX = 0;
    let panY = 0;
    let rot = 0;

    switch (resolved) {
      case 'static':
      case 'still':
        zoom = 1.0;
        break;
      case 'zoom-in-slow':
        zoom = lerp(1.0, 1.15, prog);
        panX = Math.sin(prog * Math.PI) * -10;
        panY = Math.cos(prog * Math.PI) * -6;
        break;
      case 'zoom-out-slow':
        zoom = lerp(1.18, 1.02, easeOutCubic(prog));
        panY = lerp(-8, 6, prog);
        break;
      case 'pan-left':
        zoom = 1.14;
        panX = lerp(22, -22, prog);
        break;
      case 'pan-right':
        zoom = 1.14;
        panX = lerp(-22, 22, prog);
        break;
      case 'pan-up':
        zoom = 1.14;
        panY = lerp(24, -24, prog);
        break;
      case 'float-handheld':
        zoom = 1.08 + Math.sin(t * 0.9) * 0.015;
        panX = Math.sin(t * 1.15) * 9 + Math.cos(t * 0.55) * 4;
        panY = Math.cos(t * 0.95) * 8 + Math.sin(t * 0.45) * 4;
        rot = Math.sin(t * 0.75) * 0.008;
        break;
      case 'pulse-zoom': {
        const beat = Math.pow(Math.abs(Math.sin(t * Math.PI * 1.6)), 4);
        zoom = 1.03 + beat * 0.075;
        break;
      }
      case 'dutch-drift':
        zoom = 1.14;
        rot = lerp(-0.028, 0.028, prog);
        panX = Math.sin(prog * Math.PI) * 10;
        break;
      case 'whip-enter': {
        const enter = easeOutCubic(clamp(t / 0.55, 0, 1));
        zoom = lerp(1.36, 1.05, enter) + prog * 0.04;
        panX = lerp(-42, 0, enter);
        rot = lerp(-0.04, 0, enter);
        break;
      }
      default:
        zoom = framing === 'ken-burns' ? lerp(1.0, 1.12, prog) : 1.0;
        break;
    }
    return { zoom, panX, panY, rot };
  }

  function isMediaReady(src) {
    if (!src) return false;
    if (src instanceof HTMLCanvasElement || src.tagName === 'CANVAS') {
      return Boolean(src.width > 0 && src.height > 0);
    }
    if (src instanceof HTMLImageElement || src.tagName === 'IMG') {
      return Boolean(src.complete && src.naturalWidth > 0);
    }
    if (src instanceof HTMLVideoElement || src.tagName === 'VIDEO') {
      return Boolean(src.src && src.readyState >= 2 && src.videoWidth > 0);
    }
    return false;
  }

  function mediaDimensions(src) {
    if (!src) return { w: 540, h: 960 };
    if (src instanceof HTMLCanvasElement || src.tagName === 'CANVAS') {
      return { w: src.width || 540, h: src.height || 960 };
    }
    if (src instanceof HTMLImageElement || src.tagName === 'IMG') {
      return { w: src.naturalWidth || 540, h: src.naturalHeight || 960 };
    }
    return { w: src.videoWidth || 540, h: src.videoHeight || 960 };
  }

  function drawSingleMediaCover(ctx, src, rx, ry, rw, rh, zoom = 1, panX = 0, panY = 0, rot = 0) {
    if (!isMediaReady(src)) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const { w: vw, h: vh } = mediaDimensions(src);
    const s = Math.max(rw / vw, rh / vh) * zoom;
    const dw = vw * s;
    const dh = vh * s;
    const cx = rx + rw / 2;
    const cy = ry + rh / 2;
    if (rot) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.drawImage(src, -dw / 2 + panX, -dh / 2 + panY, dw, dh);
      ctx.restore();
    } else {
      const dx = rx + (rw - dw) / 2 + panX;
      const dy = ry + (rh - dh) / 2 + panY;
      ctx.drawImage(src, dx, dy, dw, dh);
    }
  }

  function drawVideoCover(ctx, mediaInput, rx, ry, rw, rh, zoom = 1, panX = 0, panY = 0, rot = 0) {
    // Soporte directo para elemento HTMLVideoElement / HTMLImageElement
    if (!mediaInput || mediaInput.tagName) {
      drawSingleMediaCover(ctx, mediaInput, rx, ry, rw, rh, zoom, panX, panY, rot);
      return;
    }

    const ms = mediaInput;
    const cur = ms.current;
    const prev = ms.prev;
    const uScale = Number(ms.userScale) || 1;
    const uDx = Number(ms.userOffsetX) || 0;
    const uDy = Number(ms.userOffsetY) || 0;
    const fZoom = zoom * uScale;
    const fPanX = panX + uDx;
    const fPanY = panY + uDy;

    const p = clamp(ms.transitionProgress ?? 1, 0, 1);
    const tx = ms.transition || 'none';
    const hasTransition = p < 0.999 && tx !== 'none' && isMediaReady(prev) && isMediaReady(cur);

    if (!hasTransition) {
      drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
      return;
    }

    const e = easeOutCubic(p);
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.clip();

    switch (tx) {
      case 'crossfade':
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.save();
        ctx.globalAlpha = e;
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.restore();
        break;

      case 'slide-left':
        drawSingleMediaCover(ctx, prev, rx - rw * e, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        drawSingleMediaCover(ctx, cur, rx + rw * (1 - e), ry, rw, rh, fZoom, fPanX, fPanY, rot);
        break;

      case 'slide-right':
        drawSingleMediaCover(ctx, prev, rx + rw * e, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        drawSingleMediaCover(ctx, cur, rx - rw * (1 - e), ry, rw, rh, fZoom, fPanX, fPanY, rot);
        break;

      case 'slide-up':
        drawSingleMediaCover(ctx, prev, rx, ry - rh * e, rw, rh, fZoom, fPanX, fPanY, rot);
        drawSingleMediaCover(ctx, cur, rx, ry + rh * (1 - e), rw, rh, fZoom, fPanX, fPanY, rot);
        break;

      case 'whip-pan': {
        const blurPx = Math.sin(p * Math.PI) * 7;
        ctx.save();
        if (blurPx > 0.5) ctx.filter = `${ctx.filter && ctx.filter !== 'none' ? ctx.filter + ' ' : ''}blur(${blurPx.toFixed(1)}px)`;
        drawSingleMediaCover(ctx, prev, rx - rw * e, ry, rw, rh, fZoom * 1.06, fPanX, fPanY, rot);
        drawSingleMediaCover(ctx, cur, rx + rw * (1 - e), ry, rw, rh, fZoom * 1.06, fPanX, fPanY, rot);
        ctx.restore();
        break;
      }

      case 'zoom-in':
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom * (1 + e * 0.42), fPanX, fPanY, rot);
        ctx.save();
        ctx.globalAlpha = e;
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom * lerp(0.76, 1, e), fPanX, fPanY, rot);
        ctx.restore();
        break;

      case 'zoom-out':
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom * lerp(1, 0.78, e), fPanX, fPanY, rot);
        ctx.save();
        ctx.globalAlpha = e;
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom * lerp(1.38, 1, e), fPanX, fPanY, rot);
        ctx.restore();
        break;

      case 'flash-white': {
        drawSingleMediaCover(ctx, p < 0.5 ? prev : cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const flash = Math.sin(p * Math.PI);
        ctx.fillStyle = `rgba(255,255,255,${(flash * 0.92).toFixed(3)})`;
        ctx.fillRect(rx, ry, rw, rh);
        break;
      }

      case 'fade-black': {
        drawSingleMediaCover(ctx, p < 0.5 ? prev : cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const dark = Math.sin(p * Math.PI);
        ctx.fillStyle = `rgba(0,0,0,${(dark * 0.96).toFixed(3)})`;
        ctx.fillRect(rx, ry, rw, rh);
        break;
      }

      case 'wipe-diagonal': {
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const shift = (rw + rh) * e;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + shift, ry);
        ctx.lineTo(rx + shift - rh * 0.65, ry + rh);
        ctx.lineTo(rx, ry + rh);
        ctx.closePath();
        ctx.clip();
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.restore();
        break;
      }

      case 'circle-reveal': {
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const maxR = Math.hypot(rw, rh) * 0.65;
        ctx.save();
        ctx.beginPath();
        ctx.arc(rx + rw / 2, ry + rh / 2, Math.max(2, maxR * e), 0, Math.PI * 2);
        ctx.clip();
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.restore();
        break;
      }

      case 'glitch-cut': {
        const showCur = p >= 0.45;
        const srcA = showCur ? cur : prev;
        const srcB = showCur ? prev : cur;
        const jitter = Math.sin(p * Math.PI) * 26;
        drawSingleMediaCover(ctx, srcA, rx, ry, rw, rh, fZoom, fPanX + jitter * 0.4, fPanY, rot);
        // Bandas horizontales glitch
        const bands = 6;
        const bh = rh / bands;
        for (let b = 0; b < bands; b++) {
          if ((b + Math.floor(p * 12)) % 2 === 0) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(rx, ry + b * bh, rw, bh);
            ctx.clip();
            const shift = ((b % 2 ? 1 : -1) * jitter);
            drawSingleMediaCover(ctx, srcB, rx + shift, ry, rw, rh, fZoom, fPanX, fPanY, rot);
            ctx.fillStyle = b % 2 ? 'rgba(54,244,255,0.16)' : 'rgba(255,63,155,0.16)';
            ctx.fillRect(rx, ry + b * bh, rw, bh);
            ctx.restore();
          }
        }
        break;
      }

      case 'laser-slice': {
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const x = rx + rw * e;
        ctx.save();
        ctx.shadowColor = 'rgba(74, 240, 255, 0.95)';
        ctx.shadowBlur = 28;
        ctx.strokeStyle = '#9efcff';
        ctx.lineWidth = Math.max(5, rw * 0.012);
        ctx.beginPath(); ctx.moveTo(x, ry); ctx.lineTo(x - rh * 0.18, ry + rh); ctx.stroke();
        ctx.restore();
        break;
      }

      case 'tetris-blocks': {
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const cols = 4; const rows = 7;
        for (let yy = 0; yy < rows; yy++) for (let xx = 0; xx < cols; xx++) {
          const threshold = ((xx + yy * 1.7) / (cols + rows)) * 0.72;
          if (e > threshold) {
            ctx.save(); ctx.beginPath();
            ctx.rect(rx + xx * rw / cols, ry + yy * rh / rows, rw / cols + 1, rh / rows + 1); ctx.clip();
            drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot); ctx.restore();
          }
        }
        break;
      }

      case 'glass-shatter': {
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.save(); ctx.strokeStyle = `rgba(220,250,255,${(0.9 * (1 - e)).toFixed(3)})`; ctx.lineWidth = 3;
        for (let n = 0; n < 12; n++) {
          const a = (n * 2.399) % (Math.PI * 2); const len = Math.max(rw, rh) * (0.18 + e * 0.55);
          ctx.beginPath(); ctx.moveTo(rx + rw / 2, ry + rh / 2); ctx.lineTo(rx + rw / 2 + Math.cos(a) * len, ry + rh / 2 + Math.sin(a) * len); ctx.stroke();
        }
        ctx.globalAlpha = e; ctx.beginPath(); ctx.rect(rx, ry, rw, rh); ctx.clip(); drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot); ctx.restore();
        break;
      }

      case 'prism-split': {
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.save(); ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.3 * (1 - e);
        drawSingleMediaCover(ctx, prev, rx - rw * 0.035 * (1 - e), ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.globalAlpha = 0.22 * (1 - e);
        drawSingleMediaCover(ctx, prev, rx + rw * 0.035 * (1 - e), ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.restore();
        break;
      }

      case 'cube-spin': {
        const splitX = rx + rw * (1 - e);
        const wPrev = Math.max(1, splitX - rx);
        const wCur = Math.max(1, rx + rw - splitX);
        if (wPrev > 2) {
          ctx.save();
          ctx.beginPath(); ctx.rect(rx, ry, wPrev, rh); ctx.clip();
          ctx.translate(rx, ry + rh / 2); ctx.scale(wPrev / rw, 1); ctx.translate(-rx, -(ry + rh / 2));
          drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
          ctx.fillStyle = `rgba(0,0,0,${(0.42 * e).toFixed(3)})`;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.restore();
        }
        if (wCur > 2) {
          ctx.save();
          ctx.beginPath(); ctx.rect(splitX, ry, wCur, rh); ctx.clip();
          ctx.translate(splitX, ry + rh / 2); ctx.scale(wCur / rw, 1); ctx.translate(-rx, -(ry + rh / 2));
          drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
          ctx.fillStyle = `rgba(0,0,0,${(0.35 * (1 - e)).toFixed(3)})`;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.restore();
        }
        ctx.fillStyle = `rgba(255,255,255,${(0.5 * Math.sin(e * Math.PI)).toFixed(3)})`;
        ctx.fillRect(splitX - 2, ry, 4, rh);
        break;
      }

      case 'portal-iris': {
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const cx = rx + rw / 2, cy = ry + rh / 2;
        const maxR = Math.hypot(rw, rh) * 0.56;
        const r = Math.max(2, maxR * e);
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.restore();
        ctx.save();
        ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 24;
        ctx.strokeStyle = `rgba(34,211,238,${(0.9 * (1 - e * 0.65)).toFixed(3)})`;
        ctx.lineWidth = Math.max(4, rw * 0.014);
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = `rgba(250,204,21,${(0.7 * (1 - e * 0.7)).toFixed(3)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, r * 0.92), 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        break;
      }

      case 'film-burn': {
        drawSingleMediaCover(ctx, e < 0.5 ? prev : cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const intensity = Math.sin(e * Math.PI);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const bx = rx + rw * (0.2 + 0.6 * e), by = ry + rh * (0.3 + 0.3 * Math.sin(e * 4));
        const g = ctx.createRadialGradient(bx, by, 8, bx, by, Math.max(rw, rh) * 0.78);
        g.addColorStop(0, `rgba(255,248,220,${(0.95 * intensity).toFixed(3)})`);
        g.addColorStop(0.35, `rgba(251,146,60,${(0.8 * intensity).toFixed(3)})`);
        g.addColorStop(0.72, `rgba(220,38,38,${(0.45 * intensity).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.restore();
        break;
      }

      case 'blinds-3d': {
        const slats = 6;
        const sw = rw / slats;
        for (let s = 0; s < slats; s++) {
          const localP = clamp((e * 1.45) - (s / slats) * 0.45, 0, 1);
          const sx = rx + s * sw;
          const flipScale = Math.max(0.04, Math.abs(Math.cos(localP * Math.PI)));
          const useCur = localP >= 0.5;
          ctx.save();
          ctx.beginPath(); ctx.rect(sx, ry, sw + 0.5, rh); ctx.clip();
          ctx.translate(sx + sw / 2, ry + rh / 2);
          ctx.scale(flipScale, 1);
          ctx.translate(-(sx + sw / 2), -(ry + rh / 2));
          drawSingleMediaCover(ctx, useCur ? cur : prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
          ctx.fillStyle = `rgba(0,0,0,${((1 - flipScale) * 0.45).toFixed(3)})`;
          ctx.fillRect(sx, ry, sw, rh);
          ctx.restore();
        }
        break;
      }

      case 'whirl-zoom': {
        const mid = e < 0.5;
        const p2 = mid ? e * 2 : (e - 0.5) * 2;
        const sc = mid ? 1 + p2 * 0.45 : 1.45 - p2 * 0.45;
        const ang = mid ? p2 * 0.22 : -(1 - p2) * 0.22;
        ctx.save();
        ctx.translate(rx + rw / 2, ry + rh / 2);
        ctx.rotate(ang);
        ctx.scale(sc, sc);
        ctx.translate(-(rx + rw / 2), -(ry + rh / 2));
        drawSingleMediaCover(ctx, mid ? prev : cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.restore();
        break;
      }

      case 'curtain-split': {
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const off = (rw / 2) * e;
        if (off < rw / 2 - 1) {
          ctx.save(); ctx.beginPath(); ctx.rect(rx, ry, rw / 2 - off, rh); ctx.clip();
          ctx.translate(-off, 0);
          drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
          ctx.restore();

          ctx.save(); ctx.beginPath(); ctx.rect(rx + rw / 2 + off, ry, rw / 2 - off, rh); ctx.clip();
          ctx.translate(off, 0);
          drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
          ctx.restore();
        }
        break;
      }

      case 'rgb-wave': {
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const strips = 12;
        const sh = rh / strips;
        for (let k = 0; k < strips; k++) {
          const sp = clamp(e * 1.4 - (k / strips) * 0.4, 0, 1);
          if (sp > 0.02) {
            const sy = ry + k * sh;
            const waveX = Math.sin(k * 0.8 + e * 10) * rw * 0.06 * (1 - sp);
            ctx.save();
            ctx.globalAlpha = sp;
            ctx.beginPath(); ctx.rect(rx, sy, rw, sh + 1); ctx.clip();
            ctx.translate(waveX, 0);
            drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
            ctx.restore();
          }
        }
        break;
      }

      case 'diamond-wipe': {
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const cx = rx + rw / 2, cy = ry + rh / 2;
        const dx = rw * 1.15 * e, dy = rh * 1.15 * e;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy - dy); ctx.lineTo(cx + dx, cy);
        ctx.lineTo(cx, cy + dy); ctx.lineTo(cx - dx, cy);
        ctx.closePath();
        ctx.save(); ctx.clip();
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        ctx.restore();
        ctx.strokeStyle = `rgba(250,204,21,${(0.9 * (1 - e * 0.55)).toFixed(3)})`;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();
        break;
      }

      default:
        drawSingleMediaCover(ctx, cur, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        break;
    }

    ctx.restore();
  }

  function drawProceduralBackground(ctx, t, preset, colors) {
    if (preset.mode === 'paper' || preset.mode === 'scrapbook') {
      ctx.fillStyle = preset.mode === 'scrapbook' ? '#f3ece0' : '#f5f0e3';
      ctx.fillRect(0, 0, W, H);
      if (preset.mode === 'scrapbook') {
        ctx.fillStyle = 'rgba(130, 110, 90, 0.08)';
        for (let x = 22; x < W; x += 26) {
          for (let y = 22; y < H; y += 26) {
            ctx.fillRect(x, y, 1.6, 1.6);
          }
        }
      }
      return;
    }

    if (preset.mode === 'aesthetic-play') {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, colors.tint[0] || '#f9f8f4');
      g.addColorStop(1, colors.tint[1] || '#ebe8df');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      return;
    }

    if (preset.mode === 'arch') {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, colors.tint[0] || '#f3ebe0');
      g.addColorStop(1, colors.tint[1] || '#dfd3c3');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      return;
    }

    if (preset.mode === 'verano-pop') {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#ff5f6d');
      g.addColorStop(0.5, '#ff9a5a');
      g.addColorStop(1, '#1ec4df');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      // Ondas multicolor orgánicas estilo Canva Verano
      const waveCols = ['rgba(255,216,77,0.34)', 'rgba(35,212,240,0.32)', 'rgba(255,95,140,0.28)'];
      waveCols.forEach((col, i) => {
        ctx.beginPath();
        const baseY = H * (0.22 + i * 0.28);
        ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += 24) {
          const y = baseY + Math.sin(x * 0.012 + t * (0.9 + i * 0.25) + i * 2) * 32;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
      });
      return;
    }

    if (preset.mode === 'aurora') {
      ctx.fillStyle = '#0c0f1d';
      ctx.fillRect(0, 0, W, H);
      const blobs = [
        { x: 0.2 + 0.3 * Math.sin(t * 0.4), y: 0.22 + 0.15 * Math.cos(t * 0.3), col: '#6e3aff', r: 340 },
        { x: 0.8 - 0.25 * Math.cos(t * 0.35), y: 0.35 + 0.2 * Math.sin(t * 0.28), col: '#00d2ff', r: 320 },
        { x: 0.5 + 0.3 * Math.sin(t * 0.25 + 2), y: 0.78 + 0.12 * Math.cos(t * 0.32), col: '#ff4fa3', r: 340 },
        { x: 0.25 + 0.2 * Math.cos(t * 0.45), y: 0.65, col: colors.accent, r: 260 }
      ];
      blobs.forEach(b => {
        const rg = ctx.createRadialGradient(b.x * W, b.y * H, 10, b.x * W, b.y * H, b.r);
        rg.addColorStop(0, rgba(b.col, 0.58));
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, W, H);
      });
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

  function paintMediaCell(ctx, hasVideo, video, x, y, w, h, radius, cam, gradeFilter, fallbackC0, fallbackC1) {
    ctx.save();
    ctx.beginPath();
    if (radius > 0) ctx.roundRect(x, y, w, h, radius);
    else ctx.rect(x, y, w, h);
    ctx.clip();
    if (hasVideo) {
      ctx.filter = gradeFilter;
      drawVideoCover(ctx, video, x, y, w, h, cam.zoom, cam.panX, cam.panY, cam.rot);
    } else {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, fallbackC0);
      g.addColorStop(1, fallbackC1);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
      // Brillo diagonal sutil de estudio
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.moveTo(x, y + h * 0.25);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + h * 0.35);
      ctx.lineTo(x, y + h * 0.6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function paintBackground(ctx, t, preset, colors, o, mediaInput) {
    const dur = Math.max(1, Number(o.duration) || 8);
    const mediaOv = o.layoutOverrides?.media || {};
    const mediaState = (mediaInput && !mediaInput.tagName && typeof mediaInput === 'object')
      ? {
          ...mediaInput,
          userOffsetX: (Number(mediaInput.userOffsetX) || 0) + (Number(mediaOv.dx) || 0),
          userOffsetY: (Number(mediaInput.userOffsetY) || 0) + (Number(mediaOv.dy) || 0),
          userScale: (Number(mediaInput.userScale) || 1) * (Number(mediaOv.scale) || 1)
        }
      : {
          current: mediaInput || null,
          prev: null,
          transition: 'none',
          transitionProgress: 1,
          clipTime: t,
          clipDuration: dur,
          clipIndex: 0,
          isImage: Boolean(mediaInput && mediaInput.tagName === 'IMG'),
          userOffsetX: Number(mediaOv.dx) || 0,
          userOffsetY: Number(mediaOv.dy) || 0,
          userScale: Number(mediaOv.scale) || 1
        };

    const video = mediaState;
    const hasVideo = isMediaReady(mediaState.current);
    const layout = preset.layout || 'vogue';
    const framing = layout === 'split-sheet' ? 'split-top'
      : layout === 'polaroid-luxe' ? 'polaroid'
      : layout === 'collage-grid' ? 'collage-3'
      : layout === 'arch-frame' ? 'arch'
      : layout === 'device-frame' ? 'phone-mock'
      : (o.framing || 'full');

    const clipT = Number.isFinite(mediaState.clipTime) ? mediaState.clipTime : t;
    const clipDur = Math.max(0.4, Number(mediaState.clipDuration) || dur);
    let motionId = o.cameraMotion;
    const wantsStill = motionId === 'still' || ((!motionId || motionId === 'auto') && preset?.defaults?.cameraMotion === 'still');
    if (wantsStill) motionId = 'still'; // plantillas simples: ni las fotos se mueven
    else if (mediaState.isImage && (!motionId || motionId === 'auto' || motionId === 'static')) {
      const imgMotions = ['zoom-in-slow', 'zoom-out-slow', 'pan-left', 'pan-right', 'pan-up'];
      motionId = imgMotions[(mediaState.clipIndex || 0) % imgMotions.length];
    }
    const cam = computeCameraMotion(clipT, clipDur, motionId, framing, preset);
    const gradeFilter = videoFilterString(o.colorGrade);

    drawProceduralBackground(ctx, t, preset, colors);

    let mediaBounds = null;

    if (layout === 'player-minimal') {
      // Ventana central aesthetic blanca estilo reproductor móvil de Canva
      const px = 46, py = 74, pw = W - 92, ph = 420;
      ctx.save();
      ctx.shadowColor = 'rgba(20, 22, 28, 0.16)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 14;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(px - 10, py - 10, pw + 20, ph + 20, 24);
      ctx.fill();
      ctx.restore();

      paintMediaCell(ctx, hasVideo, video, px, py, pw, ph, 16, cam, gradeFilter, '#d9d3c7', '#8f98a6');
      mediaBounds = { x: px, y: py, w: pw, h: ph + 54, mode: 'player-minimal' };
    } else if (layout === 'diagonal-split') {
      // Corte diagonal dinámico superior
      const splitLeftY = Math.round(H * 0.50);
      const splitRightY = Math.round(H * 0.41);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W, 0);
      ctx.lineTo(W, splitRightY);
      ctx.lineTo(0, splitLeftY);
      ctx.closePath();
      ctx.clip();
      if (hasVideo) {
        ctx.filter = gradeFilter;
        drawVideoCover(ctx, video, 0, 0, W, splitLeftY + 20, cam.zoom, cam.panX, cam.panY, cam.rot);
      } else {
        const dg = ctx.createLinearGradient(0, 0, W, splitLeftY);
        dg.addColorStop(0, colors.accent);
        dg.addColorStop(1, colors.tint[0]);
        ctx.fillStyle = dg;
        ctx.fillRect(0, 0, W, splitLeftY);
      }
      ctx.restore();

      // Línea diagonal energética
      ctx.save();
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, splitLeftY);
      ctx.lineTo(W, splitRightY);
      ctx.stroke();
      ctx.restore();
      mediaBounds = { x: 0, y: 0, w: W, h: splitLeftY - 8, mode: 'diagonal-split' };
    } else if (framing === 'collage-3') {
      // Collage asimétrico de 3 paneles estilo Canva Moda Masculina Marrón & Azul
      const gap = 10;
      const topY = 74;
      const bigW = Math.round((W - 44 - gap) * 0.58);
      const smallW = W - 44 - gap - bigW;
      const totalH = 448;
      const smallH = Math.round((totalH - gap) / 2);
      const leftX = 22;
      const rightX = leftX + bigW + gap;

      const cam1 = { zoom: cam.zoom + 0.02, panX: cam.panX, panY: cam.panY, rot: cam.rot };
      const cam2 = { zoom: cam.zoom + 0.16, panX: -cam.panX + 18, panY: -12, rot: 0 };
      const cam3 = { zoom: cam.zoom + 0.22, panX: cam.panX - 16, panY: 16, rot: 0 };

      paintMediaCell(ctx, hasVideo, video, leftX, topY, bigW, totalH, 12, cam1, gradeFilter, colors.tint[0], colors.accent);
      paintMediaCell(ctx, hasVideo, video, rightX, topY, smallW, smallH, 12, cam2, gradeFilter, colors.tint[1], colors.tint[0]);
      paintMediaCell(ctx, hasVideo, video, rightX, topY + smallH + gap, smallW, smallH, 12, cam3, gradeFilter, colors.accent, colors.tint[1]);

      // Marcos finos editoriales sobre cada panel
      ctx.save();
      ctx.strokeStyle = rgba(colors.fg, 0.22);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(leftX, topY, bigW, totalH, 12);
      ctx.roundRect(rightX, topY, smallW, smallH, 12);
      ctx.roundRect(rightX, topY + smallH + gap, smallW, smallH, 12);
      ctx.stroke();
      ctx.restore();
      mediaBounds = { x: leftX, y: topY, w: W - 44, h: totalH, mode: 'collage-3' };
    } else if (framing === 'arch') {
      // Ventana arco arquitectónico bohemio
      const aw = W - 116;
      const ah = 436;
      const ax = (W - aw) / 2;
      const ay = 66;
      const r = aw / 2;

      const archPath = (ox, oy, w, h) => {
        const rad = w / 2;
        ctx.beginPath();
        ctx.arc(ox + rad, oy + rad, rad, Math.PI, 0, false);
        ctx.lineTo(ox + w, oy + h);
        ctx.lineTo(ox, oy + h);
        ctx.closePath();
      };

      ctx.save();
      ctx.shadowColor = 'rgba(40, 28, 18, 0.18)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = '#ffffff';
      archPath(ax - 7, ay - 7, aw + 14, ah + 14);
      ctx.fill();
      ctx.restore();

      ctx.save();
      archPath(ax, ay, aw, ah);
      ctx.clip();
      if (hasVideo) {
        ctx.filter = gradeFilter;
        drawVideoCover(ctx, video, ax, ay, aw, ah, cam.zoom, cam.panX, cam.panY, cam.rot);
      } else {
        const ag = ctx.createLinearGradient(ax, ay, ax + aw, ay + ah);
        ag.addColorStop(0, colors.accent);
        ag.addColorStop(1, '#4a3d33');
        ctx.fillStyle = ag;
        ctx.fillRect(ax, ay, aw, ah);
      }
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = rgba(colors.accent, 0.72);
      ctx.lineWidth = 1.6;
      archPath(ax - 12, ay - 12, aw + 24, ah + 24);
      ctx.stroke();
      ctx.restore();
      mediaBounds = { x: ax, y: ay, w: aw, h: ah + 8, mode: 'arch' };
    } else if (framing === 'circle-focus') {
      const rad = 186;
      const cx = W / 2;
      const cy = 278;
      if (hasVideo) {
        ctx.save();
        ctx.filter = `blur(22px) brightness(0.45) ${gradeFilter === 'none' ? '' : gradeFilter}`.trim();
        drawVideoCover(ctx, video, 0, 0, W, H, 1.1);
        ctx.restore();
      }
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 32;
      ctx.beginPath();
      ctx.arc(cx, cy, rad + 6, 0, Math.PI * 2);
      ctx.fillStyle = rgba(colors.accent, 0.9);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.clip();
      if (hasVideo) {
        ctx.filter = gradeFilter;
        drawVideoCover(ctx, video, cx - rad, cy - rad, rad * 2, rad * 2, cam.zoom, cam.panX, cam.panY, cam.rot);
      } else {
        const cg = ctx.createLinearGradient(cx - rad, cy - rad, cx + rad, cy + rad);
        cg.addColorStop(0, colors.accent);
        cg.addColorStop(1, colors.tint[0]);
        ctx.fillStyle = cg;
        ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
      ctx.restore();
      mediaBounds = { x: cx - rad, y: cy - rad, w: rad * 2, h: rad * 2 + 10, mode: 'circle' };
    } else if (framing === 'phone-mock') {
      // Smartphone 3D flotante estilo Canva Showcase
      const pw = 258, ph = 468;
      const px = (W - pw) / 2;
      const py = 54 + Math.sin(t * 1.3) * 5;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.58)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 20;
      ctx.fillStyle = '#0d1017';
      ctx.beginPath();
      ctx.roundRect(px - 10, py - 10, pw + 20, ph + 20, 38);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      paintMediaCell(ctx, hasVideo, video, px, py, pw, ph, 29, cam, gradeFilter, colors.accent, colors.tint[1]);

      // Isla dinámica superior
      ctx.save();
      ctx.fillStyle = '#07090d';
      ctx.beginPath();
      ctx.roundRect(W / 2 - 34, py + 11, 68, 16, 8);
      ctx.fill();
      ctx.restore();
      mediaBounds = { x: px, y: py, w: pw, h: ph + 10, mode: 'phone-mock' };
    } else if (hasVideo) {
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
        drawVideoCover(ctx, video, -pw / 2 + 16, -ph / 2 + 16, pw - 32, ph - 16, cam.zoom + 0.02, cam.panX, cam.panY, cam.rot);
        ctx.restore();
        mediaBounds = { x: 46, y: py, w: pw, h: ph + 52, mode: 'polaroid' };
      } else if (framing === 'tilt-card') {
        if (layout !== 'scrapbook') {
          ctx.filter = `blur(20px) brightness(0.5) ${gradeFilter === 'none' ? '' : gradeFilter}`.trim();
          drawVideoCover(ctx, video, 0, 0, W, H, 1.08);
          ctx.restore();
        } else {
          ctx.restore();
        }

        ctx.save();
        ctx.filter = gradeFilter;
        const cw = W - 96;
        const ch = 430;
        ctx.translate(W / 2, 276);
        ctx.rotate(-0.025 + Math.sin(t * 0.6) * 0.004);
        ctx.shadowColor = 'rgba(0,0,0,0.38)';
        ctx.shadowBlur = 28;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(-cw / 2 - 5, -ch / 2 - 5, cw + 10, ch + 10, 18);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.roundRect(-cw / 2, -ch / 2, cw, ch, 14);
        ctx.clip();
        drawVideoCover(ctx, video, -cw / 2, -ch / 2, cw, ch, cam.zoom + 0.02, cam.panX, cam.panY, cam.rot);
        ctx.restore();
        mediaBounds = { x: 48, y: 60, w: cw, h: ch, mode: 'top-card' };
      } else if (framing === 'framed-blur') {
        ctx.filter = `blur(22px) brightness(0.52) ${gradeFilter === 'none' ? '' : gradeFilter}`.trim();
        drawVideoCover(ctx, video, 0, 0, W, H, 1.1);
        ctx.restore();

        ctx.save();
        ctx.filter = gradeFilter;
        const mx = layout === 'film-strip' ? 46 : 26;
        const my = 52;
        const mw = W - mx * 2;
        const mh = H - 104;
        ctx.shadowColor = 'rgba(0,0,0,0.52)';
        ctx.shadowBlur = 36;
        ctx.fillStyle = '#090b0f';
        ctx.beginPath();
        ctx.roundRect(mx, my, mw, mh, layout === 'film-strip' ? 10 : 26);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.roundRect(mx, my, mw, mh, layout === 'film-strip' ? 10 : 26);
        ctx.clip();
        drawVideoCover(ctx, video, mx, my, mw, mh, cam.zoom, cam.panX, cam.panY, cam.rot);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(mx, my, mw, mh, layout === 'film-strip' ? 10 : 26);
        ctx.stroke();
        ctx.restore();
      } else if (framing === 'split-top') {
        const mh = Math.round(H * 0.47);
        ctx.filter = gradeFilter;
        ctx.beginPath();
        ctx.roundRect(20, 22, W - 40, mh, 22);
        ctx.clip();
        drawVideoCover(ctx, video, 20, 22, W - 40, mh, cam.zoom, cam.panX, cam.panY, cam.rot);
        ctx.restore();
        mediaBounds = { x: 20, y: 22, w: W - 40, h: mh, mode: 'split-top' };
      } else if (framing === 'cinema-wide') {
        ctx.filter = gradeFilter;
        const barH = 126;
        ctx.beginPath();
        ctx.rect(0, barH, W, H - barH * 2);
        ctx.clip();
        drawVideoCover(ctx, video, 0, barH, W, H - barH * 2, cam.zoom, cam.panX, cam.panY, cam.rot);
        ctx.restore();
        ctx.fillStyle = '#050608';
        ctx.fillRect(0, 0, W, barH);
        ctx.fillRect(0, H - barH, W, barH);
      } else {
        ctx.filter = gradeFilter;
        drawVideoCover(ctx, video, 0, 0, W, H, cam.zoom, cam.panX, cam.panY, cam.rot);
        ctx.restore();
      }
    } else if (layout === 'polaroid-luxe' || layout === 'scrapbook') {
      const pw = W - 96, ph = 370, py = 64;
      ctx.save();
      ctx.translate(W / 2, py + ph / 2);
      ctx.rotate(-0.02);
      ctx.shadowColor = 'rgba(0,0,0,0.32)';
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
      mediaBounds = { x: 48, y: py, w: pw, h: ph + 44, mode: layout === 'scrapbook' ? 'top-card' : 'polaroid' };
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

    const isOriginalColor = Boolean(preset.rawMedia || o.colorGrade === 'original');
    const skipDarkOverlay = isOriginalColor || ['paper', 'scrapbook', 'aesthetic-play', 'arch'].includes(preset.mode);

    if (o.grid > 0 && !skipDarkOverlay && !mediaBounds) {
      ctx.strokeStyle = `rgba(255,255,255,${o.grid * 0.14})`;
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 45) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += 45) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    }

    const wantsZeroTint = o.ksActive === true || preset.isZeroBase === true || (Number(o.shade) === 0 && (!o.colorGrade || o.colorGrade === 'none'));
    if (!skipDarkOverlay && Number(o.shade) !== 0) {
      const shadeStrength = mediaBounds ? o.shade * 0.32 : o.shade;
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
    if (!skipDarkOverlay && !wantsZeroTint && !mediaBounds && preset.mode !== 'verano-pop') {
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

    /* === NUEVAS ARQUITECTURAS ESTILO CANVA PRO === */
    if (layout === 'collage-grid') {
      ctx.save();
      // Cabecera editorial de colección sobre el collage 3 paneles
      setFont(ctx, 10.5, 700, 'space-grotesk');
      ctx.fillStyle = accent;
      ctx.textAlign = 'left';
      ctx.fillText(`COLECCIÓN ${numStr}  //  ${(badge || 'LOOKBOOK').toUpperCase()}`, 24, 48);
      ctx.textAlign = 'right';
      ctx.fillStyle = rgba(colors.fg, 0.68);
      ctx.fillText('EDITION 9:16', W - 24, 48);

      ctx.strokeStyle = rgba(accent, 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(24, 58);
      ctx.lineTo(W - 24, 58);
      ctx.stroke();

      // Ficha editorial limpia debajo del collage
      const cardY = mediaBounds ? mediaBounds.y + mediaBounds.h + 14 : layoutBox.top - 26;
      const cardH = Math.max(180, H - cardY - 48);
      ctx.fillStyle = rgba(colors.tint[1] || '#1b2b3d', 0.84);
      ctx.beginPath();
      ctx.roundRect(22, cardY, W - 44, cardH, 16);
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.42);
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Barra vertical marrón/dorada de acento junto al texto
      ctx.fillStyle = accent;
      ctx.fillRect(36, layoutBox.top + 2, 4, Math.max(28, layoutBox.height - 6));
      ctx.restore();
      return { badgeHandled: true, revealIndent: 12 };
    }

    if (layout === 'summer-wave') {
      ctx.save();
      // Stickers geométricos flotantes estilo Canva Verano Multicolor
      const drawStar4 = (sx, sy, r, col, rot) => {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(rot);
        ctx.fillStyle = col;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const rad = i % 2 === 0 ? r : r * 0.34;
          const a = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      drawStar4(66, 98 + Math.sin(t * 2.1) * 6, 18, '#ffe047', t * 0.6);
      drawStar4(W - 64, 152 + Math.cos(t * 1.8) * 6, 14, '#5ef2ff', -t * 0.7);
      drawStar4(W - 72, H - 150 + Math.sin(t * 2.4) * 5, 16, '#ff9de2', t * 0.5);

      // Cápsula inclinada vibrante superior
      const tag = (badge || 'SUMMER VIBES').toUpperCase();
      setFont(ctx, 11, 800, 'outfit');
      const tw = ctx.measureText(tag).width + 30;
      ctx.save();
      ctx.translate(W / 2, Math.max(76, layoutBox.top - 52));
      ctx.rotate(-0.035 + Math.sin(t * 1.6) * 0.015);
      ctx.fillStyle = '#ffe047';
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.roundRect(-tw / 2, -14, tw, 28, 14);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#18141c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`✦ ${tag} ✦`, 0, 1);
      ctx.restore();
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'player-minimal') {
      ctx.save();
      // Cabecera minimalista blanca estilo reproductor móvil aesthetic
      setFont(ctx, 10, 600, 'plus-jakarta');
      ctx.fillStyle = 'rgba(28, 30, 36, 0.55)';
      ctx.textAlign = 'left';
      ctx.fillText('●  NOW PLAYING', 46, 52);
      ctx.textAlign = 'right';
      ctx.fillText((badge || `TRACK ${numStr}`).toUpperCase(), W - 46, 52);

      // Barra de progreso y controles del reproductor debajo del video
      const barY = mediaBounds ? mediaBounds.y + mediaBounds.h - 24 : 520;
      const dur = Math.max(1, Number(o.duration) || 8);
      const pct = clamp(t / dur, 0, 1);

      ctx.fillStyle = 'rgba(26, 28, 33, 0.14)';
      ctx.beginPath();
      ctx.roundRect(58, barY, W - 116, 4, 2);
      ctx.fill();

      ctx.fillStyle = '#1a1c21';
      ctx.beginPath();
      ctx.roundRect(58, barY, (W - 116) * pct, 4, 2);
      ctx.fill();

      // Punto deslizador
      const knobX = 58 + (W - 116) * pct;
      ctx.beginPath();
      ctx.arc(knobX, barY + 2, 5.5, 0, Math.PI * 2);
      ctx.fill();

      // Iconos minimalistas ◀  ❚❚  ▶
      const ctrlY = barY + 24;
      setFont(ctx, 12, 700, 'plus-jakarta');
      ctx.fillStyle = '#1a1c21';
      ctx.textAlign = 'center';
      ctx.fillText('⏮       ❚❚       ⏭', W / 2, ctrlY);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'film-strip') {
      ctx.save();
      // Bandas laterales negras con perforaciones de película Kodak 35mm animadas
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(0, 0, 36, H);
      ctx.fillRect(W - 36, 0, 36, H);

      const offset = (t * 48) % 36;
      ctx.fillStyle = '#ebe2d0';
      for (let y = -36 + offset; y < H + 36; y += 36) {
        ctx.beginPath();
        ctx.roundRect(9, y, 18, 13, 3);
        ctx.roundRect(W - 27, y, 18, 13, 3);
        ctx.fill();
      }

      // Timestamp naranja retro en esquina
      setFont(ctx, 10.5, 700, 'jetbrains-mono');
      ctx.fillStyle = accent;
      ctx.textAlign = 'left';
      ctx.fillText(`KODAK 400TX · #${numStr}`, 52, 40);
      ctx.textAlign = 'right';
      ctx.fillText(`00:0${Math.floor(t)}:${String(Math.floor((t % 1) * 24)).padStart(2, '0')}F`, W - 52, 40);
      ctx.restore();
      return { badgeHandled: false };
    }

    if (layout === 'scrapbook') {
      ctx.save();
      // Tiras de cinta washi translúcida en las esquinas de la foto inclinada
      const drawTape = (tx, ty, rot) => {
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(rot);
        ctx.fillStyle = 'rgba(225, 200, 155, 0.72)';
        ctx.fillRect(-44, -12, 88, 24);
        ctx.strokeStyle = 'rgba(180, 150, 110, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-44, -12, 88, 24);
        ctx.restore();
      };
      drawTape(92, 74, -0.45);
      drawTape(W - 92, 86, 0.42);

      // Etiqueta tipo sello manuscrito
      if (badge) {
        setFont(ctx, 24, 700, 'caveat');
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.fillText(`~ ${badge} ~`, W / 2, layoutBox.top - 16);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'device-frame') {
      ctx.save();
      // Encabezado limpio tipo presentación de app/producto
      const pill = (badge || `SHOWCASE ${numStr}`).toUpperCase();
      setFont(ctx, 10, 700, 'plus-jakarta');
      const pw = ctx.measureText(pill).width + 24;
      ctx.fillStyle = rgba(accent, 0.18);
      ctx.beginPath();
      ctx.roundRect(W / 2 - pw / 2, 16, pw, 22, 11);
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.55);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pill, W / 2, 27);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'aurora-mesh') {
      ctx.save();
      // Esquinas viewfinder minimalistas modernas
      const p = 28, L = 24;
      ctx.strokeStyle = rgba(colors.fg, 0.55);
      ctx.lineWidth = 1.6;
      const corners = [
        [p, p, 1, 1], [W - p, p, -1, 1],
        [p, H - p, 1, -1], [W - p, H - p, -1, -1]
      ];
      corners.forEach(([cx, cy, sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy + sy * L);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + sx * L, cy);
        ctx.stroke();
      });

      setFont(ctx, 10, 700, 'space-grotesk');
      ctx.fillStyle = rgba(colors.fg, 0.78);
      ctx.textAlign = 'left';
      ctx.fillText(`✦  ${(badge || 'AURORA STUDIO').toUpperCase()}`, 44, 52);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'marquee-tape') {
      ctx.save();
      // Dos cintas tipográficas animadas (superior e inferior) estilo Canva Hype/Streetwear
      const ticker = `  ✦  ${(badge || 'NEW DROP').toUpperCase()}  ✦  ${(o.handle || 'STUDIO PRO').toUpperCase()}  ✦  SERIE ${numStr}`;
      const drawBand = (by, dir) => {
        ctx.save();
        ctx.fillStyle = accent;
        ctx.fillRect(0, by, W, 30);
        ctx.beginPath();
        ctx.rect(0, by, W, 30);
        ctx.clip();
        setFont(ctx, 11.5, 900, 'space-grotesk');
        ctx.fillStyle = '#0e1014';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const tw = Math.max(180, ctx.measureText(ticker).width);
        const shift = ((t * 64 * dir) % tw + tw) % tw;
        for (let x = -tw + shift; x < W + tw; x += tw) {
          ctx.fillText(ticker, x, by + 15.5);
        }
        ctx.restore();
      };
      drawBand(36, -1);
      drawBand(H - 86, 1);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'arch-frame') {
      ctx.save();
      // Pequeña estrella botánica / editorial arriba y divisor fino
      setFont(ctx, 10.5, 600, 'outfit');
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.fillText(`✦  ${(badge || `CAPÍTULO ${numStr}`).toUpperCase()}  ✦`, W / 2, 38);

      ctx.strokeStyle = rgba(accent, 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 48, layoutBox.sepY);
      ctx.lineTo(W / 2 + 48, layoutBox.sepY);
      ctx.stroke();
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'story-card') {
      const ch = clamp(layoutBox.height + 122, 250, H - 140);
      const cy = clamp(layoutBox.top - 74, 68, H - ch - 68);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.42)';
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 14;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(34, cy, W - 68, ch, 22);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      // Encabezado degradado estilo sticker de Instagram Stories
      const hg = ctx.createLinearGradient(34, cy, W - 34, cy + 52);
      hg.addColorStop(0, accent);
      hg.addColorStop(1, '#ff9a44');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.roundRect(34, cy, W - 68, 48, [22, 22, 0, 0]);
      ctx.fill();

      setFont(ctx, 11.5, 800, 'outfit');
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((badge || 'HAZME UNA PREGUNTA · TIP PRO').toUpperCase(), W / 2, cy + 24);

      // Píldora inferior interactiva
      ctx.fillStyle = '#f3f4f6';
      ctx.beginPath();
      ctx.roundRect(56, cy + ch - 40, W - 112, 26, 13);
      ctx.fill();
      setFont(ctx, 10, 700, 'plus-jakarta');
      ctx.fillStyle = accent;
      ctx.fillText('✦  GUARDA ESTE REEL PARA DESPUÉS', W / 2, cy + ch - 26.5);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'diagonal-split') {
      ctx.save();
      // Bloque inferior diagonal contrastado + badge en ángulo
      const tag = (badge || `PRO #${numStr}`).toUpperCase();
      setFont(ctx, 11, 800, 'space-grotesk');
      const tw = ctx.measureText(tag).width + 26;
      const by = mediaBounds ? mediaBounds.h - 24 : H * 0.44;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(34, by, tw, 26, 6);
      ctx.fill();
      ctx.fillStyle = '#0e1116';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, 34 + tw / 2, by + 13.5);
      ctx.restore();
      return { badgeHandled: true };
    }

    /* === 4 ARQUITECTURAS LIMPIAS DE TIPOGRAFÍA PURA (ESTILO BEAUTY / SCRIPT) === */
    if (layout === 'beauty-script') {
      ctx.save();
      // Marco fino abierto arriba en la zona inferior (idéntico a "Reserva tu turno")
      const ctaLabel = badge || 'Reserva tu turno';
      const subLabel = (o.handle || '').trim();
      const boxW = 304, boxH = 74;
      const bx = (W - boxW) / 2;
      const by = H - 142;
      const r = 14;
      const gapHalf = 104;

      ctx.strokeStyle = rgba(accent, 0.85);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      // Tramo superior izq -> esquina sup izq -> lado izq -> fondo -> lado der -> tramo sup der
      ctx.moveTo(W / 2 - gapHalf, by);
      ctx.lineTo(bx + r, by);
      ctx.arcTo(bx, by, bx, by + r, r);
      ctx.lineTo(bx, by + boxH - r);
      ctx.arcTo(bx, by + boxH, bx + r, by + boxH, r);
      ctx.lineTo(bx + boxW - r, by + boxH);
      ctx.arcTo(bx + boxW, by + boxH, bx + boxW, by + boxH - r, r);
      ctx.lineTo(bx + boxW, by + r);
      ctx.arcTo(bx + boxW, by, bx + boxW - r, by, r);
      ctx.lineTo(W / 2 + gapHalf, by);
      ctx.stroke();

      // Texto caligráfico incrustado en la abertura superior
      setFont(ctx, 29, 400, 'allura');
      ctx.fillStyle = accent;
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 8;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ctaLabel, W / 2, by + 2);

      if (subLabel) {
        setFont(ctx, 18, 400, 'italiana');
        ctx.fillStyle = rgba(colors.fg, 0.94);
        ctx.fillText(subLabel, W / 2, by + 44);
      }
      ctx.restore();
      return { badgeHandled: true, watermarkHandled: Boolean(subLabel) };
    }

    if (layout === 'script-serif-clean') {
      ctx.save();
      // Pie minimalista con texto serif fino + línea horizontal delgada
      const footerTop = (badge || 'AGENDA EL TUYO AHORA').toUpperCase();
      const fy = H - 118;
      setFont(ctx, 18, 400, 'italiana');
      ctx.fillStyle = rgba(colors.fg, 0.94);
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 8;
      ctx.textAlign = 'center';
      ctx.fillText(footerTop, W / 2, fy);

      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba(colors.fg, 0.72);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 148, fy + 10);
      ctx.lineTo(W / 2 + 148, fy + 10);
      ctx.stroke();

      if (o.handle) {
        setFont(ctx, 16, 400, 'italiana');
        ctx.fillStyle = rgba(colors.fg, 0.88);
        ctx.fillText(o.handle, W / 2, fy + 32);
      }
      ctx.restore();
      return { badgeHandled: true, watermarkHandled: Boolean(o.handle) };
    }

    if (layout === 'signature-minimal' || layout === 'kinetic-clean') {
      // Video completamente limpio sin cajas ni marcos: protagonismo 100% de las letras
      return { badgeHandled: !badge };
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
    } else if (eff === 'bokeh-warm') {
      ctx.save();
      for (let i = 0; i < 14; i++) {
        const bx = (hash2(i * 4.7) * W + Math.sin(t * 0.4 + i) * 32 + W) % W;
        const by = ((hash2(i * 8.3) * H - t * (10 + hash2(i) * 14)) % H + H) % H;
        const rad = 16 + hash2(i * 6.1) * 36;
        const bg = ctx.createRadialGradient(bx, by, 2, bx, by, rad);
        bg.addColorStop(0, rgba(i % 2 ? '#ffe6a3' : colors.accent, 0.22));
        bg.addColorStop(0.65, rgba('#ffb969', 0.07));
        bg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bx, by, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (eff === 'confetti-pop') {
      ctx.save();
      const palette = ['#ffe047', '#ff5f8a', '#3ae3ff', '#8cff66', '#ffffff'];
      for (let i = 0; i < 24; i++) {
        const cx = (hash2(i * 5.3) * W + Math.sin(t * 1.4 + i) * 28 + W) % W;
        const cy = ((hash2(i * 9.1) * H + t * (28 + hash2(i * 3) * 34)) % H + H) % H;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * (1.2 + hash2(i) * 2) + i);
        ctx.fillStyle = rgba(palette[i % palette.length], 0.55);
        ctx.fillRect(-4, -2, 8, 4);
        ctx.restore();
      }
      ctx.restore();
    } else if (eff === 'prism-flare') {
      ctx.save();
      const px = W * (0.18 + 0.64 * (0.5 + 0.5 * Math.sin(t * 0.55)));
      const py = H * (0.15 + 0.22 * Math.cos(t * 0.45));
      const cols = ['rgba(255,80,160,0.16)', 'rgba(80,220,255,0.14)', 'rgba(255,220,90,0.12)'];
      cols.forEach((c, idx) => {
        const g = ctx.createRadialGradient(px + idx * 32, py + idx * 24, 2, px + idx * 32, py + idx * 24, 190);
        g.addColorStop(0, c);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      });
      ctx.restore();
    } else if (eff === 'dust-scratches') {
      ctx.save();
      const bucket = Math.floor(t * 12);
      ctx.strokeStyle = 'rgba(255,248,230,0.14)';
      ctx.lineWidth = 1;
      for (let s = 0; s < 3; s++) {
        if (hash2(bucket * 17 + s) > 0.45) {
          const sx = hash2(bucket * 31 + s * 9) * W;
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx + (hash2(s) - 0.5) * 6, H);
          ctx.stroke();
        }
      }
      for (let i = 0; i < 65; i++) {
        const gx = hash2(bucket * 89 + i * 4.3) * W;
        const gy = hash2(bucket * 53 + i * 6.7) * H;
        ctx.fillStyle = i % 3 ? 'rgba(255,250,235,0.12)' : 'rgba(0,0,0,0.12)';
        ctx.fillRect(gx, gy, 1.8, 1.8);
      }
      ctx.restore();
    } else if (eff === 'aura-glow') {
      ctx.save();
      const pulse = 0.75 + 0.25 * Math.sin(t * 2.2);
      const topG = ctx.createLinearGradient(0, 0, 0, 170);
      topG.addColorStop(0, rgba(colors.accent, 0.24 * pulse));
      topG.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topG;
      ctx.fillRect(0, 0, W, 170);
      const botG = ctx.createLinearGradient(0, H - 190, 0, H);
      botG.addColorStop(0, 'rgba(0,0,0,0)');
      botG.addColorStop(1, rgba(colors.accent, 0.28 * pulse));
      ctx.fillStyle = botG;
      ctx.fillRect(0, H - 190, W, 190);
      ctx.restore();
    } else if (eff === 'grid-pulse') {
      ctx.save();
      const a = 0.05 + 0.04 * Math.sin(t * 3.1);
      ctx.strokeStyle = rgba(colors.accent, a);
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 54) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += 54) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      ctx.restore();
    }
  }

  function drawSceneTransitionOverlay(ctx, t, dur, sceneTxId, colors) {
    if (!sceneTxId || sceneTxId === 'none') return;
    const inDur = 0.65;
    if (t >= inDur) return;
    const p = clamp(t / inDur, 0, 1);
    const e = easeOutCubic(p);

    ctx.save();
    switch (sceneTxId) {
      case 'fade-black':
        ctx.fillStyle = `rgba(0,0,0,${1 - e})`;
        ctx.fillRect(0, 0, W, H);
        break;
      case 'flash-white': {
        const flash = Math.pow(1 - p, 2.2);
        ctx.fillStyle = `rgba(255,255,255,${flash * 0.92})`;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'zoom-burst': {
        const ringA = (1 - e) * 0.45;
        const g = ctx.createRadialGradient(W / 2, H / 2, W * (0.1 + e * 0.7), W / 2, H / 2, H * 0.85);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, `rgba(0,0,0,${ringA})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'curtain-open': {
        const halfW = (W / 2) * (1 - e);
        ctx.fillStyle = '#080a0e';
        ctx.fillRect(0, 0, halfW, H);
        ctx.fillRect(W - halfW, 0, halfW, H);
        ctx.fillStyle = rgba(colors.accent, 1 - e);
        ctx.fillRect(halfW - 2, 0, 2, H);
        ctx.fillRect(W - halfW, 0, 2, H);
        break;
      }
      case 'iris-circle': {
        const rad = Math.max(4, Math.hypot(W, H) * 0.62 * e);
        ctx.fillStyle = '#080a0e';
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.arc(W / 2, H / 2, rad, 0, Math.PI * 2, true);
        ctx.fill('evenodd');
        break;
      }
      case 'slide-up-reveal': {
        const coverH = H * (1 - e);
        ctx.fillStyle = '#0a0c10';
        ctx.fillRect(0, 0, W, coverH);
        ctx.fillStyle = colors.accent;
        ctx.fillRect(0, coverH - 3, W, 3);
        break;
      }
      case 'wipe-diagonal': {
        const shift = (W + H) * e;
        ctx.fillStyle = '#0a0c10';
        ctx.beginPath();
        ctx.moveTo(shift, 0);
        ctx.lineTo(W + H, 0);
        ctx.lineTo(W + H, H);
        ctx.lineTo(shift - H * 0.55, H);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'blur-focus': {
        const fog = (1 - e) * 0.52;
        ctx.fillStyle = `rgba(18, 20, 26, ${fog})`;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'film-burn': {
        const burn = Math.sin(p * Math.PI);
        const g = ctx.createRadialGradient(W * 0.72, H * 0.35, 10, W * 0.5, H * 0.5, H * 0.75);
        g.addColorStop(0, `rgba(255, 220, 140, ${burn * 0.85})`);
        g.addColorStop(0.45, `rgba(255, 102, 36, ${burn * 0.62})`);
        g.addColorStop(1, `rgba(40, 8, 4, ${burn * 0.35})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      default:
        break;
    }
    ctx.restore();
  }

  function transitionFrame(id, progress, index) {
    const p = clamp(progress, 0, 1);
    const e = easeOutCubic(p);
    const q = 1 - e;
    let alpha = e, dx = 0, dy = 0, scale = 1, scaleY = 1, angle = 0, blur = 0, glow = 0, skewX = 0;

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
      /* === 10 NUEVAS TRANSICIONES DE TEXTO ESTILO CANVA === */
      case 'ascend-mask': dy = 34 * q; alpha = clamp(p * 1.4, 0, 1); break;
      case 'shift-blur': dx = -44 * q; blur = Math.ceil(6 * q); break;
      case 'kinetic-pop': scale = 0.55 + 0.45 * easeOutBack(p); dy = 22 * q; break;
      case 'wave-float': dy = Math.sin(p * Math.PI * 1.5 + index * 0.7) * 14 * (1 - p) + 18 * q; break;
      case 'split-reveal': scaleY = 0.7 + 0.3 * e; break;
      case 'skew-slide': dx = -68 * q; skewX = -0.28 * q; break;
      case 'focus-zoom': scale = 1.18 - 0.18 * e; blur = Math.ceil(7 * q); break;
      case 'type-bounce': dy = -28 * (1 - easeOutBack(p)); scaleY = 0.8 + 0.2 * easeOutBack(p); break;
      case 'cinema-fade': alpha = Math.pow(p, 1.5); dy = 10 * q; break;
      case 'neon-flicker':
        alpha = p < 0.55 ? (Math.sin(p * 38 + index) > 0 ? 1 : 0.25) : 1;
        glow = 20 * (1 - p * 0.5);
        break;
      case 'none':
        alpha = 1;
        break;
      case 'fade-up':
      default: dy = 24 * q; break;
    }

    const clip = ['wipe-left', 'wipe-right', 'wipe-up', 'wipe-down', 'mask-center', 'typewriter', 'ascend-mask', 'split-reveal'].includes(id) ? id : null;
    return { alpha, dx, dy, scale, scaleY, angle, blur, glow, skewX, clip };
  }

  /* ===== Legibilidad automática: mide el fondo real detrás del texto ===== */
  const LEGIB = { halo: false, lightSurf: false };
  let _probeCanvas = null;

  function parseColor(str) {
    const s = String(str || '').trim();
    if (s[0] === '#') return hexToRgb(s);
    const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(s);
    return m ? { r: +m[1], g: +m[2], b: +m[3] } : null;
  }

  function relLum(r, g, b) {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }

  function colorLum(str) {
    const c = parseColor(str);
    return c ? relLum(c.r, c.g, c.b) : null;
  }

  function contrastRatio(a, b) {
    const hi = Math.max(a, b);
    const lo = Math.min(a, b);
    return (hi + 0.05) / (lo + 0.05);
  }

  /* Devuelve { lum, sd } del área (coordenadas lógicas 540x960) ya pintada en el canvas. */
  function sampleSurface(ctx, x, y, w, h) {
    try {
      const s = ctx.getTransform ? ctx.getTransform().a : 1;
      const cw = ctx.canvas.width;
      const ch = ctx.canvas.height;
      const sx = clamp(Math.round(x * s), 0, cw - 2);
      const sy = clamp(Math.round(y * s), 0, ch - 2);
      const sw = clamp(Math.round(w * s), 2, cw - sx);
      const sh = clamp(Math.round(h * s), 2, ch - sy);
      if (!_probeCanvas) {
        _probeCanvas = document.createElement('canvas');
        _probeCanvas.width = 24;
        _probeCanvas.height = 24;
        _probeCanvas._c = _probeCanvas.getContext('2d', { willReadFrequently: true });
      }
      const pc = _probeCanvas._c;
      pc.setTransform(1, 0, 0, 1, 0, 0);
      pc.globalAlpha = 1;
      pc.clearRect(0, 0, 24, 24);
      pc.drawImage(ctx.canvas, sx, sy, sw, sh, 0, 0, 24, 24);
      const d = pc.getImageData(0, 0, 24, 24).data;
      let sum = 0;
      let sum2 = 0;
      const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) {
        const l = relLum(d[i], d[i + 1], d[i + 2]);
        sum += l;
        sum2 += l * l;
      }
      const mean = sum / n;
      return { lum: mean, sd: Math.sqrt(Math.max(0, sum2 / n - mean * mean)) };
    } catch (_) {
      return null; // canvas contaminado u otro error: se conserva el color de la plantilla
    }
  }

  /* Elige un color de texto que se lea sobre la superficie medida. */
  function legibleTextColor(preferred, surf, minRatio) {
    const pl = colorLum(preferred);
    const busy = surf.sd > 0.15;
    if (pl !== null) {
      const cr = contrastRatio(pl, surf.lum);
      if (cr >= minRatio && !(busy && cr < minRatio + 1.5)) {
        return { color: preferred, ratio: cr, busy, changed: false };
      }
    }
    const crL = contrastRatio(1, surf.lum);
    const crD = contrastRatio(relLum(16, 19, 26), surf.lum);
    const useLight = crL >= crD;
    return { color: useLight ? '#ffffff' : '#10131a', ratio: Math.max(crL, crD), busy, changed: true };
  }

  function drawScrim(ctx, x, y, w, h, darkScrim, alpha) {
    const pad = 30;
    const g = ctx.createLinearGradient(0, y - pad, 0, y + h + pad);
    const c = darkScrim ? '8,10,14' : '255,255,255';
    g.addColorStop(0, `rgba(${c},0)`);
    g.addColorStop(0.22, `rgba(${c},${alpha})`);
    g.addColorStop(0.78, `rgba(${c},${alpha})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.save();
    ctx.fillStyle = g;
    ctx.fillRect(x, y - pad, w, h + pad * 2);
    ctx.restore();
  }

  function applyTextEffectAndDraw(ctx, text, x, y, size, color, effect, accent, isHook, isLightSurface) {
    ctx.save();
    if (LEGIB.halo && effect !== 'outline' && effect !== 'double-stroke' && effect !== 'hard-shadow' && effect !== 'retro-offset') {
      const hl = colorLum(typeof color === 'string' ? color : '#ffffff');
      const textIsLight = hl === null ? true : hl > 0.45;
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2.2, size * 0.07);
      ctx.strokeStyle = textIsLight ? 'rgba(8,10,14,0.45)' : 'rgba(255,255,255,0.7)';
      ctx.strokeText(text, x, y);
      ctx.restore();
    }
    if (effect === 'hard-shadow') {
      ctx.fillStyle = isLightSurface ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.82)';
      ctx.fillText(text, x + 3, y + 3.5);
    } else if (effect === 'retro-offset') {
      ctx.fillStyle = accent;
      ctx.fillText(text, x + 3.5, y + 3.5);
    } else if (effect === 'outline') {
      ctx.strokeStyle = isLightSurface ? '#ffffff' : '#080a0f';
      ctx.lineWidth = Math.max(3.5, size * 0.16);
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y);
    } else if (effect === 'double-stroke') {
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(5.5, size * 0.22);
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y);
      ctx.strokeStyle = isLightSurface ? '#ffffff' : '#0b0d12';
      ctx.lineWidth = Math.max(2.5, size * 0.1);
      ctx.strokeText(text, x, y);
    } else if (effect === 'neon-glow') {
      ctx.shadowColor = accent;
      ctx.shadowBlur = 18;
    } else if (effect === 'soft-halo') {
      ctx.shadowColor = isLightSurface ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.62)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 2;
    } else if (!isLightSurface) {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 9;
      ctx.shadowOffsetY = 2;
    }

    if (effect === 'gold-foil') {
      const tw = Math.max(50, ctx.measureText(text).width);
      const grad = ctx.createLinearGradient(x - tw / 2, y - size * 0.5, x + tw / 2, y + size * 0.6);
      grad.addColorStop(0, '#fff6d6');
      grad.addColorStop(0.35, '#e8c476');
      grad.addColorStop(0.65, '#f9e3a8');
      grad.addColorStop(1, '#c99b44');
      ctx.fillStyle = grad;
    } else if (effect === 'rose-gold') {
      const tw = Math.max(50, ctx.measureText(text).width);
      const grad = ctx.createLinearGradient(x - tw / 2, y - size * 0.5, x + tw / 2, y + size * 0.6);
      grad.addColorStop(0, '#fff1f5');
      grad.addColorStop(0.4, '#f0b8c8');
      grad.addColorStop(0.7, '#fad8e2');
      grad.addColorStop(1, '#d4869d');
      ctx.fillStyle = grad;
    } else if (effect === 'gradient-fill' && isHook) {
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
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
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

    // Aislamiento total para Diseños KS+: sin marcos ni textos estándar de la plantilla previa,
    // pero permitiendo accesorios agregados desde la línea de tiempo (extraTexts, beats, bgEffect, sceneTransition, colorGrade, cameraMotion).
    if (renderOpts.ksActive === true) {
      const cleanPreset = { id: 'ks-clean', layout: 'kinetic-clean', mode: 'kinetic-clean', isZeroBase: true, tint: ['#0b0912', '#0b0912'], defaults: { cameraMotion: 'still' } };
      const cleanOpts = {
        ...o,
        framing: 'full',
        colorGrade: o.colorGrade || 'none',
        bgEffect: o.bgEffect || 'none',
        shade: Number.isFinite(Number(o.shade)) ? Number(o.shade) : 0,
        sceneTransition: o.sceneTransition || 'none',
        grid: 0,
        cameraMotion: o.cameraMotion || 'still',
        ksActive: true
      };
      const ksHitBoxes = renderOpts.outHitBoxes || { media: { x: 0, y: 0, w: W, h: H } };
      paintBackground(ctx, t, cleanPreset, colors, cleanOpts, video);
      if (typeof renderOpts.onAfterMedia === 'function') {
        renderOpts.onAfterMedia(ctx, ksHitBoxes);
      }
      if (typeof renderOpts.onDrawKsForeground === 'function') {
        renderOpts.onDrawKsForeground(ctx, ksHitBoxes);
      }
      const ksDuration = Math.max(3, Number(o.duration) || 8);
      if (Array.isArray(o.extraTexts) && o.extraTexts.length) {
        o.extraTexts.forEach(blk => {
          if (!blk || !String(blk.text || '').trim()) return;
          const bStart = Math.max(0, Number(blk.start) || 0);
          const bDur = Math.max(0.3, Number(blk.duration) || 2.5);
          const bEnd = bStart + bDur;
          if (t < bStart || t >= bEnd) return;
          const bAlpha = t > bEnd - 0.15 ? clamp((bEnd - t) / 0.15, 0, 1) : 1;
          if (bAlpha <= 0.01) return;
          const isHookKind = blk.kind === 'hook';
          const bFont = blk.font || (isHookKind ? 'plus-jakarta' : 'plus-jakarta');
          const bScale = clamp(Number(blk.scale) || 1, 0.45, 2.4);
          const bSize = (isHookKind ? 30 : 20) * bScale;
          const bLineH = bSize * (isHookKind ? 1.22 : 1.35);
          const bLines = wrapLines(ctx, String(blk.text), W - 88, bFont, bSize, isHookKind ? 800 : 500, false);
          const bColor = blk.color || '#ffffff';
          const bY = (isHookKind ? H * 0.24 : H * 0.68) + (Number(blk.dy) || 0);
          const bX = Number(blk.dx) || 0;
          const bH = bLines.length * bLineH;
          if (blk.id) {
            ksHitBoxes[`extra:${blk.id}`] = { x: 44 + bX, y: bY - 10, w: W - 88, h: Math.max(32, bH + 20) };
          }
          ctx.save();
          ctx.globalAlpha = bAlpha;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = bColor;
          ctx.shadowColor = 'rgba(0,0,0,0.65)';
          ctx.shadowBlur = 12;
          setFont(ctx, bSize, isHookKind ? 800 : 500, bFont);
          bLines.forEach((line, li) => ctx.fillText(line, W / 2 + bX, bY + li * bLineH));
          ctx.restore();
        });
      }
      if (o.dynamicBeats === true && window.ReelDynamics) {
        try {
          const beats = o.beats || window.ReelDynamics.beatsFor(row, index, ksDuration, o.topicId || row.topicId || '', o.varietySeed || 0);
          window.ReelDynamics.draw(ctx, t, beats, { W, H, colors, hitBoxes: ksHitBoxes });
        } catch (_) {}
      }
      drawAmbientEffects(ctx, t, cleanOpts, colors);
      drawSceneTransitionOverlay(ctx, t, ksDuration, cleanOpts.sceneTransition, colors);
      if (renderOpts.showSafeZones) drawSocialUIOverlay(ctx, o.handle);
      return;
    }

    const mediaBounds = paintBackground(ctx, t, preset, colors, o, video);
    if (typeof renderOpts.onAfterMedia === 'function') {
      renderOpts.onAfterMedia(ctx, renderOpts.outHitBoxes || {});
    }

    const hookStyle = o.hookStyle && typeof o.hookStyle === 'object' ? o.hookStyle : {};
    const revealStyle = o.revealStyle && typeof o.revealStyle === 'object' ? o.revealStyle : {};
    const hookFont = hookStyle.font || o.font || preset.defaults?.font || 'playfair';
    const revealFont = revealStyle.font || ((!o.bodyFont || o.bodyFont === 'auto')
      ? (preset.defaults?.bodyFont || 'plus-jakarta')
      : o.bodyFont);
    const hookItalic = Boolean(preset.italicHook) && !preset.upper && !o.uppercaseHook;
    const revealItalic = preset.layout === 'cinema' || preset.mode === 'paper';

    const align = preset.align || 'left';
    const marginX = ['bento', 'journal', 'story-card', 'film-strip'].includes(preset.layout) ? 56
      : preset.layout === 'collage-grid' ? 50 : 44;
    const maxW = W - marginX * 2 - (preset.layout === 'vogue' ? 14 : 0);
    const x = align === 'center' ? W / 2 : marginX;
    const textScale = Number(o.textScale) || 1;
    const scale = (preset.scale || 1) * textScale;

    let gSize = (preset.layout === 'brutalist' ? 40 : (preset.layout === 'social-verified' || preset.layout === 'story-card') ? 24 : 31) * scale;
    let rSize = (preset.layout === 'cinema' ? 21 : (preset.layout === 'social-verified' || preset.layout === 'story-card') ? 17 : 18.5) * scale;

    const hookText = (preset.upper || o.uppercaseHook) ? row.hook.toLocaleUpperCase() : row.hook;
    const stagedReveal = Array.isArray(o.extraTexts) && o.extraTexts.some(blk => blk && blk.kind === 'reveal' && blk.text && blk.autoRevealStage);
    const revealText = stagedReveal ? '' : (row.reveal || '');

    const textMode = o.textMode || 'word';
    const isTwoAct = textMode === 'two-act';
    const availableH = mediaBounds ? (H - (mediaBounds.y + mediaBounds.h) - 115) : (H - 250);

    const hookLineFactor = preset.layout === 'brutalist' ? 1.08 : 1.22;
    const revLineFactor = 1.38;
    const sepGap = preset.layout === 'vogue' || preset.layout === 'monument-quote' || preset.layout === 'arch-frame' ? 34 : 24;

    let gLines = [];
    let rLines = [];
    // En "Script + Serif solapada" la revelación se dibuja más grande (revBoost); se corta
    // en líneas al tamaño final para que nunca se salga de la pantalla.
    const SCRIPT_REVEAL_FONTS = ['allura', 'great-vibes', 'alex-brush', 'sacramento', 'parisienne', 'pinyon-script', 'tangerine', 'mr-de-haviland', 'dancing-script'];
    const overlapWrapBoost = textMode === 'script-overlap'
      ? (SCRIPT_REVEAL_FONTS.includes(revealFont) ? 1.48 : 1.08)
      : 1;
    for (let attempt = 0; attempt < 14; attempt++) {
      gLines = wrapLines(ctx, hookText, maxW - 8, hookFont, gSize, 800, hookItalic);
      rLines = wrapLines(ctx, revealText, (maxW - 18) / overlapWrapBoost, revealFont, rSize, 500, revealItalic);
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
      const gapBelow = preset.layout === 'split-sheet' || preset.layout === 'collage-grid' || preset.layout === 'diagonal-split' ? 32 : 42;
      const belowMedia = mediaBounds.y + mediaBounds.h + gapBelow;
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
    if (preset.mode === 'card' || preset.mode === 'story-card') { hookColor = '#111827'; revealColor = '#4b5563'; }
    if (preset.mode === 'paper') { hookColor = '#1e242b'; revealColor = '#7f352e'; }
    if (preset.mode === 'polaroid') { hookColor = '#1b1d22'; revealColor = '#4e5563'; }

    const ov = o.layoutOverrides || {};
    if (ov.hook?.color) hookColor = ov.hook.color;
    if (hookStyle.color) hookColor = hookStyle.color;
    if (ov.reveal?.color) revealColor = ov.reveal.color;
    if (revealStyle.color) revealColor = revealStyle.color;

    /* --- Legibilidad automática: el texto se adapta al fondo REAL (video/foto/tarjeta) --- */
    LEGIB.halo = false;
    LEGIB.lightSurf = false;
    // Solo los modos que dibujan una cápsula oscura detrás de CADA línea fuerzan texto claro
    // (karaoke-pill pinta la cápsula solo en la palabra activa, así que no entra).
    const pillTextMode = textMode === 'boxed-lines' || o.textEffect === 'pill-bg';
    if (pillTextMode) {
      // Estos modos dibujan su propia cápsula oscura: el texto debe ser claro.
      if ((colorLum(hookColor) ?? 1) < 0.5 && !(ov.hook?.color || hookStyle.color)) hookColor = '#ffffff';
      if ((colorLum(revealColor) ?? 1) < 0.5 && !(ov.reveal?.color || revealStyle.color)) revealColor = '#f4f6f8';
    } else if (o.autoContrast === true) {
      const userHook = Boolean(ov.hook?.color || hookStyle.color);
      const userReveal = Boolean(ov.reveal?.color || revealStyle.color);
      const whole = sampleSurface(ctx, 0, topY - 10, W, blockH + 20);
      const surfHook = isTwoAct ? whole : sampleSurface(ctx, marginX - 10, topY - 6, W - marginX * 2 + 20, hookBlockH + 12);
      const surfRev = isTwoAct ? whole : sampleSurface(ctx, marginX - 10, revealStartY - 6, W - marginX * 2 + 20, revealBlockH + 12);
      let needScrim = null;
      if (surfHook && !userHook) {
        const r = legibleTextColor(hookColor, surfHook, 3.2);
        hookColor = r.color;
        if (r.changed || r.busy) LEGIB.halo = true;
        if (r.ratio < 3.6 || surfHook.sd > 0.24) needScrim = { dark: r.color === '#ffffff', ratio: r.ratio };
      }
      if (surfRev && !userReveal) {
        const r = legibleTextColor(revealColor, surfRev, 4.5);
        revealColor = r.color;
        if (r.changed || r.busy) LEGIB.halo = true;
        if (r.ratio < 4.5 || surfRev.sd > 0.24) needScrim = needScrim || { dark: r.color === '#ffffff', ratio: r.ratio };
      }
      LEGIB.lightSurf = Boolean(whole && whole.lum > 0.5);
      if (needScrim) {
        const hs0 = (o.hookStart !== '' && o.hookStart !== null && o.hookStart !== undefined && Number.isFinite(Number(o.hookStart))) ? Number(o.hookStart) : 0.08;
        const vis = clamp((t - hs0) / 0.4, 0, 1);
        drawScrim(ctx, 0, topY - 8, W, blockH + 16, needScrim.dark, 0.34 * vis);
      }
    }
    const hookOv = { dx: Number(ov.hook?.dx) || 0, dy: Number(ov.hook?.dy) || 0, scale: clamp(Number(hookStyle.scale || ov.hook?.scale) || 1, 0.45, 2.4) };
    const revealOv = { dx: Number(ov.reveal?.dx) || 0, dy: Number(ov.reveal?.dy) || 0, scale: clamp(Number(revealStyle.scale || ov.reveal?.scale) || 1, 0.45, 2.4) };
    const badgeOv = { dx: Number(ov.badge?.dx) || 0, dy: Number(ov.badge?.dy) || 0, scale: clamp(Number(ov.badge?.scale) || 1, 0.5, 2.2) };
    const wmOv = { dx: Number(ov.watermark?.dx) || 0, dy: Number(ov.watermark?.dy) || 0, scale: clamp(Number(ov.watermark?.scale) || 1, 0.5, 2.5) };
    const logoOv = { dx: Number(ov.logo?.dx) || 0, dy: Number(ov.logo?.dy) || 0, scale: clamp(Number(ov.logo?.scale) || 1, 0.4, 3.0) };
    const hitBoxes = { media: { x: 0, y: 0, w: W, h: H } };

    // Etiqueta superior estándar si la arquitectura no la integró ya
    const badgeText = (row.badge || '').trim();
    if (badgeText && !archInfo.badgeHandled) {
      ctx.save();
      const bFontSize = 10.5 * badgeOv.scale;
      setFont(ctx, bFontSize, 700, 'plus-jakarta');
      const bw = ctx.measureText(badgeText.toUpperCase()).width + 24 * badgeOv.scale;
      const bh = 22 * badgeOv.scale;
      const bx = (align === 'center' ? W / 2 - bw / 2 : marginX) + badgeOv.dx;
      const by = (topY - 40) + badgeOv.dy;
      ctx.fillStyle = ov.badge?.color || colors.accent;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, bh / 2);
      ctx.fill();
      ctx.fillStyle = '#101216';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText.toUpperCase(), bx + bw / 2, by + bh / 2 + 0.5);
      ctx.restore();
      hitBoxes.badge = { x: bx - 6, y: by - 6, w: bw + 12, h: bh + 12 };
    }

    const duration = Math.max(3, Number(o.duration) || 8);
    const defaultRevealStart = Math.max(0.85, duration * 0.34);
    const hookStart = Number.isFinite(Number(o.hookStart)) && o.hookStart !== '' && o.hookStart !== null && o.hookStart !== undefined
      ? clamp(Number(o.hookStart), 0, Math.max(0.1, duration - 0.5))
      : 0.08;
    const revealStart = Number.isFinite(Number(o.revealStart)) && o.revealStart !== '' && o.revealStart !== null && o.revealStart !== undefined
      ? clamp(Number(o.revealStart), 0.1, Math.max(0.2, duration - 0.4))
      : defaultRevealStart;
    const hookBlockDur = Number(o.hookDuration) > 0.2
      ? clamp(Number(o.hookDuration), 0.3, duration)
      : Math.max(0.6, revealStart - hookStart - 0.12);
    const revealBlockDur = Number(o.revealDuration) > 0.2
      ? clamp(Number(o.revealDuration), 0.3, duration)
      : Math.max(0.6, duration - revealStart - 0.3);
    const hookExplicitEnd = Number(o.hookDuration) > 0.2 ? hookStart + Number(o.hookDuration) : null;
    const revealExplicitEnd = Number(o.revealDuration) > 0.2 ? revealStart + Number(o.revealDuration) : null;
    const effect = o.transition || 'fade-up';
    const textEffect = o.textEffect || 'clean';

    function measureBlockHitBox(lines, baseY, size, lineHeight, weight, fontId, italic, xOffset, yOffset) {
      if (!lines.length) return null;
      setFont(ctx, size, weight, fontId, italic);
      let minX = Infinity, maxX = -Infinity;
      lines.forEach(line => {
        const lw = ctx.measureText(line).width;
        const ax = (align === 'center' ? x - lw / 2 : x) + xOffset;
        minX = Math.min(minX, ax);
        maxX = Math.max(maxX, ax + lw);
      });
      const padX = 14;
      const padY = 10;
      const bh = lines.length * lineHeight;
      return {
        x: Math.max(4, minX - padX),
        y: baseY + yOffset - padY,
        w: Math.max(40, (maxX - minX) + padX * 2),
        h: Math.max(28, bh + padY * 2)
      };
    }

    function renderTextBlock(lines, startT, blockDur, baseY, size, lineHeight, color, weight, fontId, isHook, italic = false, xOffset = 0, styleOv = null) {
      const blockEffect = styleOv?.transition || effect;
      let blockTextEffect = styleOv?.textEffect || textEffect;
      if (LEGIB.lightSurf && ['gold-foil', 'rose-gold', 'gradient-fill', 'neon-glow'].includes(blockTextEffect)) blockTextEffect = 'clean';
      let curY = baseY;
      const allWords = lines.flatMap(l => l.split(' '));
      const totalWords = Math.max(1, allWords.length);
      let globalWordIdx = 0;
      const activeWordFloat = clamp((t - startT) / Math.max(0.4, blockDur * 0.85), 0, 1) * totalWords;

      lines.forEach((line, li) => {
        setFont(ctx, size, weight, fontId, italic);
        const lineW = ctx.measureText(line).width;
        const anchorX = (align === 'center' ? x - lineW / 2 : x) + xOffset;

        if (textMode === 'boxed-lines' || blockTextEffect === 'pill-bg' || blockTextEffect === 'glass-pill') {
          const lineBegin = startT + li * 0.15;
          const la = clamp((t - lineBegin) / 0.32, 0, 1);
          if (la > 0) {
            const f = transitionFrame(blockEffect, la, li);
            ctx.save();
            ctx.globalAlpha = f.alpha;
            ctx.translate(anchorX + lineW / 2 + f.dx, curY + lineHeight / 2 + f.dy);
            ctx.rotate(f.angle);
            if (f.skewX) ctx.transform(1, 0, f.skewX, 1, 0, 0);
            ctx.scale(f.scale, f.scaleY);
            const padX = blockTextEffect === 'glass-pill' ? 18 : 14;
            const padY = blockTextEffect === 'glass-pill' ? 7 : 5;
            ctx.fillStyle = textMode === 'boxed-lines'
              ? (isHook ? colors.accent : rgba('#0d1016', 0.86))
              : blockTextEffect === 'glass-pill'
                ? 'rgba(255,255,255,0.16)'
                : rgba('#090b10', 0.68);
            ctx.beginPath();
            ctx.roundRect(-lineW / 2 - padX, -size / 2 - padY, lineW + padX * 2, size + padY * 2, blockTextEffect === 'glass-pill' ? 999 : 8);
            ctx.fill();
            if (blockTextEffect === 'glass-pill') {
              ctx.strokeStyle = 'rgba(255,255,255,0.42)';
              ctx.lineWidth = 1.2;
              ctx.stroke();
            }
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const fgCol = textMode === 'boxed-lines' && isHook ? '#101215' : color;
            applyTextEffectAndDraw(ctx, line, 0, 1, size, fgCol, 'clean', colors.accent, isHook, colors.isLightSurface);
            ctx.restore();
          }
          curY += lineHeight + (textMode === 'boxed-lines' ? 5 : 4);
          return;
        }

        if (textMode === 'line-by-line' || textMode === 'block' || textMode === 'script-overlap') {
          const lineBegin = textMode === 'block' ? startT : startT + li * 0.18;
          const la = clamp((t - lineBegin) / 0.42, 0, 1);
          if (la > 0) {
            const f = transitionFrame(blockEffect, la, li);
            ctx.save();
            ctx.globalAlpha = f.alpha;
            if (f.blur) ctx.filter = `blur(${f.blur}px)`;
            ctx.translate(anchorX + lineW / 2 + f.dx, curY + size / 2 + f.dy);
            ctx.rotate(f.angle);
            if (f.skewX) ctx.transform(1, 0, f.skewX, 1, 0, 0);
            ctx.scale(f.scale, f.scaleY);
            if (f.clip) {
              ctx.beginPath();
              if (f.clip === 'wipe-left' || f.clip === 'typewriter') ctx.rect(-lineW / 2 - 4, -size, (lineW + 8) * la, size * 2);
              else if (f.clip === 'wipe-right') ctx.rect(lineW / 2 - lineW * la, -size, lineW * la + 4, size * 2);
              else if (f.clip === 'wipe-up' || f.clip === 'ascend-mask') ctx.rect(-lineW / 2 - 6, size * 0.65 - size * 1.3 * la, lineW + 12, size * 1.3 * la + 6);
              else if (f.clip === 'wipe-down') ctx.rect(-lineW / 2, -size / 2, lineW, size * la + 4);
              else if (f.clip === 'split-reveal') ctx.rect(-lineW / 2 - 6, -(size * 0.7 * la), lineW + 12, size * 1.4 * la);
              else ctx.rect(-(lineW * la) / 2, -size, lineW * la, size * 2);
              ctx.clip();
            }
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            if (f.glow > 0) {
              ctx.shadowColor = colors.accent;
              ctx.shadowBlur = f.glow;
            }
            applyTextEffectAndDraw(ctx, line, 0, 0, size, color, blockTextEffect, colors.accent, isHook, colors.isLightSurface);
            ctx.restore();
          }
          curY += lineHeight;
          return;
        }

        if (textMode === 'letter-by-letter') {
          const charsBefore = lines.slice(0, li).join('').length;
          const chars = [...line];
          let charCursor = anchorX;
          chars.forEach((ch, ci) => {
            const chW = ctx.measureText(ch).width;
            if (ch !== ' ') {
              const globalCi = charsBefore + ci;
              const charBegin = startT + globalCi * 0.032;
              const a = clamp((t - charBegin) / 0.28, 0, 1);
              if (a > 0) {
                const f = transitionFrame(blockEffect, a, globalCi);
                ctx.save();
                ctx.globalAlpha = f.alpha;
                if (f.blur) ctx.filter = `blur(${f.blur}px)`;
                ctx.translate(charCursor + chW / 2 + f.dx * 0.5, curY + size / 2 + f.dy * 0.65);
                ctx.rotate(f.angle);
                if (f.skewX) ctx.transform(1, 0, f.skewX, 1, 0, 0);
                ctx.scale(f.scale, f.scaleY);
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                if (f.glow > 0) {
                  ctx.shadowColor = colors.accent;
                  ctx.shadowBlur = f.glow;
                }
                applyTextEffectAndDraw(ctx, ch, 0, 0, size, color, blockTextEffect, colors.accent, isHook, colors.isLightSurface);
                ctx.restore();
              }
            }
            charCursor += chW;
          });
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
            applyTextEffectAndDraw(ctx, visibleSlice + (showCursor ? '|' : ''), anchorX, curY, size, color, blockTextEffect, colors.accent, isHook, colors.isLightSurface);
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
                applyTextEffectAndDraw(ctx, word, 0, 0, size, col, blockTextEffect, colors.accent, isHook, colors.isLightSurface);
              } else {
                ctx.globalAlpha = isPast || isActive ? 1 : 0.74;
                applyTextEffectAndDraw(ctx, word, 0, 0, size, color, blockTextEffect, colors.accent, isHook, colors.isLightSurface);
              }
              ctx.restore();
            }
          } else {
            const wordBegin = startT + wi * 0.095;
            const a = clamp((t - wordBegin) / 0.3, 0, 1);
            if (a > 0) {
              const f = transitionFrame(blockEffect, a, wi);
              ctx.save();
              ctx.globalAlpha = f.alpha;
              if (f.blur) ctx.filter = `blur(${f.blur}px)`;
              ctx.translate(cursor + wordW / 2 + f.dx, curY + size / 2 + f.dy);
              ctx.rotate(f.angle);
              if (f.skewX) ctx.transform(1, 0, f.skewX, 1, 0, 0);
              ctx.scale(f.scale, f.scaleY);
              if (f.clip) {
                ctx.beginPath();
                if (f.clip === 'wipe-left' || f.clip === 'typewriter') ctx.rect(-wordW / 2 - 2, -size, (wordW + 4) * a, size * 2);
                else if (f.clip === 'wipe-right') ctx.rect(wordW / 2 - wordW * a, -size, wordW * a + 2, size * 2);
                else if (f.clip === 'wipe-up' || f.clip === 'ascend-mask') ctx.rect(-wordW / 2 - 4, size * 0.6 - size * 1.2 * a, wordW + 8, size * 1.2 * a + 4);
                else if (f.clip === 'wipe-down') ctx.rect(-wordW / 2, -size / 2, wordW, size * a + 2);
                else if (f.clip === 'split-reveal') ctx.rect(-wordW / 2 - 4, -(size * 0.7 * a), wordW + 8, size * 1.4 * a);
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
              applyTextEffectAndDraw(ctx, word, 0, 0, size, color, blockTextEffect, colors.accent, isHook, colors.isLightSurface);
              ctx.restore();
            }
          }
          cursor += wordW + spaceW;
        }
        curY += lineHeight;
      });
    }

    const revIndent = archInfo.revealIndent || 0;
    const isScriptOverlap = textMode === 'script-overlap';
    const gSizeAdj = gSize * hookOv.scale;
    const lineHAdj = lineH * hookOv.scale;
    const rSizeAdj = rSize * revealOv.scale;
    const rLineHAdj = rLineH * revealOv.scale;

    const hookVisAlpha = t < hookStart
      ? 0
      : (hookExplicitEnd !== null
        ? (t >= hookExplicitEnd ? 0 : t > hookExplicitEnd - 0.15 ? clamp((hookExplicitEnd - t) / 0.15, 0, 1) : 1)
        : 1);
    const revealVisAlpha = t < revealStart
      ? 0
      : (revealExplicitEnd !== null
        ? (t >= revealExplicitEnd ? 0 : t > revealExplicitEnd - 0.15 ? clamp((revealExplicitEnd - t) / 0.15, 0, 1) : 1)
        : 1);

    const drawStyledBlock = (lines, startT, blockDur, baseY, size, lineHeight, color, weight, fontId, isHook, italic, xOffset, styleOv) => {
      const prevEff = o.transition;
      const prevTxtEff = o.textEffect;
      // Note: renderTextBlock reads local `effect` & `textEffect` from closure; we wrap via helper below
      renderTextBlock(lines, startT, blockDur, baseY, size, lineHeight, color, weight, fontId, isHook, italic, xOffset, styleOv);
    };

    if (isTwoAct) {
      const actBlend = easeOutCubic(clamp((t - (revealStart - 0.35)) / 0.45, 0, 1));
      const hookScale = lerp(1.05, 0.78, actBlend);
      const hookYShift = lerp(blockH * 0.12, 0, actBlend);
      if (hookVisAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = lerp(1, 0.82, actBlend) * hookVisAlpha;
        drawStyledBlock(gLines, hookStart, hookBlockDur, topY + hookYShift + hookOv.dy, gSizeAdj * hookScale, lineHAdj * hookScale, hookColor, 800, hookFont, true, hookItalic, hookOv.dx, hookStyle);
        ctx.restore();
      }
      if (revealVisAlpha > 0.01 && !stagedReveal) {
        ctx.save();
        ctx.globalAlpha = revealVisAlpha;
        drawStyledBlock(rLines, revealStart, revealBlockDur, revealStartY + revealOv.dy, rSizeAdj * 1.04, rLineHAdj * 1.04, revealColor, 500, revealFont, false, revealItalic, revIndent + revealOv.dx, revealStyle);
        ctx.restore();
      }
      hitBoxes.hook = measureBlockHitBox(gLines, topY + hookYShift, gSizeAdj * hookScale, lineHAdj * hookScale, 800, hookFont, hookItalic, hookOv.dx, hookOv.dy);
      hitBoxes.reveal = measureBlockHitBox(rLines, revealStartY, rSizeAdj * 1.04, rLineHAdj * 1.04, 500, revealFont, revealItalic, revIndent + revealOv.dx, revealOv.dy);
    } else if (isScriptOverlap) {
      const overlapY = topY + hookBlockH - Math.min(26, gSize * 0.45);
      const revBoost = ['allura', 'great-vibes', 'alex-brush', 'sacramento', 'parisienne', 'pinyon-script', 'tangerine', 'mr-de-haviland', 'dancing-script'].includes(revealFont) ? 1.48 : 1.08;
      if (hookVisAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = hookVisAlpha;
        drawStyledBlock(gLines, hookStart, hookBlockDur, topY + hookOv.dy, gSizeAdj * 1.08, lineHAdj * 1.04, hookColor, 400, hookFont, true, hookItalic, hookOv.dx, hookStyle);
        ctx.restore();
      }
      if (revealVisAlpha > 0.01 && !stagedReveal) {
        ctx.save();
        ctx.globalAlpha = revealVisAlpha;
        const revStartOverlap = Number.isFinite(Number(o.revealStart)) && o.revealStart !== '' && o.revealStart !== null && o.revealStart !== undefined
          ? revealStart
          : Math.max(0.45, revealStart * 0.55);
        drawStyledBlock(rLines, revStartOverlap, revealBlockDur, overlapY + revealOv.dy, rSizeAdj * revBoost, rLineHAdj * (revBoost > 1.2 ? 1.2 : 1.05), revealColor, 400, revealFont, false, revealItalic, revIndent + revealOv.dx, revealStyle);
        ctx.restore();
      }
      hitBoxes.hook = measureBlockHitBox(gLines, topY, gSizeAdj * 1.08, lineHAdj * 1.04, 400, hookFont, hookItalic, hookOv.dx, hookOv.dy);
      hitBoxes.reveal = measureBlockHitBox(rLines, overlapY, rSizeAdj * revBoost, rLineHAdj * (revBoost > 1.2 ? 1.2 : 1.05), 400, revealFont, revealItalic, revIndent + revealOv.dx, revealOv.dy);
    } else {
      if (hookVisAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = hookVisAlpha;
        drawStyledBlock(gLines, hookStart, hookBlockDur, topY + hookOv.dy, gSizeAdj, lineHAdj, hookColor, 800, hookFont, true, hookItalic, hookOv.dx, hookStyle);
        ctx.restore();
      }
      if (revealVisAlpha > 0.01 && !stagedReveal) {
        ctx.save();
        ctx.globalAlpha = revealVisAlpha;
        drawStyledBlock(rLines, revealStart, revealBlockDur, revealStartY + revealOv.dy, rSizeAdj, rLineHAdj, revealColor, 500, revealFont, false, revealItalic, revIndent + revealOv.dx, revealStyle);
        ctx.restore();
      }
      hitBoxes.hook = measureBlockHitBox(gLines, topY, gSizeAdj, lineHAdj, 800, hookFont, hookItalic, hookOv.dx, hookOv.dy);
      hitBoxes.reveal = measureBlockHitBox(rLines, revealStartY, rSizeAdj, rLineHAdj, 500, revealFont, revealItalic, revIndent + revealOv.dx, revealOv.dy);
    }

    // Bloques adicionales de Gancho / Revelación con estilo y tiempo individual
    if (Array.isArray(o.extraTexts) && o.extraTexts.length) {
      o.extraTexts.forEach(blk => {
        if (!blk || !String(blk.text || '').trim()) return;
        const bStart = Math.max(0, Number(blk.start) || 0);
        const bDur = Math.max(0.3, Number(blk.duration) || 2.5);
        const bEnd = bStart + bDur;
        if (t < bStart || t >= bEnd) return;
        const bAlpha = t > bEnd - 0.15 ? clamp((bEnd - t) / 0.15, 0, 1) : 1;
        if (bAlpha <= 0.01) return;
        const isHookKind = blk.kind === 'hook';
        const bFont = blk.font || (isHookKind ? hookFont : revealFont);
        const bScale = clamp(Number(blk.scale) || 1, 0.45, 2.4);
        const bSize = (isHookKind ? gSize : rSize) * bScale;
        const bLineH = bSize * (isHookKind ? hookLineFactor : revLineFactor);
        const bText = (isHookKind && (preset.upper || o.uppercaseHook)) ? String(blk.text).toLocaleUpperCase() : String(blk.text);
        const bLines = wrapLines(ctx, bText, maxW - (isHookKind ? 8 : 18), bFont, bSize, isHookKind ? 800 : 500, isHookKind ? hookItalic : revealItalic);
        const bColor = blk.color || (isHookKind ? hookColor : revealColor);
        const bY = (isHookKind ? (topY + hookOv.dy) : (revealStartY + revealOv.dy)) + (Number(blk.dy) || 0);
        const bX = (isHookKind ? hookOv.dx : (revIndent + revealOv.dx)) + (Number(blk.dx) || 0);
        const box = blk.id && measureBlockHitBox(bLines, bY, bSize, bLineH, isHookKind ? 800 : 500, bFont, isHookKind ? hookItalic : revealItalic, bX, 0);
        if (box) hitBoxes[`extra:${blk.id}`] = box;
        ctx.save();
        ctx.globalAlpha = bAlpha;
        renderTextBlock(bLines, bStart, bDur, bY, bSize, bLineH, bColor, isHookKind ? 800 : 500, bFont, isHookKind, isHookKind ? hookItalic : revealItalic, bX, blk);
        ctx.restore();
      });
    }

    // Mensajes dinámicos que entran y salen (emojis animados, ganchos extra, CTA final)
    if (o.dynamicBeats === true && window.ReelDynamics) {
      try {
        const beats = o.beats || window.ReelDynamics.beatsFor(row, index, duration, o.topicId || row.topicId || '', o.varietySeed || 0);
        const textAvoidTop = Math.min(topY, revealStartY) - 34;
        const textAvoidBottom = Math.max(topY + blockH, revealStartY + revealBlockH, revealStartY + rSizeAdj * 4.2) + 44;
        window.ReelDynamics.draw(ctx, t, beats, { W, H, colors, avoid: { y0: textAvoidTop, y1: textAvoidBottom }, hitBoxes });
      } catch (_) {}
    }

    drawAmbientEffects(ctx, t, o, colors);

    // Transición cinematográfica de entrada de escena (estilo Canva / CapCut)
    drawSceneTransitionOverlay(ctx, t, duration, o.sceneTransition, colors);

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

    // Marca de agua redimensionable y movible por el usuario
    if (o.handle && preset.layout !== 'social-verified' && !archInfo.watermarkHandled) {
      const wmSize = clamp((Number(o.watermarkSize) || 14) * wmOv.scale, 8, 56);
      ctx.save();
      setFont(ctx, wmSize, 600, revealFont);
      const textW = ctx.measureText(o.handle).width;
      const wx = W / 2 + wmOv.dx;
      const wy = H - Math.max(36, wmSize + 22) + wmOv.dy;

      const boxX = wx - textW / 2 - 12;
      const boxY = wy - wmSize * 0.82;
      const boxW = textW + 24;
      const boxH = wmSize * 1.38;

      // Fondo sutil tipo cápsula de cristal para legibilidad perfecta a cualquier tamaño
      ctx.fillStyle = colors.isLightSurface ? 'rgba(255,255,255,0.72)' : 'rgba(10,12,16,0.52)';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, wmSize * 0.7);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = ov.watermark?.color || (colors.isLightSurface ? '#1f242c' : 'rgba(255,255,255,0.92)');
      ctx.fillText(o.handle, wx, wy + wmSize * 0.12);
      ctx.restore();

      hitBoxes.watermark = { x: boxX - 6, y: boxY - 6, w: boxW + 12, h: boxH + 12 };
    }

    // Logo de empresa del cliente como marca de agua (arrastrable, redimensionable y con opacidad)
    if (o.clientLogoImg && o.clientLogoImg.complete && o.clientLogoImg.naturalWidth > 0) {
      const baseW = clamp((Number(o.logoSize) || 74) * logoOv.scale, 26, 260);
      const ratio = o.clientLogoImg.naturalHeight / Math.max(1, o.clientLogoImg.naturalWidth);
      const drawW = baseW;
      const drawH = clamp(baseW * ratio, 18, 220);
      const lx = (W - drawW - 26) + logoOv.dx;
      const ly = 34 + logoOv.dy;
      ctx.save();
      ctx.globalAlpha = clamp(Number(o.logoOpacity ?? 0.85), 0.15, 1);
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 10;
      ctx.drawImage(o.clientLogoImg, lx, ly, drawW, drawH);
      ctx.restore();
      hitBoxes.logo = { x: lx - 6, y: ly - 6, w: drawW + 12, h: drawH + 12 };
    }

    if (renderOpts.outHitBoxes && typeof renderOpts.outHitBoxes === 'object') {
      Object.assign(renderOpts.outHitBoxes, hitBoxes);
    }

    if (renderOpts.showSafeZones) {
      drawSocialUIOverlay(ctx, o.handle);
    }

    // Superposición interactiva de edición directa (solo vista previa, nunca al exportar)
    if (!renderOpts.exporting && renderOpts.interactive) {
      drawInteractiveOverlay(ctx, hitBoxes, renderOpts.selectedElement, renderOpts.hoveredElement, renderOpts.snapX, renderOpts.snapY);
    }

    ctx.filter = 'none';
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  function drawInteractiveOverlay(ctx, hitBoxes, selected, hovered, snapX, snapY) {
    const labels = {
      subtitle: 'Subtítulos',
      hook: 'Gancho',
      reveal: 'Revelación',
      badge: 'Etiqueta',
      watermark: 'Marca de agua',
      logo: 'Logo cliente',
      media: 'Fondo (Video/Foto)'
    };

    ctx.save();
    // Guías magnéticas de centrado
    if (snapX) {
      ctx.strokeStyle = 'rgba(169, 219, 114, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(W / 2, 0);
      ctx.lineTo(W / 2, H);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (snapY) {
      ctx.strokeStyle = 'rgba(169, 219, 114, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Marco sutil en hover
    if (hovered && hovered !== selected && hovered !== 'media' && hitBoxes[hovered]) {
      const b = hitBoxes[hovered];
      ctx.strokeStyle = 'rgba(169, 219, 114, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.setLineDash([]);
    }

    // Marco de selección activa + tiradores de escala en las esquinas
    if (selected && hitBoxes[selected]) {
      const b = hitBoxes[selected];
      const isMedia = selected === 'media';
      ctx.strokeStyle = isMedia ? 'rgba(94, 234, 212, 0.85)' : '#a9db72';
      ctx.lineWidth = 2;
      ctx.strokeRect(isMedia ? 6 : b.x, isMedia ? 6 : b.y, isMedia ? W - 12 : b.w, isMedia ? H - 12 : b.h);

      // Etiqueta de elemento seleccionado
      const lbl = labels[selected] || { beat: 'Mensaje', extra: 'Texto', emoji: 'Emoji' }[selected.split(':')[0]] || selected;
      setFont(ctx, 10, 700, 'plus-jakarta');
      const lw = ctx.measureText(lbl).width + 14;
      const lx = isMedia ? 14 : clamp(b.x, 8, W - lw - 8);
      const ly = isMedia ? 14 : Math.max(8, b.y - 22);
      ctx.fillStyle = isMedia ? '#5eead4' : '#a9db72';
      ctx.beginPath();
      ctx.roundRect(lx, ly, lw, 18, 5);
      ctx.fill();
      ctx.fillStyle = '#0e1210';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, lx + 7, ly + 9.5);

      // 4 esquinas para redimensionar arrastrando
      if (!isMedia) {
        const corners = [
          [b.x, b.y],
          [b.x + b.w, b.y],
          [b.x, b.y + b.h],
          [b.x + b.w, b.y + b.h]
        ];
        corners.forEach(([cx, cy]) => {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#a9db72';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
      }
    }
    ctx.restore();
  }

  window.ReelRenderer = Object.freeze({ W, H, draw, drawOverlay: drawInteractiveOverlay });
})();
