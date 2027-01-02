/* direct-upload.js — Sube archivos DIRECTO a Cloudinary desde el navegador, con respaldo automático.
 * Vercel corta los pedidos de más de 4,5 MB; subiendo directo al almacenamiento se evita ese límite.
 * Si la cuenta principal alcanza su límite mensual/cuota (o devuelve error de cuota/autorización/red),
 * cambia automáticamente a la cuenta de respaldo (sin firma si tiene preset, o firmada por el servidor).
 * Archivos grandes van en partes de 20 MB (subida por partes de Cloudinary).
 * Audio y video usan el tipo "video" de Cloudinary (admite mp3, wav, m4a, ogg).
 *
 * Límites (plan gratuito de Cloudinary): fotos hasta 10 MB, video y audio hasta 100 MB por archivo.
 * Las fotos más pesadas se achican solas en el navegador (lado mayor 4096 px, JPEG de alta calidad)
 * antes de subir: a simple vista no cambian. Los videos de más de 100 MB van a Google Drive (hasta 500 MB).
 * Uso: await KSDirectUpload.upload(file, { onProgress: pct => {}, folder: 'clientes/xyz' })
 *      → { url, publicId, bytes, resourceType, duration }
 */
(() => {
  'use strict';
  const LIMITS = { image: 10 * 1024 * 1024, video: 100 * 1024 * 1024, audio: 100 * 1024 * 1024 };
  const CHUNK = 20 * 1024 * 1024;
  const EXHAUSTED_STORAGE_KEY = 'ks_cloudinary_exhausted_v1';
  const PER_FILE_ERROR_RE = /file size too large|maximum is \d+|unsupported video|invalid image file|corrupt|invalid file|empty file|pixel count|resolution too high|frame rate/i;
  const QUOTA_ERROR_RE = /quota|credit|bandwidth|storage|monthly|plan limit|usage limit|out of space|limit.*exceed|exceed.*limit|billing|payment required|account.*disabled|disabled.*account|suspended|cloud_name.*disabled|invalid.*preset|upload preset not found|not authorized|unauthorized|disabled/i;
  const RATE_ERROR_RE = /rate.?limit|too many requests|enhance your calm|throttl/i;

  let cfgCache = { base: '', data: null, at: 0 };
  let cfgPromise = null;
  const memExhausted = new Map();

  function kindOf(file) {
    const t = String(file?.type || '');
    if (t.startsWith('image/')) return 'image';
    if (t.startsWith('audio/')) return 'audio';
    if (t.startsWith('video/')) return 'video';
    return /\.(mp3|wav|m4a|ogg|aac)$/i.test(file?.name || '') ? 'audio' : /\.(mp4|mov|webm|mkv|m4v|avi|3gp|hevc)$/i.test(file?.name || '') ? 'video' : 'image';
  }

  const mb = n => `${Math.round(n / 1024 / 1024)} MB`;
  function limitText(kind) { return `Límite: ${mb(LIMITS[kind] || LIMITS.video)} por ${kind === 'image' ? 'foto' : kind === 'audio' ? 'audio' : 'video'}`; }

  function isPerFileError(status, message = '') {
    return (status === 400 || !status) && PER_FILE_ERROR_RE.test(String(message || ''));
  }

  function isFailoverError(status, message = '') {
    const code = Number(status || 0);
    const msg = String(message || '');
    if (isPerFileError(code, msg)) return false;
    if ([401, 402, 403, 420, 429, 500, 502, 503, 504].includes(code)) return true;
    return QUOTA_ERROR_RE.test(msg) || RATE_ERROR_RE.test(msg);
  }

  function loadExhaustedMap() {
    const now = Date.now();
    try {
      const raw = JSON.parse(sessionStorage.getItem(EXHAUSTED_STORAGE_KEY) || '{}');
      Object.entries(raw || {}).forEach(([cloud, until]) => {
        if (Number(until) > now && (!memExhausted.has(cloud) || memExhausted.get(cloud) < Number(until))) {
          memExhausted.set(cloud, Number(until));
        }
      });
    } catch {}
    for (const [cloud, until] of memExhausted.entries()) {
      if (until <= now) memExhausted.delete(cloud);
    }
    return memExhausted;
  }

  function markExhausted(cloudName, status, message = '') {
    if (!cloudName) return;
    const code = Number(status || 0);
    const msg = String(message || '');
    const ttl = (code === 420 || code === 429 || RATE_ERROR_RE.test(msg)) ? 5 * 60 * 1000 : (code >= 500 ? 2 * 60 * 1000 : 60 * 60 * 1000);
    const until = Date.now() + ttl;
    memExhausted.set(cloudName, until);
    try {
      const obj = {};
      loadExhaustedMap().forEach((v, k) => { obj[k] = v; });
      sessionStorage.setItem(EXHAUSTED_STORAGE_KEY, JSON.stringify(obj));
    } catch {}
  }

  function getAuthToken(opts = {}) {
    if (opts?.token) return String(opts.token).trim();
    const onBridge = /^(localhost|127\.0\.0\.1)$/.test(location.hostname || '');
    try {
      if (onBridge) {
        return localStorage.getItem('karen_admin_bridge_token')
          || localStorage.getItem('karen_admin_token')
          || localStorage.getItem('karen_client_token')
          || '';
      }
      return localStorage.getItem('karen_admin_token')
        || localStorage.getItem('karen_client_token')
        || '';
    } catch {
      return '';
    }
  }

  function normalizeAccounts(j) {
    if (Array.isArray(j?.accounts) && j.accounts.length) {
      return j.accounts.filter(a => a?.cloudName && (a.uploadPreset || a.needsSignature || a.canFallbackSign));
    }
    if (j?.cloudName && j?.uploadPreset) {
      return [{ id: 'primary', cloudName: j.cloudName, uploadPreset: j.uploadPreset, mode: 'unsigned', needsSignature: false }];
    }
    return [];
  }

  async function config(base = '', forceRefresh = false) {
    const fresh = cfgCache.data && cfgCache.base === base && (Date.now() - cfgCache.at) < 5 * 60 * 1000;
    if (!forceRefresh && fresh) return cfgCache.data;
    if (!forceRefresh && cfgPromise) return cfgPromise;
    cfgPromise = fetch(`${base}/api/agency/cloudinary-config`, { cache: 'no-store' })
      .then(r => r.json())
      .then(j => {
        // Cloudinary apagado en el servidor: se sube al puente (disco de la PC + espejo en Drive)
        if (j?.disabled) {
          cfgCache = { base, data: { disabled: true, accounts: [] }, at: Date.now() };
          return cfgCache.data;
        }
        const accounts = normalizeAccounts(j);
        if (!accounts.length) throw new Error('Falta la configuración de Cloudinary.');
        cfgCache = { base, data: { ...j, accounts }, at: Date.now() };
        return cfgCache.data;
      })
      .finally(() => { cfgPromise = null; });
    return cfgPromise;
  }

  function orderedAccounts(accounts) {
    const exhausted = loadExhaustedMap();
    const healthy = accounts.filter(a => !a.exhausted && !exhausted.has(a.cloudName));
    const cooled = accounts.filter(a => a.exhausted || exhausted.has(a.cloudName));
    return [...healthy, ...cooled];
  }

  async function fetchSignature(base, account, folder, opts) {
    const token = getAuthToken(opts);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetch(`${base}/api/agency/cloudinary-sign`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        cloudName: account.cloudName,
        accountId: account.id,
        folder: folder || ''
      })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d?.signature || !d?.apiKey) {
      const err = new Error(d?.error || `No se pudo firmar la subida (${r.status}).`);
      err.status = r.status;
      err.isSignError = true;
      throw err;
    }
    return d;
  }

  function send(url, form, headers, onProgress, loadedBefore, total) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      Object.entries(headers || {}).forEach(([k, v]) => xhr.setRequestHeader(k, v));
      xhr.upload.onprogress = ev => {
        if (ev.lengthComputable && onProgress) {
          const loaded = loadedBefore + ev.loaded;
          const pct = Math.min(99, Math.round((loaded / total) * 100));
          onProgress(pct, loaded, total);
        }
      };
      xhr.onload = () => {
        let j = {};
        try { j = JSON.parse(xhr.responseText || '{}'); } catch {}
        if (xhr.status < 300) {
          resolve(j);
        } else {
          const err = new Error(j?.error?.message || `Cloudinary respondió ${xhr.status}`);
          err.status = xhr.status;
          reject(err);
        }
      };
      xhr.onerror = () => {
        const err = new Error('Sin conexión al subir el archivo.');
        err.status = 0;
        err.isNetwork = true;
        reject(err);
      };
      xhr.send(form);
    });
  }

  function appendAuth(form, auth, folder) {
    if (auth.mode === 'signed') {
      form.append('api_key', auth.apiKey);
      form.append('timestamp', String(auth.timestamp));
      form.append('signature', auth.signature);
      if (auth.folder) form.append('folder', auth.folder);
    } else {
      form.append('upload_preset', auth.uploadPreset);
      if (folder) form.append('folder', folder);
    }
  }

  async function uploadToSingleAccount(file, resourceType, account, { folder, base, onProgress, opts }) {
    const url = `https://api.cloudinary.com/v1_1/${account.cloudName}/${resourceType}/upload`;
    const total = file.size || 1;
    let auth;
    if (account.uploadPreset && !account.needsSignature) {
      auth = { mode: 'unsigned', uploadPreset: account.uploadPreset, folder };
    } else {
      auth = { mode: 'signed', ...(await fetchSignature(base, account, folder, opts)) };
    }

    const doUpload = async (activeAuth, useFolder) => {
      if (file.size <= CHUNK) {
        const form = new FormData();
        form.append('file', file);
        appendAuth(form, activeAuth, useFolder ? folder : '');
        return send(url, form, {}, onProgress, 0, total);
      }
      // Subida por partes: misma identificación en todas, cada una con su rango
      const uploadId = `ks_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      let lastRes = null;
      for (let start = 0; start < file.size; start += CHUNK) {
        const end = Math.min(start + CHUNK, file.size) - 1;
        const form = new FormData();
        form.append('file', file.slice(start, end + 1), file.name);
        appendAuth(form, activeAuth, useFolder ? folder : '');
        lastRes = await send(url, form, { 'X-Unique-Upload-Id': uploadId, 'Content-Range': `bytes ${start}-${end}/${file.size}` }, onProgress, start, total);
      }
      return lastRes;
    };

    try {
      return await doUpload(auth, true);
    } catch (e) {
      // Si el preset no admite carpeta (solo 400 de carpeta, no error de cuota/límite), reintentamos sin carpeta
      if (auth.mode === 'unsigned' && folder && !isFailoverError(e?.status, e?.message) && !e?.isNetwork && /folder/i.test(String(e?.message || ''))) {
        return doUpload(auth, false);
      }
      // Si falló el preset pero esta cuenta también permite firma, probamos firmado
      if (auth.mode === 'unsigned' && account.canFallbackSign && /preset|not found|unauthorized|must supply api_key/i.test(String(e?.message || ''))) {
        const signed = { mode: 'signed', ...(await fetchSignature(base, account, folder, opts)) };
        return doUpload(signed, true);
      }
      throw e;
    }
  }

  // Achica una foto hasta que entre en el límite, cuidando la calidad (primero baja la compresión, después el tamaño)
  async function shrinkImage(file, maxBytes = LIMITS.image * 0.95) {
    let bmp;
    try { bmp = await createImageBitmap(file); } catch { throw new Error(`"${file.name}" pesa ${mb(file.size)} y este navegador no la puede achicar. ${limitText('image')}.`); }
    let side = Math.min(4096, Math.max(bmp.width, bmp.height));
    for (let round = 0; round < 6; round++) {
      const k = side / Math.max(bmp.width, bmp.height);
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * Math.min(1, k)); c.height = Math.round(bmp.height * Math.min(1, k));
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      for (const q of [0.92, 0.86, 0.8]) {
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
        if (blob && blob.size <= maxBytes) {
          return new File([blob], String(file.name || 'foto').replace(/\.[a-z0-9]+$/i, '') + '.jpg', { type: 'image/jpeg' });
        }
      }
      side = Math.round(side * 0.8);
    }
    throw new Error(`No se pudo achicar "${file.name}" por debajo de ${mb(maxBytes)}.`);
  }

  function optsDriveFn(opts) {
    if (typeof opts?.driveUpload === 'function') return opts.driveUpload;
    if (typeof window.__ksUploadToDrive === 'function') return window.__ksUploadToDrive;
    try {
      if (window.parent && window.parent !== window && typeof window.parent.__ksUploadToDrive === 'function') {
        return window.parent.__ksUploadToDrive;
      }
    } catch {}
    return null;
  }

  function guessClientId(opts = {}) {
    if (opts?.clientId) return String(opts.clientId);
    try { if (window.ClientMedia?.clientId) return String(window.ClientMedia.clientId); } catch {}
    try { if (window.parent?.ClientMedia?.clientId) return String(window.parent.ClientMedia.clientId); } catch {}
    return '';
  }

  /** Nube + archivo grande: la nube prepara la subida y el navegador manda los bytes directo a Google Drive. */
  async function uploadToDriveDirect(file, { kind, base = '', onProgress, opts = {} } = {}) {
    const token = getAuthToken(opts);
    const mimeType = file.type || (kind === 'video' ? 'video/mp4' : kind === 'audio' ? 'audio/mpeg' : 'image/jpeg');
    const r = await fetch(`${base}/api/agency/media/drive-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ name: file.name || `archivo-${Date.now()}`, mimeType, size: file.size })
    });
    const s = await r.json().catch(() => ({}));
    if (!r.ok || !s?.sessionUrl) throw new Error(s?.error || `No se pudo preparar la subida a Google Drive (HTTP ${r.status}).`);
    const meta = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', s.sessionUrl);
      xhr.setRequestHeader('Content-Type', mimeType);
      xhr.upload.onprogress = ev => {
        if (ev.lengthComputable) onProgress?.(Math.round((ev.loaded / ev.total) * 100), ev.loaded, ev.total);
      };
      xhr.onload = () => {
        let j = null;
        try { j = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status >= 200 && xhr.status < 300 && j?.id) return resolve(j);
        reject(new Error(j?.error?.message || `Google Drive no recibió el archivo (HTTP ${xhr.status}).`));
      };
      xhr.onerror = () => reject(new Error('Google Drive no aceptó la subida desde el navegador: probá desde el panel de la PC (localhost:5680).'));
      xhr.send(file);
    });
    const safe = String(s.name || file.name || 'archivo').replace(/[^\w.-]+/g, '_') || 'archivo';
    const isVideo = /^video\//.test(mimeType);
    const url = isVideo
      ? `https://drive.usercontent.google.com/download?id=${encodeURIComponent(meta.id)}&export=download&confirm=t&name=${encodeURIComponent(safe)}`
      : `https://lh3.googleusercontent.com/d/${encodeURIComponent(meta.id)}=w2048`;
    onProgress?.(100, file.size, file.size);
    return { url, publicId: '', driveFileId: meta.id, bytes: file.size, kind, file, provider: 'google-drive', resourceType: kind === 'image' ? 'image' : 'video', duration: null };
  }

  /** Sube el archivo al disco de la PC (puente). Devuelve lo mismo que una subida a Cloudinary. */
  function uploadToBridge(file, { kind, folder = '', base = '', onProgress, opts = {} } = {}) {
    const onBridge = /^(localhost|127\.0\.0\.1|\d+\.\d+\.\d+\.\d+)$/.test(new URL(base || location.href, location.href).hostname);
    // En la nube, lo de más de 4 MB va directo del navegador a Google Drive (Vercel corta los pedidos grandes)
    if (!onBridge && file.size > 4 * 1024 * 1024) return uploadToDriveDirect(file, { kind, base, onProgress, opts });
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${base}/api/agency/media/store-raw`);
      const token = getAuthToken(opts);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name || `archivo-${Date.now()}`));
      if (folder) xhr.setRequestHeader('X-Folder', encodeURIComponent(folder));
      const clientId = guessClientId(opts);
      if (clientId) xhr.setRequestHeader('X-Client-Id', clientId);
      xhr.upload.onprogress = ev => {
        if (ev.lengthComputable) onProgress?.(Math.round((ev.loaded / ev.total) * 100), ev.loaded, ev.total);
      };
      xhr.onload = () => {
        let j = null;
        try { j = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status === 404) {
          return reject(new Error('Cloudinary está apagado: subí el archivo desde el panel de la PC (localhost:5680).'));
        }
        if (xhr.status < 200 || xhr.status >= 300 || !j?.url) {
          return reject(new Error(j?.error || `No se pudo guardar el archivo en la PC (HTTP ${xhr.status}).`));
        }
        onProgress?.(100, file.size, file.size);
        resolve({
          url: j.url, publicId: '', bytes: j.bytes || file.size, kind, file, provider: 'local',
          resourceType: kind === 'image' ? 'image' : 'video', duration: null
        });
      };
      xhr.onerror = () => reject(new Error('Se cortó la conexión con la PC al subir el archivo.'));
      xhr.send(file);
    });
  }

  async function upload(file, opts = {}) {
    const { onProgress, folder = '', base = '', silentLoader = false } = opts || {};
    const kind = kindOf(file);
    const limit = LIMITS[kind] || LIMITS.video;
    const loaderLabel = kind === 'video' ? 'video' : kind === 'audio' ? 'audio' : 'foto';
    const useLoader = !silentLoader && Boolean(window.KSLoading?.show) && !window.__ksSkipAutoOverlay;
    if (useLoader) {
      window.KSLoading.show({
        title: `Subiendo ${loaderLabel}…`,
        detail: `${file?.name || 'Archivo'} (${mb(file?.size || 0)}) · Preparando subida…`
      });
    }
    const wrappedProgress = (pct, loaded, total) => {
      if (useLoader) {
        window.KSLoading.update({
          title: `Subiendo ${loaderLabel}… ${pct}%`,
          detail: `${file?.name || 'Archivo'} · Seguimos cargando, no cierres la pestaña.`
        });
      }
      onProgress?.(pct, loaded, total);
    };
    try {
    const serverCfg = await config(base, false).catch(() => null);
    if (serverCfg?.disabled) {
      if (file.size > 500 * 1024 * 1024) throw new Error(`"${file.name}" pesa ${mb(file.size)}: el máximo es 500 MB.`);
      return await uploadToBridge(file, { kind, folder, base, onProgress: wrappedProgress, opts });
    }
    if (kind === 'image' && file.size > limit) file = await shrinkImage(file);
    if (kind === 'video' && file.size > limit && file.size <= 500 * 1024 * 1024) {
      const driveFn = optsDriveFn(opts);
      if (driveFn) {
        const dr = await driveFn(file, wrappedProgress);
        if (dr?.url || dr?.webViewLink || dr?.id) {
          const url = dr.url || dr.webViewLink || `https://drive.google.com/file/d/${dr.id}/view`;
          wrappedProgress(100);
          return { url, publicId: dr.id || '', driveFileId: dr.id || '', bytes: file.size, resourceType: 'video', duration: null, kind, file, provider: 'google-drive' };
        }
      }
    }
    if (file.size > limit) {
      throw new Error(`"${file.name}" pesa ${mb(file.size)}. ${limitText(kind)}${kind === 'video' ? ' (con Google Drive conectado se pueden subir videos de hasta 500 MB)' : ''}.`);
    }

    const resourceType = kind === 'image' ? 'image' : 'video';
    const tried = new Set();
    let cfg = await config(base, false);
    let lastErr = null;

    for (let pass = 0; pass < 2; pass++) {
      const candidates = orderedAccounts(cfg.accounts).filter(a => !tried.has(a.cloudName));
      for (let i = 0; i < candidates.length; i++) {
        const account = candidates[i];
        tried.add(account.cloudName);
        try {
          const result = await uploadToSingleAccount(file, resourceType, account, { folder, base, onProgress: wrappedProgress, opts });
          if (!result?.secure_url) {
            throw new Error('Cloudinary no devolvió la dirección del archivo.');
          }
          wrappedProgress(100);
          return {
            url: result.secure_url,
            publicId: result.public_id,
            bytes: result.bytes,
            resourceType,
            duration: result.duration || null,
            cloudName: account.cloudName,
            accountId: account.id,
            kind,
            file
          };
        } catch (err) {
          lastErr = err;
          if (err?.isSignError) {
            if (err.status === 401) throw err;
            continue;
          }
          const canFailover = isFailoverError(err?.status, err?.message) || Boolean(err?.isNetwork);
          if (canFailover && !err?.isNetwork) {
            markExhausted(account.cloudName, err?.status, err?.message);
          }
          if (!canFailover) {
            throw err;
          }
          wrappedProgress(0);
        }
      }
      // Si ya agotamos lo que teníamos cacheado, pedimos una configuración fresca al servidor una vez
      if (pass === 0) {
        try {
          cfg = await config(base, true);
        } catch {
          break;
        }
      }
    }

    throw lastErr || new Error('No se pudo subir el archivo a Cloudinary.');
    } finally {
      if (useLoader) window.KSLoading?.hide();
    }
  }

  window.KSDirectUpload = Object.freeze({ upload, kindOf, limitText, shrinkImage, LIMITS });
})();
