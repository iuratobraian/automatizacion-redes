/**
 * niche-problems.mjs — Investigador IA de problemáticas reales por nicho.
 *
 * Cachea los resultados en `.agent/niche-problems.json` durante 7 días para
 * no repetir consultas en cada lote y mantener guiones frescos enfocados
 * en dolores reales que generan debate e interacción en comentarios.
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

export const DEFAULT_NICHE_PROBLEMS_PATH = path.join(PROJECT_ROOT, '.agent', 'niche-problems.json');
const TTL_MS = 7 * 24 * 60 * 60_000;
const fileLocks = new Map();

function withFileLock(filePath, fn) {
  const prev = fileLocks.get(filePath) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  fileLocks.set(filePath, next);
  next.finally(() => {
    if (fileLocks.get(filePath) === next) fileLocks.delete(filePath);
  });
  return next;
}

function normalizeKey(niche = '', client = null) {
  const base = `${String(niche || '').trim()}|${String(client?.targetAudience || '').trim().slice(0, 40)}`;
  return base.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9|_-]+/g, '-').replace(/^-+|-+$/g, '') || 'general';
}

function readCache(filePath = DEFAULT_NICHE_PROBLEMS_PATH) {
  try {
    if (!fs.existsSync(filePath)) return {};
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function normalizeProblems(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map(p => ({
      problem: String(p?.problem || '').replace(/\s+/g, ' ').trim().slice(0, 180),
      whyItHurts: String(p?.whyItHurts || '').replace(/\s+/g, ' ').trim().slice(0, 180),
      debateAngle: String(p?.debateAngle || '').replace(/\s+/g, ' ').trim().slice(0, 160),
      interactionQuestion: String(p?.interactionQuestion || '').replace(/\s+/g, ' ').trim().slice(0, 160)
    }))
    .filter(p => p.problem.length >= 10 && p.interactionQuestion.length >= 8)
    .slice(0, 12);
}

export function formatNicheProblemsBlock(problems = [], { limit = 8 } = {}) {
  const items = (Array.isArray(problems) ? problems : []).slice(0, Math.max(1, limit));
  if (!items.length) return '';
  const lines = items.map((p, i) => {
    const parts = [`${i + 1}. Problema real: ${p.problem}`];
    if (p.whyItHurts) parts.push(`por qué duele: ${p.whyItHurts}`);
    if (p.debateAngle) parts.push(`ángulo de debate: ${p.debateAngle}`);
    if (p.interactionQuestion) parts.push(`pregunta para comentarios: "${p.interactionQuestion}"`);
    return parts.join(' | ');
  });
  return [
    'PROBLEMÁTICAS REALES INVESTIGADAS DEL NICHO (usá UNA problemática distinta por guion como eje central y cerrá con su pregunta o debate real para generar comentarios genuinos):',
    ...lines
  ].join('\n');
}

export async function researchNicheProblems({
  niche = '',
  client = null,
  count = 8,
  forceRefresh = false,
  fetchImpl = fetch,
  apiKey,
  cachePath = DEFAULT_NICHE_PROBLEMS_PATH
} = {}) {
  const cleanNiche = String(niche || client?.niche || '').trim();
  if (!cleanNiche) return [];
  const key = normalizeKey(cleanNiche, client);
  const lockKey = path.resolve(cachePath);
  return withFileLock(lockKey, async () => {
  const cache = readCache(cachePath);
  const existing = cache[key];
  if (
    !forceRefresh &&
    existing &&
    Array.isArray(existing.problems) &&
    existing.problems.length >= 3 &&
    Date.now() - (Number(existing.updatedAtMs) || 0) < TTL_MS
  ) {
    return existing.problems;
  }

  const targetCount = Math.max(4, Math.min(10, Number(count) || 8));
  const audience = client?.targetAudience ? `Público objetivo: ${String(client.targetAudience).slice(0, 140)}.` : '';
  const context = client?.description ? `Contexto de la marca: ${String(client.description).slice(0, 180)}.` : '';
  const systemPrompt = `Sos un estratega de contenido e investigador de audiencias para Reels en redes sociales. Detectás problemáticas REALES, concretas y cotidianas (errores que hacen perder plata o tiempo, mitos que confunden, frustraciones diarias y debates reales) para que cada video dispare comentarios genuinos. Respondé en español rioplatense claro.
Devolvé SOLO JSON válido:
{"problems":[{"problem":"...","whyItHurts":"...","debateAngle":"...","interactionQuestion":"..."}]}`;
  const userPrompt = [
    `Rubro / Nicho: "${cleanNiche.slice(0, 120)}"`,
    audience,
    context,
    `Generá EXACTAMENTE ${targetCount} problemáticas distintas y muy concretas de este nicho.`,
    `Cada "interactionQuestion" debe ser una pregunta natural que la gente quiera responder en comentarios (sin frases genéricas ni "comentá INFO").`
  ].filter(Boolean).join('\n');

  const res = await callFreeLlmApi({
    systemPrompt,
    userPrompt,
    profile: 'quality',
    json: true,
    temperature: 0.7,
    maxTokens: 1200,
    timeoutMs: 25_000,
    fetchImpl,
    apiKey
  });
  const normalized = normalizeProblems(res?.json?.problems);
  if (normalized.length < 3) return existing?.problems || [];

  cache[key] = {
    niche: cleanNiche,
    updatedAtMs: Date.now(),
    updatedAt: new Date().toISOString(),
    model: res?.model || '',
    problems: normalized
  };
  try {
    writeAtomic(cachePath, cache);
  } catch {}
  return normalized;
  });
}
