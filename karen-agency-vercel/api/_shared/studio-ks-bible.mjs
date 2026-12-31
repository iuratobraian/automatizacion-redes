/**
 * studio-ks-bible.mjs — Biblia Operativa de Studio KS Marketing (fuente única).
 * ────────────────────────────────────────────────────────────────────────────
 * Compartido entre Puente local, Vercel Cloud y Fábrica de Reels.
 * - Definición oficial de los 7 tipos (A-G), 7 pasos narrativos, 9 preguntas de
 *   adaptación, Ficha de 13 puntos y Autocontrol de 10 puntos.
 * - Normalizador del Dossier de Nicho por cliente (datos comprobados vs hipótesis).
 * - Cálculo de balance de contenido (últimos N días) y detección de déficits.
 * - Evaluador determinista del checklist de 10 puntos (anti-humo y anti-saludos).
 * - Cadena multi-IA resiliente: Gemini (principal) -> OpenAI -> Groq -> Pollinations.
 */
import { detectUnverifiedClaims } from './claims-check.mjs';
import { normalizeBusinessInfo, newerBusinessInfo } from './business-info.mjs';

export const BIBLE_VERSION = '1.0';

export const CONTENT_TYPES_KS = [
  { code: 'A', id: 'problemas-cotidianos', shortLabel: 'Problemas', label: 'A · Problemas cotidianos', guide: 'mostrar situaciones reales y frustraciones concretas que vive el público del cliente' },
  { code: 'B', id: 'educacion', shortLabel: 'Educación', label: 'B · Educación', guide: 'explicar conceptos, procedimientos, errores frecuentes, recomendaciones y soluciones útiles' },
  { code: 'C', id: 'mitos-realidades', shortLabel: 'Mitos', label: 'C · Mitos y realidades', guide: 'cuestionar creencias populares del rubro y explicar qué sucede realmente' },
  { code: 'D', id: 'preguntas-debates', shortLabel: 'Debates', label: 'D · Preguntas y debates', guide: 'plantear un dilema o pregunta real que invite a compartir experiencias y opiniones' },
  { code: 'E', id: 'entretenimiento', shortLabel: 'Entretenimiento', label: 'E · Entretenimiento', guide: 'usar humor cercano, situaciones identificables, comparaciones o storytelling ágil' },
  { code: 'F', id: 'demostraciones', shortLabel: 'Demostraciones', label: 'F · Demostraciones', guide: 'mostrar paso a paso cómo funciona un producto, servicio, procedimiento o solución' },
  { code: 'G', id: 'historias-reales', shortLabel: 'Historias', label: 'G · Historias reales', guide: 'contar experiencias, casos reales, procesos, transformaciones y aprendizajes verificables' }
];

export const NARRATIVE_STEPS_KS = [
  '1. GANCHO: captar la atención en los primeros 2 segundos sin saludos ni frases corporativas',
  '2. PROBLEMA: presentar una situación o frustración concreta del público',
  '3. DESARROLLO: explicar por qué sucede o qué consecuencias reales tiene',
  '4. VALOR: aportar información práctica, criterio o conocimiento accionable',
  '5. SOLUCIÓN: mostrar alternativas, pasos o respuestas aplicables',
  '6. INTERACCIÓN: provocar conversación con una pregunta contextual real',
  '7. CIERRE: dejar una conclusión memorable o CTA claro'
];

export const DEFAULT_MIX_BY_NICHE = {
  estetica:     { A: 3, B: 4, C: 3, D: 2, E: 2, F: 3, G: 3 },
  gastronomia:  { A: 2, B: 2, C: 2, D: 3, E: 4, F: 4, G: 3 },
  fitness:      { A: 3, B: 4, C: 3, D: 2, E: 2, F: 3, G: 3 },
  inmobiliaria: { A: 3, B: 4, C: 3, D: 3, E: 1, F: 3, G: 3 },
  salud:        { A: 3, B: 5, C: 4, D: 2, E: 1, F: 2, G: 3 },
  servicios:    { A: 4, B: 4, C: 3, D: 2, E: 1, F: 3, G: 3 },
  ecommerce:    { A: 3, B: 2, C: 2, D: 2, E: 3, F: 5, G: 3 },
  moda:         { A: 2, B: 2, C: 2, D: 3, E: 4, F: 4, G: 3 },
  marketing:    { A: 4, B: 4, C: 3, D: 3, E: 2, F: 2, G: 2 },
  default:      { A: 3, B: 3, C: 3, D: 2, E: 3, F: 3, G: 3 }
};

export const NICHE_ADAPTATION_QUESTIONS = [
  '¿Quién va a mirar este video?',
  '¿Qué problema tiene esa persona?',
  '¿Qué sabe sobre el tema?',
  '¿Qué desconoce?',
  '¿Qué le gustaría resolver?',
  '¿Qué podría sorprenderla?',
  '¿Qué información le resultaría útil?',
  '¿Qué la motivaría a compartirlo?',
  '¿Qué pregunta podría generar conversación?'
];

export const PREPRODUCTION_SHEET_FIELDS = [
  { key: 'nicheAndAudience', num: 1, label: 'Nicho y público objetivo' },
  { key: 'topic', num: 2, label: 'Tema seleccionado' },
  { key: 'problem', num: 3, label: 'Problema que se aborda' },
  { key: 'whyItMatters', num: 4, label: 'Por qué puede interesarle al público' },
  { key: 'hook', num: 5, label: 'Gancho inicial' },
  { key: 'voiceover', num: 6, label: 'Guion completo' },
  { key: 'visualResources', num: 7, label: 'Recursos visuales necesarios' },
  { key: 'editingStyle', num: 8, label: 'Estilo de edición' },
  { key: 'onScreenTexts', num: 9, label: 'Textos en pantalla' },
  { key: 'musicNotes', num: 10, label: 'Música y efectos' },
  { key: 'interactionAndCta', num: 11, label: 'Pregunta o CTA para generar interacción' },
  { key: 'titleAndDescription', num: 12, label: 'Título y descripción' },
  { key: 'keywordsAndHashtags', num: 13, label: 'Palabras clave y hashtags' }
];

export const QUALITY_SELF_CHECK_10 = [
  { id: 'clearIdea', label: '¿Tiene una idea clara?', critical: true },
  { id: 'concreteValue', label: '¿Explica algo concreto?', critical: true },
  { id: 'solvesProblem', label: '¿Resuelve una duda o problemática?', critical: true },
  { id: 'interestingToStrangers', label: '¿Es interesante para alguien que no conoce la marca?', critical: false },
  { id: 'authenticHook', label: '¿Tiene un gancho auténtico (sin saludo corporativo)?', critical: true },
  { id: 'visualsMatch', label: '¿Las imágenes acompañan el mensaje?', critical: true },
  { id: 'reasonToWatch', label: '¿Hay una razón para seguir mirando?', critical: false },
  { id: 'sparksInteraction', label: '¿Puede generar comentarios o compartidos?', critical: false },
  { id: 'soundsNatural', label: '¿Suena natural?', critical: false },
  { id: 'humanNotAd', label: '¿Parece contenido para personas y no un anuncio disfrazado?', critical: true }
];

export const CORPORATE_GREETING_RE = /^\s*(hola(\s+a\s+todos|\s+gente|\s+amigos)?|buen(os|as)\s+(d[ií]as|tardes|noches)|bienvenid[oa]s|qu[eé]\s+tal|somos\s+[a-z0-9]|en\s+este\s+video\s+te\s+vamos\s+a\s+contar|hoy\s+te\s+traemos|desde\s+nuestr[oa]\s+(empresa|estudio|marca))\b/i;

export const EMPTY_FILLER_RE = /(el [eé]xito comienza cuando|invertir en vos|cree en vos mismo|todo depende de tu actitud|sue[ñn]a en grande|el l[ií]mite sos vos|el secreto del [eé]xito|lluvia de reaccion|esto (te )?va a cambiar(te)? la vida|no vas a creer (esto|lo que)|se volvi[oó] viral|esto (lo )?cambia todo|f[oó]rmula m[aá]gica|resultados garantizados)/i;

const AD_ONLY_RE = /\b(compr[aá]\s+ya|aprovech[aá]\s+esta\s+promo|descuento\s+imperdible|2x1\s+solo\s+hoy|somos\s+l[ií]deres|la\s+mejor\s+calidad\s+al\s+mejor\s+precio)\b/i;

function clipStr(v, max = 200) {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanStringList(input, { maxItems = 12, maxLen = 200 } = {}) {
  const raw = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/\r?\n|;|•/)
      : [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const clean = clipStr(item, maxLen).replace(/^[-*•\d.)\s]+/, '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function resolveNicheMixKey(niche = '') {
  const hay = String(niche || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/estet|bellez|skin|unas|peluq|spa|cosmet|depil|lash/.test(hay)) return 'estetica';
  if (/gastro|restaur|cafe|pizza|burger|comida|bar\b|panad|sushi|cocina|helad/.test(hay)) return 'gastronomia';
  if (/fit|gym|entren|pilates|yoga|crossfit|deport/.test(hay)) return 'fitness';
  if (/inmob|propied|real estate|alquil|depto|arquitect|construct/.test(hay)) return 'inmobiliaria';
  if (/salud|medic|odont|clinic|kinesi|psicol|terap/.test(hay)) return 'salud';
  if (/abogad|contad|consultor|estudio|tecnic|plomer|electric|servic|oficio/.test(hay)) return 'servicios';
  if (/ecom|tienda online|tiendacloud|catalogo|mayorista/.test(hay)) return 'ecommerce';
  if (/moda|ropa|indument|calzado|boutique|showroom/.test(hay)) return 'moda';
  if (/market|agencia|redes|social|publicidad/.test(hay)) return 'marketing';
  return 'default';
}

export function normalizeContentTypeCode(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/^([A-G])\b/i);
  if (m) return m[1].toUpperCase();
  const low = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const found = CONTENT_TYPES_KS.find(t =>
    low.includes(t.id.replace('-', ' ')) ||
    low.includes(t.shortLabel.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  );
  return found ? found.code : '';
}

/**
 * Historias reales que contó el cliente (una por línea). No se cortan en «;» ni «•» como las otras listas
 * porque una anécdota puede tenerlos. Nunca las genera la IA: solo el cliente o el equipo.
 */
function cleanStoryList(input) {
  const raw = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/\r?\n/) : [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const clean = clipStr(item, 400).replace(/^[-*•]\s*/, '').trim();
    if (clean.length < 15 || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

export function normalizeNicheDossier(raw = {}, { niche = '', preserveExisting = null } = {}) {
  const base = raw && typeof raw === 'object' ? raw : {};
  const prev = preserveExisting && typeof preserveExisting === 'object' ? preserveExisting : {};
  const mixKey = resolveNicheMixKey(niche);
  const defaultTargets = DEFAULT_MIX_BY_NICHE[mixKey] || DEFAULT_MIX_BY_NICHE.default;

  const rawTargets = base.contentMixTargets && typeof base.contentMixTargets === 'object'
    ? base.contentMixTargets
    : (prev.contentMixTargets || {});
  const contentMixTargets = {};
  for (const t of CONTENT_TYPES_KS) {
    const val = Number(rawTargets[t.code]);
    contentMixTargets[t.code] = Number.isFinite(val) && val >= 0 && val <= 30 ? Math.round(val) : defaultTargets[t.code];
  }

  const rawVoice = base.voiceAndLimits && typeof base.voiceAndLimits === 'object'
    ? base.voiceAndLimits
    : (prev.voiceAndLimits || {});

  const rawSeries = Array.isArray(base.recurringSeries)
    ? base.recurringSeries
    : (Array.isArray(prev.recurringSeries) ? prev.recurringSeries : []);
  const recurringSeries = rawSeries
    .filter(s => s && typeof s === 'object' && clipStr(s.title, 80))
    .slice(0, 10)
    .map((s, idx) => ({
      id: clipStr(s.id, 40) || `ser_${idx + 1}`,
      title: clipStr(s.title, 80),
      premise: clipStr(s.premise, 220),
      recurringElement: clipStr(s.recurringElement, 160),
      episodesCount: Math.max(0, Math.round(Number(s.episodesCount) || 0)),
      nextEpisodeIdea: clipStr(s.nextEpisodeIdea, 180)
    }));

  return {
    version: BIBLE_VERSION,
    verifiedFacts: cleanStringList(base.verifiedFacts ?? prev.verifiedFacts, { maxItems: 16, maxLen: 220 }),
    creativeHypotheses: cleanStringList(base.creativeHypotheses ?? prev.creativeHypotheses, { maxItems: 16, maxLen: 220 }),
    painPoints: cleanStringList(base.painPoints ?? prev.painPoints),
    frequentQuestions: cleanStringList(base.frequentQuestions ?? prev.frequentQuestions),
    commonMistakes: cleanStringList(base.commonMistakes ?? prev.commonMistakes),
    industryMyths: cleanStringList(base.industryMyths ?? prev.industryMyths),
    debateTopics: cleanStringList(base.debateTopics ?? prev.debateTopics),
    currentTrends: cleanStringList(base.currentTrends ?? prev.currentTrends),
    priorityOffers: cleanStringList(base.priorityOffers ?? prev.priorityOffers),
    realStories: cleanStoryList(base.realStories ?? prev.realStories),
    voiceAndLimits: {
      tone: clipStr(rawVoice.tone ?? '', 180),
      vocabulary: clipStr(rawVoice.vocabulary ?? '', 220),
      humorStyle: clipStr(rawVoice.humorStyle ?? '', 160),
      neverSay: cleanStringList(rawVoice.neverSay, { maxItems: 12, maxLen: 140 })
    },
    recurringSeries,
    contentMixTargets,
    // Datos de contacto del negocio (Panel Cliente → «Datos de tu negocio»): ver business-info.mjs
    business: normalizeBusinessInfo(newerBusinessInfo(base.business, prev.business)),
    sources: cleanStringList(base.sources ?? prev.sources, { maxItems: 10, maxLen: 80 }),
    clientCompletedAt: base.clientCompletedAt || prev.clientCompletedAt || '',
    researchedAt: base.researchedAt || prev.researchedAt || '',
    researchProvider: clipStr(base.researchProvider || prev.researchProvider || '', 60),
    updatedAt: new Date().toISOString()
  };
}

/** Fusiona las respuestas reales que cargó el cliente desde /client sin pisar investigación previa. */
export function mergeClientSelfProfileIntoDossier(existingDossier = {}, clientInput = {}, niche = '') {
  const prev = normalizeNicheDossier(existingDossier, { niche });
  const c = clientInput && typeof clientInput === 'object' ? clientInput : {};
  // Tarjeta «Datos de tu negocio» sola: no se tocan las respuestas de la ficha (si no, se borraban sus hechos)
  if (c.business && typeof c.business === 'object' && Object.keys(c).every(k => k === 'business')) {
    return normalizeNicheDossier({ ...prev, business: normalizeBusinessInfo(c.business, prev.business) }, { niche });
  }

  const freq = cleanStringList(c.frequentQuestions);
  const pains = cleanStringList(c.painPoints);
  const mistakes = cleanStringList(c.commonMistakes);
  const myths = cleanStringList(c.industryMyths);
  const debates = cleanStringList(c.debateTopics);
  const offers = cleanStringList(c.priorityOffers);
  const neverSay = cleanStringList(c.neverSay, { maxItems: 12, maxLen: 140 });
  const stories = cleanStoryList(c.realStories);
  const extra = clipStr(c.extraNotes, 240);

  const clientFacts = [
    ...freq.slice(0, 3).map(q => `[Cliente · Pregunta frecuente] ${q}`),
    ...pains.slice(0, 3).map(p => `[Cliente · Dolor real] ${p}`),
    ...offers.slice(0, 2).map(o => `[Cliente · Oferta prioritaria] ${o}`),
    ...(extra ? [`[Cliente · Nota] ${extra}`] : [])
  ];

  // Conserva hechos previos que no sean los autogenerados del cliente anterior y antepone los nuevos
  const nonClientPrevFacts = prev.verifiedFacts.filter(f => !f.startsWith('[Cliente ·'));

  return normalizeNicheDossier({
    ...prev,
    verifiedFacts: [...clientFacts, ...nonClientPrevFacts],
    frequentQuestions: [...freq, ...prev.frequentQuestions],
    painPoints: [...pains, ...prev.painPoints],
    commonMistakes: [...mistakes, ...prev.commonMistakes],
    industryMyths: [...myths, ...prev.industryMyths],
    debateTopics: [...debates, ...prev.debateTopics],
    priorityOffers: [...offers, ...prev.priorityOffers],
    // El portal manda la lista completa: si el cliente borró una historia, se borra
    realStories: c.realStories !== undefined ? stories : prev.realStories,
    voiceAndLimits: {
      ...prev.voiceAndLimits,
      neverSay: [...neverSay, ...(prev.voiceAndLimits?.neverSay || [])]
    },
    // «Datos de tu negocio»: solo se reemplazan si el Panel los mandó (la ficha de preguntas no los trae)
    business: c.business && typeof c.business === 'object' ? normalizeBusinessInfo(c.business, prev.business) : prev.business,
    sources: ['Cliente (portal)', ...(prev.sources || [])],
    clientCompletedAt: new Date().toISOString()
  }, { niche });
}

export function formatDossierForPrompt(client = {}) {
  const d = client?.nicheDossier;
  if (!d || typeof d !== 'object') return '';
  const lines = [];
  if (d.verifiedFacts?.length) lines.push(`Datos comprobados del cliente: ${d.verifiedFacts.slice(0, 5).join(' | ')}`);
  if (d.painPoints?.length) lines.push(`Dolores reales del público: ${d.painPoints.slice(0, 5).join(' | ')}`);
  if (d.frequentQuestions?.length) lines.push(`Preguntas frecuentes reales: ${d.frequentQuestions.slice(0, 5).join(' | ')}`);
  if (d.commonMistakes?.length) lines.push(`Errores comunes de su público: ${d.commonMistakes.slice(0, 4).join(' | ')}`);
  if (d.industryMyths?.length) lines.push(`Mitos del rubro a desmentir: ${d.industryMyths.slice(0, 4).join(' | ')}`);
  if (d.debateTopics?.length) lines.push(`Temas de debate: ${d.debateTopics.slice(0, 3).join(' | ')}`);
  if (d.priorityOffers?.length) lines.push(`Ofertas/servicios prioritarios: ${d.priorityOffers.slice(0, 3).join(' | ')}`);
  if (d.realStories?.length) {
    lines.push(`Historias reales del cliente (son las ÚNICAS anécdotas permitidas; contalas tal cual, sin agregar nombres, cifras ni resultados): ${d.realStories.slice(0, 5).map(s => `«${s}»`).join(' | ')}`);
  }
  if (d.voiceAndLimits?.vocabulary) lines.push(`Vocabulario del nicho: ${d.voiceAndLimits.vocabulary}`);
  if (d.voiceAndLimits?.neverSay?.length) lines.push(`PROHIBIDO DECIR en esta marca: ${d.voiceAndLimits.neverSay.join(', ')}`);
  if (d.recurringSeries?.length) {
    lines.push(`Series activas: ${d.recurringSeries.slice(0, 3).map(s => `"${s.title}" (${s.premise || s.nextEpisodeIdea || 'continuidad'})`).join(' | ')}`);
  }
  return lines.join('\n').slice(0, 1500);
}

export function computeContentTypeBalance(posts = [], targets = null, { days = 30, niche = '', now = Date.now() } = {}) {
  const mixKey = resolveNicheMixKey(niche);
  const targetMap = targets && typeof targets === 'object'
    ? targets
    : (DEFAULT_MIX_BY_NICHE[mixKey] || DEFAULT_MIX_BY_NICHE.default);
  const cutoff = now - days * 24 * 3600_000;
  const counts = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, G: 0 };
  let total = 0;

  for (const p of (Array.isArray(posts) ? posts : [])) {
    if (!p || p.status === 'discarded') continue;
    const ts = p.publishedAt || p.scheduledAt || p.createdAt;
    if (ts && new Date(ts).getTime() < cutoff) continue;
    const code = normalizeContentTypeCode(p.contentType || p.productionSheet?.contentType || '');
    if (code && counts[code] !== undefined) {
      counts[code]++;
      total++;
    }
  }

  const deficits = CONTENT_TYPES_KS.map(t => {
    const target = Number(targetMap[t.code] ?? 3);
    const done = counts[t.code] || 0;
    return {
      code: t.code,
      label: t.label,
      shortLabel: t.shortLabel,
      done,
      target,
      missing: Math.max(0, target - done)
    };
  }).sort((a, b) => b.missing - a.missing || a.done - b.done);

  return {
    windowDays: days,
    total,
    counts,
    targets: targetMap,
    deficits,
    recommendedNext: deficits.filter(d => d.missing > 0).map(d => d.code)
  };
}

/**
 * @param {object} script
 * @param {{ verifiedFacts?: string[] }} [opts] datos comprobados del dossier: las cifras que
 *   figuran ahí se aceptan; anécdotas de clientes y cifras sueltas ponen el semáforo en rojo.
 */
export function evaluateBibleChecklist10(script = {}, { verifiedFacts = [] } = {}) {
  const hook = String(script.hook || script.gancho || '').trim();
  const hook2 = String(script.hook2 || script.gancho2 || '').trim();
  const reveal = String(script.reveal || script.revelacion || '').trim();
  const problem = String(script.problem || script.problema || '').trim();
  const development = String(script.development || script.desarrollo || '').trim();
  const value = String(script.value || script.valor || '').trim();
  const solution = String(script.solution || script.solucion || '').trim();
  const question = String(script.question || script.preguntaInteraccion || '').trim();
  const cta = String(script.cta || '').trim();
  const visuals = String(script.visualResources || script.recursosVisuales || script.editingStyle || '').trim();
  const msgs = Array.isArray(script.messages || script.mensajes) ? (script.messages || script.mensajes).filter(Boolean) : [];
  const scenes = Array.isArray(script.scenes || script.escenas) ? (script.scenes || script.escenas) : [];

  const combinedText = `${hook} ${hook2} ${reveal} ${value} ${solution}`.trim();
  const hookWords = hook.split(/\s+/).filter(Boolean).length;
  const hasEmptyFiller = EMPTY_FILLER_RE.test(combinedText);
  const startsWithGreeting = CORPORATE_GREETING_RE.test(hook);
  const looksPureAd = AD_ONLY_RE.test(combinedText) && !problem && !value;
  const claims = detectUnverifiedClaims(script, verifiedFacts);
  const hasInventedClaims = !claims.ok;

  const results = {
    clearIdea: Boolean(hook && reveal && !hasEmptyFiller),
    concreteValue: Boolean((reveal.length >= 45 || value.length >= 40 || solution.length >= 40) && !hasEmptyFiller),
    solvesProblem: Boolean(problem.length >= 20 || /\?|error|mito|evit|problema|por qu[eé]|c[oó]mo/i.test(hook)),
    interestingToStrangers: Boolean(hook && !/^\s*(somos|nuestro|en\s+[a-z]+\s+ofrecemos)/i.test(hook) && !looksPureAd),
    authenticHook: Boolean(hook && !startsWithGreeting && hookWords >= 3 && hookWords <= 18),
    visualsMatch: Boolean(visuals.length >= 10 || scenes.length >= 2 || msgs.length >= 2),
    reasonToWatch: Boolean(hook2 || msgs.length >= 2 || development.length >= 20),
    sparksInteraction: Boolean(question.length >= 10 || /[?¿]|coment[aá]|contanos|eleg[ií]|vos/i.test(cta || reveal)),
    soundsNatural: Boolean(!hasEmptyFiller && !hasInventedClaims && !/!{3,}/.test(combinedText) && hook.toUpperCase() !== hook),
    humanNotAd: Boolean(!looksPureAd && !hasEmptyFiller && !hasInventedClaims)
  };

  const items = QUALITY_SELF_CHECK_10.map(q => ({
    ...q,
    ok: Boolean(results[q.id])
  }));
  const passedCount = items.filter(i => i.ok).length;
  const criticalFailed = items.filter(i => i.critical && !i.ok).map(i => i.id);
  const warnings = items.filter(i => !i.ok).map(i => i.label);
  if (hasInventedClaims) warnings.unshift(`Dato no comprobado: ${claims.issues.map(x => `«${x.text}»`).join(', ')}`);

  let status = 'green';
  if (hasEmptyFiller || hasInventedClaims || criticalFailed.length >= 2 || passedCount < 6) status = 'red';
  else if (criticalFailed.length >= 1 || passedCount < 9) status = 'yellow';

  return {
    items,
    passedCount,
    total: 10,
    criticalFailed,
    warnings,
    unverifiedClaims: claims.issues,
    status,
    passed: status !== 'red' && criticalFailed.length === 0
  };
}

export function extractJsonRobust(text, expectArray = false) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : raw).trim();
  const primaryOpen = expectArray ? '[' : '{';
  const primaryClose = expectArray ? ']' : '}';
  let start = body.indexOf(primaryOpen);
  let end = body.lastIndexOf(primaryClose);
  if (start < 0 || end <= start) {
    start = body.search(/[[{]/);
    if (start < 0) throw new Error('La IA no devolvió JSON válido');
    const close = body[start] === '{' ? '}' : ']';
    end = body.lastIndexOf(close);
  }
  return JSON.parse(body.slice(start, end + 1));
}

/**
 * Cadena multi-IA resiliente:
 * 1) Gemini liviano primero (flash-lite-latest -> 3.1-flash-lite -> 3.5-flash-lite -> 2.5-flash): más cupo gratis
 * 2) OpenAI (gpt-4o-mini, si hay OPENAI_API_KEY)
 * 3) Groq (llama-3.3-70b-versatile, si hay GROQ_API_KEY)
 * 4) Pollinations AI (gratuita sin clave, respaldo final)
 */
/** Modelos Gemini en orden: los livianos primero (más cupo gratis); el 2.5-flash queda de último recurso. */
export const STUDIO_GEMINI_MODELS = ['gemini-flash-lite-latest', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];
/**
 * Para reescribir guiones que el juez rechazó: modelos completos (escriben mejor que los livianos).
 * Si uno no existe o no tiene cupo, sigue con el próximo; los livianos quedan de respaldo.
 */
export const SCRIPT_WRITER_MODELS = ['gemini-3.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];
/** La API gratis de Pollinations rechaza prompts de más de ~16.000 caracteres. */
const POLLINATIONS_PROMPT_LIMIT = 14_000;

export async function callStudioAiJson({
  prompt,
  systemPrompt = '',
  expectArray = false,
  temperature = 0.7,
  maxOutputTokens = 4096,
  geminiKey = '',
  openAiKey = '',
  groqKey = '',
  fetchImpl = fetch,
  timeoutMs = 45_000,
  // Lista de modelos Gemini a probar en orden (por defecto los livianos)
  models = STUDIO_GEMINI_MODELS
} = {}) {
  const errors = [];
  const gKey = geminiKey || (typeof process !== 'undefined' ? (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '') : '');
  const oKey = openAiKey || (typeof process !== 'undefined' ? (process.env.OPENAI_API_KEY || '') : '');
  const qKey = groqKey || (typeof process !== 'undefined' ? (process.env.GROQ_API_KEY || '') : '');

  const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;

  // En local, usar primero el pool de FreeLLMAPI (rotación de todas las cuentas).
  // Import dinámico dentro de try/catch para no romper despliegues en Vercel ni mocks de tests.
  if (
    typeof process !== 'undefined' &&
    !process.env.VERCEL &&
    fetchImpl === fetch &&
    String(process.env.DISABLE_FREELLMAPI || '') !== '1'
  ) {
    try {
      const { callFreeLlmApi } = await import('../../../llm-router.mjs');
      const pooled = await callFreeLlmApi({
        systemPrompt,
        userPrompt: prompt,
        profile: 'quality',
        temperature,
        maxTokens: maxOutputTokens,
        json: true,
        timeoutMs: Math.min(timeoutMs, 60_000)
      });
      if (pooled?.text) {
        const parsed = extractJsonRobust(pooled.text, expectArray);
        return { data: parsed, text: pooled.text, provider: 'FreeLLMAPI Pool', model: pooled.model, fallbackUsed: false };
      }
    } catch (e) {
      errors.push(`FreeLLMAPI Pool: ${e.message}`);
    }
  }

  if (gKey) {
    for (const model of (Array.isArray(models) && models.length ? models : STUDIO_GEMINI_MODELS)) {
      try {
        const res = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(gKey)}`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            signal: AbortSignal.timeout(timeoutMs),
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
              generationConfig: {
                temperature,
                maxOutputTokens,
                responseMimeType: 'application/json'
              }
            })
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          errors.push(`Gemini(${model}) ${res.status}: ${data?.error?.message || 'error'}`);
          continue;
        }
        const text = (data?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
        const parsed = extractJsonRobust(text, expectArray);
        return { data: parsed, text, provider: 'Gemini', model, fallbackUsed: false };
      } catch (e) {
        errors.push(`Gemini(${model}): ${e.message}`);
      }
    }
  }

  const openAiCompatibleProviders = [
    oKey ? {
      provider: 'OpenAI',
      model: 'gpt-4o-mini',
      url: 'https://api.openai.com/v1/chat/completions',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${oKey}` }
    } : null,
    qKey ? {
      provider: 'Groq',
      model: 'llama-3.3-70b-versatile',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${qKey}` }
    } : null,
    String(fullPrompt || '').length <= POLLINATIONS_PROMPT_LIMIT ? {
      provider: 'Pollinations IA',
      model: 'openai',
      url: 'https://text.pollinations.ai/openai',
      headers: { 'content-type': 'application/json' }
    } : null
  ].filter(Boolean);

  for (const p of openAiCompatibleProviders) {
    try {
      const sys = systemPrompt || `Respondé SOLO con ${expectArray ? 'un array JSON válido' : 'un objeto JSON válido'}, sin markdown ni explicaciones.`;
      const res = await fetchImpl(p.url, {
        method: 'POST',
        headers: p.headers,
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          model: p.model,
          temperature,
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: prompt }
          ]
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        errors.push(`${p.provider}(${p.model}) ${res.status}: ${data?.error?.message || 'error'}`);
        continue;
      }
      const text = data?.choices?.[0]?.message?.content || '';
      const parsed = extractJsonRobust(text, expectArray);
      return { data: parsed, text, provider: p.provider, model: p.model, fallbackUsed: true };
    } catch (e) {
      errors.push(`${p.provider}(${p.model}): ${e.message}`);
    }
  }

  throw new Error(`Ninguna IA pudo responder: ${errors.slice(0, 4).join(' | ')}`);
}

export function buildDossierResearchPrompt(client = {}, { recentComments = [], recentDms = [] } = {}) {
  const existingFacts = client?.nicheDossier?.verifiedFacts || [];
  const realSignals = [
    client.businessName ? `Negocio: ${client.businessName}` : '',
    client.niche || client.industry ? `Rubro/Nicho: ${client.niche || client.industry}` : '',
    client.brandTone ? `Tono: ${client.brandTone}` : '',
    client.targetAudience ? `Público objetivo: ${client.targetAudience}` : '',
    client.city || client.location ? `Ubicación: ${client.city || client.location}` : '',
    client.description ? `Descripción: ${String(client.description).slice(0, 300)}` : '',
    client.aiContentBrief ? `Indicaciones de la marca: ${String(client.aiContentBrief).slice(0, 300)}` : '',
    existingFacts.length ? `Datos ya confirmados por el cliente: ${existingFacts.slice(0, 6).join(' | ')}` : '',
    recentComments.length ? `Comentarios reales recientes: ${recentComments.slice(0, 6).join(' | ')}` : '',
    recentDms.length ? `Consultas reales por DM: ${recentDms.slice(0, 6).join(' | ')}` : ''
  ].filter(Boolean).join('\n');

  return `Sos el Estratega Jefe de Investigación de Studio KS Marketing (Sección 1 y 9 de la Biblia).
Analizá este cliente y armá su Dossier de Investigación de Nicho en español rioplatense.

DATOS DEL CLIENTE:
${realSignals}

REGLAS ESTRICTAS:
1. NO inventes cifras, estadísticas, estudios ni testimonios falsos.
2. En "verifiedFacts" poné ÚNICAMENTE hechos reales que figuren explícitamente en los DATOS DEL CLIENTE (servicios, ubicación, dudas reales de sus DMs/comentarios).
3. En "creativeHypotheses" poné las hipótesis sobre dolores, mitos o tendencias que el equipo debería validar con el cliente o en sus redes.
4. Respondé las 9 preguntas implícitas de adaptación al nicho en listas concretas y accionables (nada de frases motivacionales vacías).
5. Proponé 2 series recurrentes ("recurringSeries") pensadas específicamente para este negocio.

Respondé SOLO este JSON válido:
{
  "verifiedFacts": ["..."],
  "creativeHypotheses": ["..."],
  "painPoints": ["4 a 7 dolores concretos del público"],
  "frequentQuestions": ["4 a 7 preguntas reales que hace su público"],
  "commonMistakes": ["3 a 5 errores frecuentes que comete su público"],
  "industryMyths": ["3 a 5 mitos populares del rubro"],
  "debateTopics": ["3 a 4 temas que generan opiniones divididas o charla"],
  "currentTrends": ["2 a 4 formatos o temas actuales del nicho"],
  "priorityOffers": ["productos o servicios reales del cliente a destacar"],
  "voiceAndLimits": {
    "tone": "cómo debe sonar la marca",
    "vocabulary": "palabras y expresiones naturales del rubro",
    "humorStyle": "qué tipo de humor funciona o si conviene evitarlo",
    "neverSay": ["promesas o frases prohibidas"]
  },
  "recurringSeries": [
    { "title": "Nombre de la serie", "premise": "de qué trata", "recurringElement": "personaje o escenario fijo", "nextEpisodeIdea": "idea del episodio 1" }
  ],
  "sources": ["Cliente", "Google", "Instagram", "TikTok"]
}`;
}

export function fallbackResearchDossier(client = {}) {
  const niche = client.niche || client.industry || 'tu rubro';
  const biz = client.businessName || 'la marca';
  return normalizeNicheDossier({
    verifiedFacts: [
      `${biz} trabaja en el rubro ${niche}${client.city || client.location ? ` (${client.city || client.location})` : ''}.`,
      ...(client.targetAudience ? [`Público declarado: ${client.targetAudience}`] : [])
    ],
    creativeHypotheses: [
      `Validar con ${biz} cuáles son las 3 consultas que más se repiten por WhatsApp esta semana.`,
      `Probar contenido de Mitos vs. Realidades y Errores frecuentes en ${niche} para medir comentarios.`
    ],
    painPoints: [
      `Falta de claridad al elegir un servicio o producto confiable en ${niche}`,
      `Miedo a perder tiempo o dinero por malas experiencias previas`,
      `Dudas sobre cómo empezar o qué revisar antes de decidir`
    ],
    frequentQuestions: [
      `¿Cómo funciona el proceso en ${biz} y cuánto tiempo lleva?`,
      `¿Qué conviene tener en cuenta antes de contratar o comprar en ${niche}?`,
      `¿Cuál es la diferencia entre las opciones disponibles?`
    ],
    commonMistakes: [
      `Decidir solo por precio sin revisar qué incluye el servicio`,
      `Improvisar soluciones caseras antes de consultar a un profesional`
    ],
    industryMyths: [
      `Creer que todas las opciones en ${niche} dan el mismo resultado`,
      `Pensar que resolverlo bien siempre es complicado`
    ],
    debateTopics: [
      `¿Priorizás rapidez o detalle a la hora de elegir en ${niche}?`,
      `¿Qué es lo que más valorás de la atención en ${niche}?`
    ],
    currentTrends: [
      `Videos de detrás de escena mostrando el proceso real sin filtros`,
      `Respuestas directas a preguntas reales de clientes`
    ],
    voiceAndLimits: {
      tone: client.brandTone || 'cercano, claro y profesional',
      vocabulary: `Términos cotidianos de ${niche} sin tecnicismos innecesarios`,
      humorStyle: 'situaciones cotidianas identificables sin ridiculizar al cliente',
      neverSay: ['resultados garantizados', 'fórmula mágica', 'el éxito comienza cuando invertís en vos']
    },
    recurringSeries: [
      {
        title: `Lo que nadie te cuenta de ${niche}`,
        premise: 'Desmentir mitos y explicar decisiones reales paso a paso',
        recurringElement: 'Escenario real del negocio y ejemplo concreto en cada episodio',
        nextEpisodeIdea: 'El error más común antes de pedir asesoramiento'
      }
    ],
    sources: ['Perfil del cliente', 'Plantilla Studio KS'],
    researchedAt: new Date().toISOString(),
    researchProvider: 'Plantilla local Studio KS'
  }, { niche, preserveExisting: client.nicheDossier });
}
