// 🎨 Estudio de Imágenes Gratis (Cloudflare Workers AI · FLUX / Phoenix)
// Permite ver el cupo diario gratuito restante, generar imágenes editoriales por rubro y formato,
// activar el reparto en cadena entre clientes y explorar la galería generada.
// Rutas: /api/agency/admin/image-studio/[status|gallery|generate|plan-daily|fill-daily].
(function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const g = (fn) => { try { return fn(); } catch { return undefined; } };
  const toast = (m) => { const t = g(() => showToast); if (typeof t === 'function') t(m); else console.log(m); };
  const api = (p, opts = {}) => apiAdmin(p, opts, true);
  const post = (p, body) => api(p, { method: 'POST', body: JSON.stringify(body || {}) });
  const clients = () => g(() => overviewData.clients) || [];
  const activeId = () => g(() => currentClient()?.id) || '';
  const bridgeRoot = () => {
    const inp = document.getElementById('bridgeUrlInput');
    const fallback = /^(localhost|127\.0\.0\.1)$/i.test(location.hostname) ? location.origin : 'http://localhost:5680';
    return String(inp?.value || fallback).replace(/\/+$/, '');
  };
  const resolveImgUrl = (url) => {
    const u = String(url || '');
    if (/^https?:\/\//i.test(u)) return u;
    if (u.startsWith('/')) return `${bridgeRoot()}${u}`;
    return u;
  };

  const S = { dlg: null, status: null, items: [], plan: null, busy: false, cid: '' };

  const css = `
  #ksImageStudio{max-width:1120px;width:96vw;max-height:94vh;padding:18px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(56,189,248,.35);border-radius:16px}
  #ksImageStudio::backdrop{background:rgba(0,0,0,.65);backdrop-filter:blur(4px)}
  .ks-ims .ims-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}
  .ks-ims .ims-head h3{margin:0;font-size:18px}
  .ks-ims .ims-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}
  .ks-ims select,.ks-ims input[type=text],.ks-ims textarea{background:rgba(var(--ks-ink-rgb),.05);color:var(--ks-text);border:1px solid rgba(var(--ks-ink-rgb),.16);border-radius:9px;padding:8px 10px;font:inherit;font-size:13px}
  .ks-ims textarea{width:100%;min-height:66px;resize:vertical}
  .ks-ims .ims-btn{height:34px;padding:0 13px;border-radius:9px;border:1px solid rgba(var(--ks-ink-rgb),.16);background:var(--ks-card);color:var(--ks-text);font-weight:600;font-size:12.5px;cursor:pointer;white-space:nowrap}
  .ks-ims .ims-primary{border:0;background:linear-gradient(90deg,#0284c7,#38bdf8);color:#fff}
  .ks-ims .ims-gold{border:0;background:linear-gradient(90deg,#d97706,#f59e0b);color:#111}
  .ks-ims .ims-btn:disabled{opacity:.5;cursor:wait}
  .ks-ims .ims-box{border:1px solid rgba(var(--ks-ink-rgb),.12);border-radius:12px;padding:12px;margin-top:10px;background:rgba(var(--ks-ink-rgb),.03)}
  .ks-ims .ims-note{font-size:12px;opacity:.75;line-height:1.45}
  .ks-ims .ims-badges{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
  .ks-ims .ims-badge{font-size:11px;padding:3px 8px;border-radius:999px;background:rgba(56,189,248,.14);border:1px solid rgba(56,189,248,.3)}
  .ks-ims .ims-badge.ok{background:rgba(16,185,129,.14);border-color:rgba(16,185,129,.35)}
  .ks-ims .ims-badge.warn{background:rgba(245,158,11,.14);border-color:rgba(245,158,11,.35)}
  .ks-ims .ims-bar{height:9px;border-radius:999px;background:rgba(var(--ks-ink-rgb),.12);overflow:hidden;margin-top:6px}
  .ks-ims .ims-bar > div{height:100%;border-radius:999px;background:linear-gradient(90deg,#0284c7,#38bdf8);transition:width .3s}
  .ks-ims .ims-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;margin-top:10px}
  .ks-ims .ims-card{border:1px solid rgba(var(--ks-ink-rgb),.12);border-radius:12px;overflow:hidden;background:rgba(var(--ks-ink-rgb),.03);display:flex;flex-direction:column}
  .ks-ims .ims-card img{width:100%;aspect-ratio:4/5;object-fit:cover;display:block;background:#111}
  .ks-ims .ims-card-body{padding:8px;font-size:11.5px;display:flex;flex-direction:column;gap:4px}
  .ks-ims .ims-card-body a{color:#38bdf8;text-decoration:none;font-weight:600}
  .ks-ims .ims-plan-list{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .ks-ims .ims-plan-pill{font-size:11.5px;padding:4px 9px;border-radius:9px;border:1px solid rgba(var(--ks-ink-rgb),.14);background:rgba(var(--ks-ink-rgb),.04)}
  `;

  function ensureDialog() {
    if (S.dlg) return S.dlg;
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
    const dlg = document.createElement('dialog');
    dlg.id = 'ksImageStudio';
    dlg.className = 'ks-ims';
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.appendChild(dlg);
    S.dlg = dlg;
    return dlg;
  }

  function render() {
    const dlg = ensureDialog();
    const st = S.status || {};
    const used = Number(st.neuronsUsed) || 0;
    const cap = Math.max(1, Number(st.safeDailyCap) || 9200);
    const leftPct = Math.max(0, Math.min(100, Math.round(((cap - used) / cap) * 100)));
    const leftImgs = Number(st.estimatedFastImagesLeft ?? 0);
    const list = clients();
    const models = Array.isArray(st.models) && st.models.length
      ? st.models
      : [
          { key: 'flux-1-schnell', label: 'FLUX.1 Schnell (rápido y económico)' },
          { key: 'flux-2-klein-4b', label: 'FLUX.2 Klein 4B (editorial nueva generación)' },
          { key: 'phoenix-1.0', label: 'Leonardo Phoenix 1.0 (fotorrealista)' }
        ];
    const formats = Array.isArray(st.formats) && st.formats.length
      ? st.formats
      : [
          { key: 'carousel', label: 'Carrusel / Feed (4:5)' },
          { key: 'story', label: 'Historia vertical (9:16)' },
          { key: 'square', label: 'Cuadrado (1:1)' },
          { key: 'landscape', label: 'Horizontal (16:9)' }
        ];

    const selectedClient = list.find(c => String(c.id) === String(S.cid));
    const defaultNiche = selectedClient?.niche || 'general';
    const planItems = Array.isArray(S.plan?.allocations) ? S.plan.allocations : [];

    dlg.innerHTML = `
      <div class="ims-head">
        <div>
          <h3>🎨 Estudio de Imágenes Gratis</h3>
          <div class="ims-note">Generación editorial diaria sin costo para historias, carruseles, escenas de reels y bancos de marca.</div>
        </div>
        <button type="button" class="ims-btn" id="imsCloseBtn">Cerrar</button>
      </div>

      <div class="ims-box">
        <div class="ims-row" style="justify-content:space-between;margin:0">
          <b>Cupo gratis disponible hoy: ~${esc(leftImgs)} imágenes</b>
          <span class="ims-note">${esc(st.imagesGeneratedToday || 0)} generadas hoy · ${leftPct}% libre</span>
        </div>
        <div class="ims-bar"><div style="width:${leftPct}%"></div></div>
        <div class="ims-badges">
          <span class="ims-badge ${st.configured ? 'ok' : 'warn'}">${st.configured ? `✅ ${st.accountCount || 1} cuenta(s) activa(s)` : '⚠️ Falta configurar cuenta'}</span>
          <span class="ims-badge ${st.r2Ready ? 'ok' : 'warn'}">${st.r2Ready ? '☁️ Nube R2 activa' : (st.r2Configured ? '☁️ R2 lista (falta activarla en el panel)' : '💾 Guardado local')}</span>
          <span class="ims-badge">🔄 Se renueva a medianoche UTC</span>
        </div>
      </div>

      <div class="ims-box">
        <div class="ims-row">
          <select id="imsClient">
            <option value="">Toda la agencia (sin cliente)</option>
            ${list.map(c => `<option value="${esc(c.id)}" ${String(c.id) === String(S.cid) ? 'selected' : ''}>${esc(c.businessName || c.name || c.igHandle || c.id)} (${esc(c.niche || 'general')})</option>`).join('')}
          </select>
          <input type="text" id="imsNiche" value="${esc(defaultNiche)}" placeholder="Rubro (ej: trading, estetica)" style="width:170px">
          <select id="imsFormat">
            ${formats.map(f => `<option value="${esc(f.key)}">${esc(f.label)}</option>`).join('')}
          </select>
          <select id="imsModel">
            <option value="auto">Automático (más rendidor primero)</option>
            ${models.map(m => `<option value="${esc(m.key)}">${esc(m.label)}</option>`).join('')}
          </select>
        </div>
        <textarea id="imsPrompt" placeholder="Describí la escena o fondo editorial (ej: frasco de serum facial sobre piedra travertino con luz suave de mañana)..."></textarea>
        <div class="ims-row" style="justify-content:space-between">
          <div class="ims-row" style="margin:0">
            <button type="button" class="ims-btn ims-primary" id="imsGenBtn" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Generando…' : '✨ Generar imagen'}</button>
            <button type="button" class="ims-btn ims-gold" id="imsFillBtn" ${S.busy ? 'disabled' : ''}>🚀 Repartir cupo diario en cadena</button>
          </div>
          <button type="button" class="ims-btn" id="imsRefreshBtn">↻ Actualizar</button>
        </div>
        ${planItems.length ? `
          <div class="ims-note" style="margin-top:6px"><b>Próximo reparto automático:</b> prioriza clientes con menos días cubiertos.</div>
          <div class="ims-plan-list">
            ${planItems.map(p => `<span class="ims-plan-pill">${esc(p.name)}: +${esc(p.imagesToGenerate)} img (${esc(p.coveredDays)}d cubiertos)</span>`).join('')}
          </div>
        ` : ''}
      </div>

      <div class="ims-box">
        <div class="ims-row" style="justify-content:space-between;margin:0">
          <b>Galería reciente (${S.items.length})</b>
          <span class="ims-note">Guardadas sin texto para sumar titulares limpios encima.</span>
        </div>
        ${S.items.length ? `
          <div class="ims-grid">
            ${S.items.map(it => `
              <div class="ims-card">
                <img src="${esc(resolveImgUrl(it.url || it.localUrl))}" alt="${esc(it.prompt || '')}" loading="lazy">
                <div class="ims-card-body">
                  <b>${esc(it.format || 'carousel')} · ${esc(it.niche || 'general')}</b>
                  <span class="ims-note">${esc((it.prompt || '').slice(0, 72))}</span>
                  <div class="ims-row" style="justify-content:space-between;margin:2px 0 0">
                    <span class="ims-note">${esc(it.model || '')}${it.r2Stored ? ' · ☁️' : ''}</span>
                    <a href="${esc(resolveImgUrl(it.url || it.localUrl))}" target="_blank" rel="noopener">Ver ↗</a>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        ` : `<div class="ims-note" style="margin-top:8px">Todavía no hay imágenes en esta vista. Generá la primera arriba.</div>`}
      </div>
    `;

    dlg.querySelector('#imsCloseBtn')?.addEventListener('click', () => dlg.close());
    dlg.querySelector('#imsRefreshBtn')?.addEventListener('click', () => loadData());
    dlg.querySelector('#imsClient')?.addEventListener('change', (e) => {
      S.cid = e.target.value;
      const cl = clients().find(c => String(c.id) === String(S.cid));
      if (cl?.niche) {
        const ni = dlg.querySelector('#imsNiche');
        if (ni) ni.value = cl.niche;
      }
      loadData();
    });
    dlg.querySelector('#imsGenBtn')?.addEventListener('click', async () => {
      const prompt = String(dlg.querySelector('#imsPrompt')?.value || '').trim();
      if (prompt.length < 4) return toast('Describí la imagen que querés generar.');
      S.busy = true;
      render();
      try {
        const res = await post('/api/agency/admin/image-studio/generate', {
          prompt,
          niche: String(dlg.querySelector('#imsNiche')?.value || 'general').trim(),
          format: String(dlg.querySelector('#imsFormat')?.value || 'carousel'),
          model: String(dlg.querySelector('#imsModel')?.value || 'auto'),
          clientId: S.cid,
          purpose: 'manual-panel'
        });
        if (!res?.success) throw new Error(res?.error || 'No se pudo generar la imagen.');
        toast(`✅ Imagen creada (${res.item?.model || 'Cloudflare'}).`);
        await loadData();
      } catch (err) {
        toast(`⚠️ ${err.message || err}`);
      } finally {
        S.busy = false;
        render();
      }
    });
    dlg.querySelector('#imsFillBtn')?.addEventListener('click', async () => {
      S.busy = true;
      render();
      try {
        const res = await post('/api/agency/admin/image-studio/fill-daily', { maxPerClient: 4, reserveImages: 25 });
        if (!res?.success) throw new Error(res?.error || 'No se pudo repartir el cupo.');
        const total = (res.results || []).reduce((s, r) => s + (Number(r.created) || 0), 0);
        toast(`🚀 Reparto completado: +${total} imagen(es) adelantadas entre clientes.`);
        await loadData();
      } catch (err) {
        toast(`⚠️ ${err.message || err}`);
      } finally {
        S.busy = false;
        render();
      }
    });
  }

  async function loadData() {
    try {
      const q = S.cid ? `?limit=24&clientId=${encodeURIComponent(S.cid)}` : '?limit=24';
      const [status, gallery, plan] = await Promise.all([
        api('/api/agency/admin/image-studio/status').catch(() => null),
        api(`/api/agency/admin/image-studio/gallery${q}`).catch(() => null),
        api('/api/agency/admin/image-studio/plan-daily').catch(() => null)
      ]);
      if (status?.success) S.status = status;
      if (gallery?.success && Array.isArray(gallery.items)) S.items = gallery.items;
      if (plan?.success) S.plan = plan;
    } catch (err) {
      toast(`⚠️ No se pudo conectar con el Estudio: ${err.message || err}`);
    }
    render();
  }

  async function open(clientId = '') {
    S.cid = clientId || activeId() || '';
    const dlg = ensureDialog();
    render();
    if (!dlg.open) dlg.showModal();
    await loadData();
  }

  window.KSImageStudio = { open, refresh: loadData };
})();
