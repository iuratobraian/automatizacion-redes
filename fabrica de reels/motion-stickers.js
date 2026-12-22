/* motion-stickers.js — Emojis animados, flechas señalando y cursor con click animado
 * para la Fábrica de Reels. Todo se dibuja en Canvas 2D de forma determinista (funciona en
 * vista previa y exportación MP4/WebM).
 */
(() => {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function hashStr(str) {
    let h = 2166136261;
    for (const c of String(str || '')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  const CATALOG = [
    { id: 'click-cursor', label: '🖱️ Cursor haciendo click', kind: 'vector', emoji: '🖱️', defaultX: 0.72, defaultY: 0.68 },
    { id: 'tap-finger', label: '👆 Dedo tocando (Tap)', kind: 'vector', emoji: '👆', defaultX: 0.68, defaultY: 0.72 },
    { id: 'arrow-right', label: '➡️ Flecha señalando derecha', kind: 'vector', emoji: '➡️', defaultX: 0.34, defaultY: 0.42 },
    { id: 'arrow-left', label: '⬅️ Flecha señalando izquierda', kind: 'vector', emoji: '⬅️', defaultX: 0.66, defaultY: 0.42 },
    { id: 'arrow-down', label: '⬇️ Flecha señalando abajo', kind: 'vector', emoji: '⬇️', defaultX: 0.5, defaultY: 0.62 },
    { id: 'arrow-up', label: '⬆️ Flecha señalando arriba', kind: 'vector', emoji: '⬆️', defaultX: 0.5, defaultY: 0.24 },
    { id: 'arrow-curved', label: '↪️ Flecha curva señalando', kind: 'vector', emoji: '↪️', defaultX: 0.32, defaultY: 0.36 },
    { id: 'highlight-circle', label: '⭕ Círculo resaltador', kind: 'vector', emoji: '⭕', defaultX: 0.5, defaultY: 0.5 },
    { id: 'fire-pulse', label: '🔥 Fuego latiendo', kind: 'emoji', emoji: '🔥', anim: 'pulse', defaultX: 0.82, defaultY: 0.22 },
    { id: 'sparkle-burst', label: '✨ Destellos girando', kind: 'emoji', emoji: '✨', anim: 'float', defaultX: 0.2, defaultY: 0.24 },
    { id: 'check-pop', label: '✅ Check rebote', kind: 'emoji', emoji: '✅', anim: 'bounce', defaultX: 0.82, defaultY: 0.58 },
    { id: 'bell-ring', label: '🔔 Campana sonando', kind: 'emoji', emoji: '🔔', anim: 'ring', defaultX: 0.82, defaultY: 0.28 },
    { id: 'heart-pop', label: '❤️ Corazón latiendo', kind: 'emoji', emoji: '❤️', anim: 'pulse', defaultX: 0.84, defaultY: 0.52 },
    { id: 'money-bounce', label: '💸 Dinero flotando', kind: 'emoji', emoji: '💸', anim: 'float', defaultX: 0.8, defaultY: 0.3 },
    { id: 'alert-shake', label: '⚠️ Alerta vibrando', kind: 'emoji', emoji: '⚠️', anim: 'shake', defaultX: 0.2, defaultY: 0.22 },
    { id: 'eyes-look', label: '👀 Ojos mirando', kind: 'emoji', emoji: '👀', anim: 'bounce', defaultX: 0.78, defaultY: 0.26 },
    { id: 'lightning-zap', label: '⚡ Rayo flash', kind: 'emoji', emoji: '⚡', anim: 'pulse', defaultX: 0.22, defaultY: 0.3 },
    { id: 'swipe-up', label: '⬆️ Deslizar arriba', kind: 'emoji', emoji: '⬆️', anim: 'float', defaultX: 0.5, defaultY: 0.78 },
    // Vectores animados nuevos
    { id: 'confetti-burst', label: '🎊 Lluvia de confeti', kind: 'vector', emoji: '🎊', defaultX: 0.5, defaultY: 0.3 },
    { id: 'hearts-rise', label: '💕 Corazones en vivo', kind: 'vector', emoji: '💕', defaultX: 0.84, defaultY: 0.7 },
    { id: 'typing-bubble', label: '💬 Escribiendo…', kind: 'vector', emoji: '💬', defaultX: 0.26, defaultY: 0.7 },
    { id: 'scribble-underline', label: '〰️ Subrayado a mano', kind: 'vector', emoji: '〰️', defaultX: 0.5, defaultY: 0.46 },
    { id: 'comic-burst', label: '💥 Estallido «WOW»', kind: 'vector', emoji: '💥', defaultX: 0.78, defaultY: 0.2 },
    // Emojis vivos (animación propia + partículas)
    { id: 'party-tada', label: '🎉 Festejo con confeti', kind: 'emoji', emoji: '🎉', anim: 'tada', defaultX: 0.82, defaultY: 0.24 },
    { id: 'mind-blown', label: '🤯 Cabeza explotando', kind: 'emoji', emoji: '🤯', anim: 'squash', defaultX: 0.2, defaultY: 0.26 },
    { id: 'laugh-wobble', label: '😂 Risa gelatina', kind: 'emoji', emoji: '😂', anim: 'wobble', defaultX: 0.8, defaultY: 0.3 },
    { id: 'hand-wave', label: '👋 Mano saludando', kind: 'emoji', emoji: '👋', anim: 'wave', defaultX: 0.2, defaultY: 0.7 },
    { id: 'coin-spin', label: '🪙 Moneda girando', kind: 'emoji', emoji: '🪙', anim: 'spin3d', defaultX: 0.8, defaultY: 0.3 },
    { id: 'hundred-stamp', label: '💯 Sello 100', kind: 'emoji', emoji: '💯', anim: 'stamp', defaultX: 0.78, defaultY: 0.6 },
    { id: 'rocket-launch', label: '🚀 Cohete despegando', kind: 'emoji', emoji: '🚀', anim: 'launch', defaultX: 0.82, defaultY: 0.66 },
    { id: 'think-tilt', label: '🤔 Pensando', kind: 'emoji', emoji: '🤔', anim: 'tilt', defaultX: 0.2, defaultY: 0.28 },
    { id: 'clap-hands', label: '👏 Aplausos', kind: 'emoji', emoji: '👏', anim: 'clap', defaultX: 0.8, defaultY: 0.62 },
    { id: 'bulb-flicker', label: '💡 Idea encendiéndose', kind: 'emoji', emoji: '💡', anim: 'flicker', defaultX: 0.8, defaultY: 0.22 },
    { id: 'star-twinkle', label: '⭐ Estrella brillando', kind: 'emoji', emoji: '⭐', anim: 'twinkle', defaultX: 0.2, defaultY: 0.22 },
    { id: 'target-hit', label: '🎯 Diana en el blanco', kind: 'emoji', emoji: '🎯', anim: 'hit', defaultX: 0.8, defaultY: 0.3 }
  ];
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
  const CONFETTI = ['#f43f5e', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#facc15'];
  const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

  const byId = Object.fromEntries(CATALOG.map(c => [c.id, c]));

  function drawClickCursor(ctx, localT, H, accent) {
    const cycle = (localT * 1.15) % 1;
    const isClick = cycle > 0.35 && cycle < 0.6;
    const clickP = isClick ? Math.sin(((cycle - 0.35) / 0.25) * Math.PI) : 0;
    const glideX = Math.sin(localT * 2.1) * H * 0.008;
    const glideY = Math.cos(localT * 1.7) * H * 0.008 - clickP * H * 0.006;
    const sc = 1 - clickP * 0.18;

    // Ondas expansivas al hacer click
    if (cycle >= 0.38) {
      const rp = clamp((cycle - 0.38) / 0.55, 0, 1);
      [0, 0.14].forEach(delay => {
        const p = clamp((rp - delay) / 0.86, 0, 1);
        if (p <= 0 || p >= 1) return;
        ctx.save();
        ctx.strokeStyle = accent || '#ffd84d';
        ctx.globalAlpha *= (1 - p) * 0.9;
        ctx.lineWidth = Math.max(2, H * 0.003 * (1 - p * 0.5));
        ctx.beginPath();
        ctx.arc(0, 0, H * (0.014 + p * 0.055), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });
    }

    // Puntero de cursor nítido
    const s = H * 0.052 * sc;
    ctx.save();
    ctx.translate(glideX, glideY);
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = H * 0.012;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, s * 1.25);
    ctx.lineTo(s * 0.34, s * 0.92);
    ctx.lineTo(s * 0.58, s * 1.38);
    ctx.lineTo(s * 0.78, s * 1.28);
    ctx.lineTo(s * 0.54, s * 0.82);
    ctx.lineTo(s * 0.98, s * 0.82);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = Math.max(2, s * 0.08);
    ctx.strokeStyle = '#0b1020';
    ctx.stroke();
    ctx.restore();
  }

  function drawTapFinger(ctx, localT, H, accent) {
    const cycle = (localT * 1.25) % 1;
    const tap = Math.sin(clamp((cycle - 0.25) / 0.4, 0, 1) * Math.PI);
    if (cycle > 0.35) {
      const p = clamp((cycle - 0.35) / 0.55, 0, 1);
      ctx.save();
      ctx.strokeStyle = accent || '#ffd84d';
      ctx.globalAlpha *= (1 - p) * 0.9;
      ctx.lineWidth = Math.max(2, H * 0.0035);
      ctx.beginPath();
      ctx.arc(0, -H * 0.015, H * (0.012 + p * 0.048), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(0, (1 - tap) * H * 0.015);
    ctx.scale(1 - tap * 0.1, 1 - tap * 0.1);
    ctx.font = `${Math.round(H * 0.085)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = H * 0.012;
    ctx.fillText('👆', 0, H * 0.01);
    ctx.restore();
  }

  function drawArrow(ctx, dir, localT, H, accent) {
    const nudge = Math.sin(localT * 6.5) * H * 0.012;
    const ang = dir === 'right' ? 0 : dir === 'down' ? Math.PI / 2 : dir === 'left' ? Math.PI : -Math.PI / 2;
    const len = H * 0.075;
    const head = H * 0.03;

    ctx.save();
    ctx.rotate(ang);
    ctx.translate(nudge, 0);
    ctx.shadowColor = accent || '#ffd84d';
    ctx.shadowBlur = H * 0.016;
    ctx.strokeStyle = accent || '#ffd84d';
    ctx.fillStyle = accent || '#ffd84d';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, H * 0.01);

    ctx.beginPath();
    ctx.moveTo(-len * 0.55, 0);
    ctx.lineTo(len * 0.42, 0);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(len * 0.58, 0);
    ctx.lineTo(len * 0.58 - head, -head * 0.72);
    ctx.lineTo(len * 0.58 - head, head * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCurvedArrow(ctx, localT, H, accent) {
    const bob = Math.sin(localT * 5.2) * H * 0.008;
    const s = H * 0.065;
    ctx.save();
    ctx.translate(0, bob);
    ctx.shadowColor = accent || '#ffd84d';
    ctx.shadowBlur = H * 0.014;
    ctx.strokeStyle = accent || '#ffd84d';
    ctx.fillStyle = accent || '#ffd84d';
    ctx.lineWidth = Math.max(4, H * 0.009);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.65, -s * 0.45);
    ctx.quadraticCurveTo(-s * 0.45, s * 0.45, s * 0.45, s * 0.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 0.68, s * 0.32);
    ctx.lineTo(s * 0.28, s * 0.06);
    ctx.lineTo(s * 0.32, s * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawHighlightCircle(ctx, localT, H, accent) {
    const pulse = 1 + Math.sin(localT * 5.5) * 0.08;
    const r = H * 0.058 * pulse;
    ctx.save();
    ctx.rotate(localT * 0.7);
    ctx.strokeStyle = accent || '#ffd84d';
    ctx.shadowColor = accent || '#ffd84d';
    ctx.shadowBlur = H * 0.015;
    ctx.lineWidth = Math.max(3, H * 0.006);
    ctx.setLineDash([H * 0.018, H * 0.01]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawConfetti(ctx, localT, H, n = 26, spread = 1) {
    const S = H * 0.16 * spread;
    for (let i = 0; i < n; i++) {
      const life = (localT * 0.9 + rnd(i, 1) * 0.6) % 1.6;
      const ang = -Math.PI / 2 + (rnd(i, 2) - 0.5) * Math.PI * 1.3;
      const v = 0.55 + rnd(i, 3) * 0.6;
      const x = Math.cos(ang) * S * v * Math.min(1, life * 2.2);
      const y = Math.sin(ang) * S * v * Math.min(1, life * 2.2) + life * life * S * 0.9;
      ctx.save();
      ctx.globalAlpha *= clamp(1.6 - life, 0, 1);
      ctx.translate(x, y); ctx.rotate(localT * (4 + rnd(i, 4) * 6) + i); ctx.scale(1, Math.cos(localT * 8 + i));
      ctx.fillStyle = CONFETTI[i % CONFETTI.length];
      ctx.fillRect(-H * 0.005, -H * 0.0028, H * 0.01, H * 0.0056);
      ctx.restore();
    }
  }
  function drawHeartsRise(ctx, localT, H) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 7; i++) {
      const life = (localT * 0.55 + i / 7) % 1;
      const x = Math.sin(life * 7 + i * 2) * H * 0.025 + (rnd(i, 5) - 0.5) * H * 0.03;
      const y = -life * H * 0.22 + H * 0.06;
      ctx.save(); ctx.globalAlpha *= clamp((1 - life) * 1.6, 0, 1) * clamp(life * 6, 0, 1);
      ctx.font = `${Math.round(H * (0.03 + rnd(i, 6) * 0.025) * (0.7 + life * 0.5))}px ${EMOJI_FONT}`;
      ctx.fillText(['❤️', '💖', '💗', '😍'][i % 4], x, y); ctx.restore();
    }
  }
  function drawTypingBubble(ctx, localT, H, accent) {
    const w = H * 0.11, h = H * 0.055;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = H * 0.012;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, h / 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-w / 2 + h * 0.2, h / 2 - h * 0.05, h * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'transparent';
    for (let i = 0; i < 3; i++) {
      const b = Math.max(0, Math.sin(localT * 7 - i * 0.9));
      ctx.fillStyle = b > 0.5 ? (accent || '#64748b') : '#94a3b8';
      ctx.beginPath(); ctx.arc((i - 1) * h * 0.42, -b * h * 0.16, h * 0.12, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  function drawScribble(ctx, localT, H, accent) {
    const w = H * 0.2, p = clamp(localT / 0.6, 0, 1);
    ctx.save();
    ctx.strokeStyle = accent || '#ffd84d'; ctx.lineWidth = Math.max(4, H * 0.007); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = accent || '#ffd84d'; ctx.shadowBlur = H * 0.01;
    ctx.beginPath();
    const N = 40;
    for (let i = 0; i <= N * p; i++) {
      const u = i / N, x = -w / 2 + u * w, y = Math.sin(u * Math.PI * 3) * H * 0.006 + (u > 0.85 ? (u - 0.85) * -H * 0.12 : 0);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke(); ctx.restore();
  }
  function drawComicBurst(ctx, localT, H, accent, label) {
    const r = H * 0.07 * (1 + Math.sin(localT * 9) * 0.04);
    ctx.save(); ctx.rotate(-0.12 + Math.sin(localT * 3) * 0.04);
    ctx.beginPath();
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, rr = i % 2 ? r * 0.68 : r; i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.8) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.8); }
    ctx.closePath();
    ctx.fillStyle = accent || '#facc15'; ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = H * 0.012; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.lineWidth = Math.max(3, H * 0.004); ctx.strokeStyle = '#111'; ctx.stroke();
    ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(H * 0.03)}px Impact,"Arial Black",sans-serif`;
    ctx.fillText(String(label || 'WOW!').slice(0, 8).toUpperCase(), 0, H * 0.002);
    ctx.restore();
  }
  // Partículas que acompañan a algunos emojis vivos
  function drawCompanion(ctx, anim, localT, H) {
    if (anim === 'tada') { ctx.save(); ctx.translate(0, -H * 0.02); drawConfetti(ctx, localT, H, 18, 0.7); ctx.restore(); }
    else if (anim === 'twinkle' || anim === 'hit') {
      for (let i = 0; i < 5; i++) {
        const a = localT * 1.8 + (i / 5) * Math.PI * 2, rr = H * (0.06 + 0.012 * Math.sin(localT * 4 + i));
        const tw = 0.5 + 0.5 * Math.sin(localT * 9 + i * 2);
        ctx.save(); ctx.globalAlpha *= tw; ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#fff7c2'; const k = H * 0.008 * (0.6 + tw);
        ctx.fillRect(-k / 2, -k * 1.6, k, k * 3.2); ctx.fillRect(-k * 1.6, -k / 2, k * 3.2, k); ctx.restore();
      }
    } else if (anim === 'launch') {
      for (let i = 0; i < 8; i++) {
        const life = (localT * 1.6 + i / 8) % 1;
        ctx.save(); ctx.globalAlpha *= (1 - life) * 0.55; ctx.fillStyle = i % 2 ? '#fb923c' : '#e5e7eb';
        ctx.beginPath(); ctx.arc(-H * 0.03 - life * H * 0.05 + (rnd(i, 7) - 0.5) * H * 0.02, H * 0.03 + life * H * 0.07, H * (0.008 + life * 0.016), 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    }
  }

  function drawSticker(ctx, stk, t, W, H, sIdx = 0, accent = '#ffd84d') {
    if (!stk || (!stk.emoji && !stk.motionPreset)) return null;
    const sStart = Number(stk.start) || 0;
    const sDur = Math.max(0.2, Number(stk.duration) || 2);
    const sEnd = sStart + sDur;
    if (t < sStart || t >= sEnd) return null;

    const localT = t - sStart;
    const inP = clamp(localT / 0.22, 0, 1);
    const outP = clamp((sEnd - t) / 0.2, 0, 1);
    const alpha = Math.min(inP, outP);
    const tx = stk.transition || 'pop';
    let sc = clamp(Number(stk.scale) || 1, 0.4, 2.5);
    let dx = 0;
    let dy = 0;
    let rot = 0;

    if (tx === 'pop') sc *= inP < 1 ? (0.4 + 0.72 * Math.sin(inP * Math.PI * 0.7)) : (outP < 1 ? 0.6 + 0.4 * outP : 1);
    else if (tx === 'zoom') sc *= Math.min(0.4 + 0.6 * inP, 0.4 + 0.6 * outP);
    else if (tx === 'slide-up') dy = (1 - inP) * H * 0.06 - (1 - outP) * H * 0.04;
    else if (tx === 'bounce') dy = -Math.abs(Math.sin(inP * Math.PI * 2)) * H * 0.025 * (1 - inP);
    else if (tx === 'spin') { rot = (1 - inP) * Math.PI * 0.75 - (1 - outP) * Math.PI * 0.5; sc *= Math.min(inP, outP); }

    const preset = stk.motionPreset ? byId[stk.motionPreset] : null;
    const anim = stk.anim || preset?.anim || '';
    if (anim === 'pulse') sc *= 1 + Math.sin(localT * 6.8) * 0.1;
    else if (anim === 'bounce') dy += -Math.abs(Math.sin(localT * 5.2)) * H * 0.015;
    else if (anim === 'float') dy += Math.sin(localT * 4.0) * H * 0.012;
    else if (anim === 'ring') rot += Math.sin(localT * 14) * 0.22;
    else if (anim === 'shake') dx += Math.sin(localT * 18) * H * 0.006;
    let sx = 1, sy = 1, pivot = 0, alphaK = 1;
    if (anim === 'tada') { const c = localT % 1.4; if (c < 0.7) { rot += Math.sin(c * 30) * 0.12 * (1 - c / 0.7); sc *= 1 + Math.sin(c / 0.7 * Math.PI) * 0.15; } }
    else if (anim === 'squash') { const c = (localT * 1.6) % 1, j = Math.sin(c * Math.PI); dy -= j * H * 0.03; sy = c < 0.12 || c > 0.88 ? 0.78 : 1 + j * 0.08; sx = 2 - sy; }
    else if (anim === 'wobble') { sx = 1 + Math.sin(localT * 11) * 0.09; sy = 1 - Math.sin(localT * 11) * 0.09; rot += Math.sin(localT * 5.5) * 0.08; }
    else if (anim === 'wave') { pivot = H * 0.035; rot += Math.sin(localT * 9) * 0.35; }
    else if (anim === 'spin3d') { sx = Math.cos(localT * 5); dy += Math.sin(localT * 2.5) * H * 0.008; }
    else if (anim === 'stamp') { const p = clamp(localT / 0.3, 0, 1); sc *= 2.2 - 1.2 * p; rot += -0.18; if (p >= 1 && localT < 0.55) dx += Math.sin(localT * 80) * H * 0.006; }
    else if (anim === 'launch') { dx += Math.sin(localT * 40) * H * 0.0025; dy -= Math.min(1, localT / 1.6) * H * 0.03; rot -= 0.6; }
    else if (anim === 'tilt') { rot += Math.sin(localT * 2.2) * 0.22; dy += Math.sin(localT * 4.4) * H * 0.004; }
    else if (anim === 'clap') sc *= 1 + Math.max(0, Math.sin(localT * 16)) * 0.14;
    else if (anim === 'flicker') alphaK = localT < 0.7 ? (Math.floor(localT * 22) % 3 ? 1 : 0.25) : 0.85 + 0.15 * Math.sin(localT * 6);
    else if (anim === 'twinkle') { rot += Math.sin(localT * 2) * 0.2; sc *= 1 + Math.sin(localT * 7) * 0.07; }
    else if (anim === 'hit') { const p = clamp(localT / 0.35, 0, 1); sc *= 1.8 - 0.8 * p; if (p >= 1) sc *= 1 + Math.max(0, Math.sin((localT - 0.35) * 18)) * 0.06 * Math.max(0, 1 - (localT - 0.35)); }

    const px = W * (Number.isFinite(Number(stk.x)) ? Number(stk.x) : (preset?.defaultX ?? 0.5)) + (Number(stk.dx) || 0);
    const py = H * (Number.isFinite(Number(stk.y)) ? Number(stk.y) : (preset?.defaultY ?? (0.26 + (sIdx % 3) * 0.1))) + (Number(stk.dy) || 0);

    const half = H * 0.095 * (Number(stk.scale) || 1) * 0.62;
    const box = { x: px - half, y: py - half, w: half * 2, h: half * 2 };

    ctx.save();
    ctx.globalAlpha = alpha * alphaK;
    ctx.translate(px + dx, py + dy + pivot);
    if (rot) ctx.rotate(rot);
    ctx.translate(0, -pivot);
    ctx.scale(sc, sc);
    if (anim && ['tada', 'twinkle', 'hit', 'launch'].includes(anim)) drawCompanion(ctx, anim, localT, H);
    if (sx !== 1 || sy !== 1) ctx.scale(Math.abs(sx) < 0.04 ? 0.04 * Math.sign(sx || 1) : sx, sy);

    const mp = stk.motionPreset || '';
    if (mp === 'click-cursor') drawClickCursor(ctx, localT, H, accent);
    else if (mp === 'tap-finger') drawTapFinger(ctx, localT, H, accent);
    else if (mp === 'arrow-right') drawArrow(ctx, 'right', localT, H, accent);
    else if (mp === 'arrow-left') drawArrow(ctx, 'left', localT, H, accent);
    else if (mp === 'arrow-down') drawArrow(ctx, 'down', localT, H, accent);
    else if (mp === 'arrow-up') drawArrow(ctx, 'up', localT, H, accent);
    else if (mp === 'arrow-curved') drawCurvedArrow(ctx, localT, H, accent);
    else if (mp === 'highlight-circle') drawHighlightCircle(ctx, localT, H, accent);
    else if (mp === 'confetti-burst') drawConfetti(ctx, localT, H, 34, 1.2);
    else if (mp === 'hearts-rise') drawHeartsRise(ctx, localT, H);
    else if (mp === 'typing-bubble') drawTypingBubble(ctx, localT, H, accent);
    else if (mp === 'scribble-underline') drawScribble(ctx, localT, H, accent);
    else if (mp === 'comic-burst') drawComicBurst(ctx, localT, H, accent, stk.text);
    else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${Math.round(H * 0.095)}px ${EMOJI_FONT}`;
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = H * 0.012;
      ctx.fillText(stk.emoji || preset?.emoji || '✨', 0, 0);
    }
    ctx.restore();
    return box;
  }

  function autoGenerateForReel(row, totalDur = 8, opts = {}) {
    if (!row) return { stickers: [], sfx: [] };
    const dur = Math.max(3, Number(totalDur) || 8);
    const uid = (p) => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const style = String(row.visualStyle || '').toLowerCase();
    const inter = String(row.interaction || '').toLowerCase();

    const styleDefaults = {
      'impacto-viral': ['fire-pulse', 'arrow-down', 'click-cursor'],
      'editorial-lujo': ['sparkle-burst', 'arrow-curved', 'highlight-circle'],
      'canva-dinamico': ['eyes-look', 'arrow-right', 'tap-finger'],
      'educativo-estructurado': ['check-pop', 'arrow-right', 'tap-finger'],
      'cine-storytelling': ['sparkle-burst', 'heart-pop', 'arrow-curved'],
      'tech-futuro': ['lightning-zap', 'arrow-right', 'click-cursor'],
      'ks-alto-impacto': ['tap-finger', 'sparkle-burst', 'click-cursor'],
      'limpio-organico': ['eyes-look', 'check-pop', 'heart-pop']
    };
    const preferred = Array.isArray(row.suggestedStickers) && row.suggestedStickers.length
      ? row.suggestedStickers
      : (styleDefaults[style] || ['fire-pulse', 'arrow-down', 'click-cursor']);
    const globalPool = CATALOG.map(x => x.id);
    const offset = hashStr(`${row.id || ''}|${row.hook || ''}`) % globalPool.length;
    const rawPool = [...preferred, ...globalPool.slice(offset), ...globalPool.slice(0, offset)]
      .filter((id, idx, arr) => byId[id] && arr.indexOf(id) === idx);

    const firstId = byId[rawPool[0]] ? rawPool[0] : 'fire-pulse';
    const secondId = byId[rawPool[1]] ? rawPool[1] : 'arrow-down';
    const ctaPresetId = /dm|palabra|click|enlace/.test(inter) ? 'click-cursor'
      : /guardar|etiquetar|encuesta|vota/.test(inter) ? 'tap-finger'
      : (byId[rawPool[2]] ? rawPool[2] : 'tap-finger');

    const p1 = byId[firstId];
    const p2 = byId[secondId];
    const p3 = byId[ctaPresetId];

    const stickers = [
      {
        id: uid('em'),
        auto: true,
        motionPreset: p1.id,
        emoji: p1.emoji,
        anim: p1.anim || 'pulse',
        start: 0.2,
        duration: Math.min(2.1, dur * 0.26),
        transition: ['pop', 'zoom', 'slide-up', 'bounce', 'spin'][Math.abs(offset) % 5],
        x: p1.defaultX ?? 0.84,
        y: Math.min(0.26, p1.defaultY ?? 0.22),
        scale: 0.92
      },
      {
        id: uid('em'),
        auto: true,
        motionPreset: p2.id,
        emoji: p2.emoji,
        anim: p2.anim || 'bounce',
        start: Math.round(dur * 0.36 * 10) / 10,
        duration: Math.min(2.1, dur * 0.26),
        transition: ['slide-up', 'bounce', 'spin', 'pop', 'zoom'][Math.abs(offset + 1) % 5],
        x: p2.defaultX ?? 0.18,
        y: Math.min(0.32, p2.defaultY ?? 0.28),
        scale: 0.94
      },
      {
        id: uid('em'),
        auto: true,
        motionPreset: p3.id,
        emoji: p3.emoji,
        anim: p3.anim || 'pulse',
        start: Math.round(Math.max(0.6, dur - 2.3) * 10) / 10,
        duration: Math.min(2.2, dur * 0.28),
        transition: ['bounce', 'spin', 'zoom', 'pop', 'slide-up'][Math.abs(offset + 2) % 5],
        x: p3.defaultX ?? 0.74,
        y: Math.max(0.7, p3.defaultY ?? 0.74),
        scale: 1.0
      }
    ];

    const sfxPool = Array.isArray(row.suggestedSfx) && row.suggestedSfx.length
      ? row.suggestedSfx
      : ['pop-triple', 'whoosh-fast', 'mouse-click'];
    const sfx = [
      { id: uid('sfx'), auto: true, preset: sfxPool[0] || 'pop-triple', time: 0.2 },
      { id: uid('sfx'), auto: true, preset: sfxPool[1] || 'whoosh-fast', time: Math.round(dur * 0.36 * 10) / 10 },
      { id: uid('sfx'), auto: true, preset: ctaPresetId === 'click-cursor' ? 'mouse-click' : (sfxPool[2] || 'ui-click'), time: Math.round(Math.max(0.6, dur - 2.0) * 10) / 10 }
    ];
    row.cfg ??= {};
    if (opts.replaceAuto) {
      const manualStickers = (row.cfg.stickers || []).filter(x => !x.auto);
      const manualSfx = (row.cfg.customSfx || []).filter(x => !x.auto);
      row.cfg.stickers = [...manualStickers, ...stickers];
      row.cfg.customSfx = [...manualSfx, ...sfx];
    } else {
      row.cfg.stickers = stickers;
      row.cfg.customSfx = [...(row.cfg.customSfx || []), ...sfx];
    }
    return { stickers, sfx };
  }

  window.MotionStickers = Object.freeze({
    CATALOG,
    byId,
    drawSticker,
    autoGenerateForReel
  });
})();
