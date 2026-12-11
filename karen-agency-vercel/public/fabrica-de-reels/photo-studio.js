/* photo-studio.js — Estudio de fotos de la Fábrica: carruseles de FEED solo con fotos.
 * 1) Elegís fotos (material del cliente o de tu compu)  2) cada lámina con su plantilla y sus textos
 * 3) editás la foto (zoom, encuadre, luz, color)  4) marca del cliente (KS · nombre · frase · colores · logo)
 * 5) Descargás todo o lo mandás al cliente como carrusel listo para aprobar y publicar.
 * Dibuja con KSTemplates (/agency-assets/ks-templates.js). Formato 1080 × 1350 (4:5).
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  const CLIENT_ID = qs.get('clientId') || '';
  const CLIENT_NAME = qs.get('client') || '';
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
  const ADJ0 = { zoom: 100, x: 0, y: 0, bright: 100, contrast: 100, sat: 100, warm: 0, bw: false };
  const PRESETS = {
    natural: { name: 'Natural', a: {} },
    vivo: { name: 'Vivo', a: { contrast: 112, sat: 125, bright: 104 } },
    calido: { name: 'Cálido', a: { warm: 30, sat: 110, bright: 104 } },
    frio: { name: 'Frío', a: { warm: -25, contrast: 108 } },
    suave: { name: 'Suave', a: { contrast: 90, bright: 108, sat: 92 } },
    dramatico: { name: 'Dramático', a: { contrast: 130, bright: 92, sat: 90 } },
    bn: { name: 'Blanco y negro', a: { bw: true, contrast: 115 } }
  };
  const FIELD_LABEL = { title: 'Título', highlight: 'Palabra destacada (violeta)', subtitle: 'Subtítulo / texto', script: 'Frase manuscrita', badge: 'Etiqueta (ej. NUEVO, TIPS)', cta: 'Botón / llamado a la acción', bullets: 'Beneficios (uno por renglón)', services: 'Servicios con ícono (uno por renglón)' };

  const S = { slides: [], cur: 0, brand: null, brandSaved: null, media: [], tab: 'plantilla', busy: false, picks: new Set() };
  const newSlide = (img, url, template) => ({ template: template || (S.slides[S.slides.length - 1]?.template) || 'foto_izquierda', img, url, adjust: { ...ADJ0 }, ...JSON.parse(JSON.stringify(TPL().defaults)) });

  // ── Interfaz ──
  function build() {
    if ($('psDialog')) return;
    const d = document.createElement('dialog');
    d.id = 'psDialog'; d.className = 'ps-dialog';
    d.innerHTML = `
      <header class="ps-head">
        <div><strong>🖼 Estudio de fotos · carrusel de feed</strong><small>${CLIENT_ID ? `Cliente: ${esc(CLIENT_NAME || 'cliente')}` : 'Sin cliente abierto: podés descargar, pero no enviar'}</small></div>
        <button type="button" class="ps-x" data-ps="close" aria-label="Cerrar">✕</button>
      </header>
      <div class="ps-body">
        <aside class="ps-left">
          <div class="ps-addrow">
            <button type="button" class="ps-btn ps-grad" data-ps="pickClient" ${CLIENT_ID ? '' : 'disabled'}>📁 Fotos del cliente</button>
            <label class="ps-btn">💻 De mi compu<input id="psFiles" type="file" accept="image/*" multiple hidden></label>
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
        <button type="button" class="ps-btn ps-grad" data-ps="send" ${CLIENT_ID ? '' : 'disabled'}>📤 Enviar al cliente para aprobar</button>
      </footer>
      <dialog id="psPick" class="ps-pick"><header class="ps-head"><strong>Fotos de ${esc(CLIENT_NAME || 'el cliente')}</strong><button type="button" class="ps-x" data-ps="pickClose">✕</button></header>
        <div id="psPickGrid" class="ps-pickgrid"></div>
        <footer class="ps-foot"><span id="psPickInfo" class="ps-status"></span><button type="button" class="ps-btn ps-grad" data-ps="pickAdd">Agregar al carrusel</button></footer></dialog>`;
    document.body.appendChild(d);
    d.addEventListener('click', onClick);
    d.addEventListener('input', onInput);
    d.addEventListener('change', onInput);
    $('psFiles').addEventListener('change', async (e) => {
      const files = [...e.target.files]; e.target.value = '';
      for (const f of files) { try { const img = await TPL().loadImage(f); S.slides.push(newSlide(img, '')); } catch {} }
      S.cur = Math.max(0, S.slides.length - 1); refresh();
    });
  }

  function thumbs() {
    $('psThumbs').innerHTML = S.slides.map((s, i) => `
      <div class="ps-thumb${i === S.cur ? ' is-on' : ''}" data-ps="go" data-i="${i}" draggable="true">
        <canvas data-th="${i}" width="216" height="270"></canvas><span>${i + 1}</span>
        <div class="ps-tacts"><button type="button" data-ps="up" data-i="${i}" title="Subir">↑</button><button type="button" data-ps="dup" data-i="${i}" title="Duplicar">⧉</button><button type="button" data-ps="del" data-i="${i}" title="Quitar">🗑</button></div>
      </div>`).join('') || '<p class="ps-empty">Agregá fotos para empezar. Cada foto es una lámina del carrusel (hasta 10).</p>';
    $('psCount').textContent = S.slides.length ? `Lámina ${S.cur + 1} de ${S.slides.length}` : '';
  }

  let drawTimer = 0;
  function draw() {
    clearTimeout(drawTimer);
    drawTimer = setTimeout(async () => {
      const cv = $('psCanvas'); const s = S.slides[S.cur];
      if (!s) { const ctx = cv.getContext('2d'); ctx.fillStyle = '#0b0712'; ctx.fillRect(0, 0, cv.width, cv.height); return; }
      const out = await TPL().render(s, S.brand, { index: S.cur, total: S.slides.length });
      cv.getContext('2d').drawImage(out, 0, 0);
      const th = document.querySelector(`#psThumbs canvas[data-th="${S.cur}"]`);
      if (th) th.getContext('2d').drawImage(out, 0, 0, th.width, th.height);
    }, 60);
  }
  async function drawAllThumbs() {
    for (let i = 0; i < S.slides.length; i++) {
      const th = document.querySelector(`#psThumbs canvas[data-th="${i}"]`);
      if (!th) continue;
      const out = await TPL().render(S.slides[i], S.brand, { index: i, total: S.slides.length });
      th.getContext('2d').drawImage(out, 0, 0, th.width, th.height);
    }
  }

  function panel() {
    const s = S.slides[S.cur];
    document.querySelectorAll('#psDialog .ps-tabs button').forEach(b => b.classList.toggle('is-on', b.dataset.tab === S.tab));
    const P = $('psPanel');
    if (S.tab === 'marca') return void (P.innerHTML = brandPanel());
    if (!s) return void (P.innerHTML = '<p class="ps-empty">Primero agregá una lámina.</p>');
    if (S.tab === 'plantilla') {
      P.innerHTML = `<div class="ps-tplgrid">${TPL().list.map(t => `<button type="button" class="ps-tpl${t.id === s.template ? ' is-on' : ''}" data-ps="tpl" data-id="${t.id}"><canvas data-tp="${t.id}" width="108" height="135"></canvas><span>${esc(t.name)}</span></button>`).join('')}</div>
        <button type="button" class="ps-btn" data-ps="tplAll">Usar esta plantilla en todas las láminas</button>`;
      tplPreviews(s);
    } else if (S.tab === 'textos') {
      const t = TPL().list.find(x => x.id === s.template) || TPL().list[0];
      P.innerHTML = t.fields.map(f => {
        const v = f === 'bullets' ? (s.bullets || []).join('\n') : f === 'services' ? (s.services || []).map(x => `${x.icon} | ${x.label}`).join('\n') : (s[f] ?? '');
        const multi = f === 'bullets' || f === 'services' || f === 'subtitle';
        return `<label class="ps-field">${FIELD_LABEL[f]}${multi ? `<textarea data-f="${f}" rows="${f === 'subtitle' ? 2 : 4}">${esc(v)}</textarea>` : `<input data-f="${f}" value="${esc(v)}">`}</label>`;
      }).join('') + (t.fields.includes('services') ? `<p class="ps-hint">Íconos: ${TPL().icons.join(', ')}. Formato: <code>cart | Tiendas Online</code></p>` : '')
        + '<button type="button" class="ps-btn" data-ps="textAll">Copiar estos textos a todas</button>';
    } else if (S.tab === 'foto') {
      const a = s.adjust;
      const sl = (k, l, min, max) => `<label class="ps-range">${l}<input type="range" data-adj="${k}" min="${min}" max="${max}" value="${a[k]}"><output>${a[k]}</output></label>`;
      P.innerHTML = (s.img ? '' : '<p class="ps-empty">Esta lámina no tiene foto.</p>')
        + `<div class="ps-presets">${Object.entries(PRESETS).map(([k, p]) => `<button type="button" class="ps-chip" data-ps="preset" data-id="${k}">${p.name}</button>`).join('')}</div>`
        + sl('zoom', 'Zoom', 100, 250) + sl('x', 'Mover ← →', -100, 100) + sl('y', 'Mover ↑ ↓', -100, 100)
        + sl('bright', 'Brillo', 50, 160) + sl('contrast', 'Contraste', 50, 170) + sl('sat', 'Color', 0, 200) + sl('warm', 'Calidez', -60, 60)
        + `<label class="ps-check"><input type="checkbox" data-adj="bw" ${a.bw ? 'checked' : ''}> Blanco y negro</label>
           <div class="ps-row"><button type="button" class="ps-btn" data-ps="adjReset">Volver a la original</button><button type="button" class="ps-btn" data-ps="adjAll">Aplicar a todas</button></div>`;
    }
  }
  async function tplPreviews(s) {
    for (const t of TPL().list) {
      const c = document.querySelector(`#psPanel canvas[data-tp="${t.id}"]`);
      if (!c) continue;
      const out = await TPL().render({ ...s, template: t.id }, S.brand);
      c.getContext('2d').drawImage(out, 0, 0, c.width, c.height);
    }
  }
  function brandPanel() {
    const b = { ...TPL().defaultBrand, ...(S.brand || {}) };
    const f = (k, l, ph = '') => `<label class="ps-field">${l}<input data-b="${k}" value="${esc(b[k] || '')}" placeholder="${esc(ph)}"></label>`;
    return `<p class="ps-hint">Esta marca aparece en las láminas de <strong>${esc(CLIENT_NAME || 'este cliente')}</strong>. Cada cliente tiene la suya.</p>
      ${f('mono', 'Sigla (ej. KS)')}${f('name', 'Nombre de la marca')}${f('tagline', 'Frase corta debajo')}${f('signature', 'Firma manuscrita')}${f('cta', 'Botón por defecto')}
      <div class="ps-row"><label class="ps-color">Color principal<input type="color" data-b="accent" value="${esc(b.accent)}"></label><label class="ps-color">Color de brillo<input type="color" data-b="accent2" value="${esc(b.accent2)}"></label></div>
      <label class="ps-field">Logo (opcional, reemplaza la sigla)<input id="psLogo" type="file" accept="image/png,image/webp,image/svg+xml,image/jpeg"></label>
      ${b.logoUrl ? `<div class="ps-row"><img src="${esc(b.logoUrl)}" alt="" class="ps-logo"><button type="button" class="ps-btn" data-ps="logoRemove">Quitar logo</button></div>` : ''}
      <div class="ps-row"><button type="button" class="ps-btn ps-grad" data-ps="brandSave" ${CLIENT_ID ? '' : 'disabled'}>💾 Guardar marca del cliente</button><button type="button" class="ps-btn" data-ps="brandAgency">Usar la de la agencia</button></div>`;
  }
  function refresh() { thumbs(); panel(); draw(); drawAllThumbs(); }

  // ── Acciones ──
  const status = (t) => { $('psStatus').textContent = t || ''; };
  async function onClick(e) {
    const tab = e.target.closest('[data-tab]');
    if (tab) { S.tab = tab.dataset.tab; panel(); return; }
    const el = e.target.closest('[data-ps]');
    if (!el) return;
    const a = el.dataset.ps, i = Number(el.dataset.i), s = S.slides[S.cur];
    if (['up', 'dup', 'del'].includes(a)) e.stopPropagation();
    switch (a) {
      case 'close': $('psDialog').close(); break;
      case 'addBlank': S.slides.push(newSlide(null, '', 'gracias')); S.cur = S.slides.length - 1; refresh(); break;
      case 'go': S.cur = i; thumbs(); panel(); draw(); break;
      case 'prev': S.cur = Math.max(0, S.cur - 1); thumbs(); panel(); draw(); break;
      case 'next': S.cur = Math.min(S.slides.length - 1, S.cur + 1); thumbs(); panel(); draw(); break;
      case 'up': if (i > 0) { [S.slides[i - 1], S.slides[i]] = [S.slides[i], S.slides[i - 1]]; S.cur = i - 1; refresh(); } break;
      case 'dup': S.slides.splice(i + 1, 0, { ...S.slides[i], adjust: { ...S.slides[i].adjust } }); S.cur = i + 1; refresh(); break;
      case 'del': S.slides.splice(i, 1); S.cur = Math.max(0, Math.min(S.cur, S.slides.length - 1)); refresh(); break;
      case 'tpl': s.template = el.dataset.id; panel(); draw(); break;
      case 'tplAll': S.slides.forEach(x => { if (x.img || !TPL().list.find(t => t.id === s.template)?.photo) x.template = s.template; }); refresh(); break;
      case 'textAll': S.slides.forEach(x => { ['title', 'highlight', 'subtitle', 'script', 'badge', 'cta'].forEach(k => { x[k] = s[k]; }); x.bullets = [...(s.bullets || [])]; x.services = JSON.parse(JSON.stringify(s.services || [])); }); refresh(); break;
      case 'preset': s.adjust = { ...ADJ0, zoom: s.adjust.zoom, x: s.adjust.x, y: s.adjust.y, ...PRESETS[el.dataset.id].a }; panel(); draw(); break;
      case 'adjReset': s.adjust = { ...ADJ0 }; panel(); draw(); break;
      case 'adjAll': S.slides.forEach(x => { x.adjust = { ...s.adjust, zoom: x.adjust.zoom, x: x.adjust.x, y: x.adjust.y }; }); refresh(); break;
      case 'pickClient': openPicker(); break;
      case 'pickClose': $('psPick').close(); break;
      case 'pickAdd': addPicked(); break;
      case 'logoRemove': S.brand = { ...(S.brand || {}), logoUrl: '' }; delete S.brand._logo; panel(); refresh(); break;
      case 'brandAgency': S.brand = { ...TPL().defaultBrand, ...(S.agencyBrand || {}) }; panel(); refresh(); break;
      case 'brandSave': saveBrand(); break;
      case 'zip': downloadAll(); break;
      case 'send': sendToClient(); break;
    }
    if (el.closest('#psPickGrid')) {
      const id = el.dataset.id;
      S.picks.has(id) ? S.picks.delete(id) : S.picks.add(id);
      el.classList.toggle('is-sel', S.picks.has(id));
      $('psPickInfo').textContent = S.picks.size ? `${S.picks.size} elegidas` : '';
    }
  }
  async function onInput(e) {
    const t = e.target, s = S.slides[S.cur];
    if (t.id === 'psLogo' && t.files?.[0]) return uploadLogo(t.files[0]);
    if (t.dataset.f && s) {
      const f = t.dataset.f;
      if (f === 'bullets') s.bullets = t.value.split('\n').map(x => x.trim()).filter(Boolean);
      else if (f === 'services') s.services = t.value.split('\n').map(x => { const [ic, ...rest] = x.split('|'); const label = rest.join('|').trim(); return label ? { icon: ic.trim(), label } : { icon: '', label: ic.trim() }; }).filter(x => x.label);
      else s[f] = t.value;
      draw();
    } else if (t.dataset.adj && s) {
      s.adjust[t.dataset.adj] = t.type === 'checkbox' ? t.checked : Number(t.value);
      const o = t.parentElement.querySelector('output'); if (o) o.textContent = t.value;
      draw();
    } else if (t.dataset.b) {
      S.brand = { ...(S.brand || TPL().defaultBrand), [t.dataset.b]: t.value };
      if (e.type === 'change') refresh(); else draw();
    }
  }

  // ── Material del cliente ──
  async function openPicker() {
    S.picks.clear();
    $('psPick').showModal();
    $('psPickGrid').innerHTML = '<p class="ps-empty">Cargando fotos…</p>';
    try {
      const data = await api(`/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}/media`);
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
    for (const it of chosen) {
      try { const img = await TPL().loadImage(it.url); S.slides.push(newSlide(img, it.url)); } catch { $('psPickInfo').textContent = `No se pudo abrir una foto (${it.filename || it.id}).`; }
    }
    S.cur = Math.max(0, S.slides.length - chosen.length);
    $('psPick').close();
    refresh();
  }

  // ── Marca ──
  async function loadBrand() {
    if (!CLIENT_ID) { S.brand = { ...TPL().defaultBrand }; return; }
    try {
      const d = await api(`/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}/brand-kit`);
      S.agencyBrand = d.agencyBrandKit || null;
      const clean = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v));
      S.brand = { ...TPL().defaultBrand, ...clean(d.agencyBrandKit), ...(d.brandKit ? { signature: '' } : {}), ...clean(d.brandKit) };
    } catch { S.brand = { ...TPL().defaultBrand }; }
  }
  async function saveBrand() {
    try {
      const { _logo, ...b } = S.brand || {};
      await api(`/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}/brand-kit`, { method: 'PUT', body: JSON.stringify(b) });
      status('✅ Marca guardada para este cliente');
    } catch (err) { status(`❌ ${err.message}`); }
  }
  async function uploadLogo(file) {
    status('Subiendo logo…');
    try {
      const up = await window.KSDirectUpload.upload(file, { folder: `clientes/${CLIENT_ID || 'agencia'}/marca` });
      S.brand = { ...(S.brand || {}), logoUrl: up.url }; delete S.brand._logo;
      status('Logo listo. Tocá «Guardar marca del cliente» para dejarlo fijo.');
      panel(); refresh();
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
  async function downloadAll() {
    if (!guard()) return;
    S.busy = true;
    try {
      const files = await renderAll();
      if (window.PostDesigner?.zip) {
        const blob = await window.PostDesigner.zip(files.map(f => ({ name: f.name, blob: f })));
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `carrusel-${(CLIENT_NAME || 'feed').replace(/[^\w-]+/g, '-')}.zip`; a.click();
      } else files.forEach(f => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); });
      status(`⬇ ${files.length} láminas descargadas`);
    } catch (err) { status(`❌ ${err.message.includes('Tainted') || err.name === 'SecurityError' ? 'Una foto no permite exportarse (viene de otro sitio). Subila desde tu compu.' : err.message}`); }
    finally { S.busy = false; }
  }
  async function sendToClient() {
    if (!CLIENT_ID || !guard()) return;
    S.busy = true;
    try {
      const files = await renderAll();
      const urls = [];
      for (let i = 0; i < files.length; i++) {
        status(`Subiendo ${i + 1} de ${files.length}…`);
        const up = await window.KSDirectUpload.upload(files[i], { folder: `clientes/${CLIENT_ID}/carruseles` });
        urls.push(up.url);
      }
      const when = $('psWhen').value ? new Date($('psWhen').value).toISOString() : undefined;
      const first = S.slides[0];
      await api(`/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}/posts`, {
        method: 'POST',
        body: JSON.stringify({ type: 'feed', title: [first.title, first.highlight].filter(Boolean).join(' ').slice(0, 80) || `Carrusel ${files.length} fotos`, caption: $('psCaption').value, mediaUrls: urls, scheduledAt: when, status: 'pending_approval' })
      });
      status(`✅ Carrusel de ${files.length} láminas enviado: el cliente lo ve para aprobar.`);
      window.ReelStudio?.toast?.('📤 Carrusel enviado al cliente para aprobar');
    } catch (err) { status(`❌ ${err.message}`); }
    finally { S.busy = false; }
  }

  async function open() {
    if (!TPL()) { alert('Falta cargar las plantillas. Recargá la página.'); return; }
    build();
    $('psDialog').showModal();
    if (!S.brand) { await loadBrand(); }
    refresh();
  }

  function addButton() {
    const host = document.querySelector('.quick-video-actions');
    if (!host || $('psOpenBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'psOpenBtn'; btn.type = 'button'; btn.className = 'secondary-btn ps-open-btn';
    btn.textContent = '🖼 Carrusel de fotos (feed)';
    btn.title = 'Armar un carrusel solo con fotos, con plantillas y la marca del cliente';
    btn.onclick = open;
    host.appendChild(btn);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();
  if (qs.get('mode') === 'fotos') setTimeout(open, 600);
  window.PhotoStudio = Object.freeze({ open });
})();
