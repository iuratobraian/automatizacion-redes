// Mueve un tramo contiguo de sentencias de mountAgencyRoutes a routes/<modulo>.mjs, literal (solo antepone `deps.` a
// las variables compartidas que se reasignan). Uso: node extract.mjs --file agency-routes.mjs --from N --to M --module routes/x.mjs --fn mountX --desc "..." [--dry]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { parse, analyze } from './scope.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));
const FILE = args.file, FROM = Number(args.from), TO = Number(args.to), MOD = args.module, FN = args.fn, DESC = args.desc || '';
const DRY = !!args.dry;
const REG_FILE = process.env.REG || path.join(os.tmpdir(), 'refactor-rutas-registro.json');
const registry = fs.existsSync(REG_FILE) ? JSON.parse(fs.readFileSync(REG_FILE, 'utf8')) : {};
const errors = [], notes = [];

const src = fs.readFileSync(FILE, 'utf8');
const lineStarts = [0];
for (let i = 0; i < src.length; i++) if (src[i] === '\n') lineStarts.push(i + 1);
const lineStart = l => lineStarts[l - 1];
const lineEndIncl = l => (l < lineStarts.length ? lineStarts[l] : src.length); // inicio de la línea siguiente

const ast = parse(src);
const { refs, bindings, moduleScope } = analyze(ast);
const usedBefore = new Set(refs.filter(r => r.binding && r.binding.kind === 'import').map(r => r.name));
const mountDecl = ast.body.find(n => n.type === 'ExportNamedDeclaration' && n.declaration?.id?.name === 'mountAgencyRoutes').declaration;
const mountScope = bindings.find(b => b.scope.node === mountDecl).scope;
const stmts = mountDecl.body.body;
const selIdx = stmts.map((s, i) => [s, i]).filter(([s]) => s.loc.start.line >= FROM && s.loc.end.line <= TO).map(([, i]) => i);
if (!selIdx.length) throw new Error('no hay sentencias en el rango');
for (let k = 1; k < selIdx.length; k++) if (selIdx[k] !== selIdx[k - 1] + 1) throw new Error('rango no contiguo');
const first = stmts[selIdx[0]], last = stmts[selIdx.at(-1)];
if (first.loc.start.line !== FROM || last.loc.end.line !== TO) throw new Error(`el rango debe empezar/terminar en sentencias: ${first.loc.start.line}-${last.loc.end.line}`);
for (const s of stmts) {
  const a = s.loc.start.line, b = s.loc.end.line;
  if ((a < FROM && b >= FROM) || (a <= TO && b > TO)) throw new Error(`sentencia ${a}-${b} cruza el borde`);
}
const prev = stmts[selIdx[0] - 1];
const textStartLine = prev ? prev.loc.end.line + 1 : mountDecl.body.loc.start.line + 1;
const next = stmts[selIdx.at(-1) + 1];
if (next && next.loc.start.line === TO) throw new Error('la sentencia siguiente empieza en la misma línea');
if (prev && prev.loc.end.line === FROM) throw new Error('la sentencia anterior termina en la misma línea');
const bStart = lineStart(textStartLine), bEnd = lineEndIncl(TO);
const inBlock = pos => pos >= bStart && pos < bEnd;

// --- referencias dentro del bloque
const imports = new Map(); // binding -> spec
const deps = new Map(); // name -> {binding, writesInBlock, refs: []}
const globals = new Set();
for (const r of refs) {
  if (!inBlock(r.start)) continue;
  const b = r.binding;
  if (!b) { globals.add(r.name); continue; }
  if (b.scope === moduleScope) {
    if (b.kind === 'import') { imports.set(b, b.spec); continue; }
  } else if (b.scope === mountScope) {
    if (inBlock(b.start)) continue;
    if (b.kind === 'param' && b.name === 'app') continue;
  } else continue;
  const d = deps.get(b.name) || { binding: b, writesInBlock: 0, refs: [] };
  d.refs.push(r); if (r.isWrite) d.writesInBlock++;
  deps.set(b.name, d);
}
let D = 'deps';
for (const cand of ['deps', 'routeDeps', 'sharedDeps']) {
  D = cand;
  if (!refs.some(r => inBlock(r.start) && r.name === cand) && !bindings.some(b => inBlock(b.start) && b.name === cand)) break;
}
for (const [name, d] of deps) {
  const b = d.binding;
  const mutable = (b.kind === 'let' || b.kind === 'var') && b.writes > 0;
  const laterDecl = b.scope === mountScope && b.start > bStart && b.kind !== 'function';
  if (mutable) d.mode = 'accessor';
  else if (laterDecl) d.mode = registry[name] === 'function' ? 'lazyfn' : 'getter';
  else d.mode = 'plain';
  if (d.mode === 'getter' && d.writesInBlock) errors.push(`${name}: se escribe en el bloque pero no es mutable afuera`);
}

// --- exportaciones (declaradas en el bloque, usadas afuera)
const exported = new Map();
const patches = []; // {start,end,text}
for (const r of refs) {
  if (inBlock(r.start) || !r.binding) continue;
  const b = r.binding;
  if (b.scope !== mountScope || !inBlock(b.start)) continue;
  if (!exported.has(b.name)) exported.set(b.name, b);
  if (r.isWrite) errors.push(`${b.name}: se reasigna fuera del bloque (línea ${src.slice(0, r.start).split('\n').length})`);
  if (r.start < bStart && r.fnDepth === 1) {
    const line = src.slice(0, r.start).split('\n').length;
    if (r.shorthandProp && b.kind === 'function') {
      patches.push({ start: r.shorthandProp.start, end: r.shorthandProp.end, text: `${b.name}: (...args) => ${b.name}(...args)` });
      notes.push(`parche perezoso en línea ${line} para ${b.name}`);
    } else errors.push(`${b.name}: uso inmediato antes del bloque en línea ${line}`);
  }
}
for (const [name, b] of exported) {
  if ((b.kind === 'let' || b.kind === 'var') && b.writes > 0) errors.push(`${name}: export mutable (let reasignado)`);
}

// --- texto del bloque con reescrituras de accessors
let blockText = src.slice(bStart, bEnd);
const reps = [];
for (const [name, d] of deps) {
  if (d.mode !== 'accessor' && d.mode !== 'getter') continue;
  for (const r of d.refs) {
    if (r.shorthandProp) reps.push({ s: r.shorthandProp.start, e: r.shorthandProp.end, t: `${name}: ${D}.${name}` });
    else reps.push({ s: r.start, e: r.end, t: `${D}.${name}` });
  }
}
// import('./x') dinámicos: la ruta es relativa al archivo, así que se reescribe igual que los imports estáticos.
const relSrc = s => (s.startsWith('./routes/') ? './' + s.slice(9) : s.startsWith('./') ? '../' + s.slice(2) : (s.startsWith('../') ? '../' + s : s));
(function walk(n) {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'ImportExpression' && n.start >= bStart && n.end <= bEnd) {
    const a = n.source;
    if (a.type === 'Literal' && typeof a.value === 'string') {
      if (a.value.startsWith('.')) reps.push({ s: a.start, e: a.end, t: `'${relSrc(a.value)}'` });
    } else errors.push(`import() con ruta no literal en línea ${src.slice(0, n.start).split('\n').length}: revisar a mano`);
  }
  for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); }
})(ast);
reps.sort((a, b) => b.s - a.s);
for (const rp of reps) blockText = blockText.slice(0, rp.s - bStart) + rp.t + blockText.slice(rp.e - bStart);

// --- imports del módulo nuevo
const bySource = new Map();
for (const [b, spec] of imports) {
  const source = b.declNode.source.value;
  const g = bySource.get(source) || { def: null, ns: null, named: [] };
  if (spec.type === 'ImportDefaultSpecifier') g.def = spec.local.name;
  else if (spec.type === 'ImportNamespaceSpecifier') g.ns = spec.local.name;
  else { const imp = spec.imported.name ?? spec.imported.value; g.named.push(imp === spec.local.name ? imp : `${imp} as ${spec.local.name}`); }
  bySource.set(source, g);
}
const wrapList = (items, indent, width = 110) => {
  const lines = []; let cur = '';
  for (const it of items) {
    const add = cur ? `${cur}, ${it}` : it;
    if (indent.length + add.length > width && cur) { lines.push(cur + ','); cur = it; } else cur = add;
  }
  if (cur) lines.push(cur);
  return lines.map(l => indent + l).join('\n');
};
const importLines = [];
const srcOrder = ast.body.filter(n => n.type === 'ImportDeclaration').map(n => n.source.value);
for (const source of [...bySource.keys()].sort((a, b) => srcOrder.indexOf(a) - srcOrder.indexOf(b))) {
  const g = bySource.get(source); const q = `'${relSrc(source)}'`;
  if (g.ns) importLines.push(`import * as ${g.ns} from ${q};`);
  const parts = [];
  if (g.def) parts.push(g.def);
  if (g.named.length) {
    const one = `{ ${g.named.join(', ')} }`;
    parts.push(one.length > 90 ? `{\n${wrapList(g.named, '  ')}\n}` : one);
  }
  if (parts.length) importLines.push(`import ${parts.join(', ')} from ${q};`);
}

const plainNames = [...deps].filter(([, d]) => d.mode === 'plain' || d.mode === 'lazyfn').map(([n]) => n);
const exportNames = [...exported.keys()];
const moduleText = [
  `// ${DESC}`,
  '// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `' + D + '`.',
  ...importLines,
  '',
  `export function ${FN}(app, ${D}) {`,
  ...(plainNames.length ? ['  const {', wrapList(plainNames, '    '), `  } = ${D};`] : []),
  blockText.replace(/\n$/, ''),
  ...(exportNames.length ? [`  return { ${exportNames.join(', ')} };`] : []),
  '}',
  ''
].join('\n');

// --- llamada en el orquestador
const depItems = [];
for (const [name, d] of deps) {
  if (d.mode === 'plain') depItems.push(name);
  else if (d.mode === 'lazyfn') depItems.push(`${name}: (...args) => ${name}(...args)`);
  else if (d.mode === 'getter') depItems.push(`get ${name}() { return ${name}; }`);
  else depItems.push(`get ${name}() { return ${name}; }` + (d.writesInBlock ? `, set ${name}(v) { ${name} = v; }` : ''));
}
const modRel = './' + MOD.replace(/^\.\//, '');
const head = exportNames.length ? `  const { ${exportNames.join(', ')} } = ` : '  ';
const call = depItems.length ? `${head}${FN}(app, {\n${wrapList(depItems, '    ')}\n  });\n` : `${head}${FN}(app, {});\n`;
const callSite = `  // ${DESC} → ${MOD}\n${call}`;

let out = src;
const edits = [...patches.map(p => ({ s: p.start, e: p.end, t: p.text })), { s: bStart, e: bEnd, t: callSite }].sort((a, b) => b.s - a.s);
for (const ed of edits) out = out.slice(0, ed.s) + ed.t + out.slice(ed.e);
// import del módulo nuevo, después del último import de ./routes/
const routeImportRe = /^import .* from '\.\/routes\/[^']+';\n/gm;
let lastIdx = -1, m;
while ((m = routeImportRe.exec(out))) lastIdx = m.index + m[0].length;
if (lastIdx < 0) throw new Error('no encontré imports de ./routes/');
out = out.slice(0, lastIdx) + `import { ${FN} } from '${modRel}';\n` + out.slice(lastIdx);

// --- limpiar imports que quedaron sin uso en el orquestador
const ast2 = parse(out);
const an2 = analyze(ast2);
const used = new Set(an2.refs.filter(r => r.binding && r.binding.kind === 'import').map(r => r.binding));
const removedImports = [];
const importEdits = [];
const outLineStarts = [0]; for (let i = 0; i < out.length; i++) if (out[i] === '\n') outLineStarts.push(i + 1);
for (const decl of ast2.body.filter(n => n.type === 'ImportDeclaration')) {
  if (!decl.specifiers.length) continue;
  const keep = decl.specifiers.filter(sp => used.has(an2.bindings.find(b => b.idNode === sp.local)) || !usedBefore.has(sp.local.name) || sp.local.name === FN);
  if (keep.length === decl.specifiers.length) continue;
  removedImports.push(...decl.specifiers.filter(sp => !keep.includes(sp)).map(sp => sp.local.name));
  if (!keep.length) {
    const ls = outLineStarts[decl.loc.start.line - 1];
    const le = decl.loc.end.line < outLineStarts.length ? outLineStarts[decl.loc.end.line] : out.length;
    const whole = out.slice(ls, le).trim() === out.slice(decl.start, decl.end).trim();
    importEdits.push(whole ? { s: ls, e: le, t: '' } : { s: decl.start, e: decl.end, t: '' });
  } else {
    let def = null, ns = null; const named = [];
    for (const sp of keep) {
      if (sp.type === 'ImportDefaultSpecifier') def = sp.local.name;
      else if (sp.type === 'ImportNamespaceSpecifier') ns = sp.local.name;
      else { const imp = sp.imported.name ?? sp.imported.value; named.push(imp === sp.local.name ? imp : `${imp} as ${sp.local.name}`); }
    }
    const q = `'${decl.source.value}'`;
    let txt;
    if (ns) txt = `import ${def ? def + ', ' : ''}* as ${ns} from ${q};`;
    else {
      const one = `{ ${named.join(', ')} }`;
      const multi = decl.loc.start.line !== decl.loc.end.line && one.length > 90;
      txt = `import ${[def, named.length ? (multi ? `{\n${named.map(n => '  ' + n).join(',\n')}\n}` : one) : null].filter(Boolean).join(', ')} from ${q};`;
    }
    importEdits.push({ s: decl.start, e: decl.end, t: txt });
  }
}
importEdits.sort((a, b) => b.s - a.s);
for (const ed of importEdits) out = out.slice(0, ed.s) + ed.t + out.slice(ed.e);

parse(out); parse(moduleText); // validación sintáctica

const report = {
  lineas: `${textStartLine}-${TO} (${TO - textStartLine + 1})`,
  depsParam: D,
  deps: Object.fromEntries([...deps].map(([n, d]) => [n, `${d.mode}${d.writesInBlock ? '+w' : ''}:${d.binding.kind}${d.binding.scope === moduleScope ? '@mod' : ''}`])),
  imports: [...imports.keys()].map(b => b.name).length,
  exports: exportNames,
  globals: [...globals].sort(),
  patches: notes,
  importsQuitados: removedImports,
  errores: errors
};
const nonPlain = Object.entries(report.deps).filter(([, v]) => !v.startsWith('plain')).map(([k, v]) => `${k}=${v}`);
const oddGlobals = report.globals.filter(g => !['String', 'Date', 'Boolean', 'Number', 'undefined', 'Math', 'Array', 'console', 'process', 'Set', 'Error', 'JSON', 'Buffer', 'Object', 'setTimeout', 'Map', 'fetch', 'decodeURIComponent', 'encodeURIComponent', 'setInterval', 'AbortSignal', 'clearTimeout', 'Promise', 'URL', 'setImmediate', 'structuredClone', 'RegExp', 'NaN', 'globalThis', 'AbortController', 'parseInt', 'Blob', 'Infinity', 'clearInterval', 'parseFloat', 'isNaN', 'TextDecoder', 'TextEncoder', 'URLSearchParams', 'Symbol', 'WeakMap', 'Intl', 'queueMicrotask'].includes(g));
console.log(`líneas ${report.lineas} | deps ${Object.keys(report.deps).length} (no planos: ${nonPlain.join(' ') || '-'}) | imports ${report.imports} | exports: ${report.exports.join(',') || '-'} | globales raros: ${oddGlobals.join(',') || '-'} | parches: ${notes.join('; ') || '-'} | imports quitados: ${removedImports.length} | errores: ${errors.join('; ') || '-'}`);
if (errors.length) { console.error('ABORTADO: hay errores'); process.exit(2); }
if (!DRY) {
  fs.mkdirSync(path.dirname(MOD), { recursive: true });
  if (fs.existsSync(MOD)) throw new Error('el módulo ya existe');
  fs.writeFileSync(MOD, moduleText);
  fs.writeFileSync(FILE, out);
  for (const [name, b] of exported) registry[name] = b.kind === 'function' ? 'function' : 'value';
  fs.writeFileSync(REG_FILE, JSON.stringify(registry, null, 1));
  console.log(`ESCRITO ${MOD} (${moduleText.split('\n').length} líneas); orquestador ${out.split('\n').length} líneas`);
}
