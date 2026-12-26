/* direct-upload.js — Sube archivos DIRECTO a Cloudinary desde el navegador.
 * Vercel corta los pedidos de más de 4,5 MB; subiendo directo al almacenamiento se evita ese límite.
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
  let cfgPromise = null;

  function kindOf(file) {
    const t = String(file?.type || '');
    if (t.startsWith('image/')) return 'image';
    if (t.startsWith('audio/')) return 'audio';
    if (t.startsWith('video/')) return 'video';
    return /\.(mp3|wav|m4a|ogg|aac)$/i.test(file?.name || '') ? 'audio' : /\.(mp4|mov|webm|mkv|m4v|avi|3gp|hevc)$/i.test(file?.name || '') ? 'video' : 'image';
  }

  const mb = n => `${Math.round(n / 1024 / 1024)} MB`;
  function limitText(kind) { return `Límite: ${mb(LIMITS[kind] || LIMITS.video)} por ${kind === 'image' ? 'foto' : kind === 'audio' ? 'audio' : 'video'}`; }

  async function config(base = '') {
    if (!cfgPromise) {
      cfgPromise = fetch(`${base}/api/agency/cloudinary-config`).then(r => r.json()).then(j => {
        if (!j?.cloudName || !j?.uploadPreset) throw new Error('Falta la configuración de Cloudinary.');
        return j;
      }).catch(e => { cfgPromise = null; throw e; });
    }
    return cfgPromise;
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
        if (xhr.status < 300) resolve(j);
        else reject(new Error(j?.error?.message || `Cloudinary respondió ${xhr.status}`));
      };
      xhr.onerror = () => reject(new Error('Sin conexión al subir el archivo.'));
      xhr.send(form);
    });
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

  async function upload(file, opts = {}) {
    const { onProgress, folder = '', base = '' } = opts || {};
    const kind = kindOf(file);
    const limit = LIMITS[kind] || LIMITS.video;
    if (kind === 'image' && file.size > limit) file = await shrinkImage(file);
    if (kind === 'video' && file.size > limit && file.size <= 500 * 1024 * 1024) {
      const driveFn = optsDriveFn(opts);
      if (driveFn) {
        const dr = await driveFn(file, onProgress);
        if (dr?.url || dr?.webViewLink || dr?.id) {
          const url = dr.url || dr.webViewLink || `https://drive.google.com/file/d/${dr.id}/view`;
          onProgress?.(100);
          return { url, publicId: dr.id || '', driveFileId: dr.id || '', bytes: file.size, resourceType: 'video', duration: null, kind, file, provider: 'google-drive' };
        }
      }
    }
    if (file.size > limit) {
      throw new Error(`"${file.name}" pesa ${mb(file.size)}. ${limitText(kind)}${kind === 'video' ? ' (con Google Drive conectado se pueden subir videos de hasta 500 MB)' : ''}.`);
    }
    const cfg = await config(base);
    const resourceType = kind === 'image' ? 'image' : 'video';
    const url = `https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/upload`;
    const total = file.size || 1;
    let result = null;
    if (file.size <= CHUNK) {
      const form = new FormData();
      form.append('file', file);
      form.append('upload_preset', cfg.uploadPreset);
      if (folder) form.append('folder', folder);
      try {
        result = await send(url, form, {}, onProgress, 0, total);
      } catch (e) {
        // Segundo intento sin carpeta (algunos ajustes de Cloudinary no la permiten) o por un corte de red
        if (!folder) throw e;
        const form2 = new FormData();
        form2.append('file', file);
        form2.append('upload_preset', cfg.uploadPreset);
        result = await send(url, form2, {}, onProgress, 0, total);
      }
    } else {
      // Subida por partes: misma identificación en todas, cada una con su rango
      const uploadId = `ks_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      for (let start = 0; start < file.size; start += CHUNK) {
        const end = Math.min(start + CHUNK, file.size) - 1;
        const form = new FormData();
        form.append('file', file.slice(start, end + 1), file.name);
        form.append('upload_preset', cfg.uploadPreset);
        if (folder) form.append('folder', folder);
        result = await send(url, form, { 'X-Unique-Upload-Id': uploadId, 'Content-Range': `bytes ${start}-${end}/${file.size}` }, onProgress, start, total);
      }
    }
    if (!result?.secure_url) throw new Error('Cloudinary no devolvió la dirección del archivo.');
    onProgress?.(100);
    return { url: result.secure_url, publicId: result.public_id, bytes: result.bytes, resourceType, duration: result.duration || null, kind, file };
  }

  window.KSDirectUpload = Object.freeze({ upload, kindOf, limitText, shrinkImage, LIMITS });
})();
