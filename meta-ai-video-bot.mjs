#!/usr/bin/env node
/**
 * meta-ai-video-bot.mjs — Genera videos con Meta AI (meta.ai) y los descarga.
 * ─────────────────────────────────────────────────────────────
 * Lo lanza el puente con --job=<archivo.json>:
 *   { outDir, maxVideos, pauseMinSec, pauseMaxSec,
 *     campaigns: [{ id, title, clips: [{ prompt }] }] }
 * Cada campaña va en UNA conversación nueva: el primer clip con el prompt completo y los
 * siguientes pidiendo "seguí con el clip N" para mantener protagonista, ropa y lugar.
 * Después de cada pedido espera a que aparezca el video NUEVO, lo descarga, hace una pausa
 * y pide el siguiente, hasta completar la cantidad diaria o hasta que Meta avise el límite.
 *
 * Salida:  VIDEO:{"campaignId":"...","clipIndex":0,"file":"/ruta.mp4","prompt":"..."}
 *          LIMIT:{"message":"..."}
 * Código:  0 OK · 1 error · 2 falta iniciar sesión en Meta AI · 3 límite diario alcanzado
 * Variables: META_AI_URL (por defecto https://www.meta.ai/), META_VIDEO_TIMEOUT_MS (6 min).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const META_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2, LIMIT: 3 };
const META_URL = process.env.META_AI_URL || 'https://www.meta.ai/';
const VIDEO_TIMEOUT_MS = Number(process.env.META_VIDEO_TIMEOUT_MS) || 6 * 60_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => console.log(m);

/** Textos con los que Meta AI avisa que no hay más videos por hoy. */
export const LIMIT_RE = /(alcanzaste|llegaste|superaste)[^.]{0,40}l[ií]mite|l[ií]mite (diario|de (hoy|generaci))|daily limit|reached (your|the) limit|limit reached|try again (tomorrow|later)|volv[eé] a intentarlo (ma[ñn]ana|m[aá]s tarde)|vuelve ma[ñn]ana|no pod[eé]s (crear|generar) m[aá]s/i;

/** Texto del pedido para el clip k de una campaña. */
export function clipMessage(campaign, k) {
  const clip = campaign.clips[k];
  if (k === 0) return clip.prompt;
  return `Seguimos con el clip ${k + 1} de la misma historia. Misma protagonista, misma ropa, mismo lugar y misma luz que el clip anterior. ${clip.prompt}`;
}

function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (const a of argv) { const m = a.match(/^--([^=]+)=(.*)$/s); if (m) out[m[1]] = m[2]; }
  return out;
}

const COMPOSER = 'textarea, div[contenteditable="true"][role="textbox"], div[contenteditable="true"]';

async function isLoggedIn(page) {
  const composer = await page.locator(COMPOSER).first().isVisible().catch(() => false);
  if (!composer) return false;
  const loginBtn = page.locator('a:has-text("Iniciar sesión"), button:has-text("Iniciar sesión"), a:has-text("Log in"), button:has-text("Log in")').first();
  // Meta AI deja escribir sin cuenta pero no genera videos: se exige sesión
  return !(await loginBtn.isVisible().catch(() => false));
}

/**
 * Videos de la página. Con `afterText`, solo los que están DESPUÉS de nuestro último mensaje en la
 * conversación: así nunca se toma un video del feed "Descubrir" de Meta AI (que es de otras personas).
 */
async function videoSources(page, afterText = '') {
  return page.evaluate(snippet => {
    const srcOf = v => v.currentSrc || v.src || v.querySelector('source')?.src || '';
    let videos = [...document.querySelectorAll('video')];
    if (snippet) {
      const nodes = [...document.querySelectorAll('div, p, span')].filter(el => (el.innerText || '').trim().startsWith(snippet) && el.children.length <= 3);
      const anchor = nodes[nodes.length - 1];
      if (!anchor) return [];
      videos = videos.filter(v => anchor.compareDocumentPosition(v) & Node.DOCUMENT_POSITION_FOLLOWING);
    }
    return videos.map(srcOf).filter(Boolean);
  }, afterText).catch(() => []);
}

async function lastReplyText(page) {
  return page.evaluate(() => {
    const t = document.body?.innerText || '';
    return t.slice(-1200);
  }).catch(() => '');
}

async function sendMessage(page, text) {
  const box = page.locator(COMPOSER).last();
  await box.waitFor({ state: 'visible', timeout: 30_000 });
  await box.click();
  await page.keyboard.press('Control+A').catch(() => {});
  await page.keyboard.press('Backspace').catch(() => {});
  await page.keyboard.insertText(text);
  await sleep(400);
  const send = page.locator('[aria-label="Enviar"], [aria-label="Send"], [aria-label*="Enviar mensaje"], button[type="submit"]').last();
  if (await send.isVisible().catch(() => false) && await send.isEnabled().catch(() => false)) await send.click();
  else await page.keyboard.press('Enter');
}

/** Espera un video nuevo. Si Meta devuelve imágenes con botón "Animar", lo aprieta. */
async function waitForNewVideo(page, seen, sentText = '') {
  const snippet = sentText.replace(/\s+/g, ' ').trim().slice(0, 40);
  const start = Date.now();
  let animated = false;
  let lastLog = 0;
  while (Date.now() - start < VIDEO_TIMEOUT_MS) {
    const srcs = await videoSources(page, snippet);
    const fresh = srcs.filter(s => !seen.has(s));
    if (fresh.length) {
      await sleep(2500); // que termine de cargar
      return fresh[fresh.length - 1];
    }
    const tail = await lastReplyText(page);
    if (LIMIT_RE.test(tail)) return { limit: tail.match(LIMIT_RE)?.[0] || 'Límite alcanzado' };
    if (!animated) {
      const anim = page.locator('button:has-text("Animar"), button:has-text("Animate"), [aria-label*="Animar"], [aria-label*="Animate"]').last();
      if (await anim.isVisible().catch(() => false)) { await anim.click().catch(() => {}); animated = true; log('🎞 Meta devolvió una imagen: pido que la anime.'); }
    }
    if (Date.now() - lastLog > 30_000) { lastLog = Date.now(); log(`⏳ Esperando el video de Meta AI (${Math.round((Date.now() - start) / 1000)} s)...`); }
    await sleep(3000);
  }
  return null;
}

async function downloadVideo(page, context, src, file) {
  if (src.startsWith('blob:') || src.startsWith('data:')) {
    const b64 = await page.evaluate(async s => {
      const blob = await (await fetch(s)).blob();
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(bin);
    }, src);
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  } else {
    const res = await context.request.get(src, { timeout: 120_000 });
    if (!res.ok()) throw new Error(`No se pudo descargar el video (HTTP ${res.status()})`);
    fs.writeFileSync(file, await res.body());
  }
  const size = fs.statSync(file).size;
  if (size < 20_000) throw new Error('El archivo descargado es demasiado chico: no es un video válido.');
  return size;
}

async function newChat(page) {
  await page.goto(META_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await sleep(4000);
  const btn = page.locator('a:has-text("Nueva conversación"), button:has-text("Nueva conversación"), a:has-text("New chat"), button:has-text("New chat"), [aria-label*="Nueva conversación"], [aria-label*="New chat"]').first();
  if (await btn.isVisible().catch(() => false)) { await btn.click().catch(() => {}); await sleep(2000); }
}

export async function runMetaAiBot(opts) {
  const job = JSON.parse(fs.readFileSync(opts.job, 'utf8'));
  fs.mkdirSync(job.outDir, { recursive: true });
  const maxVideos = Math.max(1, Number(job.maxVideos) || 5);
  const pauseMin = Math.max(5, Number(job.pauseMinSec) || 25) * 1000;
  const pauseMax = Math.max(pauseMin, (Number(job.pauseMaxSec) || 45) * 1000);
  const { launchClientBrowserContext } = await import('./browser-profile-resolver.mjs');
  const { context, page } = await launchClientBrowserContext({
    profileDir: opts['profile-dir'], profileName: opts['profile-name'] || '',
    executablePath: opts['executable-path'] || '', sessionFile: ''
  }, { headless: opts.headless !== '0', viewport: { width: 1280, height: 900 }, myChrome: false, allowRobot: true });

  let done = 0;
  try {
    await newChat(page);
    if (!(await isLoggedIn(page))) { log('🔐 Este perfil no tiene sesión iniciada en Meta AI.'); return META_EXIT.NEEDS_LOGIN; }

    for (const campaign of job.campaigns || []) {
      if (done >= maxVideos) break;
      log(`🎬 Campaña "${campaign.title || campaign.id}" (${campaign.clips.length} clip/s)`);
      const seen = new Set(await videoSources(page));
      for (let k = 0; k < campaign.clips.length && done < maxVideos; k++) {
        const msg = clipMessage(campaign, k);
        await sendMessage(page, msg);
        log(`📨 Pedido el clip ${k + 1}/${campaign.clips.length}.`);
        const got = await waitForNewVideo(page, seen, msg);
        if (got && got.limit) {
          console.log(`LIMIT:${JSON.stringify({ message: got.limit })}`);
          log(`🛑 Meta AI avisó el límite del día después de ${done} video(s).`);
          return META_EXIT.LIMIT;
        }
        if (!got) { log(`⚠️ El clip ${k + 1} no llegó a tiempo; sigo con la próxima campaña.`); break; }
        seen.add(got);
        const file = path.join(job.outDir, `meta_${campaign.id}_${k + 1}_${Date.now().toString(36)}.mp4`);
        try {
          const size = await downloadVideo(page, context, got, file);
          done++;
          console.log(`VIDEO:${JSON.stringify({ campaignId: campaign.id, clipIndex: k, file, prompt: campaign.clips[k].prompt.slice(0, 400), sizeBytes: size })}`);
          log(`⬇️ Video ${done}/${maxVideos} descargado.`);
        } catch (e) {
          log(`⚠️ No se pudo descargar el clip ${k + 1}: ${e.message}`);
          break;
        }
        if (done < maxVideos) {
          const pause = pauseMin + Math.random() * (pauseMax - pauseMin);
          log(`⏸ Pausa de ${Math.round(pause / 1000)} s antes del próximo pedido.`);
          await sleep(pause);
        }
      }
      if (done < maxVideos) await newChat(page);
    }
    log(`✅ Ronda terminada: ${done} video(s).`);
    return META_EXIT.OK;
  } finally {
    await context.close().catch(() => {});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMetaAiBot(parseArgs())
    .then(code => process.exit(code))
    .catch(err => { console.error(`❌ Meta AI: ${err.message}`); process.exit(META_EXIT.ERROR); });
}
