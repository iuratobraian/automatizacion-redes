import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidLanUrl, mergePcLan, peerLanUrl } from '../peer-media.mjs';

const NOW = Date.parse('2026-12-30T00:10:00Z');

test('solo acepta direcciones de la red de la casa', () => {
  assert.ok(isValidLanUrl('http://192.168.0.7:5680'));
  assert.ok(isValidLanUrl('http://10.0.0.4:5680'));
  assert.ok(!isValidLanUrl('http://8.8.8.8:5680'));
  assert.ok(!isValidLanUrl('https://192.168.0.7:5680'));
  assert.ok(!isValidLanUrl('http://192.168.0.7:5680/x'));
});

test('mergePcLan se queda con la anotación más nueva de cada PC', () => {
  const a = { principal: { url: 'http://192.168.0.7:5680', at: '2026-12-30T00:05:00Z' }, segunda: { url: 'http://192.168.0.9:5680', at: '2026-12-30T00:01:00Z' } };
  const b = { principal: { url: 'http://192.168.0.8:5680', at: '2026-12-30T00:02:00Z' }, segunda: { url: 'http://192.168.0.10:5680', at: '2026-12-30T00:06:00Z' } };
  assert.deepEqual(mergePcLan(a, b), { principal: a.principal, segunda: b.segunda });
  assert.equal(mergePcLan(undefined, { principal: { url: 'http://1.2.3.4:80', at: 'x' } }), undefined);
});

test('peerLanUrl devuelve la otra PC solo si dio señales hace poco', () => {
  const db = {
    pcLan: { segunda: { url: 'http://192.168.0.9:5680', at: '2026-12-30T00:09:00Z' } },
    pcFleet: { status: { segunda: { lastSeenAt: '2026-12-30T00:09:00Z' } } }
  };
  assert.equal(peerLanUrl(db, 'principal', NOW), 'http://192.168.0.9:5680');
  assert.equal(peerLanUrl(db, 'segunda', NOW), '');
  assert.equal(peerLanUrl(db, 'principal', NOW + 60 * 60_000), '');
});
