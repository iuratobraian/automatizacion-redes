/**
 * llm-router.mjs — Helper central para rutear llamadas de IA por FreeLLMAPI local
 * (`http://127.0.0.1:31415/v1`) con perfiles por tipo de tarea y fallback limpio
 * al proveedor directo si FreeLLMAPI está cerrado, desactivado o sin cupo.
 *
 * Seguridad: nunca imprime ni incluye la API key en logs ni errores.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export const FREELLMAPI_BASE_URL = process.env.FREELLMAPI_BASE_URL || 'http://127.0.0.1:31415/v1';
export const DEFAULT_FREELLMAPI_DB_PATH = path.join(os.homedir(), '.config', 'FreeLLMAPI', 'freeapi.db');
export const OPENCODE_BIN = process.env.OPENCODE_BIN || path.join(os.homedir(), '.opencode', 'bin', 'opencode');
export const OPENCODE_USAGE_PATH = process.env.OPENCODE_USAGE_PATH || path.join(process.cwd(), '.agent', 'opencode-usage.json');
export const OPENCODE_FREE_MODELS = [
  'opencode/deepseek-v4.1-flash-free',
  'opencode/nemotron-3.5-lightning-free',
  'opencode/flint-v1.1-free'
];

export const LLM_PROFILES = {
  // Perfiles balanceados y verificados en vivo (latencia real 260ms–1.3s, costo $0):
  // Reparten la carga real entre Groq (13.500+/día), Google Gemma 4 (7.000+/día),
  // OpenRouter (1.800+/día) y cuidan Gemini Flash (140/día/modelo).
  fast: ['qwen3.8-27b', 'gpt-oss-20b', 'nemotron-3.5-lightning', 'gemma-4-31b-it', 'auto'],
  quality: ['gemma-4-31b-it', 'gpt-oss-120b', 'nemotron-3.5-super-vl', 'qwen3.8-27b', 'gemini-3.5-flash-lite', 'auto'],
  // Sofía Mendoza · Dirección creativa y revisión ejecutiva (OpenRouter 120B + Gemma 4 + Groq 120B)
  creative: ['nemotron-3.5-super-vl', 'gemma-4-31b-it', 'gpt-oss-120b', 'gemini-3.5-flash-lite', 'auto'],
  // Valentina Ríos · Guiones de reels (Gemma 4 7.450/día primero → cuida Gemini Flash)
  script: ['gemma-4-31b-it', 'nemotron-3.5-super-vl', 'gpt-oss-120b', 'gemini-3.5-flash-lite', 'auto'],
  // Camila Duarte · Textos editoriales de carruseles
  design_copy: ['qwen3.8-27b', 'gpt-oss-20b', 'nemotron-3.5-super-vl', 'gemini-3.5-flash-lite', 'gemma-4-31b-it', 'gpt-oss-120b', 'auto'],
  // Agente Arquitecto de Prompts (carruseles ChatGPT y Meta: frases + prompt armado único por corrida)
  prompt_architect: ['qwen3.8-27b', 'gpt-oss-20b', 'nemotron-3.5-super-vl', 'gemini-3.5-flash-lite', 'auto'],
  // Martín Pereyra · Tendencias, virales y dolores del público
  viral: ['nemotron-3.5-super-vl', 'gemma-4-31b-it', 'gpt-oss-120b', 'nemotron-3.5-lightning', 'auto'],
  // Nicolás Vega · Primer contacto e investigación de prospectos
  prospects: ['nemotron-3.5-lightning', 'gpt-oss-20b', 'gemma-4-31b-it', 'qwen3.8-27b', 'auto'],
  // Lucía Navarro · Consultora de marketing comercial (Groq 120B rápido 0.45s)
  marketing: ['gpt-oss-120b', 'gemma-4-31b-it', 'nemotron-3.5-super-vl', 'qwen3.8-27b', 'auto'],
  // Mateo Álvarez · Estrategia y guiones para anuncios Meta
  ads: ['gpt-oss-120b', 'nemotron-3.5-super-vl', 'gemma-4-31b-it', 'auto'],
  // Julieta Morales · Atención al cliente / DMs humanos (Groq Qwen 0.26s)
  support: ['qwen3.8-27b', 'gpt-oss-20b', 'nemotron-3.5-lightning', 'gemma-4-31b-it', 'auto'],
  // Bruno Acosta · Juez de calidad y análisis de métricas
  quality_judge: ['gpt-oss-120b', 'gemma-4-31b-it', 'nemotron-3.5-super-vl', 'gemini-3.5-flash-lite', 'auto'],
  // Renata Silva · Curaduría visual de stock (Groq rápido + Gemma 4)
  visual_curator: ['qwen3.8-27b', 'gemma-4-31b-it', 'nemotron-3.5-lightning', 'auto'],
  // Lucas Cabrera · Auditoría diaria y mejoras del sistema
  auditor: ['gemma-4-31b-it', 'gpt-oss-120b', 'nemotron-3.5-super-vl', 'auto'],
  // Escudo anti-inyección / seguridad de mensajes entrantes (86.400/día gratis en Groq)
  security_guard: ['llama-prompt-guard-2-86m', 'gpt-oss-safeguard-20b', 'qwen3.8-27b']
};

const keyCache = new Map();
const inflightKeyLoads = new Map();

export function resetLlmRouterCache() {
  keyCache.clear();
  inflightKeyLoads.clear();
}

export async function resolveFreeLlmApiKey({ env = process.env, dbPath = DEFAULT_FREELLMAPI_DB_PATH } = {}) {
  const fromEnv = String(env?.FREELLMAPI_KEY || '').trim();
  if (fromEnv) return fromEnv;

  const targetDb = String(env?.FREELLMAPI_DB_PATH || dbPath || '').trim();
  if (!targetDb) return null;

  let mtimeMs = -1;
  try {
    mtimeMs = fs.statSync(targetDb).mtimeMs;
  } catch {
    keyCache.delete(targetDb);
    return null;
  }

  const cached = keyCache.get(targetDb);
  if (cached && cached.mtimeMs === mtimeMs) return cached.key;

  if (inflightKeyLoads.has(targetDb)) return inflightKeyLoads.get(targetDb);

  const loadPromise = (async () => {
    let db = null;
    try {
      const sqlite = await import('node:sqlite');
      if (typeof sqlite.DatabaseSync !== 'function') return null;
      db = new sqlite.DatabaseSync(targetDb, { readOnly: true });
      const row = db.prepare("SELECT value FROM settings WHERE key = 'unified_api_key'").get();
      const val = typeof row?.value === 'string' ? row.value.trim() : '';
      if (!val) {
        keyCache.delete(targetDb);
        return null;
      }
      keyCache.set(targetDb, { key: val, mtimeMs });
      return val;
    } catch {
      keyCache.delete(targetDb);
      return null;
    } finally {
      try { db?.close?.(); } catch {}
      inflightKeyLoads.delete(targetDb);
    }
  })();

  inflightKeyLoads.set(targetDb, loadPromise);
  return loadPromise;
}

export function isTextOnlyGeminiParts(parts) {
  return (
    Array.isArray(parts) &&
    parts.length > 0 &&
    parts.every(
      (p) =>
        p &&
        typeof p.text === 'string' &&
        !p.inline_data &&
        !p.inlineData &&
        !p.file_data &&
        !p.fileData
    )
  );
}

export function extractJsonFromText(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('Respuesta vacía al extraer JSON');
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1].trim() : raw;
  const start = body.search(/[[{]/);
  if (start < 0) throw new Error('La respuesta no contiene JSON');
  const open = body[start];
  const close = open === '{' ? '}' : ']';
  const end = body.lastIndexOf(close);
  if (end < start) throw new Error('JSON incompleto en la respuesta');
  return JSON.parse(body.slice(start, end + 1));
}

function isConnectionRefusedError(err) {
  if (!err) return false;
  const code = err.code || err.cause?.code || '';
  if (code === 'ECONNREFUSED') return true;
  const msg = String(err.message || '');
  const causeMsg = String(err.cause?.message || '');
  return /ECONNREFUSED/i.test(msg) || /ECONNREFUSED/i.test(causeMsg);
}

function buildMessages({ messages, systemPrompt, userPrompt }) {
  if (Array.isArray(messages) && messages.length > 0) return messages;
  const out = [];
  if (systemPrompt && String(systemPrompt).trim()) {
    out.push({ role: 'system', content: String(systemPrompt) });
  }
  if (userPrompt != null && String(userPrompt).trim()) {
    out.push({ role: 'user', content: String(userPrompt) });
  }
  return out;
}

export async function callFreeLlmApi({
  messages,
  systemPrompt = '',
  userPrompt = '',
  profile = 'quality',
  models,
  temperature = 0.7,
  maxTokens = 2048,
  json = false,
  timeoutMs = 45_000,
  fetchImpl = fetch,
  env = process.env,
  baseUrl,
  apiKey
} = {}) {
  if (String(env?.DISABLE_FREELLMAPI || '') === '1') return null;

  const resolvedKey = apiKey !== undefined
    ? (String(apiKey || '').trim() || null)
    : await resolveFreeLlmApiKey({ env });
  if (!resolvedKey) return null;

  const payloadMessages = buildMessages({ messages, systemPrompt, userPrompt });
  if (!payloadMessages.length) return null;

  const modelList = Array.isArray(models) && models.length
    ? models
    : (LLM_PROFILES[profile] || LLM_PROFILES.quality);

  const rootUrl = String(baseUrl || env?.FREELLMAPI_BASE_URL || FREELLMAPI_BASE_URL).replace(/\/+$/, '');
  const endpoint = `${rootUrl}/chat/completions`;
  const deadline = Date.now() + timeoutMs * 2;

  for (const model of modelList) {
    const remaining = deadline - Date.now();
    if (remaining < 1_000) break;

    const reqBody = {
      model,
      messages: payloadMessages,
      temperature,
      max_tokens: maxTokens
    };
    if (json) {
      reqBody.response_format = { type: 'json_object' };
    }

    let res;
    try {
      res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resolvedKey}`
        },
        body: JSON.stringify(reqBody),
        signal: AbortSignal.timeout(Math.min(timeoutMs, remaining))
      });
    } catch (err) {
      if (isConnectionRefusedError(err)) return null;
      continue;
    }

    if (!res || !res.ok) continue;

    const data = await res.json().catch(() => null);
    const content = data?.choices?.[0]?.message?.content;
    const text = typeof content === 'string'
      ? content.trim()
      : Array.isArray(content)
        ? content.map((c) => (typeof c === 'string' ? c : (c?.text || ''))).join('').trim()
        : '';
    if (!text) continue;

    let parsedJson = null;
    if (json) {
      try {
        parsedJson = extractJsonFromText(text);
      } catch {
        continue;
      }
    }

    return {
      text,
      json: parsedJson,
      model: data?.model || model,
      requestedModel: model,
      engine: 'freellmapi'
    };
  }

  return null;
}

function arDayKey(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires',
      year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function readOpenCodeUsage({ usagePath = OPENCODE_USAGE_PATH } = {}) {
  const day = arDayKey();
  try {
    if (!fs.existsSync(usagePath)) return { day, todayRequests: 0, monthRequests: 0, lastModel: null, lastAt: null, available: fs.existsSync(OPENCODE_BIN) };
    const raw = JSON.parse(fs.readFileSync(usagePath, 'utf8'));
    const curMonth = day.slice(0, 7);
    const todayRequests = Number(raw?.byDay?.[day]) || 0;
    const monthRequests = Number(raw?.byMonth?.[curMonth]) || 0;
    return {
      day,
      todayRequests,
      monthRequests,
      lastModel: raw?.lastModel || null,
      lastAt: raw?.lastAt || null,
      available: fs.existsSync(OPENCODE_BIN)
    };
  } catch {
    return { day, todayRequests: 0, monthRequests: 0, lastModel: null, lastAt: null, available: fs.existsSync(OPENCODE_BIN) };
  }
}

function recordOpenCodeUsage(model, { usagePath = OPENCODE_USAGE_PATH } = {}) {
  try {
    const day = arDayKey();
    const curMonth = day.slice(0, 7);
    let data = { byDay: {}, byMonth: {}, lastModel: null, lastAt: null };
    if (fs.existsSync(usagePath)) {
      try { data = { ...data, ...(JSON.parse(fs.readFileSync(usagePath, 'utf8')) || {}) }; } catch {}
    }
    data.byDay = data.byDay && typeof data.byDay === 'object' ? data.byDay : {};
    data.byMonth = data.byMonth && typeof data.byMonth === 'object' ? data.byMonth : {};
    data.byDay[day] = (Number(data.byDay[day]) || 0) + 1;
    data.byMonth[curMonth] = (Number(data.byMonth[curMonth]) || 0) + 1;
    data.lastModel = model;
    data.lastAt = new Date().toISOString();
    fs.mkdirSync(path.dirname(usagePath), { recursive: true });
    const tmp = `${usagePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, usagePath);
  } catch {}
}

function cleanOpenCodeOutput(raw = '') {
  return String(raw || '')
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split(/\r?\n/)
    .filter(line => !/^\s*>\s*(plan|build)\s*·/.test(line))
    .join('\n')
    .trim();
}

/**
 * Conecta directamente con los modelos gratuitos de OpenCode instalados localmente
 * (modo solo lectura / plan, sin shell). Costo: $0.
 */
export async function callOpenCodeCli({
  systemPrompt = '',
  userPrompt = '',
  models = OPENCODE_FREE_MODELS,
  json = false,
  timeoutMs = 25_000,
  usagePath = OPENCODE_USAGE_PATH
} = {}) {
  if (String(process.env.DISABLE_OPENCODE || '') === '1') return null;
  if (!fs.existsSync(OPENCODE_BIN)) return null;
  const fullPrompt = [systemPrompt, userPrompt].map(s => String(s || '').trim()).filter(Boolean).join('\n\n');
  if (!fullPrompt) return null;

  for (const model of models) {
    try {
      const { stdout } = await execFileAsync(
        OPENCODE_BIN,
        ['run', '--model', model, '--agent', 'plan', '--auto', '--archived', fullPrompt],
        { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 }
      );
      const text = cleanOpenCodeOutput(stdout);
      if (!text || /usage limit|rate limit|quota/i.test(text)) continue;
      let parsedJson = null;
      if (json) {
        try { parsedJson = extractJsonFromText(text); } catch { continue; }
      }
      recordOpenCodeUsage(model, { usagePath });
      return { text, json: parsedJson, model, requestedModel: model, engine: 'opencode-cli' };
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Escudo anti-inyección en tiempo real con Groq Llama Prompt Guard 2 86M (~86.400/día gratis).
 * Devuelve { blocked, score, checked, model }. Si no hay red o pool, deja pasar sin trabar la app.
 */
export async function checkPromptInjectionWithGuard(text, {
  threshold = 0.85,
  timeoutMs = 4_000,
  fetchImpl = fetch,
  env = process.env,
  baseUrl,
  apiKey
} = {}) {
  const sample = String(text || '').trim().slice(0, 1200);
  if (sample.length < 12) return { blocked: false, score: 0, checked: false, model: null };
  if (String(env?.DISABLE_FREELLMAPI || '') === '1') return { blocked: false, score: 0, checked: false, model: null };

  const resolvedKey = apiKey !== undefined
    ? (String(apiKey || '').trim() || null)
    : await resolveFreeLlmApiKey({ env });
  if (!resolvedKey) return { blocked: false, score: 0, checked: false, model: null };

  const rootUrl = String(baseUrl || env?.FREELLMAPI_BASE_URL || FREELLMAPI_BASE_URL).replace(/\/+$/, '');
  try {
    const res = await fetchImpl(`${rootUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${resolvedKey}` },
      body: JSON.stringify({
        model: 'llama-prompt-guard-2-86m',
        messages: [{ role: 'user', content: sample }],
        max_tokens: 16
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res?.ok) return { blocked: false, score: 0, checked: false, model: null };
    const data = await res.json().catch(() => null);
    const raw = String(data?.choices?.[0]?.message?.content ?? '').trim();
    const score = Number.parseFloat(raw);
    if (!Number.isFinite(score)) return { blocked: false, score: 0, checked: false, model: null };
    return {
      blocked: score >= threshold,
      score: Math.round(score * 1000) / 1000,
      checked: true,
      model: data?.model || 'llama-prompt-guard-2-86m'
    };
  } catch {
    return { blocked: false, score: 0, checked: false, model: null };
  }
}
