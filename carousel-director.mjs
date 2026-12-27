/**
 * carousel-director.mjs — Director automático de carruseles para Feed.
 *
 * Detecta subcarpetas dentro de `Feed` (cada subcarpeta = 1 carrusel con >= 2 imágenes),
 * arma los textos de cada placa + caption con pregunta real para comentarios usando
 * el pool local de FreeLLMAPI, y genera los borradores listos para aprobar o programar.
 */
import { callFreeLlmApi } from './llm-router.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';

const SPECIAL_FOLDERS = new Set(['folder_avatar', 'folder_mi_clon', 'folder_feed', 'folder_story', 'folder_reel']);

function isCarouselImage(u) {
  if (!u || u.status === 'trashed' || !u.url) return false;
  if (u.type === 'video') return false;
  if (u.category === 'avatar' || u.category === 'mi_clon' || u.isAvatarHook || u.isCloneVideo) return false;
  if (u.targetFormat === 'reel' || u.targetFormat === 'story' || u.targetFormat === 'logo_business' || u.targetFormat === 'photo_bank') return false;
  return Boolean(u.groupId && !SPECIAL_FOLDERS.has(u.groupId));
}

function numericOrderOf(u) {
  const so = Number(u?.slideOrder);
  if (Number.isFinite(so) && so > 0) return so;
  const m = String(u?.filename || u?.url || '').match(/(\d{1,3})\.(?:png|jpe?g|webp)(?:\?|$)/i);
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
}

export function findPendingCarouselFolders(client = {}, { onlyGroupId = '' } = {}) {
  const uploads = Array.isArray(client?.uploads) ? client.uploads : [];
  const posts = Array.isArray(client?.posts) ? client.posts : [];
  const usedGroups = new Set(
    posts
      .filter(p => p && p.status !== 'archived' && p.groupId)
      .map(p => String(p.groupId))
  );

  const grouped = new Map();
  for (const u of uploads) {
    if (!isCarouselImage(u)) continue;
    const gid = String(u.groupId);
    if (onlyGroupId && gid !== String(onlyGroupId)) continue;
    if (!onlyGroupId && usedGroups.has(gid)) continue;
    if (!grouped.has(gid)) {
      grouped.set(gid, {
        groupId: gid,
        groupName: String(u.groupName || 'Carrusel').trim() || 'Carrusel',
        items: []
      });
    }
    grouped.get(gid).items.push(u);
  }

  return [...grouped.values()]
    .filter(f => f.items.length >= 2)
    .map(f => {
      const hasExplicitOrder = f.items.some(u => Number(u?.slideOrder) > 0 || /(\d{1,3})\.(?:png|jpe?g|webp)(?:\?|$)/i.test(String(u?.filename || '')));
      if (hasExplicitOrder) {
        f.items.sort((a, b) => numericOrderOf(a) - numericOrderOf(b));
      }
      return f;
    });
}

function deterministicCarouselPlan(client = {}, folder = {}) {
  const biz = String(client?.businessName || 'nuestra marca').trim();
  const niche = String(client?.niche || 'tu día a día').trim();
  const name = String(folder?.groupName || 'Carrusel').trim();
  const count = Math.max(2, (folder?.items || []).length);
  const slides = Array.from({ length: count }, (_, idx) => {
    if (idx === 0) return { index: 1, headline: name.slice(0, 60), subtext: `Claves prácticas de ${biz} sobre ${niche}.` };
    if (idx === count - 1) return { index: count, headline: '¿Te sirvió esta guía?', subtext: 'Guardala y contanos tu caso en comentarios.' };
    return { index: idx + 1, headline: `Punto ${idx}`, subtext: `Un paso simple que podés aplicar hoy.` };
  });
  return {
    title: name.slice(0, 80),
    slides,
    caption: `${name}\n\nCompartimos estas claves prácticas de ${biz} sobre ${niche} para que las tengas a mano.\n\n¿Cuál de estos puntos te cuesta más aplicar hoy? Te leo en comentarios 👇`,
    cta: 'Guardá este carrusel y comentá tu experiencia.',
    hashtags: ['#contenido', '#tips', '#comunidad', '#redes'],
    engine: 'local'
  };
}

export async function buildCarouselPlanWithAI({
  client = {},
  folder = {},
  fetchImpl = fetch,
  apiKey
} = {}) {
  const items = Array.isArray(folder?.items) ? folder.items : [];
  const slideCount = Math.max(2, items.length);
  const biz = String(client?.businessName || 'la marca').trim();
  const niche = String(client?.niche || 'general').trim();
  const tone = String(client?.brandTone || 'cercano, claro y humano').trim();
  const folderName = String(folder?.groupName || 'Carrusel').trim();
  const notes = items
    .map((u, i) => `Foto ${i + 1}: ${String(u.notes || u.caption || u.filename || 'imagen').replace(/\s+/g, ' ').slice(0, 90)}`)
    .join('\n');

  const systemPrompt = buildTrainedSystemPrompt('carousel_director', {
    niche,
    client,
    extraRules: [
      `Respetá exactamente ${slideCount} placas ("slides"): placa 1 = portada gancho, placas del medio = desarrollo claro y concreto, última placa = cierre con pregunta real.`,
      `- "caption": 3 a 5 líneas breves + pregunta real para comentarios + 4 a 6 hashtags.`,
      `Respondé SOLO JSON válido:`,
      `{"title":"título corto","slides":[{"index":1,"headline":"máx 8 palabras","subtext":"máx 18 palabras"}],"caption":"...","cta":"frase corta","hashtags":["#tag1","#tag2"]}`
    ].join('\n')
  });

  const userPrompt = [
    `Marca: ${biz} | Rubro: ${niche} | Tono: ${tone}`,
    `Carpeta del carrusel: "${folderName}" (${slideCount} fotos)`,
    notes
  ].join('\n');

  const res = await callFreeLlmApi({
    systemPrompt,
    userPrompt,
    profile: 'quality',
    json: true,
    temperature: 0.65,
    maxTokens: 900,
    timeoutMs: 25_000,
    fetchImpl,
    apiKey
  });

  if (res?.json && typeof res.json.caption === 'string' && Array.isArray(res.json.slides) && res.json.slides.length >= 2) {
    const slides = res.json.slides.slice(0, slideCount).map((s, idx) => ({
      index: idx + 1,
      headline: String(s?.headline || `Placa ${idx + 1}`).replace(/\s+/g, ' ').trim().slice(0, 80),
      subtext: String(s?.subtext || '').replace(/\s+/g, ' ').trim().slice(0, 160)
    }));
    while (slides.length < slideCount) {
      slides.push({ index: slides.length + 1, headline: '¿Qué opinás?', subtext: 'Contanos en comentarios.' });
    }
    const hashtags = Array.isArray(res.json.hashtags)
      ? res.json.hashtags.map(h => String(h || '').trim()).filter(h => /^#[\p{L}\d_]+$/u.test(h)).slice(0, 6)
      : [];
    return {
      title: String(res.json.title || folderName).trim().slice(0, 80),
      slides,
      caption: String(res.json.caption || '').trim().slice(0, 1800),
      cta: String(res.json.cta || '').trim().slice(0, 140),
      hashtags,
      engine: `freellmapi/${res.model}`
    };
  }

  return deterministicCarouselPlan(client, folder);
}

export async function generateAutoCarouselsForClient(client = {}, {
  groupId = '',
  maxPerRun = 3,
  approvalStatus = 'pending_approval',
  fetchImpl = fetch,
  apiKey
} = {}) {
  const folders = findPendingCarouselFolders(client, { onlyGroupId: groupId })
    .slice(0, Math.max(1, Math.min(6, Number(maxPerRun) || 3)));
  const created = [];
  for (const folder of folders) {
    const plan = await buildCarouselPlanWithAI({ client, folder, fetchImpl, apiKey });
    const urls = folder.items.map(u => u.url).filter(Boolean);
    if (urls.length < 2) continue;
    const nowIso = new Date().toISOString();
    const id = `post_car_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    created.push({
      id,
      type: 'carousel',
      format: 'feed',
      title: plan.title,
      caption: plan.caption,
      cta: plan.cta,
      hashtags: plan.hashtags || [],
      mediaUrl: urls[0],
      mediaUrls: urls,
      carouselSlides: plan.slides,
      groupId: folder.groupId,
      groupName: folder.groupName,
      status: approvalStatus,
      scheduledAt: null,
      source: 'carousel_director',
      aiEngine: plan.engine,
      createdAt: nowIso
    });
  }
  return created;
}
