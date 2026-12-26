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

export const FREELLMAPI_BASE_URL = process.env.FREELLMAPI_BASE_URL || 'http://127.0.0.1:31415/v1';
export const DEFAULT_FREELLMAPI_DB_PATH = path.join(os.homedir(), '.config', 'FreeLLMAPI', 'freeapi.db');

export const LLM_PROFILES = {
  fast: ['qwen3.8-27b', 'gpt-oss-120b', 'gpt-oss-20b', 'gemini-3.5-flash-lite', 'auto'],
  quality: ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemma-4-31b-it', 'qwen3.8-27b', 'auto']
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
