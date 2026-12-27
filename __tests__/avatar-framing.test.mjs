import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFramingResponse,
  computeFramingPlan,
  buildCropFilter,
  planClipsFraming,
  pickBestClipForUnit,
  normalizeCachedFraming
} from '../avatar-framing.mjs';
import { buildCloneVideoPrompt, AVATAR_FRAMING_LINE, AVATAR_CLONE_FRAMING_LINE, AVATAR_FAITHFUL_LOOK_LINE } from '../clone-video.mjs';
import { buildAvatarVideoPrompt } from '../avatar-hooks.mjs';
import { buildSilentPresencePrompt } from '../avatar-scenes.mjs';
import { ROLE_CRAFT } from '../team-academy.mjs';

test('parseFramingResponse valida cajas, completa centro/ojos y descarta inválidos', () => {
  const parsed = parseFramingResponse({
    faces: [
      { foto: 1, ok: true, top: 0.16, bottom: 0.43, left: 0.36, right: 0.64, eyeY: 0.26, centerX: 0.5 },
      { foto: 2, ok: true, top: 0.08, bottom: 0.41, left: 0.34, right: 0.70 },
      { foto: 3, ok: false, top: 0.1, bottom: 0.4 },
      { foto: 4, ok: true, top: 0.5, bottom: 0.51 }
    ]
  }, 5);

  assert.equal(parsed.length, 5);
  assert.equal(parsed[0].ok, true);
  assert.equal(parsed[0].faceHeight, 0.27);
  assert.equal(parsed[1].ok, true);
  assert.equal(parsed[1].centerX, 0.52);
  assert.ok(parsed[1].eyeY > 0.08 && parsed[1].eyeY < 0.41);
  assert.equal(parsed[2].ok, false);
  assert.equal(parsed[3].ok, false);
  assert.equal(parsed[4].ok, false);
});

test('computeFramingPlan iguala el caso real: clip lejano ("Yo") hacia clip cercano', () => {
  const plan = computeFramingPlan([
    { ok: true, faceHeight: 0.27, eyeY: 0.26, centerX: 0.50 },
    { ok: true, faceHeight: 0.33, eyeY: 0.22, centerX: 0.52 }
  ]);

  assert.equal(plan.active, true);
  assert.equal(plan.targetFaceHeight, 0.33);
  assert.ok(Math.abs(plan.clips[0].zoom - 1.222) < 0.02, `zoom inesperado: ${plan.clips[0].zoom}`);
  assert.equal(plan.clips[1].zoom, 1);
  assert.equal(plan.clips[0].targetEyeY, 0.22);
});

test('computeFramingPlan respeta tope maxZoom y protege ante primer plano extremo', () => {
  const plan = computeFramingPlan([
    { ok: true, faceHeight: 0.18, eyeY: 0.30, centerX: 0.50 },
    { ok: true, faceHeight: 0.26, eyeY: 0.28, centerX: 0.50 },
    { ok: true, faceHeight: 0.62, eyeY: 0.25, centerX: 0.50 }
  ], { maxZoom: 1.45 });

  assert.equal(plan.active, true);
  // Mediana = 0.26 -> tope objetivo = 0.26 * 1.45 = 0.377 (no 0.62)
  assert.ok(plan.targetFaceHeight <= 0.38);
  for (const c of plan.clips) {
    assert.ok(c.zoom >= 1 && c.zoom <= 1.45, `zoom fuera de rango: ${c.zoom}`);
  }
});

test('computeFramingPlan permite paneo suave si tienen igual tamaño pero distinta altura de ojos', () => {
  const plan = computeFramingPlan([
    { ok: true, faceHeight: 0.30, eyeY: 0.36, centerX: 0.50 },
    { ok: true, faceHeight: 0.30, eyeY: 0.22, centerX: 0.50 }
  ]);
  assert.equal(plan.active, true);
  assert.ok(plan.clips[1].zoom > 1.05 || plan.clips[0].zoom > 1.05);
});

test('computeFramingPlan se desactiva si hay menos de 2 caras válidas', () => {
  const plan = computeFramingPlan([
    { ok: true, faceHeight: 0.27, eyeY: 0.26, centerX: 0.5 },
    { ok: false }
  ]);
  assert.equal(plan.active, false);
  assert.deepEqual(plan.clips.map(c => c.zoom), [1, 1]);
});

test('buildCropFilter genera dimensiones pares y recorte dinámico acotado con iw/ih', () => {
  const vfFar = buildCropFilter(720, 1280, {
    ok: true, zoom: 1.222, eyeY: 0.26, centerX: 0.50, targetEyeY: 0.22, targetCenterX: 0.51
  });
  const m = vfFar.match(/scale=(\d+):(\d+):force_original_aspect_ratio=increase,crop=720:1280:'max\(0,min\(iw-720,round\(([0-9.]+)\*iw-([0-9.]+)\*720\)\)\)':'max\(0,min\(ih-1280,round\(([0-9.]+)\*ih-([0-9.]+)\*1280\)\)\)'/);
  assert.ok(m, `filtro inesperado: ${vfFar}`);
  const sw = Number(m[1]);
  const sh = Number(m[2]);
  assert.equal(sw % 2, 0);
  assert.equal(sh % 2, 0);
  assert.ok(sw > 720 && sh > 1280);

  const vfNone = buildCropFilter(720, 1280, null, 1.0);
  assert.match(vfNone, /force_original_aspect_ratio=decrease,pad=720:1280/);
});

test('prompts sin ángulo explícito fijan distancia de encuadre parejo sin frases prohibidas', () => {
  const banned = /persona real|mismo rostro|tatuajes|torso|sin remera|fotorrealista|voz real|foto de perfil|idénticos a la foto|pijama|peinado cuidado/i;
  const clonePrompt = buildCloneVideoPrompt({ phrases: ['Hola', 'vos', 'yo'], unit: 'palabra', voiceSeed: 'c1' });
  assert.ok(clonePrompt.includes(AVATAR_CLONE_FRAMING_LINE), 'falta AVATAR_CLONE_FRAMING_LINE en MI clon');
  assert.match(clonePrompt, /85 cm/i);
  assert.match(clonePrompt, /corta justo debajo del pecho/i);
  assert.doesNotMatch(clonePrompt, banned);

  const prompts = [
    buildCloneVideoPrompt({ phrases: ['Mirá esto.'], look: 'avatar', voiceSeed: 'c1' }),
    buildAvatarVideoPrompt({ hooks: ['a uno', 'b dos', 'c tres'], voiceSeed: 'c1' }),
    buildSilentPresencePrompt({ language: 'es-AR', look: 'avatar' })
  ];
  for (const p of prompts) {
    assert.ok(p.includes(AVATAR_FRAMING_LINE), 'falta AVATAR_FRAMING_LINE');
    assert.match(AVATAR_FAITHFUL_LOOK_LINE, /sin espejar ni invertir horizontalmente/i);
    assert.doesNotMatch(p, banned);
  }
});

test('planClipsFraming saltea análisis y zoom cuando todos los clips son de la misma toma', async () => {
  const plan = await planClipsFraming(['a.mp4', 'b.mp4', 'c.mp4'], {
    apiKey: '',
    takeKeys: ['toma-1', 'toma-1', 'toma-1']
  });
  assert.ok(plan);
  assert.equal(plan.active, false);
  assert.equal(plan.skippedReason, 'same-take');
  assert.deepEqual(plan.clips.map(c => c.zoom), [1, 1, 1]);
});

test('planClipsFraming reutiliza caché por toma sin llamar a Gemini cuando ambas ya están medidas', async () => {
  const plan = await planClipsFraming(['a1.mp4', 'a2.mp4', 'b1.mp4'], {
    apiKey: '',
    takeKeys: ['toma-A', 'toma-A', 'toma-B'],
    cachedFramings: [
      { ok: true, faceHeight: 0.27, eyeY: 0.26, centerX: 0.50 },
      null, // hereda la medición de toma-A
      { ok: true, faceHeight: 0.33, eyeY: 0.22, centerX: 0.52 }
    ]
  });
  assert.ok(plan);
  assert.equal(plan.active, true);
  assert.equal(plan.clips[0].zoom, plan.clips[1].zoom);
  assert.ok(plan.clips[0].zoom > 1.2);
  assert.equal(plan.clips[2].zoom, 1);
});

test('pickBestClipForUnit prioriza misma toma, clip limpio y encuadre cercano', () => {
  const candidates = [
    { id: 'c1', cloneSourceId: 'toma-B', framingHasText: true, framing: { ok: true, faceHeight: 0.33, eyeY: 0.22, centerX: 0.5 } },
    { id: 'c2', cloneSourceId: 'toma-C', framingHasText: false, framing: { ok: true, faceHeight: 0.28, eyeY: 0.25, centerX: 0.5 } },
    { id: 'c3', cloneSourceId: 'toma-A', framingHasText: false, framing: { ok: true, faceHeight: 0.27, eyeY: 0.26, centerX: 0.5 } }
  ];
  assert.equal(pickBestClipForUnit(candidates, { preferredTakeKey: 'toma-A' }).id, 'c3');
  assert.equal(pickBestClipForUnit(candidates.slice(0, 2), { referenceFraming: { ok: true, faceHeight: 0.27, eyeY: 0.26, centerX: 0.5 } }).id, 'c2');
  assert.equal(normalizeCachedFraming({ ok: false }), null);
});

test('la academia del equipo entrena a editor, juez y director de voz en continuidad de tomas', () => {
  assert.ok(ROLE_CRAFT.video_editor.some(r => /MISMA toma/i.test(r)));
  assert.ok(ROLE_CRAFT.video_editor.some(r => /tomas DISTINTAS/i.test(r) && /1\.45/.test(r)));
  assert.ok(ROLE_CRAFT.quality_judge.some(r => /subtítulos pegados/i.test(r) && /espejada/i.test(r)));
  assert.ok(ROLE_CRAFT.voice_director.some(r => /misma toma/i.test(r)));
});
