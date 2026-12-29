/**
 * ig-follow-browser.mjs — Lo que el Bot de seguir hace dentro de tu Chrome (una pestaña por usuario).
 *  - Lee datos de un perfil (la misma consulta que hace instagram.com al abrirlo).
 *  - Toca "Seguir" o "Siguiendo → Dejar de seguir" en el perfil y confirma que haya quedado.
 *  - Lee tus seguidores y seguidos de a poco (página por página con pausas).
 *  - Junta comentaristas recientes de una cuenta semilla.
 * Cualquier aviso de bloqueo/límite de Instagram se devuelve como { blocked: true } para frenar todo.
 */
import { isBlockText, isChallengeUrl, normalizeUsername } from './ig-follow-engine.mjs';

const IG_APP_ID = '936619743392459';
const FOLLOW_RE = /^(Seguir|Follow|Seguir también|Follow Back|Seguir de vuelta)$/i;
const FOLLOWING_RE = /^(Siguiendo|Following|Solicitado|Requested)$/i;
const UNFOLLOW_CONFIRM_RE = /^(Dejar de seguir|Unfollow)$/i;

export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const jitter = (lo, hi) => Math.round(lo + Math.random() * (hi - lo));

/** GET a la API web de Instagram desde la pestaña (usa tu sesión). Devuelve { status, json }. */
export async function igGet(page, url) {
  return page.evaluate(async ({ url, appId }) => {
    try {
      const csrf = (document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/) || [])[1] || '';
      const headers = { 'x-ig-app-id': appId, 'x-requested-with': 'XMLHttpRequest' };
      if (csrf) headers['x-csrftoken'] = decodeURIComponent(csrf);
      const r = await fetch(url, { headers, credentials: 'include' });
      let json = null;
      try { json = await r.json(); } catch {}
      return { status: r.status, json };
    } catch (e) { return { status: 0, json: null, error: String(e?.message || e) }; }
  }, { url, appId: IG_APP_ID }).catch(e => ({ status: 0, json: null, error: e.message }));
}

/** Lee el ID numérico del usuario logueado desde las cookies de instagram.com (respaldo si web_profile_info falla). */
export async function getViewerUserId(page) {
  return page.evaluate(() => {
    const m = document.cookie.match(/(?:^|;\s*)ds_user_id=([0-9]+)/);
    return m ? m[1] : '';
  }).catch(() => '');
}

/**
 * Confirma que el ID de la sesión de Chrome sea de la cuenta que se está escaneando.
 * Devuelve 'match', 'mismatch' o 'unknown' (si Instagram no informa el usuario).
 */
export async function viewerMatchesHandle(page, uid, handle) {
  if (!uid || !handle) return 'unknown';
  const res = await igGet(page, `https://www.instagram.com/api/v1/users/${encodeURIComponent(uid)}/info/`);
  const username = res?.json?.user?.username;
  if (!username) return 'unknown';
  return normalizeUsername(username) === normalizeUsername(handle) ? 'match' : 'mismatch';
}

const looksBlocked = (res) => res.status === 429 || Boolean(res.json && (res.json.spam || isBlockText(res.json.message) || isBlockText(res.json.feedback_title) || /checkpoint|challenge/i.test(String(res.json.message || ''))));

export async function profileInfo(page, username) {
  const u = normalizeUsername(username);
  const res = await igGet(page, `/api/v1/users/web_profile_info/?username=${encodeURIComponent(u)}`);
  if (looksBlocked(res)) return { blocked: true, detail: `web_profile_info ${res.status} ${res.json?.message || ''}` };
  if (res.status === 404) return { notFound: true };
  return { user: res.json?.data?.user || null, status: res.status };
}

/** Texto de los diálogos abiertos (ahí aparecen los avisos de "Inténtalo más tarde"). */
async function dialogText(page) {
  return page.evaluate(() => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].map(d => d.innerText || '').join('\n')).catch(() => '');
}

async function checkBlocked(page) {
  if (isChallengeUrl(page.url())) return `Instagram pidió verificación (${page.url()})`;
  const txt = await dialogText(page);
  return isBlockText(txt) ? txt.slice(0, 200) : '';
}

async function headerButton(page, re) {
  // Solo el encabezado del perfil: más abajo están las "Sugerencias para ti", que también tienen "Seguir"
  const btn = page.locator('header').getByRole('button', { name: re }).first();
  return (await btn.isVisible().catch(() => false)) ? btn : null;
}

/** Abre el perfil en la pestaña. Devuelve { ok } o { blocked } o { notFound }. */
export async function openProfile(page, username) {
  const u = normalizeUsername(username);
  await page.goto(`https://www.instagram.com/${encodeURIComponent(u)}/`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await sleep(jitter(2500, 5000));
  const blocked = await checkBlocked(page);
  if (blocked) return { blocked: true, detail: blocked };
  const body = await page.evaluate(() => document.body?.innerText?.slice(0, 600) || '').catch(() => '');
  if (/esta p[áa]gina no est[áa] disponible|sorry, this page isn'?t available|perfil no est[áa] disponible|profile isn'?t available/i.test(body)) return { notFound: true };
  return { ok: true };
}

/** Toca "Seguir" en el perfil ya abierto y confirma que quedó en "Siguiendo"/"Solicitado". */
export async function clickFollow(page) {
  if (await headerButton(page, FOLLOWING_RE)) return { ok: true, already: true };
  const btn = await headerButton(page, FOLLOW_RE);
  if (!btn) return { ok: false, detail: 'No encontré el botón Seguir' };
  await btn.hover().catch(() => {});
  await sleep(jitter(400, 1300));
  await btn.click();
  await sleep(jitter(2500, 4500));
  const blocked = await checkBlocked(page);
  if (blocked) return { blocked: true, detail: blocked };
  if (await headerButton(page, FOLLOWING_RE)) return { ok: true };
  // Si el botón volvió solo a "Seguir", Instagram no dejó seguir: se trata como límite
  if (await headerButton(page, FOLLOW_RE)) return { blocked: true, detail: 'El botón volvió a "Seguir" después del clic (Instagram no lo dejó)' };
  return { ok: false, detail: 'No pude confirmar que haya quedado siguiendo' };
}

/** Toca "Siguiendo" → "Dejar de seguir" y confirma que quedó en "Seguir". */
export async function clickUnfollow(page) {
  if (await headerButton(page, FOLLOW_RE) && !(await headerButton(page, FOLLOWING_RE))) return { ok: true, already: true };
  const btn = await headerButton(page, FOLLOWING_RE);
  if (!btn) return { ok: false, detail: 'No encontré el botón Siguiendo' };
  await btn.hover().catch(() => {});
  await sleep(jitter(400, 1200));
  await btn.click();
  await sleep(jitter(1200, 2500));
  const dlg = page.locator('[role="dialog"]').last();
  const confirm = dlg.getByRole('button', { name: UNFOLLOW_CONFIRM_RE }).first();
  const confirmAlt = dlg.getByText(UNFOLLOW_CONFIRM_RE).first();
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  else if (await confirmAlt.isVisible().catch(() => false)) await confirmAlt.click();
  else return { ok: false, detail: 'No apareció "Dejar de seguir"' };
  await sleep(jitter(2500, 4500));
  const blocked = await checkBlocked(page);
  if (blocked) return { blocked: true, detail: blocked };
  if (await headerButton(page, FOLLOW_RE)) return { ok: true };
  if (await headerButton(page, FOLLOWING_RE)) return { blocked: true, detail: 'Sigue figurando "Siguiendo" después de dejar de seguir (Instagram no lo dejó)' };
  return { ok: false, detail: 'No pude confirmar que se haya dejado de seguir' };
}

/**
 * Lee la lista completa de seguidores o seguidos, página por página (25 por vez, 2-5 s entre páginas).
 * complete=false si se cortó o si faltan más del 5 % respecto del número del perfil.
 */
export async function readFollowList(page, userId, kind, expected = 0, { log = () => {}, maxPages = 220 } = {}) {
  const out = new Map();
  let maxId = '';
  for (let i = 0; i < maxPages; i++) {
    const qs = `count=25${kind === 'followers' ? '&search_surface=follow_list_page' : ''}${maxId ? `&max_id=${encodeURIComponent(maxId)}` : ''}`;
    const res = await igGet(page, `/api/v1/friendships/${encodeURIComponent(userId)}/${kind}/?${qs}`);
    if (looksBlocked(res)) return { users: [...out.values()], complete: false, blocked: true, detail: `${kind} ${res.status} ${res.json?.message || ''}` };
    if (res.status !== 200 || !Array.isArray(res.json?.users)) return { users: [...out.values()], complete: false, detail: `${kind}: respuesta ${res.status}` };
    for (const u of res.json.users) {
      if (typeof u?.username !== 'string') return { users: [...out.values()], complete: false, detail: `${kind}: usuario sin nombre` };
      out.set(u.username.toLowerCase(), { username: u.username.toLowerCase(), verified: Boolean(u.is_verified) });
    }
    maxId = res.json.next_max_id || '';
    if (i % 10 === 9) log(`   … ${out.size} ${kind === 'followers' ? 'seguidores' : 'seguidos'} leídos`);
    if (!maxId) break;
    await sleep(jitter(2000, 5000));
    if (i % 25 === 24) await sleep(jitter(15_000, 40_000)); // respiro cada tanto
  }
  // Completa solo si terminó la paginación y faltan como mucho 2 % (cuentas desactivadas que Instagram cuenta igual).
  // Igual, antes de dejar de seguir a alguien el bot revisa en vivo que no te siga.
  const complete = !maxId && expected > 0 && out.size >= Math.floor(expected * 0.98);
  return { users: [...out.values()], complete };
}

/** Comentaristas de las publicaciones recientes de una cuenta semilla. */
export async function harvestCommenters(page, seed, { posts = 2, log = () => {} } = {}) {
  const info = await profileInfo(page, seed);
  if (info.blocked) return { blocked: true, detail: info.detail };
  const edges = info.user?.edge_owner_to_timeline_media?.edges || [];
  const media = edges.map(e => e.node).filter(n => n && Number(n.edge_media_to_comment?.count || 0) > 2).slice(0, 6);
  // 2 publicaciones al azar entre las 6 más recientes con comentarios
  const picked = media.sort(() => Math.random() - 0.5).slice(0, posts);
  const names = new Set();
  for (const m of picked) {
    await sleep(jitter(3000, 7000));
    const res = await igGet(page, `/api/v1/media/${encodeURIComponent(m.id)}/comments/?can_support_threading=true&permalink_enabled=false`);
    if (looksBlocked(res)) return { usernames: [...names], blocked: true, detail: `comments ${res.status}` };
    for (const c of res.json?.comments || []) if (c?.user?.username) names.add(c.user.username.toLowerCase());
  }
  log(`🌱 @${seed}: ${names.size} comentaristas en ${picked.length} publicaciones.`);
  return { usernames: [...names] };
}
