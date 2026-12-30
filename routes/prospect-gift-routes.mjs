// Mesa de trabajo de Prospectos: el regalo (3 reels hechos antes de escribir), la agenda del día y las estadísticas.
// Se monta desde agency-routes.mjs, después del login de admin (todo /api/agency/admin pide sesión).
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { DATA_DIR, readAgencyDB, updateAgencyDB } from '../agency-manager.mjs';
import { buildGiftPlan, giftMessages, giftReady, whatsappOf, GIFT_MAX_PHOTOS } from '../prospect-gift.mjs';
import { buildOutreachMessage, MESSAGE_VERSION } from '../prospect-messages.mjs';
import { applyProspectStatus, buildAgenda, computeProspectStats, contactAt } from '../prospect-pipeline.mjs';
import { discoveryConfig, discoverPhotos } from '../meta-business-discovery.mjs';

export const GIFTS_DIR = path.join(DATA_DIR, 'prospect-gifts');
const USER_RE = /^[a-z0-9._]{1,30}$/i;
const PHOTO_RE = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i;
const MAX_PHOTO_CHARS = 4_000_000;
/** Carpeta del regalo. El prefijo evita que un usuario como «..» salga de la carpeta. */
export const giftDir = (username, root = GIFTS_DIR) => path.join(root, `u_${String(username).toLowerCase()}`);
export function removeGiftFiles(username, root = GIFTS_DIR) {
  if (USER_RE.test(String(username || ''))) fs.rmSync(giftDir(username, root), { recursive: true, force: true });
}

/** La miniatura del chat es el primer cuadro: se corta la entrada animada (sin texto todavía) para que ya se lea. */
const INTRO_SECONDS = 0.9;
export async function saveReel(src, dest, ffmpegPath) {
  if (ffmpegPath) {
    const ok = await new Promise(resolve => {
      const child = spawn(ffmpegPath, ['-v', 'error', '-y', '-ss', String(INTRO_SECONDS), '-i', src, '-c:v', 'libx264', '-crf', '19', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', dest], { stdio: 'ignore', timeout: 120_000 });
      child.on('error', () => resolve(false));
      child.on('close', code => resolve(code === 0));
    });
    if (ok) return;
  }
  fs.copyFileSync(src, dest); // sin ffmpeg queda el video entero
}

export function mountProspectGiftRoutes(app, { renderSceneReelMp4 = null, ffmpegPath = '', hotScore = 70, fetchPhotos = discoverPhotos,
  giftsDir = GIFTS_DIR, readDB = readAgencyDB, updateDB = updateAgencyDB } = {}) {
  const base = '/api/agency/admin';
  const jobs = new Map(); // username → { state: 'queued'|'rendering'|'error', done, total, error }
  let chain = Promise.resolve();
  const find = (db, u) => (db.agencyProspects || []).find(x => x.username === u);
  const optsOf = db => ({ senderName: db.settings?.agencySenderName || '', agencyName: db.settings?.agencyName || 'Karen Studio' });
  const isBusy = u => ['queued', 'rendering'].includes(jobs.get(u)?.state);

  async function generate(username, { photos, accent }) {
    const job = jobs.get(username);
    job.state = 'rendering';
    const db = readDB();
    const p = find(db, username);
    if (!p) throw new Error('El prospecto ya no está en la lista.');
    let pics = photos;
    const cfg = discoveryConfig(db);
    // Sin fotos a mano y con la API oficial conectada, se usan las publicaciones de la propia cuenta
    if (!pics.length && cfg) pics = await fetchPhotos({ igBusinessId: cfg.igBusinessId, token: cfg.token, username, max: GIFT_MAX_PHOTOS }).catch(() => []);
    const version = (Number(p.gift?.version) || 0) + 1;
    const plan = buildGiftPlan(p, { photos: pics, accent, seed: version });
    const dir = giftDir(username, giftsDir);
    fs.mkdirSync(dir, { recursive: true });
    const reels = [];
    for (const [i, r] of plan.reels.entries()) {
      const out = await renderSceneReelMp4({ ...r.input, filename: `regalo-${i + 1}` });
      const file = `v${version}-reel-${i + 1}.mp4`;
      await saveReel(out.filePath, path.join(dir, file), ffmpegPath);
      reels.push({ file, title: r.title, caption: r.caption });
      job.done = i + 1;
    }
    const saved = updateDB(fresh => {
      const t = find(fresh, username);
      if (!t) return false;
      t.gift = { version, reels, photosUsed: plan.photosUsed, palette: plan.brandLabel, readyAt: new Date().toISOString() };
      // El mensaje escrito a mano se respeta; el automático pasa a contar el regalo
      if (!t.messageEdited && !contactAt(t)) {
        t.message = buildOutreachMessage(t, optsOf(fresh).agencyName, { variant: t.messageVariant || 0, senderName: optsOf(fresh).senderName });
        t.messageVersion = MESSAGE_VERSION;
      }
      return true;
    });
    if (!saved) { removeGiftFiles(username, giftsDir); return; }
    for (const f of fs.readdirSync(dir)) if (!reels.some(r => r.file === f)) fs.rmSync(path.join(dir, f), { force: true });
  }
  function enqueue(username, input = {}) {
    jobs.set(username, { state: 'queued', done: 0, total: 3, error: '' });
    // De a uno: cada reel ya usa un navegador y ffmpeg
    chain = chain.then(() => generate(username, { photos: input.photos || [], accent: input.accent || '' }))
      .then(() => { jobs.delete(username); })
      .catch(err => { jobs.set(username, { state: 'error', done: 0, total: 3, error: String(err.message || err).slice(0, 240) }); console.warn(`[Regalo] @${username}: ${err.message}`); });
    return chain;
  }
  const engineOff = res => res.status(503).json({ success: false, error: 'El motor de video no está instalado en esta PC. Corré «npm install» dentro de la carpeta "fabrica de reels" y reiniciá el puente.' });

  app.get(`${base}/agency-prospects-work`, (req, res) => {
    const db = readDB();
    const list = db.agencyProspects || [];
    res.json({
      success: true, agenda: buildAgenda(list, { minScore: hotScore }), stats: computeProspectStats(list),
      jobs: Object.fromEntries(jobs), senderName: optsOf(db).senderName, engineReady: typeof renderSceneReelMp4 === 'function',
      autoPhotos: Boolean(discoveryConfig(db))
    });
  });

  app.put(`${base}/agency-prospects-sender`, (req, res) => {
    const name = String(req.body?.name || '').replace(/[{}<>\r\n]/g, '').trim().slice(0, 40);
    updateDB(db => {
      db.settings = { ...(db.settings || {}), agencySenderName: name };
      for (const p of db.agencyProspects || []) {
        if (giftReady(p) && !p.messageEdited && !contactAt(p)) p.message = buildOutreachMessage(p, optsOf(db).agencyName, { variant: p.messageVariant || 0, senderName: name });
      }
    });
    res.json({ success: true, name });
  });

  // Los mejores puntajes sin regalo, de una vez (máx. 5: son ~15 videos)
  app.post(`${base}/agency-prospects-gifts`, (req, res) => {
    if (typeof renderSceneReelMp4 !== 'function') return engineOff(res);
    const count = Math.max(1, Math.min(5, Math.floor(Number(req.body?.count)) || 3));
    const picked = (readDB().agencyProspects || [])
      .filter(p => ['new', 'approved'].includes(p.status) && (p.score || 0) >= hotScore && !giftReady(p) && !isBusy(p.username) && USER_RE.test(p.username))
      .sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, count);
    if (!picked.length) return res.status(400).json({ success: false, error: 'No hay carpetas calientes sin regalo.' });
    picked.forEach(p => enqueue(p.username));
    res.status(202).json({ success: true, queued: picked.map(p => p.username) });
  });

  app.post(`${base}/agency-prospects/:username/gift`, (req, res) => {
    if (typeof renderSceneReelMp4 !== 'function') return engineOff(res);
    const u = req.params.username;
    const p = find(readDB(), u);
    if (!p || !USER_RE.test(u)) return res.status(404).json({ success: false, error: 'Prospecto no encontrado' });
    if (isBusy(u)) return res.status(409).json({ success: false, error: 'Ya se están haciendo los reels de este prospecto.' });
    const photos = Array.isArray(req.body?.photos) ? req.body.photos : [];
    if (photos.length > GIFT_MAX_PHOTOS) return res.status(400).json({ success: false, error: `Máximo ${GIFT_MAX_PHOTOS} fotos.` });
    if (photos.some(x => typeof x !== 'string' || x.length > MAX_PHOTO_CHARS || !PHOTO_RE.test(x))) return res.status(400).json({ success: false, error: 'Alguna foto no es válida (JPG, PNG o WebP de hasta 3 MB).' });
    enqueue(u, { photos, accent: String(req.body?.accent || '') });
    res.status(202).json({ success: true });
  });

  app.get(`${base}/agency-prospects/:username/gift/:file`, (req, res) => {
    const p = find(readDB(), req.params.username);
    const reel = p?.gift?.reels?.find(r => r.file === req.params.file);
    const full = reel && USER_RE.test(p.username) ? path.join(giftDir(p.username, giftsDir), path.basename(reel.file)) : '';
    if (!full || !fs.existsSync(full)) return res.status(404).json({ success: false, error: 'El video no está en esta PC.' });
    res.setHeader('Cache-Control', 'no-store');
    res.type('video/mp4');
    fs.createReadStream(full).on('error', () => res.destroy()).pipe(res);
  });

  app.get(`${base}/agency-prospects/:username/scripts`, (req, res) => {
    const db = readDB();
    const p = find(db, req.params.username);
    if (!p) return res.status(404).json({ success: false, error: 'Prospecto no encontrado' });
    res.json({ success: true, ...giftMessages(p, optsOf(db)), whatsapp: whatsappOf(p) });
  });

  // Pasos de la charla que no cambian la etapa: ya le mandé los reels / ya le hice la propuesta / por dónde le escribí
  app.post(`${base}/agency-prospects/:username/event`, (req, res) => {
    const { event } = req.body || {};
    if (!['delivered', 'proposal', 'whatsapp', 'instagram'].includes(event)) return res.status(400).json({ success: false, error: 'Acción desconocida.' });
    const out = updateDB(db => {
      const p = find(db, req.params.username);
      if (!p) return null;
      const now = new Date();
      if (event === 'delivered') { if (!['replied', 'client'].includes(p.status)) applyProspectStatus(p, 'replied', now); p.giftDeliveredAt = now.toISOString(); }
      else if (event === 'proposal') p.proposalAt = now.toISOString();
      else p.channel = event;
      return p;
    });
    if (!out) return res.status(404).json({ success: false, error: 'Prospecto no encontrado' });
    res.json({ success: true, prospect: out });
  });

  return { enqueueGift: enqueue, giftJobs: jobs };
}
