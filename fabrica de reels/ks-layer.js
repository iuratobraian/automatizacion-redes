/* ks-layer.js — Diseños KS dentro de la Fábrica (pestaña «Diseños KS ✦» en 2 · Diseño).
 * Un diseño es una capa de elementos (textos con las 5 tipografías, destacados, botones, etiquetas, íconos, logo)
 * que se dibuja ENCIMA de cada reel. Así se usan todas las herramientas de la Fábrica (clips, efectos, música,
 * línea de tiempo) y el diseño se edita en la vista previa: tocar, arrastrar, agrandar con las esquinas o la rueda.
 * Formato del lote: 🎬 Reel 9:16 · 📱 Historia 9:16 · 🖼 Feed 4:5 (en Feed se muestra la franja que se publica).
 * Reel → se exporta como siempre (video). Historia y Feed → también como imágenes, o se envían al cliente para aprobar.
 * Los elementos viven en row.cfg.ksElements (clave «ks:<id>» en la vista previa y en la línea de tiempo).
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const qs = new URLSearchParams(location.search);
  const TPL = () => window.KSTemplates;
  const RS = () => window.ReelStudio;
  const st = () => RS()?.state;
  const onBridge = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const token = () => { try { return (onBridge ? localStorage.getItem('karen_admin_bridge_token') : '') || localStorage.getItem('karen_admin_token') || ''; } catch { return ''; } };
  async function api(path, init = {}) {
    const res = await fetch(path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token()}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Tu sesión de admin venció: volvé a entrar al panel de admin.');
    if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  // ── Cliente (por la dirección o el cliente abierto en el admin) y su marca ──
  function parentClients() { try { return (window.parent !== window && window.parent.ksAdminClients?.()) || []; } catch { return []; } }
  let pickedClient = null;
  function client() {
    if (pickedClient) return pickedClient;
    if (qs.get('clientId')) return { id: qs.get('clientId'), name: qs.get('client') || 'Cliente' };
    try { const c = window.parent !== window && window.parent.currentClient?.(); if (c) return { id: c.id, name: c.businessName || c.name || c.igHandle || 'Cliente' }; } catch {}
    return null;
  }
  const K = { brand: null, brandFor: null, format: 'reel', previews: false };
  async function loadBrand(force) {
    const c = client();
    if (!force && K.brand && K.brandFor === (c?.id || '')) return;
    K.brandFor = c?.id || '';
    K.brand = { ...TPL().defaultBrand };
    if (c) {
      try {
        const d = await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/brand-kit`);
        Object.entries(d.brandKit || {}).forEach(([k, v]) => { if (v && k !== 'updatedAt') K.brand[k] = v; });
      } catch {}
    }
    if (K.brand.logoUrl) { try { K.brand._logo = await TPL().loadImage(K.brand.logoUrl); } catch {} }
    redraw();
  }

  // ── Dibujo dentro de la vista previa y de la exportación (llamado por app.js en cada cuadro) ──
  const LW = 540, LH = 960, FEED_H = LW * 1.25, FEED_TOP = (LH - FEED_H) / 2;
  const band = () => K.format === 'feed' ? { top: FEED_TOP, h: FEED_H } : { top: 0, h: LH };
  function mediaFor(row, t) {
    const s = st(); if (!row || !s) return null;
    let clip = null; try { clip = RS().activeClip?.(t); } catch {}
    if (!clip || clip.type !== 'image') clip = (row.clips || []).find(c => c.type === 'image') || null;
    return clip ? s.images[clip.mediaIndex]?.img || null : null;
  }
  function draw(ctx, row, t, hitBoxes, renderOpts = {}) {
    const els = row?.cfg?.ksElements;
    const ks = row?.cfg?.ks;
    if (!TPL() || (!els?.length && !ks)) return;
    const b = band(), k = LW / 1080;
    ctx.save();
    ctx.translate(0, b.top);
    ctx.scale(k, k);
    const boxes = TPL().drawLayer(ctx, els || [], K.brand, { height: b.h / k, t, shade: ks?.shade || 0, frame: ks?.frame, streaks: ks?.streaks, settle: !renderOpts.exporting && !st()?.playing, media: mediaFor(row, t) });
    ctx.restore();
    boxes.forEach(({ id, box }) => { hitBoxes[`ks:${id}`] = { x: box.x * k, y: b.top + box.y * k, w: box.w * k, h: box.h * k }; });
  }
  // Franja de Feed: en la vista previa se oscurece lo que queda afuera del 4:5
  function mask(ctx, renderOpts) {
    if (K.format !== 'feed' || renderOpts?.exporting) return;
    ctx.save();
    ctx.fillStyle = 'rgba(4,3,10,0.72)';
    ctx.fillRect(0, 0, LW, FEED_TOP); ctx.fillRect(0, FEED_TOP + FEED_H, LW, LH - FEED_TOP - FEED_H);
    ctx.strokeStyle = 'rgba(192,132,252,0.9)'; ctx.setLineDash([8, 6]); ctx.lineWidth = 1.5;
    ctx.strokeRect(1, FEED_TOP, LW - 2, FEED_H);
    ctx.setLineDash([]); ctx.fillStyle = '#e9d5ff'; ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('FEED 4:5 · lo que se publica', 12, FEED_TOP - 10);
    ctx.restore();
  }
  function redraw() { const s = st(); if (s && !s.exporting && !s.playing) RS().drawCurrent(s.scrubT || 0); }

  // ── Aplicar diseños ──
  const uid = () => `ks-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  function curRow() { const s = st(); return s?.rows?.[s.current] || null; }
  function applyPreset(row, presetId) {
    const fp = TPL().freePreset(presetId);
    if (!row || !fp) return;
    row.cfg ??= {};
    if (!row.cfg.ksBackup) row.cfg.ksBackup = { hook: row.hook || '', reveal: row.reveal || '', badge: row.badge || '' };
    const bk = row.cfg.ksBackup;
    const els = fp.elements.map(e => ({ ...e, id: uid(), start: 0, dur: 0, anim: 'pop' }));
    // El texto del guion entra en el diseño: gancho en el primer título y revelación en el subtítulo
    const firstTitle = els.find(e => e.kind === 'text' && ['titulo', 'destacado'].includes(e.font || 'titulo'));
    const sub = els.find(e => e.kind === 'text' && e.font === 'subtitulo');
    if (bk.hook && firstTitle && K.format !== 'feed') firstTitle.text = bk.hook;
    if (bk.reveal && sub && K.format !== 'feed') sub.text = bk.reveal;
    els.forEach((e, i) => { e.start = ['background', 'photo'].includes(e.kind) ? 0 : Math.min(2.4, i * 0.15); if (e.kind === 'background') e.anim = 'none'; if (e.kind === 'photo') e.anim = 'zoom'; });
    row.cfg.ksElements = els;
    row.cfg.ks = { preset: presetId, shade: fp.shade, frame: fp.frame, streaks: fp.streaks };
    // Los textos propios de la plantilla del reel se apagan (vuelven al quitar el diseño)
    row.hook = ''; row.reveal = ''; row.badge = '';
  }
  function removeDesign(row) {
    if (!row?.cfg) return;
    const bk = row.cfg.ksBackup;
    if (bk) { row.hook = bk.hook; row.reveal = bk.reveal; row.badge = bk.badge; }
    delete row.cfg.ksElements; delete row.cfg.ks; delete row.cfg.ksBackup;
  }
  function after(msg) {
    const s = st();
    s.selectedElement = null;
    RS().refreshAll?.();
    RS().changed?.();
    redraw(); panel();
    if (msg) RS().toast?.(msg);
  }

  // Una lámina por foto (Feed / Historia): cada foto de la biblioteca es un «reel» corto de 1 foto
  function slidesFromPhotos() {
    const s = st();
    if (!s.images.length) return RS().toast?.('Primero subí fotos con «↑ Subir medios» o «📁 Material del cliente».');
    const preset = K.lastPreset || 'libre_neon';
    const start = s.rows.length;
    s.images.forEach((im, mediaIndex) => {
      const row = { id: `ks-slide-${Date.now().toString(36)}-${mediaIndex}`, badge: '', hook: '', reveal: '', description: '', hashtags: '', clips: [{ type: 'image', mediaIndex, duration: 4 }], cfg: { clipTransition: 'none', clipSfx: 'none', ksFormat: K.format } };
      applyPreset(row, preset);
      row.cfg.ksBackup = { hook: '', reveal: '', badge: '' };
      s.rows.push(row);
    });
    s.current = start; s.selectedClipIdx = 0; s.scrubT = 1.2;
    if ($('to')) $('to').value = String(s.rows.length);
    after(`🖼 ${s.images.length} láminas creadas (una por foto). Editalas en la vista previa.`);
  }

  // ── Exportar imágenes (Feed 4:5 o Historia 9:16) y enviar al cliente ──
  async function stills(rowsIdx) {
    const s = st(), cv = $('canvas'), w0 = cv.width, h0 = cv.height, cur = s.current, t0 = s.scrubT || 0;
    const out = [];
    try {
      cv.width = 1080; cv.height = 1920;
      for (const i of rowsIdx) {
        s.current = i;
        const els = s.rows[i]?.cfg?.ksElements || [];
        const t = Math.max(1.4, ...els.map(e => (Number(e.start) || 0) + 0.6));
        RS().drawCurrent(t, { exporting: true, still: true, pixelWidth: 1080, pixelHeight: 1920 });
        const c = document.createElement('canvas');
        if (K.format === 'feed') { c.width = 1080; c.height = 1350; c.getContext('2d').drawImage(cv, 0, 285, 1080, 1350, 0, 0, 1080, 1350); }
        else { c.width = 1080; c.height = 1920; c.getContext('2d').drawImage(cv, 0, 0); }
        const blob = await new Promise((res, rej) => { try { c.toBlob(b => b ? res(b) : rej(new Error('vacía')), 'image/jpeg', 0.93); } catch (e) { rej(e); } });
        out.push(new File([blob], `${K.format}-${String(out.length + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg' }));
      }
    } finally {
      cv.width = w0; cv.height = h0; s.current = cur;
      RS().drawCurrent(t0);
    }
    return out;
  }
  const which = () => {
    const s = st();
    const sel = $('kslScope')?.value || 'design';
    const all = s.rows.map((_, i) => i);
    return sel === 'current' ? [s.current] : sel === 'all' ? all : all.filter(i => s.rows[i]?.cfg?.ksElements?.length);
  };
  const say = t => { if ($('kslStatus')) $('kslStatus').textContent = t || ''; };
  const tainted = err => (String(err?.message).includes('Tainted') || err?.name === 'SecurityError') ? 'Una foto no permite exportarse (viene de otro sitio). Subila con «↑ Subir medios».' : err.message;
  async function downloadStills() {
    const idx = which();
    if (!idx.length) return say('No hay láminas con diseño para exportar.');
    say('Preparando imágenes…');
    try {
      const files = await stills(idx);
      if (window.PostDesigner?.zip && files.length > 1) {
        const blob = await window.PostDesigner.zip(files.map(f => ({ name: f.name, blob: f })));
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${K.format}-${(client()?.name || 'lote').replace(/[^\w-]+/g, '-')}.zip`; a.click();
      } else files.forEach(f => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); });
      say(`⬇ ${files.length} imagen(es) descargadas`);
    } catch (err) { say(`❌ ${tainted(err)}`); }
  }
  async function sendToClient() {
    const c = client();
    if (!c) return say('Elegí el cliente (arriba en esta pestaña) para poder enviárselo.');
    const idx = which();
    if (!idx.length) return say('No hay láminas con diseño para enviar.');
    if (K.format === 'feed' && idx.length > 10) return say('Instagram admite hasta 10 láminas por carrusel: elegí menos.');
    try {
      say('Preparando imágenes…');
      const files = await stills(idx);
      const urls = [];
      for (let i = 0; i < files.length; i++) { say(`Subiendo ${i + 1} de ${files.length}…`); urls.push((await window.KSDirectUpload.upload(files[i], { folder: `clientes/${c.id}/${K.format === 'feed' ? 'carruseles' : 'historias'}` })).url); }
      const when = $('kslWhen')?.value ? new Date($('kslWhen').value).toISOString() : undefined;
      const first = st().rows[idx[0]]?.cfg?.ksElements?.find(e => e.kind === 'text')?.text || '';
      const title = String(first || (K.format === 'feed' ? `Carrusel ${files.length} fotos` : 'Historia')).replace(/\s+/g, ' ').slice(0, 80);
      if (K.format === 'feed') {
        await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/posts`, { method: 'POST', body: JSON.stringify({ type: 'feed', title, caption: $('kslCaption')?.value || '', mediaUrls: urls, scheduledAt: when, status: 'pending_approval' }) });
      } else {
        for (const u of urls) await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/posts`, { method: 'POST', body: JSON.stringify({ type: 'story', title, caption: '', mediaUrl: u, scheduledAt: when, status: 'pending_approval' }) });
      }
      say(`✅ Enviado a ${c.name} para aprobar (${files.length} ${K.format === 'feed' ? 'láminas en un carrusel' : 'historias'}).`);
      RS().toast?.('📤 Enviado al cliente para aprobar');
      try { window.parent?.loadOverview?.(true); } catch {}
    } catch (err) { say(`❌ ${tainted(err)}`); }
  }

  // ── Pestaña «Diseños KS ✦» en 2 · Diseño ──
  const FONT_LABEL = { titulo: 'Títulos · Montserrat ExtraBold', destacado: 'Destacado · Montserrat Bold Italic', subtitulo: 'Subtítulo · Poppins Medium', texto: 'Texto · DM Sans', manuscrita: 'Manuscrita · Caveat' };
  const ADD = [['text', '🔤 Texto'], ['manuscrita', '✍️ Frase'], ['destacado', '✨ Destacado'], ['button', '🔘 Botón'], ['badge', '🏷 Etiqueta'], ['icon', '⭐ Ícono'], ['iconRing', '💠 Ícono neón'], ['glowline', '➖ Línea'], ['logo', '🅺 Logo']];
  const ANIMS = [['pop', 'Pop'], ['fade', 'Aparecer'], ['slide-up', 'Subir'], ['slide-left', 'Entrar de costado'], ['zoom', 'Zoom'], ['none', 'Sin animación']];
  function newElement(kind) {
    const m = { text: { kind: 'text', text: 'Tu texto', font: 'titulo', size: 90 }, manuscrita: { kind: 'text', text: 'Tu frase', font: 'manuscrita', size: 90 }, destacado: { kind: 'text', text: 'DESTACADO', font: 'destacado', size: 100, gradient: true, glow: true },
      button: { kind: 'button', text: K.brand?.cta || '¡Hablemos!', size: 48 }, badge: { kind: 'badge', text: 'NUEVO', size: 40, style: 'filled' }, icon: { kind: 'icon', icon: 'star', size: 100, color: '#c084fc' },
      iconRing: { kind: 'iconRing', icon: 'megaphone', size: 90 }, glowline: { kind: 'glowline', size: 40 }, logo: { kind: 'logo', size: 80 } }[kind];
    return { id: uid(), x: 0.5, y: 0.5, start: Math.round((st()?.scrubT || 0) * 10) / 10, dur: 0, anim: 'pop', ...m };
  }
  const selected = () => { const key = st()?.selectedElement; if (!String(key || '').startsWith('ks:')) return null; const id = key.slice(3); return curRow()?.cfg?.ksElements?.find(e => e.id === id) || null; };

  function build() {
    if ($('panelKs')) return;
    const tabs = document.querySelector('[aria-label="Categorías de diseño"]');
    const effects = $('panelEffects');
    if (!tabs || !effects) return;
    const btn = document.createElement('button');
    btn.id = 'tabBtnKs'; btn.type = 'button'; btn.className = 'tab-btn ksl-tabbtn'; btn.setAttribute('role', 'tab'); btn.setAttribute('aria-selected', 'false'); btn.setAttribute('aria-controls', 'panelKs');
    btn.textContent = 'Diseños KS ✦';
    tabs.prepend(btn);
    const sec = document.createElement('section');
    sec.id = 'panelKs'; sec.className = 'tab-panel ksl'; sec.setAttribute('role', 'tabpanel'); sec.hidden = true;
    effects.after(sec);
    btn.addEventListener('click', () => showTab(true));
    tabs.querySelectorAll('.tab-btn').forEach(b => { if (b !== btn) b.addEventListener('click', () => showTab(false)); });
    sec.addEventListener('click', onClick);
    sec.addEventListener('input', onInput);
    sec.addEventListener('change', onInput);
  }
  function showTab(on) {
    const sec = $('panelKs'), btn = $('tabBtnKs');
    if (!sec) return;
    if (on) {
      document.querySelectorAll('[aria-label="Categorías de diseño"] .tab-btn').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
      sec.parentElement.querySelectorAll(':scope > .tab-panel').forEach(p => { p.hidden = p !== sec; });
      panel();
    } else { sec.hidden = true; btn.setAttribute('aria-selected', 'false'); }
  }

  function panel() {
    const sec = $('panelKs');
    if (!sec || sec.hidden) return;
    const row = curRow(), el = selected(), c = client(), list = parentClients();
    const fmtBtn = (k, l) => `<button type="button" class="ksl-seg${K.format === k ? ' is-on' : ''}" data-k="fmt" data-v="${k}">${l}</button>`;
    const presets = TPL().presets.map(p => `<button type="button" class="ksl-tpl${row?.cfg?.ks?.preset === p.id ? ' is-on' : ''}" data-k="preset" data-v="${p.id}"><canvas data-pv="${p.id}" width="90" height="${K.format === 'feed' ? 112 : 160}"></canvas><span>${esc(p.name)}</span></button>`).join('');
    let props = '<p class="ksl-hint">Tocá un elemento en la vista previa para editarlo. Arrastralo para moverlo; agrandalo con las esquinas o la rueda del mouse.</p>';
    if (el) {
      const color = /^#[0-9a-f]{6}$/i.test(el.color || '') ? el.color : '#ffffff';
      props = `<div class="ksl-props">
        ${['text', 'button', 'badge'].includes(el.kind) ? `<label class="ksl-field">Texto (Enter = otro renglón)<textarea data-el="text" rows="2">${esc(el.text || '')}</textarea></label>
          <label class="ksl-field">Tipografía<select data-el="font">${TPL().fonts.map(f => `<option value="${f}" ${(el.font || (el.kind === 'text' ? 'titulo' : 'subtitulo')) === f ? 'selected' : ''}>${FONT_LABEL[f]}</option>`).join('')}</select></label>` : ''}
        ${['icon', 'iconRing'].includes(el.kind) ? `<label class="ksl-field">Ícono<select data-el="icon">${TPL().icons.map(i => `<option ${el.icon === i ? 'selected' : ''}>${i}</option>`).join('')}</select></label>` : ''}
        ${['button', 'badge'].includes(el.kind) ? `<label class="ksl-field">Estilo<select data-el="style"><option value="neon" ${!el.style || el.style === 'neon' ? 'selected' : ''}>Neón</option><option value="filled" ${el.style === 'filled' ? 'selected' : ''}>Relleno de color</option><option value="white" ${el.style === 'white' ? 'selected' : ''}>Blanco</option></select></label>` : ''}
        <div class="ksl-row">
          ${el.kind !== 'logo' && el.kind !== 'iconRing' ? `<label class="ksl-color">Color<input type="color" data-el="color" value="${color}"></label>` : ''}
          ${el.kind === 'text' ? `<label class="ksl-check"><input type="checkbox" data-el="gradient" ${el.gradient ? 'checked' : ''}> Degradé</label><label class="ksl-check"><input type="checkbox" data-el="glow" ${el.glow ? 'checked' : ''}> Brillo</label>` : ''}
        </div>
        <label class="ksl-field">Entrada<select data-el="anim">${ANIMS.map(([k, l]) => `<option value="${k}" ${(el.anim || 'pop') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <div class="ksl-row"><label class="ksl-field ksl-num">Aparece (s)<input type="number" step="0.1" min="0" data-el="start" value="${Number(el.start) || 0}"></label><label class="ksl-field ksl-num">Dura (s, 0 = hasta el final)<input type="number" step="0.1" min="0" data-el="dur" value="${Number(el.dur) || 0}"></label></div>
        <label class="ksl-range">Girar<input type="range" min="-30" max="30" data-el="rot" value="${el.rot || 0}"></label>
        <div class="ksl-row"><button type="button" class="ksl-btn" data-k="elDup">⧉ Duplicar</button><button type="button" class="ksl-btn" data-k="elDel">🗑 Borrar</button></div>
      </div>`;
    }
    sec.innerHTML = `
      <div class="ksl-block"><div class="ksl-title">Formato de este lote</div>
        <div class="ksl-segs">${fmtBtn('reel', '🎬 Reel 9:16')}${fmtBtn('story', '📱 Historia 9:16')}${fmtBtn('feed', '🖼 Feed 4:5')}</div>
        <p class="ksl-hint">${K.format === 'feed' ? 'En la vista previa se marca la franja 4:5 que se publica en el feed.' : K.format === 'story' ? 'Historia: la vista previa es la pantalla completa del celular.' : 'Reel: se exporta como video en «4 · Exportar», con música y efectos.'}</p>
        <div class="ksl-row ksl-client">${list.length ? `Cliente: <select data-k="client"><option value="">— elegir —</option>${list.map(x => `<option value="${esc(x.id)}" ${c?.id === x.id ? 'selected' : ''}>${esc(x.businessName || x.name || x.igHandle || x.id)}</option>`).join('')}</select>` : c ? `Cliente: <strong>${esc(c.name)}</strong>` : '<span class="ksl-hint">Sin cliente: el diseño sale sin marca. Abrí la Fábrica desde un cliente para usar la suya.</span>'}</div>
      </div>
      <div class="ksl-block"><div class="ksl-title">Diseños</div>
        <div class="ksl-grid">${presets}</div>
        <div class="ksl-row"><button type="button" class="ksl-btn ksl-grad" data-k="applyAll" ${row?.cfg?.ks ? '' : 'disabled'}>Usar este diseño en todos los reels</button><button type="button" class="ksl-btn" data-k="remove" ${row?.cfg?.ks ? '' : 'disabled'}>Quitar diseño de este</button></div>
        ${K.format !== 'reel' ? '<button type="button" class="ksl-btn ksl-wide" data-k="slides">🖼 Una lámina por cada foto de la biblioteca</button>' : ''}
      </div>
      <div class="ksl-block"><div class="ksl-title">Agregar a la vista previa</div>
        <div class="ksl-chips">${ADD.map(([k, l]) => `<button type="button" class="ksl-chip" data-k="add" data-v="${k}">${l}</button>`).join('')}</div>
        <div class="ksl-row"><label class="ksl-range">Oscurecer foto<input type="range" min="0" max="90" data-ks="shade" value="${row?.cfg?.ks?.shade ?? 0}"></label></div>
        <div class="ksl-row"><label class="ksl-check"><input type="checkbox" data-ks="frame" ${row?.cfg?.ks?.frame ? 'checked' : ''}> Marco brillante</label><label class="ksl-check"><input type="checkbox" data-ks="streaks" ${row?.cfg?.ks?.streaks ? 'checked' : ''}> Trazos de luz</label></div>
        ${props}
      </div>
      <details class="ksl-block"><summary class="ksl-title">Marca del cliente (sigla, nombre, colores, logo)</summary>
        ${[['mono', 'Sigla'], ['name', 'Nombre'], ['tagline', 'Frase corta'], ['cta', 'Botón por defecto']].map(([k, l]) => `<label class="ksl-field">${l}<input data-b="${k}" value="${esc(K.brand?.[k] || '')}"></label>`).join('')}
        <div class="ksl-row"><label class="ksl-color">Principal<input type="color" data-b="accent" value="${esc(K.brand?.accent || '#8b3dff')}"></label><label class="ksl-color">Brillo<input type="color" data-b="accent2" value="${esc(K.brand?.accent2 || '#c084fc')}"></label></div>
        <label class="ksl-field">Logo (reemplaza la sigla)<input type="file" accept="image/*" data-k="logo"></label>
        <button type="button" class="ksl-btn ksl-grad" data-k="brandSave" ${c ? '' : 'disabled'}>💾 Guardar marca del cliente</button>
      </details>
      ${K.format !== 'reel' ? `<div class="ksl-block"><div class="ksl-title">${K.format === 'feed' ? 'Publicar en el feed' : 'Publicar como historia'}</div>
        <label class="ksl-field">Qué láminas<select id="kslScope"><option value="design">Todas las que tienen diseño</option><option value="current">Solo la que estoy viendo</option><option value="all">Todas las del lote</option></select></label>
        ${K.format === 'feed' ? '<label class="ksl-field">Texto de la publicación<textarea id="kslCaption" rows="2" placeholder="Caption (opcional)"></textarea></label>' : ''}
        <label class="ksl-field">Programar (opcional)<input id="kslWhen" type="datetime-local"></label>
        <div class="ksl-row"><button type="button" class="ksl-btn" data-k="download">⬇ Descargar imágenes</button><button type="button" class="ksl-btn ksl-grad" data-k="send">📤 Enviar al cliente para aprobar</button></div>
        <span id="kslStatus" class="ksl-hint"></span></div>` : '<p class="ksl-hint">Para exportar el video andá a «4 · Exportar» como siempre.</p>'}`;
    drawPreviews();
  }
  async function drawPreviews() {
    const s = st(), row = curRow();
    const im = row?.clips?.find(c => c.type === 'image') ? s.images[row.clips.find(c => c.type === 'image').mediaIndex]?.img : s.images[0]?.img;
    for (const p of TPL().presets) {
      const c = document.querySelector(`#panelKs canvas[data-pv="${p.id}"]`);
      if (!c) continue;
      const ctx = c.getContext('2d'), k = c.width / 1080, HH = c.height / k;
      ctx.fillStyle = '#16131f'; ctx.fillRect(0, 0, c.width, c.height);
      if (im) { const sc = Math.max(c.width / im.width, c.height / im.height); ctx.drawImage(im, (c.width - im.width * sc) / 2, (c.height - im.height * sc) / 2, im.width * sc, im.height * sc); }
      const fp = TPL().freePreset(p.id);
      ctx.save(); ctx.scale(k, k);
      TPL().drawLayer(ctx, fp.elements, K.brand, { height: HH, shade: fp.shade, frame: fp.frame, streaks: fp.streaks, media: im });
      ctx.restore();
    }
  }

  async function onClick(e) {
    const t = e.target.closest('[data-k]');
    if (!t || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type === 'file')) return;
    const a = t.dataset.k, v = t.dataset.v, row = curRow(), s = st();
    switch (a) {
      case 'fmt': K.format = v; s.ksFormat = v; if (row) { row.cfg ??= {}; } panel(); redraw(); break;
      case 'preset':
        if (!row) return RS().toast?.(K.format === 'reel' ? 'Creá o elegí un reel primero (1 · Guiones).' : 'Tocá «Una lámina por cada foto» o creá un reel primero.');
        K.lastPreset = v; applyPreset(row, v); after('✦ Diseño aplicado: tocá cualquier texto en la vista previa para editarlo'); break;
      case 'applyAll': {
        const src = row?.cfg; if (!src?.ks) return;
        s.rows.forEach(r => { if (r === row) return; applyPreset(r, src.ks.preset); r.cfg.ksElements = src.ksElements.map(x => ({ ...x, id: uid() })); r.cfg.ks = { ...src.ks }; });
        after(`✦ Diseño copiado a ${s.rows.length - 1} reel(s)`); break;
      }
      case 'remove': removeDesign(row); after('Diseño quitado de este reel'); break;
      case 'slides': slidesFromPhotos(); break;
      case 'add':
        if (!row) return RS().toast?.('Creá o elegí un reel primero.');
        row.cfg ??= {}; row.cfg.ksElements ??= []; row.cfg.ks ??= { shade: 0 };
        { const el = newElement(v); row.cfg.ksElements.push(el); s.selectedElement = `ks:${el.id}`; }
        RS().refreshSelection?.(); RS().changed?.(); redraw(); panel(); break;
      case 'elDup': { const el = selected(); if (!el) return; const c = { ...el, id: uid(), dx: (Number(el.dx) || 0) + 14, dy: (Number(el.dy) || 0) + 14 }; row.cfg.ksElements.push(c); s.selectedElement = `ks:${c.id}`; RS().changed?.(); redraw(); panel(); break; }
      case 'elDel': { const el = selected(); if (!el) return; row.cfg.ksElements = row.cfg.ksElements.filter(x => x !== el); s.selectedElement = null; RS().refreshSelection?.(); RS().changed?.(); redraw(); panel(); break; }
      case 'brandSave': { const c = client(); if (!c) return; try { const { _logo, ...b } = K.brand; await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/brand-kit`, { method: 'PUT', body: JSON.stringify(b) }); RS().toast?.(`💾 Marca guardada para ${c.name}`); } catch (err) { RS().toast?.(err.message); } break; }
      case 'download': downloadStills(); break;
      case 'send': sendToClient(); break;
    }
  }
  async function onInput(e) {
    const t = e.target, row = curRow();
    if (t.dataset.k === 'client') { if (e.type !== 'change') return; const f = parentClients().find(x => x.id === t.value); pickedClient = f ? { id: f.id, name: f.businessName || f.name || f.igHandle } : null; await loadBrand(true); panel(); return; }
    if (t.dataset.k === 'logo' && t.files?.[0]) {
      try { const up = await window.KSDirectUpload.upload(t.files[0], { folder: `clientes/${client()?.id || 'sin-cliente'}/marca` }); K.brand.logoUrl = up.url; K.brand._logo = await TPL().loadImage(up.url); redraw(); RS().toast?.('Logo listo: tocá «Guardar marca del cliente» para dejarlo fijo.'); } catch (err) { RS().toast?.(err.message); }
      return;
    }
    if (t.dataset.el) {
      const el = selected(); if (!el) return;
      const k = t.dataset.el;
      el[k] = t.type === 'checkbox' ? t.checked : (t.type === 'range' || t.type === 'number') ? Number(t.value) : t.value;
      redraw();
      if (e.type === 'change') { RS().changed?.(); if (k === 'start' || k === 'dur') RS().renderLayersTimeline?.(); }
    } else if (t.dataset.ks && row) {
      row.cfg ??= {}; row.cfg.ks ??= {};
      row.cfg.ks[t.dataset.ks] = t.type === 'checkbox' ? t.checked : Number(t.value);
      redraw(); if (e.type === 'change') RS().changed?.();
    } else if (t.dataset.b) {
      K.brand[t.dataset.b] = t.value; redraw();
      if (e.type === 'change') drawPreviews();
    }
  }

  // Doble clic sobre un elemento de diseño: abre su edición en esta pestaña (en vez de la línea de tiempo)
  function bindPreview() {
    const cv = $('canvas');
    if (!cv) return;
    cv.addEventListener('dblclick', e => {
      if (!String(st()?.selectedElement || '').startsWith('ks:')) return;
      e.stopImmediatePropagation();
      open();
    }, true);
    let last = '';
    setInterval(() => {
      const key = String(st()?.selectedElement || '') + '|' + (st()?.current ?? '');
      if (key !== last) { last = key; panel(); }
      const fmt = st()?.ksFormat; if (fmt && fmt !== K.format) { K.format = fmt; panel(); }
      const c = client(); if ((c?.id || '') !== K.brandFor) loadBrand(true).then(panel);
    }, 400);
  }

  function open(format) {
    if (format) { K.format = format; if (st()) st().ksFormat = format; }
    RS()?.showStep?.('designCard');
    showTab(true);
    $('panelKs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    redraw();
  }

  function init() {
    if (!RS() || !TPL()) return setTimeout(init, 300);
    TPL().loadFonts();
    build();
    bindPreview();
    loadBrand(true);
    const m = qs.get('mode');
    if (m === 'fotos' || m === 'feed') setTimeout(() => open('feed'), 400);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KSLayer = Object.freeze({ draw, mask, open, format: () => K.format });
})();
