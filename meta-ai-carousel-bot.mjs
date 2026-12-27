#!/usr/bin/env node
/**
 * meta-ai-carousel-bot.mjs — Genera carruseles editoriales en cuadrícula 2×2 en meta.ai
 * usando el perfil real de Google Chrome de cada cliente (KS-<usuario>) vía Playwriter.
 *
 * Usa EXACTAMENTE el mismo método de hoja 2×2 + recorte automático 1080×1350 que ChatGPT:
 *   - 1 imagen de Meta AI = 4 placas ordenadas (1..4).
 *   - 2 imágenes de Meta AI = 8 placas ordenadas (1..8).
 *   - Ignora imágenes del feed "Descubrir" (solo toma imágenes generadas DESPUÉS de nuestro prompt).
 *
 * Uso:
 *   node meta-ai-carousel-bot.mjs --job=<archivo.json> --account=<usuario_ig>
 *
 * Códigos de salida:
 *   0 = OK (>=2 placas) · 1 = error · 2 = falta iniciar sesión · 3 = límite diario
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { buildGridSheetPrompt, parseChatgptBotStdout, parseChatgptLimitLine } from './chatgpt-carousel-bot.mjs';
import { splitCarouselGridSheet } from './carousel-grid-splitter.mjs';

export const META_CAROUSEL_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2, LIMIT: 3 };
const META_URL = process.env.META_AI_URL || 'https://www.meta.ai/';
const IMAGE_TIMEOUT_MS = Number(process.env.META_IMAGE_TIMEOUT_MS) || 3 * 60_000;
const LOGIN_WAIT_MS = Number(process.env.META_LOGIN_WAIT_MS) || 5 * 60_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => console.log(m);

export const META_CAROUSEL_LIMIT_RE = /(alcanzaste|llegaste|superaste)[^.]{0,45}l[ií]mite|l[ií]mite (diario|de (hoy|generaci|im[aá]genes))|daily limit|reached (your|the) limit|limit reached|try again (tomorrow|later)|volv[eé] a intentarlo (ma[ñn]ana|m[aá]s tarde)|no pod[eé]s (crear|generar) m[aá]s/i;

export { parseChatgptBotStdout as parseMetaCarouselStdout, parseChatgptLimitLine as parseMetaCarouselLimitLine };

function str(v, max = 300) {
  return v == null || typeof v === 'object' ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max);
}

function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--([^=]+)=(.*)$/s);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const COMPOSER_SEL = 'textarea[placeholder*="Pregunta" i], textarea[placeholder*="Ask" i], textarea[placeholder*="Imagin" i], textarea, div[contenteditable="true"][role="textbox"], div[contenteditable="true"]';
const LOGIN_BTN_SEL = 'header a:has-text("Iniciar sesión"), header button:has-text("Iniciar sesión"), header a:has-text("Log in"), header button:has-text("Log in"), nav a:has-text("Iniciar sesión"), nav button:has-text("Iniciar sesión"), nav a:has-text("Log in"), nav button:has-text("Log in"), [role="dialog"] button:has-text("Iniciar sesión"), [role="dialog"] button:has-text("Log in")';

async function findVisibleComposer(page, timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const loc = page.locator(COMPOSER_SEL);
    const n = await loc.count().catch(() => 0);
    for (let i = 0; i < n; i++) {
      const el = loc.nth(i);
      const vis = await el.isVisible().catch(() => false);
      if (vis) return el;
    }
    await sleep(300);
  }
  return null;
}

async function anyVisible(loc) {
  const n = await loc.count().catch(() => 0);
  for (let i = 0; i < n; i++) {
    if (await loc.nth(i).isVisible().catch(() => false)) return true;
  }
  return false;
}

async function isLoggedIn(page) {
  const box = await findVisibleComposer(page, 2000);
  if (!box) return false;
  const loginVisible = await anyVisible(page.locator(LOGIN_BTN_SEL));
  if (!loginVisible) return true;
  // Si hay botón/avatar de perfil visible en header/nav, ya está logueado
  const hasProfile = await anyVisible(page.locator('[aria-label*="Perfil" i], [aria-label*="Profile" i], [aria-label*="Cuenta" i], [aria-label*="Account" i], [title*="Perfil" i], [title*="Profile" i], header img, nav img'));
  return hasProfile;
}

async function detectChallenge(page) {
  const text = await page.evaluate(() => (document.body?.innerText || '').slice(0, 1500)).catch(() => '');
  return /verify you are human|checking your browser|just a moment|cloudflare/i.test(text);
}

/**
 * Solo imágenes grandes ubicadas DESPUÉS de nuestro último prompt en la conversación,
 * evitando tomar imágenes del feed "Descubrir" de Meta AI.
 */
async function listGeneratedImagesAfter(page, snippet = '') {
  return page.evaluate((anchorText) => {
    let imgs = [...document.querySelectorAll('img')];
    if (anchorText) {
      const nodes = [...document.querySelectorAll('div, p, span')].filter(el =>
        (el.innerText || '').replace(/\s+/g, ' ').trim().startsWith(anchorText) && el.children.length <= 3
      );
      const anchor = nodes[nodes.length - 1];
      if (!anchor) return [];
      imgs = imgs.filter(img => anchor.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING);
    }
    return imgs
      .filter(img => {
        const w = img.naturalWidth || img.width || 0;
        const h = img.naturalHeight || img.height || 0;
        const src = String(img.currentSrc || img.src || '');
        if (!src || /^data:image\/svg/i.test(src)) return false;
        return w >= 400 && h >= 400;
      })
      .map(img => String(img.currentSrc || img.src || ''));
  }, snippet).catch(() => []);
}

async function sendMessage(page, text) {
  const box = await findVisibleComposer(page, 25_000);
  if (!box) throw new Error('No encontré el cuadro de texto visible en meta.ai.');
  await box.scrollIntoViewIfNeeded().catch(() => {});
  await box.click({ timeout: 5000 }).catch(() => {});
  await box.focus().catch(() => {});
  await sleep(250);
  const isTextarea = await box.evaluate(el => el.tagName === 'TEXTAREA' || el.tagName === 'INPUT').catch(() => false);
  if (isTextarea) {
    await box.fill(text, { timeout: 8000 }).catch(async () => {
      await page.keyboard.press('Control+A').catch(() => {});
      await page.keyboard.press('Backspace').catch(() => {});
      await page.keyboard.insertText(text);
    });
  } else {
    await page.keyboard.press('Control+A').catch(() => {});
    await page.keyboard.press('Backspace').catch(() => {});
    await page.keyboard.insertText(text);
  }
  await sleep(350);
  // Confirmar que el texto completo entró antes de enviar; si falló, limpiar y reintentar sin truncar
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  const targetNorm = norm(text);
  let typed = norm(await box.evaluate(el => el.value ?? el.innerText ?? el.textContent ?? '').catch(() => ''));
  if (typed.length < Math.floor(targetNorm.length * 0.85)) {
    await box.click({ timeout: 5000 }).catch(() => {});
    if (isTextarea) await box.fill('').catch(() => {});
    else {
      await page.keyboard.press('Control+A').catch(() => {});
      await page.keyboard.press('Backspace').catch(() => {});
    }
    await page.keyboard.insertText(text);
    await sleep(400);
    typed = norm(await box.evaluate(el => el.value ?? el.innerText ?? el.textContent ?? '').catch(() => ''));
    if (typed.length < Math.min(20, targetNorm.length)) {
      throw new Error('No se pudo escribir el prompt completo en el cuadro de meta.ai.');
    }
  }
  const send = page.locator('button[aria-label="Enviar"], button[aria-label="Send"], button[aria-label*="Enviar mensaje" i], button[aria-label*="Send message" i], button[type="submit"]').last();
  if (await send.isVisible().catch(() => false) && await send.isEnabled().catch(() => false)) {
    await send.click();
  } else {
    await page.keyboard.press('Enter');
  }
  await sleep(800);
}

async function waitForNewImage(page, seen, sentText = '') {
  const snippet = sentText.replace(/\s+/g, ' ').trim().slice(0, 36);
  const start = Date.now();
  let polls = 0;
  while (Date.now() - start < IMAGE_TIMEOUT_MS) {
    polls++;
    const tail = await page.evaluate(() => (document.body?.innerText || '').slice(-1200)).catch(() => '');
    if (META_CAROUSEL_LIMIT_RE.test(tail)) {
      return { limit: tail.match(META_CAROUSEL_LIMIT_RE)?.[0] || 'Límite diario alcanzado en Meta AI.' };
    }
    let urls = await listGeneratedImagesAfter(page, snippet);
    // Si Meta AI reformatea el texto del prompt y no coincide el ancla tras 4 intentos, comparar contra `seen`
    if (!urls.length && polls >= 4) {
      urls = await listGeneratedImagesAfter(page, '');
    }
    const fresh = urls.find(u => !seen.has(u));
    if (fresh) {
      await sleep(1800);
      return { url: fresh };
    }
    await sleep(3000);
  }
  return null;
}

async function saveImageFromPage(page, context, imgUrl, outFile) {
  if (String(imgUrl).startsWith('data:image/')) {
    const buf = Buffer.from(String(imgUrl).split(',')[1] || '', 'base64');
    fs.writeFileSync(outFile, buf);
    return buf.length;
  }
  const b64 = await page.evaluate(async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const blob = await r.blob();
    if (blob.type && !blob.type.startsWith('image/')) throw new Error(`Tipo inválido: ${blob.type}`);
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || '').split(',')[1] || '');
      fr.onerror = () => reject(new Error('No se pudo leer la imagen'));
      fr.readAsDataURL(blob);
    });
  }, imgUrl).catch(() => null);

  if (b64) {
    const buf = Buffer.from(b64, 'base64');
    if (buf.length >= 15_000) {
      fs.writeFileSync(outFile, buf);
      return buf.length;
    }
  }
  const resp = await context.request.get(imgUrl, { timeout: 30_000 });
  if (!resp.ok()) throw new Error(`HTTP ${resp.status()} descargando la imagen`);
  const ctype = String(resp.headers()['content-type'] || '').toLowerCase();
  if (ctype && !ctype.startsWith('image/')) throw new Error(`Respuesta no es imagen (${ctype})`);
  const buf = await resp.body();
  if (buf.length < 15_000) throw new Error('La imagen descargada es demasiado chica.');
  fs.writeFileSync(outFile, buf);
  return buf.length;
}

export async function runMetaAiCarouselBot(opts = {}) {
  const job = JSON.parse(fs.readFileSync(opts.job, 'utf8'));
  fs.mkdirSync(job.outDir, { recursive: true });
  const sheets = Array.isArray(job.sheets) && job.sheets.length
    ? job.sheets
    : [{
        sheetIndex: 1,
        gridPrompt: buildGridSheetPrompt({
          sheetIndex: 1,
          totalSheets: 1,
          totalSlides: 4,
          slides: (job.slides || []).slice(0, 4),
          businessName: job.clientName,
          niche: job.niche
        }),
        slides: (job.slides || []).slice(0, 4)
      }];

  const account = String(opts.account || '').replace(/^@/, '').trim();
  if (!account) {
    log('❌ Falta el @usuario del cliente para abrir su perfil de Chrome (KS-<usuario>).');
    return META_CAROUSEL_EXIT.ERROR;
  }

  const { chromium } = await import('@xmorse/playwright-core');
  const { ensurePlaywriterReady, acquireChromeTurn, getPlaywriterCdpUrl, trackOpenedTabs, closeChromeAfterTask } = await import('./playwriter-helper.mjs');
  const releaseTurn = await acquireChromeTurn(`meta-carousel @${account}`, { log });
  let browser = null;
  let tracker = null;
  let keepLoginTab = null;
  let context;
  let page;
  try {
    await ensurePlaywriterReady({ log, account });
    const cdpUrl = await getPlaywriterCdpUrl({ account, log });
    browser = await chromium.connectOverCDP(cdpUrl);
    context = browser.contexts()[0];
    if (!context) throw new Error('No encontré la ventana de Chrome del perfil del cliente.');
    tracker = trackOpenedTabs(context);
    page = await context.newPage();
    log(`🪟 Usando el perfil de Chrome del cliente (KS-${account}) para Meta AI.`);
  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
    throw err;
  }

  let savedSlides = 0;
  try {
    await page.goto(META_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await sleep(3000);
    const challenge = await detectChallenge(page);
    const logged = !challenge && await isLoggedIn(page);
    if (!logged) {
      log(challenge
        ? `🔐 Meta AI pidió verificación humana en el perfil KS-${account}. Completala manualmente y volvé a intentar.`
        : `🔐 El perfil KS-${account} no tiene sesión en meta.ai. Iniciá sesión en esa ventana (espero ${Math.round(LOGIN_WAIT_MS / 60_000)} min).`);
      await page.bringToFront().catch(() => {});
      const until = Date.now() + LOGIN_WAIT_MS;
      let ready = false;
      while (Date.now() < until) {
        await sleep(3500);
        // Buscar la pestaña activa de meta.ai por si el login abrió popup o redirigió
        const metaPages = context.pages().filter(p => /meta\.ai/i.test(String(p.url() || '')));
        for (const mp of metaPages) {
          if (!(await detectChallenge(mp)) && await isLoggedIn(mp)) {
            page = mp;
            ready = true;
            break;
          }
        }
        if (ready) break;
      }
      if (!ready) {
        keepLoginTab = page;
        return META_CAROUSEL_EXIT.NEEDS_LOGIN;
      }
      log('✅ Sesión de Meta AI lista: queda guardada en el perfil del cliente.');
    }

    const seen = new Set(await listGeneratedImagesAfter(page, ''));
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      const sheetNum = Number(sheet.sheetIndex) || (i + 1);
      const prompt = `Imaginá y creá una imagen: ${sheet.gridPrompt}`;
      log(`✨ Generando hoja editorial 2×2 (${sheetNum}/${sheets.length}) en Meta AI...`);
      await sendMessage(page, prompt);
      const got = await waitForNewImage(page, seen, prompt);
      if (got?.limit) {
        console.log(`LIMIT:${JSON.stringify({ message: got.limit })}`);
        log(`🛑 Meta AI alcanzó el límite diario después de ${savedSlides} placa(s).`);
        return META_CAROUSEL_EXIT.LIMIT;
      }
      if (!got?.url) {
        log(`⚠️ No llegó a tiempo la hoja 2×2 #${sheetNum} de Meta AI.`);
        break;
      }
      seen.add(got.url);
      const sheetFile = path.join(job.outDir, `meta-sheet-${sheetNum}.png`);
      try {
        await saveImageFromPage(page, context, got.url, sheetFile);
        const cutSlides = await splitCarouselGridSheet(sheetFile, job.outDir, {
          startIndex: (sheetNum - 1) * 4 + 1
        });
        for (const cut of cutSlides) {
          const meta = (sheet.slides || [])[cut.slide - ((sheetNum - 1) * 4 + 1)] || {};
          savedSlides++;
          console.log(`IMAGE:${JSON.stringify({
            slide: cut.slide,
            file: cut.file,
            headline: str(meta.headline, 120),
            sizeBytes: cut.sizeBytes
          })}`);
        }
        log(`✂️ Hoja Meta AI ${sheetNum} recortada en ${cutSlides.length} placas 1080×1350 en orden exacto.`);
      } catch (err) {
        log(`⚠️ Error descargando/recortando hoja ${sheetNum} de Meta AI: ${err.message}`);
      }
      if (i + 1 < sheets.length) await sleep(4000);
    }
    log(`✅ Carrusel Meta AI terminado: ${savedSlides} placa(s) listas.`);
    return savedSlides >= 2 ? META_CAROUSEL_EXIT.OK : META_CAROUSEL_EXIT.ERROR;
  } finally {
    if (page && page !== keepLoginTab) await page.close().catch(() => {});
    if (tracker) {
      if (keepLoginTab) tracker.opened.delete(keepLoginTab);
      await tracker.closeAll().catch(() => {});
    }
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
    if (!keepLoginTab) await closeChromeAfterTask(log);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMetaAiCarouselBot(parseArgs())
    .then(code => { process.exitCode = code; })
    .catch(err => { console.error(`❌ Meta AI Carousel Bot: ${err.message}`); process.exitCode = META_CAROUSEL_EXIT.ERROR; });
}
