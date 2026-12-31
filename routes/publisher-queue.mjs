// Cola persistente de publicación (publicar posts, rondas de DMs, sync de Drive/Google Fotos) y su arranque
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import path from 'path';
import { DATA_DIR, readAgencyDB, saveAgencyDB } from '../agency-manager.mjs';
import { PersistentJobQueue } from '../persistent-job-queue.mjs';
import { pcAllows } from '../pc-roles.mjs';

export function mountPublisherQueue(app, deps) {
  const {
    isIgBrowserBotsSuspended, isApiOnlyClient, activeProcesses, launchDmMonitorForClient,
    runDriveSyncForClient, runGooglePhotosSyncForClient, spawnPublisherBotForPost
  } = deps;

  deps.publisherQueue = new PersistentJobQueue({
    filePath: path.join(DATA_DIR, 'automation-jobs.json'),
    concurrency: 1,
    handler: async job => {
      if (!['publish_post', 'dm_round', 'drive_sync', 'google_photos_sync'].includes(job.type)) return;
      if (job.type === 'dm_round') {
        if (isIgBrowserBotsSuspended()) return;
        const db = readAgencyDB();
        const client = (db.clients || []).find(item => item.id === job.payload?.clientId);
        // Cliente borrado, en modo Solo API (DMs por navegador desactivados) o ronda ya en curso: no es un fallo, se saltea.
        if (!client || isApiOnlyClient(client)) return;
        if (activeProcesses.get(`${client.id}:dm_monitor`)?.status === 'running') return;
        if (!launchDmMonitorForClient(client, 'cola persistente')) throw new Error('No se pudo iniciar la ronda DM (falta dm-monitor.mjs).');
        return;
      }
      if (job.type === 'drive_sync') {
        const db = readAgencyDB();
        const client = (db.clients || []).find(item => item.id === job.payload?.clientId);
        if (!client) return;
        await runDriveSyncForClient(db, client);
        return;
      }
      if (job.type === 'google_photos_sync') {
        const db = readAgencyDB();
        const client = (db.clients || []).find(item => item.id === job.payload?.clientId);
        if (!client) return;
        await runGooglePhotosSyncForClient(db, client);
        return;
      }
      const db = readAgencyDB();
      const client = (db.clients || []).find(item => item.id === job.payload?.clientId);
      const post = client?.posts?.find(item => item.id === job.payload?.postId);
      if (!client || !post || post.publishState === 'published' || post.status === 'discarded') return;
      // Job de un lanzamiento anterior (el post se reprogramó o se relanzó después): no publicar fuera de horario.
      if (job.payload?.launchedAt && post.autoLaunchedAt !== job.payload.launchedAt) return;
      if (!spawnPublisherBotForPost(client, post)) throw new Error('Ya existe un publicador activo o el script no está disponible.');
      saveAgencyDB(db);
    }
  });
  // Solo la PC principal publica: la segunda nunca arranca esta cola (un post no puede salir dos veces)
  if (pcAllows('principal')) deps.publisherQueue.start();
  else console.log('🖥️  Segunda PC: la cola de publicación queda apagada (publica la principal).');
}
