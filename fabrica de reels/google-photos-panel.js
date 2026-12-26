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
        if (![401, 404, 413, 503].includes(res.status)) return res;
      } catch (err) { lastErr = err; }
    }
    if (lastRes) return lastRes;
    if (!tokenFor(false) && !tokenFor(true)) throw new Error('Iniciá sesión en el Centro de Mando (/admin) para leer álbumes.');
    throw lastErr || new Error('No se pudo conectar con el servidor.');
  }

  // El álbum vive solo en memoria: sigue disponible para armar más reels hasta cerrar o recargar la página.
  // Solo se bajan los archivos elegidos (hasta el mismo tope de 300 que lee el servidor) y la grilla muestra
  // de a PAGE miniaturas para no colgar la Fábrica ni la PC.
  const MAX_PICK = 300;
  const PAGE = 60;
  const st = { items: [], selected: new Map(), used: new Set(), shown: PAGE, url: '', busy: false };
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
  #gphotosDlg .gp-opts{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0 4px;padding:8px 10px;border-radius:10px;background:var(--surface-2,rgba(255,255,255,.04));border:1px solid var(--line-strong,rgba(255,255,255,.12));font-size:12px}
  #gphotosDlg .gp-opts label.gp-chk{display:flex;align-items:center;gap:6px;font-weight:600;cursor:pointer;margin:0}
  #gphotosDlg .gp-opts select{background:var(--surface,#11131a);color:var(--ink,#fff);border:1px solid var(--line-strong,rgba(255,255,255,.2));border-radius:7px;padding:4px 8px;font:inherit;font-size:12px}
  #gphotosDlg .gp-opts-sub{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
  #gphotosDlg .gp-opts-sub[hidden]{display:none}
  #gphotosDlg .gp-note{font-size:11.5px;color:var(--muted);line-height:1.5}
  #gphotosDlg .gp-ask{margin:6px 0 10px;padding:10px 12px;border-radius:10px;background:var(--pink-soft);border:1px solid var(--pink);font-size:13px;font-weight:700}
  #gphotosDlg .gp-item.used img{opacity:.45}
  #gphotosDlg .gp-used{position:absolute;left:6px;top:6px;padding:2px 6px;border-radius:6px;background:rgba(0,0,0,.75);color:#fff;font-size:10px;font-weight:700}
  #gpChip{position:fixed;left:14px;bottom:14px;z-index:900;padding:9px 13px;border-radius:999px;border:1px solid var(--pink,#e91e63);background:var(--surface,#11131a);color:var(--ink,#fff);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.35)}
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
      <div id="gpAsk" class="gp-ask" hidden>¿Qué fotos o videos querés usar para este reel? Elegí todas las que necesites (hasta ${MAX_PICK}). El álbum queda abierto para armar más reels después.</div>
      <div id="gpOpts" class="gp-opts" hidden>
        <label class="gp-chk"><input id="gpCleanMode" type="checkbox" checked> ✨ Solo fotos/videos con efectos y transiciones automáticas (sin subtítulos, botones ni guiones)</label>
        <div id="gpOptsSub" class="gp-opts-sub">
          <select id="gpTxStyle" title="Tipo de transiciones automáticas entre fotos">
            <option value="varied">Transiciones: Variadas automáticas</option>
            <option value="soft">Transiciones: Suaves (crossfade/zoom)</option>
            <option value="dynamic">Transiciones: Dinámicas (scroll/whip/flash)</option>
          </select>
          <select id="gpFxStyle" title="Efecto visual y movimiento automático">
            <option value="vivid-kb">Efecto: Color vivo + Ken Burns</option>
            <option value="soft">Efecto: Ken Burns suave</option>
            <option value="none">Efecto: Sin movimiento</option>
          </select>
          <select id="gpPhotoDur" title="Duración por foto">
            <option value="1.5">1.5 s / foto</option>
            <option value="1.8" selected>1.8 s / foto</option>
            <option value="2.2">2.2 s / foto</option>
            <option value="3.0">3.0 s / foto</option>
          </select>
        </div>
      </div>
      <div id="gpGrid" class="gp-grid"></div>
      <div style="text-align:center;margin-top:8px"><button id="gpMore" type="button" class="secondary-btn" hidden>Mostrar más fotos</button></div>
      <div class="gp-foot">
        <div class="gp-note"><span id="gpSelCount">0 seleccionados</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button id="gpSelectAll" type="button" class="secondary-btn" hidden>Seleccionar todas</button>
          <button id="gpForget" type="button" class="secondary-btn" hidden>Cerrar álbum</button>
          <button id="gpClear" type="button" class="secondary-btn" hidden>Limpiar selección</button>
          <button id="gpAdd" type="button" class="primary-btn" disabled>➕ Usar en el reel</button>
        </div>
      </div>`;
    document.body.appendChild(dlg);

    $('gpClose').onclick = () => dlg.close();
    $('gpLoad').onclick = loadAlbum;
    $('gpUrl').addEventListener('keydown', e => { if (e.key === 'Enter') loadAlbum(); });
    try { $('gpUrl').value = localStorage.getItem(LAST_KEY) || ''; } catch {}
    $('gpClear').onclick = () => { st.selected.clear(); render(); syncSel(); };
    $('gpSelectAll').onclick = () => {
      st.selected.clear();
      st.items.slice(0, MAX_PICK).forEach(it => st.selected.set(it.id, it));
      render();
      syncSel();
    };
    $('gpCleanMode').onchange = () => {
      $('gpOptsSub').hidden = !$('gpCleanMode').checked;
    };
    $('gpMore').onclick = () => { st.shown += PAGE; render(); };
    $('gpForget').onclick = forgetAlbum;
    $('gpAdd').onclick = addSelected;
    $('gpGrid').addEventListener('click', e => {
      const card = e.target.closest('[data-id]');
      if (!card) return;
      const item = st.items.find(x => x.id === card.dataset.id);
      if (!item) return;
      if (!st.selected.has(item.id) && st.selected.size >= MAX_PICK) {
        toast(`Máximo ${MAX_PICK} por reel. Agregá estas y después elegí más.`);
        return;
      }
      if (st.selected.has(item.id)) st.selected.delete(item.id); else st.selected.set(item.id, item);
      card.classList.toggle('sel', st.selected.has(item.id));
      card.querySelector('.gp-check').textContent = st.selected.has(item.id) ? '✓' : '';
      syncSel();
    });
    return dlg;
  }

  function syncSel() {
    const used = st.used.size ? ` · ${st.used.size} ya usada${st.used.size === 1 ? '' : 's'}` : '';
    const cap = Math.min(MAX_PICK, st.items.length || MAX_PICK);
    $('gpSelCount').textContent = `${st.selected.size} elegida${st.selected.size === 1 ? '' : 's'}${st.items.length ? ` de ${st.items.length}` : ''}${st.items.length > MAX_PICK ? ` (máx. ${cap})` : ''}${used}`;
    $('gpAdd').disabled = !st.selected.size || st.busy;
    $('gpClear').hidden = !st.selected.size;
    $('gpSelectAll').hidden = !st.items.length || st.selected.size >= cap;
    $('gpForget').hidden = !st.items.length;
    $('gpAsk').hidden = !st.items.length;
    $('gpOpts').hidden = !st.items.length;
    $('gpOptsSub').hidden = !$('gpCleanMode')?.checked;
    syncChip();
  }

  function render() {
    $('gpGrid').innerHTML = st.items.slice(0, st.shown).map(it => {
      const sel = st.selected.has(it.id);
      const used = st.used.has(it.id);
      return `
      <div class="gp-item${sel ? ' sel' : ''}${used ? ' used' : ''}" data-id="${esc(it.id)}">
        <img src="${esc(it.thumb)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
        <span class="gp-check">${sel ? '✓' : ''}</span>
        ${used ? '<span class="gp-used">Ya usada</span>' : ''}
        ${it.type === 'video' ? '<span class="gp-vid">▶ Video</span>' : ''}
      </div>`;
    }).join('');
    $('gpMore').hidden = st.items.length <= st.shown;
    $('gpMore').textContent = `Mostrar más fotos (${st.items.length - Math.min(st.shown, st.items.length)} restantes)`;
  }

  /** Botón flotante para volver al álbum mientras esté abierto en esta sesión. */
  function syncChip() {
    let chip = $('gpChip');
    if (!st.items.length) { chip?.remove(); return; }
    if (!chip) {
      chip = document.createElement('button');
      chip.type = 'button';
      chip.id = 'gpChip';
      chip.title = 'Elegir más fotos del álbum de Google Fotos para otro reel';
      chip.onclick = openDialog;
      document.body.appendChild(chip);
    }
    chip.textContent = `📷 Álbum abierto · ${st.items.length} fotos${st.used.size ? ` (${st.used.size} usadas)` : ''}`;
  }

  function forgetAlbum() {
    st.items = [];
    st.selected.clear();
    st.used.clear();
    st.shown = PAGE;
    st.url = '';
    render();
    $('gpStatus').textContent = 'Álbum cerrado. Pegá otro enlace para trabajar con otras fotos.';
    syncSel();
  }

  let dlgRef = null;
  function openDialog() {
    dlgRef = dlgRef || build();
    if (!dlgRef.open) dlgRef.showModal();
    if (st.items.length) $('gpStatus').textContent = 'El álbum sigue abierto: elegí las fotos para el próximo reel.';
    syncSel();
    setTimeout(() => (st.items.length ? $('gpAdd') : $('gpUrl'))?.focus(), 50);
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
      if (url !== st.url) st.used.clear();
      st.items = data.items || [];
      st.selected.clear();
      st.shown = PAGE;
      st.url = url;
      try { localStorage.setItem(LAST_KEY, url); } catch {}
      render();
      const vids = st.items.filter(it => it.type === 'video').length;
      $('gpStatus').textContent = `✅ Álbum abierto: ${st.items.length} elemento(s)${vids ? ` (${vids} video${vids === 1 ? '' : 's'})` : ''}${data.total > st.items.length ? ` · se leen los primeros ${st.items.length} de ${data.total}` : ''}. Todavía no se bajó ninguna.`;
    } catch (err) {
      $('gpStatus').textContent = `❌ ${err.message}`;
    } finally {
      $('gpLoad').disabled = false;
      syncSel();
    }
  }

  /** Baja el archivo: los enlaces de Google Fotos van directo por el proxy local (Google bloquea CORS
   *  y los videos iPhone .MOV/HEVC se convierten solos a MP4 H.264 compatible con el navegador). */
  async function download(url, isVideoHint = false) {
    const isGooglePhoto = /^https:\/\/lh[3-6]\.googleusercontent\.com\//i.test(String(url || ''));
    if (!isGooglePhoto) {
      try {
        const r = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer' });
        const ct = String(r.headers.get('content-type') || '');
        if (r.ok && /^(image|video)\//i.test(ct)) return await r.blob();
      } catch {}
    }
    const compat = isVideoHint ? '&compat=1' : '';
    const res = await apiFetch(`/api/agency/admin/media-proxy?url=${encodeURIComponent(url)}${compat}`);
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
        const blob = await download(it.url, it.type === 'video');
        const isVideo = it.type === 'video' || String(blob.type).startsWith('video/');
        const ext = isVideo ? 'mp4' : (String(blob.type).includes('png') ? 'png' : String(blob.type).includes('webp') ? 'webp' : 'jpg');
        files.push(new File([blob], `gfotos-${i}-${it.id.slice(-8)}.${ext}`, { type: blob.type || (isVideo ? 'video/mp4' : 'image/jpeg') }));
        st.used.add(it.id);
        st.selected.delete(it.id);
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
    const cleanMode = Boolean($('gpCleanMode')?.checked);
    const opts = {
      txStyle: $('gpTxStyle')?.value || 'varied',
      fxStyle: $('gpFxStyle')?.value || 'vivid-kb',
      photoDur: Number($('gpPhotoDur')?.value) || 1.8
    };
    if (cleanMode && typeof window.__reelsCreateCleanAlbumReel === 'function') {
      const rowIdx = await window.__reelsCreateCleanAlbumReel(files, opts);
      if (rowIdx < 0) {
        $('gpStatus').textContent = '❌ No se pudo cargar ninguna de las fotos/videos en la Fábrica.';
        syncSel();
        return;
      }
      toast(`✨ ${files.length} medio(s) en un reel limpio con transiciones y efectos automáticos (sin guion, textos ni botones).`);
    } else {
      injectFiles(files);
      toast(`📷 ${files.length} medio(s) agregados al reel. El álbum sigue abierto: tocá «📷 Álbum abierto» para elegir más.`);
    }
    render();
    if (failed.length) {
      $('gpStatus').textContent = `⚠️ Se agregaron ${files.length}; fallaron ${failed.length} (siguen marcadas): ${failed.slice(0, 2).join(' · ')}`;
      syncSel();
      return;
    }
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
    btn.onclick = () => {
      document.getElementById('toolsMenuDropdown')?.removeAttribute('open');
      openDialog();
    };
    if (toolsPanel) toolsPanel.appendChild(btn);
    else anchor.insertAdjacentElement('afterend', btn);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
