#!/usr/bin/env node
/**
 * cartoon-story-bot.mjs — Historias de dibujos animados en video vertical con la API de Google (Gemini Omni Flash).
 * ─────────────────────────────────────────────────────────────
 * Por qué no Flow: flow.google.com no tiene API pública, y Google apagó Veo 3.1 en la API el 22/10/2026.
 * Su reemplazo es `gemini-omni-1.2-flash` en la Interactions API (POST /v1beta/interactions): clips de 3 a 15 s,
 * 9:16, con audio, hasta 6 imágenes de referencia para que el personaje no cambie entre escenas. Sin cupo gratis.
 *
 * Uso:
 *   node cartoon-story-bot.mjs --idea="un zorro que le tiene miedo a la oscuridad"   → escribe la historia (JSON)
 *   node cartoon-story-bot.mjs --historia=cartoon-stories/x.json                    → muestra plan y costo (no gasta)
 *   node cartoon-story-bot.mjs --historia=cartoon-stories/x.json --confirmar        → genera clips + video final
 *   Opciones: --resolucion=720p · --salida=<carpeta> · --rehacer=<n° de escena> (vuelve a pagar desde esa escena)
 *   Si se corta a mitad de camino, volver a correr lo mismo: las escenas ya generadas se reutilizan sin pagar.
 *
 * Continuidad: cada escena recibe las imágenes de los personajes (si las hay) y el último cuadro de la escena
 * anterior, y repite la "biblia" de estilo y personajes en el texto. Al final ffmpeg une los clips.
 * Clave: GEMINI_API_KEY (entorno, .env.local o ../aurora-os/.env.aurora). Modelo: OMNI_VIDEO_MODEL.
 */
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { geminiTextModels, shouldTryNextModel } from './gemini-models.mjs';
import { rulesText, momentRanges, shapeEpisode } from './cartoon-script-rules.mjs';

const execFileAsync = promisify(execFile);
const DIR = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://generativelanguage.googleapis.com/v1beta';
export const VIDEO_MODEL = process.env.OMNI_VIDEO_MODEL || 'gemini-omni-1.2-flash';
export const STORIES_DIR = path.join(DIR, 'cartoon-stories');
/** US$ por segundo según la tabla de Google (estimado; revisar aistudio.google.com/docs/pricing). */
export const PRICE_PER_SECOND = { '360p': 0.023, '720p': 0.07, '1080p': 0.104, '4k': 0.209 };
const MAX_REF_IMAGES = 6;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── Clave ────────────────────────────────────────────────────
export function loadGeminiKey(env = process.env) {
  if (env.GEMINI_API_KEY?.trim()) return env.GEMINI_API_KEY.trim();
  for (const p of ['.env.local', '.env', '../.env.local', '../aurora-os/.env.aurora']) {
    const file = path.resolve(DIR, p);
    if (!fs.existsSync(file)) continue;
    const m = fs.readFileSync(file, 'utf8').match(/^(?:export\s+)?GEMINI_API_KEY=(.+)$/m);
    if (m?.[1]?.trim()) return m[1].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return '';
}

// ── Historia: validación y textos ────────────────────────────
export function clampDuration(sec) {
  const n = Math.round(Number(sec) || 8);
  return Math.min(15, Math.max(3, n));
}

/** Valida y completa la historia. Tira error con un mensaje claro si falta algo. */
export function normalizeStory(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const escenas = Array.isArray(s.escenas) ? s.escenas : [];
  if (!escenas.length) throw new Error('La historia no tiene "escenas".');
  if (escenas.length > 12) throw new Error('Máximo 12 escenas por historia (cada una es un clip pago).');
  const resolucion = PRICE_PER_SECOND[s.resolucion] ? s.resolucion : '720p';
  return {
    titulo: String(s.titulo || 'Historia sin título').slice(0, 120),
    estilo: String(s.estilo || 'animación 3D estilo película infantil, colores vivos, luz suave, expresiones exageradas'),
    idioma: String(s.idioma || 'español latino neutro'),
    formato: s.formato === '16:9' ? '16:9' : '9:16',
    resolucion,
    ...(s.logline ? { logline: String(s.logline).trim().slice(0, 300) } : {}),
    personajes: (Array.isArray(s.personajes) ? s.personajes : []).slice(0, 4).map(p => ({
      ...(p?.id ? { id: String(p.id).slice(0, 80) } : {}),
      nombre: String(p?.nombre || '').trim(),
      descripcion: String(p?.descripcion || '').trim(),
      ...(p?.filename ? { filename: path.basename(String(p.filename)) } : {}),
      imagenes: (Array.isArray(p?.imagenes) ? p.imagenes : []).map(String).slice(0, 3)
    })).filter(p => p.nombre),
    escenas: escenas.map((e, i) => {
      if (!String(e?.accion || '').trim()) throw new Error(`La escena ${i + 1} no tiene "accion".`);
      const enEscena = (Array.isArray(e?.enEscena) ? e.enEscena : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 4);
      return {
        ...(e?.lugar ? { lugar: String(e.lugar).trim().slice(0, 300) } : {}),
        ...(enEscena.length ? { enEscena } : {}),
        ...(e?.causa ? { causa: String(e.causa).trim().slice(0, 240) } : {}),
        ...(e?.fin ? { fin: String(e.fin).trim().slice(0, 300) } : {}),
        accion: String(e.accion).trim(),
        narracion: String(e?.narracion || '').trim(),
        dialogo: String(e?.dialogo || '').trim(),
        camara: String(e?.camara || '').trim(),
        plano: String(e?.plano || '').trim(),
        iluminacion: String(e?.iluminacion || '').trim(),
        sonido: String(e?.sonido || '').trim(),
        duracion: clampDuration(e?.duracion)
      };
    }),
    caption: String(s.caption || ''),
    hashtags: (Array.isArray(s.hashtags) ? s.hashtags : []).map(String).slice(0, 15)
  };
}

export function estimateCost(story) {
  const seconds = story.escenas.reduce((a, e) => a + e.duracion, 0);
  return { seconds, usd: Math.round(seconds * PRICE_PER_SECOND[story.resolucion] * 100) / 100 };
}

/** Texto de la escena k: biblia fija (estilo + personajes) + lo que pasa + audio. */
export function scenePrompt(story, k, { hasPrevFrame = false, refNames = [] } = {}) {
  const e = story.escenas[k];
  // Solo los que están en esta escena: si se nombra a todos, el generador los mete a todos en cuadro.
  const presentes = new Set((e.enEscena || []).map(x => x.toLowerCase()));
  const enCuadro = story.personajes.filter(p => presentes.has(p.nombre.toLowerCase()));
  const elenco = enCuadro.length ? enCuadro : story.personajes;
  const cast = elenco.map(p => `${p.nombre}: ${p.descripcion.replace(/\.\s*$/, '')}`).join(' | ');
  const antes = k > 0 ? story.escenas[k - 1].fin : '';
  const lines = [
    `Estilo visual (igual en todo el video): ${story.estilo}. ${story.formato === '16:9' ? 'Video horizontal' : 'Video vertical'} de dibujos animados.`,
    cast ? `Personajes (mismo diseño, colores y ropa en todas las escenas): ${cast}.${enCuadro.length ? ' Nadie más en cuadro.' : ''}` : '',
    e.lugar ? `Lugar (el mismo decorado durante toda la escena): ${e.lugar}.` : '',
    refNames.length ? `Las imágenes de referencia muestran a: ${refNames.join(', ')}. Mantené exactamente ese diseño.` : '',
    hasPrevFrame ? 'La última imagen es el cuadro final de la escena anterior: arrancá desde ahí con el MISMO encuadre, posición, ropa y luz. Si la cámara cambia, que se mueva de forma continua desde ese cuadro (prohibido cortar o cambiar de ángulo de golpe).' : '',
    antes ? `Cómo venía: ${antes}` : '',
    `Escena ${k + 1} de ${story.escenas.length}: ${e.accion}`,
    e.fin ? `Último cuadro de esta escena: ${e.fin}` : '',
    e.plano ? `Plano: ${e.plano}.` : '',
    e.camara ? `Cámara: ${e.camara}.` : '',
    e.iluminacion ? `Iluminación: ${e.iluminacion}.` : '',
    e.narracion ? `Voz en off de narrador cálido, en ${story.idioma}, dice: "${e.narracion}"` : '',
    e.dialogo ? `Diálogo en ${story.idioma}, con labios sincronizados (cada frase la dice SOLO el personaje nombrado): ${e.dialogo}` : '',
    !e.narracion && !e.dialogo ? 'Sin voces: solo música y efectos de sonido.' : 'Música de fondo suave y efectos de sonido acordes.',
    e.sonido ? `Sonidos: ${e.sonido}.` : '',
    'Sin textos, subtítulos, logos ni marcas de agua en pantalla.'
  ];
  return lines.filter(Boolean).join('\n');
}

// ── Gemini Omni: pedido y respuesta ──────────────────────────
const MIME_BY_EXT = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
function mimeOf(file) {
  const mime = MIME_BY_EXT[path.extname(file).toLowerCase()];
  if (!mime) throw new Error(`Imagen no soportada (usar png, jpg o webp): ${file}`);
  return mime;
}

export function imageItem(file) {
  return { type: 'image', data: fs.readFileSync(file).toString('base64'), mime_type: mimeOf(file) };
}

/** Arma el body de /interactions. Referencias de personajes primero; el cuadro anterior último (hasta 6 en total). */
export function buildVideoRequest(story, k, { refFiles = [], prevFrame = '' } = {}) {
  const refs = refFiles.slice(0, prevFrame ? MAX_REF_IMAGES - 1 : MAX_REF_IMAGES);
  const images = [...refs, ...(prevFrame ? [prevFrame] : [])];
  // Solo se nombran los personajes cuyas imágenes realmente van en este pedido.
  const refNames = story.personajes.filter(p => p.imagenes.some(f => refs.includes(f))).map(p => p.nombre);
  const text = scenePrompt(story, k, { hasPrevFrame: Boolean(prevFrame), refNames });
  return {
    model: VIDEO_MODEL,
    input: images.length ? [...images.map(imageItem), { type: 'text', text }] : text,
    response_format: { type: 'video', aspect_ratio: story.formato, resolution: story.resolucion, duration: `${story.escenas[k].duracion}s` }
  };
}

/** Busca el video en la respuesta (steps[].content[], outputs[] o output_video). */
export function extractVideo(resp) {
  const pools = [resp?.output_video, ...(resp?.outputs || [])];
  for (const step of resp?.steps || []) pools.push(...(step?.content || []), step);
  for (const c of pools) {
    if (!c || typeof c !== 'object') continue;
    if (c.type && c.type !== 'video' && !c.output_video) continue;
    const v = c.output_video || c;
    if (v.data) return { data: v.data };
    if (v.uri) return { uri: v.uri };
  }
  return null;
}

async function apiJson(url, { apiKey, method = 'GET', body, timeoutMs = 60_000, fetchImpl = fetch }) {
  const res = await fetchImpl(url, {
    method,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs)
  });
  const txt = await res.text();
  let json = {};
  try { json = txt ? JSON.parse(txt) : {}; } catch { json = { raw: txt.slice(0, 500) }; }
  if (!res.ok) {
    const err = new Error(`Google ${res.status}: ${json?.error?.message || json.raw || res.statusText}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

const TRANSIENT = new Set([408, 429, 500, 502, 503, 504]);

/** GET con reintentos ante cortes pasajeros (nunca se reintenta el POST: cada POST es un clip pago). */
async function getWithRetry(url, opts, tries = 4) {
  for (let i = 1; ; i++) {
    try { return await apiJson(url, opts); } catch (err) {
      const transient = !err.status || TRANSIENT.has(err.status);
      if (!transient || i >= tries) throw err;
      await sleep(Math.min(30_000, 2000 * 2 ** i));
    }
  }
}

export function fileIdFromUri(uri) {
  return encodeURIComponent(String(uri).split('?')[0].split('/').pop().replace(/:download$/, ''));
}

async function downloadUri(uri, apiKey, fetchImpl, { pollMs = 5000, deadline = Date.now() + 10 * 60_000 } = {}) {
  const id = fileIdFromUri(uri);
  for (;;) {
    const meta = await getWithRetry(`${API}/files/${id}`, { apiKey, fetchImpl });
    if (meta.state === 'FAILED') throw new Error('Google marcó el archivo de video como FAILED.');
    if (meta.state === 'ACTIVE') break;
    if (Date.now() > deadline) throw new Error(`El archivo de video no quedó listo a tiempo (estado: ${meta.state || 'desconocido'}).`);
    await sleep(pollMs);
  }
  const res = await fetchImpl(`${API}/files/${id}:download?alt=media`, { headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`No se pudo bajar el video (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

/** ¿Los bytes parecen un MP4? (caja "ftyp" en los primeros bytes) */
export function looksLikeMp4(buf) {
  return Buffer.isBuffer(buf) && buf.length > 1024 && buf.subarray(4, 8).toString('latin1') === 'ftyp';
}

const DONE_STATUS = /^(completed|succeeded|done|failed|cancell?ed|expired|error)$/i;

/** Pide un clip y devuelve el mp4 como Buffer. Si la respuesta llega "en curso", consulta hasta que termina. */
export async function generateClip(body, { apiKey, fetchImpl = fetch, pollMs = 10_000, maxWaitMs = 15 * 60_000 } = {}) {
  const deadline = Date.now() + maxWaitMs;
  let resp = await apiJson(`${API}/interactions`, { apiKey, method: 'POST', body, timeoutMs: maxWaitMs, fetchImpl });
  // Si Google responde "en curso" (cualquier estado que no sea final), se consulta hasta que termine.
  while (!extractVideo(resp) && resp?.id && resp?.status && !DONE_STATUS.test(String(resp.status))) {
    if (Date.now() > deadline) throw new Error(`El clip tardó demasiado en generarse (id ${resp.id}).`);
    await sleep(pollMs);
    resp = await getWithRetry(`${API}/interactions/${encodeURIComponent(resp.id)}`, { apiKey, fetchImpl });
  }
  const video = extractVideo(resp);
  if (!video) throw new Error(`Google no devolvió video (estado: ${resp?.status || 'desconocido'}). ${JSON.stringify(resp).slice(0, 300)}`);
  const buf = video.data ? Buffer.from(video.data, 'base64') : await downloadUri(video.uri, apiKey, fetchImpl, { pollMs: Math.min(pollMs, 5000), deadline: deadline + 10 * 60_000 });
  if (!looksLikeMp4(buf)) throw new Error('Lo que devolvió Google no es un MP4 válido.');
  return buf;
}

// ── ffmpeg ───────────────────────────────────────────────────
const ffmpeg = () => process.env.FFMPEG_PATH || 'ffmpeg';

export async function lastFrame(videoFile, outPng) {
  fs.rmSync(outPng, { force: true }); // nunca usar un cuadro viejo de otra corrida
  await execFileAsync(ffmpeg(), ['-y', '-sseof', '-0.15', '-i', videoFile, '-frames:v', '1', '-update', '1', outPng], { timeout: 60_000 });
  if (!fs.existsSync(outPng) || fs.statSync(outPng).size < 100) throw new Error(`No se pudo sacar el último cuadro de ${videoFile}.`);
  return outPng;
}

async function hasAudio(file) {
  const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';
  const { stdout } = await execFileAsync(ffprobe, ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file], { timeout: 30_000 });
  return stdout.trim().length > 0;
}

/** Arma el filtro de unión: misma medida que el formato, y silencio en los clips que vengan sin audio. */
export function concatFilter(audioFlags, { width, height }) {
  const parts = [];
  let joined = '';
  audioFlags.forEach((withAudio, i) => {
    parts.push(`[${i}:v:0]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${i}]`);
    parts.push(withAudio
      ? `[${i}:a:0]aformat=sample_rates=48000:channel_layouts=stereo[a${i}]`
      : `anullsrc=r=48000:cl=stereo,atrim=duration=__D${i}__[a${i}]`);
    joined += `[v${i}][a${i}]`;
  });
  return `${parts.join(';')};${joined}concat=n=${audioFlags.length}:v=1:a=1[v][a]`;
}

async function durationOf(file) {
  const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';
  const { stdout } = await execFileAsync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { timeout: 30_000 });
  return Number(stdout.trim()) || 1;
}

/** Une los clips re-codificando: iguala medida y fps, y pone silencio donde un clip no trae audio (así no se pierde la narración del resto).
 *  Con `crossfadeSec > 0`, suaviza cualquier micro-corte con xfade + acrossfade. */
export async function joinClips(files, outFile, { formato = '9:16', resolucion = '720p', crossfadeSec = 0 } = {}) {
  const short = resolucion === '360p' ? 360 : resolucion === '720p' ? 720 : 1080;
  const long = Math.round(short * 16 / 9 / 2) * 2;
  const size = formato === '16:9' ? { width: long, height: short } : { width: short, height: long };
  const flags = await Promise.all(files.map(hasAudio));
  const durs = await Promise.all(files.map(durationOf));
  let filter = '';
  const cf = Math.max(0, Math.min(0.6, Number(crossfadeSec) || 0));
  if (cf > 0 && files.length >= 2 && durs.every(d => d > cf * 2)) {
    const parts = [];
    for (let i = 0; i < files.length; i++) {
      parts.push(`[${i}:v:0]scale=${size.width}:${size.height}:force_original_aspect_ratio=decrease,pad=${size.width}:${size.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${i}]`);
      parts.push(flags[i]
        ? `[${i}:a:0]aformat=sample_rates=48000:channel_layouts=stereo[a${i}]`
        : `anullsrc=r=48000:cl=stereo,atrim=duration=${durs[i]}[a${i}]`);
    }
    let lastV = 'v0';
    let lastA = 'a0';
    let accDur = durs[0];
    for (let i = 1; i < files.length; i++) {
      const offset = Math.max(0.1, Number((accDur - cf).toFixed(3)));
      const nextV = i === files.length - 1 ? 'v' : `vx${i}`;
      const nextA = i === files.length - 1 ? 'a' : `ax${i}`;
      parts.push(`[${lastV}][v${i}]xfade=transition=fade:duration=${cf}:offset=${offset}[${nextV}]`);
      parts.push(`[${lastA}][a${i}]acrossfade=d=${cf}:c1=tri:c2=tri[${nextA}]`);
      lastV = nextV;
      lastA = nextA;
      accDur = offset + durs[i];
    }
    filter = parts.join(';');
  } else {
    filter = concatFilter(flags, size);
    for (let i = 0; i < files.length; i++) {
      if (!flags[i]) filter = filter.replace(`__D${i}__`, String(durs[i]));
    }
  }
  const args = ['-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', filter, '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', outFile];
  await execFileAsync(ffmpeg(), args, { timeout: 600_000, maxBuffer: 10 * 1024 * 1024 });
  return outFile;
}

// ── Escritor de historias (Gemini texto) ─────────────────────
export const STORY_HOOKS = [
  'curiosidad: abre con algo imposible o raro que obliga a quedarse para saber el porqué',
  'pregunta: arranca con una pregunta que el espectador responde mentalmente',
  'contraintuitivo: el personaje hace lo contrario de lo esperado',
  'micro-historia: empieza en el medio de la acción, en el peor momento',
  'desafío: alguien promete en voz alta algo difícil y empieza a hacerlo'
];

export function storyWriterPrompt(idea, { escenas = 6, gancho, duracion = 0 } = {}) {
  const hook = gancho || STORY_HOOKS[Math.floor(Math.random() * STORY_HOOKS.length)];
  if (duracion) return reelWriterPrompt(idea, { escenas, hook, duracion: clampDuration(duracion) });
  return `Sos guionista de dibujos animados virales para Reels/TikTok/Shorts. Escribí una historia corta y llamativa.
Idea: ${idea}
Reglas:
- ${escenas} escenas de 6 a 10 segundos (total 40-60 s). Cada escena es un plano que se genera por separado con IA de video.
- Gancho en los primeros 2 segundos (${hook}). Giro sorpresa en el medio. Final emotivo, gracioso o con moraleja que invite a comentar.
- Máximo 2 personajes con diseño MUY concreto y fácil de repetir (especie, colores, ropa, un rasgo único). Nada de marcas ni personajes con copyright.
- "accion": lo que se VE, en una o dos frases visuales (lugar, movimiento, expresión). "narracion": máximo 14 palabras. "dialogo": opcional, "Nombre: frase" cortita.
- Español latino neutro, apto para todo público.
Respondé SOLO JSON con esta forma:
{"titulo":"","estilo":"","personajes":[{"nombre":"","descripcion":""}],"escenas":[{"accion":"","narracion":"","dialogo":"","camara":"","duracion":8}],"caption":"","hashtags":[]}`;
}

/** Reel corto: 2-3 clips de duración fija que, unidos, cuentan una historia completa (para Google Flow). */
function reelWriterPrompt(idea, { escenas, hook, duracion }) {
  const r = momentRanges(duracion);
  return `Sos guionista de dibujos animados virales para Reels/TikTok/Shorts. Escribí una micro-historia muy llamativa.
Idea: ${idea}
Reglas del guion (obligatorias):
${rulesText()}
Formato:
- Exactamente ${escenas} escenas de ${duracion} segundos cada una (total ${escenas * duracion} s). Cada escena se genera por separado con IA de video y después se unen en un solo reel.
- Escena 1: gancho visual en los primeros 2 segundos (${hook}). ${escenas > 2 ? 'Escena 2: complicación o giro sorpresa. ' : ''}Última escena: remate emotivo, gracioso o con moraleja que invite a comentar o compartir.
- Máximo 2 personajes con diseño MUY concreto y fácil de repetir (especie, colores, ropa, un rasgo único). Nada de marcas ni personajes con copyright.
- "logline": la historia en una frase. "momentos": 3 textos, lo que se VE en ${r[0]} s, ${r[1]} s y ${r[2]} s. "lugar": el mismo texto en todas las escenas. "enEscena": quiénes se ven. "fin": cómo queda el último cuadro. "plano": tipo de plano. "camara": movimiento de cámara. "iluminacion": luz y clima. "sonido": efectos y música.
- "narracion": máximo ${Math.round(duracion * 2)} palabras (se tiene que poder decir en ${duracion} s). "dialogo": opcional, "Nombre: frase" cortita.
- Español latino neutro, apto para todo público.
Respondé SOLO JSON con esta forma:
{"titulo":"","logline":"","estilo":"","personajes":[{"nombre":"","descripcion":""}],"escenas":[{"lugar":"","enEscena":[""],"momentos":["","",""],"fin":"","plano":"","camara":"","iluminacion":"","sonido":"","narracion":"","dialogo":"","duracion":${duracion}}],"caption":"","hashtags":[]}`;
}

/** Pide a Gemini (texto) un JSON y lo devuelve ya parseado; prueba los modelos disponibles en orden. */
export async function askGeminiJson(prompt, { apiKey, temperature = 0.9, systemInstruction = '', fetchImpl = fetch } = {}) {
  let lastErr;
  const sysText = String(systemInstruction || '').trim();
  const body = {
    ...(sysText ? { systemInstruction: { parts: [{ text: sysText }] } } : {}),
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature, responseMimeType: 'application/json' }
  };
  for (const model of geminiTextModels()) {
    try {
      const json = await apiJson(`${API}/models/${model}:generateContent`, {
        apiKey, method: 'POST', fetchImpl, timeoutMs: 25_000,
        body
      });
      const text = json?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      const a = text.search(/[[{]/);
      const b = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
      if (a < 0 || b <= a) throw new Error('El modelo no devolvió JSON.');
      return JSON.parse(text.slice(a, b + 1));
    } catch (err) {
      lastErr = err;
      if (err.status && !shouldTryNextModel(err.status, err.message)) throw err;
    }
  }
  throw lastErr || new Error('No hay modelos de texto disponibles.');
}

/** Ajusta lo que devolvió el guionista: cantidad de escenas y duración fija. */
export function fitStory(raw, { escenas, duracion }) {
  const story = normalizeStory(duracion ? shapeEpisode(raw, clampDuration(duracion)) : raw);
  if (duracion) story.escenas = story.escenas.slice(0, escenas).map(e => ({ ...e, duracion: clampDuration(duracion) }));
  return story;
}

export async function writeStory(idea, { apiKey, escenas = 6, duracion = 0, fetchImpl = fetch } = {}) {
  const raw = await askGeminiJson(storyWriterPrompt(idea, { escenas, duracion }), { apiKey, fetchImpl });
  return fitStory(raw, { escenas, duracion });
}

export function slugify(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'historia';
}

// ── Producción ───────────────────────────────────────────────
function isValidClip(file) {
  if (!fs.existsSync(file)) return false;
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(2048);
    const n = fs.readSync(fd, head, 0, head.length, 0);
    return looksLikeMp4(head.subarray(0, n));
  } finally { fs.closeSync(fd); }
}

/** Genera los clips que falten y los une. Un clip válido ya generado NO se vuelve a pagar, salvo que su escena sea >= rehacerDesde. */
export async function produceStory(story, { apiKey, outDir, rehacerDesde = Infinity, log = console.log, fetchImpl = fetch } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const refFiles = story.personajes.flatMap(p => p.imagenes);
  for (const f of refFiles) {
    if (!fs.existsSync(f) || !fs.statSync(f).isFile() || !fs.statSync(f).size) throw new Error(`No existe la imagen de personaje: ${f}`);
    mimeOf(f);
  }
  const clips = [];
  for (let k = 0; k < story.escenas.length; k++) {
    const clip = path.join(outDir, `escena-${String(k + 1).padStart(2, '0')}.mp4`);
    if (k + 1 < rehacerDesde && isValidClip(clip)) { clips.push(clip); log(`Escena ${k + 1}: ya estaba generada, se reutiliza (no se paga de nuevo).`); continue; }
    const prevFrame = k > 0 ? await lastFrame(clips[k - 1], path.join(outDir, `cuadro-${k}.png`)) : '';
    log(`Escena ${k + 1}/${story.escenas.length}: generando (${story.escenas[k].duracion}s)…`);
    const buf = await generateClip(buildVideoRequest(story, k, { refFiles, prevFrame }), { apiKey, fetchImpl });
    fs.writeFileSync(`${clip}.tmp`, buf);
    fs.renameSync(`${clip}.tmp`, clip);
    clips.push(clip);
    log(`CLIP:${JSON.stringify({ escena: k + 1, file: clip })}`);
  }
  const final = path.join(outDir, `${slugify(story.titulo)}.mp4`);
  await joinClips(clips, `${final}.tmp.mp4`, { formato: story.formato, resolucion: story.resolucion });
  fs.renameSync(`${final}.tmp.mp4`, final);
  log(`VIDEO:${JSON.stringify({ file: final, escenas: clips.length })}`);
  return final;
}

const FLAGS = new Set(['confirmar', 'saldo', 'simular']);

/** Acepta --clave=valor y --clave valor; --confirmar no lleva valor. */
export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const m = argv[i].match(/^--([^=]+)(?:=(.*))?$/s);
    if (!m) continue;
    if (m[2] !== undefined) out[m[1]] = m[2];
    else if (FLAGS.has(m[1]) || argv[i + 1] === undefined || argv[i + 1].startsWith('--')) out[m[1]] = true;
    else out[m[1]] = argv[++i];
  }
  return out;
}

function uniquePath(file) {
  if (!fs.existsSync(file)) return file;
  const { dir, name, ext } = path.parse(file);
  for (let n = 2; ; n++) { const f = path.join(dir, `${name}-${n}${ext}`); if (!fs.existsSync(f)) return f; }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const apiKey = loadGeminiKey();
  if (args.idea) {
    if (!apiKey) throw new Error('Falta GEMINI_API_KEY.');
    const escenas = args.escenas === undefined ? 6 : Number(args.escenas);
    if (!Number.isInteger(escenas) || escenas < 2 || escenas > 12) throw new Error('--escenas tiene que ser un número entre 2 y 12.');
    const story = await writeStory(String(args.idea), { apiKey, escenas });
    fs.mkdirSync(STORIES_DIR, { recursive: true });
    const file = uniquePath(path.join(STORIES_DIR, `${slugify(story.titulo)}.json`));
    fs.writeFileSync(file, JSON.stringify(story, null, 2));
    console.log(`Historia guardada: ${file}\nRevisala/editala y después: node cartoon-story-bot.mjs --historia=${path.relative(process.cwd(), file)}`);
    return;
  }
  if (!args.historia) {
    console.log('Uso: --idea="..." para escribir una historia, o --historia=archivo.json [--confirmar] para generar el video.');
    process.exitCode = 1;
    return;
  }
  const file = path.resolve(String(args.historia));
  const story = normalizeStory(JSON.parse(fs.readFileSync(file, 'utf8')));
  if (args.resolucion !== undefined) {
    if (!PRICE_PER_SECOND[args.resolucion]) throw new Error(`--resolucion válidas: ${Object.keys(PRICE_PER_SECOND).join(', ')}`);
    story.resolucion = args.resolucion;
  }
  // Las rutas de imágenes de personajes se toman relativas al JSON.
  for (const p of story.personajes) p.imagenes = p.imagenes.map(f => path.resolve(path.dirname(file), f));
  const { seconds, usd } = estimateCost(story);
  console.log(`"${story.titulo}" · ${story.escenas.length} escenas · ${seconds}s · ${story.formato} ${story.resolucion} · costo estimado ≈ US$${usd}`);
  if (!args.confirmar) {
    story.escenas.forEach((_, k) => console.log(`\n── Escena ${k + 1} ──\n${scenePrompt(story, k, { hasPrevFrame: k > 0 })}`));
    console.log('\nNo se generó nada (no se gastó). Agregá --confirmar para crear el video.');
    return;
  }
  if (!apiKey) throw new Error('Falta GEMINI_API_KEY.');
  const outDir = path.resolve(String(args.salida || path.join(DIR, 'media', 'historias-animadas', slugify(story.titulo))));
  let rehacerDesde = Infinity;
  if (args.rehacer !== undefined) {
    rehacerDesde = Number(args.rehacer);
    if (!Number.isInteger(rehacerDesde) || rehacerDesde < 1 || rehacerDesde > story.escenas.length) throw new Error(`--rehacer tiene que ser un número de escena entre 1 y ${story.escenas.length}.`);
  }
  await produceStory(story, { apiKey, outDir, rehacerDesde });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => { console.error(`ERROR: ${err.message}`); process.exitCode = 1; });
}
