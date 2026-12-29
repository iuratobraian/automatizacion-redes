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
  const LP = { mount: null, data: null, loading: false, timer: null, error: '', fails: 0, sig: '', visBound: false };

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
      const [next, sched, sw] = await Promise.all([
        callLocalFirst('/api/agency/admin/production-live'),
        callLocalFirst('/api/agency/admin/automation-schedule').catch(() => LP.scheduleData || null),
        callLocalFirst('/api/agency/admin/production/switch').catch(() => LP.prod || null)
      ]);
      LP.data = next;
      if (sw && typeof sw.on === 'boolean') LP.prod = sw;
      if (sched?.schedule) LP.scheduleData = sched;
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

  function lpRender() {
    const d = LP.data;
    const running = d?.running || null;
    const isLive = Boolean(running);
    const isContent = isLive && /reel|carrusel|historia|produciendo/i.test(String(running.kind || ''));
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

    const last = d?.lastCompleted;
    const accounts = Array.isArray(d?.activeAccounts) && d.activeAccounts.length ? d.activeAccounts.join(' · ') : 'Sin cuentas asignadas';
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
      ${isLive ? `
        <div style="display:flex;flex-direction:column;gap:6px">
          <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:13px;color:var(--ks-text)">
            <span><strong>${esc(running.kind)}</strong> — ${esc(lpCleanStep(running.currentStep))}</span>
            <span class="kslp-meta">${esc(lpFmtElapsed(running.elapsedSec))} transcurridos</span>
          </div>
          <div class="kslp-bar-wrap"><div class="kslp-bar"></div></div>
        </div>
      ` : ''}
      ${d ? `
        <div class="kslp-grid">
          <div class="kslp-cell"><small>Cuentas automáticas</small><strong>${esc(accounts)}</strong></div>
          <div class="kslp-cell"><small>En cola ahora</small><strong>${d.pendingCount || 0} pieza(s)</strong></div>
          <div class="kslp-cell"><small>Terminadas hoy</small><strong style="color:var(--ks-green-text,#059669)">${d.doneTodayCount || 0}</strong></div>
          <div class="kslp-cell"><small>Aprobación automática</small><strong>${d.autoPublish ? `Activa (≥ ${d.autoApproveScore || 85}/100)` : 'Solo borrador'}</strong></div>
          <div class="kslp-cell"><small>Última entrega</small><strong>${last ? `${esc(last.clientName)} · ${esc(last.kind)} (${esc(lpFmtAgo(last.finishedAt))})` : 'Todavía sin entregas hoy'}</strong></div>
        </div>
      ` : ''}
      ${feed.length ? `<div class="kslp-feed">${feed.map(f => `<div class="kslp-feed-line">• ${esc(f.text)}</div>`).join('')}</div>` : ''}
      ${lpRenderSchedule()}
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

  function lpRenderSchedule() {
    const list = Array.isArray(LP.scheduleData?.schedule) ? LP.scheduleData.schedule : [];
    if (!list.length) return '';
    const activeCount = list.filter(s => s.activeNow && s.id !== 'continuous_api').length;
    const rows = list.map(s => {
      const isCont = s.id === 'continuous_api';
      const active = Boolean(s.activeNow) && !isCont;
      const badge = isCont
        ? `<span class="kslp-sbadge is-api">24 h · API</span>`
        : s.usesBrowser
          ? `<span class="kslp-sbadge is-browser">Navegador exclusivo</span>`
          : `<span class="kslp-sbadge is-api">Sin navegador</span>`;
      const stateDot = active
        ? `<span class="kslp-sdot is-now" title="En curso ahora"></span>`
        : isCont
          ? `<span class="kslp-sdot is-cont" title="Activo 24 h"></span>`
          : `<span class="kslp-sdot"></span>`;
      return `<div class="kslp-srow ${active ? 'is-now' : ''} ${isCont ? 'is-cont' : ''}" title="${esc(s.description || '')}">
        <div class="kslp-stime">${stateDot}<span>${esc(s.windowsLabel)}</span></div>
        <div class="kslp-slabel"><strong>${esc(s.label)}</strong>${active ? ' <span class="kslp-now-tag">EN CURSO</span>' : ''}</div>
        <div class="kslp-sright">${badge}</div>
      </div>`;
    }).join('');
    return `<div class="kslp-sched">
      <div class="kslp-sched-head">
        <strong>🗓️ Cronograma diario de automatización</strong>
        <span class="kslp-meta">Hora Argentina · ${activeCount ? `${activeCount} bloque(s) en curso ahora` : 'Sin choques de navegador'}</span>
      </div>
      <div class="kslp-slist">${rows}</div>
    </div>`;
  }

  function injectLiveStyles() {
    if (document.getElementById('ksLiveProdStyles')) return;
    const st = document.createElement('style');
    st.id = 'ksLiveProdStyles';
    st.textContent = `
      @keyframes kslpPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(1.22)}}
      @keyframes kslpBar{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}
      .kslp-card{padding:14px 18px;border-radius:18px;border:1px solid rgba(202,138,4,.28);background:var(--ks-card,#ffffff);box-shadow:0 8px 24px rgba(15,23,42,.05);display:flex;flex-direction:column;gap:10px;margin:0}
      .kslp-card.is-live{border-color:rgba(16,185,129,.48);box-shadow:0 8px 26px rgba(16,185,129,.12)}
      .kslp-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
      .kslp-dot{width:10px;height:10px;border-radius:50%;flex-shrink:0}
      .kslp-title{font-size:12.5px;font-weight:800;letter-spacing:.03em;color:var(--ks-text,#1e293b);margin-right:auto}
      .kslp-meta{font-size:11.5px;color:var(--ks-text-muted,#64748b);font-variant-numeric:tabular-nums}
      .kslp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:9px}
      .kslp-cell{padding:9px 12px;border-radius:12px;background:rgba(15,23,42,.03);border:1px solid rgba(15,23,42,.07)}
      .kslp-cell small{display:block;font-size:11px;color:var(--ks-text-muted,#64748b);margin-bottom:2px}
      .kslp-cell strong{font-size:13px;color:var(--ks-text,#0f172a);line-height:1.25}
      .kslp-bar-wrap{height:5px;border-radius:99px;background:rgba(15,23,42,.08);overflow:hidden}
      .kslp-bar{width:38%;height:100%;border-radius:99px;background:linear-gradient(90deg,#10b981,#f59e0b);animation:kslpBar 1.8s ease-in-out infinite}
      .kslp-feed{display:flex;flex-direction:column;gap:4px;padding:9px 12px;border-radius:11px;background:rgba(15,23,42,.025);border:1px solid rgba(15,23,42,.06);font-size:12px;color:var(--ks-text-soft,#334155)}
      .kslp-feed-line{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .kslp-sched{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:14px;background:rgba(15,23,42,.025);border:1px solid rgba(15,23,42,.08)}
      .kslp-sched-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12.5px;color:var(--ks-text,#0f172a)}
      .kslp-slist{display:flex;flex-direction:column;gap:5px}
      .kslp-srow{display:grid;grid-template-columns:minmax(145px,180px) 1fr auto;gap:8px 12px;align-items:center;padding:7px 10px;border-radius:10px;background:var(--ks-card,#fff);border:1px solid rgba(15,23,42,.07);font-size:12px}
      .kslp-srow.is-now{border-color:rgba(16,185,129,.55);background:rgba(16,185,129,.08)}
      .kslp-srow.is-cont{border-style:dashed;opacity:.92}
      .kslp-stime{display:flex;align-items:center;gap:7px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--ks-text,#0f172a);white-space:nowrap}
      .kslp-sdot{width:7px;height:7px;border-radius:50%;background:#94a3b8;flex-shrink:0}
      .kslp-sdot.is-now{background:#10b981;box-shadow:0 0 0 3px rgba(16,185,129,.22)}
      .kslp-sdot.is-cont{background:#3b82f6}
      .kslp-slabel{color:var(--ks-text,#0f172a);min-width:0;line-height:1.3}
      .kslp-now-tag{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;background:rgba(16,185,129,.18);color:#047857;font-size:10px;font-weight:800;letter-spacing:.03em;vertical-align:middle}
      .kslp-sbadge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:700;white-space:nowrap}
      .kslp-sbadge.is-browser{background:rgba(245,185,66,.18);color:#92400e}
      .kslp-sbadge.is-api{background:rgba(59,130,246,.14);color:#1d4ed8}
      @media (max-width:680px){.kslp-srow{grid-template-columns:1fr auto}.kslp-slabel{grid-column:1 / -1;order:3}}
    `;
    document.head.appendChild(st);
  }

  function lpPaint(force = false) {
    if (!LP.mount?.isConnected) return;
    const sig = JSON.stringify([LP.loading, LP.error, LP.data?.running?.currentStep, LP.data?.running?.elapsedSec, LP.data?.running?.clientName, LP.data?.autoEnabled, LP.data?.pendingCount, LP.data?.doneTodayCount, LP.data?.lastCompleted?.finishedAt, LP.data?.recentTeamFeed?.length, LP.data?.checkedAt, (LP.scheduleData?.schedule || []).map(s => s.activeNow).join(','), LP.prod?.on, LP.prod?.pending, LP.prod?.running, LP.prod?.browsers, LP.switching]);
    if (!force && sig === LP.sig) return;
    LP.sig = sig;
    LP.mount.innerHTML = lpRender();
  }

  function initLiveProduction(el) {
    if (!LP.visBound) {
      LP.visBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          if (LP.timer) { clearTimeout(LP.timer); LP.timer = null; }
        } else if (document.getElementById('ksLiveProductionMount')) {
          lpLoad();
        }
      });
    }
    const target = el || document.getElementById('ksLiveProductionMount');
    if (!target) {
      if (LP.timer) { clearTimeout(LP.timer); LP.timer = null; }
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
