/**
 * Motor de ESCENAS para HyperFrames (9:16).
 *
 * El reel se escribe como una página web determinista: cada escena es un bloque
 * (título, contador, tarjeta, pasos, sello, antes/después, llamado a la acción)
 * que entra y sale con movimiento, con subtítulos palabra a palabra.
 * `window.__timelines.reel.seek(t)` dibuja cualquier instante, por eso HyperFrames
 * puede convertirlo en MP4 cuadro por cuadro, sin generadores de video con IA ni créditos.
 *
 * Funciona en Node (render MP4) y en el navegador (vista previa con iframe srcdoc).
 */

export const SCENE_BRANDS = {
  crema: { id: 'crema', label: 'Crema & Coral', bg: '#f6eee3', bg2: '#efe2d1', ink: '#1f1a16', soft: '#6b5f55', accent: '#e8743b', good: '#2f9e5f', bad: '#d6453d', card: '#ffffff', dark: false, head: '"Playfair Display", Georgia, serif', body: '"Plus Jakarta Sans", system-ui, sans-serif' },
  noche: { id: 'noche', label: 'Noche & Turquesa', bg: '#0c1118', bg2: '#141c28', ink: '#f4f7fb', soft: '#9aa7b8', accent: '#35e0c2', good: '#35e0c2', bad: '#ff6b6b', card: '#18212e', dark: true, head: '"Space Grotesk", system-ui, sans-serif', body: '"Plus Jakarta Sans", system-ui, sans-serif' },
  sol: { id: 'sol', label: 'Sol & Negro', bg: '#ffd84a', bg2: '#ffc700', ink: '#14110c', soft: '#4a4028', accent: '#14110c', good: '#0f8a4f', bad: '#c62828', card: '#fffbea', dark: false, head: '"Syne", "Montserrat", sans-serif', body: '"Plus Jakarta Sans", system-ui, sans-serif' },
  rosa: { id: 'rosa', label: 'Rosa & Fucsia', bg: '#fdeef0', bg2: '#f8d9df', ink: '#2a1620', soft: '#7d5a68', accent: '#d6246e', good: '#2f9e75', bad: '#d6453d', card: '#ffffff', dark: false, head: '"Cormorant Garamond", Georgia, serif', body: '"Plus Jakarta Sans", system-ui, sans-serif' },
  oceano: { id: 'oceano', label: 'Océano & Cielo', bg: '#0b2545', bg2: '#13315c', ink: '#f2f7ff', soft: '#a9bcd6', accent: '#59b4ff', good: '#4cd6a0', bad: '#ff7a7a', card: '#16355f', dark: true, head: '"Sora", system-ui, sans-serif', body: '"Plus Jakarta Sans", system-ui, sans-serif' }
};

export function resolveBrand(input = {}) {
  const base = { ...(SCENE_BRANDS[input.brandId] || SCENE_BRANDS.crema) };
  const b = input.brand && typeof input.brand === 'object' ? input.brand : {};
  const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : null);
  if (hex(b.accent)) base.accent = b.accent;
  if (hex(b.bg)) base.bg = b.bg;
  if (hex(b.ink)) base.ink = b.ink;
  return base;
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeJson = o => JSON.stringify(o).replace(/<\//g, '<\\/').replace(/[\u2028\u2029]/g, ' ');

function fontLinks() {
  const fams = ['Playfair+Display:ital,wght@0,700;0,800;1,700', 'Plus+Jakarta+Sans:wght@500;700;800', 'Space+Grotesk:wght@500;700', 'Syne:wght@700;800', 'Cormorant+Garamond:ital,wght@0,600;1,600', 'Sora:wght@600;800'];
  return `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?${fams.map(f => `family=${f}`).join('&')}&display=swap" rel="stylesheet">`;
}

export function sceneTotalDuration(scenes) {
  return scenes.reduce((a, s) => a + Math.max(1.2, Number(s.dur) || 3), 0);
}

/** @param {{scenes:any[], brandId?:string, brand?:object, handle?:string, width?:number, height?:number, isPreview?:boolean, progressBar?:boolean}} input */
export function buildSceneReelHtml(input = {}) {
  const width = Math.max(360, Math.min(2160, Number(input.width) || 1080));
  const height = Math.max(640, Math.min(3840, Number(input.height) || 1920));
  const brand = resolveBrand(input);
  const scenes = (Array.isArray(input.scenes) ? input.scenes : []).slice(0, 14).map(s => ({
    type: String(s.type || 'title'),
    dur: Math.max(1.2, Math.min(9, Number(s.dur) || 3)),
    caption: String(s.caption || '').slice(0, 140),
    emoji: s.emoji ? String(s.emoji).slice(0, 8) : '',
    data: s.data && typeof s.data === 'object' ? s.data : {}
  }));
  if (!scenes.length) scenes.push({ type: 'title', dur: 3, caption: '', emoji: '✨', data: { lines: ['Tu reel animado'], accent: 'animado' } });
  const duration = sceneTotalDuration(scenes);
  const handle = String(input.handle || '').slice(0, 40);
  const cfg = { width, height, duration, brand, scenes, handle, progress: input.progressBar !== false };

  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=${width}, initial-scale=1">
<title>Reel animado · HyperFrames</title>
${fontLinks()}
<style>
:root{--w:${width}px;--h:${height}px;--s:${width / 1080};--bg:${brand.bg};--bg2:${brand.bg2};--ink:${brand.ink};--soft:${brand.soft};--accent:${brand.accent};--good:${brand.good};--bad:${brand.bad};--card:${brand.card};--head:${brand.head};--body:${brand.body}}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:var(--w);height:var(--h);overflow:hidden;background:var(--bg);color:var(--ink);font-family:var(--body)}
#stage{position:relative;width:var(--w);height:var(--h);overflow:hidden;background:linear-gradient(160deg,var(--bg),var(--bg2))}
.dots{position:absolute;inset:0;background-image:radial-gradient(${brand.dark ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.07)'} calc(2px*var(--s)),transparent calc(2.5px*var(--s)));background-size:calc(34px*var(--s)) calc(34px*var(--s))}
.blob{position:absolute;border-radius:50%;filter:blur(calc(70px*var(--s)));opacity:.5;background:var(--accent)}
.scene{position:absolute;left:0;right:0;top:0;bottom:0;display:none}
.zone{position:absolute;left:calc(70px*var(--s));right:calc(70px*var(--s));top:calc(190px*var(--s));height:calc(1130px*var(--s));display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(34px*var(--s))}
.card{background:var(--card);border-radius:calc(46px*var(--s));box-shadow:0 calc(26px*var(--s)) calc(70px*var(--s)) rgba(0,0,0,${brand.dark ? '.45' : '.14'});padding:calc(44px*var(--s));width:100%}
.hdr{display:flex;align-items:center;gap:calc(14px*var(--s));margin-bottom:calc(34px*var(--s));font-weight:800;font-size:calc(48px*var(--s))}
.dot3{display:flex;gap:calc(9px*var(--s))}.dot3 i{width:calc(16px*var(--s));height:calc(16px*var(--s));border-radius:50%;background:rgba(127,127,127,.35);display:block}
.row{display:flex;align-items:center;gap:calc(24px*var(--s));padding:calc(24px*var(--s)) calc(26px*var(--s));border-radius:calc(28px*var(--s));background:${brand.dark ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.045)'};margin-top:calc(18px*var(--s));font-weight:700;font-size:calc(54px*var(--s));line-height:1.18}
.badge{flex:0 0 auto;width:calc(78px*var(--s));height:calc(78px*var(--s));border-radius:calc(22px*var(--s));display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:calc(44px*var(--s))}
.bad .badge{background:var(--bad)}.good .badge{background:var(--good)}.num .badge{background:var(--accent);color:${brand.accent === '#14110c' ? '#fff' : '#fff'}}
.ttl{font-family:var(--head);font-weight:800;text-align:center;line-height:1.04;letter-spacing:-.02em}
.ttl em{font-style:italic;color:var(--accent)}
.sub{position:absolute;left:calc(60px*var(--s));right:calc(60px*var(--s));bottom:calc(250px*var(--s));text-align:center;font-weight:800;font-size:calc(66px*var(--s));line-height:1.12;min-height:calc(150px*var(--s))}
.sub span{display:inline-block;margin:0 calc(9px*var(--s));transition:none}
.pill{display:inline-block;background:var(--accent);color:#fff;border-radius:calc(26px*var(--s));padding:calc(6px*var(--s)) calc(22px*var(--s))}
.emoji{position:absolute;top:calc(-46px*var(--s));right:calc(-8px*var(--s));font-size:calc(120px*var(--s));filter:drop-shadow(0 calc(12px*var(--s)) calc(14px*var(--s)) rgba(0,0,0,.25))}
.big{font-family:var(--head);font-weight:800;line-height:.95;letter-spacing:-.03em}
.lbl{font-weight:800;color:var(--soft);font-size:calc(34px*var(--s));letter-spacing:.05em;text-transform:uppercase;white-space:nowrap}
.stamp{border:calc(14px*var(--s)) solid var(--good);color:var(--good);border-radius:calc(30px*var(--s));padding:calc(10px*var(--s)) calc(60px*var(--s));font-family:var(--head);font-weight:800;font-size:calc(230px*var(--s));text-transform:uppercase;letter-spacing:.02em;background:${brand.dark ? 'rgba(53,224,194,.08)' : 'rgba(47,158,95,.07)'}}
.chip{display:inline-flex;align-items:center;gap:calc(16px*var(--s));background:var(--card);border-radius:calc(30px*var(--s));padding:calc(20px*var(--s)) calc(34px*var(--s));box-shadow:0 calc(12px*var(--s)) calc(34px*var(--s)) rgba(0,0,0,.14);font-weight:800;font-size:calc(60px*var(--s))}
.kw{background:var(--accent);color:#fff;font-family:var(--head);font-weight:800;font-size:calc(170px*var(--s));border-radius:calc(44px*var(--s));padding:calc(14px*var(--s)) calc(70px*var(--s));letter-spacing:.02em;box-shadow:0 calc(24px*var(--s)) calc(60px*var(--s)) rgba(0,0,0,.28)}
.bubble{display:flex;align-items:center;gap:calc(20px*var(--s));background:var(--card);border-radius:calc(60px*var(--s));padding:calc(22px*var(--s)) calc(40px*var(--s));font-weight:700;font-size:calc(46px*var(--s));box-shadow:0 calc(14px*var(--s)) calc(36px*var(--s)) rgba(0,0,0,.18)}
.av{width:calc(70px*var(--s));height:calc(70px*var(--s));border-radius:50%;background:var(--accent);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800}
.vs{display:flex;gap:calc(26px*var(--s));width:100%}.vs .card{padding:calc(34px*var(--s))}.vs .row{font-size:calc(38px*var(--s));margin-top:calc(14px*var(--s));padding:calc(20px*var(--s))}
.wm{position:absolute;left:0;right:0;bottom:calc(110px*var(--s));text-align:center;font-weight:800;font-size:calc(34px*var(--s));color:var(--soft);letter-spacing:.04em}
.pg{position:absolute;left:calc(60px*var(--s));right:calc(60px*var(--s));bottom:calc(60px*var(--s));height:calc(8px*var(--s));border-radius:9px;background:rgba(127,127,127,.25);overflow:hidden}
.pg i{display:block;height:100%;width:100%;background:var(--accent);transform-origin:left;transform:scaleX(0)}
</style></head>
<body><div id="stage" data-composition-id="reel" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}"><div class="dots"></div>
<div class="blob" id="b1" style="width:calc(620px*var(--s));height:calc(620px*var(--s));left:calc(-200px*var(--s));top:calc(120px*var(--s))"></div>
<div class="blob" id="b2" style="width:calc(520px*var(--s));height:calc(520px*var(--s));right:calc(-220px*var(--s));bottom:calc(380px*var(--s));opacity:.32"></div>
<div id="scenes"></div><div class="sub" id="sub"></div>
${handle ? `<div class="wm">${esc(handle)}</div>` : ''}${cfg.progress ? '<div class="pg"><i id="pg"></i></div>' : ''}
</div>
<script>
(() => {
const CFG = ${safeJson(cfg)};
const S = CFG.width / 1080;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const eo3 = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const eb = x => { const p = clamp(x, 0, 1) - 1, k = 1.70158; return 1 + p * p * ((k + 1) * p + k); };
const px = n => (n * S).toFixed(1) + 'px';
const fmt = n => Math.round(n).toLocaleString('es-AR');
const mk = (cls, html, style) => { const d = document.createElement('div'); if (cls) d.className = cls; if (html != null) d.innerHTML = html; if (style) d.style.cssText = style; return d; };
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const host = document.getElementById('scenes');
const subEl = document.getElementById('sub');
const pgEl = document.getElementById('pg');
const b1 = document.getElementById('b1'), b2 = document.getElementById('b2');
const pop = (el, p, y = 40) => { const e = eo3(p); el.style.opacity = String(clamp(p * 2.2, 0, 1)); el.style.transform = 'translateY(' + (y * (1 - e) * S).toFixed(1) + 'px) scale(' + (0.9 + 0.1 * eb(p)).toFixed(3) + ')'; };

/* ---- Constructores de escena: devuelven { el, update(lt, dur) } ---- */
const B = {
  title(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const lines = (d.lines || ['']).slice(0, 5);
    const maxC = Math.max(...lines.map(l => l.length), 6);
    const size = Math.min(150, 1000 / (maxC * 0.5));
    const rows = lines.map(l => {
      const html = d.accent && l.includes(d.accent) ? esc(l).replace(esc(d.accent), '<em>' + esc(d.accent) + '</em>') : esc(l);
      const r = mk('ttl', html, 'font-size:' + px(size) + ';opacity:0'); z.appendChild(r); return r;
    });
    const em = emoji ? mk('', emoji, 'font-size:' + px(170) + ';opacity:0') : null; if (em) z.appendChild(em);
    return { el, update(lt) {
      rows.forEach((r, i) => pop(r, (lt - 0.12 - i * 0.16) / 0.45, 60));
      if (em) { const p = clamp((lt - 0.3 - rows.length * 0.12) / 0.5, 0, 1); em.style.opacity = String(p); em.style.transform = 'translateY(' + (Math.sin(lt * 3.4) * 14 * S).toFixed(1) + 'px) rotate(' + (Math.sin(lt * 2.2) * 0.12).toFixed(3) + 'rad) scale(' + (0.4 + 0.6 * eb(p)).toFixed(3) + ')'; }
    } };
  },
  counter(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const cards = (d.cards && d.cards.length ? d.cards : [{ label: d.label, from: d.from || 0, to: d.to || 0, prefix: d.prefix, suffix: d.suffix }]).slice(0, 2);
    const wrap = mk('', null, 'display:flex;gap:' + px(26) + ';width:100%');
    const nodes = cards.map(c => {
      const card = mk('card', null, 'flex:1;text-align:center;opacity:0');
      const lab = mk('lbl', esc(c.label || '')); const num = mk('big', '0', 'font-size:' + px(cards.length > 1 ? 190 : 330) + ';margin-top:' + px(10) + ';color:' + (c.tone === 'bad' ? 'var(--bad)' : c.tone === 'good' ? 'var(--good)' : 'var(--ink)'));
      card.append(lab, num); wrap.appendChild(card); return { c, card, num };
    });
    z.appendChild(wrap);
    if (d.note) z.appendChild(mk('ttl', esc(d.note), 'font-size:' + px(52) + ';color:var(--soft);font-weight:700'));
    if (emoji) { const e = mk('emoji', emoji); nodes[0].card.style.position = 'relative'; nodes[0].card.appendChild(e); }
    return { el, update(lt, dur) {
      nodes.forEach((n, i) => {
        pop(n.card, (lt - 0.1 - i * 0.18) / 0.5, 50);
        const p = eo3((lt - 0.35 - i * 0.18) / Math.max(0.8, dur * 0.6));
        const v = (n.c.from || 0) + ((n.c.to || 0) - (n.c.from || 0)) * p;
        n.num.textContent = (n.c.prefix || '') + fmt(v) + (n.c.suffix || '');
      });
    } };
  },
  list(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const tone = d.tone === 'good' ? 'good' : 'bad';
    const card = mk('card', null, 'opacity:0;position:relative');
    card.appendChild(mk('hdr', '<div class="dot3"><i></i><i></i><i></i></div><span>' + esc(d.title || '') + '</span>'));
    const rows = (d.items || []).slice(0, 5).map(t => { const r = mk('row ' + tone, '<div class="badge">' + (tone === 'good' ? '✓' : '✕') + '</div><div>' + esc(t) + '</div>', 'opacity:0'); card.appendChild(r); return r; });
    if (emoji) card.appendChild(mk('emoji', emoji));
    z.appendChild(card);
    return { el, update(lt, dur) {
      pop(card, (lt - 0.05) / 0.5, 50);
      const step = Math.min(0.75, (dur - 1.2) / Math.max(1, rows.length));
      rows.forEach((r, i) => { const p = (lt - 0.6 - i * step) / 0.4; r.style.opacity = String(clamp(p * 2, 0, 1)); r.style.transform = 'translateX(' + ((1 - eo3(p)) * -80 * S).toFixed(1) + 'px)'; });
    } };
  },
  steps(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    if (d.title) z.appendChild(mk('ttl', esc(d.title), 'font-size:' + px(86) + ';opacity:0'));
    const head = z.firstChild && d.title ? z.firstChild : null;
    const items = (d.items || []).slice(0, 5).map((t, i) => { const c = mk('chip', '<div class="badge" style="background:var(--accent);color:#fff">' + (i + 1) + '</div><span>' + esc(t) + '</span>', 'opacity:0;align-self:' + (i % 2 ? 'flex-end' : 'flex-start')); z.appendChild(c); return c; });
    const em = emoji ? mk('', emoji, 'font-size:' + px(150) + ';opacity:0') : null; if (em) z.appendChild(em);
    return { el, update(lt, dur) {
      if (head) pop(head, (lt - 0.05) / 0.5, 40);
      const step = Math.min(0.8, (dur - 1.0) / Math.max(1, items.length));
      items.forEach((c, i) => { const p = (lt - 0.5 - i * step) / 0.45; pop(c, p, 70); if (p > 0) c.style.transform += ' rotate(' + (Math.sin(clamp(p, 0, 1) * Math.PI) * (i % 2 ? 0.03 : -0.03)).toFixed(3) + 'rad)'; });
      if (em) { const p = clamp((lt - 0.8) / 0.5, 0, 1); em.style.opacity = String(p); em.style.transform = 'translateY(' + (Math.sin(lt * 3.2) * 12 * S).toFixed(1) + 'px) scale(' + (0.4 + 0.6 * eb(p)).toFixed(3) + ')'; }
    } };
  },
  stamp(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const stText = String(d.text || 'LISTO'); const s = mk('stamp', esc(stText), 'opacity:0;transform-origin:center;font-size:' + px(Math.min(230, 880 / (stText.length * 0.66))));
    const sub = d.sub ? mk('ttl', esc(d.sub), 'font-size:' + px(64) + ';opacity:0;margin-top:' + px(20)) : null;
    z.appendChild(s); if (sub) z.appendChild(sub);
    if (emoji) z.appendChild(mk('', emoji, 'font-size:' + px(140)));
    return { el, update(lt) {
      const p = clamp((lt - 0.15) / 0.28, 0, 1);
      const shake = lt > 0.43 && lt < 0.7 ? Math.sin(lt * 90) * 10 * (0.7 - lt) * S : 0;
      s.style.opacity = String(clamp(p * 3, 0, 1));
      s.style.transform = 'translateX(' + shake.toFixed(1) + 'px) rotate(-7deg) scale(' + (2.6 - 1.6 * eo3(p)).toFixed(3) + ')';
      if (sub) pop(sub, (lt - 0.7) / 0.5, 30);
    } };
  },
  versus(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const row = mk('vs'); z.appendChild(row);
    const mkCard = (side, tone) => { const c = mk('card', null, 'flex:1;opacity:0'); c.appendChild(mk('hdr', esc(side.title || ''), 'font-size:' + px(46) + ';color:' + (tone === 'bad' ? 'var(--bad)' : 'var(--good)'))); const rows = (side.items || []).slice(0, 4).map(t => { const r = mk('row ' + tone, '<div class="badge" style="width:' + px(52) + ';height:' + px(52) + ';font-size:' + px(30) + '">' + (tone === 'bad' ? '✕' : '✓') + '</div><div>' + esc(t) + '</div>', 'opacity:0'); c.appendChild(r); return r; }); row.appendChild(c); return { c, rows }; };
    const L = mkCard(d.left || {}, 'bad'), R = mkCard(d.right || {}, 'good');
    return { el, update(lt, dur) {
      [L, R].forEach((side, k) => { pop(side.c, (lt - 0.1 - k * 0.5) / 0.5, 60); side.rows.forEach((r, i) => { const p = (lt - 0.6 - k * 0.5 - i * 0.28) / 0.35; r.style.opacity = String(clamp(p * 2, 0, 1)); r.style.transform = 'translateY(' + ((1 - eo3(p)) * 30 * S).toFixed(1) + 'px)'; }); });
    } };
  },
  cta(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const a = mk('ttl', esc(d.line || 'Comentá'), 'font-size:' + px(120) + ';opacity:0');
    const k = mk('kw', esc(String(d.keyword || 'GUIA').toUpperCase()), 'opacity:0');
    const b = mk('bubble', '<div class="av">' + esc((d.user || 'tú')[0].toUpperCase()) + '</div><span></span>', 'opacity:0;align-self:flex-start');
    const after = mk('ttl', esc(d.after || ''), 'font-size:' + px(64) + ';opacity:0;color:var(--soft);font-weight:700');
    z.append(a, k, b, after);
    if (emoji) z.appendChild(mk('', emoji, 'font-size:' + px(130)));
    const kwText = String(d.keyword || 'GUIA').toUpperCase();
    return { el, update(lt) {
      pop(a, (lt - 0.05) / 0.45, 50);
      const p = clamp((lt - 0.4) / 0.4, 0, 1);
      k.style.opacity = String(clamp(p * 2, 0, 1)); k.style.transform = 'scale(' + (0.4 + 0.6 * eb(p) + Math.sin(lt * 6) * 0.025 * (lt > 0.9 ? 1 : 0)).toFixed(3) + ')';
      pop(b, (lt - 1.0) / 0.4, 40);
      const n = clamp(Math.floor((lt - 1.3) / 0.09), 0, kwText.length);
      b.lastChild.textContent = kwText.slice(0, n) + (n < kwText.length && lt > 1.3 ? '▍' : '');
      pop(after, (lt - 1.8) / 0.5, 30);
    } };
  }
};

/* ---- Armado de escenas ---- */
let acc = 0;
const built = CFG.scenes.map(s => {
  const fn = B[s.type] || B.title; const o = fn(s.data || {}, s.emoji); host.appendChild(o.el);
  const r = { s, start: acc, end: acc + s.dur, o, words: (s.caption || '').split(/\\s+/).filter(Boolean) }; acc += s.dur; return r;
});

function drawSub(sc, lt) {
  if (!sc.words.length) { subEl.innerHTML = ''; return; }
  const total = Math.max(0.8, sc.s.dur - 0.6);
  const idx = clamp(Math.floor(((lt - 0.2) / total) * sc.words.length), -1, sc.words.length - 1);
  if (idx < 0) { subEl.innerHTML = ''; return; }
  const chunk = Math.floor(idx / 4), from = chunk * 4, to = Math.min(sc.words.length, from + 4);
  let html = '';
  for (let i = from; i < to; i++) {
    const cur = i === idx, past = i < idx;
    html += '<span' + (cur ? ' class="pill"' : '') + ' style="opacity:' + (past || cur ? 1 : 0.22) + (cur ? '' : '') + '">' + esc(sc.words[i]) + '</span>';
  }
  subEl.innerHTML = html;
}

function seekTo(t) {
  t = clamp(t, 0, CFG.duration - 0.001);
  b1.style.transform = 'translate(' + (Math.sin(t * 0.5) * 80 * S).toFixed(1) + 'px,' + (Math.cos(t * 0.4) * 60 * S).toFixed(1) + 'px)';
  b2.style.transform = 'translate(' + (Math.cos(t * 0.45) * -70 * S).toFixed(1) + 'px,' + (Math.sin(t * 0.35) * 50 * S).toFixed(1) + 'px)';
  let active = built[built.length - 1];
  for (const b of built) { if (t >= b.start && t < b.end) { active = b; break; } }
  built.forEach(b => { b.o.el.style.display = b === active ? 'block' : 'none'; });
  const lt = t - active.start, dur = active.s.dur;
  active.o.update(lt, dur);
  const inP = clamp(lt / 0.35, 0, 1), outP = clamp((dur - lt) / 0.3, 0, 1);
  active.o.el.style.opacity = String(Math.min(inP * 1.5, outP));
  active.o.el.style.transform = 'scale(' + (outP < 1 ? 1 + (1 - outP) * 0.05 : 1).toFixed(3) + ')';
  drawSub(active, lt);
  if (pgEl) pgEl.style.transform = 'scaleX(' + clamp(t / CFG.duration, 0, 1).toFixed(4) + ')';
}

const api = {
  duration: () => CFG.duration, totalDuration: () => CFG.duration,
  seek: t => { seekTo(t); return api; }, totalTime: t => { if (t !== undefined) seekTo(t); return 0; },
  time: t => { if (t !== undefined) seekTo(t); return 0; }, progress: p => { if (p !== undefined) seekTo(p * CFG.duration); return 0; },
  pause: () => api, play: () => api
};
window.__timelines = window.__timelines || {}; window.__timelines.reel = api;
seekTo(0);
${input.isPreview ? `
let t0 = performance.now(), paused = false, held = 0;
const loop = now => { if (!paused) { held = ((now - t0) / 1000) % CFG.duration; seekTo(held); } requestAnimationFrame(loop); };
requestAnimationFrame(loop);
document.addEventListener('click', () => { paused = !paused; if (!paused) t0 = performance.now() - held * 1000; });` : ''}
})();
</script></body></html>`;
}
