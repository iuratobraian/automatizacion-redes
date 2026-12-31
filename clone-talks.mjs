/**
 * clone-talks.mjs — «Charlas largas» de MI clon.
 * Una charla es un guion de muchas frases cortas. Cada frase se graba como clip de MI clon
 * (de a 3 por toma de Gemini) y después se unen en orden en un video largo.
 * Acá solo hay lógica pura (sin ffmpeg ni base de datos) para poder probarla.
 */
import { clonePhraseKey, CLONE_PHRASE_GROUPS, readCloneBank } from './clone-video.mjs';

export const CLONE_TALK_MAX_PHRASES = 40;
/** Un texto que dice MI clon palabra por palabra tiene más piezas que una charla de frases. */
export const CLONE_SPEECH_MAX_UNITS = 120;
export const CLONE_TALK_PHRASE_MAX_CHARS = 90;
const CLONE_TALK_BANK_MIN_PHRASES = 6;

const oneLine = (s) => String(s || '').replace(/×/g, '').replace(/\s+/g, ' ').trim();

/**
 * Banco de charlas listas (clone-bank/charlas.json): guiones del dueño de la agencia sobre su trabajo,
 * por tema y por rubro, ya partidos en frases de ~3 s. La charla diaria los usa sin depender de la IA.
 * Descarta charlas sin id o título, repetidas, con frases largas de más o con muy pocas frases.
 */
function loadTalkBank() {
  const raw = readCloneBank('charlas.json', {});
  const ids = new Set();
  const titles = new Set();
  const out = [];
  for (const t of (Array.isArray(raw?.talks) ? raw.talks : [])) {
    const id = String(t?.id || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
    const title = oneLine(t?.title).slice(0, 120);
    const titleKey = clonePhraseKey(title);
    if (!id || !titleKey || ids.has(id) || titles.has(titleKey)) continue;
    const seen = new Set();
    const phrases = (Array.isArray(t.phrases) ? t.phrases : []).map(oneLine)
      .filter(p => p.length <= CLONE_TALK_PHRASE_MAX_CHARS)
      .filter(p => { const k = clonePhraseKey(p); if (!k || seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, CLONE_TALK_MAX_PHRASES);
    if (phrases.length < CLONE_TALK_BANK_MIN_PHRASES) continue;
    ids.add(id);
    titles.add(titleKey);
    out.push({ id, title, topic: oneLine(t.topic).slice(0, 140), rubro: clonePhraseKey(t.rubro).replace(/ /g, '_') || 'general', phrases });
  }
  return out;
}

export const CLONE_TALK_BANK = Object.freeze(loadTalkBank());

/** Charla del banco por título (o id). Devuelve null si el tema no es una charla lista. */
export function findBankTalk(topic = '') {
  const key = clonePhraseKey(topic);
  if (!key) return null;
  const id = String(topic).trim().toLowerCase();
  return CLONE_TALK_BANK.find(t => clonePhraseKey(t.title) === key || t.id === id) || null;
}

const groupPhrases = (key) => (CLONE_PHRASE_GROUPS.find(g => g.key === key)?.phrases || []);
/** Frases que ya abren una charla (ganchos): delante no va otro arranque, el gancho es lo primero que se escucha. */
const OPENER_KEYS = new Set([...CLONE_TALK_BANK.map(t => t.phrases[0]), ...groupPhrases('arranques'), ...groupPhrases('ganchos_agencia')].map(clonePhraseKey));
/** Frases que ya cierran una charla (invitación final): detrás no va otro cierre. */
const CLOSER_KEYS = new Set([...CLONE_TALK_BANK.map(t => t.phrases.at(-1)), ...groupPhrases('cierres'), ...groupPhrases('cta_agencia')].map(clonePhraseKey));

/**
 * Conectores que se pueden meter en cualquier lugar sin cambiar el sentido. Quedan afuera los que dependen
 * de la posición («Lo segundo es esto.», «Y lo tercero...», «Volviendo a lo anterior...»), los que piden una
 * continuación exacta («La verdad que...», «¿Viste cuando pasa esto?») y los que afirman algo del contenido
 * («Es un golazo.», «Esto ahorra un montón de tiempo.»): metidos a ciegas hacen que la charla no tenga sentido.
 */
const SAFE_OPENERS = ['Mirá, te digo la verdad.', 'Escuchá esto.', 'Bueno, a ver...', 'Prestá atención a esto.', 'Dejame que te explique.', 'Vamos al grano.', 'Hoy te quiero contar algo.', 'Fijate esto.', 'Hablemos de algo clave.'];
// Sin adversativos («Pero ojo...», «Ahora bien...», «Por otro lado...»): metidos a ciegas contradicen una idea que sigue.
const SAFE_MIDDLES = ['Y fijate una cosa.', 'Y acá viene lo importante.', 'Además de eso...', 'Esto es clave.', 'No es un detalle menor.', 'Anotalo.', 'Esto marca la diferencia.'];
/** Un cierre tiene que terminar la charla: nada que quede colgado («Así que nada...») ni que prometa otra parte. */
const SAFE_CLOSERS = ['Probalo y contame.', 'Cualquier duda, acá estoy.', 'Escribime si tenés dudas.', 'Contame en comentarios cómo te fue.', 'Seguime para más de esto.', 'Guardalo para tenerlo a mano.', 'Si te sirvió, compartilo.', 'Te leo en comentarios.'];

/** Rota un pool: primero los que ya tienen clip (no gastan tomas), y entre ellos va cambiando según `seed`. */
function pickFrom(list, avail, seed = 0) {
  const known = list.filter(p => avail.has(clonePhraseKey(p)));
  const pick = known.length ? known : list;
  return pick[Math.abs(Number(seed) || 0) % pick.length];
}

/** Arranque para una charla: la IA lo recibe en el prompt para que la primera frase siga natural desde ahí. */
export function pickTalkOpener(availableKeys = new Set(), seed = Date.now()) {
  const avail = availableKeys instanceof Set ? availableKeys : new Set(availableKeys || []);
  return pickFrom(SAFE_OPENERS, avail, Math.floor(Number(seed) / 86400000));
}

/** Parte un texto largo en trozos de hasta `max` caracteres cortando por comas o espacios. */
function splitLong(text, max) {
  const out = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    let cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '));
    if (cut < max * 0.4) cut = window.lastIndexOf(' ');
    if (cut <= 0) {
      // Sin espacios ni comas: corte duro sin perder letras
      out.push(rest.slice(0, max));
      rest = rest.slice(max).trim();
      continue;
    }
    out.push(rest.slice(0, cut + (rest[cut] === ',' || rest[cut] === ';' ? 1 : 0)).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Convierte un guion (texto libre o una frase por línea) en frases cortas que el clon puede decir
 * en ~3 s cada una. Corta por renglón, después por punto/pregunta, y si sigue largo por comas.
 */
export function parseTalkScript(script = '', max = CLONE_TALK_MAX_PHRASES) {
  const limit = Math.max(1, Math.min(CLONE_TALK_MAX_PHRASES, Number(max) || CLONE_TALK_MAX_PHRASES));
  return parseTalkIdeas(script).flat().slice(0, limit);
}

/** Igual que parseTalkScript pero agrupado por idea (cada oración = un grupo de 1 o más frases cortas). */
export function parseTalkIdeas(script = '') {
  const ideas = [];
  const lines = String(script || '')
    .replace(/×/g, '')
    .split(/\r?\n+/)
    .map(l => l.replace(/^\s*(?:\d+[.)\-:]|[-•*])\s*/, '').trim())
    .filter(Boolean);
  for (const line of lines) {
    for (const s of line.split(/(?<=[.!?…])\s+/).map(x => x.trim()).filter(Boolean)) {
      const pieces = splitLong(s, CLONE_TALK_PHRASE_MAX_CHARS).filter(p => clonePhraseKey(p));
      if (pieces.length) ideas.push(pieces);
    }
  }
  return ideas;
}

/**
 * Arma una charla intercalando conectores rioplatenses entre las ideas:
 * arranque → idea → (transición o énfasis) → idea … → cierre.
 * Prefiere conectores que ya tienen clip (`availableKeys`) para no gastar tomas nuevas,
 * y rota para no repetir el mismo conector seguido.
 */
export function buildTalkPhrases({ ideas = [], availableKeys = new Set(), withConnectors = true, opener = '', closer = true, max = CLONE_TALK_MAX_PHRASES } = {}) {
  // Cada idea puede ser un texto o un grupo de frases (una oración larga partida): el conector nunca la corta.
  const clean = (Array.isArray(ideas) ? ideas : [])
    .map(i => (Array.isArray(i) ? i : [i]).map(p => String(p || '').trim()).filter(Boolean))
    .filter(g => g.length);
  if (!withConnectors || !clean.length) return clean.flat().slice(0, max);
  const avail = availableKeys instanceof Set ? availableKeys : new Set(availableKeys || []);
  // Primero los que ya tienen clip; si no hay, la lista segura en orden.
  const ordered = (list) => [...list.filter(p => avail.has(clonePhraseKey(p))), ...list.filter(p => !avail.has(clonePhraseKey(p)))];
  const middles = ordered(SAFE_MIDDLES);
  let mi = 0;
  const first = clonePhraseKey(clean[0][0]);
  // Una charla que ya abre con un gancho o cierra con una invitación (las del banco) no lleva otro conector ahí.
  const start = OPENER_KEYS.has(first) || (opener && clonePhraseKey(opener) === first) ? '' : (opener || ordered(SAFE_OPENERS)[0]);
  const out = start ? [start] : [];
  // Un conector no se repite dentro de la charla (dos «Así que nada...» suenan a error, aunque usen el mismo clip).
  const used = new Set([...clean.flat(), start].map(clonePhraseKey));
  clean.forEach((idea, i) => {
    out.push(...idea);
    // Un conector cada 2 ideas: suficiente para que suene natural sin alargar de más.
    if (i < clean.length - 1 && i % 2 === 1) {
      const next = middles.slice(mi).concat(middles.slice(0, mi)).find(p => !used.has(clonePhraseKey(p)));
      mi++;
      if (next) { used.add(clonePhraseKey(next)); out.push(next); }
    }
  });
  if (closer && !CLOSER_KEYS.has(clonePhraseKey(clean.at(-1).at(-1)))) {
    const end = ordered(SAFE_CLOSERS).find(p => !used.has(clonePhraseKey(p)));
    if (end) out.push(end);
  }
  return out.filter(Boolean).slice(0, max);
}

/**
 * Estilo («look») de una charla. Las charlas nuevas son del Avatar (remera blanca, fondo de la foto) y solo
 * se arman con clips de charlas del Avatar; las viejas de MI clon siguen con sus clips. No se mezclan
 * porque la ropa cambia y el corte se notaría.
 */
export const TALK_LOOKS = Object.freeze(['avatar', 'clon']);
export const normalizeTalkLook = (v) => (v === 'avatar' ? 'avatar' : 'clon');

/** Clip de una charla del Avatar: frase suelta que también usa el resto del Avatar y la Fábrica. */
export const isAvatarTalkClip = (u) => Boolean(u && u.avatarTalkClip && u.cloneType !== 'complete');

/** Texto que dice un clip (las charlas del Avatar guardan los dos campos; un gancho del Avatar solo `avatarPhrase`). */
export const clipPhraseText = (u) => String(u?.clonePhrase || u?.avatarPhrase || '');

/** Clip de MI clon (los viejos de frases, que ahora viven en la carpeta Avatar, y las palabras sueltas nuevas). */
const isCloneClip = (u) => Boolean((u.category === 'mi_clon' || u.groupId === 'folder_mi_clon' || u.isCloneVideo || u.cloneLegacy) && !u.avatarTalkClip);

/**
 * `kind` 'palabras' (texto de MI clon) solo usa palabras sueltas grabadas; una charla vieja de frases solo usa
 * los clips viejos de frases. No se mezclan: son tomas distintas y el corte se notaría.
 */
const isUsableClip = (u, look = 'clon', kind = 'frases', disabledLooks = null) => Boolean(
  u && u.status !== 'trashed' && u.cloneType !== 'complete'
  && (normalizeTalkLook(look) === 'avatar'
    // Charlas del Avatar: cualquier clip del Avatar que diga la frase (menos los de un look apagado); talkCoverage
    // prefiere el del look actual. Antes solo servía el look actual: cada toma creaba un look nuevo y las frases
    // ya grabadas no se detectaban y se volvían a pedir a Gemini.
    ? isAvatarTalkClip(u) && !(disabledLooks && u.avatarLookId && disabledLooks.has(u.avatarLookId))
    : isCloneClip(u) && (kind === 'palabras' ? u.cloneUnit === 'palabra' : u.cloneUnit !== 'palabra'))
);

/**
 * Pasa a la carpeta Avatar lo que MI clon grabó cuando eran frases (clips y videos unidos), marcado `cloneLegacy`:
 * MI clon queda para las palabras sueltas. Siguen sirviendo entre ellos (charlas viejas, «Unir elegidos») y en la
 * Fábrica, pero no se mezclan con los clips de remera blanca del Avatar. Devuelve cuántos movió.
 */
export function migrateLegacyCloneUploads(client) {
  let moved = 0;
  // Un video unido de un texto de palabras es de MI clon aunque no tenga `cloneUnit`.
  const wordTalks = new Set((Array.isArray(client?.cloneTalks) ? client.cloneTalks : []).filter(t => t?.kind === 'palabras').map(t => t.id));
  for (const u of Array.isArray(client?.uploads) ? client.uploads : []) {
    if (!u || u.cloneLegacy || u.avatarTalkClip || u.avatarTalkVideo || u.cloneUnit === 'palabra') continue;
    if (u.cloneTalkId && wordTalks.has(u.cloneTalkId)) continue;
    if (!(u.category === 'mi_clon' || u.groupId === 'folder_mi_clon' || u.isCloneVideo)) continue;
    u.cloneLegacy = true;
    u.isCloneVideo = true;
    u.category = 'avatar';
    u.groupId = 'folder_avatar';
    u.groupName = 'Avatar';
    // Un video unido es la persona hablando entera: la Fábrica no lo usa de apoyo.
    if (u.cloneType === 'complete') u.avatarTalkVideo = true;
    moved++;
  }
  return moved;
}

/**
 * Para cada frase de la charla busca un clip de MI clon que la diga.
 * Prefiere un clip de una sola frase. Una toma entera sin cortar («a | b | c») solo sirve si la charla
 * dice esas mismas frases seguidas y en ese orden (si no, el clon diría frases de más); queda marcada `multi`.
 * `look` elige de qué clips sale la charla ('avatar' o 'clon', ver TALK_LOOKS).
 */
export function talkCoverage(phrases = [], uploads = [], { look = 'clon', kind = 'frases', lookId = 'look_remera_blanca', disabledLookIds = null } = {}) {
  const single = new Map();
  const takes = [];
  const wantLook = lookId || 'look_remera_blanca';
  const disabled = disabledLookIds instanceof Set ? disabledLookIds : (Array.isArray(disabledLookIds) ? new Set(disabledLookIds) : null);
  // 0 = mismo look (o sin look), 1 = otro look: con el mismo texto gana el del vestuario actual.
  const rank = (u) => (normalizeTalkLook(look) === 'avatar' && u.avatarLookId && u.avatarLookId !== wantLook ? 1 : 0);
  const usable = (Array.isArray(uploads) ? uploads : []).filter(u => isUsableClip(u, look, kind, disabled));
  for (const u of usable.slice().sort((a, b) => rank(a) - rank(b))) {
    const parts = clipPhraseText(u).split(' | ').map(clonePhraseKey).filter(Boolean);
    if (parts.length === 1) { if (!single.has(parts[0])) single.set(parts[0], u.id); }
    else if (parts.length > 1) takes.push({ id: u.id, parts });
  }
  const list = (Array.isArray(phrases) ? phrases : []).map(phrase => {
    const key = clonePhraseKey(phrase);
    const uploadId = single.get(key) || null;
    return { phrase, key, uploadId, multi: false };
  });
  for (let i = 0; i < list.length; i++) {
    if (list[i].uploadId) continue;
    const take = takes.find(t => t.parts.every((k, j) => list[i + j] && list[i + j].key === k && !list[i + j].uploadId));
    if (!take) continue;
    take.parts.forEach((_, j) => { list[i + j].uploadId = take.id; list[i + j].multi = true; list[i + j].takeStart = j === 0; });
    i += take.parts.length - 1;
  }
  return list;
}

/** Frases sin clip, sin repetir y en el orden de la charla (las que hay que generar). */
export function missingTalkPhrases(coverage = []) {
  const seen = new Set();
  const out = [];
  for (const c of coverage) {
    if (c.uploadId || !c.key || seen.has(c.key)) continue;
    seen.add(c.key);
    out.push(c.phrase);
  }
  return out;
}

/** Orden final de clips para unir: salta huecos y una toma entera entra una sola vez (en su primera frase). */
export function talkClipOrder(coverage = []) {
  return coverage.filter(c => c.uploadId && (!c.multi || c.takeStart)).map(c => c.uploadId);
}

/** Normaliza una charla guardada (lo que viene del panel o de la base). */
export function normalizeTalk(raw = {}, nowIso = new Date().toISOString()) {
  // 'palabras': texto libre que MI clon dice uniendo clips de palabras sueltas. 'frases': charla de frases.
  const kind = raw.kind === 'palabras' ? 'palabras' : 'frases';
  const phrases = Array.isArray(raw.phrases) && raw.phrases.length
    ? raw.phrases.map(p => String(p || '').replace(/×/g, '').trim()).filter(p => clonePhraseKey(p)).map(p => p.slice(0, 160)).slice(0, kind === 'palabras' ? CLONE_SPEECH_MAX_UNITS : CLONE_TALK_MAX_PHRASES)
    : parseTalkScript(raw.script || '');
  return {
    id: String(raw.id || `talk_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`).replace(/[^\w-]/g, '').slice(0, 40),
    title: String(raw.title || '').trim().slice(0, 120) || (phrases[0] || 'Charla').slice(0, 60),
    phrases,
    joinMode: raw.joinMode === 'directo' ? 'directo' : 'dinamico',
    // Sin `look` guardado = charla vieja de MI clon. Las nuevas las crea el Avatar con look 'avatar'.
    look: normalizeTalkLook(raw.look),
    kind,
    // 'review': la escribió la IA y espera que el usuario la lea y confirme antes de grabar.
    status: ['draft', 'review', 'generating', 'composing', 'done', 'error'].includes(raw.status) ? raw.status : 'draft',
    progress: String(raw.progress || '').slice(0, 200),
    error: String(raw.error || '').slice(0, 300),
    uploadId: raw.uploadId ? String(raw.uploadId) : '',
    createdAt: raw.createdAt || nowIso,
    updatedAt: nowIso
  };
}
