/**
 * ig-follow-bot.mjs — Bot de seguir / dejar de seguir (EN PRUEBA: no se vende ni se ofrece).
 * Corre en TU Chrome (Playwriter) con la cuenta del perfil, y solo si el perfil tiene habilitado
 * el módulo "follow" (Ajustes del cliente → Módulos → 🧪 Bot de seguir).
 *
 *   node ig-follow-bot.mjs --client-id=cli_xxx [--mode=auto|follow|unfollow|scan] [--once]
 *
 *  auto      sigue gente de tu tema y deja de seguir a los de la lista, en tandas chicas.
 *  follow    solo sigue.     unfollow  solo deja de seguir (la lista de "No te siguen").
 *  scan      solo lee seguidores/seguidos y arma la lista de "No te siguen".
 *  --once    hace una tanda y termina (sin --once queda trabajando hasta que lo detengas).
 *
 * Cuida tu cuenta y tu PC: una pestaña por usuario (se cierra al terminar), entre tandas suelta Chrome
 * y se desconecta, respeta los topes del motor (ig-follow-engine.mjs) y ante cualquier aviso de
 * Instagram se frena 48 h.
 */
import { chromium } from 'playwright';
import { readAgencyDB, computeClientEnabledPanels } from './agency-manager.mjs';
import { ensurePlaywriterReady, getPlaywriterCdpUrl, extensionIdFromCdpUrl, wasOpenedByBot, minimizeChromeWindow, trackOpenedTabs, acquireChromeTurn, detectChromeInstagramAccount } from './playwriter-helper.mjs';
import {
  loadState, withState, canAct, recordAction, applyBlock, applyScan, addCandidates, nextSeed, evaluateCandidate,
  queueExpiredBotFollows, readyUnfollows, pickPauseMs, pickSessionSize, pickRestMs, normalizeUsername
} from './ig-follow-engine.mjs';
import { profileInfo, openProfile, clickFollow, clickUnfollow, readFollowList, harvestCommenters, getViewerUserId, viewerMatchesHandle, sleep } from './ig-follow-browser.mjs';

const arg = (name) => (process.argv.slice(2).find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const CLIENT_ID = arg('client-id');
const ACCOUNT = normalizeUsername(arg('account'));
const MODE = ['auto', 'follow', 'unfollow', 'scan'].includes(arg('mode')) ? arg('mode') : 'auto';
const ONCE = process.argv.includes('--once') || MODE === 'scan';
const SCAN_EVERY_MS = 20 * 3_600_000;

const log = (m, lvl = 'INFO') => console.log(`[${new Date().toLocaleTimeString('es-AR', { hour12: false })}] [IG-FOLLOW] [${lvl}] ${m}`);
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => { stopping = true; log('🛑 Detenido: termino lo que está haciendo y cierro.'); });

/** El perfil tiene que existir y tener el módulo habilitado (se vuelve a mirar antes de cada tanda). */
function loadClient() {
  const db = readAgencyDB();
  const c = db.clients.find(x => x.id === CLIENT_ID || (ACCOUNT && normalizeUsername(x.igHandle) === ACCOUNT));
  if (!c) return { error: `Perfil no encontrado (${CLIENT_ID || ACCOUNT})` };
  if (!computeClientEnabledPanels(c).follow) return { error: `🔒 El Bot de seguir está deshabilitado para ${c.businessName || c.igHandle}.`, disabled: true };
  const handle = normalizeUsername(c.igHandle);
  if (!handle) return { error: 'El perfil no tiene @ de Instagram cargado.' };
  return { client: c, handle };
}

/** Espera de a poco para que "Detener" responda enseguida. */
async function nap(ms) {
  const until = Date.now() + ms;
  while (!stopping && Date.now() < until) await sleep(Math.min(5000, until - Date.now()));
}

const fmtMin = (ms) => `${Math.max(1, Math.round(ms / 60_000))} min`;

async function withChrome(handle, fn) {
  await ensurePlaywriterReady({ log, account: handle });
  const release = await acquireChromeTurn(`bot de seguir @${handle}`, { log });
  let browser = null; let tabs = null;
  try {
    const cdpUrl = await getPlaywriterCdpUrl({ account: handle, log });
    const extId = extensionIdFromCdpUrl(cdpUrl);
    browser = await chromium.connectOverCDP(cdpUrl);
    const context = browser.contexts()[0];
    tabs = trackOpenedTabs(context);
    // Pestaña de control: confirma que en ese Chrome está abierta TU cuenta (no cambia de cuenta solo)
    const ctl = await context.newPage();
    if (process.env.KS_MINIMIZE_CHROME !== '0' && extId && wasOpenedByBot(extId)) {
      await minimizeChromeWindow(context, ctl, { log });
    }
    await ctl.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await sleep(2500);
    const current = normalizeUsername(await detectChromeInstagramAccount(ctl));
    if (current !== handle) throw new Error(`En ese Chrome está abierta @${current || '¿?'} y no @${handle}. No hago nada para no actuar con otra cuenta.`);
    return await fn(context, ctl);
  } finally {
    if (tabs) await tabs.closeAll().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    release();
  }
}

async function runScan(handle, page) {
  log('📋 Leo tus seguidores y seguidos (de a poco)…');
  const me = await profileInfo(page, handle);
  if (me.blocked) return { blocked: me.detail };
  let uid = me.user?.id || '';
  let sessionUnverified = false;
  if (!uid) {
    uid = await getViewerUserId(page);
    if (uid) {
      // La sesión de Chrome puede ser de otra cuenta: nunca calcular "No te siguen" con datos ajenos.
      const check = await viewerMatchesHandle(page, uid, handle);
      if (check === 'mismatch') return { error: `La sesión abierta en Chrome no es @${handle}. Cambiá de cuenta y reintentá.` };
      sessionUnverified = check !== 'match';
      log(`ℹ️ Usando tu sesión activa (respuesta web_profile_info: ${me.status || 'sin respuesta'})${sessionUnverified ? ' — no pude confirmar la cuenta, no actualizo "No te siguen"' : ''}.`);
    }
  }
  if (!uid) return { error: `No pude leer tu perfil (estado ${me.status || 'sin respuesta'})` };
  const followers = await readFollowList(page, uid, 'followers', me.user?.edge_followed_by?.count || 0, { log });
  if (followers.blocked) return { blocked: followers.detail };
  if (followers.detail) log(`⚠️ Lectura de seguidores: ${followers.detail}`, 'WARN');
  await nap(10_000 + Math.random() * 20_000);
  const following = await readFollowList(page, uid, 'following', me.user?.edge_follow?.count || 0, { log });
  if (following.blocked) return { blocked: following.detail };
  if (following.detail) log(`⚠️ Lectura de seguidos: ${following.detail}`, 'WARN');
  const r = withState(handle, s => applyScan(s, { followers: followers.users, following: following.users, complete: !sessionUnverified && followers.complete && following.complete }));
  log(r.complete
    ? `✅ ${followers.users.length} seguidores · ${following.users.length} seguidos · ${r.nonFollowers} no te siguen · ${r.queued} nuevos a la lista · ${r.newBacks} te devolvieron el follow.`
    : `⚠️ La lectura quedó incompleta (${followers.users.length} seg. / ${following.users.length} seguidos): no actualizo "No te siguen" (para no marcar mal a nadie). ${r.newBacks} follow-backs nuevos.`);
  return { ok: true };
}

/** ¿Sigue en la lista y sin proteger? Se lee del disco justo antes del clic (el panel puede haberlo cambiado). */
function stillWantsUnfollow(handle, username) {
  const s = loadState(handle);
  return !s.protected.includes(username) && s.unfollowQueue.some(q => q.username === username);
}

/** Una acción sobre un usuario, en su propia pestaña que se cierra al terminar. */
async function actOn(context, handle, type, username, config) {
  const page = await context.newPage();
  try {
    const opened = await openProfile(page, username);
    if (opened.blocked) return { blocked: opened.detail };
    if (opened.notFound) return { gone: true, why: 'el perfil ya no existe' };
    const info = await profileInfo(page, username);
    if (info.blocked) return { blocked: info.detail };
    const u = info.user;
    if (type === 'follow') {
      const ev = evaluateCandidate(u, config);
      if (!ev.ok) return { skip: ev.reason };
      const r = await clickFollow(page);
      if (r.blocked) return { blocked: r.detail };
      if (r.already) return { skip: 'ya lo seguías' };
      return r.ok ? { ok: true } : { skip: r.detail };
    }
    // Dejar de seguir: sin datos del perfil no se toca (hay que poder confirmar que no te sigue)
    if (!u) return { skip: 'no pude leer el perfil: lo dejo para otra vuelta' };
    // Nunca a quien te sigue (se revisa en vivo, no solo en la lista)
    if (u.follows_viewer) return { followsYou: true };
    if (!u.followed_by_viewer && !u.requested_by_viewer) return { gone: true, why: 'ya no lo seguías' };
    if (!stillWantsUnfollow(handle, username)) return { skip: 'lo sacaste de la lista o lo protegiste' };
    const r = await clickUnfollow(page);
    if (r.blocked) return { blocked: r.detail };
    return r.ok ? { ok: true } : { skip: r.detail };
  } finally {
    await page.close().catch(() => {});
  }
}

/** Elige la próxima acción con el estado del disco y la "reserva" (el candidato sale de la lista). */
function pickNext(handle, wantFollow, wantUnfollow) {
  return withState(handle, (s) => {
    const fOk = wantFollow && s.candidates.length > 0 && canAct(s, 'follow').ok;
    const ready = wantUnfollow ? readyUnfollows(s) : [];
    const uOk = ready.length > 0 && canAct(s, 'unfollow').ok;
    const type = fOk && uOk ? (Math.random() < 0.5 ? 'follow' : 'unfollow') : fOk ? 'follow' : uOk ? 'unfollow' : '';
    if (!type) return null;
    if (type === 'unfollow') return { type, item: { ...ready[0] }, config: { ...s.config } };
    const item = s.candidates.shift();
    s.seen[item.username] = Date.now();
    return { type, item, config: { ...s.config } };
  });
}

function applyResult(handle, type, item, r) {
  const username = item.username;
  withState(handle, (s) => {
    const dropFromQueue = () => { s.unfollowQueue = s.unfollowQueue.filter(q => q.username !== username); };
    if (r.ok) recordAction(s, { type, username, ok: true, source: item.source || item.reason || '' });
    else if (r.followsYou) {
      if (s.followed[username]) { s.followed[username].followedBack = true; s.followed[username].backAt = Date.now(); }
      dropFromQueue();
    } else if (r.gone && type === 'unfollow') dropFromQueue();
    else if (r.skip && type === 'unfollow') {
      // Al final de la lista, para no volver a abrir el mismo perfil en esta tanda
      const i = s.unfollowQueue.findIndex(q => q.username === username);
      if (i >= 0) s.unfollowQueue.push(...s.unfollowQueue.splice(i, 1));
    }
  });
  if (r.ok) log(type === 'follow' ? `✅ Seguí a @${username}${item.source ? ` (de ${item.source})` : ''}` : `👋 Dejé de seguir a @${username}`);
  else if (r.followsYou) log(`💚 @${username} te sigue: lo mantengo y lo saco de la lista.`);
  else if (r.gone) log(`↩️ @${username}: ${r.why}${type === 'unfollow' ? ', lo saco de la lista' : ''}.`);
  else if (r.skip) log(`⏭ @${username}: ${r.skip}`);
}

/** Una tanda: lectura si toca, buscar candidatos si faltan, y 5-10 acciones con pausas. */
async function runSession(handle) {
  const wantFollow = MODE === 'auto' || MODE === 'follow';
  const wantUnfollow = MODE === 'auto' || MODE === 'unfollow';
  let done = 0; let blocked = '';

  await withChrome(handle, async (context, ctl) => {
    if (MODE === 'scan' || (wantUnfollow && Date.now() - (loadState(handle).snapshot.at || 0) > SCAN_EVERY_MS)) {
      const r = await runScan(handle, ctl);
      if (r.blocked) { blocked = r.blocked; return; }
      if (r.error) log(`⚠️ ${r.error}`, 'WARN');
      if (MODE === 'scan' || stopping) return;
    }
    withState(handle, s => queueExpiredBotFollows(s));

    if (wantFollow && loadState(handle).candidates.length < 15 && !stopping) {
      const seed = withState(handle, s => nextSeed(s));
      if (!seed) log('ℹ️ No hay cuentas semilla: cargá en el panel cuentas de tu tema para encontrar a quién seguir.');
      else {
        const h = await harvestCommenters(ctl, seed, { log });
        if (h.blocked) { blocked = h.detail; return; }
        log(`➕ ${withState(handle, s => addCandidates(s, h.usernames, `@${seed}`))} candidatos nuevos.`);
      }
    }

    const size = pickSessionSize();
    let visits = 0;
    while (!stopping && done < size && visits < size * 3) {
      const next = pickNext(handle, wantFollow, wantUnfollow);
      if (!next) break;
      visits++;
      const r = await actOn(context, handle, next.type, next.item.username, next.config);
      if (r.blocked) { blocked = r.blocked; return; }
      applyResult(handle, next.type, next.item, r);
      if (r.ok) done++;
      if (stopping || done >= size) break;
      // Pausa: larga si hizo una acción, corta si solo miró un perfil
      await nap(r.ok ? pickPauseMs() : 8_000 + Math.random() * 20_000);
    }
  });

  if (blocked) {
    const until = withState(handle, s => applyBlock(s, blocked));
    log(`⛔ Instagram avisó un límite: "${blocked.slice(0, 120)}". Me freno hasta ${new Date(until).toLocaleString('es-AR')}.`, 'WARN');
  }
  log(`🏁 Tanda terminada: ${done} acciones.`);
  return { done, blocked: Boolean(blocked) };
}

/** Cuánto esperar hasta la próxima tanda. */
function nextWait(handle) {
  const s = loadState(handle);
  const now = Date.now();
  if (now < s.cooldownUntil) return { ms: Math.min(s.cooldownUntil - now + 60_000, 3 * 3_600_000), why: 'pausa por aviso de Instagram' };
  const f = canAct(s, 'follow'); const u = canAct(s, 'unfollow');
  if (f.reason === 'fuera_de_horario') return { ms: 20 * 60_000 + Math.random() * 20 * 60_000, why: 'fuera del horario activo' };
  // Solo dejar de seguir con lista pendiente: vuelve cuando se libera la ventana de 15 min
  if (MODE === 'unfollow' && readyUnfollows(s).length) {
    const at = u.until && u.until > now ? u.until : now + 15 * 60_000;
    return { ms: at - now + 30_000 + Math.random() * 5 * 60_000, why: 'próximas 5 de la lista' };
  }
  return { ms: pickRestMs(), why: 'descanso entre tandas' };
}

async function main() {
  log(`🧪 Bot de seguir (prueba) · modo ${MODE}${ONCE ? ' · una tanda' : ''}`);
  while (!stopping) {
    const ctx = loadClient();
    if (ctx.error) { log(ctx.error, ctx.disabled ? 'WARN' : 'ERROR'); process.exitCode = ctx.disabled ? 0 : 1; return; }
    const state = loadState(ctx.handle);
    const gate = canAct(state, MODE === 'unfollow' ? 'unfollow' : MODE === 'follow' ? 'follow' : null);
    if (MODE !== 'scan' && !gate.ok && gate.reason !== 'tope_ventana') {
      const msg = { cooldown: `en pausa por aviso de Instagram hasta ${new Date(gate.until).toLocaleString('es-AR')}`, fuera_de_horario: 'fuera del horario activo', tope_dia: 'llegó al tope del día', tope_hora: 'llegó al tope de la hora' }[gate.reason] || gate.reason;
      log(`⏸ No arranco: ${msg}.`);
    } else {
      try { await runSession(ctx.handle); } catch (err) { log(`⚠️ ${err.message}`, 'WARN'); if (ONCE) { process.exitCode = 1; return; } }
    }
    if (ONCE || stopping) return;
    const w = nextWait(ctx.handle);
    log(`💤 Próxima tanda en ${fmtMin(w.ms)} (${w.why}).`);
    await nap(w.ms);
  }
}

main().then(() => process.exit(process.exitCode || 0)).catch(err => { log(`💥 ${err.message}`, 'ERROR'); process.exit(1); });
