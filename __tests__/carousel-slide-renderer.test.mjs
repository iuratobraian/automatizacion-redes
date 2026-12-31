import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { renderEditorialCarouselSlide } from '../carousel-slide-renderer.mjs';
import { splitCarouselGridSheet } from '../carousel-grid-splitter.mjs';
import { findPendingCarouselFolders, generateAutoCarouselsForClient, isAiGeneratedCarouselFolder } from '../carousel-director.mjs';
import { buildChatgptCarouselPlan } from '../chatgpt-carousel-bot.mjs';

test('renderEditorialCarouselSlide compone placa 1080x1350 con texto editorial en español', async () => {
  const baseBuf = await sharp({
    create: { width: 1200, height: 900, channels: 4, background: { r: 34, g: 40, b: 48, alpha: 1 } }
  }).png().toBuffer();

  const out1 = await renderEditorialCarouselSlide({
    imageBuffer: baseBuf,
    brandName: 'tradeshare',
    handle: 'braianiurato',
    kicker: 'PSICOTRADING',
    headline: 'El mercado no premia al que más opera.',
    highlightWord: 'opera',
    subtext: 'Premia al que sabe esperar su escenario con disciplina.',
    slideIndex: 1,
    totalSlides: 4,
    archetype: 'editorial_magazine',
    accentColor: '#C6E832',
    textPosition: 'bottom'
  });
  assert.equal(out1.width, 1080);
  assert.equal(out1.height, 1350);
  assert.ok(out1.sizeBytes > 20_000, 'debe contener texto y degradado renderizado');

  const outLast = await renderEditorialCarouselSlide({
    imageBuffer: baseBuf,
    brandName: 'tradeshare',
    handle: 'braianiurato',
    kicker: 'CIERRE',
    headline: '¿Respetás tu stop loss?',
    subtext: 'Contanos tu experiencia en los comentarios.',
    slideIndex: 4,
    totalSlides: 4,
    archetype: 'high_trust_guide',
    accentColor: '#D8C39E',
    textPosition: 'center'
  });
  assert.equal(outLast.width, 1080);
  assert.equal(outLast.height, 1350);
  assert.ok(outLast.sizeBytes > 20_000);
});

test('splitCarouselGridSheet aplica mejora de calidad por defecto y devuelve enhanced: true', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-hd-test-'));
  try {
    const input = path.join(dir, 'grid.png');
    await sharp({
      create: { width: 1600, height: 2000, channels: 4, background: { r: 22, g: 26, b: 32, alpha: 1 } }
    }).png().toFile(input);
    const slides = await splitCarouselGridSheet(input, path.join(dir, 'out'), { startIndex: 1 });
    assert.equal(slides.length, 4);
    for (const s of slides) {
      assert.equal(s.enhanced, true);
      assert.equal(s.width, 1080);
      assert.equal(s.height, 1350);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('findPendingCarouselFolders excluye carpetas de ChatGPT y Meta AI por defecto', () => {
  assert.equal(isAiGeneratedCarouselFolder([], 'cgpt_abc'), true);
  assert.equal(isAiGeneratedCarouselFolder([], 'meta_xyz'), true);
  assert.equal(isAiGeneratedCarouselFolder([{ provider: 'chatgpt-grid-2x2' }], 'custom_1'), true);
  assert.equal(isAiGeneratedCarouselFolder([{ provider: 'cloudinary' }], 'fotos_propias_1'), false);

  const client = {
    uploads: [
      { id: 'a1', groupId: 'cgpt_1', groupName: 'ChatGPT · Demo', targetFormat: 'feed', type: 'image', url: '/a1.png' },
      { id: 'a2', groupId: 'cgpt_1', groupName: 'ChatGPT · Demo', targetFormat: 'feed', type: 'image', url: '/a2.png' },
      { id: 'm1', groupId: 'meta_1', groupName: 'Meta AI · Demo', targetFormat: 'feed', type: 'image', url: '/m1.png' },
      { id: 'm2', groupId: 'meta_1', groupName: 'Meta AI · Demo', targetFormat: 'feed', type: 'image', url: '/m2.png' },
      { id: 'p1', groupId: 'propias_1', groupName: 'Fotos sesión', targetFormat: 'feed', type: 'image', url: '/p1.png', slideOrder: 1 },
      { id: 'p2', groupId: 'propias_1', groupName: 'Fotos sesión', targetFormat: 'feed', type: 'image', url: '/p2.png', slideOrder: 2 }
    ],
    posts: []
  };
  const folders = findPendingCarouselFolders(client);
  assert.equal(folders.length, 1);
  assert.equal(folders[0].groupId, 'propias_1');
});

test('generateAutoCarouselsForClient con renderOverlays renderiza y sube cada placa propia en orden', async () => {
  const sampleBuf = await sharp({
    create: { width: 800, height: 1000, channels: 4, background: { r: 28, g: 32, b: 38, alpha: 1 } }
  }).png().toBuffer();
  const uploaded = [];
  const client = {
    businessName: 'TradeShare',
    igHandle: 'braianiurato',
    niche: 'trading',
    uploads: [
      { id: 'p2', groupId: 'ses_1', groupName: 'Sesión estudio', targetFormat: 'feed', type: 'image', url: 'https://example.com/2.png', slideOrder: 2 },
      { id: 'p1', groupId: 'ses_1', groupName: 'Sesión estudio', targetFormat: 'feed', type: 'image', url: 'https://example.com/1.png', slideOrder: 1 }
    ],
    posts: []
  };
  const created = await generateAutoCarouselsForClient(client, {
    maxPerRun: 1,
    requireAiPlan: false, // prueba la mecánica de render (sin IA en el test)
    aiRetries: 0,
    renderOverlays: true,
    loadImageFn: async () => sampleBuf,
    uploadImageFn: async (buf, fname) => {
      assert.ok(Buffer.isBuffer(buf) && buf.length > 10_000);
      const url = `https://cdn.example.com/${fname}`;
      uploaded.push(url);
      return url;
    },
    fetchImpl: async () => ({ ok: false, status: 503, text: async () => '' })
  });
  assert.equal(created.length, 1);
  assert.equal(created[0].editorialRendered, true);
  assert.equal(uploaded.length, 2);
  assert.deepEqual(created[0].mediaUrls, uploaded);
  assert.match(uploaded[0], /-01-/);
  assert.match(uploaded[1], /-02-/);
});

test('buildChatgptCarouselPlan filtra avoidTopics al elegir problemática', async () => {
  const plan = await buildChatgptCarouselPlan({
    client: { businessName: 'TradeShare', niche: 'trading' },
    problems: [
      { problem: 'Mover el stop loss por miedo', whyItHurts: 'x', debateAngle: 'y', interactionQuestion: '¿Te pasa?' },
      { problem: 'Depender de señales externas sin criterio', whyItHurts: 'x', debateAngle: 'y', interactionQuestion: '¿Te pasa?' }
    ],
    avoidTopics: ['Mover el stop loss por miedo'],
    sheets: 1,
    llmFn: async () => { throw new Error('offline'); }
  });
  assert.match(plan.problem, /señales externas/i);
});
