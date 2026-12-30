// Panel de Control del Sistema (Admin → Agencia) + Centro de Notificaciones Premium con Resumen IA Diario.
(function () {
  'use strict';
  const G = {
    fetchAdminEndpoint: () => typeof fetchAdminEndpoint === 'function' ? fetchAdminEndpoint : undefined,
    getAdminToken: () => typeof getAdminToken === 'function' ? getAdminToken : undefined,
    bridgeOnline: () => typeof bridgeOnline !== 'undefined' ? bridgeOnline : false,
    bridge: () => typeof bridge === 'function' ? bridge : undefined,
    showToast: () => typeof showToast === 'function' ? showToast : undefined,
    overviewData: () => typeof overviewData !== 'undefined' ? overviewData : undefined,
    enterClientSpace: () => typeof enterClientSpace === 'function' ? enterClientSpace : undefined
  };
  const g = (k) => { try { return G[k]?.(); } catch { return undefined; } };
  const toast = (m) => g('showToast')?.(m);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const bridgeBase = () => (g('bridgeOnline') && g('bridge') && location.origin !== g('bridge')()) ? g('bridge')() : '';
  const todayKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  async function callLocalFirst(path, opts = {}) {
    const fetchFn = g('fetchAdminEndpoint');
    if (typeof fetchFn !== 'function') throw new Error('Sin acceso a la API del panel.');
    const b = bridgeBase();
    if (b) {
      try {
        const r = await fetchFn(b, path, opts, g('getAdminToken')(true));
        if (r?.data?.success) return r.data;
      } catch {}
    }
    const r = await fetchFn('', path, opts, g('getAdminToken')(false));
    if (!r?.data?.success) throw new Error(r?.data?.error || `Error ${r?.resp?.status || ''}`);
    return r.data;
  }

  // Estilos limpios del centro de control y centro de notificaciones premium
  function injectStyles() {
    if (document.getElementById('ksControlCenterStyles')) return;
    const style = document.createElement('style');
    style.id = 'ksControlCenterStyles';
    style.textContent = `
      .kscc-card{padding:20px;border-radius:18px;background:rgba(var(--ks-ground-rgb),.58);border:1px solid rgba(var(--ks-ink-rgb),.1);display:flex;flex-direction:column;gap:14px;min-width:0}
      .kscc-head{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
      .kscc-title{margin:0;font-family:'Playfair Display',serif;font-size:20px;color:var(--ks-gold-text);margin-right:auto}
      .kscc-sub{font-size:12.5px;color:var(--ks-text-muted);margin:2px 0 0}
      .kscc-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
      .kscc-kpi{padding:12px 14px;border-radius:12px;background:var(--ks-navy);border:1px solid rgba(var(--ks-ink-rgb),.08)}
      .kscc-kpi small{display:block;font-size:11.5px;color:var(--ks-text-muted);margin-bottom:3px}
      .kscc-kpi strong{font-size:20px;font-variant-numeric:tabular-nums;color:var(--ks-text)}
      .kscc-group{display:flex;flex-direction:column;gap:8px}
      .kscc-ghead{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-top:4px}
      .kscc-ghead strong{font-size:13.5px;color:var(--ks-text)}
      .kscc-ghead span{font-size:12px;color:var(--ks-text-muted)}
      .kscc-row{display:grid;grid-template-columns:1fr auto;gap:10px 14px;align-items:center;padding:12px 14px;border-radius:13px;background:var(--ks-navy);border:1px solid rgba(var(--ks-ink-rgb),.08);border-left:3px solid rgba(var(--ks-ink-rgb),.18)}
      .kscc-row.is-on{border-left-color:#34d399}
      .kscc-row.is-off{border-left-color:#fb7185;background:rgba(251,113,133,.04)}
      .kscc-row-info{display:flex;flex-direction:column;gap:4px;min-width:0}
      .kscc-row-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .kscc-row-top strong{font-size:13.5px;color:var(--ks-text)}
      .kscc-pill{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;letter-spacing:.02em}
      .kscc-pill.on{background:rgba(52,211,153,.14);color:#6ee7b7}
      .kscc-pill.off{background:rgba(251,113,133,.14);color:#fda4af}
      .kscc-pill.api{background:rgba(96,165,250,.14);color:#93c5fd}
      .kscc-pill.chrome{background:rgba(245,185,66,.14);color:#fcd34d}
      .kscc-desc{font-size:12px;color:var(--ks-text-muted);line-height:1.4}
      .kscc-reason{width:100%;box-sizing:border-box;font-size:12px;padding:6px 10px;border-radius:8px;border:1px solid rgba(var(--ks-ink-rgb),.12);background:rgba(var(--ks-ground-rgb),.55);color:var(--ks-text-soft)}
      .kscc-reason:focus{outline:2px solid rgba(245,185,66,.55);outline-offset:1px}
      .kscc-switch{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;font-weight:700;color:var(--ks-text-soft);white-space:nowrap}
      .kscc-switch input[type="checkbox"]{width:20px;height:20px;accent-color:#f5b942;cursor:pointer;margin:0}
      .kscc-switch input[type="checkbox"]:focus-visible{outline:3px solid #f5b942;outline-offset:3px}
      .kscc-btn{height:35px;padding:0 12px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),.14);background:var(--ks-card);color:var(--ks-text);font-weight:600;font-size:12.5px;cursor:pointer}
      .kscc-btn.gold{border:0;background:#f5b942;color:#040712;font-weight:700}
      .kscc-btn:disabled{opacity:.55;cursor:not-allowed}

      /* Centro de Notificaciones Premium */
      #notifsDialog{max-width:760px!important;width:95vw!important;padding:22px!important;border-radius:20px!important;border:1px solid rgba(245,185,66,.26)!important;overscroll-behavior:contain}
      #notifsDialog::backdrop{overflow:hidden;overscroll-behavior:contain;backdrop-filter:blur(4px)}
      .ksnp-summary{padding:14px 16px;border-radius:14px;background:linear-gradient(135deg,rgba(245,185,66,.12),rgba(99,102,241,.08));border:1px solid rgba(245,185,66,.32);margin-bottom:14px;display:flex;flex-direction:column;gap:8px}
      .ksnp-summary-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
      .ksnp-summary-head strong{font-size:13.5px;color:var(--ks-gold-text);display:flex;align-items:center;gap:6px}
      .ksnp-summary p{margin:0;font-size:13px;line-height:1.5;color:var(--ks-text)}
      .ksnp-priorities{margin:0;padding-left:18px;font-size:12.5px;color:var(--ks-text-soft);display:flex;flex-direction:column;gap:3px}
      .ksnp-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
      .ksnp-search{flex:1 1 200px;height:34px;padding:0 12px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),.14);background:var(--ks-navy);color:var(--ks-text);font-size:12.5px}
      .ksnp-search:focus{outline:2px solid rgba(245,185,66,.5);outline-offset:1px}
      .ksnp-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
      .ksnp-tab{height:30px;padding:0 11px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),.14);background:transparent;color:var(--ks-text-soft);font-size:12px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
      .ksnp-tab.is-active{background:#f5b942;color:#040712;border-color:transparent;font-weight:700}
      .ksnp-tab span{opacity:.75;font-variant-numeric:tabular-nums}
      .ksnp-list{display:flex;flex-direction:column;gap:14px;max-height:52vh;overflow-y:auto;padding-right:4px}
      .ksnp-day{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ks-text-muted);margin:0 0 6px 2px}
      .ksnp-item{display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:12px;background:var(--ks-navy);border:1px solid rgba(var(--ks-ink-rgb),.08);border-left:3px solid rgba(var(--ks-ink-rgb),.2);margin-bottom:8px;transition:opacity .15s}
      .ksnp-item.is-read{opacity:.66}
      .ksnp-item.cat-urgent{border-left-color:#fb7185}
      .ksnp-item.cat-billing{border-left-color:#f5b942}
      .ksnp-item.cat-orders{border-left-color:#34d399}
      .ksnp-item.cat-uploads{border-left-color:#60a5fa}
      .ksnp-item.cat-requests{border-left-color:#c084fc}
      .ksnp-item-head{display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap}
      .ksnp-item-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .ksnp-item-dot{width:7px;height:7px;border-radius:50%;background:#f5b942;flex-shrink:0}
      .ksnp-item-msg{font-size:13px;line-height:1.45;color:var(--ks-text)}
      .ksnp-item-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px}
      @media (max-width:600px){.kscc-row{grid-template-columns:1fr}}
    `;
    document.head.appendChild(style);
  }

  // ════════════════════════════════════════════════════════════════
  // 1. PANEL DE CONTROL DEL SISTEMA (Admin → Agencia)
  // ════════════════════════════════════════════════════════════════
  const CC = { mount: null, data: null, loading: false, saving: false, error: '', dirty: {} };

  // ── PCs: qué PC hace cada tarea de producción (la principal siempre publica) ──
  const PCS = { data: null, busy: false, error: '' };
  const PC_NAME = { principal: 'PC principal', segunda: 'Segunda PC' };
  async function pcLoad() {
    try { PCS.data = await callLocalFirst('/api/agency/admin/pc-fleet'); PCS.error = ''; }
    catch (err) { PCS.error = err.message || String(err); }
    ccPaint();
  }
  async function pcSave(patch) {
    if (PCS.busy) return;
    PCS.busy = true; ccPaint();
    try {
      PCS.data = await callLocalFirst('/api/agency/admin/pc-fleet', { method: 'PUT', body: JSON.stringify(patch) });
      toast('✅ Reparto de PCs guardado. La otra PC se entera en la próxima sincronización (unos minutos).');
    } catch (err) { toast('❌ ' + (err.message || err)); }
    PCS.busy = false; ccPaint();
  }
  async function pcSyncNow() {
    if (PCS.busy) return;
    PCS.busy = true; ccPaint();
    try {
      const r = await callLocalFirst('/api/agency/admin/pc-fleet/sync-now', { method: 'POST' });
      PCS.data = r.view || PCS.data;
      toast(r.ok ? '☁️ Sincronizado con la nube.' : '⚠️ ' + (r.error || 'No se pudo sincronizar.'));
    } catch (err) { toast('❌ ' + (err.message || err)); }
    PCS.busy = false; ccPaint();
  }
  const ago = iso => {
    const t = Date.parse(iso || '');
    if (!t) return 'nunca';
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? 'recién' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
  };
  function pcRender() {
    if (!PCS.data) return `<div class="kscc-group"><div class="kscc-desc">🖥️ PCs: ${PCS.error ? '❌ ' + esc(PCS.error) : 'cargando…'}</div></div>`;
    const { fleet, tasks = [], secondActive, runningOn = {}, me, share = {}, created = {} } = PCS.data;
    const st = fleet.status || {};
    const dis = PCS.busy || me !== 'principal' ? 'disabled' : '';
    const pcLine = pc => {
      const s = st[pc];
      const err = s && s.lastSyncOk === false ? ` · ⚠️ ${esc(s.lastSyncError || 'falló la sincronización')}` : '';
      const working = Array.isArray(s?.working) ? s.working : [];
      const done = Array.isArray(s?.done) ? s.done : [];
      const when = s?.live ? 'ahora' : `según su señal de ${ago(s?.lastSeenAt)}`;
      const now = working.length
        ? `<ul style="margin:4px 0 0 18px;padding:0">${working.map(j => `<li>⚙️ ${esc(j.detalle)} <small style="opacity:.7">(${esc(j.tipo)}, desde ${ago(j.desde)})</small></li>`).join('')}</ul>`
        : `<div style="opacity:.75;margin-top:4px">😴 Sin nada en curso (${when}).</div>`;
      const last = done.length
        ? `<div style="opacity:.75;margin-top:4px">✅ Terminó: ${done.slice(0, 3).map(j => `${esc(j.detalle)} <small>(${ago(j.hasta)})</small>`).join(' · ')}</div>`
        : '';
      return `<div class="kscc-desc" style="margin:8px 0;padding:8px 10px;border:1px solid rgba(148,163,184,.25);border-radius:10px">
        <div><strong>${PC_NAME[pc]}</strong>${s?.host ? ` (${esc(s.host)})` : ''}${pc === me ? ' · <small>este panel</small>' : ''}: última señal ${ago(s?.lastSeenAt)}${err}</div>
        ${s ? `<div style="margin-top:4px"><strong>Haciendo ${working.length ? `(${when})` : ''}</strong>${now}</div>${last}` : '<div style="opacity:.75;margin-top:4px">Todavía no dio señales.</div>'}
        ${logHtml(created[pc], created.hours || 24)}
      </div>`;
    };
    // Registro de lo que creó cada PC (cada publicación nueva lleva la PC que la creó)
    function logHtml(box, hours) {
      if (!box) return '';
      const kinds = Object.entries(box.byKind || {}).map(([k, n]) => `${n} ${esc(k)}${n === 1 ? '' : (k === 'carrusel' ? 'es' : 's')}`).join(', ');
      const head = `📋 Creó en las últimas ${hours} h: <strong>${box.total || 0}</strong>${kinds ? ` (${kinds})` : ''}`;
      if (!box.items?.length) return `<div style="margin-top:6px">${head}</div>`;
      const rows = box.items.map(i => `<li>${esc(i.kind)} · <strong>${esc(i.client)}</strong>${i.title ? ` · ${esc(i.title)}` : ''} <small style="opacity:.7">(${ago(i.at)})</small></li>`).join('');
      return `<details style="margin-top:6px"><summary style="cursor:pointer">${head}</summary><ul style="margin:4px 0 0 18px;padding:0">${rows}</ul></details>`;
    }
    const secondState = !fleet.secondEnabled ? '⚪ Deshabilitada: todo lo hace esta PC.'
      : secondActive ? '🟢 Habilitada y conectada.'
      : '🟠 Habilitada pero sin señales hace más de 15 min: esta PC retoma sus tareas sola.';
    const rows = tasks.map(t => {
      const sel = t.split && share.tasks?.[t.key] ? 'ambas' : (fleet.tasks?.[t.key] || 'principal');
      const now = runningOn[t.key] || 'principal';
      const relay = sel !== now ? ' <small style="color:#fcd34d">(relevo: la hace la principal)</small>' : '';
      const both = t.split ? `<option value="ambas" ${sel === 'ambas' ? 'selected' : ''}>Las dos PCs (mitad de los clientes cada una)</option>` : '';
      return `<div class="kscc-row" style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;margin:6px 0">
        <div>${esc(t.icon || '')} ${esc(t.label)}${relay}</div>
        <select data-pc-task="${esc(t.key)}" ${dis} style="height:30px;border-radius:8px;padding:0 8px">
          <option value="principal" ${sel === 'principal' ? 'selected' : ''}>Esta PC (principal)</option>
          <option value="segunda" ${sel === 'segunda' ? 'selected' : ''}>Segunda PC</option>
          ${both}
        </select>
      </div>`;
    }).join('');
    return `<div class="kscc-group">
      <div class="kscc-head" style="margin-bottom:6px">
        <div style="margin-right:auto">
          <h3 class="kscc-title" style="font-size:16px">🖥️ PCs que producen</h3>
          <p class="kscc-sub">Publicar, DMs, estadísticas y calendario los hace siempre la PC principal. Acá elegís quién produce cada cosa.${me !== 'principal' ? ' <strong>Estás en la segunda PC: los cambios se hacen desde el panel de la principal.</strong>' : ''}</p>
        </div>
        <button type="button" class="kscc-btn" data-pc="sync" ${PCS.busy ? 'disabled' : ''}>☁️ Sincronizar ahora</button>
      </div>
      <label class="kscc-desc" style="display:flex;gap:8px;align-items:center;margin:6px 0">
        <input type="checkbox" switch data-pc="enable" ${fleet.secondEnabled ? 'checked' : ''} ${dis} />
        <span><strong>Segunda PC habilitada</strong> · ${secondState}</span>
      </label>
      ${rows}
      ${pcLine('principal')}${pcLine('segunda')}
    </div>`;
  }

  async function ccLoad() {
    if (CC.loading) return;
    pcLoad();
    CC.loading = true; CC.error = ''; ccPaint();
    try {
      CC.data = await callLocalFirst('/api/agency/admin/system-controls');
      CC.dirty = {};
    } catch (err) {
      CC.error = err.message || String(err);
    }
    CC.loading = false; ccPaint();
  }

  async function ccSave() {
    if (CC.saving || !Object.keys(CC.dirty).length) return;
    CC.saving = true; ccPaint();
    try {
      const res = await callLocalFirst('/api/agency/admin/system-controls', {
        method: 'PUT',
        body: JSON.stringify({ controls: CC.dirty })
      });
      CC.data = res;
      CC.dirty = {};
      toast('✅ Ajustes del sistema guardados y activos.');
    } catch (err) {
      toast('❌ ' + (err.message || err));
    }
    CC.saving = false; ccPaint();
  }

  function ccVal(ctrl, field) {
    return CC.dirty[ctrl.key]?.[field] !== undefined ? CC.dirty[ctrl.key][field] : ctrl[field];
  }

  function ccRender() {
    const dirtyCount = Object.keys(CC.dirty).length;
    const head = `<div class="kscc-head">
      <div style="margin-right:auto">
        <h2 class="kscc-title">🎛️ Control del sistema</h2>
        <p class="kscc-sub">Mirá qué está funcionando, qué está suspendido y por qué. Prendé o apagá cada módulo desde acá.</p>
      </div>
      <button type="button" class="kscc-btn" data-cc="reload">↻ Actualizar</button>
      <button type="button" class="kscc-btn gold" data-cc="save" ${CC.saving || !dirtyCount ? 'disabled' : ''}>${CC.saving ? 'Guardando…' : dirtyCount ? `Guardar cambios (${dirtyCount})` : 'Sin cambios'}</button>
    </div>`;

    if (!CC.data) {
      return `<section class="kscc-card">${head}<div class="kscc-desc">${CC.error ? '❌ ' + esc(CC.error) : 'Cargando estado de todos los módulos…'}</div></section>`;
    }

    const controls = CC.data.controls || [];
    const groups = CC.data.groups || {};
    const activeCount = controls.filter(c => ccVal(c, 'enabled')).length;
    const offCount = controls.length - activeCount;
    const apiCount = controls.filter(c => !c.usesBrowser && ccVal(c, 'enabled')).length;
    const browserActiveCount = controls.filter(c => c.usesBrowser && ccVal(c, 'enabled')).length;

    const byGroup = {};
    for (const c of controls) (byGroup[c.group || 'otros'] ||= []).push(c);

    const groupHtml = Object.entries(byGroup).map(([gk, list]) => {
      const gm = groups[gk] || { title: gk, subtitle: '' };
      return `<div class="kscc-group">
        <div class="kscc-ghead"><strong>${esc(gm.title)}</strong>${gm.subtitle ? `<span>· ${esc(gm.subtitle)}</span>` : ''}</div>
        ${list.map(c => {
          const on = Boolean(ccVal(c, 'enabled'));
          const reason = String(ccVal(c, 'reason') ?? '');
          return `<div class="kscc-row ${on ? 'is-on' : 'is-off'}">
            <div class="kscc-row-info">
              <div class="kscc-row-top">
                <strong>${esc(c.label)}</strong>
                <span class="kscc-pill ${on ? 'on' : 'off'}">${on ? '● Activo' : '○ Suspendido'}</span>
                <span class="kscc-pill ${c.usesBrowser ? 'chrome' : 'api'}">${c.usesBrowser ? 'Usa Chrome' : 'Solo API'}</span>
              </div>
              <div class="kscc-desc">${esc(c.description)}</div>
              <input type="text" class="kscc-reason" data-cc-reason="${esc(c.key)}" value="${esc(reason)}" placeholder="Motivo o nota interna (por qué está así)" aria-label="Motivo de ${esc(c.label)}" />
            </div>
            <label class="kscc-switch" title="Prender o apagar ${esc(c.label)}">
              <span>${on ? 'ON' : 'OFF'}</span>
              <input type="checkbox" switch data-cc-toggle="${esc(c.key)}" ${on ? 'checked' : ''} />
            </label>
          </div>`;
        }).join('')}
      </div>`;
    }).join('');

    return `<section class="kscc-card">
      ${head}
      <div class="kscc-kpis">
        <div class="kscc-kpi"><small>Módulos activos</small><strong style="color:#6ee7b7">${activeCount}</strong></div>
        <div class="kscc-kpi"><small>Suspendidos</small><strong style="color:${offCount ? '#fda4af' : 'var(--ks-text)'}">${offCount}</strong></div>
        <div class="kscc-kpi"><small>Vía API oficial</small><strong style="color:#93c5fd">${apiCount}</strong></div>
        <div class="kscc-kpi"><small>Activos con Chrome</small><strong style="color:#fcd34d">${browserActiveCount}</strong></div>
      </div>
      ${pcRender()}
      ${groupHtml}
    </section>`;
  }

  function ccPaint() { if (CC.mount?.isConnected) CC.mount.innerHTML = ccRender(); }

  function mountControlPanel(el) {
    if (!el) return;
    injectStyles();
    CC.mount = el;
    if (!el.dataset.ccBound) {
      el.dataset.ccBound = '1';
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-pc="sync"]')) { pcSyncNow(); return; }
        const b = e.target.closest('[data-cc]');
        if (!b) return;
        if (b.dataset.cc === 'reload') ccLoad();
        else if (b.dataset.cc === 'save') ccSave();
      });
      el.addEventListener('change', (e) => {
        const t = e.target;
        if (t.dataset.pc === 'enable') { pcSave({ secondEnabled: t.checked }); return; }
        if (t.dataset.pcTask) {
          const key = t.dataset.pcTask;
          pcSave(t.value === 'ambas' ? { share: { [key]: true } } : { tasks: { [key]: t.value }, share: { [key]: false } });
          return;
        }
        if (t.dataset.ccToggle) {
          const k = t.dataset.ccToggle;
          const orig = (CC.data?.controls || []).find(c => c.key === k);
          CC.dirty[k] = { enabled: t.checked, reason: CC.dirty[k]?.reason ?? orig?.reason ?? '' };
          ccPaint();
        }
      });
      el.addEventListener('input', (e) => {
        const t = e.target;
        if (t.dataset.ccReason) {
          const k = t.dataset.ccReason;
          const orig = (CC.data?.controls || []).find(c => c.key === k);
          CC.dirty[k] = { enabled: CC.dirty[k]?.enabled ?? orig?.enabled ?? false, reason: t.value };
          const saveBtn = el.querySelector('[data-cc="save"]');
          if (saveBtn) {
            const cnt = Object.keys(CC.dirty).length;
            saveBtn.disabled = !cnt;
            saveBtn.textContent = cnt ? `Guardar cambios (${cnt})` : 'Sin cambios';
          }
        }
      });
    }
    ccPaint();
    if (!CC.data && !CC.loading) ccLoad();
  }

  // ════════════════════════════════════════════════════════════════
  // 2. CENTRO DE NOTIFICACIONES PREMIUM + RESUMEN IA DIARIO
  // ════════════════════════════════════════════════════════════════
  const NC = { cat: 'all', q: '', unreadOnly: false, summary: null, loadingSummary: false };
  const SEEN_DAY_KEY = 'ks_daily_notif_summary_seen_day';

  function notifCategory(n) {
    const t = String(n?.type || '').toLowerCase();
    if (n?.needsHumanHelp || /bot_help|playwriter|overdue|error|limit/.test(t)) return { cat: 'urgent', icon: '⚠️', label: 'Urgente / Bot' };
    if (/payment|due|billing/.test(t)) return { cat: 'billing', icon: '💳', label: 'Cobro / Venc.' };
    if (/upload|media|material/.test(t)) return { cat: 'uploads', icon: '📸', label: 'Material' };
    if (/order|extra/.test(t)) return { cat: 'orders', icon: '🛒', label: 'Pedido / Pago' };
    return { cat: 'requests', icon: '✏️', label: 'Solicitud' };
  }

  function dayBucket(iso) {
    if (!iso) return 'Anteriores';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Anteriores';
    const now = new Date();
    const key = (x) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
    if (key(d) === key(now)) return 'Hoy';
    const y = new Date(now.getTime() - 86_400_000);
    if (key(d) === key(y)) return 'Ayer';
    return 'Anteriores';
  }

  function updateBadges(list) {
    const unread = list.filter(n => n && !n.read).length;
    for (const id of ['unreadBadge', 'drawerUnreadBadge']) {
      const el = document.getElementById(id);
      if (el) { el.textContent = String(unread); el.classList.toggle('is-zero', !unread); }
    }
    document.querySelectorAll('[data-id="notifsBtn"] .ksx-badge').forEach(b => {
      b.textContent = String(unread);
      b.style.display = unread ? '' : 'none';
    });
  }

  function buildClientSummary(list = []) {
    const unread = list.filter(n => n && !n.read);
    if (!unread.length) return { summary: 'Todo al día: no tenés notificaciones sin leer en este momento.', priorities: [], local: true };
    const counts = { urgent: 0, billing: 0, orders: 0, uploads: 0, requests: 0 };
    const names = new Set();
    for (const n of unread) {
      counts[notifCategory(n).cat]++;
      if (n.clientName) names.add(n.clientName);
    }
    const parts = [];
    const priorities = [];
    if (counts.urgent) { parts.push(`${counts.urgent} urgente(s)/bots`); priorities.push(`Revisá primero las ${counts.urgent} alertas urgentes o de bots.`); }
    if (counts.billing) { parts.push(`${counts.billing} cobro(s)/vencimientos`); priorities.push(`Seguí los ${counts.billing} avisos de cobros o vencimientos.`); }
    if (counts.orders) { parts.push(`${counts.orders} pedido(s)`); priorities.push(`Atendé los ${counts.orders} pedidos o pagos nuevos.`); }
    if (counts.uploads) parts.push(`${counts.uploads} carga(s) de material`);
    if (counts.requests) parts.push(`${counts.requests} solicitud(es)`);
    return {
      summary: `Tenés ${unread.length} notificación(es) sin leer${names.size ? ` en ${names.size} cuenta(s)` : ''}: ${parts.join(', ')}.`,
      priorities: priorities.slice(0, 3),
      local: true
    };
  }

  async function loadDailySummary(force = false) {
    if (NC.loadingSummary) return;
    const list = Array.isArray(g('overviewData')?.notifications) ? g('overviewData').notifications : [];
    if (!NC.summary || force) NC.summary = buildClientSummary(list);
    NC.loadingSummary = true;
    renderNotifsDialog();
    try {
      const res = await callLocalFirst(`/api/agency/admin/notifications/daily-summary${force ? '?force=1' : ''}`, {
        method: force ? 'POST' : 'GET',
        ...(force ? { body: JSON.stringify({ force: true }) } : {})
      });
      if (res?.summary) NC.summary = res;
    } catch {
      NC.summary = buildClientSummary(list);
    }
    NC.loadingSummary = false;
    renderNotifsDialog();
  }

  async function markRead(id = null) {
    const fetchFn = g('fetchAdminEndpoint');
    const tokenOf = g('getAdminToken');
    const body = JSON.stringify(id ? { id } : {});
    const tasks = [];
    try {
      const tMain = tokenOf?.(false);
      if (tMain && fetchFn) tasks.push(fetchFn('', '/api/agency/admin/notifications/read', { method: 'POST', body }, tMain).catch(() => {}));
      const b = bridgeBase();
      if (b && fetchFn) {
        const tB = tokenOf?.(true);
        if (tB) tasks.push(fetchFn(b, '/api/agency/admin/notifications/read', { method: 'POST', body }, tB).catch(() => {}));
      }
      await Promise.all(tasks);
      const list = g('overviewData')?.notifications || [];
      for (const n of list) { if (!id || n.id === id) n.read = true; }
      updateBadges(list);
      renderNotifsDialog();
      if (!id) toast('✓ Todas las notificaciones marcadas como leídas.');
    } catch (err) {
      toast('❌ ' + (err.message || err));
    }
  }

  function renderNotifsDialog() {
    const dlg = document.getElementById('notifsDialog');
    if (!dlg) return;
    injectStyles();
    const list = Array.isArray(g('overviewData')?.notifications) ? g('overviewData').notifications : [];
    const unreadTotal = list.filter(n => n && !n.read).length;

    const counts = { all: list.length, urgent: 0, billing: 0, uploads: 0, orders: 0, requests: 0 };
    for (const n of list) counts[notifCategory(n).cat]++;

    const q = NC.q.trim().toLowerCase();
    const filtered = list.filter(n => {
      if (NC.unreadOnly && n.read) return false;
      if (NC.cat !== 'all' && notifCategory(n).cat !== NC.cat) return false;
      if (q) {
        const hay = `${n.clientName || ''} ${n.message || ''} ${n.type || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const buckets = { Hoy: [], Ayer: [], Anteriores: [] };
    for (const n of filtered) buckets[dayBucket(n.createdAt)].push(n);

    const tabs = [
      ['all', 'Todas'],
      ['urgent', '⚠️ Urgentes'],
      ['billing', '💳 Cobros'],
      ['uploads', '📸 Material'],
      ['orders', '🛒 Pedidos'],
      ['requests', '✏️ Solicitudes']
    ];

    const summaryHtml = `<div class="ksnp-summary">
      <div class="ksnp-summary-head">
        <strong>✨ Resumen IA del día</strong>
        <button type="button" class="kscc-btn" style="height:28px;font-size:11.5px;padding:0 10px" data-nc="refreshSummary" ${NC.loadingSummary ? 'disabled' : ''}>${NC.loadingSummary ? 'Analizando…' : '↻ Actualizar'}</button>
      </div>
      <p>${NC.loadingSummary ? 'Preparando tu resumen ejecutivo del día…' : esc(NC.summary?.summary || 'Tocá "Actualizar" para generar el resumen de hoy.')}</p>
      ${Array.isArray(NC.summary?.priorities) && NC.summary.priorities.length ? `<ul class="ksnp-priorities">${NC.summary.priorities.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    </div>`;

    const groupsHtml = ['Hoy', 'Ayer', 'Anteriores'].filter(b => buckets[b].length).map(bucket => `
      <div>
        <div class="ksnp-day">${bucket} (${buckets[bucket].length})</div>
        ${buckets[bucket].map(n => {
          const meta = notifCategory(n);
          const ts = n.createdAt ? new Date(n.createdAt).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
          const waMsg = encodeURIComponent(`Hola! Te recordamos desde Karen Studio que tu mensualidad${n.dueDate ? ` (vencimiento ${n.dueDate})` : ''}${n.amountUSD ? ` de US$ ${n.amountUSD}` : ''} está próxima/pendiente de pago. Cualquier consulta nos avisás 🙌`);
          return `<article class="ksnp-item cat-${meta.cat} ${n.read ? 'is-read' : ''}">
            <div class="ksnp-item-head">
              <div class="ksnp-item-meta">
                ${!n.read ? '<span class="ksnp-item-dot" title="Sin leer"></span>' : ''}
                <strong style="font-size:13px;color:var(--ks-gold-text)">${esc(n.clientName || 'Agencia')}</strong>
                <span class="kscc-pill" style="background:rgba(var(--ks-ink-rgb),.08);color:var(--ks-text-soft)">${meta.icon} ${meta.label}</span>
              </div>
              <span style="font-size:11px;color:var(--ks-text-muted)">${esc(ts)}</span>
            </div>
            <div class="ksnp-item-msg">${esc(n.message || '')}</div>
            <div class="ksnp-item-actions">
              ${n.clientId && meta.cat === 'urgent' ? `<button type="button" class="kscc-btn gold" style="height:28px;font-size:11.5px;padding:0 10px" data-nc="chrome" data-cid="${esc(n.clientId)}">🪟 Abrir Chrome</button>` : ''}
              ${n.clientId ? `<button type="button" class="kscc-btn" style="height:28px;font-size:11.5px;padding:0 10px" data-nc="client" data-cid="${esc(n.clientId)}">Abrir cliente →</button>` : ''}
              ${meta.cat === 'billing' ? `<a href="https://wa.me/?text=${waMsg}" target="_blank" rel="noopener noreferrer" class="kscc-btn" style="height:28px;font-size:11.5px;padding:0 10px;display:inline-flex;align-items:center;text-decoration:none">📲 WhatsApp</a>` : ''}
              ${!n.read && n.id ? `<button type="button" class="kscc-btn" style="height:28px;font-size:11.5px;padding:0 10px;margin-left:auto" data-nc="readOne" data-id="${esc(n.id)}">✓ Marcar leída</button>` : ''}
            </div>
          </article>`;
        }).join('')}
      </div>
    `).join('');

    dlg.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
        <div>
          <h2 class="font-serif" style="margin:0;font-size:1.35rem;display:flex;align-items:center;gap:8px">
            🔔 Centro de Notificaciones
            ${unreadTotal ? `<span class="kscc-pill on" style="background:rgba(245,185,66,.2);color:var(--ks-gold-text)">${unreadTotal} sin leer</span>` : '<span class="kscc-pill on">Al día</span>'}
          </h2>
          <span style="font-size:12px;color:var(--ks-text-muted)">Agrupado por día y prioridad, con resumen IA diario.</span>
        </div>
        <div style="display:flex;gap:8px">
          <button type="button" class="kscc-btn gold" data-nc="readAll" ${!unreadTotal ? 'disabled' : ''}>✓ Marcar todas leídas</button>
          <button type="button" class="kscc-btn" data-nc="close" aria-label="Cerrar">✕</button>
        </div>
      </div>
      ${summaryHtml}
      <div class="ksnp-toolbar">
        <input type="search" class="ksnp-search" data-nc-search value="${esc(NC.q)}" placeholder="Buscar cliente o mensaje…" aria-label="Buscar notificaciones" />
        <label class="kscc-switch" style="font-weight:600">
          <input type="checkbox" switch data-nc-unread ${NC.unreadOnly ? 'checked' : ''} />
          <span>Solo sin leer</span>
        </label>
      </div>
      <div class="ksnp-tabs">
        ${tabs.map(([k, lbl]) => `<button type="button" class="ksnp-tab ${NC.cat === k ? 'is-active' : ''}" data-nc="cat" data-cat="${k}">${lbl} <span>${counts[k] || 0}</span></button>`).join('')}
      </div>
      <div class="ksnp-list">
        ${groupsHtml || '<div style="text-align:center;padding:28px 12px;color:var(--ks-text-muted);font-size:13px">No hay notificaciones que coincidan con este filtro.</div>'}
      </div>
    `;

    if (!dlg.dataset.ncBound) {
      dlg.dataset.ncBound = '1';
      dlg.addEventListener('click', (e) => {
        const b = e.target.closest('[data-nc]');
        if (!b) return;
        const act = b.dataset.nc;
        if (act === 'close') dlg.close();
        else if (act === 'readAll') markRead(null);
        else if (act === 'readOne') markRead(b.dataset.id);
        else if (act === 'refreshSummary') loadDailySummary(true);
        else if (act === 'cat') { NC.cat = b.dataset.cat; renderNotifsDialog(); }
        else if (act === 'client') { dlg.close(); g('enterClientSpace')?.(b.dataset.cid); }
        else if (act === 'chrome') { window.KSAdminAlerts?.openChromeForClient?.(b.dataset.cid); }
      });
      dlg.addEventListener('input', (e) => {
        if (e.target.dataset.ncSearch !== undefined) {
          NC.q = e.target.value;
          const pos = e.target.selectionStart;
          renderNotifsDialog();
          const next = dlg.querySelector('[data-nc-search]');
          if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
        }
      });
      dlg.addEventListener('change', (e) => {
        if (e.target.dataset.ncUnread !== undefined) {
          NC.unreadOnly = e.target.checked;
          renderNotifsDialog();
        }
      });
    }
  }

  function openNotifs() {
    injectStyles();
    renderNotifsDialog();
    const dlg = document.getElementById('notifsDialog');
    if (dlg && !dlg.open) {
      try { dlg.showModal(); } catch {}
    }
    if ((!NC.summary || NC.summary.local) && !NC.loadingSummary) loadDailySummary(false);
  }

  // Captura cualquier clic en la campana (vieja o nueva) para abrir SIEMPRE el centro premium
  function wireNotifsButton() {
    if (!document.documentElement.dataset.ksnpCapture) {
      document.documentElement.dataset.ksnpCapture = '1';
      document.addEventListener('click', (e) => {
        const hit = e.target.closest('#notifsBtn, [data-id="notifsBtn"], [data-a="openNotifsCenter"]');
        if (!hit) return;
        e.preventDefault();
        e.stopPropagation();
        openNotifs();
      }, true);
      document.addEventListener('click', async (e) => {
        const syncBtn = e.target.closest('#syncDmsApiBtn');
        if (!syncBtn) return;
        const c = typeof currentClient === 'function' ? currentClient() : null;
        if (!c) return toast('Seleccioná primero un cliente.');
        syncBtn.disabled = true;
        const prev = syncBtn.textContent;
        syncBtn.textContent = '⏳ Sincronizando…';
        try {
          const r = await callLocalFirst(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/dms/sync-api`, {
            method: 'POST',
            body: JSON.stringify({ autoReply: true })
          });
          toast(`✅ DMs API sincronizados: +${r.added || 0} nuevos · ${r.autoReplied || 0} respondido(s) por el setter${r.flaggedForReview ? ` · ${r.flaggedForReview} a revisión` : ''}.`);
          if (typeof loadOverview === 'function') loadOverview(true);
        } catch (err) {
          toast('❌ ' + (err.message || err));
        } finally {
          syncBtn.disabled = false;
          syncBtn.textContent = prev;
        }
      });
    }
    const today = todayKey();
    try {
      if (localStorage.getItem(SEEN_DAY_KEY) !== today) {
        let tries = 0;
        const waitReady = () => {
          tries++;
          const hasData = Array.isArray(g('overviewData')?.notifications);
          if (!document.hidden && g('getAdminToken')?.(false) && hasData) {
            localStorage.setItem(SEEN_DAY_KEY, today);
            openNotifs();
            return;
          }
          if (tries < 20) setTimeout(waitReady, 1500);
        };
        setTimeout(waitReady, 2200);
      }
    } catch {}
  }

  // ════════════════════════════════════════════════════════════════
  // 3. RENDIMIENTO SETTER & GUÍA CONSULTIVA (Admin → Prospectos)
  // ════════════════════════════════════════════════════════════════
  const SS = { mount: null, data: null, loading: false, error: '' };
  async function ssLoad() {
    if (SS.loading) return;
    SS.loading = true; SS.error = ''; ssPaint();
    try { SS.data = await callLocalFirst('/api/agency/admin/setter-stats'); }
    catch (err) { SS.error = err.message || String(err); }
    SS.loading = false; ssPaint();
  }
  function ssTable(title, rows) {
    if (!rows?.length) return `<div class="kscc-desc">Todavía sin datos en ${esc(title.toLowerCase())}.</div>`;
    return `<div style="display:flex;flex-direction:column;gap:4px">
      <strong style="font-size:12.5px;color:var(--ks-text-soft)">${esc(title)}</strong>
      <div style="display:flex;flex-direction:column;gap:4px">${rows.map(r => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;border-radius:9px;background:var(--ks-navy);font-size:12px">
        <span style="font-weight:600;color:var(--ks-text)">${esc(r.label)} <small style="opacity:.65">(${r.sent} env.)</small></span>
        <span style="font-variant-numeric:tabular-nums;color:var(--ks-gold-text);font-weight:700">${r.replyRatePct}% resp.${r.clients ? ` · ${r.clients} cierre(s)` : ''}</span>
      </div>`).join('')}</div></div>`;
  }
  function ssRender() {
    const head = `<div class="kscc-head"><div style="margin-right:auto"><h2 class="kscc-title">📊 Rendimiento Setter & Guía Consultiva</h2><p class="kscc-sub">Mide qué enfoque, rubro y país responden mejor para entrenar solos a los agentes de venta.</p></div><button type="button" class="kscc-btn" data-ss="reload">↻ Actualizar</button></div>`;
    if (!SS.data) return `<section class="kscc-card" style="margin-top:16px">${head}<div class="kscc-desc">${SS.error ? '❌ ' + esc(SS.error) : 'Cargando métricas del setter…'}</div></section>`;
    const s = SS.data.summary || {};
    const w = SS.data.winner;
    const guide = Array.isArray(SS.data.advisoryGuide) ? SS.data.advisoryGuide : [];
    return `<section class="kscc-card" style="margin-top:16px">
      ${head}
      <div class="kscc-kpis">
        <div class="kscc-kpi"><small>Prospectos contactados</small><strong>${s.totalSent || 0}</strong></div>
        <div class="kscc-kpi"><small>Tasa de respuesta</small><strong style="color:#6ee7b7">${s.replyRatePct || 0}%</strong></div>
        <div class="kscc-kpi"><small>Cierres / clientes</small><strong style="color:#f5b942">${s.totalClients || 0} (${s.closeRatePct || 0}%)</strong></div>
        <div class="kscc-kpi"><small>DMs API auto-respondidos</small><strong style="color:#93c5fd">${s.apiAutoReplied || 0}/${s.apiIncoming || 0}</strong></div>
        <div class="kscc-kpi"><small>Leads calientes detectados</small><strong style="color:#fda4af">${s.apiHotLeads || 0}</strong></div>
      </div>
      ${w ? `<div style="padding:10px 12px;border-radius:11px;background:rgba(52,211,153,.1);border:1px solid rgba(52,211,153,.3);font-size:12.5px;color:#6ee7b7">🏆 Enfoque líder hoy: <b>${esc(w.label)}</b> — ${w.replyRatePct}% de respuestas (${w.replied}/${w.sent}). Los agentes ya priorizan este estilo.</div>` : ''}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px">
        ${ssTable('Por enfoque', SS.data.byApproach)}
        ${ssTable('Por rubro', SS.data.byNiche)}
        ${ssTable('Por país', SS.data.byCountry)}
      </div>
      ${guide.length ? `<details style="border-radius:12px;background:var(--ks-navy);padding:12px 14px;border:1px solid rgba(var(--ks-ink-rgb),.08)">
        <summary style="cursor:pointer;font-weight:700;font-size:13px;color:var(--ks-text)">💡 Mejores prácticas de asesoramiento y setter (entrenadas en los agentes)</summary>
        <ul style="margin:10px 0 0;padding-left:18px;font-size:12.5px;line-height:1.5;color:var(--ks-text-soft);display:flex;flex-direction:column;gap:5px">${guide.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      </details>` : ''}
    </section>`;
  }
  function ssPaint() { if (SS.mount?.isConnected) SS.mount.innerHTML = ssRender(); }
  function mountSetterStats(el) {
    if (!el) return;
    injectStyles();
    SS.mount = el;
    if (!el.dataset.ssBound) {
      el.dataset.ssBound = '1';
      el.addEventListener('click', (e) => { if (e.target.closest('[data-ss="reload"]')) ssLoad(); });
    }
    ssPaint();
    if (!SS.data && !SS.loading) ssLoad();
  }

  // ════════════════════════════════════════════════════════════════
  // 4. BOX "PRODUCCIÓN EN VIVO" (Admin Central — Paneo General)
  // ════════════════════════════════════════════════════════════════
  const LP = { mount: null, data: null, loading: false, timer: null, error: '', fails: 0, sig: '', visBound: false, taskKey: '', taskIdx: 0, rotTimer: null, flipTimer: null, flipping: false };

  function lpIsLocal() {
    if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') return true;
    return Boolean(bridgeBase());
  }

  function lpSchedule() {
    if (LP.timer) { clearTimeout(LP.timer); LP.timer = null; }
    if (document.hidden || !document.getElementById('ksLiveProductionMount')) return;
    let ms;
    if (LP.fails > 0) ms = Math.min(120000, 30000 * Math.pow(2, LP.fails - 1));
    else if (!lpIsLocal()) ms = 60000;
    else ms = LP.data?.running ? 5000 : 20000;
    LP.timer = setTimeout(lpLoad, ms);
  }

  function lpFmtAgo(iso) {
    if (!iso) return '—';
    const ms = Date.now() - Date.parse(iso);
    if (!Number.isFinite(ms) || ms < 0) return 'recién';
    const sec = Math.floor(ms / 1000);
    if (sec < 60) return `hace ${sec} s`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `hace ${min} min`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `hace ${hr} h`;
    return new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function lpFmtElapsed(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    return m > 0 ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`;
  }

  async function lpLoad() {
    if (LP.loading) return;
    const target = document.getElementById('ksLiveProductionMount');
    if (!target) return;
    LP.mount = target;
    if (document.hidden) return;
    if (!g('getAdminToken')?.(false)) return;
    LP.loading = true;
    lpPaint();
    try {
      const [next, sw] = await Promise.all([
        callLocalFirst('/api/agency/admin/production-live'),
        callLocalFirst('/api/agency/admin/production/switch').catch(() => LP.prod || null)
      ]);
      LP.data = next;
      if (sw && typeof sw.on === 'boolean') LP.prod = sw;
      LP.error = '';
      LP.fails = 0;
    } catch (err) {
      LP.error = err?.message || 'Sin conexión con el estado en vivo.';
      LP.fails = Math.min(5, LP.fails + 1);
    } finally {
      LP.loading = false;
      lpPaint();
      lpSchedule();
    }
  }

  function lpCleanStep(s) {
    return String(s || '')
      .replace(/^(?:\[[^\]]+\]\s*)+/, '')
      .replace(/^[….\s-]+/, '')
      .trim() || 'Trabajando en segundo plano…';
  }

  function lpBuildActiveTasks() {
    const d = LP.data;
    const tasks = [];
    const running = d?.running || null;
    if (running) {
      tasks.push({
        key: `run:${running.clientId || ''}:${running.kind || ''}`,
        tone: 'live',
        badge: 'Trabajando ahora',
        title: running.kind || 'Automatización activa',
        client: running.clientName || 'Agencia',
        detail: lpCleanStep(running.currentStep),
        meta: `${lpFmtElapsed(running.elapsedSec)} transcurridos`
      });
    }
    const bots = Array.isArray(d?.activeBots) ? d.activeBots : [];
    const isContentPrimary = Boolean(running && /reel|carrusel|historia|produciendo/i.test(String(running.kind || '')));
    const primarySig = running ? `${running.clientId || ''}|${String(running.kind || '').toLowerCase()}` : '';
    for (const b of bots) {
      if (!b) continue;
      if (isContentPrimary && b.type === 'content_factory' && b.clientId === running.clientId) continue;
      const bSig = `${b.clientId || ''}|${String(b.label || '').toLowerCase()}`;
      if (primarySig && bSig === primarySig) continue;
      tasks.push({
        key: `bot:${b.clientId || ''}:${b.type || b.label || ''}`,
        tone: 'live',
        badge: 'En paralelo',
        title: b.label || 'Proceso automático activo',
        client: b.clientName || 'Agencia',
        detail: lpCleanStep(b.lastStep),
        meta: `${lpFmtElapsed(b.elapsedSec)} transcurridos`
      });
    }
    if (!tasks.length) {
      if (!d) {
        tasks.push({
          key: LP.error ? 'state:error' : 'state:connecting',
          tone: 'waiting',
          badge: LP.error ? 'Sin conexión' : 'Conectando',
          title: LP.error ? 'Sin conexión con la PC' : 'Consultando actividad en vivo…',
          client: 'Operación continua',
          detail: LP.error || 'Verificando si hay alguna tarea en marcha.',
          meta: 'Sin horarios fijos'
        });
      } else if (LP.prod?.on === false || d.autoEnabled === false) {
        tasks.push({
          key: 'state:paused',
          tone: 'paused',
          badge: 'En pausa',
          title: 'Producción automática pausada',
          client: 'Bucle continuo detenido',
          detail: 'No arranca nada nuevo hasta que toques "Arrancar producción".',
          meta: `${d.pendingCount || 0} en cola`
        });
      } else if ((d.pendingCount || 0) > 0) {
        tasks.push({
          key: 'state:queued',
          tone: 'waiting',
          badge: 'En cola',
          title: 'Preparando próxima tarea',
          client: 'Modo continuo sin horarios',
          detail: `${d.pendingCount} pieza(s) esperando el siguiente turno automático.`,
          meta: 'Por demanda'
        });
      } else {
        const last = d.lastCompleted;
        tasks.push({
          key: 'state:idle',
          tone: 'idle',
          badge: 'En guardia',
          title: 'Automatización lista y activa',
          client: 'Modo continuo · sin horarios fijos',
          detail: last
            ? `Última entrega: ${last.kind} para ${last.clientName} (${lpFmtAgo(last.finishedAt)}).`
            : 'Esperando nuevas piezas, mensajes o publicaciones para entrar en acción.',
          meta: '24 h continuo'
        });
      }
    }
    return tasks;
  }

  function lpRenderActiveTask(task, idx, total) {
    if (!task) return '';
    const dotClass = task.tone === 'live' ? 'is-live' : task.tone === 'paused' ? 'is-paused' : task.tone === 'waiting' ? 'is-waiting' : 'is-idle';
    const nextBtn = total > 1
      ? `<button type="button" class="kslp-task-next" data-lp="next-task" title="Ver siguiente tarea en curso">${idx + 1} / ${total} · Siguiente ↻</button>`
      : '';
    return `<div class="kslp-task-wrap">
      <div class="kslp-task-head">
        <strong>⚡ Automatización en curso</strong>
        <div class="kslp-task-head-r">
          <span class="kslp-meta">Modo continuo · sin horarios</span>
          ${nextBtn}
        </div>
      </div>
      <div class="kslp-task-stage">
        <div class="kslp-task-card is-${esc(task.tone)}" data-task-key="${esc(task.key)}">
          <div class="kslp-task-top">
            <span class="kslp-task-badge is-${esc(task.tone)}"><span class="kslp-sdot ${dotClass}"></span>${esc(task.badge)}</span>
            <span class="kslp-task-client">${esc(task.client)}</span>
            <span class="kslp-meta kslp-task-meta">${esc(task.meta)}</span>
          </div>
          <div class="kslp-task-body">
            <strong class="kslp-task-title">${esc(task.title)}</strong>
            <span class="kslp-task-detail">${esc(task.detail)}</span>
          </div>
          ${task.tone === 'live' ? '<div class="kslp-bar-wrap"><div class="kslp-bar"></div></div>' : ''}
        </div>
      </div>
    </div>`;
  }

  function lpParseFeedItem(item) {
    const raw = String(item?.text || '').replace(/\s+/g, ' ').trim();
    const scoreMatch = raw.match(/\b(\d{1,3})\s*\/\s*100\b/);
    const score = scoreMatch ? `${scoreMatch[1]}/100` : '';
    const time = item?.at ? lpFmtAgo(item.at) : '';
    const lower = raw.toLowerCase();

    let tone = 'info';
    let label = 'Novedad';
    if (/\brechazad[oa]\b|\berror\b|\bfall[óo]\b|\bfreno\b/.test(lower) && !/no sale nada flojo/.test(lower)) {
      tone = 'err';
      label = 'Para rehacer';
    } else if (/\baprobad[oa]\b|\blista\b|\bpublicad[oa]\b|\bterminad[oa]\b/.test(lower)) {
      tone = 'ok';
      label = 'Aprobado';
    } else if (/vara viral|no sale nada flojo|puntaje|calidad/.test(lower)) {
      tone = 'rule';
      label = 'Control de calidad';
    } else if (/cola|en curso|arranc|paus/.test(lower)) {
      tone = 'warn';
      label = 'Estado';
    }

    // Limpia etiquetas redundantes entre paréntesis o prefijos repetidos para lectura rápida
    const clean = raw
      .replace(/\s*\((?:aprobado|aprobada|rechazado|rechazada)\)\s*/gi, ' ')
      .replace(/\s*—\s*/g, ' · ')
      .replace(/\s*·\s*·\s*/g, ' · ')
      .replace(/\s+/g, ' ')
      .trim();

    return { tone, label, score, time, text: clean, raw };
  }

  function lpRenderStatsGrid(d) {
    if (!d) return '';
    const accounts = Array.isArray(d.activeAccounts) ? d.activeAccounts.filter(Boolean) : [];
    const pending = Number(d.pendingCount) || 0;
    const doneToday = Number(d.doneTodayCount) || 0;
    const autoOn = Boolean(d.autoPublish);
    const minScore = Number(d.autoApproveScore) || 85;
    const last = d.lastCompleted || null;

    const accChips = accounts.length
      ? accounts.map(name => `<span class="kslp-chip">${esc(name)}</span>`).join('')
      : `<span class="kslp-stat-sub">Sin cuentas asignadas</span>`;

    return `<div class="kslp-stats" aria-label="Resumen de producción automática">
      <div class="kslp-stat kslp-stat--wide">
        <div class="kslp-stat-head">
          <span class="kslp-stat-ic is-blue" aria-hidden="true">◎</span>
          <span class="kslp-stat-lbl">Cuentas automáticas</span>
          ${accounts.length ? `<span class="kslp-stat-pill">${accounts.length}</span>` : ''}
        </div>
        <div class="kslp-chip-list">${accChips}</div>
      </div>

      <div class="kslp-stat">
        <div class="kslp-stat-head">
          <span class="kslp-stat-ic ${pending > 0 ? 'is-amber' : 'is-slate'}" aria-hidden="true">◷</span>
          <span class="kslp-stat-lbl">En cola ahora</span>
        </div>
        <div class="kslp-stat-num ${pending > 0 ? 'is-amber' : ''}">${pending}</div>
        <div class="kslp-stat-sub">${pending > 0 ? esc(`${pending === 1 ? 'pieza esperando' : 'piezas esperando'}`) : 'Todo al día'}</div>
      </div>

      <div class="kslp-stat">
        <div class="kslp-stat-head">
          <span class="kslp-stat-ic is-green" aria-hidden="true">✓</span>
          <span class="kslp-stat-lbl">Terminadas hoy</span>
        </div>
        <div class="kslp-stat-num is-green">${doneToday}</div>
        <div class="kslp-stat-sub">${esc(doneToday === 1 ? 'pieza producida' : 'piezas producidas')}</div>
      </div>

      <div class="kslp-stat">
        <div class="kslp-stat-head">
          <span class="kslp-stat-ic ${autoOn ? 'is-green' : 'is-slate'}" aria-hidden="true">★</span>
          <span class="kslp-stat-lbl">Aprobación auto</span>
        </div>
        <div class="kslp-stat-status ${autoOn ? 'is-green' : 'is-slate'}">${autoOn ? 'Activa' : 'Solo borrador'}</div>
        <div class="kslp-stat-sub">${autoOn ? `Puntaje ≥ ${minScore}/100` : 'Revisión manual'}</div>
      </div>

      <div class="kslp-stat">
        <div class="kslp-stat-head">
          <span class="kslp-stat-ic is-violet" aria-hidden="true">↗</span>
          <span class="kslp-stat-lbl">Última entrega</span>
        </div>
        ${last
          ? `<div class="kslp-stat-val">${esc(last.clientName || 'Cuenta')}</div>
             <div class="kslp-stat-sub">${esc(last.kind || 'Pieza')} · ${esc(lpFmtAgo(last.finishedAt))}</div>`
          : `<div class="kslp-stat-val is-muted">Sin entregas hoy</div>
             <div class="kslp-stat-sub">Esperando primera pieza</div>`}
      </div>
    </div>`;
  }

  function lpRenderFeed(feed) {
    if (!Array.isArray(feed) || !feed.length) return '';
    const rows = feed.map(item => {
      const f = lpParseFeedItem(item);
      const glyph = f.tone === 'ok' ? '✓' : f.tone === 'err' ? '!' : f.tone === 'rule' ? '🛡' : f.tone === 'warn' ? '⚡' : '•';
      return `<div class="kslp-fitem is-${f.tone}" title="${esc(f.raw)}">
        <span class="kslp-fic is-${f.tone}" aria-hidden="true">${glyph}</span>
        <div class="kslp-fbody">
          <div class="kslp-ftop">
            <span class="kslp-fbadge is-${f.tone}">${esc(f.label)}</span>
            ${f.score ? `<span class="kslp-fscore is-${f.tone}">${esc(f.score)}</span>` : ''}
            ${f.time ? `<span class="kslp-ftime">${esc(f.time)}</span>` : ''}
          </div>
          <p class="kslp-ftext">${esc(f.text)}</p>
        </div>
      </div>`;
    }).join('');
    return `<div class="kslp-feed-wrap">
      <div class="kslp-feed-head">
        <strong>Actividad reciente del equipo</strong>
        <span class="kslp-feed-count">${feed.length === 1 ? 'Último movimiento' : `Últimos ${feed.length}`}</span>
      </div>
      <div class="kslp-feed-list">${rows}</div>
    </div>`;
  }

  function lpRender(taskArg, idxArg, totalArg) {
    const d = LP.data;
    const running = d?.running || null;
    const isLive = Boolean(running);
    const isContent = isLive && /reel|carrusel|historia|produciendo/i.test(String(running.kind || ''));
    const tasks = taskArg ? null : lpBuildActiveTasks();
    const total = tasks ? tasks.length : (totalArg || 1);
    const idx = tasks ? (LP.taskIdx < total ? LP.taskIdx : 0) : (idxArg || 0);
    const task = taskArg || tasks[idx];
    const dotStyle = isLive
      ? 'background:#10b981;box-shadow:0 0 0 4px rgba(16,185,129,.22);animation:kslpPulse 1.5s infinite'
      : (!d
        ? 'background:#94a3b8;box-shadow:0 0 0 4px rgba(148,163,184,.18)'
        : (d.autoEnabled ? 'background:#f59e0b;box-shadow:0 0 0 4px rgba(245,158,11,.18)' : 'background:#f43f5e'));

    const statusTitle = isLive
      ? `${isContent ? 'PRODUCIENDO EN VIVO' : 'EN ACTIVIDAD AHORA'} · ${esc(running.clientName)}`
      : (!d
        ? (LP.error ? 'SIN CONEXIÓN CON PRODUCCIÓN EN VIVO' : 'CONECTANDO CON PRODUCCIÓN EN VIVO…')
        : (d.autoEnabled ? 'EN ESPERA · PRODUCCIÓN AUTOMÁTICA ACTIVA' : 'PRODUCCIÓN AUTOMÁTICA EN PAUSA'));

    const feed = Array.isArray(d?.recentTeamFeed) ? d.recentTeamFeed.slice(0, 3) : [];
    const checkedLabel = d?.checkedAt ? new Date(d.checkedAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';

    return `<section class="ksx-card kslp-card ${isLive ? 'is-live' : ''}" role="status" aria-live="polite">
      <div class="kslp-top">
        <span class="kslp-dot" style="${dotStyle}"></span>
        <span class="kslp-title">${statusTitle}</span>
        ${checkedLabel ? `<span class="kslp-meta">Actualizado ${esc(checkedLabel)}</span>` : ''}
        <button type="button" class="kscc-btn" style="height:28px;padding:0 10px;font-size:11.5px" data-lp="reload">${LP.loading ? '…' : '↻ Actualizar'}</button>
      </div>
      ${lpRenderProductionSwitch()}
      ${LP.error && !d ? `<div class="kslp-meta" style="color:var(--ks-rose-text,#e11d48)">${esc(LP.error)}</div>` : ''}
      ${lpRenderActiveTask(task, idx, total)}
      ${lpRenderStatsGrid(d)}
      ${lpRenderFeed(feed)}
    </section>`;
  }

  // Botones grandes: Parar producción / Arrancar producción (interruptor general del bucle continuo)
  function lpRenderProductionSwitch() {
    const p = LP.prod;
    if (!p) return '';
    const on = p.on === true;
    const busy = LP.switching;
    const info = on
      ? `Producción en bucle encendida · ${p.pending || 0} en cola${p.running ? ' · renderizando ahora' : ''}${p.browsers ? ` · ${p.browsers} navegador(es)` : ''}`
      : 'Producción pausada: no arranca nada nuevo hasta que la vuelvas a arrancar.';
    const btn = on
      ? `<button type="button" data-lp="prod-stop" ${busy ? 'disabled' : ''} style="height:40px;padding:0 18px;border-radius:12px;border:none;background:#e11d48;color:#fff;font-weight:800;font-size:14px;cursor:pointer">⏸️ Parar producción</button>`
      : `<button type="button" data-lp="prod-start" ${busy ? 'disabled' : ''} style="height:40px;padding:0 18px;border-radius:12px;border:none;background:#059669;color:#fff;font-weight:800;font-size:14px;cursor:pointer">▶️ Arrancar producción</button>`;
    return `<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:6px 0 2px">${btn}<span class="kslp-meta" style="font-size:12.5px">${busy ? 'Aplicando…' : esc(info)}</span></div>`;
  }

  async function lpSwitchProduction(on) {
    if (LP.switching) return;
    if (!on && !window.confirm('¿Parar la producción automática? Lo que está en curso termina, pero no arranca nada nuevo hasta que la vuelvas a arrancar.')) return;
    LP.switching = true; lpPaint();
    try {
      const res = await callLocalFirst('/api/agency/admin/production/switch', { method: 'POST', body: JSON.stringify({ on }) });
      LP.prod = { ...(LP.prod || {}), ...res };
      toast(on ? '▶️ Producción arrancada: la cola vuelve a trabajar en bucle.' : '⏸️ Producción pausada.');
    } catch (err) {
      toast('❌ ' + (err.message || err));
    }
    LP.switching = false; lpPaint();
    lpLoad();
  }

  function lpSyncRotation(taskCount) {
    const shouldRun = taskCount > 1 && !document.hidden && Boolean(LP.mount?.isConnected);
    if (!shouldRun) {
      if (LP.rotTimer) { clearInterval(LP.rotTimer); LP.rotTimer = null; }
      return;
    }
    if (LP.rotTimer) return;
    LP.rotTimer = setInterval(() => {
      if (document.hidden || !LP.mount?.isConnected) {
        clearInterval(LP.rotTimer);
        LP.rotTimer = null;
        return;
      }
      const list = lpBuildActiveTasks();
      if (list.length <= 1) {
        clearInterval(LP.rotTimer);
        LP.rotTimer = null;
        return;
      }
      LP.taskIdx = (LP.taskIdx + 1) % list.length;
      lpPaint(true);
    }, 6500);
  }

  function injectLiveStyles() {
    if (document.getElementById('ksLiveProdStyles')) return;
    const st = document.createElement('style');
    st.id = 'ksLiveProdStyles';
    st.textContent = `
      @keyframes kslpPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(1.22)}}
      @keyframes kslpBar{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}
      @keyframes kslpFlipIn{0%{transform:rotateX(-82deg) scale(.97);opacity:.18}100%{transform:rotateX(0deg) scale(1);opacity:1}}
      .kslp-card{padding:14px 18px;border-radius:18px;border:1px solid rgba(202,138,4,.28);background:var(--ks-card,#ffffff);box-shadow:0 8px 24px rgba(15,23,42,.05);display:flex;flex-direction:column;gap:10px;margin:0}
      .kslp-card.is-live{border-color:rgba(16,185,129,.48);box-shadow:0 8px 26px rgba(16,185,129,.12)}
      .kslp-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
      .kslp-dot{width:10px;height:10px;border-radius:50%;flex-shrink:0}
      .kslp-title{font-size:12.5px;font-weight:800;letter-spacing:.03em;color:var(--ks-text,#1e293b);margin-right:auto}
      .kslp-meta{font-size:11.5px;color:var(--ks-text-muted,#64748b);font-variant-numeric:tabular-nums}
      .kslp-stats{display:grid;grid-template-columns:minmax(220px,1.45fr) repeat(4,minmax(140px,1fr));gap:10px}
      .kslp-stat{display:flex;flex-direction:column;gap:5px;padding:12px 14px;border-radius:14px;background:rgba(var(--ks-ink-rgb,15,23,42),.025);border:1px solid rgba(var(--ks-ink-rgb,15,23,42),.08);min-width:0;transition:border-color .18s ease,box-shadow .18s ease,transform .18s ease}
      .kslp-stat:hover{border-color:rgba(16,185,129,.32);box-shadow:0 6px 18px rgba(15,23,42,.05);transform:translateY(-1px)}
      .kslp-stat-head{display:flex;align-items:center;gap:7px;min-width:0}
      .kslp-stat-ic{width:22px;height:22px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:800;flex-shrink:0}
      .kslp-stat-ic.is-blue{background:rgba(59,130,246,.14);color:#1d4ed8}
      .kslp-stat-ic.is-green{background:rgba(16,185,129,.16);color:#047857}
      .kslp-stat-ic.is-amber{background:rgba(245,158,11,.18);color:#b45309}
      .kslp-stat-ic.is-violet{background:rgba(139,92,246,.14);color:#6d28d9}
      .kslp-stat-ic.is-slate{background:rgba(var(--ks-ink-rgb,15,23,42),.07);color:var(--ks-text-muted,#64748b)}
      .kslp-stat-lbl{font-size:11.5px;font-weight:600;color:var(--ks-text-muted,#64748b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .kslp-stat-pill{margin-left:auto;padding:1px 7px;border-radius:999px;background:rgba(59,130,246,.12);color:#1d4ed8;font-size:10.5px;font-weight:800;font-variant-numeric:tabular-nums}
      .kslp-stat-num{font-size:26px;font-weight:800;line-height:1.1;letter-spacing:-.02em;color:var(--ks-text,#0f172a);font-variant-numeric:tabular-nums;margin-top:2px}
      .kslp-stat-num.is-green{color:var(--ks-green-text,#059669)}
      .kslp-stat-num.is-amber{color:var(--ks-gold-text,#b45309)}
      .kslp-stat-status{display:inline-flex;align-self:flex-start;align-items:center;padding:3px 10px;border-radius:999px;font-size:12.5px;font-weight:800;margin-top:3px}
      .kslp-stat-status.is-green{background:rgba(16,185,129,.15);color:#047857}
      .kslp-stat-status.is-slate{background:rgba(var(--ks-ink-rgb,15,23,42),.07);color:var(--ks-text-soft,#475569)}
      .kslp-stat-val{font-size:15px;font-weight:800;line-height:1.25;color:var(--ks-text,#0f172a);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .kslp-stat-val.is-muted{color:var(--ks-text-muted,#64748b);font-weight:600}
      .kslp-stat-sub{font-size:11.5px;color:var(--ks-text-muted,#64748b);line-height:1.3;margin-top:auto}
      .kslp-chip-list{display:flex;flex-wrap:wrap;gap:6px;margin-top:3px}
      .kslp-chip{display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;background:var(--ks-card,#fff);border:1px solid rgba(var(--ks-ink-rgb,15,23,42),.11);font-size:12px;font-weight:700;color:var(--ks-text,#0f172a);box-shadow:0 1px 2px rgba(15,23,42,.04);white-space:nowrap}
      .kslp-bar-wrap{height:5px;border-radius:99px;background:rgba(15,23,42,.08);overflow:hidden}
      .kslp-bar{width:38%;height:100%;border-radius:99px;background:linear-gradient(90deg,#10b981,#f59e0b);animation:kslpBar 1.8s ease-in-out infinite}
      .kslp-feed-wrap{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:14px;background:rgba(var(--ks-ink-rgb,15,23,42),.02);border:1px solid rgba(var(--ks-ink-rgb,15,23,42),.08)}
      .kslp-feed-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;color:var(--ks-text,#0f172a)}
      .kslp-feed-count{padding:2px 8px;border-radius:999px;background:rgba(var(--ks-ink-rgb,15,23,42),.06);color:var(--ks-text-muted,#64748b);font-size:11px;font-weight:700}
      .kslp-feed-list{display:flex;flex-direction:column;gap:7px}
      .kslp-fitem{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:12px;background:var(--ks-card,#fff);border:1px solid rgba(var(--ks-ink-rgb,15,23,42),.07);border-left-width:3px}
      .kslp-fitem.is-ok{border-left-color:#10b981}
      .kslp-fitem.is-err{border-left-color:#f43f5e}
      .kslp-fitem.is-rule{border-left-color:#3b82f6}
      .kslp-fitem.is-warn{border-left-color:#f59e0b}
      .kslp-fitem.is-info{border-left-color:#94a3b8}
      .kslp-fic{width:24px;height:24px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;flex-shrink:0;margin-top:1px}
      .kslp-fic.is-ok{background:rgba(16,185,129,.15);color:#047857}
      .kslp-fic.is-err{background:rgba(244,63,94,.14);color:#be123c}
      .kslp-fic.is-rule{background:rgba(59,130,246,.13);color:#1d4ed8}
      .kslp-fic.is-warn{background:rgba(245,158,11,.17);color:#b45309}
      .kslp-fic.is-info{background:rgba(var(--ks-ink-rgb,15,23,42),.07);color:var(--ks-text-muted,#64748b)}
      .kslp-fbody{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}
      .kslp-ftop{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      .kslp-fbadge{display:inline-flex;align-items:center;padding:1.5px 8px;border-radius:999px;font-size:10.5px;font-weight:800;letter-spacing:.01em}
      .kslp-fbadge.is-ok{background:rgba(16,185,129,.15);color:#047857}
      .kslp-fbadge.is-err{background:rgba(244,63,94,.14);color:#be123c}
      .kslp-fbadge.is-rule{background:rgba(59,130,246,.13);color:#1d4ed8}
      .kslp-fbadge.is-warn{background:rgba(245,158,11,.17);color:#b45309}
      .kslp-fbadge.is-info{background:rgba(var(--ks-ink-rgb,15,23,42),.07);color:var(--ks-text-soft,#475569)}
      .kslp-fscore{display:inline-flex;align-items:center;padding:1.5px 7px;border-radius:999px;font-size:10.5px;font-weight:800;font-variant-numeric:tabular-nums;border:1px solid rgba(var(--ks-ink-rgb,15,23,42),.1);color:var(--ks-text,#0f172a);background:rgba(var(--ks-ink-rgb,15,23,42),.03)}
      .kslp-fscore.is-ok{border-color:rgba(16,185,129,.32);color:#047857;background:rgba(16,185,129,.08)}
      .kslp-fscore.is-err{border-color:rgba(244,63,94,.3);color:#be123c;background:rgba(244,63,94,.07)}
      .kslp-ftime{margin-left:auto;font-size:11px;color:var(--ks-text-muted,#64748b);font-variant-numeric:tabular-nums}
      .kslp-ftext{margin:0;font-size:12.5px;line-height:1.42;color:var(--ks-text-soft,#334155);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
      @media (max-width:1100px){.kslp-stats{grid-template-columns:repeat(3,minmax(0,1fr))}.kslp-stat--wide{grid-column:1 / -1}}
      @media (max-width:680px){.kslp-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.kslp-stat--wide{grid-column:1 / -1}.kslp-ftime{margin-left:0}}
      .kslp-task-wrap{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:14px;background:rgba(15,23,42,.025);border:1px solid rgba(15,23,42,.08)}
      .kslp-task-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12.5px;color:var(--ks-text,#0f172a)}
      .kslp-task-head-r{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .kslp-task-next{height:26px;padding:0 10px;border-radius:999px;border:1px solid rgba(15,23,42,.14);background:var(--ks-card,#fff);color:var(--ks-text,#0f172a);font-size:11px;font-weight:700;cursor:pointer;font-variant-numeric:tabular-nums}
      .kslp-task-next:hover{border-color:rgba(16,185,129,.55);color:#047857}
      .kslp-task-stage{perspective:900px;view-transition-scope:all}
      .kslp-task-card{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:12px;background:var(--ks-card,#fff);border:1px solid rgba(15,23,42,.09);box-shadow:0 4px 14px rgba(15,23,42,.04);transform-style:preserve-3d;backface-visibility:hidden;transform-origin:50% 50%;transition:transform 220ms ease-in,opacity 220ms ease-in}
      .kslp-task-card.is-live{border-color:rgba(16,185,129,.5);background:linear-gradient(135deg,rgba(16,185,129,.09),rgba(245,185,66,.05))}
      .kslp-task-card.is-waiting{border-color:rgba(245,158,11,.42);background:rgba(245,158,11,.06)}
      .kslp-task-card.is-paused{border-color:rgba(244,63,94,.38);background:rgba(244,63,94,.05)}
      .kslp-task-card.is-idle{border-color:rgba(59,130,246,.3);background:rgba(59,130,246,.04)}
      .kslp-task-card.is-flip-out{transform:rotateX(82deg) scale(.97);opacity:.18}
      .kslp-task-card.is-flip-in{animation:kslpFlipIn 360ms cubic-bezier(.22,1,.36,1) both}
      .kslp-task-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px}
      .kslp-task-badge{display:inline-flex;align-items:center;gap:6px;padding:2px 9px;border-radius:999px;font-size:10.5px;font-weight:800;letter-spacing:.02em;white-space:nowrap}
      .kslp-task-badge.is-live{background:rgba(16,185,129,.18);color:#047857}
      .kslp-task-badge.is-waiting{background:rgba(245,158,11,.2);color:#92400e}
      .kslp-task-badge.is-paused{background:rgba(244,63,94,.16);color:#be123c}
      .kslp-task-badge.is-idle{background:rgba(59,130,246,.14);color:#1d4ed8}
      .kslp-sdot{width:7px;height:7px;border-radius:50%;background:#94a3b8;flex-shrink:0}
      .kslp-sdot.is-live{background:#10b981;box-shadow:0 0 0 3px rgba(16,185,129,.22);animation:kslpPulse 1.5s infinite}
      .kslp-sdot.is-waiting{background:#f59e0b}
      .kslp-sdot.is-paused{background:#f43f5e}
      .kslp-sdot.is-idle{background:#3b82f6}
      .kslp-task-client{font-weight:700;color:var(--ks-text,#0f172a)}
      .kslp-task-meta{margin-left:auto}
      .kslp-task-body{display:flex;flex-direction:column;gap:3px;min-width:0}
      .kslp-task-title{font-size:14.5px;color:var(--ks-text,#0f172a);line-height:1.28}
      .kslp-task-detail{font-size:12.5px;color:var(--ks-text-soft,#334155);line-height:1.35}
      @media (prefers-reduced-motion: reduce){
        .kslp-task-card,.kslp-task-card.is-flip-out,.kslp-task-card.is-flip-in,.kslp-dot,.kslp-sdot,.kslp-bar{animation:none !important;transition:none !important;transform:none !important}
        ::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none !important}
      }
      @media (max-width:680px){.kslp-task-meta{margin-left:0}}
    `;
    document.head.appendChild(st);
  }

  function lpPaint(force = false) {
    if (!LP.mount?.isConnected) {
      lpSyncRotation(0);
      return;
    }
    const tasks = lpBuildActiveTasks();
    if (LP.taskIdx >= tasks.length) LP.taskIdx = 0;
    const task = tasks[LP.taskIdx];
    const sig = JSON.stringify([
      LP.loading,
      LP.error,
      LP.data?.running?.currentStep,
      LP.data?.running?.elapsedSec,
      LP.data?.running?.clientName,
      LP.data?.activeBots?.length,
      LP.data?.autoEnabled,
      LP.data?.pendingCount,
      LP.data?.doneTodayCount,
      LP.data?.lastCompleted?.finishedAt,
      LP.data?.recentTeamFeed?.length,
      LP.data?.checkedAt,
      task.key,
      LP.taskIdx,
      tasks.length,
      LP.prod?.on,
      LP.prod?.pending,
      LP.prod?.running,
      LP.prod?.browsers,
      LP.switching
    ]);
    lpSyncRotation(tasks.length);
    if (!force && sig === LP.sig) return;
    LP.sig = sig;

    const prevKey = LP.taskKey;
    const taskChanged = Boolean(prevKey && prevKey !== task.key);
    const curCard = LP.mount.querySelector('.kslp-task-card');
    const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (taskChanged && curCard && !reduceMotion) {
      if (LP.flipTimer) { clearTimeout(LP.flipTimer); LP.flipTimer = null; }
      LP.flipping = true;
      curCard.classList.remove('is-flip-in');
      curCard.classList.add('is-flip-out');
      const nextHtml = lpRender(task, LP.taskIdx, tasks.length);
      LP.flipTimer = setTimeout(() => {
        LP.flipTimer = null;
        if (!LP.mount?.isConnected) { LP.flipping = false; return; }
        LP.taskKey = task.key;
        LP.mount.innerHTML = nextHtml;
        const nextCard = LP.mount.querySelector('.kslp-task-card');
        if (nextCard) {
          nextCard.classList.add('is-flip-in');
          LP.flipTimer = setTimeout(() => {
            LP.flipTimer = null;
            nextCard.classList.remove('is-flip-in');
            LP.flipping = false;
          }, 380);
        } else {
          LP.flipping = false;
        }
      }, 210);
      return;
    }

    if (LP.flipTimer) { clearTimeout(LP.flipTimer); LP.flipTimer = null; LP.flipping = false; }
    LP.taskKey = task.key;
    LP.mount.innerHTML = lpRender(task, LP.taskIdx, tasks.length);
  }

  function initLiveProduction(el) {
    if (!LP.visBound) {
      LP.visBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          if (LP.timer) { clearTimeout(LP.timer); LP.timer = null; }
          if (LP.rotTimer) { clearInterval(LP.rotTimer); LP.rotTimer = null; }
          if (LP.flipTimer) { clearTimeout(LP.flipTimer); LP.flipTimer = null; LP.flipping = false; }
        } else if (document.getElementById('ksLiveProductionMount')) {
          lpLoad();
        }
      });
    }
    const target = el || document.getElementById('ksLiveProductionMount');
    if (!target) {
      if (LP.timer) { clearTimeout(LP.timer); LP.timer = null; }
      if (LP.rotTimer) { clearInterval(LP.rotTimer); LP.rotTimer = null; }
      if (LP.flipTimer) { clearTimeout(LP.flipTimer); LP.flipTimer = null; LP.flipping = false; }
      return;
    }
    injectStyles();
    injectLiveStyles();
    LP.mount = target;
    if (!target.dataset.lpBound) {
      target.dataset.lpBound = '1';
      target.addEventListener('click', (e) => {
        if (e.target.closest('[data-lp="reload"]')) { LP.fails = 0; lpLoad(); }
        else if (e.target.closest('[data-lp="prod-stop"]')) lpSwitchProduction(false);
        else if (e.target.closest('[data-lp="prod-start"]')) lpSwitchProduction(true);
        else if (e.target.closest('[data-lp="next-task"]')) {
          const list = lpBuildActiveTasks();
          if (list.length > 1) {
            LP.taskIdx = (LP.taskIdx + 1) % list.length;
            lpPaint(true);
          }
        }
      });
    }
    lpPaint(true);
    lpLoad();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { wireNotifsButton(); initLiveProduction(); });
  } else {
    wireNotifsButton();
    initLiveProduction();
  }

  window.KSControlCenter = { mount: mountControlPanel, reload: ccLoad };
  window.KSNotifsCenter = { open: openNotifs, render: renderNotifsDialog, refreshSummary: () => loadDailySummary(true) };
  window.KSSetterStats = { mount: mountSetterStats, reload: ssLoad };
  window.KSLiveProduction = { refresh: lpLoad, mount: initLiveProduction };
})();
