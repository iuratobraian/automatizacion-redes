// Mesa de trabajo de Prospectos: los REELS DE PRUEBA (3 reels hechos con la Fábrica antes de escribir), la agenda
// del día y las estadísticas. Se monta desde agency-routes.mjs, después del login de admin (todo /api/agency/admin pide sesión).
//
// Reels de prueba: fotos (a mano → API oficial → scraper de su Instagram → stock del rubro) → el agente de IA
// diagnostica su cuenta y escribe 3 guiones → cada foto pasa a clip con movimiento → la Fábrica oculta
// (Director + Premium) produce los reels y los entrega en /test-reels/save → quedan en la carpeta del prospecto.
// Cada diagnóstico se guarda como caso real para entrenar al equipo (prospect-cases.mjs).
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import express from 'express';
import { spawn } from 'child_process';
import { DATA_DIR, readAgencyDB, updateAgencyDB } from '../agency-manager.mjs';
import { giftMessages, giftNicheOf, giftReady, whatsappOf, GIFT_MAX_PHOTOS } from '../prospect-gift.mjs';
import { buildOutreachMessage, MESSAGE_VERSION } from '../prospect-messages.mjs';
import { applyProspectStatus, buildAgenda, computeProspectStats, contactAt } from '../prospect-pipeline.mjs';
import { discoveryConfig, discoverPhotos } from '../meta-business-discovery.mjs';
import { planTestReels, TEST_REELS } from '../prospect-reel-agent.mjs';
import { buildPhotoClips, buildProspectFactoryJob, CLIP_FILE_RE, reelIndexOf, runFactoryJob, scrapeProspect } from '../prospect-test-reels.mjs';
import { markProspectCaseOutcome, prospectCasesBlock, prospectCasesStats, recordProspectCase } from '../prospect-cases.mjs';
import { fetchStockReelClip } from '../stock-reel-source.mjs';
import { markBusy, clearBusy } from '../bridge-busy.mjs';

export const GIFTS_DIR = path.join(DATA_DIR, 'prospect-gifts');
const USER_RE = /^[a-z0-9._]{1,30}$/i;
const PHOTO_RE = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i;
const MAX_PHOTO_CHARS = 4_000_000;
const KEY_RE = /^[a-f0-9]{32}$/;
/** Carpeta del regalo. El prefijo evita que un usuario como «..» salga de la carpeta. */
export const giftDir = (username, root = GIFTS_DIR) => path.join(root, `u_${String(username).toLowerCase()}`);
export function removeGiftFiles(username, root = GIFTS_DIR) {
  if (USER_RE.test(String(username || ''))) fs.rmSync(giftDir(username, root), { recursive: true, force: true });
}

/**
 * Pasa el video que grabó la Fábrica (webm o mp4) a MP4 liviano para mandarlo por chat.
 * skip corta segundos del arranque (los reels viejos tenían una entrada sin texto); los de la Fábrica no se cortan.
 */
export async function saveReel(src, dest, ffmpegPath, { skip = 0 } = {}) {
  if (ffmpegPath) {
    const ok = await new Promise(resolve => {
      const child = spawn(ffmpegPath, ['-v', 'error', '-y', ...(skip ? ['-ss', String(skip)] : []), '-i', src, '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', dest], { stdio: 'ignore', timeout: 180_000 });
      child.on('error', () => resolve(false));
      child.on('close', code => resolve(code === 0));
    });
    if (ok) return;
  }
  fs.copyFileSync(src, dest); // sin ffmpeg queda el video tal cual
}

export function mountProspectGiftRoutes(app, {
  ffmpegPath = '', hotScore = 70, fetchPhotos = discoverPhotos, giftsDir = GIFTS_DIR, readDB = readAgencyDB, updateDB = updateAgencyDB,
  runner = '', issueToken = null, baseUrl = `http://127.0.0.1:${process.env.AGENCY_PORT || 5680}`, factoryProfileDir = path.join(DATA_DIR, 'factory-browser-profile-prospects'),
  scrapeAccount = null, claimFactory = () => true, releaseFactory = () => {}, planner = planTestReels, buildClips = buildPhotoClips, runJob = runFactoryJob,
  stockClip = fetchStockReelClip, casesPath, academyPath, busyWaitMs = 20_000, cwd = process.cwd()
} = {}) {
  const base = '/api/agency/admin';
  const jobs = new Map();   // username → { state: 'queued'|'rendering'|'error', phase, done, total, error }
  const media = new Map();  // clave → { username, dir, version, saved: Map(reel → { file, caption }) }
  let chain = Promise.resolve();
  const find = (db, u) => (db.agencyProspects || []).find(x => x.username === u);
  const optsOf = db => ({ senderName: db.settings?.agencySenderName || '', agencyName: db.settings?.agencyName || 'Karen Studio' });
  const isBusy = u => ['queued', 'rendering'].includes(jobs.get(u)?.state);
  const engineReady = () => typeof issueToken === 'function' && Boolean(runner) && fs.existsSync(runner);
  const casesOpt = { ...(casesPath ? { filePath: casesPath } : {}), ...(academyPath ? { academyPath } : {}) };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // Restos de una tanda cortada por un reinicio del puente (clips y trabajo a medias): se borran al arrancar
  try {
    for (const u of fs.existsSync(giftsDir) ? fs.readdirSync(giftsDir) : []) {
      const d = path.join(giftsDir, u);
      if (!u.startsWith('u_') || !fs.statSync(d).isDirectory()) continue;
      for (const f of fs.readdirSync(d)) if (f.startsWith('work-')) fs.rmSync(path.join(d, f), { recursive: true, force: true });
    }
  } catch { /* sin carpeta todavía */ }

  /**
   * Fotos y datos de la cuenta: lo subido a mano manda; después la API oficial (rápida, sin navegador); después el
   * scraper, que además trae los textos de sus publicaciones para el diagnóstico.
   */
  async function gatherMaterial(db, p, manual) {
    let photos = manual, photoSource = manual.length ? 'manual' : '', profile = {};
    const cfg = discoveryConfig(db);
    if (!photos.length && cfg) {
      photos = await fetchPhotos({ igBusinessId: cfg.igBusinessId, token: cfg.token, username: p.username, max: GIFT_MAX_PHOTOS }).catch(() => []);
      if (photos.length) photoSource = 'api';
    }
    if (typeof scrapeAccount === 'function' && !photos.length) {
      try {
        const s = await scrapeProspect(p, { scrape: scrapeAccount });
        profile = s.profile;
        if (s.photos.length) { photos = s.photos; photoSource = 'instagram'; }
      } catch (e) { console.warn(`[Reels de prueba] @${p.username}: no se pudo mirar su Instagram (${e.message})`); }
    }
    return { photos: photos.slice(0, GIFT_MAX_PHOTOS), photoSource, profile };
  }

  /** Sin fotos: un video de stock del rubro por reel (con el gancho como tema). */
  async function stockGroups(p, plan, dir) {
    const groups = [];
    for (let r = 0; r < TEST_REELS; r++) {
      const clip = await stockClip({ niche: p.category || p.niche || '', uploads: [] }, { topic: plan.reels[r]?.hook || '' }).catch(e => ({ error: e.message }));
      if (!clip?.buffer) continue;
      fs.writeFileSync(path.join(dir, `r${r}c0.mp4`), clip.buffer);
      groups[r] = [`r${r}c0.mp4`];
    }
    return groups.filter(Boolean).length ? groups.map(g => g || []) : [];
  }

  async function generate(username, { photos: manual = [] }) {
    const job = jobs.get(username);
    job.state = 'rendering';
    const step = phase => { job.phase = phase; };
    let db = readDB();
    const p = find(db, username);
    if (!p) throw new Error('El prospecto ya no está en la lista.');
    const version = (Number(p.gift?.version) || 0) + 1;
    const dir = giftDir(username, giftsDir);
    const key = crypto.randomBytes(16).toString('hex');
    const workDir = path.join(dir, `work-${key}`);
    fs.mkdirSync(workDir, { recursive: true });
    // El reinicio del puente (reiniciar-servidor.sh) espera a que termine la tanda
    const busyId = `reels-prueba-${username}`;
    let claimed = false;
    try { markBusy(busyId, { tipo: 'reels de prueba', detalle: `@${username}` }); } catch {}
    try {
      step('Mirando su Instagram');
      const { photos, photoSource, profile } = await gatherMaterial(db, p, manual);
      step('La IA analiza su cuenta y arma los guiones');
      const plan = await planner(p, { profile, photosCount: photos.length, cases: prospectCasesBlock(giftNicheOf(p), casesOpt) });
      step('Preparando sus fotos');
      let groups = photos.length ? await buildClips(photos, workDir, { ffmpegPath: ffmpegPath || 'ffmpeg' }) : [];
      let material = photoSource || 'stock';
      if (!groups.length) { groups = await stockGroups(p, plan, workDir); material = 'stock'; }
      if (!groups.some(g => g.length)) throw new Error('No hay fotos de su cuenta ni video de stock para armar los reels (subí fotos a mano).');
      // La Fábrica de los clientes y la de prospectos se turnan: cada una es un Chrome grabando en vivo
      let waited = 0;
      while (!claimFactory()) {
        if (waited >= 30 * 60_000) throw new Error('La Fábrica estuvo ocupada con contenido de clientes más de 30 minutos: probá de nuevo más tarde.');
        step('Esperando que la Fábrica termine otro trabajo');
        await sleep(busyWaitMs);
        waited += busyWaitMs;
      }
      claimed = true;
      step('La Fábrica está produciendo los reels');
      const entry = { username, dir, workDir, version, saved: new Map() };
      media.set(key, entry);
      const jobFile = path.join(workDir, 'job.json');
      const factoryJob = buildProspectFactoryJob({
        p, plan, groups, baseUrl, businessName: plan.digest?.nombre || p.fullName,
        mediaBase: `${baseUrl}/api/agency/prospect-media/${key}`,
        saveUrl: `${baseUrl}${base}/agency-prospects/${encodeURIComponent(username)}/test-reels/save?k=${key}`
      });
      fs.writeFileSync(jobFile, JSON.stringify(factoryJob));
      let out = await runJob(jobFile, { runner, profileDir: factoryProfileDir, token: issueToken?.() || '', cwd });
      // Reels que se grabaron a saltos (PC cargada) o fallaron: un segundo intento solo con los que faltan
      const wanted = groups.map((g, r) => (g.length ? r : -1)).filter(r => r >= 0);
      const missing = wanted.filter(r => !entry.saved.has(r));
      if (missing.length) {
        step(`Rehaciendo ${missing.length === 1 ? '1 reel que salió mal' : `${missing.length} reels que salieron mal`}`);
        const retry = { ...factoryJob, videos: factoryJob.videos.filter(v => missing.includes(reelIndexOf(v.id))) };
        fs.writeFileSync(jobFile, JSON.stringify(retry));
        const again = await runJob(jobFile, { runner, profileDir: factoryProfileDir, token: issueToken?.() || '', cwd });
        out = { ...again, lastError: again.lastError || out.lastError };
      }
      const reels = [...entry.saved.entries()].sort((a, b) => a[0] - b[0]).map(([r, s]) => ({
        file: s.file, title: plan.reels[r]?.title || `Reel ${r + 1}`, angle: plan.reels[r]?.angle || '', caption: s.caption || plan.reels[r]?.caption || ''
      }));
      if (!reels.length) throw new Error(out?.lastError || out?.saved?.find(s => s.error)?.error || 'La Fábrica no entregó ningún reel.');
      // Una tanda incompleta no reemplaza reels de prueba anteriores más completos
      const before = find(readDB(), username)?.gift?.reels?.length || 0;
      if (reels.length < before) {
        for (const r of reels) fs.rmSync(path.join(dir, r.file), { force: true });
        throw new Error(`Solo salieron ${reels.length} de ${TEST_REELS} reels: se mantienen los ${before} anteriores.`);
      }
      const saved = updateDB(fresh => {
        const t = find(fresh, username);
        if (!t) return false;
        t.gift = {
          version, reels, engine: 'fabrica', photosUsed: photos.length, material, planSource: plan.source,
          diagnosis: plan.diagnosis, readyAt: new Date().toISOString()
        };
        // El mensaje escrito a mano se respeta; el automático pasa a contar los reels
        if (!t.messageEdited && !contactAt(t)) {
          t.message = buildOutreachMessage(t, optsOf(fresh).agencyName, { variant: t.messageVariant || 0, senderName: optsOf(fresh).senderName });
          t.messageVersion = MESSAGE_VERSION;
        }
        return true;
      });
      if (!saved) { removeGiftFiles(username, giftsDir); return; }
      try { recordProspectCase(plan, p, casesOpt); } catch (e) { console.warn('[Reels de prueba] caso:', e.message); }
      for (const f of fs.readdirSync(dir)) if (!reels.some(r => r.file === f) && !f.startsWith('work-')) fs.rmSync(path.join(dir, f), { force: true });
    } finally {
      if (claimed) { try { releaseFactory(); } catch {} }
      try { clearBusy(busyId); } catch {}
      media.delete(key);
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
  function enqueue(username, input = {}) {
    jobs.set(username, { state: 'queued', phase: 'En la fila', done: 0, total: TEST_REELS, error: '' });
    // De a uno: cada tanda abre un navegador y graba en tiempo real
    chain = chain.then(() => generate(username, { photos: input.photos || [] }))
      .then(() => { jobs.delete(username); })
      .catch(err => { jobs.set(username, { state: 'error', phase: '', done: 0, total: TEST_REELS, error: String(err.message || err).slice(0, 240) }); console.warn(`[Reels de prueba] @${username}: ${err.message}`); });
    return chain;
  }
  const engineOff = res => res.status(503).json({ success: false, error: 'La Fábrica de Reels automática no está disponible en esta PC (falta fabrica-auto-render.mjs o Playwright). Reiniciá el puente.' });

  // La Fábrica oculta baja los clips de acá: sin sesión (el navegador no manda token), con una clave de un solo trabajo
  app.get('/api/agency/prospect-media/:k/:file', (req, res) => {
    const entry = KEY_RE.test(req.params.k) ? media.get(req.params.k) : null;
    if (!entry || !CLIP_FILE_RE.test(req.params.file)) return res.status(404).end();
    const full = path.join(entry.workDir, req.params.file);
    if (!fs.existsSync(full)) return res.status(404).end();
    res.setHeader('Cache-Control', 'no-store');
    res.type('video/mp4');
    fs.createReadStream(full).on('error', () => res.destroy()).pipe(res);
  });

  // La Fábrica entrega cada reel grabado (mismo formato de cabeceras que save-production de los clientes)
  app.post(`${base}/agency-prospects/:username/test-reels/save`, express.raw({ type: () => true, limit: '500mb' }), async (req, res) => {
    const entry = KEY_RE.test(String(req.query.k || '')) ? media.get(String(req.query.k)) : null;
    if (!entry || entry.username !== req.params.username) return res.status(404).json({ success: false, error: 'Ese trabajo de reels de prueba ya terminó.' });
    const r = reelIndexOf(req.headers['x-source-upload-id']);
    if (r < 0 || r >= TEST_REELS) return res.status(400).json({ success: false, error: 'Reel desconocido.' });
    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (buffer.length < 1000) return res.status(400).json({ success: false, error: 'Video vacío.' });
    const dec = v => { try { return decodeURIComponent(String(v || '')); } catch { return ''; } };
    const ext = /webm/i.test(String(req.headers['content-type'] || '')) ? 'webm' : 'mp4';
    const raw = path.join(entry.workDir, `raw-${r}.${ext}`);
    const file = `v${entry.version}-reel-${r + 1}.mp4`;
    try {
      fs.writeFileSync(raw, buffer);
      await saveReel(raw, path.join(entry.dir, file), ffmpegPath);
      fs.rmSync(raw, { force: true });
      const caption = [dec(req.headers['x-caption']).trim(), dec(req.headers['x-hashtags']).trim()].filter(Boolean).join('\n\n').slice(0, 2200);
      entry.saved.set(r, { file, caption });
      const job = jobs.get(entry.username);
      if (job) job.done = entry.saved.size;
      res.json({ success: true, post: { id: `prueba-${entry.username}-${r + 1}` } });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  app.get(`${base}/agency-prospects-work`, (req, res) => {
    const db = readDB();
    const list = db.agencyProspects || [];
    res.json({
      success: true, agenda: buildAgenda(list, { minScore: hotScore }), stats: computeProspectStats(list),
      jobs: Object.fromEntries(jobs), senderName: optsOf(db).senderName, engineReady: engineReady(),
      autoPhotos: typeof scrapeAccount === 'function' || Boolean(discoveryConfig(db)), cases: prospectCasesStats(casesOpt)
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

  // Los mejores puntajes sin reels de prueba, de una vez (máx. 5: son ~15 videos)
  app.post(`${base}/agency-prospects-gifts`, (req, res) => {
    if (!engineReady()) return engineOff(res);
    const count = Math.max(1, Math.min(5, Math.floor(Number(req.body?.count)) || 3));
    const picked = (readDB().agencyProspects || [])
      .filter(p => ['new', 'approved'].includes(p.status) && (p.score || 0) >= hotScore && !giftReady(p) && !isBusy(p.username) && USER_RE.test(p.username))
      .sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, count);
    if (!picked.length) return res.status(400).json({ success: false, error: 'No hay carpetas calientes sin reels de prueba.' });
    picked.forEach(p => enqueue(p.username));
    res.status(202).json({ success: true, queued: picked.map(p => p.username) });
  });

  app.post(`${base}/agency-prospects/:username/gift`, (req, res) => {
    if (!engineReady()) return engineOff(res);
    const u = req.params.username;
    const p = find(readDB(), u);
    if (!p || !USER_RE.test(u)) return res.status(404).json({ success: false, error: 'Prospecto no encontrado' });
    if (isBusy(u)) return res.status(409).json({ success: false, error: 'Ya se están haciendo los reels de prueba de este prospecto.' });
    const photos = Array.isArray(req.body?.photos) ? req.body.photos : [];
    if (photos.length > GIFT_MAX_PHOTOS) return res.status(400).json({ success: false, error: `Máximo ${GIFT_MAX_PHOTOS} fotos.` });
    if (photos.some(x => typeof x !== 'string' || x.length > MAX_PHOTO_CHARS || !PHOTO_RE.test(x))) return res.status(400).json({ success: false, error: 'Alguna foto no es válida (JPG, PNG o WebP de hasta 3 MB).' });
    enqueue(u, { photos });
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
    if (event === 'delivered') { try { markProspectCaseOutcome(out.username, out.status, casesOpt); } catch {} }
    res.json({ success: true, prospect: out });
  });

  return { enqueueGift: enqueue, giftJobs: jobs };
}
