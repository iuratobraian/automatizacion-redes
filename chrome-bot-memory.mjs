import fs from 'fs';
import path from 'path';
import { DATA_DIR } from './agency-manager.mjs';

const MAX_EVENTS = 150;
const COOLDOWN_STEPS_MIN = [5, 15, 45, 120];

export function normalizeAccount(handle) {
  return String(handle || '').trim().replace(/^@+/, '').toLowerCase();
}

function getMemoryFilePath() {
  return process.env.KS_BOT_MEMORY_FILE || path.join(DATA_DIR, 'chrome-bot-memory.json');
}

function emptyStore() {
  return { version: 1, accounts: {}, events: [] };
}

export function readBotMemory() {
  const file = getMemoryFilePath();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      version: 1,
      accounts: parsed?.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
      events: Array.isArray(parsed?.events) ? parsed.events : []
    };
  } catch {
    return emptyStore();
  }
}

function saveBotMemory(store) {
  const file = getMemoryFilePath();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (store.events.length > MAX_EVENTS) {
      store.events = store.events.slice(-MAX_EVENTS);
    }
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
    fs.renameSync(tmp, file);
  } catch {}
}

function ensureAccountEntry(store, handle, profileName = '') {
  const key = normalizeAccount(handle);
  if (!key) return null;
  const prev = store.accounts[key] || {};
  store.accounts[key] = {
    profileName: profileName || prev.profileName || `KS-${key}`,
    stableKey: prev.stableKey || '',
    lastExtensionId: prev.lastExtensionId || '',
    status: prev.status || 'unknown',
    lastOpenedAt: prev.lastOpenedAt || 0,
    lastSuccessAt: prev.lastSuccessAt || 0,
    lastFailureAt: prev.lastFailureAt || 0,
    lastFailureReason: prev.lastFailureReason || '',
    successCount: Number(prev.successCount) || 0,
    failCount: Number(prev.failCount) || 0,
    consecutiveFailures: Number(prev.consecutiveFailures) || 0,
    cooldownUntil: Number(prev.cooldownUntil) || 0,
    avgConnectMs: Number(prev.avgConnectMs) || 0,
    avgTaskMs: Number(prev.avgTaskMs) || 0,
    autoCloseCount: Number(prev.autoCloseCount) || 0,
    updatedAt: new Date().toISOString()
  };
  return store.accounts[key];
}

function pushEvent(store, { account, profileName = '', action, outcome, durationMs = 0, detail = '' }) {
  store.events.push({
    ts: new Date().toISOString(),
    account: normalizeAccount(account),
    profileName,
    action,
    outcome,
    durationMs: Math.max(0, Math.round(Number(durationMs) || 0)),
    detail: String(detail || '').slice(0, 220)
  });
  if (store.events.length > MAX_EVENTS) {
    store.events = store.events.slice(-MAX_EVENTS);
  }
}

export function getAccountMemory(handle) {
  const key = normalizeAccount(handle);
  if (!key) return null;
  return readBotMemory().accounts[key] || null;
}

/**
 * Registra la relación aprendida @cuenta <-> stableKey de Playwriter.
 * Si otro usuario tenía ese mismo stableKey, se lo reasigna al actual.
 */
export function rememberProfileBinding(handle, { profileName = '', stableKey = '', extensionId = '' } = {}) {
  const key = normalizeAccount(handle);
  if (!key) return null;
  const store = readBotMemory();
  if (stableKey) {
    for (const [otherKey, entry] of Object.entries(store.accounts)) {
      if (otherKey !== key && entry?.stableKey === stableKey) {
        entry.stableKey = '';
      }
    }
  }
  const entry = ensureAccountEntry(store, key, profileName);
  if (profileName) entry.profileName = profileName;
  if (stableKey) entry.stableKey = stableKey;
  if (extensionId) entry.lastExtensionId = extensionId;
  entry.updatedAt = new Date().toISOString();
  saveBotMemory(store);
  return entry;
}

export function getStableKeyForAccount(handle) {
  return getAccountMemory(handle)?.stableKey || '';
}

export function findHandleByStableKey(stableKey) {
  if (!stableKey) return '';
  const store = readBotMemory();
  for (const [key, entry] of Object.entries(store.accounts)) {
    if (entry?.stableKey === stableKey) return key;
  }
  return '';
}

/**
 * Decide si conviene abrir Chrome para esta cuenta ahora o respetar el enfriamiento/anti-spam.
 */
export function canOpenProfile(handle, { force = false, minOpenIntervalMs = 2 * 60_000, now = Date.now() } = {}) {
  if (force) return { allowed: true, reason: 'forced', waitRemainingMs: 0, status: 'forced' };
  const key = normalizeAccount(handle);
  if (!key) return { allowed: true, reason: 'no_account', waitRemainingMs: 0, status: 'unknown' };
  const entry = getAccountMemory(key);
  if (!entry) return { allowed: true, reason: 'first_run', waitRemainingMs: 0, status: 'unknown' };

  if (entry.cooldownUntil > now) {
    return {
      allowed: false,
      reason: entry.lastFailureReason || 'cooldown',
      waitRemainingMs: entry.cooldownUntil - now,
      status: entry.status || 'cooldown'
    };
  }
  if (entry.lastOpenedAt > 0 && (now - entry.lastOpenedAt) < minOpenIntervalMs) {
    return {
      allowed: false,
      reason: 'opened_recently',
      waitRemainingMs: minOpenIntervalMs - (now - entry.lastOpenedAt),
      status: entry.status || 'recent'
    };
  }
  return { allowed: true, reason: 'ok', waitRemainingMs: 0, status: entry.status || 'unknown' };
}

export function recordProfileOpened(handle, { profileName = '' } = {}) {
  const key = normalizeAccount(handle);
  if (!key) return;
  const store = readBotMemory();
  const entry = ensureAccountEntry(store, key, profileName);
  entry.lastOpenedAt = Date.now();
  entry.updatedAt = new Date().toISOString();
  pushEvent(store, { account: key, profileName: entry.profileName, action: 'open_profile', outcome: 'opened' });
  saveBotMemory(store);
}

export function recordConnectSuccess(handle, { profileName = '', stableKey = '', extensionId = '', connectMs = 0 } = {}) {
  const key = normalizeAccount(handle);
  if (!key) return;
  const store = readBotMemory();
  if (stableKey) {
    for (const [otherKey, other] of Object.entries(store.accounts)) {
      if (otherKey !== key && other?.stableKey === stableKey) other.stableKey = '';
    }
  }
  const entry = ensureAccountEntry(store, key, profileName);
  if (profileName) entry.profileName = profileName;
  if (stableKey) entry.stableKey = stableKey;
  if (extensionId) entry.lastExtensionId = extensionId;
  entry.status = 'healthy';
  entry.lastSuccessAt = Date.now();
  entry.lastFailureReason = '';
  entry.consecutiveFailures = 0;
  entry.cooldownUntil = 0;
  entry.successCount += 1;
  if (connectMs > 0) {
    entry.avgConnectMs = entry.avgConnectMs > 0
      ? Math.round(entry.avgConnectMs * 0.65 + connectMs * 0.35)
      : Math.round(connectMs);
  }
  entry.updatedAt = new Date().toISOString();
  pushEvent(store, {
    account: key,
    profileName: entry.profileName,
    action: 'connect',
    outcome: 'ok',
    durationMs: connectMs
  });
  saveBotMemory(store);
}

function classifyFailureStatus(reason) {
  const r = String(reason || '').toLowerCase();
  if (/playwriter/.test(r)) return 'needs_playwriter';
  if (/login|clave|password|sesi[oó]n/.test(r)) return 'needs_login';
  if (/challenge|two_factor|checkpoint/.test(r)) return 'challenge';
  return 'cooldown';
}

export function recordConnectFailure(handle, { profileName = '', reason = 'error', detail = '', now = Date.now() } = {}) {
  const key = normalizeAccount(handle);
  if (!key) return;
  const store = readBotMemory();
  const entry = ensureAccountEntry(store, key, profileName);
  entry.failCount += 1;
  entry.consecutiveFailures += 1;
  entry.lastFailureAt = now;
  entry.lastFailureReason = String(reason || 'error').slice(0, 120);
  entry.status = classifyFailureStatus(reason);
  const stepIdx = Math.min(entry.consecutiveFailures - 1, COOLDOWN_STEPS_MIN.length - 1);
  entry.cooldownUntil = now + COOLDOWN_STEPS_MIN[stepIdx] * 60_000;
  entry.updatedAt = new Date().toISOString();
  pushEvent(store, {
    account: key,
    profileName: entry.profileName,
    action: 'connect',
    outcome: 'fail',
    detail: detail || reason
  });
  saveBotMemory(store);
}

export function recordTaskFinished(handle, { action = 'bot_task', ok = true, durationMs = 0, closedWindow = false, detail = '' } = {}) {
  const key = normalizeAccount(handle);
  if (!key) return;
  const store = readBotMemory();
  const entry = ensureAccountEntry(store, key);
  if (durationMs > 0) {
    entry.avgTaskMs = entry.avgTaskMs > 0
      ? Math.round(entry.avgTaskMs * 0.65 + durationMs * 0.35)
      : Math.round(durationMs);
  }
  if (closedWindow) entry.autoCloseCount += 1;
  entry.updatedAt = new Date().toISOString();
  pushEvent(store, {
    account: key,
    profileName: entry.profileName,
    action,
    outcome: ok ? 'ok' : 'error',
    durationMs,
    detail: closedWindow ? (detail ? `${detail} · ventana cerrada` : 'ventana cerrada') : detail
  });
  saveBotMemory(store);
}

/** Calcula un timeout adaptativo para esperar la conexión del perfil según el historial aprendido. */
export function recommendedWaitMs(handle, { defaultMs = 45_000, minMs = 20_000, maxMs = 90_000 } = {}) {
  const avg = getAccountMemory(handle)?.avgConnectMs || 0;
  if (!(avg > 0)) return defaultMs;
  const est = Math.round(avg * 2.5 + 12_000);
  return Math.max(minMs, Math.min(maxMs, est));
}

export function clearAccountCooldown(handle = '') {
  const store = readBotMemory();
  const key = normalizeAccount(handle);
  if (key) {
    if (store.accounts[key]) {
      store.accounts[key].cooldownUntil = 0;
      store.accounts[key].consecutiveFailures = 0;
      store.accounts[key].status = 'unknown';
      store.accounts[key].updatedAt = new Date().toISOString();
    }
  } else {
    for (const entry of Object.values(store.accounts)) {
      entry.cooldownUntil = 0;
      entry.consecutiveFailures = 0;
      if (entry.status === 'cooldown' || entry.status === 'needs_playwriter') {
        entry.status = 'unknown';
      }
      entry.updatedAt = new Date().toISOString();
    }
  }
  pushEvent(store, { account: key || '*', action: 'reset_cooldown', outcome: 'ok' });
  saveBotMemory(store);
}

export function getBotMemorySummary({ limitEvents = 40 } = {}) {
  const store = readBotMemory();
  return {
    version: store.version,
    accounts: store.accounts,
    events: store.events.slice(-Math.max(1, limitEvents)).reverse()
  };
}
