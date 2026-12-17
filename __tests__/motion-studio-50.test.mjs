import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  SCENE_BRANDS,
  SCENE_BRAND_LIST,
  SCENE_BRAND_IDS,
  pickRotatedBrand,
  buildSceneReelHtml
} from '../fabrica de reels/hyperframes-scenes.mjs';
import {
  CONTENT_TYPES_KS,
  NARRATIVE_STEPS_KS,
  buildReelScriptPrompt,
  fallbackReelScripts,
  looksGeneric
} from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';

function loadBrowserModule(relPath) {
  const code = fs.readFileSync(new URL(`../${relPath}`, import.meta.url), 'utf8');
  const windowObj = {};
  const ctx = { window: windowObj, document: {}, navigator: {}, console, Math, Set, Map, Array, Object, Number, String, Boolean, JSON, Date, RegExp, Uint32Array, DataView, ArrayBuffer, TextEncoder, Blob };
  vm.runInNewContext(code, ctx);
  return windowObj;
}

test('SCENE_BRANDS tiene exactamente 50 estilos únicos y conserva los 5 originales', () => {
  assert.equal(SCENE_BRAND_LIST.length, 50);
  assert.equal(SCENE_BRAND_IDS.length, 50);
  assert.equal(new Set(SCENE_BRAND_IDS).size, 50);
  for (const id of ['crema', 'noche', 'sol', 'rosa', 'oceano']) {
    assert.ok(SCENE_BRANDS[id], `Falta estilo original ${id}`);
  }
  const picked = pickRotatedBrand(3, ['crema', 'noche', 'sol']);
  assert.ok(picked && picked.id);
  assert.ok(!['crema', 'noche', 'sol'].includes(picked.id));
});

test('PostDesigner.BRANDS coincide exactamente con los 50 estilos de SCENE_BRANDS', () => {
  const win = loadBrowserModule('fabrica de reels/post-designer.js');
  const pdIds = Object.keys(win.PostDesigner.BRANDS);
  assert.equal(pdIds.length, 50);
  assert.deepEqual(new Set(pdIds), new Set(SCENE_BRAND_IDS));
  assert.equal(typeof win.PostDesigner.pickRotatedBrand, 'function');
});

test('buildSceneReelHtml soporta escenas interactivas (poll, quote, checklist) y hasta 20 escenas', () => {
  const scenes = Array.from({ length: 18 }, (_, i) => {
    if (i % 3 === 0) return { type: 'poll', dur: 3.4, data: { title: '¿Te pasa?', options: ['Sí', 'No'] } };
    if (i % 3 === 1) return { type: 'quote', dur: 3.2, data: { tag: 'MITO', text: 'Publicar todos los días sin estrategia no vende.' } };
    return { type: 'checklist', dur: 4.0, data: { title: 'Pasos', items: ['Paso 1', 'Paso 2', 'Paso 3'] } };
  });
  const html = buildSceneReelHtml({ scenes, brandId: 'obsidiana', handle: '@studioks' });
  assert.match(html, /poll-opt/);
  assert.match(html, /q-mark/);
  assert.match(html, /ck-count/);
  assert.match(html, /obsidiana|#d4af37/i);
});

test('Sistema Studio KS: 7 tipos, 7 pasos, filtro de frases vacías y guiones largos', () => {
  assert.equal(CONTENT_TYPES_KS.length, 7);
  assert.equal(NARRATIVE_STEPS_KS.length, 7);
  assert.equal(looksGeneric('El éxito comienza cuando decidís invertir en vos'), true);

  const prompt = buildReelScriptPrompt({
    count: 3,
    topicLabel: 'Marketing digital',
    targetDuration: 'largo',
    seed: 11
  });
  assert.match(prompt, /SISTEMA DE CONTENIDO ORGÁNICO Y VIRAL — STUDIO KS MARKETING/);
  assert.match(prompt, /40 a 60 segundos/);
  assert.match(prompt, /PROHIBIDO CREAR CONTENIDO VACÍO/);

  const scripts = fallbackReelScripts({ businessName: 'Studio KS', niche: 'Marketing' }, 3, 77);
  assert.equal(scripts.length, 3);
  for (const s of scripts) {
    assert.ok(s.problem && s.development && s.value && s.solution && s.question);
    assert.ok(s.messages.length >= 5);
    assert.ok(s.voiceover.split(/\s+/).length >= 35);
    assert.ok(Array.isArray(s.scenes) && s.scenes.length >= 5);
  }
});

test('ReelDynamics escala más allá de 5 beats en reels de 35s y usa skins interactivos', () => {
  const win = loadBrowserModule('fabrica de reels/reel-dynamics.js');
  const RD = win.ReelDynamics;
  const skinIds = new Set(RD.SKINS.map(s => s.id));
  for (const req of ['card-alert', 'card-step', 'card-check', 'card-poll', 'card-stamp']) {
    assert.ok(skinIds.has(req), `Falta skin interactivo ${req}`);
  }
  const beats = RD.beatsFor({
    hook: '¿Publicás todos los días pero nadie te consulta?',
    hook2: 'El problema no es el algoritmo',
    problem: 'No mostrás qué problema real resolvés.',
    development: 'La gente pasa de largo cuando ve frases genéricas.',
    messages: ['Mostrá un caso real', 'Explicá por qué te eligen', 'Cerrá con una pregunta'],
    value: 'Un mensaje claro filtra clientes interesados.',
    solution: 'Cambiá el enfoque en tus próximos 3 reels.',
    question: '¿Cuál de estos errores cometés más?',
    reveal: 'Definí el problema, explicá la causa y da una solución concreta.',
    cta: 'Contanos tu caso en comentarios'
  }, 0, 36, 'marketing', 5);
  assert.ok(beats.length > 7, `Se esperaban > 7 beats para 36s, vinieron ${beats.length}`);
  assert.ok(beats.some(b => b.skin === 'card-alert' || b.skin === 'card-step' || b.skin === 'card-check'));
});
