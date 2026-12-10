/* direct-upload.js — Sube archivos DIRECTO a Cloudinary desde el navegador.
 * Vercel corta los pedidos de más de 4,5 MB; subiendo directo al almacenamiento se evita ese límite.
 * Archivos grandes van en partes de 20 MB (subida por partes de Cloudinary).
 * Audio y video usan el tipo "video" de Cloudinary (admite mp3, wav, m4a, ogg).
 *
 * Límites (plan gratuito de Cloudinary): fotos hasta 10 MB, video y audio hasta 100 MB por archivo.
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
    return /\.(mp3|wav|m4a|ogg|aac)$/i.test(file?.name || '') ? 'audio' : /\.(mp4|mov|webm|mkv)$/i.test(file?.name || '') ? 'video' : 'image';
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
      xhr.upload.onprogress = ev => { if (ev.lengthComputable && onProgress) onProgress(Math.min(99, Math.round(((loadedBefore + ev.loaded) / total) * 100))); };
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

  async function upload(file, { onProgress, folder = '', base = '' } = {}) {
    const kind = kindOf(file);
    const limit = LIMITS[kind] || LIMITS.video;
    if (file.size > limit) throw new Error(`"${file.name}" pesa ${mb(file.size)}. ${limitText(kind)}.`);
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
      result = await send(url, form, {}, onProgress, 0, total);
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
    return { url: result.secure_url, publicId: result.public_id, bytes: result.bytes, resourceType, duration: result.duration || null, kind };
  }

  window.KSDirectUpload = Object.freeze({ upload, kindOf, limitText, LIMITS });
})();
