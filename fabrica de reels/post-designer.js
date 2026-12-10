/* Diseñador de PUBLICACIONES para Motion Studio.
 *
 * Dibuja, con Canvas 2D y sin servidor, las láminas de:
 *   - carrusel / publicación de feed  (1080 × 1350, 4:5)
 *   - historias en cadena             (1080 × 1920, 9:16)
 * con la misma identidad visual que los reels animados (crema/coral, noche, etc.).
 *
 * API:  PostDesigner.render(item, { format, brandId, handle, index, total }) -> canvas
 *       PostDesigner.renderAll(items, opts) -> canvas[]
 *       PostDesigner.zip(files)  -> Blob  (ZIP sin compresión, para descargar todo junto)
 */
(() => {
  const BRANDS = {
    crema: { bg: '#f6eee3', bg2: '#efe2d1', ink: '#1f1a16', soft: '#6b5f55', accent: '#e8743b', good: '#2f9e5f', bad: '#d6453d', card: '#ffffff', dark: false, head: '"Playfair Display", Georgia, serif' },
    noche: { bg: '#0c1118', bg2: '#141c28', ink: '#f4f7fb', soft: '#9aa7b8', accent: '#35e0c2', good: '#35e0c2', bad: '#ff6b6b', card: '#18212e', dark: true, head: '"Space Grotesk", system-ui, sans-serif' },
    sol: { bg: '#ffd84a', bg2: '#ffc700', ink: '#14110c', soft: '#4a4028', accent: '#14110c', good: '#0f8a4f', bad: '#c62828', card: '#fffbea', dark: false, head: '"Syne", "Montserrat", sans-serif' },
    rosa: { bg: '#fdeef0', bg2: '#f8d9df', ink: '#2a1620', soft: '#7d5a68', accent: '#d6246e', good: '#2f9e75', bad: '#d6453d', card: '#ffffff', dark: false, head: '"Cormorant Garamond", Georgia, serif' },
    oceano: { bg: '#0b2545', bg2: '#13315c', ink: '#f2f7ff', soft: '#a9bcd6', accent: '#59b4ff', good: '#4cd6a0', bad: '#ff7a7a', card: '#16355f', dark: true, head: '"Sora", system-ui, sans-serif' }
  };
  const BODY = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  const W = 1080;

  function brandFor(opts) {
    const b = { ...(BRANDS[opts.brandId] || BRANDS.crema) };
    const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : null);
    if (opts.brand && hex(opts.brand.accent)) b.accent = opts.brand.accent;
    return b;
  }

  const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

  function wrap(ctx, text, maxW) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    words.forEach(w => {
      const t = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
    });
    if (cur) lines.push(cur);
    return lines;
  }

  function background(ctx, b, H, seed) {
    const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
    g.addColorStop(0, b.bg); g.addColorStop(1, b.bg2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.filter = 'blur(70px)';
    ctx.fillStyle = b.accent;
    const k = (seed * 47) % 200;
    ctx.beginPath(); ctx.arc(60 + k, H * 0.2, 280, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.28;
    ctx.beginPath(); ctx.arc(W - 40 - k / 2, H * 0.82, 240, 0, 7); ctx.fill();
    ctx.restore();
    ctx.fillStyle = b.dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
    for (let y = 18; y < H; y += 34) for (let x = 18; x < W; x += 34) { ctx.beginPath(); ctx.arc(x, y, 2, 0, 7); ctx.fill(); }
  }

  function handlePill(ctx, b, handle) {
    if (!handle) return;
    ctx.save();
    ctx.font = `800 30px ${BODY}`;
    const tw = ctx.measureText(handle).width;
    const w = tw + 100, h = 62, x = (W - w) / 2, y = 58;
    ctx.fillStyle = b.card; ctx.shadowColor = 'rgba(0,0,0,0.12)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 6;
    rr(ctx, x, y, w, h, 31); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = b.accent; ctx.beginPath(); ctx.arc(x + 36, y + h / 2, 18, 0, 7); ctx.fill();
    ctx.fillStyle = b.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(handle, x + 66, y + h / 2 + 1);
    ctx.restore();
  }

  /* Título con una palabra acentuada (cursiva y color de marca) */
  function titleBlock(ctx, b, text, accent, cx, top, maxW, size, align = 'center') {
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    const fit = (sz) => { ctx.font = `800 ${sz}px ${b.head}`; return wrap(ctx, text, maxW); };
    let sz = size, lines = fit(sz);
    while (lines.length > 4 && sz > 54) { sz -= 6; lines = fit(sz); }
    const lh = sz * 1.08;
    lines.forEach((line, i) => {
      const y = top + sz + i * lh;
      const idx = accent ? line.toLowerCase().indexOf(accent.toLowerCase()) : -1;
      if (idx < 0) {
        ctx.font = `800 ${sz}px ${b.head}`; ctx.fillStyle = b.ink; ctx.textAlign = align;
        ctx.fillText(line, cx, y);
        return;
      }
      const pre = line.slice(0, idx), mid = line.slice(idx, idx + accent.length), post = line.slice(idx + accent.length);
      ctx.font = `800 ${sz}px ${b.head}`; const wPre = ctx.measureText(pre).width, wPost = ctx.measureText(post).width;
      ctx.font = `italic 800 ${sz}px ${b.head}`; const wMid = ctx.measureText(mid).width;
      const total = wPre + wMid + wPost;
      let x = align === 'center' ? cx - total / 2 : cx;
      ctx.textAlign = 'left';
      ctx.font = `800 ${sz}px ${b.head}`; ctx.fillStyle = b.ink; ctx.fillText(pre, x, y); x += wPre;
      ctx.font = `italic 800 ${sz}px ${b.head}`; ctx.fillStyle = b.accent; ctx.fillText(mid, x, y); x += wMid;
      ctx.font = `800 ${sz}px ${b.head}`; ctx.fillStyle = b.ink; ctx.fillText(post, x, y);
    });
    ctx.restore();
    return top + sz + (lines.length - 1) * lh + sz * 0.25;
  }

  function card(ctx, b, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = b.card; ctx.shadowColor = `rgba(0,0,0,${b.dark ? 0.45 : 0.14})`; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24;
    rr(ctx, x, y, w, h, 46); ctx.fill();
    ctx.restore();
  }

  function rowItem(ctx, b, x, y, w, text, tone, size = 46) {
    ctx.save();
    ctx.font = `700 ${size}px ${BODY}`;
    const lines = wrap(ctx, text, w - 180);
    const h = Math.max(104, lines.length * size * 1.22 + 52);
    ctx.fillStyle = b.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.045)';
    rr(ctx, x, y, w, h, 28); ctx.fill();
    ctx.fillStyle = tone === 'good' ? b.good : tone === 'accent' ? b.accent : b.bad;
    rr(ctx, x + 22, y + (h - 70) / 2, 70, 70, 20); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `800 42px ${BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(tone === 'good' ? '✓' : tone === 'accent' ? '→' : '✕', x + 57, y + h / 2 + 2);
    ctx.fillStyle = b.ink; ctx.font = `700 ${size}px ${BODY}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    lines.forEach((l, i) => ctx.fillText(l, x + 118, y + h / 2 - ((lines.length - 1) * size * 1.22) / 2 + size * 0.36 + i * size * 1.22));
    ctx.restore();
    return h;
  }

  function emojiAt(ctx, e, x, y, size, rot = 0) {
    if (!e) return;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.font = `${size}px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 10;
    ctx.fillText(e, 0, 0); ctx.restore();
  }

  function pill(ctx, b, text, x, y, size = 40, fill) {
    ctx.save(); ctx.font = `800 ${size}px ${BODY}`;
    const w = ctx.measureText(text).width + size * 1.6, h = size * 1.9;
    ctx.fillStyle = fill || b.accent; rr(ctx, x - w / 2, y, w, h, h / 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + h / 2 + 2);
    ctx.restore(); return h;
  }

  function footer(ctx, b, H, opts, isStory) {
    ctx.save();
    if (!isStory && opts.total > 1) {
      const n = opts.total, gap = 26, startX = W / 2 - ((n - 1) * gap) / 2;
      for (let i = 0; i < n; i++) { ctx.fillStyle = i === opts.index ? b.accent : (b.dark ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.18)'); ctx.beginPath(); ctx.arc(startX + i * gap, H - 74, i === opts.index ? 9 : 7, 0, 7); ctx.fill(); }
      if (opts.index < n - 1) { ctx.fillStyle = b.soft; ctx.font = `800 40px ${BODY}`; ctx.textAlign = 'right'; ctx.fillText('→', W - 70, H - 62); }
    }
    ctx.restore();
  }

  function render(item, opts = {}) {
    const isStory = opts.format === 'story';
    const H = isStory ? 1920 : 1350;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const b = brandFor(opts);
    background(ctx, b, H, (opts.index || 0) + 1);
    handlePill(ctx, b, opts.handle);
    footer(ctx, b, H, opts, isStory);

    const top = isStory ? 230 : 190;
    const bottom = H - (isStory ? 220 : 150);
    const pad = 80, inner = W - pad * 2;
    const midY = (top + bottom) / 2;

    ctx.save();
    if (isStory) ctx.translate(0, 140);
    switch (item.kind) {
      case 'cover': {
        const sz = isStory ? 160 : 140;
        const endY = titleBlock(ctx, b, item.title, item.accent, W / 2, top + (isStory ? 200 : 90), inner, sz);
        emojiAt(ctx, item.emoji || '✨', W / 2, endY + 150, 170, -0.08);
        if (item.sub) pill(ctx, b, item.sub, W / 2, bottom - 70, 38, b.ink === '#14110c' ? '#14110c' : b.accent);
        break;
      }
      case 'list': {
        const endY = titleBlock(ctx, b, item.title, null, W / 2, top + 30, inner, 92);
        const items = (item.items || []).slice(0, 4);
        let y = endY + 50;
        const total = items.reduce((a, t) => a + 126, 0) + 90;
        card(ctx, b, pad, y, inner, total);
        let yy = y + 44;
        items.forEach(t => { yy += rowItem(ctx, b, pad + 40, yy, inner - 80, t, item.tone === 'good' ? 'good' : 'bad', 46) + 18; });
        if (item.note) { ctx.fillStyle = b.soft; ctx.font = `700 46px ${BODY}`; ctx.textAlign = 'center'; ctx.fillText(item.note, W / 2, y + total + 90); }
        emojiAt(ctx, item.emoji, W - 140, y - 10, 130, 0.12);
        break;
      }
      case 'stat': {
        ctx.fillStyle = b.soft; ctx.font = `800 40px ${BODY}`; ctx.textAlign = 'center'; ctx.fillText(String(item.title || '').toUpperCase(), W / 2, midY - 190);
        card(ctx, b, pad, midY - 150, inner, 330);
        ctx.fillStyle = b.bad; ctx.font = `800 ${String(item.value).length > 5 ? 190 : 250}px ${b.head}`; ctx.textBaseline = 'middle'; ctx.fillText(item.value, W / 2, midY + 15);
        ctx.textBaseline = 'alphabetic';
        if (item.note) { ctx.fillStyle = b.ink; ctx.font = `700 50px ${BODY}`; wrap(ctx, item.note, inner - 40).forEach((l, i) => ctx.fillText(l, W / 2, midY + 270 + i * 64)); }
        emojiAt(ctx, item.emoji, W - 150, midY - 160, 140, 0.15);
        break;
      }
      case 'step': {
        pill(ctx, b, `Paso ${item.n}`, W / 2, top + 20, 44);
        const endY = titleBlock(ctx, b, item.title, null, W / 2, top + 150, inner, 104);
        const bodyTxt = item.body || '';
        ctx.font = `700 56px ${BODY}`;
        const lines = wrap(ctx, bodyTxt, inner - 90);
        const h = lines.length * 78 + 100;
        card(ctx, b, pad, endY + 40, inner, h);
        ctx.fillStyle = b.ink; ctx.textAlign = 'left';
        lines.forEach((l, i) => ctx.fillText(l, pad + 45, endY + 40 + 94 + i * 78));
        ctx.save(); ctx.globalAlpha = 0.1; ctx.fillStyle = b.accent; ctx.font = `800 520px ${b.head}`; ctx.textAlign = 'right'; ctx.fillText(String(item.n), W - 40, bottom + 40); ctx.restore();
        emojiAt(ctx, item.emoji, W - 140, endY + 20, 130, 0.12);
        break;
      }
      case 'versus': {
        const endY = titleBlock(ctx, b, item.title, null, W / 2, top + 20, inner, 88);
        const cw = (inner - 30) / 2;
        [[item.left, 'bad', pad], [item.right, 'good', pad + cw + 30]].forEach(([side, tone, x]) => {
          const its = (side.items || []).slice(0, 3);
          const h = 120 + its.length * 150;
          card(ctx, b, x, endY + 40, cw, h);
          ctx.fillStyle = tone === 'bad' ? b.bad : b.good; ctx.font = `800 48px ${BODY}`; ctx.textAlign = 'left'; ctx.fillText(side.title, x + 36, endY + 40 + 78);
          its.forEach((t, i) => { rowItem(ctx, b, x + 22, endY + 40 + 110 + i * 150, cw - 44, t, tone, 34); });
        });
        break;
      }
      case 'cta': {
        const sy = midY - 330;
        ctx.fillStyle = b.ink; ctx.font = `800 ${isStory ? 150 : 130}px ${b.head}`; ctx.textAlign = 'center'; ctx.fillText(item.title || 'Comentá', W / 2, sy + 130);
        ctx.save(); ctx.font = `800 ${String(item.keyword).length > 6 ? 150 : 190}px ${b.head}`;
        const kw = String(item.keyword || 'GUIA').toUpperCase(); const kwW = ctx.measureText(kw).width + 150;
        ctx.fillStyle = b.accent; ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 22; rr(ctx, (W - kwW) / 2, sy + 190, kwW, 260, 56); ctx.fill();
        ctx.shadowColor = 'transparent'; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(kw, W / 2, sy + 322); ctx.restore();
        ctx.fillStyle = b.soft; ctx.font = `700 54px ${BODY}`; ctx.textAlign = 'center';
        wrap(ctx, item.note || '', inner).forEach((l, i) => ctx.fillText(l, W / 2, sy + 540 + i * 70));
        // burbuja de comentario
        ctx.font = `700 46px ${BODY}`; const bw = ctx.measureText(kw).width + 190;
        ctx.fillStyle = b.card; ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 14; rr(ctx, W / 2 - bw / 2, sy + 650, bw, 110, 55); ctx.fill(); ctx.shadowColor = 'transparent';
        ctx.fillStyle = b.accent; ctx.beginPath(); ctx.arc(W / 2 - bw / 2 + 60, sy + 705, 34, 0, 7); ctx.fill();
        ctx.fillStyle = b.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(kw, W / 2 - bw / 2 + 118, sy + 708);
        ctx.textBaseline = 'alphabetic';
        if (item.foot) { ctx.fillStyle = b.soft; ctx.font = `700 40px ${BODY}`; ctx.textAlign = 'center'; wrap(ctx, item.foot, inner).forEach((l, i) => ctx.fillText(l, W / 2, sy + 860 + i * 54)); }
        emojiAt(ctx, item.emoji, W / 2, sy - 10, 120, 0.1);
        break;
      }
      case 'question': {
        const endY = titleBlock(ctx, b, item.title, null, W / 2, top + 60, inner, 112);
        card(ctx, b, pad, endY + 50, inner, 320);
        ctx.fillStyle = b.ink; ctx.font = `700 54px ${BODY}`; ctx.textAlign = 'center';
        wrap(ctx, `“${(item.items || [''])[0]}”`, inner - 100).forEach((l, i) => ctx.fillText(l, W / 2, endY + 170 + i * 72));
        const bw = (inner - 30) / 2; (item.options || ['Sí', 'No']).forEach((o, i) => {
          const x = pad + i * (bw + 30), y = endY + 430;
          ctx.fillStyle = i === 0 ? b.accent : b.card; ctx.shadowColor = 'rgba(0,0,0,0.16)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12; rr(ctx, x, y, bw, 130, 65); ctx.fill(); ctx.shadowColor = 'transparent';
          ctx.fillStyle = i === 0 ? '#fff' : b.ink; ctx.font = `800 46px ${BODY}`; ctx.textBaseline = 'middle'; ctx.fillText(o, x + bw / 2, y + 66); ctx.textBaseline = 'alphabetic';
        });
        emojiAt(ctx, item.emoji, W / 2, endY + 720, 200, -0.1);
        break;
      }
      default: {
        titleBlock(ctx, b, item.title || '', item.accent, W / 2, midY - 200, inner, 110);
      }
    }
    ctx.restore();
    return c;
  }

  function renderAll(items, opts = {}) {
    const list = Array.isArray(items) ? items : [];
    return list.map((it, i) => render(it, { ...opts, index: i, total: list.length }));
  }

  /* ZIP "store" (sin compresión) para descargar todas las láminas juntas */
  const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

  async function zip(files) {
    const enc = new TextEncoder();
    const parts = []; const central = []; let offset = 0;
    for (const f of files) {
      const data = new Uint8Array(await f.blob.arrayBuffer());
      const name = enc.encode(f.name);
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((a, p) => a + (p.byteLength ?? p.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }

  window.PostDesigner = Object.freeze({ render, renderAll, zip, BRANDS });
})();
