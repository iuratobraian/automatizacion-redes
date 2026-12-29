// Soporte (tickets) y tiendas TiendaCloud
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import crypto from 'crypto';
import { readAgencyDB, saveAgencyDB, addAdminNotification, sanitizeClientForPublic } from '../agency-manager.mjs';

export function mountSupportTiendaCloudRoutes(app, deps) {
  const {
    getClientTokenFromReq, isAdminToken
  } = deps;

  app.post('/api/agency/client/recommendations/:recId/ack', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Token requerido' });
    const rec = (client.recommendations || []).find(r => r.id === req.params.recId);
    if (!rec) return res.status(404).json({ success: false, error: 'Recomendación no encontrada' });
    rec.readAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, recommendation: rec });
  });

  app.post('/api/agency/support/tickets', (req, res) => {
    const { name, email, whatsapp, category, subject, message, priority } = req.body || {};
    if (!message || String(message).trim().length < 5) {
      return res.status(400).json({ success: false, error: 'Contanos brevemente tu consulta o inconveniente.' });
    }
    const db = readAgencyDB();
    const token = getClientTokenFromReq(req);
    const client = token ? db.clients.find(c => c.token === token) : null;
    db.supportTickets = db.supportTickets || [];
    const nowIso = new Date().toISOString();
    const cleanMsg = String(message).trim();
    const cleanSubject = String(subject || cleanMsg.slice(0, 70)).trim();
    const ticket = {
      id: `tkt_${Date.now().toString(36)}`,
      clientId: client ? client.id : null,
      name: String(name || client?.contactName || client?.businessName || 'Visitante').trim(),
      email: String(email || client?.email || '').trim().toLowerCase(),
      whatsapp: String(whatsapp || client?.whatsapp || '').trim(),
      category: String(category || 'other').trim(),
      subject: cleanSubject,
      priority: priority === 'vip' || client?.billing?.paymentStatus === 'paid' ? 'vip' : 'normal',
      status: 'open',
      createdAt: nowIso,
      updatedAt: nowIso,
      messages: [
        {
          id: `msg_${Date.now().toString(36)}_u`,
          sender: 'user',
          senderName: String(name || client?.contactName || client?.businessName || 'Cliente').trim(),
          text: cleanMsg,
          isAutomated: false,
          createdAt: nowIso
        },
        {
          id: `msg_${Date.now().toString(36)}_sys`,
          sender: 'system',
          senderName: '🤖 Asistente Karen Studio',
          text: '¡Recibimos tu reclamo/consulta! Nuestro equipo de soporte ya fue notificado y te responderá por este mismo chat a la brevedad.',
          isAutomated: true,
          createdAt: new Date(Date.now() + 1000).toISOString()
        }
      ]
    };
    db.supportTickets.unshift(ticket);
    addAdminNotification(db, 'support_ticket', `🛟 Nuevo reclamo de soporte (${ticket.category})`, `${ticket.name}: ${cleanSubject.slice(0, 80)}`);
    saveAgencyDB(db);
    res.json({ success: true, ticket });
  });

  app.get('/api/agency/client/support', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Token requerido' });
    const tickets = (db.supportTickets || [])
      .filter(t => t.clientId === client.id || (client.email && String(t.email || '').toLowerCase() === String(client.email).toLowerCase()))
      .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
    res.json({ success: true, tickets });
  });

  app.get('/api/agency/support/tickets/:id', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const isAdmin = isAdminToken(token);
    const client = !isAdmin && token ? db.clients.find(c => c.token === token) : null;
    const ticket = (db.supportTickets || []).find(t => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket no encontrado' });
    if (!isAdmin && (!client || (ticket.clientId !== client.id && String(ticket.email || '').toLowerCase() !== String(client.email || '').toLowerCase()))) {
      return res.status(403).json({ success: false, error: 'Sin acceso a este ticket' });
    }
    res.json({ success: true, ticket });
  });

  app.post('/api/agency/support/tickets/:id/messages', (req, res) => {
    const token = getClientTokenFromReq(req);
    const text = String(req.body?.text || req.body?.message || '').trim();
    if (!text) return res.status(400).json({ success: false, error: 'Escribí un mensaje.' });
    const db = readAgencyDB();
    const isAdmin = isAdminToken(token);
    const client = !isAdmin && token ? db.clients.find(c => c.token === token) : null;
    if (!isAdmin && !client) return res.status(401).json({ success: false, error: 'Sesión requerida' });
    const ticket = (db.supportTickets || []).find(t => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket no encontrado' });
    const nowIso = new Date().toISOString();
    ticket.messages = Array.isArray(ticket.messages) ? ticket.messages : [];
    ticket.messages.push({
      id: `msg_${Date.now().toString(36)}`,
      sender: isAdmin ? 'admin' : 'user',
      senderName: isAdmin ? '🛡️ Soporte Karen Studio' : (client?.contactName || client?.businessName || ticket.name || 'Cliente'),
      text,
      isAutomated: false,
      createdAt: nowIso
    });
    ticket.updatedAt = nowIso;
    if (ticket.status !== 'closed') {
      ticket.status = isAdmin ? 'pending_user' : 'pending_admin';
    }
    if (!isAdmin) {
      addAdminNotification(db, 'support_reply', `💬 Respuesta en reclamo: ${ticket.subject || ticket.id}`, `${ticket.name}: ${text.slice(0, 80)}`);
    }
    saveAgencyDB(db);
    res.json({ success: true, ticket });
  });

  app.get('/api/agency/admin/support', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, tickets: db.supportTickets || [] });
  });

  app.get('/api/agency/admin/clients/:id/portal-session', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (!client.token) {
      client.token = `tok_${crypto.randomBytes(18).toString('hex')}`;
      saveAgencyDB(db);
    }
    res.json({ success: true, token: client.token, client: sanitizeClientForPublic(client), preview: true });
  });

  app.get('/api/agency/admin/support/unread-count', (req, res) => {
    const db = readAgencyDB();
    const openCount = (db.supportTickets || []).filter(t => t.status === 'open' || t.status === 'pending_admin').length;
    res.json({ success: true, count: openCount });
  });

  app.put('/api/agency/admin/support/:id', (req, res) => {
    const db = readAgencyDB();
    const t = (db.supportTickets || []).find(x => x.id === req.params.id);
    if (!t) return res.status(404).json({ success: false, error: 'Ticket no encontrado' });
    if (req.body?.status) t.status = String(req.body.status);
    if (req.body?.reply && String(req.body.reply).trim()) {
      t.messages = t.messages || [];
      t.messages.push({ id: `msg_${Date.now().toString(36)}`, sender: 'admin', senderName: '🛡️ Soporte Karen Studio', text: String(req.body.reply).trim(), createdAt: new Date().toISOString() });
    }
    t.updatedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, ticket: t });
  });

  // ── TIENDACLOUD OPERATIONAL BRIDGE (LOCAL PROXY) ────────────────────────
  const TC_CONVEX_SITE = (process.env.TIENDACLOUD_CONVEX_SITE_URL || 'https://rare-pika-277.convex.site').replace(/\/+$/, '');
  const TC_BRIDGE_KEY = process.env.TIENDACLOUD_AGENCY_BRIDGE_SECRET || ''; // definido en .env.local

  async function callLocalTiendaCloudBridge(endpoint, { method = 'GET', body = null } = {}) {
    const r = await fetch(`${TC_CONVEX_SITE}${endpoint}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-agency-bridge-key': TC_BRIDGE_KEY },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.success === false) {
      throw new Error(data.error || `TiendaCloud bridge HTTP ${r.status}`);
    }
    return data;
  }

  app.get('/api/agency/admin/tiendacloud/stores', async (req, res) => {
    try { res.json(await callLocalTiendaCloudBridge('/api/agency/tiendacloud/stores')); }
    catch (err) { res.status(502).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/tiendacloud/stores', async (req, res) => {
    try {
      const payload = req.body || {};
      const data = await callLocalTiendaCloudBridge('/api/agency/tiendacloud/stores', { method: 'POST', body: payload });
      if (payload.agencyClientId && data.store?.slug) {
        const db = readAgencyDB();
        const client = (db.clients || []).find(c => c.id === payload.agencyClientId);
        if (client) {
          client.tiendacloudSlug = data.store.slug;
          client.enabledPanels = { ...(client.enabledPanels || {}), tienda: true };
          client.socialLinks = {
            ...(client.socialLinks || {}),
            storeUrl: data.store.customDomain
              ? (data.store.customDomain.startsWith('http') ? data.store.customDomain : `https://${data.store.customDomain}`)
              : data.store.vercelUrl
          };
          saveAgencyDB(db);
        }
      }
      res.json(data);
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.get('/api/agency/admin/tiendacloud/store/:slug', async (req, res) => {
    try {
      const data = await callLocalTiendaCloudBridge(`/api/agency/tiendacloud/store?slug=${encodeURIComponent(req.params.slug)}`);
      res.json(data);
    } catch (err) { res.status(404).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/tiendacloud/store/:slug/products', async (req, res) => {
    try {
      const data = await callLocalTiendaCloudBridge('/api/agency/tiendacloud/products/upsert', {
        method: 'POST',
        body: { storeSlug: req.params.slug, product: req.body }
      });
      res.json(data);
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/tiendacloud/store/:slug/stock', async (req, res) => {
    try {
      const data = await callLocalTiendaCloudBridge('/api/agency/tiendacloud/products/stock', {
        method: 'POST',
        body: { storeSlug: req.params.slug, ...(req.body || {}) }
      });
      res.json(data);
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.delete('/api/agency/admin/tiendacloud/store/:slug/products/:productId', async (req, res) => {
    try {
      const data = await callLocalTiendaCloudBridge('/api/agency/tiendacloud/products/delete', {
        method: 'POST',
        body: { storeSlug: req.params.slug, productId: req.params.productId }
      });
      res.json(data);
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/tiendacloud/store/:slug/orders/:orderId/status', async (req, res) => {
    try {
      const data = await callLocalTiendaCloudBridge('/api/agency/tiendacloud/orders/status', {
        method: 'POST',
        body: { storeSlug: req.params.slug, orderId: req.params.orderId, status: req.body?.status }
      });
      res.json(data);
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/tiendacloud/clients/:clientId/link', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.clientId);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const slug = String(req.body?.slug || req.body?.storeSlug || '').trim().toLowerCase();
      client.tiendacloudSlug = slug;
      if (slug) {
        client.enabledPanels = { ...(client.enabledPanels || {}), tienda: true };
        client.socialLinks = {
          ...(client.socialLinks || {}),
          storeUrl: req.body?.storeUrl || `https://tiendacloud-portal.vercel.app/tienda/${slug}`
        };
        try {
          await callLocalTiendaCloudBridge('/api/agency/tiendacloud/stores', {
            method: 'POST',
            body: { slug, name: client.businessName || client.name, agencyManaged: true, agencyClientId: client.id }
          });
        } catch {}
      }
      saveAgencyDB(db);
      res.json({ success: true, client: sanitizeClientForPublic(client) });
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.get('/api/agency/client/tiendacloud', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Token requerido' });
    const slug = (client.tiendacloudSlug || '').trim();
    if (!slug) return res.json({ success: true, linked: false, store: null });
    try {
      const data = await callLocalTiendaCloudBridge(`/api/agency/tiendacloud/store?slug=${encodeURIComponent(slug)}`);
      res.json({ success: true, linked: true, ...data });
    } catch (err) {
      res.json({ success: true, linked: true, slug, error: err.message, summary: null });
    }
  });
}
