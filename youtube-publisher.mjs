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

export async function publishToYouTube(videoPathIn, titleIn, descriptionIn, accountIn = 'tradeshare') {
  const absPath = path.resolve(videoPathIn);
  if (!fs.existsSync(absPath)) {
    throw new Error(`❌ Archivo de video no encontrado: ${absPath}`);
  }

  const sessionPath = path.join(ROOT, '.agent', `youtube_auth_${accountIn}.json`);
  const fallbackSessionPath = path.join(ROOT, '.agent', 'youtube_auth.json');
  const activeSessionPath = fs.existsSync(sessionPath) ? sessionPath : fallbackSessionPath;

  console.log(`🔴 [YouTube Shorts Publisher] Iniciando subida de video...`);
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
    console.log('🤖 Navegando a YouTube Studio...');
    await page.goto('https://studio.youtube.com/', { waitUntil: 'domcontentloaded', timeout: 40000 });
    await page.waitForTimeout(5000);

    const currentUrl = page.url();
    if (currentUrl.includes('accounts.google.com') || currentUrl.includes('/signin')) {
      console.warn('⚠️ [YouTube] Se requiere iniciar sesión en Google / YouTube Studio. Guarda la sesión en .agent/youtube_auth.json');
      throw new Error('YouTube requiere autenticación activa.');
    }

    console.log('➕ Abriendo modal de subida de video...');
    const createBtn = page.locator('#create-icon, [aria-label*="Crear"], [aria-label*="Create"]').first();
    if (await createBtn.count() > 0) {
      await createBtn.click();
      await page.waitForTimeout(1000);
      const uploadItem = page.locator('tp-yt-paper-item:has-text("Subir"), tp-yt-paper-item:has-text("Upload")').first();
      if (await uploadItem.count() > 0) {
        await uploadItem.click();
      }
    } else {
      const directUploadBtn = page.locator('#upload-icon, [aria-label*="Subir"], [aria-label*="Upload"]').first();
      if (await directUploadBtn.count() > 0) {
        await directUploadBtn.click();
      }
    }

    await page.waitForTimeout(2000);

    console.log('📥 Subiendo archivo a YouTube...');
    const fileInput = page.locator('input[type="file"]').first();
    if (await fileInput.count() === 0) {
      throw new Error('No se encontró input de archivo en YouTube Studio.');
    }
    await fileInput.setInputFiles(absPath);
    await page.waitForTimeout(6000);

    let finalTitle = titleIn || 'TradeShare Trading Insight';
    if (!finalTitle.toLowerCase().includes('#shorts')) {
      finalTitle += ' #Shorts';
    }

    console.log(`✍️ Configurando Título: "${finalTitle}"`);
    const titleBox = page.locator('#title-textarea #textbox, [aria-label*="Título"]').first();
    if (await titleBox.count() > 0) {
      await titleBox.focus();
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Backspace');
      await titleBox.fill(finalTitle);
    }

    if (descriptionIn) {
      console.log('✍️ Configurando Descripción...');
      const descBox = page.locator('#description-textarea #textbox, [aria-label*="Descripción"]').first();
      if (await descBox.count() > 0) {
        await descBox.focus();
        await descBox.fill(descriptionIn);
      }
    }

    console.log('👶 Marcando contenido para adultos / no niños...');
    const notForKids = page.locator('[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"], #not-made-for-kids-button').first();
    if (await notForKids.count() > 0) {
      await notForKids.click();
    }

    await page.waitForTimeout(2000);

    console.log('⏩ Avanzando en el asistente de subida...');
    for (let step = 0; step < 3; step++) {
      const nextBtn = page.locator('#next-button, button:has-text("Siguiente"), button:has-text("Next")').first();
      if (await nextBtn.count() > 0 && await nextBtn.isVisible()) {
        await nextBtn.click();
        await page.waitForTimeout(2000);
      }
    }

    console.log('🌐 Estableciendo visibilidad a Público...');
    const publicRadio = page.locator('#public-radio-button, [name="PUBLIC"]').first();
    if (await publicRadio.count() > 0) {
      await publicRadio.click();
      await page.waitForTimeout(1000);
    }

    console.log('🚀 Publicando YouTube Short...');
    const doneBtn = page.locator('#done-button, button:has-text("Publicar"), button:has-text("Publish"), button:has-text("Guardar")').first();
    if (await doneBtn.count() > 0) {
      await doneBtn.click();
    }

    console.log('⏳ Esperando confirmación final (15s)...');
    await page.waitForTimeout(15000);

    try {
      await context.storageState({ path: activeSessionPath });
      console.log(`💾 Estado de sesión guardado en: ${activeSessionPath}`);
    } catch (e) {}

    console.log('🎉 ¡YouTube Short publicado con éxito!');
    return { success: true };
  } catch (err) {
    console.error(`❌ Error publicando en YouTube:`, err.message);
    throw err;
  } finally {
    await browser.close().catch(() => {});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  let video = '';
  let title = 'Trading Mindset #Shorts';
  let description = 'Llevá tu trading al siguiente nivel con TradeShare 🚀';
  for (const arg of argv) {
    if (arg.startsWith('--video=')) video = arg.split('=')[1];
    if (arg.startsWith('--title=')) title = arg.split('=')[1];
    if (arg.startsWith('--description=')) description = arg.split('=')[1];
  }
  if (!video) {
    console.error('Uso: node youtube-publisher.mjs --video=/ruta/video.mp4 --title="mi titulo" --description="mi desc"');
    process.exit(1);
  }
  publishToYouTube(video, title, description).then(() => process.exit(0)).catch(() => process.exit(1));
}
