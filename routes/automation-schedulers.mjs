// Automatizaciones en segundo plano: todos los ticks y temporizadores del puente (se arrancan una sola vez)
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { gzipSync } from 'zlib';
import { startIdleChromeReaper } from '../chrome-profiles.mjs';
import {
  readAgencyDB, computeClientBotConfig, addAdminNotification, saveAgencyDB, CLIENT_UPLOADS_DIR,
  uploadBase64ToCloudinary, saveRawClientUploadFile, updateAgencyDB, DATA_DIR, generateCopyAndCtaWithAI
} from '../agency-manager.mjs';
import { normalizeProductionMode } from '../content-production-modes.mjs';
import { resolveReelTopic } from '../reel-scripts.mjs';
import * as avatarDaily from '../avatar-daily-runner.mjs';
import * as avatarPhrases from '../avatar-phrase-memory.mjs';
import {
  wantsLocalCarousel, localCarouselsToday, buildStockCarouselFolder, loadLocalGeneratedImage
} from '../local-carousel-factory.mjs';
import { fetchStockReelClip, STOCK_REEL_GROUP } from '../stock-reel-source.mjs';
import { uploadToCloudinaryWithFailover } from '../karen-agency-vercel/api/_shared/cloudinary.mjs';
import {
  rescheduleMissedPost, canPublishToday, dayKey as regimeDayKey, nextSlots as regimeNextSlots,
  slotKind as regimeSlotKind, autoApprovePendingPost
} from '../publishing-regimes.mjs';
import { localDay } from '../prospect-messages.mjs';
import { buildDailyExecutiveSummary, recordEvolutionEvent } from '../evolution-memory.mjs';
import { planDailyCloudflareBatch, generateClientImagePack } from '../cloudflare-image-studio.mjs';
import { findPendingCarouselFolders, generateAutoCarouselsForClient } from '../carousel-director.mjs';
import { storiesNeededForToday, generateDailyStoriesForClient } from '../story-director.mjs';
import { auditClientCalendar, optimizeClientCalendar, fillTodayGaps } from '../calendar-strategist.mjs';
import { isControlEnabled } from '../system-controls.mjs';
import { pcAllows, isPrincipalPc } from '../pc-roles.mjs';
import { contentGapsFor, rankByGap } from '../karen-agency-vercel/api/_shared/content-gaps.mjs';
import { mountPcFleetRoutes } from './pc-fleet-routes.mjs';
import { takeCarouselPlan, releaseBankItem, setRefillTrigger, refillNicheBank, nichesByNeed, needsRefill } from '../script-bank.mjs';
import { markBusy, clearBusy } from '../bridge-busy.mjs';

export function mountAutomationSchedulers(app, deps) {
  const {
    canClientPublishOrAutomate, activeBrowsers, isIgBrowserBotsSuspended, shouldPublishViaApi, activeProcesses,
    spawnTikTokPublisherForPost, controlOn, syncClientDmsViaApi, autoReplyUnreadDmsViaApi, isApiOnlyClient,
    contentQueue, runContentQueueTick, slotAllowed, startProvision, chromeLoginJobs,
    collectRobustClientInstagramStats, runMetaRoundTick: runMetaRoundTickRaw, runRegimeTick: runRegimeTickRaw,
    runAgencyProspectAutoTick: runAgencyProspectAutoTickRaw, viralHunter, runGrowthTick: runGrowthTickRaw, normalizeCleanIgHandle, isValidIgHandleFormat, runAutoMetaOnboarding,
    registerAdminClientUpload, approvalStatus, queueOrganizer, avatarGenerateHandler, getAiProviderBlockInfo,
    launchChatgptCarouselForClient, contentQueueSettings, isAvatarMaterial, queueKindFor
  } = deps;
  // Qué hace esta PC (panel → Control del sistema → PCs): la principal publica, mide y atiende; la producción se
  // reparte entre las dos. 'principal' = todo lo que no es producción (solo en la PC principal).
  const runMetaRoundTick = (...a) => (pcAllows('carousels') ? runMetaRoundTickRaw(...a) : Promise.resolve());
  const runRegimeTick = (...a) => (pcAllows('principal') ? runRegimeTickRaw(...a) : Promise.resolve());
  const runAgencyProspectAutoTick = (...a) => (pcAllows('principal') ? runAgencyProspectAutoTickRaw(...a) : undefined);
  const runGrowthTick = (...a) => (pcAllows('principal') ? runGrowthTickRaw(...a) : Promise.resolve());

  if (process.env.NODE_ENV !== 'test' && !globalThis.__agencySchedulersStarted) {
    globalThis.__agencySchedulersStarted = true;
    mountPcFleetRoutes(app);

    // 0. Chrome solo mientras hay una tarea: si quedó abierto sin bots trabajando, se cierra solo.
    startIdleChromeReaper({ log: m => console.log(`[CHROME] ${m}`) });

    // 0b. Charla diaria automática de MI clon DESACTIVADA: Avatar y MI clon se trabajan aparte, sin creación automática.
    // setInterval(() => { dailyCloneTalkTick().catch(err => console.warn(`[CLON] ${err.message}`)); }, 15 * 60_000).unref?.();

    // 1. Auto-publicador cada 60s para posts programados con autoPublish: true (escalonado por cliente)
    setInterval(() => {
      if (!pcAllows('principal')) return; // solo la PC principal publica (nunca dos veces el mismo post)
      try {
        const db = readAgencyDB();
        const nowMs = Date.now();
        const staggerMin = Math.max(0, Number(db.settings?.botStaggerMinutes ?? 5));
        let changed = false;
        let launchSlot = 0;
        const pendingJobs = [];
        const graceMin = Number(db.settings?.missedPostGraceMinutes);
        const missedOpts = Number.isFinite(graceMin) && graceMin >= 0 ? { graceMs: graceMin * 60_000 } : {};
        for (const client of db.clients || []) {
          const clientHasApi = Boolean(client.metaInstagram?.accessToken || client.metaInstagramConnected || client.composioConnected);
          if (!canClientPublishOrAutomate(client, { forPublishing: true }).ready || (!client.igConnected && !clientHasApi) || activeBrowsers.has(client.id) || !computeClientBotConfig(client).autoPublisher) continue;
          for (const post of client.posts || []) {
            // Sin aprobación manual: lo que quedó "para aprobar" se programa solo (salvo cliente con revisión activada)
            const approved = autoApprovePendingPost(client, post, { now: nowMs });
            if (approved) {
              changed = true;
              console.log(`[AUTO-APROBADO] ${client.businessName}: "${(post.title || post.id).slice(0, 40)}" programado para ${approved.to}`);
            }
            // No salió a tiempo (PC apagada, bot cortado, reintentos agotados): pasa al próximo horario libre
            const moved = rescheduleMissedPost(client, post, { now: nowMs, ...missedOpts });
            if (moved) {
              changed = true;
              const label = (post.title || post.id).slice(0, 40);
              const why = { missed: 'no salió a horario (sistema apagado)', interrupted: 'la publicación se cortó', failed: 'fallaron los reintentos' }[moved.reason];
              console.log(`[REPROGRAMADO] ${client.businessName}: "${label}" ${why}, pasa a ${moved.to}`);
              addAdminNotification(db, {
                clientId: client.id,
                clientName: client.businessName || client.igHandle,
                type: 'post_rescheduled',
                message: `"${label}" ${why}. Se reprogramó solo para ${new Date(moved.to).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' })}.`
              });
              continue;
            }
            const retryDue = post.publishState === 'error' && post.nextPublishRetryAt && new Date(post.nextPublishRetryAt).getTime() <= nowMs && (Number(post.publishAttemptCount) || 0) < 3;
            if ((post.status === 'pending_publish' || post.status === 'scheduled') && post.autoPublish && post.scheduledAt && (!post.autoLaunchedAt || retryDue)) {
              const dueMs = new Date(post.scheduledAt).getTime();
              if (Number.isFinite(dueMs) && dueMs <= nowMs) {
                if (isIgBrowserBotsSuspended() && !shouldPublishViaApi(client, ['feed', 'story', 'reel'].includes(post.type) ? post.type : 'feed')) continue;
                // Tope del régimen: si hoy ya salió lo permitido de feed/reel, pasa al próximo horario libre
                if (!canPublishToday(client, post, { now: nowMs })) {
                  const tomorrow = new Date(`${regimeDayKey(nowMs + 86_400_000)}T00:00:00-03:00`).getTime();
                  const next = regimeNextSlots(client, regimeSlotKind(post), 1, { now: tomorrow, minLeadMs: 0 })[0];
                  if (next) {
                    post.scheduledAt = next;
                    post.capDeferredAt = new Date(nowMs).toISOString();
                    changed = true;
                    console.log(`[REGIMEN] ${client.businessName}: tope diario alcanzado, "${(post.title || post.id).slice(0, 40)}" pasa a ${next}`);
                  }
                  continue;
                }
                post.autoLaunchedAt = new Date().toISOString();
                changed = true;
                const delayMs = launchSlot * staggerMin * 60_000;
                launchSlot++;
                // Se encola en la cola persistente (no setTimeout): sobrevive a reinicios del puente y,
                // si ya hay otro publicador activo para la cuenta, la cola reintenta en vez de perder el post.
                // launchedAt ata el job a este lanzamiento: si después se reprograma, el job viejo no publica.
                pendingJobs.push([{ clientId: client.id, postId: post.id, launchedAt: post.autoLaunchedAt }, {
                  idempotencyKey: `publish:${client.id}:${post.id}:${post.autoLaunchedAt}:${Number(post.publishAttemptCount) || 0}`,
                  maxAttempts: 5,
                  runAfter: new Date(nowMs + delayMs).toISOString()
                }]);
              }
            }
          }
        }
        // TikTok: reels con "También en TikTok" ya vencidos → 1 por ciclo (el perfil se usa de a uno)
        for (const client of db.clients || []) {
          if (activeBrowsers.has(client.id) || !client.socialAccounts?.tiktok?.connected || !computeClientBotConfig(client).tiktokPublisher) continue;
          const igBusy = ['feed', 'story', 'reel'].some(t => activeProcesses.get(`${client.id}:ig_publish_${t}`)?.status === 'running');
          if (igBusy || pendingJobs.some(([p]) => p.clientId === client.id)) continue; // Instagram primero
          const due = (client.posts || []).find(p => {
            const t = p.tiktok;
            if (!t?.enabled || !['pending', 'retry'].includes(t.state)) return false;
            if (t.state === 'retry' && t.nextRetryAt && new Date(t.nextRetryAt).getTime() > nowMs) return false;
            if (p.status === 'pending_approval') return false;
            return p.scheduledAt && new Date(p.scheduledAt).getTime() <= nowMs;
          });
          if (due && spawnTikTokPublisherForPost(client, due)) { changed = true; break; }
        }
        if (changed) saveAgencyDB(db);
        // Encolar después de guardar, para que el publicador lea la base ya actualizada.
        for (const [payload, options] of pendingJobs) deps.publisherQueue?.enqueue('publish_post', payload, options);
      } catch (error) {
        console.warn('[AGENCY-SCHEDULER] Error en auto-publicador:', error.message);
      }
    }, 60_000).unref();

    // 2. Agente autónomo de DMs por API oficial (cada 4 min → velocidad setter <5 min, sin navegador)
    //    - Sincroniza DMs entrantes (meta_api_dm_sync) y responde solo con entrenamiento setter (meta_api_dm_agent)
    let dmApiTickBusy = false;
    const runMetaApiDmSyncTick = async () => {
      if (!pcAllows('principal')) return;
      if (dmApiTickBusy || !controlOn('meta_api_dm_sync')) return;
      dmApiTickBusy = true;
      try {
        const db = readAgencyDB();
        for (const client of db.clients || []) {
          if (!client?.metaInstagram?.accessToken || client.archived) continue;
          try {
            const r = await syncClientDmsViaApi(client.id);
            if (r.added > 0) console.log(`💬 [DM API] @${client.igHandle}: +${r.added} mensaje(s) nuevo(s).`);
            if (controlOn('meta_api_dm_agent')) {
              const a = await autoReplyUnreadDmsViaApi(client.id);
              if (a.replied > 0) console.log(`🤖 [SETTER API] @${client.igHandle}: ${a.replied} respuesta(s) enviada(s)${a.flagged ? ` (${a.flagged} a revisión)` : ''}.`);
            }
          } catch (err) {
            console.warn(`💬 [DM API] @${client.igHandle}: ${err.message}`);
          }
        }
      } finally {
        dmApiTickBusy = false;
      }
    };
    setTimeout(() => runMetaApiDmSyncTick().catch(() => {}), 55_000).unref();
    setInterval(() => { runMetaApiDmSyncTick().catch(() => {}); }, 4 * 60_000).unref();
    setInterval(() => {
      if (!pcAllows('principal') || isIgBrowserBotsSuspended('ig_browser_dms')) return;
      try {
        const db = readAgencyDB();
        const staggerMin = Math.max(0, Number(db.settings?.botStaggerMinutes ?? 5));
        let slot = 0;
        for (const client of db.clients || []) {
          if (!canClientPublishOrAutomate(client).ready || !client.igConnected || isApiOnlyClient(client) || !computeClientBotConfig(client).dmRound || activeBrowsers.has(client.id)) continue;
          const key = `${client.id}:dm_monitor`;
          const cur = activeProcesses.get(key);
          if (cur?.status === 'running') continue;
          const delayMs = slot * staggerMin * 60_000;
          slot++;
          deps.publisherQueue?.enqueue('dm_round', { clientId: client.id }, {
            idempotencyKey: `dm-round:${client.id}:${new Date().toISOString().slice(0, 13)}`,
            maxAttempts: 3,
            runAfter: new Date(Date.now() + delayMs).toISOString()
          });
        }
      } catch (error) {
        console.warn('[AGENCY-SCHEDULER] Error en ronda DM:', error.message);
      }
    }, 15 * 60_000).unref();

    // 3. Agente de sincronización continua de Google Drive (cada 10 minutos revisa carpetas vinculadas)
    const runAllDriveSyncPass = async () => {
      if (!pcAllows('principal')) return;
      try {
        const db = readAgencyDB();
        for (const client of db.clients || []) {
          if (Array.isArray(client.driveSyncFolders) && client.driveSyncFolders.length > 0) {
            deps.publisherQueue?.enqueue('drive_sync', { clientId: client.id }, {
              idempotencyKey: `drive-sync:${client.id}:${new Date().toISOString().slice(0, 10)}:${Math.floor(Date.now() / 600_000)}`,
              maxAttempts: 3
            });
          }
        }
      } catch (error) {
        console.warn('[AGENCY-SCHEDULER] Error en sincronización Drive:', error.message);
      }
    };
    setTimeout(runAllDriveSyncPass, 45_000).unref();
    setInterval(runAllDriveSyncPass, 10 * 60_000).unref();

    // 3b. Sincronización de álbumes de Google Fotos: 1 vez por día (evita pedidos innecesarios cada 10 min)
    const runDailyGooglePhotosSyncPass = async () => {
      if (!pcAllows('principal')) return;
      try {
        const db = readAgencyDB();
        const todayKey = regimeDayKey();
        for (const client of db.clients || []) {
          const gpDisabled = new Set(Array.isArray(client.googlePhotosSyncDisabledUrls) ? client.googlePhotosSyncDisabledUrls : []);
          const hasGPhotos = (Array.isArray(client.googlePhotosSyncAlbums) && client.googlePhotosSyncAlbums.length > 0)
            || (client.uploads || []).some(u => u.googlePhotosAlbumUrl && !gpDisabled.has(u.googlePhotosAlbumUrl));
          if (hasGPhotos && client.googlePhotosSyncLastDay !== todayKey) {
            client.googlePhotosSyncLastDay = todayKey;
            deps.publisherQueue?.enqueue('google_photos_sync', { clientId: client.id }, {
              idempotencyKey: `gphotos-sync:${client.id}:${todayKey}`,
              maxAttempts: 2
            });
          }
        }
        saveAgencyDB(db);
      } catch (error) {
        console.warn('[AGENCY-SCHEDULER] Error en sincronización diaria de Google Fotos:', error.message);
      }
    };
    setTimeout(runDailyGooglePhotosSyncPass, 60_000).unref();
    setInterval(runDailyGooglePhotosSyncPass, 24 * 60 * 60_000).unref();

    // 6. Cola de creación automática: cada 30 s revisa videos nuevos y, si no hay otro bot trabajando, corre la Fábrica oculta
    const recovered = contentQueue.recoverRunning();
    if (recovered) console.log(`[COLA] ${recovered} tanda(s) quedaron a medias al reiniciar; vuelven a la cola.`);
    setTimeout(() => runContentQueueTick().catch(e => console.warn('[COLA]', e.message)), 20_000).unref();
    setInterval(() => runContentQueueTick().catch(e => console.warn('[COLA]', e.message)), 30_000).unref();

    // 9. Estadísticas diarias (ventana 06:30–07:30, sin navegador): una vez por día por cliente conectado
    let statsQueueRunning = false;
    const runDailyStatsQueue = async () => {
      if (!pcAllows('principal')) return;
      if (statsQueueRunning || !slotAllowed('daily_stats')) return;
      statsQueueRunning = true;
      try {
        const today = new Date().toISOString().slice(0, 10);
        const suspended = isIgBrowserBotsSuspended('ig_browser_stats');
        const ids = (readAgencyDB().clients || [])
          .filter(c => {
            if (!canClientPublishOrAutomate(c).ready) return false;
            if (suspended) return Boolean(c.metaInstagram?.accessToken || c.composioConnected);
            return Boolean(c.botBrowserProfile?.loggedInAt || c.chromeProfile?.loggedInAt || c.igCredential?.data || c.metaInstagram?.accessToken || c.composioConnected);
          })
          .filter(c => {
            if (suspended) return !(c.statsHistory || []).some(s => s.date === today);
            return !(c.statsHistory || []).some(s => s.date === today && /Scraper/i.test(s.source || '') && c.instagramSnapshot?.scrapedAt?.slice(0, 10) === today);
          })
          .map(c => c.id);
        if (!ids.length) return;
        console.log(`📊 [Stats diarias] En cola: ${ids.length} cliente(s)${suspended ? ' (solo API)' : ''}.`);
        for (const id of ids) {
          try {
            if (!suspended) {
              const pre = startProvision(id);
              if (pre.started) await pre.job.promise;
              else if (pre.reason === 'en curso') await chromeLoginJobs.get(id)?.promise;
            }
            let r = await collectRobustClientInstagramStats(id, { preferComposio: suspended });
            if (!suspended && r.scrapeError && /sesión no está iniciada|verificación|login/i.test(r.scrapeError)) {
              const again = startProvision(id, { force: true });
              if (again.started) { await again.job.promise; r = await collectRobustClientInstagramStats(id, { preferComposio: false }); }
            }
            console.log(`📊 [Stats diarias] OK ${id}: ${r.entry?.followers ?? '?'} seguidores${r.scrapeError ? ' (⚠️ ' + r.scrapeError + ')' : ''}`);
          } catch (e) { console.warn(`📊 [Stats diarias] Falló ${id}: ${e.message}`); }
        }
      } finally { statsQueueRunning = false; }
    };
    setTimeout(() => runDailyStatsQueue().catch(() => {}), 60_000).unref();
    setInterval(() => runDailyStatsQueue().catch(() => {}), 15 * 60_000).unref();

    // 8. Ronda de Meta AI (cada 10 min elige al próximo cliente) y régimen de publicación (cada 30 min)
    setTimeout(() => runMetaRoundTick().catch(e => console.warn('[META-AI]', e.message)), 90_000).unref();
    setInterval(() => runMetaRoundTick().catch(e => console.warn('[META-AI]', e.message)), 10 * 60_000).unref();
    setTimeout(() => runRegimeTick().catch(e => console.warn('[REGIMEN]', e.message)), 5 * 60_000).unref();
    setInterval(() => runRegimeTick().catch(e => console.warn('[REGIMEN]', e.message)), 30 * 60_000).unref();

    // 9. Prospectos de la agencia: una búsqueda automática por día (nicho rotativo del plan de búsqueda)
    setTimeout(() => { try { runAgencyProspectAutoTick(); } catch (e) { console.warn('[PROSPECTOS]', e.message); } }, 4 * 60_000).unref();
    setInterval(() => { try { runAgencyProspectAutoTick(); } catch (e) { console.warn('[PROSPECTOS]', e.message); } }, 20 * 60_000).unref();

    // 10. 🔥 Virales: una vez por día (desde las 7) busca lo viral del nicho de cada cliente, sin IA
    viralHunter.startScheduler();

    // 7. Crecimiento: cada 20 min mide las publicaciones de un cliente o, una vez por semana, Gemini saca conclusiones
    setTimeout(() => runGrowthTick().catch(e => console.warn('[CRECIMIENTO]', e.message)), 3 * 60_000).unref();
    setInterval(() => runGrowthTick().catch(e => console.warn('[CRECIMIENTO]', e.message)), 20 * 60_000).unref();

    // Resumen diario automático (ventana 07:00–08:00, sin navegador, 1 vez por día)
    let lastSummaryDate = '';
    const runDailySummaryTick = async () => {
      if (!pcAllows('principal')) return;
      const todayKey = localDay(new Date());
      if (lastSummaryDate === todayKey || !slotAllowed('daily_summary')) return;
      await buildDailyExecutiveSummary({ db: readAgencyDB() });
      lastSummaryDate = todayKey;
    };
    setTimeout(() => runDailySummaryTick().catch(() => {}), 2 * 60_000).unref();
    setInterval(() => runDailySummaryTick().catch(() => {}), 15 * 60_000).unref();

    // Onboarding automático de Meta (invitación → aceptación → OAuth) cada 2 minutos para clientes pendientes
    const runMetaOnboardingTick = async () => {
      if (!pcAllows('principal')) return;
      try {
        const db = readAgencyDB();
        for (const c of db.clients || []) {
          const st = String(c?.status || '').toLowerCase();
          if (!c || c.archived || ['paused', 'inactive', 'cancelled', 'archived'].includes(st)) continue;
          if (c.id === db.settings?.agencyAccountClientId) continue;
          if (c.metaInstagram?.accessToken) continue;
          const handle = normalizeCleanIgHandle(c.igHandle || '');
          if (!isValidIgHandleFormat(handle)) continue;
          await runAutoMetaOnboarding(c.id).catch(e => console.warn('[META-ONBOARD]', handle, e.message));
        }
      } catch (e) {
        console.warn('[META-ONBOARD-TICK]', e.message);
      }
    };
    setTimeout(() => runMetaOnboardingTick().catch(() => {}), 45_000).unref();
    setInterval(() => runMetaOnboardingTick().catch(() => {}), 2 * 60_000).unref();

    const makeCarouselMediaHooks = (clientId) => ({
      loadImageFn: async (up) => {
        const u = String(up?.url || '');
        if (u.startsWith('/agency-uploads/') || u.startsWith('/uploads/')) {
          const rel = decodeURIComponent(u.replace(/^\/(agency-)?uploads\//, '').split('?')[0]);
          const localSrc = path.resolve(CLIENT_UPLOADS_DIR, rel);
          if (localSrc.startsWith(path.resolve(CLIENT_UPLOADS_DIR) + path.sep) && fs.existsSync(localSrc)) {
            return fs.readFileSync(localSrc);
          }
        }
        if (/^https?:\/\//i.test(u)) {
          const resp = await fetch(u, { signal: AbortSignal.timeout(20_000) });
          if (resp.ok) return Buffer.from(await resp.arrayBuffer());
        }
        return null;
      },
      // Primero el disco (y de ahí al respaldo de Google Drive): solo en Cloudinary se perdía si la cuenta se bloqueaba.
      uploadImageFn: async (buffer, filename) => saveRawClientUploadFile(clientId, filename, buffer)?.url || ''
    });

    // Auto-Carruseles desde carpetas de fotos propias del cliente (ventana 14:00–15:00, solo modo Material → Fábrica)
    const runDailyAutoCarouselsTick = async () => {
      if (!pcAllows('carousels')) return;
      if (!slotAllowed('feed_carousels')) return;
      try {
        const db = readAgencyDB();
        const active = (db.clients || []).filter(c => c.autoContentConfig?.autoCarouselsFromFeed === true && canClientPublishOrAutomate(c).ready);
        for (const c of active) {
          if (deps.autoCarouselBusy.has(c.id)) continue;
          const pending = findPendingCarouselFolders(c, { excludeAiFolders: true });
          if (!pending.length) continue;
          deps.autoCarouselBusy.add(c.id);
          try {
            const created = await generateAutoCarouselsForClient(c, {
              maxPerRun: 2,
              approvalStatus: 'scheduled',
              renderOverlays: true,
              excludeAiFolders: true,
              ...makeCarouselMediaHooks(c.id)
            });
            const added = deps.insertNewCarouselsAtomic(c.id, created);
            if (added.length) {
              recordEvolutionEvent('carousel', { clientId: c.id, count: added.length });
              console.log(`🧩 [Auto-Carruseles Editorial] ${c.businessName}: ${added.length} carrusel(es) diseñado(s) con texto sobre fotos propias.`);
            }
          } finally {
            deps.autoCarouselBusy.delete(c.id);
          }
        }
      } catch (e) {
        console.warn('[AUTO-CARRUSELES]', e.message);
      }
    };
    setTimeout(() => runDailyAutoCarouselsTick().catch(() => {}), 4 * 60_000).unref();
    setInterval(() => runDailyAutoCarouselsTick().catch(() => {}), 20 * 60_000).unref();

    // Auto-Historias diarias editoriales (frases limpias ↔ fotos Pexels/Pixabay 9:16, directo por API oficial)
    const autoStoryBusy = new Set();
    const makeStoryUploadHook = (clientId) => async (buffer, filename) => {
      const dataUri = `data:image/png;base64,${buffer.toString('base64')}`;
      let finalUrl = '';
      for (let attempt = 0; attempt < 2 && !finalUrl; attempt++) {
        try {
          const cld = await uploadBase64ToCloudinary(dataUri, filename);
          if (cld?.url) finalUrl = cld.url;
        } catch {}
      }
      const saved = saveRawClientUploadFile(clientId, filename, buffer);
      if (!finalUrl) finalUrl = saved?.url || '';
      if (finalUrl) {
        const freshUp = readAgencyDB();
        const fcUp = (freshUp.clients || []).find(x => x.id === clientId);
        if (fcUp) {
          registerAdminClientUpload({
            db: freshUp,
            client: fcUp,
            finalUrl,
            filename: saved?.filename || filename,
            isVideo: false,
            notes: 'Historia editorial automática',
            processingMode: 'ready',
            targetFormat: 'story',
            groupId: 'folder_story',
            groupName: 'Historias',
            sizeBytes: saved?.sizeBytes || buffer.length,
            provider: 'story-director',
            autoCreateReel: false
          });
          saveAgencyDB(freshUp);
        }
      }
      return finalUrl;
    };

    const runAutoStoriesForClient = async (clientId, { count = null, forceApproval = null } = {}) => {
      if (!clientId || autoStoryBusy.has(clientId)) return { busy: true, createdCount: 0, created: [] };
      const dbSnap = readAgencyDB();
      const c = (dbSnap.clients || []).find(x => x.id === clientId);
      if (!c) return { notFound: true, createdCount: 0, created: [] };
      const needed = count != null ? count : storiesNeededForToday(c, { startTomorrow: true });
      if (needed <= 0) return { createdCount: 0, created: [], message: 'Ya tenés cubiertos los próximos 3 meses de Historias según el plan del cliente.' };
      autoStoryBusy.add(clientId);
      try {
        const statusToUse = forceApproval || approvalStatus(c, 'scheduled');
        const { createdPosts, nextMemory } = await generateDailyStoriesForClient(c, {
          count: needed,
          approvalStatus: statusToUse,
          uploadImageFn: makeStoryUploadHook(c.id),
          startTomorrow: true
        });
        if (createdPosts.length) {
          updateAgencyDB((fresh) => {
            const target = (fresh.clients || []).find(x => x.id === clientId);
            if (!target) return;
            target.posts = Array.isArray(target.posts) ? target.posts : [];
            const existingIds = new Set(target.posts.map(p => p.id));
            target.posts.unshift(...createdPosts.filter(p => p && !existingIds.has(p.id)));
            target.autoContentConfig = {
              ...(target.autoContentConfig || {}),
              storyMemory: nextMemory,
              lastAutoStoriesDate: localDay(new Date()),
              updatedAt: new Date().toISOString()
            };
          });
          recordEvolutionEvent('story_daily', { clientId: c.id, count: createdPosts.length });
          console.log(`◎ [Auto-Historias] ${c.businessName || c.igHandle}: ${createdPosts.length} historia(s) editorial(es) programada(s) por API.`);
        }
        return { createdCount: createdPosts.length, created: createdPosts };
      } finally {
        autoStoryBusy.delete(clientId);
      }
    };

    const runDailyAutoStoriesTick = async () => {

      if (!pcAllows('stories')) return;
      if (!slotAllowed('daily_stories')) return;
      try {
        const db = readAgencyDB();
        const active = (db.clients || []).filter(c =>
          c && !c.archived && c.status !== 'cancelled' && c.status !== 'inactive'
          && c.autoContentConfig?.autoDailyStories === true
          && canClientPublishOrAutomate(c).ready
        );
        // Primero la cuenta con menos días de historias por delante
        active.sort((a, b) => contentGapsFor(a).story.days - contentGapsFor(b).story.days);
        for (const c of active) {
          if (!pcAllows('stories', c.id)) continue; // las dos PCs: cada cliente lo hace una sola
          if (storiesNeededForToday(c, { startTomorrow: true }) <= 0) continue;
          await runAutoStoriesForClient(c.id).catch(err => console.warn('[AUTO-HISTORIAS cliente]', c.businessName, err.message));
        }
      } catch (e) {
        console.warn('[AUTO-HISTORIAS]', e.message);
      }
    };
    setTimeout(() => runDailyAutoStoriesTick().catch(() => {}), 6 * 60_000).unref();
    setInterval(() => runDailyAutoStoriesTick().catch(() => {}), 20 * 60_000).unref();

    app.post('/api/agency/admin/clients/:id/stories/auto-generate', async (req, res) => {
      try {
        const rawCount = req.body?.count;
        // Pedido manual: siempre genera un bloque completo de 4 historias en horarios pico distintos
        const count = rawCount != null ? Math.max(1, Math.min(8, Number(rawCount) || 4)) : 4;
        const out = await runAutoStoriesForClient(req.params.id, { count });
        if (out.notFound) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
        if (out.busy) return res.json({ success: true, createdCount: 0, message: 'Ya se están generando Historias para este cliente.' });
        return res.json({ success: true, createdCount: out.createdCount, message: out.message || '', posts: out.created });
      } catch (e) {
        return res.status(500).json({ success: false, error: e.message || 'No se pudieron generar las Historias.' });
      }
    });

    // Topes diarios de producción (se pueden ajustar sin tocar código con variables de entorno)
    const AVATAR_TANDAS_PER_DAY = Math.max(1, Math.min(6, Number(process.env.KS_AVATAR_TANDAS_PER_DAY) || 3));
    // Producción en bucle SIN tope diario: lo que no entra en el día va al calendario de los días siguientes.
    // Solo para si el usuario apaga la producción. KS_FACTORY_REELS_PER_DAY > 0 pone un tope si alguna vez hace falta.
    const FACTORY_REELS_PER_DAY = Number(process.env.KS_FACTORY_REELS_PER_DAY) > 0 ? Number(process.env.KS_FACTORY_REELS_PER_DAY) : Infinity;
    const FACTORY_QUEUE_DEPTH = Math.max(1, Math.min(6, Number(process.env.KS_FACTORY_QUEUE_DEPTH) || 2));

    // Auto-Avatar diario (hasta AVATAR_TANDAS_PER_DAY tandas con videos por día por cliente).
    // Registro propio y reglas en avatar-daily-runner.mjs: cuenta solo tandas que entregaron videos,
    // reintenta con espera, sobrevive a reinicios y comparte el tope de ventanas con los carruseles.
    avatarDaily.recoverInterruptedAvatarRuns({ dataDir: DATA_DIR, today: localDay(new Date()), log: m => console.log(m) });
    const runDailyAvatarAutoTick = async () => {
      if (!pcAllows('avatar')) return;
      if (!slotAllowed('daily_avatars')) return;
      const maxSlots = Math.max(1, Math.min(5, Number(process.env.KS_MAX_CHROME_WINDOWS) || 5));
      let renderTurn = false;
      try {
        renderTurn = queueOrganizer.whoseTurn(readAgencyDB(), { pendingRender: contentQueue.pending().length }).turn === 'render';
      } catch {}
      if (!avatarDaily.canStartAvatarNow({ activeBrowsers: activeBrowsers.size, maxSlots, contentJobRunning: Boolean(deps.contentJobRunning), renderTurn })) return;
      try {
        const todayLocal = localDay(new Date());
        const db = readAgencyDB();
        const picked = avatarDaily.pickAvatarDailyCandidate(db.clients || [], {
          today: todayLocal,
          tandasPerDay: AVATAR_TANDAS_PER_DAY,
          busyIds: new Set(activeBrowsers.keys())
        });
        const c = picked.client;
        if (!c) return;
        // Si a la cuenta le quedan pocas frases propias, el equipo IA (guionista con su voz) escribe aperturas nuevas
        try {
          const { callFreeLlmApi } = await import('../llm-router.mjs');
          await avatarPhrases.ensureFreshAvatarPhrases(c, {
            callLlm: ({ systemPrompt, userPrompt, models }) => callFreeLlmApi({ systemPrompt, userPrompt, models, json: true, temperature: 0.85, maxTokens: 900, timeoutMs: 40_000 }),
            updateDb: updateAgencyDB,
            log: m => console.log(m)
          });
        } catch (err) { console.warn('[AUTO-AVATAR frases]', err.message); }
        avatarDaily.recordAvatarStart(c.id, { today: todayLocal });
        avatarDaily.dailyRuns.set(c.id, todayLocal);
        let fakeStatus = 200;
        let fakePayload = null;
        const fakeReq = { params: { id: c.id }, body: { kind: 'balanced', maxVideos: 1 } };
        const fakeRes = {
          status(code) { fakeStatus = code; return this; },
          json(obj) { fakePayload = obj; return obj; }
        };
        try {
          await avatarGenerateHandler(fakeReq, fakeRes);
        } catch (err) {
          fakeStatus = 500;
          fakePayload = { success: false, error: err.message };
        }
        if (fakeStatus < 400 && fakePayload?.success) {
          updateAgencyDB((fresh) => {
            const target = (fresh.clients || []).find(x => x.id === c.id);
            if (target) {
              const prevCfg = target.autoContentConfig || {};
              target.autoContentConfig = { ...prevCfg, lastAvatarDailyDate: todayLocal, updatedAt: new Date().toISOString() };
            }
          });
          recordEvolutionEvent('avatar_daily', { clientId: c.id, clientName: c.businessName || c.igHandle });
          console.log(`🧑 [Auto-Avatar Diario] ${c.businessName || c.igHandle}: tanda iniciada (${picked.state.done}/${AVATAR_TANDAS_PER_DAY} con videos hoy).`);
        } else if (fakePayload?.photoMissing) {
          // Sin foto real que se pueda abrir: no es una falla. Se pausa el avatar de la cuenta hasta que suban otra foto.
          avatarDaily.dailyRuns.delete(c.id);
          avatarDaily.recordAvatarNoPhoto(c.id, { photoRef: avatarDaily.avatarPhotoRef(c), error: fakePayload.error, today: todayLocal });
          console.log(`🧑 [Auto-Avatar Diario] ${c.businessName || c.igHandle}: pausado, falta una foto que se pueda abrir (vuelve solo al subir otra).`);
        } else {
          // No llegó a abrir Gemini (frases, perfil ocupado…): cuenta como falla y reintenta con espera
          avatarDaily.dailyRuns.delete(c.id);
          avatarDaily.recordAvatarEnd(c.id, { got: 0, code: 1, today: todayLocal, error: fakePayload?.error || `HTTP ${fakeStatus}` });
          console.warn(`🧑 [Auto-Avatar Diario] ${c.businessName || c.igHandle}: no arrancó (${fakePayload?.error || fakeStatus}).`);
        }
      } catch (e) {
        console.warn('[AUTO-AVATAR]', e.message);
      }
    };
    setTimeout(() => runDailyAvatarAutoTick().catch(() => {}), 5 * 60_000).unref();
    setInterval(() => runDailyAvatarAutoTick().catch(() => {}), 10 * 60_000).unref();

    // Auto-Carruseles IA diarios: Meta AI (ChatGPT solo si KS_AUTO_CHATGPT_CAROUSELS=1) por cada cliente con el interruptor ON.
    // Apenas arranca el servidor, abre AMBOS proveedores juntos en paralelo (en distintos perfiles Chrome)
    // y encadena el siguiente turno sin esperar 15 min si un cliente terminó su tanda.
    // Meta AI corta solo a las 5 imágenes diarias (queda bloqueado hasta el otro día); ChatGPT avisa su límite igual.
    const DAILY_AI_TARGET_PER_PROVIDER = Math.max(1, Math.min(20, Number(process.env.KS_AI_CAROUSELS_PER_PROVIDER) || 10));
    const getDailyAiCounts = (cfg = {}, today) => {
      const prev = cfg.dailyAiCarouselCounts && cfg.dailyAiCarouselCounts.date === today ? cfg.dailyAiCarouselCounts : null;
      return {
        date: today,
        chatgpt: Number(prev?.chatgpt) || 0,
        meta: Number(prev?.meta) || 0,
        chatgptBlockedDate: prev?.chatgptBlockedDate || '',
        metaBlockedDate: prev?.metaBlockedDate || ''
      };
    };
    const runDailyChatgptCarouselTick = async () => {
      if (!pcAllows('carousels')) return;
      if (!slotAllowed('ai_carousels')) return;
      try {
        const maxSlots = Math.max(1, Math.min(5, Number(process.env.KS_MAX_CHROME_WINDOWS) || 5));
        if (activeBrowsers.size >= maxSlots) return;
        // Cola inteligente: nunca abrir navegadores mientras la Fábrica graba (sale a saltos), y ceder el turno
        // cuando la organizadora dice que faltan antes reels que feed.
        if (deps.contentJobRunning) return;
        const now = new Date();
        const todayLocal = localDay(now);
        const db = readAgencyDB();
        if (activeBrowsers.size === 0 && queueOrganizer.whoseTurn(db, { pendingRender: contentQueue.pending().length }).turn === 'render') return;
        const chatgptCandidates = [];
        const metaCandidates = [];
        // ChatGPT en automático queda suspendido (su cupo diario se usa para otras cosas); el botón manual de
        // Contenido feed sigue andando. Solo vuelve si se prende KS_AUTO_CHATGPT_CAROUSELS=1 a propósito.
        const allowChatgptCarousel = process.env.KS_AUTO_CHATGPT_CAROUSELS === '1' && isControlEnabled(db, 'carousel_chatgpt');
        const allowMetaCarousel = isControlEnabled(db, 'carousel_meta');
        if (!allowChatgptCarousel && !allowMetaCarousel) return;
        for (const c of db.clients || []) {
          if (!c || c.archived || c.status === 'cancelled' || c.status === 'inactive') continue;
          if (c.autoContentConfig?.autoChatgptCarousels !== true) continue;
          const igAcc = String(c.igHandle || '').replace(/^@/, '').trim();
          if (!igAcc) continue;
          if (activeBrowsers.has(c.id)) continue;
          const cnt = getDailyAiCounts(c.autoContentConfig, todayLocal);
          const chatgptBlock = getAiProviderBlockInfo(c.autoContentConfig, 'chatgpt', igAcc, todayLocal, now);
          const metaBlock = getAiProviderBlockInfo(c.autoContentConfig, 'meta', igAcc, todayLocal, now);
          const needChatgpt = allowChatgptCarousel && cnt.chatgpt < DAILY_AI_TARGET_PER_PROVIDER && !chatgptBlock.blocked;
          const needMeta = allowMetaCarousel && cnt.meta < DAILY_AI_TARGET_PER_PROVIDER && !metaBlock.blocked;
          if (needChatgpt) chatgptCandidates.push({ c, count: cnt.chatgpt, provider: 'chatgpt' });
          if (needMeta) metaCandidates.push({ c, count: cnt.meta, provider: 'meta' });
        }
        chatgptCandidates.sort((a, b) => a.count - b.count);
        metaCandidates.sort((a, b) => a.count - b.count);

        const toLaunch = [];
        const usedClients = new Set();
        // Una ventana guardada para el avatar diario mientras alguna cuenta tenga avatares pendientes hoy
        let avatarReserve = 0;
        try {
          if (maxSlots > 1 && avatarDaily.dailyRuns.size === 0 && avatarDaily.avatarSlotWanted(db.clients || [], { today: todayLocal, tandasPerDay: AVATAR_TANDAS_PER_DAY })) avatarReserve = 1;
        } catch {}
        const availableSlots = Math.max(0, maxSlots - activeBrowsers.size - avatarReserve);
        // Llena hasta maxSlots (máx. 5) navegadores en paralelo alternando ChatGPT y Meta AI sin repetir cliente
        let ci = 0;
        let mi = 0;
        while (toLaunch.length < availableSlots && (ci < chatgptCandidates.length || mi < metaCandidates.length)) {
          while (ci < chatgptCandidates.length && usedClients.has(chatgptCandidates[ci].c.id)) ci++;
          if (ci < chatgptCandidates.length && toLaunch.length < availableSlots) {
            toLaunch.push(chatgptCandidates[ci]);
            usedClients.add(chatgptCandidates[ci].c.id);
            ci++;
          }
          while (mi < metaCandidates.length && usedClients.has(metaCandidates[mi].c.id)) mi++;
          if (mi < metaCandidates.length && toLaunch.length < availableSlots) {
            toLaunch.push(metaCandidates[mi]);
            usedClients.add(metaCandidates[mi].c.id);
            mi++;
          }
        }
        if (!toLaunch.length) return;

        await Promise.allSettled(toLaunch.map(async (picked) => {
          const result = await launchChatgptCarouselForClient(picked.c.id, { sheets: 1, provider: picked.provider });
          if (result?.ok) {
            recordEvolutionEvent('chatgpt_carousel_daily', { clientId: picked.c.id, provider: picked.provider, topic: result.topic });
            console.log(`🎨 [Auto-Carrusel IA 5+5] ${picked.c.businessName || picked.c.igHandle}: "${result.topic}" iniciado (${picked.provider}).`);
          }
        }));
      } catch (e) {
        console.warn('[AUTO-CHATGPT]', e.message);
      }
    };
    setTimeout(() => runDailyChatgptCarouselTick().catch(() => {}), 15_000).unref();
    setInterval(() => runDailyChatgptCarouselTick().catch(() => {}), 5 * 60_000).unref();

    // Carruseles 100% locales (fotos de stock + texto editorial, sin navegador): cuando ChatGPT y Meta AI ya
    // llegaron a su límite del día, la Fábrica sigue produciendo feed sola.
    // Sin navegador: se fabrican siempre que a la cuenta le falte feed para su banco de 30 días (no solo cuando la IA de
    // navegador se agotó). Corren en las dos PCs cuando la Fábrica de reels está repartida entre las dos.
    const LOCAL_CAROUSELS_PER_DAY = Math.max(1, Math.min(30, Number(process.env.KS_LOCAL_CAROUSELS_PER_DAY) || 20));
    // Cuenta cuyo carrusel falló (la IA no escribió el texto o no hubo fotos): descansa 25 min y le toca a la siguiente
    const localCarouselRestUntil = new Map();
    const LOCAL_CAROUSEL_REST_MS = 25 * 60_000;
    const buildOneLocalCarousel = async (c, today) => {
      const { items, groupId, error, source } = await buildStockCarouselFolder(c, { count: 4 });
      if (items.length < 3) {
        if (error) console.warn('[CARRUSEL-LOCAL]', c.businessName, error);
        localCarouselRestUntil.set(c.id, Date.now() + LOCAL_CAROUSEL_REST_MS);
        return;
      }
      const hooks = makeCarouselMediaHooks(c.id);
      const created = await generateAutoCarouselsForClient({ ...c, uploads: [...(c.uploads || []), ...items] }, {
        groupId, maxPerRun: 1, approvalStatus: 'scheduled', renderOverlays: true, excludeAiFolders: true, requireAiPlan: true, ...hooks,
        planFromBank: (cl, { slides: n }) => takeCarouselPlan(cl, { slides: n, pick: isPrincipalPc() ? 'first' : 'last' }),
        releasePlan: (pl) => releaseBankItem(pl.bankId),
        loadImageFn: async (up) => loadLocalGeneratedImage(up) || hooks.loadImageFn(up)
      });
      const added = deps.insertNewCarouselsAtomic(c.id, created.map(p => ({ ...p, source: 'local_carousel_factory', stockIds: items.map(i => i.stockId) })));
      const addedIds = new Set((added || []).map(p => p.id));
      for (const p of created) if (p.bankId && !addedIds.has(p.id)) releaseBankItem(p.bankId);
      if (!addedIds.size) {
        // Sin carrusel (la IA no escribió el texto): no se gastan las fotos y la cuenta descansa
        localCarouselRestUntil.set(c.id, Date.now() + LOCAL_CAROUSEL_REST_MS);
        console.warn(`[CARRUSEL-LOCAL] ${c.businessName}: la IA no escribió el texto; se reintenta en 25 min.`);
        return;
      }
      updateAgencyDB((fresh) => {
        const target = (fresh.clients || []).find(x => x.id === c.id);
        if (!target) return;
        for (const p of target.posts || []) {
          if (addedIds.has(p.id) && !p.scheduledAt) p.scheduledAt = regimeNextSlots(target, 'feed', 1, { startTomorrow: true })[0] || null;
        }
        const prevCfg = target.autoContentConfig || {};
        target.autoContentConfig = {
          ...prevCfg,
          localCarouselDate: today,
          localCarouselCount: localCarouselsToday(target, today) + (addedIds.size ? 1 : 0),
          localCarouselStockIds: [...items.map(i => i.stockId), ...(prevCfg.localCarouselStockIds || [])].slice(0, 400),
          updatedAt: new Date().toISOString()
        };
      });
      if (addedIds.size) {
        recordEvolutionEvent('carousel', { clientId: c.id, count: addedIds.size, source: 'local' });
        const g = contentGapsFor(c).feed;
        console.log(`🧩 [Carrusel Local] ${c.businessName}: carrusel de ${items.length} láminas (${source}) armado sin navegador. Feed: ${g.have + 1}/${g.need} para 30 días.`);
      }
    };
    // Varios a la vez (cada uno de una cuenta distinta): lo que dé la PC. Con la PC cargada (grabando o con mucho
    // trabajo) baja a uno solo. KS_LOCAL_CAROUSEL_PARALLEL fija el máximo.
    const LOCAL_CAROUSEL_PARALLEL = Math.max(1, Math.min(6, Number(process.env.KS_LOCAL_CAROUSEL_PARALLEL) || 3));
    const localCarouselWorking = new Set();
    const runLocalCarouselsTick = async () => {
      if (!pcAllows('carousels') && !pcAllows('factory_reels')) return;
      if (!slotAllowed('feed_carousels') || deps.contentJobRunning) return;
      const load = os.loadavg()[0] / Math.max(1, os.cpus().length);
      const room = (load > 1.75 ? 1 : LOCAL_CAROUSEL_PARALLEL) - localCarouselWorking.size;
      if (room <= 0) return;
      try {
        const today = localDay(new Date());
        const db = readAgencyDB();
        // En orden: primero la cuenta a la que antes se le acaba el feed; las de banco lleno no entran.
        const candidates = rankByGap(db.clients, 'feed')
          .filter(c => !localCarouselWorking.has(c.id) && (localCarouselRestUntil.get(c.id) || 0) < Date.now() && canClientPublishOrAutomate(c).ready
            && wantsLocalCarousel(c, { today, perDay: LOCAL_CAROUSELS_PER_DAY, aiTarget: DAILY_AI_TARGET_PER_PROVIDER, chatgptAuto: process.env.KS_AUTO_CHATGPT_CAROUSELS === '1', onlyWhenAiDone: false }));
        // Las dos PCs no se pisan: la principal toma las cuentas 1ª, 3ª, 5ª… y la segunda la 2ª, 4ª… (si hay una sola, las dos)
        const mine = candidates.filter((_, i) => i % 2 === (isPrincipalPc() ? 0 : 1));
        const picked = (mine.length ? mine : candidates.slice(0, 1)).slice(0, room);
        for (const c of picked) {
          localCarouselWorking.add(c.id);
          buildOneLocalCarousel(c, today)
            .catch(e => console.warn('[CARRUSEL-LOCAL]', e.message))
            .finally(() => localCarouselWorking.delete(c.id));
        }
      } catch (e) {
        console.warn('[CARRUSEL-LOCAL]', e.message);
      }
    };
    setTimeout(() => runLocalCarouselsTick().catch(() => {}), 2 * 60_000).unref();
    setInterval(() => runLocalCarouselsTick().catch(() => {}), 2 * 60_000).unref();

    // Banco de guiones por nicho: ChatGPT (texto, no imágenes) escribe 100 carruseles por tanda (4 mensajes de 25)
    // cuando al nicho le quedan menos de BANK_MIN. Así la Fábrica no depende de la IA gratuita, que falla seguido.
    // Solo la PC principal abre ChatGPT; el banco viaja a la otra PC con la sincronización.
    let bankRefillBusy = false;
    const bankAccountPause = new Map(); // cuenta → hasta cuándo no se usa (sin sesión o con límite)
    const runBankRefillTick = async (wantedNiche = '') => {
      if (!isPrincipalPc() || !pcAllows('carousels') || bankRefillBusy || process.env.KS_SCRIPT_BANK === '0') return;
      const maxSlots = Math.max(1, Math.min(5, Number(process.env.KS_MAX_CHROME_WINDOWS) || 5));
      if (activeBrowsers.size >= maxSlots || deps.contentJobRunning) return;
      const db = readAgencyDB();
      const needy = nichesByNeed(db).filter(n => needsRefill(db, n.niche));
      // El nicho pedido primero; si ninguna de sus cuentas puede abrir ChatGPT ahora, se prueba el siguiente
      const ordered = [...needy.filter(n => n.niche === wantedNiche), ...needy.filter(n => n.niche !== wantedNiche)];
      let pickN = null;
      let acc = null;
      for (const n of ordered) {
        // La cuenta: la del nicho con menos feed por delante, con @usuario, sin navegador abierto y sin pausa
        // (el banco es del nicho: si sus cuentas no pueden, cualquier otro perfil con ChatGPT sirve para escribirlo)
        acc = rankByGap(n.clients, 'feed').concat(n.clients, (db.clients || []).filter(c => c && !c.archived && c.status !== 'cancelled'))
          .find(c => String(c.igHandle || '').replace(/^@/, '').trim() && !activeBrowsers.has(c.id)
            && (bankAccountPause.get(String(c.igHandle).replace(/^@/, '').trim()) || 0) < Date.now());
        if (acc) { pickN = n; break; }
      }
      if (!acc) return;
      const account = String(acc.igHandle).replace(/^@/, '').trim();
      bankRefillBusy = true;
      const busyId = `banco-guiones:${pickN.niche}`;
      activeBrowsers.set(acc.id, { status: 'chatgpt_script_bank', startedAt: new Date().toISOString() });
      markBusy(busyId, { tipo: 'banco de guiones', detalle: `ChatGPT escribe 100 carruseles de ${pickN.niche}` });
      try {
        console.log(`📚 [BANCO] ${pickN.niche}: quedan ${pickN.available} guiones; le pido 100 a ChatGPT con KS-${account}.`);
        const out = await refillNicheBank({ niche: pickN.niche, account, db });
        if (out.code === 2) bankAccountPause.set(account, Date.now() + 6 * 3600_000);
        else if (out.limit || out.code === 3) bankAccountPause.set(account, Date.now() + 3 * 3600_000);
        else if (!out.added) bankAccountPause.set(account, Date.now() + 60 * 60_000);
        console.log(`📚 [BANCO] ${pickN.niche}: +${out.added} guiones (${out.answers} respuesta/s, salida ${out.code}${out.limit ? ', con límite' : ''}).`);
        if (out.added) recordEvolutionEvent('script_bank_refill', { niche: pickN.niche, added: out.added, account });
      } catch (e) {
        bankAccountPause.set(account, Date.now() + 60 * 60_000);
        console.warn('[BANCO]', e.message);
      } finally {
        activeBrowsers.delete(acc.id);
        clearBusy(busyId);
        bankRefillBusy = false;
      }
    };
    // Cada vez que la Fábrica toma un guion y el nicho quedó con menos de BANK_MIN, se pide la tanda enseguida
    setRefillTrigger((niche) => { setTimeout(() => runBankRefillTick(niche).catch(() => {}), 5_000).unref?.(); });
    setTimeout(() => runBankRefillTick().catch(() => {}), 3 * 60_000).unref();
    setInterval(() => runBankRefillTick().catch(() => {}), 15 * 60_000).unref();

    // Reparto automático en cadena del cupo diario gratuito de Cloudflare (ventanas 06:45–07:45 y 15:00–16:00)
    let cfFillerRunning = false;
    const runDailyCloudflareFillerTick = async () => {
      if (!pcAllows('carousels')) return;
      if (cfFillerRunning || !slotAllowed('cloudflare_images')) return;
      if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN) return;
      cfFillerRunning = true;
      try {
        const db = readAgencyDB();
        const eligibleClients = (db.clients || []).filter(c => {
          if (!c || c.archived || ['inactive', 'cancelled', 'paused', 'archived'].includes(String(c.status || '').toLowerCase())) return false;
          const mode = normalizeProductionMode(null, c.autoContentConfig);
          if (mode === 'client_as_is') return false;
          return c.autoContentConfig?.autoCloudflareImages === true || mode === 'factory_full';
        });
        if (!eligibleClients.length) return;
        const plan = planDailyCloudflareBatch(eligibleClients, { maxPerClientPerRun: 4, reserveImages: 25, bankTargetPerClient: 12 });
        if (!plan.allocations.length) return;
        for (const alloc of plan.allocations) {
          const client = (db.clients || []).find(c => String(c.id) === String(alloc.clientId));
          if (!client) continue;
          const pack = await generateClientImagePack({
            client,
            count: alloc.imagesToGenerate,
            format: 'carousel',
            purpose: alloc.purpose
          });
          if (pack.created.length) {
            console.log(`🖼️ [Cloudflare Banco Diario] ${alloc.name}: +${pack.created.length} imagen(es) gratis (${alloc.purpose}). Restan ~${pack.quota.estimatedFastImagesLeft} hoy.`);
          }
        }
      } catch (e) {
        console.warn('[CLOUDFLARE-FILLER]', e.message);
      } finally {
        cfFillerRunning = false;
      }
    };
    setTimeout(() => runDailyCloudflareFillerTick().catch(() => {}), 2 * 60_000).unref();
    setInterval(() => runDailyCloudflareFillerTick().catch(() => {}), 30 * 60_000).unref();

    // Reels orgánicos diarios con Avatar + Guion de nuestra fábrica (ventana exclusiva 09:30–12:30, sin tocar uploads del cliente)
    // Encola 1 reel de la Fábrica orgánica para un cliente: clip de avatar menos usado o, si no hay, video de stock
    // relacionado con el tema + guion con IA. Lo usan el tick automático y el botón «🏭 Pedir a la Fábrica».
    const enqueueFactoryReel = async (c, cfg, busyUploads) => {
      // Un clip que falla no suma usos y volvía a salir primero: la cola lo reintentaba cada 9 min y no creaba nada más
      // (1-ene: 19 fallos seguidos del mismo reel de avatar de braianiurato). Con 2 fallos en 6 h se saltea por ahora.
      const failSince = Date.now() - 6 * 3600_000;
      const failCount = new Map();
      for (const it of contentQueue.list()) {
        if (it.clientId !== c.id || it.status !== 'failed' || new Date(it.finishedAt || 0).getTime() < failSince) continue;
        failCount.set(it.uploadId, (failCount.get(it.uploadId) || 0) + 1);
      }
      const avatarClips = (c.uploads || [])
        .filter(u => u && u.type === 'video' && u.status !== 'trashed' && isAvatarMaterial(u) && !busyUploads.has(u.id) && (failCount.get(u.id) || 0) < 2 && !/silencio|silent/i.test(String(u.filename || u.notes || '')))
        .sort((a, b) => {
          const countDiff = (Number(a.factoryReelUseCount) || 0) - (Number(b.factoryReelUseCount) || 0);
          if (countDiff !== 0) return countDiff;
          return String(a.lastFactoryReelAt || '').localeCompare(String(b.lastFactoryReelAt || ''));
        });
      let clip = avatarClips[0];
      const topic = resolveReelTopic(c);
      if (!clip) {
        // Cuenta de marca (o sin clips de avatar): video vertical de stock RELACIONADO con el tema del reel
        const got = await fetchStockReelClip(c, { topic });
        if (!got?.buffer) return { queued: false, error: got?.error || 'No se encontró un video de stock relacionado.' };
        const saved = saveRawClientUploadFile(c.id, got.filename, got.buffer);
        // Subir también a Cloudinary: así el panel de la nube lo ve (antes daba 404) y Meta lo puede leer
        let publicUrl = '';
        try {
          const cld = await uploadToCloudinaryWithFailover({ file: new Blob([got.buffer], { type: 'video/mp4' }), filename: got.filename, resourceType: 'video', folder: `karen-studio/clientes/${c.id}/stock` });
          publicUrl = cld?.url || '';
        } catch {}
        const upload = {
          id: `up_stk_${Date.now().toString(36)}`, filename: saved.filename, url: publicUrl || saved.url, localUrl: saved.url, type: 'video', status: 'pending',
          groupId: STOCK_REEL_GROUP.id, groupName: STOCK_REEL_GROUP.name, targetFormat: 'reel', processingMode: 'edit',
          autoCreateReel: false, stockId: got.stockId, provider: `stock-${got.source}`, sizeBytes: saved.sizeBytes,
          durationSec: got.durationSec, notes: `Stock relacionado con: ${topic}`, createdAt: new Date().toISOString()
        };
        updateAgencyDB((fresh) => {
          const t = (fresh.clients || []).find(x => x.id === c.id);
          if (!t) return;
          t.uploads = [...(t.uploads || []), upload];
          t.autoContentConfig = { ...(t.autoContentConfig || {}), stockReelIds: [got.stockId, ...(t.autoContentConfig?.stockReelIds || [])].slice(0, 500) };
        });
        clip = upload;
      }
      let idea = null;
      try {
        const copy = await generateCopyAndCtaWithAI({
          client: c,
          topic,
          format: 'reel',
          brief: clip.avatarPhrase || clip.notes || `Reel orgánico con avatar para ${c.businessName || c.igHandle}`
        });
        if (copy && (copy.hook || copy.title || copy.caption)) {
          idea = {
            hook: copy.hook || copy.title || '',
            reveal: copy.cta || '',
            caption: copy.caption || '',
            hashtags: Array.isArray(copy.hashtags) ? copy.hashtags.join(' ') : String(copy.hashtags || ''),
            cta: copy.cta || '',
            description: copy.hook || copy.title || `Reel orgánico ${c.businessName || ''}`
          };
        }
      } catch {}
      const queued = contentQueue.enqueue({
        clientId: c.id,
        uploadId: clip.id,
        kind: queueKindFor({ targetFormat: 'reel' }, cfg, c),
        force: true,
        idea,
        isFactoryAvatarReel: true
      });
      if (queued) busyUploads.add(clip.id);
      return { queued: Boolean(queued), clip };
    };

    const runDailyFactoryReelsTick = async () => {
      if (!pcAllows('factory_reels')) return;
      if (!slotAllowed('factory_reels')) return;
      try {
        // Solo encola (guion con IA, sin CPU): puede correr con navegadores abiertos. Así la organizadora ve
        // reels pendientes y le da el turno al render cuando los navegadores terminan.
        if (deps.contentJobRunning) return;
        const db = readAgencyDB();
        const cfg = contentQueueSettings(db);
        if (!cfg.enabled) return;
        const todayLocal = localDay(new Date());
        const candidates = (db.clients || []).filter(c => {
          if (!c || c.archived || ['inactive', 'cancelled', 'paused', 'archived'].includes(String(c.status || '').toLowerCase())) return false;
          if (!canClientPublishOrAutomate(c).ready) return false;
          if (!pcAllows('factory_reels', c.id)) return false; // las dos PCs: cada cliente lo hace una sola
          const mode = normalizeProductionMode(null, c.autoContentConfig);
          const wantsFactoryReels = c.autoContentConfig?.autoFactoryReels === true || mode === 'factory_full';
          if (!wantsFactoryReels) return false;
          return c.autoContentConfig?.lastFactoryReelDate !== todayLocal || (Number(c.autoContentConfig?.factoryReelCount) || 1) < FACTORY_REELS_PER_DAY;
        });
        // En orden: primero la cuenta a la que antes se le acaban los reels (banco de 30 días); la que ya lo tiene
        // lleno no recibe más hasta que las demás se pongan al día
        const order = new Map(rankByGap(candidates, 'reel').map((c, i) => [c.id, i]));
        candidates.splice(0, candidates.length, ...candidates.filter(c => order.has(c.id)).sort((a, b) => order.get(a.id) - order.get(b.id)));
        const busyUploads = new Set(contentQueue.pending().map(it => it.uploadId));
        for (const c of candidates) {
          const { queued, clip, error } = await enqueueFactoryReel(c, cfg, busyUploads);
          if (error) { console.warn('[FABRICA-ORGANICA]', c.businessName, error); continue; }
          if (queued) {
            updateAgencyDB((fresh) => {
              const target = (fresh.clients || []).find(x => x.id === c.id);
              if (target) {
                const prevCfg = target.autoContentConfig || {};
                const factoryReelCount = prevCfg.lastFactoryReelDate === todayLocal ? (Number(prevCfg.factoryReelCount) || 1) + 1 : 1;
                target.autoContentConfig = { ...prevCfg, lastFactoryReelDate: todayLocal, factoryReelCount, updatedAt: new Date().toISOString() };
              }
            });
            const fromStock = clip.groupId === STOCK_REEL_GROUP.id;
            console.log(`🎬 [Fábrica Orgánica] ${c.businessName || c.igHandle}: reel ${fromStock ? 'con video de stock' : 'con avatar'} "${clip.filename || clip.id}" encolado.`);
            setImmediate(() => runContentQueueTick().catch(e => console.warn('[COLA]', e.message)));
            // Bucle continuo: mantiene la cola con FACTORY_QUEUE_DEPTH reels esperando (el render va de a uno)
            if (contentQueue.pending().length >= FACTORY_QUEUE_DEPTH) break;
          }
        }
      } catch (e) {
        console.warn('[FABRICA-ORGANICA]', e.message);
      }
    };
    setTimeout(() => runDailyFactoryReelsTick().catch(() => {}), 60_000).unref();
    setInterval(() => runDailyFactoryReelsTick().catch(() => {}), 3 * 60_000).unref();

    // Botón «🏭 Pedir a la Fábrica» de la Carpeta Reels: mete N reels de la Fábrica en la cola de render ya mismo,
    // aunque el cliente no tenga la Fábrica orgánica prendida. No cuenta para el cupo diario automático.
    const manualReelRequests = new Set();
    app.post('/api/agency/admin/clients/:id/reels-factory/queue', (req, res) => {
      const clientId = req.params.id;
      const db = readAgencyDB();
      const c = (db.clients || []).find(x => x.id === clientId);
      if (!c) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      if (manualReelRequests.has(clientId)) return res.status(409).json({ success: false, error: 'La Fábrica todavía está cargando el pedido anterior de reels de este cliente.' });
      const count = Math.max(1, Math.min(10, Math.round(Number(req.body?.count) || 1)));
      manualReelRequests.add(clientId);
      // Buscar el video y escribir el guion lleva unos segundos por reel: se responde ya y se encola en segundo plano
      res.status(202).json({ success: true, requested: count, message: `Pedido de ${count} reel(s) enviado a la cola de la Fábrica.` });
      (async () => {
        const cfg = contentQueueSettings(readAgencyDB());
        const busyUploads = new Set(contentQueue.pending().map(it => it.uploadId));
        let queued = 0;
        const errors = [];
        for (let n = 0; n < count; n++) {
          const fresh = (readAgencyDB().clients || []).find(x => x.id === clientId);
          if (!fresh) break;
          try {
            const out = await enqueueFactoryReel(fresh, cfg, busyUploads);
            if (out.queued) queued++; else errors.push(out.error || 'no entró en la cola (¿ya estaba?)');
          } catch (e) { errors.push(e.message); }
        }
        const name = c.businessName || c.igHandle || clientId;
        console.log(`🏭 [Fábrica reels] ${name}: ${queued}/${count} reel(s) encolados a pedido.${errors.length ? ` Fallas: ${[...new Set(errors)].join(' | ')}` : ''}`);
        if (queued) setImmediate(() => runContentQueueTick({ force: true }).catch(e => console.warn('[COLA]', e.message)));
        if (!queued || errors.length) {
          updateAgencyDB((fresh) => addAdminNotification(fresh, {
            type: 'factory_reels_request',
            clientId,
            message: queued
              ? `🏭 Entraron ${queued} de ${count} reel(s) de ${name} en la cola de la Fábrica (${errors.length} falló: ${errors[0]}).`
              : `⚠️ No se pudo encolar ningún reel de ${name}: ${errors[0] || 'error desconocido'}.`
          }));
        }
      })().catch(e => console.warn('[FABRICA-REELS]', e.message)).finally(() => manualReelRequests.delete(clientId));
    });

    // Alarma de tamaño: la nube (Vercel) no acepta pedidos de más de 4,5 MB. Lo que viaja es la base comprimida;
    // si pasa los 3 MB se avisa una vez por día para actuar antes de que se corte la sincronización (29-dic).
    const SYNC_ALERT_BYTES = Math.max(500_000, Number(process.env.KS_SYNC_ALERT_BYTES) || 3_000_000);
    let lastSizeAlertDay = '';
    const runDbSizeAlarmTick = () => {
      if (!pcAllows('principal')) return;
      try {
        const db = readAgencyDB();
        const { agencyProspects, agencyProspectRuns, factoryLibrary, ...light } = db;
        const bytes = gzipSync(Buffer.from(JSON.stringify({ db: light }))).length;
        const day = localDay(new Date());
        if (bytes < SYNC_ALERT_BYTES || lastSizeAlertDay === day) return;
        lastSizeAlertDay = day;
        const mb = (bytes / 1e6).toFixed(2);
        console.warn(`[BASE] ⚠️ La base comprimida pesa ${mb} MB (la nube corta en 4,5 MB).`);
        updateAgencyDB(fresh => {
          addAdminNotification(fresh, { type: 'db_size_alert', message: `⚠️ La base de datos comprimida ya pesa ${mb} MB y la nube acepta hasta 4,5 MB. Hay que achicarla antes de que deje de sincronizar.` });
        });
      } catch (e) { console.warn('[BASE]', e.message); }
    };
    setTimeout(runDbSizeAlarmTick, 5 * 60_000).unref();
    setInterval(runDbSizeAlarmTick, 60 * 60_000).unref();

    // Agente Estratega de Calendario (Sofía Mendoza): cada 2 h audita choques, sobrecargas o piezas sin fecha y ordena solo si hace falta
    let calOptBusy = false;
    const runCalendarStrategistTick = () => {
      if (!pcAllows('principal')) return;
      if (calOptBusy) return;
      calOptBusy = true;
      try {
        const db = readAgencyDB();
        let changedAny = false;
        for (const c of db.clients || []) {
          if (!c || c.archived || ['inactive', 'cancelled', 'paused', 'archived'].includes(String(c.status || '').toLowerCase())) continue;
          const audit = auditClientCalendar(c);
          if (!audit.needsOptimization) continue;
          const report = optimizeClientCalendar(c, { apply: true });
          if (report.totalMoved > 0) {
            changedAny = true;
            console.log(`📅 [CALENDARIO] ${c.businessName || c.igHandle}: ${report.summary}`);
          }
        }
        if (changedAny) saveAgencyDB(db);
      } catch (e) {
        console.warn('[CALENDARIO]', e.message);
      } finally {
        calOptBusy = false;
      }
    };
    setTimeout(() => runCalendarStrategistTick(), 2 * 60_000).unref();
    setInterval(() => runCalendarStrategistTick(), 2 * 60 * 60_000).unref();

    // Relleno de huecos de HOY: los descartes del control de calidad dejaban el día vacío (nada publicado).
    // Cada 30 min trae piezas listas del final del banco a los horarios libres de hoy.
    const runTodayGapFillTick = () => {
      if (!pcAllows('principal')) return;
      try {
        updateAgencyDB((db) => {
          for (const c of db.clients || []) {
            if (!c || c.archived || ['inactive', 'cancelled', 'paused', 'archived'].includes(String(c.status || '').toLowerCase())) continue;
            const r = fillTodayGaps(c);
            if (r.moved.length) {
              const by = r.moved.reduce((a, m) => ({ ...a, [m.kind]: (a[m.kind] || 0) + 1 }), {});
              console.log(`📅 [RELLENO HOY] ${c.businessName || c.igHandle}: ${Object.entries(by).map(([k, n]) => `${n} ${k}`).join(', ')}`);
            }
          }
        });
      } catch (e) {
        console.warn('[RELLENO HOY]', e.message);
      }
    };
    setTimeout(() => runTodayGapFillTick(), 4 * 60_000).unref();
    setInterval(() => runTodayGapFillTick(), 30 * 60_000).unref();
  }
}
