/**
 * reel-copy.mjs — Calidad del texto de los reels, en español (puro, sin fs: corre en el puente y en la nube).
 * ─────────────────────────────────────────────────────────────
 *  - HOOK_FORMULAS: tipos de gancho con nombre, cómo se arman, versión en pantalla y cómo se arruinan.
 *  - classifyHookFormula: reconoce la fórmula de un gancho ya escrito (sirve para aprender qué tipo rinde).
 *  - scoreHookEs: puntaje 0–100 de un gancho (largo, arranque, concreto, qué está en juego, te habla, intriga).
 *  - pickBestHook: de varias opciones, ordena y elige la mejor.
 *  - cleanAiTextEs: saca las marcas de "texto de IA" (caracteres invisibles, rayas largas, muletillas,
 *    "no es X, es Y") y pasa el tú a vos. Lo que necesita criterio humano se marca, no se reescribe.
 *  - captionPreview: los primeros 125 caracteres, que es lo que se ve antes del "… más".
 * Regla de oro (igual que el resto del sistema): nada de cifras inventadas; un número solo si es real.
 */

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Tipos de gancho. `match` reconoce el tipo en un gancho ya escrito (se prueban en este orden). */
export const HOOK_FORMULAS = [
  { id: 'costo_real', name: 'Costo real', how: 'Confesar lo que costó un error propio o del cliente, con el número REAL (solo si está en el video o en la nota).', example: '«Este error me costó tres clientes en un mes»', onScreen: 'ME COSTÓ 3 CLIENTES', trap: 'Un costo inventado o vago ("me costó la paz") no engancha.', match: /\b(me|nos|le|les|te) cost[óo](?![\wáéíóúñ])|\bperd[íi](?![\wáéíóúñ]).{0,25}(\$|\d)|\$\s?\d/i },
  { id: 'nadie_te_dice', name: 'Nadie te lo dice', how: 'Decir la verdad incómoda del rubro que nadie cuenta.', example: '«Nadie te dice que el primer paso tiene que ser ridículo de chico»', onScreen: 'NADIE TE LO DICE', trap: 'Si es algo que todos ya dicen, no es secreto.', match: /\bnadie (te |les |nos )?(lo )?(dice|cuenta|habla|explica)|\blo que nadie\b|\bno te (lo )?(dicen|cuentan)\b/i },
  { id: 'mito_real', name: 'Mito o verdad', how: 'Nombrar una creencia común del rubro y desarmarla con una prueba que se vea.', example: '«Mito: para vender más hay que publicar todos los días»', onScreen: 'MITO', trap: 'Desarmar un mito que nadie cree.', match: /\bmito\b|\b(verdad o (mito|mentira))\b|\bes (falso|mentira) que\b/i },
  { id: 'comparacion', name: 'Comparación', how: 'Poner dos opciones lado a lado y prometer cuál conviene y por qué.', example: '«Efectivo o transferencia: cuál te conviene cobrar»', onScreen: 'ESTO VS ESTO', trap: 'Comparar cosas que nadie duda.', match: /\b(vs\.?|versus)\b|\bcu[áa]l (te )?conviene\b|\bqu[ée] es mejor\b/i },
  { id: 'comando_negativo', name: 'Dejá de…', how: 'Pedir que dejen un hábito que el público reconoce en sí mismo, y dar la alternativa.', example: '«Dejá de esperar a tenerlo todo resuelto para arrancar»', onScreen: 'DEJÁ DE ESPERAR', trap: 'Pedir que dejen algo que nadie hace.', match: /^\s*(dej[áa] de|no (hagas|uses|publiques|compres|pongas|digas|subas|cobres|mandes)|par[áa] de|nunca (hagas|uses|publiques|cobres))\b/i },
  { id: 'contradiccion', name: 'Contra la corriente', how: 'Ir contra un consejo popular del rubro y prometer explicar por qué.', example: '«Publicar todos los días te está frenando (te explico)»', onScreen: 'NO PUBLIQUES DIARIO', trap: 'Llevar la contra sin argumento.', match: /\bno estoy de acuerdo\b|\btodos (te )?dicen\b|\bte dijeron que\b|\(te explico\)|\bal rev[ée]s\b/i },
  { id: 'antes_despues', name: 'Antes y después', how: 'Contraste de cómo estaba y cómo quedó (solo casos reales, sin resultados inventados).', example: '«Así estaba esta vidriera… y así la dejamos»', onScreen: 'ANTES / DESPUÉS', trap: 'Un después que no se ve en el video.', match: /\b(antes|as[íi] estaba)\b.{0,50}\b(despu[ée]s|as[íi] qued[óo]|as[íi] la dejamos|ahora)\b/i },
  { id: 'lista_corta', name: 'Lista corta', how: 'Prometer una lista corta y escaneable con criterio claro.', example: '«Tres señales de que tu local necesita otra vidriera»', onScreen: '3 SEÑALES', trap: 'Una lista larga que nadie termina.', match: /^\s*(\d{1,2}|dos|tres|cuatro|cinco|seis|siete)\s+(se[ñn]ales|errores|cosas|pasos|formas|razones|tips|claves|trucos|preguntas|motivos|ideas|maneras)\b/i },
  { id: 'situacion_pov', name: 'Escena reconocible', how: 'Escena cotidiana del público, en primera persona y en plena acción.', example: '«Cuando el cliente te dice "después te aviso"…»', onScreen: 'CUANDO TE DICEN…', trap: 'Una escena que solo le pasa a la marca.', match: /^\s*(pov\b|cuando (el|la|tu|te|un|una|tus|los|las|me|alguien)\b)/i },
  { id: 'si_sos', name: 'Si sos…', how: 'Llamar directo a quien tiene la situación exacta y prometerle algo útil.', example: '«Si vendés por Instagram y nadie te escribe, mirá esto»', onScreen: 'SI VENDÉS POR IG', trap: 'Un "si sos" tan amplio que no filtra a nadie.', match: /^\s*si (ten[ée]s|tienes|sos|eres|est[áa]s|vend[ée]s|vendes|quer[ée]s|quieres|trabaj[áa]s|trabajas|arranc[áa]s)\b/i },
  { id: 'reaccion_opinion', name: 'Opinión fuerte', how: 'Reaccionar con opinión argumentada a algo que circula en el rubro.', example: '«Vi este consejo y no lo haría nunca»', onScreen: 'NO LO HARÍA', trap: 'Opinar sin mostrar por qué.', match: /\bvi (este|esta|que)\b|\bmi opini[óo]n\b|\bopino\b/i },
  { id: 'secreto_de_oficio', name: 'Secreto de oficio', how: 'Mostrar algo que se aprende adentro del rubro y nadie cuenta.', example: '«Lo que hacemos antes de cada corte y nadie te dice»', onScreen: 'DE ADENTRO', trap: 'Un "secreto" que está en cualquier tutorial.', match: /\b(lo que|algo que) (hacemos|hago|aprend[íi]|sabemos)(?![\wáéíóúñ])|\bde oficio\b|\bdetr[áa]s de (escena|c[áa]mara)\b/i },
  { id: 'error_caro', name: 'Error caro', how: 'Nombrar un error concreto que el público comete sin saberlo y que le cuesta algo.', example: '«Este error te está frenando las ventas y no lo ves»', onScreen: 'ESTE ERROR', trap: 'Un error genérico sin consecuencia.', match: /\berror(es)?\b|\bequivoc/i },
  { id: 'pregunta_especifica', name: 'Pregunta exacta', how: 'Pregunta que solo se hace quien tiene ese problema exacto (no genérica).', example: '«¿Te ven las historias pero nadie te escribe?»', onScreen: '¿NADIE TE ESCRIBE?', trap: 'Una pregunta que sirve para cualquiera.', match: /^\s*¿|\?\s*$/ },
  { id: 'loop_visual', name: 'Loop visual', how: 'Arrancar con la imagen más llamativa del final y volver al principio.', example: 'Primer cuadro: el resultado; después, cómo se llegó.', onScreen: 'MIRÁ CÓMO QUEDÓ', trap: 'Que el final no se parezca al primer cuadro.', match: null }
];

const FORMULA_BY_ID = new Map(HOOK_FORMULAS.map(f => [f.id, f]));
export const hookFormulaName = id => FORMULA_BY_ID.get(id)?.name || '';

/** Fórmula de un gancho ya escrito ('' si no se reconoce). */
export function classifyHookFormula(text = '') {
  const t = String(text || '').trim();
  if (!t) return '';
  for (const f of HOOK_FORMULAS) if (f.match && f.match.test(t)) return f.id;
  return '';
}

// ── Puntaje del gancho ─────────────────────────────────────────
const WORD_RE = /[\p{L}\p{N}$%]+/gu;
const FILLER_START = /^\s*(hola|holaa|buen(os|as)? (d[íi]as?|tardes|noches)|buenas|bueno|che|hoy|la verdad|en este (video|reel)|te cuento|les cuento|quiero contar|as[íi] que|entonces|me despert[ée]|bienvenid)/i;
const AI_TELLS = /\b(descubr[íie]|sum[ée]rg|no es casualidad|el secreto para|en el (vertiginoso|fascinante|apasionante) mundo|al siguiente nivel|transform[áa] tu|desbloque|incre[íi]ble|que tu marca necesita)/i;
const VAGUE = /\b(algo|cosas?|todo|mundo|incre[íi]ble|m[áa]gic[oa]|potencial|[ée]xito|necesita)\b/gi;
const CONCRETE_UNITS = /\b(minutos?|horas?|d[íi]as?|semanas?|meses|a[ñn]os?|pesos|d[óo]lares|usd|clientes?|ventas?|seguidores|kilos?|cuotas?|mensajes?|turnos?|pedidos?)\b|%/i;
const NUMBER_WORDS = /\b(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|cien|mil)\b/i;
const STAKES = /\b(error|perd|cost|plata|dinero|clientes?|ventas?|nadie|nunca|peor|fall|riesgo|fren|estanc|tiempo|gratis|ahorr|pag[áa]s|cobr|pierd|rob|tir[áa]s)/i;
const ADDRESS = /\b(vos|te|tu|tus|ti|contigo)\b|\b\p{L}{2,}(ás|és|ís)\b|^\s*(dej[áa]|mir[áa]|hac[ée]|prob[áa]|evit[áa]|us[áa])(?![\wáéíóúñ])/iu;
const CURIOSITY = /\?|\bpor qu[ée]\b|\besto\b|\bas[íi]\b|\blo que\b|\bnadie\b|\(te explico\)|:|…|\.\.\./i;
const EMOJI_RE = /\p{Extended_Pictographic}/u;

/**
 * Puntaje 0–100 de un gancho. Seis partes: largo (20), arranque sin relleno (15), concreto (20),
 * algo en juego (15), le habla a quien mira (15), deja intriga (15). Menos penalidades (saludo, emoji, IA).
 */
export function scoreHookEs(text = '') {
  const t = String(text || '').trim();
  if (!t) return { score: 0, parts: {}, penalties: [], formula: '', words: 0 };
  const words = t.match(WORD_RE) || [];
  const n = words.length;
  const parts = {};
  const penalties = [];
  parts.length = n >= 5 && n <= 12 ? 20 : (n === 4 || (n >= 13 && n <= 15)) ? 12 : n ? 5 : 0;
  if (t.length > 90) parts.length = Math.min(parts.length, 5);
  parts.frontload = FILLER_START.test(t) ? 0 : 15;
  let spec = 6;
  if (/\d/.test(t)) spec += 8;
  if (CONCRETE_UNITS.test(t)) spec += 6;
  if (NUMBER_WORDS.test(t)) spec += 4;
  if (/(?<![.!?¿¡]\s|^)\b\p{Lu}\p{Ll}{2,}/u.test(t.slice(1))) spec += 2;
  spec -= Math.min(10, (t.match(VAGUE) || []).length * 4);
  parts.specificity = Math.max(0, Math.min(20, spec));
  parts.stakes = STAKES.test(t) ? 15 : 5;
  parts.address = ADDRESS.test(t) ? 15 : 5;
  parts.curiosity = CURIOSITY.test(t) ? 15 : 6;
  let score = Object.values(parts).reduce((a, b) => a + b, 0);
  if (/^\s*(hola|buen(os|as)? (d[íi]as?|tardes|noches)|buenas)\b/i.test(t)) { score -= 25; penalties.push('saludo'); }
  if (EMOJI_RE.test(t)) { score -= 10; penalties.push('emoji'); }
  if (AI_TELLS.test(t)) { score -= 10; penalties.push('suena a IA'); }
  return { score: Math.max(0, Math.min(100, score)), parts, penalties, formula: classifyHookFormula(t), words: n };
}

/**
 * Ordena opciones de gancho por puntaje. Acepta textos o { text, formula, short }.
 * Devuelve { best, ranked } (ranked de mejor a peor, cada uno con su score).
 */
export function pickBestHook(options = []) {
  const ranked = (Array.isArray(options) ? options : [])
    .map(o => (typeof o === 'string' ? { text: o } : (o && typeof o === 'object' ? o : null)))
    .filter(o => o && String(o.text || '').trim())
    .map((o, i) => {
      const s = scoreHookEs(o.text);
      return { ...o, text: String(o.text).trim(), formula: FORMULA_BY_ID.has(o.formula) ? o.formula : s.formula, score: s.score, penalties: s.penalties, order: i };
    })
    .sort((a, b) => b.score - a.score || a.order - b.order);
  return { best: ranked[0] || null, ranked };
}

// ── Limpieza del "texto de IA" ─────────────────────────────────
const INVISIBLE_RE = /[­᠎​‌‎‏‪-‮⁠-⁤⁦-⁩﻿]|[\u{E0000}-\u{E007F}]/gu;
const ODD_SPACES_RE = /[    ]/g;

const capFirst = (s, likeUpper) => (likeUpper && s ? s[0].toUpperCase() + s.slice(1) : s);
const isUpperStart = s => /^\p{Lu}/u.test(s);

/** Frases de relleno típicas de la IA: [regex, reemplazo tú, reemplazo vos]. */
const SLOP_PHRASES = [
  [/\bsin lugar a dudas\b/gi, 'claramente', 'claramente'],
  [/\ben resumidas cuentas\b/gi, 'en resumen', 'en resumen'],
  [/\ben conclusi[óo]n\b/gi, 'en resumen', 'en resumen'],
  [/\bes crucial\b/gi, 'es clave', 'es clave'],
  [/\bcabe (destacar|mencionar|resaltar) que\s+/gi, '', ''],
  [/\bes importante (destacar|mencionar|resaltar) que\s+/gi, '', ''],
  [/\bsum[ée]rgete en\b|\bsumergite en\b/gi, 'conoce', 'conocé'],
  [/\bdescubre c[óo]mo\b|\bdescubr[íi] c[óo]mo\b/gi, 'mira cómo', 'mirá cómo'],
  [/\blleva tu ([\p{L}]+(?: [\p{L}]+)?) al (siguiente|pr[óo]ximo) nivel\b|\bllev[áa] tu ([\p{L}]+(?: [\p{L}]+)?) al (siguiente|pr[óo]ximo) nivel\b/giu, null, null],
  [/\ben el (vertiginoso|fascinante|apasionante|cambiante|din[áa]mico|competitivo) mundo (del|de la|de los|de las|de)\s+/gi, null, null]
];

/** tú → vos. Verbos conjugados (en cualquier lugar) e imperativos (solo al empezar la frase). */
const VOS_WORDS = {
  puedes: 'podés', tienes: 'tenés', quieres: 'querés', sabes: 'sabés', eres: 'sos', necesitas: 'necesitás',
  haces: 'hacés', vienes: 'venís', dices: 'decís', pierdes: 'perdés', sientes: 'sentís', buscas: 'buscás',
  vendes: 'vendés', publicas: 'publicás', ganas: 'ganás', pagas: 'pagás', mandas: 'mandás', subes: 'subís',
  escribes: 'escribís', sigues: 'seguís', entiendes: 'entendés', conoces: 'conocés', vives: 'vivís', usas: 'usás', empiezas: 'empezás', piensas: 'pensás', crees: 'creés', cobras: 'cobrás', trabajas: 'trabajás',
  contigo: 'con vos', 'tú': 'vos'
};
const VOS_IMPERATIVES = {
  comenta: 'comentá', guarda: 'guardá', comparte: 'compartí', escribe: 'escribí', mira: 'mirá', define: 'definí', ejecuta: 'ejecutá', elige: 'elegí', aprende: 'aprendé', haz: 'hacé', deja: 'dejá', evita: 'evitá', usa: 'usá', piensa: 'pensá', recuerda: 'recordá', pide: 'pedí',
  reserva: 'reservá', visita: 'visitá', descubre: 'descubrí', conoce: 'conocé', lee: 'leé',
  pon: 'poné', ten: 'tené', agrega: 'agregá', organiza: 'organizá',
  planifica: 'planificá', escucha: 'escuchá', imagina: 'imaginá', aprovecha: 'aprovechá', etiqueta: 'etiquetá',
  'envía': 'enviá', manda: 'mandá', achica: 'achicá', arranca: 'arrancá', ordena: 'ordená', prepara: 'prepará',
  publica: 'publicá', graba: 'grabá', sube: 'subí', busca: 'buscá', encuentra: 'encontrá', 'fíjate': 'fijate',
  'acuérdate': 'acordate', 'olvídate': 'olvidate', 'tómate': 'tomate', 'cuídate': 'cuidate', escoge: 'escogé', anota: 'anotá', calcula: 'calculá', revisa: 'revisá',
  'anímate': 'animate', 'atrévete': 'atrevete', 'únete': 'unite', 'suscríbete': 'suscribite', 'sígueme': 'seguime',
  'escríbeme': 'escribime', 'cuéntame': 'contame', dime: 'decime', 'pruébalo': 'probalo', 'guárdalo': 'guardalo',
  'compártelo': 'compartilo', 'mándale': 'mandale', 'envíale': 'enviale'
};
const PT_MARKERS = /\b(voc[êe]|n[ãa]o|tamb[ée]m|ent[ãa]o|muito|obrigad[oa]|pra|seu|sua|est[áa] aqui|neg[óo]cio)(?![\wà-ÿ])|ção\b|ções\b/i;

/** ¿El texto está en portugués? (para no "vosear" captions de clientes de Brasil). */
export function looksPortuguese(text = '') {
  const t = String(text || '');
  const hits = t.match(new RegExp(PT_MARKERS.source, 'gi')) || [];
  const strong = t.match(/\bvoc[êe](?![\wà-ÿ])|\bn[ãa]o\b|ção\b|ções\b|\btamb[ée]m\b|\bobrigad[oa]\b/gi) || [];
  return hits.length + strong.length >= 2;
}

function keepZwjInEmoji(text) {
  return text.replace(/‍/g, (m, i, s) => {
    const prev = s.slice(Math.max(0, i - 2), i);
    const next = s.slice(i + 1, i + 3);
    return EMOJI_RE.test(prev) && EMOJI_RE.test(next) ? m : '';
  });
}

/**
 * Limpia un texto escrito por IA. Devuelve { text, changes, flags }.
 * changes: lo que se arregló solo. flags: lo que conviene revisar (no se reescribe porque necesita criterio).
 * Opciones: voseo (pasar tú a vos; se ignora si el texto está en portugués).
 */
export function cleanAiTextEs(input = '', { voseo = true } = {}) {
  let text = String(input ?? '');
  if (!text.trim()) return { text: '', changes: [], flags: [] };
  const changes = [];
  const flags = [];
  const track = (label, before) => { if (text !== before) changes.push(label); };

  let before = text;
  text = keepZwjInEmoji(text).replace(INVISIBLE_RE, '').replace(ODD_SPACES_RE, ' ');
  track('caracteres invisibles', before);

  before = text;
  text = text
    .replace(/(\d)\s*[–—]\s*(\d)/g, '$1-$2')
    .replace(/[ \t]*—[ \t]*/g, ', ')
    .replace(/\s+–\s+/g, ' - ')
    .replace(/,\s*([,.;:!?])/g, '$1')
    .replace(/^[ \t]*,[ \t]*/gm, '');
  track('rayas largas', before);

  const portuguese = looksPortuguese(text);
  const useVos = voseo && !portuguese;

  before = text;
  for (const [re, tu, vos] of SLOP_PHRASES) {
    text = text.replace(re, (m, ...g) => {
      let rep = useVos ? vos : tu;
      if (rep === null) {
        if (/nivel/i.test(m)) rep = `${useVos ? 'mejorá' : 'mejora'} tu ${g[0] || g[2] || ''}`.trim();
        else rep = `en ${({ del: 'el ', 'de la': 'la ', 'de los': 'los ', 'de las': 'las ', de: '' })[String(g[1]).toLowerCase()] ?? ''}`;
      }
      // Si se borra una frase que abría la oración, la palabra siguiente pasa a mayúscula
      if (!rep) return isUpperStart(m) ? '\u0001' : '';
      return capFirst(rep, isUpperStart(m));
    });
  }
  text = text.replace(/\u0001(\p{L})/gu, (m, c) => c.toUpperCase()).replace(/\u0001/g, '');
  track('frases de relleno', before);

  // "no es X, es Y" → "es Y" (la vuelta típica de la IA). La variante con "sino" se marca.
  before = text;
  text = text.replace(/\bno (es|son) ([^,.;:!?\n]{2,60}),\s+(?:es|son)\s+(?!que\b)/giu, (m, verb, x, offset, whole) => {
    const sentence = whole.slice(0, offset).split(/[.!?¡¿\n…]/).pop();
    const clause = sentence.split(/[,;:]/).pop().trim();
    const subjectOk = /^(el|la|los|las|lo|esto|eso|este|esta|tu|tus|mi|mis|su|sus|un|una|nuestro|nuestra)\b/i.test(clause)
      && !/\b(si|cuando|hoy|mañana|ayer|aunque|porque|mientras)\b/i.test(clause);
    if (clause && !subjectOk) { flags.push('"no es X, es Y" (revisar)'); return m; }
    const v = verb.toLowerCase();
    return `${sentence.trim() ? v : capFirst(v, true)} `;
  });
  track('"no es X, es Y"', before);
  if (/\bno (es|son) [^,.;:!?\n]{2,60},\s+(es|son) que\b/i.test(text)) flags.push('"no es X, es que Y"');
  if (/\bno (es|son) [^.!?\n]{2,60}\bsino\b/i.test(text)) flags.push('"no es X sino Y"');
  if (/\bno solo [^.!?\n]{2,60}\bsino (tambi[ée]n)?\b/i.test(text)) flags.push('"no solo X sino también Y"');

  if (useVos) {
    before = text;
    // Un nombre propio o una marca ("Tú Cabello", "Mira Salón") no se toca: palabra con mayúscula seguida de otra igual
    const nextIsName = (whole, end) => /^\s+\p{Lu}\p{Ll}/u.test(whole.slice(end, end + 4));
    text = text.replace(/\p{L}+/gu, (w, offset, whole) => {
      const rep = VOS_WORDS[w.toLowerCase()];
      if (!rep || (isUpperStart(w) && nextIsName(whole, offset + w.length))) return w;
      return capFirst(rep, isUpperStart(w));
    });
    text = text.replace(/(^|[.!?:;,…]\s+|[¡¿"«(]\s*|\n\s*)(\p{L}+)/gu, (m, p, w, offset, whole) => {
      const rep = VOS_IMPERATIVES[w.toLowerCase()];
      if (!rep || (isUpperStart(w) && nextIsName(whole, offset + m.length))) return m;
      return p + capFirst(rep, isUpperStart(w));
    });
    track('tú → vos', before);
  }

  if (/(^|\n)\s*¿?(el|la|los|las) (resultado|clave|secreto|truco|problema|respuesta)\?\s*($|\n)/im.test(text)) flags.push('pregunta retórica suelta ("¿El resultado?")');
  if (/\ben este (video|reel) (te|les) (voy|vamos) a\b/i.test(text)) flags.push('arranque "en este video te voy a…"');
  if (((text.match(/#[\p{L}\p{N}_]+/gu)) || []).length > 8) flags.push('más de 8 hashtags');
  text = text.replace(/[ \t]{2,}/g, ' ').replace(/ +([,.;:!?])/g, '$1').trim();
  return { text, changes: [...new Set(changes)], flags };
}

/** Atajo: solo el texto limpio. */
export const cleanAiText = (text, opts) => cleanAiTextEs(text, opts).text;

// ── Caption: lo que se ve antes del "… más" ────────────────────
export const CAPTION_PREVIEW_CHARS = 125;

/**
 * Revisa la primera línea del caption: ¿entra en 125 caracteres? ¿tiene alguna palabra clave del rubro?
 * Devuelve { preview, firstLine, fits, hasKeyword }.
 */
export function captionPreview(caption = '', { keywords = [] } = {}) {
  const c = String(caption || '').trim();
  const firstLine = c.split('\n').map(s => s.trim()).find(Boolean) || '';
  const preview = c.slice(0, CAPTION_PREVIEW_CHARS);
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const kws = (Array.isArray(keywords) ? keywords : [keywords]).map(norm).filter(k => k.length >= 3);
  return {
    preview,
    firstLine,
    fits: firstLine.length > 0 && firstLine.length <= CAPTION_PREVIEW_CHARS,
    hasKeyword: !kws.length || kws.some(k => norm(preview).includes(k))
  };
}

/**
 * Arma el caption con la primera línea pedida adelante (si no está ya). La primera línea se corta en 125
 * caracteres por palabra entera para que no quede cortada por Instagram.
 */
export function withCaptionFirstLine(firstLine = '', body = '') {
  let line = clip(firstLine, 400);
  if (line.length > CAPTION_PREVIEW_CHARS) {
    const cut = line.slice(0, CAPTION_PREVIEW_CHARS - 1);
    line = `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 60)).replace(/[,;:\s]+$/, '')}…`;
  }
  const b = String(body || '').trim();
  if (!line) return b;
  const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (b && norm(b).startsWith(norm(line).replace(/…$/, '').trim().slice(0, 40))) return b;
  return b ? `${line}\n\n${b}` : line;
}

/** ¿El cierre repite alguna palabra con contenido del gancho? (cierre en loop: la repetición engancha el replay) */
export function closesTheLoop(hook = '', closing = '') {
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const STOP = new Set(['que', 'los', 'las', 'una', 'uno', 'del', 'con', 'por', 'para', 'esto', 'este', 'esta', 'como', 'pero', 'mas', 'sus', 'tus', 'nos', 'les', 'sin', 'muy', 'todo', 'cuando', 'donde', 'hoy']);
  const words = s => new Set((norm(s).match(/[a-z0-9ñ]{4,}/g) || []).filter(w => !STOP.has(w)).map(w => w.slice(0, 6)));
  const h = words(hook);
  for (const w of words(closing)) if (h.has(w)) return true;
  return false;
}
