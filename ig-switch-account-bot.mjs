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
import { ensurePlaywriterReady, getPlaywriterCdpUrl, extensionIdFromCdpUrl, trackOpenedTabs, acquireChromeTurn } from './playwriter-helper.mjs';
import { ensureInstagramAccount, normalizeHandle } from './ig-account-switcher.mjs';
import { openInFirefoxProfile } from './browser-profile-resolver.mjs';

const arg = (name) => (process.argv.slice(2).find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const handle = normalizeHandle(arg('handle'));
const browserMode = String(arg('browser') || process.env.KS_IG_BROWSER || 'firefox-first').trim().toLowerCase();
const oauthUrl = String(process.env.KS_OAUTH_URL || '').trim();
const log = (m) => console.log(`[${new Date().toLocaleTimeString('es-AR', { hour12: false })}] ${m}`);
const result = (obj) => console.log(`SWITCH_RESULT:${JSON.stringify(obj)}`);

if (!handle) { console.error('❌ Falta --handle=<usuario_instagram>'); process.exit(1); }
if (oauthUrl && !/^https:\/\/(www\.)?instagram\.com\/oauth\/authorize\?/.test(oauthUrl)) {
  console.error('❌ KS_OAUTH_URL tiene que ser un enlace https://www.instagram.com/oauth/authorize?...'); process.exit(1);
}

/** En la pantalla de permisos de Instagram toca "Permitir" y espera la vuelta al callback. */
async function authorizeInstagramLogin(page) {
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
    if (/[?&]error=/.test(url)) throw new Error(`Instagram rechazó la autorización: ${decodeURIComponent((url.match(/error_description=([^&]+)/) || [])[1] || 'sin detalle')}`);
    const body = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
    if (/Insufficient Developer Role|rol de desarrollador|Invalid Request|Solicitud no válida/i.test(body)) {
      throw new Error(`Meta no deja autorizar a @${handle}: falta que acepte la invitación de evaluador (Instagram → Configuración → Apps y sitios web → Invitaciones de evaluador) o que la app esté publicada.`);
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
    if (oauthUrl) authorized = await authorizeInstagramLogin(ff.page);
    result({
      ok: true,
      handle,
      browser: 'firefox',
      switched: ff.account?.switched ?? true,
      method: ff.account?.method ?? 'firefox-profile',
      authorized
    });
  } finally {
    await ff.context?.close().catch(() => {});
  }
}

async function runViaChrome() {
  await ensurePlaywriterReady({ log });
  const releaseTurn = await acquireChromeTurn(`cambiar a @${handle}`, { log });
  let browser = null;
  let tabs = null;
  try {
    const cdpUrl = await getPlaywriterCdpUrl({ port: 19988, host: '127.0.0.1', account: handle });
    browser = await chromium.connectOverCDP(cdpUrl);
    const context = browser.contexts()[0];
    tabs = trackOpenedTabs(context);
    const page = await context.newPage();
    const sw = await ensureInstagramAccount(page, handle, { extensionId: extensionIdFromCdpUrl(cdpUrl), log });
    let authorized = false;
    if (oauthUrl) authorized = await authorizeInstagramLogin(page);
    result({ ok: true, handle, browser: 'chrome', switched: sw.switched, method: sw.method, authorized });
  } finally {
    if (tabs) await tabs.closeAll().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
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
