// Publicación: por API de Meta, bot publicador por navegador y monitor de DMs
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { readAgencyDB, DATA_DIR, saveAgencyDB, addAdminNotification } from '../agency-manager.mjs';
import { watchChild } from '../child-watchdog.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';
import { resolveComposioApiKey, publishInstagramViaApi } from '../composio-instagram.mjs';
import { resolveMetaConfig, isVideoMediaUrl, ensureMetaCompatibleVideoUrl, publishToInstagram } from '../meta-instagram-api.mjs';
import { fillerReason } from '../content-filler-guard.mjs';

export function mountPublisherBots(app, deps) {
  const {
    activeProcesses, appendLog, ensurePublicMediaUrl, callCloudMetaPublish, publishMetaWithCloudFallback,
    recomputePublishedCount, isMetaTokenInvalidError, revertPostToQueueOnError, isRescheduledForLater,
    __dirname, canClientPublishOrAutomate, shouldPublishViaApi, isIgBrowserBotsSuspended, activeBrowsers,
    pickStoryMusicByNiche, isApiOnlyClient, DM_ROUND_TIMEOUT_MS
  } = deps;

  function publishPostViaApi(client, post, postType) {
    const key = `${client.id}:ig_publish_${postType}`;
    const useMetaDirect = (Boolean(client.metaInstagram?.accessToken || client.metaInstagramConnected) || (client.igPublishMode || 'auto') === 'api' || (client.igApiProvider || 'auto') === 'meta') && (client.igApiProvider || 'auto') !== 'composio';
    const viaLabel = useMetaDirect ? 'meta_api' : 'api';
    const viaDesc = useMetaDirect ? 'Meta API Propia (sin navegador)' : 'la API oficial / Composio (sin navegador)';
    post.publishState = 'running';
    post.publishVia = viaLabel;
    post.publishAttemptCount = (Number(post.publishAttemptCount) || 0) + 1;
    post.lastPublishAttemptAt = new Date().toISOString();
    const procInfo = { pid: null, status: 'running', startedAt: post.lastPublishAttemptAt, logs: [`🔗 Publicando ${postType.toUpperCase()} "${post.title || ''}" para @${client.igHandle} por ${viaDesc}...`] };
    activeProcesses.set(key, procInfo);
    const log = txt => appendLog(key, txt);
    (async () => {
      const dbSnap = readAgencyDB();
      const sources = Array.isArray(post.mediaUrls) && post.mediaUrls.length > 1 ? post.mediaUrls : [post.mediaUrl];
      // La nube corta a los 60 s: solo si publica esta PC (que espera hasta 6 min) van videos más pesados
      const viaCloud = useMetaDirect && !client.metaInstagram?.accessToken;
      const mediaUrls = [];
      for (const u of sources) mediaUrls.push(await ensurePublicMediaUrl(u, { postType, viaCloud }));
      const caption = [post.caption, post.cta].filter(Boolean).join('\n\n');

      if (useMetaDirect) {
        const meta = resolveMetaConfig(dbSnap.settings);
        let kind = 'feed', imageUrl = '', videoUrl = '', items = [];
        if (mediaUrls.length > 1) {
          kind = 'carousel';
          items = mediaUrls.map((u) => (isVideoMediaUrl(u) ? { videoUrl: ensureMetaCompatibleVideoUrl(u) } : { imageUrl: u }));
        } else if (postType === 'story') {
          kind = 'story';
          if (isVideoMediaUrl(mediaUrls[0])) videoUrl = ensureMetaCompatibleVideoUrl(mediaUrls[0]);
          else imageUrl = mediaUrls[0];
        } else if (postType === 'reel' || postType === 'video' || isVideoMediaUrl(mediaUrls[0])) {
          kind = 'reel';
          videoUrl = ensureMetaCompatibleVideoUrl(mediaUrls[0]);
        } else {
          kind = 'feed';
          imageUrl = mediaUrls[0];
        }
        const cloudUrl = String(process.env.AGENCY_CLOUD_URL || 'https://autredes.vercel.app').replace(/\/+$/, '');
        const remoteSecrets = [...new Set([
          process.env.AGENCY_REMOTE_QUEUE_SECRET,
          process.env.ADMIN_SESSION_SECRET,
          process.env.ADMIN_PASSWORD
        ].map(v => String(v || '').trim()).filter(Boolean))];
        let cloudToken = '';
        try {
          cloudToken = String(JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'remote-queue-auth.json'), 'utf8')).cloudToken || '').trim();
        } catch {}
        const publishViaCloud = async () => {
          log(`☁️ Enviando ${kind.toUpperCase()} vía Meta API Propia en la nube...`);
          return callCloudMetaPublish({
            cloudUrl,
            secrets: remoteSecrets,
            cloudToken,
            clientId: client.id,
            payload: { kind, caption, imageUrl, videoUrl, items, shareToFeed: true }
          });
        };
        return publishMetaWithCloudFallback({
          localAccessToken: client.metaInstagram?.accessToken,
          hasCloudSecret: remoteSecrets.length > 0 || Boolean(cloudToken),
          publishLocal: () => {
            log(`📡 Enviando ${kind.toUpperCase()} a graph.instagram.com...`);
            return publishToInstagram({
              accessToken: client.metaInstagram.accessToken,
              igUserId: client.metaInstagram.igUserId || 'me',
              kind,
              caption,
              imageUrl,
              videoUrl,
              items,
              shareToFeed: true,
              apiVersion: meta.apiVersion,
              containerAttempts: 120
            });
          },
          publishCloud: publishViaCloud,
          onFallback: () => log(`⚠️ El token guardado en esta PC fue anulado por Meta; pruebo con el token de la nube.`),
          onClearLocalToken: (staleToken) => {
            const fixDb = readAgencyDB();
            const fixClient = fixDb.clients.find(c => c.id === client.id);
            if (fixClient?.metaInstagram?.accessToken === staleToken) {
              delete fixClient.metaInstagram.accessToken;
              saveAgencyDB(fixDb);
              log('🧹 Borré el token local vencido: desde ahora se publica con el de la nube.');
            }
          }
        });
      }

      const apiKey = resolveComposioApiKey(dbSnap.settings);
      return publishInstagramViaApi({ apiKey, userId: client.composioUserId || client.id, type: postType, mediaUrls, caption, onLog: log });
    })().then(({ permalink, mediaId }) => {
      procInfo.status = 'completed';
      const freshDb = readAgencyDB();
      const freshClient = freshDb.clients.find(c => c.id === client.id);
      const p = freshClient?.posts?.find(x => x.id === post.id);
      if (freshClient && useMetaDirect) {
        freshClient.metaInstagramConnected = true;
        delete freshClient.metaInstagramTokenError;
      }
      if (p) {
        const wasPublished = p.status === 'published';
        Object.assign(p, { status: 'published', publishState: 'published', publishVia: viaLabel, lastPublishError: '', nextPublishRetryAt: null, publishedAt: new Date().toISOString() });
        if (permalink) p.igPostUrl = permalink;
        if (mediaId) p.igMediaId = String(mediaId);
        if (!wasPublished && freshClient) {
          recomputePublishedCount(freshClient);
          const postObj = (freshClient.objectives || []).find(o => o.unit === 'posts');
          if (postObj) postObj.current = (postObj.current || 0) + 1;
        }
        saveAgencyDB(freshDb);
      } else if (freshClient && useMetaDirect) {
        saveAgencyDB(freshDb);
      }
      log(`✅ Proceso terminado: publicado por ${viaDesc}`);
    }).catch(err => {
      procInfo.status = 'error';
      log(`❌ ${err.message}`);
      const freshDb = readAgencyDB();
      const freshClient = freshDb.clients.find(c => c.id === client.id);
      const p = freshClient?.posts?.find(x => x.id === post.id);
      if (!p) return;
      const attempts = Number(p.publishAttemptCount) || 1;
      // Token de Meta vencido/invalidado (cambio de clave, seguridad, OAuthException 190): hay que reconectar la cuenta.
      const tokenInvalid = useMetaDirect && isMetaTokenInvalidError(err.message);
      if (tokenInvalid && freshClient) {
        if (freshClient.metaInstagramConnected !== false) {
          addAdminNotification(freshDb, {
            clientId: freshClient.id,
            clientName: freshClient.businessName || freshClient.igHandle,
            type: 'meta_token_invalid',
            message: `Meta cortó la conexión de @${String(freshClient.igHandle || '').replace(/^@/, '')} (cambio de clave o revisión de seguridad). No se puede publicar hasta reconectar: ⚡ API propia de Meta → Conectar.`
          });
        }
        freshClient.metaInstagramConnected = false;
        freshClient.metaInstagramTokenError = { at: new Date().toISOString(), message: String(err.message).slice(0, 300) };
      }
      // Errores de permiso/cuenta no se arreglan reintentando
      const permanent = tokenInvalid || /no está conectada|profesional|permission|permiso|not supported|link público|pesa|no encuentro/i.test(err.message);
      revertPostToQueueOnError(freshClient, p);
      Object.assign(p, {
        publishState: 'error', publishVia: 'api',
        lastPublishError: tokenInvalid
          ? `Meta cortó la conexión de la cuenta (cambio de clave o seguridad). Reconectá en ⚡ API propia de Meta → Conectar y volvé a publicar. Detalle: ${err.message}`
          : `API oficial: ${err.message}`,
        nextPublishRetryAt: permanent || attempts >= 3 ? null : new Date(Date.now() + 10 * 60_000).toISOString()
      });
      saveAgencyDB(freshDb);
      if (!permanent && attempts < 3 && !isRescheduledForLater(p)) {
        deps.publisherQueue?.enqueue('publish_post', { clientId: client.id, postId: post.id, launchedAt: p.autoLaunchedAt || null }, {
          idempotencyKey: `publish:${client.id}:${post.id}:${p.autoLaunchedAt || ''}:${attempts}`, maxAttempts: 1, runAfter: p.nextPublishRetryAt
        });
      }
    });
    return { pid: null, botType: `ig_publish_${postType}`, via: viaLabel };
  }

  function spawnPublisherBotForPost(client, post) {
    // Barrera final: nada con texto de relleno sale a Instagram (30-dic salió un «Carrusel local / Punto 1»)
    const filler = fillerReason(post);
    if (filler) {
      try {
        const freshDb = readAgencyDB();
        const fc = freshDb.clients.find(c => c.id === client.id);
        const fp = fc?.posts?.find(x => x.id === post.id);
        if (fp) {
          Object.assign(fp, { status: 'discarded', publishState: 'blocked', discardReason: `Frenado antes de publicar: ${filler}`, updatedAt: new Date().toISOString() });
          addAdminNotification(freshDb, {
            clientId: client.id, clientName: client.businessName || client.igHandle, type: 'post_blocked_filler',
            message: `No se publicó "${String(post.title || post.id).slice(0, 50)}": ${filler}. Quedó descartado; la Fábrica hace otro.`
          });
          saveAgencyDB(freshDb);
        }
      } catch {}
      post.status = 'discarded';
      console.warn(`[PUBLICADOR] ${client.businessName}: frenado "${String(post.title || post.id).slice(0, 40)}" — ${filler}`);
      return null;
    }
    const absScript = path.join(__dirname, 'ig-publisher.mjs');
    if (!fs.existsSync(absScript)) return null;
    const postType = ['feed', 'story', 'reel'].includes(post.type) ? post.type : 'feed';
    const readyCheck = canClientPublishOrAutomate(client, { forPublishing: true });
    if (!readyCheck.ready) {
      revertPostToQueueOnError(client, post);
      post.publishState = 'error';
      post.publishVia = 'meta_api';
      post.nextPublishRetryAt = null;
      post.lastPublishError = `Primero conectá la API oficial de Instagram o cargá la clave del cliente (${readyCheck.reason}).`;
      try {
        const freshDb = readAgencyDB();
        const fc = freshDb.clients.find(c => c.id === client.id);
        const fp = fc?.posts?.find(x => x.id === post.id);
        if (fp) {
          revertPostToQueueOnError(fc, fp);
          Object.assign(fp, { publishState: 'error', publishVia: 'meta_api', nextPublishRetryAt: null, lastPublishError: post.lastPublishError });
          saveAgencyDB(freshDb);
        }
      } catch {}
      return null;
    }
    const key = `${client.id}:ig_publish_${postType}`;
    const existing = activeProcesses.get(key);
    if (existing?.status === 'running') return null;
    // Cuenta conectada por la API oficial: se publica por ahí (sin navegador robot, sin riesgo de bloqueo)
    if (shouldPublishViaApi(client, postType)) return publishPostViaApi(client, post, postType);
    // Modo Solo API activo o bots de IG en navegador suspendidos: nunca caer al navegador robot
    if ((client.igPublishMode || 'auto') === 'api' || isIgBrowserBotsSuspended()) {
      revertPostToQueueOnError(client, post);
      post.publishState = 'error';
      post.publishVia = 'meta_api';
      post.nextPublishRetryAt = null;
      post.lastPublishError = isIgBrowserBotsSuspended()
        ? 'Bots de Instagram en el navegador suspendidos: solo se publica por la API oficial de Meta.'
        : 'Modo Solo API (Meta) activo: conectá Instagram por API primero (navegador desactivado).';
      try {
        const freshDb = readAgencyDB();
        const fc = freshDb.clients.find(c => c.id === client.id);
        const fp = fc?.posts?.find(x => x.id === post.id);
        if (fp) {
          revertPostToQueueOnError(fc, fp);
          Object.assign(fp, { publishState: 'error', publishVia: 'meta_api', nextPublishRetryAt: null, lastPublishError: post.lastPublishError });
          saveAgencyDB(freshDb);
        }
      } catch {}
      return null;
    }
    // Si el bot de TikTok está usando el perfil, la cola reintenta más tarde
    if (String(activeBrowsers.get(client.id)?.status || '').startsWith('tiktok_')) return null;
    post.publishState = 'running';
    post.publishAttemptCount = (Number(post.publishAttemptCount) || 0) + 1;
    post.lastPublishAttemptAt = new Date().toISOString();
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    const now = new Date().toISOString();
    const allowAutoStoryExtras = client.storyAutoOverlays === true;
    const storyMusic = post.storyMusic || (allowAutoStoryExtras ? pickStoryMusicByNiche(client) : '');

    const args = [
      absScript,
      `--type=${postType}`,
      `--account=${client.igHandle}`,
      `--client-id=${client.id}`,
      `--profile-dir=${cfg.profileDir}`,
      `--session-file=${cfg.sessionFile}`,
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
      // "Mi Chrome": publica en tu Chrome real (extensión Playwriter) en vez del navegador robot
      ...(process.env.KS_USE_PLAYWRITER_PUBLISH === '1' && client.igPublishMode === 'chrome' ? ['--use-chrome=1'] : []),
      // Lo que eligió el cliente: compartir también en Facebook / Threads
      ...(client.crossPost ? [`--share-facebook=${client.crossPost.facebook ? 1 : 0}`, `--share-threads=${client.crossPost.threads ? 1 : 0}`] : []),
      `--caption=${post.caption || ''}`,
      `--media=${post.mediaUrl || ''}`,
      ...(post.aiGenerated ? ['--ai-label=1'] : []),
      ...(Array.isArray(post.mediaUrls) && post.mediaUrls.length > 1 ? [`--media-urls=${post.mediaUrls.join('|')}`] : []),
      ...(postType === 'story' ? [`--story-auto-extras=${allowAutoStoryExtras ? '1' : '0'}`] : []),
      ...(postType === 'story' && post.storyText ? [`--story-text=${post.storyText}`] : []),
      ...(postType === 'story' && post.storyQuestion ? [`--story-question=${post.storyQuestion}`] : []),
      ...(postType === 'story' && storyMusic ? [`--story-music=${storyMusic}`] : [])
    ];

    const child = spawn(process.execPath, args, { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: client.igHandle } });
    const procInfo = { pid: child.pid, status: 'running', startedAt: now, logs: [`🚀 Publicando ${postType.toUpperCase()} "${post.title}" para @${client.igHandle}...`] };
    activeProcesses.set(key, procInfo);
    // Sin tiempo máximo a propósito: cortar una publicación a medias y reintentarla puede dejarla duplicada.
    // Solo se atrapa el error al lanzar, que antes tiraba el puente entero.
    watchChild(child, { onError: error => { procInfo.status = 'error'; appendLog(key, `No se pudo lanzar el publicador: ${error.message}`); } });

    let capturedUrl = '';
    child.stdout.on('data', d => {
      const txt = d.toString().trim();
      appendLog(key, txt);
      const urlMatch = txt.match(/Enlace del post:\s*(https:\/\/[^\s]+)/i);
      if (urlMatch) capturedUrl = urlMatch[1];
    });
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', code => {
      procInfo.status = code === 0 ? 'completed' : 'error';
      appendLog(key, `Proceso finalizado con código ${code}`);
      if (code === 0) {
        try {
          const freshDb = readAgencyDB();
          const targetClient = freshDb.clients.find(c => c.id === client.id);
          const targetPost = targetClient?.posts?.find(p => p.id === post.id);
          if (targetPost) {
            const wasPublished = targetPost.status === 'published';
            targetPost.status = 'published';
            targetPost.publishState = 'published';
            targetPost.lastPublishError = '';
            targetPost.nextPublishRetryAt = null;
            targetPost.publishedAt = new Date().toISOString();
            if (capturedUrl) targetPost.igPostUrl = capturedUrl;
            if (!wasPublished && targetClient) {
              recomputePublishedCount(targetClient);
              const postObj = (targetClient.objectives || []).find(o => o.unit === 'posts');
              if (postObj) postObj.current = (postObj.current || 0) + 1;
            }
            saveAgencyDB(freshDb);
          }
        } catch (error) {
          // Antes se tragaba en silencio: el post ya salió pero quedaba "programado" y se volvía a publicar.
          // Se avisa y se reintenta guardar una vez.
          console.error(`[AGENCY-PUBLISHER] Se publicó ${post.id} pero no se pudo guardar como publicado:`, error?.message || error);
          appendLog(key, `⚠️ Publicado, pero no se pudo guardar el estado: ${error?.message || error}. Se reintenta.`);
          const retry = setTimeout(() => {
            try {
              const db2 = readAgencyDB();
              const post2 = db2.clients.find(c => c.id === client.id)?.posts?.find(p => p.id === post.id);
              if (post2 && post2.status !== 'published') {
                Object.assign(post2, { status: 'published', publishState: 'published', lastPublishError: '', nextPublishRetryAt: null, publishedAt: new Date().toISOString() });
                if (capturedUrl) post2.igPostUrl = capturedUrl;
                saveAgencyDB(db2);
              }
            } catch (error2) {
              console.error(`[AGENCY-PUBLISHER] Tampoco se pudo guardar ${post.id} en el reintento:`, error2?.message || error2);
            }
          }, 3000);
          retry.unref?.();
        }
      } else {
        try {
          const freshDb = readAgencyDB();
          const targetClient = freshDb.clients.find(c => c.id === client.id);
          const targetPost = targetClient?.posts?.find(p => p.id === post.id);
          if (targetPost) {
            revertPostToQueueOnError(targetClient, targetPost);
            targetPost.publishState = 'error';
            targetPost.lastPublishError = `El bot terminó con código ${code}`;
            targetPost.nextPublishRetryAt = new Date(Date.now() + 5 * 60_000).toISOString();
            saveAgencyDB(freshDb);
            if ((Number(targetPost.publishAttemptCount) || 0) < 3 && !isRescheduledForLater(targetPost)) {
              deps.publisherQueue?.enqueue('publish_post', {
                clientId: client.id,
                postId: post.id,
                launchedAt: targetPost.autoLaunchedAt || null
              }, {
                idempotencyKey: `publish:${client.id}:${post.id}:${targetPost.autoLaunchedAt || ''}:${targetPost.publishAttemptCount}`,
                maxAttempts: 1,
                runAfter: targetPost.nextPublishRetryAt
              });
            }
          }
        } catch (error) {
          console.warn('[AGENCY-PUBLISHER] No se pudo guardar el error:', error.message);
        }
      }
    });
    return { pid: child.pid, botType: `ig_publish_${postType}` };
  }

  function launchDmMonitorForClient(client, message = '') {
    if (isIgBrowserBotsSuspended('ig_browser_dms') || isApiOnlyClient(client)) return null;
    const dmScript = path.join(__dirname, 'dm-monitor.mjs');
    if (!fs.existsSync(dmScript)) return null;
    const key = `${client.id}:dm_monitor`;
    if (activeProcesses.get(key)?.status === 'running') return null;
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    const roundId = `auto_${Date.now().toString(36)}`;
    const child = spawn(process.execPath, [
      dmScript,
      `--account=${client.igHandle}`,
      `--client-id=${client.id}`,
      `--profile-dir=${cfg.profileDir}`,
      `--session-file=${cfg.sessionFile}`,
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
      `--round=${roundId}`,
      '--once'
    ], { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: client.igHandle } });
    const procInfo = {
      pid: child.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🔄 Ronda DM ${roundId} para @${client.igHandle}${message ? ` · ${message}` : ''}`]
    };
    activeProcesses.set(key, procInfo);
    child.stdout.on('data', d => appendLog(key, d.toString().trim()));
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    watchChild(child, {
      timeoutMs: DM_ROUND_TIMEOUT_MS,
      onTimeout: () => appendLog(key, `⏱️ La ronda DM superó ${Math.round(DM_ROUND_TIMEOUT_MS / 60_000)} min y se cortó.`),
      onError: error => { procInfo.status = 'error'; appendLog(key, `No se pudo lanzar la ronda DM: ${error.message}`); }
    });
    child.on('close', code => {
      procInfo.status = code === 0 ? 'completed' : 'error';
      appendLog(key, `Ronda DM finalizada con código ${code}`);
    });
    return { pid: child.pid, roundId };
  }
  return { spawnPublisherBotForPost, launchDmMonitorForClient };
}
