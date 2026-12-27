/**
 * evolution-memory.mjs — Memoria evolutiva local de la agencia.
 *
 * Guarda aprendizajes del Director, DMs calientes detectados, envíos personalizados
 * y el último resumen diario ejecutivo en `.agent/evolution-memory.json`.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { callFreeLlmApi } from './llm-router.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent'))
  ? ROOT_CANDIDATE
  : (fs.existsSync(path.join(process.cwd(), '.agent')) ? process.cwd() : __dirname);

export const DEFAULT_EVOLUTION_PATH = path.join(PROJECT_ROOT, '.agent', 'evolution-memory.json');
const MAX_EVENTS = 60;
const MAX_BRAIN_RULES = 30;

function emptyState() {
  return {
    version: 2,
    updatedAt: null,
    events: [],
    brainRules: [],
    lastSummary: null
  };
}

function writeAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

export function getEvolutionState({ filePath = DEFAULT_EVOLUTION_PATH } = {}) {
  try {
    if (!fs.existsSync(filePath)) return emptyState();
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!raw || typeof raw !== 'object') return emptyState();
    return {
      version: 2,
      updatedAt: raw.updatedAt || null,
      events: Array.isArray(raw.events) ? raw.events.slice(0, MAX_EVENTS) : [],
      brainRules: Array.isArray(raw.brainRules) ? raw.brainRules.slice(0, MAX_BRAIN_RULES) : [],
      lastSummary: raw.lastSummary || null
    };
  } catch {
    return emptyState();
  }
}

export function recordEvolutionEvent(kind, payload = {}, { filePath = DEFAULT_EVOLUTION_PATH } = {}) {
  const state = getEvolutionState({ filePath });
  const now = new Date().toISOString();
  const safeKind = String(kind || 'general').slice(0, 40);
  const safePayload = payload && typeof payload === 'object' ? { ...payload } : { note: String(payload || '') };
  const entry = {
    id: `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: safeKind,
    at: now,
    ...safePayload
  };
  state.events = [entry, ...state.events].slice(0, MAX_EVENTS);
  state.updatedAt = now;
  try {
    writeAtomic(filePath, state);
  } catch {}
  return entry;
}

export function recordBrainRule({
  rule = '',
  niche = '',
  area = 'general',
  supervisedBy = 'Gemini + Claude',
  source = 'supervision'
} = {}, { filePath = DEFAULT_EVOLUTION_PATH } = {}) {
  const clean = String(rule || '').replace(/\s+/g, ' ').trim().slice(0, 220);
  if (!clean || clean.length < 12) return null;
  const state = getEvolutionState({ filePath });
  const now = new Date().toISOString();
  const norm = clean.toLowerCase();
  // Evitar duplicar exactamente la misma regla; si ya existe, actualizar fecha
  const existingIdx = state.brainRules.findIndex(r => String(r?.rule || '').toLowerCase() === norm);
  if (existingIdx >= 0) {
    state.brainRules[existingIdx].updatedAt = now;
    state.brainRules[existingIdx].hits = (Number(state.brainRules[existingIdx].hits) || 1) + 1;
    state.updatedAt = now;
    try { writeAtomic(filePath, state); } catch {}
    return state.brainRules[existingIdx];
  }
  const entry = {
    id: `br_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    rule: clean,
    niche: String(niche || '').trim().slice(0, 80),
    area: String(area || 'general').trim().slice(0, 40),
    supervisedBy: String(supervisedBy || 'Gemini + Claude').slice(0, 60),
    source: String(source || 'supervision').slice(0, 40),
    hits: 1,
    createdAt: now,
    updatedAt: now
  };
  state.brainRules = [entry, ...state.brainRules].slice(0, MAX_BRAIN_RULES);
  state.updatedAt = now;
  try { writeAtomic(filePath, state); } catch {}
  return entry;
}

export function getActiveBrainRules({ niche = '', limit = 8, filePath = DEFAULT_EVOLUTION_PATH } = {}) {
  const state = getEvolutionState({ filePath });
  const target = String(niche || '').trim().toLowerCase();
  const all = Array.isArray(state.brainRules) ? state.brainRules : [];
  const filtered = target
    ? all.filter(r => !r?.niche || r.niche.toLowerCase().includes(target) || target.includes(r.niche.toLowerCase()))
    : all;
  return filtered.slice(0, Math.max(1, Math.min(MAX_BRAIN_RULES, Number(limit) || 8)));
}

export function saveDailySummary(summaryObj, { filePath = DEFAULT_EVOLUTION_PATH } = {}) {
  const state = getEvolutionState({ filePath });
  state.lastSummary = summaryObj;
  state.updatedAt = new Date().toISOString();
  try {
    writeAtomic(filePath, state);
  } catch {}
  return state;
}

export function computeDailyMetrics({ db = {}, state = getEvolutionState(), dayKey } = {}) {
  const today = dayKey || new Date().toISOString().slice(0, 10);
  const clients = Array.isArray(db?.clients) ? db.clients : [];
  const prospects = Array.isArray(db?.agencyProspects) ? db.agencyProspects : [];

  let dmsReceivedToday = 0;
  let dmsRepliedToday = 0;
  let hotLeadsToday = 0;
  const hotLeadHandles = [];

  for (const c of clients) {
    for (const d of (c.dms || [])) {
      const ts = String(d.timestamp || d.receivedAt || d.repliedAt || '');
      if (d.direction === 'received' && ts.startsWith(today)) {
        dmsReceivedToday++;
        if (d.hotLead) {
          hotLeadsToday++;
          if (d.username) hotLeadHandles.push(`@${String(d.username).replace(/^@/, '')}`);
        }
      }
      if ((d.status === 'replied' || d.status === 'auto_replied') && String(d.repliedAt || ts).startsWith(today)) {
        dmsRepliedToday++;
      }
    }
  }

  const prospectsContactedToday = prospects.filter(
    (p) => String(p.contactedAt || '').startsWith(today) || String(p.followUpSentAt || '').startsWith(today)
  ).length;
  const prospectsPending = prospects.filter((p) => p.status === 'approved').length;

  const eventsToday = (state?.events || []).filter((e) => String(e.at || '').startsWith(today));
  const directorReviews = eventsToday.filter((e) => e.kind === 'director');
  const directorAvgScore = directorReviews.length
    ? Math.round(directorReviews.reduce((a, e) => a + (Number(e.score) || 0), 0) / directorReviews.length)
    : null;
  const recentLessons = directorReviews
    .map((e) => e.verdict || e.improvement || '')
    .filter(Boolean)
    .slice(0, 4);

  return {
    day: today,
    activeClients: clients.length,
    dmsReceivedToday,
    dmsRepliedToday,
    hotLeadsToday,
    hotLeadHandles: [...new Set(hotLeadHandles)].slice(0, 6),
    prospectsContactedToday,
    prospectsPending,
    directorReviewsToday: directorReviews.length,
    directorAvgScore,
    recentLessons
  };
}

function deterministicSummary(metrics) {
  const lines = [
    `1. Mensajes: se recibieron ${metrics.dmsReceivedToday} DMs y se respondieron ${metrics.dmsRepliedToday} hoy.`,
    metrics.hotLeadsToday > 0
      ? `2. Oportunidades calientes: ${metrics.hotLeadsToday} persona(s) interesadas (${metrics.hotLeadHandles.join(', ') || 'revisar bandeja'}). Conviene atenderlas hoy.`
      : `2. Oportunidades calientes: no se detectaron nuevos interesados listos para cerrar hoy.`,
    `3. Prospección en frío: ${metrics.prospectsContactedToday} mensaje(s) enviado(s) hoy y ${metrics.prospectsPending} aprobado(s) esperando turno.`,
    metrics.directorReviewsToday > 0
      ? `4. Fábrica de Reels: el Director recibió ${metrics.directorReviewsToday} revisión(es) con puntaje promedio ${metrics.directorAvgScore ?? '—'}/100.`
      : `4. Fábrica de Reels: hoy todavía no hubo revisiones del Mentor IA sobre planes nuevos.`,
    `5. Próximo paso sugerido: ${metrics.hotLeadsToday > 0 ? 'responder primero a los contactos calientes' : metrics.prospectsPending > 0 ? 'avanzar con la ronda de prospectos aprobados' : 'revisar los guiones del día en la Fábrica de Reels'}.`
  ];
  return lines.join('\n');
}

export async function buildDailyExecutiveSummary({
  db = {},
  state = getEvolutionState(),
  fetchImpl = fetch,
  filePath = DEFAULT_EVOLUTION_PATH,
  persist = true
} = {}) {
  const metrics = computeDailyMetrics({ db, state });
  const prompt = [
    `Armá un resumen ejecutivo diario de la agencia en español claro, cercano y sin ningún tecnicismo.`,
    `Exactamente 5 puntos numerados, cortos y accionables (máximo 1 frase cada uno):`,
    `1) qué pasó con los mensajes del día,`,
    `2) personas listas para cerrar o que mostraron interés,`,
    `3) cómo avanzó el contacto en frío,`,
    `4) qué aprendió el Director en la Fábrica de Reels,`,
    `5) qué conviene repetir o priorizar mañana.`,
    ``,
    `Datos reales de hoy (${metrics.day}) — NO inventes números:`,
    `- Clientes activos: ${metrics.activeClients}`,
    `- DMs recibidos hoy: ${metrics.dmsReceivedToday}`,
    `- DMs respondidos hoy: ${metrics.dmsRepliedToday}`,
    `- Contactos calientes detectados hoy: ${metrics.hotLeadsToday}${metrics.hotLeadHandles.length ? ` (${metrics.hotLeadHandles.join(', ')})` : ''}`,
    `- Prospectos contactados hoy: ${metrics.prospectsContactedToday}`,
    `- Prospectos aprobados pendientes: ${metrics.prospectsPending}`,
    `- Revisiones del Director hoy: ${metrics.directorReviewsToday}${metrics.directorAvgScore != null ? ` (promedio ${metrics.directorAvgScore}/100)` : ''}`,
    metrics.recentLessons.length ? `- Aprendizajes recientes del Director: ${metrics.recentLessons.join(' | ')}` : ''
  ].filter(Boolean).join('\n');

  let text = '';
  let source = 'local';
  const pooled = await callFreeLlmApi({
    systemPrompt: 'Sos el asistente ejecutivo de la agencia. Respondé siempre en español rioplatense claro, directo y sin jerga técnica.',
    userPrompt: prompt,
    profile: 'viral',
    temperature: 0.45,
    maxTokens: 450,
    timeoutMs: 30_000,
    fetchImpl
  });
  if (pooled?.text) {
    text = pooled.text.trim();
    source = `freellmapi/${pooled.model}`;
  } else {
    text = deterministicSummary(metrics);
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    day: metrics.day,
    metrics,
    text,
    source
  };
  if (persist) {
    saveDailySummary(summary, { filePath });
  }
  return summary;
}
