#!/usr/bin/env node
/**
 * chatgpt-carousel-bot.mjs — Bot que genera imágenes de carrusel en chatgpt.com
 * usando el perfil real de Google Chrome de cada cliente (KS-<usuario>) vía Playwriter.
 *
 * Cada cliente tiene su propia cuenta de ChatGPT iniciada en su perfil Chrome,
 * así no se satura una sola cuenta. Si pide iniciar sesión o verificación humana,
 * deja la pestaña abierta y sale con código 2 (NEEDS_LOGIN) sin intentar saltear nada.
 *
 * Uso:
 *   node chatgpt-carousel-bot.mjs --job=<archivo.json> --account=<usuario_ig>
 *
 * Salida por línea:
 *   IMAGE:{"slide":1,"file":"/ruta/slide-1.png","headline":"...","sizeBytes":12345}
 *   LIMIT:{"message":"..."}
 * Códigos de salida:
 *   0 = OK (guardó al menos 2 imágenes) · 1 = error · 2 = falta iniciar sesión · 3 = límite diario
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { callFreeLlmApi } from './llm-router.mjs';

export const CHATGPT_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2, LIMIT: 3 };
const CHATGPT_URL = process.env.CHATGPT_APP_URL || 'https://chatgpt.com/';
const IMAGE_TIMEOUT_MS = Number(process.env.CHATGPT_IMAGE_TIMEOUT_MS) || 3 * 60_000;
const LOGIN_WAIT_MS = Number(process.env.CHATGPT_LOGIN_WAIT_MS) || 3 * 60_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => console.log(m);

export const CHATGPT_LIMIT_RE = /(reached|hit).{0,35}(limit|quota)|daily limit|l[ií]mite (diario|de im[aá]genes|alcanzado)|try again (later|tomorrow|in \d+)|volv[eé] a intentar(lo)? (m[aá]s tarde|ma[ñn]ana)|upgrade to (plus|pro).{0,40}(image|create|limit)|no pod[eé]s generar m[aá]s im[aá]genes/i;
export const CHATGPT_AUTH_RE = /log in|sign up|iniciar sesi[oó]n|registrarse|verify you are human|just a moment|cloudflare|checking your browser/i;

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

export function parseChatgptBotStdout(line) {
  const m = String(line || '').trim().match(/^IMAGE:(\{.*\})$/);
  if (!m) return null;
  try {
    const obj = JSON.parse(m[1]);
    if (!obj || typeof obj !== 'object' || !obj.file) return null;
    return {
      slide: Number(obj.slide) || 0,
      file: String(obj.file),
      headline: str(obj.headline, 180),
      sizeBytes: Number(obj.sizeBytes) || 0
    };
  } catch {
    return null;
  }
}

export function parseChatgptLimitLine(line) {
  const m = String(line || '').trim().match(/^LIMIT:(\{.*\})$/);
  if (!m) return null;
  try {
    const obj = JSON.parse(m[1]);
    return str(obj?.message, 260) || 'Se alcanzó el límite diario de imágenes en ChatGPT.';
  } catch {
    return null;
  }
}

/**
 * Diseña el plan de 1 carrusel (3 a 4 diapositivas) atacando una problemática real del nicho.
 * Genera prompts visuales en inglés (mejor calidad en ChatGPT Image) evitando texto roto.
 */
export async function buildChatgptCarouselPlan({
  client = {},
  problems = [],
  llmFn = callFreeLlmApi,
  slideCount = 3
} = {}) {
  const targetSlides = Math.max(3, Math.min(4, Number(slideCount) || 3));
  const businessName = str(client.businessName || client.name || client.igHandle || 'Marca', 80);
  const niche = str(client.niche || 'emprendimiento', 100);
  const brandTone = str(client.tone || client.brandTone || 'cercano, profesional y directo', 120);
  const problemList = (Array.isArray(problems) ? problems : [])
    .map(p => ({
      problem: str(p?.problem || p, 180),
      whyItHurts: str(p?.whyItHurts, 180),
      debateAngle: str(p?.debateAngle, 160),
      interactionQuestion: str(p?.interactionQuestion, 160)
    }))
    .filter(p => p.problem.length >= 6);

  const pickedProblem = problemList[Math.floor(Math.random() * problemList.length)] || {
    problem: `El error más común que frena resultados en ${niche}`,
    whyItHurts: 'Genera frustración, pérdida de tiempo y resultados desparejos.',
    debateAngle: 'Lo que todos hacen mal vs lo que realmente funciona',
    interactionQuestion: `¿Te pasa seguido esto en ${niche}? Contanos abajo.`
  };

  const fallbackSlides = Array.from({ length: targetSlides }, (_, i) => {
    const slideNum = i + 1;
    const role = slideNum === 1
      ? 'striking editorial hook scene showing the exact tension or mistake'
      : slideNum === targetSlides
        ? 'calm confident resolution scene symbolizing clarity and control'
        : 'clear visual metaphor showing the smart practical shift step by step';
    return {
      slide: slideNum,
      headline: slideNum === 1
        ? pickedProblem.problem.slice(0, 72)
        : slideNum === targetSlides
          ? '¿Cómo lo resolvemos hoy?'
          : `Clave #${slideNum - 1}: hacé este cambio`,
      subline: slideNum === targetSlides ? pickedProblem.interactionQuestion : pickedProblem.whyItHurts.slice(0, 90),
      imagePrompt: `Create a vertical 4:5 editorial photograph for an Instagram carousel about ${niche} (${businessName}). Scene concept: ${role}. Visual mood: cohesive modern studio lighting, rich contrast, clean minimal composition with generous negative space at top for overlay caption. Strictly NO text, NO letters, NO words, NO watermarks, NO logos inside the image.`
    };
  });

  const fallback = {
    topic: pickedProblem.problem.slice(0, 80),
    problem: pickedProblem.problem,
    caption: `${pickedProblem.problem}\n\n${pickedProblem.whyItHurts}\n\n${pickedProblem.interactionQuestion}`.trim(),
    hashtags: `#${niche.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '') || 'negocio'} #consejos #estrategia`,
    slides: fallbackSlides
  };

  try {
    const res = await llmFn({
      systemPrompt: `Sos director creativo de Instagram para una agencia en español rioplatense. Armá UN carrusel de ${targetSlides} diapositivas que trate una problemática real del nicho para generar comentarios e interacción. Devolvé SOLO JSON válido: {"topic":"título corto máx 8 palabras","problem":"problemática elegida","caption":"texto listo para Instagram con gancho, desarrollo breve y pregunta final","hashtags":"#tag1 #tag2 #tag3","slides":[{"slide":1,"headline":"título corto en español","subline":"subtítulo corto en español","imagePrompt":"detailed visual prompt IN ENGLISH for ChatGPT image generation, vertical 4:5 aspect ratio, cohesive visual style across all slides, strictly NO text, NO letters, NO watermarks, NO logos"}]}.`,
      userPrompt: JSON.stringify({ businessName, niche, brandTone, chosenProblem: pickedProblem, targetSlides }),
      profile: 'quality',
      json: true,
      temperature: 0.65,
      maxTokens: 1000,
      timeoutMs: 25_000
    });
    let parsed = res?.parsed || null;
    if (!parsed && res?.text) {
      try {
        const cleaned = String(res.text).replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
        parsed = JSON.parse(cleaned);
      } catch { parsed = null; }
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.slides) || parsed.slides.length < 2) {
      return fallback;
    }
    const slides = parsed.slides.slice(0, 4).map((s, idx) => {
      const rawPrompt = str(s?.imagePrompt, 700);
      const safePrompt = /no text/i.test(rawPrompt)
        ? rawPrompt
        : `${rawPrompt || fallbackSlides[idx]?.imagePrompt || `Vertical 4:5 editorial image about ${niche}`}. Vertical 4:5 aspect ratio. Strictly NO text, NO letters, NO watermarks, NO logos inside the image.`;
      return {
        slide: idx + 1,
        headline: str(s?.headline, 120) || fallbackSlides[idx]?.headline || `Diapositiva ${idx + 1}`,
        subline: str(s?.subline, 160) || fallbackSlides[idx]?.subline || '',
        imagePrompt: safePrompt
      };
    });
    return {
      topic: str(parsed.topic, 80) || fallback.topic,
      problem: str(parsed.problem, 200) || fallback.problem,
      caption: str(parsed.caption, 1800) || fallback.caption,
      hashtags: str(parsed.hashtags, 300) || fallback.hashtags,
      slides
    };
  } catch {
    return fallback;
  }
}

const COMPOSER_SEL = '#prompt-textarea, div[contenteditable="true"][id="prompt-textarea"], div[contenteditable="true"][role="textbox"], textarea[placeholder*="Message" i], textarea[placeholder*="Pregunta" i], textarea[placeholder*="Mensaje" i], textarea';

async function findComposer(page, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const loc = page.locator(COMPOSER_SEL);
    const n = await loc.count().catch(() => 0);
    for (let i = 0; i < n; i++) {
      const el = loc.nth(i);
      if (await el.isVisible().catch(() => false)) return el;
    }
    await sleep(400);
  }
  return null;
}

async function detectAuthOrChallenge(page) {
  try {
    const url = String(page.url() || '');
    if (/auth\.openai\.com|\/auth\/login|login/i.test(url)) return 'login';
    const text = await page.evaluate(() => (document.body?.innerText || '').slice(0, 1500)).catch(() => '');
    if (/verify you are human|checking your browser|just a moment|cloudflare/i.test(text)) return 'challenge';
    const hasLoginBtn = await page.locator('button:has-text("Log in"), button:has-text("Iniciar sesión"), a:has-text("Log in"), [data-testid="login-button"]').first().isVisible().catch(() => false);
    if (hasLoginBtn) return 'login';
    return null;
  } catch {
    return null;
  }
}

async function listLargeImageUrls(page) {
  return page.evaluate(() => {
    const imgs = [...document.querySelectorAll('main img, article img, [data-message-author-role="assistant"] img')];
    return imgs
      .filter(img => {
        const w = img.naturalWidth || img.width || 0;
        const h = img.naturalHeight || img.height || 0;
        const src = String(img.currentSrc || img.src || '');
        if (!src || /^data:image\/svg/i.test(src)) return false;
        return w >= 400 && h >= 400;
      })
      .map(img => String(img.currentSrc || img.src || ''));
  }).catch(() => []);
}

async function detectLimitText(page) {
  try {
    const txt = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('[data-message-author-role="assistant"], [role="alert"], .text-token-text-error')];
      return nodes.slice(-4).map(n => n.innerText || '').join('\n').slice(-1000);
    });
    if (CHATGPT_LIMIT_RE.test(txt)) {
      return txt.match(CHATGPT_LIMIT_RE)?.[0] || 'Límite diario de imágenes alcanzado en ChatGPT.';
    }
    return null;
  } catch {
    return null;
  }
}

async function sendPromptToChatgpt(page, promptText) {
  const box = await findComposer(page, 20_000);
  if (!box) throw new Error('No encontré el cuadro de texto en chatgpt.com.');
  await box.click({ timeout: 5000 }).catch(() => {});
  await box.focus().catch(() => {});
  const isTextarea = await box.evaluate(el => el.tagName === 'TEXTAREA').catch(() => false);
  if (isTextarea) {
    await box.fill(promptText, { timeout: 8000 });
  } else {
    await page.keyboard.insertText(promptText);
  }
  await sleep(500);
  const sendBtn = page.locator('button[data-testid="send-button"], button[aria-label*="Send" i], button[aria-label*="Enviar" i]').first();
  if (await sendBtn.isVisible().catch(() => false) && await sendBtn.isEnabled().catch(() => false)) {
    await sendBtn.click();
  } else {
    await page.keyboard.press('Enter');
  }
}

async function waitForNewImage(page, seenUrls) {
  const start = Date.now();
  while (Date.now() - start < IMAGE_TIMEOUT_MS) {
    const limitMsg = await detectLimitText(page);
    if (limitMsg) return { limit: limitMsg };
    const urls = await listLargeImageUrls(page);
    const fresh = urls.find(u => !seenUrls.has(u));
    if (fresh) {
      await sleep(1500);
      return { url: fresh };
    }
    await sleep(3000);
  }
  return null;
}

async function saveImageFromPage(page, context, imgUrl, outFile) {
  if (String(imgUrl).startsWith('data:image/')) {
    const b64 = String(imgUrl).split(',')[1] || '';
    const buf = Buffer.from(b64, 'base64');
    fs.writeFileSync(outFile, buf);
    return buf.length;
  }
  // Intentar bajar desde el contexto de la página (conserva cookies / blob URLs)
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

export async function runChatgptCarouselBot(opts = {}) {
  const job = JSON.parse(fs.readFileSync(opts.job, 'utf8'));
  fs.mkdirSync(job.outDir, { recursive: true });
  const slides = Array.isArray(job.slides) ? job.slides : [];
  if (!slides.length) {
    log('⚠️ No hay diapositivas para generar en ChatGPT.');
    return CHATGPT_EXIT.ERROR;
  }
  const account = String(opts.account || '').replace(/^@/, '').trim();
  if (!account) {
    log('❌ Falta el @usuario del cliente para abrir su perfil de Chrome (KS-<usuario>).');
    return CHATGPT_EXIT.ERROR;
  }

  const { chromium } = await import('@xmorse/playwright-core');
  const { ensurePlaywriterReady, acquireChromeTurn, getPlaywriterCdpUrl, trackOpenedTabs, closeChromeAfterTask } = await import('./playwriter-helper.mjs');
  const releaseTurn = await acquireChromeTurn(`chatgpt-carousel @${account}`, { log });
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
    log(`🪟 Usando el perfil de Chrome del cliente (KS-${account}) para ChatGPT.`);
  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
    throw err;
  }

  let savedCount = 0;
  try {
    await page.goto(CHATGPT_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await sleep(3000);
    const gate = await detectAuthOrChallenge(page);
    if (gate) {
      log(gate === 'challenge'
        ? `🔐 ChatGPT pidió una verificación humana en el perfil KS-${account}. Completala manualmente en esa ventana y volvé a intentar.`
        : `🔐 El perfil KS-${account} no tiene sesión en chatgpt.com. Iniciá sesión con la cuenta de ChatGPT del cliente en esa ventana (espero ${Math.round(LOGIN_WAIT_MS / 60_000)} min).`);
      await page.bringToFront().catch(() => {});
      const until = Date.now() + LOGIN_WAIT_MS;
      let ready = false;
      while (Date.now() < until) {
        await sleep(5000);
        const stillBlocked = await detectAuthOrChallenge(page);
        if (!stillBlocked && await findComposer(page, 2000)) { ready = true; break; }
      }
      if (!ready) {
        keepLoginTab = page;
        return CHATGPT_EXIT.NEEDS_LOGIN;
      }
      log('✅ Sesión de ChatGPT lista: queda guardada en el perfil del cliente.');
    }

    const seen = new Set(await listLargeImageUrls(page));
    for (let i = 0; i < slides.length; i++) {
      const s = slides[i];
      const slideNum = Number(s.slide) || (i + 1);
      const prompt = i === 0
        ? `Generate an image (vertical 4:5 aspect ratio): ${s.imagePrompt}`
        : `Generate the next slide image in the exact same cohesive visual style (vertical 4:5 aspect ratio): ${s.imagePrompt}`;
      log(`🎨 Generando diapositiva ${slideNum}/${slides.length} en ChatGPT...`);
      await sendPromptToChatgpt(page, prompt);
      const got = await waitForNewImage(page, seen);
      if (got?.limit) {
        console.log(`LIMIT:${JSON.stringify({ message: got.limit })}`);
        log(`🛑 ChatGPT alcanzó el límite diario después de ${savedCount} imagen(es).`);
        return CHATGPT_EXIT.LIMIT;
      }
      if (!got?.url) {
        log(`⚠️ No llegó a tiempo la imagen de la diapositiva ${slideNum}.`);
        break;
      }
      seen.add(got.url);
      const outFile = path.join(job.outDir, `slide-${slideNum}.png`);
      try {
        const sizeBytes = await saveImageFromPage(page, context, got.url, outFile);
        savedCount++;
        console.log(`IMAGE:${JSON.stringify({ slide: slideNum, file: outFile, headline: str(s.headline, 120), sizeBytes })}`);
        log(`⬇️ Diapositiva ${slideNum} guardada (${Math.round(sizeBytes / 1024)} KB).`);
      } catch (err) {
        log(`⚠️ Error descargando diapositiva ${slideNum}: ${err.message}`);
      }
      if (i + 1 < slides.length) await sleep(4000);
    }
    log(`✅ Carrusel ChatGPT terminado: ${savedCount}/${slides.length} imagen(es).`);
    return savedCount >= 2 ? CHATGPT_EXIT.OK : CHATGPT_EXIT.ERROR;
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
  runChatgptCarouselBot(parseArgs())
    .then(code => { process.exitCode = code; })
    .catch(err => { console.error(`❌ ChatGPT Carousel Bot: ${err.message}`); process.exitCode = CHATGPT_EXIT.ERROR; });
}
