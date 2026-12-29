/**
 * stock-curator.mjs — Agente IA Curador de Videos/Fotos de Stock (Pixabay + Pexels)
 * con memoria persistente anti-repetición por cliente/rubro.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { callFreeLlmApi } from './llm-router.mjs';
import { filterStockCandidatesWithDecision } from './gemini-decisions.mjs';
import { generateCloudflareImage } from './cloudflare-image-studio.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { searchStock, pixabayKey, pexelsKey } from './karen-agency-vercel/api/_shared/pixabay.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent'))
  ? ROOT_CANDIDATE
  : (fs.existsSync(path.join(process.cwd(), '.agent')) ? process.cwd() : __dirname);

export const DEFAULT_STOCK_HISTORY_PATH = path.join(PROJECT_ROOT, '.agent', 'stock-history.json');
const MAX_IDS_PER_SCOPE = 400;
const JUNK_TAGS_RE = /\b(logo|icon|emoji|animation|cartoon|3d|render|green screen|chroma|watermark|subscribe|like button|thumbs?\s*up|facebook|instagram|youtube|tiktok|social media icon|intro template|outro|lower third|source code|programming|coding|javascript|python|html|css|unity|software code|matrix|hacker)\b/i;
const FINANCE_NICHE_RE = /(trading|finanz|dinero|crypto|cripto|bolsa|invers|forex|econom|marketing|negoc|emprend|inmobili|\btech\b|\bsoftware\b|\bia\b|productiv|servicios|legal|contab)/i;
const TRADING_STRICT_RE = /(trading|forex|crypto|cripto|bolsa|nasdaq|wall street|fondeo|propfirm|invers|finanz|dinero|econom)/i;
const NATURE_HEALTH_FOOD_RE = /(salud|health|medic|doctor|clinic|psicol|therap|estet|beauty|skin|spa|mascot|pet|dog|cat|gastro|cocina|comida|restaur|turismo|travel|viaj|fitness|gym|evento|boda|wedding|decor|hogar|jardin|flor)/i;
const FINANCE_BIZ_BLOCK_RE = /\b(flame|flames|wick|wax|candlelight|burning|campfire|birthday|cake|flower|flowers|floral|bouquet|animal|dog|cat|horse|bird|fish|insect|wedding|bride|baby|kitchen|cooking|fruit|vegetable|waterfall|yoga|beach|ocean|sea|island|mountain|forest|hiking|trail|dirt road|highway|suspension bridge|bridge|hospital|doctor|surgery|candle holder|scented candle|tea light|shirtless|bare chest|towel|mirror|naked|nsfw|bikini|lingerie|nigeria|africa|street market|vendor|headscarf|market stall|traditional|back of head)\b/i;
const TRADING_POSITIVE_RE = /\b(stock market|stock chart|stock exchange|stocks|candlestick|trading|forex|crypto|cryptocurrency|bitcoin|btc|eth|finance|financial|money|dollar|dollars|cash|currency|economy|economic|investor|investment|wall street|nasdaq|bank|banking|analytics|graph|graphs|chart|charts|portfolio|ticker|broker)\b/i;
const ESTETICA_STRICT_RE = /(estet|beauty|skincare|skin care|facial|cosmet|spa|manicur|nail|maquill|makeup|peluquer|hair|cejas|pesta|depilac|dermat|karenisilva)/i;
const ESTETICA_BLOCK_RE = /\b(trading|forex|crypto|bitcoin|stock market|candlestick|wall street|nasdaq|cash|dollar|dollars|bank|casino|gambling|construction|excavator|mechanic|truck|highway|bridge|factory|industrial|warehouse|coding|programming|source code|hacker|weapon|gun|army|soldier|war|violence|blood|surgery|dentist|dog|cat|horse|cow|pig|fish|football|soccer|basketball|boxing|gym|barbell|shirtless|nigeria|africa|street market|vendor|burger|pizza|bbq|steak|beer|alcohol|cigarette|smoking)\b/i;
const ESTETICA_POSITIVE_RE = /\b(skincare|skin care|skin|facial|face|serum|cream|lotion|moisturizer|beauty|salon|spa|massage|manicure|pedicure|nail|nails|makeup|cosmetic|cosmetics|lipstick|eyebrow|eyelash|eyelashes|perfume|hair|haircut|hairstyle|shampoo|glow|glowing|aesthetic|wellness|mirror|bathroom|bath|robe|towel|woman|self care|selfcare|mask|sheet mask|dermatology|botox|clinic|treatment)\b/i;
const MARKETING_STRICT_RE = /(marketing|publicidad|ventas|agencia|social media|redes|contenido|branding|ks-disenos)/i;
const MARKETING_POSITIVE_RE = /\b(marketing|digital|laptop|computer|office|workspace|desk|team|meeting|strategy|analytics|chart|graph|dashboard|social media|smartphone|phone|content|creator|camera|filming|studio|creative|design|brand|branding|advertising|business|entrepreneur|notebook|planning|presentation|writing)\b/i;
const WORKSPACE_RE = /\b(laptop|computer|monitor|office|workspace|desk|calculator|notebook|screen)\b/i;
const BIZ_CONTEXT_RE = /\b(business|work|data|market|chart|finance|money|trade|analysis|trading|plan|strategy|economy|investing|growth|report)\b/i;

export function isRelevantStockItem(it, niche = '') {
  if (!it?.url || it.id == null) return false;
  const tags = String(it.tags || '').toLowerCase();
  if (!tags) return true; // si el proveedor no trajo tags, no bloquear a ciegas
  if (JUNK_TAGS_RE.test(tags)) return false;
  const n = String(niche || '');
  const strictBiz = FINANCE_NICHE_RE.test(n) && !NATURE_HEALTH_FOOD_RE.test(n);
  if (strictBiz && FINANCE_BIZ_BLOCK_RE.test(tags)) return false;
  if (TRADING_STRICT_RE.test(n) && !NATURE_HEALTH_FOOD_RE.test(n)) {
    // Exigir ancla real de finanzas/trading o escritorio con contexto de negocio (nunca "trader" callejero ni hombre sin remera)
    const hasFinanceAnchor = TRADING_POSITIVE_RE.test(tags);
    const hasDeskContext = WORKSPACE_RE.test(tags) && BIZ_CONTEXT_RE.test(tags);
    if (!hasFinanceAnchor && !hasDeskContext) return false;
  }
  if (ESTETICA_STRICT_RE.test(n)) {
    if (ESTETICA_BLOCK_RE.test(tags)) return false;
    if (!ESTETICA_POSITIVE_RE.test(tags)) return false;
  } else if (MARKETING_STRICT_RE.test(n) && !NATURE_HEALTH_FOOD_RE.test(n)) {
    if (!MARKETING_POSITIVE_RE.test(tags)) return false;
  }
  return true;
}

const CORE_FALLBACK_QUERIES = {
  trading: ['stock market chart', 'candlestick chart monitor', 'financial analysis desk', 'forex trading screen'],
  finanzas: ['financial chart laptop', 'stock market screen', 'business finance desk', 'money analytics monitor'],
  marketing: ['digital marketing laptop', 'social media strategy desk', 'analytics dashboard screen', 'content creator studio'],
  estetica: ['skincare facial serum', 'beauty salon facial treatment', 'luxury spa wellness', 'cosmetic bottles aesthetic'],
  default: ['business laptop workspace', 'modern office analysis']
};

function coreFallbacksFor(niche = '') {
  const n = String(niche || '').toLowerCase();
  if (/trading|forex|crypto|cripto|fondeo|bolsa/.test(n)) return CORE_FALLBACK_QUERIES.trading;
  if (/finanz|dinero|invers|econom/.test(n)) return CORE_FALLBACK_QUERIES.finanzas;
  if (ESTETICA_STRICT_RE.test(n)) return CORE_FALLBACK_QUERIES.estetica;
  if (/marketing|ventas|redes|agencia/.test(n)) return CORE_FALLBACK_QUERIES.marketing;
  return CORE_FALLBACK_QUERIES.default;
}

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
  const byId = new Map();
  for (const it of (Array.isArray(items) ? items : [])) {
    if (!it?.url || it.id == null) continue;
    const idStr = String(it.id);
    if (byId.has(idStr)) continue;
    if (excludedSet.has(idStr)) continue;
    if (kind === 'video' && Number(it.duration) < 3) continue;
    if (!isRelevantStockItem(it, niche)) continue;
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

async function planVisualQueryWithAi({ phrase, niche, fallbackQuery, fetchImpl, apiKey }) {
  const cleanPhrase = String(phrase || '').trim();
  if (cleanPhrase.length < 10) return '';
  const systemPrompt = buildTrainedSystemPrompt('stock_curator', {
    niche,
    extraRules: `Tu trabajo es traducir UNA frase de guion a UNA búsqueda visual concreta de 2 a 4 palabras en inglés para video B-roll real (vertical).
Reglas estrictas:
- Mostrá una escena física literal que represente la idea EXACTA de la frase dentro del rubro (no metáforas abstractas ni clichés).
- PROHIBIDO usar clichés genéricos ("city skyline sunset", "happy business people", "luxury sports car", "yacht", "office desk", "modern office", "abstract background") salvo que la frase hable LITERALMENTE de eso.
- En trading/finanzas: "vela" = candlestick chart; nunca vela de fuego.
Devolvé SOLO JSON válido: {"query":"2 a 4 palabras en inglés"}`
  });
  const userPrompt = [
    `Rubro: ${String(niche || 'general').slice(0, 60)}`,
    `Frase exacta que se dice en esta escena: "${cleanPhrase.slice(0, 260)}"`,
    fallbackQuery ? `Idea previa (mejorala si es genérica): "${String(fallbackQuery).slice(0, 80)}"` : ''
  ].filter(Boolean).join('\n');
  const res = await callFreeLlmApi({
    systemPrompt,
    userPrompt,
    profile: 'visual_curator',
    json: true,
    temperature: 0.35,
    maxTokens: 120,
    timeoutMs: 10_000,
    fetchImpl,
    apiKey
  });
  const q = String(res?.json?.query || '').trim().replace(/[^a-zA-Z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = q.split(' ').filter(Boolean);
  if (words.length < 2 || words.length > 5) return '';
  return sanitizeStockQuery(words.slice(0, 4).join(' '), niche);
}

async function askAiCurator({ candidates, query, phrase, niche, need, fetchImpl, apiKey }) {
  // 1) Primera pasada ultrarrápida con API de Decisiones (0 tokens de salida, ~150 ms)
  const decided = await filterStockCandidatesWithDecision({
    candidates,
    query,
    phrase,
    niche,
    need,
    fetchImpl,
    apiKey
  }).catch(() => null);
  if (decided && Array.isArray(decided.picked) && decided.picked.length > 0) {
    return {
      picked: decided.picked,
      rejectedReason: decided.rejectedCount > 0 ? `${decided.rejectedCount} descartados por el clasificador visual` : '',
      betterQuery: '',
      model: decided.engine
    };
  }

  const compact = candidates.slice(0, 24).map(it => ({
    id: String(it.id),
    source: it.source || 'pixabay',
    tags: String(it.tags || '').slice(0, 120),
    duration: Number(it.duration) || 0,
    vertical: isVertical(it)
  }));
  const systemPrompt = buildTrainedSystemPrompt('stock_curator', {
    niche,
    extraRules: `Evitá cualquier escena fuera de tema, confusa o con doble sentido literal (ej: en trading/finanzas, "candle" = gráfico financiero candlestick, NUNCA vela de fuego ni cera; "bull/bear" = bolsa, NUNCA animal real; "stock" = mercado financiero, NUNCA cocina ni almacén).\nDevolvé SOLO JSON válido:\n{"picked":["id1","id2"],"rejectedReason":"motivo corto si descartaste varios","betterQuery":"2 a 4 palabras concretas en inglés sin ambigüedad si casi ninguno encaja, o cadena vacía"}`
  });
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
    profile: 'visual_curator',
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
  planQuery = false,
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
  const startPage = 1 + ((usedList.length + Math.floor(Math.random() * 4)) % 3);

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
  if (planQuery && String(phrase || '').trim().length >= 10) {
    const aiPlanned = await planVisualQueryWithAi({ phrase, niche, fallbackQuery: queryUsed, fetchImpl, apiKey }).catch(() => '');
    if (aiPlanned) queryUsed = aiPlanned;
  }
  await fetchPages(queryUsed, startPage === 1 ? [1, 2] : [startPage, 1]);

  let candidates = filterCandidates(rawItems, { kind, excludedSet: fullExclude, niche });
  // Si la búsqueda planeada no trajo videos relevantes del rubro, intentar consultas seguras del rubro
  if (candidates.length < targetNeed) {
    for (const fbQ of coreFallbacksFor(niche)) {
      if (fbQ.toLowerCase() === queryUsed.toLowerCase()) continue;
      await fetchPages(fbQ, [1]);
      candidates = filterCandidates(rawItems, { kind, excludedSet: fullExclude, niche });
      if (candidates.length >= targetNeed * 2) break;
    }
  }
  let curatedByAi = false;
  let aiModel = '';
  let pickedItems = [];
  let generatedFallbackItem = null;

  if (candidates.length > 0) {
    const ai = await askAiCurator({ candidates, query: queryUsed, phrase, niche, need: targetNeed, fetchImpl, apiKey });
    if (ai) {
      curatedByAi = true;
      aiModel = ai.model;
      const map = new Map(candidates.map(it => [String(it.id), it]));
      for (const id of ai.picked) {
        const item = map.get(id);
        if (item && isRelevantStockItem(item, niche) && !pickedItems.some(x => String(x.id) === id)) {
          pickedItems.push(item);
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
              const eItem = emap.get(id);
              if (eItem && isRelevantStockItem(eItem, niche) && !pickedItems.some(x => String(x.id) === id)) {
                pickedItems.push(eItem);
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

  // Si no hubo coincidencia real en el stock, generar escena editorial a medida gratis con Cloudflare
  if (
    pickedItems.length === 0 &&
    fetchImpl === fetch &&
    process.env.CLOUDFLARE_ACCOUNT_ID &&
    process.env.CLOUDFLARE_API_TOKEN &&
    String(process.env.DISABLE_CLOUDFLARE_STOCK_FALLBACK || '') !== '1' &&
    (String(phrase || '').trim().length >= 8 || queryUsed.length >= 4)
  ) {
    const cfOut = await generateCloudflareImage({
      prompt: String(phrase || queryUsed).trim(),
      niche: niche || 'general',
      format: 'story',
      model: 'auto',
      clientId: clientId || 'reels',
      purpose: 'reel-escena'
    }).catch(() => null);
    if (cfOut?.ok && cfOut.item?.url) {
      generatedFallbackItem = {
        id: `cf-${cfOut.item.id}`,
        source: `cloudflare-${cfOut.item.model}`,
        kind: 'photo',
        url: cfOut.item.url,
        thumb: cfOut.item.url,
        width: cfOut.item.width,
        height: cfOut.item.height,
        tags: `${niche} ${queryUsed} editorial`,
        generatedByCloudflare: true
      };
      pickedItems.push(generatedFallbackItem);
      curatedByAi = true;
      aiModel = `cloudflare/${cfOut.item.model}`;
    }
  }

  // Si la IA dejó huecos tras descartar candidatos fuera de tema, completar con candidatos ya filtrados y relevantes
  if (pickedItems.length < targetNeed) {
    for (const it of candidates) {
      if (isRelevantStockItem(it, niche) && !pickedItems.some(x => String(x.id) === String(it.id))) pickedItems.push(it);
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
