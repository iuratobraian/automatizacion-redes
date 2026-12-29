// Pagos, servicios únicos, objetivos, checkout de extras y edición de posts del cliente
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import {
  PAYMENT_GATEWAY_CONFIG, readAgencyDB, addAdminNotification, saveAgencyDB, getEffectiveServicesCatalog,
  generateAccountGrowthAudit, sanitizeClientForPublic
} from '../agency-manager.mjs';
import { firstPaymentTerms, prepayQuote } from '../karen-agency-vercel/api/_shared/agency-finance.mjs';
import { scrapeInstagramAccount } from '../instagram-account-scraper.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';

export function mountClientBillingRoutes(app, deps) {
  const {
    getClientTokenFromReq, isIgBrowserBotsSuspended, activeBrowsers
  } = deps;

  // ── 2D. PASARELA DE PAGOS (TRANSFERENCIA + USDT TRADESHARE) ────────────
  app.get('/api/agency/payment-gateway', (req, res) => {
    res.json({ success: true, gateway: PAYMENT_GATEWAY_CONFIG });
  });

  app.post('/api/agency/client/payment-proof', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { method, amountUSD, reference, receiptImage, receiptFilename, network, notes } = req.body || {};
    const cleanRef = String(reference || '').trim();
    const cleanImg = typeof receiptImage === 'string' && receiptImage.startsWith('data:') ? receiptImage.slice(0, 2_500_000) : '';
    if (!method || (!cleanRef && !cleanImg)) {
      return res.status(400).json({ success: false, error: 'Subí o pegá la captura del comprobante, o ingresá el N° de referencia/TxHash.' });
    }

    // Primer pago de un plan contratado desde la web: monto y meses los pone el servidor
    const first = firstPaymentTerms(client);
    // El monto lo escribe el cliente: solo se acepta positivo y razonable; si no, se usa el que corresponde al plan
    const declaredUSD = Number(amountUSD);
    const validDeclaredUSD = Number.isFinite(declaredUSD) && declaredUSD > 0 && declaredUSD <= 100_000 ? declaredUSD : 0;
    const cleanMethod = String(method).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30) || 'transfer';
    const payment = {
      id: `pay_${Date.now().toString(36)}`,
      type: 'monthly',
      serviceTitle: first && first.months > 1 ? `Plan de redes · ${first.months} meses por adelantado` : 'Mensualidad / Plan Activo',
      method: cleanMethod,
      network: String(network || (cleanMethod === 'usdt' ? 'ERC20' : 'ARS/CBU')).slice(0, 40),
      amountUSD: first ? first.amountUSD : (validDeclaredUSD || client.billing?.amountDueUSD || client.plan?.monthlyPriceUSD || 0),
      ...(first && first.advanceMonths ? { advanceMonths: first.advanceMonths } : {}),
      reference: cleanRef || 'Comprobante adjunto',
      receiptImage: cleanImg,
      receiptFilename: String(receiptFilename || '').slice(0, 120),
      notes: String(notes || '').slice(0, 300),
      status: 'pending_verification',
      createdAt: new Date().toISOString()
    };

    client.billing = client.billing || {};
    client.billing.payments = client.billing.payments || [];
    client.billing.payments.unshift(payment);
    client.billing.paymentMethod = payment.method;
    client.billing.paymentStatus = 'pending_verification';

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'payment_proof',
      message: `${client.businessName} envió comprobante (${payment.method.toUpperCase()}) por US$ ${payment.amountUSD} — Esperando autorización.`
    });
    saveAgencyDB(db);
    res.json({ success: true, payment });
  });

  // ── 2E. SERVICIOS WEB & PAUTA (TIENDACLOUD, LANDING PAGE, META/GOOGLE ADS) ─
  app.get('/api/agency/one-time-services', (req, res) => {
    const db = readAgencyDB();
    // Portal de clientes ya dados de alta: ve todo; ocultar en la web solo afecta la landing pública
    res.json({ success: true, services: getEffectiveServicesCatalog(db) });
  });

  app.post('/api/agency/one-time-orders', (req, res) => {
    const db = readAgencyDB();
    const catalog = getEffectiveServicesCatalog(db);
    const { serviceId, name, businessName, email, igHandle, paymentMethod, notes, automationScope, reference, receiptImage, receiptFilename, billingMonths } = req.body || {};
    const srv = catalog.find(s => s.id === serviceId && s.visible);
    if (!srv) return res.status(400).json({ success: false, error: 'Servicio no encontrado.' });
    if (!email || !businessName) return res.status(400).json({ success: false, error: 'Marca y email requeridos.' });
    // Servicios mensuales: se pueden pagar 1, 3, 6 o 12 meses juntos con descuento
    const prepay = srv.billingType === 'monthly' ? prepayQuote(srv.priceUSD, billingMonths) : null;

    const allowedMethods = new Set(['mercadopago', 'transfer', 'card', 'usdt']);
    const method = allowedMethods.has(String(paymentMethod || '').toLowerCase())
      ? String(paymentMethod).toLowerCase()
      : 'mercadopago';
    const cleanRef = String(reference || '').trim();
    const cleanImg = typeof receiptImage === 'string' && receiptImage.startsWith('data:') ? receiptImage.slice(0, 2_500_000) : '';

    const order = {
      id: `ord_${Date.now().toString(36)}`,
      serviceId: srv.id,
      serviceTitle: srv.title,
      priceUSD: srv.priceUSD,
      billingType: srv.billingType || 'one_time',
      ...(prepay ? { billingMonths: prepay.months, prepayDiscountPct: prepay.discountPct, amountDueUSD: prepay.totalUSD } : {}),
      name: String(name || businessName).trim(),
      businessName: String(businessName).trim(),
      email: String(email).trim().toLowerCase(),
      igHandle: String(igHandle || '').replace(/^@/, '').trim(),
      paymentMethod: method,
      reference: cleanRef,
      receiptImage: cleanImg,
      receiptFilename: String(receiptFilename || '').slice(0, 120),
      automationScope: String(automationScope || '').slice(0, 300),
      notes: String(notes || '').slice(0, 800),
      status: (cleanRef || cleanImg) ? 'pending_verification' : 'pending_payment',
      createdAt: new Date().toISOString()
    };
    db.quotes = db.quotes || [];
    db.quotes.unshift(order);
    addAdminNotification(db, {
      clientId: null,
      clientName: order.businessName,
      type: 'one_time_order',
      message: `🛒 Nuevo pedido (${method.toUpperCase()}): ${srv.title} (US$ ${srv.priceUSD}${order.billingType === 'monthly' ? '/mes' : ''}${prepay && prepay.months > 1 ? ` · ${prepay.months} meses por adelantado: US$ ${prepay.totalUSD}` : ''}) — ${order.businessName} (${order.email})${cleanImg || cleanRef ? ' · Comprobante adjunto' : ''}`
    });
    saveAgencyDB(db);
    res.json({ success: true, order, service: srv });
  });

  app.post('/api/agency/client/one-time-service', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { serviceId, notes } = req.body || {};
    const srv = getEffectiveServicesCatalog(db).find(s => s.id === serviceId); // con los precios del panel
    if (!srv) return res.status(400).json({ success: false, error: 'Servicio no encontrado.' });

    client.extras = client.extras || [];
    const item = {
      id: `srvreq_${Date.now().toString(36)}`,
      serviceId: srv.id,
      title: srv.title,
      priceUSD: srv.priceUSD,
      billingType: 'one_time',
      notes: String(notes || '').slice(0, 300),
      status: 'requested',
      requestedAt: new Date().toISOString()
    };
    client.extras.unshift(item);

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'client_upsell',
      message: `🚀 ${client.businessName} (@${client.igHandle}) solicitó: ${srv.title} (US$ ${srv.priceUSD} pago único).`
    });
    saveAgencyDB(db);
    res.json({ success: true, item });
  });

  // ── 2F. ASESOR DE CRECIMIENTO & ESCANEO DE CUENTA ──────────────────────
  app.post('/api/agency/admin/clients/:id/account-audit', async (req, res) => {
   try {
    let db = readAgencyDB();
    let client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    // Si el admin pide escanear en vivo y no hay navegador abierto, intentar scrape rápido
    if (req.body?.liveScrape && !isIgBrowserBotsSuspended() && client.igHandle && !activeBrowsers.has(client.id)) {
      try {
        const cfg = resolveClientBrowserConfig(client);
        // Se lee en tu Chrome (cambia a la cuenta del cliente): ya no hace falta perfil robot ni sesión copiada.
        if (client.igConnected || client.igCredential?.data || client.chromeProfile?.loggedInAt) {
          const snapshot = await scrapeInstagramAccount({
            handle: client.igHandle,
            ...cfg,
            useMyChrome: client.igPublishMode === 'chrome' || Boolean(client.chromeProfile?.loggedInAt && !client.botBrowserProfile?.loggedInAt)
          });
          // El escaneo tarda minutos: se relee la base para no pisar pagos, DMs o altas que entraron mientras tanto
          db = readAgencyDB();
          client = db.clients.find(c => c.id === req.params.id);
          if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
          if (snapshot) {
            client.instagramSnapshot = snapshot;
            client.metrics = client.metrics || {};
            if (Number.isFinite(snapshot.followers)) {
              if (!(client.metrics.followersStart > 0)) client.metrics.followersStart = snapshot.followers;
              client.metrics.followers = snapshot.followers;
            }
            if (Number.isFinite(snapshot.postsTotal)) client.metrics.igPostsTotal = snapshot.postsTotal;
          }
        }
      } catch (e) {
        console.warn('[ACCOUNT-AUDIT] Live scrape fallback:', e.message);
      }
    }

    const audit = generateAccountGrowthAudit(client);
    client.growthAudit = audit;
    if (audit?.recommendedBio) client.recommendedBio = audit.recommendedBio;
    saveAgencyDB(db);
    res.json({ success: true, audit, client: sanitizeClientForPublic(client) });
   } catch (err) {
    console.error('[ACCOUNT-AUDIT]', err);
    if (!res.headersSent) res.status(500).json({ success: false, error: err.message || 'No se pudo generar la auditoría.' });
   }
  });

  // ── 2G. CLIENT OBJECTIVES & IMMEDIATE EXTRA CHECKOUT ──────────────────
  app.post('/api/agency/client/objectives', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { title, target, unit } = req.body || {};
    if (!title) return res.status(400).json({ success: false, error: 'Describí tu objetivo.' });

    client.objectives = client.objectives || [];
    const obj = {
      id: `obj_${Date.now().toString(36)}`,
      title: String(title).trim().slice(0, 120),
      target: Math.max(1, Number(target) || 100),
      current: 0,
      unit: String(unit || '%').slice(0, 20),
      status: 'on_track',
      createdBy: 'client',
      createdAt: new Date().toISOString()
    };
    client.objectives.push(obj);
    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'new_objective',
      message: `🎯 ${client.businessName} planteó un nuevo objetivo: "${obj.title}" (Meta: ${obj.target} ${obj.unit}).`
    });
    saveAgencyDB(db);
    res.json({ success: true, objective: obj });
  });

  app.post('/api/agency/client/extra-checkout', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const catalog = getEffectiveServicesCatalog(db);
    const { serviceId, paymentMethod, reference, receiptImage, receiptFilename, network, notes } = req.body || {};
    const srv = catalog.find(s => s.id === serviceId);
    if (!srv) return res.status(400).json({ success: false, error: 'Servicio no encontrado.' });

    const cleanRef = String(reference || '').trim();
    const cleanImg = typeof receiptImage === 'string' && receiptImage.startsWith('data:') ? receiptImage.slice(0, 2_500_000) : '';
    if (!cleanRef && !cleanImg) {
      return res.status(400).json({ success: false, error: 'Subí o pegá la captura del comprobante, o ingresá el N° de referencia/TxHash.' });
    }

    const now = new Date().toISOString();
    const item = {
      id: `srvreq_${Date.now().toString(36)}`,
      serviceId: srv.id,
      title: srv.title,
      priceUSD: srv.priceUSD,
      billingType: srv.billingType || 'one_time',
      paymentMethod: String(paymentMethod || 'transfer').toLowerCase(),
      network: network || (paymentMethod === 'usdt' ? 'ERC20' : 'CBU/Alias'),
      reference: cleanRef || 'Comprobante adjunto',
      // La imagen queda solo en billing.payments (es lo que lee el panel): guardarla dos veces duplicaba hasta 2,5 MB.
      hasReceipt: Boolean(cleanImg),
      receiptFilename: String(receiptFilename || '').slice(0, 120),
      notes: String(notes || '').slice(0, 300),
      status: 'pending_verification',
      requestedAt: now
    };
    client.extras = client.extras || [];
    client.extras.unshift(item);

    client.billing = client.billing || {};
    client.billing.payments = client.billing.payments || [];
    client.billing.payments.unshift({
      id: `pay_${Date.now().toString(36)}`,
      type: 'service',
      extraId: item.id,
      serviceId: srv.id,
      serviceTitle: srv.title,
      method: item.paymentMethod,
      network: item.network,
      amountUSD: srv.priceUSD,
      reference: item.reference,
      receiptImage: cleanImg,
      receiptFilename: item.receiptFilename,
      notes: item.notes || `Servicio: ${srv.title}`,
      status: 'pending_verification',
      createdAt: now
    });

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'extra_paid',
      message: `💳 ¡PAGO POR CONFIRMAR! ${client.businessName} envió comprobante por ${srv.title} (US$ ${srv.priceUSD} vía ${item.paymentMethod.toUpperCase()}). Autorizalo en Panel General para habilitar su acceso.`
    });
    saveAgencyDB(db);
    res.json({
      success: true,
      item,
      confirmationMessage: `⏳ ¡Comprobante recibido para "${srv.title}"! Tu pago está en revisión y apenas el administrador lo confirme se habilitará el panel correspondiente.`
    });
  });

  app.put('/api/agency/client/posts/:postId', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada.' });
    if (post.status === 'published') {
      return res.status(400).json({ success: false, error: 'Las publicaciones ya publicadas no pueden cambiar de día.' });
    }

    const { scheduledAt } = req.body || {};
    if (!scheduledAt) return res.status(400).json({ success: false, error: 'Fecha requerida.' });
    const parsed = new Date(scheduledAt);
    if (Number.isNaN(parsed.getTime())) {
      return res.status(400).json({ success: false, error: 'Formato de fecha inválido.' });
    }

    const nowIso = new Date().toISOString();
    const prevIso = post.scheduledAt || post.publishedAt || nowIso;
    const prevDate = post.scheduledAt ? new Date(post.scheduledAt).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'sin fecha';
    const nextDateLabel = parsed.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

    if (!post.originalScheduledAt && post.scheduledAt) {
      post.originalScheduledAt = post.scheduledAt;
    }
    post.rescheduleHistory = Array.isArray(post.rescheduleHistory) ? post.rescheduleHistory : [];
    post.rescheduleHistory.unshift({
      from: prevIso,
      to: parsed.toISOString(),
      changedAt: nowIso,
      changedBy: 'client'
    });
    post.rescheduleHistory = post.rescheduleHistory.slice(0, 20);
    post.scheduledAt = parsed.toISOString();
    post.rescheduledByClient = true;
    post.rescheduledByClientAt = nowIso;
    post.rescheduledCount = (Number(post.rescheduledCount) || 0) + 1;

    client.calendarAuditLog = Array.isArray(client.calendarAuditLog) ? client.calendarAuditLog : [];
    client.calendarAuditLog.unshift({
      id: `calaud_${Date.now().toString(36)}`,
      postId: post.id,
      postTitle: (post.title || post.caption || post.type || 'Publicación').slice(0, 60),
      postType: post.type || 'feed',
      fromDate: prevIso,
      toDate: parsed.toISOString(),
      originalDate: post.originalScheduledAt || prevIso,
      changedAt: nowIso,
      seenByAdmin: false
    });
    client.calendarAuditLog = client.calendarAuditLog.slice(0, 100);

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'post_rescheduled',
      message: `⚠️ ${client.businessName} cambió la fecha de "${(post.title || post.caption || post.type || 'Publicación').slice(0, 42)}" del ${prevDate} al ${nextDateLabel}.`
    });
    saveAgencyDB(db);
    res.json({ success: true, post, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/calendar-audit/resolve', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { postId, auditId, action = 'ack' } = req.body || {};
    const post = postId ? (client.posts || []).find(p => p.id === postId) : null;
    if (action === 'restore' && post && post.originalScheduledAt) {
      post.scheduledAt = post.originalScheduledAt;
      post.rescheduledByClient = false;
      post.restoredByAdminAt = new Date().toISOString();
    } else if (action === 'ack' && post) {
      post.rescheduledByClient = false;
      post.rescheduleApprovedAt = new Date().toISOString();
    }
    client.calendarAuditLog = (client.calendarAuditLog || []).map(a => {
      if ((auditId && a.id === auditId) || (postId && a.postId === postId)) {
        return { ...a, seenByAdmin: true, resolution: action, resolvedAt: new Date().toISOString() };
      }
      return a;
    });
    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });
}
