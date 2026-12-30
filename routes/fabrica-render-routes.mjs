// Fábrica de Reels: render HyperFrames/ffmpeg, voz y páginas del portal
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { spawn } from 'child_process';
import { geminiCoolingDown, generateVoiceWithFallback } from '../free-tts.mjs';
import { buildHyperframesHtml, resolveTheme, HYPERFRAMES_THEMES } from '../fabrica de reels/hyperframes-builder.mjs';
import { buildSceneReelHtml } from '../fabrica de reels/hyperframes-scenes.mjs';
import { DATA_DIR } from '../agency-manager.mjs';
import { PersistentJobQueue } from '../persistent-job-queue.mjs';
import { ensureInstagramMp4 } from '../video-compat.mjs';
import { mountMotionAutoRoutes } from './motion-auto-routes.mjs';

export function mountFabricaRenderRoutes(app, deps) {
  const {
    fabricaReelsDir, __dirname, agencyPublicDir
  } = deps;
  let ffmpegPath = '';
  let renderSceneReel = null; // render de escenas a MP4, para quien lo necesite fuera de la Fábrica (regalo de prospectos)
  if (fs.existsSync(fabricaReelsDir)) {
    app.use('/fabrica-de-reels', express.static(fabricaReelsDir));
    const hfDir = path.join(fabricaReelsDir, 'hyperframes-projects');
    const hfPreviewDir = path.join(hfDir, 'preview');
    const hfRendersDir = path.join(hfDir, 'renders');
    const activeRenderJobs = new Set();
    const MAX_CONCURRENT_RENDERS = Math.max(1, Math.min(5, Number(process.env.MAX_CONCURRENT_RENDERS) || 2));
    let renderQueue;
    app.use('/hyperframes-projects', express.static(hfDir));

    // MP4 y carpetas de trabajo de más de 7 días, y vistas previas HTML de más de 1 día (se crean una por clic y
    // pueden traer imágenes en base64): sin esto el disco se llena con el puente corriendo semanas.
    const cleanupOldRenders = () => {
      const now = Date.now();
      const sweep = (dir, maxAgeMs, accept) => {
        if (!fs.existsSync(dir)) return;
        for (const name of fs.readdirSync(dir)) {
          const file = path.join(dir, name);
          try {
            const st = fs.statSync(file);
            if (!accept(name, st) || now - st.mtimeMs < maxAgeMs) continue;
            if (st.isDirectory()) fs.rmSync(file, { recursive: true, force: true });
            else fs.unlinkSync(file);
          } catch {}
        }
      };
      sweep(hfRendersDir, 7 * 24 * 60 * 60 * 1000, (name, st) => name.endsWith('.mp4') || st.isDirectory());
      sweep(hfPreviewDir, 24 * 60 * 60 * 1000, name => name.startsWith('preview-') && name.endsWith('.html'));
    };

    const getHfBin = () => {
      const p = path.join(fabricaReelsDir, 'node_modules', '.bin', 'hyperframes');
      return fs.existsSync(p) ? p : '';
    };
    const getHfFfmpeg = () => {
      if (process.env.HYPERFRAMES_FFMPEG_PATH && fs.existsSync(process.env.HYPERFRAMES_FFMPEG_PATH)) {
        return process.env.HYPERFRAMES_FFMPEG_PATH;
      }
      const p = path.join(fabricaReelsDir, 'node_modules', 'ffmpeg-static', 'ffmpeg');
      return fs.existsSync(p) ? p : '';
    };
    const parseHfQuality = spec => {
      const m = String(spec || '1080x1920@30').match(/^(\d+)x(\d+)@(\d+)$/);
      return { width: m ? Number(m[1]) : 1080, height: m ? Number(m[2]) : 1920, fps: m ? Number(m[3]) : 30 };
    };

    const runHyperframesJob = async ({ input, safeBase, uniqueName }) => {
      const startedAt = Date.now();
      const { width, height, fps } = parseHfQuality(input.quality);
      cleanupOldRenders();
      // Carpeta propia por trabajo: con el nombre base compartido, dos renders de "reel-001" a la vez se pisaban el HTML.
      // Sin punto adelante: HyperFrames 0.10 rechaza las carpetas ocultas («private project file») y el render fallaba.
      const jobDir = path.join(hfRendersDir, `job-${uniqueName.replace(/\.mp4$/i, '')}`);
      const htmlPath = path.join(jobDir, 'index.html');
      const mp4Path = path.join(hfRendersDir, uniqueName);
      fs.mkdirSync(jobDir, { recursive: true });
      const renderHtml = input.engine === 'scenes'
        ? buildSceneReelHtml({ ...input, width, height, isPreview: false })
        : buildHyperframesHtml({ ...input, width, height, isPreview: false });
      fs.writeFileSync(htmlPath, renderHtml, 'utf8');
      activeRenderJobs.add(uniqueName);
      try {
        const bin = getHfBin();
        if (!bin) throw new Error('HyperFrames no está instalado. Ejecuta `npm install` dentro de "fabrica de reels".');
        const env = { ...process.env, HYPERFRAMES_TELEMETRY: '0' };
        const ffmpegBin = getHfFfmpeg();
        if (ffmpegBin) env.HYPERFRAMES_FFMPEG_PATH = ffmpegBin;
        const args = ['render', '-c', htmlPath, '-o', mp4Path, '--fps', String(fps), '--quality', width >= 1080 ? 'high' : 'standard'];
        const renderTimeoutMs = Math.max(60_000, Number(process.env.HYPERFRAMES_RENDER_TIMEOUT_MS) || 20 * 60_000);
        await new Promise((resolve, reject) => {
          const child = spawn(bin, args, { cwd: fabricaReelsDir, env, stdio: ['ignore', 'pipe', 'pipe'] });
          // Solo se guarda la cola de la salida (para el mensaje de error): un render largo no acumula megas en memoria.
          let out = '';
          let err = '';
          let timedOut = false;
          const keepTail = (buf, d) => (buf + d.toString()).slice(-8_000);
          child.stdout.on('data', d => { out = keepTail(out, d); });
          child.stderr.on('data', d => { err = keepTail(err, d); });
          // Un render colgado (Chrome headless trabado) ocupaba su lugar en la cola para siempre.
          const killTimer = setTimeout(() => {
            timedOut = true;
            child.kill('SIGTERM');
            setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 10_000).unref?.();
          }, renderTimeoutMs);
          child.on('error', error => { clearTimeout(killTimer); reject(error); });
          child.on('close', code => {
            clearTimeout(killTimer);
            if (timedOut) return reject(new Error(`HyperFrames superó ${Math.round(renderTimeoutMs / 60_000)} min y se cortó.`));
            return code === 0 ? resolve() : reject(new Error((err || out || `HyperFrames salió con código ${code}`).trim().split('\n').slice(-6).join(' | ')));
          });
        });
        if (!fs.existsSync(mp4Path)) throw new Error('HyperFrames terminó sin crear el MP4.');
        return {
          success: true,
          filename: `${safeBase}.mp4`,
          storedFilename: uniqueName,
          downloadUrl: `/api/hyperframes/download/${encodeURIComponent(uniqueName)}?name=${encodeURIComponent(`${safeBase}.mp4`)}`,
          size: fs.statSync(mp4Path).size,
          durationMs: Date.now() - startedAt,
          theme: resolveTheme(input.theme, input.style)
        };
      } finally {
        activeRenderJobs.delete(uniqueName);
        try { fs.rmSync(jobDir, { recursive: true, force: true }); } catch {}
      }
    };

    const readEnvKeyFromFile = (file, key) => {
      if (!fs.existsSync(file)) return '';
      try {
        const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).find(row => row.trim().startsWith(`${key}=`));
        if (!line) return '';
        return line.slice(line.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
      } catch { return ''; }
    };

    const getReelsGeminiKey = () => {
      for (const key of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY']) {
        if (process.env[key]) return process.env[key].trim();
      }
      const candidates = [
        '/home/biurato/Documentos/tradeshare/trade-share/aurora-os/.env.aurora',
        '/home/biurato/Documentos/tradeshare/trade-share/.env.local',
        '/home/biurato/Documentos/tradeshare/trade-share/.env',
        path.resolve(__dirname, '..', 'aurora-os', '.env.aurora'),
        path.resolve(__dirname, '..', '.env.local'),
        path.resolve(__dirname, '..', '.env'),
        path.join(__dirname, '.env.local'),
        path.join(__dirname, '.env')
      ];
      for (const file of candidates) {
        for (const key of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY']) {
          const val = readEnvKeyFromFile(file, key);
          if (val) return val;
        }
      }
      return '';
    };

    const REELS_THEMES_MAP = {
      marketing: 'Marketing digital y ventas',
      trading: 'Trading y gestión de riesgo',
      dinero: 'Dinero personal y finanzas diarias',
      ia: 'IA y automatización de negocios',
      emprendimiento: 'Emprendimiento y clientes',
      productividad: 'Productividad y hábitos de alto impacto',
      creadores: 'Creación de contenido y crecimiento en redes',
      finanzas: 'Educación financiera práctica',
      psicologia: 'Psicología, mentalidad y hábitos',
      tendencias: 'Tendencias virales 2026',
      estetica: 'Estética, belleza y cuidado personal',
      gastronomia: 'Gastronomía, restaurantes y locales',
      fitness: 'Salud, entrenamiento y fitness',
      inmobiliaria: 'Inmobiliaria y bienes raíces',
      'saludo-hora': 'Saludo interactivo según la hora del día',
      'buenos-dias': 'Buenos días motivador e interactivo',
      'buenas-tardes': 'Buenas tardes cercano e interactivo',
      'buenas-noches': 'Buenas noches reflexivo e interactivo'
    };

    /* ───────────── VoxStudio (voz en off) ───────────── */
    let cachedVoxPort = null;
    const findVoxstudioPort = async () => {
      if (cachedVoxPort) return cachedVoxPort;
      const candidates = [Number(process.env.VOXSTUDIO_PORT) || 0, 3000, 3001, 3002, 3003, 3004, 3005, 3006].filter(Boolean);
      for (const port of candidates) {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
          if (r.ok) { cachedVoxPort = port; return port; }
        } catch { /* probar el siguiente puerto */ }
      }
      return null;
    };

    app.get('/api/hyperframes/status', async (req, res) => {
      res.json({
        success: true,
        geminiReady: Boolean(getReelsGeminiKey()),
        hyperframesReady: Boolean(getHfBin()),
        ffmpegStaticReady: Boolean(getHfFfmpeg()),
        voiceoverReady: Boolean(await findVoxstudioPort()),
        activeRenderJobs: activeRenderJobs.size,
        renderJobs: renderQueue?.snapshot?.() || [],
        hyperframesThemes: HYPERFRAMES_THEMES
      });
    });

    app.get('/api/voiceover/status', async (req, res) => {
      // Aunque VoxStudio esté cerrado o Gemini sin cuota, hay voz gratis de respaldo (Microsoft): el panel queda usable
      const port = await findVoxstudioPort();
      const cooling = geminiCoolingDown();
      if (!port) return res.json({ success: true, online: true, port: null, provider: 'free', fallbackOnly: true, message: 'VoxStudio no está abierto: se usan voces gratis de Microsoft.' });
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
        const data = await r.json().catch(() => ({}));
        res.json({ success: true, online: true, port, hasApiKey: Boolean(data.hasApiKey), model: data.model || 'gemini-3.8-flash-tts', provider: cooling ? 'free' : 'gemini', geminiCoolingUntil: cooling?.until || null, freeFallback: true });
      } catch (err) {
        cachedVoxPort = null;
        res.json({ success: true, online: true, port: null, provider: 'free', fallbackOnly: true, message: err.message });
      }
    });

    // Gemini primero; si no hay cuota, está saturado o VoxStudio no está abierto → voz gratis de Microsoft (free-tts.mjs)
    app.post('/api/voiceover/generate', async (req, res) => {
      const input = req.body || {};
      const port = await findVoxstudioPort();
      const out = await generateVoiceWithFallback(input, port, { forceFree: input.provider === 'free' });
      if (out.status >= 500 && port) cachedVoxPort = null;
      res.status(out.status).json(out.data);
    });

    app.post('/api/hyperframes/add-audio', async (req, res) => {
      const safe = path.basename(String(req.body?.storedFilename || ''));
      if (!safe || !safe.endsWith('.mp4')) return res.status(400).json({ error: 'Falta storedFilename del render ya generado.' });
      const videoPath = path.resolve(hfRendersDir, safe);
      if (!videoPath.startsWith(hfRendersDir + path.sep) || !fs.existsSync(videoPath)) {
        return res.status(404).json({ error: 'No encuentro ese render. Volvé a renderizar el MP4 primero.' });
      }
      const audioDataUrl = String(req.body?.audioUrl || req.body?.audioBase64 || '');
      const cleanBase64 = audioDataUrl.replace(/^data:[^;]+;base64,/, '');
      if (!cleanBase64) return res.status(400).json({ error: 'Falta el audio (audioUrl en base64) de la voz en off.' });
      const tmpId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const audioPath = path.join(hfRendersDir, `.vo-${tmpId}.wav`);
      const outName = safe.replace(/\.mp4$/i, '') + '-voz.mp4';
      const outPath = path.join(hfRendersDir, outName);
      try {
        fs.writeFileSync(audioPath, Buffer.from(cleanBase64, 'base64'));
        await new Promise((resolve, reject) => {
          const ffmpegBin = getHfFfmpeg() || 'ffmpeg';
          const args = ['-y', '-i', videoPath, '-i', audioPath, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', outPath];
          const child = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
          let err = '';
          child.stderr.on('data', d => { err += d.toString(); });
          child.on('error', reject);
          child.on('close', code => (code === 0 && fs.existsSync(outPath)) ? resolve() : reject(new Error((err || `ffmpeg salió con código ${code}`).trim().split('\n').slice(-6).join(' | '))));
        });
        res.json({
          success: true,
          storedFilename: outName,
          filename: outName,
          downloadUrl: `/api/hyperframes/download/${encodeURIComponent(outName)}?name=${encodeURIComponent(outName)}`,
          size: fs.statSync(outPath).size
        });
      } catch (err) {
        res.status(500).json({ error: `No se pudo mezclar la voz en off con ffmpeg: ${err.message}` });
      } finally {
        try { if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath); } catch {}
      }
    });

    app.post('/api/video/normalize', express.raw({ type: () => true, limit: '500mb' }), async (req, res) => {
      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));
      if (!buffer.length) return res.status(400).json({ error: 'Video vacío.' });
      const rawName = decodeURIComponent(String(req.headers['x-filename'] || 'reel.webm')).replace(/[^a-zA-Z0-9._-]/g, '_');
      const rawExt = path.extname(rawName) || '.webm';
      const tmpId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      fs.mkdirSync(HF_RENDERS_DIR, { recursive: true });
      const inPath = path.join(HF_RENDERS_DIR, `.norm-in-${tmpId}${rawExt}`);
      const outPath = path.join(HF_RENDERS_DIR, `.norm-out-${tmpId}.mp4`);
      try {
        fs.writeFileSync(inPath, buffer);
        const result = await ensureInstagramMp4(inPath, { outPath, normalize: true, preset: 'fast', crf: 20 });
        const finalPath = result.path && fs.existsSync(result.path) ? result.path : inPath;
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', String(fs.statSync(finalPath).size));
        res.setHeader('X-Normalized', result.converted ? '1' : '0');
        const stream = fs.createReadStream(finalPath);
        stream.on('error', () => { try { res.end(); } catch {} });
        stream.on('close', () => {
          try { fs.unlinkSync(inPath); } catch {}
          try { fs.unlinkSync(outPath); } catch {}
        });
        stream.pipe(res);
      } catch (err) {
        try { fs.unlinkSync(inPath); } catch {}
        try { fs.unlinkSync(outPath); } catch {}
        res.status(500).json({ error: `No se pudo normalizar el video: ${err.message}` });
      }
    });

    // La ruta /api/generate-ideas se maneja abajo de forma unificada en handleFactoryIdeas.

    app.post('/api/hyperframes/preview', (req, res) => {
      try {
        const input = req.body || {};
        const { width, height } = parseHfQuality(input.quality);
        const html = input.engine === 'scenes'
          ? buildSceneReelHtml({ ...input, width, height, isPreview: true })
          : buildHyperframesHtml({ ...input, width, height, isPreview: true });
        fs.mkdirSync(hfPreviewDir, { recursive: true });
        const previewName = `preview-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.html`;
        fs.writeFileSync(path.join(hfPreviewDir, previewName), html, 'utf8');
        res.json({
          success: true,
          theme: resolveTheme(input.theme, input.style),
          previewUrl: `/hyperframes-projects/preview/${previewName}`
        });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    app.post('/api/hyperframes/render', async (req, res) => {
      const bin = getHfBin();
      if (!bin) {
        return res.status(503).json({ error: 'HyperFrames no está instalado. Ejecuta `npm install` dentro de "fabrica de reels".' });
      }
      const input = req.body || {};
      cleanupOldRenders();
      const safeBase = String(input.filename || `reel-${String((Number(input.reelIndex) || 0) + 1).padStart(3, '0')}`)
        .replace(/\.mp4$/i, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 64) || 'reel-001';
      const uniqueName = `${safeBase}-${Date.now().toString(36)}.mp4`;
      const job = renderQueue.enqueue('render_hyperframes', { input, safeBase, uniqueName }, {
        idempotencyKey: `render:${uniqueName}`,
        maxAttempts: 1
      });
      try {
        const result = await renderQueue.waitFor(job.id);
        return res.json(result);
      } catch (error) {
        const current = renderQueue.get(job.id);
        if (current && ['queued', 'running', 'retrying'].includes(current.status)) {
          return res.status(202).json({ success: false, queued: true, jobId: job.id, statusUrl: `/api/hyperframes/jobs/${encodeURIComponent(job.id)}`, error: error.message });
        }
        return res.status(500).json({ error: `Error al renderizar con HyperFrames: ${error.message}` });
      }
    });

    app.get('/api/hyperframes/jobs/:id', (req, res) => {
      const job = renderQueue?.get(req.params.id);
      if (!job) return res.status(404).json({ success: false, error: 'Trabajo no encontrado.' });
      res.json({ success: true, job });
    });

    app.get('/api/hyperframes/download/:file', (req, res) => {
      const safe = path.basename(req.params.file || '');
      if (!safe || !safe.endsWith('.mp4')) return res.status(400).send('Invalid filename');
      const target = path.resolve(hfRendersDir, safe);
      if (!target.startsWith(hfRendersDir + path.sep) || !fs.existsSync(target)) {
        return res.status(404).send('Render not found');
      }
      const outName = path.basename(String(req.query.name || safe)).replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${outName}"`);
      res.setHeader('Cache-Control', 'no-store');
      fs.createReadStream(target).pipe(res);
    });

    renderQueue = new PersistentJobQueue({
      filePath: path.join(DATA_DIR, 'render-jobs.json'),
      concurrency: MAX_CONCURRENT_RENDERS,
      handler: async job => {
        if (job.type !== 'render_hyperframes') return null;
        return runHyperframesJob(job.payload);
      }
    });
    renderQueue.start();

    // Render de escenas para el «Motion automático» (misma cola y mismos límites que el botón del panel)
    const renderSceneReelMp4 = async (input = {}) => {
      if (!getHfBin()) throw new Error('HyperFrames no está instalado.');
      const safeBase = String(input.filename || 'motion-auto').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'motion-auto';
      const uniqueName = `${safeBase}-${Date.now().toString(36)}.mp4`;
      const job = renderQueue.enqueue('render_hyperframes', { input: { ...input, engine: 'scenes' }, safeBase, uniqueName }, { idempotencyKey: `render:${uniqueName}`, maxAttempts: 1 });
      const result = await renderQueue.waitFor(job.id, 30 * 60_000);
      return { ...result, filePath: path.join(hfRendersDir, result.storedFilename) };
    };
    mountMotionAutoRoutes(app, { renderSceneReelMp4 });
    renderSceneReel = renderSceneReelMp4;
    ffmpegPath = getHfFfmpeg() || 'ffmpeg';
  }

  // Rutas HTML limpias
  app.get('/agency', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'index.html'));
  });
  app.get('/portal', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'index.html'));
  });
  app.get('/client', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'client.html'));
  });
  app.get('/client/*', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'client.html'));
  });
  app.get('/admin', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'admin.html'));
  });
  app.get('/admin/*', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'admin.html'));
  });
  app.get('/soporte', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'soporte.html'));
  });
  // Landing de cada sector (/servicios/tienda-online, /servicios/community-manager, ...)
  app.get(['/servicios', '/servicios/*'], (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'servicios.html'));
  });
  return { renderSceneReelMp4: renderSceneReel, ffmpegPath };
}
