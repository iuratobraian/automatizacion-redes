import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = p => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('free-tts: voces y estilo vacío son más rápidos y enérgicos por defecto', () => {
  const src = read('free-tts.mjs');
  const rates = [...src.matchAll(/rate:\s*'\+(\d+)%'/g)].map(m => Number(m[1]));
  assert.ok(rates.length >= 8, `se esperaban 8 voces, hay ${rates.length}`);
  assert.ok(rates.every(r => r >= 8 && r <= 14), `velocidades fuera de rango ágil: ${rates}`);
  assert.match(src, /if\s*\(!s\.trim\(\)\)\s*return\s*4;/);
  assert.match(src, /return\s*10;/);
  assert.match(src, /return\s*-12;/);
});

test('assistant-director: no repite el mismo filler consecutivo cuando hay más de uno', () => {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('fabrica de reels/assistant-director.js'), ctx);
  const AD = ctx.__AssistantDirectorForTests;
  const tl = AD.planTimeline({
    cues: { opener: { mediaIndex: 0, dur: 2 } },
    blocks: [{ title: 'A', dur: 6 }, { title: 'B', dur: 6 }, { title: 'C', dur: 6 }],
    fillers: [
      { type: 'image', mediaIndex: 10, duration: 3 },
      { type: 'image', mediaIndex: 11, duration: 3 },
      { type: 'image', mediaIndex: 12, duration: 3 }
    ]
  });
  const broll = tl.beats.filter(b => b.kind === 'broll');
  assert.ok(broll.length >= 4);
  for (let i = 1; i < broll.length; i++) {
    assert.notEqual(broll[i].mediaIndex, broll[i - 1].mediaIndex, `repitió ${broll[i].mediaIndex} en corte ${i}`);
  }
});

test('voice-edit: avatarWindowsOf respeta speed y spansAtRate no encima la voz con el avatar', () => {
  const tlCtx = { window: {} };
  vm.runInNewContext(read('fabrica de reels/audio-timeline.js'), tlCtx);
  const veCtx = {
    window: { ReelAudioTimeline: tlCtx.window.ReelAudioTimeline, ReelSubtitles: {}, ReelStudio: { state: { rows: [], current: 0 } } },
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {} },
    console
  };
  veCtx.globalThis = veCtx;
  vm.runInNewContext(read('fabrica de reels/voice-edit.js'), veCtx);
  const VE = veCtx.window.VoiceEdit;

  const row = {
    cfg: { speed: 1 },
    clips: [
      { type: 'video', mediaIndex: 0, trimStart: 0, trimEnd: 4, speed: 2, avatar: true }, // 2.0 s efectivos: [0, 2]
      { type: 'video', mediaIndex: 1, trimStart: 0, trimEnd: 6 },                          // [2, 8]
      { type: 'video', mediaIndex: 2, trimStart: 0, trimEnd: 2, avatar: true }             // [8, 10]
    ]
  };
  const wins = VE.avatarWindowsOf(row);
  assert.deepEqual(JSON.parse(JSON.stringify(wins)), [[0, 2], [8, 10]]);

  // Tramo que empieza en 2.1 con dur 6.5 (a 0.75× querría durar 8.67s) queda cortado antes de 8.0
  // Tramo que empieza en 7.98 (room <= 0.02 antes de avatar en 8.0) se descarta en lugar de forzar 0.1s
  const spans = VE.spansAtRate([{ at: 2.1, dur: 6.5 }, { at: 7.98, dur: 1.0 }], 0.75, 12, wins);
  assert.equal(spans.length, 1);
  assert.ok(spans[0].start + spans[0].dur <= 8.0 - 0.05, `invadió el avatar: fin=${spans[0].start + spans[0].dur}`);
});

test('premium-production: rechaza stock fuera de tema y limpia prefijos de dirección escénica', () => {
  const ctx = { window: {}, console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('fabrica de reels/premium-production.js'), ctx);
  const PP = ctx.window.PremiumProducer;

  const bad = PP.scoreVisualCandidate(
    { id: 1, tags: 'sick man wearing surgical mask bed', duration: 6, width: 1080, height: 1920 },
    { niche: 'trading' },
    { usedClips: () => new Set() },
    'trading loss stress'
  );
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'fuera_de_tema');

  const okHealth = PP.scoreVisualCandidate(
    { id: 2, tags: 'doctor clinic mask patient', duration: 6, width: 1080, height: 1920 },
    { niche: 'salud' },
    { usedClips: () => new Set() },
    'salud doctor'
  );
  assert.equal(okHealth.ok, true);

  const withHit = PP.scoreVisualCandidate(
    { id: 4, tags: 'trading chart screen finance', duration: 6, width: 1080, height: 1920 },
    { niche: 'trading' },
    { usedClips: () => new Set() },
    'trading chart'
  );
  const noHit = PP.scoreVisualCandidate(
    { id: 3, tags: 'sunset beach waves ocean', duration: 6, width: 1080, height: 1920 },
    { niche: 'trading' },
    { usedClips: () => new Set() },
    'trading chart'
  );
  assert.ok(noHit.score <= withHit.score - 25, `sin coincidencia debía penalizar fuerte: noHit=${noHit.score}, withHit=${withHit.score}`);

  const fakeDX = {
    byId: { 'ms-highlighter': {}, 'timeline-card': {} },
    createEffect: (id, opts) => ({ id, preset: id, ...opts })
  };
  const design = PP.buildPurposefulGraphics(
    { id: 'r1', hook: 'Operar a solas' },
    {
      stages: [
        { stage: 'HOOK', start: 0, dur: 2, narration: 'Operar a solas', headline: 'Operar a solas' },
        { stage: 'PROBLEMA', start: 2, dur: 3, narration: 'Te cuesta mantener foco', headline: 'Mostrando cómo perdes foco' },
        { stage: 'DESARROLLO', start: 5, dur: 3, narration: 'Ordená tu rutina diaria', headline: 'Explicando cómo ordenar tu rutina' },
        { stage: 'ENTREGA', start: 8, dur: 3, narration: 'Trabajá en equipo', headline: 'Mostrando cómo trabajar en equipo con estructura' }
      ]
    },
    { id: 'autoridad' },
    { DynamicFX: fakeDX }
  );
  assert.ok(design.fx.length >= 2, 'debía agregar escenas 3D de respaldo');
  assert.ok(design.ks.length >= 2, 'debía agregar capas KS automáticas');
  assert.ok(!/^mostrando cómo/i.test(design.dyn[0].text), `no limpió prefijo: ${design.dyn[0].text}`);
});

test('contratos de app.js y reel-director.js: export manual no bloquea, avatar sin paridad, VP8 antes de VP9', () => {
  const app = read('fabrica de reels/app.js');
  const dir = read('fabrica de reels/reel-director.js');
  assert.match(app, /exportRange\(\{ from, to, autoDownload: true, asIs: true, manual: true \}\)/);
  assert.match(app, /if \(!manual && state\.factoryMode && state\._exportOnlyReady\)/);
  assert.ok(app.indexOf("'video/webm;codecs=vp8,opus'") < app.indexOf("'video/webm;codecs=vp9,opus'"));
  assert.match(app, /if \(jobs\.length >= 4\) break;/);
  assert.doesNotMatch(dir, /const cloneTurn = .*i % 2 === 0/);
  assert.match(dir, /OFF_TOPIC_STOCK_RE/);
});
