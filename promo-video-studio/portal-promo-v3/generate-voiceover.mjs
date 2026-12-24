import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(process.cwd());
const BASE = path.join(ROOT, 'promo-video-studio', 'portal-promo-v3');
const AUDIO_DIR = path.join(BASE, 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });

// Read GEMINI_API_KEY from voxstudio/.env without logging it
const envPath = path.join(ROOT, 'voxstudio', '.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const keyMatch = envContent.match(/^GEMINI_API_KEY=(.+)$/m);
const apiKey = keyMatch ? keyMatch[1].trim().replace(/^['"]|['"]$/g, '') : '';
if (!apiKey || apiKey.length < 10) {
  throw new Error('GEMINI_API_KEY not found in voxstudio/.env');
}

const { GoogleGenAI } = await import(path.join(ROOT, 'voxstudio', 'node_modules', '@google', 'genai', 'dist', 'index.mjs'))
  .catch(() => import(path.join(ROOT, 'voxstudio', 'node_modules', '@google', 'genai', 'dist', 'node', 'index.mjs')));

const ai = new GoogleGenAI({ apiKey });

const MODEL = 'gemini-2.5-flash-preview-tts';
const VOICE = 'Puck';
const STYLE_WRAPPER = 'Lee este guion como un locutor publicitario humano, joven, cercano, muy enérgico y entusiasta, con acento argentino natural y ritmo ágil (sin sonar robótico ni leer instrucciones): ';

const SCENES = [
  {
    id: 'hook',
    text: '¿Seguís perdiendo ventas porque no llegás a responder mensajes, publicar todos los días o mantener tu tienda al día?',
    gapAfter: 0.22
  },
  {
    id: 'portal',
    text: 'Mirá cómo funciona Karen Studio por dentro. Un equipo real y automatización inteligente trabajando para que tus redes vendan por vos.',
    gapAfter: 0.22
  },
  {
    id: 'panel',
    text: 'Paso uno: entrás a tu propio panel de cliente. Ves seguidores, alcance, vistas e interacciones en tiempo real, y subís tus fotos desde el celular o Drive.',
    gapAfter: 0.22
  },
  {
    id: 'automation',
    text: 'Paso dos: en tu calendario aprobás publicaciones en un toque, mientras los mensajes directos y comentarios se atienden las veinticuatro horas.',
    gapAfter: 0.22
  },
  {
    id: 'ecosystem',
    text: 'Paso tres: conectás tu tienda online, tu landing, tu publicidad y los módulos de tu plan en un solo lugar, sin estrés.',
    gapAfter: 0.24
  },
  {
    id: 'cta',
    text: 'Automatizar tu negocio no es un gasto: es la mejor inversión que podés hacer hoy. Contactanos ahora y llevá tu marca al próximo nivel.',
    gapAfter: 2.40
  }
];

function pcmToWav(pcmBuffer, sampleRate = 24000, numChannels = 1, bitsPerSample = 16) {
  if (pcmBuffer.length >= 12 && pcmBuffer.toString('utf8', 0, 4) === 'RIFF') {
    return pcmBuffer;
  }
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcmBuffer]);
}

function getDuration(filePath) {
  const out = execFileSync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', filePath
  ], { encoding: 'utf8' }).trim();
  return parseFloat(out);
}

async function synthScene(scene) {
  const prompt = `${STYLE_WRAPPER}${scene.text}`;
  const resp = await ai.models.generateContent({
    model: MODEL,
    contents: [{ parts: [{ text: prompt }] }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } }
      }
    }
  });

  const part = resp.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data);
  if (!part?.inlineData?.data) {
    throw new Error(`No audio returned by Gemini TTS for scene "${scene.id}"`);
  }

  const mime = part.inlineData.mimeType || 'audio/pcm;rate=24000';
  const rateMatch = mime.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  const rawBuf = Buffer.from(part.inlineData.data, 'base64');
  const wavBuf = pcmToWav(rawBuf, sampleRate, 1, 16);

  const rawPath = path.join(AUDIO_DIR, `vo_${scene.id}_raw.wav`);
  const trimPath = path.join(AUDIO_DIR, `vo_${scene.id}.wav`);
  fs.writeFileSync(rawPath, wavBuf);

  // Gentle leading/trailing silence trim (-45dB) so no words are clipped
  execFileSync('ffmpeg', [
    '-y', '-i', rawPath,
    '-af', 'silenceremove=start_periods=1:start_duration=0.04:start_threshold=-45dB:detection=peak,areverse,silenceremove=start_periods=1:start_duration=0.06:start_threshold=-45dB:detection=peak,areverse',
    '-ar', '48000', '-ac', '1',
    trimPath
  ], { stdio: 'pipe' });

  const dur = Math.round(getDuration(trimPath) * 1000) / 1000;
  if (!Number.isFinite(dur) || dur < 1.5) {
    // Fallback to untrimmed if ffmpeg filter stripped too much
    execFileSync('ffmpeg', ['-y', '-i', rawPath, '-ar', '48000', '-ac', '1', trimPath], { stdio: 'pipe' });
    const rawDur = Math.round(getDuration(trimPath) * 1000) / 1000;
    return { wavPath: trimPath, duration: rawDur };
  }
  return { wavPath: trimPath, duration: dur };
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

  timelineScenes.push({
    id: sc.id,
    text: sc.text,
    start,
    speechEnd,
    end,
    speechDuration: res.duration,
    totalDuration: Math.round((end - start) * 1000) / 1000
  });

  const delayMs = Math.round(start * 1000);
  ffmpegInputs.push('-i', res.wavPath);
  filterParts.push(`[${i}:a]adelay=${delayMs}|${delayMs},aresample=48000,pan=stereo|c0=c0|c1=c0[v${i}]`);

  console.log(`🎙️ ${sc.id}: ${start.toFixed(2)}s → ${speechEnd.toFixed(2)}s (pad→${end.toFixed(2)}s) | dur=${res.duration.toFixed(2)}s`);
  cursor = end;
}

const totalDuration = Math.round(cursor * 1000) / 1000;
const mixInputs = SCENES.map((_, i) => `[v${i}]`).join('');
const voWav = path.join(AUDIO_DIR, 'voiceover_master.wav');
const filter = `${filterParts.join(';')};${mixInputs}amix=inputs=${SCENES.length}:normalize=0:dropout_transition=0,highpass=f=75,equalizer=f=3000:t=q:w=1.2:g=2.2,equalizer=f=180:t=q:w=1.1:g=1.5,acompressor=threshold=-18dB:ratio=2.8:attack=6:release=80:makeup=2.5,apad=whole_dur=${totalDuration}[out]`;

execFileSync('ffmpeg', [
  '-y', ...ffmpegInputs,
  '-filter_complex', filter,
  '-map', '[out]',
  '-t', String(totalDuration),
  '-ar', '48000', '-ac', '2',
  voWav
], { stdio: 'pipe' });

const timeline = {
  provider: 'gemini-tts',
  model: MODEL,
  voice: VOICE,
  totalDuration,
  leadIn: LEAD_IN,
  scenes: timelineScenes
};

const timelinePath = path.join(BASE, 'timeline.json');
fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2));
console.log(`✅ Gemini Voiceover master ready (${totalDuration.toFixed(2)}s) → ${voWav}`);
console.log(`✅ Timeline saved → ${timelinePath}`);
