/**
 * cartoon-writers-room.mjs — Sala de guionistas de los dibujos animados.
 * ─────────────────────────────────────────────────────────────
 * Lo que hace que una serie corta atrape (y no sea "un personaje explicando algo"):
 *  - BIBLIA DE SERIE: protagonista con deseo, miedo y defecto; obstáculo recurrente; muletilla; gag que se repite;
 *    aliado/rival del elenco; objetivo y final de temporada; lista de situaciones del rubro para no quedarse sin ideas.
 *  - ARCO DE TEMPORADA de 8 capítulos (presentación → escalada → punto medio → crisis → final con semilla de la 2ª).
 *  - MOTORES DE CONFLICTO rotativos (plan que sale mal, mentira que crece, contrarreloj, malentendido…) con su
 *    estructura en 3 tiempos, para que cada capítulo tenga deseo, obstáculo y giro.
 *  - GANCHOS de los primeros 2 s y FINALES que invitan a comentar (dilema, bando, cliffhanger, identificación, giro).
 *  - Control de calidad del guion (sin IA): si falla, se reescribe una vez con las correcciones.
 * Nada de esto elige por el dueño: la propuesta de personaje y serie queda esperando su confirmación.
 */

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export const STORY_ENGINES = [
  { id: 'plan_que_sale_mal', nombre: 'El plan que sale mal', beats: ['arranca el plan con total confianza y ya algo falla en plena acción', 'el intento de arreglarlo empeora todo y aparece un giro inesperado', 'el resultado es lo opuesto a lo buscado (o funciona por pura casualidad)'] },
  { id: 'mentira_que_crece', nombre: 'La mentira que crece', beats: ['dice una mentirita para salir del paso', 'tiene que sostenerla y se le complica cada vez más, alguien está por descubrirla', 'la verdad sale a la luz de la forma más absurda'] },
  { id: 'contrarreloj', nombre: 'Contrarreloj', beats: ['descubre que tiene que lograr algo YA (llega alguien, cierra algo, empieza algo)', 'todo lo que puede salir mal en el apuro sale mal', 'llega justo… o no, con un remate sorpresa'] },
  { id: 'malentendido', nombre: 'El malentendido', beats: ['entiende mal un mensaje, un pedido o una situación', 'actúa con toda seguridad según lo que entendió y arrastra a otro', 'se revela qué era en realidad y la reacción lo dice todo'] },
  { id: 'rival_amistoso', nombre: 'Rival amistoso', beats: ['compite con un compañero del elenco por algo chico pero importante para ellos', 'cada uno hace trampa o redobla la apuesta, escala el duelo', 'gana un tercero, o los dos pierden, o descubren que querían lo mismo'] },
  { id: 'consejo_de_internet', nombre: 'El consejo de internet', beats: ['sigue al pie de la letra un consejo que vio en redes', 'aplicarlo literal produce un desastre visual', 'el remate muestra la forma correcta (el valor real del rubro, dicho en una línea)'] },
  { id: 'cliente_imposible', nombre: 'El pedido imposible', beats: ['alguien llega con un pedido absurdo típico del rubro', 'el protagonista intenta cumplirlo con soluciones cada vez más creativas', 'lo resuelve con una idea brillante o el pedido cambia en el último segundo'] },
  { id: 'secreto', nombre: 'El secreto', beats: ['esconde algo (un error, un regalo, una sorpresa) en plena acción', 'otro personaje está a punto de descubrirlo y hay que esconderlo otra vez', 'se descubre y la reacción es la opuesta a la que temía'] },
  { id: 'expectativa_realidad', nombre: 'Expectativa vs realidad', beats: ['imagina en grande cómo le va a salir (se ve la fantasía)', 'la realidad choca de frente con la fantasía', 'encuentra un punto medio gracioso o una lección inesperada'] },
  { id: 'apuesta', nombre: 'La apuesta', beats: ['apuesta con alguien que puede hacer algo difícil', 'el desafío se complica con obstáculos ridículos', 'cumple de la forma menos pensada o pierde con estilo'] }
];

export const HOOK_OPENERS = [
  { id: 'en_medias_res', texto: 'arranca en el PEOR momento del problema, en plena acción, sin explicar nada' },
  { id: 'objeto_que_cae', texto: 'en el primer segundo algo se cae, se rompe, explota o sale volando' },
  { id: 'frase_contradictoria', texto: 'el protagonista dice algo tranquilo ("todo bajo control") mientras la imagen muestra el desastre' },
  { id: 'reaccion_extrema', texto: 'plano cerrado de una reacción exagerada y enseguida se revela qué la causó' },
  { id: 'pregunta_en_accion', texto: 'el protagonista lanza una pregunta provocadora al espectador mientras corre o hace algo físico' },
  { id: 'imagen_imposible', texto: 'la primera imagen es rara o imposible y obliga a quedarse para entender cómo se llegó ahí' }
];

export const ENDING_TYPES = [
  { id: 'dilema', texto: 'termina frente a una decisión difícil', caption: 'una pregunta de dilema: "¿Vos qué hacías?" con dos opciones claras' },
  { id: 'bando', texto: 'deja dos posturas enfrentadas entre los personajes', caption: 'una pregunta de bando: "¿Team (uno) o team (otro)?"' },
  { id: 'cliffhanger', texto: 'corta en el momento de mayor tensión, con algo que se revela a medias', caption: 'una pregunta sobre qué pasa en el próximo capítulo' },
  { id: 'identificacion', texto: 'remata con una situación MUY reconocible del día a día', caption: 'invitar a etiquetar o mandárselo a quien le pasa lo mismo' },
  { id: 'giro_final', texto: 'remata con un giro que da vuelta todo lo anterior', caption: 'preguntar si lo vieron venir' }
];

/** Arco de temporada de 8 capítulos: qué tiene que pasar en cada uno. */
export const SEASON_BEATS = [
  'PRESENTACIÓN: mostrá qué quiere el protagonista y su mundo en plena acción; el obstáculo aparece por primera vez.',
  'PRIMER INTENTO: va por su deseo y su defecto le juega en contra.',
  'EL RIVAL/ALIADO: entra fuerte el compañero del elenco y complica (o ayuda a medias).',
  'PUNTO MEDIO: logra algo importante, pero con un costo inesperado que cambia la meta.',
  'ESCALADA: las consecuencias del punto medio se acumulan; la relación con el compañero se pone a prueba.',
  'TODO SE COMPLICA: un problema nuevo y más grande; se ríe para no llorar.',
  'CRISIS: su defecto le cuesta caro; parece que pierde todo.',
  'FINAL DE TEMPORADA: logra (o resignifica) su deseo gracias a un cambio propio y deja la semilla de la temporada 2.'
];
export const SEASON_LENGTH = SEASON_BEATS.length;

export function seasonBeatFor(capitulo = 1) {
  const n = Math.max(1, Number(capitulo) || 1);
  const temporada = Math.floor((n - 1) / SEASON_LENGTH) + 1;
  const idx = (n - 1) % SEASON_LENGTH;
  return { temporada, capituloEnTemporada: idx + 1, beat: SEASON_BEATS[idx] };
}

/** Prompt de biblia de serie (reemplaza la idea suelta de serie por una serie con motor dramático). */
export function seriesBiblePrompt({ nicho = '', personaje, elenco = [], cantidad = 3, reglasPersonas = '' } = {}) {
  const castNames = (elenco || []).map(p => `${p.nombre} (${p.rubro || p.personalidad || 'secundario'})`).join(', ');
  return `Sos showrunner de series animadas cortas (capítulos de 20–30 s) que la gente sigue en Reels/TikTok/Shorts. Negocio del cliente: ${nicho || 'servicios'}.
Protagonista fijo: ${personaje.nombre} — ${personaje.descripcion}. Personalidad: ${personaje.personalidad || 'simpático'}.
${castNames ? `Elenco disponible para secundarios (usá SOLO estos nombres): ${castNames}.\n` : ''}Proponé ${cantidad} series DISTINTAS entre sí. Cada una necesita un motor que genere capítulos infinitos:
- "premisa": logline de una línea = quién es + qué QUIERE + qué se lo impide + por qué el público del negocio se identifica.
- "deseo": lo que el protagonista persigue toda la temporada (concreto y visual, no "ser feliz").
- "miedo" y "defecto": el defecto es lo que hace que cada capítulo se complique (ej.: se cree experto, no sabe decir que no, todo lo deja para último momento).
- "obstaculo": el obstáculo recurrente (situación del rubro, un rival del elenco, el reloj, la tecnología…).
- "muletilla": frase corta que repite y la gente empieza a esperar.
- "gag": gag visual recurrente.
- "aliado" y "rival": nombres del elenco (o "" si no hace falta).
- "temporada": {"objetivo":"qué tiene que lograr en 8 capítulos","final":"cómo termina la temporada"}.
- "situaciones": 8 situaciones concretas y cotidianas del rubro para capítulos (sin repetir).
- "tono": comedia, comedia con corazón, sátira suave…
- El negocio aparece como mundo y como saber del protagonista, NUNCA como publicidad.
${reglasPersonas}
Respondé SOLO JSON: [{"titulo":"","premisa":"","tono":"","deseo":"","miedo":"","defecto":"","obstaculo":"","muletilla":"","gag":"","aliado":"","rival":"","temporada":{"objetivo":"","final":""},"situaciones":[""]}]`;
}

/** Limpia la biblia que devuelve el modelo (solo lo que sirve y con largo acotado). */
export function normalizeBible(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const list = (v, n, len) => (Array.isArray(v) ? v : []).map(x => clip(x, len)).filter(Boolean).slice(0, n);
  return {
    deseo: clip(r.deseo, 200),
    miedo: clip(r.miedo, 160),
    defecto: clip(r.defecto, 160),
    obstaculo: clip(r.obstaculo, 200),
    muletilla: clip(r.muletilla, 80),
    gag: clip(r.gag, 160),
    aliado: clip(r.aliado, 40),
    rival: clip(r.rival, 40),
    temporada: { objetivo: clip(r.temporada?.objetivo, 200), final: clip(r.temporada?.final, 200) },
    situaciones: list(r.situaciones, 12, 160)
  };
}

export function hasBible(serie) {
  const b = serie?.biblia;
  return Boolean(b && (b.deseo || b.obstaculo || b.defecto));
}

/** Texto de la biblia para el prompt del capítulo. */
export function bibleBlock(serie) {
  if (!hasBible(serie)) return '';
  const b = serie.biblia;
  return [
    'BIBLIA DE LA SERIE (respetala siempre):',
    b.deseo ? `- Deseo del protagonista: ${b.deseo}` : '',
    b.defecto ? `- Su defecto (lo que complica cada capítulo): ${b.defecto}` : '',
    b.miedo ? `- Su miedo: ${b.miedo}` : '',
    b.obstaculo ? `- Obstáculo recurrente: ${b.obstaculo}` : '',
    b.muletilla ? `- Muletilla (usala como mucho una vez por capítulo, en el momento justo): "${b.muletilla}"` : '',
    b.gag ? `- Gag recurrente (aparece cada 2 o 3 capítulos, con una variación): ${b.gag}` : '',
    b.aliado ? `- Aliado: ${b.aliado}` : '',
    b.rival ? `- Rival: ${b.rival}` : '',
    b.temporada?.objetivo ? `- Objetivo de la temporada: ${b.temporada.objetivo}${b.temporada.final ? ` (final previsto: ${b.temporada.final})` : ''}` : ''
  ].filter(Boolean).join('\n');
}

/**
 * Plan del próximo capítulo: motor, gancho y final que NO se repitan con los últimos capítulos,
 * más el tiempo del arco de temporada que toca y una situación del rubro sin usar.
 */
export function pickEpisodePlan({ capitulo = 1, anteriores = [], serie = null, rng = Math.random } = {}) {
  const prev = (Array.isArray(anteriores) ? anteriores : []).slice(-6);
  const usedMotor = new Set(prev.slice(-3).map(a => a?.plan?.motor).filter(Boolean));
  const usedHook = new Set(prev.slice(-2).map(a => a?.plan?.gancho).filter(Boolean));
  const usedEnd = new Set(prev.slice(-2).map(a => a?.plan?.final).filter(Boolean));
  const pick = (list, used) => {
    const pool = list.filter(x => !used.has(x.id));
    const from = pool.length ? pool : list;
    return from[Math.floor(rng() * from.length) % from.length];
  };
  const season = seasonBeatFor(capitulo || 1);
  // En el capítulo de crisis y en el final de temporada, el cierre es cliffhanger o giro (sostiene la serie)
  const endPool = season.capituloEnTemporada >= SEASON_LENGTH - 1
    ? ENDING_TYPES.filter(e => e.id === 'cliffhanger' || e.id === 'giro_final')
    : ENDING_TYPES;
  const motor = pick(STORY_ENGINES, usedMotor);
  const gancho = pick(HOOK_OPENERS, usedHook);
  const final = pick(endPool, usedEnd);
  const usadas = new Set((Array.isArray(anteriores) ? anteriores : []).map(a => clip(a?.plan?.situacion, 160)).filter(Boolean));
  const situaciones = (serie?.biblia?.situaciones || []).filter(s => !usadas.has(clip(s, 160)));
  const situacion = situaciones.length ? situaciones[Math.floor(rng() * situaciones.length) % situaciones.length] : '';
  return { motor: motor.id, gancho: gancho.id, final: final.id, situacion, temporada: season.temporada, capituloEnTemporada: season.capituloEnTemporada };
}

/** Bloque del plan para el prompt del capítulo. */
export function episodePlanBlock(plan, { escenas = 3 } = {}) {
  if (!plan) return '';
  const motor = STORY_ENGINES.find(m => m.id === plan.motor);
  const gancho = HOOK_OPENERS.find(h => h.id === plan.gancho);
  const final = ENDING_TYPES.find(e => e.id === plan.final);
  const season = seasonBeatFor((plan.temporada - 1) * SEASON_LENGTH + plan.capituloEnTemporada);
  const beats = motor ? (escenas >= 3 ? motor.beats : [motor.beats[0], `${motor.beats[1]}; ${motor.beats[2]}`]) : [];
  return [
    `PLAN DEL CAPÍTULO (temporada ${plan.temporada}, capítulo ${plan.capituloEnTemporada} de ${SEASON_LENGTH}):`,
    `- Momento del arco: ${season.beat}`,
    motor ? `- Motor de conflicto: «${motor.nombre}». ${beats.map((b, i) => `Escena ${i + 1}: ${b}.`).join(' ')}` : '',
    plan.situacion ? `- Situación del rubro para este capítulo: ${plan.situacion}` : '',
    gancho ? `- Gancho de los primeros 2 s: ${gancho.texto}.` : '',
    final ? `- Final: ${final.texto}. El "caption" termina con ${final.caption}.` : '',
    '- El capítulo tiene que tener: un DESEO concreto del protagonista, un OBSTÁCULO que se lo impide y un GIRO que cambia lo que creíamos. Completalos en "conflicto".'
  ].filter(Boolean).join('\n');
}

const MOVEMENT_RE = /(corre|camin|entra|sale|salta|se cae|cae|tropiez|empuj|agarr|tira|lanza|gira|se esconde|escond|persig|choca|levanta|abre|cierra|sube|baja|vuela|explota|rompe|se acerca|se aleja|bail|esquiv|arrastr|patina|resbal|golpe|señala|se da vuelta|atrapa|derrama|mueve|avanza|retrocede)/i;
const STATIC_OPEN_RE = /^(\w+\s){0,4}(mira a c[aá]mara|saluda|se presenta|habla a c[aá]mara|est[aá] (sentad[oa]|parad[oa]) (frente|mirando))/i;

/** Control de calidad del guion (sin IA). Devuelve las correcciones pendientes. */
export function reviewEpisode(story = {}, { duracion = 10 } = {}) {
  const issues = [];
  const escenas = Array.isArray(story.escenas) ? story.escenas : [];
  const first = escenas[0] || {};
  const a1 = String(first.accion || '');
  if (a1.length < 40) issues.push('La escena 1 necesita una acción física concreta y visual (qué pasa, quién se mueve, qué se rompe).');
  else if (STATIC_OPEN_RE.test(a1)) issues.push('La escena 1 arranca con alguien quieto mirando a cámara o saludando: tiene que arrancar en plena acción.');
  else if (!MOVEMENT_RE.test(a1)) issues.push('La escena 1 no tiene movimiento físico: sumá desplazamiento, un objeto que cae o una acción en curso.');
  const limit = Math.round(duracion * 2.5);
  escenas.forEach((e, i) => {
    const words = String(e?.dialogo || '').split(/\s+/).filter(Boolean).length;
    if (words > limit) issues.push(`La escena ${i + 1} tiene demasiado diálogo (${words} palabras): dejá respirar la acción (máximo ${Math.round(duracion * 2)}).`);
  });
  const last = escenas[escenas.length - 1] || {};
  if (escenas.length > 1 && String(last.accion || '').length < 30) issues.push('La última escena necesita un remate visual claro.');
  if (!/[?¿]/.test(String(story.caption || ''))) issues.push('El "caption" tiene que terminar con una pregunta concreta al público para que comente.');
  const cf = story.conflicto || {};
  if (!clip(cf.deseo, 200) || !clip(cf.obstaculo, 200) || !clip(cf.giro, 200)) issues.push('Falta el conflicto completo: "deseo", "obstaculo" y "giro" del capítulo.');
  return issues;
}

/** Aprendizaje de capítulos ya publicados (solo con vistas reales medidas). */
export function cartoonLearningBlock(historias = []) {
  const medidos = (Array.isArray(historias) ? historias : [])
    .map(h => ({ h, v: Number(h?.publicacion?.reel?.metricas?.views) }))
    .filter(x => Number.isFinite(x.v) && x.h?.story?.titulo);
  if (medidos.length < 2) return '';
  medidos.sort((a, b) => b.v - a.v);
  const fmt = x => {
    const m = STORY_ENGINES.find(e => e.id === x.h.plan?.motor);
    return `«${x.h.story.titulo}» (${x.v} vistas${m ? `, motor «${m.nombre}»` : ''})`;
  };
  const lines = [`- El capítulo que más vistas tuvo: ${fmt(medidos[0])}. Repetí lo que lo hizo funcionar (tipo de conflicto, ritmo), no la historia.`];
  if (medidos.length >= 4) lines.push(`- El que menos: ${fmt(medidos[medidos.length - 1])}. Evitá ese enfoque.`);
  return `LO QUE APRENDIMOS DE ESTA SERIE (vistas reales, no inventes cifras):\n${lines.join('\n')}`;
}
