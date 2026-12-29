// WhatsApp por cliente (conexión, números, webhook), asesor de crecimiento y mesas redondas/revisión diaria automáticas
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import path from 'path';
import { readAgencyDB, saveAgencyDB, DATA_DIR } from '../agency-manager.mjs';
import { callFreeLlmApi } from '../llm-router.mjs';
import { buildTrainedSystemPrompt } from '../agency-ai-bible.mjs';
import { shouldRunContinuousRoundtable, runGrowthRoundtable } from '../team-chat-bus.mjs';
import { listIdeas as listVideoIdeas, generateIdeasForProfile, reviewIdeasWithAI } from '../video-idea-bank.mjs';
import { getClientGrowthSnapshot, analyzeClientGrowth } from '../growth-metrics-advisor.mjs';
import {
  defaultVerifyToken, publicWhatsappConfig, connectWhatsappFromSignup, normalizeWhatsappConfig,
  listWabaPhoneNumbers, generateWhatsappReply, whatsappMissingSteps, sendWhatsappCloudText
} from '../whatsapp-service.mjs';
import { resolveMetaConfig } from '../meta-instagram-api.mjs';
import { pcAllows } from '../pc-roles.mjs';

export function mountWhatsappGrowthRoutes(app, deps) {
  const {
    teamChatPath, contentQueue, ideaBankPath, salaTrabajo
  } = deps;

  // ═══════════════════════════════════════════════════════════════
  // 💬 WhatsApp Business Cloud API (Meta) + Agente Julieta Morales
  // ═══════════════════════════════════════════════════════════════
  const whatsappSetupInfo = (req, db) => {
    const meta = resolveMetaConfig(db?.settings);
    const proto = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
    return {
      appId: meta.appId || process.env.WHATSAPP_APP_ID || '774728925442791',
      configId: String(process.env.WHATSAPP_EMBEDDED_CONFIG_ID || '1019039360858666'),
      canUseQr: Boolean(meta.appId && meta.appSecret),
      // Meta exige una URL pública: en local hay que publicar el puente (túnel) o usar el dominio de producción
      webhookUrl: String(process.env.WHATSAPP_WEBHOOK_URL || `${proto}://${req.get('host')}/api/agency/whatsapp/webhook`),
      verifyToken: defaultVerifyToken()
    };
  };

  app.get('/api/agency/admin/clients/:id/whatsapp', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    return res.json({
      success: true,
      whatsapp: publicWhatsappConfig(client.whatsappConfig),
      recentLog: Array.isArray(client.whatsappLog) ? client.whatsappLog.slice(0, 20) : [],
      setup: whatsappSetupInfo(req, db)
    });
  });

  // Alta por QR (Embedded Signup de Meta): canje del código, registro del número y suscripción del webhook
  app.post('/api/agency/admin/clients/:id/whatsapp/connect-code', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const meta = resolveMetaConfig(db?.settings);
      if (!meta.appId || !meta.appSecret) {
        return res.status(400).json({ success: false, error: 'Falta configurar META_APP_ID y META_APP_SECRET para conectar por QR.' });
      }
      const code = String(req.body?.code || '').trim();
      if (!code) return res.status(400).json({ success: false, error: 'Meta no devolvió el código de autorización.' });
      const out = await connectWhatsappFromSignup({
        code,
        wabaId: req.body?.wabaId || '',
        phoneNumberId: req.body?.phoneNumberId || '',
        appId: meta.appId,
        appSecret: meta.appSecret,
        pin: req.body?.pin || ''
      });
      client.whatsappConfig = normalizeWhatsappConfig(out.patch, client.whatsappConfig);
      saveAgencyDB(db);
      const failed = out.steps.filter(s => !s.ok);
      return res.json({
        success: true,
        whatsapp: publicWhatsappConfig(client.whatsappConfig),
        steps: out.steps,
        warning: failed.length
          ? `Quedó guardado, pero revisá: ${failed.map(s => `${s.step}${s.detail ? ` (${s.detail})` : ''}`).join(', ')}.`
          : ''
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/clients/:id/whatsapp/numbers', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const cfg = normalizeWhatsappConfig(client.whatsappConfig);
      if (!cfg.wabaId || !cfg.accessToken) {
        return res.status(400).json({ success: false, error: 'Primero conectá la cuenta (falta WABA ID o token).' });
      }
      const numbers = await listWabaPhoneNumbers({ wabaId: cfg.wabaId, accessToken: cfg.accessToken });
      return res.json({ success: true, numbers });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/whatsapp/disconnect', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    client.whatsappConfig = {
      ...normalizeWhatsappConfig({}, client.whatsappConfig),
      enabled: false,
      accessToken: '',
      phoneNumberId: '',
      wabaId: '',
      displayPhone: '',
      verifiedName: '',
      connectedAt: ''
    };
    saveAgencyDB(db);
    return res.json({ success: true, whatsapp: publicWhatsappConfig(client.whatsappConfig) });
  });

  app.put('/api/agency/admin/clients/:id/whatsapp', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    client.whatsappConfig = normalizeWhatsappConfig(req.body || {}, client.whatsappConfig);
    saveAgencyDB(db);
    return res.json({ success: true, whatsapp: publicWhatsappConfig(client.whatsappConfig) });
  });

  app.post('/api/agency/admin/clients/:id/whatsapp/test-reply', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const message = String(req.body?.message || '').trim();
      if (!message) return res.status(400).json({ success: false, error: 'Escribí un mensaje de prueba.' });
      const out = await generateWhatsappReply({ client, incomingText: message, history: req.body?.history || [] });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Guía interactiva paso a paso con Lucas Cabrera para conectar WhatsApp real
  app.post('/api/agency/admin/clients/:id/whatsapp/guide', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const question = String(req.body?.question || 'Guiame paso a paso para conectar WhatsApp real.').trim();
      const pub = publicWhatsappConfig(client.whatsappConfig);
      const setup = whatsappSetupInfo(req, db);
      const missing = whatsappMissingSteps(pub);
      const systemPrompt = buildTrainedSystemPrompt('system_auditor', {
        extraRules: 'Sos Lucas Cabrera acompañando al dueño paso a paso para conectar un número REAL de WhatsApp Business (API Oficial de Meta) en este panel. Hablá en español rioplatense claro, cálido, práctico, SIN jerga complicada. Respondé en 3 a 5 líneas cortas concretas indicando exactamente el próximo clic o dato que falta.'
      });
      const userPrompt = [
        `Cliente: ${client.businessName || client.name}.`,
        `Estado actual: ${pub.connected ? 'CONECTADO' : 'Faltan datos'}.`,
        missing.length ? `Pendiente: ${missing.join(', ')}.` : 'Todo cargado, falta solo verificar el webhook en Meta Developers y mandar un mensaje de prueba.',
        `El botón "Conectar WhatsApp con QR" hace todo solo (token, registro del número y webhook).${setup.canUseQr ? '' : ' OJO: falta META_APP_ID/META_APP_SECRET, así que el QR no va a poder completar la conexión.'}`,
        `Si lo hace a mano: Webhook URL ${setup.webhookUrl}. Verify token: ${pub.verifyToken}.`,
        `Pregunta del dueño: "${question}"`
      ].join('\n');
      const ai = await callFreeLlmApi({ systemPrompt, userPrompt, profile: 'fast', temperature: 0.45, maxTokens: 320, timeoutMs: 20_000 });
      const reply = String(ai?.text || '').trim()
        || (missing.length
          ? `Vamos paso a paso 😊 Ahora mismo te falta cargar: ${missing.join(', ')}. Entrá a developers.facebook.com → tu App → WhatsApp → Configuración de la API, copiá esos datos, pegalos a la izquierda y tocá "Guardar configuración".`
          : '¡Ya tenés todo cargado! Solo falta pegar la URL del webhook y el token de verificación en developers.facebook.com y mandarte un mensaje de prueba.');
      return res.json({ success: true, reply, missing, connected: pub.connected });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Verificación de webhook oficial de Meta WhatsApp
  app.get('/api/agency/whatsapp/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const db = readAgencyDB();
    const matches = (db.clients || []).some(c => c.whatsappConfig?.verifyToken && c.whatsappConfig.verifyToken === token)
      || token === (process.env.WHATSAPP_VERIFY_TOKEN || 'ks_whatsapp_verify');
    if (mode === 'subscribe' && matches) return res.status(200).send(String(challenge || ''));
    return res.sendStatus(403);
  });

  // Recepción de mensajes reales de WhatsApp → respuesta automática con Julieta si el cliente lo tiene habilitado
  app.post('/api/agency/whatsapp/webhook', async (req, res) => {
    res.sendStatus(200);
    try {
      const entry = req.body?.entry?.[0]?.changes?.[0]?.value;
      const phoneNumberId = String(entry?.metadata?.phone_number_id || '');
      const msg = entry?.messages?.[0];
      if (!phoneNumberId || !msg || msg.type !== 'text') return;
      const from = String(msg.from || '');
      const incomingText = String(msg.text?.body || '').trim();
      if (!from || !incomingText) return;
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.whatsappConfig?.enabled && c.whatsappConfig?.phoneNumberId === phoneNumberId);
      if (!client || !client.whatsappConfig?.autoReply) return;
      const out = await generateWhatsappReply({ client, incomingText });
      if (out.reply && client.whatsappConfig.accessToken) {
        await sendWhatsappCloudText({
          phoneNumberId,
          accessToken: client.whatsappConfig.accessToken,
          to: from,
          text: out.reply
        });
      }
      client.whatsappLog = [
        { at: new Date().toISOString(), from, incoming: incomingText, reply: out.reply, handoff: out.handoff },
        ...(Array.isArray(client.whatsappLog) ? client.whatsappLog : [])
      ].slice(0, 60);
      saveAgencyDB(db);
    } catch {}
  });

  // ═══════════════════════════════════════════════════════════════
  // 📊 Asesor Diario de Métricas Reales y Plan de Publicación
  // ═══════════════════════════════════════════════════════════════
  const growthHistoryPath = path.join(DATA_DIR, 'growth-metrics-history.json');

  app.get('/api/agency/admin/growth-advisor', (req, res) => {
    try {
      const db = readAgencyDB();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const clientId = String(req.query?.clientId || '').trim();
      if (clientId) {
        const client = clients.find(c => c.id === clientId);
        if (!client) return res.status(404).json({ success: false, error: 'Perfil no encontrado.' });
        return res.json({ success: true, ...getClientGrowthSnapshot(clientId, { client, filePath: growthHistoryPath }) });
      }
      const all = clients.map(c => ({
        clientId: c.id,
        clientName: c.name || c.businessName,
        ...getClientGrowthSnapshot(c.id, { client: c, filePath: growthHistoryPath })
      }));
      return res.json({ success: true, clients: all });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/growth-advisor/analyze', async (req, res) => {
    try {
      const db = readAgencyDB();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const targetId = String(req.body?.clientId || '').trim();
      const targets = targetId ? clients.filter(c => c.id === targetId) : clients;
      if (!targets.length) return res.status(404).json({ success: false, error: 'Perfil no encontrado.' });
      const results = [];
      for (const client of targets) {
        const entry = await analyzeClientGrowth({ client, filePath: growthHistoryPath, useAI: req.body?.useAI !== false });
        results.push({ clientId: client.id, clientName: client.name || client.businessName, entry });
      }
      return res.json({ success: true, results });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  const checkContinuousRoundtable = () => {
    if (!pcAllows('principal')) return;
    if (deps.roundtableBusy) return;
    try {
      // Charla y mejora automática constante (cada 2 hs entre las 8:00 y 23:00 AR) sin que nadie apriete botones
      if (!shouldRunContinuousRoundtable(new Date(), teamChatPath, 120)) return;
      deps.roundtableBusy = true;
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const hourSlot = new Date().getHours();
      const pickClient = clients.length ? clients[hourSlot % clients.length] : null;
      const niche = String(pickClient?.niche || 'trading').trim();
      runGrowthRoundtable({ niche, db, queueItems, filePath: teamChatPath })
        .then(async () => {
          if (pickClient && !deps.ideaBankBusy) {
            deps.ideaBankBusy = true;
            try {
              const snap = listVideoIdeas({ clientId: pickClient.id, filePath: ideaBankPath });
              const readyCount = (snap.counts?.lista || 0) + (snap.counts?.aprobada || 0);
              if (readyCount < 3) {
                await generateIdeasForProfile({ client: pickClient, count: 2, filePath: ideaBankPath });
              }
              // Auto-revisión y auto-aprobación (80+ aprobada y rutada a su sector; <65 en revisión)
              await reviewIdeasWithAI({ clientId: pickClient.id, limit: 8, filePath: ideaBankPath });
              // Estudio diario de métricas reales guardado en el historial de aprendizaje
              await analyzeClientGrowth({ client: pickClient, filePath: growthHistoryPath, useAI: true });
            } finally {
              deps.ideaBankBusy = false;
            }
          }
        })
        .catch(() => {})
        .finally(() => { deps.roundtableBusy = false; });
    } catch {
      deps.roundtableBusy = false;
    }
  };
  setTimeout(checkContinuousRoundtable, 90_000).unref();
  setInterval(checkContinuousRoundtable, 20 * 60_000).unref();

  // Revisión automática 1 vez por día (después de las 9:00 AR, alternando Gemini y Claude)
  let salaReviewBusy = false;
  const checkDailySalaReview = () => {
    if (!pcAllows('principal')) return;
    if (salaReviewBusy) return;
    try {
      if (!salaTrabajo.shouldRunAutoDailyReview()) return;
      salaReviewBusy = true;
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      salaTrabajo.runBossReview({ db, queueItems, origin: 'auto_daily' })
        .catch(() => {})
        .finally(() => { salaReviewBusy = false; });
    } catch {
      salaReviewBusy = false;
    }
  };
  setTimeout(checkDailySalaReview, 90_000).unref();
  setInterval(checkDailySalaReview, 30 * 60_000).unref();
}
