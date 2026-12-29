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
    const res = await fetchImpl(ref, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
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
 * Garantiza que un cliente tenga siempre una imagen de persona válida antes de enviar a Gemini.
 * - Si tiene foto personal (`avatarConfig.photoUrl`) y es persona (o es un avatar predeterminado ya creado), la usa.
 * - Si NO tiene foto personal, revisa `profilePicUrl`: si es una persona real, la usa;
 *   si es un logo/gráfico o no existe, genera y guarda un avatar predeterminado automático.
 */
export async function ensureClientAvatarPhoto({
  client,
  explicitPhotoUrl = '',
  forceRegenerate = false,
  allowGenerate = true,
  clientUploadsDir = '',
  mediaDir = path.join(__dirname, 'media'),
  generateImageFn = generateCloudflareImage,
  classifyFn = classifyReferenceImageHasPerson,
  loadImageFn = loadImageBufferFromRef,
  uploadFn = null,
  env = process.env,
  fetchImpl = fetch
} = {}) {
  if (!client) return { ok: false, error: 'Cliente no encontrado' };
  client.avatarConfig = client.avatarConfig || {};
  const cfg = client.avatarConfig;

  const explicit = String(explicitPhotoUrl || '').trim();
  const configured = String(cfg.photoUrl || '').trim();
  const profilePic = String(client.profilePicUrl || '').trim();

  // 1) Si pidieron un look/foto explícita y no es regeneración forzada
  if (!forceRegenerate && explicit) {
    if (cfg.isDefaultAvatar && explicit === configured) {
      return { ok: true, photoUrl: explicit, isDefaultAvatar: true, generated: false, clientChanged: false };
    }
    if (cfg.photoCheck?.url === explicit && cfg.photoCheck?.checked) {
      if (cfg.photoCheck.hasPerson) {
        return { ok: true, photoUrl: explicit, isDefaultAvatar: false, generated: false, clientChanged: false };
      }
      // Si la foto explícita ya estaba marcada como logo, seguimos al respaldo predeterminado.
    } else {
      const loaded = await loadImageFn(explicit, { clientUploadsDir, mediaDir, fetchImpl });
      if (loaded?.ok) {
        const verdict = await classifyFn({ imageBuffer: loaded.buffer, mimeType: loaded.mimeType, env, fetchImpl });
        if (!verdict.checked || verdict.hasPerson) {
          return { ok: true, photoUrl: explicit, isDefaultAvatar: false, generated: false, clientChanged: false, check: verdict };
        }
        // Es un logo/gráfico → continuamos abajo para crear avatar predeterminado
      }
    }
  }

  // 2) Foto configurada en avatarConfig
  let clientChanged = false;
  if (!forceRegenerate && configured) {
    if (cfg.isDefaultAvatar) {
      return { ok: true, photoUrl: configured, isDefaultAvatar: true, generated: false, clientChanged: false };
    }
    if (cfg.photoCheck?.url === configured && cfg.photoCheck?.checked) {
      if (cfg.photoCheck.hasPerson) {
        return { ok: true, photoUrl: configured, isDefaultAvatar: false, generated: false, clientChanged: false };
      }
    } else {
      const loaded = await loadImageFn(configured, { clientUploadsDir, mediaDir, fetchImpl });
      if (loaded?.ok) {
        const verdict = await classifyFn({ imageBuffer: loaded.buffer, mimeType: loaded.mimeType, env, fetchImpl });
        if (verdict.checked) {
          cfg.photoCheck = { url: configured, ...verdict, checkedAt: new Date().toISOString() };
          clientChanged = true;
        }
        if (!verdict.checked || verdict.hasPerson) {
          return { ok: true, photoUrl: configured, isDefaultAvatar: false, generated: false, clientChanged, check: verdict };
        }
      } else if (!allowGenerate) {
        return { ok: false, error: loaded?.error || 'No se pudo leer la foto del avatar.' };
      }
    }
  }

  // 3) Si no tiene avatar personal (o el configurado resultó ser logo), revisamos profilePicUrl antes de generar
  if (!forceRegenerate && profilePic && profilePic !== configured) {
    if (cfg.profilePicCheck?.url === profilePic && cfg.profilePicCheck?.checked) {
      if (cfg.profilePicCheck.hasPerson) {
        return { ok: true, photoUrl: profilePic, isDefaultAvatar: false, generated: false, clientChanged };
      }
    } else {
      const loaded = await loadImageFn(profilePic, { clientUploadsDir, mediaDir, fetchImpl });
      if (loaded?.ok) {
        const verdict = await classifyFn({ imageBuffer: loaded.buffer, mimeType: loaded.mimeType, env, fetchImpl });
        if (verdict.checked) {
          cfg.profilePicCheck = { url: profilePic, ...verdict, checkedAt: new Date().toISOString() };
          clientChanged = true;
        }
        // Solo usamos profilePicUrl si Vision confirmó positivamente que muestra una persona.
        // Si no se pudo verificar o es un logo, preferimos crear un avatar predeterminado seguro.
        if (verdict.checked && verdict.hasPerson) {
          return { ok: true, photoUrl: profilePic, isDefaultAvatar: false, generated: false, clientChanged, check: verdict };
        }
      }
    }
  }

  // 4) No hay persona válida → generamos y guardamos avatar predeterminado
  if (!allowGenerate) {
    return { ok: false, error: 'El cliente no tiene una foto personal válida y la generación automática está desactivada.', clientChanged };
  }

  const created = await generateAndSaveDefaultAvatar({
    client,
    generateImageFn,
    uploadFn,
    env,
    fetchImpl
  });

  if (!created.ok) {
    return { ok: false, error: created.error, clientChanged };
  }

  cfg.photoUrl = created.photoUrl;
  cfg.isDefaultAvatar = true;
  cfg.defaultAvatarGeneratedAt = created.generatedAt;
  cfg.defaultAvatarModel = created.model;
  cfg.photoCheck = {
    url: created.photoUrl,
    checked: true,
    hasPerson: true,
    isLogoOrGraphic: false,
    reason: 'Avatar predeterminado fotorrealista generado automáticamente',
    checkedAt: created.generatedAt
  };
  cfg.updatedAt = created.generatedAt;

  return {
    ok: true,
    photoUrl: created.photoUrl,
    localUrl: created.localUrl,
    localPath: created.localPath,
    isDefaultAvatar: true,
    generated: true,
    clientChanged: true,
    model: created.model
  };
}
