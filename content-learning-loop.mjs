/**
 * content-learning-loop.mjs — Registro de aprendizaje por cuenta + bloque para el prompt de la próxima producción.
 * ─────────────────────────────────────────────────────────────
 * La lógica pura vive en karen-agency-vercel/api/_shared/content-learning.mjs (la usa también la nube).
 * Acá se suma el registro en disco (.agent/content-learning.json) para lo que no queda guardado en un post:
 * carruseles evaluados por Gemini antes de producir, rechazos del dueño con motivo, resultados de dibujos.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { summarizeClientLearning, formatLearningBlock } from './karen-agency-vercel/api/_shared/content-learning.mjs';

export * from './karen-agency-vercel/api/_shared/content-learning.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent')) ? ROOT_CANDIDATE : __dirname;
export const DEFAULT_LEARNING_PATH = path.join(PROJECT_ROOT, '.agent', 'content-learning.json');

export const LEARNING_EVENT_KINDS = new Set(['quality', 'approved', 'rejected', 'published', 'cartoon']);
const MAX_EVENTS_PER_CLIENT = 150;
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Qué formato le importa a cada rol (para mostrarle el aprendizaje que le sirve). */
export const ROLE_FORMAT = {
  script_writer: 'reel',
  video_editor: 'reel',
  voice_director: 'reel',
  director_mentor: 'reel',
  carousel_director: 'carrusel',
  carousel_grid: 'carrusel',
  prompt_architect: 'carrusel',
  story_director: 'historia'
};

export function readLearningLedger(filePath = DEFAULT_LEARNING_PATH) {
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (raw && typeof raw.clients === 'object' && raw.clients) return { version: 1, clients: raw.clients };
  } catch {}
  return { version: 1, clients: {} };
}

function writeLedger(data, filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, filePath);
}

/**
 * Guarda un resultado. kind: quality | approved | rejected | published | cartoon.
 * Nunca tira error: si el disco falla, la producción sigue.
 */
export function recordContentOutcome({ clientId, kind, format = '', hook = '', score = null, reasons = [], source = '', meta = null } = {}, { filePath = DEFAULT_LEARNING_PATH, now = new Date() } = {}) {
  const id = clip(clientId, 80);
  if (!id || !LEARNING_EVENT_KINDS.has(kind)) return null;
  const event = {
    at: now.toISOString(),
    kind,
    ...(format ? { format: clip(format, 20) } : {}),
    ...(hook ? { hook: clip(hook, 120) } : {}),
    ...(Number.isFinite(Number(score)) && score !== null ? { score: Math.round(Number(score)) } : {}),
    reasons: (Array.isArray(reasons) ? reasons : [reasons]).map(r => clip(r, 160)).filter(Boolean).slice(0, 4),
    ...(source ? { source: clip(source, 40) } : {}),
    ...(meta && typeof meta === 'object' ? { meta } : {})
  };
  // Bajo `node --test` nunca se escribe el registro real (los tests pasan su propio filePath)
  if (process.env.NODE_TEST_CONTEXT && filePath === DEFAULT_LEARNING_PATH) return event;
  try {
    const data = readLearningLedger(filePath);
    const list = Array.isArray(data.clients[id]) ? data.clients[id] : [];
    list.push(event);
    data.clients[id] = list.slice(-MAX_EVENTS_PER_CLIENT);
    writeLedger(data, filePath);
  } catch {}
  return event;
}

export function clientLearningEvents(clientId, { filePath = DEFAULT_LEARNING_PATH } = {}) {
  const list = readLearningLedger(filePath).clients[String(clientId || '')];
  return Array.isArray(list) ? list : [];
}

/**
 * Bloque «lo que aprendimos de esta cuenta» para el rol y formato pedidos.
 * Si para el formato del rol todavía no hay datos, usa lo aprendido de la cuenta en general.
 */
export function buildClientLearningBlock(client, { role = '', format = '', filePath = DEFAULT_LEARNING_PATH, now = Date.now(), maxChars = 1500 } = {}) {
  if (!client || typeof client !== 'object' || !client.id) return '';
  try {
    const events = clientLearningEvents(client.id, { filePath });
    const fmt = format || ROLE_FORMAT[role] || '';
    let block = formatLearningBlock(summarizeClientLearning(client, { now, format: fmt, events }), { maxChars });
    if (!block && fmt) block = formatLearningBlock(summarizeClientLearning(client, { now, events }), { maxChars });
    return block;
  } catch {
    return '';
  }
}
