/**
 * Corta un video de avatar (~10 s, 3 frases con pausas) en un clip por frase.
 * Cada clip queda en la carpeta Avatar con su frase, así la Fábrica y el bot saben qué dice cada uno.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const execFileAsync = promisify(execFile);

/** Lee los silencios que reporta `silencedetect` de ffmpeg. */
export function parseSilences(stderr = '') {
  const out = [];
  let open = null;
  for (const line of String(stderr).split('\n')) {
    const s = line.match(/silence_start:\s*(-?[\d.]+)/);
    if (s) { open = Math.max(0, Number(s[1])); continue; }
    const e = line.match(/silence_end:\s*([\d.]+)/);
    if (e && open != null) { out.push({ start: open, end: Number(e[1]) }); open = null; }
  }
  return out;
}

/**
 * Elige los cortes: las (n-1) pausas interiores más largas. Devuelve n tramos con un poco de aire
 * antes y después de cada frase, o null si no hay pausas suficientes.
 */
export function phraseSegmentsFromSilences(silences, duration, { phrases = 3, pad = 0.1, edge = 0.35, minSeg = 0.8 } = {}) {
  const dur = Number(duration) || 0;
  if (dur <= 0 || phrases < 2) return null;
  const interior = (silences || []).filter(s => s.start > edge && s.end < dur - edge && s.end > s.start);
  if (interior.length < phrases - 1) return null;
  const cuts = [...interior].sort((a, b) => (b.end - b.start) - (a.end - a.start)).slice(0, phrases - 1)
    .sort((a, b) => a.start - b.start);
  // Silencio al principio y al final (si lo hay) se recorta
  const lead = (silences || []).find(s => s.start <= 0.05);
  const tail = (silences || []).find(s => s.end >= dur - 0.05 && s.start > 0);
  const bounds = [lead ? Math.max(0, lead.end - pad) : 0];
  const ends = [];
  for (const c of cuts) {
    ends.push(Math.min(dur, c.start + pad));
    bounds.push(Math.max(0, c.end - pad));
  }
  ends.push(tail ? Math.min(dur, tail.start + pad) : dur);
  const segs = bounds.map((start, i) => ({ start: Number(start.toFixed(2)), end: Number(ends[i].toFixed(2)) }));
  // `minSeg`: 0,8 s para frases; las palabras sueltas de MI clon («vos») duran menos.
  return segs.every(s => s.end - s.start >= minSeg) ? segs : null;
}

async function probeDuration(file) {
  const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { timeout: 20_000 });
  return Number(String(stdout).trim()) || 0;
}

async function detectSilences(file, noise, minDur, { bandpass = false } = {}) {
  const af = bandpass
    ? `highpass=f=200,lowpass=f=3200,silencedetect=noise=${noise}:d=${minDur}`
    : `silencedetect=noise=${noise}:d=${minDur}`;
  const { stderr } = await execFileAsync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn',
    '-af', af, '-f', 'null', '-'], { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 });
  return parseSilences(stderr);
}

/**
 * Corta `file` en un clip por frase. Devuelve [{ file, phrase, index, start, end }] o [] si no se pudo
 * (por ejemplo, el avatar no hizo las pausas): en ese caso se guarda el video entero como antes.
 */
export async function splitAvatarVideo(file, phrases = [], { outDir = path.dirname(file), minSeg = 0.8 } = {}) {
  const n = phrases.length;
  if (n < 2 || !fs.existsSync(file)) return [];
  const dur = await probeDuration(file).catch(() => 0);
  if (dur < n * 1.2) return [];
  let segs = null;
  // Primero pasadas limpias; si hay ruido ambiente (playa, viento, calle) filtra la banda de voz (200–3200 Hz)
  const passes = [
    ['-35dB', 0.25, false],
    ['-30dB', 0.18, false],
    ['-26dB', 0.15, false],
    ['-28dB', 0.20, true],
    ['-24dB', 0.16, true],
    ['-20dB', 0.14, true],
    ['-17dB', 0.12, true]
  ];
  for (const [noise, d, bandpass] of passes) {
    segs = phraseSegmentsFromSilences(await detectSilences(file, noise, d, { bandpass }).catch(() => []), dur, { phrases: n, minSeg });
    if (segs) break;
  }
  if (!segs) return [];
  const base = path.basename(file).replace(/\.[^.]+$/, '');
  const parts = [];
  try {
    for (let i = 0; i < segs.length; i++) {
      const out = path.join(outDir, `${base}-frase${i + 1}.mp4`);
      await execFileAsync('ffmpeg', ['-y', '-v', 'error', '-ss', String(segs[i].start), '-i', file,
        '-t', String((segs[i].end - segs[i].start).toFixed(2)),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { timeout: 120_000 });
      parts.push({ file: out, phrase: phrases[i], index: i, start: segs[i].start, end: segs[i].end });
    }
  } catch {
    for (const p of parts) { try { fs.unlinkSync(p.file); } catch {} }
    return [];
  }
  return parts;
}
