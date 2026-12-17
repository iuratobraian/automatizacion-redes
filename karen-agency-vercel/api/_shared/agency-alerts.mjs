// Avisos al dueño de la agencia: notificación en el admin + mensaje de Telegram.
// Lo usan el puente local (agency-manager.mjs) y la nube (api/index.js).
// Telegram se activa solo si existen TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID.

import crypto from 'crypto';

// Tipos que también avisan al celular (altas, pagos y comprobantes)
export const PHONE_ALERT_TYPES = new Set([
  'new_client', 'new_quote', 'new_client_google', 'payment_proof', 'one_time_order',
  'extra_order', 'extra_checkout', 'payment_registered'
]);

const TYPE_TITLES = {
  new_client: '🎉 Nueva alta',
  new_quote: '📝 Nueva cotización',
  new_client_google: '🎉 Nuevo registro con Google',
  payment_proof: '💳 Comprobante recibido',
  one_time_order: '🛒 Nuevo pedido',
  extra_order: '🛒 Servicio extra pedido',
  extra_checkout: '🛒 Servicio extra pedido',
  payment_registered: '✅ Pago registrado'
};

const MAX_DEFAULT = 100;

function newId() {
  return `notif_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

/**
 * Arma una notificación normalizada. Acepta la forma de objeto
 * ({ clientId, clientName, type, message, title }) y la forma vieja posicional
 * (type, title, message) que usaban algunas rutas del puente.
 */
export function buildAdminNotification(input, title, message) {
  let n = input;
  if (typeof input === 'string') n = { type: input, title, message };
  n = n && typeof n === 'object' ? n : {};
  const type = String(n.type || 'info').slice(0, 60);
  const msg = String(n.message ?? '').slice(0, 600);
  const out = {
    ...n,
    id: n.id || newId(),
    clientId: n.clientId || null,
    clientName: String(n.clientName || '').slice(0, 120),
    type,
    message: n.title && msg && !msg.startsWith(String(n.title)) ? `${n.title} · ${msg}` : (msg || String(n.title || '')),
    read: Boolean(n.read),
    createdAt: n.createdAt || new Date().toISOString()
  };
  if (n.title) out.title = String(n.title).slice(0, 160);
  delete out.telegram;
  return out;
}

/** Agrega la notificación al principio de db.notifications y recorta la lista. */
export function pushAdminNotification(db, notif, { max = MAX_DEFAULT } = {}) {
  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  db.notifications.unshift(notif);
  if (db.notifications.length > max) db.notifications = db.notifications.slice(0, max);
  return notif;
}

export function shouldAlertPhone(notif, override) {
  if (override === true) return true;
  if (override === false) return false;
  return PHONE_ALERT_TYPES.has(notif?.type);
}

export function formatPhoneAlert(notif) {
  const head = TYPE_TITLES[notif.type] || '🔔 Aviso';
  const who = notif.clientName ? ` · ${notif.clientName}` : '';
  return `${head}${who}\n${notif.message || ''}\n\nKaren Studio · panel admin`.trim();
}

/**
 * Manda un texto por Telegram. Nunca tira error: devuelve { ok, skipped, error }.
 * `env` y `fetchImpl` se pueden inyectar para las pruebas.
 */
export async function sendTelegramAlert(text, { env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  const token = env?.TELEGRAM_BOT_TOKEN;
  const chatId = env?.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { ok: false, skipped: true };
  if (typeof fetchImpl !== 'function') return { ok: false, error: 'fetch no disponible' };
  try {
    const resp = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: String(text).slice(0, 3900), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      return { ok: false, error: `Telegram ${resp.status} ${body.slice(0, 160)}` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error?.message || String(error) };
  }
}

/**
 * Notificación en el admin + aviso al celular si corresponde.
 * Devuelve { notification, phone } donde `phone` es una promesa
 * (en la nube conviene esperarla antes de responder: Vercel congela la función).
 */
export function notifyAdmin(db, input, options = {}) {
  const override = typeof input === 'object' && input ? input.telegram : undefined;
  const notification = pushAdminNotification(db, buildAdminNotification(input, options.title, options.message), options);
  const phone = shouldAlertPhone(notification, override)
    ? sendTelegramAlert(formatPhoneAlert(notification), options).then(r => {
      if (!r.ok && !r.skipped) console.warn('[AVISOS] Telegram no salió:', r.error);
      return r;
    })
    : Promise.resolve({ ok: false, skipped: true });
  return { notification, phone };
}

/**
 * Une dos listas de notificaciones por id (sin perder ninguna de los dos lados).
 * Si un lado ya la marcó como leída, queda leída. Ordena por fecha y recorta.
 */
export function mergeNotificationLists(a = [], b = [], max = MAX_DEFAULT) {
  const map = new Map();
  for (const n of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!n || !n.id) continue;
    const prev = map.get(n.id);
    map.set(n.id, prev ? { ...prev, ...n, read: Boolean(prev.read || n.read) } : n);
  }
  return [...map.values()]
    .sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')))
    .slice(0, max);
}

/** Une listas por id: gana `incoming`, pero no se pierde lo que solo está en `existing`. */
export function mergeListById(existing = [], incoming = []) {
  const out = new Map();
  for (const x of Array.isArray(existing) ? existing : []) if (x?.id) out.set(x.id, x);
  for (const x of Array.isArray(incoming) ? incoming : []) if (x?.id) out.set(x.id, { ...(out.get(x.id) || {}), ...x });
  return [...out.values()];
}
