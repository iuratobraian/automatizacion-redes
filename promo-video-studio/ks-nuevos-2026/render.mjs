import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const BASE = path.join(ROOT, 'promo-video-studio', 'ks-nuevos-2026');
const ASSETS_DIR = path.join(ROOT, 'karen-agency-vercel', 'public', 'agency-assets');
const CAPTURES_DIR = path.join(BASE, 'captures');
const OUT_DIR = path.join(ROOT, 'promo-video-studio', 'output', 'ks-marketing-nuevos');
const PREVIEW_DIR = path.join(BASE, 'previews');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

// Copy standalone logo-cierre pack cleanly inside ks-marketing-nuevos/logo-cierre too
const LOGO_SRC = path.join(ROOT, 'promo-video-studio', 'output', 'logo-cierre');
const LOGO_DST = path.join(OUT_DIR, 'logo-cierre');
if (fs.existsSync(LOGO_SRC)) {
  fs.mkdirSync(LOGO_DST, { recursive: true });
  for (const f of fs.readdirSync(LOGO_SRC)) {
    fs.copyFileSync(path.join(LOGO_SRC, f), path.join(LOGO_DST, f));
  }
}

const FPS = 30;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml'
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let fp = null;
  if (urlPath === '/' || urlPath === '/stage.html') fp = path.join(BASE, 'stage.html');
  else if (urlPath.startsWith('/captures/')) fp = path.join(CAPTURES_DIR, urlPath.slice('/captures/'.length));
  else if (urlPath.startsWith('/assets/')) fp = path.join(ASSETS_DIR, urlPath.slice('/assets/'.length));
  if (fp && fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream' });
    return fs.createReadStream(fp).pipe(res);
  }
  res.writeHead(404); res.end('Not found');
});

await new Promise(r => server.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });

const JOBS = [
  { key: 'ks-marketing-todo-en-uno', dur: 24.0, audio: path.join(BASE, 'audio', 'ks_nuevo_24s.wav') },
  { key: 'ks-marketing-piloto-automatico', dur: 16.0, audio: path.join(BASE, 'audio', 'ks_nuevo_16s.wav') }
];
const FORMATS = [
  { name: '9x16', w: 1080, h: 1920 },
  { name: '16x9', w: 1920, h: 1080 }
];

try {
  for (const job of JOBS) {
    for (const fmt of FORMATS) {
      const totalFrames = Math.round(FPS * job.dur);
      const outMp4 = path.join(OUT_DIR, `${job.key}-${fmt.name}.mp4`);
      console.log(`\n🎬 Rendering ${job.key} [${fmt.name}] (${totalFrames} frames)...`);

      const ctx = await browser.newContext({ viewport: { width: fmt.w, height: fmt.h }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await page.goto(`${baseUrl}/stage.html`, { waitUntil: 'networkidle' });
      await page.evaluate(({ k, f }) => window.initFreshStage(k, f), { k: job.key, f: fmt.name });
      await page.evaluate(async () => { await document.fonts.ready; });
      await page.waitForTimeout(150);

      const ff = spawn('ffmpeg', [
        '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(FPS), '-i', 'pipe:0',
        '-i', job.audio,
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
        '-shortest', '-movflags', '+faststart', outMp4
      ], { stdio: ['pipe', 'ignore', 'pipe'] });
      let err = '';
      ff.stderr.on('data', d => { err += d.toString(); });
      ff.stdin.on('error', () => {});

      const prevTimes = new Set([Math.round(2.8 * FPS), Math.round(5.0 * FPS), Math.round(10.0 * FPS), Math.round((job.dur - 2.0) * FPS)]);
      const t0 = Date.now();
      for (let f = 0; f < totalFrames; f++) {
        const t = f / FPS;
        await page.evaluate((time) => window.renderAt(time), t);
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true });
        const buf = Buffer.from(data, 'base64');
        if (prevTimes.has(f) && fmt.name === '9x16') {
          fs.writeFileSync(path.join(PREVIEW_DIR, `${job.key}_${t.toFixed(1)}s.jpg`), buf);
        }
        if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
        if ((f + 1) % 240 === 0 || f === totalFrames - 1) {
          console.log(`   [${job.key} · ${fmt.name}] ${Math.round(((f + 1) / totalFrames) * 100)}% (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
        }
      }
      ff.stdin.end();
      const code = await new Promise(r => ff.on('close', r));
      await ctx.close();
      if (code !== 0) throw new Error(`FFmpeg failed: ${err.slice(-800)}`);
      console.log(`✅ Done: ${outMp4} (${(fs.statSync(outMp4).size / 1024 / 1024).toFixed(2)} MB)`);
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log('\n🎉 All brand-new Agencia KS Marketing 2026 spots rendered cleanly into:', OUT_DIR);
