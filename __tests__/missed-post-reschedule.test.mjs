import test from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, isoAt, missedPostReason, rescheduleMissedPost, rescheduleSlotFor, isPermanentPublishError } from '../publishing-regimes.mjs';

const NOW = Date.parse('2026-12-10T23:30:00Z'); // 20:30 en Argentina
const LATER = Date.parse('2026-12-11T00:00:00Z'); // 21:00 en Argentina, mismo día
const today = dayKey(NOW); // 2026-12-10
const tomorrow = dayKey(NOW + 86_400_000);
const dayAfterTomorrow = dayKey(NOW + 2 * 86_400_000);
const threeDaysAgo = dayKey(NOW - 3 * 86_400_000);

function reel(overrides = {}) {
  return {
    id: 'p1',
    type: 'reel',
    status: 'scheduled',
    autoPublish: true,
    scheduledAt: isoAt(today, '19:30'),
    ...overrides
  };
}

const clientWith = (...posts) => ({ regime: 'leve', posts });

test('1. dentro de la gracia (1 h exacta) no se toca; pasada, se reprograma a mañana 19:30', () => {
  const enGracia = reel();
  assert.equal(missedPostReason(enGracia, { now: NOW }), null);

  const post = reel();
  const viejo = post.scheduledAt;
  const r = rescheduleMissedPost(clientWith(post), post, { now: LATER });
  assert.deepEqual(r, { reason: 'missed', from: viejo, to: isoAt(tomorrow, '19:30') });
  assert.equal(post.scheduledAt, isoAt(tomorrow, '19:30'));
  assert.equal(post.status, 'scheduled');
  assert.equal(post.autoRescheduleCount, 1);
  assert.equal(post.rescheduledFrom, viejo);
  assert.equal(post.publishAttemptCount, 0);
  assert.equal(post.autoLaunchedAt, null);
  assert.equal(post.publishState, null);
});

test('2. atrasado 3 días va al próximo día libre y no se cuenta a sí mismo', () => {
  const post = reel({ scheduledAt: isoAt(threeDaysAgo, '19:30') });
  const r = rescheduleMissedPost(clientWith(post), post, { now: NOW });
  assert.equal(r.reason, 'missed');
  assert.equal(post.scheduledAt, isoAt(tomorrow, '19:30'));

  const otro = { id: 'p2', type: 'reel', status: 'scheduled', autoPublish: true, scheduledAt: isoAt(tomorrow, '19:30') };
  const post2 = reel({ scheduledAt: isoAt(threeDaysAgo, '19:30') });
  const r2 = rescheduleMissedPost(clientWith(post2, otro), post2, { now: NOW });
  assert.equal(r2.reason, 'missed');
  assert.equal(post2.scheduledAt, isoAt(dayAfterTomorrow, '19:30'));

  // Si el propio post ocupa mañana, ese casillero no cuenta como ocupado por otro.
  const propio = reel({ scheduledAt: isoAt(tomorrow, '19:30') });
  assert.equal(rescheduleSlotFor(clientWith(propio), propio, { now: NOW }), isoAt(tomorrow, '19:30'));
});

test('3. lanzada hace 4 h sin terminar → interrupted; hace 1 h → null', () => {
  const cortada = reel({
    scheduledAt: new Date(NOW - 4 * 3600_000 - 60_000).toISOString(),
    autoLaunchedAt: new Date(NOW - 4 * 3600_000).toISOString(),
    publishState: 'running'
  });
  assert.equal(missedPostReason(cortada, { now: NOW }), 'interrupted');

  const enCurso = reel({
    scheduledAt: new Date(NOW - 3600_000 - 60_000).toISOString(),
    autoLaunchedAt: new Date(NOW - 3600_000).toISOString(),
    publishState: 'running'
  });
  assert.equal(missedPostReason(enCurso, { now: NOW }), null);
});

test('4. error con 3 intentos → failed y se reprograma; error permanente → null', () => {
  const fallida = reel({
    autoLaunchedAt: isoAt(today, '19:30'),
    publishState: 'error',
    publishAttemptCount: 3,
    lastPublishError: 'El bot terminó con código 1'
  });
  assert.equal(isPermanentPublishError(fallida.lastPublishError), false);
  assert.equal(missedPostReason(fallida, { now: NOW }), 'failed');
  const r = rescheduleMissedPost(clientWith(fallida), fallida, { now: NOW });
  assert.equal(r.reason, 'failed');
  assert.equal(fallida.scheduledAt, isoAt(tomorrow, '19:30'));
  assert.equal(fallida.status, 'scheduled');

  const permanente = reel({
    autoLaunchedAt: isoAt(today, '19:30'),
    publishState: 'error',
    publishAttemptCount: 3,
    lastPublishError: 'API oficial: (#10) Application does not have permission'
  });
  assert.equal(isPermanentPublishError(permanente.lastPublishError), true);
  assert.equal(missedPostReason(permanente, { now: NOW }), null);
  assert.equal(rescheduleMissedPost(clientWith(permanente), permanente, { now: NOW }), null);
});

test('5. reintento pendiente en el futuro → null; vencido hace 2 h → missed', () => {
  const pendiente = reel({
    scheduledAt: new Date(NOW - 3 * 3600_000).toISOString(),
    autoLaunchedAt: new Date(NOW - 3 * 3600_000).toISOString(),
    publishState: 'error',
    publishAttemptCount: 1,
    lastPublishError: 'El bot terminó con código 1',
    nextPublishRetryAt: new Date(NOW + 30 * 60_000).toISOString()
  });
  assert.equal(missedPostReason(pendiente, { now: NOW }), null);

  const vencido = reel({
    scheduledAt: new Date(NOW - 3 * 3600_000).toISOString(),
    autoLaunchedAt: new Date(NOW - 3 * 3600_000).toISOString(),
    publishState: 'error',
    publishAttemptCount: 1,
    lastPublishError: 'El bot terminó con código 1',
    nextPublishRetryAt: new Date(NOW - 2 * 3600_000).toISOString()
  });
  assert.equal(missedPostReason(vencido, { now: NOW }), 'missed');
});

test('6. tope de reprogramaciones, publicada, sin autoPublish o a futuro → null', () => {
  const variantes = [
    reel({ autoRescheduleCount: 3 }),
    reel({ status: 'published' }),
    reel({ autoPublish: false }),
    reel({ scheduledAt: isoAt(tomorrow, '19:30') })
  ];
  for (const post of variantes) {
    const antes = { ...post };
    assert.equal(missedPostReason(post, { now: LATER }), null);
    assert.equal(rescheduleMissedPost(clientWith(post), post, { now: LATER }), null);
    assert.deepEqual(post, antes);
  }
});

test('7. feed en régimen leve: solo atrasada no se toca; fallida se reintenta a NOW + 15 min', () => {
  const atrasada = reel({ type: 'feed' });
  const antes = { ...atrasada };
  assert.equal(missedPostReason(atrasada, { now: LATER }), 'missed');
  assert.equal(rescheduleMissedPost(clientWith(atrasada), atrasada, { now: LATER }), null);
  assert.deepEqual(atrasada, antes);

  const fallida = reel({
    type: 'feed',
    autoLaunchedAt: isoAt(today, '19:30'),
    publishState: 'error',
    publishAttemptCount: 3,
    lastPublishError: 'El bot terminó con código 1'
  });
  const r = rescheduleMissedPost(clientWith(fallida), fallida, { now: NOW });
  assert.equal(r.reason, 'failed');
  assert.equal(r.to, new Date(NOW + 15 * 60_000).toISOString());
  assert.equal(fallida.scheduledAt, r.to);
  assert.equal(fallida.status, 'scheduled');
});

test('8. lastPublishError pasa a lastRescheduleError y queda vacío', () => {
  const post = reel({
    autoLaunchedAt: isoAt(today, '19:30'),
    publishState: 'error',
    publishAttemptCount: 3,
    lastPublishError: 'El bot terminó con código 1'
  });
  const r = rescheduleMissedPost(clientWith(post), post, { now: NOW });
  assert.ok(r);
  assert.equal(post.lastRescheduleError, 'El bot terminó con código 1');
  assert.equal(post.lastPublishError, '');
});
