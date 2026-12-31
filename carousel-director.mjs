/**
 * carousel-director.mjs — Director automático de carruseles para Feed.
 *
 * Detecta subcarpetas dentro de `Feed` (cada subcarpeta = 1 carrusel con >= 2 imágenes),
 * arma los textos de cada placa + caption con pregunta real para comentarios usando
 * el pool local de FreeLLMAPI, y genera los borradores listos para aprobar o programar.
 */
import { callFreeLlmApi } from './llm-router.mjs';
import { evaluateContentQuality } from './gemini-decisions.mjs';
import { buildTrainedSystemPrompt, pickEditorialArchetype } from './agency-ai-bible.mjs';
import { renderEditorialCarouselSlide } from './carousel-slide-renderer.mjs';
import { EditorPlantillas } from './editor-template-renderer.mjs';
import { recordContentOutcome } from './content-learning-loop.mjs';
import { repeatedCarouselTitle } from './content-filler-guard.mjs';

const SPECIAL_FOLDERS = new Set(['folder_avatar', 'folder_mi_clon', 'folder_feed', 'folder_story', 'folder_reel']);

export function isAiGeneratedCarouselFolder(items = [], groupId = '') {
  const gid = String(groupId || '').toLowerCase();
  if (gid.startsWith('cgpt_') || gid.startsWith('meta_')) return true;
  return (Array.isArray(items) ? items : []).some(u => /chatgpt|meta|grid-2x2/i.test(String(u?.provider || '')));
}

function isCarouselImage(u) {
  if (!u || u.status === 'trashed' || !u.url) return false;
  if (u.type === 'video') return false;
  if (u.isCloneVideo) return false;
  // Videos del avatar nunca entran en carruseles; las imágenes estáticas del avatar sí pueden usarse y variar.
  if (u.targetFormat === 'reel' || u.targetFormat === 'story' || u.targetFormat === 'logo_business' || u.targetFormat === 'photo_bank') return false;
  return Boolean(u.groupId && !SPECIAL_FOLDERS.has(u.groupId));
}

function numericOrderOf(u) {
  const so = Number(u?.slideOrder);
  if (Number.isFinite(so) && so > 0) return so;
  const m = String(u?.filename || u?.url || '').match(/(\d{1,3})\.(?:png|jpe?g|webp)(?:\?|$)/i);
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
}

export function findPendingCarouselFolders(client = {}, { onlyGroupId = '', excludeAiFolders = true } = {}) {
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
    .filter(f => onlyGroupId || !excludeAiFolders || !isAiGeneratedCarouselFolder(f.items, f.groupId))
    .map(f => {
      const hasExplicitOrder = f.items.some(u => Number(u?.slideOrder) > 0 || /(\d{1,3})\.(?:png|jpe?g|webp)(?:\?|$)/i.test(String(u?.filename || '')));
      if (hasExplicitOrder) {
        f.items.sort((a, b) => numericOrderOf(a) - numericOrderOf(b));
      }
      return f;
    });
}

function truncateWords(text, max = 60) {
  const clean = String(text || '').replace(/^(?:ChatGPT|Meta AI)\s*·\s*/i, '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max).replace(/\s+\S*$/, '').trim() || clean.slice(0, max);
}

function deterministicCarouselPlan(client = {}, folder = {}) {
  const biz = String(client?.businessName || 'nuestra marca').trim();
  const niche = String(client?.niche || 'tu día a día').trim();
  const name = String(folder?.groupName || 'Carrusel').replace(/^(?:ChatGPT|Meta AI)\s*·\s*/i, '').trim() || 'Carrusel';
  const count = Math.max(2, (folder?.items || []).length);
  const slides = Array.from({ length: count }, (_, idx) => {
    if (idx === 0) return { index: 1, headline: truncateWords(name, 72), subtext: `Claves prácticas de ${biz} sobre ${niche}.` };
    if (idx === count - 1) return { index: count, headline: '¿Te sirvió esta guía?', subtext: 'Guardala y contanos tu caso en comentarios.' };
    return { index: idx + 1, headline: `Punto ${idx}`, subtext: `Un paso simple que podés aplicar hoy.` };
  });
  return {
    title: truncateWords(name, 90),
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
      `Además de escribir el texto de publicación, sos el DISEÑADOR EDITORIAL que pone texto sobrio, minimalista y de alto impacto sobre las fotos reales del cliente (cero estética genérica de IA).`,
      `Respetá exactamente ${slideCount} placas ("slides"): placa 1 = portada gancho, placas del medio = desarrollo claro y concreto, última placa = cierre con pregunta real.`,
      `- "archetype": elegí UNO entre "editorial_magazine", "contrast_80_20", "high_trust_guide", "pain_to_action".`,
      `- "accentColor": elegí UNO sobrio entre "#D8C39E" (arena cálida), "#C6E832" (lima editorial), "#C96A4B" (terracota), "#E4E4E7" (gris claro).`,
      `- Por cada placa incluí: "kicker" (1-2 palabras reales en español), "headline" (máx 7 palabras fuertes), "highlightWord" (1 palabra exacta del titular para destacar o ""), "subtext" (máx 15 palabras), "textPosition" ("bottom" | "center" | "top").`,
      `- "caption": 3 a 5 líneas breves + pregunta real para comentarios + 4 a 6 hashtags.`,
      `Respondé SOLO JSON válido:`,
      `{"title":"título corto","archetype":"editorial_magazine","accentColor":"#D8C39E","slides":[{"index":1,"kicker":"CLAVE","headline":"máx 7 palabras","highlightWord":"","subtext":"máx 15 palabras","textPosition":"bottom"}],"caption":"...","cta":"frase corta","hashtags":["#tag1","#tag2"]}`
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
    profile: 'creative',
    json: true,
    temperature: 0.65,
    maxTokens: 900,
    timeoutMs: 25_000,
    fetchImpl,
    apiKey,
    // Respuesta incompleta (sin texto o sin láminas) → otro modelo, en vez de caer al texto de relleno
    validate: j => typeof j?.caption === 'string' && j.caption.trim().length > 20 && Array.isArray(j.slides) && j.slides.length >= 2
  });

  if (res?.json && typeof res.json.caption === 'string' && Array.isArray(res.json.slides) && res.json.slides.length >= 2) {
    const allowedArch = ['editorial_magazine', 'contrast_80_20', 'high_trust_guide', 'pain_to_action'];
    const allowedAccents = ['#D8C39E', '#C6E832', '#C96A4B', '#E4E4E7'];
    const rawArch = String(res.json.archetype || '').trim();
    const archetype = allowedArch.includes(rawArch) ? rawArch : pickEditorialArchetype(niche).id;
    const rawAccent = String(res.json.accentColor || '').trim().toUpperCase();
    const accentColor = allowedAccents.includes(rawAccent) ? rawAccent : '#D8C39E';
    const slides = res.json.slides.slice(0, slideCount).map((s, idx) => ({
      index: idx + 1,
      kicker: String(s?.kicker || (idx === 0 ? niche.toUpperCase() : idx === slideCount - 1 ? 'CIERRE' : `CLAVE ${idx}`)).replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 26),
      headline: String(s?.headline || `Placa ${idx + 1}`).replace(/\s+/g, ' ').trim().slice(0, 80),
      highlightWord: String(s?.highlightWord || '').replace(/\s+/g, ' ').trim().slice(0, 28),
      subtext: String(s?.subtext || '').replace(/\s+/g, ' ').trim().slice(0, 160),
      textPosition: ['bottom', 'center', 'top'].includes(String(s?.textPosition)) ? String(s.textPosition) : 'bottom'
    }));
    while (slides.length < slideCount) {
      slides.push({ index: slides.length + 1, kicker: 'DEBATE', headline: '¿Qué opinás?', highlightWord: '', subtext: 'Contanos en comentarios.', textPosition: 'bottom' });
    }
    const hashtags = Array.isArray(res.json.hashtags)
      ? res.json.hashtags.map(h => String(h || '').trim()).filter(h => /^#[\p{L}\d_]+$/u.test(h)).slice(0, 6)
      : [];
    const quality = await evaluateContentQuality(
      slides.map(s => `[Placa ${s.index}] ${s.headline} — ${s.subtext}`).join('\n'),
      {
        contentType: 'carrusel',
        niche,
        hook: slides[0]?.headline || '',
        caption: String(res.json.caption || '').trim().slice(0, 1200),
        fetchImpl,
        apiKey
      }
    ).catch(() => null);
    if (quality && client?.id) {
      // Circuito de aprendizaje: la nota de Gemini de este carrusel alimenta el próximo de la misma cuenta
      recordContentOutcome({
        clientId: client.id,
        kind: 'quality',
        format: 'carrusel',
        hook: slides[0]?.headline || '',
        score: quality.score,
        reasons: (quality.weakestAreas || []).map(a => `Área floja: ${a}`),
        source: 'carousel-director'
      });
    }
    return {
      title: String(res.json.title || folderName).trim().slice(0, 80),
      archetype,
      accentColor,
      slides,
      caption: String(res.json.caption || '').trim().slice(0, 1800),
      cta: String(res.json.cta || '').trim().slice(0, 140),
      hashtags,
      engine: `freellmapi/${res.model}`,
      ...(quality ? { quality } : {})
    };
  }

  const fb = deterministicCarouselPlan(client, folder);
  return {
    ...fb,
    archetype: pickEditorialArchetype(niche).id,
    accentColor: '#D8C39E',
    slides: fb.slides.map((s, idx) => ({
      ...s,
      kicker: idx === 0 ? niche.toUpperCase().slice(0, 22) : idx === slideCount - 1 ? 'CIERRE' : `CLAVE ${idx}`,
      highlightWord: '',
      textPosition: 'bottom'
    }))
  };
}

export async function generateAutoCarouselsForClient(client = {}, {
  groupId = '',
  maxPerRun = 3,
  approvalStatus = 'pending_approval',
  renderOverlays = false,
  excludeAiFolders = true,
  loadImageFn = null,
  uploadImageFn = null,
  fetchImpl = fetch,
  apiKey,
  // Si la IA no escribe el texto, el carrusel NO se arma (nunca «Carrusel local» / «Punto 1» de relleno). La carpeta
  // queda pendiente y se reintenta en la próxima vuelta. Solo un test puede pedir el texto fijo (requireAiPlan:false).
  requireAiPlan = true,
  aiRetries = 2,
  // Banco de guiones de ChatGPT (script-bank.mjs → takeCarouselPlan): si da un plan, no se llama a la IA gratuita
  planFromBank = null,
  // Devuelve al banco un guion tomado que al final no se usó (script-bank.mjs → releaseBankItem)
  releasePlan = null
} = {}) {
  const folders = findPendingCarouselFolders(client, { onlyGroupId: groupId, excludeAiFolders })
    .slice(0, Math.max(1, Math.min(6, Number(maxPerRun) || 3)));
  const created = [];
  for (const folder of folders) {
    let plan = null;
    if (typeof planFromBank === 'function') {
      try { plan = await planFromBank(client, { slides: folder.items.length, folder }); } catch { plan = null; }
      if (plan && (!Array.isArray(plan.slides) || plan.slides.length < 2)) plan = null;
    }
    if (!plan) plan = await buildCarouselPlanWithAI({ client, folder, fetchImpl, apiKey });
    // El texto de relleno (engine 'local') sale cuando la IA gratuita falla: se reintenta antes de aceptarlo.
    // Un tema que la cuenta ya tiene en cola también se vuelve a pedir (antes salían 5 iguales en la misma cuenta).
    for (let i = 0; (plan.engine === 'local' || repeatedCarouselTitle(client, plan.title)) && i < aiRetries; i++) {
      let next = null;
      if (typeof planFromBank === 'function') {
        try { next = await planFromBank(client, { slides: folder.items.length, folder }); } catch { next = null; }
      }
      if (plan?.bankId && typeof releasePlan === 'function') { try { releasePlan(plan); } catch {} }
      plan = next && Array.isArray(next.slides) && next.slides.length >= 2 ? next : await buildCarouselPlanWithAI({ client, folder, fetchImpl, apiKey });
    }
    const createdBefore = created.length;
    try {
    if (plan.engine === 'local' && requireAiPlan) continue;
    if (requireAiPlan && repeatedCarouselTitle(client, plan.title)) continue;
    const rawUrls = folder.items.map(u => u.url).filter(Boolean);
    if (rawUrls.length < 2) continue;

    let finalUrls = rawUrls;
    let editorialRendered = false;
    let templatesUsed = null;
    const isAi = isAiGeneratedCarouselFolder(folder.items, folder.groupId);
    // Carrusel sobre plantillas del editor: cada lámina toma el fondo de su rol (portada, lista, cierre…)
    if (folder.items.every(u => u.templateSet)) {
      if (typeof uploadImageFn !== 'function') continue; // sin subir no hay lámina: nunca publicar el fondo vacío
      const first = folder.items[0];
      const n = folder.items.length;
      const slides = Array.from({ length: n }, (_, i) => plan.slides[i] || { kicker: '', headline: plan.title, subtext: '', highlightWord: '' });
      const tpl = EditorPlantillas.planCarouselTemplates(slides, { set: first.templateSet, seed: Number(first.templateSeed) || 0, presetId: first.templatePreset || '' });
      const cta = String(plan.cta || '').length <= 28 && plan.cta ? plan.cta : 'Guardá este carrusel';
      const rendered = [];
      for (let i = 0; i < n; i++) {
        const sp = slides[i];
        try {
          const out = await renderEditorialCarouselSlide({
            templateId: tpl[i].templateId, presetId: first.templatePreset || '', role: tpl[i].role,
            kicker: sp.kicker || '', headline: sp.headline || '', subtext: sp.subtext || '', highlightWord: sp.highlightWord || '',
            cta: i === n - 1 ? cta : '', slideIndex: i + 1, totalSlides: n
          });
          const fname = `tpl-${folder.groupId}-${String(i + 1).padStart(2, '0')}-${Date.now().toString(36)}.png`;
          const url = await uploadImageFn(out.buffer, fname);
          if (url) rendered.push(url);
        } catch (e) {
          console.warn('[carrusel-plantillas] lámina', i + 1, e.message);
        }
      }
      if (rendered.length !== n) continue;
      finalUrls = rendered;
      editorialRendered = true;
      templatesUsed = tpl.map(t => t.templateId);
    } else if (renderOverlays && !isAi && typeof uploadImageFn === 'function') {
      const rendered = [];
      for (let i = 0; i < folder.items.length; i++) {
        const up = folder.items[i];
        const slidePlan = plan.slides[i] || { kicker: '', headline: plan.title, subtext: '', highlightWord: '', textPosition: 'bottom' };
        try {
          let buf = null;
          if (typeof loadImageFn === 'function') {
            buf = await loadImageFn(up);
          } else if (/^https?:\/\//i.test(String(up.url || ''))) {
            const resp = await fetchImpl(up.url, { signal: AbortSignal.timeout(20_000) });
            if (resp.ok) buf = Buffer.from(await resp.arrayBuffer());
          }
          if (!buf) { rendered.push(up.url); continue; }
          const out = await renderEditorialCarouselSlide({
            imageBuffer: buf,
            brandName: client?.businessName || client?.name || '',
            handle: client?.igHandle || '',
            kicker: slidePlan.kicker || '',
            headline: slidePlan.headline || '',
            subtext: slidePlan.subtext || '',
            highlightWord: slidePlan.highlightWord || '',
            slideIndex: i + 1,
            totalSlides: folder.items.length,
            archetype: plan.archetype || 'editorial_magazine',
            accentColor: plan.accentColor || '#D8C39E',
            textPosition: slidePlan.textPosition || 'bottom'
          });
          const pad = String(i + 1).padStart(2, '0');
          const fname = `ed-${folder.groupId}-${pad}-${Date.now().toString(36)}.png`;
          const uploadedUrl = await uploadImageFn(out.buffer, fname);
          rendered.push(uploadedUrl || up.url);
          if (uploadedUrl) editorialRendered = true;
        } catch {
          rendered.push(up.url);
        }
      }
      if (rendered.length >= 2) finalUrls = rendered;
    }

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
      mediaUrl: finalUrls[0],
      mediaUrls: finalUrls,
      carouselSlides: plan.slides,
      archetype: plan.archetype || 'editorial_magazine',
      editorialRendered,
      ...(templatesUsed ? { templateIds: templatesUsed, templateSet: folder.items[0].templateSet } : {}),
      groupId: folder.groupId,
      // Las carpetas que arma la Fábrica tienen un nombre genérico («Claves de…»): en el panel se ve el título real
      groupName: String(folder.groupId || '').startsWith('local_') ? plan.title : folder.groupName,
      status: approvalStatus,
      scheduledAt: null,
      source: 'carousel_director',
      aiEngine: plan.engine,
      ...(plan.bankId ? { bankId: plan.bankId } : {}),
      createdAt: nowIso
    });
    } finally {
      // El carrusel no se armó (sin fotos, sin subir, render incompleto…): el guion del banco vuelve a quedar libre
      if (created.length === createdBefore && plan?.bankId && typeof releasePlan === 'function') { try { releasePlan(plan); } catch {} }
    }
  }
  return created;
}
