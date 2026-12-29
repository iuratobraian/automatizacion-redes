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
import {
  SYSTEM_CONTROL_GROUPS,
  MARKET_BENCHMARKS,
  evaluatePricePosition,
  getSystemControlsView,
  mergeSystemControlsPatch
} from './system-controls.mjs';
import { callFreeLlmApi } from './llm-router.mjs';

function localDateKey(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

function buildFallbackDailySummary(notifs = []) {
  const unread = notifs.filter(n => n && !n.read);
  const byType = { urgent: 0, billing: 0, uploads: 0, orders: 0, requests: 0 };
  const clients = new Set();
  for (const n of unread) {
    const t = String(n.type || '').toLowerCase();
    if (n.clientName) clients.add(n.clientName);
    if (n.needsHumanHelp || /bot_help|playwriter|error|overdue|limit/.test(t)) byType.urgent++;
    else if (/payment|due|billing/.test(t)) byType.billing++;
    else if (/upload|media|material/.test(t)) byType.uploads++;
    else if (/order|extra/.test(t)) byType.orders++;
    else byType.requests++;
  }
  if (!unread.length) return 'Todo al día: no tenés notificaciones sin leer en este momento.';
  const parts = [];
  if (byType.urgent) parts.push(`${byType.urgent} alerta(s) urgente(s) o de bots`);
  if (byType.billing) parts.push(`${byType.billing} aviso(s) de cobros/vencimientos`);
  if (byType.orders) parts.push(`${byType.orders} pedido(s) o pago(s)`);
  if (byType.uploads) parts.push(`${byType.uploads} carga(s) de material`);
  if (byType.requests) parts.push(`${byType.requests} solicitud(es) o aviso(s) varios`);
  return `Tenés ${unread.length} notificación(es) sin leer${clients.size ? ` de ${clients.size} cuenta(s)` : ''}: ${parts.join(', ')}.`;
}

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

  // Panel de control del sistema (ver qué está activo, qué está suspendido, por qué, y prender/apagar)
  app.get('/api/agency/admin/system-controls', (req, res) => {
    const db = readAgencyDB();
    res.json({
      success: true,
      groups: SYSTEM_CONTROL_GROUPS,
      controls: getSystemControlsView(db)
    });
  });

  app.put('/api/agency/admin/system-controls', (req, res) => {
    const db = readAgencyDB();
    const patch = req.body?.controls && typeof req.body.controls === 'object' ? req.body.controls : (req.body || {});
    db.settings = db.settings || {};
    db.settings.systemControls = mergeSystemControlsPatch(db.settings.systemControls, patch);
    saveAgencyDB(db);
    res.json({
      success: true,
      groups: SYSTEM_CONTROL_GROUPS,
      controls: getSystemControlsView(db)
    });
  });

  // Resumen IA diario del centro de notificaciones (se cachea una vez por día; force=true regenera)
  async function handleDailySummary(req, res) {
    const force = Boolean(req.body?.force || req.query?.force === '1');
    const db = readAgencyDB();
    const today = localDateKey();
    const cached = db.settings?.dailyNotifSummary;
    const allNotifs = Array.isArray(db.notifications) ? db.notifications : [];
    const unreadCount = allNotifs.filter(n => n && !n.read).length;
    if (!force && cached?.date === today && cached?.summary) {
      return res.json({ success: true, cached: true, ...cached, unreadCount });
    }
    const cutoff = Date.now() - 36 * 3600_000;
    const relevant = allNotifs.filter(n => n && (!n.read || (Date.parse(n.createdAt || '') || 0) >= cutoff)).slice(0, 35);
    let summary = buildFallbackDailySummary(allNotifs);
    let priorities = [];
    let engine = 'resumen-local';
    if (relevant.length) {
      const compact = relevant.map((n, i) => `${i + 1}. [${n.read ? 'leída' : 'SIN LEER'}] (${n.clientName || 'Agencia'}) ${String(n.message || '').replace(/\s+/g, ' ').slice(0, 160)}`).join('\n');
      try {
        const ai = await callFreeLlmApi({
          systemPrompt: 'Sos el asistente ejecutivo de una agencia de marketing digital. Resumí las notificaciones del día en español rioplatense claro, directo y sin tecnicismos. Respondé SOLO JSON válido: {"summary":"resumen breve de 2 a 3 oraciones con lo más importante hoy","priorities":["máximo 3 acciones concretas cortas"]}',
          userPrompt: `Notificaciones recientes (${relevant.length}, sin leer: ${unreadCount}):\n${compact}`,
          profile: 'support',
          json: true,
          temperature: 0.3,
          maxTokens: 260,
          timeoutMs: 14_000
        });
        if (ai?.json?.summary && String(ai.json.summary).trim().length >= 12) {
          summary = String(ai.json.summary).trim().slice(0, 520);
          priorities = Array.isArray(ai.json.priorities) ? ai.json.priorities.map(x => String(x || '').trim()).filter(Boolean).slice(0, 4) : [];
          engine = ai.engine || 'ia';
        }
      } catch {}
    }
    const record = { date: today, summary, priorities, generatedAt: new Date().toISOString(), unreadAtGen: unreadCount, engine };
    const fresh = readAgencyDB();
    fresh.settings = { ...(fresh.settings || {}), dailyNotifSummary: record };
    saveAgencyDB(fresh);
    res.json({ success: true, cached: false, ...record, unreadCount });
  }
  app.get('/api/agency/admin/notifications/daily-summary', handleDailySummary);
  app.post('/api/agency/admin/notifications/daily-summary', handleDailySummary);

  // Servicios y precios: precio, visible en la web, chequeo de coherencia y valores de mercado
  const catalogPayload = (db) => {
    const services = getEffectiveServicesCatalog(db).map(s => {
      const benchmark = MARKET_BENCHMARKS[s.id] || null;
      return { ...s, benchmark, pricePosition: evaluatePricePosition(s.priceUSD, benchmark) };
    });
    const pricingConfig = getEffectivePricingConfig(db);
    const typical = calculateQuotePrice(TYPICAL_PLAN, pricingConfig);
    const typicalBenchmark = MARKET_BENCHMARKS.typical_managed_plan;
    return {
      services,
      pricingConfig,
      marketBenchmarks: MARKET_BENCHMARKS,
      typicalPlan: {
        ...TYPICAL_PLAN,
        totalUSD: typical.totalUSD,
        benchmark: typicalBenchmark,
        pricePosition: evaluatePricePosition(typical.totalUSD, typicalBenchmark)
      },
      coherence: pricingCoherence(services, typical.totalUSD)
    };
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
