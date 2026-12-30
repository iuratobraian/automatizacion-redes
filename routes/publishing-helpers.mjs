// Publicación: música de historias, bots de TikTok, interruptores y elección API/navegador
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { DATA_DIR, readAgencyDB, saveAgencyDB } from '../agency-manager.mjs';
import { isGooglePhotosUrl, publishableGooglePhotosUrl } from '../karen-agency-vercel/api/_shared/google-photos-media.mjs';
import { uploadToCloudinaryWithFailover, isCloudinaryDisabled } from '../karen-agency-vercel/api/_shared/cloudinary.mjs';
import { ensurePublishableVideo, publishMaxBytes } from '../video-compat.mjs';
import { uploadToPublicDrive, uploadRemoteToPublicDrive, cloudinaryUrlIsDenied } from '../public-drive-upload.mjs';
import { localCopyForCloudUrl } from '../cloud-local-copy.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';
import { resolveComposioApiKey } from '../composio-instagram.mjs';
import { isControlEnabled } from '../system-controls.mjs';

export function mountPublishingHelpers(app, deps) {
  const {
    __dirname, activeProcesses, activeBrowsers, resolveLocalMediaFile, appendLog
  } = deps;

  function pickStoryMusicByNiche(client) {
    const text = `${client?.niche || ''} ${client?.businessName || ''}`.toLowerCase();
    if (/est[eé]tica|spa|belleza|piel|cosmet|masaje|salon/i.test(text)) return 'lofi chill aesthetic';
    if (/fit|gym|entrena|deporte|salud|nutri/i.test(text)) return 'workout motivation';
    if (/caf[eé]|rest|gastro|comida|panad|pastel/i.test(text)) return 'acoustic coffee jazz';
    if (/moda|ropa|indument|tienda|shop|calzado/i.test(text)) return 'fashion house';
    if (/inmob|arq|diseñ|deco|hogar/i.test(text)) return 'ambient minimal chill';
    if (/trading|finanz|crypto|tech|marketing|agencia/i.test(text)) return 'deep focus electronic';
    return 'upbeat chill';
  }

  // ── TIKTOK: sesión por cliente (mismo perfil de navegador que IG) + publicador ──
  function tiktokSessionFileFor(client) {
    const handle = String(client?.socialAccounts?.tiktok?.handle || client?.igHandle || client?.id || 'default')
      .replace(/^@/, '').replace(/[^a-z0-9._-]/gi, '_');
    return path.join(DATA_DIR, `tiktok_auth_${handle}.json`);
  }
  function tiktokSessionFileHasLogin(file) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return (parsed.cookies || []).some(c => /tiktok\.com$/i.test(String(c.domain || '').replace(/^\./, ''))
        && (c.name === 'sessionid' || c.name === 'sessionid_ss') && c.value);
    } catch { return false; }
  }
  function markTikTokConnection(clientId, connected) {
    const db = readAgencyDB();
    const c = db.clients.find(x => x.id === clientId);
    if (!c) return;
    c.socialAccounts = c.socialAccounts || {};
    c.socialAccounts.tiktok = { ...(c.socialAccounts.tiktok || { handle: '' }), connected: Boolean(connected), checkedAt: new Date().toISOString() };
    saveAgencyDB(db);
  }
  /**
   * Lanza tiktok-publisher.mjs. mode 'check' verifica la sesión; 'publish' sube el video del post.
   * onDone(code, capturedUrl) se llama al terminar (0 OK · 2 falta login · otro = error).
   */
  function spawnTikTokBot(client, { mode = 'publish', media = '', caption = '', onDone } = {}) {
    const absScript = path.join(__dirname, 'tiktok-publisher.mjs');
    if (!fs.existsSync(absScript)) return null;
    const key = `${client.id}:tiktok_${mode}`;
    if (activeProcesses.get(key)?.status === 'running') return null;
    if (activeBrowsers.has(client.id)) return null; // el perfil está abierto en otra ventana
    const cfg = resolveClientBrowserConfig(client);
    const localMedia = resolveLocalMediaFile(media) || media;
    const args = [
      absScript,
      `--mode=${mode}`,
      `--account=${client.igHandle}`,
      `--client-id=${client.id}`,
      `--profile-dir=${cfg.profileDir}`,
      `--tiktok-session-file=${tiktokSessionFileFor(client)}`,
      ...(client.socialAccounts?.tiktok?.handle ? [`--tiktok-handle=${client.socialAccounts.tiktok.handle}`] : []),
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
      ...(mode === 'publish' ? [`--media=${localMedia}`, `--caption=${caption}`] : [])
    ];
    activeBrowsers.set(client.id, { status: `tiktok_${mode}`, startedAt: new Date().toISOString() });
    const child = spawn('node', args, { cwd: __dirname, env: process.env });
    const procInfo = { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`🎵 TikTok (${mode === 'check' ? 'verificar sesión' : 'publicar'}) para @${client.igHandle}...`] };
    activeProcesses.set(key, procInfo);
    let capturedUrl = '';
    let lastErrorLine = '';
    child.stdout.on('data', d => {
      const txt = d.toString().trim();
      appendLog(key, txt);
      const m = txt.match(/Enlace del post:\s*(https:\/\/[^\s]+)/i);
      if (m) capturedUrl = m[1];
    });
    child.stderr.on('data', d => {
      const txt = d.toString().trim();
      if (txt) {
        const clean = txt.split(/\r?\n/).map(s => s.trim()).filter(Boolean).pop() || '';
        if (clean) lastErrorLine = clean.replace(/^❌\s*/, '').slice(0, 220);
      }
      appendLog(key, `ERR: ${txt}`);
    });
    child.on('close', code => {
      activeBrowsers.delete(client.id);
      procInfo.status = code === 0 ? 'completed' : 'error';
      appendLog(key, code === 2 ? '🔐 Falta iniciar sesión en TikTok.' : `Finalizado con código ${code}`);
      if (code === 0 || code === 2) markTikTokConnection(client.id, code === 0);
      try { onDone?.(code, capturedUrl, lastErrorLine); } catch (e) { console.warn('[TIKTOK]', e.message); }
    });
    return { pid: child.pid, key };
  }
  function spawnTikTokPublisherForPost(client, post) {
    post.tiktok = { ...(post.tiktok || {}), enabled: true, state: 'running', attempts: (Number(post.tiktok?.attempts) || 0) + 1, lastAttemptAt: new Date().toISOString() };
    const caption = [post.caption, post.cta].filter(Boolean).join('\n\n');
    return spawnTikTokBot(client, {
      mode: 'publish',
      media: post.mediaUrl,
      caption,
      onDone: (code, url, lastError) => {
        const db = readAgencyDB();
        const c = db.clients.find(x => x.id === client.id);
        const p = c?.posts?.find(x => x.id === post.id);
        if (!p) return;
        p.tiktok = { ...(p.tiktok || {}), enabled: true };
        if (code === 0) {
          Object.assign(p.tiktok, { state: 'published', publishedAt: new Date().toISOString(), error: '', url: url || p.tiktok.url || '' });
        } else {
          const attempts = Number(p.tiktok.attempts) || 1;
          Object.assign(p.tiktok, {
            state: code === 2 ? 'needs_login' : (attempts >= 3 ? 'error' : 'retry'),
            error: code === 2 ? 'Falta iniciar sesión en TikTok' : (lastError || `El bot terminó con código ${code}`),
            nextRetryAt: code === 2 || attempts >= 3 ? null : new Date(Date.now() + 10 * 60_000).toISOString()
          });
        }
        saveAgencyDB(db);
      }
    });
  }

  /* ── Publicar por la API oficial (Meta directa o Composio) en vez del navegador robot ──
   * client.igPublishMode: 'auto' (por defecto: API si la cuenta está conectada), 'api' o 'browser'.
   * client.igApiProvider: 'auto' (Meta Propia primero, fallback Composio), 'meta' o 'composio'. */
  /** Control por interruptor del Panel de Control del Sistema (persistido en DB). */
  function controlOn(key) {
    return isControlEnabled(readAgencyDB(), key);
  }
  /** Mantiene compatibilidad interna: devuelve true cuando el respaldo por navegador de IG pedido está deshabilitado. */
  function isIgBrowserBotsSuspended(controlKey = 'ig_browser_publish') {
    return !controlOn(controlKey);
  }

  function isApiOnlyClient(client) {
    const mode = client?.igPublishMode || 'auto';
    if (mode === 'browser' || mode === 'chrome') return false;
    if (mode === 'api') return true;
    const hasMeta = Boolean(client?.metaInstagram?.accessToken || client?.metaInstagramConnected);
    return Boolean(hasMeta && (client?.igApiProvider || 'auto') !== 'composio');
  }

  function shouldPublishViaApi(client, postType = '') {
    const mode = client.igPublishMode || 'auto';
    if (mode === 'browser' || mode === 'chrome') return false;
    const provider = client.igApiProvider || 'auto';
    const hasCloudRemote = Boolean(process.env.AGENCY_REMOTE_QUEUE_SECRET || process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD);
    const hasMeta = Boolean(client.metaInstagram?.accessToken || client.metaInstagramConnected || ((mode === 'api' || provider === 'meta') && provider !== 'composio' && hasCloudRemote));
    const apiKey = resolveComposioApiKey(readAgencyDB().settings);
    const hasComposio = Boolean(apiKey && (mode === 'api' || client.composioConnected));
    if (provider === 'meta') return hasMeta;
    if (provider === 'composio') return hasComposio;
    return Boolean(hasMeta || hasComposio);
  }

  // La API necesita un link público: lo que está solo en la PC se sube antes al Drive de la agencia
  // (carpeta pública que se limpia sola). Cloudinary solo si no está apagado (CLOUDINARY_DISABLED=1).
  async function ensurePublicMediaUrl(url, { postType = '', viaCloud = false } = {}) {
    const raw = String(url || '').trim();
    const cloudinaryOff = isCloudinaryDisabled(process.env);
    // Google Fotos: el video se copia a Drive/Cloudinary (si no, Instagram recibe una captura) y la foto va grande
    if (isGooglePhotosUrl(raw)) {
      return publishableGooglePhotosUrl(raw, {
        cloudName: process.env.CLOUDINARY_CLOUD_NAME || 'dpm4bnral',
        uploadPreset: process.env.CLOUDINARY_UPLOAD_PRESET || 'tradeshare_uploads',
        uploadFn: async (opts) => {
          try {
            return await uploadRemoteToPublicDrive(opts.file, { ext: '.mp4' });
          } catch (e) {
            if (cloudinaryOff) throw new Error(`No se pudo pasar el video de Google Fotos a Drive: ${e.message}`);
            return uploadToCloudinaryWithFailover(opts);
          }
        }
      });
    }
    let local = null;
    if (/^https:\/\//i.test(raw) && !/localhost|127\.0\.0\.1/.test(raw)) {
      if (!/res\.cloudinary\.com/i.test(raw)) return raw;
      // Cloudinary apagado o bloqueado (401): se sube de nuevo la copia de este disco
      const kind = /\.(jpe?g|png|webp|gif)(\?|$)/i.test(raw) ? 'image' : (/\/video\/upload\/|\.(mp4|mov|m4v|webm)(\?|$)/i.test(raw) ? 'video' : 'image');
      if (cloudinaryOff) {
        local = localCopyForCloudUrl(raw, { kind });
        if (!local) return raw; // sin copia: se intenta con el link tal cual
      } else {
        if (!(await cloudinaryUrlIsDenied(raw))) return raw;
        local = localCopyForCloudUrl(raw, { kind });
        if (!local) throw new Error('Cloudinary bloqueó la cuenta y esta foto/video no tiene copia en esta PC.');
      }
    } else {
      local = resolveLocalMediaFile(raw);
    }
    if (!local || !fs.existsSync(local)) throw new Error(`No encuentro el archivo para subir: ${raw.slice(0, 80)}`);
    const isVideo = /\.(mp4|mov|m4v|webm)$/i.test(local);
    // Videos en VP9 (export de la Fábrica) o demasiado pesados: se pasan a H.264. Para Drive el tope es alto
    // (se cuida la calidad); recién si hay que caer en Cloudinary se achica a menos de 100 MB.
    const source = local;
    const log = m => console.log(`[PUBLICAR] ${m}`);
    if (isVideo) local = (await ensurePublishableVideo(source, { maxBytes: publishMaxBytes(postType, { viaCloud }), log })).path;
    const name = path.basename(local);
    // Primero el Drive de la agencia (carpeta pública que se limpia sola); si falla y está prendido, Cloudinary
    try {
      const drive = await uploadToPublicDrive(local);
      console.log(`[PUBLICAR] "${name}" subido a Google Drive para publicar.`);
      return drive.url;
    } catch (e) {
      if (cloudinaryOff) throw new Error(`Google Drive no tomó "${name}": ${e.message}`);
      console.warn(`[PUBLICAR] Drive no tomó "${name}" (${e.message}); pruebo Cloudinary.`);
    }
    if (isVideo) local = (await ensurePublishableVideo(source, { log })).path;
    const size = fs.statSync(local).size;
    if (size > (isVideo ? 100 : 10) * 1024 * 1024) throw new Error(`"${name}" pesa ${Math.round(size / 1048576)} MB: el límite gratis de Cloudinary es ${isVideo ? 100 : 10} MB.`);
    const up = await uploadToCloudinaryWithFailover({
      file: new Blob([fs.readFileSync(local)]),
      filename: name,
      resourceType: isVideo ? 'video' : 'image',
      folder: 'karen-studio/publicar'
    });
    if (!up?.url) throw new Error(`Cloudinary no aceptó "${name}": ${up?.error || up?.status || 'sin respuesta'}`);
    return up.url;
  }
  return { isIgBrowserBotsSuspended, isApiOnlyClient, spawnTikTokPublisherForPost, ensurePublicMediaUrl, shouldPublishViaApi, pickStoryMusicByNiche, controlOn, tiktokSessionFileFor, markTikTokConnection, tiktokSessionFileHasLogin, spawnTikTokBot };
}
