/**
 * Guionista de series de dibujos animados (Gemini texto).
 * - Personajes: siempre PERSONAS (nada de animales ni objetos), en estilo dibujo animado 3D.
 * - Historias: problemas del día a día con los que la gente se identifica, con humor y gancho.
 * - Series: cada capítulo recuerda lo anterior y termina con algo que deja ganas del próximo.
 */
import { askGeminiJson, fitStory, STORY_HOOKS } from './cartoon-story-bot.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import {
  seriesBiblePrompt, normalizeBible, bibleBlock, pickEpisodePlan, episodePlanBlock, reviewEpisode,
  HOOK_OPENERS, STORY_ENGINES
} from './cartoon-writers-room.mjs';

function showrunnerSystemPrompt(niche = '') {
  try {
    return buildTrainedSystemPrompt('cartoon_showrunner', { niche });
  } catch {
    return '';
  }
}

export const ESTILO_CARTOON = 'animación 3D estilo película animada de cine, personajes humanos caricaturescos, colores cálidos y vivos, luz suave, expresiones exageradas';

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const REGLAS_PERSONAS = 'Los personajes son SIEMPRE personas (nada de animales que hablan, objetos ni criaturas), dibujadas como dibujo animado 3D. Nada de marcas, famosos ni personajes con copyright.';

/** Limpia la ficha de un personaje (lo que se guarda en el cliente y se repite en cada prompt). */
export function normalizeCharacter(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const nombre = clip(p.nombre, 40);
  const descripcion = clip(p.descripcion, 500);
  if (!nombre || !descripcion) throw new Error('El personaje necesita nombre y descripción.');
  return { nombre, descripcion, personalidad: clip(p.personalidad, 300), edad: clip(p.edad, 20), porQue: clip(p.porQue, 200) };
}

export function characterIdeasPrompt({ nicho = '', notas = '', cantidad = 3 } = {}) {
  return `Sos director de casting de una serie de dibujos animados para Reels/TikTok/Shorts de un negocio de ${nicho || 'servicios'}.
Proponé ${cantidad} protagonistas distintos para la serie. ${REGLAS_PERSONAS}
${notas ? `Pedido del cliente: ${notas}\n` : ''}- Tiene que ser alguien con quien el público del negocio se identifique (cliente típico o alguien del rubro).
- "descripcion": SOLO lo visual, muy concreto y fácil de repetir igual en cada video: edad aproximada, cara, pelo, color de piel, ropa con colores, un accesorio o rasgo único.
- "personalidad": cómo actúa y habla (una frase), con un toque gracioso.
- "porQue": por qué engancha a este público (una frase).
- Nombres cortos y fáciles de recordar, en español.
Respondé SOLO JSON: [{"nombre":"","edad":"","descripcion":"","personalidad":"","porQue":""}]`;
}

/** Texto para crear la imagen del personaje en Flow ("Crear personaje"). */
export function characterImagePrompt(p) {
  return `${p.nombre}. ${p.descripcion}. Estilo ${ESTILO_CARTOON}. Cuerpo entero, de frente, expresión amigable, fondo neutro liso, sin texto.`;
}

export function seriesIdeasPrompt({ nicho = '', personaje, cantidad = 3, elenco = [] } = {}) {
  // Biblia de serie: deseo, defecto, obstáculo, muletilla, gag, arco de temporada y situaciones del rubro
  return seriesBiblePrompt({ nicho, personaje, elenco, cantidad, reglasPersonas: REGLAS_PERSONAS })
    .replace(`Proponé ${cantidad} series DISTINTAS`, `Proponé ${cantidad} ideas de serie DISTINTAS`);
}

export function storyIdeasPrompt({ nicho = '', personaje, serie, anteriores = [], cantidad = 5 } = {}) {
  const biblia = bibleBlock(serie);
  const motores = STORY_ENGINES.map(m => m.nombre).join(', ');
  return `Sos guionista de una serie animada corta. Negocio: ${nicho || 'servicios'}.
Protagonista: ${personaje.nombre} — ${personaje.personalidad || ''}.
${serie ? `Serie: "${serie.titulo}". ${serie.premisa}\n` : ''}${biblia ? `${biblia}\n` : ''}${anteriores.length ? `Ya se contaron: ${anteriores.map(a => `"${a.titulo}"`).join(', ')}. No repitas.\n` : ''}Proponé ${cantidad} ideas de capítulo de 20-30 segundos sobre problemas del día a día (situaciones reales, graciosas o emotivas, que den ganas de comentar "me pasa").
Cada idea tiene conflicto de verdad: qué QUIERE el protagonista en ese capítulo, qué se lo impide y qué giro lo da vuelta. Variá el motor entre ideas (${motores}).
La "premisa" dice en una línea: deseo → obstáculo → giro.
${REGLAS_PERSONAS}
Respondé SOLO JSON: [{"titulo":"","premisa":""}]`;
}

/** Guion de un capítulo: escenas de duración fija, protagonista fijo y gancho al próximo capítulo. */
export function episodePrompt({ nicho = '', personaje, serie, anteriores = [], capitulo = 1, idea = '', escenas = 3, duracion = 10, gancho, elenco = [], plan = null, aprendizaje = '', correcciones = [] } = {}) {
  const planHook = plan ? HOOK_OPENERS.find(h => h.id === plan.gancho)?.texto : '';
  const hook = gancho || planHook || STORY_HOOKS[Math.floor(Math.random() * STORY_HOOKS.length)];
  const biblia = bibleBlock(serie);
  const planText = episodePlanBlock(plan, { escenas });
  const previos = anteriores.slice(-4).map(a => `Cap. ${a.capitulo}: ${a.titulo} — ${a.resumen || ''}`).join('\n');
  const castPool = (Array.isArray(elenco) ? elenco : [])
    .filter(p => p?.nombre && p.nombre.toLowerCase() !== String(personaje?.nombre || '').toLowerCase());
  const castBlock = castPool.length
    ? `Elenco disponible con imagen propia (elegí 1 o 2 de acá si necesitás personajes secundarios; PROHIBIDO inventar nombres nuevos fuera de este elenco):\n${castPool.map(p => `- ${p.nombre} (${p.rubro || 'secundario'}): ${p.descripcion}`).join('\n')}\n`
    : '';
  return `Sos guionista de una serie de dibujos animados viral para Reels/TikTok/Shorts. Negocio del cliente: ${nicho || 'servicios'}.
Protagonista FIJO (siempre igual): ${personaje.nombre} — ${personaje.descripcion}. Personalidad: ${personaje.personalidad || 'simpático'}.
${castBlock}${serie ? `Serie: "${serie.titulo}". ${serie.premisa}\nEste es el capítulo ${capitulo}.\n` : ''}${biblia ? `${biblia}\n` : ''}${previos ? `Capítulos anteriores:\n${previos}\n` : ''}${idea ? `Idea para este capítulo: ${idea}\n` : ''}${planText ? `${planText}\n` : ''}${aprendizaje ? `${aprendizaje}\n` : ''}${correcciones.length ? `CORRECCIONES OBLIGATORIAS (la versión anterior falló en esto):\n- ${correcciones.join('\n- ')}\n` : ''}Reglas:
- ${REGLAS_PERSONAS} ${castPool.length ? 'Si aparece un personaje secundario (máximo 1 o 2), DEBE ser obligatoriamente uno del Elenco disponible usando su nombre exacto (así Flow recibe su foto real y no cambia de cara nunca).' : 'Puede aparecer como máximo 1 personaje secundario (también persona, diseño concreto).'}
- CREATIVIDAD Y SERIE REAL (PROHIBIDO "solo hablar a cámara"): contá una mini-película animada con acción física, movimiento de personajes, humor visual, utilería divertida, reacciones exageradas y un conflicto real que escale. Que los personajes se muevan por el espacio (caminen, entren por una puerta, se escondan, señalen algo que pasa, corran, giren la cámara hacia otra parte del lugar) en vez de quedarse quietos mirando al frente.
- Exactamente ${escenas} escenas de ${duracion} segundos (total ${escenas * duracion} s). CONTINUIDAD CON MOVIMIENTO ('Fotogramas'): cada escena arranca EXACTAMENTE desde el último cuadro de la anterior ('Inicio'). Usá movimientos de cámara naturales (seguimiento, paneo suave, dolly-in, cámara en mano) para revelar el siguiente espacio o gag SIN cortes secos ni teletransportar personajes.
- ESTRUCTURA DE EPISODIO: Escena 1: gancho en los primeros 2 segundos (${hook}) — VISUAL y en plena acción, nada de arrancar con un discurso mirando a cámara. ${escenas > 2 ? 'Escena 2: el problema escala con movimiento y un giro cómico o absurdo. ' : ''}Última escena: remate inesperado/divertido${serie ? ' + cliffhanger o guiño que conecte con el próximo capítulo' : ''}.
- "accion": describí acción física concreta, desplazamiento, expresiones y gags visuales (no solo "mira a cámara y dice"). "plano": variá de forma fluida con la cámara en movimiento. "camara": movimiento cinematográfico suave (paneo, seguimiento, acercamiento, etc.). "iluminacion" y "sonido": ricos y expresivos.
- "dialogo": "Nombre: frase" ágil, picante y natural en español latino (máx ${Math.round(duracion * 2)} palabras por escena; dejá respirar los gags visuales). "narracion": opcional, muy breve.
- "resumen": una frase con lo que pasó y el gancho que queda abierto para el próximo capítulo. "caption": texto corto y gracioso para el post con una pregunta al público. Apto para todo público.
Respondé SOLO JSON:
{"titulo":"","resumen":"","conflicto":{"deseo":"","obstaculo":"","giro":""},"personajes":[{"nombre":"","descripcion":""}],"escenas":[{"accion":"","plano":"","camara":"","iluminacion":"","sonido":"","dialogo":"","narracion":"","duracion":${duracion}}],"caption":"","hashtags":[]}`;
}

/** Fuerza al protagonista fijo en el reparto y vincula a los secundarios con su ficha exacta del elenco compartido. */
export function lockCharacter(story, personaje, elenco = []) {
  const pool = Array.isArray(elenco) ? elenco : [];
  const byName = new Map(pool.map(p => [String(p?.nombre || '').trim().toLowerCase(), p]));
  const otros = story.personajes
    .filter(p => p.nombre.toLowerCase() !== personaje.nombre.toLowerCase())
    .slice(0, pool.length ? 2 : 1)
    .map(p => {
      const match = byName.get(String(p.nombre || '').trim().toLowerCase());
      return match
        ? { id: match.id, nombre: match.nombre, descripcion: match.descripcion, filename: match.filename || '', imagenes: [] }
        : p;
    });
  return {
    ...story,
    estilo: ESTILO_CARTOON,
    personajes: [
      {
        ...(personaje.id ? { id: personaje.id } : {}),
        nombre: personaje.nombre,
        descripcion: personaje.descripcion,
        ...(personaje.filename ? { filename: personaje.filename } : {}),
        imagenes: []
      },
      ...otros
    ]
  };
}

export async function suggestCharacters(opts, { apiKey, fetchImpl } = {}) {
  const raw = await askGeminiJson(characterIdeasPrompt(opts), { apiKey, fetchImpl });
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.personajes) ? raw.personajes : [];
  return list.map(p => { try { return normalizeCharacter(p); } catch { return null; } }).filter(Boolean).slice(0, 4);
}

const ideaList = (raw, key) => (Array.isArray(raw) ? raw : Array.isArray(raw?.[key]) ? raw[key] : [])
  .map(x => ({ titulo: clip(x?.titulo, 100), premisa: clip(x?.premisa, 400), tono: clip(x?.tono, 80) }))
  .filter(x => x.titulo && x.premisa);

export async function suggestSeries(opts, { apiKey, fetchImpl } = {}) {
  const raw = await askGeminiJson(seriesIdeasPrompt(opts), { apiKey, fetchImpl, systemInstruction: showrunnerSystemPrompt(opts?.nicho) });
  const rows = Array.isArray(raw) ? raw : Array.isArray(raw?.series) ? raw.series : [];
  return ideaList(rows, 'series')
    .map(idea => ({ ...idea, biblia: normalizeBible(rows.find(r => clip(r?.titulo, 100) === idea.titulo) || {}) }))
    .slice(0, 5);
}

/** Completa la biblia de una serie que ya existe (series viejas creadas sin deseo/obstáculo/arco). */
export async function writeSeriesBible({ nicho = '', personaje, serie, elenco = [] } = {}, { apiKey, fetchImpl } = {}) {
  const prompt = `${seriesBiblePrompt({ nicho, personaje, elenco, cantidad: 1, reglasPersonas: REGLAS_PERSONAS })}
IMPORTANTE: la serie YA EXISTE y no se cambia: "${clip(serie?.titulo, 100)}" — ${clip(serie?.premisa, 400)}. Completá SOLO su biblia respetando título y premisa.`;
  const raw = await askGeminiJson(prompt, { apiKey, fetchImpl, systemInstruction: showrunnerSystemPrompt(nicho) });
  const row = Array.isArray(raw) ? raw[0] : raw;
  return normalizeBible(row || {});
}

export async function suggestStories(opts, { apiKey, fetchImpl } = {}) {
  return ideaList(await askGeminiJson(storyIdeasPrompt(opts), { apiKey, fetchImpl, systemInstruction: showrunnerSystemPrompt(opts?.nicho) }), 'ideas').slice(0, 6);
}

function readConflict(raw) {
  const c = raw?.conflicto && typeof raw.conflicto === 'object' ? raw.conflicto : {};
  return { deseo: clip(c.deseo, 200), obstaculo: clip(c.obstaculo, 200), giro: clip(c.giro, 200) };
}

/**
 * Escribe el capítulo con plan (motor, gancho, final y momento del arco que no se repiten), lo revisa sin IA
 * y, si falla el control (arranque quieto, sin conflicto, sin pregunta final, mucho diálogo), lo reescribe una vez.
 */
export async function writeEpisode(opts, { apiKey, fetchImpl } = {}) {
  const escenas = opts.escenas || 3;
  const duracion = opts.duracion || 10;
  const plan = opts.plan || pickEpisodePlan({ capitulo: opts.capitulo || 1, anteriores: opts.anteriores || [], serie: opts.serie });
  const systemInstruction = showrunnerSystemPrompt(opts?.nicho);
  let raw = await askGeminiJson(episodePrompt({ ...opts, plan }), { apiKey, fetchImpl, systemInstruction });
  let story = fitStory(raw, { escenas, duracion });
  let revision = reviewEpisode({ ...story, conflicto: readConflict(raw) }, { duracion });
  if (revision.length) {
    try {
      const raw2 = await askGeminiJson(episodePrompt({ ...opts, plan, correcciones: revision }), { apiKey, fetchImpl, systemInstruction });
      const story2 = fitStory(raw2, { escenas, duracion });
      const revision2 = reviewEpisode({ ...story2, conflicto: readConflict(raw2) }, { duracion });
      if (revision2.length < revision.length) { raw = raw2; story = story2; revision = revision2; }
    } catch {}
  }
  story = lockCharacter(story, opts.personaje, opts.elenco || []);
  return { story, resumen: clip(raw?.resumen, 300), conflicto: readConflict(raw), plan, revision };
}
