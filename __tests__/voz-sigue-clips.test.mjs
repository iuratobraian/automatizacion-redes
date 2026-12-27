import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const TL = require('../fabrica de reels/audio-timeline.js');

// Reel «avatar + asistente»: avatar 2 s → apoyo A 3 s → apoyo B 3 s → avatar 2 s → apoyo C 3 s
const AV1 = { id: 'av1' }; const A = { id: 'A' }; const B = { id: 'B' }; const AV2 = { id: 'av2' }; const C = { id: 'C' };
const L = (...rows) => rows.map(([key, dur, extra = {}]) => ({ key, dur, avatar: key === AV1 || key === AV2, cap: 0, ...extra }));
const base = L([AV1, 2], [A, 3], [B, 3], [AV2, 2], [C, 3]);
const ends = clips => clips.map(c => [c.start, c.start + c.dur]);
const overlapsAvatar = (clips, layout) => {
  let t = 0; const wins = [];
  for (const e of layout) { if (e.avatar) wins.push([t, t + e.dur]); t += e.dur; }
  return ends(clips).some(([a, b]) => wins.some(([x, y]) => a < y - 0.01 && b > x + 0.01));
};

test('mapTime: lo que estaba sobre un clip se mueve con él; lo de un clip borrado va al siguiente', () => {
  const shorter = L([AV1, 2], [A, 1], [B, 3], [AV2, 2], [C, 3]);
  assert.equal(TL.mapTime(base, shorter, 9), 7);          // dentro del 2.º avatar: 2 s antes
  assert.equal(TL.mapTime(base, shorter, 2.5), 2.5);      // dentro de A, antes del recorte
  const noB = L([AV1, 2], [A, 3], [AV2, 2], [C, 3]);
  assert.equal(TL.mapTime(base, noB, 6), 5);              // estaba en B (borrado) → arranque del avatar 2
  assert.equal(TL.mapTime(base, noB, 14), 11);            // después del final
});

test('mapTime: recortar el principio de un clip corre su contenido', () => {
  const trimmed = L([AV1, 2], [A, 2, { trimStart: 1, factor: 1 }], [B, 3], [AV2, 2], [C, 3]);
  const before = L([AV1, 2], [A, 3, { trimStart: 0, factor: 1 }], [B, 3], [AV2, 2], [C, 3]);
  assert.equal(TL.mapTime(before, trimmed, 4), 3);
});

test('followLayout: achicar un apoyo bajo la voz estira el apoyo de antes del avatar y nunca lo pisa', () => {
  const voice = [{ id: 'v1', start: 2.15, srcIn: 0, dur: 5.6 }, { id: 'v2', start: 10.15, srcIn: 6, dur: 2.5 }];
  const now = L([AV1, 2], [A, 3, { cap: 4 }], [B, 1, { cap: 4 }], [AV2, 2], [C, 3, { cap: 4 }]);
  const res = TL.followLayout(base, now, voice, 20);
  const grown = now.map((e, k) => ({ ...e, dur: e.dur + res.grow[k] }));
  assert.equal(overlapsAvatar(res.clips, grown), false);
  assert.ok(res.grow[2] > 1.5, 'estira el apoyo B');
  assert.equal(res.short, 0);
  // La segunda voz se corre junto con el avatar 2 y su apoyo
  assert.ok(Math.abs(res.clips[1].start - (10.15 - 2 + res.grow[2])) < 0.02);
});

test('followLayout: borrar un apoyo sin lugar para estirar → la voz pasa a después del avatar', () => {
  const voice = [{ id: 'v1', start: 5.15, srcIn: 0, dur: 2.5 }];
  const now = L([AV1, 2], [A, 3], [AV2, 2], [C, 3]);
  const res = TL.followLayout(base, now, voice, 20);
  assert.equal(overlapsAvatar(res.clips, now), false);
  assert.ok(res.clips[0].start >= 7.1, "arranca después del avatar 2 (termina en 7 s)");
});

test('followLayout: si sobra lugar no se estira nada', () => {
  const voice = [{ id: 'v1', start: 2.15, srcIn: 0, dur: 3 }];
  const now = L([AV1, 2], [A, 3, { cap: 4 }], [B, 2, { cap: 4 }], [AV2, 2], [C, 3]);
  const res = TL.followLayout(base, now, voice, 20);
  assert.deepEqual(res.grow, [0, 0, 0, 0, 0]);
  assert.equal(res.clips[0].start, 2.15);
});

test('sharedKeys: un reel rearmado entero no cuenta como edición', () => {
  assert.equal(TL.sharedKeys(base, L([{ id: 'x' }, 2])), 0);
  assert.equal(TL.sharedKeys(base, L([AV1, 2], [C, 3])), 2);
});
