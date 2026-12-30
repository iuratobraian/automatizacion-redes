/**
 * pc-roles.mjs — Lo que le toca a ESTE puente según el panel (ver karen-agency-vercel/api/_shared/pc-fleet.mjs).
 * La PC se identifica con KS_PC_ID en .env.local: 'principal' (por defecto) o 'segunda'.
 */
import os from 'os';
import { readAgencyDB } from './agency-manager.mjs';
import { normalizePcId, pcRunsTaskFor, PRINCIPAL_PC } from './karen-agency-vercel/api/_shared/pc-fleet.mjs';

export const myPcId = () => normalizePcId(process.env.KS_PC_ID);
export const isPrincipalPc = () => myPcId() === PRINCIPAL_PC;
export const myHostName = () => os.hostname().slice(0, 60);

let cache = { at: 0, fleet: null, share: null, clients: [] };
const CACHE_MS = 15_000;

function refresh() {
  if (Date.now() - cache.at < CACHE_MS) return cache;
  let db = null;
  try { db = readAgencyDB(); } catch {}
  cache = {
    at: Date.now(),
    fleet: db?.pcFleet || null,
    share: db?.pcShare || null,
    clients: (db?.clients || []).map(c => ({ id: c.id, archived: c.archived, status: c.status }))
  };
  return cache;
}
export function currentPcFleet() { return refresh().fleet; }
export function currentPcShare() { return refresh().share; }
export const forgetPcFleetCache = () => { cache = { at: 0, fleet: null, share: null, clients: [] }; };

/**
 * ¿Este puente corre `task`? (clave de PC_TASKS o 'principal' para publicar, DMs, estadísticas, etc.)
 * Con `clientId`: si la tarea la hacen las dos PCs, ¿este cliente le toca a esta PC?
 */
// Hay código nuevo esperando: no se empieza producción nueva hasta reiniciar (routes/pc-fleet-routes.mjs).
// Publicar, DMs y lo demás de la principal siguen normales.
let draining = false;
export const setDrainingForUpdate = on => { draining = Boolean(on); };
export const isDrainingForUpdate = () => draining;

export function pcAllows(task, clientId = null) {
  if (draining && task !== 'principal') return false;
  const { fleet, share, clients } = refresh();
  return pcRunsTaskFor(fleet, share, task, myPcId(), { clientId, clients });
}
