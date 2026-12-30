import test from 'node:test';
import assert from 'node:assert/strict';
import { contentGapsFor, rankByGap, gapsSummary } from '../karen-agency-vercel/api/_shared/content-gaps.mjs';

const NOW = Date.parse('2027-01-10T15:00:00-03:00');
const TODAY = '2027-01-10';
const PLAN = { postsPerMonth: 60, reelsPerMonth: 60, storiesPerDay: 8 };
const iso = (day, hhmm = '12:00') => `${day}T${hhmm}:00-03:00`;
let seq = 0;
const post = (type, status = 'scheduled', scheduledAt = iso(TODAY)) => ({ id: `p${++seq}`, type, status, scheduledAt });
const many = (n, type, status = 'scheduled') => Array.from({ length: n }, () => post(type, status));
const client = (posts = [], extra = {}) => ({ id: `c${++seq}`, businessName: `Cuenta ${seq}`, status: 'active', plan: PLAN, posts, ...extra });

test('cuenta solo lo que todavía no salió: programado, por publicar y esperando aprobación', () => {
  const c = client([
    post('reel', 'scheduled'),
    post('reel', 'pending_publish'),
    post('reel', 'pending_approval'),
  ]);
  const g = contentGapsFor(c, { now: NOW });
  assert.equal(g.reel.have, 3);
});

test('no cuenta lo publicado ni lo descartado', () => {
  const c = client([
    post('reel', 'published'),
    post('reel', 'discarded'),
    post('feed', 'published'),
    post('story', 'discarded'),
  ]);
  const g = contentGapsFor(c, { now: NOW });
  assert.equal(g.reel.have, 0);
  assert.equal(g.feed.have, 0);
  assert.equal(g.story.have, 0);
});

test('ignora lo programado con día anterior a hoy, pero cuenta lo de hoy', () => {
  const c = client([
    post('reel', 'scheduled', iso('2027-01-09', '23:00')),
    post('reel', 'pending_publish', iso('2027-01-08', '10:00')),
    post('reel', 'scheduled', iso(TODAY, '00:30')),
  ]);
  const g = contentGapsFor(c, { now: NOW });
  assert.equal(g.reel.have, 1);
});

test('carrusel cuenta como feed, historia como historias y reel como reel', () => {
  const c = client([post('carousel'), post('story'), post('reel'), post('feed'), post('historia')]);
  const g = contentGapsFor(c, { now: NOW });
  assert.equal(g.feed.have, 2);
  assert.equal(g.story.have, 2);
  assert.equal(g.reel.have, 1);
});

test('necesidad para 30 días: 60 reels, 60 de feed y 240 historias con este plan', () => {
  const g = contentGapsFor(client([]), { now: NOW });
  assert.equal(g.reel.perDay, 2);
  assert.equal(g.reel.need, 60);
  assert.equal(g.feed.need, 60);
  assert.equal(g.story.need, 240);
  assert.equal(g.reel.missing, 60);
  assert.equal(g.story.missing, 240);
});

test('el faltante nunca es negativo y los días son piezas divididas por el ritmo diario', () => {
  const sobra = contentGapsFor(client(many(70, 'reel')), { now: NOW });
  assert.equal(sobra.reel.missing, 0);
  assert.equal(sobra.reel.days, 35);

  const poco = contentGapsFor(client([...many(5, 'reel'), ...many(7, 'story')]), { now: NOW });
  assert.equal(poco.reel.have, 5);
  assert.equal(poco.reel.days, 2); // 5 reels a 2 por día
  assert.equal(poco.reel.missing, 55);
  assert.equal(poco.story.days, 0); // 7 historias a 8 por día
  assert.equal(poco.story.missing, 233);
});

test('rankByGap deja afuera archivadas, pausadas y con banco lleno, y ordena por días y luego faltante', () => {
  const archivada = client(many(0, 'reel'), { archived: true });
  const pausada = client(many(0, 'reel'), { status: 'paused' });
  const llena = client(many(60, 'reel'));
  const cinco = client(many(5, 'reel')); // 2 días, faltan 55
  const cuatro = client(many(4, 'reel')); // 2 días, faltan 56
  const diez = client(many(10, 'reel')); // 5 días, faltan 50

  const orden = rankByGap([archivada, pausada, llena, diez, cinco, cuatro], 'reel', { now: NOW });
  assert.deepEqual(orden, [cuatro, cinco, diez]);
});

test('gapsSummary dice que el banco está completo cuando no falta nada', () => {
  const completa = client([...many(60, 'reel'), ...many(60, 'carousel'), ...many(240, 'story')]);
  const [res] = gapsSummary([completa], { now: NOW });
  assert.equal(res.missingTotal, 0);
  assert.equal(res.resumen, 'banco de 30 días completo');
});

test('gapsSummary dice lo que falta cuando el banco no está completo', () => {
  const [res] = gapsSummary([client([])], { now: NOW });
  assert.ok(res.resumen.includes('faltan'));
  assert.ok(res.resumen.includes('60 reels'));
  assert.ok(res.resumen.includes('240 historias'));
});

test('gapsSummary ordena a la cuenta más atrasada primero y excluye las inactivas', () => {
  const atrasada = client([]);
  const mitad = client(many(30, 'reel').concat(many(30, 'carousel')));
  const completa = client([...many(60, 'reel'), ...many(60, 'carousel'), ...many(240, 'story')]);
  const inactiva = client([], { status: 'cancelled' });

  const orden = gapsSummary([completa, mitad, inactiva, atrasada], { now: NOW }).map(r => r.clientId);
  assert.deepEqual(orden, [atrasada.id, mitad.id, completa.id]);
});
