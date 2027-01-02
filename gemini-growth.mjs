/**
 * gemini-growth.mjs — Gemini como director creativo de la agencia.
 * ─────────────────────────────────────────────────────────────
 * 1. analyzeClientVideo: Gemini VE el video del cliente (imagen + audio) y escribe un guion
 *    que habla de lo que realmente se muestra, elige el mejor tramo y propone caption/hashtags.
 * 2. reviewRenderedReel: Gemini revisa el reel ya armado y le pone puntaje (0-100) con motivos.
 * 3. buildGrowthInsights: con las métricas reales de cada reel, Gemini explica qué funcionó
 *    y deja reglas que se usan en los próximos guiones (ganchos, temas, plantillas, horarios).
 *
 * Reglas: nunca inventar cifras, testimonios ni resultados; español rioplatense; sin emojis en
 * el texto de pantalla. Los videos se mandan como versión liviana (360 px, máx. 60 s) para que
 * la consulta sea rápida y barata.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import {
  formatDossierForPrompt,
  normalizeContentTypeCode,
  QUALITY_SELF_CHECK_10,
  callStudioAiJson
} from './karen-agency-vercel/api/_shared/studio-ks-bible.mjs';
import { callFreeLlmApi, isTextOnlyGeminiParts } from './llm-router.mjs';
import { geminiTextModels, shouldTryNextModel, isRetiredModelError, isModelRetired, markModelRetired } from './gemini-models.mjs';
import { getRecentLearnedRules } from './agency-ai-bible.mjs';
import { businessBriefForPrompt, normalizeContentPurpose, reelsForDuration } from './karen-agency-vercel/api/_shared/business-info.mjs';
import { DEFAULT_EVOLUTION_PATH, ruleSimilarity } from './evolution-memory.mjs';
import { performanceScore, normalizeViral, calibrateViralWeights, viralScore, accountViralHistoryBlock } from './reel-viral-score.mjs';
import {
  HOOK_FORMULAS, pickBestHook, cleanAiTextEs, captionPreview, withCaptionFirstLine, closesTheLoop
} from './karen-agency-vercel/api/_shared/reel-copy.mjs';

// ── Lecciones de calidad por cuenta ────────────────────────────
// Cada vez que la revisión de Gemini reprueba una pieza, sus problemas quedan anotados por cuenta (los parecidos
// se suman). El próximo guion recibe los errores que más se repitieron como "no repetir". Archivo propio
// (.agent/quality-lessons.json) para no desplazar las reglas que enseñó el dueño en la memoria de evolución.
const LESSONS_PATH = path.join(path.dirname(DEFAULT_EVOLUTION_PATH), 'quality-lessons.json');
const readLessons = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { return {}; } };

export function recordQualityLessons({ clientId, problems = [], format = 'reel', filePath = LESSONS_PATH, now = new Date() } = {}) {
  const id = String(clientId || '').trim();
  const list = (Array.isArray(problems) ? problems : []).map(p => clip(String(p || '').replace(/\s+/g, ' '), 200)).filter(p => p.length > 12).slice(0, 3);
  if (!id || !list.length) return 0;
  const state = readLessons(filePath);
  const lessons = Array.isArray(state[id]) ? state[id] : [];
  const at = now.toISOString();
  for (const text of list) {
    const same = lessons.find(l => ruleSimilarity(l.text, text) >= 0.42);
    if (same) { same.hits = (Number(same.hits) || 1) + 1; same.updatedAt = at; same.formats = [...new Set([...(same.formats || []), format])]; }
    else lessons.push({ text, hits: 1, formats: [format], createdAt: at, updatedAt: at });
  }
  state[id] = lessons.sort((a, b) => (b.hits - a.hits) || String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 40);
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, filePath);
  } catch {}
  return list.length;
}

/** Los errores que más se repitieron en la cuenta en los últimos 30 días (para meterlos en el guion). */
export function qualityLessonsFor(clientId, { limit = 5, filePath = LESSONS_PATH, now = Date.now() } = {}) {
  const lessons = readLessons(filePath)[String(clientId || '').trim()] || [];
  return lessons.filter(l => now - Date.parse(l.updatedAt || 0) < 30 * 86400_000).slice(0, limit).map(l => l.text);
}

const execFileAsync = promisify(execFile);
export const GEMINI_MODEL = 'gemini-2.5-flash';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_INLINE_BYTES = 18 * 1024 * 1024;

// ── Utilidades ──────────────────────────────────────────────────
export function extractJson(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : raw;
  const start = body.search(/[[{]/);
  if (start < 0) throw new Error('Gemini no devolvió JSON');
  const open = body[start];
  const close = open === '{' ? '}' : ']';
  const end = body.lastIndexOf(close);
  return JSON.parse(body.slice(start, end + 1));
}

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const noEmoji = s => String(s || '').replace(/\p{Extended_Pictographic}|️/gu, '').replace(/\s+/g, ' ').trim();

async function callGeminiWithMeta({ apiKey, parts, temperature = 0.7, fetchImpl = fetch, timeoutMs = 120_000 }) {
  if (fetchImpl === fetch && isTextOnlyGeminiParts(parts)) {
    const pooled = await callFreeLlmApi({
      userPrompt: parts.map((p) => p.text).join('\n\n'),
      profile: 'quality',
      temperature,
      json: true,
      timeoutMs: Math.min(timeoutMs, 60_000)
    });
    if (pooled?.json) return { data: pooled.json, model: `freellmapi:${pooled.model}` };
  }
  if (!apiKey) throw new Error('Falta GEMINI_API_KEY');
  const pool = geminiTextModels();
  const candidates = isModelRetired(GEMINI_MODEL) ? pool : [GEMINI_MODEL, ...pool.filter(m => m !== GEMINI_MODEL)];
  const totalBudgetMs = Math.max(timeoutMs, Math.min(timeoutMs * 1.5, 180_000));
  const deadline = Date.now() + totalBudgetMs;
  let lastErr = null;
  for (const model of candidates) {
    const remaining = deadline - Date.now();
    if (remaining < 2_000) break;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(timeoutMs, remaining));
    try {
      const res = await fetchImpl(`${API}/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature, responseMimeType: 'application/json' }
        })
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = payload?.error?.message || 'error';
        lastErr = new Error(`Gemini ${res.status}: ${msg}`);
        if (isRetiredModelError(res.status, msg)) markModelRetired(model);
        if (shouldTryNextModel(res.status, msg)) continue;
        throw lastErr;
      }
      const text = (payload.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
      return { data: extractJson(text), model };
    } catch (err) {
      lastErr = err;
      if (err?.name === 'AbortError' || /timeout|aborted|fetch failed/i.test(String(err?.message || ''))) continue;
      if (/Gemini \d{3}:/.test(String(err?.message || ''))) throw err;
      // Si devolvió JSON inválido o truncado, probamos el siguiente modelo antes de rendirnos
      if (err instanceof SyntaxError || /JSON/i.test(String(err?.message || ''))) continue;
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('Gemini no respondió con ningún modelo disponible');
}

export async function callGemini(opts) {
  const { data } = await callGeminiWithMeta(opts);
  return data;
}

/** Versión liviana del video para mandar a Gemini (360 px de ancho, 60 s máx., audio mono). */
export async function makeVideoProxy(inputPath, { maxSeconds = 60 } = {}) {
  const out = path.join(os.tmpdir(), `gem_proxy_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}.mp4`);
  await execFileAsync('ffmpeg', [
    '-v', 'error', '-y', '-i', inputPath, '-t', String(maxSeconds),
    '-vf', 'scale=360:-2,fps=12', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '32',
    '-c:a', 'aac', '-ac', '1', '-b:a', '48k', '-movflags', '+faststart', out
  ], { timeout: 180_000 });
  return out;
}

async function videoPart(filePath) {
  const proxy = await makeVideoProxy(filePath);
  try {
    const buf = fs.readFileSync(proxy);
    if (buf.length > MAX_INLINE_BYTES) throw new Error('El video liviano sigue siendo muy pesado para Gemini');
    return { inline_data: { mime_type: 'video/mp4', data: buf.toString('base64') } };
  } finally {
    try { fs.unlinkSync(proxy); } catch {}
  }
}

function clientBrief(client = {}) {
  const dossier = formatDossierForPrompt(client);
  return [
    `Marca: ${client.businessName || 'cliente'}`,
    client.igHandle ? `Instagram: @${client.igHandle}` : '',
    `Rubro: ${client.niche || 'sin especificar'}`,
    client.brandTone ? `Tono: ${client.brandTone}` : '',
    client.targetAudience ? `Público: ${client.targetAudience}` : '',
    client.city || client.location ? `Ubicación: ${client.city || client.location}` : '',
    // Instrucciones que el equipo cargó para esta cuenta (antes no llegaban al guion de los videos)
    client.aiContentBrief ? `Instrucciones de la cuenta (respetalas): ${clip(client.aiContentBrief, 500)}` : '',
    dossier ? `Dossier del nicho:\n${dossier}` : ''
  ].filter(Boolean).join('\n');
}

export function insightsBrief(insights) {
  if (!insights || !Array.isArray(insights.rules) || !insights.rules.length) return '';
  return `Aprendizajes de las publicaciones reales de esta cuenta (aplicalos):\n- ${insights.rules.slice(0, 8).join('\n- ')}`;
}

// ── 1. Gemini ve el video y escribe el guion ────────────────────
export function buildVideoPrompt({ client, notes = '', insights = null, format = 'reel', purpose = 'auto', duration = 0, now = new Date() }) {
  const contentPurpose = normalizeContentPurpose(purpose);
  // Un video largo da varios reels (uno por tramo bueno); las historias son cortas: una sola
  const reels = format === 'story' ? 1 : reelsForDuration(duration);
  const segmentsRule = reels > 1
    ? `\n- El video dura ${Math.round(duration)} s: además del tramo principal (bestStart/bestEnd), elegí ${reels - 1} tramo(s) MÁS en "moreSegments", cada uno de 8 a 15 segundos seguidos, de momentos distintos que no se pisen entre sí ni con el principal, ordenados del mejor al peor. Cada tramo es un reel aparte: su propio gancho (hook, máx. 70 caracteres), sus frases (messages, 2 a 5), su reveal, su cta, su caption y su purpose, sobre lo que pasa en ESE tramo y sin repetir los textos de los otros. Si no hay ${reels - 1} tramos buenos, poné solo los que valgan la pena (o ninguno).`
    : '';
  const learnedRules = client?.niche ? getRecentLearnedRules({ niche: client.niche, limit: 4 }) : [];
  const learnedBrief = learnedRules.length
    ? `Aprendizaje vivo de la agencia en este rubro (aplicalo):\n- ${learnedRules.join('\n- ')}`
    : '';
  const lessons = client?.id ? qualityLessonsFor(client.id) : [];
  const lessonsBrief = lessons.length
    ? `Errores que el control de calidad ya rechazó en ESTA cuenta (NO los repitas):\n- ${lessons.join('\n- ')}`
    : '';
  return `Sos el AGENTE MASTER de Studio KS Marketing: director creativo, estratega SEO social y copywriter audiovisual para cuentas de Instagram reales.
Mirá y escuchá el video adjunto (material crudo del cliente) y escribí UN ${format === 'story' ? 'texto para historia' : 'reel'} de alta retención que hable de lo que realmente se ve.

${clientBrief(client)}
${businessBriefForPrompt(client?.nicheDossier?.business || null, { purpose: contentPurpose, now })}
${notes ? `Nota del cliente sobre este video: ${clip(notes, 300)}` : ''}
${insightsBrief(insights)}
${learnedBrief}
${lessonsBrief}

Reglas:
- hookOptions: escribí 3 ganchos con 3 FÓRMULAS DISTINTAS de esta lista (no tres versiones del mismo): ${HOOK_FORMULAS.map(f => `${f.id} = ${f.how}`).join(' | ')}.
  Cada uno: "formula" (el id), "text" (el gancho completo, máx. 70 caracteres) y "short" (versión para pantalla, más corta y directa, máx. 6 palabras). El sistema puntúa los 3 y usa el mejor.
  Todos tienen que tener relación directa con lo que se ve en el video y frenar el scroll en 2 segundos: sin "Hola", sin saludos, sin frases corporativas, sin arrancar por "Hoy". Concretos: lo que solo esta cuenta puede decir, no algo que serviría para cualquiera del rubro. Sin emojis, español rioplatense (vos).
- speaksOnCamera: true si una persona habla a cámara en el tramo elegido.
- hook: copiá el "text" del gancho que vos elegirías.
- stake: por qué le importa a quien mira (máx. 60 caracteres). Va enseguida del gancho, entre el segundo 2 y el 7.
- hook2: segundo gancho corto (máx. 55 caracteres, sin emojis) que profundiza la intriga o el problema sin repetir el primero.
- Clasificá el contentType entre A..G (A=Problemas cotidianos, B=Educación, C=Mitos y realidades, D=Preguntas y debates, E=Entretenimiento, F=Demostraciones, G=Historias reales).
- El reveal es la idea útil, solución o aprendizaje concreto que entrega valor. Máx. 95 caracteres, sin emojis.
- cta: llamado a la acción concreto y específico (guardar, comentar palabra clave, escribir por DM o votar). Máx. 60 caracteres.
- Prohibido inventar cifras, precios, porcentajes, testimonios, premios o resultados que no se vean o escuchen en el video ni estén en la nota.
- Prohibido contenido vacío o motivacional genérico.
- Objetivo: retención hasta el final, guardados, compartidos y consultas reales.
- Si el video tiene partes flojas (negro, borroso, tiempos muertos) o dura más de 30 segundos, elegí el mejor tramo continuo de 5 a 15 segundos (bestStart/bestEnd).${segmentsRule}
- Estructura de retención: HOOK → PUENTE (bridge) → PROBLEMA (problem) → DESARROLLO (development) → ENTREGA (delivery: método o solución real aplicable en pantalla) → CTA.
- captionFirstLine: la primera línea de la caption, máx. 120 caracteres: la palabra clave del rubro + la promesa concreta (es lo único que se ve antes del "… más").
- La caption (sin repetir la primera línea) complementa con pasos accionables y CTA coherente. Incluí palabras clave SEO que la gente buscaría.
- Cierre en loop: el reveal o el cta repite una palabra del gancho, así el final empalma con el principio.
- Que no suene a IA: prohibido "no es X, es Y", "no es X sino Y", "descubrí", "sumergite", "al siguiente nivel", "sin lugar a dudas", rayas largas (—), emojis en medio de las frases y mezclar tú con vos.
- archetype: elegí el lenguaje audiovisual acorde ("educativo" | "comercial" | "emocional" | "polemico" | "entretenimiento" | "autoridad").
- regalo: recurso gratis y concreto que el negocio puede mandar por DM (checklist, guía corta, plantilla, cupón de una oferta real). palabraClave: 1 palabra en MAYÚSCULAS para comentar.
- Si en el video la persona habla a cámara, "hook" es la frase que dice al principio (o su idea central en 6 a 13 palabras).
- hashtags: 4 a 8, específicos del rubro y la zona, en minúscula.
- messages: frases cortas (máx. 45 caracteres, sin emojis) que van apareciendo en el medio del reel y cuentan la historia paso a paso, en el orden en que pasan las cosas en el video. Una cada 3 segundos aprox. del tramo elegido (entre 2 y 8). Sin repetir el gancho ni la revelación.
- visualStyle: elegí el estilo visual que mejor potencia lo que se ve ("impacto-viral" | "editorial-lujo" | "canva-dinamico" | "educativo-estructurado" | "cine-storytelling" | "tech-futuro" | "limpio-organico").

Respondé SOLO este JSON:
{"description":"qué se ve y se escucha, 1 o 2 oraciones","usable":true,"bestStart":0,"bestEnd":0,"contentType":"A|B|C|D|E|F|G","archetype":"educativo|comercial|emocional|polemico|entretenimiento|autoridad","pillar":"educar|mostrar_resultado|detras_de_escena|producto|comunidad|venta","problem":"problema concreto que aborda","bridge":"giro de curiosidad o descarte de excusa típica","development":"desarrollo práctico","delivery":"solución o método concreto aplicable","value":"valor práctico entregado","question":"pregunta contextual para comentarios","hookOptions":[{"formula":"","text":"","short":""},{"formula":"","text":"","short":""},{"formula":"","text":"","short":""}],"speaksOnCamera":false,"hook":"","stake":"","hook2":"","messages":["",""],"reveal":"","cta":"","visualStyle":"canva-dinamico","captionFirstLine":"","caption":"","hashtags":"#a #b","regalo":"","palabraClave":"","reason":"por qué este enfoque puede crecer la cuenta","purpose":"${contentPurpose === 'auto' ? 'info_negocio|oferta|producto|educativo|detras_escena|testimonio|entretenimiento' : contentPurpose}"${reels > 1 ? ',"moreSegments":[{"bestStart":0,"bestEnd":0,"hook":"","messages":["",""],"reveal":"","cta":"","caption":"","purpose":""}]' : ''}}`;
}

/**
 * Texto de relleno que a veces devuelve la IA copiando el formato pedido ("...", "primera frase gancho",
 * "descripción completa lista para…", "Publicación"). Llegó a renderizarse y publicarse ("RESUMEN …"): se trata como vacío.
 */
const PLACEHOLDER_RE = /^(\.{2,}|…+|-+|primera frase( natural| gancho)?|frase cta|gancho|hook|t[ií]tulo|caption|cta|publicaci[oó]n|sin t[ií]tulo|texto|una oraci[oó]n|descripci[oó]n completa( lista para (instagram|publicar))?)\.?$/i;
export function isPlaceholderText(value) {
  const v = String(value ?? '').replace(/#[\p{L}\p{N}_]+/gu, '').trim();
  return !v || PLACEHOLDER_RE.test(v) || /primera frase (natural|gancho)|descripci[oó]n completa lista para|importado desde [áa]lbum/i.test(v);
}
const real = value => (isPlaceholderText(value) ? '' : value);

/** ¿El guion guardado sirve? Sin gancho real o con texto de relleno en gancho/caption, hay que pedir otro. */
export function isUsableIdea(idea) {
  if (!idea || typeof idea !== 'object') return false;
  if (idea.viral || idea.usable === false) return true; // otras reglas lo manejan
  // caption vacía se acepta (la Fábrica orgánica a veces solo trae gancho); caption con relleno, no
  return !isPlaceholderText(idea.hook) && !(String(idea.caption || '').trim() && isPlaceholderText(idea.caption));
}

export function normalizeVideoIdea(raw = {}, { duration = 0, keywords = [] } = {}) {
  raw = { ...(raw && typeof raw === 'object' ? raw : {}) };
  const copyFlags = new Set();
  // Limpieza de "texto de IA" (rayas, invisibles, "no es X, es Y", tú → vos) antes de recortar
  const tidy = v => {
    const r = cleanAiTextEs(String(v ?? ''));
    for (const f of r.flags) copyFlags.add(f);
    return r.text;
  };
  for (const k of ['hook', 'hook2', 'reveal', 'cta', 'caption', 'captionFirstLine', 'stake', 'description', 'problem', 'bridge', 'development', 'delivery', 'value', 'question']) raw[k] = tidy(real(raw[k]));
  if (Array.isArray(raw.messages)) raw.messages = raw.messages.filter(m => !isPlaceholderText(m)).map(tidy);
  // Tres ganchos con fórmulas distintas: se puntúan y se usa el mejor (el "hook" suelto entra como una opción más)
  const options = (Array.isArray(raw.hookOptions) ? raw.hookOptions : [])
    .filter(o => o && typeof o === 'object' && !isPlaceholderText(o.text))
    .map(o => ({ formula: clip(o.formula, 30), text: clip(noEmoji(tidy(o.text)), 90), short: clip(noEmoji(tidy(o.short)), 50) }))
    .slice(0, 4);
  if (raw.hook && !options.some(o => o.text === clip(noEmoji(raw.hook), 90))) options.push({ text: clip(noEmoji(raw.hook), 90) });
  const { best, ranked } = pickBestHook(options);
  const speaks = raw.speaksOnCamera === true;
  if (best) raw.hook = speaks && best.short ? best.short : best.text;
  // "Por qué te importa" va primero entre los mensajes del medio (segundo 2 a 7)
  const stake = clip(noEmoji(raw.stake), 70);
  if (stake && Array.isArray(raw.messages) && !raw.messages.some(m => clip(m, 70) === stake)) raw.messages.unshift(stake);
  else if (stake && !Array.isArray(raw.messages)) raw.messages = [stake];
  raw.caption = withCaptionFirstLine(raw.captionFirstLine, raw.caption);
  let start = Math.max(0, Number(raw.bestStart) || 0);
  let end = Number(raw.bestEnd) || 0;
  if (duration > 0) {
    start = Math.min(start, Math.max(0, duration - 1));
    end = end > start ? Math.min(end, duration) : 0;
  }
  if (end && end - start < 5) end = 0; // tramo de menos de 5 s: se usa el video entero (un reel más corto no funciona)
  const hashtags = clip(raw.hashtags, 300).split(/\s+/).filter(h => /^#[\p{L}\p{N}_]+$/u.test(h)).slice(0, 8).join(' ');
  const idea = {
    description: clip(raw.description, 300),
    usable: raw.usable !== false,
    trimStart: end ? Number(start.toFixed(2)) : null,
    trimEnd: end ? Number(end.toFixed(2)) : null,
    contentType: normalizeContentTypeCode(raw.contentType || ''),
    pillar: clip(raw.pillar, 40) || 'educar',
    archetype: clip(raw.archetype, 24).toLowerCase(),
    bridge: clip(noEmoji(raw.bridge), 180),
    problem: clip(noEmoji(raw.problem), 180),
    development: clip(noEmoji(raw.development), 220),
    delivery: clip(noEmoji(raw.delivery), 220),
    value: clip(noEmoji(raw.value), 180),
    question: clip(noEmoji(raw.question), 140),
    hook: clip(noEmoji(raw.hook), 90),
    hook2: clip(noEmoji(raw.hook2), 80),
    reveal: clip(noEmoji(raw.reveal), 120),
    cta: clip(noEmoji(raw.cta), 80),
    visualStyle: clip(raw.visualStyle, 40),
    caption: String(raw.caption ?? '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 900), // conserva los saltos: la primera línea va sola
    hashtags,
    messages: (Array.isArray(raw.messages) ? raw.messages : []).map(m => clip(noEmoji(m), 60)).filter(Boolean).slice(0, 8),
    gift: clip(noEmoji(raw.regalo || raw.gift), 90),
    commentKeyword: String(raw.palabraClave || raw.commentKeyword || '').replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9]/g, '').toUpperCase().slice(0, 14),
    reason: clip(raw.reason, 240),
    hookFormula: best?.formula || '',
    hookScore: best ? best.score : null,
    hookSpoken: speaks && best ? best.text : '',
    hookOptions: ranked.slice(0, 4).map(o => ({ text: o.text, formula: o.formula || '', score: o.score })),
    stake,
    loopClosed: closesTheLoop(raw.hook, `${raw.reveal || ''} ${raw.cta || ''}`),
    captionFits: captionPreview(raw.caption, { keywords }).fits,
    copyFlags: [...copyFlags].slice(0, 6),
    // Para qué sirve el video (si el cliente no lo eligió, lo elige Gemini): decide si el reel lleva datos del negocio
    purpose: normalizeContentPurpose(raw.purpose) === 'auto' ? '' : normalizeContentPurpose(raw.purpose)
  };
  idea.segments = normalizeExtraSegments(raw.moreSegments, idea, { duration, tidy });
  return idea;
}

/**
 * Tramos extra de un video largo: cada uno es el guion de OTRO reel con el mismo video recortado en otro momento.
 * Se descartan los de menos de 5 s, los que se salen del video, los que se pisan con el principal u otro tramo
 * y los que no traen un gancho real. Máximo 4 (5 reels en total).
 */
function normalizeExtraSegments(list, main, { duration = 0, tidy = v => String(v ?? '') } = {}) {
  if (!Array.isArray(list) || !list.length) return [];
  const taken = main.trimEnd ? [[main.trimStart || 0, main.trimEnd]] : [];
  if (!taken.length) return []; // sin tramo principal el primer reel ya usa el video entero
  const overlaps = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 0.5;
  const out = [];
  for (const sg of list) {
    if (!sg || typeof sg !== 'object' || out.length >= 4) continue;
    let start = Math.max(0, Number(sg.bestStart) || 0);
    let end = Number(sg.bestEnd) || 0;
    if (duration > 0) end = Math.min(end, duration);
    if (!(end - start >= 5) || end - start > 25) continue;
    if (taken.some(t => overlaps(t, [start, end]))) continue;
    const hook = clip(noEmoji(tidy(real(sg.hook))), 90);
    if (!hook) continue;
    taken.push([start, end]);
    out.push({
      ...main,
      hook,
      hook2: '',
      stake: '',
      hookOptions: [],
      hookFormula: '',
      hookScore: null,
      hookSpoken: '',
      messages: (Array.isArray(sg.messages) ? sg.messages : []).filter(m => !isPlaceholderText(m)).map(m => clip(noEmoji(tidy(m)), 60)).filter(Boolean).slice(0, 6),
      reveal: clip(noEmoji(tidy(real(sg.reveal))), 120) || main.reveal,
      cta: clip(noEmoji(tidy(real(sg.cta))), 80) || main.cta,
      caption: String(tidy(real(sg.caption)) || '').replace(/[ \t]+/g, ' ').trim().slice(0, 900) || main.caption,
      // Cada tramo puede servir para otra cosa (el principal muestra la oferta, otro el día a día)
      purpose: normalizeContentPurpose(sg.purpose) === 'auto' ? main.purpose : normalizeContentPurpose(sg.purpose),
      trimStart: Number(start.toFixed(2)),
      trimEnd: Number(end.toFixed(2)),
      segment: out.length + 1,
      segments: []
    });
  }
  return out;
}

export async function analyzeClientVideo({ apiKey, filePath, client, notes = '', insights = null, format = 'reel', duration = 0, purpose = 'auto', now = new Date(), fetchImpl }) {
  const part = await videoPart(filePath);
  const raw = await callGemini({ apiKey, fetchImpl, temperature: 0.8, parts: [part, { text: buildVideoPrompt({ client, notes, insights, format, purpose, duration, now }) }] });
  const idea = normalizeVideoIdea(raw, { duration, keywords: [client?.niche].filter(Boolean) });
  if (!idea.hook) throw new Error('Gemini no escribió gancho');
  return idea;
}

// ── 2. Control de calidad del reel terminado ────────────────────
export function buildReviewPrompt({ client, hook = '', reveal = '', caption = '', format = 'reel', now = Date.now() }) {
  const history = accountViralHistoryBlock(client, { now });
  return `Sos el editor jefe de Studio KS Marketing (Biblia Sección 7 y 11). Revisá este ${format === 'story' ? 'historia' : 'reel'} YA EDITADO antes de publicarlo en la cuenta del cliente.

${clientBrief(client)}
Texto en pantalla: "${clip(hook, 120)}" / "${clip(reveal, 160)}"
Caption: ${clip(caption, 900)}
${history ? `\n${history}\n` : ''}
Evaluá de 0 a 100 qué tan publicable es y completá el Autocontrol de Calidad (10 puntos):
1. clearIdea: ¿Tiene una idea clara?
2. concreteValue: ¿Explica algo concreto (sin frases motivacionales vacías)?
3. solvesProblem: ¿Resuelve una duda o problemática real del nicho?
4. interestingToStrangers: ¿Es interesante para alguien que todavía no conoce la marca?
5. authenticHook: ¿Tiene un gancho auténtico (sin saludos corporativos)?
6. visualsMatch: ¿Las imágenes acompañan el mensaje y se ven bien?
7. reasonToWatch: ¿Hay una razón para seguir mirando?
8. sparksInteraction: ¿Puede generar comentarios o compartidos?
9. soundsNatural: ¿Suena natural (sin estética artificial masiva de IA)?
10. humanNotAd: ¿Parece contenido para personas y no un anuncio disfrazado?

Bajá mucho el puntaje si:
- el texto no tiene que ver con lo que se ve, o el video se ve mal (negro, borroso, cortado, al revés);
- el texto en pantalla se corta, se superpone con algo importante, tiene poco contraste, música muy fuerte o subtítulos interminables;
- el ritmo es plano, genérico, usa clickbait vacío o empieza con un saludo corporativo;
- la caption inventa cifras, precios o testimonios, o viola las cosas prohibidas del dossier.

Predicción de viralidad ("viral", cada uno de 0 a 10, sé exigente: 8 o más solo si de verdad compite en Reels):
- hook3s: ¿los primeros 3 segundos frenan el scroll (imagen + texto + voz), sin intro ni saludo?
- hold: ¿pasa algo nuevo cada 2-3 segundos que sostiene la atención hasta el final?
- payoff: ¿el final cumple lo que prometió el gancho, o deja a la persona con las manos vacías?
- shareTrigger: ¿alguien lo guardaría o se lo mandaría a un amigo? ¿por qué?
- audio: ¿se entiende la voz, la música está a buen volumen y el sonido acompaña lo que se ve?
En "issues" anotá cada problema con el segundo exacto del video donde pasa ("at", en segundos) y qué arreglar.

Respondé SOLO este JSON:
{"score":0,"publishable":true,"scores10":{"hook":8,"sceneQuality":8,"creativity":8,"rhythm":8,"retention":8,"motionGraphics":8,"subtitles":8,"sound":8,"narrativeCoherence":8,"overall":8},"checklist10":{"clearIdea":true,"concreteValue":true,"solvesProblem":true,"interestingToStrangers":true,"authenticHook":true,"visualsMatch":true,"reasonToWatch":true,"sparksInteraction":true,"soundsNatural":true,"humanNotAd":true},"viral":{"hook3s":7,"hold":7,"payoff":7,"shareTrigger":7,"audio":7},"issues":[{"at":1.5,"what":"..."}],"problems":["..."],"strengths":["..."],"summary":"una oración"}`;
}

export function normalizeReview(raw = {}, { model = GEMINI_MODEL, weights = null, calibrated = false } = {}) {
  const score = Math.max(0, Math.min(100, Math.round(Number(raw.score) || 0)));
  const list = v => (Array.isArray(v) ? v : []).map(x => clip(x, 160)).filter(Boolean).slice(0, 5);
  let checklist10 = null;
  if (raw.checklist10 && typeof raw.checklist10 === 'object') {
    checklist10 = {};
    for (const q of QUALITY_SELF_CHECK_10) {
      checklist10[q.id] = raw.checklist10[q.id] !== false;
    }
  }
  let scores10 = null;
  if (raw.scores10 && typeof raw.scores10 === 'object') {
    const keys = ['hook', 'sceneQuality', 'creativity', 'rhythm', 'retention', 'motionGraphics', 'subtitles', 'sound', 'narrativeCoherence', 'overall'];
    scores10 = {};
    for (const k of keys) {
      const v = Number(raw.scores10[k]);
      scores10[k] = Number.isFinite(v) ? Math.max(1, Math.min(10, Math.round(v * 10) / 10)) : 8;
    }
  }
  return {
    score,
    publishable: raw.publishable !== false && score > 0,
    ...(scores10 ? { scores10 } : {}),
    ...(checklist10 ? { checklist10 } : {}),
    ...viralFields(raw, weights, calibrated),
    problems: list(raw.problems),
    strengths: list(raw.strengths),
    summary: clip(raw.summary, 240),
    reviewedAt: new Date().toISOString(),
    model: clip(model, 80) || GEMINI_MODEL
  };
}

/** Puntaje viral (0-100) con los pesos de la cuenta, los 5 criterios y los problemas con su segundo. */
function viralFields(raw, weights, calibrated) {
  const { viral, issues } = normalizeViral(raw.viral, raw.issues);
  if (!viral) return issues.length ? { issues } : {};
  return { viral, viralScore: viralScore(viral, weights || {}), viralCalibrated: Boolean(calibrated), issues };
}

export async function reviewRenderedReel({ apiKey, filePath, client, hook, reveal, caption, format, fetchImpl, now = Date.now() }) {
  const part = await videoPart(filePath);
  const { data: raw, model } = await callGeminiWithMeta({ apiKey, fetchImpl, temperature: 0.2, parts: [part, { text: buildReviewPrompt({ client, hook, reveal, caption, format, now }) }] });
  const { weights, calibrated } = calibrateViralWeights(client, { now });
  return normalizeReview(raw, { model, weights, calibrated });
}

/** Qué hacer con un reel según su puntaje y checklist10: 'approve' | 'hold' | 'redo'. */
export function qualityDecision(review, { minScore = 80, autoApprove = false, autoApproveScore = 85, minViralScore = 60 } = {}) {
  if (!review) return 'hold';
  if (review.checklist10 && typeof review.checklist10 === 'object') {
    const failedCritical = QUALITY_SELF_CHECK_10.filter(q => q.critical && review.checklist10[q.id] === false).length;
    if (failedCritical >= 2) return 'redo';
  }
  if (review.scores10 && typeof review.scores10 === 'object') {
    const below8 = Object.values(review.scores10).some(v => Number(v) < 8);
    if (below8) return 'redo';
  }
  if (!review.publishable || review.score < minScore) return 'redo';
  // Se aprueba solo si además el puntaje viral (cuando Gemini lo dio) no es bajo; si no, lo mira una persona
  const viralOk = !Number.isFinite(review.viralScore) || review.viralScore >= minViralScore;
  if (autoApprove && review.score >= autoApproveScore && viralOk) return 'approve';
  return 'hold';
}

// ── 3. Aprendizaje con métricas reales ──────────────────────────
// performanceScore vive en reel-viral-score.mjs (lo usa también la calibración del puntaje viral)
export { performanceScore };

export function summarizePostsForLearning(client, { now = Date.now(), maxPosts = 30 } = {}) {
  const followers = Number(client?.metrics?.followers || client?.stats?.followers || 0);
  return (client.posts || [])
    .filter(p => p.metrics && p.publishedAt && now - new Date(p.publishedAt).getTime() >= 36 * 3600_000)
    .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
    .slice(0, maxPosts)
    .map(p => ({
      type: p.type,
      contentType: p.contentType || '',
      seriesId: p.seriesId || '',
      hook: clip(p.title || p.hook, 90),
      pillar: p.pillar || '',
      template: p.templateId || p.reelStyle || '',
      quality: p.quality?.score ?? null,
      hourAR: new Date(p.publishedAt).toLocaleTimeString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit' }),
      weekday: new Date(p.publishedAt).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'long' }),
      views: p.metrics.views ?? null,
      likes: p.metrics.likes ?? null,
      comments: p.metrics.comments ?? null,
      perf: performanceScore(p.metrics, followers)
    }));
}

export function buildInsightsPrompt({ client, posts }) {
  return `Sos el estratega de crecimiento de una agencia de Instagram. Estas son las publicaciones reales y sus números (perf = puntaje de rendimiento comparable dentro de la cuenta).

${clientBrief(client)}
Publicaciones (JSON): ${JSON.stringify(posts)}

Sacá conclusiones SOLO de estos datos (no inventes). Si hay pocos datos, decilo y sé prudente.
Respondé SOLO este JSON:
{"summary":"2 o 3 oraciones para el dueño de la agencia","rules":["reglas concretas para los próximos guiones, máx 8"],"topTemplates":["ids de plantilla que mejor rindieron"],"avoidTemplates":["ids que peor rindieron"],"bestPillars":["..."],"bestHours":["HH:MM"],"confidence":"baja|media|alta"}`;
}

export function normalizeInsights(raw = {}, posts = []) {
  const list = (v, n, len = 160) => (Array.isArray(v) ? v : []).map(x => clip(x, len)).filter(Boolean).slice(0, n);
  const knownTemplates = new Set(posts.map(p => p.template).filter(Boolean));
  const hours = list(raw.bestHours, 4, 5).filter(h => /^([01]?\d|2[0-3]):[0-5]\d$/.test(h));
  return {
    summary: clip(raw.summary, 600),
    rules: list(raw.rules, 8),
    topTemplates: list(raw.topTemplates, 6, 80).filter(t => knownTemplates.has(t)),
    avoidTemplates: list(raw.avoidTemplates, 6, 80).filter(t => knownTemplates.has(t)),
    bestPillars: list(raw.bestPillars, 4, 40),
    bestHours: hours,
    confidence: ['baja', 'media', 'alta'].includes(raw.confidence) ? raw.confidence : 'baja',
    basedOnPosts: posts.length,
    updatedAt: new Date().toISOString()
  };
}

export async function buildGrowthInsights({ apiKey, client, fetchImpl, now = Date.now() }) {
  const posts = summarizePostsForLearning(client, { now });
  if (posts.length < 3) return null; // sin datos suficientes no se saca ninguna conclusión
  const prompt = buildInsightsPrompt({ client, posts });
  try {
    const raw = await callGemini({ apiKey, fetchImpl, temperature: 0.3, parts: [{ text: prompt }] });
    return normalizeInsights(raw, posts);
  } catch (err) {
    // Respaldo automático con IA alternativa si Gemini falla por cuota o red
    if (!fetchImpl || fetchImpl === fetch) {
      const aiRes = await callStudioAiJson({ prompt, expectArray: false, temperature: 0.3, geminiKey: '' });
      return normalizeInsights(aiRes.data, posts);
    }
    throw err;
  }
}
