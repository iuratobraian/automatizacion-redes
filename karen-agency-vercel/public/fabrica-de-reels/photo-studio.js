/* photo-studio.js — Modo «Feed» de la Fábrica: carruseles de fotos para el feed (4:5), en la misma pantalla.
 * Usa el MISMO material de la Fábrica (↑ Subir medios y 📁 Material del cliente): cada foto subida es una lámina.
 * Cada lámina: plantilla (diseñadas o LIBRES con la foto de fondo y elementos que se mueven), textos, ajustes de foto
 * y la marca del cliente. Al final: descargar o enviar al cliente para aprobar (queda listo para publicar).
 * Detecta solo el cliente: por la dirección (?clientId=) o por el cliente abierto en el panel de admin.
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const onBridge = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const token = () => { try { return (onBridge ? localStorage.getItem('karen_admin_bridge_token') : '') || localStorage.getItem('karen_admin_token') || ''; } catch { return ''; } };
  async function api(path, init = {}) {
    const res = await fetch(path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token()}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Tu sesión de admin venció: volvé a entrar al panel de admin.');
    if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }
  const TPL = () => window.KSTemplates;
  const studio = () => window.ReelStudio;

  // ── Cliente: dirección → cliente abierto en el admin → el que elijas acá ──
  function parentClient() {
    try { const c = window.parent !== window && window.parent.currentClient?.(); return c ? { id: c.id, name: c.businessName || c.name || c.igHandle || 'Cliente' } : null; } catch { return null; }
  }
  function parentClients() { try { return (window.parent !== window && window.parent.ksAdminClients?.()) || []; } catch { return []; } }
  let picked = null;
  const client = () => picked || (qs.get('clientId') ? { id: qs.get('clientId'), name: qs.get('client') || 'Cliente' } : parentClient());

  const ADJ0 = { zoom: 100, x: 0, y: 0, bright: 100, contrast: 100, sat: 100, warm: 0, bw: false };
  const PRESETS = { natural: ['Natural', {}], vivo: ['Vivo', { contrast: 112, sat: 125, bright: 104 }], calido: ['Cálido', { warm: 30, sat: 110, bright: 104 }], frio: ['Frío', { warm: -25, contrast: 108 }], suave: ['Suave', { contrast: 90, bright: 108, sat: 92 }], dramatico: ['Dramático', { contrast: 130, bright: 92, sat: 90 }], bn: ['Blanco y negro', { bw: true, contrast: 115 }] };
  const FIELD_LABEL = { title: 'Título', highlight: 'Palabra destacada (violeta)', subtitle: 'Subtítulo / texto', script: 'Frase manuscrita', badge: 'Etiqueta (ej. NUEVO, TIPS)', cta: 'Botón / llamado a la acción', bullets: 'Beneficios (uno por renglón)', services: 'Servicios con ícono (uno por renglón)' };
  const FONT_LABEL = { titulo: 'Títulos · Montserrat ExtraBold', destacado: 'Destacado · Montserrat Bold Italic', subtitulo: 'Subtítulo · Poppins Medium', texto: 'Texto · DM Sans', manuscrita: 'Manuscrita · Caveat' };
  const ADD = [['text', '🔤 Texto'], ['manuscrita', '✍️ Frase'], ['destacado', '✨ Destacado'], ['button', '🔘 Botón'], ['badge', '🏷 Etiqueta'], ['icon', '⭐ Ícono'], ['iconRing', '💠 Ícono neón'], ['glowline', '➖ Línea brillo'], ['logo', '🅺 Logo / sigla']];

  const S = { on: false, slides: [], cur: 0, brand: null, media: [], tab: 'plantilla', busy: false, picks: new Set(), sel: -1, seen: new Set(), brandFor: null };
  const lastTpl = () => S.slides[S.slides.length - 1]?.template || 'libre_neon';
  function newSlide(img, key, template) {
    const t = template || lastTpl();
    const s = { template: t, img, key, adjust: { ...ADJ0 }, ...JSON.parse(JSON.stringify(TPL().defaults)) };
    const fp = TPL().freePreset(t); if (fp) Object.assign(s, fp);
    return s;
  }
  const isFree = s => Boolean(TPL().list.find(t => t.id === s?.template)?.free);

  // ── Interfaz (dentro de la Fábrica, debajo de la barra de medios) ──
  function build() {
    if ($('psRoot')) return;
    const host = document.querySelector('.workspace');
    const sec = document.createElement('section');
    sec.id = 'psRoot'; sec.className = 'ps-inline'; sec.hidden = true;
    sec.innerHTML = `
      <header class="ps-head">
        <div><strong>🖼 Feed · carrusel de fotos (4:5)</strong><small id="psClient"></small></div>
        <span class="ps-hint">Las fotos que subís con «↑ Subir medios» o «📁 Material del cliente» entran solas como láminas.</span>
      </header>
      <div class="ps-body">
        <aside class="ps-left">
          <div class="ps-addrow">
            <button type="button" class="ps-btn ps-grad" data-ps="pickClient">📁 Fotos del cliente</button>
            <button type="button" class="ps-btn" data-ps="addBlank">＋ Lámina sin foto</button>
          </div>
          <div id="psThumbs" class="ps-thumbs"></div>
        </aside>
        <main class="ps-center">
          <canvas id="psCanvas" width="1080" height="1350"></canvas>
          <div class="ps-nav"><button type="button" class="ps-btn" data-ps="prev">‹</button><span id="psCount"></span><button type="button" class="ps-btn" data-ps="next">›</button></div>
        </main>
        <aside class="ps-right">
          <nav class="ps-tabs">${[['plantilla', 'Plantilla'], ['textos', 'Textos'], ['foto', 'Foto'], ['marca', 'Marca']].map(([k, l]) => `<button type="button" data-tab="${k}">${l}</button>`).join('')}</nav>
          <div id="psPanel" class="ps-panel"></div>
        </aside>
      </div>
      <footer class="ps-foot">
        <textarea id="psCaption" rows="2" placeholder="Texto de la publicación (caption) — opcional"></textarea>
        <label class="ps-when">Programar<input id="psWhen" type="datetime-local"></label>
        <span id="psStatus" class="ps-status"></span>
        <button type="button" class="ps-btn" data-ps="zip">⬇ Descargar láminas</button>
        <button type="button" class="ps-btn ps-grad" data-ps="send">📤 Enviar al cliente para aprobar</button>
      </footer>
      <dialog id="psPick" class="ps-pick"><header class="ps-head"><strong id="psPickTitle">Fotos del cliente</strong><button type="button" class="ps-x" data-ps="pickClose">✕</button></header>
        <div id="psPickGrid" class="ps-pickgrid"></div>
        <footer class="ps-foot"><span id="psPickInfo" class="ps-status"></span><button type="button" class="ps-btn ps-grad" data-ps="pickAdd">Agregar al carrusel</button></footer></dialog>`;
    const media = $('videoDropZone');
    if (media) media.after(sec); else host?.prepend(sec);
    sec.addEventListener('click', onClick);
    sec.addEventListener('input', onInput);
    sec.addEventListener('change', onInput);
    bindCanvas();
  }

  function clientLine() {
    const c = client(), list = parentClients(), el = $('psClient');
    if (!el) return;
    const sel = `<select id="psClientSel" aria-label="Cliente"><option value="">— elegir cliente —</option>${list.map(x => `<option value="${esc(x.id)}" ${c?.id === x.id ? 'selected' : ''}>${esc(x.businessName || x.name || x.igHandle || x.id)}</option>`).join('')}</select>`;
    if (list.length) el.innerHTML = `Cliente: ${sel}`;
    else el.innerHTML = c ? `Cliente: <strong>${esc(c.name)}</strong>` : 'Sin cliente: podés descargar las láminas (para enviarlas, abrí la Fábrica desde un cliente).';
  }

  function thumbs() {
    $('psThumbs').innerHTML = S.slides.map((s, i) => `
      <div class="ps-thumb${i === S.cur ? ' is-on' : ''}" data-ps="go" data-i="${i}">
        <canvas data-th="${i}" width="216" height="270"></canvas><span>${i + 1}</span>
        <div class="ps-tacts"><button type="button" data-ps="up" data-i="${i}" title="Subir">↑</button><button type="button" data-ps="dup" data-i="${i}" title="Duplicar">⧉</button><button type="button" data-ps="del" data-i="${i}" title="Quitar">🗑</button></div>
      </div>`).join('') || '<p class="ps-empty">Subí fotos con «↑ Subir medios» arriba o tocá «Fotos del cliente». Cada foto es una lámina (hasta 10).</p>';
    $('psCount').textContent = S.slides.length ? `Lámina ${S.cur + 1} de ${S.slides.length}` : '';
  }

  let drawTimer = 0;
  function draw() {
    clearTimeout(drawTimer);
    drawTimer = setTimeout(async () => {
      const cv = $('psCanvas'), s = S.slides[S.cur], ctx = cv.getContext('2d');
      if (!s) { ctx.fillStyle = '#0b0712'; ctx.fillRect(0, 0, cv.width, cv.height); return; }
      const out = await TPL().render(s, S.brand, { index: S.cur, total: S.slides.length });
      ctx.drawImage(out, 0, 0);
      const th = document.querySelector(`#psThumbs canvas[data-th="${S.cur}"]`);
      if (th) th.getContext('2d').drawImage(out, 0, 0, th.width, th.height);
      if (isFree(s) && S.sel >= 0 && s.elements?.[S.sel]) {
        const b = TPL().boxOf(s.elements[S.sel]);
        ctx.save(); ctx.setLineDash([14, 10]); ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 4; ctx.strokeRect(b.x - 10, b.y - 10, b.w + 20, b.h + 20); ctx.restore();
      }
    }, 40);
  }
  async function drawAllThumbs() {
    for (let i = 0; i < S.slides.length; i++) {
      const th = document.querySelector(`#psThumbs canvas[data-th="${i}"]`);
      if (!th) continue;
      const out = await TPL().render(S.slides[i], S.brand, { index: i, total: S.slides.length });
      th.getContext('2d').drawImage(out, 0, 0, th.width, th.height);
    }
  }

  // ── Panel derecho ──
  function panel() {
    const s = S.slides[S.cur];
    document.querySelectorAll('#psRoot .ps-tabs button').forEach(b => b.classList.toggle('is-on', b.dataset.tab === S.tab));
    const P = $('psPanel');
    if (S.tab === 'marca') return void (P.innerHTML = brandPanel());
    if (!s) return void (P.innerHTML = '<p class="ps-empty">Primero agregá una lámina.</p>');
    if (S.tab === 'plantilla') {
      const L = TPL().list;
      const grid = list => `<div class="ps-tplgrid">${list.map(t => `<button type="button" class="ps-tpl${t.id === s.template ? ' is-on' : ''}" data-ps="tpl" data-id="${t.id}"><canvas data-tp="${t.id}" width="108" height="135"></canvas><span>${esc(t.name)}</span></button>`).join('')}</div>`;
      P.innerHTML = `<p class="ps-hint"><strong>Libres:</strong> tu foto de fondo y elementos que movés con el mouse o el dedo.</p>${grid(L.filter(t => t.free))}
        <p class="ps-hint"><strong>Diseñadas:</strong> foto dentro de un marco.</p>${grid(L.filter(t => !t.free))}
        <button type="button" class="ps-btn" data-ps="tplAll">Usar esta plantilla en todas las láminas</button>`;
      tplPreviews(s);
    } else if (S.tab === 'textos') {
      P.innerHTML = isFree(s) ? freePanel(s) : fieldsPanel(s);
    } else if (S.tab === 'foto') {
      const a = s.adjust;
      const sl = (k, l, min, max) => `<label class="ps-range">${l}<input type="range" data-adj="${k}" min="${min}" max="${max}" value="${a[k]}"><output>${a[k]}</output></label>`;
      P.innerHTML = (s.img ? '' : '<p class="ps-empty">Esta lámina no tiene foto.</p>')
        + `<div class="ps-presets">${Object.entries(PRESETS).map(([k, [n]]) => `<button type="button" class="ps-chip" data-ps="preset" data-id="${k}">${n}</button>`).join('')}</div>`
        + sl('zoom', 'Zoom', 100, 250) + sl('x', 'Mover ← →', -100, 100) + sl('y', 'Mover ↑ ↓', -100, 100)
        + sl('bright', 'Brillo', 50, 160) + sl('contrast', 'Contraste', 50, 170) + sl('sat', 'Color', 0, 200) + sl('warm', 'Calidez', -60, 60)
        + (isFree(s) ? `<label class="ps-range">Oscurecer<input type="range" data-slide="shade" min="0" max="90" value="${s.shade ?? 40}"><output>${s.shade ?? 40}</output></label>` : '')
        + `<label class="ps-check"><input type="checkbox" data-adj="bw" ${a.bw ? 'checked' : ''}> Blanco y negro</label>
           <div class="ps-row"><button type="button" class="ps-btn" data-ps="adjReset">Volver a la original</button><button type="button" class="ps-btn" data-ps="adjAll">Aplicar a todas</button></div>`;
    }
  }
  function fieldsPanel(s) {
    const t = TPL().list.find(x => x.id === s.template) || TPL().list[0];
    return t.fields.map(f => {
      const v = f === 'bullets' ? (s.bullets || []).join('\n') : f === 'services' ? (s.services || []).map(x => `${x.icon} | ${x.label}`).join('\n') : (s[f] ?? '');
      const multi = f === 'bullets' || f === 'services' || f === 'subtitle';
      return `<label class="ps-field">${FIELD_LABEL[f]}${multi ? `<textarea data-f="${f}" rows="${f === 'subtitle' ? 2 : 4}">${esc(v)}</textarea>` : `<input data-f="${f}" value="${esc(v)}">`}</label>`;
    }).join('') + (t.fields.includes('services') ? `<p class="ps-hint">Íconos: ${TPL().icons.join(', ')}. Formato: <code>cart | Tiendas Online</code></p>` : '')
      + '<button type="button" class="ps-btn" data-ps="textAll">Copiar estos textos a todas</button>';
  }
  function freePanel(s) {
    const els = s.elements || [], el = els[S.sel], icons = TPL().icons;
    let props = '<p class="ps-hint">Tocá un elemento en la lámina para editarlo y arrastralo para moverlo.</p>';
    if (el) {
      const color = /^#[0-9a-f]{6}$/i.test(el.color || '') ? el.color : '#ffffff';
      props = `<div class="ps-elprops">
        ${['text', 'button', 'badge'].includes(el.kind) ? `<label class="ps-field">Texto (Enter = otro renglón)<textarea data-el="text" rows="2">${esc(el.text || '')}</textarea></label>
          <label class="ps-field">Tipografía<select data-el="font">${TPL().fonts.map(f => `<option value="${f}" ${(el.font || (el.kind === 'text' ? 'titulo' : 'subtitulo')) === f ? 'selected' : ''}>${FONT_LABEL[f]}</option>`).join('')}</select></label>` : ''}
        ${['icon', 'iconRing'].includes(el.kind) ? `<label class="ps-field">Ícono<select data-el="icon">${icons.map(i => `<option ${el.icon === i ? 'selected' : ''}>${i}</option>`).join('')}</select></label>` : ''}
        ${['button', 'badge'].includes(el.kind) ? `<label class="ps-field">Estilo<select data-el="style"><option value="neon" ${!el.style || el.style === 'neon' ? 'selected' : ''}>Neón (borde brillante)</option><option value="filled" ${el.style === 'filled' ? 'selected' : ''}>Relleno de color</option><option value="white" ${el.style === 'white' ? 'selected' : ''}>Blanco</option></select></label>` : ''}
        <label class="ps-range">Tamaño<input type="range" data-el="size" min="16" max="200" value="${el.size || 60}"><output>${el.size || 60}</output></label>
        <label class="ps-range">Girar<input type="range" data-el="rot" min="-30" max="30" value="${el.rot || 0}"><output>${el.rot || 0}</output></label>
        ${el.kind !== 'logo' && el.kind !== 'iconRing' ? `<div class="ps-row"><label class="ps-color">Color<input type="color" data-el="color" value="${color}"></label>
          ${el.kind === 'text' ? `<label class="ps-check"><input type="checkbox" data-el="gradient" ${el.gradient ? 'checked' : ''}> Degradé de marca</label><label class="ps-check"><input type="checkbox" data-el="glow" ${el.glow ? 'checked' : ''}> Brillo</label>` : ''}</div>` : ''}
        ${el.kind === 'text' ? `<div class="ps-row">${[['left', '⟸ Izq.'], ['center', 'Centro'], ['right', 'Der. ⟹']].map(([a, l]) => `<button type="button" class="ps-chip" data-ps="align" data-id="${a}">${l}</button>`).join('')}</div>` : ''}
        <div class="ps-row"><button type="button" class="ps-btn" data-ps="elDup">⧉ Duplicar</button><button type="button" class="ps-btn" data-ps="elFront">⬆ Al frente</button><button type="button" class="ps-btn" data-ps="elDel">🗑 Borrar</button></div></div>`;
    }
    return `<p class="ps-hint"><strong>Agregar a la lámina:</strong></p><div class="ps-presets">${ADD.map(([k, l]) => `<button type="button" class="ps-chip" data-ps="addEl" data-id="${k}">${l}</button>`).join('')}</div>
      <div class="ps-row"><label class="ps-check"><input type="checkbox" data-slide="frame" ${s.frame ? 'checked' : ''}> Marco brillante</label><label class="ps-check"><input type="checkbox" data-slide="streaks" ${s.streaks ? 'checked' : ''}> Trazos de luz</label></div>
      <div class="ps-ellist">${els.map((e, i) => `<button type="button" class="ps-elitem${i === S.sel ? ' is-on' : ''}" data-ps="sel" data-i="${i}">${esc(e.text ? String(e.text).split('\n')[0].slice(0, 26) : e.icon || e.kind)}</button>`).join('')}</div>
      ${props}`;
  }
  async function tplPreviews(s) {
    for (const t of TPL().list) {
      const c = document.querySelector(`#psPanel canvas[data-tp="${t.id}"]`);
      if (!c) continue;
      const out = await TPL().render({ ...s, template: t.id, ...(TPL().freePreset(t.id) || {}) }, S.brand);
      c.getContext('2d').drawImage(out, 0, 0, c.width, c.height);
    }
  }
  function brandPanel() {
    const b = { ...TPL().defaultBrand, ...(S.brand || {}) }, c = client();
    const f = (k, l, ph = '') => `<label class="ps-field">${l}<input data-b="${k}" value="${esc(b[k] || '')}" placeholder="${esc(ph)}"></label>`;
    return `<p class="ps-hint">${c ? `Marca de <strong>${esc(c.name)}</strong>: aparece en sus láminas. Cada cliente tiene la suya.` : 'Elegí un cliente para guardar su marca.'} Lo que dejes vacío no se muestra.</p>
      ${f('mono', 'Sigla', 'ej. LS')}${f('name', 'Nombre de la marca', 'ej. LUNA SPA')}${f('tagline', 'Frase corta debajo', 'ej. BELLEZA · BIENESTAR')}${f('signature', 'Firma manuscrita', 'ej. Te esperamos')}${f('cta', 'Botón por defecto')}
      <div class="ps-row"><label class="ps-color">Color principal<input type="color" data-b="accent" value="${esc(b.accent)}"></label><label class="ps-color">Color de brillo<input type="color" data-b="accent2" value="${esc(b.accent2)}"></label></div>
      <label class="ps-field">Logo (opcional, reemplaza la sigla)<input id="psLogo" type="file" accept="image/png,image/webp,image/svg+xml,image/jpeg"></label>
      ${b.logoUrl ? `<div class="ps-row"><img src="${esc(b.logoUrl)}" alt="" class="ps-logo"><button type="button" class="ps-btn" data-ps="logoRemove">Quitar logo</button></div>` : ''}
      <button type="button" class="ps-btn ps-grad" data-ps="brandSave" ${c ? '' : 'disabled'}>💾 Guardar marca del cliente</button>`;
  }
  function refresh() { thumbs(); panel(); draw(); drawAllThumbs(); }

  // ── Arrastrar elementos en la lámina ──
  function bindCanvas() {
    const cv = $('psCanvas');
    let drag = null;
    const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; };
    cv.addEventListener('pointerdown', e => {
      const s = S.slides[S.cur]; if (!isFree(s)) return;
      const [x, y] = pt(e), i = TPL().hit(s, S.brand, x, y);
      S.sel = i; S.tab = 'textos';
      panel(); draw();
      if (i >= 0) { drag = { i, x, y, ox: s.elements[i].x, oy: s.elements[i].y }; cv.setPointerCapture(e.pointerId); }
    });
    cv.addEventListener('pointermove', e => {
      if (!drag) return;
      const [x, y] = pt(e), el = S.slides[S.cur].elements[drag.i];
      el.x = Math.min(1, Math.max(0, drag.ox + (x - drag.x) / cv.width));
      el.y = Math.min(1, Math.max(0, drag.oy + (y - drag.y) / cv.height));
      draw();
    });
    const end = () => { if (drag) { drag = null; drawAllThumbs(); } };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  }

  // ── Acciones ──
  const status = t => { if ($('psStatus')) $('psStatus').textContent = t || ''; };
  function newElement(kind) {
    const b = S.brand || {};
    const m = { text: { kind: 'text', text: 'Tu texto', font: 'titulo', size: 80 }, manuscrita: { kind: 'text', text: 'Tu frase', font: 'manuscrita', size: 80 }, destacado: { kind: 'text', text: 'DESTACADO', font: 'destacado', size: 90, gradient: true, glow: true },
      button: { kind: 'button', text: b.cta || '¡Hablemos!', size: 44 }, badge: { kind: 'badge', text: 'NUEVO', size: 36, style: 'filled' }, icon: { kind: 'icon', icon: 'star', size: 90, color: '#c084fc' },
      iconRing: { kind: 'iconRing', icon: 'megaphone', size: 80 }, glowline: { kind: 'glowline', size: 40 }, logo: { kind: 'logo', size: 70 } }[kind];
    return { x: 0.5, y: 0.5, ...m };
  }
  async function onClick(e) {
    const tab = e.target.closest('[data-tab]');
    if (tab) { S.tab = tab.dataset.tab; panel(); return; }
    const el = e.target.closest('[data-ps]');
    if (el?.closest('#psPickGrid')) {
      const id = el.dataset.id; S.picks.has(id) ? S.picks.delete(id) : S.picks.add(id);
      el.classList.toggle('is-sel', S.picks.has(id));
      $('psPickInfo').textContent = S.picks.size ? `${S.picks.size} elegidas` : ''; return;
    }
    if (!el) return;
    const a = el.dataset.ps, i = Number(el.dataset.i), s = S.slides[S.cur];
    if (['up', 'dup', 'del'].includes(a)) e.stopPropagation();
    switch (a) {
      case 'addBlank': S.slides.push(newSlide(null, '', 'gracias')); S.cur = S.slides.length - 1; S.sel = -1; refresh(); break;
      case 'go': S.cur = i; S.sel = -1; thumbs(); panel(); draw(); break;
      case 'prev': S.cur = Math.max(0, S.cur - 1); S.sel = -1; thumbs(); panel(); draw(); break;
      case 'next': S.cur = Math.min(S.slides.length - 1, S.cur + 1); S.sel = -1; thumbs(); panel(); draw(); break;
      case 'up': if (i > 0) { [S.slides[i - 1], S.slides[i]] = [S.slides[i], S.slides[i - 1]]; S.cur = i - 1; refresh(); } break;
      case 'dup': { const src = S.slides[i]; const copy = JSON.parse(JSON.stringify({ ...src, img: null })); copy.img = src.img; S.slides.splice(i + 1, 0, copy); S.cur = i + 1; refresh(); break; }
      case 'del': S.slides.splice(i, 1); S.cur = Math.max(0, Math.min(S.cur, S.slides.length - 1)); refresh(); break;
      case 'tpl': { s.template = el.dataset.id; const fp = TPL().freePreset(s.template); if (fp) Object.assign(s, fp); S.sel = -1; panel(); draw(); break; }
      case 'tplAll': S.slides.forEach(x => { if (x !== s) { x.template = s.template; if (isFree(s)) Object.assign(x, { shade: s.shade, frame: s.frame, streaks: s.streaks, elements: JSON.parse(JSON.stringify(s.elements || [])) }); } }); refresh(); break;
      case 'textAll': S.slides.forEach(x => { ['title', 'highlight', 'subtitle', 'script', 'badge', 'cta'].forEach(k => { x[k] = s[k]; }); x.bullets = [...(s.bullets || [])]; x.services = JSON.parse(JSON.stringify(s.services || [])); }); refresh(); break;
      case 'preset': s.adjust = { ...ADJ0, zoom: s.adjust.zoom, x: s.adjust.x, y: s.adjust.y, ...PRESETS[el.dataset.id][1] }; panel(); draw(); break;
      case 'adjReset': s.adjust = { ...ADJ0 }; panel(); draw(); break;
      case 'adjAll': S.slides.forEach(x => { x.adjust = { ...s.adjust, zoom: x.adjust.zoom, x: x.adjust.x, y: x.adjust.y }; }); refresh(); break;
      case 'addEl': s.elements = s.elements || []; s.elements.push(newElement(el.dataset.id)); S.sel = s.elements.length - 1; panel(); draw(); break;
      case 'sel': S.sel = i; panel(); draw(); break;
      case 'align': if (s.elements[S.sel]) { s.elements[S.sel].align = el.dataset.id; draw(); } break;
      case 'elDup': if (s.elements[S.sel]) { const c = { ...s.elements[S.sel], x: s.elements[S.sel].x + 0.03, y: s.elements[S.sel].y + 0.03 }; s.elements.push(c); S.sel = s.elements.length - 1; panel(); draw(); } break;
      case 'elFront': if (s.elements[S.sel]) { s.elements.push(s.elements.splice(S.sel, 1)[0]); S.sel = s.elements.length - 1; panel(); draw(); } break;
      case 'elDel': if (s.elements[S.sel]) { s.elements.splice(S.sel, 1); S.sel = -1; panel(); draw(); } break;
      case 'pickClient': openPicker(); break;
      case 'pickClose': $('psPick').close(); break;
      case 'pickAdd': addPicked(); break;
      case 'logoRemove': S.brand = { ...(S.brand || {}), logoUrl: '' }; delete S.brand._logo; refresh(); break;
      case 'brandSave': saveBrand(); break;
      case 'zip': downloadAll(); break;
      case 'send': sendToClient(); break;
    }
  }
  async function onInput(e) {
    const t = e.target, s = S.slides[S.cur];
    if (t.id === 'psLogo' && t.files?.[0]) return uploadLogo(t.files[0]);
    if (t.id === 'psClientSel') { if (e.type !== 'change') return; const f = parentClients().find(c => c.id === t.value); picked = f ? { id: f.id, name: f.businessName || f.name || f.igHandle } : null; await loadBrand(true); refresh(); return; }
    const out = t.parentElement?.querySelector('output'); if (out) out.textContent = t.value;
    if (t.dataset.f && s) {
      const f = t.dataset.f;
      if (f === 'bullets') s.bullets = t.value.split('\n').map(x => x.trim()).filter(Boolean);
      else if (f === 'services') s.services = t.value.split('\n').map(x => { const [ic, ...rest] = x.split('|'); const label = rest.join('|').trim(); return label ? { icon: ic.trim(), label } : { icon: '', label: ic.trim() }; }).filter(x => x.label);
      else s[f] = t.value;
      draw();
    } else if (t.dataset.el && s?.elements?.[S.sel]) {
      const k = t.dataset.el, el = s.elements[S.sel];
      el[k] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value;
      draw();
    } else if (t.dataset.slide && s) {
      s[t.dataset.slide] = t.type === 'checkbox' ? t.checked : Number(t.value); draw();
    } else if (t.dataset.adj && s) {
      s.adjust[t.dataset.adj] = t.type === 'checkbox' ? t.checked : Number(t.value); draw();
    } else if (t.dataset.b) {
      S.brand = { ...(S.brand || TPL().defaultBrand), [t.dataset.b]: t.value };
      if (e.type === 'change') refresh(); else draw();
    }
  }

  // ── Material: lo que se sube en la Fábrica entra solo ──
  function syncFromFactory() {
    const imgs = studio()?.state?.images || [];
    let added = 0;
    imgs.forEach(im => {
      const key = im?.url || im?.name;
      if (!im?.img || S.seen.has(key)) return;
      S.seen.add(key);
      if (S.slides.length >= 10) return;
      S.slides.push(newSlide(im.img, key)); added++;
    });
    if (added) { S.cur = S.slides.length - added; S.sel = -1; refresh(); status(`${added} foto(s) agregadas como láminas`); }
    return added;
  }
  async function openPicker() {
    const c = client();
    if (!c) { status('Elegí primero el cliente (arriba).'); return; }
    S.picks.clear();
    $('psPickTitle').textContent = `Fotos de ${c.name}`;
    $('psPick').showModal();
    $('psPickGrid').innerHTML = '<p class="ps-empty">Cargando fotos…</p>';
    try {
      const data = await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/media`);
      S.media = (data.items || []).filter(it => it.kind === 'image');
      $('psPickGrid').innerHTML = S.media.length
        ? S.media.map(it => `<button type="button" class="ps-pitem" data-ps="pick" data-id="${esc(it.id)}"><img loading="lazy" src="${esc(it.url)}" alt=""><span>✓</span></button>`).join('')
        : '<p class="ps-empty">Este cliente todavía no tiene fotos subidas.</p>';
    } catch (err) { $('psPickGrid').innerHTML = `<p class="ps-empty">❌ ${esc(err.message)}</p>`; }
  }
  async function addPicked() {
    const chosen = S.media.filter(it => S.picks.has(it.id));
    if (!chosen.length) return;
    $('psPickInfo').textContent = 'Trayendo fotos…';
    const start = S.slides.length;
    for (const it of chosen) {
      if (S.slides.length >= 10) break;
      try { const img = await TPL().loadImage(it.url); S.seen.add(it.url); S.slides.push(newSlide(img, it.url)); } catch { $('psPickInfo').textContent = 'No se pudo abrir una foto.'; }
    }
    S.cur = Math.min(start, Math.max(0, S.slides.length - 1)); S.sel = -1;
    $('psPick').close();
    refresh();
  }

  // ── Marca del cliente ──
  async function loadBrand(force = false) {
    const c = client();
    if (!force && S.brand && S.brandFor === (c?.id || '')) return;
    S.brandFor = c?.id || '';
    S.brand = { ...TPL().defaultBrand };
    if (!c) return;
    try {
      const d = await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/brand-kit`);
      const clean = o => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => v && k !== 'updatedAt'));
      S.brand = { ...TPL().defaultBrand, ...clean(d.brandKit) };
    } catch {}
  }
  async function saveBrand() {
    const c = client(); if (!c) return;
    try {
      const { _logo, ...b } = S.brand || {};
      await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/brand-kit`, { method: 'PUT', body: JSON.stringify(b) });
      status(`✅ Marca guardada para ${c.name}`);
    } catch (err) { status(`❌ ${err.message}`); }
  }
  async function uploadLogo(file) {
    status('Subiendo logo…');
    try {
      const up = await window.KSDirectUpload.upload(file, { folder: `clientes/${client()?.id || 'sin-cliente'}/marca` });
      S.brand = { ...(S.brand || {}), logoUrl: up.url }; delete S.brand._logo;
      status('Logo listo. Tocá «Guardar marca del cliente» para dejarlo fijo.');
      refresh();
    } catch (err) { status(`❌ ${err.message}`); }
  }

  // ── Exportar ──
  async function renderAll() {
    const out = [];
    for (let i = 0; i < S.slides.length; i++) {
      status(`Preparando lámina ${i + 1} de ${S.slides.length}…`);
      const c = await TPL().render(S.slides[i], S.brand, { index: i, total: S.slides.length });
      const blob = await new Promise((res, rej) => { try { c.toBlob(b => b ? res(b) : rej(new Error('vacía')), 'image/jpeg', 0.93); } catch (e) { rej(e); } });
      out.push(new File([blob], `lamina-${String(i + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg' }));
    }
    return out;
  }
  const guard = () => {
    if (!S.slides.length) { status('Agregá al menos una lámina.'); return false; }
    if (S.slides.length > 10) { status('Instagram admite hasta 10 láminas por carrusel.'); return false; }
    return !S.busy;
  };
  const tainted = err => (String(err?.message).includes('Tainted') || err?.name === 'SecurityError') ? 'Una foto no permite exportarse (viene de otro sitio). Subila con «↑ Subir medios».' : err.message;
  async function downloadAll() {
    if (!guard()) return;
    S.busy = true;
    try {
      const files = await renderAll();
      if (window.PostDesigner?.zip) {
        const blob = await window.PostDesigner.zip(files.map(f => ({ name: f.name, blob: f })));
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `carrusel-${(client()?.name || 'feed').replace(/[^\w-]+/g, '-')}.zip`; a.click();
      } else files.forEach(f => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); });
      status(`⬇ ${files.length} láminas descargadas`);
    } catch (err) { status(`❌ ${tainted(err)}`); }
    finally { S.busy = false; }
  }
  async function sendToClient() {
    const c = client();
    if (!c) { status('Elegí el cliente (arriba) para poder enviárselo.'); return; }
    if (!guard()) return;
    S.busy = true;
    try {
      const files = await renderAll();
      const urls = [];
      for (let i = 0; i < files.length; i++) {
        status(`Subiendo ${i + 1} de ${files.length}…`);
        urls.push((await window.KSDirectUpload.upload(files[i], { folder: `clientes/${c.id}/carruseles` })).url);
      }
      const when = $('psWhen').value ? new Date($('psWhen').value).toISOString() : undefined;
      const first = S.slides[0];
      const firstText = first.elements?.find(e => e.kind === 'text')?.text || [first.title, first.highlight].filter(Boolean).join(' ');
      await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/posts`, {
        method: 'POST',
        body: JSON.stringify({ type: 'feed', title: String(firstText || `Carrusel ${files.length} fotos`).replace(/\s+/g, ' ').slice(0, 80), caption: $('psCaption').value, mediaUrls: urls, scheduledAt: when, status: 'pending_approval' })
      });
      status(`✅ Carrusel de ${files.length} láminas enviado a ${c.name} para aprobar.`);
      studio()?.toast?.('📤 Carrusel enviado al cliente para aprobar');
      try { window.parent?.loadOverview?.(true); } catch {}
    } catch (err) { status(`❌ ${tainted(err)}`); }
    finally { S.busy = false; }
  }

  // ── Cambiar entre Reels y Feed ──
  let syncTimer = 0, factoryWas = null;
  async function setMode(feed) {
    if (!TPL()) return;
    build();
    S.on = feed;
    document.body.classList.toggle('ps-feed', feed);
    $('psRoot').hidden = !feed;
    document.querySelectorAll('#psModeSwitch button').forEach(b => b.classList.toggle('is-on', (b.dataset.mode === 'feed') === feed));
    // En Feed, la fábrica automática no arma reels con las fotos que subís
    const fm = $('factoryModeToggle');
    if (fm) {
      if (feed) { factoryWas = fm.checked; if (fm.checked) { fm.checked = false; fm.dispatchEvent(new Event('change', { bubbles: true })); } }
      else if (factoryWas) { fm.checked = true; fm.dispatchEvent(new Event('change', { bubbles: true })); }
    }
    clearInterval(syncTimer);
    if (!feed) return;
    clientLine();
    await loadBrand();
    if (!syncFromFactory()) refresh();
    syncTimer = setInterval(() => {
      syncFromFactory();
      const c = client();
      if ((c?.id || '') !== S.brandFor) loadBrand(true).then(() => { clientLine(); refresh(); });
    }, 900);
  }
  function addSwitch() {
    const top = document.querySelector('.topbar .top-right');
    if (!top || $('psModeSwitch')) return;
    const sw = document.createElement('div');
    sw.id = 'psModeSwitch'; sw.className = 'ps-switch'; sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Qué querés crear');
    sw.innerHTML = '<button type="button" data-mode="reels" class="is-on">🎬 Reels 9:16</button><button type="button" data-mode="feed">🖼 Feed · fotos 4:5</button>';
    sw.addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode === 'feed'); });
    top.prepend(sw);
  }
  function init() { addSwitch(); if (qs.get('mode') === 'fotos' || qs.get('mode') === 'feed') setTimeout(() => setMode(true), 500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.PhotoStudio = Object.freeze({ open: () => setMode(true), close: () => setMode(false) });
})();
