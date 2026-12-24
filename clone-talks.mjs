/**
 * clone-talks.mjs — «Charlas largas» de MI clon.
 * Una charla es un guion de muchas frases cortas. Cada frase se graba como clip de MI clon
 * (de a 3 por toma de Gemini) y después se unen en orden en un video largo.
 * Acá solo hay lógica pura (sin ffmpeg ni base de datos) para poder probarla.
 */
import { clonePhraseKey, CLONE_PHRASE_GROUPS } from './clone-video.mjs';

export const CLONE_TALK_MAX_PHRASES = 40;
export const CLONE_TALK_PHRASE_MAX_CHARS = 90;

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
export function buildTalkPhrases({ ideas = [], availableKeys = new Set(), withConnectors = true, max = CLONE_TALK_MAX_PHRASES } = {}) {
  // Cada idea puede ser un texto o un grupo de frases (una oración larga partida): el conector nunca la corta.
  const clean = (Array.isArray(ideas) ? ideas : [])
    .map(i => (Array.isArray(i) ? i : [i]).map(p => String(p || '').trim()).filter(Boolean))
    .filter(g => g.length);
  if (!withConnectors || !clean.length) return clean.flat().slice(0, max);
  const avail = availableKeys instanceof Set ? availableKeys : new Set(availableKeys || []);
  const group = (key) => (CLONE_PHRASE_GROUPS.find(g => g.key === key)?.phrases || []);
  // Primero los que ya tienen clip, después el resto; cada pool rota.
  const pool = (keys) => {
    const all = keys.flatMap(group);
    return [...all.filter(p => avail.has(clonePhraseKey(p))), ...all.filter(p => !avail.has(clonePhraseKey(p)))];
  };
  const middles = pool(['transiciones', 'enfasis']);
  let mi = 0;
  const out = [pool(['arranques'])[0]];
  clean.forEach((idea, i) => {
    out.push(...idea);
    // Un conector cada 2 ideas: suficiente para que suene natural sin alargar de más.
    if (i < clean.length - 1 && i % 2 === 1 && middles.length) out.push(middles[mi++ % middles.length]);
  });
  out.push(pool(['cierres'])[0]);
  return out.filter(Boolean).slice(0, max);
}

const isUsableClip = (u) => Boolean(
  u && u.status !== 'trashed' && u.cloneType !== 'complete'
  && (u.category === 'mi_clon' || u.groupId === 'folder_mi_clon' || u.isCloneVideo)
);

/**
 * Para cada frase de la charla busca un clip de MI clon que la diga.
 * Prefiere un clip de una sola frase. Una toma entera sin cortar («a | b | c») solo sirve si la charla
 * dice esas mismas frases seguidas y en ese orden (si no, el clon diría frases de más); queda marcada `multi`.
 */
export function talkCoverage(phrases = [], uploads = []) {
  const single = new Map();
  const takes = [];
  for (const u of (Array.isArray(uploads) ? uploads : [])) {
    if (!isUsableClip(u)) continue;
    const parts = String(u.clonePhrase || '').split(' | ').map(clonePhraseKey).filter(Boolean);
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
  const phrases = Array.isArray(raw.phrases) && raw.phrases.length
    ? raw.phrases.map(p => String(p || '').replace(/×/g, '').trim()).filter(p => clonePhraseKey(p)).map(p => p.slice(0, 160)).slice(0, CLONE_TALK_MAX_PHRASES)
    : parseTalkScript(raw.script || '');
  return {
    id: String(raw.id || `talk_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`).replace(/[^\w-]/g, '').slice(0, 40),
    title: String(raw.title || '').trim().slice(0, 120) || (phrases[0] || 'Charla').slice(0, 60),
    phrases,
    joinMode: raw.joinMode === 'directo' ? 'directo' : 'dinamico',
    status: ['draft', 'generating', 'composing', 'done', 'error'].includes(raw.status) ? raw.status : 'draft',
    progress: String(raw.progress || '').slice(0, 200),
    error: String(raw.error || '').slice(0, 300),
    uploadId: raw.uploadId ? String(raw.uploadId) : '',
    createdAt: raw.createdAt || nowIso,
    updatedAt: nowIso
  };
}
