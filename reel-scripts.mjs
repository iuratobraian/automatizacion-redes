/**
 * reel-scripts.mjs — Motor de guiones para reels (servidor).
 * ─────────────────────────────────────────────────────────────
 * - Detecta el tema del cliente según su rubro (no siempre "marketing").
 * - Arma el pedido a Gemini con fórmulas de gancho distintas y una
 *   forma de interacción distinta por guion (no siempre "comentá X").
 * - Si Gemini no está disponible, genera guiones locales con las mismas
 *   reglas, adaptados al rubro y al nombre del negocio.
 */

export const REEL_TOPICS = {
  'ks-disenos': 'Diseños visuales KS+ (placas, carruseles, historias y reels de alto impacto visual)',
  marketing: 'Marketing digital y ventas',
  estetica: 'Estética, belleza y cuidado personal',
  gastronomia: 'Gastronomía y locales de comida',
  fitness: 'Salud, fitness y entrenamiento',
  inmobiliaria: 'Inmobiliaria y propiedades',
  ia: 'IA y automatización de negocios',
  finanzas: 'Educación financiera',
  dinero: 'Dinero personal y ahorro',
  psicologia: 'Psicología, bienestar y mentalidad',
  creadores: 'Creación de contenido y redes',
  productividad: 'Productividad y hábitos',
  emprendimiento: 'Emprendimiento y negocios',
  moda: 'Moda, indumentaria y estilo',
  trading: 'Trading y gestión de riesgo'
};

const TOPIC_RULES = [
  [/trad|forex|cripto|crypto|bolsa|broker|futuros|nasdaq|btc/, 'trading'],
  [/estet|bellez|skin|uñas|nail|peluq|salon|salón|spa|makeup|maquill|depil|lash|cejas|beauty|cosmet/, 'estetica'],
  [/gastro|restaur|cafe|café|pizza|burger|comida|food|bar\b|pastel|panader|sushi|cocina|helad/, 'gastronomia'],
  [/fit|gym|entren|nutri|salud|pilates|yoga|crossfit|deport/, 'fitness'],
  [/inmob|propied|real estate|alquil|depto|arquitect|construct|deco|hogar/, 'inmobiliaria'],
  [/moda|ropa|indument|calzado|boutique|showroom|accesorio|joya/, 'moda'],
  [/\bia\b|inteligencia|automat|software|tech|saas|\bapp\b/, 'ia'],
  [/finanz|invers|contab|impuest|econom/, 'finanzas'],
  [/dinero|presup|deuda|sueldo|ahorr/, 'dinero'],
  [/psicol|terap|mental|bienestar|mindset|coach/, 'psicologia'],
  [/creador|reel|tiktok|youtube|podcast|influenc/, 'creadores'],
  [/productiv|habit|hábit|organiz/, 'productividad'],
  [/emprend|negoci|pyme|tienda|comercio|local|venta/, 'emprendimiento'],
  [/market|agencia|publicidad|redes|social/, 'marketing']
];

export function resolveReelTopic(client = {}) {
  const hay = `${client.niche || ''} ${client.industry || ''} ${client.rubro || ''} ${client.businessName || ''} ${client.igHandle || ''} ${client.description || ''}`
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [re, id] of TOPIC_RULES) if (re.test(hay)) return id;
  return 'emprendimiento';
}

/** Fórmulas de gancho: cada guion de un lote usa una distinta. */
export const HOOK_FRAMEWORKS = [
  { id: 'error', label: 'Error frecuente', guide: 'nombra un error concreto que comete la audiencia sin saberlo' },
  { id: 'pregunta', label: 'Pregunta directa', guide: 'pregunta que la persona responde mentalmente con un "sí, me pasa"' },
  { id: 'mito', label: 'Mito vs. realidad', guide: 'desmiente una creencia común del rubro' },
  { id: 'lista', label: 'Lista numerada', guide: '"3 señales / 3 pasos / 2 cosas" con promesa clara' },
  { id: 'pov', label: 'POV / escena', guide: 'describe una situación cotidiana con la que el cliente ideal se identifica' },
  { id: 'contraintuitivo', label: 'Opinión contraintuitiva', guide: 'afirma algo que va contra lo habitual y lo sostiene con un motivo' },
  { id: 'antes-despues', label: 'Antes y después', guide: 'contraste visible entre el problema y el resultado, sin cifras inventadas' },
  { id: 'secreto', label: 'Lo que nadie te dice', guide: 'revela un detalle de oficio que solo conoce quien trabaja en el rubro' },
  { id: 'historia', label: 'Micro-historia', guide: 'arranca en medio de un caso real o verosímil del día a día del negocio' },
  { id: 'comparacion', label: 'Esto o aquello', guide: 'compara dos opciones y deja que la audiencia elija' },
  { id: 'tutorial', label: 'Mini tutorial', guide: 'promete enseñar algo útil en pocos segundos' },
  { id: 'detras', label: 'Detrás de escena', guide: 'muestra cómo se hace algo en el negocio' }
];

/** Formas de interacción: cada guion cierra con una distinta. */
export const INTERACTION_TYPES = [
  { id: 'palabra-clave', label: 'Comentar palabra clave', example: 'Comentá "GUÍA" y te la mandamos por mensaje' },
  { id: 'encuesta', label: 'Elegir opción', example: '¿Vos sos más A o B? Respondé 1 o 2' },
  { id: 'guardar', label: 'Guardar', example: 'Guardalo para tenerlo a mano cuando lo necesites' },
  { id: 'etiquetar', label: 'Etiquetar a alguien', example: 'Etiquetá a esa persona que tiene que ver esto' },
  { id: 'opinion', label: 'Pedir opinión', example: '¿Estás de acuerdo o no? Te leemos' },
  { id: 'completar', label: 'Completar la frase', example: 'Completá: "Lo que más me cuesta es..."' },
  { id: 'experiencia', label: 'Contar su caso', example: '¿Te pasó alguna vez? Contanos abajo' },
  { id: 'reto', label: 'Reto', example: 'Probalo esta semana y contanos cómo te fue' },
  { id: 'dm', label: 'Mensaje directo', example: 'Escribinos "TURNO" por mensaje y te respondemos' },
  { id: 'adivinar', label: 'Adivinar', example: '¿Cuál creés que es la respuesta? La decimos en los comentarios' }
];

/** Frases genéricas de relleno que no aportan nada concreto (hype vacío, IA "alucinando").
 * Si un guion generado cae en alguna de estas, se descarta y se regenera: nunca llega al reel. */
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
  /un boom de/i
];

export function looksGeneric(text) {
  const t = String(text || '');
  if (!t.trim()) return true;
  return GENERIC_FILLER_PATTERNS.some(re => re.test(t));
}

function seededShuffle(list, seed = Date.now()) {
  const out = list.slice();
  let s = Math.abs(Math.floor(seed)) % 2147483647 || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Asigna a cada guion de un lote una fórmula y una interacción distintas. */
export function planScriptMix(count, seed = Date.now()) {
  const f = seededShuffle(HOOK_FRAMEWORKS, seed);
  const it = seededShuffle(INTERACTION_TYPES, seed + 7);
  return Array.from({ length: count }, (_, i) => ({ framework: f[i % f.length], interaction: it[i % it.length] }));
}

export function buildReelScriptPrompt({ count = 6, topicLabel = '', brief = '', client = null, greeting = '', seed = Date.now(), ksMode = false } = {}) {
  const mix = planScriptMix(count, seed);
  const who = client
    ? `Negocio: ${client.businessName || 'marca'}${client.niche ? ` (${client.niche})` : ''}${client.brandTone ? `, tono ${client.brandTone}` : ''}${client.city ? `, ${client.city}` : ''}.`
    : '';
  const isKs = Boolean(ksMode) || /ks\+|diseñ|placa|carrusel/i.test(topicLabel);
  const ksGuide = isKs
    ? `\nMODO DISEÑOS KS+ ACTIVO:
- Estas piezas se dibujan sobre plantillas visuales de alto impacto (placas 4:5, historias 9:16 y reels con tipografía protagonista).
- "gancho": titular corto y directo de 3 a 7 palabras ideal para tipografía grande (sin relleno).
- "destacado": 2 a 4 palabras clave para resaltar en degradé o color acento.
- "etiqueta": 1 palabra o frase corta en mayúsculas para la píldora superior (ej.: "TIP", "NUEVO", "PROMO", "CLAVE", "SERVICIOS", "GUÍA", "ERROR", "CTA").
- "revelacion": 80 a 180 caracteres claros y escaneables (puede ser una frase potente o 3 puntos cortos separados por " · ").
- "cta": texto breve para botón (2 a 5 palabras, ej.: "¡Hablemos por DM!", "Comentá QUIERO", "Guardá este tip").`
    : '';
  const plan = mix.map((m, i) => `${i + 1}. Gancho "${m.framework.label}" (${m.framework.guide}); cierre "${m.interaction.label}" (ej.: ${m.interaction.example}).`).join('\n');
  return `Actuá como estratega de contenido para Reels, Historias y Carruseles en español rioplatense neutro, con tono humano, cercano y concreto.
Creá exactamente ${count} guiones originales sobre: ${topicLabel}. ${who}${brief ? ` Enfoque pedido: ${brief}.` : ''}${greeting ? ` Franja horaria: ${greeting}; podés abrir con un saludo natural.` : ''}${ksGuide}
Cada guion debe usar esta fórmula de gancho y este tipo de cierre, en este orden:
${plan}
Cada guion también necesita un SEGUNDO gancho corto ("gancho2": una frase de 4 a 9 palabras que aparece unos segundos después del primero, generando intriga o reforzando el problema, antes de pasar a la revelación) y un mensaje de revelación pensado para durar en pantalla y ser LEÍDO Y ESCUCHADO completo.
Reglas:
- "gancho": ${isKs ? '3 a 7' : '5 a 12'} palabras, específico del rubro, que frene el scroll en 2 segundos.
- "gancho2": 4 a 9 palabras, distinto en forma del primero (no repitas estructura), sigue construyendo intriga sobre el mismo problema.
- "revelacion": ${isKs ? '80 a 180' : '160 a 320'} caracteres con un dato, paso o consejo útil, concreto y verificable, nombrando algo específico del rubro o del negocio (nunca una afirmación vacía). Cierra con la pregunta o llamado de interacción indicado.
- "cta": 1 frase corta y clara con la acción exacta que pedís (comentar palabra, responder encuesta, botón de contacto, etc.), separada de "revelacion".
- "vozEnOff": el guion completo (gancho + gancho2 + revelación + cta) reescrito como si lo fuera a LEER una persona en voz alta: frases cortas, naturales, sin emojis ni símbolos, con las pausas marcadas por puntos.
- "descripcion": caption de 2 a 4 líneas que amplíe el valor y repita la invitación a interactuar. Sin promesas de resultados garantizados, sin cifras ni testimonios inventados.
- "hashtags": 4 o 5 hashtags del rubro y la zona, separados por espacios.
- "formato" e "interaccion": copiá el nombre de la fórmula y del cierre usados.
- No repitas palabras de apertura entre guiones.
- PROHIBIDO usar frases genéricas de relleno sin contenido real, como por ejemplo: "hay una lluvia de reacciones", "esto te va a cambiar la vida", "no vas a creer esto", "se volvió viral", "el secreto que nadie te cuenta", "esto lo cambia todo", "explotó en las redes". Si no tenés un dato concreto, nombrá un paso, un número o un detalle real del rubro en su lugar.
Entregá SOLO un array JSON válido con objetos de claves "gancho", "destacado", "etiqueta", "gancho2", "revelacion", "cta", "vozEnOff", "descripcion", "hashtags", "formato", "interaccion".`;
}

export function parseReelScripts(rawText, count, topic) {
  const clean = String(rawText || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  let parsed;
  try { parsed = JSON.parse(clean); }
  catch {
    const a = clean.indexOf('['), b = clean.lastIndexOf(']');
    if (a < 0 || b <= a) throw new Error('La IA no devolvió una lista JSON válida.');
    parsed = JSON.parse(clean.slice(a, b + 1));
  }
  const list = Array.isArray(parsed) ? parsed : (parsed.ideas || []);
  return list.slice(0, count).map(item => ({
    hook: String(item.gancho || item.hook || '').trim(),
    highlight: String(item.destacado || item.highlight || '').trim(),
    badge: String(item.etiqueta || item.badge || '').trim().toUpperCase().slice(0, 22),
    hook2: String(item.gancho2 || item.hook2 || '').trim(),
    reveal: String(item.revelacion || item.revelación || item.reveal || '').trim(),
    cta: String(item.cta || item.llamadoAccion || '').trim(),
    voiceover: String(item.vozEnOff || item.voiceover || item.vo || '').trim(),
    description: String(item.descripcion || item.descripción || item.description || '').trim(),
    hashtags: String(item.hashtags || '').trim(),
    format: String(item.formato || item.format || '').trim(),
    interaction: String(item.interaccion || item.interacción || item.interaction || '').trim(),
    topic
  }))
    .filter(x => x.hook && x.reveal)
    .filter(x => !looksGeneric(x.hook) && !looksGeneric(x.reveal) && !looksGeneric(x.hook2));
}

export async function callChatGPTForIdeas({ prompt, openAiKey = '' }) {
  if (openAiKey) {
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${openAiKey}` },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.85,
        messages: [
          { role: 'system', content: 'Responde SOLO con un array JSON válido, sin markdown ni texto adicional.' },
          { role: 'user', content: prompt }
        ]
      }),
      signal: AbortSignal.timeout(60_000)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data?.error?.message || `ChatGPT respondió ${resp.status}`);
    return { text: data?.choices?.[0]?.message?.content || '', model: 'gpt-4o-mini', provider: 'ChatGPT (OpenAI)' };
  }
  const resp = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'openai',
      messages: [
        { role: 'system', content: 'Responde SOLO con un array JSON válido, sin markdown ni texto adicional.' },
        { role: 'user', content: prompt }
      ]
    }),
    signal: AbortSignal.timeout(45_000)
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data?.error?.message || `ChatGPT respondió ${resp.status}`);
  return { text: data?.choices?.[0]?.message?.content || '', model: 'openai', provider: 'ChatGPT (Gratuito)' };
}

// ─── Guiones locales (sin IA) ──────────────────────────────────────────────
const NICHE_WORDS = {
  estetica: { thing: 'tu piel', service: 'un tratamiento', place: 'el gabinete', result: 'un resultado natural', keyword: 'TURNO' },
  gastronomia: { thing: 'tu próximo plato', service: 'una reserva', place: 'la cocina', result: 'una experiencia que querés repetir', keyword: 'MENÚ' },
  fitness: { thing: 'tu entrenamiento', service: 'una clase', place: 'el gimnasio', result: 'constancia real', keyword: 'PLAN' },
  inmobiliaria: { thing: 'tu próxima propiedad', service: 'una visita', place: 'cada propiedad', result: 'una decisión segura', keyword: 'VISITA' },
  moda: { thing: 'tu look', service: 'una asesoría', place: 'el showroom', result: 'un estilo propio', keyword: 'LOOK' },
  default: { thing: 'tu proyecto', service: 'una consulta', place: 'nuestro equipo', result: 'un avance concreto', keyword: 'INFO' }
};

const LOCAL_HOOKS = {
  error: w => `El error que arruina ${w.thing} sin que lo notes`,
  pregunta: w => `¿Te pasa que ${w.thing} no queda como esperabas?`,
  mito: w => `Mito o verdad: lo que creés sobre ${w.thing}`,
  lista: w => `3 señales de que ${w.thing} necesita un cambio`,
  pov: () => 'POV: por fin encontraste a quien te entiende',
  contraintuitivo: w => `Hacer más no mejora ${w.thing}: hacé esto`,
  'antes-despues': w => `Así cambia ${w.thing} con un solo ajuste`,
  secreto: w => `Lo que nadie te dice antes de ${w.service}`,
  historia: () => 'Ayer nos preguntaron esto y vale la pena contarlo',
  comparacion: w => `¿Qué preferís para ${w.thing}: rápido o perfecto?`,
  tutorial: w => `Cómo cuidar ${w.thing} en 15 segundos`,
  detras: w => `Lo que pasa en ${w.place} antes de que llegues`
};

const LOCAL_CLOSES = {
  'palabra-clave': w => `Comentá "${w.keyword}" y te pasamos los detalles por mensaje.`,
  encuesta: () => '¿Te pasa? Respondé 1 si te pasa o 2 si no 👇',
  guardar: () => 'Guardalo para tenerlo a mano cuando lo necesites.',
  etiquetar: () => 'Etiquetá a esa persona que tiene que ver esto.',
  opinion: () => '¿Estás de acuerdo? Te leemos en los comentarios.',
  completar: () => 'Completá la frase: "Lo que más me cuesta es…"',
  experiencia: () => '¿Te pasó alguna vez? Contanos abajo.',
  reto: () => 'Probalo esta semana y contanos cómo te fue.',
  dm: w => `Escribinos "${w.keyword}" por mensaje y te respondemos hoy.`,
  adivinar: () => '¿Cuál creés que es la respuesta? Te la decimos en los comentarios.'
};

const LOCAL_VALUE = [
  w => `La clave está en el proceso: cuidamos cada detalle para lograr ${w.result}.`,
  () => 'Un ajuste pequeño y constante rinde más que un cambio grande de una vez.',
  () => 'Elegí calidad sobre cantidad: se nota en el resultado y en cómo te sentís.',
  w => `Antes de decidir, preguntá cómo es el proceso de ${w.service}; esa respuesta dice mucho.`,
  () => 'La diferencia la hacen los detalles que casi nadie mira.',
  w => `En ${w.place} medimos cada paso para que el resultado sea ${w.result}.`,
  () => 'No hace falta gastar más, hace falta ordenar lo que ya tenés.',
  w => `Lo que parece un detalle chico en ${w.thing} es, en realidad, lo que más pesa en el resultado final.`
];

/** Segundo gancho: refuerza la intriga sin repetir la estructura del primero. */
const LOCAL_HOOK2 = {
  error: w => `Y la mayoría lo repite con ${w.thing} sin darse cuenta`,
  pregunta: () => 'Quedate, porque la respuesta no es la que pensás',
  mito: () => 'Spoiler: casi nadie acierta a la primera',
  lista: w => `La número 2 es la que más afecta a ${w.thing}`,
  pov: w => `Lo que sigue cambió cómo vemos ${w.thing}`,
  contraintuitivo: () => 'Suena raro, pero funciona mejor así',
  'antes-despues': w => `Mirá lo que pasó con ${w.thing} en poco tiempo`,
  secreto: w => `Esto define el resultado de ${w.service} más que cualquier otra cosa`,
  historia: () => 'Y lo que pasó después fue lo más interesante',
  comparacion: () => 'La diferencia se nota más de lo que pensás',
  tutorial: w => `Tomate 15 segundos para ${w.thing}, vale la pena`,
  detras: w => `Esto pasa siempre en ${w.place}, aunque no se vea`
};

export function fallbackReelScripts(client = {}, count = 3, seed = Date.now()) {
  const topicId = resolveReelTopic(client);
  const w = NICHE_WORDS[topicId] || NICHE_WORDS.default;
  const name = client.businessName || 'nuestro equipo';
  const tagBase = String(client.igHandle || name).toLowerCase().replace(/[^a-z0-9]/g, '');
  return planScriptMix(count, seed).map((m, i) => {
    const hook = (LOCAL_HOOKS[m.framework.id] || LOCAL_HOOKS.error)(w);
    const hook2 = (LOCAL_HOOK2[m.framework.id] || LOCAL_HOOK2.error)(w);
    const close = (LOCAL_CLOSES[m.interaction.id] || LOCAL_CLOSES.opinion)(w);
    const value = LOCAL_VALUE[(i + seed) % LOCAL_VALUE.length](w);
    const reveal = `${value} ${close}`.slice(0, 320);
    const voiceover = `${hook}. ${hook2}. ${value} ${close}`.replace(/[📩👇✅❌💾📤🚀]/g, '');
    return {
      hook,
      hook2,
      reveal,
      cta: close,
      voiceover,
      description: `${hook}\n\n${value} En ${name} te acompañamos en cada paso.\n\n${close}`,
      hashtags: `#${tagBase || 'marca'} #${topicId} #reels #consejos`,
      format: m.framework.label,
      interaction: m.interaction.label,
      topic: REEL_TOPICS[topicId] || topicId
    };
  }).filter(x => !looksGeneric(x.hook) && !looksGeneric(x.reveal));
}
