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
    const file = new File([blob], name, { type: blob.type || (item.kind === 'image' ? 'image/jpeg' : item.kind === 'audio' ? 'audio/wav' : 'video/mp4') });
    if (item.kind === 'video') {
      const av = isAvatarItem(item);
      const cl = isCloneItem(item);
      if (av || cl) {
        const phraseText = String(item.phraseText || item.avatarPhrase || item.clonePhrase || '').trim();
        file.__ksMeta = {
          isAvatar: av,
          isClone: cl,
          singlePhrase: Boolean(item.singlePhrase ?? (phraseText && !phraseText.includes(' | ') && item.cloneType !== 'complete')),
          phraseText,
          avatarPhrase: item.avatarPhrase || '',
          clonePhrase: item.clonePhrase || '',
          avatarFn: item.avatarFn || '',
          avatarUniversal: Boolean(item.avatarUniversal),
          avatarRole: item.avatarRole || '',
          avatarCloser: Boolean(item.avatarCloser),
          sharedWardrobe: Boolean(item.sharedWardrobe),
          look: item.look || (cl ? 'clon' : av ? 'avatar' : ''),
          uploadId: item.id || '',
          sourceUrl: item.url || '',
          spokenRole: item.spokenRole || ''
        };
      }
    }
    return file;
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
  const state = { items: [], filter: 'all', usage: 'all', selected: new Set(), loadSeq: 0 };

  function isUsed(it) {
    return Boolean(it && (it.status === 'used' || it.status === 'published'));
  }

  function buildButton() {
    const toolsPanel = document.getElementById('toolsMenuPanel');
    const host = document.querySelector('.quick-video-actions');
    if ((!toolsPanel && !host) || $('cmOpenBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'cmOpenBtn';
    btn.type = 'button';
    btn.className = host ? 'secondary-btn cm-open-btn fx-pillbtn' : 'dropdown-item';
    if (!host && toolsPanel) btn.setAttribute('role', 'menuitem');
    btn.textContent = CLIENT_ID ? '📂 Ver contenido' : '📂 Ver contenido (abrí un cliente)';
    btn.disabled = !CLIENT_ID;
    btn.title = CLIENT_ID ? `Ver y elegir fotos, videos y audios de ${CLIENT_NAME || 'este cliente'}` : 'Sin cliente abierto no se muestra material';
    btn.onclick = () => {
      document.getElementById('toolsMenuDropdown')?.removeAttribute('open');
      state.filter = 'all';
      state.usage = 'all';
      open();
    };
    if (host) {
      const uploadBtn = host.querySelector('.upload-cta-btn');
      if (uploadBtn) uploadBtn.after(btn);
      else host.prepend(btn);
    } else {
      toolsPanel.appendChild(btn);
    }

    if (!$('cmAvatarQuickBtn')) {
      const avBtn = document.createElement('button');
      avBtn.id = 'cmAvatarQuickBtn';
      avBtn.type = 'button';
      avBtn.className = toolsPanel ? 'dropdown-item' : 'secondary-btn cm-open-btn';
      if (toolsPanel) avBtn.setAttribute('role', 'menuitem');
      avBtn.textContent = '🧑 Avatares del cliente';
      avBtn.disabled = !CLIENT_ID;
      avBtn.title = CLIENT_ID ? `Clips de Avatar Real (3s) de ${CLIENT_NAME || 'este cliente'}` : 'Sin cliente abierto';
      avBtn.onclick = () => {
        document.getElementById('toolsMenuDropdown')?.removeAttribute('open');
        state.filter = 'avatar';
        state.usage = 'all';
        open();
      };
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
        <div><small>Contenido de</small><strong>${esc(CLIENT_NAME || 'cliente')}</strong></div>
        <button type="button" class="cm-x" id="cmClose" aria-label="Cerrar">✕</button>
      </div>
      <div class="cm-tabs" id="cmTabs">
        <button type="button" data-f="all" class="is-on">Todo</button>
        <button type="button" data-f="video">🎬 Videos</button>
        <button type="button" data-f="image">🖼 Fotos</button>
        <button type="button" data-f="avatar">🧑 Avatar</button>
        <button type="button" data-f="clone">🎙️ MI Clon</button>
        <button type="button" data-f="voice">🎙 Voces</button>
        <button type="button" data-f="music">🎵 Música</button>
        <button type="button" data-f="ads">📣 Publicidad</button>
      </div>
      <div class="cm-usage-bar" id="cmUsageTabs" role="group" aria-label="Filtrar por estado de uso">
        <span class="cm-usage-label">Estado:</span>
        <button type="button" data-u="all" class="is-on">Todos</button>
        <button type="button" data-u="unused">No usados</button>
        <button type="button" data-u="used">Usados</button>
        <button type="button" class="cm-sec-action cm-clear-sel" id="cmClearSel" hidden>Limpiar selección</button>
      </div>
      <div class="cm-body" id="cmGrid"><div class="cm-empty">Cargando…</div></div>
      <div class="cm-foot">
        <span id="cmStatus" class="cm-status"></span>
        <button type="button" class="secondary-btn" id="cmRefresh" title="Actualizar contenido">↻</button>
        <button type="button" class="primary-btn" id="cmAdd" disabled>Agregar a la Fábrica</button>
      </div>`;
    document.body.appendChild(d);
    $('cmClose').onclick = () => d.close();
    $('cmRefresh').onclick = load;
    $('cmClearSel').onclick = () => {
      state.selected.clear();
      render();
    };
    $('cmTabs').onclick = e => {
      const b = e.target.closest('[data-f]');
      if (!b) return;
      state.filter = b.dataset.f;
      if (state.filter === 'voice' || state.filter === 'music') state.usage = 'all';
      render();
    };
    $('cmUsageTabs').onclick = e => {
      const b = e.target.closest('[data-u]');
      if (!b) return;
      state.usage = b.dataset.u;
      render();
    };
    $('cmGrid').onclick = e => {
      const secToggle = e.target.closest('[data-sec-toggle]');
      if (secToggle) {
        let ids = [];
        try { ids = JSON.parse(secToggle.dataset.secIds || '[]'); } catch { ids = []; }
        ids = Array.isArray(ids) ? ids.filter(Boolean) : [];
        const allSelected = ids.length > 0 && ids.every(id => state.selected.has(id));
        ids.forEach(id => {
          if (allSelected) state.selected.delete(id);
          else state.selected.add(id);
        });
        render();
        return;
      }
      const del = e.target.closest('[data-del]');
      if (del) { e.stopPropagation(); return removeAudio(del.dataset.del); }
      const edit = e.target.closest('[data-edit-photo]');
      if (edit) { e.stopPropagation(); return editPhoto(edit.dataset.editPhoto); }
      const card = e.target.closest('[data-id]');
      if (!card) return;
      const id = card.dataset.id;
      state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
      card.classList.toggle('is-sel', state.selected.has(id));
      const secBtn = card.closest('.cm-section')?.querySelector('[data-sec-toggle]');
      if (secBtn) {
        let ids = [];
        try { ids = JSON.parse(secBtn.dataset.secIds || '[]'); } catch { ids = []; }
        ids = Array.isArray(ids) ? ids.filter(Boolean) : [];
        secBtn.textContent = ids.length > 0 && ids.every(x => state.selected.has(x)) ? 'Quitar todos' : 'Seleccionar todos';
      }
      updateFoot();
    };
    $('cmAdd').onclick = addSelected;
  }

  function isAvatarItem(it) {
    return Boolean(it && (it.look === 'avatar' || it.category === 'avatar' || it.groupId === 'folder_avatar' || it.isAvatarHook || it.avatarTalkClip) && it.cloneType !== 'complete' && !it.cloneLegacy && it.look !== 'clon');
  }

  function isCloneItem(it) {
    return Boolean(it && (it.look === 'clon' || ((it.category === 'mi_clon' || it.groupId === 'folder_mi_clon' || it.isCloneVideo) && !it.avatarTalkClip)) && it.cloneType !== 'complete');
  }

  function matchesType(it, f) {
    return f === 'all' ? true
      : f === 'ads' ? it.purpose === 'ads'
      : f === 'avatar' ? isAvatarItem(it)
        : f === 'clone' ? isCloneItem(it)
          : f === 'voice' ? it.kind === 'audio' && it.role !== 'music'
            : f === 'music' ? it.kind === 'audio' && it.role === 'music'
              : it.kind === f;
  }

  function matchesUsage(it, u) {
    if (u === 'all' || it.kind === 'audio') return true;
    return u === 'used' ? isUsed(it) : !isUsed(it);
  }

  function filtered() {
    return state.items.filter(it => matchesType(it, state.filter) && matchesUsage(it, state.usage));
  }

  function syncTabCounts() {
    const tabs = $('cmTabs');
    if (tabs) {
      const labels = { all: 'Todo', video: '🎬 Videos', image: '🖼 Fotos', avatar: '🧑 Avatar', clone: '🎙️ MI Clon', voice: '🎙 Voces', music: '🎵 Música', ads: '📣 Publicidad' };
      [...tabs.querySelectorAll('[data-f]')].forEach(b => {
        const f = b.dataset.f;
        const n = state.items.filter(it => matchesType(it, f)).length;
        b.textContent = `${labels[f] || f} (${n})`;
        b.classList.toggle('is-on', f === state.filter);
      });
    }
    const uTabs = $('cmUsageTabs');
    if (uTabs) {
      const isAudioOnly = state.filter === 'voice' || state.filter === 'music';
      const base = state.items.filter(it => matchesType(it, state.filter) && it.kind !== 'audio');
      const usedN = base.filter(isUsed).length;
      const unusedN = base.length - usedN;
      const uLabels = {
        all: `Todos (${base.length})`,
        unused: `No usados (${unusedN})`,
        used: `Usados (${usedN})`
      };
      [...uTabs.querySelectorAll('[data-u]')].forEach(b => {
        const u = b.dataset.u;
        b.textContent = uLabels[u] || u;
        b.disabled = isAudioOnly;
        b.classList.toggle('is-on', !isAudioOnly && u === state.usage);
      });
    }
  }

  function card(it) {
    const used = it.kind !== 'audio' && isUsed(it);
    const sel = state.selected.has(it.id) ? ' is-sel' : '';
    const usedCls = used ? ' is-used' : '';
    const isSilent = it.avatarRole === 'silent' || it.spokenRole === 'silencio';
    const when = (it.uploadedAt || it.createdAt) ? new Date(it.uploadedAt || it.createdAt).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' }) : '';
    let media = '';
    if (it.kind === 'image') media = `<img loading="lazy" src="${esc(it.url)}" alt="">`;
    else if (it.kind === 'video') media = `<video src="${esc(it.url)}#t=0.5" muted preload="metadata" playsinline></video>${isSilent ? '<span class="cm-badge" style="font-size:10px;font-weight:700;background:rgba(15,23,42,.88);color:#f8fafc;border:1px solid rgba(148,163,184,.5);max-width:calc(100% - 36px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🤫 Silencio 10 s · reutilizable</span>' : '<span class="cm-badge">🎬</span>'}`;
    else media = `<div class="cm-audio"><span>${it.role === 'music' ? '🎵' : '🎙'}</span><audio src="${esc(it.url)}" controls preload="none"></audio></div>`;
    const phrase = it.phraseText || it.avatarPhrase || it.clonePhrase || '';
    const label = it.kind === 'audio' ? (it.text || it.filename) : (phrase ? `${isCloneItem(it) ? '🎙️' : '🧑'} ${phrase}` : (it.avatarHook ? `🧑 ${it.avatarHook}` : (it.notes || it.filename)));
    const roleTag = it.spokenRole ? ` · ${it.spokenRole}` : '';
    const lookTag = isCloneItem(it) ? ' · MI clon' : isAvatarItem(it) ? ' · Avatar' : '';
    const wardrobeTag = (!isSilent && it.sharedWardrobe === true) ? ' · 👕 Remera blanca' : '';
    const usesTag = Number(it.usageCount) > 0 ? ` · ${it.usageCount} uso${it.usageCount === 1 ? '' : 's'}` : '';
    const photoState = it.photoEnhancement;
    return `<div class="cm-card${sel}${usedCls}" data-id="${esc(it.id)}" title="${esc(label)}">
      ${media}
      ${it.purpose === 'ads' ? '<span class="cm-badge" style="left:6px;right:auto;bottom:6px;top:auto;font-size:10px;font-weight:700">Publicidad</span>' : ''}
      <div class="cm-meta"><span>${esc(String(label || '').slice(0, 60))}</span><small>${esc(when)}${esc(lookTag)}${esc(wardrobeTag)}${esc(roleTag)}${esc(usesTag)}${used ? ' · usado' : (it.kind !== 'audio' && !usesTag ? ' · sin usar' : '')}${it.aiGenerated ? ' · IA' : ''}</small></div>
      ${it.kind === 'image' ? `<span class="cm-photo-state" title="${photoState ? 'Foto ya mejorada' + (photoState.filter && photoState.filter !== 'none' ? ' y con filtro' : '') : 'Foto sin mejorar'}">${photoState?.enhanced ? '✨' : ''}${photoState?.filter && photoState.filter !== 'none' ? '🎨' : ''}</span><button type="button" class="cm-edit-photo" data-edit-photo="${esc(it.id)}" title="Editar foto">✏️</button>` : ''}
      ${it.kind === 'audio' ? `<button type="button" class="cm-del" data-del="${esc(it.id)}" title="Borrar de la biblioteca">🗑</button>` : ''}
      <span class="cm-check">✓</span>
    </div>`;
  }

  function renderSection(title, items, toneClass = '') {
    if (!items.length) return '';
    const ids = items.map(it => it.id);
    const allSel = ids.every(id => state.selected.has(id));
    return `<section class="cm-section${toneClass ? ' ' + toneClass : ''}">
      <div class="cm-section-head">
        <strong>${esc(title)} <span class="cm-count">${items.length}</span></strong>
        <button type="button" class="cm-sec-action" data-sec-toggle="1" data-sec-ids="${esc(JSON.stringify(ids))}">${allSel ? 'Quitar todos' : 'Seleccionar todos'}</button>
      </div>
      <div class="cm-grid">${items.map(card).join('')}</div>
    </section>`;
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
    syncTabCounts();
    const list = filtered();
    if (!list.length) {
      $('cmGrid').innerHTML = '<div class="cm-empty">No hay contenido en esta categoría.</div>';
      updateFoot();
      return;
    }
    const f = state.filter;
    if (f === 'voice' || f === 'music') {
      $('cmGrid').innerHTML = renderSection(f === 'music' ? '🎵 Música' : '🎙 Voces', list);
    } else {
      const videosUnused = list.filter(it => it.kind === 'video' && !isUsed(it));
      const videosUsed = list.filter(it => it.kind === 'video' && isUsed(it));
      const imagesUnused = list.filter(it => it.kind === 'image' && !isUsed(it));
      const imagesUsed = list.filter(it => it.kind === 'image' && isUsed(it));
      const voices = list.filter(it => it.kind === 'audio' && it.role !== 'music');
      const music = list.filter(it => it.kind === 'audio' && it.role === 'music');
      const html = [
        renderSection('🎬 Videos · No usados', videosUnused, 'is-unused'),
        renderSection('🎬 Videos · Usados', videosUsed, 'is-used'),
        renderSection('🖼 Fotos · No usadas', imagesUnused, 'is-unused'),
        renderSection('🖼 Fotos · Usadas', imagesUsed, 'is-used'),
        (f === 'all' && state.usage === 'all') ? renderSection('🎙 Voces', voices) : '',
        (f === 'all' && state.usage === 'all') ? renderSection('🎵 Música', music) : ''
      ].join('');
      $('cmGrid').innerHTML = html || '<div class="cm-empty">No hay contenido en esta categoría.</div>';
    }
    updateFoot();
  }

  function updateFoot() {
    const n = state.selected.size;
    $('cmAdd').disabled = !n;
    $('cmAdd').textContent = n ? `Agregar ${n} a la Fábrica` : 'Agregar a la Fábrica';
    const clearBtn = $('cmClearSel');
    if (clearBtn) clearBtn.hidden = !n;
  }

  async function load() {
    const seq = ++state.loadSeq;
    $('cmGrid').innerHTML = '<div class="cm-empty">Cargando…</div>';
    try {
      const data = await api(`/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}/media`);
      if (seq !== state.loadSeq) return;
      state.items = (data.items || []).filter(x => x.status !== 'trashed');
      state.selected.clear();
      const c = state.items.reduce((a, it) => { a[it.kind] = (a[it.kind] || 0) + 1; return a; }, {});
      $('cmStatus').textContent = `${c.video || 0} videos · ${c.image || 0} fotos · ${c.audio || 0} audios`;
      render();
    } catch (err) {
      if (seq !== state.loadSeq) return;
      $('cmGrid').innerHTML = `<div class="cm-empty">❌ ${esc(err.message)}</div>`;
      syncTabCounts();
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
    syncTabCounts();
    $('cmDialog').showModal();
    load();
  }

  function init() { buildHeader(); buildButton(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.ClientMedia = Object.freeze({ clientId: CLIENT_ID, clientName: CLIENT_NAME, saveAudio, open });
})();
