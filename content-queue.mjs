/**
 * content-queue.mjs — Cola de creación automática de contenido.
 * ─────────────────────────────────────────────────────────────
 * Cada video nuevo que sube un cliente (o la agencia) entra acá. El puente de la PC
 * toma los pendientes de a uno por cliente, los renderiza con la Fábrica de Reels
 * (fabrica-auto-render.mjs) y deja los reels/historias guardados y programados.
 *
 * Estado en un archivo JSON propio (.agent/content-queue.json): solo la PC lo escribe,
 * por eso no viaja en la sincronización con la nube.
 */
import fs from 'fs';
import path from 'path';

export const DEFAULT_QUEUE_SETTINGS = {
  enabled: true,        // procesar videos nuevos con la Fábrica
  kind: 'auto',         // 'auto' (según el régimen: reel + historia si el régimen pide historias) | 'reel' | 'both'. Un video marcado como "historia" siempre sale historia.
  autoPublish: true,    // aprobación automática: true = Gemini aprueba y programa lo que supere autoApproveScore
  maxPerJob: 4,         // videos por tanda (cada uno usa una plantilla distinta)
  geminiVideo: true,    // Gemini mira cada video antes de escribir el guion
  qualityGate: true,    // Gemini revisa cada pieza terminada
  minScore: 80,         // por debajo de 8/10 se rehace una vez (después queda para revisión humana)
  autoApproveScore: 85  // desde este puntaje se aprueba solo (si autoPublish está activo)
};

const ACTIVE = new Set(['pending', 'running']);

export function createContentQueue(filePath) {
  const read = () => {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return parsed && Array.isArray(parsed.items) ? parsed : { items: [] };
    } catch (error) {
      // Archivo dañado: la próxima escritura lo pisaría con una cola vacía, así que se guarda una copia antes.
      if (error?.code !== 'ENOENT') {
        console.warn('[CONTENT-QUEUE] No se pudo leer la cola:', error?.message || error);
        try { fs.copyFileSync(filePath, `${filePath}.corrupt-${Date.now()}`); } catch {}
      }
      return { items: [] };
    }
  };

  const write = state => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    // Se conservan los activos y los últimos 150 terminados
    const active = state.items.filter(i => ACTIVE.has(i.status));
    // Ordenados por fecha: antes se cortaba por posición y lo recién terminado (que estaba adelante) se borraba
    const when = i => String(i.finishedAt || i.startedAt || i.createdAt || '');
    const finished = state.items.filter(i => !ACTIVE.has(i.status)).sort((a, b) => when(a).localeCompare(when(b))).slice(-150);
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ items: [...active, ...finished] }, null, 2));
    fs.renameSync(tmp, filePath);
  };

  const update = (ids, patch) => {
    const set = new Set(ids);
    const state = read();
    for (const item of state.items) {
      if (set.has(item.id)) Object.assign(item, typeof patch === 'function' ? patch(item) : patch);
    }
    write(state);
  };

  return {
    list: () => read().items,

    /** ¿Este video ya pasó por la cola (o está en ella)? Los fallidos sin fallback no cuentan. */
    has(uploadId) {
      return read().items.some(i => i.uploadId === uploadId && i.status !== 'cancelled');
    },

    /** force: permite volver a encolar un video ya procesado (para rehacerlo); nunca duplica uno activo. */
    enqueue({ clientId, uploadId, postId = null, kind = 'reel', force = false, regen = 0, idea = null, isFactoryAvatarReel = false, adReel = false, segment = 0 }) {
      if (!clientId || !uploadId) return null;
      const state = read();
      const same = state.items.filter(i => i.uploadId === uploadId && i.status !== 'cancelled');
      if (same.some(i => ACTIVE.has(i.status))) return null;
      if (same.length && !force) return null;
      const item = {
        id: `cq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        clientId,
        uploadId,
        postId,
        kind: kind === 'story' || kind === 'both' ? kind : 'reel',
        status: 'pending',
        attempts: 0,
        regen: Number(regen) || 0,
        ...(isFactoryAvatarReel ? { isFactoryAvatarReel: true } : {}),
        // Reel publicitario (material «publicitario» del cliente): va en su propia tanda y queda en aprobación
        ...(adReel ? { adReel: true } : {}),
        // Guion ya escrito (ej. desde 🔥 Virales o fábrica orgánica): la Fábrica lo usa en vez de pedirle uno a Gemini
        ...(idea && typeof idea === 'object' ? { idea } : {}),
        // Otro tramo del mismo video largo (1, 2…): el video ya está «usado» por el reel anterior y eso está bien
        ...(Number(segment) > 0 ? { segment: Math.round(Number(segment)) } : {}),
        createdAt: new Date().toISOString()
      };
      state.items.push(item);
      write(state);
      return item;
    },

    /** Pendientes listos para correr (respeta la espera entre reintentos), del más viejo al más nuevo. */
    pending() {
      const now = Date.now();
      return read().items
        .filter(i => i.status === 'pending' && (!i.retryAfter || new Date(i.retryAfter).getTime() <= now))
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    },

    claim(ids) {
      update(ids, i => ({ status: 'running', startedAt: new Date().toISOString(), attempts: (i.attempts || 0) + 1, error: '' }));
    },

    finish(ids, { status = 'done', error = '', results = null } = {}) {
      update(ids, { status, error, finishedAt: new Date().toISOString(), ...(results ? { results } : {}) });
    },

    /** Vuelve a dejar pendiente (con espera) un elemento que falló pero todavía tiene intentos. */
    retryLater(ids, { error = '', delayMs = 5 * 60_000 } = {}) {
      update(ids, { status: 'pending', error, retryAfter: new Date(Date.now() + delayMs).toISOString() });
    },

    cancel(id) {
      const state = read();
      const item = state.items.find(i => i.id === id && i.status === 'pending');
      if (!item) return false;
      item.status = 'cancelled';
      item.finishedAt = new Date().toISOString();
      write(state);
      return true;
    },

    /** Si el puente se reinició en medio de una tanda, lo que quedó "en curso" vuelve a pendiente. */
    recoverRunning() {
      const state = read();
      let n = 0;
      for (const item of state.items) {
        if (item.status === 'running') { item.status = 'pending'; item.error = 'El puente se reinició durante la tanda'; n++; }
      }
      if (n) write(state);
      return n;
    }
  };
}
