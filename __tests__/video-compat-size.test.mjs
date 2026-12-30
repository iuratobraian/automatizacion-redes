import test from 'node:test';
import assert from 'node:assert/strict';
import { videoKbpsForSize } from '../video-compat.mjs';

test('videoKbpsForSize: 186 s entran en 95 MB con margen', () => {
  const max = 95 * 1024 * 1024;
  const kbps = videoKbpsForSize(max, 186);
  assert.ok(((kbps + 128) * 1000 / 8) * 186 < max);
  assert.ok(kbps > 3000);
});

test('videoKbpsForSize: duración rara no rompe y tiene topes', () => {
  assert.equal(videoKbpsForSize(95 * 1024 * 1024, 0), 8000);
  assert.equal(videoKbpsForSize(95 * 1024 * 1024, 100000), 600);
});
