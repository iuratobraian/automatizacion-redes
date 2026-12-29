import fs from 'node:fs';
const [a, b] = process.argv.slice(2).map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
console.log(`error: ${b.error}`);
console.log(`rutas: base=${a.routes.length} nuevo=${b.routes.length}`);
const n = Math.max(a.routes.length, b.routes.length);
let pathDiff = 0, hashDiff = [];
for (let i = 0; i < n; i++) {
  const [ma, pa, ha] = (a.routes[i] || '').split(' '); const [mb, pb, hb] = (b.routes[i] || '').split(' ');
  if (ma !== mb || pa !== pb) { pathDiff++; if (pathDiff <= 5) console.log(`  ORDEN/RUTA distinta #${i}: ${a.routes[i]} | ${b.routes[i]}`); }
  else if (ha !== hb) hashDiff.push(`${ma} ${pa}`);
}
console.log(`rutas con método/ruta distintos: ${pathDiff}`);
console.log(`handlers con texto distinto: ${hashDiff.length}${hashDiff.length ? ' -> ' + hashDiff.join('; ') : ''}`);
const key = e => `${e.kind}|${e.ms}|${e.fn || e.url || e.cmd || e.msg}`;
const ca = {}, cb = {};
a.events.forEach(e => ca[key(e)] = (ca[key(e)] || 0) + 1);
b.events.forEach(e => cb[key(e)] = (cb[key(e)] || 0) + 1);
const evd = [...new Set([...Object.keys(ca), ...Object.keys(cb)])].filter(k => ca[k] !== cb[k]);
console.log(`eventos: base=${a.events.length} nuevo=${b.events.length}; distintos=${evd.length}`);
for (const k of evd.slice(0, 8)) { const e = [...a.events, ...b.events].find(x => key(x) === k); console.log(`  ${k} base=${ca[k] || 0} nuevo=${cb[k] || 0} :: ${e.src || ''}`); }
const ordA = a.events.filter(e => e.kind.startsWith('set')).map(key).join(','), ordB = b.events.filter(e => e.kind.startsWith('set')).map(key).join(',');
console.log(`orden de timers idéntico: ${ordA === ordB}`);
process.exit(b.error || pathDiff || hashDiff.length || evd.length || ordA !== ordB || a.routes.length !== b.routes.length ? 1 : 0);
