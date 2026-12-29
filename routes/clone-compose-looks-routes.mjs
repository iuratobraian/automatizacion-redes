// Clon: composición de subidas y clasificación de looks del avatar
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { normalizeCloneJoinMode, joinCloneClipFiles } from '../clone-video.mjs';
import { isAvatarTalkClip, clipPhraseText, migrateLegacyCloneUploads } from '../clone-talks.mjs';
import {
  WHITE_LOOK_ID, takeKeyOf, normalizeLooks, isAvatarFolderVideo, classifyClientLooks, ensureWhiteLook,
  findLook
} from '../avatar-looks.mjs';
import {
  readAgencyDB, DATA_DIR, CLIENT_UPLOADS_DIR, uploadBase64ToCloudinary, saveRawClientUploadFile, saveAgencyDB
} from '../agency-manager.mjs';

export function mountCloneComposeLooksRoutes(app, deps) {
  const {
    MEDIA_PROXY_HOSTS, geminiKey, registerAdminClientUpload
  } = deps;

  app.post('/api/agency/admin/clients/:id/clone/compose', async (req, res) => {
    const r = await composeCloneUploads(req.params.id, req.body || {});
    res.status(r.status).json(r.body);
  });

  /**
   * Une clips de MI clon (en el orden de `uploadIds`; pueden repetirse, ej. el mismo conector dos veces)
   * en un video completo. `b.talkId`/`b.title` lo dejan asociado a una charla larga. Devuelve { status, body }.
   */
  async function composeCloneUploads(clientId, b = {}) {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return { status: 404, body: { success: false, error: 'Cliente no encontrado' } };

    // 130: un texto de MI clon llega a 120 palabras.
    const uploadIds = (Array.isArray(b.uploadIds) ? b.uploadIds : []).map(id => String(id || '').trim()).filter(Boolean).slice(0, 130);
    if (new Set(uploadIds).size < 2) {
      return { status: 400, body: { success: false, error: 'Elegí al menos 2 clips distintos de MI clon para unir en un video completo.' } };
    }
    const joinMode = normalizeCloneJoinMode(b.joinMode || client.cloneConfig?.joinMode || 'dinamico');
    const isAvatarClip = (u) => Boolean(isAvatarTalkClip(u) || ((u.isAvatarHook || u.category === 'avatar' || u.groupId === 'folder_avatar') && !u.cloneLegacy && u.cloneType !== 'complete'));
    const selected = uploadIds
      .map(id => (client.uploads || []).find(u => u.id === id && u.status !== 'trashed' && u.cloneType !== 'complete' && (u.groupId === 'folder_mi_clon' || u.category === 'mi_clon' || u.isCloneVideo || isAvatarClip(u))))
      .filter(Boolean);
    // El video unido va a la carpeta Avatar si es de una charla del Avatar o si todos sus clips son del Avatar.
    // Cada video sale de un solo grupo: Avatar/compartidos (remera blanca), clips viejos del clon o palabras sueltas sin remera unificada.
    const isSharedClip = (u) => Boolean(isAvatarClip(u) || (u.sharedWardrobe === true && !u.cloneLegacy));
    const groupOf = (u) => (isSharedClip(u) ? 'shared' : u.cloneLegacy ? 'legacy' : 'palabra');
    if (new Set(selected.map(groupOf)).size > 1) {
      return { status: 400, body: { success: false, error: 'No mezcles clips del Avatar/remera blanca, clips viejos del clon y palabras sueltas viejas en un mismo video: elegí de un solo grupo.' } };
    }
    // Y de un solo look (misma ropa). «Sin look» cuenta como grupo aparte: no se une con clips de un look.
    // (Los clips de charla del Avatar sin look y los clips nuevos con sharedWardrobe salieron con remera blanca.)
    const lookKeyOf = (u) => u.avatarLookId || ((isAvatarTalkClip(u) || (u.sharedWardrobe === true && !u.cloneLegacy)) ? WHITE_LOOK_ID : '');
    if (new Set(selected.map(lookKeyOf)).size > 1) {
      return { status: 400, body: { success: false, error: 'No mezcles looks: elegí clips con la misma ropa.' } };
    }
    const avatarLook = selected.every(isAvatarClip);
    const sharedLook = !avatarLook && selected.every(isSharedClip);
    // Clips viejos de MI clon (frases, ya en la carpeta Avatar): el video unido también va a Avatar, marcado viejo.
    const legacy = !avatarLook && !sharedLook && selected.every(u => u.cloneLegacy);
    const toAvatar = avatarLook || legacy;
    if (new Set(selected.map(u => u.id)).size < 2) {
      return { status: 400, body: { success: false, error: 'No encontré suficientes clips individuales válidos de MI clon para unir.' } };
    }

    const tmpDir = path.join(DATA_DIR, 'mi-clon-compose', `${client.id}-${Date.now().toString(36)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      const clientDir = path.resolve(CLIENT_UPLOADS_DIR, client.id);
      const clipFiles = [];
      for (let i = 0; i < selected.length; i++) {
        const u = selected[i];
        let file = '';
        if (u.filename) {
          const candidate = path.resolve(clientDir, path.basename(String(u.filename)));
          if (candidate.startsWith(clientDir + path.sep) && fs.existsSync(candidate)) {
            file = candidate;
          }
        }
        if (!file && /^https?:\/\//i.test(u.url || '')) {
          let parsedUrl;
          try { parsedUrl = new URL(u.url); } catch { throw new Error('URL de clip inválida.'); }
          if (!MEDIA_PROXY_HOSTS.test(parsedUrl.hostname)) {
            throw new Error(`Host no permitido para descargar clip (${parsedUrl.hostname}).`);
          }
          const r = await fetch(parsedUrl.toString(), { signal: AbortSignal.timeout(60_000) });
          if (!r.ok) throw new Error(`No pude descargar uno de los clips (HTTP ${r.status}).`);
          const ctype = String(r.headers.get('content-type') || '').toLowerCase();
          if (ctype && !ctype.startsWith('video/') && !ctype.startsWith('application/octet-stream')) {
            throw new Error(`Tipo de archivo inválido para clip (${ctype}).`);
          }
          const MAX_COMPOSE_BYTES = 80 * 1024 * 1024;
          const cl = Number(r.headers.get('content-length') || 0);
          if (cl > MAX_COMPOSE_BYTES) throw new Error('Uno de los clips excede 80 MB.');
          const clipBuf = Buffer.from(await r.arrayBuffer());
          if (clipBuf.length > MAX_COMPOSE_BYTES) throw new Error('Uno de los clips excede 80 MB.');
          const dl = path.join(tmpDir, `in-${i}.mp4`);
          fs.writeFileSync(dl, clipBuf);
          file = dl;
        }
        if (!file) throw new Error(`No encontré el archivo de uno de los clips (${u.clonePhrase || u.id}).`);
        clipFiles.push(file);
      }

      const outFile = path.join(tmpDir, `mi-clon-completo-${Date.now().toString(36)}.mp4`);
      const joined = await joinCloneClipFiles({
        clipFiles,
        outFile,
        joinMode,
        workDir: path.join(tmpDir, 'work'),
        apiKey: geminiKey(),
        takeKeys: selected.map(u => takeKeyOf(u)),
        cachedFramings: selected.map(u => u.framing || null)
      });

      const buffer = fs.readFileSync(joined.outFile);
      let finalUrl = '';
      let provider = 'mi-clon';
      try {
        const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), path.basename(joined.outFile), 'video');
        if (cld?.url) { finalUrl = cld.url; provider = 'cloudinary'; }
      } catch {}

      const fresh = readAgencyDB();
      const fc = (fresh.clients || []).find(c => c.id === client.id);
      if (!fc) return { status: 404, body: { success: false, error: 'Cliente no encontrado al guardar el video.' } };
      const savedFile = saveRawClientUploadFile(fc.id, path.basename(joined.outFile), buffer);
      if (!finalUrl) finalUrl = savedFile.url;
      const scriptJoined = selected.map(u => clipPhraseText(u).split(' | ').join(' ')).filter(Boolean).join(' ');
      const talkTitle = String(b.title || '').trim().slice(0, 120);
      const result = registerAdminClientUpload({
        db: fresh,
        client: fc,
        finalUrl,
        filename: savedFile.filename,
        isVideo: true,
        notes: `${avatarLook ? 'Charla del Avatar' : 'MI clon'}${talkTitle ? ` «${talkTitle}»` : ''} (${joined.clipCount} clips · ${joinMode}): ${scriptJoined}`.slice(0, 480),
        processingMode: 'edit',
        targetFormat: 'reel',
        groupId: toAvatar ? 'folder_avatar' : 'folder_mi_clon',
        groupName: toAvatar ? 'Avatar' : 'MI clon',
        sizeBytes: savedFile.sizeBytes,
        provider,
        autoCreateReel: false
      });
      const db2 = readAgencyDB();
      const c2 = (db2.clients || []).find(c => c.id === client.id);
      const up = (c2?.uploads || []).find(u => u.id === result.upload.id);
      // Guarda el encuadre medido una sola vez por toma para todos sus clips hermanos.
      const freshComposeFraming = joined.framing?.measurementsByTake || {};
      if (c2 && Object.keys(freshComposeFraming).length) {
        for (const u of c2.uploads || []) {
          const tk = takeKeyOf(u);
          if (tk && freshComposeFraming[tk] && !u.framing) u.framing = freshComposeFraming[tk];
        }
      }
      if (up) {
        if (toAvatar) {
          // Video largo terminado: está en la carpeta Avatar pero no es una frase suelta (sin avatarPhrase ni isAvatarHook).
          up.category = 'avatar';
          up.avatarTalkVideo = true;
          if (legacy) { up.cloneLegacy = true; up.isCloneVideo = true; }
          else if (avatarLook && selected.every(x => x.sharedWardrobe === true || x.avatarLookId === WHITE_LOOK_ID)) up.sharedWardrobe = true;
        } else {
          up.category = 'mi_clon';
          up.isCloneVideo = true;
          // Video unido de palabras sueltas (o compartido Avatar + MI clon): es de MI clon (la migración de lo viejo no lo toca).
          up.cloneUnit = 'palabra';
          if (sharedLook && selected.every(x => x.sharedWardrobe === true || x.avatarLookId === WHITE_LOOK_ID)) up.sharedWardrobe = true;
        }
        up.cloneType = 'complete';
        up.cloneScript = scriptJoined.slice(0, 1500);
        up.cloneJoinMode = joinMode;
        up.cloneClipCount = joined.clipCount;
        up.durationSec = joined.durationSec;
        up.aiGenerated = true;
        if (b.talkId) up.cloneTalkId = String(b.talkId).slice(0, 60);
        if (talkTitle) up.cloneTalkTitle = talkTitle;
        saveAgencyDB(db2);
      }
      return { status: 200, body: { success: true, upload: up || result.upload, clipCount: joined.clipCount, durationSec: joined.durationSec } };
    } catch (err) {
      return { status: 500, body: { success: false, error: `No se pudo unir el video de MI clon: ${err.message}` } };
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }

  // ── Charlas largas de MI clon ──────────────────────────────────────────────
  // Un guion de muchas frases: se generan solas las que no tienen clip (de a 3 por toma) y después
  // se unen en orden en un único video largo, que la Fábrica de Reels abre para sumarle subtítulos y apoyo.
  const cloneTalkRuns = new Map(); // clientId -> talkId en curso
  // Una vez al arrancar: lo que MI clon grabó cuando eran frases pasa a la carpeta Avatar (MI clon queda para palabras).
  try {
    const db = readAgencyDB();
    let moved = 0;
    for (const c of db.clients || []) moved += migrateLegacyCloneUploads(c);
    if (moved) { saveAgencyDB(db); console.log(`[CLON] ${moved} video(s) viejos de MI clon pasados a la carpeta Avatar.`); }
  } catch (err) {
    console.warn(`[CLON] No se pudieron pasar los videos viejos de MI clon a Avatar: ${err.message}`);
  }

  // ── Looks (vestuarios) del Avatar: cada clip tiene un look y nada que una clips mezcla looks ──
  const looksRuns = new Set(); // clientId clasificando
  const uploadFileOf = (clientId) => {
    const dir = path.resolve(CLIENT_UPLOADS_DIR, clientId);
    return (u) => {
      const name = path.basename(String(u?.filename || ''));
      if (!name) return '';
      const f = path.resolve(dir, name);
      return f.startsWith(dir + path.sep) && fs.existsSync(f) ? f : '';
    };
  };
  const looksView = (client) => {
    const looks = normalizeLooks(client.avatarConfig?.looks);
    const lookIds = new Set(looks.map(l => l.id));
    const vids = (client.uploads || []).filter(isAvatarFolderVideo);
    return {
      looks: looks.map(l => ({ ...l, count: vids.filter(u => u.avatarLookId === l.id).length })),
      unassigned: vids.filter(u => !u.avatarLookId || !lookIds.has(u.avatarLookId)).length,
      classifying: looksRuns.has(client.id)
    };
  };

  /**
   * Portada de un look en Cloudinary (como los videos): una url local /agency-uploads/ pide login al puente y el
   * panel la mostraba rota. Si Cloudinary falla queda la local (igual sirve para generar videos en la PC).
   */
  async function publicLookCover(clientId, buffer, name) {
    const up = await uploadBase64ToCloudinary(buffer.toString('base64'), name).catch(() => null);
    return up?.url || saveRawClientUploadFile(clientId, name, buffer)?.url || '';
  }
  /** Pasa a Cloudinary las portadas de looks que quedaron como archivo local. */
  async function publishLocalLookCovers() {
    const db = readAgencyDB();
    const fixes = [];
    for (const c of db.clients || []) {
      for (const l of normalizeLooks(c.avatarConfig?.looks)) {
        if (!l.photoUrl.startsWith('/agency-uploads/')) continue;
        const f = path.resolve(CLIENT_UPLOADS_DIR, decodeURIComponent(l.photoUrl.slice('/agency-uploads/'.length)));
        if (!f.startsWith(path.resolve(CLIENT_UPLOADS_DIR) + path.sep) || !fs.existsSync(f)) continue;
        const up = await uploadBase64ToCloudinary(fs.readFileSync(f).toString('base64'), path.basename(f)).catch(() => null);
        if (up?.url) fixes.push({ clientId: c.id, lookId: l.id, url: up.url });
      }
    }
    if (!fixes.length) return 0;
    const db2 = readAgencyDB();
    for (const fx of fixes) {
      const c = (db2.clients || []).find(x => x.id === fx.clientId);
      const looks = normalizeLooks(c?.avatarConfig?.looks);
      const l = looks.find(x => x.id === fx.lookId);
      if (l) { l.photoUrl = fx.url; c.avatarConfig = { ...(c.avatarConfig || {}), looks }; }
    }
    saveAgencyDB(db2);
    console.log(`[AVATAR] Looks: ${fixes.length} portada(s) subidas a Cloudinary.`);
    return fixes.length;
  }

  /** Clasifica con Gemini los clips sin look (por tandas de 24 tomas). Guarda releyendo la base. */
  async function runLooksClassification(clientId) {
    if (looksRuns.has(clientId)) return { started: false };
    const apiKey = geminiKey();
    if (!apiKey) throw new Error('Falta la clave de Gemini para ordenar los looks.');
    looksRuns.add(clientId);
    let total = 0;
    try {
      for (let round = 0; round < 10; round++) {
        const db = readAgencyDB();
        const client = (db.clients || []).find(c => c.id === clientId);
        if (!client) break;
        const work = JSON.parse(JSON.stringify({ avatarConfig: client.avatarConfig || {}, uploads: client.uploads || [] }));
        const { marked } = await classifyClientLooks(work, {
          apiKey,
          fileOf: uploadFileOf(clientId),
          saveCover: (buffer, name) => publicLookCover(clientId, buffer, name),
          tmpDir: path.join(DATA_DIR, 'avatar-tmp', clientId, 'looks')
        });
        if (!marked) break;
        total += marked;
        // Guardar sobre la base fresca: solo looks y avatarLookId (lo demás pudo cambiar mientras Gemini pensaba).
        const db2 = readAgencyDB();
        const c2 = (db2.clients || []).find(c => c.id === clientId);
        if (!c2) break;
        // Mezclar: se suman los looks nuevos sin pisar los de la base (un renombre hecho mientras tanto se respeta).
        const freshLooks = normalizeLooks(c2.avatarConfig?.looks);
        for (const l of work.avatarConfig.looks || []) if (!freshLooks.some(x => x.id === l.id)) freshLooks.push(l);
        const freshLookIds = new Set(freshLooks.map(l => l.id));
        c2.avatarConfig = { ...(c2.avatarConfig || {}), looks: normalizeLooks(freshLooks) };
        const lookOf = new Map(work.uploads.filter(u => u.avatarLookId && freshLookIds.has(u.avatarLookId)).map(u => [u.id, u.avatarLookId]));
        for (const u of c2.uploads || []) if ((!u.avatarLookId || !freshLookIds.has(u.avatarLookId)) && lookOf.has(u.id)) u.avatarLookId = lookOf.get(u.id);
        saveAgencyDB(db2);
      }
    } finally {
      looksRuns.delete(clientId);
    }
    if (total) console.log(`[AVATAR] Looks: ${total} clip(s) ordenados para ${clientId}.`);
    return { started: true, marked: total };
  }

  app.get('/api/agency/admin/clients/:id/avatar/looks', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, ...looksView(client) });
  });

  app.post('/api/agency/admin/clients/:id/avatar/looks/classify', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (looksRuns.has(client.id)) return res.json({ success: true, running: true, ...looksView(client) });
    if (!geminiKey()) return res.status(400).json({ success: false, error: 'Falta la clave de Gemini para ordenar los looks.' });
    runLooksClassification(client.id).catch(err => console.warn(`[AVATAR] Looks: ${err.message}`));
    res.json({ success: true, running: true, ...looksView(client), classifying: true });
  });

  app.put('/api/agency/admin/clients/:id/avatar/looks/:lookId', (req, res) => {
    const hasName = req.body && Object.prototype.hasOwnProperty.call(req.body, 'name');
    const hasDisabled = req.body && Object.prototype.hasOwnProperty.call(req.body, 'disabled');
    const name = hasName ? String(req.body.name || '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    if (hasName && !name) return res.status(400).json({ success: false, error: 'Poné un nombre para el look.' });
    if (!hasName && !hasDisabled) return res.status(400).json({ success: false, error: 'Nada para actualizar en el look.' });
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const looks = normalizeLooks(client.avatarConfig?.looks);
    const look = looks.find(l => l.id === req.params.lookId);
    if (!look) return res.status(404).json({ success: false, error: 'Ese look no existe.' });
    if (hasName) look.name = name;
    if (hasDisabled) look.disabled = Boolean(req.body.disabled);
    client.avatarConfig = { ...(client.avatarConfig || {}), looks };
    saveAgencyDB(db);
    res.json({ success: true, ...looksView(client) });
  });

  app.post('/api/agency/admin/clients/:id/avatar/looks/move', (req, res) => {
    const ids = new Set((Array.isArray(req.body?.uploadIds) ? req.body.uploadIds : []).map(String).slice(0, 200));
    if (!ids.size) return res.status(400).json({ success: false, error: 'Elegí al menos un clip.' });
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const lookId = String(req.body?.lookId || '');
    if (lookId === WHITE_LOOK_ID) ensureWhiteLook(client);
    if (!findLook(client, lookId)) return res.status(404).json({ success: false, error: 'Ese look no existe.' });
    // Se mueve la toma entera: todos los clips de una toma tienen la misma ropa.
    const vids = (client.uploads || []).filter(isAvatarFolderVideo);
    const takeOf = (u) => String(u.avatarSourceId || u.cloneSourceId || u.id);
    const takes = new Set(vids.filter(u => ids.has(u.id)).map(takeOf));
    let moved = 0;
    for (const u of vids) if (takes.has(takeOf(u))) { u.avatarLookId = lookId; moved++; }
    saveAgencyDB(db);
    res.json({ success: true, moved, ...looksView(client) });
  });

  // Al arrancar: ordenar en segundo plano los clips que todavía no tienen look.
  setTimeout(() => {
    publishLocalLookCovers().catch(err => console.warn(`[AVATAR] Portadas de looks: ${err.message}`));
    if (!geminiKey()) return;
    try {
      const db = readAgencyDB();
      for (const c of db.clients || []) {
        const knownLooks = new Set(normalizeLooks(c.avatarConfig?.looks).map(l => l.id));
        if ((c.uploads || []).some(u => isAvatarFolderVideo(u) && (!u.avatarLookId || !knownLooks.has(u.avatarLookId)))) {
          runLooksClassification(c.id).catch(err => console.warn(`[AVATAR] Looks (${c.id}): ${err.message}`));
        }
      }
    } catch (err) { console.warn(`[AVATAR] Looks al arrancar: ${err.message}`); }
  }, 20_000);
  return { cloneTalkRuns, composeCloneUploads };
}
