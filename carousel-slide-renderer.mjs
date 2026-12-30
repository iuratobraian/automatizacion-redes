/**
 * carousel-slide-renderer.mjs — Diseñador editorial automático para fotos propias del cliente.
 * ──────────────────────────────────────────────────────────────────────────────
 * Transforma cada foto real de una subcarpeta en Feed → Carruseles en una placa 1080×1350 (4:5)
 * con estética sobria, minimalista y humana (estilo revista editorial, cero estética genérica IA):
 *   - Degradado oscuro suave para garantizar 100% de lectura sobre la foto real.
 *   - Barra superior discreta (marca | @usuario).
 *   - Etiqueta superior (kicker) de 1–3 palabras con un solo acento apagado.
 *   - Titular editorial grande (Liberation Serif o Noto Sans) con palabra destacada opcional y
 *     salto de línea automático respetando márgenes seguros (10–12%).
 *   - Bajada corta de 1–2 líneas + pie con "Deslizá →" (placa 1), "GUARDÁ ESTE CARRUSEL" (cierre)
 *     y numeración discreta (01 / 04 .. 04 / 04).
 */
import sharp from 'sharp';
import { renderTemplateSlide } from './editor-template-renderer.mjs';

const SOBER_ACCENTS = new Set(['#C6E832', '#D8C39E', '#C96A4B', '#E4E4E7', '#94A3B8']);

function escXml(s) {
  return String(s ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapTextLines(text, maxChars = 22, maxLines = 4) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (`${cur} ${w}`.length <= maxChars) {
      cur = `${cur} ${w}`;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  const usedWords = lines.join(' ').split(' ').filter(Boolean).length;
  const remaining = words.slice(usedWords);
  if (remaining.length) {
    let last = remaining.join(' ');
    if (last.length > maxChars + 4) last = `${last.slice(0, maxChars + 1).trim()}…`;
    lines.push(last);
  }
  return lines.slice(0, maxLines);
}

function renderHeadlineTspans(lines, { x, startY, lineHeight, fontSize, fontFamily, fontWeight, accentColor, highlightWord }) {
  const hw = String(highlightWord || '').trim().toLowerCase().replace(/[.,;:!?¿¡"']/g, '');
  return lines.map((line, i) => {
    const y = startY + i * lineHeight;
    if (!hw) {
      return `<text x="${x}" y="${y}" font-family="${fontFamily}" font-size="${fontSize}" font-weight="${fontWeight}" fill="#F8F6F2">${escXml(line)}</text>`;
    }
    const tokens = line.split(' ').filter(Boolean);
    const spans = tokens.map((tok, ti) => {
      const clean = tok.toLowerCase().replace(/[.,;:!?¿¡"']/g, '');
      const isMatch = clean && clean === hw;
      const wordSpan = isMatch
        ? `<tspan fill="${accentColor}" font-style="italic">${escXml(tok)}</tspan>`
        : `<tspan fill="#F8F6F2">${escXml(tok)}</tspan>`;
      return ti < tokens.length - 1 ? `${wordSpan}<tspan fill="#F8F6F2">&#160;</tspan>` : wordSpan;
    }).join('');
    return `<text x="${x}" y="${y}" xml:space="preserve" font-family="${fontFamily}" font-size="${fontSize}" font-weight="${fontWeight}">${spans}</text>`;
  }).join('\n');
}

export async function renderEditorialCarouselSlide({
  imageBuffer,
  brandName = '',
  handle = '',
  kicker = '',
  headline = '',
  subtext = '',
  highlightWord = '',
  slideIndex = 1,
  totalSlides = 4,
  archetype = 'editorial_magazine',
  accentColor = '#D8C39E',
  textPosition = 'bottom',
  targetWidth = 1080,
  targetHeight = 1350,
  // Plantilla de fondo del editor (fabrica de reels/editor-plantillas.js): reemplaza a la foto
  templateId = '',
  fontId = '',
  presetId = '',
  role = '',
  items = [],
  cta = ''
} = {}) {
  if (templateId) {
    return renderTemplateSlide({
      templateId, fontId, presetId, role, items, cta, kicker, headline, subtext, highlightWord,
      slideIndex, totalSlides, width: targetWidth, height: targetHeight
    });
  }
  if (!imageBuffer || !Buffer.isBuffer(imageBuffer) || imageBuffer.length < 100) {
    throw new Error('Falta la imagen base para diseñar la placa editorial.');
  }

  const W = Math.max(400, Math.min(2160, Math.round(Number(targetWidth) || 1080)));
  const H = Math.max(500, Math.min(2700, Math.round(Number(targetHeight) || 1350)));
  const padX = Math.round(W * 0.088); // ~95px margen seguro
  const contentW = W - padX * 2;
  const accent = SOBER_ACCENTS.has(String(accentColor || '').toUpperCase())
    ? String(accentColor).toUpperCase()
    : '#D8C39E';

  const cleanBrand = String(brandName || '').replace(/\s+/g, ' ').trim().slice(0, 28);
  const cleanHandle = String(handle || '').replace(/^@+/, '').trim().slice(0, 28);
  const handleLabel = cleanHandle ? `@${cleanHandle}` : '';
  const cleanKicker = String(kicker || '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 26);
  const cleanHeadline = String(headline || '').replace(/\s+/g, ' ').trim().slice(0, 88);
  const cleanSubtext = String(subtext || '').replace(/\s+/g, ' ').trim().slice(0, 150);

  const isSerif = archetype === 'editorial_magazine' || archetype === 'pain_to_action';
  const fontFamily = isSerif ? 'Liberation Serif, Georgia, serif' : 'Noto Sans, Liberation Sans, sans-serif';
  const uiFont = 'Noto Sans, Liberation Sans, sans-serif';

  const headlineFontSize = isSerif ? (cleanHeadline.length > 42 ? 70 : 84) : (cleanHeadline.length > 42 ? 64 : 76);
  const headlineLineHeight = Math.round(headlineFontSize * 1.09);
  const maxHeadChars = isSerif ? (cleanHeadline.length > 42 ? 22 : 18) : (cleanHeadline.length > 42 ? 20 : 17);
  const headLines = wrapTextLines(cleanHeadline, maxHeadChars, 4);
  const subLines = wrapTextLines(cleanSubtext, 38, 3);

  const subFontSize = 31;
  const subLineHeight = 44;

  // Calcular bloque vertical de texto según posición
  const kickerBlockH = cleanKicker ? 56 : 0;
  const headBlockH = headLines.length * headlineLineHeight;
  const barGap = 24;
  const subBlockH = subLines.length ? subLines.length * subLineHeight + 24 : 0;
  const totalBlockH = kickerBlockH + headBlockH + barGap + subBlockH;

  let blockStartY;
  if (textPosition === 'center') {
    blockStartY = Math.round((H - totalBlockH) / 2);
  } else if (textPosition === 'top') {
    blockStartY = 170;
  } else {
    // bottom (default): deja aire arriba para el rostro/escena de la foto
    blockStartY = Math.max(220, H - 150 - totalBlockH);
  }

  const gradSvg = textPosition === 'center'
    ? `<linearGradient id="ov" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0B0D10" stop-opacity="0.58"/>
        <stop offset="50%" stop-color="#0B0D10" stop-opacity="0.72"/>
        <stop offset="100%" stop-color="#0B0D10" stop-opacity="0.72"/>
      </linearGradient>`
    : textPosition === 'top'
      ? `<linearGradient id="ov" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0B0D10" stop-opacity="0.86"/>
          <stop offset="58%" stop-color="#0B0D10" stop-opacity="0.52"/>
          <stop offset="100%" stop-color="#0B0D10" stop-opacity="0.78"/>
        </linearGradient>`
      : `<linearGradient id="ov" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0B0D10" stop-opacity="0.44"/>
          <stop offset="32%" stop-color="#0B0D10" stop-opacity="0.16"/>
          <stop offset="56%" stop-color="#0B0D10" stop-opacity="0.62"/>
          <stop offset="82%" stop-color="#0B0D10" stop-opacity="0.88"/>
          <stop offset="100%" stop-color="#0B0D10" stop-opacity="0.94"/>
        </linearGradient>`;

  let cursorY = blockStartY;
  const kickerSvg = cleanKicker
    ? (() => {
        const pillW = Math.min(contentW, Math.max(120, cleanKicker.length * 14 + 34));
        const y = cursorY;
        cursorY += kickerBlockH;
        return `<rect x="${padX}" y="${y - 30}" width="${pillW}" height="38" rx="6" fill="rgba(12,14,18,0.55)" stroke="${accent}" stroke-opacity="0.65" stroke-width="1.5"/>
          <text x="${padX + 16}" y="${y - 5}" font-family="${uiFont}" font-size="19" font-weight="700" letter-spacing="2.2" fill="${accent}">${escXml(cleanKicker)}</text>`;
      })()
    : '';

  const headlineSvg = headLines.length
    ? (() => {
        const out = renderHeadlineTspans(headLines, {
          x: padX,
          startY: cursorY + Math.round(headlineFontSize * 0.85),
          lineHeight: headlineLineHeight,
          fontSize: headlineFontSize,
          fontFamily,
          fontWeight: isSerif ? '700' : '800',
          accentColor: accent,
          highlightWord
        });
        cursorY += headBlockH + 14;
        return out;
      })()
    : '';

  const dividerSvg = `<rect x="${padX}" y="${cursorY}" width="58" height="3" rx="1.5" fill="${accent}"/>`;
  cursorY += 32;

  const subSvg = subLines.length
    ? subLines.map((line, i) =>
        `<text x="${padX}" y="${cursorY + i * subLineHeight + 16}" font-family="${uiFont}" font-size="${subFontSize}" font-weight="400" fill="#E4E2DD" fill-opacity="0.94">${escXml(line)}</text>`
      ).join('\n')
    : '';

  const pageStr = `${String(slideIndex).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`;
  const isFirst = slideIndex === 1;
  const isLast = slideIndex === totalSlides;
  const leftFooter = isFirst
    ? `<text x="${padX}" y="${H - 64}" font-family="${uiFont}" font-size="22" font-weight="600" letter-spacing="0.8" fill="#E4E2DD">Deslizá →</text>`
    : isLast
      ? `<rect x="${padX}" y="${H - 96}" width="318" height="44" rx="8" fill="${accent}"/>
         <text x="${padX + 20}" y="${H - 66}" font-family="${uiFont}" font-size="19" font-weight="800" letter-spacing="1.4" fill="#111214">GUARDÁ ESTE CARRUSEL</text>`
      : `<text x="${padX}" y="${H - 64}" font-family="${uiFont}" font-size="20" font-weight="500" letter-spacing="1.5" fill="#CFCBC3">${escXml((cleanBrand || 'ESTUDIO').toUpperCase())}</text>`;

  const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>${gradSvg}</defs>
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#ov)"/>
    <!-- Cabecera editorial discreta -->
    ${cleanBrand ? `<text x="${padX}" y="82" font-family="${uiFont}" font-size="26" font-weight="700" letter-spacing="-0.3" fill="#F8F6F2">${escXml(cleanBrand)}</text>` : ''}
    ${handleLabel ? `<text x="${W - padX}" y="82" text-anchor="end" font-family="${uiFont}" font-size="21" font-weight="500" fill="#DDD9D2">${escXml(handleLabel)}</text>` : ''}
    <line x1="${padX}" y1="106" x2="${W - padX}" y2="106" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="1"/>
    <!-- Cuerpo editorial -->
    ${kickerSvg}
    ${headlineSvg}
    ${dividerSvg}
    ${subSvg}
    <!-- Pie editorial -->
    <line x1="${padX}" y1="${H - 114}" x2="${W - padX}" y2="${H - 114}" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="1"/>
    ${leftFooter}
    <text x="${W - padX}" y="${H - 64}" text-anchor="end" font-family="${uiFont}" font-size="22" font-weight="600" letter-spacing="1.2" fill="#E4E2DD">${escXml(pageStr)}</text>
  </svg>`;

  const outBuf = await sharp(imageBuffer)
    .resize(W, H, { fit: 'cover', position: 'attention' })
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .png({ compressionLevel: 8 })
    .toBuffer();

  return {
    buffer: outBuf,
    width: W,
    height: H,
    sizeBytes: outBuf.length
  };
}
