// Validación final de un video ya renderizado (etapa 11 del pipeline): mide con ffmpeg duración, tamaño,
// pista de audio, volumen, silencios largos y pantallas negras. Devuelve datos medidos, no opiniones.
//   probeMedia(file, { ffmpeg, expect: { width, height, minSeconds, needsAudio } }) → { ok, critical[], warnings[], ...medidas }
import { spawn } from 'node:child_process';

function run(bin, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('ffmpeg tardó demasiado al analizar el video')); }, timeoutMs);
    child.stderr.on('data', d => { err += d; if (err.length > 400_000) err = err.slice(-200_000); });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', () => { clearTimeout(timer); resolve(err); });
  });
}

export function parseProbe(log) {
  const dur = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
  const duration = dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : 0;
  const video = /Stream #\d+:\d+[^:]*: Video: [^\n]*?(\d{2,5})x(\d{2,5})/.exec(log);
  const hasAudio = /Stream #\d+:\d+[^:]*: Audio:/.test(log.split('Stream mapping:')[0] || log);
  const maxVol = /max_volume: (-?[\d.]+|-inf) dB/.exec(log);
  const meanVol = /mean_volume: (-?[\d.]+|-inf) dB/.exec(log);
  const silences = [...log.matchAll(/silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g)]
    .map(m => ({ start: Math.max(0, Number(m[1]) - Number(m[2])), end: Number(m[1]), dur: Number(m[2]) }));
  const blacks = [...log.matchAll(/black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)/g)]
    .map(m => ({ start: Number(m[1]), end: Number(m[2]), dur: Number(m[3]) }));
  const toDb = m => (!m ? null : m[1] === '-inf' ? -Infinity : Number(m[1]));
  return {
    duration,
    width: video ? Number(video[1]) : 0,
    height: video ? Number(video[2]) : 0,
    hasAudio,
    maxVolumeDb: toDb(maxVol),
    meanVolumeDb: toDb(meanVol),
    silences,
    blacks
  };
}

export function judgeProbe(m, { width, height, minSeconds = 1, needsAudio = false } = {}) {
  const critical = [];
  const warnings = [];
  if (!(m.duration > 0)) critical.push('El archivo no tiene duración: render incompleto.');
  else if (m.duration < minSeconds - 0.3) critical.push(`Dura ${m.duration.toFixed(1)} s y se esperaban al menos ${minSeconds} s.`);
  if (width && height && (m.width !== width || m.height !== height)) critical.push(`Mide ${m.width}×${m.height} y debía ser ${width}×${height}.`);
  if (needsAudio && !m.hasAudio) critical.push('El video no tiene pista de audio.');
  if (m.hasAudio && m.meanVolumeDb === -Infinity && needsAudio) critical.push('La pista de audio está muda.');
  if (m.maxVolumeDb != null && m.maxVolumeDb > -0.1) warnings.push(`Pico de audio en ${m.maxVolumeDb} dB: posible saturación (clipping).`);
  const longSilence = m.silences.filter(s => s.dur >= 1.5 && s.end < m.duration - 0.2);
  if (needsAudio && longSilence.length) warnings.push(`${longSilence.length} silencio(s) de más de 1,5 s (el primero en ${longSilence[0].start.toFixed(1)} s).`);
  const blackMid = m.blacks.filter(b => b.start > 0.3 && b.end < m.duration - 0.3);
  const blackTotal = m.blacks.reduce((s, b) => s + b.dur, 0);
  if (blackMid.length) critical.push(`Pantalla negra en medio del video (${blackMid[0].start.toFixed(1)}–${blackMid[0].end.toFixed(1)} s).`);
  else if (m.duration > 0 && blackTotal / m.duration > 0.5) critical.push('Más de la mitad del video es pantalla negra.');
  return { ok: critical.length === 0, critical, warnings };
}

export async function probeMedia(file, { ffmpeg = 'ffmpeg', expect = {}, timeoutMs = 120_000 } = {}) {
  const log = await run(ffmpeg, ['-hide_banner', '-nostats', '-i', file,
    '-af', 'volumedetect,silencedetect=n=-45dB:d=0.8', '-vf', 'blackdetect=d=0.5:pix_th=0.02', '-f', 'null', '-'], timeoutMs);
  const m = parseProbe(log);
  return { ...m, ...judgeProbe(m, expect) };
}
