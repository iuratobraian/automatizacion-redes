import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(process.cwd());
const BASE = path.join(ROOT, 'promo-video-studio', 'ks-nuevos-2026');
const AUDIO_DIR = path.join(BASE, 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });

const envContent = fs.readFileSync(path.join(ROOT, 'voxstudio', '.env'), 'utf8');
const apiKey = envContent.match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '');
if (!apiKey) throw new Error('Missing GEMINI_API_KEY');

const { GoogleGenAI } = await import(path.join(ROOT, 'voxstudio', 'node_modules', '@google', 'genai', 'dist', 'index.mjs'))
  .catch(() => import(path.join(ROOT, 'voxstudio', 'node_modules', '@google', 'genai', 'dist', 'node', 'index.mjs')));

const ai = new GoogleGenAI({ apiKey });
const MODEL = 'gemini-2.5-flash-preview-tts';
const VOICE = 'Zephyr';

async function synthLine(id, style, text) {
  const outWav = path.join(AUDIO_DIR, `${id}.wav`);
  const resp = await ai.models.generateContent({
    model: MODEL,
    contents: [{ parts: [{ text: `${style}: "${text}"` }] }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } }
      }
    }
  });
  const part = resp.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data);
  if (!part) throw new Error(`No audio returned for ${id}`);
  const rawBuf = Buffer.from(part.inlineData.data, 'base64');
  const rawPcm = path.join(AUDIO_DIR, `${id}.pcm`);
  fs.writeFileSync(rawPcm, rawBuf);
  // Gemini TTS returns 24kHz mono 16-bit PCM -> resample & speed-trim cleanly at 48kHz stereo, strip trailing/leading silence
  execFileSync('ffmpeg', [
    '-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', rawPcm,
    '-af', 'silenceremove=start_periods=1:start_threshold=-42dB:detection=peak,areverse,silenceremove=start_periods=1:start_threshold=-42dB:detection=peak,areverse,loudnorm=I=-15:TP=-1.5',
    '-ar', '48000', '-ac', '2', outWav
  ], { stdio: 'ignore' });
  fs.unlinkSync(rawPcm);
  const durStr = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', outWav], { encoding: 'utf8' }).trim();
  console.log(`🎙️ ${id}: ${Number(durStr).toFixed(2)}s`);
  return { id, path: outWav, duration: Number(durStr) };
}

const STYLE_TENSE = 'Lee con tono argentino joven, directo y urgente, como un hook de anuncio que frena el scroll, ritmo rápido y natural';
const STYLE_SOL = 'Lee como una locutora publicitaria argentina moderna, clara, segura y entusiasta, con ritmo ágil y cercano';

const lines = [
  // SPOT 1 (24s Full Agency KS Marketing)
  ['s1_hook', STYLE_TENSE, '¿Mensajes sin leer, planillas por todos lados, y cero tiempo libre?'],
  ['s1_pivot', STYLE_SOL, 'En Agencia KS Marketing resolvemos todo en un solo equipo.'],
  ['s1_srv1', STYLE_SOL, 'Manejamos tus redes, creamos tu tienda online con dominio gratis, y lanzamos tu landing con WhatsApp.'],
  ['s1_srv2', STYLE_SOL, 'Activamos anuncios en Meta y Google, te posicionamos en Google Maps, y armamos sistemas y bots veinticuatro siete a tu medida.'],
  ['s1_free', STYLE_SOL, 'Aprobás todo desde tu panel privado y recuperás tu tiempo. Contactanos.'],

  // SPOT 2 (18s Fast Problem->Solution)
  ['s2_hook', STYLE_TENSE, '¿Son las once de la noche y seguís pasando precios y cargando pedidos a mano?'],
  ['s2_sol1', STYLE_SOL, 'Con Agencia KS Marketing, tu tienda vende sola, Google Maps te trae clientes del barrio, y nuestro equipo maneja tus redes y campañas.'],
  ['s2_free', STYLE_SOL, 'Dejá lo operativo en piloto automático y volvé a disfrutar tu vida. Contactanos.']
];

const meta = {};
for (const [id, style, text] of lines) {
  meta[id] = await synthLine(id, style, text);
}
fs.writeFileSync(path.join(AUDIO_DIR, 'vo_meta.json'), JSON.stringify(meta, null, 2));
console.log('✅ Voiceovers generated and measured.');
