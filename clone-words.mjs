/**
 * clone-words.mjs — MI clon palabra por palabra.
 *
 * El clon graba tandas de ~10 s con palabras o expresiones cortas («hola», «cómo estás», «vos», «te hago una
 * pregunta»…) separadas por pausas, se cortan en un clip por palabra y después se unen para decir cualquier texto.
 * Para armar un texto se busca primero la expresión grabada más larga («te hago una pregunta» antes que
 * «te» + «hago»…) y lo que no esté grabado queda como palabra suelta para grabar.
 * Acá solo hay lógica pura (sin ffmpeg ni base de datos) para poder probarla.
 */
import { clonePhraseKey, readCloneBank } from './clone-video.mjs';
import { CLONE_SPEECH_MAX_UNITS } from './clone-talks.mjs';

/** Palabras por toma de Gemini (~10 s con una pausa de 0,7 s entre cada una). */
export const CLONE_WORDS_PER_TAKE = 6;
/** Una expresión del banco tiene como mucho estas palabras (más larga ya es una frase). */
export const CLONE_UNIT_MAX_WORDS = 6;
const UNIT_MAX_CHARS = 60;

/** Grupos del banco (clone-bank/palabras.json), sin repetidas por `clonePhraseKey` («él» y «el» son la misma). */
function loadWordGroups() {
  const raw = readCloneBank('palabras.json', []);
  const seen = new Set();
  const out = [];
  for (const g of Array.isArray(raw) ? raw : []) {
    const words = [];
    for (const w of Array.isArray(g?.words) ? g.words : []) {
      const text = String(w || '').trim();
      const k = clonePhraseKey(text);
      if (!k || seen.has(k) || text.length > UNIT_MAX_CHARS || k.split(' ').length > CLONE_UNIT_MAX_WORDS) continue;
      seen.add(k);
      words.push(text);
    }
    if (g?.key && words.length) out.push({ key: String(g.key), label: String(g.label || g.key), words });
  }
  return out;
}

export const CLONE_WORD_GROUPS = Object.freeze(loadWordGroups());
export const CLONE_WORD_UNITS = Object.freeze(CLONE_WORD_GROUPS.flatMap(g => g.words));

/** Sirve como palabra/expresión de MI clon: corta (≤ 60 caracteres y ≤ 6 palabras). */
export function isCloneWordUnit(w) {
  const k = clonePhraseKey(w);
  return Boolean(k) && String(w).trim().length <= UNIT_MAX_CHARS && k.split(' ').length <= CLONE_UNIT_MAX_WORDS;
}

/** Palabras activas del clon: las propias del cliente + el banco, menos las que quitó. */
export function cloneActiveWords(cfg = {}) {
  const removed = new Set((Array.isArray(cfg?.removedPhrases) ? cfg.removedPhrases : []).map(clonePhraseKey).filter(Boolean));
  const seen = new Set();
  const out = [];
  for (const w of [...(Array.isArray(cfg?.customPhrases) ? cfg.customPhrases : []), ...CLONE_WORD_UNITS]) {
    const k = clonePhraseKey(w);
    // Una frase propia vieja (de cuando MI clon grababa frases) no entra como palabra.
    if (!k || removed.has(k) || seen.has(k) || !isCloneWordUnit(w)) continue;
    seen.add(k);
    out.push(String(w).trim());
  }
  return out;
}

/** Palabra tal como se escribió, sin signos alrededor («Hola,» → «Hola», «¿vos?» → «vos»). */
const bareWord = (w) => String(w || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** Corta un texto en palabras: [{ word, key, ask }] (`ask`: la palabra cierra una pregunta, «estás?»). */
export function speechTokens(text = '') {
  // «post-venta» u «online/offline» son dos palabras para el clon.
  return String(text || '').replace(/×/g, ' ').split(/[\s\/\-–—]+/)
    .map(w => ({ word: bareWord(w), key: clonePhraseKey(w), ask: /\?/.test(w) }))
    .filter(t => t.word && t.key && !t.key.includes(' '));
}

/**
 * Parte un texto en las unidades que dice el clon, una por clip.
 * `units`: expresiones conocidas, primero las ya grabadas (su texto es el del clip) y después las del banco.
 * En cada lugar usa la expresión conocida más larga que coincida palabra por palabra; si no hay, la palabra sola.
 */
export function planCloneSpeech(text = '', units = [], { max = CLONE_SPEECH_MAX_UNITS } = {}) {
  const known = new Map();
  let longest = 1;
  for (const u of Array.isArray(units) ? units : []) {
    const k = clonePhraseKey(u);
    if (!k || known.has(k)) continue;
    const n = k.split(' ').length;
    if (n > CLONE_UNIT_MAX_WORDS) continue;
    known.set(k, String(u).trim());
    longest = Math.max(longest, n);
  }
  const tokens = speechTokens(text);
  // Una expresión con tono de pregunta («¿Sabés qué?») solo entra donde el texto pregunta: dicha en medio
  // de una afirmación («sabés qué es…») se notaría el cambio de tono.
  const fits = (surface, lastToken) => !/\?/.test(surface) || lastToken.ask;
  const out = [];
  for (let i = 0; i < tokens.length && out.length < max;) {
    let took = 0;
    for (let len = Math.min(longest, tokens.length - i); len >= 2; len--) {
      const k = tokens.slice(i, i + len).map(t => t.key).join(' ');
      if (known.has(k) && fits(known.get(k), tokens[i + len - 1])) { out.push(known.get(k)); took = len; break; }
    }
    if (!took) {
      const single = known.get(tokens[i].key);
      out.push(single && fits(single, tokens[i]) ? single : tokens[i].word);
      took = 1;
    }
    i += took;
  }
  return out;
}

/** Textos de los clips de palabras sueltas ya grabados del clon (sin tomas enteras «a | b | c»). */
export function recordedCloneUnits(uploads = []) {
  const out = [];
  for (const u of Array.isArray(uploads) ? uploads : []) {
    // Solo palabras sueltas: los clips viejos de frases son otra toma y no se mezclan.
    if (!u || u.status === 'trashed' || u.cloneType === 'complete' || u.avatarTalkClip || u.cloneUnit !== 'palabra') continue;
    const t = String(u.clonePhrase || '').trim();
    if (t && !t.includes(' | ')) out.push(t);
  }
  return out;
}
