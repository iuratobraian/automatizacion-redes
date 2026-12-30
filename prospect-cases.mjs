/**
 * prospect-cases.mjs — Casos reales de Instagram para entrenar al equipo de IAs.
 *
 * Cada vez que el agente de reels de prueba analiza la cuenta de un prospecto, queda un CASO:
 * rubro, problemas que se vieron en su Instagram, soluciones propuestas y los ganchos de los reels.
 * Cuando el prospecto contesta o se hace cliente, el caso se marca y sus soluciones pasan como
 * lección al cuaderno de los roles (team-academy.mjs): marketing_consultant (diagnóstico) y
 * ads_specialist (reels publicitarios). Así los agentes aprenden de problemas reales, no inventados.
 *
 *   recordProspectCase(plan, prospecto)  → guarda el caso (uno por prospecto, el último gana)
 *   markProspectCaseOutcome(username, status) → contestó / cliente → refuerza el aprendizaje
 *   prospectCasesBlock(nicheKey)          → texto con casos del rubro para el prompt del agente
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { addLesson } from './team-academy.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent')) ? ROOT_CANDIDATE : __dirname;
export const DEFAULT_CASES_PATH = path.join(PROJECT_ROOT, '.agent', 'prospect-cases.json');
export const MAX_CASES = 400;
const GOOD = new Set(['replied', 'client']);

export function readCases(filePath = DEFAULT_CASES_PATH) {
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(raw?.cases) ? raw.cases : [];
  } catch { return []; }
}
function writeCases(cases, filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ updatedAt: new Date().toISOString(), cases }, null, 2));
  fs.renameSync(tmp, filePath);
}

/** Guarda el caso del prospecto. Solo los planes de la IA con diagnóstico enseñan algo. */
export function recordProspectCase(plan = {}, p = {}, { filePath = DEFAULT_CASES_PATH, now = new Date() } = {}) {
  const username = String(p.username || '').toLowerCase();
  if (!username || !plan?.diagnosis?.problems?.length) return null;
  const entry = {
    username,
    niche: plan.nicheKey || 'general',
    lang: plan.lang || 'es',
    source: plan.source || '',
    summary: plan.diagnosis.summary || '',
    problems: plan.diagnosis.problems.slice(0, 4),
    hooks: (plan.reels || []).map(r => r.hook).filter(Boolean).slice(0, 3),
    followers: plan.digest?.seguidores ?? null,
    outcome: GOOD.has(p.status) ? p.status : '',
    at: now.toISOString()
  };
  const cases = readCases(filePath).filter(c => c.username !== username);
  cases.push(entry);
  writeCases(cases.slice(-MAX_CASES), filePath);
  return entry;
}

/**
 * El prospecto contestó o se hizo cliente: ese diagnóstico funcionó. Se anota en el caso (una sola vez
 * por etapa) y sus soluciones entran como lección real al cuaderno de los roles que diagnostican y escriben.
 */
export function markProspectCaseOutcome(username, status, { filePath = DEFAULT_CASES_PATH, academyPath, learn = addLesson } = {}) {
  if (!GOOD.has(status)) return null;
  const cases = readCases(filePath);
  const c = cases.find(x => x.username === String(username || '').toLowerCase());
  if (!c || c.outcome === status || (c.outcome === 'client' && status === 'replied')) return null;
  c.outcome = status;
  c.outcomeAt = new Date().toISOString();
  writeCases(cases, filePath);
  const opts = { from: 'caso real de prospecto', kind: 'caso-real', ...(academyPath ? { filePath: academyPath } : {}) };
  const verb = status === 'client' ? 'se hizo cliente' : 'contestó';
  for (const pr of c.problems.slice(0, 2)) {
    learn('marketing_consultant', `Rubro ${c.niche}: «${pr.problem}» → ${pr.solution} (un negocio real ${verb})`, opts);
  }
  if (c.hooks[0]) learn('ads_specialist', `Rubro ${c.niche}: el gancho «${c.hooks[0]}» abrió la charla con un negocio real que ${verb}`, opts);
  return c;
}

/** Casos del mismo rubro para el prompt: primero los que contestaron, después los más nuevos. */
export function prospectCasesBlock(nicheKey, { limit = 5, filePath = DEFAULT_CASES_PATH } = {}) {
  const rank = c => (c.outcome === 'client' ? 2 : c.outcome === 'replied' ? 1 : 0);
  const list = readCases(filePath).filter(c => c.niche === nicheKey)
    .sort((a, b) => rank(b) - rank(a) || String(b.at).localeCompare(String(a.at))).slice(0, limit);
  return list.map(c => {
    const tag = c.outcome === 'client' ? '[se hizo cliente] ' : c.outcome === 'replied' ? '[contestó] ' : '';
    const probs = c.problems.map(p => `${p.problem} → ${p.solution}`).join(' | ');
    return `- ${tag}${probs}${c.hooks.length ? ` · ganchos usados: ${c.hooks.map(h => `«${h}»`).join(', ')}` : ''}`;
  }).join('\n');
}

/** Resumen para el panel: cuántos casos reales hay y cuántos funcionaron. */
export function prospectCasesStats({ filePath = DEFAULT_CASES_PATH } = {}) {
  const cases = readCases(filePath);
  return { total: cases.length, replied: cases.filter(c => c.outcome === 'replied').length, clients: cases.filter(c => c.outcome === 'client').length };
}
