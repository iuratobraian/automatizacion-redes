/**
 * avatar-phrase-memory.mjs — Frases del avatar que no se repiten y que escribe el equipo IA.
 * ─────────────────────────────────────────────────────────────
 * 1) Memoria propia de frases ya grabadas (.agent/avatar-used-hooks.json). La lista `avatarConfig.usedHooks`
 *    de la base la pisaban guardados hechos con copias viejas (pasó con Karen: volvía a 0 y repetía siempre las
 *    primeras frases del banco). Este archivo solo crece: al elegir frases se une con la de la base.
 * 2) Cuando a una cuenta le quedan pocas frases PROPIAS sin usar, Valentina (guionista, con la voz de la cuenta y
 *    lo aprendido de sus métricas) escribe aperturas nuevas y se suman a `customHooks`, que se eligen antes que el
 *    banco genérico del rubro.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { avatarHookKey, isConnectorAvatarPhrase, normalizeAvatarNiche } from './avatar-hooks.mjs';
import { getRolePools } from './avatar-balance.mjs';
import { accountVoiceFor, HOOK_PATTERNS } from './agent-knowledge-base.mjs';
import { buildClientLearningBlock } from './content-learning-loop.mjs';
import { cleanAiText } from './karen-agency-vercel/api/_shared/reel-copy.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent')) ? ROOT_CANDIDATE : __dirname;
export const DEFAULT_USED_HOOKS_PATH = path.join(PROJECT_ROOT, '.agent', 'avatar-used-hooks.json');
const MAX_PER_CLIENT = 1500;
export const MIN_UNUSED_OPENERS = 8;
export const MAX_CUSTOM_HOOKS = 100;
/** Modelos del pool de IAs por intento (sin nemotron: devuelve la plantilla del JSON en vez de frases). */
export const AVATAR_WRITER_MODELS = [
  ['gemma-4-31b-it', 'gpt-oss-120b', 'qwen3.8-27b', 'gemini-3.5-flash-lite'],
  ['gpt-oss-120b', 'qwen3.8-27b', 'gemini-3.5-flash-lite', 'gemma-4-31b-it']
];

function readFile(filePath) {
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (raw && typeof raw.clients === 'object' && raw.clients) return raw;
  } catch {}
  return { version: 1, clients: {} };
}

function writeFile(data, filePath) {
  if (process.env.NODE_TEST_CONTEXT && filePath === DEFAULT_USED_HOOKS_PATH) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, filePath);
}

/** Une listas de frases sin duplicar, conservando el orden (lo más viejo primero). */
export function unionPhrases(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const raw of Array.isArray(list) ? list : []) {
      const clean = String(raw || '').replace(/×/g, '').trim();
      const k = avatarHookKey(clean);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(clean);
    }
  }
  return out;
}

export function durableUsedHooks(clientId, { filePath = DEFAULT_USED_HOOKS_PATH } = {}) {
  const list = readFile(filePath).clients[String(clientId || '')];
  return Array.isArray(list) ? list : [];
}

/** Anota frases grabadas. Nunca tira error. */
export function recordUsedAvatarPhrases(clientId, phrases = [], { filePath = DEFAULT_USED_HOOKS_PATH } = {}) {
  const id = String(clientId || '').trim();
  if (!id || !Array.isArray(phrases) || !phrases.length) return [];
  try {
    const data = readFile(filePath);
    data.clients[id] = unionPhrases(data.clients[id], phrases).slice(-MAX_PER_CLIENT);
    writeFile(data, filePath);
    return data.clients[id];
  } catch {
    return [];
  }
}

/** Frases que ya están grabadas en la carpeta Avatar del cliente (historial real, aunque la lista se haya borrado). */
export function recordedAvatarPhrases(client) {
  return (Array.isArray(client?.uploads) ? client.uploads : [])
    .filter(u => u && (u.category === 'avatar' || u.isAvatarHook) && u.avatarRole !== 'silent')
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    .map(u => u.avatarPhrase || (u.avatarUnsplit ? '' : u.avatarHook))
    .filter(Boolean);
}

/** Antes de elegir frases: la lista de usadas del cliente pasa a ser la unión (grabadas + memoria propia + base). */
export function applyDurableUsedHooks(client, { filePath = DEFAULT_USED_HOOKS_PATH } = {}) {
  if (!client?.id) return [];
  client.avatarConfig = client.avatarConfig || {};
  const merged = unionPhrases(recordedAvatarPhrases(client), durableUsedHooks(client.id, { filePath }), client.avatarConfig.usedHooks);
  client.avatarConfig.usedHooks = merged;
  return merged;
}

/** Cuántas frases PROPIAS de la cuenta (escritas para ella, van antes que el banco genérico) le quedan sin usar. */
export function unusedOwnOpenersCount(client, { filePath = DEFAULT_USED_HOOKS_PATH } = {}) {
  const used = new Set(unionPhrases(recordedAvatarPhrases(client), durableUsedHooks(client?.id, { filePath }), client?.avatarConfig?.usedHooks).map(avatarHookKey));
  const own = Array.isArray(client?.avatarConfig?.customHooks) ? client.avatarConfig.customHooks : [];
  return own.filter(p => !used.has(avatarHookKey(p))).length;
}

/** Cuántas aperturas (ganchos) le quedan sin usar a la cuenta. */
export function unusedOpenersCount(client, { filePath = DEFAULT_USED_HOOKS_PATH } = {}) {
  const used = new Set(unionPhrases(recordedAvatarPhrases(client), durableUsedHooks(client?.id, { filePath }), client?.avatarConfig?.usedHooks).map(avatarHookKey));
  const pools = getRolePools(client || {});
  return pools.gancho.filter(p => !used.has(avatarHookKey(p))).length;
}

// Cifras escritas en palabras con unidad ("tres años", "cinco mil pesos"): son datos inventados
const NUMBER_WORDS_RE = /\b(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|veinte|treinta|cien|mil|millones?)\s+(a[nñ]os|meses|semanas|d[ií]as|horas|minutos|veces|clientes|seguidores|pesos|d[oó]lares|mil|millones|ventas|cuentas)\b/i;
const BAD_RE = /\d|%|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]|^(gancho|hook|cierre|cta|conector)\s*[:\-]/iu;

function tokens(t) {
  return new Set(String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zñ\s]/g, ' ').split(/\s+/).filter(w => w.length >= 4));
}
function similarity(a, b) {
  const A = tokens(a); const B = tokens(b);
  if (!A.size || !B.size) return 0;
  let i = 0;
  for (const w of A) if (B.has(w)) i++;
  return i / (A.size + B.size - i);
}

/** Filtra lo que escribió la IA: frases cortas para ~3 s, sin cifras ni emojis ni parecidas a las existentes. */
export function validateNewOpeners(candidates = [], existing = []) {
  const out = [];
  const known = [...existing];
  for (const raw of Array.isArray(candidates) ? candidates : []) {
    const p = String(raw || '').replace(/\s+/g, ' ').replace(/^["'«“\-–•\s]+|["'»”\s]+$/g, '').trim();
    const words = p.split(' ').filter(Boolean).length;
    if (words < 5 || words > 14 || p.length > 95) continue;
    if (BAD_RE.test(p) || NUMBER_WORDS_RE.test(p)) continue;
    if (!/[.?!]$/.test(p)) continue;
    if (isConnectorAvatarPhrase(p)) continue;
    const k = avatarHookKey(p);
    if (!k || known.some(x => avatarHookKey(x) === k || similarity(x, p) >= 0.6)) continue;
    out.push(p);
    known.push(p);
  }
  return out;
}

export function openersPrompt({ client = {}, count = 12, avoid = [] } = {}) {
  const niche = normalizeAvatarNiche(client?.avatarConfig?.niche || client?.niche || '');
  return [
    `Escribí ${count} frases NUEVAS de APERTURA para el avatar (video de la persona hablando a cámara) de la cuenta @${String(client.igHandle || '').replace(/^@/, '')} (rubro: ${niche || client.niche || 'general'}).`,
    'Cada frase:',
    '- se dice en unos 3 segundos (6 a 12 palabras) y se entiende sola, porque después se corta y abre un reel;',
    '- abre una tensión que obliga a quedarse: un error caro, una contradicción, una situación cotidiana reconocible o una pregunta muy específica del rubro;',
    '- primera persona o hablándole al espectador, español rioplatense con voseo, natural, nada de folleto;',
    '- SIN números ni cifras (tampoco escritas en palabras como "tres años"), porcentajes, emojis, marcas ni promesas de resultados;',
    '- sin inventar experiencias personales concretas (pérdidas, montos, fechas): si es en primera persona, que sea una opinión o algo que la cuenta hace siempre;',
    '- voseo rioplatense siempre ("fijate", "olvidate", "pasás"), nunca "tú" ni "olvídate";',
    '- termina en punto, signo de pregunta o de exclamación.',
    'Variá el tipo de apertura entre frases (no empieces dos igual).',
    avoid.length ? `NO repitas ni parafrasees estas (ya se grabaron): ${avoid.slice(-25).map(a => `«${a}»`).join(' ')}` : '',
    `Respondé SOLO un objeto JSON con una única clave "frases" cuyo valor es la lista de las ${count} frases, cada una escrita completa.`
  ].filter(Boolean).join('\n');
}

/** Prompt de sistema liviano para Valentina: oficio de ganchos + voz de la cuenta + lo aprendido de sus métricas. */
export function avatarWriterSystemPrompt(client = {}) {
  const voice = accountVoiceFor(client);
  let learning = '';
  try { learning = buildClientLearningBlock(client, { role: 'script_writer', format: 'reel', maxChars: 900 }); } catch {}
  return [
    'Sos Valentina Ríos, guionista principal de Studio KS Marketing. Escribís frases cortas que dice el avatar de la cuenta mirando a cámara para abrir reels de Instagram.',
    `Tipos de apertura que frenan el scroll: ${HOOK_PATTERNS.map(h => h.how).join(' | ')}`,
    voice ? `VOZ DE ESTA CUENTA: ${voice}` : '',
    learning,
    'Nunca inventes cifras, resultados ni anécdotas. Español rioplatense natural.'
  ].filter(Boolean).join('\n\n');
}

/**
 * Si a la cuenta le quedan menos de `minUnused` aperturas sin usar, le pide frases nuevas al equipo IA y las suma
 * a sus frases propias. `callLlm({systemPrompt,userPrompt})` → { json } ; `updateDb(mutator)` guarda en la base.
 */
export async function ensureFreshAvatarPhrases(client, {
  callLlm,
  buildSystemPrompt = avatarWriterSystemPrompt,
  updateDb,
  minUnused = MIN_UNUSED_OPENERS,
  count = 12,
  filePath = DEFAULT_USED_HOOKS_PATH,
  log = () => {}
} = {}) {
  if (!client?.id || typeof callLlm !== 'function' || typeof updateDb !== 'function') return { added: [], skipped: 'sin-config' };
  const unused = unusedOwnOpenersCount(client, { filePath });
  if (unused >= minUnused) return { added: [], skipped: 'alcanza', unused };
  const used = unionPhrases(recordedAvatarPhrases(client), durableUsedHooks(client.id, { filePath }), client.avatarConfig?.usedHooks);
  const existing = unionPhrases(client.avatarConfig?.customHooks, used, getRolePools(client).gancho);
  let added = [];
  let lastErr = null;
  // Dos intentos: los modelos gratis a veces devuelven la plantilla vacía o frases inválidas
  for (let attempt = 0; attempt < 2 && added.length < 3; attempt++) {
    let res = null;
    try {
      res = await callLlm({ systemPrompt: buildSystemPrompt(client), userPrompt: openersPrompt({ client, count, avoid: used }), attempt, models: AVATAR_WRITER_MODELS[attempt] || AVATAR_WRITER_MODELS[0] });
    } catch (err) { lastErr = err; continue; }
    const list = Array.isArray(res?.json?.frases) ? res.json.frases : Array.isArray(res?.json) ? res.json : [];
    added = unionPhrases(added, validateNewOpeners(list.map(ph => typeof ph === 'string' ? cleanAiText(ph) : ph), [...existing, ...added]));
  }
  if (!added.length && lastErr) {
    log(`🧑 Frases de avatar: el equipo IA no respondió (${lastErr.message}).`);
    return { added: [], skipped: 'ia-error', unused };
  }
  if (!added.length) return { added: [], skipped: 'nada-valido', unused };
  updateDb(db => {
    const c = (db.clients || []).find(x => x.id === client.id);
    if (!c) return;
    c.avatarConfig = c.avatarConfig || {};
    const current = Array.isArray(c.avatarConfig.customHooks) ? c.avatarConfig.customHooks : [];
    // Las frases propias que ya se grabaron dejan lugar a las nuevas (tope de 100)
    const usedKeys = new Set(used.map(avatarHookKey));
    const keep = current.filter(h => !usedKeys.has(avatarHookKey(h)));
    c.avatarConfig.customHooks = unionPhrases(keep, added).slice(-MAX_CUSTOM_HOOKS);
  });
  client.avatarConfig = client.avatarConfig || {};
  client.avatarConfig.customHooks = unionPhrases(client.avatarConfig.customHooks, added).slice(-MAX_CUSTOM_HOOKS);
  log(`🧑 Frases de avatar: Valentina escribió ${added.length} aperturas nuevas para ${client.businessName || client.igHandle} (le quedaban ${unused}).`);
  return { added, unused };
}
