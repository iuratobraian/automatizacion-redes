/**
 * Bot de YouTube Shorts de Karen Studio.
 *
 * Usa Playwriter y TU Chrome (el que ya tiene YouTube Studio iniciado): no guarda cookies ni contraseñas.
 * Sube un video vertical con título, descripción y #Shorts, lo deja Público y devuelve el enlace del Short.
 *
 * Modos:
 *   --mode=check    → sólo verifica que algún Chrome conectado tenga YouTube Studio iniciado.
 *   --mode=publish  → sube --video con --title y --description.
 *
 * Avisa por stdout con líneas «YOUTUBE:{json}» (type: 'publicado' con url, o 'error' con message).
 * Códigos de salida: 0 = OK · 1 = error · 2 = falta iniciar sesión en YouTube.
 *
 * Ejemplo:
 *   node youtube-publisher.mjs --mode=publish --video=media/historias-animadas/c1/h1/reel.mp4 --title="La panadería" --description="..."
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const YOUTUBE_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2 };
export const STUDIO_HOME = 'https://studio.youtube.com/';
const UPLOAD_URL = 'https://www.youtube.com/upload';
const TITLE_MAX = 100;
const DESC_MAX = 4900;

const SEL = {
  fileInput: 'input[type="file"]',
  title: '#title-textarea #textbox',
  description: '#description-textarea #textbox',
  notForKids: 'tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"], [name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]',
  next: '#next-button',
  publicRadio: 'tp-yt-paper-radio-button[name="PUBLIC"], [name="PUBLIC"]',
  done: '#done-button',
  videoLink: '.video-url-fadeable a, ytcp-video-share-dialog a[href*="youtu"]',
  progress: 'ytcp-video-upload-progress, .progress-label',
  published: 'ytcp-video-share-dialog, ytcp-uploads-still-processing-dialog'
};

export function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--([^=]+)(?:=([\s\S]*))?$/);
    if (m) out[m[1]] = m[2] === undefined ? true : m[2];
  }
  return out;
}

/** Título (≤100, con #Shorts y sin «<>», que YouTube rechaza) y descripción (con #Shorts). */
export function buildMetadata({ title = '', description = '' } = {}) {
  const clean = s => String(s ?? '').replace(/[<>]/g, '').replace(/[ \t]+/g, ' ').trim();
  let t = clean(title).replace(/\s+/g, ' ') || 'Nuevo capítulo';
  const tag = ' #Shorts';
  if (!/#shorts\b/i.test(t)) t = t.length + tag.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - tag.length).trim()}${tag}` : `${t}${tag}`;
  t = t.slice(0, TITLE_MAX);
  let d = clean(description).slice(0, DESC_MAX);
  if (!/#shorts\b/i.test(d)) d = d ? `${d}\n\n#Shorts` : '#Shorts';
  return { title: t, description: d };
}

/** Normaliza el enlace del video a https://youtube.com/shorts/<id> ('' si no se reconoce). */
export function shortUrlFrom(href) {
  const s = String(href || '');
  const m = s.match(/youtube\.com\/shorts\/([\w-]{6,})/) || s.match(/youtu\.be\/([\w-]{6,})/) || s.match(/[?&]v=([\w-]{6,})/);
  return m ? `https://youtube.com/shorts/${m[1]}` : '';
}

export const eventLine = (type, data = {}) => `YOUTUBE:${JSON.stringify({ type, ...data })}`;
const emit = (type, data) => console.log(eventLine(type, data));

/** Lee las líneas «YOUTUBE:{json}» de una salida (lo usa quien lanza el bot). */
export function parseEventLine(line) {
  const s = String(line || '').trim();
  if (!s.startsWith('YOUTUBE:')) return null;
  try { return JSON.parse(s.slice(8)); } catch { return null; }
}

const isLoginUrl = url => /accounts\.google\.com|\/signin|ServiceLogin/i.test(String(url || ''));

/**
 * Abre YouTube Studio en el primer Chrome conectado a Playwriter que tenga sesión.
 * Se prueba primero el perfil personal (sin email visible), igual que el bot de Flow.
 */
export async function openStudio({ log = console.log } = {}) {
  const { chromium } = await import('@xmorse/playwright-core');
  const h = await import('./playwriter-helper.mjs');
  const { getCdpUrl } = await import('playwriter');
  // Sin Playwriter o sin Chrome conectado es una pausa (como falta de sesión), no un error del video.
  await h.ensurePlaywriterReady({ log }).catch(err => { throw Object.assign(err, { code: YOUTUBE_EXIT.NEEDS_LOGIN }); });
  const release = await h.acquireChromeTurn('youtube-shorts', { log });
  try {
    const st = await h.daemonStatus();
    const rank = e => (!e.profile?.email ? 0 : 1);
    let sawLogin = false;
    for (const ext of [...st.extensions].sort((a, b) => rank(a) - rank(b))) {
      const browser = await chromium.connectOverCDP(getCdpUrl({ extensionId: ext.extensionId })).catch(() => null);
      if (!browser) continue;
      const context = browser.contexts()[0];
      const tracker = context ? h.trackOpenedTabs(context) : null;
      const page = context ? await context.newPage().catch(() => null) : null;
      if (page) {
        await page.goto(STUDIO_HOME, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
        await page.waitForTimeout(4000);
        if (!isLoginUrl(page.url()) && /studio\.youtube\.com/.test(page.url())) {
          const close = async () => {
            await page.close().catch(() => {});
            await tracker?.closeAll().catch(() => {});
            await browser.close().catch(() => {});
            release();
          };
          return { page, close };
        }
        sawLogin = true;
        await page.close().catch(() => {});
      }
      await tracker?.closeAll().catch(() => {});
      await browser.close().catch(() => {});
    }
    release();
    const err = new Error(sawLogin
      ? 'Tu Chrome no tiene YouTube Studio iniciado. Entrá a studio.youtube.com con el canal y reintentá.'
      : 'No encontré ningún Chrome conectado a Playwriter. Abrí Chrome y activá Playwriter.');
    err.code = YOUTUBE_EXIT.NEEDS_LOGIN;
    throw err;
  } catch (err) {
    release();
    throw err;
  }
}

/** Escribe en las cajas «contenteditable» de Studio (borra lo que puso YouTube, p. ej. el nombre del archivo). */
async function typeInto(page, selector, text) {
  const box = page.locator(selector).first();
  await box.waitFor({ state: 'visible', timeout: 60_000 });
  await box.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]) await page.keyboard.insertText(lines[i]);
    if (i < lines.length - 1) await page.keyboard.press('Shift+Enter');
  }
}

async function clickIfVisible(page, selector) {
  const el = page.locator(selector).first();
  if (await el.isVisible().catch(() => false)) { await el.click().catch(() => {}); return true; }
  return false;
}

/** Espera a que la subida termine (no el procesamiento en HD, que YouTube hace después). */
async function waitForUpload(page, { timeoutMs = 15 * 60_000, log = console.log } = {}) {
  const start = Date.now();
  let lastLog = 0;
  while (Date.now() - start < timeoutMs) {
    const txt = (await page.locator(SEL.progress).first().innerText().catch(() => '')) || '';
    if (/no se pudo|error|failed|rechaz|demasiado largo|too long/i.test(txt)) throw new Error(`YouTube rechazó el video: ${txt.slice(0, 160)}`);
    if (/subida completa|upload complete|comprobaciones completas|checks complete/i.test(txt)) return;
    if (/procesando|processing|se procesar/i.test(txt) && !/\d{1,3}\s?%/.test(txt)) return;
    if (Date.now() - lastLog > 20_000) { lastLog = Date.now(); log(`⏳ YouTube sigue subiendo el video (${Math.round((Date.now() - start) / 1000)} s)… ${txt.slice(0, 60)}`); }
    await page.waitForTimeout(2000);
  }
  throw new Error('El video no terminó de subir a YouTube a tiempo (15 min).');
}

/**
 * Estado de las comprobaciones de YouTube (derechos de autor, normas) según el texto del pie del cuadro de subida.
 * 'checking' mientras dice «Comprobando 9 %…»; 'done' cuando terminó o Studio ya no lo muestra.
 */
export function checksState(txt) {
  const s = String(txt || '');
  if (/comprobaciones completadas|checks complete/i.test(s)) return 'done';
  return /comprobando|checking/i.test(s) ? 'checking' : 'done';
}

/**
 * Espera a que terminen las comprobaciones antes de publicar: si se publica antes, YouTube avisa
 * «Aún estamos comprobando tu contenido… puede que se limite o se retire» y el video queda privado.
 */
async function waitForChecks(page, { timeoutMs = 10 * 60_000, log = console.log } = {}) {
  const start = Date.now();
  let lastLog = 0;
  while (Date.now() - start < timeoutMs) {
    const txt = (await page.locator(SEL.progress).first().innerText().catch(() => '')) || '';
    if (checksState(txt) === 'done') {
      if (/derechos de autor|copyright|contenido protegido/i.test(txt)) log(`⚠️ YouTube marcó algo en las comprobaciones: ${txt.slice(0, 120)}`);
      return true;
    }
    if (Date.now() - lastLog > 30_000) { lastLog = Date.now(); log(`🔎 YouTube está comprobando el video antes de publicarlo… ${txt.slice(0, 60)}`); }
    await page.waitForTimeout(5000);
  }
  log('⚠️ Las comprobaciones de YouTube siguen después de 10 min: se publica igual.');
  return false;
}

/** Cuadro «Aún estamos comprobando tu contenido»: se elige «Publicar de todas formas» para que no quede privado. */
async function confirmPublishAnyway(page, { log = console.log } = {}) {
  const name = /^\s*(publicar de todas formas|publish anyway)\s*$/i;
  for (const btn of [page.getByRole('button', { name }).first(), page.getByText(name).first()]) {
    if (await btn.isVisible().catch(() => false)) {
      log('⚠️ YouTube seguía comprobando el video: elijo «Publicar de todas formas».');
      await btn.click().catch(() => {});
      await page.waitForTimeout(2000);
      return true;
    }
  }
  return false;
}

async function readVideoUrl(page) {
  const links = page.locator(SEL.videoLink);
  const n = await links.count().catch(() => 0);
  for (let i = 0; i < n; i++) {
    const el = links.nth(i);
    const url = shortUrlFrom(await el.getAttribute('href').catch(() => '')) || shortUrlFrom(await el.innerText().catch(() => ''));
    if (url) return url;
  }
  return '';
}

/** Sube el video con la página de Studio ya abierta. Devuelve { url }. */
export async function uploadShort(page, { video, title, description, log = console.log }) {
  const meta = buildMetadata({ title, description });
  await page.goto(UPLOAD_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (isLoginUrl(page.url())) throw Object.assign(new Error('YouTube pidió iniciar sesión.'), { code: YOUTUBE_EXIT.NEEDS_LOGIN });
  const input = page.locator(SEL.fileInput).first();
  await input.waitFor({ state: 'attached', timeout: 60_000 });
  await input.setInputFiles(video);
  log(`📤 Video cargado: ${path.basename(video)}`);

  await typeInto(page, SEL.title, meta.title);
  await typeInto(page, SEL.description, meta.description);
  await page.locator(SEL.notForKids).first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
  await clickIfVisible(page, SEL.notForKids);
  log(`✍️ Título: ${meta.title}`);
  // Se espera la subida acá, con la barra de progreso a la vista, antes de pasar de paso.
  await waitForUpload(page, { log });
  const url = await readVideoUrl(page);

  // Detalles → Elementos del video → Comprobaciones → Visibilidad
  const publicRadio = page.locator(SEL.publicRadio).first();
  for (let i = 0; i < 4 && !(await publicRadio.isVisible().catch(() => false)); i++) {
    const next = page.locator(`${SEL.next}:not([disabled]):not([aria-disabled="true"])`).first();
    await next.waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
    await next.click().catch(() => {});
    await page.waitForTimeout(1500);
  }
  await publicRadio.waitFor({ state: 'visible', timeout: 30_000 });
  await publicRadio.click();
  await waitForChecks(page, { log });
  log('🚀 Publicando el Short...');
  await page.locator(SEL.done).first().click();

  // Confirmación: aparece el cuadro «Video publicado» (o «sigue procesándose», que también queda publicado).
  // El aviso «Aún estamos comprobando» se atiende antes: si no, el video queda guardado como privado.
  const start = Date.now();
  while (Date.now() - start < 120_000) {
    if (await confirmPublishAnyway(page, { log })) continue;
    if (await page.locator(SEL.published).first().isVisible().catch(() => false)) {
      return { url: url || await readVideoUrl(page) };
    }
    const body = (await page.locator('body').innerText().catch(() => '')) || '';
    if (/no se pudo publicar|couldn.t publish|error al guardar/i.test(body)) throw new Error('YouTube informó que no pudo publicar el video.');
    await page.waitForTimeout(2000);
  }
  throw new Error('No apareció la confirmación de YouTube. Revisá el canal antes de reintentar.');
}

export async function runYouTubeBot(opts, { open = openStudio, upload = uploadShort, log = console.log } = {}) {
  const mode = opts.mode === 'check' ? 'check' : 'publish';
  let video = '';
  if (mode === 'publish') {
    video = path.resolve(String(opts.video || ''));
    if (!opts.video || !fs.existsSync(video)) throw new Error(`No existe el video: ${opts.video || '(falta --video)'}`);
  }
  let session;
  try { session = await open({ log }); }
  catch (err) {
    if (err.code === YOUTUBE_EXIT.NEEDS_LOGIN) { log(`🔐 ${err.message}`); emit('error', { message: err.message, login: true }); return YOUTUBE_EXIT.NEEDS_LOGIN; }
    throw err;
  }
  try {
    if (mode === 'check') { log('🟢 YouTube Studio con sesión iniciada.'); return YOUTUBE_EXIT.OK; }
    const { url } = await upload(session.page, { video, title: opts.title, description: opts.description, log });
    emit('publicado', { url });
    log(`🎉 Publicado en YouTube Shorts${url ? `: ${url}` : ''}`);
    return YOUTUBE_EXIT.OK;
  } catch (err) {
    if (err.code === YOUTUBE_EXIT.NEEDS_LOGIN) { emit('error', { message: err.message, login: true }); return YOUTUBE_EXIT.NEEDS_LOGIN; }
    throw err;
  } finally {
    // Si Chrome no responde al cerrar, no se queda colgado el bot.
    await Promise.race([session.close().catch(() => {}), new Promise(r => setTimeout(r, 20_000).unref?.())]);
  }
}

/**
 * Lanza este bot en otro proceso (así un cuelgue de Chrome no frena el puente).
 * Devuelve { code, url, error, login }.
 */
export async function spawnYouTubeBot({ video, title = '', description = '' }, { spawnImpl, log = console.log, timeoutMs = 30 * 60_000 } = {}) {
  const run = spawnImpl || (await import('node:child_process')).spawn;
  const script = fileURLToPath(import.meta.url);
  const args = [script, '--mode=publish', `--video=${video}`, `--title=${title}`, `--description=${description}`];
  return new Promise(resolve => {
    const out = { code: YOUTUBE_EXIT.ERROR, url: '', error: '', login: false };
    let child;
    try { child = run('node', args, { cwd: path.dirname(script), env: process.env }); }
    catch (err) { resolve({ ...out, error: `No arrancó el bot de YouTube: ${err.message}` }); return; }
    let buf = '';
    const onData = chunk => {
      buf += chunk.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        const ev = parseEventLine(line);
        if (ev?.type === 'publicado') out.url = shortUrlFrom(ev.url) || '';
        else if (ev?.type === 'error') { out.error = String(ev.message || '').slice(0, 300); out.login = Boolean(ev.login); }
        else if (line) log(`▶️ Shorts: ${line.slice(0, 300)}`);
      }
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    const timer = setTimeout(() => {
      out.error = 'YouTube tardó demasiado: corté el bot. Revisá el canal (puede haber quedado como borrador).';
      child.kill?.('SIGTERM');
      setTimeout(() => child.kill?.('SIGKILL'), 10_000).unref?.();
    }, timeoutMs);
    timer.unref?.();
    child.on('error', err => { clearTimeout(timer); resolve({ ...out, error: `No arrancó el bot de YouTube: ${err.message}` }); });
    child.on('close', code => {
      clearTimeout(timer);
      if (buf.trim()) onData('\n');
      const c = code ?? YOUTUBE_EXIT.ERROR;
      resolve({ ...out, code: c, login: out.login || c === YOUTUBE_EXIT.NEEDS_LOGIN, error: c === YOUTUBE_EXIT.OK ? '' : (out.error || `El bot de YouTube terminó con código ${c}.`) });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runYouTubeBot(parseArgs())
    .then(code => process.exit(code))
    .catch(err => { emit('error', { message: err.message }); console.error(`❌ YouTube: ${err.message}`); process.exit(YOUTUBE_EXIT.ERROR); });
}
