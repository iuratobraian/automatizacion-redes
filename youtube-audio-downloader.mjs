/**
 * youtube-audio-downloader.mjs — Descarga audio de YouTube como MP3 para la Fábrica de Reels.
 *
 * Reutiliza `runYtDlp` (detección de yt-dlp + --js-runtimes + errores) de viral-script-extractor.mjs
 * y `ffmpegBin` de video-compat.mjs. Pensado para usarse desde:
 *  - `fabrica de reels/server.mjs` (POST /api/agency/admin/fabrica/youtube-audio)
 *  - `agency-routes.mjs` (POST /api/agency/admin/fabrica/youtube-audio)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runYtDlp } from './viral-script-extractor.mjs';
import { ffmpegBin } from './video-compat.mjs';

const execFileAsync = promisify(execFile);

export const MAX_YOUTUBE_AUDIO_SECONDS = 15 * 60;
export const MAX_YOUTUBE_AUDIO_BYTES = 30 * 1024 * 1024;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be'
]);

function httpError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

/**
 * Valida estrictamente que el texto contenga un enlace de video/canción de YouTube (no listas puras ni otros hosts).
 * @param {string} raw
 * @returns {string}
 */
export function validateYoutubeAudioUrl(raw) {
  const text = String(raw || '').trim();
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) throw httpError('Pegá un enlace válido de YouTube.', 400);
  let u;
  try {
    u = new URL(match[0]);
  } catch {
    throw httpError('Pegá un enlace válido de YouTube.', 400);
  }
  if (!/^https?:$/.test(u.protocol)) throw httpError('Pegá un enlace válido de YouTube.', 400);
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    throw httpError('Solo se aceptan enlaces de YouTube (youtube.com, music.youtube.com o youtu.be).', 400);
  }
  const pathname = u.pathname || '/';
  if (pathname === '/playlist') {
    throw httpError('Pegá el enlace de un video o canción de YouTube, no una lista completa.', 400);
  }
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const id = pathname.replace(/^\/+/, '').split('/')[0];
    if (!id) throw httpError('Pegá el enlace de un video o canción de YouTube, no una lista completa.', 400);
  } else if (pathname === '/watch' && !u.searchParams.get('v')) {
    throw httpError('Pegá el enlace de un video o canción de YouTube, no una lista completa.', 400);
  }
  return u.toString();
}

/**
 * Descarga el audio de un video de YouTube y lo convierte a MP3 estéreo 44.1kHz 128kbps.
 * Limpia siempre el directorio temporal.
 */
export async function downloadYoutubeAudio(rawUrl, deps = {}) {
  const url = validateYoutubeAudioUrl(rawUrl);
  const runYtDlpImpl = deps.runYtDlpImpl || runYtDlp;
  const execFileImpl = deps.execFileImpl || execFileAsync;
  const ffmpegPath = deps.ffmpegPath || ffmpegBin();

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-music-'));
  try {
    // Paso A: metadatos y límites
    const metaRaw = await runYtDlpImpl(['-j', '--skip-download', '--no-playlist', '--', url], { timeout: 45_000 });
    const jsonLine = String(metaRaw || '').split('\n').find(l => l.trim().startsWith('{'));
    if (!jsonLine) throw new Error('No se pudieron leer los datos del video de YouTube.');
    let info;
    try {
      info = JSON.parse(jsonLine);
    } catch {
      throw new Error('No se pudieron leer los datos del video de YouTube.');
    }
    if (info.is_live || info.live_status === 'is_live') {
      throw httpError('No se puede usar una transmisión en vivo como música.', 400);
    }
    const duration = Number(info.duration) || 0;
    if (duration > MAX_YOUTUBE_AUDIO_SECONDS) {
      throw httpError('El video dura demasiado (máximo 15 minutos para música de reel).', 400);
    }
    const title = String(info.title || 'Música de YouTube').replace(/[\r\n]+/g, ' ').trim().slice(0, 140) || 'Música de YouTube';
    const channel = String(info.channel || info.uploader || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 100);
    const videoId = String(info.id || '');

    // Paso B: descarga del audio
    await runYtDlpImpl([
      '--no-playlist',
      '-f', 'ba[filesize<100M]/ba/b[filesize<150M]/b',
      '--max-filesize', '150M',
      '-o', path.join(dir, 'audio.%(ext)s'),
      '--', url
    ], { timeout: 180_000 });

    const entry = fs.readdirSync(dir).find(f => f.startsWith('audio.') && !f.endsWith('.part') && !f.endsWith('.ytdl'));
    if (!entry) throw new Error('No se pudo descargar el audio desde YouTube.');
    const src = path.join(dir, entry);

    // Paso C: conversión a MP3 compatible con <audio> y WebAudio decodeAudioData
    const outMp3 = path.join(dir, 'audio-out.mp3');
    await execFileImpl(ffmpegPath, [
      '-y', '-i', src, '-vn', '-ac', '2', '-ar', '44100', '-b:a', '128k',
      '-t', String(MAX_YOUTUBE_AUDIO_SECONDS), outMp3
    ], { timeout: 180_000 });

    if (!fs.existsSync(outMp3)) throw new Error('No se pudo convertir el audio a MP3.');
    const buffer = fs.readFileSync(outMp3);
    if (!buffer.length) throw new Error('El audio descargado está vacío.');
    if (buffer.length > MAX_YOUTUBE_AUDIO_BYTES) {
      throw httpError('El audio es demasiado grande (máximo 30 MB).', 413);
    }

    return {
      buffer,
      mimeType: 'audio/mpeg',
      title,
      channel,
      duration,
      videoId,
      sourceUrl: url
    };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}
