import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const STUDIO_DIR = path.join(ROOT, 'promo-video-studio');
const ASSETS_DIR = path.join(ROOT, 'karen-agency-vercel', 'public', 'agency-assets');
const CAPTURES_DIR = path.join(STUDIO_DIR, 'captures');
const AUDIO_15S = path.join(STUDIO_DIR, 'audio', 'karen_short_15s_master.wav');
const AUDIO_22S = path.join(STUDIO_DIR, 'audio', 'karen_ks_master_22s.wav');
const AUDIO_LOGO = path.join(STUDIO_DIR, 'audio', 'ks_logo_cierre_5s.wav');

const OUT_DIR = path.join(STUDIO_DIR, 'output');
const LOGO_OUT_DIR = path.join(OUT_DIR, 'logo-cierre');
const PREVIEW_DIR = path.join(STUDIO_DIR, 'previews');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(LOGO_OUT_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const FPS = 30;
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
      if (urlPath === '/ks-marketing-stage.html' || urlPath === '/logo-cierre-stage.html') {
        filePath = path.join(STUDIO_DIR, urlPath.slice(1));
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
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', d => { err += d.toString(); });
    ff.on('close', code => code === 0 ? resolve() : reject(new Error(err.slice(-900))));
  });
}

async function renderAdSpot(browser, baseUrl, spot) {
  const { key, duration, audioPath, width, height, formatName } = spot;
  const totalFrames = Math.round(FPS * duration);
  const outMp4 = path.join(OUT_DIR, `${key}-${formatName}.mp4`);
  console.log(`\n🎬 [${key} · ${formatName}] ${width}x${height} · ${duration}s (${totalFrames} frames)...`);

  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);

  await page.goto(`${baseUrl}/ks-marketing-stage.html`, { waitUntil: 'networkidle' });
  await page.evaluate(({ s, f }) => window.initStage(s, f), { s: key, f: formatName });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const imgs = Array.from(document.querySelectorAll('img')).filter(i => i.src);
    await Promise.all(imgs.map(i => i.decode().catch(() => {})));
  });
  await page.waitForTimeout(150);

  const ff = spawn('ffmpeg', [
    '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(FPS), '-i', 'pipe:0',
    '-i', audioPath,
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-shortest', '-movflags', '+faststart', outMp4
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff.stderr.on('data', d => { ffErr += d.toString(); });
  ff.stdin.on('error', () => {});

  const previewSet = key === 'ks-agencia-completa'
    ? new Set([Math.round(1.2 * FPS), Math.round(6.3 * FPS), Math.round(11.0 * FPS), Math.round(15.2 * FPS), Math.round(20.6 * FPS)])
    : new Set([Math.round(1.2 * FPS), Math.round(6.9 * FPS), Math.round(14.1 * FPS)]);

  const t0 = Date.now();
  for (let f = 0; f < totalFrames; f++) {
    const t = f / FPS;
    await page.evaluate((time) => window.renderAt(time), t);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true });
    const buf = Buffer.from(data, 'base64');
    if (previewSet.has(f) && formatName === '9x16') {
      fs.writeFileSync(path.join(PREVIEW_DIR, `ks_${key}_${t.toFixed(1)}s.jpg`), buf);
    }
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if ((f + 1) % 200 === 0 || f === totalFrames - 1) {
      console.log(`   [${key} · ${formatName}] ${Math.round(((f + 1) / totalFrames) * 100)}% (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    }
  }
  ff.stdin.end();
  const code = await new Promise(r => ff.on('close', r));
  await context.close();
  if (code !== 0) throw new Error(`FFmpeg error (${key} ${formatName}): ${ffErr.slice(-800)}`);
  console.log(`✅ Saved ${outMp4} (${(fs.statSync(outMp4).size / 1024 / 1024).toFixed(2)} MB)`);
}

async function renderLogoOutroFormat(browser, baseUrl, fmt) {
  const duration = 5.0;
  const totalFrames = Math.round(FPS * duration); // 150 frames
  const { name: formatName, width, height } = fmt;

  // 1. Dark Background MP4
  {
    const outMp4 = path.join(LOGO_OUT_DIR, `ks-logo-cierre-dark-${formatName}.mp4`);
    console.log(`\n✨ [Logo Cierre Dark · ${formatName}] ${width}x${height} (${totalFrames} frames)...`);
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.goto(`${baseUrl}/logo-cierre-stage.html`, { waitUntil: 'networkidle' });
    await page.evaluate((f) => window.initLogoOutro(f, false), formatName);
    await page.evaluate(async () => { await document.fonts.ready; });

    const ff = spawn('ffmpeg', [
      '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(FPS), '-i', 'pipe:0',
      '-i', AUDIO_LOGO,
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
      '-shortest', '-movflags', '+faststart', outMp4
    ], { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffErr = '';
    ff.stderr.on('data', d => { ffErr += d.toString(); });
    ff.stdin.on('error', () => {});

    for (let f = 0; f < totalFrames; f++) {
      await page.evaluate((time) => window.renderAt(time), f / FPS);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94, fromSurface: true });
      const buf = Buffer.from(data, 'base64');
      if (f === Math.round(2.5 * FPS)) {
        fs.writeFileSync(path.join(PREVIEW_DIR, `logo_cierre_dark_${formatName}.jpg`), buf);
      }
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    const code = await new Promise(r => ff.on('close', r));
    await context.close();
    if (code !== 0) throw new Error(`FFmpeg logo dark failed: ${ffErr.slice(-800)}`);
    console.log(`✅ Saved ${outMp4}`);
  }

  // 2. Transparent Alpha PNG sequence -> ProRes 4444 MOV + VP9 Alpha WebM
  {
    const outMov = path.join(LOGO_OUT_DIR, `ks-logo-cierre-transparente-${formatName}.mov`);
    const outWebm = path.join(LOGO_OUT_DIR, `ks-logo-cierre-transparente-${formatName}.webm`);
    console.log(`\n🪟 [Logo Cierre Alpha · ${formatName}] Capturing RGBA frames -> ProRes 4444 .mov & VP9 .webm...`);
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.goto(`${baseUrl}/logo-cierre-stage.html`, { waitUntil: 'networkidle' });
    await page.evaluate((f) => window.initLogoOutro(f, true), formatName);
    await page.evaluate(async () => { await document.fonts.ready; });
    await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });

    const ffMov = spawn('ffmpeg', [
      '-y', '-f', 'image2pipe', '-vcodec', 'png', '-framerate', String(FPS), '-i', 'pipe:0',
      '-i', AUDIO_LOGO,
      '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le',
      '-c:a', 'pcm_s16le', '-ar', '48000',
      '-shortest', outMov
    ], { stdio: ['pipe', 'ignore', 'pipe'] });
    let movErr = '';
    ffMov.stderr.on('data', d => { movErr += d.toString(); });
    ffMov.stdin.on('error', () => {});

    for (let f = 0; f < totalFrames; f++) {
      await page.evaluate((time) => window.renderAt(time), f / FPS);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', omitBackground: true, fromSurface: true });
      const buf = Buffer.from(data, 'base64');
      if (f === Math.round(2.5 * FPS)) {
        fs.writeFileSync(path.join(PREVIEW_DIR, `logo_cierre_alpha_${formatName}.png`), buf);
      }
      if (!ffMov.stdin.write(buf)) await new Promise(r => ffMov.stdin.once('drain', r));
    }
    ffMov.stdin.end();
    const code = await new Promise(r => ffMov.on('close', r));
    await context.close();
    if (code !== 0) throw new Error(`FFmpeg ProRes alpha failed: ${movErr.slice(-800)}`);
    console.log(`✅ Saved ${outMov} (${(fs.statSync(outMov).size / 1024 / 1024).toFixed(2)} MB)`);

    // Transcode ProRes 4444 RGBA -> VP9 WebM with alpha (super fast single pass)
    await runFfmpeg([
      '-y', '-i', outMov,
      '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '22', '-b:v', '0', '-auto-alt-ref', '0',
      '-c:a', 'libopus', '-b:a', '160k',
      outWebm
    ]);
    console.log(`✅ Saved ${outWebm} (${(fs.statSync(outWebm).size / 1024 / 1024).toFixed(2)} MB)`);
  }
}

const { server, port } = await startStageServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true });

try {
  // Copy standalone WAV SFX to logo-cierre output folder
  fs.copyFileSync(AUDIO_LOGO, path.join(LOGO_OUT_DIR, 'ks-logo-cierre-sfx.wav'));

  const formats = [
    { name: '9x16', width: 1080, height: 1920 },
    { name: '16x9', width: 1920, height: 1080 }
  ];

  // Render Standalone Closing Logo Pack first (fast & crucial deliverable)
  for (const fmt of formats) {
    await renderLogoOutroFormat(browser, baseUrl, fmt);
  }

  // Render all 4 Agencia KS Marketing Problem->Solution ads in both 9:16 and 16:9
  const adSpecs = [
    { key: 'ks-agencia-completa', duration: 22.0, audioPath: AUDIO_22S },
    { key: 'ks-ventas-247', duration: 15.0, audioPath: AUDIO_15S },
    { key: 'ks-redes-ads', duration: 15.0, audioPath: AUDIO_15S },
    { key: 'ks-sistemas-tiempo', duration: 15.0, audioPath: AUDIO_15S }
  ];

  for (const spec of adSpecs) {
    for (const fmt of formats) {
      await renderAdSpot(browser, baseUrl, {
        ...spec,
        formatName: fmt.name,
        width: fmt.width,
        height: fmt.height
      });
    }
  }
} finally {
  await browser.close();
  server.close();
}

console.log('\n🎉 All Agencia KS Marketing ads + standalone Logo Cierre pack rendered!');
