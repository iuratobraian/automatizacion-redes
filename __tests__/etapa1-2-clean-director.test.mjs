import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const read = p => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function loadBrowserModule(relPath, extra = {}) {
  const code = read(relPath);
  const ctx = {
    console,
    Math,
    Set,
    Map,
    Array,
    Object,
    Number,
    String,
    Boolean,
    RegExp,
    Date,
    JSON,
    localStorage: { getItem: () => null, setItem: () => {} },
    document: { readyState: 'complete', getElementById: () => null, addEventListener: () => {} },
    ...extra
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(code, ctx);
  return ctx;
}

const BANNED_FX = [
  'tx-glitch', 'glitch-transmission', 'energy-impact', 'shockwave', 'electric-streak',
  'holographic-hud', 'data-stream', 'emoji-3d-reaction', 'emoji-3d-orbit', 'reaction-burst',
  'portal-reveal', 'tx-shatter', 'tx-fuzzy', 'tx-decrypt', 'tx-shiny', 'chrome-typography',
  'particle-reveal', 'warning-banner', 'loss-alert', 'gain-counter', 'magnifier-alert',
  'ms-slot-word', 'ms-qa-card', 'ms-loading-bar', 'ms-search-bar'
];

const BANNED_TX = [
  'glitch-cut', 'shake-cut', 'rgb-wave', 'glass-shatter', 'cube-spin', 'blinds-3d',
  'tetris-blocks', 'portal-iris', 'prism-split', 'curtain-split', 'whirl-zoom',
  'spin-zoom', 'diamond-wipe', 'door-open', 'whip-pan', 'whip-up', 'laser-slice', 'stripes'
];

test('Etapa 1 — DirectorDesign elimina efecto feria, stickers automáticos y limita SFX/FX', () => {
  const fxIds = [
    'ms-myth-fact', 'ms-versus', 'ms-checklist', 'ms-steps', 'ms-progress-ring',
    'ms-gauge', 'ms-counter', 'ms-highlighter', 'ms-quote', 'growth-curve',
    'glass-metric', 'cinematic-headline', 'spotlight-reveal', 'save-this',
    'instagram-follow', 'glass-follow-card', 'ms-keyword-cta', 'comment-below',
    ...BANNED_FX
  ];
  const ctx = loadBrowserModule('fabrica de reels/director-design.js', {
    DynamicFX: {
      byId: Object.fromEntries(fxIds.map(id => [id, { id }])),
      createEffect: (id, props) => ({ id, preset: id, ...props })
    }
  });
  const DD = ctx.DirectorDesign;
  const phrases = [
    'El error que te hace perder plata en el negocio',
    'Mito: necesitás mucho dinero para empezar',
    'Subí 35% tus ventas con este ajuste',
    'Plan, constancia, revisión',
    'Esto es increíble, mirá este resultado brutal ahora mismo',
    'Antes improvisaba vs ahora sigo un proceso'
  ];
  for (const p of phrases) {
    const opts = DD.sceneOptions(p);
    for (const o of opts) {
      assert.ok(!BANNED_FX.includes(o.id), `efecto prohibido ${o.id} para "${p}"`);
      assert.ok(DD.CLEAN_EDITORIAL_FX.has(o.id), `efecto fuera de lista limpia: ${o.id}`);
    }
  }
  // Frase sin señal estructural no fuerza widget decorativo
  assert.equal(DD.sceneOptions('Hoy vamos a conversar sobre tu proyecto').length, 0);

  const plan = {
    typeCode: 'B',
    keyword: 'PLAN',
    beats: [
      { kind: 'hook', text: 'Publicar todos los días no alcanza', start: 0, dur: 2.5 },
      { kind: 'screen', text: 'Mito: necesitás subir 3 videos diarios', start: 2.5, dur: 3 },
      { kind: 'screen', text: '35% más respuestas con un buen gancho', start: 5.5, dur: 3 },
      { kind: 'screen', text: 'Plan, constancia, análisis', start: 8.5, dur: 3 },
      { kind: 'gift', text: 'la guía rápida', start: 11.5, dur: 3 },
      { kind: 'desc', text: 'La solución está en la descripción', start: 14.5, dur: 3 }
    ]
  };
  const built = DD.build({ hook: 'Publicar no alcanza' }, plan, 0);
  assert.equal(built.stickers.length, 0, 'sin stickers automáticos');
  assert.ok(built.fx.length <= 2, `máx 2 FX, obtuvo ${built.fx.length}`);
  assert.ok(built.sfx.length <= 3, `máx 3 SFX, obtuvo ${built.sfx.length}`);
  for (const tx of built.transitions) {
    assert.ok(['none', 'crossfade', 'slide-up'].includes(tx), `transición no sobria: ${tx}`);
    assert.ok(!BANNED_TX.includes(tx), `transición prohibida: ${tx}`);
  }
  for (const d of built.dyn) {
    assert.equal(d.emoji, '', 'sin emojis de relleno en tarjetas');
  }

  const broll = DD.buildBroll({ hook: 'Subí 40% tus consultas' }, [
    { kind: 'broll', block: 0, text: 'El 40% pierde clientes por responder tarde', start: 2, dur: 3 },
    { kind: 'broll', block: 1, text: 'Mito: vender más es bajar el precio', start: 5, dur: 3 },
    { kind: 'broll', block: 2, text: 'Orden, seguimiento, cierre', start: 8, dur: 3 },
    { kind: 'cta', text: 'Comentá GUIA', start: 12, dur: 3 }
  ], 0, { keyword: 'GUIA' });
  assert.equal(broll.stickers.length, 0, 'buildBroll sin stickers automáticos');
  assert.ok(broll.sfx.length <= 3, `buildBroll máx 3 SFX, obtuvo ${broll.sfx.length}`);
  for (const tx of ['none', 'crossfade', 'slide-up']) {
    assert.ok(!BANNED_TX.includes(tx));
  }
});

test('Etapa 1 — PhraseIntent usa corte seco por defecto y bloquea transiciones llamativas', () => {
  const pi = require('../fabrica de reels/phrase-intent.js');
  assert.equal(pi.transitionFor({ text: 'Una frase cualquiera', allowed: ['crossfade', 'slide-up', 'whip-pan'], index: 1, at: 5 }), 'none');
  assert.equal(pi.transitionFor({ text: 'Pero mirá este error', allowed: BANNED_TX, index: 2, at: 10 }), 'none');
  assert.equal(pi.hookStickerFor('¿Sabías esto?'), null);
  assert.deepEqual(pi.hookStickerFor('¿Sabías esto?', { allowEmoji: true }), ['think-tilt', '🤔']);
  const cuts = pi.planTransitions([
    { at: 0, text: 'Gancho' },
    { at: 2, text: 'Una frase neutra' },
    { at: 4, text: 'Pero acá cambia todo' },
    { at: 6, text: 'Y después viene el error' },
    { at: 10, text: 'Guardalo para después' }
  ], ['crossfade', 'slide-up', 'fade-black', ...BANNED_TX]);
  assert.equal(cuts[0], 'none');
  assert.equal(cuts[1], 'none');
  for (const c of cuts) {
    assert.ok(!BANNED_TX.includes(c), `transición prohibida en plan: ${c}`);
  }
});

test('Etapa 2 — AssistantDirector alterna los 5 encuadres sobrios sin repetir dos seguidos', () => {
  const ctx = loadBrowserModule('fabrica de reels/assistant-director.js');
  const AD = ctx.AssistantDirector;
  assert.deepEqual([...AD.SILENT_AVATAR_LAYOUTS], ['split-50', 'split-video-focus', 'split-side', 'full-video', 'pip-editorial']);

  const seq = AD.pickSilentAvatarLayouts(6, { seed: 1 });
  assert.equal(seq.length, 6);
  assert.ok(seq.includes('full-video'), 'debe incluir al menos un tramo a pantalla completa para respirar');
  for (let i = 1; i < seq.length; i++) {
    assert.notEqual(seq[i], seq[i - 1], `no repetir encuadre seguido en índice ${i}`);
  }
  const sideFirst = AD.pickSilentAvatarLayouts(4, { preferSide: true, seed: 0 });
  assert.equal(sideFirst[0], 'split-side');

  assert.equal(Object.keys(AD.overlayForSilentLayout('full-video', 7)).length, 0);
  assert.equal(AD.overlayForSilentLayout('split-video-focus', 7).overlayMedia.splitRatio, 0.65);
  assert.equal(AD.overlayForSilentLayout('split-side', 7).overlayMedia.mode, 'split-side');
  assert.equal(AD.overlayForSilentLayout('pip-editorial', 7).overlayMedia.mode, 'pip-editorial');
});

test('Etapa 2 — reel-renderer soporta split asimétrico, split-side y pip-editorial', () => {
  const rr = read('fabrica de reels/reel-renderer.js');
  assert.match(rr, /const splitRatio = clamp\(Number\(ov\.splitRatio\) \|\| 0\.5, 0\.35, 0\.72\)/);
  assert.match(rr, /ov\.mode === 'split-side'/);
  assert.match(rr, /ov\.mode === 'pip-editorial'/);
});

test('Etapa 2 — ReelDirector define 5 formatos y no fuerza avatar si no encaja', () => {
  const ctx = loadBrowserModule('fabrica de reels/reel-director.js');
  const RD = ctx.ReelDirector;
  assert.deepEqual(
    Object.keys(RD.REEL_FORMATS).sort(),
    ['avatar_support', 'cinematic', 'editorial_data', 'real_story', 'talking_head']
  );
  assert.equal(RD.selectReelFormat({ hook: 'Hola' }, { ownVideos: [{ duration: 15 }] }), 'talking_head');
  assert.equal(RD.selectReelFormat({ hook: 'Hola' }, { hasMatchingAvatar: true }), 'avatar_support');
  assert.equal(RD.selectReelFormat({ contentTypeCode: 'G', hook: 'Caso real de cambio' }, { hasVerifiedStory: true }), 'real_story');
  assert.equal(RD.selectReelFormat({ contentTypeCode: 'C', hook: 'Mito del rubro' }, { hasMatchingAvatar: false }), 'editorial_data');
  assert.equal(RD.selectReelFormat({ hook: 'Cómo mejorar tu rutina diaria' }, { hasMatchingAvatar: false }), 'cinematic');

  const rdSrc = read('fabrica de reels/reel-director.js');
  assert.match(rdSrc, /sin forzar avatar, sigo con formato/);
  assert.match(rdSrc, /!skipForcedAvatar/);
});
