/**
 * agency-insights.mjs — Lógica compartida entre el puente local y el servidor de Vercel.
 * ─────────────────────────────────────────────────────────────
 * Vive en karen-agency-vercel/api/shared/ para que Vercel lo publique, y el puente
 * local lo importa desde ahí: una sola versión de cada función para los dos servidores.
 * Solo trabaja sobre el objeto de la base de datos (no lee ni escribe archivos).
 *
 *  - buildTodayInbox: la bandeja "Hoy" del admin (qué hay que hacer, por cliente).
 *  - leads: seguimiento de interesados de la landing (día 0, 2 y 5) con mensaje listo.
 *  - applyClientFeedback: el cliente aprueba o pide cambios de una publicación.
 *  - buildMonthlyReport: resumen mensual por cliente con datos reales.
 */

import { buildContentPerformance } from './content-performance.mjs';

const DAY = 86_400_000;
const TZ = 'America/Argentina/Buenos_Aires';
const dayKey = d => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });

function isActiveClient(c) {
  return c && !c.isDemo && c.id !== 'cli_palermo_ba' && c.token !== 'tok_palermo_demo' && !['archived', 'cancelled', 'deleted'].includes(c.status);
}

// ─── Bandeja "Hoy" ─────────────────────────────────────────────────────────
export function buildTodayInbox(db, { now = Date.now(), botSummary = [] } = {}) {
  const today = dayKey(now);
  const botsByClient = new Map((botSummary || []).map(b => [b.clientId, b]));
  const clients = [];
  const totals = { material: 0, aprobar: 0, cambios: 0, errores: 0, hoy: 0, huecos: 0, pedidos: 0, desconectados: 0, bots: 0 };

  for (const c of db.clients || []) {
    if (!isActiveClient(c)) continue;
    const items = [];
    const posts = Array.isArray(c.posts) ? c.posts : [];
    const uploads = Array.isArray(c.uploads) ? c.uploads : [];

    const fresh = uploads.filter(u => u.status !== 'used' && (!u.createdAt || now - Date.parse(u.createdAt || u.uploadedAt || now) < 14 * DAY));
    if (fresh.length) items.push({ kind: 'material', priority: 2, label: `${fresh.length} archivo(s) nuevo(s) sin usar`, action: 'material' });

    const toApprove = posts.filter(p => p.status === 'pending_approval');
    if (toApprove.length) items.push({ kind: 'aprobar', priority: 2, label: `${toApprove.length} publicación(es) para aprobar`, action: 'calendar' });

    const changes = posts.filter(p => p.clientApproval === 'changes' && p.status !== 'published');
    changes.forEach(p => items.push({ kind: 'cambios', priority: 1, label: `El cliente pidió cambios: "${String(p.clientComment || '').slice(0, 90)}"`, postId: p.id, action: 'post' }));

    const failed = posts.filter(p => p.publishState === 'error' && p.status !== 'published');
    if (failed.length) items.push({ kind: 'errores', priority: 1, label: `${failed.length} publicación(es) fallaron: ${String(failed[0].lastPublishError || 'revisar').slice(0, 80)}`, postId: failed[0].id, action: 'post' });

    const todays = posts.filter(p => p.status === 'scheduled' && p.scheduledAt && dayKey(p.scheduledAt) === today);
    if (todays.length) items.push({ kind: 'hoy', priority: 3, label: `${todays.length} publicación(es) programada(s) para hoy`, action: 'calendar' });

    const next3 = posts.some(p => ['scheduled', 'pending_publish', 'pending_approval'].includes(p.status) && p.scheduledAt && Date.parse(p.scheduledAt) >= now && Date.parse(p.scheduledAt) < now + 3 * DAY);
    if (!next3) items.push({ kind: 'huecos', priority: 2, label: 'Sin contenido programado para los próximos 3 días', action: 'factory' });

    const requests = (c.contentRequests || []).filter(r => !['completed', 'cancelled', 'rejected'].includes(r.status));
    if (requests.length) items.push({ kind: 'pedidos', priority: 2, label: `${requests.length} pedido(s) del cliente sin resolver`, action: 'requests' });

    if (!c.igConnected) items.push({ kind: 'desconectados', priority: 2, label: 'Instagram sin conectar: los bots no pueden publicar', action: 'connect' });

    const bots = botsByClient.get(c.id);
    if (bots?.error) items.push({ kind: 'bots', priority: 1, label: `${bots.error} error(es) de bots hoy${bots.lastError ? `: ${String(bots.lastError.summary || '').slice(0, 70)}` : ''}`, action: 'bots' });

    for (const it of items) totals[it.kind] = (totals[it.kind] || 0) + (it.kind === 'cambios' ? 1 : 1);
    if (items.length) {
      items.sort((a, b) => a.priority - b.priority);
      clients.push({ clientId: c.id, name: c.businessName || c.igHandle || c.id, handle: c.igHandle || '', items, topPriority: items[0].priority });
    }
  }
  clients.sort((a, b) => a.topPriority - b.topPriority || b.items.length - a.items.length);
  return { generatedAt: new Date(now).toISOString(), totals, clients, leads: dueLeadFollowups(db, { now }) };
}

// ─── Seguimiento de interesados (leads) ────────────────────────────────────
const FOLLOWUP_STEPS = [
  { afterDays: 0, label: 'Primer contacto' },
  { afterDays: 2, label: 'Seguimiento día 2' },
  { afterDays: 5, label: 'Último seguimiento día 5' }
];

export function leadFollowupMessage(lead, step = 0, agencyName = 'Karen Studio') {
  const name = lead.name ? ` ${String(lead.name).split(' ')[0]}` : '';
  if (step === 0) return `¡Hola${name}! Soy del equipo de ${agencyName}. Vimos que entraste a ver nuestro panel demo. ¿Qué te gustaría mejorar primero en tus redes: más consultas, contenido constante o publicar sin perder tiempo? Te armamos una propuesta a medida, sin compromiso.`;
  if (step === 1) return `¡Hola${name}! Te escribo de ${agencyName} para saber si pudiste mirar el panel. Si querés, te mostramos en 10 minutos cómo quedaría tu calendario de contenido del próximo mes. ¿Te viene bien hoy o mañana?`;
  return `¡Hola${name}! Último mensaje de ${agencyName} para no molestarte: si más adelante querés retomar lo de tus redes, respondé este mensaje y lo vemos. ¡Éxitos!`;
}

function waLink(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : '';
}

export function dueLeadFollowups(db, { now = Date.now(), agencyName = 'Karen Studio' } = {}) {
  const out = [];
  for (const lead of db.demoLeads || []) {
    if (lead.closed || lead.converted) continue;
    const contacts = Array.isArray(lead.followups) ? lead.followups : [];
    const step = contacts.length;
    if (step >= FOLLOWUP_STEPS.length) continue;
    const created = Date.parse(lead.createdAt || now);
    if (now - created < FOLLOWUP_STEPS[step].afterDays * DAY) continue;
    if (step > 0 && now - Date.parse(contacts[contacts.length - 1].at || 0) < DAY) continue;
    const text = leadFollowupMessage(lead, step, agencyName);
    out.push({
      leadId: lead.id, email: lead.email || '', whatsapp: lead.whatsapp || '', name: lead.name || '',
      step, stepLabel: FOLLOWUP_STEPS[step].label, ageDays: Math.floor((now - created) / DAY),
      message: text, whatsappUrl: waLink(lead.whatsapp, text),
      mailtoUrl: lead.email ? `mailto:${lead.email}?subject=${encodeURIComponent(`${agencyName}: tu propuesta`)}&body=${encodeURIComponent(text)}` : ''
    });
  }
  return out.sort((a, b) => a.step - b.step || b.ageDays - a.ageDays).slice(0, 30);
}

/** Registra que se contactó al lead (o lo cierra). Devuelve el lead o null. */
export function recordLeadContact(db, leadId, { note = '', close = false, converted = false, now = Date.now() } = {}) {
  const lead = (db.demoLeads || []).find(l => l.id === leadId);
  if (!lead) return null;
  if (close || converted) {
    lead.closed = true;
    if (converted) lead.converted = true;
    lead.closedAt = new Date(now).toISOString();
  } else {
    lead.followups = Array.isArray(lead.followups) ? lead.followups : [];
    lead.followups.push({ at: new Date(now).toISOString(), note: String(note || '').slice(0, 300) });
  }
  return lead;
}

// ─── Aprobación del cliente ────────────────────────────────────────────────
/** action: 'approve' | 'changes'. Lanza un Error con .status si algo no corresponde. */
export function applyClientFeedback(client, postId, { action, comment = '', now = Date.now() } = {}) {
  const post = (client.posts || []).find(p => p.id === postId);
  const fail = (status, msg) => Object.assign(new Error(msg), { status });
  if (!post) throw fail(404, 'Publicación no encontrada.');
  if (post.status === 'published') throw fail(409, 'Esta publicación ya salió.');
  const iso = new Date(now).toISOString();
  if (action === 'approve') {
    post.clientApproval = 'approved';
    post.clientApprovedAt = iso;
    post.clientComment = '';
  } else if (action === 'changes') {
    const text = String(comment || '').trim().slice(0, 500);
    if (!text) throw fail(400, 'Contanos qué querés cambiar.');
    post.clientApproval = 'changes';
    post.clientComment = text;
    post.clientChangesAt = iso;
    // Se frena la publicación automática hasta que la agencia lo revise
    post.autoPublish = false;
    if (post.status === 'scheduled') post.status = 'pending_approval';
  } else {
    throw fail(400, 'Acción inválida.');
  }
  return post;
}

// ─── Reporte mensual ───────────────────────────────────────────────────────
export function buildMonthlyReport(client, { month = '', now = Date.now() } = {}) {
  const ref = /^\d{4}-\d{2}$/.test(month) ? month : new Date(now).toLocaleDateString('en-CA', { timeZone: TZ }).slice(0, 7);
  const inMonth = d => d && new Date(d).toLocaleDateString('en-CA', { timeZone: TZ }).slice(0, 7) === ref;
  const posts = Array.isArray(client.posts) ? client.posts : [];
  const published = posts.filter(p => p.status === 'published' && inMonth(p.publishedAt || p.scheduledAt));
  const byType = published.reduce((acc, p) => { acc[p.type || 'feed'] = (acc[p.type || 'feed'] || 0) + 1; return acc; }, {});
  const uploads = (client.uploads || []).filter(u => inMonth(u.createdAt || u.uploadedAt));
  const nextMonthScheduled = posts.filter(p => ['scheduled', 'pending_publish'].includes(p.status) && p.scheduledAt && Date.parse(p.scheduledAt) > now).length;
  const history = (client.statsHistory || []).filter(s => s.date && s.date.slice(0, 7) === ref).sort((a, b) => a.date.localeCompare(b.date));
  const first = history[0], last = history[history.length - 1];
  const followers = first && last && Number.isFinite(Number(first.followers)) && Number.isFinite(Number(last.followers))
    ? { start: Number(first.followers), end: Number(last.followers), change: Number(last.followers) - Number(first.followers), source: 'Lectura propia del perfil de Instagram', from: first.date, to: last.date }
    : null;
  return {
    client: { id: client.id, name: client.businessName || client.igHandle, handle: client.igHandle || '' },
    month: ref,
    generatedAt: new Date(now).toISOString(),
    published: { total: published.length, byType, items: published.slice(0, 40).map(p => ({ id: p.id, type: p.type || 'feed', title: p.title || '', date: p.publishedAt || p.scheduledAt, url: p.igPostUrl || '' })) },
    materialReceived: uploads.length,
    scheduledAhead: nextMonthScheduled,
    approvals: {
      approved: posts.filter(p => p.clientApproval === 'approved' && inMonth(p.clientApprovedAt)).length,
      changes: posts.filter(p => p.clientApproval === 'changes' && inMonth(p.clientChangesAt)).length
    },
    followers,
    // Qué funcionó este mes: solo publicaciones con números de la API de Meta (alcance, guardados, compartidos, retención)
    performance: buildContentPerformance(client, { now, filter: p => inMonth(p.publishedAt || p.scheduledAt) }),
    account: client.igAnalytics?.source === 'meta_api' && client.igAnalytics.account
      ? { ...client.igAnalytics.account, updatedAt: client.igAnalytics.updatedAt || null, period: 'últimos 28 días al sincronizar', source: 'Meta (API oficial)' }
      : null,
    note: 'Publicaciones, aprobaciones y material salen de los registros de la agencia. «performance» y «account» son números oficiales de Meta (API de Instagram); los seguidores por mes, de lecturas propias del perfil.'
  };
}
