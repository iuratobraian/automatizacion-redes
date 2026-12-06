/**
 * image-resizer-studio.mjs — TradeShare & Aurora OS Pixel-Perfect Image Studio
 * ════════════════════════════════════════════════════════════════════════════════════════
 * Módulo de procesamiento y generación de imágenes de alta fidelidad basado en Sharp:
 * 1. Formateador exacto para Instagram Feed y Threads:
 *    - 1080x1350 (4:5 Vertical Feed — mayor retención visual)
 *    - 1080x1080 (1:1 Cuadrado Clásico)
 * 2. Formateador exacto para Stories, Reels, TikTok y YouTube Shorts:
 *    - 1080x1920 (9:16 Vertical Fullscreen Ultra HD)
 * 3. Formateador exacto para TradeShare Web Platform & SEO (OpenGraph / Twitter Card):
 *    - 1200x630 (1.91:1 Landscape SEO Banner)
 *    - 1080x1080 (1:1 Web Community Card)
 * 4. Zero-Crop / Zero-Distortion Technology (Smart Letterbox & Ambient Blur):
 *    - Preserva el 100% de la información gráfica original (gráficos MT5, bitácora, texto).
 *    - Crea fondos ambientales con desenfoque gaussiano o lienzos oscuros de lujo TradeShare.
 * 5. Visual Card Studio Generator:
 *    - Generación sintética de tarjetas visuales con citas de trading, gráficos estilizados SMC,
 *      indicadores de riesgo y fondos oscuros elegantes con logo y marca TradeShare cuando
 *      no se suministre una imagen externa.
 * ════════════════════════════════════════════════════════════════════════════════════════
 */

import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..');
export const DEFAULT_OUTPUT_DIR = path.join(__dirname, 'media', 'studio');
export const PUBLIC_IMAGES_DIR = path.join(PROJECT_ROOT, 'public', 'images', 'studio');

// Asegurar directorios de salida
if (!fs.existsSync(DEFAULT_OUTPUT_DIR)) fs.mkdirSync(DEFAULT_OUTPUT_DIR, { recursive: true });
if (!fs.existsSync(PUBLIC_IMAGES_DIR)) fs.mkdirSync(PUBLIC_IMAGES_DIR, { recursive: true });

// ─── 1. DICCIONARIO DE PRESETS Y ASPECT RATIOS OFICIALES ──────────────────────

export const FORMAT_PRESETS = {
  // Instagram Feed & Threads (4:5 Vertical) - Formato estrella
  feed_portrait: {
    id: 'feed_portrait',
    name: 'Instagram Feed & Threads Portrait',
    width: 1080,
    height: 1350,
    aspectRatio: '4:5',
    category: 'feed',
    description: '1080x1350 vertical para máximo espacio en pantalla en Instagram y Threads'
  },
  // Instagram / Threads / Web (1:1 Cuadrado)
  feed_square: {
    id: 'feed_square',
    name: 'Square Feed / Multi-Platform',
    width: 1080,
    height: 1080,
    aspectRatio: '1:1',
    category: 'feed',
    description: '1080x1080 cuadrado estándar multi-red'
  },
  // Stories, Reels, TikTok, YouTube Shorts (9:16 Fullscreen)
  vertical_story_reel: {
    id: 'vertical_story_reel',
    name: 'Stories, Reels, TikTok & Shorts',
    width: 1080,
    height: 1920,
    aspectRatio: '9:16',
    category: 'vertical',
    description: '1080x1920 vertical fullscreen para Reels, Historias, TikTok y Shorts'
  },
  // TradeShare Web Platform & OpenGraph SEO (1.91:1)
  web_seo_og: {
    id: 'web_seo_og',
    name: 'TradeShare Web & SEO OpenGraph',
    width: 1200,
    height: 630,
    aspectRatio: '1.91:1',
    category: 'web',
    description: '1200x630 optimizado para OpenGraph, Twitter Cards y portal TradeShare'
  },
  // High-Resolution 16:9 Landscape Banner
  web_banner_16_9: {
    id: 'web_banner_16_9',
    name: 'Web High-Res Landscape Banner',
    width: 1920,
    height: 1080,
    aspectRatio: '16:9',
    category: 'web',
    description: '1920x1080 banner horizontal para YouTube Thumbnails y artículos de blog'
  }
};

// Aliases amigables
export const PRESET_ALIASES = {
  'feed-4-5': 'feed_portrait',
  'feed_4_5': 'feed_portrait',
  '4:5': 'feed_portrait',
  '4x5': 'feed_portrait',
  'instagram_feed': 'feed_portrait',
  'threads': 'feed_portrait',
  
  'feed-1-1': 'feed_square',
  'feed_1_1': 'feed_square',
  '1:1': 'feed_square',
  'square': 'feed_square',
  'cuadrado': 'feed_square',
  
  'story': 'vertical_story_reel',
  'stories': 'vertical_story_reel',
  'reel': 'vertical_story_reel',
  'reels': 'vertical_story_reel',
  'tiktok': 'vertical_story_reel',
  'shorts': 'vertical_story_reel',
  'youtube_shorts': 'vertical_story_reel',
  '9:16': 'vertical_story_reel',
  '9x16': 'vertical_story_reel',
  'vertical': 'vertical_story_reel',
  
  'seo': 'web_seo_og',
  'og': 'web_seo_og',
  'opengraph': 'web_seo_og',
  'web': 'web_seo_og',
  'web-seo': 'web_seo_og',
  'tradeshare_web': 'web_seo_og',
  '1200x630': 'web_seo_og',
  '16:9': 'web_banner_16_9'
};

/**
 * Resuelve un preset a partir de un identificador o dimensiones directas
 */
export function resolvePreset(presetOrDimensions) {
  if (!presetOrDimensions) {
    return FORMAT_PRESETS.feed_portrait;
  }

  if (typeof presetOrDimensions === 'string') {
    const key = presetOrDimensions.toLowerCase().trim();
    if (FORMAT_PRESETS[key]) return FORMAT_PRESETS[key];
    if (PRESET_ALIASES[key] && FORMAT_PRESETS[PRESET_ALIASES[key]]) {
      return FORMAT_PRESETS[PRESET_ALIASES[key]];
    }
  }

  if (typeof presetOrDimensions === 'object') {
    if (presetOrDimensions.width && presetOrDimensions.height) {
      return {
        id: presetOrDimensions.id || `custom_${presetOrDimensions.width}x${presetOrDimensions.height}`,
        name: presetOrDimensions.name || `Custom ${presetOrDimensions.width}x${presetOrDimensions.height}`,
        width: Math.round(Number(presetOrDimensions.width)),
        height: Math.round(Number(presetOrDimensions.height)),
        aspectRatio: `${presetOrDimensions.width}:${presetOrDimensions.height}`,
        category: presetOrDimensions.category || 'custom'
      };
    }
  }

  return FORMAT_PRESETS.feed_portrait;
}

// ─── 2. RECURSOS GRÁFICOS Y ASSETS DE MARCA ───────────────────────────────────

/**
 * Busca y carga el logo oficial de TradeShare como buffer
 */
export function getTradeShareLogoBuffer() {
  const candidates = [
    path.join(PROJECT_ROOT, 'public', 'logo-512.png'),
    path.join(PROJECT_ROOT, 'public', 'logo.png'),
    path.join(PROJECT_ROOT, 'public', 'logo-192.png'),
    path.join(__dirname, 'media', 'bot gestor', 'bot.png')
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      try {
        return fs.readFileSync(candidate);
      } catch (e) {}
    }
  }
  return null;
}

/**
 * Genera el SVG oficial vectorial de TradeShare con tipografía y glow
 */
export function getTradeShareBrandingBadgeSvg(width = 300, height = 70) {
  return `
  <svg width="${width}" height="${height}" viewBox="0 0 300 70" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="tsGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#06b6d4"/>
        <stop offset="50%" stop-color="#3b82f6"/>
        <stop offset="100%" stop-color="#a855f7"/>
      </linearGradient>
      <filter id="badgeGlow" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="3" result="blur"/>
        <feComposite in="SourceGraphic" in2="blur" operator="over"/>
      </filter>
    </defs>
    <!-- Background Pill -->
    <rect x="2" y="2" width="296" height="66" rx="14" fill="#0b1120" fill-opacity="0.88" stroke="url(#tsGrad)" stroke-width="1.8"/>
    
    <!-- Mini Candlestick Icon -->
    <g transform="translate(18, 15)">
      <line x1="8" y1="2" x2="8" y2="38" stroke="#10b981" stroke-width="2" stroke-linecap="round"/>
      <rect x="4" y="10" width="8" height="20" rx="2" fill="#10b981"/>
      
      <line x1="22" y1="6" x2="22" y2="34" stroke="#06b6d4" stroke-width="2" stroke-linecap="round"/>
      <rect x="18" y="14" width="8" height="14" rx="2" fill="#06b6d4"/>
      
      <line x1="36" y1="0" x2="36" y2="40" stroke="#a855f7" stroke-width="2" stroke-linecap="round"/>
      <rect x="32" y="8" width="8" height="24" rx="2" fill="#a855f7"/>
      
      <!-- Arrow -->
      <path d="M4 32 L18 20 L32 24 L44 8" fill="none" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <polygon points="44,4 47,12 39,9" fill="#38bdf8"/>
    </g>

    <!-- Brand Typography -->
    <text x="76" y="32" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" font-size="20" font-weight="900" letter-spacing="1.5" fill="#ffffff">
      TRADE<tspan fill="url(#tsGrad)">SHARE</tspan>
    </text>
    <text x="76" y="50" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" font-size="10.5" font-weight="700" letter-spacing="2" fill="#94a3b8">
      AURORA OS • PRO TRADING
    </text>
  </svg>
  `;
}

// ─── 3. RESIZING MOTOR CON ZERO CROPPING & ZERO DISTORTION ────────────────────

/**
 * Redimensiona cualquier imagen con garantía de no distorsión ni corte indeseado
 * usando smart ambient blur o canvas de lujo TradeShare.
 *
 * @param {string|Buffer} imageInput - Ruta de archivo o Buffer de la imagen origen
 * @param {string|object} targetPresetOrSize - Preset o { width, height }
 * @param {object} options - Opciones de renderizado y salida
 * @returns {Promise<{ buffer: Buffer, info: object, preset: object, outputPath?: string }>}
 */
export async function resizeImage(imageInput, targetPresetOrSize, options = {}) {
  const preset = resolvePreset(targetPresetOrSize);
  const targetW = preset.width;
  const targetH = preset.height;
  const mode = options.mode || 'smart_blur'; // 'smart_blur' | 'dark_canvas' | 'solid' | 'cover'
  const quality = options.quality || 92;
  const format = options.format || 'jpeg'; // 'jpeg' | 'png' | 'webp'

  let inputSharp;
  if (Buffer.isBuffer(imageInput)) {
    inputSharp = sharp(imageInput);
  } else if (typeof imageInput === 'string') {
    if (!fs.existsSync(imageInput)) {
      throw new Error(`[image-resizer-studio] Archivo no encontrado: ${imageInput}`);
    }
    inputSharp = sharp(imageInput);
  } else {
    throw new Error('[image-resizer-studio] imageInput debe ser un path string o un Buffer');
  }

  const meta = await inputSharp.metadata();
  const origW = meta.width || 1080;
  const origH = meta.height || 1080;

  const targetAspect = targetW / targetH;
  const origAspect = origW / origH;
  const aspectDiff = Math.abs(targetAspect - origAspect);

  // Si la relación de aspecto es prácticamente idéntica (diferencia < 1.5%), escalar directamente
  if (aspectDiff < 0.015 || mode === 'cover') {
    let pipeline = sharp(imageInput)
      .resize(targetW, targetH, {
        fit: mode === 'cover' ? 'cover' : 'fill',
        kernel: sharp.kernel.lanczos3
      });

    if (options.watermark) {
      pipeline = await applyWatermark(pipeline, targetW, targetH);
    }

    if (format === 'png') pipeline = pipeline.png();
    else if (format === 'webp') pipeline = pipeline.webp({ quality });
    else pipeline = pipeline.jpeg({ quality, mozjpeg: true });

    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    
    let savedPath = null;
    if (options.outputPath) {
      fs.writeFileSync(options.outputPath, data);
      savedPath = options.outputPath;
    }

    return { buffer: data, info, preset, outputPath: savedPath };
  }

  // ─── MODO ZERO-CROP: Calcular escala exacta para que el 100% de la imagen sea visible
  const scale = Math.min(targetW / origW, targetH / origH);
  // Dejar un ligero margen estético si se usa dark_canvas o smart_blur (padding = 94-96%)
  const marginScale = options.noMargin ? 1.0 : 0.94;
  const finalScale = scale * marginScale;
  
  const scaledW = Math.max(10, Math.round(origW * finalScale));
  const scaledH = Math.max(10, Math.round(origH * finalScale));

  // Redimensionar la imagen de primer plano de manera nítida
  const foregroundBuffer = await sharp(imageInput)
    .resize(scaledW, scaledH, {
      fit: 'inside',
      kernel: sharp.kernel.lanczos3
    })
    .toBuffer();

  const offsetX = Math.round((targetW - scaledW) / 2);
  const offsetY = Math.round((targetH - scaledH) / 2);

  // Crear la base del fondo según el modo elegido
  let backgroundBuffer;

  if (mode === 'smart_blur') {
    // 1. Fondo desenfocado del mismo contenido (Ambient Blur Ultra Clean)
    const blurredBg = await sharp(imageInput)
      .resize(targetW, targetH, {
        fit: 'cover',
        position: 'center'
      })
      .blur(32)
      .modulate({ brightness: 0.45, saturation: 1.15 })
      .toBuffer();

    // Crear un velo con viñeta oscura para enfocar la vista en el centro
    const vignetteSvg = Buffer.from(`
      <svg width="${targetW}" height="${targetH}" viewBox="0 0 ${targetW} ${targetH}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="vignette" cx="50%" cy="50%" r="65%">
            <stop offset="40%" stop-color="#050811" stop-opacity="0.35"/>
            <stop offset="100%" stop-color="#03050a" stop-opacity="0.88"/>
          </radialGradient>
        </defs>
        <rect width="${targetW}" height="${targetH}" fill="url(#vignette)"/>
      </svg>
    `);

    backgroundBuffer = await sharp(blurredBg)
      .composite([{ input: vignetteSvg, top: 0, left: 0 }])
      .toBuffer();

  } else if (mode === 'dark_canvas') {
    // 2. Fondo temático TradeShare Dark Studio de lujo
    const darkCanvasSvg = Buffer.from(`
      <svg width="${targetW}" height="${targetH}" viewBox="0 0 ${targetW} ${targetH}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bgG" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#080c18"/>
            <stop offset="50%" stop-color="#0a1122"/>
            <stop offset="100%" stop-color="#04060c"/>
          </linearGradient>
          <radialGradient id="glowTop" cx="20%" cy="10%" r="40%">
            <stop offset="0%" stop-color="#06b6d4" stop-opacity="0.14"/>
            <stop offset="100%" stop-color="#06b6d4" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="glowBottom" cx="80%" cy="90%" r="45%">
            <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.16"/>
            <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0"/>
          </radialGradient>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" stroke-width="0.75" stroke-opacity="0.3"/>
          </pattern>
        </defs>
        <rect width="${targetW}" height="${targetH}" fill="url(#bgG)"/>
        <rect width="${targetW}" height="${targetH}" fill="url(#grid)"/>
        <rect width="${targetW}" height="${targetH}" fill="url(#glowTop)"/>
        <rect width="${targetW}" height="${targetH}" fill="url(#glowBottom)"/>
      </svg>
    `);
    backgroundBuffer = await sharp(darkCanvasSvg).png().toBuffer();

  } else {
    // 3. Fondo sólido
    const solidColor = options.bgColor || '#080c18';
    const solidSvg = Buffer.from(`
      <svg width="${targetW}" height="${targetH}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${targetW}" height="${targetH}" fill="${solidColor}"/>
      </svg>
    `);
    backgroundBuffer = await sharp(solidSvg).png().toBuffer();
  }

  // Crear un marco con sutil sombra y borde cristal alrededor de la imagen escalada
  const frameSvg = Buffer.from(`
    <svg width="${scaledW}" height="${scaledH}" viewBox="0 0 ${scaledW} ${scaledH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${scaledW}" height="${scaledH}" rx="12" fill="none" stroke="#38bdf8" stroke-opacity="0.25" stroke-width="1.5"/>
    </svg>
  `);

  const compositingLayers = [
    { input: foregroundBuffer, top: offsetY, left: offsetX }
  ];

  if (!options.noBorder && (mode === 'smart_blur' || mode === 'dark_canvas')) {
    compositingLayers.push({ input: frameSvg, top: offsetY, left: offsetX });
  }

  // Watermark opcional
  if (options.watermark) {
    const badgeSvg = Buffer.from(getTradeShareBrandingBadgeSvg(220, 52));
    const badgeLeft = targetW - 240;
    const badgeTop = targetH - 72;
    compositingLayers.push({ input: badgeSvg, top: badgeTop, left: badgeLeft });
  }

  let finalPipeline = sharp(backgroundBuffer).composite(compositingLayers);

  if (format === 'png') finalPipeline = finalPipeline.png();
  else if (format === 'webp') finalPipeline = finalPipeline.webp({ quality });
  else finalPipeline = finalPipeline.jpeg({ quality, mozjpeg: true });

  const { data, info } = await finalPipeline.toBuffer({ resolveWithObject: true });

  let savedPath = null;
  if (options.outputPath) {
    fs.writeFileSync(options.outputPath, data);
    savedPath = options.outputPath;
  }

  return {
    buffer: data,
    info,
    preset,
    outputPath: savedPath
  };
}

/**
 * Aplica marca de agua oficial de TradeShare en esquina inferior derecha
 */
async function applyWatermark(pipeline, targetW, targetH) {
  const badgeSvg = Buffer.from(getTradeShareBrandingBadgeSvg(220, 52));
  const badgeLeft = Math.max(10, targetW - 240);
  const badgeTop = Math.max(10, targetH - 72);
  return pipeline.composite([{ input: badgeSvg, top: badgeTop, left: badgeLeft }]);
}

/**
 * Procesa y exporta una imagen automáticamente en todos los ratios clave:
 * - 4:5 (1080x1350)
 * - 1:1 (1080x1080)
 * - 9:16 (1080x1920)
 * - 1.91:1 (1200x630)
 */
export async function batchExportAllRatios(imageInput, outputDir = DEFAULT_OUTPUT_DIR, baseName = 'tradeshare_post', options = {}) {
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const results = {};
  const targets = [
    { key: 'feed_portrait', suffix: 'feed_4x5.jpg', preset: FORMAT_PRESETS.feed_portrait },
    { key: 'feed_square', suffix: 'square_1x1.jpg', preset: FORMAT_PRESETS.feed_square },
    { key: 'vertical_story_reel', suffix: 'vertical_9x16.jpg', preset: FORMAT_PRESETS.vertical_story_reel },
    { key: 'web_seo_og', suffix: 'seo_og_1200x630.jpg', preset: FORMAT_PRESETS.web_seo_og }
  ];

  for (const item of targets) {
    const outFileName = `${baseName}_${item.suffix}`;
    const outFilePath = path.join(outputDir, outFileName);

    const res = await resizeImage(imageInput, item.preset, {
      ...options,
      outputPath: outFilePath
    });

    results[item.key] = {
      preset: item.preset.id,
      name: item.preset.name,
      width: res.info.width,
      height: res.info.height,
      aspectRatio: item.preset.aspectRatio,
      filePath: outFilePath,
      fileName: outFileName,
      sizeBytes: res.info.size
    };
  }

  return {
    success: true,
    baseName,
    outputDir,
    exportedFiles: results
  };
}

// ─── 4. VISUAL CARD STUDIO COMPOSITION (SYNTHETIC GRAPHICS) ───────────────────

/**
 * Función auxiliar para dividir texto en líneas respetando ancho máximo
 */
function wrapTextToLines(text, maxCharsPerLine = 32) {
  if (!text) return [];
  const words = text.split(' ');
  const lines = [];
  let currentLine = '';

  for (const word of words) {
    if ((currentLine + ' ' + word).trim().length <= maxCharsPerLine) {
      currentLine = (currentLine + ' ' + word).trim();
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
}

/**
 * Genera tarjetas visuales sintéticas profesionales de trading
 * @param {object} cardData - Datos del contenido gráfico
 * @param {string|object} targetPresetOrSize - Preset de destino (ej. 'feed_portrait')
 * @param {object} options - Opciones adicionales
 */
export async function generateVisualCard(cardData = {}, targetPresetOrSize = 'feed_portrait', options = {}) {
  const preset = resolvePreset(targetPresetOrSize);
  const width = preset.width;
  const height = preset.height;
  const cardType = cardData.type || 'trading_quote'; // 'trading_quote' | 'smc_setup' | 'infographic_tip' | 'creator_slot_card'

  let svgContent = '';

  switch (cardType) {
    case 'smc_setup':
    case 'chart_card':
      svgContent = renderSMCChartCardSvg(cardData, width, height);
      break;
    case 'infographic_tip':
      svgContent = renderInfographicTipCardSvg(cardData, width, height);
      break;
    case 'creator_slot_card':
      svgContent = renderCreatorSlotCardSvg(cardData, width, height);
      break;
    case 'trading_quote':
    default:
      svgContent = renderTradingQuoteCardSvg(cardData, width, height);
      break;
  }

  const svgBuffer = Buffer.from(svgContent);
  const format = options.format || 'jpeg';
  const quality = options.quality || 92;

  let pipeline = sharp(svgBuffer);
  if (format === 'png') pipeline = pipeline.png();
  else if (format === 'webp') pipeline = pipeline.webp({ quality });
  else pipeline = pipeline.jpeg({ quality, mozjpeg: true });

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });

  let savedPath = null;
  if (options.outputPath) {
    fs.writeFileSync(options.outputPath, data);
    savedPath = options.outputPath;
  }

  return {
    buffer: data,
    info,
    preset,
    cardType,
    outputPath: savedPath
  };
}

/**
 * 1. Generador de Tarjetas de Citas de Trading de Alta Retención
 */
function renderTradingQuoteCardSvg(data, W, H) {
  const title = (data.category || 'PSICOLOGÍA & GESTIÓN DE RIESGO').toUpperCase();
  const quote = data.quote || 'El mercado no te conoce ni tiene nada personal contra ti. Tu única misión es gestionar el riesgo con disciplina matemática y aceptar la incertidumbre.';
  const author = data.author || 'Mark Douglas — Trading in the Zone';
  const metric = data.metric || '🎯 Win-Rate: 45% • R:R 1:3 • Asimetría Positiva';
  const cta = data.cta || 'TradeShare • Bitácora Auditada & Gestión Pro';

  const wrappedQuote = wrapTextToLines(quote, W >= 1200 ? 38 : (W <= 1080 && H >= 1800 ? 26 : 30));
  const fontSize = wrappedQuote.length > 5 ? (W <= 1080 && H >= 1800 ? 42 : 36) : (W <= 1080 && H >= 1800 ? 54 : 44);
  const lineHeight = fontSize * 1.35;

  const quoteStartY = H * 0.38 - (wrappedQuote.length * lineHeight) / 2;

  const quoteLinesSvg = wrappedQuote.map((line, idx) => {
    return `<text x="${W / 2}" y="${quoteStartY + idx * lineHeight}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="${fontSize}" font-weight="800" fill="#f8fafc" text-anchor="middle" letter-spacing="-0.5">${escapeXml(line)}</text>`;
  }).join('\n');

  return `
  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#060913"/>
        <stop offset="50%" stop-color="#0a1224"/>
        <stop offset="100%" stop-color="#03050a"/>
      </linearGradient>
      <linearGradient id="neonGlow" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#06b6d4"/>
        <stop offset="50%" stop-color="#3b82f6"/>
        <stop offset="100%" stop-color="#a855f7"/>
      </linearGradient>
      <radialGradient id="centerGlow" cx="50%" cy="40%" r="50%">
        <stop offset="0%" stop-color="#06b6d4" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="#06b6d4" stop-opacity="0"/>
      </radialGradient>
      <pattern id="grid" width="45" height="45" patternUnits="userSpaceOnUse">
        <path d="M 45 0 L 0 0 0 45" fill="none" stroke="#1e293b" stroke-width="0.8" stroke-opacity="0.25"/>
      </pattern>
      <filter id="cardShadow" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="16" stdDeviation="24" flood-color="#000000" flood-opacity="0.65"/>
      </filter>
    </defs>

    <!-- Canvas Background -->
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <rect width="${W}" height="${H}" fill="url(#grid)"/>
    <rect width="${W}" height="${H}" fill="url(#centerGlow)"/>

    <!-- Top Glow Header Banner -->
    <g transform="translate(${W * 0.08}, ${H * 0.06})">
      <rect x="0" y="0" width="${W * 0.84}" height="64" rx="16" fill="#0f172a" fill-opacity="0.8" stroke="#1e293b" stroke-width="1.5"/>
      
      <!-- Category Tag Pill -->
      <rect x="18" y="14" width="220" height="36" rx="10" fill="#06b6d4" fill-opacity="0.18" stroke="#06b6d4" stroke-width="1"/>
      <text x="128" y="38" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="900" fill="#38bdf8" text-anchor="middle" letter-spacing="1.2">
        ${escapeXml(title)}
      </text>

      <!-- Brand Micro-Badge -->
      <text x="${W * 0.84 - 24}" y="38" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="800" fill="#94a3b8" text-anchor="end" letter-spacing="1.5">
        TRADESHARE <tspan fill="#38bdf8">PRO</tspan>
      </text>
    </g>

    <!-- Center Card Box -->
    <g transform="translate(${W * 0.08}, ${H * 0.16})">
      <rect x="0" y="0" width="${W * 0.84}" height="${H * 0.68}" rx="28" fill="#0b1120" fill-opacity="0.82" stroke="url(#neonGlow)" stroke-width="1.6" filter="url(#cardShadow)"/>
      
      <!-- Glowing Quote Mark -->
      <text x="${W * 0.42}" y="110" font-family="Georgia, serif" font-size="130" font-weight="900" fill="url(#neonGlow)" fill-opacity="0.25" text-anchor="middle">“</text>

      <!-- Quote Lines -->
      <g transform="translate(-${W * 0.08}, -${H * 0.16})">
        ${quoteLinesSvg}
      </g>

      <!-- Author Attribution -->
      <g transform="translate(${W * 0.42}, ${H * 0.50})">
        <line x1="-120" y1="0" x2="120" y2="0" stroke="url(#neonGlow)" stroke-width="2" stroke-linecap="round"/>
        <text x="0" y="34" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="20" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="0.8">
          ${escapeXml(author)}
        </text>
      </g>

      <!-- Metric Highlight Box -->
      <g transform="translate(${W * 0.06}, ${H * 0.58})">
        <rect x="0" y="0" width="${W * 0.72}" height="56" rx="14" fill="#030712" fill-opacity="0.9" stroke="#1e293b" stroke-width="1"/>
        <text x="${W * 0.36}" y="35" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14.5" font-weight="700" fill="#10b981" text-anchor="middle" letter-spacing="0.6">
          ${escapeXml(metric)}
        </text>
      </g>
    </g>

    <!-- Bottom Footer Bar -->
    <g transform="translate(${W * 0.08}, ${H * 0.88})">
      <rect x="0" y="0" width="${W * 0.84}" height="58" rx="14" fill="#0f172a" fill-opacity="0.75" stroke="#1e293b" stroke-width="1"/>
      
      <!-- Icon & Text -->
      <circle cx="32" cy="29" r="10" fill="#10b981"/>
      <polygon points="28,29 31,33 37,25" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      
      <text x="56" y="35" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="700" fill="#cbd5e1" letter-spacing="0.5">
        ${escapeXml(cta)}
      </text>

      <text x="${W * 0.84 - 24}" y="35" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="800" fill="#38bdf8" text-anchor="end" letter-spacing="1">
        trade-share.com
      </text>
    </g>
  </svg>
  `;
}

/**
 * 2. Generador de Tarjeta con Gráfico Estilizado SMC (Candlesticks, Order Blocks, Liquidity Sweeps)
 */
function renderSMCChartCardSvg(data, W, H) {
  const pair = data.pair || 'EUR / USD';
  const session = data.session || 'Killzone Nueva York (09:30 EST)';
  const setupName = data.setupName || 'Order Block + Stop Hunt de Liquidez';
  const riskReward = data.riskReward || '1:4.5 R';
  const winRate = data.winRate || '68% Win-Rate Auditado';
  const takeaway = data.takeaway || 'Regla SMC: Esperar la toma de liquidez previa antes de confirmar la entrada en el Order Block mitigado.';

  return `
  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#050811"/>
        <stop offset="60%" stop-color="#0b1329"/>
        <stop offset="100%" stop-color="#03050a"/>
      </linearGradient>
      <linearGradient id="neonCyan" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#06b6d4"/>
        <stop offset="100%" stop-color="#3b82f6"/>
      </linearGradient>
      <linearGradient id="bullGreen" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#10b981"/>
        <stop offset="100%" stop-color="#059669"/>
      </linearGradient>
      <linearGradient id="bearRed" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#ef4444"/>
        <stop offset="100%" stop-color="#b91c1c"/>
      </linearGradient>
      <pattern id="chartGrid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" stroke-width="0.8" stroke-opacity="0.3"/>
      </pattern>
    </defs>

    <!-- Canvas Background -->
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <rect width="${W}" height="${H}" fill="url(#chartGrid)"/>

    <!-- Header Box -->
    <g transform="translate(${W * 0.08}, ${H * 0.05})">
      <rect x="0" y="0" width="${W * 0.84}" height="84" rx="20" fill="#0f172a" fill-opacity="0.85" stroke="#334155" stroke-width="1.5"/>
      
      <!-- Pair Badge -->
      <rect x="18" y="16" width="160" height="52" rx="12" fill="#0284c7" fill-opacity="0.2" stroke="#38bdf8" stroke-width="1.2"/>
      <text x="98" y="48" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="20" font-weight="900" fill="#38bdf8" text-anchor="middle">
        ${escapeXml(pair)}
      </text>

      <!-- Session Title -->
      <text x="200" y="42" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="800" fill="#ffffff">
        ${escapeXml(setupName)}
      </text>
      <text x="200" y="60" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12" font-weight="600" fill="#94a3b8">
        ${escapeXml(session)}
      </text>

      <!-- R:R Tag -->
      <rect x="${W * 0.84 - 130}" y="20" width="110" height="44" rx="12" fill="#10b981" fill-opacity="0.2" stroke="#10b981" stroke-width="1.2"/>
      <text x="${W * 0.84 - 75}" y="48" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="900" fill="#10b981" text-anchor="middle">
        ${escapeXml(riskReward)}
      </text>
    </g>

    <!-- Stylized Candlestick Chart Area -->
    <g transform="translate(${W * 0.08}, ${H * 0.16})">
      <rect x="0" y="0" width="${W * 0.84}" height="${H * 0.52}" rx="24" fill="#080e1e" fill-opacity="0.9" stroke="#1e293b" stroke-width="1.6"/>
      
      <!-- Order Block Zone Rectangle -->
      <rect x="80" y="${H * 0.28}" width="${W * 0.65}" height="55" rx="8" fill="#06b6d4" fill-opacity="0.14" stroke="#06b6d4" stroke-width="1.5" stroke-dasharray="6,4"/>
      <text x="96" y="${H * 0.28 + 32}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="800" fill="#38bdf8" letter-spacing="1">
        INSTITUTIONAL ORDER BLOCK (DEMAND ZONE)
      </text>

      <!-- Liquidity Sweep Line -->
      <line x1="80" y1="${H * 0.38}" x2="${W * 0.72}" y2="${H * 0.38}" stroke="#ef4444" stroke-width="1.8" stroke-dasharray="4,4"/>
      <text x="${W * 0.70}" y="${H * 0.38 - 8}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12" font-weight="800" fill="#f87171" text-anchor="end">
        ▼ BARRIDO DE LIQUIDEZ (SELL-SIDE LIQUIDITY)
      </text>

      <!-- Candlestick Series (SVG Mockup Vectorial) -->
      <!-- Candle 1 (Bear) -->
      <line x1="120" y1="90" x2="120" y2="240" stroke="#ef4444" stroke-width="2"/>
      <rect x="110" y="120" width="20" height="90" rx="3" fill="url(#bearRed)"/>
      
      <!-- Candle 2 (Bear) -->
      <line x1="160" y1="160" x2="160" y2="290" stroke="#ef4444" stroke-width="2"/>
      <rect x="150" y="190" width="20" height="85" rx="3" fill="url(#bearRed)"/>

      <!-- Candle 3 (Stop Hunt Sweep Spike) -->
      <line x1="200" y1="210" x2="200" y2="${H * 0.40}" stroke="#f59e0b" stroke-width="2.5"/>
      <rect x="190" y="240" width="20" height="50" rx="3" fill="#f59e0b"/>

      <!-- Candle 4 (Bullish Engulfing Reversal) -->
      <line x1="240" y1="130" x2="240" y2="280" stroke="#10b981" stroke-width="2"/>
      <rect x="230" y="150" width="20" height="110" rx="3" fill="url(#bullGreen)"/>

      <!-- Candle 5 (Bull Expansion) -->
      <line x1="280" y1="80" x2="280" y2="210" stroke="#10b981" stroke-width="2"/>
      <rect x="270" y="100" width="20" height="95" rx="3" fill="url(#bullGreen)"/>

      <!-- Candle 6 (Bull Break of Structure) -->
      <line x1="320" y1="40" x2="320" y2="160" stroke="#10b981" stroke-width="2"/>
      <rect x="310" y="60" width="20" height="85" rx="3" fill="url(#bullGreen)"/>

      <!-- Target Arrow & Entry Pinpoint -->
      <circle cx="200" cy="270" r="7" fill="#38bdf8"/>
      <text x="215" y="275" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12" font-weight="900" fill="#38bdf8">
        ENTRY (Order Block Mitigation)
      </text>

      <path d="M 240 180 Q 280 120 340 70" fill="none" stroke="#10b981" stroke-width="3" stroke-linecap="round" stroke-dasharray="6,4"/>
      <polygon points="345,65 332,68 340,80" fill="#10b981"/>
      <text x="350" y="65" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="900" fill="#10b981">
        TP TARGET (+4.5R)
      </text>
    </g>

    <!-- Key Metrics & Rule Takeaway Box -->
    <g transform="translate(${W * 0.08}, ${H * 0.70})">
      <rect x="0" y="0" width="${W * 0.84}" height="${H * 0.18}" rx="20" fill="#0b1120" fill-opacity="0.9" stroke="#1e293b" stroke-width="1.5"/>
      
      <!-- Header Badge -->
      <rect x="20" y="16" width="180" height="32" rx="8" fill="#10b981" fill-opacity="0.15" stroke="#10b981" stroke-width="1"/>
      <text x="110" y="37" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12" font-weight="800" fill="#10b981" text-anchor="middle">
        ${escapeXml(winRate)}
      </text>

      <!-- Takeaway Text -->
      <g transform="translate(24, 66)">
        <text x="0" y="0" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="15" font-weight="700" fill="#f1f5f9" letter-spacing="0.2">
          💡 REGLA DE ORO OPERATIVA:
        </text>
        <text x="0" y="24" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13.5" font-weight="500" fill="#94a3b8">
          ${escapeXml(takeaway.substring(0, 95))}
        </text>
      </g>
    </g>

    <!-- Footer Bar -->
    <g transform="translate(${W * 0.08}, ${H * 0.90})">
      <rect x="0" y="0" width="${W * 0.84}" height="54" rx="14" fill="#0f172a" fill-opacity="0.8" stroke="#1e293b" stroke-width="1"/>
      <text x="24" y="34" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="700" fill="#94a3b8">
        🛡️ Aurora OS • Gestión de Drawdown Automatizada
      </text>
      <text x="${W * 0.84 - 24}" y="34" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="800" fill="#38bdf8" text-anchor="end">
        TradeShare Suite
      </text>
    </g>
  </svg>
  `;
}

/**
 * 3. Generador de Tarjeta Infográfica / Tips de Trading
 */
function renderInfographicTipCardSvg(data, W, H) {
  const title = data.title || '3 REGLAS PARA DOMINAR EL DRAWDOWN EN RETOS DE FONDEO';
  const subtitle = data.subtitle || 'La diferencia entre quemar una cuenta y fondear $100K';
  const points = data.points || [
    'Arriesga máximo el 0.5% por operación en fases de evaluación.',
    'Establece un límite de pérdida diaria estricto de -2% y apaga la pantalla.',
    'Audita cada trade en tu bitácora para conocer tu esperanza matemática real.'
  ];
  const cta = data.cta || 'Descarga la Bitácora Profesional en trade-share.com';

  const pointSvg = points.map((pt, i) => {
    const yPos = 85 + i * 85;
    return `
      <g transform="translate(24, ${yPos})">
        <circle cx="20" cy="20" r="18" fill="#06b6d4" fill-opacity="0.2" stroke="#06b6d4" stroke-width="1.5"/>
        <text x="20" y="26" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="15" font-weight="900" fill="#38bdf8" text-anchor="middle">
          0${i + 1}
        </text>
        <text x="56" y="25" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="700" fill="#f8fafc">
          ${escapeXml(pt.substring(0, 68))}
        </text>
      </g>
    `;
  }).join('\n');

  return `
  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#070b16"/>
        <stop offset="50%" stop-color="#0d1830"/>
        <stop offset="100%" stop-color="#04060d"/>
      </linearGradient>
      <linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#06b6d4"/>
        <stop offset="100%" stop-color="#8b5cf6"/>
      </linearGradient>
    </defs>

    <!-- Canvas -->
    <rect width="${W}" height="${H}" fill="url(#bg)"/>

    <!-- Header Box -->
    <g transform="translate(${W * 0.08}, ${H * 0.06})">
      <rect x="0" y="0" width="${W * 0.84}" height="${H * 0.18}" rx="24" fill="#0f172a" fill-opacity="0.9" stroke="url(#accent)" stroke-width="1.8"/>
      
      <rect x="24" y="20" width="170" height="30" rx="8" fill="#38bdf8" fill-opacity="0.2"/>
      <text x="109" y="40" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="11" font-weight="900" fill="#38bdf8" text-anchor="middle" letter-spacing="1">
        MANUAL DE RIESGO
      </text>

      <text x="24" y="85" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="${W >= 1200 ? 24 : 20}" font-weight="900" fill="#ffffff" letter-spacing="-0.5">
        ${escapeXml(title)}
      </text>
      <text x="24" y="115" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="600" fill="#94a3b8">
        ${escapeXml(subtitle)}
      </text>
    </g>

    <!-- Body Points Area -->
    <g transform="translate(${W * 0.08}, ${H * 0.27})">
      <rect x="0" y="0" width="${W * 0.84}" height="${H * 0.58}" rx="24" fill="#0b1120" fill-opacity="0.85" stroke="#1e293b" stroke-width="1.5"/>
      ${pointSvg}
    </g>

    <!-- Footer -->
    <g transform="translate(${W * 0.08}, ${H * 0.88})">
      <rect x="0" y="0" width="${W * 0.84}" height="60" rx="16" fill="#0f172a" stroke="#1e293b" stroke-width="1"/>
      <text x="${W * 0.42}" y="36" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14.5" font-weight="800" fill="#38bdf8" text-anchor="middle">
        ${escapeXml(cta)}
      </text>
    </g>
  </svg>
  `;
}

/**
 * 4. Generador de Tarjeta para Human Creator Slot (Plantilla auténtica del creador)
 */
function renderCreatorSlotCardSvg(data, W, H) {
  const creatorTitle = (data.title || 'ESPACIO DEL CREADOR: TRADE REAL AUDITADO').toUpperCase();
  const instruction = data.instruction || 'Sube aquí la captura de tu entrada en MetaTrader 5 o tu foto de la sesión de Londres.';
  const tip = data.tip || 'Tip: La autenticidad humana supera a cualquier render sintético. Muestra los números reales.';

  return `
  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#080c18"/>
        <stop offset="100%" stop-color="#020408"/>
      </linearGradient>
      <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#f59e0b"/>
        <stop offset="100%" stop-color="#fbbf24"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    
    <g transform="translate(${W * 0.08}, ${H * 0.12})">
      <rect x="0" y="0" width="${W * 0.84}" height="${H * 0.74}" rx="28" fill="#0d1424" stroke="url(#gold)" stroke-width="2" stroke-dasharray="8,6"/>
      
      <circle cx="${W * 0.42}" cy="${H * 0.22}" r="50" fill="#f59e0b" fill-opacity="0.15"/>
      <text x="${W * 0.42}" y="${H * 0.24}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="48" text-anchor="middle">📸</text>

      <text x="${W * 0.42}" y="${H * 0.36}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="22" font-weight="900" fill="#fbbf24" text-anchor="middle" letter-spacing="0.5">
        ${escapeXml(creatorTitle)}
      </text>

      <text x="${W * 0.42}" y="${H * 0.44}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="600" fill="#e2e8f0" text-anchor="middle">
        ${escapeXml(instruction.substring(0, 80))}
      </text>

      <rect x="${W * 0.06}" y="${H * 0.54}" width="${W * 0.72}" height="60" rx="14" fill="#030712" stroke="#334155" stroke-width="1"/>
      <text x="${W * 0.42}" y="${H * 0.54 + 36}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="600" fill="#94a3b8" text-anchor="middle">
        ${escapeXml(tip)}
      </text>
    </g>
  </svg>
  `;
}

function escapeXml(unsafe) {
  if (typeof unsafe !== 'string') return '';
  return unsafe.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case '\'': return '&apos;';
      case '"': return '&quot;';
      default: return c;
    }
  });
}

// ─── 5. CLI RUNNER ────────────────────────────────────────────────────────────

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  (async () => {
    console.log('🎨 [image-resizer-studio] Ejecución directa vía CLI.');
    const args = process.argv.slice(2);

    let inputPath = null;
    let presetArg = 'feed_portrait';
    let quoteArg = null;
    let authorArg = 'TradeShare Research';

    args.forEach(arg => {
      if (arg.startsWith('--input=')) inputPath = arg.split('=')[1];
      if (arg.startsWith('--preset=')) presetArg = arg.split('=')[1];
      if (arg.startsWith('--quote=')) quoteArg = arg.split('=')[1];
      if (arg.startsWith('--author=')) authorArg = arg.split('=')[1];
    });

    if (inputPath) {
      console.log(`🖼️ Redimensionando ${inputPath} a formato ${presetArg}...`);
      const res = await resizeImage(inputPath, presetArg, {
        outputPath: path.join(DEFAULT_OUTPUT_DIR, `cli_resized_${Date.now()}.jpg`),
        watermark: true
      });
      console.log(`✅ Imagen generada exitosamente: ${res.outputPath} (${res.info.width}x${res.info.height})`);
    } else {
      console.log('✨ Generando tarjeta sintética de prueba...');
      const res = await generateVisualCard({
        type: 'trading_quote',
        quote: quoteArg || 'En el trading profesional, la consistencia no nace de acertar siempre, sino de no destruirte cuando el mercado se equivoca.',
        author: authorArg,
        category: 'PSICOLOGÍA CUÁNTICA & RIESGO'
      }, presetArg, {
        outputPath: path.join(DEFAULT_OUTPUT_DIR, `cli_card_${Date.now()}.jpg`)
      });
      console.log(`✅ Tarjeta generada exitosamente: ${res.outputPath} (${res.info.width}x${res.info.height})`);
    }
  })();
}
