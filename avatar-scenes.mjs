/**
 * avatar-scenes.mjs — Variedad de cámara y cierres de escena para Avatar y MI clon.
 * - Ángulos: cada video se graba con un encuadre distinto (selfi a mano, selfi caminando, escritorio…)
 *   para que el feed no se vea siempre igual. Dentro de un mismo video el encuadre no cambia (se corta en clips).
 * - Cierres: clips cortos con un gesto final (mano a la cámara, saludo, señalar un botón abajo…) que el
 *   director de la Fábrica usa para terminar los videos. Se generan de a 3 con pausas, igual que los ganchos.
 * - Lugares y estilos: prompts predeterminados de dónde está la persona y con qué actitud habla. Se eligen
 *   en la carpeta Avatar o rotan solos (pickAvatarScene) para tener material distinto en cada video.
 */
import fs from 'node:fs';

export const AVATAR_CAMERA_ANGLES = [
  { id: 'selfie_mano', label: 'Selfi a mano', prompt: 'grabado en modo selfi con la cámara frontal del celular sostenido con el brazo extendido, apenas por encima de la altura de los ojos, con el leve movimiento natural de la mano (sin temblores bruscos), como alguien que habla a su propio celular' },
  { id: 'selfie_cerca', label: 'Selfi de cerca', prompt: 'grabado en modo selfi de cerca: el celular a unos 40 cm, la cara y los hombros llenan el cuadro, leve movimiento natural de la mano, mirada directa al lente como una conversación íntima' },
  { id: 'selfie_caminando', label: 'Selfi caminando', prompt: 'grabado en modo selfi mientras la persona camina despacio, el celular en una mano a la altura del pecho-cara, con el balanceo suave y natural de caminar y el fondo moviéndose levemente desenfocado' },
  { id: 'selfie_lateral', label: 'Selfi en ángulo 3/4', prompt: 'grabado en modo selfi con el celular un poco hacia un costado (ángulo de tres cuartos), la persona gira la cabeza hacia el lente al hablar, encuadre natural de creador de contenido' },
  { id: 'escritorio', label: 'Celular apoyado (escritorio)', prompt: 'grabado con el celular apoyado en un escritorio frente a la persona sentada, a la altura del pecho, encuadre de vlog prolijo y estable con las manos a la vista' },
  { id: 'plano_medio', label: 'Plano medio en trípode', prompt: 'grabado con el celular en trípode a la altura de los ojos, plano medio de la cintura para arriba con las dos manos a la vista' },
  { id: 'contrapicado', label: 'Desde abajo (presencia)', prompt: 'grabado con el celular apoyado un poco por debajo de la altura del pecho y apuntando levemente hacia arriba (contrapicado suave que da presencia y autoridad), plano medio con las manos a la vista' },
  { id: 'sentado', label: 'Sentado en charla', prompt: 'grabado con el celular en trípode frente a la persona sentada cómoda en una silla o sillón, plano medio algo más abierto, actitud de charla relajada con las manos a la vista' },
  { id: 'de_pie', label: 'De pie, plano americano', prompt: 'grabado con el celular en trípode a la altura del pecho, la persona de pie en plano americano (de las rodillas para arriba) con espacio para gesticular con los brazos' }
];

/** Ángulo número `n` (rota por la lista). Sirve para que cada video nuevo use otro encuadre. */
export function pickAvatarAngle(n = 0) {
  const list = AVATAR_CAMERA_ANGLES;
  const i = ((Math.floor(Number(n) || 0) % list.length) + list.length) % list.length;
  return list[i];
}

/** Ángulo fijo para una semilla (ej: el id de una charla: todas sus tomas con el mismo encuadre). */
export function angleForSeed(seed = '') {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return pickAvatarAngle(h);
}

export function findAvatarAngle(id = '') {
  return AVATAR_CAMERA_ANGLES.find(a => a.id === id) || null;
}

/**
 * Cierres de escena: frase corta + gesto final. Cada uno queda como clip propio (avatarRole = 'closer')
 * para que el director lo ponga al final del video.
 */
export const AVATAR_SCENE_CLOSERS = [
  { id: 'mano_camara', phrase: 'Y esto recién empieza', gesture: 'al terminar acerca la palma abierta hacia la cámara hasta tapar casi todo el lente (como transición para cortar)' },
  { id: 'saludo', phrase: '¡Nos vemos en el próximo!', gesture: 'al terminar sonríe y hace un saludo breve y cordial con la mano a la cámara' },
  { id: 'boton_abajo', phrase: 'Tocá el botón de acá abajo', gesture: 'mientras lo dice mira hacia abajo y señala con el dedo índice hacia la parte inferior de la pantalla, como marcando un botón' },
  { id: 'link_bio', phrase: 'El link está en mi perfil', gesture: 'mientras lo dice señala hacia arriba con el pulgar por encima del hombro y vuelve a mirar a cámara' },
  { id: 'guardalo', phrase: 'Guardalo para no perderlo', gesture: 'al terminar hace un gesto de guardar (junta las manos o toca el celular) y asiente con una sonrisa' },
  { id: 'seguime', phrase: 'Seguime para más de esto', gesture: 'al terminar señala directo a la cámara con el índice y asiente con una sonrisa' },
  { id: 'escribime', phrase: 'Escribime y te cuento', gesture: 'al terminar hace el gesto de escribir en el celular con el pulgar y mira a cámara' },
  { id: 'pulgar', phrase: 'Dale, que vos podés', gesture: 'al terminar levanta el pulgar hacia la cámara con una sonrisa segura' },
  { id: 'acercarse', phrase: 'Te lo digo en serio', gesture: 'al terminar se inclina un poco hacia la cámara con expresión seria y cercana, mirando fijo al lente, y corta' },
  ...moreClosers()
];

/**
 * Cierres extra, armados de a 3 (un video = 3 cierres): una acción (guardar, comentar, seguir…), un remate que
 * invita a volver a mirar o deja la puerta abierta, y una despedida. Todos sirven después de cualquier gancho
 * o explicación: no nombran un tema puntual, así se unen con cualquier material.
 */
function moreClosers() {
  const G = {
    palma: 'al terminar acerca la palma abierta hacia la cámara hasta tapar casi todo el lente (como transición para cortar)',
    saludo: 'al terminar sonríe y hace un saludo breve y cordial con la mano a la cámara',
    abajo: 'mientras lo dice mira hacia abajo y señala con el dedo índice hacia la parte inferior de la pantalla',
    perfil: 'mientras lo dice señala hacia arriba con el pulgar por encima del hombro y vuelve a mirar a cámara',
    guardar: 'al terminar hace un gesto de guardar (junta las manos o toca el celular) y asiente con una sonrisa',
    senalar: 'al terminar señala directo a la cámara con el índice y asiente con una sonrisa',
    escribir: 'al terminar hace el gesto de escribir en el celular con el pulgar y mira a cámara',
    pulgar: 'al terminar levanta el pulgar hacia la cámara con una sonrisa segura',
    acercarse: 'al terminar se inclina un poco hacia la cámara con expresión seria y cercana, mirando fijo al lente',
    compartir: 'mientras lo dice hace con la mano un gesto de pasar algo hacia un costado, como enviándoselo a otra persona',
    comentar: 'mientras lo dice señala con el índice hacia abajo y a la derecha de la pantalla, donde están los comentarios',
    dos: 'al terminar muestra dos dedos a la cámara (como diciendo «segunda parte») y sonríe',
    asentir: 'al terminar asiente despacio con una media sonrisa segura y se queda mirando a cámara',
    pecho: 'al terminar se lleva la mano abierta al pecho con gesto sincero y una leve sonrisa',
    reloj: 'mientras lo dice se toca la muñeca con dos dedos, como señalando que el tiempo corre',
    volver: 'mientras lo dice dibuja con el índice un pequeño círculo en el aire, como pidiendo volver a mirar',
    secreto: 'al terminar lleva el índice a los labios como guardando un secreto y sonríe',
    cerrar: 'al terminar junta las palmas frente al pecho y hace una leve inclinación de cabeza',
    invitar: 'al terminar extiende la mano abierta hacia la cámara con la palma hacia arriba, como invitando a pasar',
    contar: 'mientras lo dice cuenta con los dedos de una mano, uno por uno, y al final la baja',
    manos: 'al terminar entrelaza los dedos frente al pecho y asiente con calma',
    agenda: 'mientras lo dice marca con el índice un punto en la palma de la otra mano, como anotando una fecha',
    ok: 'al terminar hace el gesto de OK con la mano a la altura del pecho y una sonrisa breve',
    telefono: 'mientras lo dice lleva la mano junto a la cara con el gesto de teléfono (pulgar y meñique) y vuelve a mirar a cámara'
  };
  const L = [
    ['guardalo_necesitar', 'Guardalo, lo vas a necesitar', 'guardar'], ['volver_principio', 'Volvé al principio y fijate de nuevo', 'volver'], ['un_abrazo', 'Un abrazo y nos vemos pronto', 'saludo'],
    ['compartilo', 'Mandáselo a alguien que lo necesita', 'compartir'], ['lo_que_sigue', 'Lo que sigue es todavía mejor', 'acercarse'], ['gracias_hasta_aca', 'Gracias por quedarte hasta acá', 'pecho'],
    ['comenta_quiero', 'Comentá QUIERO y te lo mando', 'comentar'], ['segunda_vez', 'La segunda vez se entiende mejor', 'volver'], ['hasta_manana', 'Hasta mañana, cuidate mucho', 'saludo'],
    ['seguime_segunda', 'Seguime, se viene la segunda parte', 'dos'], ['ahora_sabes', 'Ahora ya lo sabés', 'asentir'], ['gracias_tiempo', 'Gracias por tu tiempo', 'cerrar'],
    ['comenta_opinion', '¿Vos qué opinás? Te leo abajo', 'comentar'], ['asi_de_simple', 'Así de simple', 'asentir'], ['nos_vemos_ahi', 'Nos vemos del otro lado', 'palma'],
    ['etiqueta', 'Etiquetá a quien tiene que ver esto', 'comentar'], ['la_diferencia', 'Ahí está la diferencia', 'senalar'], ['estamos', 'Estamos para ayudarte', 'pecho'],
    ['escribime_juntos', 'Mandame un mensaje y lo vemos juntos', 'escribir'], ['no_lo_dejes', 'No lo dejes para mañana', 'reloj'], ['vamos_todo', 'Vamos con todo', 'pulgar'],
    ['comenta_parte2', 'Comentá PARTE 2 y la subo', 'dos'], ['miralo_otra', '¿Lo viste? Miralo otra vez', 'volver'], ['saludo_cordial', 'Un gusto, hasta la próxima', 'saludo'],
    ['seguime_no_pierdas', 'Seguime así no te perdés el próximo', 'senalar'], ['entre_nosotros', 'Que quede entre nosotros', 'secreto'], ['y_listo', 'Y listo, así de fácil', 'pulgar'],
    ['contame_paso', 'Contame en comentarios si te pasó', 'comentar'], ['recorda', 'Recordá esto la próxima vez', 'senalar'], ['respira', 'Respirá, que tiene solución', 'pecho'],
    ['link_info', 'Toda la info está en mi perfil', 'perfil'], ['falta_lo_mejor', 'Y falta lo mejor, seguime', 'dos'], ['nos_vemos_manana', 'Mañana te cuento más', 'saludo'],
    ['pasalo', 'Pasalo, a alguien le va a servir', 'compartir'], ['pensalo', 'Pensalo y después me contás', 'asentir'], ['cierre_formal', 'Gracias por acompañarme', 'cerrar'],
    ['boton_reservar', 'Tocá abajo y reservá tu lugar', 'abajo'], ['no_te_olvides', 'No te olvides de esto', 'senalar'], ['confia', 'Confiá en el proceso', 'pecho'],
    ['dejame_duda', 'Dejame tu duda y te respondo', 'comentar'], ['tu_turno', 'Ahora te toca a vos', 'senalar'], ['hasta_pronto', 'Hasta pronto', 'saludo'],
    ['guardalo_probalo', 'Guardalo y probalo esta semana', 'guardar'], ['mira_esto', 'Y ahora mirá esto', 'palma'], ['empeza_hoy', 'Empezá hoy, aunque sea chiquito', 'pulgar'],
    ['escribime_hoy', 'Escribime hoy y lo resolvemos', 'escribir'], ['quedan_pocos', 'Quedan pocos lugares, no esperes', 'reloj'], ['te_espero', 'Te espero, nos vemos', 'saludo'],
    ['decime_sigo', 'Decime si querés que siga con esto', 'comentar'], ['vos_decidis', 'Vos decidís, yo te avisé', 'asentir'], ['seguimos', 'Seguimos, que viene lo mejor', 'palma'],
    ['boton_mas', 'Tocá el botón y enterate de más', 'abajo'], ['marca_diferencia', 'Esto marca la diferencia', 'acercarse'], ['me_gusta', 'Si te sirvió, dejá tu me gusta', 'pulgar'],
    ['consulta', 'Consultanos sin compromiso', 'escribir'], ['ultima_semana', 'Es la última semana, aprovechala', 'reloj'], ['cuidate', 'Cuidate mucho, nos vemos', 'pecho'],
    ['probalo_conta', 'Probalo y contame cómo te fue', 'comentar'], ['no_es_suerte', 'No es suerte, es constancia', 'asentir'], ['activa_notis', 'Activá las notificaciones y nos vemos', 'perfil']
  ];
  // Más tríos en avatar-hooks-bank/_cierres.json ([id, frase, gesto]); un gesto desconocido descarta ese cierre.
  let extra = [];
  try { extra = JSON.parse(fs.readFileSync(new URL('./avatar-hooks-bank/_cierres.json', import.meta.url), 'utf8')); } catch {}
  return [...L, ...(Array.isArray(extra) ? extra : [])]
    .filter(c => Array.isArray(c) && c[0] && c[1] && G[c[2]])
    .map(([id, phrase, g]) => ({ id, phrase, gesture: G[g] }));
}

export function findCloserByPhrase(phrase = '') {
  const k = String(phrase || '').toLowerCase().replace(/[^a-z0-9áéíóúñü ]+/g, '').trim();
  return AVATAR_SCENE_CLOSERS.find(c => c.phrase.toLowerCase().replace(/[^a-z0-9áéíóúñü ]+/g, '').trim() === k) || null;
}

/** Instrucción de cámara para el prompt (va igual en Avatar y MI clon). */
export function angleInstruction(angle) {
  const a = typeof angle === 'string' ? findAvatarAngle(angle) : angle;
  if (!a) return '';
  return `Ángulo de cámara: ${a.prompt}. Mantené este mismo encuadre durante todo el video.`;
}

/** Instrucción de los gestos de cierre: soporta array denso (solo cierres) o disperso/indexado (toma mixta). */
export function closersInstruction(closers = []) {
  if (!Array.isArray(closers) || !closers.length) return '';
  const entries = closers
    .map((c, i) => (c && c.gesture ? { num: i + 1, gesture: c.gesture } : null))
    .filter(Boolean);
  if (!entries.length) return '';
  const lines = entries.map(e => `Frase ${e.num}: ${e.gesture}.`).join(' ');
  if (entries.length === closers.length) {
    return `Son cierres de video del mismo canal que los ganchos: misma persona, misma ropa prolija y el mismo tono profesional y seguro (cercano pero no informal ni payasesco). Después de cada frase la persona hace su gesto final, breve y medido, y recién ahí queda quieta en la pausa. ${lines}`;
  }
  return `En las frases de cierre indicadas abajo, después de decir la frase la persona hace su gesto final, breve y medido, y recién ahí queda quieta en la pausa. ${lines}`;
}

/**
 * Lugares predeterminados del video (dónde está la persona). `walk` = se puede grabar caminando ahí.
 * Se eligen en la carpeta Avatar o rotan solos ('auto') para que el material no se vea siempre igual.
 */
export const AVATAR_LOCATIONS = [
  { id: 'estudio', label: 'Estudio profesional', walk: false, prompt: 'un estudio profesional moderno, con el fondo muy difuminado (bokeh suave) e iluminación cinematográfica cálida y limpia' },
  { id: 'oficina', label: 'Oficina moderna', walk: false, prompt: 'una oficina moderna y ordenada, con escritorio, alguna planta y ventanales con luz natural' },
  { id: 'calle', label: 'Calle de la ciudad', walk: true, prompt: 'una vereda arbolada de la ciudad, de día, con edificios y movimiento suave de fondo' },
  { id: 'living', label: 'Living de casa', walk: false, prompt: 'un living cálido y ordenado, con sillón, lámpara encendida y luz de tarde' },
  { id: 'setup', label: 'Escritorio con pantallas', walk: false, prompt: 'un escritorio de trabajo con monitores encendidos y luces suaves de ambiente detrás, estilo setup' },
  { id: 'parque', label: 'Parque', walk: true, prompt: 'un parque con árboles y césped, con luz natural suave de mañana' },
  { id: 'cafe', label: 'Cafetería', walk: false, prompt: 'una cafetería tranquila con mesas de madera y luz cálida, gente lejana y desenfocada, sin ruido fuerte' },
  { id: 'negocio', label: 'El local de la marca', walk: true, prompt: 'el propio local o lugar de trabajo de la marca, prolijo y bien iluminado, con elementos del rubro de fondo' },
  { id: 'terraza', label: 'Terraza al atardecer', walk: false, prompt: 'una terraza o balcón con la ciudad de fondo al atardecer, con luz dorada cálida' },
  { id: 'auto', label: 'Dentro del auto (detenido)', walk: false, prompt: 'el asiento del conductor de un auto estacionado y detenido, con luz natural entrando por las ventanillas' },
  { id: 'podcast', label: 'Set de podcast', walk: false, prompt: 'un set de podcast con un micrófono profesional sobre la mesa (sin tapar la boca), paneles acústicos y luces de colores suaves de fondo' },
  { id: 'pasillo', label: 'Pasillo de oficinas', walk: true, prompt: 'un pasillo luminoso de un edificio de oficinas moderno' }
];

/** Cómo es el video: la actitud con la que la persona dice las frases (la voz fija no cambia). */
export const AVATAR_VIDEO_MOODS = [
  { id: 'explicando', label: 'Explicando (clásico)', prompt: 'explica a cámara con claridad, como alguien que enseña algo útil a un amigo' },
  { id: 'secreto', label: 'Contando un secreto', prompt: 'habla en tono de confidencia: se acerca un poco a la cámara y cuenta las frases como algo que pocos saben' },
  { id: 'energico', label: 'Enérgico, ritmo alto', prompt: 'habla con energía y ritmo: gestos más amplios, sonrisa y entusiasmo genuino, como quien comparte una buena noticia' },
  { id: 'serio', label: 'Serio, advertencia', prompt: 'habla en tono serio y firme de advertencia: gestos medidos, mirada fija al lente y pocas sonrisas' },
  { id: 'charla', label: 'Charla relajada', prompt: 'habla como en una charla relajada entre amigos, natural, con media sonrisa y pausas cómodas' },
  { id: 'historia', label: 'Contando una historia', prompt: 'habla como quien cuenta algo que le pasó: expresivo, con pequeñas pausas de intriga' },
  { id: 'autoridad', label: 'Experto con autoridad', prompt: 'habla como un experto: postura erguida y calma, gestos precisos con las manos y seguridad total' },
  { id: 'empatico', label: 'Cálido y empático', prompt: 'habla con calidez y empatía, como quien entiende el problema del otro, con las palmas abiertas y gestos suaves' },
  { id: 'sorpresa', label: 'Reacción / sorpresa', prompt: 'empieza cada frase con una expresión de sorpresa genuina (cejas arriba) y después la dice con convicción' },
  { id: 'inspirador', label: 'Inspirador (estilo de vida)', prompt: 'habla con la calma y la seguridad de quien ya vive lo que cuenta: relajado, sonriente y con gestos abiertos, invitando a dar el paso sin sonar a vendedor' },
  { id: 'envivo', label: 'En vivo, estilo streamer', prompt: 'habla como en una transmisión en vivo: cercano, dinámico y con buena energía, mirando a cámara como si le respondiera directo al chat' }
];

const byId = (list, id) => list.find(x => x.id === id) || null;
const rotate = (list, n) => list[((Math.floor(Number(n) || 0) % list.length) + list.length) % list.length];
export const findAvatarMood = (id = '') => byId(AVATAR_VIDEO_MOODS, id);

/**
 * Escenarios por rubro (avatar-hooks-bank/_escenarios.json): el lugar de trabajo del rubro con su estilo
 * (sala de trading, setup de streamer, agencia…) y los de estilo de vida para todos (casa con la compu, café,
 * playa, restaurante, viaje…). En los de estilo de vida, {pantalla} se cambia por lo que muestra la compu en
 * ese rubro (gráficos de velas, métricas de Instagram…). `niche` es la clave ya normalizada del rubro.
 */
const ESCENARIOS_FILE = new URL('./avatar-hooks-bank/_escenarios.json', import.meta.url);
let escenariosCache = null;
function escenariosBank() {
  if (!escenariosCache) {
    try { escenariosCache = JSON.parse(fs.readFileSync(ESCENARIOS_FILE, 'utf8')) || {}; } catch { escenariosCache = {}; }
  }
  return escenariosCache;
}
const nicheEntry = (niche) => {
  const bank = escenariosBank();
  return (niche && niche[0] !== '_' && bank[niche]) || bank.general || {};
};

/** Escenarios de un rubro: `own` (del rubro), `life` (estilo de vida, con su pantalla) y si el rubro rota los de estilo de vida. */
export function avatarScenariosFor(niche = '') {
  const entry = nicheEntry(niche);
  const screen = entry.pantalla || escenariosBank().general?.pantalla || 'su trabajo';
  const mark = (s, group) => ({ ...s, group, scenario: true, prompt: String(s.prompt || '').replace(/\{pantalla\}/g, screen) });
  return {
    own: (entry.escenarios || []).map(s => mark(s, 'rubro')),
    life: (escenariosBank()._universal || []).map(s => mark(s, 'vida')),
    libertad: entry.libertad !== false
  };
}

/** Busca un escenario por id: primero en el rubro, después en cualquier rubro (por si cambió el nicho). */
export function findAvatarScenario(id = '', niche = '') {
  if (!id) return null;
  const { own, life } = avatarScenariosFor(niche);
  const hit = byId(own, id) || byId(life, id);
  if (hit) return hit;
  for (const key of Object.keys(escenariosBank())) {
    if (key[0] === '_' || key === niche) continue;
    const other = byId(avatarScenariosFor(key).own, id);
    if (other) return other;
  }
  return null;
}

export const findAvatarLocation = (id = '', niche = '') => byId(AVATAR_LOCATIONS, id) || findAvatarScenario(id, niche);

/**
 * Automáticos del selector de lugar: '' rota lugares generales (o, con rubro, sus escenarios + estilo de vida),
 * 'auto_rubro' solo los del rubro y 'auto_vida' solo los de estilo de vida.
 */
export const AVATAR_AUTO_LOCATIONS = {
  auto_rubro: 'Automático: escenarios del rubro',
  auto_vida: 'Automático: estilo de vida y libertad'
};
function autoLocationPool(location = '', niche = '') {
  if (!niche) return AVATAR_LOCATIONS;
  const { own, life, libertad } = avatarScenariosFor(niche);
  if (location === 'auto_vida') return life.length ? life : AVATAR_LOCATIONS;
  if (location === 'auto_rubro') return own.length ? own : AVATAR_LOCATIONS;
  // Intercalados (rubro, vida, rubro…) para que la rotación alterne trabajo y estilo de vida
  const extra = libertad || !own.length ? life : [];
  const pool = [];
  for (let i = 0; i < Math.max(own.length, extra.length); i++) { if (own[i]) pool.push(own[i]); if (extra[i]) pool.push(extra[i]); }
  return pool.length ? pool : AVATAR_LOCATIONS;
}

/**
 * Arma la combinación del video número `n`: lo elegido en el panel, o en 'auto' una rotación distinta para
 * ángulo, lugar y estilo (pasos distintos para que las combinaciones no se repitan seguido).
 * Si el ángulo es caminando y el lugar no permite caminar, pasa al siguiente lugar que sí.
 * Con `niche`, el lugar automático rota los escenarios del rubro y de estilo de vida; cada escenario trae los
 * ángulos que tienen sentido ahí (un setup de streamer no se graba caminando) y su estilo sugerido.
 */
export function pickAvatarScene(n = 0, { angle = '', location = '', mood = '', niche = '' } = {}) {
  const k = Math.floor(Number(n) || 0);
  const fixedCam = findAvatarAngle(angle), fixedLoc = findAvatarLocation(location, niche);
  let pool = autoLocationPool(location, niche);
  // Con ángulo fijo, el lugar automático elige entre los escenarios donde ese ángulo tiene sentido
  if (fixedCam && !fixedLoc) {
    const fits = pool.filter(l => (fixedCam.id === 'selfie_caminando' ? l.walk : true) && (!l.angles || l.angles.includes(fixedCam.id)));
    if (fits.length) pool = fits;
  }
  let loc = fixedLoc || rotate(pool, pool === AVATAR_LOCATIONS ? k * 5 + 1 : k);
  const camsHere = Array.isArray(loc.angles) ? loc.angles.map(findAvatarAngle).filter(Boolean) : [];
  let cam = fixedCam || (camsHere.length ? rotate(camsHere, k + Math.floor(k / pool.length)) : pickAvatarAngle(k));
  if (cam.id === 'selfie_caminando' && !loc.walk) {
    // Lo elegido a mano se respeta: se ajusta lo que estaba en automático
    if (!fixedLoc) {
      // Si el rubro no tiene dónde caminar, primero los de estilo de vida (ciudad, playa…) y recién después los generales
      const walkable = pool.filter(l => l.walk);
      const lifeWalk = niche ? avatarScenariosFor(niche).life.filter(l => l.walk) : [];
      loc = rotate(walkable.length ? walkable : lifeWalk.length ? lifeWalk : AVATAR_LOCATIONS.filter(l => l.walk), walkable.length || lifeWalk.length ? k + 1 : k * 3 + 1);
    } else if (!fixedCam) cam = rotate((camsHere.length ? camsHere : AVATAR_CAMERA_ANGLES).filter(a => a.id !== 'selfie_caminando'), k + 1);
  }
  // + una vuelta extra por cada ronda de ángulos: si no, ángulo y estilo se repetirían juntos cada 9 videos.
  // Un escenario trae su estilo sugerido (streamer → en vivo, playa → inspirador): se usa un video sí y otro no.
  const rotated = rotate(AVATAR_VIDEO_MOODS, k * 2 + 3 + Math.floor(k / AVATAR_CAMERA_ANGLES.length));
  const md = findAvatarMood(mood) || (loc.scenario && loc.mood && k % 2 === 0 ? findAvatarMood(loc.mood) : null) || rotated;
  return { angle: cam, location: loc, mood: md };
}

/** Instrucción del lugar para el prompt. */
export function locationInstruction(loc, niche = '') {
  const l = typeof loc === 'string' ? findAvatarLocation(loc, niche) : loc;
  if (!l) return '';
  if (l.scenario) return `Escenario: la persona está en ${l.prompt}. Todo se ve natural y creíble: el fondo puede estar un poco desenfocado, pero se tiene que reconocer dónde está y a qué se dedica. La persona habla siempre de frente a la cámara. Mismo encuadre, luz y fondo durante todo el video.`;
  return `Lugar: la persona está en ${l.prompt}. El fondo se ve ordenado y natural, suavemente desenfocado para que no distraiga. Mismo encuadre, luz y fondo durante todo el video.`;
}

/** Instrucción del estilo (actitud) para el prompt. */
export function moodInstruction(md) {
  const m = typeof md === 'string' ? findAvatarMood(md) : md;
  return m ? `Cómo es el video: la persona ${m.prompt}. Sin cambiar la voz fija ni sobreactuar.` : '';
}

// Fuente única de estas reglas (avatar-hooks.mjs y clone-video.mjs las importan desde acá; evita ciclo ESM y desfasajes).
export const AVATAR_REF_LINE = 'Animá la escena a partir de la imagen adjunta, manteniendo con fidelidad el aspecto del sujeto, el estilo visual y una expresión natural y cercana.';
export const AVATAR_FAITHFUL_LOOK_LINE = 'Fidelidad visual: mantené la apariencia exacta de la imagen adjunta, sin agregar ni inventar nada que no esté ahí y sin espejar ni invertir horizontalmente la imagen. Conservá tal cual el nivel exacto de vello facial (si está afeitado o con sombra mínima, dejalo así: no agregues, no oscurezcas ni engroses barba ni bigote; si tiene barba, conservá exactamente la misma), la forma de la cara, las cejas, los ojos, el tono de piel, la edad aparente y el mismo corte, color y largo de pelo. No agregues anteojos, gorras, cadenas, accesorios, marcas ni detalles nuevos.';
export const AVATAR_WARDROBE_LINE = 'Vestimenta: el único cambio respecto a la imagen adjunta es la prenda superior, que lleva siempre una remera blanca lisa de manga corta, cuello redondo, sin logos, estampas ni textos en la tela, prolija y bien puesta. Sin prendas encima ni accesorios llamativos, conservando el mismo peinado y aspecto natural de la imagen adjunta. Mantiene esta misma remera blanca durante todo el video para que los clips se puedan unir con continuidad.';
/** Prenda fija del cliente (`avatarConfig.fixedOutfit`): vacía o «remera blanca» = la remera blanca de siempre. */
export function normalizeFixedOutfit(outfit = '') {
  return String(outfit || '').replace(/[\r\n"«»<>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}
export function isWhiteShirtOutfit(outfit = '') {
  const o = normalizeFixedOutfit(outfit).toLowerCase();
  return !o || /^(una )?remera blanca( lisa)?( de manga corta)?$/.test(o);
}
/** Línea de vestimenta para una prenda fija: misma regla que la remera blanca, con la prenda que eligió el cliente. */
export function wardrobeLineFor(outfit = '') {
  if (isWhiteShirtOutfit(outfit)) return AVATAR_WARDROBE_LINE;
  const o = normalizeFixedOutfit(outfit);
  return `Vestimenta: el único cambio respecto a la imagen adjunta es la ropa de arriba, que lleva siempre ${o}, sin logos, estampas ni textos en la tela, prolija y bien puesta. Sin accesorios llamativos, conservando el mismo peinado y aspecto natural de la imagen adjunta. Mantiene esta misma vestimenta (${o}) durante todo el video para que los clips se puedan unir con continuidad.`;
}
export const AVATAR_KEEP_OUTFIT_LINE = 'Vestimenta: mantiene la misma ropa, colores y accesorios que se ven en la imagen adjunta durante todo el video, sin cambios ni agregados, para dar continuidad con los demás clips.';
export const AVATAR_NO_TEXT_LINE = 'Imagen completamente limpia y sin texto: no agregues subtítulos, leyendas, palabras escritas, letras, rótulos, carteles, marcas de agua ni ningún texto superpuesto en ningún momento del video (ni siquiera las palabras que se pronuncian). Todo lo hablado va únicamente en el audio, nunca escrito en pantalla.';
export const AVATAR_FRAMING_LINE = 'Encuadre fijo y parejo: plano medio corto (desde la altura de los pectorales/abajo del pecho hasta dejar un margen chico de 8 a 10% arriba de la cabeza), persona centrada, hombros ocupando cerca del 70% del ancho, cabeza ocupando alrededor de un tercio del alto y ojos en el tercio superior. Cámara fija a la altura de los ojos, sin acercarse ni alejarse durante todo el video.';
export const AVATAR_CLONE_FRAMING_LINE = 'Encuadre exacto y fijo: cámara a la altura de los ojos a unos 85 cm, persona centrada mirando de frente. El borde inferior del cuadro corta justo debajo del pecho (mitad superior de la remera, sin mostrar cintura ni codos). Los hombros ocupan cerca del 75 al 85% del ancho del video. Arriba de la cabeza queda un margen chico y parejo (8 a 10% del alto). La cabeza ocupa aproximadamente un tercio del alto del cuadro y los ojos quedan en el tercio superior. Prohibido hacer zoom, acercarse o alejarse en toda la toma.';

/**
 * Prompt para clip reutilizable de presencia silenciosa (~10 s, boca cerrada):
 * ideal como plano base mientras corre texto en pantalla o voz en off.
 */
export function buildSilentPresencePrompt({ angle = '', language = 'es-AR', look = 'avatar', keepPhoto = false, keepOutfit = false, position = 'bottom', outfit = '' } = {}) {
  void language;
  void look;
  const cam = typeof angle === 'string' ? findAvatarAngle(angle) : angle;
  const pos = position === 'top' ? 'top' : position === 'center' ? 'center' : 'bottom';
  const gestureLine = pos === 'bottom'
    ? 'Mira a cámara con expresión natural, serena y cercana; asiente suavemente con la cabeza validando la idea, parpadea de forma natural y cada tanto señala con el dedo índice hacia ARRIBA (hacia el espacio libre superior), alternando con gestos suaves y medidos con las manos.'
    : pos === 'top'
      ? 'Mira a cámara con expresión natural, serena y cercana; asiente suavemente con la cabeza validando la idea, parpadea de forma natural y cada tanto señala con el dedo índice hacia ABAJO (hacia el espacio libre inferior), alternando con gestos suaves y medidos con las manos.'
      : 'Mira a cámara con expresión natural, serena y cercana; asiente suavemente con la cabeza validando la idea, parpadea de forma natural y hace gestos suaves y medidos con las manos, ideal para acompañar una voz en off.';
  return [
    AVATAR_REF_LINE,
    AVATAR_FAITHFUL_LOOK_LINE,
    AVATAR_NO_TEXT_LINE,
    (keepPhoto || keepOutfit) ? AVATAR_KEEP_OUTFIT_LINE : wardrobeLineFor(outfit),
    cam
      ? `Creá un video vertical 9:16 de aproximadamente 10 segundos. ${angleInstruction(cam)}`
      : `Creá un video vertical 9:16 de aproximadamente 10 segundos. ${AVATAR_FRAMING_LINE}`,
    keepPhoto
      ? 'Mantené el mismo lugar, fondo, iluminación y ambiente de la imagen adjunta durante todo el video.'
      : 'Fondo interior moderno, limpio y suavemente difuminado (bokeh suave) con luz suave y pareja durante todo el video.',
    'SIN HABLAR: la persona mantiene la boca cerrada durante todo el video, sin diálogo, sin murmullos ni audio hablado.',
    gestureLine,
    'Sin música de fondo. Imagen completamente limpia: sin subtítulos, sin letras, sin texto en pantalla, sin marcas de agua, estética natural de video grabado con celular.'
  ].filter(Boolean).join(' ');
}
