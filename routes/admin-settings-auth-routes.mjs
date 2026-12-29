// Admin: resumen, ajustes, autorización de pagos, paneles/bots, demo y login con Google
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import {
  addAdminNotification, saveAgencyDB, readAgencyDB, DATA_DIR, sanitizeClientForPublic, computeWalletSummary,
  DEFAULT_PORTAL_MUSIC, getEffectivePricingConfig, getEffectiveServicesCatalog, PRICING_CONFIG,
  unlockPanelsForService, computeClientBotConfig, computeClientEnabledPanels
} from '../agency-manager.mjs';
import { DEFAULT_ADMIN_GOOGLE_EMAILS } from './admin-google-emails.mjs';
import { approveMonthlyPayment } from '../karen-agency-vercel/api/_shared/agency-finance.mjs';
import { AURORA_ROOT } from '../aurora-social-bridge.mjs';

export function mountAdminSettingsAuthRoutes(app, deps) {
  const {
    activeBrowsers, activeProcesses, issueAdminToken
  } = deps;

  function syncBillingDueNotifications(db) {
    if (!db || !Array.isArray(db.clients)) return false;
    db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let changed = false;

    for (const c of db.clients) {
      const dueStr = c.billing?.dueDate;
      if (!dueStr || c.billing?.paymentStatus === 'paid') continue;
      const due = new Date(`${dueStr}T00:00:00`);
      if (Number.isNaN(due.getTime())) continue;
      const diffDays = Math.round((due.getTime() - today.getTime()) / 86400000);
      const amt = Number(c.billing?.amountDueUSD ?? c.plan?.monthlyPriceUSD ?? 0);

      if (diffDays <= 5 && diffDays >= 0) {
        const dedupeKey = `billing_soon_${c.id}_${dueStr}`;
        if (!db.notifications.some(n => n.dedupeKey === dedupeKey)) {
          addAdminNotification(db, {
            clientId: c.id,
            clientName: c.businessName,
            type: 'billing_due_soon',
            dedupeKey,
            dueDate: dueStr,
            amountUSD: amt,
            message: diffDays === 0
              ? `⏰ Vence HOY la mensualidad de ${c.businessName} (US$ ${amt}). Avisar para abonar.`
              : `💳 Faltan ${diffDays} día(s) para el vencimiento de ${c.businessName} (${dueStr} · US$ ${amt}).`
          });
          changed = true;
        }
      } else if (diffDays < 0) {
        const dedupeKey = `billing_overdue_${c.id}_${dueStr}`;
        if (!db.notifications.some(n => n.dedupeKey === dedupeKey)) {
          addAdminNotification(db, {
            clientId: c.id,
            clientName: c.businessName,
            type: 'billing_overdue',
            dedupeKey,
            dueDate: dueStr,
            amountUSD: amt,
            message: `🔴 Cuenta VENCIDA hace ${Math.abs(diffDays)} día(s): ${c.businessName} (${dueStr} · US$ ${amt}).`
          });
          changed = true;
        }
      }
    }
    if (changed) saveAgencyDB(db);
    return changed;
  }

  // ── 3. ADMIN PANEL: MULTI-CLIENT, WALLET, NOTES & AI AGENTS ────────────
  app.get('/api/agency/admin/overview', (req, res) => {
    const db = readAgencyDB();
    syncBillingDueNotifications(db);
    const clients = db.clients.map(c => {
      const sessionPath = path.join(DATA_DIR, c.sessionFile || `instagram_auth_${c.igHandle}.json`);
      const hasSessionFile = fs.existsSync(sessionPath);
      const hasProfileDir = c.browserProfileDir && fs.existsSync(c.browserProfileDir);
      return {
        ...sanitizeClientForPublic(c),
        hasSessionFile,
        hasProfileDir,
        browserActive: activeBrowsers.has(c.id)
      };
    });

    const bots = {};
    for (const [k, v] of activeProcesses.entries()) {
      bots[k] = { pid: v.pid, status: v.status, startedAt: v.startedAt, logs: v.logs.slice(-25) };
    }

    res.json({
      success: true,
      clients,
      notifications: db.notifications,
      unreadCount: db.notifications.filter(n => !n.read).length,
      walletSummary: computeWalletSummary(db),
      adminNotes: db.adminNotes || '',
      portalMusic: db.portalMusic || DEFAULT_PORTAL_MUSIC,
      supportTickets: db.supportTickets || [],
      demoLeads: db.demoLeads || [],
      bots,
      settings: db.settings || { botStaggerMinutes: 5, fontPreset: 'classic' },
      pricingConfig: getEffectivePricingConfig(db),
      servicesCatalog: getEffectiveServicesCatalog(db),
      auroraAvailable: fs.existsSync(AURORA_ROOT)
    });
  });

  app.get('/api/agency/admin/settings', (req, res) => {
    const db = readAgencyDB();
    res.json({
      success: true,
      settings: db.settings || { botStaggerMinutes: 5, fontPreset: 'classic' },
      pricingConfig: getEffectivePricingConfig(db),
      servicesCatalog: getEffectiveServicesCatalog(db)
    });
  });

  app.put('/api/agency/admin/settings', (req, res) => {
    const db = readAgencyDB();
    const cur = db.settings || { botStaggerMinutes: 5, fontPreset: 'classic' };
    const stagger = Number(req.body?.botStaggerMinutes);

    let nextPricingConfig = cur.pricingConfig;
    if (req.body?.pricingConfig && typeof req.body.pricingConfig === 'object') {
      const p = req.body.pricingConfig;
      nextPricingConfig = {
        ...(cur.pricingConfig || {}),
        ...(Number.isFinite(Number(p.baseManagementUSD)) ? { baseManagementUSD: Number(p.baseManagementUSD) } : {}),
        ...(Number.isFinite(Number(p.perFeedPostUSD)) ? { perFeedPostUSD: Number(p.perFeedPostUSD) } : {}),
        ...(Number.isFinite(Number(p.perReelUSD)) ? { perReelUSD: Number(p.perReelUSD) } : {}),
        ...(Number.isFinite(Number(p.perDailyStorySlotUSD)) ? { perDailyStorySlotUSD: Number(p.perDailyStorySlotUSD) } : {}),
        ...(Number.isFinite(Number(p.extraPlatformUSD)) ? { extraPlatformUSD: Number(p.extraPlatformUSD) } : {}),
        contentCreationMultiplier: {
          ...(cur.pricingConfig?.contentCreationMultiplier || PRICING_CONFIG.contentCreationMultiplier),
          ...(p.contentCreationMultiplier || {})
        },
        addons: {
          ...(cur.pricingConfig?.addons || PRICING_CONFIG.addons),
          ...(p.addons || {})
        },
        currencies: {
          USD: { symbol: 'US$', rate: 1 },
          ARS: { symbol: 'ARS $', rate: Number(p.currencies?.ARS?.rate) || cur.pricingConfig?.currencies?.ARS?.rate || PRICING_CONFIG.currencies.ARS.rate },
          BRL: { symbol: 'R$', rate: Number(p.currencies?.BRL?.rate) || cur.pricingConfig?.currencies?.BRL?.rate || PRICING_CONFIG.currencies.BRL.rate }
        }
      };
    }

    let nextServicePrices = cur.servicePrices || {};
    if (req.body?.servicePrices && typeof req.body.servicePrices === 'object') {
      nextServicePrices = { ...nextServicePrices };
      for (const [k, v] of Object.entries(req.body.servicePrices)) {
        const num = Number(v);
        if (Number.isFinite(num) && num >= 0) nextServicePrices[k] = num;
      }
    }

    db.settings = {
      ...cur,
      botStaggerMinutes: Number.isFinite(stagger) ? Math.max(0, Math.min(60, Math.round(stagger))) : (cur.botStaggerMinutes ?? 5),
      fontPreset: ['classic', 'editorial', 'modern', 'minimal', 'warm', 'luxury', 'tech'].includes(req.body?.fontPreset)
        ? req.body.fontPreset
        : (cur.fontPreset || 'classic'),
      pricingConfig: nextPricingConfig,
      servicePrices: nextServicePrices
    };
    saveAgencyDB(db);
    res.json({
      success: true,
      settings: db.settings,
      pricingConfig: getEffectivePricingConfig(db),
      servicesCatalog: getEffectiveServicesCatalog(db)
    });
  });

  app.post('/api/agency/admin/payments/authorize', (req, res) => {
    const db = readAgencyDB();
    const { sourceType, clientId, paymentId, orderId, action, rejectionReason } = req.body || {};
    const act = action === 'reject' ? 'reject' : 'approve';
    const now = new Date().toISOString();

    if (sourceType === 'quote_order' || orderId) {
      const order = (db.quotes || []).find(q => q.id === orderId);
      if (!order) return res.status(404).json({ success: false, error: 'Pedido no encontrado.' });
      // Ya resuelto (doble clic o dos pestañas): no duplicar el servicio ni cambiar fechas
      if ((act === 'approve' && ['paid', 'approved'].includes(order.status)) || (act === 'reject' && order.status === 'rejected')) return res.json({ success: true, order, alreadyDone: true, walletSummary: computeWalletSummary(db) });
      if (act === 'approve') {
        order.status = 'paid';
        order.approvedAt = now;
        const linkedClient = (db.clients || []).find(c =>
          (order.clientId && c.id === order.clientId) ||
          (order.email && c.email?.toLowerCase() === order.email.toLowerCase())
        );
        if (linkedClient) {
          linkedClient.extras = linkedClient.extras || [];
          linkedClient.extras.unshift({
            id: `srvreq_${Date.now().toString(36)}`,
            serviceId: order.serviceId,
            title: order.serviceTitle,
            priceUSD: order.priceUSD,
            billingType: order.billingType || 'one_time',
            // Servicio mensual pagado por varios meses desde la web
            ...(order.billingMonths > 1 ? { billingMonths: order.billingMonths, prepayDiscountPct: order.prepayDiscountPct, amountPaidUSD: order.amountDueUSD } : {}),
            paymentMethod: order.paymentMethod || 'transfer',
            reference: order.reference || 'Aprobado por Admin',
            status: 'approved',
            requestedAt: order.createdAt,
            approvedAt: now
          });
          unlockPanelsForService(linkedClient, order.serviceId);
        }
      } else {
        order.status = 'rejected';
        order.rejectedAt = now;
        order.rejectionReason = String(rejectionReason || 'Comprobante no verificado').slice(0, 200);
      }
      saveAgencyDB(db);
      return res.json({ success: true, order, walletSummary: computeWalletSummary(db) });
    }

    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    const payment = (client.billing?.payments || []).find(p => p.id === paymentId);
    if (!payment) return res.status(404).json({ success: false, error: 'Pago no encontrado.' });
    if ((act === 'approve' && ['paid', 'approved'].includes(payment.status)) || (act === 'reject' && payment.status === 'rejected')) return res.json({ success: true, payment, alreadyDone: true, walletSummary: computeWalletSummary(db) });

    if (act === 'approve') {
      payment.status = 'approved';
      payment.approvedAt = now;
      if (payment.type === 'service' || payment.extraId || payment.serviceId) {
        const extra = (client.extras || []).find(e => e.id === payment.extraId || (payment.serviceId && e.serviceId === payment.serviceId && e.status === 'pending_verification'));
        if (extra) {
          extra.status = 'approved';
          extra.approvedAt = now;
        }
        unlockPanelsForService(client, payment.serviceId || extra?.serviceId);
      } else {
        approveMonthlyPayment(client, payment, { at: now });
        unlockPanelsForService(client, 'monthly_plan');
      }
      client.status = 'active';
    } else {
      payment.status = 'rejected';
      payment.rejectedAt = now;
      payment.rejectionReason = String(rejectionReason || 'Comprobante no verificado').slice(0, 200);
      if (payment.type === 'service' || payment.extraId) {
        const extra = (client.extras || []).find(e => e.id === payment.extraId);
        if (extra) {
          extra.status = 'rejected';
          extra.rejectionReason = payment.rejectionReason;
        }
      } else if (client.billing.paymentStatus === 'pending_verification') {
        client.billing.paymentStatus = 'rejected';
      }
    }

    saveAgencyDB(db);
    res.json({
      success: true,
      payment,
      client: sanitizeClientForPublic(client),
      walletSummary: computeWalletSummary(db)
    });
  });

  app.put('/api/agency/admin/clients/:id/panels', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });

    const { enabledPanels, serviceConfigs, botConfig } = req.body || {};
    if (enabledPanels && typeof enabledPanels === 'object') {
      client.enabledPanels = {
        ...(client.enabledPanels || {}),
        ...(enabledPanels.redes !== undefined ? { redes: Boolean(enabledPanels.redes) } : {}),
        ...(enabledPanels.dms !== undefined ? { dms: Boolean(enabledPanels.dms) } : {}),
        ...(enabledPanels.comments !== undefined ? { comments: Boolean(enabledPanels.comments) } : {}),
        ...(enabledPanels.tienda !== undefined ? { tienda: Boolean(enabledPanels.tienda) } : {}),
        ...(enabledPanels.landing !== undefined ? { landing: Boolean(enabledPanels.landing) } : {}),
        ...(enabledPanels.ads !== undefined ? { ads: Boolean(enabledPanels.ads) } : {}),
        ...(enabledPanels.automation !== undefined ? { automation: Boolean(enabledPanels.automation) } : {}),
        ...(enabledPanels.follow !== undefined ? { follow: Boolean(enabledPanels.follow) } : {})
      };
    }
    if (botConfig && typeof botConfig === 'object') {
      const cur = computeClientBotConfig(client);
      client.botConfig = {
        autoPublisher: botConfig.autoPublisher !== undefined ? Boolean(botConfig.autoPublisher) : cur.autoPublisher,
        dmRound: botConfig.dmRound !== undefined ? Boolean(botConfig.dmRound) : cur.dmRound,
        commentsRound: botConfig.commentsRound !== undefined ? Boolean(botConfig.commentsRound) : cur.commentsRound,
        tiktokPublisher: botConfig.tiktokPublisher !== undefined ? Boolean(botConfig.tiktokPublisher) : cur.tiktokPublisher
      };
      client.botConfigUpdatedAt = new Date().toISOString();
      client.dmAutoSchedule = client.botConfig.dmRound;
    }
    if (serviceConfigs && typeof serviceConfigs === 'object') {
      client.serviceConfigs = { ...(client.serviceConfigs || {}), ...serviceConfigs };
    }
    saveAgencyDB(db);
    res.json({
      success: true,
      client: sanitizeClientForPublic(client),
      enabledPanels: computeClientEnabledPanels(client),
      botConfig: computeClientBotConfig(client)
    });
  });

  app.put('/api/agency/admin/clients/:id/bots', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });

    const src = req.body?.botConfig && typeof req.body.botConfig === 'object' ? req.body.botConfig : (req.body || {});
    const cur = computeClientBotConfig(client);
    const next = {
      autoPublisher: src.autoPublisher !== undefined ? Boolean(src.autoPublisher) : cur.autoPublisher,
      dmRound: src.dmRound !== undefined ? Boolean(src.dmRound) : cur.dmRound,
      commentsRound: src.commentsRound !== undefined ? Boolean(src.commentsRound) : cur.commentsRound,
      tiktokPublisher: src.tiktokPublisher !== undefined ? Boolean(src.tiktokPublisher) : cur.tiktokPublisher
    };
    client.botConfig = next;
    client.botConfigUpdatedAt = new Date().toISOString();
    client.dmAutoSchedule = next.dmRound;
    if (src.commentsRound !== undefined) {
      client.enabledPanels = { ...(client.enabledPanels || {}), comments: next.commentsRound };
    }
    saveAgencyDB(db);
    res.json({
      success: true,
      client: sanitizeClientForPublic(client),
      botConfig: computeClientBotConfig(client),
      enabledPanels: computeClientEnabledPanels(client)
    });
  });

  app.post('/api/agency/demo-access', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const whatsapp = String(req.body?.whatsapp || '').trim();
    if (!email || !email.includes('@') || !whatsapp || whatsapp.length < 6) {
      return res.status(400).json({ success: false, error: 'Ingresá un email válido y tu número de WhatsApp.' });
    }
    const db = readAgencyDB();
    db.demoLeads = db.demoLeads || [];
    db.demoLeads.unshift({
      id: `lead_${Date.now().toString(36)}`,
      email,
      whatsapp,
      createdAt: new Date().toISOString()
    });
    // Ruta pública: se guardan los últimos 500 para que nadie pueda inflar la base mandando formularios.
    if (db.demoLeads.length > 500) db.demoLeads.length = 500;
    addAdminNotification(db, 'demo_lead', 'Nuevo acceso al Panel Demo', `${email} · WhatsApp: ${whatsapp}`);
    // Solo el cliente demo. Antes, si no existía, devolvía el token del primer cliente real (acceso a su cuenta).
    const demoClient = db.clients.find(c => c.id === 'cli_palermo_ba' || c.token === 'tok_palermo_demo');
    saveAgencyDB(db);
    if (!demoClient) return res.status(404).json({ success: false, error: 'Demo no disponible.' });
    res.json({ success: true, token: demoClient.token, client: sanitizeClientForPublic(demoClient) });
  });

  const LOCAL_GOOGLE_CLIENT_ID = (db = null) => {
    const settingsId = db?.settings?.googleClientId;
    const configured = String(settingsId || process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
    const legacyClientIds = new Set([
      '482874510943-sdkeab49ci0g8frs65npb6l4g1bfeih4.apps.googleusercontent.com'
    ]);
    if (!configured || legacyClientIds.has(configured)) {
      return '952566161541-qeuesvhhrgn13us4av1fi7dbov8gjita.apps.googleusercontent.com';
    }
    return configured;
  };
  const LOCAL_ADMIN_GOOGLE_EMAILS = () => {
    const envList = String(process.env.ADMIN_GOOGLE_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    return new Set([...DEFAULT_ADMIN_GOOGLE_EMAILS, ...envList]);
  };

  async function verifyLocalGoogleIdToken(idToken, db = null) {
    if (!idToken || typeof idToken !== 'string') throw new Error('Token de Google inválido.');
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, { signal: AbortSignal.timeout(10_000) });
    const payload = await r.json().catch(() => ({}));
    if (!r.ok) {
      const reason = payload?.error_description || payload?.error || `HTTP ${r.status}`;
      throw new Error(`No se pudo verificar el token de Google (${reason}).`);
    }
    const expectedAud = LOCAL_GOOGLE_CLIENT_ID(db);
    if (expectedAud && payload.aud !== expectedAud) {
      throw new Error(`Google Client ID no coincide (esperado ${expectedAud.slice(0, 16)}…, recibido ${String(payload.aud || '').slice(0, 16)}…).`);
    }
    if (!['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss)) throw new Error('Emisor de Google inválido.');
    if (!payload.email) throw new Error('Cuenta de Google sin email.');
    // Igual que en la nube: un email sin verificar no alcanza para entrar como ese cliente o como admin.
    if (payload.email_verified !== true && payload.email_verified !== 'true') throw new Error('El email de Google no está verificado.');
    return {
      sub: String(payload.sub || ''),
      email: String(payload.email || '').trim().toLowerCase(),
      name: String(payload.name || payload.given_name || payload.email.split('@')[0]).trim(),
      picture: String(payload.picture || '').trim()
    };
  }

  app.get('/api/agency/auth/google-config', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, clientId: LOCAL_GOOGLE_CLIENT_ID(db) });
  });

  app.post('/api/agency/auth/google', async (req, res) => {
    try {
      const { credential, mode = 'client' } = req.body || {};
      const db = readAgencyDB();
      const profile = await verifyLocalGoogleIdToken(credential, db);

      if (mode === 'admin') {
        const allowed = LOCAL_ADMIN_GOOGLE_EMAILS();
        (db.settings?.adminEmails || []).forEach(e => { if (e) allowed.add(String(e).trim().toLowerCase()); });
        if (!allowed.has(profile.email)) {
          return res.status(403).json({
            success: false,
            error: `La cuenta ${profile.email} no tiene permisos de Dirección.`
          });
        }
        return res.json({
          success: true,
          token: issueAdminToken(),
          expiresIn: 12 * 60 * 60,
          user: { email: profile.email, name: profile.name, picture: profile.picture, role: 'admin' }
        });
      }

      db.clients = db.clients || [];
      let client = db.clients.find(c =>
        (c.googleSub && c.googleSub === profile.sub) ||
        (c.email && String(c.email).trim().toLowerCase() === profile.email)
      );
      let isNewUser = false;
      if (!client) {
        isNewUser = true;
        const baseHandle = profile.email.split('@')[0].replace(/[^a-z0-9._]/gi, '').toLowerCase() || 'marca';
        client = {
          id: `cli_g_${Date.now().toString(36)}`,
          token: `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`,
          googleSub: profile.sub,
          businessName: profile.name,
          contactName: profile.name,
          email: profile.email,
          whatsapp: '',
          igHandle: baseHandle,
          niche: 'Marca Digital',
          profilePicUrl: profile.picture || '',
          createdAt: new Date().toISOString(),
          authProvider: 'google',
          billing: { paymentStatus: 'pending', monthlyUSD: 0, currency: 'USD' },
          enabledPanels: { redes: true },
          metrics: { followers: 0, reach: 0, interactions: 0 },
          objectives: [],
          uploads: [],
          posts: [],
          recommendations: []
        };
        db.clients.unshift(client);
        addAdminNotification(db, 'new_client_google', `Nuevo registro con Google: ${profile.name}`, `${profile.email} ingresó al Panel de Clientes.`);
        saveAgencyDB(db);
      } else {
        let dirty = false;
        if (!client.googleSub && profile.sub) { client.googleSub = profile.sub; dirty = true; }
        if (!client.profilePicUrl && profile.picture) { client.profilePicUrl = profile.picture; dirty = true; }
        if (!client.token) { client.token = `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`; dirty = true; }
        if (dirty) saveAgencyDB(db);
      }

      res.json({
        success: true,
        token: client.token,
        client: sanitizeClientForPublic(client),
        isNewUser,
        user: { email: profile.email, name: profile.name, picture: profile.picture }
      });
    } catch (err) {
      res.status(401).json({ success: false, error: err?.message || 'Error autenticando con Google.' });
    }
  });
  return { LOCAL_GOOGLE_CLIENT_ID };
}
