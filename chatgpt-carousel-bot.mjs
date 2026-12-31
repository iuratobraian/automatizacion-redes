#!/usr/bin/env node
/**
 * chatgpt-carousel-bot.mjs — Bot que genera carruseles editoriales de alto impacto en chatgpt.com
 * usando el perfil real de Google Chrome de cada cliente (KS-<usuario>) vía Playwriter.
 *
 * MÉTODO 2×2 (4 placas en 1 imagen, u 8 placas en 2 imágenes):
 *   En vez de pedir 1 imagen genérica sin texto por placa, le pide a ChatGPT UNA imagen en
 *   cuadrícula 2×2 con 4 placas independientes, tipografía nítida en español dentro de cada placa,
 *   numeración (01/04..04/04) y estética de revista editorial / contraste 80/20 / guía real.
 *   Luego `carousel-grid-splitter.mjs` la corta automáticamente en 4 imágenes 1080×1350
 *   en orden exacto de lectura (arriba-izq → arriba-der → abajo-izq → abajo-der).
 *
 * Uso:
 *   node chatgpt-carousel-bot.mjs --job=<archivo.json> --account=<usuario_ig>
 *
 * Salida por línea:
 *   IMAGE:{"slide":1,"file":"/ruta/slide-1.png","headline":"...","sizeBytes":12345}
 *   LIMIT:{"message":"..."}
 * Códigos de salida:
 *   0 = OK (guardó al menos 2 placas) · 1 = error · 2 = falta iniciar sesión · 3 = límite diario
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath, pathToFileURL } from 'url';
import { callFreeLlmApi } from './llm-router.mjs';
import { pickEditorialArchetype } from './agency-ai-bible.mjs';
import { splitCarouselGridSheet } from './carousel-grid-splitter.mjs';
import { generateCarouselPackageWithAgent, pickChatgptVisualStyle } from './carousel-prompt-agent.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const CHATGPT_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2, LIMIT: 3 };
const CHATGPT_URL = process.env.CHATGPT_APP_URL || 'https://chatgpt.com/';
const IMAGE_TIMEOUT_MS = Number(process.env.CHATGPT_IMAGE_TIMEOUT_MS) || 3 * 60_000;
const LOGIN_WAIT_MS = Number(process.env.CHATGPT_LOGIN_WAIT_MS) || 3 * 60_000;
const MAX_COOLDOWN_MS = 7 * 24 * 60 * 60_000;
export const CHATGPT_DAILY_MAX_GENERATIONS = 5;

function localDayKey(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => console.log(m);

export const CHATGPT_LIMIT_RE = /(reached|hit).{0,35}(limit|quota)|daily limit|l[ií]mite (diario|de im[aá]genes|alcanzado)|try again (later|tomorrow|in \d+)|volv[eé] a intentar(lo)? (m[aá]s tarde|ma[ñn]ana)|upgrade to (plus|pro|business|team).{0,40}(image|create|limit)|prueba gratis de (plus|pro|business|team)|no pod[eé]s generar m[aá]s im[aá]genes|alcanzaste (tu|el) l[ií]mite|l[ií]mite de creaci[oó]n de im[aá]genes|no te quedan (m[aá]s )?generaciones|espera a que se restablezc(a|an)|you'?ve (reached|hit) your (image )?(creation |generation )?limit|no (image )?generations (left|remaining)/i;

const ES_MONTHS = {
  ene: 0, enero: 0, feb: 1, febrero: 1, mar: 2, marzo: 2, abr: 3, abril: 3,
  may: 4, mayo: 4, jun: 5, junio: 5, jul: 6, julio: 6, ago: 7, agosto: 7,
  sep: 8, sept: 8, septiembre: 8, setiembre: 8, oct: 9, octubre: 9,
  nov: 10, noviembre: 10, dic: 11, diciembre: 11
};
const EN_MONTHS = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10,
  dec: 11, december: 11
};

function normalizeLimitText(v, max = 600) {
  if (v == null || typeof v === 'object') return '';
  return String(v)
    .replace(/[\u00a0\u202f\u2007]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function to24Hour(rawHour, rawMin, rawAmpm) {
  let hour = Number(rawHour);
  const min = rawMin !== undefined && rawMin !== '' ? Number(rawMin) : 0;
  if (!Number.isFinite(hour) || !Number.isFinite(min) || min < 0 || min > 59) return null;
  const ap = String(rawAmpm || '').toLowerCase().replace(/[^ap]/g, '');
  if (ap === 'p') {
    if (hour < 1 || hour > 12) return null;
    if (hour < 12) hour += 12;
  } else if (ap === 'a') {
    if (hour < 1 || hour > 12) return null;
    if (hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return { hour, min };
}

export function nextLocalMidnight(now = new Date()) {
  const d = new Date(now.getTime());
  d.setHours(24, 0, 0, 0);
  return d;
}

export function formatChatgptResetLabel(resetAt, now = new Date()) {
  const target = resetAt instanceof Date ? resetAt : new Date(resetAt);
  if (!Number.isFinite(target.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  const hhmm = `${pad(target.getHours())}:${pad(target.getMinutes())}`;
  const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayKey = dayKey(now);
  const tomorrow = new Date(now.getTime());
  tomorrow.setDate(tomorrow.getDate() + 1);
  const targetKey = dayKey(target);
  if (targetKey === todayKey) return `hoy a las ${hhmm}`;
  if (targetKey === dayKey(tomorrow)) return `mañana ${pad(target.getDate())}/${pad(target.getMonth() + 1)} a las ${hhmm}`;
  return `${pad(target.getDate())}/${pad(target.getMonth() + 1)}/${target.getFullYear()} a las ${hhmm}`;
}

/**
 * Extrae la fecha y hora exacta en que ChatGPT indica que se restablece el límite de imágenes.
 * Soporta textos en español e inglés con espacios duros/finos (ej: "mañana a las 12:11\u202fp.m..").
 */
export function parseChatgptLimitResetAt(rawText, now = new Date()) {
  const txt = normalizeLimitText(rawText, 1200);
  if (!txt) return null;
  const nowMs = now.getTime();
  const validFuture = (d) => {
    const ms = d?.getTime?.();
    return Number.isFinite(ms) && ms > nowMs && ms - nowMs <= MAX_COOLDOWN_MS ? d : null;
  };

  // 1. "mañana a las 12:11 p.m." / "hoy a las 14:30"
  const esRel = txt.match(/\b(ma[ñn]ana|hoy)\s+(?:a\s+las?\s+)(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?(?=$|[\s.,;!?)])/i);
  if (esRel) {
    const t = to24Hour(esRel[2], esRel[3], esRel[4]);
    if (t) {
      const d = new Date(now.getTime());
      if (/^ma/i.test(esRel[1])) d.setDate(d.getDate() + 1);
      d.setHours(t.hour, t.min, 0, 0);
      const ok = validFuture(d);
      if (ok) return ok;
    }
  }

  // 2. "tomorrow at 12:11 PM" / "today at 2:30 pm"
  const enRel = txt.match(/\b(tomorrow|today)\s+(?:at\s+)(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?(?=$|[\s.,;!?)])/i);
  if (enRel) {
    const t = to24Hour(enRel[2], enRel[3], enRel[4]);
    if (t) {
      const d = new Date(now.getTime());
      if (/^tom/i.test(enRel[1])) d.setDate(d.getDate() + 1);
      d.setHours(t.hour, t.min, 0, 0);
      const ok = validFuture(d);
      if (ok) return ok;
    }
  }

  // 3. Fecha explícita en español: "el 29 de diciembre a las 12:11 p.m."
  const esDate = txt.match(/\b(\d{1,2})\s+de\s+([a-záéíóú]+)(?:\s+de\s+(\d{4}))?(?:\s+a\s+las?\s+(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?)?(?=$|[\s.,;!?)])/i);
  if (esDate) {
    const key = esDate[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const mon = ES_MONTHS[key];
    const day = Number(esDate[1]);
    if (mon !== undefined && day >= 1 && day <= 31) {
      const year = esDate[3] ? Number(esDate[3]) : now.getFullYear();
      const t = esDate[4] ? to24Hour(esDate[4], esDate[5], esDate[6]) : { hour: 0, min: 0 };
      if (t) {
        const d = new Date(year, mon, day, t.hour, t.min, 0, 0);
        if (!esDate[3] && d.getTime() <= nowMs) d.setFullYear(year + 1);
        const ok = validFuture(d);
        if (ok) return ok;
      }
    }
  }

  // 4. Fecha explícita en inglés: "Dec 29 at 12:11 PM" / "December 29, 2026 at 12:11 PM"
  const enDate = txt.match(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?(?:\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?)?(?=$|[\s.,;!?)])/i);
  if (enDate) {
    const mon = EN_MONTHS[enDate[1].toLowerCase()];
    const day = Number(enDate[2]);
    if (mon !== undefined && day >= 1 && day <= 31) {
      const year = enDate[3] ? Number(enDate[3]) : now.getFullYear();
      const t = enDate[4] ? to24Hour(enDate[4], enDate[5], enDate[6]) : { hour: 0, min: 0 };
      if (t) {
        const d = new Date(year, mon, day, t.hour, t.min, 0, 0);
        if (!enDate[3] && d.getTime() <= nowMs) d.setFullYear(year + 1);
        const ok = validFuture(d);
        if (ok) return ok;
      }
    }
  }

  // 5. Duración relativa: "en 5 horas y 20 minutos", "in 4 hours", "en 45 min", "in 1 day"
  const relHrs = txt.match(/\b(?:en|in)\s+(\d{1,3})\s*(?:horas?|hours?|hrs?|h)(?:\s+(?:y|and)\s+(\d{1,2})\s*(?:minutos?|minutes?|mins?|m))?(?=$|[\s.,;!?)])/i);
  if (relHrs) {
    const ms = (Number(relHrs[1]) * 60 + Number(relHrs[2] || 0)) * 60_000;
    const d = new Date(nowMs + ms);
    const ok = validFuture(d);
    if (ok) return ok;
  }
  const relMin = txt.match(/\b(?:en|in)\s+(\d{1,4})\s*(?:minutos?|minutes?|mins?)(?=$|[\s.,;!?)])/i);
  if (relMin) {
    const d = new Date(nowMs + Number(relMin[1]) * 60_000);
    const ok = validFuture(d);
    if (ok) return ok;
  }
  const relDays = txt.match(/\b(?:en|in)\s+(\d{1,2})\s*(?:d[ií]as?|days?)(?=$|[\s.,;!?)])/i);
  if (relDays) {
    const d = new Date(nowMs + Number(relDays[1]) * 24 * 60 * 60_000);
    const ok = validFuture(d);
    if (ok) return ok;
  }

  // 6. Hora sola con contexto de restablecimiento: "se restablecen a las 12:11 p.m." / "resets at 12:11 PM"
  const timeOnly = txt.match(/(?:restablec(?:e|en|er[áa]n?)|resets?|disponible|available|after|despu[eé]s\s+de|volv[eé]\s+a\s+intentar(?:lo)?|try\s+again).{0,35}?(?:a\s+las?|at)\s+(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?(?=$|[\s.,;!?)])/i);
  if (timeOnly) {
    const t = to24Hour(timeOnly[1], timeOnly[2], timeOnly[3]);
    if (t) {
      const d = new Date(now.getTime());
      d.setHours(t.hour, t.min, 0, 0);
      if (d.getTime() <= nowMs) d.setDate(d.getDate() + 1);
      const ok = validFuture(d);
      if (ok) return ok;
    }
  }

  return null;
}

export function extractChatgptLimitInfo(rawText, now = new Date()) {
  const txt = normalizeLimitText(rawText, 1200);
  if (!txt) return null;
  const m = txt.match(CHATGPT_LIMIT_RE);
  if (!m) return null;
  const idx = m.index ?? 0;
  const start = Math.max(0, idx - 60);
  const end = Math.min(txt.length, idx + 320);
  const snippet = txt.slice(start, end).trim();
  const resetDate = parseChatgptLimitResetAt(snippet, now) || parseChatgptLimitResetAt(txt, now);
  return {
    message: snippet.slice(0, 320) || 'Límite diario de imágenes alcanzado en ChatGPT.',
    resetAt: resetDate ? resetDate.toISOString() : '',
    resetText: resetDate ? formatChatgptResetLabel(resetDate, now) : ''
  };
}

function getLimitStateFile() {
  return process.env.CHATGPT_LIMIT_STATE_FILE || path.join(__dirname, '.agent', 'chatgpt-image-limits.json');
}

function readLimitState() {
  try {
    const raw = JSON.parse(fs.readFileSync(getLimitStateFile(), 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeLimitState(state) {
  const file = getLimitStateFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

function accountKey(account) {
  return String(account || '').replace(/^@/, '').trim().toLowerCase();
}

export function getChatgptCooldown(account, now = new Date()) {
  const key = accountKey(account);
  if (!key) return null;
  const entry = readLimitState()[key];
  if (!entry || !entry.resetAt) return null;
  const untilMs = Date.parse(entry.resetAt);
  if (!Number.isFinite(untilMs) || untilMs <= now.getTime()) return null;
  return {
    message: str(entry.message, 320) || 'ChatGPT alcanzó su límite de imágenes.',
    resetAt: new Date(untilMs).toISOString(),
    resetText: str(entry.resetText, 120) || formatChatgptResetLabel(new Date(untilMs), now)
  };
}

export function getChatgptDailyUsage(account, now = new Date()) {
  const key = accountKey(account);
  const today = localDayKey(now);
  if (!key) return { date: today, count: 0, max: CHATGPT_DAILY_MAX_GENERATIONS };
  const entry = readLimitState()[key];
  const count = entry?.dailyUsage?.date === today ? (Number(entry.dailyUsage.count) || 0) : 0;
  return { date: today, count, max: CHATGPT_DAILY_MAX_GENERATIONS };
}

export function incrementChatgptDailyUsage(account, by = 1, now = new Date()) {
  const key = accountKey(account);
  const today = localDayKey(now);
  if (!key) return { date: today, count: 0, max: CHATGPT_DAILY_MAX_GENERATIONS, persisted: false };
  const delta = Math.max(0, Number(by) || 0);
  try {
    const state = readLimitState();
    const prev = state[key] && typeof state[key] === 'object' ? state[key] : {};
    const prevCount = prev.dailyUsage?.date === today ? (Number(prev.dailyUsage.count) || 0) : 0;
    const nextCount = prevCount + delta;
    state[key] = { ...prev, dailyUsage: { date: today, count: nextCount } };
    writeLimitState(state);
    return { date: today, count: nextCount, max: CHATGPT_DAILY_MAX_GENERATIONS, persisted: true };
  } catch {
    return { date: today, count: CHATGPT_DAILY_MAX_GENERATIONS, max: CHATGPT_DAILY_MAX_GENERATIONS, persisted: false };
  }
}

export function recordChatgptCooldown(account, info = {}, now = new Date()) {
  const key = accountKey(account);
  if (!key) return null;
  const parsedMs = Date.parse(info?.resetAt || '');
  const fallback = nextLocalMidnight(now);
  const untilDate = Number.isFinite(parsedMs) && parsedMs > now.getTime() ? new Date(parsedMs) : fallback;
  const entry = {
    message: normalizeLimitText(info?.message, 320) || 'ChatGPT alcanzó su límite de imágenes.',
    resetAt: untilDate.toISOString(),
    resetText: normalizeLimitText(info?.resetText, 120) || formatChatgptResetLabel(untilDate, now),
    recordedAt: now.toISOString()
  };
  try {
    const state = readLimitState();
    const today = localDayKey(now);
    const prevUsage = state[key]?.dailyUsage?.date === today ? state[key].dailyUsage : null;
    for (const [k, v] of Object.entries(state)) {
      const ms = Date.parse(v?.resetAt || '');
      const hasTodayUsage = v?.dailyUsage?.date === today;
      if ((!Number.isFinite(ms) || ms <= now.getTime()) && !hasTodayUsage) delete state[k];
    }
    state[key] = prevUsage ? { ...entry, dailyUsage: prevUsage } : entry;
    writeLimitState(state);
  } catch {}
  return entry;
}

export function clearChatgptCooldown(account) {
  const key = accountKey(account);
  if (!key) return;
  try {
    const state = readLimitState();
    if (key in state) {
      const today = localDayKey(new Date());
      const prevUsage = state[key]?.dailyUsage?.date === today ? state[key].dailyUsage : null;
      if (prevUsage) {
        state[key] = { dailyUsage: prevUsage };
      } else {
        delete state[key];
      }
      writeLimitState(state);
    }
  } catch {}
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

export function parseChatgptBotStdout(line) {
  const m = String(line || '').trim().match(/^IMAGE:(\{.*\})$/);
  if (!m) return null;
  try {
    const obj = JSON.parse(m[1]);
    if (!obj || typeof obj !== 'object' || !obj.file) return null;
    return {
      slide: Number(obj.slide) || 0,
      file: String(obj.file),
      headline: str(obj.headline, 180),
      sizeBytes: Number(obj.sizeBytes) || 0
    };
  } catch {
    return null;
  }
}

export function parseChatgptLimitEvent(line) {
  const m = String(line || '').trim().match(/^LIMIT:(\{.*\})$/);
  if (!m) return null;
  try {
    const obj = JSON.parse(m[1]);
    if (!obj || typeof obj !== 'object') return null;
    const message = normalizeLimitText(obj.message, 320) || 'Se alcanzó el límite diario de imágenes en ChatGPT.';
    let resetAt = typeof obj.resetAt === 'string' ? obj.resetAt.trim() : '';
    let resetText = normalizeLimitText(obj.resetText, 120);
    if (!resetAt) {
      const parsed = parseChatgptLimitResetAt(message);
      if (parsed) {
        resetAt = parsed.toISOString();
        resetText = resetText || formatChatgptResetLabel(parsed);
      }
    } else if (!resetText) {
      const parsed = new Date(resetAt);
      if (Number.isFinite(parsed.getTime())) resetText = formatChatgptResetLabel(parsed);
    }
    return { message, resetAt, resetText };
  } catch {
    return null;
  }
}

export function parseChatgptLimitLine(line) {
  return parseChatgptLimitEvent(line)?.message || null;
}

/**
 * Construye el prompt maestro para UNA imagen en cuadrícula 2×2 (4 placas con texto en español).
 */
export function buildGridSheetPrompt({
  sheetIndex = 1,
  totalSheets = 1,
  totalSlides = 4,
  slides = [],
  businessName = '',
  handle = '',
  niche = '',
  archetype = null,
  visualStyle = null,
  excludeStyles = []
} = {}) {
  const arch = archetype || pickEditorialArchetype(niche);
  const style = visualStyle && typeof visualStyle === 'object' && visualStyle.opening
    ? visualStyle
    : pickChatgptVisualStyle(excludeStyles);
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

  const brandLine = businessName || handle || niche;
  const handleSuffix = handle && businessName && businessName !== handle ? ` (${handle})` : '';
  return [
    `${style.opening} (2 columnas × 2 filas = 4 placas verticales independientes 4:5 para carrusel de Instagram, todas del mismo tamaño exacto).`,
    `ESTILO VISUAL (${style.name} · ${arch.name}): ${arch.visualDirection}`,
    `PALETA: ${style.palette}`,
    `TIPOGRAFÍA: ${style.typography}`,
    `COMPOSICIÓN: ${style.layout}`,
    `ESTRICTAMENTE PROHIBIDO: luces neón, resplandores cyan/magenta/violeta/fucsia, estética cyberpunk, íconos 3D flotando, símbolos de signos de pregunta brillantes, bordes luminosos, abanicos de billetes, exceso de colores saturados o sobrecarga visual.`,
    `REGLAS ANTI-FALLOS DE TEXTO (CRÍTICO):`,
    `- NUNCA imprimas etiquetas internas ni instrucciones de maquetado como texto visible (PROHIBIDO escribir "ARRIBA-IZQUIERDA", "ARRIBA-DERECHA", "ABAJO-IZQUIERDA", "ABAJO-DERECHA", "PANEL 1", "RUBRO:", "NICHO:", "MARCA:", "ESTILO:" ni la palabra suelta del rubro como "personal").`,
    `- Si mostrás firma de marca o usuario, usá EXACTAMENTE "${brandLine}"${handle ? ` y "${handle}"` : ''} — PROHIBIDO abreviar, inventar o usar usuarios viejos (ej: nunca "@tsshare").`,
    `- 100% español natural correcto: PROHIBIDO mezclar inglés o portugués (nunca "six", "qual", etc.) y revisá letra por letra cada palabra (nunca "TRAPA" por "TRAMPA", nunca cortes palabras como "resultad" o "FINA").`,
    `- Cada titular va COMPLETO y entra cómodo con margen: máximo 7–8 palabras cortas (no pegues preguntas crudas largas como titular).`,
    `- "Deslizá →" aparece UNA SOLA VEZ en la esquina inferior derecha de la portada (01/${String(totalSheets * 4).padStart(2, '0')}). Nunca lo dupliques.`,
    `- La portada (01) SIEMPRE es una portada de gancho con título principal: nunca empieces con "SEÑAL 1" ni "PUNTO 1".`,
    `MARGEN DE SEGURIDAD: Dejá al menos 12% de margen vacío limpio en los 4 lados (arriba, abajo, izquierda y derecha) de CADA una de las 4 placas para que ningún titular, usuario ni pie quede cortado.`,
    `Identidad visual de esta cuenta (solo referencia interna, no imprimir las palabras "MARCA" ni "NICHO"): ${brandLine}${handleSuffix} — tema general: ${niche}.`,
    sheetIndex > 1
      ? `CONTINUIDAD: Esta es la hoja ${sheetIndex}/${totalSheets}. Mantené EXACTAMENTE la misma paleta sobria ("${style.name}"), tipografías y estilo minimalista que la hoja anterior.`
      : `JERARQUÍA: Tipografía limpia en español perfecta, sin errores ortográficos, mucho espacio negativo (aire) y una sola idea protagonista por placa.`,
    `SEPARACIÓN LIMPIA: Las 4 placas están separadas únicamente por una línea divisoria recta muy fina y uniforme en cruz (+ en el centro). No agregues marcos gruesos ni sombras externas.`,
    `NO agregues marcas de agua, NO pongas texto en inglés, NO inventes párrafos largos adicionales.`,
    '',
    panels
  ].join('\n');
}

/**
 * Diseña el plan completo de carrusel (1 hoja = 4 placas, o 2 hojas = 8 placas)
 * usando el Agente IA Armador de Prompts (`carousel-prompt-agent.mjs`), para que
 * cada generación tenga frases y prompt de imagen únicos.
 */
export async function buildChatgptCarouselPlan({
  client = {},
  problems = [],
  llmFn = null,
  sheets = 1,
  slideCount,
  archetype = '',
  provider = 'chatgpt',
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
  fetchImpl = fetch,
  apiKey
} = {}) {
  const effectiveLlm = typeof llmFn === 'function' && llmFn !== callFreeLlmApi ? llmFn : null;
  return generateCarouselPackageWithAgent({
    client,
    provider,
    problems,
    sheets,
    slideCount,
    archetype,
    modelId,
    modelName,
    modelVisual,
    excludeModels,
    avoidTopics,
    avoidPhrases,
    avoidStyles,
    avoidAngles,
    avoidOpenings,
    avoidArchetypes,
    llmFn: effectiveLlm,
    fetchImpl,
    apiKey
  });
}

export const COMPOSER_SEL = '#prompt-textarea, div[contenteditable="true"][id="prompt-textarea"], div[contenteditable="true"][data-composer-markdown], div[contenteditable="true"][role="textbox"], div[contenteditable="true"][aria-label*="Pregunta" i], div[contenteditable="true"][aria-label*="Ask" i], textarea[placeholder*="Message" i], textarea[placeholder*="Pregunta" i], textarea[placeholder*="Mensaje" i], textarea';

export async function findComposer(page, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const loc = page.locator(COMPOSER_SEL);
    const n = await loc.count().catch(() => 0);
    for (let i = 0; i < n; i++) {
      const el = loc.nth(i);
      if (await el.isVisible().catch(() => false)) return el;
    }
    await sleep(400);
  }
  return null;
}

export async function detectAuthOrChallenge(page) {
  try {
    const url = String(page.url() || '');
    if (/auth\.openai\.com|\/auth\/login|login/i.test(url)) return 'login';
    const text = await page.evaluate(() => (document.body?.innerText || '').slice(0, 1500)).catch(() => '');
    if (/verify you are human|checking your browser|just a moment|cloudflare/i.test(text)) return 'challenge';
    const hasLoginBtn = await page.locator('button:has-text("Log in"), button:has-text("Iniciar sesión"), a:has-text("Log in"), [data-testid="login-button"]').first().isVisible().catch(() => false);
    if (hasLoginBtn) return 'login';
    return null;
  } catch {
    return null;
  }
}

/**
 * Verifica que una URL de imagen realmente pertenezca a una generación de ChatGPT/OpenAI
 * y NO a anuncios, resultados web, banners promocionales o sitios externos (Design.com, TikTok, etc.).
 */
export function isLikelyChatgptGeneratedImageUrl(rawSrc) {
  const src = String(rawSrc || '').trim();
  if (!src) return false;
  if (/^data:image\/svg/i.test(src)) return false;
  if (/^data:image\/(png|jpe?g|webp);base64,/i.test(src)) return true;
  if (/^blob:/i.test(src)) return true;
  let parsed;
  try {
    parsed = new URL(src);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();
  // Rechazar recursos estáticos, íconos, avatares y banners de interfaz
  if (/\/(_next|static|assets|favicon|icons?|avatars?|profile|emoji|stickers?|ads?|promo|banner)\b/i.test(pathname)) {
    return false;
  }
  // Hosts legítimos de imágenes generadas por ChatGPT / OpenAI
  if (host === 'oaiusercontent.com' || host.endsWith('.oaiusercontent.com')) return true;
  if (host === 'oaistatic.com' || host.endsWith('.oaistatic.com')) {
    return /\/(images?|files?|estuary|dalle|generated)\b/i.test(pathname);
  }
  if (host === 'chatgpt.com' || host === 'chat.openai.com' || host === 'openai.com' || host.endsWith('.openai.com')) {
    return /\/(backend-api\/estuary|backend-api\/files|backend-api\/public_content|files\/|images\/generated|estuary\/content)/i.test(pathname);
  }
  return false;
}

async function listLargeImageUrls(page, anchorText = '') {
  return page.evaluate((snippet) => {
    const isAllowedSrc = (raw) => {
      const src = String(raw || '').trim();
      if (!src || /^data:image\/svg/i.test(src)) return false;
      if (/^data:image\/(png|jpe?g|webp);base64,/i.test(src)) return true;
      if (/^blob:/i.test(src)) return true;
      let u;
      try { u = new URL(src); } catch { return false; }
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
      const host = u.hostname.toLowerCase();
      const pathname = u.pathname.toLowerCase();
      if (/\/(_next|static|assets|favicon|icons?|avatars?|profile|emoji|stickers?|ads?|promo|banner)\b/i.test(pathname)) {
        return false;
      }
      if (host === 'oaiusercontent.com' || host.endsWith('.oaiusercontent.com')) return true;
      if (host === 'oaistatic.com' || host.endsWith('.oaistatic.com')) {
        return /\/(images?|files?|estuary|dalle|generated)\b/i.test(pathname);
      }
      if (host === 'chatgpt.com' || host === 'chat.openai.com' || host === 'openai.com' || host.endsWith('.openai.com')) {
        return /\/(backend-api\/estuary|backend-api\/files|backend-api\/public_content|files\/|images\/generated|estuary\/content)/i.test(pathname);
      }
      return false;
    };

    const userSel = '[data-message-author-role="user"], [data-user-message-bubble="true"], [data-accepted-prompt-id], [data-content-search-unit-key$=":user"]';
    const turnSel = '[data-response-body], [data-message-author-role="assistant"], [data-testid^="conversation-turn"]';
    const genImgSel = '[data-testid="generated-image-preview"] img, [data-testid="generated-image-gallery"] img, [data-image-preview-tile="true"] img, img[alt^="Imagen generada" i], img[alt^="Generated image" i]';
    let imgs = [...document.querySelectorAll(genImgSel)].filter(img => !img.closest(userSel) && !img.closest('aside, nav, header, footer'));
    for (const turn of document.querySelectorAll(turnSel)) {
      if (turn.getAttribute('data-message-author-role') === 'user' || turn.matches?.(userSel)) continue;
      if (turn.closest('aside, nav, header, footer')) continue;
      for (const img of turn.querySelectorAll('img')) {
        if (img.closest(userSel)) continue;
        imgs.push(img);
      }
    }
    imgs = [...new Set(imgs)];

    // Si conocemos el inicio de nuestro último prompt, solo aceptar imágenes posteriores a ese mensaje
    if (snippet) {
      const clean = snippet.replace(/\s+/g, ' ').trim().slice(0, 48);
      if (clean.length >= 10) {
        const userTurns = [...document.querySelectorAll(userSel)];
        const matching = userTurns.filter(el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().includes(clean));
        const anchor = matching[matching.length - 1] || userTurns[userTurns.length - 1];
        if (anchor) {
          imgs = imgs.filter(img => Boolean(anchor.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING));
        } else {
          // Respaldo si OpenAI cambia de nuevo los atributos del mensaje del usuario:
          // aceptar únicamente imágenes explícitamente marcadas como generadas.
          imgs = imgs.filter(img => img.matches(genImgSel));
        }
      }
    }

    return imgs
      .filter(img => {
        if (img.complete === false) return false;
        // Evitar tarjetas de anuncios, enlaces externos, citas o banners promocionales
        if (img.closest('aside, nav, header, footer, [data-testid*="search" i], [data-testid*="citation" i], [data-testid*="promo" i], [data-testid*="banner" i], [data-testid*="upsell" i]')) {
          return false;
        }
        const isGeneratedNode = img.matches(genImgSel) || Boolean(img.closest('[data-response-body], [data-testid="generated-image-preview"], [data-testid="generated-image-gallery"]'));
        if (!isGeneratedNode && img.closest('[role="link"]')) {
          return false;
        }
        const link = img.closest('a[href]');
        if (link) {
          const href = String(link.getAttribute('href') || '');
          if (/^https?:\/\//i.test(href) && !/^https?:\/\/([^/]+\.)?(oaiusercontent\.com|openai\.com|chatgpt\.com)\b/i.test(href)) {
            return false;
          }
        }
        const w = img.naturalWidth || 0;
        const h = img.naturalHeight || 0;
        if (w < 512 || h < 512) return false;
        const ratio = w / h;
        if (ratio < 0.55 || ratio > 1.85) return false;
        const src = String(img.currentSrc || img.src || '');
        return isAllowedSrc(src);
      })
      .map(img => String(img.currentSrc || img.src || ''));
  }, anchorText).catch(() => []);
}

export async function detectLimitText(page, { includeAssistantTurns = true } = {}) {
  try {
    const candidates = await page.evaluate((includeTurns) => {
      const out = [];
      const userSel = '[data-message-author-role="user"], [data-user-message-bubble="true"], [data-accepted-prompt-id], [data-content-search-unit-key$=":user"]';
      const bannerSel = '[role="alert"], [role="dialog"], [role="status"], [data-testid*="toast" i], [data-testid*="rate-limit" i], [data-testid*="limit" i], .text-token-text-error';
      for (const el of document.querySelectorAll(bannerSel)) {
        const t = (el.innerText || '').trim();
        if (t) out.push(t.slice(0, 1200));
      }
      if (includeTurns) {
        const turnSel = '[data-response-body], [data-message-author-role="assistant"], [data-testid^="conversation-turn"], article';
        const turns = [...document.querySelectorAll(turnSel)].slice(-4);
        for (const el of turns) {
          if (el.getAttribute('data-message-author-role') === 'user' || el.matches?.(userSel)) continue;
          const clone = el.cloneNode(true);
          clone.querySelectorAll(`${userSel}, #prompt-textarea, textarea`).forEach(n => n.remove());
          const t = (clone.innerText || '').trim();
          if (t) out.push(t.slice(-1200));
        }
        const main = document.querySelector('main');
        if (main) {
          const clone = main.cloneNode(true);
          clone.querySelectorAll(`${userSel}, #prompt-textarea, textarea, form`).forEach(n => n.remove());
          const t = (clone.innerText || '').trim();
          if (t) out.push(t.slice(-1600));
        }
      }
      return out;
    }, includeAssistantTurns);
    let best = null;
    for (const raw of candidates || []) {
      const info = extractChatgptLimitInfo(raw);
      if (!info) continue;
      if (info.resetAt) return info;
      if (!best) best = info;
    }
    return best;
  } catch {
    return null;
  }
}

export async function sendPromptToChatgpt(page, promptText) {
  const box = await findComposer(page, 20_000);
  if (!box) throw new Error('No encontré el cuadro de texto en chatgpt.com.');
  await box.click({ timeout: 5000 }).catch(() => {});
  await box.focus().catch(() => {});
  const isTextarea = await box.evaluate(el => el.tagName === 'TEXTAREA').catch(() => false);
  if (isTextarea) {
    await box.fill(promptText, { timeout: 8000 });
  } else {
    await page.keyboard.insertText(promptText);
  }
  await sleep(500);
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  const typedLen = norm(await box.evaluate(el => el.value ?? el.innerText ?? el.textContent ?? '').catch(() => '')).length;
  if (typedLen < Math.min(20, norm(promptText).length)) {
    await box.click({ timeout: 5000 }).catch(() => {});
    await box.evaluate((el, val) => {
      el.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', val);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, promptText).catch(() => {});
    await sleep(400);
    const retryLen = norm(await box.evaluate(el => el.value ?? el.innerText ?? el.textContent ?? '').catch(() => '')).length;
    if (retryLen < Math.min(20, norm(promptText).length)) {
      throw new Error('No se pudo escribir el prompt en el cuadro de chatgpt.com.');
    }
  }
  const sendBtn = page.locator('button[data-testid="send-button"], button[aria-label*="Send" i], button[aria-label*="Enviar" i]').first();
  const btnWaitUntil = Date.now() + 2500;
  let clicked = false;
  while (Date.now() < btnWaitUntil) {
    if (await sendBtn.isVisible().catch(() => false) && await sendBtn.isEnabled().catch(() => false)) {
      await sendBtn.click();
      clicked = true;
      break;
    }
    await sleep(250);
  }
  if (!clicked) {
    await page.keyboard.press('Enter');
  }
}

async function waitForNewImage(page, seenUrls, anchorText = '') {
  const start = Date.now();
  while (Date.now() - start < IMAGE_TIMEOUT_MS) {
    const limitMsg = await detectLimitText(page);
    if (limitMsg) return { limit: limitMsg };
    const urls = await listLargeImageUrls(page, anchorText);
    const fresh = urls.find(u => !seenUrls.has(u));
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
    const b64 = String(imgUrl).split(',')[1] || '';
    const buf = Buffer.from(b64, 'base64');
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

export async function runChatgptCarouselBot(opts = {}) {
  const job = JSON.parse(fs.readFileSync(opts.job, 'utf8'));
  fs.mkdirSync(job.outDir, { recursive: true });
  const sheets = Array.isArray(job.sheets) && job.sheets.length
    ? job.sheets
    : [{
        sheetIndex: 1,
        gridPrompt: buildGridSheetPrompt({
          sheetIndex: 1,
          totalSheets: 1,
          totalSlides: 4,
          slides: (job.slides || []).slice(0, 4),
          businessName: job.clientName,
          niche: job.niche
        }),
        slides: (job.slides || []).slice(0, 4)
      }];

  const account = String(opts.account || '').replace(/^@/, '').trim();
  if (!account) {
    log('❌ Falta el @usuario del cliente para abrir su perfil de Chrome (KS-<usuario>).');
    return CHATGPT_EXIT.ERROR;
  }

  // Verificar antes de abrir Chrome si la cuenta sigue en pausa o alcanzó el tope diario de 5 imágenes
  const activeCooldown = getChatgptCooldown(account);
  if (activeCooldown) {
    const label = activeCooldown.resetText || formatChatgptResetLabel(activeCooldown.resetAt);
    console.log(`LIMIT:${JSON.stringify(activeCooldown)}`);
    log(`🛑 ChatGPT sigue en pausa por límite de imágenes para KS-${account} hasta ${label}. No se envió ninguna solicitud.`);
    return CHATGPT_EXIT.LIMIT;
  }
  const usageBefore = getChatgptDailyUsage(account);
  if (usageBefore.count >= CHATGPT_DAILY_MAX_GENERATIONS) {
    const resetDate = nextLocalMidnight(new Date());
    const payload = {
      message: `Se alcanzó el tope máximo diario de ${CHATGPT_DAILY_MAX_GENERATIONS} imágenes en ChatGPT para KS-${account}.`,
      resetAt: resetDate.toISOString(),
      resetText: formatChatgptResetLabel(resetDate)
    };
    console.log(`LIMIT:${JSON.stringify(payload)}`);
    log(`🛑 ${payload.message} No se envió ninguna solicitud.`);
    return CHATGPT_EXIT.LIMIT;
  }

  const { chromium } = await import('@xmorse/playwright-core');
  const { ensurePlaywriterReady, acquireChromeTurn, getPlaywriterCdpUrl, extensionIdFromCdpUrl, wasOpenedByBot, minimizeChromeWindow, trackOpenedTabs, closeChromeAfterTask } = await import('./playwriter-helper.mjs');
  const releaseTurn = await acquireChromeTurn(`chatgpt-carousel @${account}`, { log });
  let browser = null;
  let tracker = null;
  let keepLoginTab = null;
  let context;
  let page;
  try {
    await ensurePlaywriterReady({ log, account, skipInstagram: true, serviceLabel: 'ChatGPT' });
    const cdpUrl = await getPlaywriterCdpUrl({ account, log, skipInstagram: true, serviceLabel: 'ChatGPT' });
    const extId = extensionIdFromCdpUrl(cdpUrl);
    browser = await chromium.connectOverCDP(cdpUrl);
    context = browser.contexts()[0];
    if (!context) throw new Error('No encontré la ventana de Chrome del perfil del cliente.');
    tracker = trackOpenedTabs(context);
    page = await context.newPage();
    if (process.env.KS_MINIMIZE_CHROME !== '0' && extId && wasOpenedByBot(extId)) {
      await minimizeChromeWindow(context, page, { log });
    }
    log(`🪟 Usando el perfil de Chrome del cliente (KS-${account}) para ChatGPT.`);
  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
    await closeChromeAfterTask(log).catch(() => {});
    throw err;
  }

  let savedSlides = 0;
  try {
    await page.goto(CHATGPT_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await sleep(3000);
    const gate = await detectAuthOrChallenge(page);
    if (gate) {
      const msg = gate === 'challenge'
        ? `ChatGPT pidió verificación humana en el perfil KS-${account}. Abrí Chrome para completarla.`
        : `El perfil KS-${account} necesita iniciar sesión en ChatGPT (espero ${Math.round(LOGIN_WAIT_MS / 60_000)} min).`;
      log(`🔐 ${msg}`);
      try {
        const { notifyBotHelp } = await import('./chrome-profiles.mjs');
        notifyBotHelp({ account, bot: 'ChatGPT', reason: gate === 'challenge' ? 'challenge' : 'login_required', message: msg });
      } catch {}
      await page.bringToFront().catch(() => {});
      const until = Date.now() + LOGIN_WAIT_MS;
      let ready = false;
      while (Date.now() < until) {
        await sleep(5000);
        const stillBlocked = await detectAuthOrChallenge(page);
        if (!stillBlocked && await findComposer(page, 2000)) { ready = true; break; }
      }
      if (!ready) {
        keepLoginTab = page;
        return CHATGPT_EXIT.NEEDS_LOGIN;
      }
      try {
        const { resolveBotHelp } = await import('./chrome-profiles.mjs');
        resolveBotHelp({ account, bot: 'ChatGPT' });
      } catch {}
      log('✅ Sesión de ChatGPT lista: queda guardada en el perfil del cliente.');
    }

    const preLimit = await detectLimitText(page, { includeAssistantTurns: false });
    if (preLimit) {
      const saved = recordChatgptCooldown(account, preLimit);
      const payload = saved ? { message: saved.message, resetAt: saved.resetAt, resetText: saved.resetText } : preLimit;
      console.log(`LIMIT:${JSON.stringify(payload)}`);
      log(`🛑 ChatGPT ya muestra límite de imágenes en pantalla. En pausa hasta ${payload.resetText || 'mañana'}. No se envió la solicitud.`);
      return CHATGPT_EXIT.LIMIT;
    }

    const seen = new Set(await listLargeImageUrls(page));
    const seenHashes = new Set();
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      const sheetNum = Number(sheet.sheetIndex) || (i + 1);
      const curUsage = getChatgptDailyUsage(account);
      if (curUsage.count >= CHATGPT_DAILY_MAX_GENERATIONS) {
        const resetDate = nextLocalMidnight(new Date());
        const payload = {
          message: `Se alcanzó el tope máximo diario de ${CHATGPT_DAILY_MAX_GENERATIONS} imágenes en ChatGPT para KS-${account}.`,
          resetAt: resetDate.toISOString(),
          resetText: formatChatgptResetLabel(resetDate)
        };
        console.log(`LIMIT:${JSON.stringify(payload)}`);
        log(`🛑 ${payload.message} Frenando para no generar de más.`);
        return CHATGPT_EXIT.LIMIT;
      }
      log(`🎨 Generando hoja editorial 2×2 (${sheetNum}/${sheets.length}) en ChatGPT (${curUsage.count + 1}/${CHATGPT_DAILY_MAX_GENERATIONS} del día)...`);
      const promptSnippet = String(sheet.gridPrompt || '').replace(/\s+/g, ' ').trim().slice(0, 48);
      await sendPromptToChatgpt(page, sheet.gridPrompt);
      const savedUsage = incrementChatgptDailyUsage(account, 1);
      if (!savedUsage.persisted) {
        log(`⚠️ No se pudo guardar el contador diario para KS-${account}; continuo con la hoja ya enviada.`);
      }
      const got = await waitForNewImage(page, seen, promptSnippet);
      if (got?.limit) {
        const saved = recordChatgptCooldown(account, got.limit);
        const payload = saved ? { message: saved.message, resetAt: saved.resetAt, resetText: saved.resetText } : got.limit;
        console.log(`LIMIT:${JSON.stringify(payload)}`);
        log(`🛑 ChatGPT alcanzó el límite de imágenes después de ${savedSlides} placa(s). En pausa hasta ${payload.resetText || 'mañana'}.`);
        return CHATGPT_EXIT.LIMIT;
      }
      if (!got?.url) {
        log(`⚠️ No llegó a tiempo la hoja 2×2 #${sheetNum}.`);
        break;
      }
      seen.add(got.url);
      const sheetFile = path.join(job.outDir, `sheet-${sheetNum}.png`);
      try {
        const savedBytes = await saveImageFromPage(page, context, got.url, sheetFile);
        if (savedBytes < 40_000) {
          fs.unlinkSync(sheetFile);
          throw new Error(`Imagen demasiado chica (${savedBytes} bytes): se descarta por seguridad.`);
        }
        const sheetHash = crypto.createHash('sha256').update(fs.readFileSync(sheetFile)).digest('hex');
        if (seenHashes.has(sheetHash)) {
          fs.unlinkSync(sheetFile);
          throw new Error('Imagen duplicada detectada: se descarta para no repetir el mismo archivo.');
        }
        seenHashes.add(sheetHash);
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
        log(`✂️ Hoja ${sheetNum} recortada en ${cutSlides.length} placas 1080×1350 en orden exacto.`);
      } catch (err) {
        log(`⚠️ Error descargando/recortando hoja ${sheetNum}: ${err.message}`);
      }
      if (i + 1 < sheets.length) await sleep(4000);
    }
    log(`✅ Carrusel ChatGPT terminado: ${savedSlides} placa(s) listas.`);
    return savedSlides >= 2 ? CHATGPT_EXIT.OK : CHATGPT_EXIT.ERROR;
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
  runChatgptCarouselBot(parseArgs())
    .then(code => { process.exitCode = code; })
    .catch(err => { console.error(`❌ ChatGPT Carousel Bot: ${err.message}`); process.exitCode = CHATGPT_EXIT.ERROR; });
}
