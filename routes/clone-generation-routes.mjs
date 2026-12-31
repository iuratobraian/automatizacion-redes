// Clon: frases, configuración y generación de tomas del clon
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import { markAvatarLimitToday, avatarLimitedToday } from '../avatar-daily-runner.mjs';
import { localDay } from '../prospect-messages.mjs';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import {
  markClonePhrasesUsed, normalizeCloneJoinMode, pickUnusedClonePhrases, buildCloneVideoPrompt,
  splitCloneVideoToClips
} from '../clone-video.mjs';
import { normalizeTalkLook } from '../clone-talks.mjs';
import { CLONE_WORD_GROUPS, cloneActiveWords, isCloneWordUnit, CLONE_WORDS_PER_TAKE } from '../clone-words.mjs';
import { ensureFixedLook, ensureLookForPhoto, fixedLookIdFor, WHITE_LOOK_ID } from '../avatar-looks.mjs';
import { findAvatarAngle, pickAvatarAngle } from '../avatar-scenes.mjs';
import {
  readAgencyDB, saveAgencyDB, sanitizeClientForPublic, DATA_DIR, CLIENT_UPLOADS_DIR, uploadBase64ToCloudinary,
  addAdminNotification, saveRawClientUploadFile
} from '../agency-manager.mjs';
import * as avatarPhrases from '../avatar-phrase-memory.mjs';
import { normalizeAvatarVoice, normalizeAvatarLanguage, markAvatarHooksUsed } from '../avatar-hooks.mjs';
import { ensureClientAvatarPhoto, loadImageBufferFromRef } from '../default-avatar.mjs';

export function mountCloneGenerationRoutes(app, deps) {
  const {
    activeBrowsers, __dirname, activeProcesses, appendLog, registerAdminClientUpload
  } = deps;

  // ── Sector «MI clon»: frases rioplatenses sin repetir (usa la foto del Avatar del cliente) ──
  app.get('/api/agency/clone-phrases', (req, res) => {
    // MI clon graba palabras: el listado es el banco de palabras (el campo sigue llamándose `phrases`).
    res.json({
      success: true,
      groups: CLONE_WORD_GROUPS.map(g => ({ key: g.key, label: g.label, phrases: g.words })),
      phrases: CLONE_WORD_GROUPS.flatMap(g => g.words)
    });
  });

  function applyCloneConfigPatch(client, body = {}) {
    const cur = client.cloneConfig || {};
    const customPhrases = Array.isArray(body.customPhrases)
      ? body.customPhrases.map(p => String(p || '').replace(/×/g, '').trim().slice(0, 140)).filter(Boolean).slice(0, 200)
      : (Array.isArray(cur.customPhrases) ? cur.customPhrases : []);
    // Frases del banco que el cliente sacó (no vuelven aunque el banco crezca)
    const removedPhrases = Array.isArray(body.removedPhrases)
      ? body.removedPhrases.map(p => String(p || '').trim().slice(0, 140)).filter(Boolean).slice(0, 300)
      : (Array.isArray(cur.removedPhrases) ? cur.removedPhrases : []);
    const usedPhrases = Array.isArray(body.usedPhrases)
      ? markClonePhrasesUsed([], body.usedPhrases)
      : (Array.isArray(cur.usedPhrases) ? cur.usedPhrases : []);
    client.cloneConfig = {
      voiceStyle: normalizeAvatarVoice(body.voiceStyle !== undefined ? body.voiceStyle : cur.voiceStyle),
      language: normalizeAvatarLanguage(body.language !== undefined ? body.language : cur.language),
      joinMode: normalizeCloneJoinMode(body.joinMode !== undefined ? body.joinMode : cur.joinMode),
      keepBackground: body.keepBackground !== undefined ? Boolean(body.keepBackground) : (cur.keepBackground !== false),
      toneNotes: body.toneNotes !== undefined ? String(body.toneNotes || '').trim().slice(0, 240) : (cur.toneNotes || ''),
      customPhrases,
      removedPhrases,
      usedPhrases,
      updatedAt: new Date().toISOString()
    };
    return client.cloneConfig;
  }

  app.put('/api/agency/admin/clients/:id/clone-config', async (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const cloneConfig = applyCloneConfigPatch(client, req.body || {});
    saveAgencyDB(db);
    res.json({ success: true, cloneConfig, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/clone/generate', cloneGenerateHandler);
  async function cloneGenerateHandler(req, res) {
    const r = await startCloneGeneration(req.params.id, req.body || {});
    res.status(r.status).json(r.body);
  }

  /**
   * Arranca una toma de MI clon (hasta 3 frases) en Gemini con el perfil de Chrome del cliente.
   * Devuelve { status, body } para la respuesta HTTP; `opts.onDone({ savedClips, error })` avisa al terminar.
   * `opts.force` deja volver a crear frases ya marcadas como creadas (una charla cuyo clip se borró).
   */
  async function startCloneGeneration(clientId, body = {}, opts = {}) {
    const onDone = typeof opts.onDone === 'function' ? opts.onDone : () => {};
    // 'avatar': toma de una charla del Avatar → remera blanca y clips guardados en la carpeta Avatar.
    const look = normalizeTalkLook(opts.look);
    // 'palabra': tanda de 6 palabras sueltas de MI clon (el botón «Grabar próximas palabras» y los textos libres).
    // 'frase': tomas de 3 frases (charlas del Avatar y charlas viejas de MI clon, que mandan su propia lista).
    const ownList = Array.isArray(body?.phrases) && body.phrases.length > 0;
    // El botón de MI clon manda su listado de palabras con `unit: 'palabra'`.
    const askedUnit = opts.unit || body?.unit;
    const unit = askedUnit === 'palabra' || (askedUnit !== 'frase' && look === 'clon' && !ownList) ? 'palabra' : 'frase';
    const db0 = readAgencyDB();
    const client0 = (db0.clients || []).find(c => c.id === clientId);
    if (!client0) return { status: 404, body: { success: false, error: 'Cliente no encontrado' } };

    const igAccount = String(client0.igHandle || '').replace(/^@/, '').trim();
    if (!igAccount) {
      return { status: 409, body: { success: false, error: 'El cliente no tiene @usuario de Instagram: lo necesito para abrir su perfil de Chrome (KS-usuario).' } };
    }
    // Las charlas (opts.waitForProfile) esperan a que se libere el Chrome del cliente: los bots de fondo
    // (carrusel de Meta AI/ChatGPT, avatar diario, DMs) lo usan minimizado y la charla fallaba al instante
    // con "ocupado" aunque no se viera ningún navegador.
    const busyLabel = () => {
      const s = String(activeBrowsers.get(clientId)?.status || '');
      if (/carousel/.test(s)) return `el carrusel automático de ${/chatgpt/.test(s) ? 'ChatGPT' : 'Meta AI'}`;
      if (/gemini_avatar/.test(s)) return 'el Avatar diario en Gemini';
      if (s === 'mi_clon') return 'otra toma del Avatar/MI clon';
      if (/meta_ai_videos/.test(s)) return 'los videos de Meta AI';
      if (/dm|prospect/.test(s)) return 'el bot de mensajes/prospectos';
      if (/metrics/.test(s)) return 'la lectura de métricas';
      if (/tiktok/.test(s)) return 'la publicación en TikTok';
      return s ? `otro bot (${s})` : 'otro bot';
    };
    // Si Gemini avisó hace poco el límite de videos de esta cuenta (charla o Avatar diario), no abrir Chrome en vano.
    if (avatarLimitedToday(clientId, { today: localDay(new Date()) })) {
      return { status: 429, body: { success: false, error: 'Gemini avisó hace poco el límite de videos de esta cuenta (se restablece en un rato). Probá más tarde: lo ya grabado queda guardado.' } };
    }
    if (activeBrowsers.has(clientId) && opts.waitForProfile) {
      const waitUntil = Date.now() + 25 * 60_000;
      let told = '';
      while (activeBrowsers.has(clientId) && Date.now() < waitUntil) {
        const who = busyLabel();
        if (who !== told) { told = who; try { opts.onWaiting?.(who); } catch {} }
        await new Promise(r => setTimeout(r, 2000));
      }
    }
    // Reservar el perfil de forma atómica ANTES de cualquier await/import/fetch/spawn para evitar carreras.
    if (activeBrowsers.has(clientId)) {
      return { status: 409, body: { success: false, error: `El Chrome de este cliente está ocupado con ${busyLabel()} (trabaja minimizado). Probá en unos minutos.` } };
    }
    activeBrowsers.set(clientId, { status: 'mi_clon', startedAt: new Date().toISOString() });

    const outDir = path.join(DATA_DIR, 'mi-clon-tmp', `${clientId}-${Date.now().toString(36)}`);
    const releaseEarly = () => {
      activeBrowsers.delete(clientId);
      try { fs.rmSync(outDir, { recursive: true, force: true }); } catch {}
    };

    let db, client, b, photoUrl, freshPhrases, chromeProfile, account, cloneConfig, forceWhiteShirt, fixedOutfit;
    try {
      const { chromeProfileNameFor } = await import('../chrome-profiles.mjs');
      db = readAgencyDB();
      client = (db.clients || []).find(c => c.id === clientId);
      if (!client) {
        releaseEarly();
        return { status: 404, body: { success: false, error: 'Cliente no encontrado' } };
      }
      b = body || {};
      forceWhiteShirt = b.forceWhiteShirt !== undefined ? Boolean(b.forceWhiteShirt) : Boolean(client.avatarConfig?.forceWhiteShirt);
      // Prenda fija del cliente (vacía = remera blanca); una charla la manda fija para todas sus tomas.
      fixedOutfit = b.fixedOutfit !== undefined ? String(b.fixedOutfit || '') : String(client.avatarConfig?.fixedOutfit || '');
      // Usa siempre la foto real del Avatar; si no tiene o es un logo, crea un avatar predeterminado automático.
      const ensured = await ensureClientAvatarPhoto({
        client,
        clientUploadsDir: CLIENT_UPLOADS_DIR,
        mediaDir: path.join(__dirname, 'media'),
        uploadFn: uploadBase64ToCloudinary
      });
      if (!ensured.ok || !ensured.photoUrl) {
        releaseEarly();
        return { status: 400, body: { success: false, error: ensured.error || 'No se pudo obtener ni crear una foto de Avatar para usar en MI clon.' } };
      }
      photoUrl = ensured.photoUrl;
      if (ensured.generated) {
        addAdminNotification(db, {
          clientId: client.id,
          clientName: client.businessName,
          type: 'mi_clon',
          message: `🧑 Se creó automáticamente un avatar predeterminado para ${client.businessName} (@${client.igHandle}) porque no tenía una foto personal real.`
        });
      }
      // Sin lista propia, MI clon graba las próximas palabras del banco que todavía no grabó.
      const candidates = Array.isArray(b.phrases) && b.phrases.length
        ? b.phrases.map(p => String(p || '').replace(/×/g, '').trim()).filter(Boolean)
        : cloneActiveWords(client.cloneConfig);
      const usedPhrases = opts.force ? [] : (Array.isArray(client.cloneConfig?.usedPhrases) ? client.cloneConfig.usedPhrases : []);
      freshPhrases = pickUnusedClonePhrases(unit === 'palabra' ? candidates.filter(isCloneWordUnit) : candidates, usedPhrases, unit === 'palabra' ? CLONE_WORDS_PER_TAKE : 3);
      if (!freshPhrases.length) {
        releaseEarly();
        return { status: 409, body: { success: false, error: unit === 'palabra'
          ? 'Ya se grabaron todas las palabras del listado de MI clon. Agregá palabras nuevas o escribí un texto para que grabe solas las que falten.'
          : 'Ya se crearon todas las frases del listado de MI clon. Agregá frases nuevas para seguir generando.' } };
      }
      chromeProfile = client.chromeProfile?.name || chromeProfileNameFor(client);
      account = { ownerId: client.id, label: `Chrome ${chromeProfile}` };
      cloneConfig = applyCloneConfigPatch(client, {
        voiceStyle: b.voiceStyle,
        language: b.language,
        joinMode: b.joinMode,
        keepBackground: b.keepBackground,
        toneNotes: b.toneNotes
      });
      saveAgencyDB(db);
    } catch (err) {
      releaseEarly();
      return { status: 500, body: { success: false, error: `No se pudo preparar MI clon: ${err.message}` } };
    }

    const hooks = [{
      index: 0,
      hook: freshPhrases.join(' | '),
      phrases: freshPhrases,
      prompt: buildCloneVideoPrompt({
        phrases: freshPhrases,
        voiceStyle: cloneConfig.voiceStyle,
        language: cloneConfig.language,
        keepBackground: cloneConfig.keepBackground,
        toneNotes: cloneConfig.toneNotes,
        voiceSeed: clientId,
        // Las charlas mandan un ángulo fijo (todas sus tomas iguales); si no, cada toma rota de encuadre.
        // Las palabras van siempre en el mismo plano medio: un texto une palabras de tomas distintas.
        angle: unit === 'palabra' ? null : (findAvatarAngle(b.angle) || pickAvatarAngle(Math.floor((client.cloneConfig?.usedPhrases?.length || 0) / 3))),
        look,
        unit,
        matchAvatarWardrobe: forceWhiteShirt,
        wardrobe: fixedOutfit
      })
    }];

    const photoPath = path.join(outDir, `ref-${Date.now().toString(36)}.jpg`);
    try {
      fs.mkdirSync(outDir, { recursive: true });
      const loaded = await loadImageBufferFromRef(photoUrl, {
        clientUploadsDir: CLIENT_UPLOADS_DIR,
        mediaDir: path.join(__dirname, 'media')
      });
      if (!loaded.ok) throw new Error(loaded.error || 'No se pudo leer la foto');
      fs.writeFileSync(photoPath, loaded.buffer);
    } catch (err) {
      releaseEarly();
      return { status: 400, body: { success: false, error: `No se pudo descargar la foto del Avatar: ${err.message}` } };
    }

    const jobFile = path.join(outDir, `clone-job-${Date.now().toString(36)}.json`);
    try {
      fs.writeFileSync(jobFile, JSON.stringify({
        outDir,
        photoPath,
        clientName: client.businessName || client.igHandle || '',
        niche: 'general',
        pauseMinSec: 15,
        pauseMaxSec: 25,
        hooks
      }));
    } catch (err) {
      releaseEarly();
      return { status: 500, body: { success: false, error: `No se pudo preparar el job de MI clon: ${err.message}` } };
    }

    const key = `${client.id}:mi_clon`;
    activeProcesses.set(key, {
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [
        `🧬 MI clon iniciado para ${client.businessName} (${freshPhrases.length} frase(s) sin crear, perfil ${account.label})...`,
        `🗣️ Frases: ${freshPhrases.join(' | ')}`
      ]
    });

    const args = [
      path.join(__dirname, 'gemini-avatar-bot.mjs'),
      `--job=${jobFile}`,
      `--account=${igAccount}`
    ];
    let child;
    try {
      // En una charla (waitForProfile) viene otra toma enseguida: el bot no cierra Chrome al terminar.
      child = spawn('node', args, { cwd: __dirname, env: opts.waitForProfile ? { ...process.env, KS_KEEP_CHROME_OPEN: '1' } : process.env });
    } catch (err) {
      appendLog(key, `❌ Error al lanzar MI clon: ${err.message}`);
      const p = activeProcesses.get(key);
      if (p) p.status = 'error';
      releaseEarly();
      return { status: 500, body: { success: false, error: `No se pudo iniciar el proceso de MI clon: ${err.message}` } };
    }
    const proc = activeProcesses.get(key);
    if (proc) proc.pid = child.pid;
    let settled = false;
    // Registro en disco de cada toma (el de memoria se pierde al reiniciar el puente y no quedaba cómo saber por qué
    // se trabó una toma): .agent/logs/mi-clon/<cliente>.log, recortado a ~400 KB.
    const diskLog = path.join(DATA_DIR, 'logs', 'mi-clon', `${clientId}.log`);
    const toDisk = (line) => {
      try {
        fs.mkdirSync(path.dirname(diskLog), { recursive: true });
        try { if (fs.statSync(diskLog).size > 400_000) fs.writeFileSync(diskLog, fs.readFileSync(diskLog, 'utf8').slice(-200_000)); } catch {}
        fs.appendFileSync(diskLog, `[${new Date().toISOString()}] ${line}\n`);
      } catch {}
    };
    toDisk(`▶️ Toma (${look}, ${unit}) pid ${child.pid}: ${freshPhrases.join(' | ')}`);
    // Tope por toma: un bot trabado (Gemini que no responde, Chrome colgado) tenía la charla y el Chrome del cliente
    // tomados más de una hora. Un video sale en ≤5 min; con abrir Chrome y bajar el video, a los 12 min se corta y la
    // charla avisa como cualquier toma fallida.
    const maxTakeMs = Math.max(5 * 60_000, Number(opts.maxTakeMs) || 12 * 60_000);
    const takeTimer = setTimeout(() => {
      appendLog(key, `⏱️ La toma pasó ${Math.round(maxTakeMs / 60_000)} min sin terminar: corto el bot.`);
      toDisk('⏱️ Tope de tiempo: corto el bot.');
      try { child.kill('SIGTERM'); } catch {}
      setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 15_000).unref?.();
    }, maxTakeMs);
    takeTimer.unref?.();
    child.on('exit', (code, signal) => { clearTimeout(takeTimer); toDisk(`⏹ Bot terminó: código ${code}${signal ? ` (${signal})` : ''}`); });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      appendLog(key, `❌ Error de proceso en MI clon: ${err.message}`);
      const p = activeProcesses.get(key);
      if (p) p.status = 'error';
      releaseEarly();
      onDone({ savedClips: 0, error: err.message });
    });
    const collected = [];
    let buf = '';
    const onLine = (line) => {
      const v = line.match(/^VIDEO:(\{.*\})$/);
      if (v) {
        try {
          const info = JSON.parse(v[1]);
          collected.push({ file: info.file, phrases: freshPhrases });
          appendLog(key, `⬇️ Toma de MI clon descargada (${freshPhrases.length} frase/s).`);
        } catch (e) {
          appendLog(key, `⚠️ No se pudo leer toma descargada: ${e.message}`);
        }
        return;
      }
      appendLog(key, line);
      toDisk(line);
    };
    child.stdout.on('data', d => { buf += d.toString(); const lines = buf.split('\n'); buf = lines.pop() || ''; lines.map(l => l.trim()).filter(Boolean).forEach(onLine); });
    child.stderr.on('data', d => { const t = d.toString().trim(); appendLog(key, `ERR: ${t}`); toDisk(`ERR: ${t}`); });
    child.on('close', async (code) => {
      if (settled) return;
      settled = true;
      if (buf.trim()) onLine(buf.trim());
      let savedClips = 0;
      let doneError = '';
      try {
        const createdPhrases = [];
        if (collected.length) {
          if (code !== 0) {
            appendLog(key, `⚠️ El bot terminó con código ${code}, pero se descargó la toma; corto y guardo los clips.`);
          }
          const item = collected[0];
          const parts = await splitCloneVideoToClips({
            file: item.file,
            phrases: item.phrases,
            outDir: path.join(outDir, 'clips'),
            // Una palabra sola («vos») dura menos que los 0,8 s mínimos de una frase.
            ...(unit === 'palabra' ? { minSeg: 0.3 } : {})
          });
          const sourceId = `clonsrc_${Date.now().toString(36)}`;
          for (const piece of parts) {
            await new Promise(r => setTimeout(r, 5));
            const buffer = fs.readFileSync(piece.file);
            let finalUrl = '';
            let provider = 'mi-clon';
            try {
              const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), path.basename(piece.file), 'video');
              if (cld?.url) { finalUrl = cld.url; provider = 'cloudinary'; }
            } catch {}
            const fresh = readAgencyDB();
            const fc = (fresh.clients || []).find(c => c.id === client.id);
            if (!fc) break;
            const savedFile = saveRawClientUploadFile(fc.id, path.basename(piece.file), buffer);
            if (!finalUrl) finalUrl = savedFile.url;
            const phraseLabel = piece.phrase || item.phrases.join(' | ');
            const result = registerAdminClientUpload({
              db: fresh,
              client: fc,
              finalUrl,
              filename: savedFile.filename,
              isVideo: true,
              notes: `${look === 'avatar' ? 'Charla del Avatar' : 'MI clon'} frase ${piece.index + 1}/${parts.length}: ${phraseLabel}`.slice(0, 480),
              processingMode: 'edit',
              targetFormat: 'reel',
              // Solo las palabras sueltas quedan en MI clon; las frases (charlas viejas del clon) van con lo viejo a Avatar.
              groupId: look === 'avatar' || unit === 'frase' ? 'folder_avatar' : 'folder_mi_clon',
              groupName: look === 'avatar' || unit === 'frase' ? 'Avatar' : 'MI clon',
              sizeBytes: savedFile.sizeBytes,
              provider,
              autoCreateReel: false
            });
            const db2 = readAgencyDB();
            const c2 = (db2.clients || []).find(c => c.id === client.id);
            const up = (c2?.uploads || []).find(u => u.id === result.upload.id);
            if (up) {
              if (look === 'avatar') {
                // Frase suelta del Avatar: la usan las charlas, el resto del Avatar y los directores de la Fábrica.
                up.category = 'avatar';
                up.isAvatarHook = true;
                up.avatarTalkClip = true;
                const single = !phraseLabel.includes(' | ');
                if (single) up.avatarPhrase = phraseLabel.slice(0, 200);
                up.avatarPhraseIndex = piece.index;
                up.avatarPhraseCount = parts.length;
                up.avatarSourceId = sourceId;
                up.avatarLookId = forceWhiteShirt ? ensureFixedLook(c2, fixedOutfit) : ensureLookForPhoto(c2, photoUrl);
                up.sharedWardrobe = Boolean(forceWhiteShirt);
              } else if (unit === 'frase') {
                up.category = 'avatar';
                up.isCloneVideo = true;
                up.sharedWardrobe = Boolean(forceWhiteShirt);
                up.avatarLookId = forceWhiteShirt ? ensureFixedLook(c2, fixedOutfit) : ensureLookForPhoto(c2, photoUrl);
              } else {
                up.category = 'mi_clon';
                up.isCloneVideo = true;
                up.sharedWardrobe = Boolean(forceWhiteShirt);
                // Con otra prenda fija (no remera blanca) las palabras llevan su look: al unir no se mezclan con la remera.
                if (forceWhiteShirt && fixedLookIdFor(fixedOutfit) !== WHITE_LOOK_ID) up.avatarLookId = ensureFixedLook(c2, fixedOutfit);
              }
              up.cloneType = 'clip';
              up.cloneUnit = unit;
              up.clonePhrase = phraseLabel.slice(0, 200);
              up.clonePhraseIndex = piece.index;
              up.clonePhraseCount = parts.length;
              up.cloneSourceId = sourceId;
              up.durationSec = piece.durationSec;
              up.aiGenerated = true;
              saveAgencyDB(db2);
            }
            savedClips++;
            if (piece.phrase && !piece.phrase.includes(' | ')) createdPhrases.push(piece.phrase);
          }
          // Marcar frases como creadas solo si efectivamente se guardó al menos 1 clip
          if (savedClips > 0) {
            const unsplitFull = parts.length === 1 && freshPhrases.length > 1;
            const toMark = createdPhrases.length ? createdPhrases : freshPhrases;
            const db3 = readAgencyDB();
            const c3 = (db3.clients || []).find(c => c.id === client.id);
            if (c3) {
              if (look === 'avatar') {
                // Frases de una charla del Avatar: cuentan como ganchos ya grabados (no las vuelve a ofrecer
                // la generación del Avatar) y no tocan la lista de MI clon.
                if (createdPhrases.length) {
                  c3.avatarConfig = c3.avatarConfig || {};
                  c3.avatarConfig.usedHooks = markAvatarHooksUsed(c3.avatarConfig.usedHooks || [], createdPhrases);
                  avatarPhrases.recordUsedAvatarPhrases(c3.id, createdPhrases);
                }
              } else if (!(unit === 'palabra' && unsplitFull)) {
                // Una toma de palabras sin cortar no sirve para unir: esas palabras quedan para regrabar.
                c3.cloneConfig = c3.cloneConfig || {};
                c3.cloneConfig.usedPhrases = markClonePhrasesUsed(c3.cloneConfig.usedPhrases || [], toMark);
                c3.cloneConfig.updatedAt = new Date().toISOString();
              }
              addAdminNotification(db3, {
                clientId: c3.id,
                clientName: c3.businessName,
                type: 'mi_clon',
                message: unsplitFull
                  ? `🧬 ${c3.businessName}: toma de MI clon guardada entera (no se detectaron pausas para cortar); las ${toMark.length} frases se marcaron como creadas.`
                  : `🧬 ${c3.businessName}: ${savedClips} clip(s) de MI clon listos y frases marcadas como creadas.`
              });
              saveAgencyDB(db3);
            }
            appendLog(key, unsplitFull
              ? `✅ Toma de MI clon guardada entera (sin pausas detectadas) y ${toMark.length} frases marcadas como creadas.`
              : `✅ ${savedClips} clip(s) de MI clon guardados y frases marcadas como creadas.`);
          } else {
            appendLog(key, '⚠️ No se pudo guardar ningún clip de MI clon; no se marcaron frases como creadas.');
          }
        } else if (code === 3) {
          // Límite de videos de Gemini: vale para toda la cuenta por un rato (charlas y Avatar diario).
          try { markAvatarLimitToday(client.id, { today: localDay(new Date()), source: 'charla' }); } catch {}
          appendLog(key, '🛑 Gemini avisó el límite de videos: no se piden más tomas por un rato.');
        } else if (code === 2) {
          const d3 = readAgencyDB();
          const c3 = (d3.clients || []).find(c => c.id === client.id);
          if (c3) {
            addAdminNotification(d3, {
              clientId: c3.id,
              clientName: c3.businessName,
              type: 'mi_clon',
              message: `🔐 ${c3.businessName}: iniciá sesión en gemini.google.com en su perfil "${chromeProfile}" (pestaña abierta) y volvé a generar en MI clon.`
            });
            saveAgencyDB(d3);
          }
        }
        const p = activeProcesses.get(key);
        if (p) p.status = savedClips > 0 ? 'completed' : 'error';
        if (!savedClips) {
          // Mostrar el motivo real que dejó el bot (Chrome sin conectar, límite, rechazo) en vez de solo el código.
          const lastReason = (activeProcesses.get(key)?.logs || []).slice().reverse()
            .map(l => String(l).replace(/^\[[^\]]*\]\s*/, '').replace(/^ERR:\s*/, ''))
            .find(l => /^(❌|🛑|⏸|⚠️)/.test(l) && !/no se marcaron frases/.test(l)) || '';
          doneError = code === 2
            ? 'Gemini pide iniciar sesión en el perfil de Chrome del cliente.'
            : code === 3 ? 'Gemini avisó el límite de videos (se restablece en un rato). Tocá «Crear charla» más tarde: lo ya grabado queda guardado.'
            : `La toma no llegó a guardarse (código ${code})${lastReason ? `: ${lastReason.replace(/^(❌|🛑|⏸|⚠️)\s*(Gemini Avatar Bot:\s*)?/, '').slice(0, 300)}` : '.'}`;
        }
      } catch (err) {
        appendLog(key, `⚠️ Error procesando clips de MI clon: ${err.message}`);
        const p = activeProcesses.get(key);
        if (p) p.status = 'error';
        doneError = err.message;
      } finally {
        releaseEarly();
        onDone({ savedClips, error: doneError });
      }
    });

    return { status: 200, body: {
      success: true,
      started: true,
      phrases: freshPhrases,
      phrasesCount: freshPhrases.length,
      account: account.label,
      message: `🧬 MI clon iniciado: generando ${freshPhrases.length} frase(s) nueva(s) con la foto del Avatar desde ${account.label}.`
    } };
  }
  return { cloneGenerateHandler, startCloneGeneration };
}
