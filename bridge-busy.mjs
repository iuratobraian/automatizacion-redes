/**
 * bridge-busy.mjs — Registro de lo que el puente está creando en este momento.
 * ─────────────────────────────────────────────────────────────
 * Cada 10 s se escribe .agent/puente-trabajando.json con las tareas en curso (tanda de la Fábrica, publicación en
 * Chrome, avatar, dibujos...). `reiniciar-servidor.sh` lo lee y espera a que la lista quede vacía antes de reiniciar,
 * así un reinicio por cambios de código no corta una pieza a medias (29-dic: ~20 reinicios en una tarde cortaron
 * tandas y terminaron en "Ese video ya se usó").
 */
import fs from 'fs';
import path from 'path';

export const BUSY_FILE_NAME = 'puente-trabajando.json';

// Tareas que los módulos anotan a mano (markBusy/clearBusy): id -> { tipo, detalle, desde }
const manual = new Map();

export function markBusy(id, { tipo = 'tarea', detalle = '' } = {}) {
  manual.set(String(id), { tipo, detalle: String(detalle).slice(0, 160), desde: new Date().toISOString() });
}

export function clearBusy(id) {
  manual.delete(String(id));
}

// Procesos de Chrome que son vigilancia continua (no crean nada): no frenan un reinicio
const MONITOR_KEYS = /:(dm_monitor|ig_comments)$/;

/** Tareas en curso a partir del mapa activeProcesses del puente. */
export function busyFromProcesses(activeProcesses) {
  const out = [];
  for (const [key, p] of activeProcesses || []) {
    if (p?.status !== 'running' || MONITOR_KEYS.test(key)) continue;
    out.push({ tipo: 'proceso', detalle: key, desde: p.startedAt || '' });
  }
  return out;
}

/** Tandas de avatar que corre ESTE proceso (según su libreta diaria). */
export function busyFromAvatarLedger(ledgerFile, { pid = process.pid, now = Date.now(), staleMin = 90 } = {}) {
  try {
    const data = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'));
    return Object.entries(data?.clients || {})
      .filter(([, st]) => st?.running && Number(st.running.pid) === pid
        && now - Date.parse(st.running.startedAt || 0) < staleMin * 60_000)
      .map(([clientId, st]) => ({ tipo: 'avatar', detalle: clientId, desde: st.running.startedAt }));
  } catch {
    return [];
  }
}

export function collectBusy(sources = []) {
  const jobs = [...manual.entries()].map(([id, j]) => ({ id, ...j }));
  for (const src of sources) {
    try { jobs.push(...(src() || [])); } catch {}
  }
  return jobs;
}

/** Arranca la escritura periódica del registro. Devuelve una función para detenerla. */
export function startBusyRegistry({ dataDir, sources = [], intervalMs = 10_000 } = {}) {
  if (process.env.NODE_TEST_CONTEXT || !dataDir) return () => {};
  const file = path.join(dataDir, BUSY_FILE_NAME);
  const write = () => {
    try {
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ pid: process.pid, updatedAt: new Date().toISOString(), jobs: collectBusy(sources) }, null, 1));
      fs.renameSync(tmp, file);
    } catch {}
  };
  write();
  const timer = setInterval(write, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
