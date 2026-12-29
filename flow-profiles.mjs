/**
 * flow-profiles.mjs — Gestión y rotación automática de 3 perfiles de Google Chrome para Google Flow PRO:
 * `flow1`, `flow2` y `flow3`.
 *
 * Permite triplicar la cuota mensual de tokens/puntos de Flow: usa cada cuenta hasta que se agote
 * (puntos < costo del pedido o aviso de límite) y salta automáticamente a la siguiente disponible.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_FLOW_PROFILES = [
  { id: 'flow1', label: 'Flow 1', profileDir: 'flow1', email: '', puntos: null, reset: '', plan: '', agotado: false, leidoEn: null },
  { id: 'flow2', label: 'Flow 2', profileDir: 'flow2', email: '', puntos: null, reset: '', plan: '', agotado: false, leidoEn: null },
  { id: 'flow3', label: 'Flow 3', profileDir: 'flow3', email: '', puntos: null, reset: '', plan: '', agotado: false, leidoEn: null }
];

export const FLOW_MIN_CLIP_POINTS = 30;

export function detectChromeProfilesRoot() {
  const candidates = [
    path.join(os.homedir(), '.var/app/com.google.Chrome/config/google-chrome'),
    path.join(os.homedir(), '.config/google-chrome')
  ];
  return candidates.find(d => fs.existsSync(d)) || candidates[0];
}

/**
 * Crea en disco las carpetas de perfil `flow1`, `flow2` y `flow3` en Chrome con su nombre propio
 * (no toca `Local State` para evitar conflictos si Chrome está abierto).
 */
export function ensureFlowChromeProfiles({ root = detectChromeProfilesRoot(), profiles = DEFAULT_FLOW_PROFILES } = {}) {
  fs.mkdirSync(root, { recursive: true });
  const results = [];
  for (const p of profiles) {
    const dir = path.join(root, p.profileDir);
    const created = !fs.existsSync(dir);
    fs.mkdirSync(dir, { recursive: true });
    const prefPath = path.join(dir, 'Preferences');
    if (!fs.existsSync(prefPath)) {
      fs.writeFileSync(prefPath, JSON.stringify({
        profile: { name: p.profileDir },
        session: { restore_on_startup: 5 }
      }, null, 2));
    } else {
      try {
        const pref = JSON.parse(fs.readFileSync(prefPath, 'utf8'));
        if (pref.profile?.name !== p.profileDir) {
          pref.profile = { ...(pref.profile || {}), name: p.profileDir };
          fs.writeFileSync(prefPath, JSON.stringify(pref));
        }
      } catch {}
    }
    results.push({ id: p.id, profileDir: p.profileDir, dir, created });
  }
  return results;
}

export function normalizeFlowAccounts(raw) {
  const byId = new Map((Array.isArray(raw) ? raw : []).map(a => [a?.id, a]));
  return DEFAULT_FLOW_PROFILES.map(base => {
    const cur = byId.get(base.id) || {};
    return {
      ...base,
      email: String(cur.email || '').trim().toLowerCase(),
      puntos: cur.puntos != null && Number.isFinite(Number(cur.puntos)) ? Math.max(0, Number(cur.puntos)) : null,
      reset: String(cur.reset || '').trim().slice(0, 40),
      plan: String(cur.plan || '').trim().slice(0, 20),
      agotado: cur.agotado === true,
      leidoEn: cur.leidoEn || null
    };
  });
}

export function createFlowAccountsStore(file) {
  const read = () => {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return normalizeFlowAccounts(parsed?.accounts || parsed);
    } catch {
      return normalizeFlowAccounts([]);
    }
  };
  const write = (accounts) => {
    const normalized = normalizeFlowAccounts(accounts);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ accounts: normalized, updatedAt: new Date().toISOString() }, null, 2));
    fs.renameSync(`${file}.tmp`, file);
    return normalized;
  };
  const update = (fn) => {
    const list = read();
    const out = fn(list);
    write(list);
    return out;
  };
  return { read, write, update };
}

/**
 * Elige la primera cuenta de Flow disponible (flow1 → flow2 → flow3) que tenga saldo suficiente.
 */
export function pickNextFlowAccount(accounts = [], neededPoints = FLOW_MIN_CLIP_POINTS) {
  const list = normalizeFlowAccounts(accounts);
  const min = Math.max(FLOW_MIN_CLIP_POINTS, Number(neededPoints) || FLOW_MIN_CLIP_POINTS);
  // Prioridad: cuentas con email o saldo conocido primero en orden flow1 → flow2 → flow3.
  const hasKnownActive = list.find(a => !a.agotado && a.puntos != null && a.puntos >= min);
  if (hasKnownActive) return hasKnownActive;
  const unknownNotExhausted = list.find(a => !a.agotado && a.puntos == null);
  return unknownNotExhausted || null;
}

/**
 * Actualiza el saldo de una cuenta de Flow y la marca como agotada si no alcanza para un clip (30 pts).
 */
export function applyFlowBalance(accounts, accountId, { puntos, reset = '', plan = '', email = '' } = {}) {
  const list = normalizeFlowAccounts(accounts);
  const acc = list.find(a => a.id === accountId) || list[0];
  if (!acc) return list;
  if (email) acc.email = String(email).trim().toLowerCase();
  if (puntos != null && Number.isFinite(Number(puntos))) {
    acc.puntos = Math.max(0, Number(puntos));
    acc.agotado = acc.puntos < FLOW_MIN_CLIP_POINTS;
  }
  if (reset) acc.reset = String(reset).trim().slice(0, 40);
  if (plan) acc.plan = String(plan).trim().slice(0, 20);
  acc.leidoEn = new Date().toISOString();
  return list;
}

export function totalFlowPoints(accounts = []) {
  const list = normalizeFlowAccounts(accounts);
  let total = 0;
  let known = 0;
  for (const a of list) {
    if (a.puntos != null) { total += a.puntos; known++; }
  }
  return { total: known ? total : null, knownCount: known, accountCount: list.length };
}
