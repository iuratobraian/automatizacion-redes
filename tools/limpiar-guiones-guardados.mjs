#!/usr/bin/env node
/**
 * Limpia los guiones guardados en la biblioteca de la Fábrica (agency-db.json → factoryLibrary.scripts.customLists).
 *
 *   node tools/limpiar-guiones-guardados.mjs                      # solo informe, no toca nada
 *   node tools/limpiar-guiones-guardados.mjs --apply              # copia de seguridad + guarda la limpieza
 *   node tools/limpiar-guiones-guardados.mjs --apply --reescribir # además reescribe con el modelo escritor los rechazados
 *   node tools/limpiar-guiones-guardados.mjs --solo-informe-json salida.json
 *
 * Qué hace (sin inventar texto):
 * - Saca el relleno de plantilla del sistema viejo y los «puentes» sorteados (upgradeScriptStrategy v3).
 * - Frases de Instagram (CSV de 1 frase + remate): quedan como frase, sin estructura de guion educativo.
 * - Guion con la voz en off de otro guion (mezclado): la voz se rearma con lo propio.
 * - Respaldo sin IA (frases fijas por rubro): queda marcado `template` y, con --reescribir, se reescribe.
 * - Filas de CSV mal importadas (gancho = número de fila): se marcan `broken` y se informan; NO se borran.
 * Con --apply hace antes una copia en .agent/backups/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { AGENCY_DB_PATH, loadAuroraEnvKey, readAgencyDB, saveAgencyDbChanges } from '../agency-manager.mjs';
import {
  upgradeScriptStrategy, judgeScript, joinSpoken, polishReelScripts, TEMPLATE_SIGNATURE_RES
} from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const rewrite = args.includes('--reescribir');
const jsonOut = args.includes('--solo-informe-json') ? args[args.indexOf('--solo-informe-json') + 1] : '';

const BROKEN_HOOK_RE = /^(\d{1,3}|n[uú]mero|id|#)$/i;
const DEFAULT_CTA = 'Guardalo y escribinos por mensaje si querés aplicarlo.';
const DEFAULT_PIN_RE = /^¿Querés que lo adaptemos a tu caso\?/;
const isOwnList = l => l.source === 'manual' || /propios/i.test(`${l.id} ${l.label}`);
const isPhraseList = l => /frases?[-_ ]instagram|frases?-cotidianas/i.test(`${l.id} ${l.label}`);
const spokenOf = s => [s.voiceover, s.problem, s.solution, s.reveal, s.application].join(' ');
const toHashtags = h => {
  const t = String(h || '').trim();
  if (!t || t.includes('#')) return t;
  return t.split(/[,;]+/).map(w => w.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]+/g, ''))
    .filter(Boolean).map(w => `#${w}`).join(' ');
};

/** Frase corta (gancho + remate + texto del CSV): sin campos de guion educativo que nunca tuvo. */
function cleanPhrase(it) {
  const out = { ...it };
  for (const k of ['hook2', 'bridge', 'problem', 'development', 'value', 'solution', 'delivery', 'application', 'question',
    'interactionQuestion', 'contactReason']) out[k] = '';
  if (out.cta === DEFAULT_CTA) out.cta = '';
  if (DEFAULT_PIN_RE.test(String(out.pinnedComment || ''))) out.pinnedComment = '';
  const caption = String(out.description || '').trim();
  out.voiceover = joinSpoken([out.hook, out.reveal, caption].map(x => String(x || '').replace(/\p{Extended_Pictographic}|️/gu, '').trim()));
  out.messages = [String(out.reveal || '').trim()].filter(Boolean);
  out.hashtags = toHashtags(out.hashtags);
  out.contentFormat = 'frase';
  return out;
}

function cleanItem(it, list) {
  const notes = [];
  let item = { ...it };
  if (BROKEN_HOOK_RE.test(String(item.hook || '').trim())) {
    notes.push('fila de CSV mal importada (el gancho es el número de fila)');
    item.broken = 'csv-sin-gancho';
  }
  if (isPhraseList(list) && !item.broken) { item = cleanPhrase(item); notes.push('frase de Instagram'); }
  // La Fábrica sumaba este CTA y comentario fijado a todo lo que no traía uno
  if (DEFAULT_PIN_RE.test(String(item.pinnedComment || '')) && item.cta === DEFAULT_CTA) item.pinnedComment = '';
  const before = judgeScript(it);
  if (before.issues.some(i => /no arranca con el gancho/.test(i))) { item.voiceover = ''; notes.push('voz en off de otro guion: se rearmó'); }
  if (item.highlight && !`${item.hook} ${item.reveal}`.toLowerCase().includes(String(item.highlight).toLowerCase())) item.highlight = '';
  item = upgradeScriptStrategy(item, { topic: item.topic || list.label });
  if (TEMPLATE_SIGNATURE_RES.some(re => re.test(spokenOf(item)))) { item.template = true; notes.push('respaldo sin IA'); }
  item.score = judgeScript(item);
  return { item, before, notes };
}

const db = readAgencyDB();
if (db?.__unsafeFallback) { console.error('La base no se pudo leer bien: no toco nada.'); process.exit(1); }
// Foto de antes: al guardar se mezcla solo lo que cambió acá (si el puente escribió mientras tanto, no se pisa)
const base = structuredClone(db);
const lists = db?.factoryLibrary?.scripts?.customLists;
if (!Array.isArray(lists)) { console.error('No encontré factoryLibrary.scripts.customLists'); process.exit(1); }

const report = [];
for (const list of lists) {
  const items = Array.isArray(list.items) ? list.items : [];
  list.items = items.map(it => {
    const { item, before, notes } = cleanItem(it, list);
    report.push({ list: list.label || list.id, id: item.id, hook: String(item.hook || '').slice(0, 70), before: before.average, after: item.score.average, passed: item.score.passed, notes, issues: item.score.issues });
    return item;
  });
}

if (rewrite) {
  const key = loadAuroraEnvKey('GEMINI_API_KEY') || loadAuroraEnvKey('GOOGLE_API_KEY') || loadAuroraEnvKey('GOOGLE_AI_API_KEY') || process.env.GEMINI_API_KEY || '';
  const openAiKey = loadAuroraEnvKey('OPENAI_API_KEY') || process.env.OPENAI_API_KEY || '';
  if (!key && !openAiKey) { console.error('Falta GEMINI_API_KEY para --reescribir'); process.exit(1); }
  for (const list of lists) {
    // Solo guiones: las frases y las filas rotas no se mandan a reescribir. Los guiones que escribió el usuario
    // (lista manual / «propios») tampoco: la IA les cambiaba la intención (un posteo emotivo pasaba a ser un consejo).
    if (isPhraseList(list) || isOwnList(list)) continue;
    const idx = list.items.map((it, i) => (!it.broken && !it.score?.passed ? i : -1)).filter(i => i >= 0);
    for (let b = 0; b < idx.length; b += 4) {
      const chunk = idx.slice(b, b + 4).map(i => list.items[i]);
      const r = await polishReelScripts(chunk, { topic: list.label, geminiKey: key, openAiKey, max: 4, timeoutMs: 90_000 });
      r.scripts.forEach((s, k) => {
        const i = idx[b + k];
        if (s !== list.items[i]) {
          const row = report.find(x => x.id === s.id && x.list === (list.label || list.id));
          if (row) Object.assign(row, { after: s.score.average, passed: s.score.passed, rewrittenBy: s.polishedBy, newHook: s.hook, issues: s.score.issues });
          list.items[i] = { ...s, template: false };
        }
      });
      console.log(`· ${list.label}: lote ${b / 4 + 1} → ${r.polished}/${chunk.length} reescritos ${r.model ? `(${r.model})` : r.error || ''}`);
      await new Promise(res => setTimeout(res, 1500));
    }
  }
}

const by = {};
for (const r of report) {
  const g = (by[r.list] ||= { n: 0, aprueban: 0, antes: 0, despues: 0, rotos: 0, reescritos: 0 });
  g.n++; g.aprueban += r.passed ? 1 : 0; g.antes += r.before; g.despues += r.after;
  g.rotos += r.notes.some(n => /mal importada/.test(n)) ? 1 : 0; g.reescritos += r.rewrittenBy ? 1 : 0;
}
console.log('\nLista | guiones | aprueban | promedio antes → después | rotos | reescritos');
for (const [k, g] of Object.entries(by)) {
  console.log(`${k} | ${g.n} | ${g.aprueban} | ${(g.antes / g.n).toFixed(1)} → ${(g.despues / g.n).toFixed(1)} | ${g.rotos} | ${g.reescritos}`);
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ report, lists: lists.map(l => ({ id: l.id, label: l.label, items: l.items })) }, null, 2));

if (apply) {
  const dir = path.join(path.dirname(AGENCY_DB_PATH), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const backup = path.join(dir, `agency-db.antes-limpieza-guiones.${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.copyFileSync(AGENCY_DB_PATH, backup);
  db.factoryLibrary.updatedAt = new Date().toISOString();
  saveAgencyDbChanges(base, db);
  console.log(`\n✅ Guardado. Copia de seguridad: ${backup}`);
} else {
  console.log('\n(Solo informe: no se guardó nada. Usá --apply para guardar.)');
}
