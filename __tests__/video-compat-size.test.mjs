import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { videoKbpsForSize, publishMaxBytes, ensurePublishableVideo, MAX_PUBLISH_BYTES, MAX_SMALL_PUBLISH_BYTES } from '../video-compat.mjs';
import { uploadTimeoutMs } from '../public-drive-upload.mjs';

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

test('por Drive los videos largos mantienen calidad; las historias siguen con el tope chico', () => {
  assert.equal(videoKbpsForSize(publishMaxBytes('reel'), 180), 8000);
  assert.ok(videoKbpsForSize(publishMaxBytes('reel'), 300) > 6000);
  assert.equal(publishMaxBytes('story'), MAX_SMALL_PUBLISH_BYTES);
  assert.equal(publishMaxBytes('reel', { viaCloud: true }), MAX_SMALL_PUBLISH_BYTES);
  assert.ok(uploadTimeoutMs(MAX_PUBLISH_BYTES) > 20 * 60_000);
  assert.equal(uploadTimeoutMs(1000), 10 * 60_000);
});

test('la copia chica y la de buena calidad son archivos distintos, y un MP4 compatible no se toca', async (t) => {
  const has = bin => { try { execFileSync(bin, ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } };
  if (!has('ffmpeg') || !has('ffprobe')) return t.skip('sin ffmpeg');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-pub-'));
  try {
    const src = path.join(dir, 'reel.webm');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=180x320:r=30:d=1', '-c:v', 'libvpx-vp9', '-deadline', 'realtime', src]);
    const small = await ensurePublishableVideo(src);
    const big = await ensurePublishableVideo(src, { maxBytes: MAX_PUBLISH_BYTES });
    assert.equal(path.basename(small.path), 'reel_ig.mp4');
    assert.equal(path.basename(big.path), 'reel_ighd.mp4');
    assert.deepEqual(await ensurePublishableVideo(big.path, { maxBytes: MAX_PUBLISH_BYTES }), { path: big.path, converted: false });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
