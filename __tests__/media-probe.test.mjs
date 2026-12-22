// Prueba I (reproducción y exportación): la validación final detecta negros, falta de audio y tamaño incorrecto
// sobre archivos reales generados con ffmpeg.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { probeMedia } from '../fabrica de reels/media-probe.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const FF = path.join(here, '..', 'fabrica de reels', 'node_modules', 'ffmpeg-static', 'ffmpeg');
const skip = !existsSync(FF) && 'ffmpeg-static no está instalado';
const dir = mkdtempSync(path.join(os.tmpdir(), 'probe-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

const make = (name, args) => { const out = path.join(dir, name); execFileSync(FF, ['-loglevel', 'error', '-y', ...args, out]); return out; };
const tone = ['-f', 'lavfi', '-i', 'sine=frequency=330:duration=4:sample_rate=32000'];

test('video correcto con audio: ok', { skip }, async () => {
  const f = make('ok.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=540x960:d=4:r=30', ...tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']);
  const p = await probeMedia(f, { ffmpeg: FF, expect: { width: 540, height: 960, minSeconds: 4, needsAudio: true } });
  assert.equal(p.ok, true, JSON.stringify(p.critical));
  assert.equal(p.hasAudio, true);
  assert.ok(Math.abs(p.duration - 4) < 0.15);
});

test('pantalla negra en el medio y sin audio: crítico', { skip }, async () => {
  const f = make('negro.mp4', ['-f', 'lavfi', '-i', "testsrc2=s=540x960:d=6:r=30,drawbox=c=black:t=fill:enable='between(t,2,4)'", '-c:v', 'libx264', '-pix_fmt', 'yuv420p']);
  const p = await probeMedia(f, { ffmpeg: FF, expect: { needsAudio: true } });
  assert.equal(p.ok, false);
  assert.ok(p.critical.some(x => /negra/.test(x)), JSON.stringify(p.critical));
  assert.ok(p.critical.some(x => /audio/.test(x)));
});

test('tamaño distinto del pedido: crítico', { skip }, async () => {
  const f = make('chico.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=360x640:d=2:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p']);
  const p = await probeMedia(f, { ffmpeg: FF, expect: { width: 1080, height: 1920 } });
  assert.ok(p.critical.some(x => /1080×1920/.test(x)));
});
