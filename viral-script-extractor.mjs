/**
 * viral-script-extractor.mjs — Extractor de guiones virales para la Fábrica de Reels.
 *
 * 1. searchViralVideos(): busca videos por tema (YouTube/Shorts) o lista los más vistos de un perfil
 *    (YouTube, TikTok, Instagram…) y los ordena por vistas/día, engagement y "outlier" (vistas vs mediana).
 * 2. extractVideoScript(): saca el guion COMPLETO de un video: subtítulos manuales → automáticos →
 *    audio transcrito con Gemini (sirve para TikTok/IG/X sin subtítulos).
 * 3. analyzeAndRewrite(): Gemini analiza por qué es viral (gancho, estructura, retención, CTA) y
 *    reescribe N "guiones virales" con contenido propio (mismo esqueleto, otro contenido).
 *
 * Usa yt-dlp (binario del sistema o YTDLP_PATH) + ffmpeg. Lo usan `fabrica de reels/server.mjs`
 * y el puente `agency-routes.mjs` en /api/agency/admin/fabrica/viral/*.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ffmpegBin } from './video-compat.mjs';
import { geminiTextModels, shouldTryNextModel, isRetiredModelError, markModelRetired } from './gemini-models.mjs';
import { callFreeLlmApi, isTextOnlyGeminiParts } from './llm-router.mjs';

const execFileAsync = promisify(execFile);
const MAX_AUDIO_SECONDS = 20 * 60; // Gemini inline: 20 min de audio a 32 kbps ≈ 5 MB
export const VIRAL_LIST_ID = 'virales';
export const VIRAL_LIST_LABEL = '🔥 Guiones virales';

// Parámetro sp de la búsqueda de YouTube (protobuf en base64): orden por vistas (08 03) + filtros
// (12 …: fecha 08 0N, duración corta <4 min 18 01). Algunas combinaciones vienen vacías: probamos en cascada.
const PERIOD_CODE = { hoy: 2, semana: 3, mes: 4, anio: 5 };
export function youtubeSearchSp({ period = 'todo', shortsOnly = false } = {}) {
  const filter = [];
  if (PERIOD_CODE[period]) filter.push(8, PERIOD_CODE[period]);
  if (shortsOnly) filter.push(24, 1);
  const bytes = [8, 3, ...(filter.length ? [18, filter.length, ...filter] : [])];
  return encodeURIComponent(Buffer.from(bytes).toString('base64'));
}

export function ytDlpBin() {
  const env = process.env.YTDLP_PATH;
  if (env && fs.existsSync(env)) return env;
  const binDir = path.join(os.homedir(), '.local', 'bin');
  for (const name of ['yt-dlp', 'yt-dlp.exe']) {
    const local = path.join(binDir, name);
    if (fs.existsSync(local)) return local;
  }
  return 'yt-dlp';
}

let cachedJsRuntimeArgs = null;
/** Detecta un runtime JS para yt-dlp (evita errores 403 al bajar audio/video de YouTube). */
function jsRuntimeArgs() {
  if (cachedJsRuntimeArgs) return cachedJsRuntimeArgs;
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const findBin = (name) => {
    for (const d of pathDirs) {
      for (const candidate of process.platform === 'win32' ? [`${name}.exe`, name] : [name]) {
        const full = path.join(d, candidate);
        if (fs.existsSync(full)) return full;
      }
    }
    return '';
  };
  const extra = {
    deno: path.join(os.homedir(), '.deno', 'bin', process.platform === 'win32' ? 'deno.exe' : 'deno'),
    bun: path.join(os.homedir(), '.bun', 'bin', process.platform === 'win32' ? 'bun.exe' : 'bun')
  };
  if (findBin('deno')) cachedJsRuntimeArgs = ['--js-runtimes', 'deno'];
  else if (fs.existsSync(extra.deno)) cachedJsRuntimeArgs = ['--js-runtimes', `deno:${extra.deno}`];
  else if (findBin('node')) cachedJsRuntimeArgs = ['--js-runtimes', 'node'];
  else if (process.execPath && /node(?:\.exe)?$/i.test(process.execPath) && fs.existsSync(process.execPath)) {
    cachedJsRuntimeArgs = ['--js-runtimes', `node:${process.execPath}`];
  } else if (findBin('bun')) cachedJsRuntimeArgs = ['--js-runtimes', 'bun'];
  else if (fs.existsSync(extra.bun)) cachedJsRuntimeArgs = ['--js-runtimes', `bun:${extra.bun}`];
  else cachedJsRuntimeArgs = [];
  return cachedJsRuntimeArgs;
}

const YOUTUBE_403_ERROR_RE = /HTTP Error 403|403:\s*Forbidden|unable to download video data/i;
const YOUTUBE_URL_ARG_RE = /youtu\.?be/i;
const YOUTUBE_403_FALLBACK_ARGS = [
  ['--force-ipv4', '--extractor-args', 'youtube:player_client=android,web'],
  ['--force-ipv4', '--extractor-args', 'youtube:player_client=ios,mweb'],
  ['--force-ipv4', '--extractor-args', 'youtube:player_client=tv_embedded,android_vr'],
  ['--force-ipv4', '--remote-components', 'ejs:github', '--extractor-args', 'youtube:player_client=web,tv']
];

export function isYoutube403Error(message = '') {
  return YOUTUBE_403_ERROR_RE.test(String(message || ''));
}

function formatYtDlpError(err) {
  const msg = String(err?.stderr || err?.message || '').split('\n').filter(l => /ERROR/.test(l)).pop() || String(err?.message || '').slice(0, 300);
  const clean = msg.replace(/^.*?ERROR:\s*/, 'yt-dlp: ');
  const wrapped = new Error(clean);
  wrapped.stdout = err?.stdout || '';
  return wrapped;
}

export async function runYtDlp(args, { timeout = 120_000, execFileImpl = execFileAsync } = {}) {
  const baseArgs = ['--no-warnings', '--encoding', 'utf-8', ...jsRuntimeArgs()];
  const bin = ytDlpBin();
  const isYt = Array.isArray(args) && args.some(a => YOUTUBE_URL_ARG_RE.test(String(a || '')));
  const hasCustomExtractorArgs = Array.isArray(args) && args.some(a => a === '--extractor-args');

  const execOnce = async (extraArgs = []) => {
    const { stdout } = await execFileImpl(bin, [...baseArgs, ...extraArgs, ...args], {
      timeout, maxBuffer: 64 * 1024 * 1024
    });
    return stdout;
  };

  let firstErr;
  try {
    return await execOnce();
  } catch (err) {
    if (err?.code === 'ENOENT') throw new Error('Falta yt-dlp. Instalalo: curl -L -o ~/.local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux && chmod +x ~/.local/bin/yt-dlp');
    firstErr = formatYtDlpError(err);
  }

  // Reintento automático ante 403 / "unable to download video data" en YouTube usando clientes alternativos.
  if (isYt && !hasCustomExtractorArgs && isYoutube403Error(firstErr.message)) {
    let lastErr = firstErr;
    for (const fallbackArgs of YOUTUBE_403_FALLBACK_ARGS) {
      try {
        return await execOnce(fallbackArgs);
      } catch (err) {
        const formatted = formatYtDlpError(err);
        // Si el binario viejo no conoce una flag opcional (ej. --remote-components), seguimos al próximo.
        if (/no such option|unrecognized argument/i.test(formatted.message)) continue;
        lastErr = formatted;
        // Si el error dejó de ser 403 (ej. video privado o inexistente), no tiene sentido seguir probando clientes.
        if (!isYoutube403Error(formatted.message)) throw formatted;
      }
    }
    const hint = new Error(`${lastErr.message} (YouTube bloqueó la descarga. Actualizá yt-dlp en esta PC con "yt-dlp -U" y volvé a intentar.)`);
    hint.stdout = lastErr.stdout || '';
    throw hint;
  }

  throw firstErr;
}

/** Acepta solo http(s) públicos: evita que se use yt-dlp para leer archivos locales o redes internas. */
export function validateVideoUrl(raw) {
  const text = String(raw || '').trim();
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) throw Object.assign(new Error('Pegá un enlace válido (YouTube, TikTok, Instagram, X…).'), { status: 400 });
  let u;
  try { u = new URL(match[0]); } catch { throw Object.assign(new Error('Enlace inválido.'), { status: 400 }); }
  if (!/^https?:$/.test(u.protocol)) throw Object.assign(new Error('Solo enlaces http(s).'), { status: 400 });
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  const isPrivateHost = host === 'localhost'
    || host.endsWith('.localhost')
    || host.endsWith('.local')
    || host.endsWith('.internal')
    || host.includes(':')
    || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host);
  if (isPrivateHost) {
    throw Object.assign(new Error('Ese enlace no es público.'), { status: 400 });
  }
  return u.toString();
}

export function detectPlatform(url = '') {
  const h = String(url).toLowerCase();
  if (/youtu\.?be/.test(h)) return 'youtube';
  if (h.includes('tiktok.com')) return 'tiktok';
  if (h.includes('instagram.com')) return 'instagram';
  if (h.includes('facebook.com') || h.includes('fb.watch')) return 'facebook';
  if (h.includes('twitter.com') || h.includes('x.com')) return 'x';
  return 'web';
}

function parseUploadDate(entry) {
  if (Number.isFinite(entry?.timestamp)) return new Date(entry.timestamp * 1000);
  const d = String(entry?.upload_date || '');
  if (/^\d{8}$/.test(d)) return new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T12:00:00Z`);
  return null;
}

function median(nums) {
  const arr = nums.filter(n => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!arr.length) return 0;
  const m = Math.floor(arr.length / 2);
  return arr.length % 2 ? arr[m] : (arr[m - 1] + arr[m]) / 2;
}

/** Normaliza una entrada de yt-dlp y calcula métricas de viralidad. */
export function scoreEntries(entries = [], now = Date.now()) {
  const list = entries.filter(Boolean).map(e => {
    const views = Number(e.view_count) || 0;
    const likes = Number(e.like_count) || 0;
    const comments = Number(e.comment_count) || 0;
    const date = parseUploadDate(e);
    const days = date ? Math.max(1, (now - date.getTime()) / 86_400_000) : null;
    let url = String(e.webpage_url || e.url || '').trim();
    if (url && !/^https?:\/\//i.test(url) && e.id && (e.ie_key === 'Youtube' || e.extractor_key === 'Youtube')) url = `https://www.youtube.com/watch?v=${e.id}`;
    if (!/^https?:\/\//i.test(url)) url = '';
    const thumbRaw = e.thumbnail || (Array.isArray(e.thumbnails) && e.thumbnails.length ? e.thumbnails[e.thumbnails.length - 1].url : '')
      || (e.id && /youtube/i.test(e.ie_key || e.extractor_key || '') ? `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg` : '');
    const thumb = /^https?:\/\//i.test(String(thumbRaw || '')) ? String(thumbRaw) : '';
    return {
      id: String(e.id || url),
      url,
      title: String(e.title || e.description || '').slice(0, 220),
      channel: e.channel || e.uploader || e.uploader_id || '',
      platform: detectPlatform(url),
      duration: Number(e.duration) || null,
      isShort: /\/shorts\//.test(url) || (Number(e.duration) > 0 && Number(e.duration) <= 180),
      views, likes, comments,
      uploadDate: date ? date.toISOString().slice(0, 10) : null,
      viewsPerDay: days ? Math.round(views / days) : null,
      engagement: views && (likes || comments) ? Number(((likes + comments) / views * 100).toFixed(2)) : null,
      thumbnail: thumb
    };
  }).filter(v => v.url);
  const med = median(list.map(v => v.views));
  for (const v of list) {
    v.outlier = med ? Number((v.views / med).toFixed(1)) : null;
    // Puntaje 0-100: vistas absolutas (log), velocidad, engagement y outlier
    const logViews = v.views ? Math.log10(v.views) : 0;           // 1M → 6
    const logVpd = v.viewsPerDay ? Math.log10(v.viewsPerDay) : 0;  // 100k/día → 5
    const eng = Math.min(v.engagement || 0, 15);
    const out = Math.min(v.outlier || 0, 20);
    v.viralScore = Math.round(Math.min(100, logViews * 7 + logVpd * 5 + eng * 1.5 + out * 1.2));
  }
  return list;
}

/**
 * Busca videos virales.
 * @param {{ query?: string, profileUrl?: string, period?: 'hoy'|'semana'|'mes'|'anio'|'todo', shortsOnly?: boolean, limit?: number }} opts
 */
export async function searchViralVideos({ query = '', profileUrl = '', period = 'todo', shortsOnly = true, limit = 15, enrich = true } = {}) {
  const max = Math.min(Math.max(Number(limit) || 15, 3), 40);
  let raw = [];
  let mode;
  if (profileUrl) {
    // Perfil/canal: lista sus videos y detecta los que superan su mediana (outliers = temas virales)
    const parsedUrl = new URL(validateVideoUrl(profileUrl));
    if (detectPlatform(parsedUrl.toString()) === 'youtube' && /^\/(@|channel\/|c\/)/.test(parsedUrl.pathname) && !/\/(shorts|videos|streams)\/?$/.test(parsedUrl.pathname)) {
      parsedUrl.pathname = parsedUrl.pathname.replace(/\/$/, '') + (shortsOnly ? '/shorts' : '/videos');
    }
    const url = parsedUrl.toString();
    const out = await runYtDlp(['--flat-playlist', '-J', '--playlist-end', String(Math.max(max * 3, 30)), '--', url], { timeout: 150_000 });
    const parsed = JSON.parse(out);
    raw = Array.isArray(parsed.entries) ? parsed.entries : (parsed.id && (parsed.webpage_url || parsed.url) ? [parsed] : []);
    mode = 'perfil';
  } else {
    const q = String(query || '').trim().slice(0, 120);
    if (!q) throw Object.assign(new Error('Escribí un tema o pegá el enlace de un perfil.'), { status: 400 });
    // Cascada: (vistas + fecha + corto) → (vistas + fecha) → (vistas + corto) → búsqueda simple
    const attempts = [
      { period, shortsOnly },
      shortsOnly && PERIOD_CODE[period] ? { period: 'todo', shortsOnly: true } : null,
      PERIOD_CODE[period] ? { period, shortsOnly: false } : null
    ].filter(Boolean);
    const seen = new Set();
    for (const a of attempts) {
      const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=${youtubeSearchSp(a)}`;
      const out = await runYtDlp(['--flat-playlist', '-J', '--playlist-end', String(max * 2), '--', url], { timeout: 150_000 }).catch(() => '');
      if (!out) continue;
      let parsedEntries = [];
      try { parsedEntries = JSON.parse(out).entries || []; } catch { continue; }
      for (const e of parsedEntries) {
        if (e?.id && !seen.has(e.id)) { seen.add(e.id); raw.push(e); }
      }
      if (raw.length >= max) break;
    }
    if (raw.length < 3) { // respaldo: búsqueda simple
      const out2 = await runYtDlp(['--flat-playlist', '-J', '--', `ytsearch${max * 2}:${q}`], { timeout: 150_000 }).catch(() => '');
      try {
        for (const e of JSON.parse(out2).entries || []) if (e?.id && !seen.has(e.id)) { seen.add(e.id); raw.push(e); }
      } catch {}
    }
    mode = 'tema';
  }
  let videos = scoreEntries(raw);
  if (shortsOnly) {
    const shorts = videos.filter(v => v.isShort);
    if (shorts.length >= 3) videos = shorts;
  }
  videos.sort((a, b) => (b.viralScore - a.viralScore) || (b.views - a.views));
  videos = videos.slice(0, max);
  // La búsqueda rápida no trae fecha ni likes: completamos los candidatos para medir vistas/día y engagement
  if (enrich && videos.some(v => v.viewsPerDay == null)) {
    const full = await enrichEntries(videos.map(v => v.url)).catch(() => []);
    if (full.length) {
      const byUrl = new Map(scoreEntries(full).map(v => [v.id, v]));
      videos = videos.map(v => byUrl.get(v.id) || v);
      // Recalcular outlier/puntaje con todo el grupo
      const rescored = scoreEntries(videos.map(v => ({ id: v.id, webpage_url: v.url, title: v.title, channel: v.channel, duration: v.duration, view_count: v.views, like_count: v.likes, comment_count: v.comments, upload_date: v.uploadDate ? v.uploadDate.replace(/-/g, '') : '', thumbnail: v.thumbnail })));
      videos = rescored.sort((a, b) => (b.viralScore - a.viralScore) || (b.views - a.views));
    }
  }
  return { mode, count: videos.length, videos };
}

/** Pide los metadatos completos (fecha, likes, comentarios) de varios videos, en 3 tandas paralelas. */
async function enrichEntries(urls = []) {
  const safeUrls = urls.filter(u => /^https?:\/\//i.test(String(u || '')));
  const groups = [[], [], []];
  safeUrls.forEach((u, i) => groups[i % 3].push(u));
  const outs = await Promise.all(groups.filter(g => g.length).map(g =>
    runYtDlp(['-j', '--skip-download', '--no-playlist', '--ignore-errors', '--', ...g], { timeout: 180_000 }).catch(err => String(err.stdout || ''))
  ));
  const list = [];
  for (const out of outs) for (const line of String(out).split('\n')) {
    if (!line.trim().startsWith('{')) continue;
    try { const j = JSON.parse(line); list.push({ ...j, subtitles: undefined, automatic_captions: undefined, formats: undefined }); } catch {}
  }
  return list;
}

// ───────────────────────── Subtítulos ─────────────────────────

function vttTime(ts) {
  const parts = String(ts).trim().replace(',', '.').split(':').map(Number);
  if (parts.some(n => !Number.isFinite(n))) return null;
  return parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
}

/** Convierte VTT (manual o automático de YouTube, que repite líneas "rodantes") en segmentos limpios. */
export function parseVtt(text = '') {
  const blocks = String(text).replace(/\r/g, '').split(/\n\n+/);
  const segs = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    const idx = lines.findIndex(l => l.includes('-->'));
    if (idx < 0) continue;
    const [a, b] = lines[idx].split('-->');
    const start = vttTime(a), end = vttTime(String(b).trim().split(/\s+/)[0]);
    if (start == null) continue;
    const body = lines.slice(idx + 1)
      .map(l => l.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/&lt;/g, '<').trim())
      .filter(Boolean);
    if (!body.length) continue;
    segs.push({ start, end: end ?? start + 2, lines: body });
  }
  // Los automáticos repiten la línea anterior arriba: nos quedamos solo con el texto nuevo
  const out = [];
  let prevLines = [];
  for (const s of segs) {
    const fresh = s.lines.filter(l => !prevLines.includes(l));
    prevLines = s.lines;
    const textLine = fresh.join(' ').replace(/\s+/g, ' ').trim();
    if (!textLine) continue;
    const last = out[out.length - 1];
    if (last && last.text === textLine) { last.end = s.end; continue; }
    if (s.end - s.start < 0.05 && last) { last.text += ' ' + textLine; last.end = Math.max(last.end, s.end); continue; }
    out.push({ start: Number(s.start.toFixed(2)), end: Number(s.end.toFixed(2)), text: textLine });
  }
  return out;
}

/** Agrupa segmentos en frases (cortes por puntuación o pausas) para que el guion se lea bien. */
export function segmentsToSentences(segs = []) {
  const out = [];
  let cur = null;
  for (const s of segs) {
    if (!cur) { cur = { ...s }; continue; }
    const gap = s.start - cur.end;
    if (/[.!?…]$/.test(cur.text) || gap > 1.2 || cur.text.length > 220) { out.push(cur); cur = { ...s }; }
    else { cur.text += ' ' + s.text; cur.end = s.end; }
  }
  if (cur) out.push(cur);
  return out;
}

function pickSubtitleTrack(info, preferLang = 'es') {
  const subs = info.subtitles || {};
  const autos = info.automatic_captions || {};
  const orig = String(info.language || '').toLowerCase();
  const keys = o => Object.keys(o).filter(k => k !== 'live_chat');
  const find = (o, pred) => keys(o).find(pred);
  // 1) Manuales: idioma preferido, original, cualquiera
  let k = find(subs, x => x.toLowerCase().startsWith(preferLang)) || (orig && find(subs, x => x.toLowerCase().startsWith(orig))) || keys(subs)[0];
  if (k) return { lang: k, auto: false };
  // 2) Automáticos del idioma ORIGINAL (el "-orig" es la transcripción real, no una traducción)
  k = find(autos, x => x.endsWith('-orig')) || (orig && find(autos, x => x.toLowerCase() === orig)) || (orig && find(autos, x => x.toLowerCase().startsWith(orig)));
  if (k) return { lang: k, auto: true };
  k = find(autos, x => x.toLowerCase().startsWith(preferLang));
  if (k) return { lang: k, auto: true, translated: true };
  return null;
}

async function downloadSubtitles(url, track, dir) {
  const args = ['--skip-download', '--sub-langs', track.lang, '--sub-format', 'vtt/best', '--convert-subs', 'vtt',
    track.auto ? '--write-auto-subs' : '--write-subs', '-o', path.join(dir, 'sub.%(ext)s'), '--', url];
  await runYtDlp(args, { timeout: 90_000 }).catch(() => runYtDlp(args.filter(a => a !== '--convert-subs' && a !== 'vtt'), { timeout: 90_000 }));
  const file = fs.readdirSync(dir).find(f => f.startsWith('sub') && f.endsWith('.vtt'));
  return file ? fs.readFileSync(path.join(dir, file), 'utf8') : '';
}

// ───────────────────────── Gemini ─────────────────────────

export async function geminiJson({ apiKey, parts, temperature = 0.4, maxOutputTokens = 8192, fetchImpl = fetch, timeoutMs = 180_000, models = geminiTextModels() }) {
  if (fetchImpl === fetch && isTextOnlyGeminiParts(parts)) {
    const pooled = await callFreeLlmApi({
      userPrompt: parts.map((p) => p.text).join('\n\n'),
      profile: 'quality',
      temperature,
      maxTokens: maxOutputTokens,
      json: true,
      timeoutMs: Math.min(timeoutMs, 60_000)
    });
    if (pooled?.json) return { data: pooled.json, model: `freellmapi/${pooled.model}` };
  }
  if (!apiKey) throw new Error('Falta GEMINI_API_KEY (en .env.local) para la IA.');
  // Tope total: si varios modelos están saturados no queremos esperar timeoutMs × N.
  const deadline = Date.now() + timeoutMs * 2;
  const errors = [];
  for (const model of models) {
    const left = deadline - Date.now();
    if (left < 5_000) break;
    let res;
    try {
      res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature, responseMimeType: 'application/json', maxOutputTokens } }),
        signal: AbortSignal.timeout(Math.min(timeoutMs, left))
      });
    } catch (err) { errors.push(`${model}: ${err.name === 'TimeoutError' ? 'tardó demasiado' : err.message}`); continue; }
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = payload?.error?.message || `Gemini respondió ${res.status}`;
      errors.push(`${model}: ${msg.split('.')[0]}`);
      if (isRetiredModelError(res.status, msg)) markModelRetired(model);
      if (shouldTryNextModel(res.status, msg)) continue;
      throw new Error(msg);
    }
    const cand = payload?.candidates?.[0];
    const text = cand?.content?.parts?.filter(p => !p.thought).map(p => p.text || '').join('') || '';
    if (!text) { errors.push(`${model}: respuesta vacía (${cand?.finishReason || payload?.promptFeedback?.blockReason || 'sin motivo'})`); continue; }
    try { return { data: JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, '').trim()), model }; }
    catch { errors.push(`${model}: no devolvió JSON válido${cand?.finishReason === 'MAX_TOKENS' ? ' (se cortó por largo)' : ''}`); }
  }
  throw new Error(errors.length ? `La IA no respondió. ${errors.join(' · ')}` : 'La IA no respondió.');
}

const TRANSCRIBE_PROMPT = `Transcribí COMPLETO y EXACTO todo lo que se dice en este audio, palabra por palabra, en el idioma original (no traduzcas, respetá modismos).
Dividilo en frases naturales en orden. Para cada frase da el segundo en que empieza y termina (decimales).
Si hay música sin voz, ignorala. Si no habla nadie devolvé {"speech": false, "language": "", "segments": []}.
Respondé SOLO JSON: {"speech": true, "language": "es", "segments": [{"start": 0.0, "end": 2.4, "text": "Frase completa."}]}`;

async function transcribeAudioFromUrl(url, dir, { apiKey, fetchImpl }) {
  const raw = path.join(dir, 'audio.src');
  await runYtDlp(['-f', 'ba[filesize<200M]/ba/b[filesize<300M]/b', '--max-filesize', '400M', '-o', raw, '--', url], { timeout: 300_000 });
  const src = fs.readdirSync(dir).map(f => path.join(dir, f)).find(f => path.basename(f).startsWith('audio.src'));
  if (!src) throw new Error('No se pudo bajar el audio del video.');
  const mp3 = path.join(dir, 'audio.mp3');
  await execFileAsync(ffmpegBin(), ['-y', '-i', src, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k', '-t', String(MAX_AUDIO_SECONDS), mp3], { timeout: 180_000 });
  const b64 = fs.readFileSync(mp3).toString('base64');
  const { data, model } = await geminiJson({
    apiKey, fetchImpl, temperature: 0.1, maxOutputTokens: 32768, timeoutMs: 240_000,
    parts: [{ inline_data: { mime_type: 'audio/mp3', data: b64 } }, { text: TRANSCRIBE_PROMPT }]
  });
  const segments = (Array.isArray(data.segments) ? data.segments : [])
    .map(s => ({ start: Number(s.start) || 0, end: Number(s.end) || 0, text: String(s.text || '').replace(/\s+/g, ' ').trim() }))
    .filter(s => s.text);
  return { segments, language: data.language || '', model, speech: data.speech !== false && segments.length > 0 };
}

/**
 * Extrae el guion completo de un video.
 * @returns {Promise<{ video: object, transcript: { source: string, language: string, segments: Array, text: string } }>}
 */
export async function extractVideoScript(rawUrl, { apiKey = '', preferLang = 'es', fetchImpl = fetch } = {}) {
  const url = validateVideoUrl(rawUrl);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viral-'));
  try {
    let info;
    try { info = JSON.parse(await runYtDlp(['-J', '--skip-download', '--no-playlist', '--', url], { timeout: 120_000 })); }
    catch (err) { throw err instanceof SyntaxError ? new Error('No pude leer los datos de ese video.') : err; }
    const [video] = scoreEntries([{ ...info, webpage_url: /^https?:\/\//i.test(info?.webpage_url || '') ? info.webpage_url : url }]);
    if (!video) throw new Error('No pude leer los datos de ese video (¿es público?).');
    video.description = String(info.description || '').slice(0, 3000);
    video.tags = (info.tags || []).slice(0, 25);
    video.language = info.language || '';

    let transcript = null;
    const track = pickSubtitleTrack(info, preferLang);
    if (track) {
      const vtt = await downloadSubtitles(url, track, dir).catch(() => '');
      const segs = segmentsToSentences(parseVtt(vtt));
      if (segs.length) transcript = { source: track.auto ? (track.translated ? 'subtitulos-auto-traducidos' : 'subtitulos-auto') : 'subtitulos', language: track.lang.replace(/-orig$/, ''), segments: segs };
    }
    if (!transcript) {
      if (video.duration && video.duration > MAX_AUDIO_SECONDS) {
        throw Object.assign(new Error(`El video no tiene subtítulos y dura más de ${Math.round(MAX_AUDIO_SECONDS / 60)} min. Probá con uno más corto o con subtítulos.`), { status: 400 });
      }
      const tr = await transcribeAudioFromUrl(url, dir, { apiKey, fetchImpl });
      transcript = { source: 'audio-ia', language: tr.language, segments: tr.segments, model: tr.model, speech: tr.speech };
    }
    transcript.text = transcript.segments.map(s => s.text).join(' ').replace(/\s+/g, ' ').trim();
    transcript.words = transcript.text ? transcript.text.split(' ').length : 0;
    transcript.wordsPerSecond = video.duration && transcript.words ? Number((transcript.words / video.duration).toFixed(2)) : null;
    return { video, transcript };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ───────────────────────── Análisis + reescritura ─────────────────────────

function fmtTime(s) {
  const n = Math.max(0, Math.round(Number(s) || 0));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}

export function buildRewritePrompt({ video = {}, transcript = {}, niche = '', brand = '', tone = '', count = 3, language = 'español rioplatense (voseo)' } = {}) {
  const timed = (transcript.segments || []).slice(0, 400).map(s => `[${fmtTime(s.start)}] ${s.text}`).join('\n').slice(0, 30_000);
  return `Sos guionista experto en contenido viral de formato corto (Reels, TikTok, Shorts).
Te paso el GUION REAL de un video que ya es viral. Tu trabajo:
A) Analizar POR QUÉ funciona (estructura, gancho, retención, emoción, CTA).
B) Reescribir ${count} GUIONES VIRALES NUEVOS que mantengan el mismo esqueleto y el mismo tipo de gancho, pero con contenido 100% propio (no copies frases, ni datos, ni historias del original; nada de plagio).

DATOS DEL VIDEO ORIGINAL
- Título: ${video.title || ''}
- Canal: ${video.channel || ''} · Plataforma: ${video.platform || ''}
- Duración: ${video.duration || '?'} s · Vistas: ${video.views || '?'} · Vistas/día: ${video.viewsPerDay || '?'} · Engagement: ${video.engagement ?? '?'}%
- Descripción: ${(video.description || '').slice(0, 600)}

GUION ORIGINAL CON TIEMPOS
${timed || String(transcript.text || '').slice(0, 30_000) || '(sin voz: analizá título y descripción)'}

ADAPTACIÓN
- Nicho/tema de destino: ${niche || 'el mismo tema del original, con ángulo propio'}
- Marca/cuenta: ${brand || 'cuenta personal'}
- Tono: ${tone || 'cercano, directo, con energía'}
- Idioma de los guiones nuevos: ${language}. Frases cortas, para decir a cámara. El gancho se tiene que entender en 2 segundos.

Respondé SOLO JSON con esta forma exacta:
{
  "analysis": {
    "summary": "de qué trata en 1 frase",
    "topic": "tema viral de fondo",
    "hook": "gancho literal del original (primeros 3 s)",
    "hookType": "pregunta | dato impactante | contradicción | historia | promesa | error común | lista | POV | reto…",
    "structure": [{"part": "Gancho|Contexto|Desarrollo|Giro|Revelación|CTA", "from": "0:00", "to": "0:03", "summary": "qué pasa", "purpose": "para qué sirve"}],
    "retentionTricks": ["técnicas concretas (open loop, cuenta regresiva, cambio de ritmo…)"],
    "emotion": "emoción principal que dispara",
    "whyViral": ["3-5 razones concretas"],
    "cta": "llamado a la acción del original (o 'sin CTA')",
    "pacing": "ritmo (palabras/seg, cortes)",
    "formula": "plantilla reutilizable del guion, ej: [Error común] → [Por qué pasa] → [3 pasos] → [Resultado] → [CTA comentá X]"
  },
  "viralScripts": [{
    "title": "título interno corto",
    "hook": "gancho principal (máx 12 palabras)",
    "hook2": "segundo gancho a los 3-5 s para retener",
    "problem": "problema o contexto",
    "development": "desarrollo / pasos (con saltos de línea si son pasos)",
    "reveal": "revelación o giro final (más larga, que se alcance a leer)",
    "cta": "llamado a la acción (ej: comentá la palabra X)",
    "voiceover": "texto COMPLETO para decir a cámara, de principio a fin, 20-45 s",
    "coverText": "texto de portada (máx 6 palabras)",
    "description": "descripción para la publicación",
    "hashtags": "#uno #dos #tres #cuatro #cinco",
    "duration": 30
  }]
}`;
}

/** Arma ítems compatibles con la biblioteca de guiones (normalizeScriptItem / ReelsIdeaLibrary). */
export function toLibraryItems(viralScripts = [], { video = {}, analysis = {}, niche = '' } = {}) {
  const str = v => (v == null || typeof v === 'object') ? '' : String(v).trim();
  return (Array.isArray(viralScripts) ? viralScripts : []).filter(s => s && str(s.hook)).map(s => {
    const hook = str(s.hook);
    const hook2 = str(s.hook2);
    const problem = str(s.problem);
    const development = str(s.development);
    const reveal = str(s.reveal);
    const cta = str(s.cta);
    const voiceover = str(s.voiceover);
    const dur = Number(s.duration);
    return {
      hook,
      hook2,
      bridge: hook2,
      problem,
      development,
      value: development || problem,
      reveal,
      delivery: reveal,
      solution: reveal,
      application: problem || development,
      cta,
      voiceover,
      coverText: str(s.coverText),
      description: str(s.description),
      hashtags: str(s.hashtags),
      topic: str(niche) || str(analysis.topic),
      badge: '🔥 Viral',
      framework: str(analysis.formula) || str(analysis.hookType),
      source: 'viral',
      strategyVersion: 'ks-hook-puente-entrega-v3',
      estimatedDuration: Number.isFinite(dur) && dur > 0 ? dur : undefined,
      pinnedComment: video.url ? `Inspirado en: ${str(video.url)}` : ''
    };
  });
}

export async function analyzeAndRewrite({ video, transcript, niche = '', brand = '', tone = '', count = 3, language, apiKey = '', fetchImpl = fetch } = {}) {
  // Datos que llegan del navegador: se acotan antes de armar el prompt.
  const clip = (v, max) => (v == null || typeof v === 'object') ? '' : String(v).trim().slice(0, max);
  video = video && typeof video === 'object' ? video : {};
  transcript = transcript && typeof transcript === 'object' ? {
    ...transcript,
    text: clip(transcript.text, 40_000),
    segments: (Array.isArray(transcript.segments) ? transcript.segments : []).filter(s => s && typeof s === 'object')
      .slice(0, 400).map(s => ({ start: Number(s.start) || 0, end: Number(s.end) || 0, text: clip(s.text, 500) }))
  } : null;
  niche = clip(niche, 300); brand = clip(brand, 300); tone = clip(tone, 200);
  language = clip(language, 80) || undefined;
  if (!transcript || (!transcript.text && !transcript.segments.length && !video.title)) throw new Error('Primero extraé el guion del video.');
  const n = Math.min(Math.max(Number(count) || 3, 1), 6);
  const prompt = buildRewritePrompt({ video, transcript, niche, brand, tone, count: n, language });
  const { data, model } = await geminiJson({ apiKey, fetchImpl, temperature: 0.8, maxOutputTokens: 16384, parts: [{ text: prompt }] });
  const analysis = data.analysis && typeof data.analysis === 'object' ? data.analysis : {};
  const viralScripts = (Array.isArray(data.viralScripts) ? data.viralScripts : []).filter(s => s && typeof s.hook !== 'object' && String(s.hook ?? '').trim()).slice(0, n); // mismo filtro que toLibraryItems: tarjeta i = ítem i
  if (!viralScripts.length) throw new Error('La IA no devolvió guiones. Probá de nuevo.');
  return { analysis, viralScripts, items: toLibraryItems(viralScripts, { video, analysis, niche }), model };
}
