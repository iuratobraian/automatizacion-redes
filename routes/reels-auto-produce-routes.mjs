// Fábrica de Reels: producción automática de reels
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import {
  readAgencyDB, getClientProfileMediaDirs, isPersonalAccount, generateCopyAndCtaWithAI, addAdminNotification,
  saveAgencyDB, sanitizeClientForPublic
} from '../agency-manager.mjs';
import { fallbackReelScripts } from '../reel-scripts.mjs';
import { pickReelStyles } from '../reel-style-presets.mjs';

export function mountReelsAutoProduceRoutes(app, deps) {
  const {
    isSeparateWorkMaterial, generateReelIdeasForFactory, nextReelPublishSlots, resolveLocalMediaFile,
    transcodeToPortraitMp4, spawnPublisherBotForPost
  } = deps;

  app.post('/api/agency/admin/clients/:id/reels-factory/auto-produce', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const { uploadIds = [], brief = '', duration = 8, autoPublish = true, publishNow = false, maxCount = 5 } = req.body || {};
      const dirs = getClientProfileMediaDirs(client);
      const allVideos = (client.uploads || []).filter(u =>
        (u.type === 'video' || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(u.filename || u.url || ''))
        && u.status !== 'trashed'
        && !isSeparateWorkMaterial(u)
      );
      let selected = Array.isArray(uploadIds) && uploadIds.length
        ? allVideos.filter(v => uploadIds.includes(v.id))
        : allVideos.filter(v => v.status !== 'used');
      if (!selected.length) selected = allVideos;
      selected = selected.slice(0, Math.max(1, Math.min(10, Number(maxCount) || 5)));

      if (!selected.length) {
        return res.status(400).json({ success: false, error: 'Este cliente aún no subió videos para producir Reels.' });
      }

      // Generate niche-tailored Reel scripts via Gemini (with clean local fallback)
      const nicheBrief = `${client.businessName} (${isPersonalAccount(client) ? 'cuenta personal / no comercial' : (client.niche || 'marca comercial')}${isPersonalAccount(client) && client.niche ? `, temas: ${client.niche}` : ''}, tono ${client.brandTone || 'natural y cercano'})${client.aiContentBrief ? `. Instrucciones: ${client.aiContentBrief}` : ''}. ${brief}`.trim();
      const aiIdeas = await generateReelIdeasForFactory({
        count: selected.length,
        brief: nicheBrief,
        client
      });
      const fallbackIdeas = fallbackReelScripts(client, selected.length);
      const batchStyles = pickReelStyles(selected.length, Date.now());
      const batchSlots = nextReelPublishSlots(client, selected.length);
      const scripts = aiIdeas.ok && aiIdeas.ideas?.length ? aiIdeas.ideas : fallbackIdeas;

      const produced = [];
      const createdPosts = [];
      const handleTag = client.igHandle ? `@${client.igHandle}` : client.businessName;

      for (let i = 0; i < selected.length; i++) {
        const vid = selected[i];
        const script = scripts[i % scripts.length];
        let localInput = resolveLocalMediaFile(vid.url);
        let tempDownload = null;

        if (!localInput && /^https?:\/\//i.test(vid.url || '')) {
          try {
            const resp = await fetch(vid.url);
            if (resp.ok) {
              const buf = Buffer.from(await resp.arrayBuffer());
              tempDownload = path.join(dirs.uploadsDir, `tmp_${Date.now()}_${i}.mp4`);
              fs.writeFileSync(tempDownload, buf);
              localInput = tempDownload;
            }
          } catch {}
        }
        if (!localInput || !fs.existsSync(localInput)) continue;

        const stamp = `${Date.now().toString(36)}_${i}`;
        const outFilename = `reel_auto_${dirs.slug}_${stamp}.mp4`;
        const outAbs = path.join(dirs.reelsDir, outFilename);

        const aiCopy = await generateCopyAndCtaWithAI({
          client,
          topic: vid.notes || script.hook,
          format: 'reel',
          brief: `${script.hook}. ${script.reveal}. ${brief}`.trim()
        }).catch(() => null);

        const finalHook = (script.hook || aiCopy?.hook || '').slice(0, 120);
        const finalReveal = (script.reveal || vid.notes || 'Guardalo para tenerlo a mano.').slice(0, 230);

        await transcodeToPortraitMp4(localInput, outAbs, {
          hook: finalHook,
          reveal: finalReveal,
          handle: handleTag,
          duration: Number(duration) || 8,
          style: batchStyles[i]
        });

        if (tempDownload && fs.existsSync(tempDownload)) {
          try { fs.unlinkSync(tempDownload); } catch {}
        }

        const outUrl = `${dirs.reelsPublicPrefix}/${encodeURIComponent(outFilename)}`;
        const fullCaption = [
          aiCopy?.caption || `${finalHook}\n\n${finalReveal}\n\n${script.description || ''}`,
          script.hashtags || ''
        ].filter(Boolean).join('\n\n').trim();

        const nowIso = new Date().toISOString();
        // "Publicar ahora" se encola de verdad (antes se marcaba publicado sin publicar);
        // el resto se reparte en días distintos y horarios de buena actividad.
        const schedIso = (publishNow && i === 0) ? new Date().toISOString() : (batchSlots[i] || new Date(Date.now() + (i + 1) * 86_400_000).toISOString());

        const prodItem = {
          id: `prod_${stamp}`,
          filename: outFilename,
          localPath: outAbs,
          profileFolder: dirs.reelsDir,
          url: outUrl,
          hook: finalHook,
          reveal: finalReveal,
          caption: fullCaption,
          sourceUploadId: vid.id,
          createdByBot: true,
          createdAt: nowIso
        };

        const post = {
          id: `post_${stamp}`,
          type: 'reel',
          title: (aiCopy?.title || finalHook || `Reel ${i + 1}`).slice(0, 80),
          caption: fullCaption,
          cta: aiCopy?.ctaDm || '',
          mediaUrl: outUrl,
          mediaUrls: [outUrl],
          sourceUploadId: vid.id,
          producedReelId: prodItem.id,
          localFilePath: outAbs,
          scheduledAt: schedIso,
          autoPublish: Boolean(autoPublish) || (publishNow && i === 0),
          publishedAt: null,
          scriptFormat: script.format || '',
          scriptInteraction: script.interaction || '',
          reelStyle: batchStyles[i]?.id || '',
          status: (autoPublish || (publishNow && i === 0)) ? 'scheduled' : 'pending_publish',
          createdByAgent: 'Bot Fábrica de Reels + Aurora AI',
          likes: 0,
          comments: 0
        };
        prodItem.postId = post.id;

        client.producedReels = Array.isArray(client.producedReels) ? client.producedReels : [];
        client.producedReels.unshift(prodItem);
        client.posts = Array.isArray(client.posts) ? client.posts : [];
        client.posts.unshift(post);

        vid.status = 'used';
        vid.usedAt = nowIso;
        vid.usageCount = (Number(vid.usageCount) || 0) + 1;
        vid.usedInPostIds = Array.isArray(vid.usedInPostIds) ? [...vid.usedInPostIds, post.id] : [post.id];

        produced.push(prodItem);
        createdPosts.push(post);
      }

      if (!produced.length) {
        return res.status(400).json({ success: false, error: 'No se pudieron procesar los archivos de video locales seleccionados.' });
      }

      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'reels_produced',
        message: `🎬 Bot Fábrica de Reels produjo ${produced.length} Reel(s) listos para publicar para ${client.businessName} en ${dirs.reelsDir}.`
      });
      saveAgencyDB(db);

      let botTriggered = false;
      if (publishNow && createdPosts[0]) {
        botTriggered = Boolean(spawnPublisherBotForPost(client, createdPosts[0]));
      }

      res.json({
        success: true,
        count: produced.length,
        produced,
        posts: createdPosts,
        botTriggered,
        profileFolder: dirs.reelsDir,
        client: sanitizeClientForPublic(client)
      });
    } catch (err) {
      console.error('[REELS-FACTORY] Error en auto-produce:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });
}
