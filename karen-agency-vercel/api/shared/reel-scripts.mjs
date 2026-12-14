/**
 * reel-scripts.mjs — Motor de guiones Agente Master (Studio KS Marketing).
 * ─────────────────────────────────────────────────────────────────────────
 * Fuente única compartida entre Puente local, Fábrica standalone y Vercel Cloud.
 * - Estrategia personalizada por cliente, nicho, tono, ubicación e insights.
 * - 6 pilares editoriales (educativo, entretenimiento, comercial, autoridad, emocional, conversión).
 * - 14 fórmulas psicológicas de gancho + 10 tipos de interacción sin repetición.
 * - Mapeo directo a plantillas visuales reales (render-presets, ks-templates, motion-stickers, sfx-engine).
 * - Evaluación editorial determinista (1–10) en 9 dimensiones + filtro anti-relleno.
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
  trading: 'Trading y gestión de riesgo',
  tendencias: 'Tendencias virales y formatos actuales',
  salud: 'Salud, bienestar y atención profesional',
  servicios: 'Servicios profesionales, estudios y oficios',
  ecommerce: 'Tienda online, catálogo y ventas por internet'
};

const TOPIC_RULES = [
  [/trad|forex|cripto|crypto|bolsa|broker|futuros|nasdaq|btc/, 'trading'],
  [/estet|bellez|skin|uñas|nail|peluq|salon|salón|spa|makeup|maquill|depil|lash|cejas|beauty|cosmet/, 'estetica'],
  [/gastro|restaur|cafe|café|pizza|burger|comida|food|bar\b|pastel|panader|sushi|cocina|helad/, 'gastronomia'],
  [/fit|gym|entren|nutri|pilates|yoga|crossfit|deport/, 'fitness'],
  [/salud|medic|médic|odont|clínic|clinic|kinesi|farmac|bienestar f[ií]sico/, 'salud'],
  [/inmob|propied|real estate|alquil|depto|arquitect|construct|deco|hogar/, 'inmobiliaria'],
  [/moda|ropa|indument|calzado|boutique|showroom|accesorio|joya/, 'moda'],
  [/ecommerce|tiendacloud|tienda online|carrito|env[ií]os|cat[aá]logo|mayorista/, 'ecommerce'],
  [/abogad|contad|consultor|estudio|t[eé]cnic|plomer|electric|servic|oficio/, 'servicios'],
  [/\bia\b|inteligencia|automat|software|tech|saas|\bapp\b/, 'ia'],
  [/finanz|invers|contab|impuest|econom/, 'finanzas'],
  [/dinero|presup|deuda|sueldo|ahorr/, 'dinero'],
  [/psicol|terap|mental|bienestar|mindset|coach/, 'psicologia'],
  [/creador|reel|tiktok|youtube|podcast|influenc/, 'creadores'],
  [/productiv|habit|hábit|organiz/, 'productividad'],
  [/tendenc|viral|formato/, 'tendencias'],
  [/emprend|negoci|pyme|tienda|comercio|local|venta/, 'emprendimiento'],
  [/market|agencia|publicidad|redes|social/, 'marketing']
];

export function resolveReelTopic(client = {}) {
  const hay = `${client.niche || ''} ${client.industry || ''} ${client.rubro || ''} ${client.businessName || ''} ${client.igHandle || ''} ${client.description || ''}`
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [re, id] of TOPIC_RULES) if (re.test(hay)) return id;
  return 'emprendimiento';
}

/** 6 Pilares editoriales (Agente Master — sección 4). */
export const EDITORIAL_PILLARS = [
  { id: 'educativo', label: 'Educativo', guide: 'tutorial, consejo práctico, explicación clara o error frecuente' },
  { id: 'entretenimiento', label: 'Entretenimiento', guide: 'situación cotidiana, comparación, humor cercano o tendencia adaptada' },
  { id: 'comercial', label: 'Comercial', guide: 'producto o servicio real, beneficio tangible, diferenciador o lanzamiento' },
  { id: 'autoridad', label: 'Autoridad', guide: 'experiencia de oficio, mito vs realidad, análisis o demostración' },
  { id: 'emocional', label: 'Emocional', guide: 'historia humana, experiencia real, transformación o motivación auténtica' },
  { id: 'conversion', label: 'Conversión', guide: 'resolución de objeción, pregunta frecuente, prueba verificable o invitación directa' }
];

/** 14 Fórmulas psicológicas de gancho: cada guion de un lote usa una distinta. */
export const HOOK_FRAMEWORKS = [
  { id: 'error', label: 'Error frecuente', guide: 'nombra un error concreto que comete la audiencia sin saberlo' },
  { id: 'curiosidad', label: 'Curiosidad', guide: 'abre una brecha de información que obliga a quedarse para saber el porqué' },
  { id: 'problema', label: 'Problema real', guide: 'apunta directo a una frustración cotidiana del cliente ideal' },
  { id: 'pregunta', label: 'Pregunta directa', guide: 'pregunta que la persona responde mentalmente con un "sí, me pasa"' },
  { id: 'mito', label: 'Mito vs. realidad', guide: 'desmiente una creencia común del rubro con criterio profesional' },
  { id: 'lista', label: 'Lista numerada', guide: '"3 señales / 3 pasos / 2 claves" con promesa concreta y escaneable' },
  { id: 'pov', label: 'POV / escena', guide: 'describe una situación cotidiana con la que el cliente ideal se identifica' },
  { id: 'contraintuitivo', label: 'Opinión contraintuitiva', guide: 'afirma algo que va contra lo habitual y lo sostiene con un motivo lógico' },
  { id: 'antes-despues', label: 'Antes y después', guide: 'contraste visible entre el problema y el resultado, sin cifras inventadas' },
  { id: 'secreto', label: 'Lo que nadie te dice', guide: 'revela un detalle de oficio que solo conoce quien trabaja en el rubro' },
  { id: 'historia', label: 'Micro-historia', guide: 'arranca en medio de un caso verosímil del día a día del negocio' },
  { id: 'comparacion', label: 'Esto o aquello', guide: 'compara dos opciones reales y deja que la audiencia elija' },
  { id: 'tutorial', label: 'Mini tutorial', guide: 'promete enseñar algo útil y accionable en pocos segundos' },
  { id: 'detras', label: 'Detrás de escena', guide: 'muestra cómo se hace o prepara algo real en el negocio' }
];

/** 10 Formas de interacción: cada guion cierra con una distinta. */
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

/** Formatos audiovisuales variados (Agente Master — sección 9). */
export const CONTENT_FORMATS = [
  'UGC',
  'tutorial',
  'demostracion',
  'antes-despues',
  'detras-de-escena',
  'historia-narrada',
  'sketch',
  'comparacion',
  'educativo',
  'producto',
  'venta-directa',
  'entrevista',
  'cinematografico'
];

/** 8 Arquetipos visuales mapeados a los IDs reales de render-presets, ks-templates, motion-stickers y sfx-engine. */
export const TEMPLATE_STYLE_PROFILES = {
  'impacto-viral': {
    id: 'impacto-viral',
    label: 'Impacto Viral',
    templates: ['tiktok', 'kinetic-marquee', 'poster', 'ember', 'comic', 'hook-neon', 'hot-take', 'mistake-fix'],
    beatSkins: ['sticker', 'gradient', 'neon', 'pill'],
    stickers: ['fire-pulse', 'alert-shake', 'arrow-down', 'click-cursor'],
    sfx: ['whoosh-fast', 'pop-triple', 'stamp-thud']
  },
  'editorial-lujo': {
    id: 'editorial-lujo',
    label: 'Editorial Lujo',
    templates: ['editorial', 'cita', 'minimal', 'monocromo', 'beauty-script', 'script-serif-clean', 'signature-minimal', 'luxury-lookbook', 'founder-story'],
    beatSkins: ['glass', 'outline', 'tag'],
    stickers: ['sparkle-burst', 'arrow-curved', 'highlight-circle'],
    sfx: ['chime', 'sparkle-rise', 'bell-soft']
  },
  'canva-dinamico': {
    id: 'canva-dinamico',
    label: 'Canva Dinámico',
    templates: ['collage-moda', 'verano-pop', 'split-diagonal', 'story-poll', 'gradient-aurora', 'scrapbook-cut', 'arch-window', 'before-after', 'community-poll'],
    beatSkins: ['bubble', 'rounded', 'sticker', 'gradient'],
    stickers: ['eyes-look', 'arrow-right', 'tap-finger', 'check-pop'],
    sfx: ['bubble-pop', 'camera-swipe', 'marimba-hit']
  },
  'educativo-estructurado': {
    id: 'educativo-estructurado',
    label: 'Educativo Estructurado',
    templates: ['cristal', 'split', 'cuaderno', 'tarjeta', 'phone-mockup', 'mini-tutorial', 'myth-buster', 'checklist-save', 'faq-fast'],
    beatSkins: ['rounded', 'tag', 'pill', 'glass'],
    stickers: ['check-pop', 'arrow-right', 'highlight-circle', 'tap-finger'],
    sfx: ['ui-click', 'card-flip', 'notification']
  },
  'cine-storytelling': {
    id: 'cine-storytelling',
    label: 'Cine Storytelling',
    templates: ['cine', 'film-strip', 'polaroid', 'retro', 'solar', 'bosque', 'day-in-life', 'behind-scenes'],
    beatSkins: ['glass', 'rounded', 'outline'],
    stickers: ['sparkle-burst', 'heart-pop', 'arrow-curved'],
    sfx: ['whoosh', 'shutter', 'soft-impact']
  },
  'tech-futuro': {
    id: 'tech-futuro',
    label: 'Tech Futuro',
    templates: ['neon', 'terminal', 'vhs', 'oceano', 'quick-win', 'vibrante'],
    beatSkins: ['neon', 'glass', 'gradient'],
    stickers: ['lightning-zap', 'click-cursor', 'arrow-right'],
    sfx: ['laser-sweep', 'digital-pulse', 'glitch']
  },
  'ks-alto-impacto': {
    id: 'ks-alto-impacto',
    label: 'Diseños KS+',
    templates: ['editorial', 'tiktok', 'kinetic-marquee', 'gradient-aurora', 'split-diagonal'],
    ksPresets: [
      'libre_neon', 'libre_clasica', 'libre_oferta', 'libre_tips',
      'libre_foto_izq', 'libre_titulo_arriba', 'libre_nuevo', 'libre_circulo',
      'libre_foto_der', 'libre_pincelada', 'libre_tip', 'libre_frase', 'libre_retrato'
    ],
    beatSkins: ['gradient', 'neon', 'glass'],
    stickers: ['tap-finger', 'click-cursor', 'sparkle-burst', 'arrow-down'],
    sfx: ['pop-triple', 'glamour-shine', 'mouse-click']
  },
  'limpio-organico': {
    id: 'limpio-organico',
    label: 'Limpio Orgánico',
    templates: ['kinetic-clean', 'aesthetic-play', 'filtro-cine', 'filtro-vivido', 'filtro-calido', 'filtro-luminoso', 'simple-limpio', 'simple-abajo'],
    beatSkins: ['pill', 'glass', 'rounded'],
    stickers: ['eyes-look', 'heart-pop', 'check-pop'],
    sfx: ['pop', 'bell-soft', 'swoosh']
  }
};

export const VISUAL_STYLE_IDS = Object.keys(TEMPLATE_STYLE_PROFILES);

const ALL_KNOWN_TEMPLATES = new Set(
  Object.values(TEMPLATE_STYLE_PROFILES).flatMap(p => p.templates || [])
);

/** Frases genéricas de relleno que no aportan valor concreto (Agente Master — prohibidas). */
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
  /resultados garantizados/i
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

function hashText(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Asigna a cada guion de un lote una fórmula, interacción, pilar, formato y estilo visual distintos. */
export function planScriptMix(count, seed = Date.now()) {
  const f = seededShuffle(HOOK_FRAMEWORKS, seed);
  const it = seededShuffle(INTERACTION_TYPES, seed + 7);
  const pil = seededShuffle(EDITORIAL_PILLARS, seed + 13);
  const fmt = seededShuffle(CONTENT_FORMATS, seed + 23);
  const vis = seededShuffle(VISUAL_STYLE_IDS.filter(id => id !== 'ks-alto-impacto'), seed + 31);
  return Array.from({ length: count }, (_, i) => ({
    framework: f[i % f.length],
    interaction: it[i % it.length],
    pillar: pil[i % pil.length],
    contentFormat: fmt[i % fmt.length],
    visualStyle: vis[i % vis.length]
  }));
}

function pickVisualStyleForScript(script = {}, index = 0, seed = 0, ksMode = false) {
  if (ksMode || script.topicId === 'ks-disenos' || script.ksPreset) return 'ks-alto-impacto';
  const raw = String(script.visualStyle || '').trim().toLowerCase();
  if (TEMPLATE_STYLE_PROFILES[raw]) return raw;

  const topic = String(script.topicId || script.topic || '').toLowerCase();
  const pillar = String(script.pillar || '').toLowerCase();
  const fw = String(script.framework || script.format || '').toLowerCase();

  if (/ia\b|tech|trading|cripto/.test(topic) && index % 2 === 0) return 'tech-futuro';
  if (/estet|moda|inmob|psicol/.test(topic) && pillar === 'emocional') return 'editorial-lujo';
  if (pillar === 'educativo' || /lista|tutorial|mito/.test(fw)) return index % 2 === 0 ? 'educativo-estructurado' : 'canva-dinamico';
  if (pillar === 'autoridad') return index % 2 === 0 ? 'editorial-lujo' : 'educativo-estructurado';
  if (pillar === 'entretenimiento') return index % 2 === 0 ? 'canva-dinamico' : 'impacto-viral';
  if (pillar === 'emocional') return index % 2 === 0 ? 'cine-storytelling' : 'limpio-organico';
  if (pillar === 'comercial' || pillar === 'conversion') return index % 2 === 0 ? 'impacto-viral' : 'canva-dinamico';

  const pool = VISUAL_STYLE_IDS.filter(id => id !== 'ks-alto-impacto');
  return pool[Math.abs(index + seed) % pool.length];
}

/**
 * Asigna determinísticamente estilo visual, plantilla sugerida, preset KS+ (si aplica),
 * stickers animados y efectos de sonido acordes al guion.
 */
export function assignVisualPlan(script = {}, index = 0, seed = 0, opts = {}) {
  const ksMode = Boolean(opts.ksMode) || script.topicId === 'ks-disenos';
  const styleId = pickVisualStyleForScript(script, index, seed, ksMode);
  const profile = TEMPLATE_STYLE_PROFILES[styleId] || TEMPLATE_STYLE_PROFILES['impacto-viral'];
  const h = hashText(`${script.hook || ''}|${script.pillar || ''}|${index}|${seed}`);

  const rawTpl = String(script.suggestedTemplate || '').trim();
  const suggestedTemplate = ALL_KNOWN_TEMPLATES.has(rawTpl)
    ? rawTpl
    : profile.templates[(h + index) % profile.templates.length];

  const ksPresets = profile.ksPresets || TEMPLATE_STYLE_PROFILES['ks-alto-impacto'].ksPresets;
  const ksPreset = (ksMode || styleId === 'ks-alto-impacto')
    ? (script.ksPreset || ksPresets[(h + index) % ksPresets.length])
    : (script.ksPreset || '');

  const stickersPool = profile.stickers || ['fire-pulse', 'arrow-down', 'click-cursor'];
  const suggestedStickers = Array.isArray(script.suggestedStickers) && script.suggestedStickers.length
    ? script.suggestedStickers.slice(0, 3)
    : [
        stickersPool[h % stickersPool.length],
        stickersPool[(h + 1) % stickersPool.length],
        stickersPool[(h + 2) % stickersPool.length]
      ].filter((v, i, arr) => arr.indexOf(v) === i);

  const sfxPool = profile.sfx || ['whoosh-fast', 'pop-triple'];
  const suggestedSfx = Array.isArray(script.suggestedSfx) && script.suggestedSfx.length
    ? script.suggestedSfx.slice(0, 3)
    : [sfxPool[h % sfxPool.length], sfxPool[(h + 1) % sfxPool.length]].filter((v, i, arr) => arr.indexOf(v) === i);

  const beatSkin = script.beatSkin || profile.beatSkins[h % profile.beatSkins.length];

  return {
    visualStyle: styleId,
    suggestedTemplate,
    ksPreset,
    suggestedStickers,
    suggestedSfx,
    beatSkin
  };
}

/**
 * Evaluación editorial determinista (1–10) según las 9 dimensiones de Agente Master.
 * No predice viralidad; valida calidad estructural, claridad, gancho y ausencia de relleno.
 */
export function evaluateScriptQuality(script = {}) {
  const hook = String(script.hook || '').trim();
  const hook2 = String(script.hook2 || '').trim();
  const reveal = String(script.reveal || '').trim();
  const cta = String(script.cta || '').trim();
  const desc = String(script.description || '').trim();
  const msgs = Array.isArray(script.messages) ? script.messages.filter(Boolean) : [];
  const tags = String(script.hashtags || '').trim();

  const generic = looksGeneric(hook) || looksGeneric(reveal) || (hook2 && looksGeneric(hook2));
  if (generic || !hook || !reveal) {
    return {
      gancho: 4, originalidad: 4, relevancia: 5, retencion: 4, claridad: 5,
      narrativa: 4, interaccion: 4, comercial: 4, plataforma: 5,
      average: 4.3,
      passed: false
    };
  }

  const hookWords = hook.split(/\s+/).filter(Boolean).length;
  const gancho = Math.min(10, 6 + (hookWords >= 3 && hookWords <= 14 ? 2 : 1) + (/[?¿!¡:0-9]/.test(hook) ? 1 : 0) + (hook2 ? 1 : 0));
  const originalidad = Math.min(10, 7 + (script.framework ? 1 : 0) + (script.pillar ? 1 : 0) + (msgs.length >= 2 ? 1 : 0));
  const relevancia = Math.min(10, 7 + (script.topic ? 1 : 0) + (tags ? 1 : 0) + (desc.length >= 40 ? 1 : 0));
  const retencion = Math.min(10, 6 + (hook2 ? 1.5 : 0) + (msgs.length >= 2 ? 1.5 : 0.5) + (reveal.length >= 70 ? 1 : 0));
  const claridad = Math.min(10, 7 + (reveal.length >= 60 && reveal.length <= 340 ? 2 : 1) + (hookWords <= 15 ? 1 : 0));
  const narrativa = Math.min(10, 6 + (hook ? 1 : 0) + (hook2 ? 1 : 0) + (msgs.length >= 1 ? 1 : 0) + (cta ? 1 : 0));
  const interaccion = Math.min(10, 6 + (cta ? 2 : 0) + (/[?¿"“]/.test(cta || reveal) ? 1 : 0) + (script.pinnedComment ? 1 : 0));
  const comercial = Math.min(10, 7 + (cta ? 1.5 : 0) + (desc.length >= 50 ? 1.5 : 0.5));
  const plataforma = Math.min(10, 7 + (tags.split(/\s+/).filter(h => h.startsWith('#')).length >= 3 ? 1.5 : 0.5) + (script.coverText || script.badge ? 1.5 : 0.5));

  const dims = [gancho, originalidad, relevancia, retencion, claridad, narrativa, interaccion, comercial, plataforma];
  const average = Number((dims.reduce((a, b) => a + b, 0) / dims.length).toFixed(1));
  return {
    gancho, originalidad, relevancia, retencion, claridad, narrativa, interaccion, comercial, plataforma,
    average,
    passed: average >= 8
  };
}

export function buildReelScriptPrompt({
  count = 6,
  topicLabel = '',
  brief = '',
  client = null,
  greeting = '',
  seed = Date.now(),
  ksMode = false,
  existingHooks = [],
  platform = 'instagram'
} = {}) {
  const mix = planScriptMix(count, seed);
  const clientLines = client ? [
    `Negocio: ${client.businessName || 'marca'}`,
    client.niche || client.industry ? `Rubro/Nicho: ${client.niche || client.industry}` : '',
    client.brandTone ? `Tono comunicacional: ${client.brandTone}` : '',
    client.targetAudience ? `Público objetivo: ${client.targetAudience}` : '',
    client.city || client.location ? `Ubicación: ${client.city || client.location}` : '',
    client.description ? `Contexto comercial: ${String(client.description).slice(0, 200)}` : '',
    Array.isArray(client.growthInsights?.rules) && client.growthInsights.rules.length
      ? `Aprendizajes reales de esta cuenta: ${client.growthInsights.rules.slice(0, 4).join(' | ')}`
      : ''
  ].filter(Boolean).join(' · ') : '';

  const isKs = Boolean(ksMode) || /ks\+|diseñ|placa|carrusel/i.test(topicLabel);
  const ksGuide = isKs
    ? `\nMODO DISEÑOS KS+ ACTIVO:
- Piezas pensadas para placas visuales 4:5, historias 9:16 y reels con tipografía protagonista.
- "gancho": titular corto y directo de 3 a 7 palabras ideal para tipografía grande (sin relleno).
- "destacado": 2 a 4 palabras clave para resaltar en degradé o color acento.
- "etiqueta": 1 palabra o frase corta en mayúsculas para la píldora superior ("TIP", "NUEVO", "PROMO", "CLAVE", "SERVICIOS", "GUÍA", "ERROR", "CTA").
- "revelacion": 80 a 180 caracteres claros y escaneables (frase potente o 3 puntos cortos separados por " · ").
- "cta": texto breve para botón (2 a 5 palabras, ej.: "¡Hablemos por DM!", "Comentá QUIERO", "Guardá este tip").
- "estiloVisual": usá "ks-alto-impacto".`
    : '';

  const dedupBlock = Array.isArray(existingHooks) && existingHooks.length
    ? `\nGANCHOS YA GUARDADOS EN LA BASE DE DATOS (PROHIBIDO repetirlos o parafrasearlos):\n- ${existingHooks.slice(0, 25).join('\n- ')}`
    : '';

  const plan = mix.map((m, i) =>
    `${i + 1}. Pilar "${m.pillar.label}" (${m.pillar.guide}) · Gancho "${m.framework.label}" (${m.framework.guide}) · Formato "${m.contentFormat}" · Cierre "${m.interaction.label}" (ej.: ${m.interaction.example}) · Estilo visual sugerido "${m.visualStyle}".`
  ).join('\n');

  const templatesList = Object.entries(TEMPLATE_STYLE_PROFILES)
    .map(([k, v]) => `${k}: [${v.templates.slice(0, 5).join(', ')}]`)
    .join(' | ');

  return `Actuá como AGENTE MASTER de Studio KS Marketing: director de marketing digital, estratega de contenidos, especialista en SEO social, copywriter publicitario, psicólogo del consumidor y productor audiovisual.
Tu prioridad es crear ${count} guiones originales, concretos y de alta retención para ${platform.toUpperCase()} sobre: ${topicLabel}.
${clientLines ? `CLIENTE: ${clientLines}` : ''}${brief ? `\nENFOQUE PEDIDO: ${brief}` : ''}${greeting ? `\nFRANJA HORARIA: ${greeting} (podés abrir con un saludo natural si suma al ritmo).` : ''}${ksGuide}${dedupBlock}

PLAN DE VARIEDAD OBLIGATORIO (un estilo, pilar y gancho distinto por cada guion):
${plan}

ESTILOS VISUALES DISPONIBLES (elegí el que mejor potencie cada guion):
${templatesList}

REGLAS ESTRICTAS DE CALIDAD EDITORIAL (si algún guion puntúa < 8/10 en gancho, claridad, relevancia o retención, reescribilo antes de entregar):
- Español rioplatense neutro (voseo natural), tono humano, cercano y profesional. Sin introducciones innecesarias.
- "gancho": ${isKs ? '3 a 7' : '5 a 12'} palabras, específico del rubro, detiene el scroll en 2 segundos.
- "gancho2": 4 a 9 palabras que aparecen segundos después para sostener la intriga o profundizar el problema sin repetir el gancho 1.
- "mensajes": array de 2 a 4 micro-frases dinámicas (máx. 52 caracteres cada una, sin emojis) que aparecen en pantalla durante el desarrollo (pasos, contraste, dato útil o giro narrativo) para generar ritmo visual.
- "revelacion": ${isKs ? '80 a 180' : '140 a 300'} caracteres con un dato, paso o solución concreta y verificable del rubro.
- "cta": 1 frase corta y accionable con la interacción pedida, separada de "revelacion".
- "destacado": 2 a 4 palabras clave del gancho o revelación para resaltar visualmente.
- "etiqueta": 1 o 2 palabras en mayúsculas para píldora superior.
- "vozEnOff": guion completo (gancho + gancho2 + mensajes + revelación + cta) listo para locución natural, sin emojis ni símbolos.
- "descripcion": caption SEO social de 2 a 4 líneas con palabras clave reales que busca el público y llamado a interactuar.
- "hashtags": 4 a 5 hashtags específicos del nicho y zona, separados por espacios.
- "comentarioFijado": 1 comentario breve sugerido para fijar y acelerar conversación/DM.
- "textoPortada": titular corto de 2 a 5 palabras para portada del reel.
- "pilar", "formato", "formatoAudiovisual", "interaccion", "estiloVisual", "plantillaSugerida": completalos según el plan asignado.
- PROHIBIDO inventar cifras, estadísticas, volúmenes de búsqueda, precios o testimonios falsos.
- PROHIBIDO usar relleno vacío ("lluvia de reacciones", "esto te va a cambiar la vida", "no vas a creer esto", "se volvió viral", "esto lo cambia todo", "fórmula mágica", "resultados garantizados").

Entregá SOLO un array JSON válido con objetos que tengan las claves:
"gancho", "destacado", "etiqueta", "gancho2", "mensajes", "revelacion", "cta", "vozEnOff", "descripcion", "hashtags", "comentarioFijado", "textoPortada", "pilar", "formato", "formatoAudiovisual", "interaccion", "estiloVisual", "plantillaSugerida".`;
}

export function parseReelScripts(rawText, count, topic, opts = {}) {
  const clean = String(rawText || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  let parsed;
  try { parsed = JSON.parse(clean); }
  catch {
    const a = clean.indexOf('['), b = clean.lastIndexOf(']');
    if (a < 0 || b <= a) throw new Error('La IA no devolvió una lista JSON válida.');
    parsed = JSON.parse(clean.slice(a, b + 1));
  }
  const list = Array.isArray(parsed) ? parsed : (parsed.ideas || []);
  const seed = Number(opts.seed) || Date.now();
  const ksMode = Boolean(opts.ksMode);

  return list.slice(0, count).map((item, idx) => {
    const rawMessages = Array.isArray(item.mensajes || item.messages) ? (item.mensajes || item.messages) : [];
    const messages = rawMessages
      .map(m => String(m || '').replace(/\s+/g, ' ').trim().slice(0, 65))
      .filter(m => m && !looksGeneric(m))
      .slice(0, 5);

    const base = {
      hook: String(item.gancho || item.hook || '').trim(),
      highlight: String(item.destacado || item.highlight || '').trim(),
      badge: String(item.etiqueta || item.badge || '').trim().toUpperCase().slice(0, 22),
      hook2: String(item.gancho2 || item.hook2 || '').trim(),
      messages,
      reveal: String(item.revelacion || item.revelación || item.reveal || '').trim(),
      cta: String(item.cta || item.llamadoAccion || '').trim(),
      voiceover: String(item.vozEnOff || item.voiceover || item.vo || '').trim(),
      description: String(item.descripcion || item.descripción || item.description || '').trim(),
      hashtags: String(item.hashtags || '').trim(),
      pinnedComment: String(item.comentarioFijado || item.pinnedComment || '').trim(),
      coverText: String(item.textoPortada || item.coverText || '').trim(),
      pillar: String(item.pilar || item.pillar || '').trim().toLowerCase(),
      framework: String(item.formato || item.framework || item.format || '').trim(),
      format: String(item.formato || item.format || '').trim(),
      contentFormat: String(item.formatoAudiovisual || item.contentFormat || '').trim(),
      interaction: String(item.interaccion || item.interacción || item.interaction || '').trim(),
      visualStyle: String(item.estiloVisual || item.visualStyle || '').trim().toLowerCase(),
      suggestedTemplate: String(item.plantillaSugerida || item.suggestedTemplate || '').trim(),
      topic
    };

    const visualPlan = assignVisualPlan(base, idx, seed, { ksMode });
    const full = { ...base, ...visualPlan };
    full.score = evaluateScriptQuality(full);
    return full;
  })
    .filter(x => x.hook && x.reveal)
    .filter(x => !looksGeneric(x.hook) && !looksGeneric(x.reveal) && (!x.hook2 || !looksGeneric(x.hook2)));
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

// ─── Guiones locales (sin IA, estándar Agente Master) ───────────────────────
const NICHE_WORDS = {
  estetica: { thing: 'tu piel', service: 'un tratamiento', place: 'el gabinete', result: 'un resultado natural', keyword: 'TURNO' },
  gastronomia: { thing: 'tu próximo plato', service: 'una reserva', place: 'la cocina', result: 'una experiencia que querés repetir', keyword: 'MENÚ' },
  fitness: { thing: 'tu entrenamiento', service: 'una clase', place: 'el gimnasio', result: 'constancia real', keyword: 'PLAN' },
  inmobiliaria: { thing: 'tu próxima propiedad', service: 'una visita', place: 'cada propiedad', result: 'una decisión segura', keyword: 'VISITA' },
  moda: { thing: 'tu look', service: 'una asesoría', place: 'el showroom', result: 'un estilo propio', keyword: 'LOOK' },
  salud: { thing: 'tu bienestar', service: 'una consulta', place: 'el consultorio', result: 'atención clara y cuidada', keyword: 'CONSULTA' },
  servicios: { thing: 'tu trámite o proyecto', service: 'un asesoramiento', place: 'el estudio', result: 'orden y tranquilidad', keyword: 'ASESOR' },
  ecommerce: { thing: 'tu tienda online', service: 'tu pedido', place: 'el depósito', result: 'una compra simple', keyword: 'CATÁLOGO' },
  trading: { thing: 'tu operativa', service: 'tu plan de riesgo', place: 'tu bitácora', result: 'decisiones con criterio', keyword: 'PLAN' },
  ia: { thing: 'tu operación diaria', service: 'una automatización', place: 'tu flujo de trabajo', result: 'menos tareas repetitivas', keyword: 'FLUJO' },
  default: { thing: 'tu proyecto', service: 'una consulta', place: 'nuestro equipo', result: 'un avance concreto', keyword: 'INFO' }
};

const LOCAL_HOOKS = {
  error: w => `El error que arruina ${w.thing} sin que lo notes`,
  curiosidad: w => `Por esto casi nadie logra ${w.result} a la primera`,
  problema: w => `Si sentís que ${w.thing} no avanza, mirá esto`,
  pregunta: w => `¿Te pasa que ${w.thing} no queda como esperabas?`,
  mito: w => `Mito o verdad: lo que creés sobre ${w.thing}`,
  lista: w => `3 señales de que ${w.thing} necesita un cambio`,
  pov: () => 'POV: por fin encontraste a quien te entiende',
  contraintuitivo: w => `Hacer más no mejora ${w.thing}: hacé esto`,
  'antes-despues': w => `Así cambia ${w.thing} con un solo ajuste`,
  secreto: w => `Lo que nadie te dice antes de ${w.service}`,
  historia: () => 'Ayer nos preguntaron esto y vale la pena contarlo',
  comparacion: w => `¿Qué preferís para ${w.thing}: rápido o bien hecho?`,
  tutorial: w => `Cómo cuidar ${w.thing} en 3 pasos simples`,
  detras: w => `Lo que pasa en ${w.place} antes de que llegues`
};

const LOCAL_HOOK2 = {
  error: w => `La mayoría lo repite con ${w.thing} sin darse cuenta`,
  curiosidad: () => 'El motivo real es más simple de lo que parece',
  problema: () => 'Y no se resuelve haciendo lo mismo más rápido',
  pregunta: () => 'Quedate, porque la respuesta cambia el enfoque',
  mito: () => 'Spoiler: casi nadie acierta este punto',
  lista: w => `La señal número 2 es la que más frena ${w.thing}`,
  pov: w => `Esto cambió cómo trabajamos ${w.thing}`,
  contraintuitivo: () => 'Suena raro al principio, pero ordena todo',
  'antes-despues': w => `Mirá el giro que da ${w.thing} con método`,
  secreto: w => `Esto define el resultado de ${w.service}`,
  historia: () => 'Y la respuesta sirve para casi todos los casos',
  comparacion: () => 'La diferencia se nota más en el resultado',
  tutorial: w => `Tomate unos segundos para revisar ${w.thing}`,
  detras: w => `Cada detalle en ${w.place} tiene un porqué`
};

const LOCAL_CLOSES = {
  'palabra-clave': w => `Comentá "${w.keyword}" y te pasamos los detalles por mensaje.`,
  encuesta: () => '¿Te pasa? Respondé 1 si te pasa o 2 si no',
  guardar: () => 'Guardalo para tenerlo a mano cuando lo necesites.',
  etiquetar: () => 'Etiquetá a esa persona que tiene que ver esto.',
  opinion: () => '¿Estás de acuerdo? Te leemos en los comentarios.',
  completar: () => 'Completá la frase: "Lo que más me cuesta es…"',
  experiencia: () => '¿Te pasó alguna vez? Contanos abajo.',
  reto: () => 'Probalo esta semana y contanos cómo te fue.',
  dm: w => `Escribinos "${w.keyword}" por mensaje y te respondemos hoy.`,
  adivinar: () => '¿Cuál creés que pesa más? Te leemos en comentarios.'
};

const LOCAL_VALUE = [
  w => `La clave está en el proceso: cuidamos cada paso para lograr ${w.result}.`,
  () => 'Un ajuste pequeño y constante rinde más que improvisar un cambio grande.',
  () => 'Elegí criterio y calidad antes que apuro: se nota en el resultado final.',
  w => `Antes de decidir, preguntá cómo se trabaja ${w.service}; esa respuesta dice mucho.`,
  () => 'La diferencia la hacen los detalles de oficio que casi nadie revisa.',
  w => `En ${w.place} ordenamos cada etapa para que consigas ${w.result}.`,
  () => 'No hace falta complicarlo de más: hace falta ordenar lo importante.',
  w => `Lo que parece un detalle chico en ${w.thing} es lo que más pesa al final.`
];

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
    const messages = [
      `Paso 1: detectar qué frena ${w.thing}`,
      `Paso 2: aplicar criterio en ${w.place}`,
      `Objetivo: lograr ${w.result}`
    ];
    const voiceover = `${hook}. ${hook2}. ${messages.join('. ')}. ${value} ${close}`.replace(/[📩👇✅❌💾📤🚀]/g, '');
    const base = {
      hook,
      highlight: hook.split(/\s+/).slice(-3).join(' '),
      badge: m.pillar.label.toUpperCase(),
      hook2,
      messages,
      reveal,
      cta: close,
      voiceover,
      description: `${hook}\n\n${value} En ${name} te acompañamos en cada paso.\n\n${close}`,
      hashtags: `#${tagBase || 'marca'} #${topicId} #reels #consejos`,
      pinnedComment: `¿Querés que revisemos tu caso en ${name}? ${close}`,
      coverText: hook.split(/\s+/).slice(0, 4).join(' '),
      pillar: m.pillar.id,
      framework: m.framework.label,
      format: m.framework.label,
      contentFormat: m.contentFormat,
      interaction: m.interaction.label,
      topic: REEL_TOPICS[topicId] || topicId,
      topicId
    };
    const visualPlan = assignVisualPlan({ ...base, visualStyle: m.visualStyle }, i, seed);
    const full = { ...base, ...visualPlan };
    full.score = evaluateScriptQuality(full);
    return full;
  }).filter(x => !looksGeneric(x.hook) && !looksGeneric(x.reveal));
}
