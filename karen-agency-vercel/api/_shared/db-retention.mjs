/**
 * db-retention.mjs — Que la base de la agencia no crezca sin freno.
 * ─────────────────────────────────────────────────────────────────
 * El 29-dic la base pasó los 4,5 MB que Vercel acepta por pedido y la PC dejó de guardar en la nube.
 * Con la producción sin tope, lo viejo tiene que salir solo de la base viva.
 *
 * Las reglas dependen SOLO de la fecha de cada pieza, y las aplican igual la PC y la nube. Por eso
 * lo retirado no vuelve por la sincronización: si una copia vieja lo trae de nuevo, la misma regla lo
 * vuelve a sacar. La PC guarda todo lo retirado en un archivo local (ver agency-manager.mjs); nada se pierde.
 */
export const RETENTION_DAYS = {
  discarded: 3,   // descartadas por Gemini o a mano
  archived: 30,   // archivadas
  published: 60   // publicadas (las métricas recientes siguen en la base para aprender)
};
export const METRICS_HISTORY_MAX = 30;
export const PRODUCED_REELS_MAX = 40;

const DAY = 86_400_000;

/** Fecha más confiable de una publicación (ms). El id `post_<base36>` trae la hora de creación. */
export function postAgeRefMs(post) {
  const keys = post?.status === 'published'
    ? ['publishedAt', 'updatedAt', 'scheduledAt', 'createdAt']
    : ['discardedAt', 'archivedAt', 'updatedAt', 'createdAt', 'scheduledAt'];
  for (const k of keys) {
    const t = Date.parse(post?.[k] || '');
    if (Number.isFinite(t) && t > 0) return t;
  }
  const m = /^post_([a-z0-9]{6,10})/i.exec(String(post?.id || ''));
  const t = m ? parseInt(m[1], 36) : NaN;
  return Number.isFinite(t) && t > 1_500_000_000_000 && t < 4_000_000_000_000 ? t : 0;
}

/** ¿Esta publicación ya debe salir de la base viva? */
export function isPostRetired(post, now = Date.now()) {
  const days = RETENTION_DAYS[post?.status];
  if (!days) return false; // programadas, pendientes, en curso: nunca
  const ref = postAgeRefMs(post);
  return ref > 0 && now - ref > days * DAY;
}

/**
 * Saca de la base lo viejo según las reglas y recorta lo que crece solo. Modifica `db` y devuelve
 * { retired: [{ clientId, post }], retiredPostIds: Set }.
 */
export function applyRetention(db, now = Date.now()) {
  const retired = [];
  const retiredPostIds = new Set();
  for (const c of db?.clients || []) {
    if (!c || typeof c !== 'object') continue;
    if (Array.isArray(c.posts)) {
      const keep = [];
      for (const p of c.posts) {
        if (p && isPostRetired(p, now)) {
          retired.push({ clientId: c.id, post: p });
          if (p.id) retiredPostIds.add(p.id);
        } else keep.push(p);
      }
      if (keep.length !== c.posts.length) c.posts = keep;
      for (const p of c.posts) {
        if (Array.isArray(p?.metricsHistory) && p.metricsHistory.length > METRICS_HISTORY_MAX) p.metricsHistory = p.metricsHistory.slice(-METRICS_HISTORY_MAX);
      }
    }
    if (Array.isArray(c.producedReels)) {
      // Miniaturas en base64 (15 KB cada una) y una lista que solo crecía
      for (const r of c.producedReels) if (r && typeof r.thumbnailUrl === 'string' && /^data:/i.test(r.thumbnailUrl)) r.thumbnailUrl = '';
      if (c.producedReels.length > PRODUCED_REELS_MAX) c.producedReels = c.producedReels.slice(0, PRODUCED_REELS_MAX);
    }
  }
  return { retired, retiredPostIds };
}
