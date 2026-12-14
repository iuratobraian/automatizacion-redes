#!/usr/bin/env node
/**
 * Migración segura del banco KS Marketing.
 * Uso: node tools/upgrade-script-bank.mjs --input banco.json --output banco.upgraded.json
 * Acepta una biblioteca JSON, un export de scripts o un CSV legado. Nunca
 * sobrescribe el origen; deja checkpoint y reporte para reanudar/verificar.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeScriptItem } from '../karen-agency-vercel/api/shared/factory-library-store.mjs';

const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
const input = flag('--input');
const output = flag('--output') || (input ? input.replace(/(\.[^.]+)?$/, '.upgraded$1') : 'script-bank.upgraded.json');
const batchSize = Math.max(1, Number(flag('--batch-size')) || 100);
if (!input) throw new Error('Falta --input archivo.json|archivo.csv');

const source = await fs.readFile(input, 'utf8');
const isCsv = path.extname(input).toLowerCase() === '.csv';
const cell = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
function parseCsv(text) {
  const rows = []; let row = []; let field = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c; }
    else if (c === '"') quoted = true;
    else if (c === ',' || c === ';') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); if (row.some(Boolean)) rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const headers = (rows.shift() || []).map(x => x.trim().toLowerCase());
  return rows.map((r, idx) => { const o = { id: r[0] || String(idx + 1) }; headers.forEach((h, i) => { o[h] = r[i] || ''; }); return o; });
}

let data = isCsv ? parseCsv(source) : JSON.parse(source);
let items;
let listId = 'upgrade-batch';
let label = 'Banco KS Marketing actualizado';
let sourceLists = null;
if (Array.isArray(data)) items = data;
else if (Array.isArray(data?.customLists)) { sourceLists = data.customLists; items = data.customLists.flatMap(l => l.items || []); }
else if (Array.isArray(data?.scripts?.customLists)) { sourceLists = data.scripts.customLists; items = data.scripts.customLists.flatMap(l => l.items || []); }
else throw new Error('Formato no reconocido: se esperaba array, customLists o scripts.customLists.');

const upgraded = [];
const report = { version: 'ks-hook-puente-entrega-v2', input, output, total: items.length, processed: 0, batches: [], startedAt: new Date().toISOString() };
for (let start = 0; start < items.length; start += batchSize) {
  const batch = items.slice(start, start + batchSize).map((item, idx) => normalizeScriptItem(item, listId, label, start + idx, item.source || 'migration')).filter(Boolean);
  upgraded.push(...batch);
  report.processed = upgraded.length;
  report.batches.push({ start, count: batch.length, finishedAt: new Date().toISOString() });
  await fs.writeFile(`${output}.checkpoint.json`, JSON.stringify({ report, items: upgraded }, null, 2));
}

if (isCsv) {
  const headers = ['id', 'topic', 'hook', 'bridge', 'problem', 'development', 'value', 'delivery', 'application', 'solution', 'question', 'contactReason', 'reveal', 'cta', 'messages', 'description', 'hashtags', 'badge', 'pillar', 'visualStyle', 'suggestedTemplate'];
  const lines = [headers.join(',')];
  for (const x of upgraded) lines.push(headers.map(h => cell(h === 'messages' ? (x.messages || []).join(' | ') : x[h])).join(','));
  await fs.writeFile(output, `\uFEFF${lines.join('\r\n')}\r\n`);
} else {
  let out;
  if (Array.isArray(data)) out = upgraded;
  else {
    let cursor = 0;
    const lists = sourceLists.map(list => ({ ...list, updatedAt: new Date().toISOString(), items: (list.items || []).map(() => upgraded[cursor++]) }));
    out = data?.customLists ? { ...data, customLists: lists } : { ...data, scripts: { ...(data.scripts || {}), customLists: lists } };
  }
  await fs.writeFile(output, JSON.stringify(out, null, 2));
}
report.finishedAt = new Date().toISOString();
await fs.writeFile(`${output}.report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ output, total: report.total, processed: report.processed, batches: report.batches.length }, null, 2));
