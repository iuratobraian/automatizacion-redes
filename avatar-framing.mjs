/**
 * avatar-framing.mjs — Igualador automático de encuadre y zoom antes de unir clips del Avatar / MI clon.
 * ─────────────────────────────────────────────────────────────
 * Cuando se unen varios clips generados en distintas tandas, uno puede salir más lejos (cabeza chica,
 * mucho aire arriba) y otro más cerca. Antes de unirlos con FFmpeg, extraemos un cuadro de cada clip,
 * medimos la ubicación y el tamaño real de la cabeza con Gemini Vision en una sola llamada por tanda,
 * y calculamos cuánto zoom y desplazamiento (X/Y) necesita cada clip para alinear tamaño de cabeza y
 * línea de ojos sin recortar nada ni pixelar.
 *
 * Si falta clave de Gemini o la lectura falla, devuelve `active: false` y el unido sigue normalmente.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { callGemini } from './gemini-growth.mjs';
import { extractFrame } from './avatar-looks.mjs';

const execFileAsync = promisify(execFile);
const MAX_FRAMES_PER_CALL = 24;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const numOrNull = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

async function probeDuration(videoFile) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', videoFile
  ], { timeout: 15_000 });
  return Number(String(stdout || '').trim()) || 0;
}

/** Prompt corto y estructurado para medir únicamente la caja de la cabeza y la altura de los ojos. */
export function buildFramingPrompt(count) {
  return [
    `Analizá estas ${count} fotos verticales (1 a ${count}) y devolvé la ubicación normalizada (0 a 1) de la cabeza/cara de la persona principal en cada una.`,
    'Definiciones:',
    '- top: borde superior de la cabeza (incluyendo pelo), entre 0 (arriba) y 1 (abajo).',
    '- bottom: mentón/parte inferior de la cara.',
    '- left / right: borde izquierdo y derecho de la cara (sin hombros).',
    '- eyeY: altura vertical de los ojos (entre top y bottom).',
    '- centerX: centro horizontal de la cara (0 izquierda, 1 derecha).',
    '- ok: true si hay una cara visible y clara; false si no se distingue.',
    'Respondé SOLO JSON válido con esta forma exacta:',
    '{"faces":[{"foto":1,"ok":true,"top":0.10,"bottom":0.38,"left":0.35,"right":0.65,"eyeY":0.22,"centerX":0.50}]}'
  ].join('\n');
}

/**
 * Valida y normaliza la respuesta de Gemini para `count` clips.
 * Cualquier cuadro faltante o inconsistente queda en `{ ok: false }`.
 */
export function parseFramingResponse(raw, count) {
  const list = Array.isArray(raw?.faces) ? raw.faces : [];
  const byIdx = new Map();
  for (const item of list) {
    const idx = Math.round(Number(item?.foto ?? item?.index) - 1);
    if (!Number.isInteger(idx) || idx < 0 || idx >= count) continue;
    const okFlag = item?.ok !== false;
    const top = numOrNull(item?.top);
    const bottom = numOrNull(item?.bottom);
    const left = numOrNull(item?.left);
    const right = numOrNull(item?.right);
    if (!okFlag || top === null || bottom === null) {
      byIdx.set(idx, { ok: false });
      continue;
    }
    const t = clamp(top, 0, 0.94);
    const b = clamp(bottom, t + 0.01, 1);
    const faceHeight = b - t;
    if (faceHeight < 0.06 || faceHeight > 0.95) {
      byIdx.set(idx, { ok: false });
      continue;
    }
    const l = left !== null ? clamp(left, 0, 0.95) : null;
    const r = right !== null ? clamp(right, (l ?? 0) + 0.02, 1) : null;
    const rawCenterX = numOrNull(item?.centerX);
    const centerX = rawCenterX !== null
      ? clamp(rawCenterX, 0.1, 0.9)
      : (l !== null && r !== null ? clamp((l + r) / 2, 0.1, 0.9) : 0.5);
    const rawEyeY = numOrNull(item?.eyeY);
    const eyeY = rawEyeY !== null
      ? clamp(rawEyeY, t, b)
      : clamp(t + faceHeight * 0.42, 0.05, 0.9);
    byIdx.set(idx, {
      ok: true,
      top: Number(t.toFixed(4)),
      bottom: Number(b.toFixed(4)),
      faceHeight: Number(faceHeight.toFixed(4)),
      eyeY: Number(eyeY.toFixed(4)),
      centerX: Number(centerX.toFixed(4))
    });
  }
  const out = [];
  for (let i = 0; i < count; i++) out.push(byIdx.get(i) || { ok: false });
  return out;
}

/** Valida un perfil de encuadre guardado previamente en un clip (`u.framing`). */
export function normalizeCachedFraming(raw) {
  if (!raw || raw.ok !== true) return null;
  const fh = numOrNull(raw.faceHeight);
  const ey = numOrNull(raw.eyeY);
  const cx = numOrNull(raw.centerX);
  if (fh === null || fh < 0.06 || fh > 0.95) return null;
  return {
    ok: true,
    top: numOrNull(raw.top) ?? clamp((ey ?? 0.28) - fh * 0.42, 0, 0.94),
    bottom: numOrNull(raw.bottom) ?? clamp((ey ?? 0.28) + fh * 0.58, 0.06, 1),
    faceHeight: Number(fh.toFixed(4)),
    eyeY: Number(clamp(ey ?? 0.28, 0.05, 0.9).toFixed(4)),
    centerX: Number(clamp(cx ?? 0.5, 0.1, 0.9).toFixed(4))
  };
}

/**
 * Elige el mejor clip entre varios candidatos que dicen la misma palabra/frase:
 * 1) misma toma que el clip anterior (cero salto, cero zoom necesario),
 * 2) sin subtítulos pegados (si se conoce `hasText`),
 * 3) tamaño de cabeza y altura de ojos más parecidos al encuadre de referencia.
 */
export function pickBestClipForUnit(candidates = [], {
  preferredTakeKey = '',
  referenceFraming = null,
  takeKeyOf = (u) => String(u?.avatarSourceId || u?.cloneSourceId || u?.id || '')
} = {}) {
  const list = (Array.isArray(candidates) ? candidates : []).filter(Boolean);
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  const ref = normalizeCachedFraming(referenceFraming);
  let best = list[0];
  let bestScore = -Infinity;
  for (const u of list) {
    let score = 0;
    const tk = String(takeKeyOf(u) || '');
    if (preferredTakeKey && tk && tk === preferredTakeKey) score += 100;
    if (u.framingHasText === false) score += 15;
    else if (u.framingHasText === true) score -= 15;
    const f = normalizeCachedFraming(u.framing);
    if (ref && f) {
      const hRatio = Math.max(ref.faceHeight, f.faceHeight) / Math.min(ref.faceHeight, f.faceHeight);
      const eyeDiff = Math.abs(ref.eyeY - f.eyeY);
      score += Math.max(0, 40 - (hRatio - 1) * 80 - eyeDiff * 100);
    }
    if (score > bestScore) { bestScore = score; best = u; }
  }
  return best;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Calcula cuánto zoom y dónde anclar los ojos de cada clip para que todos se vean a la misma escala.
 * Solo hace zoom hacia adentro (>= 1.0x) para no agregar bordes negros, con tope `maxZoom` para cuidar nitidez.
 */
export function computeFramingPlan(measurements = [], { maxZoom = 1.45, minShiftToPan = 0.05 } = {}) {
  const list = Array.isArray(measurements) ? measurements : [];
  const valid = list.filter(m => m && m.ok && Number.isFinite(m.faceHeight) && m.faceHeight > 0);
  if (valid.length < 2) {
    return {
      active: false,
      targetFaceHeight: null,
      targetEyeY: null,
      targetCenterX: 0.5,
      clips: list.map(() => ({ ok: false, zoom: 1, eyeY: 0.28, centerX: 0.5, targetEyeY: 0.28, targetCenterX: 0.5, faceHeight: 0 }))
    };
  }

  const heights = valid.map(m => m.faceHeight);
  const medH = median(heights);
  const maxH = Math.max(...heights);
  // Evita que un primer plano extremo obligue a agrandar demasiado el resto.
  const targetFaceHeight = Math.min(maxH, medH * maxZoom);

  // Toma el clip más cercano al tamaño objetivo como ancla de ojos para evitar recortar su borde superior.
  let ref = valid[0];
  let bestDiff = Math.abs(ref.faceHeight - targetFaceHeight);
  for (const m of valid.slice(1)) {
    const d = Math.abs(m.faceHeight - targetFaceHeight);
    if (d < bestDiff) { bestDiff = d; ref = m; }
  }
  const targetEyeY = clamp(ref.eyeY, 0.16, 0.48);
  const targetCenterX = clamp(median(valid.map(m => m.centerX)), 0.38, 0.62);

  let anyAdjusted = false;
  const clips = list.map(m => {
    if (!m || !m.ok) {
      return {
        ok: false,
        zoom: 1,
        eyeY: targetEyeY,
        centerX: targetCenterX,
        targetEyeY,
        targetCenterX,
        faceHeight: 0
      };
    }
    const rawZoom = targetFaceHeight / m.faceHeight;
    const eyeDelta = Math.abs(m.eyeY - targetEyeY);
    const centerDelta = Math.abs(m.centerX - targetCenterX);
    let zoom = 1;
    if (rawZoom > 1.03) {
      zoom = clamp(rawZoom, 1, maxZoom);
    } else if (eyeDelta > minShiftToPan || centerDelta > minShiftToPan) {
      // Da margen mínimo de zoom para reencuadrar ojos/centro sin dejar bordes negros.
      const needed = 1 + Math.max(eyeDelta, centerDelta) * 2.1;
      zoom = clamp(needed, 1, Math.min(maxZoom, 1.18));
    }
    if (zoom > 1.005) anyAdjusted = true;
    return {
      ok: true,
      zoom: Number(zoom.toFixed(3)),
      eyeY: Number(m.eyeY.toFixed(4)),
      centerX: Number(m.centerX.toFixed(4)),
      targetEyeY: Number(targetEyeY.toFixed(4)),
      targetCenterX: Number(targetCenterX.toFixed(4)),
      faceHeight: Number(m.faceHeight.toFixed(4))
    };
  });

  return {
    active: anyAdjusted,
    targetFaceHeight: Number(targetFaceHeight.toFixed(4)),
    targetEyeY: Number(targetEyeY.toFixed(4)),
    targetCenterX: Number(targetCenterX.toFixed(4)),
    clips
  };
}

/**
 * Construye el filtro `vf` de FFmpeg para normalizar un clip al tamaño `(width, height)`
 * aplicando zoom y alineación de ojos/centro con recorte siempre dentro de los bordes.
 */
export function buildCropFilter(width, height, framing = null, extraZoom = 1.0) {
  const baseZoom = framing?.ok ? Math.max(1, Number(framing.zoom) || 1) : 1;
  const punch = Math.max(1, Number(extraZoom) || 1);
  const totalZoom = baseZoom * punch;

  if (totalZoom <= 1.005) {
    return `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p`;
  }

  let scaledW = Math.max(width, Math.round(width * totalZoom));
  let scaledH = Math.max(height, Math.round(height * totalZoom));
  if (scaledW % 2 !== 0) scaledW += 1;
  if (scaledH % 2 !== 0) scaledH += 1;

  if (framing?.ok) {
    const cx = clamp(Number(framing.centerX) || 0.5, 0.1, 0.9);
    const ey = clamp(Number(framing.eyeY) || 0.28, 0.05, 0.9);
    const tcx = clamp(Number(framing.targetCenterX) || 0.5, 0.2, 0.8);
    const tey = clamp(Number(framing.targetEyeY) || 0.28, 0.12, 0.6);
    // Usa iw/ih reales en FFmpeg para soportar clips con distinta proporción sin desfasar ni salirse de borde.
    const cropX = `'max(0,min(iw-${width},round(${cx.toFixed(4)}*iw-${tcx.toFixed(4)}*${width})))'`;
    const cropY = `'max(0,min(ih-${height},round(${ey.toFixed(4)}*ih-${tey.toFixed(4)}*${height})))'`;
    return `scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase,crop=${width}:${height}:${cropX}:${cropY},fps=30,format=yuv420p`;
  }

  return `scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase,crop=${width}:${height}:(iw-${width})/2:(ih-${height})*0.28,fps=30,format=yuv420p`;
}

/**
 * Mide el encuadre de una lista de clips de video usando un cuadro por clip y Gemini Vision en lotes.
 * Devuelve null si falta apiKey, hay menos de 2 clips o falla la llamada (no rompe el unido).
 */
export async function analyzeClipsFraming(clipFiles = [], { apiKey = '', workDir = '' } = {}) {
  if (!apiKey || !Array.isArray(clipFiles) || clipFiles.length < 2) return null;
  const dir = workDir ? path.join(workDir, 'framing') : path.join(path.dirname(clipFiles[0]), `framing-${Date.now().toString(36)}`);
  const ownDir = !workDir;
  fs.mkdirSync(dir, { recursive: true });
  try {
    const results = new Array(clipFiles.length).fill(null).map(() => ({ ok: false }));
    for (let start = 0; start < clipFiles.length; start += MAX_FRAMES_PER_CALL) {
      const slice = clipFiles.slice(start, start + MAX_FRAMES_PER_CALL);
      const parts = [];
      const mappedIndices = [];
      for (let i = 0; i < slice.length; i++) {
        const file = slice[i];
        try {
          const dur = await probeDuration(file).catch(() => 1.5);
          const at = Math.max(0.15, Math.min(dur * 0.45, Math.max(0.15, dur - 0.15)));
          const jpg = path.join(dir, `frame-${start + i}.jpg`);
          await extractFrame(file, jpg, { at, width: 360 });
          mappedIndices.push(start + i);
          parts.push(
            { text: `Foto ${mappedIndices.length}:` },
            { inline_data: { mime_type: 'image/jpeg', data: fs.readFileSync(jpg).toString('base64') } }
          );
        } catch {
          // Si falla un cuadro puntual, ese clip queda en { ok: false }.
        }
      }
      if (!mappedIndices.length) continue;
      parts.unshift({ text: buildFramingPrompt(mappedIndices.length) });
      const raw = await callGemini({ apiKey, parts, temperature: 0.0 });
      const parsed = parseFramingResponse(raw, mappedIndices.length);
      for (let k = 0; k < mappedIndices.length; k++) {
        results[mappedIndices[k]] = parsed[k];
      }
    }
    return results;
  } catch {
    return null;
  } finally {
    if (ownDir) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    }
  }
}

/**
 * Mide los clips y devuelve el plan de zoom/reencuadre listo para `joinCloneClipFiles`.
 * - Si todos los clips vienen de la MISMA toma (`takeKeys`), no gasta Gemini ni aplica zoom.
 * - Si vienen de varias tomas, reutiliza `cachedFramings` ya guardados y mide UNA sola vez cada toma nueva.
 */
export async function planClipsFraming(clipFiles = [], {
  apiKey = '',
  workDir = '',
  maxZoom = 1.45,
  takeKeys = null,
  cachedFramings = null
} = {}) {
  if (!Array.isArray(clipFiles) || clipFiles.length < 2) return null;

  const keys = clipFiles.map((_, i) => {
    const k = Array.isArray(takeKeys) ? String(takeKeys[i] || '').trim() : '';
    return k || `__clip_${i}`;
  });
  const hasRealTakeKeys = Array.isArray(takeKeys) && takeKeys.every(k => String(k || '').trim().length > 0);
  const uniqueKeys = [...new Set(keys)];

  // Misma toma (ej. todas las palabras salieron de un solo video de Gemini): ya tienen el mismo encuadre.
  if (hasRealTakeKeys && uniqueKeys.length === 1) {
    return {
      active: false,
      skippedReason: 'same-take',
      targetFaceHeight: null,
      targetEyeY: null,
      targetCenterX: 0.5,
      clips: clipFiles.map(() => ({ ok: false, zoom: 1, eyeY: 0.28, centerX: 0.5, targetEyeY: 0.28, targetCenterX: 0.5, faceHeight: 0 })),
      measurementsByTake: {}
    };
  }

  // Reúne caché existente por toma y elige UN solo representante por toma sin medir.
  const knownByTake = new Map();
  const repByTake = new Map();
  for (let i = 0; i < clipFiles.length; i++) {
    const k = keys[i];
    const cached = Array.isArray(cachedFramings) ? normalizeCachedFraming(cachedFramings[i]) : null;
    if (cached && !knownByTake.has(k)) knownByTake.set(k, cached);
    if (!repByTake.has(k)) repByTake.set(k, i);
  }

  const missingTakes = uniqueKeys.filter(k => !knownByTake.has(k));
  const freshByTake = {};
  if (missingTakes.length) {
    if (!apiKey && knownByTake.size < 2) return null;
    if (apiKey) {
      const repFiles = missingTakes.map(k => clipFiles[repByTake.get(k)]);
      const measured = missingTakes.length === 1
        ? await analyzeClipsFraming([repFiles[0], repFiles[0]], { apiKey, workDir }).then(r => (r ? [r[0]] : null))
        : await analyzeClipsFraming(repFiles, { apiKey, workDir });
      if (measured) {
        for (let m = 0; m < missingTakes.length; m++) {
          const item = measured[m];
          if (item && item.ok) {
            knownByTake.set(missingTakes[m], item);
            if (hasRealTakeKeys) freshByTake[missingTakes[m]] = item;
          }
        }
      }
    }
  }

  const measurements = keys.map(k => knownByTake.get(k) || { ok: false });
  if (measurements.filter(m => m && m.ok).length < 2) return null;

  const plan = computeFramingPlan(measurements, { maxZoom });
  return {
    ...plan,
    skippedReason: null,
    measurementsByTake: freshByTake
  };
}
