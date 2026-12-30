/**
 * story-director.mjs — Director automático de Historias diarias por rubro (1080×1920).
 * ──────────────────────────────────────────────────────────────────────────────────────
 * Crea placas editoriales diarias listas para publicar por API oficial de Instagram:
 *   - 3 modos visuales que rotan automáticamente (clean → stock_photo → template → clean…):
 *       1. 'clean': frase limpia sobre plantilla editorial (sin foto)
 *       2. 'stock_photo': frase sobre foto vertical de Pexels/Pixabay
 *       3. 'template': frase sobre una de las 40 plantillas de fondo del editor (fondo 4:5 extendido a 9:16).
 *          autoContentConfig.storyTemplates === false lo apaga (vuelve a alternar solo los dos primeros).
 *   - Rota entre las 12 plantillas editoriales modernas y las 16 paletas sobrias.
 *   - Memoria anti-repetición por cliente (frases, plantillas, paletas y fotos stock).
 *   - Registra `storyMeta` en cada historia para que el equipo analice qué rinde más.
 */
import crypto from 'crypto';
import { callFreeLlmApi } from './llm-router.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { rankStoryQuotesWithDecision } from './gemini-decisions.mjs';
import { generateCloudflareImage } from './cloudflare-image-studio.mjs';
import { searchStock, pixabayKey, pexelsKey } from './karen-agency-vercel/api/_shared/pixabay.mjs';
import { isRelevantStockItem, sanitizeStockQuery } from './stock-curator.mjs';
import { regimeFor, monthlyQuota, dayKey, isoAt } from './publishing-regimes.mjs';
import {
  renderEditorialStorySlide,
  STORY_LAYOUT_IDS,
  STORY_THEMES
} from './story-slide-renderer.mjs';
import { EditorPlantillas } from './editor-template-renderer.mjs';

export const DEFAULT_STORY_BLOCK_SIZE = 4;
export const MAX_STORY_HORIZON_DAYS = 90; // Tope máximo: 3 meses de material adelantado
/** Horarios pico de alto alcance en Argentina (UTC-3), separados entre sí para máximo alcance. */
export const STORY_PRIME_HOURS = ['09:30', '12:30', '16:30', '21:00', '11:00', '14:30', '18:30', '22:15'];
const MIN_STORY_GAP_MS = 2 * 60 * 60_000; // al menos 2 h entre historias programadas
const MIN_STORY_OTHER_GAP_MS = 25 * 60_000; // al menos 25 min respecto a cualquier feed/reel
const DAY_MS = 86_400_000;

export function storyDailyLimitFor(client = {}) {
  const quota = monthlyQuota(client);
  if (quota.storyPerDay && quota.storyPerDay > 0) return quota.storyPerDay;
  const r = regimeFor(client);
  return Math.max(1, Number(r?.stories) || DEFAULT_STORY_BLOCK_SIZE);
}

function primeHoursForDailyLimit(dailyLimit) {
  const n = Math.max(1, Math.round(Number(dailyLimit) || 1));
  if (n === 1) return ['12:30'];
  if (n === 2) return ['10:30', '19:30'];
  if (n === 3) return ['09:30', '15:30', '21:00'];
  if (n === 4) return ['09:30', '12:30', '16:30', '21:00'];
  return [...STORY_PRIME_HOURS.slice(0, Math.min(n, STORY_PRIME_HOURS.length))].sort();
}

function existingStorySchedule(client = {}) {
  const countByDay = new Map();
  const otherCountByDay = new Map();
  const times = [];
  const otherTimes = [];
  for (const p of client.posts || []) {
    if (!p || !['scheduled', 'pending_publish', 'published', 'pending_approval'].includes(p.status)) continue;
    const when = p.publishedAt || p.scheduledAt;
    if (!when) continue;
    const ts = Date.parse(when);
    if (!Number.isFinite(ts)) continue;
    const d = dayKey(ts);
    if (['story', 'historia'].includes(String(p.type || '').toLowerCase())) {
      countByDay.set(d, (countByDay.get(d) || 0) + 1);
      times.push(ts);
    } else {
      otherCountByDay.set(d, (otherCountByDay.get(d) || 0) + 1);
      otherTimes.push(ts);
    }
  }
  return { countByDay, otherCountByDay, times, otherTimes };
}

/**
 * Elige hasta `count` horarios pico distintos respetando:
 *   1. El límite diario del plan del cliente (con `startTomorrow: true`, tope saludable de máx. 4 historias/día y 6 piezas totales/día).
 *   2. Separación mínima de 2 h entre historias y ≥ 25 min respecto a feed/reels.
 *   3. Tope máximo de 90 días (3 meses) hacia adelante.
 *   4. Con `startTomorrow: true`, nunca agenda para el día actual.
 */
export function pickStoryBlockSlots(client = {}, count = DEFAULT_STORY_BLOCK_SIZE, { now = Date.now(), minLeadMs = 15 * 60_000, maxDays = MAX_STORY_HORIZON_DAYS, startTomorrow = false } = {}) {
  const n = Math.max(0, Math.round(Number(count) || 0));
  if (n <= 0) return [];
  const rawDailyLimit = storyDailyLimitFor(client);
  const dailyLimit = startTomorrow ? Math.min(rawDailyLimit, 4) : rawDailyLimit;
  const { countByDay, otherCountByDay, times, otherTimes } = existingStorySchedule(client);
  const baseHours = primeHoursForDailyLimit(dailyLimit);

  const slots = [];
  const reserved = [...times];
  const horizon = Math.max(1, Math.min(MAX_STORY_HORIZON_DAYS, Math.round(Number(maxDays) || MAX_STORY_HORIZON_DAYS)));
  const startDay = startTomorrow ? 1 : 0;

  for (let d = startDay; d < horizon && slots.length < n; d++) {
    const day = dayKey(now + d * DAY_MS);
    let usedOnDay = countByDay.get(day) || 0;
    const otherOnDay = otherCountByDay.get(day) || 0;
    if (usedOnDay >= dailyLimit) continue;
    if (startTomorrow && usedOnDay + otherOnDay >= 6) continue;
    for (const h of baseHours) {
      if (slots.length >= n || usedOnDay >= dailyLimit) break;
      if (startTomorrow && usedOnDay + otherOnDay >= 6) break;
      const iso = isoAt(day, h);
      const t = Date.parse(iso);
      if (t < now + minLeadMs) continue;
      if (reserved.some(rt => Math.abs(rt - t) < MIN_STORY_GAP_MS)) continue;
      if (otherTimes.some(ot => Math.abs(ot - t) < MIN_STORY_OTHER_GAP_MS)) continue;
      slots.push(iso);
      reserved.push(t);
      usedOnDay++;
    }
    countByDay.set(day, usedOnDay);
  }
  return slots;
}

const THEME_IDS = STORY_THEMES.map(t => t.id);

const DEFAULT_FALLBACK_QUOTES = {
  trading: [
    { kicker: 'PSICOTRADING', headline: 'El mercado no premia al que opera más, sino al que espera mejor.', subline: 'La paciencia también es una posición ganadora.', cta: '¿Te cuesta esperar? Respondeme' },
    { kicker: 'DISCIPLINA', headline: 'Una sola operación impulsiva puede borrar semanas de trabajo.', subline: 'Tu plan vale más que tu emoción del momento.', cta: '' },
    { kicker: 'GESTIÓN', headline: 'Proteger el capital primero. Ganar viene después.', subline: 'El que sobrevive al drawdown juega a largo plazo.', cta: '¿Cuál es tu regla N° 1?' },
    { kicker: 'MENTALIDAD', headline: 'Perder siguiendo tu plan es un éxito. Ganar rompiéndolo es una trampa.', subline: 'Juzgá tus decisiones, no solo el resultado.', cta: '' },
    { kicker: 'DINERO', headline: 'La consistencia aburrida paga mejor que la adrenalina.', subline: 'Hacé lo simple, repetilo cada día.', cta: '' },
    { kicker: 'ENFOQUE', headline: 'Menos pantallas abiertas, mejores decisiones.', subline: 'La claridad mental se refleja en tus resultados.', cta: '' }
  ],
  finanzas: [
    { kicker: 'DINERO', headline: 'No es cuánto ganás, es cuánto lográs retener y multiplicar.', subline: 'Ordenar tus números te devuelve tranquilidad.', cta: '' },
    { kicker: 'HÁBITO', headline: 'Cada peso sin destino se va sin que lo notes.', subline: 'Asignale un objetivo antes de empezar el mes.', cta: '¿Lo aplicás hoy?' },
    { kicker: 'ESTRATEGIA', headline: 'Ahorrar te protege; invertir con criterio te hace crecer.', subline: 'Empezá simple, pero empezá hoy.', cta: '' },
    { kicker: 'CLARIDAD', headline: 'Lo que no medís, no lo podés mejorar.', subline: 'Diez minutos por semana cambian todo tu año.', cta: '' }
  ],
  psicologia: [
    { kicker: 'PSICOLOGÍA', headline: 'No sos tus pensamientos automáticos, sos quien decide qué hacer con ellos.', subline: 'Frenar un segundo cambia toda la reacción.', cta: '' },
    { kicker: 'LÍMITES', headline: 'Decir que no a tiempo cuida tu energía y tus vínculos.', subline: 'Tu paz también es una prioridad.', cta: '¿Te costó aprenderlo?' },
    { kicker: 'HÁBITO', headline: 'La calma se entrena igual que cualquier otra habilidad.', subline: 'Pequeñas pausas diarias hacen una gran diferencia.', cta: '' },
    { kicker: 'BIENESTAR', headline: 'Pedir ayuda no te hace débil, te ahorra años de desgaste.', subline: 'Conversarlo es el primer paso.', cta: '' }
  ],
  estetica: [
    { kicker: 'CUIDADO', headline: 'La constancia en tu rutina vale más que el producto más caro.', subline: 'Resultados reales se construyen día a día.', cta: '' },
    { kicker: 'CONSEJO', headline: 'Menos pasos, mejor elegidos, hacen brillar tu piel.', subline: 'La salud siempre se nota antes que el maquillaje.', cta: '¿Querés armar tu rutina?' },
    { kicker: 'BIENESTAR', headline: 'Regalarte diez minutos al día no es lujo, es autocuidado.', subline: 'Cuidarte cambia cómo te sentís.', cta: '' }
  ],
  marketing: [
    { kicker: 'ESTRATEGIA', headline: 'Publicar sin dirección solo ocupa tiempo. Comunicar con foco vende.', subline: 'Un mensaje claro le gana a cien diseños bonitos.', cta: '' },
    { kicker: 'CONSEJO', headline: 'La confianza se construye apareciendo todos los días, no solo cuando vendés.', subline: 'Educá primero, vendé después.', cta: '¿Necesitás ordenar tu contenido?' },
    { kicker: 'MARCA', headline: 'No necesitás llegar a todo el mundo, necesitás llegar a tu cliente ideal.', subline: 'La claridad atrae mejores ventas.', cta: '' }
  ],
  motivacion: [
    { kicker: 'MENTALIDAD', headline: 'La disciplina te lleva adonde la motivación no siempre llega.', subline: 'Hacé lo mínimo incluso los días difíciles.', cta: '' },
    { kicker: 'ENFOQUE', headline: 'Un paso pequeño cada día supera a un plan perfecto que nunca empieza.', subline: 'Avanzá con lo que tenés hoy.', cta: '¿Qué paso vas a dar hoy?' },
    { kicker: 'CONSTANCIA', headline: 'Dentro de un año vas a agradecer haber empezado hoy.', subline: 'Tu futuro se construye en silencio.', cta: '' },
    { kicker: 'ACTITUD', headline: 'No te preguntes "¿por qué a mí?". Preguntate "¿qué aprendo?".', subline: 'Ahí empieza el crecimiento real.', cta: '' }
  ]
};

export function normalizePhraseKey(text = '') {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim()
    .slice(0, 120);
}

export function stockQueriesForNiche(niche = '') {
  const n = String(niche || '').toLowerCase();
  if (/trading|forex|crypto|cripto|fondeo|bolsa|nasdaq/.test(n)) {
    return ['stock market chart dark', 'minimal workspace laptop night', 'city skyline sunset architecture', 'financial chart desk minimal'];
  }
  if (/finanz|dinero|invers|econom|contab/.test(n)) {
    return ['minimal office desk coffee', 'modern architecture glass building', 'laptop notebook coffee aesthetic', 'financial planning notebook desk'];
  }
  if (/psicol|terap|salud mental|bienestar|mindset/.test(n)) {
    return ['calm minimalist interior light', 'morning sunlight window aesthetic', 'notebook journal coffee calm', 'peaceful abstract texture shadows'];
  }
  if (/estet|skincare|beauty|spa|cosmet|facial/.test(n)) {
    return ['minimalist skincare bottle aesthetic', 'spa towel soft light aesthetic', 'beige ceramic minimal texture', 'luxury beauty aesthetic neutral'];
  }
  if (/marketing|ventas|agencia|redes|emprend|negoc/.test(n)) {
    return ['minimal creative desk laptop', 'modern workspace sunlight', 'coffee notebook workspace aesthetic', 'urban architecture minimal moody'];
  }
  return ['minimal architecture light shadow', 'morning coffee desk aesthetic', 'dark moody minimal texture', 'sunlight minimalist room'];
}

function fallbackQuotesForNiche(niche = '') {
  const n = String(niche || '').toLowerCase();
  if (/trading|forex|crypto|cripto|fondeo|bolsa|nasdaq/.test(n)) {
    return [...DEFAULT_FALLBACK_QUOTES.trading, ...DEFAULT_FALLBACK_QUOTES.motivacion];
  }
  if (/finanz|dinero|invers|econom/.test(n)) {
    return [...DEFAULT_FALLBACK_QUOTES.finanzas, ...DEFAULT_FALLBACK_QUOTES.motivacion];
  }
  if (/psicol|terap|bienestar|coach/.test(n)) {
    return [...DEFAULT_FALLBACK_QUOTES.psicologia, ...DEFAULT_FALLBACK_QUOTES.motivacion];
  }
  if (/estet|skincare|beauty|spa|cosmet|facial/.test(n)) {
    return [...DEFAULT_FALLBACK_QUOTES.estetica, ...DEFAULT_FALLBACK_QUOTES.motivacion];
  }
  if (/marketing|ventas|agencia|redes|emprend|negoc/.test(n)) {
    return [...DEFAULT_FALLBACK_QUOTES.marketing, ...DEFAULT_FALLBACK_QUOTES.motivacion];
  }
  return [...DEFAULT_FALLBACK_QUOTES.motivacion, ...DEFAULT_FALLBACK_QUOTES.finanzas];
}

export function getStoryMemory(client = {}) {
  const mem = client?.autoContentConfig?.storyMemory || {};
  return {
    phrases: Array.isArray(mem.phrases) ? mem.phrases : [],
    layouts: Array.isArray(mem.layouts) ? mem.layouts : [],
    themes: Array.isArray(mem.themes) ? mem.themes : [],
    stockIds: Array.isArray(mem.stockIds) ? mem.stockIds : [],
    lastVisualMode: ['stock_photo', 'clean', 'template'].includes(mem.lastVisualMode) ? mem.lastVisualMode : ''
  };
}

/**
 * Elige visualMode alternando estrictamente ('clean' ↔ 'stock_photo'),
 * y rota layout + paleta evitando repetir los usados recientemente.
 */
const STORY_TEMPLATE_ROLES = ['frase', 'storytelling', 'portada', 'educativo', 'gancho'];

/** Fondo de plantilla para una historia: rol según la frase, set distinto al último y sin repetir fondos recientes. */
export function pickStoryTemplate(memory = {}, phrase = {}, rnd = Math.random) {
  const recent = (memory.layouts || []).filter(l => String(l).startsWith('tpl:')).map(l => String(l).slice(4));
  const lastSet = EditorPlantillas.TEMPLATE_BY_ID[recent[0]]?.set || '';
  const sets = EditorPlantillas.SET_IDS.filter(x => x !== lastSet);
  const set = sets[Math.floor(rnd() * sets.length) % sets.length];
  const role = /\?/.test(String(phrase.headline || '')) ? 'gancho' : STORY_TEMPLATE_ROLES[Math.floor(rnd() * STORY_TEMPLATE_ROLES.length) % STORY_TEMPLATE_ROLES.length];
  // Preset recomendado (oscuro + Archivo Expanded Black Italic blanco, palabra en dorado) en los sets oscuros, a veces
  const presetId = (set === 'dorado' || set === 'impacto') && rnd() < 0.5 ? 'oscuro-dorado' : '';
  const t = EditorPlantillas.pickTemplateForRole(role, { set, onlyDark: Boolean(presetId), exclude: recent.slice(0, 8), seed: Math.floor(rnd() * 1000) });
  return { templateId: t.id, presetId, role };
}

export function pickStoryVisualRecipe(memory = {}, idx = 0, { templates = true } = {}) {
  const prevMode = memory.lastVisualMode;
  const cycle = templates ? ['clean', 'stock_photo', 'template'] : ['clean', 'stock_photo'];
  const visualMode = prevMode && cycle.includes(prevMode)
    ? cycle[(cycle.indexOf(prevMode) + 1) % cycle.length]
    : prevMode === 'template' ? 'clean' : cycle[idx % cycle.length];

  const blockedLayouts = new Set((memory.layouts || []).slice(0, 6));
  // Evitar diseños que lucen mejor con foto cuando el modo es limpio (y al revés no hay problema)
  const layoutPool = visualMode === 'clean'
    ? STORY_LAYOUT_IDS.filter(l => l !== 'bottom-card' && l !== 'top-hero-quote')
    : STORY_LAYOUT_IDS;
  const freshLayouts = layoutPool.filter(l => !blockedLayouts.has(l));
  const finalLayoutPool = freshLayouts.length ? freshLayouts : layoutPool;
  const layout = finalLayoutPool[Math.floor(Math.random() * finalLayoutPool.length)] || STORY_LAYOUT_IDS[0];

  const blockedThemes = new Set((memory.themes || []).slice(0, 6));
  const freshThemes = THEME_IDS.filter(t => !blockedThemes.has(t));
  const finalThemePool = freshThemes.length ? freshThemes : THEME_IDS;
  const themeId = finalThemePool[Math.floor(Math.random() * finalThemePool.length)] || THEME_IDS[0];

  return { visualMode, layout, themeId };
}

export async function generateDailyStoryPhrases({
  client = {},
  count = 3,
  usedPhraseKeys = [],
  fetchImpl = fetch,
  apiKey
} = {}) {
  const n = Math.max(1, Math.min(8, Math.round(Number(count) || 3)));
  const biz = String(client?.businessName || client?.name || 'la marca').trim();
  const niche = String(client?.niche || 'motivación y crecimiento').trim();
  const tone = String(client?.brandTone || 'cercano, claro, elegante y humano').trim();
  const blocked = new Set(usedPhraseKeys.slice(0, 120));

  const recentList = usedPhraseKeys.slice(0, 20).map(p => `- ${p}`).join('\n');
  const systemPrompt = buildTrainedSystemPrompt('story_director', {
    niche,
    client,
    extraRules: [
      `Escribí exactamente ${n} frases independientes para Historias del rubro "${niche}" (marca: "${biz}", tono: ${tone}).`,
      `Reglas estrictas:`,
      `- Cada historia es UNA frase de impacto independiente (NO es un carrusel, NO pongas "deslizá" ni "guardá este carrusel").`,
      `- Variá el ángulo entre las ${n} frases: motivación, consejo práctico, mentalidad/psicología, dinero/resultados o pregunta que invite a responder.`,
      `- Cero emojis. Cero clichés vacíos. Español natural, elegante y corto.`,
      `- "kicker": 1 o 2 palabras en mayúsculas (ej. "PSICOTRADING", "DINERO", "MENTALIDAD", "CONSEJO", "HÁBITO", "ENFOQUE").`,
      `- "headline": máx 16 palabras fuertes.`,
      `- "subline": máx 14 palabras de apoyo (o vacío si la frase ya alcanza).`,
      `- "cta": opcional, solo en 1 de cada 2 historias (máx 5 palabras, ej. "¿Te pasa? Respondeme", "¿Cuál es tu regla?").`,
      recentList ? `Evitá repetir o parecerte a estas frases ya usadas:\n${recentList}` : '',
      `Respondé SOLO JSON válido: {"items":[{"kicker":"...","headline":"...","subline":"...","highlightWord":"","cta":""}]}`
    ].filter(Boolean).join('\n')
  });

  try {
    const res = await callFreeLlmApi({
      systemPrompt,
      userPrompt: `Creá ${n} frases editoriales para Historias de hoy (${niche}).`,
      profile: 'creative',
      json: true,
      temperature: 0.78,
      maxTokens: 900,
      timeoutMs: 25_000,
      fetchImpl,
      apiKey
    });
    const rawItems = Array.isArray(res?.json?.items) ? res.json.items : [];
    const cleaned = [];
    for (const it of rawItems) {
      const headline = String(it?.headline || '').replace(/\s+/g, ' ').trim().slice(0, 125);
      const key = normalizePhraseKey(headline);
      if (!headline || !key || blocked.has(key)) continue;
      blocked.add(key);
      cleaned.push({
        kicker: String(it?.kicker || 'FRASE DEL DÍA').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 22),
        headline,
        subline: String(it?.subline || '').replace(/\s+/g, ' ').trim().slice(0, 140),
        highlightWord: String(it?.highlightWord || '').replace(/\s+/g, ' ').trim().slice(0, 24),
        cta: String(it?.cta || '').replace(/\s+/g, ' ').trim().slice(0, 36),
        engine: `freellmapi/${res.model}`
      });
      if (cleaned.length >= n) break;
    }
    if (cleaned.length >= n) {
      const ranked = await rankStoryQuotesWithDecision(cleaned, { niche, fetchImpl, apiKey }).catch(() => null);
      return Array.isArray(ranked) && ranked.length ? ranked.slice(0, n) : cleaned;
    }
    // Si la IA trajo menos frases válidas, completar con el banco local sin repetir
    const bank = fallbackQuotesForNiche(niche);
    for (const b of bank) {
      const key = normalizePhraseKey(b.headline);
      if (blocked.has(key)) continue;
      blocked.add(key);
      cleaned.push({ ...b, highlightWord: '', engine: 'local_bank' });
      if (cleaned.length >= n) break;
    }
    return cleaned;
  } catch {
    const bank = fallbackQuotesForNiche(niche);
    const out = [];
    for (const b of bank) {
      const key = normalizePhraseKey(b.headline);
      if (blocked.has(key)) continue;
      blocked.add(key);
      out.push({ ...b, highlightWord: '', engine: 'local_bank' });
      if (out.length >= n) break;
    }
    return out;
  }
}

async function fetchVerticalStockPhoto({ niche = '', usedIds = new Set(), env = process.env, fetchImpl = fetch } = {}) {
  const pxKey = pixabayKey(env);
  const peKey = pexelsKey(env);
  if (!pxKey && !peKey) return null;

  const queries = stockQueriesForNiche(niche);
  // Orden aleatorio leve para variar entre días
  const shuffled = [...queries].sort(() => Math.random() - 0.5);

  for (const rawQ of shuffled.slice(0, 3)) {
    const q = sanitizeStockQuery(rawQ, niche);
    try {
      const res = await searchStock({
        q,
        kind: 'photo',
        orientation: 'vertical',
        lang: 'en',
        page: 1 + Math.floor(Math.random() * 2),
        key: pxKey,
        pexels: peKey
      });
      if (!res?.ok || !Array.isArray(res.items)) continue;
      const candidates = res.items.filter(it => {
        if (!it?.url || it.id == null) return false;
        const sid = String(it.id);
        if (usedIds.has(sid)) return false;
        if (it.width && it.height && Number(it.width) > Number(it.height) * 1.15) return false;
        return isRelevantStockItem(it, niche);
      });
      const picked = candidates[Math.floor(Math.random() * Math.min(8, candidates.length))] || null;
      if (!picked) continue;
      const resp = await fetchImpl(picked.url, { signal: AbortSignal.timeout(18_000) });
      if (!resp.ok) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 1024) continue;
      return {
        buffer: buf,
        stockId: String(picked.id),
        stockSource: picked.source || (String(picked.id).startsWith('pexels-') ? 'pexels' : 'pixabay'),
        stockUrl: picked.url
      };
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Calcula cuántas historias faltan en el próximo bloque respetando el límite diario
 * y el colchón máximo de 3 meses (90 días) hacia adelante.
 */
export function storiesNeededForToday(client = {}, { now = Date.now(), maxPerRun = DEFAULT_STORY_BLOCK_SIZE, horizonDays = MAX_STORY_HORIZON_DAYS, startTomorrow = false } = {}) {
  const cap = Math.max(1, Math.min(8, Math.round(Number(maxPerRun) || DEFAULT_STORY_BLOCK_SIZE)));
  const freeSlots = pickStoryBlockSlots(client, cap, { now, maxDays: horizonDays, startTomorrow });
  return freeSlots.length;
}

/**
 * Genera y renderiza las Historias diarias automáticas para un cliente.
 * Devuelve `{ createdPosts, nextMemory, renderedCount }`.
 */
export async function generateDailyStoriesForClient(client = {}, {
  count = null,
  approvalStatus = 'scheduled',
  uploadImageFn = null,
  fetchImpl = fetch,
  env = process.env,
  apiKey,
  now = Date.now(),
  stockFetcher = fetchVerticalStockPhoto,
  startTomorrow = false
} = {}) {
  const requested = count != null ? Math.max(0, Math.min(8, Math.round(Number(count)))) : storiesNeededForToday(client, { now, startTomorrow });
  if (requested <= 0) return { createdPosts: [], nextMemory: getStoryMemory(client), renderedCount: 0, horizonFull: true };

  // Calcular primero los lugares reales dentro de los próximos 3 meses (90 días)
  const slots = pickStoryBlockSlots(client, requested, { now, maxDays: MAX_STORY_HORIZON_DAYS, startTomorrow });
  if (!slots.length) return { createdPosts: [], nextMemory: getStoryMemory(client), renderedCount: 0, horizonFull: true };

  const memory = getStoryMemory(client);
  const workingMemory = {
    phrases: [...memory.phrases],
    layouts: [...memory.layouts],
    themes: [...memory.themes],
    stockIds: [...memory.stockIds],
    lastVisualMode: memory.lastVisualMode
  };
  const usedStockSet = new Set(workingMemory.stockIds);

  const phrases = await generateDailyStoryPhrases({
    client,
    count: slots.length,
    usedPhraseKeys: workingMemory.phrases,
    fetchImpl,
    apiKey
  });
  if (!phrases.length) return { createdPosts: [], nextMemory: workingMemory, renderedCount: 0 };

  const createdPosts = [];

  for (let i = 0; i < phrases.length; i++) {
    const phrase = phrases[i];
    const recipe = pickStoryVisualRecipe(workingMemory, i, { templates: client?.autoContentConfig?.storyTemplates !== false });
    const tpl = recipe.visualMode === 'template' ? pickStoryTemplate(workingMemory, phrase) : null;
    let stockPhoto = null;
    if (recipe.visualMode === 'stock_photo') {
      // 1) Si no es un mock de prueba, intentar primero fondo vertical editorial con Cloudflare gratis
      if (stockFetcher === fetchVerticalStockPhoto && fetchImpl === fetch && env?.CLOUDFLARE_ACCOUNT_ID && env?.CLOUDFLARE_API_TOKEN) {
        const cfBg = await generateCloudflareImage({
          prompt: `${phrase.kicker || ''} ${phrase.headline || ''}`.trim(),
          niche: client?.niche || 'general',
          format: 'story',
          model: 'auto',
          clientId: client?.id || 'agencia',
          purpose: 'historia-fondo',
          env,
          fetchImpl
        }).catch(() => null);
        if (cfBg?.ok && cfBg.buffer) {
          stockPhoto = {
            buffer: cfBg.buffer,
            stockId: `cf-${cfBg.item?.id || i}`,
            stockSource: `cloudflare-${cfBg.item?.model || 'flux'}`,
            stockUrl: cfBg.item?.url || ''
          };
        }
      }
      // 2) Respaldo automático al banco de fotos (Pixabay / Pexels)
      if (!stockPhoto) {
        stockPhoto = await stockFetcher({
          niche: client?.niche || '',
          usedIds: usedStockSet,
          env,
          fetchImpl
        });
      }
    }

    const effectiveMode = tpl ? 'template' : stockPhoto ? 'stock_photo' : 'clean';
    const rendered = await renderEditorialStorySlide({
      ...(tpl ? { templateId: tpl.templateId, presetId: tpl.presetId } : {}),
      imageBuffer: stockPhoto?.buffer || null,
      layout: recipe.layout,
      themeId: recipe.themeId,
      headline: phrase.headline,
      subline: phrase.subline,
      kicker: phrase.kicker,
      highlightWord: phrase.highlightWord,
      cta: phrase.cta,
      brandName: client?.businessName || client?.name || '',
      handle: client?.igHandle || '',
      ruleNumber: (workingMemory.phrases.length % 9) + 1
    });

    const hash = crypto.createHash('sha1').update(`${phrase.headline}|${Date.now()}|${i}`).digest('hex').slice(0, 8);
    const filename = `story-auto-${dayKey(now)}-${String(i + 1).padStart(2, '0')}-${hash}.png`;
    let finalUrl = '';
    if (typeof uploadImageFn === 'function') {
      finalUrl = await uploadImageFn(rendered.buffer, filename);
    }
    if (!finalUrl) continue;

    // Actualizar memoria anti-repetición
    const pKey = normalizePhraseKey(phrase.headline);
    if (pKey) workingMemory.phrases = [pKey, ...workingMemory.phrases.filter(x => x !== pKey)].slice(0, 120);
    workingMemory.layouts = [rendered.layout, ...workingMemory.layouts.filter(x => x !== rendered.layout)].slice(0, 12);
    workingMemory.themes = [rendered.themeId, ...workingMemory.themes.filter(x => x !== rendered.themeId)].slice(0, 12);
    workingMemory.lastVisualMode = effectiveMode;
    if (stockPhoto?.stockId) {
      workingMemory.stockIds = [stockPhoto.stockId, ...workingMemory.stockIds.filter(x => x !== stockPhoto.stockId)].slice(0, 200);
      usedStockSet.add(stockPhoto.stockId);
    }

    const scheduledAt = slots[i];
    if (!scheduledAt) continue;
    createdPosts.push({
      id: `post_st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'story',
      format: 'story',
      targetFormat: 'story',
      title: `${phrase.kicker}: ${phrase.headline}`.slice(0, 80),
      caption: '',
      mediaUrl: finalUrl,
      mediaUrls: [finalUrl],
      status: approvalStatus,
      autoPublish: approvalStatus === 'scheduled',
      publishVia: 'meta_api',
      scheduledAt,
      source: 'story_director',
      aiEngine: phrase.engine,
      storyMeta: {
        visualMode: effectiveMode,
        layoutId: rendered.layout,
        themeId: rendered.themeId,
        category: phrase.kicker,
        stockSource: stockPhoto?.stockSource || '',
        stockId: stockPhoto?.stockId || '',
        ...(tpl ? { templateId: tpl.templateId, templatePreset: tpl.presetId, templateRole: tpl.role } : {}),
        phraseKey: pKey,
        createdDay: dayKey(now)
      },
      createdAt: new Date(now).toISOString()
    });
  }

  return { createdPosts, nextMemory: workingMemory, renderedCount: createdPosts.length };
}
