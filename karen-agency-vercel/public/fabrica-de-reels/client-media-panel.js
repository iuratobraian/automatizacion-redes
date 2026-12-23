/* client-media-panel.js — Material del cliente dentro de la Fábrica de Reels.
 * Muestra SOLO el material (videos, fotos, voces y música) del cliente en el que se está trabajando,
 * que llega en la dirección (?clientId=...). Sin cliente abierto no muestra nada.
 * Lo elegido entra a la Fábrica: videos y fotos al lote, música como pista y voces como voz en off.
 * También agrega en la cabecera el cliente actual y el acceso al panel de admin.
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  const CLIENT_ID = qs.get('clientId') || '';
  const CLIENT_NAME = qs.get('client') || '';
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const onBridge = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const token = () => {
    try { return (onBridge ? localStorage.getItem('karen_admin_bridge_token') : '') || localStorage.getItem('karen_admin_token') || ''; } catch { return ''; }
  };

  async function api(path, init = {}) {
    const res = await fetch(path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token()}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Tu sesión de admin venció: volvé a entrar al panel de admin.');
    if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  /** Guarda un audio ya subido en la biblioteca del cliente (lo usa VoxStudio). */
  async function saveAudio(payload) {
    if (!CLIENT_ID) throw new Error('No hay un cliente abierto.');
    return api(`/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}/audio`, { method: 'POST', body: JSON.stringify(payload) });
  }

  async function fetchMediaBlob(url) {
    const target = String(url || '').trim();
    const blocksCors = /(googleusercontent\.com|drive\.google\.com|cdninstagram\.com|fbcdn\.net)/i.test(target);
    if (!blocksCors) {
      try {
        const r = await fetch(target, { mode: 'cors' });
        if (r.ok) return await r.blob();
      } catch {}
    }
    const pr = await fetch(`/api/agency/admin/media-proxy?url=${encodeURIComponent(target)}`, {
      headers: { Authorization: `Bearer ${token()}` }
    });
    if (!pr.ok) throw new Error('No se pudo leer el archivo desde el proxy.');
    return await pr.blob();
  }

  async function asFile(item) {
    const blob = await fetchMediaBlob(item.url);
    const ext = (item.filename || '').split('.').pop() || (item.kind === 'image' ? 'jpg' : item.kind === 'audio' ? 'wav' : 'mp4');
    const name = item.filename && item.filename.includes('.') ? item.filename : `${item.id}.${ext}`;
    return new File([blob], name, { type: blob.type || (item.kind === 'image' ? 'image/jpeg' : item.kind === 'audio' ? 'audio/wav' : 'video/mp4') });
  }

  function injectFiles(inputId, files) {
    const input = $(inputId);
    if (!input || !files.length) return;
    const dt = new DataTransfer();
    files.forEach(f => dt.items.add(f));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ── Cabecera: cliente actual + acceso al admin ──
  function buildHeader() {
    const right = document.querySelector('.topbar .top-right');
    const toolsPanel = document.getElementById('toolsMenuPanel');
    if (!right || $('cmAdminLink')) return;
    if (CLIENT_ID && !$('cmClientPill')) {
      const pill = document.createElement('div');
      pill.id = 'cmClientPill';
      pill.className = 'cm-client-pill';
      pill.title = 'Cliente en el que estás trabajando';
      pill.innerHTML = `👤 ${esc(CLIENT_NAME || 'Cliente')}`;
      right.prepend(pill);
    }
    const admin = document.createElement('a');
    admin.id = 'cmAdminLink';
    admin.href = '/admin';
    admin.target = window.top !== window ? '_top' : '_self';
    admin.textContent = '🛡 Panel admin';
    if (toolsPanel) {
      admin.className = 'dropdown-item';
      admin.setAttribute('role', 'menuitem');
      toolsPanel.appendChild(admin);
    } else {
      admin.className = 'top-button';
      right.prepend(admin);
    }
  }

  // ── Panel ──
  const state = { items: [], filter: 'all', selected: new Set() };

  function buildButton() {
    const toolsPanel = document.getElementById('toolsMenuPanel');
    const host = document.querySelector('.quick-video-actions');
    if ((!toolsPanel && !host) || $('cmOpenBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'cmOpenBtn';
    btn.type = 'button';
    btn.className = toolsPanel ? 'dropdown-item' : 'secondary-btn cm-open-btn';
    if (toolsPanel) btn.setAttribute('role', 'menuitem');
    btn.textContent = CLIENT_ID ? '📁 Material del cliente' : '📁 Material (abrí un cliente)';
    btn.disabled = !CLIENT_ID;
    btn.title = CLIENT_ID ? `Fotos, videos y audios de ${CLIENT_NAME || 'este cliente'}` : 'Sin cliente abierto no se muestra material';
    btn.onclick = () => { document.getElementById('toolsMenuDropdown')?.removeAttribute('open'); state.filter = 'all'; open(); };
    if (toolsPanel) toolsPanel.appendChild(btn);
    else host.querySelector('.upload-cta-btn')?.after(btn);

    if (!$('cmAvatarQuickBtn')) {
      const avBtn = document.createElement('button');
      avBtn.id = 'cmAvatarQuickBtn';
      avBtn.type = 'button';
      avBtn.className = toolsPanel ? 'dropdown-item' : 'secondary-btn cm-open-btn';
      if (toolsPanel) avBtn.setAttribute('role', 'menuitem');
      avBtn.textContent = '🧑 Avatares del cliente';
      avBtn.disabled = !CLIENT_ID;
      avBtn.title = CLIENT_ID ? `Clips de Avatar Real (3s) de ${CLIENT_NAME || 'este cliente'}` : 'Sin cliente abierto';
      avBtn.onclick = () => { document.getElementById('toolsMenuDropdown')?.removeAttribute('open'); state.filter = 'avatar'; open(); };
      if (toolsPanel) toolsPanel.appendChild(avBtn);
      else btn.after(avBtn);
    }
  }

  function buildDialog() {
    if ($('cmDialog')) return;
    const d = document.createElement('dialog');
    d.id = 'cmDialog';
    d.className = 'cm-dialog';
    d.innerHTML = `
      <div class="cm-head">
        <div><small>Material de</small><strong>${esc(CLIENT_NAME || 'cliente')}</strong></div>
        <button type="button" class="cm-x" id="cmClose" aria-label="Cerrar">✕</button>
      </div>
      <div class="cm-tabs" id="cmTabs">
        <button type="button" data-f="all" class="is-on">Todo</button>
        <button type="button" data-f="avatar">🧑 Avatar</button>
        <button type="button" data-f="video">🎬 Videos</button>
        <button type="button" data-f="image">🖼 Fotos</button>
        <button type="button" data-f="voice">🎙 Voces</button>
        <button type="button" data-f="music">🎵 Música</button>
        <button type="button" data-f="unused">Sin usar</button>
      </div>
      <div class="cm-grid" id="cmGrid"><div class="cm-empty">Cargando…</div></div>
      <div class="cm-foot">
        <span id="cmStatus" class="cm-status"></span>
        <button type="button" class="secondary-btn" id="cmRefresh">↻</button>
        <button type="button" class="primary-btn" id="cmAdd" disabled>Agregar a la Fábrica</button>
      </div>`;
    document.body.appendChild(d);
    $('cmClose').onclick = () => d.close();
    $('cmRefresh').onclick = load;
    $('cmTabs').onclick = e => {
      const b = e.target.closest('[data-f]');
      if (!b) return;
      state.filter = b.dataset.f;
      [...$('cmTabs').children].forEach(x => x.classList.toggle('is-on', x === b));
      render();
    };
    $('cmGrid').onclick = e => {
      const del = e.target.closest('[data-del]');
      if (del) { e.stopPropagation(); return removeAudio(del.dataset.del); }
      const edit = e.target.closest('[data-edit-photo]');
      if (edit) { e.stopPropagation(); return editPhoto(edit.dataset.editPhoto); }
      const card = e.target.closest('[data-id]');
      if (!card) return;
      const id = card.dataset.id;
      state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
      card.classList.toggle('is-sel', state.selected.has(id));
      updateFoot();
    };
    $('cmAdd').onclick = addSelected;
  }

  function isAvatarItem(it) {
    return Boolean(it && (it.category === 'avatar' || it.groupId === 'folder_avatar' || it.isAvatarHook));
  }

  function filtered() {
    const f = state.filter;
    return state.items.filter(it => f === 'all' ? true
      : f === 'avatar' ? isAvatarItem(it)
        : f === 'voice' ? it.kind === 'audio' && it.role !== 'music'
          : f === 'music' ? it.kind === 'audio' && it.role === 'music'
            : f === 'unused' ? it.kind !== 'audio' && it.status !== 'used'
              : it.kind === f);
  }

  function card(it) {
    const sel = state.selected.has(it.id) ? ' is-sel' : '';
    const when = (it.uploadedAt || it.createdAt) ? new Date(it.uploadedAt || it.createdAt).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' }) : '';
    let media = '';
    if (it.kind === 'image') media = `<img loading="lazy" src="${esc(it.url)}" alt="">`;
    else if (it.kind === 'video') media = `<video src="${esc(it.url)}#t=0.5" muted preload="metadata" playsinline></video><span class="cm-badge">🎬</span>`;
    else media = `<div class="cm-audio"><span>${it.role === 'music' ? '🎵' : '🎙'}</span><audio src="${esc(it.url)}" controls preload="none"></audio></div>`;
    const label = it.kind === 'audio' ? (it.text || it.filename) : (it.avatarHook ? `🧑 ${it.avatarHook}` : (it.notes || it.filename));
    const photoState = it.photoEnhancement;
    return `<div class="cm-card${sel}" data-id="${esc(it.id)}" title="${esc(label)}">
      ${media}
      <div class="cm-meta"><span>${esc(String(label || '').slice(0, 60))}</span><small>${esc(when)}${isAvatarItem(it) ? ' · Avatar 3s' : ''}${it.status === 'used' ? ' · usado' : ''}${it.aiGenerated ? ' · IA' : ''}</small></div>
      ${it.kind === 'image' ? `<span class="cm-photo-state" title="${photoState ? 'Foto ya mejorada' + (photoState.filter && photoState.filter !== 'none' ? ' y con filtro' : '') : 'Foto sin mejorar'}">${photoState?.enhanced ? '✨' : ''}${photoState?.filter && photoState.filter !== 'none' ? '🎨' : ''}</span><button type="button" class="cm-edit-photo" data-edit-photo="${esc(it.id)}" title="Editar foto">✏️</button>` : ''}
      ${it.kind === 'audio' ? `<button type="button" class="cm-del" data-del="${esc(it.id)}" title="Borrar de la biblioteca">🗑</button>` : ''}
      <span class="cm-check">✓</span>
    </div>`;
  }

  async function editPhoto(id) {
    const item = state.items.find(x => x.id === id);
    if (!item || item.kind !== 'image' || !window.KSPhotoEnhance) return;
    try {
      $('cmStatus').textContent = '⏳ Abriendo editor…';
      const blob = await fetchMediaBlob(item.url);
      const source = new File([blob], item.filename || 'foto.jpg', { type: blob.type || 'image/jpeg' });
      const result = await window.KSPhotoEnhance.compare(source, { enhance: item.photoEnhancement?.enhanced !== false, filter: item.photoEnhancement?.filter || 'none' });
      if (!result?.file || result.file === source) return;
      $('cmStatus').textContent = '☁️ Guardando foto editada…';
      const uploaded = await window.KSDirectUpload.upload(result.file, { folder: `clientes/${CLIENT_ID}` });
      const saved = await api(`/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}/uploads/${encodeURIComponent(item.id)}`, {
        method: 'PUT', body: JSON.stringify({ url: uploaded.url, filename: result.file.name, photoEnhancement: result.enhancement || result.file.__ksPhotoEnhancement })
      });
      state.items = state.items.map(x => x.id === id ? { ...x, ...saved.upload } : x);
      render();
      window.parent?.postMessage({ type: 'karen:media-updated', clientId: CLIENT_ID, uploadId: id }, '*');
      $('cmStatus').textContent = '✅ Foto actualizada';
    } catch (err) { $('cmStatus').textContent = `❌ ${err.message}`; }
  }

  function render() {
    const list = filtered();
    $('cmGrid').innerHTML = list.length ? list.map(card).join('') : '<div class="cm-empty">No hay material en esta categoría.</div>';
    updateFoot();
  }

  function updateFoot() {
    const n = state.selected.size;
    $('cmAdd').disabled = !n;
    $('cmAdd').textContent = n ? `Agregar ${n} a la Fábrica` : 'Agregar a la Fábrica';
  }

  async function load() {
    $('cmGrid').innerHTML = '<div class="cm-empty">Cargando…</div>';
    try {
      const data = await api(`/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}/media`);
      state.items = (data.items || []).filter(x => x.status !== 'trashed');
      state.selected.clear();
      const c = state.items.reduce((a, it) => { a[it.kind] = (a[it.kind] || 0) + 1; return a; }, {});
      $('cmStatus').textContent = `${c.video || 0} videos · ${c.image || 0} fotos · ${c.audio || 0} audios`;
      render();
    } catch (err) {
      $('cmGrid').innerHTML = `<div class="cm-empty">❌ ${esc(err.message)}</div>`;
    }
  }

  async function removeAudio(id) {
    if (!confirm('¿Borrar este audio de la biblioteca del cliente?')) return;
    try {
      await api(`/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}/audio/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.items = state.items.filter(x => x.id !== id);
      state.selected.delete(id);
      render();
    } catch (err) { $('cmStatus').textContent = `❌ ${err.message}`; }
  }

  async function addSelected() {
    const chosen = state.items.filter(it => state.selected.has(it.id));
    if (!chosen.length) return;
    $('cmAdd').disabled = true;
    const studio = window.ReelStudio;
    try {
      const visual = chosen.filter(it => it.kind !== 'audio');
      const voices = chosen.filter(it => it.kind === 'audio' && it.role !== 'music');
      const music = chosen.filter(it => it.kind === 'audio' && it.role === 'music');
      if (visual.length) {
        $('cmStatus').textContent = `Trayendo ${visual.length} archivo(s)…`;
        const files = [];
        for (const it of visual) files.push(await asFile(it));
        injectFiles('mediaFiles', files);
      }
      if (music.length) injectFiles('audioFile', [await asFile(music[0])]);
      if (voices.length && window.StudioAudio?.setVoice) {
        const start = studio?.state.current || 0;
        for (let k = 0; k < voices.length; k++) {
          const idx = Math.min(start + k, Math.max(0, (studio?.state.rows.length || 1) - 1));
          await window.StudioAudio.setVoice(await asFile(voices[k]), idx);
        }
      }
      studio?.toast?.(`📁 ${chosen.length} archivo(s) del cliente agregados`);
      $('cmDialog').close();
    } catch (err) {
      $('cmStatus').textContent = `❌ ${err.message}`;
    } finally {
      $('cmAdd').disabled = false;
    }
  }

  function open() {
    if (!CLIENT_ID) return;
    buildDialog();
    const tabs = $('cmTabs');
    if (tabs) [...tabs.children].forEach(x => x.classList.toggle('is-on', x.dataset.f === state.filter));
    $('cmDialog').showModal();
    load();
  }

  function init() { buildHeader(); buildButton(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.ClientMedia = Object.freeze({ clientId: CLIENT_ID, clientName: CLIENT_NAME, saveAudio, open });
})();
