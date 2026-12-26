import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = p => fs.readFileSync(p, 'utf8');

function loadCatalog() {
  const ctx = { window: {}, console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('fabrica de reels/stock-niche-catalog.js'), ctx);
  return ctx.window.StockNicheCatalog;
}

function loadIdeaLibraryNicheIds() {
  const src = read('fabrica de reels/ideas-library.js');
  const ids = new Set();
  for (const m of src.matchAll(/\bid:\s*'([a-z0-9-]+)',\s*label:/g)) {
    const id = m[1];
    if (['buenos-dias', 'buenas-tardes', 'buenas-noches'].includes(id)) continue;
    ids.add(id);
  }
  return [...ids];
}

test('StockNicheCatalog: cubre los 28 nichos + ks-disenos + saludo-hora + 3 saludos', () => {
  const cat = loadCatalog();
  const ideaIds = loadIdeaLibraryNicheIds();
  const coreIds = ideaIds.filter(id => !['ks-disenos', 'saludo-hora'].includes(id));
  assert.equal(coreIds.length, 28, `Se esperaban 28 nichos base en ideas-library.js, se encontraron ${coreIds.length}: ${coreIds.join(', ')}`);

  for (const id of coreIds) {
    assert.ok(cat.NICHES[id], `Falta el nicho "${id}" en StockNicheCatalog.NICHES`);
    const entry = cat.NICHES[id];
    assert.ok(entry.label && entry.label.length > 2, `Falta label en ${id}`);
    assert.ok(entry.core.length >= 6, `${id}.core debe tener >= 6 queries`);
    assert.ok(entry.lifestyle.length >= 6, `${id}.lifestyle debe tener >= 6 queries`);
    assert.ok(entry.pain.length >= 3, `${id}.pain debe tener >= 3 queries`);
    assert.ok(entry.chips.length >= 5, `${id}.chips debe tener >= 5 sugerencias`);
  }

  // Verificar aliases especiales
  assert.equal(cat.resolveNiche('ks-disenos').id, 'marketing');
  assert.equal(cat.resolveNiche('saludo-hora').id, 'buenos-dias');

  for (const g of ['buenos-dias', 'buenas-tardes', 'buenas-noches']) {
    assert.ok(cat.NICHES[g], `Falta saludo "${g}"`);
  }
});

test('StockNicheCatalog: todas las queries son cortas (1-4 palabras) y sin caracteres raros', () => {
  const cat = loadCatalog();
  for (const [id, entry] of Object.entries(cat.NICHES)) {
    for (const bucket of ['core', 'lifestyle', 'pain']) {
      for (const q of entry[bucket]) {
        const words = q.trim().split(/\s+/).filter(Boolean);
        assert.ok(words.length >= 1 && words.length <= 4, `${id}.${bucket}: "${q}" tiene ${words.length} palabras`);
        assert.match(q, /^[a-z0-9 ]+$/i, `${id}.${bucket}: "${q}" contiene caracteres raros`);
      }
    }
    for (const chip of entry.chips) {
      assert.ok(chip.label && chip.q, `${id}.chips tiene entrada incompleta`);
      const words = chip.q.trim().split(/\s+/).filter(Boolean);
      assert.ok(words.length >= 1 && words.length <= 4, `${id}.chips: "${chip.q}" tiene ${words.length} palabras`);
    }
  }
});

test('StockNicheCatalog: trading incluye escenas aspiracionales pedidas', () => {
  const cat = loadCatalog();
  const life = cat.NICHES.trading.lifestyle.join(' | ');
  for (const expected of [
    'luxury sports car',
    'yacht sailing ocean',
    'luxury mansion pool',
    'wall street exchange',
    'jet ski ocean',
    'fine dining restaurant'
  ]) {
    assert.ok(life.includes(expected), `trading.lifestyle debe incluir "${expected}"`);
  }
});

test('StockNicheCatalog: marketing incluye variedad aspiracional y de negocio', () => {
  const cat = loadCatalog();
  const all = [...cat.NICHES.marketing.core, ...cat.NICHES.marketing.lifestyle].join(' | ');
  for (const expected of [
    'entrepreneurs working laptop',
    'business success celebration',
    'social media smartphone',
    'online shopping smartphone',
    'female entrepreneur leading',
    'airplane travel window',
    'handshake business deal'
  ]) {
    assert.ok(all.includes(expected), `marketing debe incluir "${expected}"`);
  }
});

test('StockNicheCatalog: aliases y queryForPhrase resuelven bien sin repetir una sola palabra', () => {
  const cat = loadCatalog();
  assert.equal(cat.resolveNiche('Cripto').id, 'trading');
  assert.equal(cat.resolveNiche('ks-disenos').id, 'marketing');
  assert.equal(cat.resolveNiche('Belleza y uñas').id, 'estetica');
  assert.equal(cat.resolveNiche('Bienes raíces').id, 'inmobiliaria');

  // Regresión: evitar falsos positivos por subcadenas cortas
  assert.equal(cat.resolveNiche('redes sociales').id, 'creadores');
  assert.equal(cat.resolveNiche('casa propia').id, 'general');
  assert.equal(cat.resolveNiche('algunas ideas').id, 'general');
  assert.equal(cat.resolveNiche('barcelona').id, 'general');
  assert.equal(cat.resolveNiche('autonomo').id, 'general');

  // Regresión: PHRASE_CONCEPTS con límites de palabra
  assert.notEqual(cat.queryForPhrase('marketing', 'estrategia de marketing digital', 1), 'yacht sailing ocean');
  assert.notEqual(cat.queryForPhrase('eventos', 'organización de casamiento', 1), 'modern luxury house');
  assert.notEqual(cat.queryForPhrase('marketing', 'te mando un correo para corregir esto', 1), 'gym workout weights');
  assert.equal(cat.queryForPhrase('trading', 'navegando en el mar con yate', 1), 'yacht sailing ocean');
  assert.equal(cat.queryForPhrase('fitness', 'salir a correr cada día', 1), 'gym workout weights');

  const qs = cat.queriesForReel('trading', { id: 'r1', hook: 'Operar con disciplina' }, 6);
  assert.equal(qs.length, 6);
  assert.ok(qs.some(q => q !== 'trading'));

  const p1 = cat.queryForPhrase('trading', 'Muchos sueñan con la libertad', 1);
  const p2 = cat.queryForPhrase('trading', 'Y operan sin esperar la entrada', 2);
  assert.ok(p1.split(' ').length <= 4);
  assert.ok(p2.split(' ').length <= 4);
  assert.notEqual(p1, 'trading');
  assert.notEqual(p2, 'trading');
});

test('Integración con premium-production.js: buildStageVisualQueries usa el catálogo y diferencia etapas', () => {
  const ctx = { window: {}, console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('fabrica de reels/stock-niche-catalog.js'), ctx);
  vm.runInNewContext(read('fabrica de reels/premium-production.js'), ctx);
  const PP = ctx.window.PremiumProducer;

  const qProb = PP.buildStageVisualQueries(
    { stage: 'PROBLEMA', narration: 'Perdés dinero operando por impulso', visualIntent: 'relatable_pain' },
    { id: 't1', hook: 'Error fatal' },
    { niche: 'trading' }
  );
  const qEnt = PP.buildStageVisualQueries(
    { stage: 'ENTREGA', narration: 'Seguí tu plan con calma y disciplina', visualIntent: 'solution_clarity' },
    { id: 't1', hook: 'Error fatal' },
    { niche: 'trading' }
  );
  const qHook = PP.buildStageVisualQueries(
    { stage: 'HOOK', narration: 'Así viven los traders disciplinados', visualIntent: 'attention_arrest' },
    { id: 't1', hook: 'Error fatal' },
    { niche: 'trading' }
  );

  assert.ok(qProb.length >= 4 && qEnt.length >= 4 && qHook.length >= 4);
  assert.notDeepEqual(qProb, qEnt);
  assert.notDeepEqual(qHook, qProb);
  for (const q of [...qProb, ...qEnt, ...qHook]) {
    assert.ok(q.split(/\s+/).length <= 4, `Query demasiado larga: "${q}"`);
  }
});
