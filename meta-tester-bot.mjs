/**
 * meta-tester-bot.mjs — Bot local (Playwriter sobre tu Chrome) para invitar Evaluadores de Instagram
 * ─────────────────────────────────────────────────────────────────────────────────────────────────
 * Abre la pestaña de Roles en Meta for Developers usando tu Chrome real conectado por Playwriter,
 * verifica si el @usuario ya está agregado como Evaluador de Instagram, y si no está, lo invita.
 *
 * Uso:
 *   node meta-tester-bot.mjs --handle=cliente_ig [--app-id=774728925442791] [--business-id=153289686011783]
 */

import { chromium as coreChromium } from '@xmorse/playwright-core';
import {
  getPlaywriterCdpUrl,
  ensurePlaywriterReady,
  trackOpenedTabs,
  acquireChromeTurn
} from './playwriter-helper.mjs';

function arg(name, fallback = '') {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const rawHandle = arg('handle', '');
const cleanHandle = String(rawHandle).replace(/^@+/, '').trim();
const appId = arg('app-id', process.env.META_DASHBOARD_APP_ID || '774728925442791').trim();
const businessId = arg('business-id', process.env.META_BUSINESS_ID || '153289686011783').trim();

if (!cleanHandle) {
  console.error('❌ Falta --handle=<usuario_instagram>');
  process.exit(1);
}

function log(msg) {
  const ts = new Date().toLocaleTimeString('es-AR', { hour12: false });
  console.log(`[${ts}] [META-TESTER] ${msg}`);
}

async function run() {
  log(`Iniciando invitación de @${cleanHandle} en App ${appId}...`);
  await ensurePlaywriterReady({ log });
  const releaseTurn = await acquireChromeTurn('meta-tester', { log });

  let browser = null;
  let tracker = null;
  try {
    const cdpUrl = await getPlaywriterCdpUrl();
    browser = await coreChromium.connectOverCDP(cdpUrl);
    const context = browser.contexts()[0];
    if (!context) throw new Error('No se encontró contexto de Chrome en Playwriter.');
    tracker = trackOpenedTabs(context);

    const page = await context.newPage();
    const rolesUrl = `https://developers.facebook.com/apps/${encodeURIComponent(appId)}/roles/roles/${businessId ? `?business_id=${encodeURIComponent(businessId)}` : ''}`;
    log(`Abriendo ${rolesUrl}`);
    await page.goto(rolesUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(4000);

    const currentUrl = page.url();
    if (/loginpage|login\.php|twofac|checkpoint/i.test(currentUrl)) {
      throw new Error('Tu Chrome no tiene sesión activa en Meta for Developers (o pide 2FA). Iniciá sesión en Meta en Chrome y reintentá.');
    }

    const bodyText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
    const lowerBody = bodyText.toLowerCase();
    const handleLower = cleanHandle.toLowerCase();

    // Verificar si ya está en la lista de Evaluadores de Instagram
    if (lowerBody.includes(handleLower) && (/evaluador de instagram|instagram tester|pendiente|pending/i.test(lowerBody))) {
      log(`✅ @${cleanHandle} ya figura en Roles / Evaluadores de Instagram.`);
      console.log(`META_TESTER_RESULT:${JSON.stringify({ ok: true, status: 'already_invited', handle: cleanHandle })}`);
      return;
    }

    // Hacer clic en "Añadir personas" / "Agregar personas" / "Add People"
    const addPeopleBtn = page.getByRole('button', { name: /a[ñn]adir personas|agregar personas|add people/i }).first();
    await addPeopleBtn.waitFor({ state: 'visible', timeout: 15000 });
    await addPeopleBtn.click();
    await page.waitForTimeout(1500);

    // En el modal, elegir "Evaluador de Instagram" / "Instagram Tester"
    const dialog = page.locator('[role="dialog"]').last();
    await dialog.waitFor({ state: 'visible', timeout: 10000 });

    const testerRoleOption = dialog.getByText(/evaluador de instagram|instagram tester/i).first();
    await testerRoleOption.waitFor({ state: 'visible', timeout: 10000 });
    await testerRoleOption.click();
    await page.waitForTimeout(1000);

    // Escribir el usuario de Instagram en el input del diálogo
    const input = dialog.locator('input[type="text"], input:not([type="radio"]):not([type="checkbox"]):not([type="hidden"])').first();
    await input.waitFor({ state: 'visible', timeout: 10000 });
    await input.click();
    await input.fill(cleanHandle);
    await page.waitForTimeout(2500);

    // Seleccionar la sugerencia del desplegable si aparece
    const suggestion = page.locator('[role="option"], [role="listbox"] li, [role="menu"] [role="menuitem"]').filter({
      hasText: new RegExp(cleanHandle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    }).first();
    if (await suggestion.isVisible().catch(() => false)) {
      await suggestion.click();
      await page.waitForTimeout(1000);
    }

    // Confirmar haciendo clic en "Añadir" / "Agregar" / "Add" / "Enviar" / "Submit"
    const submitBtn = dialog.getByRole('button', { name: /^(a[ñn]adir|agregar|add|enviar|submit)$/i }).last();
    await submitBtn.waitFor({ state: 'visible', timeout: 10000 });
    if (await submitBtn.isDisabled().catch(() => false)) {
      throw new Error(`El botón "Añadir" quedó deshabilitado: Meta no encontró o no permitió seleccionar @${cleanHandle}.`);
    }
    await submitBtn.click();
    await page.waitForTimeout(3500);

    const stillOpen = await dialog.isVisible().catch(() => false);
    if (stillOpen) {
      const dialogErr = await dialog.innerText().catch(() => '');
      throw new Error(`El diálogo de Meta no se cerró al intentar añadir a @${cleanHandle}: ${dialogErr.slice(0, 220)}`);
    }

    // Recargar Roles y verificar obligatoriamente que el usuario figure en la lista (evita falsos positivos)
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(3000);
    const afterBody = (await page.evaluate(() => document.body?.innerText || '').catch(() => '')).toLowerCase();
    if (!afterBody.includes(handleLower)) {
      throw new Error(`Meta no mostró a @${cleanHandle} en la lista de Roles después de guardar.`);
    }

    log(`✅ Invitación confirmada en Meta para @${cleanHandle} como Evaluador de Instagram.`);
    console.log(`META_TESTER_RESULT:${JSON.stringify({ ok: true, status: 'invited', handle: cleanHandle })}`);
  } finally {
    if (tracker) await tracker.closeAll().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    releaseTurn();
  }
}

run().catch((err) => {
  console.error(`❌ [META-TESTER] ${err.message}`);
  process.exit(1);
});
