// Lista las sentencias de primer nivel dentro de mountAgencyRoutes con sus líneas.
// Uso: node map.mjs <archivo> > mapa.txt
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.cwd() + '/');
const acorn = require('acorn');
const file = process.argv[2];
const src = fs.readFileSync(file, 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
const mount = ast.body.find(n => n.type === 'ExportNamedDeclaration' && n.declaration?.id?.name === 'mountAgencyRoutes').declaration;
const label = st => {
  if (st.type === 'FunctionDeclaration') return `fn ${st.id.name}`;
  if (st.type === 'VariableDeclaration') return `${st.kind} ${st.declarations.map(d => d.id.type === 'Identifier' ? d.id.name : '{..}').join(',')}`;
  if (st.type === 'ExpressionStatement') {
    const e = st.expression;
    if (e.type === 'CallExpression') {
      const c = e.callee;
      const name = c.type === 'MemberExpression' ? `${c.object.name || '?'}.${c.property.name || '?'}` : (c.name || c.type);
      const a0 = e.arguments[0];
      const p = a0?.type === 'Literal' ? a0.value : (a0?.type === 'TemplateLiteral' ? '`tpl`' : '');
      return `${name} ${p}`;
    }
    return e.type;
  }
  return st.type;
};
for (const st of mount.body.body) {
  console.log(`${st.loc.start.line}-${st.loc.end.line}\t${st.loc.end.line - st.loc.start.line + 1}\t${label(st)}`);
}
