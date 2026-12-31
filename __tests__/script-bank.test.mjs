import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCarouselScript, parseBankAnswer, addToBank, takeCarouselPlan, bankAvailable, needsRefill,
  buildCarouselBankPrompt, fitSlides, setRefillTrigger, BANK_MIN
} from '../script-bank.mjs';

const memDb = (db) => (fn) => fn(db);
const slide = (h, i) => ({ kicker: 'Riesgo', headline: h, highlightWord: 'stop', subtext: `Texto concreto número ${i} sobre gestión de riesgo.`, textPosition: 'bottom' });
const script = (title) => ({
  title,
  archetype: 'contrast_80_20',
  accentColor: '#c6e832',
  slides: [slide('Tu stop está mal puesto', 1), slide('Mirá el promedio del rango', 2), slide('Ajustalo al cierre diario', 3), slide('¿Dónde lo ponés vos?', 4)],
  caption: 'Mover el stop por miedo es la forma más rápida de perder lo que ganaste.\n¿Te pasó alguna vez?',
  cta: 'Guardalo para tu próxima operación',
  hashtags: ['#trading', '#riesgo', 'sinNumeral', '#forex']
});

test('normalizeCarouselScript acepta un guion completo y limpia hashtags y color', () => {
  const out = normalizeCarouselScript(script('El stop que te saca'));
  assert.equal(out.slides.length, 4);
  assert.equal(out.accentColor, '#C6E832');
  assert.deepEqual(out.hashtags, ['#trading', '#riesgo', '#forex']);
  assert.equal(out.slides[0].kicker, 'RIESGO');
});

test('normalizeCarouselScript rechaza relleno e incompletos', () => {
  assert.equal(normalizeCarouselScript({ ...script('Carrusel local') }), null);
  const filler = script('Errores comunes');
  filler.slides[1] = { headline: 'Punto 2', subtext: 'x' };
  assert.equal(normalizeCarouselScript(filler), null);
  assert.equal(normalizeCarouselScript({ ...script('Corto'), slides: script('x').slides.slice(0, 2) }), null);
  assert.equal(normalizeCarouselScript({ ...script('Sin texto'), caption: 'corto' }), null);
});

test('parseBankAnswer lee el JSON con o sin bloque de código y rescata respuestas cortadas', () => {
  const arr = [script('Uno'), script('Dos')];
  assert.equal(parseBankAnswer('```json\n' + JSON.stringify(arr) + '\n```').length, 2);
  assert.equal(parseBankAnswer('Acá van:\n' + JSON.stringify(arr) + '\nListo').length, 2);
  const cut = JSON.stringify([script('Uno'), script('Dos'), script('Tres')]);
  const truncated = cut.slice(0, cut.indexOf('"title":"Tres"') + 30);
  const rescued = parseBankAnswer(truncated);
  assert.deepEqual(rescued.map(x => x.title), ['Uno', 'Dos']);
  assert.deepEqual(parseBankAnswer('no hay nada'), []);
});

test('addToBank no repite títulos del banco ni de publicaciones, y borra lo usado hace más de 7 días', () => {
  const db = {
    clients: [{ id: 'c1', niche: 'trading', posts: [{ type: 'carousel', title: 'Ya publicado' }] }],
    scriptBank: [{ id: 'old', niche: 'trading', format: 'carousel', title: 'Viejo', usedAt: '2026-12-01T00:00:00Z' }]
  };
  const items = ['Nuevo A', 'nuevo a', 'Ya publicado', 'Nuevo B'].map(t => normalizeCarouselScript(script(t)));
  const n = addToBank('trading', items, { now: '2026-12-31T00:00:00Z', update: memDb(db) });
  assert.equal(n, 2);
  assert.deepEqual(db.scriptBank.map(x => x.title), ['Nuevo A', 'Nuevo B']);
  assert.ok(db.scriptBank.every(x => x.id.startsWith('scr_') && x.niche === 'trading'));
});

test('takeCarouselPlan marca usado, cada PC toma de una punta y pide recarga si queda poco', () => {
  const db = { clients: [{ id: 'c1', niche: 'trading' }], scriptBank: [] };
  addToBank('trading', ['A', 'B', 'C'].map(t => normalizeCarouselScript(script(t))), { update: memDb(db) });
  const asked = [];
  setRefillTrigger((niche) => asked.push(niche));
  const first = takeCarouselPlan({ id: 'c1', niche: 'trading' }, { slides: 4, update: memDb(db) });
  const last = takeCarouselPlan({ id: 'c2', niche: 'trading' }, { slides: 3, pick: 'last', update: memDb(db) });
  setRefillTrigger(null);
  assert.equal(first.title, 'A');
  assert.equal(first.engine, 'banco/chatgpt');
  assert.equal(last.title, 'C');
  assert.equal(last.slides.length, 3);
  assert.equal(last.slides[2].headline, '¿Dónde lo ponés vos?'); // el cierre queda
  assert.equal(bankAvailable(db, 'trading').length, 1);
  assert.ok(needsRefill(db, 'trading'));
  assert.ok(BANK_MIN > 1 && asked.length === 2 && asked[0] === 'trading');
  assert.equal(takeCarouselPlan({ id: 'c1', niche: 'marketing digital' }, { update: memDb(db) }), null);
});

test('fitSlides conserva portada y cierre', () => {
  const s = [1, 2, 3, 4, 5].map(i => ({ headline: `h${i}`, index: i }));
  assert.deepEqual(fitSlides(s, 3).map(x => x.headline), ['h1', 'h2', 'h5']);
  assert.equal(fitSlides(s, 6).length, 5);
});

test('buildCarouselBankPrompt pide JSON del nicho sin marcas y evita temas conocidos', () => {
  const db = { clients: [{ id: 'c1', businessName: 'MarcaX', niche: 'trading de futuros', targetAudience: 'traders novatos' }] };
  const p1 = buildCarouselBankPrompt(db, 'trading', { count: 25, part: 1, parts: 4, avoid: ['Tema viejo'] });
  assert.match(p1, /trading de futuros/);
  assert.match(p1, /traders novatos/);
  assert.match(p1, /NO nombres marcas/);
  assert.match(p1, /Tema viejo/);
  assert.doesNotMatch(p1, /MarcaX/);
  const p2 = buildCarouselBankPrompt(db, 'trading', { count: 25, part: 2, parts: 4 });
  assert.match(p2, /parte 2 de 4/);
  assert.match(p2, /arreglo JSON de 25/);
});
