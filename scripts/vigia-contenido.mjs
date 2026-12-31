#!/usr/bin/env node
/**
 * vigia-contenido.mjs — Vigilante silencioso de la producción de contenido (sin IA, cero tokens).
 * ─────────────────────────────────────────────────────────────
 * Lo corre un temporizador de systemd cada 30 min. Revisa:
 *   - que el puente esté vivo;
 *   - la cola de creación (fallos, trabados, reintentos por PC ocupada);
 *   - que lo programado esté bien armado (carrusel con láminas, historia/reel con archivo, texto, fecha);
 *   - publicaciones vencidas sin salir y aprobaciones viejas;
 *   - cobertura de cada cuenta (días cubiertos de reels/feed/historias según el régimen);
 *   - dibujos animados trabados.
 * Escribe .agent/vigia-contenido.json y, SOLO si aparece un problema nuevo, avisa en el chat del equipo
 * (Claude · Jefe de Control). Si no hay nada nuevo, no hace ruido.
 *
 * Uso: node scripts/vigia-contenido.mjs [--quiet]
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { coverageFor } from '../queue-organizer.mjs';
import { fillerReason } from '../content-filler-guard.mjs';
import { postTeamMessage } from '../team-chat-bus.mjs';
import { avatarDailyReport } from '../avatar-daily-runner.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const DATA = fs.existsSync(path.resolve(ROOT, '..', '.agent', 'agency-db.json')) ? path.resolve(ROOT, '..', '.agent') : path.join(ROOT, '.agent');
const REPORT = path.join(DATA, 'vigia-contenido.json');
const quiet = process.argv.includes('--quiet');
const now = Date.now();
const H = 3600_000;

const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return fb; } };
const db = readJson('agency-db.json', { clients: [] });
const queue = readJson('content-queue.json', { items: [] }).items || [];
const cartoon = readJson('cartoon.json', {});
const prev = readJson('vigia-contenido.json', {});
const problems = [];   // { key, level: 'alta'|'media', text }
const add = (level, key, text) => problems.push({ level, key, text });

// 1) Puente vivo
let bridgeUp = false;
try { bridgeUp = (await fetch('http://127.0.0.1:5680/api/agency/bible', { signal: AbortSignal.timeout(5000) })).ok; } catch {}
if (!bridgeUp) add('alta', 'puente', 'El puente local (puerto 5680) no responde: no se crea ni se publica nada.');

// 2) Cola de creación
const recent = queue.filter(i => now - new Date(i.finishedAt || i.createdAt || 0).getTime() < 6 * H);
const failed = recent.filter(i => i.status === 'failed' || i.status === 'fallback');
if (failed.length >= 3) add('media', `cola-fallos-${failed.length >= 6 ? 'muchos' : 'varios'}`, `Cola de reels: ${failed.length} fallos en 6 h (último: ${String(failed.at(-1)?.error || '').slice(0, 120)}).`);
const running = queue.filter(i => i.status === 'running' && now - new Date(i.startedAt || 0).getTime() > 45 * 60_000);
if (running.length) add('alta', 'cola-trabada', `Cola de reels trabada: ${running.length} tanda(s) "en curso" hace más de 45 min.`);
const slow = queue.filter(i => i.status === 'pending' && /saltos/.test(i.error || '') && (i.attempts || 0) >= 4);
if (slow.length) add('media', 'pc-ocupada', `${slow.length} reel(s) llevan 4+ intentos por PC ocupada (grabación a saltos). Conviene liberar la PC un rato.`);

// 3) Contenido programado bien armado + vencidos + cobertura
const ACTIVE = new Set(['scheduled', 'pending_publish']);
const coverage = {};
for (const c of db.clients || []) {
  const name = c.businessName || c.igHandle || c.id;
  const posts = c.posts || [];
  const bad = [];
  const captions = new Map();
  let reserve = 0;
  for (const p of posts) {
    if (!ACTIVE.has(p.status)) continue;
    const media = Array.isArray(p.mediaUrls) ? p.mediaUrls.filter(Boolean) : [];
    const one = p.mediaUrl || p.localFilePath || p.videoUrl || media[0];
    if (p.type === 'carousel' && media.length < 2) bad.push(`carrusel sin láminas (${p.id})`);
    else if (!one) bad.push(`${p.type} sin archivo (${p.id})`);
    if (p.type !== 'story' && !String(p.caption || p.description || '').trim()) bad.push(`${p.type} sin texto (${p.id})`);
    else if (fillerReason(p)) bad.push(`${p.type} con relleno: ${fillerReason(p)} (${p.id})`);
    if (!p.scheduledAt) { reserve++; continue; } // material de avatar/clon que la Fábrica guarda sin programar: reserva
    const cap = String(p.caption || '').slice(0, 80).toLowerCase();
    // Las historias no muestran texto en Instagram y salen del mismo video que su reel: no cuentan como repetidas
    if (cap.length > 30 && p.type !== 'story') { if (captions.has(cap)) bad.push(`texto repetido (${p.id} = ${captions.get(cap)})`); else captions.set(cap, p.id); }
    if (p.scheduledAt && now - new Date(p.scheduledAt).getTime() > 3 * H) bad.push(`${p.type} vencido sin publicar (${p.scheduledAt.slice(0, 16)})`);
  }
  if (bad.length) add('media', `armado-${c.id}-${bad.length}`, `${name}: ${bad.length} pieza(s) con problemas → ${bad.slice(0, 4).join('; ')}`);
  const staleApproval = posts.filter(p => p.status === 'pending_approval' && p.scheduledAt && new Date(p.scheduledAt).getTime() < now);
  if (staleApproval.length) add('media', `aprobar-${c.id}-${staleApproval.length}`, `${name}: ${staleApproval.length} pieza(s) esperan aprobación con la fecha ya pasada.`);
  const cov = coverageFor(c, { now });
  coverage[name] = { ...cov, reserve };
  const gaps = ['reel', 'feed', 'story'].filter(k => cov[k].need && cov[k].firstGap < 7 && cov[k].covered <= 2);
  if (gaps.length) add('media', `cobertura-${c.id}-${gaps.join('')}`, `${name}: poca cobertura esta semana en ${gaps.map(k => `${({ reel: 'reels', feed: 'feed', story: 'historias' })[k]} ${cov[k].covered}/7`).join(', ')}.`);
}

// 3b) Pérdida de golpe: si una cuenta tiene muchas menos piezas que en la recorrida anterior, algo pisó la base
//     con una copia vieja (pasó el 29-dic). Se avisa con urgencia y con la copia por hora para restaurar.
const counts = {};
for (const c of db.clients || []) counts[c.id] = { posts: (c.posts || []).length, reels: (c.producedReels || []).length, uploads: (c.uploads || []).length };
for (const [cid, now_] of Object.entries(counts)) {
  const before = prev.counts?.[cid];
  if (!before) continue;
  const name = (db.clients || []).find(c => c.id === cid)?.businessName || cid;
  const drops = ['posts', 'reels', 'uploads'].filter(k => before[k] - now_[k] > 20 && now_[k] < before[k] * 0.9);
  if (drops.length) add('alta', `perdida-${cid}-${now_.posts}`, `${name}: la base perdió piezas de golpe (${drops.map(k => `${({ posts: 'publicaciones', reels: 'reels producidos', uploads: 'subidas' })[k]} ${before[k]}→${now_[k]}`).join(', ')}). Restaurar desde .agent/backups/ (copia por hora anterior).`);
}

// 4) Dibujos animados
for (const [cid, st] of Object.entries(cartoon.clients || {})) {
  if (!st?.enabled) continue;
  const name = (db.clients || []).find(c => c.id === cid)?.businessName || cid;
  if (st.personaje?.estado === 'eligiendo') {
    const prop = st.propuesta?.personaje?.nombre ? ` Propuesta lista: ${st.propuesta.personaje.nombre}${st.propuesta.serie?.titulo ? ` en la serie «${st.propuesta.serie.titulo}»` : ''} (confirmala o elegí otro en Dibujos).` : '';
    add('media', `dibujo-personaje-${cid}`, `${name}: los dibujos animados esperan que elijas el personaje.${prop}`);
  }
  const err = (st.historias || []).filter(h => h.estado === 'error');
  if (err.length) add('media', `dibujo-error-${cid}-${err.length}`, `${name}: ${err.length} capítulo(s) de dibujos con error.`);
}

// 4b) Avatar diario (registro propio .agent/avatar-daily-ledger.json)
try {
  const today = new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
  const hourAR = Number(new Date(now).toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires', hour: 'numeric', hour12: false }));
  for (const a of avatarDailyReport(db.clients || [], { today, now, filePath: path.join(DATA, 'avatar-daily-ledger.json') })) {
    if (a.status === 'falta-sesion') add('alta', `avatar-login-${a.clientId}-${today}`, `${a.name}: el avatar diario no puede entrar a Gemini. Abrí su perfil de Chrome e iniciá sesión en gemini.google.com.`);
    else if (a.status === 'muchas-fallas') add('media', `avatar-fallas-${a.clientId}-${today}`, `${a.name}: el avatar diario falló ${a.failures} veces hoy (último: ${String(a.lastError || '').slice(0, 100)}).`);
    else if (hourAR >= 18 && a.done === 0 && a.status !== 'limite-gemini') add('media', `avatar-cero-${a.clientId}-${today}`, `${a.name}: todavía 0 videos de avatar hoy (${a.text}).`);
  }
} catch {}

// 5) Bots de navegador (carruseles IA, avatar, Flow): fallos y cuentas desconectadas en la última media hora
const botErrors = [];
try {
  const { spawnSync } = await import('child_process');
  const out = spawnSync('journalctl', ['--user', '-u', 'karen-studio-bridge', '--since', '-35min', '--no-pager', '-o', 'cat'], { encoding: 'utf8', timeout: 15_000 }).stdout || '';
  for (const line of out.split('\n')) {
    if (/puerto 5680|ya está en uso/i.test(line)) continue;
    if (/❌|inici[aá] sesi[oó]n|sesi[oó]n (cerrada|vencida)|no est[aá] logueado|desconectad|Ningún Chrome|checkpoint|captcha/i.test(line)) {
      botErrors.push(line.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, '<cuenta>').trim().slice(0, 160));
    }
  }
} catch {}
const loginErrors = botErrors.filter(l => /sesi[oó]n|logue|desconect|Ningún Chrome|checkpoint|captcha/i.test(l));
if (loginErrors.length) add('alta', `bots-login-${crypto.createHash('sha1').update(loginErrors[0]).digest('hex').slice(0, 6)}`, `Un bot no pudo entrar a una cuenta (hay que volver a cargarla en su perfil de Chrome): ${loginErrors[0]}`);
const otherBotErrors = botErrors.filter(l => !loginErrors.includes(l));
if (otherBotErrors.length >= 3) add('media', `bots-fallos-${otherBotErrors.length >= 8 ? 'muchos' : 'varios'}`, `Bots de navegador: ${otherBotErrors.length} errores en 35 min (último: ${otherBotErrors.at(-1)}).`);

// Aviso solo de lo NUEVO (no repetir lo mismo cada media hora)
const prevKeys = new Set((prev.problems || []).map(p => p.key));
const fresh = problems.filter(p => !prevKeys.has(p.key));
const report = {
  at: new Date(now).toISOString(),
  bridgeUp,
  ok: problems.length === 0,
  problems,
  newProblems: fresh.map(p => p.key),
  coverage,
  counts,
  queue: { pending: queue.filter(i => i.status === 'pending').length, running: queue.filter(i => i.status === 'running').length, failed6h: failed.length },
  hash: crypto.createHash('sha1').update(problems.map(p => p.key).join('|')).digest('hex').slice(0, 10)
};
const tmp = `${REPORT}.tmp`;
fs.writeFileSync(tmp, JSON.stringify(report, null, 2));
fs.renameSync(tmp, REPORT);

// Sin ruido: lo urgente avisa siempre; lo demás, como mucho una vez cada 3 h (lo no avisado queda para la próxima)
const alta = fresh.some(p => p.level === 'alta');
const lastPost = new Date(prev.postedAt || 0).getTime();
const canPost = fresh.length && (alta || now - lastPost > 3 * H);
if (!canPost && fresh.length) report.newProblems = [], report.problems = problems.filter(p => prevKeys.has(p.key) || p.level === 'alta'), report.postedAt = prev.postedAt;
else report.postedAt = canPost ? new Date(now).toISOString() : prev.postedAt;
fs.writeFileSync(tmp, JSON.stringify(report, null, 2));
fs.renameSync(tmp, REPORT);

if (canPost) {
  postTeamMessage({
    from: 'claude-boss',
    room: 'general',
    tag: 'control',
    engine: 'vigía (sin IA)',
    text: `${alta ? '🚨' : '👀'} Control de contenido: ${fresh.map(p => p.text).join(' · ')}`.slice(0, 880)
  });
}
if (!quiet) console.log(problems.length ? problems.map(p => `[${p.level}] ${p.text}`).join('\n') : '✅ Todo en orden.');
