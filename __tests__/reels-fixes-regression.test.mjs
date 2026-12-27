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

test('avatar en silencio nunca a pantalla completa y el clip activo recupera su sonido', () => {
  const app = read('fabrica de reels/app.js');
  // El avatar mudo como clip base se dibuja en pantalla dividida con un apoyo
  assert.match(app, /function isSilentAvatarClip\(clip\)/);
  assert.match(app, /if \(isSilentAvatarClip\(clip\)\) \{[\s\S]{0,700}mode: 'split'/);
  // Un avatar superpuesto en silencio usa encuadres editoriales dinámicos (split, split-side, pip-editorial; nunca burbuja circular)
  assert.match(app, /keepDynamic = ov\.mode === 'split' \|\| ov\.mode === 'split-side' \|\| ov\.mode === 'pip-editorial'/);
  assert.match(app, /role: 'silent-avatar'/);
  assert.match(app, /role: overlay\.role \|\| ''/);
  const ad = read('fabrica de reels/assistant-director.js');
  assert.match(ad, /SILENT_AVATAR_LAYOUTS/);
  assert.match(ad, /mode: 'split', splitRatio: 0\.5, position: 'bottom', role: 'silent-avatar'/);
  assert.doesNotMatch(ad, /mode: 'pip-circle'/);
  const rd = read('fabrica de reels/reel-director.js');
  assert.match(rd, /async function apiJson\(url, init\)/);
  assert.match(rd, /planQuery: Boolean\(/);
  assert.match(rd, /__buildNonce/);
  const dm = read('fabrica de reels/director-mind.js');
  assert.match(dm, /__reelsLocalApiFetch/);
  const rr = read('fabrica de reels/reel-renderer.js');
  assert.match(rr, /function drawFaceAnchoredCover\(/);
  assert.match(rr, /const ovIsAvatar = ov\.role === 'silent-avatar'/);
  assert.match(app, /resolveOverlayMedia\(clip, clipLocalT, speed, opts, i\)/);
  // La precarga deja el video silenciado: al activarse vuelve a sonar aunque no haya música (sin Web Audio)
  assert.match(app, /\} else if \(!clip\.muted\) \{\s*clipVid\.muted = false;/);
  assert.doesNotMatch(app, /else if \(!clip\.muted && audioGraph\)/);
});

test('motion respeta al avatar, no pisa guiones con voz y no corta frases largas', async () => {
  const app = read('fabrica de reels/app.js');
  assert.match(app, /function rowHasAvatar\(row\)/);
  assert.match(app, /y: avatar \? 0\.66 : 0\.42/);
  assert.match(app, /const keepScript = rowHasAvatar\(row\) \|\| Boolean\(row\.voice\?\.url\);/);
  assert.match(app, /fitMotionScenes\(plan\.reel\.scenes/);
  const ma = read('fabrica de reels/motion-autopilot.js');
  assert.match(ma, /y: avatar \? 0\.72 : \(centerBusy \? 0\.24 : widgetY\)/);
  assert.match(ma, /y: avatar \? 0\.6 : 0\.105/);
  // splitLines: una frase larga ya no pierde el final
  const src = read('fabrica de reels/text-fx.js');
  const body = src.slice(src.indexOf('function splitLines'), src.indexOf('function resolveFont'));
  const splitLines = new Function(`${body}; return splitLines;`)();
  const frase = 'Si no tenés un plan de trading claro vas a perder plata todos los meses sin entender por qué';
  const lines = splitLines(frase);
  assert.ok(lines.length <= 4, `demasiados renglones: ${lines.length}`);
  assert.equal(lines.join(' '), frase);
});
