import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const BASE = path.resolve(process.cwd(), 'promo-video-studio', 'portal-promo-v2');
const AUDIO_DIR = path.join(BASE, 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });

const VOICE = 'es-AR-TomasNeural';
const PITCH = '+3Hz';
const RATE = '+13%';

const SCENES = [
  {
    id: 'hook',
    text: '¿Seguís perdiendo ventas por no llegar a responder mensajes, publicar todos los días o actualizar tu tienda?',
    gapAfter: 0.24
  },
  {
    id: 'portal',
    text: '¡Dejá de trabajar para tus redes y hacé que trabajen para vos! Conocé el portal de Karen Studio.',
    gapAfter: 0.24
  },
  {
    id: 'panel',
    text: 'Desde tu propio panel de cliente ves tus objetivos en tiempo real, subís material desde el celu o Drive, y mirás crecer tu marca.',
    gapAfter: 0.22
  },
  {
    id: 'automation',
    text: 'Calendario listo para aprobar en un toque, y mensajes directos atendidos para convertir consultas en clientes las veinticuatro horas.',
    gapAfter: 0.22
  },
  {
    id: 'ecosystem',
    text: 'Tu tienda online, landing page, publicidad y automatizaciones conectadas en un solo lugar. ¡Todo bajo control, sin estrés!',
    gapAfter: 0.26
  },
  {
    id: 'cta',
    text: 'Automatizar tu negocio no es un gasto: es la mejor inversión que podés hacer hoy. Entrá a karenstudio punto com y armá tu plan ahora.',
    gapAfter: 2.35 // Extra hold for glowing KS logo + CTA outro
  }
];

const xmlSafe = s => String(s || '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

async function synthScene(scene) {
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, { wordBoundaryEnabled: true });
    const { audioStream, metadataStream } = tts.toStream(xmlSafe(scene.text), { pitch: PITCH, rate: RATE });
    const chunks = [];
    const wordTimings = [];
    if (metadataStream) {
      metadataStream.on('data', c => {
        try {
          const parsed = JSON.parse(Buffer.isBuffer(c) ? c.toString('utf8') : String(c));
          const list = Array.isArray(parsed?.Metadata) ? parsed.Metadata : (Array.isArray(parsed) ? parsed : [parsed]);
          for (const entry of list) {
            if (entry?.Type !== 'WordBoundary' || !entry?.Data) continue;
            const txt = String(entry.Data.text?.Text || '').trim();
            const off = Number(entry.Data.Offset);
            const dur = Number(entry.Data.Duration);
            if (txt && Number.isFinite(off) && Number.isFinite(dur)) {
              wordTimings.push({
                text: txt,
                start: Math.round((off / 1e7) * 1000) / 1000,
                end: Math.round(((off + dur) / 1e7) * 1000) / 1000
              });
            }
          }
        } catch {}
      });
      metadataStream.on('error', () => {});
    }
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout synth ${scene.id}`)), 45000);
      audioStream.on('data', c => chunks.push(c));
      audioStream.on('end', () => { clearTimeout(timer); resolve(); });
      audioStream.on('close', () => { clearTimeout(timer); resolve(); });
      audioStream.on('error', e => { clearTimeout(timer); reject(e); });
    });
    const mp3Path = path.join(AUDIO_DIR, `vo_${scene.id}.mp3`);
    fs.writeFileSync(mp3Path, Buffer.concat(chunks));

    const durRaw = execFileSync('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1', mp3Path
    ], { encoding: 'utf8' }).trim();
    const duration = Math.round(parseFloat(durRaw) * 1000) / 1000;
    return { mp3Path, duration, wordTimings };
  } finally {
    try { tts.close(); } catch {}
  }
}

const LEAD_IN = 0.25;
let cursor = LEAD_IN;
const timelineScenes = [];
const ffmpegInputs = [];
const filterParts = [];

for (let i = 0; i < SCENES.length; i++) {
  const sc = SCENES[i];
  const res = await synthScene(sc);
  const start = Math.round(cursor * 1000) / 1000;
  const speechEnd = Math.round((start + res.duration) * 1000) / 1000;
  const end = Math.round((speechEnd + sc.gapAfter) * 1000) / 1000;
  const words = res.wordTimings.map(w => ({
    text: w.text,
    start: Math.round((start + w.start) * 1000) / 1000,
    end: Math.round((start + w.end) * 1000) / 1000
  }));

  timelineScenes.push({
    id: sc.id,
    text: sc.text,
    start,
    speechEnd,
    end,
    speechDuration: res.duration,
    totalDuration: Math.round((end - start) * 1000) / 1000,
    words
  });

  const delayMs = Math.round(start * 1000);
  ffmpegInputs.push('-i', res.mp3Path);
  filterParts.push(`[${i}:a]adelay=${delayMs}|${delayMs},aresample=48000,pan=stereo|c0=c0|c1=c0[v${i}]`);

  console.log(`🎙️ ${sc.id}: ${start.toFixed(2)}s → ${speechEnd.toFixed(2)}s (pad→${end.toFixed(2)}s) | ${words.length} words`);
  cursor = end;
}

const totalDuration = Math.round(cursor * 1000) / 1000;
const mixInputs = SCENES.map((_, i) => `[v${i}]`).join('');
const voWav = path.join(AUDIO_DIR, 'voiceover_master.wav');
const filter = `${filterParts.join(';')};${mixInputs}amix=inputs=${SCENES.length}:normalize=0:dropout_transition=0,highpass=f=85,equalizer=f=3200:t=q:w=1.2:g=3,acompressor=threshold=-16dB:ratio=3:attack=5:release=60:makeup=3,apad=whole_dur=${totalDuration}[out]`;

execFileSync('ffmpeg', [
  '-y', ...ffmpegInputs,
  '-filter_complex', filter,
  '-map', '[out]',
  '-t', String(totalDuration),
  '-ar', '48000', '-ac', '2',
  voWav
], { stdio: 'pipe' });

const timeline = {
  voice: VOICE,
  pitch: PITCH,
  rate: RATE,
  totalDuration,
  leadIn: LEAD_IN,
  scenes: timelineScenes
};

const timelinePath = path.join(BASE, 'timeline.json');
fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2));
console.log(`✅ Voiceover master ready (${totalDuration.toFixed(2)}s) → ${voWav}`);
console.log(`✅ Timeline saved → ${timelinePath}`);
