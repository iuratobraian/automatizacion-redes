#!/usr/bin/env node
/**
 * Calcula la próxima hora a la que conviene despertar la PC para ejecutar:
 *   1. Publicaciones programadas en agency-db.json (autoPublish, reintentos y TikTok)
 *   2. Trabajos en cola en automation-jobs.json (queued / retrying)
 *   3. Reintentos pendientes en content-queue.json
 *   4. Búsqueda automática de prospectos de agencia (settings.agencyProspectAuto)
 *   5. Temporizadores systemd de usuario (por defecto: prospectos-*.timer)
 *   6. Horarios extra opcionales (--extra-times HH:MM,HH:MM)
 *
 * Solo lectura: nunca modifica bases de datos ni colas.
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { MISSED_POST_DEFAULTS } from '../publishing-regimes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function resolveDefaultDataDir() {
  const explicit = process.env.DESPERTAR_DATA_DIR || process.env.DATA_DIR;
  if (explicit) return path.resolve(explicit);
  // Misma lógica que agency-manager.mjs: prefiere el .agent del padre si existe.
  const parentCandidate = path.resolve(REPO_ROOT, '..');
  if (fs.existsSync(path.join(parentCandidate, '.agent'))) {
    return path.join(parentCandidate, '.agent');
  }
  return path.join(REPO_ROOT, '.agent');
}

function parseArgs(argv) {
  const opts = {
    dataDir: resolveDefaultDataDir(),
    leadMinutes: Number(process.env.DESPERTAR_LEAD_MIN ?? 3),
    minAheadSeconds: Number(process.env.DESPERTAR_MIN_AHEAD_SEC ?? 90),
    timerPrefix: process.env.DESPERTAR_TIMER_PREFIX ?? 'prospectos-',
    targetUser: process.env.DESPERTAR_USER || process.env.SUDO_USER || '',
    extraTimes: process.env.DESPERTAR_EXTRA_TIMES || '',
    format: 'human', // human | json | epoch
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') opts.format = 'json';
    else if (a === '--epoch') opts.format = 'epoch';
    else if (a === '--data-dir' && argv[i + 1]) opts.dataDir = path.resolve(argv[++i]);
    else if (a === '--lead-minutes' && argv[i + 1]) opts.leadMinutes = Number(argv[++i]);
    else if (a === '--min-ahead-seconds' && argv[i + 1]) opts.minAheadSeconds = Number(argv[++i]);
    else if (a === '--timer-prefix' && argv[i + 1]) opts.timerPrefix = argv[++i];
    else if (a === '--user' && argv[i + 1]) opts.targetUser = argv[++i];
    else if (a === '--extra-times' && argv[i + 1]) opts.extraTimes = argv[++i];
    else if (a === '-h' || a === '--help') {
      console.log(`Uso: node scripts/proximo-despertar.mjs [opciones]
  --json                 Salida JSON estructurada
  --epoch                Solo el timestamp Unix para rtcwake -t
  --lead-minutes <N>     Minutos de anticipación antes del evento (default: 3)
  --min-ahead-seconds <N> Mínimo de segundos hacia el futuro (default: 90)
  --data-dir <ruta>      Carpeta .agent con agency-db.json (default: autodetect)
  --timer-prefix <pref>  Prefijo de timers systemd de usuario (default: prospectos-)
  --user <usuario>       Usuario dueño de los timers (útil al correr como root)
  --extra-times <lista>  Horarios diarios extra HH:MM separados por coma`);
      process.exit(0);
    }
  }

  if (!Number.isFinite(opts.leadMinutes) || opts.leadMinutes < 0) opts.leadMinutes = 3;
  if (!Number.isFinite(opts.minAheadSeconds) || opts.minAheadSeconds < 10) opts.minAheadSeconds = 90;
  return opts;
}

function readJsonSafe(filePath, warnings) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    warnings.push(`No se pudo leer ${path.basename(filePath)}: ${err.message}`);
    return null;
  }
}

function parseIsoMs(val) {
  if (!val || typeof val !== 'string') return null;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : null;
}

function formatLocalDay(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatLocalTime(ms) {
  return new Date(ms).toLocaleString('es-AR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function pushCandidate(candidates, overdue, nowMs, atMs, source, detail) {
  if (!Number.isFinite(atMs)) return;
  if (atMs <= nowMs) {
    // Solo reportamos atrasos recientes (últimas 48 h) para no llenar el aviso con historial viejo.
    if (nowMs - atMs <= 48 * 3600 * 1000) {
      overdue.push({ atMs, atIso: new Date(atMs).toISOString(), source, detail });
    }
    return;
  }
  candidates.push({ atMs, atIso: new Date(atMs).toISOString(), source, detail });
}

function collectAgencyDb(dataDir, nowMs, candidates, overdue, warnings) {
  const db = readJsonSafe(path.join(dataDir, 'agency-db.json'), warnings);
  if (!db) return;

  const clients = Array.isArray(db.clients) ? db.clients : [];
  for (const client of clients) {
    const cname = client?.name || client?.id || 'cliente';
    const posts = Array.isArray(client?.posts) ? client.posts : [];
    for (const post of posts) {
      const pid = post?.id || 'post';
      const status = String(post?.status || '');
      const isClosed = status === 'published' || status === 'archived' || status === 'discarded';

      if (
        (status === 'scheduled' || status === 'pending_publish') &&
        post?.autoPublish === true &&
        !post?.autoLaunchedAt &&
        post?.scheduledAt
      ) {
        pushCandidate(
          candidates,
          overdue,
          nowMs,
          parseIsoMs(post.scheduledAt),
          'publicacion',
          `${cname} · ${pid} (${status})`
        );
      }

      if (
        !isClosed &&
        post?.publishState === 'error' &&
        (Number(post?.publishAttemptCount) || 0) < 3 &&
        post?.nextPublishRetryAt
      ) {
        pushCandidate(
          candidates,
          overdue,
          nowMs,
          parseIsoMs(post.nextPublishRetryAt),
          'reintento-publicacion',
          `${cname} · ${pid} (intento ${(Number(post.publishAttemptCount) || 0) + 1})`
        );
      }

      // Lanzada y sin terminar (la PC se apagó a mitad): el puente la reprograma pasado el plazo de corte.
      if (
        (status === 'scheduled' || status === 'pending_publish') &&
        post?.autoPublish === true &&
        post?.autoLaunchedAt &&
        post?.publishState !== 'error' &&
        post?.publishState !== 'published'
      ) {
        pushCandidate(
          candidates,
          overdue,
          nowMs,
          parseIsoMs(post.autoLaunchedAt) + MISSED_POST_DEFAULTS.stuckMs,
          'reprogramar-publicacion',
          `${cname} · ${pid} (publicación cortada)`
        );
      }

      const tt = post?.tiktok;
      if (
        !isClosed &&
        tt?.enabled &&
        (tt.state === 'pending' || tt.state === 'retry')
      ) {
        const ttIso = tt.state === 'retry' ? tt.nextRetryAt : (tt.nextRetryAt || post.scheduledAt);
        if (ttIso) {
          pushCandidate(
            candidates,
            overdue,
            nowMs,
            parseIsoMs(ttIso),
            'tiktok-programado',
            `${cname} · ${pid} (${tt.state})`
          );
        }
      }
    }
  }

  const pa = db.settings?.agencyProspectAuto;
  if (pa && pa.enabled !== false) {
    const hour = Number(pa.hour ?? 10);
    if (Number.isInteger(hour) && hour >= 0 && hour <= 23) {
      const today = formatLocalDay(nowMs);
      const target = new Date(nowMs);
      target.setHours(hour, 0, 0, 0);
      if (pa.lastRunDate === today || target.getTime() <= nowMs) {
        target.setDate(target.getDate() + 1);
      }
      pushCandidate(
        candidates,
        overdue,
        nowMs,
        target.getTime(),
        'prospectos-agencia',
        `auto diario ${String(hour).padStart(2, '0')}:00`
      );
    }
  }
}

function collectAutomationJobs(dataDir, nowMs, candidates, overdue, warnings) {
  const q = readJsonSafe(path.join(dataDir, 'automation-jobs.json'), warnings);
  const jobs = Array.isArray(q?.jobs) ? q.jobs : (Array.isArray(q) ? q : []);
  for (const job of jobs) {
    if (job?.status !== 'queued' && job?.status !== 'retrying') continue;
    const ms = parseIsoMs(job.runAfter);
    if (ms === null) continue;
    const who = job.payload?.clientId || job.payload?.postId || job.id || '';
    pushCandidate(
      candidates,
      overdue,
      nowMs,
      ms,
      `job-${job.type || 'auto'}`,
      `${job.status} ${who}`.trim()
    );
  }
}

function collectContentQueue(dataDir, nowMs, candidates, overdue, warnings) {
  const q = readJsonSafe(path.join(dataDir, 'content-queue.json'), warnings);
  const items = Array.isArray(q?.items) ? q.items : (Array.isArray(q) ? q : []);
  for (const item of items) {
    if (item?.status !== 'pending' || !item?.retryAfter) continue;
    pushCandidate(
      candidates,
      overdue,
      nowMs,
      parseIsoMs(item.retryAfter),
      'cola-contenido',
      `reintento ${item.id || ''}`.trim()
    );
  }
}

function collectExtraTimes(extraTimesStr, nowMs, candidates, overdue, warnings) {
  if (!extraTimesStr) return;
  const parts = extraTimesStr.split(',').map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(part);
    if (!m) {
      warnings.push(`Horario extra inválido ignorado: "${part}" (esperado HH:MM)`);
      continue;
    }
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
      warnings.push(`Horario extra fuera de rango ignorado: "${part}"`);
      continue;
    }
    const d = new Date(nowMs);
    d.setHours(hh, mm, 0, 0);
    if (d.getTime() <= nowMs) d.setDate(d.getDate() + 1);
    pushCandidate(candidates, overdue, nowMs, d.getTime(), 'horario-extra', part);
  }
}

function runSystemctlListTimers(targetUser) {
  const baseArgs = ['--user', 'list-timers', '--all', '--no-pager', '--output=json'];
  const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;

  if (isRoot && targetUser) {
    const uid = execFileSync('id', ['-u', targetUser], { encoding: 'utf8' }).trim();
    const runtimeDir = `/run/user/${uid}`;
    if (!fs.existsSync(runtimeDir)) {
      throw new Error(`La sesión de usuario ${targetUser} no tiene ${runtimeDir} activo`);
    }
    return execFileSync(
      'runuser',
      [
        '-u',
        targetUser,
        '--',
        'env',
        `XDG_RUNTIME_DIR=${runtimeDir}`,
        `DBUS_SESSION_BUS_ADDRESS=unix:path=${runtimeDir}/bus`,
        'systemctl',
        ...baseArgs,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
  }

  return execFileSync('systemctl', baseArgs, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function collectSystemdTimers(opts, nowMs, candidates, overdue, warnings) {
  const prefix = opts.timerPrefix || '';
  const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
  if (isRoot && !opts.targetUser) {
    warnings.push('Ejecutando como root sin --user: solo se consultan timers de root y se ignorarán los de tu usuario.');
  }
  let raw;
  try {
    raw = runSystemctlListTimers(opts.targetUser);
  } catch (err) {
    warnings.push(`No se pudieron consultar timers systemd de usuario: ${err.message}`);
    return;
  }

  let rows;
  try {
    rows = JSON.parse(raw);
  } catch (err) {
    warnings.push(`Salida inesperada de systemctl list-timers --output=json: ${err.message}`);
    return;
  }

  if (!Array.isArray(rows)) return;
  for (const row of rows) {
    const unit = String(row?.unit || '');
    if (!unit) continue;
    if (prefix && !unit.startsWith(prefix)) continue;
    // systemd entrega "next" en microsegundos desde epoch Unix.
    const nextUsec = Number(row?.next);
    if (!Number.isFinite(nextUsec) || nextUsec <= 0) continue;
    const atMs = Math.floor(nextUsec / 1000);
    pushCandidate(candidates, overdue, nowMs, atMs, 'systemd-timer', unit);
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const nowMs = Date.now();
  const candidates = [];
  const overdue = [];
  const warnings = [];

  collectAgencyDb(opts.dataDir, nowMs, candidates, overdue, warnings);
  collectAutomationJobs(opts.dataDir, nowMs, candidates, overdue, warnings);
  collectContentQueue(opts.dataDir, nowMs, candidates, overdue, warnings);
  collectSystemdTimers(opts, nowMs, candidates, overdue, warnings);
  collectExtraTimes(opts.extraTimes, nowMs, candidates, overdue, warnings);

  candidates.sort((a, b) => a.atMs - b.atMs);
  overdue.sort((a, b) => b.atMs - a.atMs);

  const nextEvent = candidates[0] || null;
  let wakeAtMs = null;
  let wakeAtEpoch = null;

  if (nextEvent) {
    const leadMs = opts.leadMinutes * 60 * 1000;
    const minMs = opts.minAheadSeconds * 1000;
    wakeAtMs = Math.max(nextEvent.atMs - leadMs, nowMs + minMs);
    wakeAtEpoch = Math.floor(wakeAtMs / 1000);
  }

  const result = {
    nowIso: new Date(nowMs).toISOString(),
    dataDir: opts.dataDir,
    leadMinutes: opts.leadMinutes,
    nextEvent,
    wakeAtEpoch,
    wakeAtIso: wakeAtMs ? new Date(wakeAtMs).toISOString() : null,
    wakeAtLocal: wakeAtMs ? formatLocalTime(wakeAtMs) : null,
    candidatesCount: candidates.length,
    upcoming: candidates.slice(0, 10).map((c) => ({
      ...c,
      atLocal: formatLocalTime(c.atMs),
    })),
    overdueCount: overdue.length,
    warnings,
  };

  if (opts.format === 'epoch') {
    if (wakeAtEpoch === null) {
      if (warnings.length) {
        process.stderr.write(warnings.map((w) => `[aviso] ${w}\n`).join(''));
      }
      process.exit(2);
    }
    console.log(wakeAtEpoch);
    return;
  }

  if (opts.format === 'json') {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log(`Datos: ${result.dataDir}`);
  console.log(`Ahora: ${formatLocalTime(nowMs)}`);
  if (result.warnings.length > 0) {
    for (const w of result.warnings) console.log(`⚠️  ${w}`);
  }
  if (result.overdueCount > 0) {
    console.log(`ℹ️  Eventos vencidos en las últimas 48 h (ignorados para RTC): ${result.overdueCount}`);
  }
  if (!result.nextEvent) {
    console.log('Sin eventos futuros detectados.');
    process.exit(2);
  }

  console.log(`\nPróximo evento: [${nextEvent.source}] ${nextEvent.detail}`);
  console.log(`  Hora evento : ${formatLocalTime(nextEvent.atMs)} (${nextEvent.atIso})`);
  console.log(`  Despertar   : ${result.wakeAtLocal} (epoch ${wakeAtEpoch}, -${opts.leadMinutes} min)`);

  if (result.upcoming.length > 1) {
    console.log('\nSiguientes eventos:');
    for (const ev of result.upcoming.slice(1, 6)) {
      console.log(`  - ${ev.atLocal}  [${ev.source}] ${ev.detail}`);
    }
  }
}

main();
