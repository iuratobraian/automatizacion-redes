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

if (!handle) { console.error('❌ Falta --handle=<usuario_instagram>'); process.exit(1); }
if (oauthUrl && !/^https:\/\/(www\.)?instagram\.com\/oauth\/authorize\?/.test(oauthUrl)) {
  console.error('❌ KS_OAUTH_URL tiene que ser un enlace https://www.instagram.com/oauth/authorize?...'); process.exit(1);
}

const DEV_ROLE_RE = /Insufficient Developer Role|rol de desarrollador/i;

/**
 * Con la App de Meta en modo desarrollo, Instagram solo deja autorizar a cuentas que ACEPTARON la invitación de
 * evaluador. Si no la aceptó, la autorización muestra "Rol de desarrollador insuficiente". Acá la acepta sola en
 * instagram.com → Configuración → Apps y sitios web → Invitaciones de evaluador.
 */
async function acceptTesterInvites(page) {
  log('📨 Reviso si hay una invitación de evaluador de la App de Meta para aceptar…');
  await page.goto('https://www.instagram.com/accounts/manage_access/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(3500);
  const tab = page.getByText(/^(Invitaciones de evaluador|Invitaciones de evaluadores|Tester invites|Tester Invites)$/i).first();
  if (await tab.isVisible().catch(() => false)) {
    await tab.click().catch(() => {});
    await page.waitForTimeout(2500);
  }
  let accepted = 0;
  for (let i = 0; i < 5; i++) {
    const btn = page.getByRole('button', { name: /^(Aceptar|Accept)$/i }).first();
    if (!(await btn.isVisible().catch(() => false))) break;
    await btn.click().catch(() => {});
    accepted++;
    await page.waitForTimeout(2500);
  }
  if (accepted) log(`✅ Acepté ${accepted} invitación(es) de evaluador.`);
  else log('ℹ️ No había invitaciones pendientes (o ya estaba aceptada).');
  return accepted;
}

/** En la pantalla de permisos de Instagram toca "Permitir" y espera la vuelta al callback. */
async function authorizeInstagramLogin(page, { retried = false } = {}) {
  log('🔐 Abro la autorización de Meta (Instagram Login) en esta cuenta…');
  await page.goto(oauthUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const until = Date.now() + 4 * 60_000;
  let clicked = 0;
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
      log('⚠️ Meta dice "Rol de desarrollador insuficiente": acepto la invitación de evaluador y reintento.');
      await acceptTesterInvites(page);
      return authorizeInstagramLogin(page, { retried: true });
    }
    if (/[?&]error=/.test(url)) throw new Error(`Instagram rechazó la autorización: ${decodeURIComponent((url.match(/error_description=([^&]+)/) || [])[1] || 'sin detalle')}`);
    const body = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
    if (DEV_ROLE_RE.test(body) && !retried) {
      log('⚠️ Meta dice "Rol de desarrollador insuficiente": acepto la invitación de evaluador y reintento.');
      await acceptTesterInvites(page);
      return authorizeInstagramLogin(page, { retried: true });
    }
    if (DEV_ROLE_RE.test(body) || /Invalid Request|Solicitud no válida/i.test(body)) {
      throw new Error(`Meta no deja autorizar a @${handle}: no figura como evaluador aceptado. Invitalo con «🤖 Invitar en Meta (bot)» (desde el perfil de Karen), esperá 1 minuto y reintentá; si sigue, aceptá a mano en instagram.com → Configuración → Apps y sitios web → Invitaciones de evaluador.`);
    }
    const allow = page.getByRole('button', { name: /^(Permitir|Allow|Continuar|Continue)$/i }).first();
    if (clicked < 3 && await allow.isVisible().catch(() => false)) {
      clicked++;
      log('👉 Toco "Permitir".');
      await allow.click().catch(() => {});
    }
  }
  throw new Error('Pasaron 4 minutos sin volver de la autorización de Meta. Mirá la pestaña de Chrome y reintentá.');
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

main().catch((err) => {
  console.error(`❌ ${err.message}`);
  result({ ok: false, handle, error: err.message });
  process.exit(1);
});
