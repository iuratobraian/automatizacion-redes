import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = p => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function loadModule(relPath, extra = {}) {
  const ctx = {
    console, Math, Set, Map, Array, Object, Number, String, Boolean, RegExp, Date, JSON,
    setTimeout: () => 0,
    localStorage: { getItem: () => null, setItem: () => {} },
    document: { readyState: 'complete', getElementById: () => null, addEventListener: () => {} },
    ...extra
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(read(relPath), ctx);
  return ctx;
}

test('pickMutedAvatarClips prefiere clips hablados naturales y fragmentos sobre gestos silenciosos viejos', () => {
  const AD = loadModule('fabrica de reels/assistant-director.js').AssistantDirector;
  const items = [
    { url: 'u-silent', avatarRole: 'silent', avatarLookId: 'look_a', avatarSilentDiscouraged: true, usageCount: 0 },
    { url: 'u-open', avatarRole: 'hook', avatarLookId: 'look_a', avatarPhrase: 'Mirá esto hoy', usageCount: 0 },
    { url: 'u-frag', avatarRole: 'muted_broll', avatarLookId: 'look_a', avatarPhrase: 'Pasa que...', usageCount: 1 },
    { url: 'u-body', avatarRole: 'body', avatarLookId: 'look_a', avatarPhrase: 'La educación va primero', usageCount: 0 },
    { url: 'u-other-look', avatarRole: 'body', avatarLookId: 'look_b', avatarPhrase: 'Otra ropa', usageCount: 0 }
  ];
  const picked = AD.pickMutedAvatarClips(items, {
    targetLook: 'look:look_a',
    excludeUrls: new Set(['u-open']),
    count: 2,
    rnd: () => 0.1
  });
  assert.equal(picked.length, 2);
  assert.ok(!picked.some(x => x.url === 'u-silent'), 'no debe preferir el clip de gestos viejos si hay clips hablados');
  assert.ok(!picked.some(x => x.url === 'u-open'), 'no debe repetir el clip que ya habla con su audio');
  assert.ok(!picked.some(x => x.url === 'u-other-look'), 'debe respetar el mismo look/ropa');
  assert.notEqual(picked[0].url, picked[1].url, 'cada aparición debe usar un video distinto');
});

test('pickCues no usa fragmentos "..." (muted_broll) como apertura hablada', () => {
  const AD = loadModule('fabrica de reels/assistant-director.js').AssistantDirector;
  const items = [
    { url: 'frag1', avatarRole: 'muted_broll', avatarLookId: 'look_a', avatarPhrase: 'Pasa que...', usageCount: 0 },
    { url: 'hook1', avatarRole: 'hook', avatarLookId: 'look_a', avatarPhrase: 'Este error vacía tu cuenta', usageCount: 0 },
    { url: 'close1', avatarRole: 'closer', avatarLookId: 'look_a', avatarPhrase: 'Guardalo para tu plan', usageCount: 0 }
  ];
  assert.equal(AD.classifyCue(items[0]), 'muted_broll');
  const picked = AD.pickCues(items, { length: 'corto', blocks: 4, rnd: () => 0.1 });
  assert.ok(picked);
  assert.equal(picked.opener.url, 'hook1');
  assert.equal(picked.closer.url, 'close1');
});

test('planMutedAvatarBlocks modera la frecuencia y elige encuadre según intención', () => {
  const AD = loadModule('fabrica de reels/assistant-director.js').AssistantDirector;
  assert.equal(AD.layoutForBlockText('Antes vs después de armar tu plan'), 'split-side');
  assert.equal(AD.layoutForBlockText('¿Te pasó alguna vez?'), 'pip-editorial');
  assert.equal(AD.layoutForBlockText('El error que te hace perder plata'), 'split-video-focus');
  assert.equal(AD.layoutForBlockText('3 pasos y 80% de consistencia'), 'full-video');

  const shortBlocks = [
    { title: 'Inicio del problema', voice: 'Te cuento qué pasa.' },
    { title: 'Mito vs realidad', voice: 'Antes vs después.' },
    { title: '80% de los casos', voice: '3 pasos claros.' },
    { title: 'Cierre', voice: 'Guardalo.' }
  ];
  const shortPlan = AD.planMutedAvatarBlocks(shortBlocks, { hasOpener: true, seed: 2 });
  const shortMuted = shortPlan.filter(x => x !== 'full-video');
  assert.ok(shortMuted.length <= 1, `reel corto máx 1 avatar mudo, obtuvo ${shortMuted.length}`);
  assert.equal(shortPlan[1], 'split-side', 'comparación debe elegir split-side');

  const longBlocks = [
    { title: 'Situación', voice: 'Primero.' },
    { title: 'Mito vs realidad', voice: 'Comparación.' },
    { title: '3 pasos', voice: 'Lista y dato.' },
    { title: '¿Por qué pasa?', voice: 'Pregunta clave.' },
    { title: '80% falla', voice: 'Porcentaje.' },
    { title: 'Cierre', voice: 'Guardalo.' }
  ];
  const longPlan = AD.planMutedAvatarBlocks(longBlocks, { hasOpener: true, seed: 1 });
  const longMutedIdx = longPlan.map((x, i) => (x !== 'full-video' ? i : -1)).filter(i => i >= 0);
  assert.ok(longMutedIdx.length <= 2, `reel largo máx 2 avatares mudos, obtuvo ${longMutedIdx.length}`);
  if (longMutedIdx.length === 2) {
    assert.ok(Math.abs(longMutedIdx[1] - longMutedIdx[0]) > 1, 'nunca dos bloques seguidos con avatar mudo');
  }
});

test('planTimeline usa un clip distinto en cada aparición del avatar en silencio y no satura los apoyos', () => {
  const AD = loadModule('fabrica de reels/assistant-director.js').AssistantDirector;
  const tl = AD.planTimeline({
    cues: { opener: { mediaIndex: 0, dur: 2.2, text: 'Mirá esto' }, closer: { mediaIndex: 1, dur: 2.0, text: 'Guardalo' } },
    blocks: [
      { title: 'Primero', dur: 3.0 },
      { title: 'Mito vs realidad', dur: 3.0 },
      { title: '3 pasos clave', dur: 3.0 },
      { title: '¿Te pasó esto?', dur: 3.0 },
      { title: 'Resumen final', dur: 3.0 }
    ],
    fillers: [
      { type: 'video', mediaIndex: 10, duration: 8 },
      { type: 'video', mediaIndex: 11, duration: 8 },
      { type: 'video', mediaIndex: 12, duration: 8 },
      { type: 'video', mediaIndex: 13, duration: 8 },
      { type: 'video', mediaIndex: 14, duration: 8 }
    ],
    mutedAvatarPool: [
      { mediaIndex: 20, isSilent: false },
      { mediaIndex: 21, isSilent: false }
    ],
    length: 'largo',
    layoutSeed: 3
  });
  const ovClips = tl.clips.filter(c => c.overlayMedia?.role === 'silent-avatar');
  assert.ok(ovClips.length >= 1 && ovClips.length <= 2, `esperaba 1-2 overlays mudos, obtuvo ${ovClips.length}`);
  const uniqueIds = new Set(ovClips.map(c => c.overlayMedia.mediaIndex));
  assert.equal(uniqueIds.size, ovClips.length, 'no debe repetir el mismo video del avatar en silencio');
  assert.ok(ovClips.every(c => c.overlayMedia.mutedTalking === true && c.overlayMedia.muted === true), 'debe marcar el video hablado como silenciado');
});

test('DirectorMind v4 entrena decisiones visual_mode y penaliza avatar en silencio repetido o excesivo', () => {
  const brainCtx = loadModule('fabrica de reels/director-brain.js');
  const mindCtx = loadModule('fabrica de reels/director-mind.js', {
    DirectorBrain: brainCtx.DirectorBrain
  });
  assert.ok(mindCtx.DirectorMind.CURRICULUM_VERSION >= 4);
  const studied = mindCtx.DirectorMind.pretrain({
    sceneOptions: () => [],
    hasScene: () => false,
    hasTemplate: () => true
  }, { force: true });
  assert.ok(studied > 0);
  // Probar autocrítica con avatar en silencio repetido en 3 de 4 clips B-roll
  const crit = mindCtx.DirectorMind.critique({
    hook: 'Test',
    cfg: { reelLength: 'corto' },
    clips: [
      { type: 'video', mediaIndex: 1, overlayMedia: { role: 'silent-avatar', mediaIndex: 9 } },
      { type: 'video', mediaIndex: 2, overlayMedia: { role: 'silent-avatar', mediaIndex: 9 } },
      { type: 'video', mediaIndex: 3, overlayMedia: { role: 'silent-avatar', mediaIndex: 9 } },
      { type: 'video', mediaIndex: 4 }
    ],
    directorPlan: { beats: [{ kind: 'cta', start: 10, dur: 3 }], total: 20 }
  }, 'test-reel-crit');
  assert.ok(crit.thoughts.some(t => /mismo video del avatar en silencio/i.test(t)), 'debe detectar repetición del mismo clip mudo');
  assert.ok(crit.thoughts.some(t => /demasiadas veces/i.test(t)), 'debe detectar exceso de avatar en silencio');
});
