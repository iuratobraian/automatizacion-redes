// Reels publicitarios por cliente: activación, material publicitario y lo que ya hizo la Fábrica.
// Los datos salen del puente local (/api/agency/admin/clients/:id/ad-reels). Lo monta renderClientWorkspace() de admin.html.
(function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const ic = (n, cls = '') => `<span class="material-symbols-outlined ksx-ic ${cls}" aria-hidden="true">${n}</span>`;
  const W = { data: null, forId: null, at: 0, loading: false, again: false, busy: false, format: 'reel', notes: '' };
  const toast = (t) => { try { showToast(t); } catch {} };
  const fail = (err) => toast('❌ ' + (err?.message || err));
  const basePath = (suffix = '') => `/api/agency/admin/clients/${encodeURIComponent(W.forId)}/ad-reels${suffix}`;
  const call = (suffix, opts) => apiAdmin(basePath(suffix), opts || {}, true);
  // apiAdmin puede devolver el error del puente como datos ({ success: false, error }) en vez de tirarlo.
  const okData = (r) => {
    if (r && (r.success === false || (typeof r.error === 'string' && r.error && !r.config && r.reels == null))) throw new Error(r.error || 'Error del puente');
    return r || {};
  };
  const FORMAT_LABEL = { feed: 'Feed', reel: 'Reel', story: 'Historia' };
  const STATUS_LABEL = { pending_approval: 'Para aprobar', scheduled: 'Programado', published: 'Publicado' };
  const isVideoUrl = (u) => /\.(mp4|webm|mov|m4v)(\?.*)?$/.test(String(u || '').trim());

  const css = `
  .kar-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .kar-head h2{margin:0;display:flex;align-items:center;gap:6px}
  .kar-pill{display:inline-flex;align-items:center;min-height:24px;padding:2px 10px;border-radius:999px;border:1px solid rgba(var(--md-on-surface-rgb),.2);background:var(--md-surface-ctr);color:var(--md-on-surface-variant);font:600 12px/16px var(--font-sans)}
  .kar-pill.on{background:var(--md-tertiary);color:var(--md-on-tertiary);border-color:transparent}
  .kar-note{margin:10px 0 0;font:400 12px/17px var(--font-sans);color:var(--md-on-surface-variant)}
  .kar-field{display:flex;flex-direction:column;gap:6px;margin-top:12px;font:600 13px/18px var(--font-sans);color:var(--md-on-surface)}
  .kar-field textarea,.kar-field input[type="text"],.kar-field select{min-height:36px;border-radius:10px;border:1px solid rgba(var(--md-on-surface-rgb),.2);background:var(--md-surface-lowest);color:var(--md-on-surface);padding:6px 10px;font:400 13px/18px var(--font-sans);width:100%}
  .kar-field textarea{min-height:64px;resize:vertical}
  .kar-check{display:flex;gap:8px;align-items:flex-start;margin-top:12px;font:400 13px/18px var(--font-sans);color:var(--md-on-surface);cursor:pointer}
  .kar-check input{margin-top:2px;width:18px;height:18px;flex:none}
  .kar-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:36px;padding:6px 14px;border-radius:999px;border:1px solid rgba(var(--md-on-surface-rgb),.2);background:var(--md-surface-ctr);color:var(--md-on-surface);font:600 12px/16px var(--font-sans);cursor:pointer;text-decoration:none}
  .kar-btn.pri{background:var(--md-primary-ctr);color:var(--md-on-primary-ctr);border-color:transparent}
  .kar-btn:disabled{opacity:.5;cursor:default}
  .kar-row{display:flex;gap:8px;align-items:end;flex-wrap:wrap;margin-top:12px}
  .kar-row .kar-field{margin-top:0;flex:1 1 160px}
  .kar-sec{margin-top:20px}
  .kar-sec h3{margin:0;display:flex;align-items:center;gap:6px}
  .kar-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:10px}
  .kar-item{position:relative;margin:0;min-width:0}
  .kar-item>img,.kar-item>video{width:100%;aspect-ratio:9/16;object-fit:cover;border-radius:10px;display:block;background:#000}
  .kar-chip{position:absolute;left:6px;bottom:6px;max-width:calc(100% - 12px);padding:2px 8px;border-radius:999px;background:rgba(0,0,0,.65);color:#fff;font:600 11px/16px var(--font-sans);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kar-chip.used{left:auto;right:6px;bottom:auto;top:6px}
  .kar-cap{margin-top:4px;font:400 12px/16px var(--font-sans);color:var(--md-on-surface-variant);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  @media(max-width:640px){.kar-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.kar-btn{min-height:44px}}`;
  function ensureCss() {
    if (document.getElementById('ksAdReelsCss')) return;
    const s = document.createElement('style'); s.id = 'ksAdReelsCss'; s.textContent = css; document.head.appendChild(s);
  }

  const materialHtml = (m) => `<figure class="kar-item">${m.type === 'video'
    ? `<video muted playsinline preload="metadata" src="${esc(m.url)}"></video>`
    : `<img src="${esc(m.url)}" alt="${esc(m.filename || '')}" loading="lazy">`}
    <span class="kar-chip">${esc(FORMAT_LABEL[m.targetFormat] || m.targetFormat || '')}</span>
    ${m.adQueuedAt ? '<span class="kar-chip used">Usado</span>' : ''}
    <figcaption class="kar-cap" title="${esc(m.filename || '')}">${esc(m.filename || m.notes || '')}</figcaption></figure>`;

  const producedHtml = (p) => {
    const status = STATUS_LABEL[p.status] || p.status || '';
    const cap = [p.title, status].filter(Boolean).join(' · ');
    return `<figure class="kar-item">${(p.type === 'video' || isVideoUrl(p.mediaUrl))
      ? `<video controls playsinline preload="metadata" src="${esc(p.mediaUrl)}"></video>`
      : `<img src="${esc(p.thumbnailUrl || p.mediaUrl)}" alt="${esc(p.title || '')}" loading="lazy">`}
      <figcaption class="kar-cap" title="${esc(cap)}">${esc(cap)}</figcaption></figure>`;
  };

  function render() {
    const el = document.getElementById('ksAdReels');
    if (!el) return;
    // No pisar lo que se está escribiendo: el brief, el llamado o las notas.
    const ae = document.activeElement;
    if (ae && el.contains(ae) && ae.matches?.('textarea,[data-kar-cta],[data-kar-notes]')) return;
    const d = W.data, cfg = d?.config || { enabled: false, brief: '', cta: '', auto: true };
    const head = `<div class="kar-head"><h2>${ic('campaign')}Reels publicitarios</h2><span class="kar-pill${cfg.enabled ? ' on' : ''}">${cfg.enabled ? 'Activado' : 'Apagado'}</span></div>
      <label class="kar-check"><input type="checkbox" data-kar-enabled${cfg.enabled ? ' checked' : ''}><span>Activar reels publicitarios para este cliente</span></label>`;
    if (!d) { el.innerHTML = head + '<p class="kar-note" role="status">Cargando…</p>'; bind(el); return; }
    if (!cfg.enabled) {
      el.innerHTML = head + '<p class="kar-note">Al activarlo, el cliente también ve un sector para subir material publicitario (feed, reels e historias) desde su portal.</p>';
      bind(el); return;
    }
    el.innerHTML = head + `
      <label class="kar-field"><span>¿Qué quiere promocionar?</span><textarea data-kar-brief maxlength="600" rows="3" placeholder="Producto, oferta, a quién le habla. Ej.: Torta de cumpleaños a pedido, encargos con 48 h">${esc(cfg.brief)}</textarea></label>
      <label class="kar-field"><span>Llamado a la acción</span><input type="text" data-kar-cta maxlength="90" value="${esc(cfg.cta)}" placeholder="Escribinos por WhatsApp" autocomplete="off"></label>
      <label class="kar-check"><input type="checkbox" data-kar-auto${cfg.auto !== false ? ' checked' : ''}><span>Crear solos cuando llega material nuevo</span></label>
      <div class="kar-row"><button type="button" class="kar-btn" data-kar-save>${ic('save')}Guardar</button></div>
      <div class="kar-sec"><h3>${ic('photo_library')}Material publicitario</h3>
        <div class="kar-row">
          <label class="kar-field"><span>Formato</span><select data-kar-format>
            ${Object.entries(FORMAT_LABEL).map(([v, l]) => `<option value="${v}"${W.format === v ? ' selected' : ''}>${l}</option>`).join('')}
          </select></label>
          <label class="kar-field"><span>Notas (opcional)</span><input type="text" data-kar-notes value="${esc(W.notes)}" placeholder="Ej.: fondo rosa, oferta del finde" autocomplete="off"></label>
          <label class="kar-btn">${ic('upload')}Subir fotos o videos<input type="file" accept="image/*,video/*" multiple hidden data-kar-files></label>
        </div>
        <p class="kar-note" role="status" data-kar-progress hidden></p>
        ${d.material.length ? `<div class="kar-grid">${d.material.map(materialHtml).join('')}</div>` : '<p class="kar-note">Todavía no hay material publicitario. Subí fotos o videos.</p>'}
      </div>
      <div class="kar-row"><button type="button" class="kar-btn pri" data-kar-produce>${ic('movie')}Crear reels publicitarios</button></div>
      ${d.inQueue > 0 ? `<p class="kar-note" role="status">${d.inQueue} en la cola de la Fábrica</p>` : ''}
      <div class="kar-sec"><h3>${ic('movie')}Hechos por la Fábrica</h3>
        ${d.produced.length ? `<div class="kar-grid">${d.produced.map(producedHtml).join('')}</div>` : '<p class="kar-note">Todavía no se hicieron reels publicitarios.</p>'}
        <p class="kar-note">Quedan en Pendientes para aprobar: no se publican solos.</p>
      </div>`;
    bind(el);
  }

  function setProgress(txt) {
    const p = document.querySelector('#ksAdReels [data-kar-progress]');
    if (!p) return;
    p.hidden = false; p.textContent = txt;
  }

  /** Sube un archivo tal como está (sin comprimir): el puente lo guarda como material publicitario. */
  function uploadOne(file, { format, notes, onProgress }) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${bridge()}/api/agency/admin/clients/${encodeURIComponent(W.forId)}/upload-raw`);
      xhr.setRequestHeader('Authorization', `Bearer ${getAdminToken(true)}`);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
      xhr.setRequestHeader('X-Target-Format', format);
      xhr.setRequestHeader('X-Media-Type', file.type?.startsWith('video/') ? 'video' : 'image');
      xhr.setRequestHeader('X-Auto-Create-Reel', '0');
      xhr.setRequestHeader('X-Purpose', 'ads');
      if (notes) xhr.setRequestHeader('X-Notes', encodeURIComponent(notes));
      if (xhr.upload) xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) onProgress?.(Math.round(ev.loaded / ev.total * 100)); };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || '{}'); } catch {}
        if (xhr.status >= 200 && xhr.status < 300 && data?.success !== false) resolve(data);
        else reject(new Error(data?.error || `Error HTTP ${xhr.status} subiendo el archivo`));
      };
      xhr.onerror = () => reject(new Error('Error de red al subir el archivo al servidor local'));
      xhr.send(file);
    });
  }

  async function uploadFiles(files) {
    const el = document.getElementById('ksAdReels');
    const format = el?.querySelector('[data-kar-format]')?.value || W.format || 'reel';
    const notes = el?.querySelector('[data-kar-notes]')?.value?.trim() || '';
    W.format = format;
    let firstErr = null, done = 0;
    for (const [i, file] of files.entries()) {
      setProgress(`Subiendo ${i + 1} de ${files.length}: ${file.name}…`);
      try {
        await uploadOne(file, { format, notes, onProgress: (p) => setProgress(`Subiendo ${i + 1} de ${files.length}: ${file.name} — ${p}%`) });
        done++;
      } catch (err) { firstErr ||= err; }
    }
    W.notes = '';
    await load({ silent: Boolean(firstErr) });
    if (firstErr) fail(firstErr);
    else if (done) toast('💾 Material publicitario subido');
  }

  function bind(el) {
    el.querySelector('[data-kar-enabled]')?.addEventListener('change', async (e) => {
      const enabled = e.target.checked;
      try {
        const r = okData(await call('', { method: 'PUT', body: JSON.stringify({ enabled }) }));
        if (W.data) W.data.config = r.config || { ...W.data.config, enabled };
        W.at = Date.now();
        toast(enabled ? '💾 Reels publicitarios activados' : '💾 Reels publicitarios apagados');
      } catch (err) { fail(err); }
      render();
    });
    el.querySelector('[data-kar-save]')?.addEventListener('click', async () => {
      const brief = el.querySelector('[data-kar-brief]')?.value || '';
      const cta = el.querySelector('[data-kar-cta]')?.value || '';
      const auto = Boolean(el.querySelector('[data-kar-auto]')?.checked);
      try {
        const r = okData(await call('', { method: 'PUT', body: JSON.stringify({ brief, cta, auto }) }));
        if (W.data && r.config) W.data.config = r.config;
        W.at = Date.now();
        toast('💾 Guardado');
      } catch (err) { fail(err); }
      render();
    });
    el.querySelector('[data-kar-format]')?.addEventListener('change', (e) => { W.format = e.target.value; });
    el.querySelector('[data-kar-notes]')?.addEventListener('input', (e) => { W.notes = e.target.value; });
    el.querySelector('[data-kar-files]')?.addEventListener('change', async (e) => {
      const files = [...(e.target.files || [])];
      e.target.value = '';
      if (!files.length || W.busy) return;
      W.busy = true;
      try { await uploadFiles(files); } finally { W.busy = false; }
    });
    el.querySelector('[data-kar-produce]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        const r = okData(await call('/produce', { method: 'POST', body: JSON.stringify({}) }));
        toast(`🎬 ${r.reels} reel(s) publicitario(s) en la cola de la Fábrica`);
        await load({ silent: true });
      } catch (err) {
        fail(err);
        if (b.isConnected) b.disabled = false;
      }
    });
  }

  async function load(opts = {}) {
    if (!W.forId || W.loading) { if (W.loading) W.again = true; return; }
    W.loading = true;
    const id = W.forId;
    try {
      const data = okData(await call(''));
      if (W.forId !== id) return; // cambió el cliente mientras se esperaba
      W.data = {
        config: data.config || { enabled: false, brief: '', cta: '', auto: true },
        material: data.material || [],
        produced: data.produced || [],
        inQueue: Number(data.inQueue || 0)
      };
      W.at = Date.now();
      render();
    } catch (err) { if (!opts.silent) fail(err); } finally {
      W.loading = false;
      if (W.again) { W.again = false; load(opts); }
    }
  }

  function mount(c) {
    if (!c?.id) return;
    ensureCss();
    let el = document.getElementById('ksAdReels');
    if (!el) {
      const ws = document.getElementById('workspaceView');
      if (!ws) return;
      ws.insertAdjacentHTML('beforeend', '<section id="ksAdReels" class="card" style="margin-top:4px"></section>');
      el = document.getElementById('ksAdReels');
    }
    const changed = W.forId !== c.id;
    if (changed) { W.forId = c.id; W.data = null; W.at = 0; W.format = 'reel'; W.notes = ''; render(); }
    if (changed || !W.data || Date.now() - W.at >= 30000) load();
    else if (!el.children.length) render();
  }
  window.KSAdReels = { mount };
})();
