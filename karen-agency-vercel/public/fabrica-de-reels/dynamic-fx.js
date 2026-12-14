/* Motion widgets compartidos por la copia pública de la Fábrica. */
(() => {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const font = '800 18px system-ui,sans-serif';
  const emojiFont = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  const catalog = [
    ['emoji-3d-reaction', '🤩', '¡MIRÁ ESTO!', 'ATENCIÓN', 2.8],
    ['emoji-3d-orbit', '🚀', 'NUEVA OPORTUNIDAD', 'EN MARCHA', 3.4],
    ['glass-metric', '📊', 'EL DATO CLAVE', 'ATENCIÓN', 3.8],
    ['chat-stack-pro', '💬', '¿Cómo funciona?', 'NUEVO DM', 4.2]
    ,['social-proof-card', '❤️', 'sofi.m · comentó tu reel', 'POTENCIAL CLIENTE', 3.8]
    ,['dm-conversation', '📩', 'Nuevo mensaje directo', 'NUEVO DM', 4.4]
    ,['magnifier-alert', '🔎', 'ENCONTRADO', 'REVISÁ ESTO', 3.2]
    ,['reaction-burst', '🔥', 'ESTO GENERA INTERÉS', 'ATENCIÓN', 3.1]
  ];
  const byId = Object.fromEntries(catalog.map(x => [x[0], x]));
  function createEffect(preset, o = {}) {
    const p = byId[preset] || catalog[0];
    return { id: o.id || `fx_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, preset: p[0], start: Number(o.start) || .4, duration: Number(o.duration) || p[4], x: Number.isFinite(Number(o.x)) ? Number(o.x) : .5, y: Number.isFinite(Number(o.y)) ? Number(o.y) : .34, dx: Number(o.dx) || 0, dy: Number(o.dy) || 0, scale: Number(o.scale) || .9, title: o.title || p[2], subtitle: o.subtitle || '', value: o.value || p[1], badge: o.badge || p[3], theme: o.theme || 'dark', auto: Boolean(o.auto) };
  }
  function draw(ctx, fx, t, W = 540, H = 960, accent = '#8b5cf6') {
    if (!fx || !fx.preset) return null;
    const p = byId[fx.preset] || catalog[0], start = Number(fx.start) || 0, dur = Math.max(.4, Number(fx.duration) || p[4]), end = start + dur;
    if (t < start || t >= end) return null;
    const lp = t - start, a = Math.min(ease(lp / .36) * 2.2, clamp((end - t) / .26, 0, 1));
    const px = W * (Number(fx.x) || .5) + (Number(fx.dx) || 0), py = H * (Number(fx.y) || .34) + (Number(fx.dy) || 0), sc = (W / 540) * (Number(fx.scale) || .9) * (.82 + .18 * ease(lp / .36));
    ctx.save(); ctx.globalAlpha = a; ctx.translate(px, py); ctx.scale(sc, sc);
    if (fx.preset.startsWith('emoji-3d') || fx.preset === 'reaction-burst') {
      const orbit = fx.preset.endsWith('orbit'), bob = Math.sin(lp * 4) * 7;
      ctx.save(); ctx.translate(0, bob); if (orbit) { ctx.strokeStyle = `${accent}aa`; ctx.lineWidth = 4; ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.ellipse(0, 0, 125, 48, -.15, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
      ctx.shadowColor = `${accent}aa`; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12; const g = ctx.createRadialGradient(-26, -30, 5, 0, 0, 80); g.addColorStop(0, '#fff'); g.addColorStop(.25, '#fff1b8'); g.addColorStop(.6, accent); g.addColorStop(1, '#6d28d9'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 76, 0, Math.PI * 2); ctx.fill(); ctx.shadowColor = 'transparent'; ctx.font = `${orbit ? 92 : 86}px ${emojiFont}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(fx.value || p[1]).slice(0, 2), 0, 4); ctx.restore();
      ctx.restore(); return { x: px - 120 * sc, y: py - 120 * sc, w: 240 * sc, h: 240 * sc };
    }
    const w = 410, h = fx.preset === 'chat-stack-pro' ? 220 : 190, x = -w / 2, y = -h / 2;
    ctx.fillStyle = 'rgba(15,23,42,.92)'; ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 10; ctx.beginPath(); ctx.roundRect(x, y, w, h, 24); ctx.fill(); ctx.shadowColor = 'transparent'; ctx.strokeStyle = `${accent}bb`; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = font; ctx.textAlign = 'left'; ctx.fillText(String(fx.title || p[2]).slice(0, 28), x + 22, y + 34);
    if (fx.preset === 'glass-metric') { ctx.fillStyle = accent; ctx.font = '900 54px system-ui,sans-serif'; ctx.fillText(String(fx.value || '+68%'), x + 22, y + 105); ctx.fillStyle = '#cbd5e1'; ctx.font = '600 14px system-ui,sans-serif'; ctx.fillText(String(fx.subtitle || 'Una señal que importa').slice(0, 38), x + 22, y + 140); }
    else { ['💬', '✅'].forEach((em, i) => { const yy = y + 72 + i * 58; ctx.fillStyle = i ? '#22c55e' : '#38bdf8'; ctx.beginPath(); ctx.roundRect(x + 20, yy, w - 40, 42, 14); ctx.fill(); ctx.font = `22px ${emojiFont}`; ctx.fillStyle = '#fff'; ctx.fillText(em, x + 34, yy + 28); ctx.font = '700 14px system-ui,sans-serif'; ctx.fillText(String(i ? fx.value || 'QUIERO INFO' : fx.subtitle || 'Te explico rápido').slice(0, 27), x + 70, yy + 27); }); }
    ctx.restore(); return { x: px - w * sc / 2, y: py - h * sc / 2, w: w * sc, h: h * sc };
  }
  function autoGenerateForReel(row, totalDur = 8, opts = {}) {
    if (!row) return { effects: [], sfx: [] }; row.cfg ??= {};
    const d = Math.max(3, Number(totalDur) || 8), manual = (row.cfg.dynamicFx || []).filter(x => !x.auto);
    const effects = d > 18 ? [createEffect('glass-metric', { auto: true, start: d * .3, duration: Math.min(4, d * .18), value: row.value || '+68%' }), createEffect('emoji-3d-orbit', { auto: true, start: Math.max(d - 4, d * .72), duration: 3.2, value: '🚀', title: 'PASO SIGUIENTE' })] : [createEffect('emoji-3d-reaction', { auto: true, start: d * .35, duration: 2.8 })];
    row.cfg.dynamicFx = opts.replaceAuto ? manual.concat(effects) : effects; return { effects, sfx: [] };
  }
  window.DynamicFX = Object.freeze({ CATALOG: catalog.map(x => ({ id: x[0], icon: x[1], label: x[2], defaultDur: x[4] })), byId, createEffect, draw, autoGenerateForReel });
})();
