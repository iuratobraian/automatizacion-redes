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
