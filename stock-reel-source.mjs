/**
 * stock-reel-source.mjs — Material para reels SIN avatar (cuentas de marca).
 * ─────────────────────────────────────────────────────────────
 * Busca un video vertical de stock (Pexels/Pixabay) del nicho de la cuenta, que la Fábrica usa como fondo
 * del reel (gancho + láminas del guion encima). No repite clips ya usados por la cuenta.
 */
import { searchStock, pixabayKey, pexelsKey } from './karen-agency-vercel/api/_shared/pixabay.mjs';
import { sanitizeStockQuery, isRelevantStockItem } from './stock-curator.mjs';

export const STOCK_REEL_GROUP = { id: 'folder_stock_fabrica', name: 'Stock Fábrica' };

const VIDEO_QUERIES = [
  [/trading|forex|crypto|cripto|bolsa|invers/, ['stock market screen', 'trader desk night', 'city financial district', 'laptop charts close up']],
  [/finanz|dinero|econom|contab/, ['counting money hands', 'office desk planning', 'modern city timelapse', 'notebook coffee planning']],
  [/psicol|terap|bienestar|mindset|vida|habit/, ['calm morning routine', 'walking in nature', 'woman journaling', 'sunrise window light']],
  [/estet|skincare|beauty|spa|cosmet/, ['skincare routine close up', 'spa relaxing', 'cream texture close up', 'woman face care']],
  [/marketing|ventas|agencia|redes|emprend|negoc/, ['person working laptop', 'creative team office', 'phone social media scrolling', 'small business owner']]
];

export function videoQueriesForNiche(niche = '') {
  const n = String(niche || '').toLowerCase();
  for (const [re, qs] of VIDEO_QUERIES) if (re.test(n)) return qs;
  return ['person working laptop', 'city lifestyle walking', 'coffee morning routine', 'creative workspace'];
}

/** Clips de stock ya usados por la cuenta. */
export function usedStockReelIds(client = {}) {
  const ids = new Set(client.autoContentConfig?.stockReelIds || []);
  for (const u of client.uploads || []) if (u?.groupId === STOCK_REEL_GROUP.id && u.stockId) ids.add(String(u.stockId));
  return ids;
}

/**
 * Devuelve { buffer, stockId, filename, durationSec, source } o { error }.
 * Prefiere clips verticales de 6 a 40 s y livianos (urlLight) para que la Fábrica los cargue rápido.
 */
export async function fetchStockReelClip(client = {}, { topic = '', env = process.env, searchStockFn = searchStock, fetchImpl = fetch } = {}) {
  const key = pixabayKey(env);
  const pexels = pexelsKey(env);
  if (!key && !pexels) return { error: 'Faltan claves de Pexels/Pixabay para buscar videos.' };
  const niche = String(client.niche || client.aiContentBrief || client.businessName || '');
  const used = usedStockReelIds(client);
  // Primero el TEMA del reel (en español), después consultas del nicho: el material tiene que ser relacionado
  const topicQ = String(topic || '').replace(/[«»"“”¿?¡!.,:;()]/g, ' ').split(/\s+/).filter(w => w.length > 3).slice(0, 4).join(' ');
  const queries = [
    ...(topicQ ? [{ q: topicQ, lang: 'es' }] : []),
    ...[...videoQueriesForNiche(niche)].sort(() => Math.random() - 0.5).map(q => ({ q, lang: 'en' }))
  ];
  for (const { q: raw, lang } of queries) {
    let res;
    try {
      res = await searchStockFn({ q: sanitizeStockQuery(raw, niche), kind: 'video', orientation: 'vertical', lang, page: 1 + Math.floor(Math.random() * 2), key, pexels });
    } catch { continue; }
    if (!res?.ok || !Array.isArray(res.items)) continue;
    const candidates = res.items.filter(it => {
      if (!it?.url || it.id == null || used.has(String(it.id))) return false;
      const d = Number(it.duration) || 0;
      if (d && (d < 6 || d > 40)) return false;
      if (it.width && it.height && Number(it.width) > Number(it.height)) return false; // solo vertical
      return isRelevantStockItem(it, niche); // nada fuera de tema (mismo filtro que las historias)
    });
    for (const it of candidates.slice(0, 3)) {
      try {
        const resp = await fetchImpl(it.urlLight || it.url, { signal: AbortSignal.timeout(45_000) });
        if (!resp.ok) continue;
        const buffer = Buffer.from(await resp.arrayBuffer());
        if (buffer.length < 50_000 || buffer.length > 60_000_000) continue;
        const stockId = String(it.id);
        return { buffer, stockId, filename: `stock-${stockId.replace(/[^a-z0-9-]/gi, '')}.mp4`, durationSec: Number(it.duration) || null, source: it.source || (stockId.startsWith('pexels-') ? 'pexels' : 'pixabay') };
      } catch { continue; }
    }
  }
  return { error: 'No encontré un video vertical de stock nuevo para el nicho.' };
}
