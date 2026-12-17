// Avisos de altas/pagos (admin + Telegram) y panel de control de cobros.
// Incluye el flujo real de la nube: alta de prueba → notificación en el admin + Telegram.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  notifyAdmin, buildAdminNotification, mergeNotificationLists, mergeListById, sendTelegramAlert
} from '../karen-agency-vercel/api/_shared/agency-alerts.mjs';
import {
  computeAgencyControl, clientBillingStatus, registerManualPayment, markMonthlyPaid, addMonths, rollDueDate, localDay,
  mergeBilling, mergeQuotes
} from '../karen-agency-vercel/api/_shared/agency-finance.mjs';

test('catálogo: planes de panel ocultos por defecto, coherencia y guardado', async () => {
  const { isServiceVisible, applyCatalogUpdate, pricingCoherence, publicServices } = await import('../karen-agency-vercel/api/_shared/agency-catalog.mjs');
  assert.equal(isServiceVisible('saas_agency', {}), false);
  assert.equal(isServiceVisible('srv_landingpage', {}), true);
  assert.equal(isServiceVisible('saas_agency', { serviceVisibility: { saas_agency: true } }), true);
  const old = [{ id: 'saas_solo', title: 'Personal', priceUSD: 9 }, { id: 'saas_agency', title: 'Agencia', priceUSD: 69 }];
  const bad = pricingCoherence(old, 330);
  assert.ok(bad.issues.length >= 2, 'US$ 69 por 10 cuentas tiene que marcarse como incoherente');
  const good = pricingCoherence([{ id: 'saas_solo', title: 'P', priceUSD: 49 }, { id: 'saas_creator', title: 'C', priceUSD: 129 }, { id: 'saas_studio', title: 'E', priceUSD: 219 }, { id: 'saas_agency', title: 'A', priceUSD: 429 }], 330);
  assert.deepEqual(good.issues, []);
  const { patch, errors } = applyCatalogUpdate({ serviceOverrides: { srv_x: { priceUSD: 10 } } }, { services: { srv_x: { priceUSD: '25', visible: false }, nope: { priceUSD: 1 } } }, ['srv_x']);
  assert.deepEqual(errors, []);
  assert.equal(patch.servicePrices.srv_x, 25);
  assert.equal(patch.serviceOverrides.srv_x.priceUSD, 25);
  assert.equal(patch.serviceVisibility.srv_x, false);
  assert.ok(!('nope' in patch.servicePrices));
  assert.equal(applyCatalogUpdate({}, { services: { srv_x: { priceUSD: -3 } } }, ['srv_x']).errors.length, 1);
  assert.deepEqual(publicServices([{ id: 'saas_solo' }, { id: 'srv_a' }], {}).map(s => s.id), ['srv_a']);
});

test('sync: un comprobante nuevo no se pierde y lo aprobado no vuelve a "por revisar"', () => {
  const pc = { paymentStatus: 'paid', lastPaymentAt: '2026-12-10T10:00:00Z', payments: [{ id: 'p1', status: 'approved', approvedAt: '2026-12-10T10:00:00Z', createdAt: '2026-12-09T10:00:00Z' }] };
  const cloud = { paymentStatus: 'pending_verification', payments: [{ id: 'p1', status: 'pending_verification', createdAt: '2026-12-09T10:00:00Z' }, { id: 'p2', status: 'pending_verification', createdAt: '2026-12-16T10:00:00Z' }] };
  const m = mergeBilling(pc, cloud);
  assert.deepEqual(m.payments.map(p => `${p.id}:${p.status}`), ['p2:pending_verification', 'p1:approved']);
  assert.equal(m.paymentStatus, 'pending_verification'); // la copia con el movimiento más reciente (p2)
  const q = mergeQuotes([{ id: 'o1', status: 'paid', approvedAt: 'x' }], [{ id: 'o1', status: 'pending_verification' }, { id: 'o2', status: 'pending_payment' }]);
  assert.equal(q.find(x => x.id === 'o1').status, 'paid');
  assert.equal(q.length, 2);
});

test('estado: comprobante viejo no pisa un pago aprobado; demo no cuenta', () => {
  const c = { id: 'c', billing: { amountDueUSD: 50, dueDate: '2027-01-10', paymentStatus: 'paid', payments: [
    { id: 'old', status: 'pending_verification', createdAt: '2026-12-01T10:00:00Z' },
    { id: 'ok', status: 'approved', approvedAt: '2026-12-16T10:00:00Z', createdAt: '2026-12-16T09:00:00Z' }] } };
  assert.equal(clientBillingStatus(c, '2026-12-17').status, 'al_dia');
  const ctl = computeAgencyControl({ clients: [c, { id: 'cli_palermo_ba', plan: { monthlyPriceUSD: 549 }, billing: {} }, { id: 'z', status: 'archived', billing: { amountDueUSD: 9 } }] }, { now: NOW });
  assert.equal(ctl.clients.length, 1);
  assert.equal(ctl.totals.mrrUSD, 50);
});

const ENV = { TELEGRAM_BOT_TOKEN: '123:abc', TELEGRAM_CHAT_ID: '999' };
function fakeFetch() {
  const calls = [];
  const fn = async (url, opts) => { calls.push({ url: String(url), body: JSON.parse(opts.body) }); return { ok: true, text: async () => '' }; };
  fn.calls = calls;
  return fn;
}

test('alta nueva: notificación en el admin + Telegram con el nombre del negocio', async () => {
  const db = { notifications: [] };
  const fetchImpl = fakeFetch();
  const { notification, phone } = notifyAdmin(db, { clientId: 'cli_1', clientName: 'Pizzería Sol', type: 'new_client', message: 'Aceptó US$ 120/mes' }, { env: ENV, fetchImpl });
  assert.equal(db.notifications.length, 1);
  assert.equal(db.notifications[0], notification);
  assert.equal(notification.read, false);
  assert.ok(notification.id && notification.createdAt);
  const r = await phone;
  assert.equal(r.ok, true);
  assert.equal(fetchImpl.calls.length, 1);
  assert.match(fetchImpl.calls[0].url, /api\.telegram\.org\/bot123:abc\/sendMessage$/);
  assert.equal(fetchImpl.calls[0].body.chat_id, '999');
  assert.match(fetchImpl.calls[0].body.text, /Nueva alta · Pizzería Sol/);
});

test('comprobante y pedidos avisan al celular; avisos comunes no', async () => {
  const fetchImpl = fakeFetch();
  const db = {};
  await notifyAdmin(db, { type: 'payment_proof', clientName: 'A', message: 'x' }, { env: ENV, fetchImpl }).phone;
  await notifyAdmin(db, { type: 'one_time_order', clientName: 'B', message: 'y' }, { env: ENV, fetchImpl }).phone;
  await notifyAdmin(db, { type: 'upload', clientName: 'C', message: 'z' }, { env: ENV, fetchImpl }).phone;
  await notifyAdmin(db, { type: 'payment_registered', telegram: false, message: 'w' }, { env: ENV, fetchImpl }).phone;
  assert.equal(db.notifications.length, 4);
  assert.equal(fetchImpl.calls.length, 2);
  assert.ok(!('telegram' in db.notifications[0]));
});

test('sin TELEGRAM_* no intenta mandar y no falla', async () => {
  const fetchImpl = fakeFetch();
  const r = await sendTelegramAlert('hola', { env: {}, fetchImpl });
  assert.deepEqual(r, { ok: false, skipped: true });
  assert.equal(fetchImpl.calls.length, 0);
  const bad = await sendTelegramAlert('hola', { env: ENV, fetchImpl: async () => { throw new Error('sin red'); } });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /sin red/);
});

test('firma vieja posicional (type, title, message) ya no deja avisos vacíos', () => {
  const n = buildAdminNotification('support_ticket', '🛟 Nuevo reclamo', 'Juan: no anda');
  assert.equal(n.type, 'support_ticket');
  assert.equal(n.message, '🛟 Nuevo reclamo · Juan: no anda');
});

test('sync: unir listas no pierde avisos ni pedidos de ningún lado', () => {
  const cloud = [{ id: 'n1', createdAt: '2026-12-17T10:00:00Z', read: false }, { id: 'n2', createdAt: '2026-12-17T11:00:00Z', read: false }];
  const pc = [{ id: 'n1', createdAt: '2026-12-17T10:00:00Z', read: true }, { id: 'n3', createdAt: '2026-12-16T09:00:00Z' }];
  const merged = mergeNotificationLists(cloud, pc);
  assert.deepEqual(merged.map(n => n.id), ['n2', 'n1', 'n3']);
  assert.equal(merged.find(n => n.id === 'n1').read, true);
  assert.deepEqual(mergeListById([{ id: 'q1', a: 1 }], [{ id: 'q2' }]).map(q => q.id).sort(), ['q1', 'q2']);
});

test('fechas: a las 22:30 de Argentina todavía es el mismo día (no UTC)', () => {
  assert.equal(localDay('2026-12-18T01:30:00Z'), '2026-12-17');
  const c = { billing: { amountDueUSD: 10, dueDate: '2026-12-17', paymentStatus: 'pending', payments: [] } };
  const ctl = computeAgencyControl({ clients: [{ id: 'x', ...c }] }, { now: Date.parse('2026-12-18T01:30:00Z') });
  assert.equal(ctl.today, '2026-12-17');
  assert.equal(ctl.clients[0].status, 'vence_pronto');
});

test('fechas: sumar meses respeta fin de mes y el vencimiento pasado se corre al próximo', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-12-17', 1), '2027-01-17');
  assert.equal(rollDueDate('2026-10-05', '2026-12-17'), '2027-01-05');
  assert.equal(rollDueDate('2026-12-20', '2026-12-17'), '2026-12-20');
});

const NOW = Date.parse('2026-12-17T15:00:00Z');
function sampleDb() {
  return {
    clients: [
      { id: 'c_ok', businessName: 'Al Día SA', createdAt: '2026-11-01T10:00:00Z', plan: { monthlyPriceUSD: 100 }, billing: { amountDueUSD: 100, dueDate: '2027-01-01', paymentStatus: 'paid', payments: [{ id: 'p1', amountUSD: 100, status: 'approved', createdAt: '2026-12-02T10:00:00Z', approvedAt: '2026-12-02T12:00:00Z' }] } },
      { id: 'c_late', businessName: 'Vencido SRL', createdAt: '2026-09-01T10:00:00Z', billing: { amountDueUSD: 80, dueDate: '2026-12-10', paymentStatus: 'pending', payments: [] } },
      { id: 'c_proof', businessName: 'Comprobante', createdAt: '2026-12-15T10:00:00Z', billing: { amountDueUSD: 60, dueDate: '2027-01-14', paymentStatus: 'pending_verification', payments: [{ id: 'p2', amountUSD: 60, status: 'pending_verification', receiptImage: 'data:image/png;base64,AAA', createdAt: '2026-12-16T10:00:00Z' }] } },
      { id: 'c_soon', businessName: 'Vence Pronto', createdAt: '2026-10-20T10:00:00Z', billing: { amountDueUSD: 50, dueDate: '2026-12-20', paymentStatus: 'pending', payments: [] } }
    ],
    quotes: [{ id: 'o1', serviceId: 'srv_web', serviceTitle: 'Landing', priceUSD: 300, billingType: 'one_time', businessName: 'Nuevo Pedido', status: 'pending_verification', receiptImage: 'data:image/png;base64,BBB', createdAt: '2026-12-16T18:00:00Z' }]
  };
}

test('estado de cobro por cliente se calcula solo', () => {
  const db = sampleDb();
  const today = '2026-12-17';
  assert.equal(clientBillingStatus(db.clients[0], today).status, 'al_dia');
  assert.equal(clientBillingStatus(db.clients[1], today).status, 'vencido');
  assert.equal(clientBillingStatus(db.clients[2], today).status, 'por_verificar');
  assert.equal(clientBillingStatus(db.clients[3], today).status, 'vence_pronto');
});

test('panel de control: totales del mes, comprobantes, altas e historial', () => {
  const c = computeAgencyControl(sampleDb(), { now: NOW });
  assert.equal(c.month, '2026-12');
  assert.equal(c.totals.collectedMonthUSD, 100);
  assert.equal(c.totals.toVerifyCount, 2);
  assert.equal(c.totals.toVerifyUSD, 360);
  assert.equal(c.totals.overdueCount, 1);
  assert.equal(c.totals.overdueUSD, 80);
  assert.equal(c.totals.mrrUSD, 290);
  assert.equal(c.totals.newClientsMonth, 1);
  assert.equal(c.totals.newOrdersMonth, 1);
  assert.equal(c.clients[0].status, 'vencido');
  assert.ok(c.proofs.some(p => p.receiptImage.startsWith('data:')));
  assert.ok(c.history.every(h => h.receiptImage === ''));
  assert.equal(c.monthly.length, 6);
  assert.equal(c.monthly.at(-1).collectedUSD, 100);
});

test('registrar pago a mano deja al cliente al día y corre el vencimiento', () => {
  const db = sampleDb();
  const late = db.clients[1];
  const p = registerManualPayment(late, { amountUSD: 80, method: 'cash' }, { now: NOW });
  assert.equal(p.status, 'approved');
  assert.equal(late.billing.paymentStatus, 'paid');
  assert.equal(late.billing.dueDate, '2027-01-10');
  assert.equal(clientBillingStatus(late, '2026-12-17').status, 'al_dia');
  assert.throws(() => registerManualPayment(late, { amountUSD: 0 }), /monto/);
  const soon = db.clients[3];
  markMonthlyPaid(soon, { now: NOW, advanceMonths: 2 });
  assert.equal(soon.billing.dueDate, '2027-02-20');
});

test('nube: alta de prueba por /api/agency/quotes → aviso en el admin, Telegram y panel', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-alta-'));
  const saved = { ...process.env };
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'POSTGRES_URL', 'DATABASE_URL', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'VERCEL', 'NODE_ENV']) delete process.env[k];
  Object.assign(process.env, { KAREN_AGENCY_DB_FILE: path.join(tmp, 'db.json'), KAREN_DEMO_MODE: 'false', ADMIN_PASSWORD: 'clave-de-prueba-123', ADMIN_SESSION_SECRET: 'secreto-de-prueba-123456789', ...ENV });
  const realFetch = globalThis.fetch;
  const telegram = [];
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith('https://api.telegram.org/')) { telegram.push(JSON.parse(opts.body)); return { ok: true, text: async () => '' }; }
    return realFetch(url, opts);
  };
  const { default: app } = await import('../karen-agency-vercel/api/index.js');
  const server = app.listen(0);
  t.after(() => { server.close(); globalThis.fetch = realFetch; process.env = saved; fs.rmSync(tmp, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, body, token) => realFetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }).then(r => r.json());
  const get = (p, token) => realFetch(base + p, { headers: { authorization: `Bearer ${token}` } }).then(r => r.json());

  const alta = await post('/api/agency/quotes', { name: 'Ana', businessName: 'Café Prueba', email: 'ana@example.com', igHandle: 'cafeprueba', password: 'contraseña-larga-123', acceptImmediately: true, plan: { postsPerMonth: 12, reelsPerMonth: 4 } });
  assert.equal(alta.success, true, alta.error);
  assert.equal(telegram.length, 1, 'tiene que salir el aviso de Telegram del alta');
  assert.equal(telegram[0].chat_id, '999');
  assert.match(telegram[0].text, /Nueva alta · Café Prueba/);

  const login = await post('/api/agency/admin/login', { password: 'clave-de-prueba-123' });
  assert.equal(login.success, true, login.error);
  const notifs = await get('/api/agency/admin/notifications', login.token);
  assert.equal(notifs.success, true);
  assert.ok(notifs.notifications.some(n => n.type === 'new_client' && n.clientName === 'Café Prueba' && !n.read));
  assert.ok(notifs.unreadCount >= 1);

  // Comprobante del cliente → aviso; el admin lo ve en el panel y lo aprueba
  const proof = await realFetch(`${base}/api/agency/client/payment-proof`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${alta.token}` }, body: JSON.stringify({ method: 'transfer', reference: 'OP-1' }) }).then(r => r.json());
  assert.equal(proof.success, true, proof.error);
  assert.equal(telegram.length, 2);
  assert.match(telegram[1].text, /Comprobante recibido · Café Prueba/);
  let fin = await get('/api/agency/admin/finance', login.token);
  assert.equal(fin.success, true);
  assert.equal(fin.control.totals.newClientsMonth >= 1, true);
  const row = fin.control.clients.find(c => c.businessName === 'Café Prueba');
  assert.equal(row.status, 'por_verificar');
  const ok = await post('/api/agency/admin/payments/authorize', { sourceType: 'client_payment', clientId: row.clientId, paymentId: proof.payment.id, action: 'approve' }, login.token);
  assert.equal(ok.success, true, ok.error);
  fin = await get('/api/agency/admin/finance', login.token);
  assert.equal(fin.control.clients.find(c => c.clientId === row.clientId).status, 'al_dia');

  // Sync desde la PC sin el cliente nuevo: la nube no lo pierde ni pierde sus avisos
  const imp = await post('/api/agency/sync/import', { db: { clients: [], notifications: [{ id: 'pc_1', type: 'upload', message: 'desde la PC', createdAt: new Date().toISOString() }] } }, login.token);
  assert.equal(imp.success, true, imp.error);
  const after = await get('/api/agency/admin/notifications', login.token);
  assert.ok(after.notifications.some(n => n.type === 'new_client' && n.clientName === 'Café Prueba'));
  assert.ok(after.notifications.some(n => n.id === 'pc_1'));
  fin = await get('/api/agency/admin/finance', login.token);
  assert.ok(fin.control.clients.some(c => c.clientId === row.clientId));

  // Copia vieja del cliente (sin el pago) llega por sync: el pago aprobado sigue ahí
  const stale = { id: row.clientId, businessName: 'Café Prueba', billing: { paymentStatus: 'pending', payments: [] } };
  await post('/api/agency/sync/import', { db: { clients: [stale] } }, login.token);
  fin = await get('/api/agency/admin/finance', login.token);
  assert.equal(fin.control.clients.find(c => c.clientId === row.clientId).status, 'al_dia');
  assert.ok(fin.control.history.some(h => h.id === proof.payment.id && h.status === 'approved'));
  // Aprobar dos veces no corre el vencimiento
  const dueBefore = fin.control.clients.find(c => c.clientId === row.clientId).dueDate;
  const again = await post('/api/agency/admin/payments/authorize', { sourceType: 'client_payment', clientId: row.clientId, paymentId: proof.payment.id, action: 'approve' }, login.token);
  assert.equal(again.alreadyDone, true);

  // Servicios y precios: planes de panel ocultos en la web y sin pedidos posibles hasta activarlos
  const cat = await get('/api/agency/admin/catalog', login.token);
  assert.equal(cat.success, true);
  assert.equal(cat.typicalPlan.totalUSD, 330);
  assert.deepEqual(cat.coherence.issues, []);
  assert.equal(cat.services.find(s => s.id === 'saas_agency').visible, false);
  let site = await realFetch(`${base}/api/agency/site-config`).then(r => r.json());
  assert.ok(!site.services.some(s => s.id === 'saas_agency'));
  assert.ok(site.hiddenServiceIds.includes('saas_agency'));
  const blocked = await post('/api/agency/one-time-orders', { serviceId: 'saas_agency', businessName: 'X', email: 'x@example.com' });
  assert.equal(blocked.success, false);
  const put = await realFetch(`${base}/api/agency/admin/catalog`, { method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${login.token}` }, body: JSON.stringify({ services: { saas_agency: { visible: true, priceUSD: 500 } } }) }).then(r => r.json());
  assert.equal(put.success, true, put.error);
  site = await realFetch(`${base}/api/agency/site-config`).then(r => r.json());
  assert.equal(site.services.find(s => s.id === 'saas_agency').priceUSD, 500);
  fin = await get('/api/agency/admin/finance', login.token);
  assert.equal(fin.control.clients.find(c => c.clientId === row.clientId).dueDate, dueBefore);
});
