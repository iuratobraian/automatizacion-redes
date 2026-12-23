import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(__dirname, '..', 'fabrica de reels', 'avatar-autopilot.js'), 'utf8');

function loadAutopilot() {
  const sandbox = { module: { exports: {} }, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return sandbox.module.exports;
}

const { findPhraseSegments, buildInterleavedClips, isAvatarVideo } = loadAutopilot();

const SR = 16000;

// blocks: [{ dur, voice }] en segundos; la voz es un seno de 220 Hz con amplitud 0.5
function makeAudio(blocks) {
  const total = blocks.reduce((n, b) => n + Math.round(b.dur * SR), 0);
  const samples = new Float32Array(total);
  let off = 0;
  for (const b of blocks) {
    const len = Math.round(b.dur * SR);
    if (b.voice) {
      for (let i = 0; i < len; i++) samples[off + i] = 0.5 * Math.sin(2 * Math.PI * 220 * ((off + i) / SR));
    }
    off += len;
  }
  return samples;
}

test('findPhraseSegments corta en las pausas entre frases', () => {
  const voices = [[0.3, 2.9], [3.6, 6.2], [6.9, 9.5]];
  const samples = makeAudio([
    { dur: 0.3, voice: false },
    { dur: 2.6, voice: true }, { dur: 0.7, voice: false },
    { dur: 2.6, voice: true }, { dur: 0.7, voice: false },
    { dur: 2.6, voice: true },
    { dur: 0.3, voice: false }
  ]);
  const segs = findPhraseSegments(samples, SR);
  assert.equal(segs.length, 3);
  const pauseCenters = [3.25, 6.55];
  segs.forEach((seg, i) => {
    assert.ok(seg.start <= voices[i][0] + 0.15, `tramo ${i} empieza ${seg.start}, voz en ${voices[i][0]}`);
    assert.ok(seg.end >= voices[i][1] - 0.15, `tramo ${i} termina ${seg.end}, voz en ${voices[i][1]}`);
    for (const c of pauseCenters) {
      assert.ok(!(seg.start < c && seg.end > c), `tramo ${i} cruza el centro de pausa ${c}`);
    }
    if (i > 0) assert.ok(seg.start >= segs[i - 1].start, 'orden creciente');
  });
});

test('findPhraseSegments sin pausas devuelve 3 tramos contiguos que cubren la voz', () => {
  const samples = makeAudio([{ dur: 9, voice: true }]);
  const segs = findPhraseSegments(samples, SR);
  assert.equal(segs.length, 3);
  assert.ok(Math.abs(segs[0].end - segs[1].start) < 0.05, 'contiguos 1-2');
  assert.ok(Math.abs(segs[1].end - segs[2].start) < 0.05, 'contiguos 2-3');
  assert.ok(segs[0].start <= 0.15, 'cubre el inicio');
  assert.ok(segs[2].end >= 8.85, 'cubre el fin');
});

test('findPhraseSegments con todo en silencio devuelve 3 tercios iguales', () => {
  const samples = makeAudio([{ dur: 9, voice: false }]);
  const segs = findPhraseSegments(samples, SR);
  // Campo por campo: los objetos vienen del contexto vm y deepEqual cruzaría realms
  assert.equal(segs.length, 3);
  [[0, 3], [3, 6], [6, 9]].forEach(([a, b], i) => {
    assert.equal(segs[i].start, a);
    assert.equal(segs[i].end, b);
  });
});

test('buildInterleavedClips intercala avatar y apoyo, y el video de apoyo avanza', () => {
  const avatarSegs = [
    { mediaIndex: 0, start: 0, end: 2.6 },
    { mediaIndex: 0, start: 3.3, end: 5.9 },
    { mediaIndex: 0, start: 6.6, end: 9.2 }
  ];
  const clips = buildInterleavedClips({
    avatarSegs,
    fillers: [{ type: 'video', mediaIndex: 1, duration: 6 }, { type: 'image', mediaIndex: 0 }]
  });
  assert.equal(clips.length, 6);
  avatarSegs.forEach((seg, i) => {
    const clip = clips[i * 2];
    assert.equal(clip.avatar, true);
    assert.equal(clip.mediaIndex, 0);
    assert.equal(clip.trimStart, seg.start);
    assert.equal(clip.trimEnd, seg.end);
  });
  assert.equal(clips[1].type, 'video');
  assert.equal(clips[1].mediaIndex, 1);
  assert.equal(clips[1].muted, true);
  assert.equal(clips[3].type, 'image');
  assert.equal(clips[3].mediaIndex, 0);
  assert.equal(clips[5].type, 'video');
  assert.equal(clips[5].mediaIndex, 1);
  assert.equal(clips[5].muted, true);
  assert.ok(clips[5].trimStart >= clips[1].trimEnd, 'la segunda vez el apoyo no vuelve a 0');
});

test('buildInterleavedClips sin apoyos deja solo los clips de avatar', () => {
  const clips = buildInterleavedClips({
    avatarSegs: [
      { mediaIndex: 0, start: 0, end: 2.6 },
      { mediaIndex: 0, start: 3.3, end: 5.9 },
      { mediaIndex: 0, start: 6.6, end: 9.2 }
    ],
    fillers: []
  });
  assert.equal(clips.length, 3);
  assert.ok(clips.every(c => c.avatar === true));
});

test('isAvatarVideo reconoce avatar-* e isAvatar, y nada más', () => {
  assert.equal(isAvatarVideo({ name: 'avatar-hola-abc.mp4' }), true);
  assert.equal(isAvatarVideo({ isAvatar: true }), true);
  assert.equal(isAvatarVideo({ name: 'pixabay-123.mp4' }), false);
  assert.equal(isAvatarVideo({ name: 'navatarx.mp4' }), false);
});

test('clon digital: 3 frases de videos distintos, sin repetir frase, menos usadas primero', () => {
  const mk = (src, i, phrase) => ({ url: `${src}-${i}`, avatarSourceId: src, avatarPhraseIndex: i, avatarPhrase: phrase });
  const items = [
    mk('A', 0, '¿Sabías que el 90% pierde por esto?'), mk('A', 1, 'Dejá de operar así'), mk('A', 2, 'El error silencioso'),
    mk('B', 0, '¿Sabías que el 90% pierde por esto?'), mk('B', 1, 'Dejá de operar así'), mk('B', 2, 'El error silencioso'),
    mk('C', 0, 'Nadie te explica esto'), mk('C', 1, 'Mirá esto antes'), mk('C', 2, '3 segundos para cambiar')
  ];
  const AA = loadAutopilot();
  const picked = AA.pickAvatarPhraseClips(items, { rnd: () => 0.5 });
  assert.equal(picked.length, 3);
  assert.equal(new Set(picked.map(x => x.avatarSourceId)).size, 3, 'cada frase de un video distinto');
  assert.equal(new Set(picked.map(x => x.avatarPhrase)).size, 3, 'sin repetir frase');
  // Con usos: los clips ya usados quedan para después
  const uses = Object.fromEntries(picked.map(x => [x.url, 5]));
  const next = AA.pickAvatarPhraseClips(items, { uses, rnd: () => 0.5 });
  assert.ok(next.every(x => !uses[x.url]), 'la próxima vez salen otras');
  assert.equal(AA.pickAvatarPhraseClips([{ url: 'x', avatarHook: 'a | b | c' }]), null, 'sin clips cortados → null');
});
