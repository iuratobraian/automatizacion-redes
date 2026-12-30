/* Motor de renderizado Canvas 2D Pro para Fábrica de Reels.
 * Soporta 14 arquitecturas editoriales distintas, parejas tipográficas (Google Fonts + sistema),
 * marca de agua redimensionable, 8 modos de letras, 6 acabados, 6 encuadres y simulación IG/TikTok.
 */
(() => {
  const W = 540;
  const H = 960;

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  // Etiquetas con ancho fijo: se resumen a una idea completa en vez de cortar la palabra al medio.
  const clarityFit = (t, n) => {
    const s = String(t || '');
    if (s.length <= n) return s;
    return window.ScriptClarity ? window.ScriptClarity.fitChars(s, n) : s.slice(0, s.lastIndexOf(' ', n) > n * 0.5 ? s.lastIndexOf(' ', n) : n);
  };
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
    // Cursivas de un solo peso: se usa su peso real (sin negrita falsa) ni inclinación sintética,
    // y se agrandan porque su letra es ópticamente más chica.
    const f = window.ReelPresets.fontById[fontId];
    const w = f?.weight || weight;
    const it = italic && !f?.script;
    const px = Math.round(size * (f?.sizeBoost || 1));
    ctx.font = `${it ? 'italic ' : ''}${w} ${px}px ${fontStack(fontId)}`;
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
        isLightSurface: fixedLightModes.includes(preset.mode) || preset.mode === 'pastel' || preset.lightSurface === true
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

  function computeCameraMotion(t, dur, motionId, framing, preset, globalT = t, bpm = 0) {
    const prog = clamp(t / Math.max(1, dur), 0, 1);
    const resolved = (!motionId || motionId === 'auto')
      ? (preset?.defaults?.cameraMotion || (framing === 'ken-burns' ? 'zoom-in-slow' : 'static'))
      : motionId;

    let zoom = 1.02;
    let panX = 0;
    let panY = 0;
    let rot = 0;
    let blur = 0;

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
        // Bombeo al ritmo de la música, con el tiempo GLOBAL del reel: antes usaba el tiempo de cada
        // clip (el latido se reiniciaba en cada corte) y latía fuerte y fijo aunque no hubiera música.
        if (bpm > 0) {
          const beatLen = 60 / bpm;
          const phase = ((globalT % beatLen) + beatLen) % beatLen;
          zoom = 1.03 + 0.022 * Math.exp(-phase / 0.12);
        } else {
          zoom = lerp(1.02, 1.1, prog);
        }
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
      // Pack Fábrica Motion 03 (valores del pack en 1080 px, acá a la mitad porque el lienzo es 540)
      case 'punch-in': // golpe de zoom al arrancar el clip (gancho)
        zoom = 1 + 0.25 * easeOutCubic(clamp(t / 0.2, 0, 1)) - 0.06 * easeOutCubic(clamp((t - 0.2) / 1.2, 0, 1));
        break;
      case 'temblor': { // sacudida de impacto que se apaga sola
        const q = Math.exp(-7 * t);
        zoom = 1.06; panX = Math.sin(t * 100) * 12.5 * q; panY = Math.cos(t * 83) * 9 * q; rot = Math.sin(t * 70) * 0.01 * q;
        break;
      }
      case 'ken-burns-diag':
        zoom = 1 + 0.2 * prog; panX = 22 * prog; panY = -17 * prog;
        break;
      case 'zoom-borroso': { // zoom rápido con desenfoque al entrar
        const q = Math.sin(Math.PI * clamp(t / 0.55, 0, 1));
        zoom = 1.03 + 0.35 * q; blur = 10 * q;
        break;
      }
      case 'barrido': { // barrido lateral con desenfoque al entrar
        const q = Math.sin(Math.PI * clamp(t / 0.5, 0, 1));
        zoom = 1.08; panX = 75 * q; blur = 12 * q;
        break;
      }
      default:
        zoom = framing === 'ken-burns' ? lerp(1.0, 1.12, prog) : 1.0;
        break;
    }
    return { zoom, panX, panY, rot, blur };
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

  /** Encuadre tipo cover anclado al rostro (ideal para mitades 50/50 donde el recorte centrado cortaría la cabeza). */
  function drawFaceAnchoredCover(ctx, src, rx, ry, rw, rh, zoom = 1, panX = 0, panY = 0, rot = 0) {
    if (!isMediaReady(src)) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const { w: vw, h: vh } = mediaDimensions(src);
    const s = Math.max(rw / vw, rh / vh) * Math.max(1, zoom);
    const dw = vw * s;
    const dh = vh * s;
    const faceAnchorY = vh > vw ? 0.30 : 0.38;
    const desiredTop = ry + rh * 0.42 - dh * faceAnchorY;
    const minTop = ry + rh - dh;
    const maxTop = ry;
    const dx = rx + (rw - dw) / 2 + panX;
    const dy = clamp(desiredTop + panY, minTop, maxTop);
    if (rot) {
      ctx.save();
      ctx.translate(rx + rw / 2, ry + rh / 2);
      ctx.rotate(rot);
      ctx.drawImage(src, dx - (rx + rw / 2), dy - (ry + rh / 2), dw, dh);
      ctx.restore();
    } else {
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
      const activeSrc = isMediaReady(cur) ? cur : ms.fallback;
      drawSingleMediaCover(ctx, activeSrc, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
      return;
    }

    const e = easeOutCubic(p);
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.clip();

    // Panel de video con escala, esquinas redondeadas y oscurecido opcional (para scroll y pilas)
    const pane = (src, offY, k = 1, radius = 0, dim = 0) => {
      ctx.save();
      const cx = rx + rw / 2;
      const cy = ry + rh / 2 + offY;
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
      if (radius > 0.5) {
        ctx.beginPath();
        ctx.roundRect(rx, ry + offY, rw, rh, radius);
        ctx.clip();
      }
      drawSingleMediaCover(ctx, src, rx, ry + offY, rw, rh, fZoom, fPanX, fPanY, rot);
      if (dim > 0.01) {
        ctx.fillStyle = `rgba(0,0,0,${dim.toFixed(3)})`;
        ctx.fillRect(rx, ry + offY, rw, rh);
      }
      ctx.restore();
    };
    // Inercia de scroll de feed: arranca rápido, se pasa un pelito y se acomoda
    const momentum = q => {
      const c1 = 1.15;
      const u = clamp(q, 0, 1) - 1;
      return 1 + (c1 + 1) * u * u * u + c1 * u * u;
    };

    // Panel con desplazamiento libre (x, y), escala, radio, oscurecido y giro
    const pane2 = (src, offX, offY, k = 1, radius = 0, dim = 0, angle = 0) => {
      ctx.save();
      const cx = rx + rw / 2 + offX;
      const cy = ry + rh / 2 + offY;
      ctx.translate(cx, cy);
      if (angle) ctx.rotate(angle);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
      if (radius > 0.5) {
        ctx.beginPath();
        ctx.roundRect(rx + offX, ry + offY, rw, rh, radius);
        ctx.clip();
      }
      drawSingleMediaCover(ctx, src, rx + offX, ry + offY, rw, rh, fZoom, fPanX, fPanY, rot);
      if (dim > 0.01) {
        ctx.fillStyle = `rgba(0,0,0,${dim.toFixed(3)})`;
        ctx.fillRect(rx + offX, ry + offY, rw, rh);
      }
      ctx.restore();
    };
    const withBlur = (px, fn) => {
      ctx.save();
      if (px > 0.4) ctx.filter = `${ctx.filter && ctx.filter !== 'none' ? ctx.filter + ' ' : ''}blur(${px.toFixed(1)}px)`;
      fn();
      ctx.restore();
    };
    // Brillo central breve (en el pico de los zooms)
    const glow = amount => {
      if (amount <= 0.01) return;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createRadialGradient(rx + rw / 2, ry + rh / 2, 0, rx + rw / 2, ry + rh / 2, Math.max(rw, rh) * 0.7);
      g.addColorStop(0, `rgba(255,255,255,${amount.toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.restore();
    };
    // Estela de luz horizontal en el pico del látigo
    const streak = amount => {
      if (amount <= 0.01) return;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createLinearGradient(rx, ry + rh * 0.45, rx, ry + rh * 0.55);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,255,255,${amount.toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx, ry + rh * 0.3, rw, rh * 0.4);
      ctx.restore();
    };

    switch (tx) {
      // Scroll de feed: el clip actual sube y el siguiente entra desde abajo (como deslizar en Reels)
      case 'scroll-down':
      case 'scroll-up': {
        const dir = tx === 'scroll-down' ? 1 : -1;
        const m = momentum(p);
        const bump = Math.sin(Math.PI * clamp(p, 0, 1));
        const gap = 16;
        const k = 1 - 0.06 * bump;
        const radius = 30 * bump;
        ctx.fillStyle = '#050608';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.save();
        if (bump > 0.25) ctx.filter = `${ctx.filter && ctx.filter !== 'none' ? ctx.filter + ' ' : ''}blur(${(bump * 2.4).toFixed(1)}px)`;
        pane(prev, -dir * (rh + gap) * m, k, radius);
        pane(cur, dir * (rh + gap) * (1 - m), k, radius);
        ctx.restore();
        break;
      }

      // Pila de tarjetas: el siguiente clip se apoya encima y el anterior se hunde
      case 'stack-up':
      case 'stack-down': {
        const dir = tx === 'stack-up' ? 1 : -1;
        const m = momentum(p);
        pane(prev, -dir * rh * 0.12 * e, 1 - 0.08 * e, 26 * e, 0.5 * e);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.5)';
        ctx.shadowBlur = 40 * (1 - e);
        pane(cur, dir * rh * (1 - m), 1, 26 * (1 - e));
        ctx.restore();
        break;
      }

      case 'whip-up':
      case 'whip-down': {
        const dir = tx === 'whip-up' ? 1 : -1;
        const blurPx = Math.sin(p * Math.PI) * 8;
        ctx.save();
        if (blurPx > 0.5) ctx.filter = `${ctx.filter && ctx.filter !== 'none' ? ctx.filter + ' ' : ''}blur(${blurPx.toFixed(1)}px)`;
        drawSingleMediaCover(ctx, prev, rx, ry - dir * rh * e, rw, rh, fZoom * 1.06, fPanX, fPanY, rot);
        drawSingleMediaCover(ctx, cur, rx, ry + dir * rh * (1 - e), rw, rh, fZoom * 1.06, fPanX, fPanY, rot);
        ctx.restore();
        break;
      }

      case 'slide-down':
        drawSingleMediaCover(ctx, prev, rx, ry + rh * e, rw, rh, fZoom, fPanX, fPanY, rot);
        drawSingleMediaCover(ctx, cur, rx, ry - rh * (1 - e), rw, rh, fZoom, fPanX, fPanY, rot);
        break;

      // Disolución moderna: el clip que se va se desenfoca y el nuevo entra enfocando con un leve zoom
      case 'crossfade':
        withBlur(5 * e, () => pane2(prev, 0, 0, 1 + 0.03 * e));
        ctx.save();
        ctx.globalAlpha = e;
        withBlur(5 * (1 - e), () => pane2(cur, 0, 0, 1.04 - 0.04 * e));
        ctx.restore();
        break;

      // Empuje lateral tipo tarjetas: se achican un poco, redondean y llevan desenfoque de movimiento
      case 'slide-left':
      case 'slide-right': {
        const dir = tx === 'slide-left' ? 1 : -1;
        const m = momentum(p);
        const bump = Math.sin(Math.PI * clamp(p, 0, 1));
        ctx.fillStyle = '#050608';
        ctx.fillRect(rx, ry, rw, rh);
        withBlur(bump * 3, () => {
          pane2(prev, -dir * (rw + 14) * m, 0, 1 - 0.06 * bump, 26 * bump);
          pane2(cur, dir * (rw + 14) * (1 - m), 0, 1 - 0.06 * bump, 26 * bump);
        });
        break;
      }

      case 'slide-up': {
        const m = momentum(p);
        withBlur(Math.sin(Math.PI * p) * 3, () => {
          pane2(prev, 0, -rh * m);
          pane2(cur, 0, rh * (1 - m));
        });
        break;
      }

      // Látigo con golpe de escala y estela de luz en el medio
      case 'whip-pan': {
        const bump = Math.sin(p * Math.PI);
        withBlur(bump * 9, () => {
          pane2(prev, -rw * e, 0, 1.06 + 0.06 * bump);
          pane2(cur, rw * (1 - e), 0, 1.06 + 0.06 * bump);
        });
        streak(bump * 0.35, 'horizontal');
        break;
      }

      // Zoom "a través": el clip se dispara hacia la cámara con desenfoque y el nuevo aterriza enfocando
      case 'zoom-in':
      case 'zoom-out': {
        const inward = tx === 'zoom-in';
        const pa = clamp(p / 0.55, 0, 1);
        const pb = clamp((p - 0.45) / 0.55, 0, 1);
        if (p < 0.55) withBlur(10 * pa * pa, () => pane2(prev, 0, 0, inward ? 1 + 0.55 * pa * pa : 1 - 0.22 * pa));
        if (p > 0.45) {
          ctx.save();
          ctx.globalAlpha = clamp((p - 0.45) / 0.15, 0, 1);
          withBlur(10 * (1 - easeOutCubic(pb)), () => pane2(cur, 0, 0, inward ? 1.35 - 0.35 * easeOutCubic(pb) : 0.8 + 0.2 * easeOutCubic(pb)));
          ctx.restore();
        }
        glow(Math.max(0, 1 - Math.abs(p - 0.5) / 0.16) * 0.45);
        break;
      }

      // Giro con zoom: gira y se aleja, el nuevo entra girando al revés
      case 'spin-zoom': {
        const pa = clamp(p / 0.5, 0, 1);
        const pb = easeOutCubic(clamp((p - 0.5) / 0.5, 0, 1));
        if (p < 0.5) withBlur(8 * pa, () => pane2(prev, 0, 0, 1 + 0.45 * pa * pa, 0, 0, 0.22 * pa * pa));
        else withBlur(8 * (1 - pb), () => pane2(cur, 0, 0, 1.45 - 0.45 * pb, 0, 0, -0.22 * (1 - pb)));
        glow(Math.max(0, 1 - Math.abs(p - 0.5) / 0.12) * 0.3);
        break;
      }

      // Transiciones en video del pack Motion 05 (fondo negro → 'screen'): corte en el pico de luz
      case 'tx-destello':
      case 'tx-quemado': {
        pane2(p < 0.5 ? prev : cur, 0, 0, 1 + 0.05 * Math.sin(p * Math.PI));
        const v = transitionVideo(tx === 'tx-destello' ? 'destello' : 'quemado');
        if (v && v.readyState >= 2 && v.videoWidth) {
          const len = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 1;
          const want = clamp(p, 0, 1) * (len - 0.04);
          if (Math.abs(v.currentTime - want) > 0.03) { try { v.currentTime = want; } catch {} }
          ctx.save(); ctx.globalCompositeOperation = 'screen';
          const sc = Math.max(rw / v.videoWidth, rh / v.videoHeight);
          ctx.drawImage(v, rx + (rw - v.videoWidth * sc) / 2, ry + (rh - v.videoHeight * sc) / 2, v.videoWidth * sc, v.videoHeight * sc);
          ctx.restore();
        } else {
          // Todavía cargando: destello dibujado para no cortar en seco
          const peak = Math.sin(p * Math.PI);
          ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = `rgba(255,170,90,${(peak * 0.7).toFixed(3)})`; ctx.fillRect(rx, ry, rw, rh); ctx.restore();
        }
        break;
      }

      // Destello de luz cálida (light leak) en vez de un blanco plano
      case 'flash-white':
      case 'light-leak': {
        const peak = Math.sin(p * Math.PI);
        pane2(p < 0.5 ? prev : cur, 0, 0, 1 + 0.04 * peak);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const lx = tx === 'light-leak' ? rx + rw * (1.2 - 1.4 * p) : rx + rw * 0.5;
        const lg = ctx.createRadialGradient(lx, ry + rh * 0.35, 10, lx, ry + rh * 0.35, Math.max(rw, rh) * 0.9);
        const warm = tx === 'light-leak' ? '255,150,80' : '255,236,214';
        lg.addColorStop(0, `rgba(255,255,255,${(peak * 0.95).toFixed(3)})`);
        lg.addColorStop(0.35, `rgba(${warm},${(peak * 0.75).toFixed(3)})`);
        lg.addColorStop(1, `rgba(${tx === 'light-leak' ? '255,60,120' : warm},${(peak * 0.25).toFixed(3)})`);
        ctx.fillStyle = lg;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.restore();
        break;
      }

      // Fundido a negro con desenfoque y leve alejamiento (más cine)
      case 'fade-black': {
        const dark = Math.sin(p * Math.PI);
        withBlur(dark * 6, () => pane2(p < 0.5 ? prev : cur, 0, 0, 1 - 0.04 * dark));
        ctx.fillStyle = `rgba(0,0,0,${(dark * 0.94).toFixed(3)})`;
        ctx.fillRect(rx, ry, rw, rh);
        break;
      }

      // Barrido diagonal con filo de luz
      case 'wipe-diagonal': {
        const m = easeOutCubic(p);
        pane2(prev, 0, 0, 1 + 0.03 * m);
        const shift = (rw + rh * 0.65) * m;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + shift, ry);
        ctx.lineTo(rx + shift - rh * 0.65, ry + rh);
        ctx.lineTo(rx, ry + rh);
        ctx.closePath();
        ctx.clip();
        pane2(cur, 0, 0, 1.04 - 0.04 * m);
        ctx.restore();
        if (p < 0.98) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.9)';
          ctx.shadowColor = 'rgba(255,255,255,0.9)';
          ctx.shadowBlur = 18;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(rx + shift, ry);
          ctx.lineTo(rx + shift - rh * 0.65, ry + rh);
          ctx.stroke();
          ctx.restore();
        }
        break;
      }

      // Apertura circular con borde suave y anillo de luz
      case 'circle-reveal': {
        const m = easeOutCubic(p);
        pane2(prev, 0, 0, 1 + 0.05 * m);
        const maxR = Math.hypot(rw, rh) * 0.62;
        const r = Math.max(2, maxR * m);
        ctx.save();
        ctx.beginPath();
        ctx.arc(rx + rw / 2, ry + rh / 2, r, 0, Math.PI * 2);
        ctx.clip();
        pane2(cur, 0, 0, 1.1 - 0.1 * m);
        ctx.restore();
        if (p < 0.97) {
          ctx.save();
          ctx.strokeStyle = `rgba(255,255,255,${(0.85 * (1 - m)).toFixed(3)})`;
          ctx.shadowColor = 'rgba(255,255,255,0.8)';
          ctx.shadowBlur = 20;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(rx + rw / 2, ry + rh / 2, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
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

      // Corte con temblor de cámara: sacude cada vez más, corta en el golpe y se asienta
      case 'shake-cut': {
        const amp = Math.sin(Math.PI * p) * rw * 0.035;
        const sx = Math.sin(p * 97) * amp, sy = Math.cos(p * 83) * amp * 0.7;
        pane2(p < 0.5 ? prev : cur, sx, sy, 1.04 + 0.06 * Math.sin(Math.PI * p), 0, 0, Math.sin(p * 61) * 0.02 * Math.sin(Math.PI * p));
        if (p > 0.42 && p < 0.62) { ctx.save(); ctx.fillStyle = `rgba(255,255,255,${(0.55 * (1 - Math.abs(p - 0.52) / 0.1)).toFixed(3)})`; ctx.fillRect(rx, ry, rw, rh); ctx.restore(); }
        break;
      }
      // Zoom con desenfoque: entra al clip actual y sale del siguiente
      case 'zoom-blur': {
        if (p < 0.5) { const q = p / 0.5; withBlur(q * 14, () => pane2(prev, 0, 0, 1 + 0.45 * q * q)); }
        else { const q = (p - 0.5) / 0.5; withBlur((1 - q) * 14, () => pane2(cur, 0, 0, 1.45 - 0.45 * easeOutCubic(q))); }
        glow(Math.max(0, 0.35 - Math.abs(p - 0.5)) * 1.2);
        break;
      }
      // Pixelado: el clip se rompe en píxeles grandes y se rearma en el siguiente
      case 'pixelate': {
        const src = p < 0.5 ? prev : cur;
        const amt = p < 0.5 ? p / 0.5 : (1 - p) / 0.5;
        const cell = Math.max(1, Math.round(2 + amt * amt * 46));
        if (cell <= 2) { pane2(src, 0, 0, 1); break; }
        const pw = Math.max(2, Math.round(rw / cell)), ph = Math.max(2, Math.round(rh / cell));
        const off = drawVideoCover._pix || (drawVideoCover._pix = document.createElement('canvas'));
        if (off.width !== pw || off.height !== ph) { off.width = pw; off.height = ph; }
        const octx = off.getContext('2d');
        octx.clearRect(0, 0, pw, ph);
        drawSingleMediaCover(octx, src, 0, 0, pw, ph, fZoom, fPanX * (pw / rw), fPanY * (ph / rh), rot);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, rx, ry, rw, rh);
        ctx.restore();
        break;
      }
      // Puertas: el clip actual se parte al medio y se abre hacia los costados
      case 'door-open': {
        pane2(cur, 0, 0, 1.08 - 0.08 * e);
        const open = rw * 0.5 * e;
        [-1, 1].forEach(side => {
          ctx.save();
          ctx.beginPath();
          ctx.rect(side < 0 ? rx - open : rx + rw / 2 + open, ry, rw / 2, rh);
          ctx.clip();
          pane2(prev, side * open, 0, 1, 0, 0.35 * e);
          ctx.restore();
        });
        break;
      }
      // Franjas: el siguiente clip entra en bandas horizontales que llegan desde lados alternos
      case 'stripes': {
        drawSingleMediaCover(ctx, prev, rx, ry, rw, rh, fZoom, fPanX, fPanY, rot);
        const n = 7, bh = rh / n;
        for (let i = 0; i < n; i++) {
          const local = clamp((p - i * 0.05) / 0.65, 0, 1);
          const m = easeOutCubic(local);
          const dir = i % 2 ? 1 : -1;
          ctx.save();
          ctx.beginPath();
          ctx.rect(rx, ry + i * bh - 0.5, rw, bh + 1);
          ctx.clip();
          pane2(cur, dir * (1 - m) * rw, 0, 1);
          ctx.restore();
        }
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

  /* ---------- Dinamismo opcional (cada reel activa los que quiera) ---------- */
  function dynamicCamera(t, o) {
    const dyn = o.dyn || {};
    let scale = 1, dy = 0;
    if (dyn.punch && Array.isArray(o.cutTimes)) {
      // Empujón de cámara de ~0.3 s justo en el corte: entra rápido y se suelta
      for (const c of o.cutTimes) {
        const d = t - c;
        if (d >= 0 && d < 0.45) { scale *= 1 + 0.075 * Math.exp(-d / 0.11); break; }
      }
    }
    if (dyn.breathe) {
      // Zoom y deriva muy lentos (ciclo de 9 s): profundidad sin marear
      const ph = (t / 9) * Math.PI * 2;
      scale *= 1.03 + 0.03 * Math.sin(ph - Math.PI / 2);
      dy += Math.sin(ph * 0.5) * 7;
    }
    return { scale, dy };
  }

  const KW_STOP = new Set(['porque', 'cuando', 'donde', 'quién', 'quien', 'cómo', 'como', 'estos', 'estas', 'aquel', 'tienen', 'tenés', 'hacer', 'mucho', 'mucha', 'muchas', 'muchos', 'siempre', 'nunca', 'entre', 'sobre', 'desde', 'hasta', 'también', 'tambien', 'cuál', 'cual', 'están', 'estás', 'puede', 'pueden', 'nuestro', 'nuestra', 'vuestro', 'mismo', 'misma', 'antes', 'después', 'despues', 'otros', 'otras', 'todos', 'todas', 'cosas', 'parece', 'veces']);
  // Palabra clave del bloque: una cifra si hay, si no la palabra con más peso (larga y no genérica)
  function pickKeyword(text) {
    const words = String(text || '').split(/\s+/).map(w => w.replace(/^[¿¡"'(]+|[.,;:!?"')]+$/g, '')).filter(Boolean);
    const num = words.find(w => /\d/.test(w));
    if (num) return num;
    let best = '', score = 0;
    words.forEach((w, k) => {
      const low = w.toLowerCase();
      if (w.length < 5 || KW_STOP.has(low)) return;
      const sc = w.length + (k > words.length * 0.4 ? 1.5 : 0);
      if (sc > score) { score = sc; best = w; }
    });
    return best;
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

    // Dinamismo opcional por reel: golpe de zoom en cada corte y fondo que "respira"
    const dynCam = dynamicCamera(t, o);
    mediaState.userScale = (Number(mediaState.userScale) || 1) * dynCam.scale;
    mediaState.userOffsetY = (Number(mediaState.userOffsetY) || 0) + dynCam.dy;
    const video = mediaState;
    const hasVideo = isMediaReady(mediaState.current) || isMediaReady(mediaState.fallback) || Boolean(mediaState.overlayMedia && isMediaReady(mediaState.overlayMedia.src));
    const layout = preset.layout || 'vogue';
    const framing = layout === 'split-sheet' ? 'split-top'
      : layout === 'polaroid-luxe' ? 'polaroid'
      : layout === 'collage-grid' ? 'collage-3'
      : layout === 'arch-frame' ? 'arch'
      : layout === 'device-frame' ? 'phone-mock'
      : (o.framing || 'full');

    const clipT = Number.isFinite(mediaState.clipTime) ? mediaState.clipTime : t;
    const clipDur = Math.max(0.4, Number(mediaState.clipDuration) || dur);
    let motionId = mediaState.clipCameraMotion || o.cameraMotion;
    const wantsStill = motionId === 'still' || ((!motionId || motionId === 'auto') && preset?.defaults?.cameraMotion === 'still');
    if (wantsStill) motionId = 'still'; // plantillas simples: ni las fotos se mueven
    else if (mediaState.isImage && (!motionId || motionId === 'auto' || motionId === 'static')) {
      const imgMotions = ['zoom-in-slow', 'zoom-out-slow', 'pan-left', 'pan-right', 'pan-up'];
      motionId = imgMotions[(mediaState.clipIndex || 0) % imgMotions.length];
    }
    const cam = computeCameraMotion(clipT, clipDur, motionId, framing, preset, t, Number(o.musicBpm) || 0);
    if (Number(mediaState.clipZoomBias) > 0 && Number(mediaState.clipZoomBias) !== 1) {
      cam.zoom *= Number(mediaState.clipZoomBias);
    }
    if (Number.isFinite(Number(mediaState.clipPanBiasX))) cam.panX += Number(mediaState.clipPanBiasX);
    if (Number.isFinite(Number(mediaState.clipPanBiasY))) cam.panY += Number(mediaState.clipPanBiasY);
    const baseGrade = videoFilterString(mediaState.clipColorGrade || o.colorGrade);
    // Desenfoque de movimiento de la cámara (zoom borroso / barrido)
    const gradeFilter = cam.blur > 0.4 ? `${baseGrade === 'none' ? '' : baseGrade} blur(${cam.blur.toFixed(1)}px)`.trim() : baseGrade;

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
      const topY = 88;
      const bigW = Math.round((W - 44 - gap) * 0.58);
      const smallW = W - 44 - gap - bigW;
      const totalH = 420;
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
      const ah = 416;
      const ax = (W - aw) / 2;
      const ay = 88;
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
        const ph = 390;
        const py = 88;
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
        const ov = mediaState.overlayMedia;
        if (ov && isMediaReady(ov.src)) {
          if (ov.mode === 'split') {
            const splitRatio = clamp(Number(ov.splitRatio) || 0.5, 0.35, 0.72);
            const splitY = Math.round(H * splitRatio);
            const ovIsAvatar = ov.role === 'silent-avatar';
            const topSrc = ovIsAvatar ? video : ov.src;
            const bottomSrc = ovIsAvatar ? ov.src : video;
            // Mitad/zona superior: video de apoyo / escena principal
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, W, splitY);
            ctx.clip();
            if (ovIsAvatar) {
              drawVideoCover(ctx, topSrc, 0, 0, W, splitY, cam.zoom, cam.panX, cam.panY, cam.rot);
            } else {
              drawVideoCover(ctx, topSrc, 0, 0, W, splitY, 1, 0, 0, 0);
            }
            ctx.restore();
            // Mitad/zona inferior: Avatar / Clon encuadrado en el rostro (sin cortar la cabeza)
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, splitY, W, H - splitY);
            ctx.clip();
            if (ovIsAvatar) {
              drawFaceAnchoredCover(ctx, bottomSrc, 0, splitY, W, H - splitY, 1.0, 0, 0, 0);
            } else {
              drawFaceAnchoredCover(ctx, bottomSrc, 0, splitY, W, H - splitY, cam.zoom, cam.panX, cam.panY, cam.rot);
            }
            ctx.restore();
            // Sombra sutil y línea divisoria horizontal limpia para un corte editorial
            ctx.save();
            ctx.filter = 'none';
            const sepGrad = ctx.createLinearGradient(0, splitY - 22, 0, splitY + 22);
            sepGrad.addColorStop(0, 'rgba(0,0,0,0)');
            sepGrad.addColorStop(0.5, 'rgba(0,0,0,0.42)');
            sepGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = sepGrad;
            ctx.fillRect(0, splitY - 22, W, 44);
            ctx.fillStyle = 'rgba(255,255,255,0.48)';
            ctx.fillRect(0, splitY - 1.5, W, 3);
            ctx.restore();
          } else if (ov.mode === 'split-side') {
            // Pantalla dividida lado a lado vertical: apoyo a la izquierda, avatar a la derecha
            const halfW = Math.round(W * 0.5);
            const ovIsAvatar = ov.role === 'silent-avatar';
            const leftSrc = ovIsAvatar ? video : ov.src;
            const rightSrc = ovIsAvatar ? ov.src : video;
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, halfW, H);
            ctx.clip();
            if (ovIsAvatar) {
              drawVideoCover(ctx, leftSrc, 0, 0, halfW, H, cam.zoom, cam.panX, cam.panY, cam.rot);
            } else {
              drawVideoCover(ctx, leftSrc, 0, 0, halfW, H, 1, 0, 0, 0);
            }
            ctx.restore();
            ctx.save();
            ctx.beginPath();
            ctx.rect(halfW, 0, W - halfW, H);
            ctx.clip();
            if (ovIsAvatar) {
              drawFaceAnchoredCover(ctx, rightSrc, halfW, 0, W - halfW, H, 1.0, 0, 0, 0);
            } else {
              drawFaceAnchoredCover(ctx, rightSrc, halfW, 0, W - halfW, H, cam.zoom, cam.panX, cam.panY, cam.rot);
            }
            ctx.restore();
            ctx.save();
            ctx.filter = 'none';
            const sepGradV = ctx.createLinearGradient(halfW - 18, 0, halfW + 18, 0);
            sepGradV.addColorStop(0, 'rgba(0,0,0,0)');
            sepGradV.addColorStop(0.5, 'rgba(0,0,0,0.36)');
            sepGradV.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = sepGradV;
            ctx.fillRect(halfW - 18, 0, 36, H);
            ctx.fillStyle = 'rgba(255,255,255,0.42)';
            ctx.fillRect(halfW - 1, 0, 2, H);
            ctx.restore();
          } else if (ov.mode === 'pip-editorial') {
            // Apoyo a pantalla completa + recuadro editorial rectangular sobrio con avatar en esquina segura
            const ovIsAvatar = ov.role === 'silent-avatar';
            const mainSrc = ovIsAvatar ? video : ov.src;
            const pipSrc = ovIsAvatar ? ov.src : video;
            drawVideoCover(ctx, mainSrc, 0, 0, W, H, ovIsAvatar ? cam.zoom : 1, ovIsAvatar ? cam.panX : 0, ovIsAvatar ? cam.panY : 0, ovIsAvatar ? cam.rot : 0);
            const pipW = Math.round(W * 0.27);
            const pipH = Math.round(pipW * (4 / 3));
            const marginRight = Math.round(W * 0.045);
            const marginBottom = Math.round(H * 0.14);
            const pipX = W - pipW - marginRight;
            const pipY = H - pipH - marginBottom;
            const pipR = 14;
            ctx.save();
            ctx.filter = 'none';
            ctx.shadowColor = 'rgba(0,0,0,0.38)';
            ctx.shadowBlur = 16;
            ctx.shadowOffsetY = 6;
            ctx.fillStyle = '#0d0d10';
            ctx.beginPath();
            ctx.roundRect(pipX, pipY, pipW, pipH, pipR);
            ctx.fill();
            ctx.restore();
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(pipX, pipY, pipW, pipH, pipR);
            ctx.clip();
            drawFaceAnchoredCover(ctx, pipSrc, pipX, pipY, pipW, pipH, 1.0, 0, 0, 0);
            ctx.restore();
            ctx.save();
            ctx.filter = 'none';
            ctx.strokeStyle = 'rgba(255,255,255,0.32)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(pipX, pipY, pipW, pipH, pipR);
            ctx.stroke();
            ctx.restore();
          } else if (ov.mode === 'pip') {
            // Apoyo a pantalla completa + Avatar / Clon en recuadro redondeado (28% ancho, 9:16) abajo a la derecha
            drawVideoCover(ctx, ov.src, 0, 0, W, H, 1, 0, 0, 0);
            const pipW = Math.round(W * 0.28);
            const pipH = Math.round(pipW * (16 / 9));
            const margin = Math.round(W * 0.045);
            const pipX = W - pipW - margin;
            const pipY = H - pipH - margin;
            const pipR = Math.round(pipW * 0.12);
            ctx.save();
            ctx.filter = 'none';
            ctx.shadowColor = 'rgba(0,0,0,0.45)';
            ctx.shadowBlur = 18;
            ctx.shadowOffsetY = 6;
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.roundRect(pipX, pipY, pipW, pipH, pipR);
            ctx.fill();
            ctx.restore();
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(pipX, pipY, pipW, pipH, pipR);
            ctx.clip();
            drawVideoCover(ctx, video, pipX, pipY, pipW, pipH, cam.zoom, cam.panX, cam.panY, cam.rot);
            ctx.restore();
            ctx.save();
            ctx.filter = 'none';
            ctx.strokeStyle = 'rgba(255,255,255,0.38)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(pipX, pipY, pipW, pipH, pipR);
            ctx.stroke();
            ctx.restore();
          } else if (ov.mode === 'pip-circle') {
            // B-roll a pantalla completa + avatar en silencio en un círculo flotante con transición de entrada
            drawVideoCover(ctx, video, 0, 0, W, H, cam.zoom, cam.panX, cam.panY, cam.rot);
            const posTop = ov.position === 'top';
            const baseDiam = Math.round(W * 0.28);
            const marginX = Math.round(W * 0.045);
            // Abajo más despejado para no chocar con los subtítulos centrados
            const marginY = Math.round(posTop ? H * 0.095 : H * 0.055);
            const cx = W - marginX - baseDiam / 2;
            const cy = posTop ? (marginY + baseDiam / 2) : (H - marginY - baseDiam / 2);
            const ct = Math.max(0, Number(mediaState.clipTime) || 0);
            const enterDur = 0.48;
            const p = Math.min(1, ct / enterDur);
            // easeOutBack suave para un pop natural al pasar del avatar hablando a la asistente
            const c1 = 1.70158;
            const c3 = c1 + 1;
            const easePop = p >= 1 ? 1 : (1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2));
            const alpha = Math.min(1, p * 1.4);
            const diam = Math.max(24, baseDiam * (0.28 + 0.72 * easePop));
            const r = diam / 2;
            ctx.save();
            ctx.filter = 'none';
            ctx.globalAlpha = alpha;
            // Halo de transición que se expande al aparecer
            if (p < 1) {
              const pulseR = r * (1.05 + p * 0.38);
              ctx.save();
              ctx.globalAlpha = (1 - p) * 0.65;
              ctx.strokeStyle = 'rgba(245,185,66,0.9)';
              ctx.lineWidth = Math.max(2, 6 * (1 - p));
              ctx.beginPath();
              ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }
            // Sombra exterior y fondo del círculo
            ctx.save();
            ctx.shadowColor = 'rgba(0,0,0,0.52)';
            ctx.shadowBlur = 22;
            ctx.shadowOffsetY = 8;
            ctx.fillStyle = '#070a12';
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            // Video del avatar en silencio recortado en círculo con encuadre en la cara (en píxeles)
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.clip();
            const { w: ovW, h: ovH } = mediaDimensions(ov.src);
            const ovZoom = 1.04;
            const ovScale = Math.max(diam / ovW, diam / ovH) * ovZoom;
            const ovDw = ovW * ovScale;
            const ovDh = ovH * ovScale;
            // En retratos verticales 9:16 la cara está ~32% desde arriba; en horizontal/cuadrado ~42%.
            const faceAnchorY = ovH > ovW ? 0.32 : 0.42;
            const desiredTop = cy - ovDh * faceAnchorY;
            const minTop = (cy + r) - ovDh;
            const maxTop = cy - r;
            const ovDy = clamp(desiredTop, minTop, maxTop);
            const ovDx = cx - ovDw / 2;
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(ov.src, ovDx, ovDy, ovDw, ovDh);
            ctx.restore();
            // Anillo exterior limpio dorado/blanco
            ctx.strokeStyle = 'rgba(245,185,66,0.92)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.65)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(cx, cy, r + 3.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          } else if (ov.mode === 'broll') {
            // Apoyo a pantalla completa (el video base sigue reproduciendo su audio)
            drawVideoCover(ctx, ov.src, 0, 0, W, H, 1, 0, 0, 0);
          } else {
            drawVideoCover(ctx, video, 0, 0, W, H, cam.zoom, cam.panX, cam.panY, cam.rot);
          }
        } else {
          drawVideoCover(ctx, video, 0, 0, W, H, cam.zoom, cam.panX, cam.panY, cam.rot);
        }
        ctx.restore();
      }
    } else if (layout === 'polaroid-luxe' || layout === 'scrapbook') {
      const pw = W - 96, ph = 360, py = 88;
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
  /* Cajas dinámicas: abrazan el texto que se está leyendo y viajan con él de un lugar a otro.
   * Minimalistas a propósito: una sola idea visual por plantilla, movimiento sutil. */
  const DYNAMIC_BOX_LAYOUTS = ['float-glass', 'ink-card', 'hairline', 'accent-bar', 'soft-spot'];
  function drawDynamicBox(ctx, t, preset, colors, box) {
    const layout = preset.layout;
    const accent = colors.accent;
    if (!(box.width > 0) || !(box.height > 0)) return;
    const intro = easeOutCubic(clamp((t - (box.hookStart || 0)) / 0.55, 0, 1));
    const segIn = easeOutCubic(clamp((t - (box.segStart || 0)) / 0.6, 0, 1));
    const drift = Math.sin(t * 0.85) * 2;
    const padX = preset.boxPadX ?? 24;
    const padY = preset.boxPadY ?? 18;
    const x = box.x - padX;
    const y = box.top - padY + drift;
    const w = box.width + padX * 2;
    const h = box.height + padY * 2;
    ctx.save();
    ctx.globalAlpha = intro;

    if (layout === 'float-glass') {
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 10;
      ctx.fillStyle = preset.boxFill || 'rgba(14,16,22,0.46)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 22);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      const rim = ctx.createLinearGradient(x, y, x + w, y + h);
      rim.addColorStop(0, 'rgba(255,255,255,0.42)');
      rim.addColorStop(0.5, 'rgba(255,255,255,0.08)');
      rim.addColorStop(1, rgba(accent, 0.38));
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Reflejo que recorre la caja al cambiar de etapa
      const sweep = x - 60 + (w + 120) * segIn;
      const sh = ctx.createLinearGradient(sweep - 50, y, sweep + 50, y);
      sh.addColorStop(0, 'rgba(255,255,255,0)');
      sh.addColorStop(0.5, `rgba(255,255,255,${0.10 * (1 - segIn)})`);
      sh.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sh;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 22);
      ctx.fill();
    } else if (layout === 'ink-card') {
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = preset.boxFill || '#f6f1e9';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, preset.boxRadius ?? 16);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = accent;
      const tabW = 34 * segIn;
      ctx.beginPath();
      ctx.roundRect(preset.align === 'center' ? x + w / 2 - tabW / 2 : x + padX, y + 10, tabW, 3, 1.5);
      ctx.fill();
    } else if (layout === 'hairline') {
      const len = Math.min(26, w * 0.18) * segIn + 4;
      ctx.strokeStyle = rgba(accent, 0.9);
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y + len); ctx.lineTo(x, y); ctx.lineTo(x + len, y);
      ctx.moveTo(x + w - len, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + len);
      ctx.moveTo(x + w, y + h - len); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - len, y + h);
      ctx.moveTo(x + len, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - len);
      ctx.stroke();
      ctx.fillStyle = rgba(accent, 0.9);
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h + 12, 1.8 + segIn * 0.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (layout === 'accent-bar') {
      const bx = box.x - 18;
      ctx.fillStyle = rgba(accent, 0.22);
      ctx.fillRect(bx, y + 4, 3, h - padY * 2 + 4);
      ctx.fillStyle = accent;
      ctx.fillRect(bx, y + 4, 3, (h - padY * 2 + 4) * segIn);
      setFont(ctx, 10, 700, 'plus-jakarta');
      ctx.textAlign = 'left';
      ctx.fillStyle = rgba(accent, 0.95 * segIn);
      ctx.fillText(String((box.segIdx || 0) + 1).padStart(2, '0'), bx, y - 6);
    } else if (layout === 'soft-spot') {
      const cx = x + w / 2;
      const cy = y + h / 2;
      const rg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.75);
      rg.addColorStop(0, preset.boxFill || 'rgba(8,8,12,0.55)');
      rg.addColorStop(1, 'rgba(8,8,12,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(cx - w, cy - h * 1.6, w * 2, h * 3.2);
      const lw = Math.min(90, w * 0.3) * segIn;
      ctx.fillStyle = accent;
      ctx.fillRect(cx - lw / 2, y + h - 6, lw, 1.6);
    }
    ctx.restore();
  }

  function drawLayoutArchitecture(ctx, t, preset, colors, o, row, index, layoutBox, mediaBounds) {
    const layout = preset.layout || 'vogue';
    // Pack de plantillas «pausa»: layouts propios en reel-layouts-extra.js
    if (window.ReelLayoutsExtra?.has(layout)) {
      return window.ReelLayoutsExtra.draw(ctx, t, preset, colors, o, row, index, layoutBox,
        { W, H, setFont, rgba, clamp, easeOutCubic, wrapLines }) || { badgeHandled: false };
    }
    const accent = colors.accent;
    const numStr = String(index + 1).padStart(2, '0');
    const badge = (row.badge || preset.tag || '').trim();
    const ctaText = (row.cta || '').trim();
    const handleText = (o.handle || '').trim();
    const enter = easeOutCubic(clamp(t / 0.46, 0, 1));
    const slideY = (1 - enter) * 16;
    const isLowerZone = (layoutBox.top + layoutBox.height) > H * 0.52;
    const rightSafeW = isLowerZone ? W - 86 : W - 56;

    if (DYNAMIC_BOX_LAYOUTS.includes(layout)) {
      drawDynamicBox(ctx, t, preset, colors, layoutBox);
      // Minimal: sin etiqueta superior (chocaba con la caja al moverse)
      return { badgeHandled: true };
    }

    if (layout === 'vogue') {
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.strokeStyle = rgba(accent, 0.48);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(42, 108);
      ctx.lineTo(42 + (W - 84) * enter, 108);
      ctx.stroke();

      if (badge) {
        setFont(ctx, 10, 600, 'plus-jakarta');
        ctx.fillStyle = rgba(colors.fg, 0.85);
        ctx.textAlign = 'left';
        ctx.fillText(badge.toUpperCase(), 42, 98);
      }
      ctx.fillStyle = accent;
      ctx.textAlign = 'right';
      setFont(ctx, 10, 600, 'plus-jakarta');
      ctx.fillText(handleText ? handleText : `N° ${numStr}`, W - 42, 98);

      // Ornamento entre gancho y revelación
      const divY = layoutBox.sepY + slideY * 0.4;
      if (preset.align === 'center') {
        const arm = 46 * enter;
        ctx.strokeStyle = rgba(accent, 0.65);
        ctx.beginPath();
        ctx.moveTo(W / 2 - 12 - arm, divY); ctx.lineTo(W / 2 - 12, divY);
        ctx.moveTo(W / 2 + 12, divY); ctx.lineTo(W / 2 + 12 + arm, divY);
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.font = '10px serif';
        ctx.fillText('◆', W / 2, divY + 3.5);
      } else {
        ctx.fillStyle = accent;
        ctx.fillRect(44, divY - 1, 74 * enter, 2);
        ctx.fillStyle = rgba(accent, 0.35);
        ctx.fillRect(44 + 78 * enter, divY - 0.5, 110 * enter, 1);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'bento') {
      const isLight = colors.isLightSurface;
      const topPad = badge ? 54 : 28;
      const bx = 28;
      const by = layoutBox.top - topPad + slideY;
      const bw = rightSafeW;
      const bh = layoutBox.height + topPad + 28;
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.shadowColor = 'rgba(0,0,0,0.42)';
      ctx.shadowBlur = 34;
      ctx.shadowOffsetY = 12;
      const cardG = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      if (isLight) {
        cardG.addColorStop(0, 'rgba(255, 250, 253, 0.94)');
        cardG.addColorStop(1, 'rgba(245, 238, 252, 0.90)');
      } else {
        cardG.addColorStop(0, 'rgba(22, 31, 46, 0.80)');
        cardG.addColorStop(1, 'rgba(12, 17, 28, 0.88)');
      }
      ctx.fillStyle = cardG;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 24);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      const rim = ctx.createLinearGradient(bx, by, bx, by + bh);
      rim.addColorStop(0, isLight ? rgba(accent, 0.45) : 'rgba(255,255,255,0.36)');
      rim.addColorStop(1, isLight ? rgba(accent, 0.12) : 'rgba(255,255,255,0.06)');
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (badge) {
        const pillLabel = badge.toUpperCase();
        setFont(ctx, 10, 700, 'plus-jakarta');
        const pw = Math.min(bw - 44, ctx.measureText(pillLabel).width + 26);
        const px = preset.align === 'center' ? bx + (bw - pw) / 2 : bx + 20;
        ctx.fillStyle = rgba(accent, isLight ? 0.16 : 0.22);
        ctx.beginPath();
        ctx.roundRect(px, by + 16, pw, 22, 11);
        ctx.fill();
        ctx.fillStyle = isLight ? accent : '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`● ${pillLabel}`, px + pw / 2, by + 27.5);
      }

      const revBoxY = layoutBox.revealY - 10 + slideY;
      const revBoxH = layoutBox.revealH + 20;
      ctx.fillStyle = isLight ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.roundRect(bx + 16, revBoxY, bw - 32, revBoxH, 16);
      ctx.fill();
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'split-sheet') {
      const sheetY = mediaBounds ? mediaBounds.y + mediaBounds.h - 14 : Math.round(H * 0.46);
      const sheetH = Math.max(200, H - 156 - sheetY);
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.shadowColor = 'rgba(0,0,0,0.46)';
      ctx.shadowBlur = 28;
      const sg = ctx.createLinearGradient(0, sheetY, 0, sheetY + sheetH);
      sg.addColorStop(0, colors.isLightSurface ? '#faf7f2' : '#111622');
      sg.addColorStop(1, colors.isLightSurface ? '#f0eae1' : '#0b0e16');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.roundRect(22, sheetY + slideY, W - 44, sheetH, 24);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba(accent, 0.35);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (badge) {
        const seamText = badge.toUpperCase();
        setFont(ctx, 10, 800, 'plus-jakarta');
        const sw = ctx.measureText(seamText).width + 28;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(42, sheetY + slideY - 13, sw, 26, 13);
        ctx.fill();
        ctx.fillStyle = '#0e1116';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(seamText, 42 + sw / 2, sheetY + slideY);
      } else {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(42, sheetY + slideY - 2, 56 * enter, 4, 2);
        ctx.fill();
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'cinema') {
      const barH = 122;
      if (o.framing !== 'cinema-wide') {
        ctx.fillStyle = preset.barColor || '#050608';
        ctx.fillRect(0, 0, W, barH);
        ctx.fillRect(0, H - barH, W, barH);
      }
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, barH); ctx.lineTo(W, barH);
      ctx.moveTo(0, H - barH); ctx.lineTo(W, H - barH);
      ctx.stroke();

      setFont(ctx, 10, 600, 'plus-jakarta');
      if (badge) {
        ctx.fillStyle = rgba(accent, 0.88);
        ctx.textAlign = 'left';
        ctx.fillText(badge.toUpperCase(), 28, 104);
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillText(handleText ? handleText : `ESCENA ${numStr}`, W - 28, 104);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'brutalist') {
      ctx.save();
      ctx.globalAlpha = enter;
      const barW = badge ? W - 64 : 62;
      ctx.strokeStyle = rgba(colors.fg, 0.28);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(32, 88, barW, 32);
      ctx.fillStyle = accent;
      ctx.fillRect(32, 88, 56, 32);
      setFont(ctx, 11.5, 800, 'space-grotesk');
      ctx.fillStyle = '#111215';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`#${numStr}`, 60, 104);

      if (badge) {
        ctx.fillStyle = colors.fg;
        ctx.textAlign = 'left';
        setFont(ctx, 10, 700, 'space-grotesk');
        ctx.fillText(badge.toUpperCase(), 100, 104);
      }

      ctx.fillStyle = accent;
      ctx.fillRect(42, layoutBox.revealY + 2, 4, Math.max(24, (layoutBox.revealH - 4) * enter));
      ctx.restore();
      return { badgeHandled: true, revealIndent: 16 };
    }

    if (layout === 'social-verified') {
      const ch = clamp(layoutBox.height + 142, 260, H - 240);
      const cy = clamp(layoutBox.top - 78, 88, H - ch - 160) + slideY;
      const cw = rightSafeW;
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.shadowColor = 'rgba(0,0,0,0.44)';
      ctx.shadowBlur = 34;
      ctx.shadowOffsetY = 14;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(26, cy, cw, ch, 22);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      const avX = 62, avY = cy + 40;
      const ringG = ctx.createLinearGradient(avX - 18, avY - 18, avX + 18, avY + 18);
      ringG.addColorStop(0, accent);
      ringG.addColorStop(1, '#a855f7');
      ctx.fillStyle = ringG;
      ctx.beginPath(); ctx.arc(avX, avY, 19, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#14171f';
      ctx.beginPath(); ctx.arc(avX, avY, 16, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      setFont(ctx, 13, 800, 'plus-jakarta');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const cleanHandle = (handleText || '@tu_marca').replace(/^@/, '');
      ctx.fillText((cleanHandle[0] || 'M').toUpperCase(), avX, avY + 1);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const nameSize = clamp((Number(o.watermarkSize) || 14) * 0.95, 12, 18);
      setFont(ctx, nameSize, 800, 'plus-jakarta');
      ctx.fillStyle = '#111827';
      const dispName = badge || cleanHandle;
      ctx.fillText(dispName, 90, cy + 37);
      const nw = ctx.measureText(dispName).width;

      const vx = Math.min(26 + cw - 24, 90 + nw + 12), vy = cy + 32;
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
      ctx.fillText(`@${cleanHandle}`, 90, cy + 53);

      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(44, cy + 68); ctx.lineTo(26 + cw - 18, cy + 68);
      if (ctaText) {
        ctx.moveTo(44, cy + ch - 40); ctx.lineTo(26 + cw - 18, cy + ch - 40);
      }
      ctx.stroke();

      if (ctaText) {
        setFont(ctx, 11, 700, 'plus-jakarta');
        ctx.fillStyle = accent;
        ctx.fillText(clarityFit(ctaText, 46), 44, cy + ch - 17);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'monument-quote') {
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.fillStyle = rgba(accent, 0.38);
      setFont(ctx, 88, 700, 'playfair', true);
      ctx.textAlign = 'center';
      ctx.fillText('“', W / 2, layoutBox.top - 4 + slideY);

      const divY = layoutBox.sepY;
      ctx.fillStyle = rgba(accent, 0.85);
      setFont(ctx, 12, 600, 'plus-jakarta');
      ctx.fillText('—  ✦  —', W / 2, divY + 4);
      ctx.restore();
      return { badgeHandled: false };
    }

    if (layout === 'magazine-cover') {
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.strokeStyle = rgba(colors.fg, 0.26);
      ctx.lineWidth = 1.2;
      ctx.strokeRect(24, 86, W - 48, H - 248);

      const masthead = badge || (handleText ? handleText.replace(/^@/, '') : '');
      if (masthead) {
        setFont(ctx, 26, 900, 'bodoni');
        ctx.fillStyle = rgba(colors.fg, 0.94);
        ctx.textAlign = 'center';
        ctx.fillText(masthead.toUpperCase(), W / 2, 124);
      }

      ctx.fillStyle = accent;
      ctx.fillRect(W / 2 - 42 * enter, masthead ? 134 : 106, 84 * enter, 2.5);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'swiss-index') {
      ctx.save();
      ctx.globalAlpha = enter;
      setFont(ctx, 48, 400, 'instrument-serif', true);
      ctx.fillStyle = accent;
      ctx.textAlign = 'left';
      ctx.fillText(`${numStr}.`, 42, layoutBox.top - 18 + slideY);

      ctx.strokeStyle = rgba(colors.fg, 0.24);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(110, layoutBox.top - 32 + slideY);
      ctx.lineTo(110 + (W - 152) * enter, layoutBox.top - 32 + slideY);
      ctx.stroke();

      if (badge) {
        setFont(ctx, 10, 600, 'space-grotesk');
        ctx.fillStyle = rgba(colors.fg, 0.76);
        ctx.textAlign = 'right';
        ctx.fillText(badge.toUpperCase(), W - 42, layoutBox.top - 39 + slideY);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'cyber-hud') {
      ctx.save();
      ctx.globalAlpha = enter;
      const padL = 24, padR = 24, topY = 86, botY = H - 160, cut = 16;
      ctx.strokeStyle = rgba(accent, 0.72);
      ctx.lineWidth = 1.6;
      if (preset.mode === 'neon') {
        ctx.shadowColor = accent;
        ctx.shadowBlur = 12;
      }
      ctx.beginPath();
      ctx.moveTo(padL + cut, topY);
      ctx.lineTo(W - padR - cut, topY);
      ctx.lineTo(W - padR, topY + cut);
      ctx.lineTo(W - padR, botY - cut);
      ctx.lineTo(W - padR - cut, botY);
      ctx.lineTo(padL + cut, botY);
      ctx.lineTo(padL, botY - cut);
      ctx.lineTo(padL, topY + cut);
      ctx.closePath();
      ctx.stroke();
      ctx.shadowBlur = 0;

      const secs = Math.floor(t);
      const ms = Math.floor((t % 1) * 100);
      setFont(ctx, 10, 700, 'jetbrains-mono');
      if (badge) {
        ctx.fillStyle = accent;
        ctx.textAlign = 'left';
        ctx.fillText(badge.toUpperCase(), 42, topY + 22);
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = rgba(colors.fg, 0.72);
      ctx.fillText(`00:${String(secs).padStart(2, '0')}:${String(ms).padStart(2, '0')}`, W - 42, topY + 22);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'journal') {
      ctx.save();
      ctx.globalAlpha = enter;
      const topPad = badge ? 50 : 28;
      const jw = rightSafeW - 12;
      ctx.fillStyle = 'rgba(255,253,248,0.96)';
      ctx.shadowColor = 'rgba(30,25,20,0.16)';
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.roundRect(34, layoutBox.top - topPad + slideY, jw, layoutBox.height + topPad + 28, 16);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#e5dfd3';
      ctx.stroke();

      if (badge) {
        setFont(ctx, 21, 700, 'caveat');
        ctx.fillStyle = accent;
        ctx.textAlign = 'left';
        ctx.fillText(badge, 54, layoutBox.top - 18 + slideY);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'polaroid-luxe') {
      const cx = 32, cy = layoutBox.top - 26 + slideY, cw = rightSafeW - 8, ch = layoutBox.height + 52;
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.shadowColor = 'rgba(0,0,0,0.34)';
      ctx.shadowBlur = 24;
      ctx.fillStyle = 'rgba(252, 250, 245, 0.96)';
      ctx.beginPath();
      ctx.roundRect(cx, cy, cw, ch, 14);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (badge) {
        setFont(ctx, 20, 700, 'caveat');
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.fillText(badge, cx + cw / 2, cy + 22);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'sticker-pop') {
      const sx = 28, sy = layoutBox.top - 34 + slideY, sw = rightSafeW, sh = layoutBox.height + 68;
      ctx.save();
      ctx.globalAlpha = enter;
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
      grad.addColorStop(0.28, 'rgba(0,0,0,0.56)');
      grad.addColorStop(1, 'rgba(0,0,0,0.86)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, Math.max(0, layoutBox.top - 90), W, H);
      return { badgeHandled: false };
    }

    if (layout === 'collage-grid') {
      ctx.save();
      ctx.globalAlpha = enter;
      if (badge) {
        setFont(ctx, 10.5, 700, 'space-grotesk');
        ctx.fillStyle = accent;
        ctx.textAlign = 'left';
        ctx.fillText(badge.toUpperCase(), 24, 76);
      }

      const cardY = mediaBounds ? mediaBounds.y + mediaBounds.h + 14 : layoutBox.top - 26;
      const cardH = Math.max(150, H - 156 - cardY);
      ctx.fillStyle = rgba(colors.tint[1] || '#1b2b3d', 0.86);
      ctx.beginPath();
      ctx.roundRect(22, cardY + slideY, W - 44, cardH, 16);
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.42);
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.fillRect(36, layoutBox.top + 2 + slideY, 4, Math.max(28, (layoutBox.height - 6) * enter));
      ctx.restore();
      return { badgeHandled: true, revealIndent: 12 };
    }

    if (layout === 'summer-wave') {
      ctx.save();
      ctx.globalAlpha = enter;
      if (badge) {
        const tag = badge.toUpperCase();
        setFont(ctx, 11, 800, 'outfit');
        const tw = ctx.measureText(tag).width + 30;
        ctx.save();
        ctx.translate(W / 2, Math.max(96, layoutBox.top - 46));
        ctx.rotate(-0.025 + Math.sin(t * 1.4) * 0.01);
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
        ctx.fillText(`✦ ${tag}`, 0, 1);
        ctx.restore();
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'player-minimal') {
      ctx.save();
      ctx.globalAlpha = enter;
      if (badge) {
        setFont(ctx, 10, 600, 'plus-jakarta');
        ctx.fillStyle = 'rgba(28, 30, 36, 0.65)';
        ctx.textAlign = 'center';
        ctx.fillText(badge.toUpperCase(), W / 2, 62);
      }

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

      const knobX = 58 + (W - 116) * pct;
      ctx.beginPath();
      ctx.arc(knobX, barY + 2, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'film-strip') {
      ctx.save();
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(0, 0, 34, H);
      ctx.fillRect(W - 34, 0, 34, H);

      const offset = (t * 48) % 36;
      ctx.fillStyle = '#ebe2d0';
      for (let y = -36 + offset; y < H + 36; y += 36) {
        ctx.beginPath();
        ctx.roundRect(8, y, 18, 13, 3);
        ctx.roundRect(W - 26, y, 18, 13, 3);
        ctx.fill();
      }

      ctx.globalAlpha = enter;
      setFont(ctx, 10.5, 700, 'jetbrains-mono');
      ctx.fillStyle = accent;
      if (badge) {
        ctx.textAlign = 'left';
        ctx.fillText(badge.toUpperCase(), 50, 96);
      }
      ctx.textAlign = 'right';
      ctx.fillText(`#${numStr} · ${String(Math.floor(t)).padStart(2, '0')}s`, W - 50, 96);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'scrapbook') {
      ctx.save();
      ctx.globalAlpha = enter;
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
      drawTape(92, 96, -0.45);
      drawTape(W - 92, 106, 0.42);

      if (badge) {
        setFont(ctx, 22, 700, 'caveat');
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.fillText(badge, W / 2, layoutBox.top - 16 + slideY);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'device-frame') {
      ctx.save();
      ctx.globalAlpha = enter;
      if (badge) {
        const pill = badge.toUpperCase();
        setFont(ctx, 10, 700, 'plus-jakarta');
        const pw = ctx.measureText(pill).width + 24;
        ctx.fillStyle = rgba(accent, 0.18);
        ctx.beginPath();
        ctx.roundRect(W / 2 - pw / 2, 22, pw, 22, 11);
        ctx.fill();
        ctx.strokeStyle = rgba(accent, 0.55);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pill, W / 2, 33);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'aurora-mesh') {
      ctx.save();
      ctx.globalAlpha = enter;
      const p = 28, L = 24, topY = 86, botY = H - 160;
      ctx.strokeStyle = rgba(colors.fg, 0.55);
      ctx.lineWidth = 1.6;
      const corners = [
        [p, topY, 1, 1], [W - p, topY, -1, 1],
        [p, botY, 1, -1], [W - p, botY, -1, -1]
      ];
      corners.forEach(([cx, cy, sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy + sy * L);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + sx * L, cy);
        ctx.stroke();
      });

      if (badge) {
        setFont(ctx, 10, 700, 'space-grotesk');
        ctx.fillStyle = rgba(colors.fg, 0.82);
        ctx.textAlign = 'left';
        ctx.fillText(`✦  ${badge.toUpperCase()}`, 44, topY + 22);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'marquee-tape') {
      ctx.save();
      ctx.globalAlpha = enter;
      const labelA = (badge || handleText || '').toUpperCase();
      const labelB = (ctaText || handleText || badge || '').toUpperCase();
      const drawBand = (by, dir, textChunk) => {
        ctx.save();
        ctx.fillStyle = accent;
        ctx.fillRect(0, by, W, 26);
        if (textChunk) {
          ctx.beginPath();
          ctx.rect(0, by, W, 26);
          ctx.clip();
          const ticker = `  ✦  ${textChunk}  `;
          setFont(ctx, 11, 900, 'space-grotesk');
          ctx.fillStyle = '#0e1014';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          const tw = Math.max(160, ctx.measureText(ticker).width);
          const shift = ((t * 58 * dir) % tw + tw) % tw;
          for (let x = -tw + shift; x < W + tw; x += tw) {
            ctx.fillText(ticker, x, by + 13.5);
          }
        }
        ctx.restore();
      };
      drawBand(84, -1, labelA);
      drawBand(H - 186, 1, labelB);
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'arch-frame') {
      ctx.save();
      ctx.globalAlpha = enter;
      if (badge) {
        setFont(ctx, 10.5, 600, 'outfit');
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.fillText(`✦  ${badge.toUpperCase()}  ✦`, W / 2, 74);
      }

      ctx.strokeStyle = rgba(accent, 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 48 * enter, layoutBox.sepY);
      ctx.lineTo(W / 2 + 48 * enter, layoutBox.sepY);
      ctx.stroke();
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'story-card') {
      const hasFooter = Boolean(ctaText);
      const ch = clamp(layoutBox.height + (hasFooter ? 122 : 90), 220, H - 248);
      const cy = clamp(layoutBox.top - 70, 88, H - ch - 160) + slideY;
      const cw = rightSafeW - 12;
      const cx = 34;
      ctx.save();
      ctx.globalAlpha = enter;
      ctx.shadowColor = 'rgba(0,0,0,0.42)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(cx, cy, cw, ch, 22);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      const hg = ctx.createLinearGradient(cx, cy, cx + cw, cy + 48);
      hg.addColorStop(0, accent);
      hg.addColorStop(1, '#ff9a44');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cw, badge ? 44 : 10, [22, 22, 0, 0]);
      ctx.fill();

      if (badge) {
        setFont(ctx, 11, 800, 'outfit');
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badge.toUpperCase(), cx + cw / 2, cy + 22);
      }

      if (hasFooter) {
        ctx.fillStyle = '#f3f4f6';
        ctx.beginPath();
        ctx.roundRect(cx + 20, cy + ch - 38, cw - 40, 26, 13);
        ctx.fill();
        setFont(ctx, 10, 700, 'plus-jakarta');
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(clarityFit(ctaText, 44), cx + cw / 2, cy + ch - 24.5);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    if (layout === 'diagonal-split') {
      ctx.save();
      ctx.globalAlpha = enter;
      if (badge) {
        const tag = badge.toUpperCase();
        setFont(ctx, 11, 800, 'space-grotesk');
        const tw = ctx.measureText(tag).width + 26;
        const by = mediaBounds ? mediaBounds.h - 24 : H * 0.44;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(34, by + slideY, tw, 26, 6);
        ctx.fill();
        ctx.fillStyle = '#0e1116';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, 34 + tw / 2, by + slideY + 13.5);
      }
      ctx.restore();
      return { badgeHandled: true };
    }

    /* === ARQUITECTURA LIMPIA DE TIPOGRAFÍA PURA (SERIF + FIRMA) === */
    if (layout === 'beauty-script') {
      const footerLabel = ctaText || badge;
      if (!footerLabel && !handleText) return { badgeHandled: true };
      ctx.save();
      ctx.globalAlpha = enter;
      const by = H - 234 + slideY;
      if (footerLabel) {
        const boxW = 304, boxH = 68;
        const bx = (W - boxW) / 2;
        const r = 14;
        const gapHalf = 100;

        ctx.strokeStyle = rgba(accent, 0.85);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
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

        setFont(ctx, 25, 400, 'dancing-script');
        ctx.fillStyle = accent;
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 8;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(clarityFit(footerLabel, 28), W / 2, by + 2);
      }
      if (handleText) {
        setFont(ctx, 16, 400, 'cormorant');
        ctx.fillStyle = rgba(colors.fg, 0.92);
        ctx.textAlign = 'center';
        ctx.fillText(handleText, W / 2, by + (footerLabel ? 42 : 24));
      }
      ctx.restore();
      return { badgeHandled: true, watermarkHandled: Boolean(handleText) };
    }

    if (layout === 'script-serif-clean') {
      const footerTop = (ctaText || badge).toUpperCase();
      if (!footerTop && !handleText) return { badgeHandled: true };
      ctx.save();
      ctx.globalAlpha = enter;
      const fy = H - 204 + slideY;
      if (footerTop) {
        setFont(ctx, 16, 600, 'cormorant');
        ctx.fillStyle = rgba(colors.fg, 0.94);
        ctx.shadowColor = 'rgba(0,0,0,0.5)';
        ctx.shadowBlur = 8;
        ctx.textAlign = 'center';
        ctx.fillText(clarityFit(footerTop, 34), W / 2, fy);
      }
      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba(colors.fg, 0.72);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 120 * enter, fy + 10);
      ctx.lineTo(W / 2 + 120 * enter, fy + 10);
      ctx.stroke();

      if (handleText) {
        setFont(ctx, 15, 400, 'cormorant');
        ctx.fillStyle = rgba(colors.fg, 0.88);
        ctx.textAlign = 'center';
        ctx.fillText(handleText, W / 2, fy + 30);
      }
      ctx.restore();
      return { badgeHandled: true, watermarkHandled: Boolean(handleText) };
    }

    if (layout === 'signature-minimal' || layout === 'kinetic-clean') {
      return { badgeHandled: !badge };
    }

    return { badgeHandled: false };
  }

  // Texturas en video del pack Fábrica Motion 03 (fondo negro → se suman con 'screen', el negro desaparece)
  const TEXTURE_VIDEOS = { 'tex-luz': 'light_leak', 'tex-destello': 'destello', 'tex-polvo': 'polvo', 'tex-lente': 'lente' };
  const TEXTURE_BASE = (() => { try { return new URL('assets/motion/texturas/', document.currentScript?.src || location.href).href; } catch { return 'assets/motion/texturas/'; } })();
  const textureCache = new Map();
  function textureVideo(name) {
    if (typeof document === 'undefined') return null;
    let v = textureCache.get(name);
    if (!v) {
      v = document.createElement('video');
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
      v.src = `${TEXTURE_BASE}${name}.mp4`;
      textureCache.set(name, v);
      v.play?.().catch(() => {});
    }
    return v;
  }
  const TRANSITION_BASE = (() => { try { return new URL('assets/motion/transiciones/', document.currentScript?.src || location.href).href; } catch { return 'assets/motion/transiciones/'; } })();
  const transitionCache = new Map();
  function transitionVideo(name) {
    if (typeof document === 'undefined') return null;
    let v = transitionCache.get(name);
    if (!v) {
      v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
      v.src = `${TRANSITION_BASE}${name}.mp4`;
      transitionCache.set(name, v);
    }
    return v;
  }
  // Se bajan apenas carga el editor (pesan 13 y 28 KB)
  if (typeof document !== 'undefined') setTimeout(() => { transitionVideo('destello'); transitionVideo('quemado'); }, 0);

  function drawTextureVideo(ctx, t, name, alpha) {
    const v = textureVideo(name);
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    const len = v.duration && Number.isFinite(v.duration) ? v.duration : 4;
    const want = ((t % len) + len) % len;
    // Sigue el tiempo del reel (vista previa y exportación iguales); si está pausado lo mueve a mano
    if (Math.abs(v.currentTime - want) > 0.25 && Math.abs(v.currentTime - want) < len - 0.25) { try { v.currentTime = want; } catch {} }
    if (v.paused) v.play?.().catch(() => {});
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = alpha;
    const s = Math.max(W / v.videoWidth, H / v.videoHeight);
    ctx.drawImage(v, (W - v.videoWidth * s) / 2, (H - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s);
    ctx.restore();
  }

  function drawAmbientEffects(ctx, t, o, colors) {
    const eff = o.bgEffect || 'none';
    if (eff === 'none') return;
    if (TEXTURE_VIDEOS[eff]) { drawTextureVideo(ctx, t, TEXTURE_VIDEOS[eff], eff === 'tex-polvo' ? 0.7 : 0.85); return; }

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
      // Texto que entra como un scroll (desde abajo o desde arriba) con inercia y un toque de desenfoque
      case 'scroll-up': { const m = 1 - Math.pow(1 - p, 4); dy = 70 * (1 - m); blur = Math.ceil(5 * (1 - m)); alpha = clamp(p * 1.8, 0, 1); break; }
      case 'scroll-down': { const m = 1 - Math.pow(1 - p, 4); dy = -70 * (1 - m); blur = Math.ceil(5 * (1 - m)); alpha = clamp(p * 1.8, 0, 1); break; }
      case 'slide-up': dy = 46 * q; break;
      case 'fade': break;
      case 'zoom': scale = 0.82 + 0.18 * e; break;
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

    // Plantilla como pausa entre clips: cada segmento puede tener su propia plantilla y su propio texto
    if (video?.isTemplate && video.segment) {
      const sg = video.segment;
      const segTpl = sg.styleId ? window.ReelPresets.templateById[sg.styleId] : null;
      if (segTpl && sg.styleId !== o.style) {
        const d = segTpl.defaults || {};
        o = { ...o, style: sg.styleId, palette: 'auto', font: d.font || o.font, bodyFont: d.bodyFont || 'auto',
          textMode: d.textMode || o.textMode, textEffect: d.textEffect || 'clean', transition: d.transition || o.transition,
          bgEffect: d.bgEffect || 'none', colorGrade: d.colorGrade || 'none', shade: Number(d.shade) || 0,
          position: d.position || 'center', framing: 'full', cameraMotion: 'still', layoutOverrides: {}, hookStyle: {}, revealStyle: {} };
      }
      // El texto de la pausa (o el del reel si la pausa no tiene uno) entra dentro de su propio tramo
      const segHook = String(sg.hook || '').trim();
      const segReveal = String(sg.reveal || '').trim();
      const ownText = Boolean(segHook || segReveal);
      if (ownText || segTpl) {
        const s0 = Math.max(0, Number(sg.start) || 0);
        const dur = Math.max(0.4, Number(sg.duration) || 2);
        row = { ...row, hook: ownText ? segHook : row.hook, reveal: ownText ? segReveal : row.reveal, badge: sg.badge ?? row.badge };
        o = { ...o, hookStart: s0 + 0.08, hookDuration: dur - 0.1, revealStart: s0 + Math.min(0.9, dur * 0.38),
          revealDuration: Math.max(0.3, dur - Math.min(0.9, dur * 0.38) - 0.05), extraTexts: [] };
      }
    }
    const preset = window.ReelPresets.templateById[o.style] || window.ReelPresets.templates[0];
    const colors = resolveColors(preset, o.palette);

    // Aislamiento total para Diseños KS+: sin marcos ni textos estándar de la plantilla previa,
    // pero permitiendo accesorios agregados desde la línea de tiempo (extraTexts, beats, bgEffect, sceneTransition, colorGrade, cameraMotion).
    if (renderOpts.ksActive === true) {
      const isCleanPhotos = o.cleanPhotosOnly === true;
      const cleanPreset = { id: 'ks-clean', layout: 'kinetic-clean', mode: 'kinetic-clean', isZeroBase: true, tint: ['#0b0912', '#0b0912'], defaults: { cameraMotion: 'still' } };
      const cleanOpts = {
        ...o,
        framing: isCleanPhotos ? (o.framing || 'ken-burns') : 'full',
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
      if (!isCleanPhotos && (video?.src || video?.current)) {
        const topScrim = ctx.createLinearGradient(0, 0, 0, H * 0.28);
        topScrim.addColorStop(0, 'rgba(6,8,14,0.45)');
        topScrim.addColorStop(1, 'rgba(6,8,14,0)');
        ctx.fillStyle = topScrim;
        ctx.fillRect(0, 0, W, H * 0.28);

        const botScrim = ctx.createLinearGradient(0, H * 0.68, 0, H);
        botScrim.addColorStop(0, 'rgba(6,8,14,0)');
        botScrim.addColorStop(1, 'rgba(6,8,14,0.52)');
        ctx.fillStyle = botScrim;
        ctx.fillRect(0, H * 0.68, W, H * 0.32);
      }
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
          const bFont = blk.font || 'plus-jakarta';
          const bScale = clamp(Number(blk.scale) || 1, 0.45, 2.4);
          const bSize = (isHookKind ? 30 : 20) * bScale;
          const bLineH = bSize * (isHookKind ? 1.22 : 1.35);
          const bLines = wrapLines(ctx, String(blk.text), W - 88, bFont, bSize, isHookKind ? 800 : 500, false);
          const bColor = blk.color || '#ffffff';
          const bH = bLines.length * bLineH;
          const hasYRatio = blk.yRatio !== undefined && blk.yRatio !== null && blk.yRatio !== '' && Number.isFinite(Number(blk.yRatio));
          const bY = hasYRatio
            ? clamp(H * clamp(Number(blk.yRatio), 0.12, 0.88) - bH / 2 + (Number(blk.dy) || 0), 48, Math.max(48, H - 80 - bH))
            : (isHookKind ? H * 0.24 : H * 0.68) + (Number(blk.dy) || 0);
          const bX = Number(blk.dx) || 0;
          if (blk.id) {
            ksHitBoxes[`extra:${blk.id}`] = { x: 44 + bX, y: bY - 10, w: W - 88, h: Math.max(32, bH + 20) };
          }
          const bTextEffect = blk.textEffect || 'clean';
          const hasTransition = Boolean(blk.transition);
          const useStyled = hasTransition || (bTextEffect && bTextEffect !== 'clean');
          if (!useStyled) {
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
            return;
          }
          const isPill = bTextEffect === 'glass-pill' || bTextEffect === 'pill-bg';
          const bWeight = isHookKind ? 800 : 500;
          bLines.forEach((line, li) => {
            const prog = hasTransition ? clamp((t - bStart - li * 0.08) / 0.38, 0, 1) : 1;
            if (prog <= 0) return;
            const tf = hasTransition ? transitionFrame(blk.transition, prog, li) : { alpha: 1, dx: 0, dy: 0, scale: 1, scaleY: 1, angle: 0, blur: 0, glow: 0, skewX: 0 };
            ctx.save();
            ctx.globalAlpha = bAlpha * tf.alpha;
            if (tf.blur && typeof ctx.filter === 'string') ctx.filter = `blur(${tf.blur}px)`;
            setFont(ctx, bSize, bWeight, bFont);
            const lineW = ctx.measureText(line).width;
            const cx = W / 2 + bX + tf.dx;
            const cy = bY + li * bLineH + bLineH / 2 + tf.dy;
            ctx.translate(cx, cy);
            if (tf.angle) ctx.rotate(tf.angle);
            if (tf.skewX) ctx.transform(1, 0, tf.skewX, 1, 0, 0);
            ctx.scale(tf.scale, tf.scaleY);
            if (isPill) {
              const padX = bTextEffect === 'glass-pill' ? 18 : 14;
              const padY = bTextEffect === 'glass-pill' ? 7 : 5;
              ctx.fillStyle = bTextEffect === 'glass-pill' ? 'rgba(255,255,255,0.16)' : rgba('#090b10', 0.72);
              ctx.beginPath();
              ctx.roundRect(-lineW / 2 - padX, -bSize / 2 - padY, lineW + padX * 2, bSize + padY * 2, bTextEffect === 'glass-pill' ? 999 : 8);
              ctx.fill();
              if (bTextEffect === 'glass-pill') {
                ctx.strokeStyle = 'rgba(255,255,255,0.42)';
                ctx.lineWidth = 1.2;
                ctx.stroke();
              }
            }
            if (tf.glow > 0) {
              ctx.shadowColor = colors.accent;
              ctx.shadowBlur = tf.glow;
            }
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            applyTextEffectAndDraw(ctx, line, 0, 0, bSize, bColor, isPill ? 'clean' : bTextEffect, colors.accent, isHookKind, false);
            ctx.restore();
          });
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
    const rightSafePad = o.position !== 'top' || preset.layout === 'bento' || preset.layout === 'social-verified' || preset.layout === 'split-sheet' ? 66 : marginX;
    const maxW = Math.min(W - marginX - rightSafePad - (preset.layout === 'vogue' ? 14 : 0), align === 'center' && o.position !== 'top' ? W - 116 : W);
    const x = align === 'center' ? W / 2 : marginX;
    const textScale = Number(o.textScale) || 1;
    const scale = (preset.scale || 1) * textScale;

    let gSize = (preset.layout === 'brutalist' ? 40 : (preset.layout === 'social-verified' || preset.layout === 'story-card') ? 24 : 31) * scale;
    let rSize = (preset.layout === 'cinema' ? 21 : (preset.layout === 'social-verified' || preset.layout === 'story-card') ? 17 : 18.5) * scale * (Number(preset.revealBoost) || 1);

    const hookText = (preset.upper || o.uppercaseHook) ? row.hook.toLocaleUpperCase() : row.hook;
    const stagedReveal = Array.isArray(o.extraTexts) && o.extraTexts.some(blk => blk && blk.kind === 'reveal' && blk.text && blk.autoRevealStage);
    const revealText = stagedReveal ? '' : (row.reveal || '');

    const textMode = o.textMode || 'word';
    const isTwoAct = textMode === 'two-act';
    const availableH = mediaBounds ? (H - (mediaBounds.y + mediaBounds.h) - 178) : (H - 290);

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
    // Plantillas de dos bloques (pack «Pausa»): cada texto tiene que entrar en SU zona
    const textZones = !mediaBounds && window.ReelLayoutsExtra?.has(preset.layout)
      ? window.ReelLayoutsExtra.zones(preset.layout, H, { kpi: window.ReelLayoutsExtra.kpiOf(row.hook) })
      : null;
    for (let attempt = 0; attempt < 14; attempt++) {
      gLines = wrapLines(ctx, hookText, maxW - 8, hookFont, gSize, 800, hookItalic);
      rLines = wrapLines(ctx, revealText, (maxW - 18) / overlapWrapBoost, revealFont, rSize, 500, revealItalic);
      const gH = gLines.length * gSize * hookLineFactor;
      const rH = rLines.length * rSize * revLineFactor;
      if (textZones) {
        const hookFits = gH <= textZones.hook.maxH || gSize <= 14;
        const revFits = textZones.own || rH <= textZones.reveal.maxH || rSize <= 11;
        if (hookFits && revFits) break;
        if (!hookFits) gSize *= 0.92;
        if (!revFits) rSize *= 0.92;
        continue;
      }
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

    let posFrac = o.position === 'top' ? 0.21 : o.position === 'bottom' ? 0.62 : 0.44;
    if (preset.layout === 'viral') posFrac = 0.58;
    // Reel con avatar hablando: la cara ocupa la mitad de arriba, así que ningún texto va arriba ni al centro.
    const avatarSafe = Boolean(row?.avatarMode || (Array.isArray(row?.clips) && row.clips.some(c => c && c.avatar)));
    if (avatarSafe) posFrac = Math.max(posFrac, 0.62);

    /* --- Etapas y colocación dinámica ---
     * El guion se cuenta en etapas (gancho → etapa 1 → etapa 2…). La caja de la plantilla abraza
     * siempre el texto que se está leyendo, y en las plantillas dinámicas cada etapa elige su lugar
     * (arriba / centro / abajo) esquivando los Motion activos: texto y caja se deslizan suave. */
    const durT = Math.max(3, Number(o.duration) || 8);
    const hookStartT = Number.isFinite(Number(o.hookStart)) && o.hookStart !== '' && o.hookStart !== null ? Number(o.hookStart) : 0.08;
    const hookEndT = Number(o.hookDuration) > 0.2 ? hookStartT + Number(o.hookDuration) : null;
    const soloStages = stagedReveal && hookEndT !== null
      ? o.extraTexts.filter(b => b && b.autoRevealStage && String(b.text || '').trim() && Number(b.start) >= hookEndT - 0.35)
        .sort((a, b) => Number(a.start) - Number(b.start))
      : [];
    // Alto disponible para una etapa: debajo del video (encuadres con marco) o la zona segura central.
    // Si no entra, la letra de ESA etapa se achica hasta entrar (antes solo se ajustaba el gancho
    // y las etapas largas quedaban cortadas por abajo con arco, círculo, celular o collage).
    const stageMaxH = mediaBounds
      ? Math.max(84, H - 150 - (mediaBounds.y + mediaBounds.h + 38))
      : H - 300;
    const stageFit = new Map();
    const measureStage = blk => {
      const font = blk.font || revealFont;
      let size = rSize * clamp(Number(blk.scale) || 1, 0.45, 2.4);
      let lines = wrapLines(ctx, String(blk.text), maxW - 18, font, size, 500, revealItalic);
      for (let k = 0; k < 16 && lines.length * size * revLineFactor > stageMaxH && size > 11; k++) {
        size *= 0.92;
        lines = wrapLines(ctx, String(blk.text), maxW - 18, font, size, 500, revealItalic);
      }
      if (blk.id) stageFit.set(blk.id, size);
      setFont(ctx, size, 500, font, revealItalic);
      const wMax = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
      return { h: lines.length * size * revLineFactor, w: wMax, dx: Number(blk.dx) || 0, dy: Number(blk.dy) || 0 };
    };
    const ovEarly = o.layoutOverrides || {};
    const hookW = (() => {
      setFont(ctx, gSize, 800, hookFont, hookItalic);
      let m = gLines.reduce((acc, l) => Math.max(acc, ctx.measureText(l).width), 0);
      if (rLines.length) {
        setFont(ctx, rSize, 500, revealFont, revealItalic);
        m = Math.max(m, rLines.reduce((acc, l) => Math.max(acc, ctx.measureText(l).width), 0));
      }
      return m;
    })();
    const segStarts = [hookStartT, ...soloStages.map(b => Number(b.start))];
    const segIdx = segStarts.reduce((k, s0, n) => (t >= s0 - 0.001 ? n : k), 0);
    const segInfo = n => (n === 0
      ? { h: blockH, w: hookW, dx: Number(ovEarly.hook?.dx) || 0, dy: Number(ovEarly.hook?.dy) || 0 }
      : measureStage(soloStages[n - 1]));
    const dynamicPlacement = preset.dynamicLayout === true && row.cfg?.dynamicLayout !== false && !mediaBounds && soloStages.length > 0;
    const segPos = [];
    if (dynamicPlacement) {
      const slots = avatarSafe ? [0.58, 0.64, 0.7] : [0.31, 0.46, 0.61];
      const zones = Array.isArray(o.fxZones) ? o.fxZones : [];
      const seed = String(row.id || index).split('').reduce((n, c) => n + c.charCodeAt(0), 0);
      for (let n = 0; n < segStarts.length; n++) {
        const s0 = segStarts[n];
        const s1 = segStarts[n + 1] ?? durT;
        let best = slots[1], bestScore = Infinity;
        slots.forEach((slot, k) => {
          let score = ((seed + n * 7 + k * 3) % 5) * 0.12;
          if (n === 0) score += Math.abs(slot - posFrac) * 4;
          if (n > 0 && Math.abs(slot - segPos[n - 1]) < 0.01) score += 2.2;
          zones.forEach(z => {
            if (z.end > s0 && z.start < s1 && Math.abs(slot - z.y) < 0.24) score += 3;
          });
          if (score < bestScore) { bestScore = score; best = slot; }
        });
        segPos.push(best);
      }
    }
    // Transición de 0.5 s entre la etapa anterior y la actual (lugar, alto y ancho de la caja)
    const glide = segIdx > 0 ? clamp((t - segStarts[segIdx]) / 0.5, 0, 1) : 1;
    const gEase = glide < 0.5 ? 4 * glide ** 3 : 1 - Math.pow(-2 * glide + 2, 3) / 2;
    const curInfo = segInfo(segIdx);
    const prevInfo = segIdx > 0 ? segInfo(segIdx - 1) : curInfo;
    const curH = prevInfo.h + (curInfo.h - prevInfo.h) * gEase;
    const curW = prevInfo.w + (curInfo.w - prevInfo.w) * gEase;
    // Si la persona arrastró el texto en la vista previa, la caja lo acompaña
    const curDx = prevInfo.dx + (curInfo.dx - prevInfo.dx) * gEase;
    const curDy = prevInfo.dy + (curInfo.dy - prevInfo.dy) * gEase;
    let topY = clamp(H * posFrac - blockH * 0.44, 114, Math.max(114, H - 172 - blockH));
    if (dynamicPlacement) {
      const pos = segIdx > 0 ? segPos[segIdx - 1] + (segPos[segIdx] - segPos[segIdx - 1]) * gEase : segPos[0];
      topY = clamp(H * pos - curH * 0.44, 118, Math.max(118, H - 176 - curH));
    }

    if (mediaBounds) {
      const gapBelow = preset.layout === 'split-sheet' || preset.layout === 'collage-grid' || preset.layout === 'diagonal-split' ? 30 : 38;
      const belowMedia = mediaBounds.y + mediaBounds.h + gapBelow;
      topY = clamp(belowMedia, 110, Math.max(110, H - 164 - (segIdx > 0 ? curH : blockH)));
    } else if (dynamicPlacement) {
      // ya calculado arriba
    } else if (preset.layout === 'cinema') {
      topY = clamp(H * 0.44 - blockH * 0.42, 146, H - 172 - blockH);
    } else if (preset.layout === 'magazine-cover') {
      topY = clamp(H * 0.56 - blockH * 0.4, 152, H - 172 - blockH);
    }

    const effectiveHookH = isTwoAct ? hookBlockH * 0.78 : hookBlockH;
    let revealStartY = topY + effectiveHookH + sepGap;
    const inStage = segIdx > 0;
    const extraLayout = window.ReelLayoutsExtra?.has(preset.layout) ? window.ReelLayoutsExtra : null;
    const kpiHook = extraLayout ? extraLayout.kpiOf(row.hook) : false;
    if (extraLayout && !mediaBounds && (!inStage || textZones)) {
      const plan = extraLayout.place(preset.layout, { H, topY, hookH: effectiveHookH, revealH: revealBlockH, sepGap, kpi: kpiHook });
      if (plan) {
        topY = plan.topY;
        revealStartY = plan.revealY;
      }
    }
    let zoneReveal = null;
    // Pack «Pausa»: la etapa visible de la revelación entra en su zona (dos bloques) o justo debajo del
    // gancho, con letra que entra hasta la barra de IG; así las tarjetas la pueden abrazar.
    const hookPersists = Boolean(textZones) || !(Number(o.hookDuration) > 0.2);
    if (extraLayout && !mediaBounds && hookPersists && Array.isArray(o.extraTexts)) {
      const blk = o.extraTexts.find(b => b && b.kind !== 'hook' && String(b.text || '').trim()
        && t >= (Number(b.start) || 0) && t < (Number(b.start) || 0) + Math.max(0.3, Number(b.duration) || 2.5));
      if (blk) {
        const zr = textZones ? textZones.reveal : { top: revealStartY, maxH: Math.max(60, H - 196 - revealStartY) };
        const font = blk.font || revealFont;
        let size = rSize * clamp(Number(blk.scale) || 1, 0.45, 2.4);
        let lines = wrapLines(ctx, String(blk.text), maxW - 18, font, size, 500, revealItalic);
        for (let k = 0; k < 18 && lines.length * size * revLineFactor > zr.maxH && size > 11; k++) {
          size *= 0.92;
          lines = wrapLines(ctx, String(blk.text), maxW - 18, font, size, 500, revealItalic);
        }
        const hh = lines.length * size * revLineFactor;
        zoneReveal = { blk, lines, size, lineH: size * revLineFactor, h: hh, font,
          y: textZones ? zr.top + Math.max(0, (zr.maxH - hh) / 2) : zr.top, start: Number(blk.start) || 0, dur: Math.max(0.3, Number(blk.duration) || 2.5) };
      }
    }
    const stageBox = inStage && !textZones;
    const archInfo = drawLayoutArchitecture(ctx, t, preset, colors, o, row, index, {
      stageText: zoneReveal ? String(zoneReveal.blk.text) : '',
      stageStart: zoneReveal ? zoneReveal.start : null,
      stageDur: zoneReveal ? zoneReveal.dur : null,
      hasMedia: Boolean((video?.current || video?.src) && !video?.isTemplate),
      kpi: kpiHook,
      hookH: effectiveHookH,
      hookLines: gLines,
      gSize,
      lineH,
      hookFont,
      hookItalic,
      revealLines: zoneReveal ? zoneReveal.lines : rLines,
      rSize: zoneReveal ? zoneReveal.size : rSize,
      rLineH: zoneReveal ? zoneReveal.lineH : rLineH,
      revealFont: zoneReveal ? zoneReveal.font : revealFont,
      hookColor: preset.hookInk || colors.fg,
      top: topY + (stageBox || DYNAMIC_BOX_LAYOUTS.includes(preset.layout) ? curDy : 0),
      height: stageBox || (glide < 1 && !textZones) ? curH : effectiveHookH + sepGap + revealBlockH,
      sepY: stageBox ? topY + curH + 6 : topY + effectiveHookH + sepGap * 0.48,
      revealY: stageBox ? topY : (zoneReveal ? zoneReveal.y : revealStartY),
      revealH: stageBox ? curH : (zoneReveal ? zoneReveal.h : revealBlockH),
      width: curW,
      x: (align === 'center' ? W / 2 - curW / 2 : marginX) + curDx,
      segIdx,
      segStart: segStarts[segIdx],
      hookStart: hookStartT
    }, mediaBounds);

    let hookColor = colors.fg;
    let revealColor = colors.secondary;
    if (preset.mode === 'card' || preset.mode === 'story-card') { hookColor = '#111827'; revealColor = '#4b5563'; }
    if (preset.mode === 'paper') { hookColor = '#1e242b'; revealColor = '#7f352e'; }
    if (preset.mode === 'polaroid') { hookColor = '#1b1d22'; revealColor = '#4e5563'; }
    // Cajas claras (tarjetas dinámicas): tinta oscura fija para que siempre se lea
    if (preset.boxInk) { hookColor = preset.boxInk; revealColor = preset.boxInkSoft || preset.boxInk; }
    // Plantillas con zonas de color propias (mito/realidad, antes/después, cápsulas): tinta por bloque
    if (preset.hookInk) hookColor = preset.hookInk;
    if (preset.revealInk) revealColor = preset.revealInk;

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
    // Un arrastre manual nunca saca el gancho de la zona visible (arriba 60 px, abajo la barra de IG)
    hookOv.dy = clamp(hookOv.dy, 60 - topY, Math.max(60 - topY, H - 120 - topY - (isTwoAct ? blockH : hookBlockH) * hookOv.scale * 1.12 - 12));
    const revealOv = { dx: Number(ov.reveal?.dx) || 0, dy: Number(ov.reveal?.dy) || 0, scale: clamp(Number(revealStyle.scale || ov.reveal?.scale) || 1, 0.45, 2.4) };
    const badgeOv = { dx: Number(ov.badge?.dx) || 0, dy: Number(ov.badge?.dy) || 0, scale: clamp(Number(ov.badge?.scale) || 1, 0.5, 2.2) };
    const wmOv = { dx: Number(ov.watermark?.dx) || 0, dy: Number(ov.watermark?.dy) || 0, scale: clamp(Number(ov.watermark?.scale) || 1, 0.5, 2.5) };
    const logoOv = { dx: Number(ov.logo?.dx) || 0, dy: Number(ov.logo?.dy) || 0, scale: clamp(Number(ov.logo?.scale) || 1, 0.4, 3.0) };
    const hitBoxes = { media: { x: 0, y: 0, w: W, h: H } };

    const isInLayerWindow = (layerKey) => {
      const s = Number(o[`${layerKey}Start`]);
      const d = Number(o[`${layerKey}Duration`]);
      if (!Number.isFinite(s) && !(d > 0)) return true;
      const startT = Number.isFinite(s) ? s : 0;
      const endT = d > 0 ? startT + d : Infinity;
      return t >= startT && t <= endT;
    };

    // Etiqueta superior estándar si la arquitectura no la integró ya
    const badgeText = (row.badge || '').trim();
    if (badgeText && !archInfo.badgeHandled && isInLayerWindow('badge')) {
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
    // Pack «Pausa»: el arranque automático (0.08 s) se toma como «sin definir» para que el gancho esté en el primer cuadro
    const packFirstFrame = preset.pack === 'pausa' && !(Number(o.hookStart) > 0.08);
    const hookStart = !packFirstFrame && Number.isFinite(Number(o.hookStart)) && o.hookStart !== '' && o.hookStart !== null && o.hookStart !== undefined
      ? clamp(Number(o.hookStart), 0, Math.max(0.1, duration - 0.5))
      // Pack «Pausa»: el gancho ya está armado en el primer cuadro (portada / pausa sin hueco vacío)
      : (preset.pack === 'pausa' ? -0.6 : 0.08);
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

      const blockKeyword = o.dyn?.keyword ? pickKeyword(lines.join(' ')) : '';
      if (blockKeyword) {
        // Marcador que se dibuja solo detrás de la palabra clave (vale para todos los modos de texto)
        let my = baseY;
        lines.forEach((line, li) => {
          setFont(ctx, size, weight, fontId, italic);
          const lineW = ctx.measureText(line).width;
          const ax = (align === 'center' ? x - lineW / 2 : x) + xOffset;
          const words = line.split(' ');
          const wIdx = words.findIndex(w => w.replace(/^[¿¡"'(]+|[.,;:!?"')]+$/g, '') === blockKeyword);
          const cy = my + (textMode === 'boxed-lines' ? lineHeight / 2 : size / 2);
          if (wIdx >= 0) {
            const before = words.slice(0, wIdx).join(' ');
            const kx = ax + (before ? ctx.measureText(`${before} `).width : 0);
            const kw = ctx.measureText(words[wIdx]).width;
            const mp = easeOutCubic(clamp((t - startT - 0.5 - li * 0.18) / 0.4, 0, 1));
            if (mp > 0) {
              ctx.save();
              ctx.globalAlpha *= colors.isLightSurface || preset.boxInk ? 0.4 : 0.85;
              ctx.fillStyle = colors.accent;
              ctx.beginPath();
              ctx.roundRect(kx - 4, cy + size * 0.04, (kw + 8) * mp, size * 0.4, 3);
              ctx.fill();
              ctx.restore();
            }
          }
          my += lineHeight + (textMode === 'boxed-lines' ? 5 : 0);
        });
      }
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

    const hookVisAlpha = archInfo.hookHandled || t < hookStart
      ? 0
      : (hookExplicitEnd !== null
        ? (t >= hookExplicitEnd ? 0 : t > hookExplicitEnd - 0.15 ? clamp((hookExplicitEnd - t) / 0.15, 0, 1) : 1)
        : 1);
    const revealVisAlpha = archInfo.revealHandled || t < revealStart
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
        hitBoxes.hook = measureBlockHitBox(gLines, topY + hookYShift, gSizeAdj * hookScale, lineHAdj * hookScale, 800, hookFont, hookItalic, hookOv.dx, hookOv.dy);
      }
      if (revealVisAlpha > 0.01 && !stagedReveal) {
        ctx.save();
        ctx.globalAlpha = revealVisAlpha;
        drawStyledBlock(rLines, revealStart, revealBlockDur, revealStartY + revealOv.dy, rSizeAdj * 1.04, rLineHAdj * 1.04, revealColor, 500, revealFont, false, revealItalic, revIndent + revealOv.dx, revealStyle);
        ctx.restore();
        hitBoxes.reveal = measureBlockHitBox(rLines, revealStartY, rSizeAdj * 1.04, rLineHAdj * 1.04, 500, revealFont, revealItalic, revIndent + revealOv.dx, revealOv.dy);
      }
    } else if (isScriptOverlap) {
      const overlapY = topY + hookBlockH - Math.min(26, gSize * 0.45);
      const revBoost = ['allura', 'great-vibes', 'alex-brush', 'sacramento', 'parisienne', 'pinyon-script', 'tangerine', 'mr-de-haviland', 'dancing-script'].includes(revealFont) ? 1.48 : 1.08;
      if (hookVisAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = hookVisAlpha;
        drawStyledBlock(gLines, hookStart, hookBlockDur, topY + hookOv.dy, gSizeAdj * 1.08, lineHAdj * 1.04, hookColor, 400, hookFont, true, hookItalic, hookOv.dx, hookStyle);
        ctx.restore();
        hitBoxes.hook = measureBlockHitBox(gLines, topY, gSizeAdj * 1.08, lineHAdj * 1.04, 400, hookFont, hookItalic, hookOv.dx, hookOv.dy);
      }
      if (revealVisAlpha > 0.01 && !stagedReveal) {
        ctx.save();
        ctx.globalAlpha = revealVisAlpha;
        const revStartOverlap = Number.isFinite(Number(o.revealStart)) && o.revealStart !== '' && o.revealStart !== null && o.revealStart !== undefined
          ? revealStart
          : Math.max(0.45, revealStart * 0.55);
        drawStyledBlock(rLines, revStartOverlap, revealBlockDur, overlapY + revealOv.dy, rSizeAdj * revBoost, rLineHAdj * (revBoost > 1.2 ? 1.2 : 1.05), revealColor, 400, revealFont, false, revealItalic, revIndent + revealOv.dx, revealStyle);
        ctx.restore();
        hitBoxes.reveal = measureBlockHitBox(rLines, overlapY, rSizeAdj * revBoost, rLineHAdj * (revBoost > 1.2 ? 1.2 : 1.05), 400, revealFont, revealItalic, revIndent + revealOv.dx, revealOv.dy);
      }
    } else {
      if (hookVisAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = hookVisAlpha;
        drawStyledBlock(gLines, hookStart, hookBlockDur, topY + hookOv.dy, gSizeAdj, lineHAdj, hookColor, 800, hookFont, true, hookItalic, hookOv.dx, hookStyle);
        ctx.restore();
        hitBoxes.hook = measureBlockHitBox(gLines, topY, gSizeAdj, lineHAdj, 800, hookFont, hookItalic, hookOv.dx, hookOv.dy);
      }
      if (revealVisAlpha > 0.01 && !stagedReveal) {
        ctx.save();
        ctx.globalAlpha = revealVisAlpha;
        drawStyledBlock(rLines, revealStart, revealBlockDur, revealStartY + revealOv.dy, rSizeAdj, rLineHAdj, revealColor, 500, revealFont, false, revealItalic, revIndent + revealOv.dx, revealStyle);
        ctx.restore();
        hitBoxes.reveal = measureBlockHitBox(rLines, revealStartY, rSizeAdj, rLineHAdj, 500, revealFont, revealItalic, revIndent + revealOv.dx, revealOv.dy);
      }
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
        if (zoneReveal && blk === zoneReveal.blk) {
          if (archInfo.stageHandled) return;
          ctx.save();
          ctx.globalAlpha = bAlpha;
          renderTextBlock(zoneReveal.lines, bStart, bDur, zoneReveal.y, zoneReveal.size, zoneReveal.lineH, blk.color || revealColor, 500, zoneReveal.font, false, revealItalic, revIndent + (Number(blk.dx) || 0), blk);
          ctx.restore();
          return;
        }
        const bFont = blk.font || (isHookKind ? hookFont : revealFont);
        const soloStage = blk.autoRevealStage && !isHookKind && hookExplicitEnd !== null && bStart >= hookExplicitEnd - 0.35;
        const bScale = clamp(Number(blk.scale) || 1, 0.45, 2.4);
        const bSize = soloStage && stageFit.has(blk.id) ? stageFit.get(blk.id) : (isHookKind ? gSize : rSize) * bScale;
        const bLineH = bSize * (isHookKind ? hookLineFactor : revLineFactor);
        const bText = (isHookKind && (preset.upper || o.uppercaseHook)) ? String(blk.text).toLocaleUpperCase() : String(blk.text);
        const bLines = wrapLines(ctx, bText, maxW - (isHookKind ? 8 : 18), bFont, bSize, isHookKind ? 800 : 500, isHookKind ? hookItalic : revealItalic);
        // Etapa automática que vive después del gancho: ocupa el lugar del gancho (centro de la
        // composición) en vez de quedar abajo con un hueco vacío arriba, y en tarjetas se lee oscura.
        const bColor = blk.color || (isHookKind || soloStage ? hookColor : revealColor);
        // La etapa solo usa SU propio desplazamiento: si se arrastró el gancho, las etapas no se van con él.
        const hasYRatio = blk.yRatio !== undefined && blk.yRatio !== null && blk.yRatio !== '' && Number.isFinite(Number(blk.yRatio));
        const bBase = hasYRatio
          ? H * clamp(Number(blk.yRatio), 0.12, 0.88) - (bLines.length * bLineH) / 2
          : (isHookKind ? (topY + hookOv.dy) : soloStage ? topY : (revealStartY + revealOv.dy));
        const bY = bBase + clamp(Number(blk.dy) || 0, 60 - bBase, Math.max(60 - bBase, H - 120 - bBase - bLines.length * bLineH));
        const bX = (isHookKind ? hookOv.dx : (revIndent + revealOv.dx)) + (Number(blk.dx) || 0);
        const box = blk.id && measureBlockHitBox(bLines, bY, bSize, bLineH, isHookKind ? 800 : 500, bFont, isHookKind ? hookItalic : revealItalic, bX, 0);
        if (box) hitBoxes[`extra:${blk.id}`] = box;
        ctx.save();
        ctx.globalAlpha = bAlpha;
        // Entrada que sigue el movimiento: si el texto baja de lugar entra desde arriba, si sube entra desde abajo
        let styleBlk = blk;
        if (blk.transition === 'auto-flow') {
          const n = soloStages.indexOf(blk) + 1;
          let flow = 'scroll-up';
          if (n > 0 && segPos.length > n) {
            const delta = segPos[n] - segPos[n - 1];
            flow = delta > 0.01 ? 'scroll-down' : delta < -0.01 ? 'scroll-up' : 'blur-in';
          } else {
            flow = ['scroll-up', 'blur-in', 'scroll-down', 'fade-up'][(Number(blk.stage) || 1) % 4];
          }
          styleBlk = { ...blk, transition: flow };
        }
        renderTextBlock(bLines, bStart, bDur, bY, bSize, bLineH, bColor, isHookKind ? 800 : 500, bFont, isHookKind, isHookKind ? hookItalic : revealItalic, bX, styleBlk);
        ctx.restore();
      });
    }

    // Mensajes dinámicos que entran y salen (emojis animados, ganchos extra, CTA final)
    if (o.dynamicBeats === true && window.ReelDynamics) {
      try {
        const beats = o.beats || window.ReelDynamics.beatsFor(row, index, duration, o.topicId || row.topicId || '', o.varietySeed || 0);
        const extraBoxes = Object.entries(hitBoxes).filter(([k, b]) => k.startsWith('extra:') && b).map(([, b]) => b);
        const extraTop = extraBoxes.length ? Math.min(...extraBoxes.map(b => b.y)) : Infinity;
        const extraBottom = extraBoxes.length ? Math.max(...extraBoxes.map(b => b.y + b.h)) : -Infinity;
        const textAvoidTop = Math.min(hitBoxes.hook ? topY : Infinity, hitBoxes.reveal ? revealStartY : Infinity, extraTop) - 30;
        const textAvoidBottom = Math.max(hitBoxes.hook ? topY + hookBlockH : -Infinity, hitBoxes.reveal ? revealStartY + revealBlockH : -Infinity, extraBottom) + 34;
        const avoid = Number.isFinite(textAvoidTop) && textAvoidBottom > textAvoidTop ? { y0: textAvoidTop, y1: textAvoidBottom } : null;
        window.ReelDynamics.draw(ctx, t, beats, { W, H, colors, avoid, hitBoxes });
      } catch (_) {}
    }

    drawAmbientEffects(ctx, t, o, colors);

    // Transición cinematográfica de entrada de escena (estilo Canva / CapCut)
    drawSceneTransitionOverlay(ctx, t, duration, o.sceneTransition, colors);

    // Barra por etapas estilo historias: un segmento por idea del guion (o por clip)
    if (o.dyn?.storyBar) {
      const marks = segStarts.length > 1 ? segStarts.slice() : [0, ...(Array.isArray(o.cutTimes) ? o.cutTimes : [])];
      const bounds = marks.map((m, k) => [k === 0 ? 0 : m, marks[k + 1] ?? duration]);
      const gapX = 5, x0 = 22, x1 = W - 22;
      const segW = (x1 - x0 - gapX * (bounds.length - 1)) / bounds.length;
      ctx.save();
      bounds.forEach(([a, b], k) => {
        const bx = x0 + k * (segW + gapX);
        const prog = clamp((t - a) / Math.max(0.1, b - a), 0, 1);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath(); ctx.roundRect(bx, 26, segW, 3, 1.5); ctx.fill();
        if (prog > 0) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.roundRect(bx, 26, segW * prog, 3, 1.5); ctx.fill();
        }
      });
      ctx.restore();
    }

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
    if (o.handle && !o.hideWatermark && preset.layout !== 'social-verified' && !archInfo.watermarkHandled && isInLayerWindow('watermark')) {
      const wmSize = clamp((Number(o.watermarkSize) || 14) * wmOv.scale, 8, 56);
      ctx.save();
      setFont(ctx, wmSize, 600, revealFont);
      const textW = ctx.measureText(o.handle).width;
      const wx = W / 2 + wmOv.dx;
      const wy = H - Math.max(166, wmSize + 150) + wmOv.dy;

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
    if (o.clientLogoImg && !o.hideLogo && o.clientLogoImg.complete && o.clientLogoImg.naturalWidth > 0 && isInLayerWindow('logo')) {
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
      const lbl = labels[selected] || { beat: 'Mensaje', extra: 'Texto', emoji: 'Emoji', edslide: 'Placa editorial' }[selected.split(':')[0]] || selected;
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

      // 4 esquinas para redimensionar arrastrando (también en videos/avatar para agrandar o achicar libremente)
      const corners = isMedia
        ? [[10, 10], [W - 10, 10], [10, H - 10], [W - 10, H - 10]]
        : [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];
      corners.forEach(([cx, cy]) => {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = isMedia ? '#5eead4' : '#a9db72';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
    }
    ctx.restore();
  }

  window.ReelRenderer = Object.freeze({ W, H, draw, drawOverlay: drawInteractiveOverlay });
})();
