// Avatar: ganchos, configuración y generación de tomas del avatar
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { splitAvatarVideo } from '../avatar-split.mjs';
import { normalizeLooks, findLook, WHITE_LOOK_ID, ensureFixedLook, ensureLookForPhoto } from '../avatar-looks.mjs';
import { normalizeFixedOutfit } from '../avatar-scenes.mjs';
import {
  avatarScenariosFor, AVATAR_AUTO_LOCATIONS, buildSilentPresencePrompt, pickAvatarScene, findCloserByPhrase
} from '../avatar-scenes.mjs';
import {
  readAgencyDB, uploadBase64ToCloudinary, addAdminNotification, saveAgencyDB, sanitizeClientForPublic,
  CLIENT_UPLOADS_DIR, DATA_DIR, saveRawClientUploadFile, saveClientUploadFile
} from '../agency-manager.mjs';
import * as avatarDaily from '../avatar-daily-runner.mjs';
import * as avatarPhrases from '../avatar-phrase-memory.mjs';
import {
  normalizeAvatarNiche, getHooksForNiche, AVATAR_FOCUS, AVATAR_HOOKS_BY_NICHE, AVATAR_VOICE_STYLES,
  AVATAR_LANGUAGES, normalizeAvatarVoice, normalizeAvatarLanguage, markAvatarHooksUsed, buildAvatarVideoPrompt,
  isUniversalAvatarHook
} from '../avatar-hooks.mjs';
import { avatarPhraseFunction } from '../avatar-phrase-kit.mjs';
import { pickBalancedBatch, formatTakeSummary, roleEsToAvatarRole, classifyAvatarPhraseRole } from '../avatar-balance.mjs';
import { ensureClientAvatarPhoto, loadImageBufferFromRef } from '../default-avatar.mjs';

export function mountAvatarRoutes(app, deps) {
  const {
    getClientTokenFromReq, __dirname, activeBrowsers, activeProcesses, registerAdminClientUpload, appendLog
  } = deps;

  // ── AVATAR REAL (videos gancho de 3s con Gemini) ──────────────────────────
  app.get('/api/agency/avatar-hooks', (req, res) => {
    const niche = String(req.query.niche || 'general');
    const normalized = normalizeAvatarNiche(niche);
    // Escenarios del rubro y de estilo de vida para el selector de lugar (con el prompt ya armado para verlo)
    const sc = avatarScenariosFor(normalized);
    const slim = s => ({ id: s.id, label: s.label, prompt: s.prompt, walk: !!s.walk });
    res.json({
      success: true,
      niche: normalized,
      hooks: getHooksForNiche(normalized),
      scenarios: { rubro: sc.own.map(slim), vida: sc.life.map(slim), libertad: sc.libertad, autos: AVATAR_AUTO_LOCATIONS },
      focus: Object.fromEntries(Object.entries(AVATAR_FOCUS).map(([k, v]) => [k, v.label])),
      niches: Object.keys(AVATAR_HOOKS_BY_NICHE),
      voiceStyles: Object.fromEntries(Object.entries(AVATAR_VOICE_STYLES).map(([k, v]) => [k, v.label])),
      languages: Object.fromEntries(Object.entries(AVATAR_LANGUAGES).map(([k, v]) => [k, v.label]))
    });
  });

  // Foto nueva del Avatar: a Cloudinary si anda; si la cuenta está bloqueada («action is disabled»), queda en esta PC.
  async function storeAvatarPhoto(client, dataUrl) {
    const up = await uploadBase64ToCloudinary(dataUrl, `avatar-${client.id}.jpg`, 'image');
    if (up?.url) return up.url;
    try {
      const ext = /^data:image\/png/i.test(dataUrl) ? 'png' : /^data:image\/webp/i.test(dataUrl) ? 'webp' : 'jpg';
      return saveClientUploadFile(client.id, `avatar-${Date.now()}.${ext}`, dataUrl).url;
    } catch (err) {
      console.warn('[Avatar] No se pudo guardar la foto en disco:', err.message);
      return '';
    }
  }

  function applyAvatarConfigPatch(client, body = {}) {
    const cur = client.avatarConfig || {};
    const nextNiche = body.niche !== undefined ? normalizeAvatarNiche(body.niche) : (cur.niche || normalizeAvatarNiche(client.niche || ''));
    const nextHooks = Array.isArray(body.customHooks)
      // Ganchos propios del cliente (se suman a los 160+ del nicho, no los reemplazan)
      ? body.customHooks.map(h => String(h || '').trim().slice(0, 120)).filter(Boolean).slice(0, 100)
      : (Array.isArray(cur.customHooks) ? cur.customHooks : []);
    const nextPhotoUrl = body.photoUrl !== undefined ? String(body.photoUrl || '').trim() : (cur.photoUrl || '');
    const replacedWithCustomPhoto = Boolean(body.photoUrl !== undefined && nextPhotoUrl && nextPhotoUrl !== (cur.photoUrl || '') && body.isDefaultAvatar !== true);
    client.avatarConfig = {
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : (cur.enabled !== false),
      photoUrl: nextPhotoUrl,
      isDefaultAvatar: body.isDefaultAvatar !== undefined ? Boolean(body.isDefaultAvatar) : (replacedWithCustomPhoto ? false : Boolean(cur.isDefaultAvatar)),
      defaultAvatarGeneratedAt: replacedWithCustomPhoto ? '' : (cur.defaultAvatarGeneratedAt || ''),
      defaultAvatarModel: replacedWithCustomPhoto ? '' : (cur.defaultAvatarModel || ''),
      photoCheck: replacedWithCustomPhoto ? null : (cur.photoCheck || null),
      profilePicCheck: cur.profilePicCheck || null,
      niche: nextNiche,
      customHooks: nextHooks,
      style: body.style !== undefined ? String(body.style || '').trim().slice(0, 240) : (cur.style || ''),
      voiceStyle: normalizeAvatarVoice(body.voiceStyle !== undefined ? body.voiceStyle : cur.voiceStyle),
      language: normalizeAvatarLanguage(body.language !== undefined ? body.language : cur.language),
      requested: body.requested !== undefined ? Boolean(body.requested) : Boolean(cur.requested),
      // Fijar vestimenta solo si se activa para este cliente (apagado por defecto: mantiene la ropa de su foto).
      forceWhiteShirt: body.forceWhiteShirt !== undefined ? Boolean(body.forceWhiteShirt) : Boolean(cur.forceWhiteShirt),
      // Prenda fija («saco negro», «camisa celeste»…); vacía = remera blanca lisa.
      fixedOutfit: normalizeFixedOutfit(body.fixedOutfit !== undefined ? body.fixedOutfit : cur.fixedOutfit),
      // Ganchos que ya salieron en un video de Gemini: no se vuelven a pedir
      usedHooks: Array.isArray(body.usedHooks)
        ? markAvatarHooksUsed([], body.usedHooks)
        : (Array.isArray(cur.usedHooks) ? cur.usedHooks : []),
      // Looks (vestuarios): se conservan siempre al cambiar la config.
      looks: normalizeLooks(cur.looks, cur.replacementPhotoUrls),
      ...(Array.isArray(cur.replacementPhotoUrls) ? { replacementPhotoUrls: cur.replacementPhotoUrls } : {}),
      currentLookId: String(cur.currentLookId || ''),
      updatedAt: new Date().toISOString()
    };
    return client.avatarConfig;
  }

  app.put('/api/agency/client/avatar-config', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const body = { ...(req.body || {}) };
    const prevPhoto = String(client.avatarConfig?.photoUrl || '').trim();
    if (body.photoDataUrl && String(body.photoDataUrl).startsWith('data:image/')) {
      body.photoUrl = await storeAvatarPhoto(client, body.photoDataUrl);
      if (!body.photoUrl) return res.status(500).json({ success: false, error: 'No se pudo guardar la foto. Probá de nuevo.' });
    }
    const nextPhoto = body.photoUrl !== undefined ? String(body.photoUrl || '').trim() : prevPhoto;
    const photoChanged = Boolean(nextPhoto && nextPhoto !== prevPhoto);
    if (photoChanged) {
      if (body.enabled === undefined) body.enabled = true;
      if (body.requested === undefined) body.requested = true;
    }
    const avatarConfig = applyAvatarConfigPatch(client, body);
    if (photoChanged) {
      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'avatar_updated',
        message: prevPhoto
          ? `🧑 ${client.businessName} (@${client.igHandle}) cambió su foto de Avatar Real. Ya quedó configurada automáticamente.`
          : `🧑 ${client.businessName} (@${client.igHandle}) cargó su foto de Avatar Real. Ya quedó configurada automáticamente.`
      });
    } else if (body.notifyRequest === true && avatarConfig.photoUrl) {
      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'avatar_updated',
        message: `🧑 ${client.businessName} (@${client.igHandle}) avisó que quiere videos de Avatar Real (su foto ya está configurada automáticamente).`
      });
    }
    saveAgencyDB(db);
    res.json({ success: true, avatarConfig, photoChanged, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/avatar-config', async (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const body = { ...(req.body || {}) };
    if (body.photoDataUrl && String(body.photoDataUrl).startsWith('data:image/')) {
      body.photoUrl = await storeAvatarPhoto(client, body.photoDataUrl);
      if (!body.photoUrl) return res.status(500).json({ success: false, error: 'No se pudo guardar la foto. Probá de nuevo.' });
    }
    const avatarConfig = applyAvatarConfigPatch(client, body);
    saveAgencyDB(db);
    res.json({ success: true, avatarConfig, client: sanitizeClientForPublic(client) });
  });

  // Lo usa la ruta directa del puente y también la cola remota (`avatar_generate`):
  // desde Vercel sin puente visible el botón daba «Failed to fetch».
  app.post('/api/agency/admin/clients/:id/avatar/generate', avatarGenerateHandler);
  async function avatarGenerateHandler(req, res) {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const b = req.body || {};
    // «Agregar videos a este look»: usa la foto del look (la de siempre si no se pide uno).
    const askedLook = b.lookId ? findLook(client, String(b.lookId)) : null;
    if (b.lookId && !askedLook) return res.status(404).json({ success: false, error: 'Ese look ya no existe.' });
    // Un look viejo (otra ropa) usa su propia foto y mantiene esa ropa.
    // Remera blanca solo si el cliente la tiene fijada (forceWhiteShirt); si no, mantiene la ropa de la foto.
    // Un look de prenda fija («Remera blanca», «look_fijo_…») pide esa prenda; los demás looks mantienen la ropa de su foto.
    const askedFixedLook = Boolean(askedLook && (askedLook.id === WHITE_LOOK_ID || askedLook.id.startsWith('look_fijo_')));
    const forceWhiteShirt = askedFixedLook || (b.forceWhiteShirt !== undefined ? Boolean(b.forceWhiteShirt) : Boolean(client.avatarConfig?.forceWhiteShirt));
    const fixedOutfit = askedFixedLook
      ? (askedLook.id === WHITE_LOOK_ID ? '' : askedLook.name)
      : normalizeFixedOutfit(b.fixedOutfit !== undefined ? b.fixedOutfit : client.avatarConfig?.fixedOutfit);
    const keepPhoto = Boolean(b.keepPhoto);
    const askedKeepOutfit = Boolean(askedLook && !askedFixedLook);
    const keepOutfit = askedKeepOutfit || keepPhoto || !forceWhiteShirt;
    if (askedKeepOutfit && !askedLook.photoUrl) return res.status(400).json({ success: false, error: 'Ese look no tiene foto para generar. Tocá «Ordenar looks» para que tome una portada.' });
    const ensured = await ensureClientAvatarPhoto({
      client,
      explicitPhotoUrl: askedKeepOutfit ? askedLook.photoUrl : (b.photoUrl || ''),
      clientUploadsDir: CLIENT_UPLOADS_DIR,
      mediaDir: path.join(__dirname, 'media'),
    });
    if (ensured.clientChanged) saveAgencyDB(db);
    if (!ensured.ok || !ensured.photoUrl) {
      // photoMissing: el avatar diario pausa la cuenta en vez de contarlo como falla
      return res.status(400).json({ success: false, photoMissing: true, error: ensured.error || 'El cliente no tiene una foto suya para el Avatar: no se hace el video.' });
    }
    const photoUrl = ensured.photoUrl;
    const lookId = askedKeepOutfit ? askedLook.id : (forceWhiteShirt ? ensureFixedLook(client, fixedOutfit) : ensureLookForPhoto(client, photoUrl));
    saveAgencyDB(db);
    // Gemini corre siempre en el perfil real de Chrome del propio cliente (KS-<usuario>), nunca en el navegador bot:
    // así su sesión de Google y su historial en Gemini quedan guardados y lo va conociendo.
    const igAccount = String(client.igHandle || '').replace(/^@/, '').trim();
    if (!igAccount) {
      return res.status(409).json({ success: false, error: 'El cliente no tiene @usuario de Instagram: lo necesito para abrir su perfil de Chrome (KS-usuario).' });
    }
    const { chromeProfileNameFor } = await import('../chrome-profiles.mjs');
    const chromeProfile = client.chromeProfile?.name || chromeProfileNameFor(client);
    const account = { ownerId: client.id, label: `Chrome ${chromeProfile}` };
    if (activeBrowsers.has(account.ownerId)) {
      return res.status(409).json({ success: false, error: 'El perfil de Chrome de este cliente está ocupado con otro bot. Probá en unos minutos.' });
    }

    const niche = normalizeAvatarNiche(b.niche || client.avatarConfig?.niche || client.niche || '');
    // kind: 'silent' | 'balanced' | 'connectors' | 'closers' | 'hooks'
    const silentMode = b.kind === 'silent';
    const rawKind = String(b.kind || '').trim().toLowerCase();
    const hasCustomHooksArg = Array.isArray(b.hooks) && b.hooks.length > 0;
    const effectiveKind = ['balanced', 'connectors', 'closers', 'hooks'].includes(rawKind)
      ? rawKind
      : (hasCustomHooksArg ? 'hooks' : 'balanced');
    // Un video por pedido salvo que se pida más: cada video (~10 s) trae 3 frases con pausas para cortarlas.
    const maxVideos = silentMode ? 1 : Math.max(1, Math.min(5, Number(b.maxVideos) || 1));
    // Frases ya grabadas: unión de la base, la memoria propia y la carpeta Avatar (la lista de la base se pisaba)
    avatarPhrases.applyDurableUsedHooks(client);
    const usedHooks = Array.isArray(client.avatarConfig?.usedHooks) ? client.avatarConfig.usedHooks : [];
    const batch = silentMode
      ? null
      : pickBalancedBatch(client, {
          lookId,
          niche,
          focus: String(b.focus || ''),
          customHooks: hasCustomHooksArg ? b.hooks.map(h => String(h || '').trim()).filter(Boolean) : null,
          maxVideos,
          kind: effectiveKind
        });
    const freshHooks = silentMode ? [] : (batch?.pickedPhrases || []);
    const recycled = Boolean(batch?.recycled);
    if (!silentMode && !freshHooks.length) {
      return res.status(409).json({ success: false, error: 'No quedan frases para el avatar: agregá ganchos nuevos en la carpeta Avatar.' });
    }
    // Cada video con otro encuadre, lugar y estilo (lo elegido en el panel o, en automático, rota según
    // cuántos videos ya se hicieron) para que el material no salga siempre igual.
    const videosDone = Math.floor(usedHooks.length / 3);
    const hooks = silentMode
      ? [{
        hook: 'Presencia silenciosa 10 s',
        phrases: [],
        roles: [],
        angle: b.angle || '',
        location: keepPhoto ? 'foto' : (b.location || ''),
        mood: b.mood || '',
        position: b.position === 'top' ? 'top' : b.position === 'center' ? 'center' : 'bottom',
        prompt: buildSilentPresencePrompt({
          angle: b.angle || '',
          language: b.language || client.avatarConfig?.language || 'es-AR',
          look: 'avatar',
          keepPhoto,
          keepOutfit,
          outfit: fixedOutfit,
          position: b.position === 'top' ? 'top' : b.position === 'center' ? 'center' : 'bottom'
        })
      }]
      : (batch?.groups || []).slice(0, maxVideos).map((g, gi) => {
        const scene = pickAvatarScene(videosDone + gi, { angle: b.angle, location: b.location, mood: b.mood, niche });
        return {
          hook: g.phrases.join(' | '),
          phrases: g.phrases,
          roles: g.roles,
          angle: scene.angle.id,
          location: keepPhoto ? 'foto' : scene.location.id,
          mood: scene.mood.id,
          prompt: buildAvatarVideoPrompt({
            angle: scene.angle,
            location: keepPhoto ? '' : scene.location,
            mood: scene.mood,
            closers: g.closers,
            roles: g.roles,
            hooks: g.phrases,
            businessName: client.businessName || client.name || '',
            niche,
            style: b.style || client.avatarConfig?.style || '',
            voiceStyle: b.voiceStyle || client.avatarConfig?.voiceStyle,
            language: b.language || client.avatarConfig?.language,
            voiceSeed: client.id,
            outfit: fixedOutfit,
            keepOutfit,
            keepPhoto
          })
        };
      });

    const outDir = path.join(DATA_DIR, 'avatar-tmp', client.id);
    fs.mkdirSync(outDir, { recursive: true });
    const photoPath = path.join(outDir, `ref-${Date.now().toString(36)}.jpg`);
    // Reservar el perfil antes de bajar la foto (hasta 15 s): si no, ganchos + cierres lanzaban dos bots al mismo Chrome.
    if (activeBrowsers.has(account.ownerId)) {
      return res.status(409).json({ success: false, error: 'El perfil de Chrome de este cliente está ocupado con otro bot. Probá en unos minutos.' });
    }
    activeBrowsers.set(account.ownerId, { status: 'gemini_avatar', startedAt: new Date().toISOString() });
    try {
      const refOpts = { clientUploadsDir: CLIENT_UPLOADS_DIR, mediaDir: path.join(__dirname, 'media') };
      let loaded = await loadImageBufferFromRef(photoUrl, refOpts);
      if (!loaded.ok) throw new Error(loaded.error || 'No se pudo leer la foto');
      fs.writeFileSync(photoPath, loaded.buffer);
    } catch (err) {
      activeBrowsers.delete(account.ownerId);
      return res.status(400).json({ success: false, error: `No se pudo descargar la foto del avatar: ${err.message}` });
    }

    const jobFile = path.join(DATA_DIR, `avatar-job-${Date.now().toString(36)}.json`);
    try {
      fs.writeFileSync(jobFile, JSON.stringify({
        outDir,
        photoPath,
        clientName: client.businessName || client.igHandle || '',
        niche,
        pauseMinSec: 15,
        pauseMaxSec: 30,
        hooks
      }));
    } catch (err) {
      activeBrowsers.delete(account.ownerId);
      return res.status(500).json({ success: false, error: `No se pudo preparar el trabajo del avatar: ${err.message}` });
    }

    activeBrowsers.set(account.ownerId, { status: 'gemini_avatar', startedAt: new Date().toISOString() });
    const key = `${client.id}:gemini_avatar`;
    activeProcesses.set(key, {
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: silentMode
        ? [`🧑 Bot Gemini Avatar (presencia silenciosa 10 s) para ${client.businessName} (perfil ${account.label})...`]
        : [
          `🧑 Bot Gemini Avatar para ${client.businessName} (${hooks.length} video/s · ${formatTakeSummary(batch.plannedCounts)}, perfil ${account.label})...`,
          `📝 Frases: ${hooks.map(h => h.hook).join(' / ')}`,
          ...(recycled ? ['⚠️ No alcanzaban frases sin usar en algún rol: se reusa alguna vieja.'] : [])
        ]
    });

    const args = [
      path.join(__dirname, 'gemini-avatar-bot.mjs'),
      `--job=${jobFile}`,
      `--account=${igAccount}`
    ];
    const child = spawn('node', args, { cwd: __dirname, env: process.env });
    const proc = activeProcesses.get(key);
    if (proc) proc.pid = child.pid;
    let got = 0;
    let buf = '';
    const onLine = async (line) => {
      const v = line.match(/^VIDEO:(\{.*\})$/);
      if (v) {
        try {
          const info = JSON.parse(v[1]);
          // Un clip por frase (cortado en las pausas); en silentMode o si no hizo pausas, va el video entero
          const phrases = silentMode ? [] : String(info.hook || '').split(' | ').map(s => s.trim()).filter(Boolean);
          const parts = silentMode ? [] : await splitAvatarVideo(info.file, phrases).catch(() => []);
          const sourceId = `avsrc_${Date.now().toString(36)}`;
          const pieces = parts.length
            ? parts.map(p => ({ file: p.file, phrase: p.phrase, index: p.index }))
            : [{ file: info.file, phrase: '', index: -1 }];
          for (const piece of pieces) {
            await new Promise(r => setTimeout(r, 5)); // ids up_<ms> distintos para cada clip
            const buffer = fs.readFileSync(piece.file);
            let finalUrl = '';
            let provider = 'gemini-avatar';
            try {
              const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), path.basename(piece.file), 'video');
              if (cld?.url) { finalUrl = cld.url; provider = 'cloudinary'; }
            } catch {}
            const fresh = readAgencyDB();
            const fc = (fresh.clients || []).find(c => c.id === client.id);
            if (!fc) break;
            const savedFile = saveRawClientUploadFile(fc.id, path.basename(piece.file), buffer);
            if (!finalUrl) finalUrl = savedFile.url;
            const result = registerAdminClientUpload({
              db: fresh,
              client: fc,
              finalUrl,
              filename: savedFile.filename,
              isVideo: true,
              notes: silentMode
                ? 'Presencia silenciosa 10 s (reutilizable)'
                : (piece.index >= 0 && piece.phrase
                    ? `Avatar frase ${piece.index + 1}/${pieces.length}: ${piece.phrase}`
                    : `Avatar sin cortar: ${info.hook}`).slice(0, 480),
              processingMode: 'edit',
              targetFormat: 'reel',
              groupId: 'folder_avatar',
              groupName: 'Avatar',
              sizeBytes: savedFile.sizeBytes,
              provider,
              autoCreateReel: false
            });
            const db2 = readAgencyDB();
            const c2 = (db2.clients || []).find(c => c.id === client.id);
            const up = (c2?.uploads || []).find(u => u.id === result.upload.id);
            if (up) {
              up.category = 'avatar';
              up.avatarLookId = lookId;
              up.aiGenerated = true;
              up.avatarPrompt = String(info.prompt || '').slice(0, 600);
              const jobHook = hooks.find(h => h.hook === info.hook);
              if (jobHook?.angle) up.avatarAngle = jobHook.angle;
              if (silentMode) {
                up.avatarRole = 'silent';
                up.reusable = true;
                up.isAvatarHook = false;
                up.sharedWardrobe = Boolean(forceWhiteShirt && !keepPhoto && !askedKeepOutfit);
                up.durationSec = 10;
                if (jobHook?.location) up.avatarLocation = jobHook.location;
                if (jobHook?.mood) up.avatarMood = jobHook.mood;
                if (jobHook?.position) up.avatarSilentPosition = jobHook.position;
              } else {
                up.isAvatarHook = true;
                up.avatarHook = String(piece.phrase || info.hook || '').slice(0, 200);
                if (jobHook?.location) up.avatarLocation = jobHook.location;
                if (jobHook?.mood) up.avatarMood = jobHook.mood;
                if (jobHook?.position) up.avatarSilentPosition = jobHook.position;
                if (piece.index < 0) {
                  up.avatarRole = 'unsplit';
                  up.avatarUnsplit = true;
                  up.avatarSourceId = sourceId;
                  up.avatarPhraseCount = phrases.length || null;
                } else {
                  const pieceRole = jobHook?.roles?.[piece.index]
                    || roleEsToAvatarRole(classifyAvatarPhraseRole(piece.phrase, niche));
                  up.avatarRole = pieceRole;
                  if (pieceRole === 'closer') {
                    const closer = findCloserByPhrase(piece.phrase);
                    up.avatarCloser = closer?.id || avatarPhraseFunction(piece.phrase, niche) || 'closer';
                    if (closer?.gesture) up.avatarCloserGesture = closer.gesture;
                  }
                  if (piece.phrase) {
                    // Clip de una sola frase: la Fábrica no lo vuelve a cortar y sabe qué dice
                    up.avatarPhrase = piece.phrase.slice(0, 200);
                    up.avatarPhraseIndex = piece.index;
                    up.avatarPhraseCount = pieces.length;
                    up.avatarSourceId = sourceId;
                    up.avatarUniversal = isUniversalAvatarHook(piece.phrase);
                  }
                }
              }
              saveAgencyDB(db2);
            }
            if (piece.file !== info.file) { try { fs.unlinkSync(piece.file); } catch {} }
          }
          try { fs.unlinkSync(info.file); } catch {}
          // Ganchos de este video → usados solo cuando se cortó en clips reales; en modo silencioso o sin cortar no se marcan
          if (!silentMode && parts.length > 0) {
            try {
              const db3 = readAgencyDB();
              const c3 = (db3.clients || []).find(c => c.id === client.id);
              if (c3) {
                c3.avatarConfig = c3.avatarConfig || {};
                c3.avatarConfig.usedHooks = markAvatarHooksUsed(c3.avatarConfig.usedHooks || [], phrases.length ? phrases : [info.hook]);
                avatarPhrases.recordUsedAvatarPhrases(client.id, phrases.length ? phrases : [info.hook]);
                saveAgencyDB(db3);
              }
            } catch {}
          }
          got++;
          appendLog(key, silentMode
            ? `⬇️ Avatar presencia silenciosa guardado en carpeta Avatar (reutilizable).`
            : parts.length
            ? `⬇️ Avatar ${got}/${hooks.length} cortado en ${parts.length} clips (uno por frase) en carpeta Avatar.`
            : `⬇️ Avatar ${got}/${hooks.length} guardado entero en carpeta Avatar (no encontré las pausas para cortarlo).`);
        } catch (e) {
          appendLog(key, `⚠️ No se pudo guardar un video Avatar: ${e.message}`);
        }
        return;
      }
      appendLog(key, line);
    };
    child.stdout.on('data', d => { buf += d.toString(); const lines = buf.split('\n'); buf = lines.pop() || ''; lines.map(l => l.trim()).filter(Boolean).forEach(onLine); });
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', code => {
      activeBrowsers.delete(account.ownerId);
      try { fs.unlinkSync(jobFile); } catch {}
      try { fs.unlinkSync(photoPath); } catch {}
      const p = activeProcesses.get(key);
      if (p) p.status = code === 0 || code === 3 ? 'completed' : 'error';
      // Avatar diario: la tanda cuenta solo si entregó videos (si no, se reintenta con espera)
      const dailyStartDay = avatarDaily.dailyRuns.get(client.id);
      if (dailyStartDay) {
        avatarDaily.dailyRuns.delete(client.id);
        avatarDaily.recordAvatarEnd(client.id, { got, code, today: dailyStartDay, error: String(p?.logs?.at?.(-1) || '').slice(0, 200) });
      }
      const d3 = readAgencyDB();
      const c3 = (d3.clients || []).find(c => c.id === client.id);
      if (c3) {
        addAdminNotification(d3, {
          clientId: c3.id,
          clientName: c3.businessName,
          type: 'gemini_avatar',
          message: code === 2
            ? `🔐 ${c3.businessName}: iniciá sesión en gemini.google.com con la cuenta de Google del cliente en su perfil de Chrome "${chromeProfile}" (dejé la pestaña abierta) y volvé a generar los Avatares.`
            : `🧑 ${c3.businessName}: ${got} video(s) Avatar de ~10 s (3 frases para cortar) generados y guardados en la carpeta Avatar.`
        });
        saveAgencyDB(d3);
      }
    });

    const startMessage = silentMode
      ? `🤫 Bot de Gemini iniciado: grabando presencia silenciosa de 10 s para ${client.businessName}.`
      : effectiveKind === 'balanced'
      ? `⚖️ Tanda equilibrada en marcha: ${formatTakeSummary(batch.plannedCounts)} (look actual: ${batch.currentCounts.gancho} ganchos · ${batch.currentCounts.conector} conectores · ${batch.currentCounts.cierre} cierres)`
      : effectiveKind === 'connectors'
      ? `🔗 Bot de Gemini iniciado: generando ${formatTakeSummary(batch.plannedCounts)} para ${client.businessName}.`
      : effectiveKind === 'closers'
      ? `👋 Bot de Gemini iniciado: generando ${formatTakeSummary(batch.plannedCounts)} para ${client.businessName}.`
      : `🪝 Bot de Gemini iniciado: generando ${formatTakeSummary(batch.plannedCounts)} para ${client.businessName}.`;
    res.json({
      success: true,
      started: true,
      kind: silentMode ? 'silent' : effectiveKind,
      hooksCount: hooks.length,
      ...(batch ? { plannedCounts: batch.plannedCounts, currentCounts: batch.currentCounts } : {}),
      account: account.label,
      message: startMessage
    });
  }
  return { avatarGenerateHandler };
}
