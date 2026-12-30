// Reels publicitarios por cliente: se activan por cliente (client.adReels), el cliente o el admin suben material
// marcado como publicitario (upload.purpose = 'ads', con formato feed/reel/historia) y la Fábrica oculta
// (Director + Premium) produce reels o historias publicitarias con el guion del especialista en anuncios.
//
// El material publicitario es «material aparte» (como el del avatar): no se usa para el contenido orgánico y lo que
// sale de la Fábrica queda en aprobación, sin programarse ni publicarse solo.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { DATA_DIR, readAgencyDB, updateAgencyDB, saveRawClientUploadFile } from '../agency-manager.mjs';
import { adConfigOf, sanitizeAdConfig, writeAdIdea, AD_PILLAR } from '../ad-reel-writer.mjs';
import { photoClipArgs } from '../prospect-test-reels.mjs';

export const AD_PURPOSE = 'ads';
export const isAdMaterial = up => Boolean(up && up.purpose === AD_PURPOSE);
export const AD_FORMATS = ['feed', 'reel', 'story'];
const PHOTOS_PER_REEL = 3;
const MAX_REELS_PER_RUN = 6;

/** Qué sale de cada material: lo subido como historia sale historia; feed y reel salen reel. */
export const adKindFor = (up, kind = '') => (['reel', 'story', 'both'].includes(kind) ? kind : (up?.targetFormat === 'story' ? 'story' : 'reel'));

/**
 * Arma las tandas: cada video es un reel; las fotos se juntan de a 3 (por formato) en un reel.
 * Devuelve [{ kind, sources: [upload…] }].
 */
export function planAdReels(material = [], { kind = '', max = MAX_REELS_PER_RUN } = {}) {
  const out = [];
  for (const v of material.filter(u => u.type === 'video')) out.push({ kind: adKindFor(v, kind), sources: [v] });
  const photos = material.filter(u => u.type === 'image');
  const byKind = new Map();
  for (const p of photos) { const k = adKindFor(p, kind); byKind.set(k, [...(byKind.get(k) || []), p]); }
  for (const [k, list] of byKind) for (let i = 0; i < list.length; i += PHOTOS_PER_REEL) out.push({ kind: k, sources: list.slice(i, i + PHOTOS_PER_REEL) });
  return out.slice(0, max);
}

/** Material publicitario sin usar (o el elegido): ni en la papelera ni clips armados por el sistema. */
export function pendingAdMaterial(client = {}, uploadIds = null) {
  const ids = Array.isArray(uploadIds) && uploadIds.length ? new Set(uploadIds.map(String)) : null;
  return (client.uploads || []).filter(u => isAdMaterial(u) && u.status !== 'trashed' && !u.adClipOf
    && ['video', 'image'].includes(u.type) && (ids ? ids.has(u.id) : !u.adQueuedAt));
}

function ffmpeg(ffmpegPath, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath || 'ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'], timeout: 120_000 });
    let err = '';
    child.stderr.on('data', d => { err = (err + d).slice(-300); });
    child.on('error', reject);
    child.on('close', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg: ${err.trim() || code}`))));
  });
}

export function mountAdReelsRoutes(app, {
  contentQueue, localCopyOfMedia, ffmpegPath = '', getClientTokenFromReq = () => '',
  readDB = readAgencyDB, updateDB = updateAgencyDB, saveRaw = saveRawClientUploadFile, writeIdea = writeAdIdea,
  runFfmpeg = ffmpeg, workRoot = path.join(DATA_DIR, 'ad-reels-work'), autoEveryMs = 10 * 60_000, settleMs = 15 * 60_000
} = {}) {
  const base = '/api/agency/admin/clients/:id/ad-reels';
  const running = new Set();
  const findClient = (db, id) => (db.clients || []).find(c => c.id === id);

  /** Foto → clip vertical con movimiento, guardado como material publicitario del cliente (agrupado para la Fábrica). */
  async function photoToClip(client, photo, { groupId, clipIndex, stamp, written }) {
    const copy = await localCopyOfMedia(photo.url, workRoot);
    if (!copy) throw new Error(`No se pudo leer la foto ${photo.filename || photo.id}.`);
    const out = path.join(workRoot, `adclip_${stamp}_${clipIndex}.mp4`);
    try {
      await runFfmpeg(ffmpegPath, photoClipArgs(copy.file, out, clipIndex));
      const saved = saveRaw(client.id, `adclip_${stamp}_${clipIndex}.mp4`, fs.readFileSync(out));
      if (saved.absPath) written.push(saved.absPath);
      return {
        id: `up_${stamp}_${clipIndex}`, filename: saved.filename, url: saved.url, provider: 'local-lossless', type: 'video',
        purpose: AD_PURPOSE, adClipOf: photo.id, targetFormat: photo.targetFormat || 'reel', processingMode: 'edit',
        groupId, groupName: 'Reel publicitario', clipIndex, notes: photo.notes || '', sizeBytes: saved.sizeBytes,
        status: 'pending', usageCount: 0, reusable: true, usedInPostIds: [], uploadedAt: new Date().toISOString()
      };
    } finally {
      fs.rmSync(out, { force: true });
      if (copy.temp) fs.rmSync(copy.file, { force: true });
    }
  }

  /** Encola los reels publicitarios del material pendiente (o del elegido). Devuelve { reels, items }. */
  async function produceAdReels(clientId, { uploadIds = null, kind = '' } = {}) {
    if (running.has(clientId)) throw Object.assign(new Error('Ya se están preparando reels publicitarios de este cliente.'), { status: 409 });
    running.add(clientId);
    try {
      const client = findClient(readDB(), clientId);
      if (!client) throw Object.assign(new Error('Cliente no encontrado'), { status: 404 });
      if (!adConfigOf(client).enabled) throw Object.assign(new Error('Los reels publicitarios están apagados para este cliente.'), { status: 400 });
      const plan = planAdReels(pendingAdMaterial(client, uploadIds), { kind });
      if (!plan.length) throw Object.assign(new Error('No hay material publicitario nuevo para usar. Subí fotos o videos en «Material publicitario».'), { status: 400 });
      fs.mkdirSync(workRoot, { recursive: true });
      const newUploads = [];
      const jobs = [];
      const written = []; // clips ya guardados en disco: si algo falla antes de anotarlos en la base, se borran
      try {
        for (const [i, reel] of plan.entries()) {
          const stamp = `${Date.now().toString(36)}${i}`;
          let clips = reel.sources;
          if (reel.sources[0].type === 'image') {
            const groupId = `ad_${stamp}`;
            clips = [];
            for (const [k, photo] of reel.sources.entries()) clips.push(await photoToClip(client, photo, { groupId, clipIndex: k, stamp, written }));
            newUploads.push(...clips);
          }
          const notes = reel.sources.map(s => s.notes).filter(Boolean).join(' · ');
          const idea = await writeIdea(client, { notes, format: reel.kind === 'story' ? 'story' : 'reel', index: i });
          jobs.push({ kind: reel.kind, clips, sources: reel.sources, idea });
        }
      } catch (e) {
        for (const f of written) fs.rmSync(f, { force: true });
        throw e;
      }
      const at = new Date().toISOString();
      updateDB(db => {
        const c = findClient(db, clientId);
        if (!c) return;
        c.uploads = [...newUploads, ...(c.uploads || [])];
        const used = new Set(jobs.flatMap(j => j.sources.map(s => s.id)));
        for (const u of c.uploads) if (used.has(u.id)) u.adQueuedAt = at;
      });
      let items = 0;
      for (const j of jobs) {
        j.clips.forEach((clip, k) => {
          const it = contentQueue.enqueue({ clientId, uploadId: clip.id, kind: j.kind, force: true, adReel: true, idea: k === 0 ? j.idea : null });
          if (it) items++;
        });
      }
      return { reels: jobs.length, items };
    } finally {
      running.delete(clientId);
    }
  }

  const sendErr = (res, e) => res.status(e.status || 500).json({ success: false, error: e.message });
  const summary = client => {
    const material = (client.uploads || []).filter(u => isAdMaterial(u) && u.status !== 'trashed' && !u.adClipOf)
      .map(u => ({ id: u.id, filename: u.filename, url: u.url, type: u.type, targetFormat: u.targetFormat, notes: u.notes || '', adQueuedAt: u.adQueuedAt || null, uploadedAt: u.uploadedAt }));
    const produced = (client.posts || []).filter(p => p.pillar === AD_PILLAR)
      .map(p => ({ id: p.id, type: p.type, title: p.title, mediaUrl: p.mediaUrl, thumbnailUrl: p.thumbnailUrl || '', status: p.status, caption: p.caption || '', createdAt: p.createdAt || null }));
    const inQueue = (contentQueue?.list?.() || []).filter(i => i.clientId === client.id && i.adReel && ['pending', 'running'].includes(i.status)).length;
    return { config: adConfigOf(client), material, produced: produced.slice(0, 40), inQueue };
  };

  app.get(base, (req, res) => {
    const client = findClient(readDB(), req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, ...summary(client) });
  });

  app.put(base, (req, res) => {
    const config = updateDB(db => {
      const c = findClient(db, req.params.id);
      if (!c) return null;
      c.adReels = sanitizeAdConfig(req.body || {}, c.adReels || {});
      return adConfigOf(c);
    });
    if (!config) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, config });
  });

  app.post(`${base}/produce`, async (req, res) => {
    try {
      const ids = Array.isArray(req.body?.uploadIds) ? req.body.uploadIds.slice(0, 40) : null;
      const out = await produceAdReels(req.params.id, { uploadIds: ids, kind: String(req.body?.kind || '') });
      res.status(202).json({ success: true, ...out });
    } catch (e) { sendErr(res, e); }
  });

  // Portal del cliente: ve si tiene activados los reels publicitarios, su material y lo que ya se hizo
  app.get('/api/agency/client/ad-reels', (req, res) => {
    const token = getClientTokenFromReq(req);
    const client = token ? (readDB().clients || []).find(c => c.token === token) : null;
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const s = summary(client);
    res.json({ success: true, enabled: s.config.enabled, brief: s.config.brief, material: s.material, produced: s.produced.filter(p => p.status !== 'trashed') });
  });

  // Automático: material publicitario nuevo de clientes con la opción prendida → a la Fábrica
  async function autoTick() {
    for (const c of readDB().clients || []) {
      const cfg = adConfigOf(c);
      // Se espera un rato desde la última subida: las fotos llegan de a una y van juntas en el mismo reel
      const fresh = pendingAdMaterial(c);
      const last = Math.max(0, ...fresh.map(u => Date.parse(u.uploadedAt) || 0));
      if (!cfg.enabled || !cfg.auto || !fresh.length || Date.now() - last < settleMs) continue;
      try {
        const out = await produceAdReels(c.id);
        console.log(`[REELS PUBLICITARIOS] ${c.businessName}: ${out.reels} reel(s) a la cola de la Fábrica.`);
      } catch (e) { if (e.status !== 400 && e.status !== 409) console.warn(`[REELS PUBLICITARIOS] ${c.businessName}: ${e.message}`); }
    }
  }
  if (autoEveryMs > 0) setInterval(() => { autoTick().catch(() => {}); }, autoEveryMs).unref();

  return { produceAdReels, autoTick };
}
