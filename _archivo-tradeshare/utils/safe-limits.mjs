/**
 * utils/safe-limits.mjs
 * ══════════════════════════════════════════════════════════════════════════
 * Sistema Central de Seguridad, Topes Diarios (Daily Caps) y Prevención de Baneos
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Diseñado bajo las políticas más estrictas de Meta, X y Reddit:
 * 1. NUNCA spam de comentarios ni menciones masivas en publicaciones ajenas.
 * 2. Límites diarios estrictos (Daily Caps) por plataforma.
 * 3. Intervalos mínimos de descanso (Cooldown anti-ráfagas) entre publicaciones.
 * 4. Persistencia en disco (.agent/daily_caps.json).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const CAPS_FILE = path.join(PROJECT_ROOT, '.agent', 'daily_caps.json');

// ─── LÍMITES MÁXIMOS SEGUROS POR PLATAFORMA (24 HORAS) ────────────────────────
export const SAFE_LIMITS = {
  x: {
    name: 'X (Twitter)',
    maxPostsPerDay: 3,           // Máximo 3 tweets propios al día
    minIntervalMinutes: 180,     // Al menos 3 horas de separación entre tweets
    allowColdOutreach: false     // Prohibido comentar en tweets ajenos
  },
  reddit: {
    name: 'Reddit',
    maxPostsPerDay: 1,           // Máximo 1 post de valor por día
    minIntervalMinutes: 720,     // Al menos 12 horas entre posts
    allowColdOutreach: false     // Prohibido spamear comentarios
  },
  instagram_feed: {
    name: 'Instagram Feed',
    maxPostsPerDay: 2,           // Máximo 1 a 2 publicaciones al día
    minIntervalMinutes: 240,     // Al menos 4 horas entre posts
    allowColdOutreach: false
  },
  instagram_story: {
    name: 'Instagram Story',
    maxPostsPerDay: 3,           // Máximo 3 historias al día
    minIntervalMinutes: 120,     // Al menos 2 horas entre historias
    allowColdOutreach: false
  },
  threads: {
    name: 'Threads Feed',
    maxPostsPerDay: 2,           // Máximo 2 hilos propios al día
    minIntervalMinutes: 240,     // Al menos 4 horas entre posts
    allowColdOutreach: false     // CERO spam en posts ajenos
  },
  facebook_page: {
    name: 'Facebook Page',
    maxPostsPerDay: 1,           // Máximo 1 publicación en página oficial
    minIntervalMinutes: 360,
    allowColdOutreach: false     // CERO publicaciones en grupos ajenos
  },
  video_networks: {
    name: 'TikTok / Shorts / Reels',
    maxPostsPerDay: 1,
    minIntervalMinutes: 360,
    allowColdOutreach: false
  }
};

function getTodayKey() {
  const now = new Date();
  return now.toISOString().split('T')[0]; // Formato YYYY-MM-DD
}

function loadCapsData() {
  try {
    if (fs.existsSync(CAPS_FILE)) {
      const data = JSON.parse(fs.readFileSync(CAPS_FILE, 'utf8'));
      const today = getTodayKey();
      if (data.date === today) {
        return data;
      }
    }
  } catch (e) {
    console.warn(`[SAFE-LIMITS] Error leyendo ${CAPS_FILE}: ${e.message}`);
  }

  // Nuevo día o archivo inexistente
  const fresh = {
    date: getTodayKey(),
    counts: {},
    lastPublishTimes: {}
  };
  saveCapsData(fresh);
  return fresh;
}

function saveCapsData(data) {
  try {
    const dir = path.dirname(CAPS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CAPS_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {
    console.error(`[SAFE-LIMITS] Error guardando ${CAPS_FILE}: ${e.message}`);
  }
}

/**
 * Valida si una plataforma tiene autorización para publicar en este momento
 * @param {string} platformKey - 'x' | 'reddit' | 'instagram_feed' | 'instagram_story' | 'threads' | 'facebook_page' | 'video_networks'
 * @returns {{ allowed: boolean, reason?: string, currentCount: number, maxCount: number }}
 */
export function checkPublishPermission(platformKey) {
  const policy = SAFE_LIMITS[platformKey];
  if (!policy) {
    return { allowed: true, currentCount: 0, maxCount: 999 };
  }

  const caps = loadCapsData();
  const currentCount = caps.counts[platformKey] || 0;
  const lastTime = caps.lastPublishTimes[platformKey] || 0;
  const now = Date.now();

  // 1. Verificación de Límite Diario (Daily Cap)
  if (currentCount >= policy.maxPostsPerDay) {
    const reason = `⛔ Límite diario alcanzado para ${policy.name} (${currentCount}/${policy.maxPostsPerDay} publicaciones hoy). Se reactiva automáticamente mañana.`;
    return {
      allowed: false,
      reason,
      currentCount,
      maxCount: policy.maxPostsPerDay
    };
  }

  // 2. Verificación de Cooldown Mínimo (Evitar ráfagas / bursts sospechosos)
  const elapsedMinutes = (now - lastTime) / (1000 * 60);
  if (lastTime > 0 && elapsedMinutes < policy.minIntervalMinutes) {
    const waitMinutes = Math.ceil(policy.minIntervalMinutes - elapsedMinutes);
    const reason = `⏳ Cooldown activo para ${policy.name}: Se debe esperar ${waitMinutes} minutos más para no alertar a los algoritmos.`;
    return {
      allowed: false,
      reason,
      currentCount,
      maxCount: policy.maxPostsPerDay
    };
  }

  return {
    allowed: true,
    currentCount,
    maxCount: policy.maxPostsPerDay
  };
}

/**
 * Registra una publicación completada con éxito
 */
export function recordPublishedAction(platformKey, details = {}) {
  const caps = loadCapsData();
  const current = caps.counts[platformKey] || 0;
  caps.counts[platformKey] = current + 1;
  caps.lastPublishTimes[platformKey] = Date.now();
  saveCapsData(caps);

  const policy = SAFE_LIMITS[platformKey];
  console.log(`[SAFE-LIMITS] ✅ Acción registrada para ${policy ? policy.name : platformKey}. Contador hoy: ${caps.counts[platformKey]}/${policy ? policy.maxPostsPerDay : 'ilimitado'}.`);
}

/**
 * Devuelve el estado actual de todas las redes para el dashboard
 */
export function getSafeLimitsStatus() {
  const caps = loadCapsData();
  const status = {};

  for (const [key, policy] of Object.entries(SAFE_LIMITS)) {
    const count = caps.counts[key] || 0;
    const lastTime = caps.lastPublishTimes[key] || 0;
    status[key] = {
      name: policy.name,
      todayCount: count,
      maxPerDay: policy.maxPostsPerDay,
      remainingToday: Math.max(0, policy.maxPostsPerDay - count),
      lastPublishedAt: lastTime ? new Date(lastTime).toISOString() : null,
      cooldownMinutes: policy.minIntervalMinutes
    };
  }

  return {
    date: caps.date,
    platforms: status
  };
}
