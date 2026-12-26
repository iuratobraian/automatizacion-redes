/**
 * avatar-hooks.mjs — Ganchos fuertes predeterminados por nicho y constructor de prompts
 * para generar videos cortos (~3 segundos) de Avatar Real con Gemini.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { avatarKitForNiche, avatarKitPhrases, avatarPhraseFunction } from './avatar-phrase-kit.mjs';
import { findAvatarAngle, angleInstruction, closersInstruction, findAvatarLocation, findAvatarMood, findCloserByPhrase, locationInstruction, moodInstruction } from './avatar-scenes.mjs';

export const AVATAR_HOOKS_BY_NICHE = {
  trading: [
    '¿Sabías que el 90% pierde por esto?',
    'Dejá de operar así hoy mismo',
    'El error silencioso que vacía tu cuenta',
    'Nadie te explica esto sobre el mercado',
    'Mirá esto antes de abrir otra operación',
    '3 segundos para cambiar tu forma de operar',
    'La regla que me salvó miles de dólares',
    '¿Por qué todos entran tarde al movimiento?'
  ],
  estetica: [
    '¿Sabías esto sobre tu piel?',
    'El secreto que no te cuentan en estética',
    'Dejá de cometer este error con tu rostro',
    'Mirá el cambio real en solo minutos',
    'Esto arruina tu rutina sin que lo notes',
    'El tratamiento que todas están pidiendo',
    'Antes de hacerte esto, mirá el video',
    '¿Querés resultados naturales sin filtros?'
  ],
  marketing: [
    '¿Sabías por qué tus reels no venden?',
    'El error número 1 en tu Instagram hoy',
    'Dejá de publicar sin estrategia',
    'Así captás clientes todos los días',
    'Nadie mira tus historias por esta razón',
    'El gancho de 3 segundos que multiplica vistas',
    'Mirá esto antes de pagar publicidad',
    'Tu competencia ya está usando esto'
  ],
  gastronomia: [
    '¿Sabías este secreto de nuestra cocina?',
    'No vas a creer cómo queda esto',
    'El plato más pedido de la semana',
    'Si probás esto, no volvés atrás',
    'Mirá lo que acaba de salir del horno',
    'El detalle que cambia todo el sabor',
    'Tenés que probar esto hoy mismo',
    '¿Antojo de algo increíble?'
  ],
  fitness: [
    '¿Sabías que estás entrenando mal esto?',
    'Dejá de perder tiempo en el gimnasio',
    'El cambio empieza con estos 3 segundos',
    'El error que frena tus resultados',
    'Probá esto en tu próxima rutina',
    'Nadie te dice la verdad sobre bajar grasa',
    'Mirá esta técnica antes de entrenar',
    '¿Sin tiempo? Hacé esto hoy'
  ],
  inmobiliaria: [
    '¿Sabías esto antes de comprar tu propiedad?',
    'El error que te cuesta miles al invertir',
    'Mirá esta oportunidad antes que se venda',
    'Lo que nadie revisa antes de firmar',
    'Así elegís la mejor zona para invertir',
    '¿Alquilás o buscás tu casa propia?',
    '3 claves para no perder plata en ladrillos',
    'Esta propiedad no dura una semana'
  ],
  ecommerce: [
    '¿Sabías que podés recibirlo hoy mismo?',
    'Mirá por qué todos lo están comprando',
    'Llegó lo más pedido del mes',
    'Últimas unidades disponibles hoy',
    'No compres sin ver esto primero',
    'El producto que te soluciona el día',
    'Aprovechá esta promo antes que termine',
    '¿Todavía no conocés esto?'
  ],
  salud: [
    '¿Sabías qué pasa en tu cuerpo cuando hacés esto?',
    'Prestá atención a esta señal hoy',
    'El hábito simple que cambia tu bienestar',
    'Dejá de creer este mito sobre tu salud',
    'Consultá esto antes de automedicarte',
    '3 segundos para cuidar tu salud hoy',
    'Lo que tu cuerpo intenta decirte',
    '¿Sentís cansancio todo el día?'
  ],
  coaching: [
    '¿Sabías qué te está frenando hoy?',
    'Escuchá esto si sentís que no avanzás',
    'El hábito que cambió mi mentalidad',
    'Dejá de postergar tu propio proyecto',
    'Una pregunta que te cambia el día',
    'Nadie va a venir a hacerlo por vos',
    'Mirá esto si necesitás claridad hoy',
    'El primer paso dura solo 3 segundos'
  ],
  moda: [
    'Tenés el placard lleno y nada que ponerte', 'No es tu cuerpo, es el calce errado',
    '3 señales para detectar una tela de mala calidad', '¿Pagás marca o pagás costura y buena tela?',
    'El error silencioso que arruina tus zapatillas blancas', 'Con 5 básicos armás looks para toda la semana',
    'Antes de comprar en liquidación, mirá la etiqueta', 'Lo barato en calzado te sale carísimo después'
  ],
  belleza: [
    'Tu pelo no se arruina solo en casa', 'Antes de decolorarte el pelo, escuchá esto',
    'Si tu esmaltado dura tres días, mirá esto', 'No es falta de producto, es mala técnica',
    '¿Por qué tu color cambia a las semanas?', 'Arrancarte el semipermanente destruye tu uña natural',
    'Tres errores con la planchita que queman puntas', 'Un buen corte se nota cuando crece solo'
  ],
  servicios: [
    'Lo barato en tu casa termina saliendo carísimo', 'Antes de contratar por precio, preguntá estas cosas',
    '¿Sentís olor a gas? Hacé esto primero', '3 señales de que tu instalación eléctrica peligra',
    'El error que arruina tu aire acondicionado nuevo', 'No es humedad de afuera, es pérdida interna',
    'Cómo saber si un presupuesto es realmente honesto', 'Esto reviso primero cuando entro a una urgencia'
  ],
  emprendimiento: [
    'Cobrás barato porque te da miedo perder clientes', 'Tu negocio factura bien pero vos vivís sin plata',
    'Si no podés tomarte vacaciones, tenés un autoempleo', '3 señales de que estás regalando tu trabajo',
    'No te faltan clientes, te falta proceso de venta', 'Antes de contratar gente, ordená tus números básicos',
    'Crecer sin estructura solo multiplica el caos diario', 'POV: trabajás doce horas y seguís tapado'
  ],
  finanzas: [
    'No te falta sueldo, te falta un plan', 'Pagar el mínimo de la tarjeta te hunde',
    'Tus gastos hormiga se llevan el ahorro mensual', '¿Sabés adónde se fue tu plata este mes?',
    'Las cuotas chicas juntas arman una deuda gigante', 'Sin fondo de emergencia, cualquier imprevisto es deuda',
    'Hablar de plata en pareja evita peleas futuras', 'Ahorrar lo que sobra casi nunca funciona'
  ],
  productividad: [
    'No te falta tiempo, te falta foco diario', 'Estar ocupado todo el día no es avanzar',
    'Tres prioridades reales valen más que veinte tareas', 'Si todo es urgente, nada se termina bien',
    'Tu celular decide en qué gastás tu atención', 'Dormir poco destruye tu claridad al otro día',
    'Tu agenda debería reflejar lo que realmente importa', 'Ordenar tu mañana lleva solo cinco minutos'
  ],
  psicologia: [
    'No es pereza, muchas veces es agotamiento emocional', 'POV: sonreís afuera mientras por dentro estás agotado',
    '¿Te cuesta decir no sin sentir culpa después?', '3 señales de que estás cargando demasiado estrés',
    'Ir a terapia no es solo para crisis graves', 'Si todo te sobrepasa últimamente, frená y escuchate',
    'El duelo no siempre tiene un orden prolijo', 'Esto aprendí tras años escuchando historias en consulta'
  ],
  creadores: [
    'Subís videos todos los días y nadie te ve', 'No te falta carisma, te falta un buen gancho',
    '3 señales de que estás regalando tu trabajo', 'POV: grabaste diez tomas y odiaste todas',
    'Lo que aprendí después de cien videos sin vistas', 'Antes de aceptar otro canje, escuchá esto',
    '¿Creás contenido para tu audiencia o para colegas?', 'Mil seguidores fieles valen más que cien mil'
  ],
  ia: [
    '¿Todavía hacés esta tarea a mano?', 'La IA no te reemplaza, te potencia',
    'Tres tareas que podés automatizar hoy', 'POV: terminás tu trabajo en dos horas',
    'Usar IA mal te hace perder tiempo', 'Un buen pedido cambia todo el resultado',
    'Si le temés a la IA, escuchá esto', 'No es magia, es saber pedir bien'
  ],
  mascotas: [
    '¿Tu perro te pide ayuda y no lo ves?', 'Tres señales de alerta que muchos pasan por alto',
    'No es capricho, es conducta mal entendida', 'Lo que comés vos puede enfermar a tu gato',
    'Si tu cachorro muerde, esto te interesa', 'POV: volvés del paseo y no revisás sus patas',
    'Antes del calor, revisá esto en tu perro', 'Ese ladrido te está diciendo algo importante'
  ],
  educacion: [
    '¿Tu hijo estudia horas y no rinde?', 'Estudiar más no siempre es estudiar mejor',
    'Aprender un idioma no es memorizar listas', 'Tres errores que te traban al estudiar',
    'Nadie te enseñó a estudiar de verdad', 'Antes de elegir curso, mirá esto',
    'Si te cuesta inglés, esto te pasa', 'El examen no te ganó, te desordenó'
  ],
  turismo: [
    '¿Estás planificando tu viaje como un error?', 'Lo barato al reservar sale caro',
    'No es el destino, es la planificación', 'Antes de reservar, mirá este detalle clave',
    'Si viajás con chicos, esto importa', 'El peor momento para sacar pasajes',
    'Tu escapada falla por esta decisión', '¿Sabés cuál es la mejor temporada real?'
  ],
  automotor: [
    'Ese ruido en tu auto no es normal', '¿Tu mecánico te explicó qué te cobró?',
    'Antes de comprar ese usado, revisá esto', 'Tres señales de que te están chamuyando',
    'No es el auto, es el mantenimiento', 'POV: ignoraste el ruido y salió caro',
    'Lo barato en repuestos termina saliendo caro', 'Si te vibra el volante, escuchá esto'
  ],
  construccion: [
    '¿Tu obra va a costar el doble?', 'La humedad no se tapa, se arregla',
    'Ese presupuesto barato te va a doler', 'Antes de romper, mirá bien los planos',
    '¿Tu albañil te dio fechas o excusas?', 'Tres errores que encarecen cualquier reforma',
    'Ampliar tu casa también puede arruinarla', 'El material barato se paga dos veces'
  ],
  legal: [
    '¿Tu monotributo todavía encaja con tu realidad?', 'Firmaste ese contrato sin entenderlo del todo',
    'Heredar también puede convertirse en un problema', 'Facturar mal te puede complicar todo después',
    'Ese alquiler verbal te deja desprotegido hoy', '¿Tu marca está registrada a tu nombre?',
    'Sin socios claros, el negocio se complica', 'Un despido mal manejado duele a los dos'
  ],
  eventos: [
    'Tu evento se arruina por mala planificación', 'El proveedor barato termina saliendo carísimo',
    'Tres errores que te arruinan la fiesta', 'No es el salón, es la organización',
    'POV: el DJ llegó tarde a tu evento', 'Un imprevisto puede desarmar todo tu evento',
    'La fecha no es lo primero a definir', 'Antes de pagar, revisá esto del contrato'
  ],
  general: [
    '¿Sabías que...?',
    'Prestá mucha atención a esto',
    'Nadie te está contando esto',
    'Mirá esto antes de seguir bajando',
    'El error que casi todos cometen',
    '3 segundos que te van a servir hoy',
    'Te cuento un secreto rápido',
    '¿Te pasa esto todos los días?'
  ]
};

/**
 * Rubro a partir de lo que escribió el cliente (sin tildes ni mayúsculas). Van de lo más puntual a lo más amplio y
 * gana la primera regla que coincide: "peluquería canina" es mascotas, "agencia de viajes" es turismo y "ropa
 * deportiva" es moda. Cada clave de AVATAR_HOOKS_BY_NICHE coincide con su propia regla.
 */
const AVATAR_NICHE_RULES = [
  ['mascotas', /mascota|veterin|pet ?shop|\bpets?\b|perro|\bgatos?\b|canin|felin|adiestr/],
  ['turismo', /turis|viaje|travel|hotel|hostel|hosped|alojamiento|cabana|excursion/],
  ['eventos', /evento|fiesta|casamiento|\bbodas?\b|wedding|cumplea|\bquince\b|\b15 anos|catering|\bdj\b|cotillon|ambientacion/],
  ['legal', /abogad|legal|juridic|contador|contab|impuest|escriban|notari|monotribut|\bafip\b|tributar|gestoria|sucesion/],
  ['automotor', /automotor|automovil|\bautos?\b|concesionar|mecanic|\bmotos?\b|vehicul|neumatic|gomeria|repuesto|car ?wash|detailing|^taller$/],
  ['construccion', /construc|arquitect|reforma|remodel|alban|corralon|durlock|steel ?frame|ferreter|interiorism|disenos? de interior/],
  ['ia', /inteligencia artificial|\bia\b|\bai\b|chatgpt|\bgpt\b|chatbot|tecnolog|software|saas|programac|desarrollo web/],
  ['psicologia', /psico|\bterapeuta|terapia de pareja|^terapia$|psiquiatr|salud mental|ansiedad|autoestima/],
  ['estetica', /estet|piel|facial|\bspa\b|dermat|depil|botox|cosmiatr/],
  ['belleza', /bellez|beauty|peluq|barber|cabello|\bpelo\b|^unas$|unas (esculpid|de gel|acril)|esmaltad|kapping|capilar|\bnails?\b|manicur|pedicur|makeup|maquill|cejas|pestan|lashes/],
  ['moda', /\bmoda\b|(?<!(lavadero|lavanderia|lavado) de )\bropa\b|indument|boutique|fashion|calzado|zapat|joyer|bijou|lenceria|outfit|showroom/],
  ['fitness', /\bfit\b|fitness|gym|gimnas|entren|deport|pilates|yoga|crossfit|musculac/],
  ['gastronomia', /gastro|restaur|comida|\bcafe|pastel|\bbar(es)?\b|cocina|food|panader|parrill|pizz|helader|cerveceria|vianda/],
  ['salud', /salud|medic|odonto|dentist|nutri|kine|fisio|rehabilit|terapia fisica|clinica|consultorio|farmac|optica|bienestar/],
  ['inmobiliaria', /inmob|propied|venta de casas|casas en venta|depto|real\s*estate|bienes r|alquileres|alquiler de (casa|depart|depto|propied|local)|loteo/],
  ['trading', /trad(?!ic|uc)|cripto|crypto|bitcoin|bolsa de valores|\bbolsa\b(?! de)|forex|inversion|cedear/],
  ['finanzas', /finanz|financ|ahorro|deuda|credito|prestamo|\bseguros?\b|jubilac/],
  ['marketing', /market|agencia de (marketing|publicidad|comunicacion|redes|contenido|disen)|^agencia$|redes|social media|disen|publicid|branding|community|\bseo\b/],
  ['creadores', /creador|creator|influenc|youtub|stream|tiktok|\bugc\b|podcast|blogger|vlog|contenido/],
  ['ecommerce', /tienda|ecom|shop|ventas? online|venta de productos|venta por mayor|venta minorista|^ventas?$|catalog|retail|mayorist|dropship|almacen|kiosco|\bdeco\b|decoracion|muebl/],
  ['educacion', /educ|escuela|colegio|jardin de infantes|jardin maternal|docente|profesor|\bprofes?\b|clases|idioma|ingles|academia|tutor|apoyo escolar|universi|instituto|capacitac/],
  ['coaching', /coach|mentor|curso|desarroll|lider|motivac|mentalidad/],
  ['servicios', /servicio|plomer|gasista|electricist|cerrajer|limpieza|fumigac|mudanza|tecnico|reparac|mantenimiento|jardiner|pintor|refrigeracion|lavanderia|lavadero|fletes|oficio/],
  ['productividad', /productiv|gestion del tiempo|organizacion personal|habito|agenda|\bfoco\b/],
  ['emprendimiento', /emprend|pyme|startup|negocio propio|founder|franquicia|freelance|independiente/]
];

export function normalizeAvatarNiche(raw = '') {
  const s = String(raw || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  if (!s) return 'general';
  const rule = AVATAR_NICHE_RULES.find(([k, re]) => AVATAR_HOOKS_BY_NICHE[k] && re.test(s));
  if (rule) return rule[0];
  return AVATAR_HOOKS_BY_NICHE[s] ? s : 'general';
}

/**
 * Bancos de ganchos en avatar-hooks-bank/:
 * - <nicho>-guiones.json: los ganchos de los guiones del nicho, acortados a ~3 s (van primero).
 * - _retencion.json: ganchos universales de retención (bucle abierto, error, mito, identificación…) que no
 *   nombran un tema puntual, así se unen con cualquier apoyo. Se intercalan con los del nicho.
 * - <nicho>.json: banco grande del nicho (160 por nicho).
 */
const HOOKS_BANK_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'avatar-hooks-bank');
const hooksBankCache = new Map();
function hooksBankFor(key) {
  if (hooksBankCache.has(key)) return hooksBankCache.get(key);
  let list = [];
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(HOOKS_BANK_DIR, `${key}.json`), 'utf8'));
    if (Array.isArray(raw)) list = raw.map(h => String(h || '').trim()).filter(Boolean);
  } catch {}
  hooksBankCache.set(key, list);
  return list;
}

export function getHooksForNiche(niche = '') {
  const key = normalizeAvatarNiche(niche);
  const seen = new Set();
  // Cada toma (3 frases) lleva 1 arranque universal, 1 del rubro y 1 conector («Te explico por qué pasa esto»):
  // el avatar siempre tiene con qué abrir CUALQUIER video y además con qué volver ENTRE explicaciones para darle
  // pie a la voz de la asistente. Las frases de un tema puntual solo se usan cuando el guion habla de ese tema.
  // Antes que todo va el KIT del nicho (avatar-phrase-kit.mjs): frases con palabras del rubro que abren, dan pie a
  // la asistente o cierran cualquier tema del nicho. Vienen ordenadas para que las primeras 4 ya armen un video
  // completo; los conectores generales y el resto quedan de reserva para cuando el kit ya está grabado.
  const topical = [...(AVATAR_HOOKS_BY_NICHE[key] || AVATAR_HOOKS_BY_NICHE.general), ...hooksBankFor(`${key}-guiones`), ...hooksBankFor(key)];
  return [...avatarKitPhrases(key), ...interleaveTakes(hooksBankFor('_retencion'), topical, hooksBankFor('_conectores'))]
    .filter(h => { const k = avatarHookKey(h); if (!k || seen.has(k)) return false; seen.add(k); return true; });
}

/**
 * Une de a tomas de 3: arranque universal, rubro, conector. Cuando se acaban los conectores sigue como antes:
 * universal, rubro, universal (sin repetir: getHooksForNiche descarta repetidos y correría las tomas).
 */
function interleaveTakes(universal = [], topical = [], connectors = []) {
  const out = [];
  let u = 0, t = 0, c = 0;
  while (u < universal.length || t < topical.length) {
    if (u < universal.length) out.push(universal[u++]);
    if (t < topical.length) out.push(topical[t++]);
    if (c < connectors.length) out.push(connectors[c++]);
    else if (u < universal.length) out.push(universal[u++]);
  }
  return out;
}

export function getConnectorsBank() {
  return [...hooksBankFor('_conectores')];
}

let connectorHookKeys = null;
/** ¿La frase pertenece al banco universal de conectores (_conectores.json)? */
export function isConnectorAvatarPhrase(text = '') {
  if (!connectorHookKeys) {
    connectorHookKeys = new Set(hooksBankFor('_conectores').map(avatarHookKey).filter(Boolean));
  }
  const k = avatarHookKey(text);
  return Boolean(k) && connectorHookKeys.has(k);
}

/**
 * Solo ganchos (sin conectores ni cierres): primero aperturas del kit (abre_*), después
 * retención universal y ganchos del nicho intercalados.
 */
export function getPureHooksForNiche(niche = '') {
  const key = normalizeAvatarNiche(niche);
  const seen = new Set();
  const kitOpeners = avatarKitForNiche(key).filter(x => /^abre_/.test(x.fn)).map(x => x.phrase);
  const topical = [...(AVATAR_HOOKS_BY_NICHE[key] || AVATAR_HOOKS_BY_NICHE.general), ...hooksBankFor(`${key}-guiones`), ...hooksBankFor(key)];
  return [...kitOpeners, ...interleaveTakes(hooksBankFor('_retencion'), topical, [])]
    .filter(h => {
      const k = avatarHookKey(h);
      if (!k || seen.has(k)) return false;
      if (isConnectorAvatarPhrase(h) || findCloserByPhrase(h)) return false;
      const fn = avatarPhraseFunction(h, key);
      if (fn && !/^abre_/.test(fn)) return false;
      seen.add(k);
      return true;
    });
}

let universalHookKeys = null;
/**
 * ¿La frase viene del banco universal (_retencion / _conectores / _cierres)? Esas sirven para abrir o cerrar cualquier video,
 * aunque nombren palabras como «error» o «resultado». La Fábrica la recibe como `avatarUniversal`.
 */
export function isUniversalAvatarHook(text = '') {
  if (!universalHookKeys) {
    const closers = (() => {
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(HOOKS_BANK_DIR, '_cierres.json'), 'utf8'));
        // Cada cierre es [id, frase, gesto]
        return (Array.isArray(raw) ? raw : []).map(c => (Array.isArray(c) ? c[1] : typeof c === 'string' ? c : c?.phrase || '') || '');
      } catch { return []; }
    })();
    universalHookKeys = new Set([...hooksBankFor('_retencion'), ...hooksBankFor('_conectores'), ...closers].map(avatarHookKey).filter(Boolean));
  }
  const k = avatarHookKey(text);
  // Las frases del kit tampoco nombran un tema puntual: sirven para cualquier guion del nicho.
  return Boolean(k) && (universalHookKeys.has(k) || Boolean(avatarPhraseFunction(text)));
}

/**
 * De qué habla el avatar (se elige en la carpeta Avatar): en vez de los ganchos del rubro, usa un banco
 * universal de un tema que sirve para cualquier rubro (libertad financiera, de tiempo, salir de la rutina).
 * Si el banco se agota, el pedido sigue con los ganchos del rubro como reserva.
 */
export const AVATAR_FOCUS = {
  libertad_financiera: { label: 'Libertad financiera', bank: '_enfoque-libertad-financiera' },
  libertad_tiempo: { label: 'Libertad de tiempo', bank: '_enfoque-libertad-tiempo' },
  salir_rutina: { label: 'Salir de la rutina', bank: '_enfoque-salir-rutina' }
};
export function getHooksForFocus(focus = '') {
  const f = AVATAR_FOCUS[focus];
  return f ? hooksBankFor(f.bank) : [];
}

/** Une dos listas alternando (a1, b1, a2, b2…) para que cada video mezcle ganchos universales y del nicho. */
function interleave(a = [], b = []) {
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) { if (i < a.length) out.push(a[i]); if (i < b.length) out.push(b[i]); }
  return out;
}

/** Estilos de voz y idiomas que se eligen en la carpeta Avatar (la clave se guarda en avatarConfig). */
export const AVATAR_VOICE_STYLES = {
  natural: { label: 'Natural y cercana', prompt: 'natural, cercana y conversacional' },
  energica: { label: 'Enérgica y entusiasta', prompt: 'enérgica, entusiasta y con ritmo' },
  seria: { label: 'Seria y profesional', prompt: 'seria, segura y profesional' },
  calida: { label: 'Cálida y suave', prompt: 'cálida, suave y tranquila' },
  divertida: { label: 'Divertida y canchera', prompt: 'divertida, canchera y con buena onda' },
  autoridad: { label: 'Firme, con autoridad', prompt: 'firme, grave y con autoridad' }
};
export const AVATAR_LANGUAGES = {
  'es-AR': { label: 'Español rioplatense', prompt: 'español rioplatense (Argentina), con voseo y tonada argentina' },
  'es-neutro': { label: 'Español neutro', prompt: 'español neutro latinoamericano' },
  'es-ES': { label: 'Español de España', prompt: 'español de España' },
  en: { label: 'Inglés', prompt: 'inglés (English)' },
  'pt-BR': { label: 'Portugués de Brasil', prompt: 'portugués de Brasil' },
  it: { label: 'Italiano', prompt: 'italiano' }
};
export const normalizeAvatarVoice = (v) => (AVATAR_VOICE_STYLES[v] ? v : 'natural');
export const normalizeAvatarLanguage = (v) => (AVATAR_LANGUAGES[v] ? v : 'es-AR');

/** Rasgos fijos de voz: se eligen siempre igual para la misma persona (semilla = id del cliente). */
const VOICE_PITCH = ['de tono medio', 'de tono medio-grave', 'de tono medio-agudo'];
const VOICE_TIMBRE = ['timbre claro y limpio', 'timbre cálido y redondo', 'timbre levemente ronco', 'timbre firme y nítido'];
const VOICE_PACE = ['ritmo medio y parejo', 'ritmo ágil pero claro', 'ritmo pausado y seguro'];
function voiceSeedHash(seed = '') {
  let h = 2166136261;
  for (const ch of String(seed || 'avatar')) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}
/** Código corto de la voz fija (se muestra en el panel y va en el prompt para que Gemini la reconozca). */
export function avatarVoiceCode(seed = '') {
  return `VOZ-${voiceSeedHash(seed).toString(36).toUpperCase().slice(0, 6)}`;
}

/**
 * Frase de voz que va en TODOS los prompts de una misma persona (Avatar y MI clon): mismos rasgos,
 * mismo código y la orden de no cambiar de voz entre videos, para que suene siempre igual.
 */
export function buildLockedVoiceLine({ seed = '', voiceStyle = '', language = '' } = {}) {
  const h = voiceSeedHash(seed);
  const style = AVATAR_VOICE_STYLES[normalizeAvatarVoice(voiceStyle)].prompt;
  const lang = AVATAR_LANGUAGES[normalizeAvatarLanguage(language)].prompt;
  const traits = [VOICE_PITCH[h % 3], VOICE_TIMBRE[(h >>> 3) % 4], VOICE_PACE[(h >>> 7) % 3]].join(', ');
  return `Voz fija de esta persona (${avatarVoiceCode(seed)}): la voz real que corresponde a la persona de la foto (mismo género y edad aparente), ${traits}, actitud ${style}, hablando en ${lang}. Usá EXACTAMENTE esta misma voz, timbre, tono, acento y velocidad en todos los videos de esta persona: no la cambies ni la alternes entre videos ni entre frases.`;
}

/** Frases por video: un video de ~10 s trae 3 ganchos de ~3 s con pausas para cortarlos. */
export const AVATAR_PHRASES_PER_VIDEO = 3;

/** Agrupa los ganchos de a 3 (uno por video). El último grupo se completa con los primeros si faltan. */
export function groupAvatarHooks(hooks = [], perVideo = AVATAR_PHRASES_PER_VIDEO) {
  const list = hooks.map(h => String(h || '').trim()).filter(Boolean);
  const groups = [];
  for (let i = 0; i < list.length; i += perVideo) {
    const g = list.slice(i, i + perVideo);
    for (let j = 0; g.length < perVideo && j < list.length; j++) if (!g.includes(list[j])) g.push(list[j]);
    groups.push(g);
  }
  return groups;
}

/**
 * Ropa fija en todos los videos del avatar (ganchos, conectores y cierres): siempre remera blanca lisa, sea cual
 * sea el lugar, para que las frases de videos distintos se puedan intercalar en un mismo reel sin que cambie la
 * ropa. Antes copiaba la ropa de la foto y salían tomas con remera gris, negra o con cadena.
 */
export const AVATAR_WARDROBE_LINE = 'Vestimenta (obligatoria, igual en TODOS los videos): la persona lleva siempre una remera blanca lisa de manga corta, cuello redondo, sin logos, sin estampas ni textos en la tela, prolija y bien puesta. Aunque en la foto de referencia tenga otra ropa, en el video la cambiás por esta remera blanca; la cara, el pelo, los tatuajes y los rasgos quedan idénticos a la foto. El lugar puede cambiar, la remera blanca no: nada encima (ni campera, ni buzo, ni camisa abierta), sin cadenas, collares ni accesorios llamativos. Nunca sin remera ni con el torso o los hombros descubiertos, nunca en musculosa, pijama, ropa de playa, de gimnasio o de entrecasa. Peinado prolijo. La misma remera blanca durante todo el video, así los clips se pueden unir entre sí.';

/** Para sumar videos a un look viejo (otra ropa): se mantiene la ropa de la foto en vez de la remera blanca. */
export const AVATAR_KEEP_OUTFIT_LINE = 'Vestimenta (obligatoria, igual en TODO el video): exactamente la misma ropa de la foto de referencia: mismas prendas, mismos colores y mismos accesorios (gorra, campera, buzo o lo que tenga). No la cambies, no le agregues ni le saques nada. La cara, el pelo, los tatuajes y los rasgos quedan idénticos a la foto. Así estos clips se pueden unir con los otros clips de esa misma ropa.';

export function buildAvatarVideoPrompt({ hook = '', hooks = null, businessName = '', niche = '', style = '', voiceStyle = '', language = '', voiceSeed = '', angle = '', location = '', mood = '', closers = [], roles = null, keepOutfit = false, keepPhoto = false } = {}) {
  const phrases = (Array.isArray(hooks) && hooks.length ? hooks : [hook || '¿Sabías que...?'])
    .map(h => String(h || '').trim()).filter(Boolean);
  const n = phrases.length;
  const nicheLabel = normalizeAvatarNiche(niche);
  const extraStyle = style ? ` Estilo visual adicional: ${String(style).trim()}.` : '';
  const lang = AVATAR_LANGUAGES[normalizeAvatarLanguage(language)].prompt;
  const voiceLine = buildLockedVoiceLine({ seed: voiceSeed || businessName, voiceStyle, language });
  const cam = typeof angle === 'string' ? findAvatarAngle(angle) : angle;
  const place = keepPhoto ? null : (typeof location === 'string' ? findAvatarLocation(location, nicheLabel) : location);
  const md = typeof mood === 'string' ? findAvatarMood(mood) : mood;
  const closing = closersInstruction(Array.isArray(closers) ? closers : []);
  const hasMixedRoles = Array.isArray(roles) && roles.length > 0 && roles.some(r => r && r !== 'hook');
  const total = n > 1 ? `de aproximadamente ${Math.max(6, n * 3 + 1)} segundos` : 'de aproximadamente 3 segundos';
  const brand = `${businessName ? ` para la marca ${businessName}` : ''}${nicheLabel !== 'general' ? ` (nicho ${nicheLabel})` : ''}`;
  const script = n > 1
    ? [
      `El video tiene que servir para sacar ${n} clips separados de unos 3 segundos cada uno: la persona dice ${n} frases ${hasMixedRoles ? '' : 'gancho '}distintas${brand}, una por vez, en este orden:`,
      phrases.map((p, i) => `${i + 1}) "${p}"`).join(' '),
      `Al terminar cada frase, la persona se queda callada, quieta y mirando a cámara con la boca cerrada durante una pausa breve (alrededor de medio segundo a un segundo) y recién después empieza la siguiente, para poder cortar los clips justo en esas pausas. Cada frase dura unos 3 segundos y se entiende sola. No agregues otras palabras, saludos ni frases entre medio.`
    ].join(' ')
    : `Es ${hasMixedRoles ? 'una frase corta' : 'un gancho de entrada'} para armar reels largos con texto después: la persona dice la frase "${phrases[0]}"${brand}.`;
  return [
    'Usá la foto de perfil adjunta como referencia exacta de la persona real (mismo rostro, rasgos, tatuajes y expresión natural).',
    (keepOutfit || keepPhoto) ? AVATAR_KEEP_OUTFIT_LINE : AVATAR_WARDROBE_LINE,
    cam
      ? `Creá un video vertical 9:16 ${total}. ${angleInstruction(cam)} Aunque la foto de referencia muestre solo la cara, las manos entran en cuadro cuando gesticula.`
      : `Creá un video vertical 9:16 ${total} en plano medio (de la cintura para arriba, con los brazos y las manos a la vista y la cara en el tercio superior del cuadro). Aunque la foto de referencia muestre solo la cara, abrí el encuadre: las dos manos tienen que verse en cuadro durante todo el video.`,
    'La persona habla como si estuviera explicando algo a cámara: acompaña cada frase con gestos naturales de las manos (enumera con los dedos, abre las palmas, señala hacia la cámara, junta las manos al remarcar una idea), mueve un poco la cabeza y los hombros, parpadea y respira con naturalidad. Movimientos fluidos y realistas, sin exagerar y sin deformar la cara ni las manos. En cada pausa entre frases baja las manos y se queda quieta.',
    keepPhoto
      ? 'Mantené exactamente el mismo lugar, fondo, iluminación y ambiente de la foto de referencia durante todo el video, sin cambiar el entorno ni el estilo visual.'
      : place ? locationInstruction(place) : cam && cam.id.startsWith('selfie')
        ? 'Fondo real, ordenado y prolijo acorde al ángulo (oficina, living ordenado o calle), suavemente desenfocado por la cámara del celular, luz natural. Mismo encuadre, luz y fondo durante todo el video.'
        : 'Cambiá el fondo por un estudio profesional moderno, muy difuminado (bokeh suave, iluminación cinematográfica cálida y limpia) para que el fondo no distraiga. Mismo encuadre, luz y fondo durante todo el video.',
    moodInstruction(md),
    script,
    closing,
    `La persona mira a cámara y habla en ${lang} (si una frase está escrita en otro idioma, decila traducida), con labios bien sincronizados y audio limpio, sin música de fondo.`,
    voiceLine,
    `Sin subtítulos, sin captions, sin texto en pantalla ni texto superpuesto, sin marcas de agua, calidad fotorrealista.${extraStyle}`
  ].filter(Boolean).join(' ');
}

/** Clave para comparar ganchos (sin tildes, mayúsculas, signos ni la "×" de las etiquetas). */
export function avatarHookKey(h = '') {
  return String(h || '').replace(/×/g, '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9%]+/g, ' ').trim();
}

/**
 * Elige `count` ganchos que todavía no se usaron: primero los pedidos, después los de reserva (propios del
 * cliente y del nicho). Solo si no alcanzan se reusan los usados hace más tiempo (recycled = true).
 */
export function pickUnusedAvatarHooks(candidates = [], used = [], fallback = [], count = 3) {
  const usedKeys = new Set(used.map(avatarHookKey));
  const seen = new Set();
  const picked = [];
  for (const h of [...candidates, ...fallback]) {
    const clean = String(h || '').replace(/×/g, '').trim();
    const k = avatarHookKey(clean);
    if (!k || seen.has(k) || usedKeys.has(k)) continue;
    seen.add(k);
    picked.push(clean);
    if (picked.length >= count) return { picked, recycled: false };
  }
  let recycled = false;
  for (const h of used) { // del más viejo al más nuevo
    if (picked.length >= count) break;
    const k = avatarHookKey(h);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    picked.push(String(h).trim());
    recycled = true;
  }
  return { picked, recycled };
}

/** Agrega ganchos a la lista de usados (sin duplicar; el que se reusa pasa al final). */
export function markAvatarHooksUsed(used = [], hooks = [], max = 1000) {
  const keys = new Set(hooks.map(avatarHookKey).filter(Boolean));
  const next = used.filter(h => !keys.has(avatarHookKey(h)));
  for (const h of hooks) {
    const clean = String(h || '').replace(/×/g, '').trim();
    if (clean && !next.some(x => avatarHookKey(x) === avatarHookKey(clean))) next.push(clean);
  }
  return next.slice(-max);
}
