/**
 * default-avatar.mjs — Avatar predeterminado automático y detección de logos/imágenes sin persona.
 *
 * Previene el error de Gemini ("La imagen adjunta es un logotipo gráfico y no muestra a ninguna
 * persona...") cuando un cliente no tiene foto personal real cargada o su foto de perfil de
 * Instagram es un logo.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { generateCloudflareImage } from './cloudflare-image-studio.mjs';
import { isReplacementAvatarUrl } from './avatar-looks.mjs';
import { geminiTextModels, isRetiredModelError, markModelRetired, shouldTryNextModel } from './gemini-models.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_AVATARS_DIR = path.join(__dirname, 'media', 'generated', 'default-avatars');
export const DEFAULT_AVATAR_FALLBACK_DIR = path.join(__dirname, 'media', 'generated', 'default-avatars', 'fallback-bank');

function findBundledFallbackAvatar(seed = '', fallbackDir = DEFAULT_AVATAR_FALLBACK_DIR) {
  try {
    if (!fs.existsSync(fallbackDir)) return null;
    const files = fs.readdirSync(fallbackDir)
      .filter(f => /\.(jpe?g|png|webp)$/i.test(f))
      .sort();
    if (!files.length) return null;
    const chosen = files[stableHashIndex(seed, files.length)];
    const fullPath = path.join(fallbackDir, chosen);
    const buffer = fs.readFileSync(fullPath);
    if (!buffer.length) return null;
    const ext = path.extname(chosen).toLowerCase().replace('.', '') || 'jpg';
    return { buffer, ext: ext === 'jpeg' ? 'jpg' : ext, filename: chosen, fullPath };
  } catch {
    return null;
  }
}

const NICHE_PRESENTER_SETTINGS = {
  bienestar: 'bright airy modern living room with soft morning sunlight, warm neutral linen textures and subtle green plants out of focus',
  comunidad: 'warm inviting modern studio cafe corner with soft natural daylight, neutral tones and gentle bokeh plants in the background',
  estetica: 'clean minimalist luxury wellness studio, soft cream walls, warm natural daylight, gentle out-of-focus background',
  fitness: 'bright clean modern studio interior with natural light, minimalist uncluttered background, soft bokeh',
  finanzas: 'calm sunlit minimalist home office, warm wood accents, soft natural daylight, uncluttered blurred background',
  trading: 'sleek modern minimalist office with soft balanced rim lighting, clean neutral dark-charcoal blurred background',
  marketing: 'bright creative modern workspace, neutral textured wall, soft window daylight, gentle out-of-focus background',
  psicologia: 'serene calm room with warm natural window light, soft beige tones, peaceful blurred interior background',
  gastronomia: 'bright modern sunlit kitchen studio, warm natural tones, soft out-of-focus countertop background',
  default: 'bright modern minimalist interior with soft natural window daylight, clean uncluttered neutral background with gentle bokeh'
};

const PRESENTER_ARCHETYPES = [
  { key: 'woman_warm_30s', desc: 'friendly approachable Latin American woman around 32 years old with warm natural smile, light natural makeup, medium brown shoulder-length hair, wearing a clean plain cream crewneck t-shirt' },
  { key: 'man_warm_30s', desc: 'friendly approachable Latin American man around 33 years old with warm natural expression, neat short dark hair, clean-shaven or very light trimmed stubble, wearing a clean plain soft beige crewneck t-shirt' },
  { key: 'woman_calm_28', desc: 'natural relatable Latin American woman around 28 years old with soft confident smile, natural dark wavy hair tied softly or loose, wearing a clean plain off-white cotton crewneck top' },
  { key: 'man_calm_38', desc: 'trustworthy calm Latin American man around 38 years old with relaxed friendly smile, neatly styled short hair, wearing a clean plain light gray minimalist crewneck t-shirt' },
  { key: 'woman_confident_40', desc: 'approachable confident Latin American woman around 40 years old with warm gentle smile, neat dark brown hair, minimal subtle jewelry, wearing a clean plain sand-colored linen shirt' },
  { key: 'man_fresh_29', desc: 'approachable energetic Latin American man around 29 years old with friendly natural smile, short dark hair, clean-shaven, wearing a clean plain white cotton crewneck t-shirt' }
];

function stableHashIndex(seed, length) {
  const s = String(seed || 'default-client');
  const h = crypto.createHash('sha256').update(s).digest();
  return h.readUInt32BE(0) % Math.max(1, length);
}

function safeClientSlug(clientId) {
  return String(clientId || 'cliente').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'cliente';
}

function inferSettingForNiche(niche = '', businessName = '') {
  const hay = `${niche || ''} ${businessName || ''}`.toLowerCase();
  if (/comunidad|vida|inspiraci|bienestar|wellness|salud|mindful|h[aá]bito|lifestyle/.test(hay)) return NICHE_PRESENTER_SETTINGS.bienestar;
  if (/est[eé]tica|skincare|piel|belleza|spa|cosmet/.test(hay)) return NICHE_PRESENTER_SETTINGS.estetica;
  if (/fit|gym|entren|deporte|nutrici/.test(hay)) return NICHE_PRESENTER_SETTINGS.fitness;
  if (/trading|crypto|bolsa|inversi/.test(hay)) return NICHE_PRESENTER_SETTINGS.trading;
  if (/finanza|contab|impuesto|asesor|negocio|b2b/.test(hay)) return NICHE_PRESENTER_SETTINGS.finanzas;
  if (/psico|terapia|coach|emocional/.test(hay)) return NICHE_PRESENTER_SETTINGS.psicologia;
  if (/gastro|comida|restauran|caf[eé]|panader|pasteler|cocina/.test(hay)) return NICHE_PRESENTER_SETTINGS.gastronomia;
  if (/market|agencia|redes|contenido|dise[nñ]o|marca/.test(hay)) return NICHE_PRESENTER_SETTINGS.marketing;
  return NICHE_PRESENTER_SETTINGS.default;
}

/**
 * Construye un prompt fotorrealista para generar un avatar presentador natural y único por cliente.
 * Sin texto, sin logos, mirando a cámara, encuadre vertical listo para Gemini.
 */
export function buildDefaultAvatarPrompt({ businessName = '', niche = '', clientId = '' } = {}) {
  const arch = PRESENTER_ARCHETYPES[stableHashIndex(`${clientId}|${businessName}`, PRESENTER_ARCHETYPES.length)];
  const setting = inferSettingForNiche(niche, businessName);
  return [
    `Photorealistic vertical smartphone portrait photo of a single real-looking person: ${arch.desc}.`,
    'Medium close-up chest-up framing, centered facing directly at the camera at eye level, comfortable headroom above the head, natural posture.',
    `Background: ${setting}.`,
    'Authentic natural skin texture, soft daylight on the face, candid genuine warm look, sharp focus on the eyes.',
    'Plain solid unbranded clothing with zero logos, zero text, zero graphics, zero watermarks, zero overlays, no borders.'
  ].join(' ');
}

function guessMimeType(buf, url = '') {
  if (Buffer.isBuffer(buf) && buf.length >= 12) {
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45) return 'image/webp';
  }
  const u = String(url || '').toLowerCase();
  if (u.includes('.png')) return 'image/png';
  if (u.includes('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function parseJsonObject(text = '') {
  const raw = String(text || '').trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(raw); } catch {}
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

async function localCopyOfCloudPhoto(url) {
  if (!/res\.cloudinary\.com/i.test(url)) return null;
  try {
    const { localCopyForCloudUrl } = await import('./cloud-local-copy.mjs');
    const file = localCopyForCloudUrl(url, { kind: 'image' });
    if (!file) return null;
    const buffer = fs.readFileSync(file);
    return buffer.length ? { ok: true, buffer, mimeType: guessMimeType(buffer, file), localFile: file } : null;
  } catch {
    return null;
  }
}

/**
 * Descarga o lee desde disco una referencia de imagen (`data:`, `http(s):`, `/uploads/`, `/agency-uploads/`, `/media/`).
 */
export async function loadImageBufferFromRef(photoUrl = '', {
  clientUploadsDir = '',
  mediaDir = path.join(__dirname, 'media'),
  fetchImpl = fetch,
  timeoutMs = 15_000
} = {}) {
  const ref = String(photoUrl || '').trim();
  if (!ref) return { ok: false, error: 'URL vacía' };

  if (ref.startsWith('data:image/')) {
    const [head, b64 = ''] = ref.split(',');
    const mimeMatch = head.match(/^data:(image\/[a-z0-9.+-]+)/i);
    const buffer = Buffer.from(b64, 'base64');
    if (!buffer.length) return { ok: false, error: 'Data URL inválida' };
    return { ok: true, buffer, mimeType: mimeMatch?.[1] || guessMimeType(buffer) };
  }

  if (/^https?:\/\//i.test(ref)) {
    const res = await fetchImpl(ref, { signal: AbortSignal.timeout(timeoutMs) }).catch(err => ({ ok: false, status: 0, fetchError: err }));
    if (!res.ok) {
      // Cloudinary bloqueado (401 «ACL deny»): si la foto quedó guardada en esta PC, se usa esa copia.
      const local = await localCopyOfCloudPhoto(ref);
      if (local) return local;
      return { ok: false, error: res.fetchError ? res.fetchError.message : `HTTP ${res.status}` };
    }
    const ctype = String(res.headers?.get?.('content-type') || '').toLowerCase();
    if (ctype && !ctype.startsWith('image/')) return { ok: false, error: `Tipo inválido (${ctype})` };
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length) return { ok: false, error: 'Imagen vacía' };
    if (buffer.length > 15 * 1024 * 1024) return { ok: false, error: 'La foto excede 15 MB' };
    return { ok: true, buffer, mimeType: ctype.split(';')[0] || guessMimeType(buffer, ref) };
  }

  if (ref.startsWith('/uploads/') || ref.startsWith('/agency-uploads/')) {
    if (!clientUploadsDir) return { ok: false, error: 'Falta carpeta de uploads' };
    const rel = decodeURIComponent(ref.replace(/^\/(agency-)?uploads\//, '').split('?')[0]);
    const localSrc = path.resolve(clientUploadsDir, rel);
    if (!localSrc.startsWith(path.resolve(clientUploadsDir) + path.sep)) return { ok: false, error: 'Ruta inválida' };
    if (!fs.existsSync(localSrc)) return { ok: false, error: 'Archivo no encontrado' };
    const buffer = fs.readFileSync(localSrc);
    return { ok: true, buffer, mimeType: guessMimeType(buffer, localSrc) };
  }

  if (ref.startsWith('/media/')) {
    const rel = decodeURIComponent(ref.replace(/^\/media\//, '').split('?')[0]);
    const localSrc = path.resolve(mediaDir, rel);
    if (!localSrc.startsWith(path.resolve(mediaDir) + path.sep)) return { ok: false, error: 'Ruta inválida' };
    if (!fs.existsSync(localSrc)) return { ok: false, error: 'Archivo no encontrado' };
    const buffer = fs.readFileSync(localSrc);
    return { ok: true, buffer, mimeType: guessMimeType(buffer, localSrc) };
  }

  return { ok: false, error: 'Formato de foto no soportado' };
}

/**
 * Revisa con Gemini Vision si la imagen contiene una persona real/fotorrealista apta como avatar
 * (y no un logo, texto, ícono o gráfico). Si no hay clave configurada o falla la red, devuelve checked: false.
 */
export async function classifyReferenceImageHasPerson({
  imageBuffer,
  mimeType = 'image/jpeg',
  env = process.env,
  fetchImpl = fetch,
  timeoutMs = 15_000
} = {}) {
  const apiKey = String(env.GEMINI_DECISION_API_KEY || env.GEMINI_API_KEY || env.GOOGLE_AI_API_KEY || '').trim();
  if (!apiKey || !Buffer.isBuffer(imageBuffer) || !imageBuffer.length) {
    return { checked: false, hasPerson: true, isLogoOrGraphic: false, reason: 'no_api_key_or_buffer' };
  }

  const configuredModel = String(env.GEMINI_DECISION_MODEL || '').trim().replace(/^models\//, '');
  const candidates = [...new Set([configuredModel, ...geminiTextModels(env)].filter(Boolean))].slice(0, 3);
  const prompt = [
    'Analizá esta imagen de perfil.',
    'Respondé SOLO un JSON válido sin texto extra con exactamente estas claves:',
    '{"hasPerson": boolean, "isLogoOrGraphic": boolean, "reason": "frase corta en español"}',
    'Reglas:',
    '- hasPerson es true SOLO si se ve claramente una persona (rostro humano real o retrato fotorrealista) apta para animar como presentador hablando a cámara.',
    '- isLogoOrGraphic es true si es un logotipo, isotipo, dibujo plano, ícono, texto, sello, banner, mascota o gráfico comercial.'
  ].join('\n');

  const bodyPayload = {
    contents: [{
      role: 'user',
      parts: [
        { inline_data: { mime_type: mimeType || 'image/jpeg', data: imageBuffer.toString('base64') } },
        { text: prompt }
      ]
    }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 160,
      responseMimeType: 'application/json'
    }
  };

  for (const model of candidates) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (isRetiredModelError(res.status, errText)) markModelRetired(model);
        if (shouldTryNextModel(res.status, errText)) continue;
        break;
      }
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map(p => p?.text || '').join('') || '';
      const parsed = parseJsonObject(text);
      if (parsed && typeof parsed.hasPerson === 'boolean') {
        return {
          checked: true,
          hasPerson: Boolean(parsed.hasPerson) && !Boolean(parsed.isLogoOrGraphic),
          isLogoOrGraphic: Boolean(parsed.isLogoOrGraphic),
          reason: String(parsed.reason || '').slice(0, 140),
          model
        };
      }
    } catch {
      continue;
    }
  }

  return { checked: false, hasPerson: true, isLogoOrGraphic: false, reason: 'vision_unavailable' };
}

/**
 * Genera y guarda un avatar presentador predeterminado para un cliente.
 */
export async function generateAndSaveDefaultAvatar({
  client,
  outDir = DEFAULT_AVATARS_DIR,
  fallbackDir = DEFAULT_AVATAR_FALLBACK_DIR,
  generateImageFn = generateCloudflareImage,
  uploadFn = null,
  env = process.env,
  fetchImpl = fetch
} = {}) {
  const clientId = String(client?.id || 'cliente');
  const businessName = String(client?.businessName || client?.name || '');
  const niche = String(client?.avatarConfig?.niche || client?.niche || '');
  const prompt = buildDefaultAvatarPrompt({ businessName, niche, clientId });

  let gen = null;
  try {
    gen = await generateImageFn({
      prompt,
      niche: 'default',
      format: 'carousel',
      model: 'phoenix-1.0',
      style: 'authentic photorealistic human portrait, realistic skin, natural lighting, no illustration, no cartoon, no text',
      clientId,
      purpose: 'default_avatar',
      saveToDisk: true,
      uploadToR2: true,
      env,
      fetchImpl
    });
  } catch (err) {
    gen = { ok: false, error: err?.message || 'Error al generar avatar' };
  }

  let imgBuffer = gen?.ok && gen?.buffer?.length ? gen.buffer : null;
  let ext = gen?.item?.filename?.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
  let modelUsed = gen?.item?.model || 'cloudflare';
  let r2Url = String(gen?.item?.r2Stored && gen?.item?.url ? gen.item.url : '').trim();

  // Respaldo garantizado: si Cloudflare está en 429 o sin cupo, usamos un presentador base del banco local.
  if (!imgBuffer) {
    const fb = findBundledFallbackAvatar(`${clientId}|${businessName}`, fallbackDir);
    if (fb) {
      imgBuffer = fb.buffer;
      ext = fb.ext;
      modelUsed = `fallback-bank:${fb.filename}`;
      r2Url = '';
    }
  }

  if (!imgBuffer) {
    return { ok: false, error: gen?.error || 'No se pudo generar el avatar predeterminado.' };
  }

  const safeSlug = safeClientSlug(clientId);
  const filename = `default-avatar-${safeSlug}.${ext}`;
  fs.mkdirSync(outDir, { recursive: true });
  const localPath = path.join(outDir, filename);
  fs.writeFileSync(localPath, imgBuffer);
  const localUrl = `/media/generated/default-avatars/${filename}`;

  let photoUrl = r2Url;
  if (!photoUrl && typeof uploadFn === 'function') {
    try {
      const mime = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : 'image/jpeg');
      const up = await uploadFn(`data:${mime};base64,${imgBuffer.toString('base64')}`, filename, 'image');
      if (up?.url) photoUrl = up.url;
    } catch {}
  }
  if (!photoUrl) photoUrl = localUrl;

  return {
    ok: true,
    photoUrl,
    localUrl,
    localPath,
    buffer: imgBuffer,
    model: modelUsed,
    prompt,
    isDefaultAvatar: true,
    generatedAt: new Date().toISOString()
  };
}

/**
 * Devuelve la foto REAL del cliente para enviar a Gemini: la pedida (look), la del Avatar o, si no cargó ninguna,
 * su foto de perfil cuando se confirma que muestra a una persona. Nunca inventa ni elige otra persona:
 * si no hay foto real que se pueda leer, devuelve { ok: false } y el video no se hace.
 */
export async function ensureClientAvatarPhoto({
  client,
  explicitPhotoUrl = '',
  clientUploadsDir = '',
  mediaDir = path.join(__dirname, 'media'),
  classifyFn = classifyReferenceImageHasPerson,
  loadImageFn = loadImageBufferFromRef,
  env = process.env,
  fetchImpl = fetch
} = {}) {
  // Regla del dueño (31-dic): NUNCA se pone una persona de reemplazo ni se cambia la foto del cliente sin que la pida.
  // Si no hay una foto real del cliente que se pueda leer, el video de avatar no se hace y se avisa.
  if (!client) return { ok: false, error: 'Cliente no encontrado' };
  client.avatarConfig = client.avatarConfig || {};
  const cfg = client.avatarConfig;

  const explicit = String(explicitPhotoUrl || '').trim();
  const configured = String(cfg.photoUrl || '').trim();
  const profilePic = String(client.profilePicUrl || '').trim();
  const isReplacement = url => isReplacementAvatarUrl(url, cfg.replacementPhotoUrls);
  const noPhoto = 'El cliente no tiene una foto suya cargada en el Avatar: no se hace el video. Subí su foto (📷) y probá de nuevo.';
  let clientChanged = false;

  async function checkPhoto(url, cacheKey) {
    if (isReplacement(url)) return { ok: false, error: 'Esa foto es un avatar de reemplazo, no del cliente: no se usa. Subí su foto real.' };
    const cached = cfg[cacheKey];
    if (cached?.url === url && cached?.checked) {
      return cached.hasPerson ? { ok: true } : { ok: false, error: 'La foto del Avatar no muestra a una persona (parece un logo). Subí una foto real del cliente.' };
    }
    const loaded = await loadImageFn(url, { clientUploadsDir, mediaDir, fetchImpl }).catch(err => ({ ok: false, error: err.message }));
    if (!loaded?.ok) return { ok: false, unreadable: true, error: `No se pudo abrir la foto del Avatar (${loaded?.error || 'sin respuesta'}). No se hace el video hasta que la foto vuelva a cargar o subas otra.` };
    const verdict = await classifyFn({ imageBuffer: loaded.buffer, mimeType: loaded.mimeType, env, fetchImpl });
    if (verdict.checked) {
      cfg[cacheKey] = { url, ...verdict, checkedAt: new Date().toISOString() };
      clientChanged = true;
    }
    if (!verdict.checked || verdict.hasPerson) return { ok: true, check: verdict };
    return { ok: false, error: 'La foto del Avatar no muestra a una persona (parece un logo). Subí una foto real del cliente.' };
  }

  // 1) Foto pedida para este video (por ejemplo, la de un look). Si no sirve, se frena: no se cambia por otra.
  if (explicit) {
    const r = await checkPhoto(explicit, 'photoCheck');
    return r.ok
      ? { ok: true, photoUrl: explicit, isDefaultAvatar: false, generated: false, clientChanged, check: r.check }
      : { ok: false, error: r.error, clientChanged };
  }

  // 2) Foto del Avatar que cargó el cliente. Si no se puede abrir, se frena (no es lo mismo que no tener foto).
  if (configured) {
    const r = await checkPhoto(configured, 'photoCheck');
    return r.ok
      ? { ok: true, photoUrl: configured, isDefaultAvatar: false, generated: false, clientChanged, check: r.check }
      : { ok: false, error: r.error, clientChanged };
  }

  // 3) Sin foto en el Avatar: solo su propia foto de perfil, y solo si se confirma que muestra a una persona.
  if (profilePic) {
    const r = await checkPhoto(profilePic, 'profilePicCheck');
    if (r.ok && r.check?.checked) {
      return { ok: true, photoUrl: profilePic, isDefaultAvatar: false, generated: false, clientChanged, check: r.check };
    }
  }

  // 4) Sin foto real → no se hace.
  return { ok: false, error: noPhoto, clientChanged };
}
