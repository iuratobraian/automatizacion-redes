/**
 * prospect-reel-agent.mjs — Agente que arma los REELS DE PRUEBA de un prospecto.
 *
 * Mira la cuenta REAL del negocio (bio, rubro, textos de sus últimas publicaciones, seguidores, interacción),
 * detecta qué le está fallando en Instagram, propone soluciones y planifica 3 reels publicitarios que la
 * Fábrica de Reels produce con SUS fotos. Así el reel sirve para contactarlo y, de paso, cada caso real
 * queda guardado para entrenar al equipo (prospect-cases.mjs).
 *
 *   planTestReels(prospecto, { profile, photosCount, cases, llm }) → { source, diagnosis, reels[3] }
 *
 * Reglas (las mismas del regalo):
 * - El reel le habla a los CLIENTES del negocio: el dueño lo tiene que poder publicar tal cual.
 * - No inventa datos: ni precios, ni promociones, ni horarios, ni envíos, ni cifras.
 * - Sin IA disponible sale igual con el guion del rubro (nunca se queda sin reels).
 */
import { callFreeLlmApi } from './llm-router.mjs';
import { nicheScriptOf } from './prospect-gift.mjs';

export const TEST_REELS = 3;
const clean = (s, max = 160) => String(s ?? '').replace(/[\u0000-\u001f<>{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const words = s => clean(s, 400).split(' ').filter(Boolean).length;
/** Datos que el agente no puede saber del negocio: precios, porcentajes, horarios, envíos gratis. */
const INVENTED_RE = /(\$|R\$|\bUSD\b|\d+\s*%|\d{1,2}(:\d{2})?\s*(hs|h)\b|env[ií]o gratis|frete gr[aá]tis|\d+\s*(off|de descuento|cuotas))/i;

/** Resumen corto y seguro de la cuenta para el prompt (nada de HTML ni textos enormes). */
export function profileDigest(p = {}, profile = {}) {
  const captions = (profile.captions || []).map(c => clean(c, 140)).filter(Boolean).slice(0, 8);
  return {
    usuario: `@${clean(p.username, 30)}`,
    nombre: clean(profile.name || p.fullName, 60),
    rubro: clean(p.category || p.niche, 60),
    ciudad: clean(p.city, 40),
    bio: clean(profile.bio || p.bio, 300),
    seguidores: Number(profile.followers ?? p.followers) || null,
    publicaciones: Number(profile.postsTotal ?? p.posts) || null,
    interaccion: Number(p.engagementRate) || null,
    textosRecientes: captions
  };
}

function systemPrompt(lang) {
  const idioma = lang === 'pt' ? 'portugués de Brasil' : 'español rioplatense (voseo)';
  return [
    'ROL: Sos el Director de Reels de Prueba de Studio KS. Analizás la cuenta de Instagram REAL de un negocio que todavía no es cliente.',
    'TAREA 1 — Diagnóstico: encontrá 2 o 3 problemas CONCRETOS de su Instagram que se vean en los datos (bio sin llamado a la acción, textos sin pregunta, poca constancia, no muestra el producto, no dice qué vende, etc.). Cada problema con su evidencia (qué viste) y su solución práctica.',
    'TAREA 2 — 3 reels publicitarios para ESE negocio, cada uno atacando un problema distinto del diagnóstico. Le hablan a los CLIENTES del negocio (el dueño los publica tal cual), nunca al dueño.',
    'Reel 1: presenta el negocio y qué ofrece. Reel 2: algo útil para su público (consejos, pasos). Reel 3: pregunta o encuesta para que comenten.',
    'El diagnóstico es para el dueño y NO va en los reels: el campo «problema» de cada reel es una necesidad o duda del CLIENTE FINAL (ej.: no saber qué pedir esta noche), nunca un problema de la cuenta de Instagram (poca interacción, sin link, etc.).',
    'PROHIBIDO inventar: precios, descuentos, porcentajes, horarios, envíos, opiniones, premios o cifras. Solo lo que se desprende de la bio y sus textos; si no se sabe, hablá en general del rubro.',
    'TODOS los campos del reel son TEXTO QUE SE LEE EN PANTALLA, dirigido a los clientes del negocio. PROHIBIDO poner indicaciones de filmación o edición (cámara lenta, primer plano, mostrar el proceso, sesión de fotos, video de…).',
    'Ganchos de 3 a 9 palabras, sin saludos. Frases de 6 a 16 palabras. Sin emojis dentro del guion.',
    `Escribí TODO en ${idioma}.`,
    'Devolvé SOLO JSON válido con esta forma:',
    '{"diagnostico":{"resumen":"...","problemas":[{"problema":"...","evidencia":"...","solucion":"..."}]},',
    ' "reels":[{"titulo":"...","angulo":"qué problema resuelve","gancho":"...","problema":"...","solucion":"...","aplicacion":"...","cta":"...","mensajes":["...","..."],"items":["...","...","..."],"descripcion":"texto para publicar","hashtags":"#a #b #c"}]}'
  ].join('\n');
}

/** Limpia y controla lo que devolvió la IA. Devuelve null si no sirve (sin 3 reels con gancho, datos inventados…). */
export function normalizeAgentPlan(json) {
  const d = json?.diagnostico || json?.diagnosis || {};
  const problems = (Array.isArray(d.problemas || d.problems) ? (d.problemas || d.problems) : [])
    .map(x => ({ problem: clean(x?.problema || x?.problem, 180), evidence: clean(x?.evidencia || x?.evidence, 200), solution: clean(x?.solucion || x?.solution, 220) }))
    .filter(x => x.problem.length >= 8 && x.solution.length >= 8).slice(0, 4);
  const reels = (Array.isArray(json?.reels) ? json.reels : []).map(r => ({
    title: clean(r?.titulo || r?.title, 50),
    angle: clean(r?.angulo || r?.angle, 140),
    hook: clean(r?.gancho || r?.hook, 70),
    problem: clean(r?.problema, 160),
    solution: clean(r?.solucion, 180),
    application: clean(r?.aplicacion, 160),
    cta: clean(r?.cta, 90),
    messages: (Array.isArray(r?.mensajes) ? r.mensajes : []).map(m => clean(m, 120)).filter(Boolean).slice(0, 4),
    items: (Array.isArray(r?.items) ? r.items : []).map(m => clean(m, 40)).filter(Boolean).slice(0, 4),
    caption: clean(r?.descripcion || r?.caption, 600),
    hashtags: clean(r?.hashtags, 120).split(' ').filter(t => /^#[\p{L}\p{N}_]{2,30}$/u.test(t)).slice(0, 6).join(' ')
  })).filter(r => r.hook && words(r.hook) <= 12 && (r.solution || r.messages.length || r.items.length));
  if (reels.length < TEST_REELS) return null;
  const picked = reels.slice(0, TEST_REELS);
  const text = picked.map(r => [r.hook, r.problem, r.solution, r.application, r.cta, ...r.messages, ...r.items, r.caption].join(' ')).join(' ');
  if (INVENTED_RE.test(text)) return null;
  return { diagnosis: { summary: clean(d.resumen || d.summary, 300), problems }, reels: picked };
}

/** Plan del rubro, sin IA: mismo tono que el regalo de siempre, en formato de guion de la Fábrica. */
export function fallbackTestPlan(p = {}) {
  const { script: s, ui: u, name } = nicheScriptOf(p);
  const join = a => a.join(' ');
  return {
    diagnosis: { summary: '', problems: [] },
    reels: [
      { title: u.titles[0], angle: 'Presentar el negocio', hook: join(s.hook), problem: '', solution: name, application: '', cta: `${u.write} «${u.hi}» ${u.after}`, messages: [name], items: [], caption: `${u.cap1(name)}\n\n${s.tag}`, hashtags: s.tag },
      { title: u.titles[1], angle: 'Algo útil para su público', hook: s.tipT, problem: '', solution: s.tips.join(' · '), application: u.save, cta: u.save, messages: s.tips, items: s.tips, caption: `${u.cap2(s.tipT, s.tips)}\n\n${s.tag}`, hashtags: s.tag },
      { title: u.titles[2], angle: 'Que comenten', hook: join(s.askQ), problem: '', solution: `${s.ask[0]} / ${s.ask[1]}`, application: '', cta: join(u.comment), messages: s.ask, items: s.ask, caption: `${u.cap3(join(s.askQ), s.ask)}\n\n${s.tag}`, hashtags: s.tag }
    ]
  };
}

/**
 * Planifica los 3 reels. profile = lo que trajo el scraper ({ bio, captions, followers, postsTotal, name }).
 * cases = texto con casos reales anteriores del mismo rubro (lo que aprendió el equipo).
 */
export async function planTestReels(p = {}, { profile = {}, photosCount = 0, cases = '', llm = callFreeLlmApi } = {}) {
  const { lang, nicheKey } = nicheScriptOf(p);
  const digest = profileDigest(p, profile);
  let res = null;
  const ask = profileName => llm({
      systemPrompt: systemPrompt(lang),
      userPrompt: [
        `CUENTA DEL NEGOCIO (datos reales, no inventes nada fuera de esto):\n${JSON.stringify(digest)}`,
        `Rubro detectado: ${nicheKey}. Fotos propias disponibles para los reels: ${photosCount}.`,
        cases ? `CASOS REALES ANTERIORES DEL MISMO RUBRO (aprendé de lo que funcionó y no repitas ganchos):\n${cases}` : ''
      ].filter(Boolean).join('\n\n'),
      profile: profileName, json: true, temperature: 0.6, maxTokens: 1800, timeoutMs: 40_000
    });
  // El servicio gratuito a veces no contesta o devuelve algo que no sirve: un segundo intento con otros modelos
  let plan = null;
  for (const profileName of ['ads', 'quality']) {
    try { res = await ask(profileName); } catch { res = null; }
    plan = normalizeAgentPlan(res?.json);
    if (plan) break;
  }
  if (plan) return { source: 'ia', model: res?.model || '', lang, nicheKey, digest, ...plan };
  return { source: 'rubro', model: '', lang, nicheKey, digest, ...fallbackTestPlan(p) };
}

/**
 * Pasa un reel del plan al «idea» que entiende la Fábrica (fabrica-auto-render.mjs).
 * Va en el PRIMER clip del grupo; la Fábrica une los clips del grupo en un solo reel.
 */
export function reelToFactoryIdea(r = {}) {
  // El llamado a la acción va último en los mensajes: cuando la Fábrica une varios clips en un reel solo usa gancho, mensajes y cierre
  const body = [r.problem, ...(r.messages || []), r.application].map(m => clean(m, 120)).filter(Boolean).slice(0, 5);
  const messages = [...body, clean(r.cta, 120)].filter(Boolean);
  return {
    hook: r.hook,
    // Ninguna etapa vacía: la Fábrica rellena las vacías con frases genéricas de su biblioteca
    problem: r.problem || (r.messages || [])[0] || '',
    development: r.solution || '',
    delivery: r.application || r.solution || r.cta || '',
    reveal: r.solution || r.cta || '',
    cta: r.cta || '',
    messages,
    caption: r.caption || '',
    hashtags: r.hashtags || '',
    pillar: 'reel-de-prueba',
    contentType: 'publicitario',
    // Guion completo: la Fábrica no completa etapas con textos de su biblioteca (fabrica-auto-render.mjs)
    fullScript: true,
    question: [r.hook, ...(r.messages || []), r.cta].find(t => /\?\s*$/.test(String(t || ''))) || r.cta || '',
    commentKeyword: '',
    gift: '',
    badge: clean(r.title, 24)
  };
}
