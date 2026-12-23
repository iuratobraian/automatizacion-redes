// Rutas del panel de control de la agencia en el puente local (mismas que la nube).
// Se montan después de requireAdmin, así que todas piden sesión de admin.
import {
  readAgencyDB, saveAgencyDB, addAdminNotification, unlockPanelsForService,
  getEffectiveServicesCatalog, getEffectivePricingConfig, calculateQuotePrice, ONE_TIME_SERVICES_CATALOG
} from './agency-manager.mjs';
import { applyCatalogUpdate, pricingCoherence, TYPICAL_PLAN } from './karen-agency-vercel/api/_shared/agency-catalog.mjs';
import { computeAgencyControl, registerManualPayment } from './karen-agency-vercel/api/_shared/agency-finance.mjs';
import { sendTelegramAlert } from './karen-agency-vercel/api/_shared/agency-alerts.mjs';
import { mountAdsRoutes } from './karen-agency-vercel/api/_shared/agency-ads-routes.mjs';

export function mountAgencyFinanceRoutes(app) {
  // Publicidad: mismas rutas que la nube (el análisis escrito con IA lo hace la nube)
  mountAdsRoutes(app, { readDB: readAgencyDB, saveDB: saveAgencyDB });

  app.get('/api/agency/admin/finance', (req, res) => {
    res.json({ success: true, control: computeAgencyControl(readAgencyDB(), { month: String(req.query.month || '') }) });
  });

  app.post('/api/agency/admin/clients/:id/payments', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    let payment;
    try { payment = registerManualPayment(client, req.body || {}); } catch (err) { return res.status(400).json({ success: false, error: err.message }); }
    unlockPanelsForService(client, 'monthly_plan');
    addAdminNotification(db, { clientId: client.id, clientName: client.businessName, type: 'payment_registered', telegram: false, read: true, message: `Pago registrado a mano: US$ ${payment.amountUSD} (${payment.method}). Próximo vencimiento: ${client.billing.dueDate}.` });
    saveAgencyDB(db);
    res.json({ success: true, payment, billing: client.billing });
  });

  // Servicios y precios: precio, visible en la web y chequeo de coherencia
  const catalogPayload = (db) => {
    const services = getEffectiveServicesCatalog(db);
    const pricingConfig = getEffectivePricingConfig(db);
    const typical = calculateQuotePrice(TYPICAL_PLAN, pricingConfig);
    return { services, pricingConfig, typicalPlan: { ...TYPICAL_PLAN, totalUSD: typical.totalUSD }, coherence: pricingCoherence(services, typical.totalUSD) };
  };
  app.get('/api/agency/admin/catalog', (req, res) => {
    res.json({ success: true, ...catalogPayload(readAgencyDB()) });
  });
  app.put('/api/agency/admin/catalog', (req, res) => {
    const db = readAgencyDB();
    const cur = db.settings || {};
    const { patch, errors } = applyCatalogUpdate(cur, req.body || {}, ONE_TIME_SERVICES_CATALOG.map(s => s.id));
    if (errors.length) return res.status(400).json({ success: false, error: errors.join(' · ') });
    db.settings = { ...cur, ...patch };
    saveAgencyDB(db);
    res.json({ success: true, ...catalogPayload(db) });
  });

  app.get('/api/agency/admin/notifications', (req, res) => {
    const list = readAgencyDB().notifications || [];
    res.json({ success: true, notifications: list.slice(0, 40), unreadCount: list.filter(n => !n.read).length });
  });

  app.post('/api/agency/admin/alerts/test', async (req, res) => {
    const r = await sendTelegramAlert('✅ Karen Studio · prueba de avisos desde el puente de la PC. Si ves esto, los avisos de altas y pagos van a llegar.');
    res.json({ success: r.ok, telegram: r, error: r.skipped ? 'Faltan TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID en .env.local.' : (r.error || '') });
  });
}
