#!/usr/bin/env node
/**
 * chatgpt-text-bot.mjs — Le pide TEXTO a chatgpt.com (no imágenes) con el perfil de Chrome del cliente (KS-<usuario>).
 * ─────────────────────────────────────────────────────────────
 * Lo usa el banco de guiones (script-bank.mjs): una sola charla y varios mensajes seguidos (p. ej. 4 × 25 guiones).
 * No cuenta para el tope diario de imágenes de ChatGPT.
 *
 * Uso:
 *   node chatgpt-text-bot.mjs --job=<archivo.json con {"prompts":["...","..."]}> --account=<usuario_ig>
 * Salida por línea:
 *   ANSWER:{"index":0,"text":"..."}   (una por mensaje respondido)
 *   LIMIT:{"message":"..."}
 * Códigos de salida: 0 = respondió al menos uno · 1 = error · 2 = falta iniciar sesión · 3 = límite
 */
import fs from 'fs';
import { pathToFileURL } from 'url';
import {
  CHATGPT_EXIT, findComposer, detectAuthOrChallenge, detectLimitText, sendPromptToChatgpt
} from './chatgpt-carousel-bot.mjs';

const CHATGPT_URL = process.env.CHATGPT_APP_URL || 'https://chatgpt.com/';
const LOGIN_WAIT_MS = Number(process.env.CHATGPT_LOGIN_WAIT_MS) || 3 * 60_000;
const ANSWER_TIMEOUT_MS = Number(process.env.CHATGPT_TEXT_TIMEOUT_MS) || 5 * 60_000;
// 31-dic: ChatGPT dejó de usar data-message-author-role; ahora marca cada respuesta con data-content-search-unit-key «…:assistant»
const ASSISTANT_SEL = '[data-message-author-role="assistant"], [data-content-search-unit-key$=":assistant"]';
const STOP_SEL = 'button[data-testid="stop-button"], button[aria-label*="Stop" i], button[aria-label*="Detener" i]';
const CONTINUE_SEL = 'button:has-text("Continue generating"), button:has-text("Continuar generando"), button:has-text("Continuar")';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = m => console.log(m);

export function parseTextBotArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (const a of argv) {
    const m = String(a).match(/^--([^=]+)=(.*)$/s);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** Texto de la última respuesta de ChatGPT (si trae bloques de código, solo el código: ahí va el JSON). */
async function readLastAnswer(page) {
  return page.evaluate((sel) => {
    const all = document.querySelectorAll(sel);
    const el = all[all.length - 1];
    if (!el) return { count: 0, text: '' };
    const codes = [...el.querySelectorAll('pre code, pre')].map(c => c.textContent || '');
    const code = codes.length ? codes.reduce((a, b) => (b.length > a.length ? b : a), '') : '';
    return { count: all.length, text: code.trim() || (el.innerText || '').trim() };
  }, ASSISTANT_SEL).catch(() => ({ count: 0, text: '' }));
}

/** Espera a que ChatGPT termine de escribir: sin botón «detener» y el texto quieto 5 s. */
async function waitForAnswer(page, beforeCount, timeoutMs = ANSWER_TIMEOUT_MS) {
  let until = Date.now() + timeoutMs;
  let last = '';
  let stableSince = 0;
  while (Date.now() < until) {
    await sleep(1500);
    const cont = page.locator(CONTINUE_SEL).first();
    if (await cont.isVisible().catch(() => false)) { await cont.click().catch(() => {}); stableSince = Date.now(); last = ''; continue; }
    const { count, text } = await readLastAnswer(page);
    if (count <= beforeCount || !text) continue;
    const writing = await page.locator(STOP_SEL).first().isVisible().catch(() => false);
    // Mientras siga escribiendo, el plazo se corre (un pedido de 100 tarda varios minutos)
    if (writing || text !== last) { if (text !== last) until = Math.max(until, Date.now() + 90_000); last = text; stableSince = Date.now(); continue; }
    if (Date.now() - stableSince >= 5000) return text;
  }
  return last;
}

export async function runChatgptTextBot(opts = {}) {
  const job = JSON.parse(fs.readFileSync(opts.job, 'utf8'));
  const prompts = (Array.isArray(job.prompts) ? job.prompts : []).map(p => String(p || '').trim()).filter(Boolean);
  const account = String(opts.account || '').replace(/^@/, '').trim();
  if (!account || !prompts.length) {
    log('❌ Faltan la cuenta (--account) o los mensajes (prompts) para ChatGPT.');
    return CHATGPT_EXIT.ERROR;
  }

  const { chromium } = await import('@xmorse/playwright-core');
  const { ensurePlaywriterReady, acquireChromeTurn, getPlaywriterCdpUrl, extensionIdFromCdpUrl, wasOpenedByBot, minimizeChromeWindow, trackOpenedTabs, closeChromeAfterTask } = await import('./playwriter-helper.mjs');
  const releaseTurn = await acquireChromeTurn(`chatgpt-text @${account}`, { log });
  let browser = null;
  let tracker = null;
  let keepLoginTab = null;
  let page;
  try {
    await ensurePlaywriterReady({ log, account, skipInstagram: true, serviceLabel: 'ChatGPT' });
    const cdpUrl = await getPlaywriterCdpUrl({ account, log, skipInstagram: true, serviceLabel: 'ChatGPT' });
    const extId = extensionIdFromCdpUrl(cdpUrl);
    browser = await chromium.connectOverCDP(cdpUrl);
    const context = browser.contexts()[0];
    if (!context) throw new Error('No encontré la ventana de Chrome del perfil del cliente.');
    tracker = trackOpenedTabs(context);
    page = await context.newPage();
    if (process.env.KS_MINIMIZE_CHROME !== '0' && extId && wasOpenedByBot(extId)) {
      await minimizeChromeWindow(context, page, { log });
    }
  } catch (err) {
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
    await closeChromeAfterTask(log).catch(() => {});
    throw err;
  }

  let answered = 0;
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
        if (!await detectAuthOrChallenge(page) && await findComposer(page, 2000)) { ready = true; break; }
      }
      if (!ready) { keepLoginTab = page; return CHATGPT_EXIT.NEEDS_LOGIN; }
      try {
        const { resolveBotHelp } = await import('./chrome-profiles.mjs');
        resolveBotHelp({ account, bot: 'ChatGPT' });
      } catch {}
    }

    // Con `target`, se cuentan los objetos («"title"») que van llegando: si ChatGPT cortó antes de completar, en la
    // misma charla se le manda `followUp` («seguí…») hasta `maxFollowUps` veces.
    const target = Math.max(0, Number(job.target) || 0);
    const followUp = String(job.followUp || '').trim();
    let followUpsLeft = target && followUp ? Math.max(0, Math.min(20, Number(job.maxFollowUps) || 0)) : 0;
    const seenTitles = new Set();
    for (let i = 0; i < prompts.length; i++) {
      const { count: before } = await readLastAnswer(page);
      await sendPromptToChatgpt(page, prompts[i]);
      log(`✍️ Mensaje ${i + 1}/${prompts.length} enviado a ChatGPT (KS-${account}).`);
      const text = await waitForAnswer(page, before);
      const limit = await detectLimitText(page, { includeAssistantTurns: true });
      if (limit && (!text || text.length < 400)) {
        console.log(`LIMIT:${JSON.stringify({ message: limit.message, resetAt: limit.resetAt || null, resetText: limit.resetText || '' })}`);
        log('🛑 ChatGPT mostró un límite: corto la tanda acá.');
        return answered ? CHATGPT_EXIT.OK : CHATGPT_EXIT.LIMIT;
      }
      if (!text) { log(`⚠️ El mensaje ${i + 1} quedó sin respuesta.`); break; }
      console.log(`ANSWER:${JSON.stringify({ index: i, text })}`);
      answered++;
      // Se cuentan títulos DISTINTOS (si ChatGPT repite, no suma)
      const before2 = seenTitles.size;
      for (const m of text.matchAll(/"title"\s*:\s*"([^"]{3,120})"/g)) seenTitles.add(m[1].toLowerCase().replace(/\s+/g, ' ').trim());
      if (seenTitles.size === before2) followUpsLeft = 0; // si un «seguí» no trajo nada nuevo, no se insiste
      if (target) log(`📦 Van ${seenTitles.size}/${target} guiones distintos.`);
      if (i + 1 === prompts.length && target && seenTitles.size < target && followUpsLeft > 0) {
        followUpsLeft--;
        prompts.push(followUp);
      }
      if (i + 1 < prompts.length) await sleep(3000);
    }
    log(`✅ ChatGPT respondió ${answered}/${prompts.length} mensaje(s).`);
    return answered ? CHATGPT_EXIT.OK : CHATGPT_EXIT.ERROR;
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
  runChatgptTextBot(parseTextBotArgs())
    .then(code => { process.exitCode = code; })
    .catch(err => { console.error(`❌ ChatGPT Text Bot: ${err.message}`); process.exitCode = CHATGPT_EXIT.ERROR; });
}
