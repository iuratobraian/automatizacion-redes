#!/usr/bin/env node
/**
 * Bot de Google Flow (flow.google.com) para dibujos animados: genera clips de video con la cuenta premium
 * abierta en tu Chrome (vía Playwriter), los descarga y, si son 2 o más, los une en un reel.
 *
 * Flow no tiene API: el bot usa la pantalla de Flow como lo harías a mano.
 *   node flow-video-bot.mjs --saldo                         → solo lee los puntos que quedan
 *   node flow-video-bot.mjs --plan=plan.json --salida=dir   → genera los clips del plan y arma el reel
 *   --simular         → deja Flow configurado y muestra cuántos puntos costaría cada clip, sin generar
 *   --cuenta=<email>  (opcional) usar solo el Chrome donde Flow tiene abierta esa cuenta de Google
 *
 * plan.json: { titulo, formato:'9:16', resolucion:'720p', clips:[{ prompt, duracion:10 }], unir:true, maxPuntosClip:40,
 *              personaje:'Marta' (personaje guardado en el proyecto), continuidad:true (cada clip arranca del último cuadro del anterior) }
 * Cada evento sale por consola como una línea `FLOW:{json}` (saldo, proyecto, costo, clip, reel, error).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinClips, looksLikeMp4, clampDuration, parseArgs, lastFrame } from './cartoon-story-bot.mjs';
import { attachCharacter, attachImage, attachStartFrame } from './flow-ingredients.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
export const FLOW_HOME = 'https://flow.google.com/';
export const FLOW_EXIT = { OK: 0, ERROR: 1, NEEDS_LOGIN: 2, LIMIT: 3, WRONG_ACCOUNT: 4 };
const MAX_CLIPS = 3;

// Flow está en español o en inglés según la cuenta: cada selector tiene las dos versiones.
const SEL = {
  account: '[aria-label^="Cuenta de Google"], [aria-label^="Google Account"]',
  accountInfo: '[aria-label="Información de la cuenta"], [aria-label="Account information"]',
  newProject: 'button:has-text("Nuevo proyecto"), button:has-text("New project")',
  projectsTab: '[role=tab]:has-text("Proyectos"), [role=tab]:has-text("Projects"), button:has-text("Proyectos"), button:has-text("Projects")',
  settings: 'button[aria-label="Activador de ajustes"], button[aria-label="Settings trigger"], button[aria-label="Settings"]',
  prompt: '[aria-label="¿Qué quieres crear?"], [aria-label="What do you want to create?"]',
  start: 'button[aria-label="Iniciar generación"], button[aria-label="Start generation"]',
  model: 'button[aria-label="Seleccionar familia de modelos"], button[aria-label="Select model family"]',
  slider: 'flow-duration-slider input[type=range]',
  sliderValue: 'flow-duration-slider .duration-slider-value',
  cost: 'flow-credit-cost-label, .credit-cost-label'
};
const LIMIT_RE = /no (tienes|ten[eé]s) suficientes puntos|puntos insuficientes|not enough (credits|points)|insufficient (credits|points)|out of (credits|points)/i;
const FAIL_RE = /no se pudo generar|error al generar|generation failed|failed to generate|infring|pol[ií]tica|violat/i;

// ── Funciones puras (con tests) ─────────────────────────────
/** "1.050 puntos" / "1,050 credits" → 1050 */
export function parseNumber(txt) {
  const n = Number(String(txt || '').replace(/[.,\s](?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** Costo que Flow muestra antes de generar ("La generación consumirá 24 puntos"). */
export function parseCost(text) {
  const m = String(text || '').match(/([\d.,]+)\s*(puntos|points|cr[eé]ditos|credits)/i);
  return m ? parseNumber(m[1]) : null;
}

/** Saldo del menú de cuenta ("1.050 puntos de Google Flow · Se restablece el 15 ene a las 1:29"). */
export function parseBalance(text) {
  const t = String(text || '');
  const m = t.match(/([\d.,]+)\s*(puntos|points|cr[eé]ditos|credits)\s+(de\s+)?Google Flow/i) || t.match(/Google Flow\s+(puntos|points|credits)[:\s]+([\d.,]+)/i);
  if (!m) return null;
  const puntos = parseNumber(/^\d/.test(m[1]) ? m[1] : m[2]);
  const r = t.match(/(?:Se restablece el|Resets on|Renews on)\s+([^\n]+)/i);
  const plan = (t.match(/\b(PRO|ULTRA|Pro|Ultra)\b/) || [])[1] || '';
  return { puntos, reset: r ? r[1].trim().slice(0, 40) : '', plan };
}

/** Pasos del deslizador de duración de Flow: va de 3 s (posición 0) a 15 s (posición 12). */
export function sliderSteps(sec) {
  return clampDuration(sec) - 3;
}

export function normalizePlan(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const clips = (Array.isArray(p.clips) ? p.clips : [])
    .map(c => ({ prompt: String(c?.prompt || '').trim().slice(0, 4000), duracion: clampDuration(c?.duracion || 10) }))
    .filter(c => c.prompt);
  if (!clips.length) throw new Error('El plan no tiene clips con "prompt".');
  if (clips.length > MAX_CLIPS) throw new Error(`Máximo ${MAX_CLIPS} clips por reel.`);
  return {
    titulo: String(p.titulo || 'Dibujo animado').slice(0, 120),
    formato: p.formato === '16:9' ? '16:9' : '9:16',
    resolucion: p.resolucion === '360p' ? '360p' : '720p',
    clips,
    unir: p.unir !== false,
    proyecto: /^https:\/\/flow\.google\.com\/project\/[\w-]+$/.test(String(p.proyecto || '')) ? p.proyecto : '',
    maxPuntosClip: Math.max(5, Math.min(200, Number(p.maxPuntosClip) || 40)),
    personaje: String(p.personaje || '').trim().slice(0, 40),
    // Personajes prediseñados (no viven en Flow): sus imágenes locales se suben como referencia en clip 1.
    personajeImg: /\.(jpe?g|png|webp)$/i.test(String(p.personajeImg || '')) ? path.resolve(String(p.personajeImg)) : '',
    personajeImgs: (() => {
      const list = [];
      const add = v => {
        const s = String(v || '').trim();
        if (!/\.(jpe?g|png|webp)$/i.test(s)) return;
        const resolved = path.resolve(s);
        if (!list.includes(resolved) && list.length < 3) list.push(resolved);
      };
      add(p.personajeImg);
      if (Array.isArray(p.personajeImgs)) for (const x of p.personajeImgs) add(x);
      return list;
    })(),
    continuidad: p.continuidad === true
  };
}

export function emit(type, data = {}) {
  console.log(`FLOW:${JSON.stringify({ type, ...data })}`);
}

// ── Navegador ───────────────────────────────────────────────
const wait = ms => new Promise(r => setTimeout(r, ms));

/** Con la ventana minimizada los clics normales no andan: se hace clic desde la página. */
async function jsClick(page, selector, { last = false } = {}) {
  const loc = page.locator(selector);
  if (!(await loc.count())) return false;
  await (last ? loc.last() : loc.first()).evaluate(el => el.click());
  await wait(900);
  return true;
}

async function radio(page, label) {
  return jsClick(page, `button[role=radio]:has-text("${label}")`);
}

async function accountLabel(page) {
  return page.locator(SEL.account).first().getAttribute('aria-label', { timeout: 3000 }).catch(() => '');
}

/** Abre Flow en el Chrome correcto: el que tiene la cuenta pedida (o tu Chrome personal si no se pide ninguna). */
export async function openFlow({ cuenta, log }) {
  const { chromium } = await import('@xmorse/playwright-core');
  const h = await import('./playwriter-helper.mjs');
  const { getCdpUrl } = await import('playwriter');
  await h.ensurePlaywriterReady({ log });
  // Flow tiene su propio lugar además de las ventanas de los otros bots (avatar, carruseles): no espera a que terminen.
  const release = await h.acquireChromeTurn('flow-dibujos', { log, maxSlots: Math.max(1, Math.min(5, Number(process.env.KS_MAX_CHROME_WINDOWS) || 5)) });
  const want = String(cuenta || '').toLowerCase();
  try {
    const st = await h.daemonStatus();
    // Sin cuenta pedida se prueba primero el Chrome sin email visible (tu perfil personal) y se acepta solo uno con plan PRO/ULTRA.
    const rank = e => (want && String(e.profile?.email || '').toLowerCase() === want ? 0 : !e.profile?.email ? 1 : 2);
    const candidates = [...st.extensions].sort((a, b) => rank(a) - rank(b));
    let sawLogin = false;
    for (const ext of candidates) {
      const browser = await chromium.connectOverCDP(getCdpUrl({ extensionId: ext.extensionId })).catch(() => null);
      if (!browser) continue;
      const context = browser.contexts()[0];
      const tracker = context ? h.trackOpenedTabs(context) : null;
      const page = context ? await context.newPage().catch(() => null) : null;
      if (page) {
        await page.goto(FLOW_HOME, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
        await page.locator(SEL.account).first().waitFor({ timeout: 20_000 }).catch(() => {});
        const label = (await accountLabel(page)) || '';
        let ok = false;
        try {
          if (label && want) ok = label.toLowerCase().includes(want);
          else if (label) {
            const bal = await readBalance(page);
            // Flow cambia seguido dónde muestra el plan: si no se pudo leer, se acepta tu Chrome personal
            // (el sin email de cliente) con sesión de Google; si no hay puntos, Flow lo avisa al generar.
            ok = /PRO|ULTRA/i.test(bal?.plan || '') || (!bal && rank(ext) === 1);          }
        } catch { ok = false; }
        if (!label) sawLogin = true;
        else if (ok) {
          const close = async () => {
            await page.close().catch(() => {});
            await tracker?.closeAll().catch(() => {});
            await browser.close().catch(() => {});
            release();
          };
          return { page, close };
        }
        await page.close().catch(() => {});
      }
      await tracker?.closeAll().catch(() => {});
      await browser.close().catch(() => {});
    }
    release();
    const err = new Error(sawLogin && !want
      ? 'Flow no tiene una cuenta de Google iniciada en tu Chrome. Entrá a flow.google.com con la cuenta premium y reintentá.'
      : 'Ningún Chrome abierto tiene Flow con la cuenta premium (PRO). Abrí tu Chrome con esa cuenta y reintentá.');
    err.code = sawLogin && !want ? FLOW_EXIT.NEEDS_LOGIN : FLOW_EXIT.WRONG_ACCOUNT;
    throw err;
  } catch (err) {
    release();
    throw err;
  }
}

/** El inicio nuevo de Flow ("¿Qué quieres crear?") esconde el menú de cuenta y el botón de proyecto: pasa a la pestaña Proyectos. */
async function showProjects(page) {
  if (await page.locator(SEL.newProject).count()) return;
  if (!/\/project\//.test(page.url()) && await jsClick(page, SEL.projectsTab)) {
    await page.locator(SEL.newProject).first().waitFor({ timeout: 15_000 }).catch(() => {});
  }
}

export async function readBalance(page) {
  if (!(await page.locator(SEL.accountInfo).count())) await showProjects(page);
  if (!(await page.locator(SEL.accountInfo).count())) {
    // Algunas versiones de Flow muestran el saldo solo dentro de un proyecto: entra al más reciente.
    const id = await page.evaluate(() => (document.body.innerHTML.match(/project\/([0-9a-f-]{36})/) || [])[1] || '');
    if (id) await page.goto(`${FLOW_HOME}project/${id}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    // Cuenta sin proyectos: el saldo solo se ve adentro de uno, así que se crea uno vacío (sin generar nada).
    else await newProject(page).catch(() => {});
  }
  let info = null;
  for (let attempt = 0; attempt < 3 && !info; attempt++) {
    await page.locator(SEL.accountInfo).first().waitFor({ timeout: attempt ? 8000 : 4000 }).catch(() => {});
    await wait(attempt ? 2500 : 1500);
    if (!(await jsClick(page, SEL.accountInfo))) continue;
    for (let i = 0; i < 8 && !info; i++) {
      await wait(700);
      info = parseBalance(await page.evaluate(() => document.body.innerText).catch(() => ''));
    }
  }
  await page.keyboard.press('Escape').catch(() => {});
  await wait(500);
  return info;
}

export async function newProject(page) {
  if (/\/project\//.test(page.url())) { await page.goto(FLOW_HOME, { waitUntil: 'domcontentloaded' }); await wait(4000); }
  await showProjects(page);
  if (!(await jsClick(page, SEL.newProject))) throw new Error('No encontré el botón "Nuevo proyecto" en Flow.');
  await page.waitForURL(/\/project\//, { timeout: 30_000 });
  await page.locator(`${SEL.prompt}, [contenteditable="true"]`).first().waitFor({ timeout: 35_000 });
  return page.url();
}

/** Si el proyecto arranca en el nuevo panel lateral / modo Agente (spark), lo cierra y pasa a modo directo con barra de video. */
async function ensureDirectMode(page) {
  const closePanel = page.locator('button[aria-label="Cerrar"], button[aria-label="Close"]').filter({ hasText: /right_panel_close/ }).first();
  if (await closePanel.isVisible().catch(() => false)) {
    await closePanel.click().catch(() => {});
    await wait(700);
  }
  const agentToggle = page.locator('button[aria-label="Agente de Flow"], button[aria-label="Flow Agent"]').first();
  if (await agentToggle.isVisible().catch(() => false)) {
    const icon = (await agentToggle.innerText().catch(() => '')).trim();
    // "spark" = Agente ON (sin barra de Video/Nano Banana); "spark_off" = modo directo con selector de Video.
    if (icon === 'spark') {
      await agentToggle.click().catch(() => {});
      await wait(900);
    }
  }
}

/** Deja Flow en: Vídeo · (Fotogramas para continuidad | Ingredientes para escena 1) · formato · Omni 1.2 Flash · resolución · x1 · duración. Devuelve el costo que muestra. */
async function configureVideo(page, { formato, resolucion, duracion, useFrames = false }) {
  await ensureDirectMode(page);
  const panelOpen = async () => (await page.locator('button[role=radio]').count()) > 0;
  for (let i = 0; i < 3 && !(await panelOpen()); i++) { await jsClick(page, SEL.settings); await wait(1200); }
  if (!(await panelOpen())) throw new Error('No pude abrir los ajustes de generación de Flow.');
  // Hay proyectos con selector Imagen/Vídeo (por defecto arranca en Nano Banana Imagen) y otros solo de video.
  if (!(await page.locator(SEL.slider).count())) {
    (await radio(page, 'Vídeo')) || (await radio(page, 'Video'));
    await page.locator(SEL.slider).first().waitFor({ timeout: 6000 }).catch(() => {});
    if (!(await page.locator(SEL.slider).count())) {
      const radios = (await page.locator('button[role=radio]').allInnerTexts().catch(() => []))
        .map(r => r.replace(/\s+/g, ' ').trim()).filter(Boolean);
      throw new Error(`No encontré la opción de Video en los ajustes de Flow (opciones vistas: ${radios.join(', ')}).`);
    }
  }
  if (useFrames) {
    (await radio(page, 'Fotogramas')) || (await radio(page, 'Frames'));
  } else {
    (await radio(page, 'Ingredientes')) || (await radio(page, 'Ingredients'));
  }
  await radio(page, formato);
  const checked = async label => page.locator(`button[role=radio]:has-text("${label}")`).first()
    .evaluate(b => b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-selected') === 'true').catch(() => false);
  if (!(await checked(formato))) {
    await page.locator(`button[role=radio]:has-text("${formato}")`).first().click().catch(() => {});
    await wait(600);
  }
  if (!(await checked(formato))) throw new Error(`Flow no quedó en formato ${formato}.`);
  const model = page.locator(SEL.model).first();
  if ((await model.count()) && !/Omni/i.test(await model.innerText())) {
    await model.evaluate(b => b.click());
    await wait(800);
    await jsClick(page, '[role=menuitem]:has-text("Omni")');
  }
  if ((await model.count()) && !/Omni/i.test(await model.innerText())) throw new Error('Flow no quedó con el modelo Omni 1.2 Flash.');
  await radio(page, resolucion);
  if (!(await checked(resolucion))) throw new Error(`Flow no quedó en ${resolucion}.`);
  await radio(page, 'x1');
  const slider = page.locator(SEL.slider).first();
  if (await slider.count()) {
    await slider.focus();
    await page.keyboard.press('Home');
    for (let i = 0; i < sliderSteps(duracion); i++) { await page.keyboard.press('ArrowRight'); await wait(120); }
    await wait(700);
  }
  const shown = await page.locator(SEL.sliderValue).first().innerText().catch(() => '');
  const x1 = page.locator('button[role=radio]:has-text("x1")').first();
  if ((await x1.count()) && !(await x1.evaluate(b => b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-selected') === 'true'))) throw new Error('Flow no quedó en 1 video por pedido (x1).');
  if (parseInt(shown, 10) !== clampDuration(duracion)) throw new Error(`Flow no tomó la duración de ${duracion} s (muestra ${shown}).`);
  const cost = parseCost(await page.locator(SEL.cost).first().innerText().catch(() => ''));
  await page.keyboard.press('Escape').catch(() => {});
  await wait(500);
  return cost;
}

/**
 * Una clave por cada tarjeta de VIDEO del proyecto (nunca imágenes subidas como camila.jpg).
 * En la UI nueva de Flow, cada tarjeta de video muestra `play_circle` y al pasar el mouse monta <video>
 * con la misma URL base `/asb/<id>`. Normalizamos quitando el sufijo `=mm,...` para no duplicar claves.
 */
const TILE_KEYS = () => {
  const norm = s => String(s || '').split('=')[0].trim();
  const keys = [];
  for (const btn of document.querySelectorAll('button[aria-label="Descargar"], button[aria-label="Download"]')) {
    let el = btn;
    for (let i = 0; el && i < 7; i++, el = el.parentElement) {
      const txt = (el.innerText || '').trim();
      const v = el.querySelector('video');
      if (v) { const k = norm(v.currentSrc || v.src); if (k) keys.push(k); break; }
      if (/play_circle/i.test(txt)) {
        const im = el.querySelector('img[src*="/asb/"], img[src*="flow-content.google"]');
        if (im) { const k = norm(im.currentSrc || im.src); if (k) keys.push(k); break; }
      }
      if (el.querySelectorAll('button[aria-label="Descargar"], button[aria-label="Download"]').length > 1) break;
    }
  }
  return [...new Set(keys)];
};
async function videoSources(page) {
  return page.evaluate(TILE_KEYS);
}

/** Escribe el pedido; `beforeStart` adjunta ingredientes después del texto (borrar el texto no se los lleva) y antes de enviar.
 *  Con `attachFirst: true` (modo Fotogramas), adjunta el cuadro `Inicio` ANTES de escribir para que el texto no tape el slot. */
async function submitPrompt(page, prompt, { beforeStart, attachFirst = false } = {}) {
  if (attachFirst && beforeStart) await beforeStart();
  const box = page.locator(SEL.prompt).first();
  await box.evaluate(el => el.focus());
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(prompt);
  await wait(800);
  if (!attachFirst && beforeStart) await beforeStart();
  if (!(await jsClick(page, SEL.start))) throw new Error('No encontré el botón para iniciar la generación.');
}

/** Pedido para el agente de Flow: deja fijos cantidad, duración, formato y calidad (si no, elige él). */
export function agentPrompt(prompt, { duracion, formato, resolucion }) {
  return `${prompt}\n\nGenerá exactamente 1 video (no imágenes) de ${clampDuration(duracion)} segundos, formato ${formato}, ${resolucion}, con el modelo Omni 1.2 Flash.`;
}

/** Último costo que propone el agente ("¿Quieres que empiece a generar 1 vídeo, que cuesta 12 puntos?"). */
export function parseAgentCost(text) {
  const all = [...String(text || '').matchAll(/(?:cuesta|costar[áa]|costing|costs?|consumir[áa])\D{0,20}?([\d.,]+)\s*(?:puntos|points|cr[eé]ditos|credits)/gi)];
  return all.length ? parseNumber(all[all.length - 1][1]) : null;
}

/**
 * Proyectos con agente: después de pedir, Flow propone el video con su costo y espera "Aprobar".
 * Aprueba solo si el costo está dentro del tope y del saldo; si propone algo más corto que lo pedido, se lo corrige una vez.
 * Devuelve el costo aprobado, o null si es un proyecto clásico (genera directo, sin aprobación).
 */
async function approveAgentProposal(page, { maxPuntos, saldo, esperado, duracion, formato, resolucion }) {
  const activeRows = () => page.evaluate(() => [...document.querySelectorAll('.option-row')]
    .filter(r => !r.classList.contains('read-only')).map(r => (r.innerText || '').replace(/\s+/g, ' ').replace(/^(check|close)\s*/, '').trim()));
  let corrected = false;
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await wait(3000);
    if ((await videoSources(page)).length > (page.__videosBefore || 0)) return null;
    const rows = await activeRows();
    if (!rows.some(r => /^(Aprobar|Approve)$/i.test(r))) continue;
    const cost = parseAgentCost(await page.evaluate(() => document.body.innerText));
    const click = label => page.evaluate(l => {
      const row = [...document.querySelectorAll('.option-row')].find(r => !r.classList.contains('read-only') && new RegExp(`^(check|close)?\\s*(${l})$`, 'i').test((r.innerText || '').replace(/\s+/g, ' ').trim()));
      if (row) row.click();
      return Boolean(row);
    }, label);
    if (cost == null || cost > maxPuntos || (saldo != null && cost > saldo)) {
      await click('Rechazar|Reject');
      throw Object.assign(new Error(cost == null ? 'El agente de Flow no dijo cuánto cuesta: no apruebo a ciegas.' : `El agente de Flow pide ${cost} puntos (tope ${maxPuntos}${saldo != null ? `, quedan ${saldo}` : ''}).`), { code: FLOW_EXIT.LIMIT });
    }
    if (esperado && cost < esperado * 0.8 && !corrected) {
      corrected = true;
      await click('Rechazar|Reject');
      await wait(1500);
      await submitPrompt(page, `Necesito el video de exactamente ${clampDuration(duracion)} segundos, ${formato}, ${resolucion} (unos ${esperado} puntos). Proponelo de nuevo así.`);
      continue;
    }
    if (!(await click('Aprobar|Approve'))) throw new Error('No pude aprobar la propuesta del agente de Flow.');
    return cost;
  }
  return null;
}

/** Espera que aparezca un video nuevo; corta si Flow avisa falta de puntos o rechazo. */
async function waitNewVideo(page, before, { maxWaitMs = 10 * 60_000 } = {}) {
  const deadline = Date.now() + maxWaitMs;
  const known = new Set(before);
  let candidate = '';
  while (Date.now() < deadline) {
    await wait(5000);
    const text = await page.evaluate(() => document.body.innerText).catch(() => '');
    if (LIMIT_RE.test(text)) { const e = new Error('Flow avisa que no quedan puntos suficientes.'); e.code = FLOW_EXIT.LIMIT; throw e; }
    const all = await videoSources(page);
    const fresh = all.filter(s => !known.has(s));
    // Tiene que haber más videos que antes y el mismo nuevo en dos vueltas seguidas (evita tarjetas viejas que cargan tarde).
    if (fresh.length === 1 && all.length > before.length && fresh[0] === candidate) return fresh[0];
    candidate = fresh.length === 1 && all.length > before.length ? fresh[0] : '';
    const fail = text.match(FAIL_RE);
    if (fail && !before.text?.includes(fail[0])) throw new Error(`Flow no pudo generar el clip (${fail[0]}).`);
  }
  throw new Error('El clip tardó más de 10 minutos en aparecer.');
}

/**
 * Baja el video directo via `context.request.get(src)` si ya tenemos una URL autenticada de video
 * (`/asb/` o `flow-content.google`), evitando popups, cancelaciones de Playwriter y errores CORS.
 * Si no es una URL directa válida, cae al botón Descargar.
 */
async function downloadVideo(page, src, outFile) {
  const baseKey = String(src || '').split('=')[0].trim();
  const tryFetch = async (targetUrl) => {
    if (!targetUrl || !/^https:\/\/(flow\.google\.com\/asb\/|flow-content\.google\/)/.test(targetUrl)) return 0;
    try {
      const ctxRes = await page.context().request.get(targetUrl, { timeout: 120_000 });
      if (ctxRes.ok()) {
        const buf = Buffer.from(await ctxRes.body());
        if (looksLikeMp4(buf)) {
          fs.writeFileSync(`${outFile}.tmp`, buf);
          fs.renameSync(`${outFile}.tmp`, outFile);
          return buf.length;
        }
      }
    } catch {}
    return 0;
  };

  // 1) Si ya viene una URL de video completa, bajar directo.
  const directBytes = await tryFetch(src);
  if (directBytes) return directBytes;

  // 2) En Flow nuevo, el <video> se monta al pasar el mouse sobre su tarjeta `play_circle`:
  //    movemos el mouse sobre la tarjeta exacta (`baseKey`) y extraemos su <video> src real.
  try {
    const pos = await page.evaluate(bk => {
      const norm = s => String(s || '').split('=')[0].trim();
      for (const btn of document.querySelectorAll('button[aria-label="Descargar"], button[aria-label="Download"]')) {
        let el = btn;
        for (let i = 0; el && i < 7; i++, el = el.parentElement) {
          if (el.querySelectorAll('button[aria-label="Descargar"], button[aria-label="Download"]').length > 1) break;
          const m = el.querySelector('video, img[src*="/asb/"], img[src*="flow-content.google"]');
          if (m && norm(m.currentSrc || m.src) === bk) {
            const r = el.getBoundingClientRect();
            return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
          }
        }
      }
      return null;
    }, baseKey);
    if (pos) {
      await page.mouse.move(pos.x, pos.y);
      await wait(1800);
      const mountedUrl = await page.evaluate(bk => {
        const norm = s => String(s || '').split('=')[0].trim();
        for (const v of document.querySelectorAll('video')) {
          const u = v.currentSrc || v.src || '';
          if (norm(u) === bk) return u;
        }
        return '';
      }, baseKey);
      const hoverBytes = await tryFetch(mountedUrl);
      if (hoverBytes) return hoverBytes;
    }
  } catch {}
  let url = /^https:\/\/flow-content\.google\//.test(src) ? src : '';
  if (!url) {
    const dlPromise = page.waitForEvent('download', { timeout: 25_000 }).catch(() => null);
    const respPromise = page.waitForResponse(
      r => (r.status() < 400) && (
        /^https:\/\/flow-content\.google\/video\//.test(r.url()) ||
        /googlevideo\.com|flow-content\.google/i.test(r.url()) ||
        (String(r.headers()?.['content-type'] || '').toLowerCase().includes('video/'))
      ),
      { timeout: 25_000 }
    ).catch(() => null);
    const clicked = await page.evaluate(key => {
      for (const b of document.querySelectorAll('button[aria-label="Descargar"], button[aria-label="Download"]')) {
        let el = b;
        for (let i = 0; el && i < 10; i++, el = el.parentElement) {
          const m = el.querySelector('video, img[src*="/asb/"], img[src*="flow-content.google"]');
          if (m) { if ((m.currentSrc || m.src) === key) { b.click(); return true; } break; }
        }
      }
      return false;
    }, src);
    if (!clicked) throw new Error('No encontré el botón Descargar del clip nuevo.');
    const [resp, dl] = await Promise.all([respPromise, dlPromise]);
    if (resp) {
      try {
        const body = await resp.body();
        if (looksLikeMp4(body)) {
          fs.writeFileSync(`${outFile}.tmp`, body);
          fs.renameSync(`${outFile}.tmp`, outFile);
          return body.length;
        }
      } catch {}
      url = resp.url() || '';
    }
    if (!url && dl) {
      try {
        await dl.saveAs(`${outFile}.tmp`);
        const buf = fs.readFileSync(`${outFile}.tmp`);
        if (looksLikeMp4(buf)) {
          fs.renameSync(`${outFile}.tmp`, outFile);
          return buf.length;
        }
        fs.rmSync(`${outFile}.tmp`, { force: true });
      } catch {
        fs.rmSync(`${outFile}.tmp`, { force: true });
      }
      const dlUrl = String(dl.url?.() || '');
      if (/^https?:\/\//i.test(dlUrl)) url = dlUrl;
      // Si Playwriter canceló saveAs(), leer el .mp4 recién bajado de ~/Descargas o ~/Downloads si existe.
      if (!url) {
        try {
          const suggested = dl.suggestedFilename?.() || '';
          for (const folder of ['Descargas', 'Downloads']) {
            const candidate = suggested ? path.join(os.homedir(), folder, suggested) : '';
            if (candidate && fs.existsSync(candidate)) {
              const buf = fs.readFileSync(candidate);
              if (looksLikeMp4(buf)) {
                fs.writeFileSync(`${outFile}.tmp`, buf);
                fs.renameSync(`${outFile}.tmp`, outFile);
                return buf.length;
              }
            }
          }
        } catch {}
      }
    }
    // Último recurso: si es un blob/https en un elemento <video> de la misma tarjeta, bajarlo dentro de la pestaña.
    if (!url) {
      const b64 = await page.evaluate(async key => {
        const findVideo = () => {
          for (const b of document.querySelectorAll('button[aria-label="Descargar"], button[aria-label="Download"]')) {
            let el = b;
            for (let i = 0; el && i < 10; i++, el = el.parentElement) {
              const m = el.querySelector('video, img[src*="/asb/"], img[src*="flow-content.google"]');
              if (m && (m.currentSrc || m.src) === key) {
                const v = el.querySelector('video');
                return v?.currentSrc || v?.src || '';
              }
            }
          }
          return '';
        };
        const vsrc = findVideo();
        if (!vsrc) return '';
        const r = await fetch(vsrc, { credentials: 'include' });
        if (!r.ok) return '';
        const bytes = new Uint8Array(await r.arrayBuffer());
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(bin);
      }, src).catch(() => '');
      if (b64) {
        const buf = Buffer.from(b64, 'base64');
        if (!looksLikeMp4(buf)) throw new Error('Lo que bajó Flow no es un video MP4.');
        fs.writeFileSync(`${outFile}.tmp`, buf);
        fs.renameSync(`${outFile}.tmp`, outFile);
        return buf.length;
      }
    }
    if (!url) throw new Error('Flow no entregó el archivo del clip.');
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`La descarga del clip falló (HTTP ${res.status}).`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!looksLikeMp4(buf)) throw new Error('Lo descargado no es un video MP4 válido.');
  fs.writeFileSync(`${outFile}.tmp`, buf);
  fs.renameSync(`${outFile}.tmp`, outFile);
  return buf.length;
}

/** Adjunta al pedido: en modo `Fotogramas` (clips 2+), el último cuadro del clip anterior en el slot `Inicio`;
 *  en modo `Ingredientes` (clip 1), la foto de referencia del personaje fijo. */
async function attachIngredients(page, plan, i, outDir, log, { useFrames = false } = {}) {
  if (useFrames && i > 0 && validClip(clipFile(outDir, i - 1))) {
    const frameFile = await lastFrame(clipFile(outDir, i - 1), path.join(outDir, `cuadro-${String(i).padStart(2, '0')}.png`));
    try { await attachStartFrame(page, frameFile); log(`🎞️ Cuadro inicial cargado en modo Fotogramas (continuidad exacta desde Clip ${i}).`); }
    catch (err) {
      log(`⚠️ Fotogramas (${err.message}); usando respaldo por adjunto de imagen.`);
      try { await attachImage(page, frameFile); }
      catch (err2) { log(`⚠️ Continuidad: ${err2.message}`); emit('aviso', { clip: i + 1, message: `Continuidad: ${err2.message}` }); }
    }
    return;
  }
  const imgs = Array.isArray(plan.personajeImgs) && plan.personajeImgs.length
    ? plan.personajeImgs
    : (plan.personajeImg ? [plan.personajeImg] : []);
  if (imgs.length) {
    let attached = 0;
    for (const img of imgs) {
      try {
        await attachImage(page, img);
        attached++;
      } catch (err) {
        log(`⚠️ Personaje (${path.basename(img)}): ${err.message}`);
        emit('aviso', { clip: i + 1, message: `Personaje (${path.basename(img)}): ${err.message}` });
      }
    }
    if (attached) log(`👥 Elenco adjuntado en Flow: ${attached}/${imgs.length} personaje(s) con foto real.`);
  } else if (plan.personaje) {
    try { await attachCharacter(page, plan.personaje); }
    catch (err) { log(`⚠️ ${err.message}`); emit('aviso', { clip: i + 1, message: err.message }); }
  }
}

const clipFile = (outDir, i) => path.join(outDir, `clip-${String(i + 1).padStart(2, '0')}.mp4`);
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const validClip = f => { try { return looksLikeMp4(fs.readFileSync(f)); } catch { return false; } };

// ── Corridas ────────────────────────────────────────────────
export async function runBalance({ cuenta, log = console.log } = {}) {
  const flow = await openFlow({ cuenta, log });
  try {
    const info = await readBalance(flow.page);
    if (!info) throw new Error('No pude leer los puntos de Flow.');
    emit('saldo', info);
    return FLOW_EXIT.OK;
  } finally { await flow.close(); }
}

export async function runPlan(rawPlan, { outDir, cuenta, simular = false, log = console.log } = {}) {
  const plan = normalizePlan(rawPlan);
  fs.mkdirSync(outDir, { recursive: true });
  const pending = plan.clips.map((c, i) => ({ ...c, i })).filter(c => !validClip(clipFile(outDir, c.i)));
  if (pending.length) {
    const flow = await openFlow({ cuenta, log });
    const { page } = flow;
    try {
      let saldo = await readBalance(page);
      if (saldo) emit('saldo', saldo);
      let url = plan.proyecto || await newProject(page);
      if (plan.proyecto) {
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        const ok = await page.locator(SEL.prompt).first().waitFor({ timeout: 20_000 }).then(() => true).catch(() => false);
        if (!ok) {
          log('⚠️ El proyecto guardado no está accesible en esta cuenta de Flow; creo uno nuevo.');
          url = await newProject(page);
          emit('proyecto', { url });
        }
      }
      emit('proyecto', { url });
      for (const clip of pending) {
        const useFrames = Boolean(plan.continuidad && clip.i > 0 && validClip(clipFile(outDir, clip.i - 1)));
        const cost = await configureVideo(page, { formato: plan.formato, resolucion: plan.resolucion, duracion: clip.duracion, useFrames });
        if (cost == null) throw new Error('No pude leer cuántos puntos cuesta el clip: no genero a ciegas.');
        if (cost > plan.maxPuntosClip) throw Object.assign(new Error(`El clip costaría ${cost} puntos (tope ${plan.maxPuntosClip}).`), { code: FLOW_EXIT.LIMIT });
        if (!simular && saldo?.puntos == null) throw Object.assign(new Error('No pude leer el saldo de Flow: no genero sin saber cuántos puntos quedan.'), { code: FLOW_EXIT.LIMIT });
        if (saldo?.puntos != null && saldo.puntos < cost) throw Object.assign(new Error(`Quedan ${saldo.puntos} puntos y el clip cuesta ${cost}.`), { code: FLOW_EXIT.LIMIT });
        if (simular) { emit('simulado', { clip: clip.i + 1, puntos: cost, duracion: clip.duracion }); continue; }
        const pendFile = path.join(outDir, `pendiente-${String(clip.i + 1).padStart(2, '0')}.json`);
        const prev = readJson(pendFile);
        if (prev && prev.proyecto === url && Array.isArray(prev.before)) {
          // Ya se pagó este clip en una corrida cortada: buscar solo VIDEO real en el proyecto (nunca imágenes).
          const leftover = (await videoSources(page)).filter(x => !prev.before.includes(x) && !/\.(jpe?g|png|webp)(\?|$)/i.test(x));
          if (leftover.length === 1) {
            const file = clipFile(outDir, clip.i);
            const bytes = await downloadVideo(page, leftover[0], file);
            fs.rmSync(pendFile, { force: true });
            emit('clip', { clip: clip.i + 1, file, bytes, puntos: Number(prev.puntos) || 0, recuperado: true });
            continue;
          }
        }
        const before = await videoSources(page);
        before.text = await page.evaluate(() => document.body.innerText).catch(() => '');
        fs.writeFileSync(pendFile, JSON.stringify({ proyecto: url, before, at: new Date().toISOString() }));
        log(`🎬 Clip ${clip.i + 1}/${plan.clips.length}: ${clip.duracion} s, ${cost} puntos…`);
        page.__videosBefore = before.length;
        await submitPrompt(page, agentPrompt(clip.prompt, { duracion: clip.duracion, formato: plan.formato, resolucion: plan.resolucion }),
          { attachFirst: useFrames, beforeStart: () => attachIngredients(page, plan, clip.i, outDir, log, { useFrames }) });
        // Solo esperar aprobación de propuesta si el modo Agente está encendido (spark). En modo directo (spark_off) genera enseguida.
        const isDirect = await page.locator('button[aria-label="Agente de Flow"], button[aria-label="Flow Agent"]').first()
          .innerText().then(t => t.trim() === 'spark_off').catch(() => false);
        const approved = isDirect ? null : await approveAgentProposal(page, { maxPuntos: plan.maxPuntosClip, saldo: saldo?.puntos ?? null, esperado: cost, duracion: clip.duracion, formato: plan.formato, resolucion: plan.resolucion });
        const charged = approved ?? cost;
        fs.writeFileSync(pendFile, JSON.stringify({ proyecto: url, before, puntos: charged, at: new Date().toISOString() }));
        emit('costo', { clip: clip.i + 1, puntos: charged, duracion: clip.duracion });
        const src = await waitNewVideo(page, before);
        const file = clipFile(outDir, clip.i);
        const bytes = await downloadVideo(page, src, file);
        fs.rmSync(pendFile, { force: true });
        emit('clip', { clip: clip.i + 1, file, bytes, puntos: charged });
        if (saldo?.puntos != null) saldo = { ...saldo, puntos: saldo.puntos - charged };
      }
      const real = await readBalance(page);
      if (real) emit('saldo', real);
    } finally { await flow.close(); }
  }
  if (simular) return FLOW_EXIT.OK;
  const files = plan.clips.map((_, i) => clipFile(outDir, i));
  if (plan.unir && files.length >= 2) {
    const reel = path.join(outDir, 'reel.mp4');
    await joinClips(files, reel, { formato: plan.formato, resolucion: plan.resolucion, crossfadeSec: 0.25 });
    emit('reel', { file: reel });
  }
  log(`✅ Listo: ${files.length} clip(s) en ${outDir}`);
  return FLOW_EXIT.OK;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  const cuenta = args.cuenta || process.env.FLOW_ACCOUNT || '';
  const on = v => v === true || v === 'true' || v === '1';
  const job = on(args.saldo)
    ? runBalance({ cuenta })
    : (() => {
      if (!args.plan || !args.salida) throw new Error('Uso: --plan=plan.json --salida=carpeta  (o --saldo)');
      const plan = JSON.parse(fs.readFileSync(path.resolve(DIR, args.plan), 'utf8'));
      return runPlan(plan, { outDir: path.resolve(DIR, args.salida), cuenta, simular: on(args.simular) });
    })();
  Promise.resolve(job)
    .then(code => process.exit(code))
    .catch(err => {
      emit('error', { message: err.message, code: err.code || FLOW_EXIT.ERROR });
      console.error(`❌ Flow: ${err.message}`);
      process.exit(err.code || FLOW_EXIT.ERROR);
    });
}
