import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const BASE = path.join(ROOT, 'promo-video-studio', 'agencia-promo-v5');
const ASSETS_DIR = path.join(ROOT, 'karen-agency-vercel', 'public', 'agency-assets');
const AUDIO_WAV = path.join(BASE, 'audio', 'promo_master.wav');
const OUT_DIR = path.join(ROOT, 'promo-video-studio', 'output');
const PREVIEW_DIR = path.join(BASE, 'previews');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const timeline = JSON.parse(fs.readFileSync(path.join(BASE, 'timeline.json'), 'utf8'));
const ONLY_PREVIEW = !!process.env.PREVIEW;

const FPS = 30;
const DURATION = timeline.totalDuration;
const TOTAL_FRAMES = Math.ceil(FPS * DURATION);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = null;
      if (urlPath === '/' || urlPath === '/stage.html') filePath = path.join(BASE, 'stage.html');
      else if (urlPath.startsWith('/assets/')) {
        const rel = path.normalize(decodeURIComponent(urlPath.slice('/assets/'.length)));
        if (!rel.startsWith('..')) filePath = path.join(ASSETS_DIR, rel);
      }
      if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
        return;
      }
      res.writeHead(404); res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function renderFormat(browser, baseUrl, fmtName, width, height, outName) {
  const outMp4 = path.join(OUT_DIR, outName);
  console.log(`\n🎬 Rendering v5 ${fmtName} (${width}x${height}, ${TOTAL_FRAMES} frames, ${DURATION.toFixed(2)}s @ ${FPS}fps)...`);

  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);

  await page.goto(`${baseUrl}/stage.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  await page.evaluate(({ f, tl, cm }) => window.initStage(f, tl), { f: fmtName, tl: timeline });
  await page.evaluate(async () => {
    try { await document.fonts.ready; } catch {}
    await window.renderAt(0);
  });

  const previewTargets = new Map();
  for (const sc of timeline.scenes) {
    previewTargets.set(Math.round((sc.start + sc.speechDuration * 0.45) * FPS), `${sc.id}_a`);
    previewTargets.set(Math.round((sc.speechEnd - 0.1) * FPS), `${sc.id}_b`);
  }
  previewTargets.set(TOTAL_FRAMES - 10, 'outro');

  if (ONLY_PREVIEW) {
    for (const [f, name] of previewTargets) {
      await page.evaluate((t) => window.renderAt(t), f / FPS);
      await page.screenshot({ path: path.join(PREVIEW_DIR, `${fmtName}_${name}.jpg`), type: 'jpeg', quality: 80 });
    }
    await context.close();
    console.log(`🖼️ Cuadros de prueba ${fmtName} listos en ${PREVIEW_DIR}`);
    return;
  }

  const ff = spawn('ffmpeg', [
    '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(FPS),
    '-i', 'pipe:0', '-i', AUDIO_WAV,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', '-movflags', '+faststart',
    outMp4
  ], { stdio: ['pipe', 'ignore', 'pipe'] });

  let ffErr = '';
  ff.stderr.on('data', d => { ffErr += d.toString(); });
  ff.stdin.on('error', () => {});

  const t0 = Date.now();
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    await page.evaluate((t) => window.renderAt(t), f / FPS);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 91 });
    const buf = Buffer.from(data, 'base64');
    if (previewTargets.has(f)) {
      fs.writeFileSync(path.join(PREVIEW_DIR, `${fmtName}_${previewTargets.get(f)}.jpg`), buf);
    }
    if (!ff.stdin.write(buf)) await new Promise(res => ff.stdin.once('drain', res));
    if (f > 0 && f % 150 === 0) {
      console.log(`   [v5 ${fmtName}] ${f}/${TOTAL_FRAMES} (${((f / TOTAL_FRAMES) * 100).toFixed(0)}%) — ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
  }
  ff.stdin.end();
  const code = await new Promise(res => ff.on('close', res));
  await context.close();
  if (code !== 0) throw new Error(`ffmpeg failed (${code}): ${ffErr.slice(-500)}`);
  console.log(`✅ Rendered ${outName} (${(fs.statSync(outMp4).size / 1024 / 1024).toFixed(2)} MB in ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

const { server, port } = await startServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true });
try {
  await renderFormat(browser, baseUrl, '9x16', 1080, 1920, 'karen-studio-agencia-reels-9x16.mp4');
  await renderFormat(browser, baseUrl, '16x9', 1920, 1080, 'karen-studio-agencia-youtube-16x9.mp4');
} finally {
  await browser.close();
  server.close();
}
console.log('🏁 v5 Reels (9:16) and YouTube (16:9) finished!');
