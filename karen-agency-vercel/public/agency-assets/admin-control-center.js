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

  async function ccLoad() {
    if (CC.loading) return;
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
        const b = e.target.closest('[data-cc]');
        if (!b) return;
        if (b.dataset.cc === 'reload') ccLoad();
        else if (b.dataset.cc === 'save') ccSave();
      });
      el.addEventListener('change', (e) => {
        const t = e.target;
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

  async function loadDailySummary(force = false) {
    if (NC.loadingSummary) return;
    NC.loadingSummary = true;
    renderNotifsDialog();
    try {
      NC.summary = await callLocalFirst(`/api/agency/admin/notifications/daily-summary${force ? '?force=1' : ''}`, {
        method: force ? 'POST' : 'GET',
        ...(force ? { body: JSON.stringify({ force: true }) } : {})
      });
    } catch (err) {
      NC.summary = { summary: 'No se pudo generar el resumen IA ahora mismo.', priorities: [], error: true };
    }
    NC.loadingSummary = false;
    renderNotifsDialog();
  }

  async function markRead(id = null) {
    try {
      await callLocalFirst('/api/agency/admin/notifications/read', {
        method: 'POST',
        body: JSON.stringify(id ? { id } : {})
      });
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
        <div class="ksnp-day">${bucket} (${buckets[b].length})</div>
        ${buckets[b].map(n => {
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
    renderNotifsDialog();
    const dlg = document.getElementById('notifsDialog');
    if (dlg && !dlg.open) dlg.showModal();
    if (!NC.summary && !NC.loadingSummary) loadDailySummary(false);
  }

  // Intercepta el botón de notificaciones y abre el resumen IA la primera vez del día
  function wireNotifsButton() {
    const btn = document.getElementById('notifsBtn');
    if (btn && !btn.dataset.ksnpWired) {
      btn.dataset.ksnpWired = '1';
      btn.onclick = openNotifs;
    }
    const today = todayKey();
    try {
      if (localStorage.getItem(SEEN_DAY_KEY) !== today) {
        setTimeout(() => {
          if (document.hidden || !g('getAdminToken')?.(false)) return;
          localStorage.setItem(SEEN_DAY_KEY, today);
          openNotifs();
        }, 2800);
      }
    } catch {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireNotifsButton);
  } else {
    wireNotifsButton();
  }

  window.KSControlCenter = { mount: mountControlPanel, reload: ccLoad };
  window.KSNotifsCenter = { open: openNotifs, render: renderNotifsDialog, refreshSummary: () => loadDailySummary(true) };
})();
