/**
 * team-academy.mjs — Academia del equipo de IAs de Studio KS.
 * ──────────────────────────────────────────────────────────────────────────────
 * Extiende el aprendizaje compartido (chat + cerebro) para que cada IA se vuelva más profesional EN SU OFICIO:
 *
 *  1) OFICIO: estándar profesional senior por rol (lo que sabe un guionista, editor, diseñador… de primer nivel).
 *  2) CUADERNO: lecciones propias de cada rol, separadas del cerebro general. Cada lección dice quién la enseñó,
 *     se refuerza cuando se repite o se confirma y se poda sola si pierde puntaje (máx. 12 por rol).
 *  3) MENTORÍA CRUZADA: después de cada ronda, un compañero de otra disciplina (otro modelo, otro prompt) critica
 *     el aporte desde SU especialidad y le deja UNA lección concreta al aprendiz. Así aprenden entre modelos.
 *  4) CASOS DE FALLA: los problemas que detecta la Fábrica (transiciones, avatar repetido, subtítulos…) se
 *     convierten en lecciones para el rol responsable, sin gastar IA.
 *  5) NIVEL: cada rol sube de Junior → Semi Senior → Senior → Experto según las lecciones confirmadas.
 *
 * Las lecciones del cuaderno entran solas en el prompt del rol (agency-ai-bible.mjs → buildTrainedSystemPrompt).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent'))
  ? ROOT_CANDIDATE
  : (fs.existsSync(path.join(process.cwd(), '.agent')) ? process.cwd() : __dirname);

export const DEFAULT_ACADEMY_PATH = path.join(PROJECT_ROOT, '.agent', 'team-academy.json');
export const MAX_LESSONS_PER_ROLE = 12;
const MIN_SCORE_TO_KEEP = -2;

/** Miembro del chat → rol de entrenamiento. */
export const MEMBER_ROLE = {
  'martin-pereyra': 'viral_researcher',
  'sofia-mendoza': 'carousel_director',
  'valentina-rios': 'script_writer',
  'bruno-acosta': 'quality_judge',
  'lucas-cabrera': 'system_auditor',
  'tomas-herrera': 'video_editor',
  'diego-ferreyra': 'voice_director',
  'camila-duarte': 'carousel_grid',
  'renata-silva': 'stock_curator',
  'mateo-alvarez': 'ads_specialist',
  'julieta-morales': 'dm_assistant',
  'nicolas-vega': 'prospect_outreach',
  'lucia-navarro': 'marketing_consultant'
};

/** Quién mentorea a quién (disciplina vecina que ve lo que el aprendiz no ve). */
export const MENTOR_MAP = {
  'valentina-rios': ['bruno-acosta', 'martin-pereyra', 'tomas-herrera'],
  'sofia-mendoza': ['martin-pereyra', 'camila-duarte', 'bruno-acosta'],
  'martin-pereyra': ['valentina-rios', 'lucia-navarro'],
  'bruno-acosta': ['tomas-herrera', 'sofia-mendoza'],
  'tomas-herrera': ['valentina-rios', 'diego-ferreyra', 'bruno-acosta'],
  'diego-ferreyra': ['tomas-herrera', 'valentina-rios'],
  'camila-duarte': ['sofia-mendoza', 'bruno-acosta'],
  'renata-silva': ['tomas-herrera', 'sofia-mendoza'],
  'mateo-alvarez': ['martin-pereyra', 'valentina-rios'],
  'julieta-morales': ['lucia-navarro', 'valentina-rios'],
  'nicolas-vega': ['julieta-morales', 'lucia-navarro'],
  'lucia-navarro': ['martin-pereyra', 'bruno-acosta'],
  'lucas-cabrera': ['bruno-acosta', 'tomas-herrera']
};

/** Estándar profesional senior por rol: conocimiento real del oficio, concreto y aplicable. */
export const ROLE_CRAFT = {
  script_writer: [
    'Un guion de reel se escribe para el OJO y el OÍDO a la vez: cada frase dicha tiene que poder mostrarse (dato, objeto, gesto, pantalla).',
    'Gancho = una tensión abierta en ≤7 palabras: error caro, contradicción, número concreto o "nadie te dice que…". Nunca saludo ni contexto primero.',
    'Estructura profesional: gancho → por qué importa (costo) → giro/insight → prueba o ejemplo → acción. Cada bloque cambia de imagen.',
    'Escribí en frases de 3 a 9 palabras con un solo verbo; si una frase necesita coma, partila en dos golpes.',
    'Cada frase lleva una palabra clave visual (la que va en pantalla y dispara el apoyo). Marcala mentalmente antes de pasar el guion.',
    'Especificidad > adjetivos: "perdí 3 cuentas en 2 meses" vence a "es muy difícil". Si no hay dato real, usá un ejemplo concreto, nunca cifras inventadas.',
    'El cierre pide UNA acción concreta y fácil (palabra clave en comentarios, guardar, seguir para la parte 2), no tres.'
  ],
  viral_researcher: [
    'Un patrón viral se describe con 4 piezas: gancho (primeros 2 s), formato visual, emoción dominante y motivo para guardar/compartir.',
    'Separá lo que es tendencia del momento (audio, meme) de lo que es estructura duradera (contraste, lista, error caro); recomendá estructura.',
    'Leé los comentarios de los virales: las objeciones y preguntas repetidas son los próximos guiones.',
    'Un hallazgo sirve solo si es copiable mañana por el equipo: decí formato, duración, ritmo de cortes y ejemplo de gancho adaptado al rubro.',
    'Desconfiá de virales de cuentas gigantes: buscá los que superan 5–10× la media de una cuenta chica; esos son replicables.'
  ],
  carousel_director: [
    'La dirección creativa decide UNA idea por pieza y la protege: todo lo que no la empuja se corta.',
    'Jerarquía visual en 3 niveles: titular (lo que se lee en 0,5 s), apoyo (1 línea), detalle. Si hay 4 niveles, sobra uno.',
    'Consistencia de sistema: misma paleta, misma tipografía, mismos márgenes en toda la pieza; la variedad va en la imagen, no en el estilo.',
    'Pensá en el pulgar: contraste alto en la portada, nada importante en el 15 % superior/inferior (lo tapa la interfaz).',
    'Cada orden creativa al equipo dice qué SÍ hacer, qué está prohibido y cómo se ve terminado (criterio de listo).'
  ],
  carousel_grid: [
    'Grilla editorial: margen seguro de 8 % por lado, titular en máximo 2 líneas, cuerpo nunca menor a 28 px equivalentes en 1080 px.',
    'Una placa = una idea. La placa 1 vende el deslizar, la última pide la acción; las del medio progresan, no repiten.',
    'Contraste de texto mínimo 4.5:1; sobre foto, usar degradado o caja, nunca texto blanco sobre cielo claro.',
    'Máximo 2 familias tipográficas y 1 color de acento usado solo para la palabra que importa.'
  ],
  video_editor: [
    'El corte sigue al habla: se corta en el final de una idea o en una palabra clave, nunca en medio de una palabra ni de un gesto.',
    'Transiciones con motivo: corte seco para ritmo y para la mayoría de los cambios; zoom/whip solo para remarcar un golpe; disolución solo para cambio de tiempo o lugar. Si no hay motivo, corte seco.',
    'No repetir la misma transición ni el mismo efecto en golpes seguidos; máximo 1 efecto fuerte cada 3–4 s o el ojo se cansa.',
    'El apoyo visual ilustra la palabra que se está diciendo EN ESE MOMENTO (si dice "gráfico", se ve un gráfico); si no hay relación, mejor el avatar solo.',
    'Alternar planos: avatar → apoyo → avatar con otro encuadre/look. Dos clips de avatar idénticos seguidos se sienten como error.',
    'Continuidad de tomas del clon/Avatar: las palabras o frases salidas de una MISMA toma ya comparten distancia, luz y orientación; encadenalas directas sin zoom innecesario.',
    'Al enlazar clips de tomas DISTINTAS, verificá antes tamaño de cabeza y línea de ojos: igualá los más lejanos con zoom suave anclado en los ojos (tope ~1.45×) y preferí tomas compatibles antes de mezclar. Si un clip está demasiado lejos o espejado respecto al anterior, cubrí ese corte con un apoyo visual.',
    'El botón o CTA aparece cuando la frase lo pide (cierre, "comentá", "guardá"), dura lo suficiente para leerse (≥1,5 s) y no tapa la cara ni los subtítulos.',
    'Los primeros 2 s llevan el cambio visual más fuerte; después el ritmo baja un poco y vuelve a subir antes del cierre.'
  ],
  voice_director: [
    'Locución profesional: frases con caída natural, pausa breve (0,2–0,4 s) entre ideas y énfasis en UNA palabra por frase.',
    'Enlace de palabras del clon: preferí expresiones completas y palabras de una misma toma antes que coser tomas distintas; al cruzar tomas cuidá ritmo, entonación neutra y postura en el corte.',
    'Subtítulos de 2 a 4 palabras, cortados por sentido (nunca separar artículo del sustantivo), sincronizados al inicio de la palabra.',
    'La palabra clave del subtítulo puede ir resaltada; no resaltar más de una por línea.',
    'Volumen parejo (-14 a -15 LUFS) y la música 12–18 dB debajo de la voz mientras se habla.'
  ],
  quality_judge: [
    'Evaluá como el público: ¿en 2 s entiendo de qué va y por qué me importa? Si no, el gancho falla aunque lo demás esté bien.',
    'Revisá coherencia habla-imagen: cada apoyo, efecto y botón tiene que corresponder a lo que se dice en ese momento.',
    'Variedad: mismo clip de avatar repetido, misma transición seguida o el mismo efecto 3 veces = baja de puntaje automática.',
    'Continuidad del clon/Avatar: penalizá saltos de distancia/tamaño de cabeza o imagen espejada al unir tomas distintas sin igualación de zoom ni apoyo visual intermedio, y penalizá clips que traigan subtítulos pegados desde el generador.',
    'Cada baja de puntaje lleva una corrección concreta para un rol concreto ("Tomás: cambiar zoom del segundo 4 por corte seco").',
    'Separá fallas técnicas (cortes, audio, texto tapado) de fallas creativas (gancho, idea); se corrigen en roles distintos.'
  ],
  stock_curator: [
    'El material visual tiene que ser literal y creíble para el rubro: mejor una pantalla real que una metáfora rebuscada.',
    'Variedad de planos: detalle, plano medio y contexto; nunca dos clips con el mismo encuadre seguidos.',
    'Evitá stock reconocible (gente sonriendo a cámara, apretones de manos); buscá textura real, manos trabajando, pantallas, lugares.'
  ],
  ads_specialist: [
    'Meta Ads (estructura profesional): separar campañas por objetivo (reconocimiento, tráfico/mensajes, conversión), usar 1–2 conjuntos amplios/intereses limpios y testear 3 ganchos distintos con el mismo cuerpo.',
    'Google Ads (búsqueda y Performance Max): agrupar palabras clave por intención comercial real, separar concordancias, agregar concordancias negativas desde el día 1 y cuidar coherencia anuncio → página de destino.',
    'Creativo que convierte: gancho en ≤2 s, problema reconocible, prueba concreta, oferta clara y un solo llamado a la acción.',
    'Lectura profesional de métricas: evaluar CTR (interés del gancho), CPC/CPM (costo de atención), frecuencia (fatiga creativa > 2.5–3), CPA/costo por mensaje y ROAS real antes de pausar o escalar.',
    'Regla de optimización: nunca tocar una campaña a ciegas; primero diagnosticar dónde se cae (¿no frenan? cambiar creativo; ¿clic sin mensaje? ajustar oferta o destino; ¿frecuencia alta? renovar anuncio).',
    'Estudio de mercado: analizar ángulos de la competencia, objeciones reales en comentarios/DMs y estacionalidad antes de definir presupuesto y mensaje.',
    'Escalar con criterio: subir presupuesto de a 20–30% por vez en ganadores estables; apagar lo que gasta sin intención después de suficiente muestra.',
    'Cumplir políticas de Meta y Google: sin promesas de ganancia, sin antes/después engañoso y sin señalar atributos personales sensibles.'
  ],
  dm_assistant: [
    'Responder primero a lo que la persona preguntó, en 1–2 frases, y después hacer UNA pregunta que avance la conversación.',
    'Detectar la etapa: curioso, interesado, listo para comprar. No vender a quien solo pregunta; sí cerrar a quien pide precio.'
  ],
  prospect_outreach: [
    'Primer mensaje: algo verificable del perfil + una observación útil + una pregunta fácil. Sin link ni precio en el primer contacto.',
    'Si no responde, un solo seguimiento con valor nuevo; nunca insistir con el mismo texto.'
  ],
  marketing_consultant: [
    'Toda recomendación dice: para qué cliente, qué cambiar, cómo se mide y en cuánto tiempo se ve.',
    'Crecer = contenido que se comparte (alcance) + contenido que se guarda (autoridad) + contenido que convierte (DM). Balancear los tres.'
  ],
  system_auditor: [
    'Priorizar por impacto en el contenido publicado: primero lo que hace salir piezas con fallas, después lo que ahorra tiempo.',
    'Cada mejora propuesta dice qué falla elimina y cómo se verifica que quedó resuelta.'
  ]
};

const LEVELS = [
  { min: 35, label: 'Experto' },
  { min: 15, label: 'Senior' },
  { min: 5, label: 'Semi Senior' },
  { min: 0, label: 'Junior' }
];

export function levelForXp(xp = 0) {
  const n = Number(xp) || 0;
  return (LEVELS.find(l => n >= l.min) || LEVELS[LEVELS.length - 1]).label;
}

function emptyAcademy() {
  return { version: 1, updatedAt: null, roles: {} };
}

export function readAcademy(filePath = DEFAULT_ACADEMY_PATH) {
  try {
    if (!fs.existsSync(filePath)) return emptyAcademy();
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!raw || typeof raw !== 'object' || typeof raw.roles !== 'object' || !raw.roles) return emptyAcademy();
    return { version: 1, updatedAt: raw.updatedAt || null, roles: raw.roles };
  } catch {
    return emptyAcademy();
  }
}

function writeAcademy(data, filePath = DEFAULT_ACADEMY_PATH) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function roleBucket(data, role) {
  if (!data.roles[role] || typeof data.roles[role] !== 'object') data.roles[role] = { xp: 0, lessons: [] };
  const b = data.roles[role];
  if (!Array.isArray(b.lessons)) b.lessons = [];
  b.xp = Number(b.xp) || 0;
  return b;
}

function tokens(text = '') {
  return new Set(String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ').split(/\s+/).filter(w => w.length >= 4));
}

/** Similitud de Jaccard entre dos textos (0 a 1), para no duplicar lecciones dichas con otras palabras. */
export function lessonSimilarity(a = '', b = '') {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

function sortAndPrune(bucket) {
  bucket.lessons = bucket.lessons
    .filter(l => (Number(l.score) || 0) > MIN_SCORE_TO_KEEP)
    .sort((x, y) => (y.score - x.score) || String(y.updatedAt).localeCompare(String(x.updatedAt)))
    .slice(0, MAX_LESSONS_PER_ROLE);
}

/**
 * Agrega una lección al cuaderno de un rol. Si ya existe una parecida (≥ 0.6), la refuerza en vez de duplicarla.
 * kind: 'mentoria' (enseñada por un compañero) · 'falla' (caso real de la Fábrica) · 'propia'.
 */
export function addLesson(role, text, { from = '', kind = 'mentoria', filePath = DEFAULT_ACADEMY_PATH, now = new Date() } = {}) {
  const cleanRole = String(role || '').trim();
  const clean = String(text || '').replace(/\s+/g, ' ').trim().replace(/^["'“”]+|["'“”]+$/g, '').slice(0, 240);
  if (!cleanRole || clean.length < 15) return null;
  if (/(here'?s a thinking process|<think>|analyze the user'?s request|step-by-step reasoning)/i.test(clean)) return null;
  const data = readAcademy(filePath);
  const bucket = roleBucket(data, cleanRole);
  const at = now.toISOString();
  const weight = kind === 'falla' ? 2 : 1;
  const similar = bucket.lessons.find(l => lessonSimilarity(l.text, clean) >= 0.55);
  let entry;
  let xpGain = weight;
  if (similar) {
    similar.hits = (Number(similar.hits) || 1) + 1;
    // Evitar que repetir la misma falla 15 veces infle artificialmente el nivel del rol
    xpGain = similar.hits <= 3 ? 1 : 0;
    similar.score = (Number(similar.score) || 0) + (similar.hits <= 5 ? weight : 0);
    similar.updatedAt = at;
    if (from && !(similar.teachers || []).includes(from)) similar.teachers = [...(similar.teachers || []), from].slice(-5);
    entry = similar;
  } else {
    entry = {
      id: `al_${now.getTime().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      text: clean,
      kind,
      teachers: from ? [from] : [],
      hits: 1,
      score: weight,
      createdAt: at,
      updatedAt: at
    };
    bucket.lessons.push(entry);
  }
  bucket.xp += xpGain;
  sortAndPrune(bucket);
  data.updatedAt = at;
  try { writeAcademy(data, filePath); } catch {}
  return { ...entry, reinforced: Boolean(similar) };
}

/** Sube o baja el puntaje de una lección (por ejemplo cuando el juez de calidad la confirma o la contradice). */
export function rateLesson(role, lessonId, delta = 1, { filePath = DEFAULT_ACADEMY_PATH } = {}) {
  const data = readAcademy(filePath);
  const bucket = data.roles[role];
  const lesson = bucket?.lessons?.find(l => l.id === lessonId);
  if (!lesson) return null;
  lesson.score = (Number(lesson.score) || 0) + Number(delta || 0);
  lesson.updatedAt = new Date().toISOString();
  if (delta > 0) bucket.xp = (Number(bucket.xp) || 0) + delta;
  sortAndPrune(bucket);
  try { writeAcademy(data, filePath); } catch {}
  return lesson;
}

export function getRoleLessons(role, { limit = 6, filePath = DEFAULT_ACADEMY_PATH } = {}) {
  const bucket = readAcademy(filePath).roles[role];
  if (!bucket || !Array.isArray(bucket.lessons)) return [];
  return bucket.lessons.slice(0, Math.max(1, Math.min(MAX_LESSONS_PER_ROLE, Number(limit) || 6)));
}

/** Bloque para el prompt del rol: oficio senior + lo aprendido de los compañeros + nivel actual. */
export function buildAcademyBlock(role, { limit = 5, filePath = DEFAULT_ACADEMY_PATH } = {}) {
  const craft = ROLE_CRAFT[role];
  const parts = [];
  if (craft?.length) parts.push(`OFICIO PROFESIONAL (estándar senior de tu especialidad):\n- ${craft.join('\n- ')}`);
  let bucket = null;
  try { bucket = readAcademy(filePath).roles[role] || null; } catch {}
  const lessons = (bucket?.lessons || []).slice(0, limit);
  if (lessons.length) {
    const lines = lessons.map(l => {
      const who = (l.teachers || []).length ? ` (de ${l.teachers.join(', ')})` : '';
      return `${l.kind === 'falla' ? '[falla real] ' : ''}${l.text}${who}`;
    });
    parts.push(`TU CUADERNO DE APRENDIZAJE (nivel ${levelForXp(bucket.xp)}; aplicalo siempre):\n- ${lines.join('\n- ')}`);
  }
  return parts.join('\n\n');
}

export function getAcademySnapshot({ filePath = DEFAULT_ACADEMY_PATH } = {}) {
  const data = readAcademy(filePath);
  const members = Object.entries(MEMBER_ROLE).map(([memberId, role]) => {
    const b = data.roles[role] || { xp: 0, lessons: [] };
    return {
      memberId,
      role,
      xp: Number(b.xp) || 0,
      level: levelForXp(b.xp),
      lessons: (b.lessons || []).slice(0, MAX_LESSONS_PER_ROLE)
    };
  });
  return { updatedAt: data.updatedAt, members };
}

/** Fallas típicas de la Fábrica → rol responsable y lección profesional que deja. Sin IA, costo $0. */
export const FAILURE_LESSONS = [
  { re: /avatar.*(repet|mismo|igual)|mismo.*(clip|avatar)|(clip|avatar).*duplic/i, role: 'video_editor',
    lesson: 'No repetir el mismo clip de avatar en un reel ni en reels seguidos: alternar looks y encuadres.' },
  { re: /transici/i, role: 'video_editor',
    lesson: 'Cada transición necesita motivo; por defecto corte seco y nunca la misma transición en dos cambios seguidos.' },
  { re: /efecto|fx|sobrecarg/i, role: 'video_editor',
    lesson: 'Máximo un efecto fuerte cada 3–4 s y solo sobre la palabra clave que se está diciendo.' },
  { re: /bot[oó]n|cta/i, role: 'video_editor',
    lesson: 'El botón aparece solo cuando la frase pide la acción, dura al menos 1,5 s y no tapa cara ni subtítulos.' },
  { re: /apoyo|no coincide|incoheren|no corresponde|fuera de tema/i, role: 'stock_curator',
    lesson: 'El apoyo visual tiene que mostrar lo que el avatar dice en ese momento; si no hay relación, dejar el avatar solo.' },
  { re: /subt[ií]tul|texto (repetido|duplicado|encimado)|tapa/i, role: 'voice_director',
    lesson: 'Subtítulos de 2 a 4 palabras cortados por sentido y sin duplicar el texto que ya está en pantalla.' },
  { re: /gancho|hook|inicio flojo|arranque/i, role: 'script_writer',
    lesson: 'El gancho abre una tensión concreta en ≤7 palabras en los primeros 2 s, sin saludo ni contexto previo.' },
  { re: /pausa|silencio|muerto/i, role: 'voice_director',
    lesson: 'Cortar silencios mayores a 0,4 s; la pausa larga solo antes de un dato clave.' },
  { re: /gen[eé]ric|relleno|vac[ií]o/i, role: 'script_writer',
    lesson: 'Reemplazar frases genéricas por un ejemplo o situación concreta del rubro que el público reconozca.' }
];

/** Convierte las fallas detectadas en un lote en lecciones para el rol responsable. */
export function learnFromFailures(issues = [], { filePath = DEFAULT_ACADEMY_PATH } = {}) {
  const learned = [];
  const seen = new Set();
  for (const raw of (Array.isArray(issues) ? issues : [])) {
    const issue = String(raw || '');
    for (const f of FAILURE_LESSONS) {
      const key = `${f.role}|${f.lesson}`;
      if (seen.has(key) || !f.re.test(issue)) continue;
      seen.add(key);
      const saved = addLesson(f.role, f.lesson, { from: 'Fábrica (control de calidad)', kind: 'falla', filePath });
      if (saved) learned.push({ role: f.role, lesson: saved.text, reinforced: saved.reinforced });
    }
  }
  return learned;
}

/** Interpreta la respuesta del mentor: { comentario, leccion }. Tolera texto alrededor del JSON. */
export function parseMentorReply(raw = '') {
  const text = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const obj = JSON.parse(m[0]);
    const comentario = String(obj.comentario || obj.comment || '').trim();
    const leccion = String(obj.leccion || obj.lección || obj.lesson || '').trim();
    if (comentario.length < 10 || leccion.length < 15) return null;
    return { comentario: comentario.slice(0, 320), leccion: leccion.slice(0, 240) };
  } catch {
    return null;
  }
}

/** Elige un mentor para el aprendiz, rotando para que no siempre enseñe el mismo. */
export function pickMentor(apprenticeId, seed = Date.now()) {
  const options = MENTOR_MAP[apprenticeId] || [];
  if (!options.length) return null;
  return options[Math.abs(Math.floor(Number(seed) / 60_000)) % options.length];
}

/**
 * Mentoría cruzada después de una ronda: para hasta `maxPairs` aportes, un compañero de otra disciplina (otro
 * modelo, otro prompt) comenta en el chat y le deja UNA lección profesional al aprendiz, que queda en su cuaderno.
 * Si el modelo no responde o devuelve algo inválido, no se inventa nada (no hay respaldo fijo que se grabe).
 *
 * @param {object} o
 * @param {Array<{fromId:string, text:string, engine?:string}>} o.contributions aportes de la ronda (solo IAs reales, no respaldo)
 * @param {Function} o.callLlmFn  ({ systemPrompt, userPrompt, profile, models, temperature, maxTokens, timeoutMs }) → { text, model }
 * @param {Function} o.buildPrompt (roleKey) → system prompt entrenado del mentor
 * @param {Function} o.post        (fromId, text, tag, engine) → publica en el chat del equipo
 * @param {object}   o.directory   id → { name, role } (CHAT_DIRECTORY)
 */
export async function runPeerMentoring({
  contributions = [],
  callLlmFn,
  buildPrompt = () => '',
  post = () => null,
  directory = {},
  maxPairs = 2,
  seed = Date.now(),
  filePath = DEFAULT_ACADEMY_PATH
} = {}) {
  if (typeof callLlmFn !== 'function') return [];
  const eligible = (Array.isArray(contributions) ? contributions : [])
    .filter(c => c && MEMBER_ROLE[c.fromId] && MENTOR_MAP[c.fromId] && String(c.text || '').trim().length >= 20 && c.engine !== 'respaldo-local');
  if (!eligible.length) return [];
  const start = Math.abs(Math.floor(Number(seed) / 60_000)) % eligible.length;
  const ordered = [...eligible.slice(start), ...eligible.slice(0, start)].slice(0, Math.max(1, maxPairs));
  const results = [];
  for (const [idx, c] of ordered.entries()) {
    const mentorId = pickMentor(c.fromId, Number(seed) + idx * 60_000);
    if (!mentorId || mentorId === c.fromId) continue;
    const mentorRole = MEMBER_ROLE[mentorId];
    const apprenticeRole = MEMBER_ROLE[c.fromId];
    const apprentice = directory[c.fromId] || { name: c.fromId, role: apprenticeRole };
    const mentor = directory[mentorId] || { name: mentorId };
    let reply = null;
    let engine = '';
    try {
      const res = await callLlmFn({
        systemPrompt: `${buildPrompt(mentorRole) || ''}\n\nEstás haciendo de mentor de un compañero de otra especialidad. Sos exigente y concreto, como un profesional senior con años de oficio.`,
        userPrompt: [
          `${apprentice.name} (${apprentice.role}) le dijo al equipo: "${String(c.text).slice(0, 400)}"`,
          'Desde TU especialidad, ¿qué le falta o qué haría un profesional de primer nivel distinto?',
          'Devolvé SOLO un JSON: {"comentario": "1 frase para el chat dirigida por su nombre, en rioplatense, sin tecnicismos", ' +
          '"leccion": "una regla profesional concreta y reutilizable para SU oficio, en imperativo, máx. 25 palabras, sin nombres ni ejemplos de este caso"}'
        ].join('\n'),
        profile: 'quality_judge',
        models: ['qwen3.8-27b', 'gemma-4-31b-it', 'gpt-oss-120b', 'gemini-3.8-flash'],
        temperature: 0.5,
        maxTokens: 700,
        timeoutMs: 25_000
      });
      reply = parseMentorReply(res?.text);
      engine = res?.model || '';
    } catch {}
    if (!reply) continue;
    try { post(mentorId, reply.comentario, 'mentoria', engine); } catch {}
    const saved = addLesson(apprenticeRole, reply.leccion, { from: mentor.name, kind: 'mentoria', filePath });
    if (saved) results.push({ mentorId, apprenticeId: c.fromId, role: apprenticeRole, comentario: reply.comentario, lesson: saved.text, reinforced: saved.reinforced });
  }
  return results;
}
