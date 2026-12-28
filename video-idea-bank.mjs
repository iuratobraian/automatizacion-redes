/**
 * video-idea-bank.mjs — Banco vivo de ideas y guiones listos por perfil de cliente.
 * ──────────────────────────────────────────────────────────────────────────────
 * Permite que el equipo de IAs trabaje de forma continua preparando:
 *  - Ideas de alto impacto por nicho/perfil
 *  - Guion completo por bloques (gancho → desarrollo → giro → prueba → cierre)
 *  - Plan visual y sonoro de cómo armar el reel (arquetipo, cortes, apoyo visual)
 *  - Revisión de calidad (puntaje 0-100, estado 'lista' | 'en_revision' | 'aprobada' | 'descartada' | 'producida')
 *
 * El dueño y el equipo pueden agregar, editar, poner en revisión o mandar directo al Director.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildTrainedSystemPrompt, EDITORIAL_REEL_ARCHETYPES } from './agency-ai-bible.mjs';
import { callFreeLlmApi } from './llm-router.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent'))
  ? ROOT_CANDIDATE
  : (fs.existsSync(path.join(process.cwd(), '.agent')) ? process.cwd() : __dirname);

export const DEFAULT_IDEA_BANK_PATH = path.join(PROJECT_ROOT, '.agent', 'video-idea-bank.json');
export const VALID_STATUSES = ['lista', 'en_revision', 'aprobada', 'descartada', 'producida'];
const MAX_IDEAS = 250;

function writeAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function emptyBank() {
  return { version: 1, updatedAt: null, ideas: [] };
}

export function readIdeaBank(filePath = DEFAULT_IDEA_BANK_PATH) {
  try {
    if (!fs.existsSync(filePath)) return emptyBank();
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.ideas)) return emptyBank();
    return {
      version: 1,
      updatedAt: raw.updatedAt || null,
      ideas: raw.ideas
    };
  } catch {
    return emptyBank();
  }
}

function saveIdeaBank(bank, filePath = DEFAULT_IDEA_BANK_PATH) {
  bank.ideas = (Array.isArray(bank.ideas) ? bank.ideas : []).slice(0, MAX_IDEAS);
  bank.updatedAt = new Date().toISOString();
  try { writeAtomic(filePath, bank); } catch {}
  return bank;
}

function cleanStr(v, max = 300) {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeBeats(beats) {
  if (!Array.isArray(beats)) return [];
  return beats.slice(0, 10).map((b, i) => {
    if (typeof b === 'string') return { role: i === 0 ? 'gancho' : 'bloque', text: cleanStr(b, 260), visual: '', sfx: '' };
    return {
      role: cleanStr(b?.role || (i === 0 ? 'gancho' : 'bloque'), 40),
      text: cleanStr(b?.text, 260),
      visual: cleanStr(b?.visual, 200),
      sfx: cleanStr(b?.sfx, 80)
    };
  }).filter(b => b.text);
}

function inferFormat(raw = {}, archetype = '') {
  const f = String(raw || '').toLowerCase();
  if (/carrusel|carousel/.test(f)) return 'carrusel';
  if (/historia|story/.test(f)) return 'historia';
  if (/reel|video/.test(f)) return 'reel';
  if (/editorial_magazine|contrast_80_20|high_trust_guide|pain_to_action/.test(String(archetype || ''))) return 'carrusel';
  return 'reel';
}

function routeForFormat(format = 'reel') {
  if (format === 'carrusel') return 'carruseles';
  if (format === 'historia') return 'historias';
  return 'fabrica_reels';
}

function normalizeIdea(input = {}, existing = null) {
  const now = new Date().toISOString();
  const validArchetypes = new Set(EDITORIAL_REEL_ARCHETYPES.map(a => a.id));
  const rawArch = cleanStr(input.archetype ?? existing?.archetype ?? 'split_demo_host', 48);
  const archetype = validArchetypes.has(rawArch) ? rawArch : 'split_demo_host';
  const format = inferFormat(input.format ?? existing?.format, archetype);
  const status = VALID_STATUSES.includes(input.status) ? input.status : (existing?.status || 'lista');
  const hasScore = input.score !== undefined && input.score !== null && input.score !== '';
  const rawScore = hasScore ? Number(input.score) : existing?.score;
  const score = rawScore !== null && rawScore !== undefined && Number.isFinite(Number(rawScore))
    ? Math.max(0, Math.min(100, Math.round(Number(rawScore))))
    : null;

  return {
    id: existing?.id || `vib_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    clientId: cleanStr(input.clientId ?? existing?.clientId ?? '', 80),
    clientName: cleanStr(input.clientName ?? existing?.clientName ?? '', 80),
    niche: cleanStr(input.niche ?? existing?.niche ?? 'general', 120),
    format,
    targetSector: routeForFormat(format),
    title: cleanStr(input.title ?? existing?.title ?? '', 140),
    hook: cleanStr(input.hook ?? existing?.hook ?? '', 180),
    beats: input.beats !== undefined ? normalizeBeats(input.beats) : (existing?.beats || []),
    visualPlan: cleanStr(input.visualPlan ?? existing?.visualPlan ?? '', 400),
    archetype,
    cta: cleanStr(input.cta ?? existing?.cta ?? '', 180),
    source: cleanStr(input.source ?? existing?.source ?? 'manual', 40),
    status,
    score,
    reviewNotes: cleanStr(input.reviewNotes ?? existing?.reviewNotes ?? '', 360),
    createdAt: existing?.createdAt || now,
    updatedAt: now
  };
}

export function listIdeas({ clientId = '', niche = '', status = '', limit = 100, filePath = DEFAULT_IDEA_BANK_PATH } = {}) {
  const bank = readIdeaBank(filePath);
  const cId = cleanStr(clientId, 80);
  const nKey = cleanStr(niche, 80).toLowerCase();
  const sKey = cleanStr(status, 40).toLowerCase();

  let items = bank.ideas;
  if (cId) items = items.filter(i => i.clientId === cId);
  if (nKey) items = items.filter(i => String(i.niche || '').toLowerCase().includes(nKey));
  if (sKey && sKey !== 'all') items = items.filter(i => i.status === sKey);

  const max = Math.max(1, Math.min(MAX_IDEAS, Number(limit) || 100));
  return {
    updatedAt: bank.updatedAt,
    total: bank.ideas.length,
    counts: VALID_STATUSES.reduce((acc, st) => {
      acc[st] = (cId ? bank.ideas.filter(i => i.clientId === cId) : bank.ideas).filter(i => i.status === st).length;
      return acc;
    }, {}),
    ideas: items.slice(0, max)
  };
}

export function addIdea(input = {}, { filePath = DEFAULT_IDEA_BANK_PATH } = {}) {
  const entry = normalizeIdea(input);
  if (!entry.title && !entry.hook) return null;
  if (!entry.title) entry.title = entry.hook.slice(0, 72);
  const bank = readIdeaBank(filePath);
  // Evitar duplicado exacto por gancho dentro del mismo cliente
  const hookNorm = entry.hook.toLowerCase();
  if (hookNorm && bank.ideas.some(i => i.clientId === entry.clientId && i.hook.toLowerCase() === hookNorm)) {
    return null;
  }
  bank.ideas = [entry, ...bank.ideas];
  saveIdeaBank(bank, filePath);
  return entry;
}

export function updateIdea(id, patch = {}, { filePath = DEFAULT_IDEA_BANK_PATH } = {}) {
  const bank = readIdeaBank(filePath);
  const idx = bank.ideas.findIndex(i => i.id === id);
  if (idx < 0) return null;
  const updated = normalizeIdea(patch, bank.ideas[idx]);
  bank.ideas[idx] = updated;
  saveIdeaBank(bank, filePath);
  return updated;
}

export function deleteIdea(id, { filePath = DEFAULT_IDEA_BANK_PATH } = {}) {
  const bank = readIdeaBank(filePath);
  const before = bank.ideas.length;
  bank.ideas = bank.ideas.filter(i => i.id !== id);
  if (bank.ideas.length === before) return false;
  saveIdeaBank(bank, filePath);
  return true;
}

/**
 * Convierte una idea lista del banco en un payload compatible con la Fábrica de Reels / Director.
 */
export function buildDirectorBlueprint(idea, targetFormat = '') {
  if (!idea) return null;
  const format = targetFormat ? inferFormat(targetFormat, idea.archetype) : (idea.format || 'reel');
  const scriptLines = (idea.beats || []).map(b => b.text).filter(Boolean);
  const slides = format === 'carrusel'
    ? (idea.beats || []).map((b, idx) => ({
        slide: idx + 1,
        role: b.role || (idx === 0 ? 'portada' : 'slide'),
        headline: b.text,
        visual: b.visual || ''
      }))
    : undefined;
  return {
    ideaId: idea.id,
    format,
    targetSector: routeForFormat(format),
    title: idea.title,
    hook: idea.hook,
    script: scriptLines.join('\n'),
    beats: idea.beats || [],
    ...(slides ? { slides } : {}),
    archetype: idea.archetype || 'split_demo_host',
    visualPlan: idea.visualPlan || '',
    cta: idea.cta || '',
    niche: idea.niche || 'general'
  };
}

/**
 * Genera ideas completas de alto impacto para un perfil de cliente usando el equipo IA entrenado.
 */
export async function generateIdeasForProfile({
  client = {},
  viralInsights = null,
  count = 3,
  filePath = DEFAULT_IDEA_BANK_PATH,
  llmFn = callFreeLlmApi
} = {}) {
  const n = Math.max(1, Math.min(5, Number(count) || 3));
  const clientId = cleanStr(client.id, 80);
  const clientName = cleanStr(client.name || client.businessName || 'Perfil', 80);
  const niche = cleanStr(client.niche || 'general', 120);
  const bank = readIdeaBank(filePath);
  const existingHooks = bank.ideas
    .filter(i => i.clientId === clientId)
    .slice(0, 15)
    .map(i => i.hook)
    .filter(Boolean);

  const archetypeIds = EDITORIAL_REEL_ARCHETYPES.map(a => a.id).join(', ');
  const systemPrompt = buildTrainedSystemPrompt('script_writer', {
    niche,
    client,
    extraRules: [
      `Generá exactamente ${n} ideas de reels de ALTO IMPACTO listas para producir hoy para "${clientName}" (nicho: ${niche}).`,
      'Cada idea debe traer: gancho fuerte (≤7 palabras, cero saludo), guion completo por bloques (4 a 6 bloques: gancho, costo/dolor, giro, prueba/ejemplo, cierre), plan visual concreto de armado y arquetipo válido.',
      `Arquetipos válidos: ${archetypeIds}.`,
      'Devolvé SOLO JSON válido con formato: {"ideas":[{"title":"...","hook":"...","archetype":"...","visualPlan":"cómo armar el reel paso a paso","cta":"pregunta o acción específica","beats":[{"role":"gancho|costo|giro|prueba|cierre","text":"frase hablada corta","visual":"qué mostrar en pantalla","sfx":"efecto sutil"}]}]}.'
    ].join('\n')
  });

  const userPrompt = JSON.stringify({
    perfil: clientName,
    nicho: niche,
    evitarGanchosRepetidos: existingHooks,
    tendenciasVirales: viralInsights ? {
      resumen: viralInsights.trendSummary || '',
      ganchosQueGanan: (viralInsights.winningHooks || []).slice(0, 4),
      problemasDelPublico: (viralInsights.nicheProblems || []).slice(0, 4)
    } : null
  });

  const res = await llmFn({
    systemPrompt,
    userPrompt,
    profile: 'quality',
    json: true,
    temperature: 0.75,
    maxTokens: 1600,
    timeoutMs: 45_000
  });

  const rawIdeas = Array.isArray(res?.json?.ideas) ? res.json.ideas : [];
  const added = [];
  for (const raw of rawIdeas.slice(0, n)) {
    const saved = addIdea({
      clientId,
      clientName,
      niche,
      title: raw.title,
      hook: raw.hook,
      archetype: raw.archetype,
      visualPlan: raw.visualPlan,
      cta: raw.cta,
      beats: raw.beats,
      source: 'equipo_ia',
      status: 'lista'
    }, { filePath });
    if (saved) added.push(saved);
  }
  return { added, model: res?.model || '', requested: n };
}

/**
 * El equipo IA (rol quality_judge) revisa ideas/guiones existentes, los puntúa (0-100)
 * y pone en 'en_revision' los flojos con sugerencias concretas de mejora.
 */
export async function reviewIdeasWithAI({
  clientId = '',
  limit = 10,
  filePath = DEFAULT_IDEA_BANK_PATH,
  llmFn = callFreeLlmApi
} = {}) {
  const bank = readIdeaBank(filePath);
  const candidates = bank.ideas
    .filter(i => (!clientId || i.clientId === clientId) && ['lista', 'en_revision'].includes(i.status))
    .sort((a, b) => ((a.score == null ? 0 : 1) - (b.score == null ? 0 : 1)))
    .slice(0, Math.max(1, Math.min(15, Number(limit) || 10)));

  if (!candidates.length) return { reviewed: 0, approved: 0, flagged: 0, items: [] };

  const systemPrompt = buildTrainedSystemPrompt('quality_judge', {
    extraRules: [
      'Evaluá cada guion/idea como Director de Calidad senior: gancho en ≤7 palabras sin saludo, progresión clara, apoyo visual concreto y cierre accionable.',
      'Puntaje >= 80 → status "aprobada". Puntaje 65-79 → status "lista". Puntaje < 65 → status "en_revision".',
      'Devolvé SOLO JSON válido: {"reviews":[{"id":"...","score":0-100,"status":"aprobada|lista|en_revision","notes":"corrección concreta en 1 frase corta"}]}.'
    ].join('\n')
  });

  const userPrompt = JSON.stringify({
    guiones: candidates.map(c => ({
      id: c.id,
      niche: c.niche,
      title: c.title,
      hook: c.hook,
      visualPlan: c.visualPlan,
      cta: c.cta,
      beats: c.beats.map(b => `[${b.role}] ${b.text}`).join(' | ')
    }))
  });

  const res = await llmFn({
    systemPrompt,
    userPrompt,
    profile: 'quality',
    json: true,
    temperature: 0.3,
    maxTokens: 1200,
    timeoutMs: 40_000
  });

  const reviews = Array.isArray(res?.json?.reviews) ? res.json.reviews : [];
  let approved = 0;
  let flagged = 0;
  const updated = [];

  const ALLOWED_REVIEW_STATUSES = new Set(['aprobada', 'lista', 'en_revision']);
  for (const r of reviews) {
    if (!r?.id) continue;
    // Re-leer el estado actual para no pisar si el dueño aprobó/descartó mientras la IA revisaba
    const current = readIdeaBank(filePath).ideas.find(i => i.id === r.id);
    if (!current || !['lista', 'en_revision'].includes(current.status)) continue;
    const score = r.score !== null && r.score !== undefined && Number.isFinite(Number(r.score))
      ? Math.max(0, Math.min(100, Math.round(Number(r.score))))
      : null;
    const nextStatus = ALLOWED_REVIEW_STATUSES.has(r.status)
      ? r.status
      : (score != null ? (score >= 80 ? 'aprobada' : (score < 65 ? 'en_revision' : 'lista')) : 'lista');
    const saved = updateIdea(r.id, {
      score,
      status: nextStatus,
      reviewNotes: cleanStr(r.notes, 320)
    }, { filePath });
    if (saved) {
      if (saved.status === 'aprobada') approved++;
      if (saved.status === 'en_revision') flagged++;
      updated.push(saved);
    }
  }

  return { reviewed: updated.length, approved, flagged, items: updated, model: res?.model || '' };
}
