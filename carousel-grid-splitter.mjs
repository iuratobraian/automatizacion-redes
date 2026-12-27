/**
 * carousel-grid-splitter.mjs — Recorta una imagen en cuadrícula 2×2 (4 placas en 1 imagen)
 * en 4 imágenes individuales 4:5 (1080×1350) en orden estricto de lectura:
 *   1 = arriba-izquierda · 2 = arriba-derecha · 3 = abajo-izquierda · 4 = abajo-derecha.
 *
 * Recorta un pequeño margen (gutterTrimPct) alrededor de cada cuadrante para eliminar
 * cualquier línea divisoria fina entre placas antes de redimensionar.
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

export async function splitCarouselGridSheet(inputPath, outDir, {
  startIndex = 1,
  targetWidth = 1080,
  targetHeight = 1350,
  gutterTrimPct = 0.022
} = {}) {
  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error(`No existe la imagen de cuadrícula: ${inputPath}`);
  }
  fs.mkdirSync(outDir, { recursive: true });

  const meta = await sharp(inputPath).metadata();
  const srcW = Number(meta.width) || 0;
  const srcH = Number(meta.height) || 0;
  if (srcW < 400 || srcH < 400) {
    throw new Error(`La imagen es muy chica para dividir en 4 placas (${srcW}×${srcH}).`);
  }

  const halfW = Math.floor(srcW / 2);
  const halfH = Math.floor(srcH / 2);
  const trimX = Math.max(0, Math.round(halfW * Math.min(0.08, Math.max(0, gutterTrimPct))));
  const trimY = Math.max(0, Math.round(halfH * Math.min(0.08, Math.max(0, gutterTrimPct))));

  const results = [];
  for (const q of QUADRANT_LABELS) {
    const baseLeft = q.col * halfW;
    const baseTop = q.row * halfH;
    const cellW = q.col === 1 ? (srcW - halfW) : halfW;
    const cellH = q.row === 1 ? (srcH - halfH) : halfH;

    // Recortar SOLO los bordes internos (la cruz divisoria), nunca los bordes externos donde pueden ir títulos o números
    const trimLeft = q.col === 1 ? trimX : 0;
    const trimRight = q.col === 0 ? trimX : 0;
    const trimTop = q.row === 1 ? trimY : 0;
    const trimBottom = q.row === 0 ? trimY : 0;

    const extractLeft = baseLeft + trimLeft;
    const extractTop = baseTop + trimTop;
    const extractWidth = Math.max(100, cellW - trimLeft - trimRight);
    const extractHeight = Math.max(100, cellH - trimTop - trimBottom);

    const slideNum = startIndex + q.index;
    const outFile = path.join(outDir, `slide-${slideNum}.png`);

    const ratio = extractWidth / extractHeight;
    const targetRatio = targetWidth / targetHeight; // 0.8 (4:5)
    // Si el cuadrante está muy cerca de 4:5 (±5%), llenamos limpio; si es más cuadrado/ancho (ej: 1:1 de ChatGPT/Meta), usamos contain para NO cortar jamás una letra
    const useContain = Math.abs(ratio - targetRatio) > 0.05;

    let bg = { r: 16, g: 16, b: 20, alpha: 1 };
    if (useContain) {
      try {
        const px = await sharp(inputPath)
          .extract({ left: extractLeft, top: extractTop, width: 1, height: 1 })
          .raw()
          .toBuffer();
        if (px.length >= 3) bg = { r: px[0], g: px[1], b: px[2], alpha: 1 };
      } catch {}
    }

    await sharp(inputPath)
      .extract({
        left: extractLeft,
        top: extractTop,
        width: extractWidth,
        height: extractHeight
      })
      .resize(targetWidth, targetHeight, {
        fit: useContain ? 'contain' : 'cover',
        position: 'centre',
        ...(useContain ? { background: bg } : {})
      })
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
      sizeBytes: stat.size
    });
  }

  return results;
}
