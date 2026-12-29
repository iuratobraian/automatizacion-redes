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
  extensionIdFromCdpUrl,
  wasOpenedByBot,
  minimizeChromeWindow,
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
const expectedOwner = arg('owner', process.env.META_OWNER_HANDLE || 'karenisilva').replace(/^@+/, '').trim().toLowerCase();

if (!cleanHandle) {
  console.error('❌ Falta --handle=<usuario_instagram>');
  process.exit(1);
}

function log(msg) {
  const ts = new Date().toLocaleTimeString('es-AR', { hour12: false });
  console.log(`[${ts}] [META-TESTER] ${msg}`);
}

async function saveDiagnostic(page, handle) {
  try {
    const { default: os } = await import('os');
    const { default: path } = await import('path');
    const { default: fs } = await import('fs');
    const dir = path.join(os.tmpdir(), 'ks-meta-tester');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${handle}-${Date.now()}.png`);
    await page.screenshot({ path: file, timeout: 10_000 });
    return file;
  } catch { return ''; }
}

/** Verifica que en Meta for Developers esté abierta la cuenta administradora esperada (por defecto karenisilva / Karen). */
async function verifyMetaOwnerAccount(page, ownerHandle) {
  const info = await page.evaluate(() => {
    const body = document.body?.innerText || '';
    const permErr = /no tienes permiso|don't have permission|no se encontr[oó]|isn't available|solicitar acceso|request access/i.test(body);
    let detectedName = '';
    const headerImg = document.querySelector('header img[alt], [role="banner"] img[alt]');
    if (headerImg?.alt && !/meta|facebook|instagram/i.test(headerImg.alt)) {
      detectedName = headerImg.alt.trim();
    }
    if (!detectedName) {
      const profileEl = document.querySelector('[aria-label*="Perfil" i], [aria-label*="Profile" i], [aria-label*="Cuenta" i]');
      const lbl = profileEl?.getAttribute('aria-label') || '';
      if (lbl && !/^(perfil|profile|cuenta|account)$/i.test(lbl.trim())) {
        detectedName = lbl.replace(/^(tu\s+)?(perfil|profile|cuenta|account)\s*(de|:)?\s*/i, '').trim();
      }
    }
    if (!detectedName) {
      const html = document.documentElement?.innerHTML || '';
      const m = /"CurrentUserInitialData"[\s\S]{0,600}?"NAME":"([^"]+)"/.exec(html)
        || /"CurrentUserInitialData"[\s\S]{0,600}?"SHORT_NAME":"([^"]+)"/.exec(html);
      if (m?.[1]) detectedName = m[1].trim();
    }
    return { permErr, detectedName };
  }).catch(() => ({ permErr: false, detectedName: '' }));

  const addBtnVisible = await page.getByRole('button', { name: /a[ñn]adir personas|agregar personas|add people/i }).first().isVisible().catch(() => false);
  if (info.permErr || !addBtnVisible) {
    const shot = await saveDiagnostic(page, ownerHandle || 'owner');
    throw new Error(`La cuenta abierta en Meta for Developers no tiene permiso para invitar evaluadores en esta App (debe estar abierta la cuenta de Karen / @${ownerHandle}). Cambiá de cuenta en developers.facebook.com y reintentá.${shot ? ` Captura: ${shot}` : ''}`);
  }

  if (info.detectedName) {
    const norm = info.detectedName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const tokens = [ownerHandle.replace(/[^a-z0-9]/g, ''), 'karen'].filter(Boolean);
    if (!tokens.some(t => norm.includes(t))) {
      const shot = await saveDiagnostic(page, ownerHandle || 'owner');
      throw new Error(`En Meta for Developers estás conectado como "${info.detectedName}", pero para autorizar/invitar debe estar abierta la cuenta de Karen (@${ownerHandle}). Cambiá a la cuenta de Karen en Chrome y reintentá.${shot ? ` Captura: ${shot}` : ''}`);
    }
  }
  log(`👤 Cuenta verificada en Meta: ${info.detectedName || '@' + ownerHandle + ' (con acceso de administrador)'}`);
}

/** Busca el @handle como "Evaluador de Instagram" (soporta la tabla nueva de Roles y la vista clásica por secciones). */
async function findInstagramTesterOnPage(page, handle) {
  return page.evaluate((targetHandle) => {
    const escaped = String(targetHandle || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const handleRe = new RegExp(`(^|[^a-z0-9._])@?${escaped}([^a-z0-9._]|$)`, 'i');
    const roleRe = /(evaluador(?:es)? de instagram|instagram testers?)/i;
    const pendingRe = /\b(pendiente|pending)\b/i;

    // 1. Tabla nueva de "Roles de la aplicación": cada fila trae Nombre | Rol ("Evaluador de Instagram") | Estado ("Pendiente").
    const rows = Array.from(document.querySelectorAll('tr, [role="row"]'));
    for (const row of rows) {
      const rowText = String(row.innerText || '').replace(/\s+/g, ' ').trim();
      if (!rowText || rowText.length > 600) continue;
      if (handleRe.test(rowText) && roleRe.test(rowText)) {
        return {
          found: true,
          sectionFound: true,
          pending: pendingRe.test(rowText),
          excerpt: rowText.slice(0, 180)
        };
      }
    }

    // 2. Vista clásica por secciones con encabezado "Evaluadores de Instagram" / "Instagram Testers".
    const text = document.body?.innerText || '';
    const headingRe = /(evaluadores de instagram|instagram testers?)/i;
    const mHead = headingRe.exec(text);
    if (!mHead) return { found: false, sectionFound: rows.length > 0, pending: false, excerpt: '' };
    const afterHead = text.slice(mHead.index);
    const nextSectionRe = /\n(Administradores|Desarrolladores|Evaluadores(?! de Instagram)|Analistas|Administrators|Developers|Testers|Analytics|Usuarios de prueba|Test Users)\b/i;
    const rest = afterHead.slice(mHead[0].length);
    const mNext = nextSectionRe.exec(rest);
    const section = afterHead.slice(0, mNext ? mHead[0].length + mNext.index : Math.min(afterHead.length, 20000));
    const lines = section.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const idx = lines.findIndex(l => handleRe.test(l));
    if (idx === -1) return { found: false, sectionFound: true, pending: false, excerpt: '' };
    const nearby = lines.slice(Math.max(0, idx - 1), Math.min(lines.length, idx + 3)).join(' · ');
    return {
      found: true,
      sectionFound: true,
      pending: pendingRe.test(nearby),
      excerpt: nearby.slice(0, 180)
    };
  }, handle).catch(() => ({ found: false, sectionFound: false, pending: false, excerpt: '' }));
}

async function run() {
  log(`Iniciando invitación de @${cleanHandle} en App ${appId}...`);
  // La App de Meta es de Karen: siempre en SU perfil de Chrome, nunca en el del cliente que se invita.
  log(`Usando el perfil de Chrome de la dueña de la App (@${expectedOwner}).`);
  await ensurePlaywriterReady({ log, account: expectedOwner, skipInstagram: true, serviceLabel: 'Meta Developers' });
  const releaseTurn = await acquireChromeTurn('meta-tester', { log });

  let browser = null;
  let tracker = null;
  try {
    const cdpUrl = await getPlaywriterCdpUrl({ account: expectedOwner, log, skipInstagram: true, serviceLabel: 'Meta Developers' });
    const extId = extensionIdFromCdpUrl(cdpUrl);
    browser = await coreChromium.connectOverCDP(cdpUrl);
    const context = browser.contexts()[0];
    if (!context) throw new Error('No se encontró contexto de Chrome en Playwriter.');
    tracker = trackOpenedTabs(context);

    const page = await context.newPage();
    if (process.env.KS_MINIMIZE_CHROME !== '0' && extId && wasOpenedByBot(extId)) {
      await minimizeChromeWindow(context, page, { log });
    }
    const rolesUrl = `https://developers.facebook.com/apps/${encodeURIComponent(appId)}/roles/roles/${businessId ? `?business_id=${encodeURIComponent(businessId)}` : ''}`;
    log(`Abriendo ${rolesUrl}`);
    await page.goto(rolesUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(4000);

    const currentUrl = page.url();
    if (/loginpage|login\.php|twofac|checkpoint/i.test(currentUrl)) {
      try {
        const { notifyBotHelp } = await import('./chrome-profiles.mjs');
        notifyBotHelp({
          account: expectedOwner,
          bot: 'Meta Developers',
          reason: 'login_required',
          message: `El perfil de Chrome de @${expectedOwner} necesita iniciar sesión en Meta for Developers (o confirmar 2FA) para invitar a @${cleanHandle}.`
        });
      } catch {}
      throw new Error('Tu Chrome no tiene sesión activa en Meta for Developers (o pide 2FA). Iniciá sesión en Meta en Chrome y reintentá.');
    }

    await verifyMetaOwnerAccount(page, expectedOwner);

    // Verificar si ya está en la lista de Evaluadores de Instagram (esperando a que termine de cargar la sección)
    let before = await findInstagramTesterOnPage(page, cleanHandle);
    for (let retry = 0; !before.found && retry < 2; retry++) {
      await page.waitForTimeout(2500);
      before = await findInstagramTesterOnPage(page, cleanHandle);
    }
    if (before.found) {
      log(`✅ @${cleanHandle} ya figura en Evaluadores de Instagram (${before.excerpt}).`);
      console.log(`META_TESTER_RESULT:${JSON.stringify({ ok: true, verified: true, status: 'already_invited', handle: cleanHandle, pending: before.pending, evidence: before.excerpt })}`);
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

    // Seleccionar la sugerencia del desplegable (obligatorio para que Meta registre al evaluador)
    const escapedHandle = cleanHandle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const handleTextRe = new RegExp(`^@?${escapedHandle}$`, 'i');
    // Meta muestra la sugerencia como una fila con foto + usuario + nombre (no siempre con role="option"), a veces
    // fuera del diálogo. Probamos: opción con rol → texto exacto del usuario → teclado (↓ + Enter).
    const byRole = page.locator('[role="option"], [role="listbox"] li, [role="menu"] [role="menuitem"]').filter({
      hasText: new RegExp(`(^|[^a-z0-9._])@?${escapedHandle}([^a-z0-9._]|$)`, 'i')
    }).first();
    const byText = page.getByText(handleTextRe, { exact: false }).last();
    let picked = '';
    for (let i = 0; i < 8 && !picked; i++) {
      if (await byRole.isVisible().catch(() => false)) { await byRole.click().catch(() => {}); picked = 'opción'; break; }
      if (await byText.isVisible().catch(() => false)) { await byText.click().catch(() => {}); picked = 'texto'; break; }
      await page.waitForTimeout(700);
    }
    if (!picked) {
      log('Sin sugerencia clickeable: elijo con el teclado (↓ + Enter).');
      await input.focus().catch(() => {});
      await page.keyboard.press('ArrowDown').catch(() => {});
      await page.waitForTimeout(400);
      await page.keyboard.press('Enter').catch(() => {});
      picked = 'teclado';
    }
    log(`Elegí a @${cleanHandle} en la lista (${picked}).`);
    await page.waitForTimeout(1200);
    // Si el buscador sigue con el texto y la lista abierta, no quedó elegido: último intento con Enter.
    const stillTyped = (await input.inputValue().catch(() => '')).trim().toLowerCase() === cleanHandle.toLowerCase();
    if (stillTyped && await byText.isVisible().catch(() => false)) {
      await input.focus().catch(() => {});
      await page.keyboard.press('ArrowDown').catch(() => {});
      await page.keyboard.press('Enter').catch(() => {});
      await page.waitForTimeout(1200);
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

    // Recargar Roles y verificar obligatoriamente que el usuario figure en "Evaluadores de Instagram" (con reintento si Meta tarda en renderizar)
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(3500);
    let after = await findInstagramTesterOnPage(page, cleanHandle);
    for (let retry = 0; !after.found && retry < 3; retry++) {
      await page.waitForTimeout(3000);
      after = await findInstagramTesterOnPage(page, cleanHandle);
    }
    if (!after.found) {
      const shot = await saveDiagnostic(page, cleanHandle);
      throw new Error(`Meta NO confirmó a @${cleanHandle} en la sección "Evaluadores de Instagram" después de guardar.${shot ? ` Captura: ${shot}` : ''}`);
    }

    log(`✅ Invitación confirmada en Meta para @${cleanHandle} como Evaluador de Instagram (${after.excerpt}).`);
    console.log(`META_TESTER_RESULT:${JSON.stringify({ ok: true, verified: true, status: 'invited', handle: cleanHandle, pending: after.pending, evidence: after.excerpt })}`);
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
