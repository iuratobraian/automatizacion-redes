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

/** Instrucción de los gestos de cierre: uno por frase, en orden. */
export function closersInstruction(closers = []) {
  if (!closers.length) return '';
  return `Son cierres de video del mismo canal que los ganchos: misma persona, misma ropa prolija y el mismo tono profesional y seguro (cercano pero no informal ni payasesco). Después de cada frase la persona hace su gesto final, breve y medido, y recién ahí queda quieta en la pausa. ${closers.map((c, i) => `Frase ${i + 1}: ${c.gesture}.`).join(' ')}`;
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
  { id: 'sorpresa', label: 'Reacción / sorpresa', prompt: 'empieza cada frase con una expresión de sorpresa genuina (cejas arriba) y después la dice con convicción' }
];

const byId = (list, id) => list.find(x => x.id === id) || null;
const rotate = (list, n) => list[((Math.floor(Number(n) || 0) % list.length) + list.length) % list.length];
export const findAvatarLocation = (id = '') => byId(AVATAR_LOCATIONS, id);
export const findAvatarMood = (id = '') => byId(AVATAR_VIDEO_MOODS, id);

/**
 * Arma la combinación del video número `n`: lo elegido en el panel, o en 'auto' una rotación distinta para
 * ángulo, lugar y estilo (pasos distintos para que las combinaciones no se repitan seguido).
 * Si el ángulo es caminando y el lugar no permite caminar, pasa al siguiente lugar que sí.
 */
export function pickAvatarScene(n = 0, { angle = '', location = '', mood = '' } = {}) {
  const fixedCam = findAvatarAngle(angle), fixedLoc = findAvatarLocation(location);
  let cam = fixedCam || pickAvatarAngle(n);
  let loc = fixedLoc || rotate(AVATAR_LOCATIONS, n * 5 + 1);
  if (cam.id === 'selfie_caminando' && !loc.walk) {
    // Lo elegido a mano se respeta: se ajusta lo que estaba en automático
    if (!fixedLoc) loc = rotate(AVATAR_LOCATIONS.filter(l => l.walk), n * 3 + 1);
    else if (!fixedCam) cam = pickAvatarAngle(n + 1);
  }
  // + una vuelta extra por cada ronda de ángulos: si no, ángulo y estilo se repetirían juntos cada 9 videos
  const md = findAvatarMood(mood) || rotate(AVATAR_VIDEO_MOODS, n * 2 + 3 + Math.floor((Number(n) || 0) / AVATAR_CAMERA_ANGLES.length));
  return { angle: cam, location: loc, mood: md };
}

/** Instrucción del lugar para el prompt. */
export function locationInstruction(loc) {
  const l = typeof loc === 'string' ? findAvatarLocation(loc) : loc;
  return l ? `Lugar: la persona está en ${l.prompt}. El fondo se ve real y ordenado, suavemente desenfocado para que no distraiga. Mismo encuadre, luz y fondo durante todo el video.` : '';
}

/** Instrucción del estilo (actitud) para el prompt. */
export function moodInstruction(md) {
  const m = typeof md === 'string' ? findAvatarMood(md) : md;
  return m ? `Cómo es el video: la persona ${m.prompt}. Sin cambiar la voz fija ni sobreactuar.` : '';
}
