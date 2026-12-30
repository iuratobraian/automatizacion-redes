import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyProspectStatus, buildAgenda, computeProspectStats, nextStep } from '../prospect-pipeline.mjs';

const now = new Date('2026-06-17T15:00:00');
const ago = d => new Date(now - d * 86400000).toISOString();
const gift = { reels: [{ file: 'a.mp4' }] };

test('cada etapa guarda su fecha y volver atrás la borra', () => {
  const p = { status: 'new' };
  applyProspectStatus(p, 'replied', now);
  assert.equal(p.repliedAt, now.toISOString());
  assert.equal(p.manualContactAt, now.toISOString());
  assert.equal(p.contactedAt, undefined); // no descuenta del tope diario de la ronda
  applyProspectStatus(p, 'client', now);
  assert.ok(p.clientAt);
  applyProspectStatus(p, 'contacted', now);
  assert.equal(p.repliedAt, undefined);
  assert.equal(p.clientAt, undefined);
  assert.equal(applyProspectStatus(p, 'cualquiera', now), false);
  assert.equal(p.status, 'contacted');
});

test('el próximo paso sigue la charla', () => {
  assert.equal(nextStep({ status: 'new' }, now), 'prepare');
  assert.equal(nextStep({ status: 'new', gift }, now), 'write');
  assert.equal(nextStep({ status: 'contacted', contactedAt: ago(1) }, now), '');
  assert.equal(nextStep({ status: 'contacted', contactedAt: ago(4) }, now), 'follow');
  assert.equal(nextStep({ status: 'replied' }, now), 'answer');
  assert.equal(nextStep({ status: 'replied', gift }, now), 'deliver');
  assert.equal(nextStep({ status: 'replied', gift, giftDeliveredAt: ago(1) }, now), '');
  assert.equal(nextStep({ status: 'replied', gift, giftDeliveredAt: ago(3) }, now), 'propose');
  assert.equal(nextStep({ status: 'client', gift }, now), '');
});

test('la agenda ordena por urgencia y puntaje', () => {
  const a = buildAgenda([
    { username: 'frio', status: 'new', score: 20 }, { username: 'b', status: 'new', score: 80 }, { username: 'a', status: 'new', score: 95 },
    { username: 'r', status: 'replied', gift }
  ], { now, minScore: 70 });
  assert.deepEqual(a.map(g => g.id), ['deliver', 'prepare']);
  assert.deepEqual(a[1].usernames, ['a', 'b']);
});

test('los descartados después de escribirles cuentan como contactados', () => {
  const s = computeProspectStats([
    { status: 'new' },
    { status: 'discarded' },
    { status: 'discarded', contactedAt: ago(2) },
    { status: 'discarded', contactedAt: ago(2), repliedAt: ago(1) },
    { status: 'replied', contactedAt: ago(2), repliedAt: ago(1.5), contactedWithGift: true },
    { status: 'client', manualContactAt: ago(9), repliedAt: ago(8), clientAt: ago(1), channel: 'whatsapp', country: 'BR' }
  ], { now });
  assert.equal(s.total.sent, 4);
  assert.equal(s.total.replied, 3);
  assert.equal(s.total.clients, 1);
  assert.equal(s.total.replyPct, 75);
  assert.equal(s.total.enough, false);
  assert.equal(s.funnel[0].n, 6);
  assert.equal(s.byWeek.length, 8);
  assert.deepEqual(s.byWeek.slice(-2).map(w => w.sent), [1, 3]);
  assert.equal(s.gift[0].sent, 1);
  assert.equal(s.byChannel.find(r => r.key === 'whatsapp').sent, 1);
  assert.equal(s.medianReplyHours, 24);
});

test('sin prospectos no divide por cero', () => {
  const s = computeProspectStats([], { now });
  assert.equal(s.total.replyPct, 0);
  assert.equal(s.medianReplyHours, null);
});
