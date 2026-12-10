/**
 * reddit-setup-session.mjs
 * ══════════════════════════════════════════════════════════════════════════
 * Asistente Interactivo de Inicio de Sesión para Reddit
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Abre un navegador Chromium visible para que inicies sesión en tu cuenta de Reddit.
 * Guarda las cookies y tokens de sesión en `.agent/reddit_auth.json` para que el
 * bot `reddit-publisher.mjs` pueda publicar de forma autónoma.
 *
 * Uso:
 *   node automatizacion-redes/reddit-setup-session.mjs
 */

import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import readline from 'readline';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const AGENT_DIR = path.join(ROOT, '.agent');
const AUTH_FILE = path.join(AGENT_DIR, 'reddit_auth.json');

function log(msg, type = "INFO") {
  const ts = new Date().toLocaleTimeString('es-AR', { hour12: false });
  console.log(`[${ts}] [REDDIT-SETUP] [${type}] ${msg}`);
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
  log("🚀 Iniciando configuración de sesión para Reddit...");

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

  log("🌐 Abriendo reddit.com/login...");
  await page.goto('https://www.reddit.com/login/', { waitUntil: 'domcontentloaded', timeout: 45000 });

  console.log("\n" + "═".repeat(65));
  console.log("👉 Por favor inicia sesión en la ventana de Reddit que se abrió.");
  console.log("👉 Cuando hayas iniciado sesión y veas la portada de Reddit,");
  console.log("   vuelve a esta consola y presiona [ENTER].");
  console.log("═".repeat(65) + "\n");

  let confirmed = false;
  const autoDetectPromise = (async () => {
    for (let i = 0; i < 180; i++) {
      if (confirmed) break;
      await page.waitForTimeout(2000);
      try {
        const url = page.url();
        if (!url.includes('/login') && !url.includes('/register') && url.includes('reddit.com')) {
          log("🎯 Detección automática: ¡Inicio de sesión detectado en Reddit!");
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

  log("💾 Extrayendo estado de sesión y cookies de Reddit...");
  await page.waitForTimeout(2000);

  const storageState = await context.storageState();
  fs.writeFileSync(AUTH_FILE, JSON.stringify(storageState, null, 2), 'utf8');

  log(`✅ ¡Sesión de Reddit guardada con éxito en ${AUTH_FILE}!`);
  log("🎉 Ya puedes ejecutar `node automatizacion-redes/reddit-publisher.mjs`");

  await browser.close();
  process.exit(0);
}

main().catch(err => {
  log(`❌ Error durante el setup de Reddit: ${err.message}`, "ERROR");
  process.exit(1);
});
