/**
 * Generador de composiciones HTML determinísticas para HyperFrames (9:16).
 * Diseñado para crear reels de motion graphics puros SIN necesitar videos ni imágenes de fondo.
 * Cada composición expone `window.__timelines.reel` para rendering frame-a-frame con HyperFrames
 * y también reproduce automáticamente si se abre directamente en el navegador.
 */

export const HYPERFRAMES_THEMES = [
  { id: 'auto', label: 'Automático (según plantilla activa)' },
  { id: 'aurora-editorial', label: 'Aurora Editorial Lujo (Mesh + Glass)' },
  { id: 'kinetic-bold', label: 'Tipografía Cinética Impacto (Póster)' },
  { id: 'fintech-hud', label: 'Trading & Fintech HUD (Gráfico SVG animado)' },
  { id: 'swiss-minimal', label: 'Suizo Minimal Editorial (Grilla + Reglas)' },
  { id: 'neon-cyber', label: 'Cyber Motion 3D (Horizonte + Neón)' },
  { id: 'social-card', label: 'Tarjeta Viral Flotante (Glass + Aura)' }
];

const STYLE_TO_THEME = {
  editorial: 'aurora-editorial',
  'beauty-script': 'aurora-editorial',
  'script-serif-clean': 'aurora-editorial',
  cine: 'aurora-editorial',
  revista: 'aurora-editorial',
  cristal: 'social-card',
  tarjeta: 'social-card',
  'story-card': 'social-card',
  'player-minimal': 'social-card',
  tiktok: 'kinetic-bold',
  poster: 'kinetic-bold',
  'verano-pop': 'kinetic-bold',
  'marquee-tape': 'kinetic-bold',
  'sticker-pop': 'kinetic-bold',
  cyber: 'neon-cyber',
  'aurora-mesh': 'neon-cyber',
  'cyber-hud': 'fintech-hud',
  forbes: 'fintech-hud',
  split: 'swiss-minimal',
  kinfolk: 'swiss-minimal',
  'aesthetic-play': 'swiss-minimal',
  'swiss-index': 'swiss-minimal'
};

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJson(obj) {
  return JSON.stringify(obj).replace(/<\//g, '<\\/');
}

export function resolveTheme(requestedTheme, styleId) {
  if (requestedTheme && requestedTheme !== 'auto') return requestedTheme;
  return STYLE_TO_THEME[styleId] || 'aurora-editorial';
}

function buildFontLinks(fontStack, bodyFontStack) {
  const combined = `${fontStack || ''} ${bodyFontStack || ''}`;
  const families = [
    'Playfair Display:ital,wght@0,600;0,800;1,700',
    'Plus Jakarta Sans:wght@400;600;700;800',
    'Space Grotesk:wght@500;700',
    'Syne:wght@700;800',
    'Bebas Neue',
    'Montserrat:wght@600;800;900',
    'JetBrains Mono:wght@500;700',
    'Cormorant Garamond:ital,wght@0,600;1,600',
    'Cinzel:wght@600;800',
    'Sora:wght@400;600;800',
    'Outfit:wght@400;600;800'
  ];
  const matched = families.filter(f => {
    const name = f.split(':')[0];
    return combined.toLowerCase().includes(name.toLowerCase());
  });
  const toLoad = matched.length ? matched : [
    'Playfair Display:ital,wght@0,700;1,700',
    'Plus Jakarta Sans:wght@400;600;700;800',
    'JetBrains Mono:wght@500;700'
  ];
  const qs = toLoad.map(f => `family=${encodeURIComponent(f).replace(/%3A/g, ':').replace(/%40/g, '@').replace(/%2C/g, ',').replace(/%3B/g, ';')}`).join('&');
  return `<link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?${qs}&display=swap" rel="stylesheet">`;
}

export function buildHyperframesHtml(input = {}) {
  const width = Math.max(360, Math.min(2160, Number(input.width) || 1080));
  const height = Math.max(640, Math.min(3840, Number(input.height) || 1920));
  const duration = Math.max(3, Math.min(30, Number(input.duration) || 8));
  const theme = resolveTheme(input.theme, input.style);

  const rawHook = String(input.hook || 'Tu idea principal aparece aquí').trim();
  const hook = input.uppercaseHook ? rawHook.toUpperCase() : rawHook;
  const reveal = String(input.reveal || '').trim();
  const badge = String(input.badge || `EDICIÓN ${String((Number(input.reelIndex) || 0) + 1).padStart(2, '0')}`).trim();
  const handle = String(input.handle || '').trim();
  const watermarkSize = Math.max(10, Math.min(48, Math.round((Number(input.watermarkSize) || 14) * (width / 540))));
  const logoDataUrl = typeof input.logoDataUrl === 'string' && input.logoDataUrl.startsWith('data:image/') ? input.logoDataUrl : '';
  const logoWidthPx = Math.max(48, Math.min(460, Math.round((Number(input.logoSize) || 74) * (width / 540))));
  const logoOpacity = Math.max(0.15, Math.min(1, Number(input.logoOpacity ?? 0.85)));
  const progressBar = input.progressBar !== false;
  const reelNum = String((Number(input.reelIndex) || 0) + 1).padStart(2, '0');

  const pal = input.palette || {};
  const isLight = Boolean(pal.lightCard) || theme === 'swiss-minimal';
  const bg1 = pal.tint?.[0] || (isLight ? '#f4efe6' : '#0b0f19');
  const bg2 = pal.tint?.[1] || (isLight ? '#e6dfd1' : '#181326');
  const fg = pal.fg || (isLight ? '#15171c' : '#fbf8f3');
  const secondary = pal.secondary || (isLight ? '#4f5561' : '#d2d8e4');
  const accent = pal.accent || (theme === 'fintech-hud' ? '#2ee6a6' : theme === 'neon-cyber' ? '#35f0ec' : theme === 'kinetic-bold' ? '#ffe44d' : '#d8b26e');

  const fontStack = input.fontStack || (theme === 'kinetic-bold'
    ? '"Bebas Neue", "Montserrat", sans-serif'
    : theme === 'fintech-hud' || theme === 'neon-cyber'
      ? '"Space Grotesk", "Syne", sans-serif'
      : '"Playfair Display", Georgia, serif');
  const bodyFontStack = input.bodyFontStack || '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';

  const hookWords = hook.split(/\s+/).filter(Boolean);
  const hookSpans = hookWords
    .map((w, idx) => `<span class="hw" data-idx="${idx}">${escHtml(w)}</span>`)
    .join(' ');

  const scaleFactor = width / 1080;
  const hookFontSize = Math.round((hook.length > 68 ? 64 : hook.length > 42 ? 78 : 94) * (Number(input.textScale) || 1) * scaleFactor);
  const revealFontSize = Math.round((reveal.length > 120 ? 36 : 42) * (Number(input.textScale) || 1) * scaleFactor);
  const badgeFontSize = Math.round(24 * scaleFactor);

  const configPayload = {
    duration,
    width,
    height,
    theme,
    hookWordCount: hookWords.length,
    hasReveal: Boolean(reveal),
    progressBar,
    accent,
    bg1,
    bg2,
    isLight
  };

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=${width}, initial-scale=1">
  <title>Reel ${escHtml(reelNum)} · HyperFrames</title>
  ${buildFontLinks(fontStack, bodyFontStack)}
  <style>
    :root {
      --w: ${width}px;
      --h: ${height}px;
      --bg1: ${bg1};
      --bg2: ${bg2};
      --fg: ${fg};
      --secondary: ${secondary};
      --accent: ${accent};
      --font-head: ${fontStack};
      --font-body: ${bodyFontStack};
      --s: ${scaleFactor};
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: var(--w);
      height: var(--h);
      overflow: hidden;
      background: var(--bg1);
      color: var(--fg);
      font-family: var(--font-body);
      -webkit-font-smoothing: antialiased;
    }

    #stage {
      position: relative;
      width: var(--w);
      height: var(--h);
      overflow: hidden;
      background: linear-gradient(155deg, var(--bg1) 0%, var(--bg2) 100%);
    }

    /* Ambient procedural background canvas */
    #bgCanvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
    }

    /* Subtle noise / grain overlay via SVG data URI */
    .grain {
      position: absolute;
      inset: 0;
      pointer-events: none;
      opacity: ${isLight ? '0.06' : '0.09'};
      background-image: radial-gradient(rgba(255,255,255,0.22) 1px, transparent 0);
      background-size: calc(4px * var(--s)) calc(4px * var(--s));
      mix-blend-mode: overlay;
    }

    /* Editorial frame lines */
    .frame-border {
      position: absolute;
      inset: calc(44px * var(--s));
      border: 1px solid ${isLight ? 'rgba(20,22,28,0.14)' : 'rgba(255,255,255,0.14)'};
      border-radius: calc(28px * var(--s));
      pointer-events: none;
      opacity: 0;
    }

    /* Main content safe container (respects IG/TikTok safe zones) */
    .content {
      position: absolute;
      inset: calc(170px * var(--s)) calc(92px * var(--s)) calc(260px * var(--s)) calc(92px * var(--s));
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: calc(42px * var(--s));
      z-index: 4;
    }

    .theme-kinetic-bold .content {
      align-items: flex-start;
      gap: calc(36px * var(--s));
    }

    .theme-social-card .content {
      justify-content: center;
      align-items: center;
    }

    .top-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: calc(18px * var(--s));
      opacity: 0;
      transform: translateY(calc(-24px * var(--s)));
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: calc(12px * var(--s));
      padding: calc(12px * var(--s)) calc(24px * var(--s));
      border-radius: 999px;
      font-family: "JetBrains Mono", monospace;
      font-size: ${badgeFontSize}px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: ${isLight ? '#15171c' : '#ffffff'};
      background: ${isLight ? 'rgba(20,22,28,0.08)' : 'rgba(255,255,255,0.1)'};
      border: 1px solid ${isLight ? 'rgba(20,22,28,0.16)' : 'rgba(255,255,255,0.2)'};
      backdrop-filter: blur(12px);
    }

    .badge-dot {
      width: calc(11px * var(--s));
      height: calc(11px * var(--s));
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 calc(16px * var(--s)) var(--accent);
    }

    .index-tag {
      font-family: "JetBrains Mono", monospace;
      font-size: calc(26px * var(--s));
      font-weight: 700;
      color: var(--accent);
      letter-spacing: 0.12em;
    }

    .card-shell {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: calc(36px * var(--s));
    }

    .theme-social-card .card-shell {
      padding: calc(64px * var(--s)) calc(56px * var(--s));
      border-radius: calc(40px * var(--s));
      background: ${isLight ? 'rgba(255,255,255,0.82)' : 'rgba(18, 22, 34, 0.72)'};
      border: 1px solid ${isLight ? 'rgba(20,22,28,0.12)' : 'rgba(255,255,255,0.18)'};
      box-shadow: 0 calc(32px * var(--s)) calc(90px * var(--s)) rgba(0,0,0,0.35);
      backdrop-filter: blur(22px);
    }

    .hook {
      font-family: var(--font-head);
      font-size: ${hookFontSize}px;
      line-height: 1.08;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: var(--fg);
      text-wrap: balance;
    }

    .theme-kinetic-bold .hook {
      line-height: 1.02;
      letter-spacing: 0.01em;
    }

    .theme-neon-cyber .hook {
      text-shadow: 0 0 calc(32px * var(--s)) rgba(53, 240, 236, 0.28);
    }

    .hw {
      display: inline-block;
      opacity: 0;
      transform: translateY(calc(42px * var(--s))) scale(0.94);
      will-change: transform, opacity;
      margin-right: 0.22em;
    }

    .hw.accent-word {
      color: var(--accent);
    }

    .accent-rule {
      width: 100%;
      height: calc(5px * var(--s));
      border-radius: 999px;
      background: linear-gradient(90deg, var(--accent) 0%, transparent 100%);
      transform-origin: left center;
      transform: scaleX(0);
      opacity: 0.9;
    }

    .reveal-box {
      padding: calc(38px * var(--s)) calc(42px * var(--s));
      border-radius: calc(28px * var(--s));
      background: ${isLight ? 'rgba(20,22,28,0.06)' : 'rgba(255,255,255,0.07)'};
      border: 1px solid ${isLight ? 'rgba(20,22,28,0.12)' : 'rgba(255,255,255,0.15)'};
      border-left: calc(7px * var(--s)) solid var(--accent);
      backdrop-filter: blur(16px);
      opacity: 0;
      transform: translateY(calc(48px * var(--s)));
    }

    .theme-swiss-minimal .reveal-box {
      background: transparent;
      border: 0;
      border-top: calc(3px * var(--s)) solid var(--accent);
      border-radius: 0;
      padding: calc(28px * var(--s)) 0 0 0;
    }

    .reveal-text {
      font-family: var(--font-body);
      font-size: ${revealFontSize}px;
      line-height: 1.38;
      font-weight: 500;
      color: var(--secondary);
    }

    /* Fintech HUD animated SVG chart overlay */
    .hud-chart {
      position: absolute;
      left: calc(64px * var(--s));
      right: calc(64px * var(--s));
      bottom: calc(230px * var(--s));
      height: calc(260px * var(--s));
      z-index: 2;
      opacity: 0.55;
      pointer-events: none;
    }

    /* Watermark & Progress bar */
    .watermark {
      position: absolute;
      left: calc(92px * var(--s));
      bottom: calc(116px * var(--s));
      font-family: "JetBrains Mono", monospace;
      font-size: ${watermarkSize}px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: var(--fg);
      opacity: 0;
      z-index: 6;
    }

    .progress-track {
      position: absolute;
      left: calc(92px * var(--s));
      right: calc(92px * var(--s));
      bottom: calc(74px * var(--s));
      height: calc(7px * var(--s));
      border-radius: 999px;
      background: ${isLight ? 'rgba(20,22,28,0.12)' : 'rgba(255,255,255,0.16)'};
      overflow: hidden;
      z-index: 6;
    }

    .progress-fill {
      width: 100%;
      height: 100%;
      background: var(--accent);
      transform-origin: left center;
      transform: scaleX(0);
    }

    .client-logo {
      position: absolute;
      top: calc(74px * var(--s));
      right: calc(78px * var(--s));
      width: ${logoWidthPx}px;
      max-height: calc(220px * var(--s));
      object-fit: contain;
      opacity: ${logoOpacity};
      filter: drop-shadow(0 8px 20px rgba(0,0,0,0.35));
      z-index: 7;
      pointer-events: none;
    }
  </style>
</head>
<body>
  <div id="stage" class="theme-${escHtml(theme)}" data-composition-id="reel" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}">
    <canvas id="bgCanvas" width="${width}" height="${height}"></canvas>
    <div class="grain"></div>
    <div id="frameBorder" class="frame-border"></div>
    ${logoDataUrl ? `<img class="client-logo" src="${logoDataUrl}" alt="Logo" />` : ''}

    ${theme === 'fintech-hud' ? `
    <svg class="hud-chart" viewBox="0 0 960 260" preserveAspectRatio="none">
      <defs>
        <linearGradient id="hudFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.38" />
          <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path id="hudArea" fill="url(#hudFill)" d="M0,260 L0,210 L120,185 L240,198 L360,138 L480,152 L600,96 L720,114 L840,56 L960,28 L960,260 Z"></path>
      <path id="hudLine" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"
        d="M0,210 L120,185 L240,198 L360,138 L480,152 L600,96 L720,114 L840,56 L960,28"
        stroke-dasharray="1400" stroke-dashoffset="1400"></path>
    </svg>` : ''}

    <div class="content">
      <div class="card-shell" id="cardShell">
        <div class="top-meta" id="topMeta">
          <span class="badge"><span class="badge-dot"></span>${escHtml(badge)}</span>
          <span class="index-tag">#${escHtml(reelNum)}</span>
        </div>

        <h1 class="hook" id="hookEl">${hookSpans}</h1>

        <div class="accent-rule" id="accentRule"></div>

        ${reveal ? `<div class="reveal-box" id="revealBox"><p class="reveal-text">${escHtml(reveal)}</p></div>` : ''}
      </div>
    </div>

    ${handle ? `<div class="watermark" id="watermark">${escHtml(handle)}</div>` : ''}
    ${progressBar ? `<div class="progress-track"><div class="progress-fill" id="progressFill"></div></div>` : ''}
  </div>

  <script>
    (() => {
      const CFG = ${safeJson(configPayload)};
      const canvas = document.getElementById('bgCanvas');
      const ctx = canvas.getContext('2d');
      const words = Array.from(document.querySelectorAll('.hw'));
      const topMeta = document.getElementById('topMeta');
      const accentRule = document.getElementById('accentRule');
      const revealBox = document.getElementById('revealBox');
      const frameBorder = document.getElementById('frameBorder');
      const watermark = document.getElementById('watermark');
      const progressFill = document.getElementById('progressFill');
      const hudLine = document.getElementById('hudLine');
      const hudArea = document.getElementById('hudArea');
      const cardShell = document.getElementById('cardShell');

      // Highlight the last 1-2 meaningful words with accent color
      if (words.length >= 3) {
        words[words.length - 1].classList.add('accent-word');
        if (words.length >= 6) words[words.length - 2].classList.add('accent-word');
      }

      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      const easeOutCubic = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
      const easeOutBack = x => {
        const t = clamp(x, 0, 1);
        const c1 = 1.45, c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      };

      function hexToRgba(hex, alpha) {
        const h = String(hex || '#d8b26e').replace('#', '');
        const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
        const r = parseInt(full.slice(0, 2), 16) || 200;
        const g = parseInt(full.slice(2, 4), 16) || 180;
        const b = parseInt(full.slice(4, 6), 16) || 120;
        return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
      }

      function drawBackground(t) {
        const w = CFG.width, h = CFG.height;
        const p = clamp(t / CFG.duration, 0, 1);
        ctx.clearRect(0, 0, w, h);

        // Base gradient
        const grad = ctx.createLinearGradient(0, 0, w * 0.4, h);
        grad.addColorStop(0, CFG.bg1);
        grad.addColorStop(1, CFG.bg2);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Animated luminous mesh orbs (deterministic from t)
        const orbs = [
          { x: 0.22 + Math.sin(t * 0.65) * 0.14, y: 0.22 + Math.cos(t * 0.5) * 0.08, r: 0.52, a: CFG.isLight ? 0.18 : 0.28 },
          { x: 0.82 + Math.cos(t * 0.55) * 0.12, y: 0.72 + Math.sin(t * 0.6) * 0.1, r: 0.58, a: CFG.isLight ? 0.14 : 0.22 },
          { x: 0.5 + Math.sin(t * 0.4 + 1.4) * 0.2, y: 0.48 + Math.cos(t * 0.45) * 0.12, r: 0.4, a: CFG.isLight ? 0.1 : 0.14 }
        ];
        for (const o of orbs) {
          const cx = o.x * w, cy = o.y * h, rad = o.r * w;
          const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
          rg.addColorStop(0, hexToRgba(CFG.accent, o.a));
          rg.addColorStop(1, hexToRgba(CFG.accent, 0));
          ctx.fillStyle = rg;
          ctx.fillRect(0, 0, w, h);
        }

        // Theme-specific procedural motion layers
        if (CFG.theme === 'fintech-hud' || CFG.theme === 'swiss-minimal') {
          ctx.strokeStyle = CFG.isLight ? 'rgba(20,22,28,0.065)' : 'rgba(255,255,255,0.06)';
          ctx.lineWidth = Math.max(1, w / 1080);
          const step = Math.round(w / 9);
          const driftY = (t * 24) % step;
          for (let x = 0; x <= w; x += step) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
          }
          for (let y = driftY; y <= h; y += step) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
          }
        } else if (CFG.theme === 'neon-cyber') {
          // Perspective cyber floor grid
          const horizon = h * 0.62;
          ctx.strokeStyle = hexToRgba(CFG.accent, 0.26);
          ctx.lineWidth = Math.max(1.5, w / 720);
          for (let i = -8; i <= 8; i++) {
            ctx.beginPath();
            ctx.moveTo(w * 0.5 + i * (w * 0.04), horizon);
            ctx.lineTo(w * 0.5 + i * (w * 0.22), h);
            ctx.stroke();
          }
          for (let row = 0; row < 12; row++) {
            const frac = ((row / 12) + (t * 0.22)) % 1;
            const y = horizon + Math.pow(frac, 1.9) * (h - horizon);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }
        } else if (CFG.theme === 'kinetic-bold') {
          // Animated diagonal kinetic stripes
          ctx.save();
          ctx.strokeStyle = hexToRgba(CFG.accent, 0.14);
          ctx.lineWidth = Math.round(w * 0.018);
          const offset = (t * 90) % 240;
          for (let i = -h; i < w + h; i += 240) {
            ctx.beginPath();
            ctx.moveTo(i + offset, 0);
            ctx.lineTo(i + offset - h * 0.45, h);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Subtle floating dust particles (deterministic)
        ctx.fillStyle = CFG.isLight ? 'rgba(20,22,28,0.12)' : 'rgba(255,255,255,0.22)';
        for (let i = 0; i < 24; i++) {
          const seed = i * 97.13;
          const px = ((Math.sin(seed) * 0.5 + 0.5) * w + Math.sin(t * 0.6 + i) * 28 + w) % w;
          const py = (((Math.cos(seed * 1.3) * 0.5 + 0.5) * h) - t * (18 + (i % 5) * 8) + h * 4) % h;
          const pr = (1.8 + (i % 3) * 1.4) * (w / 1080);
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.fill();
        }

        // Gentle vignette
        const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, h * 0.72);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, CFG.isLight ? 'rgba(20,16,12,0.10)' : 'rgba(0,0,0,0.46)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);

        // Subtle breathing camera scale on card shell
        if (cardShell) {
          const zoom = 1 + p * 0.025;
          cardShell.style.transform = 'scale(' + zoom.toFixed(4) + ')';
        }
      }

      let currentTime = 0;
      function seekTo(sec) {
        const t = clamp(Number(sec) || 0, 0, CFG.duration);
        currentTime = t;
        const s = CFG.width / 1080;

        drawBackground(t);

        // Frame border fade
        if (frameBorder) {
          frameBorder.style.opacity = String(easeOutCubic(t / 0.7));
        }

        // Top badge
        if (topMeta) {
          const k = easeOutCubic((t - 0.12) / 0.55);
          topMeta.style.opacity = String(k);
          topMeta.style.transform = 'translateY(' + ((1 - k) * -24 * s).toFixed(2) + 'px)';
        }

        // Kinetic word-by-word hook reveal
        const hookWindow = Math.min(2.6, CFG.duration * 0.36);
        const wordStep = words.length > 1 ? hookWindow / words.length : 0.25;
        for (let i = 0; i < words.length; i++) {
          const start = 0.28 + i * wordStep;
          const k = easeOutBack((t - start) / 0.45);
          const op = easeOutCubic((t - start) / 0.32);
          words[i].style.opacity = String(op);
          words[i].style.transform = 'translateY(' + ((1 - k) * 42 * s).toFixed(2) + 'px) scale(' + (0.94 + k * 0.06).toFixed(4) + ')';
        }

        // Accent rule draw
        const ruleStart = 0.35 + hookWindow * 0.85;
        if (accentRule) {
          const k = easeOutCubic((t - ruleStart) / 0.65);
          accentRule.style.transform = 'scaleX(' + k.toFixed(4) + ')';
        }

        // Reveal card entrance
        if (revealBox) {
          const revStart = ruleStart + 0.28;
          const k = easeOutCubic((t - revStart) / 0.72);
          revealBox.style.opacity = String(k);
          revealBox.style.transform = 'translateY(' + ((1 - k) * 48 * s).toFixed(2) + 'px)';
        }

        // Fintech HUD chart draw
        if (hudLine && hudArea) {
          const chartP = easeOutCubic((t - 0.2) / Math.min(3.4, CFG.duration * 0.55));
          hudLine.setAttribute('stroke-dashoffset', String((1 - chartP) * 1400));
          hudArea.style.opacity = String(chartP * 0.85);
        }

        // Watermark
        if (watermark) {
          watermark.style.opacity = String(easeOutCubic((t - 0.4) / 0.6) * 0.78);
        }

        // Progress bar
        if (progressFill) {
          progressFill.style.transform = 'scaleX(' + clamp(t / CFG.duration, 0, 1).toFixed(4) + ')';
        }
      }

      // Register deterministic timeline for HyperFrames renderer
      const timelineApi = {
        duration: () => CFG.duration,
        totalDuration: () => CFG.duration,
        seek: t => { seekTo(t); return timelineApi; },
        totalTime: t => { if (t !== undefined) seekTo(t); return currentTime; },
        time: t => { if (t !== undefined) seekTo(t); return currentTime; },
        progress: p => { if (p !== undefined) seekTo(p * CFG.duration); return currentTime / CFG.duration; },
        pause: () => timelineApi,
        play: () => timelineApi
      };

      window.__timelines = window.__timelines || {};
      window.__timelines.reel = timelineApi;

      // Render initial frame immediately
      seekTo(0);${input.isPreview ? `

      // Interactive browser preview loop (only included in preview mode, omitted from render)
      let startTs = performance.now();
      let paused = false;
      let pauseElapsed = 0;
      const loop = now => {
        if (!paused) {
          const elapsed = ((now - startTs) / 1000) % CFG.duration;
          pauseElapsed = elapsed;
          seekTo(elapsed);
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      document.addEventListener('click', () => {
        paused = !paused;
        if (!paused) startTs = performance.now() - pauseElapsed * 1000;
      });` : ''}
    })();
  </script>
</body>
</html>`;
}
