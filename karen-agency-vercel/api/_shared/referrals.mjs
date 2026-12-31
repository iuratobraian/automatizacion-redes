/**
 * referrals.mjs — Programa de referidos de la agencia (puro: corre en el puente y en la nube).
 * ─────────────────────────────────────────────────────────────
 * Cada cliente tiene un código fijo que sale de su id (no hay que guardarlo ni sincronizarlo).
 * La portada lee `?ref=CODIGO`, lo guarda y el checkout lo manda como `referralCode`. Al crear el cliente nuevo se
 * guarda `referredBy` y se avisa al admin para que cargue el premio a los dos.
 */

const FREE_EMAIL_DOMAINS = /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|proton|protonmail|aol|msn|uol|bol|terra)\./i;

export const REFERRAL_REWARD = '4 reels extra para vos y 4 para el negocio que traés, el mes en que empieza a pagar.';

/** Código de referido de un cliente: "KS" + 6 caracteres (hash FNV-1a del id, en base 36). */
export function referralCodeFor(clientId = '') {
  const id = String(clientId || '');
  if (!id) return '';
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `KS${h.toString(36).toUpperCase().padStart(6, '0').slice(-6)}`;
}

/** Limpia lo que llega de la URL o del formulario: solo letras y números, en mayúscula, máx. 12. */
export function normalizeReferralCode(code = '') {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

/** Cliente dueño del código (o null). No vale referirse a uno mismo (se controla con `exceptEmail`). */
export function findReferrer(clients = [], code = '', { exceptEmail = '' } = {}) {
  const c = normalizeReferralCode(code);
  if (!c || !c.startsWith('KS')) return null;
  const email = String(exceptEmail || '').trim().toLowerCase();
  return (Array.isArray(clients) ? clients : []).find(cl => cl && cl.id && referralCodeFor(cl.id) === c
    && !(email && String(cl.email || '').trim().toLowerCase() === email)) || null;
}

/** Dato que se guarda en el cliente nuevo como `referredBy` (o null si el código no es de nadie). */
export function referredByFor(clients = [], code = '', { exceptEmail = '', now = new Date() } = {}) {
  const ref = findReferrer(clients, code, { exceptEmail });
  if (!ref) return null;
  // Mismo dominio de email propio (no Gmail/Hotmail…): puede ser la misma persona con otro email; se avisa al admin
  const domain = e => String(e || '').trim().toLowerCase().split('@')[1] || '';
  const d = domain(exceptEmail);
  const sameDomain = Boolean(d) && d === domain(ref.email) && !FREE_EMAIL_DOMAINS.test(d);
  return { code: referralCodeFor(ref.id), clientId: ref.id, businessName: String(ref.businessName || ''), at: now.toISOString(), ...(sameDomain ? { sameDomain: true } : {}) };
}

/** Aviso para el admin cuando entra un cliente referido. */
export function referralNotification(newClient = {}) {
  const r = newClient?.referredBy;
  if (!r) return null;
  return {
    clientId: newClient.id,
    clientName: newClient.businessName,
    type: 'referral',
    message: `${newClient.businessName || 'Cliente nuevo'} llegó referido por ${r.businessName || r.clientId} (código ${r.code}).${r.sameDomain ? ' Ojo: tiene el mismo dominio de email que quien lo refirió, revisá que no sea la misma persona.' : ''} Cuando pague el primer mes: ${REFERRAL_REWARD}`
  };
}

const isPaying = c => Boolean(c?.billing?.lastPaymentAt) || String(c?.billing?.paymentStatus || '') === 'paid';

/** Lo que ve el cliente en su panel: su código, el premio y a quiénes trajo (sin datos de contacto). */
export function referralSummary(clients = [], client = {}) {
  const code = referralCodeFor(client?.id);
  const referred = (Array.isArray(clients) ? clients : [])
    .filter(c => c?.referredBy?.clientId === client?.id)
    .map(c => ({ businessName: String(c.businessName || 'Negocio'), since: String(c.referredBy?.at || c.createdAt || '').slice(0, 10), paying: isPaying(c) }));
  return { code, reward: REFERRAL_REWARD, referred };
}

/**
 * Ruta del panel cliente: GET /api/agency/client/referral.
 * deps: readDB() (sync o async) y tokenFromReq(req).
 */
export function mountReferralRoutes(app, { readDB, tokenFromReq }) {
  app.get('/api/agency/client/referral', async (req, res) => {
    try {
      const db = await readDB();
      const token = tokenFromReq(req);
      const client = token ? (db?.clients || []).find(c => c.token === token) : null;
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      res.json({ success: true, ...referralSummary(db.clients, client) });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
}
