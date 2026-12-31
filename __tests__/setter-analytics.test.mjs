import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSetterAnalytics } from '../setter-analytics.mjs';

const sample = {
  agencyProspects: [
    { username: 'a1', status: 'replied', messageVariant: 'A', contactedAt: '2026-12-01T10:00:00Z' },
    { username: 'a2', status: 'client', messageVariant: 'A', contactedAt: '2026-12-01T10:00:00Z' },
    { username: 'a3', status: 'contacted', messageVariant: 'A', contactedAt: '2026-12-01T10:00:00Z' },
    { username: 'b1', status: 'replied', messageVariant: 'B', contactedAt: '2026-12-01T10:00:00Z', followUpCount: 2, followUpSentAt: '2026-12-09T10:00:00Z' },
    { username: 'b2', status: 'contacted', messageVariant: 'B', contactedAt: '2026-12-01T10:00:00Z', followUpCount: 1, followUpSentAt: '2026-12-07T10:00:00Z' },
    { username: 'g1', status: 'contacted', messageVariant: 'GIFT', contactedAt: '2026-12-01T10:00:00Z', followUpCount: 2, repliedAt: '2026-12-11T10:00:00Z' }
  ]
};

test('byVariant agrupa A y B por separado con la misma forma que byApproach', () => {
  const a = computeSetterAnalytics(sample);
  const va = a.byVariant.find(v => v.key === 'A');
  const vb = a.byVariant.find(v => v.key === 'B');
  assert.equal(va.label, 'Versión A');
  assert.equal(va.sent, 3);
  assert.equal(va.replied, 2);
  assert.equal(va.clients, 1);
  assert.equal(va.replyRatePct, 66.7);
  assert.equal(va.closeRatePct, 33.3);
  assert.equal(vb.label, 'Versión B');
  assert.equal(vb.sent, 2);
  assert.equal(vb.replied, 1);
  assert.equal(vb.clients, 0);
  assert.equal(vb.replyRatePct, 50);
  for (const row of a.byVariant) {
    assert.deepEqual(Object.keys(row).sort(), Object.keys(a.byApproach[0]).sort());
  }
  assert.equal(a.byVariant.find(v => v.key === 'GIFT').replied, 1);
});

test('followUps cuenta primer, segundo y respuestas tras el segundo', () => {
  const a = computeSetterAnalytics(sample);
  assert.deepEqual(a.followUps, { first: 3, second: 2, repliedAfterSecond: 2 });
  assert.deepEqual(computeSetterAnalytics({}).followUps, { first: 0, second: 0, repliedAfterSecond: 0 });
});

test('sin messageVariant agrupa en sin dato', () => {
  const a = computeSetterAnalytics({ agencyProspects: [{ username: 'x', status: 'contacted', contactedAt: '2026-12-01T10:00:00Z' }] });
  assert.equal(a.byVariant[0].key, 'sin dato');
  assert.equal(a.byVariant[0].label, 'Sin dato');
});
