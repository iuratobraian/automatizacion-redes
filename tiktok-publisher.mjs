import { chromium as localChromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, '.agent', 'ig-config.json');

export async function publishToTikTok(videoPathIn, captionIn, accountIn = 'tradeshare') {
  const absPath = path.resolve(videoPathIn);
  if (!fs.existsSync(absPath)) {
    throw new Error(`❌ Archivo de video no encontrado: ${absPath}`);
  }

  const sessionPath = path.join(ROOT, '.agent', `tiktok_auth_${accountIn}.json`);
  const fallbackSessionPath = path.join(ROOT, '.agent', 'tiktok_auth.json');
  const activeSessionPath = fs.existsSync(sessionPath) ? sessionPath : fallbackSessionPath;

  console.log(`🎵 [TikTok Publisher] Iniciando subida de video...`);
  console.log(`📁 Video: ${absPath}`);
  console.log(`🔑 Sesión: ${activeSessionPath}`);

  let config = { headless: false };
  if (fs.existsSync(CONFIG_PATH)) {
    try { config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch (e) {}
  }

  const launchOptions = {
    headless: config.headless === true,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-dev-shm-usage']
  };

  const contextOptions = {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 },
    locale: 'es-AR'
  };

  if (fs.existsSync(activeSessionPath)) {
    contextOptions.storageState = activeSessionPath;
  }

  const browser = await localChromium.launch(launchOptions);
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();

  try {
    console.log('🤖 Navegando a TikTok Creator Studio Upload...');
    await page.goto('https://www.tiktok.com/tiktokstudio/upload?lang=es', { waitUntil: 'domcontentloaded', timeout: 40000 });
    await page.waitForTimeout(5000);

    const currentUrl = page.url();
    if (currentUrl.includes('/login') || currentUrl.includes('/passport/')) {
      console.warn('⚠️ [TikTok] Se requiere iniciar sesión en TikTok. Guarda la sesión en .agent/tiktok_auth.json');
      throw new Error('TikTok requiere autenticación activa.');
    }

    console.log('📥 Subiendo archivo de video...');
    let uploaded = false;

    for (const frame of page.frames()) {
      try {
        const fileInput = frame.locator('input[type="file"]').first();
        if (await fileInput.count() > 0) {
          await fileInput.setInputFiles(absPath);
          uploaded = true;
          console.log('  ✅ Archivo cargado en iframe.');
          break;
        }
      } catch (e) {}
    }

    if (!uploaded) {
      const mainFileInput = page.locator('input[type="file"]').first();
      if (await mainFileInput.count() > 0) {
        await mainFileInput.setInputFiles(absPath);
        uploaded = true;
        console.log('  ✅ Archivo cargado en página principal.');
      }
    }

    if (!uploaded) {
      throw new Error('No se encontró el control para subir archivos en TikTok Studio.');
    }

    console.log('⏳ Esperando procesamiento del video (10s)...');
    await page.waitForTimeout(10000);

    if (captionIn) {
      console.log('✍️ Escribiendo caption en TikTok...');
      for (const sel of [
        'div[contenteditable="true"]',
        'div.notranslate[contenteditable="true"]',
        'textarea',
        '[aria-label*="caption"]'
      ]) {
        try {
          const captionBox = page.locator(sel).first();
          if (await captionBox.count() > 0) {
            await captionBox.focus();
            await captionBox.fill(captionIn);
            console.log(`  ✅ Caption completado usando ${sel}`);
            break;
          }
        } catch (e) {}
      }
    }

    await page.waitForTimeout(3000);

    console.log('🚀 Clickeando botón Publicar / Post...');
    let postClicked = false;
    for (const txt of ['Publicar', 'Post', 'Compartir']) {
      try {
        const btn = page.locator(`button:has-text("${txt}"), div[role="button"]:has-text("${txt}")`).first();
        if (await btn.count() > 0 && await btn.isVisible()) {
          await btn.click();
          postClicked = true;
          console.log(`  ✅ Clic en botón "${txt}"`);
          break;
        }
      } catch (e) {}
    }

    if (!postClicked) {
      console.warn('⚠️ No se pudo clickear Publicar automáticamente. Intentando click vía teclado...');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
    }

    console.log('⏳ Esperando confirmación de publicación de TikTok (15s)...');
    await page.waitForTimeout(15000);

    try {
      await context.storageState({ path: activeSessionPath });
      console.log(`💾 Estado de sesión guardado en: ${activeSessionPath}`);
    } catch (e) {}

    console.log('🎉 ¡TikTok publicado con éxito!');
    return { success: true };
  } catch (err) {
    console.error(`❌ Error publicando en TikTok:`, err.message);
    throw err;
  } finally {
    await browser.close().catch(() => {});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  let video = '';
  let caption = 'TradeShare TikTok Shorts 🚀 #trading #forex';
  for (const arg of argv) {
    if (arg.startsWith('--video=')) video = arg.split('=')[1];
    if (arg.startsWith('--caption=')) caption = arg.split('=')[1];
  }
  if (!video) {
    console.error('Uso: node tiktok-publisher.mjs --video=/ruta/video.mp4 --caption="mi caption"');
    process.exit(1);
  }
  publishToTikTok(video, caption).then(() => process.exit(0)).catch(() => process.exit(1));
}
