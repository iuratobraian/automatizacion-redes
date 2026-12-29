#!/usr/bin/env node
/**
 * meta-ai-carousel-bot.mjs — Genera carruseles editoriales en cuadrícula 2×2 en meta.ai
 * usando el perfil real de Google Chrome de cada cliente (KS-<usuario>) vía Playwriter.
 *
 * Usa EXACTAMENTE el mismo método de hoja 2×2 + recorte automático 1080×1350 que ChatGPT:
 *   - 1 imagen de Meta AI = 4 placas ordenadas (1..4).
 *   - 2 imágenes de Meta AI = 8 placas ordenadas (1..8).
 *   - Ignora imágenes del feed "Descubrir" (solo toma imágenes generadas DESPUÉS de nuestro prompt).
 *
 * Uso:
 *   node meta-ai-carousel-bot.mjs --job=<archivo.json> --account=<usuario_ig>
 *
 * Códigos de salida:
 *   0 = OK (>=2 placas) · 1 = error · 2 = falta iniciar sesión · 3 = límite diario
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { parseChatgptBotStdout, parseChatgptLimitLine } from './chatgpt-carousel-bot.mjs';
import { pickEditorialArchetype } from './agency-ai-bible.mjs';
import { splitCarouselGridSheet } from './carousel-grid-splitter.mjs';
import { validateAndAnchorImagePrompt } from './carousel-prompt-agent.mjs';

export const META_CAROUSEL_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2, LIMIT: 3 };
const META_URL = process.env.META_AI_URL || 'https://www.meta.ai/';
const IMAGE_TIMEOUT_MS = Number(process.env.META_IMAGE_TIMEOUT_MS) || 3 * 60_000;
const LOGIN_WAIT_MS = Number(process.env.META_LOGIN_WAIT_MS) || 5 * 60_000;
export const META_DAILY_MAX_GENERATIONS = 5;

function metaLocalDayKey(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMetaLimitStateFile() {
  return process.env.META_LIMIT_STATE_FILE || path.join(__dirname, '.agent', 'meta-image-limits.json');
}

function readMetaLimitState() {
  const file = getMetaLimitStateFile();
  if (!fs.existsSync(file)) return { ok: true, data: {} };
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw && typeof raw === 'object') return { ok: true, data: raw };
    return { ok: false, data: {} };
  } catch {
    return { ok: false, data: {} };
  }
}

function writeMetaLimitState(state) {
  const file = getMetaLimitStateFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function getMetaDailyUsage(account, now = new Date()) {
  const key = String(account || '').replace(/^@/, '').trim().toLowerCase();
  const today = metaLocalDayKey(now);
  if (!key) return { date: today, count: 0, max: META_DAILY_MAX_GENERATIONS, ok: true };
  const loaded = readMetaLimitState();
  if (!loaded.ok) return { date: today, count: META_DAILY_MAX_GENERATIONS, max: META_DAILY_MAX_GENERATIONS, ok: false };
  const entry = loaded.data[key];
  const count = entry?.dailyUsage?.date === today ? (Number(entry.dailyUsage.count) || 0) : 0;
  return { date: today, count, max: META_DAILY_MAX_GENERATIONS, ok: true };
}

function incrementMetaDailyUsage(account, by = 1, now = new Date()) {
  const key = String(account || '').replace(/^@/, '').trim().toLowerCase();
  const today = metaLocalDayKey(now);
  if (!key) return { date: today, count: 0, max: META_DAILY_MAX_GENERATIONS, persisted: false };
  const delta = Math.max(0, Number(by) || 0);
  try {
    const loaded = readMetaLimitState();
    if (!loaded.ok) return { date: today, count: META_DAILY_MAX_GENERATIONS, max: META_DAILY_MAX_GENERATIONS, persisted: false };
    const state = loaded.data;
    const prev = state[key] && typeof state[key] === 'object' ? state[key] : {};
    const prevCount = prev.dailyUsage?.date === today ? (Number(prev.dailyUsage.count) || 0) : 0;
    const nextCount = prevCount + delta;
    state[key] = { ...prev, dailyUsage: { date: today, count: nextCount } };
    writeMetaLimitState(state);
    return { date: today, count: nextCount, max: META_DAILY_MAX_GENERATIONS, persisted: true };
  } catch {
    return { date: today, count: META_DAILY_MAX_GENERATIONS, max: META_DAILY_MAX_GENERATIONS, persisted: false };
  }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => console.log(m);

export const META_CAROUSEL_LIMIT_RE = /(alcanzaste|llegaste|superaste)[^.]{0,45}l[ií]mite|l[ií]mite (diario|de (hoy|generaci|im[aá]genes))|daily limit|reached (your|the) limit|limit reached|try again (tomorrow|later)|volv[eé] a intentarlo (ma[ñn]ana|m[aá]s tarde)|no pod[eé]s (crear|generar) m[aá]s/i;

export { parseChatgptBotStdout as parseMetaCarouselStdout, parseChatgptLimitLine as parseMetaCarouselLimitLine };

/**
 * Banco de 8 modelos visuales distintos para Meta AI.
 * Cada carrusel elige un modelo diferente (evitando repetir los últimos usados del cliente)
 * para que las piezas no salgan siempre con la misma composición, paleta ni redacción.
 */
export const META_CAROUSEL_PROMPT_MODELS = [
  {
    id: 'paper_editorial',
    name: 'Papel Crema Editorial',
    archetypes: ['editorial_magazine', 'pain_to_action'],
    opening: 'Generá UNA imagen editorial con estética de revista impresa en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo papel crema cálido (#F4EFE6), tipografía principal en tinta espresso oscura (#1D1B18) y un único acento terracota apagado (#B05A3C) solo para etiquetas y líneas finas.',
    typography: 'Títulos grandes en serif editorial elegante con aire entre letras y bajadas limpias en sans-serif fina.',
    composition: 'Muchísimo espacio vacío, texto alineado a la izquierda sobre un eje fijo, detalle sutil de línea horizontal corta debajo de la etiqueta superior.',
    surface: 'Textura de papel editorial apenas perceptible, totalmente plana y limpia, sin fotos recargadas.'
  },
  {
    id: 'obsidian_gold',
    name: 'Grafito Nocturno & Oro Mate',
    archetypes: ['editorial_magazine', 'contrast_80_20'],
    opening: 'Creá UNA imagen minimalista premium en formato de CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo carbón mate profundo (#131315), titulares blanco tiza (#F5F4F0) y un único acento dorado champán mate (#C5A572) muy sutil en números o una palabra clave.',
    typography: 'Títulos de alto impacto combinando serif clásica con una palabra destacada en cursiva suave y subtítulos sans-serif compactos.',
    composition: 'Composición centrada con jerarquía vertical clara, número de página discreto arriba a la derecha y amplio aire alrededor del titular.',
    surface: 'Degradado radial muy tenue de grafito oscuro, sobrio y elegante, cero brillos exagerados.'
  },
  {
    id: 'swiss_mono',
    name: 'Afiche Suizo Blanco y Negro',
    archetypes: ['contrast_80_20', 'pain_to_action'],
    opening: 'Imaginá UNA imagen estilo afiche de diseño suizo contemporáneo en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Blanco puro de galería (#FFFFFF) con bloques alternados en negro tinta (#0F0F10) y grises neutros (#6E6E73). Sin colores adicionales.',
    typography: 'Sans-serif geométrica gruesa y precisa estilo tipografía suiza, alineación estricta a grilla y contraste máximo entre titular y bajada.',
    composition: 'Asimetría limpia de afiche: titular gigante ocupando la mitad superior, línea divisoria fina y texto breve abajo a la izquierda.',
    surface: 'Superficies totalmente planas y geométricas, aspecto de estudio de diseño gráfico de Zúrich.'
  },
  {
    id: 'slate_forest',
    name: 'Piedra Clara & Verde Bosque',
    archetypes: ['high_trust_guide', 'editorial_magazine'],
    opening: 'Hacé UNA imagen tipo guía visual moderna y serena en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo piedra gris claro (#EAECE8), texto principal verde carbón oscuro (#17211C) y acento verde bosque apagado (#2F5D46) para indicadores y filetes.',
    typography: 'Titulares en sans-serif humanista semi-bold y bajadas en cuerpo mediano súper legible, estilo revista de arquitectura o bienestar.',
    composition: 'Tarjetas editoriales con barra fina de acento arriba, etiqueta en mayúsculas chiquitas y contenido en bloque inferior equilibrado.',
    surface: 'Fondo liso de tono natural y calmo, sensación de confianza y claridad.'
  },
  {
    id: 'deep_navy_guide',
    name: 'Azul Noche Ejecutivo',
    archetypes: ['high_trust_guide', 'contrast_80_20'],
    opening: 'Generá UNA imagen infográfica editorial sobria y ejecutiva en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo azul noche profundo (#101B2D), texto principal blanco limpio (#F4F7FB) y un acento arena/ámbar apagado (#D4A359) solo en el numerador y la etiqueta superior.',
    typography: 'Sans-serif condensada firme para titulares y sans-serif ligera para bajadas, con excelente legibilidad en pantalla de celular.',
    composition: 'Bloque superior reservado a etiqueta + número de placa, titular firme al centro y una regla horizontal delgada separando la bajada inferior.',
    surface: 'Atmósfera sobria ejecutiva con muy suave iluminación ambiental oscura, sin elementos 3D ni destellos.'
  },
  {
    id: 'split_contrast',
    name: 'Doble Bloque de Contraste',
    archetypes: ['contrast_80_20', 'pain_to_action'],
    opening: 'Creá UNA imagen de alto contraste editorial dividida en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Alternancia limpia de carbón mate (#17171A) y marfil claro (#F6F4EF) dentro de cada placa (sin colores fluorescentes), con un acento borgoña o óxido sobrio (#8C3A32) mínimo.',
    typography: 'Sans-serif ultra clara en titulares cortos de lectura instantánea y números/porcentajes grandes cuando el texto los incluya.',
    composition: 'Banda superior o mitad contrastada tipo editorial de análisis rápido, separando idea principal de la explicación corta en dos niveles nítidos.',
    surface: 'Estética limpia tipo ficha de estudio editorial, bordes limpios y contraste real.'
  },
  {
    id: 'warm_sand_notes',
    name: 'Arena Cálida & Notas',
    archetypes: ['pain_to_action', 'high_trust_guide'],
    opening: 'Imaginá UNA imagen estilo cuaderno editorial cálido y humano en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Fondo arena suave (#EFE7DA), tipografía carbón cálido (#26221E) y acento arcilla o salvia apagado (#6B705C) en detalles puntuales.',
    typography: 'Mezcla cálida de serif suave para el titular y sans-serif redondeada limpia para la explicación cotidiana.',
    composition: 'Aire generoso estilo nota personal cuidada, etiqueta pequeña arriba, titular destacado en dos o tres líneas cortas y pie minimalista.',
    surface: 'Aspecto artesanal, humano y real, como diseñado a mano en Figma para una cuenta personal de confianza.'
  },
  {
    id: 'noir_photo_editorial',
    name: 'Editorial Atmosférico Oscuro',
    archetypes: ['high_trust_guide', 'editorial_magazine'],
    opening: 'Diseñá UNA imagen con atmósfera fotográfica oscura y discreta en una CUADRÍCULA EXACTA DE 2×2',
    palette: 'Tonos grafito/pizarra con degradado oscuro limpio hacia abajo para lectura perfecta, texto blanco puro (#FAFAFA) y acento gris plata o arena suave (#C8BFA8).',
    typography: 'Titular limpio sans-serif moderno con fuerte peso visual sobre tercio inferior despejado y etiqueta pequeña en mayúsculas espaciadas.',
    composition: 'Fondo fotográfico abstracto y sobrio muy desenfocado (acorde al rubro, sin personas deformes ni texto de fondo), velado oscuro al 70% y texto impecable en primer plano.',
    surface: 'Estética documental de revista de autor, natural y creíble, sin aspecto artificial.'
  }
];

export function pickMetaCarouselModel({ niche = '', archetype = '', preferred = '', exclude = [] } = {}) {
  const pref = String(preferred || '').trim();
  if (pref) {
    const exact = META_CAROUSEL_PROMPT_MODELS.find(m => m.id === pref);
    if (exact) return exact;
  }
  const blocked = new Set((Array.isArray(exclude) ? exclude : []).map(x => String(x || '').trim()).filter(Boolean));
  const archId = String(archetype || '').trim();
  const byArch = archId ? META_CAROUSEL_PROMPT_MODELS.filter(m => m.archetypes.includes(archId)) : [];
  const freshArch = byArch.filter(m => !blocked.has(m.id));
  if (freshArch.length) return freshArch[Math.floor(Math.random() * freshArch.length)];

  const freshAll = META_CAROUSEL_PROMPT_MODELS.filter(m => !blocked.has(m.id));
  if (freshAll.length) return freshAll[Math.floor(Math.random() * freshAll.length)];

  // Si ya se usaron todos, evitar al menos el último usado (primer elemento de exclude)
  const lastId = Array.isArray(exclude) ? String(exclude[0] || '').trim() : '';
  const withoutLast = META_CAROUSEL_PROMPT_MODELS.filter(m => m.id !== lastId);
  const pool = withoutLast.length ? withoutLast : META_CAROUSEL_PROMPT_MODELS;
  if (niche) {
    const nicheArch = pickEditorialArchetype(niche, archId).id;
    const nicheMatches = pool.filter(m => m.archetypes.includes(nicheArch));
    if (nicheMatches.length) return nicheMatches[Math.floor(Math.random() * nicheMatches.length)];
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Construye el prompt maestro de una hoja 2×2 específicamente adaptado a Meta AI,
 * variando redacción inicial, paleta, tipografía, composición y acabado según el modelo elegido.
 */
export function buildMetaGridSheetPrompt({
  sheetIndex = 1,
  totalSheets = 1,
  totalSlides = 4,
  slides = [],
  businessName = '',
  handle = '',
  niche = '',
  archetype = null,
  model = null,
  modelId = '',
  excludeModels = []
} = {}) {
  const archObj = archetype && typeof archetype === 'object' && archetype.name
    ? archetype
    : pickEditorialArchetype(niche, typeof archetype === 'object' ? archetype?.id : (typeof archetype === 'string' ? archetype : ''));
  const chosenModel = model && typeof model === 'object' && model.id && model.opening && model.palette
    ? model
    : pickMetaCarouselModel({ niche, archetype: archObj.id, preferred: model?.id || modelId, exclude: excludeModels });

  const startNum = (sheetIndex - 1) * 4 + 1;
  const labels = ['ARRIBA-IZQUIERDA', 'ARRIBA-DERECHA', 'ABAJO-IZQUIERDA', 'ABAJO-DERECHA'];
  const pad2 = n => String(n).padStart(2, '0');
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

  const brandLine = businessName || handle || niche || 'Marca';
  const handleSuffix = handle && businessName && businessName !== handle ? ` (${handle})` : '';
  return [
    `${chosenModel.opening} (2 columnas × 2 filas = 4 placas verticales independientes 4:5 para carrusel de Instagram, todas del mismo tamaño exacto).`,
    `MODELO VISUAL: ${chosenModel.name} · ENFOQUE: ${archObj.name}.`,
    `PALETA DE COLOR: ${chosenModel.palette}`,
    `TIPOGRAFÍA: ${chosenModel.typography}`,
    `COMPOSICIÓN Y AIRE: ${chosenModel.composition}`,
    `ACABADO: ${chosenModel.surface}`,
    `ESTRICTAMENTE PROHIBIDO: luces neón, resplandores cyan/magenta/violeta/fucsia, estética cyberpunk, íconos 3D flotando, signos de pregunta brillantes, bordes luminosos, abanicos de billetes, sobrecarga visual o aspecto genérico de IA.`,
    `REGLAS ANTI-FALLOS DE TEXTO (CRÍTICO):`,
    `- NUNCA imprimas etiquetas internas ni instrucciones de maquetado como texto visible (PROHIBIDO escribir "ARRIBA-IZQUIERDA", "ARRIBA-DERECHA", "ABAJO-IZQUIERDA", "ABAJO-DERECHA", "PANEL 1", "RUBRO:", "NICHO:", "MARCA:", "ESTILO:" ni la palabra suelta del rubro como "personal").`,
    `- Si mostrás firma de marca o usuario, usá EXACTAMENTE "${brandLine}"${handle ? ` y "${handle}"` : ''} — PROHIBIDO abreviar, inventar o usar usuarios viejos (ej: nunca "@tsshare").`,
    `- 100% español natural correcto: PROHIBIDO mezclar inglés o portugués (nunca "six", "qual", etc.) y revisá letra por letra cada palabra (nunca "TRAPA" por "TRAMPA", nunca cortes palabras como "resultad" o "FINA").`,
    `- Cada titular va COMPLETO y entra cómodo con margen: máximo 7–8 palabras cortas (no pegues preguntas crudas largas como titular).`,
    `- "Deslizá →" aparece UNA SOLA VEZ en la esquina inferior derecha de la portada (01/${String(totalSheets * 4).padStart(2, '0')}). Nunca lo dupliques.`,
    `- La portada (01) SIEMPRE es una portada de gancho con título principal: nunca empieces con "SEÑAL 1" ni "PUNTO 1".`,
    `MARGEN DE SEGURIDAD: Dejá al menos 12% de margen vacío limpio en los 4 lados de CADA una de las 4 placas para que ningún titular, usuario ni pie quede cortado.`,
    `Identidad visual de esta cuenta (solo referencia interna, no imprimir las palabras "MARCA" ni "RUBRO"): ${brandLine}${handleSuffix} — tema general: ${niche || 'general'}.`,
    sheetIndex > 1
      ? `CONTINUIDAD: Esta es la hoja ${sheetIndex}/${totalSheets}. Mantené EXACTAMENTE el mismo modelo visual ("${chosenModel.name}"), paleta, tipografías y composición que la hoja anterior.`
      : `CALIDAD DE TEXTO: Tipografía nítida en español perfecto, sin faltas de ortografía ni letras deformadas, una sola idea protagonista por placa.`,
    `SEPARACIÓN LIMPIA: Las 4 placas están separadas únicamente por una línea divisoria recta muy fina y uniforme en cruz (+ en el centro). Sin marcos gruesos ni sombras externas.`,
    `NO agregues marcas de agua, NO pongas texto en inglés, NO inventes párrafos largos adicionales.`,
    '',
    panels
  ].join('\n');
}

/**
 * Reconstruye las hojas de un plan de carrusel usando un único modelo visual de Meta AI
 * para todas las hojas del mismo carrusel (continuidad entre hoja 1 y 2).
 */
export function buildMetaCarouselSheets({
  sheets = [],
  slides = [],
  businessName = '',
  handle = '',
  niche = '',
  archetype = null,
  model = null,
  modelId = '',
  excludeModels = []
} = {}) {
  let rawSheets;
  if (Array.isArray(sheets) && sheets.length) {
    rawSheets = sheets;
  } else {
    const srcSlides = Array.isArray(slides) ? slides : [];
    rawSheets = [];
    for (let i = 0; i < srcSlides.length; i += 4) {
      rawSheets.push({ sheetIndex: Math.floor(i / 4) + 1, slides: srcSlides.slice(i, i + 4) });
    }
    if (!rawSheets.length) rawSheets.push({ sheetIndex: 1, slides: [] });
  }
  const totalSheets = rawSheets.length;
  const totalSlides = rawSheets.reduce((acc, s) => acc + (Array.isArray(s.slides) ? s.slides.length : 0), 0) || totalSheets * 4;
  const archObj = archetype && typeof archetype === 'object' && archetype.name
    ? archetype
    : pickEditorialArchetype(niche, typeof archetype === 'object' ? archetype?.id : (typeof archetype === 'string' ? archetype : ''));
  const chosenModel = model && typeof model === 'object' && model.id && model.opening && model.palette
    ? model
    : pickMetaCarouselModel({ niche, archetype: archObj.id, preferred: model?.id || modelId, exclude: excludeModels });

  const builtSheets = rawSheets.map((s, idx) => {
    const sheetIndex = Number(s.sheetIndex) || (idx + 1);
    const sheetSlides = Array.isArray(s.slides) ? s.slides : [];
    const hasAgentPrompt = Boolean(s.promptByAgent && s.provider === 'meta' && String(s.gridPrompt || '').trim().length >= 120);
    return {
      ...s,
      sheetIndex,
      metaModelId: chosenModel.id,
      metaModelName: s.metaModelName || chosenModel.name,
      gridPrompt: hasAgentPrompt
        ? validateAndAnchorImagePrompt(s.gridPrompt, {
            sheetIndex,
            totalSheets,
            totalSlides,
            slides: sheetSlides,
            businessName,
            handle,
            niche,
            archetype: archObj,
            modelName: s.metaModelName || chosenModel.name
          })
        : buildMetaGridSheetPrompt({
            sheetIndex,
            totalSheets,
            totalSlides,
            slides: sheetSlides,
            businessName,
            handle,
            niche,
            archetype: archObj,
            model: chosenModel
          }),
      slides: sheetSlides
    };
  });
  return { model: chosenModel, archetype: archObj, sheets: builtSheets };
}

function str(v, max = 300) {
  return v == null || typeof v === 'object' ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max);
}

function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--([^=]+)=(.*)$/s);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const COMPOSER_GROUPS = [
  'textarea[placeholder*="Pregunta" i], textarea[placeholder*="Ask" i], textarea[placeholder*="Imagin" i]',
  'div[contenteditable="true"][role="textbox"], div[contenteditable="true"][aria-label*="Pregunta" i], div[contenteditable="true"][aria-label*="Ask" i], div[contenteditable="true"][aria-label*="Imagin" i]',
  'textarea:not([disabled]):not([readonly])',
  'div[contenteditable="true"]'
];
const COMPOSER_SEL = COMPOSER_GROUPS.join(', ');
const LOGIN_BTN_SEL = 'header a:has-text("Iniciar sesión"), header button:has-text("Iniciar sesión"), header a:has-text("Log in"), header button:has-text("Log in"), nav a:has-text("Iniciar sesión"), nav button:has-text("Iniciar sesión"), nav a:has-text("Log in"), nav button:has-text("Log in"), [role="dialog"] button:has-text("Iniciar sesión"), [role="dialog"] button:has-text("Log in")';

async function findVisibleComposer(page, timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    for (const sel of COMPOSER_GROUPS) {
      const loc = page.locator(sel);
      const n = await loc.count().catch(() => 0);
      for (let i = 0; i < n; i++) {
        const el = loc.nth(i);
        const vis = await el.isVisible().catch(() => false);
        if (!vis) continue;
        const usable = await el.evaluate(node => {
          if (node.disabled || node.readOnly) return false;
          if (node.getAttribute('aria-disabled') === 'true') return false;
          const r = node.getBoundingClientRect();
          return r.width >= 80 && r.height >= 20;
        }).catch(() => false);
        if (usable) return el;
      }
    }
    await sleep(300);
  }
  return null;
}

async function anyVisible(loc) {
  const n = await loc.count().catch(() => 0);
  for (let i = 0; i < n; i++) {
    if (await loc.nth(i).isVisible().catch(() => false)) return true;
  }
  return false;
}

async function isLoggedIn(page) {
  const box = await findVisibleComposer(page, 2000);
  if (!box) return false;
  const loginVisible = await anyVisible(page.locator(LOGIN_BTN_SEL));
  if (!loginVisible) return true;
  // Si hay botón/avatar de perfil visible en header/nav, ya está logueado
  const hasProfile = await anyVisible(page.locator('[aria-label*="Perfil" i], [aria-label*="Profile" i], [aria-label*="Cuenta" i], [aria-label*="Account" i], [title*="Perfil" i], [title*="Profile" i], header img, nav img'));
  return hasProfile;
}

async function detectChallenge(page) {
  const text = await page.evaluate(() => (document.body?.innerText || '').slice(0, 1500)).catch(() => '');
  return /verify you are human|checking your browser|just a moment|cloudflare/i.test(text);
}

/**
 * Solo imágenes grandes ubicadas DESPUÉS de nuestro último prompt en la conversación,
 * evitando tomar imágenes del feed "Descubrir" de Meta AI.
 */
async function listGeneratedImagesAfter(page, snippet = '') {
  return page.evaluate((anchorText) => {
    let imgs = [...document.querySelectorAll('img')];
    if (anchorText) {
      const nodes = [...document.querySelectorAll('div, p, span')].filter(el =>
        (el.innerText || '').replace(/\s+/g, ' ').trim().startsWith(anchorText) && el.children.length <= 3
      );
      const anchor = nodes[nodes.length - 1];
      if (!anchor) return [];
      imgs = imgs.filter(img => anchor.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING);
    }
    return imgs
      .filter(img => {
        if (img.complete === false) return false;
        const w = img.naturalWidth || img.width || 0;
        const h = img.naturalHeight || img.height || 0;
        const src = String(img.currentSrc || img.src || '');
        if (!src || /^data:image\/svg/i.test(src) || /\.svg(\?|$)/i.test(src)) return false;
        return w >= 600 && h >= 600;
      })
      .map(img => String(img.currentSrc || img.src || ''));
  }, snippet).catch(() => []);
}

async function sendMessage(page, text) {
  const box = await findVisibleComposer(page, 25_000);
  if (!box) throw new Error('No encontré el cuadro de texto visible en meta.ai.');
  await box.scrollIntoViewIfNeeded().catch(() => {});
  await box.click({ timeout: 5000 }).catch(() => {});
  await box.focus().catch(() => {});
  await sleep(250);
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  const targetNorm = norm(text);
  const minOkLen = Math.max(1, Math.min(20, targetNorm.length));
  const readTyped = async () => norm(await box.evaluate(el => el.value ?? el.innerText ?? el.textContent ?? '').catch(() => ''));
  const clearBox = async (isTa) => {
    await box.click({ timeout: 5000 }).catch(() => {});
    await box.focus().catch(() => {});
    if (isTa) {
      await box.fill('').catch(() => {});
    } else {
      await page.keyboard.press('Control+A').catch(() => {});
      await page.keyboard.press('Backspace').catch(() => {});
    }
  };
  const isTextarea = await box.evaluate(el => el.tagName === 'TEXTAREA' || el.tagName === 'INPUT').catch(() => false);
  // 1) Intento directo (fill para textarea, insertText para contenteditable)
  if (isTextarea) {
    await box.fill(text, { timeout: 8000 }).catch(async () => {
      await clearBox(true);
      await page.keyboard.insertText(text);
    });
  } else {
    await clearBox(false);
    await page.keyboard.insertText(text);
  }
  await sleep(350);
  let typed = await readTyped();
  // 2) Respaldo compatible con editores Lexical/React: evento paste sintético
  if (typed.length < Math.floor(targetNorm.length * 0.85)) {
    await clearBox(isTextarea);
    await box.evaluate((el, val) => {
      el.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', val);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, text).catch(() => {});
    await sleep(450);
    typed = await readTyped();
  }
  // 3) Respaldo final en una sola línea (evita saltos que corten/envíen antes de tiempo en Meta AI)
  if (typed.length < Math.floor(targetNorm.length * 0.85)) {
    const flatText = targetNorm;
    await clearBox(isTextarea);
    await box.evaluate((el, val) => {
      el.focus();
      try { document.execCommand('insertText', false, val); } catch {}
    }, flatText).catch(() => {});
    await sleep(350);
    typed = await readTyped();
    if (typed.length < minOkLen) {
      await clearBox(isTextarea);
      await page.keyboard.insertText(flatText).catch(() => {});
      await sleep(400);
      typed = await readTyped();
    }
    if (typed.length < minOkLen) {
      const meta = await box.evaluate(el => `${el.tagName}${el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''}`).catch(() => 'desconocido');
      throw new Error(`No se pudo escribir el prompt completo en el cuadro de meta.ai (${meta}: ${typed.length}/${targetNorm.length} caracteres).`);
    }
  }
  const send = page.locator('button[aria-label="Enviar"], button[aria-label="Send"], button[aria-label*="Enviar mensaje" i], button[aria-label*="Send message" i], button[type="submit"]').last();
  const btnWaitUntil = Date.now() + 2500;
  let clicked = false;
  while (Date.now() < btnWaitUntil) {
    if (await send.isVisible().catch(() => false) && await send.isEnabled().catch(() => false)) {
      await send.click();
      clicked = true;
      break;
    }
    await sleep(250);
  }
  if (!clicked) {
    await page.keyboard.press('Enter');
  }
  await sleep(800);
}

async function waitForNewImage(page, seen, sentText = '') {
  const snippet = sentText.replace(/\s+/g, ' ').trim().slice(0, 36);
  const start = Date.now();
  let polls = 0;
  while (Date.now() - start < IMAGE_TIMEOUT_MS) {
    polls++;
    const tail = await page.evaluate(() => (document.body?.innerText || '').slice(-1200)).catch(() => '');
    if (META_CAROUSEL_LIMIT_RE.test(tail)) {
      return { limit: tail.match(META_CAROUSEL_LIMIT_RE)?.[0] || 'Límite diario alcanzado en Meta AI.' };
    }
    let urls = await listGeneratedImagesAfter(page, snippet);
    // Si Meta AI reformatea el texto del prompt y no coincide el ancla tras 4 intentos, comparar contra `seen`
    if (!urls.length && polls >= 4) {
      urls = await listGeneratedImagesAfter(page, '');
    }
    const fresh = urls.find(u => !seen.has(u));
    if (fresh) {
      await sleep(1800);
      return { url: fresh };
    }
    await sleep(3000);
  }
  return null;
}

async function saveImageFromPage(page, context, imgUrl, outFile) {
  if (String(imgUrl).startsWith('data:image/')) {
    const buf = Buffer.from(String(imgUrl).split(',')[1] || '', 'base64');
    fs.writeFileSync(outFile, buf);
    return buf.length;
  }
  const b64 = await page.evaluate(async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const blob = await r.blob();
    if (blob.type && !blob.type.startsWith('image/')) throw new Error(`Tipo inválido: ${blob.type}`);
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || '').split(',')[1] || '');
      fr.onerror = () => reject(new Error('No se pudo leer la imagen'));
      fr.readAsDataURL(blob);
    });
  }, imgUrl).catch(() => null);

  if (b64) {
    const buf = Buffer.from(b64, 'base64');
    if (buf.length >= 15_000) {
      fs.writeFileSync(outFile, buf);
      return buf.length;
    }
  }
  const resp = await context.request.get(imgUrl, { timeout: 30_000 });
  if (!resp.ok()) throw new Error(`HTTP ${resp.status()} descargando la imagen`);
  const ctype = String(resp.headers()['content-type'] || '').toLowerCase();
  if (ctype && !ctype.startsWith('image/')) throw new Error(`Respuesta no es imagen (${ctype})`);
  const buf = await resp.body();
  if (buf.length < 15_000) throw new Error('La imagen descargada es demasiado chica.');
  fs.writeFileSync(outFile, buf);
  return buf.length;
}

export async function runMetaAiCarouselBot(opts = {}) {
  const job = JSON.parse(fs.readFileSync(opts.job, 'utf8'));
  fs.mkdirSync(job.outDir, { recursive: true });
  const hasMetaPrompts = Array.isArray(job.sheets) && job.sheets.length > 0 && job.sheets.every(s => Boolean(s?.metaModelId && s?.gridPrompt));
  let sheets;
  let activeModelName = job.modelName || '';
  if (hasMetaPrompts) {
    sheets = job.sheets;
    activeModelName = activeModelName || job.sheets[0].metaModelName || job.sheets[0].metaModelId || '';
  } else {
    const built = buildMetaCarouselSheets({
      sheets: job.sheets,
      slides: job.slides,
      businessName: job.clientName,
      handle: job.handle,
      niche: job.niche,
      archetype: job.archetype,
      modelId: job.modelId,
      excludeModels: job.excludeModels
    });
    sheets = built.sheets;
    activeModelName = built.model.name;
  }

  const account = String(opts.account || '').replace(/^@/, '').trim();
  if (!account) {
    log('❌ Falta el @usuario del cliente para abrir su perfil de Chrome (KS-<usuario>).');
    return META_CAROUSEL_EXIT.ERROR;
  }

  const usageBefore = getMetaDailyUsage(account);
  if (usageBefore.count >= META_DAILY_MAX_GENERATIONS) {
    const msg = `Se alcanzó el tope máximo diario de ${META_DAILY_MAX_GENERATIONS} imágenes en Meta AI para KS-${account}.`;
    console.log(`LIMIT:${JSON.stringify({ message: msg })}`);
    log(`🛑 ${msg} No se envió ninguna solicitud.`);
    return META_CAROUSEL_EXIT.LIMIT;
  }

  const { chromium } = await import('@xmorse/playwright-core');
  const { ensurePlaywriterReady, acquireChromeTurn, getPlaywriterCdpUrl, extensionIdFromCdpUrl, wasOpenedByBot, minimizeChromeWindow, trackOpenedTabs, closeChromeAfterTask } = await import('./playwriter-helper.mjs');
  const releaseTurn = await acquireChromeTurn(`meta-carousel @${account}`, { log });
  let browser = null;
  let tracker = null;
  let keepLoginTab = null;
  let context;
  let page;
  try {
    await ensurePlaywriterReady({ log, account, skipInstagram: true, serviceLabel: 'Meta AI' });
    const cdpUrl = await getPlaywriterCdpUrl({ account, log, skipInstagram: true, serviceLabel: 'Meta AI' });
    const extId = extensionIdFromCdpUrl(cdpUrl);
    browser = await chromium.connectOverCDP(cdpUrl);
    context = browser.contexts()[0];
    if (!context) throw new Error('No encontré la ventana de Chrome del perfil del cliente.');
    tracker = trackOpenedTabs(context);
    page = await context.newPage();
    if (process.env.KS_MINIMIZE_CHROME !== '0' && extId && wasOpenedByBot(extId)) {
      await minimizeChromeWindow(context, page, { log });
    }
    log(`🪟 Usando el perfil de Chrome del cliente (KS-${account}) para Meta AI.`);
  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
    await closeChromeAfterTask(log).catch(() => {});
    throw err;
  }

  let savedSlides = 0;
  try {
    await page.goto(META_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await sleep(3000);
    const challenge = await detectChallenge(page);
    const logged = !challenge && await isLoggedIn(page);
    if (!logged) {
      const msg = challenge
        ? `Meta AI pidió verificación humana en el perfil KS-${account}. Abrí Chrome para completarla.`
        : `El perfil KS-${account} necesita iniciar sesión en Meta AI (espero ${Math.round(LOGIN_WAIT_MS / 60_000)} min).`;
      log(`🔐 ${msg}`);
      try {
        const { notifyBotHelp } = await import('./chrome-profiles.mjs');
        notifyBotHelp({ account, bot: 'Meta AI', reason: challenge ? 'challenge' : 'login_required', message: msg });
      } catch {}
      await page.bringToFront().catch(() => {});
      const until = Date.now() + LOGIN_WAIT_MS;
      let ready = false;
      while (Date.now() < until) {
        await sleep(3500);
        // Buscar la pestaña activa de meta.ai por si el login abrió popup o redirigió
        const metaPages = context.pages().filter(p => /meta\.ai/i.test(String(p.url() || '')));
        for (const mp of metaPages) {
          if (!(await detectChallenge(mp)) && await isLoggedIn(mp)) {
            page = mp;
            ready = true;
            break;
          }
        }
        if (ready) break;
      }
      if (!ready) {
        keepLoginTab = page;
        return META_CAROUSEL_EXIT.NEEDS_LOGIN;
      }
      try {
        const { resolveBotHelp } = await import('./chrome-profiles.mjs');
        resolveBotHelp({ account, bot: 'Meta AI' });
      } catch {}
      log('✅ Sesión de Meta AI lista: queda guardada en el perfil del cliente.');
    }

    const seen = new Set(await listGeneratedImagesAfter(page, ''));
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      const sheetNum = Number(sheet.sheetIndex) || (i + 1);
      const curUsage = getMetaDailyUsage(account);
      if (curUsage.count >= META_DAILY_MAX_GENERATIONS) {
        const msg = `Se alcanzó el tope máximo diario de ${META_DAILY_MAX_GENERATIONS} imágenes en Meta AI para KS-${account}.`;
        console.log(`LIMIT:${JSON.stringify({ message: msg })}`);
        log(`🛑 ${msg} Frenando para no generar de más.`);
        return META_CAROUSEL_EXIT.LIMIT;
      }
      const prompt = String(sheet.gridPrompt || '').trim();
      log(`✨ Generando hoja editorial 2×2 (${sheetNum}/${sheets.length}) en Meta AI${activeModelName ? ` · modelo "${activeModelName}"` : ''} (${curUsage.count + 1}/${META_DAILY_MAX_GENERATIONS} del día)...`);
      await sendMessage(page, prompt);
      const savedUsage = incrementMetaDailyUsage(account, 1);
      if (!savedUsage.persisted) {
        log(`⚠️ No se pudo guardar el contador diario de Meta AI para KS-${account}; continuo con la hoja ya enviada.`);
      }
      const got = await waitForNewImage(page, seen, prompt);
      if (got?.limit) {
        console.log(`LIMIT:${JSON.stringify({ message: got.limit })}`);
        log(`🛑 Meta AI alcanzó el límite diario después de ${savedSlides} placa(s).`);
        return META_CAROUSEL_EXIT.LIMIT;
      }
      if (!got?.url) {
        log(`⚠️ No llegó a tiempo la hoja 2×2 #${sheetNum} de Meta AI.`);
        break;
      }
      seen.add(got.url);
      const sheetFile = path.join(job.outDir, `meta-sheet-${sheetNum}.png`);
      try {
        const savedBytes = await saveImageFromPage(page, context, got.url, sheetFile);
        if (savedBytes < 40_000) {
          fs.unlinkSync(sheetFile);
          throw new Error(`Imagen demasiado chica (${savedBytes} bytes): se descarta por seguridad.`);
        }
        const cutSlides = await splitCarouselGridSheet(sheetFile, job.outDir, {
          startIndex: (sheetNum - 1) * 4 + 1
        });
        for (const cut of cutSlides) {
          const meta = (sheet.slides || [])[cut.slide - ((sheetNum - 1) * 4 + 1)] || {};
          savedSlides++;
          console.log(`IMAGE:${JSON.stringify({
            slide: cut.slide,
            file: cut.file,
            headline: str(meta.headline, 120),
            sizeBytes: cut.sizeBytes
          })}`);
        }
        log(`✂️ Hoja Meta AI ${sheetNum} recortada en ${cutSlides.length} placas 1080×1350 en orden exacto.`);
      } catch (err) {
        log(`⚠️ Error descargando/recortando hoja ${sheetNum} de Meta AI: ${err.message}`);
      }
      if (i + 1 < sheets.length) await sleep(4000);
    }
    log(`✅ Carrusel Meta AI terminado: ${savedSlides} placa(s) listas.`);
    return savedSlides >= 2 ? META_CAROUSEL_EXIT.OK : META_CAROUSEL_EXIT.ERROR;
  } finally {
    if (page && page !== keepLoginTab) await page.close().catch(() => {});
    if (tracker) {
      if (keepLoginTab) tracker.opened.delete(keepLoginTab);
      await tracker.closeAll().catch(() => {});
    }
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
    if (!keepLoginTab) await closeChromeAfterTask(log);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMetaAiCarouselBot(parseArgs())
    .then(code => { process.exitCode = code; })
    .catch(err => { console.error(`❌ Meta AI Carousel Bot: ${err.message}`); process.exitCode = META_CAROUSEL_EXIT.ERROR; });
}
