/**
 * Guionista de series de dibujos animados (Gemini texto).
 * - Personajes: siempre PERSONAS (nada de animales ni objetos), en estilo dibujo animado 3D.
 * - Historias: problemas del día a día con los que la gente se identifica, con humor y gancho.
 * - Series: cada capítulo recuerda lo anterior y termina con algo que deja ganas del próximo.
 * - Reglas de guion y de serie: cartoon-script-rules.mjs (iguales para todos los clientes).
 */
import { askGeminiJson, fitStory, STORY_HOOKS } from './cartoon-story-bot.mjs';
import { showrunnerPrompt, coldViewerPrompt, readVerdict, momentRanges } from './cartoon-script-rules.mjs';
import { getRoleLessons } from './team-academy.mjs';
import {
  seriesBiblePrompt, normalizeBible, bibleBlock, pickEpisodePlan, episodePlanBlock, inspectEpisode,
  HOOK_OPENERS, STORY_ENGINES
} from './cartoon-writers-room.mjs';

/** Reglas del guion + público del cliente + lo que se le enseñó al showrunner desde el chat del equipo. */
function sistema(opts) {
  let lecciones = [];
  try { lecciones = getRoleLessons('cartoon_showrunner', { limit: 5 }).map(l => l.text).filter(Boolean); } catch {}
  return showrunnerPrompt({ ...opts, lecciones });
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
La "premisa" es la historia completa en una frase simple: "X quiere A, pero B, y al final C". Un solo problema, un solo lugar, como mucho 2 personajes, y que la entienda alguien que nunca vio la serie.
${REGLAS_PERSONAS}
Respondé SOLO JSON: [{"titulo":"","premisa":""}]`;
}

/**
 * Guion de un capítulo: escenas de duración fija, protagonista fijo y gancho al próximo capítulo.
 * Las reglas del guion van en la instrucción de sistema (showrunnerPrompt); acá va el caso puntual y el formato.
 * `borrador` + `correcciones`: segunda vuelta, corrige lo escrito en vez de inventar otra historia.
 */
export function episodePrompt({ nicho = '', personaje, serie, anteriores = [], capitulo = 1, idea = '', escenas = 3, duracion = 10, gancho, elenco = [], plan = null, aprendizaje = '', correcciones = [], borrador = null } = {}) {
  const planHook = plan ? HOOK_OPENERS.find(h => h.id === plan.gancho)?.texto : '';
  const hook = gancho || planHook || STORY_HOOKS[Math.floor(Math.random() * STORY_HOOKS.length)];
  const biblia = bibleBlock(serie);
  const planText = episodePlanBlock(plan, { escenas });
  const r = momentRanges(duracion);
  const previos = anteriores.slice(-4).map(a => `Cap. ${a.capitulo}: ${a.titulo} — ${a.resumen || ''}`).join('\n');
  const castPool = (Array.isArray(elenco) ? elenco : [])
    .filter(p => p?.nombre && p.nombre.toLowerCase() !== String(personaje?.nombre || '').toLowerCase());
  const castBlock = castPool.length
    ? `Elenco disponible con imagen propia (si la historia necesita un secundario, elegí 1 de acá; PROHIBIDO inventar nombres nuevos fuera de este elenco):\n${castPool.map(p => `- ${p.nombre} (${p.rubro || 'secundario'}): ${p.descripcion}`).join('\n')}\n`
    : '';
  const arreglar = correcciones.length
    ? `${borrador ? `BORRADOR ANTERIOR:\n${JSON.stringify(borrador)}\n` : ''}CORRECCIONES OBLIGATORIAS (${borrador ? 'mantené la misma historia y arreglá esto; si la historia es confusa, simplificala' : 'la versión anterior falló en esto'}):\n- ${correcciones.join('\n- ')}\n`
    : '';
  return `Escribí el guion de un capítulo de una serie de dibujos animados. Negocio del cliente: ${nicho || 'servicios'}.
Protagonista FIJO (siempre igual): ${personaje.nombre} — ${personaje.descripcion}. Personalidad: ${personaje.personalidad || 'simpático'}.
${castBlock}${serie ? `Serie: "${serie.titulo}". ${serie.premisa}\nEste es el capítulo ${capitulo}.\n` : ''}${biblia ? `${biblia}\n` : ''}${previos ? `Capítulos anteriores (para no repetir y ser coherente; el que mira NO los vio, así que nada puede depender de conocerlos):\n${previos}\n` : ''}${idea ? `Idea para este capítulo (manda sobre todo lo demás): ${idea}\n` : ''}${planText ? `${planText}\n` : ''}${aprendizaje ? `${aprendizaje}\n` : ''}${arreglar}Este capítulo:
- ${REGLAS_PERSONAS} ${castPool.length ? 'Si aparece un personaje secundario (máximo 1), DEBE ser del Elenco disponible, con su nombre exacto (así recibe su foto real y no cambia de cara).' : 'Puede aparecer como máximo 1 personaje secundario (también persona, diseño concreto).'}
- Exactamente ${escenas} escenas de ${duracion} segundos (total ${escenas * duracion} s).
- Escena 1: gancho en los primeros 2 segundos (${hook}). Se entiende quién es, qué quiere y qué salió mal, y queda a la vista lo que después sirve para el remate.
${escenas > 2 ? '- Escena 2: intenta arreglarlo y, por hacerlo, el problema empeora.\n' : ''}- Escena ${escenas}: ${escenas > 2 ? 'consecuencia directa de la 2; ' : 'por intentar arreglarlo empeora y enseguida '}se responde la pregunta con un remate inesperado que usa algo ya visto.${serie ? ' Los últimos 2 segundos pueden dejar UN hilo para el próximo capítulo, después de cerrar este.' : ''}
Primero pensá la historia y recién después las escenas. Orden y contenido de cada campo:
- "logline": la historia en una frase simple: "X quiere A, pero B, y al final C".
- "conflicto": "deseo", "obstaculo" y "giro" de ESTE capítulo.
- "escenas[].lugar": dónde pasa, con 3 detalles visuales. Copiá el MISMO texto en todas las escenas.
- "escenas[].enEscena": nombres de los que se ven. Los mismos desde la escena 1.
- "escenas[].causa": qué hecho de la escena anterior provoca esta (en la escena 1, qué acaba de pasar).
- "escenas[].momentos": exactamente 3 textos: qué se VE en los segundos ${r[0]}, ${r[1]} y ${r[2]}. Una sola acción física por momento, con nombre propio ("Ana empuja la puerta", nunca "ella" ni "él"), el gesto de la cara y el objeto que usa. Sin escribir los segundos.
- "escenas[].fin": el último cuadro: quién queda dónde, qué tiene en la mano y qué cara pone. La escena siguiente arranca ahí.
- "escenas[].dialogo": "Nombre: frase / Nombre: frase", en español natural de todos los días (máx ${Math.round(duracion * 2)} palabras por escena; dejá respirar la acción). "narracion": vacía, salvo que sea imprescindible.
- "plano", "camara", "iluminacion", "sonido": cortos y al servicio de la acción. Un solo movimiento de cámara suave por escena. El sonido marca el golpe de cada momento.
- "resumen": qué pasó y qué hilo queda abierto. "caption": una línea graciosa y una pregunta fácil de contestar.
Antes de responder, leelo como alguien que no sabe nada: si no podés decir qué quería, qué se lo impidió y cómo terminó, reescribilo más simple.
Respondé SOLO JSON:
{"titulo":"","logline":"","conflicto":{"deseo":"","obstaculo":"","giro":""},"personajes":[{"nombre":"","descripcion":""}],"escenas":[{"lugar":"","enEscena":[""],"causa":"","momentos":["","",""],"fin":"","dialogo":"","narracion":"","plano":"","camara":"","iluminacion":"","sonido":"","duracion":${duracion}}],"resumen":"","caption":"","hashtags":[]}`;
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
  const raw = await askGeminiJson(seriesIdeasPrompt(opts), { apiKey, fetchImpl, systemInstruction: sistema({ client: opts?.client, serie: true }) });
  const rows = Array.isArray(raw) ? raw : Array.isArray(raw?.series) ? raw.series : [];
  return ideaList(rows, 'series')
    .map(idea => ({ ...idea, biblia: normalizeBible(rows.find(r => clip(r?.titulo, 100) === idea.titulo) || {}) }))
    .slice(0, 5);
}

/** Completa la biblia de una serie que ya existe (series viejas creadas sin deseo/obstáculo/arco). */
export async function writeSeriesBible({ nicho = '', personaje, serie, elenco = [], client = null } = {}, { apiKey, fetchImpl } = {}) {
  const prompt = `${seriesBiblePrompt({ nicho, personaje, elenco, cantidad: 1, reglasPersonas: REGLAS_PERSONAS })}
IMPORTANTE: la serie YA EXISTE y no se cambia: "${clip(serie?.titulo, 100)}" — ${clip(serie?.premisa, 400)}. Completá SOLO su biblia respetando título y premisa.`;
  const raw = await askGeminiJson(prompt, { apiKey, fetchImpl, systemInstruction: sistema({ client, serie: true }) });
  const row = Array.isArray(raw) ? raw[0] : raw;
  return normalizeBible(row || {});
}

export async function suggestStories(opts, { apiKey, fetchImpl } = {}) {
  return ideaList(await askGeminiJson(storyIdeasPrompt(opts), { apiKey, fetchImpl, systemInstruction: sistema({ client: opts?.client }) }), 'ideas').slice(0, 6);
}

function readConflict(raw) {
  const c = raw?.conflicto && typeof raw.conflicto === 'object' ? raw.conflicto : {};
  return { deseo: clip(c.deseo, 200), obstaculo: clip(c.obstaculo, 200), giro: clip(c.giro, 200) };
}

const MAX_VUELTAS = 3;
const MAX_ESPERA_MS = 60_000; // el panel espera la respuesta: pasado esto no se empieza otra vuelta

/**
 * Escribe el capítulo y lo revisa dos veces: un control sin IA (estructura, lugar, personajes, textos imposibles) y un
 * «espectador en frío» que lee solo lo que se ve y se oye y dice si se entendió. Si algo falla, corrige el mismo
 * borrador (hasta 3 vueltas) y se queda con la mejor versión. `calidad.aprobado` decide si el modo automático gasta puntos.
 */
export async function writeEpisode(opts, { apiKey, fetchImpl } = {}) {
  const escenas = opts.escenas || 3;
  const duracion = opts.duracion || 10;
  const elenco = opts.elenco || [];
  const plan = opts.plan || pickEpisodePlan({ capitulo: opts.capitulo || 1, anteriores: opts.anteriores || [], serie: opts.serie, idea: opts.idea });
  const systemInstruction = sistema({ client: opts.client });
  const permitidos = elenco.length ? [opts.personaje.nombre, ...elenco.map(p => p.nombre)] : [];
  const limite = Date.now() + MAX_ESPERA_MS;
  let mejor = null;
  let borrador = null;
  let correcciones = [];
  for (let vuelta = 1; vuelta <= MAX_VUELTAS && (vuelta === 1 || Date.now() < limite); vuelta++) {
    let v;
    try {
      const raw = await askGeminiJson(episodePrompt({ ...opts, plan, borrador, correcciones }), { apiKey, fetchImpl, systemInstruction, temperature: vuelta === 1 ? 0.9 : 0.6 });
      const story = fitStory(raw, { escenas, duracion });
      const control = inspectEpisode({ ...story, conflicto: readConflict(raw) }, { duracion, escenas, permitidos });
      v = { raw, story, control, graves: control.filter(x => x.grave).length, veredicto: null };
    } catch (err) {
      if (!mejor) throw err;
      break;
    }
    // Con fallas graves no hace falta preguntarle al espectador: ya hay que corregir.
    if (!v.graves) {
      v.veredicto = await askGeminiJson(coldViewerPrompt(v.story), { apiKey, fetchImpl, temperature: 0.2 }).then(readVerdict).catch(() => null);
    }
    v.aprobado = !v.graves && v.veredicto?.aprobado !== false;
    if (!mejor || rank(v) > rank(mejor)) mejor = v;
    correcciones = [...v.control.map(x => x.texto), ...(v.veredicto?.aprobado === false ? v.veredicto.problemas : [])];
    if (!correcciones.length) break;
    borrador = v.raw;
  }
  const { raw, control, veredicto } = mejor;
  const story = lockCharacter(mejor.story, opts.personaje, elenco);
  return {
    story, resumen: clip(raw?.resumen, 300), conflicto: readConflict(raw), plan,
    revision: [...control.map(x => x.texto), ...(veredicto?.aprobado === false ? veredicto.problemas : [])],
    calidad: { aprobado: mejor.aprobado, nota: veredicto?.nota ?? null, entendi: veredicto?.entendi || '' }
  };
}

/** Orden entre versiones: primero sin fallas graves, después la nota del espectador y al final los detalles. */
function rank(v) {
  return -100 * v.graves + 5 * (v.veredicto?.nota ?? 5) - v.control.length;
}
