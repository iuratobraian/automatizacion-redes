import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(process.cwd());
const BASE = path.join(ROOT, 'promo-video-studio', 'portal-promo-v4');
const AUDIO_DIR = path.join(BASE, 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });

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

const MODEL = 'gemini-3.8-flash-tts';
const VOICE = 'Zephyr';
const STYLE_WRAPPER = 'Lee este guion como una locutora publicitaria argentina joven, carismática, brillante y súper enérgica, con ritmo ágil y natural (sin sonar robótica ni leer instrucciones): ';

const SCENES = [
  {
    id: 'contrast',
    text: '¿Cuántas horas por semana perdés tratando de hacer todo solo en tus redes y tu tienda? Ese tiempo vale oro.',
    gapAfter: 0.20
  },
  {
    id: 'before_after',
    text: 'Mirá el antes y después cuando pasás a Karen Studio: imagen profesional, estrategia real y tu negocio vendiendo incluso mientras dormís.',
    gapAfter: 0.20
  },
  {
    id: 'mobile_control',
    text: 'Desde tu celular controlás todo en tu panel de cliente: métricas reales, objetivos del mes y cada avance en la palma de tu mano.',
    gapAfter: 0.20
  },
  {
    id: 'avatar_solutions',
    text: 'Subís tu material, generás contenido con tu avatar real, y conectás tu tienda online, publicidad y automatizaciones en un solo ecosistema.',
    gapAfter: 0.20
  },
  {
    id: 'roi_cta',
    text: 'Dejá de gastar energía y empezá a invertir en escalar. Karen Studio es la mejor inversión para tu negocio. ¡Contactanos hoy!',
    gapAfter: 2.35
  }
];

function pcmToWav(pcmBuffer, sampleRate = 24000, numChannels = 1, bitsPerSample = 16) {
  if (pcmBuffer.length >= 12 && pcmBuffer.toString('utf8', 0, 4) === 'RIFF') return pcmBuffer;
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  header.write('RIFF', 0); header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8); header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32); header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36); header.writeUInt32LE(dataSize, 40);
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
  const trimPath = path.join(AUDIO_DIR, `vo_${scene.id}.wav`);
  if (fs.existsSync(trimPath) && fs.statSync(trimPath).size > 20000) {
    const dur = Math.round(getDuration(trimPath) * 1000) / 1000;
    if (Number.isFinite(dur) && dur >= 1.5) {
      console.log(`♻️ Reusing existing ${scene.id} (${dur.toFixed(2)}s)`);
      return { wavPath: trimPath, duration: dur };
    }
  }
  const resp = await ai.models.generateContent({
    model: MODEL,
    contents: [{
      role: 'user',
      parts: [{
        text: scene.text,
        speechMetadata: {
          style: 'Locutora publicitaria argentina joven, carismática, brillante y muy enérgica, con ritmo ágil y natural'
        }
      }]
    }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } }
    }
  });
  const part = resp.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data);
  if (!part?.inlineData?.data) throw new Error(`No audio returned for scene "${scene.id}"`);

  const mime = part.inlineData.mimeType || 'audio/pcm;rate=24000';
  const rateMatch = mime.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  const wavBuf = pcmToWav(Buffer.from(part.inlineData.data, 'base64'), sampleRate, 1, 16);

  const rawPath = path.join(AUDIO_DIR, `vo_${scene.id}_raw.wav`);
  fs.writeFileSync(rawPath, wavBuf);

  execFileSync('ffmpeg', [
    '-y', '-i', rawPath,
    '-af', 'silenceremove=start_periods=1:start_duration=0.04:start_threshold=-45dB:detection=peak,areverse,silenceremove=start_periods=1:start_duration=0.06:start_threshold=-45dB:detection=peak,areverse',
    '-ar', '48000', '-ac', '1',
    trimPath
  ], { stdio: 'pipe' });

  const dur = Math.round(getDuration(trimPath) * 1000) / 1000;
  if (!Number.isFinite(dur) || dur < 1.5) {
    execFileSync('ffmpeg', ['-y', '-i', rawPath, '-ar', '48000', '-ac', '1', trimPath], { stdio: 'pipe' });
    return { wavPath: trimPath, duration: Math.round(getDuration(trimPath) * 1000) / 1000 };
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
const filter = `${filterParts.join(';')};${mixInputs}amix=inputs=${SCENES.length}:normalize=0:dropout_transition=0,highpass=f=85,equalizer=f=3400:t=q:w=1.2:g=2.4,acompressor=threshold=-18dB:ratio=2.8:attack=6:release=75:makeup=2.5,apad=whole_dur=${totalDuration}[out]`;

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
fs.writeFileSync(path.join(BASE, 'timeline.json'), JSON.stringify(timeline, null, 2));
console.log(`✅ Gemini Zephyr Voiceover ready (${totalDuration.toFixed(2)}s) → ${voWav}`);
