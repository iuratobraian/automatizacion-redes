// Banco de prueba aislado: monta mountAgencyRoutes en un express() sin ejecutar timers, procesos ni red.
// Uso: node harness.mjs <dirApp> <salida.json>
import { createRequire, syncBuiltinESMExports } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [, , appDir, outFile] = process.argv;
const require = createRequire(import.meta.url);
const events = [];
const norm = s => String(s).replace(/import\((['"])\.\.?\//g, 'import($1./').replace(/\b(\w+): (?:deps|routeDeps|sharedDeps)\.\1\b/g, '$1').replace(/\b(?:deps|routeDeps|sharedDeps)\./g, '');
const h = s => crypto.createHash('sha1').update(norm(s)).digest('hex').slice(0, 12);

// Timers: se anotan pero NUNCA corren.
let fakeId = 1;
const mkTimer = kind => (fn, ms) => { events.push({ kind, ms: ms ?? null, fn: h(fn), src: String(fn).slice(0, 70) }); const t = { id: fakeId++, unref() { return t; }, ref() { return t; }, hasRef: () => false, refresh() { return t; }, [Symbol.toPrimitive]: () => t.id }; return t; };
globalThis.setInterval = mkTimer('setInterval');
globalThis.setTimeout = mkTimer('setTimeout');
globalThis.setImmediate = mkTimer('setImmediate');
globalThis.fetch = async (url) => { events.push({ kind: 'fetch', url: String(url).slice(0, 80) }); throw new Error('fetch bloqueado en harness'); };
const cp = require('child_process');
for (const k of ['spawn', 'exec', 'execFile', 'fork', 'execSync', 'execFileSync', 'spawnSync']) {
  cp[k] = (...a) => { events.push({ kind: 'child_process.' + k, cmd: String(a[0]).slice(0, 60) }); throw new Error('child_process bloqueado en harness'); };
}
syncBuiltinESMExports();
process.on('unhandledRejection', e => events.push({ kind: 'unhandledRejection', msg: String(e?.message || e).slice(0, 100) }));

const express = require(path.join(appDir, 'node_modules/express'));
const app = express();
const routes = [];
for (const m of ['get', 'post', 'put', 'delete', 'patch', 'use', 'all']) {
  const orig = app[m].bind(app);
  app[m] = (...args) => {
    if (m === 'get' && args.length === 1) return orig(...args);
    const p = typeof args[0] === 'function' ? '(fn)' : String(args[0]);
    routes.push(`${m.toUpperCase()} ${p} ${args.filter(a => typeof a === 'function').map(f => h(f)).join(',')}`);
    return orig(...args);
  };
}
let error = null;
try {
  const mod = await import(path.join(appDir, 'agency-routes.mjs'));
  mod.mountAgencyRoutes(app, null);
} catch (e) { error = String(e?.stack || e).split('\n').slice(0, 4).join(' | '); }
await new Promise(r => queueMicrotask(r));
const smoke = [];
if (process.env.SMOKE === '1' && !error) {
  const http = await import('node:http');
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const port = server.address().port;
  const paths = [...new Set(routes.filter(r => r.startsWith('GET /') && !/[:*]/.test(r.split(' ')[1])).map(r => r.split(' ')[1]))];
  for (const p of paths) {
    const res = await new Promise(resolve => {
      const req = http.request({ host: '127.0.0.1', port, path: p, method: 'GET' }, rs => {
        let body = ''; rs.on('data', d => body += d); rs.on('end', () => resolve({ status: rs.statusCode, len: body.length, body: h(body.replace(/\d{10,}|\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'N')) }));
      });
      req.on('error', e => resolve({ status: 'ERR ' + e.message }));
      req.setTimeout(4000, () => { req.destroy(); resolve({ status: 'TIMEOUT' }); });
      req.end();
    });
    smoke.push(`${p} ${res.status} ${res.body || ''}`);
  }
  server.close();
}
fs.writeFileSync(outFile, JSON.stringify({ error, routes, events, smoke }, null, 1));
console.log(`error=${error} rutas=${routes.length} eventos=${events.length}`);
process.exit(0);
