/**
 * local-carousel-factory.mjs — Carruseles 100% locales (sin navegador) para cuando ChatGPT y Meta AI ya
 * llegaron a su límite del día.
 * ─────────────────────────────────────────────────────────────
 * Arma una carpeta de 4 imágenes (Cloudflare gratis, como las historias; respaldo: stock Pexels/Pixabay) del
 * nicho de la cuenta; después el director de carruseles (carousel-director.mjs) escribe el texto editorial
 * encima y lo sube. No abre Chrome.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { searchStock, pixabayKey, pexelsKey } from './karen-agency-vercel/api/_shared/pixabay.mjs';
import { generateCloudflareImage } from './cloudflare-image-studio.mjs';
import { isRelevantStockItem, sanitizeStockQuery } from './stock-curator.mjs';
import { stockQueriesForNiche } from './story-director.mjs';
import { EditorPlantillas } from './editor-template-renderer.mjs';

export const LOCAL_GROUP_PREFIX = 'local_';

/** Nombre de la carpeta = pista de tema para la IA (antes decía «Carrusel local» y a veces terminaba en la tapa). */
export function localCarouselName(client = {}) {
  const niche = String(client?.niche || client?.industry || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return niche ? `Claves de ${niche}` : 'Claves para tu día a día';
}

const nicheOf = c => String(c?.niche || c?.aiContentBrief || c?.businessType || c?.businessName || '').slice(0, 80);

/** IDs de stock ya usados por la cuenta (para no repetir fotos entre carruseles). */
export function usedStockIds(client = {}) {
  const ids = new Set();
  for (const u of client.uploads || []) if (u?.stockId) ids.add(String(u.stockId));
  for (const p of client.posts || []) for (const id of p?.stockIds || []) ids.add(String(id));
  for (const id of client.autoContentConfig?.localCarouselStockIds || []) ids.add(String(id));
  return ids;
}

/** ¿Ya se agotó la IA de navegador hoy? (los dos proveedores llegaron a su tope, están bloqueados o apagados) */
export function aiCarouselsDoneToday(client = {}, { today, target = 10, now = Date.now(), chatgptAuto = false } = {}) {
  const cfg = client.autoContentConfig || {};
  if (cfg.autoChatgptCarousels !== true) return true;
  const cnt = cfg.dailyAiCarouselCounts?.date === today ? cfg.dailyAiCarouselCounts : {};
  const metaBlockedUntil = Date.parse(cfg.metaBlockedUntil || '') || 0;
  // ChatGPT apagado en automático: no se espera por él
  const chatgptDone = !chatgptAuto || (Number(cnt.chatgpt) || 0) >= target || cnt.chatgptBlockedDate === today;
  const metaDone = (Number(cnt.meta) || 0) >= target || cnt.metaBlockedDate === today || metaBlockedUntil > now;
  return chatgptDone && metaDone;
}

/** Carruseles locales hechos hoy por la cuenta. */
export function localCarouselsToday(client = {}, today) {
  const cfg = client.autoContentConfig || {};
  return cfg.localCarouselDate === today ? (Number(cfg.localCarouselCount) || 0) : 0;
}

/** ¿Le toca un carrusel local a esta cuenta ahora? */
export function wantsLocalCarousel(client = {}, { today, perDay = 4, aiTarget = 10, now = Date.now(), chatgptAuto = false, onlyWhenAiDone = true } = {}) {
  if (!client || client.archived) return false;
  if (['inactive', 'cancelled', 'paused', 'archived'].includes(String(client.status || '').toLowerCase())) return false;
  const cfg = client.autoContentConfig || {};
  const factory = cfg.productionMode === 'factory_full' || cfg.autoFactoryReels === true || cfg.autoChatgptCarousels === true;
  if (!factory) return false;
  if (localCarouselsToday(client, today) >= perDay) return false;
  if (!onlyWhenAiDone) return true;
  return aiCarouselsDoneToday(client, { today, target: aiTarget, now, chatgptAuto });
}

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CF_PREFIX = '/media/generated/cloudflare/';

/** Lee del disco una imagen de Cloudflare guardada localmente (para el director de carruseles). */
export function loadLocalGeneratedImage(up = {}) {
  const u = String(up?.url || '');
  if (!u.startsWith(CF_PREFIX)) return null;
  const abs = path.resolve(ROOT, `.${decodeURIComponent(u.split('?')[0])}`);
  if (!abs.startsWith(path.resolve(ROOT, 'media', 'generated', 'cloudflare') + path.sep) || !fs.existsSync(abs)) return null;
  return fs.readFileSync(abs);
}

/* Estilos que rotan entre carruseles locales: set de plantillas (+ preset recomendado: oscuro, Archivo Expanded
 * Black Italic blanco con la palabra destacada en dorado). autoContentConfig.localCarouselTemplateSet lo fija. */
export const TEMPLATE_STYLE_ROTATION = [
  { set: 'dorado', presetId: 'oscuro-dorado' }, { set: 'editorial' }, { set: 'impacto' }, { set: 'pastel' }, { set: 'dorado' },
  { set: 'impacto', presetId: 'oscuro-dorado' }
];

/** Próximo estilo de plantillas para la cuenta (el siguiente al último usado). */
export function nextTemplateStyle(client = {}) {
  const cfg = client.autoContentConfig || {};
  const forced = EditorPlantillas.SETS[cfg.localCarouselTemplateSet];
  if (forced) return { set: forced.id, presetId: cfg.localCarouselPreset || '' };
  const last = (cfg.localCarouselStockIds || []).find(id => String(id).startsWith('tpl-'));
  const m = String(last || '').match(/^tpl-(\d+)-/);
  const idx = m ? (Number(m[1]) + 1) % TEMPLATE_STYLE_ROTATION.length : 0;
  return { ...TEMPLATE_STYLE_ROTATION[idx], rotation: idx };
}

/** Carpeta "virtual" de un carrusel sobre plantillas: el director elige el fondo de cada lámina según su rol. */
export function buildTemplateCarouselItems(client = {}, { count = 5, now = Date.now(), groupId, stamp = now.toString(36) } = {}) {
  const st = nextTemplateStyle(client);
  const n = Math.max(3, Math.min(10, Number(count) || 5));
  const plan = EditorPlantillas.planCarouselTemplates(Array.from({ length: n }, () => ({})), { set: st.set, seed: now % 997, presetId: st.presetId });
  return plan.map((p, i) => ({
    id: `up_lc_${stamp}_${i + 1}`,
    url: `/fabrica-de-reels/assets/editor/${EditorPlantillas.TEMPLATE_BY_ID[p.templateId].file}`,
    type: 'image',
    status: 'pending',
    groupId: groupId || `${LOCAL_GROUP_PREFIX}${stamp}`,
    groupName: localCarouselName(client),
    slideOrder: i + 1,
    targetFormat: 'carousel',
    provider: 'plantillas-editor',
    templateSet: st.set,
    templatePreset: st.presetId || '',
    templateSeed: now % 997,
    stockId: `tpl-${st.rotation ?? 0}-${p.templateId}-${stamp}-${i + 1}`,
    filename: `local-${stamp}-${i + 1}.png`,
    createdAt: new Date(now).toISOString()
  }));
}

// Ángulos distintos para que las 4 láminas no sean la misma foto
const SLIDE_ANGLES = [
  'hero opening shot, strong focal subject',
  'close-up detail shot, tactile textures',
  'person working, candid lifestyle moment, face not visible',
  'calm wide shot with negative space for a closing message'
];

/**
 * Carpeta de 4 imágenes para un carrusel: primero Cloudflare (gratis, mismo motor que las historias y la Fábrica),
 * y si Cloudflare no está o falla, fotos verticales de stock del nicho. Mismo formato que una carpeta de fotos
 * subida por el cliente, lista para el director de carruseles.
 */
export async function buildStockCarouselFolder(client = {}, {
  count = 4, env = process.env, searchStockFn = searchStock, cloudflareFn = generateCloudflareImage, now = Date.now(),
  style = ''
} = {}) {
  const niche = nicheOf(client);
  const stamp = now.toString(36);
  const groupId = `${LOCAL_GROUP_PREFIX}${stamp}`;
  // Por defecto: láminas sobre las plantillas del editor (sin gastar Cloudflare ni stock). 'fotos' = como antes.
  const wantStyle = style || client?.autoContentConfig?.localCarouselStyle || 'plantillas';
  if (wantStyle !== 'fotos') return { items: buildTemplateCarouselItems(client, { count, now, groupId, stamp }), groupId, source: 'plantillas' };
  const mk = (list) => list.map((p, i) => ({
    id: `up_lc_${stamp}_${i + 1}`,
    url: p.url,
    type: 'image',
    status: 'pending',
    groupId,
    groupName: localCarouselName(client),
    slideOrder: i + 1,
    targetFormat: 'carousel',
    provider: p.provider,
    stockId: p.stockId,
    filename: `local-${stamp}-${i + 1}.jpg`,
    createdAt: new Date(now).toISOString()
  }));

  if (env?.CLOUDFLARE_ACCOUNT_ID && env?.CLOUDFLARE_API_TOKEN && typeof cloudflareFn === 'function') {
    const theme = String(client?.aiContentBrief || client?.niche || client?.businessName || '').slice(0, 120);
    const cf = [];
    for (let i = 0; i < count; i++) {
      const out = await cloudflareFn({
        prompt: `${theme}. ${SLIDE_ANGLES[i % SLIDE_ANGLES.length]}`,
        niche: client?.niche || 'general',
        format: 'carousel',
        model: 'auto',
        clientId: client?.id || 'agencia',
        purpose: 'carrusel-local',
        env
      }).catch(() => null);
      if (out?.ok && out.item?.url) cf.push({ url: out.item.url, stockId: `cf-${out.item.id || i}`, provider: `cloudflare-${out.item.model || 'flux'}` });
    }
    if (cf.length >= Math.min(3, count)) return { items: mk(cf), groupId, source: 'cloudflare' };
  }

  const key = pixabayKey(env);
  const pexels = pexelsKey(env);
  if (!key && !pexels) return { items: [], groupId, error: 'Cloudflare no respondió y faltan claves de Pexels/Pixabay' };
  const used = usedStockIds(client);
  const picked = [];
  const queries = [...stockQueriesForNiche(niche)].sort(() => Math.random() - 0.5);
  for (const rawQ of queries) {
    if (picked.length >= count) break;
    const q = sanitizeStockQuery(rawQ, niche);
    let res;
    try {
      res = await searchStockFn({ q, kind: 'photo', orientation: 'vertical', lang: 'en', page: 1 + Math.floor(Math.random() * 3), key, pexels });
    } catch { continue; }
    if (!res?.ok || !Array.isArray(res.items)) continue;
    for (const it of res.items) {
      if (picked.length >= count) break;
      if (!it?.url || it.id == null) continue;
      const sid = String(it.id);
      if (used.has(sid) || picked.some(p => p.stockId === sid)) continue;
      if (it.width && it.height && Number(it.width) > Number(it.height) * 1.15) continue; // nada apaisado
      if (!isRelevantStockItem(it, niche)) continue;
      picked.push({ stockId: sid, url: it.url, provider: `stock-${it.source || (sid.startsWith('pexels-') ? 'pexels' : 'pixabay')}` });
    }
  }
  return { items: mk(picked), groupId, source: 'stock' };
}
