// Cola de contenido: arranque y cierre de trabajos de la Fábrica oculta
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { readAgencyDB, getClientProfileMediaDirs, saveAgencyDB, updateAgencyDB, DATA_DIR, addAdminNotification, CLIENT_UPLOADS_DIR } from '../agency-manager.mjs';
import { localCopyForCloudUrl } from '../cloud-local-copy.mjs';

/**
 * Video de Cloudinary con copia en esta PC → link local del puente (/agency-uploads/…).
 * La cuenta de Cloudinary devuelve 401 «ACL deny»: la Fábrica no podía bajar el clip y la cola reintentaba el MISMO
 * reel de avatar cada 9 min sin crear nada (1-ene, braianiurato, 2 h sin contenido). Con copia local, además, no
 * depende del Wi-Fi.
 */
export function factoryVideoUrl(url, { localFor = u => localCopyForCloudUrl(u, { kind: 'video' }), uploadsDir = CLIENT_UPLOADS_DIR } = {}) {
  const file = localFor(url);
  if (!file) return url;
  const rel = path.relative(path.resolve(uploadsDir), path.resolve(file));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return url;
  return `/agency-uploads/${rel.split(path.sep).map(encodeURIComponent).join('/')}`;
}
import { resolveReelTopic } from '../reel-scripts.mjs';
import { DEFAULT_QUEUE_SETTINGS } from '../content-queue.mjs';
import { analyzeClientVideo, reviewRenderedReel, qualityDecision, isUsableIdea, recordQualityLessons } from '../gemini-growth.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';
import { resolvePurpose, businessEndCard, withBusinessFooter, activeOffer, normalizeContentPurpose } from '../karen-agency-vercel/api/_shared/business-info.mjs';

export function mountContentJobs(app, deps) {
  const {
    __dirname, contentQueue, isAvatarMaterial, isSeparateWorkMaterial, geminiKey, localCopyOfMedia,
    probeDuration, nextReelPublishSlots, nextStoryPublishSlots, queueOrganizer, issueAdminToken,
    activeProcesses, appendLog, approvalStatus, contentQueueSettings, triggerAutoReelFromUploadedVideo
  } = deps;

  /**
   * Tramo siguiente de un video largo (idea.segments del video), o null. Una «oferta» no sigue si ya no va a estar
   * vigente cuando se publique el próximo reel (el guion del tramo la vende y quedaría vencida).
   */
  function nextSegmentItem(client, item) {
    if (!client || !item || item.adReel || item.isFactoryAvatarReel || (item.idea && !item.segment)) return null;
    const up = (client.uploads || []).find(u => u.id === item.uploadId);
    const segs = Array.isArray(up?.geminiIdea?.segments) ? up.geminiIdea.segments : [];
    const next = Number(item.segment) || 0;
    const seg = segs[next];
    if (!seg || !isUsableIdea(seg)) return null;
    const chosen = normalizeContentPurpose(up.contentPurpose);
    const purpose = chosen !== 'auto' ? chosen : normalizeContentPurpose(seg.purpose);
    if (purpose === 'oferta') {
      const publishAt = nextReelPublishSlots(client, 1)[0];
      if (!activeOffer(client.nicheDossier?.business || null, publishAt ? new Date(publishAt) : new Date()).text) return null;
    }
    return { clientId: client.id, uploadId: item.uploadId, kind: item.kind, idea: seg, segment: next + 1 };
  }

  async function startContentJob(pending, cfg) {
    const runner = path.join(__dirname, 'fabrica-auto-render.mjs');
    const db = readAgencyDB();
    const first = pending[0];
    const client = (db.clients || []).find(c => c.id === first.clientId);
    if (!client) {
      contentQueue.finish([first.id], { status: 'failed', error: 'El cliente ya no existe.' });
      deps.contentJobRunning = null;
      return;
    }
    const maxPer = Math.max(1, Math.min(8, Number(cfg.maxPerJob) || 4));
    // Los reels publicitarios van en su propia tanda (no se mezclan con el orgánico)
    const sameClient = pending.filter(i => i.clientId === first.clientId && i.kind === first.kind && Boolean(i.adReel) === Boolean(first.adReel));
    const group = sameClient.slice(0, maxPer);
    // Los clips de una misma campaña (Meta AI) entran juntos en la tanda para unirse en un solo reel
    // Solo es campaña si el clip trae su número (Meta AI, anuncios, pruebas). La carpeta «Stock Fábrica» o una carpeta
    // común NO: antes se juntaban TODOS sus videos en una tanda y la Fábrica los pegaba en un único reel larguísimo que
    // pasaba el tiempo y fallaba (31-dic: 29 reels de TradeShare en una tanda).
    const campaignOf = up => (up?.groupId && Number.isInteger(up.clipIndex) ? up.groupId : '');
    const groupIdOf = it => campaignOf((client.uploads || []).find(u => u.id === it.uploadId));
    const campaignIds = new Set(group.map(groupIdOf).filter(Boolean));
    for (const it of sameClient) if (!group.includes(it) && campaignIds.has(groupIdOf(it))) group.push(it);
    const videos = [];
    const items = [];
    for (const it of group) {
      const up = (client.uploads || []).find(u => u.id === it.uploadId);
      const allowReuseAvatar = Boolean(it.isFactoryAvatarReel && isAvatarMaterial(up));
      // Tanda cortada por un reinicio del puente DESPUÉS de que la Fábrica guardó la pieza (p. ej. mientras Gemini
      // revisaba): el video ya quedó usado por esa misma tanda. No es un fallo: lo hecho queda esperando aprobación.
      // (29-dic: varios "Ese video ya se usó" de Modo Vida venían de reinicios del puente en medio de la revisión)
      if (up && up.status === 'used' && !allowReuseAvatar && it.startedAt && up.usedAt && up.usedAt >= it.startedAt) {
        contentQueue.finish([it.id], { status: 'done', error: 'La tanda se cortó por un reinicio después de crear la pieza: quedó guardada para revisar.' });
        // Video largo: el reinicio no corta la cadena de tramos
        const nextSeg = nextSegmentItem(client, it);
        if (nextSeg) contentQueue.enqueue({ ...nextSeg, force: true });
        continue;
      }
      // El material publicitario se puede volver a usar en otro anuncio
      if (!up || up.status === 'trashed' || (up.status === 'used' && !allowReuseAvatar && !it.adReel && !it.segment)) {
        contentQueue.finish([it.id], { status: 'failed', error: !up ? 'El video ya no existe.' : (up.status === 'trashed' ? 'El video está en la papelera.' : 'Ese video ya se usó.') });
        continue;
      }
      if (isSeparateWorkMaterial(up) && !allowReuseAvatar && !it.adReel) {
        contentQueue.finish([it.id], { status: 'cancelled', error: 'Material de Avatar/MI clon: se trabaja aparte, no entra en creación automática.' });
        continue;
      }
      // En un reintento se reutiliza lo que Gemini ya vio (no se paga dos veces el mismo análisis)
      // it.idea: guion que ya viene escrito (🔥 Virales o fábrica orgánica); si no, lo que Gemini vio antes del video
      // Un guion con texto de relleno ("...", "primera frase gancho") no se reutiliza: se vuelve a pedir
      const cachedIdea = [it.idea, allowReuseAvatar ? null : up.geminiIdea].find(isUsableIdea) || null;
      videos.push({ id: up.id, url: factoryVideoUrl(up.url), name: up.filename || `${up.id}.mp4`, notes: up.notes || '', purpose: up.contentPurpose || 'auto', idea: cachedIdea, adReel: Boolean(it.adReel), groupId: allowReuseAvatar ? '' : campaignOf(up), clipIndex: allowReuseAvatar ? 0 : (Number(up.clipIndex) || 0) });
      items.push(it);
    }
    // Un video guardado en la PC que no está en el disco (lo bajó la otra PC) hacía fallar la tanda ENTERA en la Fábrica
    // («No se pudo descargar el video …», 31-dic: 16 reels de Modo Vida por un solo archivo). Se saca solo ese.
    for (const v of [...videos]) {
      if (/^https?:\/\//i.test(String(v.url || ''))) continue;
      const copy = await localCopyOfMedia(v.url, getClientProfileMediaDirs(client).uploadsDir).catch(() => null);
      if (copy?.file) continue;
      const it = items.find(i => i.uploadId === v.id);
      if (it) contentQueue.finish([it.id], { status: 'failed', error: 'El video no está en esta PC (falta el archivo).' });
      videos.splice(videos.indexOf(v), 1);
      if (it) items.splice(items.indexOf(it), 1);
    }
    if (!videos.length) { deps.contentJobRunning = null; return; }

    // 1) Gemini mira cada video y escribe un guion sobre lo que realmente se ve
    const apiKey = cfg.geminiVideo === false ? '' : geminiKey();
    if (apiKey) {
      const dirs = getClientProfileMediaDirs(client);
      deps.contentJobRunning.phase = 'Gemini mirando los videos';
      const publishAt = (first.kind === 'story' ? nextStoryPublishSlots(client, 1) : nextReelPublishSlots(client, 1))[0];
      for (const v of videos) {
        // Reel publicitario: el guion lo escribe el especialista en anuncios (en el primer clip); los demás clips no llevan guion propio
        if (v.idea || v.adReel) continue;
        let copy = null;
        try {
          copy = await localCopyOfMedia(v.url, dirs.uploadsDir);
          if (!copy) continue;
          const duration = await probeDuration(copy.file);
          v.idea = await analyzeClientVideo({
            apiKey, filePath: copy.file, client, notes: v.notes, insights: client.growthInsights || null,
            format: first.kind === 'story' ? 'story' : 'reel', duration, purpose: v.purpose,
            // La oferta se mira a la fecha en que se va a publicar, no a la de hoy
            now: publishAt ? new Date(publishAt) : new Date()
          });
          console.log(`[COLA] Gemini vio "${v.name}": ${v.idea.description.slice(0, 90)}`);
        } catch (e) {
          console.warn(`[COLA] Gemini no pudo analizar "${v.name}" (se usa el guion de la Fábrica):`, e.message);
        } finally {
          if (copy?.temp) { try { fs.unlinkSync(copy.file); } catch {} }
        }
      }
      // Se deja registro en el video subido (sirve para el panel y para no repetir el análisis)
      const fresh = readAgencyDB();
      const fc = (fresh.clients || []).find(c => c.id === client.id);
      if (fc) {
        for (const v of videos) {
          const up = (fc.uploads || []).find(u => u.id === v.id);
          // El guion de un tramo extra no pisa el del video (ahí están guardados los tramos que faltan)
          if (up && v.idea && !v.idea.viral && !v.idea.segment) up.geminiIdea = v.idea;
        }
        saveAgencyDB(fresh);
      }
      // Un video que Gemini marcó como inutilizable (negro, borroso...) no se publica: queda avisado
      const unusable = videos.filter(v => v.idea && v.idea.usable === false);
      for (const v of unusable) {
        const it = items.find(i => i.uploadId === v.id);
        if (it) contentQueue.finish([it.id], { status: 'failed', error: `Gemini: el video no sirve para publicar (${v.idea.description.slice(0, 120)})` });
      }
      if (unusable.length) {
        const keep = new Set(videos.filter(v => !(v.idea && v.idea.usable === false)).map(v => v.id));
        videos.splice(0, videos.length, ...videos.filter(v => keep.has(v.id)));
        items.splice(0, items.length, ...items.filter(i => keep.has(i.uploadId)));
      }
      if (!videos.length) { deps.contentJobRunning = null; return; }
    }

    // Datos del negocio según para qué es cada video: placa final (dirección, horario, WhatsApp) y pie de la caption.
    // Se calcula al armar la tanda (no al analizar) para que una oferta vencida nunca salga en un guion guardado.
    // La fecha que cuenta es la de publicación de cada pieza (una oferta que vence antes no sale en la placa ni en la caption).
    const slots = nextReelPublishSlots(client, videos.length);
    const storySlots = first.kind === 'reel' ? [] : nextStoryPublishSlots(client, videos.length);
    const business = client.nicheDossier?.business || null;
    if (business) {
      videos.forEach((v, idx) => {
        if (v.adReel) return;
        const at = (first.kind === 'story' ? storySlots : slots)[idx];
        const when = at ? new Date(at) : new Date();
        const purpose = resolvePurpose(v.purpose, v.idea?.purpose, business, when);
        v.endCard = first.kind === 'story' ? null : businessEndCard(business, purpose, when);
        if (v.idea?.caption) v.idea = { ...v.idea, caption: withBusinessFooter(v.idea.caption, business, purpose, when) };
      });
    }

    const baseUrl = `http://127.0.0.1:${process.env.AGENCY_PORT || 5680}`;
    const jobFile = path.join(DATA_DIR, `content-job-${Date.now().toString(36)}.json`);
    fs.writeFileSync(jobFile, JSON.stringify({
      clientId: client.id,
      businessName: client.businessName,
      handle: client.igHandle ? `@${client.igHandle}` : client.businessName,
      topic: resolveReelTopic(client),
      kind: first.kind,
      videos,
      slots,
      // Las historias van en sus propios horarios del régimen (no 4 h después del reel)
      storySlots,
      autoPublish: Boolean(cfg.autoPublish),
      isFactoryAvatarReel: items.some(i => Boolean(i.isFactoryAvatarReel)),
      // Aprendizaje: plantillas que mejor y peor rindieron en esta cuenta
      preferTemplates: client.growthInsights?.topTemplates || [],
      avoidTemplates: client.growthInsights?.avoidTemplates || [],
      baseUrl,
      saveUrl: `${baseUrl}/api/agency/admin/clients/${client.id}/reels-factory/save-production`
    }));

    const ids = items.map(i => i.id);
    contentQueue.claim(ids);
    deps.contentJobRunning = { ids, clientId: client.id, startedAt: Date.now(), phase: 'Fábrica renderizando' };
    try { queueOrganizer.started(client.id); } catch {}
    const key = `${client.id}:content_factory`;
    const browserCfg = resolveClientBrowserConfig(client);
    const args = [
      runner,
      `--job=${jobFile}`,
      `--profile-dir=${path.join(DATA_DIR, 'factory-browser-profile')}`,
      ...(browserCfg.executablePath ? [`--executable-path=${browserCfg.executablePath}`] : [])
    ];
    const child = spawn('node', args, { cwd: __dirname, env: { ...process.env, FACTORY_TOKEN: issueAdminToken() } });
    const procInfo = { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`🏭 Cola de creación: ${videos.length} video(s) de ${client.businessName}...`] };
    activeProcesses.set(key, procInfo);

    const saved = [];
    let lastError = '';
    let buffer = '';
    const onText = (chunk, isErr) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const m = line.match(/^SAVED:(\{.*\})$/);
        if (m) {
          try {
            const parsed = JSON.parse(m[1]);
            saved.push(parsed);
            if (!parsed?.ok) appendLog(key, `❌ ${parsed?.filename || 'pieza'}: ${parsed?.error || 'no se guardó'}`);
          } catch {}
          continue;
        }
        if (/^❌|error/i.test(line)) lastError = line.slice(0, 240);
        appendLog(key, isErr ? `ERR: ${line}` : line);
      }
    };
    child.stdout.on('data', d => onText(d, false));
    child.stderr.on('data', d => onText(d, true));

    let finished = false;
    const finish = code => {
      if (finished) return;
      finished = true;
      if (deps.contentJobRunning) deps.contentJobRunning.phase = 'Gemini revisando la calidad';
      try { fs.unlinkSync(jobFile); } catch {}
      procInfo.status = code === 0 ? 'completed' : 'error';
      // La cola sigue "ocupada" mientras Gemini revisa lo que se creó
      finishContentJob({ code, items, clientId: client.id, saved, lastError: lastError || `La Fábrica terminó con código ${code}.`, cfg, logKey: key })
        .catch(e => console.warn('[COLA]', e.message))
        .finally(() => { deps.contentJobRunning = null; });
    };
    child.on('error', e => { lastError = e.message; finish(1); });
    child.on('close', code => finish(code));
    // Tope de seguridad por si la Fábrica se cuelga
    setTimeout(() => { if (!finished) { lastError = 'La Fábrica tardó demasiado y se cortó.'; try { child.kill(); } catch {} } }, 35 * 60_000).unref();
  }

  async function finishContentJob({ code, items, clientId, saved, lastError, cfg, logKey }) {
    const okSaved = saved.filter(s => s.ok);
    // Un reel de campaña usa varios videos: todos quedan hechos
    const doneUploads = new Set(okSaved.flatMap(s => (Array.isArray(s.uploadIds) && s.uploadIds.length ? s.uploadIds : [s.uploadId])));
    const mainUploadOf = new Map(okSaved.flatMap(s => (s.uploadIds || [s.uploadId]).map(u => [u, s.uploadId])));
    const doneItems = items.filter(i => doneUploads.has(i.uploadId));
    const failedItems = items.filter(i => !doneUploads.has(i.uploadId));

    if (okSaved.length) {
      // 1) Todo queda primero "esperando aprobación" (si algo falla después, nada sale sin revisar)
      let db = readAgencyDB();
      let client = (db.clients || []).find(c => c.id === clientId);
      if (client) {
        client.posts = Array.isArray(client.posts) ? client.posts : [];
        for (const s of okSaved) {
          const post = client.posts.find(p => p.id === s.postId);
          if (!post) continue;
          post.createdByAgent = 'Cola de contenido · Fábrica de Reels';
          post.status = post.scheduledAt ? approvalStatus(client) : 'pending_approval';
          post.autoPublish = true;
          if (s.templateId && !post.templateId) post.templateId = s.templateId;
        }
        // El borrador "crudo" que se crea al subir el video ya no hace falta
        client.posts = client.posts.filter(p => !(doneUploads.has(p.sourceUploadId) && !p.producedReelId && p.status === 'pending_approval'));
        saveAgencyDB(db);
      }

      // 2) Gemini revisa cada pieza terminada y le pone puntaje
      const apiKey = cfg.qualityGate === false ? '' : geminiKey();
      const reviews = new Map(); // postId -> review
      if (apiKey && client) {
        for (const s of okSaved) {
          const post = client.posts.find(p => p.id === s.postId);
          if (!post?.localFilePath || !fs.existsSync(post.localFilePath)) continue;
          try {
            const rv = await reviewRenderedReel({
              apiKey, filePath: post.localFilePath, client,
              hook: post.title, reveal: '', caption: post.caption, format: post.type
            });
            reviews.set(post.id, rv);
            if (logKey) appendLog(logKey, `🧐 Gemini: ${rv.score}/100 — ${rv.summary}`);
          } catch (e) {
            console.warn(`[COLA] Gemini no pudo revisar ${post.id}:`, e.message);
          }
        }
      }

      // 3) Decisión por video (si una pieza de ese video está mal, se rehace el video entero)
      db = readAgencyDB();
      client = (db.clients || []).find(c => c.id === clientId);
      if (client) {
        const toScore = (v, fallback, min) => {
          const s = v === null || v === undefined || typeof v === 'boolean' ? '' : String(v).trim();
          const n = s === '' ? NaN : Number(s);
          return Number.isFinite(n) ? Math.max(min, Math.min(100, Math.trunc(n))) : fallback;
        };
        const gate = {
          minScore: toScore(cfg.minScore, DEFAULT_QUEUE_SETTINGS.minScore, 0),
          autoApprove: Boolean(cfg.autoPublish),
          autoApproveScore: toScore(cfg.autoApproveScore, DEFAULT_QUEUE_SETTINGS.autoApproveScore, 50)
        };
        const counts = { approved: 0, held: 0, redone: 0 };
        const redoKindByUpload = new Map();
        const nextSegments = []; // tramos siguientes de videos largos que salieron bien
        for (const uploadId of new Set(okSaved.map(s => s.uploadId))) {
          const pieces = okSaved.filter(s => s.uploadId === uploadId).map(s => client.posts.find(p => p.id === s.postId)).filter(Boolean);
          // Videos que forman parte de este reel (más de uno si es una campaña unida)
          const memberIds = [...mainUploadOf.entries()].filter(([, main]) => main === uploadId).map(([u]) => u);
          const extraMembers = memberIds.filter(u => u !== uploadId);
          if (!pieces.length) continue;
          // Video generado con IA (Meta AI): se publica con la etiqueta "Información de IA"
          if (memberIds.some(u => (client.uploads || []).find(x => x.id === u)?.aiGenerated)) pieces.forEach(p => { p.aiGenerated = true; });
          const decisions = pieces.map(p => {
            const rv = reviews.get(p.id);
            if (rv) p.quality = rv;
            // Sin revisión de Gemini se respeta la opción elegida en la cola
            const d = rv ? qualityDecision(rv, gate) : (cfg.autoPublish ? 'approve' : 'hold');
            // Lo que Gemini rechazó queda como lección de la cuenta: el próximo guion la recibe como "no repetir"
            if (rv && d !== 'approve' && (rv.publishable === false || Number(rv.score) < gate.minScore)) {
              try { recordQualityLessons({ clientId: client.id, problems: rv.problems, format: p.type }); } catch {}
            }
            return d;
          });
          const queueItem = items.find(i => i.uploadId === uploadId);
          const regen = contentQueue.list().find(x => x.id === queueItem?.id)?.regen || 0;
          let decision = decisions.includes('redo') ? 'redo' : decisions.every(d => d === 'approve') ? 'approve' : 'hold';
          if (decision === 'redo' && regen >= 1) decision = 'hold'; // ya se rehízo una vez: lo decide una persona

          // Formato a rehacer: solo el que salió mal. Antes se descartaban TODAS las piezas del video aunque Gemini
          // hubiera aprobado la otra con 85-95 (29-dic: 31 piezas buenas tiradas); ahora la buena se queda.
          const failedTypes = [...new Set(pieces.filter((_, i) => decisions[i] === 'redo').map(p => p.type))];
          redoKindByUpload.set(uploadId, failedTypes.length === 1 && ['reel', 'story'].includes(failedTypes[0]) && failedTypes.length < pieces.length ? failedTypes[0] : null);
          if (decision === 'redo') {
            pieces.forEach((p, i) => {
              if (decisions[i] === 'redo') { p.status = 'discarded'; p.discardReason = 'Gemini: calidad baja, se rehace'; p.autoPublish = false; }
              else if (decisions[i] === 'approve') { p.status = 'scheduled'; p.autoPublish = true; p.approvedBy = 'gemini'; }
              else { p.status = p.scheduledAt ? approvalStatus(client) : 'pending_approval'; if (p.status === 'scheduled') p.autoPublish = true; }
            });
            for (const uid of [uploadId, ...extraMembers]) {
              const up = (client.uploads || []).find(u => u.id === uid);
              if (up) {
                // El clip de Avatar se reutiliza siempre; el stock (Modo Vida) sí vuelve a pendiente o el reintento
                // lo rechaza por "Ese video ya se usó" (29-dic: 9 reintentos de Modo Vida perdidos así)
                if (!queueItem?.isFactoryAvatarReel || !isAvatarMaterial(up)) up.status = 'pending';
                // otro guion y otra plantilla (un tramo extra se rehace con su guion: el del video guarda los demás tramos)
                if (!queueItem?.segment) delete up.geminiIdea;
              }
            }
            counts.redone++;
          } else if (decision === 'approve') {
            for (const p of pieces) { p.status = 'scheduled'; p.autoPublish = true; p.approvedBy = 'gemini'; }
            counts.approved++;
          } else {
            // Sin aprobación manual (salvo cliente con revisión activada): la dudosa también se programa
            for (const p of pieces) {
              p.status = p.scheduledAt ? approvalStatus(client) : 'pending_approval';
              if (p.status === 'scheduled') p.autoPublish = true;
              if (p.quality && (p.quality.score < gate.minScore || (Number.isFinite(p.quality.viralScore) && p.quality.viralScore < 50))) p.needsAttention = true;
            }
            counts.held++;
          }
          // Reel publicitario: Gemini solo mide la calidad; nunca se programa ni se publica solo, queda para aprobar
          if (queueItem?.adReel) {
            for (const p of pieces) if (p.status !== 'discarded') { p.status = 'pending_approval'; p.autoPublish = false; }
          }
          // Los otros clips de la campaña: quedan usados (o se rehacen) junto con el principal.
          // Los clips de Avatar reutilizados por la fábrica orgánica NO se marcan como usados definitivos.
          const memberItems = extraMembers.map(u => items.find(i => i.uploadId === u)).filter(Boolean);
          if (decision !== 'redo') {
            for (const uid of extraMembers) {
              const up = (client.uploads || []).find(u => u.id === uid);
              if (!up) continue;
              if (isAvatarMaterial(up)) {
                up.factoryReelUseCount = (Number(up.factoryReelUseCount) || 0) + 1;
                up.lastFactoryReelAt = new Date().toISOString();
                up.usedInPostIds = [...(up.usedInPostIds || []), ...pieces.map(p => p.id)];
              } else {
                up.status = 'used'; up.usedAt = new Date().toISOString(); up.usedInPostIds = [...(up.usedInPostIds || []), ...pieces.map(p => p.id)];
              }
            }
          }
          for (const qi of [queueItem, ...memberItems].filter(Boolean)) {
            if (decision === 'redo') {
              contentQueue.finish([qi.id], { status: 'redo', error: 'Calidad baja según Gemini: se vuelve a crear con otro guion y plantilla.' });
              // Un reel de 🔥 Virales o de fábrica orgánica mantiene su referencia al rehacerse
              contentQueue.enqueue({ clientId, uploadId: qi.uploadId, postId: qi.postId, kind: redoKindByUpload.get(uploadId) || qi.kind, force: true, regen: regen + 1, idea: qi.idea || null, isFactoryAvatarReel: Boolean(qi.isFactoryAvatarReel), adReel: Boolean(qi.adReel), segment: qi.segment || 0 });
            } else {
              contentQueue.finish([qi.id], { status: 'done', results: pieces.map(p => ({ postId: p.id, format: p.type, score: p.quality?.score ?? null, decision })) });
            }
          }
          // Video largo: cuando un reel sale, se encola el tramo siguiente (de a uno: la cola admite un pedido activo
          // por video). No aplica a campañas, publicidad, Avatar ni a guiones que vinieron escritos (🔥 Virales).
          if (decision !== 'redo' && !extraMembers.length) {
            const nextSeg = nextSegmentItem(client, queueItem);
            if (nextSeg) nextSegments.push(nextSeg);
          }
        }
        for (const n of nextSegments) {
          if (contentQueue.enqueue({ ...n, force: true })) console.log(`[COLA] ${client.businessName}: tramo ${n.segment + 1} del video largo quedó en la cola.`);
        }
        const parts = [
          counts.approved ? `${counts.approved} aprobada(s) por Gemini y programada(s)` : '',
          counts.held ? `${counts.held} esperan tu aprobación` : '',
          counts.redone ? `${counts.redone} se rehacen por calidad baja` : ''
        ].filter(Boolean).join(' · ');
        addAdminNotification(db, {
          clientId: client.id,
          clientName: client.businessName,
          type: 'reel_auto_produced',
          message: `🏭 Cola de contenido para ${client.businessName}: ${parts || 'piezas creadas'}.`
        });
        saveAgencyDB(db);
      } else {
        contentQueue.finish(doneItems.map(i => i.id), { status: 'done' });
      }
    }

    // Grabación a saltos (la PC estaba cargada y el navegador oculto dibujó pocos cuadros): no es culpa del video ni de
    // la plantilla. Se reintenta más tarde, cuando la PC esté más libre, en vez de rendirse al método rápido a los 2 intentos
    // (que además no sirve para clips de avatar). Hasta 6 intentos, con esperas crecientes.
    const slowRender = saved.some(s => !s.ok && /cuadros\/s|a saltos/i.test(String(s.error || '')));
    for (const it of failedItems) {
      const attempts = contentQueue.list().find(x => x.id === it.id)?.attempts || 1;
      if (slowRender && attempts < 6) {
        contentQueue.retryLater([it.id], { error: 'PC ocupada: la grabación salió a saltos; se reintenta con menos carga.', delayMs: Math.min(90, 15 * attempts) * 60_000 });
        continue;
      }
      if (attempts >= 2 && it.adReel) {
        // El método rápido no hace anuncios: se avisa y el material vuelve a quedar disponible para crearlo de nuevo
        contentQueue.finish([it.id], { status: 'failed', error: `Reel publicitario: ${lastError || 'la Fábrica falló dos veces'}` });
        try {
          const fdb = readAgencyDB();
          const fc = (fdb.clients || []).find(c => c.id === clientId);
          const up = (fc?.uploads || []).find(u => u.id === it.uploadId);
          const src = up?.adClipOf ? (fc.uploads || []).find(u => u.id === up.adClipOf) : up;
          if (src) { delete src.adQueuedAt; saveAgencyDB(fdb); }
        } catch {}
        continue;
      }
      if (attempts >= 2) {
        if (!contentQueueSettings(readAgencyDB()).enabled) {
          contentQueue.finish([it.id], { status: 'failed', error: `${lastError || 'Falló'} (creación automática apagada: no se usa el método rápido)` });
          continue;
        }
        // Reel de la Fábrica (stock o avatar con guion propio): el método rápido no lo sabe hacer y sale un video de stock
        // con texto encima, sin revisión de calidad. Se deja fallado y se avisa (30-dic: 30 reels feos en TradeShare).
        if (it.isFactoryAvatarReel) {
          contentQueue.finish([it.id], { status: 'failed', error: `Fábrica: ${lastError || 'falló dos veces'} (no se usa el método rápido)` });
          try {
            updateAgencyDB(fdb => addAdminNotification(fdb, { clientId, type: 'factory_reel_failed', message: `⚠️ La Fábrica no pudo crear un reel (${String(lastError || 'falló dos veces').slice(0, 140)}). No se hizo con el método rápido.` }));
          } catch {}
          continue;
        }
        contentQueue.finish([it.id], { status: 'fallback', error: lastError });
        console.warn(`[COLA] La Fábrica falló dos veces con ${it.uploadId}; se usa el método rápido (ffmpeg), queda para revisar.`);
        // Sin la revisión de calidad de la Fábrica: no se programa solo, espera aprobación
        triggerAutoReelFromUploadedVideo({ clientId, uploadId: it.uploadId, postId: it.postId, reviewFirst: true }).catch(() => {});
      } else {
        contentQueue.retryLater([it.id], { error: lastError, delayMs: 5 * 60_000 });
      }
    }
  }
  return { startContentJob };
}
