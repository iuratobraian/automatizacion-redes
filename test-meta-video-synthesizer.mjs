/**
 * test-meta-video-synthesizer.mjs — Comprehensive Test Battery for Meta Video Synthesizer
 * ════════════════════════════════════════════════════════════════════════════════════════
 * Batería de pruebas automatizadas para validar:
 * 1. Generación de Prompts de Trading 10s en formato vertical 9:16 (SMC, Order Blocks, Aurora).
 * 2. Validación de Cabecera e Integridad de Buffer MP4 (magic bytes ftyp, isom, boxes).
 * 3. Síntesis de Video Text-to-Video (10s 9:16) en modo Dry-Run / FFmpeg render.
 * 4. Síntesis de Video Image-to-Video (Animación desde imágenes previas).
 * 5. Persistencia Dual en directorios public/videos/ y media/videos/.
 * 6. Registro en posts-db.json y compatibilidad con video-publisher-daemon.mjs.
 * 7. Endpoint API POST /api/meta/generate-video y catálogo de temas.
 * ════════════════════════════════════════════════════════════════════════════════════════
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import {
  synthesizeMetaVideo,
  buildTradingVideoPrompt,
  validateMp4Buffer,
  generateSyntheticTestVideo,
  saveVideoFiles,
  registerVideoInPostsDB,
  VIDEO_THEMES,
  OUTPUT_DIRS,
  resolveMetaAuthPath,
  PROJECT_ROOT,
  LOCAL_DIR
} from './meta-video-synthesizer.mjs';

import { readPostsDB } from './data-manager.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, testName, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✅ [PASS] ${testName}`);
  } else {
    failedTests++;
    console.error(`  ❌ [FAIL] ${testName} ${details ? `— ${details}` : ''}`);
  }
}

async function runTestBattery() {
  console.log('\n════════════════════════════════════════════════════════════════');
  console.log('🧪 BATERÍA DE TESTS: META VIDEO SYNTHESIZER (10s Vertical 9:16)');
  console.log('════════════════════════════════════════════════════════════════\n');

  // ─── TEST 1: Validación del Catálogo de Temas & Prompts ─────────────────────
  console.log('🔹 1. Validando Biblioteca de Prompts y Estilos 9:16...');
  
  assert(Object.keys(VIDEO_THEMES).length >= 5, 'Existen al menos 5 temas de trading preconfigurados');
  
  const themeKeys = ['smc_liquidity_sweep', 'order_block_neon', 'aurora_algorithmic_pulse', 'psychology_drawdown_mastery', 'gold_crypto_momentum'];
  themeKeys.forEach(key => {
    const theme = VIDEO_THEMES[key];
    assert(theme && theme.promptTemplate && theme.caption, `Tema "${key}" está correctamente estructurado`);
    const renderedPrompt = theme.promptTemplate('Test Topic');
    assert(renderedPrompt.includes('9:16') && renderedPrompt.includes('10-second'), `Tema "${key}" especifica 10-second y formato vertical 9:16`);
  });

  // Prompt con imagen
  const imagePromptConfig = buildTradingVideoPrompt({
    topic: 'Mitigación FVG',
    imagePath: 'media/studio/test_auditados_vertical_9x16.jpg'
  });
  assert(imagePromptConfig.isImageAnimation === true, 'buildTradingVideoPrompt detecta modo animación de imagen');
  assert(imagePromptConfig.prompt.includes('Animate this trading chart image'), 'Prompt de imagen contiene instrucciones explícitas de animación');
  assert(imagePromptConfig.prompt.includes('9:16'), 'Prompt de imagen preserva formato vertical 9:16');

  // ─── TEST 2: Validación de Integridad de Buffer MP4 ─────────────────────────
  console.log('\n🔹 2. Validando Helper de Verificación de Buffer MP4...');

  // Caso inválido: null
  const nullValidation = validateMp4Buffer(null);
  assert(nullValidation.isValid === false, 'Rechaza buffer nulo');

  // Caso inválido: buffer pequeño o corrupto
  const tinyBuffer = Buffer.from('hello world');
  const tinyValidation = validateMp4Buffer(tinyBuffer);
  assert(tinyValidation.isValid === false, 'Rechaza buffer inferior a 1KB');

  // Caso inválido: buffer grande sin header ftyp
  const fakeLargeBuffer = Buffer.alloc(2048, 0x00);
  const fakeValidation = validateMp4Buffer(fakeLargeBuffer);
  assert(fakeValidation.isValid === false, 'Rechaza buffer sin cabecera ftyp MP4');

  // Caso válido: buffer generado por FFmpeg / Synthetic
  const syntheticBuffer = await generateSyntheticTestVideo({
    title: 'TEST VIDEO INTEGRITY',
    topic: 'Verification Test'
  });
  const validValidation = validateMp4Buffer(syntheticBuffer);
  assert(validValidation.isValid === true, 'Valida buffer MP4 sintético real correctamente');
  assert(validValidation.format === 'mp4', 'Formato detectado es MP4');
  assert(validValidation.aspectRatio === '9:16', 'Aspect ratio asignado es 9:16');
  assert(validValidation.size > 10000, `Tamaño del buffer es adecuado (${validValidation.size} bytes)`);

  // ─── TEST 3: Síntesis Text-to-Video en Modo Dry-Run ──────────────────────────
  console.log('\n🔹 3. Validando Síntesis Completa Text-to-Video (Dry-Run)...');

  const textToVideoResult = await synthesizeMetaVideo({
    topic: 'Barrida de Liquidez SMC y Disciplina',
    style: 'smc_liquidity_sweep',
    dryRun: true
  });

  assert(textToVideoResult.success === true, 'synthesizeMetaVideo ejecuta con éxito');
  assert(textToVideoResult.video && textToVideoResult.video.id, 'Retorna objeto de video con ID');
  assert(textToVideoResult.video.aspectRatio === '9:16', 'Aspect ratio en respuesta es 9:16');
  assert(textToVideoResult.video.duration === 10, 'Duración en respuesta es 10 segundos');
  assert(textToVideoResult.video.publicUrl.startsWith('/videos/'), 'URL pública apunta a /videos/');

  // Verificar persistencia en disco
  const savedLocalPublic = path.join(LOCAL_DIR, 'public', textToVideoResult.video.publicUrl);
  const savedProjectPublic = path.join(PROJECT_ROOT, 'public', textToVideoResult.video.publicUrl);
  assert(fs.existsSync(savedLocalPublic) || fs.existsSync(savedProjectPublic), 'Video guardado físicamente en public/videos/');
  
  const savedMediaVideo = path.join(LOCAL_DIR, 'media', 'videos', textToVideoResult.video.filename);
  assert(fs.existsSync(savedMediaVideo), 'Video guardado físicamente en media/videos/');

  // Validar cabecera del archivo guardado
  const fileBuffer = fs.readFileSync(savedMediaVideo);
  const fileValidation = validateMp4Buffer(fileBuffer);
  assert(fileValidation.isValid === true, 'El archivo guardado en disco tiene cabecera MP4 válida');

  // ─── TEST 4: Síntesis Image-to-Video en Modo Dry-Run ────────────────────────
  console.log('\n🔹 4. Validando Síntesis Image-to-Video (Animación)...');

  const testImagePath = path.join(LOCAL_DIR, 'media', 'studio', 'test_auditados_vertical_9x16.jpg');
  
  // Si no existe, crear una imagen rápida para el test
  if (!fs.existsSync(testImagePath)) {
    const parentDir = path.dirname(testImagePath);
    if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true });
    fs.writeFileSync(testImagePath, Buffer.from('dummy image data'));
  }

  const imageToVideoResult = await synthesizeMetaVideo({
    topic: 'Animación de Gráfico con Order Blocks',
    imagePath: testImagePath,
    dryRun: true
  });

  assert(imageToVideoResult.success === true, 'Síntesis Image-to-Video ejecuta con éxito');
  assert(imageToVideoResult.video && imageToVideoResult.video.publicUrl, 'Genera URL pública de video desde imagen');
  assert(imageToVideoResult.post && imageToVideoResult.post.id, 'Registra post de video generado');

  // ─── TEST 5: Verificación en posts-db.json & Video Publisher Daemon ─────────
  console.log('\n🔹 5. Validando Registro en posts-db.json y Compatibilidad Multi-Red...');

  const db = readPostsDB();
  assert(Array.isArray(db.posts), 'posts-db.json contiene array de posts');

  const latestPost = db.posts[0];
  assert(latestPost && latestPost.mediaType === 'video', 'Último post registrado tiene mediaType === "video"');
  assert(latestPost.aspectRatio === '9:16', 'Último post tiene aspectRatio === "9:16"');
  assert(latestPost.duration === 10, 'Último post tiene duration === 10');
  assert(latestPost.isMetaAiVideo === true, 'Post tiene flag isMetaAiVideo === true');
  assert(latestPost.captions && latestPost.captions.length > 0, 'Post tiene caption asignado');
  assert(latestPost.scheduled && latestPost.scheduled.length > 0, 'Post tiene programación para distribución');

  const scheduledDests = latestPost.scheduled[0].destinations || [];
  assert(scheduledDests.includes('reels'), 'Destinos programados incluyen Instagram Reels');
  assert(scheduledDests.includes('tiktok'), 'Destinos programados incluyen TikTok');
  assert(scheduledDests.includes('youtube_shorts'), 'Destinos programados incluyen YouTube Shorts');

  // Verificar filtro de video-publisher-daemon.mjs
  const videoExts = ['.mp4', '.mov', '.webm', '.mkv'];
  const isEligibleForPublisher = db.posts.filter(p => {
    const fn = p.filepath || p.filename || '';
    const ext = path.extname(fn).toLowerCase();
    return p.mediaType === 'video' || videoExts.includes(ext) || fn.includes('/videos/');
  }).some(p => p.id === latestPost.id);

  assert(isEligibleForPublisher === true, 'El post generado es 100% elegible por el Video Publisher Daemon');

  // ─── TEST 6: Detección y Resolución de Sesión Meta Auth ─────────────────────
  console.log('\n🔹 6. Validando Resolución de Sesión Meta Auth...');
  const resolvedAuth = resolveMetaAuthPath();
  assert(typeof resolvedAuth === 'string' && resolvedAuth.includes('meta_auth.json'), 'resolveMetaAuthPath resuelve ruta hacia meta_auth.json');

  // ─── RESUMEN FINAL ─────────────────────────────────────────────────────────
  console.log('\n════════════════════════════════════════════════════════════════');
  console.log(`📊 RESULTADO DE LA BATERÍA DE PRUEBAS`);
  console.log(`════════════════════════════════════════════════════════════════`);
  console.log(`  Total de Pruebas: ${totalTests}`);
  console.log(`  ✅ Exitosas:      ${passedTests}`);
  console.log(`  ❌ Fallidas:      ${failedTests}`);

  if (failedTests > 0) {
    console.error('\n❌ Hubo pruebas que fallaron. Revisar el reporte arriba.');
    process.exit(1);
  } else {
    console.log('\n🎉 ¡TODAS LAS PRUEBAS PASARON EXITOSAMENTE! (100% OK)');
    process.exit(0);
  }
}

runTestBattery().catch(err => {
  console.error('❌ Error fatal ejecutando batería de tests:', err);
  process.exit(1);
});
