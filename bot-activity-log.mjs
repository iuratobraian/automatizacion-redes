/**
 * bot-activity-log.mjs
 * ─────────────────────────────────────────────────────────────
 * Historial persistente de lo que hace cada bot, por cliente.
 *
 * Cómo funciona (sin tocar los bots):
 *  - El puente ya guarda cada bot en ejecución en `activeProcesses`
 *    con la clave `${clientId}:${tipoDeBot}`.
 *  - Cada 15 segundos este módulo revisa ese registro y, cuando un bot
 *    termina (completado, error o detenido), anota una línea en
 *    `.agent/bot-activity.json` con: cliente, bot, inicio, fin,
 *    resultado y las últimas líneas del log.
 *  - El panel admin lo lee en /api/agency/admin/bot-activity.
 * ─────────────────────────────────────────────────────────────
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ACTIVITY_PATH = path.join(__dirname, '.agent', 'bot-activity.json');
const MAX_RUNS = 3000;

export const BOT_LABELS = {
  ig_publish_feed: 'Publicación feed',
  ig_publish_story: 'Historia',
  ig_publish_reel: 'Reel',
  dm_monitor: 'Ronda de DMs',
  ig_dm: 'DMs',
  ig_comments: 'Comentarios',
  threads_quotes: 'Threads',
  ig_scrape: 'Lectura de perfil',
  ig_follow: 'Bot de seguir (prueba)',
  connect_ig: 'Conexión de Instagram',
  browser_profile: 'Perfil de navegador'
};

let cache = null;

function load() {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(fs.readFileSync(ACTIVITY_PATH, 'utf8'));
    cache = Array.isArray(parsed?.runs) ? parsed : { runs: [] };
  } catch {
    cache = { runs: [] };
  }
  return cache;
}

function save() {
  const data = load();
  if (data.runs.length > MAX_RUNS) data.runs = data.runs.slice(-MAX_RUNS);
  fs.mkdirSync(path.dirname(ACTIVITY_PATH), { recursive: true });
  const tmp = `${ACTIVITY_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, ACTIVITY_PATH);
}

function normalizeStatus(status) {
  const s = String(status || '').toLowerCase();
  if (['completed', 'success', 'done', 'ok', 'connected', 'published'].includes(s)) return 'ok';
  if (['stopped', 'cancelled', 'canceled', 'killed'].includes(s)) return 'stopped';
  return 'error';
}

function cleanLine(line) {
  return String(line || '').replace(/^\[[^\]]*\]\s*/, '').trim();
}

/** Elige la línea que mejor resume el resultado (la última útil del log). */
function pickSummary(logs, result) {
  const lines = (logs || []).map(cleanLine).filter(Boolean)
    .filter(l => !/^(Proceso|Ronda DM) finalizad[oa] con código/i.test(l));
  if (result === 'error') {
    const err = [...lines].reverse().find(l => /^ERR:|error|fall[oó]|no se pudo/i.test(l));
    if (err) return err.replace(/^ERR:\s*/, '').slice(0, 240);
  }
  return (lines[lines.length - 1] || '').slice(0, 240);
}

// ─── Avisos al celular (Telegram) ──────────────────────────────────────────
// Se activan solos si .env.local tiene TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID.
// Avisa cuando un bot falla dos veces seguidas en la misma cuenta, o cuando el
// error indica que se venció la sesión de Instagram.
let clientNameResolver = id => id;
export function setClientNameResolver(fn) { if (typeof fn === 'function') clientNameResolver = fn; }

async function sendPhoneAlert(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10_000)
    });
    return resp.ok;
  } catch {
    return false;
  }
}

function maybeAlert(run) {
  if (run.result !== 'error') return;
  const sessionProblem = /login|inicia(r)? sesi[oó]n|sesi[oó]n (vencida|expirada|cerrada)|session|checkpoint|challenge/i.test(`${run.summary} ${(run.logTail || []).join(' ')}`);
  const previous = load().runs.filter(r => r.clientId === run.clientId && r.bot === run.bot && r.id !== run.id).slice(-1)[0];
  if (!sessionProblem && previous?.result !== 'error') return;
  const name = clientNameResolver(run.clientId) || run.clientId;
  const why = sessionProblem ? 'parece que se venció la sesión de Instagram' : 'falló dos veces seguidas';
  sendPhoneAlert(`⚠️ Karen Studio · ${name}\n${run.label}: ${why}.\n${run.summary ? `Detalle: ${run.summary}` : ''}`.trim());
}

export function recordBotRun({ clientId, bot, startedAt, finishedAt, status, logs = [] }) {
  const result = normalizeStatus(status);
  const run = {
    id: `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    clientId,
    bot,
    label: BOT_LABELS[bot] || bot,
    startedAt: startedAt || null,
    finishedAt: finishedAt || new Date().toISOString(),
    durationSec: startedAt ? Math.max(0, Math.round((Date.parse(finishedAt || Date.now()) - Date.parse(startedAt)) / 1000)) : null,
    result,
    summary: pickSummary(logs, result),
    logTail: (logs || []).slice(-8).map(cleanLine)
  };
  load().runs.push(run);
  save();
  try { maybeAlert(run); } catch {}
  return run;
}

/**
 * Lista ejecuciones. Filtros opcionales: clientId, days (últimos N días), limit.
 * Devuelve las más recientes primero.
 */
export function getBotActivity({ clientId = '', days = 7, limit = 200 } = {}) {
  const since = Date.now() - Math.max(1, Number(days) || 7) * 86_400_000;
  return load().runs
    .filter(r => (!clientId || r.clientId === clientId) && Date.parse(r.finishedAt) >= since)
    .slice(-Math.max(1, Math.min(2000, Number(limit) || 200)))
    .reverse();
}

/** Resumen por cliente: cuántas ejecuciones ok / con error / detenidas en el período. */
export function summarizeBotActivity({ days = 1 } = {}) {
  const byClient = {};
  for (const r of getBotActivity({ days, limit: 2000 })) {
    const c = (byClient[r.clientId] ||= { clientId: r.clientId, ok: 0, error: 0, stopped: 0, byBot: {}, lastError: null, lastRunAt: null });
    c[r.result] = (c[r.result] || 0) + 1;
    const b = (c.byBot[r.bot] ||= { label: r.label, ok: 0, error: 0, stopped: 0 });
    b[r.result] = (b[r.result] || 0) + 1;
    if (!c.lastRunAt || r.finishedAt > c.lastRunAt) c.lastRunAt = r.finishedAt;
    if (r.result === 'error' && (!c.lastError || r.finishedAt > c.lastError.at)) {
      c.lastError = { at: r.finishedAt, bot: r.label, summary: r.summary };
    }
  }
  return Object.values(byClient);
}

/**
 * Observa el mapa de procesos del puente y registra cada bot cuando termina.
 * No modifica el mapa ni los procesos.
 */
export function watchActiveProcesses(activeProcesses, intervalMs = 15_000) {
  const recorded = new WeakSet();
  const tick = () => {
    for (const [key, info] of activeProcesses) {
      if (!info || typeof info !== 'object' || recorded.has(info)) continue;
      if (!info.status || info.status === 'running' || info.status === 'connecting') continue;
      recorded.add(info);
      const sep = key.indexOf(':');
      if (sep < 0) continue;
      try {
        recordBotRun({
          clientId: key.slice(0, sep),
          bot: key.slice(sep + 1),
          startedAt: info.startedAt,
          finishedAt: info.finishedAt || new Date().toISOString(),
          status: info.status,
          logs: info.logs
        });
      } catch (error) {
        console.warn('[BOT-ACTIVITY] No se pudo registrar:', error.message);
      }
    }
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  return { tick, stop: () => clearInterval(timer) };
}
