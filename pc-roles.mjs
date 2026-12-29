/**
 * pc-roles.mjs — Lo que le toca a ESTE puente según el panel (ver karen-agency-vercel/api/_shared/pc-fleet.mjs).
 * La PC se identifica con KS_PC_ID en .env.local: 'principal' (por defecto) o 'segunda'.
 */
import os from 'os';
import { readAgencyDB } from './agency-manager.mjs';
import { normalizePcId, pcRunsTask, PRINCIPAL_PC } from './karen-agency-vercel/api/_shared/pc-fleet.mjs';

export const myPcId = () => normalizePcId(process.env.KS_PC_ID);
export const isPrincipalPc = () => myPcId() === PRINCIPAL_PC;
export const myHostName = () => os.hostname().slice(0, 60);

let cache = { at: 0, fleet: null };
const CACHE_MS = 15_000;

export function currentPcFleet() {
  if (Date.now() - cache.at < CACHE_MS) return cache.fleet;
  let fleet = null;
  try { fleet = readAgencyDB().pcFleet || null; } catch {}
  cache = { at: Date.now(), fleet };
  return fleet;
}
export const forgetPcFleetCache = () => { cache = { at: 0, fleet: null }; };

/** ¿Este puente corre `task`? (clave de PC_TASKS o 'principal' para publicar, DMs, estadísticas, etc.) */
export function pcAllows(task) {
  return pcRunsTask(currentPcFleet(), task, myPcId());
}
