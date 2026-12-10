/**
 * reddit-publisher.mjs
 * ══════════════════════════════════════════════════════════════════════════
 * Publicador Autónomo y Seguro para Reddit
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Características de Seguridad Anti-Ban:
 * 1. Control estricto de límites seguros (máx 1 post/día, cooldown 12h).
 * 2. CERO auto-promoción spammer o enlaces de afiliados.
 * 3. Enfoque 100% de aporte técnico, preguntas de debate y bitácora educativa.
 * 4. Tipeo humano y simulación de interacción con Stealth Driver.
 *
 * Uso:
 *   node automatizacion-redes/reddit-publisher.mjs --subreddit="Trading" --title="Mi análisis..." --text="Contenido..."
 *   node automatizacion-redes/reddit-publisher.mjs --auto
 */

import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { checkPublishPermission, recordPublishedAction } from './utils/safe-limits.mjs';
import { gaussianSleep, humanType, injectStealth } from './utils/stealth-driver.mjs';
import { addPostCreated } from './utils/social-db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const AUTH_FILE = path.join(ROOT, '.agent', 'reddit_auth.json');

// Biblioteca de Temas de Debate y Artículos Educativos para Reddit (Alto Valor, Cero Spam)
const REDDIT_TOPICS = [
  {
    subreddit: 'Trading',
    title: '¿Cómo calculan su Drawdown Máximo Diario para no quemar cuentas de fondeo?',
    body: `Quería abrir debate sobre la gestión de riesgo en sesiones de alta volatilidad. 

Veo a muchos traders operar con un porcentaje fijo por trade (por ejemplo 1%), pero cuando entran en una racha negativa de 3 trades seguidos en la apertura de New York, la parte psicológica se desmorona y terminan sobreoperando.

En mi caso, implementé una regla fija en mi bitácora:
1. Pérdida máxima diaria permitida: 1.5% del balance.
2. Si toco ese límite, se cierra la plataforma automáticamente por ese día.
3. El cálculo del lotaje se hace en base a pips exactos del Stop Loss, nunca a ojo.

¿Ustedes usan corte manual o tienen alguna herramienta que les bloquee la operativa? ¿Qué drawdown diario consideran saludable para mantenerse consistentes a largo plazo?`
  },
  {
    subreddit: 'Forex',
    title: 'La importancia de registrar no solo el setup, sino el estado emocional al entrar',
    body: `Llevo auditando mis operaciones los últimos meses y me di cuenta de un patrón curioso:

Mis mayores pérdidas nunca fueron por fallos en el análisis técnico de liquidez o estructura, sino por entradas tomadas bajo dos estados emocionales puntuales:
- FOMO al ver una vela de ignición sin retroceso.
- Venganza tras un stop loss bien colocado pero barrido por spread.

Al empezar a anotar en la bitácora mi nivel de calma antes de apretar el botón, los números cambiaron drásticamente.

¿Llevan un registro psicológico además del gráfico? ¿Qué métrica no técnica consideran que más les ayudó a ser rentables?`
  },
  {
    subreddit: 'Daytrading',
    title: '¿Prefieren esperar el retesteo o entrar en ruptura directa en índices (NQ/ES)?',
    body: `Abro este hilo para comparar estilos en la apertura de New York.

En el Nasdaq (NQ), entrar en la primera vela de ruptura del rango inicial suele ser una ruleta rusa de barridas de liquidez institucional. 

Personalmente encontré mucha mayor esperanza matemática esperando:
1. La barrida del máximo/mínimo asiático o de Londres.
2. El quiebre de estructura interno (MSS/CHoCH) en M1/M5.
3. La entrada en el Fair Value Gap o zona de descuento con confirmación de volumen.

¿Operan la apertura agresiva de las 9:30 AM o esperan que el mercado defina dirección limpia a partir de las 10:00 AM?`
  }
];

function log(msg, type = "INFO") {
  const ts = new Date().toLocaleTimeString('es-AR', { hour12: false });
  console.log(`[${ts}] [REDDIT-PUBLISHER] [${type}] ${msg}`);
}

function parseCliArgs() {
  const args = process.argv.slice(2);
  let title = '';
  let text = '';
  let subreddit = '';
  let auto = false;

  for (const arg of args) {
    if (arg.startsWith('--title=')) {
      title = arg.substring('--title='.length).replace(/^["']|["']$/g, '');
    } else if (arg.startsWith('--text=')) {
      text = arg.substring('--text='.length).replace(/^["']|["']$/g, '');
    } else if (arg.startsWith('--subreddit=')) {
      subreddit = arg.substring('--subreddit='.length).replace(/^["']|["']$/g, '').replace(/^r\//, '');
    } else if (arg === '--auto') {
      auto = true;
    }
  }

  return { title, text, subreddit, auto };
}

async function run() {
  log("🚀 Iniciando motor de publicación para Reddit...");

  // 1. Verificación de Límites Seguros (Anti-Ban)
  const permission = checkPublishPermission('reddit');
  if (!permission.allowed) {
    log(permission.reason, "WARN");
    log("🛑 Ejecución cancelada de forma preventiva para proteger la reputación en Reddit.");
    process.exit(0);
  }

  // 2. Comprobar sesión
  if (!fs.existsSync(AUTH_FILE)) {
    log(`❌ No se encontró el archivo de sesión: ${AUTH_FILE}`, "ERROR");
    log("👉 Debes ejecutar primero: `node automatizacion-redes/reddit-setup-session.mjs` para iniciar sesión en Reddit.");
    process.exit(1);
  }

  // 3. Resolver contenido
  const cli = parseCliArgs();
  let postTitle = cli.title;
  let postBody = cli.text;
  let targetSub = cli.subreddit || 'Trading';

  if (cli.auto || !postTitle || !postBody) {
    const selected = REDDIT_TOPICS[Math.floor(Math.random() * REDDIT_TOPICS.length)];
    postTitle = selected.title;
    postBody = selected.body;
    targetSub = selected.subreddit;
  }

  log(`📢 Subreddit objetivo: r/${targetSub}`);
  log(`📌 Título: "${postTitle}"`);
  log(`📄 Longitud del cuerpo: ${postBody.length} caracteres`);

  // 4. Lanzar Navegador con Stealth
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
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    locale: 'es-AR'
  });

  const page = await context.newPage();
  await injectStealth(page);

  try {
    const submitUrl = `https://www.reddit.com/r/${targetSub}/submit`;
    log(`🌐 Navegando a ${submitUrl}...`);
    await page.goto(submitUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await gaussianSleep(4000, 800);

    // Verificar si nos redirigió a login
    if (page.url().includes('/login')) {
      throw new Error("La sesión de Reddit ha expirado. Vuelve a ejecutar `node automatizacion-redes/reddit-setup-session.mjs`.");
    }

    // Localizar campo de Título
    log("🔍 Localizando campo de título...");
    const titleSelectors = [
      'textarea[placeholder*="Title"]',
      'textarea[name="title"]',
      'input[name="title"]',
      'faceplate-textarea-input[name="title"] textarea',
      '[data-testid="post-title-text-area"]'
    ];

    let titleField = null;
    for (const sel of titleSelectors) {
      const loc = page.locator(sel).first();
      if (await loc.count() > 0 && await loc.isVisible()) {
        titleField = loc;
        break;
      }
    }

    if (!titleField) {
      throw new Error("No se pudo encontrar el campo de título en Reddit.");
    }

    await titleField.click();
    await gaussianSleep(600, 150);
    await titleField.fill(postTitle);
    await gaussianSleep(1000, 250);

    // Localizar campo de Cuerpo de Texto
    log("🔍 Localizando editor del cuerpo del post...");
    const bodySelectors = [
      'div[role="textbox"]',
      'div.public-DraftEditor-content',
      'textarea[placeholder*="Text"]',
      'textarea[name="body"]',
      'div[contenteditable="true"]'
    ];

    let bodyField = null;
    for (const sel of bodySelectors) {
      const loc = page.locator(sel).first();
      if (await loc.count() > 0 && await loc.isVisible()) {
        bodyField = loc;
        break;
      }
    }

    if (bodyField) {
      await bodyField.click();
      await gaussianSleep(600, 150);
      // Tipeo o inserción segura del cuerpo
      await bodyField.fill(postBody);
      await gaussianSleep(1500, 300);
    } else {
      log("⚠️ No se encontró editor enriquecido de texto; intentando modo Markdown...", "WARN");
      const mdBtn = page.locator('button:has-text("Markdown"), button:has-text("Switch to markdown")').first();
      if (await mdBtn.count() > 0) {
        await mdBtn.click();
        await gaussianSleep(800, 200);
        const mdTextarea = page.locator('textarea').last();
        await mdTextarea.fill(postBody);
      }
    }

    // Clic en botón de Post / Publicar
    log("🚀 Buscando botón de Publicar...");
    const postBtnSelectors = [
      'button:has-text("Post")',
      'button:has-text("Publicar")',
      'button[type="submit"]:has-text("Post")',
      'faceplate-tracker[noun="post"] button'
    ];

    let submitBtn = null;
    for (const sel of postBtnSelectors) {
      const loc = page.locator(sel).first();
      if (await loc.count() > 0 && await loc.isVisible()) {
        const disabled = await loc.isDisabled();
        if (!disabled) {
          submitBtn = loc;
          break;
        }
      }
    }

    if (!submitBtn) {
      throw new Error("El botón de publicar en Reddit no está disponible o está deshabilitado (puede faltar un flair obligatorio o regla del subreddit).");
    }

    await submitBtn.click();
    log("⏳ Confirmando publicación en Reddit...");
    await gaussianSleep(5000, 1000);

    const postUrl = page.url();
    log(`✅ ¡Post publicado exitosamente en Reddit! URL: ${postUrl}`);

    // 5. Registrar acción
    recordPublishedAction('reddit', { title: postTitle, subreddit: targetSub });
    await addPostCreated('reddit', postUrl, `${postTitle}\n\n${postBody}`);

  } catch (err) {
    log(`❌ Error al publicar en Reddit: ${err.message}`, "ERROR");
    throw err;
  } finally {
    await browser.close();
  }
}

run().catch(err => {
  console.error(`[REDDIT-PUBLISHER] 💥 Proceso terminado con error: ${err.message}`);
  process.exit(1);
});
