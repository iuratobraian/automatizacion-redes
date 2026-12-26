import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { normalizeReview, qualityDecision } from '../gemini-growth.mjs';

const require = createRequire(import.meta.url);
const Premium = require('../fabrica de reels/premium-production.js');
const SRT = require('../fabrica de reels/subtitles.js');

function makeMemStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k)
  };
}

test('Producción Premium: 6 arquetipos y rotación anti-repetición en lote consecutivo', () => {
  assert.equal(Premium.ARCHETYPE_IDS.length, 6);
  const mem = Premium.createMemoryStore(makeMemStorage());
  const chosen = [];
  const sampleScripts = [
    { id: 'r1', contentTypeCode: 'B', hook: 'Cómo ordenar tu agenda en 3 pasos' },
    { id: 'r2', contentTypeCode: 'C', hook: 'Mito: publicar todos los días vende más' },
    { id: 'r3', contentTypeCode: 'F', hook: 'Mirá cómo funciona nuestro servicio' },
    { id: 'r4', contentTypeCode: 'G', hook: 'La historia real detrás de este cambio' },
    { id: 'r5', contentTypeCode: 'E', hook: 'Cuando el cliente dice que lo hace solo' },
    { id: 'r6', contentTypeCode: 'A', hook: 'Por qué tu estrategia frena las consultas' }
  ];

  for (const row of sampleScripts) {
    const arch = Premium.inferArchetype(row, { niche: 'marketing' }, mem);
    chosen.push(arch.id);
    mem.record({
      id: row.id,
      archetype: arch.id,
      palette: arch.palettes[0],
      subtitleStyle: arch.subtitleStyle,
      musicTrackId: arch.musicTracks[0],
      clipFingerprints: [`pixabay:${row.id}`]
    });
  }

  for (let i = 1; i < chosen.length; i++) {
    assert.notEqual(chosen[i], chosen[i - 1], 'No debe repetir arquetipo en reels consecutivos');
  }
  assert.ok(new Set(chosen).size >= 4, 'Debe variar entre múltiples arquetipos en el lote');
});

test('Arquitectura de 6 etapas: extrae HOOK → PUENTE → PROBLEMA → DESARROLLO → ENTREGA → CTA y filtra relleno', () => {
  const row = {
    id: 'test-6-stages',
    hook: '¿Publicás todas las semanas pero tus clientes no aparecen?',
    bridge: 'No es el algoritmo ni falta de constancia.',
    problem: 'Si subís solo fotos de precios, le hablás únicamente a quien ya te conoce.',
    development: 'Primero dividí tu contenido en atracción y confianza. Segundo respondé dudas reales del rubro.',
    delivery: 'Armá 3 piezas semanales: un problema real, un caso práctico y una oferta clara.',
    cta: 'Guardá este video y aplicá este orden hoy.',
    messages: ['Por qué aparece y qué costo tiene', 'Qué conviene revisar primero']
  };

  const nav = Premium.parseNarrativeArchitecture(row, null, Premium.ARCHETYPES.autoridad);
  const stageNames = nav.stages.map(s => s.stage);
  assert.equal(stageNames[0], 'HOOK');
  assert.ok(stageNames.includes('PUENTE'));
  assert.ok(stageNames.includes('PROBLEMA'));
  assert.ok(stageNames.includes('DESARROLLO'));
  assert.ok(stageNames.includes('ENTREGA'));
  assert.equal(stageNames[stageNames.length - 1], 'CTA');

  const allText = nav.stages.map(s => s.narration).join(' ');
  assert.doesNotMatch(allText, /qué costo tiene|revisar primero/i);
  assert.ok(nav.deliveryStart > nav.hookEnd);
});

test('Selección semántica de escenas: búsquedas por etapa y rechazo de clips repetidos/baja res/artificiales', () => {
  const mem = Premium.createMemoryStore(makeMemStorage());
  mem.record({ id: 'prev', clipFingerprints: ['pixabay:999'] });

  const qProb = Premium.buildStageVisualQueries(
    { stage: 'PROBLEMA', narration: 'Perdés clientes en tu tienda por responder tarde', visualIntent: 'relatable_pain' },
    {},
    { niche: 'marketing' }
  );
  const qEnt = Premium.buildStageVisualQueries(
    { stage: 'ENTREGA', narration: 'Organizá tu equipo y respondé con claridad', visualIntent: 'solution_clarity' },
    {},
    { niche: 'marketing' }
  );
  assert.notDeepEqual(qProb, qEnt);

  assert.equal(Premium.scoreVisualCandidate({ id: 999, width: 1080, height: 1920, duration: 8, tags: 'office' }, {}, mem).ok, false);
  assert.equal(Premium.scoreVisualCandidate({ id: 100, width: 480, height: 854, duration: 8, tags: 'office' }, {}, mem).ok, false);
  assert.equal(Premium.scoreVisualCandidate({ id: 101, width: 1080, height: 1920, duration: 1.5, tags: 'office' }, {}, mem).ok, false);
  assert.equal(Premium.scoreVisualCandidate({ id: 102, width: 1080, height: 1920, duration: 8, tags: '3d cartoon render logo' }, {}, mem).ok, false);

  const good = Premium.scoreVisualCandidate({ id: 200, width: 1080, height: 1920, duration: 8, tags: 'cinematic close up person studio natural light', isClientMedia: true }, {}, mem, 'studio person');
  assert.equal(good.ok, true);
  assert.ok(good.score >= 85);
});

test('Subtítulos editoriales: resaltado selectivo (1-2 palabras) y cueDetailAt', () => {
  const picked = SRT.pickImportantWords('Ordená tu proceso en pasos claros antes de escalar', { max: 1 });
  assert.equal(picked.size, 1);
  assert.ok(!picked.has('tu') && !picked.has('en') && !picked.has('de'));

  const cues = [
    { start: 0, end: 2.5, text: 'Ordená tu proceso' },
    { start: 2.5, end: 5.0, text: 'Antes de escalar' }
  ];
  const detail = SRT.cueDetailAt(cues, 0.07);
  assert.ok(detail);
  assert.equal(detail.text, 'Ordená tu proceso');
  assert.ok(detail.enterP > 0 && detail.enterP < 1);
});

test('Control de Calidad y Auto-Reparación: detecta defectos (<8) y repara hasta >= 8/10', () => {
  const mem = Premium.createMemoryStore(makeMemStorage());
  mem.record({
    id: 'old-1',
    archetype: 'autoridad',
    palette: 'emerald-gold',
    subtitleStyle: 'authority-pill',
    musicTrackId: 'corporativo-limpio',
    clipFingerprints: ['pixabay:rep']
  });

  const nav = Premium.parseNarrativeArchitecture({
    id: 'bad-1',
    hook: '¿Perdés consultas por falta de claridad?',
    bridge: 'No es falta de alcance.',
    problem: 'Tu cliente entra y no entiende qué ofrecés.',
    development: 'Mostrá primero el problema y luego el proceso.',
    delivery: 'Escribí en una línea qué resolvés y cómo contactarte.',
    cta: 'Guardá este video'
  }, null, Premium.ARCHETYPES.autoridad);

  const defective = {
    row: { id: 'bad-1', hook: '¿Perdés consultas por falta de claridad?', cfg: { archetype: 'autoridad', palette: 'emerald-gold', subtitleStyle: 'authority-pill' }, directorPlan: {} },
    narrative: nav,
    clips: [
      { type: 'video', mediaIndex: 0, trimStart: 0, trimEnd: 7.5, transition: 'whip-pan', fingerprint: 'pixabay:rep', cameraMotion: 'static' }
    ],
    design: { fx: [], dyn: [{ id: 'd1', kind: 'cta', text: 'Guardá' }], sfx: [] },
    subtitles: [],
    musicTrackId: 'corporativo-limpio',
    mix: { video: 0.3, music: 0.9, voice: 1 },
    hasVoice: true,
    handle: '@marca',
    hitBoxes: { subtitle: { x: 100, y: 500, w: 300, h: 60 }, 'dynamicfx:f1': { x: 120, y: 490, w: 260, h: 90 } }
  };

  const before = Premium.evaluateProduction({ ...defective, memory: mem });
  assert.equal(before.passed, false);
  assert.ok(before.scores.overall < 8);
  assert.ok(before.failedCriteria.length >= 3);

  const fixed = Premium.repairAndVerify(defective, { memory: mem, subtitlesApi: SRT });
  assert.equal(fixed.evaluation.passed, true, `Debió aprobar >=8/10, fallaron: ${JSON.stringify(fixed.evaluation.failedCriteria)}`);
  assert.ok(fixed.evaluation.average >= 8);
  assert.ok(fixed.clips.length >= 2, 'El plano largo de 7.5s debió dividirse');
  assert.ok(fixed.subtitles.length > 0, 'Debió regenerar subtítulos');
  assert.ok(fixed.evaluation.repairsApplied.length >= 3);
});

test('gemini-growth: qualityDecision exige >= 8 en scores10 cuando está presente y mantiene compatibilidad previa', () => {
  const gate = { minScore: 80, autoApprove: true, autoApproveScore: 85 };
  const bad10 = normalizeReview({
    score: 85,
    publishable: true,
    scores10: { hook: 9, sceneQuality: 7.5, creativity: 8, rhythm: 8, retention: 8, motionGraphics: 8, subtitles: 8, sound: 8, narrativeCoherence: 8, overall: 8 }
  });
  assert.equal(qualityDecision(bad10, gate), 'redo');

  const good10 = normalizeReview({
    score: 88,
    publishable: true,
    scores10: { hook: 9, sceneQuality: 8.5, creativity: 8.5, rhythm: 8.5, retention: 9, motionGraphics: 8, subtitles: 8.5, sound: 8.5, narrativeCoherence: 9, overall: 8.7 }
  });
  assert.equal(qualityDecision(good10, gate), 'approve');
});

test('Subtítulos por etapas: sin duplicar HOOK/CTA, ritmo <= 24 chars/s y auto-reparación de subtítulos rápidos', () => {
  const nav = Premium.parseNarrativeArchitecture({
    id: 'subs-pace',
    hook: '¿Perdés consultas todas las semanas por no ordenar tu perfil?',
    bridge: 'No es culpa del algoritmo ni de la hora en que subís tus videos.',
    problem: 'Cuando el visitante entra y no entiende qué resolvés en tres segundos, se va.',
    development: 'Primero definí tu propuesta en una frase concreta. Segundo ordená tus destacados.',
    delivery: 'Armá tres piezas semanales: un problema frecuente, un caso real y una invitación directa.',
    cta: 'Guardá este reel para aplicarlo hoy mismo.'
  }, null, Premium.ARCHETYPES.autoridad);

  const cues = Premium.buildSubtitlesFromStages(nav, nav.total, SRT);
  assert.ok(cues.length >= 4);
  assert.ok(cues.every(c => c.stage !== 'HOOK' && c.stage !== 'CTA'), 'No debe duplicar HOOK ni CTA en subtítulos');
  for (const c of cues) {
    const rate = c.text.length / Math.max(0.2, c.end - c.start);
    assert.ok(rate <= 24, `Cue demasiado rápido (${rate.toFixed(1)} chars/s): "${c.text}"`);
  }

  const mem = Premium.createMemoryStore(makeMemStorage());
  const repaired = Premium.repairAndVerify({
    row: { id: 'fast-subs', hook: '¿Perdés consultas?', cfg: { archetype: 'autoridad' }, directorPlan: { strategicSilence: { start: 3, dur: 0.3 } } },
    narrative: nav,
    clips: nav.stages.map((s, k) => ({ type: 'video', mediaIndex: k % 2, trimStart: 0, trimEnd: Math.min(3.8, s.dur), transition: k % 2 === 0 ? 'crossfade' : 'none', fingerprint: `clip:${k}` })),
    design: { fx: [], dyn: [{ id: 'd1', kind: 'cta', text: 'Guardalo' }], sfx: [{ id: 's1', preset: 'whoosh-deep', time: 0.03 }] },
    subtitles: [{ start: 2, end: 2.5, text: 'Este texto es muchísimo más largo de lo que entra en medio segundo' }],
    musicTrackId: 'minimal-tech',
    mix: { video: 0.25, music: 0.28, voice: 1 },
    hasVoice: false,
    handle: '@karenstudio'
  }, { memory: mem, subtitlesApi: SRT });

  assert.equal(repaired.evaluation.passed, true);
  assert.ok(repaired.subtitles.every(c => c.text.length / Math.max(0.2, c.end - c.start) <= 24));
});

test('WordBoundary y Hook visual: fromWordTimings, makeVisualHookHeadline y alignStagesToWordTimings', () => {
  const cues = SRT.fromWordTimings([
    { text: 'Invertís', start: 0.1, end: 0.5 },
    { text: 'en', start: 0.52, end: 0.65 },
    { text: 'anuncios', start: 0.68, end: 1.1 },
    { text: 'y', start: 1.12, end: 1.2 },
    { text: 'no', start: 1.7, end: 1.9 },
    { text: 'llegan', start: 1.92, end: 2.3 },
    { text: 'mensajes.', start: 2.32, end: 2.8 }
  ], 4);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'Invertís en anuncios y');
  assert.equal(cues[1].text, 'no llegan mensajes.');

  const h = Premium.makeVisualHookHeadline('Invertís dinero en publicidad en Meta Ads pero los mensajes de WhatsApp nunca llegan', 9);
  assert.ok(!h.endsWith('…') && !h.endsWith('...'));
  assert.ok(h.split(/\s+/).length <= 9);

  const nav = Premium.parseNarrativeArchitecture({
    id: 'wb-sync',
    hook: 'Invertís en anuncios y no llegan mensajes.',
    problem: 'Tu anuncio apunta a todos.',
    delivery: 'Segmentá por intención real.',
    cta: 'Guardá este video.'
  }, null, Premium.ARCHETYPES.autoridad);
  const wt = [
    { text: 'Invertís', start: 0.05, end: 0.4 },
    { text: 'en', start: 0.42, end: 0.5 },
    { text: 'anuncios', start: 0.52, end: 0.9 },
    { text: 'y', start: 0.92, end: 1.0 },
    { text: 'no', start: 1.02, end: 1.15 },
    { text: 'llegan', start: 1.17, end: 1.5 },
    { text: 'mensajes', start: 1.52, end: 2.1 },
    { text: 'Tu', start: 2.4, end: 2.55 },
    { text: 'anuncio', start: 2.57, end: 2.95 },
    { text: 'apunta', start: 2.97, end: 3.3 },
    { text: 'a', start: 3.32, end: 3.4 },
    { text: 'todos', start: 3.42, end: 3.9 },
    { text: 'Segmentá', start: 4.3, end: 4.8 },
    { text: 'por', start: 4.82, end: 5.0 },
    { text: 'intención', start: 5.02, end: 5.5 },
    { text: 'real', start: 5.52, end: 5.9 }
  ];
  Premium.alignStagesToWordTimings(nav, wt, 8.2);
  assert.ok(nav.hookEnd >= 2.1 && nav.hookEnd <= 2.4);
  assert.ok(nav.deliveryStart >= 4.0);
  assert.ok(nav.total >= 8.2);
});

test('assembleMontageClips: respeta duración real en videos cortos y cubre todo narrative.total', () => {
  const nav = Premium.parseNarrativeArchitecture({
    id: 'short-clips',
    hook: '¿Tu video se corta en gris?',
    problem: 'Cuando un clip excede su duración real queda un hueco vacío.',
    development: 'Ajustar trimEnd al límite real y repetir tomas cubre el reel completo.',
    delivery: 'Revisá los cortes en la línea de tiempo multipista.',
    cta: 'Guardá este tip'
  }, null, Premium.ARCHETYPES.autoridad);
  const shortSources = [
    { type: 'video', mediaIndex: 0, duration: 1.6, trimStartOffset: 0, fingerprint: 'short:0' },
    { type: 'video', mediaIndex: 1, duration: 1.9, trimStartOffset: 0, fingerprint: 'short:1' }
  ];
  const clips = Premium.assembleMontageClips(shortSources, Premium.ARCHETYPES.autoridad, nav);
  assert.ok(clips.length > 0);
  for (const c of clips) {
    const srcDur = shortSources[c.mediaIndex].duration;
    assert.ok(c.trimStart >= 0);
    assert.ok(c.trimEnd <= srcDur - 0.3, `trimEnd (${c.trimEnd}) excede duración real (${srcDur})`);
    assert.ok(c.trimEnd > c.trimStart);
  }
  const totalCovered = clips.reduce((s, c) => s + (c.trimEnd - c.trimStart), 0);
  assert.ok(totalCovered >= nav.total - 0.25, `totalCovered (${totalCovered}) menor que nav.total (${nav.total})`);
});

test('parseNarrativeArchitecture: orden dinámico de etapas y tiempos recalculados', () => {
  const ND = require('../fabrica de reels/narrative-director.js');
  const prevND = globalThis.NarrativeDirector;
  globalThis.NarrativeDirector = ND;
  try {
    const base = {
      bridge: 'Muchos piensan que hay que subir más videos.',
      problem: 'Respondés tarde y el cliente se va a otro lado.',
      development: 'Primero armás una guía breve. Segundo automatizás el saludo.',
      delivery: 'Contestá en menos de 5 minutos con respuestas guardadas.',
      cta: 'Guardá este reel para aplicarlo hoy.'
    };

    const comNav = Premium.parseNarrativeArchitecture(
      { ...base, id: 'ord-com', hook: 'Reservá tu turno con 20% de descuento este mes' },
      null,
      Premium.ARCHETYPES.comercial
    );
    assert.equal(comNav.videoType, 'comercial');
    const comNames = comNav.stages.map(s => s.stage);
    assert.equal(comNames[0], 'HOOK');
    assert.equal(comNames[1], 'ENTREGA');
    assert.equal(comNames[comNames.length - 1], 'CTA');
    assert.equal(comNav.deliveryStart, comNav.hookEnd);
    assert.equal(comNav.total, comNav.stages[comNav.stages.length - 1].end);

    const storyNav = Premium.parseNarrativeArchitecture(
      { ...base, id: 'ord-story', hook: 'Hace 3 años empecé con el local vacío' },
      null,
      Premium.ARCHETYPES.storytelling
    );
    assert.equal(storyNav.videoType, 'storytelling');
    const storyNames = storyNav.stages.map(s => s.stage);
    assert.ok(storyNames.indexOf('DESARROLLO') < storyNames.indexOf('PROBLEMA'));
    assert.ok(storyNames.indexOf('PROBLEMA') < storyNames.indexOf('ENTREGA'));

    const opNav = Premium.parseNarrativeArchitecture(
      { ...base, id: 'ord-op', hook: 'El mito de publicar todos los días' },
      null,
      Premium.ARCHETYPES.editorial
    );
    assert.equal(opNav.videoType, 'opinion');
    const opNames = opNav.stages.map(s => s.stage);
    assert.ok(opNames.indexOf('PROBLEMA') < opNames.indexOf('PUENTE'));

    // Verificar contigüidad temporal tras reordenar
    for (const nav of [comNav, storyNav, opNav]) {
      assert.equal(nav.stages[0].start, 0);
      for (let k = 1; k < nav.stages.length; k++) {
        assert.ok(Math.abs(nav.stages[k].start - nav.stages[k - 1].end) < 0.02);
      }
      assert.equal(nav.ctaStart, nav.stages[nav.stages.length - 1].start);
    }
  } finally {
    if (prevND === undefined) delete globalThis.NarrativeDirector;
    else globalThis.NarrativeDirector = prevND;
  }
});

test('resolveCtaAction: delega en NarrativeDirector y preserva pregunta, palabra clave e interactionType', () => {
  const ND = require('../fabrica de reels/narrative-director.js');
  const prevND = globalThis.NarrativeDirector;
  globalThis.NarrativeDirector = ND;
  try {
    const kw = Premium.resolveCtaAction({ commentKeyword: 'PLAN', gift: 'Plantilla semanal', cta: 'Seguinos para más' }, '@marca');
    assert.equal(kw.interactionType, 'palabra-clave');
    assert.equal(kw.variant, 'regalo');
    assert.equal(kw.keyword, 'PLAN');
    assert.match(kw.text, /PLAN/);

    const poll = Premium.resolveCtaAction({ interaction: 'encuesta', question: '¿Reels cortos o largos?' }, '@marca');
    assert.equal(poll.interactionType, 'encuesta');
    assert.equal(poll.variant, 'pregunta');
    assert.equal(poll.text, '¿Reels cortos o largos?');
    assert.doesNotMatch(poll.text, /seguinos para más/i);

    const dm = Premium.resolveCtaAction({ interaction: 'dm', cta: 'Escribinos para tu auditoría' }, '@marca');
    assert.equal(dm.interactionType, 'dm');
    assert.equal(dm.variant, 'dm');
    assert.match(dm.sub, /@marca/);
  } finally {
    if (prevND === undefined) delete globalThis.NarrativeDirector;
    else globalThis.NarrativeDirector = prevND;
  }
});

test('ensureQualityBeforeExport: respeta renderReady sin re-armar el reel', async () => {
  let refreshed = false;
  const prodRow = { id: 'rr-1', hook: 'No me toques', production: { renderReady: true }, clips: [{ mediaIndex: 0, trimStart: 0, trimEnd: 3 }] };
  const dirRow = { id: 'rr-2', hook: 'Tampoco me toques', directorPlan: { renderReady: true, premium: true }, clips: [{ mediaIndex: 0, trimStart: 0, trimEnd: 4 }] };
  const prevBridge = globalThis.__reelsDirectorBridge;
  globalThis.__reelsDirectorBridge = {
    row: i => (i === 0 ? prodRow : i === 1 ? dirRow : null),
    refresh: () => { refreshed = true; }
  };
  try {
    const r1 = await Premium.ensureQualityBeforeExport(0);
    const r2 = await Premium.ensureQualityBeforeExport(1);
    assert.deepEqual(r1, { ok: true, kept: true });
    assert.deepEqual(r2, { ok: true, kept: true });
    assert.equal(refreshed, false);
    assert.equal(prodRow.clips.length, 1);
    assert.equal(dirRow.clips.length, 1);
  } finally {
    if (prevBridge === undefined) delete globalThis.__reelsDirectorBridge;
    else globalThis.__reelsDirectorBridge = prevBridge;
  }
});
