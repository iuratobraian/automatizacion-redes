/**
 * cloudflare-image-studio.mjs — Estudio gratuito de generación de imágenes diarias
 * usando Cloudflare Workers AI (cupo diario gratuito de 10.000 Neurons/día por cuenta, sin tarjeta).
 *
 * Funciones integradas:
 *  - Soporte multi-cuenta automático (CLOUDFLARE_ACCOUNT_ID/TOKEN, _2, _3...) para duplicar cupo.
 *  - 3 modelos verificados en vivo: flux-1-schnell, flux-2-klein-4b y phoenix-1.0.
 *  - Subida opcional a Cloudflare R2 (firma AWS SigV4 nativa, sin dependencias externas)
 *    con respaldo automático a disco local (`media/generated/cloudflare/`).
 *  - Tope diario preventivo por cuenta (9.200 / 10.000 Neurons UTC) para mantenerse siempre en $0.
 *  - Reparto inteligente del cupo diario entre clientes (prioriza los que tienen menos días cubiertos).
 *  - Nunca imprime ni expone tokens ni claves.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent'))
  ? ROOT_CANDIDATE
  : (fs.existsSync(path.join(process.cwd(), '.agent')) ? process.cwd() : __dirname);

export const DEFAULT_CLOUDFLARE_USAGE_PATH = path.join(PROJECT_ROOT, '.agent', 'cloudflare-usage.json');
// Siempre dentro de __dirname/media para que coincida con la carpeta pública que sirve el puente.
export const DEFAULT_CLOUDFLARE_OUT_DIR = path.join(__dirname, 'media', 'generated', 'cloudflare');
export const DEFAULT_CLOUDFLARE_INDEX_PATH = path.join(DEFAULT_CLOUDFLARE_OUT_DIR, 'gallery.json');

export const FREE_DAILY_NEURON_LIMIT = 10_000;
export const SAFE_DAILY_NEURON_CAP = 9_200; // margen de seguridad por cuenta para mantenerse siempre en $0

export const CLOUDFLARE_IMAGE_MODELS = {
  'flux-1-schnell': {
    id: '@cf/black-forest-labs/flux-1-schnell',
    label: 'FLUX.1 Schnell (rápido y económico)',
    mode: 'json-base64',
    estimatedNeurons: 55,
    defaultSteps: 4
  },
  'flux-2-klein-4b': {
    id: '@cf/black-forest-labs/flux-2-klein-4b',
    label: 'FLUX.2 Klein 4B (editorial nueva generación)',
    mode: 'multipart-base64',
    estimatedNeurons: 90,
    defaultSteps: 4
  },
  'phoenix-1.0': {
    id: '@cf/leonardo/phoenix-1.0',
    label: 'Leonardo Phoenix 1.0 (fotorrealista)',
    mode: 'json-binary',
    estimatedNeurons: 110,
    defaultSteps: 18
  }
};

export const IMAGE_FORMAT_PRESETS = {
  story: { label: 'Historia vertical (9:16)', width: 576, height: 1024, aspectHint: 'vertical 9:16 framing with clean breathing room for text overlay' },
  carousel: { label: 'Carrusel / Feed (4:5)', width: 768, height: 960, aspectHint: 'portrait 4:5 editorial magazine framing with uncluttered center or lower third for typography' },
  square: { label: 'Cuadrado (1:1)', width: 1024, height: 1024, aspectHint: 'balanced 1:1 square editorial composition' },
  landscape: { label: 'Horizontal (16:9)', width: 1024, height: 576, aspectHint: 'wide 16:9 cinematic framing' }
};

const NICHE_STYLE_HINTS = {
  trading: 'dark charcoal luxury minimalist aesthetic, subtle warm gold rim lighting, crisp financial atmosphere, modern clean studio photography',
  finanzas: 'calm high-trust editorial photography, warm neutral tones, clean minimalist desk or architectural setting, soft natural daylight',
  estetica: 'luxury skincare editorial photography, beige travertine stone, soft morning sunlight, warm creamy palette, airy clean spa mood',
  marketing: 'modern creative studio photography, clean uncluttered workspace, soft directional lighting, refined editorial color palette',
  psicologia: 'serene calm lifestyle photography, warm natural light, minimalist interior, peaceful organic textures, soft muted palette',
  gastronomia: 'editorial food photography, moody directional sunlight, ceramic textures, crisp natural details, inviting atmosphere',
  fitness: 'dramatic athletic editorial photography, clean gym environment, crisp natural shadows, high contrast minimalist look',
  default: 'modern high-end editorial photography, clean uncluttered composition, soft natural lighting, refined neutral palette'
};

const NICHE_BANK_SCENES = {
  trading: [
    'minimalist dark desk with sleek monitor showing clean abstract golden line chart glow',
    'luxury black marble workspace with coffee cup, notebook and warm golden rim light',
    'moody modern glass financial district skyline at twilight from interior window',
    'close-up of dark mechanical watch and leather notebook on matte black desk'
  ],
  finanzas: [
    'clean sunlit wooden desk with architectural notebook, pen and ceramic espresso cup',
    'minimalist modern home office with neutral linen curtains and morning sunlight',
    'calm modern architectural staircase in warm limestone tones',
    'flatlay of minimalist planner, eyeglasses and matte brass pen on cream paper'
  ],
  estetica: [
    'minimalist glass skincare serum bottle on beige travertine stone in morning sunlight',
    'luxury airy spa treatment room with folded linen towels and eucalyptus branch',
    'soft creamy ceramic bowl and organic botanical droplets with warm diffused shadows',
    'close-up of frosted cosmetic jars arranged on warm sandy plaster podium'
  ],
  marketing: [
    'creative minimalist studio desk with laptop, warm ambient lamp and clean shadows',
    'sleek matte black camera lens and notebook on warm concrete table',
    'modern editorial agency lounge with neutral sofa and sunlit architectural wall',
    'clean smartphone resting on minimalist stone coaster with soft golden afternoon light'
  ],
  psicologia: [
    'peaceful sunlit reading nook with warm linen armchair and olive branch',
    'ceramic tea cup on natural wood table next to open blank journal and morning light',
    'soft shadow of palm leaf across warm minimalist beige plaster wall',
    'serene calm lake horizon at dawn with soft muted pastel tones'
  ],
  default: [
    'modern minimalist studio workspace with warm directional daylight and clean lines',
    'calm architectural interior with natural stone textures and soft shadows',
    'minimalist flatlay with ceramic mug, blank notebook and soft linen fabric',
    'warm sunlit window casting soft geometric shadows on neutral wall'
  ]
};

function utcDayKey(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * Lee todas las cuentas de Cloudflare configuradas:
 *   - CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN (cuenta 1)
 *   - CLOUDFLARE_ACCOUNT_ID_2 / CLOUDFLARE_API_TOKEN_2 (cuenta 2, opcional)
 *   - ... hasta _10
 */
export function resolveCloudflareAccounts(env = process.env) {
  const accounts = [];
  const pushIfValid = (id, accountId, apiToken) => {
    const a = String(accountId || '').trim();
    const t = String(apiToken || '').trim();
    if (a && t && !accounts.some(x => x.accountId === a && x.apiToken === t)) {
      accounts.push({ id, accountId: a, apiToken: t });
    }
  };
  pushIfValid('cf_1', env?.CLOUDFLARE_ACCOUNT_ID, env?.CLOUDFLARE_API_TOKEN);
  for (let i = 2; i <= 10; i++) {
    pushIfValid(`cf_${i}`, env?.[`CLOUDFLARE_ACCOUNT_ID_${i}`], env?.[`CLOUDFLARE_API_TOKEN_${i}`]);
  }
  return accounts;
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function pickNicheBucket(niche = '') {
  const n = String(niche || '').toLowerCase();
  if (/trading|forex|crypto|cripto|fondeo|bolsa|nasdaq/.test(n)) return 'trading';
  if (/finanz|dinero|invers|econom|contab/.test(n)) return 'finanzas';
  if (/estet|beauty|skincare|skin|spa|facial|manicur|maquill|peluquer|karenisilva/.test(n)) return 'estetica';
  if (/marketing|agencia|ventas|publicidad|redes|social|branding|ks-disenos/.test(n)) return 'marketing';
  if (/psicol|terap|bienestar|mindful|salud mental/.test(n)) return 'psicologia';
  if (/gastro|comida|restaur|cafe|panad|cocina/.test(n)) return 'gastronomia';
  if (/fit|gym|entren|deport|crossfit/.test(n)) return 'fitness';
  return 'default';
}

export function buildEditorialImagePrompt({ prompt = '', niche = 'general', format = 'carousel', style = '' } = {}) {
  const cleanUserPrompt = String(prompt || '').replace(/\s+/g, ' ').trim().slice(0, 650);
  const preset = IMAGE_FORMAT_PRESETS[format] || IMAGE_FORMAT_PRESETS.carousel;
  const nicheHint = String(style || '').trim() || NICHE_STYLE_HINTS[pickNicheBucket(niche)] || NICHE_STYLE_HINTS.default;
  return [
    cleanUserPrompt,
    nicheHint,
    preset.aspectHint,
    'ultra clean photographic look, no text, no letters, no watermark, no logos, no UI overlays, no distorted hands'
  ].filter(Boolean).join(', ');
}

export function getCloudflareImageStatus({
  env = process.env,
  usagePath = DEFAULT_CLOUDFLARE_USAGE_PATH,
  now = Date.now()
} = {}) {
  const accounts = resolveCloudflareAccounts(env);
  const day = utcDayKey(now);
  const raw = readJsonSafe(usagePath, { byDay: {} });
  const dayEntry = raw?.byDay?.[day] || { neuronsUsed: 0, imagesGenerated: 0, byModel: {}, byAccount: {} };
  const byAccount = dayEntry.byAccount && typeof dayEntry.byAccount === 'object' ? dayEntry.byAccount : {};

  const accountCount = Math.max(0, accounts.length);
  const freeDailyLimit = accountCount * FREE_DAILY_NEURON_LIMIT;
  const safeDailyCap = accountCount * SAFE_DAILY_NEURON_CAP;
  const neuronsUsed = Math.max(0, Number(dayEntry.neuronsUsed) || 0);
  const imagesGenerated = Math.max(0, Number(dayEntry.imagesGenerated) || 0);

  const accountDetails = accounts.map(acc => {
    const used = Math.max(0, Number(byAccount[acc.id]) || (accountCount === 1 ? neuronsUsed : 0));
    return {
      id: acc.id,
      neuronsUsed: used,
      neuronsRemaining: Math.max(0, SAFE_DAILY_NEURON_CAP - used)
    };
  });

  const neuronsRemaining = accountCount > 0
    ? accountDetails.reduce((s, a) => s + a.neuronsRemaining, 0)
    : 0;
  const schnellCost = CLOUDFLARE_IMAGE_MODELS['flux-1-schnell'].estimatedNeurons;

  const r2KeysPresent = Boolean(env?.CLOUDFLARE_R2_ACCESS_KEY_ID && env?.CLOUDFLARE_R2_SECRET_ACCESS_KEY && env?.CLOUDFLARE_R2_ENDPOINT);
  const r2Bucket = String(env?.CLOUDFLARE_R2_BUCKET || '').trim();
  const r2PublicUrl = String(env?.CLOUDFLARE_R2_PUBLIC_URL || '').trim();

  return {
    configured: accountCount > 0,
    accountCount,
    r2Configured: r2KeysPresent,
    r2Ready: Boolean(r2KeysPresent && r2Bucket),
    r2PublicEnabled: Boolean(r2KeysPresent && r2Bucket && r2PublicUrl),
    dayUtc: day,
    freeDailyLimit: accountCount > 0 ? freeDailyLimit : FREE_DAILY_NEURON_LIMIT,
    safeDailyCap: accountCount > 0 ? safeDailyCap : SAFE_DAILY_NEURON_CAP,
    neuronsUsed,
    neuronsRemaining,
    imagesGeneratedToday: imagesGenerated,
    estimatedFastImagesLeft: Math.floor(neuronsRemaining / schnellCost),
    lastGeneratedAt: dayEntry.lastGeneratedAt || null,
    accounts: accountDetails,
    models: Object.entries(CLOUDFLARE_IMAGE_MODELS).map(([key, m]) => ({
      key,
      label: m.label,
      estimatedNeurons: m.estimatedNeurons
    })),
    formats: Object.entries(IMAGE_FORMAT_PRESETS).map(([key, f]) => ({
      key,
      label: f.label,
      width: f.width,
      height: f.height
    }))
  };
}

function recordCloudflareUsage(accountId, modelKey, neurons, { usagePath = DEFAULT_CLOUDFLARE_USAGE_PATH, now = Date.now() } = {}) {
  try {
    const day = utcDayKey(now);
    const raw = readJsonSafe(usagePath, { byDay: {} });
    const byDay = raw?.byDay && typeof raw.byDay === 'object' ? { ...raw.byDay } : {};
    const prev = byDay[day] || { neuronsUsed: 0, imagesGenerated: 0, byModel: {}, byAccount: {} };
    const prevByAcc = prev.byAccount && typeof prev.byAccount === 'object' ? prev.byAccount : {};
    const accUsed = (Number(prevByAcc[accountId]) || (Object.keys(prevByAcc).length === 0 ? Number(prev.neuronsUsed) || 0 : 0)) + neurons;
    byDay[day] = {
      neuronsUsed: (Number(prev.neuronsUsed) || 0) + neurons,
      imagesGenerated: (Number(prev.imagesGenerated) || 0) + 1,
      byModel: { ...(prev.byModel || {}), [modelKey]: ((prev.byModel?.[modelKey]) || 0) + 1 },
      byAccount: { ...prevByAcc, [accountId]: accUsed },
      lastGeneratedAt: new Date(now).toISOString()
    };
    const sortedKeys = Object.keys(byDay).sort();
    while (sortedKeys.length > 30) delete byDay[sortedKeys.shift()];
    writeJsonAtomic(usagePath, { byDay });
  } catch {}
}

export function listCloudflareGallery({
  limit = 40,
  clientId = '',
  niche = '',
  purpose = '',
  indexPath = DEFAULT_CLOUDFLARE_INDEX_PATH
} = {}) {
  const raw = readJsonSafe(indexPath, { items: [] });
  let items = Array.isArray(raw?.items) ? raw.items : [];
  if (clientId) items = items.filter(it => String(it?.clientId || '') === String(clientId));
  if (niche) items = items.filter(it => String(it?.niche || '').toLowerCase() === String(niche).toLowerCase());
  if (purpose) items = items.filter(it => String(it?.purpose || '').toLowerCase() === String(purpose).toLowerCase());
  return items.slice(0, Math.max(1, Math.min(200, Number(limit) || 40)));
}

function appendGalleryItem(item, { indexPath = DEFAULT_CLOUDFLARE_INDEX_PATH } = {}) {
  try {
    const raw = readJsonSafe(indexPath, { items: [] });
    const prev = Array.isArray(raw?.items) ? raw.items : [];
    const next = [item, ...prev].slice(0, 400);
    writeJsonAtomic(indexPath, { items: next });
  } catch {}
}

function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Sube un buffer de imagen a Cloudflare R2 (compatible S3, firma AWS SigV4 nativa).
 * Si falta activar R2 en el panel o definir CLOUDFLARE_R2_BUCKET, devuelve { ok: false } sin lanzar error.
 */
export async function uploadBufferToCloudflareR2({
  buffer,
  objectKey,
  contentType = 'image/jpeg',
  env = process.env,
  fetchImpl = fetch,
  timeoutMs = 20_000
} = {}) {
  const accessKeyId = String(env?.CLOUDFLARE_R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(env?.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '').trim();
  const endpoint = String(env?.CLOUDFLARE_R2_ENDPOINT || '').trim().replace(/\/+$/, '');
  const bucket = String(env?.CLOUDFLARE_R2_BUCKET || '').trim();
  const publicBase = String(env?.CLOUDFLARE_R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');

  if (!accessKeyId || !secretAccessKey || !endpoint || !bucket || !buffer || !objectKey) {
    return { ok: false, reason: 'r2_not_ready' };
  }

  try {
    const cleanKey = String(objectKey).replace(/^\/+/, '');
    const targetUrl = new URL(`${endpoint}/${encodeURIComponent(bucket)}/${cleanKey.split('/').map(encodeURIComponent).join('/')}`);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const region = 'auto';
    const service = 's3';
    const payloadHash = sha256Hex(buffer);

    const canonicalHeaders = [
      `content-type:${contentType}`,
      `host:${targetUrl.host}`,
      `x-amz-content-sha256:${payloadHash}`,
      `x-amz-date:${amzDate}`
    ].join('\n') + '\n';
    const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';
    const canonicalRequest = ['PUT', targetUrl.pathname, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');

    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
    const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, service);
    const kSigning = hmacSha256(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

    const authHeader = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    const res = await fetchImpl(targetUrl.toString(), {
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amzDate,
        Authorization: authHeader
      },
      body: buffer,
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (!res?.ok) return { ok: false, status: res?.status || 0, reason: 'r2_upload_failed' };
    return {
      ok: true,
      objectKey: cleanKey,
      publicUrl: publicBase ? `${publicBase}/${cleanKey}` : ''
    };
  } catch {
    return { ok: false, reason: 'r2_network_error' };
  }
}

async function callSingleCloudflareImageModel({ modelKey, prompt, width, height, account, fetchImpl, timeoutMs }) {
  const spec = CLOUDFLARE_IMAGE_MODELS[modelKey];
  if (!spec) return { ok: false, error: `Modelo desconocido: ${modelKey}` };
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account.accountId)}/ai/run/${spec.id}`;

  let res;
  if (spec.mode === 'multipart-base64') {
    const fd = new FormData();
    fd.append('prompt', prompt);
    fd.append('width', String(width));
    fd.append('height', String(height));
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${account.apiToken}` },
      body: fd,
      signal: AbortSignal.timeout(timeoutMs)
    });
  } else {
    const payload = spec.mode === 'json-binary'
      ? { prompt, num_steps: spec.defaultSteps, width, height }
      : { prompt, steps: spec.defaultSteps };
    res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${account.apiToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs)
    });
  }

  if (!res?.ok) {
    return { ok: false, status: res?.status || 0, error: `Cloudflare respondió ${res?.status || 'error'}` };
  }

  const ct = String(res.headers?.get?.('content-type') || '').toLowerCase();
  let buffer = null;
  let ext = 'jpg';

  if (ct.includes('image/')) {
    buffer = Buffer.from(await res.arrayBuffer());
    ext = ct.includes('png') ? 'png' : 'jpg';
  } else {
    const data = await res.json().catch(() => null);
    const b64 = String(data?.result?.image || '').trim();
    if (!b64) return { ok: false, error: 'Respuesta sin imagen' };
    buffer = Buffer.from(b64.replace(/^data:image\/[a-z+]+;base64,/i, ''), 'base64');
    ext = /^data:image\/png/i.test(b64) ? 'png' : 'jpg';
  }

  if (!buffer || buffer.length < 1_000) {
    return { ok: false, error: 'Imagen vacía o dañada' };
  }

  return { ok: true, buffer, ext, modelKey, modelId: spec.id, estimatedNeurons: spec.estimatedNeurons };
}

/**
 * Genera una imagen con Cloudflare Workers AI rotando entre todas las cuentas configuradas
 * y respetando el tope gratuito diario de cada una.
 */
export async function generateCloudflareImage({
  prompt = '',
  niche = 'general',
  format = 'carousel',
  model = 'auto',
  style = '',
  clientId = '',
  purpose = 'contenido',
  saveToDisk = true,
  uploadToR2 = true,
  env = process.env,
  fetchImpl = fetch,
  usagePath = DEFAULT_CLOUDFLARE_USAGE_PATH,
  outDir = DEFAULT_CLOUDFLARE_OUT_DIR,
  indexPath = DEFAULT_CLOUDFLARE_INDEX_PATH,
  timeoutMs = 35_000
} = {}) {
  const rawPrompt = String(prompt || '').trim();
  if (rawPrompt.length < 4) {
    return { ok: false, status: 400, error: 'Describí la imagen que querés generar (mínimo 4 caracteres).' };
  }

  const accounts = resolveCloudflareAccounts(env);
  if (!accounts.length) {
    return { ok: false, status: 503, error: 'Falta configurar las credenciales de Cloudflare en el entorno privado.' };
  }

  const status = getCloudflareImageStatus({ env, usagePath });
  const preset = IMAGE_FORMAT_PRESETS[format] || IMAGE_FORMAT_PRESETS.carousel;
  const formatKey = IMAGE_FORMAT_PRESETS[format] ? format : 'carousel';

  const modelOrder = model && model !== 'auto' && CLOUDFLARE_IMAGE_MODELS[model]
    ? [model, ...Object.keys(CLOUDFLARE_IMAGE_MODELS).filter(k => k !== model)]
    : ['flux-1-schnell', 'flux-2-klein-4b', 'phoenix-1.0'];

  const enhancedPrompt = buildEditorialImagePrompt({ prompt: rawPrompt, niche, format: formatKey, style });
  let lastError = 'No se pudo generar la imagen.';
  let triedAny = false;

  // Ordenar cuentas por mayor saldo gratuito disponible hoy
  const accMap = new Map(status.accounts.map(a => [a.id, a.neuronsRemaining]));
  const sortedAccounts = [...accounts].sort((a, b) => (accMap.get(b.id) || 0) - (accMap.get(a.id) || 0));

  for (const account of sortedAccounts) {
    const remaining = accMap.get(account.id) || 0;
    const affordableModels = modelOrder.filter(k => CLOUDFLARE_IMAGE_MODELS[k].estimatedNeurons <= remaining);
    if (!affordableModels.length) continue;

    for (const modelKey of affordableModels) {
      triedAny = true;
      try {
        const attempt = await callSingleCloudflareImageModel({
          modelKey,
          prompt: enhancedPrompt,
          width: preset.width,
          height: preset.height,
          account,
          fetchImpl,
          timeoutMs
        });
        if (!attempt.ok) {
          lastError = attempt.error;
          continue;
        }

        recordCloudflareUsage(account.id, modelKey, attempt.estimatedNeurons, { usagePath });

        let filename = '';
        let localUrl = '';
        let filePath = '';
        const idHex = crypto.randomBytes(5).toString('hex');
        const safeClient = String(clientId || 'agencia').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 24) || 'agencia';
        filename = `cf_${safeClient}_${formatKey}_${Date.now()}_${idHex}.${attempt.ext}`;

        if (saveToDisk) {
          fs.mkdirSync(outDir, { recursive: true });
          filePath = path.join(outDir, filename);
          fs.writeFileSync(filePath, attempt.buffer);
          localUrl = `/media/generated/cloudflare/${filename}`;
        }

        let r2Url = '';
        let r2Stored = false;
        if (uploadToR2) {
          const r2Res = await uploadBufferToCloudflareR2({
            buffer: attempt.buffer,
            objectKey: `cloudflare-studio/${safeClient}/${filename}`,
            contentType: attempt.ext === 'png' ? 'image/png' : 'image/jpeg',
            env,
            fetchImpl
          });
          if (r2Res?.ok) {
            r2Stored = true;
            r2Url = r2Res.publicUrl || '';
          }
        }

        const item = {
          id: crypto.randomUUID(),
          filename,
          url: r2Url || localUrl,
          localUrl,
          r2Stored,
          accountId: account.id,
          model: modelKey,
          modelLabel: CLOUDFLARE_IMAGE_MODELS[modelKey].label,
          format: formatKey,
          width: preset.width,
          height: preset.height,
          niche: String(niche || 'general').slice(0, 40),
          clientId: String(clientId || '').slice(0, 60),
          purpose: String(purpose || 'contenido').slice(0, 40),
          prompt: rawPrompt.slice(0, 400),
          bytes: attempt.buffer.length,
          estimatedNeurons: attempt.estimatedNeurons,
          createdAt: new Date().toISOString()
        };

        if (saveToDisk) appendGalleryItem(item, { indexPath });

        return {
          ok: true,
          item,
          filePath,
          buffer: attempt.buffer,
          quota: getCloudflareImageStatus({ env, usagePath })
        };
      } catch (err) {
        lastError = err?.name === 'AbortError' ? 'Tiempo de espera agotado.' : 'Fallo de conexión con Cloudflare.';
      }
    }
  }

  if (!triedAny) {
    return {
      ok: false,
      status: 429,
      error: 'Se alcanzó el tope gratuito diario preventivo de Cloudflare. Se renueva automáticamente a medianoche UTC.',
      quota: status
    };
  }

  return { ok: false, status: 502, error: lastError };
}

/**
 * Calcula el reparto en cadena del cupo diario gratuito entre clientes activos:
 * prioriza los que tienen menos días futuros cubiertos (para que clientes nuevos
 * se pongan al día rápido y los demás sigan adelantando material).
 */
export function planDailyCloudflareBatch(clients = [], {
  env = process.env,
  usagePath = DEFAULT_CLOUDFLARE_USAGE_PATH,
  reserveImages = 25,
  maxPerClientPerRun = 8,
  bankTargetPerClient = 12,
  indexPath = DEFAULT_CLOUDFLARE_INDEX_PATH,
  now = Date.now()
} = {}) {
  const status = getCloudflareImageStatus({ env, usagePath, now });
  const availableBudget = Math.max(0, status.estimatedFastImagesLeft - Math.max(0, Number(reserveImages) || 0));
  const activeClients = (Array.isArray(clients) ? clients : []).filter(c => c && c.id && c.status !== 'archived' && c.status !== 'paused');
  if (!activeClients.length || availableBudget <= 0) {
    return { availableBudget, allocations: [], reserveImages, status };
  }

  const gallery = listCloudflareGallery({ limit: 200, indexPath });
  const bankCounts = new Map();
  for (const it of gallery) {
    if (it?.clientId) bankCounts.set(String(it.clientId), (bankCounts.get(String(it.clientId)) || 0) + 1);
  }

  const ranked = activeClients.map(c => {
    const futurePosts = (Array.isArray(c.posts) ? c.posts : []).filter(p => {
      if (!p || !['scheduled', 'pending_publish', 'pending_approval'].includes(p.status)) return false;
      const t = Date.parse(p.scheduledAt || '');
      return Number.isFinite(t) && t >= now - 3600_000;
    });
    const uniqueDays = new Set(futurePosts.map(p => new Date(Date.parse(p.scheduledAt)).toISOString().slice(0, 10))).size;
    const bankCount = bankCounts.get(String(c.id)) || 0;
    const needsBank = bankCount < bankTargetPerClient;
    return {
      client: c,
      clientId: String(c.id),
      name: c.businessName || c.name || c.igHandle || c.id,
      niche: c.niche || 'general',
      coveredDays: uniqueDays,
      bankCount,
      needsBank,
      score: uniqueDays * 2 + bankCount
    };
  }).sort((a, b) => a.score - b.score);

  const allocations = [];
  let left = availableBudget;
  // Ronda 1: asegurar cupo prioritario a clientes con banco bajo o pocos días cubiertos
  for (const entry of ranked) {
    if (left <= 0) break;
    const want = entry.needsBank
      ? Math.min(maxPerClientPerRun, bankTargetPerClient - entry.bankCount)
      : Math.min(maxPerClientPerRun, 4);
    const count = Math.max(0, Math.min(left, want));
    if (count > 0) {
      allocations.push({
        clientId: entry.clientId,
        name: entry.name,
        niche: entry.niche,
        coveredDays: entry.coveredDays,
        bankCount: entry.bankCount,
        imagesToGenerate: count,
        purpose: entry.needsBank ? 'banco-marca' : 'adelanto-diario'
      });
      left -= count;
    }
  }

  return { availableBudget, remainingAfterPlan: left, reserveImages, allocations, status };
}

/**
 * Genera el banco visual inicial o tanda de adelanto para un cliente.
 */
export async function generateClientImagePack({
  client = {},
  count = 4,
  format = 'carousel',
  purpose = 'banco-marca',
  env = process.env,
  fetchImpl = fetch,
  usagePath = DEFAULT_CLOUDFLARE_USAGE_PATH,
  outDir = DEFAULT_CLOUDFLARE_OUT_DIR,
  indexPath = DEFAULT_CLOUDFLARE_INDEX_PATH
} = {}) {
  const n = Math.max(1, Math.min(16, Number(count) || 4));
  const niche = String(client?.niche || 'general');
  const bucket = pickNicheBucket(niche);
  const scenes = NICHE_BANK_SCENES[bucket] || NICHE_BANK_SCENES.default;
  const created = [];
  const errors = [];

  for (let i = 0; i < n; i++) {
    const baseScene = scenes[i % scenes.length];
    const variantPrompt = i >= scenes.length ? `${baseScene}, alternate camera angle and lighting mood #${i + 1}` : baseScene;
    const out = await generateCloudflareImage({
      prompt: variantPrompt,
      niche,
      format: i % 2 === 0 ? format : (format === 'carousel' ? 'story' : 'carousel'),
      model: 'auto',
      clientId: client?.id || 'agencia',
      purpose,
      env,
      fetchImpl,
      usagePath,
      outDir,
      indexPath
    });
    if (out.ok) {
      created.push(out.item);
    } else {
      errors.push(out.error);
      if (out.status === 429) break;
    }
  }

  return {
    ok: created.length > 0,
    created,
    errors,
    quota: getCloudflareImageStatus({ env, usagePath })
  };
}
