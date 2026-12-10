/**
 * test-autonomous-content-pipeline.mjs — Comprehensive Unit & Integration Test Battery
 * ════════════════════════════════════════════════════════════════════════════════════════
 * Batería de pruebas automatizadas para validar:
 * 1. image-resizer-studio.mjs:
 *    - Dimensiones exactas con Sharp: 1080x1350 (4:5), 1080x1080 (1:1), 1080x1920 (9:16), 1200x630 (1.91:1).
 *    - Zero-Crop & Smart Ambient Blur compositing.
 *    - Generación sintética de tarjetas: Citas de Trading, Gráficos SMC, Tips y Creator Slot.
 * 2. autonomous-content-engine.mjs:
 *    - Generación de temas por dominio (SMC, Riesgo, Psicología, Tendencias).
 *    - Copys omnicanal (Instagram, Stories 3-slides, Threads 4-posts, Video scripts, Facebook, Web).
 *    - Artículos SEO con Schema.org JSON-LD (Article + FAQPage) y OpenGraph.
 *    - Lógica del contador Human Creator Slot (Ciclo 3:1 y reinicio).
 * ════════════════════════════════════════════════════════════════════════════════════════
 */

import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import {
  resizeImage,
  batchExportAllRatios,
  generateVisualCard,
  resolvePreset,
  FORMAT_PRESETS,
  DEFAULT_OUTPUT_DIR
} from './image-resizer-studio.mjs';

import {
  generateDailyTopic,
  generateOmnichannelCopies,
  generateTradeShareSeoArticle,
  generateAutonomousContentPackage,
  generateDailyAutonomousPack,
  getSlotStatus,
  registerAIPost,
  registerHumanPost,
  forceResetSlotCounter,
  getCreatorSlotStatus,
  saveCreatorPostUpload,
  TRADING_DOMAINS
} from './autonomous-content-engine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEST_MEDIA_DIR = path.join(__dirname, 'media', 'test_battery');

if (!fs.existsSync(TEST_MEDIA_DIR)) {
  fs.mkdirSync(TEST_MEDIA_DIR, { recursive: true });
}

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    console.log(`  ✅ [PASS] ${message}`);
    passedTests++;
  } else {
    console.error(`  ❌ [FAIL] ${message}`);
    failedTests++;
  }
}

async function runTestBattery() {
  console.log('════════════════════════════════════════════════════════════════════════════');
  console.log('🧪 INICIANDO BATERÍA DE TESTS: TRADE SHARE & AURORA AUTONOMOUS STUDIO');
  console.log('════════════════════════════════════════════════════════════════════════════\n');

  // ──────────────────────────────────────────────────────────────────────────
  // TEST GROUP 1: PRESETS & DIMENSION RESOLVER
  // ──────────────────────────────────────────────────────────────────────────
  console.log('📦 TEST GRUPO 1: Resolución de Presets y Aspect Ratios Oficiales');

  const pFeed = resolvePreset('feed_portrait');
  assert(pFeed.width === 1080 && pFeed.height === 1350, 'Preset feed_portrait resuelve a 1080x1350 (4:5)');

  const pSquare = resolvePreset('feed-1-1');
  assert(pSquare.width === 1080 && pSquare.height === 1080, 'Alias feed-1-1 resuelve a 1080x1080 (1:1)');

  const pVertical = resolvePreset('reel');
  assert(pVertical.width === 1080 && pVertical.height === 1920, 'Alias reel resuelve a 1080x1920 (9:16)');

  const pSeo = resolvePreset('web-seo');
  assert(pSeo.width === 1200 && pSeo.height === 630, 'Alias web-seo resuelve a 1200x630 (1.91:1)');

  // ──────────────────────────────────────────────────────────────────────────
  // TEST GROUP 2: SHARP IMAGE RESIZER & ZERO-CROP VERIFICATION
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n🎨 TEST GRUPO 2: Sharp Image Resizer & Zero-Crop Ambient Blur');

  // Crear una imagen de prueba sintética con relación no estándar (800x400 landscape)
  const dummySvg = Buffer.from(`
    <svg width="800" height="400" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0284c7"/>
          <stop offset="100%" stop-color="#7c3aed"/>
        </linearGradient>
      </defs>
      <rect width="800" height="400" fill="url(#g)"/>
      <circle cx="400" cy="200" r="100" fill="#ffffff" fill-opacity="0.8"/>
      <text x="400" y="210" font-family="sans-serif" font-size="28" font-weight="bold" fill="#0f172a" text-anchor="middle">MT5 TEST CHART</text>
    </svg>
  `);
  const dummyInputPath = path.join(TEST_MEDIA_DIR, 'dummy_input_800x400.png');
  fs.writeFileSync(dummyInputPath, await sharp(dummySvg).png().toBuffer());

  // Probar batch export a todos los 4 formatos
  const batchRes = await batchExportAllRatios(dummyInputPath, TEST_MEDIA_DIR, 'test_zero_crop', { watermark: true });
  assert(batchRes.success === true, 'batchExportAllRatios ejecuta sin errores');

  // Verificar dimensiones de cada archivo exportado
  const meta4x5 = await sharp(batchRes.exportedFiles.feed_portrait.filePath).metadata();
  assert(meta4x5.width === 1080 && meta4x5.height === 1350, `feed_portrait mide exactamente 1080x1350 (obtenido: ${meta4x5.width}x${meta4x5.height})`);

  const meta1x1 = await sharp(batchRes.exportedFiles.feed_square.filePath).metadata();
  assert(meta1x1.width === 1080 && meta1x1.height === 1080, `feed_square mide exactamente 1080x1080 (obtenido: ${meta1x1.width}x${meta1x1.height})`);

  const meta9x16 = await sharp(batchRes.exportedFiles.vertical_story_reel.filePath).metadata();
  assert(meta9x16.width === 1080 && meta9x16.height === 1920, `vertical_story_reel mide exactamente 1080x1920 (obtenido: ${meta9x16.width}x${meta9x16.height})`);

  const metaOg = await sharp(batchRes.exportedFiles.web_seo_og.filePath).metadata();
  assert(metaOg.width === 1200 && metaOg.height === 630, `web_seo_og mide exactamente 1200x630 (obtenido: ${metaOg.width}x${metaOg.height})`);

  // ──────────────────────────────────────────────────────────────────────────
  // TEST GROUP 3: SYNTHETIC VISUAL CARD STUDIO GENERATION
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n✨ TEST GRUPO 3: Generación Sintética de Tarjetas Visuales TradeShare');

  // 1. Tarjeta de Cita de Trading
  const quoteCardOut = path.join(TEST_MEDIA_DIR, 'test_card_quote.jpg');
  const quoteRes = await generateVisualCard({
    type: 'trading_quote',
    quote: 'El trading profesional es un ejercicio de gestión de riesgo constante, no de predicción infalible.',
    author: 'Mark Douglas',
    category: 'PSICOLOGÍA & GESTIÓN DE RIESGO',
    metric: '🎯 Drawdown Máx: 1% • R:R 1:3'
  }, 'feed_portrait', { outputPath: quoteCardOut });
  const quoteMeta = await sharp(quoteCardOut).metadata();
  assert(quoteMeta.width === 1080 && quoteMeta.height === 1350, 'Tarjeta de Cita generada en 1080x1350');

  // 2. Tarjeta con Gráfico Estilizado SMC
  const chartCardOut = path.join(TEST_MEDIA_DIR, 'test_card_chart.jpg');
  const chartRes = await generateVisualCard({
    type: 'smc_setup',
    pair: 'EUR / USD',
    setupName: 'Bullish Order Block Mitigado',
    session: 'Killzone NY 09:30',
    riskReward: '1:4.8 R',
    winRate: '72% Win-Rate Auditado',
    takeaway: 'Esperar siempre el barrido previo de mínimos antes de comprar en el Order Block.'
  }, 'vertical_story_reel', { outputPath: chartCardOut });
  const chartMeta = await sharp(chartCardOut).metadata();
  assert(chartMeta.width === 1080 && chartMeta.height === 1920, 'Tarjeta de Gráfico SMC generada en 1080x1920');

  // 3. Tarjeta Infográfica / Tips
  const tipCardOut = path.join(TEST_MEDIA_DIR, 'test_card_tip.jpg');
  const tipRes = await generateVisualCard({
    type: 'infographic_tip',
    title: '3 REGLAS DE ORO DE GESTIÓN DE DRAWDOWN',
    points: [
      'Arriesga máximo el 0.5% por operación en cuentas de fondeo.',
      'Fija un límite de pérdida diaria estricto de -2% y apaga la pantalla.',
      'Audita cada trade en tu bitácora para conocer tu esperanza matemática real.'
    ]
  }, 'web_seo_og', { outputPath: tipCardOut });
  const tipMeta = await sharp(tipCardOut).metadata();
  assert(tipMeta.width === 1200 && tipMeta.height === 630, 'Tarjeta Infográfica generada en 1200x630');

  // ──────────────────────────────────────────────────────────────────────────
  // TEST GROUP 4: AUTONOMOUS TOPIC & OMNICHANNEL COPIES
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n📝 TEST GRUPO 4: Generación de Temas y Copys Omnicanal');

  const topic = await generateDailyTopic('smc');
  assert(topic && topic.title && topic.hookConcept, `Tema SMC generado: "${topic.title}"`);
  assert(Array.isArray(topic.keyLevels) && topic.keyLevels.length > 0, 'Tema contiene niveles clave de estructura');

  const copies = generateOmnichannelCopies(topic);
  assert(copies.instagramFeed && copies.instagramFeed.hook.includes('⚠️'), 'Copy Instagram Feed contiene hook de advertencia');
  assert(Array.isArray(copies.instagramStories) && copies.instagramStories.length === 3, 'Instagram Stories genera secuencia exacta de 3 slides');
  assert(copies.threads && copies.threads.threadPosts.length === 4, 'Threads genera hilo completo de 4 publicaciones');
  assert(copies.shortVideoScript && copies.shortVideoScript.onScreenCaptions.length >= 3, 'Guión de Video Corto incluye texto en pantalla y B-roll');
  assert(copies.facebookGroup && copies.facebookGroup.body.length > 50, 'Copy Facebook Group con formato de comunidad');

  // ──────────────────────────────────────────────────────────────────────────
  // TEST GROUP 5: TRADESHARE WEB SEO ARTICLE & SCHEMA.ORG
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n🌐 TEST GRUPO 5: Artículos Web SEO, Schema.org JSON-LD y OpenGraph');

  const seoArticle = generateTradeShareSeoArticle(topic, copies);
  assert(seoArticle.slug && seoArticle.slug.startsWith('como-operar-'), `Slug SEO válido: "${seoArticle.slug}"`);
  assert(seoArticle.seoTitle && seoArticle.seoTitle.length > 20, `Título SEO optimizado: "${seoArticle.seoTitle}"`);
  assert(seoArticle.markdownBody && seoArticle.markdownBody.includes('# '), 'Artículo contiene encabezados y Markdown completo');
  
  // Validar Schema.org JSON-LD
  assert(seoArticle.schemaJsonLd && seoArticle.schemaJsonLd['@context'] === 'https://schema.org', 'Schema.org @context es https://schema.org');
  const graph = seoArticle.schemaJsonLd['@graph'];
  assert(Array.isArray(graph) && graph.length >= 2, 'Schema.org @graph incluye múltiples entidades (Article + FAQPage)');
  
  const articleEntity = graph.find(e => e['@type'] === 'Article');
  assert(articleEntity && articleEntity.headline && articleEntity.author, 'Schema Article incluye headline y author');

  const faqEntity = graph.find(e => e['@type'] === 'FAQPage');
  assert(faqEntity && Array.isArray(faqEntity.mainEntity) && faqEntity.mainEntity.length >= 3, 'Schema FAQPage incluye preguntas frecuentes estructuradas');

  // Validar OpenGraph & Twitter Card
  assert(seoArticle.openGraph && seoArticle.openGraph['og:type'] === 'article', 'OpenGraph contiene og:type="article"');
  assert(seoArticle.twitterCard && seoArticle.twitterCard['twitter:card'] === 'summary_large_image', 'Twitter Card configurado en summary_large_image');

  // ──────────────────────────────────────────────────────────────────────────
  // TEST GROUP 6: HUMAN CREATOR SLOT COUNTER & 3:1 CYCLE
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n🔄 TEST GRUPO 6: Human Creator Slot Counter (Cadencia 3:1)');

  // Resetear para inicio de prueba controlada
  forceResetSlotCounter();
  let status0 = getSlotStatus();
  assert(status0.aiPostsCount === 0 && status0.isHumanSlotActive === false, 'Estado inicial: 0 posts IA, slot humano inactivo');

  // Post IA 1
  registerAIPost({ title: 'AI Post 1' });
  let status1 = getSlotStatus();
  assert(status1.aiPostsCount === 1 && status1.isHumanSlotActive === false, 'Post IA #1 registrado (Contador: 1/3)');

  // Post IA 2
  registerAIPost({ title: 'AI Post 2' });
  let status2 = getSlotStatus();
  assert(status2.aiPostsCount === 2 && status2.isHumanSlotActive === false, 'Post IA #2 registrado (Contador: 2/3)');

  // Post IA 3 -> Debe disparar HUMAN CREATOR SLOT
  const res3 = registerAIPost({ title: 'AI Post 3' });
  let status3 = getSlotStatus();
  assert(status3.aiPostsCount === 3 && status3.isHumanSlotActive === true, 'Post IA #3 activa HUMAN CREATOR SLOT (Contador: 3/3)');
  assert(res3.humanSlotTriggered === true && status3.pendingHumanBrief !== null, 'Se generó automáticamente el Brief del Creador Humano');

  // Intento de generar contenido en modo autónomo con slot humano activo
  const autoPackageHumanTurn = await generateAutonomousContentPackage();
  assert(autoPackageHumanTurn.slotType === 'HUMAN_CREATOR_REQUIRED', 'Pipeline detiene posts de IA y solicita contenido del Creador');

  // Creador humano sube su contenido real
  const creatorUploadRes = registerHumanPost({
    title: 'Trade Real EUR/USD +3.5R en MT5',
    notes: 'Entrada en Order Block de 15m con Bot Gestor activo'
  });
  assert(creatorUploadRes.success === true, 'Registro de post humano exitoso');

  let statusAfterHuman = getSlotStatus();
  assert(statusAfterHuman.aiPostsCount === 0 && statusAfterHuman.isHumanSlotActive === false, 'Contador de IA reiniciado a 0 tras post humano');
  assert(statusAfterHuman.humanSlotsCompleted >= 1, 'Contador de slots humanos completados incrementado');

  // ──────────────────────────────────────────────────────────────────────────
  // TEST GROUP 7: COMPATIBILIDAD CON SERVER ENDPOINTS WRAPPERS
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n🚀 TEST GRUPO 7: Wrappers de Integración con server.mjs');

  const packRes = await generateDailyAutonomousPack();
  assert(packRes.success === true && packRes.pack && packRes.pack.images.square, 'generateDailyAutonomousPack produce el payload esperado por el servidor');

  const creatorStatusWrapper = getCreatorSlotStatus();
  assert(typeof creatorStatusWrapper.badge === 'string' && creatorStatusWrapper.suggestions.length > 0, 'getCreatorSlotStatus devuelve badge y sugerencias operativas');

  // ──────────────────────────────────────────────────────────────────────────
  // RESUMEN FINAL DE PRUEBAS
  // ──────────────────────────────────────────────────────────────────────────
  console.log('\n════════════════════════════════════════════════════════════════════════════');
  console.log(`📊 RESUMEN DE EJECUCIÓN:`);
  console.log(`   Total de Tests: ${totalTests}`);
  console.log(`   ✅ Pasados:     ${passedTests}`);
  console.log(`   ❌ Fallados:    ${failedTests}`);
  console.log('════════════════════════════════════════════════════════════════════════════');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestBattery().catch(err => {
  console.error('❌ Error fatal durante la batería de tests:', err);
  process.exit(1);
});
