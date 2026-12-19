/**
 * post-tombstones.mjs — Publicaciones eliminadas que no deben volver.
 * Cada cliente guarda en `deletedPostIds` el id, el id de Instagram y el link de cada publicación borrada.
 * La PC y la nube se sincronizan copiando la base entera: si una copia vieja todavía trae el post,
 * estas "tumbas" hacen que no reaparezca.
 */
export const TOMBSTONE_LIMIT = 500;

const norm = x => String(x || '').trim().replace(/\/+$/, '');

/** Une listas de tumbas sin repetir (se quedan las más recientes). */
export function mergeDeletedPostIds(...lists) {
  const all = lists.flatMap(l => (Array.isArray(l) ? l : [])).map(norm).filter(Boolean);
  return [...new Set(all.reverse())].reverse().slice(-TOMBSTONE_LIMIT);
}

export function isPostTombstoned(post, deleted) {
  const set = deleted instanceof Set ? deleted : new Set(mergeDeletedPostIds(deleted));
  if (!post) return true;
  return set.has(norm(post.id)) || (post.igMediaId && set.has(norm(post.igMediaId))) || (post.igPostUrl && set.has(norm(post.igPostUrl)));
}

/** Anota un post como borrado (o solo su id, si ya no está en la lista). */
export function recordPostTombstone(client, postOrId) {
  const p = typeof postOrId === 'object' && postOrId ? postOrId : { id: postOrId };
  client.deletedPostIds = mergeDeletedPostIds(client.deletedPostIds, [p.id, p.igMediaId, p.igPostUrl]);
  return client;
}

/**
 * Junta las tumbas del cliente con las de otras copias (ej. la que ya estaba guardada)
 * y saca de `posts` todo lo que esté borrado en cualquiera de ellas.
 */
export function applyPostTombstones(client, ...otherCopies) {
  if (!client) return client;
  client.deletedPostIds = mergeDeletedPostIds(...otherCopies.map(c => c?.deletedPostIds), client.deletedPostIds);
  const set = new Set(client.deletedPostIds);
  if (Array.isArray(client.posts)) client.posts = client.posts.filter(p => !isPostTombstoned(p, set));
  return client;
}
