// Cambio de cuenta de Instagram dentro de TU Chrome (un solo perfil, varias cuentas).
// Hace lo mismo que harías a mano: Más → Cambiar de cuenta → tocar la cuenta. Si la cuenta no está en la lista,
// toca "Iniciar sesión en una cuenta" y entra con la clave guardada (cifrada) del cliente.
// Lo usan todos los bots que trabajan con tu Chrome (publicar, historias, DMs, conectar la API de Meta).
import { detectChromeInstagramAccount, rememberAccountExtension } from './playwriter-helper.mjs';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const normalizeHandle = (h) => String(h || '').trim().replace(/^@+/, '').toLowerCase();

/** Texto exacto de una fila de la lista "Cambiar de cuenta" (solo el @usuario, sin el resto). */
export function switcherRowRegex(handle) {
  return new RegExp(`^\\s*@?${escapeRe(normalizeHandle(handle))}\\s*$`, 'i');
}

/** Decide qué hacer con la cuenta abierta: nada, cambiar, o iniciar sesión desde cero. */
export function planAccountAction(current, wanted, switcherAccounts = []) {
  const want = normalizeHandle(wanted);
  if (!want) return 'none';
  if (normalizeHandle(current) === want) return 'none';
  if (!current) return 'login-page';
  return switcherAccounts.map(normalizeHandle).includes(want) ? 'switch' : 'add-account';
}

/** Busca la clave guardada (cifrada) de esa cuenta entre los clientes y la cuenta de la agencia. */
export async function findStoredCredential(handle) {
  const want = normalizeHandle(handle);
  if (!want) return null;
  const { readAgencyDB } = await import('./agency-manager.mjs');
  const db = readAgencyDB();
  const owner = (db.clients || []).find(c => c?.igCredential?.data && (
    normalizeHandle(c.igHandle) === want || normalizeHandle(c.igCredential.username) === want));
  if (!owner) return null;
  const { decryptCredential } = await import('./ig-credentials.mjs');
  const cred = decryptCredential(owner.igCredential);
  return { username: cred.username || want, password: cred.password, clientId: owner.id };
}

const noCredentialHint = (h) => `No tengo la clave de @${h}. Cargala en el admin (Ajustes del cliente → 🔒 clave cifrada, o PROSPECTOS → 🔑 Conectar cuenta) o agregá la cuenta a mano una vez en tu Chrome: Más → Cambiar de cuenta → Iniciar sesión en una cuenta.`;

/** Evita que Chrome abra el diálogo nativo "Acceder a www.instagram.com" (Credential Management) al entrar a /accounts/login/. */
async function suppressCredentialChooser(page) {
  await page.addInitScript(() => {
    try {
      if (!navigator.credentials || typeof navigator.credentials.get !== 'function') return;
      const origGet = navigator.credentials.get.bind(navigator.credentials);
      navigator.credentials.get = function (opts) {
        if (opts && (opts.password || opts.federated) && !opts.publicKey) {
          return Promise.resolve(null);
        }
        return origGet(opts);
      };
    } catch {}
  }).catch(() => {});
}

async function goHome(page) {
  await suppressCredentialChooser(page);
  if (!/instagram\.com/.test(page.url()) || /\/(accounts\/login|challenge)/.test(page.url())) {
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
  }
  await page.bringToFront().catch(() => {});
  await page.waitForTimeout(3500);
}

async function dismissPopups(page) {
  for (const t of [/^(Ahora no|Not now)$/i, /Rechazar cookies opcionales|Decline optional cookies/i, /Permitir todas las cookies|Allow all cookies/i]) {
    const b = page.getByRole('button', { name: t }).first();
    if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await sleep(700); }
  }
}

/** Abre Más → Cambiar de cuenta y devuelve el diálogo (reintenta una vez; Instagram a veces tarda en mostrarlo). */
export async function openAccountSwitcher(page, log = () => {}) {
  // Se reconoce por el título o por el botón "Iniciar sesión en una cuenta" (no depende de que Chrome lo "pinte":
  // con la pestaña en segundo plano a veces no cuenta como visible aunque ya esté abierto).
  const SWITCHER_TEXT = /Cambiar de cuenta|Switch accounts|Iniciar sesión en una cuenta|Log into an existing account/i;
  const dialogOpen = () => page.locator('[role="dialog"]').filter({ hasText: SWITCHER_TEXT }).last();
  const isOpen = async () => (await dialogOpen().count().catch(() => 0)) > 0 &&
    await dialogOpen().evaluate(d => /Iniciar sesión en una cuenta|Log into an existing account|Cambiar de cuenta|Switch accounts/i.test(d.innerText || d.textContent || '')).catch(() => false);
  await page.bringToFront().catch(() => {});
  if (await isOpen()) return dialogOpen();
  await dismissPopups(page);
  for (let attempt = 1; attempt <= 2; attempt++) {
    // El botón "Más" de la barra lateral tiene el ícono "Configuración" (a veces solo ícono si la ventana es angosta).
    const moreCandidates = [
      page.locator('svg[aria-label="Configuración"], svg[aria-label="Settings"]').first(),
      page.getByText(/^(Más|More)$/).first()
    ];
    let clicked = false;
    for (const more of moreCandidates) {
      if (!(await more.count().catch(() => 0))) continue;
      await more.click({ timeout: 8000 }).catch(() => {});
      await sleep(1200);
      const item = page.getByText(/^(Cambiar de cuenta|Switch accounts)$/).first();
      if (await item.count().catch(() => 0)) {
        await item.click({ timeout: 8000 }).catch(() => {});
        clicked = true;
        break;
      }
      await page.keyboard.press('Escape').catch(() => {});
    }
    if (!clicked) {
      if (attempt === 2) throw new Error('No encontré "Más → Cambiar de cuenta" en Instagram. Si la ventana de Chrome está muy angosta, agrandala y reintentá.');
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
      await sleep(3500);
      continue;
    }
    const until = Date.now() + 12_000;
    while (Date.now() < until) {
      if (await isOpen()) { log('🔀 Abrí "Cambiar de cuenta".'); return dialogOpen(); }
      await sleep(700);
    }
    log(`⚠️ "Cambiar de cuenta" no apareció (intento ${attempt}/2). Reintento…`);
    await page.keyboard.press('Escape').catch(() => {});
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
    await sleep(3500);
  }
  throw new Error('Instagram no mostró la ventana "Cambiar de cuenta". Mirá tu Chrome (puede haber un aviso tapándola) y reintentá.');
}

/** Cuentas que aparecen en la lista "Cambiar de cuenta". */
export async function listSwitcherAccounts(dialog) {
  return dialog.evaluate((d) => {
    const out = [];
    d.querySelectorAll('span').forEach(s => {
      const t = (s.textContent || '').trim().replace(/^@+/, '');
      if (s.children.length === 0 && /^[A-Za-z0-9._]{1,30}$/.test(t) && !/^(Cerrar|Instagram)$/i.test(t)) out.push(t);
    });
    return [...new Set(out)];
  }).catch(() => []);
}

/** Completa usuario/contraseña en el formulario que esté a la vista (diálogo o página) y lo envía. */
async function fillLoginForm(page, { username, password }, log, { requireUser = true } = {}) {
  const scope = page.locator('[role="dialog"]').filter({ has: page.locator('input[name="password"], input[type="password"]') }).last();
  const root = await scope.isVisible().catch(() => false) ? scope : page;
  const user = root.locator('input[name="username"], input[name="email"], input[autocomplete="username"], input[type="text"]').first();
  const pass = root.locator('input[name="password"], input[type="password"]').first();
  await pass.waitFor({ state: 'visible', timeout: 20_000 });
  const userVisible = await user.isVisible().catch(() => false);
  // Sin campo de usuario no sabemos a qué cuenta va la clave: no se envía (salvo que ya hayamos tocado la fila exacta).
  if (!userVisible && requireUser) throw new Error(`Instagram mostró un formulario sin campo de usuario; no escribo la clave de @${normalizeHandle(username)} a ciegas. Revisá tu Chrome y reintentá.`);
  if (userVisible) {
    const prefilled = normalizeHandle(await user.inputValue().catch(() => ''));
    if (prefilled !== normalizeHandle(username)) {
      await user.click();
      await user.fill('');
      await user.pressSequentially(username, { delay: 65 + Math.floor(Math.random() * 55) });
      if (normalizeHandle(await user.inputValue().catch(() => '')) !== normalizeHandle(username)) {
        await user.fill(username);
      }
      await sleep(400 + Math.random() * 500);
    }
  }
  await pass.click();
  await pass.fill('');
  await pass.pressSequentially(password, { delay: 65 + Math.floor(Math.random() * 55) });
  if (!(await pass.inputValue().catch(() => ''))) {
    await pass.fill(password);
  }
  await sleep(400 + Math.random() * 400);
  // Marcar "Guardar información de inicio de sesión" para que la cuenta quede recordada.
  const saveCb = root.getByRole('checkbox', { name: /Guardar información|Save (login )?info/i }).first();
  if (await saveCb.isVisible().catch(() => false)) {
    if (!(await saveCb.isChecked().catch(() => false))) await saveCb.click({ force: true }).catch(() => {});
  } else {
    const saveLabel = root.locator('label').filter({ hasText: /Guardar información|Save (login )?info/i }).first();
    if (await saveLabel.isVisible().catch(() => false)) {
      const innerCb = saveLabel.locator('input[type="checkbox"]').first();
      if (!(await innerCb.isChecked().catch(() => false))) await saveLabel.click({ force: true }).catch(() => {});
    }
  }
  await sleep(400 + Math.random() * 350);
  log('⌨️ Usuario y contraseña escritos, entrando…');
  const submit = root.locator('button[type="submit"], button, [role="button"]').filter({ hasText: /^(Iniciar sesión|Entrar|Log in)$/i }).first();
  const fallbackSubmit = root.locator('button[type="submit"]').first();
  if (await submit.isVisible().catch(() => false)) {
    await submit.click();
  } else if (await fallbackSubmit.isVisible().catch(() => false)) {
    await fallbackSubmit.click();
  } else {
    await pass.focus().catch(() => {});
    await page.keyboard.press('Enter');
  }
}

/** Si Instagram rechazó el inicio de sesión, devuelve lo que dice (usuario inexistente, clave, esperar, etc.). */
async function loginRejection(page) {
  return page.evaluate(() => {
    if (!document.querySelector('input[name="password"]')) return '';
    const re = /(contraseña.{0,40}(incorrecta|no es correcta)|password.{0,30}incorrect|was incorrect|no pertenece a (ninguna|una) cuenta|doesn.t belong to an account|(nombre de )?usuario.{0,30}(incorrecto|no existe)|espera unos minutos|try again later|wait a few minutes|hubo un problema|there was a problem|no pudimos|we couldn.t)/i;
    const nodes = [...document.querySelectorAll('[role="alert"], [aria-live], div, span, p')];
    for (const n of nodes) {
      const t = (n.innerText || '').trim();
      if (t && t.length < 220 && re.test(t) && n.offsetParent !== null) return t.replace(/\s+/g, ' ');
    }
    return '';
  }).catch(() => '');
}

/** Guarda una captura de lo que muestra Instagram para poder ver qué pasó. */
async function saveDiagnostic(page, want) {
  try {
    const { default: os } = await import('os');
    const { default: path } = await import('path');
    const { default: fs } = await import('fs');
    const dir = path.join(os.tmpdir(), 'ks-ig-switch');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${want}-${Date.now()}.png`);
    await page.screenshot({ path: file, timeout: 10_000 });
    return file;
  } catch { return ''; }
}

/** Cierra la sesión actual en Instagram (Más → Salir, debajo de Cambiar de cuenta) para iniciar limpio. */
export async function logoutCurrentAccount(page, currentHandle = '', log = () => {}) {
  log(`🚪 Cierro sesión de ${currentHandle ? '@' + normalizeHandle(currentHandle) : 'la cuenta actual'} (Más → Salir)…`);
  for (let i = 0; i < 3; i++) {
    if (!(await page.locator('[role="dialog"]').first().isVisible().catch(() => false))) break;
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(400);
  }
  await dismissPopups(page);
  let loggedOutClick = false;
  for (let attempt = 1; attempt <= 2 && !loggedOutClick; attempt++) {
    const moreCandidates = [
      page.locator('svg[aria-label="Configuración"], svg[aria-label="Settings"]').first(),
      page.getByText(/^(Más|More)$/).first()
    ];
    for (const more of moreCandidates) {
      if (!(await more.isVisible().catch(() => false))) continue;
      const moreOk = await more.click({ timeout: 8000 }).then(() => true).catch(() => false);
      if (!moreOk) continue;
      await sleep(1000);
      // "Salir" / "Cerrar sesión" está justo debajo de "Cambiar de cuenta" en el menú Más.
      const logoutItems = page.locator('[role="button"], button, a, span').filter({ hasText: /^(Salir|Cerrar sesión|Log out)$/i });
      const n = await logoutItems.count().catch(() => 0);
      for (let i = n - 1; i >= 0; i--) {
        const item = logoutItems.nth(i);
        if (!(await item.isVisible().catch(() => false))) continue;
        loggedOutClick = await item.click({ timeout: 8000 }).then(() => true).catch(() => false);
        if (loggedOutClick) break;
      }
      if (loggedOutClick) break;
      await page.keyboard.press('Escape').catch(() => {});
    }
    if (!loggedOutClick && attempt === 1) {
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
      await sleep(3000);
      await dismissPopups(page);
    }
  }
  if (!loggedOutClick) throw new Error('No encontré "Más → Salir" en Instagram. Revisá tu Chrome y reintentá.');
  const until = Date.now() + 25_000;
  let nullCount = 0;
  while (Date.now() < until) {
    await sleep(1200);
    for (const btnRe of [/^(Guardar información|Save info)$/i, /^(Salir|Cerrar sesión|Log out)$/i]) {
      const b = page.locator('[role="dialog"]').getByRole('button', { name: btnRe }).first();
      if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await sleep(1000); }
    }
    const loginVisible = await page.locator('input[name="password"], input[type="password"]').first().isVisible().catch(() => false);
    const oneTapVisible = await page.getByText(/^(Usar otro perfil|Use another profile|Usar otra cuenta|Use another account)$/i).first().isVisible().catch(() => false);
    const onLoginUrl = /\/accounts\/login/i.test(page.url());
    const now = normalizeHandle(await detectChromeInstagramAccount(page));
    nullCount = now ? 0 : nullCount + 1;
    if (onLoginUrl || loginVisible || oneTapVisible || nullCount >= 2) {
      log('✅ Sesión cerrada. Abro el formulario limpio…');
      return true;
    }
  }
  throw new Error('Instagram tardó demasiado en cerrar sesión. Revisá tu Chrome y reintentá.');
}

/** Si Instagram muestra tarjetas One-Tap ("Continuar como @..." / "Usar otro perfil"), abre el formulario completo. */
async function ensureLoginInputsVisible(page) {
  const passVisible = await page.locator('input[name="password"], input[type="password"]').first().isVisible().catch(() => false);
  if (passVisible) return;
  const switchLink = page.getByText(/^(Usar otro perfil|Use another profile|Cambiar de cuenta|Usar otra cuenta|Iniciar sesión en otra cuenta|Switch accounts|Log into another account|Use another account)$/i).first();
  if (await switchLink.isVisible().catch(() => false)) {
    await switchLink.click().catch(() => {});
    await page.locator('input[name="password"], input[type="password"]').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    await sleep(800);
  }
}

/** Espera a que quede abierta la cuenta pedida (aprobaciones de celular / código: hasta 5 min). */
async function waitForAccount(page, want, { log, timeoutMs = 5 * 60_000, reload = true } = {}) {
  const until = Date.now() + timeoutMs;
  let warned = false;
  let reloaded = 0;
  let sawChallenge = false;
  let bounceWarnedAt = 0;
  while (Date.now() < until) {
    await sleep(3000);
    const url = page.url();
    const rejected = await loginRejection(page);
    if (rejected) {
      const shot = await saveDiagnostic(page, want);
      throw new Error(`Instagram no dejó entrar a @${want}: "${rejected}".${shot ? ` Captura: ${shot}` : ''} Revisá el usuario y la clave del cliente.`);
    }
    if (/challenge|two_factor|checkpoint|auth_platform/i.test(url)) {
      sawChallenge = true;
      bounceWarnedAt = 0;
      if (!warned) {
        log(`📱 Instagram pide confirmar el ingreso de @${want} (aprobar desde el celular o código). Espero hasta 5 minutos…`);
        try {
          const { notifyBotHelp } = await import('./chrome-profiles.mjs');
          notifyBotHelp({
            account: want,
            bot: 'Instagram',
            reason: 'challenge',
            message: `Instagram pide confirmar el ingreso de @${want} (aprobación desde el celular o código). El bot espera hasta 5 minutos.`
          });
        } catch {}
        warned = true;
      }
      continue;
    }
    for (const t of [/^(Guardar información|Save info)$/i, /^(Ahora no|Not now)$/i]) {
      const b = page.getByRole('button', { name: t }).first();
      if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await sleep(1500); break; }
    }
    const current = normalizeHandle(await detectChromeInstagramAccount(page));
    if (current === want) {
      try {
        const { resolveBotHelp } = await import('./chrome-profiles.mjs');
        resolveBotHelp({ account: want });
      } catch {}
      return true;
    }
    const nowUrl = page.url();
    // Si pasó por /challenge/ y volvió al feed con la cuenta anterior (>= 6s seguidos), cortamos rápido.
    if (sawChallenge && current && current !== want && !/\/(accounts\/login|challenge|two_factor|checkpoint|auth_platform)/i.test(nowUrl)) {
      if (!bounceWarnedAt) { bounceWarnedAt = Date.now(); continue; }
      if (Date.now() - bounceWarnedAt >= 6000) {
        const shot = await saveDiagnostic(page, want);
        throw new Error(`Instagram completó la verificación, pero volvió a @${current} sin cambiar a @${want}.${shot ? ` Captura: ${shot}` : ''}`);
      }
      continue;
    }
    // Después de cambiar, Instagram a veces no recarga sola: forzar una recarga cada ~15 s.
    if (reload && current && Date.now() - (until - timeoutMs) > 15_000 * (reloaded + 1) && reloaded < 4) {
      reloaded++;
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
      await sleep(2500);
    }
  }
  return false;
}

/**
 * Deja la pestaña con la cuenta pedida abierta. Si ya está, no toca nada.
 * Opciones: credential ({ username, password }) o se busca la clave guardada; extensionId para recordar
 * en qué Chrome quedó la cuenta; log; manualLoginMs > 0 = si no hay clave guardada, abre el formulario en tu Chrome
 * y espera ese tiempo a que inicies sesión a mano (en vez de fallar).
 * Devuelve { ok, switched, method } o lanza un error claro (nunca deja trabajar en la cuenta equivocada).
 */
export async function ensureInstagramAccount(page, handle, { credential = null, extensionId = '', log = (m) => console.log(m), manualLoginMs = 0 } = {}) {
  const want = normalizeHandle(handle);
  if (!want) return { ok: true, switched: false, method: 'none' };
  await goHome(page);
  const current = normalizeHandle(await detectChromeInstagramAccount(page));
  if (current === want) {
    log(`👤 Cuenta confirmada en tu Chrome: @${want}`);
    if (extensionId) rememberAccountExtension(want, extensionId);
    return { ok: true, switched: false, method: 'none' };
  }

  let manual = false;
  let typedLogin = false; // se escribió usuario/clave: no recargar mientras Instagram procesa
  // Devuelve la clave; sin clave: error claro, o null si se permite el inicio de sesión a mano.
  const getCred = async () => {
    const c = credential || await findStoredCredential(want);
    if (c?.password) return { username: c.username || want, password: c.password };
    if (manualLoginMs > 0) { manual = true; return null; }
    throw new Error(noCredentialHint(want));
  };
  const fillOrAsk = async (cred, opts) => {
    typedLogin = true;
    if (cred) return fillLoginForm(page, cred, log, opts);
    await page.bringToFront().catch(() => {});
    log(`✋ No tengo la clave de @${want}: iniciá sesión a mano en la pestaña de Instagram que abrí en tu Chrome (espero ${Math.round(manualLoginMs / 60_000)} min).`);
  };

  let method = 'login-page';
  if (!current) {
    // Sin ninguna sesión abierta en este Chrome: formulario normal de inicio de sesión.
    log(`🔑 No hay ninguna cuenta abierta en tu Chrome: inicio sesión con @${want}…`);
    const cred = await getCred();
    await page.goto('https://www.instagram.com/accounts/login/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
    await sleep(3000);
    await dismissPopups(page);
    await ensureLoginInputsVisible(page);
    await fillOrAsk(cred);
  } else {
    // Siempre cerrar sesión de la cuenta actual (Más → Salir) antes de conectar otra cuenta.
    const cred = await getCred(); // antes de tocar nada: sin clave (y sin manualLoginMs) no cerramos la sesión actual
    log(`🔀 Tu Chrome tiene abierta @${current}; cierro sesión (Más → Salir) antes de entrar a @${want}…`);
    await logoutCurrentAccount(page, current, log);
    await page.goto('https://www.instagram.com/accounts/login/', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {});
    await sleep(3000);
    await dismissPopups(page);
    await ensureLoginInputsVisible(page);
    await fillOrAsk(cred);
  }

  // A mano: no recargar la página (se perdería lo que estás escribiendo) y esperar el tiempo pedido.
  // Solo se recarga después de elegir una cuenta de la lista: con el formulario de inicio de sesión abierto, recargar
  // lo cerraría a mitad de camino (Instagram procesando, pidiendo código o mostrando un error).
  const ok = await waitForAccount(page, want, manual ? { log, timeoutMs: Math.max(manualLoginMs, 60_000), reload: false } : { log, reload: method === 'switch' && !typedLogin });
  if (!ok) {
    const now = normalizeHandle(await detectChromeInstagramAccount(page));
    const shot = await saveDiagnostic(page, want);
    throw new Error(`No pude dejar abierta @${want} en tu Chrome (quedó ${now ? '@' + now : 'sin sesión'}). No hice nada en ninguna cuenta. Si Instagram pidió un código, confirmalo y reintentá.${shot ? ` Captura de lo que mostró Instagram: ${shot}` : ''}`);
  }
  if (extensionId) rememberAccountExtension(want, extensionId);
  log(`✅ Listo: tu Chrome quedó con @${want} (${method === 'switch' ? 'cambio de cuenta' : 'inicio de sesión'}).`);
  return { ok: true, switched: true, method };
}
