/**
 * whatsapp-service.mjs — Integración lista de WhatsApp Business Cloud API (Meta) + Agente Julieta Morales.
 * ──────────────────────────────────────────────────────────────────────────────
 * Permite habilitar WhatsApp por cliente, guardar su configuración de API oficial de Meta,
 * recibir mensajes por webhook y contestar de forma humana y útil usando el mismo agente
 * entrenado de DMs (`dm_assistant` / Julieta Morales).
 */
// Alta por QR (Embedded Signup), firma del webhook y utilidades de Graph: fuente única compartida
// con la API de producción para que el panel se comporte igual en el puente local y en Vercel.
export {
  connectWhatsappFromSignup,
  listWabaPhoneNumbers,
  verifyMetaSignature,
  whatsappMissingSteps,
  defaultVerifyToken
} from './karen-agency-vercel/api/_shared/whatsapp-agent.mjs';

import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { callFreeLlmApi } from './llm-router.mjs';
import { classifyPrivateMessage } from './gemini-decisions.mjs';

export function normalizeWhatsappConfig(raw = {}, prev = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const old = prev && typeof prev === 'object' ? prev : {};
  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : Boolean(old.enabled),
    autoReply: src.autoReply !== undefined ? Boolean(src.autoReply) : (old.autoReply !== false),
    displayPhone: String(src.displayPhone ?? old.displayPhone ?? '').trim().slice(0, 40),
    phoneNumberId: String(src.phoneNumberId ?? old.phoneNumberId ?? '').trim().slice(0, 80),
    wabaId: String(src.wabaId ?? old.wabaId ?? '').trim().slice(0, 80),
    // No sobrescribir un token guardado si llega vacío o enmascarado
    accessToken: (src.accessToken && !String(src.accessToken).startsWith('••'))
      ? String(src.accessToken).trim().slice(0, 500)
      : String(old.accessToken || ''),
    verifyToken: String(src.verifyToken ?? old.verifyToken ?? 'ks_whatsapp_verify').trim().slice(0, 120),
    welcomeMessage: String(src.welcomeMessage ?? old.welcomeMessage ?? '¡Hola! Soy parte del equipo, contame en qué te puedo ayudar hoy.').trim().slice(0, 400),
    handoffKeyword: String(src.handoffKeyword ?? old.handoffKeyword ?? 'ASESOR').trim().slice(0, 40),
    verifiedName: String(src.verifiedName ?? old.verifiedName ?? '').trim().slice(0, 120),
    source: String(src.source ?? old.source ?? 'manual').trim().slice(0, 20),
    connectedAt: String(src.connectedAt ?? old.connectedAt ?? '').trim().slice(0, 40),
    updatedAt: new Date().toISOString()
  };
}

export function publicWhatsappConfig(cfg = {}) {
  const c = normalizeWhatsappConfig(cfg);
  return {
    enabled: c.enabled,
    autoReply: c.autoReply,
    displayPhone: c.displayPhone,
    phoneNumberId: c.phoneNumberId,
    wabaId: c.wabaId,
    hasAccessToken: Boolean(c.accessToken),
    verifyToken: c.verifyToken,
    welcomeMessage: c.welcomeMessage,
    handoffKeyword: c.handoffKeyword,
    verifiedName: c.verifiedName,
    source: c.source,
    connectedAt: c.connectedAt,
    connected: Boolean(c.enabled && c.phoneNumberId && c.accessToken),
    updatedAt: c.updatedAt
  };
}

/**
 * Genera una respuesta humana, cercana y útil para WhatsApp usando a Julieta Morales (dm_assistant).
 */
export async function generateWhatsappReply({
  client = {},
  incomingText = '',
  history = [],
  llmFn = callFreeLlmApi,
  classifyFn = classifyPrivateMessage
} = {}) {
  const text = String(incomingText || '').trim();
  if (!text) return { reply: '', handoff: false, model: '' };

  const cfg = normalizeWhatsappConfig(client.whatsappConfig);
  const kw = String(cfg.handoffKeyword || 'ASESOR').toLowerCase();
  if (kw && text.toLowerCase().includes(kw)) {
    return {
      reply: '¡Perfecto! Ya le aviso a una persona del equipo para que siga tu consulta ahora mismo.',
      handoff: true,
      model: 'regla-derivacion'
    };
  }

  // Clasificación rápida (Gemini Decisions) para detectar derivación humana, reclamo, spam o lead caliente
  const classification = typeof classifyFn === 'function'
    ? await classifyFn(text, { channel: 'whatsapp', niche: client.niche || 'general', history }).catch(() => null)
    : null;
  if (classification?.needsHuman) {
    return {
      reply: '¡Gracias por avisarnos! Ya le paso tu mensaje a una persona del equipo para que te ayude de forma directa.',
      handoff: true,
      model: classification.engine || 'decisions',
      classification
    };
  }
  if (classification?.isSpamOrAbuse && classification.spamScore >= 85) {
    return {
      reply: '',
      handoff: false,
      blockedSpam: true,
      model: classification.engine || 'decisions',
      classification
    };
  }

  const systemPrompt = buildTrainedSystemPrompt('dm_assistant', {
    niche: client.niche || 'general',
    client,
    extraRules: [
      `Estás atendiendo WhatsApp para "${client.name || client.businessName || 'la marca'}" (nicho: ${client.niche || 'general'}).`,
      'TONO OBLIGATORIO: Sé MUY cálida, simpática, cercana y genuinamente humana, como una persona amable que disfruta ayudar por WhatsApp. NUNCA respondas cortante ("Estoy bien, gracias. Decime, ¿en qué te puedo ayudar?" está PROHIBIDO).',
      'Ejemplo de calidez: "¡Hola! Todo súper bien por acá, qué bueno que me escribís 😊 Contame tranqui qué consulta tenés así te doy una mano."',
      'Escribí 2 frases naturales y fluidas en español rioplatense (vos), con 1 emoji sutil cuando acompañe el saludo o la calidez. Primero conectá y ayudá, después hacé UNA pregunta amable para seguir charlando.',
      `Si pide hablar con una persona o cerrar una compra/reunión compleja, contale con buena onda que ya le pasás el chat a alguien del equipo (o que puede escribir "${cfg.handoffKeyword}").`,
      'Nunca inventes precios ni promesas falsas. Sin nombres técnicos.'
    ].join('\n')
  });

  const histLine = (Array.isArray(history) ? history : []).slice(-6)
    .map(m => `${m.role === 'user' ? 'Cliente' : 'Asistente'}: ${String(m.text || '').slice(0, 220)}`)
    .join('\n');

  const userPrompt = [
    histLine ? `Conversación previa:\n${histLine}` : '',
    `Nuevo mensaje del cliente por WhatsApp: "${text}"`,
    'Respondé solo el texto del mensaje listo para enviar.'
  ].filter(Boolean).join('\n\n');

  const res = await llmFn({
    systemPrompt,
    userPrompt,
    profile: 'fast',
    temperature: 0.6,
    maxTokens: 220,
    timeoutMs: 20_000
  });

  const reply = String(res?.text || '').replace(/^["'“”]+|["'“”]+$/g, '').trim().slice(0, 500)
    || cfg.welcomeMessage;

  return {
    reply,
    handoff: false,
    model: res?.model || 'respaldo',
    classification: classification || null
  };
}

/**
 * Envía un mensaje de texto real a través de WhatsApp Business Cloud API (Meta Graph v21.0).
 */
export async function sendWhatsappCloudText({ phoneNumberId, accessToken, to, text } = {}) {
  if (!phoneNumberId || !accessToken || !to || !text) {
    throw new Error('Faltan credenciales de WhatsApp Cloud API (phoneNumberId, accessToken, destinatario o texto).');
  }
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: String(to).replace(/\D/g, ''),
      type: 'text',
      text: { body: String(text).slice(0, 4096) }
    })
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Error WhatsApp API (${resp.status})`);
  }
  return data;
}
