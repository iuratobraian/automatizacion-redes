/**
 * carousel-prompt-agent.mjs — Agente IA dedicado que diseña en CADA generación:
 *  - Un ángulo y problemática frescos (sin reciclar temas ni los últimos títulos del cliente)
 *  - Frases únicas para cada placa (4 u 8) + caption + hashtags
 *  - El PROMPT FINAL COMPLETO de imagen armado específicamente para ChatGPT o Meta AI,
 *    con dirección visual distinta en cada corrida y anclas 2×2 blindadas para recorte limpio.
 *
 * Incluye memoria anti-repetición por cliente, control estricto de similitud y fallback
 * rotativo de emergencia (nunca vuelve a emitir las 3 frases fijas repetidas).
 */
import { callFreeLlmApi } from './llm-router.mjs';
import { pickEditorialArchetype, PROMPT_INJECTION_GUARD, buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { callStudioAiJson } from './karen-agency-vercel/api/_shared/studio-ks-bible.mjs';

const SPANISH_STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a', 'en',
  'con', 'sin', 'por', 'para', 'sobre', 'entre', 'que', 'quien', 'como', 'cuando', 'donde',
  'y', 'o', 'ni', 'pero', 'mas', 'si', 'no', 'es', 'son', 'fue', 'ser', 'esta', 'este',
  'estos', 'estas', 'ese', 'esa', 'esos', 'esas', 'tu', 'tus', 'su', 'sus', 'mi', 'mis',
  'te', 'se', 'me', 'nos', 'le', 'les', 'lo', 'muy', 'ya', 'todo', 'todos', 'toda', 'todas',
  'cada', 'solo', 'tan', 'hasta', 'desde', 'ante', 'tras', 'tus', 'vos', 'yo', 'ella'
]);

/** Frases históricas de plantilla fija que NUNCA deben volver a emitirse en producción. */
const BANNED_LEGACY_PATTERNS = [
  /80%\s*improvisa\.?\s*20%\s*ejecuta\s*con\s*plan/i,
  /^paso\s*\d+\s*:\s*cambi[aá]\s*esto\s*hoy$/i,
  /guardalo\s*antes\s*de\s*repetir\s*el\s*error/i,
  /regla\s*concreta\s*de\s+.+\s*para\s*resolver/i
];

export const NARRATIVE_ANGLES = [
  { id: 'myth_breaker', name: 'Mito que te hace perder', instruction: 'Desarmá una creencia popular del rubro con un argumento cotidiano y concreto.' },
  { id: 'silent_leak', name: 'Fuga silenciosa', instruction: 'Mostrá un pequeño gasto, hábito o error invisible que se acumula todas las semanas.' },
  { id: 'a_vs_b', name: 'Comparativa A vs B', instruction: 'Contrastá dos formas opuestas de resolver la misma situación: la amateur vs la profesional.' },
  { id: 'checklist_3', name: 'Filtro de 3 preguntas', instruction: 'Entregá una lista rápida de 3 chequeos concretos antes de tomar una decisión del rubro.' },
  { id: 'unpopular_truth', name: 'Verdad incómoda', instruction: 'Decí algo que la mayoría evita admitir en este nicho, con tono honesto y constructivo.' },
  { id: 'everyday_scene', name: 'Escena real cotidiana', instruction: 'Abrí con un momento exacto del día a día donde el lector se sienta identificado al instante.' },
  { id: 'before_after_mindset', name: 'Cambio de criterio', instruction: 'Compará cómo piensa alguien que recién arranca versus alguien con proceso claro.' },
  { id: 'costly_shortcut', name: 'El atajo caro', instruction: 'Explicá por qué buscar la salida rápida termina costando el doble en tiempo o dinero.' },
  { id: 'mini_audit', name: 'Auto-diagnóstico', instruction: 'Planteá señales claras para que el lector detecte si está cayendo en este problema hoy.' },
  { id: 'simple_rule', name: 'Una regla simple', instruction: 'Condensá todo el carrusel en una regla práctica fácil de recordar y aplicar mañana.' },
  { id: 'bad_question', name: 'Pregunta equivocada', instruction: 'Mostrá qué pregunta se suele hacer el público y cuál es la pregunta correcta que destraba todo.' },
  { id: 'hidden_tradeoff', name: 'Lo que nadie te avisa', instruction: 'Contá la letra chica o consecuencia inesperada de una práctica común del rubro.' }
];

export const CHATGPT_VISUAL_STYLES = [
  {
    id: 'warm_linen_serif',
    name: 'Lino Cálido Editorial',
    opening: 'Diseñá UNA imagen limpia con aire de revista impresa en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo lino marfil (#F5F1E8), tinta grafito (#1C1B19) y un acento terracota seco (#A6533B) solo en filetes y etiquetas.',
    typography: 'Titulares en serif clásica bien proporcionada y bajadas en sans-serif humanista ligera.',
    layout: 'Alineación izquierda estricta, etiqueta superior chica, línea horizontal fina y mucho respiro blanco.'
  },
  {
    id: 'matte_charcoal_sand',
    name: 'Carbón Mate & Arena',
    opening: 'Creá UNA sola lámina minimalista de alto impacto en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo carbón mate (#151517), texto principal blanco tiza (#F2F1EC) y acento arena suave (#D6BF97) puntual.',
    typography: 'Titular sans-serif grotesca firme con jerarquía marcada y subtítulo limpio de una o dos líneas.',
    layout: 'Composición equilibrada con numeración discreta arriba a la derecha y foco único en el centro-inferior.'
  },
  {
    id: 'editorial_forest_stone',
    name: 'Piedra & Verde Salvia',
    opening: 'Generá UNA pieza editorial serena y moderna en formato de CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo piedra claro (#EAEDE8), tipografía verde carbón (#16201B) y acento salvia profundo (#3A5F4B).',
    typography: 'Sans-serif geométrica sobria en titulares y texto de apoyo fino y despejado.',
    layout: 'Barra superior fina de acento, etiqueta en mayúsculas cortas y titular protagonizando la zona media.'
  },
  {
    id: 'monochrome_gallery',
    name: 'Galería Monocromo',
    opening: 'Armá UNA composición gráfica tipo afiche cultural en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Blanco galería (#FFFFFF) con bloques de contraste negro tinta (#101012) y gris medio (#66666B).',
    typography: 'Tipografía suiza pesada y ultra legible en titulares, contrastada con pie chico minimalista.',
    layout: 'Alternancia limpia de placas claras y oscuras con asimetría elegante y mucho espacio negativo.'
  },
  {
    id: 'midnight_copper',
    name: 'Azul Pizarra & Cobre',
    opening: 'Construí UNA infografía editorial sobria en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo azul pizarra profundo (#111B29), titulares blanco puro (#F6F7F9) y acento cobre apagado (#C48356).',
    typography: 'Titulares condensados firmes con excelente lectura móvil y bajada sans-serif aireada.',
    layout: 'Encabezado limpio con etiqueta + página, titular central y regla divisoria delgada antes del pie.'
  },
  {
    id: 'oat_note_journal',
    name: 'Cuaderno Avena & Tinta',
    opening: 'Elaborá UNA lámina con estética de cuaderno editorial cuidado en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo avena cálido (#ECE4D6), tinta marrón carbón (#24201B) y acento oliva grisáceo (#636B56).',
    typography: 'Serif editorial suave combinada con sans-serif clara para explicaciones breves.',
    layout: 'Estética íntima y confiable de nota destacada, margen generoso y una sola idea central por placa.'
  },
  {
    id: 'chalk_terracotta_split',
    name: 'Tiza & Banda Terracota',
    opening: 'Producí UNA pieza editorial de contraste limpio en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo tiza suave (#F7F5F0), banda superior fina en borgoña oscuro (#6E2E30) y texto principal negro mate (#1A1A1D).',
    typography: 'Sans-serif moderna de trazo firme y números destacados cuando corresponda.',
    layout: 'Banda superior discreta con categoría y página, resto de la placa súper despejada para el titular.'
  },
  {
    id: 'smoke_photo_editorial',
    name: 'Editorial Humo Oscuro',
    opening: 'Generá UNA lámina de estética documental sobria en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo grafito degradado muy tenue (#1B1D21 a #0F1013), texto marfil claro (#F7F6F2) y acento plata cálida (#BEB7A6).',
    typography: 'Titular sans-serif de peso medio-alto sobre tercio inferior despejado y etiqueta espaciada arriba.',
    layout: 'Sensación atmosférica minimalista sin recargar, fondo sutil desenfocado y lectura impecable.'
  }
];

function str(v, max = 300) {
  return v == null || typeof v === 'object' ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanMultiline(v, max = 3500) {
  if (v == null) return '';
  if (typeof v === 'object') {
    const inner = v.prompt || v.gridPrompt || v.text || '';
    return typeof inner === 'string' ? cleanMultiline(inner, max) : '';
  }
  return String(v)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function stripProviderPrefix(title = '') {
  return String(title || '')
    .replace(/^(chatgpt|meta\s*ai|meta)\s*[·:\-–—]\s*/i, '')
    .replace(/^\[\d{1,2}\/\d{1,2}\]\s*/i, '')
    .trim();
}

export function normalizeForComparison(text = '') {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stemEs(word = '') {
  const w = String(word || '');
  if (w.length <= 4) return w;
  return w
    .replace(/(?:mente|acion|icion|ando|iendo|arse|erse|irse|arte|erte|irte|arlo|erlo|irlo|amos|emos|imos|aron|eron)$/i, '')
    .replace(/(?:es|s|o|a|e|r)$/i, '')
    .slice(0, 6);
}

function significantTokens(text = '') {
  const norm = normalizeForComparison(text);
  if (!norm) return new Set();
  return new Set(
    norm
      .split(' ')
      .filter(w => w.length >= 3 && !SPANISH_STOPWORDS.has(w))
      .map(stemEs)
      .filter(Boolean)
  );
}

export function isBannedLegacyPhrase(text = '') {
  const clean = str(text, 240);
  if (!clean) return false;
  return BANNED_LEGACY_PATTERNS.some(re => re.test(clean));
}

export function isTooSimilarText(candidate = '', historyList = [], { threshold = 0.56 } = {}) {
  const candNorm = normalizeForComparison(candidate);
  if (!candNorm || candNorm.length < 4) return false;
  if (isBannedLegacyPhrase(candidate)) return true;

  const candTokens = significantTokens(candidate);
  for (const rawItem of Array.isArray(historyList) ? historyList : []) {
    const itemNorm = normalizeForComparison(rawItem);
    if (!itemNorm || itemNorm.length < 4) continue;
    if (candNorm === itemNorm) return true;
    const minLen = Math.min(candNorm.length, itemNorm.length);
    if (minLen >= 22 && (candNorm.includes(itemNorm.slice(0, 22)) || itemNorm.includes(candNorm.slice(0, 22)))) {
      return true;
    }
    if (candTokens.size >= 2) {
      const itemTokens = significantTokens(rawItem);
      if (itemTokens.size >= 2) {
        let overlap = 0;
        for (const t of candTokens) {
          if (itemTokens.has(t)) overlap++;
        }
        const minTokens = Math.min(candTokens.size, itemTokens.size);
        const union = candTokens.size + itemTokens.size - overlap;
        if (union > 0 && overlap / union >= threshold) return true;
        if (threshold <= 0.65 && minTokens >= 3 && overlap / minTokens >= 0.65) return true;
      }
    }
  }
  return false;
}

function dedupeKeepOrder(list = [], limit = 30) {
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const clean = str(raw, 180);
    const key = normalizeForComparison(clean);
    if (!clean || !key || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Extrae toda la memoria reciente del cliente (posts ordenados del más nuevo al más viejo,
 * subidas recientes cgpt_/meta_ y memoria persistida carouselPromptMemory).
 */
export function extractClientCarouselHistory(client = {}) {
  const cfg = client?.autoContentConfig && typeof client.autoContentConfig === 'object'
    ? client.autoContentConfig
    : {};
  const mem = cfg.carouselPromptMemory && typeof cfg.carouselPromptMemory === 'object'
    ? cfg.carouselPromptMemory
    : {};

  const posts = Array.isArray(client?.posts) ? [...client.posts] : [];
  const carousels = posts
    .filter(p => p && (p.type === 'carousel' || /^(cgpt|meta)/i.test(String(p.carouselSource || p.groupId || ''))))
    .sort((a, b) => String(b.createdAt || b.publishedAt || b.scheduledAt || '').localeCompare(String(a.createdAt || a.publishedAt || a.scheduledAt || '')));

  const uploads = Array.isArray(client?.uploads) ? client.uploads : [];
  // Primero lo que ya existe (carruseles y carpetas de ChatGPT/Meta AI aún sin armar), después la memoria guardada:
  // con la memoria adelante y el tope de temas, los carruseles reales quedaban afuera y se repetía el tema
  // (29-dic: "No usar stop loss" salió por ChatGPT y por Meta AI con el mismo texto).
  const aiFolderTopics = [...new Map(uploads
    .filter(u => u && /^(cgpt_|meta_)/i.test(String(u.groupId || '')) && u.groupName)
    .map(u => [u.groupId, stripProviderPrefix(u.groupName)])).values()].slice(-20).reverse();
  const rawTopics = [
    ...carousels.slice(0, 20).map(p => stripProviderPrefix(p.title || '')),
    ...aiFolderTopics,
    ...(Array.isArray(mem.topics) ? mem.topics : [])
  ];

  const rawPhrases = [
    ...(Array.isArray(mem.phrases) ? mem.phrases : []),
    ...carousels.slice(0, 16).flatMap(p =>
      Array.isArray(p.carouselSlides)
        ? p.carouselSlides.map(s => stripProviderPrefix(s?.headline || ''))
        : []
    )
  ];

  const aiUploads = uploads
    .filter(u => u && /^(cgpt_|meta_)/i.test(String(u.groupId || '')))
    .slice(0, 48);
  for (const u of aiUploads) {
    const cleaned = stripProviderPrefix(u.notes || '');
    if (cleaned.length >= 6 && !isBannedLegacyPhrase(cleaned)) {
      rawPhrases.push(cleaned);
    }
  }

  return {
    avoidTopics: dedupeKeepOrder(rawTopics.filter(t => !isBannedLegacyPhrase(t)), 60),
    avoidPhrases: dedupeKeepOrder(rawPhrases.filter(p => p.length >= 6 && !isBannedLegacyPhrase(p)), 50),
    avoidStyles: dedupeKeepOrder([
      ...(Array.isArray(mem.styles) ? mem.styles : []),
      ...(Array.isArray(cfg.recentMetaCarouselModels) ? cfg.recentMetaCarouselModels : [])
    ], 12),
    avoidAngles: dedupeKeepOrder(Array.isArray(mem.angles) ? mem.angles : [], 8),
    avoidOpenings: dedupeKeepOrder(Array.isArray(mem.visualOpenings) ? mem.visualOpenings : [], 12),
    recentArchetypes: Array.isArray(cfg.recentAiArchetypes)
      ? cfg.recentAiArchetypes.map(x => str(x, 60)).filter(Boolean)
      : [],
    recentMetaModels: Array.isArray(cfg.recentMetaCarouselModels)
      ? cfg.recentMetaCarouselModels.map(x => str(x, 60)).filter(Boolean)
      : []
  };
}

/**
 * Actualiza el registro persistido de memoria de prompts/frases en autoContentConfig.
 */
export function recordCarouselPromptMemory(cfg = {}, entry = {}) {
  const safeCfg = cfg && typeof cfg === 'object' ? cfg : {};
  const prev = safeCfg.carouselPromptMemory && typeof safeCfg.carouselPromptMemory === 'object'
    ? safeCfg.carouselPromptMemory
    : {};
  const nextTopics = dedupeKeepOrder([
    stripProviderPrefix(entry.topic || ''),
    ...(Array.isArray(prev.topics) ? prev.topics : [])
  ], 30);
  const slidePhrases = (Array.isArray(entry.slides) ? entry.slides : [])
    .map(s => stripProviderPrefix(s?.headline || s || ''))
    .filter(p => p.length >= 6 && !isBannedLegacyPhrase(p));
  const nextPhrases = dedupeKeepOrder([
    ...slidePhrases,
    ...(Array.isArray(prev.phrases) ? prev.phrases : [])
  ], 80);
  const nextStyles = dedupeKeepOrder([
    entry.styleName || entry.modelId || '',
    ...(Array.isArray(prev.styles) ? prev.styles : [])
  ], 16);
  const nextAngles = dedupeKeepOrder([
    entry.angle || '',
    ...(Array.isArray(prev.angles) ? prev.angles : [])
  ], 10);
  const nextOpenings = dedupeKeepOrder([
    entry.visualOpening || '',
    ...(Array.isArray(prev.visualOpenings) ? prev.visualOpenings : [])
  ], 16);

  return {
    topics: nextTopics,
    phrases: nextPhrases,
    styles: nextStyles,
    angles: nextAngles,
    visualOpenings: nextOpenings,
    lastProvider: str(entry.provider || '', 20),
    lastEngine: str(entry.engine || '', 60),
    lastGeneratedAt: new Date().toISOString()
  };
}

export function pickNarrativeAngle(avoidAngles = [], rng = Math.random) {
  const blocked = new Set((Array.isArray(avoidAngles) ? avoidAngles : []).map(a => normalizeForComparison(a)));
  const fresh = NARRATIVE_ANGLES.filter(a => !blocked.has(normalizeForComparison(a.id)) && !blocked.has(normalizeForComparison(a.name)));
  const pool = fresh.length ? fresh : NARRATIVE_ANGLES;
  return pool[Math.floor(rng() * pool.length)] || NARRATIVE_ANGLES[0];
}

export function pickChatgptVisualStyle(avoidStyles = [], rng = Math.random) {
  const blocked = new Set((Array.isArray(avoidStyles) ? avoidStyles : []).map(s => normalizeForComparison(s)));
  const fresh = CHATGPT_VISUAL_STYLES.filter(s => !blocked.has(normalizeForComparison(s.id)) && !blocked.has(normalizeForComparison(s.name)));
  const pool = fresh.length ? fresh : CHATGPT_VISUAL_STYLES;
  return pool[Math.floor(rng() * pool.length)] || CHATGPT_VISUAL_STYLES[0];
}

/**
 * Garantiza que un prompt armado por IA conserve TODAS las anclas críticas 2×2
 * (necesarias para que `carousel-grid-splitter.mjs` corte en 4 placas 1080×1350 exactas)
 * y el texto exacto de cada placa, sin destruir la creatividad ni la redacción única de la IA.
 */
export function validateAndAnchorImagePrompt(rawPrompt = '', {
  sheetIndex = 1,
  totalSheets = 1,
  totalSlides = 4,
  slides = [],
  businessName = '',
  handle = '',
  niche = '',
  archetype = null,
  modelName = ''
} = {}) {
  const labels = ['ARRIBA-IZQUIERDA', 'ARRIBA-DERECHA', 'ABAJO-IZQUIERDA', 'ABAJO-DERECHA'];
  const pad2 = n => String(n).padStart(2, '0');
  const startNum = (sheetIndex - 1) * 4 + 1;
  const slice = (Array.isArray(slides) ? slides : []).slice(0, 4);
  let prompt = String(rawPrompt || '').trim();

  const missingHeader = [];
  if (!/2\s*[×x]\s*2/i.test(prompt) || !/CUADR[IÍ]CULA\s+EXACTA\s+DE\s+2[×x]2/i.test(prompt)) {
    missingHeader.push('FORMATO OBLIGATORIO: Generá UNA sola imagen en CUADRÍCULA EXACTA DE 2×2 (2 columnas × 2 filas = 4 placas verticales 4:5 del mismo tamaño exacto, separadas únicamente por una línea fina en cruz +).');
  }
  if (!/imagen/i.test(prompt.slice(0, 120))) {
    missingHeader.push('Generá UNA imagen editorial en alta resolución para carrusel de Instagram.');
  }

  const missingRules = [];
  if (!/12\s*%/i.test(prompt)) {
    missingRules.push('MARGEN DE SEGURIDAD: Dejá al menos 12% de margen vacío limpio en los 4 lados de cada una de las 4 placas.');
  }
  if (sheetIndex > 1 && !new RegExp(`hoja\\s*${sheetIndex}\\s*/\\s*${totalSheets}`, 'i').test(prompt)) {
    missingRules.push(`CONTINUIDAD: Esta es la hoja ${sheetIndex}/${totalSheets}. Mantené exactamente el mismo estilo visual, paleta${modelName ? ` ("${modelName}")` : ''} y tipografías que la hoja anterior.`);
  }
  if (!/ne[oó]n|cyberpunk|3d/i.test(prompt)) {
    missingRules.push('PROHIBIDO: luces neón, brillos cyan/magenta/violeta, estética cyberpunk, íconos 3D flotando, marcas de agua ni texto en inglés.');
  }

  const missingPanels = [];
  let needPanelsBlock = false;
  for (let idx = 0; idx < slice.length; idx++) {
    const s = slice[idx] || {};
    const absNum = startNum + idx;
    const pageTag = `${pad2(absNum)}/${pad2(totalSlides)}`;
    const headline = str(s.headline, 95);
    const hasLabel = prompt.includes(labels[idx]);
    const hasPage = prompt.includes(pageTag);
    const hasHeadline = !headline || normalizeForComparison(prompt).includes(normalizeForComparison(headline).slice(0, 26));
    if (!hasLabel || !hasPage || !hasHeadline) {
      needPanelsBlock = true;
    }
    const kicker = str(s.kicker, 40).toUpperCase();
    const subline = str(s.subline, 130);
    const extra = absNum === 1
      ? 'Incluir texto pequeño "Deslizá →" abajo.'
      : absNum === totalSlides
        ? 'Destacar la pregunta final para que comenten.'
        : '';
    missingPanels.push([
      `PANEL ${idx + 1} (${labels[idx]} · página ${pageTag}):`,
      kicker ? `  - Etiqueta chica superior: "${kicker}"` : '',
      `  - Titular PRINCIPAL GRANDE y muy legible: "${headline}"`,
      subline ? `  - Bajada / texto corto: "${subline}"` : '',
      extra ? `  - Detalle: ${extra}` : ''
    ].filter(Boolean).join('\n'));
  }

  if (slice.some((_, idx) => startNum + idx === 1) && !/desliz[aá]/i.test(prompt)) {
    missingRules.push('PORTADA (01/' + pad2(totalSlides) + '): incluir texto pequeño "Deslizá →" abajo.');
  }

  const brandLine = businessName || handle || niche || 'Marca';
  if (brandLine && !normalizeForComparison(prompt).includes(normalizeForComparison(brandLine))) {
    missingRules.push(`Identidad de la cuenta (NO imprimir las palabras "MARCA" ni "RUBRO"): ${brandLine}${handle && businessName !== handle ? ` (${handle})` : ''}.`);
  }
  if (!/ARRIBA-IZQUIERDA.*PROHIBIDO|NUNCA imprimas etiquetas/i.test(prompt)) {
    missingRules.push('ANTI-FALLOS: PROHIBIDO imprimir "ARRIBA-IZQUIERDA", "ARRIBA-DERECHA", "ABAJO-IZQUIERDA", "ABAJO-DERECHA", "RUBRO:", "NICHO:", "MARCA:", ni repetir "Deslizá →" dos veces, ni usar usuarios viejos (ej: "@tsshare"), ni cortar palabras, ni mezclar inglés/portugués.');
  }

  const blocks = [];
  if (missingHeader.length) blocks.push(missingHeader.join('\n'));
  if (prompt) blocks.push(prompt);
  if (missingRules.length) blocks.push(missingRules.join('\n'));
  if (needPanelsBlock && missingPanels.length) {
    blocks.push(missingPanels.join('\n\n'));
  }
  return blocks.join('\n\n').trim();
}

function compactDossierSummary(client = {}) {
  const d = client?.nicheDossier;
  if (!d || typeof d !== 'object') return '';
  const bits = [];
  if (Array.isArray(d.painPoints) && d.painPoints.length) bits.push(`Dolores: ${d.painPoints.slice(0, 3).join(' | ')}`);
  if (Array.isArray(d.commonMistakes) && d.commonMistakes.length) bits.push(`Errores comunes: ${d.commonMistakes.slice(0, 2).join(' | ')}`);
  if (Array.isArray(d.industryMyths) && d.industryMyths.length) bits.push(`Mitos: ${d.industryMyths.slice(0, 2).join(' | ')}`);
  if (Array.isArray(d.voiceAndLimits?.neverSay) && d.voiceAndLimits.neverSay.length) bits.push(`Nunca decir: ${d.voiceAndLimits.neverSay.slice(0, 3).join(' | ')}`);
  return bits.join('\n').slice(0, 500);
}

/**
 * Fallback de emergencia variado (SOLO si absolutamente todas las IAs están caídas).
 * Rota 6 estructuras editoriales distintas y evita las 3 frases viejas repetidas.
 */
function buildEmergencyVariedSlides({ totalSlides, niche, businessName, problemObj, angle, avoidPhrases = [] }) {
  const shortTopic = str(problemObj.problem, 64);
  const why = str(problemObj.whyItHurts || `Te cuesta tiempo y resultados reales en ${niche}.`, 110);
  const q = str(problemObj.interactionQuestion || `¿Qué parte de ${niche} te está frenando hoy?`, 110);
  const debate = str(problemObj.debateAngle || 'improvisar vs tener criterio claro', 80);

  const templates = [
    () => [
      { kicker: niche.slice(0, 18).toUpperCase(), headline: shortTopic, subline: `Lo que casi nadie frena a tiempo en ${niche}.` },
      { kicker: 'POR QUÉ PASA', headline: 'El costo invisible que nadie mide', subline: why },
      { kicker: 'EL CAMBIO', headline: 'Definí una regla antes de actuar', subline: `En ${businessName} priorizamos: ${debate}.` },
      { kicker: 'DEBATE', headline: '¿Te pasó esto esta semana?', subline: q }
    ],
    () => [
      { kicker: 'VERDAD DIRECTA', headline: shortTopic, subline: 'No es falta de ganas: es falta de filtro.' },
      { kicker: 'DIAGNÓSTICO', headline: 'La señal que avisa tarde', subline: why },
      { kicker: 'CRITERIO REAL', headline: 'Revisá tres datos antes de decidir', subline: `Menos apuro y más claridad en ${niche}.` },
      { kicker: 'TU TURNO', headline: '¿Qué cambiarías primero hoy?', subline: q }
    ],
    () => [
      { kicker: 'ERROR CARO', headline: shortTopic, subline: `Una trampa habitual en ${niche}.` },
      { kicker: 'IMPACTO REAL', headline: 'Así se escapa tu avance diario', subline: why },
      { kicker: 'SOLUCIÓN CLARA', headline: 'Separar emoción de decisión', subline: `Aplicá un paso concreto hoy en lugar de ${debate}.` },
      { kicker: 'CONVERSACIÓN', headline: '¿De qué lado estás hoy?', subline: q }
    ],
    () => [
      { kicker: 'FILTRO RÁPIDO', headline: shortTopic, subline: `Lo aprendemos todos a los golpes en ${niche}.` },
      { kicker: 'MITO COMÚN', headline: 'Más esfuerzo no corrige mal rumbo', subline: why },
      { kicker: 'AJUSTE SIMPLE', headline: 'Medí una sola cosa esta semana', subline: `Sin complicarte: enfocate en ${debate}.` },
      { kicker: 'CHARLA REAL', headline: 'Contame cómo lo resolvés vos', subline: q }
    ],
    () => [
      { kicker: 'SIN HUMO', headline: shortTopic, subline: 'Hablemos claro de lo que sí mueve la aguja.' },
      { kicker: 'EL DESGASTE', headline: 'Repetir el mismo tropiezo agota', subline: why },
      { kicker: 'MÉTODO SIMPLE', headline: 'Escribí tu criterio antes de empezar', subline: `En ${businessName} lo bajamos a pasos concretos.` },
      { kicker: 'CIERRE', headline: '¿Cuál es tu regla innegociable?', subline: q }
    ],
    () => [
      { kicker: 'AUTO-CHECK', headline: shortTopic, subline: `Si te pasa seguido, mirá estas claves de ${niche}.` },
      { kicker: 'LO OCULTO', headline: 'Parece chico hoy, pesa al mes', subline: why },
      { kicker: 'ACCIONABLE', headline: 'Frená cinco minutos y ordená', subline: `Cambiar ${debate} te ahorra dolores de cabeza.` },
      { kicker: 'OPINIÓN', headline: '¿Te sentís identificado?', subline: q }
    ]
  ];

  // Elegir primera plantilla cuyos titulares intermedios no estén en avoidPhrases
  let pickedBase = null;
  for (let offset = 0; offset < templates.length; offset++) {
    const idx = (Math.floor(Math.random() * templates.length) + offset) % templates.length;
    const candidate = templates[idx]();
    if (!candidate.slice(1).some(s => isTooSimilarText(s.headline, avoidPhrases, { threshold: 0.72 }))) {
      pickedBase = candidate;
      break;
    }
  }
  const base = pickedBase || templates[Math.floor(Math.random() * templates.length)]();
  const slides = [];
  for (let i = 0; i < totalSlides; i++) {
    if (i < base.length && i < totalSlides - 1) {
      slides.push({ slide: i + 1, ...base[i] });
    } else if (i === totalSlides - 1) {
      const last = base[base.length - 1];
      slides.push({ slide: i + 1, ...last });
    } else {
      slides.push({
        slide: i + 1,
        kicker: `DETALLE ${i}`,
        headline: `${angle.name}: parte ${i}`,
        subline: `Un ajuste puntual más para aplicar en ${niche}.`
      });
    }
  }
  return slides;
}

function buildStaticPromptFallback({
  sheetIndex,
  totalSheets,
  totalSlides,
  slides,
  businessName,
  handle,
  niche,
  archetype,
  visualStyle,
  provider
}) {
  const labels = ['ARRIBA-IZQUIERDA', 'ARRIBA-DERECHA', 'ABAJO-IZQUIERDA', 'ABAJO-DERECHA'];
  const pad2 = n => String(n).padStart(2, '0');
  const startNum = (sheetIndex - 1) * 4 + 1;
  const panels = slides.slice(0, 4).map((s, idx) => {
    const absNum = startNum + idx;
    const isCover = absNum === 1;
    const isLast = absNum === totalSlides;
    const kicker = str(s.kicker, 40).toUpperCase();
    const headline = str(s.headline, 95);
    const subline = str(s.subline, 130);
    const extra = isCover ? 'Incluir texto pequeño "Deslizá →" abajo.' : isLast ? 'Destacar la pregunta final para que comenten.' : '';
    return [
      `PANEL ${idx + 1} (${labels[idx]} · página ${pad2(absNum)}/${pad2(totalSlides)}):`,
      kicker ? `  - Etiqueta chica superior: "${kicker}"` : '',
      `  - Titular PRINCIPAL GRANDE y muy legible: "${headline}"`,
      subline ? `  - Bajada / texto corto: "${subline}"` : '',
      extra ? `  - Detalle: ${extra}` : ''
    ].filter(Boolean).join('\n');
  }).join('\n\n');

  const opening = visualStyle?.opening || 'Generá UNA sola imagen en alta resolución diseñada como una CUADRÍCULA EXACTA DE 2×2';
  const brandLine = businessName || handle || niche || 'Marca';
  const handleSuffix = handle && businessName && businessName !== handle ? ` (${handle})` : '';
  return [
    `${opening} (2 columnas × 2 filas = 4 placas verticales independientes 4:5 para carrusel de Instagram, todas del mismo tamaño exacto).`,
    `ESTILO (${provider === 'meta' ? 'META AI' : 'CHATGPT'} · ${visualStyle?.name || archetype.name}): ${archetype.visualDirection}`,
    visualStyle?.palette ? `PALETA: ${visualStyle.palette}` : 'PALETA OBLIGATORIA: Sobria y minimalista, máximo 2 a 3 colores apagados.',
    visualStyle?.typography ? `TIPOGRAFÍA: ${visualStyle.typography}` : '',
    visualStyle?.layout ? `COMPOSICIÓN: ${visualStyle.layout}` : '',
    `ESTRICTAMENTE PROHIBIDO: luces neón, resplandores cyan/magenta/violeta/fucsia, estética cyberpunk, íconos 3D flotando, signos de pregunta brillantes, bordes luminosos, abanicos de billetes, sobrecarga visual.`,
    `REGLAS ANTI-FALLOS: PROHIBIDO imprimir instrucciones o etiquetas internas ("ARRIBA-IZQUIERDA", "ARRIBA-DERECHA", "PANEL", "RUBRO:", "NICHO:", "MARCA:", ni el rubro suelto como "personal"). Usá EXACTAMENTE "${brandLine}"${handle ? ` y "${handle}"` : ''} (nunca usuarios viejos/abreviados como "@tsshare"). 100% español perfecto (cero inglés/portugués como "six" o "qual", cero faltas como "TRAPA", cero palabras cortadas como "resultad"). "Deslizá →" UNA SOLA VEZ solo en la portada. La portada nunca empieza con "SEÑAL 1".`,
    `MARGEN DE SEGURIDAD: Dejá al menos 12% de margen vacío limpio en los 4 lados de CADA una de las 4 placas para que ningún titular ni pie quede cortado.`,
    `Identidad visual (solo referencia interna, no imprimir "MARCA" ni "NICHO"): ${brandLine}${handleSuffix} — tema: ${niche}.`,
    sheetIndex > 1
      ? `CONTINUIDAD: Esta es la hoja ${sheetIndex}/${totalSheets}. Mantené EXACTAMENTE el mismo estilo visual, paleta y tipografías que la hoja anterior.`
      : `JERARQUÍA: Tipografía limpia en español perfecto, sin errores ortográficos, mucho espacio negativo (aire) y una sola idea protagonista por placa.`,
    `SEPARACIÓN LIMPIA: Las 4 placas están separadas únicamente por una línea divisoria recta muy fina y uniforme en cruz (+ en el centro).`,
    `NO agregues marcas de agua, NO pongas texto en inglés, NO inventes párrafos largos adicionales.`,
    '',
    panels
  ].filter(Boolean).join('\n');
}

function extractSheetPromptsList(parsed = {}) {
  if (Array.isArray(parsed?.sheetPrompts) && parsed.sheetPrompts.length) return parsed.sheetPrompts;
  if (Array.isArray(parsed?.imagePrompts) && parsed.imagePrompts.length) return parsed.imagePrompts;
  if (typeof parsed?.imagePrompt === 'string' && parsed.imagePrompt.trim()) return [parsed.imagePrompt];
  if (typeof parsed?.prompt === 'string' && parsed.prompt.trim().length >= 120) return [parsed.prompt];
  return [];
}

function validateCandidatePlan(parsed, { totalSlides, sheetCount = 1, requireSheetPrompts = false, avoidTopics, avoidPhrases, avoidOpenings, rejected = [] }) {
  if (!parsed || typeof parsed !== 'object') return { ok: false, reason: 'JSON inválido' };
  const rawSlides = Array.isArray(parsed.slides) ? parsed.slides : [];
  if (rawSlides.length < Math.min(4, totalSlides)) return { ok: false, reason: 'pocas placas' };

  const topic = str(parsed.topic, 80);
  if (!topic || topic.length < 4 || isBannedLegacyPhrase(topic)) {
    return { ok: false, reason: 'tema vacío o prohibido' };
  }
  const allAvoidTopics = [...avoidTopics, ...rejected];
  if (isTooSimilarText(topic, allAvoidTopics, { threshold: 0.6 })) {
    return { ok: false, reason: `tema repetido: "${topic}"` };
  }

  const seenInternal = [];
  for (let i = 0; i < totalSlides; i++) {
    const s = rawSlides[i];
    const headline = str(s?.headline, 95);
    if (!headline || headline.length < 4) return { ok: false, reason: `titular vacío en placa ${i + 1}` };
    if (isBannedLegacyPhrase(headline)) return { ok: false, reason: `frase vieja prohibida: "${headline}"` };
    if (isTooSimilarText(headline, avoidPhrases, { threshold: 0.62 })) {
      return { ok: false, reason: `titular ya usado antes: "${headline}"` };
    }
    if (seenInternal.length && isTooSimilarText(headline, seenInternal, { threshold: 0.78 })) {
      return { ok: false, reason: `titular repetido dentro del carrusel: "${headline}"` };
    }
    seenInternal.push(headline);
  }

  const sheetPrompts = extractSheetPromptsList(parsed);
  if (requireSheetPrompts) {
    if (sheetPrompts.length < sheetCount || sheetPrompts.slice(0, sheetCount).some(p => cleanMultiline(p, 3500).length < 120)) {
      return { ok: false, reason: 'faltó el prompt completo de imagen armado por la IA' };
    }
  }
  if (sheetPrompts.length && avoidOpenings.length) {
    const openingSnippet = str(cleanMultiline(sheetPrompts[0], 200), 110);
    if (openingSnippet && isTooSimilarText(openingSnippet, avoidOpenings, { threshold: 0.85 })) {
      return { ok: false, reason: 'apertura de prompt visual repetida' };
    }
  }

  return { ok: true };
}

/**
 * Agente IA principal: en CADA generación escribe frases completamente nuevas +
 * el prompt final armado para ChatGPT o Meta AI, con validación anti-repetición
 * y reintento automático con otro modelo si detecta repetición o falla.
 */
export async function generateCarouselPackageWithAgent({
  client = {},
  provider = 'chatgpt',
  problems = [],
  sheets = 1,
  slideCount,
  archetype = '',
  modelId = '',
  modelName = '',
  modelVisual = null,
  excludeModels = [],
  avoidTopics = [],
  avoidPhrases = [],
  avoidStyles = [],
  avoidAngles = [],
  avoidOpenings = [],
  avoidArchetypes = [],
  llmFn = null,
  fetchImpl = fetch,
  apiKey
} = {}) {
  const normProvider = String(provider || 'chatgpt').toLowerCase() === 'meta' ? 'meta' : 'chatgpt';
  const sheetCount = Math.max(1, Math.min(2, Number(sheets) || (Number(slideCount) >= 7 ? 2 : 1)));
  const totalSlides = sheetCount * 4;
  const businessName = str(client.businessName || client.name || client.igHandle || 'Marca', 80);
  const rawHandle = str(client.igHandle || '', 60).replace(/^@/, '');
  const handle = rawHandle ? `@${rawHandle}` : '';
  const niche = str(client.niche || 'emprendimiento', 100);
  const brandTone = str(client.tone || client.brandTone || 'directo, humano y con criterio', 120);

  const hist = extractClientCarouselHistory(client);
  const finalAvoidTopics = dedupeKeepOrder([...(avoidTopics || []), ...hist.avoidTopics], 60);
  const finalAvoidPhrases = dedupeKeepOrder([...(avoidPhrases || []), ...hist.avoidPhrases], 50);
  const finalAvoidStyles = dedupeKeepOrder([...(avoidStyles || []), ...hist.avoidStyles, ...(excludeModels || [])], 14);
  const finalAvoidAngles = dedupeKeepOrder([...(avoidAngles || []), ...hist.avoidAngles], 10);
  const finalAvoidOpenings = dedupeKeepOrder([...(avoidOpenings || []), ...hist.avoidOpenings], 12);
  const finalAvoidArch = dedupeKeepOrder([...(avoidArchetypes || []), ...hist.recentArchetypes], 6);

  const chosenArch = pickEditorialArchetype(niche, archetype, { exclude: finalAvoidArch });
  const chosenAngle = pickNarrativeAngle(finalAvoidAngles);
  const visualSeed = modelVisual && typeof modelVisual === 'object'
    ? modelVisual
    : (normProvider === 'chatgpt' ? pickChatgptVisualStyle(finalAvoidStyles) : null);

  const problemList = (Array.isArray(problems) ? problems : [])
    .map(p => ({
      problem: str(p?.problem || p, 180),
      whyItHurts: str(p?.whyItHurts, 180),
      debateAngle: str(p?.debateAngle, 160),
      interactionQuestion: str(p?.interactionQuestion, 160)
    }))
    .filter(p => p.problem.length >= 6);

  const freshProblems = problemList.filter(p => !isTooSimilarText(p.problem, finalAvoidTopics, { threshold: 0.55 }));
  const allProblemsExhausted = problemList.length > 0 && freshProblems.length === 0;
  const candidateProblems = freshProblems.length ? freshProblems : [];
  const pickedProblem = candidateProblems.length
    ? candidateProblems[Math.floor(Math.random() * candidateProblems.length)]
    : {
        problem: `Inventá un problema COTIDIANO y TOTALMENTE NUEVO del rubro ${niche} que no se parezca a ninguno de la lista prohibida`,
        whyItHurts: 'Mostrá una consecuencia real y concreta sin clichés ni exageraciones.',
        debateAngle: chosenAngle.name,
        interactionQuestion: `Hacé una pregunta real y específica de ${niche} para disparar comentarios.`
      };

  const dossierHint = compactDossierSummary(client);
  const rejectedReasons = [];
  const useCustomLlm = typeof llmFn === 'function';

  const makePrompts = (extraRejected = []) => {
    const blockedTopics = dedupeKeepOrder([...finalAvoidTopics, ...extraRejected], 26);
    const blockedPhrases = finalAvoidPhrases.slice(0, 24);
    const visualLine = visualSeed
      ? `ESTILO BASE SUGERIDO (personalizalo y variá redacción): ${visualSeed.name} — Paleta: ${visualSeed.palette || ''} | Tipografía: ${visualSeed.typography || ''} | Composición: ${visualSeed.layout || ''}`
      : `ESTILO VISUAL: Inventá una estética editorial minimalista NUEVA para ${normProvider === 'meta' ? 'Meta AI' : 'ChatGPT'} (máx 2-3 tonos sobrios, cero neón, distinta a las anteriores).`;

    const systemPrompt = buildTrainedSystemPrompt('prompt_architect', {
      niche,
      client,
      extraRules: [
        `Sos el Agente Director Creativo y Armador de Prompts de Studio KS Marketing para ${normProvider === 'meta' ? 'Meta AI (meta.ai)' : 'ChatGPT (chatgpt.com)'}.`,
        `Tu trabajo en CADA corrida es crear un carrusel 100% ORIGINAL desde cero: tema fresco, frases únicas para las ${totalSlides} placas, caption y el PROMPT FINAL COMPLETO de imagen listo para pegar en ${normProvider === 'meta' ? 'Meta AI' : 'ChatGPT'}.`,
        `REGLAS OBLIGATORIAS:`,
        `- Español rioplatense natural, directo y humano (vos). Cero saludos corporativos, cero humo motivacional, cero cifras o estudios inventados.`,
        `- PROHIBIDO repetir frases genéricas como "80% improvisa. 20% ejecuta con plan.", "Paso 2: cambiá esto hoy", "Guardalo antes de repetir el error" o títulos vagos.`,
        `- Cada una de las ${totalSlides} placas debe tener titular distinto (máx 8 palabras), kicker real (1-2 palabras en español) y bajada concreta (máx 15 palabras).`,
        `- En "sheetPrompts" escribí EXACTAMENTE ${sheetCount} prompt(s) completo(s) en español para generar una imagen en "CUADRÍCULA EXACTA DE 2×2" (4 placas 4:5 iguales separadas por una línea fina en cruz +). Redactá cada prompt de forma distinta y creativa, incluyendo: estilo visual, paleta hex concreta, tipografía, composición, 12% de margen seguro en los 4 bordes, cero neón/3D/inglés/marcas de agua, "Deslizá →" en la placa 01/${String(totalSlides).padStart(2, '0')}, y el texto EXACTO de los 4 paneles etiquetados como ARRIBA-IZQUIERDA, ARRIBA-DERECHA, ABAJO-IZQUIERDA y ABAJO-DERECHA con su número de página.`,
        PROMPT_INJECTION_GUARD,
        `Respondé SOLO JSON válido con esta estructura exacta:`,
        `{"topic":"título corto máx 7 palabras","problem":"problemática elegida","angle":"${chosenAngle.name}","caption":"3-4 líneas humanas + pregunta real para comentarios","hashtags":"#tag1 #tag2 #tag3 #tag4","visualStyle":{"name":"nombre corto del estilo","palette":"colores sobrios con hex","typography":"tipografías","layout":"composición"},"slides":[{"slide":1,"kicker":"ETIQUETA","headline":"titular fuerte máx 8 palabras","subline":"bajada concreta máx 15 palabras"}],"sheetPrompts":["PROMPT COMPLETO HOJA 1 LISTO PARA PEGAR"]}`
      ].join('\n')
    });

    const userPrompt = [
      `MARCA: ${businessName}${handle ? ` (${handle})` : ''} | RUBRO: ${niche} | TONO: ${brandTone}`,
      `PLATAFORMA DESTINO: ${normProvider === 'meta' ? 'Meta AI' : 'ChatGPT'} | HOJAS: ${sheetCount} (${totalSlides} placas)`,
      `ARQUETIPO: ${chosenArch.name} — ${chosenArch.coverFormula}`,
      `ÁNGULO NARRATIVO OBLIGATORIO: ${chosenAngle.name} — ${chosenAngle.instruction}`,
      visualLine,
      allProblemsExhausted
        ? `NOTA IMPORTANTE: Ya se usaron todas las problemáticas previas del caché. INVENTÁ UNA problemática 100% nueva dentro de ${niche}.`
        : `SEMILLA DE PROBLEMÁTICA: ${pickedProblem.problem}${pickedProblem.whyItHurts ? ` | Por qué duele: ${pickedProblem.whyItHurts}` : ''}${pickedProblem.interactionQuestion ? ` | Pregunta sugerida: ${pickedProblem.interactionQuestion}` : ''}`,
      dossierHint ? `CONTEXTO DEL CLIENTE:\n${dossierHint}` : '',
      blockedTopics.length ? `TEMAS YA USADOS (PROHIBIDO REPETIR O PARECERSE):\n- ${blockedTopics.join('\n- ')}` : '',
      blockedPhrases.length ? `FRASES/TITULARES YA USADOS (PROHIBIDO REPETIR):\n- ${blockedPhrases.join('\n- ')}` : '',
      finalAvoidStyles.length ? `ESTILOS VISUALES RECIENTES (ELEGÍ OTRO DISTINTO): ${finalAvoidStyles.join(', ')}` : '',
      extraRejected.length ? `ATENCIÓN — Tu intento anterior fue rechazado por repetición (${extraRejected.join('; ')}). Cambiá completamente el tema, los titulares y el arranque del prompt.` : ''
    ].filter(Boolean).join('\n\n');

    return { systemPrompt, userPrompt };
  };

  const attempts = useCustomLlm
    ? [
        { kind: 'custom', temp: 0.72 },
        { kind: 'custom', temp: 0.9 }
      ]
    : [
        { kind: 'pool', models: ['qwen3.8-27b', 'gpt-oss-20b', 'nemotron-3.5-super-vl', 'gemini-3.5-flash-lite', 'auto'], temp: 0.85, timeoutMs: 18_000 },
        { kind: 'pool', models: ['gemini-3.5-flash-lite', 'gpt-oss-20b', 'qwen3.8-27b', 'nemotron-3.5-super-vl', 'auto'], temp: 0.95, timeoutMs: 22_000 },
        { kind: 'studio', temp: 0.9, timeoutMs: 25_000 }
      ];

  let accepted = null;
  let usedEngine = '';
  for (let i = 0; i < attempts.length; i++) {
    const att = attempts[i];
    const { systemPrompt, userPrompt } = makePrompts(rejectedReasons);
    let res = null;
    try {
      if (att.kind === 'custom') {
        res = await llmFn({
          systemPrompt,
          userPrompt,
          profile: 'prompt_architect',
          json: true,
          temperature: att.temp,
          maxTokens: 1800,
          timeoutMs: 28_000
        });
        usedEngine = res?.engine ? `${res.engine}/${res.model || ''}` : 'custom-llm';
      } else if (att.kind === 'pool') {
        res = await callFreeLlmApi({
          systemPrompt,
          userPrompt,
          profile: 'prompt_architect',
          models: att.models,
          json: true,
          temperature: att.temp,
          maxTokens: 1800,
          timeoutMs: att.timeoutMs,
          fetchImpl,
          apiKey
        });
        if (res) usedEngine = `freellmapi/${res.model || 'auto'}`;
      } else if (att.kind === 'studio' && fetchImpl === fetch) {
        const studioRes = await callStudioAiJson({
          systemPrompt,
          prompt: userPrompt,
          expectArray: false,
          temperature: att.temp,
          maxOutputTokens: 2200,
          geminiKey: apiKey || '',
          timeoutMs: att.timeoutMs,
          fetchImpl
        });
        if (studioRes?.data) {
          res = { json: studioRes.data, model: studioRes.model, engine: studioRes.provider };
          usedEngine = `${studioRes.provider}/${studioRes.model || ''}`;
        }
      }
    } catch (err) {
      if (useCustomLlm && i === attempts.length - 1) break;
      continue;
    }

    let parsed = res?.parsed || res?.json || null;
    if (!parsed && res?.text) {
      try {
        const cleaned = String(res.text).replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
        parsed = JSON.parse(cleaned);
      } catch {
        parsed = null;
      }
    }

    const check = validateCandidatePlan(parsed, {
      totalSlides,
      sheetCount,
      requireSheetPrompts: !useCustomLlm && i < attempts.length - 1,
      avoidTopics: finalAvoidTopics,
      avoidPhrases: finalAvoidPhrases,
      avoidOpenings: finalAvoidOpenings,
      rejected: rejectedReasons
    });
    if (check.ok) {
      accepted = parsed;
      break;
    }
    rejectedReasons.push(check.reason || 'respuesta inválida');
  }

  // Si todas las IAs cayeron o rechazaron, usar fallback rotativo variado (nunca las 3 frases viejas)
  const usedFallback = !accepted;
  const fallbackProblemObj = pickedProblem.problem.startsWith('Inventá un problema')
    ? {
        problem: `${chosenAngle.name} en ${niche}`,
        whyItHurts: `Te frena los resultados concretos en ${niche} sin que se note al principio.`,
        debateAngle: chosenAngle.name,
        interactionQuestion: `¿Cómo resolvés vos este punto en ${niche}? Contame abajo.`
      }
    : pickedProblem;

  const finalSlides = usedFallback
    ? buildEmergencyVariedSlides({
        totalSlides,
        niche,
        businessName,
        problemObj: fallbackProblemObj,
        angle: chosenAngle,
        avoidPhrases: finalAvoidPhrases
      })
    : Array.from({ length: totalSlides }, (_, idx) => {
        const s = accepted.slides[idx] || {};
        return {
          slide: idx + 1,
          kicker: str(s.kicker, 36).toUpperCase() || (idx === 0 ? niche.toUpperCase().slice(0, 22) : idx === totalSlides - 1 ? 'DEBATE' : `CLAVE ${idx}`),
          headline: str(s.headline, 95),
          subline: str(s.subline, 130)
        };
      });

  const finalVisualStyle = {
    id: visualSeed?.id || modelId || 'ai_custom',
    name: str(accepted?.visualStyle?.name || modelName || visualSeed?.name || chosenArch.name, 70),
    palette: str(accepted?.visualStyle?.palette || visualSeed?.palette || '', 260),
    typography: str(accepted?.visualStyle?.typography || visualSeed?.typography || '', 220),
    layout: str(accepted?.visualStyle?.layout || visualSeed?.layout || '', 220),
    opening: visualSeed?.opening || ''
  };

  const agentSheetPrompts = extractSheetPromptsList(accepted);
  const finalSheets = [];
  for (let s = 0; s < sheetCount; s++) {
    const slice = finalSlides.slice(s * 4, s * 4 + 4);
    const rawAgentPrompt = cleanMultiline(agentSheetPrompts[s], 3500);
    const isAiAuthored = Boolean(rawAgentPrompt && rawAgentPrompt.length >= 120);
    const gridPrompt = isAiAuthored
      ? validateAndAnchorImagePrompt(rawAgentPrompt, {
          sheetIndex: s + 1,
          totalSheets: sheetCount,
          totalSlides,
          slides: slice,
          businessName,
          handle,
          niche,
          archetype: chosenArch,
          modelName: finalVisualStyle.name
        })
      : buildStaticPromptFallback({
          sheetIndex: s + 1,
          totalSheets: sheetCount,
          totalSlides,
          slides: slice,
          businessName,
          handle,
          niche,
          archetype: chosenArch,
          visualStyle: finalVisualStyle,
          provider: normProvider
        });

    finalSheets.push({
      sheetIndex: s + 1,
      provider: normProvider,
      promptByAgent: isAiAuthored,
      ...(normProvider === 'meta' && (modelId || visualSeed?.id) ? { metaModelId: modelId || visualSeed?.id, metaModelName: finalVisualStyle.name } : {}),
      gridPrompt,
      slides: slice
    });
  }

  const finalTopic = usedFallback
    ? str(fallbackProblemObj.problem, 80)
    : str(accepted.topic || fallbackProblemObj.problem, 80);

  const finalCaption = usedFallback
    ? `${finalTopic}\n\n${fallbackProblemObj.whyItHurts}\n\n${fallbackProblemObj.interactionQuestion}`.trim()
    : str(accepted.caption, 1800) || `${finalTopic}\n\n${fallbackProblemObj.interactionQuestion}`.trim();

  const defaultHashtags = `#${niche.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '') || 'estrategia'} #contenido #criterio #consejos`;

  return {
    provider: normProvider,
    topic: finalTopic,
    problem: str(accepted?.problem || fallbackProblemObj.problem, 200),
    angle: str(accepted?.angle || chosenAngle.name, 80),
    archetype: chosenArch.id,
    visualStyle: finalVisualStyle,
    caption: finalCaption,
    hashtags: str(accepted?.hashtags, 300) || defaultHashtags,
    slides: finalSlides,
    sheets: finalSheets,
    promptEngine: usedFallback ? 'emergency_rotated' : (usedEngine || 'agent'),
    visualOpening: str(finalSheets[0]?.gridPrompt, 110)
  };
}
