/**
 * carousel-grid-splitter.mjs — Recorta una imagen en cuadrícula 2×2 (4 placas en 1 imagen)
 * en 4 imágenes individuales 4:5 (1080×1350) en orden estricto de lectura:
 *   1 = arriba-izquierda · 2 = arriba-derecha · 3 = abajo-izquierda · 4 = abajo-derecha.
 *
 * Detecta automáticamente:
 * - Cualquier marco blanco/uniforme exterior alrededor de la grilla (hasta 5% por lado).
 * - La posición real de la cruz divisoria central (±4% alrededor del centro), por si la IA
 *   no partió la imagen al píxel exacto.
 * Luego recorta un pequeño margen en los lados internos y externos para que jamás quede
 * una línea divisoria blanca/negra pegada a ningún borde, sin tocar titulares ni pies.
 */
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

export const QUADRANT_LABELS = [
  { index: 0, row: 0, col: 0, code: 'top-left', label: 'arriba-izquierda' },
  { index: 1, row: 0, col: 1, code: 'top-right', label: 'arriba-derecha' },
  { index: 2, row: 1, col: 0, code: 'bottom-left', label: 'abajo-izquierda' },
  { index: 3, row: 1, col: 1, code: 'bottom-right', label: 'abajo-derecha' }
];

function lineStats(data, w, h, ch, isRow, pos, start = 0, end = null) {
  const limit = end == null ? (isRow ? w : h) : end;
  const count = Math.max(1, limit - start);
  let sr = 0, sg = 0, sb = 0;
  for (let i = start; i < limit; i++) {
    const x = isRow ? i : pos;
    const y = isRow ? pos : i;
    const off = (y * w + x) * ch;
    sr += data[off];
    sg += data[off + 1];
    sb += data[off + 2];
  }
  const mr = sr / count, mg = sg / count, mb = sb / count;
  let dev = 0;
  for (let i = start; i < limit; i++) {
    const x = isRow ? i : pos;
    const y = isRow ? pos : i;
    const off = (y * w + x) * ch;
    dev += Math.abs(data[off] - mr) + Math.abs(data[off + 1] - mg) + Math.abs(data[off + 2] - mb);
  }
  return { r: mr, g: mg, b: mb, dev: dev / (count * 3) };
}

function colorDist(a, b) {
  return (Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b)) / 3;
}

/**
 * Detecta un marco exterior uniforme (blanco, gris claro o negro) distinto al interior.
 */
export function detectUniformOuterFrame(data, w, h, ch, maxPct = 0.05) {
  const maxX = Math.max(4, Math.floor(w * maxPct));
  const maxY = Math.max(4, Math.floor(h * maxPct));

  const scanEdge = (isRow, fromStart) => {
    const maxSteps = isRow ? maxY : maxX;
    const edgePos = fromStart ? 0 : (isRow ? h - 1 : w - 1);
    const edge = lineStats(data, w, h, ch, isRow, edgePos);
    // El borde debe ser prácticamente uniforme para considerarse marco
    if (edge.dev > 14) return 0;

    // Verificar que hacia adentro haya un cambio real (para no comerse un fondo plano legítimo del diseño)
    const refPos = fromStart ? Math.min((isRow ? h : w) - 1, maxSteps + 6) : Math.max(0, edgePos - maxSteps - 6);
    const ref = lineStats(data, w, h, ch, isRow, refPos);
    if (colorDist(edge, ref) < 18) return 0;

    let trim = 0;
    for (let step = 0; step < maxSteps; step++) {
      const pos = fromStart ? step : edgePos - step;
      const st = lineStats(data, w, h, ch, isRow, pos);
      if (st.dev <= 16 && colorDist(st, edge) <= 20) trim = step + 1;
      else break;
    }
    return trim;
  };

  const top = scanEdge(true, true);
  const bottom = scanEdge(true, false);
  const left = scanEdge(false, true);
  const right = scanEdge(false, false);

  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(200, w - left - right),
    height: Math.max(200, h - top - bottom)
  };
}

/**
 * Encuentra la cruz divisoria central real (±4% alrededor del centro geométrico).
 */
export function detectCenterSplit(data, w, h, ch, frame) {
  const midX = frame.left + Math.floor(frame.width / 2);
  const midY = frame.top + Math.floor(frame.height / 2);
  const spanX = Math.max(4, Math.floor(frame.width * 0.04));
  const spanY = Math.max(4, Math.floor(frame.height * 0.04));

  const findSplit = (isRow, center, span, start, end) => {
    const midStats = lineStats(data, w, h, ch, isRow, center, start, end);
    let bestPos = center;
    let bestDev = midStats.dev;
    let worstDev = midStats.dev;
    for (let p = center - span; p <= center + span; p++) {
      if (p <= 0 || p >= (isRow ? h : w) - 1) continue;
      const st = lineStats(data, w, h, ch, isRow, p, start, end);
      if (st.dev < bestDev) { bestDev = st.dev; bestPos = p; }
      if (st.dev > worstDev) worstDev = st.dev;
    }
    // Solo desplazamos el centro si realmente hay una línea divisoria más uniforme que el resto
    if (bestDev < 14 && (worstDev - bestDev) > 6) return bestPos;
    return center;
  };

  const splitX = findSplit(false, midX, spanX, frame.top, frame.top + frame.height);
  const splitY = findSplit(true, midY, spanY, frame.left, frame.left + frame.width);
  return { splitX, splitY };
}

export async function splitCarouselGridSheet(inputPath, outDir, {
  startIndex = 1,
  targetWidth = 1080,
  targetHeight = 1350,
  innerTrimPct = 0.018,
  outerSafetyPct = 0.012,
  enhanceQuality = true
} = {}) {
  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error(`No existe la imagen de cuadrícula: ${inputPath}`);
  }
  fs.mkdirSync(outDir, { recursive: true });

  const { data, info } = await sharp(inputPath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const srcW = Number(info.width) || 0;
  const srcH = Number(info.height) || 0;
  const ch = Number(info.channels) || 3;
  if (srcW < 400 || srcH < 400) {
    throw new Error(`La imagen es muy chica para dividir en 4 placas (${srcW}×${srcH}).`);
  }

  const frame = detectUniformOuterFrame(data, srcW, srcH, ch, 0.05);
  const { splitX, splitY } = detectCenterSplit(data, srcW, srcH, ch, frame);

  const halfW = Math.floor(frame.width / 2);
  const halfH = Math.floor(frame.height / 2);
  const innerTrimX = Math.max(2, Math.round(halfW * Math.min(0.06, Math.max(0, innerTrimPct))));
  const innerTrimY = Math.max(2, Math.round(halfH * Math.min(0.06, Math.max(0, innerTrimPct))));
  const outerTrimX = Math.max(0, Math.round(halfW * Math.min(0.03, Math.max(0, outerSafetyPct))));
  const outerTrimY = Math.max(0, Math.round(halfH * Math.min(0.03, Math.max(0, outerSafetyPct))));

  const rightEdge = frame.left + frame.width;
  const bottomEdge = frame.top + frame.height;

  const results = [];
  for (const q of QUADRANT_LABELS) {
    const rawLeft = q.col === 0 ? frame.left : splitX;
    const rawRight = q.col === 0 ? splitX : rightEdge;
    const rawTop = q.row === 0 ? frame.top : splitY;
    const rawBottom = q.row === 0 ? splitY : bottomEdge;

    const trimLeft = q.col === 1 ? innerTrimX : outerTrimX;
    const trimRight = q.col === 0 ? innerTrimX : outerTrimX;
    const trimTop = q.row === 1 ? innerTrimY : outerTrimY;
    const trimBottom = q.row === 0 ? innerTrimY : outerTrimY;

    const extractLeft = Math.max(0, Math.min(srcW - 100, rawLeft + trimLeft));
    const extractTop = Math.max(0, Math.min(srcH - 100, rawTop + trimTop));
    const extractWidth = Math.max(100, Math.min(srcW - extractLeft, (rawRight - rawLeft) - trimLeft - trimRight));
    const extractHeight = Math.max(100, Math.min(srcH - extractTop, (rawBottom - rawTop) - trimTop - trimBottom));

    const slideNum = startIndex + q.index;
    const outFile = path.join(outDir, `slide-${slideNum}.png`);

    const ratio = extractWidth / extractHeight;
    const targetRatio = targetWidth / targetHeight; // 0.8 (4:5)
    // Si el cuadrante está cerca de 4:5 (±5%), llenamos limpio; si es más cuadrado/ancho, usamos contain para NO cortar letras
    const useContain = Math.abs(ratio - targetRatio) > 0.05;

    let bg = { r: 16, g: 16, b: 20, alpha: 1 };
    if (useContain) {
      const off = (extractTop * srcW + extractLeft) * ch;
      bg = { r: data[off] ?? 16, g: data[off + 1] ?? 16, b: data[off + 2] ?? 20, alpha: 1 };
    }

    let pipeline = sharp(inputPath)
      .extract({
        left: extractLeft,
        top: extractTop,
        width: extractWidth,
        height: extractHeight
      })
      .resize(targetWidth, targetHeight, {
        fit: useContain ? 'contain' : 'cover',
        position: 'centre',
        kernel: sharp.kernel.lanczos3,
        ...(useContain ? { background: bg } : {})
      });
    // Filtro automático de mejora de calidad (nitidez editorial y claridad sutil sin alterar colores sobrios)
    if (enhanceQuality) {
      pipeline = pipeline
        .modulate({ brightness: 1.01, saturation: 1.03 })
        .sharpen({ sigma: 1.05, m1: 1.0, m2: 2.0 });
    }
    await pipeline
      .png({ compressionLevel: 8 })
      .toFile(outFile);

    const stat = fs.statSync(outFile);
    results.push({
      slide: slideNum,
      quadrant: q.code,
      file: outFile,
      width: targetWidth,
      height: targetHeight,
      fitMode: useContain ? 'contain' : 'cover',
      enhanced: Boolean(enhanceQuality),
      sizeBytes: stat.size
    });
  }

  return results;
}
