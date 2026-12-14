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
    const groups = new Map();
    list.forEach(b => {
      const cat = b.category || 'Estilos';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(b);
    });
    let html = '<option value="auto">🔄 Rotar automáticamente (50 estilos)</option>';
    for (const [cat, items] of groups.entries()) {
      html += `<optgroup label="${cat}">${items.map(b => `<option value="${b.id}">${b.label}</option>`).join('')}</optgroup>`;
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
  #motionStudio{width:min(1180px,calc(100% - 28px));max-height:calc(100vh - 28px);overflow:auto;padding:18px}
  #motionStudio .ms-grid{display:grid;grid-template-columns:330px 1fr;gap:18px;margin-top:10px}
  #motionStudio .ms-col{display:flex;flex-direction:column;gap:10px}
  #motionStudio label.ms-l{font-size:11px;color:var(--muted);font-weight:700;letter-spacing:.04em;text-transform:uppercase;display:block;margin-bottom:4px}
  #motionStudio select,#motionStudio input[type=text],#motionStudio textarea{width:100%;background:var(--surface-2);color:var(--ink);border:1px solid var(--line-strong);border-radius:9px;padding:8px 10px;font:inherit;font-size:12.5px}
  #motionStudio textarea{min-height:62px;resize:vertical}
  #motionStudio .ms-fmt{display:flex;gap:6px;flex-wrap:wrap}
  #motionStudio .ms-fmt button{flex:1 1 45%;padding:8px 6px;border-radius:9px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink);font:inherit;font-size:12px;font-weight:700;cursor:pointer}
  #motionStudio .ms-fmt button.on{background:var(--pink-soft);border-color:var(--pink);color:#fff}
  #motionStudio .ms-row{display:flex;gap:8px;align-items:center}
  #motionStudio .ms-out{display:flex;flex-direction:column;gap:14px;min-width:0}
  #motionStudio .ms-sec{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px}
  #motionStudio .ms-sec h4{margin:0 0 8px;font-size:13px}
  #motionStudio .ms-reel{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}
  #motionStudio .ms-phone{width:270px;height:480px;border-radius:18px;overflow:hidden;border:1px solid var(--line-strong);background:#000;position:relative;flex:0 0 auto}
  #motionStudio .ms-phone iframe{position:absolute;left:0;top:0;width:1080px;height:1920px;border:0;transform:scale(.25);transform-origin:0 0}
  #motionStudio .ms-strip{display:flex;gap:10px;overflow-x:auto;padding-bottom:6px}
  #motionStudio .ms-strip .ms-slide{flex:0 0 auto;display:flex;flex-direction:column;gap:6px;align-items:center}
  #motionStudio .ms-strip canvas{height:300px;width:auto;border-radius:10px;border:1px solid var(--line-strong);background:#fff}
  #motionStudio .ms-story canvas{height:380px}
  #motionStudio .ms-note{font-size:11.5px;color:var(--muted);line-height:1.5}
  #motionStudio .ms-status{font-size:12px;color:var(--gold-light);min-height:16px}
  #motionStudio .ms-editor{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  #motionStudio .ms-edit-field{display:flex;flex-direction:column;gap:3px}
  #motionStudio .ms-edit-field.full{grid-column:1/-1}
  #motionStudio .ms-edit-field span{font-size:10px;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.03em}
  #motionStudio .ms-edit-field input,#motionStudio .ms-edit-field textarea{width:100%;box-sizing:border-box}
  @media(max-width:650px){#motionStudio .ms-editor{grid-template-columns:1fr}}
  @media(max-width:900px){#motionStudio .ms-grid{grid-template-columns:1fr}}
  `;

  const state = { format: 'stories', seed: 1, plan: null, hfBase: null, scenesMod: null, busy: false, canvases: { carousel: [], stories: [] }, lastMp4: null, voiceoverAudio: null, recentBrands: loadRecentBrands(), customAccent: false, lastBrand: null };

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

  function modelOptions() {
    return (window.MotionPlanner.models || []).map(m => `<option value="${m.id}">${m.label}</option>`).join('');
  }

  function build() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const dlg = document.createElement('dialog');
    dlg.id = 'motionStudio'; dlg.className = 'modal';
    dlg.innerHTML = `
      <div class="modal-head"><h3>📱 Motion Studio · historias, feed y reels animados</h3><button id="msClose" type="button" class="icon-btn" aria-label="Cerrar">×</button></div>
      <p class="ms-note" style="margin:0">Elegí un tema (o escribí el problema y la solución) y la Fábrica arma la historia <b>problema → solución</b> con gancho, datos, pasos y llamado a comentar una palabra. Reels con HyperFrames, carruseles 4:5 e historias 9:16.</p>
      <div class="ms-grid">
        <div class="ms-col">
          <div><label class="ms-l">Qué crear</label><div class="ms-fmt" id="msFmt">${FORMATS.map(f => `<button type="button" data-f="${f.id}">${f.label}</button>`).join('')}</div></div>
          <div><label class="ms-l" for="msTopic">Tema</label><select id="msTopic">${topicOptions()}</select></div>
          <div><label class="ms-l" for="msModel">Modelo de narrativa</label><select id="msModel">${modelOptions()}</select></div>
          <div><label class="ms-l" for="msProblem">Problema (opcional · uno por línea)</label><textarea id="msProblem" placeholder="Ej.: Respondés tarde&#10;Perdés turnos"></textarea></div>
          <div><label class="ms-l" for="msSolution">Solución (opcional · una por línea)</label><textarea id="msSolution" placeholder="Ej.: Confirmá 24 h antes&#10;Usá respuestas rápidas"></textarea></div>
          <div class="ms-row"><div style="flex:1"><label class="ms-l" for="msKw">Palabra clave</label><input id="msKw" type="text" maxlength="14" placeholder="Auto (GUIA, PLAN…)"></div>
            <div style="flex:1"><label class="ms-l" for="msBrand">Estilo (50 disponibles)</label><div class="ms-row" style="gap:4px"><select id="msBrand" style="flex:1">${buildBrandOptionsHtml()}</select><button id="msRotateBrand" type="button" class="secondary-btn" title="Elegir otro estilo al azar" style="padding:7px 9px">🎲</button></div></div></div>
          <div class="ms-row"><div style="flex:1"><label class="ms-l" for="msHandle">@usuario</label><input id="msHandle" type="text" maxlength="40" placeholder="@tumarca"></div>
            <div><label class="ms-l" for="msAccent">Color</label><input id="msAccent" type="color" value="#e8743b" style="width:44px;height:34px;border:0;background:none;padding:0"></div></div>
          <div class="ms-row"><button id="msGen" type="button" class="primary-btn" style="flex:2">✨ Generar</button><button id="msAnother" type="button" class="secondary-btn" style="flex:1" title="Otra versión con la misma idea">🎲 Otra</button></div>
          <div class="ms-status" id="msStatus"></div>
        </div>
        <div class="ms-out" id="msOut"><div class="ms-note">Pulsá <b>Generar</b> para ver el resultado.</div></div>
      </div>`;
    document.body.appendChild(dlg);

    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'top-button'; btn.id = 'openMotionStudio'; btn.textContent = '📱 Motion Studio · Historias';
    const right = document.querySelector('.top-right');
    if (right) right.insertBefore(btn, right.firstChild.nextSibling || right.firstChild); else document.body.appendChild(btn);

    btn.onclick = () => { prefill(); if (!dlg.open) dlg.showModal(); };
    $('msClose').onclick = () => dlg.close();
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

  function syncFmt() { document.querySelectorAll('#msFmt button').forEach(b => b.classList.toggle('on', b.dataset.f === state.format)); }

  function prefill() {
    const h = $('handle')?.value || '';
    if (h && !$('msHandle').value) $('msHandle').value = h;
    const ctxTopic = window.ReelsFactory?.getProject?.()?.clientContext?.topic;
    const t = ctxTopic || window.__reelsClientTopic;
    if (t && [...$('msTopic').options].some(o => o.value === t)) $('msTopic').value = t;
  }

  const status = m => { const e = $('msStatus'); if (e) e.textContent = m || ''; };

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
      modelId: $('msModel').value,
      keyword: $('msKw').value.trim(),
      handle: $('msHandle').value.trim(),
      brandId: brandObj.id,
      brandLabel: brandObj.label,
      brandCategory: brandObj.category,
      brand: state.customAccent ? { accent: $('msAccent').value } : {},
      seed: state.seed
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
      await renderPlanOutput($('msOut'), plan, o);
      const idx = (window.PostDesigner?.BRAND_IDS || []).indexOf(o.brandId);
      const styleBadge = idx >= 0 ? ` · Estilo #${idx + 1}/50: ${o.brandLabel} (${o.brandCategory})` : '';
      status((isAnother ? 'Nueva versión lista' : 'Listo') + styleBadge);
    } catch (err) {
      status(err.message || 'No se pudo generar.');
    } finally { state.busy = false; }
  }

  const EDIT_SKIP = new Set(['type', 'kind', 'tone', 'emoji', 'accent', 'from', 'dur']);
  const labelForPath = path => {
    const bits = path.split('.');
    const last = bits[bits.length - 1];
    const names = { title: 'Título', text: 'Texto', tag: 'Etiqueta', note: 'Nota', body: 'Descripción',
      label: 'Etiqueta del dato', to: 'Número', suffix: 'Sufijo', line: 'Línea', keyword: 'Palabra clave',
      after: 'Texto posterior', vo: 'Voz en off', caption: 'Texto de escena', items: 'Lista (una línea por elemento)',
      options: 'Opciones (una línea por opción)', sub: 'Subtítulo', value: 'Valor' };
    return names[last] || last.replace(/([A-Z])/g, ' $1');
  };
  function collectEditableFields(value, path, fields) {
    if (typeof value === 'string' || typeof value === 'number') {
      const key = path.split('.').pop();
      if (!EDIT_SKIP.has(key)) fields.push({ path, value, multiline: String(value).length > 70 || ['text', 'body', 'note', 'caption', 'vo'].includes(key) });
      return;
    }
    if (Array.isArray(value)) {
      if (value.every(x => typeof x === 'string' || typeof x === 'number')) fields.push({ path, value: value.join('\n'), multiline: true, array: true });
      else value.forEach((x, i) => collectEditableFields(x, `${path}.${i}`, fields));
      return;
    }
    if (value && typeof value === 'object') Object.entries(value).forEach(([key, child]) => collectEditableFields(child, `${path}.${key}`, fields));
  }
  const escapeHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function setPath(root, path, value) {
    const bits = path.split('.'); let target = root;
    for (let i = 0; i < bits.length - 1; i++) target = target[bits[i]];
    const key = bits[bits.length - 1];
    target[key] = Array.isArray(target[key]) ? value.split('\n').map(s => s.trim()).filter(Boolean) : (typeof target[key] === 'number' ? Number(value) || 0 : value);
  }
  function renderContentEditor(out, plan, o) {
    const fields = [];
    collectEditableFields(plan.reel, 'reel', fields);
    collectEditableFields(plan.carousel, 'carousel', fields);
    collectEditableFields(plan.stories, 'stories', fields);
    const sec = document.createElement('details'); sec.className = 'ms-sec'; sec.open = true;
    sec.innerHTML = `<summary style="cursor:pointer;font-weight:800">✏️ Editar textos y números de las tarjetas</summary><p class="ms-note" style="margin:8px 0">Podés cambiar cualquier texto, lista, CTA o estadística. Los cambios se aplican a la vista previa y al render.</p><div class="ms-editor"></div><button type="button" class="primary-btn" data-apply-edits style="margin-top:10px">✅ Aplicar cambios</button>`;
    const grid = sec.querySelector('.ms-editor');
    fields.forEach(field => {
      const wrap = document.createElement('label'); wrap.className = 'ms-edit-field' + (field.multiline ? ' full' : '');
      const title = field.path.split('.').slice(0, -1).map((part, i) => /^(\d+)$/.test(part) ? `Tarjeta ${Number(part) + 1}` : part).join(' · ');
      wrap.innerHTML = `<span>${escapeHtml(title)} · ${escapeHtml(labelForPath(field.path))}</span>${field.multiline ? `<textarea data-ms-path="${escapeHtml(field.path)}" rows="2">${escapeHtml(field.value)}</textarea>` : `<input data-ms-path="${escapeHtml(field.path)}" type="${typeof field.value === 'number' ? 'number' : 'text'}" value="${escapeHtml(field.value)}">`}`;
      grid.appendChild(wrap);
    });
    sec.querySelector('[data-apply-edits]').onclick = async () => {
      sec.querySelectorAll('[data-ms-path]').forEach(input => setPath(plan, input.dataset.msPath, input.value));
      plan.voiceover = plan.reel.scenes.map(scene => scene.vo).filter(Boolean).join(' ');
      plan.caption = plan.caption.replace(/Comentá “[^”]+”/, `Comentá “${plan.keyword}”`);
      state.plan = { ...plan, opts: o };
      await renderPlanOutput(out, plan, o);
      status('Cambios aplicados a todas las tarjetas');
    };
    out.appendChild(sec);
  }
  async function renderPlanOutput(out, plan, o) {
    out.innerHTML = '';
    renderContentEditor(out, plan, o);
    const want = f => state.format === f || state.format === 'pack';
    if (want('reel')) await renderReelSection(out, plan, o);
    if (want('carousel')) renderStrip(out, 'carousel', '🖼 Carrusel de feed (1080×1350)', plan.carousel.slides, { format: 'feed' }, o);
    if (want('stories')) renderStrip(out, 'stories', '📱 Historias en cadena (1080×1920)', plan.stories.frames, { format: 'story' }, o);
    renderCaption(out, plan);
    renderSchedulePanel(out, plan);
  }

  async function renderReelSection(out, plan, o) {
    const sec = document.createElement('div'); sec.className = 'ms-sec';
    sec.innerHTML = `<h4>🎬 Reel animado · ${plan.reel.duration.toFixed(0)} s · HyperFrames</h4><div class="ms-reel"><div class="ms-phone" id="msPhone"></div><div class="ms-col" style="flex:1;min-width:230px"><div class="ms-note"><b>Escenas:</b> ${plan.reel.scenes.map(s => s.type).join(' → ')}<br>Palabra clave: <b>${plan.keyword}</b>. Hacé clic en la vista previa para pausar.</div><button id="msRender" type="button" class="primary-btn">🎬 Renderizar MP4 (HyperFrames)</button><div class="ms-status" id="msRenderStatus"></div><a id="msDl" class="secondary-btn accent" style="display:none;text-align:center;text-decoration:none"></a><hr style="border-color:var(--line);margin:10px 0 6px"><div class="ms-note"><b>🎙️ Voz en off (VoxStudio)</b></div><button id="msVoice" type="button" class="secondary-btn">🎙️ Generar voz en off</button><div class="ms-status" id="msVoiceStatus"></div><audio id="msVoiceAudio" controls style="display:none;width:100%"></audio><button id="msSubs" type="button" class="secondary-btn" style="display:none">📝 Extraer subtítulos</button><textarea id="msSrt" style="display:none;min-height:130px" aria-label="Subtítulos SRT"></textarea><button id="msSrtDl" type="button" class="secondary-btn accent" style="display:none">⬇ Descargar subtítulos (.srt)</button><button id="msVoiceDl" type="button" class="secondary-btn" style="display:none">⬇ Descargar voz</button><button id="msVoiceMux" type="button" class="secondary-btn accent" style="display:none">🔊 Pegar la voz al MP4 ya renderizado</button></div></div>`;
    out.appendChild(sec);
    try {
      const mod = await loadScenesModule();
      const html = mod.buildSceneReelHtml({ scenes: plan.reel.scenes, brandId: o.brandId, brand: o.brand, handle: o.handle, width: 1080, height: 1920, isPreview: true });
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
      const { res } = await api('/api/voiceover/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: plan.voiceover, voice: 'Kore' }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'VoxStudio no respondió.');
      state.voiceoverAudio = data.audioUrl || data.mp4Url;
      const audioEl = $('msVoiceAudio'); audioEl.src = state.voiceoverAudio; audioEl.style.display = 'block';
      $('msVoiceMux').style.display = state.lastMp4 ? 'inline-block' : 'none';
      $('msSubs').style.display = $('msVoiceDl').style.display = 'inline-block';
      $('msSrt').style.display = $('msSrtDl').style.display = 'none';
      s.textContent = `Listo (${data.durationSeconds || '?'} s). Si ya renderizaste el MP4, pegala con el botón de abajo.`;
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
        body: JSON.stringify({ engine: 'scenes', scenes: plan.reel.scenes, brandId: o.brandId, brand: o.brand, handle: o.handle, quality: '1080x1920@30', filename: `motion-${slug(plan.title.lines.join(' '))}` })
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

  function renderStrip(out, key, title, items, fmt, o) {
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
      for (let i = 0; i < canvases.length; i++) {
        const blob = await canvasBlob(canvases[i]);
        const up = await uploadMediaToClient(clientId, { filename: `historia-${String(i + 1).padStart(2, '0')}.png`, blob, type: 'image', targetFormat: 'story', notes: frames[i]?.title || '' });
        const whenIso = new Date(new Date(scheduledAt).getTime() + i * gapSec * 1000).toISOString();
        const post = await createClientPost(clientId, {
          type: 'story', caption: '', mediaUrl: up.upload.url, scheduledAt: whenIso, autoPublish: true, status: 'scheduled',
          storyText: frames[i]?.title ? String(frames[i].title).slice(0, 140) : ''
        });
        await approveClientPost(clientId, post.id);
      }
      s.textContent = `${canvases.length} historia(s) programadas en cadena, separadas por ${gapSec}s, desde ${new Date(scheduledAt).toLocaleString()}.`;
      toast('Historias programadas en cadena');
    } catch (err) { s.textContent = err.message; }
  }

  function planForFactoryRow(row = {}) {
    const topicId = String(row.topicId || 'marketing');
    const keyword = (String(row.cta || '').match(/["“']([A-ZÁÉÍÓÚÑ0-9]{3,16})["”']/i) || [])[1] || 'GUIA';
    return window.MotionPlanner.plan({
      topicId,
      problem: [row.problem, row.development].filter(Boolean).join('\n') || row.reveal || row.hook || '',
      solution: [row.value, row.solution].filter(Boolean).join('\n') || row.reveal || '',
      keyword,
      handle: $('handle')?.value || '',
      brandId: row.brandId || 'auto',
      seed: Number(String(row.id || '').replace(/\D/g, '').slice(-6)) || Date.now() % 10000
    });
  }

  window.MotionStudio = Object.freeze({ open() { $('openMotionStudio')?.click(); }, get plan() { return state.plan; }, planForFactoryRow });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
