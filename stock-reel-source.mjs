/**
 * stock-reel-source.mjs — Material para reels SIN avatar (cuentas de marca).
 * ─────────────────────────────────────────────────────────────
 * Busca un video vertical de stock (Pexels/Pixabay) del nicho de la cuenta, que la Fábrica usa como fondo
 * del reel (gancho + láminas del guion encima). No repite clips ya usados por la cuenta.
 */
import { searchStock, pixabayKey, pexelsKey } from './karen-agency-vercel/api/_shared/pixabay.mjs';
import { sanitizeStockQuery, isRelevantStockItem } from './stock-curator.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const run = promisify(execFile);

/** Recorte al centro de un clip horizontal a 1080×1920 (9:16) con ffmpeg. Devuelve el buffer vertical. */
export async function verticalizeClip(buffer, { ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg' } = {}) {
  const stamp = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const inp = path.join(os.tmpdir(), `ks-stock-h-${stamp}.mp4`);
  const out = path.join(os.tmpdir(), `ks-stock-v-${stamp}.mp4`);
  try {
    fs.writeFileSync(inp, buffer);
    await run(ffmpeg, ['-y', '-i', inp, '-t', '40', '-vf', 'crop=min(iw\\,trunc(ih*9/16/2)*2):ih,scale=1080:1920,setsar=1', '-c:v', 'libx264', '-preset', 'veryfast',
      '-crf', '23', '-an', '-movflags', '+faststart', out], { timeout: 180_000 });
    return fs.readFileSync(out);
  } finally {
    fs.rm(inp, { force: true }, () => {});
    fs.rm(out, { force: true }, () => {});
  }
}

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


const STOP = new Set(['with', 'from', 'that', 'this', 'para', 'como', 'cada', 'sobre', 'close', 'shot']);
/** El clip muestra lo buscado: alguna palabra de la búsqueda aparece en sus etiquetas o en la descripción de su página. */
export function matchesQuery(it = {}, query = '') {
  const words = String(query || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !STOP.has(w));
  if (!words.length) return true;
  const hay = `${it.tags || ''} ${String(it.pageUrl || '').split('/').filter(Boolean).pop() || ''}`.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[-_]/g, ' ');
  if (!hay.trim()) return false; // sin datos para comprobar: no se arriesga
  return words.some(w => hay.includes(w) || (w.length > 5 && hay.includes(w.slice(0, -1))));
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
export async function fetchStockReelClip(client = {}, { topic = '', env = process.env, searchStockFn = searchStock, fetchImpl = fetch, verticalizeFn = verticalizeClip } = {}) {
  const key = pixabayKey(env);
  const pexels = pexelsKey(env);
  if (!key && !pexels) return { error: 'Faltan claves de Pexels/Pixabay para buscar videos.' };
  const niche = String(client.niche || client.aiContentBrief || client.businessName || '');
  const used = usedStockReelIds(client);
  // Primero el TEMA del reel (en español), después consultas del nicho: el material tiene que ser relacionado
  const topicQ = String(topic || '').replace(/[«»"“”¿?¡!.,:;()]/g, ' ').split(/\s+/).filter(w => w.length > 3).slice(0, 4).join(' ');
  // Primero las búsquedas curadas del nicho (en inglés: es donde el stock tiene buenas etiquetas); el tema en
  // español va último. En los dos casos el clip tiene que mostrar lo buscado (matchesQuery).
  const queries = [
    ...[...videoQueriesForNiche(niche)].sort(() => Math.random() - 0.5).map(q => ({ q, lang: 'en' })),
    ...(topicQ ? [{ q: topicQ, lang: 'es' }] : [])
  ];
  // Las primeras páginas se agotan rápido (29-dic: Modo Vida frenó en 20 reels sin stock nuevo): cuanto más stock
  // usado, más hondo se busca, con azar para no repetir siempre el mismo orden
  const maxPage = Math.min(10, 2 + Math.floor(used.size / 10));
  // Pixabay no filtra videos por orientación: en nichos como trading casi todo viene horizontal (30-dic: TradeShare
  // sin reels). Los horizontales del tema quedan de reserva y, si no hay ningún vertical, se recortan a 9:16.
  const landscape = [];
  for (const { q: raw, lang } of queries) {
    const stockPage = 1 + Math.floor(Math.random() * maxPage);
    let res;
    try {
      res = await searchStockFn({ q: sanitizeStockQuery(raw, niche), kind: 'video', orientation: 'vertical', lang, page: stockPage, key, pexels });
    } catch { continue; }
    if (!res?.ok || !Array.isArray(res.items)) continue;
    const candidates = res.items.filter(it => {
      if (!it?.url || it.id == null || used.has(String(it.id))) return false;
      const d = Number(it.duration) || 0;
      if (d && (d < 6 || d > 40)) return false;
      if (!matchesQuery(it, raw)) return false; // tiene que mostrar lo buscado (antes salían caballos para "motivación")
      if (!isRelevantStockItem(it, niche)) return false; // nada fuera de tema (mismo filtro que las historias)
      if (it.width && it.height && Number(it.width) > Number(it.height)) { // horizontal: de reserva
        if (landscape.length < 6 && !landscape.some(x => x.id === it.id)) landscape.push(it);
        return false;
      }
      return true;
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
  for (const it of landscape.slice(0, 3)) {
    try {
      const resp = await fetchImpl(it.urlLight || it.url, { signal: AbortSignal.timeout(45_000) });
      if (!resp.ok) continue;
      const raw = Buffer.from(await resp.arrayBuffer());
      if (raw.length < 50_000 || raw.length > 60_000_000) continue;
      const buffer = await verticalizeFn(raw);
      if (!buffer || buffer.length < 50_000) continue;
      const stockId = String(it.id);
      return { buffer, stockId, filename: `stock-${stockId.replace(/[^a-z0-9-]/gi, '')}-9x16.mp4`, durationSec: Math.min(40, Number(it.duration) || 0) || null, source: it.source || (stockId.startsWith('pexels-') ? 'pexels' : 'pixabay'), cropped: true };
    } catch { continue; }
  }
  return { error: 'No encontré un video de stock nuevo para el nicho (ni vertical ni para recortar).' };
}
