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

const STOPWORDS_ES = new Set([
  'para', 'como', 'esta', 'este', 'esto', 'estos', 'estas', 'sobre', 'entre',
  'pero', 'porque', 'cuando', 'donde', 'quien', 'cual', 'todo', 'toda', 'todos',
  'todas', 'cada', 'solo', 'mas', 'menos', 'algo', 'nada', 'aqui', 'alla',
  'siempre', 'nunca', 'antes', 'despues', 'luego', 'ahora', 'pieza', 'piezas',
  'regla', 'validada', 'grabada', 'valido', 'aprobado', 'aprobada', 'bloqueamos',
  'bloquea', 'automatico', 'automaticamente', 'directo', 'instante', 'cualquier',
  'supera', 'superen', 'superan', 'tiene', 'tienen', 'tenga', 'sin', 'con', 'que',
  'del', 'las', 'los', 'una', 'uno', 'unas', 'unos', 'por', 'sus', 'mis', 'tus'
]);

const THINKING_LEAK_RE = /(here'?s a thinking process|<think>|analyze the user'?s request|step-by-step reasoning|drafting response|final output:|reasoning process)/i;

export function isThinkingLeakOrGarbage(text = '') {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s || s.length < 15) return true;
  if (/^[.\-–—_*#]+$/.test(s)) return true;
  if (THINKING_LEAK_RE.test(s)) return true;
  return false;
}

function ruleTokens(text = '') {
  return new Set(
    String(text || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9ñ\s]/g, ' ')
      .split(/\s+/)
      .filter(w => (w.length >= 4 || /^\d+$/.test(w)) && !STOPWORDS_ES.has(w))
  );
}

export function ruleSimilarity(a = '', b = '') {
  const A = ruleTokens(a);
  const B = ruleTokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

function numericConstraintFingerprint(text = '') {
  const s = String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const hasHalfSec = /\b0[.,]5\s*s\b|\bmedio\s+segundo\b|\b0[.,]5\s*segundos?\b/.test(s);
  const has20Chars = /\b20\s*(caracteres|letras|chars?)\b/.test(s);
  if (hasHalfSec && has20Chars) return 'hook_0.5s_20chars';
  if (/cta.*(primeros?\s*3\s*seg|antes\s+de\s+los?\s*3\s*seg)/.test(s)) return 'cta_3s_bad';
  if (/80\s*%.*pantalla.*3\s*seg|3\s*seg.*80\s*%.*pantalla/.test(s)) return 'screen_80pct_3s_rigid';
  if (hasHalfSec && /bloquea|bloqueamos/.test(s)) return 'block_0.5s_rigid';
  return '';
}

const CONTRADICTORY_RULE_RE = /(cta.{0,35}(primeros?\s*3\s*s|antes\s+de\s+los?\s*3\s*s)|titular.{0,25}supera.{0,15}20\s*(caracteres|chars)|bloqueamos.{0,120}\b0[.,]5\s*(?:s\b|seg)|\b0[.,]5\s*(?:s\b|seg).{0,120}bloquea|hook.{0,40}0[.,]5\s*(?:s\b|seg)|80\s*%\s*de\s*la\s*pantalla.{0,35}3\s*s)/i;

export function isNoisyOrContradictoryRule(text = '') {
  return isThinkingLeakOrGarbage(text) || CONTRADICTORY_RULE_RE.test(String(text || ''));
}

function isPlaceholderViralPayload(payload = {}) {
  const summary = String(payload?.summary || '').replace(/[.\s…-]/g, '');
  const hooks = Array.isArray(payload?.hooks)
    ? payload.hooks.map(h => String(h || '').replace(/[.\s…-]/g, '')).filter(Boolean)
    : [];
  return !summary && !hooks.length;
}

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
  const safeKind = String(kind || 'general').slice(0, 40);
  const safePayload = payload && typeof payload === 'object' ? { ...payload } : { note: String(payload || '') };
  if (safeKind === 'viral_intelligence' && isPlaceholderViralPayload(safePayload)) return null;
  const state = getEvolutionState({ filePath });
  const now = new Date().toISOString();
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
  if (isNoisyOrContradictoryRule(clean)) return null;
  const state = getEvolutionState({ filePath });
  const now = new Date().toISOString();
  const norm = clean.toLowerCase();
  const fp = numericConstraintFingerprint(clean);
  // Evitar duplicados exactos y semánticos (si repite la misma idea o la misma restricción numérica, se refuerza)
  const existingIdx = state.brainRules.findIndex(r => {
    const existingText = String(r?.rule || '');
    if (existingText.toLowerCase() === norm) return true;
    const existingFp = numericConstraintFingerprint(existingText);
    if (fp && existingFp && fp === existingFp) return true;
    return ruleSimilarity(existingText, clean) >= 0.42;
  });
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

export function sanitizeBrainRules({ filePath = DEFAULT_EVOLUTION_PATH } = {}) {
  const state = getEvolutionState({ filePath });
  const kept = [];
  let removed = 0;
  for (const r of state.brainRules) {
    const text = String(r?.rule || '').replace(/\s+/g, ' ').trim();
    if (isNoisyOrContradictoryRule(text)) { removed++; continue; }
    const fp = numericConstraintFingerprint(text);
    const dup = kept.find(k => {
      if (k.rule.toLowerCase() === text.toLowerCase()) return true;
      const kFp = numericConstraintFingerprint(k.rule);
      if (fp && kFp && fp === kFp) return true;
      return ruleSimilarity(k.rule, text) >= 0.42;
    });
    if (dup) {
      dup.hits = (Number(dup.hits) || 1) + (Number(r.hits) || 1);
      if (String(r.updatedAt || '') > String(dup.updatedAt || '')) dup.updatedAt = r.updatedAt;
      removed++;
      continue;
    }
    kept.push({ ...r, rule: text, hits: Number(r.hits) || 1 });
  }
  const cleanedEvents = state.events.filter(e => !(e?.kind === 'viral_intelligence' && isPlaceholderViralPayload(e)));
  const removedEvents = state.events.length - cleanedEvents.length;
  state.brainRules = kept.slice(0, MAX_BRAIN_RULES);
  state.events = cleanedEvents;
  state.updatedAt = new Date().toISOString();
  try { writeAtomic(filePath, state); } catch {}
  return { keptRules: state.brainRules.length, removedRules: removed, removedEvents };
}

export function getActiveBrainRules({ niche = '', limit = 8, filePath = DEFAULT_EVOLUTION_PATH } = {}) {
  const state = getEvolutionState({ filePath });
  const target = String(niche || '').trim().toLowerCase();
  const all = (Array.isArray(state.brainRules) ? state.brainRules : [])
    .filter(r => !isNoisyOrContradictoryRule(r?.rule));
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
