/**
 * avatar-looks.mjs — «Looks» (vestuarios) del Avatar.
 *
 * Cada vez que el cliente cambia la foto del Avatar, los videos nuevos salen con otra ropa. Si un reel o una charla
 * une un clip con remera gris y otro con campera negra, el corte se nota. Por eso cada clip guarda `avatarLookId` y
 * todo lo que une clips (charlas, Fábrica) usa un solo look.
 *
 * - Los clips nuevos del Avatar son «Remera blanca» (`ensureWhiteLook`): el prompt fuerza esa ropa.
 * - «Agregar videos a un look» genera con la portada del look y el prompt mantiene esa ropa.
 * - Los viejos se clasifican con Gemini: un cuadro por toma y Gemini los agrupa por vestimenta.
 *
 * Los looks viven en `client.avatarConfig.looks`: [{ id, name, photoUrl, coverUploadId, createdAt }].
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { callGemini } from './gemini-growth.mjs';
import { isWhiteShirtOutfit, normalizeFixedOutfit } from './avatar-scenes.mjs';

const execFileAsync = promisify(execFile);
const MAX_LOOKS = 30;
const MAX_IMAGES_PER_CALL = 24;

/** Video de la carpeta Avatar (incluye los clips viejos de MI clon, que viven ahí con `cloneLegacy`). */
export const isAvatarFolderVideo = (u) => Boolean(u && u.status !== 'trashed' && u.type !== 'image'
  && (u.category === 'avatar' || u.groupId === 'folder_avatar' || u.isAvatarHook || u.cloneLegacy));

/** Toma de Gemini a la que pertenece el clip: todos los clips de una toma tienen la misma ropa. */
export const takeKeyOf = (u) => String(u?.avatarSourceId || u?.cloneSourceId || u?.id || '');

/** Look de los videos nuevos: el prompt del Avatar siempre pone remera blanca, sea cual sea la foto. */
export const WHITE_LOOK_ID = 'look_remera_blanca';

const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40);
const newLookId = () => `look_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Foto de una persona de reemplazo (no es el cliente). Regla del dueño: nunca se usa ni se muestra como look. */
export function isReplacementAvatarUrl(url, blocked = []) {
  const u = String(url || '').trim();
  if (!u) return false;
  if (/\/default-avatars\//.test(u)) return true;
  return Array.isArray(blocked) && blocked.includes(u);
}

export function normalizeLooks(list, blocked = []) {
  const seen = new Set();
  const out = [];
  for (const l of Array.isArray(list) ? list : []) {
    const id = String(l?.id || '').replace(/[^\w-]/g, '').slice(0, 40);
    if (!id || seen.has(id)) continue;
    if (isReplacementAvatarUrl(l?.photoUrl, blocked)) continue;
    seen.add(id);
    out.push({
      id,
      name: cleanName(l.name) || 'Look',
      photoUrl: String(l.photoUrl || '').slice(0, 600),
      coverUploadId: String(l.coverUploadId || '').slice(0, 60),
      disabled: Boolean(l.disabled),
      createdAt: l.createdAt || new Date().toISOString()
    });
  }
  return out.slice(0, MAX_LOOKS);
}

function looksOf(client) {
  client.avatarConfig = client.avatarConfig || {};
  client.avatarConfig.looks = normalizeLooks(client.avatarConfig.looks, client.avatarConfig.replacementPhotoUrls);
  return client.avatarConfig.looks;
}

export function findLook(client, lookId) {
  return normalizeLooks(client?.avatarConfig?.looks).find(l => l.id === lookId) || null;
}

export function disabledLookIds(client) {
  return new Set(normalizeLooks(client?.avatarConfig?.looks).filter(l => l.disabled).map(l => l.id));
}

/** Asegura el look «Remera blanca» (el de todo lo que se genera hoy) y devuelve su id. */
export function ensureWhiteLook(client) {
  const looks = looksOf(client);
  if (!looks.some(l => l.id === WHITE_LOOK_ID)) {
    looks.unshift({ id: WHITE_LOOK_ID, name: 'Remera blanca', photoUrl: '', coverUploadId: '', createdAt: new Date().toISOString() });
    client.avatarConfig.looks = normalizeLooks(looks);
  }
  return WHITE_LOOK_ID;
}

/**
 * Look de la prenda fija del cliente (`avatarConfig.fixedOutfit`): remera blanca (o vacío) = WHITE_LOOK_ID; otra prenda
 * tiene su propio look «look_fijo_<prenda>» con el nombre de la prenda, así sus clips no se mezclan con los de otra ropa.
 */
export function fixedLookIdFor(outfit = '') {
  if (isWhiteShirtOutfit(outfit)) return WHITE_LOOK_ID;
  const slug = normalizeFixedOutfit(outfit).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
  return slug ? `look_fijo_${slug}` : WHITE_LOOK_ID;
}

/** Asegura el look de la prenda fija del cliente y devuelve su id. */
export function ensureFixedLook(client, outfit = client?.avatarConfig?.fixedOutfit || '') {
  const id = fixedLookIdFor(outfit);
  if (id === WHITE_LOOK_ID) return ensureWhiteLook(client);
  const looks = looksOf(client);
  if (!looks.some(l => l.id === id)) {
    const name = normalizeFixedOutfit(outfit);
    looks.push({ id, name: name.charAt(0).toUpperCase() + name.slice(1), photoUrl: '', coverUploadId: '', createdAt: new Date().toISOString() });
    client.avatarConfig.looks = normalizeLooks(looks);
  }
  return id;
}

const normalizePhotoKey = (url) => String(url || '').trim().split('#')[0].split('?')[0].replace(/\/+$/, '');

/**
 * Devuelve el look válido del cliente para una foto dada (sin crear uno nuevo).
 * Nunca devuelve un `currentLookId` inexistente en `client.avatarConfig.looks`.
 */
export function resolveClientLookId(client, photoUrl = '') {
  if (client?.avatarConfig?.forceWhiteShirt) return fixedLookIdFor(client.avatarConfig.fixedOutfit);
  const looks = normalizeLooks(client?.avatarConfig?.looks);
  const key = normalizePhotoKey(photoUrl || client?.avatarConfig?.photoUrl || client?.profilePicUrl || '');
  const byPhoto = key ? looks.find(l => normalizePhotoKey(l.photoUrl) === key) : null;
  if (byPhoto) return byPhoto.id;
  const curId = String(client?.avatarConfig?.currentLookId || '');
  if (curId && looks.some(l => l.id === curId)) return curId;
  return WHITE_LOOK_ID;
}

/**
 * Look de una foto del Avatar: si ya hay uno con esa foto lo devuelve; si no, crea uno nuevo («Look N»).
 * Lo deja como look actual (`avatarConfig.currentLookId`). Devuelve el id.
 */
export function ensureLookForPhoto(client, photoUrl, { name = '' } = {}) {
  const url = String(photoUrl || '').trim();
  const key = normalizePhotoKey(url);
  const looks = looksOf(client);
  let look = key ? looks.find(l => normalizePhotoKey(l.photoUrl) === key) : null;
  if (!look && client.avatarConfig?.currentLookId) {
    const curLook = looks.find(l => l.id === client.avatarConfig.currentLookId && l.id !== WHITE_LOOK_ID);
    if (curLook && (!curLook.photoUrl || normalizePhotoKey(curLook.photoUrl) === key)) {
      look = curLook;
      if (!look.photoUrl && url) look.photoUrl = url;
    }
  }
  if (!look) {
    look = { id: newLookId(), name: cleanName(name) || `Look ${looks.length + 1}`, photoUrl: url, coverUploadId: '', createdAt: new Date().toISOString() };
    looks.push(look);
    client.avatarConfig.looks = normalizeLooks(looks);
  }
  client.avatarConfig.currentLookId = look.id;
  return look.id;
}

/** Tomas de la carpeta Avatar que todavía no tienen look (o apuntan a un look inexistente): [{ key, uploads }]. */
export function unassignedTakes(uploads = [], validLookIds = null) {
  const valid = validLookIds instanceof Set ? validLookIds : null;
  const byTake = new Map();
  for (const u of Array.isArray(uploads) ? uploads : []) {
    if (!isAvatarFolderVideo(u)) continue;
    const hasValidLook = u.avatarLookId && (!valid || valid.has(u.avatarLookId));
    if (hasValidLook) continue;
    const k = takeKeyOf(u);
    if (!byTake.has(k)) byTake.set(k, []);
    byTake.get(k).push(u);
  }
  return [...byTake].map(([key, list]) => ({ key, uploads: list }));
}

/** Prompt para que Gemini agrupe las fotos por vestimenta. `refs`: looks que ya existen (cada uno con su foto). */
export function buildLooksPrompt({ count, refs = [] }) {
  return [
    `Te paso ${count} fotos numeradas (Foto 1…Foto ${count}) de la MISMA persona, sacadas de videos distintos.`,
    'Agrupalas por VESTIMENTA: tipo de prenda, color, campera/buzo, gorra u otros accesorios.',
    'Ignorá el fondo, el lugar, la luz, el encuadre, el ángulo de cámara, la toma (selfie, sentado, plano medio, etc.), la expresión y los gestos: solo importa la ropa.',
    'Si dos fotos muestran la misma ropa en tomas o lugares distintos, SIEMPRE van en el MISMO grupo.',
    refs.length
      ? `Ya existen estos looks (algunos con foto «Referencia <id>», otros solo con el nombre): ${refs.map(r => `${r.id} = «${r.name}»`).join(', ')}. Si una foto tiene la misma ropa que uno de ellos, usá ese lookId.`
      : 'Todavía no hay looks creados.',
    'Para cada grupo nuevo poné un nombre corto en español rioplatense que describa la ropa (ej: «Remera blanca», «Campera negra con gorra»).',
    'Respondé SOLO JSON: {"groups":[{"lookId":"<id existente o vacío>","name":"<nombre>","fotos":[1,2]}]}. Cada foto va en un solo grupo.'
  ].join('\n');
}

/** Cuadro chico (JPG) de un video, para mandarle a Gemini o usar de portada. */
export async function extractFrame(videoFile, outJpg, { at = 0.6, width = 320 } = {}) {
  await execFileAsync('ffmpeg', ['-y', '-v', 'error', '-ss', String(at), '-i', videoFile, '-frames:v', '1',
    '-vf', `scale=${width}:-2`, '-q:v', '4', outJpg], { timeout: 30_000 });
  return outJpg;
}

/**
 * Valida la respuesta de Gemini: [{ lookId, name, takes:[índices 0-based] }]. Las fotos que no aparecen quedan
 * solas en un grupo propio (mejor un look de más que mezclar ropa).
 */
export function parseLookGroups(raw, count, knownIds = []) {
  const known = new Set(knownIds);
  const used = new Set();
  const out = [];
  for (const g of Array.isArray(raw?.groups) ? raw.groups : []) {
    const takes = (Array.isArray(g?.fotos) ? g.fotos : Array.isArray(g?.images) ? g.images : [])
      .map(n => Number(n) - 1).filter((i, k, all) => Number.isInteger(i) && i >= 0 && i < count && !used.has(i) && all.indexOf(i) === k);
    if (!takes.length) continue;
    takes.forEach(i => used.add(i));
    const lookId = known.has(String(g.lookId || '')) ? String(g.lookId) : '';
    out.push({ lookId, name: cleanName(g.name), takes });
  }
  for (let i = 0; i < count; i++) if (!used.has(i)) out.push({ lookId: '', name: '', takes: [i] });
  return out;
}

/**
 * Aplica los grupos a los clips: crea los looks nuevos y marca `avatarLookId` en cada clip de cada toma.
 * `covers[i]`: url de la portada (cuadro) de la toma i, para la foto del look nuevo. Devuelve cuántos clips marcó.
 */
export function applyLookGroups(client, takes, groups, covers = []) {
  const looks = looksOf(client);
  let marked = 0;
  for (const g of groups) {
    let look = g.lookId ? looks.find(l => l.id === g.lookId) : null;
    if (!look) {
      const first = takes[g.takes[0]];
      look = { id: newLookId(), name: g.name || `Look ${looks.length + 1}`, photoUrl: covers[g.takes[0]] || '',
        coverUploadId: first?.uploads?.[0]?.id || '', createdAt: new Date().toISOString() };
      looks.push(look);
    }
    for (const i of g.takes) {
      for (const u of takes[i]?.uploads || []) { u.avatarLookId = look.id; marked++; }
    }
  }
  client.avatarConfig.looks = normalizeLooks(looks);
  return marked;
}

/**
 * Clasifica con Gemini las tomas sin look de un cliente. `fileOf(upload)` devuelve el video local (o '');
 * `saveCover(buffer, name)` guarda la portada y devuelve (o promete) su url pública. Muta `client` (no guarda la base).
 * Devuelve { marked, looks }.
 */
export async function classifyClientLooks(client, { apiKey, fileOf, saveCover, tmpDir }) {
  ensureWhiteLook(client);
  // Solo tomas con video local (si no, las primeras sin archivo tapaban a las demás en cada tanda).
  const validLookIds = new Set(looksOf(client).map(l => l.id));
  const pending = unassignedTakes(client.uploads || [], validLookIds).filter(t => t.uploads.some(u => fileOf(u))).slice(0, MAX_IMAGES_PER_CALL);
  if (!pending.length) return { marked: 0, looks: looksOf(client).length };
  fs.mkdirSync(tmpDir, { recursive: true });
  const takes = [];
  const parts = [];
  // Referencias: una foto por look que ya existe (su portada local, si está).
  const refs = [];
  for (const l of looksOf(client)) {
    const cover = (client.uploads || []).find(u => u.id === l.coverUploadId) || (client.uploads || []).find(u => u.avatarLookId === l.id && isAvatarFolderVideo(u));
    const file = cover ? fileOf(cover) : '';
    refs.push(l); // aunque no tenga foto, Gemini puede reconocerlo por el nombre («Remera blanca»)
    if (!file || refs.length > 8) continue;
    try {
      const jpg = await extractFrame(file, path.join(tmpDir, `ref-${l.id}.jpg`));
      parts.push({ text: `Referencia ${l.id}:` }, { inline_data: { mime_type: 'image/jpeg', data: fs.readFileSync(jpg).toString('base64') } });
    } catch { /* sin foto: queda solo el nombre */ }
  }
  const frames = [];
  for (const t of pending) {
    const u = t.uploads.find(x => fileOf(x));
    if (!u) continue;
    try {
      const jpg = await extractFrame(fileOf(u), path.join(tmpDir, `toma-${takes.length}.jpg`));
      takes.push(t);
      frames.push(jpg);
      parts.push({ text: `Foto ${takes.length}:` }, { inline_data: { mime_type: 'image/jpeg', data: fs.readFileSync(jpg).toString('base64') } });
    } catch { /* video roto: queda sin look */ }
  }
  if (!takes.length) return { marked: 0, looks: looksOf(client).length };
  parts.unshift({ text: buildLooksPrompt({ count: takes.length, refs }) });
  const raw = await callGemini({ apiKey, parts, temperature: 0.1 });
  const groups = parseLookGroups(raw, takes.length, refs.map(r => r.id));
  // Portada solo para las tomas que abren un look nuevo.
  const covers = [];
  for (const g of groups) {
    if (g.lookId) continue;
    const i = g.takes[0];
    try {
      // Portada en buena resolución: también es la foto con la que se generan más videos de ese look.
      const src = takes[i].uploads.map(fileOf).find(Boolean);
      const big = await extractFrame(src, path.join(tmpDir, `portada-${i}.jpg`), { width: 720 });
      covers[i] = await saveCover(fs.readFileSync(big), `look-${Date.now().toString(36)}-${i}.jpg`);
      fs.unlinkSync(big);
    } catch {}
  }
  const marked = applyLookGroups(client, takes, groups, covers);
  for (const f of frames) { try { fs.unlinkSync(f); } catch {} }
  return { marked, looks: looksOf(client).length };
}

/** Agrupa clips por look (sin look → '' ). Sirve para elegir un solo look por video. */
export function groupByLook(items = []) {
  const m = new Map();
  for (const it of Array.isArray(items) ? items : []) {
    const k = String(it?.avatarLookId || '');
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(it);
  }
  return m;
}

/**
 * Une la configuración del Avatar de la PC con la que llega por sincronización (nube u otra PC). Antes la copia que
 * llegaba reemplazaba entera la de la PC y se borraban los looks creados acá (las tomas quedaban «sin ordenar» y las
 * charlas no encontraban frases ya grabadas). Gana lo que llega en los ajustes, pero los looks se unen por id
 * (con el mismo id gana el de la PC, que es donde se generan) y los ganchos usados se suman.
 */
export function mergeAvatarConfigs(local, incoming) {
  if (!local || typeof local !== 'object') return incoming;
  if (!incoming || typeof incoming !== 'object') return local;
  // Fotos de reemplazo sacadas a mano: se recuerdan en las dos PCs para que no vuelvan al mezclar.
  const blocked = [...new Set([...(local.replacementPhotoUrls || []), ...(incoming.replacementPhotoUrls || [])].map(String))].slice(-50);
  const looks = normalizeLooks([...(Array.isArray(local.looks) ? local.looks : []), ...(Array.isArray(incoming.looks) ? incoming.looks : [])], blocked);
  const out = { ...local, ...incoming, looks };
  if (blocked.length) out.replacementPhotoUrls = blocked;
  if (isReplacementAvatarUrl(out.photoUrl, blocked)) {
    const keep = [incoming.photoUrl, local.photoUrl].find(u => u && !isReplacementAvatarUrl(u, blocked)) || '';
    Object.assign(out, { photoUrl: keep, isDefaultAvatar: false });
  }
  const ids = new Set(looks.map(l => l.id));
  // El look actual de la PC manda si el que llega no existe o es el genérico.
  if (local.currentLookId && ids.has(local.currentLookId) && (!incoming.currentLookId || !ids.has(incoming.currentLookId))) {
    out.currentLookId = local.currentLookId;
  }
  if (Array.isArray(local.usedHooks) || Array.isArray(incoming.usedHooks)) {
    out.usedHooks = [...new Set([...(incoming.usedHooks || []), ...(local.usedHooks || [])].map(String))].slice(-1000);
  }
  return out;
}
