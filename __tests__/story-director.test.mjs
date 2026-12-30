import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  renderEditorialStorySlide,
  buildStorySvg,
  STORY_WIDTH,
  STORY_HEIGHT,
  STORY_LAYOUT_IDS,
  STORY_THEMES
} from '../story-slide-renderer.mjs';
import {
  pickStoryVisualRecipe,
  pickStoryTemplate,
  pickStoryBlockSlots,
  storyDailyLimitFor,
  generateDailyStoriesForClient,
  storiesNeededForToday,
  normalizePhraseKey,
  DEFAULT_STORY_BLOCK_SIZE,
  MAX_STORY_HORIZON_DAYS
} from '../story-director.mjs';

test('renderEditorialStorySlide genera PNG 1080×1920 válidos en las 12 plantillas (limpia y con foto)', async () => {
  assert.equal(STORY_LAYOUT_IDS.length, 12);
  assert.ok(STORY_THEMES.length >= 16);

  const samplePhoto = await sharp({
    create: { width: 900, height: 1600, channels: 3, background: { r: 30, g: 52, b: 78 } }
  }).jpeg().toBuffer();

  for (let i = 0; i < STORY_LAYOUT_IDS.length; i++) {
    const layout = STORY_LAYOUT_IDS[i];
    const themeId = STORY_THEMES[i % STORY_THEMES.length].id;

    const cleanOut = await renderEditorialStorySlide({
      layout,
      themeId,
      kicker: 'PSICOTRADING',
      headline: 'La paciencia paga mejor que la adrenalina.',
      subline: 'Operá el plan, no la emoción.',
      cta: '¿Te cuesta esperar?',
      brandName: 'TradeShare',
      handle: '@tradeshare',
      ruleNumber: i + 1
    });
    assert.equal(cleanOut.width, STORY_WIDTH);
    assert.equal(cleanOut.height, STORY_HEIGHT);
    assert.equal(cleanOut.visualMode, 'clean');
    assert.ok(cleanOut.sizeBytes > 10_000, `PNG limpio muy chico en ${layout}`);

    const photoOut = await renderEditorialStorySlide({
      imageBuffer: samplePhoto,
      layout,
      themeId,
      kicker: 'DINERO',
      headline: 'Proteger tu capital primero te deja jugar a largo plazo.',
      subline: 'Un paso simple cada día.',
      brandName: 'TradeShare',
      handle: '@tradeshare',
      ruleNumber: i + 1
    });
    assert.equal(photoOut.width, STORY_WIDTH);
    assert.equal(photoOut.height, STORY_HEIGHT);
    assert.equal(photoOut.visualMode, 'stock_photo');
    assert.ok(photoOut.sizeBytes > 10_000, `PNG con foto muy chico en ${layout}`);
  }
});

test('pickStoryVisualRecipe rota limpia → foto stock → plantilla del editor y evita repetir diseños', () => {
  const mem = { phrases: [], layouts: ['editorial-quote', 'minimal-luxury'], themes: ['obsidian_gold'], stockIds: [], lastVisualMode: 'clean' };
  const r1 = pickStoryVisualRecipe(mem, 0);
  assert.equal(r1.visualMode, 'stock_photo');
  assert.notEqual(r1.layout, 'editorial-quote');
  assert.notEqual(r1.layout, 'minimal-luxury');
  assert.notEqual(r1.themeId, 'obsidian_gold');

  const r2 = pickStoryVisualRecipe({ ...mem, lastVisualMode: r1.visualMode }, 1);
  assert.equal(r2.visualMode, 'template');
  assert.equal(pickStoryVisualRecipe({ ...mem, lastVisualMode: 'template' }, 2).visualMode, 'clean');
  // Con las plantillas apagadas en la cuenta vuelve a alternar solo limpia ↔ foto
  assert.equal(pickStoryVisualRecipe({ ...mem, lastVisualMode: 'stock_photo' }, 1, { templates: false }).visualMode, 'clean');
  assert.equal(pickStoryVisualRecipe({ ...mem, lastVisualMode: 'template' }, 1, { templates: false }).visualMode, 'clean');
});

test('pickStoryTemplate: no repite el set anterior ni los fondos recientes', () => {
  const mem = { layouts: ['tpl:dorado-04', 'tpl:dorado-03'] };
  for (let k = 0; k < 20; k++) {
    const t = pickStoryTemplate(mem, { headline: '¿Te pasa esto?' });
    assert.ok(!t.templateId.startsWith('dorado-'));
    assert.ok(t.templateId.endsWith('-02') || t.presetId); // pregunta → gancho (02), salvo el preset oscuro
  }
});

test('generateDailyStoriesForClient alterna modos, guarda storyMeta para estadísticas y agenda por API oficial', async () => {
  const fakePhoto = await sharp({
    create: { width: 1080, height: 1920, channels: 3, background: { r: 22, g: 36, b: 44 } }
  }).jpeg().toBuffer();

  let uploadCalls = 0;
  let stockCalls = 0;
  const client = {
    id: 'cli_test_story',
    businessName: 'Academia Focus',
    igHandle: '@academiafocus',
    niche: 'psicotrading y finanzas',
    regime: 'leve',
    posts: [],
    autoContentConfig: { storyMemory: { phrases: [], layouts: [], themes: [], stockIds: [], lastVisualMode: '' } }
  };

  // Forzar fallback local (sin LLM externo en test)
  const fakeFetch = async () => { throw new Error('sin red en test'); };

  const { createdPosts, nextMemory } = await generateDailyStoriesForClient(client, {
    count: 4,
    approvalStatus: 'scheduled',
    fetchImpl: fakeFetch,
    stockFetcher: async () => {
      stockCalls++;
      return { buffer: fakePhoto, stockId: `pexels-test-${stockCalls}`, stockSource: 'pexels', stockUrl: 'https://images.pexels.com/test.jpg' };
    },
    uploadImageFn: async (buf, fname) => {
      uploadCalls++;
      assert.ok(Buffer.isBuffer(buf) && buf.length > 10_000);
      assert.match(fname, /^story-auto-.*\.png$/);
      return `https://cdn.example.com/${fname}`;
    }
  });

  assert.equal(createdPosts.length, 4);
  assert.equal(uploadCalls, 4);
  assert.deepEqual(createdPosts.map(p => p.storyMeta.visualMode), ['clean', 'stock_photo', 'template', 'clean']);
  assert.ok(createdPosts[2].storyMeta.templateId);
  assert.match(createdPosts[2].storyMeta.layoutId, /^tpl:/);

  for (const p of createdPosts) {
    assert.equal(p.type, 'story');
    assert.equal(p.format, 'story');
    assert.equal(p.publishVia, 'meta_api');
    assert.equal(p.autoPublish, true);
    assert.ok(p.scheduledAt);
    assert.ok(p.storyMeta.layoutId);
    assert.ok(p.storyMeta.themeId);
    assert.ok(!/desliz[aá]|guard[aá] este carrusel/i.test(p.title));
  }

  assert.equal(nextMemory.phrases.length, 4);
  assert.equal(nextMemory.stockIds.length, 1);
  assert.equal(nextMemory.lastVisualMode, 'clean');
  assert.equal(normalizePhraseKey('¡Paciencia, foco y plan!'), 'paciencia foco y plan');
});

test('buildStorySvg preserva espacios explícitos entre palabras cuando hay palabra destacada', () => {
  const svg = buildStorySvg({
    layout: 'minimal-luxury',
    themeId: 'deep_navy_guide',
    kicker: 'MENTALIDAD',
    headline: 'La disciplina te lleva adonde la motivación no siempre llega.',
    subline: 'Hacé lo mínimo incluso los días difíciles.'
  });
  assert.match(svg, /xml:space="preserve"/);
  assert.match(svg, /&#160;/);
});

test('pickStoryBlockSlots respeta límite de 2/día (reparte bloque de 4 en 2 días) y tope de 3 meses', () => {
  assert.equal(DEFAULT_STORY_BLOCK_SIZE, 4);
  assert.equal(MAX_STORY_HORIZON_DAYS, 90);
  const now = Date.parse('2026-12-28T23:39:00.000Z'); // 20:39 AR
  const client2 = { plan: { storiesPerDay: 2 }, posts: [] };
  assert.equal(storyDailyLimitFor(client2), 2);
  const slots = pickStoryBlockSlots(client2, 4, { now });
  assert.equal(slots.length, 4);

  const byDay = new Map();
  for (const iso of slots) {
    const day = new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
    const hhmm = new Date(iso).toLocaleTimeString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hour12: false });
    byDay.set(day, [...(byDay.get(day) || []), hhmm]);
  }
  assert.equal(byDay.size, 2, 'bloque de 4 con límite 2/día debe repartirse en 2 días');
  for (const [day, hours] of byDay.entries()) {
    assert.deepEqual(hours, ['10:30', '19:30'], `horarios pico incorrectos en ${day}: ${hours.join(', ')}`);
  }

  // Llenar 90 días completos con 2 historias por día → debe frenar en 0
  const fullPosts = [];
  for (let d = 0; d < MAX_STORY_HORIZON_DAYS; d++) {
    const day = new Date(now + d * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
    fullPosts.push(
      { id: `f_${d}_1`, type: 'story', status: 'scheduled', scheduledAt: `${day}T10:30:00-03:00` },
      { id: `f_${d}_2`, type: 'story', status: 'scheduled', scheduledAt: `${day}T19:30:00-03:00` }
    );
  }
  const fullClient = { plan: { storiesPerDay: 2 }, posts: fullPosts };
  assert.equal(storiesNeededForToday(fullClient, { now }), 0);
  assert.deepEqual(pickStoryBlockSlots(fullClient, 4, { now }), []);
});

test('storiesNeededForToday mantiene un bloque por delante cuando hay lugar en los próximos 3 meses', () => {
  const now = Date.parse('2026-12-28T12:00:00.000Z');
  const isoToday = new Date(now).toISOString();
  const client = {
    regime: 'leve', // 3/día → el bloque de 4 se reparte entre hoy y mañana
    posts: [
      { id: 's1', type: 'story', status: 'scheduled', scheduledAt: isoToday },
      { id: 's2', type: 'story', status: 'published', publishedAt: isoToday }
    ]
  };
  assert.equal(storiesNeededForToday(client, { now }), 4);
});
