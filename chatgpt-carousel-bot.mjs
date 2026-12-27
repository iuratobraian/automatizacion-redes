#!/usr/bin/env node
/**
 * chatgpt-carousel-bot.mjs — Bot que genera carruseles editoriales de alto impacto en chatgpt.com
 * usando el perfil real de Google Chrome de cada cliente (KS-<usuario>) vía Playwriter.
 *
 * MÉTODO 2×2 (4 placas en 1 imagen, u 8 placas en 2 imágenes):
 *   En vez de pedir 1 imagen genérica sin texto por placa, le pide a ChatGPT UNA imagen en
 *   cuadrícula 2×2 con 4 placas independientes, tipografía nítida en español dentro de cada placa,
 *   numeración (01/04..04/04) y estética de revista editorial / contraste 80/20 / guía real.
 *   Luego `carousel-grid-splitter.mjs` la corta automáticamente en 4 imágenes 1080×1350
 *   en orden exacto de lectura (arriba-izq → arriba-der → abajo-izq → abajo-der).
 *
 * Uso:
 *   node chatgpt-carousel-bot.mjs --job=<archivo.json> --account=<usuario_ig>
 *
 * Salida por línea:
 *   IMAGE:{"slide":1,"file":"/ruta/slide-1.png","headline":"...","sizeBytes":12345}
 *   LIMIT:{"message":"..."}
 * Códigos de salida:
 *   0 = OK (guardó al menos 2 placas) · 1 = error · 2 = falta iniciar sesión · 3 = límite diario
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { callFreeLlmApi } from './llm-router.mjs';
import { buildTrainedSystemPrompt, pickEditorialArchetype } from './agency-ai-bible.mjs';
import { splitCarouselGridSheet } from './carousel-grid-splitter.mjs';

export const CHATGPT_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2, LIMIT: 3 };
const CHATGPT_URL = process.env.CHATGPT_APP_URL || 'https://chatgpt.com/';
const IMAGE_TIMEOUT_MS = Number(process.env.CHATGPT_IMAGE_TIMEOUT_MS) || 3 * 60_000;
const LOGIN_WAIT_MS = Number(process.env.CHATGPT_LOGIN_WAIT_MS) || 3 * 60_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => console.log(m);

export const CHATGPT_LIMIT_RE = /(reached|hit).{0,35}(limit|quota)|daily limit|l[ií]mite (diario|de im[aá]genes|alcanzado)|try again (later|tomorrow|in \d+)|volv[eé] a intentar(lo)? (m[aá]s tarde|ma[ñn]ana)|upgrade to (plus|pro).{0,40}(image|create|limit)|no pod[eé]s generar m[aá]s im[aá]genes/i;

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
 * Construye el prompt maestro para UNA imagen en cuadrícula 2×2 (4 placas con texto en español).
 */
export function buildGridSheetPrompt({
  sheetIndex = 1,
  totalSheets = 1,
  totalSlides = 4,
  slides = [],
  businessName = '',
  handle = '',
  niche = '',
  archetype = null
} = {}) {
  const arch = archetype || pickEditorialArchetype(niche);
  const startNum = (sheetIndex - 1) * 4 + 1;
  const labels = ['ARRIBA-IZQUIERDA', 'ARRIBA-DERECHA', 'ABAJO-IZQUIERDA', 'ABAJO-DERECHA'];
  const pad2 = n => String(n).padStart(2, '0');
  const panels = slides.slice(0, 4).map((s, idx) => {
    const absNum = startNum + idx;
    const isCover = absNum === 1;
    const isLast = absNum === totalSlides;
    const kicker = str(s.kicker, 40).toUpperCase();
    const headline = str(s.headline, 95);
    const subline = str(s.subline, 130);
    const extra = isCover ? 'Incluir texto pequeño "Deslizá →" abajo.' : isLast ? 'Destacar la pregunta final para que comenten.' : '';
    return [
      `PANEL ${idx + 1} (${labels[idx]} · página ${pad2(absNum)}/${pad2(totalSlides)}):`,
      kicker ? `  - Etiqueta chica superior: "${kicker}"` : '',
      `  - Titular PRINCIPAL GRANDE y muy legible: "${headline}"`,
      subline ? `  - Bajada / texto corto: "${subline}"` : '',
      extra ? `  - Detalle: ${extra}` : ''
    ].filter(Boolean).join('\n');
  }).join('\n\n');

  return [
    `Generá UNA sola imagen en alta resolución diseñada como una CUADRÍCULA EXACTA DE 2×2 (2 columnas × 2 filas = 4 placas verticales independientes 4:5 para carrusel de Instagram, todas del mismo tamaño exacto).`,
    `ESTILO VISUAL (SIMPLE, LIMPIO Y NO GENÉRICO DE IA): ${arch.name} — ${arch.visualDirection}`,
    `PALETA OBLIGATORIA: Sobria y minimalista, como diseñada a mano en Figma por un diseñador editorial. Usá MÁXIMO 2 a 3 colores apagados (por ejemplo: carbón mate #141416 o papel crema #F5F2EC + texto negro/blanco limpio + UN solo color de acento sutil).`,
    `ESTRICTAMENTE PROHIBIDO: luces neón, resplandores cyan/magenta/violeta/fucsia, estética cyberpunk, íconos 3D flotando, símbolos de signos de pregunta brillantes, bordes luminosos, abanicos de billetes, exceso de colores saturados o sobrecarga visual.`,
    `MARGEN DE SEGURIDAD: Dejá al menos 12% de margen vacío limpio en los 4 lados (arriba, abajo, izquierda y derecha) de CADA una de las 4 placas para que ningún titular ni pie quede cortado.`,
    `MARCA: ${businessName || handle || niche} ${handle ? `(${handle})` : ''} · NICHO: ${niche}.`,
    sheetIndex > 1
      ? `CONTINUIDAD: Esta es la hoja ${sheetIndex}/${totalSheets}. Mantené EXACTAMENTE la misma paleta sobria, tipografías y estilo minimalista que la hoja anterior.`
      : `JERARQUÍA: Tipografía limpia en español perfecta, sin errores ortográficos, mucho espacio negativo (aire) y una sola idea protagonista por placa.`,
    `SEPARACIÓN LIMPIA: Las 4 placas están separadas únicamente por una línea divisoria recta muy fina y uniforme en cruz (+ en el centro). No agregues marcos gruesos ni sombras externas.`,
    `NO agregues marcas de agua, NO pongas texto en inglés, NO inventes párrafos largos adicionales.`,
    '',
    panels
  ].join('\n');
}

/**
 * Diseña el plan completo de carrusel (1 hoja = 4 placas, o 2 hojas = 8 placas)
 * usando la Biblia de Entrenamiento Unificada (agency-ai-bible.mjs).
 */
export async function buildChatgptCarouselPlan({
  client = {},
  problems = [],
  llmFn = callFreeLlmApi,
  sheets = 1,
  slideCount,
  archetype = '',
  avoidTopics = [],
  avoidArchetypes = []
} = {}) {
  const sheetCount = Math.max(1, Math.min(2, Number(sheets) || (Number(slideCount) >= 7 ? 2 : 1)));
  const totalSlides = sheetCount * 4;
  const businessName = str(client.businessName || client.name || client.igHandle || 'Marca', 80);
  const rawHandle = str(client.igHandle || '', 60).replace(/^@/, '');
  const handle = rawHandle ? `@${rawHandle}` : '';
  const niche = str(client.niche || 'emprendimiento', 100);
  const brandTone = str(client.tone || client.brandTone || 'directo, humano y con criterio', 120);
  const chosenArch = pickEditorialArchetype(niche, archetype, { exclude: avoidArchetypes });

  const avoidList = (Array.isArray(avoidTopics) ? avoidTopics : []).map(t => str(t, 120).toLowerCase()).filter(Boolean).slice(0, 12);
  const problemList = (Array.isArray(problems) ? problems : [])
    .map(p => ({
      problem: str(p?.problem || p, 180),
      whyItHurts: str(p?.whyItHurts, 180),
      debateAngle: str(p?.debateAngle, 160),
      interactionQuestion: str(p?.interactionQuestion, 160)
    }))
    .filter(p => p.problem.length >= 6);
  const freshProblems = avoidList.length
    ? problemList.filter(p => !avoidList.some(a => p.problem.toLowerCase().includes(a.slice(0, 22)) || a.includes(p.problem.toLowerCase().slice(0, 22))))
    : problemList;
  const candidateProblems = freshProblems.length ? freshProblems : problemList;

  const pickedProblem = candidateProblems[Math.floor(Math.random() * candidateProblems.length)] || {
    problem: `El error silencioso que frena resultados en ${niche}`,
    whyItHurts: 'Hace perder tiempo, energía y plata todos los meses sin que lo notes.',
    debateAngle: 'Lo que hace el 80% mal vs el 20% que sí funciona',
    interactionQuestion: `¿Cuál de estos puntos te cuesta más hoy en ${niche}? Te leo abajo.`
  };

  const fallbackSlides = Array.from({ length: totalSlides }, (_, idx) => {
    const n = idx + 1;
    if (n === 1) {
      return {
        slide: 1,
        kicker: niche.toUpperCase().slice(0, 26),
        headline: pickedProblem.problem.slice(0, 62),
        subline: 'Lo que la mayoría ignora y te cuesta resultados reales.'
      };
    }
    if (n === totalSlides) {
      return {
        slide: n,
        kicker: 'REFLEXIÓN',
        headline: 'Guardalo antes de repetir el error',
        subline: pickedProblem.interactionQuestion
      };
    }
    return {
      slide: n,
      kicker: `CLAVE ${n - 1}`,
      headline: n === 2 ? '80% improvisa. 20% ejecuta con plan.' : `Paso ${n - 1}: cambiá esto hoy`,
      subline: n === 2
        ? pickedProblem.whyItHurts.slice(0, 95)
        : `Regla concreta de ${businessName} para resolver ${pickedProblem.debateAngle.slice(0, 50)}.`
    };
  });

  const buildSheetsFromSlides = (allSlides) => {
    const out = [];
    for (let s = 0; s < sheetCount; s++) {
      const slice = allSlides.slice(s * 4, s * 4 + 4);
      out.push({
        sheetIndex: s + 1,
        gridPrompt: buildGridSheetPrompt({
          sheetIndex: s + 1,
          totalSheets: sheetCount,
          totalSlides,
          slides: slice,
          businessName,
          handle,
          niche,
          archetype: chosenArch
        }),
        slides: slice
      });
    }
    return out;
  };

  const fallback = {
    topic: pickedProblem.problem.slice(0, 80),
    archetype: chosenArch.id,
    problem: pickedProblem.problem,
    caption: `${pickedProblem.problem}\n\n${pickedProblem.whyItHurts}\n\n${pickedProblem.interactionQuestion}`.trim(),
    hashtags: `#${niche.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '') || 'estrategia'} #contenido #errores #consejos`,
    sheets: buildSheetsFromSlides(fallbackSlides),
    slides: fallbackSlides
  };

  try {
    const systemPrompt = buildTrainedSystemPrompt('carousel_grid', {
      niche,
      client,
      extraRules: [
        `ARQUETIPO ASIGNADO: "${chosenArch.name}" — ${chosenArch.coverFormula}`,
        `RITMO RECOMENDADO:\n- ${chosenArch.slideRhythm.join('\n- ')}`,
        `Devolvé SOLO JSON válido con EXACTAMENTE ${totalSlides} placas en "slides":`,
        `{"topic":"título corto máx 7 palabras","problem":"problemática elegida","caption":"texto de Instagram corto, atrapante y humano con pregunta final","hashtags":"#tag1 #tag2 #tag3 #tag4","slides":[{"slide":1,"kicker":"ETIQUETA 1-3 PALABRAS","headline":"titular FUERTE máx 8 palabras","subline":"bajada concreta máx 15 palabras"}]}`
      ].join('\n')
    });

    const res = await llmFn({
      systemPrompt,
      userPrompt: JSON.stringify({
        businessName,
        handle,
        niche,
        brandTone,
        chosenProblem: pickedProblem,
        avoidTopics: avoidList.slice(0, 10),
        totalSlides,
        sheetCount
      }),
      profile: 'creative',
      json: true,
      temperature: 0.65,
      maxTokens: 1200,
      timeoutMs: 28_000
    });

    let parsed = res?.parsed || res?.json || null;
    if (!parsed && res?.text) {
      try {
        const cleaned = String(res.text).replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
        parsed = JSON.parse(cleaned);
      } catch { parsed = null; }
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.slides) || parsed.slides.length < 4) {
      return fallback;
    }

    const finalSlides = Array.from({ length: totalSlides }, (_, idx) => {
      const s = parsed.slides[idx] || {};
      const fb = fallbackSlides[idx];
      return {
        slide: idx + 1,
        kicker: str(s.kicker, 36).toUpperCase() || fb.kicker,
        headline: str(s.headline, 92) || fb.headline,
        subline: str(s.subline, 130) || fb.subline
      };
    });

    const llmTopic = str(parsed.topic, 80);
    const repeatedTopic = llmTopic && avoidList.some(a => llmTopic.toLowerCase().includes(a.slice(0, 22)) || a.includes(llmTopic.toLowerCase().slice(0, 22)));
    if (repeatedTopic) return fallback;

    return {
      topic: llmTopic || fallback.topic,
      archetype: chosenArch.id,
      problem: str(parsed.problem, 200) || fallback.problem,
      caption: str(parsed.caption, 1800) || fallback.caption,
      hashtags: str(parsed.hashtags, 300) || fallback.hashtags,
      sheets: buildSheetsFromSlides(finalSlides),
      slides: finalSlides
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
      await sleep(1800);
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
    return CHATGPT_EXIT.ERROR;
  }

  const { chromium } = await import('@xmorse/playwright-core');
  const { ensurePlaywriterReady, acquireChromeTurn, getPlaywriterCdpUrl, extensionIdFromCdpUrl, wasOpenedByBot, minimizeChromeWindow, trackOpenedTabs, closeChromeAfterTask } = await import('./playwriter-helper.mjs');
  const releaseTurn = await acquireChromeTurn(`chatgpt-carousel @${account}`, { log });
  let browser = null;
  let tracker = null;
  let keepLoginTab = null;
  let context;
  let page;
  try {
    await ensurePlaywriterReady({ log, account });
    const cdpUrl = await getPlaywriterCdpUrl({ account, log });
    const extId = extensionIdFromCdpUrl(cdpUrl);
    browser = await chromium.connectOverCDP(cdpUrl);
    context = browser.contexts()[0];
    if (!context) throw new Error('No encontré la ventana de Chrome del perfil del cliente.');
    tracker = trackOpenedTabs(context);
    page = await context.newPage();
    if (process.env.KS_MINIMIZE_CHROME !== '0' && extId && wasOpenedByBot(extId)) {
      await minimizeChromeWindow(context, page, { log });
    }
    log(`🪟 Usando el perfil de Chrome del cliente (KS-${account}) para ChatGPT.`);
  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
    throw err;
  }

  let savedSlides = 0;
  try {
    await page.goto(CHATGPT_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await sleep(3000);
    const gate = await detectAuthOrChallenge(page);
    if (gate) {
      const msg = gate === 'challenge'
        ? `ChatGPT pidió verificación humana en el perfil KS-${account}. Abrí Chrome para completarla.`
        : `El perfil KS-${account} necesita iniciar sesión en ChatGPT (espero ${Math.round(LOGIN_WAIT_MS / 60_000)} min).`;
      log(`🔐 ${msg}`);
      try {
        const { notifyBotHelp } = await import('./chrome-profiles.mjs');
        notifyBotHelp({ account, bot: 'ChatGPT', reason: gate === 'challenge' ? 'challenge' : 'login_required', message: msg });
      } catch {}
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
      try {
        const { resolveBotHelp } = await import('./chrome-profiles.mjs');
        resolveBotHelp({ account, bot: 'ChatGPT' });
      } catch {}
      log('✅ Sesión de ChatGPT lista: queda guardada en el perfil del cliente.');
    }

    const seen = new Set(await listLargeImageUrls(page));
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      const sheetNum = Number(sheet.sheetIndex) || (i + 1);
      log(`🎨 Generando hoja editorial 2×2 (${sheetNum}/${sheets.length}) en ChatGPT...`);
      await sendPromptToChatgpt(page, sheet.gridPrompt);
      const got = await waitForNewImage(page, seen);
      if (got?.limit) {
        console.log(`LIMIT:${JSON.stringify({ message: got.limit })}`);
        log(`🛑 ChatGPT alcanzó el límite diario después de ${savedSlides} placa(s).`);
        return CHATGPT_EXIT.LIMIT;
      }
      if (!got?.url) {
        log(`⚠️ No llegó a tiempo la hoja 2×2 #${sheetNum}.`);
        break;
      }
      seen.add(got.url);
      const sheetFile = path.join(job.outDir, `sheet-${sheetNum}.png`);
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
        log(`✂️ Hoja ${sheetNum} recortada en ${cutSlides.length} placas 1080×1350 en orden exacto.`);
      } catch (err) {
        log(`⚠️ Error descargando/recortando hoja ${sheetNum}: ${err.message}`);
      }
      if (i + 1 < sheets.length) await sleep(4000);
    }
    log(`✅ Carrusel ChatGPT terminado: ${savedSlides} placa(s) listas.`);
    return savedSlides >= 2 ? CHATGPT_EXIT.OK : CHATGPT_EXIT.ERROR;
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
