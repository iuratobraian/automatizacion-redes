/**
 * viral-hunter.mjs — Bot cazador de virales (sector 🔥 Virales del panel).
 * ─────────────────────────────────────────────────────────────
 * Una vez por día, por cada NICHO de los clientes activos, trae lo que se está viralizando en Instagram
 * (reels y publicaciones del feed) y lo deja ordenado por puntaje viral. NO usa IA para buscar
 * (cero tokens): solo la API oficial de Meta y yt-dlp. La IA (Gemini) arma las referencias de un nicho nuevo y
 * después las renueva 1 vez por semana (cuentas, hashtags y búsquedas) con lo que aprendió el bot.
 *
 * Fuentes:
 *  1. Cuentas de referencia del nicho (Business Discovery): sus últimas 25 publicaciones; es viral lo que
 *     supera varias veces la mediana de su propia cuenta ("outlier") o tiene mucha interacción por seguidor.
 *  2. Hashtags del nicho (top_media de la Graph API). Si la app de Meta no tiene permiso, se saltea.
 *  3. Palabras clave en YouTube Shorts (yt-dlp), como respaldo de reels con guion extraíble.
 *
 * "Entrenamiento" (aprende solo, sin IA): cada cuenta tiene un peso. Sube cuando trae virales o cuando el
 * usuario extrae/crea algo de ella; baja cuando no trae nada o el usuario oculta lo suyo. Las cuentas
 * mencionadas en virales (@usuario en el texto) entran como candidatas. Cada día se consultan las de más
 * peso (tope de llamadas), así se gasta poco y la búsqueda mejora con el uso.
 *
 * Estado en .agent/virales.json (solo la PC lo escribe).
 */
import fs from 'node:fs';
import path from 'node:path';
import { GRAPH_FB } from './meta-business-discovery.mjs';

export const MAX_ACCOUNTS_PER_RUN = 12;
export const MAX_HASHTAGS_PER_RUN = 3;       // Meta permite 30 hashtags distintos cada 7 días por cuenta
export const MAX_ITEMS_PER_NICHE = 60;
export const ITEM_TTL_DAYS = 10;
const MEDIA_FIELDS = 'id,caption,like_count,comments_count,media_product_type,media_type,permalink,timestamp,media_url,thumbnail_url';

// ───────────────────────── utilidades ─────────────────────────

export function nicheKey(niche = '') {
  return String(niche || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

const cleanHandle = h => String(h || '').trim().replace(/^@+/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').split(/[/?#\s]/)[0].toLowerCase();
const validHandle = h => /^[a-z0-9._]{2,30}$/.test(h);
const cleanTag = t => String(t || '').trim().replace(/^#+/, '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9_]/g, '').slice(0, 60);
const uniq = arr => [...new Set(arr.filter(Boolean))];

export function normalizeConfig(cfg = {}) {
  const list = (v, fn, max) => uniq((Array.isArray(v) ? v : String(v || '').split(/[,\n]/)).map(fn)).slice(0, max);
  return {
    accounts: list(cfg.accounts, cleanHandle, 60).filter(validHandle),
    hashtags: list(cfg.hashtags, cleanTag, 20).filter(t => t.length >= 2),
    keywords: list(cfg.keywords, k => String(k || '').trim().slice(0, 80), 10).filter(Boolean),
    youtube: cfg.youtube !== false
  };
}

function median(nums) {
  const arr = nums.filter(n => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!arr.length) return 0;
  const m = Math.floor(arr.length / 2);
  return arr.length % 2 ? arr[m] : (arr[m - 1] + arr[m]) / 2;
}

/** @menciones dentro de un texto (cuentas candidatas a referencia). */
export function mentionsIn(text = '') {
  return uniq([...String(text).matchAll(/(?:^|[^\w.])@([a-zA-Z0-9._]{2,30})/g)].map(m => cleanHandle(m[1]))).filter(validHandle);
}

// ───────────────────────── puntaje ─────────────────────────

/**
 * Convierte publicaciones de Instagram en candidatas con puntaje viral 0-100.
 * @param {Array} media  publicaciones de la Graph API
 * @param {{ username?: string, followers?: number, source: string, now?: number }} ctx
 */
export function scoreInstagramMedia(media = [], { username = '', followers = 0, source = 'cuenta', now = Date.now() } = {}) {
  const rows = (Array.isArray(media) ? media : []).filter(m => m && m.permalink).map(m => {
    const likes = Number(m.like_count) || 0;
    const comments = Number(m.comments_count) || 0;
    const ts = Date.parse(m.timestamp) || 0;
    const isReel = m.media_product_type === 'REELS' || m.media_type === 'VIDEO';
    return {
      id: `ig_${m.id || m.permalink}`,
      url: m.permalink,
      platform: 'instagram',
      kind: isReel ? 'reel' : (m.media_type === 'CAROUSEL_ALBUM' ? 'carrusel' : 'post'),
      account: username,
      followers: followers || null,
      caption: String(m.caption || '').slice(0, 1200),
      thumbnail: /^https:\/\//.test(m.thumbnail_url || '') ? m.thumbnail_url : (!isReel && /^https:\/\//.test(m.media_url || '') ? m.media_url : ''),
      likes, comments,
      interactions: likes + comments * 3, // un comentario vale más que un like
      publishedAt: ts ? new Date(ts).toISOString() : null,
      ageDays: ts ? Math.max(0.5, (now - ts) / 86_400_000) : null,
      source
    };
  });
  const med = median(rows.map(r => r.interactions));
  for (const r of rows) {
    r.outlier = med ? Number((r.interactions / med).toFixed(1)) : null;
    r.perFollower = followers ? Number(((r.likes + r.comments) / followers * 100).toFixed(2)) : null;
    const logInter = r.interactions ? Math.log10(r.interactions) : 0;                 // 10k → 4
    const out = Math.min(r.outlier || 0, 15);
    const perF = Math.min(r.perFollower || 0, 20);
    const fresh = r.ageDays == null ? 0 : r.ageDays <= 3 ? 10 : r.ageDays <= 7 ? 7 : r.ageDays <= 21 ? 3 : 0;
    r.viralScore = Math.round(Math.min(100, logInter * 9 + out * 2.2 + perF * 1.2 + fresh));
  }
  return rows;
}

/** Videos de yt-dlp (searchViralVideos) al mismo formato. */
export function fromYoutubeVideos(videos = [], keyword = '') {
  return (videos || []).filter(v => v?.url).map(v => ({
    id: `yt_${v.id || v.url}`,
    url: v.url,
    platform: v.platform || 'youtube',
    kind: 'reel',
    account: v.channel || '',
    followers: null,
    caption: String(v.title || '').slice(0, 600),
    thumbnail: v.thumbnail || '',
    likes: v.likes || 0, comments: v.comments || 0, views: v.views || 0,
    interactions: (v.likes || 0) + (v.comments || 0) * 3,
    publishedAt: v.uploadDate ? `${v.uploadDate}T12:00:00.000Z` : null,
    ageDays: null,
    outlier: v.outlier ?? null,
    perFollower: null,
    viralScore: Number(v.viralScore) || 0,
    source: `youtube:${keyword}`
  }));
}

/** ¿Es lo bastante viral para mostrarlo? */
export function isViral(item) {
  if (item.source?.startsWith('hashtag') || item.source?.startsWith('youtube')) return item.viralScore >= 35;
  return (item.outlier || 0) >= 2 || (item.perFollower || 0) >= 3 || item.viralScore >= 55;
}

// ───────────────────────── memoria / aprendizaje ─────────────────────────

export function emptyNiche(niche) {
  return { niche, key: nicheKey(niche), config: normalizeConfig({}), weights: {}, candidates: [], usedHashtags: [], items: [], hidden: [], lastRunAt: null, lastError: '', sources: {}, seeded: false, manual: { accounts: [], hashtags: [], keywords: [] }, dropped: [], refsRefreshedAt: null, refsLog: null };
}

/** Cuentas a consultar hoy: las de más peso + alguna candidata para probar (exploración). */
export function pickAccounts(entry, max = MAX_ACCOUNTS_PER_RUN) {
  const w = entry.weights || {};
  const base = [...entry.config.accounts].sort((a, b) => (w[b] ?? 1) - (w[a] ?? 1));
  const strong = base.filter(a => (w[a] ?? 1) > 0.15);
  const picked = strong.slice(0, Math.max(1, max - 2));
  const explore = (entry.candidates || []).filter(c => !picked.includes(c)).slice(0, max - picked.length);
  return [...picked, ...explore].slice(0, max);
}

/** Ajusta pesos tras una corrida: +por cada viral, −si no trajo nada. Promueve candidatas que rindieron. */
export function learnFromRun(entry, results) {
  entry.weights ||= {};
  for (const [account, stats] of Object.entries(results)) {
    const prev = entry.weights[account] ?? 1;
    const next = stats.error === 'no-profesional' ? 0
      : stats.virals > 0 ? Math.min(5, prev + 0.3 * stats.virals)
        : Math.max(0, prev * 0.8);
    entry.weights[account] = Number(next.toFixed(3));
    if (stats.virals > 0 && entry.candidates.includes(account) && !entry.config.accounts.includes(account)) {
      entry.config.accounts.push(account);
      entry.candidates = entry.candidates.filter(c => c !== account);
    }
    if (stats.error === 'no-profesional') entry.candidates = entry.candidates.filter(c => c !== account);
  }
}

/** Lo que hace el usuario entrena al bot: extraer/crear suma, ocultar resta. */
export function applyFeedback(entry, itemId, action) {
  const item = (entry.items || []).find(i => i.id === itemId);
  if (!item) return false;
  const delta = action === 'create' ? 0.8 : action === 'extract' ? 0.4 : action === 'hide' ? -0.5 : 0;
  if (item.account && entry.config.accounts.includes(item.account)) {
    entry.weights[item.account] = Number(Math.max(0, Math.min(5, (entry.weights[item.account] ?? 1) + delta)).toFixed(3));
  }
  item.feedback = action;
  if (action === 'hide') {
    entry.hidden = uniq([...(entry.hidden || []), itemId]).slice(-300);
    entry.items = entry.items.filter(i => i.id !== itemId);
  }
  return true;
}

/** Junta lo nuevo con lo anterior: sin repetidos, sin ocultos, sin viejos, mejores primero. */
export function mergeItems(prev = [], fresh = [], hidden = [], now = Date.now()) {
  const hid = new Set(hidden);
  const byId = new Map();
  for (const it of prev) byId.set(it.id, it);
  for (const it of fresh) {
    const old = byId.get(it.id);
    byId.set(it.id, { ...old, ...it, foundAt: old?.foundAt || new Date(now).toISOString(), feedback: old?.feedback, extracted: old?.extracted });
  }
  const limit = now - ITEM_TTL_DAYS * 86_400_000;
  return [...byId.values()]
    .filter(i => !hid.has(i.id) && Date.parse(i.foundAt || 0) >= limit)
    .sort((a, b) => (b.viralScore - a.viralScore) || String(b.publishedAt).localeCompare(String(a.publishedAt)))
    .slice(0, MAX_ITEMS_PER_NICHE);
}

// ───────────────────────── Meta Graph API ─────────────────────────

async function graph(pathOrUrl, params, fetchImpl) {
  const url = new URL(`${GRAPH_FB}/${pathOrUrl.replace(/^\/+/, '')}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const e = new Error(data.error?.error_user_msg || data.error?.message || `Meta respondió ${res.status}`);
    e.code = data.error?.code; e.subcode = data.error?.error_subcode;
    throw e;
  }
  return data;
}

const BASIC_MEDIA_FIELDS = 'id,caption,like_count,comments_count,media_product_type,media_type,permalink,timestamp';

export async function fetchAccountMedia({ igBusinessId, token, username, fetchImpl = fetch }) {
  const ask = fields => graph(igBusinessId, { fields: `business_discovery.username(${username}){username,followers_count,media.limit(25){${fields}}}`, access_token: token }, fetchImpl);
  try {
    // Si Meta no acepta los campos de imagen en esta cuenta, se repite sin ellos (mejor sin portada que sin datos)
    const d = await ask(MEDIA_FIELDS).catch(err => {
      if (err.code === 100 && /field|param/i.test(err.message)) return ask(BASIC_MEDIA_FIELDS);
      throw err;
    });
    const u = d.business_discovery;
    if (!u) return { error: 'no-existe', media: [] };
    return { followers: Number(u.followers_count) || 0, media: u.media?.data || [] };
  } catch (err) {
    if (err.code === 110 || err.subcode === 2207013 || /cannot be found|not.*business/i.test(err.message)) return { error: 'no-profesional', media: [] };
    throw err;
  }
}

export async function fetchHashtagTop({ igBusinessId, token, tag, fetchImpl = fetch }) {
  const s = await graph('ig_hashtag_search', { user_id: igBusinessId, q: tag, access_token: token }, fetchImpl);
  const id = s.data?.[0]?.id;
  if (!id) return [];
  const top = await graph(`${id}/top_media`, { user_id: igBusinessId, fields: 'id,caption,like_count,comments_count,media_type,permalink,timestamp,media_url', limit: 30, access_token: token }, fetchImpl);
  return top.data || [];
}

// ───────────────────────── semilla con IA (una sola vez por nicho) ─────────────────────────

export function seedPrompt(niche) {
  return `Sos analista de contenido de Instagram en Latinoamérica y España. Para el nicho "${niche}", devolvé referencias REALES y activas.
Respondé SOLO JSON: {"accounts": ["usuario1", "..."], "hashtags": ["tag1", "..."], "keywords": ["frase de búsqueda", "..."]}
- accounts: 15 cuentas PROFESIONALES de Instagram (creadores o marcas) del nicho que publiquen reels seguido, en español; solo el nombre de usuario sin @.
- hashtags: 6 hashtags del nicho con mucho movimiento, sin #.
- keywords: 4 búsquedas cortas en español para encontrar videos cortos virales del nicho.`;
}

export async function seedNiche(entry, { geminiJson, apiKey }) {
  if (entry.seeded || !geminiJson || !apiKey) return false;
  const { data } = await geminiJson({ apiKey, temperature: 0.3, maxOutputTokens: 1500, parts: [{ text: seedPrompt(entry.niche) }], timeoutMs: 60_000 });
  const merged = normalizeConfig({
    accounts: [...entry.config.accounts, ...(data?.accounts || [])],
    hashtags: [...entry.config.hashtags, ...(data?.hashtags || [])],
    keywords: [...entry.config.keywords, ...(data?.keywords || [])],
    youtube: entry.config.youtube
  });
  entry.config = merged;
  entry.seeded = true;
  entry.refsRefreshedAt = new Date().toISOString();
  return true;
}

// ───────────────────────── renovación semanal con IA ─────────────────────────
// Una vez por semana Gemini repasa las referencias del nicho con lo que aprendió el bot: conserva las cuentas que
// rinden, saca las que no traen nada y suma nuevas; renueva hashtags y búsquedas. Lo cargado a mano no se toca.

export const REFRESH_DAYS = 7;
export const MAX_ACCOUNTS = 40;

export function refreshDue(entry, now = Date.now()) {
  const last = Date.parse(entry?.refsRefreshedAt || '');
  return !Number.isFinite(last) || now - last >= REFRESH_DAYS * 86_400_000;
}

const manualOf = entry => ({ accounts: [], hashtags: [], keywords: [], ...(entry.manual || {}) });

export function refreshPrompt(entry) {
  const w = entry.weights || {};
  const good = entry.config.accounts.filter(a => (w[a] ?? 1) >= 1.3).sort((a, b) => w[b] - w[a]).slice(0, 12);
  const dead = uniq([...entry.config.accounts.filter(a => (w[a] ?? 1) <= 0.3), ...(entry.dropped || [])]).slice(-40);
  const hits = (entry.items || []).slice(0, 8).map(i => `- ${i.kind} de @${i.account || '?'}: ${String(i.caption || '').slice(0, 90).replace(/\s+/g, ' ')}`).join('\n');
  return `Sos analista de contenido de Instagram en Latinoamérica y España. Mantenés la lista de referencias del nicho "${entry.niche}" para un bot que busca contenido viral cada día.
Cuentas que MEJOR rinden (traen virales; parecidas a estas son las que sirven): ${good.join(', ') || '(todavía ninguna)'}
Cuentas que NO sirven (no son profesionales, no existen o no traen nada; no las repitas): ${dead.join(', ') || '(ninguna)'}
Cuentas actuales: ${entry.config.accounts.join(', ') || '(ninguna)'}
Hashtags actuales: ${entry.config.hashtags.join(', ') || '(ninguno)'}
Búsquedas actuales: ${entry.config.keywords.join(', ') || '(ninguna)'}
Virales recientes que encontró:
${hits || '(ninguno todavía)'}

Respondé SOLO JSON: {"accounts": ["..."], "drop": ["..."], "hashtags": ["..."], "keywords": ["..."]}
- accounts: hasta 12 cuentas NUEVAS (que no estén en las listas de arriba), PROFESIONALES, reales y activas, del nicho, que publiquen reels seguido, en español; solo el usuario sin @.
- drop: cuentas actuales que conviene sacar (ya no publican, se fueron de tema).
- hashtags: los 6 mejores hashtags del nicho para ESTA semana (podés repetir los que siguen sirviendo), sin #.
- keywords: 4 búsquedas cortas en español para encontrar videos cortos virales del nicho esta semana.`;
}

/** Aplica la respuesta de la IA. Devuelve { added, removed }. */
export function applyRefresh(entry, data = {}, now = Date.now()) {
  const manual = manualOf(entry);
  const w = entry.weights ||= {};
  const dropped = new Set(entry.dropped || []);
  const keep = a => manual.accounts.includes(a) || (w[a] ?? 1) >= 1.5;
  const aiDrop = new Set(normalizeConfig({ accounts: data.drop }).accounts);
  const removed = entry.config.accounts.filter(a => !keep(a) && ((w[a] ?? 1) <= 0.15 || aiDrop.has(a)));
  for (const a of removed) { dropped.add(a); delete w[a]; }
  let accounts = entry.config.accounts.filter(a => !removed.includes(a));
  const fresh = normalizeConfig({ accounts: data.accounts }).accounts.filter(a => !accounts.includes(a) && !dropped.has(a));
  const room = Math.max(0, MAX_ACCOUNTS - accounts.length);
  const added = fresh.slice(0, room);
  accounts = [...accounts, ...added];
  const next = normalizeConfig({
    accounts,
    hashtags: [...manual.hashtags, ...(Array.isArray(data.hashtags) && data.hashtags.length ? data.hashtags : entry.config.hashtags)],
    keywords: [...manual.keywords, ...(Array.isArray(data.keywords) && data.keywords.length ? data.keywords : entry.config.keywords)],
    youtube: entry.config.youtube
  });
  next.hashtags = next.hashtags.slice(0, 12);
  next.keywords = next.keywords.slice(0, 6);
  entry.config = next;
  entry.candidates = (entry.candidates || []).filter(c => !dropped.has(c) && !accounts.includes(c));
  entry.dropped = [...dropped].slice(-200);
  entry.seeded = true;
  entry.refsRefreshedAt = new Date(now).toISOString();
  entry.refsLog = { at: entry.refsRefreshedAt, added, removed };
  return { added, removed };
}

export async function refreshNicheRefs(entry, { geminiJson, apiKey, now = Date.now() }) {
  if (!geminiJson || !apiKey) return null;
  const { data } = await geminiJson({ apiKey, temperature: 0.4, maxOutputTokens: 2000, parts: [{ text: refreshPrompt(entry) }], timeoutMs: 60_000 });
  return applyRefresh(entry, data || {}, now);
}

// ───────────────────────── corrida ─────────────────────────

/**
 * Busca virales de un nicho y actualiza su entrada (muta `entry`).
 * deps: { discovery: {token, igBusinessId} | null, searchViralVideos?, geminiJson?, apiKey?, fetchImpl?, log? }
 */
export async function huntNiche(entry, deps = {}) {
  const { discovery, searchViralVideos, fetchImpl = fetch, log = () => {} } = deps;
  const now = deps.now || Date.now();
  const fresh = [];
  const sources = { cuentas: 0, hashtags: 0, youtube: 0, errores: [] };

  if (!entry.seeded && !entry.config.accounts.length && !entry.config.hashtags.length) {
    await seedNiche(entry, deps).catch(err => sources.errores.push(`semilla IA: ${err.message}`));
  } else if (deps.forceRefresh || refreshDue(entry, now)) {
    // Una vez por semana (o cuando el usuario lo pide) la IA renueva cuentas, hashtags y búsquedas
    await refreshNicheRefs(entry, { ...deps, now }).catch(err => sources.errores.push(`renovación IA: ${err.message}`));
  }

  if (discovery?.token && discovery?.igBusinessId) {
    const accounts = pickAccounts(entry);
    const perAccount = {};
    for (const username of accounts) {
      try {
        const r = await fetchAccountMedia({ igBusinessId: discovery.igBusinessId, token: discovery.token, username, fetchImpl });
        if (r.error) { perAccount[username] = { virals: 0, error: r.error }; continue; }
        const scored = scoreInstagramMedia(r.media, { username, followers: r.followers, source: 'cuenta', now });
        const virals = scored.filter(isViral);
        perAccount[username] = { virals: virals.length };
        fresh.push(...virals);
        sources.cuentas++;
        // Aprender: las cuentas que nombran los virales pasan a ser candidatas
        for (const v of virals) for (const m of mentionsIn(v.caption)) {
          if (m !== username && !entry.config.accounts.includes(m) && !entry.candidates.includes(m) && !(entry.dropped || []).includes(m)) entry.candidates.push(m);
        }
      } catch (err) {
        sources.errores.push(`@${username}: ${err.message}`);
        if (err.code === 190 || err.code === 4 || err.code === 17 || err.code === 32) break; // token vencido o límite de llamadas
      }
    }
    entry.candidates = entry.candidates.slice(-40);
    learnFromRun(entry, perAccount);

    // Hashtags: rotan para no pasar el límite de Meta (30 distintos por semana)
    const weekAgo = now - 7 * 86_400_000;
    entry.usedHashtags = (entry.usedHashtags || []).filter(u => Date.parse(u.at) >= weekAgo);
    const recent = new Set(entry.usedHashtags.map(u => u.tag));
    const tags = [...entry.config.hashtags].sort((a, b) => Number(recent.has(a)) - Number(recent.has(b))).slice(0, MAX_HASHTAGS_PER_RUN);
    if (entry.sources?.hashtagsBlocked !== true) {
      for (const tag of tags) {
        try {
          const media = await fetchHashtagTop({ igBusinessId: discovery.igBusinessId, token: discovery.token, tag, fetchImpl });
          if (!recent.has(tag)) entry.usedHashtags.push({ tag, at: new Date(now).toISOString() });
          fresh.push(...scoreInstagramMedia(media, { source: `hashtag:#${tag}`, now }).filter(isViral));
          sources.hashtags++;
        } catch (err) {
          // Sin "Instagram Public Content Access" la app no puede leer hashtags: se deja de intentar
          if (err.code === 10 || err.code === 200 || /permission|public content/i.test(err.message)) { sources.hashtagsBlocked = true; break; }
          sources.errores.push(`#${tag}: ${err.message}`);
        }
      }
    }
  } else {
    sources.errores.push('Falta conectar Meta (Business Discovery) en Prospectos: solo se buscó en YouTube Shorts.');
  }

  if (entry.config.youtube && typeof searchViralVideos === 'function') {
    const kws = entry.config.keywords.length ? entry.config.keywords : [entry.niche];
    for (const kw of kws.slice(0, 2)) {
      try {
        const r = await searchViralVideos({ query: kw, period: 'semana', shortsOnly: true, limit: 10, enrich: false });
        fresh.push(...fromYoutubeVideos(r.videos, kw).filter(isViral));
        sources.youtube++;
      } catch (err) { sources.errores.push(`YouTube "${kw}": ${err.message}`); }
    }
  }

  entry.items = mergeItems(entry.items, fresh, entry.hidden, now);
  entry.lastRunAt = new Date(now).toISOString();
  entry.sources = { ...sources, hashtagsBlocked: sources.hashtagsBlocked || entry.sources?.hashtagsBlocked || false };
  entry.lastError = sources.errores.slice(0, 5).join(' · ');
  log(`🔥 Virales "${entry.niche}": ${fresh.length} nuevos, ${entry.items.length} en la lista`);
  return entry;
}

// ───────────────────────── almacenamiento ─────────────────────────

export function createViralStore(filePath) {
  const read = () => {
    try { const s = JSON.parse(fs.readFileSync(filePath, 'utf8')); return s && typeof s.niches === 'object' ? s : { niches: {} }; }
    catch { return { niches: {} }; }
  };
  const write = state => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, filePath);
  };
  return {
    read,
    get(niche) {
      const key = nicheKey(niche);
      return key ? (read().niches[key] || emptyNiche(niche)) : null;
    },
    save(entry) {
      const state = read();
      state.niches[entry.key] = entry;
      write(state);
      return entry;
    },
    lastRunAt: () => read().lastDailyRunAt || null,
    markDaily(at = new Date().toISOString()) { const s = read(); s.lastDailyRunAt = at; write(s); }
  };
}

/** ¿Toca la corrida diaria? (una vez por día, desde las 7 de la mañana). */
export function dailyDue(lastRunAt, now = new Date()) {
  if (now.getHours() < 7) return false;
  if (!lastRunAt) return true;
  const last = new Date(lastRunAt);
  return last.toDateString() !== now.toDateString();
}
