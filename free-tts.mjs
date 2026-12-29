/**
 * free-tts.mjs — Voz en off de respaldo, GRATIS y sin clave (voces neuronales de Microsoft Edge).
 *
 * Se usa cuando VoxStudio (Gemini) se queda sin cuota, se satura o no está abierto.
 * Cada voz de Gemini tiene su par en Microsoft (mujer → mujer, hombre → hombre), en español rioplatense primero.
 * Devuelve MP3 en base64 con el mismo formato que VoxStudio ({ audioBase64, mimeType, durationSeconds }).
 *
 * También recuerda cuándo Gemini avisó "sin cuota" para no insistir durante un rato (GEMINI_COOLDOWN_MS)
 * y pasar directo al respaldo: así un lote no espera minutos por cada voz.
 */
// Se carga recién al usarla: si en la PC todavía no se instaló (npm install), el puente arranca igual
let edgeLib = null;
async function loadEdge() {
  if (!edgeLib) {
    try { edgeLib = await import('msedge-tts'); }
    catch { throw new Error('Falta instalar la voz gratis en la PC: corré "npm install" en la carpeta del proyecto y reiniciá el puente.'); }
  }
  return edgeLib;
}

// Par de cada voz de VoxStudio (Gemini) → voz de Microsoft (ritmo ágil y dinámico para reels)
const VOICE_MAP = {
  Kore:   { voice: 'es-AR-ElenaNeural',  pitch: '+0Hz',  rate: '+20%' },  // ágil, clara y natural · mujer
  Aoede:  { voice: 'es-MX-DaliaNeural',  pitch: '+0Hz',  rate: '+20%' },  // ágil, cercana y natural · mujer
  Leda:   { voice: 'es-AR-ElenaNeural',  pitch: '+3Hz',  rate: '+22%' },  // joven y fresca · mujer
  Zephyr: { voice: 'es-ES-ElviraNeural', pitch: '+1Hz',  rate: '+20%' },  // brillante y ágil · mujer
  Puck:   { voice: 'es-AR-TomasNeural',  pitch: '+2Hz',  rate: '+20%' },  // ágil y cercana · hombre
  Charon: { voice: 'es-AR-TomasNeural',  pitch: '-1Hz',  rate: '+18%' },  // locutor ágil · hombre
  Fenrir: { voice: 'es-MX-JorgeNeural',  pitch: '+1Hz',  rate: '+20%' },  // entusiasta y ágil · hombre
  Orus:   { voice: 'es-ES-AlvaroNeural', pitch: '-2Hz',  rate: '+16%' }   // firme y ágil · hombre
};
const FEMALE_FALLBACK = 'es-AR-ElenaNeural';
const MALE_FALLBACK = 'es-AR-TomasNeural';
const MALE_HINT = /charon|puck|fenrir|orus|algenib|alnilam|iapetus|rasalgethi|sadachbia|schedar|umbriel|zubenelgenubi|enceladus|algieba|achird/i;

export const GEMINI_COOLDOWN_MS = 30 * 60 * 1000;
let geminiBlockedUntil = 0;
let lastQuotaMessage = '';

/** ¿El error de VoxStudio/Gemini es de cuota o saturación? */
export function isQuotaError(status, message = '') {
  return status === 429 || status === 503 || /quota|rate.?limit|exhausted|resource_exhausted|overloaded|unavailable|demasiad|saturad|cuota/i.test(String(message));
}
export function markGeminiExhausted(message = '') {
  geminiBlockedUntil = Date.now() + GEMINI_COOLDOWN_MS;
  lastQuotaMessage = String(message || '').slice(0, 200);
}
export function geminiCoolingDown() {
  return Date.now() < geminiBlockedUntil ? { until: new Date(geminiBlockedUntil).toISOString(), reason: lastQuotaMessage } : null;
}

const xmlSafe = s => String(s || '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/**
 * Limpia el texto antes de pasarlo a la voz neuronal:
 * - Evita que lea guiones/rayas literalmente ("4-7-8" → "4, 7, 8", "—" → ", ", "micro-tareas" → "micro tareas").
 * - Elimina comillas latinas/cajitas/glifos rotos y frases repetidas seguidas ("comentá pausa... comentá pausa").
 */
export function sanitizeForSpeech(raw = '') {
  let s = String(raw || '')
    .replace(/([0-9#*])\uFE0F?\u20E3/g, '$1.')
    .replace(/[\u20E3\uFE0F\uFE0E\u200D\u200B\u200C\uFFFD]/g, '')
    .replace(/[\u2010\u2011\u2012]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/[«»""„‟]/g, '')
    .replace(/(\d)\s*-\s*(?=\d)/g, '$1, ')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s+-\s+/g, ', ')
    .replace(/([\p{L}])-(?=[\p{L}])/gu, '$1 ')
    .replace(/[,;]{2,}/g, ',')
    .replace(/\s*,\s*\./g, '.')
    .replace(/\.\s*,/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  // Quitar frases idénticas repetidas seguidas (ej. "Comentá pausa. Comentá pausa y guardá este reel")
  s = s.replace(/\b(coment[aá]\s+\p{L}{2,20})\b[.,;\s]+(?:y\s+(?:otra\s+vez\s+)?)?\1\b/giu, '$1');
  const clauses = s.split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
  const out = [];
  for (const c of clauses) {
    const norm = c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const prevNorm = out.length ? out[out.length - 1].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() : '';
    if (norm && prevNorm && (norm === prevNorm || prevNorm.includes(norm))) continue;
    out.push(c);
  }
  return out.join(' ').replace(/\s*,\s*$/g, '').trim();
}

// El "tono" que se elige en la Fábrica ajusta la velocidad (mantiene ritmo ágil para reels)
function styleRate(style = '') {
  const s = String(style).toLowerCase();
  if (!s.trim()) return 4;
  if (/energ|entusias|vendedor|urgent|alegr|hype|[aá]gil|din[aá]m/.test(s)) return 6;
  if (/calm|suave|relaj|reflex|intim|susurr/.test(s)) return -4;
  return 4;
}
const addPct = (base, extra) => { const n = (parseInt(base, 10) || 0) + extra; return `${n >= 0 ? '+' : ''}${n}%`; };

/**
 * Genera la voz gratis con Microsoft Edge.
 * @returns {Promise<{audioBase64:string, mimeType:string, durationSeconds:number, provider:string, voiceUsed:string}>}
 */
export async function generateFreeVoice({ text, voice = 'Kore', style = '' } = {}) {
  const clean = sanitizeForSpeech(text);
  if (!clean) throw new Error('Falta el texto de la voz.');
  if (clean.length > 3000) throw new Error('El texto es demasiado largo para una sola voz (máximo 3000 caracteres).');
  const m = VOICE_MAP[voice] || { voice: MALE_HINT.test(voice) ? MALE_FALLBACK : FEMALE_FALLBACK, pitch: '+0Hz', rate: '+20%' };

  const { MsEdgeTTS, OUTPUT_FORMAT } = await loadEdge();
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(m.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, { wordBoundaryEnabled: true });
    const { audioStream, metadataStream } = tts.toStream(xmlSafe(clean), { pitch: m.pitch, rate: addPct(m.rate, styleRate(style)) });
    const chunks = [];
    const wordTimings = [];
    if (metadataStream) {
      metadataStream.on('data', c => {
        try {
          const parsed = JSON.parse(Buffer.isBuffer(c) ? c.toString('utf8') : String(c));
          const list = Array.isArray(parsed?.Metadata) ? parsed.Metadata : (Array.isArray(parsed) ? parsed : [parsed]);
          for (const entry of list) {
            if (entry?.Type !== 'WordBoundary' || !entry?.Data) continue;
            const txt = String(entry.Data.text?.Text || '').trim();
            const off = Number(entry.Data.Offset);
            const dur = Number(entry.Data.Duration);
            if (txt && Number.isFinite(off) && Number.isFinite(dur)) {
              wordTimings.push({
                text: txt,
                start: Math.round((off / 1e7) * 1000) / 1000,
                end: Math.round(((off + dur) / 1e7) * 1000) / 1000
              });
            }
          }
        } catch {}
      });
      metadataStream.on('error', () => {});
    }
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('La voz de respaldo tardó demasiado.')), 60_000);
      audioStream.on('data', c => chunks.push(c));
      audioStream.on('end', () => { clearTimeout(timer); resolve(); });
      audioStream.on('close', () => { clearTimeout(timer); resolve(); });
      audioStream.on('error', e => { clearTimeout(timer); reject(e); });
    });
    const buf = Buffer.concat(chunks);
    if (buf.length < 1000) throw new Error('La voz de respaldo llegó vacía.');
    return {
      audioBase64: buf.toString('base64'),
      mimeType: 'audio/mpeg',
      durationSeconds: Math.round((buf.length * 8 / 48000) * 10) / 10, // MP3 a 48 kbps
      provider: 'microsoft-edge',
      voiceUsed: m.voice,
      wordTimings
    };
  } finally {
    try { tts.close(); } catch { /* ya cerrado */ }
  }
}

/**
 * VoxStudio a veces devuelve un LINK a su propio servidor (puerto 3000). El navegador no puede bajarlo
 * desde la Fábrica (otro origen → "Failed to fetch"), así que el puente lo baja y lo manda ya en base64.
 */
async function inlineVoxAudio(data, voxPort) {
  const out = { ...data, provider: data.provider || 'gemini' };
  const looksLikeUrl = v => /^(https?:|data:|\/[A-Za-z0-9_-]+\/)/.test(String(v || '')) && !/^\/\//.test(String(v || ''));
  if (out.audioBase64 || (out.audio && !looksLikeUrl(out.audio))) return out; // ya es audio (base64 de MP3 puede empezar con "//")
  const raw = out.audioUrl || out.mp3Url || out.wavUrl || out.mp4Url || out.audio || '';
  if (!raw || /^data:/.test(raw)) return out;
  let url = raw;
  if (raw.startsWith('/')) url = `http://127.0.0.1:${voxPort}${raw}`;
  else if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(raw)) url = raw.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/, `http://127.0.0.1:${voxPort}`);
  else return out; // link público (por ejemplo Cloudinary): el navegador lo baja solo
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`No se pudo bajar el audio de VoxStudio (${r.status}).`);
  const buf = Buffer.from(await r.arrayBuffer());
  delete out.audioUrl; delete out.mp3Url; delete out.wavUrl; delete out.mp4Url; delete out.audio;
  return { ...out, audioBase64: buf.toString('base64'), mimeType: r.headers.get('content-type')?.split(';')[0] || 'audio/wav' };
}

/**
 * Pide la voz a VoxStudio (Gemini) y, si no hay cuota / está saturado / no está abierto, usa la voz gratis.
 * @param {{ text, voice, style }} input
 * @param {number|null} voxPort puerto de VoxStudio (null si no está corriendo)
 * @param {{ forceFree?: boolean }} opts
 */
export async function generateVoiceWithFallback(input, voxPort, { forceFree = false } = {}) {
  const cooling = geminiCoolingDown();
  let geminiError = null;
  if (voxPort && !forceFree && !cooling) {
    try {
      const r = await fetch(`http://127.0.0.1:${voxPort}/api/tts/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'single', text: input.text || '', voice: input.voice || 'Kore', style: input.style || undefined }),
        signal: AbortSignal.timeout(60_000)
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok) return { status: 200, data: await inlineVoxAudio(data, voxPort) };
      geminiError = { status: r.status, message: data.error || `VoxStudio respondió ${r.status}` };
      if (!isQuotaError(r.status, geminiError.message) && r.status < 500) return { status: r.status, data: { error: geminiError.message } };
      if (isQuotaError(r.status, geminiError.message)) markGeminiExhausted(geminiError.message);
    } catch (err) {
      geminiError = { status: 502, message: err.name === 'TimeoutError' ? 'VoxStudio tardó demasiado en responder.' : (err.message || 'Falló la conexión con VoxStudio.') };
    }
  }
  let lastFreeErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const free = await generateFreeVoice(input);
      const why = forceFree ? 'elegiste la voz gratis'
        : cooling ? 'Gemini está sin cuota por un rato'
        : !voxPort ? 'VoxStudio no está abierto'
        : 'Gemini no pudo (sin cuota o saturado)';
      return { status: 200, data: { ...free, fallback: !forceFree, note: `Voz de respaldo de Microsoft (${why}).` } };
    } catch (err) {
      lastFreeErr = err;
      if (attempt === 0) await new Promise(r => setTimeout(r, 600));
    }
  }
  const msg = geminiError ? `${geminiError.message} · Y la voz de respaldo tampoco respondió: ${lastFreeErr?.message}` : `La voz gratis no respondió: ${lastFreeErr?.message}`;
  return { status: geminiError?.status && geminiError.status >= 400 ? geminiError.status : 502, data: { error: msg } };
}
