import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { META_CAROUSEL_PROMPT_MODELS } from '../meta-ai-carousel-bot.mjs';

const require = createRequire(import.meta.url);
const ECS = require('../fabrica de reels/editorial-carousel-style.js');

function makeMockCtx() {
  const ops = [];
  const grad = () => ({ addColorStop() {} });
  return {
    ops,
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    arc() {},
    arcTo() {},
    moveTo() {},
    lineTo() {},
    roundRect() {},
    rect() {},
    fill() {},
    stroke() {},
    fillRect(...a) { ops.push(['fillRect', ...a]); },
    fillText(text, ...a) { ops.push(['fillText', String(text), ...a]); },
    strokeText(text, ...a) { ops.push(['strokeText', String(text), ...a]); },
    measureText(s) { return { width: String(s || '').length * 18 }; },
    createLinearGradient: grad,
    createRadialGradient: grad,
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'round',
    textAlign: 'left',
    textBaseline: 'top',
    globalAlpha: 1,
    shadowColor: 'transparent',
    shadowBlur: 0
  };
}

test('CAROUSEL_THEMES mantiene las 8 paletas de Meta AI y EDITORIAL_THEMES ofrece 16 paletas, 12 diseños y 5 transiciones', () => {
  const metaIds = META_CAROUSEL_PROMPT_MODELS.map(m => m.id).sort();
  const baseIds = ECS.CAROUSEL_THEMES.map(t => t.id).sort();
  assert.deepEqual(baseIds, metaIds);
  assert.ok(ECS.EDITORIAL_THEMES.length >= 16, `esperaba 16+ paletas, obtuvo ${ECS.EDITORIAL_THEMES.length}`);
  assert.equal(ECS.EDITORIAL_LAYOUTS.length, 12);
  for (const id of ['editorial-quote', 'daily-note-card', 'minimal-luxury', 'split-photo-color', 'rule-principle', 'contrast-duo']) {
    assert.ok(ECS.EDITORIAL_LAYOUTS.some(l => l.id === id), `falta plantilla ${id}`);
  }
  assert.equal(ECS.EDITORIAL_TRANSITIONS.length, 5);
  assert.equal(typeof ECS.isStoryFormat, 'function');
  assert.equal(ECS.isStoryFormat({ format: 'story' }), true);
  assert.equal(ECS.isStoryFormat({ format: 'carousel' }), false);
  assert.ok(ECS.THEME_BY_ID.deep_navy_guide);
  assert.equal(ECS.THEME_BY_ID.deep_navy_guide.accent, '#D4A359');
  assert.ok(ECS.THEME_BY_ID.bordeaux_cream);
  assert.ok(ECS.THEME_BY_ID.forest_ivory);
});

test('computeSlidePhase alterna entrada -> lectura -> salida -> respiro con video limpio', () => {
  const slide = { start: 0, dur: 5.0, isLast: false };
  assert.equal(ECS.computeSlidePhase(slide, 0.1).phase, 'enter');
  assert.equal(ECS.computeSlidePhase(slide, 1.5).phase, 'hold');
  assert.equal(ECS.computeSlidePhase(slide, 1.5).visible, true);
  assert.equal(ECS.computeSlidePhase(slide, 2.85).phase, 'exit');
  const br = ECS.computeSlidePhase(slide, 3.15);
  assert.equal(br.phase, 'breathe');
  assert.equal(br.visible, false);

  // La placa de cierre siempre queda visible
  const last = { start: 10, dur: 5.0, isLast: true };
  assert.equal(ECS.computeSlidePhase(last, 14.8).visible, true);
  assert.equal(ECS.computeSlidePhase(last, 14.8).phase, 'hold');
});

test('buildSlidesFromBeats varía diseños/transiciones y applySlideOverrides permite editar todos los textos', () => {
  const beats = [
    { kind: 'broll', block: 0, start: 0, dur: 4.5, text: 'Primera idea' },
    { kind: 'broll', block: 1, start: 4.5, dur: 4.5, text: 'Segunda idea' },
    { kind: 'broll', block: 2, start: 9.0, dur: 4.5, text: 'Tercera idea' },
    { kind: 'cta', start: 13.5, dur: 4.0, text: 'Cierre' }
  ];
  const row = {
    id: 'r1',
    cfg: {
      editorialOverrides: {
        2: { kicker: 'MI ETIQUETA', headline: 'Título editado a mano', subline: 'Bajada personalizada', highlight: 'editado', layout: 'bottom-card', transition: 'wipe-right' }
      }
    }
  };
  const slides = ECS.buildSlidesFromBeats(beats, row);
  assert.equal(slides[1].kicker, 'MI ETIQUETA');
  assert.equal(slides[1].headline, 'Título editado a mano');
  assert.equal(slides[1].subline, 'Bajada personalizada');
  assert.equal(slides[1].highlight, 'editado');
  assert.equal(slides[1].layout, 'bottom-card');
  assert.equal(slides[1].transition, 'wipe-right');
  // Placas vecinas no repiten el mismo diseño ni la misma transición seguidos
  assert.notEqual(slides[0].layout, slides[1].layout);
  assert.notEqual(slides[1].layout, slides[2].layout);
  assert.notEqual(slides[2].layout, slides[3].layout);
  assert.notEqual(slides[2].transition, slides[3].transition);
});

test('drawFrame en fase breathe deja el video limpio sin dibujar velo ni titular', () => {
  const row = {
    hook: '80% ocultan costos',
    pillar: 'CONTRATOS',
    businessName: 'Karen',
    handle: '@agenciaKSmarketing',
    clips: [{ type: 'video', trimStart: 0, trimEnd: 5.5 }, { type: 'video', trimStart: 0, trimEnd: 4.0 }],
    directorPlan: {
      style: 'editorial',
      keyword: 'PLAN',
      beats: [
        { kind: 'hook', start: 0, dur: 5.5, text: '80% ocultan costos', sub: 'La mayoría deja cargos ocultos.' },
        { kind: 'cta', start: 5.5, dur: 4.0, text: 'Comentá', sub: 'Te leo.' }
      ]
    }
  };
  ECS.attachToPlan(row, { preferredTheme: 'paper_editorial' });
  const cBreathe = makeMockCtx();
  assert.equal(ECS.drawFrame(cBreathe, row, row.directorPlan, 5.1, 1080, 1920, { handle: '@agenciaKSmarketing' }), true);
  assert.equal(cBreathe.ops.filter(o => o[0] === 'fillRect').length, 0, 'no debe dibujar velo en fase breathe');
  assert.ok(!cBreathe.ops.some(o => o[0] === 'fillText' && o[1].includes('80%')), 'no debe mostrar titular en fase breathe');
});

test('pickTheme respeta preferencia y rota sin repetir los últimos usados', () => {
  assert.equal(ECS.pickTheme({ preferred: 'deep_navy_guide', remember: false }).id, 'deep_navy_guide');
  const excl = ECS.EDITORIAL_THEMES.slice(0, 4).map(t => t.id);
  const picked = ECS.pickTheme({ exclude: excl, seed: 'reel-test-1', remember: false });
  assert.ok(!excl.includes(picked.id), `no debe repetir modelo reciente (${picked.id})`);
});

test('pickHighlightWords prioriza porcentajes, cifras y palabra fuerte', () => {
  assert.ok(ECS.pickHighlightWords('80% ocultan costos').has('80%'));
  assert.ok(ECS.pickHighlightWords('3 claves para vender').has('3'));
  assert.ok(ECS.pickHighlightWords('El detalle paga').has('paga'));
  assert.ok(ECS.pickHighlightWords('Contratos sin sorpresas', 'sorpresas').has('sorpresas'));
});

test('buildSlidesFromBeats numera placas editoriales saltando beats de avatar y unificando bloques B-roll', () => {
  const beats = [
    { kind: 'avatar', role: 'opener', start: 0, dur: 2.5, mediaIndex: 0 },
    { kind: 'broll', block: 0, start: 2.5, dur: 2.0, text: '80% ocultan costos. La mayoría deja cargos ocultos.' },
    { kind: 'broll', block: 0, start: 4.5, dur: 1.8, text: '80% ocultan costos. La mayoría deja cargos ocultos.' },
    { kind: 'avatar', role: 'mid', start: 6.3, dur: 2.0, mediaIndex: 1 },
    { kind: 'broll', block: 1, start: 8.3, dur: 3.2, text: 'No piden desglose de entregables' },
    { kind: 'cta', start: 11.5, dur: 3.0, text: 'Comentá PLAN y te mando el checklist' }
  ];
  const slides = ECS.buildSlidesFromBeats(beats, { pillar: 'CONTRATOS' }, { keyword: 'PLAN' });
  assert.equal(slides.length, 3, 'debe unificar los dos cortes del mismo bloque B-roll y excluir avatar');
  assert.equal(slides[0].index, 1);
  assert.equal(slides[0].total, 3);
  assert.equal(slides[0].kicker, 'CONTRATOS');
  assert.equal(slides[0].start, 2.5);
  assert.equal(slides[0].end, 6.3);
  assert.equal(slides[0].ctaHint, 'Seguí →');
  assert.equal(slides[1].kicker, 'ERROR');
  assert.equal(slides[2].isLast, true);
  assert.equal(slides[2].pill, 'Comentá «PLAN»');
});

test('activeAvatarOverlayLayout distingue avatar completo, split inferior, split lateral y PiP', () => {
  const row = {
    clips: [
      { type: 'video', trimStart: 0, trimEnd: 3, avatar: true },
      { type: 'video', trimStart: 0, trimEnd: 3, overlayMedia: { mode: 'split', splitRatio: 0.5 } },
      { type: 'video', trimStart: 0, trimEnd: 3, overlayMedia: { mode: 'split-side' } },
      { type: 'video', trimStart: 0, trimEnd: 3, overlayMedia: { mode: 'pip-editorial' } },
      { type: 'video', trimStart: 0, trimEnd: 3 }
    ]
  };
  assert.equal(ECS.activeAvatarOverlayLayout(row, 1.0), 'full-avatar');
  assert.equal(ECS.activeAvatarOverlayLayout(row, 4.0), 'split-bottom');
  assert.equal(ECS.activeAvatarOverlayLayout(row, 7.0), 'split-side');
  assert.equal(ECS.activeAvatarOverlayLayout(row, 10.0), 'pip-editorial');
  assert.equal(ECS.activeAvatarOverlayLayout(row, 13.0), 'none');
});

test('drawFrame dibuja placas editoriales completas y deja la cara libre en tramos de avatar', () => {
  const row = {
    hook: '80% ocultan costos',
    pillar: 'CONTRATOS',
    businessName: 'Karen',
    handle: '@agenciaKSmarketing',
    clips: [
      { type: 'video', trimStart: 0, trimEnd: 2.5, avatar: true },
      { type: 'video', trimStart: 0, trimEnd: 3.5 },
      { type: 'video', trimStart: 0, trimEnd: 3.5 }
    ],
    directorPlan: {
      style: 'asistente',
      keyword: 'PLAN',
      beats: [
        { kind: 'avatar', role: 'opener', start: 0, dur: 2.5, src: 0, mediaIndex: 0 },
        { kind: 'broll', block: 0, start: 2.5, dur: 3.5, text: '80% ocultan costos. La mayoría deja cargos ocultos.' },
        { kind: 'cta', start: 6.0, dur: 3.5, text: 'El detalle paga. ¿Qué cláusulas incluís?' }
      ],
      subs: { 0: [{ start: 0, end: 2.5, text: 'Prestá atención a tu contrato' }] }
    }
  };
  ECS.attachToPlan(row, { preferredTheme: 'deep_navy_guide' });
  assert.equal(row.directorPlan.editorialMode, true);
  assert.equal(row.directorPlan.editorialThemeId, 'deep_navy_guide');

  // Frame 1: avatar hablando -> dibuja subtítulo + firma SIN contador 01 / 02 ni velo completo
  const cAv = makeMockCtx();
  assert.equal(ECS.drawFrame(cAv, row, row.directorPlan, 1.0, 1080, 1920, { businessName: 'Karen', handle: '@agenciaKSmarketing' }), true);
  const avTexts = cAv.ops.filter(o => o[0] === 'fillText').map(o => o[1]);
  assert.ok(avTexts.some(t => t.includes('contrato')), 'debe dibujar subtítulo en tramo del avatar');
  assert.ok(avTexts.some(t => t.includes('Karen')), 'debe dibujar firma de marca');
  assert.ok(!avTexts.some(t => t.includes('01 / 02')), 'no debe tapar la cara con encabezado de placa');

  // Frame 2: placa editorial 01 / 02
  const cEd = makeMockCtx();
  assert.equal(ECS.drawFrame(cEd, row, row.directorPlan, 3.2, 1080, 1920, { businessName: 'Karen', handle: '@agenciaKSmarketing' }), true);
  const edTexts = cEd.ops.filter(o => o[0] === 'fillText').map(o => o[1]);
  assert.ok(edTexts.some(t => t.includes('01 / 02')), 'debe mostrar contador de placa');
  assert.ok(edTexts.some(t => t.includes('80%')), 'debe dibujar titular destacado');
  assert.ok(edTexts.some(t => t.includes('Seguí')), 'debe incluir guía editorial inferior derecha');

  // Frame 3: cierre con pill CTA
  const cCta = makeMockCtx();
  assert.equal(ECS.drawFrame(cCta, row, row.directorPlan, 7.2, 1080, 1920, { businessName: 'Karen', handle: '@agenciaKSmarketing' }), true);
  const ctaTexts = cCta.ops.filter(o => o[0] === 'fillText').map(o => o[1]);
  assert.ok(ctaTexts.some(t => t.includes('02 / 02')), 'debe mostrar contador final');
  assert.ok(ctaTexts.some(t => t.includes('Comentá')), 'debe dibujar pill de cierre');
});

test('buildSlidesFromBeats agrega bajada de contexto desde la narración y evita preguntas cortadas con "o"', () => {
  const beats = [
    { kind: 'broll', block: 0, start: 0, dur: 4, text: 'La soledad del trader', voice: 'La soledad del trader. Sin otra mirada, cualquier duda termina en malas decisiones.' },
    { kind: 'broll', block: 1, start: 4, dur: 4, text: '¿Te sentís solo operando frente a la computadora o tenés con quién debatir tus análisis?' }
  ];
  const slides = ECS.buildSlidesFromBeats(beats, { pillar: 'TRADING' });
  assert.ok(slides[0].subline.length >= 20, `placa media debe incluir contexto, obtuvo: "${slides[0].subline}"`);
  assert.ok(!/\b(o|y|de|la|en|que)\s*$/i.test(slides[1].headline), `titular no debe cortarse con conector colgando: "${slides[1].headline}"`);
  assert.ok(slides[1].subline.includes('debatir'), `la continuación debe pasar a la bajada: "${slides[1].subline}"`);
});

test('voz gratuita femenina (Kore -> es-AR-ElenaNeural) restaurada en Director y Asistente', () => {
  const ad = fs.readFileSync(new URL('../fabrica de reels/assistant-director.js', import.meta.url), 'utf8');
  const rd = fs.readFileSync(new URL('../fabrica de reels/reel-director.js', import.meta.url), 'utf8');
  assert.match(ad, /const ASSISTANT_VOICE = 'Kore';/);
  assert.match(rd, /row\.cfg\?\.assistantVoice \|\| 'Kore'/);
});

test('copia en karen-agency-vercel/public/fabrica-de-reels está sincronizada y sintaxis válida', () => {
  for (const name of ['editorial-carousel-style.js', 'reel-director.js', 'assistant-director.js', 'director-mind.js', 'stock-niche-catalog.js', 'app.js', 'index.html']) {
    const a = fs.readFileSync(new URL(`../fabrica de reels/${name}`, import.meta.url), 'utf8');
    const b = fs.readFileSync(new URL(`../karen-agency-vercel/public/fabrica-de-reels/${name}`, import.meta.url), 'utf8');
    assert.equal(a, b, `archivo ${name} debe coincidir entre fabrica de reels y vercel public`);
  }
});

test('scheduleMotionInBreatheWindows programa hasta 3 Motion 3D sin encimar texto, CTA ni repetir ventana', () => {
  const slides = [
    { index: 1, kind: 'hook', start: 0, dur: 4.0, isLast: false },
    { index: 2, kind: 'screen', start: 4.0, dur: 4.0, isLast: false },
    { index: 3, kind: 'screen', start: 8.0, dur: 4.0, isLast: false },
    { index: 4, kind: 'cta', start: 12.0, dur: 4.0, isLast: true }
  ];
  const fxList = [
    { id: 'fx1', modelId: 'growth-curve', scale: 1.1 },
    { id: 'fx2', modelId: 'glass-metric', scale: 0.9 },
    { id: 'fx3', modelId: 'ms-versus', scale: 0.85 },
    { id: 'fx4', modelId: 'ms-steps', scale: 0.85 }
  ];
  const placed = ECS.scheduleMotionInBreatheWindows(slides, fxList, { maxCount: 3, breatheEnabled: true, holdRatio: 0.60 });
  assert.equal(placed.length, 3);
  const starts = new Set(placed.map(x => x.start));
  assert.equal(starts.size, 3, 'cada Motion 3D debe ir en su propia ventana de respiro');
  for (const fx of placed) {
    assert.equal(fx.editorialMotion, true);
    assert.ok(fx.scale <= 0.95);
    assert.ok(fx.start + fx.duration <= 12.05, 'no debe invadir la placa final CTA');
    const hostSlide = slides.find(s => fx.start >= s.start && fx.start < s.start + s.dur);
    assert.ok(hostSlide && !hostSlide.isLast);
    assert.equal(ECS.computeSlidePhase(hostSlide, fx.start + 0.05, { breatheEnabled: true, holdRatio: 0.60 }).phase, 'breathe', 'debe arrancar recién cuando la placa salió');
  }

  // Si hay más efectos que ventanas libres, NO apila dos en la misma ventana
  const oneWin = ECS.scheduleMotionInBreatheWindows([slides[0], slides[3]], fxList, { maxCount: 3, breatheEnabled: true, holdRatio: 0.60 });
  assert.equal(oneWin.length, 1);

  // Si el respiro está desactivado, no encimará Motion 3D sobre las placas
  assert.equal(ECS.scheduleMotionInBreatheWindows(slides, fxList, { breatheEnabled: false }).length, 0);
});

test('matchCloneWordSequence arma frases reales palabra por palabra normalizando tildes y fallando limpio si falta una', () => {
  const clips = [
    { clonePhrase: 'Hola', url: 'https://cdn/hola.mp4' },
    { clonePhrase: '¿Cómo estás?', url: 'https://cdn/como-estas.mp4' },
    { clonePhrase: 'Gracias', url: 'https://cdn/gracias.mp4' },
    { clonePhrase: 'por', url: 'https://cdn/por.mp4' },
    { clonePhrase: 'quedarte', url: 'https://cdn/quedarte.mp4' },
    { clonePhrase: 'hasta', url: 'https://cdn/hasta.mp4' },
    { clonePhrase: 'él', url: 'https://cdn/el.mp4' },
    { clonePhrase: 'final', url: 'https://cdn/final.mp4' }
  ];
  const open = ECS.matchCloneWordSequence('Hola como estas', clips);
  assert.equal(open.length, 2);
  assert.deepEqual(open.map(c => c.clonePhrase), ['Hola', '¿Cómo estás?']);

  const close = ECS.matchCloneWordSequence('Gracias por quedarte hasta el final', clips);
  assert.equal(close.length, 6);
  assert.equal(close[4].clonePhrase, 'él');

  assert.deepEqual(ECS.matchCloneWordSequence('Gracias por mirar hoy', clips), []);
});

test('computeSlidePhase usa ritmo ágil y el selector ofrece clone_editorial como opción separada', () => {
  const brisk = { start: 0, dur: 3.0, isLast: false };
  assert.equal(ECS.computeSlidePhase(brisk, 2.5).phase, 'breathe', 'una placa de 3s debe dejar ver el video/Motion 3D limpio');
  const html = fs.readFileSync(new URL('../fabrica de reels/index.html', import.meta.url), 'utf8');
  const matches = html.match(/value="clone_editorial"/g) || [];
  assert.ok(matches.length >= 2, 'clone_editorial debe estar disponible en ambos selectores de estilo');
});

test('conectores de Mi Clon priorizan mismo look y continuidad, recortan bordes y evitan subtítulos duplicados', () => {
  const clips = [
    { id: 'c1', url: 'https://cdn/gracias.mp4', cloneUnit: 'palabra', clonePhrase: 'Gracias', avatarLookId: 'look_a', duration: 1.2 },
    { id: 'c2', url: 'https://cdn/por.mp4', cloneUnit: 'palabra', clonePhrase: 'por', avatarLookId: 'look_a', duration: 0.9 },
    { id: 'c3', url: 'https://cdn/quedarte.mp4', cloneUnit: 'palabra', clonePhrase: 'quedarte', avatarLookId: 'look_a', duration: 1.1 },
    { id: 'c4', url: 'https://cdn/playa.mp4', cloneUnit: 'palabra', clonePhrase: 'Hola', avatarLookId: 'look_playa', duration: 1.0 }
  ];
  const graph = ECS.buildCloneConnectorGraph(clips);
  assert.equal(graph.nodes, 4);
  assert.ok(graph.totalEdges >= 2);
  assert.ok(ECS.scoreCloneTransition(clips[0], clips[1]) > ECS.scoreCloneTransition(clips[0], clips[3]), 'mismo look y secuencia real debe superar otro look');
  assert.equal(ECS.scoreCloneTransition(clips[0], clips[0]), -100, 'nunca debe repetir el mismo clip');

  const edge = ECS.computeWordClipTrim(clips[0], 1.2);
  assert.ok(edge.trimStart > 0 && edge.trimEnd < 1.2 && edge.dur >= 0.28 && edge.dur <= 1.05, 'debe recortar bordes muertos del clip de palabra');

  // drawFrame sobre clip de palabra Mi Clon NO debe dibujar subtítulo duplicado
  const row = {
    handle: '@braianiurato',
    businessName: 'tradeshare',
    directorPlan: {
      style: 'clone_editorial',
      editorialMode: true,
      beats: [{ kind: 'avatar', role: 'opener', isCloneWord: true, skipAutoSubs: true, start: 0, dur: 0.8, src: 0.1, mediaIndex: 0 }],
      subs: { 0: [{ start: 0, end: 1.2, text: 'Gracias' }] }
    }
  };
  const c = makeMockCtx();
  ECS.drawFrame(c, row, row.directorPlan, 0.3, 1080, 1920, { handle: '@braianiurato', businessName: 'tradeshare' });
  const texts = c.ops.filter(o => o[0] === 'fillText').map(o => o[1]);
  assert.ok(!texts.some(t => t.includes('Gracias')), 'no debe duplicar el subtítulo quemado del video de Mi Clon');
});

test('drawFrame registra hitBoxes editables en la vista previa para cada texto de la placa', () => {
  const row = {
    hook: '80% ocultan costos',
    pillar: 'CONTRATOS',
    businessName: 'Karen',
    handle: '@agenciaKSmarketing',
    directorPlan: {
      style: 'editorial',
      keyword: 'PLAN',
      beats: [
        { kind: 'hook', start: 0, dur: 4.5, text: '80% ocultan costos', sub: 'La mayoría deja cargos ocultos.' },
        { kind: 'cta', start: 4.5, dur: 4.0, text: 'Comentá', sub: 'Te leo.' }
      ]
    }
  };
  ECS.attachToPlan(row, { preferredTheme: 'deep_navy_guide' });
  const hb = {};
  const c = makeMockCtx();
  ECS.drawFrame(c, row, row.directorPlan, 1.0, 540, 960, { handle: '@agenciaKSmarketing', hitBoxes: hb });
  assert.ok(hb['edslide:1:headline'], 'headline debe ser editable en vista previa');
  assert.ok(hb['edslide:1:kicker'], 'kicker debe ser editable en vista previa');
  assert.ok(hb['edslide:1:subline'], 'subline debe ser editable en vista previa');
});

test('copia sincronizada incluye reel-renderer.js también', () => {
  const a = fs.readFileSync(new URL('../fabrica de reels/reel-renderer.js', import.meta.url), 'utf8');
  const b = fs.readFileSync(new URL('../karen-agency-vercel/public/fabrica-de-reels/reel-renderer.js', import.meta.url), 'utf8');
  assert.equal(a, b, 'reel-renderer.js debe coincidir entre fabrica de reels y vercel public');
});
