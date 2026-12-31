/**
 * clone-video.mjs — Utilidades para el sector «MI clon».
 * Separado del sistema de «Avatar» (ganchos cortos predeterminados de 3 s).
 * Usa la misma foto del Avatar del cliente, genera de a 3 frases rioplatenses sin repetir
 * (marcando cada frase como creada), las corta en clips modulares y permite unirlos en videos completos.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AVATAR_VOICE_STYLES,
  AVATAR_LANGUAGES,
  normalizeAvatarVoice,
  normalizeAvatarLanguage,
  buildLockedVoiceLine,
  AVATAR_WARDROBE_LINE
} from './avatar-hooks.mjs';
export { AVATAR_WARDROBE_LINE };
import {
  splitAvatarVideo,
  parseSilences,
  phraseSegmentsFromSilences
} from './avatar-split.mjs';
import {
  findAvatarAngle,
  angleInstruction,
  AVATAR_REF_LINE,
  AVATAR_FAITHFUL_LOOK_LINE,
  AVATAR_NO_TEXT_LINE,
  AVATAR_FRAMING_LINE,
  AVATAR_CLONE_FRAMING_LINE,
  wardrobeLineFor
} from './avatar-scenes.mjs';
import { planClipsFraming, buildCropFilter } from './avatar-framing.mjs';
export { AVATAR_FAITHFUL_LOOK_LINE, AVATAR_NO_TEXT_LINE, AVATAR_FRAMING_LINE, AVATAR_CLONE_FRAMING_LINE };
import { ffmpegBin } from './video-compat.mjs';

const execFileAsync = promisify(execFile);

/** Conectores rioplatenses que sirven para cualquier charla (arranques, transiciones, cierres…). */
const CLONE_BASE_GROUPS = [
  {
    key: 'arranques',
    label: 'Arranques',
    phrases: [
      'Mirá, te digo la verdad.',
      'Escuchá esto.',
      'Bueno, a ver...',
      'La verdad que...',
      '¿Sabés qué pasa?',
      '¿Viste cuando pasa esto?',
      'Te cuento algo que casi nadie dice.',
      'Esto me lo preguntan todo el tiempo.',
      'Prestá atención a esto.',
      'Dejame que te explique.',
      'Ojo con esto que te voy a decir.',
      'Vamos al grano.',
      'A ver, te lo hago fácil.',
      'Esto te va a servir.',
      'Hoy te quiero contar algo.',
      'Che, ¿te pasó esto?',
      'Te lo digo cortito.',
      'Fijate esto.',
      'Te voy a ser sincero.',
      'Una cosa que tenés que saber.',
      'Esto es lo que nadie te explica.',
      'Arranco por lo más importante.',
      'Pará, mirá esto.',
      'Te hago una pregunta.',
      'Antes de que sigas, escuchá.',
      'Esto lo veo todo el tiempo.',
      'Vamos con algo práctico.',
      'Te muestro cómo es.',
      'Hablemos de algo clave.',
      'Una pregunta que me hacen mucho.'
    ]
  },
  {
    key: 'transiciones',
    label: 'Transiciones',
    phrases: [
      'Y aparte...',
      'Encima...',
      'Igual, ojo con esto.',
      'El tema es que...',
      'Pasa que...',
      'O sea, para que te des una idea...',
      'Básicamente funciona así.',
      'Por eso mismo...',
      'Entonces ahí...',
      'Así que fijate.',
      'Y acá viene lo importante.',
      'Ahora, lo que sigue.',
      'Por otro lado...',
      'Lo segundo es esto.',
      'Y lo tercero...',
      'Pero ojo...',
      'Ahora bien...',
      'Y fijate una cosa.',
      'Lo que pasa después es esto.',
      'Te explico por qué.',
      'Y lo mejor de todo...',
      'Pero esperá, que hay más.',
      'Además de eso...',
      'Volviendo a lo anterior...',
      'Y ahí está la clave.',
      'Ahora, ¿qué hacés con esto?',
      'Primero lo primero.',
      'Después de eso...',
      'Y no te olvides de esto.',
      'Mirá lo que pasa.'
    ]
  },
  {
    key: 'enfasis',
    label: 'Énfasis',
    phrases: [
      'Posta que sí.',
      'En serio te digo.',
      'Esto es clave.',
      'Es un golazo.',
      'Literal, tal cual.',
      'Olvidate.',
      'Sirve un montón.',
      'Es re fácil de aplicar.',
      'Esto cambia todo el resultado.',
      'No es un detalle menor.',
      'Es la parte más importante.',
      'Anotalo.',
      'Esto marca la diferencia.',
      'Te lo repito porque es clave.',
      'Ni lo dudes.',
      'Es así de simple.',
      'Probalo y vas a ver.',
      'Lo vas a notar enseguida.',
      'Esto ahorra un montón de tiempo.',
      'Creeme que vale la pena.',
      'Es lo primero que revisaría.',
      'Nadie lo hace y es clave.',
      'Tal cual como te digo.',
      'Esto no falla.',
      'Es un antes y un después.'
    ]
  },
  {
    key: 'suavizadores',
    label: 'Suavizadores',
    phrases: [
      'Por ahí te conviene esto.',
      'Al principio abruma un poco, ¿viste?',
      'Medio que cuesta arrancar.',
      '¿Me explico?',
      '¿Se entiende?',
      'Tranqui, es más fácil de lo que parece.',
      'No pasa nada si te equivocaste.',
      'A todos nos pasó.',
      'Es normal que cueste al principio.',
      'Paso a paso, sin apuro.',
      'No te hagas drama.',
      'Te entiendo perfecto.',
      'Es lógico que dudes.',
      'Con práctica sale solo.',
      '¿Viste que no era tan difícil?',
      'Vamos de a poco.',
      'No hace falta ser experto.',
      'Cualquiera lo puede hacer.'
    ]
  },
  {
    key: 'reacciones',
    label: 'Reacciones',
    phrases: [
      'Sí, posta.',
      'Exacto.',
      '¡Qué bueno!',
      'Uf, pasa un montón.',
      'Mmm, depende.',
      'Claro que sí.',
      'Obvio.',
      'Ni hablar.',
      'Increíble, ¿no?',
      'Te juro que es así.',
      'Jaja, sí, me pasó.',
      'Bien ahí.',
      'Para nada.',
      'Buenísimo.',
      'Ah, y otra cosa.',
      'Nah, olvidate.',
      '¿En serio?',
      'Mirá vos.',
      'Qué sé yo, probalo.',
      'Joya.'
    ]
  },
  {
    key: 'cierres',
    label: 'Cierres',
    phrases: [
      'Así que nada...',
      'Probalo hoy y después me contás.',
      'Fijate qué te parece y lo vemos.',
      'Cualquier cosa me escribís.',
      'Guardalo para tenerlo a mano.',
      'Mandáselo a alguien que lo necesite.',
      'Seguime para más de esto.',
      'Escribime si tenés dudas.',
      'Contame en comentarios cómo te fue.',
      'Nos vemos en el próximo.',
      'Dejame tu pregunta abajo.',
      'Si te sirvió, compartilo.',
      'El link está en mi perfil.',
      'Te leo en comentarios.',
      'Probalo y contame.',
      'Mañana te cuento la segunda parte.',
      'Cualquier duda, acá estoy.',
      'Hasta la próxima.',
      'Activá las notificaciones.',
      'Dale, empezá hoy.',
      'Ya sabés qué hacer.',
      'Chau, nos vemos.',
      'Pasá por el link de la bio.',
      'Esto fue todo por hoy.'
    ]
  }
];

/** Largo máximo de una frase del banco (~3 s dicha a cámara). */
export const CLONE_BANK_PHRASE_MAX_CHARS = 90;
const CLONE_BANK_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'clone-bank');

/** Lee un archivo de clone-bank/ (frases.json, charlas.json). Si falta o está roto, devuelve `fallback`. */
export function readCloneBank(name, fallback = null) {
  try { return JSON.parse(fs.readFileSync(path.join(CLONE_BANK_DIR, path.basename(String(name))), 'utf8')); } catch { return fallback; }
}

/**
 * Grupos del banco (clone-bank/frases.json): el dueño de la agencia hablando de su trabajo, por tema y por rubro.
 * Cada frase se entiende sola (un reel mezcla frases de tomas distintas). Se descartan las que repiten
 * (por `clonePhraseKey`) una frase de los conectores o de un grupo anterior.
 */
function loadBankPhraseGroups(base = []) {
  const raw = readCloneBank('frases.json', {});
  const seen = new Set(base.flatMap(g => g.phrases).map(clonePhraseKey));
  const keys = new Set(base.map(g => g.key));
  const out = [];
  for (const g of (Array.isArray(raw?.groups) ? raw.groups : [])) {
    const key = String(g?.key || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 40);
    if (!key || keys.has(key)) continue;
    const phrases = (Array.isArray(g.phrases) ? g.phrases : [])
      .map(p => String(p || '').replace(/×/g, '').replace(/\s+/g, ' ').trim())
      .filter(p => p.length <= CLONE_BANK_PHRASE_MAX_CHARS)
      .filter(p => { const k = clonePhraseKey(p); if (!k || seen.has(k)) return false; seen.add(k); return true; });
    if (!phrases.length) continue;
    keys.add(key);
    out.push({ key, label: String(g.label || key).trim().slice(0, 60), audience: 'agencia', phrases });
  }
  return out;
}

/** Listado rioplatense agrupado listo para combinar y crear sin repetir: conectores + banco de la agencia. */
export const CLONE_PHRASE_GROUPS = [...CLONE_BASE_GROUPS, ...loadBankPhraseGroups(CLONE_BASE_GROUPS)];

/** Claves de las frases del banco de la agencia: solo las usa la cuenta de la agencia, no clientes de otros rubros. */
export const CLONE_AGENCY_PHRASE_KEYS = new Set(
  CLONE_PHRASE_GROUPS.filter(g => g.audience === 'agencia').flatMap(g => g.phrases).map(clonePhraseKey)
);

/** Alterna grupos de a `size` frases (una toma de Gemini = 3 frases): a1 a2 a3, b1 b2 b3, …, a4 a5 a6, … */
function rotateByTake(lists = [], size = 3) {
  const out = [];
  const max = Math.max(0, ...lists.map(l => l.length));
  for (let i = 0; i < max; i += size) for (const l of lists) out.push(...l.slice(i, i + size));
  return out;
}

/**
 * Orden en que se crean las frases: primero los conectores (los usan todas las charlas) y después el banco
 * rotando de a una toma por grupo, así el vocabulario del clon crece parejo en todos los temas y rubros.
 */
export const CLONE_DEFAULT_PHRASES = [
  ...CLONE_BASE_GROUPS.flatMap(g => g.phrases),
  ...rotateByTake(CLONE_PHRASE_GROUPS.slice(CLONE_BASE_GROUPS.length).map(g => g.phrases), 3)
];

/**
 * Frases activas de MI clon: las del banco (menos las que el cliente quitó) + las propias del cliente.
 * Así las frases nuevas del banco también les llegan a los clientes que ya tenían una lista propia.
 */
export function cloneActivePhrases(cfg = {}, { includeAgency = true } = {}) {
  const removed = new Set((Array.isArray(cfg?.removedPhrases) ? cfg.removedPhrases : []).map(clonePhraseKey).filter(Boolean));
  const seen = new Set();
  const out = [];
  const defaults = includeAgency
    ? CLONE_DEFAULT_PHRASES
    : CLONE_DEFAULT_PHRASES.filter(p => !CLONE_AGENCY_PHRASE_KEYS.has(clonePhraseKey(p)));
  for (const p of [...(Array.isArray(cfg?.customPhrases) ? cfg.customPhrases : []), ...defaults]) {
    const k = clonePhraseKey(p);
    if (!k || removed.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(String(p).trim());
  }
  return out;
}

/** Conectores rápidos (alias compatible). */
export const CLONE_CONNECTOR_CHIPS = [
  'Mirá, te digo la verdad.',
  'El tema es que...',
  'O sea, para que te des una idea...',
  'Posta que sí.',
  'Por ahí te conviene esto.',
  'Probalo hoy y después me contás.'
];

export const CLONE_JOIN_MODES = {
  dinamico: 'Dinámico (micro-zoom + crossfade)',
  directo: 'Directo (corte limpio + crossfade)'
};

export const normalizeCloneJoinMode = (v) => (v === 'directo' ? 'directo' : 'dinamico');

/** Clave estable para comparar frases (sin ×, tildes, mayúsculas ni signos). */
export function clonePhraseKey(p = '') {
  return String(p || '')
    .replace(/×/g, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();
}

/**
 * Elige hasta `count` frases del listado que todavía no fueron creadas.
 * Nunca recicla frases ya creadas: si no quedan disponibles, devuelve [].
 */
export function pickUnusedClonePhrases(candidates = [], used = [], count = 3) {
  const limit = Math.max(1, Math.min(6, Number(count) || 3)); // 6: tanda de palabras de MI clon
  const usedKeys = new Set((Array.isArray(used) ? used : []).map(clonePhraseKey).filter(Boolean));
  const seen = new Set();
  const picked = [];
  for (const raw of (Array.isArray(candidates) ? candidates : [])) {
    const clean = String(raw || '').replace(/×/g, '').trim();
    const k = clonePhraseKey(clean);
    if (!k || seen.has(k) || usedKeys.has(k)) continue;
    seen.add(k);
    picked.push(clean);
    if (picked.length >= limit) break;
  }
  return picked;
}

/**
 * Agrega frases a `used` sin duplicar por `clonePhraseKey`, respetando `max`.
 * El tope tiene que superar el banco entero: si se olvidaran las primeras creadas, se volverían a generar.
 */
export function markClonePhrasesUsed(used = [], phrases = [], max = 5000) {
  const seen = new Set();
  const next = [];
  for (const item of [...(Array.isArray(used) ? used : []), ...(Array.isArray(phrases) ? phrases : [])]) {
    const clean = String(item || '').replace(/×/g, '').trim();
    const k = clonePhraseKey(clean);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    next.push(clean);
  }
  return next.slice(-max);
}

/**
 * Divide un guion propio en frases cortas hablables (hasta `maxPhrases`).
 * Respeta saltos de línea y solo subdivide por puntuación si una línea supera 95 caracteres.
 */
export function parseCloneScriptPhrases(script = '', maxPhrases = 12) {
  const limit = Math.max(1, Math.min(24, Number(maxPhrases) || 12));
  const rawLines = String(script || '')
    .split(/\r?\n+/)
    .map(l => l.replace(/^\s*(?:\d+[.)\-:]|[-•*])\s*/, '').trim())
    .filter(Boolean);

  const phrases = [];
  for (const line of rawLines) {
    if (phrases.length >= limit) break;
    if (line.length <= 95) {
      phrases.push(line);
      continue;
    }
    const parts = line
      .split(/(?<=[.!?;])\s+/)
      .map(p => p.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (phrases.length >= limit) break;
      phrases.push(part);
    }
  }
  return phrases.slice(0, limit);
}

/**
 * Agrupa frases en bloques secuenciales de hasta `perVideo` (default 3) sin duplicar.
 */
export function groupClonePhrases(phrases = [], perVideo = 3) {
  const size = Math.max(1, Math.min(5, Number(perVideo) || 3));
  const clean = (Array.isArray(phrases) ? phrases : []).map(p => String(p || '').trim()).filter(Boolean);
  const groups = [];
  for (let i = 0; i < clean.length; i += size) {
    groups.push(clean.slice(i, i + size));
  }
  return groups;
}

/**
 * Construye el prompt para generar una toma de «MI clon» en Gemini.
 * Prioriza continuidad visual (misma postura neutra en pausas, mismo fondo/encuadre)
 * para poder cortar cada frase y unirlas después sin saltos bruscos.
 */
/** Qué dice la persona y la regla de pausas para cortar (igual para el clon y para las charlas del Avatar). */
function cloneScriptInstruction(list, lang, unit = 'frase') {
  const n = list.length;
  if (unit === 'palabra' && n > 1) {
    // Palabras sueltas que después se unen en cualquier orden: tono parejo y misma postura en cada corte.
    return [
      `La persona pronuncia en voz alta (solo en el audio, nunca escritas en pantalla) exactamente estas ${n} palabras o expresiones cortas, una por vez y en orden, en ${lang}:`,
      list.map((p, i) => `${i + 1}) "${p}"`).join(' '),
      'Cada una se dice clara, a ritmo de charla, con entonación neutra y pareja, como si estuviera en medio de una oración (sin bajar el tono como al terminar una frase; solo las que tienen signos de pregunta van con tono de pregunta), sin alargarla ni agregarle nada.',
      'Regla clave para cortar: entre una y otra la persona cierra la boca, vuelve a la misma postura neutra inicial (mirando fijo a cámara, cabeza quieta, hombros relajados) y hace una pausa en silencio de alrededor de 0.7 segundos.'
    ].join(' ');
  }
  return n > 1
    ? [
      `La persona pronuncia en voz alta (solo en el audio, nunca escritas en pantalla) exactamente estas ${n} frases cortas en orden, en ${lang}, sin sobreactuar:`,
      list.map((p, i) => `${i + 1}) "${p}"`).join(' '),
      'Regla clave de continuidad: al empezar y al terminar cada frase, la persona vuelve a la misma postura neutra inicial (mirando fijo a cámara, hombros relajados, boca suavemente cerrada) y hace una pausa silenciosa clara de alrededor de 0.7 segundos entre frase y frase para poder cortar justo en esas pausas.'
    ].join(' ')
    : [
      `La persona pronuncia en voz alta (solo en el audio, nunca escrita en pantalla) exactamente esta frase en ${lang}, sin sobreactuar: "${list[0]}".`,
      'Al empezar y al terminar la frase, la persona mantiene la misma postura neutra inicial (mirando fijo a cámara, hombros relajados, boca suavemente cerrada).'
    ].join(' ');
}

export function buildCloneVideoPrompt({
  phrases = [],
  voiceStyle = 'natural',
  language = 'es-AR',
  keepBackground = true,
  toneNotes = '',
  voiceSeed = '',
  angle = '',
  // 'avatar': charla del Avatar (remera blanca fija y fondo de la foto en todas las tomas). 'clon': palabras/frases de MI clon.
  look = 'clon',
  // 'palabra': tanda de palabras sueltas de MI clon (~10 s); 'frase': frases de ~3 s.
  unit = 'frase',
  // true: unifica vestimenta (la prenda fija del cliente; por defecto remera blanca) y fondo interior limpio para unir con el Avatar.
  matchAvatarWardrobe = true,
  // Prenda fija del cliente (`avatarConfig.fixedOutfit`); vacía = remera blanca.
  wardrobe = ''
} = {}) {
  const list = (Array.isArray(phrases) ? phrases : [phrases])
    .map(p => String(p || '').trim())
    .filter(Boolean);
  if (!list.length) return '';

  const n = list.length;
  const lang = AVATAR_LANGUAGES[normalizeAvatarLanguage(language)].prompt;
  const voiceLine = buildLockedVoiceLine({ seed: voiceSeed, voiceStyle, language });
  const cam = typeof angle === 'string' ? findAvatarAngle(angle) : angle;
  const approxSec = unit === 'palabra' && n > 3 ? '10 segundos' : n === 1 ? '4 a 5 segundos' : n === 2 ? '6 a 8 segundos' : '8 a 10 segundos';
  const avatarLook = look === 'avatar';
  const refLine = AVATAR_REF_LINE;
  const faithfulLine = AVATAR_FAITHFUL_LOOK_LINE;
  const noTextLine = AVATAR_NO_TEXT_LINE;
  const wardrobeLine = matchAvatarWardrobe ? wardrobeLineFor(wardrobe) : '';

  const framingLine = unit === 'palabra' || !avatarLook ? AVATAR_CLONE_FRAMING_LINE : AVATAR_FRAMING_LINE;
  if (avatarLook) {
    // Las tomas de una charla se unen: mismo fondo y luz de la foto en todas (sin cambiar de lugar) y la remera del Avatar.
    const bg = matchAvatarWardrobe
      ? 'manteniendo el mismo fondo y la misma luz de la imagen adjunta y el mismo encuadre durante toda la toma (las tomas se unen entre sí: no cambies de lugar).'
      : 'manteniendo el mismo fondo, la misma luz y la misma ropa de la imagen adjunta y el mismo encuadre durante toda la toma (las tomas se unen entre sí: no cambies de lugar).';
    return [
      refLine,
      faithfulLine,
      noTextLine,
      cam
        ? `Creá un video vertical 9:16 de aproximadamente ${approxSec}, ${bg} ${angleInstruction(cam)}`
        : `Creá un video vertical 9:16 de aproximadamente ${approxSec}, ${bg} ${framingLine}`,
      wardrobeLine,
      cloneScriptInstruction(list, lang),
      'Mientras habla hace movimientos sutiles y naturales de cabeza, parpadeo, mirada y gestos moderados. No agregues otras palabras, saludos ni frases entre medio.',
      voiceLine,
      'Labios bien sincronizados, audio limpio, sin música de fondo. Imagen completamente limpia: sin subtítulos, sin letras, sin texto en pantalla ni texto superpuesto, sin marcas de agua. Estética natural de video grabado con celular.'
    ].filter(Boolean).join(' ');
  }

  const bgInstruction = matchAvatarWardrobe
    ? 'con un fondo interior moderno, limpio y suavemente difuminado, iluminación cálida y pareja, y encuadre fijo durante todo el video, para que todos los clips se unan con continuidad.'
    : cam && keepBackground
    ? 'manteniendo el mismo fondo, la misma luz y la misma ropa de la imagen adjunta, y el mismo encuadre durante toda la toma (para unir clips con continuidad).'
    : keepBackground
    ? 'manteniendo el mismo fondo difuminado, la misma iluminación suave, la misma ropa y el mismo encuadre fijo de la imagen adjunta (para poder unir clips con continuidad).'
    : 'con un fondo de estudio profesional moderno y suavemente difuminado, iluminación cálida y limpia, manteniendo el mismo fondo, ropa y encuadre fijo durante todo el video para poder unir clips con continuidad.';

  const scriptInstruction = cloneScriptInstruction(list, lang, unit);

  const extraTone = String(toneNotes || '').trim()
    ? ` Indicaciones extra de tono y estilo: ${String(toneNotes).trim().slice(0, 240)}.`
    : '';

  return [
    refLine,
    faithfulLine,
    noTextLine,
    cam
      ? `Creá un video vertical 9:16 de aproximadamente ${approxSec}, ${bgInstruction} ${angleInstruction(cam)}`
      : `Creá un video vertical 9:16 de aproximadamente ${approxSec}, ${bgInstruction} ${framingLine}`,
    wardrobeLine,
    scriptInstruction,
    unit === 'palabra'
      ? 'Mientras habla mueve apenas la cabeza (casi quieta, sin gestos de manos) para que los cortes entre palabras no se noten. No agregues otras palabras, saludos ni frases entre medio.'
      : 'Mientras habla hace movimientos sutiles y naturales de cabeza, parpadeo, mirada y gestos moderados. No agregues otras palabras, saludos ni frases entre medio.',
    voiceLine,
    `Labios bien sincronizados, audio limpio, sin música de fondo. Imagen completamente limpia: sin subtítulos, sin letras, sin texto en pantalla ni texto superpuesto, sin marcas de agua. Estética natural de video grabado con celular.${extraTone}`
  ].filter(Boolean).join(' ');
}

async function ffprobeJson(file) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    file
  ], { timeout: 20_000 });
  return JSON.parse(stdout);
}

async function getDuration(file) {
  const info = await ffprobeJson(file);
  return Number(info?.format?.duration) || 0;
}

async function getDimensions(file) {
  const info = await ffprobeJson(file);
  const v = (info.streams || []).find(s => s.codec_type === 'video');
  return {
    width: Number(v?.width) || 720,
    height: Number(v?.height) || 1280,
    hasAudio: (info.streams || []).some(s => s.codec_type === 'audio')
  };
}

async function detectSilences(file, noise, minDur) {
  const { stderr } = await execFileAsync(ffmpegBin(), [
    '-hide_banner', '-nostats', '-i', file, '-vn',
    '-af', `silencedetect=noise=${noise}:d=${minDur}`,
    '-f', 'null', '-'
  ], { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 });
  return parseSilences(stderr);
}

async function findEnergyValleys(file, duration, numPhrases) {
  const sr = 16000;
  const { stdout } = await execFileAsync(ffmpegBin(), [
    '-hide_banner', '-v', 'error', '-i', file,
    '-vn', '-ac', '1', '-ar', String(sr), '-f', 's16le', '-'
  ], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout: 60_000 });

  const sampleCount = Math.floor(stdout.length / 2);
  const winSec = 0.12;
  const hopSec = 0.02;
  const winSamples = Math.floor(winSec * sr);
  const hopSamples = Math.floor(hopSec * sr);

  const rms = [];
  for (let pos = 0; pos + winSamples <= sampleCount; pos += hopSamples) {
    let sum = 0;
    for (let i = 0; i < winSamples; i++) {
      const val = stdout.readInt16LE((pos + i) * 2) / 32768;
      sum += val * val;
    }
    rms.push({ t: (pos + winSamples / 2) / sr, e: Math.sqrt(sum / winSamples) });
  }
  if (!rms.length) return null;

  const cuts = [];
  for (let k = 1; k < numPhrases; k++) {
    const center = (duration * k) / numPhrases;
    const minT = Math.max(0.6, center - duration * 0.18);
    const maxT = Math.min(duration - 0.6, center + duration * 0.18);
    let best = null;
    for (const r of rms) {
      if (r.t < minT || r.t > maxT) continue;
      if (cuts.some(c => Math.abs(c - r.t) < 0.9)) continue;
      if (!best || r.e < best.e) best = r;
    }
    if (best) cuts.push(best.t);
  }
  cuts.sort((a, b) => a - b);
  if (cuts.length !== numPhrases - 1) return null;

  const sortedE = rms.map(r => r.e).sort((a, b) => a - b);
  const thresh = Math.max(0.005, sortedE[Math.floor(sortedE.length * 0.5)] * 0.15);
  const firstLoud = rms.find(r => r.e > thresh)?.t ?? 0;
  const lastLoud = [...rms].reverse().find(r => r.e > thresh)?.t ?? duration;
  const start0 = Math.max(0, firstLoud - 0.08);
  const endN = Math.min(duration, lastLoud + 0.08);

  const bounds = [start0, ...cuts];
  const ends = [...cuts, endN];
  const segs = bounds.map((s, i) => ({ start: Number(s.toFixed(2)), end: Number(ends[i].toFixed(2)) }));
  return segs.every(s => s.end - s.start >= 0.5) ? segs : null;
}

async function trimDeadAir(src, dst, pad = 0.08) {
  const dur = await getDuration(src).catch(() => 0);
  const sils = await detectSilences(src, '-30dB', 0.12).catch(() => []);
  const lead = sils.find(s => s.start <= 0.05);
  const tail = sils.find(s => s.end >= dur - 0.05 && s.start > 0);
  const start = lead ? Math.max(0, lead.end - pad) : 0;
  const end = tail ? Math.min(dur, tail.start + pad) : dur;
  const segDur = end - start;
  if (dur <= 0 || segDur < 0.6) {
    fs.copyFileSync(src, dst);
    return;
  }
  await execFileAsync(ffmpegBin(), [
    '-y', '-v', 'error',
    '-ss', start.toFixed(3), '-i', src, '-t', segDur.toFixed(3),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart', dst
  ], { timeout: 120_000 });
}

async function cutSegments(src, segs, outDir, prefix = 'seg') {
  const made = [];
  for (let i = 0; i < segs.length; i++) {
    const rawClip = path.join(outDir, `raw-${prefix}-${i}.mp4`);
    const finalClip = path.join(outDir, `${prefix}-${String(i + 1).padStart(2, '0')}.mp4`);
    const dur = Math.max(0.5, segs[i].end - segs[i].start);
    await execFileAsync(ffmpegBin(), [
      '-y', '-v', 'error',
      '-ss', segs[i].start.toFixed(3), '-i', src, '-t', dur.toFixed(3),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
      '-movflags', '+faststart', rawClip
    ], { timeout: 120_000 });
    await trimDeadAir(rawClip, finalClip, 0.08);
    try { fs.unlinkSync(rawClip); } catch {}
    made.push(finalClip);
  }
  return made;
}

/**
 * Corta una toma cruda en sus clips individuales (1 por frase), recortando aire muerto.
 * Si hay 1 sola frase o no se detectan pausas, devuelve la toma entera recortada.
 */
export async function splitCloneVideoToClips({ file, phrases = [], outDir, minSeg = 0.8 } = {}) {
  if (!file || !fs.existsSync(file)) return [];
  const targetDir = outDir || path.dirname(file);
  fs.mkdirSync(targetDir, { recursive: true });
  const cleanPhrases = (Array.isArray(phrases) ? phrases : []).map(p => String(p || '').trim()).filter(Boolean);
  const dur = await getDuration(file).catch(() => 0);
  const meta = await getDimensions(file).catch(() => ({ hasAudio: false }));
  const prefix = `clon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const fallbackSingle = async () => {
    const out = path.join(targetDir, `${prefix}-full.mp4`);
    if (meta.hasAudio) await trimDeadAir(file, out, 0.08);
    else fs.copyFileSync(file, out);
    const d = Number((await getDuration(out).catch(() => dur)).toFixed(2));
    return [{ file: out, phrase: cleanPhrases.join(' | '), index: 0, durationSec: d }];
  };

  if (cleanPhrases.length <= 1 || !meta.hasAudio || dur < 1.2) {
    return fallbackSingle();
  }

  // 1. Reutilizar splitter existente
  const parts = await splitAvatarVideo(file, cleanPhrases, { outDir: targetDir, minSeg }).catch(() => []);
  if (parts.length) {
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const target = path.join(targetDir, `${prefix}-f${i + 1}.mp4`);
      await trimDeadAir(parts[i].file, target, 0.08);
      try { fs.unlinkSync(parts[i].file); } catch {}
      const d = Number((await getDuration(target).catch(() => 0)).toFixed(2));
      out.push({ file: target, phrase: parts[i].phrase || cleanPhrases[i] || '', index: i, durationSec: d });
    }
    return out;
  }

  // 2. Fallback con silencedetect más fino
  let segs = null;
  for (const [noise, d] of [['-24dB', 0.10], ['-22dB', 0.08], ['-20dB', 0.06]]) {
    const sils = await detectSilences(file, noise, d).catch(() => []);
    segs = phraseSegmentsFromSilences(sils, dur, { phrases: cleanPhrases.length, pad: 0.08, edge: 0.25, minSeg });
    if (segs) break;
  }

  // 3. Fallback por valles de energía RMS
  if (!segs) {
    segs = await findEnergyValleys(file, dur, cleanPhrases.length).catch(() => null);
  }

  if (!segs) {
    return fallbackSingle();
  }

  const cutFiles = await cutSegments(file, segs, targetDir, prefix);
  const out = [];
  for (let i = 0; i < cutFiles.length; i++) {
    const d = Number((await getDuration(cutFiles[i]).catch(() => 0)).toFixed(2));
    out.push({ file: cutFiles[i], phrase: cleanPhrases[i] || '', index: i, durationSec: d });
  }
  return out;
}

async function normalizeClip(src, dst, width, height, zoom = 1.0, hasAudio = true, framing = null) {
  const vf = buildCropFilter(width, height, framing, zoom);

  const args = hasAudio
    ? ['-y', '-v', 'error', '-i', src, '-vf', vf, '-af', 'aresample=48000:async=1']
    : [
      '-y', '-v', 'error', '-i', src,
      '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
      '-vf', vf, '-map', '0:v:0', '-map', '1:a:0', '-shortest'
    ];

  await execFileAsync(ffmpegBin(), [
    ...args,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart', dst
  ], { timeout: 120_000 });
}

async function joinWithCrossfade(normFiles, outFile, xfadeSec = 0.06) {
  if (!normFiles.length) throw new Error('No hay clips para unir.');
  if (normFiles.length === 1) {
    fs.copyFileSync(normFiles[0], outFile);
    return;
  }
  const durs = [];
  for (const f of normFiles) durs.push(await getDuration(f));

  const inputs = [];
  for (const f of normFiles) inputs.push('-i', f);

  const filterParts = [];
  let prevV = '[0:v]';
  let prevA = '[0:a]';
  let cumDur = durs[0];

  for (let i = 1; i < normFiles.length; i++) {
    const overlap = Math.min(xfadeSec, Math.max(0.02, Math.min(cumDur, durs[i]) * 0.25));
    const offset = Math.max(0.05, cumDur - overlap);
    const outV = i === normFiles.length - 1 ? '[vout]' : `[v${i}]`;
    const outA = i === normFiles.length - 1 ? '[aout]' : `[a${i}]`;
    filterParts.push(`${prevV}[${i}:v]xfade=transition=fade:duration=${overlap.toFixed(3)}:offset=${offset.toFixed(3)}${outV}`);
    filterParts.push(`${prevA}[${i}:a]acrossfade=d=${overlap.toFixed(3)}:c1=tri:c2=tri${outA}`);
    prevV = outV;
    prevA = outA;
    cumDur = offset + durs[i];
  }

  await execFileAsync(ffmpegBin(), [
    '-y', '-v', 'error',
    ...inputs,
    '-filter_complex', filterParts.join(';'),
    '-map', '[vout]', '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart', outFile
  ], { timeout: Math.max(180_000, 60_000 + normFiles.length * 20_000) }); // charlas largas: más clips, más tiempo
}

/**
 * Normaliza y une una lista ordenada de archivos de clip en un único video continuo.
 */
export async function joinCloneClipFiles({
  clipFiles = [],
  outFile,
  joinMode = 'dinamico',
  workDir = '',
  apiKey = '',
  autoFrame = true,
  maxZoom = 1.45,
  takeKeys = null,
  cachedFramings = null
} = {}) {
  const validEntries = (Array.isArray(clipFiles) ? clipFiles : [])
    .map((f, i) => ({
      file: f,
      takeKey: Array.isArray(takeKeys) ? takeKeys[i] : '',
      cachedFraming: Array.isArray(cachedFramings) ? cachedFramings[i] : null
    }))
    .filter(e => e.file && fs.existsSync(e.file));
  const validFiles = validEntries.map(e => e.file);
  if (!validFiles.length) throw new Error('No hay clips válidos para unir.');
  if (!outFile) throw new Error('Falta outFile.');

  const mode = normalizeCloneJoinMode(joinMode);
  const tmpDir = workDir || path.join(path.dirname(outFile), `clon-join-${Date.now().toString(36)}`);
  const ownTmp = !workDir;
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(path.dirname(outFile), { recursive: true });

  try {
    const firstMeta = await getDimensions(validFiles[0]);
    const targetW = firstMeta.width % 2 === 0 ? firstMeta.width : firstMeta.width - 1;
    const targetH = firstMeta.height % 2 === 0 ? firstMeta.height : firstMeta.height - 1;

    // Antes de unir: si vienen de tomas distintas, mide/reusa el encuadre por toma para igualar cabeza y ojos.
    const framingPlan = autoFrame && validFiles.length >= 2
      ? await planClipsFraming(validFiles, {
        apiKey,
        workDir: tmpDir,
        maxZoom,
        takeKeys: Array.isArray(takeKeys) ? validEntries.map(e => e.takeKey) : null,
        cachedFramings: Array.isArray(cachedFramings) ? validEntries.map(e => e.cachedFraming) : null
      })
      : null;

    const normFiles = [];
    for (let i = 0; i < validFiles.length; i++) {
      const dst = path.join(tmpDir, `norm-${i}.mp4`);
      const clipFraming = framingPlan?.clips?.[i] || null;
      // Si ya igualamos el encuadre, el modo dinámico usa un pulso más sutil (1.04) para no romper la continuidad.
      const extraZoom = mode === 'dinamico' && i % 2 === 1
        ? (framingPlan?.active ? 1.04 : 1.06)
        : 1.0;
      const clipMeta = await getDimensions(validFiles[i]).catch(() => ({ hasAudio: false }));
      await normalizeClip(validFiles[i], dst, targetW, targetH, extraZoom, clipMeta.hasAudio, clipFraming);
      normFiles.push(dst);
    }

    await joinWithCrossfade(normFiles, outFile, 0.06);
    const durationSec = Number((await getDuration(outFile)).toFixed(2));
    const sizeBytes = fs.statSync(outFile).size;
    return {
      outFile,
      clipCount: validFiles.length,
      durationSec,
      sizeBytes,
      joinMode: mode,
      framing: framingPlan
        ? {
          active: Boolean(framingPlan.active),
          skippedReason: framingPlan.skippedReason || null,
          targetFaceHeight: framingPlan.targetFaceHeight,
          targetEyeY: framingPlan.targetEyeY,
          zooms: framingPlan.clips.map(c => c.zoom),
          measurementsByTake: framingPlan.measurementsByTake || {}
        }
        : null
    };
  } finally {
    if (ownTmp) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }
}

/**
 * Corta cada toma cruda en sus frases y une todo en un único video continuo.
 */
export async function splitAndJoinCloneVideos({ rawVideos = [], outFile, joinMode = 'dinamico', workDir = '' } = {}) {
  if (!Array.isArray(rawVideos) || !rawVideos.length) {
    throw new Error('No hay videos crudos para procesar.');
  }
  const tmpDir = workDir || path.join(path.dirname(outFile), `clon-work-${Date.now().toString(36)}`);
  const ownTmp = !workDir;
  fs.mkdirSync(tmpDir, { recursive: true });
  try {
    const clipFiles = [];
    for (const item of rawVideos) {
      const clips = await splitCloneVideoToClips({ file: item?.file, phrases: item?.phrases || [], outDir: tmpDir });
      for (const c of clips) clipFiles.push(c.file);
    }
    return await joinCloneClipFiles({ clipFiles, outFile, joinMode, workDir: path.join(tmpDir, 'join') });
  } finally {
    if (ownTmp) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }
}
