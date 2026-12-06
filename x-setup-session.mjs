/**
 * x-setup-session.mjs
 * ══════════════════════════════════════════════════════════════════════════
 * Asistente Interactivo de Inicio de Sesión para X (Twitter)
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Abre un navegador Chromium visible para que inicies sesión en tu cuenta de X.
 * Una vez logueado, guarda las cookies y tokens de sesión en `.agent/x_auth.json`
 * para que el bot `x-publisher.mjs` pueda publicar automáticamente.
 *
 * Uso:
 *   node automatizacion-redes/x-setup-session.mjs
 */

import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import readline from 'readline';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const AGENT_DIR = path.join(ROOT, '.agent');
const AUTH_FILE = path.join(AGENT_DIR, 'x_auth.json');

function log(msg, type = "INFO") {
  const ts = new Date().toLocaleTimeString('es-AR', { hour12: false });
  console.log(`[${ts}] [𝕏-SETUP] [${type}] ${msg}`);
}

function promptEnter(query) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  return new Promise(resolve => {
    rl.question(query, () => {
      rl.close();
      resolve();
    });
  });
}

async function main() {
  log("🚀 Iniciando configuración de sesión para X (Twitter)...");

  if (!fs.existsSync(AGENT_DIR)) {
    fs.mkdirSync(AGENT_DIR, { recursive: true });
  }

  const browser = await chromium.launch({
    headless: false,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-blink-features=AutomationControlled',
      '--start-maximized'
    ]
  });

  const context = await browser.newContext({
    viewport: null,
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    locale: 'es-AR'
  });

  const page = await context.newPage();

  log("🌐 Abriendo x.com/login...");
  await page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded', timeout: 45000 });

  console.log("\n" + "═".repeat(65));
  console.log("👉 Por favor inicia sesión en la ventana del navegador que se abrió.");
  console.log("👉 Resuelve cualquier verificación (código SMS o correo de X).");
  console.log("👉 Cuando estés dentro de tu feed principal de X (x.com/home),");
  console.log("   vuelve a esta consola y presiona [ENTER].");
  console.log("═".repeat(65) + "\n");

  // Esperar confirmación del usuario por consola o detectar URL home automáticamente
  let confirmed = false;
  const autoDetectPromise = (async () => {
    for (let i = 0; i < 180; i++) { // hasta 3 minutos
      if (confirmed) break;
      await page.waitForTimeout(1500);
      try {
        const url = page.url();
        if (url.includes('x.com/home') || url.includes('twitter.com/home')) {
          log("🎯 Detección automática: ¡Inicio de sesión detectado en x.com/home!");
          return true;
        }
      } catch {}
    }
    return false;
  })();

  const userEnterPromise = promptEnter("Presiona [ENTER] cuando ya hayas iniciado sesión: ").then(() => {
    confirmed = true;
  });

  await Promise.race([autoDetectPromise, userEnterPromise]);

  log("💾 Extrayendo estado de sesión, cookies y almacenamiento local...");
  await page.waitForTimeout(2000);

  const storageState = await context.storageState();
  fs.writeFileSync(AUTH_FILE, JSON.stringify(storageState, null, 2), 'utf8');

  log(`✅ ¡Sesión de X guardada con éxito en ${AUTH_FILE}!`);
  log("🎉 Ya puedes cerrar el navegador y ejecutar `node automatizacion-redes/x-publisher.mjs`");

  await browser.close();
  process.exit(0);
}

main().catch(err => {
  log(`❌ Error durante el setup de X: ${err.message}`, "ERROR");
  process.exit(1);
});
