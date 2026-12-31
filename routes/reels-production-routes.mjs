// Meta AI por cliente, regímenes del día, reel automático desde video subido y guardado de producciones
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  readAgencyDB, getClientProfileMediaDirs, isPersonalAccount, generateCopyAndCtaWithAI, addAdminNotification,
  saveAgencyDB, sanitizeClientForPublic
} from '../agency-manager.mjs';
import { normalizeProductionMode } from '../content-production-modes.mjs';
import { parseAvatarPhrasesHeader } from '../karen-agency-vercel/api/_shared/content-performance.mjs';
import { fallbackReelScripts } from '../reel-scripts.mjs';
import { ensureInstagramMp4 } from '../video-compat.mjs';
import { isGooglePhotosUrl, isGooglePhotosVideoUrl } from '../karen-agency-vercel/api/_shared/google-photos-media.mjs';
import { templateFor as metaTemplateFor, buildMetaCampaigns } from '../meta-prompts.mjs';
import { regimeFor, dayStatus, dayKey as regimeDayKey, REGIME_IDS, REGIMES } from '../publishing-regimes.mjs';
import { pickReelStyles } from '../reel-style-presets.mjs';

export function mountReelsProductionRoutes(app, deps) {
  const {
    metaAccountFor, readMetaRound, saveMetaRound, activeBrowsers, startMetaJob, geminiKey, metaEligible,
    isSeparateWorkMaterial, resolveLocalMediaFile, probeDuration, generateReelIdeasForFactory,
    transcodeToPortraitMp4, lowerThirdStyle, nextReelPublishSlots, approvalStatus, execFileAsync,
    nextStoryPublishSlots, isAvatarMaterial, spawnPublisherBotForPost
  } = deps;

  app.get('/api/agency/admin/clients/:id/meta-ai', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const tpl = metaTemplateFor(client);
    res.json({ success: true, metaAi: client.metaAi || {}, template: tpl.id, regime: regimeFor(client).id, regimeSet: client.regime || '', today: dayStatus(client), tomorrow: dayStatus(client, regimeDayKey(Date.now() + 86_400_000)), account: metaAccountFor(db, client)?.label || '' });
  });

  /** "Generar videos ahora": lo pone primero en la ronda y arranca si la PC está libre. */
  app.post('/api/agency/admin/clients/:id/meta-ai/run', async (req, res) => {
    const st = readMetaRound();
    st.priority = [req.params.id, ...(st.priority || []).filter(id => id !== req.params.id)];
    saveMetaRound(st);
    const busy = Boolean(deps.metaJobRunning || deps.contentJobRunning || deps.metricsJobRunning || activeBrowsers.size > 0);
    if (!busy) {
      const r = await startMetaJob(req.params.id, { manual: true });
      if (!r.ok) return res.status(409).json({ success: false, error: r.error });
      return res.json({ success: true, message: `🎥 Generando ${r.want} video(s) con la cuenta ${r.account}.` });
    }
    res.json({ success: true, message: '⏳ La PC está ocupada: queda primero en la ronda y arranca apenas se libere.' });
  });

  /** Ver las campañas/prompts que se le pedirían a Meta AI (sin generar videos). */
  app.post('/api/agency/admin/clients/:id/meta-ai/preview', async (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const plan = await buildMetaCampaigns({ apiKey: geminiKey(), client, maxClips: Math.max(1, Math.min(10, Number(req.body?.count) || 5)), insights: client.growthInsights || null });
    res.json({ success: true, ...plan });
  });

  app.get('/api/agency/admin/regimes/today', (req, res) => {
    const db = readAgencyDB();
    const day = regimeDayKey();
    res.json({ success: true, day, regimes: REGIME_IDS.map(id => REGIMES[id]), clients: (db.clients || []).filter(metaEligible).map(c => ({ clientId: c.id, name: c.businessName, regime: regimeFor(c).id, status: dayStatus(c, day) })) });
  });

  async function triggerAutoReelFromUploadedVideo({ clientId, uploadId, postId, reviewFirst = false }) {
    try {
      const db0 = readAgencyDB();
      const c0 = db0.clients.find(c => c.id === clientId);
      if (!c0) return;
      const vid = (c0.uploads || []).find(u => u.id === uploadId);
      if (!vid) return;
      if (vid.status === 'trashed') {
        console.log(`[REELS-FACTORY] ${uploadId} está en la papelera: se omite auto-reel.`);
        return;
      }
      if (isSeparateWorkMaterial(vid)) {
        console.log(`[REELS-FACTORY] ${uploadId} es material de Avatar/MI clon: se trabaja aparte, sin reel automático ni programación.`);
        return;
      }
      if (vid.type !== 'video' || (isGooglePhotosUrl(vid.url) && !isGooglePhotosVideoUrl(vid.url))) {
        console.warn(`[REELS-FACTORY] Omitiendo auto-reel para ${uploadId}: no es un video real (${vid.type}, ${String(vid.url || '').slice(0, 60)}).`);
        return;
      }

      const dirs = getClientProfileMediaDirs(c0);
      let localInput = resolveLocalMediaFile(vid.url);
      let tempDownload = null;
      if (!localInput && /^https?:\/\//i.test(vid.url || '')) {
        try {
          const resp = await fetch(vid.url);
          if (resp.ok) {
            const ctype = String(resp.headers.get('content-type') || '').toLowerCase();
            if (ctype.startsWith('image/')) {
              console.warn(`[REELS-FACTORY] Omitiendo auto-reel para ${uploadId}: la URL devolvió una imagen (${ctype}), no un video.`);
              return;
            }
            const buf = Buffer.from(await resp.arrayBuffer());
            tempDownload = path.join(dirs.uploadsDir, `tmp_auto_${Date.now()}.mp4`);
            fs.writeFileSync(tempDownload, buf);
            localInput = tempDownload;
          }
        } catch {}
      }
      if (!localInput || !fs.existsSync(localInput)) return;
      const inputDuration = await probeDuration(localInput).catch(() => 0);
      if (!Number.isFinite(inputDuration) || inputDuration < 1) {
        if (tempDownload && fs.existsSync(tempDownload)) { try { fs.unlinkSync(tempDownload); } catch {} }
        console.warn(`[REELS-FACTORY] Omitiendo auto-reel para ${uploadId}: duración inválida (${inputDuration}s), parece una foto o archivo dañado.`);
        return;
      }

      const nicheBrief = `${c0.businessName} (${isPersonalAccount(c0) ? 'cuenta personal / no comercial' : (c0.niche || 'marca comercial')}${isPersonalAccount(c0) && c0.niche ? `, temas: ${c0.niche}` : ''}, tono ${c0.brandTone || 'natural y cercano'})${c0.aiContentBrief ? `. Instrucciones: ${c0.aiContentBrief}` : ''}. ${vid.notes || ''}`.trim();
      const aiIdeas = await generateReelIdeasForFactory({ count: 1, brief: nicheBrief, client: c0 }).catch(() => ({ ok: false }));
      const script = (aiIdeas?.ok && aiIdeas.ideas?.[0]) ? aiIdeas.ideas[0] : fallbackReelScripts(c0, 1)[0];

      const aiCopy = await generateCopyAndCtaWithAI({
        client: c0,
        topic: vid.notes || script.hook,
        format: 'reel',
        brief: `${script.hook}. ${script.reveal}. ${vid.notes || ''}`.trim()
      }).catch(() => null);

      const handleTag = c0.igHandle ? `@${c0.igHandle}` : c0.businessName;
      // El gancho del guion manda (respeta la fórmula elegida); la IA de copy aporta el caption.
      const finalHook = (script.hook || aiCopy?.hook || '').slice(0, 120);
      const finalReveal = (script.reveal || vid.notes || 'Guardalo para tenerlo a mano.').slice(0, 230);
      const stamp = `${Date.now().toString(36)}_auto`;
      const outFilename = `reel_auto_${dirs.slug}_${stamp}.mp4`;
      const outAbs = path.join(dirs.reelsDir, outFilename);

      await transcodeToPortraitMp4(localInput, outAbs, {
        hook: finalHook,
        reveal: finalReveal,
        handle: handleTag,
        // Todo el video (hasta 20 s): cortarlo a 8 s dejaba frases a la mitad
        duration: Math.min(20, inputDuration),
        // Textos de la mitad para abajo: arriba suele estar la cara de quien habla
        style: lowerThirdStyle(pickReelStyles(1, Date.now())[0])
      });

      if (tempDownload && fs.existsSync(tempDownload)) {
        try { fs.unlinkSync(tempDownload); } catch {}
      }

      const outUrl = `${dirs.reelsPublicPrefix}/${encodeURIComponent(outFilename)}`;
      const fullCaption = [
        aiCopy?.caption || `${finalHook}\n\n${finalReveal}\n\n${script.description || ''}`,
        script.hashtags || ''
      ].filter(Boolean).join('\n\n').trim();

      const freshDb = readAgencyDB();
      const client = freshDb.clients.find(c => c.id === clientId);
      if (!client) return;
      const nowIso = new Date().toISOString();

      const prodItem = {
        id: `prod_${stamp}`,
        filename: outFilename,
        localPath: outAbs,
        profileFolder: dirs.reelsDir,
        url: outUrl,
        hook: finalHook,
        reveal: finalReveal,
        caption: fullCaption,
        sourceUploadId: uploadId,
        createdByBot: true,
        createdAt: nowIso
      };

      client.producedReels = Array.isArray(client.producedReels) ? client.producedReels : [];
      client.producedReels.unshift(prodItem);

      client.posts = Array.isArray(client.posts) ? client.posts : [];
      let post = postId ? client.posts.find(p => p.id === postId) : null;
      if (!post) {
        const nextReelSlot = nextReelPublishSlots(client, 1)[0] || null;
        post = {
          id: `post_${stamp}`,
          type: 'reel',
          scheduledAt: nextReelSlot,
          autoPublish: Boolean(nextReelSlot),
          status: nextReelSlot ? approvalStatus(client) : 'pending_approval',
          likes: 0,
          comments: 0
        };
        client.posts.unshift(post);
      }
      post.type = 'reel';
      post.title = (aiCopy?.title || finalHook || 'Reel Automático').slice(0, 80);
      post.caption = fullCaption;
      post.cta = aiCopy?.ctaDm || post.cta || '';
      post.mediaUrl = outUrl;
      post.mediaUrls = [outUrl];
      post.localFilePath = outAbs;
      post.producedReelId = prodItem.id;
      post.sourceUploadId = uploadId;
      post.status = post.scheduledAt ? approvalStatus(client) : 'pending_approval';
      // Reemplazo de la Fábrica que falló: no pasó la revisión de calidad, así que no se programa solo
      if (reviewFirst) { post.status = 'pending_approval'; post.autoPublish = false; }
      post.createdByAgent = 'Bot Fábrica de Reels + Aurora AI';
      prodItem.postId = post.id;

      const freshVid = (client.uploads || []).find(u => u.id === uploadId);
      if (freshVid) {
        freshVid.status = 'used';
        freshVid.usedAt = nowIso;
        freshVid.usageCount = (Number(freshVid.usageCount) || 0) + 1;
        freshVid.usedInPostIds = Array.isArray(freshVid.usedInPostIds) ? [...freshVid.usedInPostIds, post.id] : [post.id];
      }

      addAdminNotification(freshDb, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'reel_auto_produced',
        message: `🎬 Bot detectó un video nuevo de ${client.businessName}, creó el Reel "${post.title}" y lo dejó programado en Pendiente.`
      });

      saveAgencyDB(freshDb);
      console.log(`[REELS-FACTORY] Auto-reel creado para ${client.businessName}: ${outFilename}`);
    } catch (err) {
      console.error('[REELS-FACTORY] Error en triggerAutoReelFromUploadedVideo:', err.message);
    }
  }

  app.post('/api/agency/admin/clients/:id/reels-factory/save-production', express.raw({ type: () => true, limit: '500mb' }), async (req, res) => {
    try {
      let db = readAgencyDB();
      let client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));
      if (!buffer.length) return res.status(400).json({ success: false, error: 'Video vacío.' });

      const dirs = getClientProfileMediaDirs(client);
      const rawName = decodeURIComponent(String(req.headers['x-filename'] || `reel_${Date.now()}.webm`)).replace(/[^a-zA-Z0-9._-]/g, '_');
      const hook = decodeURIComponent(String(req.headers['x-hook'] || '')).trim().slice(0, 140);
      const reveal = decodeURIComponent(String(req.headers['x-reveal'] || '')).trim().slice(0, 260);
      const captionHeader = decodeURIComponent(String(req.headers['x-caption'] || '')).trim();
      const hashtags = decodeURIComponent(String(req.headers['x-hashtags'] || '')).trim();
      const sourceUploadId = req.headers['x-source-upload-id'] ? String(req.headers['x-source-upload-id']) : null;
      const sourceUpload = sourceUploadId ? (client.uploads || []).find(u => u.id === sourceUploadId) : null;
      const isSeparateSource = isSeparateWorkMaterial(sourceUpload);
      // Un reel publicitario nunca toma horario ni se publica solo, aunque el cliente esté en modo «fábrica completa»
      const isFactoryAvatarReel = sourceUpload?.purpose !== 'ads' && (req.headers['x-factory-avatar-reel'] === '1' || normalizeProductionMode(null, client.autoContentConfig) === 'factory_full');
      const autoPublish = (isSeparateSource && !isFactoryAvatarReel) ? false : (req.headers['x-auto-publish'] !== '0');
      const publishNow = (isSeparateSource && !isFactoryAvatarReel) ? false : (req.headers['x-publish-now'] === '1');
      const scheduleAt = req.headers['x-schedule-at'] ? decodeURIComponent(String(req.headers['x-schedule-at'])) : null;
      // La Fábrica puede producir reels o historias (misma medida 9:16, la historia dura máx. 15 s)
      const outFormat = req.headers['x-format'] === 'story' ? 'story' : 'reel';
      const templateId = decodeURIComponent(String(req.headers['x-template-id'] || '')).slice(0, 80);
      const pillar = decodeURIComponent(String(req.headers['x-pillar'] || '')).slice(0, 40);
      const ksContentType = decodeURIComponent(String(req.headers['x-content-type'] || '')).trim().slice(0, 40);
      const ksSeriesId = decodeURIComponent(String(req.headers['x-series-id'] || '')).trim().slice(0, 60);
      const ksEpisodeNumber = req.headers['x-episode-number'] ? Number(req.headers['x-episode-number']) || null : null;
      const avatarPhrases = parseAvatarPhrasesHeader(req.headers['x-avatar-phrases']);
      const durationSec = Math.min(600, Math.max(0, Number(req.headers['x-duration-sec']) || 0)) || null;

      const stamp = Date.now().toString(36);
      const baseStem = `${stamp}_${rawName.replace(/\.[^.]+$/, '')}`;
      const rawExt = path.extname(rawName) || '.webm';
      const rawAbs = path.join(dirs.reelsDir, `${baseStem}${rawExt}`);
      fs.writeFileSync(rawAbs, buffer);

      let finalFilename = `${baseStem}${rawExt}`;
      let finalAbs = rawAbs;
      // Se decide por el códec real: el navegador puede grabar VP9/Opus dentro de un «.mp4»
      // (antes, con extensión .mp4 no se convertía y llegaba a Instagram así).
      try {
        const out = await ensureInstagramMp4(rawAbs, { outPath: path.join(dirs.reelsDir, `${baseStem}.mp4`), normalize: true });
        if (out.converted) {
          finalAbs = out.path;
          finalFilename = path.basename(out.path);
          if (finalAbs !== rawAbs) { try { fs.unlinkSync(rawAbs); } catch {} }
        }
      } catch (err) {
        console.warn('[REELS-FACTORY] No se pudo pasar a H.264, se intenta el método anterior:', err.message);
        if (rawExt.toLowerCase() !== '.mp4') {
          try {
            const mp4Abs = path.join(dirs.reelsDir, `${baseStem}.mp4`);
            await transcodeToPortraitMp4(rawAbs, mp4Abs, null);
            finalFilename = path.basename(mp4Abs);
            finalAbs = mp4Abs;
          } catch (err2) {
            console.warn('[REELS-FACTORY] ffmpeg transcode fallback to raw webm:', err2.message);
          }
        }
      }

      const finalUrl = `${dirs.reelsPublicPrefix}/${encodeURIComponent(finalFilename)}`;
      let thumbnailUrl = '';
      try {
        const thumbName = `${baseStem}_thumb.jpg`;
        const thumbAbs = path.join(dirs.reelsDir, thumbName);
        await execFileAsync('ffmpeg', ['-y', '-ss', '0.5', '-i', finalAbs, '-vframes', '1', '-vf', 'scale=360:-1', thumbAbs], { timeout: 15_000 });
        if (fs.existsSync(thumbAbs)) {
          thumbnailUrl = `${dirs.reelsPublicPrefix}/${encodeURIComponent(thumbName)}`;
        }
      } catch (thumbErr) {
        console.warn('[REELS-FACTORY] No se pudo extraer miniatura con ffmpeg:', thumbErr.message);
      }

      // La conversión puede tardar minutos: se relee la base antes de modificarla. Antes se guardaba la copia leída al
      // empezar y una publicación que salió mientras tanto volvía a "programada" (y se publicaba otra vez).
      db = readAgencyDB();
      client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const fullCaption = [captionHeader || (hook && reveal ? `${hook}\n\n${reveal}` : hook || `Nuevo Reel de ${client.businessName}`), hashtags]
        .filter(Boolean)
        .join('\n\n')
        .trim();

      const nowIso = new Date().toISOString();
      const prodItem = {
        id: `prod_${stamp}`,
        filename: finalFilename,
        localPath: finalAbs,
        profileFolder: dirs.reelsDir,
        url: finalUrl,
        thumbnailUrl,
        hook,
        reveal,
        caption: fullCaption,
        sourceUploadId,
        ...(avatarPhrases.length ? { avatarPhrases } : {}),
        createdAt: nowIso
      };

      client.producedReels = Array.isArray(client.producedReels) ? client.producedReels : [];
      client.producedReels.unshift(prodItem);
      client.producedReels = client.producedReels.slice(0, 120);

      const archetype = req.headers['x-archetype'] ? decodeURIComponent(String(req.headers['x-archetype'])).trim().slice(0, 30) : '';
      let premiumEvaluation = null;
      if (req.headers['x-premium-evaluation']) {
        try { premiumEvaluation = JSON.parse(decodeURIComponent(String(req.headers['x-premium-evaluation']))); } catch {}
      }
      const post = {
        id: `post_${stamp}`,
        type: outFormat,
        title: (hook || `${outFormat === 'story' ? 'Historia' : 'Reel'} Automático ${client.businessName}`).slice(0, 80),
        caption: fullCaption,
        mediaUrl: finalUrl,
        mediaUrls: [finalUrl],
        thumbnailUrl,
        sourceUploadId,
        producedReelId: prodItem.id,
        localFilePath: finalAbs,
        // Material de Avatar/MI clon suelto: se trabaja aparte, nunca se programa solo ni se auto-publica.
        // Excepción: el reel que arma la Fábrica orgánica con ese material sí toma horario (antes quedaba
        // "programado" sin fecha y nunca salía).
        scheduledAt: (isSeparateSource && !isFactoryAvatarReel)
          ? null
          : (scheduleAt
            || (publishNow
              ? new Date().toISOString()
              : ((outFormat === 'story' ? nextStoryPublishSlots(client, 1)[0] : nextReelPublishSlots(client, 1)[0])
                || new Date(`${new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })}T12:30:00-03:00`).toISOString()))),
        autoPublish,
        publishedAt: null,
        status: (isSeparateSource && !isFactoryAvatarReel) ? 'pending_approval' : (autoPublish ? 'scheduled' : 'pending_publish'),
        createdByAgent: 'Fábrica de Reels Studio',
        ...(templateId ? { templateId } : {}),
        ...(pillar ? { pillar } : {}),
        ...(ksContentType ? { contentType: ksContentType } : {}),
        ...(ksSeriesId ? { seriesId: ksSeriesId } : {}),
        ...(ksEpisodeNumber ? { episodeNumber: ksEpisodeNumber } : {}),
        ...(archetype ? { archetype } : {}),
        ...(premiumEvaluation ? { premiumEvaluation } : {}),
        // Gancho y frases del avatar en la publicación misma (producedReels se recorta a 120): así el ranking de
        // retención por gancho sigue sabiendo qué dijo cada reel aunque sea viejo
        ...(hook ? { hook } : {}),
        ...(avatarPhrases.length ? { avatarPhrases } : {}),
        ...(durationSec ? { durationSec } : {}),
        likes: 0,
        comments: 0
      };
      client.posts = Array.isArray(client.posts) ? client.posts : [];
      client.posts.unshift(post);
      prodItem.postId = post.id;

      if (sourceUploadId) {
        const up = (client.uploads || []).find(u => u.id === sourceUploadId);
        if (up) {
          if (isAvatarMaterial(up)) {
            up.factoryReelUseCount = (Number(up.factoryReelUseCount) || 0) + 1;
            up.lastFactoryReelAt = nowIso;
          } else {
            up.status = 'used';
            up.usedAt = nowIso;
          }
          up.usageCount = (Number(up.usageCount) || 0) + 1;
          up.usedInPostIds = Array.isArray(up.usedInPostIds) ? [...up.usedInPostIds, post.id] : [post.id];
        }
      }

      saveAgencyDB(db);
      let botTriggered = false;
      if (publishNow) {
        botTriggered = Boolean(spawnPublisherBotForPost(client, post));
      }

      res.json({
        success: true,
        production: prodItem,
        post,
        botTriggered,
        profileFolder: dirs.reelsDir,
        client: sanitizeClientForPublic(client)
      });
    } catch (err) {
      console.error('[REELS-FACTORY] Error en save-production:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });
  return { triggerAutoReelFromUploadedVideo };
}
