import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(__dirname, '..', 'fabrica de reels', 'reel-recipe.js'), 'utf8');

// Catálogos mínimos de la Fábrica para validar sin navegador
function loadRecipe() {
  const window = {
    ReelPresets: {
      templates: [{ id: 'glass-float', label: 'Cristal', category: 'Minimal Dinámico', dynamicLayout: true }, { id: 'editorial', label: 'Vogue' }],
      fonts: [{ id: 'great-vibes', label: 'Great Vibes', script: true }, { id: 'manrope', label: 'Manrope' }],
      palettes: [{ id: 'auto', label: 'Auto' }],
      clipTransitions: [{ id: 'scroll-down', label: 'Scroll' }, { id: 'zoom-in', label: 'Zoom' }],
      transitions: [], textModes: [], cameraMotions: [{ id: 'auto', label: 'Auto' }],
      resolveStyleId: id => ({ ember: 'coral-bar' }[id] || id)
    },
    ReelMusic: { tracks: [{ id: 'lofi-chill', label: 'Lo-fi', bpm: 78 }] },
    DynamicFX: { CATALOG: [{ id: 'ms-checklist', label: 'Checklist' }, { id: 'ms-counter', label: 'Contador' }] }
  };
  vm.runInNewContext(src, { window, document: {}, setTimeout, fetch: () => Promise.reject(new Error('sin red')), File: class {} });
  return window.ReelRecipe;
}

test('una receta mínima con solo el gancho es válida', () => {
  const R = loadRecipe();
  const v = R.validate({ reels: [{ guion: { gancho: 'El error que frena tus ventas' } }] });
  assert.equal(v.ok, true);
  assert.equal(v.errors.length, 0);
});

test('falta de gancho y de reels son errores', () => {
  const R = loadRecipe();
  assert.equal(R.validate({}).ok, false);
  const v = R.validate({ reels: [{ guion: {} }] });
  assert.equal(v.ok, false);
  assert.match(v.errors[0], /gancho/);
});

test('ids mal escritos se corrigen a automático con sugerencia', () => {
  const R = loadRecipe();
  const v = R.validate({ reels: [{ guion: { gancho: 'Hola' }, plantilla: 'glass-flot', fuente: 'great-vibe', transiciones: ['scroll-dow'] }] });
  assert.equal(v.ok, true);
  assert.equal(v.recipe.reels[0].plantilla, 'auto');
  assert.ok(v.warnings.some(w => w.includes('"glass-float"')));
  assert.ok(v.warnings.some(w => w.includes('"great-vibes"')));
  assert.ok(v.warnings.some(w => w.includes('"scroll-down"')));
});

test('escenas desconocidas son error y el contador pide una cifra real', () => {
  const R = loadRecipe();
  const v = R.validate({ reels: [{ guion: { gancho: 'Hola' }, escenas: [{ tipo: 'grafico' }, { tipo: 'contador' }] }] });
  assert.equal(v.ok, false);
  assert.ok(v.errors.some(e => e.includes('escenas[0]')));
  assert.ok(v.warnings.some(w => w.includes('cifra REAL')));
});

test('el catálogo expone plantillas, fuentes, transiciones y escenas', () => {
  const R = loadRecipe();
  const c = R.catalog();
  assert.equal(c.plantillas[0].id, 'glass-float');
  assert.equal(c.fuentes[0].cursiva, true);
  assert.ok(c.transiciones.some(t => t.id === 'auto'));
  assert.ok(c.escenas.includes('checklist'));
  assert.ok(c.camposGuion.includes('mensajes'));
});
