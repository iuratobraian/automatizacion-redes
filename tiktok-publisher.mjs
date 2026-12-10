/**
 * Bot de TikTok de Karen Studio.
 *
 * Usa el MISMO perfil de navegador persistente que los bots de Instagram del cliente, así la
 * sesión de TikTok queda guardada en el perfil y además se respalda en
 * .agent/tiktok_auth_<cuenta>.json (igual que instagram_auth_<cuenta>.json).
 *
 * Modos:
 *   --mode=check    → sólo verifica si hay sesión iniciada en TikTok (sale 0 = sí, 2 = no).
 *   --mode=publish  → sube un video a TikTok Studio, escribe el texto, publica y confirma.
 *
 * Códigos de salida: 0 = OK · 1 = error · 2 = falta iniciar sesión en TikTok.
 *
 * Ejemplo:
 *   node tiktok-publisher.mjs --mode=publish --account=marca --profile-dir=.agent/browser-profiles/cli_1 \
 *        --tiktok-session-file=.agent/tiktok_auth_marca.json --media=https://.../video.mp4 --caption="Hola"
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { launchClientBrowserContext } from './browser-profile-resolver.mjs';
import { CLIENT_UPLOADS_DIR, DATA_DIR } from './agency-manager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const execFileAsync = promisify(execFile);
const TMP_DIR = path.join(DATA_DIR, 'tmp-media');
const UPLOAD_URL = 'https://www.tiktok.com/tiktokstudio/upload?lang=es';

export const TIKTOK_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2 };

function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--([^=]+)(?:=([\s\S]*))?$/);
    if (m) out[m[1]] = m[2] === undefined ? true : m[2];
  }
  return out;
}

const log = (...m) => console.log(...m);

async function hasTikTokSession(context) {
  const cookies = await context.cookies('https://www.tiktok.com/').catch(() => []);
  return cookies.some(c => (c.name === 'sessionid' || c.name === 'sessionid_ss') && c.value);
}

async function seedTikTokCookies(context, sessionFile) {
  if (!sessionFile || !fs.existsSync(sessionFile)) return;
  if (await hasTikTokSession(context)) return;
  try {
    const parsed = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
    const cookies = (parsed?.cookies || []).filter(c => /tiktok\.com$/i.test(String(c.domain || '').replace(/^\./, '')));
    if (cookies.length) await context.addCookies(cookies);
  } catch {}
}

async function saveTikTokSession(context, sessionFile) {
  if (!sessionFile) return;
  try {
    fs.mkdirSync(path.dirname(sessionFile), { recursive: true });
    await context.storageState({ path: sessionFile });
  } catch {}
}

/** Descarga el video si es una URL y lo deja en MP4 (TikTok no acepta webm). */
async function prepareLocalVideo(media) {
  if (!media) throw new Error('Falta el video a publicar (--media).');
  fs.mkdirSync(TMP_DIR, { recursive: true });
  let localPath = media;
  if (/^https?:\/\//i.test(media)) {
    log(`⬇️ Descargando video: ${media}`);
    const resp = await fetch(media);
    if (!resp.ok) throw new Error(`No se pudo descargar el video (${resp.status}).`);
    const ext = (media.split('?')[0].match(/\.(mp4|mov|webm|m4v|mkv)$/i)?.[0] || '.mp4').toLowerCase();
    localPath = path.join(TMP_DIR, `tt_${Date.now()}${ext}`);
    fs.writeFileSync(localPath, Buffer.from(await resp.arrayBuffer()));
  } else if (media.startsWith('/agency-uploads/') || media.startsWith('/media/')) {
    const guess = media.startsWith('/agency-uploads/')
      ? path.join(CLIENT_UPLOADS_DIR, media.replace(/^\/agency-uploads\//, ''))
      : path.join(__dirname, media.replace(/^\//, ''));
    if (fs.existsSync(guess)) localPath = guess;
  }
  if (!fs.existsSync(localPath)) throw new Error(`No existe el video: ${localPath}`);
  if (/\.(webm|mkv|m4v)$/i.test(localPath)) {
    const mp4 = path.join(TMP_DIR, `tt_${Date.now()}.mp4`);
    log('🎬 Convirtiendo a MP4 para TikTok...');
    await execFileAsync('ffmpeg', ['-y', '-i', localPath, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', mp4], { timeout: 300_000 });
    localPath = mp4;
  }
  return localPath;
}

async function dismissPopups(page) {
  for (const txt of ['Aceptar todo', 'Accept all', 'Permitir todas', 'Entendido', 'Got it', 'Ahora no', 'Not now', 'Cancelar']) {
    const btn = page.locator(`button:has-text("${txt}")`).first();
    if (await btn.isVisible().catch(() => false)) await btn.click().catch(() => {});
  }
}

async function waitForUploadReady(page, timeoutMs = 300_000) {
  const start = Date.now();
  const postBtn = page.locator('button[data-e2e="post_video_button"], button:has-text("Publicar"), button:has-text("Post")').first();
  while (Date.now() - start < timeoutMs) {
    await dismissPopups(page);
    const body = (await page.locator('body').innerText().catch(() => '')) || '';
    if (/no se pudo cargar|upload failed|error al subir/i.test(body)) throw new Error('TikTok rechazó el archivo al subirlo.');
    const uploaded = /Cargado|Subido|Uploaded|\d+(\.\d+)?\s*(MB|KB)\s*\/?\s*\d/i.test(body) && !/Cargando|Uploading|\d{1,2}%/i.test(body);
    const enabled = await postBtn.isEnabled().catch(() => false);
    if (uploaded && enabled) return;
    await page.waitForTimeout(2000);
  }
  throw new Error('El video no terminó de procesarse en TikTok a tiempo (5 min).');
}

async function writeCaption(page, caption) {
  if (!caption) return;
  const box = page.locator('.public-DraftEditor-content, div[contenteditable="true"]').first();
  await box.waitFor({ state: 'visible', timeout: 30_000 });
  await box.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  // Se escribe por líneas para que los saltos de línea y #hashtags queden bien.
  const lines = String(caption).slice(0, 2200).split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]) await page.keyboard.insertText(lines[i]);
    if (i < lines.length - 1) await page.keyboard.press('Shift+Enter');
  }
  await page.keyboard.press('Escape').catch(() => {}); // cierra sugerencias de hashtags
  log('✍️ Texto escrito.');
}

async function clickPublish(page) {
  const btn = page.locator('button[data-e2e="post_video_button"]').first();
  if (await btn.isVisible().catch(() => false)) await btn.click();
  else await page.locator('button:has-text("Publicar"), button:has-text("Post")').last().click();
  // Algunas cuentas muestran una confirmación extra ("Publicar ahora").
  await page.waitForTimeout(2500);
  const confirm = page.locator('button:has-text("Publicar ahora"), button:has-text("Post now")').first();
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
}

async function waitForPublished(page, timeoutMs = 120_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (/tiktokstudio\/content|\/manage/i.test(page.url())) return true;
    const body = (await page.locator('body').innerText().catch(() => '')) || '';
    if (/se public[óo]|video publicado|your video (has been|is being) (uploaded|posted)|publicado/i.test(body)) return true;
    if (/no se pudo publicar|couldn.t post|failed to post/i.test(body)) throw new Error('TikTok informó que no pudo publicar el video.');
    await page.waitForTimeout(2000);
  }
  return false;
}

async function findLatestVideoUrl(page, account) {
  if (!account) return '';
  try {
    await page.goto(`https://www.tiktok.com/@${account.replace(/^@/, '')}`, { waitUntil: 'domcontentloaded', timeout: 40_000 });
    await page.waitForTimeout(4000);
    return await page.locator('a[href*="/video/"]').first().getAttribute('href') || '';
  } catch { return ''; }
}

export async function runTikTokBot(opts) {
  const mode = opts.mode === 'check' ? 'check' : 'publish';
  const cfg = {
    profileDir: path.resolve(opts['profile-dir'] || path.join(DATA_DIR, 'browser-profiles', opts['client-id'] || 'default')),
    profileName: opts['profile-name'] || '',
    executablePath: opts['executable-path'] || '',
    sessionFile: '' // las cookies de IG no se siembran acá
  };
  const sessionFile = opts['tiktok-session-file'] || '';
  const headless = mode === 'check' || opts.headless === true || opts.headless === '1';

  const { context, page } = await launchClientBrowserContext(cfg, { headless });
  try {
    await seedTikTokCookies(context, sessionFile);
    await page.goto(UPLOAD_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(4000);
    const loggedIn = await hasTikTokSession(context) && !/\/login|passport/i.test(page.url());
    if (!loggedIn) {
      log('🔐 No hay sesión de TikTok en este perfil. Usá "Iniciar sesión TikTok" en el panel.');
      return TIKTOK_EXIT.NEEDS_LOGIN;
    }
    await saveTikTokSession(context, sessionFile);
    if (mode === 'check') {
      log('🟢 Sesión de TikTok activa.');
      return TIKTOK_EXIT.OK;
    }

    const video = await prepareLocalVideo(opts.media);
    await dismissPopups(page);
    const input = page.locator('input[type="file"]').first();
    await input.waitFor({ state: 'attached', timeout: 45_000 });
    await input.setInputFiles(video);
    log(`📤 Video cargado: ${path.basename(video)} — esperando que TikTok lo procese...`);
    await waitForUploadReady(page);
    await writeCaption(page, opts.caption || '');
    await page.waitForTimeout(1500);
    log('🚀 Publicando...');
    await clickPublish(page);
    const ok = await waitForPublished(page);
    if (!ok) throw new Error('No apareció la confirmación de publicación de TikTok. Revisá la cuenta antes de reintentar.');
    await saveTikTokSession(context, sessionFile);
    const href = await findLatestVideoUrl(page, opts['tiktok-handle'] || opts.account);
    if (href) log(`Enlace del post: ${href.startsWith('http') ? href : `https://www.tiktok.com${href}`}`);
    log('🎉 Publicado en TikTok.');
    return TIKTOK_EXIT.OK;
  } finally {
    await saveTikTokSession(context, sessionFile);
    await context.close().catch(() => {});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runTikTokBot(parseArgs())
    .then(code => process.exit(code))
    .catch(err => { console.error(`❌ TikTok: ${err.message}`); process.exit(TIKTOK_EXIT.ERROR); });
}
