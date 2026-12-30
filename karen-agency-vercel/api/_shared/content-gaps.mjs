/**
 * content-gaps.mjs — Cuánto contenido le falta a cada cuenta (lo usan la PC y la nube).
 * ─────────────────────────────────────────────────────────────
 * Meta de cada cuenta: un banco de BANK_DAYS días por delante al ritmo contratado (plan) o, sin plan, al del régimen.
 * Se cuenta lo ya fabricado que todavía no salió (programado, por publicar o esperando aprobación) desde hoy en
 * adelante. Con eso la Fábrica produce en orden: primero la cuenta que antes se queda sin material, y no sigue
 * fabricando para una cuenta que ya tiene el banco lleno mientras otra espera.
 */
import { regimeFor, monthlyQuota, slotKind, dayKey } from './publishing-regimes.mjs';

export const BANK_DAYS = 30;
export const GAP_KINDS = ['reel', 'feed', 'story'];
export const GAP_LABELS = { reel: 'reels', feed: 'feed', story: 'historias' };
const WAITING = new Set(['scheduled', 'pending_publish', 'pending_approval']);
const OFF = ['inactive', 'cancelled', 'paused', 'archived'];

export const isActiveClient = c => Boolean(c && !c.archived && !OFF.includes(String(c.status || '').toLowerCase()));

/** Ritmo diario contratado por tipo: el cupo del plan (reels/posts por mes, historias por día) o, sin plan, el régimen. */
export function dailyTargets(client = {}) {
  const r = regimeFor(client);
  const q = monthlyQuota(client);
  return {
    reel: q.reel ? q.reel / 30 : r.reels,
    feed: q.feed ? q.feed / 30 : r.feed,
    story: q.storyPerDay || r.stories
  };
}

/**
 * Faltante por tipo: { perDay, have, need, missing, days } — `days` = días de banco que alcanzan con lo que hay.
 * Además `worstKind` (el tipo con menos días) y `missingTotal`.
 */
export function contentGapsFor(client = {}, { now = Date.now(), bankDays = BANK_DAYS } = {}) {
  const rate = dailyTargets(client);
  const today = dayKey(new Date(now));
  const have = { reel: 0, feed: 0, story: 0 };
  for (const p of Array.isArray(client.posts) ? client.posts : []) {
    if (!p || !WAITING.has(p.status)) continue;
    if (p.scheduledAt && dayKey(p.scheduledAt) < today) continue; // vencido: ya no cubre nada
    have[slotKind(p)]++;
  }
  const out = { bankDays, missingTotal: 0, worstKind: null };
  let worstDays = Infinity;
  for (const kind of GAP_KINDS) {
    const perDay = Number(rate[kind]) || 0;
    const need = Math.ceil(perDay * bankDays - 1e-9);
    const days = perDay ? Math.floor(have[kind] / perDay + 1e-9) : bankDays;
    const missing = Math.max(0, need - have[kind]);
    out[kind] = { perDay: Math.round(perDay * 100) / 100, have: have[kind], need, missing, days: Math.min(days, 999) };
    out.missingTotal += missing;
    if (perDay && days < worstDays) { worstDays = days; out.worstKind = kind; }
  }
  return out;
}

/**
 * Cuentas activas a las que les falta `kind`, de la más urgente a la menos: menos días de banco primero; a igual
 * días, la que más piezas necesita. Las que ya tienen el banco lleno quedan afuera.
 */
export function rankByGap(clients = [], kind, opts = {}) {
  return (Array.isArray(clients) ? clients : [])
    .filter(isActiveClient)
    .map(client => ({ client, gap: contentGapsFor(client, opts)[kind] }))
    .filter(x => x.gap && x.gap.missing > 0)
    .sort((a, b) => a.gap.days - b.gap.days || b.gap.missing - a.gap.missing)
    .map(x => x.client);
}

/** Resumen de todas las cuentas activas (para el panel y la organizadora). */
export function gapsSummary(clients = [], opts = {}) {
  return (Array.isArray(clients) ? clients : []).filter(isActiveClient).map(c => {
    const g = contentGapsFor(c, opts);
    const faltan = GAP_KINDS.filter(k => g[k].missing > 0).map(k => `${g[k].missing} ${GAP_LABELS[k]}`);
    return {
      clientId: c.id,
      cuenta: c.businessName || c.igHandle || c.id,
      reel: g.reel, feed: g.feed, story: g.story,
      missingTotal: g.missingTotal,
      worstKind: g.worstKind,
      resumen: faltan.length ? `faltan ${faltan.join(', ')} para ${g.bankDays} días` : `banco de ${g.bankDays} días completo`
    };
  }).sort((a, b) => Math.min(a.reel.days, a.feed.days) - Math.min(b.reel.days, b.feed.days) || b.missingTotal - a.missingTotal);
}
