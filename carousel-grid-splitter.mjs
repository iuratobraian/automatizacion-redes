/**
 * carousel-grid-splitter.mjs — Recorta una imagen en cuadrícula 2×2 (4 placas en 1 imagen)
 * en 4 imágenes individuales 4:5 (1080×1350) en orden estricto de lectura:
 *   1 = arriba-izquierda · 2 = arriba-derecha · 3 = abajo-izquierda · 4 = abajo-derecha.
 *
 * Detecta automáticamente:
 * - Un marco exterior uniforme real (blanco, gris claro o negro) distinto al fondo del diseño
 *   (sin confundir el fondo sólido propio de las placas ni comerse letras cercanas al borde).
 * - La posición y grosor reales de la cruz divisoria central (±6% alrededor del centro),
 *   priorizando líneas de contraste (blancas/grises/oscuras) frente a márgenes vacíos adyacentes.
 * Luego recorta un pequeño margen en los lados internos (y un mínimo de suavizado solo en lados
 * donde sí se detectó un marco exterior) para que jamás quede una línea divisoria pegada al borde,
 * sin tocar titulares, logos ni pies.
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

function edgeMatchFraction(data, w, h, ch, isRow, pos, refColor, tol = 22) {
  const limit = isRow ? w : h;
  if (limit <= 0) return 0;
  let match = 0;
  for (let i = 0; i < limit; i++) {
    const x = isRow ? i : pos;
    const y = isRow ? pos : i;
    const off = (y * w + x) * ch;
    const dist = (
      Math.abs(data[off] - refColor.r) +
      Math.abs(data[off + 1] - refColor.g) +
      Math.abs(data[off + 2] - refColor.b)
    ) / 3;
    if (dist <= tol) match++;
  }
  return match / limit;
}

function medianColor(samples) {
  if (!samples.length) return { r: 16, g: 16, b: 20 };
  const rs = samples.map(s => s.r).sort((a, b) => a - b);
  const gs = samples.map(s => s.g).sort((a, b) => a - b);
  const bs = samples.map(s => s.b).sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  return { r: rs[mid], g: gs[mid], b: bs[mid] };
}

function averageStats(arr) {
  if (!arr.length) return null;
  let sr = 0, sg = 0, sb = 0, sd = 0;
  for (const s of arr) {
    sr += s.r; sg += s.g; sb += s.b; sd += s.dev;
  }
  const n = arr.length;
  return { r: sr / n, g: sg / n, b: sb / n, dev: sd / n };
}

/**
 * Detecta un marco exterior uniforme REAL (blanco, gris claro o negro) distinto al fondo del interior.
 * Evita confundir el fondo plano de una placa oscura/clara (con texto cerca del borde) con un marco.
 */
export function detectUniformOuterFrame(data, w, h, ch, maxPct = 0.05) {
  const maxX = Math.max(4, Math.floor(w * maxPct));
  const maxY = Math.max(4, Math.floor(h * maxPct));

  const scanEdge = (isRow, fromStart) => {
    const len = isRow ? h : w;
    const maxSteps = isRow ? maxY : maxX;
    const edgePos = fromStart ? 0 : len - 1;
    const edge = lineStats(data, w, h, ch, isRow, edgePos);
    // El borde debe ser prácticamente uniforme para considerarse marco
    if (edge.dev > 14) return 0;

    let trim = 0;
    for (let step = 0; step < maxSteps; step++) {
      const pos = fromStart ? step : edgePos - step;
      const st = lineStats(data, w, h, ch, isRow, pos);
      if (st.dev <= 16 && colorDist(st, edge) <= 20) trim = step + 1;
      else break;
    }

    // Si no hubo transición real antes de maxSteps, no es un marco acotado sino el fondo del diseño
    if (trim === 0 || trim >= maxSteps) return 0;

    // Verificar en la franja inmediatamente posterior que realmente CAMBIÓ el fondo de la placa.
    // Si la mayoría de los píxeles siguen siendo del color del borde (ej.: fondo azul/negro con
    // letras blancas cerca del margen), entonces NO es un marco exterior.
    const probeCount = Math.min(10, Math.max(4, Math.floor(maxSteps * 0.25)));
    const probeLines = [];
    let matchSum = 0;
    let probed = 0;
    for (let k = 2; k < 2 + probeCount; k++) {
      const p = fromStart ? trim + k : edgePos - trim - k;
      if (p < 0 || p >= len) continue;
      probeLines.push(lineStats(data, w, h, ch, isRow, p));
      matchSum += edgeMatchFraction(data, w, h, ch, isRow, p, edge, 22);
      probed++;
    }
    if (!probed) return 0;
    const avgMatch = matchSum / probed;
    if (avgMatch > 0.35) return 0;

    const after = averageStats(probeLines);
    if (!after || colorDist(edge, after) < 18) return 0;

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
 * Encuentra la cruz divisoria central real (±6% alrededor del centro geométrico) y su semigrosor.
 * Prioriza una franja uniforme que contraste contra AMBOS lados adyacentes (ej.: línea blanca/gris
 * sobre placas oscuras, o negra sobre placas claras) para jamás confundirla con un margen vacío.
 */
export function detectCenterSplit(data, w, h, ch, frame) {
  const midX = frame.left + Math.floor(frame.width / 2);
  const midY = frame.top + Math.floor(frame.height / 2);
  const spanX = Math.max(6, Math.floor(frame.width * 0.06));
  const spanY = Math.max(6, Math.floor(frame.height * 0.06));

  const findSplit = (isRow, center, span, start, end) => {
    const dim = isRow ? h : w;
    const lo = Math.max(1, center - span);
    const hi = Math.min(dim - 2, center + span);
    const stats = new Map();
    for (let p = lo; p <= hi; p++) {
      stats.set(p, lineStats(data, w, h, ch, isRow, p, start, end));
    }
    const getStat = (p) => {
      if (p < 0 || p >= dim) return null;
      if (!stats.has(p)) stats.set(p, lineStats(data, w, h, ch, isRow, p, start, end));
      return stats.get(p);
    };

    const sideOffset = Math.max(10, Math.round(dim * 0.015));
    const sideWidth = 10;
    const sideAvg = (from, to) => {
      const arr = [];
      for (let q = from; q <= to; q++) {
        const s = getStat(q);
        if (s) arr.push(s);
      }
      return averageStats(arr);
    };

    let bestRidge = null;
    for (let p = lo; p <= hi; p++) {
      const st = stats.get(p);
      if (!st || st.dev > 18) continue;
      const before = sideAvg(p - sideOffset - sideWidth, p - sideOffset);
      const after = sideAvg(p + sideOffset, p + sideOffset + sideWidth);
      if (!before || !after) continue;
      const sideContrast = Math.min(colorDist(st, before), colorDist(st, after));
      if (sideContrast < 16) continue;
      // Score prioriza alto contraste frente a ambos lados, penalizando desviación interna y lejanía al centro
      const distPenalty = Math.abs(p - center) / Math.max(1, span);
      const score = sideContrast - st.dev * 1.2 - distPenalty * 4;
      if (!bestRidge || score > bestRidge.score) {
        bestRidge = { pos: p, st, sideContrast, score };
      }
    }

    if (bestRidge) {
      let bandStart = bestRidge.pos;
      let bandEnd = bestRidge.pos;
      while (bandStart > lo) {
        const s = stats.get(bandStart - 1);
        if (s && s.dev <= 20 && colorDist(s, bestRidge.st) <= 24) bandStart--;
        else break;
      }
      while (bandEnd < hi) {
        const s = stats.get(bandEnd + 1);
        if (s && s.dev <= 20 && colorDist(s, bestRidge.st) <= 24) bandEnd++;
        else break;
      }
      return {
        pos: Math.round((bandStart + bandEnd) / 2),
        halfWidth: Math.ceil((bandEnd - bandStart + 1) / 2),
        detected: true
      };
    }

    // Respaldo: si no hay contraste bilateral claro (ej.: bordes muy dispares), solo mover
    // si existe una línea claramente más uniforme que el resto alrededor del centro.
    const midStats = stats.get(center) || lineStats(data, w, h, ch, isRow, center, start, end);
    let bestPos = center;
    let bestDev = midStats.dev;
    let worstDev = midStats.dev;
    for (let p = lo; p <= hi; p++) {
      const st = stats.get(p);
      if (!st) continue;
      if (st.dev < bestDev) { bestDev = st.dev; bestPos = p; }
      if (st.dev > worstDev) worstDev = st.dev;
    }
    if (bestDev < 14 && (worstDev - bestDev) > 6) {
      return { pos: bestPos, halfWidth: 2, detected: true };
    }
    return { pos: center, halfWidth: 0, detected: false };
  };

  const sx = findSplit(false, midX, spanX, frame.top, frame.top + frame.height);
  const sy = findSplit(true, midY, spanY, frame.left, frame.left + frame.width);
  return {
    splitX: sx.pos,
    splitY: sy.pos,
    splitXHalfWidth: sx.halfWidth,
    splitYHalfWidth: sy.halfWidth
  };
}

function sampleContainBackground(data, srcW, srcH, ch, left, top, width, height) {
  const right = Math.min(srcW - 1, left + width - 1);
  const bottom = Math.min(srcH - 1, top + height - 1);
  const dx = Math.min(4, Math.max(0, Math.floor(width / 10)));
  const dy = Math.min(4, Math.max(0, Math.floor(height / 10)));
  const pts = [
    [left + dx, top + dy],
    [right - dx, top + dy],
    [left + dx, bottom - dy],
    [right - dx, bottom - dy]
  ];
  const samples = pts.map(([x, y]) => {
    const cx = Math.max(0, Math.min(srcW - 1, x));
    const cy = Math.max(0, Math.min(srcH - 1, y));
    const off = (cy * srcW + cx) * ch;
    return { r: data[off] ?? 16, g: data[off + 1] ?? 16, b: data[off + 2] ?? 20 };
  });
  const m = medianColor(samples);
  return { r: m.r, g: m.g, b: m.b, alpha: 1 };
}

export async function splitCarouselGridSheet(inputPath, outDir, {
  startIndex = 1,
  targetWidth = 1080,
  targetHeight = 1350,
  innerTrimPct = 0.018,
  outerSafetyPct = 0,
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
  const { splitX, splitY, splitXHalfWidth, splitYHalfWidth } = detectCenterSplit(data, srcW, srcH, ch, frame);

  const halfW = Math.floor(frame.width / 2);
  const halfH = Math.floor(frame.height / 2);
  const maxInnerTrimX = Math.max(2, Math.round(halfW * 0.06));
  const maxInnerTrimY = Math.max(2, Math.round(halfH * 0.06));
  const baseInnerTrimX = Math.max(2, Math.round(halfW * Math.min(0.06, Math.max(0, innerTrimPct))));
  const baseInnerTrimY = Math.max(2, Math.round(halfH * Math.min(0.06, Math.max(0, innerTrimPct))));
  const innerTrimX = Math.min(maxInnerTrimX, Math.max(baseInnerTrimX, splitXHalfWidth > 0 ? splitXHalfWidth + 4 : 0));
  const innerTrimY = Math.min(maxInnerTrimY, Math.max(baseInnerTrimY, splitYHalfWidth > 0 ? splitYHalfWidth + 4 : 0));

  const outerBaseX = Math.max(0, Math.round(halfW * Math.min(0.03, Math.max(0, outerSafetyPct))));
  const outerBaseY = Math.max(0, Math.round(halfH * Math.min(0.03, Math.max(0, outerSafetyPct))));
  const frameSafetyX = Math.max(2, Math.round(halfW * 0.003));
  const frameSafetyY = Math.max(2, Math.round(halfH * 0.003));

  const rightEdge = frame.left + frame.width;
  const bottomEdge = frame.top + frame.height;

  const results = [];
  for (const q of QUADRANT_LABELS) {
    const rawLeft = q.col === 0 ? frame.left : splitX;
    const rawRight = q.col === 0 ? splitX : rightEdge;
    const rawTop = q.row === 0 ? frame.top : splitY;
    const rawBottom = q.row === 0 ? splitY : bottomEdge;

    const outerTrimLeft = frame.left > 0 ? Math.max(outerBaseX, frameSafetyX) : outerBaseX;
    const outerTrimRight = frame.right > 0 ? Math.max(outerBaseX, frameSafetyX) : outerBaseX;
    const outerTrimTop = frame.top > 0 ? Math.max(outerBaseY, frameSafetyY) : outerBaseY;
    const outerTrimBottom = frame.bottom > 0 ? Math.max(outerBaseY, frameSafetyY) : outerBaseY;

    const trimLeft = q.col === 1 ? innerTrimX : outerTrimLeft;
    const trimRight = q.col === 0 ? innerTrimX : outerTrimRight;
    const trimTop = q.row === 1 ? innerTrimY : outerTrimTop;
    const trimBottom = q.row === 0 ? innerTrimY : outerTrimBottom;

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

    const bg = useContain
      ? sampleContainBackground(data, srcW, srcH, ch, extractLeft, extractTop, extractWidth, extractHeight)
      : { r: 16, g: 16, b: 20, alpha: 1 };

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
