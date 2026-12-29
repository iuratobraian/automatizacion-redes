// Análisis de alcance mínimo sobre ESTree (acorn): resuelve cada referencia a su declaración.
import { createRequire } from 'node:module';
const require = createRequire(process.cwd() + '/');
export const acorn = require('acorn');

export function parse(src) {
  return acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
}

const isFn = n => n && (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression');

function patternNames(p, out = []) {
  if (!p) return out;
  switch (p.type) {
    case 'Identifier': out.push(p); break;
    case 'ObjectPattern': for (const pr of p.properties) patternNames(pr.type === 'RestElement' ? pr.argument : pr.value, out); break;
    case 'ArrayPattern': for (const el of p.elements) patternNames(el, out); break;
    case 'RestElement': patternNames(p.argument, out); break;
    case 'AssignmentPattern': patternNames(p.left, out); break;
  }
  return out;
}

// var hoisting: busca declaraciones var sin entrar en funciones anidadas
function collectVars(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) collectVars(n, out); return; }
  if (isFn(node) || node.type === 'ClassDeclaration' || node.type === 'ClassExpression') return;
  if (node.type === 'VariableDeclaration' && node.kind === 'var') {
    for (const d of node.declarations) for (const id of patternNames(d.id)) out.push({ id, decl: node });
  }
  for (const k in node) {
    if (k === 'type' || k === 'loc' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (v && typeof v === 'object') collectVars(v, out);
  }
}

export function analyze(ast) {
  const refs = [];
  const bindings = [];
  let moduleScope = null;
  const mkScope = (type, node, parent) => ({ type, node, parent, names: new Map() });
  const declare = (scope, id, kind, declNode) => {
    const b = { name: id.name, kind, scope, idNode: id, declNode, start: (declNode || id).start, writes: 0 };
    scope.names.set(id.name, b);
    bindings.push(b);
    return b;
  };
  const resolve = (scope, name) => {
    for (let s = scope; s; s = s.parent) if (s.names.has(name)) return s.names.get(name);
    return null;
  };
  // declaraciones léxicas directas de una lista de sentencias
  const lexical = (scope, stmts) => {
    for (const st0 of stmts) {
      const st = (st0.type === 'ExportNamedDeclaration' || st0.type === 'ExportDefaultDeclaration') && st0.declaration ? st0.declaration : st0;
      if (st.type === 'VariableDeclaration' && st.kind !== 'var') for (const d of st.declarations) for (const id of patternNames(d.id)) declare(scope, id, st.kind, st);
      else if (st.type === 'FunctionDeclaration' && st.id) declare(scope, st.id, 'function', st);
      else if (st.type === 'ClassDeclaration' && st.id) declare(scope, st.id, 'class', st);
      else if (st.type === 'ImportDeclaration') for (const sp of st.specifiers) declare(scope, sp.local, 'import', st).spec = sp;
    }
  };
  const fnStack = [];
  const ref = (id, scope, extra = {}) => {
    const b = resolve(scope, id.name);
    const r = { name: id.name, start: id.start, end: id.end, binding: b, fnDepth: fnStack.length, fnStack: fnStack.slice(), ...extra };
    if (r.isWrite && b) b.writes++;
    refs.push(r);
  };
  const visitPatternRefs = (p, scope, asWrite) => {
    // en patrones de declaración: solo defaults y claves computadas son referencias
    if (!p) return;
    switch (p.type) {
      case 'Identifier': if (asWrite) ref(p, scope, { isWrite: true }); break;
      case 'ObjectPattern':
        for (const pr of p.properties) {
          if (pr.type === 'RestElement') visitPatternRefs(pr.argument, scope, asWrite);
          else if (asWrite && pr.shorthand && pr.value.type === 'Identifier') ref(pr.value, scope, { isWrite: true, shorthandProp: pr });
          else if (asWrite && pr.shorthand) throw new Error(`patrón shorthand con default en asignación (línea ${pr.loc.start.line}): revisar a mano`);
          else { if (pr.computed) visit(pr.key, scope); visitPatternRefs(pr.value, scope, asWrite); }
        }
        break;
      case 'ArrayPattern': for (const el of p.elements) visitPatternRefs(el, scope, asWrite); break;
      case 'RestElement': visitPatternRefs(p.argument, scope, asWrite); break;
      case 'AssignmentPattern': visitPatternRefs(p.left, scope, asWrite); visit(p.right, scope); break;
      case 'MemberExpression': visit(p, scope); break;
      default: visit(p, scope);
    }
  };
  const visitFunction = (fn, scope) => {
    const fs = mkScope('function', fn, scope);
    if (fn.type === 'FunctionExpression' && fn.id) declare(fs, fn.id, 'fnexpr-name', fn);
    for (const p of fn.params) for (const id of patternNames(p)) declare(fs, id, 'param', fn);
    const vars = [];
    collectVars(fn.body, vars);
    for (const v of vars) if (!fs.names.has(v.id.name)) declare(fs, v.id, 'var', v.decl);
    if (fn.body.type === 'BlockStatement') lexical(fs, fn.body.body);
    fnStack.push(fn);
    for (const p of fn.params) visitPatternRefs(p, fs, false);
    if (fn.body.type === 'BlockStatement') for (const st of fn.body.body) visit(st, fs);
    else visit(fn.body, fs);
    fnStack.pop();
  };
  const visitClass = (cls, scope) => {
    let s = scope;
    if (cls.type === 'ClassExpression' && cls.id) { s = mkScope('class', cls, scope); declare(s, cls.id, 'class', cls); }
    if (cls.superClass) visit(cls.superClass, s);
    for (const el of cls.body.body) {
      if (el.computed) visit(el.key, s);
      if (el.type === 'MethodDefinition') visitFunction(el.value, s);
      else if (el.type === 'PropertyDefinition' && el.value) { fnStack.push(el); visit(el.value, s); fnStack.pop(); }
      else if (el.type === 'StaticBlock') { fnStack.push(el); const bs = mkScope('block', el, s); lexical(bs, el.body); for (const st of el.body) visit(st, bs); fnStack.pop(); }
    }
  };
  function visit(node, scope) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const n of node) visit(n, scope); return; }
    switch (node.type) {
      case 'Program': {
        moduleScope = mkScope('module', node, null);
        const vars = []; collectVars(node.body, vars);
        for (const v of vars) declare(moduleScope, v.id, 'var', v.decl);
        lexical(moduleScope, node.body);
        for (const st of node.body) visit(st, moduleScope);
        return;
      }
      case 'ImportDeclaration': return;
      case 'Identifier': ref(node, scope); return;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': visitFunction(node, scope); return;
      case 'ClassDeclaration': case 'ClassExpression': visitClass(node, scope); return;
      case 'VariableDeclaration':
        for (const d of node.declarations) { visitPatternRefs(d.id, scope, false); if (d.init) visit(d.init, scope); }
        return;
      case 'BlockStatement': {
        const bs = mkScope('block', node, scope); lexical(bs, node.body);
        for (const st of node.body) visit(st, bs); return;
      }
      case 'StaticBlock': return;
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': {
        const fs = mkScope('block', node, scope);
        const init = node.type === 'ForStatement' ? node.init : node.left;
        if (init && init.type === 'VariableDeclaration' && init.kind !== 'var') for (const d of init.declarations) for (const id of patternNames(d.id)) declare(fs, id, init.kind, init);
        if (node.type === 'ForStatement') { visit(node.init, fs); visit(node.test, fs); visit(node.update, fs); }
        else {
          if (node.left.type === 'VariableDeclaration') visit(node.left, fs);
          else visitPatternRefs(node.left, fs, true);
          visit(node.right, fs);
        }
        visit(node.body, fs); return;
      }
      case 'CatchClause': {
        const cs = mkScope('block', node, scope);
        if (node.param) for (const id of patternNames(node.param)) declare(cs, id, 'catch', node);
        if (node.param) visitPatternRefs(node.param, cs, false);
        visit(node.body, cs); return;
      }
      case 'SwitchStatement': {
        visit(node.discriminant, scope);
        const ss = mkScope('block', node, scope);
        for (const c of node.cases) lexical(ss, c.consequent);
        for (const c of node.cases) { visit(c.test, ss); for (const st of c.consequent) visit(st, ss); }
        return;
      }
      case 'MemberExpression': visit(node.object, scope); if (node.computed) visit(node.property, scope); return;
      case 'Property':
        if (node.computed) visit(node.key, scope);
        if (node.shorthand && node.value.type === 'Identifier') { ref(node.value, scope, { shorthandProp: node }); return; }
        visit(node.value, scope); return;
      case 'MethodDefinition': case 'PropertyDefinition': return; // manejado en visitClass
      case 'LabeledStatement': visit(node.body, scope); return;
      case 'BreakStatement': case 'ContinueStatement': return;
      case 'MetaProperty': return;
      case 'AssignmentExpression':
        if (node.left.type === 'Identifier') ref(node.left, scope, { isWrite: true });
        else if (node.left.type === 'ObjectPattern' || node.left.type === 'ArrayPattern') visitPatternRefs(node.left, scope, true);
        else visit(node.left, scope);
        visit(node.right, scope); return;
      case 'UpdateExpression':
        if (node.argument.type === 'Identifier') ref(node.argument, scope, { isWrite: true });
        else visit(node.argument, scope);
        return;
      case 'ExportNamedDeclaration':
        if (node.declaration) visit(node.declaration, scope);
        else if (!node.source) for (const sp of node.specifiers) ref(sp.local, scope);
        return;
      case 'ExportDefaultDeclaration': visit(node.declaration, scope); return;
      case 'ExportAllDeclaration': return;
    }
    for (const k in node) {
      if (k === 'type' || k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (v && typeof v === 'object') visit(v, scope);
    }
  }
  visit(ast, null);
  // marca los writes de patrones de objeto en asignación (shorthand en ObjectPattern)
  return { refs, bindings, moduleScope };
}
