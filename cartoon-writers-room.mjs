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
 * Las reglas de guion y de serie viven en cartoon-script-rules.mjs (acá está el plan de cada capítulo y el control).
 * Nada de esto elige por el dueño: la propuesta de personaje y serie queda esperando su confirmación.
 */

import { momentRanges } from './cartoon-script-rules.mjs';

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Cada motor trae la pregunta que retiene y SOLO los ganchos y finales que combinan con él (al azar se contradecían). */
export const STORY_ENGINES = [
  { id: 'plan_que_sale_mal', nombre: 'El plan que sale mal', beats: ['arranca el plan con total confianza y ya algo falla en plena acción', 'el intento de arreglarlo empeora todo y aparece un giro inesperado', 'el resultado es lo opuesto a lo buscado (o funciona por pura casualidad)'],
    pregunta: '¿va a poder arreglarlo antes de que alguien se dé cuenta?', ganchos: ['en_medias_res', 'objeto_que_cae', 'frase_contradictoria'], finales: ['giro_final', 'identificacion', 'cliffhanger'] },
  { id: 'mentira_que_crece', nombre: 'La mentira que crece', beats: ['dice una mentirita para salir del paso', 'tiene que sostenerla y se le complica cada vez más, alguien está por descubrirla', 'la verdad sale a la luz de la forma más absurda'],
    pregunta: '¿lo van a descubrir?', ganchos: ['frase_contradictoria', 'reaccion_extrema', 'en_medias_res'], finales: ['dilema', 'giro_final', 'cliffhanger'] },
  { id: 'contrarreloj', nombre: 'Contrarreloj', beats: ['descubre que tiene que lograr algo YA (llega alguien, cierra algo, empieza algo)', 'todo lo que puede salir mal en el apuro sale mal', 'llega justo… o no, con un remate sorpresa'],
    pregunta: '¿va a llegar a tiempo?', ganchos: ['en_medias_res', 'objeto_que_cae', 'pregunta_en_accion'], finales: ['cliffhanger', 'giro_final', 'identificacion'] },
  { id: 'malentendido', nombre: 'El malentendido', beats: ['entiende mal un mensaje, un pedido o una situación', 'actúa con toda seguridad según lo que entendió y arrastra a otro', 'se revela qué era en realidad y la reacción lo dice todo'],
    pregunta: '¿cuándo se va a dar cuenta de que entendió mal?', ganchos: ['reaccion_extrema', 'frase_contradictoria', 'imagen_imposible'], finales: ['giro_final', 'identificacion', 'bando'] },
  { id: 'rival_amistoso', nombre: 'Rival amistoso', beats: ['compite con un compañero del elenco por algo chico pero importante para ellos', 'cada uno hace trampa o redobla la apuesta, escala el duelo', 'gana un tercero, o los dos pierden, o descubren que querían lo mismo'],
    pregunta: '¿quién va a ganar?', ganchos: ['pregunta_en_accion', 'objeto_que_cae', 'en_medias_res'], finales: ['bando', 'giro_final', 'dilema'] },
  { id: 'consejo_de_internet', nombre: 'El consejo de internet', beats: ['sigue al pie de la letra un consejo que vio en redes', 'aplicarlo literal produce un desastre visual', 'el remate muestra la forma correcta (el valor real del rubro, dicho en una línea)'],
    pregunta: '¿el consejo va a funcionar?', ganchos: ['imagen_imposible', 'pregunta_en_accion', 'objeto_que_cae'], finales: ['identificacion', 'giro_final', 'bando'] },
  { id: 'cliente_imposible', nombre: 'El pedido imposible', beats: ['alguien llega con un pedido absurdo típico del rubro', 'el protagonista intenta cumplirlo con soluciones cada vez más creativas', 'lo resuelve con una idea brillante o el pedido cambia en el último segundo'],
    pregunta: '¿va a poder cumplir el pedido?', ganchos: ['reaccion_extrema', 'imagen_imposible', 'frase_contradictoria'], finales: ['dilema', 'giro_final', 'identificacion'] },
  { id: 'secreto', nombre: 'El secreto', beats: ['esconde algo (un error, un regalo, una sorpresa) y se ve claramente qué es y de quién lo esconde', 'otro personaje está a punto de descubrirlo y hay que esconderlo otra vez', 'se descubre y la reacción es la opuesta a la que temía'],
    pregunta: '¿lo van a descubrir?', ganchos: ['objeto_que_cae', 'reaccion_extrema', 'frase_contradictoria'], finales: ['giro_final', 'cliffhanger', 'dilema'] },
  { id: 'expectativa_realidad', nombre: 'Expectativa vs realidad', beats: ['anuncia en voz alta y en grande cómo le va a salir, y empieza a hacerlo', 'lo que pasa es exactamente lo contrario de lo que anunció, paso a paso', 'encuentra una salida graciosa usando justo lo que salió mal'],
    pregunta: '¿le va a salir como lo anunció?', ganchos: ['frase_contradictoria', 'imagen_imposible', 'pregunta_en_accion'], finales: ['identificacion', 'giro_final', 'bando'] },
  { id: 'apuesta', nombre: 'La apuesta', beats: ['apuesta con alguien que puede hacer algo difícil', 'el desafío se complica con obstáculos ridículos', 'cumple de la forma menos pensada o pierde con estilo'],
    pregunta: '¿va a cumplir la apuesta?', ganchos: ['pregunta_en_accion', 'en_medias_res', 'objeto_que_cae'], finales: ['bando', 'giro_final', 'cliffhanger'] }
];

export const HOOK_OPENERS = [
  { id: 'en_medias_res', texto: 'arranca en el PEOR momento del problema, en plena acción, y la primera frase deja claro qué quería lograr y qué salió mal' },
  { id: 'objeto_que_cae', texto: 'en el primer segundo se cae o se rompe justo lo que el protagonista más necesitaba' },
  { id: 'frase_contradictoria', texto: 'el protagonista dice algo tranquilo ("todo bajo control") mientras la imagen muestra el desastre' },
  { id: 'reaccion_extrema', texto: 'plano cerrado de una reacción exagerada y antes del segundo 3 se ve qué la causó' },
  { id: 'pregunta_en_accion', texto: 'el protagonista le lanza a otro personaje la pregunta o el desafío del capítulo mientras hace algo físico' },
  { id: 'imagen_imposible', texto: 'la primera imagen es rara o absurda para ese lugar, y la primera frase dice para qué lo está haciendo' }
];

export const ENDING_TYPES = [
  { id: 'dilema', texto: 'cierra el problema del capítulo y deja al protagonista ante una decisión con dos opciones claras, dichas en voz alta', caption: 'una pregunta de dilema: "¿Vos qué hacías?" con dos opciones claras' },
  { id: 'bando', texto: 'cierra el problema y los dos personajes quedan defendiendo posturas opuestas, cada uno en una frase', caption: 'una pregunta de bando: "¿Team (uno) o team (otro)?"' },
  { id: 'cliffhanger', texto: 'cierra el problema del capítulo y en los últimos 2 segundos aparece un problema NUEVO, que se ve claro, y corta ahí', caption: 'una pregunta sobre qué pasa en el próximo capítulo' },
  { id: 'identificacion', texto: 'remata con una situación MUY reconocible del día a día', caption: 'invitar a etiquetar o mandárselo a quien le pasa lo mismo' },
  { id: 'giro_final', texto: 'remata con un giro que da vuelta todo lo anterior usando algo que ya se vio en la escena 1', caption: 'preguntar si lo vieron venir' }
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
  return `Sos showrunner de series animadas cortas (capítulos de 20 o 30 s) que la gente sigue en Reels/TikTok/Shorts. Negocio del cliente: ${nicho || 'servicios'}.
Protagonista fijo: ${personaje.nombre} — ${personaje.descripcion}. Personalidad: ${personaje.personalidad || 'simpático'}.
${castNames ? `Elenco disponible para secundarios (usá SOLO estos nombres): ${castNames}.\n` : ''}Proponé ${cantidad} series DISTINTAS entre sí. Cada una necesita un motor que genere capítulos infinitos:
- "premisa": logline de una línea = quién es + qué QUIERE + qué se lo impide + por qué el público del negocio se identifica.
- "deseo": lo que el protagonista persigue toda la temporada (concreto y visual, no "ser feliz").
- "miedo" y "defecto": el defecto es lo que hace que cada capítulo se complique (ej.: se cree experto, no sabe decir que no, todo lo deja para último momento).
- "mundo": el lugar principal donde pasa casi todo, con 3 o 4 detalles visuales fijos (color, mueble, objeto característico) que se repiten igual en cada capítulo.
- "obstaculo": el obstáculo recurrente (situación del rubro, un rival del elenco, el reloj, la tecnología…).
- "muletilla": frase corta que repite y la gente empieza a esperar.
- "gag": gag visual recurrente.
- "aliado" y "rival": nombres del elenco (o "" si no hace falta).
- "temporada": {"objetivo":"qué tiene que lograr en 8 capítulos","final":"cómo termina la temporada"}.
- "situaciones": los 8 capítulos de la temporada EN ORDEN, uno por línea, cada uno como "X quiere A, pero B, y al final C". Todos pasan en el "mundo", parten de un problema real del público y se entienden sueltos; lo que pasa en uno empuja al siguiente. El 7 es la crisis y el 8 responde al deseo de la temporada.
- "tono": comedia, comedia con corazón, sátira suave…
- El negocio aparece como mundo y como saber del protagonista, NUNCA como publicidad.
${reglasPersonas}
Respondé SOLO JSON: [{"titulo":"","premisa":"","tono":"","deseo":"","miedo":"","defecto":"","mundo":"","obstaculo":"","muletilla":"","gag":"","aliado":"","rival":"","temporada":{"objetivo":"","final":""},"situaciones":[""]}]`;
}

/** Limpia la biblia que devuelve el modelo (solo lo que sirve y con largo acotado). */
export function normalizeBible(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const list = (v, n, len) => (Array.isArray(v) ? v : []).map(x => clip(x, len)).filter(Boolean).slice(0, n);
  return {
    deseo: clip(r.deseo, 200),
    miedo: clip(r.miedo, 160),
    defecto: clip(r.defecto, 160),
    mundo: clip(r.mundo, 260),
    obstaculo: clip(r.obstaculo, 200),
    muletilla: clip(r.muletilla, 80),
    gag: clip(r.gag, 160),
    aliado: clip(r.aliado, 40),
    rival: clip(r.rival, 40),
    temporada: { objetivo: clip(r.temporada?.objetivo, 200), final: clip(r.temporada?.final, 200) },
    situaciones: list(r.situaciones, 12, 240)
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
    b.mundo ? `- Mundo fijo (usá este lugar, con estos mismos detalles, salvo que la idea pida otro): ${b.mundo}` : '',
    b.miedo ? `- Su miedo: ${b.miedo}` : '',
    b.obstaculo ? `- Obstáculo recurrente: ${b.obstaculo}` : '',
    b.muletilla ? `- Muletilla (opcional: solo si sale natural; como mucho una vez): "${b.muletilla}"` : '',
    b.gag ? `- Gag recurrente (opcional: solo si ayuda a ESTA historia): ${b.gag}` : '',
    b.aliado ? `- Aliado: ${b.aliado}` : '',
    b.rival ? `- Rival: ${b.rival}` : '',
    b.temporada?.objetivo ? `- Objetivo de la temporada: ${b.temporada.objetivo}${b.temporada.final ? ` (final previsto: ${b.temporada.final})` : ''}` : ''
  ].filter(Boolean).join('\n');
}

/**
 * Plan del próximo capítulo: motor, gancho y final que NO se repitan con los últimos capítulos,
 * más el tiempo del arco de temporada que toca y la próxima situación de la temporada (en orden).
 * Gancho y final salen de los que combinan con el motor. Si el capítulo ya tiene una idea, no se suma otra situación:
 * eran dos historias distintas metidas en el mismo guion.
 */
export function pickEpisodePlan({ capitulo = 1, anteriores = [], serie = null, idea = '', rng = Math.random } = {}) {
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
  const gancho = pick(HOOK_OPENERS.filter(h => motor.ganchos.includes(h.id)), usedHook);
  const compatibles = endPool.filter(e => motor.finales.includes(e.id));
  const final = pick(compatibles.length ? compatibles : endPool, usedEnd);
  const usadas = new Set((Array.isArray(anteriores) ? anteriores : []).map(a => clip(a?.plan?.situacion, 240)).filter(Boolean));
  const situaciones = (serie?.biblia?.situaciones || []).filter(s => !usadas.has(clip(s, 240)));
  const situacion = String(idea || '').trim() ? '' : (situaciones[0] || '');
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
    `- Momento de la temporada (es el clima de fondo, NO una segunda historia): ${season.beat}`,
    motor ? `- Motor de conflicto: «${motor.nombre}». ${beats.map((b, i) => `Escena ${i + 1}: ${b}.`).join(' ')}` : '',
    plan.situacion ? `- De qué trata este capítulo: ${plan.situacion}` : '',
    gancho ? `- Gancho de los primeros 2 s: ${gancho.texto}.` : '',
    final ? `- Final: ${final.texto}. El "caption" termina con ${final.caption}.` : '',
    motor ? `- Pregunta que mantiene mirando (se abre en la escena 1 y se responde al final): ${motor.pregunta}` : '',
    '- Si algo de este plan no encaja con la idea del capítulo, manda la idea: adaptá el plan, no mezcles dos historias.',
    '- El capítulo tiene que tener: un DESEO concreto del protagonista, un OBSTÁCULO que se lo impide y un GIRO que cambia lo que creíamos. Completalos en "conflicto".'
  ].filter(Boolean).join('\n');
}

const MOVEMENT_RE = /(corre|camin|entra|sale|salta|se cae|cae|tropiez|empuj|agarr|tira|lanza|gira|se esconde|escond|persig|choca|levanta|abre|cierra|sube|baja|vuela|explota|rompe|se acerca|se aleja|bail|esquiv|arrastr|patina|resbal|golpe|señala|se da vuelta|atrapa|derrama|mueve|avanza|retrocede)/i;
const STATIC_OPEN_RE = /^(\w+\s){0,4}(mira a c[aá]mara|saluda|se presenta|habla a c[aá]mara|est[aá] (sentad[oa]|parad[oa]) (frente|mirando))/i;

const TIME_JUMP_RE = /((horas?|d[ií]as?|minutos|semanas?|meses) (despu[eé]s|m[aá]s tarde)|al d[ií]a siguiente|esa misma (noche|tarde)|flashback|recuerda (cuando|c[oó]mo)|sueña (con|que)|se imagina|pantalla dividida|montaje r[aá]pido|mientras tanto,? en)/i;
const READ_TEXT_RE = /(\bse lee\b|se alcanza a leer|(pantalla|cartel|mensaje|chat|notificaci[oó]n|nota|pizarra)[^.;]{0,25}\b(que )?dice\b|con el texto)/i;
const INNER_RE = /(se da cuenta de que|piensa (que|en)|entiende que|comprende que|reflexiona|siente que)/i;
const TIMED_RE = /\d+\s*-\s*\d+\s*s\s*:/g;
const norm = v => clip(v, 200).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Nombre de pila para comparar personajes: "Camila (la due\u00f1a)" o "Camila Ruiz" cuentan como "camila". */
const who = v => norm(v).split(/[\s(,.:;-]+/).filter(Boolean)[0] || '';

/** Quiénes hablan en "Nombre: frase / Nombre: frase". */
function speakersOf(dialogo) {
  return [...String(dialogo || '').matchAll(/(?:^|[\n/|]|[.?!…"»]\s)\s*([A-ZÁÉÍÓÚÑ][\p{L}]{1,20})\s*:/gu)].map(m => m[1]);
}

/**
 * Control del guion sin IA. Devuelve [{ grave, texto }]: lo grave rompe el video (no se entiende o Flow no lo puede
 * hacer) y frena el modo automático; lo demás solo se pide corregir.
 */
export function inspectEpisode(story = {}, { duracion = 10, escenas: esperadas = 0, permitidos = [] } = {}) {
  const out = [];
  const add = (grave, texto) => out.push({ grave, texto });
  const escenas = Array.isArray(story.escenas) ? story.escenas : [];
  const first = escenas[0] || {};
  const a1 = String(first.accion || '').replace(/^\s*\d+\s*-\s*\d+\s*s\s*:\s*/i, '');
  if (esperadas && escenas.length !== esperadas) add(true, `Tienen que ser exactamente ${esperadas} escenas (llegaron ${escenas.length}).`);
  if (a1.length < 40) add(true, 'La escena 1 necesita una acción física concreta y visual (qué pasa, quién se mueve, qué se rompe).');
  else if (STATIC_OPEN_RE.test(a1)) add(true, 'La escena 1 arranca con alguien quieto mirando a cámara o saludando: tiene que arrancar en plena acción.');
  else if (!MOVEMENT_RE.test(a1)) add(false, 'La escena 1 no tiene movimiento físico: sumá desplazamiento, un objeto que cae o una acción en curso.');
  if (!clip(first.dialogo, 10) && !clip(first.narracion, 10)) add(true, 'En la escena 1 nadie dice qué quiere el protagonista ni qué salió mal: la primera frase del diálogo lo tiene que dejar claro.');

  const limit = Math.round(duracion * 2.5);
  const enUno = new Set((first.enEscena || []).map(who));
  const elenco = new Set((permitidos || []).map(who));
  const lugares = new Set();
  escenas.forEach((e, i) => {
    const n = i + 1;
    const accion = String(e?.accion || '');
    const words = String(e?.dialogo || '').split(/\s+/).filter(Boolean).length;
    if (words > limit) add(false, `La escena ${n} tiene demasiado diálogo (${words} palabras): dejá respirar la acción (máximo ${Math.round(duracion * 2)}).`);
    if ((accion.match(TIMED_RE) || []).length < 3) add(false, `La escena ${n} no tiene sus 3 momentos (${momentRanges(duracion).join(', ')} s): decí qué cambia en cada uno.`);
    if (TIME_JUMP_RE.test(accion)) add(true, `La escena ${n} salta de tiempo o de lugar (recuerdo, sueño, "más tarde", montaje): todo pasa en tiempo real y en el mismo lugar.`);
    if (READ_TEXT_RE.test(accion)) add(true, `La escena ${n} depende de un texto que hay que leer y el video no muestra texto: que alguien lo diga en voz alta.`);
    if (INNER_RE.test(accion)) add(false, `La escena ${n} cuenta un pensamiento: mostralo con un gesto, un objeto o una frase.`);
    if (e?.lugar) lugares.add(norm(e.lugar));
    else add(false, `Falta el "lugar" de la escena ${n}.`);
    if (i > 0 && !clip(e?.causa, 10)) add(false, `Falta la "causa" de la escena ${n}: qué hecho de la escena anterior la provoca.`);
    const presentes = (e?.enEscena || []).map(norm);
    if (!presentes.length) add(false, `Falta "enEscena" en la escena ${n}: quiénes se ven.`);
    if (i > 0 && enUno.size) {
      const nuevos = (e?.enEscena || []).filter(x => !enUno.has(who(x)));
      if (nuevos.length) add(true, `${nuevos.join(' y ')} aparece recién en la escena ${n}: tiene que verse desde la escena 1 (si no, el video le inventa otra cara).`);
    }
    if (presentes.length > 2) add(false, `La escena ${n} tiene ${presentes.length} personajes: como mucho el protagonista y 1 más.`);
    if (presentes.length) {
      const mudos = [...new Set(speakersOf(e?.dialogo))].filter(s => !presentes.some(p => p.split(' ').includes(norm(s))));
      if (mudos.length) add(false, `En la escena ${n} habla ${mudos.join(' y ')} pero no está en "enEscena".`);
    }
    if (elenco.size) {
      const fuera = (e?.enEscena || []).filter(x => !elenco.has(who(x)));
      if (fuera.length) add(true, `${fuera.join(' y ')} no es del elenco: usá solo personajes con foto.`);
    }
  });
  if (lugares.size > 1) add(false, `La historia usa ${lugares.size} lugares distintos: usá uno solo y copiá el mismo texto de "lugar" en todas las escenas.`);

  const last = escenas[escenas.length - 1] || {};
  if (escenas.length > 1 && String(last.accion || '').length < 30) add(true, 'La última escena necesita un remate visual claro.');
  if (!clip(story.logline, 300)) add(false, 'Falta el "logline": la historia en una frase ("X quiere A, pero B, y al final C").');
  if (!/[?¿]/.test(String(story.caption || ''))) add(false, 'El "caption" tiene que terminar con una pregunta concreta al público para que comente.');
  const cf = story.conflicto || {};
  if (!clip(cf.deseo, 200) || !clip(cf.obstaculo, 200) || !clip(cf.giro, 200)) add(true, 'Falta el conflicto completo: "deseo", "obstaculo" y "giro" del capítulo.');
  return out;
}

/** Lo mismo, solo los textos (para pedir las correcciones). */
export const reviewEpisode = (story, opts) => inspectEpisode(story, opts).map(x => x.texto);

/** Aprendizaje de capítulos ya publicados (solo con vistas reales medidas). */
export function cartoonLearningBlock(historias = []) {
  const medidos = (Array.isArray(historias) ? historias : [])
    .map(h => {
      const m = h?.publicacion?.reel?.metricas;
      const seg = (h?.story?.escenas || []).reduce((a, e) => a + (Number(e?.duracion) || 0), 0);
      const visto = Number(m?.avgWatchSec);
      // Retención: cuánto del video mira la gente en promedio (Instagram la da solo en cuentas conectadas a Meta)
      return { h, v: m?.views == null ? NaN : Number(m.views), r: visto > 0 && seg > 0 ? Math.min(100, Math.round(visto / seg * 100)) : null };
    })
    .filter(x => Number.isFinite(x.v) && x.h?.story?.titulo);
  if (medidos.length < 2) return '';
  medidos.sort((a, b) => b.v - a.v);
  const fmt = x => {
    const m = STORY_ENGINES.find(e => e.id === x.h.plan?.motor);
    return `«${x.h.story.titulo}» (${x.v} vistas${x.r != null ? `, miran en promedio el ${x.r}%` : ''}${m ? `, motor «${m.nombre}»` : ''})`;
  };
  const lines = [`- El capítulo que más vistas tuvo: ${fmt(medidos[0])}. Repetí lo que lo hizo funcionar (tipo de conflicto, ritmo), no la historia.`];
  if (medidos.length >= 4) lines.push(`- El que menos: ${fmt(medidos[medidos.length - 1])}. Evitá ese enfoque.`);
  const conR = medidos.filter(x => x.r != null).sort((a, b) => b.r - a.r);
  if (conR.length >= 2) lines.push(`- El que mejor RETUVO: ${fmt(conR[0])}. Es la vara: copiá cómo abre la pregunta y cuánto tarda en responderla.`);
  return `LO QUE APRENDIMOS DE ESTA SERIE (vistas reales, no inventes cifras):\n${lines.join('\n')}`;
}
