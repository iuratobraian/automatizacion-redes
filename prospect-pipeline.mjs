/**
 * prospect-pipeline.mjs — El camino de cada prospecto: etapas con fecha, qué hacer hoy y estadísticas reales.
 * Funciones puras (sin disco ni red): las usan las rutas del panel y la ronda de DMs.
 */
import { isFollowUpDue, localDay } from './prospect-messages.mjs';
import { giftReady } from './prospect-gift.mjs';

export const PROSPECT_STATUSES = ['new', 'approved', 'contacted', 'replied', 'client', 'discarded'];
/** Con menos contactos que esto, un porcentaje es ruido: el panel lo avisa en vez de sacar conclusiones. */
export const MIN_SAMPLE = 20;
const DAY = 86_400_000;

const ms = iso => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? t : 0; };
export const contactAt = p => p?.contactedAt || p?.manualContactAt || '';
export const wasContacted = p => Boolean(contactAt(p)) || ['contacted', 'replied', 'client'].includes(p?.status);
export const hasReplied = p => Boolean(p?.repliedAt) || ['replied', 'client'].includes(p?.status);

/**
 * Cambia la etapa y guarda CUÁNDO pasó (sin fechas no hay estadísticas). Volver atrás borra las fechas
 * que ya no valen, así un toque equivocado no queda contado como respuesta o cliente.
 */
export function applyProspectStatus(p, status, now = new Date()) {
  if (!p || !PROSPECT_STATUSES.includes(status)) return false;
  const at = now.toISOString();
  if (['contacted', 'replied', 'client'].includes(status) && !contactAt(p)) p.manualContactAt = at; // no descuenta del tope de la ronda
  if (status === 'replied' || status === 'client') p.repliedAt = p.repliedAt || at;
  if (status === 'client') p.clientAt = p.clientAt || at;
  if (status === 'replied') delete p.clientAt;
  if (['new', 'approved', 'contacted'].includes(status)) { delete p.repliedAt; delete p.clientAt; }
  if (status === 'discarded') p.discardedAt = at; else delete p.discardedAt;
  p.status = status;
  return true;
}

/** Qué hacer hoy, de lo más urgente a lo menos. Cada prospecto aparece una sola vez, con su próximo paso. */
export const AGENDA_STEPS = [
  { id: 'deliver', title: 'Pidieron ver sus reels', hint: 'Respondieron y los reels de prueba están hechos. Mandáselos ahora.' },
  { id: 'answer', title: 'Te respondieron', hint: 'Contestá vos, cuanto antes.' },
  { id: 'propose', title: 'Hacé la propuesta', hint: 'Ya vieron sus reels. Preguntá si los subieron y ofrecé el mes.' },
  { id: 'follow', title: 'Un recordatorio', hint: 'Pasaron 3 días sin respuesta. Uno solo y listo.' },
  { id: 'write', title: 'Reels de prueba listos, falta escribir', hint: 'Los reels ya están. Mandá el primer mensaje.' },
  { id: 'prepare', title: 'Crear reels de prueba', hint: 'Los mejores puntajes que todavía no tienen sus reels.' }
];
export function nextStep(p, now = new Date()) {
  if (!p || ['client', 'discarded'].includes(p.status)) return '';
  if (p.status === 'replied') {
    if (giftReady(p) && !p.giftDeliveredAt) return 'deliver';
    if (!p.giftDeliveredAt) return 'answer';
    if (p.proposalAt) return now - ms(p.proposalAt) >= 3 * DAY ? 'answer' : '';
    return now - ms(p.giftDeliveredAt) >= 2 * DAY ? 'propose' : '';
  }
  if (p.status === 'contacted') return isFollowUpDue(p, now) ? 'follow' : '';
  return giftReady(p) ? 'write' : 'prepare';
}
export function buildAgenda(prospects = [], { now = new Date(), limit = 5, minScore = 0 } = {}) {
  const groups = new Map(AGENDA_STEPS.map(s => [s.id, []]));
  for (const p of prospects) {
    const step = nextStep(p, now);
    if (!step || (step === 'prepare' && (p.score || 0) < minScore)) continue;
    groups.get(step).push(p);
  }
  return AGENDA_STEPS.map(s => {
    const all = groups.get(s.id).sort((a, b) => (b.score || 0) - (a.score || 0));
    return { ...s, count: all.length, usernames: all.slice(0, limit).map(p => p.username) };
  }).filter(g => g.count);
}

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const row = (key, label, list) => {
  const sent = list.length, replied = list.filter(hasReplied).length, clients = list.filter(p => p.status === 'client').length;
  return { key, label, sent, replied, clients, replyPct: pct(replied, sent), closePct: pct(clients, sent), enough: sent >= MIN_SAMPLE };
};
const groupBy = (list, keyOf) => {
  const m = new Map();
  for (const p of list) { const k = keyOf(p); if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
  return m;
};
/** Lunes de la semana local de una fecha (AAAA-MM-DD). */
function weekStart(d) {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return localDay(x);
}

/**
 * Estadísticas del embudo. Los descartados DESPUÉS de escribirles cuentan como contactados: sacarlos
 * inflaba la tasa de respuesta. Las semanas se agrupan por la fecha del primer mensaje.
 */
export function computeProspectStats(prospects = [], { now = new Date(), weeks = 8 } = {}) {
  const contacted = prospects.filter(wasContacted);
  const total = row('total', 'Total', contacted);
  const withGift = contacted.filter(p => p.contactedWithGift);
  const without = contacted.filter(p => !p.contactedWithGift);
  const delivered = contacted.filter(p => p.giftDeliveredAt).length;
  const today = localDay(now);

  const byWeekMap = groupBy(contacted.filter(p => ms(contactAt(p))), p => weekStart(contactAt(p)));
  const byWeek = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i * 7);
    const key = weekStart(d);
    byWeek.push(row(key, `${key.slice(8, 10)}/${key.slice(5, 7)}`, byWeekMap.get(key) || []));
  }
  const table = (keyOf, labelOf = k => k) => [...groupBy(contacted, keyOf)].map(([k, l]) => row(k, labelOf(k), l)).sort((a, b) => b.sent - a.sent);
  const hours = contacted.map(p => (ms(p.repliedAt) - ms(contactAt(p))) / 3_600_000).filter((h, i) => h > 0 && ms(contacted[i].repliedAt) && ms(contactAt(contacted[i]))).sort((a, b) => a - b);

  return {
    minSample: MIN_SAMPLE,
    total,
    funnel: [
      { id: 'found', label: 'Encontrados', n: prospects.length },
      { id: 'contacted', label: 'Contactados', n: contacted.length },
      { id: 'replied', label: 'Respondieron', n: total.replied },
      { id: 'delivered', label: 'Recibieron el regalo', n: delivered },
      { id: 'client', label: 'Clientes', n: total.clients }
    ],
    today: { contacted: contacted.filter(p => localDay(contactAt(p)) === today).length, replied: contacted.filter(p => p.repliedAt && localDay(p.repliedAt) === today).length },
    byWeek,
    gift: [row('gift', 'Con regalo', withGift), row('plain', 'Sin regalo', without)],
    byNiche: table(p => p.niche || 'Sin rubro').slice(0, 8),
    byCountry: table(p => (p.country === 'BR' ? 'BR' : 'AR'), k => (k === 'BR' ? 'Brasil' : 'Argentina')),
    byChannel: table(p => (p.channel === 'whatsapp' ? 'whatsapp' : 'instagram'), k => (k === 'whatsapp' ? 'WhatsApp' : 'Instagram')),
    medianReplyHours: hours.length ? Math.round(hours[Math.floor(hours.length / 2)] * 10) / 10 : null
  };
}
