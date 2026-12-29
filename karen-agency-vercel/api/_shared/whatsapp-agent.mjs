/**
 * whatsapp-agent.mjs — WhatsApp Business Cloud API (Meta) para la API de producción (Vercel).
 * ──────────────────────────────────────────────────────────────────────────────
 * Gemelo serverless de whatsapp-service.mjs (puente local). Incluye además el alta por QR
 * (Embedded Signup): canje del código de Meta por un token, registro del número y
 * suscripción del webhook, que es lo que deja el número REALMENTE conectado.
 *
 * No depende de módulos del puente local: usa fetch y una función de IA inyectada.
 */
import crypto from 'crypto';

const API_VERSION = String(process.env.META_API_VERSION || 'v21.0').replace(/^\/+|\/+$/g, '');
const GRAPH = `https://graph.facebook.com/${API_VERSION}`;

const txt = (v, max = 200) => String(v ?? '').trim().slice(0, max);

// ─────────────────────────────────────────────────────────────
// Configuración por cliente
// ─────────────────────────────────────────────────────────────
export function normalizeWhatsappConfig(raw = {}, prev = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const old = prev && typeof prev === 'object' ? prev : {};
  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : Boolean(old.enabled),
    autoReply: src.autoReply !== undefined ? Boolean(src.autoReply) : (old.autoReply !== false),
    displayPhone: txt(src.displayPhone ?? old.displayPhone ?? '', 40),
    phoneNumberId: txt(src.phoneNumberId ?? old.phoneNumberId ?? '', 80),
    wabaId: txt(src.wabaId ?? old.wabaId ?? '', 80),
    // Nunca pisar un token guardado con un valor vacío o enmascarado que llega del formulario
    accessToken: (src.accessToken && !String(src.accessToken).startsWith('••'))
      ? txt(src.accessToken, 500)
      : String(old.accessToken || ''),
    verifyToken: txt(src.verifyToken ?? old.verifyToken ?? defaultVerifyToken(), 120),
    welcomeMessage: txt(src.welcomeMessage ?? old.welcomeMessage ?? '¡Hola! Soy parte del equipo, contame en qué te puedo ayudar hoy.', 400),
    handoffKeyword: txt(src.handoffKeyword ?? old.handoffKeyword ?? 'ASESOR', 40),
    verifiedName: txt(src.verifiedName ?? old.verifiedName ?? '', 120),
    source: txt(src.source ?? old.source ?? 'manual', 20),
    connectedAt: txt(src.connectedAt ?? old.connectedAt ?? '', 40),
    updatedAt: new Date().toISOString()
  };
}

export function defaultVerifyToken() {
  return String(process.env.WHATSAPP_VERIFY_TOKEN || 'ks_whatsapp_verify').trim();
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

export function whatsappMissingSteps(pub = {}) {
  const missing = [];
  if (!pub.enabled) missing.push('activar la casilla "Habilitar sector WhatsApp"');
  if (!pub.phoneNumberId) missing.push('Phone Number ID');
  if (!pub.wabaId) missing.push('WABA ID');
  if (!pub.hasAccessToken) missing.push('Token de acceso oficial de Meta');
  return missing;
}

// ─────────────────────────────────────────────────────────────
// Seguridad del webhook (X-Hub-Signature-256)
// ─────────────────────────────────────────────────────────────
export function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) return { ok: true, skipped: true };
  const header = String(signatureHeader || '');
  if (!header.startsWith('sha256=') || !rawBody) return { ok: false, skipped: false };
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return { ok: false, skipped: false };
  return { ok: crypto.timingSafeEqual(a, b), skipped: false };
}

// ─────────────────────────────────────────────────────────────
// Llamadas a Graph API
// ─────────────────────────────────────────────────────────────
async function graph(pathOrUrl, { method = 'GET', accessToken = '', query = null, body = null, timeoutMs = 20_000 } = {}) {
  const base = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${GRAPH}/${String(pathOrUrl).replace(/^\/+/, '')}`;
  const url = new URL(base);
  if (query && typeof query === 'object') {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }
  const headers = { Accept: 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (body) headers['Content-Type'] = 'application/json';
  const resp = await fetch(url.toString(), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs)
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data?.error?.message || `Error de Meta (${resp.status})`);
    err.metaCode = data?.error?.code;
    err.metaSubcode = data?.error?.error_subcode;
    err.status = resp.status;
    throw err;
  }
  return data;
}

/** Canjea el código del Embedded Signup (QR) por un token de negocio. */
export async function exchangeWhatsappCode({ code, appId, appSecret } = {}) {
  if (!code) throw new Error('Falta el código de autorización de Meta.');
  if (!appId || !appSecret) throw new Error('Falta configurar META_APP_ID y META_APP_SECRET en el servidor.');
  const data = await graph('oauth/access_token', {
    query: { client_id: appId, client_secret: appSecret, code }
  });
  const accessToken = String(data?.access_token || '').trim();
  if (!accessToken) throw new Error('Meta no devolvió un token de acceso.');
  return { accessToken, tokenType: data?.token_type || '', expiresIn: data?.expires_in || 0 };
}

/** Descubre el WABA asociado al token cuando el navegador no lo informó. */
export async function discoverWabaId({ accessToken, appId, appSecret } = {}) {
  if (!accessToken || !appId || !appSecret) return '';
  try {
    const data = await graph('debug_token', {
      query: { input_token: accessToken, access_token: `${appId}|${appSecret}` }
    });
    const scopes = data?.data?.granular_scopes || [];
    const waba = scopes.find(s => s.scope === 'whatsapp_business_management')
      || scopes.find(s => s.scope === 'whatsapp_business_messaging');
    return String(waba?.target_ids?.[0] || '');
  } catch {
    return '';
  }
}

export async function listWabaPhoneNumbers({ wabaId, accessToken } = {}) {
  if (!wabaId || !accessToken) return [];
  const data = await graph(`${encodeURIComponent(wabaId)}/phone_numbers`, {
    accessToken,
    query: { fields: 'id,display_phone_number,verified_name,quality_rating,code_verification_status,platform_type' }
  });
  return Array.isArray(data?.data) ? data.data : [];
}

/** Registra el número en la Cloud API (obligatorio para poder enviar). */
export async function registerWhatsappNumber({ phoneNumberId, accessToken, pin } = {}) {
  const code = String(pin || process.env.WHATSAPP_REGISTER_PIN || '000000').replace(/\D/g, '').slice(0, 6).padStart(6, '0');
  return graph(`${encodeURIComponent(phoneNumberId)}/register`, {
    method: 'POST',
    accessToken,
    body: { messaging_product: 'whatsapp', pin: code }
  });
}

/** Suscribe nuestra app al WABA: sin esto Meta nunca manda los mensajes al webhook. */
export async function subscribeWabaApp({ wabaId, accessToken } = {}) {
  return graph(`${encodeURIComponent(wabaId)}/subscribed_apps`, { method: 'POST', accessToken });
}

/**
 * Flujo completo del botón "Conectar WhatsApp con QR":
 * código → token → número → registro → suscripción del webhook.
 * Devuelve el parche de configuración y el detalle de cada paso (los opcionales no cortan el alta).
 */
export async function connectWhatsappFromSignup({
  code,
  wabaId = '',
  phoneNumberId = '',
  appId,
  appSecret,
  pin = ''
} = {}) {
  const steps = [];
  const { accessToken } = await exchangeWhatsappCode({ code, appId, appSecret });
  steps.push({ step: 'token', ok: true });

  let waba = txt(wabaId, 80);
  if (!waba) {
    waba = await discoverWabaId({ accessToken, appId, appSecret });
    steps.push({ step: 'waba', ok: Boolean(waba), detail: waba ? 'descubierto desde el token' : 'no se pudo deducir' });
  } else {
    steps.push({ step: 'waba', ok: true, detail: 'informado por Meta en el navegador' });
  }

  let phone = txt(phoneNumberId, 80);
  let displayPhone = '';
  let verifiedName = '';
  if (waba) {
    try {
      const numbers = await listWabaPhoneNumbers({ wabaId: waba, accessToken });
      const picked = numbers.find(n => String(n.id) === phone) || numbers[0] || null;
      if (picked) {
        phone = String(picked.id);
        displayPhone = String(picked.display_phone_number || '');
        verifiedName = String(picked.verified_name || '');
      }
      steps.push({ step: 'numero', ok: Boolean(picked), detail: displayPhone || (phone ? 'id recibido del navegador' : 'sin números en la cuenta') });
    } catch (err) {
      steps.push({ step: 'numero', ok: false, detail: err.message });
    }
  }

  if (phone) {
    try {
      await registerWhatsappNumber({ phoneNumberId: phone, accessToken, pin });
      steps.push({ step: 'registro', ok: true });
    } catch (err) {
      // Si el número ya estaba registrado, Meta devuelve error pero se puede enviar igual
      steps.push({ step: 'registro', ok: false, detail: err.message });
    }
  }

  if (waba) {
    try {
      await subscribeWabaApp({ wabaId: waba, accessToken });
      steps.push({ step: 'webhook', ok: true });
    } catch (err) {
      steps.push({ step: 'webhook', ok: false, detail: err.message });
    }
  }

  return {
    steps,
    patch: {
      enabled: true,
      autoReply: true,
      accessToken,
      // Vacío = Meta no lo informó: se deja el valor que ya estaba guardado en vez de borrarlo
      ...(waba ? { wabaId: waba } : {}),
      ...(phone ? { phoneNumberId: phone } : {}),
      ...(displayPhone ? { displayPhone } : {}),
      ...(verifiedName ? { verifiedName } : {}),
      source: 'qr',
      connectedAt: new Date().toISOString()
    }
  };
}

/** Envío real de un mensaje de texto por la Cloud API. */
export async function sendWhatsappCloudText({ phoneNumberId, accessToken, to, text } = {}) {
  if (!phoneNumberId || !accessToken || !to || !text) {
    throw new Error('Faltan credenciales de WhatsApp Cloud API (phoneNumberId, accessToken, destinatario o texto).');
  }
  return graph(`${encodeURIComponent(phoneNumberId)}/messages`, {
    method: 'POST',
    accessToken,
    body: {
      messaging_product: 'whatsapp',
      to: String(to).replace(/\D/g, ''),
      type: 'text',
      text: { body: String(text).slice(0, 4096) }
    }
  });
}

// ─────────────────────────────────────────────────────────────
// Respuesta automática (Julieta Morales)
// ─────────────────────────────────────────────────────────────
export function buildWhatsappPrompt({ client = {}, incomingText = '', history = [], cfg = {} }) {
  const brand = client.businessName || client.name || 'la marca';
  const niche = client.niche || 'general';
  const histLine = (Array.isArray(history) ? history : []).slice(-6)
    .map(m => `${m.role === 'user' ? 'Cliente' : 'Asistente'}: ${String(m.text || '').slice(0, 220)}`)
    .join('\n');
  return [
    `Sos Julieta Morales, la persona que atiende el WhatsApp de "${brand}" (rubro: ${niche}).`,
    'TONO OBLIGATORIO: cálida, simpática, cercana y genuinamente humana, como alguien amable que disfruta ayudar por WhatsApp.',
    'PROHIBIDO responder cortante o robótico (ej: "Estoy bien, gracias. Decime, ¿en qué te puedo ayudar?").',
    'Escribí 2 frases naturales en español rioplatense (vos), con 1 emoji sutil cuando acompañe. Primero conectá y ayudá, después hacé UNA pregunta amable.',
    `Si piden hablar con una persona o cerrar una compra compleja, contales con buena onda que ya les pasás el chat a alguien del equipo (o que escriban "${cfg.handoffKeyword || 'ASESOR'}").`,
    'Nunca inventes precios, plazos ni promesas. Nada de lenguaje técnico.',
    histLine ? `\nConversación previa:\n${histLine}` : '',
    `\nNuevo mensaje del cliente por WhatsApp: "${String(incomingText).slice(0, 600)}"`,
    'Respondé SOLO el texto del mensaje listo para enviar, sin comillas ni encabezados.'
  ].filter(Boolean).join('\n');
}

/**
 * @param {Function} aiFn  función del servidor que recibe { promptText } y devuelve texto (callGeminiAI).
 */
export async function generateWhatsappReply({ client = {}, incomingText = '', history = [], aiFn = null } = {}) {
  const text = String(incomingText || '').trim();
  if (!text) return { reply: '', handoff: false, model: '' };

  const cfg = normalizeWhatsappConfig(client.whatsappConfig);
  const kw = String(cfg.handoffKeyword || '').toLowerCase();
  if (kw && text.toLowerCase().includes(kw)) {
    return {
      reply: '¡Perfecto! Ya le aviso a una persona del equipo para que siga tu consulta ahora mismo.',
      handoff: true,
      model: 'regla-derivacion'
    };
  }

  let reply = '';
  if (typeof aiFn === 'function') {
    try {
      const out = await aiFn({ promptText: buildWhatsappPrompt({ client, incomingText: text, history, cfg }) });
      reply = String(out || '').replace(/^["'“”]+|["'“”]+$/g, '').trim().slice(0, 900);
    } catch {}
  }
  if (!reply) reply = cfg.welcomeMessage;
  return { reply, handoff: false, model: reply ? 'ia' : 'respaldo' };
}
