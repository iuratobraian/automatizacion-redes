// Panel de control de la agencia: altas, pagos, comprobantes y estado de cobro.
// Lógica pura (sin servidor): la usan el puente local y la nube.

import crypto from 'crypto';

const DAY = 86_400_000;
const SOON_DAYS = 5;
const isoDay = (d) => new Date(d).toISOString().slice(0, 10);
// El negocio trabaja con la fecha de Argentina (UTC-3): a las 22 h todavía es "hoy".
const TZ = (typeof process !== 'undefined' && process.env?.AGENCY_TIMEZONE) || 'America/Argentina/Buenos_Aires';
let dayFmt = null;
export function localDay(d = Date.now()) {
  const date = new Date(d);
  if (isNaN(date)) return '';
  try {
    dayFmt ||= new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
    return dayFmt.format(date);
  } catch { return isoDay(date); }
}
const monthKey = (iso) => (iso ? localDay(iso) : '').slice(0, 7);
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n) => Math.round(num(n) * 100) / 100;

/** Suma meses a una fecha YYYY-MM-DD (31 ene + 1 mes = 28/29 feb). */
export function addMonths(day, months = 1) {
  const [y, m, d] = String(day).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return day;
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return isoDay(target);
}

/** Si el vencimiento ya pasó, lo lleva al próximo aniversario mensual (>= hoy). */
export function rollDueDate(dueDate, today) {
  if (!dueDate) return dueDate;
  let next = String(dueDate).slice(0, 10);
  for (let i = 0; i < 36 && next < today; i++) next = addMonths(next, 1);
  return next;
}

export function monthlyAmount(client) {
  return num(client?.billing?.amountDueUSD ?? client?.plan?.monthlyPriceUSD ?? 0);
}

const isApproved = (p) => p && (p.status === 'approved' || p.status === 'paid');
const isMonthly = (p) => !(p.type === 'service' || p.extraId || p.serviceId);

/**
 * Estado de cobro de un cliente, calculado (no depende de que alguien lo marque a mano):
 *  al_dia · por_verificar · pendiente · vence_pronto · vencido · rechazado · sin_plan
 */
export function clientBillingStatus(client, today = localDay()) {
  const b = client?.billing || {};
  const amount = monthlyAmount(client);
  const due = b.dueDate ? String(b.dueDate).slice(0, 10) : '';
  const payments = Array.isArray(b.payments) ? b.payments : [];
  const lastApproved = payments.filter(p => isApproved(p) && isMonthly(p))
    .sort((x, y) => String(y.approvedAt || y.createdAt || '').localeCompare(String(x.approvedAt || x.createdAt || '')))[0];
  // Un comprobante viejo (anterior al último pago aprobado) ya no cambia el estado
  const lastOkAt = String(lastApproved?.approvedAt || lastApproved?.createdAt || '');
  const pendingProof = payments.find(p => p.status === 'pending_verification' && isMonthly(p) && String(p.createdAt || '') > lastOkAt);
  const daysToDue = due ? Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY) : null;
  const paidAndCurrent = b.paymentStatus === 'paid' && (daysToDue === null || daysToDue >= 0);
  let status;
  if (!amount && !due) status = 'sin_plan';
  else if (pendingProof && !paidAndCurrent) status = 'por_verificar';
  else if (paidAndCurrent) status = 'al_dia';
  else if (daysToDue !== null && daysToDue < 0) status = 'vencido';
  else if (b.paymentStatus === 'overdue') status = 'vencido';
  else if (b.paymentStatus === 'rejected') status = 'rechazado';
  else if (daysToDue !== null && daysToDue <= SOON_DAYS) status = 'vence_pronto';
  else status = 'pendiente';
  return { status, amountUSD: amount, dueDate: due || null, daysToDue, pendingProofId: pendingProof?.id || null, lastPaymentAt: lastApproved?.approvedAt || b.lastPaymentAt || null };
}

function paymentEntry(c, p) {
  return {
    sourceType: 'client_payment', clientId: c.id, businessName: c.businessName || c.igHandle || 'Cliente',
    igHandle: c.igHandle || '', email: c.email || '', paymentId: p.id,
    id: p.id, type: p.type || 'monthly', serviceTitle: p.serviceTitle || 'Mensualidad', method: p.method || '',
    amountUSD: round2(p.amountUSD), reference: p.reference || '', notes: p.notes || '',
    hasReceipt: Boolean(p.receiptImage || p.receiptUrl), receiptImage: p.receiptImage || '', receiptUrl: p.receiptUrl || '',
    status: p.status || 'pending_verification', createdAt: p.createdAt || null,
    approvedAt: p.approvedAt || null, rejectedAt: p.rejectedAt || null, rejectionReason: p.rejectionReason || '',
    registeredBy: p.registeredBy || ''
  };
}

function orderEntry(q) {
  return {
    sourceType: 'quote_order', orderId: q.id, id: q.id, clientId: q.clientId || null,
    businessName: q.businessName || q.name || 'Pedido', igHandle: q.igHandle || '', email: q.email || '',
    type: q.billingType === 'monthly' ? 'monthly' : 'service', serviceTitle: q.serviceTitle || q.serviceId || 'Servicio',
    method: q.paymentMethod || '', amountUSD: round2(q.priceUSD), reference: q.reference || '', notes: q.notes || '',
    hasReceipt: Boolean(q.receiptImage), receiptImage: q.receiptImage || '', receiptUrl: '',
    status: q.status || 'pending_payment', createdAt: q.createdAt || null,
    approvedAt: q.approvedAt || null, rejectedAt: q.rejectedAt || null, rejectionReason: q.rejectionReason || ''
  };
}

/**
 * Todo lo que necesita el panel de control, a partir de la base de datos.
 * `month` = 'YYYY-MM' (por defecto el mes actual).
 */
export function computeAgencyControl(db, { now = Date.now(), month = '', includeReceipts = true } = {}) {
  const today = localDay(now);
  const curMonth = /^\d{4}-\d{2}$/.test(month) ? month : today.slice(0, 7);
  const clients = (db?.clients || []).filter(c => c && c.id);
  const deleted = new Set(db?.deletedClientIds || []);
  const live = clients.filter(c => !deleted.has(c.id) && isBillableClient(c));

  const movements = [];
  for (const c of live) for (const p of c.billing?.payments || []) if (p?.id) movements.push(paymentEntry(c, p));
  for (const q of db?.quotes || []) if (q?.id && q.serviceId) movements.push(orderEntry(q));
  const dateOf = (m) => m.approvedAt || m.createdAt || '';
  movements.sort((a, b) => String(dateOf(b)).localeCompare(String(dateOf(a))));

  const proofs = movements.filter(m => m.status === 'pending_verification');
  const awaitingPayment = movements.filter(m => m.status === 'pending_payment');
  const approved = movements.filter(m => isApproved(m));

  // Totales por mes (últimos 6) según la fecha de aprobación
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const [y, m] = curMonth.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    months.push(isoDay(d).slice(0, 7));
  }
  const byMonth = Object.fromEntries(months.map(k => [k, { month: k, collectedUSD: 0, payments: 0, newClients: 0 }]));
  for (const m of approved) {
    const k = monthKey(m.approvedAt || m.createdAt);
    if (byMonth[k]) { byMonth[k].collectedUSD = round2(byMonth[k].collectedUSD + m.amountUSD); byMonth[k].payments++; }
  }
  for (const c of live) { const k = monthKey(c.createdAt); if (byMonth[k]) byMonth[k].newClients++; }

  // Estado por cliente
  const rows = live.map(c => {
    const s = clientBillingStatus(c, today);
    return {
      clientId: c.id, businessName: c.businessName || c.name || 'Cliente', igHandle: c.igHandle || '', email: c.email || '',
      phone: c.phone || c.whatsapp || '', clientStatus: c.status || '', createdAt: c.createdAt || null,
      paymentMethod: c.billing?.paymentMethod || '', storedStatus: c.billing?.paymentStatus || 'pending', ...s
    };
  });
  const ORDER = { vencido: 0, por_verificar: 1, rechazado: 2, vence_pronto: 3, pendiente: 4, al_dia: 5, sin_plan: 6 };
  rows.sort((a, b) => (ORDER[a.status] - ORDER[b.status]) || String(a.dueDate || '9').localeCompare(String(b.dueDate || '9')));
  const count = (st) => rows.filter(r => r.status === st).length;
  const sumBy = (st) => round2(rows.filter(r => st.includes(r.status)).reduce((s, r) => s + r.amountUSD, 0));

  const newClients = live.filter(c => monthKey(c.createdAt) === curMonth)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .map(c => ({ clientId: c.id, businessName: c.businessName || c.name || 'Cliente', igHandle: c.igHandle || '', email: c.email || '', createdAt: c.createdAt, amountUSD: monthlyAmount(c), billingStatus: clientBillingStatus(c, today).status }));
  const newOrders = movements.filter(m => m.sourceType === 'quote_order' && monthKey(m.createdAt) === curMonth);

  const strip = (m) => includeReceipts ? m : { ...m, receiptImage: '' };
  const month0 = byMonth[curMonth] || { collectedUSD: 0, payments: 0, newClients: 0 };
  return {
    generatedAt: new Date(now).toISOString(),
    today,
    month: curMonth,
    totals: {
      collectedMonthUSD: month0.collectedUSD,
      paymentsMonth: month0.payments,
      mrrUSD: round2(rows.filter(r => r.status !== 'sin_plan').reduce((s, r) => s + r.amountUSD, 0)),
      toVerifyUSD: round2(proofs.reduce((s, m) => s + m.amountUSD, 0)),
      toVerifyCount: proofs.length,
      overdueUSD: sumBy(['vencido']),
      overdueCount: count('vencido'),
      pendingUSD: sumBy(['pendiente', 'vence_pronto', 'rechazado']),
      upToDateCount: count('al_dia'),
      dueSoonCount: count('vence_pronto'),
      newClientsMonth: newClients.length,
      newOrdersMonth: newOrders.length,
      activeClients: rows.filter(r => r.status !== 'sin_plan').length
    },
    statusCounts: Object.fromEntries(Object.keys(ORDER).map(k => [k, count(k)])),
    clients: rows,
    proofs: proofs.map(strip),
    awaitingPayment: awaitingPayment.map(strip),
    newClients,
    newOrders: newOrders.map(m => ({ ...m, receiptImage: '' })),
    history: movements.slice(0, 300).map(m => ({ ...m, receiptImage: '' })),
    monthly: months.map(k => byMonth[k])
  };
}

// Clientes de demo, archivados o dados de baja no cuentan en los cobros (mismo criterio que agency-insights)
export function isBillableClient(c) {
  return Boolean(c) && !c.isDemo && c.id !== 'cli_palermo_ba' && c.token !== 'tok_palermo_demo' && !['archived', 'cancelled', 'deleted'].includes(c.status);
}

/**
 * Une la cobranza de dos copias del mismo cliente (sync nube ↔ PC): los pagos se unen por id
 * (gana el estado más avanzado: aprobado/rechazado sobre "por revisar") y los datos de la
 * mensualidad salen de la copia con el movimiento de pago más reciente.
 */
export function mergeBilling(a, b) {
  if (!a || !b) return b || a;
  const rank = (p) => (p?.status === 'approved' || p?.status === 'paid' || p?.status === 'rejected') ? 2 : 1;
  const map = new Map();
  for (const p of [...(a.payments || []), ...(b.payments || [])]) {
    if (!p?.id) continue;
    const prev = map.get(p.id);
    if (!prev || rank(p) > rank(prev) || (rank(p) === rank(prev) && String(p.approvedAt || p.rejectedAt || '') >= String(prev.approvedAt || prev.rejectedAt || ''))) map.set(p.id, prev ? { ...prev, ...p } : p);
  }
  const lastMove = (x) => [x.lastPaymentAt, ...(x.payments || []).flatMap(p => [p.createdAt, p.approvedAt, p.rejectedAt])].filter(Boolean).sort().pop() || '';
  const base = lastMove(a) > lastMove(b) ? a : b;
  const payments = [...map.values()].sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
  return { ...base, payments };
}

/** Une pedidos/cotizaciones por id sin que una copia vieja devuelva un pedido aprobado a "por revisar". */
export function mergeQuotes(a = [], b = []) {
  // pendiente < aceptado < pagado/aprobado/rechazado
  const rank = (q) => ['paid', 'approved', 'rejected'].includes(q?.status) ? 2 : q?.status === 'accepted' ? 1 : 0;
  const map = new Map();
  for (const q of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!q?.id) continue;
    const prev = map.get(q.id);
    if (!prev) { map.set(q.id, q); continue; }
    map.set(q.id, rank(prev) > rank(q) ? { ...q, ...prev } : { ...prev, ...q });
  }
  return [...map.values()].sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
}

/**
 * Registra un pago hecho fuera del portal (efectivo, transferencia que llegó por WhatsApp…).
 * Queda aprobado, el cliente pasa a "al día" y el vencimiento avanza.
 */
export function registerManualPayment(client, input = {}, { now = Date.now(), by = 'admin' } = {}) {
  const amount = round2(input.amountUSD);
  if (!(amount > 0)) throw new Error('Ingresá un monto mayor a 0.');
  const today = localDay(now);
  const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(String(input.paidAt || '')) ? input.paidAt : today;
  const at = paidOn === today ? new Date(now).toISOString() : `${paidOn}T12:00:00.000Z`;
  const methods = new Set(['transfer', 'mercadopago', 'cash', 'card', 'usdt', 'other']);
  const method = methods.has(String(input.method || '').toLowerCase()) ? String(input.method).toLowerCase() : 'transfer';
  client.billing = client.billing || {};
  client.billing.payments = Array.isArray(client.billing.payments) ? client.billing.payments : [];
  const payment = {
    id: `pay_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    type: 'monthly', serviceTitle: String(input.concept || 'Mensualidad').slice(0, 120),
    method, amountUSD: amount, reference: String(input.reference || 'Registrado por el admin').slice(0, 160),
    notes: String(input.notes || '').slice(0, 300), status: 'approved', createdAt: at, approvedAt: at,
    registeredBy: by
  };
  client.billing.payments.unshift(payment);
  markMonthlyPaid(client, { now, advanceMonths: input.advanceMonths, at });
  client.billing.paymentMethod = method;
  return payment;
}

/** Descuento (%) por pagar varios meses juntos desde la web. Coincide con public/agency-assets/ks-offers.js. */
export const PREPAY_DISCOUNTS = Object.freeze({ 1: 0, 3: 5, 6: 10, 12: 15 });

/**
 * Pago adelantado de `months` meses de un monto mensual. Meses no ofrecidos → 1 mes.
 * Devuelve { months, discountPct, grossUSD, discountUSD, totalUSD } (enteros, como los precios de la web).
 */
export function prepayQuote(monthlyUSD, months) {
  const m = Object.hasOwn(PREPAY_DISCOUNTS, Number(months)) ? Number(months) : 1;
  const discountPct = PREPAY_DISCOUNTS[m];
  const grossUSD = Math.round(Math.max(0, num(monthlyUSD)) * m);
  const discountUSD = Math.round(grossUSD * discountPct / 100);
  return { months: m, discountPct, grossUSD, discountUSD, totalUSD: grossUSD - discountUSD };
}

/**
 * Primer pago de un plan contratado desde la web (billing.firstPaymentPending): el monto y los meses
 * los pone el servidor, no el navegador. null si ya no hay primer pago pendiente.
 */
export function firstPaymentTerms(client) {
  const b = client?.billing || {};
  if (!b.firstPaymentPending) return null;
  const months = Math.max(1, Math.min(12, Math.trunc(num(b.prepaidMonths)) || 1));
  return { months, amountUSD: num(b.firstPaymentUSD), advanceMonths: months - 1 };
}

/**
 * Aprueba una mensualidad. Si es el primer pago de un plan prepago, corre el vencimiento desde hoy
 * (no se pierden meses si la aprobación tarda) y aplica los meses adelantados una sola vez.
 */
export function approveMonthlyPayment(client, payment = {}, { now = Date.now(), at } = {}) {
  const first = Boolean(client?.billing?.firstPaymentPending);
  const advanceMonths = first ? Math.max(0, Math.min(11, Math.trunc(num(payment.advanceMonths)))) : 0;
  const b = markMonthlyPaid(client, { now, at, advanceMonths, restart: advanceMonths > 0 });
  if (first) b.firstPaymentPending = false;
  return b;
}

/**
 * Deja la mensualidad como pagada. Si el vencimiento ya pasó lo lleva al próximo mes;
 * `advanceMonths` (0-12) lo corre además esa cantidad de meses (pago por adelantado).
 */
export function markMonthlyPaid(client, { now = Date.now(), advanceMonths = 0, at, restart = false } = {}) {
  const today = localDay(now);
  client.billing = client.billing || {};
  const b = client.billing;
  b.paymentStatus = 'paid';
  b.lastPaymentAt = at || new Date(now).toISOString();
  const base = b.dueDate || addMonths(today, 1);
  // restart: el período pago arranca hoy (primer pago de un plan prepago)
  let due = restart ? addMonths(today, 1) : rollDueDate(base, today);
  const extra = Math.max(0, Math.min(12, Math.trunc(num(advanceMonths))));
  if (extra) due = addMonths(due, extra);
  b.dueDate = due;
  b.nextBillingDate = due;
  if (client.status === 'pending_setup' || client.status === 'suspended') client.status = 'active';
  return b;
}
