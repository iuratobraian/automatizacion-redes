/**
 * ig-switch-account-bot.mjs — Deja tu Chrome con la cuenta de Instagram pedida y, si se pide, conecta la API de Meta.
 *
 *   node ig-switch-account-bot.mjs --handle=cliente_ig
 *       → solo cambia de cuenta (Más → Cambiar de cuenta, o "Iniciar sesión en una cuenta" con la clave guardada).
 *   KS_OAUTH_URL="https://www.instagram.com/oauth/authorize?..." node ig-switch-account-bot.mjs --handle=cliente_ig
 *       → además abre la autorización de "Instagram API with Instagram Login" en esa cuenta, toca "Permitir"
 *         y espera que Instagram vuelva al puente (/api/agency/meta/callback), que guarda el token.
 *
 * Imprime una línea "SWITCH_RESULT:{json}" al final.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ensurePlaywriterReady, getPlaywriterCdpUrl, extensionIdFromCdpUrl, wasOpenedByBot, minimizeChromeWindow, trackOpenedTabs, acquireChromeTurn } from './playwriter-helper.mjs';
import { ensureInstagramAccount, normalizeHandle } from './ig-account-switcher.mjs';
import { openInFirefoxProfile } from './browser-profile-resolver.mjs';

const arg = (name) => (process.argv.slice(2).find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const handle = normalizeHandle(arg('handle'));
const browserMode = String(arg('browser') || process.env.KS_IG_BROWSER || 'chrome').trim().toLowerCase();
const oauthUrl = String(process.env.KS_OAUTH_URL || '').trim();
const acceptInvitesOnly = process.argv.includes('--accept-invites-only');
const log = (m) => console.log(`[${new Date().toLocaleTimeString('es-AR', { hour12: false })}] ${m}`);
const result = (obj) => console.log(`SWITCH_RESULT:${JSON.stringify(obj)}`);

const DEV_ROLE_RE = /Insufficient Developer Role|rol de desarrollador|no tiene permiso de desarrollador|no es evaluador/i;
export const TESTER_INVITES_TAB_RE = /^(Invitaciones de prueba|Invitaci[oó]n de prueba|Invitaciones de evaluador(?:es)?|Invitaciones de probador(?:es)?|Tester invites|Test invites)$/i;
export const ALLOW_BUTTON_RE = /^(Permitir|Allow|Permitir acceso|Allow access|Autorizar|Authorize|Continuar|Continue|Continuar como\b.*|Continue as\b.*|Aceptar|Accept)$/i;
const ALREADY_ACCEPTED_RE = /(Autorizado por ti|Authorized by you|Agency KS Marketing)/i;
const SAVE_LOGIN_INFO_RE = /(Guardar(?: tu)? informaci[oó]n de inicio de sesi[oó]n|Save your login info)/i;
const OAUTH_DEBUG_DIR = '/tmp/ks-meta-oauth';

/** Quita force_authentication/force_reauth para reutilizar la sesión del @usuario ya verificado en Chrome. */
export function buildBotOauthUrl(rawUrl) {
  const url = new URL(String(rawUrl || ''));
  url.searchParams.delete('force_authentication');
  url.searchParams.delete('force_reauth');
  return url.toString();
}

/** Extrae el usuario de un botón "Continuar como <usuario>" / "Continue as <usuario>". */
export function matchContinueAsHandle(label = '') {
  const m = String(label || '').trim().match(/^(?:Continuar como|Continue as)\s+@?([A-Za-z0-9._]+)/i);
  return m ? normalizeHandle(m[1]) : '';
}

/** Resume el estado de la pantalla OAuth sin exponer parámetros sensibles de la URL. */
export function classifyOAuthScreen({ url = '', body = '', hasPasswordInput = false } = {}) {
  const text = String(body || '');
  let pathname = '';
  try { pathname = new URL(String(url || '')).pathname; } catch {}
  if (DEV_ROLE_RE.test(text)) return 'dev_role_error';
  if (/Invalid Request|Solicitud no v[aá]lida/i.test(text)) return 'invalid_request';
  if (/convert_to_professional_account/i.test(pathname) || /Cambiar a perfil profesional|Switch to professional account/i.test(text)) return 'needs_professional';
  if (/Esta p[aá]gina no est[aá] disponible|Sorry, this page isn.?t available/i.test(text)) return 'page_unavailable';
  if (hasPasswordInput || /^\/accounts\/login\/?/.test(pathname)) return 'login';
  if (SAVE_LOGIN_INFO_RE.test(text)) return 'save_login_info';
  if (/\/oauth\/authorize|\/consent/i.test(pathname)) return 'consent';
  return 'waiting';
}

async function saveDebugScreenshot(page, tag = 'timeout') {
  try {
    fs.mkdirSync(OAUTH_DEBUG_DIR, { recursive: true });
    const safeHandle = (handle || 'ig').replace(/[^a-z0-9._-]/gi, '_');
    const file = path.join(OAUTH_DEBUG_DIR, `${safeHandle}-${tag}-${Date.now()}.png`);
    await page.screenshot({ path: file, fullPage: false }).catch(() => {});
    return file;
  } catch {
    return '';
  }
}

/**
 * Con la App de Meta en modo desarrollo, Instagram solo deja autorizar a cuentas que ACEPTARON la invitación de
 * evaluador. Si no la aceptó, la autorización muestra "Rol de desarrollador insuficiente". Acá la acepta sola en
 * instagram.com → Configuración → Apps y sitios web → Invitaciones de prueba (antes "Invitaciones de evaluador").
 */
async function acceptTesterInvites(page) {
  log('📨 Reviso si hay una invitación de prueba de la App de Meta para aceptar…');
  await page.bringToFront().catch(() => {});
  await page.goto('https://www.instagram.com/accounts/manage_access/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(3500);
  let openedTab = false;
  for (const tab of [
    page.getByRole('tab', { name: TESTER_INVITES_TAB_RE }).first(),
    page.getByText(TESTER_INVITES_TAB_RE).first()
  ]) {
    if (await tab.isVisible().catch(() => false)) {
      await tab.click().catch(() => {});
      openedTab = true;
      await page.waitForTimeout(2500);
      break;
    }
  }
  let accepted = 0;
  for (let i = 0; i < 5; i++) {
    const btn = page.getByRole('button', { name: /^(Aceptar|Accept)$/i }).first();
    if (!(await btn.isVisible().catch(() => false))) break;
    await btn.click().catch(() => {});
    accepted++;
    await page.waitForTimeout(2500);
  }
  if (accepted) {
    log(`✅ Acepté ${accepted} invitación(es) de prueba.`);
  } else {
    const body = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
    const hasRemove = await page.getByRole('button', { name: /^(Eliminar|Remove)$/i }).first().isVisible().catch(() => false);
    if (openedTab && (ALREADY_ACCEPTED_RE.test(body) && hasRemove)) {
      log('✅ La invitación de prueba ya estaba aceptada.');
    } else {
      log('ℹ️ No había invitaciones pendientes (o ya estaba aceptada).');
    }
  }
  return accepted;
}

/** En la pantalla de permisos de Instagram toca "Continuar"/"Permitir" y espera la vuelta al callback. */
async function authorizeInstagramLogin(page, { retried = false } = {}) {
  const targetOauthUrl = buildBotOauthUrl(oauthUrl);
  log('🔐 Abro la autorización de Meta (Instagram Login) en esta cuenta…');
  await page.bringToFront().catch(() => {});
  await page.goto(targetOauthUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const until = Date.now() + 4 * 60_000;
  let clicked = 0;
  let lastClickAt = 0;
  let lastClickLabel = '';
  let loginSeenAt = 0;
  let lastStage = '';
  let lastStageLogAt = 0;
  while (Date.now() < until) {
    await page.waitForTimeout(2500);
    const url = page.url();
    // El callback guarda el token y redirige con ?meta_ig=connected; si falla, se queda en el callback con el error.
    if (/[?&]meta_ig=connected/.test(url)) {
      log('✅ Meta autorizó la app y el token quedó guardado.');
      return true;
    }
    if (/\/api\/agency\/meta\/callback/.test(url)) {
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      await page.waitForTimeout(3000);
      if (/[?&]meta_ig=connected/.test(page.url())) continue;
      const body = (await page.evaluate(() => document.body?.innerText || '').catch(() => '')).trim().slice(0, 300);
      if (body) throw new Error(`El puente no pudo guardar la conexión: ${body}`);
      continue;
    }
    if (/[?&]error=/.test(url) && DEV_ROLE_RE.test(decodeURIComponent(url.replace(/\+/g, ' '))) && !retried) {
      log('⚠️ Meta dice "Rol de desarrollador insuficiente": acepto la invitación de prueba y reintento.');
      await acceptTesterInvites(page);
      return authorizeInstagramLogin(page, { retried: true });
    }
    if (/[?&]error=/.test(url)) throw new Error(`Instagram rechazó la autorización: ${decodeURIComponent((url.match(/error_description=([^&]+)/) || [])[1] || 'sin detalle')}`);
    const body = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
    const hasPasswordInput = await page.locator('input[name="password"], input[type="password"]').first().isVisible().catch(() => false);
    const stage = classifyOAuthScreen({ url, body, hasPasswordInput });

    if (stage === 'dev_role_error' && !retried) {
      log('⚠️ Meta dice "Rol de desarrollador insuficiente": acepto la invitación de prueba y reintento.');
      await acceptTesterInvites(page);
      return authorizeInstagramLogin(page, { retried: true });
    }
    if (stage === 'dev_role_error' || stage === 'invalid_request') {
      await saveDebugScreenshot(page, stage);
      throw new Error(`Meta no deja autorizar a @${handle}: no figura como evaluador aceptado. Invitalo con «🤖 Invitar en Meta (bot)» (desde el perfil de Karen), esperá 1 minuto y reintentá; si sigue, revisá instagram.com → Configuración → Apps y sitios web → Invitaciones de prueba.`);
    }
    if (stage === 'needs_professional') {
      await saveDebugScreenshot(page, 'needs-professional');
      throw new Error(`@${handle} todavía es una cuenta personal de Instagram. Meta exige una cuenta Profesional (Empresa o Creador) para conectarla a la API: cambiala a perfil profesional en Instagram y volvé a tocar «Conectar con Meta API».`);
    }
    if (stage === 'page_unavailable') {
      await saveDebugScreenshot(page, 'page-unavailable');
      throw new Error(`Instagram devolvió "Esta página no está disponible" al abrir la autorización. Verificá que META_APP_ID en Vercel sea el Identificador de la aplicación de Instagram (2119867508775501), no el ID general de Facebook.`);
    }
    if (stage === 'login') {
      if (!loginSeenAt) {
        loginSeenAt = Date.now();
        log(`⚠️ Instagram está pidiendo iniciar sesión en @${handle}. Iniciá sesión en la ventana de Chrome si está visible.`);
      } else if (Date.now() - loginSeenAt > 60_000) {
        await saveDebugScreenshot(page, 'login');
        throw new Error(`Instagram pidió iniciar sesión para autorizar a @${handle}. Iniciá sesión en el Chrome del cliente (o cargá la clave cifrada) y volvé a tocar «Conectar con el bot».`);
      }
      continue;
    }
    loginSeenAt = 0;

    if (stage === 'save_login_info') {
      const notNow = page.getByRole('button', { name: /^(Ahora no|Not now)$/i }).first();
      if (await notNow.isVisible().catch(() => false)) {
        log('👉 Cierro el aviso "Guardar información de inicio de sesión".');
        await notNow.click().catch(() => {});
        continue;
      }
    }

    const allow = page.getByRole('button', { name: ALLOW_BUTTON_RE }).first();
    const clickCooldownMs = lastClickLabel && /^(Permitir|Allow|Permitir acceso|Allow access|Autorizar|Authorize)$/i.test(lastClickLabel) ? 12_000 : 2500;
    if (clicked < 5 && Date.now() - lastClickAt >= clickCooldownMs && await allow.isVisible().catch(() => false) && await allow.isEnabled().catch(() => true)) {
      const label = ((await allow.innerText().catch(() => '')) || (await allow.textContent().catch(() => '')) || '').trim().replace(/\s+/g, ' ');
      const shownHandle = matchContinueAsHandle(label);
      if (shownHandle && shownHandle !== handle) {
        await saveDebugScreenshot(page, 'wrong-account');
        throw new Error(`Chrome abrió la autorización con @${shownHandle} en vez de @${handle}. Cambiá de cuenta y reintentá.`);
      }
      clicked++;
      lastClickAt = Date.now();
      lastClickLabel = label;
      log(`👉 Toco "${label || 'Permitir'}".`);
      await allow.click().catch(() => {});
      continue;
    }

    const now = Date.now();
    if (stage !== lastStage || now - lastStageLogAt >= 25_000) {
      lastStage = stage;
      lastStageLogAt = now;
      if (stage === 'consent') log('⏳ Esperando que Instagram muestre o procese el botón de autorización…');
      else log('⏳ Sigo esperando la respuesta de Meta…');
    }
  }
  await saveDebugScreenshot(page, 'timeout');
  throw new Error('Pasaron 4 minutos sin volver de la autorización de Meta. Mirá la pestaña de Chrome (puede haber un aviso, verificación o sesión cerrada) y reintentá.');
}

async function runViaFirefox() {
  const ff = await openInFirefoxProfile(handle, { log });
  try {
    let authorized = false;
    let acceptedInvites = 0;
    if (oauthUrl) {
      acceptedInvites = await acceptTesterInvites(ff.page);
      authorized = await authorizeInstagramLogin(ff.page);
    } else if (acceptInvitesOnly) {
      acceptedInvites = await acceptTesterInvites(ff.page);
    }
    result({
      ok: true,
      handle,
      browser: 'firefox',
      switched: ff.account?.switched ?? true,
      method: ff.account?.method ?? 'firefox-profile',
      authorized,
      acceptedInvites
    });
  } finally {
    await ff.context?.close().catch(() => {});
  }
}

async function runViaChrome() {
  // Siempre el perfil de Chrome del CLIENTE: la autorización de Meta toma la cuenta de Instagram abierta ahí.
  await ensurePlaywriterReady({ log, account: handle });
  const releaseTurn = await acquireChromeTurn(`cambiar a @${handle}`, { log });
  let browser = null;
  let tabs = null;
  let page = null;
  try {
    const cdpUrl = await getPlaywriterCdpUrl({ port: 19988, host: '127.0.0.1', account: handle });
    const extId = extensionIdFromCdpUrl(cdpUrl);
    browser = await chromium.connectOverCDP(cdpUrl);
    const context = browser.contexts()[0];
    tabs = trackOpenedTabs(context);
    page = await context.newPage();
    if (process.env.KS_MINIMIZE_CHROME !== '0' && extId && wasOpenedByBot(extId)) {
      await minimizeChromeWindow(context, page, { log });
    }
    const sw = await ensureInstagramAccount(page, handle, { extensionId: extensionIdFromCdpUrl(cdpUrl), log });
    let authorized = false;
    let acceptedInvites = 0;
    if (oauthUrl) {
      acceptedInvites = await acceptTesterInvites(page);
      authorized = await authorizeInstagramLogin(page);
    } else if (acceptInvitesOnly) {
      acceptedInvites = await acceptTesterInvites(page);
    }
    result({ ok: true, handle, browser: 'chrome', switched: sw.switched, method: sw.method, authorized, acceptedInvites });
  } finally {
    if (page) await page.close().catch(() => {});
    if (tabs) await tabs.closeAll().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
    if (oauthUrl || acceptInvitesOnly) {
      try {
        await new Promise(r => setTimeout(r, 1500));
        const { closeIdleBotChrome } = await import('./chrome-profiles.mjs');
        await closeIdleBotChrome({ log });
      } catch {}
    }
  }
}

async function main() {
  if (browserMode === 'firefox') return runViaFirefox();
  if (browserMode === 'chrome') return runViaChrome();
  if (browserMode === 'chrome-first') {
    try {
      return await runViaChrome();
    } catch (err) {
      log(`⚠️ Chrome no pudo dejar abierta @${handle} (${err?.message || 'error'}). Paso al Plan B con Firefox (perfil persistente)…`);
      return runViaFirefox();
    }
  }
  try {
    return await runViaFirefox();
  } catch (err) {
    log(`⚠️ Firefox no pudo dejar abierta @${handle} (${err?.message || 'error'}). Paso al Plan B con tu Chrome…`);
    return runViaChrome();
  }
}

const isDirectRun = Boolean(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url));
if (isDirectRun) {
  if (!handle) { console.error('❌ Falta --handle=<usuario_instagram>'); process.exit(1); }
  if (oauthUrl && !/^https:\/\/(www\.)?instagram\.com\/oauth\/authorize\?/.test(oauthUrl)) {
    console.error('❌ KS_OAUTH_URL tiene que ser un enlace https://www.instagram.com/oauth/authorize?...'); process.exit(1);
  }
  main().catch((err) => {
    console.error(`❌ ${err.message}`);
    result({ ok: false, handle, error: err.message });
    process.exit(1);
  });
}
