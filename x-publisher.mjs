/**
 * x-publisher.mjs
 * ══════════════════════════════════════════════════════════════════════════
 * Publicador Autónomo y Seguro para X (Twitter)
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Características de Seguridad Anti-Ban:
 * 1. Control estricto de límites seguros (máx 3 tweets/día, cooldown 3h).
 * 2. CERO replies en posts ajenos. Solo contenido de valor en el perfil propio.
 * 3. Tipeo humano y simulación de mouse con Stealth Driver.
 * 4. Soporta texto e imágenes (gráficos, capturas de bitácora).
 *
 * Uso:
 *   node automatizacion-redes/x-publisher.mjs --text="Mi análisis de trading..."
 *   node automatizacion-redes/x-publisher.mjs --text="..." --image="/path/to/img.png"
 *   node automatizacion-redes/x-publisher.mjs --auto
 */

import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { checkPublishPermission, recordPublishedAction } from './utils/safe-limits.mjs';
import { gaussianSleep, humanType, injectStealth } from './utils/stealth-driver.mjs';
import { resolveMediaAbsolutePath } from './utils/media-resolver.mjs';
import { addPostCreated } from './utils/social-db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const AUTH_FILE = path.join(ROOT, '.agent', 'x_auth.json');
const VAULT_FILE = path.join(ROOT, '.agent', 'marketing_vault.json');

// Biblioteca de fallback de tweets educativos de alto valor (Sin spam, sin promesas milagrosas)
const FALLBACK_TWEETS = [
  "La consistencia en el trading no surge de tener una estrategia con 90% de acierto, sino de dominar la esperanza matemática y ejecutar con disciplina militar tu ratio riesgo-beneficio.\n\nProtegé tu capital primero, los beneficios vendrán después. 📊 #Trading #GestióndeRiesgo",
  "El 80% de los errores operativos ocurren por romper las reglas de drawdown diario. Cuando alcances tu límite de pérdida por sesión, apagá la pantalla.\n\nEl mercado va a seguir ahí mañana. Tu cuenta, si no te frenás, quizás no. 🛡️ #Psicotrading #Forex",
  "Registrar cada trade no es opcional si querés vivir de esto. ¿Qué setup operaste? ¿Cuál fue tu emoción al entrar? ¿Respetaste el Stop Loss?\n\nLa bitácora de trading es el único espejo que no te miente. 📈 #TradingTips #BitacoraPro",
  "En los mercados financieros, la paciencia es una ventaja competitiva. El trader institucional espera con calma su confluencia en las Killzones; el trader amateur persigue el precio por FOMO.\n\nSé el francotirador, no la presa. 🎯 #SmartMoney #PriceAction",
  "Regla de oro para superar pruebas de fondeo: no busques el pase milagroso en dos días. Arriesgá máximo 0.5% por operación y dejá que las probabilidades jueguen a tu favor mes a mes. ⏳ #PropFirms #Trading"
];

function log(msg, type = "INFO") {
  const ts = new Date().toLocaleTimeString('es-AR', { hour12: false });
  console.log(`[${ts}] [𝕏-PUBLISHER] [${type}] ${msg}`);
}

function parseCliArgs() {
  const args = process.argv.slice(2);
  let text = '';
  let image = '';
  let auto = false;

  for (const arg of args) {
    if (arg.startsWith('--text=')) {
      text = arg.substring('--text='.length).replace(/^["']|["']$/g, '');
    } else if (arg.startsWith('--image=')) {
      image = arg.substring('--image='.length).replace(/^["']|["']$/g, '');
    } else if (arg === '--auto') {
      auto = true;
    }
  }

  return { text, image, auto };
}

function selectAutoContent() {
  // Intentar cargar del vault de marketing
  try {
    if (fs.existsSync(VAULT_FILE)) {
      const vault = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf8'));
      const posts = Array.isArray(vault) ? vault : (vault.posts || []);
      const eligible = posts.filter(p => p.content && !p.published_x);
      if (eligible.length > 0) {
        const item = eligible[Math.floor(Math.random() * eligible.length)];
        item.published_x = true;
        try { fs.writeFileSync(VAULT_FILE, JSON.stringify(vault, null, 2), 'utf8'); } catch {}
        
        let t = item.content;
        if (t.length > 275) t = t.substring(0, 270) + '...';
        return { text: t, image: item.image || '' };
      }
    }
  } catch (e) {
    log(`Aviso leyendo marketing vault: ${e.message}`, "WARN");
  }

  // Fallback
  const randomTweet = FALLBACK_TWEETS[Math.floor(Math.random() * FALLBACK_TWEETS.length)];
  return { text: randomTweet, image: '' };
}

async function run() {
  log("🚀 Iniciando motor de publicación para X (Twitter)...");

  // 1. Verificación de Límites Seguros (Anti-Ban)
  const permission = checkPublishPermission('x');
  if (!permission.allowed) {
    log(permission.reason, "WARN");
    log("🛑 Ejecución detenida de forma preventiva para proteger la cuenta.");
    process.exit(0);
  }

  // 2. Comprobar existencia de sesión autenticada
  if (!fs.existsSync(AUTH_FILE)) {
    log(`❌ No se encontró el archivo de sesión: ${AUTH_FILE}`, "ERROR");
    log("👉 Debes ejecutar primero: `node automatizacion-redes/x-setup-session.mjs` para iniciar sesión en X.");
    process.exit(1);
  }

  // 3. Resolver contenido a publicar
  const cli = parseCliArgs();
  let tweetText = cli.text;
  let tweetImage = cli.image;

  if (cli.auto || !tweetText) {
    const autoContent = selectAutoContent();
    tweetText = autoContent.text;
    if (!tweetImage && autoContent.image) tweetImage = autoContent.image;
  }

  if (!tweetText) {
    log("❌ No hay texto para publicar.", "ERROR");
    process.exit(1);
  }

  // Límite de caracteres en X (280)
  if (tweetText.length > 280) {
    log(`⚠️ El texto tiene ${tweetText.length} caracteres. Truncando a 277 + '...' para respetar el límite de 280.`);
    tweetText = tweetText.substring(0, 277) + '...';
  }

  let resolvedImage = '';
  if (tweetImage) {
    resolvedImage = resolveMediaAbsolutePath(tweetImage, 'square', { allowFallback: true });
    if (!resolvedImage || !fs.existsSync(resolvedImage)) {
      log(`⚠️ Imagen no encontrada: ${tweetImage}. Se publicará solo texto.`, "WARN");
      resolvedImage = '';
    }
  }

  log(`📝 Tweet a publicar (${tweetText.length} chars): "${tweetText.substring(0, 70)}..."`);
  if (resolvedImage) log(`🖼️ Imagen adjunta: ${resolvedImage}`);

  // 4. Lanzar Navegador con StorageState y Stealth
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-blink-features=AutomationControlled'
    ]
  });

  const context = await browser.newContext({
    storageState: AUTH_FILE,
    viewport: { width: 1280, height: 800 },
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    locale: 'es-AR'
  });

  const page = await context.newPage();
  await injectStealth(page);

  try {
    log("🌐 Navegando a x.com/compose/post...");
    await page.goto('https://x.com/compose/post', { waitUntil: 'domcontentloaded', timeout: 40000 });
    await gaussianSleep(3000, 500);

    // Verificar si nos redirigió a login
    const currentUrl = page.url();
    if (currentUrl.includes('/login') || currentUrl.includes('/i/flow/login')) {
      throw new Error("La sesión de X ha expirado o no es válida. Vuelve a ejecutar `node automatizacion-redes/x-setup-session.mjs`.");
    }

    // Localizar textarea de Tweet
    log("🔍 Localizando editor de tweet...");
    const textareaSelector = 'div[data-testid="tweetTextarea_0"], div[role="textbox"][data-testid="tweetTextarea_0"], div[role="textbox"]';
    await page.waitForSelector(textareaSelector, { timeout: 15000 });
    const editor = page.locator(textareaSelector).first();
    await editor.click();
    await gaussianSleep(800, 200);

    // Escribir con comportamiento humano
    log("✍️ Escribiendo tweet con cadencia humana...");
    await humanType(page, textareaSelector, tweetText, { minDelay: 25, maxDelay: 85 });
    await gaussianSleep(1200, 300);

    // Subir imagen si existe
    if (resolvedImage) {
      log("📤 Adjuntando imagen...");
      const fileInputSelector = 'input[data-testid="fileInput"]';
      const fileInput = page.locator(fileInputSelector).first();
      if (await fileInput.count() > 0) {
        await fileInput.setInputFiles(resolvedImage);
        log("⏳ Esperando que cargue la vista previa de la imagen...");
        await gaussianSleep(4000, 800);
      } else {
        log("⚠️ No se encontró el input de archivo de X.", "WARN");
      }
    }

    // Clic en el botón Post / Publicar
    log("🚀 Haciendo clic en el botón de Publicar...");
    const postButtonSelector = 'button[data-testid="tweetButton"], button[data-testid="tweetButtonInline"]';
    const postBtn = page.locator(postButtonSelector).first();
    await postBtn.waitFor({ state: 'visible', timeout: 10000 });
    
    // Verificar que el botón esté habilitado
    const isDisabled = await postBtn.isDisabled();
    if (isDisabled) {
      throw new Error("El botón de publicar está deshabilitado. Verifica si el texto excede los límites.");
    }

    await postBtn.click();
    log("⏳ Confirmando publicación en X...");
    await gaussianSleep(4000, 1000);

    // 5. Registrar éxito en el sistema de seguridad y base social
    recordPublishedAction('x', { textSnippet: tweetText.substring(0, 50) });
    await addPostCreated('x', 'https://x.com/home', tweetText, resolvedImage);

    log("🎉 ¡Tweet publicado exitosamente en X!");
  } catch (err) {
    log(`❌ Error al publicar en X: ${err.message}`, "ERROR");
    throw err;
  } finally {
    await browser.close();
  }
}

run().catch(err => {
  console.error(`[𝕏-PUBLISHER] 💥 Proceso terminado con error: ${err.message}`);
  process.exit(1);
});
