/* Pixabay en la Fábrica: buscar fotos, ilustraciones, vectores y videos libres de derechos
 * (API oficial de Pixabay) y sumarlos al lote con un clic. La música se busca en pixabay.com
 * (la API no la incluye) y se pega el enlace del MP3 para usarla como pista.
 * Se autoinstala: agrega el botón "🖼 Pixabay" junto a "Subir medios".
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const toast = m => (window.__reelsToast ? window.__reelsToast(m) : console.log(m));
  const LOCAL_BRIDGE = 'http://127.0.0.1:5680';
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
  async function pixabayFetch(pathname) {
    const localPage = isLocalOrigin();
    const targets = window.location.protocol === 'file:'
      ? [{ url: `${LOCAL_BRIDGE}${pathname}`, local: true }]
      : localPage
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
      } catch (err) {
        lastErr = err;
      }
    }
    if (lastRes) return lastRes;
    if (!tokenFor(false) && !tokenFor(true)) {
      throw new Error('Iniciá sesión en el Centro de Mando (/admin) para usar Pixabay.');
    }
    throw lastErr || new Error('No se pudo conectar con el servidor para buscar en Pixabay.');
  }

  const KINDS = [
    { id: 'photo', label: '📷 Fotos' },
    { id: 'illustration', label: '🎨 Ilustraciones' },
    { id: 'vector', label: '✏️ Vectores' },
    { id: 'video', label: '🎬 Videos' },
    { id: '3d', label: '🧊 Modelos 3D' },
    { id: 'music', label: '🎵 Música' }
  ];
  const st = { kind: 'video', q: '', page: 1, items: [], selected: new Map(), busy: false };

  const css = `
  #pixabayDlg{width:min(1100px,calc(100% - 24px));max-height:calc(100vh - 24px);overflow:auto;padding:16px}
  #pixabayDlg .px-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}
  #pixabayDlg .px-tabs{display:flex;gap:4px;flex-wrap:wrap}
  #pixabayDlg .px-tabs button{padding:7px 11px;border-radius:9px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink);font:inherit;font-size:12px;font-weight:700;cursor:pointer}
  #pixabayDlg .px-tabs button.on{background:var(--pink-soft);border-color:var(--pink)}
  #pixabayDlg input[type=search],#pixabayDlg input[type=url]{flex:1;min-width:200px;background:var(--surface-2);color:var(--ink);border:1px solid var(--line-strong);border-radius:9px;padding:8px 10px;font:inherit;font-size:13px}
  #pixabayDlg select{background:var(--surface-2);color:var(--ink);border:1px solid var(--line-strong);border-radius:9px;padding:7px;font:inherit;font-size:12px}
  #pixabayDlg .px-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
  #pixabayDlg .px-item{position:relative;border-radius:10px;overflow:hidden;border:2px solid transparent;background:#000;aspect-ratio:9/14;cursor:pointer}
  #pixabayDlg .px-item.sel{border-color:var(--pink)}
  #pixabayDlg .px-item img,#pixabayDlg .px-item video{width:100%;height:100%;object-fit:cover;display:block}
  #pixabayDlg .px-check{position:absolute;top:6px;right:6px;width:22px;height:22px;border-radius:50%;background:rgba(0,0,0,.6);border:2px solid #fff;display:grid;place-items:center;font-size:12px;color:#fff}
  #pixabayDlg .px-item.sel .px-check{background:var(--pink)}
  #pixabayDlg .px-meta{position:absolute;left:0;right:0;bottom:0;padding:4px 6px;font-size:10px;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.8));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #pixabayDlg .px-foot{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:10px;position:sticky;bottom:-16px;background:var(--surface,#11131a);padding:10px 0}
  #pixabayDlg .px-note{font-size:11.5px;color:var(--muted);line-height:1.5}
  #pixabayDlg .px-niche-bar{display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap;margin:2px 0 8px}
  #pixabayDlg .px-chips{display:flex;gap:5px;flex-wrap:wrap;flex:1;min-width:220px}
  #pixabayDlg .px-chip{padding:4px 9px;border-radius:999px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;transition:background .15s,border-color .15s}
  #pixabayDlg .px-chip:hover,#pixabayDlg .px-chip.on{background:var(--pink-soft);border-color:var(--pink)}
  #pixabayDlg .px-music{display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--surface-2)}
  `;

  function build() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const dlg = document.createElement('dialog');
    dlg.id = 'pixabayDlg';
    dlg.className = 'modal';
    dlg.innerHTML = `
      <div class="modal-head"><h3>🖼 Pixabay + Pexels · medios libres para tus reels</h3><button id="pxClose" type="button" class="icon-btn" aria-label="Cerrar">×</button></div>
      <div class="px-tabs" id="pxTabs">${KINDS.map(k => `<button type="button" data-k="${k.id}">${k.label}</button>`).join('')}</div>
      <div id="pxSearchBar" class="px-bar">
        <input id="pxQuery" type="search" placeholder="Buscar (ej.: luxury sports car, café, oficina, playa)" />
        <select id="pxProvider" title="Banco de medios"><option value="all">Pixabay + Pexels</option><option value="pixabay">Solo Pixabay</option><option value="pexels">Solo Pexels</option></select>
        <select id="pxOrient" title="Orientación"><option value="vertical">Vertical (ideal reels)</option><option value="all">Cualquiera</option><option value="horizontal">Horizontal</option></select>
        <button id="pxSearch" type="button" class="primary-btn">Buscar</button>
      </div>
      <div id="pxNicheBar" class="px-niche-bar" hidden>
        <select id="pxNiche" title="Sugerencias visuales por nicho"></select>
        <div id="pxChips" class="px-chips"></div>
      </div>
      <div id="pxStatus" class="px-note"></div>
      <div id="px3dInfo" class="px-music" hidden>
        <strong>🧊 Modelos 3D para Motion Studio</strong>
        <div class="px-note">Pixabay publica los modelos 3D en su catálogo web. Abrí la búsqueda, descargá el modelo o una captura/render PNG/MP4 del modelo y luego incorporalo a la Fábrica como medio. La exportación actual trabaja con Canvas y video, por eso los archivos GLB no se dibujan directamente todavía.</div>
        <div class="px-bar" style="margin:0"><button id="pxOpen3d" type="button" class="primary-btn">🔎 Explorar modelos 3D en Pixabay ↗</button><label class="secondary-btn" style="cursor:pointer">📦 Catalogar GLB/GLTF<input id="px3dFile" type="file" accept=".glb,.gltf,.obj" hidden></label></div>
      </div>
      <div id="pxGrid" class="px-grid"></div>
      <div id="pxMusic" class="px-music" hidden>
        <div class="px-note">La API de Pixabay no incluye música. Abrí la búsqueda, elegí un tema, tocá <b>Descargar</b> y copiá el enlace del MP3 (o subí el archivo descargado con "🎵 Música" en el panel de audio).</div>
        <div class="px-bar" style="margin:0">
          <button id="pxOpenMusic" type="button" class="secondary-btn">🔎 Buscar música en Pixabay ↗</button>
        </div>
        <div class="px-bar" style="margin:0">
          <input id="pxMusicUrl" type="url" placeholder="Pegá acá el enlace del MP3 de Pixabay (https://cdn.pixabay.com/...)" />
          <button id="pxUseMusic" type="button" class="primary-btn">🎵 Usar como música</button>
        </div>
      </div>
      <div class="px-foot" id="pxFoot">
        <div class="px-note">Licencias libres para uso comercial. Fotos y videos de <a href="https://www.pixabay.com" target="_blank" rel="noopener">Pixabay</a> y <a href="https://www.pexels.com" target="_blank" rel="noopener">Pexels</a> (Pexels pide mostrar su crédito cuando sea posible). <span id="pxSelCount">0 seleccionados</span></div>
        <div style="display:flex;gap:6px">
          <button id="pxMore" type="button" class="secondary-btn" hidden>Más resultados</button>
          <button id="pxAdd" type="button" class="primary-btn" disabled>➕ Agregar a la Fábrica</button>
        </div>
      </div>`;
    document.body.appendChild(dlg);

    const catalog = window.StockNicheCatalog;
    const renderChips = nicheId => {
      if (!catalog?.listNiches) return;
      const list = catalog.listNiches();
      const chosen = list.find(n => n.id === nicheId) || list[0];
      if (!chosen) return;
      $('pxChips').innerHTML = '';
      for (const chip of chosen.chips || []) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'px-chip';
        b.textContent = chip.label;
        b.title = `Buscar "${chip.q}"`;
        b.onclick = () => {
          $('pxChips').querySelectorAll('.px-chip').forEach(el => el.classList.remove('on'));
          b.classList.add('on');
          $('pxQuery').value = chip.q;
          search(true, 'en');
        };
        $('pxChips').appendChild(b);
      }
    };
    if (catalog?.listNiches) {
      const list = catalog.listNiches();
      const sel = $('pxNiche');
      for (const n of list) {
        const opt = document.createElement('option');
        opt.value = n.id;
        opt.textContent = n.label;
        sel.appendChild(opt);
      }
      const initial = catalog.resolveNiche?.(window.__reelsClientTopic || '')?.id;
      sel.value = list.some(n => n.id === initial) ? initial : (list[0]?.id || 'trading');
      sel.onchange = () => renderChips(sel.value);
      renderChips(sel.value);
    }

    $('pxClose').onclick = () => dlg.close();
    $('pxTabs').addEventListener('click', e => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      st.kind = b.dataset.k;
      st.selected.clear();
      syncTabs();
      if (st.kind === '3d') return;
      if (st.kind !== 'music' && st.q) search(true);
    });
    $('pxSearch').onclick = () => search(true);
    $('pxQuery').addEventListener('keydown', e => { if (e.key === 'Enter') search(true); });
    $('pxMore').onclick = () => search(false);
    $('pxProvider').onchange = () => { if (st.q && !['music', '3d'].includes(st.kind)) search(true); };
    $('pxAdd').onclick = addSelected;
    $('pxOpenMusic').onclick = () => {
      const q = encodeURIComponent(($('pxQuery').value || '').trim());
      window.open(`https://pixabay.com/es/music/${q ? `search/${q}/` : ''}`, '_blank', 'noopener');
    };
    $('pxOpen3d').onclick = () => window.open('https://pixabay.com/es/3d-models/', '_blank', 'noopener');
    $('px3dFile').onchange = e => {
      const file = e.target.files?.[0];
      if (!file) return;
      window.__reels3dAssets ||= [];
      window.__reels3dAssets.push({ name: file.name, type: file.type || 'model/gltf-binary', size: file.size, importedAt: Date.now() });
      $('pxStatus').textContent = `📦 ${file.name} catalogado. Para usarlo en un reel, agregá su render PNG/MP4 como medio.`;
      e.target.value = '';
    };
    $('pxUseMusic').onclick = useMusicUrl;
    $('pxGrid').addEventListener('click', e => {
      const card = e.target.closest('[data-id]');
      if (!card) return;
      const item = st.items.find(x => String(x.id) === card.dataset.id);
      if (!item) return;
      if (st.selected.has(item.id)) st.selected.delete(item.id); else st.selected.set(item.id, item);
      card.classList.toggle('sel', st.selected.has(item.id));
      card.querySelector('.px-check').textContent = st.selected.has(item.id) ? '✓' : '';
      syncSel();
    });
    syncTabs();
    return dlg;
  }

  function syncTabs() {
    document.querySelectorAll('#pxTabs [data-k]').forEach(b => b.classList.toggle('on', b.dataset.k === st.kind));
    const music = st.kind === 'music';
    const threeD = st.kind === '3d';
    $('px3dInfo').hidden = !threeD;
    $('pxMusic').hidden = !music;
    $('pxGrid').hidden = music || threeD;
    $('pxFoot').hidden = music || threeD;
    $('pxOrient').hidden = music || threeD || st.kind === 'video';
    $('pxProvider').hidden = music || threeD;
    $('pxSearch').hidden = music || threeD;
    const nb = $('pxNicheBar');
    if (nb) nb.hidden = music || threeD || !window.StockNicheCatalog?.listNiches;
    if (music) { $('pxStatus').textContent = ''; }
    syncSel();
  }
  function syncSel() {
    $('pxSelCount').textContent = `${st.selected.size} seleccionado${st.selected.size === 1 ? '' : 's'}`;
    $('pxAdd').disabled = !st.selected.size || st.busy;
  }

  const EN_HINT_RE = /\b(luxury|sports|car|yacht|sailing|ocean|mansion|pool|wall|street|exchange|jet|ski|fine|dining|restaurant|watch|private|hotel|city|night|penthouse|view|stock|market|chart|trader|laptop|screen|office|workspace|meeting|business|success|coffee|shopping|smartphone|social|media|entrepreneur|modern|house|beauty|skincare|gym|workout|running|sunrise|sunset|beach|travel|airplane|dog|cat|wedding|party|studio|fashion|camera|coding|robot|artificial|intelligence)\b/i;

  async function search(reset, forceLang = '') {
    const q = ($('pxQuery').value || '').trim();
    if (st.kind === 'music') return;
    st.reqId = (st.reqId || 0) + 1;
    const myReq = st.reqId;
    st.q = q;
    st.page = reset ? 1 : st.page + 1;
    if (reset) { st.items = []; st.selected.clear(); }
    $('pxStatus').textContent = '🔎 Buscando en los bancos de medios…';
    try {
      const lang = forceLang || (/[ñáéíóú]/i.test(q) ? 'es' : (EN_HINT_RE.test(q) ? 'en' : 'es'));
      const params = new URLSearchParams({ q, kind: st.kind, page: String(st.page), orientation: $('pxOrient').value, provider: $('pxProvider').value, lang });
      const res = await pixabayFetch(`/api/agency/admin/pixabay/search?${params}`);
      const data = await res.json().catch(() => ({}));
      if (myReq !== st.reqId) return;
      if (!res.ok || !data.success) throw new Error(data.error || `Error ${res.status}`);
      st.items = reset ? data.items : st.items.concat(data.items);
      render();
      $('pxStatus').textContent = data.items.length ? `${data.total.toLocaleString('es-AR')} resultados (${$('pxProvider').selectedOptions[0]?.textContent || 'Pixabay'})` : 'Sin resultados. Probá con otra palabra (en español o inglés).';
      $('pxMore').hidden = st.items.length >= data.total || !data.items.length;
    } catch (err) {
      if (myReq !== st.reqId) return;
      $('pxStatus').textContent = `❌ ${err.message}`;
    }
    syncSel();
  }

  function render() {
    const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    $('pxGrid').innerHTML = st.items.map(it => `
      <div class="px-item${st.selected.has(it.id) ? ' sel' : ''}" data-id="${esc(it.id)}" title="${esc(it.tags)} · por ${esc(it.user)}">
        ${it.kind === 'video'
          ? `<video src="${esc(it.preview)}" poster="${esc(it.thumb)}" muted loop playsinline preload="none" onmouseenter="this.play()" onmouseleave="this.pause()"></video>`
          : `<img src="${esc(it.thumb)}" alt="${esc(it.tags)}" loading="lazy">`}
        <span class="px-check">${st.selected.has(it.id) ? '✓' : ''}</span>
        <span class="px-meta">${it.source === 'pexels' ? 'Pexels · ' : ''}${it.kind === 'video' ? `▶ ${it.duration}s · ` : ''}${esc(it.tags)}</span>
      </div>`).join('');
  }

  /** Descarga un archivo de Pixabay: directo si el navegador lo permite, si no por el servidor. */
  async function download(url) {
    try {
      const r = await fetch(url, { mode: 'cors' });
      if (r.ok) return await r.blob();
    } catch {}
    const res = await pixabayFetch(`/api/agency/admin/pixabay/file?url=${encodeURIComponent(url)}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `No se pudo descargar (${res.status})`);
    }
    return res.blob();
  }

  function injectFiles(inputId, files) {
    const input = $(inputId);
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
    let i = 0;
    for (const it of st.selected.values()) {
      i++;
      $('pxStatus').textContent = `⬇️ Descargando ${i}/${st.selected.size}…`;
      try {
        const blob = await download(it.url);
        const isVideo = it.kind === 'video';
        const ext = isVideo ? 'mp4' : (String(blob.type).includes('png') ? 'png' : 'jpg');
        files.push(new File([blob], `${String(it.id).startsWith('pexels-') ? '' : 'pixabay-'}${it.id}.${ext}`, { type: blob.type || (isVideo ? 'video/mp4' : 'image/jpeg') }));
      } catch (err) {
        toast(`No se pudo bajar un archivo: ${err.message}`);
      }
    }
    st.busy = false;
    if (!files.length) { $('pxStatus').textContent = '❌ No se pudo descargar ningún archivo.'; syncSel(); return; }
    injectFiles('mediaFiles', files);
    $('pxStatus').textContent = `✅ ${files.length} archivo(s) agregados a la Fábrica.`;
    toast(`🖼 ${files.length} medio(s) libres agregados`);
    st.selected.clear();
    render();
    syncSel();
    $('pixabayDlg').close();
  }

  async function useMusicUrl() {
    const url = ($('pxMusicUrl').value || '').trim();
    if (!/^https:\/\/([a-z0-9-]+\.)*pixabay\.com\//i.test(url)) return toast('Pegá un enlace de Pixabay (https://cdn.pixabay.com/...)');
    try {
      $('pxUseMusic').disabled = true;
      toast('⬇️ Descargando música…');
      const blob = await download(url);
      const name = decodeURIComponent(url.split('/').pop().split('?')[0] || 'pixabay-musica.mp3');
      injectFiles('audioFile', [new File([blob], name.endsWith('.mp3') ? name : `${name}.mp3`, { type: blob.type || 'audio/mpeg' })]);
      $('pixabayDlg').close();
    } catch (err) {
      toast(`❌ ${err.message}`);
    } finally {
      $('pxUseMusic').disabled = false;
    }
  }

  function install() {
    if ($('openPixabayBtn')) return;
    const toolsPanel = document.getElementById('toolsMenuPanel');
    const anchor = document.querySelector('.quick-video-actions .upload-cta-btn');
    if (!toolsPanel && !anchor) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'openPixabayBtn';
    btn.className = toolsPanel ? 'dropdown-item' : 'secondary-btn';
    if (toolsPanel) btn.setAttribute('role', 'menuitem');
    btn.title = 'Buscar fotos, ilustraciones, videos y música libres en Pixabay';
    btn.textContent = '🖼 Stock Pixabay';
    let dlg = null;
    btn.onclick = () => {
      document.getElementById('toolsMenuDropdown')?.removeAttribute('open');
      dlg = dlg || build();
      dlg.showModal();
      setTimeout(() => $('pxQuery')?.focus(), 50);
    };
    if (toolsPanel) toolsPanel.appendChild(btn);
    else anchor.insertAdjacentElement('afterend', btn);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
