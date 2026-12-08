import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const STUDIO_DIR = path.join(ROOT, 'promo-video-studio');
const AGENCY_DIR = path.join(ROOT, 'public', 'agency');
const CAPTURES_DIR = path.join(STUDIO_DIR, 'captures');
const AUDIO_WAV = path.join(STUDIO_DIR, 'audio', 'karen_promo_master.wav');
const OUT_DIR = path.join(STUDIO_DIR, 'output');
const PREVIEW_DIR = path.join(STUDIO_DIR, 'previews');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const FPS = 30;
const DURATION = 40.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION); // 1200 frames

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

function startStageServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = null;
      if (urlPath === '/' || urlPath === '/stage.html') {
        filePath = path.join(STUDIO_DIR, 'stage.html');
      } else if (urlPath.startsWith('/captures/')) {
        filePath = path.join(CAPTURES_DIR, urlPath.replace('/captures/', ''));
      } else if (urlPath.startsWith('/assets/')) {
        filePath = path.join(AGENCY_DIR, urlPath.replace('/assets/', ''));
      }

      if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });

    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function renderFormat(browser, baseUrl, format, width, height) {
  const outMp4 = path.join(OUT_DIR, `karen-studio-promo-${format}.mp4`);
  console.log(`\n🎬 Rendering ${format} (${width}x${height}, ${TOTAL_FRAMES} frames @ ${FPS}fps)...`);

  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);

  await page.goto(`${baseUrl}/stage.html`, { waitUntil: 'networkidle' });
  await page.evaluate((fmt) => window.initStage(fmt), format);
  // Wait for fonts & all images to decode
  await page.evaluate(async () => {
    await document.fonts.ready;
    const imgs = Array.from(document.querySelectorAll('img')).filter(i => i.src);
    await Promise.all(imgs.map(i => i.decode().catch(() => {})));
  });
  await page.waitForTimeout(300);

  // Spawn FFmpeg accepting MJPEG frames on stdin + muxing master stereo WAV audio
  const ffArgs = [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', String(FPS),
    '-i', 'pipe:0',
    '-i', AUDIO_WAV,
    '-c:v', 'libopenh264',
    '-b:v', '8M',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '48000',
    '-shortest',
    '-movflags', '+faststart',
    outMp4
  ];

  const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff.stderr.on('data', d => { ffErr += d.toString(); });
  ff.stdin.on('error', () => {});

  const previewFrames = new Set([
    Math.round(1.8 * FPS),   // Hook
    Math.round(6.9 * FPS),   // Services
    Math.round(17.5 * FPS),  // Client Panel Overview
    Math.round(23.5 * FPS),  // Client Panel Calendar
    Math.round(33.1 * FPS),  // CTA Contactanos
    Math.round(37.2 * FPS)   // Delicate Loading Logo Outro
  ]);

  const t0 = Date.now();
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const timeSec = f / FPS;
    await page.evaluate((t) => window.renderAt(t), timeSec);

    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 94,
      fromSurface: true
    });
    const buf = Buffer.from(data, 'base64');

    if (previewFrames.has(f)) {
      fs.writeFileSync(path.join(PREVIEW_DIR, `preview_${format}_${timeSec.toFixed(1)}s.jpg`), buf);
    }

    if (!ff.stdin.write(buf)) {
      await new Promise(r => ff.stdin.once('drain', r));
    }

    if ((f + 1) % 100 === 0 || f === TOTAL_FRAMES - 1) {
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      const pct = Math.round(((f + 1) / TOTAL_FRAMES) * 100);
      console.log(`   [${format}] ${pct}% (${f + 1}/${TOTAL_FRAMES}) · ${elapsed}s`);
    }
  }

  ff.stdin.end();
  const exitCode = await new Promise(resolve => ff.on('close', resolve));
  await context.close();

  if (exitCode !== 0) {
    throw new Error(`FFmpeg failed for ${format} (code ${exitCode}):\n${ffErr.slice(-800)}`);
  }

  const sizeMb = (fs.statSync(outMp4).size / 1024 / 1024).toFixed(2);
  console.log(`✅ Done ${format}: ${outMp4} (${sizeMb} MB)`);
}

if (!fs.existsSync(AUDIO_WAV)) {
  throw new Error(`Missing master audio file: ${AUDIO_WAV}. Run generate-audio.mjs first.`);
}

const { server, port } = await startStageServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true });

try {
  await renderFormat(browser, baseUrl, '16x9', 1920, 1080);
  await renderFormat(browser, baseUrl, '9x16', 1080, 1920);
} finally {
  await browser.close();
  server.close();
}

console.log('\n🎉 Both promotional videos rendered successfully!');
