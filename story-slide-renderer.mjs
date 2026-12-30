/**
 * story-slide-renderer.mjs — Diseñador editorial automático para Historias 9:16 (1080×1920).
 * ──────────────────────────────────────────────────────────────────────────────────────
 * Solo 2 modos visuales:
 *   - 'clean': frase limpia sobre plantilla editorial (sin foto)
 *   - 'stock_photo': frase sobre foto vertical de Pexels/Pixabay con velo suave
 *
 * Comparte las 16 paletas sobrias y los 12 diseños modernos del estilo editorial
 * (6 base + 6 nuevos pensados para frases diarias: cita, nota del día, minimalista de lujo,
 * mitad foto/color, regla numerada y contraste rápido).
 *
 * Zonas seguras estrictas de Instagram Stories:
 *   - Arriba ≥ 220 px libre (foto de perfil + barra de progreso)
 *   - Abajo ≥ 290 px libre (barra de respuesta directa)
 *   - Cero pies de carrusel («Deslizá →», «Guardá este carrusel»).
 */
import sharp from 'sharp';
import { createRequire } from 'module';
import { renderTemplateSlide } from './editor-template-renderer.mjs';

const require = createRequire(import.meta.url);
const ECS = require('./fabrica de reels/editorial-carousel-style.js');

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

export const STORY_THEMES = ECS.EDITORIAL_THEMES;
export const STORY_THEME_BY_ID = ECS.THEME_BY_ID;
export const STORY_LAYOUTS = ECS.EDITORIAL_LAYOUTS;
export const STORY_LAYOUT_IDS = STORY_LAYOUTS.map(l => l.id);

function escXml(s) {
  return String(s ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanText(s) {
  return String(s ?? '')
    .replace(/\p{Extended_Pictographic}|\uFE0F/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hexToRgba(hex, alpha = 1) {
  const h = String(hex || '#111111').replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  const a = Math.max(0, Math.min(1, Number(alpha) || 0));
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
}

function wrapLines(text, maxChars = 20, maxLines = 5) {
  const words = cleanText(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if (`${cur} ${w}`.length <= maxChars) cur = `${cur} ${w}`;
    else {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  const used = lines.join(' ').split(' ').filter(Boolean).length;
  const rest = words.slice(used);
  if (rest.length) {
    let last = rest.join(' ');
    if (last.length > maxChars + 5) {
      // Cortar en palabra entera (antes quedaba "est…" a mitad de palabra) y sin comillas/signos colgando
      let cut = '';
      for (const w of rest) {
        if (`${cut} ${w}`.trim().length > maxChars) break;
        cut = `${cut} ${w}`.trim();
      }
      last = `${(cut || rest[0].slice(0, maxChars)).replace(/[\s"“«¿¡,;:(-]+$/, '')}…`;
    }
    lines.push(last);
  }
  return lines.slice(0, maxLines);
}

function normWord(w) {
  return String(w || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\d%]/gu, '');
}

function svgHeadlineLines(lines, { x, startY, lineHeight, fontSize, fontFamily, fontWeight, textColor, accentColor, highlightSet, align = 'left' }) {
  const anchor = align === 'center' ? 'middle' : (align === 'right' ? 'end' : 'start');
  return lines.map((line, i) => {
    const y = Math.round(startY + i * lineHeight);
    if (!highlightSet || !highlightSet.size) {
      return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${fontFamily}" font-size="${fontSize}" font-weight="${fontWeight}" fill="${textColor}">${escXml(line)}</text>`;
    }
    const tokens = line.split(' ').filter(Boolean);
    const spans = tokens.map((tok, ti) => {
      const isHl = highlightSet.has(normWord(tok));
      const wordSpan = isHl
        ? `<tspan fill="${accentColor}" font-style="italic">${escXml(tok)}</tspan>`
        : `<tspan fill="${textColor}">${escXml(tok)}</tspan>`;
      // En librsvg/sharp los espacios finales dentro de <tspan> se colapsan: usamos separador explícito &#160;
      return ti < tokens.length - 1 ? `${wordSpan}<tspan fill="${textColor}">&#160;</tspan>` : wordSpan;
    }).join('');
    return `<text x="${x}" y="${y}" xml:space="preserve" text-anchor="${anchor}" font-family="${fontFamily}" font-size="${fontSize}" font-weight="${fontWeight}">${spans}</text>`;
  }).join('\n');
}

function fontForTheme(theme) {
  const raw = String(theme?.headlineFont || '');
  const isSerif = /Playfair|Cormorant|Fraunces|Georgia|serif/i.test(raw) && !/Sans/i.test(raw);
  return {
    isSerif,
    head: isSerif ? 'Liberation Serif, Georgia, serif' : 'Noto Sans, Liberation Sans, sans-serif',
    body: 'Noto Sans, Liberation Sans, sans-serif'
  };
}

function buildBackgroundSvg({ W, H, theme, hasPhoto, layout }) {
  const vTop = hasPhoto ? Math.max(0.45, Number(theme.veilTop) || 0.70) : 1;
  const vBot = hasPhoto ? Math.max(0.68, Number(theme.veilBottom) || 0.88) : 1;

  if (layout === 'split-photo-color') {
    const splitY = Math.round(H * 0.45);
    if (!hasPhoto) {
      return `
        <rect x="0" y="0" width="${W}" height="${splitY}" fill="${theme.bgDeep}"/>
        <rect x="88" y="290" width="${W - 176}" height="${splitY - 370}" rx="20" fill="${hexToRgba(theme.accent, 0.14)}" stroke="${hexToRgba(theme.accent, 0.35)}" stroke-width="2"/>
        <rect x="0" y="${splitY}" width="${W}" height="${H - splitY}" fill="${theme.bgBase}"/>
        <rect x="0" y="${splitY - 3}" width="${W}" height="6" fill="${theme.accent}"/>`;
    }
    return `
      <defs>
        <linearGradient id="topV" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${theme.bgDeep}" stop-opacity="0.48"/>
          <stop offset="100%" stop-color="${theme.bgDeep}" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${W}" height="280" fill="url(#topV)"/>
      <rect x="0" y="${splitY}" width="${W}" height="${H - splitY}" fill="${theme.bgBase}"/>
      <rect x="0" y="${splitY - 3}" width="${W}" height="6" fill="${theme.accent}"/>`;
  }

  if (layout === 'bottom-card' && hasPhoto) {
    const gradStart = Math.round(H * 0.28);
    const cardTop = Math.round(H * 0.46);
    return `
      <defs>
        <linearGradient id="bcGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${theme.bgDeep}" stop-opacity="0"/>
          <stop offset="68%" stop-color="${theme.bgDeep}" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="${theme.bgDeep}" stop-opacity="1"/>
        </linearGradient>
      </defs>
      <rect x="0" y="${gradStart}" width="${W}" height="${cardTop - gradStart + 2}" fill="url(#bcGrad)"/>
      <rect x="0" y="${cardTop}" width="${W}" height="${H - cardTop}" fill="${theme.bgDeep}"/>`;
  }

  if (layout === 'top-hero-quote' && hasPhoto) {
    const endY = Math.round(H * 0.62);
    return `
      <defs>
        <linearGradient id="thGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${theme.bgDeep}" stop-opacity="0.92"/>
          <stop offset="72%" stop-color="${theme.bgBase}" stop-opacity="0.80"/>
          <stop offset="100%" stop-color="${theme.bgBase}" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${W}" height="${endY}" fill="url(#thGrad)"/>`;
  }

  return `
    <defs>
      <linearGradient id="ov" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${theme.bgDeep}" stop-opacity="${vTop.toFixed(2)}"/>
        <stop offset="52%" stop-color="${theme.bgBase}" stop-opacity="${((vTop + vBot) / 2).toFixed(2)}"/>
        <stop offset="100%" stop-color="${theme.bgDeep}" stop-opacity="${vBot.toFixed(2)}"/>
      </linearGradient>
      <radialGradient id="gl" cx="72%" cy="38%" r="68%">
        <stop offset="0%" stop-color="${theme.accent}" stop-opacity="${theme.mode === 'dark' ? '0.13' : '0.09'}"/>
        <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#ov)"/>
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#gl)"/>`;
}

function buildStoryFooterSvg({ W, H, theme, bodyFont, brandName, handleLabel, cta, lightOnDark = false }) {
  const txtCol = lightOnDark ? '#FFFFFF' : theme.text;
  const subCol = lightOnDark ? 'rgba(255,255,255,0.82)' : theme.subtext;
  const ruleCol = lightOnDark ? 'rgba(255,255,255,0.28)' : (theme.rule || 'rgba(255,255,255,0.22)');
  const padX = 86;
  const footY = 1585; // Zona segura garantizada (deja >300px libres abajo para barra de respuesta)

  const ctaSvg = cta
    ? (() => {
        const pillW = Math.min(W - padX * 2, Math.max(260, cleanText(cta).length * 16 + 76));
        const px = Math.round((W - pillW) / 2);
        const py = 1455;
        return `<rect x="${px}" y="${py}" width="${pillW}" height="64" rx="32" fill="${hexToRgba(theme.accent, theme.mode === 'dark' ? 0.18 : 0.14)}" stroke="${theme.accent}" stroke-width="2"/>
          <text x="${W / 2}" y="${py + 40}" text-anchor="middle" font-family="${bodyFont}" font-size="25" font-weight="700" letter-spacing="0.4" fill="${txtCol}">${escXml(cleanText(cta).slice(0, 36))}</text>`;
      })()
    : '';

  return `
    ${ctaSvg}
    <line x1="${padX}" y1="${footY - 30}" x2="${W - padX}" y2="${footY - 30}" stroke="${ruleCol}" stroke-width="1.5"/>
    ${brandName ? `<text x="${padX}" y="${footY + 8}" font-family="${bodyFont}" font-size="26" font-weight="700" fill="${txtCol}">${escXml(brandName)}</text>` : ''}
    ${handleLabel ? `<text x="${W - padX}" y="${footY + 8}" text-anchor="end" font-family="${bodyFont}" font-size="24" font-weight="500" fill="${subCol}">${escXml(handleLabel)}</text>` : ''}`;
}

export function buildStorySvg({
  layout = 'editorial-quote',
  themeId = 'obsidian_gold',
  headline = '',
  subline = '',
  kicker = '',
  highlightWord = '',
  cta = '',
  brandName = '',
  handle = '',
  ruleNumber = 1,
  hasPhoto = false
} = {}) {
  const W = STORY_WIDTH;
  const H = STORY_HEIGHT;
  const theme = STORY_THEME_BY_ID[themeId] || STORY_THEMES[0];
  const { isSerif, head: headFont, body: bodyFont } = fontForTheme(theme);
  const lay = STORY_LAYOUT_IDS.includes(layout) ? layout : 'editorial-quote';

  const cleanBrand = cleanText(brandName).slice(0, 28);
  const cleanHandle = cleanText(handle).replace(/^@+/, '').slice(0, 28);
  const handleLabel = cleanHandle ? `@${cleanHandle}` : '';
  const cleanKicker = cleanText(kicker).toUpperCase().slice(0, 26);
  const cleanHead = cleanText(headline).slice(0, 125);
  const cleanSub = cleanText(subline).slice(0, 165);
  const hlSet = ECS.pickHighlightWords(cleanHead, highlightWord);

  const padX = 88;
  const maxW = W - padX * 2;
  const bgSvg = buildBackgroundSvg({ W, H, theme, hasPhoto, layout: lay });
  let bodySvg = '';
  let footerLight = false;

  if (lay === 'contrast-duo') {
    const cardX = 82;
    const cardW = W - cardX * 2;
    const c1Y = 500;
    const cH = 380;
    const c2Y = c1Y + cH + 62;
    const l1 = wrapLines(cleanHead, 23, 3);
    const l2 = wrapLines(cleanSub || 'La disciplina diaria le gana a la emoción del momento.', 25, 3);
    bodySvg = `
      ${cleanKicker ? `<text x="${W / 2}" y="350" text-anchor="middle" font-family="${bodyFont}" font-size="25" font-weight="700" letter-spacing="4" fill="${theme.accent}">${escXml(cleanKicker)}</text>
      <rect x="${W / 2 - 42}" y="376" width="84" height="4" rx="2" fill="${theme.accent}"/>` : ''}
      <rect x="${cardX}" y="${c1Y}" width="${cardW}" height="${cH}" rx="28" fill="${theme.mode === 'dark' ? 'rgba(255,255,255,0.06)' : hexToRgba(theme.bgDeep, 0.72)}" stroke="${hexToRgba(theme.subtext, 0.35)}" stroke-width="2"/>
      <text x="${cardX + 52}" y="${c1Y + 72}" font-family="${bodyFont}" font-size="24" font-weight="700" letter-spacing="3.2" fill="${theme.subtext}">LO QUE CREÉS</text>
      ${svgHeadlineLines(l1, { x: cardX + 52, startY: c1Y + 152, lineHeight: 72, fontSize: 56, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: null })}
      <rect x="${cardX}" y="${c2Y}" width="${cardW}" height="${cH}" rx="28" fill="${hexToRgba(theme.accent, theme.mode === 'dark' ? 0.17 : 0.14)}" stroke="${theme.accent}" stroke-width="2.5"/>
      <text x="${cardX + 52}" y="${c2Y + 72}" font-family="${bodyFont}" font-size="24" font-weight="700" letter-spacing="3.2" fill="${theme.accent}">LA REALIDAD</text>
      ${svgHeadlineLines(l2, { x: cardX + 52, startY: c2Y + 152, lineHeight: 62, fontSize: 46, fontFamily: bodyFont, fontWeight: '600', textColor: theme.text, accentColor: theme.accent, highlightSet: null })}`;
  } else if (lay === 'daily-note-card') {
    const cardX = 76;
    const cardW = W - cardX * 2;
    const cardY = 390;
    const cardH = 980;
    const lines = wrapLines(cleanHead, 19, 5);
    const fs = lines.length >= 5 ? 60 : (lines.length === 4 ? 66 : 74);
    const subLines = wrapLines(cleanSub, 34, 3);
    const textY = 690 - Math.round((lines.length * fs * 1.1) / 2) + 80;
    const cardFill = theme.mode === 'dark' ? hexToRgba(theme.bgDeep, 0.92) : 'rgba(255,253,249,0.96)';
    bodySvg = `
      <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="34" fill="${cardFill}" stroke="${hexToRgba(theme.accent, 0.55)}" stroke-width="2.5"/>
      ${cleanKicker ? `<text x="${W / 2}" y="${cardY + 95}" text-anchor="middle" font-family="${bodyFont}" font-size="24" font-weight="700" letter-spacing="4" fill="${theme.accent}">${escXml(cleanKicker)}</text>` : ''}
      <rect x="${W / 2 - 46}" y="${cardY + 124}" width="92" height="4" rx="2" fill="${theme.accent}"/>
      ${svgHeadlineLines(lines, { x: W / 2, startY: textY, lineHeight: fs * 1.12, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet, align: 'center' })}
      ${subLines.length ? `<rect x="${W / 2 - 60}" y="${textY + lines.length * fs * 1.12 + 24}" width="120" height="2.5" fill="${theme.rule || theme.subtext}"/>` : ''}
      ${subLines.map((ln, i) => `<text x="${W / 2}" y="${textY + lines.length * fs * 1.12 + 86 + i * 48}" text-anchor="middle" font-family="${bodyFont}" font-size="33" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}`;
  } else if (lay === 'editorial-quote') {
    const lines = wrapLines(cleanHead, 19, 5);
    const fs = lines.length >= 5 ? 64 : (lines.length === 4 ? 72 : 82);
    const lh = Math.round(fs * 1.12);
    const subLines = wrapLines(cleanSub, 34, 3);
    const blockH = lines.length * lh;
    const startY = Math.round(860 - blockH / 2);
    bodySvg = `
      ${cleanKicker ? `<text x="${W / 2}" y="340" text-anchor="middle" font-family="${bodyFont}" font-size="25" font-weight="700" letter-spacing="4" fill="${theme.accent}">${escXml(cleanKicker)}</text>` : ''}
      <text x="${W / 2}" y="${Math.max(460, startY - 90)}" text-anchor="middle" font-family="Liberation Serif, Georgia, serif" font-size="290" font-weight="700" fill="${hexToRgba(theme.accent, theme.mode === 'dark' ? 0.28 : 0.24)}">“</text>
      ${svgHeadlineLines(lines, { x: W / 2, startY, lineHeight: lh, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet, align: 'center' })}
      ${subLines.length ? `<rect x="${W / 2 - 58}" y="${startY + blockH + 14}" width="116" height="3" rx="1.5" fill="${theme.accent}"/>` : ''}
      ${subLines.map((ln, i) => `<text x="${W / 2}" y="${startY + blockH + 74 + i * 50}" text-anchor="middle" font-family="${bodyFont}" font-size="34" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}`;
  } else if (lay === 'minimal-luxury') {
    const lines = wrapLines(cleanHead, 18, 5);
    const fs = lines.length >= 5 ? 62 : (lines.length === 4 ? 72 : 84);
    const lh = Math.round(fs * 1.14);
    const blockH = lines.length * lh;
    const startY = Math.round(915 - blockH / 2);
    const subLines = wrapLines(cleanSub, 34, 2);
    bodySvg = `
      <rect x="${W / 2 - 64}" y="470" width="128" height="3" rx="1.5" fill="${hexToRgba(theme.accent, 0.72)}"/>
      ${cleanKicker ? `<text x="${W / 2}" y="425" text-anchor="middle" font-family="${bodyFont}" font-size="23" font-weight="600" letter-spacing="5" fill="${theme.accent}">${escXml(cleanKicker)}</text>` : ''}
      ${svgHeadlineLines(lines, { x: W / 2, startY, lineHeight: lh, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet, align: 'center' })}
      ${subLines.map((ln, i) => `<text x="${W / 2}" y="${startY + blockH + 46 + i * 48}" text-anchor="middle" font-family="${bodyFont}" font-size="32" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}
      <rect x="${W / 2 - 64}" y="1335" width="128" height="3" rx="1.5" fill="${hexToRgba(theme.accent, 0.72)}"/>`;
  } else if (lay === 'rule-principle') {
    const numStr = String(Math.max(1, Number(ruleNumber) || 1)).padStart(2, '0');
    const lines = wrapLines(cleanHead, 19, 4);
    const fs = lines.length >= 4 ? 66 : 78;
    const lh = Math.round(fs * 1.12);
    const subLines = wrapLines(cleanSub, 34, 3);
    const startY = 790;
    bodySvg = `
      <text x="${W / 2}" y="585" text-anchor="middle" font-family="Noto Sans, Liberation Sans, sans-serif" font-size="250" font-weight="800" fill="${hexToRgba(theme.accent, theme.mode === 'dark' ? 0.22 : 0.18)}">${escXml(numStr)}</text>
      <text x="${W / 2}" y="660" text-anchor="middle" font-family="${bodyFont}" font-size="26" font-weight="700" letter-spacing="4.5" fill="${theme.accent}">${escXml(cleanKicker || `REGLA N° ${numStr}`)}</text>
      ${svgHeadlineLines(lines, { x: W / 2, startY, lineHeight: lh, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet, align: 'center' })}
      ${subLines.length ? `<rect x="${W / 2 - 50}" y="${startY + lines.length * lh + 16}" width="100" height="3" rx="1.5" fill="${theme.accent}"/>` : ''}
      ${subLines.map((ln, i) => `<text x="${W / 2}" y="${startY + lines.length * lh + 78 + i * 48}" text-anchor="middle" font-family="${bodyFont}" font-size="33" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}`;
  } else if (lay === 'split-photo-color') {
    const lines = wrapLines(cleanHead, 20, 4);
    const fs = lines.length >= 4 ? 64 : 74;
    const lh = Math.round(fs * 1.12);
    const subLines = wrapLines(cleanSub, 35, 3);
    const startY = 1045;
    bodySvg = `
      ${cleanKicker ? `<text x="${padX}" y="955" font-family="${bodyFont}" font-size="24" font-weight="700" letter-spacing="3.5" fill="${theme.accent}">${escXml(cleanKicker)}</text>
      <rect x="${padX}" y="974" width="76" height="4" rx="2" fill="${theme.accent}"/>` : ''}
      ${svgHeadlineLines(lines, { x: padX, startY, lineHeight: lh, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet })}
      ${subLines.map((ln, i) => `<text x="${padX}" y="${startY + lines.length * lh + 32 + i * 46}" font-family="${bodyFont}" font-size="32" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}`;
  } else if (lay === 'bottom-card') {
    const lines = wrapLines(cleanHead, 20, 4);
    const fs = lines.length >= 4 ? 64 : 74;
    const lh = Math.round(fs * 1.12);
    const subLines = wrapLines(cleanSub, 35, 2);
    const startY = 1055;
    bodySvg = `
      ${cleanKicker ? `<text x="${padX}" y="965" font-family="${bodyFont}" font-size="24" font-weight="700" letter-spacing="3.5" fill="${theme.accent}">${escXml(cleanKicker)}</text>
      <rect x="${padX}" y="984" width="76" height="4" rx="2" fill="${theme.accent}"/>` : ''}
      ${svgHeadlineLines(lines, { x: padX, startY, lineHeight: lh, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet })}
      ${subLines.map((ln, i) => `<text x="${padX}" y="${startY + lines.length * lh + 30 + i * 46}" font-family="${bodyFont}" font-size="32" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}`;
  } else if (lay === 'top-hero-quote') {
    footerLight = hasPhoto;
    const lines = wrapLines(cleanHead, 19, 4);
    const fs = lines.length >= 4 ? 66 : 78;
    const lh = Math.round(fs * 1.12);
    const subLines = wrapLines(cleanSub, 35, 2);
    const startY = 470;
    bodySvg = `
      ${cleanKicker ? `<text x="${padX}" y="340" font-family="${bodyFont}" font-size="25" font-weight="700" letter-spacing="3.5" fill="${theme.accent}">${escXml(cleanKicker)}</text>
      <rect x="${padX}" y="362" width="76" height="4" rx="2" fill="${theme.accent}"/>` : ''}
      ${svgHeadlineLines(lines, { x: padX, startY, lineHeight: lh, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet })}
      ${subLines.map((ln, i) => `<text x="${padX}" y="${startY + lines.length * lh + 30 + i * 46}" font-family="${bodyFont}" font-size="33" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}`;
  } else if (lay === 'numbered-editorial') {
    const numStr = String(Math.max(1, Number(ruleNumber) || 1)).padStart(2, '0');
    const lines = wrapLines(cleanHead, 18, 5);
    const fs = lines.length >= 5 ? 64 : (lines.length === 4 ? 72 : 82);
    const lh = Math.round(fs * 1.12);
    const subLines = wrapLines(cleanSub, 34, 3);
    const startY = 760;
    bodySvg = `
      <text x="${padX - 10}" y="610" font-family="Noto Sans, Liberation Sans, sans-serif" font-size="340" font-weight="800" fill="${hexToRgba(theme.accent, theme.mode === 'dark' ? 0.14 : 0.14)}">${escXml(numStr)}</text>
      ${cleanKicker ? `<text x="${padX}" y="340" font-family="${bodyFont}" font-size="25" font-weight="700" letter-spacing="3.5" fill="${theme.accent}">${escXml(cleanKicker)}</text>
      <rect x="${padX}" y="362" width="76" height="4" rx="2" fill="${theme.accent}"/>` : ''}
      ${svgHeadlineLines(lines, { x: padX, startY, lineHeight: lh, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet })}
      ${subLines.length ? `<rect x="${padX}" y="${startY + lines.length * lh + 16}" width="110" height="3" rx="1.5" fill="${theme.accent}"/>` : ''}
      ${subLines.map((ln, i) => `<text x="${padX}" y="${startY + lines.length * lh + 76 + i * 48}" font-family="${bodyFont}" font-size="33" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}`;
  } else if (lay === 'split-band') {
    const lines = wrapLines(cleanHead, 17, 5);
    const fs = lines.length >= 5 ? 64 : (lines.length === 4 ? 74 : 84);
    const lh = Math.round(fs * 1.12);
    const subLines = wrapLines(cleanSub, 32, 3);
    const startY = Math.round(860 - (lines.length * lh) / 2);
    const bx = padX + 40;
    const bandH = Math.max(240, lines.length * lh + (subLines.length ? subLines.length * 48 + 70 : 20));
    bodySvg = `
      ${cleanKicker ? `<text x="${bx}" y="340" font-family="${bodyFont}" font-size="25" font-weight="700" letter-spacing="3.5" fill="${theme.accent}">${escXml(cleanKicker)}</text>` : ''}
      <rect x="${padX}" y="${startY - 62}" width="10" height="${bandH}" rx="5" fill="${theme.accent}"/>
      ${svgHeadlineLines(lines, { x: bx, startY, lineHeight: lh, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet })}
      ${subLines.map((ln, i) => `<text x="${bx}" y="${startY + lines.length * lh + 32 + i * 48}" font-family="${bodyFont}" font-size="33" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}`;
  } else if (lay === 'centered-poster') {
    const lines = wrapLines(cleanHead, 18, 5);
    const fs = lines.length >= 5 ? 66 : (lines.length === 4 ? 76 : 86);
    const lh = Math.round(fs * 1.12);
    const subLines = wrapLines(cleanSub, 34, 3);
    const startY = Math.round(880 - (lines.length * lh) / 2);
    bodySvg = `
      ${cleanKicker ? `<text x="${W / 2}" y="340" text-anchor="middle" font-family="${bodyFont}" font-size="25" font-weight="700" letter-spacing="4" fill="${theme.accent}">${escXml(cleanKicker)}</text>
      <rect x="${W / 2 - 48}" y="366" width="96" height="4" rx="2" fill="${theme.accent}"/>` : ''}
      ${svgHeadlineLines(lines, { x: W / 2, startY, lineHeight: lh, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet, align: 'center' })}
      ${subLines.length ? `<rect x="${W / 2 - 58}" y="${startY + lines.length * lh + 16}" width="116" height="3" rx="1.5" fill="${theme.accent}"/>` : ''}
      ${subLines.map((ln, i) => `<text x="${W / 2}" y="${startY + lines.length * lh + 78 + i * 48}" text-anchor="middle" font-family="${bodyFont}" font-size="33" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}`;
  } else {
    // classic-left (default)
    const lines = wrapLines(cleanHead, 18, 5);
    const fs = lines.length >= 5 ? 66 : (lines.length === 4 ? 76 : 86);
    const lh = Math.round(fs * 1.12);
    const subLines = wrapLines(cleanSub, 34, 3);
    const startY = Math.round(860 - (lines.length * lh) / 2);
    bodySvg = `
      ${cleanKicker ? `<text x="${padX}" y="340" font-family="${bodyFont}" font-size="25" font-weight="700" letter-spacing="3.5" fill="${theme.accent}">${escXml(cleanKicker)}</text>
      <rect x="${padX}" y="364" width="76" height="4" rx="2" fill="${theme.accent}"/>` : ''}
      ${svgHeadlineLines(lines, { x: padX, startY, lineHeight: lh, fontSize: fs, fontFamily: headFont, fontWeight: isSerif ? '700' : '800', textColor: theme.text, accentColor: theme.accent, highlightSet: hlSet })}
      ${subLines.length ? `<rect x="${padX}" y="${startY + lines.length * lh + 18}" width="130" height="3" rx="1.5" fill="${theme.rule || theme.accent}"/>` : ''}
      ${subLines.map((ln, i) => `<text x="${padX}" y="${startY + lines.length * lh + 80 + i * 48}" font-family="${bodyFont}" font-size="33" font-weight="400" fill="${theme.subtext}">${escXml(ln)}</text>`).join('\n')}`;
  }

  const footerSvg = buildStoryFooterSvg({ W, H, theme, bodyFont, brandName: cleanBrand, handleLabel, cta, lightOnDark: footerLight });
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${bgSvg}${bodySvg}${footerSvg}</svg>`;
}

export async function renderEditorialStorySlide({
  imageBuffer = null,
  layout = 'editorial-quote',
  themeId = 'obsidian_gold',
  headline = '',
  subline = '',
  kicker = '',
  highlightWord = '',
  cta = '',
  brandName = '',
  handle = '',
  ruleNumber = 1,
  // Plantilla de fondo del editor (4:5 extendida a 9:16 sin deformar); con ella no hace falta foto
  templateId = '',
  fontId = '',
  presetId = '',
  backgroundMode = 'extend'
} = {}) {
  if (templateId) {
    const out = await renderTemplateSlide({
      templateId, fontId, presetId, mode: backgroundMode, kicker, headline, subtext: subline, highlightWord, cta,
      width: STORY_WIDTH, height: STORY_HEIGHT, slideIndex: 1, totalSlides: 1
    });
    return { ...out, visualMode: 'template', layout: `tpl:${out.templateId}`, themeId: out.templateId };
  }
  const hasPhoto = Boolean(imageBuffer && Buffer.isBuffer(imageBuffer) && imageBuffer.length >= 100);
  const svg = buildStorySvg({
    layout,
    themeId,
    headline,
    subline,
    kicker,
    highlightWord,
    cta,
    brandName,
    handle,
    ruleNumber,
    hasPhoto
  });
  const svgBuf = Buffer.from(svg);

  let outBuf;
  if (hasPhoto) {
    outBuf = await sharp(imageBuffer)
      .resize(STORY_WIDTH, STORY_HEIGHT, { fit: 'cover', position: 'attention' })
      .composite([{ input: svgBuf, top: 0, left: 0 }])
      .png({ compressionLevel: 8 })
      .toBuffer();
  } else {
    const theme = STORY_THEME_BY_ID[themeId] || STORY_THEMES[0];
    outBuf = await sharp({
      create: { width: STORY_WIDTH, height: STORY_HEIGHT, channels: 4, background: theme.bgBase }
    })
      .composite([{ input: svgBuf, top: 0, left: 0 }])
      .png({ compressionLevel: 8 })
      .toBuffer();
  }

  return {
    buffer: outBuf,
    width: STORY_WIDTH,
    height: STORY_HEIGHT,
    sizeBytes: outBuf.length,
    visualMode: hasPhoto ? 'stock_photo' : 'clean',
    layout: STORY_LAYOUT_IDS.includes(layout) ? layout : 'editorial-quote',
    themeId: STORY_THEME_BY_ID[themeId] ? themeId : STORY_THEMES[0].id
  };
}
