/**
 * db-change-stamps.mjs — Sella `updatedAt` en cada publicación, material o reel que cambió en esta PC.
 *
 * Las dos PCs y la nube se mezclan por id (unionByIdKeepNewest): gana la copia con la fecha más nueva y, si
 * empatan, la de la PC que recibe. Muchos cambios no tocaban ninguna fecha (mandar a la papelera, mover de
 * carpeta, agrupar en carrusel, editar el texto…), así que la copia vieja de la otra PC empataba y ganaba:
 * lo hecho en una PC nunca llegaba a la otra. Al guardar la base se compara cada elemento con la versión
 * que estaba en el disco y, si cambió sin mover `updatedAt`, se le pone la hora actual.
 */
export const STAMPED_LISTS = ['posts', 'uploads', 'producedReels'];

/** JSON con las claves ordenadas: el mismo contenido en otro orden no cuenta como cambio. */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(v => (v === undefined ? 'null' : stableStringify(v))).join(',')}]`;
  const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

const fingerprint = item => {
  const { updatedAt, ...rest } = item;
  return stableStringify(rest);
};

/**
 * Pone `updatedAt = nowIso` en los elementos de `nextDb` que ya estaban en `prevDb` con otro contenido
 * y la misma `updatedAt`. Los nuevos no se tocan (llegan con su propia fecha). Devuelve cuántos selló.
 */
export function stampChangedItems(prevDb, nextDb, nowIso = new Date().toISOString()) {
  if (!prevDb || !nextDb) return 0;
  const prevClients = new Map((prevDb.clients || []).filter(c => c?.id).map(c => [c.id, c]));
  let stamped = 0;
  for (const client of nextDb.clients || []) {
    const prevClient = prevClients.get(client?.id);
    if (!prevClient) continue;
    for (const key of STAMPED_LISTS) {
      if (!Array.isArray(client[key]) || !Array.isArray(prevClient[key])) continue;
      const prevById = new Map(prevClient[key].filter(x => x?.id).map(x => [x.id, x]));
      client[key].forEach((item, idx) => {
        if (!item || typeof item !== 'object' || !item.id) return;
        const before = prevById.get(item.id);
        if (!before || before === item) return;
        // Copia VIEJA (un proceso leyó la base hace rato y la guarda entera): no pisa lo más nuevo del disco.
        // 31-dic: así volvían a «programado» los reels feos ya descartados. Misma regla que la sync entre PCs.
        if ((item.updatedAt || '') < (before.updatedAt || '')) { client[key][idx] = before; return; }
        if ((item.updatedAt || '') !== (before.updatedAt || '')) return; // ya trae su fecha
        if (fingerprint(item) === fingerprint(before)) return;
        item.updatedAt = nowIso;
        stamped++;
      });
    }
  }
  return stamped;
}

/**
 * Registro de qué PC creó cada publicación: las nuevas (no estaban en el disco) sin `createdOnPc` llevan la PC que
 * las guarda. Lo que llega al sincronizar con la nube no pasa por acá (importSyncedDb usa withoutPcStamp).
 */
export function stampNewPostsOrigin(prevDb, nextDb, pc, nowIso = new Date().toISOString()) {
  if (!prevDb || !nextDb || !pc) return 0;
  const prevIds = new Set();
  for (const c of prevDb.clients || []) for (const p of c?.posts || []) if (p?.id) prevIds.add(p.id);
  let stamped = 0;
  for (const c of nextDb.clients || []) {
    for (const p of c?.posts || []) {
      if (!p || typeof p !== 'object' || !p.id || p.createdOnPc || prevIds.has(p.id)) continue;
      p.createdOnPc = pc;
      // Muchas publicaciones (cola de la Fábrica) no traen createdAt: sin esta hora el panel no las contaba.
      if (!p.createdOnPcAt) p.createdOnPcAt = nowIso;
      stamped++;
    }
  }
  return stamped;
}
