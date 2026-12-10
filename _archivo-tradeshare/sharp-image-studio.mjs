/**
 * sharp-image-studio.mjs — High-Performance Sharp Image & Visual Studio
 * ══════════════════════════════════════════════════════════════════════════════════
 * TradeShare Growth OS & Aurora Social Bridge
 * 
 * Genera y adapta imágenes en alta resolución con Sharp:
 * 1. Tarjetas Sociales Autónomas (Square 1080x1080, Portrait 1080x1350, Story 1080x1920, Banner 1200x675)
 * 2. Adaptador de Imágenes del Creador (Auto-resizing y enmarcado estético de charts/trades)
 * 3. Composición SVG con tipografía nítida, degradados ciber-trading y badges institucionales
 * ══════════════════════════════════════════════════════════════════════════════════
 */

import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const FEED_DIR = path.join(PROJECT_ROOT, 'public', 'images', 'feed');
const STORIES_DIR = path.join(PROJECT_ROOT, 'public', 'images', 'historias');
const CREATOR_DIR = path.join(PROJECT_ROOT, 'public', 'images', 'creator');
const GENERATED_POSTS_DIR = path.join(PROJECT_ROOT, 'public', 'generated_posts');

// Asegurar directorios
[FEED_DIR, STORIES_DIR, CREATOR_DIR, GENERATED_POSTS_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

export function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function wrapText(text, maxCharsPerLine = 30) {
  if (!text) return [];
  const words = text.trim().split(/\s+/);
  const lines = [];
  let currentLine = '';

  for (const word of words) {
    if ((currentLine + ' ' + word).trim().length > maxCharsPerLine) {
      if (currentLine) lines.push(currentLine.trim());
      currentLine = word;
    } else {
      currentLine = (currentLine + ' ' + word).trim();
    }
  }
  if (currentLine) lines.push(currentLine.trim());
  return lines;
}

/**
 * Genera el paquete completo de 4 formatos exactos para un post del Daily Pack
 */
export async function generateDailyPackImages({ title, category = 'Psicología', hook = '', takeaway = '', pillar = 'Educación', id = Date.now() }) {
  const cleanTitle = title || 'Dominio del Drawdown y Bitácora';
  const cleanCategory = category.toUpperCase();
  const cleanTakeaway = takeaway || 'Auditar cada trade antes de disparar la orden elimina el 80% de las pérdidas emocionales.';
  const timestamp = id;

  const results = {};

  // 1. SQUARE (1080x1080) — Instagram Feed, TradeShare Feed & Facebook
  const squareFilename = `daily_square_${timestamp}.png`;
  const squarePath = path.join(FEED_DIR, squareFilename);
  const squareSvg = buildSocialCardSvg({
    width: 1080,
    height: 1080,
    title: cleanTitle,
    category: cleanCategory,
    hook,
    takeaway: cleanTakeaway,
    pillar,
    format: 'square'
  });
  await sharp(Buffer.from(squareSvg)).png({ quality: 92 }).toFile(squarePath);
  results.square = `/images/feed/${squareFilename}`;

  // 2. PORTRAIT (1080x1350) — Instagram Portrait Feed (4:5)
  const portraitFilename = `daily_portrait_${timestamp}.png`;
  const portraitPath = path.join(FEED_DIR, portraitFilename);
  const portraitSvg = buildSocialCardSvg({
    width: 1080,
    height: 1350,
    title: cleanTitle,
    category: cleanCategory,
    hook,
    takeaway: cleanTakeaway,
    pillar,
    format: 'portrait'
  });
  await sharp(Buffer.from(portraitSvg)).png({ quality: 92 }).toFile(portraitPath);
  results.portrait = `/images/feed/${portraitFilename}`;

  // 3. VERTICAL / STORY / REEL (1080x1920) — Stories, Reels Cover & TikTok (9:16)
  const verticalFilename = `daily_story_${timestamp}.png`;
  const verticalPath = path.join(STORIES_DIR, verticalFilename);
  const verticalSvg = buildSocialCardSvg({
    width: 1080,
    height: 1920,
    title: cleanTitle,
    category: cleanCategory,
    hook,
    takeaway: cleanTakeaway,
    pillar,
    format: 'vertical'
  });
  await sharp(Buffer.from(verticalSvg)).png({ quality: 92 }).toFile(verticalPath);
  results.vertical = `/images/historias/${verticalFilename}`;

  // 4. HORIZONTAL / BANNER (1200x675) — X (Twitter), LinkedIn, Web Blog Header (16:9)
  const bannerFilename = `daily_banner_${timestamp}.png`;
  const bannerPath = path.join(FEED_DIR, bannerFilename);
  const bannerSvg = buildSocialCardSvg({
    width: 1200,
    height: 675,
    title: cleanTitle,
    category: cleanCategory,
    hook,
    takeaway: cleanTakeaway,
    pillar,
    format: 'horizontal'
  });
  await sharp(Buffer.from(bannerSvg)).png({ quality: 92 }).toFile(bannerPath);
  results.horizontal = `/images/feed/${bannerFilename}`;

  return results;
}

/**
 * Motor SVG paramétrico para tarjetas con diseño Vercel/Linear Dark Mode & Neon Trading
 */
function buildSocialCardSvg({ width, height, title, category, hook, takeaway, pillar, format }) {
  const isHorizontal = format === 'horizontal';
  const isVertical = format === 'vertical';
  const isPortrait = format === 'portrait';

  // Paleta de colores temáticos según categoría
  let accentColor = '#38bdf8'; // Sky cyan por defecto
  let secondaryAccent = '#6366f1'; // Indigo
  let badgeIcon = '⚡';

  if (category.includes('PSICO') || category.includes('FOMO') || category.includes('MIND')) {
    accentColor = '#a855f7'; // Purple
    secondaryAccent = '#ec4899'; // Pink
    badgeIcon = '🧠';
  } else if (category.includes('RIESGO') || category.includes('DRAWDOWN') || category.includes('FONDEO')) {
    accentColor = '#10b981'; // Emerald
    secondaryAccent = '#06b6d4'; // Cyan
    badgeIcon = '🛡️';
  } else if (category.includes('SMART') || category.includes('SMC') || category.includes('ORDER')) {
    accentColor = '#f59e0b'; // Amber gold
    secondaryAccent = '#f97316'; // Orange
    badgeIcon = '📈';
  } else if (category.includes('SCALP') || category.includes('FUTUROS') || category.includes('ORO')) {
    accentColor = '#06b6d4'; // Cyan
    secondaryAccent = '#3b82f6'; // Blue
    badgeIcon = '⚡';
  }

  // Dimensiones y márgenes adaptativos
  const padX = isHorizontal ? 80 : 80;
  const topY = isHorizontal ? 60 : 100;
  const maxChars = isHorizontal ? 42 : (isVertical ? 26 : 28);
  const titleLines = wrapText(title, maxChars).slice(0, 4);

  // Generar SVG de líneas de título
  const titleFontSize = isHorizontal ? 38 : (isVertical ? 48 : 44);
  const titleLineHeight = isHorizontal ? 48 : (isVertical ? 62 : 56);
  const titleStartY = isHorizontal ? 170 : (isVertical ? 420 : 340);

  const titleSvg = titleLines.map((line, i) => {
    return `<text x="${padX}" y="${titleStartY + (i * titleLineHeight)}" fill="#ffffff" font-size="${titleFontSize}" font-weight="800" font-family="-apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif" letter-spacing="-0.02em">${escapeXml(line)}</text>`;
  }).join('');

  // Takeaway box
  const takeawayLines = wrapText(takeaway, isHorizontal ? 65 : (isVertical ? 36 : 40)).slice(0, 3);
  const takeawayBoxY = isHorizontal ? 370 : (isVertical ? 980 : 660);
  const takeawayBoxH = isHorizontal ? 160 : (isVertical ? 280 : 220);
  const takeawayBoxW = width - (padX * 2);

  const takeawaySvg = takeawayLines.map((line, i) => {
    const fs = isHorizontal ? 17 : (isVertical ? 24 : 20);
    const lh = isHorizontal ? 24 : (isVertical ? 36 : 30);
    return `<text x="${padX + 35}" y="${takeawayBoxY + (isHorizontal ? 80 : (isVertical ? 120 : 95)) + (i * lh)}" fill="#cbd5e1" font-size="${fs}" font-family="-apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif">${escapeXml(line)}</text>`;
  }).join('');

  // Footer branding position
  const footerY = height - (isHorizontal ? 50 : 80);

  return `
  <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#080c14"/>
        <stop offset="50%" stop-color="#0f172a"/>
        <stop offset="100%" stop-color="#020617"/>
      </linearGradient>
      <linearGradient id="boxGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#1e293b" stop-opacity="0.8"/>
        <stop offset="100%" stop-color="#0f172a" stop-opacity="0.95"/>
      </linearGradient>
      <linearGradient id="accentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${accentColor}"/>
        <stop offset="100%" stop-color="${secondaryAccent}"/>
      </linearGradient>
    </defs>

    <!-- Background Base -->
    <rect width="${width}" height="${height}" fill="url(#bgGrad)"/>

    <!-- Glow Orbs (Aurora Effect) -->
    <circle cx="${width - 150}" cy="150" r="${isHorizontal ? 220 : 350}" fill="${accentColor}" opacity="0.12"/>
    <circle cx="150" cy="${height - 200}" r="${isHorizontal ? 180 : 300}" fill="${secondaryAccent}" opacity="0.08"/>

    <!-- Subtle Grid Pattern -->
    <g opacity="0.06" stroke="#ffffff" stroke-width="1">
      <line x1="0" y1="${height * 0.25}" x2="${width}" y2="${height * 0.25}"/>
      <line x1="0" y1="${height * 0.5}" x2="${width}" y2="${height * 0.5}"/>
      <line x1="0" y1="${height * 0.75}" x2="${width}" y2="${height * 0.75}"/>
      <line x1="${width * 0.33}" y1="0" x2="${width * 0.33}" y2="${height}"/>
      <line x1="${width * 0.66}" y1="0" x2="${width * 0.66}" y2="${height}"/>
    </g>

    <!-- Top Badge / Category Pill -->
    <rect x="${padX}" y="${topY}" width="240" height="${isHorizontal ? 36 : 46}" rx="${isHorizontal ? 18 : 23}" fill="#1e293b" stroke="${accentColor}" stroke-width="1.5"/>
    <text x="${padX + 22}" y="${topY + (isHorizontal ? 23 : 29)}" fill="${accentColor}" font-size="${isHorizontal ? 15 : 18}" font-weight="700" font-family="-apple-system, BlinkMacSystemFont, 'Inter', sans-serif" letter-spacing="0.05em">
      ${badgeIcon} ${escapeXml(category.substring(0, 18))}
    </text>

    <!-- Top Right OS Pill -->
    <text x="${width - padX}" y="${topY + (isHorizontal ? 23 : 29)}" fill="#64748b" font-size="${isHorizontal ? 14 : 16}" font-weight="600" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'Inter', sans-serif">
      TradeShare • Aurora Growth OS
    </text>

    <!-- Title Lines -->
    ${titleSvg}

    <!-- Key Takeaway Container Card -->
    <rect x="${padX}" y="${takeawayBoxY}" width="${takeawayBoxW}" height="${takeawayBoxH}" rx="18" fill="url(#boxGrad)" stroke="#334155" stroke-width="1.5"/>
    <rect x="${padX}" y="${takeawayBoxY}" width="6" height="${takeawayBoxH}" rx="3" fill="url(#accentGrad)"/>
    
    <text x="${padX + 35}" y="${takeawayBoxY + (isHorizontal ? 42 : (isVertical ? 65 : 52))}" fill="${accentColor}" font-size="${isHorizontal ? 18 : (isVertical ? 26 : 22)}" font-weight="800" font-family="-apple-system, BlinkMacSystemFont, 'Inter', sans-serif" letter-spacing="-0.01em">
      💡 CLAVE DE GESTIÓN INSTITUCIONAL:
    </text>
    
    ${takeawaySvg}

    <!-- Footer Divider Line -->
    <line x1="${padX}" y1="${footerY - (isHorizontal ? 20 : 35)}" x2="${width - padX}" y2="${footerY - (isHorizontal ? 20 : 35)}" stroke="#1e293b" stroke-width="1.5"/>

    <!-- Footer Brand & Social -->
    <text x="${padX}" y="${footerY}" fill="#f8fafc" font-size="${isHorizontal ? 20 : 24}" font-weight="800" font-family="-apple-system, BlinkMacSystemFont, 'Inter', sans-serif">
      TradeShare <tspan fill="#64748b" font-weight="400" font-size="${isHorizontal ? 16 : 19}">| Bitácora &amp; Psicología Pro</tspan>
    </text>
    <text x="${width - padX}" y="${footerY}" fill="${accentColor}" font-size="${isHorizontal ? 16 : 19}" font-weight="700" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, 'Inter', sans-serif">
      @tradeshare.ok
    </text>
  </svg>
  `;
}

/**
 * Procesa la imagen subida por el creador (chart / trade / foto) y genera los 3 formatos exactos con Sharp
 */
export async function resizeAndBrandCreatorUpload(imageBuffer, { title = 'Trade del Creador', tradeType = 'Ganador', pnl = '+0%', asset = 'NQ/Oro', author = 'Trader Creador', id = Date.now() }) {
  const timestamp = id;
  const results = {};

  // Asegurar que el buffer sea válido
  const image = sharp(imageBuffer);
  const metadata = await image.metadata();

  // Color de badge según tipo de trade
  let pnlColor = '#10b981'; // Verde Ganador
  if (tradeType.toLowerCase().includes('perd') || pnl.includes('-')) {
    pnlColor = '#ef4444'; // Rojo Lección
  } else if (tradeType.toLowerCase().includes('even') || tradeType.toLowerCase().includes('be')) {
    pnlColor = '#38bdf8'; // Azul BE
  }

  // 1. FORMATO SQUARE (1080x1080) — Feed IG & TradeShare
  const squareFilename = `creator_square_${timestamp}.png`;
  const squarePath = path.join(CREATOR_DIR, squareFilename);

  // Resize user image to fit comfortably inside 1080x1080
  const resizedChartSquare = await sharp(imageBuffer)
    .resize(960, 720, { fit: 'inside', withoutEnlargement: false })
    .toBuffer();

  const squareMeta = await sharp(resizedChartSquare).metadata();
  const topOffsetSquare = Math.round((800 - squareMeta.height) / 2) + 120;
  const leftOffsetSquare = Math.round((1080 - squareMeta.width) / 2);

  const squareBgSvg = `
  <svg width="1080" height="1080" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="cbg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#090d16"/>
        <stop offset="100%" stop-color="#020408"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#cbg)"/>
    
    <!-- Top Header -->
    <rect x="60" y="45" width="220" height="42" rx="21" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
    <text x="170" y="72" fill="#38bdf8" font-size="16" font-weight="bold" text-anchor="middle" font-family="sans-serif">📸 ESPACIO DEL CREADOR</text>
    
    <!-- Trade Info Pill -->
    <rect x="760" y="45" width="260" height="42" rx="21" fill="#132032" stroke="${pnlColor}" stroke-width="1.5"/>
    <text x="890" y="72" fill="${pnlColor}" font-size="16" font-weight="bold" text-anchor="middle" font-family="sans-serif">${escapeXml(asset)} • ${escapeXml(pnl)}</text>

    <!-- Title Bar -->
    <text x="60" y="125" fill="#ffffff" font-size="24" font-weight="bold" font-family="sans-serif">${escapeXml(title.substring(0, 55))}</text>

    <!-- Chart Container Border -->
    <rect x="${leftOffsetSquare - 6}" y="${topOffsetSquare - 6}" width="${squareMeta.width + 12}" height="${squareMeta.height + 12}" rx="12" fill="none" stroke="#334155" stroke-width="2"/>

    <!-- Bottom Footer -->
    <line x1="60" y1="1000" x2="1020" y2="1000" stroke="#1e293b" stroke-width="1.5"/>
    <text x="60" y="1040" fill="#f8fafc" font-size="20" font-weight="bold" font-family="sans-serif">TradeShare Creadores <tspan fill="#64748b" font-weight="normal" font-size="16">| Trade Real Auditado</tspan></text>
    <text x="1020" y="1040" fill="#38bdf8" font-size="16" font-weight="bold" text-anchor="end" font-family="sans-serif">@tradeshare.ok</text>
  </svg>`;

  await sharp(Buffer.from(squareBgSvg))
    .composite([{ input: resizedChartSquare, top: topOffsetSquare, left: leftOffsetSquare }])
    .png({ quality: 94 })
    .toFile(squarePath);

  // Copiar también a FEED_DIR para que sea visible en media feed
  const feedSquarePath = path.join(FEED_DIR, squareFilename);
  fs.copyFileSync(squarePath, feedSquarePath);
  results.square = `/images/creator/${squareFilename}`;

  // 2. FORMATO VERTICAL (1080x1920) — Stories, Reels & TikTok (9:16)
  const verticalFilename = `creator_vertical_${timestamp}.png`;
  const verticalPath = path.join(STORIES_DIR, verticalFilename);

  const resizedChartVertical = await sharp(imageBuffer)
    .resize(980, 1100, { fit: 'inside', withoutEnlargement: false })
    .toBuffer();

  const vertMeta = await sharp(resizedChartVertical).metadata();
  const topOffsetVert = Math.round((1400 - vertMeta.height) / 2) + 220;
  const leftOffsetVert = Math.round((1080 - vertMeta.width) / 2);

  const verticalBgSvg = `
  <svg width="1080" height="1920" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="vbg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#080c14"/>
        <stop offset="40%" stop-color="#0f172a"/>
        <stop offset="100%" stop-color="#020617"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#vbg)"/>
    
    <!-- Glow -->
    <circle cx="540" cy="300" r="300" fill="${pnlColor}" opacity="0.12"/>
    
    <!-- Top Header -->
    <rect x="80" y="120" width="300" height="56" rx="28" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
    <text x="230" y="156" fill="#38bdf8" font-size="20" font-weight="bold" text-anchor="middle" font-family="sans-serif">📸 TRADE DEL CREADOR</text>
    
    <!-- Asset & Result Badge -->
    <rect x="680" y="120" width="320" height="56" rx="28" fill="#132032" stroke="${pnlColor}" stroke-width="2"/>
    <text x="840" y="156" fill="${pnlColor}" font-size="22" font-weight="bold" text-anchor="middle" font-family="sans-serif">${escapeXml(asset)} • ${escapeXml(pnl)}</text>

    <!-- Title -->
    <text x="80" y="240" fill="#ffffff" font-size="36" font-weight="bold" font-family="sans-serif">${escapeXml(title.substring(0, 40))}</text>
    <text x="80" y="285" fill="#94a3b8" font-size="22" font-family="sans-serif">Tipo: ${escapeXml(tradeType)} • Auditado en Bitácora Pro</text>

    <!-- Chart Frame -->
    <rect x="${leftOffsetVert - 8}" y="${topOffsetVert - 8}" width="${vertMeta.width + 16}" height="${vertMeta.height + 16}" rx="16" fill="none" stroke="#334155" stroke-width="2.5"/>

    <!-- Bottom CTA Card -->
    <rect x="80" y="1660" width="920" height="150" rx="20" fill="#131d2e" stroke="#334155" stroke-width="1.5"/>
    <text x="120" y="1720" fill="#38bdf8" font-size="26" font-weight="bold" font-family="sans-serif">📊 Registrá tus trades en TradeShare</text>
    <text x="120" y="1765" fill="#cbd5e1" font-size="20" font-family="sans-serif">Link en Bio / Bitácora gratuita y análisis de Drawdown</text>

    <text x="540" y="1860" fill="#64748b" font-size="18" text-anchor="middle" font-family="sans-serif">TradeShare Creator Network • @tradeshare.ok</text>
  </svg>`;

  await sharp(Buffer.from(verticalBgSvg))
    .composite([{ input: resizedChartVertical, top: topOffsetVert, left: leftOffsetVert }])
    .png({ quality: 94 })
    .toFile(verticalPath);

  results.vertical = `/images/historias/${verticalFilename}`;

  // 3. FORMATO HORIZONTAL (1200x675) — X (Twitter), LinkedIn, Web Banner (16:9)
  const bannerFilename = `creator_banner_${timestamp}.png`;
  const bannerPath = path.join(FEED_DIR, bannerFilename);

  const resizedChartBanner = await sharp(imageBuffer)
    .resize(650, 480, { fit: 'inside', withoutEnlargement: false })
    .toBuffer();

  const banMeta = await sharp(resizedChartBanner).metadata();
  const topOffsetBan = Math.round((675 - banMeta.height) / 2);
  const leftOffsetBan = 1200 - banMeta.width - 60;

  const bannerBgSvg = `
  <svg width="1200" height="675" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="hbg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#090d16"/>
        <stop offset="100%" stop-color="#020408"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#hbg)"/>

    <!-- Left Info Section -->
    <rect x="60" y="60" width="220" height="38" rx="19" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
    <text x="170" y="85" fill="#38bdf8" font-size="15" font-weight="bold" text-anchor="middle" font-family="sans-serif">📸 TRADE DEL CREADOR</text>
    
    <text x="60" y="155" fill="#ffffff" font-size="30" font-weight="bold" font-family="sans-serif">${escapeXml(title.substring(0, 32))}</text>
    
    <!-- Stats Pill -->
    <rect x="60" y="210" width="340" height="70" rx="12" fill="#132032" stroke="${pnlColor}" stroke-width="1.5"/>
    <text x="80" y="242" fill="#94a3b8" font-size="14" font-family="sans-serif">ACTIVO &amp; RESULTADO:</text>
    <text x="80" y="268" fill="${pnlColor}" font-size="20" font-weight="bold" font-family="sans-serif">${escapeXml(asset)} • ${escapeXml(pnl)} (${escapeXml(tradeType)})</text>

    <!-- Description / Note -->
    <text x="60" y="330" fill="#94a3b8" font-size="16" font-family="sans-serif">Operación ejecutada con gestión de riesgo</text>
    <text x="60" y="355" fill="#94a3b8" font-size="16" font-family="sans-serif">y registrada en Bitácora Pro.</text>

    <!-- Footer -->
    <line x1="60" y1="580" x2="450" y2="580" stroke="#1e293b" stroke-width="1.5"/>
    <text x="60" y="615" fill="#f8fafc" font-size="18" font-weight="bold" font-family="sans-serif">TradeShare <tspan fill="#64748b" font-weight="normal" font-size="15">| Red de Traders Reales</tspan></text>

    <!-- Chart Frame -->
    <rect x="${leftOffsetBan - 6}" y="${topOffsetBan - 6}" width="${banMeta.width + 12}" height="${banMeta.height + 12}" rx="12" fill="none" stroke="#334155" stroke-width="2"/>
  </svg>`;

  await sharp(Buffer.from(bannerBgSvg))
    .composite([{ input: resizedChartBanner, top: topOffsetBan, left: leftOffsetBan }])
    .png({ quality: 94 })
    .toFile(bannerPath);

  results.horizontal = `/images/feed/${bannerFilename}`;

  return results;
}
