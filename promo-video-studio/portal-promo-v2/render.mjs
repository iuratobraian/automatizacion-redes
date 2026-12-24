import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const BASE = path.join(ROOT, 'promo-video-studio', 'portal-promo-v2');
const CAPTURES_DIR = path.join(BASE, 'captures');
const ASSETS_DIR = path.join(ROOT, 'karen-agency-vercel', 'public', 'agency-assets');
const AUDIO_WAV = path.join(BASE, 'audio', 'promo_master.wav');
const OUT_DIR = path.join(ROOT, 'promo-video-studio', 'output');
const PREVIEW_DIR = path.join(BASE, 'previews');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const timeline = JSON.parse(fs.readFileSync(path.join(BASE, 'timeline.json'), 'utf8'));
const FPS = 30;
const DURATION = timeline.totalDuration;
const TOTAL_FRAMES = Math.ceil(FPS * DURATION);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = null;
      if (urlPath === '/' || urlPath === '/stage.html') filePath = path.join(BASE, 'stage.html');
      else if (urlPath.startsWith('/captures/')) filePath = path.join(CAPTURES_DIR, urlPath.replace('/captures/', ''));
      else if (urlPath.startsWith('/assets/')) filePath = path.join(ASSETS_DIR, urlPath.replace('/assets/', ''));
      if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function renderFormat(browser, baseUrl, fmtName, width, height, outName) {
  const outMp4 = path.join(OUT_DIR, outName);
  console.log(`\n🎬 Rendering ${fmtName} (${width}x${height}, ${TOTAL_FRAMES} frames, ${DURATION.toFixed(2)}s @ ${FPS}fps)...`);

  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);

  await page.goto(`${baseUrl}/stage.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  await page.evaluate(({ f, tl }) => window.initStage(f, tl), { f: fmtName, tl: timeline });
  await page.evaluate(async () => {
    try { await document.fonts.ready; } catch {}
    const imgs = Array.from(document.querySelectorAll('img')).filter(i => i.src);
    await Promise.all(imgs.map(i => i.decode().catch(() => {})));
  });
  await page.waitForTimeout(250);

  const ff = spawn('ffmpeg', [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', String(FPS),
    '-i', 'pipe:0',
    '-i', AUDIO_WAV,
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '18',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-shortest',
    '-movflags', '+faststart',
    outMp4
  ], { stdio: ['pipe', 'ignore', 'pipe'] });

  let ffErr = '';
  ff.stderr.on('data', d => { ffErr += d.toString(); });
  ff.stdin.on('error', () => {});

  // Save representative preview PNGs for visual QA
  const scMap = Object.fromEntries(timeline.scenes.map(s => [s.id, s]));
  const previewTargets = new Map([
    [Math.round((scMap.hook.start + 1.8) * FPS), 'hook'],
    [Math.round((scMap.portal.start + 1.6) * FPS), 'portal'],
    [Math.round((scMap.panel.start + 2.2) * FPS), 'panel'],
    [Math.round((scMap.automation.start + 1.3) * FPS), 'auto_cal'],
    [Math.round((scMap.automation.start + 4.4) * FPS), 'auto_dms'],
    [Math.round((scMap.ecosystem.start + 1.5) * FPS), 'eco_tienda'],
    [Math.round((scMap.cta.start + 1.5) * FPS), 'cta_invest'],
    [Math.round((DURATION - 1.0) * FPS), 'cta_outro']
  ]);

  const t0 = Date.now();
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    await page.evaluate((t) => window.renderAt(t), f / FPS);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    const buf = Buffer.from(data, 'base64');
    if (previewTargets.has(f)) {
      fs.writeFileSync(path.join(PREVIEW_DIR, `${fmtName}_${previewTargets.get(f)}.jpg`), buf);
    }
    if (!ff.stdin.write(buf)) {
      await new Promise(res => ff.stdin.once('drain', res));
    }
    if (f > 0 && f % 150 === 0) {
      const pct = ((f / TOTAL_FRAMES) * 100).toFixed(0);
      console.log(`   [${fmtName}] ${f}/${TOTAL_FRAMES} (${pct}%) — ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
  }
  ff.stdin.end();
  const code = await new Promise(res => ff.on('close', res));
  await context.close();
  if (code !== 0) {
    throw new Error(`ffmpeg failed (${code}): ${ffErr.slice(-500)}`);
  }
  const sz = (fs.statSync(outMp4).size / 1024 / 1024).toFixed(2);
  console.log(`✅ Rendered ${outName} (${sz} MB in ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

const { server, port } = await startServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true });
try {
  await renderFormat(browser, baseUrl, '9x16', 1080, 1920, 'karen-studio-portal-promo-reels-9x16.mp4');
  await renderFormat(browser, baseUrl, '16x9', 1920, 1080, 'karen-studio-portal-promo-youtube-16x9.mp4');
} finally {
  await browser.close();
  server.close();
}
console.log('🏁 Both Reels (9:16) and YouTube (16:9) promo videos finished!');
