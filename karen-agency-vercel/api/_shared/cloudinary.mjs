import crypto from 'node:crypto';

const DEFAULT_PRIMARY_CLOUD_NAME = 'dpm4bnral';
const DEFAULT_PRIMARY_UPLOAD_PRESET = 'tradeshare_uploads';

const QUOTA_COOLDOWN_MS = 60 * 60 * 1000;
const RATE_COOLDOWN_MS = 5 * 60 * 1000;
const TRANSIENT_COOLDOWN_MS = 2 * 60 * 1000;

const PER_FILE_ERROR_RE = /file size too large|maximum is \d+|unsupported video|invalid image file|corrupt|invalid file|empty file|pixel count|resolution too high|frame rate/i;
const QUOTA_ERROR_RE = /quota|credit|bandwidth|storage|monthly|plan limit|usage limit|out of space|limit.*exceed|exceed.*limit|billing|payment required|account.*disabled|disabled.*account|suspended|cloud_name.*disabled|invalid.*preset|upload preset not found|not authorized|unauthorized|disabled/i;
const RATE_ERROR_RE = /rate.?limit|too many requests|enhance your calm|throttl/i;

// Estado en memoria por cloudName → { until: number, reason: string }
const exhaustedAccounts = new Map();

// Una cuenta puede seguir ACEPTANDO subidas y negarse a SERVIRLAS (Cloudinary responde 401 "ACL deny" al pedir la
// imagen). La subida "sale bien", el relevo nunca salta y las piezas quedan con enlaces muertos. Por eso, si hay
// otra cuenta, se comprueba que lo recién subido se pueda ver; el resultado bueno se recuerda un rato.
const DELIVERY_OK_TTL_MS = 15 * 60 * 1000;
const DELIVERY_BLOCK_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const deliveryOkUntil = new Map();

async function deliveryBlockReason(cloudName, url, fetchImpl) {
  if (Date.now() < (deliveryOkUntil.get(cloudName) || 0)) return '';
  try {
    const res = await fetchImpl(url, { method: 'HEAD' });
    const status = Number(res?.status || 0);
    const cldError = String(res?.headers?.get?.('x-cld-error') || '');
    if ((status === 401 || status === 403) && (!cldError || /deny|disabled|blocked|suspend/i.test(cldError))) {
      return `Cloudinary no deja ver lo subido (${status}${cldError ? `: ${cldError}` : ''})`;
    }
    if (status >= 200 && status < 400) deliveryOkUntil.set(cloudName, Date.now() + DELIVERY_OK_TTL_MS);
  } catch {
    // Sin red para comprobar: no castigamos la cuenta.
  }
  return '';
}

function clean(v) {
  return String(v || '').trim();
}

export function isPerFileCloudinaryError(status, message = '') {
  const msg = String(message || '');
  return (status === 400 || !status) && PER_FILE_ERROR_RE.test(msg);
}

export function isCloudinaryFailoverError(status, message = '') {
  const code = Number(status || 0);
  const msg = String(message || '');
  if (isPerFileCloudinaryError(code, msg)) return false;
  if ([401, 402, 403, 420, 429, 500, 502, 503, 504].includes(code)) return true;
  if (QUOTA_ERROR_RE.test(msg) || RATE_ERROR_RE.test(msg)) return true;
  return false;
}

export function cooldownMsForCloudinaryError(status, message = '') {
  const code = Number(status || 0);
  const msg = String(message || '');
  if (code === 420 || code === 429 || RATE_ERROR_RE.test(msg)) return RATE_COOLDOWN_MS;
  if (code >= 500 && code < 600) return TRANSIENT_COOLDOWN_MS;
  if ([401, 402, 403].includes(code) || QUOTA_ERROR_RE.test(msg)) return QUOTA_COOLDOWN_MS;
  return TRANSIENT_COOLDOWN_MS;
}

export function markCloudinaryAccountExhausted(cloudName, reason = 'quota', ttlMs = QUOTA_COOLDOWN_MS) {
  const key = clean(cloudName);
  if (!key) return;
  exhaustedAccounts.set(key, {
    until: Date.now() + Math.max(1000, Number(ttlMs) || QUOTA_COOLDOWN_MS),
    reason: String(reason || 'quota').slice(0, 180)
  });
}

export function isCloudinaryAccountExhausted(cloudName) {
  const key = clean(cloudName);
  if (!key) return false;
  const entry = exhaustedAccounts.get(key);
  if (!entry) return false;
  if (entry.until <= Date.now()) {
    exhaustedAccounts.delete(key);
    return false;
  }
  return true;
}

export function resetCloudinaryCooldowns() {
  exhaustedAccounts.clear();
  deliveryOkUntil.clear();
}

/** Interruptor general: con CLOUDINARY_DISABLED=1 no se sube nada a Cloudinary (se usa el disco y Google Drive). */
export function isCloudinaryDisabled(env = process.env) {
  return /^(1|true|si|sí|yes)$/i.test(String(env?.CLOUDINARY_DISABLED || '').trim());
}

export function hasPartialBackupConfig(env = process.env) {
  const cloudName = clean(env.CLOUDINARY_BACKUP_CLOUD_NAME || env.CLOUDINARY_CLOUD_NAME_2);
  const hasCreds = Boolean(
    clean(env.CLOUDINARY_BACKUP_API_KEY || env.CLOUDINARY_API_KEY_2) ||
    clean(env.CLOUDINARY_BACKUP_API_SECRET || env.CLOUDINARY_API_SECRET_2) ||
    clean(env.CLOUDINARY_BACKUP_UPLOAD_PRESET || env.CLOUDINARY_UPLOAD_PRESET_2)
  );
  return hasCreds && !cloudName;
}

export function getCloudinaryAccounts(env = process.env) {
  const accounts = [];

  const primary = {
    id: 'primary',
    cloudName: clean(env.CLOUDINARY_CLOUD_NAME) || DEFAULT_PRIMARY_CLOUD_NAME,
    uploadPreset: clean(env.CLOUDINARY_UPLOAD_PRESET) || DEFAULT_PRIMARY_UPLOAD_PRESET,
    apiKey: clean(env.CLOUDINARY_API_KEY),
    apiSecret: clean(env.CLOUDINARY_API_SECRET)
  };
  if (primary.cloudName && (primary.uploadPreset || (primary.apiKey && primary.apiSecret))) {
    accounts.push(primary);
  }

  const backupCloud = clean(env.CLOUDINARY_BACKUP_CLOUD_NAME || env.CLOUDINARY_CLOUD_NAME_2);
  const backupPreset = clean(env.CLOUDINARY_BACKUP_UPLOAD_PRESET || env.CLOUDINARY_UPLOAD_PRESET_2);
  const backupKey = clean(env.CLOUDINARY_BACKUP_API_KEY || env.CLOUDINARY_API_KEY_2);
  const backupSecret = clean(env.CLOUDINARY_BACKUP_API_SECRET || env.CLOUDINARY_API_SECRET_2);

  if (backupCloud && (backupPreset || (backupKey && backupSecret)) && backupCloud !== primary.cloudName) {
    accounts.push({
      id: 'backup',
      cloudName: backupCloud,
      uploadPreset: backupPreset,
      apiKey: backupKey,
      apiSecret: backupSecret
    });
  }

  return accounts;
}

export function getOrderedCloudinaryAccounts(env = process.env, { excludeClouds = [] } = {}) {
  const excluded = new Set((excludeClouds || []).map(clean).filter(Boolean));
  const all = getCloudinaryAccounts(env).filter(a => !excluded.has(a.cloudName));
  const healthy = all.filter(a => !isCloudinaryAccountExhausted(a.cloudName));
  const cooled = all.filter(a => isCloudinaryAccountExhausted(a.cloudName));
  return [...healthy, ...cooled];
}

export function findCloudinaryAccountByCloudName(cloudName, env = process.env) {
  const target = clean(cloudName);
  if (!target) return null;
  return getCloudinaryAccounts(env).find(a => a.cloudName === target) || null;
}

export function hasAnyCloudinaryDestroyCredentials(env = process.env) {
  return getCloudinaryAccounts(env).some(a => Boolean(a.apiKey && a.apiSecret));
}

export function sanitizeCloudinaryFolder(folder = '') {
  const raw = String(folder || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!raw) return '';
  if (raw.includes('..')) return '';
  const safe = raw.replace(/[^a-zA-Z0-9_./-]/g, '').replace(/\/+/g, '/');
  if (!safe) return '';
  if (!/^(karen-studio|clientes)(\/|$)/i.test(safe)) return '';
  return safe.slice(0, 120);
}

export function signCloudinaryParams(params, apiSecret) {
  const secret = clean(apiSecret);
  if (!secret) throw new Error('Falta apiSecret para firmar la subida a Cloudinary.');
  const pairs = Object.entries(params || {})
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`);
  return crypto.createHash('sha1').update(`${pairs.join('&')}${secret}`).digest('hex');
}

export function buildSignedUploadParams(account, { folder = '', timestamp = Math.floor(Date.now() / 1000) } = {}) {
  if (!account?.cloudName || !account?.apiKey || !account?.apiSecret) {
    return null;
  }
  const safeFolder = sanitizeCloudinaryFolder(folder);
  const ts = Math.floor(Number(timestamp) || Date.now() / 1000);
  const signParams = { timestamp: ts };
  if (safeFolder) signParams.folder = safeFolder;
  const signature = signCloudinaryParams(signParams, account.apiSecret);
  return {
    mode: 'signed',
    accountId: account.id,
    cloudName: account.cloudName,
    apiKey: account.apiKey,
    timestamp: ts,
    signature,
    folder: safeFolder
  };
}

export function getPublicCloudinaryConfig(env = process.env, { excludeClouds = [] } = {}) {
  // Apagado: el navegador no recibe cuentas (las dos cuentas aceptaban subidas y devolvían links muertos, 401) y
  // sube al puente (disco + espejo en Drive) con /api/agency/media/store-raw
  if (isCloudinaryDisabled(env)) {
    return { success: true, disabled: true, cloudName: '', uploadPreset: '', mode: 'none', activeAccount: '', backupConfigured: false, backupPendingCloudName: false, accounts: [] };
  }
  const ordered = getOrderedCloudinaryAccounts(env, { excludeClouds });
  const all = getCloudinaryAccounts(env);
  const active = ordered[0] || all[0] || null;
  const publicAccounts = ordered.map(a => {
    const canSign = Boolean(a.apiKey && a.apiSecret);
    const mode = a.uploadPreset ? 'unsigned' : (canSign ? 'signed' : 'none');
    return {
      id: a.id,
      cloudName: a.cloudName,
      mode,
      ...(a.uploadPreset ? { uploadPreset: a.uploadPreset } : {}),
      needsSignature: mode === 'signed',
      canFallbackSign: canSign,
      exhausted: isCloudinaryAccountExhausted(a.cloudName)
    };
  });
  return {
    success: true,
    cloudName: active?.cloudName || DEFAULT_PRIMARY_CLOUD_NAME,
    uploadPreset: active?.uploadPreset || '',
    mode: active?.uploadPreset ? 'unsigned' : (active?.apiKey && active?.apiSecret ? 'signed' : 'none'),
    activeAccount: active?.id || 'primary',
    backupConfigured: all.some(a => a.id === 'backup'),
    backupPendingCloudName: hasPartialBackupConfig(env),
    accounts: publicAccounts
  };
}

function appendAuthToFormData(fd, account, folder) {
  const safeFolder = sanitizeCloudinaryFolder(folder);
  if (account.uploadPreset) {
    fd.append('upload_preset', account.uploadPreset);
    if (safeFolder) fd.append('folder', safeFolder);
    return { mode: 'unsigned', folder: safeFolder };
  }
  const signed = buildSignedUploadParams(account, { folder: safeFolder });
  if (!signed) {
    throw new Error(`La cuenta Cloudinary "${account.id}" no tiene preset ni clave/secreto configurados.`);
  }
  fd.append('api_key', signed.apiKey);
  fd.append('timestamp', String(signed.timestamp));
  fd.append('signature', signed.signature);
  if (signed.folder) fd.append('folder', signed.folder);
  return { mode: 'signed', folder: signed.folder };
}

export async function uploadToCloudinaryWithFailover({
  file,
  filename = '',
  resourceType = 'image',
  folder = 'karen-studio',
  env = process.env,
  fetchImpl = globalThis.fetch,
  logger = console
} = {}) {
  if (isCloudinaryDisabled(env)) {
    return { url: null, error: 'Cloudinary está apagado (CLOUDINARY_DISABLED=1).', status: 0, attemptedAccounts: [], disabled: true };
  }
  const ordered = getOrderedCloudinaryAccounts(env);
  if (!ordered.length) {
    return { url: null, error: 'No hay cuentas de Cloudinary configuradas.', status: 0, attemptedAccounts: [] };
  }

  const rType = resourceType === 'video' ? 'video' : (resourceType === 'raw' ? 'raw' : 'image');
  const attemptedAccounts = [];
  let lastError = 'Error conectando con Cloudinary';
  let lastStatus = 0;

  for (let i = 0; i < ordered.length; i++) {
    const account = ordered[i];
    const hasNext = i < ordered.length - 1;
    attemptedAccounts.push(account.id);

    const success = async (data, mode) => {
      if (hasNext) {
        const blocked = await deliveryBlockReason(account.cloudName, data.secure_url, fetchImpl);
        if (blocked) {
          markCloudinaryAccountExhausted(account.cloudName, blocked, DELIVERY_BLOCK_COOLDOWN_MS);
          logger?.warn?.(`[Cloudinary] Cuenta "${account.id}" (${account.cloudName}): ${blocked}. Pasando a respaldo...`);
          lastError = blocked;
          lastStatus = 401;
          return null;
        }
      }
      return {
        url: data.secure_url,
        publicId: data.public_id || '',
        bytes: data.bytes || null,
        duration: data.duration || null,
        resourceType: rType,
        cloudName: account.cloudName,
        accountId: account.id,
        authMode: mode,
        provider: 'cloudinary',
        usedBackup: account.id !== 'primary'
      };
    };

    try {
      const fd = new FormData();
      if (filename && typeof Blob !== 'undefined' && file instanceof Blob) {
        fd.append('file', file, filename);
      } else {
        fd.append('file', file);
      }
      // Si la cuenta tiene preset Y además apiKey/apiSecret, primero probamos preset; si falla por preset inválido, probamos firmado
      const authMode = appendAuthToFormData(fd, account, folder);
      const endpoint = `https://api.cloudinary.com/v1_1/${account.cloudName}/${rType}/upload`;
      const res = await fetchImpl(endpoint, { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.secure_url) {
        const out = await success(data, authMode.mode);
        if (out) return out;
        continue;
      }

      const status = Number(res.status || 0);
      const msg = data?.error?.message || `Cloudinary respondió ${status || 'sin respuesta'}`;
      lastError = msg;
      lastStatus = status;

      // Si falló el preset pero esta misma cuenta tiene API key+secret, reintentamos firmado una vez
      if (authMode.mode === 'unsigned' && account.apiKey && account.apiSecret && /preset|not found|unauthorized|must supply api_key/i.test(msg)) {
        const fdSigned = new FormData();
        if (filename && typeof Blob !== 'undefined' && file instanceof Blob) {
          fdSigned.append('file', file, filename);
        } else {
          fdSigned.append('file', file);
        }
        const signed = buildSignedUploadParams(account, { folder });
        fdSigned.append('api_key', signed.apiKey);
        fdSigned.append('timestamp', String(signed.timestamp));
        fdSigned.append('signature', signed.signature);
        if (signed.folder) fdSigned.append('folder', signed.folder);
        const res2 = await fetchImpl(endpoint, { method: 'POST', body: fdSigned });
        const data2 = await res2.json().catch(() => ({}));
        if (res2.ok && data2?.secure_url) {
          const out = await success(data2, 'signed');
          if (out) return out;
          continue;
        }
        lastError = data2?.error?.message || lastError;
        lastStatus = Number(res2.status || lastStatus);
      }

      const canFailover = isCloudinaryFailoverError(lastStatus, lastError);
      if (canFailover) {
        const ttl = cooldownMsForCloudinaryError(lastStatus, lastError);
        if (lastStatus < 500) {
          markCloudinaryAccountExhausted(account.cloudName, lastError, ttl);
        }
        if (hasNext) {
          logger?.warn?.(`[Cloudinary] Cuenta "${account.id}" (${account.cloudName}) no disponible (${lastStatus}: ${lastError}). Pasando a respaldo...`);
          continue;
        }
      }
      break;
    } catch (err) {
      lastError = err?.message || 'Error conectando con Cloudinary';
      lastStatus = 0;
      if (hasNext) {
        logger?.warn?.(`[Cloudinary] Error de red en cuenta "${account.id}" (${account.cloudName}): ${lastError}. Probando respaldo...`);
        continue;
      }
    }
  }

  return { url: null, error: lastError, status: lastStatus, attemptedAccounts };
}

export async function uploadBase64ToCloudinaryShared(base64Data, filename = 'asset.jpg', explicitType = '', opts = {}) {
  const isVideo = explicitType === 'video' || /\.(mp4|mov|webm|m4v|mkv|avi)$/i.test(filename) || String(base64Data || '').startsWith('data:video/');
  const dataUri = String(base64Data || '').startsWith('data:')
    ? base64Data
    : `data:${isVideo ? 'video/mp4' : 'image/jpeg'};base64,${base64Data}`;
  return uploadToCloudinaryWithFailover({
    file: dataUri,
    resourceType: isVideo ? 'video' : 'image',
    folder: opts.folder || 'karen-studio',
    env: opts.env || process.env,
    fetchImpl: opts.fetchImpl || globalThis.fetch,
    logger: opts.logger || console
  });
}

export function extractCloudinaryAssetInfo(url) {
  const s = String(url || '').trim();
  const m = s.match(/res\.cloudinary\.com\/([^/]+)\/(image|video|raw)\/upload\/(?:v\d+\/)?(.+?)\.[a-z0-9]+(?:\?.*)?$/i);
  if (!m) return null;
  return {
    cloudName: decodeURIComponent(m[1]),
    resourceType: m[2].toLowerCase(),
    publicId: decodeURIComponent(m[3])
  };
}

export async function deleteCloudinaryAssetIfConfigured(url, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const info = extractCloudinaryAssetInfo(url);
  if (!info || !info.publicId) return false;
  const account = findCloudinaryAccountByCloudName(info.cloudName, env);
  if (!account || !account.apiKey || !account.apiSecret) return false;
  try {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams({ public_id: info.publicId, timestamp }, account.apiSecret);
    const fd = new URLSearchParams();
    fd.set('public_id', info.publicId);
    fd.set('timestamp', String(timestamp));
    fd.set('api_key', account.apiKey);
    fd.set('signature', signature);
    const r = await fetchImpl(`https://api.cloudinary.com/v1_1/${account.cloudName}/${info.resourceType}/destroy`, {
      method: 'POST',
      body: fd
    });
    const data = await r.json().catch(() => ({}));
    return data?.result === 'ok' || data?.result === 'not found';
  } catch {
    return false;
  }
}

export function isMediaUrlReferencedInDb(db, url) {
  const target = clean(url);
  if (!target) return false;
  for (const c of db?.clients || []) {
    for (const u of c?.uploads || []) {
      if (clean(u?.url) === target || clean(u?.thumbnailUrl) === target) return true;
    }
    for (const p of c?.posts || []) {
      if (clean(p?.mediaUrl) === target || clean(p?.thumbnailUrl) === target) return true;
      if (Array.isArray(p?.mediaUrls) && p.mediaUrls.some(m => clean(m) === target)) return true;
    }
    for (const pr of c?.producedReels || []) {
      if (clean(pr?.url) === target || clean(pr?.thumbnailUrl) === target) return true;
    }
  }
  return false;
}

export async function deleteUnreferencedCloudinaryAssets(db, urls, opts = {}) {
  const unique = [...new Set((urls || []).map(clean).filter(u => /res\.cloudinary\.com\//i.test(u)))];
  let deletedCount = 0;
  let skippedReferencedCount = 0;
  for (const url of unique) {
    if (isMediaUrlReferencedInDb(db, url)) {
      skippedReferencedCount++;
      continue;
    }
    const ok = await deleteCloudinaryAssetIfConfigured(url, opts);
    if (ok) deletedCount++;
  }
  return {
    attemptedCount: unique.length - skippedReferencedCount,
    deletedCount,
    skippedReferencedCount,
    configured: hasAnyCloudinaryDestroyCredentials(opts.env || process.env)
  };
}
