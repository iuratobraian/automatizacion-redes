import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  appendScriptsToLibrary,
  mergeFactoryLibraries,
  deleteListFromLibrary,
  extractExistingHooks,
  libraryStats
} from '../karen-agency-vercel/api/_shared/factory-library-store.mjs';

const ROOT = path.resolve('.');

test('appendScriptsToLibrary deduplica, enriquece duplicados y extrae hooks existentes', () => {
  const first = appendScriptsToLibrary(null, {
    listId: 'csv-clientes',
    label: 'Clientes Marzo',
    source: 'csv',
    items: [
      { hook: 'El error que frena tus ventas', reveal: 'No responder a tiempo.' },
      { hook: '3 pasos para ordenar tu feed', reveal: 'Portada clara y CTA.' }
    ]
  });
  assert.equal(first.addedCount, 2);
  assert.equal(first.customScriptsCount, 2);

  // Segundo ingreso: 1 repetido más rico (enriquece) + 1 nuevo
  const second = appendScriptsToLibrary(first.library, {
    listId: 'csv-clientes',
    label: 'Clientes Marzo',
    source: 'csv',
    items: [
      {
        hook: 'El error que frena tus ventas',
        hook2: 'La mayoría responde tarde',
        messages: ['Paso 1', 'Paso 2'],
        reveal: 'No responder a tiempo enfría la consulta.',
        cta: 'Comentá INFO',
        visualStyle: 'impacto-viral',
        suggestedTemplate: 'tiktok'
      },
      { hook: 'Cómo mostrar precios sin miedo', reveal: 'Explicá el valor antes del número.' }
    ]
  });
  assert.equal(second.addedCount, 1);
  assert.equal(second.updatedCount, 1);
  assert.equal(second.customScriptsCount, 3);

  const hooks = extractExistingHooks(second.library, 'clientes', 10);
  assert.equal(hooks.length, 3);
  const stats = libraryStats(second.library);
  assert.equal(stats.customListsCount, 1);
  assert.equal(stats.customScriptsCount, 3);
});

test('mergeFactoryLibraries combina listas de PC y Nube sin perder datos y respeta deletedListIds', () => {
  const pc = appendScriptsToLibrary(null, {
    listId: 'csv-pc',
    label: 'Lista PC',
    source: 'csv',
    items: [{ hook: 'Idea desde PC', reveal: 'Detalle PC' }]
  }).library;

  const cloud = appendScriptsToLibrary(null, {
    listId: 'ia-nube',
    label: 'Lista Nube',
    source: 'ai',
    items: [{ hook: 'Idea desde Nube', reveal: 'Detalle Nube' }]
  }).library;

  const merged = mergeFactoryLibraries(pc, cloud);
  assert.equal(merged.scripts.customLists.length, 2);

  // Borrar una lista genera tombstone que impide que vuelva al fusionar
  const afterDel = deleteListFromLibrary(merged, 'csv-pc');
  assert.equal(afterDel.removed, true);
  const reMerged = mergeFactoryLibraries(afterDel.library, pc);
  assert.equal(reMerged.scripts.customLists.length, 1);
  assert.equal(reMerged.scripts.customLists[0].id, 'ia-nube');
});

test('Módulos de Fábrica (ideas-library, render-presets, reel-dynamics, motion-stickers) funcionan integrados', () => {
  const storage = new Map();
  const sandbox = {
    window: {},
    document: {},
    CustomEvent: function CustomEvent(name, opts) { this.type = name; this.detail = opts?.detail; },
    localStorage: {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v))
    },
    console,
    Math,
    Date,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    JSON
  };
  sandbox.window = sandbox;
  sandbox.window.dispatchEvent = () => {};

  for (const file of ['ideas-library.js', 'render-presets.js', 'reel-dynamics.js', 'motion-stickers.js']) {
    const code = fs.readFileSync(path.join(ROOT, 'fabrica de reels', file), 'utf8');
    vm.runInNewContext(code, sandbox, { filename: file });
  }

  const lib = sandbox.ReelsIdeaLibrary;
  const presets = sandbox.ReelPresets;
  const dynamics = sandbox.ReelDynamics;
  const stickers = sandbox.MotionStickers;

  assert.ok(lib.total >= 300, `Se esperaban >= 300 guiones curados en el banco, hay ${lib.total}`);
  const batch = lib.pick('all', 8);
  assert.equal(batch.length, 8);

  // Todos los guiones del lote tienen metadata rica y eligen plantillas variadas
  const chosenTemplates = new Set();
  batch.forEach((script, idx) => {
    assert.ok(script.hook && script.hook2 && script.reveal && script.cta);
    assert.ok(script.visualStyle && script.suggestedTemplate);
    const cfg = presets.configForScript(script, idx, 1);
    assert.ok(cfg.style);
    chosenTemplates.add(cfg.style);
  });
  assert.ok(chosenTemplates.size >= 4, `Se esperaban >= 4 plantillas distintas en lote de 8, hubo ${chosenTemplates.size}`);

  // ReelDynamics usa hook2, messages y cta del guion
  const sample = batch[0];
  const beats = dynamics.beatsFor(sample, 0, 10, sample.topicId, 1);
  assert.ok(beats.some(b => b.kind === 'opener' && b.text.includes(sample.hook2.slice(0, 12))));
  assert.ok(beats.some(b => b.kind === 'cta'));

  // MotionStickers reemplaza stickers/sfx automáticos sin duplicar
  const row = { ...sample, cfg: {} };
  stickers.autoGenerateForReel(row, 10, { replaceAuto: true });
  stickers.autoGenerateForReel(row, 10, { replaceAuto: true });
  assert.equal(row.cfg.stickers.length, 3);
  assert.equal(row.cfg.customSfx.length, 3);
});

test('Simple Limpio es realmente base cero (sin shade, filtro, efectos ni movimiento)', () => {
  const storage = new Map();
  const sandbox = {
    window: {},
    localStorage: { getItem: k => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)) },
    CustomEvent: function CustomEvent(n, o) { this.type = n; this.detail = o?.detail; },
    console, Math, Date, Set, Map, Array, Object, String, Number, JSON
  };
  sandbox.window = sandbox;
  sandbox.window.dispatchEvent = () => {};
  const code = fs.readFileSync(path.join(ROOT, 'fabrica de reels', 'render-presets.js'), 'utf8');
  vm.runInNewContext(code, sandbox, { filename: 'render-presets.js' });

  const tpl = sandbox.ReelPresets.templateById['simple-limpio'];
  assert.ok(tpl);
  assert.equal(tpl.isZeroBase, true);
  assert.equal(tpl.defaults.shade, 0);
  assert.equal(tpl.defaults.colorGrade, 'none');
  assert.equal(tpl.defaults.bgEffect, 'none');
  assert.equal(tpl.defaults.cameraMotion, 'still');
  assert.equal(tpl.defaults.sceneTransition, 'none');
  assert.equal(tpl.defaults.transition, 'none');
  assert.equal(tpl.defaults.progressBar, false);
});

test('KSTemplates envuelve textos largos dentro de 1080px y KSLayer adapta guiones y restaura al quitar', () => {
  const storage = new Map();
  const fakeCtx = {
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    fillStyle: '#fff',
    strokeStyle: '#000',
    shadowColor: 'transparent',
    shadowBlur: 0,
    lineWidth: 1,
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    roundRect() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    closePath() {},
    clip() {},
    fill() {},
    stroke() {},
    fillRect() {},
    fillText() {},
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    measureText(str) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font || '');
      const px = m ? Number(m[1]) : 40;
      return { width: String(str || '').length * px * 0.56 };
    }
  };
  const fakeDoc = {
    createElement: () => ({ getContext: () => fakeCtx, width: 1080, height: 1920 }),
    getElementById: () => null,
    querySelector: () => null,
    addEventListener() {},
    fonts: { load: async () => [] },
    head: { appendChild() {} }
  };
  const state = {
    rows: [{
      id: 'r1',
      hook: 'El error silencioso que frena tus consultas todos los días en Instagram',
      hook2: 'La mayoría publica sin gancho claro',
      reveal: 'Paso 1: ordená tu portada. Paso 2: sumá prueba real. Paso 3: cerrá con DM.',
      cta: 'Comentá QUIERO ahora',
      highlight: 'frena tus consultas',
      badge: 'ESTRATEGIA',
      messages: ['Ordená tu portada', 'Mostrá prueba real', 'Cerrá con DM claro'],
      cfg: { style: 'editorial', stickers: [{ id: 's1', auto: true, emoji: '🔥' }] }
    }],
    current: 0,
    scrubT: 0,
    images: []
  };
  const sandbox = {
    window: {},
    document: fakeDoc,
    location: { search: '', hostname: 'localhost' },
    URLSearchParams,
    localStorage: { getItem: k => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)) },
    Path2D: function Path2D() {},
    setTimeout: () => 0,
    setInterval: () => 0,
    clearTimeout: () => {},
    clearInterval: () => {},
    console, Math, Date, Set, Map, Array, Object, String, Number, JSON
  };
  sandbox.window = sandbox;
  sandbox.ReelStudio = { state, drawCurrent() {}, refreshAll() {}, changed() {}, toast() {} };

  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'karen-agency-vercel', 'public', 'agency-assets', 'ks-templates.js'), 'utf8'), sandbox, { filename: 'ks-templates.js' });
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'fabrica de reels', 'ks-layer.js'), 'utf8'), sandbox, { filename: 'ks-layer.js' });

  const row = state.rows[0];
  sandbox.KSLayer.applyPreset(row, 'libre_neon');
  assert.ok(Array.isArray(row.cfg.ksElements) && row.cfg.ksElements.length > 0);
  assert.equal(row.cfg.beatsOn, false);
  assert.equal(row.cfg.stickers.length, 0);

  // Ningún texto placeholder queda sin adaptar y ninguna caja se desborda de 1080px
  const texts = row.cfg.ksElements.filter(e => e.kind === 'text').map(e => e.text);
  assert.ok(!texts.includes('MERECE CRECER'), 'No debe quedar placeholder MERECE CRECER');
  assert.ok(!texts.includes('TU NEGOCIO'), 'No debe quedar placeholder TU NEGOCIO');
  const boxes = sandbox.KSTemplates.drawLayer(fakeCtx, row.cfg.ksElements, sandbox.KSTemplates.defaultBrand, { height: 1920, settle: true });
  for (const { box } of boxes) {
    assert.ok(box.w <= 1080, `Caja excedió 1080px: ${box.w}`);
  }

  // Al volver a plantilla normal, se restauran todos los campos del guion
  sandbox.KSLayer.clearFromRow(row);
  assert.equal(row.hook, 'El error silencioso que frena tus consultas todos los días en Instagram');
  assert.equal(row.cta, 'Comentá QUIERO ahora');
  assert.equal(row.badge, 'ESTRATEGIA');
  assert.equal(row.cfg.ksElements, undefined);
});
