// Panel de control de la agencia (Agencia → arriba de las tarjetas).
// Altas, pagos, comprobantes por revisar, estado de cobro por cliente, totales del mes e historial.
// Datos: GET /api/agency/admin/finance (puente y nube, lógica en api/shared/agency-finance.mjs).
(function () {
  'use strict';
  const G = {
    apiAdmin: () => typeof apiAdmin === 'function' ? apiAdmin : undefined,
    fetchAdminEndpoint: () => typeof fetchAdminEndpoint === 'function' ? fetchAdminEndpoint : undefined,
    getAdminToken: () => typeof getAdminToken === 'function' ? getAdminToken : undefined,
    bridgeOnline: () => typeof bridgeOnline !== 'undefined' ? bridgeOnline : false,
    bridge: () => typeof bridge === 'function' ? bridge : undefined,
    syncCloudAndBridge: () => typeof syncCloudAndBridge === 'function' ? syncCloudAndBridge : undefined,
    loadOverview: () => typeof loadOverview === 'function' ? loadOverview : undefined,
    showToast: () => typeof showToast === 'function' ? showToast : undefined
  };
  const g = (k) => { try { return G[k]?.(); } catch { return undefined; } };
  const toast = (m) => g('showToast')?.(m);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const usd = (n) => `US$ ${Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;
  const fdate = (iso) => { if (!iso) return '—'; const d = new Date(String(iso).length === 10 ? `${iso}T12:00:00` : iso); return isNaN(d) ? '—' : d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' }); };
  const monthName = (k) => { const [y, m] = String(k).split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'short' }).replace('.', ''); };

  const ST = {
    vencido: ['Vencido', 'background:rgba(251,113,133,.16);color:#fda4af'],
    por_verificar: ['Comprobante por revisar', 'background:rgba(56,189,248,.14);color:#7dd3fc'],
    rechazado: ['Comprobante rechazado', 'background:rgba(251,113,133,.12);color:#fecdd3'],
    vence_pronto: ['Vence pronto', 'background:rgba(245,185,66,.16);color:#fde68a'],
    pendiente: ['Pendiente', 'background:rgba(148,163,184,.14);color:#cbd5e1'],
    al_dia: ['Al día', 'background:rgba(16,185,129,.14);color:#6ee7b7'],
    sin_plan: ['Sin plan', 'background:rgba(148,163,184,.08);color:#94a3b8']
  };
  const MOV = {
    approved: ['Aprobado', ST.al_dia[1]], paid: ['Pagado', ST.al_dia[1]], pending_verification: ['Por revisar', ST.por_verificar[1]],
    pending_payment: ['Esperando pago', ST.pendiente[1]], rejected: ['Rechazado', ST.vencido[1]]
  };
  const METHODS = { transfer: 'Transferencia', mercadopago: 'Mercado Pago', cash: 'Efectivo', card: 'Tarjeta', usdt: 'USDT', other: 'Otro' };
  const chip = (label, style) => `<span style="padding:4px 10px;border-radius:999px;font-size:12px;white-space:nowrap;${style}">${esc(label)}</span>`;
  const C = {
    card: 'padding:18px;border-radius:18px;background:rgba(14,21,46,0.55);border:1px solid rgba(255,255,255,0.1);display:flex;flex-direction:column;gap:12px;min-width:0',
    h2: "margin:0;font-family:'Playfair Display',serif;font-size:20px;color:#fde68a",
    btn: 'height:36px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.14);background:#0b1228;color:#f8fafc;font-weight:600;font-size:13px;cursor:pointer',
    gold: 'height:36px;padding:0 12px;border-radius:10px;border:0;background:#f5b942;color:#040712;font-weight:700;font-size:13px;cursor:pointer',
    row: 'display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px;border-radius:12px;background:#090f24'
  };

  // Solo se muestran imágenes de comprobante con formato válido (evita HTML/CSS inyectado por un cliente)
  const SAFE_IMG = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;
  const safeImg = (v) => typeof v === 'string' && SAFE_IMG.test(v) ? v : '';
  const safeUrl = (v) => /^https:\/\//i.test(String(v || '')) ? String(v) : '';
  const receipts = new Map();
  const arDay = (iso) => { try { return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }); } catch { return String(iso || '').slice(0, 10); } };
  const S = { data: null, loadedAt: 0, loading: false, error: '', filter: 'todos', month: '', histStatus: 'todos', mount: null };

  async function load(force = false) {
    if (S.loading || (!force && S.data && Date.now() - S.loadedAt < 30000)) return;
    S.loading = true; S.error = ''; paint();
    try {
      // Con la PC encendida, primero se unen nube y PC para ver altas/comprobantes de los dos lados
      const sync = g('syncCloudAndBridge');
      if (g('bridgeOnline') && sync && location.origin !== g('bridge')?.()) { try { await sync(); } catch {} }
      const path = `/api/agency/admin/finance${S.month && S.month !== 'all' ? `?month=${encodeURIComponent(S.month)}` : ''}`;
      let res = null;
      try { res = await g('apiAdmin')(path); } catch {}
      // Puente con la versión vieja (sin esta ruta): se lee de la nube
      if (!res?.success) { try { res = (await g('fetchAdminEndpoint')('', path, {}, g('getAdminToken')(false)))?.data; } catch {} }
      if (!res?.success) throw new Error(res?.error || 'No se pudo leer el panel (¿actualizaste el puente?)');
      S.data = res.control; S.loadedAt = Date.now();
      if (!S.month) S.month = res.control.month;
    } catch (err) { S.error = err.message || String(err); }
    S.loading = false; paint();
  }

  function kpis(t) {
    const tile = (label, value, sub, color = '#f8fafc', filter = '') => `<div ${filter ? `data-fa="filter" data-k="${filter}" role="button" tabindex="0"` : ''} style="${C.card};gap:4px;cursor:${filter ? 'pointer' : 'default'}">
      <span style="color:#94a3b8;font-size:12.5px">${label}</span><strong style="font-size:24px;color:${color}">${value}</strong><span style="color:#94a3b8;font-size:12px">${sub}</span></div>`;
    return `<div class="ksd-g3" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px">
      ${tile('Cobrado este mes', usd(t.collectedMonthUSD), `${t.paymentsMonth} pago(s) aprobados`, '#6ee7b7')}
      ${tile('Comprobantes por revisar', t.toVerifyCount, usd(t.toVerifyUSD), t.toVerifyCount ? '#7dd3fc' : '#f8fafc', 'por_verificar')}
      ${tile('Vencidos', t.overdueCount, usd(t.overdueUSD), t.overdueCount ? '#fda4af' : '#f8fafc', 'vencido')}
      ${tile('Pendientes de cobro', usd(t.pendingUSD), `${t.dueSoonCount} vencen en 5 días`, '#fde68a', 'pendiente')}
      ${tile('Ingreso mensual (MRR)', usd(t.mrrUSD), `${t.activeClients} clientes con plan · ${t.upToDateCount} al día`)}
      ${tile('Altas del mes', t.newClientsMonth, `${t.newOrdersMonth} pedido(s) de servicios`, '#f5b942')}
    </div>`;
  }

  function proofCard(m) {
    const key = `fin_${m.id}`;
    const img = safeImg(m.receiptImage), url = safeUrl(m.receiptUrl);
    if (img) receipts.set(key, img);
    const thumb = img
      ? `<button type="button" data-fa="receipt" data-key="${esc(key)}" data-title="${esc(m.businessName)}" style="width:56px;height:56px;padding:0;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:#040712;overflow:hidden;cursor:zoom-in" aria-label="Ver comprobante"><img src="${esc(img)}" alt="" style="width:100%;height:100%;object-fit:cover"></button>`
      : url ? `<a href="${esc(url)}" target="_blank" rel="noopener" style="${C.btn};display:inline-flex;align-items:center;text-decoration:none">Ver archivo</a>`
        : `<span style="width:56px;height:56px;border-radius:10px;display:grid;place-items:center;background:#040712;color:#94a3b8;font-size:11px">sin foto</span>`;
    return `<div style="${C.row}">
      ${thumb}
      <div style="flex:1 1 220px;min-width:0"><strong>${esc(m.businessName)}</strong> ${m.igHandle ? `<span style="color:#94a3b8">@${esc(String(m.igHandle).replace(/^@/, ''))}</span>` : ''}
        <div style="color:#cbd5e1;font-size:13px;margin-top:3px">${esc(m.serviceTitle)} · <b>${usd(m.amountUSD)}</b> · ${esc(METHODS[m.method] || m.method || '—')} · ${fdate(m.createdAt)}</div>
        ${m.reference && m.reference !== 'Comprobante adjunto' ? `<div style="color:#94a3b8;font-size:12px">Ref: ${esc(m.reference)}</div>` : ''}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" data-fa="approve" data-src="${esc(m.sourceType)}" data-cid="${esc(m.clientId || '')}" data-id="${esc(m.id)}" style="${C.gold}">✅ Aprobar</button>
        <button type="button" data-fa="reject" data-src="${esc(m.sourceType)}" data-cid="${esc(m.clientId || '')}" data-id="${esc(m.id)}" style="${C.btn}">❌ Rechazar</button>
      </div></div>`;
  }

  function clientRow(r) {
    const [label, style] = ST[r.status] || ST.pendiente;
    const due = r.dueDate ? (r.daysToDue < 0 ? `venció hace ${Math.abs(r.daysToDue)} d` : r.daysToDue === 0 ? 'vence hoy' : `vence en ${r.daysToDue} d`) : 'sin vencimiento';
    const phone = String(r.phone || '').replace(/\D/g, '');
    const wa = `https://wa.me/${phone}?text=${encodeURIComponent(`Hola! Te escribimos de Karen Studio: tu mensualidad${r.dueDate ? ` (vencimiento ${fdate(r.dueDate)})` : ''} de ${usd(r.amountUSD)} ${r.status === 'vencido' ? 'está vencida' : 'está pendiente'}. Cuando puedas, mandanos el comprobante desde tu panel 🙌`)}`;
    return `<div style="${C.row}">
      <div style="flex:1 1 200px;min-width:0"><strong>${esc(r.businessName)}</strong> ${r.igHandle ? `<span style="color:#94a3b8">@${esc(String(r.igHandle).replace(/^@/, ''))}</span>` : ''}
        <div style="color:#94a3b8;font-size:12.5px;margin-top:2px">${usd(r.amountUSD)}/mes · ${fdate(r.dueDate)} (${due}) · último pago ${fdate(r.lastPaymentAt)}</div></div>
      ${chip(label, style)}
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" data-fa="pay" data-cid="${esc(r.clientId)}" style="${C.btn}">💵 Registrar pago</button>
        ${['vencido', 'pendiente', 'vence_pronto', 'rechazado'].includes(r.status) ? `<a href="${esc(wa)}" target="_blank" rel="noopener noreferrer" style="${C.btn};display:inline-flex;align-items:center;text-decoration:none">📲 Recordar</a>` : ''}
        <button type="button" data-a="client" data-id="${esc(r.clientId)}" style="${C.btn}">Abrir</button>
      </div></div>`;
  }

  function historyRows(d) {
    const rows = (d.history || []).filter(m => S.month === 'all' || arDay(m.approvedAt || m.createdAt).slice(0, 7) === S.month)
      .filter(m => S.histStatus === 'todos' || m.status === S.histStatus || (S.histStatus === 'approved' && m.status === 'paid'));
    if (!rows.length) return `<div style="color:#94a3b8;font-size:13px;padding:6px 2px">Sin movimientos en este período.</div>`;
    return rows.map(m => {
      const [label, style] = MOV[m.status] || [m.status, ST.pendiente[1]];
      return `<div style="${C.row};padding:10px 12px;font-size:13px">
        <span style="color:#94a3b8;min-width:64px">${fdate(m.approvedAt || m.createdAt)}</span>
        <span style="flex:1 1 180px;min-width:0"><b>${esc(m.businessName)}</b> · ${esc(m.serviceTitle)}${m.registeredBy ? ' · <span style="color:#94a3b8">cargado a mano</span>' : ''}${m.rejectionReason ? ` · <span style="color:#fda4af">${esc(m.rejectionReason)}</span>` : ''}</span>
        <span style="color:#cbd5e1">${esc(METHODS[m.method] || m.method || '—')}</span>
        <strong>${usd(m.amountUSD)}</strong>${chip(label, style)}</div>`;
    }).join('');
  }

  function bars(monthly) {
    const max = Math.max(1, ...monthly.map(m => m.collectedUSD));
    return `<div style="display:flex;align-items:flex-end;gap:10px;height:120px;padding-top:6px" aria-label="Cobrado por mes">
      ${monthly.map(m => `<div title="${esc(m.month)}: ${usd(m.collectedUSD)} · ${m.newClients} alta(s)" style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0">
        <span style="font-size:11px;color:#cbd5e1">${m.collectedUSD ? usd(m.collectedUSD).replace('US$ ', '$') : ''}</span>
        <div style="width:100%;max-width:44px;height:${Math.max(3, Math.round(m.collectedUSD / max * 80))}px;border-radius:8px 8px 3px 3px;background:${m.month === S.data.month ? 'linear-gradient(180deg,#f5b942,#e11d89)' : 'rgba(245,185,66,.35)'}"></div>
        <span style="font-size:11.5px;color:#94a3b8">${esc(monthName(m.month))}</span></div>`).join('')}</div>`;
  }

  function render() {
    const d = S.data;
    const head = `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">
      <h2 style="${C.h2};font-size:24px;margin-right:auto">💼 Panel de control</h2>
      <label style="color:#94a3b8;font-size:13px;display:flex;align-items:center;gap:6px">Mes <input type="month" data-fa-input="month" value="${esc(S.month)}" style="height:36px;border-radius:10px;padding:0 8px"></label>
      <button type="button" data-fa="reload" style="${C.btn}">${S.loading ? '⏳ Cargando…' : '↻ Actualizar'}</button>
      <button type="button" data-fa="testAlert" style="${C.btn}" title="Manda un mensaje de prueba a tu Telegram desde la nube y la PC">🔔 Probar aviso a Telegram</button></div>`;
    if (!d) return `<section aria-label="Panel de control" style="display:flex;flex-direction:column;gap:14px">${head}<div style="color:${S.error ? '#fda4af' : '#94a3b8'};font-size:14px">${S.error ? '❌ ' + esc(S.error) : 'Cargando cobros, altas y comprobantes…'}</div></section>`;
    const t = d.totals;
    const filters = [['todos', 'Todos'], ['vencido', 'Vencidos'], ['por_verificar', 'Por revisar'], ['pendiente', 'Pendientes'], ['al_dia', 'Al día']];
    const match = (r) => S.filter === 'todos' || r.status === S.filter || (S.filter === 'pendiente' && ['pendiente', 'vence_pronto', 'rechazado'].includes(r.status));
    const rows = d.clients.filter(match);
    const altas = [...d.newClients.map(c => ({ kind: 'alta', at: c.createdAt, html: `<b>${esc(c.businessName)}</b>${c.igHandle ? ` @${esc(c.igHandle)}` : ''} · plan ${usd(c.amountUSD)}/mes · ${chip((ST[c.billingStatus] || ST.pendiente)[0], (ST[c.billingStatus] || ST.pendiente)[1])}`, cid: c.clientId })),
      ...d.newOrders.map(o => ({ kind: 'pedido', at: o.createdAt, html: `<b>${esc(o.businessName)}</b> · ${esc(o.serviceTitle)} · ${usd(o.amountUSD)} · ${chip((MOV[o.status] || [o.status])[0], (MOV[o.status] || [0, ST.pendiente[1]])[1])}`, cid: o.clientId }))]
      .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    return `<section aria-label="Panel de control" style="display:flex;flex-direction:column;gap:16px">
      ${head}
      ${S.error ? `<div style="color:#fda4af;font-size:13px">❌ ${esc(S.error)}</div>` : ''}
      ${kpis(t)}
      <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start">
        <section style="${C.card};flex:1 1 460px">
          <h2 style="${C.h2}">🧾 Comprobantes por revisar · ${d.proofs.length}</h2>
          ${d.proofs.length ? d.proofs.map(proofCard).join('') : '<div style="color:#94a3b8;font-size:13px">No hay comprobantes esperando. ✨</div>'}
          ${d.awaitingPayment.length ? `<div style="color:#94a3b8;font-size:12.5px">Pedidos sin comprobante todavía: ${d.awaitingPayment.map(m => esc(m.businessName)).join(', ')}</div>` : ''}
        </section>
        <section style="${C.card};flex:1 1 360px">
          <h2 style="${C.h2}">🎉 Altas y pedidos del mes · ${altas.length}</h2>
          ${altas.length ? altas.slice(0, 12).map(a => `<div style="${C.row};font-size:13px"><span style="color:#94a3b8;min-width:64px">${fdate(a.at)}</span><span style="flex:1 1 180px;min-width:0">${a.kind === 'pedido' ? '🛒 ' : '👤 '}${a.html}</span>${a.cid ? `<button type="button" data-a="client" data-id="${esc(a.cid)}" style="${C.btn}">Abrir</button>` : ''}</div>`).join('') : '<div style="color:#94a3b8;font-size:13px">Todavía no hubo altas este mes.</div>'}
          ${bars(d.monthly)}
        </section>
      </div>
      <section style="${C.card}">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px"><h2 style="${C.h2};margin-right:auto">👥 Estado de cobro por cliente</h2>
          ${filters.map(([k, l]) => `<button type="button" data-fa="filter" data-k="${k}" style="${S.filter === k ? C.gold : C.btn}">${l}${k !== 'todos' ? ` · ${k === 'pendiente' ? (d.statusCounts.pendiente + d.statusCounts.vence_pronto + d.statusCounts.rechazado) : d.statusCounts[k]}` : ''}</button>`).join('')}</div>
        ${rows.length ? rows.map(clientRow).join('') : '<div style="color:#94a3b8;font-size:13px">Ningún cliente en este estado.</div>'}
      </section>
      <section style="${C.card}">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px"><h2 style="${C.h2};margin-right:auto">📜 Historial de pagos</h2>
          ${[['todos', 'Todos'], ['approved', 'Aprobados'], ['pending_verification', 'Por revisar'], ['rejected', 'Rechazados']].map(([k, l]) => `<button type="button" data-fa="hist" data-k="${k}" style="${S.histStatus === k ? C.gold : C.btn}">${l}</button>`).join('')}
          <button type="button" data-fa="histAll" style="${S.month === 'all' ? C.gold : C.btn}">Todo el historial</button></div>
        ${historyRows(d)}
      </section></section>`;
  }

  function paint() {
    if (!S.mount || !S.mount.isConnected) return;
    S.mount.innerHTML = render();
  }

  function payDialog(cid) {
    const r = S.data?.clients.find(x => x.clientId === cid);
    if (!r) return;
    const d = document.createElement('dialog');
    d.className = 'premium-dialog';
    d.style.cssText = 'max-width:440px;width:92vw;padding:20px;background:#0b1228;color:#f8fafc;border:1px solid rgba(245,185,66,.3);border-radius:16px';
    const today = new Date().toLocaleDateString('en-CA'); // fecha local (no UTC)
    d.innerHTML = `<form method="dialog" style="display:flex;flex-direction:column;gap:10px">
      <h3 style="margin:0;font-family:'Playfair Display',serif;color:#fde68a">💵 Registrar pago · ${esc(r.businessName)}</h3>
      <p style="margin:0;color:#94a3b8;font-size:13px">Para pagos que llegaron por fuera del portal (efectivo, transferencia por WhatsApp…). Queda aprobado y el cliente pasa a "Al día".</p>
      <label style="font-size:13px">Monto (US$)<input name="amountUSD" type="number" min="0.01" step="0.01" required value="${esc(r.amountUSD || '')}" style="width:100%"></label>
      <label style="font-size:13px">Medio<select name="method" style="width:100%">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}" ${k === (r.paymentMethod || 'transfer') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label style="font-size:13px">Fecha del pago<input name="paidAt" type="date" max="${today}" value="${today}" style="width:100%"></label>
      <label style="font-size:13px">Meses que paga por adelantado (además del actual)<input name="advanceMonths" type="number" min="0" max="12" value="0" style="width:100%"></label>
      <label style="font-size:13px">Referencia / nota<input name="reference" maxlength="160" placeholder="N° de operación, quién pagó…" style="width:100%"></label>
      <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" data-cancel style="${C.btn}">Cancelar</button><button type="submit" style="${C.gold}">Guardar pago</button></div></form>`;
    document.body.appendChild(d);
    d.querySelector('[data-cancel]').onclick = () => d.close('cancel');
    d.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('[type="submit"]');
      if (btn.disabled) return;
      btn.disabled = true; btn.textContent = 'Guardando…';
      const body = Object.fromEntries(new FormData(e.target).entries());
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${encodeURIComponent(cid)}/payments`, { method: 'POST', body: JSON.stringify(body) });
        if (!res?.success) throw new Error(res?.error || 'No se pudo guardar');
        d.close(); toast(`✅ Pago registrado. Próximo vencimiento: ${fdate(res.billing?.dueDate)}`);
        await afterChange();
      } catch (err) { btn.disabled = false; btn.textContent = 'Guardar pago'; toast('❌ ' + (err.message || err)); }
    };
    d.addEventListener('close', () => d.remove(), { once: true });
    d.showModal();
  }

  async function authorize(el, action) {
    let reason = '';
    if (action === 'reject') {
      reason = await (window.ksInAppQuestion?.({ title: 'Rechazar comprobante', message: 'Contale al cliente por qué (lo ve en su panel).', input: true, value: 'No pudimos verificar el pago', confirmText: 'Rechazar' }) ?? Promise.resolve('Comprobante no verificado'));
      if (reason === null) return;
    }
    const isOrder = el.dataset.src === 'quote_order';
    const body = isOrder ? { sourceType: 'quote_order', orderId: el.dataset.id, action } : { sourceType: 'client_payment', clientId: el.dataset.cid, paymentId: el.dataset.id, action, rejectionReason: reason };
    if (isOrder) body.rejectionReason = reason;
    el.disabled = true;
    try {
      const res = await g('apiAdmin')('/api/agency/admin/payments/authorize', { method: 'POST', body: JSON.stringify(body) });
      if (!res?.success) throw new Error(res?.error || 'No se pudo guardar');
      toast(action === 'approve' ? '✅ Pago aprobado: el cliente queda al día y se habilitan sus paneles' : 'Comprobante rechazado');
      await afterChange();
    } catch (err) { el.disabled = false; toast('❌ ' + (err.message || err)); }
  }

  async function afterChange() {
    await load(true);
    try { await g('loadOverview')?.(); } catch {}
  }

  async function testAlert() {
    const fetchAdmin = g('fetchAdminEndpoint'), tokenOf = g('getAdminToken');
    const out = [];
    try { const r = await fetchAdmin('', '/api/agency/admin/alerts/test', { method: 'POST' }, tokenOf(false)); out.push(`Nube: ${r.data?.success ? '✅ enviado' : '❌ ' + (r.data?.error || 'falló')}`); } catch (e) { out.push(`Nube: ❌ ${e.message}`); }
    const b = g('bridge');
    if (g('bridgeOnline') && b) {
      try { const r = await fetchAdmin(b(), '/api/agency/admin/alerts/test', { method: 'POST' }, tokenOf(true)); out.push(`PC: ${r.data?.success ? '✅ enviado' : '❌ ' + (r.data?.error || 'falló')}`); } catch (e) { out.push(`PC: ❌ ${e.message}`); }
    }
    toast(out.join(' · '));
  }

  function onClick(e) {
    const el = e.target.closest('[data-fa]');
    if (!el || !S.mount?.contains(el)) return;
    const a = el.dataset.fa;
    if (a === 'reload') load(true);
    else if (a === 'filter') { S.filter = el.dataset.k; paint(); }
    else if (a === 'hist') { S.histStatus = el.dataset.k; paint(); }
    else if (a === 'histAll') { S.month = S.month === 'all' ? (S.data?.month || '') : 'all'; paint(); }
    else if (a === 'approve') authorize(el, 'approve');
    else if (a === 'reject') authorize(el, 'reject');
    else if (a === 'pay') payDialog(el.dataset.cid);
    else if (a === 'receipt') openReceipt(el.dataset.key, el.dataset.title || '');
    else if (a === 'testAlert') testAlert();
  }
  function openReceipt(key, title) {
    const src = receipts.get(key), dlg = document.getElementById('receiptLightboxDialog'), im = document.getElementById('receiptLightboxImg');
    if (!src || !dlg || !im) return;
    const t = document.getElementById('receiptLightboxTitle');
    if (t) t.textContent = `Comprobante · ${title}`;
    im.src = src;
    dlg.showModal();
  }
  function onChange(e) {
    if (e.target?.dataset?.faInput !== 'month' || !S.mount?.contains(e.target)) return;
    S.month = e.target.value || '';
    load(true);
  }

  // admin-design.js llama a mount() cada vez que dibuja la sección Agencia
  function mount(el) {
    if (!el) return;
    S.mount = el;
    if (!el.dataset.faBound) { el.dataset.faBound = '1'; el.addEventListener('click', onClick); el.addEventListener('change', onChange); }
    paint();
    load(false);
  }
  window.addEventListener('ks-new-notifications', () => { if (S.mount?.isConnected) load(true); });
  window.KSFinance = { mount, reload: () => load(true) };
  // Si la sección Agencia ya estaba dibujada antes de cargar este archivo
  if (document.getElementById('ksFinanceMount')) mount(document.getElementById('ksFinanceMount'));
})();
