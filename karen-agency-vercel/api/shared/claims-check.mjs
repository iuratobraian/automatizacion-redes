/**
 * claims-check.mjs — Detecta en un guion afirmaciones que la Biblia no permite inventar:
 * anécdotas de clientes en primera persona y cifras (porcentajes, montos, cantidades de
 * clientes/ventas…) que no figuran en los «Datos comprobados» del dossier.
 *
 * Sin dependencias: lo usan la Biblia (servidor) y, copiado, la Fábrica (navegador:
 * `fabrica de reels/strategy-panel.js`). Si cambiás las reglas, cambiá las dos.
 */

// «Ayer un cliente me dijo…», «una clienta nos contó…», «el otro día una paciente me escribió…»
const ANECDOTE_RE = /\b(?:(?:ayer|anoche|hoy|el otro d[ií]a|la semana pasada|hace (?:poco|unos d[ií]as))\b[^.?!]{0,50}\b)?(?:un[ao]?|una|mi|nuestr[oa])\s+(?:client[ae]s?|clienta|paciente|alumn[oa]|seguidor[a]?|comprador[a]?)\s+(?:me|nos)\s+(?:dijo|cont[oó]|escribi[oó]|pregunt[oó]|coment[oó]|mand[oó])(?![a-záéíóúñ])/i;

// Cifras que suenan a dato: 68 %, +300 %, 3x, 5 veces, $ 20.000, 1.250 clientes…
const FIGURE_RE = /(?:[+-]?\d[\d.,]*\s?%)|(?:\$\s?\d[\d.,]*)|(?:\b\d[\d.,]*\s?(?:x|veces)\b)|(?:\b\d[\d.,]*\s+(?:clientes|clientas|ventas|seguidores|pacientes|personas|negocios|marcas|consultas|reservas|pedidos|alumnos|compradores|likes|visitas|leads)\b)/gi;

const TEXT_FIELDS = ['hook', 'hook2', 'bridge', 'reveal', 'problem', 'development', 'value', 'solution', 'cta', 'description', 'voiceover', 'question', 'highlight', 'coverText'];

const digitsOf = (s) => String(s || '').replace(/[^\d]/g, '');

export function scriptTextForClaims(script = {}) {
  const parts = TEXT_FIELDS.map(k => script?.[k]).filter(Boolean);
  const msgs = script?.messages || script?.mensajes;
  if (Array.isArray(msgs)) parts.push(...msgs);
  return parts.map(String).join(' \n ');
}

/**
 * @param {object} script guion de la Fábrica o del motor de guiones
 * @param {string[]} verifiedFacts dossier.verifiedFacts del cliente
 * @returns {{ ok: boolean, issues: Array<{ kind: 'anecdote'|'figure', text: string }> }}
 */
export function detectUnverifiedClaims(script = {}, verifiedFacts = []) {
  const text = scriptTextForClaims(script);
  const facts = (Array.isArray(verifiedFacts) ? verifiedFacts : []).map(String);
  const factsText = facts.join(' ').toLowerCase();
  const factDigits = new Set(facts.flatMap(f => (f.match(/\d[\d.,]*/g) || []).map(digitsOf)).filter(Boolean));
  const issues = [];

  const anecdote = text.match(ANECDOTE_RE);
  if (anecdote && !factsText.includes(anecdote[0].toLowerCase().slice(0, 30))) {
    issues.push({ kind: 'anecdote', text: anecdote[0].trim() });
  }

  const seen = new Set();
  for (const m of text.matchAll(FIGURE_RE)) {
    const raw = m[0].trim();
    const d = digitsOf(raw);
    if (!d || seen.has(d)) continue;
    seen.add(d);
    if (factDigits.has(d)) continue;
    issues.push({ kind: 'figure', text: raw });
  }
  return { ok: issues.length === 0, issues };
}
