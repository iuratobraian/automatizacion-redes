/**
 * stock-curator.mjs — Agente IA Curador de Videos/Fotos de Stock (Pixabay + Pexels)
 * con memoria persistente anti-repetición por cliente/rubro.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { callFreeLlmApi } from './llm-router.mjs';
import { searchStock, pixabayKey, pexelsKey } from './karen-agency-vercel/api/_shared/pixabay.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent'))
  ? ROOT_CANDIDATE
  : (fs.existsSync(path.join(process.cwd(), '.agent')) ? process.cwd() : __dirname);

export const DEFAULT_STOCK_HISTORY_PATH = path.join(PROJECT_ROOT, '.agent', 'stock-history.json');
const MAX_IDS_PER_SCOPE = 400;
const JUNK_TAGS_RE = /\b(logo|icon|emoji|animation|cartoon|3d|render|green screen|chroma|watermark|subscribe|like button|intro template|outro|lower third)\b/i;
const FINANCE_NICHE_RE = /(trading|finanz|dinero|crypto|cripto|bolsa|invers|forex|econom|marketing|negoc|emprend|inmobili|\btech\b|\bsoftware\b|\bia\b|productiv|servicios|legal|contab)/i;
const NATURE_HEALTH_FOOD_RE = /(salud|health|medic|doctor|clinic|psicol|therap|estet|beauty|skin|spa|mascot|pet|dog|cat|gastro|cocina|comida|restaur|turismo|travel|viaj|fitness|gym|evento|boda|wedding|decor|hogar|jardin|flor)/i;
const FINANCE_BIZ_BLOCK_RE = /\b(flame|flames|wick|wax|candlelight|burning|campfire|birthday|cake|flower|flowers|floral|bouquet|animal|dog|cat|horse|bird|fish|insect|wedding|bride|baby|kitchen|cooking|fruit|vegetable|waterfall|yoga|beach|hospital|doctor|surgery|candle holder|scented candle|tea light)\b/i;

export function sanitizeStockQuery(query = '', niche = '') {
  let q = String(query || '').trim();
  if (!q) return q;
  if (FINANCE_NICHE_RE.test(String(niche || ''))) {
    // "candle" en trading significa vela de gráfico japonés, nunca vela de fuego
    if (/\bcandles?\b/i.test(q) && !/\bcandlestick\b/i.test(q)) {
      q = q.replace(/\bcandles?\b/gi, 'candlestick chart');
    }
    if (/\b(bull|bear)\b/i.test(q) && !/\b(market|stock|trading|chart)\b/i.test(q)) {
      q = `${q} stock market`;
    }
  }
  return q.replace(/\s+/g, ' ').trim().slice(0, 100);
}

const fileLocks = new Map();

function withFileLock(filePath, fn) {
  const prev = fileLocks.get(filePath) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  fileLocks.set(filePath, next);
  next.finally(() => {
    if (fileLocks.get(filePath) === next) fileLocks.delete(filePath);
  });
  return next;
}

function normalizeScope(scopeKey = '') {
  const clean = String(scopeKey || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return clean || 'global';
}

function readHistory(filePath = DEFAULT_STOCK_HISTORY_PATH) {
  try {
    if (!fs.existsSync(filePath)) return {};
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

export function getUsedStockIds(scopeKey = 'global', { filePath = DEFAULT_STOCK_HISTORY_PATH } = {}) {
  const history = readHistory(filePath);
  const entry = history[normalizeScope(scopeKey)];
  return Array.isArray(entry?.usedIds) ? entry.usedIds.map(String) : [];
}

export function markStockIdsUsed(scopeKey = 'global', ids = [], { filePath = DEFAULT_STOCK_HISTORY_PATH } = {}) {
  const list = (Array.isArray(ids) ? ids : []).map(String).filter(Boolean);
  if (!list.length) return [];
  const key = normalizeScope(scopeKey);
  const history = readHistory(filePath);
  const prev = Array.isArray(history[key]?.usedIds) ? history[key].usedIds.map(String) : [];
  // Mantener los más recientes al final para poder reciclar los más viejos si se agota el banco
  const seen = new Set(list);
  const merged = [...prev.filter(id => !seen.has(id)), ...list].slice(-MAX_IDS_PER_SCOPE);
  history[key] = { usedIds: merged, updatedAt: new Date().toISOString() };
  try {
    writeAtomic(filePath, history);
  } catch {}
  return merged;
}

function isVertical(it) {
  return Number(it?.height) > Number(it?.width);
}

function qualityScore(it) {
  const v = isVertical(it) ? 1000 : 0;
  const minSide = Math.min(Number(it?.width) || 0, Number(it?.height) || 0);
  const hd = minSide >= 720 ? 200 : (minSide >= 480 ? 100 : 0);
  const dur = it?.kind === 'video'
    ? (Number(it.duration) >= 5 && Number(it.duration) <= 30 ? 80 : 20)
    : 50;
  return v + hd + dur;
}

function filterCandidates(items, { kind, excludedSet, allowRecycled = false, usedOrder = [], niche = '' }) {
  const strictBiz = FINANCE_NICHE_RE.test(String(niche || '')) && !NATURE_HEALTH_FOOD_RE.test(String(niche || ''));
  const byId = new Map();
  for (const it of (Array.isArray(items) ? items : [])) {
    if (!it?.url || it.id == null) continue;
    const idStr = String(it.id);
    if (byId.has(idStr)) continue;
    if (excludedSet.has(idStr)) continue;
    if (kind === 'video' && Number(it.duration) < 3) continue;
    const tags = String(it.tags || '');
    if (tags && JUNK_TAGS_RE.test(tags)) continue;
    if (strictBiz && tags && FINANCE_BIZ_BLOCK_RE.test(tags)) continue;
    byId.set(idStr, it);
  }
  const out = [...byId.values()];
  if (allowRecycled && usedOrder.length) {
    const age = new Map(usedOrder.map((id, idx) => [String(id), idx]));
    out.sort((a, b) => {
      const aa = age.has(String(a.id)) ? age.get(String(a.id)) : -1;
      const ab = age.has(String(b.id)) ? age.get(String(b.id)) : -1;
      if (aa !== ab) return aa - ab; // no usados (-1) primero, luego los más antiguos
      return qualityScore(b) - qualityScore(a);
    });
  } else {
    out.sort((a, b) => qualityScore(b) - qualityScore(a));
  }
  return out;
}

async function askAiCurator({ candidates, query, phrase, niche, need, fetchImpl, apiKey }) {
  const compact = candidates.slice(0, 24).map(it => ({
    id: String(it.id),
    source: it.source || 'pixabay',
    tags: String(it.tags || '').slice(0, 120),
    duration: Number(it.duration) || 0,
    vertical: isVertical(it)
  }));
  const systemPrompt = `Sos el curador visual de una fábrica de Reels verticales. Tu trabajo es elegir SOLO videos/fotos que coincidan DE VERDAD con la frase y el rubro del reel, evitando cualquier escena fuera de tema, confusa o con doble sentido literal (ej: en trading/finanzas, "candle" = gráfico financiero candlestick, NUNCA vela de fuego ni cera; "bull/bear" = bolsa, NUNCA animal real; "stock" = mercado financiero, NUNCA cocina ni almacén).
Devolvé SOLO JSON válido:
{"picked":["id1","id2"],"rejectedReason":"motivo corto si descartaste varios","betterQuery":"2 a 4 palabras concretas en inglés sin ambigüedad si casi ninguno encaja, o cadena vacía"}`;
  const userPrompt = [
    `Rubro: ${String(niche || 'general').slice(0, 60)}`,
    `Búsqueda actual: "${String(query || '').slice(0, 100)}"`,
    phrase ? `Frase del guion que acompaña este video: "${String(phrase).slice(0, 240)}"` : '',
    `Necesito elegir hasta ${need} ID(s) exactos (priorizá vertical:true y coincidencia visual real con el rubro y la frase).`,
    `Candidatos:\n${JSON.stringify(compact)}`
  ].filter(Boolean).join('\n');

  const res = await callFreeLlmApi({
    systemPrompt,
    userPrompt,
    profile: 'fast',
    json: true,
    temperature: 0.25,
    maxTokens: 420,
    timeoutMs: 18_000,
    fetchImpl,
    apiKey
  });
  if (!res?.json) return null;
  return {
    picked: Array.isArray(res.json.picked) ? res.json.picked.map(String) : [],
    rejectedReason: String(res.json.rejectedReason || '').slice(0, 180),
    betterQuery: String(res.json.betterQuery || '').trim().slice(0, 60),
    model: res.model || ''
  };
}

export async function curateStockMedia({
  query = '',
  phrase = '',
  niche = '',
  clientId = '',
  kind = 'video',
  need = 3,
  excludeIds = [],
  provider = 'all',
  searchFn,
  fetchImpl = fetch,
  apiKey,
  historyPath = DEFAULT_STOCK_HISTORY_PATH
} = {}) {
  const cleanQuery = String(query || '').trim();
  const targetNeed = Math.max(1, Math.min(12, Number(need) || 3));
  const scopeKey = clientId || niche || 'global';
  const lockKey = `${path.resolve(historyPath)}::${normalizeScope(scopeKey)}`;
  return withFileLock(lockKey, async () => {
  const usedList = getUsedStockIds(scopeKey, { filePath: historyPath });
  const callerExclude = new Set((Array.isArray(excludeIds) ? excludeIds : []).map(String));
  const fullExclude = new Set([...callerExclude, ...usedList]);

  const doSearch = searchFn || ((opts) => searchStock({ ...opts, key: pixabayKey(), pexels: pexelsKey() }));
  const langOf = (q) => (/[ñáéíóú]/i.test(q) ? 'es' : 'en');
  const startPage = 1 + ((usedList.length + Math.floor(Math.random() * 2)) % 3);

  const rawItems = [];
  const fetchPages = async (q, pages) => {
    for (const page of pages) {
      try {
        const res = await doSearch({ q, kind, page, orientation: 'vertical', lang: langOf(q), provider });
        if (res?.ok && Array.isArray(res.items)) rawItems.push(...res.items);
      } catch {}
    }
  };

  let queryUsed = sanitizeStockQuery(cleanQuery || String(niche || 'business').trim(), niche);
  await fetchPages(queryUsed, startPage === 1 ? [1, 2] : [startPage, 1]);

  let candidates = filterCandidates(rawItems, { kind, excludedSet: fullExclude, niche });
  let curatedByAi = false;
  let aiModel = '';
  let pickedItems = [];

  if (candidates.length > 0) {
    const ai = await askAiCurator({ candidates, query: queryUsed, phrase, niche, need: targetNeed, fetchImpl, apiKey });
    if (ai) {
      curatedByAi = true;
      aiModel = ai.model;
      const map = new Map(candidates.map(it => [String(it.id), it]));
      for (const id of ai.picked) {
        if (map.has(id) && !pickedItems.some(x => String(x.id) === id)) {
          pickedItems.push(map.get(id));
        }
        if (pickedItems.length >= targetNeed) break;
      }
      // Si el curador IA rechazó casi todo y propuso una mejor búsqueda, hacemos 1 búsqueda extra
      const nextQuery = sanitizeStockQuery(ai.betterQuery, niche);
      if (pickedItems.length < targetNeed && nextQuery && nextQuery.toLowerCase() !== queryUsed.toLowerCase()) {
        queryUsed = nextQuery;
        const extraRaw = [];
        try {
          const extraRes = await doSearch({ q: nextQuery, kind, page: 1, orientation: 'vertical', lang: langOf(nextQuery), provider });
          if (extraRes?.ok && Array.isArray(extraRes.items)) extraRaw.push(...extraRes.items);
        } catch {}
        const extraCandidates = filterCandidates(extraRaw, {
          kind,
          excludedSet: new Set([...fullExclude, ...pickedItems.map(x => String(x.id))]),
          niche
        });
        if (extraCandidates.length > 0) {
          candidates = [...extraCandidates, ...candidates];
          const ai2 = await askAiCurator({
            candidates: extraCandidates,
            query: nextQuery,
            phrase,
            niche,
            need: targetNeed - pickedItems.length,
            fetchImpl,
            apiKey
          });
          if (ai2?.picked?.length) {
            const emap = new Map(extraCandidates.map(it => [String(it.id), it]));
            for (const id of ai2.picked) {
              if (emap.has(id) && !pickedItems.some(x => String(x.id) === id)) {
                pickedItems.push(emap.get(id));
              }
              if (pickedItems.length >= targetNeed) break;
            }
          }
          // Solo rellenar con extraCandidates si la segunda pasada IA no respondió o no eligió ninguno
          if (!pickedItems.length && !ai2) {
            for (const it of extraCandidates) {
              if (!pickedItems.some(x => String(x.id) === String(it.id))) pickedItems.push(it);
              if (pickedItems.length >= targetNeed) break;
            }
          }
        }
      }
    }
  }

  // Fallback local ordenado por calidad si la IA no respondió o devolvió menos de lo pedido
  if (!curatedByAi && pickedItems.length < targetNeed) {
    for (const it of candidates) {
      if (!pickedItems.some(x => String(x.id) === String(it.id))) pickedItems.push(it);
      if (pickedItems.length >= targetNeed) break;
    }
  }

  // Último recurso: si se agotaron todos los videos frescos, reciclar los más viejos (respetando excludeIds de la ronda)
  if (pickedItems.length < targetNeed && rawItems.length > 0) {
    const recycled = filterCandidates(rawItems, {
      kind,
      excludedSet: new Set([...callerExclude, ...pickedItems.map(x => String(x.id))]),
      allowRecycled: true,
      usedOrder: usedList,
      niche
    });
    for (const it of recycled) {
      pickedItems.push(it);
      if (pickedItems.length >= targetNeed) break;
    }
  }

  if (pickedItems.length) {
    markStockIdsUsed(scopeKey, pickedItems.map(it => String(it.id)), { filePath: historyPath });
  }

  return {
    ok: true,
    items: pickedItems.slice(0, targetNeed),
    curatedByAi,
    model: aiModel,
    queryUsed,
    totalCandidates: candidates.length
  };
  });
}
