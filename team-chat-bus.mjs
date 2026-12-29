/**
 * team-chat-bus.mjs — Sala de Chat General y Círculo de Crecimiento del equipo de IAs.
 * ──────────────────────────────────────────────────────────────────────────────
 * Guarda el historial cronológico real en `.agent/team-chat-history.json`, permite que
 * cada IA comparta lo que hizo/descubrió, ejecuta rondas de aprendizaje entre varias IAs
 * (Círculo de Crecimiento) usando los pools gratuitos ($0/día), y guarda la conclusión
 * en `evolution-memory.mjs` para que TODAS las IAs aprendan en la siguiente entrega.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { callFreeLlmApi, callOpenCodeCli } from './llm-router.mjs';
import { recordEvolutionEvent, getEvolutionState, recordBrainRule, getActiveBrainRules } from './evolution-memory.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { runPeerMentoring, learnFromFailures } from './team-academy.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent'))
  ? ROOT_CANDIDATE
  : (fs.existsSync(path.join(process.cwd(), '.agent')) ? process.cwd() : __dirname);

export const DEFAULT_TEAM_CHAT_PATH = path.join(PROJECT_ROOT, '.agent', 'team-chat-history.json');
const MAX_MESSAGES = 300;
export const CHAT_ROOMS = new Set(['general', 'fabrica', 'cerebro']);

function inferRoom(tag = '', explicitRoom = '') {
  const r = String(explicitRoom || '').trim().toLowerCase();
  if (CHAT_ROOMS.has(r)) return r;
  const t = String(tag || '').trim().toLowerCase();
  if (/^(f[aá]brica|producci[oó]n|guiones|calidad|edici[oó]n|voz|arte)$/.test(t)) return 'fabrica';
  if (/^(cerebro|supervisi[oó]n|regla|gemini|claude)$/.test(t)) return 'cerebro';
  return 'general';
}

export const CHAT_DIRECTORY = {
  'gemini-boss':     { id: 'gemini-boss',     name: 'Gemini',           role: 'Director General',     color: '#FDBA54', photo: '/agency-assets/team/gemini-boss.webp' },
  'claude-boss':     { id: 'claude-boss',     name: 'Claude',           role: 'Jefe de Control',      color: '#E5C191', photo: '/agency-assets/team/claude-boss.svg' },
  'sofia-mendoza':   { id: 'sofia-mendoza',   name: 'Sofía Mendoza',    role: 'Dirección Creativa',   color: '#C084FC', photo: '/agency-assets/team/sofia-mendoza.webp' },
  'valentina-rios':  { id: 'valentina-rios',  name: 'Valentina Ríos',   role: 'Guionista Principal',  color: '#60A5FA', photo: '/agency-assets/team/valentina-rios.webp' },
  'camila-duarte':   { id: 'camila-duarte',   name: 'Camila Duarte',    role: 'Diseño Editorial',     color: '#F472B6', photo: '/agency-assets/team/camila-duarte.webp' },
  'martin-pereyra':  { id: 'martin-pereyra',  name: 'Martín Pereyra',   role: 'Viralidad y Tendencias', color: '#FB923C', photo: '/agency-assets/team/martin-pereyra.webp' },
  'lucia-navarro':   { id: 'lucia-navarro',   name: 'Lucía Navarro',    role: 'Marketing Comercial',  color: '#34D399', photo: '/agency-assets/team/lucia-navarro.webp' },
  'mateo-alvarez':   { id: 'mateo-alvarez',   name: 'Mateo Álvarez',    role: 'Anuncios Meta',        color: '#38BDF8', photo: '/agency-assets/team/mateo-alvarez.webp' },
  'julieta-morales': { id: 'julieta-morales', name: 'Julieta Morales',  role: 'Atención y DMs',       color: '#4ADE80', photo: '/agency-assets/team/julieta-morales.webp' },
  'nicolas-vega':    { id: 'nicolas-vega',    name: 'Nicolás Vega',     role: 'Prospectos',           color: '#A78BFA', photo: '/agency-assets/team/nicolas-vega.webp' },
  'bruno-acosta':    { id: 'bruno-acosta',    name: 'Bruno Acosta',     role: 'Calidad y Crecimiento', color: '#FBBF24', photo: '/agency-assets/team/bruno-acosta.webp' },
  'renata-silva':    { id: 'renata-silva',    name: 'Renata Silva',     role: 'Arte y Visuales',      color: '#F9A8D4', photo: '/agency-assets/team/renata-silva.webp' },
  'tomas-herrera':   { id: 'tomas-herrera',   name: 'Tomás Herrera',    role: 'Editor de Video',      color: '#93C5FD', photo: '/agency-assets/team/tomas-herrera.webp' },
  'diego-ferreyra':  { id: 'diego-ferreyra',  name: 'Diego Ferreyra',   role: 'Voz y Subtítulos',     color: '#67E8F9', photo: '/agency-assets/team/diego-ferreyra.webp' },
  'lucas-cabrera':   { id: 'lucas-cabrera',   name: 'Lucas Cabrera',    role: 'Programador',          color: '#2DD4BF', photo: '/agency-assets/team/lucas-cabrera.webp' },
  'owner':           { id: 'owner',           name: 'Vos (Dirección)',  role: 'Fundador',             color: '#A7F3D0', photo: '' }
};

function resolveSender(from) {
  const key = String(from || '').trim().toLowerCase();
  if (CHAT_DIRECTORY[key]) return CHAT_DIRECTORY[key];
  const byName = Object.values(CHAT_DIRECTORY).find(m => m.name.toLowerCase() === key || m.name.toLowerCase().includes(key));
  if (byName) return byName;
  return { id: key || 'equipo', name: String(from || 'Equipo IA'), role: 'Especialista', color: '#93CCFF', photo: '' };
}

function readStore(filePath = DEFAULT_TEAM_CHAT_PATH) {
  try {
    if (!fs.existsSync(filePath)) return { version: 2, messages: [], lastRoundtableAt: null, lastSupervisionAt: null };
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!raw || typeof raw !== 'object') return { version: 2, messages: [], lastRoundtableAt: null, lastSupervisionAt: null };
    return {
      version: 2,
      messages: Array.isArray(raw.messages) ? raw.messages.slice(-MAX_MESSAGES).map(m => ({ ...m, room: inferRoom(m.tag, m.room) })) : [],
      lastRoundtableAt: raw.lastRoundtableAt || null,
      lastSupervisionAt: raw.lastSupervisionAt || null
    };
  } catch {
    return { version: 2, messages: [], lastRoundtableAt: null, lastSupervisionAt: null };
  }
}

function writeStore(data, filePath = DEFAULT_TEAM_CHAT_PATH) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const slim = {
    version: 2,
    messages: (data.messages || []).slice(-MAX_MESSAGES),
    lastRoundtableAt: data.lastRoundtableAt || null,
    lastSupervisionAt: data.lastSupervisionAt || null
  };
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(slim, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
  return slim;
}

export function postTeamMessage({
  from = 'gemini-boss',
  text = '',
  tag = 'general',
  room = '',
  engine = '',
  filePath = DEFAULT_TEAM_CHAT_PATH
} = {}) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 900);
  if (!clean) return null;
  const sender = resolveSender(from);
  const resolvedRoom = inferRoom(tag, room);
  const store = readStore(filePath);
  const entry = {
    id: `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    room: resolvedRoom,
    fromId: sender.id,
    name: sender.name,
    role: sender.role,
    color: sender.color,
    photo: sender.photo,
    tag: String(tag || 'general').slice(0, 24),
    engine: String(engine || '').slice(0, 60),
    text: clean
  };
  store.messages.push(entry);
  try { writeStore(store, filePath); } catch {}
  return entry;
}

export function readTeamChat({ room = 'all', limit = 60, filePath = DEFAULT_TEAM_CHAT_PATH, evolutionPath } = {}) {
  const store = readStore(filePath);
  const n = Math.max(1, Math.min(300, Number(limit) || 60));
  const targetRoom = String(room || 'all').trim().toLowerCase();
  const counts = { general: 0, fabrica: 0, cerebro: 0 };
  for (const m of store.messages) {
    const r = inferRoom(m.tag, m.room);
    counts[r] = (counts[r] || 0) + 1;
  }
  const filtered = CHAT_ROOMS.has(targetRoom)
    ? store.messages.filter(m => inferRoom(m.tag, m.room) === targetRoom)
    : store.messages;
  const brainRules = (() => {
    try { return getActiveBrainRules({ limit: 8, ...(evolutionPath ? { filePath: evolutionPath } : {}) }); }
    catch { return []; }
  })();
  return {
    room: CHAT_ROOMS.has(targetRoom) ? targetRoom : 'all',
    messages: filtered.slice(-n),
    total: filtered.length,
    counts,
    brainRules,
    lastRoundtableAt: store.lastRoundtableAt,
    lastSupervisionAt: store.lastSupervisionAt,
    membersCount: Object.keys(CHAT_DIRECTORY).length - 1
  };
}

function readLatestViralSnippet(niche = '') {
  try {
    const vp = path.join(PROJECT_ROOT, '.agent', 'virales.json');
    if (!fs.existsSync(vp)) return '';
    const data = JSON.parse(fs.readFileSync(vp, 'utf8'));
    const entries = Object.entries(data?.niches || data || {});
    const target = String(niche || '').toLowerCase();
    const match = entries.find(([k]) => target && k.toLowerCase().includes(target)) || entries[0];
    if (!match) return '';
    const [, info] = match;
    const summary = info?.insights?.trendSummary || '';
    const topHook = info?.insights?.winningHooks?.[0] || info?.items?.[0]?.caption || '';
    return [summary, topHook ? `Gancho viral detectado: "${String(topHook).slice(0, 120)}"` : ''].filter(Boolean).join(' · ');
  } catch {
    return '';
  }
}

function sanitizeChatReply(raw, fallback) {
  let clean = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  clean = clean.replace(/^["'“”]+|["'“”]+$/g, '').trim();
  if (!clean) return { text: fallback, leaked: true };
  // Si un modelo razonador filtró su monólogo interno en vez de contestar, descartarlo.
  const LEAK_RE = /^(el usuario quiere|the user (wants|asks)|we need to respond|as per (developer|system)|okay,? let'?s|vamos a responder|primero debo|debo actuar como|tengo que responder como|my task is|instrucciones:)/i;
  if (LEAK_RE.test(clean)) return { text: fallback, leaked: true };
  return { text: clean.slice(0, 380), leaked: false };
}

async function askAgent({ agentId, roleKey, profile, instruction, context, callLlmFn = callFreeLlmApi, fallback }) {
  try {
    const systemPrompt = buildTrainedSystemPrompt(roleKey, {
      extraRules: 'Estás hablando en la Sala General de chat tipo WhatsApp con tus compañeros del equipo de Studio KS. Respondé DIRECTAMENTE en 1 o 2 frases cortas, naturales, concretas y directas en español rioplatense. CERO tecnicismos, cero nombres de archivos, cero explicaciones sobre tu rol o instrucciones.'
    });
    const res = await callLlmFn({
      systemPrompt,
      userPrompt: `${context}\n\nRespondé ahora con tu mensaje para el grupo: ${instruction}`,
      profile,
      models: ['qwen3.8-27b', 'gemma-4-31b-it', 'nemotron-3.5-lightning', 'gpt-oss-120b', 'gemini-3.8-flash'],
      temperature: 0.65,
      maxTokens: 900,
      timeoutMs: 25_000
    });
    if (res?.text) {
      const checked = sanitizeChatReply(res.text, fallback);
      return { text: checked.text, engine: checked.leaked ? 'respaldo-local' : (res.model || profile) };
    }
  } catch {}
  return { text: fallback, engine: 'respaldo-local' };
}

/**
 * Ronda real de aprendizaje y coordinación (Círculo de Crecimiento):
 * Martín (viralidad) → Sofía (dirección) → Valentina (guion) → Bruno (calidad 1/10 viral) → Lucas (mejora)
 * y guarda la conclusión en evolution-memory.json.
 */
export async function runGrowthRoundtable({
  niche = 'trading',
  topic = '',
  db = {},
  queueItems = [],
  callLlmFn = callFreeLlmApi,
  filePath = DEFAULT_TEAM_CHAT_PATH,
  evolutionPath
} = {}) {
  const cleanNiche = String(niche || db?.clients?.[0]?.niche || 'trading').trim();
  const viralNote = readLatestViralSnippet(cleanNiche);
  const evo = (() => { try { return getEvolutionState(evolutionPath ? { filePath: evolutionPath } : undefined); } catch { return { events: [] }; } })();
  const recentLessons = (evo.events || []).slice(0, 3).map(e => e.improvement || e.summary || e.verdict).filter(Boolean).join(' | ');
  const failedCount = (queueItems || []).filter(i => i.status === 'failed' || i.status === 'error').length;
  const ctxBase = [
    `Rubro foco: ${cleanNiche}.`,
    topic ? `Tema pedido por Dirección: ${topic}.` : 'Objetivo: encontrar y perfeccionar nuestra fórmula viral (meta: mínimo 1 viral cada 10 videos).',
    viralNote ? `Hallazgo viral real: ${viralNote}.` : '',
    recentLessons ? `Aprendizajes previos: ${recentLessons}.` : '',
    failedCount ? `Alerta operativa: ${failedCount} video(s) frenados en la cola.` : ''
  ].filter(Boolean).join(' ');

  const posted = [];
  const push = (from, msg, tag, engine) => {
    const m = postTeamMessage({ from, text: msg, tag, engine, filePath });
    if (m) posted.push(m);
    return m;
  };

  // 1) Martín Pereyra — Viralidad y Tendencias
  const martin = await askAgent({
    agentId: 'martin-pereyra', roleKey: 'viral_researcher', profile: 'viral',
    context: ctxBase,
    instruction: 'Contale al equipo qué patrón viral conviene copiar hoy en este rubro (gancho en 1,8 s, emoción, ritmo o formato).',
    callLlmFn,
    fallback: `Equipo, en ${cleanNiche} lo que mejor frena el scroll hoy es abrir con un error o contraste numérico en menos de 2 segundos y rematar con una tarjeta guardable.`
  });
  push('martin-pereyra', martin.text, 'viral', martin.engine);

  // 2) Sofía Mendoza — Dirección Creativa
  const sofia = await askAgent({
    agentId: 'sofia-mendoza', roleKey: 'carousel_director', profile: 'creative',
    context: `${ctxBase} Martín propuso: "${martin.text}"`,
    instruction: 'Bajá esa idea a una orden creativa clara para el equipo (formato visual, tono y prohibición de encimar textos).',
    callLlmFn,
    fallback: `Perfecto Martín. Hoy vamos con estética oscura editorial limpia, un solo mensaje por pantalla, sin tapar la cara ni repetir subtítulos, y foco total en que el video se guarde.`
  });
  push('sofia-mendoza', sofia.text, 'orden', sofia.engine);

  // 3) Valentina Ríos — Guionista Principal
  const valentina = await askAgent({
    agentId: 'valentina-rios', roleKey: 'script_writer', profile: 'script',
    context: `${ctxBase} Martín dijo: "${martin.text}". Sofía ordenó: "${sofia.text}"`,
    instruction: 'Proponé una fórmula de gancho concreta y un remate que genere comentarios o guardados en este rubro.',
    callLlmFn,
    fallback: `Tomo la posta. Voy a escribir aperturas directas de 5 a 8 palabras con tensión real y un cierre con pregunta concreta o palabra clave para disparar comentarios.`
  });
  push('valentina-rios', valentina.text, 'guion', valentina.engine);

  // 4) Bruno Acosta — Calidad y Estándar 1/10 viral
  const bruno = await askAgent({
    agentId: 'bruno-acosta', roleKey: 'quality_judge', profile: 'quality_judge',
    context: `${ctxBase} Propuesta del equipo: "${valentina.text}"`,
    instruction: 'Definí qué va a frenar o aprobar hoy el control de calidad (meta: mínimo 85/100 para viral).',
    callLlmFn,
    fallback: `No sale nada flojo: si un reel repite texto, mezcla rubros, tiene pausas muertas o baja de 80 puntos lo freno para rehacer. La vara viral de hoy es 85+.`
  });
  push('bruno-acosta', bruno.text, 'calidad', bruno.engine);

  // 5) Lucas Cabrera — Programador (usa OpenCode si está libre, si no pool)
  let lucasText = failedCount
    ? `Atención: voy a priorizar destrabar los ${failedCount} pedido(s) frenados y seguir aprovechando el cupo gratis diario ($0) en tandas de mayor calidad.`
    : `Todo el equipo conectado con margen libre gratis hoy. Guardé esta ronda en memoria para que el próximo lote ya arranque con estas mejoras.`;
  let lucasEngine = 'local';
  try {
    const oc = await callOpenCodeCli({
      systemPrompt: 'Sos Lucas Cabrera, programador de Studio KS. Respondé en 1 frase corta en español rioplatense sin tecnicismos.',
      userPrompt: `La ronda de aprendizaje definió: "${martin.text}". Hay ${failedCount} tareas frenadas. Decí qué mejora operativa o automatización priorizás hoy.`,
      timeoutMs: 18_000
    });
    if (oc?.text) { lucasText = oc.text.slice(0, 340); lucasEngine = oc.model; }
  } catch {}
  push('lucas-cabrera', lucasText, 'mejora', lucasEngine);

  // Guardar la fecha de última ronda, volcar aprendizaje y activar supervisión de Gemini y Claude
  const store = readStore(filePath);
  store.lastRoundtableAt = new Date().toISOString();
  try { writeStore(store, filePath); } catch {}
  // Solo se guarda como aprendizaje lo que dijo una IA de verdad (el texto de respaldo no es un aprendizaje)
  if (martin.engine !== 'respaldo-local' || valentina.engine !== 'respaldo-local') {
    try {
      recordEvolutionEvent('director', {
        niche: cleanNiche,
        improvement: `Círculo de aprendizaje: ${martin.text.slice(0, 140)}`,
        verdict: `Guion: ${valentina.text.slice(0, 140)}`
      }, evolutionPath ? { filePath: evolutionPath } : undefined);
    } catch {}
  }
  // Academia: mentoría cruzada entre especialidades (cada lección queda en el cuaderno del aprendiz)
  const academyPath = path.join(path.dirname(filePath), 'team-academy.json');
  let mentoring = [];
  try {
    mentoring = await runPeerMentoring({
      contributions: [
        { fromId: 'martin-pereyra', ...martin },
        { fromId: 'sofia-mendoza', ...sofia },
        { fromId: 'valentina-rios', ...valentina },
        { fromId: 'bruno-acosta', ...bruno }
      ],
      callLlmFn,
      buildPrompt: role => buildTrainedSystemPrompt(role, { evolutionPath, academyPath }),
      post: (from, text, tag, engine) => push(from, text, tag, engine),
      directory: CHAT_DIRECTORY,
      maxPairs: 3,
      filePath: academyPath
    });
  } catch {}
  try {
    await runBrainSupervision({
      niche: cleanNiche,
      contextNote: `Ronda automática del equipo: ${martin.text} | Orden: ${sofia.text} | Guion: ${valentina.text} | Calidad: ${bruno.text}`,
      callLlmFn,
      filePath,
      evolutionPath
    });
  } catch {}

  return { ok: true, niche: cleanNiche, messages: posted, mentoring, lastRoundtableAt: store.lastRoundtableAt };
}

/**
 * Supervisión del Cerebro Principal (Gemini + Claude):
 * Convierte lo que acaba de pasar en el equipo o en la Fábrica de Reels en 1 regla concreta
 * para reducir fallas y acercarse a 1 video viral cada 10. La regla se guarda en el cerebro
 * y se aplica automáticamente a TODAS las IAs en la siguiente tarea.
 */
export async function runBrainSupervision({
  niche = '',
  contextNote = '',
  issues = [],
  okCount = null,
  failCount = null,
  avgScore = null,
  callLlmFn = callFreeLlmApi,
  filePath = DEFAULT_TEAM_CHAT_PATH,
  evolutionPath
} = {}) {
  const cleanNiche = String(niche || '').trim() || 'general';
  const issueLine = (Array.isArray(issues) ? issues : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 4).join('; ');
  const summaryCtx = [
    `Rubro: ${cleanNiche}.`,
    okCount != null ? `Lote recién procesado: ${okCount} listos, ${failCount || 0} con falla.` : '',
    avgScore != null ? `Calidad promedio: ${Math.round(avgScore)}/100.` : '',
    issueLine ? `Fallas o avisos detectados: ${issueLine}.` : '',
    contextNote ? `Conversación reciente: ${String(contextNote).slice(0, 500)}` : ''
  ].filter(Boolean).join(' ');

  const existingRules = getActiveBrainRules({ niche: cleanNiche === 'general' ? '' : cleanNiche, limit: 6, ...(evolutionPath ? { filePath: evolutionPath } : {}) }).map(r => r.rule);
  const avoidLine = existingRules.length ? ` Reglas YA grabadas (NO repetir la misma idea ni proponer topes absurdos como "CTA en los primeros 3 segundos", "0,5 s", "titular > 20 caracteres" o "80% de pantalla"): ${existingRules.map(r => r.slice(0, 110)).join(' | ')}.` : ' (NO proponer reglas rígidas absurdas como "CTA en los primeros 3 segundos", "0,5 s", "titular > 20 caracteres" o "80% de pantalla").';
  const gem = await askAgent({
    agentId: 'gemini-boss', roleKey: 'system_auditor', profile: 'creative',
    context: summaryCtx + avoidLine,
    instruction: 'Como Gemini (Director General), escribí en 1 frase clara UNA regla operativa NUEVA (distinta a las ya grabadas, realista y alineada con la agencia: gancho ≤ 1,8 s, voz natural con conectores, cero cifras inventadas, cero cajitas rotas, FPS ≥ 18, duración acorde, zonas seguras en Historias o tono cálido en WhatsApp/DM). No escribas tu razonamiento interno ni inglés.',
    callLlmFn,
    fallback: failCount > 0
      ? `Regla activa: antes de armar un lote de ${cleanNiche}, validar que cada guion coincida con el rubro y que el material visual esté completo para bajar errores.`
      : `Regla activa: sostener apertura seca menor a 1,8 segundos, conectores naturales, un solo mensaje por pantalla y control de calidad estricto (85+ para meta viral).`
  });
  postTeamMessage({ from: 'gemini-boss', room: 'cerebro', text: gem.text, tag: 'cerebro', engine: gem.engine, filePath });

  const claude = await askAgent({
    agentId: 'claude-boss', roleKey: 'quality_judge', profile: 'quality_judge',
    context: `${summaryCtx}${avoidLine} Propuesta de Gemini: "${gem.text}"`,
    instruction: 'Como Claude (Jefe de Control), validá y afiná esa regla en 1 frase concreta en español (sin nombres de archivos, sin tecnicismos y sin razonamiento interno) lista para quedar grabada en el cerebro principal.',
    callLlmFn,
    fallback: `Validado y grabado en el cerebro: no publicar piezas con texto duplicado, pausas muertas ni puntaje menor a 80.`
  });
  postTeamMessage({ from: 'claude-boss', room: 'cerebro', text: claude.text, tag: 'regla', engine: claude.engine, filePath });

  // Se graba la versión que afinó Claude (antes quedaba la de Gemini y la validación no servía).
  // Si las dos son texto de respaldo, no se graba nada: una regla fija no es un aprendizaje.
  const finalRule = claude.engine !== 'respaldo-local' ? claude.text : (gem.engine !== 'respaldo-local' ? gem.text : '');
  const savedRule = !finalRule ? null : recordBrainRule({
    rule: finalRule.replace(/^(regla activa|validado[^:]*):\s*/i, ''),
    niche: cleanNiche === 'general' ? '' : cleanNiche,
    area: okCount != null ? 'fabrica' : 'general',
    supervisedBy: 'Gemini + Claude',
    source: okCount != null ? 'post-produccion' : 'ronda-continua'
  }, evolutionPath ? { filePath: evolutionPath } : undefined);

  const store = readStore(filePath);
  store.lastSupervisionAt = new Date().toISOString();
  try { writeStore(store, filePath); } catch {}

  return { ok: true, gemini: gem.text, claude: claude.text, savedRule };
}

/**
 * Cierre automático después de cada lote en la Fábrica de Reels:
 * El equipo comenta el resultado en la sala «Fábrica de Reels» y Gemini + Claude
 * actualizan el Cerebro Principal para que el próximo lote salga mejor.
 */
export async function runPostProductionDebrief({
  niche = 'general',
  okCount = 0,
  failCount = 0,
  avgScore = null,
  issues = [],
  callLlmFn = callFreeLlmApi,
  filePath = DEFAULT_TEAM_CHAT_PATH,
  evolutionPath
} = {}) {
  const cleanNiche = String(niche || 'general').trim();
  const topIssues = (Array.isArray(issues) ? issues : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 3);
  const ctx = `Acabamos de terminar un lote en la Fábrica de Reels (${cleanNiche}): ${okCount} video(s) armados, ${failCount} con falla${avgScore != null ? `, puntaje promedio ${Math.round(avgScore)}/100` : ''}.${topIssues.length ? ` Problemas vistos: ${topIssues.join('; ')}.` : ''}`;

  // Academia: cada falla del lote se vuelve lección para el rol responsable (sin gastar IA)
  let failureLessons = [];
  try { failureLessons = learnFromFailures(topIssues); } catch {}

  const tomas = await askAgent({
    agentId: 'tomas-herrera', roleKey: 'video_editor', profile: 'fast',
    context: ctx,
    instruction: 'Contale al equipo en 1 frase cómo salió la edición y qué ajustás para el próximo lote.',
    callLlmFn,
    fallback: failCount > 0
      ? `Cerramos el lote de ${cleanNiche} (${okCount} listos, ${failCount} para corregir). Ya separo los fallidos para ajustar material y que no se repita.`
      : `Lote de ${cleanNiche} cerrado limpio (${okCount} video(s) listos) con ritmo ágil y sin encimar textos.`
  });
  postTeamMessage({ from: 'tomas-herrera', room: 'fabrica', text: tomas.text, tag: 'fábrica', engine: tomas.engine, filePath });

  const bruno = await askAgent({
    agentId: 'bruno-acosta', roleKey: 'quality_judge', profile: 'quality_judge',
    context: `${ctx} Tomás dijo: "${tomas.text}"`,
    instruction: 'Evaluá en 1 frase si estamos cerca de la meta viral (85+/100) y qué exigís reforzar en el siguiente lote.',
    callLlmFn,
    fallback: avgScore != null && avgScore >= 85
      ? `Muy bien: promedio ${Math.round(avgScore)}/100, arriba de la vara viral. Mantengamos gancho seco y valor guardable.`
      : `Calidad actual${avgScore != null ? ` ${Math.round(avgScore)}/100` : ''}: refuerzo ganchos más directos y controles antes de pasar a edición.`
  });
  postTeamMessage({ from: 'bruno-acosta', room: 'fabrica', text: bruno.text, tag: 'calidad', engine: bruno.engine, filePath });

  const supervision = await runBrainSupervision({
    niche: cleanNiche,
    contextNote: `Tomás: ${tomas.text} | Bruno: ${bruno.text}`,
    issues: topIssues,
    okCount,
    failCount,
    avgScore,
    callLlmFn,
    filePath,
    evolutionPath
  });

  return { ok: true, tomas: tomas.text, bruno: bruno.text, supervision, failureLessons };
}

export function shouldRunContinuousRoundtable(now = new Date(), filePath = DEFAULT_TEAM_CHAT_PATH, intervalMinutes = 120) {
  const hourAr = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Argentina/Buenos_Aires',
    hour: '2-digit', hour12: false
  }).format(now));
  if (hourAr < 8 || hourAr >= 23) return false;
  const store = readStore(filePath);
  if (!store.lastRoundtableAt) return true;
  const elapsedMs = now.getTime() - new Date(store.lastRoundtableAt).getTime();
  return elapsedMs >= Math.max(30, Number(intervalMinutes) || 120) * 60_000;
}

/**
 * Cuando vos escribís en el chat flotante, Gemini (Director General) responde con contexto real
 * y coordina si hace falta una ronda del equipo.
 */
export async function replyToOwnerMessage({
  text = '',
  db = {},
  queueItems = [],
  callLlmFn = callFreeLlmApi,
  filePath = DEFAULT_TEAM_CHAT_PATH,
  evolutionPath
} = {}) {
  const clean = String(text || '').trim();
  if (!clean) return null;
  const userMsg = postTeamMessage({ from: 'owner', text: clean, tag: 'orden', filePath });

  // Si pedís ronda/charla/viral/aprender, se dispara el Círculo de Crecimiento real
  if (/ronda|charla|reuni[oó]n|aprend|viral|f[oó]rmula/i.test(clean)) {
    const niche = db?.clients?.[0]?.niche || 'trading';
    const rt = await runGrowthRoundtable({ niche, topic: clean, db, queueItems, callLlmFn, filePath, evolutionPath });
    return { userMsg, replies: rt.messages, roundtable: true };
  }

  // Si es una orden o mejora concreta del dueño, se guarda como REGLA REAL activa en el cerebro
  let savedOwnerRule = null;
  if (/regla|siempre|nunca|no usen|usen|eviten|prioricen|mejor|cambien|agregu|enfoque|estilo|gancho|cierre|subt[ií]tulo|ritmo|audio|guion|prohib/i.test(clean) && clean.length >= 15) {
    try {
      savedOwnerRule = recordBrainRule({
        rule: clean,
        niche: '',
        area: 'general',
        supervisedBy: 'Dueño (orden directa)',
        source: 'orden-dueño'
      }, evolutionPath ? { filePath: evolutionPath } : undefined);
    } catch {}
  }

  const recent = readTeamChat({ limit: 8, filePath }).messages
    .map(m => `${m.name}: ${m.text}`)
    .join('\n');
  const ruleNote = savedOwnerRule
    ? ' Esta orden YA quedó grabada como regla activa en el cerebro principal para todas las IAs.'
    : '';
  const replyObj = await askAgent({
    agentId: 'gemini-boss',
    roleKey: 'system_auditor',
    profile: 'creative',
    context: `Mensajes recientes del equipo:\n${recent}\nClientes activos: ${(db?.clients || []).length}.${ruleNote}`,
    instruction: `El dueño acaba de escribir: "${clean}". Respondé como Gemini (Director General) coordinando al equipo en 1 o 2 frases claras y accionables.${savedOwnerRule ? ' Confirmá explícitamente que la regla ya quedó guardada para todo el equipo.' : ''}`,
    callLlmFn,
    fallback: savedOwnerRule
      ? `Recibido y grabado en el cerebro principal: todo el equipo ya va a aplicar esta indicación en la próxima tanda.`
      : `Recibido. Ya lo paso a la mesa de trabajo con Sofía, Valentina y Bruno para aplicarlo en la próxima tanda sin frenar la producción.`
  });
  const bossMsg = postTeamMessage({ from: 'gemini-boss', text: replyObj.text, tag: savedOwnerRule ? 'regla' : 'coordinación', engine: replyObj.engine, filePath });
  return { userMsg, replies: bossMsg ? [bossMsg] : [], roundtable: false, savedRule: savedOwnerRule };
}

export function shouldRunDailyRoundtable(now = new Date(), filePath = DEFAULT_TEAM_CHAT_PATH) {
  const hourAr = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Argentina/Buenos_Aires',
    hour: '2-digit', hour12: false
  }).format(now));
  if (hourAr < 9) return false;
  const store = readStore(filePath);
  if (!store.lastRoundtableAt) return true;
  const todayAr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(now);
  const lastAr = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(store.lastRoundtableAt));
  return todayAr !== lastAr;
}
