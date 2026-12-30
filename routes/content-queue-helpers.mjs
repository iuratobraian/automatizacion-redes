// Cola de contenido: ajustes, clasificación de material, encolado y tick de la cola
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { readAgencyDB, saveAgencyDB, loadAuroraEnvKey } from '../agency-manager.mjs';
import { normalizeProductionMode } from '../content-production-modes.mjs';
import { isGooglePhotosUrl, isGooglePhotosVideoUrl } from '../karen-agency-vercel/api/_shared/google-photos-media.mjs';
import { DEFAULT_QUEUE_SETTINGS } from '../content-queue.mjs';
import { regimeFor } from '../publishing-regimes.mjs';
import { pcAllows } from '../pc-roles.mjs';

export function mountContentQueueHelpers(app, deps) {
  const {
    __dirname, triggerAutoReelFromUploadedVideo, contentQueue, canClientPublishOrAutomate, activeBrowsers,
    productionOn, queueOrganizer, startContentJob, resolveLocalMediaFile, execFileAsync
  } = deps;

  // ═══════════════════════════════════════════════════════════════
  // 🏭 Cola de creación automática
  // Video nuevo → cola → Fábrica de Reels (Chrome oculto en esta PC) → reel/historia guardado y programado.
  // Si la Fábrica falla dos veces, se usa el método rápido con ffmpeg (triggerAutoReelFromUploadedVideo).
  // ═══════════════════════════════════════════════════════════════
  function contentQueueSettings(db) {
    return { ...DEFAULT_QUEUE_SETTINGS, ...(db.settings?.contentQueue || {}) };
  }

  function queueKindFor(upload, cfg, client = null) {
    if (upload.targetFormat === 'story') return 'story';
    if (cfg.kind === 'both') return 'both';
    if (cfg.kind === 'reel') return 'reel';
    // 'auto': si el régimen del cliente pide historias, cada video da su reel y su historia
    return client && regimeFor(client).stories > 0 ? 'both' : 'reel';
  }

  /**
   * Videos de avatar (Gemini o carpeta Avatar) y de MI clon: son material para trabajar aparte,
   * no un reel por sí solos. El bot automático y la cola nunca los procesan ni los programan.
   */
  function isAvatarMaterial(up) {
    if (!up) return false;
    const fn = String(up.filename || up.url || '');
    return Boolean(
      up.isAvatarHook || up.category === 'avatar' || up.groupId === 'folder_avatar' ||
      up.groupName === 'Avatar' || up.avatarTalkClip || up.avatarTalkVideo ||
      up.avatarPhrase || up.avatarSourceId || /(?:^|[^a-z])avatar(?:-|_|[^a-z]|$)/i.test(fn)
    );
  }

  function isCloneMaterial(up) {
    if (!up) return false;
    const fn = String(up.filename || up.url || '');
    return Boolean(
      up.isCloneVideo || up.category === 'mi_clon' || up.groupId === 'folder_mi_clon' ||
      up.groupName === 'MI clon' || up.cloneLegacy || up.cloneTalkId ||
      up.cloneTalkTitle || up.clonePhrase || up.cloneType || up.cloneUnit ||
      /(?:^|[^a-z])(?:mi[-_]?clon|clon)(?:-|_|[^a-z]|$)/i.test(fn)
    );
  }

  function isSeparateWorkMaterial(up) {
    // Material publicitario: solo lo usan los reels publicitarios (routes/ad-reels-routes.mjs), nunca el orgánico
    return isAvatarMaterial(up) || isCloneMaterial(up) || up?.purpose === 'ads';
  }

  /** Punto de entrada al subir un video: a la cola, o al método rápido si la cola está apagada. */
  async function enqueueOrAutoReel({ clientId, uploadId, postId }) {
    const db = readAgencyDB();
    const cfg = contentQueueSettings(db);
    const client = (db.clients || []).find(c => c.id === clientId);
    const up = (client?.uploads || []).find(u => u.id === uploadId);
    if (isSeparateWorkMaterial(up)) return;
    // Según el modo de producción del cliente: en 'client_as_is' y 'factory_full' no se procesa lo que sube el cliente automáticamente
    const prodMode = normalizeProductionMode(null, client?.autoContentConfig);
    if (prodMode === 'client_as_is' || prodMode === 'factory_full') return;
    // Interruptor por cliente: si apagó "usar carpeta Reels automáticamente", no se encola solo
    if (client?.autoContentConfig?.useClientReelsFolder === false && (up?.targetFormat === 'reel' || !up?.targetFormat)) return;
    // Interruptor general: apagado = el video queda en Material sin usar, no se crea nada solo
    if (!cfg.enabled) return;
    const runnerOk = fs.existsSync(path.join(__dirname, 'fabrica-auto-render.mjs'));
    if (!runnerOk || !client || !up) {
      return triggerAutoReelFromUploadedVideo({ clientId, uploadId, postId });
    }
    const item = contentQueue.enqueue({ clientId, uploadId, postId, kind: queueKindFor(up, cfg, client) });
    if (item) console.log(`[COLA] ${client.businessName}: "${up.filename}" quedó en la cola de creación.`);
  }

  /** Videos que llegaron por otro camino (por ejemplo subidos en la nube y sincronizados) también entran a la cola. */
  function scanUploadsForQueue() {
    const db = readAgencyDB();
    const cfg = contentQueueSettings(db);
    if (!cfg.enabled) return 0;
    if (!db.settings?.contentQueue?.enabledSince) {
      // Solo se procesan videos nuevos desde que se activó la cola (no el historial viejo)
      db.settings = db.settings || {};
      db.settings.contentQueue = { ...(db.settings.contentQueue || {}), enabledSince: new Date().toISOString() };
      saveAgencyDB(db);
    }
    const since = new Date(db.settings.contentQueue.enabledSince).getTime();
    let added = 0;
    for (const client of db.clients || []) {
      if (!pcAllows('factory_reels', client.id)) continue; // "las dos PCs": cada cliente lo encola una sola
      if (!canClientPublishOrAutomate(client).ready) continue;
      const prodMode = normalizeProductionMode(null, client?.autoContentConfig);
      if (prodMode === 'client_as_is' || prodMode === 'factory_full') continue;
      if (client?.autoContentConfig?.useClientReelsFolder === false) continue;
      // No encolar en masa un banco de fotos (ej. álbumes de Google Fotos) ni más de lo que permite el ritmo.
      const pendingForClient = contentQueue.list().filter(i => i.clientId === client.id && (i.status === 'pending' || i.status === 'running')).length;
      const maxAutoQueue = Math.max(1, Math.min(4, Number(client.plan?.reelsPerMonth) || 2));
      if (pendingForClient >= maxAutoQueue) continue;
      let queuedForClient = pendingForClient;
      for (const up of client.uploads || []) {
        if (queuedForClient >= maxAutoQueue) break;
        if (up.type !== 'video' || up.status !== 'pending') continue;
        if (up.targetFormat === 'logo_business' || up.targetFormat === 'photo_bank') continue;
        if (isSeparateWorkMaterial(up)) continue;
        if (isGooglePhotosUrl(up.url) && !isGooglePhotosVideoUrl(up.url)) continue;
        const t = new Date(up.uploadedAt || 0).getTime();
        if (!Number.isFinite(t) || t < since || contentQueue.has(up.id)) continue;
        if (contentQueue.enqueue({ clientId: client.id, uploadId: up.id, kind: queueKindFor(up, cfg, client) })) {
          added++;
          queuedForClient++;
        }
      }
    }
    return added;
  }

  async function runContentQueueTick({ force = false } = {}) {
    if (deps.contentJobRunning) return;
    const cfg = contentQueueSettings(readAgencyDB());
    if (!cfg.enabled && !force) return;
    // Encola y renderiza solo la PC que eligió el panel para los reels (Control del sistema → PCs). Antes la segunda
    // procesaba su copia de la cola igual y las dos renderizaban lo mismo; y si se le daban los reels, nadie encolaba.
    if (!pcAllows('factory_reels')) return;
    if (cfg.enabled) scanUploadsForQueue();
    if (activeBrowsers.size > 0) return; // no competir con una publicación ni con un perfil abierto
    if (!productionOn()) return; // producción pausada desde el panel
    // Con "las dos PCs" cada una toma solo sus clientes (lo que quedó encolado de antes para la otra, no)
    let pending = contentQueue.pending().filter(it => pcAllows('factory_reels', it.clientId));
    if (!pending.length) return;
    // La organizadora decide qué va primero (cobertura de cada cuenta, reparto justo, fallos); nunca frena la cola
    try { pending = queueOrganizer.order(pending, readAgencyDB()); } catch (e) { console.warn('[ORGANIZADORA]', e.message); }
    // Marca de "ocupado" antes de cualquier espera, para que el próximo ciclo no arranque otra tanda
    deps.contentJobRunning = { ids: [], clientId: pending[0].clientId, startedAt: Date.now(), phase: 'preparando' };
    try {
      await startContentJob(pending, cfg);
    } catch (e) {
      console.warn('[COLA] No se pudo arrancar la tanda:', e.message);
      deps.contentJobRunning = null;
    }
  }

  function geminiKey() {
    return loadAuroraEnvKey('GEMINI_API_KEY') || loadAuroraEnvKey('GOOGLE_API_KEY') || loadAuroraEnvKey('GOOGLE_AI_API_KEY') || '';
  }

  /** Copia local de un video (si está en la nube se descarga a un archivo temporal). */
  async function localCopyOfMedia(url, dir) {
    const local = resolveLocalMediaFile(url);
    if (local && fs.existsSync(local)) return { file: local, temp: false };
    if (!/^https?:\/\//i.test(url || '')) return null;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const tmp = path.join(dir, `tmp_gem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}.mp4`);
    fs.writeFileSync(tmp, Buffer.from(await resp.arrayBuffer()));
    return { file: tmp, temp: true };
  }

  async function probeDuration(file) {
    try {
      const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { timeout: 20_000 });
      return Number(String(stdout).trim()) || 0;
    } catch { return 0; }
  }
  return { geminiKey, contentQueueSettings, isSeparateWorkMaterial, enqueueOrAutoReel, isAvatarMaterial, isCloneMaterial, localCopyOfMedia, probeDuration, queueKindFor, runContentQueueTick };
}
