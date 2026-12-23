import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseSilences, phraseSegmentsFromSilences, splitAvatarVideo } from '../avatar-split.mjs';

test('parseSilences lee inicio y fin de cada silencio', () => {
  const err = '[silencedetect @ 0x1] silence_start: 2.9\n[silencedetect @ 0x1] silence_end: 3.4 | silence_duration: 0.5\n' +
    '[silencedetect @ 0x1] silence_start: 6.2\n[silencedetect @ 0x1] silence_end: 6.9 | silence_duration: 0.7\n';
  assert.deepEqual(parseSilences(err), [{ start: 2.9, end: 3.4 }, { start: 6.2, end: 6.9 }]);
});

test('corta en las 2 pausas más largas y recorta silencio de punta', () => {
  const sil = [{ start: 0, end: 0.3 }, { start: 1.5, end: 1.6 }, { start: 3, end: 3.6 }, { start: 6.4, end: 7.1 }, { start: 9.6, end: 10 }];
  const segs = phraseSegmentsFromSilences(sil, 10, { phrases: 3 });
  assert.equal(segs.length, 3);
  assert.deepEqual(segs.map(s => s.start), [0.2, 3.5, 7]);
  assert.deepEqual(segs.map(s => s.end), [3.1, 6.5, 9.7]);
});

test('sin pausas suficientes devuelve null (se guarda el video entero)', () => {
  assert.equal(phraseSegmentsFromSilences([{ start: 4, end: 4.5 }], 10, { phrases: 3 }), null);
  assert.equal(phraseSegmentsFromSilences([], 10), null);
});

test('splitAvatarVideo saca un clip por frase de un video real', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'avsplit-'));
  const src = path.join(dir, 'avatar-x.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=180x320:d=10:r=15',
    '-f', 'lavfi', '-i', "aevalsrc='if(lt(mod(t\\,3.33)\\,2.7)\\,0.4*sin(2*PI*300*t)\\,0)':d=10",
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', src]);
  const parts = await splitAvatarVideo(src, ['uno', 'dos', 'tres']);
  assert.equal(parts.length, 3);
  assert.deepEqual(parts.map(p => p.phrase), ['uno', 'dos', 'tres']);
  for (const p of parts) assert.ok(fs.statSync(p.file).size > 0);
  fs.rmSync(dir, { recursive: true, force: true });
});
