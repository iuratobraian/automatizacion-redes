/**
 * sala-trabajo.mjs — Sala de Trabajo de la agencia Studio KS.
 * ──────────────────────────────────────────────────────────────────────────────
 * Da rostro, nombre propio, rol real, reporte diario y cupo real de uso a cada
 * inteligencia artificial que trabaja dentro del sistema.
 *
 * También coordina la revisión diaria de los jefes:
 *   - Gemini · Director General (Antigravity)
 *   - Claude · Jefe de Control y Arquitectura (Claude Code)
 *
 * Seguridad: NUNCA lee ni devuelve claves, tokens ni datos cifrados de ningún proveedor.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { callFreeLlmApi, readOpenCodeUsage, OPENCODE_FREE_MODELS } from './llm-router.mjs';
import { geminiCoolingDown } from './free-tts.mjs';
import { getEvolutionState } from './evolution-memory.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';

export const FREELLMAPI_DB_PATH = process.env.FREELLMAPI_DB_PATH
  || path.join(os.homedir(), '.config', 'FreeLLMAPI', 'freeapi.db');

export const TEAM_ROSTER = [
  // ── Jefes / Revisores Diarios ──
  {
    id: 'gemini-boss',
    name: 'Gemini',
    displayName: 'Gemini · Director General',
    role: 'Jefe de Revisión y Estrategia',
    area: 'Dirección',
    tier: 'boss',
    photo: '/agency-assets/team/gemini-boss.webp',
    engineLabel: 'Antigravity · Dirección',
    quotaPool: 'google',
    mission: 'Revisa el trabajo del día, controla el rumbo de cada cliente y define las prioridades para seguir automatizando la agencia.'
  },
  {
    id: 'claude-boss',
    name: 'Claude',
    displayName: 'Claude · Jefe de Control',
    role: 'Jefe de Calidad y Arquitectura',
    area: 'Dirección',
    tier: 'boss',
    photo: '/agency-assets/team/claude-boss.svg',
    photoPending: true,
    engineLabel: 'Claude Code · Control',
    quotaPool: 'claude',
    mission: 'Supervisa la calidad de lo entregado, cuida el orden general del sistema y aprueba mejoras estructurales.'
  },

  // ── Especialistas Operativos (roles reales activos hoy en la agencia) ──
  {
    id: 'sofia-mendoza',
    name: 'Sofía Mendoza',
    role: 'Dirección Creativa de Contenido',
    area: 'Contenido',
    tier: 'specialist',
    photo: '/agency-assets/team/sofia-mendoza.webp',
    engineLabel: 'OpenRouter 120B + Gemma 4 + Groq',
    assignedAi: 'OpenRouter',
    llmProfile: 'creative',
    quotaPool: 'openrouter',
    mission: 'Coordina la línea narrativa, el tono y el enfoque editorial de cada reel y carrusel para que todo hable como una marca real.'
  },
  {
    id: 'tomas-herrera',
    name: 'Tomás Herrera',
    role: 'Editor Profesional de Video',
    area: 'Video',
    tier: 'specialist',
    photo: '/agency-assets/team/tomas-herrera.webp',
    engineLabel: 'Fábrica de Reels (esta PC)',
    assignedAi: 'PC local',
    quotaPool: 'local_render',
    mission: 'Arma y graba los reels automáticamente: recorta los mejores tramos, ordena escenas, cuida la zona segura de Instagram y frena piezas defectuosas.'
  },
  {
    id: 'valentina-rios',
    name: 'Valentina Ríos',
    role: 'Guionista Principal',
    area: 'Contenido',
    tier: 'specialist',
    photo: '/agency-assets/team/valentina-rios.webp',
    engineLabel: 'Google Gemma 4 + OpenRouter + Groq',
    assignedAi: 'Gemini / Gemma 4',
    llmProfile: 'script',
    quotaPool: 'google',
    mission: 'Escribe ganchos que frenan el scroll, desarrollo claro, regalos para comentar y descripciones orientadas a consultas.'
  },
  {
    id: 'camila-duarte',
    name: 'Camila Duarte',
    role: 'Diseñadora Gráfica Editorial',
    area: 'Diseño',
    tier: 'specialist',
    photo: '/agency-assets/team/camila-duarte.webp',
    engineLabel: 'ChatGPT Web + OpenRouter (textos)',
    assignedAi: 'ChatGPT Web',
    llmProfile: 'design_copy',
    quotaPool: 'web_chatgpt',
    mission: 'Diseña carruseles limpios de estilo editorial (4 placas por tanda) y prepara cada imagen lista para publicar sin bordes ni cortes.'
  },
  {
    id: 'martin-pereyra',
    name: 'Martín Pereyra',
    role: 'Especialista en Viralidad y Tendencias',
    area: 'Crecimiento',
    tier: 'specialist',
    photo: '/agency-assets/team/martin-pereyra.webp',
    engineLabel: 'OpenRouter 120B + Gemma 4',
    assignedAi: 'OpenRouter',
    llmProfile: 'viral',
    quotaPool: 'openrouter',
    mission: 'Detecta todos los días qué temas, dolores y formatos están funcionando en cada rubro y deja aprendizajes para el resto del equipo.'
  },
  {
    id: 'lucia-navarro',
    name: 'Lucía Navarro',
    role: 'Consultora de Marketing Comercial',
    area: 'Estrategia',
    tier: 'specialist',
    photo: '/agency-assets/team/lucia-navarro.webp',
    engineLabel: 'Groq 120B + Gemma 4 (estrategia)',
    assignedAi: 'Groq',
    llmProfile: 'marketing',
    quotaPool: 'groq',
    mission: 'Propone ángulos de venta sin humo, ideas de campañas y textos pensados para convertir seguidores en conversaciones y clientes.'
  },
  {
    id: 'mateo-alvarez',
    name: 'Mateo Álvarez',
    role: 'Especialista en Anuncios Meta',
    area: 'Estrategia',
    tier: 'specialist',
    photo: '/agency-assets/team/mateo-alvarez.webp',
    engineLabel: 'Meta AI Web + Groq 120B (campañas)',
    assignedAi: 'Meta AI Web',
    llmProfile: 'ads',
    quotaPool: 'web_meta',
    mission: 'Planifica rondas de anuncios y secuencias de video para Meta AI manteniendo continuidad de historia y enfoque comercial.'
  },
  {
    id: 'julieta-morales',
    name: 'Julieta Morales',
    role: 'Atención al Cliente y Soporte',
    area: 'Relación',
    tier: 'specialist',
    photo: '/agency-assets/team/julieta-morales.webp',
    engineLabel: 'Groq Qwen ultra rápido (0.26s)',
    assignedAi: 'Groq',
    llmProfile: 'support',
    quotaPool: 'groq',
    mission: 'Responde mensajes directos con trato cercano y natural, aclara dudas y avisa rápido cuando aparece un cliente interesado.'
  },
  {
    id: 'nicolas-vega',
    name: 'Nicolás Vega',
    role: 'Investigador de Prospectos',
    area: 'Crecimiento',
    tier: 'specialist',
    photo: '/agency-assets/team/nicolas-vega.webp',
    engineLabel: 'OpenRouter Lightning + Groq 20B',
    assignedAi: 'OpenRouter',
    llmProfile: 'prospects',
    quotaPool: 'openrouter',
    mission: 'Encuentra cuentas potenciales para la agencia, evalúa su calidad y redacta primeros contactos personalizados y genuinos.'
  },
  {
    id: 'bruno-acosta',
    name: 'Bruno Acosta',
    role: 'Analista de Crecimiento y Calidad',
    area: 'Crecimiento',
    tier: 'specialist',
    photo: '/agency-assets/team/bruno-acosta.webp',
    engineLabel: 'Groq 120B + Gemma 4 + Gemini',
    assignedAi: 'Groq / Gemma 4',
    llmProfile: 'quality_judge',
    quotaPool: 'groq',
    mission: 'Califica cada reel terminado de 0 a 100 (estándar 80/85), analiza resultados reales y señala qué estilos y horarios rinden mejor.'
  },
  {
    id: 'renata-silva',
    name: 'Renata Silva',
    role: 'Directora de Arte y Material Visual',
    area: 'Diseño',
    tier: 'specialist',
    photo: '/agency-assets/team/renata-silva.webp',
    engineLabel: 'Gemini Web (avatar) + Groq Qwen (visual)',
    assignedAi: 'Gemini Web',
    llmProfile: 'visual_curator',
    quotaPool: 'web_gemini',
    mission: 'Elige clips y fondos acordes a cada rubro (sin escenas absurdas) y coordina la renovación visual de avatares y clones.'
  },
  {
    id: 'diego-ferreyra',
    name: 'Diego Ferreyra',
    role: 'Técnico de Voz y Subtítulos',
    area: 'Video',
    tier: 'specialist',
    photo: '/agency-assets/team/diego-ferreyra.webp',
    engineLabel: 'Voz Principal + Respaldo Gratis + Gemini',
    assignedAi: 'Voz + Gratis',
    quotaPool: 'tts',
    mission: 'Genera locuciones en español rioplatense con cambio automático al respaldo gratuito y sincroniza subtítulos palabra por palabra.'
  },
  {
    id: 'lucas-cabrera',
    name: 'Lucas Cabrera',
    role: 'Programador y Arquitecto de Mejoras',
    area: 'Técnica',
    tier: 'specialist',
    photo: '/agency-assets/team/lucas-cabrera.webp',
    engineLabel: 'OpenCode (auditoría) + Gemma 4 + Groq',
    assignedAi: 'OpenCode + Gemma 4',
    llmProfile: 'auditor',
    quotaPool: 'opencode',
    mission: 'Revisa cuellos de botella, fallas de cupo o pasos manuales y propone mejoras concretas cada día para acercar la agencia al 100% automático.'
  }
];

function arDateKey(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires',
      year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(date);
  } catch {
    return new Date(date).toISOString().slice(0, 10);
  }
}

function isSameArDay(iso, todayKey) {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return arDateKey(d) === todayKey;
}

function monthKeyNow(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

/**
 * Lee uso y cupos REALES desde FreeLLMAPI (solo lectura, nunca lee claves ni datos cifrados).
 */
export async function readFreeLlmQuotaSummary({ dbPath = FREELLMAPI_DB_PATH } = {}) {
    const empty = {
    available: false,
    totalKeys: 0,
    enabledKeys: 0,
    healthyKeys: 0,
    activeCooldowns: 0,
    todayRequests: 0,
    monthRequests: 0,
    monthTokens: 0,
    dailyCapRequests: 0,
    securityCapRequests: 0,
    dailyUtilizationPct: null,
    estimatedDailyCostUsd: 0,
    providers: {}
  };
  if (!dbPath || !fs.existsSync(dbPath)) return empty;

  let db = null;
  try {
    const sqlite = await import('node:sqlite');
    if (typeof sqlite.DatabaseSync !== 'function') return empty;
    db = new sqlite.DatabaseSync(dbPath, { readOnly: true });

    const nowMs = Date.now();
    // Uso del día desde medianoche en Argentina (evita desfasajes si el servidor cambia de huso horario)
    const startOfDayMs = (() => {
      const todayAr = arDateKey();
      const parsed = Date.parse(`${todayAr}T00:00:00-03:00`);
      if (Number.isFinite(parsed)) return parsed;
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    })();
    const curMonth = monthKeyNow();

    // Claves agregadas por plataforma (sin leer encrypted_key, iv, auth_tag ni label)
    const keyRows = db.prepare(`
      SELECT platform,
             COUNT(*) AS total,
             SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS enabled_count,
             SUM(CASE WHEN enabled = 1 AND status = 'healthy' THEN 1 ELSE 0 END) AS healthy_count
      FROM api_keys
      GROUP BY platform
    `).all();

    const usageTodayRows = db.prepare(`
      SELECT platform,
             COUNT(*) AS reqs,
             COALESCE(SUM(tokens), 0) AS toks
      FROM rate_limit_usage
      WHERE created_at_ms >= ?
      GROUP BY platform
    `).all(startOfDayMs);

    const cooldownRows = db.prepare(`
      SELECT platform,
             COUNT(*) AS cnt,
             MAX(expires_at_ms) AS max_exp
      FROM rate_limit_cooldowns
      WHERE expires_at_ms > ?
      GROUP BY platform
    `).all(nowMs);

    const quotaRows = db.prepare(`
      SELECT platform, metric, limit_value, remaining_value, reset_at
      FROM provider_quota_state
      WHERE limit_value IS NOT NULL AND limit_value > 0
    `).all();

    const monthRows = db.prepare(`
      SELECT k.platform AS platform,
             COALESCE(SUM(u.requests), 0) AS reqs,
             COALESCE(SUM(u.tokens), 0) AS toks
      FROM key_monthly_usage u
      JOIN api_keys k ON k.id = u.key_id
      WHERE u.month = ?
      GROUP BY k.platform
    `).all(curMonth);

    // Capacidad real de modelos habilitados por plataforma (solo lectura, sin claves)
    let modelRows = [];
    try {
      modelRows = db.prepare(`
        SELECT platform, model_id, rpd_limit, enabled
        FROM models
        WHERE enabled = 1
      `).all();
    } catch {}

    const providers = {};
    const ensure = (p) => {
      const key = String(p || 'otro').toLowerCase();
      if (!providers[key]) {
        providers[key] = {
          platform: key,
          totalKeys: 0,
          enabledKeys: 0,
          healthyKeys: 0,
          enabledModels: 0,
          dailyCapRequests: 0,
          securityCapRequests: 0,
          dailyUtilizationPct: null,
          todayRequests: 0,
          todayTokens: 0,
          monthRequests: 0,
          monthTokens: 0,
          activeCooldowns: 0,
          cooldownUntil: null,
          limitTotal: 0,
          remainingTotal: 0,
          remainingPct: null,
          resetAt: null
        };
      }
      return providers[key];
    };

    const out = { ...empty, available: true, providers };

    for (const r of keyRows) {
      const p = ensure(r.platform);
      p.totalKeys = Number(r.total) || 0;
      p.enabledKeys = Number(r.enabled_count) || 0;
      p.healthyKeys = Number(r.healthy_count) || 0;
      out.totalKeys += p.totalKeys;
      out.enabledKeys += p.enabledKeys;
      out.healthyKeys += p.healthyKeys;
    }

    for (const r of usageTodayRows) {
      const p = ensure(r.platform);
      p.todayRequests = Number(r.reqs) || 0;
      p.todayTokens = Number(r.toks) || 0;
      out.todayRequests += p.todayRequests;
    }

    for (const r of cooldownRows) {
      const p = ensure(r.platform);
      p.activeCooldowns = Number(r.cnt) || 0;
      p.cooldownUntil = r.max_exp ? new Date(Number(r.max_exp)).toISOString() : null;
      out.activeCooldowns += p.activeCooldowns;
    }

    for (const r of monthRows) {
      const p = ensure(r.platform);
      p.monthRequests = Number(r.reqs) || 0;
      p.monthTokens = Number(r.toks) || 0;
      out.monthRequests += p.monthRequests;
      out.monthTokens += p.monthTokens;
    }

    for (const r of quotaRows) {
      const lim = Number(r.limit_value) || 0;
      const rem = r.remaining_value === null || r.remaining_value === undefined ? null : Math.max(0, Number(r.remaining_value) || 0);
      if (lim <= 0 || rem === null) continue;
      const p = ensure(r.platform);
      p.limitTotal += lim;
      p.remainingTotal += Math.min(rem, lim);
      if (r.reset_at && (!p.resetAt || String(r.reset_at) < String(p.resetAt))) {
        p.resetAt = String(r.reset_at);
      }
    }

    for (const r of modelRows) {
      const p = ensure(r.platform);
      p.enabledModels += 1;
      const rpd = Number(r.rpd_limit) || 0;
      if (rpd > 0 && p.enabledKeys > 0) {
        const cap = rpd * p.enabledKeys;
        if (/prompt-guard|safeguard/i.test(String(r.model_id || ''))) {
          p.securityCapRequests += cap;
        } else {
          p.dailyCapRequests += cap;
        }
      }
    }

    for (const p of Object.values(providers)) {
      if (p.limitTotal > 0) {
        p.remainingPct = Math.max(0, Math.min(100, Math.round((p.remainingTotal / p.limitTotal) * 100)));
      }
      if (p.dailyCapRequests > 0) {
        p.dailyUtilizationPct = Math.min(100, Math.round((p.todayRequests / p.dailyCapRequests) * 1000) / 10);
      }
      out.dailyCapRequests += p.dailyCapRequests;
      out.securityCapRequests += p.securityCapRequests;
    }
    if (out.dailyCapRequests > 0) {
      out.dailyUtilizationPct = Math.min(100, Math.round((out.todayRequests / out.dailyCapRequests) * 1000) / 10);
    }

    return out;
  } catch {
    return empty;
  } finally {
    try { db?.close?.(); } catch {}
  }
}

const PROVIDER_DISPLAY_NAMES = {
  google: 'Gemini y Gemma 4 (Google)',
  groq: 'Groq (ultra rápido)',
  openrouter: 'OpenRouter (creativo y análisis)',
  opencode: 'OpenCode (auditoría)',
  cerebras: 'Cerebras',
  nvidia: 'Nvidia',
  cloudflare: 'Cloudflare',
  mistral: 'Mistral',
  cohere: 'Cohere',
  huggingface: 'Hugging Face',
  github: 'GitHub Models',
  sambanova: 'SambaNova',
  together: 'Together'
};

function friendlyProviderName(key) {
  return PROVIDER_DISPLAY_NAMES[key] || (key.charAt(0).toUpperCase() + key.slice(1));
}

function levelFromPct(pct, cooldowns, enabledKeys) {
  if (enabledKeys === 0) return { level: 'rojo', label: 'Sin cuentas activas', advice: 'Conviene habilitar al menos una cuenta.' };
  if (cooldowns > 0 && (pct === null || pct < 25)) return { level: 'rojo', label: 'En enfriamiento / cupo bajo', advice: 'Mejor bajar el ritmo por hoy.' };
  if (pct !== null && pct < 20) return { level: 'rojo', label: 'Cupo bajo', advice: 'Cuidar el cupo hasta la próxima renovación.' };
  if (cooldowns > 0 || (pct !== null && pct < 55)) return { level: 'amarillo', label: 'Uso moderado', advice: 'Se puede seguir usando a ritmo normal.' };
  return { level: 'verde', label: 'Disponible', advice: 'Hay buen margen para producir más hoy.' };
}

/** Calcula los medidores de cupo amigables para mostrar en Sala de Trabajo. */
export function buildQuotaMeters({ freeLlmSummary, ttsCooldown, db = {}, queueItems = [], todayKey = arDateKey() } = {}) {
  const meters = [];
  const pMap = freeLlmSummary?.providers || {};

  // 1) Pool general de redacción (FreeLLMAPI)
  if (freeLlmSummary?.available) {
    const overallStatus = freeLlmSummary.enabledKeys === 0
      ? { level: 'rojo', label: 'Desconectado', advice: 'Revisar que el pool de IAs esté encendido.' }
      : freeLlmSummary.activeCooldowns >= 4
        ? { level: 'amarillo', label: 'Con rotación activa', advice: 'Algunas cuentas descansan, el pool sigue rotando.' }
        : { level: 'verde', label: 'Operativo', advice: 'Hay buen margen para usar más hoy.' };

    const capDaily = Number(freeLlmSummary.dailyCapRequests) || 0;
    const headroom = capDaily > 0 ? Math.max(0, capDaily - freeLlmSummary.todayRequests) : null;
    const freeLeftPct = capDaily > 0 ? Math.max(0, Math.min(100, Math.round((headroom / capDaily) * 100))) : null;
    meters.push({
      id: 'freellmapi',
      name: 'Pool Central de IAs ($0/día)',
      type: 'automático',
      usedToday: freeLlmSummary.todayRequests,
      usedMonth: freeLlmSummary.monthRequests,
      dailyCapRequests: capDaily,
      headroomToday: headroom,
      estimatedDailyCostUsd: 0,
      accountsText: `${freeLlmSummary.healthyKeys || freeLlmSummary.enabledKeys} de ${freeLlmSummary.enabledKeys} cuentas activas`,
      remainingPct: freeLeftPct,
      detailText: capDaily > 0
        ? `${freeLlmSummary.todayRequests} usados hoy de ~${capDaily.toLocaleString('es-AR')} gratis/día (${freeLeftPct}% libre)`
        : `${freeLlmSummary.todayRequests} pedidos hoy · ${freeLlmSummary.monthRequests} en el mes`,
      ...overallStatus
    });

    // Top proveedores individuales con uso o cupo medido
    const sorted = Object.values(pMap)
      .filter(p => p.enabledKeys > 0 || p.todayRequests > 0 || p.monthRequests > 0)
      .sort((a, b) => (b.todayRequests - a.todayRequests) || (b.monthRequests - a.monthRequests) || (b.enabledKeys - a.enabledKeys))
      .slice(0, 6);

    const ocUsage = readOpenCodeUsage();
    for (const p of sorted) {
      const hasCli = p.platform === 'opencode' && ocUsage.available;
      const noModelsInPool = p.enabledKeys > 0 && p.enabledModels === 0 && p.platform === 'opencode' && !hasCli;
      const st = hasCli
        ? { level: 'verde', label: 'Conectado directo', advice: `OpenCode activo en modo lectura ($0): ${OPENCODE_FREE_MODELS.map(m => m.replace('opencode/', '')).join(', ')}.` }
        : noModelsInPool
          ? { level: 'amarillo', label: 'Sin modelos vinculados', advice: 'Tiene cuentas sanas listas pero 0 modelos activos dentro del pool.' }
          : levelFromPct(p.remainingPct, p.activeCooldowns, p.enabledKeys);
      const pCap = Number(p.dailyCapRequests) || 0;
      const pUsed = hasCli ? (p.todayRequests + ocUsage.todayRequests) : p.todayRequests;
      const pLeftPct = p.remainingPct !== null
        ? p.remainingPct
        : (pCap > 0 ? Math.max(0, Math.min(100, Math.round((Math.max(0, pCap - pUsed) / pCap) * 100))) : null);
      meters.push({
        id: p.platform,
        name: friendlyProviderName(p.platform),
        type: 'proveedor',
        usedToday: pUsed,
        usedMonth: hasCli ? (p.monthRequests + ocUsage.monthRequests) : p.monthRequests,
        dailyCapRequests: pCap,
        enabledModels: hasCli ? Math.max(p.enabledModels, OPENCODE_FREE_MODELS.length) : p.enabledModels,
        estimatedDailyCostUsd: 0,
        accountsText: hasCli
          ? `CLI directo activo (${OPENCODE_FREE_MODELS.length} modelos gratis) · ${p.enabledKeys} cuenta(s) en pool`
          : `${p.enabledKeys} cuenta(s) habilitada(s)` + (p.enabledModels ? ` · ${p.enabledModels} modelo(s)` : ' · 0 modelos en pool') + (p.activeCooldowns ? ` · ${p.activeCooldowns} descansando` : ''),
        remainingPct: pLeftPct,
        resetAt: p.resetAt || p.cooldownUntil || null,
        detailText: hasCli
          ? `${pUsed} usos hoy · ${ocUsage.lastModel ? `último: ${ocUsage.lastModel.replace('opencode/', '')}` : 'listo para auditar ($0)'}`
          : noModelsInPool
            ? '0 usos hoy · falta vincular modelos para aprovechar las 9 cuentas'
            : pCap > 0
              ? `${p.todayRequests} de ~${pCap.toLocaleString('es-AR')}/día (${pLeftPct}% libre · $0)`
              : p.remainingPct !== null
                ? `${p.remainingPct}% disponible · ${p.todayRequests} usos hoy`
                : `${p.todayRequests} usos hoy · ${p.monthRequests} en el mes`,
        ...st
      });
    }
  } else {
    meters.push({
      id: 'freellmapi',
      name: 'Pool Central de IAs (Redacción)',
      type: 'automático',
      usedToday: 0,
      remainingPct: null,
      accountsText: 'No disponible ahora',
      detailText: 'Sin lectura local del pool en este momento',
      level: 'amarillo',
      label: 'Sin conexión local',
      advice: 'El sistema usa los respaldos automáticos.'
    });
  }

  // 2) Voz en off (principal + respaldo gratis)
  meters.push({
    id: 'tts',
    name: 'Voz en Off (Principal + Gratis)',
    type: 'voz',
    usedToday: null,
    remainingPct: ttsCooldown ? 40 : 100,
    accountsText: ttsCooldown ? 'Usando respaldo gratuito rioplatense' : 'Voz principal + respaldo gratis listos',
    detailText: ttsCooldown
      ? `Respaldo activo hasta ${new Date(ttsCooldown.until).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`
      : 'Sin demoras ni cortes de cuota',
    level: ttsCooldown ? 'amarillo' : 'verde',
    label: ttsCooldown ? 'En respaldo gratis' : 'Disponible',
    advice: ttsCooldown ? 'Sigue produciendo normal con la voz gratis.' : 'Capacidad completa para audios hoy.'
  });

  // 3) Herramientas web con sesión — cupo gratuito estimado de 5/6 imágenes o videos diarios c/u
  const clients = Array.isArray(db?.clients) ? db.clients : [];
  const webDailyLimit = 5;
  const metaToday = clients.reduce((n, c) => n + (c.uploads || []).filter(u => u.aiGenerated && isSameArDay(u.createdAt || u.uploadedAt, todayKey)).length, 0);
  const carouselToday = clients.reduce((n, c) => n + (c.posts || []).filter(p => /carrusel|carousel/i.test(String(p.type || p.format || '')) && isSameArDay(p.createdAt, todayKey)).length, 0);
  const avatarToday = clients.reduce((n, c) => n + (c.uploads || []).filter(u => /avatar|clon/i.test(String(u.category || u.tag || u.source || '')) && isSameArDay(u.createdAt || u.uploadedAt, todayKey)).length, 0);
  const rendersToday = (queueItems || []).filter(i => i.status === 'done' && isSameArDay(i.finishedAt, todayKey)).length;

  const webMeter = ({ id, name, used, extraNote, paused }) => {
    const left = Math.max(0, webDailyLimit - used);
    const pct = Math.max(0, Math.min(100, Math.round((left / webDailyLimit) * 100)));
    const level = paused ? 'amarillo' : left === 0 ? 'rojo' : left <= 1 ? 'amarillo' : 'verde';
    const label = paused ? 'Pausada' : left === 0 ? 'Cupo diario agotado' : `${left} de ${webDailyLimit} libres`;
    const advice = paused
      ? 'Activá la ronda cuando quieras producción automática diaria.'
      : left === 0
        ? 'Usaste el límite gratuito estimado (5–6/día). Retoma mañana.'
        : `Límite gratuito estimado: 5–6 por día. ${extraNote}`;
    return {
      id,
      name,
      type: 'web',
      usedToday: used,
      dailyLimit: webDailyLimit,
      remainingPct: pct,
      accountsText: `Usados hoy: ${used} / ${webDailyLimit} (aprox. 5–6 gratis/día)`,
      detailText: `${pct}% disponible · ${left} libre(s) hoy`,
      level,
      label,
      advice
    };
  };

  meters.push(
    webMeter({
      id: 'web_chatgpt',
      name: 'ChatGPT Web (Carruseles)',
      used: carouselToday,
      extraNote: 'Ideal para hojas editoriales de 4 placas.',
      paused: false
    }),
    webMeter({
      id: 'web_meta',
      name: 'Meta AI Web (Videos y Carruseles)',
      used: metaToday,
      extraNote: db?.settings?.metaRound?.enabled ? 'Ronda diaria encendida.' : 'Ronda diaria apagada por defecto.',
      paused: !db?.settings?.metaRound?.enabled
    }),
    webMeter({
      id: 'web_gemini',
      name: 'Gemini Web (Avatar y Mi Clon)',
      used: avatarToday,
      extraNote: 'Usar en tandas cortas para renovar clips.',
      paused: false
    }),
    {
      id: 'local_render',
      name: 'Fábrica de Reels (Esta PC)',
      type: 'local',
      usedToday: rendersToday,
      remainingPct: null,
      accountsText: 'Sin límite de pago (usa la computadora)',
      detailText: `${rendersToday} reel(s) terminados hoy`,
      level: 'verde',
      label: 'Ilimitado local',
      advice: 'Podés producir todos los reels que soporte la PC.'
    },
    {
      id: 'claude',
      name: 'Claude Code (Jefe de Control)',
      type: 'jefe',
      usedToday: null,
      remainingPct: null,
      accountsText: 'Revisión ejecutiva diaria',
      detailText: 'Se consulta en la revisión diaria y auditorías importantes',
      level: 'amarillo',
      label: 'Uso selectivo',
      advice: 'Reservar para revisiones clave para aprovechar al máximo su cupo.'
    }
  );

  return meters;
}

/** Recopila métricas reales de la agencia para el día. */
export function collectAgencyDailyStats({ db = {}, queueItems = [], evolutionState = {}, todayKey = arDateKey() } = {}) {
  const clients = Array.isArray(db?.clients) ? db.clients : [];
  let postsCreatedToday = 0;
  let postsScheduled = 0;
  let postsPublishedToday = 0;
  let postsPendingApproval = 0;
  let uploadsToday = 0;
  let dmsHandledToday = 0;
  let qualityScores = [];
  let lowQualityHeld = 0;

  for (const c of clients) {
    for (const p of (c.posts || [])) {
      if (isSameArDay(p.createdAt, todayKey)) postsCreatedToday++;
      if (p.status === 'scheduled') postsScheduled++;
      if (p.status === 'published' && isSameArDay(p.publishedAt, todayKey)) postsPublishedToday++;
      if (p.status === 'pending_approval') postsPendingApproval++;
      if (p.quality && Number.isFinite(Number(p.quality.score))) {
        qualityScores.push(Number(p.quality.score));
        if (Number(p.quality.score) < 80) lowQualityHeld++;
      }
    }
    for (const u of (c.uploads || [])) {
      if (isSameArDay(u.createdAt || u.uploadedAt, todayKey)) uploadsToday++;
    }
    for (const dm of (c.dms || c.dmMessages || [])) {
      if (dm?.from === 'bot' || dm?.repliedBy === 'ai') {
        if (isSameArDay(dm.at || dm.createdAt, todayKey)) dmsHandledToday++;
      }
    }
  }

  const queuePending = (queueItems || []).filter(i => i.status === 'pending').length;
  const queueRunning = (queueItems || []).filter(i => i.status === 'running').length;
  const queueDoneToday = (queueItems || []).filter(i => i.status === 'done' && isSameArDay(i.finishedAt, todayKey)).length;
  const queueFailed = (queueItems || []).filter(i => i.status === 'failed' || i.status === 'error').length;

  const events = Array.isArray(evolutionState?.events) ? evolutionState.events : [];
  const viralesLearnedToday = events.filter(e => e.kind === 'viral_intelligence' && isSameArDay(e.at || e.createdAt, todayKey)).length;
  const directorLessonsTotal = events.filter(e => e.kind === 'director').length;

  const avgQuality = qualityScores.length
    ? Math.round(qualityScores.reduce((a, b) => a + b, 0) / qualityScores.length)
    : null;

  const prospects = Array.isArray(db?.agencyProspects) ? db.agencyProspects : (Array.isArray(db?.prospects) ? db.prospects : []);
  const prospectsToday = prospects.filter(p => isSameArDay(p.createdAt || p.foundAt, todayKey)).length;

  return {
    todayKey,
    activeClients: clients.filter(c => c.status !== 'archived' && c.status !== 'paused').length,
    postsCreatedToday,
    postsScheduled,
    postsPublishedToday,
    postsPendingApproval,
    uploadsToday,
    dmsHandledToday,
    avgQuality,
    qualityCount: qualityScores.length,
    lowQualityHeld,
    queuePending,
    queueRunning,
    queueDoneToday,
    queueFailed,
    viralesLearnedToday,
    directorLessonsTotal,
    prospectsTotal: prospects.length,
    prospectsToday,
    autoPublishEnabled: Boolean(db?.settings?.contentQueue?.autoPublish),
    metaRoundEnabled: Boolean(db?.settings?.metaRound?.enabled),
    queueEnabled: db?.settings?.contentQueue?.enabled !== false
  };
}

/** Genera ideas reales de mejora (Lucas Cabrera · Programador) basadas en el estado actual. */
export function buildProgrammerIdeas({ stats, freeLlmSummary, ttsCooldown, dismissedIds = [], appliedIds = [] } = {}) {
  const candidates = [];

  if (!stats.autoPublishEnabled) {
    candidates.push({
      id: 'idea-autopublish',
      title: 'Activar publicación automática en los reels con nota alta',
      impact: 'Alto',
      effort: 'Bajo',
      detail: `Hoy hay ${stats.postsPendingApproval} pieza(s) esperando aprobación manual. Activar la aprobación automática con nota 85 o más te acerca al 100% automático sin bajar la vara de calidad.`
    });
  }
  if (!stats.metaRoundEnabled) {
    candidates.push({
      id: 'idea-meta-round',
      title: 'Encender la ronda diaria de videos con Meta AI',
      impact: 'Alto',
      effort: 'Bajo',
      detail: 'La generación diaria de clips de historia está apagada. Encenderla asegura material nuevo todos los días sin depender solo de lo que suban los clientes.'
    });
  }
  if (stats.queueFailed > 0) {
    candidates.push({
      id: 'idea-queue-failed',
      title: 'Revisar las piezas frenadas en la cola de producción',
      impact: 'Alto',
      effort: 'Medio',
      detail: `Se detectaron ${stats.queueFailed} pedido(s) con error reciente. Revisarlos permite que ningún video subido quede sin transformar en reel.`
    });
  }
  const oc = freeLlmSummary?.providers?.opencode;
  const ocUsageNow = readOpenCodeUsage();
  if (oc && oc.enabledKeys > 0 && oc.enabledModels === 0 && !ocUsageNow.available) {
    candidates.push({
      id: 'idea-activate-opencode',
      title: `Activar modelos de OpenCode para aprovechar sus ${oc.enabledKeys} cuentas gratis`,
      impact: 'Alto',
      effort: 'Bajo',
      detail: `Hoy hay ${oc.enabledKeys} cuentas de OpenCode activas y sanas pero 0 modelos vinculados dentro del pool, así que no reciben trabajo de la app. Vincularlos suma respaldo y potencia extra a costo $0.`
    });
  }
  if (freeLlmSummary?.dailyCapRequests >= 1000 && freeLlmSummary.todayRequests < freeLlmSummary.dailyCapRequests * 0.1) {
    candidates.push({
      id: 'idea-use-idle-quota',
      title: 'Subir la producción diaria para aprovechar el cupo gratis sobrante',
      impact: 'Alto',
      effort: 'Bajo',
      detail: `Hoy se usaron ${freeLlmSummary.todayRequests} pedidos de ~${freeLlmSummary.dailyCapRequests.toLocaleString('es-AR')} disponibles gratis/día (costo $0). Hay más del 90% libre para producir más guiones, analizar tendencias, preparar contactos y auditar calidad cada día.`
    });
  }
  if (freeLlmSummary?.activeCooldowns > 0) {
    candidates.push({
      id: 'idea-balance-quota',
      title: 'Repartir mejor la carga en cuentas de IA que entran en descanso',
      impact: 'Medio',
      effort: 'Medio',
      detail: `Hoy hay ${freeLlmSummary.activeCooldowns} cuenta(s) en pausa temporal por uso. Sumar una cuenta gratuita extra o repartir horarios evita demoras en horas pico.`
    });
  }
  if (ttsCooldown) {
    candidates.push({
      id: 'idea-voice-balance',
      title: 'Usar la voz gratis como primera opción en borradores y pruebas',
      impact: 'Medio',
      effort: 'Bajo',
      detail: 'La voz principal está en pausa temporal y el respaldo gratis está trabajando bien. Reservar la voz principal solo para piezas finales ahorra mucho cupo.'
    });
  }
  if (stats.postsPendingApproval >= 5) {
    candidates.push({
      id: 'idea-batch-approve',
      title: 'Aprobación en lote de piezas con nota superior a 85',
      impact: 'Medio',
      effort: 'Bajo',
      detail: `Se acumularon ${stats.postsPendingApproval} piezas pendientes de aprobación. Un paso rápido en lote te ahorra tiempo todos los días.`
    });
  }
  candidates.push({
    id: 'idea-claude-portrait',
    title: 'Completar el retrato fotográfico de Claude (Jefe de Control)',
    impact: 'Bajo',
    effort: 'Bajo',
    detail: 'Ya están listas las 14 fotos reales de estudio del equipo. Cuando se libere el cupo de generación de imágenes, sumamos la foto de Claude para que los 15 queden iguales.'
  });
  candidates.push({
    id: 'idea-single-director-ui',
    title: 'Mostrar el estado del Director unificado en la Fábrica',
    impact: 'Medio',
    effort: 'Bajo',
    detail: 'La cabeza única del Director ya coordina al equipo interno. Agregar un cartel simple de estado dentro de la Fábrica te deja ver de un vistazo qué especialistas están activos.'
  });

  const dismissed = new Set(dismissedIds);
  const applied = new Set(appliedIds);
  return candidates
    .filter(i => !dismissed.has(i.id))
    .map(i => ({ ...i, status: applied.has(i.id) ? 'aplicada' : 'pendiente' }));
}

/** Construye el reporte diario de cada miembro del equipo con datos reales. */
export function buildMemberReports({ stats, quotas, evolutionState = {}, db = {} } = {}) {
  const quotaById = new Map((quotas || []).map(q => [q.id, q]));
  const totalEvents = Array.isArray(evolutionState?.events) ? evolutionState.events.length : 0;
  const pickQuota = (id) => quotaById.get(id) || quotaById.get('freellmapi') || null;

  return TEAM_ROSTER.filter(m => m.tier === 'specialist').map(member => {
    const q = pickQuota(member.quotaPool);
    let status = 'activo';
    let todayCount = 0;
    let summary = 'Listo para recibir trabajo hoy.';
    const highlights = [];
    let needsAttention = '';

    switch (member.id) {
      case 'sofia-mendoza':
        todayCount = stats.postsCreatedToday;
        summary = stats.postsCreatedToday > 0
          ? `Coordinó el enfoque y estilo de ${stats.postsCreatedToday} pieza(s) hoy.`
          : 'Mantiene activo el manual creativo y esperando nuevos videos o temas.';
        highlights.push(`Manual único de agencia activo`, `${stats.directorLessonsTotal} aprendizajes acumulados`);
        break;
      case 'tomas-herrera':
        todayCount = stats.queueDoneToday;
        status = stats.queueFailed > 0 ? 'atención' : (stats.queueRunning > 0 ? 'activo' : (stats.queuePending > 0 ? 'activo' : 'en espera'));
        summary = stats.queueDoneToday > 0
          ? `Editó y terminó ${stats.queueDoneToday} reel(s) hoy.`
          : (stats.queuePending > 0 ? `Tiene ${stats.queuePending} video(s) en fila para editar.` : 'Sin videos nuevos esperando edición en este momento.');
        highlights.push(`Pendientes en cola: ${stats.queuePending}`, `En proceso ahora: ${stats.queueRunning}`);
        if (stats.queueFailed > 0) needsAttention = `${stats.queueFailed} pedido(s) fallaron y esperan revisión.`;
        break;
      case 'valentina-rios':
        todayCount = stats.uploadsToday + stats.postsCreatedToday;
        summary = todayCount > 0
          ? `Preparó ideas y guiones para ${todayCount} pieza(s) del día.`
          : 'Lista para escribir ganchos y guiones apenas entre material nuevo.';
        highlights.push('Conectada al aprendizaje vivo de cada rubro', 'Reglas anti-relleno activas');
        break;
      case 'camila-duarte':
        todayCount = q?.usedToday || 0;
        status = todayCount > 0 ? 'activo' : 'en espera';
        summary = todayCount > 0
          ? `Entregó ${todayCount} carrusel(es) editorial(es) hoy.`
          : 'Esperando la próxima tanda de carruseles para diseñar.';
        highlights.push('Formato editorial limpio 4 placas', 'Recorte automático listo para Instagram');
        break;
      case 'martin-pereyra':
        todayCount = stats.viralesLearnedToday;
        summary = stats.viralesLearnedToday > 0
          ? `Registró ${stats.viralesLearnedToday} aprendizaje(s) de tendencias hoy.`
          : 'Monitoreando los rubros activos para la próxima lectura diaria.';
        highlights.push(`${totalEvents} registros totales en memoria evolutiva`, 'Comparte hallazgos con guion y diseño');
        break;
      case 'lucia-navarro':
        todayCount = stats.postsCreatedToday;
        summary = 'Asesorando ángulos comerciales, ofertas claras y mensajes orientados a consultas.';
        highlights.push('Rol comercial separado de la corrección de calidad', 'Alineada al tono real de cada cliente');
        break;
      case 'mateo-alvarez':
        status = stats.metaRoundEnabled ? 'activo' : 'pausado';
        todayCount = q?.usedToday || 0;
        summary = stats.metaRoundEnabled
          ? `Ronda diaria activa (${todayCount} clip(s) generados hoy).`
          : 'Ronda diaria en pausa hasta que decidas activarla.';
        highlights.push('Guiones de campaña con continuidad entre clips', 'Marca automáticamente contenido creado con IA');
        if (!stats.metaRoundEnabled) needsAttention = 'Ronda diaria apagada por defecto.';
        break;
      case 'julieta-morales':
        todayCount = stats.dmsHandledToday;
        status = stats.dmsHandledToday > 0 ? 'activo' : 'en espera';
        summary = stats.dmsHandledToday > 0
          ? `Atendió ${stats.dmsHandledToday} mensaje(s) directo(s) con tono humano hoy.`
          : 'Atenta a los próximos mensajes para responder con trato cercano.';
        highlights.push('Respuestas cortas sin tono robótico', 'Detecta oportunidades listas para cerrar');
        break;
      case 'nicolas-vega':
        todayCount = stats.prospectsToday;
        summary = stats.prospectsToday > 0
          ? `Sumó ${stats.prospectsToday} prospecto(s) nuevos hoy (${stats.prospectsTotal} en cartera).`
          : `${stats.prospectsTotal} prospecto(s) en cartera listos para seguimiento.`;
        highlights.push('Primer contacto personalizado', 'Sin plantillas genéricas');
        break;
      case 'bruno-acosta':
        todayCount = stats.qualityCount;
        status = stats.lowQualityHeld > 0 ? 'atención' : 'activo';
        summary = stats.avgQuality !== null
          ? `Control de calidad activo: promedio ${stats.avgQuality}/100 sobre ${stats.qualityCount} pieza(s).`
          : 'Estándar unificado 80/85 activo y listo para calificar próximos reels.';
        highlights.push(`Estándar mínimo: 80 · Aprobación auto: 85`, `Esperando visto bueno: ${stats.postsPendingApproval}`);
        if (stats.lowQualityHeld > 0) needsAttention = `${stats.lowQualityHeld} pieza(s) quedaron frenadas por calidad menor a 80.`;
        break;
      case 'renata-silva':
        todayCount = q?.usedToday || 0;
        summary = 'Cuida que cada fondo, clip y avatar encaje de verdad con la emoción y el rubro del cliente.';
        highlights.push('Filtro visual contra escenas absurdas', 'Coordinación de Avatar y Mi Clon');
        break;
      case 'diego-ferreyra':
        status = q?.level === 'amarillo' ? 'atención' : 'activo';
        summary = q?.level === 'amarillo'
          ? 'Trabajando normal con la voz gratuita en español rioplatense mientras descansa la voz principal.'
          : 'Voz principal y respaldo gratuito listos, con subtítulos palabra por palabra.';
        highlights.push('Cambio automático sin cortar tandas', 'Subtítulos sincronizados al audio');
        if (q?.level === 'amarillo') needsAttention = 'Voz principal en descanso temporal; respaldo gratis activo.';
        break;
      case 'lucas-cabrera':
        summary = 'Audita el sistema todos los días y deja propuestas listas para automatizar todavía más la agencia.';
        highlights.push('Cabeza única del Director instalada', 'Relevos automáticos y límites de tiempo activos');
        break;
    }

    return {
      ...member,
      status,
      todayCount,
      summary,
      highlights,
      needsAttention,
      quota: q ? {
        name: q.name,
        level: q.level,
        label: q.label,
        remainingPct: q.remainingPct,
        detailText: q.detailText,
        advice: q.advice
      } : null
    };
  });
}

function buildOperationalAlerts({ stats, quotas = [], freeLlmSummary, ocConnected } = {}) {
  const alerts = [];
  if (stats.queueFailed > 0) {
    alerts.push({
      id: 'al-queue-failed',
      severity: 'Crítica',
      sector: 'Video',
      specialist: 'Tomás Herrera',
      specialistId: 'tomas-herrera',
      title: `${stats.queueFailed} pedido(s) frenados en la cola de producción`,
      detail: 'La Fábrica de Reels detectó errores recientes al procesar material. Revisalos para destrabar la tanda.',
      actionLabel: 'Ver informe de Tomás',
      resolved: false
    });
  }
  if (stats.lowQualityHeld > 0) {
    alerts.push({
      id: 'al-low-quality',
      severity: 'Crítica',
      sector: 'Crecimiento',
      specialist: 'Bruno Acosta',
      specialistId: 'bruno-acosta',
      title: `${stats.lowQualityHeld} pieza(s) retenidas por calidad menor a 80 puntos`,
      detail: `Promedio actual: ${stats.avgQuality ?? '—'}/100 sobre ${stats.qualityCount} pieza(s) evaluadas. Conviene ajustar guion o aprobar en lote las de nota alta.`,
      actionLabel: 'Ver informe de Bruno',
      resolved: false
    });
  }
  for (const q of quotas) {
    if (q.type === 'web' && q.usedToday >= (q.dailyLimit || 5) && q.id !== 'web_meta') {
      alerts.push({
        id: `al-quota-${q.id}`,
        severity: 'Atención',
        sector: q.id === 'web_chatgpt' ? 'Diseño' : 'Diseño',
        specialist: q.id === 'web_chatgpt' ? 'Camila Duarte' : 'Renata Silva',
        specialistId: q.id === 'web_chatgpt' ? 'camila-duarte' : 'renata-silva',
        title: `Cupo diario agotado en ${q.name}`,
        detail: `${q.accountsText}. Retoma mañana o usá el respaldo configurado.`,
        actionLabel: 'Abrir Configuración',
        goTab: 'config',
        resolved: false
      });
    }
  }
  if (!stats.metaRoundEnabled) {
    alerts.push({
      id: 'al-meta-paused',
      severity: 'Atención',
      sector: 'Estrategia',
      specialist: 'Mateo Álvarez',
      specialistId: 'mateo-alvarez',
      title: 'Ronda diaria de videos con Meta AI apagada',
      detail: 'Está pausada por defecto. Encenderla desde Configuración asegura clips nuevos cada día.',
      actionLabel: 'Ir a Configuración',
      goTab: 'config',
      resolved: false
    });
  }
  if (!stats.autoPublishEnabled && stats.postsPendingApproval >= 5) {
    alerts.push({
      id: 'al-pending-approval',
      severity: 'Atención',
      sector: 'Crecimiento',
      specialist: 'Bruno Acosta',
      specialistId: 'bruno-acosta',
      title: `${stats.postsPendingApproval} piezas esperando visto bueno manual`,
      detail: 'Activá la publicación automática con nota ≥ 85 para acercarte al 100% automático.',
      actionLabel: 'Ir a Configuración',
      goTab: 'config',
      resolved: false
    });
  }
  if (ocConnected) {
    alerts.push({
      id: 'al-opencode-ready',
      severity: 'Resuelta',
      sector: 'Técnica',
      specialist: 'Lucas Cabrera',
      specialistId: 'lucas-cabrera',
      title: 'OpenCode conectado y operativo a costo $0',
      detail: `Modelos gratuitos activos: ${OPENCODE_FREE_MODELS.map(m => m.replace('opencode/', '')).join(', ')}.`,
      actionLabel: 'Ver informe',
      resolved: true
    });
  }
  if ((freeLlmSummary?.todayRequests || 0) > 0) {
    alerts.push({
      id: 'al-pool-ok',
      severity: 'Resuelta',
      sector: 'Contenido',
      specialist: 'Valentina Ríos',
      specialistId: 'valentina-rios',
      title: `${freeLlmSummary.todayRequests} pedido(s) atendidos hoy por el Pool Central ($0/día)`,
      detail: `${freeLlmSummary.enabledKeys} cuentas activas rotando entre Groq, Google (Gemini/Gemma 4) y OpenRouter.`,
      actionLabel: 'Ver cupos',
      goTab: 'cupos',
      resolved: true
    });
  }
  return alerts;
}

function readHistory(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object'
      ? {
          reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
          dismissedIdeas: Array.isArray(parsed.dismissedIdeas) ? parsed.dismissedIdeas : [],
          appliedIdeas: Array.isArray(parsed.appliedIdeas) ? parsed.appliedIdeas : []
        }
      : { reviews: [], dismissedIdeas: [], appliedIdeas: [] };
  } catch {
    return { reviews: [], dismissedIdeas: [], appliedIdeas: [] };
  }
}

function writeHistory(filePath, state) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const trimmed = {
    reviews: (state.reviews || []).slice(-30),
    dismissedIdeas: [...new Set(state.dismissedIdeas || [])].slice(-100),
    appliedIdeas: [...new Set(state.appliedIdeas || [])].slice(-100)
  };
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2));
  fs.renameSync(tmp, filePath);
  return trimmed;
}

export function createSalaTrabajoService({
  historyPath,
  freeLlmDbPath = FREELLMAPI_DB_PATH,
  callLlmFn = callFreeLlmApi
} = {}) {
  function pickDailyBoss(date = new Date()) {
    const day = Number(arDateKey(date).slice(-2)) || 1;
    return day % 2 === 0 ? 'claude-boss' : 'gemini-boss';
  }

  async function getSnapshot({ db = {}, queueItems = [], now = new Date() } = {}) {
    const todayKey = arDateKey(now);
    const evolutionState = (() => { try { return getEvolutionState(); } catch { return { events: [] }; } })();
    const freeLlmSummary = await readFreeLlmQuotaSummary({ dbPath: freeLlmDbPath });
    const ttsCooldown = (() => { try { return geminiCoolingDown(); } catch { return null; } })();
    const stats = collectAgencyDailyStats({ db, queueItems, evolutionState, todayKey });
    const quotas = buildQuotaMeters({ freeLlmSummary, ttsCooldown, db, queueItems, todayKey });
    const memberReports = buildMemberReports({ stats, quotas, evolutionState, db });
    const history = historyPath ? readHistory(historyPath) : { reviews: [], dismissedIdeas: [], appliedIdeas: [] };
    const programmerIdeas = buildProgrammerIdeas({
      stats,
      freeLlmSummary,
      ttsCooldown,
      dismissedIds: history.dismissedIdeas,
      appliedIds: history.appliedIdeas
    });

    const ocUsage = readOpenCodeUsage();
    const ocConnected = Boolean(ocUsage.available || (freeLlmSummary?.providers?.opencode?.enabledModels || 0) > 0);
    const alerts = buildOperationalAlerts({ stats, quotas, freeLlmSummary, ocConnected });
    const officeSettings = {
      autoPublish: Boolean(db?.settings?.contentQueue?.autoPublish),
      autoApproveScore: Number(db?.settings?.contentQueue?.autoApproveScore) || 85,
      minScore: Number(db?.settings?.contentQueue?.minScore) || 80,
      metaRoundEnabled: Boolean(db?.settings?.metaRound?.enabled),
      reviewSchedule: String(db?.settings?.salaTrabajo?.reviewSchedule || '09:00'),
      sectors: db?.settings?.salaTrabajo?.sectors || {}
    };

    const bosses = TEAM_ROSTER.filter(m => m.tier === 'boss').map(boss => {
      const latest = [...history.reviews].reverse().find(r => r.bossId === boss.id) || null;
      return { ...boss, latestReview: latest };
    });

    const todayReview = [...history.reviews].reverse().find(r => r.dateKey === todayKey) || null;
    const attentionCount = memberReports.filter(m => m.status === 'atención' || m.status === 'pausado').length;

    return {
      ok: true,
      dateKey: todayKey,
      updatedAt: now.toISOString(),
      nextAutoBoss: pickDailyBoss(now),
      stats,
      attentionCount,
      bosses,
      todayReview,
      reviewsHistory: [...history.reviews].reverse().slice(0, 14),
      quotas,
      alerts,
      settings: officeSettings,
      dailyBudget: {
        estimatedDailyCostUsd: 0,
        dailyCapRequests: Number(freeLlmSummary?.dailyCapRequests) || 0,
        securityCapRequests: Number(freeLlmSummary?.securityCapRequests) || 0,
        todayRequests: (Number(freeLlmSummary?.todayRequests) || 0) + (ocUsage.todayRequests || 0),
        headroomRequests: Math.max(0, (Number(freeLlmSummary?.dailyCapRequests) || 0) - (Number(freeLlmSummary?.todayRequests) || 0)),
        utilizationPct: freeLlmSummary?.dailyUtilizationPct ?? null,
        openCodeReady: ocConnected,
        openCodeUsage: ocUsage
      },
      members: memberReports,
      programmerIdeas
    };
  }

  async function runBossReview({ bossId = '', db = {}, queueItems = [], now = new Date(), origin = 'manual' } = {}) {
    const chosenId = bossId === 'claude-boss' || bossId === 'gemini-boss' ? bossId : pickDailyBoss(now);
    const boss = TEAM_ROSTER.find(m => m.id === chosenId) || TEAM_ROSTER[0];
    const snap = await getSnapshot({ db, queueItems, now });
    const s = snap.stats;

    let score = 84;
    if (s.queueFailed > 0) score -= Math.min(18, s.queueFailed * 6);
    if (!s.autoPublishEnabled) score -= 4;
    if (!s.metaRoundEnabled) score -= 4;
    if (s.lowQualityHeld > 0) score -= Math.min(10, s.lowQualityHeld * 3);
    if (s.avgQuality !== null && s.avgQuality >= 85) score += 6;
    if (s.postsPublishedToday > 0) score += 4;
    score = Math.max(40, Math.min(98, score));

    const fallbackReview = {
      score,
      verdict: score >= 85 ? 'Agencia firme y bien encaminada' : score >= 70 ? 'Funcionando bien, con puntos claros para ajustar' : 'Requiere atención en tareas frenadas',
      wentWell: [
        `El equipo operativo cuenta con ${snap.members.filter(m => m.status === 'activo').length} especialistas activos bajo la cabeza única del Director.`,
        s.avgQuality !== null
          ? `La calidad promedio revisada es de ${s.avgQuality}/100 con estándar 80/85.`
          : 'El estándar de calidad unificado 80/85 y los relevos entre IAs están listos para operar.',
        snap.quotas[0]?.label ? `Capacidad central del día: ${snap.quotas[0].label} (${snap.quotas[0].detailText}).` : 'Respaldos automáticos de texto y voz disponibles.'
      ],
      alerts: [
        ...(s.queueFailed > 0 ? [`Hay ${s.queueFailed} pedido(s) frenados en la cola de producción.`] : []),
        ...(!s.autoPublishEnabled ? ['La publicación automática sigue apagada (los reels esperan visto bueno manual).'] : []),
        ...(!s.metaRoundEnabled ? ['La ronda diaria de videos con Meta AI está apagada.'] : []),
        ...(s.lowQualityHeld > 0 ? [`${s.lowQualityHeld} pieza(s) fueron retenidas por no llegar a 80 puntos.`] : [])
      ].slice(0, 4),
      nextSteps: snap.programmerIdeas.filter(i => i.status === 'pendiente').slice(0, 3).map(i => i.title)
    };
    if (!fallbackReview.alerts.length) fallbackReview.alerts.push('Sin alertas críticas hoy.');
    if (!fallbackReview.nextSteps.length) fallbackReview.nextSteps.push('Seguir midiendo rendimiento de los próximos reels.');

    let finalReview = fallbackReview;
    try {
      const compactBrief = {
        fecha: snap.dateKey,
        clientesActivos: s.activeClients,
        reelsTerminadosHoy: s.queueDoneToday,
        pendientesEnCola: s.queuePending,
        fallosEnCola: s.queueFailed,
        esperandoAprobacion: s.postsPendingApproval,
        publicadosHoy: s.postsPublishedToday,
        calidadPromedio: s.avgQuality,
        publicacionAutomatica: s.autoPublishEnabled,
        rondaMetaAI: s.metaRoundEnabled,
        dmsAtendidosHoy: s.dmsHandledToday,
        prospectosHoy: s.prospectsToday,
        ideasPendientes: snap.programmerIdeas.filter(i => i.status === 'pendiente').slice(0, 4).map(i => i.title)
      };
      const llmRes = await callLlmFn({
        systemPrompt: buildTrainedSystemPrompt('system_auditor', {
          extraRules: `Sos ${boss.displayName} (${boss.role}) de una agencia de marketing digital. Escribí la revisión diaria ejecutiva en español rioplatense claro, simple y directo. PROHIBIDO usar tecnicismos, nombres de archivos, códigos ni jerga de programación. Respondé SOLO JSON válido.`
        }),
        userPrompt: `Datos reales de hoy: ${JSON.stringify(compactBrief)}\nDevolvé SOLO: {"score":0-100,"verdict":"frase corta","wentWell":["máx 3 puntos cortos"],"alerts":["máx 3 alertas reales o Sin alertas críticas hoy"],"nextSteps":["máx 3 acciones concretas para automatizar más mañana"]}`,
        profile: 'creative',
        temperature: 0.4,
        maxTokens: 500,
        json: true,
        timeoutMs: 25_000
      });
      const parsed = llmRes?.json;
      if (parsed && typeof parsed.verdict === 'string' && Array.isArray(parsed.wentWell) && parsed.wentWell.length) {
        finalReview = {
          score: Number.isFinite(Number(parsed.score)) ? Math.max(40, Math.min(100, Math.round(Number(parsed.score)))) : score,
          verdict: String(parsed.verdict).slice(0, 140),
          wentWell: parsed.wentWell.map(x => String(x || '').trim()).filter(Boolean).slice(0, 3),
          alerts: (Array.isArray(parsed.alerts) ? parsed.alerts : fallbackReview.alerts).map(x => String(x || '').trim()).filter(Boolean).slice(0, 4),
          nextSteps: (Array.isArray(parsed.nextSteps) ? parsed.nextSteps : fallbackReview.nextSteps).map(x => String(x || '').trim()).filter(Boolean).slice(0, 3)
        };
      }
    } catch {}

    const entry = {
      id: `rev_${Date.now().toString(36)}`,
      dateKey: snap.dateKey,
      createdAt: now.toISOString(),
      bossId: boss.id,
      bossName: boss.displayName,
      bossPhoto: boss.photo,
      origin,
      ...finalReview
    };

    if (historyPath) {
      const h = readHistory(historyPath);
      h.reviews.push(entry);
      writeHistory(historyPath, h);
    }

    return entry;
  }

  function updateIdeaStatus(ideaId, status) {
    if (!historyPath || !ideaId) return { ok: false };
    const h = readHistory(historyPath);
    h.dismissedIdeas = h.dismissedIdeas.filter(id => id !== ideaId);
    h.appliedIdeas = h.appliedIdeas.filter(id => id !== ideaId);
    if (status === 'descartada') h.dismissedIdeas.push(ideaId);
    if (status === 'aplicada') h.appliedIdeas.push(ideaId);
    writeHistory(historyPath, h);
    return { ok: true, ideaId, status };
  }

  function shouldRunAutoDailyReview(now = new Date()) {
    if (!historyPath) return false;
    const hourAr = Number(new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/Argentina/Buenos_Aires',
      hour: '2-digit', hour12: false
    }).format(now));
    if (hourAr < 9) return false;
    const todayKey = arDateKey(now);
    const h = readHistory(historyPath);
    return !h.reviews.some(r => r.dateKey === todayKey);
  }

  return { getSnapshot, runBossReview, updateIdeaStatus, shouldRunAutoDailyReview, pickDailyBoss };
}
