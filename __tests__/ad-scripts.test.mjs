import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Carga los scripts de navegador en un contexto con window/localStorage falsos
function load() {
  const store = new Map();
  const ctx = {
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    document: { readyState: 'complete', getElementById: () => null }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['ad-scripts-data.js', 'ad-scripts.js']) vm.runInContext(readFileSync(new URL(`../fabrica de reels/${f}`, import.meta.url), 'utf8'), ctx);
  return ctx.window;
}

test('fillVars reemplaza variables y respeta MAYÚSCULAS', () => {
  const w = load();
  const v = { negocio: 'Pizzería Don Tano', ciudad: 'Rosario' };
  assert.equal(w.AdScripts.fillVars('Vení a {negocio} en {ciudad}', v), 'Vení a Pizzería Don Tano en Rosario');
  assert.equal(w.AdScripts.fillVars('EN {CIUDAD}', v), 'EN ROSARIO');
  assert.equal(w.AdScripts.fillVars('{inexistente}', v), '{inexistente}');
});

test('lo vacío se completa con el rubro o un texto neutro', () => {
  const w = load();
  assert.equal(w.AdScripts.fillVars('{producto}', { rubroId: 'gastronomia' }), 'nuestros platos');
  assert.equal(w.AdScripts.fillVars('{producto}', {}), 'nuestros productos');
  // el valor del rubro inmobiliaria trae {barrio}: se resuelve en la segunda pasada
  assert.equal(w.AdScripts.fillVars('{producto}', { rubroId: 'inmobiliaria', barrio: 'Palermo' }), 'propiedades en Palermo');
});

test('ningún guion ni frase queda con variables sin reemplazar, en ningún rubro', () => {
  const w = load();
  const { RUBROS, PHRASES } = w.AdScriptsData;
  for (const rubroId of Object.keys(RUBROS)) {
    const items = w.AdScripts.list({ rubro: rubroId }, { rubroId });
    assert.ok(items.length >= 46, `pocos guiones en ${rubroId}`);
    for (const { row } of items) {
      const txt = [row.badge, row.hook, row.hook2, row.reveal, row.cta, row.voiceover, row.description].join(' ');
      assert.doesNotMatch(txt, /\{[A-Za-z]+\}/, `${rubroId}: ${txt}`);
    }
    for (const p of Object.values(PHRASES).flat()) assert.doesNotMatch(w.AdScripts.fillVars(p, { rubroId }), /\{[A-Za-z]+\}/, p);
  }
});

test('toRow arma una fila de reel lista para el lote', () => {
  const w = load();
  const s = w.AdScriptsData.SCRIPTS[0];
  const row = w.AdScripts.toRow(s, 0, { negocio: 'Óptica Sur', rubroId: 'optica' });
  assert.match(row.hook, /Óptica Sur/);
  assert.equal(row.pillar, 'comercial');
  assert.ok(row.reveal.includes(' / '));
  assert.match(row.hashtags, /#opticasur/);
  assert.deepEqual({ ...row.cfg }, {});
});
