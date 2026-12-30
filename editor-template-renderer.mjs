/**
 * editor-template-renderer.mjs — Láminas sobre las 40 plantillas de fondo del editor (render del SERVIDOR).
 * ─────────────────────────────────────────────────────────────
 * Mismo catálogo que el navegador (fabrica de reels/editor-plantillas.js): fondo, zona segura, color de texto,
 * acento y fuente. Sirve para carruseles 1080×1350 y, extendiendo el fondo sin deformarlo, para historias y
 * reels 1080×1920. El texto se acomoda dentro de la zona segura (achica la letra hasta que entra).
 */
import './editor-fonts.mjs';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const EP = require('./fabrica de reels/editor-plantillas.js');
const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const EDITOR_ASSETS_DIR = path.join(ROOT, 'fabrica de reels', 'assets', 'editor');
export const EditorPlantillas = EP;

const UI_FONT = 'Noto Sans, Liberation Sans, DejaVu Sans, sans-serif';
const UI_EM = 0.52;

function escXml(s) {
  return String(s ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
// Las fuentes del editor no traen emojis: se sacan para que no salgan cuadraditos
const clean = s => String(s ?? '').replace(/\p{Extended_Pictographic}|️|‍/gu, '').replace(/\s+/g, ' ').trim();
const normWord = w => String(w || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '');

/** Corta el texto en renglones de hasta maxChars caracteres (sin partir palabras). null si una palabra no entra. */
export function wrapWords(text, maxChars) {
  const words = clean(text).split(' ').filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (w.length > maxChars) return null;
    if (!cur) cur = w;
    else if (`${cur} ${w}`.length <= maxChars) cur = `${cur} ${w}`;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

function luminance(hex) {
  const n = parseInt(String(hex || '#000000').slice(1, 7), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

const bgCache = new Map();
/** Fondo de la plantilla en W×H: 4:5 exacto, o vertical extendido en espejo (mode 'extend') / recortado ('cover'). */
export async function templateBackground(templateId, W = 1080, H = 1350, mode = 'extend') {
  const t = EP.TEMPLATE_BY_ID[templateId];
  if (!t) throw new Error(`Plantilla desconocida: ${templateId}`);
  const key = `${templateId}|${W}|${H}|${mode}`;
  if (bgCache.has(key)) return bgCache.get(key);
  const file = path.join(EDITOR_ASSETS_DIR, t.file);
  if (!fs.existsSync(file)) throw new Error(`Falta el fondo ${t.file}`);
  const p = EP.placement(W, H, mode);
  let buf;
  if (p.mode === 'extend' && p.y > 0) {
    const h = Math.round(p.h), top = Math.round((H - h) / 2);
    buf = await sharp(file).resize(W, h, { fit: 'fill' })
      .extend({ top, bottom: H - h - top, left: 0, right: 0, extendWith: 'mirror' }).png().toBuffer();
  } else {
    buf = await sharp(file).resize(W, H, { fit: 'cover' }).png().toBuffer();
  }
  if (bgCache.size > 24) bgCache.delete(bgCache.keys().next().value);
  bgCache.set(key, buf);
  return buf;
}

/** Arma el SVG del texto dentro de la zona segura. Exportado para tests. */
export function buildTemplateTextSvg({
  templateId, width: W = 1080, height: H = 1350, mode = 'extend', presetId = '', fontId = '', textColor = '', accentColor = '',
  kicker = '', headline = '', highlightWord = '', subtext = '', items = [], cta = '', slideIndex = 1, totalSlides = 1,
  showFooter = true, role = ''
} = {}) {
  const st = EP.styleFor(templateId, { presetId, fontId, text: textColor, accent: accentColor });
  const t = st.template;
  const z = EP.mapZone(t.id, W, H, mode);
  const font = st.font;
  const em = font.em * 1.14; // margen: el promedio medido subestima palabras anchas (m, w, o)
  const k = W / 1080;
  const roleId = role || t.role;
  const isCover = roleId === 'portada' || slideIndex === 1;
  const isLast = slideIndex === totalSlides;
  const head = clean(headline) || ' ';
  const sub = clean(subtext);
  const list = (Array.isArray(items) ? items : []).map(clean).filter(Boolean).slice(0, 6);
  const kick = clean(kicker).toUpperCase().slice(0, 30);
  const ctaText = clean(cta).slice(0, 40);
  const hw = normWord(highlightWord);

  const kickSize = Math.round(Math.max(20, Math.min(30, z.w * 0.034)));
  const bodySize = Math.round(Math.max(24, Math.min(36, z.w * 0.042)));
  const bodyLh = Math.round(bodySize * 1.38);
  const bodyChars = Math.max(12, Math.floor(z.w / (bodySize * UI_EM)));
  const subLines = sub ? (wrapWords(sub, bodyChars) || [sub]).slice(0, 4) : [];
  const listLines = list.flatMap((it, i) => (wrapWords(`${i + 1}. ${it}`, bodyChars) || [it]).slice(0, 2).map((l, j) => ({ text: l, first: j === 0, n: i + 1 })));
  const footH = showFooter ? Math.round(isLast && ctaText ? 70 * k : 40 * k) : 0;
  const gap = Math.round(26 * k);
  const fixedH = (kick ? kickSize + gap : 0) + (subLines.length ? gap + subLines.length * bodyLh : 0)
    + (listLines.length ? gap + listLines.length * bodyLh : 0) + (footH ? gap + footH : 0);

  // Titular: la letra más grande que entra en la zona (ancho por renglón y alto total)
  const maxLines = isCover ? 5 : 4;
  const lhK = font.script ? 1.22 : 1.06;
  let size = Math.round((isCover ? 132 : 104) * k);
  const minSize = Math.round(36 * k);
  let lines = [head];
  for (; size >= minSize; size -= 4) {
    const maxChars = Math.floor(z.w / (size * em));
    const w = maxChars >= 3 ? wrapWords(head, maxChars) : null;
    if (w && w.length <= maxLines && fixedH + w.length * size * lhK <= z.h) { lines = w; break; }
  }
  if (size < minSize) { size = minSize; lines = wrapWords(head, Math.max(3, Math.floor(z.w / (size * em)))) || [head]; lines = lines.slice(0, maxLines); }
  const lh = Math.round(size * lhK);
  const blockH = fixedH + lines.length * lh;
  let y = Math.round(z.y + Math.max(0, (z.h - blockH) / 2));
  const anchor = z.align === 'center' ? 'middle' : z.align === 'right' ? 'end' : 'start';
  const x = z.align === 'center' ? z.x + z.w / 2 : z.align === 'right' ? z.x + z.w : z.x;
  const out = [];

  if (t.panel) {
    const padP = Math.round(34 * k);
    out.push(`<rect x="${z.x - padP}" y="${y - padP}" width="${z.w + padP * 2}" height="${blockH + padP * 2}" rx="${Math.round(26 * k)}" fill="${t.panelColor}"/>`);
  }
  if (kick) {
    y += kickSize;
    out.push(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${UI_FONT}" font-size="${kickSize}" font-weight="700" letter-spacing="${Math.round(3 * k)}" fill="${st.accent}">${escXml(kick)}</text>`);
    y += gap;
  }
  const fam = `'${font.svgFamily}'`;
  const accFam = st.accentFont ? `'${st.accentFont.svgFamily}'` : '';
  lines.forEach((line, i) => {
    const by = y + Math.round(size * 0.86) + i * lh;
    const toks = line.split(' ');
    const spans = toks.map((tok, ti) => {
      const sp = ti < toks.length - 1 ? ' ' : '';
      const hit = hw && normWord(tok) === hw;
      if (!hit) return `<tspan fill="${st.text}">${escXml(tok + sp)}</tspan>`;
      const af = accFam ? ` font-family="${accFam}" font-style="normal" font-weight="400" font-size="${Math.round(size * 1.18)}"` : '';
      return `<tspan fill="${st.accent}"${af}>${escXml(tok)}</tspan>${sp ? `<tspan fill="${st.text}"> </tspan>` : ''}`;
    }).join('');
    out.push(`<text x="${x}" y="${by}" text-anchor="${anchor}" xml:space="preserve" font-family="${fam}" font-style="${font.svgStyle}" font-weight="${font.svgWeight}" font-size="${size}">${spans}</text>`);
  });
  y += lines.length * lh;
  const bodyText = (txt, yy, color, weight = 500) => `<text x="${x}" y="${yy}" text-anchor="${anchor}" font-family="${UI_FONT}" font-size="${bodySize}" font-weight="${weight}" fill="${color}" fill-opacity="0.92">${escXml(txt)}</text>`;
  if (subLines.length) {
    y += gap;
    subLines.forEach((l, i) => out.push(bodyText(l, y + Math.round(bodySize * 0.9) + i * bodyLh, st.text)));
    y += subLines.length * bodyLh;
  }
  if (listLines.length) {
    y += gap;
    listLines.forEach((l, i) => out.push(bodyText(l.text, y + Math.round(bodySize * 0.9) + i * bodyLh, l.first ? st.text : st.text, l.first ? 700 : 500)));
    y += listLines.length * bodyLh;
  }
  if (footH) {
    y += gap;
    if (isLast && ctaText) {
      const fs2 = Math.round(26 * k);
      const pw = Math.min(z.w, Math.round(ctaText.length * fs2 * 0.62 + 64 * k));
      const px = anchor === 'middle' ? x - pw / 2 : anchor === 'end' ? x - pw : x;
      const ink = luminance(st.accent) > 0.4 ? '#141210' : '#FFFFFF';
      out.push(`<rect x="${Math.round(px)}" y="${y}" width="${pw}" height="${Math.round(58 * k)}" rx="${Math.round(29 * k)}" fill="${st.accent}"/>`);
      out.push(`<text x="${Math.round(px + pw / 2)}" y="${y + Math.round(38 * k)}" text-anchor="middle" font-family="${UI_FONT}" font-size="${fs2}" font-weight="800" letter-spacing="${Math.round(1.5 * k)}" fill="${ink}">${escXml(ctaText.toUpperCase())}</text>`);
    } else {
      const label = isCover && totalSlides > 1 ? 'Deslizá →' : totalSlides > 1 ? `${String(slideIndex).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}` : '';
      if (label) out.push(`<text x="${x}" y="${y + Math.round(28 * k)}" text-anchor="${anchor}" font-family="${UI_FONT}" font-size="${Math.round(24 * k)}" font-weight="700" letter-spacing="${Math.round(2 * k)}" fill="${st.text}" fill-opacity="0.75">${escXml(label)}</text>`);
    }
  }
  return {
    svg: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${out.join('\n')}</svg>`,
    zone: z, fontId: font.id, headlineSize: size, lines
  };
}

/** Lámina final (PNG) sobre una plantilla del editor. */
export async function renderTemplateSlide(opts = {}) {
  const W = Math.max(400, Math.min(2160, Math.round(Number(opts.width) || 1080)));
  const H = Math.max(500, Math.min(3840, Math.round(Number(opts.height) || 1350)));
  const templateId = EP.TEMPLATE_BY_ID[opts.templateId] ? opts.templateId : EP.TEMPLATES[0].id;
  const mode = opts.mode === 'cover' ? 'cover' : 'extend';
  const bg = await templateBackground(templateId, W, H, mode);
  const built = buildTemplateTextSvg({ ...opts, templateId, width: W, height: H, mode });
  const buffer = await sharp(bg).composite([{ input: Buffer.from(built.svg), top: 0, left: 0 }]).png({ compressionLevel: 8 }).toBuffer();
  return { buffer, width: W, height: H, sizeBytes: buffer.length, templateId, fontId: built.fontId, zone: built.zone };
}
