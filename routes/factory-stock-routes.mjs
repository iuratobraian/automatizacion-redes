// Fábrica de Reels: búsqueda en Pixabay/Pexels, virales, audio de YouTube, dibujos, transcripción y biblioteca de guiones
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { DATA_DIR, loadAuroraEnvKey, readAgencyDB, saveAgencyDB, getClientProfileMediaDirs } from '../agency-manager.mjs';
import { searchStock, pixabayKey, pexelsKey, isAllowedPixabayFile } from '../karen-agency-vercel/api/_shared/pixabay.mjs';
import { mountViralHunterRoutes } from '../viral-hunter-routes.mjs';
import { mountCartoonRoutes } from '../cartoon-routes.mjs';
import { searchViralVideos, extractVideoScript, analyzeAndRewrite, geminiJson } from '../viral-script-extractor.mjs';
import { resolveReelTopic } from '../reel-scripts.mjs';
import { libraryStats, mergeFactoryLibraries, appendScriptsToLibrary, deleteListFromLibrary } from '../karen-agency-vercel/api/_shared/factory-library-store.mjs';
import { transcribeVideo } from '../video-transcribe.mjs';
import { downloadYoutubeAudio } from '../youtube-audio-downloader.mjs';

export function mountFactoryStockRoutes(app, deps) {
  const {
    contentQueue, isAvatarMaterial, isCloneMaterial, buildClientPost, handleFactoryStatus, handleFactoryIdeas
  } = deps;

  // Caché persistente en disco + memoria para bancos de fotos (evita frenos 429 de Pixabay entre rondas)
  const STOCK_CACHE_DIR = path.join(DATA_DIR, 'cache', 'stock');
  const SEARCH_CACHE_TTL_MS = 6 * 60 * 60_000;
  const FILE_CACHE_TTL_MS = 7 * 24 * 60 * 60_000;
  const FILE_CACHE_MAX_FILES = 80;
  const stockSearchMem = new Map();
  const ensureStockCacheDir = () => { try { fs.mkdirSync(STOCK_CACHE_DIR, { recursive: true }); } catch {} };
  const cacheHash = (s) => crypto.createHash('sha1').update(String(s || '')).digest('hex');
  const pruneStockFileCache = () => {
    try {
      const files = fs.readdirSync(STOCK_CACHE_DIR)
        .filter(f => f.endsWith('.bin'))
        .map(f => {
          const p = path.join(STOCK_CACHE_DIR, f);
          const st = fs.statSync(p);
          return { p, meta: p.replace(/\.bin$/, '.json'), mtime: st.mtimeMs };
        })
        .sort((a, b) => b.mtime - a.mtime);
      for (const old of files.slice(FILE_CACHE_MAX_FILES)) {
        try { fs.unlinkSync(old.p); } catch {}
        try { fs.unlinkSync(old.meta); } catch {}
      }
    } catch {}
  };

  // Pixabay + Pexels + Openverse (respaldo comercial sin clave): buscar fotos, ilustraciones, vectores y videos libres
  app.get('/api/agency/admin/pixabay/search', async (req, res) => {
    try {
      const searchOpts = {
        provider: String(req.query.provider || 'all'),
        q: String(req.query.q || ''),
        kind: String(req.query.kind || 'photo'),
        page: String(req.query.page || '1'),
        orientation: String(req.query.orientation || 'vertical'),
        lang: String(req.query.lang || 'en')
      };
      const cacheKey = cacheHash(JSON.stringify(searchOpts));
      const memHit = stockSearchMem.get(cacheKey);
      if (memHit && memHit.expiresAt > Date.now()) {
        res.setHeader('x-cache', 'hit-mem');
        return res.json({ success: true, ...memHit.data });
      }
      const diskFile = path.join(STOCK_CACHE_DIR, `s_${cacheKey}.json`);
      try {
        if (fs.existsSync(diskFile)) {
          const st = fs.statSync(diskFile);
          if (Date.now() - st.mtimeMs < SEARCH_CACHE_TTL_MS) {
            const diskData = JSON.parse(fs.readFileSync(diskFile, 'utf8'));
            if (diskData?.ok && Array.isArray(diskData.items) && diskData.items.length) {
              stockSearchMem.set(cacheKey, { data: diskData, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
              res.setHeader('x-cache', 'hit-disk');
              return res.json({ success: true, ...diskData });
            }
          }
        }
      } catch {}
      const out = await searchStock({
        ...searchOpts,
        key: pixabayKey(),
        pexels: pexelsKey()
      });
      if (!out.ok) return res.status(out.status || 500).json({ success: false, error: out.error });
      if (Array.isArray(out.items) && out.items.length) {
        stockSearchMem.set(cacheKey, { data: out, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
        if (stockSearchMem.size > 200) {
          const oldest = stockSearchMem.keys().next().value;
          if (oldest) stockSearchMem.delete(oldest);
        }
        try { ensureStockCacheDir(); fs.writeFileSync(diskFile, JSON.stringify(out), 'utf8'); } catch {}
      }
      res.json({ success: true, ...out });
    } catch (err) {
      res.status(err.status === 400 ? 400 : 502).json({ success: false, error: err.message });
    }
  });
  // 🔥 Extractor de guiones virales: buscar virales, sacar el guion completo y reescribirlo
  const viralGeminiKey = () => loadAuroraEnvKey('GEMINI_API_KEY') || loadAuroraEnvKey('GOOGLE_API_KEY') || loadAuroraEnvKey('GOOGLE_AI_API_KEY') || process.env.GEMINI_API_KEY || '';
  app.post('/api/agency/admin/fabrica/viral/:action', async (req, res) => {
    const input = req.body && typeof req.body === 'object' ? req.body : {};
    try {
      const action = req.params.action;
      if (action === 'search') return res.json({ success: true, ...(await searchViralVideos(input)) });
      if (action === 'extract') return res.json({ success: true, ...(await extractVideoScript(input.url, { apiKey: viralGeminiKey(), preferLang: input.preferLang || 'es' })) });
      if (action === 'rewrite') return res.json({ success: true, ...(await analyzeAndRewrite({ ...input, apiKey: viralGeminiKey() })) });
      res.status(404).json({ success: false, error: 'Acción desconocida.' });
    } catch (err) {
      res.status(err.status === 400 ? 400 : 502).json({ success: false, error: err.message });
    }
  });
  // 🎵 Música/audio desde un enlace de YouTube (yt-dlp + ffmpeg)
  app.post('/api/agency/admin/fabrica/youtube-audio', async (req, res) => {
    try {
      const out = await downloadYoutubeAudio(req.body?.url);
      res.setHeader('Content-Type', out.mimeType);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Audio-Title', encodeURIComponent(out.title));
      res.setHeader('X-Audio-Channel', encodeURIComponent(out.channel));
      res.setHeader('X-Audio-Duration', String(out.duration || 0));
      res.setHeader('Access-Control-Expose-Headers', 'X-Audio-Title, X-Audio-Channel, X-Audio-Duration');
      res.send(out.buffer);
    } catch (err) {
      res.status([400, 413].includes(err.status) ? err.status : 502).json({ success: false, error: err.message });
    }
  });
  // 🔥 Sector Virales: bot diario que trae reels/posts virales del nicho de cada cliente (viral-hunter-routes.mjs)
  const viralHunter = mountViralHunterRoutes(app, {
    readAgencyDB, DATA_DIR, contentQueue, searchViralVideos, geminiJson, geminiKey: viralGeminiKey,
    nicheOf: c => String(c?.niche || '').trim() || resolveReelTopic(c),
    // Material aparte (avatar, MI clon y publicitario): Virales no lo usa
    isMaterial: up => isAvatarMaterial(up) || isCloneMaterial(up) || up?.purpose === 'ads'
  });
  // 🎨 Dibujos animados: historias de 2-3 clips en Google Flow con la cuenta premium (cartoon-routes.mjs).
  // Cada cliente arranca deshabilitado; se habilita a mano desde su ficha.
  mountCartoonRoutes(app, {
    readAgencyDB, DATA_DIR,
    nicheOf: c => String(c?.niche || '').trim() || resolveReelTopic(c),
    // Las piezas (reel, historia, carrusel) se cargan como posts del cliente y las publica el publicador de siempre.
    addClientPost: (clientId, fields) => {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === clientId);
      if (!client) throw new Error('Cliente no encontrado.');
      const post = { ...buildClientPost(fields), source: 'dibujos-animados' };
      client.posts = Array.isArray(client.posts) ? client.posts : [];
      client.posts.unshift(post);
      saveAgencyDB(db);
      return post;
    },
    removeClientPost: (clientId, postId) => {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === clientId);
      const post = client?.posts?.find(p => p.id === postId);
      if (!post || post.status === 'published' || post.publishState === 'published') return false;
      client.posts = client.posts.filter(p => p.id !== postId);
      saveAgencyDB(db);
      return true;
    }
  });
  // Estilo Charla del Director: transcribe el video (persona hablando) en trozos de 2-4 palabras
  app.post('/api/agency/admin/fabrica/transcribe', express.raw({ type: () => true, limit: '300mb' }), async (req, res) => {
    try {
      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));
      if (!buffer.length) return res.status(400).json({ success: false, error: 'Video vacío.' });
      const apiKey = loadAuroraEnvKey('GEMINI_API_KEY') || loadAuroraEnvKey('GOOGLE_API_KEY') || process.env.GEMINI_API_KEY || '';
      const out = await transcribeVideo(buffer, { apiKey, duration: Number(req.query.duration) || Infinity });
      res.json({ success: true, ...out });
    } catch (err) {
      res.status(err.status === 400 ? 400 : 502).json({ success: false, error: err.message });
    }
  });
  const pixabayFileCache = new Map();
  const PIXABAY_CACHE_MAX = 40;
  const PIXABAY_CACHE_TTL_MS = 15 * 60_000;
  app.get('/api/agency/admin/pixabay/file', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    if (!isAllowedPixabayFile(rawUrl)) return res.status(400).json({ success: false, error: 'Solo se pueden descargar archivos de bancos de imágenes permitidos.' });
    const cached = pixabayFileCache.get(rawUrl);
    if (cached && cached.expiresAt > Date.now()) {
      res.setHeader('content-type', cached.contentType);
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('x-cache', 'hit');
      return res.send(cached.buf);
    }
    const fHash = cacheHash(rawUrl);
    const binPath = path.join(STOCK_CACHE_DIR, `f_${fHash}.bin`);
    const metaPath = path.join(STOCK_CACHE_DIR, `f_${fHash}.json`);
    try {
      if (fs.existsSync(binPath) && fs.existsSync(metaPath)) {
        const st = fs.statSync(binPath);
        if (Date.now() - st.mtimeMs < FILE_CACHE_TTL_MS && st.size > 0) {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
          const buf = fs.readFileSync(binPath);
          const contentType = String(meta?.contentType || 'application/octet-stream');
          if (buf.length <= 5 * 1024 * 1024) {
            pixabayFileCache.set(rawUrl, { buf, contentType, expiresAt: Date.now() + PIXABAY_CACHE_TTL_MS });
          }
          res.setHeader('content-type', contentType);
          res.setHeader('access-control-allow-origin', '*');
          res.setHeader('x-cache', 'hit-disk');
          return res.send(buf);
        }
      }
    } catch {}
    try {
      let r = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        r = await fetch(rawUrl, { headers: { 'user-agent': 'Mozilla/5.0 KarenStudio' }, signal: AbortSignal.timeout(120_000) });
        if (r.ok) break;
        if ((r.status === 429 || r.status >= 500) && attempt === 0) {
          await new Promise(resolve => setTimeout(resolve, 1200));
          continue;
        }
        break;
      }
      if (!r || !r.ok) {
        const st = r?.status === 429 ? 429 : 502;
        return res.status(st).json({ success: false, error: `El banco de imágenes respondió ${r?.status || 'sin respuesta'}` });
      }
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 200 * 1024 * 1024) return res.status(413).json({ success: false, error: 'Archivo demasiado grande.' });
      const contentType = r.headers.get('content-type') || 'application/octet-stream';
      const isMediaType = /^(image|video)\//i.test(contentType);
      if (!isMediaType) {
        return res.status(502).json({ success: false, error: 'El banco devolvió una respuesta no válida en lugar de una imagen o video.' });
      }
      if (buf.length <= 5 * 1024 * 1024) {
        if (pixabayFileCache.size >= PIXABAY_CACHE_MAX) {
          const oldest = pixabayFileCache.keys().next().value;
          if (oldest) pixabayFileCache.delete(oldest);
        }
        pixabayFileCache.set(rawUrl, { buf, contentType, expiresAt: Date.now() + PIXABAY_CACHE_TTL_MS });
        try {
          ensureStockCacheDir();
          fs.writeFileSync(binPath, buf);
          fs.writeFileSync(metaPath, JSON.stringify({ contentType, url: rawUrl, at: Date.now() }), 'utf8');
          pruneStockFileCache();
        } catch {}
      }
      res.setHeader('content-type', contentType);
      res.setHeader('access-control-allow-origin', '*');
      res.send(buf);
    } catch (err) {
      res.status(err.status === 400 ? 400 : 502).json({ success: false, error: err.message });
    }
  });

  // Biblioteca de la Fábrica (plantillas editadas/creadas/bloqueadas + guiones propios) guardada en el servidor
  app.get('/api/agency/admin/factory-library', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, library: db.factoryLibrary || null, stats: libraryStats(db.factoryLibrary) });
  });
  app.put('/api/agency/admin/factory-library', (req, res) => {
    const lib = req.body?.library;
    if (!lib || typeof lib !== 'object') return res.status(400).json({ success: false, error: 'Biblioteca inválida' });
    const db = readAgencyDB();
    db.factoryLibrary = mergeFactoryLibraries(db.factoryLibrary, lib);
    saveAgencyDB(db);
    res.json({ success: true, updatedAt: db.factoryLibrary.updatedAt, stats: libraryStats(db.factoryLibrary), library: db.factoryLibrary });
  });
  app.post('/api/agency/admin/factory-library/scripts', (req, res) => {
    const { listId, label, source, items } = req.body || {};
    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ success: false, error: 'Faltan guiones válidos para guardar en la base de datos.' });
    }
    const db = readAgencyDB();
    const out = appendScriptsToLibrary(db.factoryLibrary, { listId, label, source: source || 'csv', items });
    db.factoryLibrary = out.library;
    saveAgencyDB(db);
    res.json({
      success: true,
      listId: out.listId,
      label: out.label,
      addedCount: out.addedCount,
      updatedCount: out.updatedCount,
      duplicateCount: out.duplicateCount,
      totalCustomScripts: out.customScriptsCount,
      totalLists: out.customListsCount,
      updatedAt: out.updatedAt,
      library: out.library
    });
  });
  app.delete('/api/agency/admin/factory-library/lists/:listId', (req, res) => {
    const db = readAgencyDB();
    const out = deleteListFromLibrary(db.factoryLibrary, req.params.listId);
    db.factoryLibrary = out.library;
    saveAgencyDB(db);
    res.json({ success: true, removed: out.removed, totalCustomScripts: out.customScriptsCount, totalLists: out.customListsCount, updatedAt: out.updatedAt });
  });

  app.get('/api/status', handleFactoryStatus);
  app.post('/api/generate-ideas', handleFactoryIdeas);
  app.get('/api/fabrica-reels/status', handleFactoryStatus);
  app.post('/api/fabrica-reels/generate-ideas', handleFactoryIdeas);

  app.get('/api/agency/admin/clients/:id/reels-factory/videos', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const dirs = getClientProfileMediaDirs(client);
    const videos = (client.uploads || []).filter(u =>
      u.type === 'video' || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(u.filename || u.url || '')
    );

    let diskReels = [];
    try {
      diskReels = fs.readdirSync(dirs.reelsDir)
        .filter(f => /\.(mp4|webm|mov)$/i.test(f))
        .map(f => {
          const st = fs.statSync(path.join(dirs.reelsDir, f));
          return {
            filename: f,
            url: `${dirs.reelsPublicPrefix}/${encodeURIComponent(f)}`,
            sizeBytes: st.size,
            createdAt: st.mtime.toISOString()
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {}

    res.json({
      success: true,
      profileFolder: dirs.reelsDir,
      profileSlug: dirs.slug,
      videos,
      producedReels: client.producedReels || [],
      diskReels
    });
  });
  return { viralHunter };
}
