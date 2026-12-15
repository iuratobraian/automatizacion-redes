import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const STUDIO_DIR = path.join(ROOT, 'promo-video-studio');
const ASSETS_DIR = path.join(ROOT, 'karen-agency-vercel', 'public', 'agency-assets');
const CAPTURES_DIR = path.join(STUDIO_DIR, 'captures');
const AUDIO_WAV = path.join(STUDIO_DIR, 'audio', 'karen_short_15s_master.wav');
const OUT_DIR = path.join(STUDIO_DIR, 'output');
const PREVIEW_DIR = path.join(STUDIO_DIR, 'previews');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const FPS = 30;
const DURATION = 15.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION); // 450 frames

const SPOTS = [
  'spot1-dms-redes',
  'spot2-tienda-247',
  'spot3-ecosistema-vida'
];

const FORMATS = [
  { name: '9x16', width: 1080, height: 1920 },
  { name: '16x9', width: 1920, height: 1080 }
];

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

function startStageServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = null;
      if (urlPath === '/' || urlPath === '/short-stage.html') {
        filePath = path.join(STUDIO_DIR, 'short-stage.html');
      } else if (urlPath.startsWith('/captures/')) {
        filePath = path.join(CAPTURES_DIR, urlPath.replace('/captures/', ''));
      } else if (urlPath.startsWith('/assets/')) {
        filePath = path.join(ASSETS_DIR, urlPath.replace('/assets/', ''));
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

async function renderSpot(browser, baseUrl, spotKey, fmt) {
  const outMp4 = path.join(OUT_DIR, `karen-${spotKey}-${fmt.name}.mp4`);
  console.log(`\n🎬 Rendering ${spotKey} [${fmt.name} ${fmt.width}x${fmt.height}] (${TOTAL_FRAMES} frames)...`);

  const context = await browser.newContext({
    viewport: { width: fmt.width, height: fmt.height },
    deviceScaleFactor: 1
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);

  await page.goto(`${baseUrl}/short-stage.html`, { waitUntil: 'networkidle' });
  await page.evaluate(({ s, f }) => window.initShortStage(s, f), { s: spotKey, f: fmt.name });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const imgs = Array.from(document.querySelectorAll('img')).filter(i => i.src);
    await Promise.all(imgs.map(i => i.decode().catch(() => {})));
  });
  await page.waitForTimeout(200);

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
    Math.round(1.2 * FPS),   // Hook
    Math.round(4.1 * FPS),   // Pain Stack
    Math.round(7.0 * FPS),   // Solution A
    Math.round(9.2 * FPS),   // Solution B
    Math.round(11.6 * FPS),  // Time Back Freedom
    Math.round(14.0 * FPS)   // Delicate Loading Logo
  ]);

  const t0 = Date.now();
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const timeSec = f / FPS;
    await page.evaluate((t) => window.renderAt(t), timeSec);

    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 92,
      fromSurface: true
    });
    const buf = Buffer.from(data, 'base64');

    if (previewFrames.has(f) && fmt.name === '9x16') {
      fs.writeFileSync(path.join(PREVIEW_DIR, `short_${spotKey}_${fmt.name}_${timeSec.toFixed(1)}s.jpg`), buf);
    }

    if (!ff.stdin.write(buf)) {
      await new Promise(r => ff.stdin.once('drain', r));
    }

    if ((f + 1) % 150 === 0 || f === TOTAL_FRAMES - 1) {
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      const pct = Math.round(((f + 1) / TOTAL_FRAMES) * 100);
      console.log(`   [${spotKey} · ${fmt.name}] ${pct}% (${f + 1}/${TOTAL_FRAMES}) · ${elapsed}s`);
    }
  }

  ff.stdin.end();
  const exitCode = await new Promise(resolve => ff.on('close', resolve));
  await context.close();

  if (exitCode !== 0) {
    throw new Error(`FFmpeg failed for ${spotKey} ${fmt.name} (code ${exitCode}):\n${ffErr.slice(-800)}`);
  }
  const sizeMb = (fs.statSync(outMp4).size / 1024 / 1024).toFixed(2);
  console.log(`✅ Done: ${outMp4} (${sizeMb} MB)`);
}

if (!fs.existsSync(AUDIO_WAV)) {
  throw new Error(`Missing short audio master: ${AUDIO_WAV}`);
}

const { server, port } = await startStageServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true });

try {
  for (const spot of SPOTS) {
    for (const fmt of FORMATS) {
      await renderSpot(browser, baseUrl, spot, fmt);
    }
  }
} finally {
  await browser.close();
  server.close();
}

console.log('\n🎉 All 6 Problem->Solution 15s videos rendered successfully!');
