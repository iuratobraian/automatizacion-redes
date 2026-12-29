/**
 * "Ingredientes" de Google Flow: personajes guardados en el proyecto e imágenes subidas que se adjuntan al pedido.
 * - attachCharacter: adjunta el personaje fijo del cliente (pestaña Caracteres del selector).
 * - attachImage: sube una imagen (el último cuadro del clip anterior) y la adjunta, para que el clip siga sin corte.
 * - createCharacter: crea un personaje nuevo con "Crear personaje" (imagen con Nano Banana) y baja su imagen.
 * Al subir, Flow muestra una vez el aviso "Derechos para usar esta imagen": el dueño autorizó aceptarlo (son cuadros propios).
 */
import fs from 'node:fs';

const wait = ms => new Promise(r => setTimeout(r, ms));
export const ING = {
  picker: 'button[aria-label="Añadir ingredientes a ventana para peticiones"], button[aria-label^="Add ingredients"]',
  addMenu: 'button[aria-label="Menú para añadir contenido multimedia"], button[aria-label^="Add media"]',
  prompt: '[aria-label="¿Qué quieres crear?"], [aria-label="What do you want to create?"]',
  start: 'button[aria-label="Iniciar generación"], button[aria-label="Start generation"]'
};
const TAB = { personajes: /Caracteres|Characters/i, subidas: /Subidas|Uploads/i };

/** Cantidad de adjuntos que tiene hoy la caja del pedido (para comprobar que el adjunto entró). */
async function promptAttachments(page) {
  return page.evaluate(sel => {
    const promptEl = document.querySelector(sel);
    if (!promptEl) return 0;
    let el = promptEl;
    let maxCount = 0;
    for (let i = 0; el && i < 10; i++) {
      el = el.parentElement;
      if (!el) break;
      const imgs = el.querySelectorAll('img').length;
      const removeBtns = el.querySelectorAll('button[aria-label*="quitar" i], button[aria-label*="remove" i], button[aria-label*="eliminar" i], button[aria-label*="cerrar" i]').length;
      const count = Math.max(imgs, removeBtns);
      if (count > maxCount) maxCount = count;
    }
    return maxCount;
  }, ING.prompt.split(',')[0]).catch(() => 0);
}

async function openPicker(page, tab) {
  await page.locator(ING.picker).last().evaluate(el => el.click());
  await wait(1500);
  await page.getByRole('tab', { name: tab }).first().click({ timeout: 8000 });
  await wait(1500);
}

const closePicker = async page => { await page.keyboard.press('Escape').catch(() => {}); await wait(700); };

/** Elige una opción del selector y la manda al pedido ("Añadir a petición" si aparece). */
async function pickOption(page, option) {
  await option.click({ timeout: 8000 });
  await wait(900);
  const add = page.getByRole('button', { name: /Añadir a petición|Add to prompt/i });
  if (await add.count()) await add.first().click({ timeout: 5000 }).catch(() => {});
  await wait(900);
}

export async function attachCharacter(page, nombre) {
  const before = await promptAttachments(page);
  await openPicker(page, TAB.personajes);
  const option = page.getByRole('option').filter({ hasText: nombre }).first();
  if (!(await option.count())) { await closePicker(page); throw new Error(`El personaje "${nombre}" no está en este proyecto de Flow.`); }
  await pickOption(page, option);
  await closePicker(page);
  if ((await promptAttachments(page)) <= before) throw new Error(`No pude adjuntar a "${nombre}" al pedido.`);
}

export async function attachImage(page, file) {
  if (!fs.existsSync(file)) throw new Error(`No existe la imagen ${file}.`);
  const before = await promptAttachments(page);
  await openPicker(page, TAB.subidas);
  const count = () => page.getByRole('option').count();
  const n0 = await count();
  const chooser = page.waitForEvent('filechooser', { timeout: 10_000 });
  await page.getByRole('button', { name: /Subir archivo multimedia|Upload media/i }).first().click();
  await (await chooser).setFiles(file);
  for (let i = 0; i < 6; i++) {
    await wait(1000);
    const ok = page.getByRole('button', { name: /^(Acepto|I agree|Accept)$/ });
    if (await ok.count()) { await ok.first().click(); break; }
  }
  for (let i = 0; i < 30 && (await count()) <= n0; i++) await wait(1000);
  if ((await count()) <= n0) { await closePicker(page); throw new Error('Flow no terminó de subir la imagen.'); }
  await pickOption(page, page.getByRole('option').first());
  await closePicker(page);
  await wait(1200);
  if ((await promptAttachments(page)) <= before) throw new Error('No pude adjuntar la imagen al pedido.');
}

/**
 * Modo `Fotogramas`: sube `file` (el último cuadro del clip anterior) y lo coloca en el slot `Inicio`
 * para que el nuevo clip arranque pixel a pixel desde ese cuadro exacto (sin salto de plano ni corte).
 */
export async function attachStartFrame(page, file) {
  if (!fs.existsSync(file)) throw new Error(`No existe el cuadro inicial ${file}.`);
  const startChip = page.locator('.frame-trigger button, button.empty-chip').filter({ hasText: /Inicio|Start/i }).first();
  const visible = await startChip.waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false);
  if (!visible) {
    throw new Error('No encontré el slot "Inicio" del modo Fotogramas en Flow.');
  }
  await startChip.click({ timeout: 8000 });
  await wait(1200);
  const subidasTab = page.getByRole('tab', { name: TAB.subidas }).first();
  if (await subidasTab.isVisible().catch(() => false)) {
    await subidasTab.click({ timeout: 8000 }).catch(() => {});
    await wait(1000);
  }
  const uploadBtn = page.getByRole('button', { name: /Subir archivo multimedia|Upload media/i }).first();
  const count = () => page.getByRole('option').count();
  const n0 = await count().catch(() => 0);
  const chooser = page.waitForEvent('filechooser', { timeout: 10_000 });
  await uploadBtn.click();
  await (await chooser).setFiles(file);
  for (let i = 0; i < 6; i++) {
    await wait(1000);
    const ok = page.getByRole('button', { name: /^(Acepto|I agree|Accept)$/ });
    if (await ok.count()) { await ok.first().click(); break; }
  }
  for (let i = 0; i < 30 && (await count().catch(() => 0)) <= n0; i++) await wait(1000);
  const opt = page.getByRole('option').first();
  if (await opt.count().catch(() => 0)) {
    await pickOption(page, opt);
  }
  await closePicker(page);
  await wait(1000);
}

/**
 * Crea un personaje en el proyecto abierto: escribe la descripción, genera la imagen, le pone nombre e info,
 * y baja la imagen a outFile. Devuelve el tamaño del archivo.
 */
export async function createCharacter(page, { prompt, nombre, info = '' }, outFile) {
  await page.locator(ING.addMenu).first().evaluate(el => el.click());
  await wait(1200);
  await page.getByRole('menuitem', { name: /Crear personaje|Create character/i }).click({ timeout: 8000 });
  await wait(2500);
  await page.locator('[contenteditable=true]').last().click();
  await page.keyboard.insertText(prompt);
  await wait(800);
  const bigImage = () => page.evaluate(() => {
    const imgs = [...document.querySelectorAll('img')].filter(i => i.getBoundingClientRect().width > 300);
    return imgs.map(i => i.currentSrc || i.src).find(s => /^https:\/\//.test(s)) || '';
  });
  const before = await bigImage();
  await page.locator(ING.start).last().evaluate(el => el.click());
  let src = '';
  for (let i = 0; i < 36 && (!src || src === before); i++) { await wait(5000); src = await bigImage(); }
  if (!src || src === before) throw new Error('Flow no generó la imagen del personaje.');
  // Nombre e info del personaje (el agente de Flow los usa para las escenas).
  const edit = page.getByRole('button', { name: /Editar nombre|Edit name/i });
  if (await edit.count()) {
    await edit.first().click(); await wait(600);
    await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.insertText(nombre); await page.keyboard.press('Enter'); await wait(800);
  }
  if (info) {
    const box = page.locator('textarea').first();
    if (await box.count()) { await box.fill(info.slice(0, 900)).catch(() => {}); await wait(600); }
  }
  const res = await page.context().request.get(src, { timeout: 60_000 }).catch(() => null);
  const buf = res && res.ok() ? Buffer.from(await res.body()) : null;
  if (!buf || buf.length < 2000) throw new Error('No pude bajar la imagen del personaje.');
  fs.writeFileSync(`${outFile}.tmp`, buf);
  fs.renameSync(`${outFile}.tmp`, outFile);
  const done = page.getByRole('button', { name: /^(Hecho|Done)$/ });
  if (await done.count()) { await done.first().click().catch(() => {}); await wait(1500); }
  return buf.length;
}
