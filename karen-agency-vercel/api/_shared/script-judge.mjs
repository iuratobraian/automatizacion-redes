/**
 * Juez de calidad de guiones (v2).
 *
 * El puntaje viejo solo contaba campos llenos: un guion con frases de plantilla («Probá este orden: detectá el punto
 * que falla…») sacaba 9/10. Este juez mira lo que se DICE: relleno del sistema, muletillas de IA, si el cuerpo cumple
 * lo que promete el gancho, si hay un ejemplo o número concreto, puntuación rota al unir frases y repeticiones.
 * Es determinista (sin IA): sirve para filtrar, ordenar y decidir qué guiones mandar a pulir.
 */

/** Frases genéricas de relleno que no aportan valor concreto (Agente Master / Studio KS — prohibidas). */
export const GENERIC_FILLER_PATTERNS = [
  /lluvia de reaccion/i,
  /esto (te )?va a cambiar(te)? la vida/i,
  /no vas a creer (esto|lo que)/i,
  /se volvi[oó] viral/i,
  /el (secreto|truco) que (todos|nadie)/i,
  /revoluciona(r|ndo)? tu/i,
  /marcar[áa] un antes y un despu[eé]s/i,
  /esto lo cambia todo/i,
  /explot[oó] en (las )?redes/i,
  /un boom de/i,
  /f[oó]rmula m[aá]gica/i,
  /resultados garantizados/i,
  /el [ée]xito comienza cuando/i,
  /invertir en vos/i,
  /cree en vos mismo/i,
  /todo depende de tu actitud/i,
  /sue[ñn]a en grande/i,
  /el l[íi]mite sos vos/i,
  /el secreto del [ée]xito/i
];

export function looksGeneric(text) {
  const t = String(text || '');
  if (!t.trim()) return true;
  return GENERIC_FILLER_PATTERNS.some(re => re.test(t));
}

/**
 * Texto de plantilla que el sistema VIEJO metía en los guiones cuando faltaba un campo (upgradeScriptStrategy v2).
 * No es del guion: se detecta y se saca. Cada regla borra la oración entera.
 */
export const CANNED_FILLER_RES = [
  /La causa suele estar en un detalle que se repite\.?/g,
  /Si te pasa que [^]*?, probablemente estás intentando resolver [^]*? sin un criterio claro\./g,
  /[^.!?]*;\s*por eso se pierde tiempo, claridad u oportunidades sin verlo a tiempo\./g,
  /El problema suele aparecer en decisiones pequeñas que se repiten/g,
  /Antes de elegir una solución, revisá qué ocurre, cuándo aparece y qué resultado querés medir\.(\s*Esa observación evita actuar por intuición\.)?/g,
  /Probá este orden: detectá el punto que falla, aplicá un cambio concreto y revisá el resultado antes de sumar otra herramienta o servicio\./g,
  /¿Cuál de estas partes te cuesta más cuando intentás resolver [^?]*\?/g,
  /Escribinos “CASO” y te orientamos según tu situación\./g,
  /Una consulta permite adaptar el método a tu caso y evitar recomendaciones genéricas\./g,
  /Y no, la explicación más habitual no siempre es la correcta: el problema puede estar en cómo estás encarando [^.]*\./g,
  /Aplicalo así: revisá tu última acción, detectá el punto que falla y elegí un cambio concreto para probar esta semana\./g,
  // La misma plantilla en la Fábrica (ideas-library.js), con otras palabras
  /El problema aparece cuando [^]*? y se intenta resolverlo sin revisar la causa\./g,
  /[^.!?]*;\s*si no se detecta a tiempo, cuesta tiempo, dinero o tranquilidad\./g,
  /La situación suele repetirse en decisiones cotidianas/g,
  /Y no siempre es por [^:.]{1,40}: muchas veces la causa está en cómo se está encarando el proceso\./g,
  /Antes de buscar una herramienta o contratar, revisá qué parte del proceso falla y qué señal concreta mostraría una mejora\./g,
  /Probá este orden: identificá el punto crítico, aplicá [^]*? y revisá el resultado antes de cambiar todo\./g,
  /Aplicalo esta semana: revisá una situación real, elegí un cambio concreto y medí qué mejora\./g,
  /¿Qué parte de esta situación te pasa más seguido\?/g
];
/** Micro-frases de pantalla de la plantilla vieja (servidor y Fábrica). */
export const CANNED_MESSAGES = new Set([
  'por qué aparece y qué costo tiene', 'qué conviene revisar primero', 'un cambio concreto para probar hoy', 'cuándo pedir ayuda para tu caso',
  'la causa suele pasar desapercibida', 'qué revisar antes de decidir', 'un paso concreto para probar hoy'
]);
/**
 * «Puentes» que la Fábrica sorteaba cuando un guion no tenía segundo gancho (enrichScript). La voz los decía en
 * cualquier video. Como campo entero (puente, pantallas) se sacan; si están dichos en la voz en off, se rearma.
 */
export const FILLER_BRIDGES = new Set([
  'mirá este detalle antes de seguir igual', 'la mayoría pasa esto por alto', 'el punto clave aparece en segundos',
  'hacé este ajuste simple hoy mismo', 'esto explica por qué no te estaba rindiendo'
]);
const bridgeKey = t => String(t || '').trim().replace(/[.!…]+$/, '').toLowerCase();
const isFillerBridge = t => FILLER_BRIDGES.has(bridgeKey(t));
const saysFillerBridge = t => String(t || '').split(/(?<=[.!?…])\s+/).some(isFillerBridge);

/**
 * Firmas del respaldo sin IA (fallbackReelScripts): guiones enteros armados con frases fijas por rubro.
 * No se borran (son todo el guion), pero el juez los trata como plantilla para que se reescriban.
 */
export const TEMPLATE_SIGNATURE_RES = [
  /por resolver todo a último momento y sin un criterio claro/,
  /en 3 pasos simples: diagnosticar antes, ejecutar con método y revisar cada detalle/,
  /Y no siempre es falta de tiempo: muchas veces el problema está en el orden del proceso/,
  /Aplicalo hoy: revisá una situación concreta, elegí un paso y medí qué cambia/
];
// «El problema: …», «Problema: …», «Resultado buscado: …» solo cuentan como plantilla si vienen junto a una de arriba
const CANNED_PREFIX_RE = /^(El problema|Problema|Resultado buscado): /;

export function hasCannedFiller(text = '') {
  const t = String(text || '');
  return CANNED_FILLER_RES.some(re => { re.lastIndex = 0; return re.test(t); });
}
const isCannedMessage = m => CANNED_MESSAGES.has(String(m || '').trim().toLowerCase());
const cannedMessageSet = (msgs = []) => msgs.some(isCannedMessage);

/** Arregla la puntuación que queda al unir o recortar frases («?.», «..», «, .», espacios dobles). */
export function tidySpoken(text = '') {
  return String(text || '')
    .replace(/([?!¿¡])\s*\.(?!\.)/g, '$1')
    .replace(/(?<!\.)\.\s*\.(?!\.)/g, '.')
    .replace(/[,;]\s*\./g, '.')
    .replace(/\s+([.,;:?!])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s.,;:]+/, '')
    .trim();
}

function stripCanned(text = '') {
  let t = String(text || '');
  for (const re of CANNED_FILLER_RES) { re.lastIndex = 0; t = t.replace(re, ' '); }
  return tidySpoken(t);
}

/**
 * Saca del guion el texto de plantilla del sistema viejo. Los campos que eran 100 % plantilla quedan vacíos;
 * el resto conserva lo propio del guion. La voz en off y la descripción armadas con plantilla se vacían para que
 * se vuelvan a armar solo con lo propio.
 */
export function stripCannedFiller(script = {}) {
  const out = { ...script };
  for (const k of ['hook2', 'bridge']) if (isFillerBridge(out[k])) out[k] = '';
  if (typeof out.voiceover === 'string' && saysFillerBridge(out.voiceover)) out.voiceover = '';
  if (Array.isArray(out.messages)) out.messages = out.messages.filter(m => !isFillerBridge(m));
  const whole = ['hook2', 'bridge', 'problem', 'development', 'value', 'solution', 'question', 'interactionQuestion',
    'cta', 'contactReason', 'application', 'delivery'];
  for (const k of whole) {
    if (typeof out[k] !== 'string' || !hasCannedFiller(out[k])) continue;
    // El desarrollo viejo era «<copia del gancho>; por eso se pierde…»: la copia tampoco sirve
    out[k] = k === 'development' ? '' : stripCanned(out[k]);
  }
  // El concepto original a veces ya venía relleno por la Fábrica: también se limpia
  if (out.originalConcept && typeof out.originalConcept === 'object' && hasCannedFiller(out.originalConcept.reveal)) {
    out.originalConcept = { ...out.originalConcept, reveal: stripCanned(out.originalConcept.reveal) };
  }
  if (typeof out.reveal === 'string' && hasCannedFiller(out.reveal)) {
    out.reveal = stripCanned(out.reveal) || String(out.originalConcept?.reveal || '').trim();
  }
  for (const k of ['voiceover', 'description']) {
    if (typeof out[k] === 'string' && hasCannedFiller(out[k])) out[k] = '';
  }
  if (Array.isArray(out.messages)) {
    const set = cannedMessageSet(out.messages);
    out.messages = out.messages.filter(m => m && !isCannedMessage(m) && !hasCannedFiller(m) && !(set && CANNED_PREFIX_RE.test(String(m))));
  }
  if (out.scriptSections && typeof out.scriptSections === 'object') {
    out.scriptSections = Object.fromEntries(Object.entries(out.scriptSections)
      .map(([k, v]) => [k, typeof v === 'string' && hasCannedFiller(v) ? stripCanned(v) : v]));
  }
  return out;
}

/** Une frases para locución: cada una termina en punto (o en su ? / !), sin «?.» ni «..». */
export function joinSpoken(parts = []) {
  // Sin emojis: la voz en off se lee en voz alta
  return tidySpoken(parts.map(p => String(p || '').replace(/\p{Extended_Pictographic}|️|‍/gu, '').replace(/\s+/g, ' ').trim()).filter(Boolean)
    .map(p => (/[.!?…:]$/.test(p) ? p : `${p}.`)).join(' '));
}

/** Muletillas que delatan texto de IA o de plantilla. Cada una cuenta una vez. */
export const AI_TELL_PATTERNS = [
  [/(^|[.!?¿¡]\s*|\s)¿?te pasa que\b/i, 'usa la fórmula gastada «Te pasa que…»'],
  [/\ben el (mundo|universo) (de|del)\b/i, '«En el mundo de…» suena a texto de IA'],
  [/\bdescubr[ií] (c[oó]mo|el secreto|los secretos|la forma)\b/i, '«Descubrí cómo…» suena a anuncio'],
  [/\bdesbloque[aá]/i, '«Desbloqueá…» suena a texto de IA'],
  [/\bpotenci[aá] tu\b/i, '«Potenciá tu…» suena a anuncio'],
  [/\bsumerg[ií]te\b/i, '«Sumergite…» suena a texto de IA'],
  [/\bal siguiente nivel\b/i, '«al siguiente nivel» es relleno'],
  [/\ben la era (digital|actual|moderna)\b/i, '«en la era digital» es relleno'],
  [/\bno es solo\b[^.]{0,60}\bes\b/i, '«No es solo X, es Y» es muletilla de IA'],
  [/\bla clave est[aá] en\b/i, '«La clave está en…» es muletilla'],
  [/\b(imprescindible|crucial)\b/i, 'palabras infladas («crucial», «imprescindible»)'],
  [/\bde (manera|forma) (efectiva|eficiente|significativa|integral)\b/i, '«de manera efectiva» suena a IA'],
  [/\bsin un criterio claro\b/i, 'frase de plantilla («sin un criterio claro»)'],
  [/\bun detalle que se repite\b/i, 'frase de plantilla («un detalle que se repite»)'],
  [/\b(te vas a sorprender|vas a quedar sorprendid)/i, 'promete sorpresa sin decir qué'],
  [/\bcambia(r)? las reglas del juego\b|\bgame ?changer\b/i, 'relleno («cambia las reglas del juego»)']
];

const HOOK_TENSION_RE = /[?¿0-9]|\b(no|nunca|dej[aá]|error|errores|nadie|por qu[eé]|c[oó]mo|antes de|cuidado|ojo|mito|verdad|par[aá] de|mal|peor|caro|pierd\w*|deja de)\b/i;
const SPECIFIC_RE = /\d|\b(por ejemplo|por ej|como cuando|imagin[aá] que|en vez de|el otro d[ií]a|ayer|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|semanas?|mes(es)?|minutos?|horas?|hs|cm|kg|pesos|d[oó]lares|usd|uno|dos|tres|cuatro|cinco|diez|primer[oa]?|segund[oa])\b|\$|["“«][^"”»]{3,40}["”»]/i;
const VOSEO_RE = /\b(vos|ten[eé]s|hac[eé]s|quer[eé]s|pod[eé]s|sab[eé]s|mir[aá]|fijate|prob[aá]|anot[aá]|us[aá]|pon[eé]|dej[aá]|eleg[ií]|revis[aá]|med[ií]|escrib[ií]|coment[aá]|cambi[aá]|cuid[aá]|guard[aá]|arm[aá]|empez[aá])\b/i;
const STOP = new Set(('para pero porque como cuando donde este esta esto estos estas tiene tienen tenes hacer hace hacen ' +
  'todo todos toda todas nada algo cada solo sobre entre desde hasta despues antes ahora siempre nunca mucho muchos mucha ' +
  'poco menos mejor peor bien tambien igual otra otro otros otras mismo misma vos tus sus que los las del una unos unas ' +
  'esto eso ese esa error errores secreto truco cosa cosas forma manera parte nadie mira miralo').split(/\s+/));
const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const stems = t => norm(t).replace(/[^a-z0-9ñ ]+/g, ' ').split(/\s+/)
  .filter(w => w.length >= 4 && !STOP.has(w)).map(w => w.slice(0, 5));
const wordsOf = t => String(t || '').split(/\s+/).filter(Boolean);
const sentencesOf = t => String(t || '').split(/(?<=[.!?…])\s+/).map(s => s.trim()).filter(Boolean);
const clamp = n => Math.max(0, Math.min(10, Math.round(n * 10) / 10));

/**
 * Puntaje 1–10 en 9 dimensiones (mismos nombres que antes) + `issues`: qué está mal, en castellano.
 * `passed`: promedio ≥ 8 y sin relleno de plantilla, sin relleno genérico y con menos de 2 muletillas de IA.
 */
export function judgeScript(script = {}) {
  const s = script || {};
  const str = k => String(s[k] || '').trim();
  const hook = str('hook');
  const bridge = str('bridge') || str('hook2');
  const reveal = str('reveal');
  const payoff = reveal || str('solution') || str('delivery');
  const cta = str('cta');
  const question = str('question') || str('interactionQuestion');
  const desc = str('description');
  const msgs = (Array.isArray(s.messages) ? s.messages : []).map(m => String(m || '').trim()).filter(Boolean);
  const tags = str('hashtags').split(/\s+/).filter(h => h.startsWith('#'));
  const vo = str('voiceover');
  const sections = ['hook2', 'bridge', 'problem', 'development', 'value', 'solution', 'delivery', 'application', 'reveal', 'question', 'cta']
    .map(str).filter(Boolean);
  const spoken = [hook, ...sections, vo, ...msgs].join(' \n ');
  const issues = [];

  const canned = hasCannedFiller(spoken) || cannedMessageSet(msgs) || isFillerBridge(bridge) || saysFillerBridge(vo);
  if (canned) issues.push('tiene frases de plantilla del sistema, no del guion');
  const generic = looksGeneric(hook) || (reveal && looksGeneric(reveal)) || (bridge && looksGeneric(bridge));
  if (generic) issues.push('relleno genérico («esto lo cambia todo», «resultados garantizados»…)');
  const tells = AI_TELL_PATTERNS.filter(([re]) => re.test(spoken)).map(([, label]) => label);
  issues.push(...tells);

  // Gancho
  const hw = wordsOf(hook).length;
  let gancho = hook ? 10 : 0;
  if (hook) {
    if (hw < 3 || hw > 14) { gancho -= 2; issues.push(hw < 3 ? 'gancho demasiado corto' : 'gancho demasiado largo'); }
    if (!HOOK_TENSION_RE.test(hook)) { gancho -= 2; issues.push('el gancho no genera tensión (pregunta, número, error, contraste)'); }
    if (looksGeneric(hook)) gancho -= 4;
    if (AI_TELL_PATTERNS.some(([re]) => re.test(hook))) gancho -= 2;
    if (/^¿?sab[ií]as que/i.test(hook)) gancho -= 1;
  } else issues.push('no tiene gancho');

  // Específico y humano
  const specific = SPECIFIC_RE.test([...sections, vo, ...msgs].join(' '));
  if (!specific) issues.push('le falta un ejemplo, número o situación concreta');
  const voseo = VOSEO_RE.test(spoken);
  const template = s.template === true || TEMPLATE_SIGNATURE_RES.some(re => re.test(spoken));
  if (template) issues.push('guion armado con plantilla automática (sin IA): hay que reescribirlo');
  const originalidad = 5 + (specific ? 2 : 0) + (voseo ? 1 : 0) + (tells.length ? 0 : 2) - Math.min(4, tells.length * 1.5) - (canned || template ? 4 : 0);

  // Coherencia: el cuerpo habla de lo que promete el gancho
  const hookStems = new Set(stems(hook));
  const bodyText = [...sections.filter(t => t !== hook), vo.replace(hook, ' '), ...msgs, desc].join(' ');
  const bodyStems = new Set(stems(bodyText));
  const coherent = !hookStems.size || [...hookStems].some(w => bodyStems.has(w));
  if (hook && !coherent) issues.push('el cuerpo no habla de lo que promete el gancho');
  // La voz en off arranca con otro gancho (guiones mezclados al importar)
  const voFirst = new Set(stems(sentencesOf(vo).slice(0, 2).join(' ')));
  const voMismatch = Boolean(hook && vo && hookStems.size >= 2 && voFirst.size && ![...hookStems].some(w => voFirst.has(w)));
  if (voMismatch) issues.push('la voz en off no arranca con el gancho (¿guion mezclado?)');
  const relevancia = (coherent ? 9 : 4) + (str('topic') || str('keywords') ? 1 : 0) - (voMismatch ? 3 : 0);

  // Retención
  const voWords = wordsOf(vo).length;
  const bridgeOk = Boolean(bridge) && norm(bridge) !== norm(hook);
  const retencion = 5 + (bridgeOk ? 2 : 0) + (msgs.length >= 3 ? 1.5 : msgs.length ? 0.5 : 0) + (voWords >= 25 && voWords <= 190 ? 1.5 : 0);

  // Claridad
  const voSentences = sentencesOf(vo);
  const avgLen = voSentences.length ? voWords / voSentences.length : 0;
  const artifacts = /[?!]\.(?!\.)|(?<!\.)\.\s+\.(?!\.)|,\./.test(spoken);
  if (artifacts) issues.push('puntuación rota al unir frases («?.», «. .»)');
  const seen = new Set();
  const dup = voSentences.some(x => { const k = norm(x).replace(/[^a-z0-9ñ]+/g, ''); if (k.length < 12) return false; if (seen.has(k)) return true; seen.add(k); return false; });
  if (dup) issues.push('repite la misma frase');
  const claridad = 10 - (avgLen > 22 ? 2 : 0) - (artifacts ? 2 : 0) - (dup ? 2 : 0) - (hw > 15 ? 1 : 0);

  // Narrativa: puente, problema/causa, solución, aplicación/pantallas
  if (!payoff) issues.push('no entrega la solución');
  const parts = [bridgeOk, Boolean(str('problem') || str('development')), Boolean(payoff), Boolean(str('application') || msgs.length >= 3)]
    .filter(Boolean).length;
  const narrativa = 5 + parts * 1.25;

  const keywordCta = /["“«][A-ZÁÉÍÓÚÑ0-9]{2,}["”»]/.test(cta);
  const interaccion = 5 + (cta ? 2.5 : 0) + (question || /[?¿]/.test(cta) ? 1.5 : 0) + (str('pinnedComment') || keywordCta ? 1 : 0);
  const comercial = 6 + (cta ? 2 : 0) + (desc.length >= 50 ? 2 : desc ? 1 : 0);
  const plataforma = 6 + (tags.length >= 3 ? 2 : tags.length ? 1 : 0) + (str('coverText') || str('badge') ? 2 : 0);

  const dims = {
    gancho: clamp(gancho), originalidad: clamp(originalidad), relevancia: clamp(relevancia), retencion: clamp(retencion),
    claridad: clamp(claridad), narrativa: clamp(narrativa), interaccion: clamp(interaccion), comercial: clamp(comercial),
    plataforma: clamp(plataforma)
  };
  const vals = Object.values(dims);
  let average = vals.reduce((a, b) => a + b, 0) / vals.length;
  // Los campos llenos no salvan un guion con un problema de fondo: cada uno pone un techo
  const caps = [
    [canned || template, 5.5], [generic, 5], [!hook || !payoff, 5], [!coherent || voMismatch, 6.5],
    [tells.length >= 2, 7.4], [dup, 7.5], [!specific, 7.9]
  ];
  for (const [bad, cap] of caps) if (bad) average = Math.min(average, cap);
  average = Number(average.toFixed(1));
  const passed = average >= 8 && !canned && !template && !generic && tells.length < 2 && Boolean(hook) && Boolean(payoff);
  return { ...dims, average, passed, issues: [...new Set(issues)], judgeVersion: 2 };
}
