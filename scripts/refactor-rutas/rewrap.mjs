import fs from 'node:fs';
import { parse } from './scope.mjs';
const file = process.argv[2];
let src = fs.readFileSync(file, 'utf8');
const ast = parse(src);
const mount = ast.body.find(n => n.type === 'ExportNamedDeclaration' && n.declaration?.id?.name === 'mountAgencyRoutes').declaration;
const objs = [];
const pats = [];
for (const st of mount.body.body) {
  let call = null;
  if (st.type === 'ExpressionStatement' && st.expression.type === 'CallExpression') call = st.expression;
  if (st.type === 'VariableDeclaration' && st.declarations[0].init?.type === 'CallExpression') call = st.declarations[0].init;
  if (!call || !/^mount\w+/.test(call.callee.name || '') || call.arguments[1]?.type !== 'ObjectExpression') continue;
  const o = call.arguments[1];
  if (!o.properties.length) continue;
  objs.push(o);
  const id = st.type === 'VariableDeclaration' ? st.declarations[0].id : null;
  if (id?.type === 'ObjectPattern' && src.slice(st.start, o.start).length > 110) pats.push(id);
}
const wrap = (items, indent, width = 110) => {
  const lines = []; let cur = '';
  for (const it of items) { const add = cur ? `${cur}, ${it}` : it; if (indent.length + add.length > width && cur) { lines.push(cur + ','); cur = it; } else cur = add; }
  if (cur) lines.push(cur);
  return lines.map(l => indent + l).join('\n');
};
for (const o of [...objs, ...pats].sort((a, b) => b.start - a.start)) {
  const items = o.properties.map(p => src.slice(p.start, p.end));
  src = src.slice(0, o.start) + `{\n${wrap(items, '    ')}\n  }` + src.slice(o.end);
}
parse(src);
fs.writeFileSync(file, src);
console.log(`reenvueltos ${objs.length} objetos; líneas ${src.split('\n').length}; más de 120 cols: ${src.split('\n').filter(l => l.length > 120).length}`);
