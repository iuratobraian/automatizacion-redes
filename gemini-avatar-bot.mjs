#!/usr/bin/env node
/**
 * gemini-avatar-bot.mjs — Genera videos cortos (~3s) de Avatar Real en Gemini (gemini.google.com)
 * a partir de una foto de perfil y ganchos por nicho, y los descarga como .mp4.
 * ─────────────────────────────────────────────────────────────
 * Corre en el perfil real de Google Chrome del cliente (KS-<usuario>) vía Playwriter: la sesión de Google
 * queda guardada en ese perfil y Gemini conserva el historial de cada cliente. Nunca usa el navegador bot.
 * Si el perfil no tiene sesión en Gemini, deja la pestaña abierta y espera a que inicies sesión ahí.
 *
 * Lo lanza el puente con --job=<archivo.json> --account=<usuario_ig>:
 *   { outDir, photoPath, clientName, niche, pauseMinSec, pauseMaxSec,
 *     hooks: [{ hook, prompt }] }
 *
 * Salida:  VIDEO:{"hook":"...","file":"/ruta.mp4","prompt":"...","sizeBytes":12345}
 *          LIMIT:{"message":"..."}
 * Código:  0 OK · 1 error · 2 falta iniciar sesión en Google/Gemini · 3 límite alcanzado
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const GEMINI_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2, LIMIT: 3 };
const GEMINI_URL = process.env.GEMINI_APP_URL || 'https://gemini.google.com/app';
const VIDEO_TIMEOUT_MS = Number(process.env.GEMINI_VIDEO_TIMEOUT_MS) || 6 * 60_000;
const LOGIN_WAIT_MS = Number(process.env.GEMINI_LOGIN_WAIT_MS) || 5 * 60_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => console.log(m);

// Cómo avisa Gemini que se terminó el cupo de videos (español rioplatense, neutro e inglés). Aviso real del
// 30-dic: «Puedo crear más vídeos en cuanto se restablezca tu límite. Consulta tu uso en Ajustes.» Antes no reconocía
// «Has alcanzado…», «You've reached…» ni «podrás crear más videos mañana»: el bot esperaba los 6 min y decía
// «no llegó a tiempo» en vez de «límite», y el Avatar diario volvía a intentar al rato con el cupo agotado.
export const GEMINI_LIMIT_RE = /(alcanz(aste|ado|ó)|llegaste|llegado|super(aste|ado))[^.]{0,60}l[ií]mite|l[ií]mite (diario|de (generaci|v[ií]deos|uso))|(daily|usage|generation|video) limit|limit (reached|for (today|video))|reached (your|the)[^.]{0,40}limit|try again (tomorrow|later)|come back tomorrow|volv[eé]( a intentarlo)? (ma[ñn]ana|m[aá]s tarde)|vuelve (a intentarlo )?(ma[ñn]ana|m[aá]s tarde)|no (pod[eé]s|puedes|se pueden) (crear|generar) m[aá]s v[ií]deos|(podr[aá]s|puedes|pod[eé]s) (crear|generar) m[aá]s v[ií]deos (ma[ñn]ana|a partir|el|en)|(can'?t|cannot) (create|generate|make) (any )?more videos|more videos (tomorrow|after|on)|quota exceeded|cuota (agotada|excedida)|(restablezca|restablece|reinicie|renueve)[^.]{0,30}l[ií]mite|cuando se restablezca|(crear|generar) m[aá]s v[ií]deos en cuanto|consult[aá] tu uso|limit (resets|is reset)|once your limit/i;
export const GEMINI_REFUSAL_RE = /no puedo crear v[ií]deos de personas reales|i can'?t create videos of real people|no puedo generar este v[ií]deo|violates? (our )?polic/i;
export const GEMINI_NO_PERSON_RE = /es un logotipo|es un logo|logotipo gr[aá]fico|no muestra a ninguna persona|no contiene (a )?(una |ninguna )?persona|no se ve (a )?(una |ninguna )?persona|sin referencia visual|adjunt[aá] una foto real|no es posible generar un v[ií]deo de un presentador|presentador gen[eé]rico|is a logo|does not show (a |any )?person|doesn'?t show (a |any )?person|no person in the image/i;

function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (const a of argv) { const m = a.match(/^--([^=]+)=(.*)$/s); if (m) out[m[1]] = m[2]; }
  return out;
}

const COMPOSER = 'rich-textarea div.ql-editor[contenteditable="true"], rich-textarea div[contenteditable="true"], div[contenteditable="true"][role="textbox"], textarea[aria-label*="prompt" i], textarea[aria-label*="mensaje" i], textarea[aria-label], div[contenteditable="true"]';

async function findVisibleComposer(page, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const loc = page.locator(COMPOSER);
    const count = await loc.count().catch(() => 0);
    for (let k = 0; k < count; k++) {
      const el = loc.nth(k);
      const ok = await el.isVisible().catch(() => false);
      if (ok) return el;
    }
    await sleep(300);
  }
  throw new Error('No encontré el cuadro de texto visible en Gemini para escribir el prompt.');
}

async function readComposerText(box) {
  return box.evaluate(el => (el.value ?? el.innerText ?? el.textContent ?? '').trim()).catch(() => '');
}

async function sendPrompt(page, text) {
  const prompt = String(text || '').trim();
  if (!prompt) throw new Error('El prompt del avatar está vacío.');
  // Esperar a que termine de procesarse la vista previa de la foto antes de escribir
  await sleep(1200);
  const box = await findVisibleComposer(page, 30_000);
  const minExpected = Math.min(20, Math.floor(prompt.length * 0.5));

  const tryInsert = async (mode) => {
    try {
      await box.scrollIntoViewIfNeeded().catch(() => {});
      await box.click({ timeout: 5000 }).catch(() => {});
      await box.focus().catch(() => {});
      if (mode === 'insertText') {
        await page.keyboard.insertText(prompt);
      } else if (mode === 'fill') {
        await box.fill(prompt, { timeout: 8000 });
      } else if (mode === 'execCommand') {
        await box.evaluate((el, value) => {
          el.focus();
          if ('value' in el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) {
            el.value = value;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return;
          }
          const sel = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(el);
          sel.removeAllRanges();
          sel.addRange(range);
          if (!document.execCommand('insertText', false, value)) {
            el.textContent = value;
          }
          el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
        }, prompt);
      }
      await sleep(500);
      const got = await readComposerText(box);
      return got.length >= minExpected;
    } catch {
      return false;
    }
  };

  let inserted = false;
  for (const mode of ['insertText', 'execCommand', 'fill']) {
    if (await tryInsert(mode)) {
      inserted = true;
      break;
    }
    log(`⚠️ Reintentando pegar el prompt en Gemini (método: ${mode})...`);
  }
  if (!inserted) {
    throw new Error('Subí la foto pero no pude escribir el prompt en el cuadro de texto de Gemini.');
  }

  await sleep(600);
  const send = page.locator('button[aria-label*="Enviar"], button[aria-label*="Send"], button.send-button, button[mattooltip*="Enviar"], button[type="submit"]').last();
  if (await send.isVisible().catch(() => false) && await send.isEnabled().catch(() => false)) {
    await send.click();
  } else {
    await box.press('Enter').catch(() => page.keyboard.press('Enter'));
  }
}

async function isLoggedIn(page) {
  const url = page.url();
  if (/accounts\.google\.com/i.test(url)) return false;
  const signInBtn = page.locator('a:has-text("Iniciar sesión"), button:has-text("Iniciar sesión"), a:has-text("Sign in"), button:has-text("Sign in")').first();
  if (await signInBtn.isVisible().catch(() => false)) return false;
  const composer = await page.locator(COMPOSER).first().isVisible().catch(() => false);
  return composer;
}

async function openNewChat(page) {
  await page.goto(GEMINI_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await sleep(3500);
  const newBtn = page.locator('button[aria-label*="Nueva conversación"], a[aria-label*="Nueva conversación"], button[aria-label*="New chat"], a[aria-label*="New chat"], button:has-text("Nueva conversación"), button:has-text("New chat")').first();
  if (await newBtn.isVisible().catch(() => false)) {
    await newBtn.click().catch(() => {});
    await sleep(1800);
  }
}

async function attachPhoto(page, photoPath) {
  if (!photoPath || !fs.existsSync(photoPath)) {
    throw new Error('Falta el archivo de foto de perfil para generar el avatar.');
  }
  const directInput = page.locator('input[type="file"]').first();
  if (await directInput.count().catch(() => 0)) {
    try {
      await directInput.setInputFiles(photoPath);
      await sleep(2000);
      return;
    } catch {}
  }
  const addBtn = page.locator('button[aria-label*="Agregar"], button[aria-label*="Subir"], button[aria-label*="Upload"], button[aria-label*="Add files"], button[mattooltip*="Subir"], button[mattooltip*="Add"]').first();
  if (await addBtn.isVisible().catch(() => false)) {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 6000 }).catch(() => null),
      addBtn.click().catch(() => {})
    ]);
    if (chooser) {
      await chooser.setFiles(photoPath);
      await sleep(2200);
      return;
    }
    const uploadMenuItem = page.locator('[role="menuitem"]:has-text("Subir"), [role="menuitem"]:has-text("Upload"), button:has-text("Subir archivos"), button:has-text("Upload files")').first();
    if (await uploadMenuItem.isVisible().catch(() => false)) {
      const [chooser2] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 6000 }).catch(() => null),
        uploadMenuItem.click().catch(() => {})
      ]);
      if (chooser2) {
        await chooser2.setFiles(photoPath);
        await sleep(2200);
        return;
      }
    }
  }
  const fallbackInput = page.locator('input[type="file"]').first();
  try {
    await fallbackInput.setInputFiles(photoPath, { timeout: 8000 });
    await sleep(2200);
    return;
  } catch {}
  // Último recurso: pegar la foto en el cuadro de texto (Gemini acepta imágenes pegadas).
  const b64 = fs.readFileSync(photoPath).toString('base64');
  const ok = await page.evaluate(async ({ b64, sel }) => {
    const box = [...document.querySelectorAll(sel)].pop();
    if (!box) return false;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], 'avatar.jpg', { type: 'image/jpeg' });
    const dt = new DataTransfer();
    dt.items.add(file);
    box.focus();
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return true;
  }, { b64, sel: COMPOSER }).catch(() => false);
  if (!ok) throw new Error('No pude adjuntar la foto en Gemini.');
  await sleep(2500);
}

async function videoSources(page) {
  return page.evaluate(() => {
    const srcOf = v => v.currentSrc || v.src || v.querySelector('source')?.src || '';
    return [...document.querySelectorAll('video')].map(srcOf).filter(Boolean);
  }).catch(() => []);
}

async function lastReplyText(page) {
  return page.evaluate(() => (document.body?.innerText || '').slice(-1400)).catch(() => '');
}

async function waitForGeneratedVideo(page, seen) {
  const start = Date.now();
  let lastLog = 0;
  while (Date.now() - start < VIDEO_TIMEOUT_MS) {
    const srcs = await videoSources(page);
    const fresh = srcs.filter(s => !seen.has(s));
    if (fresh.length) {
      await sleep(3000);
      return { src: fresh[fresh.length - 1] };
    }
    const dlBtn = page.locator('button[aria-label*="Descargar video"], button[aria-label*="Download video"], a[download*=".mp4"]').last();
    if (await dlBtn.isVisible().catch(() => false)) {
      return { downloadButton: dlBtn };
    }
    const tail = await lastReplyText(page);
    if (GEMINI_LIMIT_RE.test(tail)) {
      return { limit: tail.match(GEMINI_LIMIT_RE)?.[0] || 'Límite de Gemini alcanzado' };
    }
    if (GEMINI_NO_PERSON_RE.test(tail)) {
      return { noPerson: tail.match(GEMINI_NO_PERSON_RE)?.[0] || 'La imagen adjunta es un logo o no muestra una persona' };
    }
    if (GEMINI_REFUSAL_RE.test(tail)) {
      return { refusal: tail.match(GEMINI_REFUSAL_RE)?.[0] || 'Gemini rechazó el prompt por política de seguridad' };
    }
    if (Date.now() - lastLog > 30_000) {
      lastLog = Date.now();
      log(`⏳ Esperando video de Avatar en Gemini (${Math.round((Date.now() - start) / 1000)} s)...`);
    }
    await sleep(3500);
  }
  // No llegó el video ni un aviso conocido: dejar escrito qué contestó Gemini (para aprender avisos nuevos).
  const tail = (await lastReplyText(page)).replace(/\s+/g, ' ').trim().slice(-400);
  if (tail) log(`🧾 Lo último que mostró Gemini: «${tail}»`);
  return null;
}

async function downloadVideoResult(page, context, result, outFile) {
  if (result.downloadButton) {
    try {
      const [dl] = await Promise.all([
        page.waitForEvent('download', { timeout: 30_000 }),
        result.downloadButton.click()
      ]);
      await dl.saveAs(outFile);
    } catch (err) {
      // Por Playwriter la descarga puede no llegar como evento: leo el video de la página.
      const src = (await videoSources(page)).pop();
      if (!src) throw err;
      return downloadVideoResult(page, context, { src }, outFile);
    }
  } else if (result.src && (result.src.startsWith('blob:') || result.src.startsWith('data:'))) {
    const b64 = await page.evaluate(async s => {
      const blob = await (await fetch(s)).blob();
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(bin);
    }, result.src);
    fs.writeFileSync(outFile, Buffer.from(b64, 'base64'));
  } else if (result.src) {
    // Primero dentro de la pestaña (usa la sesión de Google del perfil del cliente).
    const b64 = await page.evaluate(async s => {
      const r = await fetch(s, { credentials: 'include' });
      if (!r.ok) return '';
      const buf = new Uint8Array(await (await r.blob()).arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(bin);
    }, result.src).catch(() => '');
    if (b64) {
      fs.writeFileSync(outFile, Buffer.from(b64, 'base64'));
      const size = fs.statSync(outFile).size;
      if (size < 15_000) throw new Error('El archivo descargado es demasiado chico para ser un video válido.');
      return size;
    }
    const res = await context.request.get(result.src, { timeout: 120_000 });
    if (!res.ok()) throw new Error(`No se pudo descargar el video (HTTP ${res.status()})`);
    fs.writeFileSync(outFile, await res.body());
  } else {
    throw new Error('No se encontró fuente descargable para el video');
  }
  const size = fs.statSync(outFile).size;
  if (size < 15_000) throw new Error('El archivo descargado es demasiado chico para ser un video válido.');
  return size;
}

function slug(s) {
  return String(s || 'hook').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'hook';
}

export async function runGeminiAvatarBot(opts) {
  const job = JSON.parse(fs.readFileSync(opts.job, 'utf8'));
  fs.mkdirSync(job.outDir, { recursive: true });
  const pauseMin = Math.max(5, Number(job.pauseMinSec) || 20) * 1000;
  const pauseMax = Math.max(pauseMin, (Number(job.pauseMaxSec) || 40) * 1000);
  const hooks = Array.isArray(job.hooks) ? job.hooks : [];
  if (!hooks.length) {
    log('⚠️ No hay ganchos configurados para generar.');
    return GEMINI_EXIT.OK;
  }

  const account = String(opts.account || '').replace(/^@/, '').trim();
  if (!account) {
    log('❌ Falta el @usuario del cliente para abrir su perfil de Chrome (KS-<usuario>).');
    return GEMINI_EXIT.ERROR;
  }
  const { chromium } = await import('@xmorse/playwright-core');
  const { ensurePlaywriterReady, acquireChromeTurn, getPlaywriterCdpUrl, extensionIdFromCdpUrl, wasOpenedByBot, minimizeChromeWindow, trackOpenedTabs, closeChromeAfterTask } = await import('./playwriter-helper.mjs');
  const releaseTurn = await acquireChromeTurn(`gemini-avatar @${account}`, { log });
  let browser = null;
  let tracker = null;
  let keepLoginTab = null;
  let context;
  let page;
  try {
    await ensurePlaywriterReady({ log, account, skipInstagram: true, serviceLabel: 'Gemini' });
    const cdpUrl = await getPlaywriterCdpUrl({ account, log, skipInstagram: true, serviceLabel: 'Gemini' });
    const extId = extensionIdFromCdpUrl(cdpUrl);
    browser = await chromium.connectOverCDP(cdpUrl);
    context = browser.contexts()[0];
    if (!context) throw new Error('No encontré la ventana de Chrome del perfil del cliente.');
    tracker = trackOpenedTabs(context);
    page = await context.newPage();
    if (process.env.KS_MINIMIZE_CHROME !== '0' && extId && wasOpenedByBot(extId)) {
      await minimizeChromeWindow(context, page, { log });
    }
    log(`🪟 Usando el perfil de Chrome del cliente (KS-${account}) para Gemini.`);
  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
    throw err;
  }

  let done = 0;
  try {
    await openNewChat(page);
    if (!(await isLoggedIn(page))) {
      const msg = `El perfil KS-${account} necesita iniciar sesión en Gemini con la cuenta de Google del cliente (espero ${Math.round(LOGIN_WAIT_MS / 60_000)} min).`;
      log(`🔐 ${msg}`);
      try {
        const { notifyBotHelp } = await import('./chrome-profiles.mjs');
        notifyBotHelp({ account, bot: 'Gemini', reason: 'login_required', message: msg });
      } catch {}
      await page.bringToFront().catch(() => {});
      const until = Date.now() + LOGIN_WAIT_MS;
      let logged = false;
      while (Date.now() < until) {
        await sleep(5000);
        if (/gemini\.google\.com/i.test(page.url()) && await isLoggedIn(page)) { logged = true; break; }
      }
      if (!logged) {
        keepLoginTab = page;
        log(`🔐 No se inició sesión a tiempo. Dejé la pestaña de Gemini abierta en KS-${account}: iniciá sesión ahí y volvé a generar.`);
        return GEMINI_EXIT.NEEDS_LOGIN;
      }
      try {
        const { resolveBotHelp } = await import('./chrome-profiles.mjs');
        resolveBotHelp({ account, bot: 'Gemini' });
      } catch {}
      log('✅ Sesión de Gemini iniciada: queda guardada en el perfil del cliente.');
      await openNewChat(page);
    }

    for (let i = 0; i < hooks.length; i++) {
      const item = hooks[i];
      const seen = new Set(await videoSources(page));
      log(`🧑 Generando Avatar ${i + 1}/${hooks.length}: "${item.hook}"...`);
      await attachPhoto(page, job.photoPath);
      await sendPrompt(page, item.prompt);
      const got = await waitForGeneratedVideo(page, seen);
      if (got && got.limit) {
        console.log(`LIMIT:${JSON.stringify({ message: got.limit })}`);
        log(`🛑 Gemini avisó el límite después de ${done} video(s).`);
        return GEMINI_EXIT.LIMIT;
      }
      if (got && got.noPerson) {
        console.log(`NO_PERSON:${JSON.stringify({ message: got.noPerson, hook: item.hook })}`);
        log(`🛑 Gemini detectó que la imagen de referencia no muestra una persona (${got.noPerson}). Se requiere avatar predeterminado o foto personal real.`);
        return done ? GEMINI_EXIT.OK : GEMINI_EXIT.ERROR;
      }
      if (got && got.refusal) {
        log(`🛑 Gemini rechazó "${item.hook}": ${got.refusal}. Probá otra foto de referencia o suavizar el prompt.`);
        return done ? GEMINI_EXIT.OK : GEMINI_EXIT.ERROR;
      }
      if (!got) {
        // No reintento con otro gancho: si Gemini no entregó este, el siguiente casi siempre falla igual
        // y el bot quedaba pidiendo videos una y otra vez con la ventana abierta.
        log(`⚠️ El video para "${item.hook}" no llegó a tiempo; corto acá (${done} video(s) listos).`);
        return done ? GEMINI_EXIT.OK : GEMINI_EXIT.ERROR;
      }
      const outFile = path.join(job.outDir, `avatar-${slug(item.hook)}-${Date.now().toString(36)}.mp4`);
      try {
        const sizeBytes = await downloadVideoResult(page, context, got, outFile);
        done++;
        console.log(`VIDEO:${JSON.stringify({ hook: item.hook, file: outFile, prompt: String(item.prompt || '').slice(0, 500), sizeBytes })}`);
        log(`⬇️ Avatar ${done}/${hooks.length} descargado (${Math.round(sizeBytes / 1024)} KB).`);
      } catch (err) {
        log(`⚠️ Error descargando "${item.hook}": ${err.message}`);
      }
      if (i + 1 < hooks.length) {
        const pause = pauseMin + Math.random() * (pauseMax - pauseMin);
        log(`⏸ Pausa de ${Math.round(pause / 1000)} s antes del próximo avatar.`);
        await sleep(pause);
        await openNewChat(page);
      }
    }
    log(`✅ Generación de Avatares terminada: ${done} video(s).`);
    return GEMINI_EXIT.OK;
  } finally {
    // La pestaña de trabajo se cierra siempre (salvo la de inicio de sesión), aunque Playwriter no la haya
    // anotado en el tracker; y si el bot abrió el Chrome del cliente, también se cierra.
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runGeminiAvatarBot(parseArgs())
    .then(code => process.exit(code))
    .catch(err => { console.error(`❌ Gemini Avatar Bot: ${err.message}`); process.exit(GEMINI_EXIT.ERROR); });
}
