/**
 * avatar-phrase-kit.mjs — Kit de frases del avatar y del clon, especializado por nicho.
 *
 * Idea: el avatar (o el clon) graba UNA vez un juego de frases con palabras del rubro, y cada frase cumple
 * una FUNCIÓN en el relato (abrir con un error, preguntar por la causa, dar paso a la solución, cerrar con
 * un debate…). La frase no nombra un tema puntual, así sirve para cualquier tema del nicho; el tema lo pone
 * la asistente (voz en off) y el texto en pantalla, que tienen que cumplir lo que la frase promete.
 *
 * Datos: avatar-hooks-bank/kit/<nicho>.json → { "<función>": ["frase", "frase"], ... }
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'avatar-hooks-bank', 'kit');

/**
 * Funciones del relato. `next` es el contrato: lo que el bloque siguiente (asistente o pantalla)
 * TIENE que entregar para que la frase del avatar quede conectada con el tema.
 */
export const AVATAR_PHRASE_FUNCTIONS = Object.freeze({
  abre_error: { moment: 'apertura', label: 'Abre con un error', next: 'Nombrá el error concreto que comete la gente con este tema y qué le cuesta.' },
  abre_mito: { moment: 'apertura', label: 'Abre con un mito', next: 'Decí la creencia que todos repiten sobre este tema y mostrá por qué no es así.' },
  abre_pregunta: { moment: 'apertura', label: 'Abre con una pregunta que le hacen', next: 'Planteá la pregunta tal como la haría un cliente y empezá a responderla.' },
  abre_secreto: { moment: 'apertura', label: 'Abre con algo que no se cuenta', next: 'Contá lo que el público no ve de este tema: cómo funciona por dentro o qué se calla.' },
  abre_pasos: { moment: 'apertura', label: 'Abre con un paso a paso', next: 'Anunciá cuántos pasos son y qué se logra; después dalos en orden.' },
  giro_causa: { moment: 'giro', label: 'Pregunta por la causa', next: 'Explicá por qué pasa, con un detalle concreto del rubro.' },
  giro_trampa: { moment: 'giro', label: 'Avisa que hay una trampa', next: 'Contá la excepción, el error común al aplicarlo o lo que nadie tiene en cuenta.' },
  giro_ejemplo: { moment: 'giro', label: 'Da paso a un ejemplo', next: 'Mostrá una situación concreta del rubro (qué hace la persona, en qué momento, qué ve).' },
  giro_solucion: { moment: 'giro', label: 'Da paso a la solución', next: 'Dá la solución en pasos concretos que se puedan aplicar hoy.' },
  giro_clave: { moment: 'giro', label: 'Marca lo más importante', next: 'Decí el dato o el paso clave del tema, el que no se puede saltear.' },
  cierra_debate: { moment: 'cierre', label: 'Cierra con un debate', next: 'En pantalla: la pregunta con dos opciones (A o B) sobre este tema.' },
  cierra_guardar: { moment: 'cierre', label: 'Cierra pidiendo guardar', next: 'En pantalla: el resumen del tema en una frase para guardar.' },
  cierra_consulta: { moment: 'cierre', label: 'Cierra invitando a consultar', next: 'En pantalla: qué escribir por mensaje para consultar sobre este tema.' },
  cierra_serie: { moment: 'cierre', label: 'Cierra con segunda parte', next: 'En pantalla: qué se va a contar en la segunda parte de este tema.' }
});

export const AVATAR_PHRASE_FUNCTION_IDS = Object.freeze(Object.keys(AVATAR_PHRASE_FUNCTIONS));

/**
 * Recorridos que arman un video completo con las frases del kit (apertura → giros → cierre).
 * El primero que el cliente tenga grabado entero es el que se usa; el orden de grabación sigue el primero.
 */
export const AVATAR_KIT_PATTERNS = Object.freeze([
  ['abre_error', 'giro_causa', 'giro_solucion', 'cierra_debate'],
  ['abre_pregunta', 'giro_ejemplo', 'giro_clave', 'cierra_guardar'],
  ['abre_mito', 'giro_causa', 'giro_trampa', 'cierra_debate'],
  ['abre_secreto', 'giro_ejemplo', 'giro_solucion', 'cierra_consulta'],
  ['abre_pasos', 'giro_clave', 'giro_trampa', 'cierra_serie'],
  ['abre_error', 'giro_ejemplo', 'giro_solucion', 'cierra_consulta'],
  ['abre_pregunta', 'giro_causa', 'giro_trampa', 'cierra_serie']
]);

/** Orden de grabación: primero lo que completa un video, después lo que agrega variedad. */
const RECORD_ORDER = [...new Set(AVATAR_KIT_PATTERNS.flat()), ...AVATAR_PHRASE_FUNCTION_IDS];

export const phraseKitKey = (t = '') => String(t || '').replace(/×/g, '').toLowerCase().normalize('NFD')
  .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();

const kitCache = new Map();

/** Kit del nicho: [{ fn, phrase }] en orden de grabación (una frase de cada función por vuelta). */
export function avatarKitForNiche(niche = '') {
  const key = String(niche || '').trim().toLowerCase() || 'general';
  if (kitCache.has(key)) return kitCache.get(key);
  let raw = {};
  for (const name of [key, 'general']) {
    try { raw = JSON.parse(fs.readFileSync(path.join(KIT_DIR, `${name}.json`), 'utf8')); break; } catch {}
  }
  const byFn = Object.fromEntries(AVATAR_PHRASE_FUNCTION_IDS.map(fn => [fn, (Array.isArray(raw?.[fn]) ? raw[fn] : [])
    .map(p => String(p || '').replace(/\s+/g, ' ').trim()).filter(Boolean)]));
  const out = [];
  const seen = new Set();
  const rounds = Math.max(0, ...Object.values(byFn).map(l => l.length));
  for (let r = 0; r < rounds; r++) {
    for (const fn of RECORD_ORDER) {
      const phrase = byFn[fn]?.[r];
      const k = phraseKitKey(phrase);
      if (!phrase || seen.has(k)) continue;
      seen.add(k);
      out.push({ fn, phrase });
    }
  }
  const frozen = Object.freeze(out.map(Object.freeze));
  kitCache.set(key, frozen);
  return frozen;
}

/** Solo las frases del kit, en orden de grabación (para la lista de ganchos del avatar). */
export function avatarKitPhrases(niche = '') {
  return avatarKitForNiche(niche).map(k => k.phrase);
}

let allKitIndex = null;
/** Función de una frase grabada ('' si no es del kit). Busca en el nicho dado y, si no, en todos los kits. */
export function avatarPhraseFunction(phrase = '', niche = '') {
  const k = phraseKitKey(phrase);
  if (!k) return '';
  if (niche) {
    const hit = avatarKitForNiche(niche).find(x => phraseKitKey(x.phrase) === k);
    if (hit) return hit.fn;
  }
  if (!allKitIndex) {
    allKitIndex = new Map();
    let files = [];
    try { files = fs.readdirSync(KIT_DIR).filter(f => f.endsWith('.json')); } catch {}
    for (const f of files) {
      for (const x of avatarKitForNiche(f.replace(/\.json$/, ''))) if (!allKitIndex.has(phraseKitKey(x.phrase))) allKitIndex.set(phraseKitKey(x.phrase), x.fn);
    }
  }
  return allKitIndex.get(k) || '';
}

/**
 * Qué tiene grabado el cliente de su kit: por función, las frases grabadas y las que faltan.
 * `recorded`: frases que ya dicen sus clips (avatarPhrase / clonePhrase).
 */
export function avatarKitCoverage(niche = '', recorded = []) {
  const have = new Set((Array.isArray(recorded) ? recorded : []).map(phraseKitKey).filter(Boolean));
  const byFn = Object.fromEntries(AVATAR_PHRASE_FUNCTION_IDS.map(fn => [fn, { fn, label: AVATAR_PHRASE_FUNCTIONS[fn].label, moment: AVATAR_PHRASE_FUNCTIONS[fn].moment, recorded: [], missing: [] }]));
  for (const { fn, phrase } of avatarKitForNiche(niche)) byFn[fn][have.has(phraseKitKey(phrase)) ? 'recorded' : 'missing'].push(phrase);
  const functions = Object.values(byFn);
  const ready = AVATAR_KIT_PATTERNS.filter(p => p.every(fn => byFn[fn].recorded.length));
  return {
    functions,
    readyPatterns: ready.map(p => [...p]),
    // Funciones que faltan para tener al menos un video completo
    missingForFirstVideo: ready.length ? [] : AVATAR_KIT_PATTERNS[0].filter(fn => !byFn[fn].recorded.length)
  };
}

/**
 * Elige el recorrido del video entre los que el cliente tiene grabados (rota con `seed`) y devuelve
 * cada paso con su frase y el contrato para la asistente. null si no tiene ningún recorrido completo.
 */
export function planAvatarSlots(niche = '', recorded = [], seed = 0) {
  const cov = avatarKitCoverage(niche, recorded);
  if (!cov.readyPatterns.length) return null;
  const n = Math.abs(Math.floor(Number(seed) || 0));
  const pattern = cov.readyPatterns[n % cov.readyPatterns.length];
  const byFn = Object.fromEntries(cov.functions.map(f => [f.fn, f.recorded]));
  return pattern.map((fn, i) => {
    const list = byFn[fn];
    return { fn, moment: AVATAR_PHRASE_FUNCTIONS[fn].moment, phrase: list[(n + i) % list.length], next: AVATAR_PHRASE_FUNCTIONS[fn].next };
  });
}

/**
 * Bloque de texto para el generador de guiones: las frases que el avatar ya dice, en orden, y lo que
 * tiene que entregar la asistente después de cada una. Así el guion se escribe ALREDEDOR de las frases grabadas.
 */
export function avatarSlotsPromptBlock(slots = []) {
  if (!Array.isArray(slots) || !slots.length) return '';
  const lines = slots.map((s, i) => `${i + 1}. AVATAR dice: «${s.phrase}» → ${s.moment === 'cierre' ? 'cierra el video. ' : 'después, la ASISTENTE: '}${s.next}`);
  return [
    'FRASES YA GRABADAS DEL AVATAR (se usan tal cual, en este orden; no las reescribas ni las repitas en la voz de la asistente):',
    ...lines,
    'Cada bloque de la asistente retoma lo que acaba de prometer el avatar y lo cumple con el tema de este guion. Si el avatar preguntó «¿por qué pasa?», el bloque siguiente arranca respondiendo eso.'
  ].join('\n');
}
