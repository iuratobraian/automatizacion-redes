/**
 * ad-reel-writer.mjs — Guionista de REELS PUBLICITARIOS de un cliente (Mateo Álvarez · ads_specialist).
 *
 * Toma lo que el cliente quiere promocionar (adReels.brief: producto, oferta, a quién), las notas de cada
 * material subido y escribe el guion que la Fábrica usa en vez de inventar uno. Distinto del contenido orgánico:
 * el reel publicitario vende UNA cosa, con un beneficio claro y un llamado a la acción directo.
 *
 *   writeAdIdea(client, { notes, format, index, llm }) → idea para fabrica-auto-render.mjs (pillar 'publicitario')
 *   adConfigOf(client) → { enabled, brief, auto, cta }
 */
import { callFreeLlmApi } from './llm-router.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { cleanAiText } from './karen-agency-vercel/api/_shared/reel-copy.mjs';

export const AD_PILLAR = 'publicitario';
const clean = (s, max = 160) => String(s ?? '').replace(/[\u0000-\u001f<>{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// Solo para lo que escribe la IA (no para el nombre, el @ ni el brief del cliente): saca rayas, muletillas y pasa a vos
const cleanAi = (s, max = 160) => clean(cleanAiText(String(s ?? '')), max);

/** Configuración de reels publicitarios del cliente, siempre con la misma forma. */
export function adConfigOf(client = {}) {
  const a = client.adReels || {};
  return {
    enabled: a.enabled === true,
    brief: clean(a.brief, 600),
    cta: clean(a.cta, 90),
    auto: a.auto !== false,
    updatedAt: a.updatedAt || null
  };
}

/** Normaliza lo que manda el panel (admin) al guardar la configuración. */
export function sanitizeAdConfig(body = {}, prev = {}) {
  return {
    enabled: body.enabled === undefined ? prev.enabled === true : body.enabled === true,
    brief: body.brief === undefined ? clean(prev.brief, 600) : clean(body.brief, 600),
    cta: body.cta === undefined ? clean(prev.cta, 90) : clean(body.cta, 90),
    auto: body.auto === undefined ? prev.auto !== false : body.auto !== false,
    updatedAt: new Date().toISOString()
  };
}

/** Guion de respaldo sin IA: arma el anuncio con el brief del cliente. */
export function fallbackAdIdea(client = {}, { notes = '', format = 'reel', index = 0 } = {}) {
  const cfg = adConfigOf(client);
  const name = clean(client.businessName, 40) || 'nosotros';
  const about = clean(notes, 120) || cfg.brief.split(/[.\n]/)[0] || `lo nuevo de ${name}`;
  const hooks = [`Esto es para vos`, `¿Lo estabas buscando?`, `Mirá lo nuevo de ${name}`];
  const cta = cfg.cta || 'Escribinos por mensaje y te contamos';
  return {
    hook: hooks[index % hooks.length],
    problem: '',
    development: about,
    delivery: cta,
    reveal: name,
    cta,
    messages: [about, cta].filter(Boolean),
    caption: `${about}\n\n${cta}.`,
    hashtags: '',
    pillar: AD_PILLAR,
    contentType: AD_PILLAR,
    // Guion completo: la Fábrica no completa etapas con textos de su biblioteca (fabrica-auto-render.mjs)
    fullScript: true,
    question: cfg.cta || '',
    commentKeyword: '',
    gift: '',
    badge: clean(client.businessName, 24),
    format
  };
}

/**
 * Guion publicitario con IA. Sin IA (o con respuesta inválida) sale el de respaldo: nunca frena la producción.
 * No inventa precios ni promociones que el cliente no haya escrito en el brief o en las notas.
 */
export async function writeAdIdea(client = {}, { notes = '', format = 'reel', index = 0, llm = callFreeLlmApi } = {}) {
  const cfg = adConfigOf(client);
  const fallback = fallbackAdIdea(client, { notes, format, index });
  let res = null;
  try {
    const systemPrompt = buildTrainedSystemPrompt('ads_specialist', {
      niche: client.niche || '',
      client,
      extraRules: [
        `Escribís el guion de UN ${format === 'story' ? 'video de historia (máx. 15 s)' : 'reel publicitario (12 a 25 s)'} para la marca, con el material que subió el cliente.`,
        'Vende UNA sola cosa: gancho que frena el scroll, beneficio concreto, prueba o detalle, llamado a la acción directo.',
        'PROHIBIDO inventar precios, descuentos, cuotas, envíos, horarios o cifras: usá SOLO los que estén en el brief o en las notas.',
        'Frases de 5 a 14 palabras. Sin emojis en el guion.',
        'Devolvé SOLO JSON: {"gancho":"...","problema":"...","beneficio":"...","detalle":"...","cta":"...","mensajes":["..."],"descripcion":"texto para publicar","hashtags":"#a #b"}'
      ].join('\n')
    });
    res = await llm({
      systemPrompt,
      userPrompt: [
        `Marca: ${clean(client.businessName, 60)}${client.igHandle ? ` (@${clean(client.igHandle, 30)})` : ''}. Rubro: ${clean(client.niche, 60)}.`,
        cfg.brief ? `Qué quiere promocionar (brief del cliente): ${cfg.brief}` : 'El cliente no escribió un brief: promocioná la marca en general.',
        notes ? `Notas del material subido: ${clean(notes, 300)}` : '',
        cfg.cta ? `Llamado a la acción que prefiere: ${cfg.cta}` : '',
        `Variante número ${index + 1}: que el gancho sea distinto de las otras variantes.`
      ].filter(Boolean).join('\n'),
      profile: 'ads', json: true, temperature: 0.7, maxTokens: 900, timeoutMs: 30_000
    });
  } catch { res = null; }
  const j = res?.json || {};
  const hook = cleanAi(j.gancho || j.hook, 80);
  if (!hook || hook.split(' ').length > 12) return fallback;
  const allowed = `${cfg.brief} ${notes}`;
  const text = [hook, j.problema, j.beneficio, j.detalle, j.cta, ...(Array.isArray(j.mensajes) ? j.mensajes : []), j.descripcion].join(' ');
  // Una cifra de plata o un porcentaje que no está en el brief es inventado: se descarta el guion
  const nums = text.match(/(\$\s?\d[\d.,]*|\d+\s*%|\d+\s*cuotas)/gi) || [];
  if (nums.some(n => !allowed.includes(n.replace(/\s+/g, ' ').trim()))) return fallback;
  const cta = cleanAi(j.cta, 90) || fallback.cta;
  // El llamado a la acción cierra los mensajes (la Fábrica, al unir clips de fotos, usa gancho + mensajes + cierre)
  const messages = [...[j.problema, j.beneficio, j.detalle, ...(Array.isArray(j.mensajes) ? j.mensajes : [])].map(m => cleanAi(m, 120)).filter(Boolean).slice(0, 5), cta];
  return {
    hook,
    problem: cleanAi(j.problema, 160),
    development: cleanAi(j.beneficio, 180),
    delivery: cleanAi(j.detalle, 160) || cta,
    reveal: cleanAi(j.beneficio || j.cta, 160),
    cta,
    messages,
    caption: cleanAi(j.descripcion, 900) || fallback.caption,
    hashtags: clean(j.hashtags, 120).split(' ').filter(t => /^#[\p{L}\p{N}_]{2,30}$/u.test(t)).slice(0, 6).join(' '),
    pillar: AD_PILLAR,
    contentType: AD_PILLAR,
    // Guion completo: la Fábrica no completa etapas con textos de su biblioteca (fabrica-auto-render.mjs)
    fullScript: true,
    question: cfg.cta || '',
    commentKeyword: '',
    gift: '',
    badge: clean(client.businessName, 24),
    format
  };
}
