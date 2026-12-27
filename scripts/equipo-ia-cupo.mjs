#!/usr/bin/env node
/**
 * Interruptor persistente de cupo para scripts/equipo-ia.sh.
 *
 * Guarda en .agent/equipo-ia-cupo.json qué IAs/modelos están sin cupo y hasta cuándo,
 * para que CUALQUIER chat o sesión saltee directo al respaldo sin reintentar ni duplicar pasadas.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const STATE_FILE = process.env.EQUIPO_IA_CUPO_FILE || path.join(REPO_ROOT, '.agent', 'equipo-ia-cupo.json');
const LOCK_FILE = `${STATE_FILE}.lock`;

const ALIAS_MAP = {
  muse: 'opencode/muse-ember-1.1-free',
  hy4: 'opencode/hy4-flash-free'
};

const KNOWN_MODELS = [
  'codex',
  'opencode/muse-ember-1.1-free',
  'opencode/hy4-flash-free',
  'freellmapi/auto',
  'freellmapi/qwen3.8-27b',
  'freellmapi/gemini-3.8-flash'
];

const MONTHS = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
  apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
  aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9,
  nov: 10, november: 10, dec: 11, december: 11
};

export function normalizeKey(raw) {
  const k = String(raw || '').trim();
  return ALIAS_MAP[k] || k;
}

export function nextLocalMidnight(now = new Date()) {
  const d = new Date(now.getTime());
  d.setHours(24, 0, 0, 0);
  return d;
}

/**
 * Intenta extraer la fecha de reinicio del mensaje de error de cuota.
 * Ej: "try again at Jan 24th, 2027 10:42 PM."
 * Si no hay fecha explícita, usa EQUIPO_IA_COOLDOWN_HORAS o la próxima medianoche local.
 */
export function parseResetDate(reason = '', now = new Date()) {
  const txt = String(reason || '');
  const m = txt.match(/try again at\s+([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM))?/i);
  if (m) {
    const mon = MONTHS[m[1].toLowerCase()];
    const day = Number(m[2]);
    const year = Number(m[3]);
    let hour = m[4] ? Number(m[4]) : 0;
    const min = m[5] ? Number(m[5]) : 0;
    const ampm = m[6] ? m[6].toUpperCase() : '';
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;
    if (mon !== undefined && day >= 1 && day <= 31 && year >= 2020) {
      const parsed = new Date(year, mon, day, hour, min, 0, 0);
      if (Number.isFinite(parsed.getTime()) && parsed.getTime() > now.getTime()) return parsed;
    }
  }
  const iso = txt.match(/\b(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?)\b/);
  if (iso) {
    const parsed = new Date(iso[1]);
    if (Number.isFinite(parsed.getTime()) && parsed.getTime() > now.getTime()) return parsed;
  }
  const hrs = Number(process.env.EQUIPO_IA_COOLDOWN_HORAS);
  if (Number.isFinite(hrs) && hrs > 0) {
    return new Date(now.getTime() + hrs * 3600_000);
  }
  return nextLocalMidnight(now);
}

export function parseManualUntil(spec = '', now = new Date()) {
  const s = String(spec || '').trim();
  if (!s) return nextLocalMidnight(now);
  if (/^\d+(\.\d+)?h?$/i.test(s)) {
    const hrs = Number(s.replace(/h$/i, ''));
    if (Number.isFinite(hrs) && hrs > 0) return new Date(now.getTime() + hrs * 3600_000);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, mo, d] = s.split('-').map(Number);
    return new Date(y, mo - 1, d, 23, 59, 59, 0);
  }
  const parsed = new Date(s);
  if (Number.isFinite(parsed.getTime())) return parsed;
  return nextLocalMidnight(now);
}

function formatLocal(iso) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return String(iso);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function cleanReason(reason = '') {
  return String(reason || '')
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

function readState() {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function pruneExpired(state, nowMs = Date.now()) {
  let changed = false;
  for (const [k, v] of Object.entries(state)) {
    const untilMs = Date.parse(v?.hasta || '');
    if (!v?.sinCupo || !Number.isFinite(untilMs) || untilMs <= nowMs) {
      delete state[k];
      changed = true;
    }
  }
  return changed;
}

function writeStateAtomic(state) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  const tmp = `${STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, STATE_FILE);
}

function withLock(fn) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  const deadline = Date.now() + 5000;
  let fd = null;
  while (fd === null) {
    try {
      fd = fs.openSync(LOCK_FILE, 'wx');
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      try {
        const st = fs.statSync(LOCK_FILE);
        if (Date.now() - st.mtimeMs > 5000) fs.unlinkSync(LOCK_FILE);
      } catch {}
      if (Date.now() > deadline) throw new Error('Lock ocupado al actualizar equipo-ia-cupo.json');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30);
    }
  }
  try {
    return fn();
  } finally {
    try { fs.closeSync(fd); } catch {}
    try { fs.unlinkSync(LOCK_FILE); } catch {}
  }
}

function getBlockedEntry(rawKey, nowMs = Date.now()) {
  const key = normalizeKey(rawKey);
  const state = readState();
  const entry = state[key];
  if (!entry?.sinCupo) return null;
  const untilMs = Date.parse(entry.hasta || '');
  if (!Number.isFinite(untilMs) || untilMs <= nowMs) return null;
  return { key, ...entry };
}

function main(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === 'status' || cmd === 'estado') {
    const nowMs = Date.now();
    const state = readState();
    if (pruneExpired(state, nowMs)) {
      withLock(() => {
        const fresh = readState();
        if (pruneExpired(fresh, Date.now())) writeStateAtomic(fresh);
      });
    }
    const keys = [...new Set([...KNOWN_MODELS, ...Object.keys(state)])];
    console.log('Estado del interruptor de cupo del equipo IA:');
    for (const k of keys) {
      const e = state[k];
      const active = e?.sinCupo && Date.parse(e.hasta || '') > nowMs;
      if (active) {
        console.log(`  ⛔ ${k}: SIN CUPO hasta ${formatLocal(e.hasta)}${e.manual ? ' (manual)' : ''}`);
      } else {
        console.log(`  ✅ ${k}: disponible`);
      }
    }
    return 0;
  }

  if (cmd === 'is-blocked') {
    const entry = getBlockedEntry(rest[0]);
    if (!entry) return 1;
    console.log(`hasta ${formatLocal(entry.hasta)}`);
    return 0;
  }

  if (cmd === 'mark') {
    const key = normalizeKey(rest[0]);
    if (!key) return 2;
    const reason = rest.slice(1).join(' ');
    const now = new Date();
    const until = parseResetDate(reason, now);
    withLock(() => {
      const state = readState();
      pruneExpired(state, now.getTime());
      state[key] = {
        sinCupo: true,
        desde: now.toISOString(),
        hasta: until.toISOString(),
        motivo: cleanReason(reason) || 'sin cupo detectado'
      };
      writeStateAtomic(state);
    });
    console.log(`hasta ${formatLocal(until.toISOString())}`);
    return 0;
  }

  if (cmd === 'mark-until') {
    const key = normalizeKey(rest[0]);
    if (!key) return 2;
    const now = new Date();
    const until = parseManualUntil(rest[1], now);
    const reason = rest.slice(2).join(' ') || 'desactivado manualmente';
    withLock(() => {
      const state = readState();
      pruneExpired(state, now.getTime());
      state[key] = {
        sinCupo: true,
        manual: true,
        desde: now.toISOString(),
        hasta: until.toISOString(),
        motivo: cleanReason(reason)
      };
      writeStateAtomic(state);
    });
    console.log(`⛔ ${key} marcado SIN CUPO hasta ${formatLocal(until.toISOString())}`);
    return 0;
  }

  if (cmd === 'reset') {
    const target = rest[0] ? normalizeKey(rest[0]) : '';
    withLock(() => {
      const state = readState();
      if (!target || target === 'all' || target === 'todo' || target === 'todos') {
        writeStateAtomic({});
      } else {
        delete state[target];
        pruneExpired(state);
        writeStateAtomic(state);
      }
    });
    console.log(target && !['all', 'todo', 'todos'].includes(target)
      ? `✅ ${target} habilitado nuevamente.`
      : '✅ Todos los interruptores de cupo fueron reiniciados.');
    return 0;
  }

  if (cmd === 'first-available') {
    const nowMs = Date.now();
    for (const candidate of rest) {
      if (!getBlockedEntry(candidate, nowMs)) {
        console.log(normalizeKey(candidate));
        return 0;
      }
    }
    return 1;
  }

  if (cmd === 'filter-available') {
    const nowMs = Date.now();
    const out = rest.filter(c => !getBlockedEntry(c, nowMs)).map(normalizeKey);
    if (!out.length) return 1;
    console.log(out.join('\n'));
    return 0;
  }

  if (cmd === 'plan-team') {
    // Recibe slots separados por espacio (ej: codex muse pool) y evita correr dos veces
    // el mismo modelo de respaldo cuando muse/hy4 ya están sin cupo.
    const nowMs = Date.now();
    const chains = {
      muse: ['opencode/muse-ember-1.1-free', 'opencode/hy4-flash-free', 'freellmapi/auto'],
      hy4: ['opencode/hy4-flash-free', 'freellmapi/auto'],
      pool: ['freellmapi/auto', 'freellmapi/qwen3.8-27b', 'freellmapi/gemini-3.8-flash']
    };
    const slotPriority = (slot) => {
      if (slot === 'codex') return 0;
      if (!chains[slot]) return 1;
      if (slot === 'pool') return 2;
      if (slot === 'muse') return 3;
      if (slot === 'hy4') return 4;
      return 5;
    };
    const ordered = rest.map((slot, idx) => ({ slot, idx })).sort((a, b) => slotPriority(a.slot) - slotPriority(b.slot) || a.idx - b.idx);
    const chosenSlots = new Map();
    const claimedModels = new Set();
    const skipped = [];

    for (const { slot } of ordered) {
      if (slot === 'codex') {
        const b = getBlockedEntry('codex', nowMs);
        if (b) { skipped.push(`codex (sin cupo hasta ${formatLocal(b.hasta)})`); continue; }
        chosenSlots.set(slot, 'codex');
        claimedModels.add('codex');
        continue;
      }
      const chain = chains[slot];
      if (!chain) {
        const b = getBlockedEntry(slot, nowMs);
        if (b) { skipped.push(`${slot} (sin cupo hasta ${formatLocal(b.hasta)})`); continue; }
        const norm = normalizeKey(slot);
        if (claimedModels.has(norm)) {
          skipped.push(`${slot} (ya lo cubre otra IA en esta pasada)`);
          continue;
        }
        chosenSlots.set(slot, norm);
        claimedModels.add(norm);
        continue;
      }
      const avail = chain.filter(m => !getBlockedEntry(m, nowMs));
      if (!avail.length) {
        skipped.push(`${slot} (toda su cadena sin cupo)`);
        continue;
      }
      const primary = avail[0];
      if (claimedModels.has(primary)) {
        skipped.push(`${slot} (su respaldo disponible ${primary} ya lo cubre otra IA en esta pasada)`);
        continue;
      }
      chosenSlots.set(slot, primary);
      claimedModels.add(primary);
    }

    const activeSlots = rest.filter(s => chosenSlots.has(s));
    for (const s of skipped) console.error(`[omitido] ${s}`);
    if (activeSlots.length) console.log(activeSlots.join(' '));
    return activeSlots.length ? 0 : 1;
  }

  console.error(`Comando desconocido: ${cmd}`);
  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
