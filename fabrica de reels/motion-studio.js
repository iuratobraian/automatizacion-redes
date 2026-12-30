/* Motion Studio — reels animados (HyperFrames), carruseles de feed e historias en cadena
 * con la estructura PROBLEMA → SOLUCIÓN y llamado a comentar una palabra clave.
 *
 * Depende de: motion-planner.js, post-designer.js y hyperframes-scenes.mjs (se carga bajo demanda).
 * Se autoinstala: agrega el botón "🎞 Motion Studio" a la barra superior de la Fábrica.
 */
(() => {
  if (!window.MotionPlanner || !window.PostDesigner) return;

  const $ = id => document.getElementById(id);
  const toast = m => (window.__reelsToast ? window.__reelsToast(m) : console.log(m));
  const RECENT_BRANDS_KEY = 'ks_ms_recent_brands';
  const loadRecentBrands = () => {
    try { const raw = JSON.parse(localStorage.getItem(RECENT_BRANDS_KEY) || '[]'); return Array.isArray(raw) ? raw : []; } catch { return []; }
  };
  const saveRecentBrands = (list) => {
    try { localStorage.setItem(RECENT_BRANDS_KEY, JSON.stringify(list.slice(-12))); } catch {}
  };
  function buildBrandOptionsHtml() {
    const list = window.PostDesigner?.BRAND_LIST || [];
    const featured = list.filter(b => b.featured);
    const rest = list.filter(b => !b.featured);
    let html = '<option value="auto">🔄 Rotar automáticamente</option>';
    if (featured.length) {
      html += `<optgroup label="★ 15 Estilos Destacados">${featured.map(b => `<option value="${b.id}">${b.label} · ${b.category || ''}</option>`).join('')}</optgroup>`;
    }
    if (rest.length) {
      html += `<optgroup label="Catálogo extendido (${rest.length} más)">${rest.map(b => `<option value="${b.id}">${b.label} · ${b.category || ''}</option>`).join('')}</optgroup>`;
    }
    return html;
  }
  // Motion Studio está pensado para HISTORIAS (los reels con video salen de la Fábrica).
  const FORMATS = [
    { id: 'stories', label: '📱 Historias en cadena' },
    { id: 'carousel', label: '🖼 Carrusel / feed' },
    { id: 'reel', label: '🎬 Reel animado' },
    { id: 'pack', label: '📦 Paquete completo' }
  ];

  const css = `
  #motionStudio{width:min(1240px,calc(100% - 24px));max-height:calc(100vh - 24px);overflow:auto;padding:0;border:1px solid rgba(255,255,255,.08);border-radius:22px;background:radial-gradient(1200px 500px at 0% -10%,rgba(232,116,59,.16),transparent 60%),radial-gradient(900px 500px at 100% 0%,rgba(139,92,246,.16),transparent 55%),#111117;box-shadow:0 40px 120px rgba(0,0,0,.55);color-scheme:dark;--ink:#f4f4f5;--muted:#a1a1aa;--surface:#17171f;--surface-2:#1d1d27;--line:rgba(255,255,255,.08);--line-strong:rgba(255,255,255,.14);color:#f4f4f5}
  #motionStudio .secondary-btn{background:rgba(255,255,255,.06);color:#f4f4f5;border:1px solid rgba(255,255,255,.12);border-radius:11px}
  #motionStudio .icon-btn{background:rgba(255,255,255,.08);color:#fff;border:0;border-radius:10px;width:34px;height:34px;font-size:18px;cursor:pointer}
  #motionStudio::backdrop{background:rgba(6,6,10,.62);backdrop-filter:blur(4px)}
  #motionStudio .ms-top{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:14px;padding:16px 20px;background:rgba(14,14,20,.72);backdrop-filter:blur(14px);border-bottom:1px solid rgba(255,255,255,.07)}
  #motionStudio .ms-top h3{margin:0;font-size:19px;letter-spacing:-.01em;font-weight:800;background:linear-gradient(90deg,#fff,#ffd3b8 60%,#c4b5fd);-webkit-background-clip:text;background-clip:text;color:transparent}
  #motionStudio .ms-tabs{display:flex;gap:6px;margin-left:auto;background:rgba(255,255,255,.05);padding:4px;border-radius:12px}
  #motionStudio .ms-tabs button{border:0;background:none;color:var(--muted,#a1a1aa);font:inherit;font-size:12.5px;font-weight:700;padding:7px 14px;border-radius:9px;cursor:pointer}
  #motionStudio .ms-tabs button.on{background:linear-gradient(135deg,#ff7a45,#e8743b 45%,#a855f7);color:#fff;box-shadow:0 6px 18px rgba(232,116,59,.35)}
  #motionStudio .ms-body{padding:16px 20px 22px}
  #motionStudio .ms-grid{display:grid;grid-template-columns:340px 1fr;gap:18px}
  #motionStudio .ms-col{display:flex;flex-direction:column;gap:11px}
  #motionStudio .ms-card{background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.07);border-radius:16px;padding:13px}
  #motionStudio label.ms-l{font-size:10.5px;color:var(--muted);font-weight:800;letter-spacing:.08em;text-transform:uppercase;display:block;margin-bottom:5px}
  #motionStudio select,#motionStudio input[type=text],#motionStudio input[type=number],#motionStudio textarea{width:100%;background:rgba(0,0,0,.28);color:var(--ink);border:1px solid rgba(255,255,255,.1);border-radius:11px;padding:9px 11px;font:inherit;font-size:12.5px;transition:border-color .15s,box-shadow .15s}
  #motionStudio select:focus,#motionStudio input:focus,#motionStudio textarea:focus{outline:0;border-color:#e8743b;box-shadow:0 0 0 3px rgba(232,116,59,.18)}
  #motionStudio textarea{min-height:58px;resize:vertical}
  #motionStudio .ms-fmt,#motionStudio .ms-seg{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  #motionStudio .ms-seg{grid-template-columns:repeat(auto-fit,minmax(90px,1fr))}
  #motionStudio .ms-fmt button,#motionStudio .ms-seg button{padding:9px 6px;border-radius:11px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:var(--ink);font:inherit;font-size:12px;font-weight:700;cursor:pointer;transition:transform .12s,background .15s}
  #motionStudio .ms-fmt button:hover,#motionStudio .ms-seg button:hover{transform:translateY(-1px);background:rgba(255,255,255,.08)}
  #motionStudio .ms-fmt button.on,#motionStudio .ms-seg button.on{background:linear-gradient(135deg,rgba(255,122,69,.9),rgba(168,85,247,.85));border-color:transparent;color:#fff;box-shadow:0 8px 22px rgba(232,116,59,.28)}
  #motionStudio .ms-row{display:flex;gap:8px;align-items:center}
  #motionStudio .ms-go{flex:2;border:0;border-radius:13px;padding:12px;font:inherit;font-weight:800;font-size:14px;color:#fff;cursor:pointer;background:linear-gradient(135deg,#ff7a45,#e8743b 40%,#a855f7);background-size:200% 100%;box-shadow:0 12px 30px rgba(232,116,59,.35);transition:background-position .4s,transform .12s}
  #motionStudio .ms-go:hover{background-position:100% 0;transform:translateY(-1px)}
  #motionStudio .ms-out{display:flex;flex-direction:column;gap:14px;min-width:0}
  #motionStudio .ms-sec{background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.07);border-radius:16px;padding:14px;animation:msIn .35s ease both}
  #motionStudio .ms-sec h4{margin:0 0 10px;font-size:13.5px;font-weight:800}
  @keyframes msIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
  #motionStudio .ms-reel{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}
  #motionStudio .ms-phone{width:270px;height:480px;border-radius:28px;overflow:hidden;border:6px solid #0b0b0f;outline:1px solid rgba(255,255,255,.14);background:#000;position:relative;flex:0 0 auto;box-shadow:0 24px 60px rgba(0,0,0,.5),0 0 0 1px rgba(255,255,255,.04)}
  #motionStudio .ms-phone iframe{position:absolute;left:0;top:0;width:1080px;height:1920px;border:0;transform:scale(.2444);transform-origin:0 0}
  #motionStudio .ms-phone.sm{width:150px;height:267px;border-width:4px;border-radius:18px}
  #motionStudio .ms-phone.sm iframe{transform:scale(.1315)}
  #motionStudio .ms-stories{display:flex;gap:12px;overflow-x:auto;padding:4px 2px 8px}
  #motionStudio .ms-stories .ms-slide{flex:0 0 auto;display:flex;flex-direction:column;gap:6px;align-items:center;font-size:11px;color:var(--muted)}
  #motionStudio .ms-strip{display:flex;gap:10px;overflow-x:auto;padding-bottom:6px}
  #motionStudio .ms-strip .ms-slide{flex:0 0 auto;display:flex;flex-direction:column;gap:6px;align-items:center}
  #motionStudio .ms-strip canvas{height:300px;width:auto;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:#fff;box-shadow:0 12px 30px rgba(0,0,0,.35)}
  #motionStudio .ms-story canvas{height:380px}
  #motionStudio .ms-note{font-size:11.5px;color:var(--muted);line-height:1.55}
  #motionStudio .ms-status{font-size:12px;color:var(--gold-light,#ffd3b8);min-height:16px}
  #motionStudio .ms-empty{display:grid;place-items:center;min-height:420px;border:1px dashed rgba(255,255,255,.12);border-radius:18px;text-align:center;padding:30px}
  #motionStudio .ms-empty b{display:block;font-size:22px;margin-bottom:6px;background:linear-gradient(90deg,#fff,#ffd3b8);-webkit-background-clip:text;background-clip:text;color:transparent}
  @media(max-width:900px){#motionStudio .ms-grid{grid-template-columns:1fr}}
  `;


  const state = { format: 'stories', seed: 1, plan: null, hfBase: null, scenesMod: null, busy: false, canvases: { carousel: [], stories: [] }, lastMp4: null, voiceoverAudio: null, recentBrands: loadRecentBrands(), customAccent: false, lastBrand: null, look: 'moderno', subStyle: 'palabra-activa', sheets: 'plantillas', storyVideos: [] };

  const adminToken = () => { try { return localStorage.getItem('karen_admin_bridge_token') || localStorage.getItem('karen_admin_token') || ''; } catch { return ''; } };
  const api = (p, i = {}) => (window.__reelsLocalApiFetch ? window.__reelsLocalApiFetch(p, i) : fetch(p, i).then(res => ({ res, baseUrl: '' })));
  async function promptAdminLogin() {
    const pass = window.prompt('Tu sesión de administrador en el servidor local venció o no está iniciada.\nIngresá la clave de Dirección para continuar:');
    if (!pass) throw new Error('Sesión de administrador requerida. Iniciá sesión en /admin o ingresá la clave.');
    const { res } = await api('/api/agency/admin/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: pass })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success || !data.token) {
      throw new Error(data.error || 'Clave de administrador incorrecta.');
    }
    try {
      localStorage.setItem('karen_admin_bridge_token', data.token);
      localStorage.setItem('karen_admin_token', data.token);
    } catch {}
    return data.token;
  }
  async function adminApi(path, init = {}, allowReauth = true) {
    const token = adminToken();
    const headers = { 'content-type': 'application/json', ...(init.headers || {}) };
    if (token) {
      headers['x-client-token'] = token;
      headers['authorization'] = `Bearer ${token}`;
    }
    const { res, baseUrl } = await api(path, { ...init, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && allowReauth) {
      await promptAdminLogin();
      return adminApi(path, init, false);
    }
    if (!res.ok || data.success === false) throw new Error(data.error || `Error (${res.status}) en ${path}`);
    return { data, baseUrl };
  }
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  }
  // Vercel corta cualquier petición de más de ~4,5 MB (error 413). Por eso los archivos
  // grandes se suben DIRECTO del navegador a Cloudinary y al servidor sólo le mandamos la URL.
  const INLINE_MAX_BYTES = 3 * 1024 * 1024; // base64 agranda ~33% → 3 MB ≈ 4 MB de JSON
  async function uploadBlobToCloudinary(blob, filename, type) {
    if (window.KSDirectUpload) {
      const asFile = blob instanceof File
        ? blob
        : new File([blob], filename, { type: blob?.type || (type === 'video' ? 'video/mp4' : 'image/jpeg') });
      const up = await window.KSDirectUpload.upload(asFile, { folder: 'karen-studio' });
      return up.url;
    }
    let cfg = { cloudName: 'dpm4bnral', uploadPreset: 'tradeshare_uploads' };
    try {
      const { res } = await api('/api/agency/cloudinary-config');
      const c = await res.json();
      if (c?.cloudName && c?.uploadPreset) cfg = c;
    } catch {}
    const kind = type === 'video' || /^video\//.test(blob.type || '') ? 'video' : 'image';
    const fd = new FormData();
    fd.append('file', blob, filename);
    fd.append('upload_preset', cfg.uploadPreset);
    const r = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/${kind}/upload`, { method: 'POST', body: fd });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.secure_url) throw new Error(d?.error?.message || `Cloudinary respondió ${r.status}`);
    return d.secure_url;
  }
  async function uploadMediaToClient(clientId, { filename, blob, type, targetFormat, notes }) {
    const path = `/api/agency/admin/clients/${encodeURIComponent(clientId)}/upload`;
    let body;
    if (blob.size > INLINE_MAX_BYTES) {
      toast('☁️ Subiendo archivo a la nube…');
      const mediaUrl = await uploadBlobToCloudinary(blob, filename, type);
      body = { filename, mediaUrl, type, targetFormat, notes };
    } else {
      body = { filename, base64Data: await blobToBase64(blob), type, targetFormat, notes };
    }
    const { data } = await adminApi(path, { method: 'POST', body: JSON.stringify(body) });
    return data; // { success, upload, autoDraftPost, autoReelTriggered }
  }
  async function createClientPost(clientId, payload) {
    const { data } = await adminApi(`/api/agency/admin/clients/${encodeURIComponent(clientId)}/posts`, { method: 'POST', body: JSON.stringify(payload) });
    return data.post;
  }
  async function updateClientPost(clientId, postId, payload) {
    const { data } = await adminApi(`/api/agency/admin/clients/${encodeURIComponent(clientId)}/posts/${encodeURIComponent(postId)}`, { method: 'PUT', body: JSON.stringify(payload) });
    return data.post;
  }
  async function approveClientPost(clientId, postId) {
    const { data } = await adminApi(`/api/agency/admin/clients/${encodeURIComponent(clientId)}/posts/${encodeURIComponent(postId)}/approve`, { method: 'POST', body: '{}' });
    return data.post;
  }

  function topicOptions() {
    const lib = window.ReelsIdeaLibrary?.themes || [];
    const labelOf = id => lib.find(t => t.id === id)?.label || id.charAt(0).toUpperCase() + id.slice(1);
    return window.MotionPlanner.topics.map(id => `<option value="${id}">${labelOf(id)}</option>`).join('');
  }

  function build() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const dlg = document.createElement('dialog');
    dlg.id = 'motionStudio'; dlg.className = 'modal';
    dlg.innerHTML = `
      <div class="ms-top"><h3>🎞 Motion Studio</h3><span class="ms-note">historias, feed y reels animados</span>
        <div class="ms-tabs" id="msTabs"><button type="button" data-t="crear" class="on">✨ Crear</button><button type="button" data-t="auto">🤖 Motion automático</button></div>
        <button id="msClose" type="button" class="icon-btn" aria-label="Cerrar">×</button></div>
      <div class="ms-body" id="msCrear">
      <div class="ms-grid">
        <div class="ms-col">
          <div class="ms-card"><label class="ms-l">Qué crear</label><div class="ms-fmt" id="msFmt">${FORMATS.map(f => `<button type="button" data-f="${f.id}">${f.label}</button>`).join('')}</div></div>
          <div class="ms-card ms-col">
            <div><label class="ms-l" for="msScript">📄 Guion (el mismo de reels e historias)</label><select id="msScript"></select></div>
            <div><label class="ms-l" for="msTopic">Tema</label><select id="msTopic">${topicOptions()}</select></div>
            <div><label class="ms-l" for="msProblem">Problema (opcional · uno por línea)</label><textarea id="msProblem" placeholder="Ej.: Respondés tarde&#10;Perdés turnos"></textarea></div>
            <div><label class="ms-l" for="msSolution">Solución (opcional · una por línea)</label><textarea id="msSolution" placeholder="Ej.: Confirmá 24 h antes&#10;Usá respuestas rápidas"></textarea></div>
            <div class="ms-row"><div style="flex:1"><label class="ms-l" for="msKw">Palabra clave</label><input id="msKw" type="text" maxlength="14" placeholder="Auto (GUIA, PLAN…)"></div>
              <div style="flex:1"><label class="ms-l" for="msHandle">@usuario</label><input id="msHandle" type="text" maxlength="40" placeholder="@tumarca"></div></div>
          </div>
          <div class="ms-card ms-col">
            <div><label class="ms-l">Look</label><div class="ms-seg" id="msLook"><button type="button" data-v="moderno">⚡ Moderno</button><button type="button" data-v="clasico">📰 Clásico</button></div></div>
            <div><label class="ms-l">Subtítulos del reel</label><div class="ms-seg" id="msSubStyle"><button type="button" data-v="palabra-activa">Palabra activa</button><button type="button" data-v="caja-activa">Caja</button><button type="button" data-v="de-a-dos">De a dos</button><button type="button" data-v="clasico">Píldora</button></div></div>
            <div><label class="ms-l">Láminas de feed e historias</label><div class="ms-seg" id="msSheets"><button type="button" data-v="plantillas">🖼 Plantillas modernas</button><button type="button" data-v="marca">🎨 Estilo de marca</button></div></div>
            <div class="ms-row"><div style="flex:1"><label class="ms-l" for="msBrand">Estilo (50)</label><div class="ms-row" style="gap:4px"><select id="msBrand" style="flex:1">${buildBrandOptionsHtml()}</select><button id="msRotateBrand" type="button" class="secondary-btn" title="Elegir otro estilo al azar" style="padding:7px 9px">🎲</button></div></div>
              <div><label class="ms-l" for="msAccent">Color</label><input id="msAccent" type="color" value="#e8743b" style="width:44px;height:36px;border:0;background:none;padding:0"></div></div>
          </div>
          <div class="ms-row"><button id="msGen" type="button" class="ms-go">✨ Generar</button><button id="msAnother" type="button" class="secondary-btn" style="flex:1" title="Otra versión con la misma idea">🎲 Otra</button></div>
          <div class="ms-status" id="msStatus"></div>
        </div>
        <div class="ms-out" id="msOut"><div class="ms-empty"><div><b>Tu contenido aparece acá</b><span class="ms-note">Elegí qué crear y pulsá <b style="display:inline;font-size:inherit">Generar</b>: reel con escenas animadas, historias animadas y carrusel con plantillas.</span></div></div></div>
      </div></div>
      <div class="ms-body" id="msAuto" style="display:none"></div>`;
    document.body.appendChild(dlg);

    const btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'openMotionStudio';
    const toolsPanel = document.getElementById('toolsMenuPanel');
    if (toolsPanel) {
      btn.className = 'dropdown-item';
      btn.setAttribute('role', 'menuitem');
      btn.textContent = '📱 Motion Studio · Historias';
      toolsPanel.appendChild(btn);
    } else {
      btn.className = 'top-button'; btn.textContent = '📱 Motion Studio · Historias';
      const right = document.querySelector('.top-right');
      if (right) right.insertBefore(btn, right.firstChild.nextSibling || right.firstChild); else document.body.appendChild(btn);
    }

    btn.onclick = () => {
      document.getElementById('toolsMenuDropdown')?.removeAttribute('open');
      prefill();
      if (!dlg.open) dlg.showModal();
    };
    $('msClose').onclick = () => dlg.close();
    $('msTabs').onclick = e => {
      const b = e.target.closest('button[data-t]'); if (!b) return;
      document.querySelectorAll('#msTabs button').forEach(x => x.classList.toggle('on', x === b));
      $('msCrear').style.display = b.dataset.t === 'crear' ? '' : 'none';
      $('msAuto').style.display = b.dataset.t === 'auto' ? '' : 'none';
      if (b.dataset.t === 'auto') window.MotionAutoPanel?.mount($('msAuto'));
    };
    $('msTopic').addEventListener('change', fillScripts);
    $('msScript').onchange = () => {
      const on = Boolean($('msScript').value);
      ['msProblem', 'msSolution'].forEach(id => { $(id).disabled = on; $(id).style.opacity = on ? '.45' : ''; });
    };
    const seg = (id, key) => { $(id).onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; state[key] = b.dataset.v; syncSeg(); }; };
    seg('msLook', 'look'); seg('msSubStyle', 'subStyle'); seg('msSheets', 'sheets');
    $('msFmt').onclick = e => { const b = e.target.closest('button[data-f]'); if (!b) return; state.format = b.dataset.f; syncFmt(); };
    $('msGen').onclick = () => generate(false);
    $('msAnother').onclick = () => { state.seed += 1; generate(true); };
    $('msBrand').onchange = () => {
      state.customAccent = false;
      const b = window.PostDesigner?.BRANDS?.[$('msBrand').value];
      if (b?.accent) $('msAccent').value = b.accent;
    };
    $('msAccent').oninput = () => { state.customAccent = true; };
    $('msRotateBrand').onclick = () => {
      $('msBrand').value = 'auto';
      state.customAccent = false;
      state.seed += 1;
      generate(true);
    };
    syncFmt();
  }

  function syncFmt() { document.querySelectorAll('#msFmt button').forEach(b => b.classList.toggle('on', b.dataset.f === state.format)); syncSeg(); }
  function syncSeg() {
    [['msLook', 'look'], ['msSubStyle', 'subStyle'], ['msSheets', 'sheets']].forEach(([id, key]) => document.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle('on', b.dataset.v === state[key])));
  }

  /* Guiones: los reels abiertos en la Fábrica y los guardados en la biblioteca para el tema elegido. */
  function scriptCandidates() {
    const rows = (window.ReelsFactory?.getRows?.() || []).map((r, i) => ({ key: `row:${i}`, label: r.hook, script: r })).filter(x => String(x.label || '').trim());
    const topic = $('msTopic')?.value;
    const lib = (window.ReelsIdeaLibrary?.all?.() || []).filter(x => x.hook && (x.problem || x.solution || x.development));
    const mine = lib.filter(x => x.topicId === topic || String(x.id || '').startsWith(`${topic}-`)).slice(0, 80)
      .map(x => ({ key: `lib:${x.id}`, label: x.hook, script: x }));
    return { rows, mine };
  }
  function fillScripts() {
    const sel = $('msScript'); if (!sel) return;
    const prev = sel.value;
    const { rows, mine } = scriptCandidates();
    state.scriptPool = new Map([...rows, ...mine].map(x => [x.key, x.script]));
    const opt = x => `<option value="${x.key}">${String(x.label).replace(/[<&"]/g, '').slice(0, 70)}</option>`;
    sel.innerHTML = '<option value="">🎲 Sin guion: armar desde el tema</option>'
      + (rows.length ? `<optgroup label="🎬 Reels abiertos en la Fábrica (${rows.length})">${rows.map(opt).join('')}</optgroup>` : '')
      + (mine.length ? `<optgroup label="📚 Guiones guardados de este tema (${mine.length})">${mine.map(opt).join('')}</optgroup>` : '');
    if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
    sel.onchange?.();
  }

  function prefill() {
    const h = $('handle')?.value || '';
    if (h && !$('msHandle').value) $('msHandle').value = h;
    const ctxTopic = window.ReelsFactory?.getProject?.()?.clientContext?.topic;
    const t = ctxTopic || window.__reelsClientTopic;
    if (t && [...$('msTopic').options].some(o => o.value === t)) $('msTopic').value = t;
    fillScripts();
  }

  const status = m => { const e = $('msStatus'); if (e) e.textContent = m || ''; };
  // Mismo interruptor «💬 Subtítulos» de la Fábrica
  const subsOn = () => window.StudioAudio?.subtitlesOn?.() !== false;

  async function loadScenesModule() {
    if (state.scenesMod) return state.scenesMod;
    try { state.scenesMod = await import('./hyperframes-scenes.mjs'); }
    catch (err) { throw new Error('Para ver el reel animado abrí la Fábrica desde el servidor (http://localhost:5680/fabrica-de-reels/), no desde un archivo.'); }
    return state.scenesMod;
  }

  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  const canvasBlob = c => new Promise(r => c.toBlob(r, 'image/png'));
  const slug = s => String(s || 'pieza').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'pieza';

  function resolveSelectedBrand() {
    const sel = $('msBrand').value;
    const PD = window.PostDesigner;
    let brandObj = null;
    if (sel === 'auto' && PD?.pickRotatedBrand) {
      brandObj = PD.pickRotatedBrand(state.seed + Date.now() % 97, state.recentBrands);
      if (brandObj?.id) {
        state.recentBrands = [...state.recentBrands.filter(x => x !== brandObj.id), brandObj.id].slice(-12);
        saveRecentBrands(state.recentBrands);
      }
    } else {
      brandObj = PD?.BRANDS?.[sel] || PD?.BRAND_LIST?.[0] || { id: 'crema', label: 'Crema & Coral', category: 'Editorial', accent: '#e8743b' };
    }
    state.lastBrand = brandObj;
    if (!state.customAccent && brandObj?.accent) $('msAccent').value = brandObj.accent;
    return brandObj;
  }

  function options() {
    const brandObj = resolveSelectedBrand();
    return {
      topicId: $('msTopic').value,
      problem: $('msProblem').value,
      solution: $('msSolution').value,
      keyword: $('msKw').value.trim(),
      handle: $('msHandle').value.trim(),
      brandId: brandObj.id,
      brandLabel: brandObj.label,
      brandCategory: brandObj.category,
      brand: state.customAccent ? { accent: $('msAccent').value } : {},
      seed: state.seed,
      script: state.scriptPool?.get($('msScript')?.value) || null,
      look: state.look,
      subStyle: state.subStyle,
      sheets: state.sheets
    };
  }

  async function generate(isAnother) {
    if (state.busy) return;
    state.busy = true;
    try {
      status('Generando…');
      const o = options();
      const plan = window.MotionPlanner.plan(o);
      state.plan = { ...plan, opts: o };
      const out = $('msOut'); out.innerHTML = '';
      const want = f => state.format === f || state.format === 'pack';

      if (want('reel')) await renderReelSection(out, plan, o);
      state.storyVideos = [];
      if (want('stories')) await renderStoryMotion(out, plan, o);
      if (want('carousel')) await renderStrip(out, 'carousel', '🖼 Carrusel de feed (1080×1350)', plan.carousel.slides, { format: 'feed' }, o);
      if (want('stories')) await renderStrip(out, 'stories', '📱 Historias quietas (1080×1920)', plan.stories.frames, { format: 'story' }, o);
      renderCaption(out, plan);
      renderSchedulePanel(out, plan);
      const idx = (window.PostDesigner?.BRAND_IDS || []).indexOf(o.brandId);
      const styleBadge = idx >= 0 ? ` · Estilo #${idx + 1}/50: ${o.brandLabel} (${o.brandCategory})` : '';
      status((isAnother ? 'Nueva versión lista' : 'Listo') + styleBadge);
    } catch (err) {
      status(err.message || 'No se pudo generar.');
    } finally { state.busy = false; }
  }

  async function renderReelSection(out, plan, o) {
    const sec = document.createElement('div'); sec.className = 'ms-sec';
    sec.innerHTML = `<h4>🎬 Reel animado · ${plan.reel.duration.toFixed(0)} s · HyperFrames</h4><div class="ms-reel"><div class="ms-phone" id="msPhone"></div><div class="ms-col" style="flex:1;min-width:230px"><div class="ms-note"><b>Escenas:</b> ${plan.reel.scenes.map(s => s.type).join(' → ')}<br>Palabra clave: <b>${plan.keyword}</b>. Hacé clic en la vista previa para pausar.</div><button id="msRender" type="button" class="primary-btn">🎬 Renderizar MP4 (HyperFrames)</button><div class="ms-status" id="msRenderStatus"></div><a id="msDl" class="secondary-btn accent" style="display:none;text-align:center;text-decoration:none"></a><hr style="border-color:var(--line);margin:10px 0 6px"><div class="ms-note"><b>🎙️ Voz en off (VoxStudio)</b></div><button id="msVoice" type="button" class="secondary-btn">🎙️ Generar voz en off</button><div class="ms-status" id="msVoiceStatus"></div><audio id="msVoiceAudio" controls style="display:none;width:100%"></audio><button id="msSubs" type="button" class="secondary-btn" style="display:none">📝 Extraer subtítulos</button><textarea id="msSrt" style="display:none;min-height:130px" aria-label="Subtítulos SRT"></textarea><button id="msSrtDl" type="button" class="secondary-btn accent" style="display:none">⬇ Descargar subtítulos (.srt)</button><button id="msVoiceDl" type="button" class="secondary-btn" style="display:none">⬇ Descargar voz</button><button id="msVoiceMux" type="button" class="secondary-btn accent" style="display:none">🔊 Pegar la voz al MP4 ya renderizado</button></div></div>`;
    out.appendChild(sec);
    try {
      const mod = await loadScenesModule();
      const html = mod.buildSceneReelHtml({ scenes: plan.reel.scenes, brandId: o.brandId, brand: o.brand, handle: o.handle, seed: o.seed, look: o.look, subStyle: o.subStyle, subtitles: subsOn(), width: 1080, height: 1920, isPreview: true });
      const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts'); f.srcdoc = html;
      $('msPhone').appendChild(f);
    } catch (err) { $('msPhone').innerHTML = `<div class="ms-note" style="padding:14px">${err.message}</div>`; }
    state.lastMp4 = null;
    state.voiceoverAudio = null;
    $('msRender').onclick = () => renderMp4(plan, o);
    $('msVoice').onclick = () => generateVoiceover(plan);
    $('msVoiceMux').onclick = () => muxVoiceoverIntoMp4();
    $('msSubs').onclick = () => extractSubtitles(plan);
    $('msSrtDl').onclick = () => download(new Blob([$('msSrt').value], { type: 'application/x-subrip' }), `subtitulos-${slug(plan.title.lines.join(' '))}.srt`);
    $('msVoiceDl').onclick = async () => {
      const blob = await (await fetch(state.voiceoverAudio)).blob();
      download(blob, `voz-${slug(plan.title.lines.join(' '))}.${blob.type.includes('mp') ? 'mp3' : 'wav'}`);
    };
  }

  /* Los subtítulos salen del guion que se narró; los tiempos se ajustan a las pausas de la voz. */
  async function extractSubtitles(plan) {
    const s = $('msVoiceStatus');
    try {
      s.textContent = 'Analizando la voz…';
      const bytes = await (await fetch(state.voiceoverAudio)).arrayBuffer();
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const audio = await ac.decodeAudioData(bytes);
      ac.close();
      const silences = window.ReelSubtitles.detectSilences(audio.getChannelData(0), audio.sampleRate);
      const cues = window.ReelSubtitles.fromScript(plan.voiceover, audio.duration, silences);
      if (!cues.length) throw new Error('No hay guion de voz para subtitular.');
      $('msSrt').value = window.ReelSubtitles.stringify(cues);
      $('msSrt').style.display = 'block';
      $('msSrtDl').style.display = 'inline-block';
      s.textContent = `${cues.length} subtítulos listos. Podés corregirlos antes de descargar.`;
    } catch (err) { s.textContent = `No se pudieron extraer los subtítulos: ${err.message}`; }
  }

  async function generateVoiceover(plan) {
    const s = $('msVoiceStatus'); const btn = $('msVoice'); btn.disabled = true;
    s.textContent = 'Generando voz con VoxStudio…';
    try {
      // La voz queda como data: URL: así la escucha el reproductor, la lee «Extraer subtítulos» y la
      // acepta «Pegar la voz al MP4» (el servidor espera base64). Antes solo se leía audioUrl, y la voz
      // gratis (que llega en base64) o un trabajo en cola del puente dejaban el reproductor vacío.
      let dataUrl = '';
      if (typeof window.VoxPanel?.generateVoiceFile === 'function') {
        const file = await window.VoxPanel.generateVoiceFile(plan.voiceover, 'Kore');
        dataUrl = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || ''));
          fr.onerror = () => reject(new Error('No se pudo leer el audio de la voz.'));
          fr.readAsDataURL(file);
        });
      } else {
        const { res } = await api('/api/voiceover/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: plan.voiceover, voice: 'Kore' }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'VoxStudio no respondió.');
        dataUrl = data.audioBase64 ? `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}` : (data.audioUrl || data.mp4Url || '');
      }
      if (!dataUrl) throw new Error('VoxStudio no devolvió el audio.');
      state.voiceoverAudio = dataUrl;
      const audioEl = $('msVoiceAudio'); audioEl.src = state.voiceoverAudio; audioEl.style.display = 'block';
      $('msVoiceMux').style.display = state.lastMp4 ? 'inline-block' : 'none';
      $('msSubs').style.display = $('msVoiceDl').style.display = 'inline-block';
      $('msSrt').style.display = $('msSrtDl').style.display = 'none';
      const secs = await new Promise(resolve => { audioEl.onloadedmetadata = () => resolve(Math.round(audioEl.duration) || '?'); audioEl.onerror = () => resolve('?'); setTimeout(() => resolve('?'), 4000); });
      s.textContent = `Listo (${secs} s). Si ya renderizaste el MP4, pegala con el botón de abajo.`;
    } catch (err) {
      s.textContent = err.message || 'No se pudo generar la voz. ¿VoxStudio está abierto?';
    } finally { btn.disabled = false; }
  }

  async function muxVoiceoverIntoMp4() {
    const s = $('msVoiceStatus');
    if (!state.lastMp4) { s.textContent = 'Primero renderizá el MP4.'; return; }
    if (!state.voiceoverAudio) { s.textContent = 'Primero generá la voz en off.'; return; }
    s.textContent = 'Mezclando voz y video con ffmpeg…';
    try {
      const { res, baseUrl } = await api('/api/hyperframes/add-audio', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ storedFilename: state.lastMp4.storedFilename, audioUrl: state.voiceoverAudio })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.downloadUrl) throw new Error(data.error || 'No se pudo mezclar la voz.');
      showMp4(data, baseUrl);
      s.textContent = 'Voz agregada al MP4. Descargalo arriba.';
    } catch (err) { s.textContent = err.message; }
  }

  async function renderMp4(plan, o) {
    const s = $('msRenderStatus'); const btn = $('msRender'); btn.disabled = true;
    s.textContent = 'Renderizando cuadro por cuadro… puede tardar 1–3 minutos.';
    try {
      const api = window.__reelsLocalApiFetch || ((p, i) => fetch(p, i).then(res => ({ res, baseUrl: '' })));
      const { res, baseUrl } = await api('/api/hyperframes/render', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ engine: 'scenes', scenes: plan.reel.scenes, brandId: o.brandId, brand: o.brand, handle: o.handle, seed: o.seed, look: o.look, subStyle: o.subStyle, subtitles: subsOn(), quality: '1080x1920@30', filename: `motion-${slug(plan.title.lines.join(' '))}` })
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 202 && data.jobId) {
        s.textContent = 'En cola… esperando el render.';
        const poll = async () => {
          for (let i = 0; i < 120; i++) {
            await new Promise(r => setTimeout(r, 3000));
            const r2 = await api(data.statusUrl, { cache: 'no-store' }); const j = await r2.res.json().catch(() => ({}));
            const st = j.job?.status;
            if (st === 'completed' || st === 'done' || j.job?.result?.downloadUrl) return j.job.result;
            if (st === 'failed') throw new Error(j.job?.error || 'El render falló.');
          }
          throw new Error('El render tarda demasiado. Revisalo en unos minutos.');
        };
        const result = await poll();
        return showMp4(result, baseUrl);
      }
      if (!res.ok || !data.downloadUrl) throw new Error(data.error || 'No se pudo renderizar. Iniciá el puente local (puerto 5680).');
      showMp4(data, baseUrl);
    } catch (err) { s.textContent = err.message; } finally { btn.disabled = false; }
  }

  function showMp4(data, baseUrl) {
    $('msRenderStatus').textContent = `Listo (${(data.size / 1048576).toFixed(1)} MB).`;
    const a = $('msDl'); a.style.display = 'block'; a.href = `${baseUrl || ''}${data.downloadUrl}`; a.textContent = `⬇ Descargar ${data.filename || 'reel.mp4'}`;
    state.lastMp4 = { ...data, baseUrl: baseUrl || '' };
    if ($('msVoiceMux')) $('msVoiceMux').style.display = state.voiceoverAudio ? 'inline-block' : 'none';
    if ($('msSchedPanel')) refreshSchedulePanelAvailability();
  }

  /* Plantillas del editor por rol (portada, lista, pasos, cierre…): se precargan fondo y fuente antes de dibujar. */
  async function withTemplates(items, o) {
    const EP = window.EditorPlantillas;
    if (o.sheets !== 'plantillas' || !EP?.planCarouselTemplates) return items;
    const toText = it => ({ ...it, headline: it.title || '', kicker: it.kind === 'step' ? `Paso ${it.n}` : '' });
    const presetId = o.seed % 2 ? 'oscuro-dorado' : '';
    const plan = EP.planCarouselTemplates(items.map(toText), { seed: o.seed, presetId });
    await Promise.all(plan.map(p => Promise.all([EP.preload(p.templateId), EP.loadFont?.(EP.styleFor(p.templateId, { presetId }).font.id)])));
    return items.map((it, i) => ({ ...it, templateId: plan[i].templateId, presetId }));
  }

  /* Historias animadas: cada historia es una escena corta del motor del reel (poll, lista, impacto, CTA). */
  async function renderStoryMotion(out, plan, o) {
    const frames = (plan.stories.frames || []).filter(f => f.scene);
    if (!frames.length) return;
    const sec = document.createElement('div'); sec.className = 'ms-sec';
    sec.innerHTML = `<h4>🎞 Historias animadas · ${frames.length} en cadena</h4><div class="ms-stories" id="msStoryMotion"></div><div class="ms-row" style="margin-top:8px;flex-wrap:wrap"><button id="msStoryRender" type="button" class="secondary-btn accent">🎬 Renderizar historias en video</button><span class="ms-status" id="msStoryStatus"></span></div>`;
    out.appendChild(sec);
    let mod = null;
    try { mod = await loadScenesModule(); } catch (err) { $('msStoryMotion').innerHTML = `<div class="ms-note">${err.message}</div>`; return; }
    frames.forEach((f, i) => {
      const w = document.createElement('div'); w.className = 'ms-slide';
      const ph = document.createElement('div'); ph.className = 'ms-phone sm';
      const fr = document.createElement('iframe'); fr.setAttribute('sandbox', 'allow-scripts');
      fr.srcdoc = mod.buildSceneReelHtml({ scenes: [f.scene], brandId: o.brandId, brand: o.brand, handle: o.handle, seed: o.seed + i, look: o.look, subStyle: o.subStyle, subtitles: false, progressBar: false, width: 1080, height: 1920, isPreview: true });
      ph.appendChild(fr); w.appendChild(ph);
      const lab = document.createElement('span'); lab.textContent = `${i + 1}. ${f.scene.type}`; w.appendChild(lab);
      $('msStoryMotion').appendChild(w);
    });
    $('msStoryRender').onclick = async () => {
      const st = $('msStoryStatus'); const btn = $('msStoryRender'); btn.disabled = true;
      state.storyVideos = [];
      try {
        for (let i = 0; i < frames.length; i++) {
          st.textContent = `Renderizando historia ${i + 1}/${frames.length}…`;
          const { res, baseUrl } = await api('/api/hyperframes/render', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ engine: 'scenes', scenes: [frames[i].scene], brandId: o.brandId, brand: o.brand, handle: o.handle, seed: o.seed + i, look: o.look, subStyle: o.subStyle, subtitles: false, progressBar: false, quality: '1080x1920@30', filename: `historia-${String(i + 1).padStart(2, '0')}-${slug(plan.title.lines.join(' '))}` }) });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.downloadUrl) throw new Error(data.error || 'No se pudo renderizar. ¿Está el puente local (5680)?');
          state.storyVideos.push({ ...data, baseUrl: baseUrl || '' });
          const a = document.createElement('a'); a.className = 'secondary-btn'; a.style.textDecoration = 'none'; a.href = `${baseUrl || ''}${data.downloadUrl}`; a.textContent = `⬇ ${i + 1}`;
          $('msStoryMotion').children[i]?.appendChild(a);
        }
        st.textContent = `Listas ${frames.length} historias en video. «Programar las historias» ahora sube los videos.`;
      } catch (err) { st.textContent = err.message; } finally { btn.disabled = false; }
    };
  }

  async function renderStrip(out, key, title, items, fmt, o) {
    items = await withTemplates(items, o);
    const sec = document.createElement('div'); sec.className = 'ms-sec' + (key === 'stories' ? ' ms-story' : '');
    sec.innerHTML = `<h4>${title}</h4><div class="ms-strip"></div><div class="ms-row" style="margin-top:8px"><button type="button" class="secondary-btn accent" data-zip>⬇ Descargar todo (.zip)</button><span class="ms-note">Cada lámina también se descarga con su botón.</span></div>`;
    out.appendChild(sec);
    const strip = sec.querySelector('.ms-strip');
    const canvases = window.PostDesigner.renderAll(items, { ...fmt, brandId: o.brandId, brand: o.brand, handle: o.handle });
    state.canvases[key] = canvases;
    const base = `${key === 'stories' ? 'historia' : 'feed'}-${slug(state.plan.title.lines.join(' '))}`;
    canvases.forEach((c, i) => {
      const w = document.createElement('div'); w.className = 'ms-slide'; w.appendChild(c);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'secondary-btn'; b.textContent = `⬇ ${i + 1}/${canvases.length}`;
      b.onclick = async () => download(await canvasBlob(c), `${base}-${String(i + 1).padStart(2, '0')}.png`);
      w.appendChild(b); strip.appendChild(w);
    });
    sec.querySelector('[data-zip]').onclick = async () => {
      const files = []; for (let i = 0; i < canvases.length; i++) files.push({ name: `${base}-${String(i + 1).padStart(2, '0')}.png`, blob: await canvasBlob(canvases[i]) });
      download(await window.PostDesigner.zip(files), `${base}.zip`);
    };
  }

  function renderCaption(out, plan) {
    const sec = document.createElement('div'); sec.className = 'ms-sec';
    sec.innerHTML = `<h4>📝 Descripción para Instagram</h4><textarea id="msCap" style="min-height:150px"></textarea><div class="ms-row" style="margin-top:8px"><button type="button" class="secondary-btn accent" id="msCopy">📋 Copiar descripción</button></div>`;
    out.appendChild(sec);
    $('msCap').value = plan.caption;
    $('msCopy').onclick = async () => { try { await navigator.clipboard.writeText($('msCap').value); toast('Descripción copiada'); } catch (_) { $('msCap').select(); } };
  }

  function nowPlusMinutesLocal(min) {
    const d = new Date(Date.now() + min * 60000);
    d.setSeconds(0, 0);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function renderSchedulePanel(out, plan) {
    const sec = document.createElement('div'); sec.className = 'ms-sec'; sec.id = 'msSchedPanel';
    const hasToken = Boolean(adminToken());
    sec.innerHTML = `<h4>✅ Aprobar y programar publicación</h4>
      ${hasToken ? '' : '<div class="ms-note" style="color:var(--gold-light)">No encontré una sesión de administrador en este navegador. Iniciá sesión en el panel Admin (en esta misma pestaña del puente) y volvé a generar para poder programar.</div>'}
      <div class="ms-row"><div style="flex:1"><label class="ms-l" for="msSchedClient">Cliente (ID)</label><input id="msSchedClient" type="text" placeholder="id del cliente en Karen Studio"></div>
        <div style="flex:1"><label class="ms-l" for="msSchedWhen">Publicar a partir de</label><input id="msSchedWhen" type="datetime-local"></div></div>
      <div class="ms-row"><div style="flex:1"><label class="ms-l" for="msSchedGap">Separación entre historias (segundos)</label><input id="msSchedGap" type="text" value="90"></div></div>
      <div class="ms-row" style="flex-wrap:wrap;gap:6px">
        <button id="msSchedReel" type="button" class="secondary-btn accent" style="display:none">✅ Programar el reel</button>
        <button id="msSchedCarousel" type="button" class="secondary-btn accent" style="display:none">✅ Programar el carrusel</button>
        <button id="msSchedStories" type="button" class="secondary-btn accent" style="display:none">✅ Programar las historias</button>
      </div>
      <div class="ms-status" id="msSchedStatus"></div>`;
    out.appendChild(sec);
    $('msSchedClient').value = window.__reelsClientId || '';
    $('msSchedWhen').value = nowPlusMinutesLocal(30);
    $('msSchedReel').onclick = () => scheduleReel(plan);
    $('msSchedCarousel').onclick = () => scheduleCarousel(plan);
    $('msSchedStories').onclick = () => scheduleStories(plan);
    refreshSchedulePanelAvailability();
  }

  function refreshSchedulePanelAvailability() {
    if ($('msSchedReel')) $('msSchedReel').style.display = state.lastMp4 ? 'inline-block' : 'none';
    if ($('msSchedCarousel')) $('msSchedCarousel').style.display = (state.canvases.carousel || []).length ? 'inline-block' : 'none';
    if ($('msSchedStories')) $('msSchedStories').style.display = (state.canvases.stories || []).length ? 'inline-block' : 'none';
  }

  function schedInputs() {
    const clientId = $('msSchedClient').value.trim();
    const whenLocal = $('msSchedWhen').value;
    const gapSec = Math.max(20, Number($('msSchedGap').value) || 90);
    if (!clientId) throw new Error('Escribí el ID del cliente para poder programar.');
    if (!adminToken()) throw new Error('No hay sesión de administrador en este navegador.');
    const scheduledAt = whenLocal ? new Date(whenLocal).toISOString() : new Date(Date.now() + 30 * 60000).toISOString();
    return { clientId, scheduledAt, gapSec };
  }

  async function scheduleReel(plan) {
    const s = $('msSchedStatus');
    try {
      const { clientId, scheduledAt } = schedInputs();
      if (!state.lastMp4) throw new Error('Primero renderizá el MP4 del reel.');
      s.textContent = 'Subiendo el MP4 al cliente…';
      const mp4Res = await api(state.lastMp4.downloadUrl);
      const blob = await mp4Res.res.blob();
      const up = await uploadMediaToClient(clientId, { filename: state.lastMp4.filename || 'reel.mp4', blob, type: 'video', targetFormat: 'reel', notes: plan.caption });
      let post = up.autoDraftPost;
      if (post) {
        post = await updateClientPost(clientId, post.id, { caption: plan.caption, scheduledAt });
      } else {
        post = await createClientPost(clientId, { type: 'reel', caption: plan.caption, mediaUrl: up.upload.url, scheduledAt, autoPublish: true, status: 'scheduled' });
      }
      await approveClientPost(clientId, post.id);
      s.textContent = `Reel programado para ${new Date(scheduledAt).toLocaleString()}.`;
      toast('Reel programado');
    } catch (err) { s.textContent = err.message; }
  }

  async function scheduleCarousel(plan) {
    const s = $('msSchedStatus');
    try {
      const { clientId, scheduledAt } = schedInputs();
      const canvases = state.canvases.carousel || [];
      if (!canvases.length) throw new Error('Primero generá el carrusel.');
      s.textContent = `Subiendo ${canvases.length} lámina(s) del carrusel…`;
      const urls = [];
      for (let i = 0; i < canvases.length; i++) {
        const blob = await canvasBlob(canvases[i]);
        const up = await uploadMediaToClient(clientId, { filename: `carrusel-${String(i + 1).padStart(2, '0')}.png`, blob, type: 'image', targetFormat: 'feed', notes: plan.caption });
        urls.push(up.upload.url);
      }
      const post = await createClientPost(clientId, { type: 'feed', caption: plan.caption, mediaUrls: urls, scheduledAt, autoPublish: true, status: 'scheduled' });
      await approveClientPost(clientId, post.id);
      s.textContent = `Carrusel (${urls.length} láminas) programado como un solo post para ${new Date(scheduledAt).toLocaleString()}.`;
      toast('Carrusel programado');
    } catch (err) { s.textContent = err.message; }
  }

  async function scheduleStories(plan) {
    const s = $('msSchedStatus');
    try {
      const { clientId, scheduledAt, gapSec } = schedInputs();
      const canvases = state.canvases.stories || [];
      const frames = plan.stories.frames || [];
      if (!canvases.length) throw new Error('Primero generá las historias.');
      s.textContent = `Subiendo y encadenando ${canvases.length} historia(s)…`;
      const vids = state.storyVideos || [];
      const useVideo = vids.length > 0;
      const total = useVideo ? vids.length : canvases.length;
      const motionFrames = useVideo ? frames.filter(f => f.scene) : frames;
      for (let i = 0; i < total; i++) {
        const blob = useVideo ? await (await api(vids[i].downloadUrl)).res.blob() : await canvasBlob(canvases[i]);
        const up = await uploadMediaToClient(clientId, { filename: `historia-${String(i + 1).padStart(2, '0')}.${useVideo ? 'mp4' : 'png'}`, blob, type: useVideo ? 'video' : 'image', targetFormat: 'story', notes: motionFrames[i]?.title || '' });
        const whenIso = new Date(new Date(scheduledAt).getTime() + i * gapSec * 1000).toISOString();
        const post = await createClientPost(clientId, {
          type: 'story', caption: '', mediaUrl: up.upload.url, scheduledAt: whenIso, autoPublish: true, status: 'scheduled',
          storyText: motionFrames[i]?.title ? String(motionFrames[i].title).slice(0, 140) : ''
        });
        await approveClientPost(clientId, post.id);
      }
      s.textContent = `${total} historia(s) ${useVideo ? 'animadas ' : ''}programadas en cadena, separadas por ${gapSec}s, desde ${new Date(scheduledAt).toLocaleString()}.`;
      toast('Historias programadas en cadena');
    } catch (err) { s.textContent = err.message; }
  }

  function planForFactoryRow(row = {}) {
    const topicId = String(row.topicId || 'marketing');
    const keyword = (String(row.cta || '').match(/["“']([A-ZÁÉÍÓÚÑ0-9]{3,16})["”']/i) || [])[1] || 'GUIA';
    const plan = window.MotionPlanner.plan({
      topicId,
      script: row.hook ? row : null, // el guion del reel manda (gancho, problema, solución, pregunta, CTA)
      problem: [row.problem, row.development].filter(Boolean).join('\n') || row.reveal || row.hook || '',
      solution: [row.value, row.solution].filter(Boolean).join('\n') || row.reveal || '',
      keyword,
      handle: $('handle')?.value || '',
      brandId: row.brandId || 'auto',
      seed: Number(String(row.id || '').replace(/\D/g, '').slice(-6)) || Date.now() % 10000
    });
    return plan;
  }

  window.MotionStudio = Object.freeze({ open() { $('openMotionStudio')?.click(); }, get plan() { return state.plan; }, planForFactoryRow });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
