#!/usr/bin/env node
/**
 * Herramienta de PROSPECTOS para las IAs (Claude, Antigravity, OpenCode) y para usarla a mano.
 * Todo lo que se agrega acá aparece como carpeta en el sector PROSPECTOS del admin.
 *
 *   node tools/prospectos.mjs plan --ia=claude              → qué le toca buscar hoy (rubro, países, ciudades, hashtags)
 *   node tools/prospectos.mjs existe usuario1 usuario2      → cuáles ya están en la base (para no repetir)
 *   node tools/prospectos.mjs hashtag unasrosario [--max=20] → cuentas que publican en ese hashtag (tu Chrome)
 *   node tools/prospectos.mjs perfil usuario1 usuario2      → lee el perfil y muestra puntaje, diagnóstico y servicios (no guarda)
 *     (perfil y agregar usan primero la API oficial de Meta si está conectada; --sin-chrome = no abrir Chrome)
 *   node tools/prospectos.mjs agregar usuario1 usuario2 --ia=claude --fuente="Google Maps: uñas Rosario"
 *                                                            → lee, puntúa y guarda los que califican (con mensaje listo)
 *   node tools/prospectos.mjs chrome                        → ¿Chrome conectado? ¿hay pausa? y qué hacer (instantáneo, no abre nada)
 *   node tools/prospectos.mjs resumen [--ia=claude] [--asignacion=gemini] → qué se agregó hoy
 *   --cubre=<ia>: hacer la porción de otra IA que hoy no tuvo cupo (relevo). Ej. --ia=chatgpt --cubre=claude
 *   Cada prospecto agregado guarda captura de su Instagram y de su web (--sin-capturas para saltearlas).
 *
 * Instagram se lee desde TU Chrome personal (Playwriter) con la cuenta de la agencia: nunca con el navegador bot.
 * Salida en JSON para que cualquier IA la pueda leer.
 */
import fs from 'fs';
import path from 'path';
import { readAgencyDB, saveAgencyDB, DATA_DIR } from '../agency-manager.mjs';
import { launchClientBrowserContext } from '../browser-profile-resolver.mjs';
import { canOpenProfile } from '../chrome-bot-memory.mjs';
import { daemonStatus } from '../playwriter-helper.mjs';
import { readProfile, collectAuthorsFromHashtag } from '../agency-prospect-hunter.mjs';
import { discoverProfile, discoveryConfig } from '../meta-business-discovery.mjs';
import { captureProspectShots } from '../prospect-screenshots.mjs';
import { scoreProspect, detectCountry, matchesNiche, buildOutreachMessage, assignmentFor, capProspects, AI_HUNTERS, AI_DAILY_MAX, SEARCH_PLAN_STEPS, MESSAGE_VERSION } from '../prospect-search-plan.mjs';
import { localDay, isSameLocalDay } from '../prospect-messages.mjs';

const MIN_SCORE = 45;
const USER_RE = /^[a-z0-9._]{1,30}$/;

function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (const a of argv) {
    const m = a.match(/^--([^=]+)(?:=([\s\S]*))?$/);
    if (m) flags[m[1]] = m[2] === undefined ? true : m[2];
    else rest.push(a);
  }
  return { flags, rest };
}
const out = (obj) => console.log(JSON.stringify(obj, null, 2));
const cleanUser = (u) => String(u || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '').toLowerCase();
// Día local: con la fecha UTC, desde las 21 h (AR) "hoy" ya era mañana y el relevo de las 22 h veía todas las porciones vacías.
const today = () => localDay();
const MAX_CHROME_WAIT_MS = 6 * 60_000;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function usernamesFrom(list) {
  const users = [...new Set(list.flatMap(x => String(x).split(/[,\s]+/)).map(cleanUser).filter(Boolean))];
  const bad = users.filter(u => !USER_RE.test(u));
  if (bad.length) throw new Error(`Usuarios inválidos: ${bad.join(', ')}`);
  return users;
}

function knownSet(db) {
  return new Set([
    ...(db.agencyProspects || []).map(p => String(p.username || '').toLowerCase()),
    ...(db.clients || []).map(c => String(c.igHandle || '').replace(/^@/, '').toLowerCase())
  ].filter(Boolean));
}

function agencyAccount(db) {
  const id = db.settings?.agencyAccountClientId;
  const acc = id ? (db.clients || []).find(c => c.id === id) : null;
  if (!acc) throw new Error('No hay cuenta de la agencia elegida. En el admin: PROSPECTOS → ⚙️ Cuenta de la agencia.');
  return acc;
}

/**
 * Permite hasta KS_MAX_CHROME_WINDOWS (por defecto 5) comandos de prospectos usando Chrome al mismo tiempo.
 * Si ya hay 2 corriendo, el 3.º falla al instante con OCUPADO para que la IA no lance procesos en paralelo sin sentido.
 */
const CLI_LOCK = path.join(DATA_DIR, 'prospectos-cli.lock');
const MAX_CLI_SLOTS = Math.max(1, Math.min(5, Number(process.env.KS_MAX_CHROME_WINDOWS) || 5));
function takeCliLock(label) {
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  let active = [];
  try {
    const cur = JSON.parse(fs.readFileSync(CLI_LOCK, 'utf8'));
    const raw = Array.isArray(cur?.slots) ? cur.slots : (cur?.pid ? [cur] : []);
    active = raw.filter(s => s?.pid && s.pid !== process.pid && alive(s.pid));
  } catch {}
  if (active.length >= MAX_CLI_SLOTS) {
    const who = active.map(s => `"${s.label}" (hace ${Math.round((Date.now() - s.at) / 1000)} s)`).join(', ');
    throw new Error(`OCUPADO: ya hay ${active.length}/${MAX_CLI_SLOTS} comandos usando Chrome (${who}). Esperá a que alguno termine y recién ahí corré el siguiente.`);
  }
  fs.mkdirSync(path.dirname(CLI_LOCK), { recursive: true });
  fs.writeFileSync(CLI_LOCK, JSON.stringify({ slots: [...active, { pid: process.pid, label, at: Date.now() }] }));
  const release = () => {
    try {
      const cur = JSON.parse(fs.readFileSync(CLI_LOCK, 'utf8'));
      const raw = Array.isArray(cur?.slots) ? cur.slots : (cur?.pid ? [cur] : []);
      const left = raw.filter(s => s?.pid && s.pid !== process.pid && alive(s.pid));
      if (left.length) fs.writeFileSync(CLI_LOCK, JSON.stringify({ slots: left }));
      else if (fs.existsSync(CLI_LOCK)) fs.unlinkSync(CLI_LOCK);
    } catch {}
  };
  process.once('exit', release);
  return release;
}

/**
 * Pausa de Chrome de la cuenta (recién se abrió, o falló hace poco): esperarla acá, porque las IAs no saben
 * esperar solas y antes cada candidato salía "rechazado" sin leerse. Se vuelve a mirar después de cada espera
 * (otro bot pudo alargarla). Si pasa de MAX_CHROME_WAIT_MS, corta con un error claro en vez de abrir igual.
 * La pausa solo sirve para no abrir ventanas de Chrome una y otra vez: si Chrome YA está conectado a Playwriter
 * no frena (salvo que Instagram haya pedido verificación o login), así apenas el usuario lo pone en verde se sigue.
 */
const IG_PROBLEM_RE = /challenge|login|two_factor|checkpoint/i;
async function waitChromeGate(handle) {
  const deadline = Date.now() + MAX_CHROME_WAIT_MS;
  for (;;) {
    const gate = canOpenProfile(handle);
    if (gate.allowed) return;
    if (!IG_PROBLEM_RE.test(gate.reason)) {
      // Chrome conectado → seguir. Playwriter apagado → seguir también: lo prende ensurePlaywriterReady, que igual
      // respeta la pausa antes de abrir una ventana (y la extensión suele volver a conectarse sola al prenderlo).
      const st = await daemonStatus();
      if (st.extensions.length || !st.up) return;
    }
    const mins = Math.max(1, Math.ceil(gate.waitRemainingMs / 60_000));
    if (Date.now() + gate.waitRemainingMs > deadline) {
      if (IG_PROBLEM_RE.test(gate.reason)) {
        throw new Error(`Chrome de la agencia en pausa (${gate.reason}, faltan ${mins} min): Instagram pidió verificación o login. Frená y reportalo: el usuario tiene que entrar a instagram.com con la cuenta de la agencia y resolverlo.`);
      }
      throw new Error(`Chrome de la agencia en pausa (${gate.reason}, faltan ${mins} min): no hay ningún Chrome conectado a Playwriter. No esperes los minutos: corré "node tools/prospectos.mjs chrome" una vez; si sigue sin conectar, frená y reportalo (el usuario abre Chrome con la cuenta de la agencia en instagram.com y toca el ícono de Playwriter hasta que quede verde). Apenas se conecte, los comandos siguen solos.`);
    }
    const secs = Math.ceil(gate.waitRemainingMs / 1000) + 3;
    console.error(`⏳ Chrome en pausa corta (${gate.reason}): espero ${secs} s y sigo.`);
    await sleep(secs * 1000);
  }
}

/** Abre una pestaña en tu Chrome (Playwriter) con la cuenta de la agencia. */
async function withInstagram(fn) {
  const acc = agencyAccount(readAgencyDB());
  await waitChromeGate(acc.igHandle);
  // El candado se toma después de esperar: mientras tanto otro comando puede usar Chrome
  takeCliLock(process.argv.slice(2).join(' ').slice(0, 80));
  // Si en 10 minutos no terminó (Chrome sin conectar, Instagram colgado), corta con un error claro
  setTimeout(() => { out({ error: 'Se cortó a los 10 minutos: tu Chrome no respondió. Revisá que esté abierto con la cuenta de la agencia en instagram.com y Playwriter en verde, y reintentá UNA vez.' }); process.exit(1); }, 10 * 60_000).unref();
  const { context, page } = await launchClientBrowserContext(acc, { myChrome: true, minimized: true });
  try {
    if (!/instagram\.com/.test(page.url())) {
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 45_000 });
      await sleep(2500);
    }
    return await fn(page);
  } finally {
    await context.close().catch(() => {});
  }
}

function scored(prof, source) {
  const country = detectCountry(prof, source);
  return { ok: true, ...prof, country, ...scoreProspect({ ...prof, country }) };
}

async function analyze(page, username, source = '') {
  const prof = await readProfile(page, username);
  if (!prof) return { username, ok: false, error: 'No se pudo leer el perfil (no existe, cambió el nombre o Instagram no respondió).' };
  return scored(prof, source);
}

/**
 * Lee varios perfiles: primero la API oficial de Meta (Business Discovery, sin navegador);
 * solo las cuentas que la API no ve (personales) o si la API no está conectada, se leen en tu Chrome.
 * stopWhen(results) permite cortar antes (ej. cuando ya se llenó el cupo del día).
 */
async function readMany(users, source, { stopWhen = () => false, noChrome = false } = {}) {
  const cfg = discoveryConfig(readAgencyDB());
  const results = [];
  let pending = [...users];
  let apiNote = cfg ? '' : 'API de Meta no conectada: se leyó todo en Chrome.';
  if (cfg) {
    const rest = [];
    for (const u of pending) {
      if (stopWhen(results)) break;
      try {
        const { profile } = await discoverProfile({ igBusinessId: cfg.igBusinessId, token: cfg.token, username: u });
        if (profile) results.push(scored(profile, source));
        else rest.push(u);
      } catch (err) {
        apiNote = `La API de Meta falló (${err.message}); el resto se leyó en Chrome.`;
        rest.push(...pending.slice(pending.indexOf(u)));
        break;
      }
    }
    pending = rest;
  }
  if (pending.length && !stopWhen(results)) {
    if (noChrome) {
      for (const u of pending) results.push({ username: u, ok: false, error: 'No es cuenta profesional (la API no la ve) y se pidió --sin-chrome.' });
    } else {
      try {
        await withInstagram(async page => {
          for (const u of pending) {
            if (stopWhen(results)) break;
            results.push(await analyze(page, u, source));
            await sleep(1500 + Math.random() * 2000);
          }
        });
      } catch (err) {
        if (/^OCUPADO/.test(err.message) && !results.length) throw err;
        for (const u of pending.filter(x => !results.some(r => r.username === x))) results.push({ username: u, ok: false, error: `No se pudo leer en Chrome: ${err.message}` });
      }
    }
  }
  return { results, apiNote };
}

/** IA que trabaja y porción que hace (la suya o la de otra IA sin cupo, con --cubre). */
function iaAndAssignment(flags) {
  const ia = String(flags.ia || 'manual');
  if (ia !== 'manual' && !AI_HUNTERS[ia]) throw new Error(`--ia debe ser: ${Object.keys(AI_HUNTERS).join(', ')} o manual`);
  const cubre = flags.cubre ? String(flags.cubre) : '';
  if (cubre && !AI_HUNTERS[cubre]) throw new Error(`--cubre debe ser: ${Object.keys(AI_HUNTERS).join(', ')}`);
  if (cubre && ia === 'manual') throw new Error('--cubre se usa con --ia=<la IA que hace el relevo>');
  return { ia, assignment: cubre || ia };
}
/** Prospectos de hoy de esa porción (los viejos sin "assignment" cuentan por quién los trajo). */
const ofAssignment = (db, a) => (db.agencyProspects || []).filter(p => (p.assignment || p.addedBy) === a && isSameLocalDay(p.foundAt));

const commands = {
  plan({ flags }) {
    const { ia, assignment } = iaAndAssignment({ ia: 'claude', ...flags });
    if (ia === 'manual') throw new Error('plan necesita --ia=<ia>');
    const db = readAgencyDB();
    const a = assignmentFor(assignment, new Date(), db.settings?.agencyProspectNiches || []);
    const addedToday = ofAssignment(db, assignment).length;
    out({ ...a, ia, cubre: assignment !== ia ? assignment : undefined, addedToday, remaining: Math.max(0, AI_DAILY_MAX - addedToday), minScore: MIN_SCORE, steps: SEARCH_PLAN_STEPS.map(s => `${s.title}: ${s.detail}`), playbook: 'docs/prospectos-ia-playbook.md' });
  },

  existe({ rest }) {
    const known = knownSet(readAgencyDB());
    const users = usernamesFrom(rest);
    out({ existentes: users.filter(u => known.has(u)), nuevos: users.filter(u => !known.has(u)) });
  },

  async hashtag({ rest, flags }) {
    const tag = String(rest[0] || '').replace(/^#/, '').toLowerCase();
    if (!/^[\p{L}\p{N}_]{2,60}$/u.test(tag)) throw new Error('Pasá un hashtag válido, ej: unasrosario');
    const known = knownSet(readAgencyDB());
    const authors = await withInstagram(page => collectAuthorsFromHashtag(page, tag, Math.min(40, Number(flags.max) || 20)));
    out({ hashtag: tag, nuevos: authors.filter(u => !known.has(u.toLowerCase())), yaConocidos: authors.filter(u => known.has(u.toLowerCase())) });
  },

  async perfil({ rest, flags }) {
    const users = usernamesFrom(rest).slice(0, 25);
    const { results, apiNote } = await readMany(users, flags.fuente || '', { noChrome: Boolean(flags['sin-chrome']) });
    out({ nota: apiNote || undefined, perfiles: results.map(r => r.ok ? { username: r.username, fuenteDatos: r.dataSource, score: r.score, califica: r.score >= MIN_SCORE, country: r.country, followers: r.followers, engagementRate: r.engagementRate, daysSinceLastPost: r.daysSinceLastPost, webPresence: r.webPresence, reasons: r.reasons, services: r.services.map(s => s.label) } : r) });
  },

  async agregar({ rest, flags }) {
    const { ia, assignment } = iaAndAssignment(flags);
    const fuente = String(flags.fuente || '').slice(0, 160);
    const nota = String(flags.nota || '').slice(0, 300);
    let db = readAgencyDB();
    const known = knownSet(db);
    const addedToday = ofAssignment(db, assignment).length;
    const budget = ia === 'manual' ? 25 : Math.max(0, AI_DAILY_MAX - addedToday);
    if (!budget) return out({ agregados: [], mensaje: `Ya se agregaron ${addedToday}/${AI_DAILY_MAX} prospectos hoy en la porción de ${assignment}. Mañana sigue.` });
    const users = usernamesFrom(rest).filter(u => !known.has(u));
    const skippedKnown = usernamesFrom(rest).filter(u => known.has(u));
    const plan = ia !== 'manual' ? assignmentFor(assignment, new Date(), db.settings?.agencyProspectNiches || []) : null;
    const anyNiche = String(flags.rubro || '').toLowerCase() === 'cualquiera';
    const whyNot = r => {
      if (!r.ok) return r.error;
      if (r.score < MIN_SCORE) return `Puntaje ${r.score} < ${MIN_SCORE}: ${r.reasons[0] || ''}`;
      if (plan && !anyNiche && !matchesNiche(r, plan.niche, db.settings?.agencyProspectNiches || [])) return `Fuera del rubro del día (${plan.nicheLabel}). Si igual sirve, usá --rubro=cualquiera.`;
      if (plan?.countries?.length && !plan.countries.includes(r.country)) return `Es de ${r.country}, no del país asignado (${plan.countries.join(', ')}).`;
      return '';
    };
    const { results, apiNote } = await readMany(users.slice(0, 30), fuente, {
      stopWhen: res => res.filter(r => !whyNot(r)).length >= budget,
      noChrome: Boolean(flags['sin-chrome'])
    });
    db = readAgencyDB();
    const agencyName = db.settings?.agencyName || 'Karen Studio';
    const known2 = knownSet(db);
    const added = [];
    const rejected = [];
    for (const r of results) {
      const motivo = whyNot(r);
      if (motivo) { rejected.push({ username: r.username, motivo }); continue; }
      if (known2.has(r.username.toLowerCase())) continue;
      const { ok, ...data } = r;
      const prospect = {
        ...data, status: 'new', foundAt: new Date().toISOString(), addedBy: ia,
        ...(ia !== 'manual' ? { assignment } : {}),
        source: fuente || (ia === 'manual' ? 'Agregado a mano' : `IA ${AI_HUNTERS[ia].label}${assignment !== ia ? ` (cubriendo a ${AI_HUNTERS[assignment].label})` : ''}`),
        niche: plan?.nicheLabel || '', nicheId: plan?.niche || '', note: nota
      };
      prospect.message = buildOutreachMessage(prospect, agencyName);
      prospect.messageVersion = MESSAGE_VERSION;
      db.agencyProspects = capProspects([prospect, ...(db.agencyProspects || [])]);
      known2.add(r.username.toLowerCase());
      added.push({ username: r.username, score: r.score, country: r.country, services: r.services.map(s => s.label), externalUrl: r.externalUrl, webPresence: r.webPresence });
    }
    if (results.length) {
      db.agencyProspectRuns = [{ id: `run_${Date.now()}`, date: new Date().toISOString(), origin: `ia:${ia}`, niche: plan?.nicheLabel || fuente, hashtags: fuente, found: added.length, status: 'completed' }, ...(db.agencyProspectRuns || [])].slice(0, 60);
      saveAgencyDB(db);
    }
    // Capturas de Instagram y de la web de los que entraron (en tu Chrome, después de guardarlos)
    let capturas = 0;
    if (added.length && !flags['sin-capturas'] && !flags['sin-chrome']) {
      try {
        const shotsBy = {};
        await withInstagram(async page => {
          for (const a of added) shotsBy[a.username] = await captureProspectShots(page, a);
        });
        const fresh = readAgencyDB();
        for (const p of fresh.agencyProspects || []) {
          if (shotsBy[p.username]?.at) { p.shots = shotsBy[p.username]; capturas++; }
        }
        if (capturas) saveAgencyDB(fresh);
      } catch { /* sin capturas: el prospecto igual queda guardado */ }
    }
    for (const a of added) { delete a.externalUrl; delete a.webPresence; }
    out({ ia, cubre: assignment !== ia ? assignment : undefined, capturas, nota: apiNote || undefined, agregados: added, rechazados: rejected, yaExistian: skippedKnown, quedanHoy: Math.max(0, budget - added.length) });
  },

  /** Estado de Chrome/Playwriter para la cuenta de la agencia y qué hacer (instantáneo, no abre nada). */
  async chrome() {
    const handle = agencyAccount(readAgencyDB()).igHandle;
    const st = await daemonStatus();
    const gate = canOpenProfile(handle);
    const conectados = st.extensions.length;
    const pausa = gate.allowed ? null : { motivo: gate.reason, faltanMin: Math.max(1, Math.ceil(gate.waitRemainingMs / 60_000)) };
    let estado, queHacer;
    if (pausa && IG_PROBLEM_RE.test(gate.reason)) {
      estado = 'instagram_pide_verificacion';
      queHacer = 'Frená y reportalo: el usuario tiene que entrar a instagram.com con la cuenta de la agencia y resolver la verificación o el login.';
    } else if (conectados) {
      estado = 'listo';
      queHacer = 'Chrome conectado: reintentá UNA vez el comando que falló (la pausa no frena mientras Chrome esté conectado). Si vuelve a fallar, frená y reportalo: puede ser que el Chrome conectado no tenga abierta la cuenta de la agencia.';
    } else if (!st.up) {
      estado = 'playwriter_apagado';
      queHacer = 'Reintentá UNA vez el comando que falló: la herramienta prende Playwriter sola. Si vuelve a fallar, frená y reportalo.';
    } else {
      estado = 'chrome_sin_conectar';
      queHacer = 'Frená y reportalo: el usuario tiene que abrir Chrome con la cuenta de la agencia en instagram.com y tocar el ícono de Playwriter hasta que quede verde. No reintentes en loop ni esperes la pausa.';
    }
    out({ cuenta: handle, playwriter: st.up ? 'prendido' : 'apagado', chromeConectados: conectados, pausa, estado, queHacer });
  },

  resumen({ flags }) {
    const db = readAgencyDB();
    const list = (db.agencyProspects || []).filter(p => isSameLocalDay(p.foundAt) && (!flags.ia || p.addedBy === flags.ia) && (!flags.asignacion || (p.assignment || p.addedBy) === flags.asignacion));
    out({ fecha: today(), total: list.length, porIA: list.reduce((a, p) => (a[p.addedBy || 'bot'] = (a[p.addedBy || 'bot'] || 0) + 1, a), {}), prospectos: list.map(p => ({ username: p.username, score: p.score, country: p.country, addedBy: p.addedBy || 'bot' })) });
  }
};

const [cmd, ...argv] = process.argv.slice(2);
const { flags, rest } = parseArgs(argv);
if (!commands[cmd]) {
  console.error('Uso: node tools/prospectos.mjs <plan|existe|hashtag|perfil|agregar|chrome|resumen> [...] (ver encabezado del archivo)');
  process.exit(1);
}
Promise.resolve().then(() => commands[cmd]({ flags, rest }))
  .then(() => process.exit(0))
  .catch(err => { out({ error: err.message }); process.exit(1); });
