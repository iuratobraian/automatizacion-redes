/**
 * video-compat.mjs — Deja un video listo para Instagram/TikTok: contenedor MP4, video H.264
 * yuv420p con medidas pares y 30 fps constantes, audio AAC 48 kHz, moov al inicio.
 *
 * Decide por el CÓDEC REAL (ffprobe), no por la extensión: la Fábrica graba con MediaRecorder y
 * en navegadores sin H.264 (Chromium de Linux, Electron) sale VP9/Opus dentro de un «.mp4».
 * Antes el puente y los publicadores veían «.mp4» y lo subían tal cual.
 *
 * Usado por: agency-routes.mjs (save-production), ig-publisher.mjs, tiktok-publisher.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATIC_FFMPEG = path.join(__dirname, 'fabrica de reels', 'node_modules', 'ffmpeg-static', 'ffmpeg');

/**
 * Borra los archivos de una carpeta temporal con más de `maxAgeMs` de antigüedad (por defecto 2 días).
 * Los publicadores descargan y convierten cada video en .agent/tmp-media y nunca los borraban: semanas de
 * publicaciones llenaban el disco. Lo reciente no se toca (puede estar subiéndose ahora).
 */
export function purgeOldFiles(dir, maxAgeMs = 2 * 24 * 60 * 60_000) {
  let removed = 0;
  try {
    const now = Date.now();
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      try {
        const st = fs.statSync(file);
        if (st.isFile() && now - st.mtimeMs > maxAgeMs) { fs.unlinkSync(file); removed++; }
      } catch {}
    }
  } catch {}
  return removed;
}

/** ffmpeg con libx264: el de la variable de entorno, el del sistema o el estático de la Fábrica. */
export function ffmpegBin() {
  const env = process.env.FFMPEG_PATH || process.env.HYPERFRAMES_FFMPEG_PATH;
  if (env && fs.existsSync(env)) return env;
  return 'ffmpeg';
}

/** @returns {Promise<{ format: string, video: object|null, audio: object|null, fps: number }>} */
export async function probeVideo(filePath) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=format_name:stream=codec_type,codec_name,pix_fmt,width,height,avg_frame_rate,r_frame_rate',
    '-of', 'json', filePath
  ], { timeout: 20_000 });
  const parsed = JSON.parse(stdout || '{}');
  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const video = streams.find(s => s.codec_type === 'video') || null;
  const audio = streams.find(s => s.codec_type === 'audio') || null;
  const rate = String(video?.avg_frame_rate || '0/1').split('/').map(Number);
  const fps = rate[1] ? rate[0] / rate[1] : 0;
  return { format: String(parsed.format?.format_name || ''), video, audio, fps };
}

/**
 * Lista de problemas para Instagram (vacía = listo).
 * La grabación del navegador sale con fps variable y a veces muy bajo si la pestaña estuvo
 * oculta: menos de 23 fps promedio se marca para volver a 30 fps constantes.
 */
export function instagramIssues(probe) {
  const v = probe?.video;
  const a = probe?.audio;
  const issues = [];
  if (!/mp4|mov/.test(probe?.format || '')) issues.push(`contenedor ${probe?.format || 'desconocido'}`);
  if (!v) { issues.push('sin pista de video'); return issues; }
  if (v.codec_name !== 'h264') issues.push(`video ${v.codec_name}`);
  if (v.pix_fmt && v.pix_fmt !== 'yuv420p') issues.push(`píxeles ${v.pix_fmt}`);
  if (Number(v.width) % 2 || Number(v.height) % 2) issues.push(`medidas impares ${v.width}x${v.height}`);
  if (probe.fps && probe.fps < 23) issues.push(`${probe.fps.toFixed(1)} fps`);
  if (a && a.codec_name !== 'aac') issues.push(`audio ${a.codec_name}`);
  return issues;
}

/**
 * Devuelve un MP4 compatible. Si el original ya sirve, lo devuelve sin tocar.
 * @param {string} inputPath
 * @param {{ outPath?: string, tmpDir?: string, log?: (m: string) => void, crf?: number }} [opts]
 * @returns {Promise<{ path: string, converted: boolean, issues: string[] }>}
 */
export async function ensureInstagramMp4(inputPath, opts = {}) {
  const log = opts.log || (() => {});
  const probe = await probeVideo(inputPath);
  const issues = instagramIssues(probe);
  const forceNormalize = Boolean(opts.normalize);
  if (!issues.length && !forceNormalize) return { path: inputPath, converted: false, issues };

  const dir = opts.tmpDir || path.dirname(inputPath);
  const stem = path.basename(inputPath).replace(/\.[^.]+$/, '');
  let outPath = opts.outPath || path.join(dir, `${stem}_h264.mp4`);
  if (path.resolve(outPath) === path.resolve(inputPath)) outPath = path.join(dir, `${stem}_h264.mp4`);
  const needsVideoEncode = issues.some(x => x !== `audio ${probe.audio?.codec_name}`);
  const reason = issues.length ? issues.join(', ') : 'normalización -14 LUFS';
  log(`🎬 ${needsVideoEncode ? 'Convirtiendo' : 'Normalizando'} ${path.basename(inputPath)} a H.264/AAC 30 fps -14 LUFS (${reason})...`);

  const af = forceNormalize || opts.loudnorm !== false
    ? ['-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000']
    : [];
  const audioArgs = probe.audio
    ? (!forceNormalize && opts.loudnorm === false && probe.audio.codec_name === 'aac'
        ? ['-c:a', 'copy']
        : [...af, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000'])
    : ['-an'];
  // MediaRecorder graba en rango completo (pc → yuvj420p): se pasa a rango tv, el estándar de las redes
  const vf = 'scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos:out_range=tv,format=yuv420p,fps=30';
  const videoArgs = needsVideoEncode
    ? ['-vf', vf, '-c:v', 'libx264', '-preset', opts.preset || 'medium', '-crf', String(opts.crf ?? 20), '-profile:v', 'high', '-level', '4.2', '-pix_fmt', 'yuv420p', '-color_range', 'tv']
    : ['-c:v', 'copy'];
  const args = ['-y', '-i', inputPath, ...videoArgs, ...audioArgs, ...(probe.audio ? ['-shortest'] : []), '-movflags', '+faststart', outPath];

  const bins = [...new Set([ffmpegBin(), fs.existsSync(STATIC_FFMPEG) ? STATIC_FFMPEG : null].filter(Boolean))];
  let lastErr = null;
  for (const bin of bins) {
    try {
      await execFileAsync(bin, args, { timeout: 600_000, maxBuffer: 8 * 1024 * 1024 });
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
        log(`  ✅ Listo: ${path.basename(outPath)} (${(fs.statSync(outPath).size / 1048576).toFixed(1)} MB)`);
        return { path: outPath, converted: true, issues };
      }
    } catch (err) {
      lastErr = err;
    }
  }
  try { fs.unlinkSync(outPath); } catch {}
  throw new Error(`No se pudo convertir ${path.basename(inputPath)} a H.264: ${lastErr?.message?.split('\n').slice(-2).join(' ') || 'ffmpeg falló'}`);
}

// Topes al publicar. Instagram acepta reels de hasta 300 MB e historias de hasta 100 MB; Cloudinary gratis, 100 MB.
export const MAX_PUBLISH_BYTES = 280 * 1024 * 1024;
export const MAX_SMALL_PUBLISH_BYTES = 95 * 1024 * 1024;
/** Tope para subir por Drive según el tipo de publicación. Por la nube queda el chico: corta a los 60 s. */
export function publishMaxBytes(postType, { viaCloud = false } = {}) {
  return postType === 'story' || viaCloud ? MAX_SMALL_PUBLISH_BYTES : MAX_PUBLISH_BYTES;
}

/** Bitrate de video (kbps) para que `durationSec` de video + audio de 128k entren en `maxBytes` con margen. */
export function videoKbpsForSize(maxBytes, durationSec) {
  const secs = Math.max(1, Number(durationSec) || 1);
  const totalKbps = Math.floor((maxBytes * 8 * 0.9) / secs / 1000);
  return Math.max(600, Math.min(8000, totalKbps - 128));
}

/**
 * Video listo para publicar por la API: H.264/AAC y de hasta `maxBytes`.
 * Los videos largos que exporta la Fábrica salen en VP9 y pesan cientos de MB: se recomprimen con el
 * bitrate justo para entrar. El resultado queda al lado del original (`<nombre>_ig.mp4`, o `_ighd.mp4` con el tope grande) y se reutiliza.
 * @returns {Promise<{ path: string, converted: boolean }>}
 */
export async function ensurePublishableVideo(inputPath, { maxBytes = MAX_SMALL_PUBLISH_BYTES, log = () => {} } = {}) {
  const probe = await probeVideo(inputPath);
  const issues = instagramIssues(probe);
  const size = fs.statSync(inputPath).size;
  if (!issues.length && size <= maxBytes) return { path: inputPath, converted: false };

  // Cada tope tiene su archivo: la copia chica (Cloudinary) nunca se reutiliza para Drive
  const suffix = maxBytes > MAX_SMALL_PUBLISH_BYTES ? '_ighd' : '_ig';
  const outPath = path.join(path.dirname(inputPath), `${path.basename(inputPath).replace(/\.[^.]+$/, '')}${suffix}.mp4`);
  try {
    const st = fs.statSync(outPath);
    if (st.size > 0 && st.size <= maxBytes && st.mtimeMs >= fs.statSync(inputPath).mtimeMs) return { path: outPath, converted: true };
  } catch {}

  const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', inputPath], { timeout: 20_000 });
  const duration = Number(String(stdout).trim()) || 60;
  const bins = [...new Set([ffmpegBin(), fs.existsSync(STATIC_FFMPEG) ? STATIC_FFMPEG : null].filter(Boolean))];
  const vf = 'scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos:out_range=tv,format=yuv420p,fps=30';
  let kbps = videoKbpsForSize(maxBytes, duration);
  let lastErr = null;
  // Se escribe a un temporal y se renombra al final: un corte nunca deja un _ig.mp4 a medias para reutilizar
  const finalPath = outPath;
  const tmpPath = `${finalPath}.${process.pid}-${Date.now()}.tmp.mp4`;
  // Segundo intento con 25 % menos si el primero se pasó del tamaño
  for (let attempt = 0; attempt < 2; attempt++) {
    log(`🎬 Preparando ${path.basename(inputPath)} para publicar (${(size / 1048576).toFixed(0)} MB${issues.length ? `, ${issues.join(', ')}` : ''}) → H.264 ${kbps} kbps...`);
    const args = ['-y', '-i', inputPath, '-vf', vf, '-c:v', 'libx264', '-preset', 'medium',
      '-b:v', `${kbps}k`, '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`, '-profile:v', 'high', '-level', '4.2', '-pix_fmt', 'yuv420p', '-color_range', 'tv',
      ...(probe.audio ? ['-c:a', 'aac', '-b:a', '128k', '-ar', '48000'] : ['-an']), '-movflags', '+faststart', tmpPath];
    for (const bin of bins) {
      try {
        await execFileAsync(bin, args, { timeout: 30 * 60_000, maxBuffer: 8 * 1024 * 1024 });
        lastErr = null;
        break;
      } catch (err) { lastErr = err; }
    }
    if (lastErr) break;
    const outSize = fs.existsSync(tmpPath) ? fs.statSync(tmpPath).size : 0;
    if (outSize > 0 && outSize <= maxBytes) {
      fs.renameSync(tmpPath, finalPath);
      log(`  ✅ Listo: ${path.basename(finalPath)} (${(outSize / 1048576).toFixed(1)} MB)`);
      return { path: finalPath, converted: true };
    }
    kbps = Math.max(600, Math.floor(kbps * 0.75));
  }
  try { fs.unlinkSync(tmpPath); } catch {}
  throw new Error(`No se pudo achicar ${path.basename(inputPath)} para publicar: ${lastErr?.message?.split('\n').slice(-2).join(' ') || 'sigue pesando más del límite'}`);
}
