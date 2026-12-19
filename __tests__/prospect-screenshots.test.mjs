import test from 'node:test';
import assert from 'node:assert/strict';
import { websiteToCapture, shotFile, SHOT_FILE_RE, captureProspectShots } from '../prospect-screenshots.mjs';
import { AI_HUNTERS, AI_RELAY_ORDER, assignmentFor } from '../prospect-search-plan.mjs';

test('websiteToCapture: solo webs propias o tiendas, con dominio público', () => {
  assert.equal(websiteToCapture('lupe.com.ar', 'landing'), 'https://lupe.com.ar/');
  assert.equal(websiteToCapture('https://tienda.lupe.com/x', 'store'), 'https://tienda.lupe.com/x');
  assert.equal(websiteToCapture('https://wa.me/549', 'whatsapp'), '');
  assert.equal(websiteToCapture('https://linktr.ee/lupe', 'linkhub'), '');
  assert.equal(websiteToCapture('http://localhost:3000', 'landing'), '');
  assert.equal(websiteToCapture('http://192.168.0.10', 'landing'), '');
  assert.equal(websiteToCapture('javascript:alert(1)', 'landing'), '');
  assert.equal(websiteToCapture('', 'landing'), '');
});

test('shotFile: nombres seguros, sin rutas', () => {
  assert.equal(shotFile('Lupe.Nails', 'ig'), 'lupe.nails-ig.jpg');
  assert.equal(shotFile('../etc/passwd', 'ig'), null);
  assert.equal(shotFile('lupe', 'pdf'), null);
  assert.ok(SHOT_FILE_RE.test('lupe_nails-web.jpg'));
  assert.ok(!SHOT_FILE_RE.test('../lupe-web.jpg'));
});

test('captureProspectShots no rompe sin página ni con usuario inválido', async () => {
  assert.deepEqual(await captureProspectShots(null, { username: 'lupe' }), {});
  assert.deepEqual(await captureProspectShots({}, { username: '../x' }), {});
});

test('ChatGPT y Gemini buscan prospectos con su propia porción y entran en el relevo', () => {
  assert.ok(AI_HUNTERS.chatgpt && AI_HUNTERS.gemini);
  for (const ia of AI_RELAY_ORDER) assert.ok(AI_HUNTERS[ia], ia);
  const d = new Date(2026, 11, 17);
  const porciones = Object.keys(AI_HUNTERS).map(ia => { const a = assignmentFor(ia, d); return `${a.niche}:${a.countries.join('+')}`; });
  assert.equal(new Set(porciones).size, porciones.length, `porciones repetidas: ${porciones.join(' | ')}`);
});
