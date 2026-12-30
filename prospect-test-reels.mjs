/**
 * prospect-test-reels.mjs — Material y trabajo de la Fábrica para los REELS DE PRUEBA de un prospecto.
 *
 * 1) Fotos: las sube el admin, o salen de la API oficial, o del scraper (Instagram del prospecto con la
 *    cuenta de la agencia). Sin ninguna foto, video de stock del rubro.
 * 2) Cada foto se vuelve un clip vertical de 4,5 s con movimiento suave (fondo desenfocado si no es vertical).
 * 3) Se arma el trabajo de la Fábrica oculta (fabrica-auto-render.mjs): 3 grupos de clips = 3 reels, cada uno
 *    con el guion del agente. La Fábrica los produce con Director + Premium, igual que el contenido de un cliente,
 *    y los entrega a la ruta de guardado del prospecto.
 */
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { reelToFactoryIdea, TEST_REELS } from './prospect-reel-agent.mjs';

export const CLIPS_PER_REEL = 3;
export const CLIP_SECONDS = 4.5;
export const MAX_SCRAPED_PHOTOS = 6;
export const CLIP_FILE_RE = /^r[0-9]c[0-9]\.mp4$/;
const IMG_TYPES = /^image\/(jpeg|png|webp)$/;

/** Baja imágenes (miniaturas del CDN de Instagram) como data URL. Las que fallan se saltean. */
export async function downloadImages(urls = [], { max = MAX_SCRAPED_PHOTOS, fetchImpl = fetch } = {}) {
  const out = [];
  for (const url of urls) {
    if (out.length >= max) break;
    if (!/^https:\/\//i.test(String(url || ''))) continue;
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
      const type = String(res.headers.get('content-type') || '').split(';')[0];
      if (!res.ok || !IMG_TYPES.test(type)) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 4_000 || buf.length > 3_000_000) continue;
      out.push(`data:${type};base64,${buf.toString('base64')}`);
    } catch { /* esa foto no se pudo bajar: sigue con las demás */ }
  }
  return out;
}

/**
 * Mira la cuenta del prospecto con el scraper: fotos de sus publicaciones (no videos) y los datos para el
 * diagnóstico (bio, textos, seguidores). scrape = scrapeInstagramAccount ya configurado con el navegador.
 */
export async function scrapeProspect(p, { scrape, max = MAX_SCRAPED_PHOTOS, fetchImpl = fetch } = {}) {
  const snap = await scrape({ handle: p.username, maxPosts: 12 });
  const posts = Array.isArray(snap?.visiblePosts) ? snap.visiblePosts : [];
  // La miniatura viene como mediaUrl (lo que se ve en la grilla) o thumbnailUrl (lo que capturó de la API de Instagram)
  const img = x => x?.thumbnailUrl || x?.mediaUrl || '';
  const top = Array.isArray(snap?.insights?.topPosts) ? snap.insights.topPosts : [];
  const all = [...posts, ...top];
  const photosFirst = [...all.filter(x => x?.type !== 'reel' && x?.format !== 'reel'), ...all].map(img).filter(Boolean);
  const photos = await downloadImages([...new Set(photosFirst)], { max, fetchImpl });
  return {
    photos,
    profile: {
      name: snap?.profileName || '',
      bio: snap?.bio || '',
      followers: snap?.followers ?? null,
      postsTotal: snap?.postsTotal ?? null,
      captions: posts.map(x => x?.caption).filter(Boolean).slice(0, 8)
    }
  };
}

/** Movimientos que se alternan entre clips: acercar, alejar y paneos lentos. */
const MOTIONS = [
  "z='min(zoom+0.0011,1.14)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
  "z='if(eq(on,0),1.14,max(zoom-0.0011,1))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
  "z='1.12':x='(iw-iw/zoom)*on/135':y='ih/2-(ih/zoom/2)'",
  "z='1.12':x='(iw-iw/zoom)*(1-on/135)':y='ih/2-(ih/zoom/2)'"
];
export function photoClipArgs(src, out, variant = 0, seconds = CLIP_SECONDS) {
  const frames = Math.round(seconds * 30);
  const motion = MOTIONS[variant % MOTIONS.length].replaceAll('135', String(frames));
  const fc = '[0]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=28:2,eq=brightness=-0.08[bg];'
    + '[0]scale=1080:1920:force_original_aspect_ratio=decrease[fg];'
    + `[bg][fg]overlay=(W-w)/2:(H-h)/2,scale=1620:2880,zoompan=${motion}:d=${frames}:s=1080x1920:fps=30,format=yuv420p`;
  return ['-v', 'error', '-y', '-i', src, '-filter_complex', fc, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-movflags', '+faststart', '-an', out];
}

function runFfmpeg(ffmpegPath, args, timeout = 120_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'], timeout });
    let err = '';
    child.stderr.on('data', d => { err = (err + d).slice(-400); });
    child.on('error', reject);
    child.on('close', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg: ${err.trim() || `código ${code}`}`))));
  });
}

/** Qué foto va en cada clip: cada reel arranca con una foto distinta y se reparte todo el material. */
export function photoOrder(nPhotos, reels = TEST_REELS, perReel = CLIPS_PER_REEL) {
  if (!nPhotos) return [];
  return Array.from({ length: reels }, (_, r) => Array.from({ length: perReel }, (_, k) => (r * perReel + k + r) % nPhotos));
}

/**
 * Escribe los clips de las fotos en dir: r<reel>c<clip>.mp4. Devuelve [[archivo, ...] por reel].
 * photos = data URLs. Sin fotos devuelve [] (el que llama pone stock).
 */
export async function buildPhotoClips(photos = [], dir, { ffmpegPath = 'ffmpeg', run = runFfmpeg } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const srcs = [];
  for (const [i, d] of photos.entries()) {
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/i.exec(String(d || ''));
    if (!m) continue;
    const file = path.join(dir, `foto-${i}.${m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase()}`);
    fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
    srcs.push(file);
  }
  const order = photoOrder(srcs.length);
  const out = [];
  for (const [r, list] of order.entries()) {
    const files = [];
    for (const [k, idx] of list.entries()) {
      const name = `r${r}c${k}.mp4`;
      await run(ffmpegPath, photoClipArgs(srcs[idx], path.join(dir, name), r + k));
      files.push(name);
    }
    out.push(files);
  }
  for (const s of srcs) fs.rmSync(s, { force: true });
  return out;
}

/**
 * Trabajo para fabrica-auto-render.mjs. groups = [[archivo, ...] por reel] servidos en mediaBase/<archivo>.
 * La idea va en el primer clip: la Fábrica une los clips del grupo en un reel con ese guion.
 */
export function buildProspectFactoryJob({ p, plan, groups, mediaBase, baseUrl, saveUrl, businessName = '' }) {
  const videos = [];
  groups.forEach((files, r) => {
    const reel = plan.reels[r];
    if (!reel) return;
    files.forEach((file, k) => {
      videos.push({
        id: `r${r}c${k}`,
        url: `${mediaBase}/${file}`,
        name: file,
        notes: '',
        idea: k === 0 ? reelToFactoryIdea(reel) : null,
        groupId: files.length > 1 ? `prueba-${r}` : '',
        clipIndex: k
      });
    });
  });
  return {
    clientId: '',
    businessName: businessName || p.fullName || p.username,
    handle: `@${p.username}`,
    topic: p.category || p.niche || '',
    kind: 'reel',
    videos,
    slots: [],
    storySlots: [],
    autoPublish: false,
    isFactoryAvatarReel: false,
    preferTemplates: [],
    avoidTemplates: [],
    baseUrl,
    saveUrl
  };
}

/** Número de reel (0, 1, 2) a partir del clip principal que informa la Fábrica al guardar. */
export const reelIndexOf = sourceId => {
  const m = /^r([0-9])c[0-9]$/.exec(String(sourceId || ''));
  return m ? Number(m[1]) : -1;
};

/**
 * Lanza la Fábrica oculta con el trabajo y espera a que termine. Devuelve { code, saved[], lastError }.
 * Mismo protocolo que la cola de contenido: cada pieza guardada llega como línea SAVED:{json}.
 */
export function runFactoryJob(jobFile, { runner, profileDir, token, cwd, timeoutMs = 30 * 60_000, onLog = () => {} }) {
  return new Promise(resolve => {
    const child = spawn('node', [runner, `--job=${jobFile}`, `--profile-dir=${profileDir}`], { cwd, env: { ...process.env, FACTORY_TOKEN: token } });
    const saved = [];
    let lastError = '';
    let buffer = '';
    const onText = chunk => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const m = line.match(/^SAVED:(\{.*\})$/);
        if (m) { try { saved.push(JSON.parse(m[1])); } catch {} continue; }
        if (/^❌|error/i.test(line)) lastError = line.slice(0, 240);
        onLog(line);
      }
    };
    child.stdout.on('data', onText);
    child.stderr.on('data', onText);
    let done = false;
    const finish = code => { if (done) return; done = true; clearTimeout(timer); resolve({ code, saved, lastError }); };
    const timer = setTimeout(() => { lastError = 'La Fábrica tardó demasiado y se cortó.'; try { child.kill(); } catch {} }, timeoutMs);
    child.on('error', e => { lastError = e.message; finish(1); });
    child.on('close', code => finish(code));
  });
}
