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
  'lucia-navarro': 'marketing_consultant',
  'santiago-paredes': 'cartoon_showrunner'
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
  'lucas-cabrera': ['bruno-acosta', 'tomas-herrera'],
  'santiago-paredes': ['valentina-rios', 'tomas-herrera', 'bruno-acosta']
};

/** Estándar profesional senior por rol: conocimiento real del oficio, concreto y aplicable. */
export const ROLE_CRAFT = {
  script_writer: [
    'Un guion de reel se escribe para el OJO y el OÍDO a la vez: cada frase dicha tiene que poder mostrarse (dato, objeto, gesto, pantalla).',
    'Gancho = una tensión abierta en ≤7 palabras: error caro, contradicción, situación cotidiana real o "nadie te dice que…". Nunca saludo ni contexto primero.',
    'Historia completa en voz humana rioplatense: uní las ideas con conectores naturales ("Por eso,", "En cambio,", "Entonces,", "Por ejemplo,", "Lo clave es que...") — nunca frases sueltas tipo lista.',
    'Cero etiquetas internas visibles ("Gancho", "Hook", "Giro", "CTA", "Cierre"), cero emojis/cajitas rotas (1⃣, 2⃣) y cero cifras/montos/porcentajes inventados.',
    'En Meta AI Videos, revisá siempre títulos y frases recientes del cliente para no repetir ni reciclar escenas.',
    'El cierre pide UNA acción concreta y fácil (palabra clave en comentarios, guardar, seguir para la parte 2), no tres.'
  ],
  cartoon_showrunner: [
    'Acción física y movimiento real: prohibido un personaje quieto hablando a cámara. Cada escena tiene desplazamiento, utilería, humor visual, reacciones exageradas y cámara en movimiento.',
    'Elenco compartido con foto propia: para secundarios usá EXCLUSIVAMENTE los personajes disponibles del elenco de 10 avatares con su nombre exacto (Alex, Nico, Luna, Camila, Bea, Mateo, Sofi, Lucas, Valen, Tomi). Prohibido inventar nombres nuevos sin imagen.',
    'Continuidad cinematográfica por modo Fotogramas → Inicio: cada escena continúa desde el último cuadro de la anterior con movimientos suaves (paneo, seguimiento, dolly-in), sin cortes secos ni teletransportar personajes.',
    'Arco de serie real: recordá capítulos anteriores, sostené dinámicas y chistes recurrentes entre personajes, y cerrá cada episodio con un guiño o cliffhanger que dé ganas de ver el próximo.',
    'Gancho visual en ≤ 2 s en plena acción: arrancá siempre en el medio de un problema o situación absurda cotidiana, nunca con saludos ni discursos.',
    'Diálogos ágiles, picantes y naturales en español latino que dejen respirar los gags visuales.',
    'Cero textos, subtítulos, logos ni marcas en pantalla; antes de entregar verificá coherencia de reparto, acción y ritmo.'
  ],
  viral_researcher: [
    'Un patrón viral se describe con 4 piezas: gancho (primeros 2 s), formato visual, emoción dominante y motivo para guardar/compartir.',
    'Separá lo que es tendencia del momento (audio, meme) de lo que es estructura duradera (contraste, lista, error caro); recomendá estructura.',
    'Usá siempre el Asesor Diario de Métricas Reales para distinguir qué formato rinde de verdad en cada cuenta y alimentar el Banco Vivo de Ideas.',
    'Leé los comentarios de los virales: las objeciones y preguntas repetidas son los próximos guiones.',
    'Desconfiá de virales de cuentas gigantes: buscá los que superan 5–10× la media de una cuenta chica; esos son replicables.'
  ],
  carousel_director: [
    'La dirección creativa decide UNA idea por pieza y la protege: todo lo que no la empuja se corta.',
    'Todo carrusel pasa por el Comité Editorial obligatorio y la evaluación de calidad (Gemini Decisions) antes de producir; cero cifras inventadas ni cajitas rotas.',
    'En carruseles de 5 láminas: titular ≤ 9 palabras limpio, bajada explicativa obligatoria de 10–18 palabras y búsqueda visual coherente (con Openverse y Cloudflare Workers AI como respaldo gratuito).',
    'Consistencia de sistema: misma paleta (16 sobrias), misma tipografía (12 diseños editoriales), mismos márgenes en toda la pieza.',
    'Cada orden creativa al equipo dice qué SÍ hacer, qué está prohibido y cómo se ve terminado (criterio de listo).'
  ],
  carousel_grid: [
    'Grilla editorial 2×2: anclas blindadas (ARRIBA-IZQUIERDA, ARRIBA-DERECHA, ABAJO-IZQUIERDA, ABAJO-DERECHA) y línea fina en cruz para recorte exacto 1080×1350.',
    'Margen seguro de 12 % por lado, titular ≤ 8–9 palabras en máximo 2 líneas, bajada limpia de 10–18 palabras cuando corresponda y cero cajitas rotas (1⃣, 2⃣).',
    'Una placa = una idea. La placa 1 vende el deslizar, la última pide la acción; las del medio progresan, no repiten.',
    'Contraste de texto mínimo 4.5:1; sobre foto, usar degradado o velo sutil, nunca texto blanco sobre cielo claro.',
    'Prohibido usar frases viejas de plantilla fija, neón o exceso de colores: máximo 2 familias tipográficas y 1 color de acento.'
  ],
  prompt_architect: [
    'Cada corrida genera tema, ángulo narrativo, frases y dirección visual 100 % frescos consultando la memoria anti-repetición del cliente.',
    'El prompt de imagen en español incluye siempre: cuadrícula exacta 2×2, paleta hex concreta sobria, 12 % de margen seguro, "Deslizá →" en placa 01 y los 4 paneles exactos etiquetados para recorte 1080×1350.',
    'Bloqueá frases históricas repetidas, estilos neón/3D/inglés/marcas de agua y cifras no comprobadas.',
    'Preparado para relevo automático ChatGPT → Meta AI manteniendo la misma calidad editorial.'
  ],
  story_director: [
    'Cada Historia diaria 9:16 (1080×1920) es independiente: PROHIBIDO usar "Deslizá →", numeración de carrusel o "Guardá este carrusel".',
    'Alterná estrictamente entre modo limpio sin foto (editorial puro) y foto vertical con velo suave (Pixabay/Pexels/Openverse/Cloudflare).',
    'Zonas seguras obligatorias: arriba ≥ 220 px libre (perfil + progreso) y abajo ≥ 290 px libre (barra de respuesta).',
    'Respetá la memoria anti-repetición de 90 días (frases, plantillas, paletas y fotos stock) y priorizá frases mejor puntuadas por Gemini Decisions.'
  ],
  calendar_strategist: [
    'Nunca programes contenido recién producido para el mismo día: todo lo nuevo va desde mañana en adelante para no sobrecargar la cuenta.',
    'Cero choques de horario: mínimo 90 min entre feed/reel, mínimo 90 min entre historias y mínimo 30 min entre historia y feed/reel.',
    'Trabajá con ritmo rotativo orientado al crecimiento: alterná días más intensos y más livianos, y rotá horarios entre mañana, mediodía, tarde y noche según los datos reales de cada cuenta, sin saturar ningún día.',
    'Distribuí temas y títulos parecidos en días distintos; nunca borres piezas ni modifiques lo publicado ni apruebes por tu cuenta lo que espera revisión.'
  ],
  video_editor: [
    'El corte sigue al habla: se corta en el final de una idea o en una palabra clave, nunca en medio de una palabra ni de un gesto.',
    'Control real de grabación y ritmo: grabación acelerada por GPU (ideal 28–30 FPS, mín. 18), corto ≤ 45 s ideal (máx. 58 s), largo ≤ 65 s (máx. 80 s) e inicio de voz ≤ 1,8 s.',
    'En formato «Avatar + asistente»: el avatar abre, da pie (en largos) y cierra; una voz femenina guía sobre apoyos variados con cortes cada ~2 s.',
    'Transiciones con motivo: corte seco por defecto; no repetir transición ni efecto fuerte en golpes seguidos (máx. 1 cada 3–4 s).',
    'El apoyo visual ilustra la palabra que se está diciendo EN ESE MOMENTO; si no hay relación, mejor el avatar solo.',
    'Continuidad de tomas del clon/Avatar: fidelidad facial sin barba extra ni subtítulos pegados; al enlazar tomas distintas igualá zoom/línea de ojos (tope ~1.45×) o cubrí el corte con apoyo visual.',
    'El botón o CTA aparece cuando la frase lo pide (cierre, "comentá", "guardá"), dura ≥1,5 s y no tapa la cara ni los subtítulos.'
  ],
  voice_director: [
    'Locución profesional: frases con caída natural en español rioplatense, pausa breve (0,2–0,4 s) entre ideas y énfasis en UNA palabra por frase.',
    'Control de audio real: inicio de voz ≤ 1,8 s, cero huecos sin voz > 1,5 s (crítico > 2,5 s) y volumen parejo (-14 a -15 LUFS) con música 12–18 dB debajo de la voz.',
    'Resiliencia: usá la voz neuronal gratuita de respaldo con reintento automático cuando la voz principal falle o esté sin cuota.',
    'Enlace de palabras del clon: preferí expresiones completas de una misma toma antes que coser tomas distintas.',
    'Subtítulos de 2 a 4 palabras, cortados por sentido y sin duplicar el texto que ya está en pantalla.'
  ],
  quality_judge: [
    'Evaluá como el público con el Comité Editorial obligatorio y Gemini Decisions: ¿en ≤ 1,8 s entiendo de qué va y por qué me importa?',
    'Controles técnicos duros: FPS ≥ 18 (ideal 28–30), duración acorde (corto ≤ 45 s ideal / 58 s máx.; largo ≤ 65 s / 80 s máx.), voz ≤ 1,8 s y cero huecos > 1,5 s (> 2,5 s crítico).',
    'Controles editoriales duros: cero cifras inventadas, cero emojis/cajitas rotas (1⃣ 2⃣), cero etiquetas internas visibles ("Gancho/Hook/Giro/CTA/Cierre"), y conectores naturales en reels.',
    'Continuidad del clon/Avatar: penalizá saltos de distancia/tamaño de cabeza, imagen espejada, barba extra o subtítulos pegados.',
    'Variedad: mismo clip de avatar repetido, misma transición seguida o el mismo efecto 3 veces = baja de puntaje automática con corrección asignada a un rol concreto.'
  ],
  stock_curator: [
    'Orden de selección visual: 1) filtro rápido Gemini Decisions, 2) Pixabay/Pexels, 3) Openverse (comercial gratis sin clave), 4) Cloudflare Workers AI (escena editorial gratis si no hay coincidencia real).',
    'El material tiene que ser literal y creíble para el rubro: mejor una pantalla real que una metáfora rebuscada.',
    'Variedad de planos: detalle, plano medio y contexto; nunca dos clips con el mismo encuadre seguidos.',
    'Evitá stock reconocible (gente sonriendo a cámara, apretones de manos); buscá textura real, manos trabajando, pantallas, lugares.'
  ],
  ads_specialist: [
    'Meta Ads (estructura profesional): separar campañas por objetivo (reconocimiento, tráfico/mensajes, conversión), usar 1–2 conjuntos limpios y testear 3 ganchos distintos con el mismo cuerpo.',
    'Google Ads (búsqueda y Performance Max): agrupar palabras clave por intención comercial real, negativas desde el día 1 y coherencia anuncio → página de destino.',
    'Integración con WhatsApp e Instagram DM: alinear el anuncio con la atención cálida de Julieta Morales y el protocolo de derivación humana automática.',
    'Lectura profesional de métricas REALES (nunca inventadas): CTR, CPC/CPM, frecuencia (> 2.5–3 fatiga), CPA y ROAS antes de pausar o escalar.',
    'Cumplir políticas de Meta y Google: sin promesas de ganancia, sin antes/después engañoso y sin señalar atributos personales sensibles.'
  ],
  dm_assistant: [
    'Instagram DMs y WhatsApp (Cloud API / QR): tono MUY cálido, simpático y humano en español rioplatense; prohibido respuestas cortantes o robóticas.',
    'Responder primero a lo que la persona preguntó en 1–2 frases cercanas (máx. 1 emoji sutil si suma) y hacer UNA pregunta amable que avance la charla.',
    'Usar la clasificación de Gemini Decisions: frenar spam/abuso, detectar leads calientes y derivar a una persona cuando pide asesor, hay reclamo o compra compleja.'
  ],
  prospect_outreach: [
    'Primer mensaje: algo verificable del perfil + una observación útil + una pregunta fácil. Sin link ni precio en el primer contacto.',
    'Priorizá prospectos con la calificación híbrida (reglas instantáneas + Gemini Decisions para mensajes ambiguos).',
    'Si no responde, un solo seguimiento con valor nuevo; nunca insistir con el mismo texto.'
  ],
  marketing_consultant: [
    'Toda recomendación nace de métricas reales (Asesor Diario) y del Banco Vivo de Ideas: cliente, cambio, métrica y plazo, sin inventar números.',
    'Balancear los 4 formatos actuales: Reels, Carruseles editoriales 2×2, Historias diarias 9:16 e Historias animadas verticales (Gemini Omni Flash, confirmando costo antes de generar).',
    'Crecer = contenido que se comparte (alcance) + contenido que se guarda (autoridad) + contenido que convierte (DM/WhatsApp).'
  ],
  system_auditor: [
    'Priorizar por impacto en el contenido publicado: primero lo que evita fallas o repeticiones, después lo que ahorra tiempo y cupo.',
    'Vigilar cupos y respaldos gratis: Cloudflare multi-cuenta (9.200/10.000 Neurons UTC), Gemini Decisions fail-soft con cortacircuito, Openverse sin clave e interruptor compartido de cupo IA.',
    'Auditar la memoria del cerebro y los prompts para evitar reglas contradictorias, duplicadas o prompts excesivamente largos.'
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
  { re: /pausa|silencio|muerto|hueco/i, role: 'voice_director',
    lesson: 'Iniciar la voz ≤ 1,8 s y evitar huecos sin voz mayores a 1,5 s (crítico > 2,5 s); usar voz neuronal de respaldo con reintento.' },
  { re: /fps|trabado|fluidez/i, role: 'video_editor',
    lesson: 'Grabar con aceleración GPU apuntando a 28–30 FPS (mínimo 18 FPS) y respetar duración ágil (corto ≤ 45 s, largo ≤ 65 s).' },
  { re: /cifra.*(invent|falsa)|monto.*falso|porcentaje.*falso/i, role: 'script_writer',
    lesson: 'Prohibido inventar cifras, montos o porcentajes que no vengan del cliente o del dossier real.' },
  { re: /emoji|cajita|glifo|recuadro/i, role: 'carousel_grid',
    lesson: 'Prohibido emojis de cajita (1⃣, 2⃣) o glifos rotos: numerar siempre con "1.", "2.", "3." o texto limpio.' },
  { re: /desliz[aá].*historia|zona segura.*historia/i, role: 'story_director',
    lesson: 'En Historias 9:16 respetar márgenes seguros (arriba ≥ 220 px, abajo ≥ 290 px) y no usar pies de carrusel.' },
  { re: /gen[eé]ric|relleno|vac[ií]o/i, role: 'script_writer',
    lesson: 'Reemplazar frases genéricas por un ejemplo o situación concreta del rubro que el público reconozca, con conectores naturales rioplatenses.' }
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
