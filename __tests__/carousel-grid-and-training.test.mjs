import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { splitCarouselGridSheet } from '../carousel-grid-splitter.mjs';
import {
  buildTrainedSystemPrompt,
  EDITORIAL_CAROUSEL_ARCHETYPES,
  pickEditorialArchetype,
  getRecentLearnedRules
} from '../agency-ai-bible.mjs';
import { buildChatgptCarouselPlan, buildGridSheetPrompt } from '../chatgpt-carousel-bot.mjs';
import { META_CAROUSEL_LIMIT_RE, parseMetaCarouselStdout, parseMetaCarouselLimitLine } from '../meta-ai-carousel-bot.mjs';

test('splitCarouselGridSheet corta una grilla 2x2 en 4 placas 1080x1350 en orden exacto sin bordes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-grid-test-'));
  try {
    // Creamos una imagen 2000x2500 con 4 cuadrantes de colores puros y una cruz blanca divisoria de 20px
    const w = 2000;
    const h = 2500;
    const halfW = 1000;
    const halfH = 1250;
    const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${halfW}" height="${halfH}" fill="#ff0000"/>
      <rect x="${halfW}" y="0" width="${halfW}" height="${halfH}" fill="#00ff00"/>
      <rect x="0" y="${halfH}" width="${halfW}" height="${halfH}" fill="#0000ff"/>
      <rect x="${halfW}" y="${halfH}" width="${halfW}" height="${halfH}" fill="#ffff00"/>
      <rect x="${halfW - 10}" y="0" width="20" height="${h}" fill="#ffffff"/>
      <rect x="0" y="${halfH - 10}" width="${w}" height="20" fill="#ffffff"/>
    </svg>`;
    const input = path.join(dir, 'sheet.png');
    await sharp(Buffer.from(svg)).png().toFile(input);

    const outDir = path.join(dir, 'out');
    const slides = await splitCarouselGridSheet(input, outDir, { startIndex: 1 });
    assert.equal(slides.length, 4);
    const expectedRgb = [
      [255, 0, 0],     // 1: top-left (rojo)
      [0, 255, 0],     // 2: top-right (verde)
      [0, 0, 255],     // 3: bottom-left (azul)
      [255, 255, 0]    // 4: bottom-right (amarillo)
    ];
    for (let i = 0; i < 4; i++) {
      const s = slides[i];
      assert.equal(s.slide, i + 1);
      assert.equal(s.width, 1080);
      assert.equal(s.height, 1350);
      assert.ok(fs.existsSync(s.file));
      const { data, info } = await sharp(s.file).raw().toBuffer({ resolveWithObject: true });
      assert.equal(info.width, 1080);
      assert.equal(info.height, 1350);
      // Revisar centro y borde (si la cruz blanca se hubiera colado, los bordes serían blancos 255,255,255)
      const ch = info.channels;
      const sample = (x, y) => {
        const off = (y * info.width + x) * ch;
        return [data[off], data[off + 1], data[off + 2]];
      };
      assert.deepEqual(sample(540, 675), expectedRgb[i], `color central placa ${i + 1}`);
      assert.deepEqual(sample(5, 5), expectedRgb[i], `borde sup-izq limpio placa ${i + 1}`);
      assert.deepEqual(sample(1074, 1344), expectedRgb[i], `borde inf-der limpio placa ${i + 1}`);
    }

    // Hoja 2 debe numerar 5..8
    const sheet2 = await splitCarouselGridSheet(input, outDir, { startIndex: 5 });
    assert.deepEqual(sheet2.map(s => s.slide), [5, 6, 7, 8]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('agency-ai-bible entrena todos los roles con reglas anti-humo y aprendizajes vivos', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-bible-test-'));
  try {
    const evoPath = path.join(dir, 'evo.json');
    fs.writeFileSync(evoPath, JSON.stringify({
      version: 1,
      events: [
        { kind: 'viral_intelligence', niche: 'trading', summary: 'Gana la psicología del riesgo', hooks: ['Dejá de mover el stop loss'] },
        { kind: 'director', niche: 'trading', improvement: 'Acortar apertura a menos de 2 segundos' }
      ]
    }));
    const rules = getRecentLearnedRules({ niche: 'trading', evolutionPath: evoPath });
    assert.ok(rules.length >= 2);
    assert.ok(rules.some(r => r.includes('stop loss')));

    const roles = ['carousel_grid', 'carousel_director', 'viral_researcher', 'niche_problems', 'stock_curator', 'director_mentor', 'dm_assistant', 'prospect_outreach'];
    for (const r of roles) {
      const p = buildTrainedSystemPrompt(r, { niche: 'trading', evolutionPath: evoPath });
      assert.ok(p.includes('PROHIBIDO'), `${r} debe incluir prohibiciones`);
      assert.ok(p.includes('Hola a todos'), `${r} debe prohibir saludos corporativos`);
      assert.ok(p.includes('stop loss'), `${r} debe inyectar aprendizaje vivo`);
    }
    assert.equal(EDITORIAL_CAROUSEL_ARCHETYPES.length, 4);
    assert.equal(pickEditorialArchetype('trading', 'contrast_80_20').id, 'contrast_80_20');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('buildChatgptCarouselPlan arma 1 hoja (4 placas) y 2 hojas (8 placas) con texto en español', async () => {
  const plan4 = await buildChatgptCarouselPlan({
    client: { businessName: 'TradeShare', igHandle: 'braianiurato', niche: 'trading' },
    problems: [{ problem: 'Mover el stop loss por miedo', whyItHurts: 'Multiplica pérdidas', debateAngle: 'Plan vs emoción', interactionQuestion: '¿Te pasa seguido?' }],
    sheets: 1,
    archetype: 'contrast_80_20',
    llmFn: async () => ({
      parsed: {
        topic: '80% esperando vs 20% operando',
        problem: 'Sobreoperar por ansiedad',
        caption: 'No gana el que más opera.',
        hashtags: '#trading #disciplina',
        slides: [
          { slide: 1, kicker: 'TRADING REAL', headline: '80% esperando. 20% operando.', subline: 'Por qué operar de más vacía tu cuenta.' },
          { slide: 2, kicker: 'EL ERROR', headline: 'Buscás entradas donde no hay', subline: 'La ansiedad te hace regalar el stop loss.' },
          { slide: 3, kicker: 'LA REGLA', headline: 'Esperá tu escenario exacto', subline: 'Una buena entrada vale más que diez forzadas.' },
          { slide: 4, kicker: '¿Y VOS?', headline: '¿Cuántas veces operás por día?', subline: 'Te leo abajo sin filtro.' }
        ]
      }
    })
  });
  assert.equal(plan4.sheets.length, 1);
  assert.equal(plan4.slides.length, 4);
  assert.equal(plan4.archetype, 'contrast_80_20');
  assert.match(plan4.sheets[0].gridPrompt, /CUADRÍCULA EXACTA DE 2×2/i);
  assert.match(plan4.sheets[0].gridPrompt, /ARRIBA-IZQUIERDA/);
  assert.match(plan4.sheets[0].gridPrompt, /ABAJO-DERECHA/);
  assert.match(plan4.sheets[0].gridPrompt, /80% esperando\. 20% operando\./);
  assert.match(plan4.sheets[0].gridPrompt, /Deslizá →/);

  const plan8 = await buildChatgptCarouselPlan({
    client: { businessName: 'TradeShare', niche: 'trading' },
    problems: [],
    sheets: 2,
    llmFn: async () => { throw new Error('offline'); }
  });
  assert.equal(plan8.sheets.length, 2);
  assert.equal(plan8.slides.length, 8);
  assert.match(plan8.sheets[1].gridPrompt, /hoja 2\/2/i);
  assert.match(buildGridSheetPrompt({ sheetIndex: 1, totalSheets: 1, totalSlides: 4, slides: plan4.slides }), /01\/04/);
});

test('meta-ai-carousel-bot exporta parsers y regex de límite diario', () => {
  assert.deepEqual(parseMetaCarouselStdout('IMAGE:{"slide":3,"file":"/tmp/slide-3.png","headline":"Clave","sizeBytes":54000}'), {
    slide: 3, file: '/tmp/slide-3.png', headline: 'Clave', sizeBytes: 54000
  });
  assert.equal(parseMetaCarouselLimitLine('LIMIT:{"message":"Límite diario alcanzado"}'), 'Límite diario alcanzado');
  assert.match('Llegaste al límite diario de imágenes', META_CAROUSEL_LIMIT_RE);
});

test('splitCarouselGridSheet usa contain en hojas cuadradas 1:1 para no cortar texto', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-sq-test-'));
  try {
    const input = path.join(dir, 'sq.png');
    await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 20, g: 24, b: 32, alpha: 1 } } }).png().toFile(input);
    const out = await splitCarouselGridSheet(input, path.join(dir, 'out'), { startIndex: 1 });
    assert.equal(out.length, 4);
    assert.equal(out[0].width, 1080);
    assert.equal(out[0].height, 1350);
    assert.equal(out[0].fitMode, 'contain');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('findPendingCarouselFolders ordena placas 01..04 aunque vengan invertidas por unshift', async () => {
  const { findPendingCarouselFolders } = await import('../carousel-director.mjs');
  const folders = findPendingCarouselFolders({
    uploads: [
      { id: '4', groupId: 'cgpt_1', groupName: 'Test', targetFormat: 'feed', type: 'image', url: '/4.png', slideOrder: 4, filename: 'cgpt-04.png' },
      { id: '2', groupId: 'cgpt_1', groupName: 'Test', targetFormat: 'feed', type: 'image', url: '/2.png', slideOrder: 2, filename: 'cgpt-02.png' },
      { id: '3', groupId: 'cgpt_1', groupName: 'Test', targetFormat: 'feed', type: 'image', url: '/3.png', slideOrder: 3, filename: 'cgpt-03.png' },
      { id: '1', groupId: 'cgpt_1', groupName: 'Test', targetFormat: 'feed', type: 'image', url: '/1.png', slideOrder: 1, filename: 'cgpt-01.png' }
    ],
    posts: []
  }, { excludeAiFolders: false });
  assert.equal(folders.length, 1);
  assert.deepEqual(folders[0].items.map(u => u.id), ['1', '2', '3', '4']);
});

test('splitCarouselGridSheet elimina marco blanco exterior y cruz descentrada', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-frame-test-'));
  try {
    const w = 2000;
    const h = 2500;
    const border = 30;
    // Cruz descentrada a x=1040, y=1210 (en vez de 1000, 1250)
    const sx = 1040;
    const sy = 1210;
    const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${w}" height="${h}" fill="#ffffff"/>
      <rect x="${border}" y="${border}" width="${sx - border - 8}" height="${sy - border - 8}" fill="#141416"/>
      <rect x="${sx + 8}" y="${border}" width="${w - border - sx - 8}" height="${sy - border - 8}" fill="#1c1f26"/>
      <rect x="${border}" y="${sy + 8}" width="${sx - border - 8}" height="${h - border - sy - 8}" fill="#22252a"/>
      <rect x="${sx + 8}" y="${sy + 8}" width="${w - border - sx - 8}" height="${h - border - sy - 8}" fill="#111318"/>
    </svg>`;
    const input = path.join(dir, 'framed.png');
    await sharp(Buffer.from(svg)).png().toFile(input);

    const slides = await splitCarouselGridSheet(input, path.join(dir, 'out'), { startIndex: 1 });
    assert.equal(slides.length, 4);
    for (const s of slides) {
      const { data, info } = await sharp(s.file).raw().toBuffer({ resolveWithObject: true });
      const ch = info.channels;
      const isWhite = (x, y) => {
        const off = (y * info.width + x) * ch;
        return data[off] > 235 && data[off + 1] > 235 && data[off + 2] > 235;
      };
      assert.equal(isWhite(2, 2), false, `borde sup-izq sin blanco en placa ${s.slide}`);
      assert.equal(isWhite(info.width - 3, 2), false, `borde sup-der sin blanco en placa ${s.slide}`);
      assert.equal(isWhite(2, info.height - 3), false, `borde inf-izq sin blanco en placa ${s.slide}`);
      assert.equal(isWhite(info.width - 3, info.height - 3), false, `borde inf-der sin blanco en placa ${s.slide}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
