import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const BASE = path.join(ROOT, 'promo-video-studio', 'portal-promo-v3');
const CLIPS_DIR = path.join(BASE, 'clips');
const ASSETS_DIR = path.join(ROOT, 'karen-agency-vercel', 'public', 'agency-assets');
const AUDIO_WAV = path.join(BASE, 'audio', 'promo_master.wav');
const OUT_DIR = path.join(ROOT, 'promo-video-studio', 'output');
const PREVIEW_DIR = path.join(BASE, 'previews');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const timeline = JSON.parse(fs.readFileSync(path.join(BASE, 'timeline.json'), 'utf8'));
const clipsMeta = JSON.parse(fs.readFileSync(path.join(BASE, 'clips.json'), 'utf8'));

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
      else if (urlPath.startsWith('/clips/')) filePath = path.join(CLIPS_DIR, urlPath.replace('/clips/', ''));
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
  await page.evaluate(({ f, tl, cm }) => window.initStage(f, tl, cm), { f: fmtName, tl: timeline, cm: clipsMeta });
  await page.evaluate(async () => {
    try { await document.fonts.ready; } catch {}
    await window.renderAt(0);
  });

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

  const scMap = Object.fromEntries(timeline.scenes.map(s => [s.id, s]));
  const previewTargets = new Map([
    [Math.round((scMap.hook.start + 1.8) * FPS), 'hook'],
    [Math.round((scMap.portal.start + 2.2) * FPS), 'portal'],
    [Math.round((scMap.panel.start + 2.0) * FPS), 'panel'],
    [Math.round((scMap.automation.start + 2.0) * FPS), 'auto_cal'],
    [Math.round((scMap.automation.start + scMap.automation.totalDuration * 0.72) * FPS), 'auto_dms'],
    [Math.round((scMap.ecosystem.start + scMap.ecosystem.totalDuration * 0.72) * FPS), 'eco_servicios'],
    [Math.round((scMap.cta.speechEnd - 0.14) * FPS), 'cta_click'],
    [Math.round((DURATION - 0.9) * FPS), 'cta_outro']
  ]);

  const t0 = Date.now();
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    await page.evaluate((t) => window.renderAt(t), f / FPS);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 91 });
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
  await renderFormat(browser, baseUrl, '9x16', 1080, 1920, 'karen-studio-promo-web-reels-9x16.mp4');
  await renderFormat(browser, baseUrl, '16x9', 1920, 1080, 'karen-studio-promo-web-youtube-16x9.mp4');
} finally {
  await browser.close();
  server.close();
}
console.log('🏁 Both interactive live-web Reels (9:16) and YouTube (16:9) videos finished!');
