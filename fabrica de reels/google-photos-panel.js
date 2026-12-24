/* Álbum de Google Fotos en la Fábrica: pegás el enlace de un álbum compartido, elegís fotos/videos y
 * se suman al lote para armar el reel. NO se guardan en el Material del cliente (eso programa
 * publicaciones solo); quedan únicamente en esta sesión de la Fábrica.
 * Se autoinstala: agrega "📷 Álbum de Google Fotos" al menú de herramientas.
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const toast = m => (window.__reelsToast ? window.__reelsToast(m) : console.log(m));
  const LOCAL_BRIDGE = 'http://127.0.0.1:5680';
  const LAST_KEY = 'fabrica_gphotos_last_album';
  const isLocalOrigin = () => window.location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const tokenFor = (local) => {
    try {
      const cloudTok = localStorage.getItem('karen_admin_token') || '';
      const bridgeTok = localStorage.getItem('karen_admin_bridge_token') || '';
      return local ? (bridgeTok || cloudTok) : (cloudTok || bridgeTok);
    } catch { return ''; }
  };
  const authHeadersFor = (local) => {
    const t = tokenFor(local);
    return t ? { authorization: `Bearer ${t}`, 'x-client-token': t } : {};
  };
  /** Misma ruta en la nube o en el puente local, según dónde esté abierta la Fábrica. */
  async function apiFetch(pathname) {
    const targets = window.location.protocol === 'file:'
      ? [{ url: `${LOCAL_BRIDGE}${pathname}`, local: true }]
      : isLocalOrigin()
        ? [{ url: pathname, local: true }, { url: `${LOCAL_BRIDGE}${pathname}`, local: true }]
        : [{ url: pathname, local: false }, { url: `${LOCAL_BRIDGE}${pathname}`, local: true }];
    let lastRes = null;
    let lastErr = null;
    for (const t of targets) {
      const headers = authHeadersFor(t.local);
      if (!headers.authorization) continue;
      try {
        const res = await fetch(t.url, { headers });
        if (res.ok) return res;
        lastRes = res;
        if (![401, 404, 503].includes(res.status)) return res;
      } catch (err) { lastErr = err; }
    }
    if (lastRes) return lastRes;
    if (!tokenFor(false) && !tokenFor(true)) throw new Error('Iniciá sesión en el Centro de Mando (/admin) para leer álbumes.');
    throw lastErr || new Error('No se pudo conectar con el servidor.');
  }

  const st = { items: [], selected: new Map(), busy: false };
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const css = `
  #gphotosDlg{width:min(1100px,calc(100% - 24px));max-height:calc(100vh - 24px);overflow:auto;padding:16px}
  #gphotosDlg .gp-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}
  #gphotosDlg input[type=url]{flex:1;min-width:220px;background:var(--surface-2);color:var(--ink);border:1px solid var(--line-strong);border-radius:9px;padding:8px 10px;font:inherit;font-size:13px}
  #gphotosDlg .gp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}
  #gphotosDlg .gp-item{position:relative;border-radius:10px;overflow:hidden;border:2px solid transparent;background:#000;aspect-ratio:9/14;cursor:pointer}
  #gphotosDlg .gp-item.sel{border-color:var(--pink)}
  #gphotosDlg .gp-item img{width:100%;height:100%;object-fit:cover;display:block}
  #gphotosDlg .gp-check{position:absolute;top:6px;right:6px;width:22px;height:22px;border-radius:50%;background:rgba(0,0,0,.6);border:2px solid #fff;display:grid;place-items:center;font-size:12px;color:#fff}
  #gphotosDlg .gp-item.sel .gp-check{background:var(--pink)}
  #gphotosDlg .gp-vid{position:absolute;left:6px;bottom:6px;padding:2px 6px;border-radius:6px;background:rgba(0,0,0,.7);color:#fff;font-size:10px;font-weight:700}
  #gphotosDlg .gp-foot{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:10px;position:sticky;bottom:-16px;background:var(--surface,#11131a);padding:10px 0}
  #gphotosDlg .gp-note{font-size:11.5px;color:var(--muted);line-height:1.5}
  `;

  function build() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const dlg = document.createElement('dialog');
    dlg.id = 'gphotosDlg';
    dlg.className = 'modal';
    dlg.innerHTML = `
      <div class="modal-head"><h3>📷 Álbum de Google Fotos · trabajar fotos sin subirlas a Material</h3><button id="gpClose" type="button" class="icon-btn" aria-label="Cerrar">×</button></div>
      <div class="gp-note">Pegá el enlace de un álbum compartido. Las fotos que elijas van solo a esta Fábrica para armar el reel: <b>no se guardan en el Material del cliente ni se programa nada</b>.</div>
      <div class="gp-bar">
        <input id="gpUrl" type="url" placeholder="https://photos.app.goo.gl/... o https://photos.google.com/share/..." />
        <button id="gpLoad" type="button" class="primary-btn">Abrir álbum</button>
      </div>
      <div id="gpStatus" class="gp-note"></div>
      <div id="gpGrid" class="gp-grid"></div>
      <div class="gp-foot">
        <div class="gp-note"><span id="gpSelCount">0 seleccionados</span></div>
        <div style="display:flex;gap:6px">
          <button id="gpAll" type="button" class="secondary-btn" hidden>Seleccionar todo</button>
          <button id="gpAdd" type="button" class="primary-btn" disabled>➕ Agregar a la Fábrica</button>
        </div>
      </div>`;
    document.body.appendChild(dlg);

    $('gpClose').onclick = () => dlg.close();
    $('gpLoad').onclick = loadAlbum;
    $('gpUrl').addEventListener('keydown', e => { if (e.key === 'Enter') loadAlbum(); });
    try { $('gpUrl').value = localStorage.getItem(LAST_KEY) || ''; } catch {}
    $('gpAll').onclick = () => {
      const all = st.selected.size < st.items.length;
      st.selected.clear();
      if (all) st.items.forEach(it => st.selected.set(it.id, it));
      render();
      syncSel();
    };
    $('gpAdd').onclick = addSelected;
    $('gpGrid').addEventListener('click', e => {
      const card = e.target.closest('[data-id]');
      if (!card) return;
      const item = st.items.find(x => x.id === card.dataset.id);
      if (!item) return;
      if (st.selected.has(item.id)) st.selected.delete(item.id); else st.selected.set(item.id, item);
      card.classList.toggle('sel', st.selected.has(item.id));
      card.querySelector('.gp-check').textContent = st.selected.has(item.id) ? '✓' : '';
      syncSel();
    });
    return dlg;
  }

  function syncSel() {
    $('gpSelCount').textContent = `${st.selected.size} seleccionado${st.selected.size === 1 ? '' : 's'} de ${st.items.length}`;
    $('gpAdd').disabled = !st.selected.size || st.busy;
    $('gpAll').hidden = !st.items.length;
    $('gpAll').textContent = st.selected.size < st.items.length ? 'Seleccionar todo' : 'Quitar selección';
  }

  function render() {
    $('gpGrid').innerHTML = st.items.map(it => `
      <div class="gp-item${st.selected.has(it.id) ? ' sel' : ''}" data-id="${esc(it.id)}">
        <img src="${esc(it.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">
        <span class="gp-check">${st.selected.has(it.id) ? '✓' : ''}</span>
        ${it.type === 'video' ? '<span class="gp-vid">▶ Video</span>' : ''}
      </div>`).join('');
  }

  async function loadAlbum() {
    const url = ($('gpUrl').value || '').trim();
    if (!/^https:\/\/(photos\.app\.goo\.gl|photos\.google\.com|goo\.gl)\//i.test(url)) {
      $('gpStatus').textContent = '❌ Pegá un enlace de álbum compartido (photos.app.goo.gl/... o photos.google.com/share/...).';
      return;
    }
    $('gpLoad').disabled = true;
    $('gpStatus').textContent = '🔎 Leyendo el álbum…';
    try {
      const res = await apiFetch(`/api/agency/admin/google-photos/album?url=${encodeURIComponent(url)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || `Error ${res.status}`);
      st.items = data.items || [];
      st.selected.clear();
      try { localStorage.setItem(LAST_KEY, url); } catch {}
      render();
      const vids = st.items.filter(it => it.type === 'video').length;
      $('gpStatus').textContent = `✅ ${st.items.length} elemento(s)${vids ? ` (${vids} video${vids === 1 ? '' : 's'})` : ''}${data.total > st.items.length ? ` · se muestran los primeros ${st.items.length} de ${data.total}` : ''}. Tocá las que quieras usar.`;
    } catch (err) {
      $('gpStatus').textContent = `❌ ${err.message}`;
    } finally {
      $('gpLoad').disabled = false;
      syncSel();
    }
  }

  /** Baja el archivo: directo si Google lo permite, si no por el proxy de medios del servidor. */
  async function download(url) {
    try {
      const r = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer' });
      if (r.ok) return await r.blob();
    } catch {}
    const res = await apiFetch(`/api/agency/admin/media-proxy?url=${encodeURIComponent(url)}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `No se pudo descargar (${res.status})`);
    }
    return res.blob();
  }

  function injectFiles(files) {
    const input = $('mediaFiles');
    if (!input) throw new Error('No encontré dónde cargar los archivos en la Fábrica.');
    const dt = new DataTransfer();
    files.forEach(f => dt.items.add(f));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function addSelected() {
    if (!st.selected.size) return;
    st.busy = true;
    syncSel();
    const files = [];
    const failed = [];
    let i = 0;
    for (const it of st.selected.values()) {
      i++;
      $('gpStatus').textContent = `⬇️ Bajando ${i}/${st.selected.size}…`;
      try {
        const blob = await download(it.url);
        const isVideo = it.type === 'video' || String(blob.type).startsWith('video/');
        const ext = isVideo ? 'mp4' : (String(blob.type).includes('png') ? 'png' : String(blob.type).includes('webp') ? 'webp' : 'jpg');
        files.push(new File([blob], `gfotos-${i}-${it.id.slice(-8)}.${ext}`, { type: blob.type || (isVideo ? 'video/mp4' : 'image/jpeg') }));
      } catch (err) {
        failed.push(`${it.type === 'video' ? 'video' : 'foto'} ${i}: ${err.message}`);
      }
    }
    st.busy = false;
    if (!files.length) {
      $('gpStatus').textContent = `❌ No se pudo bajar ningún archivo. ${failed[0] || ''}`;
      syncSel();
      return;
    }
    injectFiles(files);
    toast(`📷 ${files.length} medio(s) de Google Fotos agregados (no se guardaron en Material)`);
    if (failed.length) {
      $('gpStatus').textContent = `⚠️ Se agregaron ${files.length}; fallaron ${failed.length}: ${failed.slice(0, 2).join(' · ')}`;
      syncSel();
      return;
    }
    st.selected.clear();
    render();
    syncSel();
    $('gphotosDlg').close();
  }

  function install() {
    if ($('openGooglePhotosBtn')) return;
    const toolsPanel = document.getElementById('toolsMenuPanel');
    const anchor = document.querySelector('.quick-video-actions .upload-cta-btn');
    if (!toolsPanel && !anchor) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'openGooglePhotosBtn';
    btn.className = toolsPanel ? 'dropdown-item' : 'secondary-btn';
    if (toolsPanel) btn.setAttribute('role', 'menuitem');
    btn.title = 'Usar fotos de un álbum compartido de Google Fotos sin subirlas a Material';
    btn.textContent = '📷 Álbum de Google Fotos';
    let dlg = null;
    btn.onclick = () => {
      document.getElementById('toolsMenuDropdown')?.removeAttribute('open');
      dlg = dlg || build();
      dlg.showModal();
      setTimeout(() => $('gpUrl')?.focus(), 50);
    };
    if (toolsPanel) toolsPanel.appendChild(btn);
    else anchor.insertAdjacentElement('afterend', btn);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
