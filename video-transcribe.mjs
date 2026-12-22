/**
 * video-transcribe.mjs — Transcribe lo que se dice en un video (persona hablando a cámara) en
 * trozos de 2 a 4 palabras con sus tiempos, para los subtítulos "palabra por palabra" del
 * estilo Charla del Director (fabrica de reels/reel-director.js).
 *
 * ffmpeg extrae el audio (mono, liviano) y Gemini lo transcribe. Si el modelo principal está
 * saturado prueba otros. Lo usan el puente (agency-routes.mjs) y la Fábrica suelta (server.mjs)
 * en POST /api/agency/admin/fabrica/transcribe.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ffmpegBin } from './video-compat.mjs';
import { geminiTextModels, shouldTryNextModel, isRetiredModelError, markModelRetired } from './gemini-models.mjs';

const execFileAsync = promisify(execFile);

const PROMPT = `Transcribí EXACTAMENTE lo que dice la persona en este audio (español; respetá voseo y modismos).
Dividilo en trozos de 2 a 4 palabras, en orden, como subtítulos que aparecen mientras habla.
Para cada trozo da el segundo en que empieza y en que termina (con decimales).
Si no se escucha a nadie hablando, devolvé {"speech": false, "chunks": []}.
Respondé SOLO JSON: {"speech": true, "chunks": [{"start": 0.0, "end": 0.8, "text": "Tu primer millón"}]}`;

/** Limpia y ordena los trozos: tiempos válidos, sin solaparse, dentro de la duración. */
export function normalizeChunks(raw, duration = Infinity) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const c of list) {
    const text = String(c?.text || '').replace(/\s+/g, ' ').trim();
    let start = Number(c?.start), end = Number(c?.end);
    if (!text || !Number.isFinite(start)) continue;
    if (!Number.isFinite(end) || end <= start) end = start + Math.max(0.35, text.split(' ').length * 0.32);
    start = Math.max(0, start);
    if (out.length && start < out[out.length - 1].end) out[out.length - 1].end = start;
    if (start >= duration) break;
    // Un trozo no queda en pantalla más de lo que se tarda en decirlo (el último quedaba congelado)
    end = Math.min(end, duration, start + text.split(' ').length * 0.5 + 0.8);
    // Trozos largos → grupos de 3 palabras, con el tiempo repartido según la cantidad de letras
    const ws = text.split(' ');
    const groups = [];
    for (let k = 0; k < ws.length; k += ws.length > 5 ? 3 : ws.length) groups.push(ws.slice(k, k + (ws.length > 5 ? 3 : ws.length)).join(' '));
    const letters = groups.reduce((a, g) => a + g.length, 0) || 1;
    let t0 = start;
    for (const g of groups) {
      const t1 = t0 + (end - start) * (g.length / letters);
      out.push({ start: Number(t0.toFixed(2)), end: Number(t1.toFixed(2)), text: g });
      t0 = t1;
    }
  }
  return out.filter(c => c.end - c.start >= 0.12);
}

/**
 * @param {Buffer} videoBuffer
 * @param {{ apiKey: string, duration?: number, fetchImpl?: typeof fetch }} opts
 * @returns {Promise<{ speech: boolean, chunks: Array<{start:number,end:number,text:string}>, model: string }>}
 */
export async function transcribeVideo(videoBuffer, { apiKey, duration = Infinity, fetchImpl = fetch } = {}) {
  if (!apiKey) throw new Error('Falta GEMINI_API_KEY para transcribir.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-tr-'));
  const inPath = path.join(dir, 'in.bin');
  const audioPath = path.join(dir, 'audio.mp3');
  try {
    fs.writeFileSync(inPath, videoBuffer);
    await execFileAsync(ffmpegBin(), ['-y', '-i', inPath, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k', '-t', '180', audioPath], { timeout: 120_000 });
    const b64 = fs.readFileSync(audioPath).toString('base64');
    let lastErr = null;
    for (const model of geminiTextModels()) {
      let res;
      try {
        res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ inline_data: { mime_type: 'audio/mp3', data: b64 } }, { text: PROMPT }] }],
            generationConfig: { temperature: 0.1, responseMimeType: 'application/json', maxOutputTokens: 8192 }
          }),
          signal: AbortSignal.timeout(120_000)
        });
      } catch (err) { lastErr = err; continue; }
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastErr = new Error(payload?.error?.message || `Gemini respondió ${res.status}`);
        if (isRetiredModelError(res.status, lastErr.message)) markModelRetired(model);
        if (shouldTryNextModel(res.status, lastErr.message)) continue;
        throw lastErr;
      }
      const text = payload?.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text || '').join('') || '{}';
      let parsed;
      try { parsed = JSON.parse(text.replace(/^```(?:json)?|```$/g, '').trim()); } catch { lastErr = new Error('Gemini no devolvió JSON'); continue; }
      const chunks = normalizeChunks(parsed.chunks, duration);
      return { speech: Boolean(parsed.speech !== false && chunks.length), chunks, model };
    }
    throw lastErr || new Error('No se pudo transcribir.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
