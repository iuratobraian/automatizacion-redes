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
    showToast: () => typeof showToast === 'function' ? showToast : undefined,
    overviewData: () => typeof overviewData !== 'undefined' ? overviewData : undefined
  };
  const g = (k) => { try { return G[k]?.(); } catch { return undefined; } };
  const toast = (m) => g('showToast')?.(m);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const usd = (n) => `US$ ${Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;
  const fdate = (iso) => { if (!iso) return '—'; const d = new Date(String(iso).length === 10 ? `${iso}T12:00:00` : iso); return isNaN(d) ? '—' : d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' }); };
  const monthName = (k) => { const [y, m] = String(k).split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'short' }).replace('.', ''); };

  const ST = {
    vencido: ['Vencido', 'background:rgba(251,113,133,.16);color:var(--ks-rose-text)'],
    por_verificar: ['Comprobante por revisar', 'background:rgba(56,189,248,.14);color:var(--ks-blue-text)'],
    rechazado: ['Comprobante rechazado', 'background:rgba(251,113,133,.12);color:var(--ks-rose-text)'],
    vence_pronto: ['Vence pronto', 'background:rgba(245,185,66,.16);color:var(--ks-gold-text)'],
    pendiente: ['Pendiente', 'background:rgba(148,163,184,.14);color:var(--ks-text-soft)'],
    al_dia: ['Al día', 'background:rgba(16,185,129,.14);color:var(--ks-green-text)'],
    sin_plan: ['Sin plan', 'background:rgba(148,163,184,.08);color:var(--ks-text-muted)']
  };
  const MOV = {
    approved: ['Aprobado', ST.al_dia[1]], paid: ['Pagado', ST.al_dia[1]], pending_verification: ['Por revisar', ST.por_verificar[1]],
    pending_payment: ['Esperando pago', ST.pendiente[1]], rejected: ['Rechazado', ST.vencido[1]]
  };
  const METHODS = { transfer: 'Transferencia', mercadopago: 'Mercado Pago', cash: 'Efectivo', card: 'Tarjeta', usdt: 'USDT', other: 'Otro' };
  const chip = (label, style) => `<span style="padding:4px 10px;border-radius:999px;font-size:12px;white-space:nowrap;${style}">${esc(label)}</span>`;
  const C = {
    card: 'padding:18px;border-radius:18px;background:rgba(var(--ks-ground-rgb),0.55);border:1px solid rgba(var(--ks-ink-rgb),0.1);display:flex;flex-direction:column;gap:12px;min-width:0',
    h2: "margin:0;font-family:'Playfair Display',serif;font-size:20px;color:var(--ks-gold-text)",
    btn: 'height:36px;padding:0 12px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-weight:600;font-size:13px;cursor:pointer',
    gold: 'height:36px;padding:0 12px;border-radius:10px;border:0;background:#f5b942;color:#040712;font-weight:700;font-size:13px;cursor:pointer',
    row: 'display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px;border-radius:12px;background:var(--ks-navy)'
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

  // ── Diseño «Agencia — Finanzas y Operación» (clases ksx-* de styles.css) ──
  const ic = (n, cls = '') => `<span class="material-symbols-outlined ksx-ic ${cls}" aria-hidden="true">${n}</span>`;
  const money = (n) => { const v = Number(n || 0); return v >= 1e6 ? `US$ ${(v / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 2 })}M` : v >= 1e4 ? `US$ ${(v / 1e3).toLocaleString('es-AR', { maximumFractionDigits: 1 })}k` : usd(v); };
  const pctOf = (a, b) => b > 0 ? Math.min(100, Math.round(a / b * 100)) : 0;
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const CAP_KEY = 'ks-agency-capacity';
  const capacity = () => { const v = parseInt(localStorage.getItem(CAP_KEY) || '', 10); return v > 0 ? v : 25; };

  function kpiCard(label, value, sub, opts = {}) {
    return `<article class="ksx-card ksx-kpi${opts.gold ? ' gold' : ''}${opts.attrs ? ' ksx-click' : ''}"${opts.attrs || ''}>
      <header class="ksx-between"><span class="ksx-label${opts.gold ? ' c-sec' : ''}">${label}</span>${ic(opts.icon, 'lg ' + (opts.iconTone || ''))}</header>
      <div class="ksx-kpi-val"><span class="ksx-display ${opts.tone || ''}">${value}</span><span class="ksx-body-sm ksx-kpi-sub ${opts.subTone || ''}">${sub}</span>${opts.attrs ? ic('chevron_right', 'ksx-kpi-go') : ''}</div></article>`;
  }
  function goalCard(icon, iconTone, label, title, pct, pctTone, barCls, foot, attrs = '') {
    return `<div class="ksx-card ksx-banner${attrs ? ' ksx-click' : ''}"${attrs}>
      <div class="ksx-between"><div style="min-width:0"><span class="ksx-label">${ic(icon, iconTone)}${label}</span><p class="ksx-title-lg">${title}</p></div><span class="ksx-display ${pctTone}">${pct}%</span></div>
      <div class="ksx-bar ${barCls}"><div style="width:${pct}%"></div></div>
      <div class="ksx-between c-var"><span class="ksx-body-sm">${foot}</span>${attrs ? ic('arrow_forward', 'ksx-hint-ic') : ''}</div></div>`;
  }

  // Fila de «Cobros y abonos»: comprobante enviado, vencido, por vencer, pendiente o al día
  function proofRow(m) {
    const key = `fin_${m.id}`;
    const img = safeImg(m.receiptImage), url = safeUrl(m.receiptUrl);
    if (img) receipts.set(key, img);
    const view = img ? `<button type="button" data-fa="receipt" data-key="${esc(key)}" data-title="${esc(m.businessName)}" class="ksx-act ghost">Ver comprobante</button>`
      : url ? `<a href="${esc(url)}" target="_blank" rel="noopener" class="ksx-act ghost">Ver archivo</a>` : '';
    return `<div class="ksx-row" style="cursor:default">
      <div class="ksx-row-l"><div class="ksx-round" style="width:44px;height:44px;background:var(--md-magenta-soft);border-color:color-mix(in srgb,var(--md-primary) 25%,transparent);color:var(--md-primary)">${ic('fact_check', 'lg')}</div>
        <div class="ksx-row-t"><div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap"><span class="ksx-pill soft">Comprobante enviado</span><span class="ksx-label">${usd(m.amountUSD)}</span></div>
          <p class="ksx-title-md" style="margin:0">${esc(m.businessName)}${m.igHandle ? ` · @${esc(String(m.igHandle).replace(/^@/, ''))}` : ''}</p>
          <p class="ksx-body-sm" style="margin:0">${esc(m.serviceTitle)} · ${esc(METHODS[m.method] || m.method || '—')} · ${fdate(m.createdAt)}${m.reference && m.reference !== 'Comprobante adjunto' ? ` · Ref: ${esc(m.reference)}` : ''}</p></div></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end">${view}
        <button type="button" data-fa="reject" data-src="${esc(m.sourceType)}" data-cid="${esc(m.clientId || '')}" data-id="${esc(m.id)}" class="ksx-act ghost">Rechazar</button>
        <button type="button" data-fa="approve" data-src="${esc(m.sourceType)}" data-cid="${esc(m.clientId || '')}" data-id="${esc(m.id)}" class="ksx-act pri">Confirmar OK</button></div></div>`;
  }
  const LOOK = {
    vencido: ['err', 'warning', (r) => `Vencido · hace ${plural(Math.abs(r.daysToDue || 0), 'día', 'días')}`],
    rechazado: ['err', 'block', () => 'Comprobante rechazado'],
    por_verificar: ['soft', 'fact_check', () => 'Comprobante por revisar'],
    vence_pronto: ['sec', 'schedule', (r) => r.daysToDue === 0 ? 'Vence hoy' : `Vence en ${plural(r.daysToDue, 'día', 'días')}`],
    pendiente: ['sec', 'schedule', () => 'Pendiente'],
    al_dia: ['ter', 'check_circle', () => 'Al día'],
    sin_plan: ['neu', 'remove_circle_outline', () => 'Sin plan']
  };
  function clientRow(r) {
    const [tone, icon, txt] = LOOK[r.status] || LOOK.pendiente;
    const phone = String(r.phone || '').replace(/\D/g, '');
    const wa = `https://wa.me/${phone}?text=${encodeURIComponent(`Hola! Te escribimos de Karen Studio: tu mensualidad${r.dueDate ? ` (vencimiento ${fdate(r.dueDate)})` : ''} de ${usd(r.amountUSD)} ${r.status === 'vencido' ? 'está vencida' : 'está pendiente'}. Cuando puedas, subí el comprobante en tu panel. ¡Gracias!`)}`;
    const roundStyle = { err: 'background:color-mix(in srgb,var(--md-error-ctr) 70%,transparent);border-color:color-mix(in srgb,var(--md-error) 40%,transparent);color:var(--md-error)', sec: 'background:color-mix(in srgb,var(--md-secondary-ctr) 70%,transparent);border-color:color-mix(in srgb,var(--md-secondary) 30%,transparent);color:var(--md-secondary)', ter: 'background:var(--md-tertiary-ctr);border-color:color-mix(in srgb,var(--md-tertiary) 30%,transparent);color:var(--md-tertiary)', soft: 'background:var(--md-magenta-soft);color:var(--md-primary)', neu: '' }[tone];
    const detail = r.status === 'al_dia' ? `${r.lastPaymentAt ? `Último pago el ${fdate(r.lastPaymentAt)}` : 'Sin pagos registrados'}${r.dueDate ? ` · próximo vencimiento ${fdate(r.dueDate)}` : ''}`
      : r.dueDate ? `${r.daysToDue < 0 ? 'Venció' : 'Vence'} el ${fdate(r.dueDate)} · último pago ${fdate(r.lastPaymentAt)}` : 'Sin vencimiento cargado';
    const nag = ['vencido', 'pendiente', 'vence_pronto', 'rechazado'].includes(r.status);
    const main = r.status === 'vencido' || r.status === 'rechazado'
      ? `<button type="button" data-fa="pay" data-cid="${esc(r.clientId)}" class="ksx-act pri">Registrar pago</button>`
      : `<button type="button" data-fa="pay" data-cid="${esc(r.clientId)}" class="ksx-act ghost">Registrar pago</button>`;
    return `<div class="ksx-row" style="cursor:default" data-billing-status="${r.status === 'al_dia' ? 'paid' : 'pending'}">
      <div class="ksx-row-l"><div class="ksx-round" style="width:44px;height:44px;${roundStyle}">${ic(icon, 'lg')}</div>
        <div class="ksx-row-t"><div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap"><span class="ksx-pill ${tone}">${txt(r)}</span><span class="ksx-label">${usd(r.amountUSD)}/mes</span></div>
          <p class="ksx-title-md" style="margin:0">${esc(r.businessName)}${r.igHandle ? ` · @${esc(String(r.igHandle).replace(/^@/, ''))}` : ''}</p>
          <p class="ksx-body-sm" style="margin:0">${detail}</p></div></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end">
        ${nag && phone ? `<a href="${esc(wa)}" target="_blank" rel="noopener noreferrer" class="ksx-act ghost">Recordar</a>` : ''}
        ${main}<button type="button" data-a="client" data-id="${esc(r.clientId)}" class="ksx-act ghost">Abrir</button></div></div>`;
  }

  // Columna derecha: lo que mantiene funcionando la agencia (datos reales de las conexiones)
  function infraCard() {
    const cs = g('overviewData')?.clients || [];
    const n = (f) => cs.filter(f).length;
    const online = Boolean(g('bridgeOnline'));
    const meta = n(c => c.metaInstagramConnected), comp = n(c => c.composioConnected), chrome = n(c => c.chromeProfile?.loggedInAt);
    const pill = (ok, okT, badT) => `<span class="ksx-pill ${ok ? 'ter' : 'err'}" style="flex:0 0 auto">${ok ? okT : badT}</span>`;
    const item = (icon, tone, title, sub, right) => `<li style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 16px;border-radius:16px;background:color-mix(in srgb,var(--md-surface-ctr) 60%,transparent);border:1px solid rgba(var(--md-on-surface-rgb),.1)">
      <div style="display:flex;align-items:center;gap:8px;min-width:0">${ic(icon, 'lg ' + tone)}<div class="ksx-row-t" style="gap:0"><span class="ksx-title-md">${title}</span><span class="ksx-body-sm">${sub}</span></div></div>${right}</li>`;
    return `<aside class="ksx-card" aria-label="Infraestructura y conexiones">
      <div class="ksx-between"><h2 class="ksx-h2">Infraestructura y conexiones</h2><span class="ksx-label c-ter">${plural(cs.length, 'cuenta', 'cuentas')}</span></div>
      <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px">
        ${item('api', 'c-sec', 'Meta API', 'Instagram, Facebook y DMs', `<span class="ksx-label" style="color:var(--md-on-surface)">${meta} conectada${meta === 1 ? '' : 's'}</span>`)}
        ${item('hub', 'c-pri', 'Composio', 'Publicación y mensajes por API', `<span class="ksx-label" style="color:var(--md-on-surface)">${comp} conectada${comp === 1 ? '' : 's'}</span>`)}
        ${item('travel_explore', 'c-ter', 'Perfiles de Chrome', 'Historias, stickers y respaldo', `<span class="ksx-label" style="color:var(--md-on-surface)">${chrome} con sesión</span>`)}
        ${item('cloud', 'c-ter', 'Nube (Vercel)', 'Portal del cliente y avisos', pill(!S.error, 'Online', 'Con errores'))}
        ${item('desktop_windows', 'c-ter', 'Puente PC local', 'Render de reels, Chrome y bots', pill(online, 'Online', 'Apagada'))}
      </ul>
      <div class="ksx-between" style="padding-top:8px;border-top:1px solid rgba(var(--md-on-surface-rgb),.1);flex-wrap:wrap">
        <a href="/soporte?tab=admin" class="ksx-act ghost" style="gap:4px">${ic('support_agent', 'c-sec')}Soporte y reclamos</a>
        <a href="#" data-a="click" data-id="openGlobalConfigBtn" class="ksx-link">Editar planes y precios${ic('arrow_forward')}</a>
        <button type="button" data-fa="testAlert" class="ksx-act ghost" title="Manda un mensaje de prueba a tu Telegram desde la nube y la PC">${ic('notifications_active')}&nbsp;Probar aviso</button>
      </div></aside>`;
  }

  function render() {
    const d = S.data;
    const now = new Date();
    const mKey = d?.month || S.month;
    const [yy, mm] = String(mKey || '').split('-').map(Number);
    const isCur = yy === now.getFullYear() && mm === now.getMonth() + 1;
    const left = isCur ? new Date(yy, mm, 0).getDate() - now.getDate() : null;
    const cycle = mKey && mKey !== 'all' ? `Ciclo ${new Date(yy, mm - 1, 1).toLocaleDateString('es-AR', { month: 'long' })}${isCur ? ` · Cierra en ${plural(left, 'día', 'días')}` : ''}` : 'Todo el historial';
    const t = d?.totals;
    const issues = t ? t.overdueCount + t.toVerifyCount : 0;
    const hero = `<section class="ksx-hero">
      <div><h1>Salud de la agencia. <em>${!t ? 'Cargando…' : issues ? `${plural(issues, 'cobro', 'cobros')} por gestionar.` : 'Todo en orden.'}</em></h1>
        <p>Ingresos recurrentes, cobros del mes, comprobantes y capacidad operativa de Karen Studio.</p></div>
      <div class="ksx-tools">
        <span class="ksx-sync" style="background:color-mix(in srgb,var(--md-surface-lowest) 75%,transparent)">${ic('event', 'c-sec')}${esc(cycle)}</span>
        <label class="ksx-sync" style="cursor:pointer" title="Elegir mes">${ic('calendar_month')}<input type="month" data-fa-input="month" value="${esc(S.month === 'all' ? '' : S.month)}" aria-label="Mes" style="border:0;background:transparent;color:inherit;font:inherit;padding:0;height:auto;width:120px"></label>
        <button type="button" data-fa="reload" class="ksx-act ghost">${ic(S.loading ? 'hourglass_top' : 'refresh')}&nbsp;${S.loading ? 'Cargando…' : 'Actualizar'}</button>
        <button type="button" data-a="click" data-id="openGlobalConfigBtn" class="ksx-act ghost">${ic('tune', 'c-var')}&nbsp;Configuración global</button>
      </div></section>`;
    if (!d) return `<div style="display:flex;flex-direction:column;gap:32px">${hero}<div class="ksx-card"><span class="${S.error ? 'c-err' : 'ksx-body-sm'}">${S.error ? '❌ ' + esc(S.error) : 'Cargando cobros y altas…'}</span></div></div>`;
    const cap = capacity();
    const goals = `<section class="ksx-g2">
      ${goalCard('account_balance_wallet', 'c-ter', 'Meta de facturación mensual', `${usd(t.collectedMonthUSD)} de ${usd(t.mrrUSD)}`, pctOf(t.collectedMonthUSD, t.mrrUSD), 'c-ter', '', `${t.upToDateCount} de ${plural(t.activeClients, 'abono', 'abonos')} al día · ${usd(t.pendingUSD + t.overdueUSD)} por cobrar`)}
      ${goalCard('hub', 'c-sec', 'Capacidad operativa de cuentas', `${t.activeClients} de ${cap} marcas activas`, pctOf(t.activeClients, cap), 'c-sec', 'gold', `${plural(Math.max(0, cap - t.activeClients), 'cupo disponible', 'cupos disponibles')} · ${plural(t.newClientsMonth, 'alta', 'altas')} este mes · tocá para cambiar el tope`, ' role="button" tabindex="0" data-fa="capacity"')}
    </section>`;
    const kpiRow = `<section class="ksx-g4" aria-label="Resumen">
      ${kpiCard('MRR mensual', money(t.mrrUSD), plural(t.activeClients, 'cliente con plan', 'clientes con plan'), { gold: true, tone: 'c-sec', icon: 'trending_up', iconTone: 'c-sec', subTone: 'c-ter', attrs: ' role="button" tabindex="0" data-fa="filterScroll" data-k="todos" aria-label="Ver todos los abonos del MRR mensual"' })}
      ${kpiCard('Cobrado este mes', money(t.collectedMonthUSD), `${plural(t.paymentsMonth, 'pago', 'pagos')} · ${t.upToDateCount} al día`, { icon: 'verified', iconTone: 'c-ter', subTone: 'c-ter', attrs: ' role="button" tabindex="0" data-fa="filterScroll" data-k="al_dia" aria-label="Ver clientes con abono al día"' })}
      ${kpiCard('Por cobrar / Vencido', money(t.pendingUSD + t.overdueUSD), `${plural(t.overdueCount, 'vencida', 'vencidas')} · ${t.dueSoonCount} en 5 días`, { tone: t.overdueCount ? 'c-err' : '', icon: 'receipt_long', iconTone: 'c-err', attrs: ' role="button" tabindex="0" data-fa="filterScroll" data-k="pendiente" aria-label="Ver cobros pendientes y vencidos"' })}
      ${kpiCard('Comprobantes por revisar', t.toVerifyCount, usd(t.toVerifyUSD), { tone: t.toVerifyCount ? 'c-pri' : '', icon: 'fact_check', iconTone: 'c-pri', attrs: ' role="button" tabindex="0" data-fa="filterScroll" data-k="pendiente" aria-label="Ver comprobantes por revisar"' })}
    </section>`;
    const filters = [['todos', 'Todos'], ['pendiente', 'Pendientes'], ['al_dia', 'Al día']];
    const pend = ['vencido', 'por_verificar', 'pendiente', 'vence_pronto', 'rechazado'];
    const match = (r) => S.filter === 'todos' || (S.filter === 'pendiente' ? pend.includes(r.status) : r.status === S.filter);
    const rows = d.clients.filter(match);
    const toManage = d.proofs.length + d.clients.filter(r => ['vencido', 'rechazado', 'vence_pronto'].includes(r.status)).length;
    const billing = `<div class="ksx-card">
      <div class="ksx-between" style="flex-wrap:wrap"><div style="display:flex;align-items:center;gap:8px"><h2 class="ksx-h2">Cobros y abonos</h2>${toManage ? `<span class="ksx-pill pri lg">${toManage} por gestionar</span>` : ''}</div>
        <div class="ksx-tools" style="gap:4px">${filters.map(([k, l]) => `<button type="button" data-fa="filter" data-k="${k}" class="ksx-chip${S.filter === k || (k === 'todos' && !filters.some(f => f[0] === S.filter)) ? ' on' : ''}" style="padding:4px 8px">${l}</button>`).join('')}</div></div>
      <div class="ksx-list">
        ${S.filter !== 'al_dia' ? d.proofs.map(proofRow).join('') : ''}
        ${rows.length ? rows.map(clientRow).join('') : (d.proofs.length && S.filter !== 'al_dia' ? '' : '<div class="ksx-row" style="cursor:default"><span class="ksx-body-sm">Ningún cliente en este estado.</span></div>')}
      </div>
      ${d.awaitingPayment.length ? `<p class="ksx-body-sm" style="margin:0">Pedidos sin comprobante todavía: ${d.awaitingPayment.map(m => esc(m.businessName)).join(', ')}</p>` : ''}
    </div>`;
    const altas = [...d.newClients.map(c => ({ at: c.createdAt, icon: 'person_add', html: `<b>${esc(c.businessName)}</b>${c.igHandle ? ` @${esc(c.igHandle)}` : ''} · plan ${usd(c.amountUSD)}/mes`, cid: c.clientId })),
      ...d.newOrders.map(o => ({ at: o.createdAt, icon: 'shopping_bag', html: `<b>${esc(o.businessName)}</b> · ${esc(o.serviceTitle)} · ${usd(o.amountUSD)} · ${esc((MOV[o.status] || [o.status])[0])}`, cid: o.clientId }))]
      .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    return `<div style="display:flex;flex-direction:column;gap:18px">
      ${hero}
      ${S.error ? `<div class="ksx-card"><span class="c-err">❌ ${esc(S.error)}</span></div>` : ''}
      ${goals}
      ${kpiRow}
      <section class="ksx-cols">${billing}${infraCard()}</section>
      <section class="ksx-cols">
        <div class="ksx-card"><div class="ksx-between" style="flex-wrap:wrap"><h2 class="ksx-h2">Historial de pagos</h2>
          <div class="ksx-tools" style="gap:4px">${[['todos', 'Todos'], ['approved', 'Aprobados'], ['pending_verification', 'Por revisar'], ['rejected', 'Rechazados']].map(([k, l]) => `<button type="button" data-fa="hist" data-k="${k}" class="ksx-chip${S.histStatus === k ? ' on' : ''}" style="padding:4px 8px">${l}</button>`).join('')}
            <button type="button" data-fa="histAll" class="ksx-chip${S.month === 'all' ? ' on' : ''}" style="padding:4px 8px">Todo el historial</button></div></div>
          <div class="ksx-list">${historyRows(d)}</div></div>
        <div class="ksx-card"><div class="ksx-between"><h2 class="ksx-h2">Altas y pedidos del mes</h2><span class="ksx-pill sec">${altas.length}</span></div>
          ${altas.length ? `<ul class="ksx-agenda">${altas.slice(0, 8).map(a => `<li ${a.cid ? `data-a="client" data-id="${esc(a.cid)}"` : ''}><div class="ksx-row-l" style="gap:12px">${ic(a.icon, 'c-sec')}<span class="ksx-body-sm" style="color:var(--md-on-surface)">${a.html}</span></div><span class="ksx-time" style="font-size:12px">${fdate(a.at)}</span></li>`).join('')}</ul>` : '<p class="ksx-body-sm" style="margin:0">Sin altas ni pedidos este mes.</p>'}
          ${bars(d.monthly)}</div>
      </section></div>`;
  }
  function historyRows(d) {
    const rows = (d.history || []).filter(m => S.month === 'all' || arDay(m.approvedAt || m.createdAt).slice(0, 7) === S.month)
      .filter(m => S.histStatus === 'todos' || m.status === S.histStatus || (S.histStatus === 'approved' && m.status === 'paid'));
    if (!rows.length) return `<p class="ksx-body-sm" style="margin:0;padding:8px 0">Sin movimientos en este período.</p>`;
    return rows.map(m => {
      const [label, style] = MOV[m.status] || [m.status, ST.pendiente[1]];
      return `<div class="ksx-row" style="cursor:default;padding:10px 0;justify-content:flex-start;flex-wrap:wrap;font-size:13px">
        <span style="color:var(--ks-text-muted);min-width:64px">${fdate(m.approvedAt || m.createdAt)}</span>
        <span style="flex:1 1 180px;min-width:0"><b>${esc(m.businessName)}</b> · ${esc(m.serviceTitle)}${m.registeredBy ? ' · <span style="color:var(--ks-text-muted)">cargado a mano</span>' : ''}${m.rejectionReason ? ` · <span style="color:var(--ks-rose-text)">${esc(m.rejectionReason)}</span>` : ''}</span>
        <span style="color:var(--ks-text-soft)">${esc(METHODS[m.method] || m.method || '—')}</span>
        <strong>${usd(m.amountUSD)}</strong>${chip(label, style)}</div>`;
    }).join('');
  }

  function bars(monthly) {
    const max = Math.max(1, ...monthly.map(m => m.collectedUSD));
    return `<div style="display:flex;align-items:flex-end;gap:10px;height:120px;padding-top:6px" aria-label="Cobrado por mes">
      ${monthly.map(m => `<div title="${esc(m.month)}: ${usd(m.collectedUSD)} · ${m.newClients} alta(s)" style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0">
        <span style="font-size:11px;color:var(--ks-text-soft)">${m.collectedUSD ? usd(m.collectedUSD).replace('US$ ', '$') : ''}</span>
        <div style="width:100%;max-width:44px;height:${Math.max(3, Math.round(m.collectedUSD / max * 80))}px;border-radius:8px 8px 3px 3px;background:${m.month === S.data.month ? 'linear-gradient(180deg,#f5b942,#e11d89)' : 'rgba(245,185,66,.35)'}"></div>
        <span style="font-size:11.5px;color:var(--ks-text-muted)">${esc(monthName(m.month))}</span></div>`).join('')}</div>`;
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
    d.style.cssText = 'max-width:440px;width:92vw;padding:20px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(245,185,66,.3);border-radius:16px';
    const today = new Date().toLocaleDateString('en-CA'); // fecha local (no UTC)
    d.innerHTML = `<form method="dialog" style="display:flex;flex-direction:column;gap:10px">
      <h3 style="margin:0;font-family:'Playfair Display',serif;color:var(--ks-gold-text)">💵 Registrar pago · ${esc(r.businessName)}</h3>
      <p style="margin:0;color:var(--ks-text-muted);font-size:13px">Para pagos que llegaron por fuera del portal (efectivo, transferencia por WhatsApp…). Queda aprobado y el cliente pasa a "Al día".</p>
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
    else if (a === 'filterScroll') { S.filter = el.dataset.k; paint(); setTimeout(() => S.mount?.querySelector('.ksx-cols')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40); }
    else if (a === 'hist') { S.histStatus = el.dataset.k; paint(); }
    else if (a === 'histAll') { S.month = S.month === 'all' ? (S.data?.month || '') : 'all'; paint(); }
    else if (a === 'approve') authorize(el, 'approve');
    else if (a === 'reject') authorize(el, 'reject');
    else if (a === 'pay') payDialog(el.dataset.cid);
    else if (a === 'receipt') openReceipt(el.dataset.key, el.dataset.title || '');
    else if (a === 'testAlert') testAlert();
    else if (a === 'capacity') {
      const ask = window.ksInAppQuestion?.({ title: 'Capacidad de la agencia', message: '¿Cuántas marcas pueden atender como máximo?', input: true, value: String(capacity()), confirmText: 'Guardar' }) ?? Promise.resolve(prompt('¿Cuántas marcas pueden atender como máximo?', String(capacity())));
      Promise.resolve(ask).then(v => { const n = parseInt(v, 10); if (n > 0 && n < 1000) { localStorage.setItem(CAP_KEY, String(n)); paint(); } });
    }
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
    if (!el.dataset.faBound) {
      el.dataset.faBound = '1';
      el.addEventListener('click', onClick);
      el.addEventListener('change', onChange);
      el.addEventListener('keydown', (e) => {
        if ((e.key !== 'Enter' && e.key !== ' ') || ['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
        const target = e.target.closest('[role="button"][data-fa]');
        if (target) { e.preventDefault(); onClick(e); }
      });
    }
    paint();
    load(false);
  }
  window.addEventListener('ks-new-notifications', () => { if (S.mount?.isConnected) load(true); });
  window.KSFinance = { mount, reload: () => load(true) };
  // Si la sección Agencia ya estaba dibujada antes de cargar este archivo
  if (document.getElementById('ksFinanceMount')) mount(document.getElementById('ksFinanceMount'));
})();
