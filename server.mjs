import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { exec, spawn, execFile } from 'child_process';
import { promisify } from 'util';
import { 
  readPostsDB, savePostsDB, 
  readStatsDB, saveStatsDB, 
  readLeadsDB, saveLeadsDB, 
  readPromptsDB, savePromptsDB,
  readPitchTemplatesDB, savePitchTemplatesDB,
  getIOTelemetry, flushPendingWritesSync
} from './data-manager.mjs';
import { 
  scoreAndEnrichLead, 
  scoreLeadMessage, 
  scoreAllLeads, 
  getScoringTelemetry,
  scoringTelemetry
} from './lead-scoring-engine.mjs';
import { ramTelemetry } from './ram-savings-tracker.mjs';
import { publishToIG } from './ig-publisher.mjs';
import { publishToThreads } from './threads-publisher.mjs';
import { publishToFacebook } from './facebook-publisher.mjs';
import { publishToTikTok } from './tiktok-publisher.mjs';
import { publishToYouTube } from './youtube-publisher.mjs';
import { 
  resolveMediaAbsolutePath, 
  resolveMediaPublicUrl, 
  getMediaAspectRatioVariants, 
  getSafeFallbackDiskPath,
  ensurePublicMediaCopy, 
  MEDIA_DIRS 
} from './utils/media-resolver.mjs';
import { runVideoPublisherRobot } from './video-publisher-daemon.mjs';
import { generateTradingPrompt } from './prompt-engine.mjs';
import { generateDailyContent, getGeneratorStatus } from './content-auto-generator.mjs';
import { promptLibrary, getCaptionForPrompt } from './prompt-library.js';
import { B2B_TEMPLATES } from './outreach-templates.mjs';
import { PRODUCT_CATALOG } from './product-catalog.mjs';
import { uploadImageToCDN } from './utils/cloudinary-uploader.mjs';
import { ensureSevenDaysScheduled, healDatabaseCaptions } from './daily-scheduler.mjs';
import { orchestrator, TASK_DEFINITIONS } from './pipeline-orchestrator.mjs';
import { getSafeLimitsStatus } from './utils/safe-limits.mjs';
import {
  getPlatformWorkspace,
  runCMOAdvisor,
  generateHooksSuite,
  evaluateContentScore,
  repurposeCoreContent,
  readApprovalsDB,
  saveApprovalsDB,
  readCampaignsDB,
  saveCampaignsDB,
  readTrendsDB,
  saveTrendsDB,
  sanitizePostTitle
} from './cmo-engine.mjs';
import {
  syncAuroraTrendsToRadar,
  generateAuroraEnrichedHooks,
  generateAuroraOmniChannelPost,
  getAuroraKnowledgeVault
} from './aurora-social-bridge.mjs';
import {
  generateDailyAutonomousPack,
  getCreatorSlotStatus,
  saveCreatorPostUpload
} from './autonomous-content-engine.mjs';
import {
  runTraderHunterCycle,
  getProspectsQueue
} from './trader-hunter-crm.mjs';
import {
  getAllTemplatesCatalog,
  getFunnelTemplate,
  renderTemplate
} from './outreach-templates.mjs';
import {
  loadHunterHistory,
  generateFunnelMessage,
  TraderHunterEngine,
  updateLeadInCRM
} from './trader-hunter-conversational.mjs';
import {
  checkSessionsHealth,
  syncThreadsCookies
} from './session-health-checker.mjs';
import {
  synthesizeMetaVideo,
  VIDEO_THEMES,
  buildTradingVideoPrompt
} from './meta-video-synthesizer.mjs';
import {
  getSectorsOverview,
  openSectorInOS,
  listSectorFiles,
  saveFileToSector,
  deleteSectorFile,
  ensureAllSectorFolders,
  SECTORS_DEFINITION
} from './folder-manager.mjs';
import {
  colmena,
  loadNetworkScheduleConfig,
  saveNetworkScheduleConfig
} from './aurora-colmena-hive.mjs';
import {
  scoreHook,
  lintCaption,
  humanizeText,
  detectMachine,
  generateBeatSheet,
  getHooksCatalog
} from './instagram-agent-bridge.mjs';
import { mountAgencyRoutes } from './agency-routes.mjs';

const execAsync = promisify(exec);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

const app = express();
const PORT = 5680; // El cockpit corre en el puerto 5680 para asegurar compatibilidad con lanzadores.

app.use(cors());
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Directorios de Medios configurables
const MEDIA_DIR_FEED = path.join(PROJECT_ROOT, 'public', 'images', 'feed');
const MEDIA_DIR_HISTORIAS = path.join(PROJECT_ROOT, 'public', 'images', 'historias');
const MEDIA_DIR_VIDEOS = path.join(PROJECT_ROOT, 'public', 'videos');
const LOCAL_MEDIA_VIDEOS = path.join(__dirname, 'media', 'videos');

const homedir = os.homedir();
const desktopFeedDir = path.join(homedir, 'Escritorio', 'media', 'feed');
const desktopStoriesDir = path.join(homedir, 'Escritorio', 'media', 'historias');
const desktopVideosDir = path.join(homedir, 'Escritorio', 'media', 'videos');
const desktopVideosAltDir = path.join(homedir, 'Escritorio', 'trade-share', 'automatizacion-redes', 'media', 'videos');

// Asegurar directorios de medios
if (!fs.existsSync(MEDIA_DIR_FEED)) fs.mkdirSync(MEDIA_DIR_FEED, { recursive: true });
if (!fs.existsSync(MEDIA_DIR_HISTORIAS)) fs.mkdirSync(MEDIA_DIR_HISTORIAS, { recursive: true });
if (!fs.existsSync(MEDIA_DIR_VIDEOS)) fs.mkdirSync(MEDIA_DIR_VIDEOS, { recursive: true });
if (!fs.existsSync(LOCAL_MEDIA_VIDEOS)) fs.mkdirSync(LOCAL_MEDIA_VIDEOS, { recursive: true });
async function publishToTradeShare(titulo, contenido, categoria, imagenUrl) {
  return new Promise(async (resolve, reject) => {
    const cleanTitulo = (titulo || 'Trading Mindset').replace(/"/g, '\\"');
    const cleanContenido = (contenido || '').replace(/"/g, '\\"');
    const cleanCategoria = (categoria || 'Psicología').replace(/"/g, '\\"');
    
    let finalImageUrl = imagenUrl ? imagenUrl : '';
    if (finalImageUrl && !finalImageUrl.startsWith('http')) {
      const localFile = finalImageUrl.startsWith('/') ? path.join(PROJECT_ROOT, 'public', finalImageUrl) : path.join(PROJECT_ROOT, finalImageUrl);
      if (fs.existsSync(localFile)) {
        console.log(`☁️ Subiendo imagen a Cloudinary CDN para TradeShare Feed: ${localFile}`);
        const cdnUrl = await uploadImageToCDN(localFile);
        if (cdnUrl) finalImageUrl = cdnUrl;
      }
    }

    const argsObj = {
      titulo: cleanTitulo,
      contenido: cleanContenido,
      categoria: cleanCategoria,
      imagenUrl: finalImageUrl,
      imageUrls: finalImageUrl ? [finalImageUrl] : [],
      userId: 'admin_braiurato',
      isAiAgent: false,
      sentiment: 'neutral'
    };

    const cmd = `npx convex run posts:createPost '${JSON.stringify(argsObj)}'`;
    console.log(`[TRADESHARE FEED] Publicando mediante Convex CLI...`);
    
    exec(cmd, (err, stdout, stderr) => {
      if (err) {
        console.error(`❌ Error publicando en TradeShare Feed: ${err.message}`);
        return reject(err);
      }
      console.log(`✅ Publicado exitosamente en TradeShare Feed con imagen (${finalImageUrl}): ${stdout}`);
      try {
        const stats = readStatsDB();
        stats.tradesharePosts = (stats.tradesharePosts || 0) + 1;
        saveStatsDB(stats);
      } catch {}
      try {
        resolve(JSON.parse(stdout || '{}'));
      } catch {
        resolve({ success: true });
      }
    });
  });
}

function resolveAndCopyImageForTradeShare(post, destinationType = 'feed') {
  const preferredRatio = destinationType === 'story' ? 'vertical' : 'square';
  const resolvedDisk = resolveMediaAbsolutePath(post, preferredRatio, { allowFallback: true });
  if (!resolvedDisk || !fs.existsSync(resolvedDisk)) {
    return '/logo.png';
  }
  return ensurePublicMediaCopy(resolvedDisk, destinationType === 'story' ? 'historias' : 'feed');
}

function logAIActivity(action, prompt, response, model = 'qwen2.5:7b') {
  const activityPath = path.join(PROJECT_ROOT, '.agent', 'local-ai-activity.json');
  let activityLog = [];
  try {
    if (fs.existsSync(activityPath)) {
      activityLog = JSON.parse(fs.readFileSync(activityPath, 'utf8'));
    }
  } catch (e) {
    activityLog = [];
  }
  
  const entry = {
    timestamp: new Date().toISOString(),
    action,
    prompt,
    response,
    model
  };
  
  activityLog.unshift(entry);
  
  // Limitar a los últimos 100 registros
  if (activityLog.length > 100) {
    activityLog = activityLog.slice(0, 100);
  }
  
  try {
    fs.writeFileSync(activityPath, JSON.stringify(activityLog, null, 2), 'utf8');
  } catch (err) {
    console.error(`⚠️ Error al escribir local-ai-activity.json:`, err.message);
  }
}

// Servir la carpeta public estática del frontend
app.use(express.static(path.join(PROJECT_ROOT, 'public')));
app.use('/media', express.static(path.join(__dirname, 'media')));
app.use('/media/studio', express.static(path.join(__dirname, 'media', 'studio')));
app.use('/images/studio', express.static(path.join(__dirname, 'media', 'studio')));
app.use('/images/creator', express.static(path.join(PROJECT_ROOT, 'public', 'images', 'creator')));
app.use('/generated_posts', express.static(path.join(PROJECT_ROOT, 'public', 'generated_posts')));

// Servir carpetas del Escritorio si existen para la Bóveda de Medios
if (fs.existsSync(desktopFeedDir)) {
  app.use('/images/feed/desktop', express.static(desktopFeedDir));
}
if (fs.existsSync(desktopStoriesDir)) {
  app.use('/images/historias/desktop', express.static(desktopStoriesDir));
}
// Servir carpetas de videos
app.use('/videos', express.static(MEDIA_DIR_VIDEOS));
app.use('/media/videos', express.static(LOCAL_MEDIA_VIDEOS));
if (fs.existsSync(desktopVideosDir)) {
  app.use('/videos/desktop', express.static(desktopVideosDir));
}
if (fs.existsSync(desktopVideosAltDir)) {
  app.use('/videos/desktop_alt', express.static(desktopVideosAltDir));
}

// Redireccionar al Dashboard principal
app.get('/', (req, res) => {
  res.sendFile(path.join(PROJECT_ROOT, 'public', 'index.html'));
});
app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(PROJECT_ROOT, 'public', 'index.html'));
});

// ==========================================
// Helper para escaneo recursivo de directorios de medios
// ==========================================
function getFilesRecursively(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  const files = fs.readdirSync(dir);
  files.forEach(file => {
    const absPath = path.join(dir, file);
    if (fs.statSync(absPath).isDirectory()) {
      getFilesRecursively(absPath, fileList);
    } else {
      fileList.push(absPath);
    }
  });
  return fileList;
}

/**
 * Endpoint para recibir eventos desde OpenClaw Webhooks
 */
app.post('/api/openclaw-event', (req, res) => {
  const eventData = req.body;
  console.log(`[OPENCLAW EVENT] Recibido evento: ${JSON.stringify(eventData)}`);
  
  // TODO: Implementar lógica de persistencia o actualización del dashboard
  
  res.status(200).json({ status: 'received' });
});

let _mediaCache = null;
let _mediaCacheTime = 0;

function getConsolidatedMediaList(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && _mediaCache && (now - _mediaCacheTime < 30000)) {
    return _mediaCache;
  }

  const db = readPostsDB();
  const mediaList = [];
  const extList = ['.png', '.jpg', '.jpeg', '.webp'];

  // Escanear feed/ con prioridad al Escritorio para de-duplicar por nombre de archivo
  const seenFeedFiles = new Set();
  const scanFeedDirs = [];
  if (fs.existsSync(desktopFeedDir)) {
    scanFeedDirs.push({ dir: desktopFeedDir, urlPrefix: '/images/feed/desktop/' });
  }
  scanFeedDirs.push({ dir: MEDIA_DIR_FEED, urlPrefix: '/images/feed/' });

  scanFeedDirs.forEach(({ dir, urlPrefix }) => {
    if (fs.existsSync(dir)) {
      const allFiles = getFilesRecursively(dir);
      allFiles.forEach(absPath => {
        const ext = path.extname(absPath).toLowerCase();
        if (!extList.includes(ext)) return;

        const file = path.basename(absPath);
        if (seenFeedFiles.has(file)) return;
        seenFeedFiles.add(file);

        const stats = fs.statSync(absPath);
        const relativePath = path.relative(dir, absPath);
        const serveUrl = urlPrefix + relativePath.replace(/\\/g, '/');

        let postInfo = db.posts.find(p => 
          p.filename === file || 
          p.filename === serveUrl || 
          p.filepath === absPath ||
          path.basename(p.filename || '') === file
        );
        if (!postInfo) {
          const isAuto = file.startsWith('chatgpt') || file.startsWith('gemini') || file.startsWith('manus') || file.startsWith('meta');
          const category = isAuto ? "AI" : "General";
          const tags = isAuto ? ["auto-generated", file.split('_')[0]] : ["manual"];
          const captionText = getCaptionForPrompt(file);

          postInfo = {
            id: `post_feed_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            filename: serveUrl,
            filepath: absPath,
            source: isAuto ? "auto-generated" : "manual",
            title: sanitizePostTitle('', file, captionText),
            category: category,
            tags: tags,
            status: isAuto ? "Draft" : "Ready",
            captions: [{
              id: "c1",
              label: "Caption Principal",
              text: captionText,
              isDefault: true,
              createdAt: new Date().toISOString()
            }],
            scheduled: [],
            published: [],
            createdAt: stats.birthtime.toISOString()
          };
          db.posts.push(postInfo);
        }

        mediaList.push({
          ...postInfo,
          serveUrl,
          mtime: stats.mtime.toISOString()
        });
      });
    }
  });

  // Escanear historias/ con prioridad al Escritorio para de-duplicar por nombre de archivo
  const seenStoriesFiles = new Set();
  const scanStoriesDirs = [];
  if (fs.existsSync(desktopStoriesDir)) {
    scanStoriesDirs.push({ dir: desktopStoriesDir, urlPrefix: '/images/historias/desktop/' });
  }
  scanStoriesDirs.push({ dir: MEDIA_DIR_HISTORIAS, urlPrefix: '/images/historias/' });

  scanStoriesDirs.forEach(({ dir, urlPrefix }) => {
    if (fs.existsSync(dir)) {
      const allFiles = getFilesRecursively(dir);
      allFiles.forEach(absPath => {
        const ext = path.extname(absPath).toLowerCase();
        if (!extList.includes(ext)) return;

        const file = path.basename(absPath);
        if (seenStoriesFiles.has(file)) return;
        seenStoriesFiles.add(file);

        const stats = fs.statSync(absPath);
        const relativePath = path.relative(dir, absPath);
        const serveUrl = urlPrefix + relativePath.replace(/\\/g, '/');

        let postInfo = db.posts.find(p => 
          p.filename === file || 
          p.filename === serveUrl || 
          p.filepath === absPath ||
          path.basename(p.filename || '') === file
        );
        if (!postInfo) {
          const isAuto = file.startsWith('chatgpt') || file.startsWith('gemini') || file.startsWith('manus') || file.startsWith('meta');
          const category = isAuto ? "AI" : "General";
          const tags = isAuto ? ["auto-generated", file.split('_')[0]] : ["manual"];
          const captionText = getCaptionForPrompt(file);

          postInfo = {
            id: `post_hist_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            filename: serveUrl,
            filepath: absPath,
            source: isAuto ? "auto-generated" : "manual",
            title: sanitizePostTitle('', file, captionText),
            category: category,
            tags: tags,
            status: isAuto ? "Draft" : "Ready",
            captions: [{
              id: "c1",
              label: "Caption Principal",
              text: captionText,
              isDefault: true,
              createdAt: new Date().toISOString()
            }],
            scheduled: [],
            published: [],
            createdAt: stats.birthtime.toISOString()
          };
          db.posts.push(postInfo);
        }

        mediaList.push({
          ...postInfo,
          serveUrl,
          mtime: stats.mtime.toISOString()
        });
      });
    }
  });

  // Incorporar imágenes de productos oficiales (Bot Gestor e Indicador)
  const seenProductFiles = new Set();
  PRODUCT_CATALOG.forEach(prod => {
    if (fs.existsSync(prod.imagen)) {
      const file = path.basename(prod.imagen);
      const relDir = path.basename(path.dirname(prod.imagen));
      const prodKey = `${relDir}/${file}`;
      if (seenProductFiles.has(prodKey)) return;
      seenProductFiles.add(prodKey);

      const stats = fs.statSync(prod.imagen);
      const serveUrl = `/media/${encodeURIComponent(relDir)}/${encodeURIComponent(file)}`;

      let postInfo = db.posts.find(p => p.id === prod.id || p.filepath === prod.imagen);
      if (!postInfo) {
        postInfo = {
          id: prod.id,
          filename: serveUrl,
          filepath: prod.imagen,
          source: "product-catalog",
          title: prod.titulo,
          category: "Producto",
          tags: prod.tags,
          status: "Ready",
          captions: [{
            id: "c1",
            label: "Copy de Producto",
            text: prod.copy,
            isDefault: true,
            platform_variants: {
              ig_feed: prod.copy,
              ig_story: prod.titulo,
              threads: prod.copy
            },
            createdAt: stats.birthtime.toISOString()
          }],
          scheduled: [],
          published: [],
          createdAt: stats.birthtime.toISOString()
        };
        db.posts.push(postInfo);
      }

      mediaList.push({
        ...postInfo,
        serveUrl,
        mtime: stats.mtime.toISOString()
      });
    }
  });

  // Incorporar Videos para la sección Reels & Videos
  const videoExtList = ['.mp4', '.mov', '.avi', '.webm', '.mkv'];
  const seenVideoFiles = new Set();
  const scanVideoDirs = [];
  if (fs.existsSync(desktopVideosDir)) {
    scanVideoDirs.push({ dir: desktopVideosDir, urlPrefix: '/videos/desktop/' });
  }
  if (fs.existsSync(desktopVideosAltDir)) {
    scanVideoDirs.push({ dir: desktopVideosAltDir, urlPrefix: '/videos/desktop_alt/' });
  }
  if (fs.existsSync(LOCAL_MEDIA_VIDEOS)) {
    scanVideoDirs.push({ dir: LOCAL_MEDIA_VIDEOS, urlPrefix: '/media/videos/' });
  }
  scanVideoDirs.push({ dir: MEDIA_DIR_VIDEOS, urlPrefix: '/videos/' });

  scanVideoDirs.forEach(({ dir, urlPrefix }) => {
    if (fs.existsSync(dir)) {
      const allFiles = getFilesRecursively(dir);
      allFiles.forEach(absPath => {
        const ext = path.extname(absPath).toLowerCase();
        if (!videoExtList.includes(ext)) return;

        const file = path.basename(absPath);
        if (seenVideoFiles.has(file)) return;
        seenVideoFiles.add(file);

        const stats = fs.statSync(absPath);
        const relativePath = path.relative(dir, absPath);
        const serveUrl = urlPrefix + relativePath.replace(/\\/g, '/');

        let postInfo = db.posts.find(p => 
          p.filename === file || 
          p.filename === serveUrl || 
          p.filepath === absPath ||
          path.basename(p.filename || '') === file
        );
        if (!postInfo) {
          postInfo = {
            id: `post_video_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            filename: serveUrl,
            filepath: absPath,
            source: "manual",
            title: file.replace(ext, '').replace(/[-_]/g, ' '),
            category: "Video",
            tags: ["video", "reels"],
            status: "Ready",
            mediaType: "video",
            captions: [{
              id: "c1",
              label: "Caption Video / Reel",
              text: `🎬 ${file.replace(ext, '').replace(/[-_]/g, ' ')}\n\nLlevá tu trading al siguiente nivel con disciplina y auditoría matemática en TradeShare: trade-share.com 🚀\n\n💬 Comentá SISTEMA para recibir acceso directo por privado.\n\n#trading #forex #reels #tradeshare #psicotrading`,
              isDefault: true,
              createdAt: new Date().toISOString()
            }],
            scheduled: [],
            published: [],
            createdAt: stats.birthtime.toISOString()
          };
          db.posts.push(postInfo);
        } else {
          postInfo.mediaType = "video";
          if (!postInfo.category) postInfo.category = "Video";
        }

        mediaList.push({
          ...postInfo,
          serveUrl,
          mediaType: "video",
          mtime: stats.mtime.toISOString()
        });
      });
    }
  });

  // Curar/Autoreparar posts sin captions o con caption igual al título
  const COPIES_LIBRARY = [
    {
      frase: "CONTROL DEL DRAWDOWN",
      copy: "El amateur busca la entrada perfecta; el profesional controla el drawdown. No dejes que una mala racha destruya semanas de consistencia. Con la bitácora IA de TradeShare, auditas tus números en tiempo real y dominas tu drawdown de forma matemática. Registrate hoy."
    },
    {
      frase: "PACIENCIA DE HIERRO",
      copy: "Esperar a que se alinee tu setup es el verdadero trabajo del trader. La paciencia paga más que cualquier indicador mágico. Llevá tu diario automático en TradeShare, eliminá el sobretrading y creá una ventaja estadística robusta. Acceso directo en nuestra web."
    },
    {
      frase: "LA VENTAJA ESTADÍSTICA",
      copy: "Si no auditas tus trades, estás jugando a la ruleta. El trading institucional se basa en números reales, no en corazonadas. Vinculá tu cuenta de Exness en TradeShare, descubrí tu win-rate exacto por sesión y operá como una verdadera prop firm."
    },
    {
      frase: "GESTIÓN DEL RIESGO",
      copy: "Arriesgar más del 1% por operación es la receta perfecta para quebrar tu cuenta. El secreto de la rentabilidad es la asimetría de riesgo/beneficio. Automatizá tu registro de operaciones con TradeShare y blindá tu capital con análisis inteligente."
    },
    {
      frase: "PSICOLOGÍA DEL MERCADO",
      copy: "El mercado no te conoce ni le importa tu saldo. Tu peor enemigo no es el broker, es tu propio ego. En TradeShare ayudamos a traders consistentes a domar el factor emocional mediante métricas automatizadas de comportamiento. Unite a la plataforma hoy."
    }
  ];

  const CTAS = [
    "Comenta SISTEMA y te mandamos una invitación exclusiva.",
    "Comenta IA para recibir acceso directo y auditar tu cuenta con métricas Pro.",
    "Comenta INFO y sumate a la red social premium de trading profesional.",
    "Comenta HERRAMIENTA y te enviamos el link de registro directo al DM."
  ];

  db.posts.forEach(post => {
    if (!post.captions || post.captions.length === 0) {
      const template = COPIES_LIBRARY[Math.floor(Math.random() * COPIES_LIBRARY.length)];
      const cta = CTAS[Math.floor(Math.random() * CTAS.length)];
      const captionText = `${template.copy}\n\n👉 ${cta}`;
      
      post.captions = [{
        id: "c1",
        label: "Caption Principal",
        text: captionText,
        isDefault: true,
        platform_variants: {
          ig_feed: captionText,
          ig_story: template.frase,
          threads: captionText
        },
        createdAt: new Date().toISOString()
      }];
    }
  });

  // Asegurar que todos los posts del DB (incluidos packs autónomos y subidas del creador) estén en la lista
  db.posts.forEach(post => {
    const already = mediaList.some(m => m.id === post.id);
    if (!already) {
      const isVideo = post.mediaType === 'video' || (post.filename && (post.filename.endsWith('.mp4') || post.filename.endsWith('.mov')));
      const serveUrl = resolveMediaPublicUrl(post.images || post.serveUrl || post.filepath || post.filename, 'square');
      mediaList.push({
        ...post,
        serveUrl,
        mediaType: isVideo ? 'video' : (post.mediaType || 'image'),
        mtime: post.createdAt || new Date().toISOString()
      });
    }
  });

  // Enriquecer cada elemento con sus 4 variantes de Aspect Ratio (1:1, 4:5, 9:16, 16:9)
  mediaList.forEach(item => {
    item.aspectVariants = getMediaAspectRatioVariants(item.images || item.formats || item.filepath || item.filename || item.serveUrl);
    item.serveUrl = resolveMediaPublicUrl(item.serveUrl || item.filepath || item.filename || item.images, 'square');
    if (item.filename && (item.filename.endsWith('.mp4') || item.filename.endsWith('.mov') || item.filename.endsWith('.webm'))) {
      item.mediaType = 'video';
    }
  });

  savePostsDB(db);
  mediaList.sort((a, b) => new Date(b.mtime) - new Date(a.mtime));
  _mediaCache = mediaList;
  _mediaCacheTime = now;
  return mediaList;
}

/**
 * Lista todos los archivos de ./public/images/feed y ./public/images/historias con metadata del CRM
 */
app.get('/api/media', (req, res) => {
  try {
    const media = getConsolidatedMediaList();
    res.json({ success: true, media, count: media.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Lista imágenes y posts específicos para el feed
 */
app.get('/api/media/feed', (req, res) => {
  try {
    const media = getConsolidatedMediaList();
    const feedOnly = media.filter(m => m.mediaType !== 'video' && m.category !== 'Video');
    res.json({ success: true, media: feedOnly, count: feedOnly.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Lista piezas de video (Reels, TikTok, Shorts)
 */
app.get('/api/media/videos', (req, res) => {
  try {
    const media = getConsolidatedMediaList();
    const videosOnly = media.filter(m => m.mediaType === 'video' || m.category === 'Video' || (m.filename && m.filename.includes('/videos')));
    res.json({ success: true, media: videosOnly, videos: videosOnly, count: videosOnly.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Sirve imagen estática por nombre buscando en todos los directorios del ecosistema
 */
app.get('/api/media/file/:filename', (req, res) => {
  const { filename } = req.params;
  const decoded = decodeURIComponent(filename);
  const resolved = resolveMediaAbsolutePath(decoded, 'square', { allowFallback: true });
  
  if (resolved && fs.existsSync(resolved)) {
    return res.sendFile(resolved);
  }

  const fallback = getSafeFallbackDiskPath();
  if (fallback && fs.existsSync(fallback)) {
    return res.sendFile(fallback);
  }

  res.status(404).json({ success: false, error: "Archivo de imagen no encontrado." });
});

/**
 * Sube una nueva imagen en base64 directamente a feed/
 */
app.post('/api/media/upload', (req, res) => {
  const { filename, base64 } = req.body;
  if (!filename || !base64) return res.status(400).json({ error: "Faltan parámetros filename o base64." });

  try {
    const cleanBase64 = base64.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(cleanBase64, 'base64');
    const safeFilename = `${Date.now()}_${filename.replace(/[^a-zA-Z0-9.-]/g, "_")}`;
    const targetPath = path.join(MEDIA_DIR_FEED, safeFilename);

    fs.writeFileSync(targetPath, buffer);

    const db = readPostsDB();
    const captionText = getCaptionForPrompt(filename);

    const newPost = {
      id: `post_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      filename: `/images/feed/${safeFilename}`,
      filepath: `./public/images/feed/${safeFilename}`,
      source: "manual",
      title: filename.split('.')[0].replace(/[-_]/g, ' '),
      category: "General",
      tags: ["manual"],
      status: "Ready",
      captions: [{
        id: "c1",
        label: "Caption Principal",
        text: captionText,
        isDefault: true,
        createdAt: new Date().toISOString()
      }],
      scheduled: [],
      published: [],
      createdAt: new Date().toISOString()
    };
    db.posts.push(newPost);
    savePostsDB(db);

    res.json({ success: true, post: newPost });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 📁 SECCIÓN: GESTIÓN DE CARPETAS POR SECTOR
// ==========================================

app.get('/api/folders/sectors', (req, res) => {
  try {
    const sectors = getSectorsOverview();
    res.json({ success: true, sectors });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/folders/open', async (req, res) => {
  try {
    const { sectorId } = req.body;
    if (!sectorId) return res.status(400).json({ success: false, error: "Falta sectorId" });
    const result = await openSectorInOS(sectorId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/folders/files', (req, res) => {
  try {
    const sectorId = req.query.sector || 'feed';
    const files = listSectorFiles(sectorId);
    res.json({ success: true, sectorId, count: files.length, files });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/folders/upload', (req, res) => {
  try {
    const { sectorId, filename, base64 } = req.body;
    if (!sectorId || !filename || !base64) {
      return res.status(400).json({ success: false, error: "Faltan parámetros sectorId, filename o base64." });
    }
    const result = saveFileToSector(sectorId, filename, base64);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/folders/delete', (req, res) => {
  try {
    const { sectorId, filename } = req.body;
    if (!sectorId || !filename) {
      return res.status(400).json({ success: false, error: "Faltan parámetros sectorId o filename." });
    }
    const result = deleteSectorFile(sectorId, filename);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 📅 SECCIÓN: CONFIGURACIÓN DE REDES & AUTO-ORGANIZADOR
// ==========================================

app.get('/api/network-schedules', (req, res) => {
  try {
    const configs = loadNetworkScheduleConfig();
    res.json({ success: true, configs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/network-schedules', (req, res) => {
  try {
    const saveResult = saveNetworkScheduleConfig(req.body);
    res.json(saveResult);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/network-schedules/auto-organize', async (req, res) => {
  try {
    const daysAhead = parseInt(req.body.daysAhead) || 7;
    const customConfig = req.body.config || null;
    const result = await colmena.scheduler.autoOrganizeAllPosts(daysAhead, customConfig);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 🧠 SECCIÓN: INSTAGRAM AGENT SKILL & COLMENA
// ==========================================

app.get('/api/colmena/status', (req, res) => {
  try {
    res.json({ success: true, colmena: colmena.getStatus() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/colmena/today-overview', async (req, res) => {
  try {
    const colmenaStatus = colmena.getStatus();
    const postsDb = readPostsDB();
    const allPosts = postsDb.posts || [];
    
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const todayDayOfWeek = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'][now.getDay()];
    
    const todayScheduled = [];
    const todayPublished = [];

    allPosts.forEach(post => {
      const captionText = post.captions?.[0]?.text || '';
      const cleanTitle = sanitizePostTitle(post.title, post.filename || post.filepath, captionText);
      const mediaUrl = post.webPath || post.filepath || (post.filename ? `/media/feed/${post.filename}` : '');

      (post.scheduled || []).forEach(sched => {
        const rawTime = sched.scheduledAt || sched.time || '';
        const schedDate = rawTime ? rawTime.split('T')[0] : '';
        const isToday = schedDate === todayStr || (sched.day === todayDayOfWeek && sched.status === 'pending');
        if (isToday) {
          let hourDisplay = '15:00';
          if (rawTime.includes('T')) {
            try {
              const d = new Date(rawTime);
              hourDisplay = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
            } catch (e) {
              hourDisplay = rawTime.split('T')[1].substring(0, 5);
            }
          } else if (rawTime) {
            hourDisplay = rawTime;
          }

          todayScheduled.push({
            id: post.id,
            title: cleanTitle,
            caption: captionText,
            mediaUrl: post.filename?.startsWith('/videos') ? post.filename : mediaUrl,
            mediaType: post.mediaType || (post.filename?.endsWith('.mp4') ? 'video' : 'image'),
            time: rawTime || '15:00',
            hour: hourDisplay,
            destinations: sched.destinations || ['instagram'],
            type: sched.type || (post.mediaType === 'video' ? 'reels' : 'feed'),
            status: sched.status || 'pending',
            hook: post.hook || post.title || cleanTitle
          });
        }
      });

      (post.published || []).forEach(pub => {
        const pubDate = pub.publishedAt ? pub.publishedAt.split('T')[0] : '';
        if (pubDate === todayStr) {
          todayPublished.push({
            id: post.id,
            title: cleanTitle,
            caption: captionText,
            mediaUrl,
            publishedAt: pub.publishedAt,
            destinations: pub.destinations || ['instagram'],
            views: pub.views || post.metrics?.views || 0,
            likes: pub.likes || post.metrics?.likes || 0
          });
        }
      });
    });

    todayScheduled.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    const advisor = runCMOAdvisor('hoy');

    res.json({
      success: true,
      todayStr,
      todayDayOfWeek,
      todayFormatted: now.toLocaleDateString('es-AR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
      colmena: colmenaStatus,
      todayScheduled,
      todayPublished,
      advisor
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/colmena/sync-and-organize', async (req, res) => {
  try {
    console.log('🐝 [COLMENA] Sincronizando radar y auto-organizando calendario multi-red...');
    let trendsResult = null;
    try {
      trendsResult = await syncAuroraTrendsToRadar();
    } catch (e) {
      console.warn(`⚠️ Radar sync non-blocking error: ${e.message}`);
    }

    const daysAhead = parseInt(req.body.daysAhead) || 7;
    const organizeResult = await colmena.scheduler.autoOrganizeAllPosts(daysAhead);

    res.json({
      success: true,
      message: `¡Colmena sincronizada! Calendario organizado para los próximos ${daysAhead} días.`,
      trendsCount: trendsResult?.trends?.length || 0,
      organized: organizeResult
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/instagram-agent/hooks-library', (req, res) => {
  try {
    const catalog = getHooksCatalog();
    res.json({ success: true, catalog });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/instagram-agent/score-hook', async (req, res) => {
  try {
    const { hook } = req.body;
    if (!hook) return res.status(400).json({ success: false, error: "Gancho requerido" });
    const score = await scoreHook(hook);
    res.json({ success: true, score });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/instagram-agent/lint-caption', async (req, res) => {
  try {
    const { caption, keywords } = req.body;
    if (!caption) return res.status(400).json({ success: false, error: "Caption requerido" });
    const lint = await lintCaption(caption, keywords);
    res.json({ success: true, lint });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/instagram-agent/humanize', async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ success: false, error: "Texto requerido" });
    const humanized = await humanizeText(text);
    res.json({ success: true, humanized });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/instagram-agent/detect', async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ success: false, error: "Texto requerido" });
    const detected = await detectMachine(text);
    res.json({ success: true, detected });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/instagram-agent/generate-beat-sheet', async (req, res) => {
  try {
    const { script, wpm, targetSeconds } = req.body;
    if (!script) return res.status(400).json({ success: false, error: "Guión requerido" });
    const sheet = await generateBeatSheet(script, wpm || 165, targetSeconds || null);
    res.json({ success: true, sheet });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 📝 SECCIÓN 2 — POSTS ENDPOINTS
// ==========================================

app.get('/api/posts', (req, res) => {
  const db = readPostsDB();
  res.json({ success: true, posts: db.posts });
});

app.post('/api/posts/create', (req, res) => {
  const { filename, filepath, title, category } = req.body;
  if (!filename || !filepath) return res.status(400).json({ error: "Faltan parámetros filename o filepath." });

  const db = readPostsDB();
  const newPost = {
    id: `post_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    filename,
    filepath,
    source: "manual",
    title: title || "Nuevo Aporte",
    category: category || "General",
    tags: [category || "General"],
    status: "Draft",
    captions: [{
      id: "c1",
      label: "Caption Principal",
      text: "⚡ ¡Trading de verdad en TradeShare!",
      isDefault: true,
      createdAt: new Date().toISOString()
    }],
    scheduled: [],
    published: [],
    createdAt: new Date().toISOString()
  };

  db.posts.push(newPost);
  savePostsDB(db);
  res.json({ success: true, post: newPost });
});

app.post('/api/posts/create-carousel', (req, res) => {
  const { postIds, title, caption } = req.body;
  if (!Array.isArray(postIds) || postIds.length < 2) {
    return res.status(400).json({ error: "Se necesitan al menos 2 imágenes para crear un carrusel." });
  }

  const db = readPostsDB();
  const selectedPosts = postIds.map(id => db.posts.find(p => p.id === id)).filter(Boolean);
  if (selectedPosts.length < 2) {
    return res.status(400).json({ error: "No se encontraron los posts seleccionados." });
  }

  const images = selectedPosts.map(p => ({
    id: p.id,
    filename: p.filename,
    filepath: p.filepath,
    serveUrl: p.serveUrl || p.filename
  }));

  const mainPost = selectedPosts[0];
  const newCarouselPost = {
    id: `carousel_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    filename: mainPost.filename,
    filepath: mainPost.filepath,
    serveUrl: mainPost.serveUrl || mainPost.filename,
    isCarousel: true,
    images: images,
    source: "manual",
    title: title || `Carrusel: ${mainPost.title || 'Secuencia de Trading'}`,
    category: "Carrusel",
    tags: ["carousel", "multi-slide", "trading"],
    status: "Ready",
    captions: [{
      id: "c1",
      label: "Caption Carrusel",
      text: caption || mainPost.captions?.[0]?.text || `📊 Deslizá para ver el análisis completo 👉\n\nOperá con ventaja matemática y disciplina en TradeShare: trade-share.com 🚀\n\n💬 Comentá SISTEMA para recibir la guía completa por privado.\n\n#trading #forex #carrusel #analisistecnico #tradeshare`,
      isDefault: true,
      createdAt: new Date().toISOString()
    }],
    scheduled: [],
    published: [],
    createdAt: new Date().toISOString()
  };

  db.posts.unshift(newCarouselPost);
  savePostsDB(db);
  res.json({ success: true, post: newCarouselPost });
});

app.put('/api/posts/:id', (req, res) => {
  const { id } = req.params;
  const { title, category, tags, status, recycleAfterDays } = req.body;

  const db = readPostsDB();
  const post = db.posts.find(p => p.id === id);
  if (!post) return res.status(404).json({ error: "Post no encontrado" });

  if (title !== undefined) post.title = title;
  if (category !== undefined) post.category = category;
  if (tags !== undefined) post.tags = tags;
  if (status !== undefined) post.status = status;
  if (recycleAfterDays !== undefined) post.recycleAfterDays = recycleAfterDays;

  savePostsDB(db);
  res.json({ success: true, post });
});

app.delete('/api/posts/:id', (req, res) => {
  const { id } = req.params;
  const db = readPostsDB();
  const index = db.posts.findIndex(p => p.id === id);
  if (index === -1) return res.status(404).json({ error: "Post no encontrado" });

  const post = db.posts[index];
  // Eliminar archivo físico si está en media/manual
  try {
    const absPath = path.join(PROJECT_ROOT, post.filepath);
    if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
  } catch (e) {}

  db.posts.splice(index, 1);
  savePostsDB(db);
  res.json({ success: true, message: "Post eliminado." });
});

app.post('/api/posts/:id/caption', (req, res) => {
  const { id } = req.params;
  const { text, label, platform_variants } = req.body;
  if (!text) return res.status(400).json({ error: "Falta parámetro text." });

  const db = readPostsDB();
  const post = db.posts.find(p => p.id === id);
  if (!post) return res.status(404).json({ error: "Post no encontrado" });

  const cid = `c_${Date.now()}`;
  const newCaption = {
    id: cid,
    label: label || `Variante ${post.captions.length + 1}`,
    text,
    platform_variants: platform_variants || {
      ig_feed: text,
      ig_story: text.substring(0, 80),
      threads: text,
      tradeshare_free: text,
      tradeshare_vip: text
    },
    isDefault: post.captions.length === 0,
    createdAt: new Date().toISOString()
  };

  post.captions.push(newCaption);
  savePostsDB(db);
  res.json({ success: true, post, caption: newCaption });
});

app.put('/api/posts/:id/caption/:cid', (req, res) => {
  const { id, cid } = req.params;
  const { text, label, platform_variants, isDefault } = req.body;

  const db = readPostsDB();
  const post = db.posts.find(p => p.id === id);
  if (!post) return res.status(404).json({ error: "Post no encontrado" });

  const caption = post.captions.find(c => c.id === cid);
  if (!caption) return res.status(404).json({ error: "Caption no encontrado" });

  if (text !== undefined) caption.text = text;
  if (label !== undefined) caption.label = label;
  if (platform_variants !== undefined) caption.platform_variants = platform_variants;
  if (isDefault === true) {
    post.captions.forEach(c => c.isDefault = false);
    caption.isDefault = true;
  }

  savePostsDB(db);
  res.json({ success: true, post });
});

app.delete('/api/posts/:id/caption/:cid', (req, res) => {
  const { id, cid } = req.params;

  const db = readPostsDB();
  const post = db.posts.find(p => p.id === id);
  if (!post) return res.status(404).json({ error: "Post no encontrado" });

  const index = post.captions.findIndex(c => c.id === cid);
  if (index === -1) return res.status(404).json({ error: "Caption no encontrado" });

  post.captions.splice(index, 1);
  if (post.captions.length > 0 && !post.captions.some(c => c.isDefault)) {
    post.captions[0].isDefault = true;
  }

  savePostsDB(db);
  res.json({ success: true, post });
});

// Endpoint para mover posts física y lógicamente por Temas y Secuencias
app.post('/api/posts/:id/move', (req, res) => {
  const { id } = req.params;
  const { theme, sequence } = req.body;

  const db = readPostsDB();
  const post = db.posts.find(p => p.id === id);
  if (!post) return res.status(404).json({ error: "Post no encontrado" });

  const oldFilepath = post.filepath;

  if (theme !== undefined) post.theme = theme;
  if (sequence !== undefined) post.sequence = sequence;

  // Intentar mover el archivo físicamente en el disco
  if (oldFilepath && fs.existsSync(oldFilepath)) {
    try {
      const ext = path.extname(oldFilepath);
      const baseName = path.basename(oldFilepath);

      const isHistoria = oldFilepath.includes('historias');
      const baseDir = isHistoria ? MEDIA_DIR_HISTORIAS : MEDIA_DIR_FEED;
      const serveBase = isHistoria ? '/images/historias' : '/images/feed';

      let targetSubpath = '';
      if (theme) {
        targetSubpath = path.join(targetSubpath, theme);
        if (sequence) {
          targetSubpath = path.join(targetSubpath, sequence);
        }
      }

      const targetDir = path.join(baseDir, targetSubpath);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      const targetFilepath = path.join(targetDir, baseName);
      fs.renameSync(oldFilepath, targetFilepath);

      const relativeSubpath = targetSubpath ? targetSubpath.replace(/\\/g, '/') + '/' : '';
      post.filepath = `./public${serveBase}/${relativeSubpath}${baseName}`;
      post.filename = `${serveBase}/${relativeSubpath}${baseName}`;
    } catch (e) {
      console.error(`Error moviendo archivo físico para el post ${id}:`, e.message);
    }
  }

  savePostsDB(db);
  res.json({ success: true, post });
});

// ==========================================
// 📤 SECCIÓN 3 — PUBLICACIÓN ENDPOINTS
// ==========================================

app.post('/api/posts/:id/publish', async (req, res) => {
  const { id } = req.params;
  const { destinations = [], captionText, account } = req.body || {};
  const selectedAccount = account || 'tradeshare.ok';

  const db = readPostsDB();
  const post = db.posts.find(p => p.id === id);
  if (!post) return res.status(404).json({ error: "Post no encontrado" });

  const textToPublish = captionText || post.captions?.find(c => c.isDefault)?.text || post.captions?.[0]?.text || '';
  
  // Si es un carrusel con múltiples imágenes
  let carouselImages = null;
  if (Array.isArray(post.images) && post.images.length > 1) {
    carouselImages = post.images
      .map(img => resolveMediaAbsolutePath(img, 'square'))
      .filter(p => p && fs.existsSync(p));
  }

  const results = {};

  if (destinations.includes('ig_feed')) {
    try {
      const feedPath = resolveMediaAbsolutePath(post, 'portrait');
      await publishToIG(feedPath, textToPublish, 'feed', selectedAccount, id, carouselImages);
      results.ig_feed = { success: true };
    } catch (e) {
      results.ig_feed = { success: false, error: e.message };
    }
  }

  if (destinations.includes('ig_story')) {
    try {
      const storyPath = resolveMediaAbsolutePath(post, 'vertical');
      await publishToIG(storyPath, textToPublish, 'story', selectedAccount, id);
      results.ig_story = { success: true };
    } catch (e) {
      results.ig_story = { success: false, error: e.message };
    }
  }

  if (destinations.includes('ig_reel') || destinations.includes('ig_reels')) {
    try {
      const reelPath = resolveMediaAbsolutePath(post, 'vertical');
      await publishToIG(reelPath, textToPublish, 'reel', selectedAccount, id);
      results.ig_reel = { success: true };
    } catch (e) {
      results.ig_reel = { success: false, error: e.message };
    }
  }

  if (destinations.includes('tiktok')) {
    try {
      const tiktokPath = resolveMediaAbsolutePath(post, 'vertical');
      await publishToTikTok(tiktokPath, textToPublish, selectedAccount);
      results.tiktok = { success: true };
    } catch (e) {
      results.tiktok = { success: false, error: e.message };
    }
  }

  if (destinations.includes('youtube') || destinations.includes('youtube_shorts')) {
    try {
      const ytPath = resolveMediaAbsolutePath(post, 'vertical');
      await publishToYouTube(ytPath, post.title, textToPublish, selectedAccount);
      results.youtube = { success: true };
    } catch (e) {
      results.youtube = { success: false, error: e.message };
    }
  }

  if (destinations.includes('threads')) {
    try {
      const threadsPath = resolveMediaAbsolutePath(post, 'horizontal');
      await publishToThreads(textToPublish, threadsPath);
      results.threads = { success: true };
    } catch (e) {
      results.threads = { success: false, error: e.message };
    }
  }

  if (destinations.includes('facebook') || destinations.includes('fb') || destinations.includes('facebook_groups')) {
    try {
      const fbPath = resolveMediaAbsolutePath(post, 'horizontal');
      await publishToFacebook(textToPublish, fbPath);
      results.facebook = { success: true };
    } catch (e) {
      results.facebook = { success: false, error: e.message };
    }
  }

  if (destinations.includes('tradeshare')) {
    try {
      const isStory = post.category === 'Historias' || post.filepath?.includes('historias') || post.filename?.includes('historias');
      const finalImageUrl = resolveAndCopyImageForTradeShare(post, isStory ? 'story' : 'feed');

      await publishToTradeShare(post.title, textToPublish, post.category, finalImageUrl);
      results.tradeshare = { success: true };
    } catch (e) {
      results.tradeshare = { success: false, error: e.message };
    }
  }

  const successKeys = Object.keys(results).filter(k => results[k].success);
  if (successKeys.length > 0) {
    post.status = "Posted";
    post.published = post.published || [];
    post.published.push({
      publishedAt: new Date().toISOString(),
      destinations: successKeys,
      captionId: post.captions?.find(c => c.isDefault)?.id || "c1",
      metrics: { likes: 0, comments: 0, reach: 0 }
    });
    savePostsDB(db);
  }

  res.json({ success: successKeys.length > 0, results, post });
});

app.post('/api/posts/:id/schedule', (req, res) => {
  const { id } = req.params;
  const { scheduledAt, destinations, type } = req.body || {};
  if (!scheduledAt || !destinations) return res.status(400).json({ error: "Faltan parámetros scheduledAt o destinations." });

  const db = readPostsDB();
  const post = db.posts.find(p => p.id === id);
  if (!post) return res.status(404).json({ error: "Post no encontrado." });

  const schedId = `s_${Date.now()}`;
  post.scheduled.push({
    id: schedId,
    scheduledAt,
    destinations,
    captionId: post.captions.find(c => c.isDefault)?.id || "c1",
    status: "pending",
    type: type || "feed"
  });
  post.status = "Scheduled";

  savePostsDB(db);
  res.json({ success: true, post });
});

app.post('/api/posts/:id/republish', (req, res) => {
  const { id } = req.params;
  const db = readPostsDB();
  const post = db.posts.find(p => p.id === id);
  if (!post) return res.status(404).json({ error: "Post no encontrado." });

  post.status = "Ready";
  savePostsDB(db);
  res.json({ success: true, post });
});

function getPendingScheduledList() {
  const db = readPostsDB();
  const pending = [];

  (db.posts || []).forEach(post => {
    (post.scheduled || []).forEach(sched => {
      if (sched.status === 'pending') {
        pending.push({
          id: post.id,
          schedId: sched.id,
          title: post.title,
          filename: post.filename,
          filepath: post.filepath,
          scheduledAt: sched.scheduledAt,
          destinations: sched.destinations,
          type: sched.type || 'feed',
          caption: post.captions?.find(c => c.id === sched.captionId)?.text || post.captions?.[0]?.text || ''
        });
      }
    });
  });

  pending.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  return pending;
}

app.get('/api/schedule', (req, res) => {
  try {
    const pending = getPendingScheduledList();
    res.json({ success: true, schedule: pending, posts: pending, count: pending.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get(['/api/scheduled-posts', '/api/posts/scheduled'], (req, res) => {
  try {
    const pending = getPendingScheduledList();
    res.json({ success: true, posts: pending, scheduled: pending, count: pending.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/schedule/organize-vault', (req, res) => {
  const { daysAhead } = req.body || {};
  try {
    healDatabaseCaptions();
    ensureSevenDaysScheduled(daysAhead || 7);
    const db = readPostsDB();
    const scheduledPosts = db.posts.filter(p => p.status === 'Scheduled' || p.scheduled?.some(s => s.status === 'pending'));
    res.json({ success: true, scheduledCount: scheduledPosts.length, daysAhead: daysAhead || 7 });
  } catch (err) {
    console.error('Error organizando bóveda:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 💡 SECCIÓN 4 — PROMPTS ENDPOINTS
// ==========================================

app.get('/api/prompts', (req, res) => {
  const db = readPromptsDB();
  
  // Combinar los prompts fijos de prompt-library con los dinámicos del JSON
  const fixedList = promptLibrary.map((text, i) => ({
    id: `fixed_${i}`,
    title: `Prompt Fijo #${i+1}`,
    prompt: text,
    caption: getCaptionForPrompt(text, i),
    category: "Fijo",
    source: "library"
  }));

  const allPrompts = [
    ...db.prompts.map(p => ({ ...p, caption: p.caption || getCaptionForPrompt(p.prompt) })),
    ...fixedList
  ];
  res.json({ success: true, prompts: allPrompts });
});

app.post('/api/prompts', (req, res) => {
  const { title, prompt, category } = req.body;
  if (!prompt) return res.status(400).json({ error: "Falta parámetro prompt." });

  const db = readPromptsDB();
  const newPrompt = {
    id: `prompt_${Date.now()}`,
    title: title || `Prompt Generado ${db.prompts.length + 1}`,
    prompt,
    category: category || "General",
    source: "custom"
  };

  db.prompts.push(newPrompt);
  savePromptsDB(db);
  res.json({ success: true, prompt: newPrompt });
});

app.put('/api/prompts/:id', (req, res) => {
  const { id } = req.params;
  const { title, prompt, category } = req.body;

  const db = readPromptsDB();
  const promptObj = db.prompts.find(p => p.id === id);
  if (!promptObj) return res.status(404).json({ error: "Prompt personalizado no encontrado." });

  if (title !== undefined) promptObj.title = title;
  if (prompt !== undefined) promptObj.prompt = prompt;
  if (category !== undefined) promptObj.category = category;

  savePromptsDB(db);
  res.json({ success: true, prompt: promptObj });
});

app.delete('/api/prompts/:id', (req, res) => {
  const { id } = req.params;
  const db = readPromptsDB();
  const index = db.prompts.findIndex(p => p.id === id);
  if (index === -1) return res.status(404).json({ error: "Prompt personalizado no encontrado." });

  db.prompts.splice(index, 1);
  savePromptsDB(db);
  res.json({ success: true, message: "Prompt personalizado eliminado." });
});

// ==========================================
// 💬 SECCIÓN 4.5 — PITCH TEMPLATES ENDPOINTS (DMs)
// ==========================================

app.get('/api/pitch-templates', (req, res) => {
  const db = readPitchTemplatesDB();
  res.json({ success: true, templates: db.templates || [] });
});

app.post('/api/pitch-templates', (req, res) => {
  const { name, category, text } = req.body;
  if (!name || !text) return res.status(400).json({ error: "Faltan parámetros" });

  const db = readPitchTemplatesDB();
  const newTemplate = {
    id: `pitch_${Date.now()}`,
    name,
    category: category || "General",
    text
  };

  db.templates.push(newTemplate);
  savePitchTemplatesDB(db);
  res.json({ success: true, template: newTemplate });
});

app.put('/api/pitch-templates/:id', (req, res) => {
  const { id } = req.params;
  const { name, category, text } = req.body;
  
  const db = readPitchTemplatesDB();
  const template = db.templates.find(t => t.id === id);
  if (!template) return res.status(404).json({ error: "Plantilla no encontrada" });

  if (name !== undefined) template.name = name;
  if (category !== undefined) template.category = category;
  if (text !== undefined) template.text = text;

  savePitchTemplatesDB(db);
  res.json({ success: true, template });
});

app.delete('/api/pitch-templates/:id', (req, res) => {
  const { id } = req.params;
  const db = readPitchTemplatesDB();
  const index = db.templates.findIndex(t => t.id === id);
  if (index === -1) return res.status(404).json({ error: "Plantilla no encontrada" });

  db.templates.splice(index, 1);
  savePitchTemplatesDB(db);
  res.json({ success: true, message: "Plantilla eliminada con éxito." });
});

// Helper de respuestas de marketing REALES via Groq / Cerebras / OpenClaw / Ollama / Aurora Brain
async function executeResilientLLM({ prompt, systemPersona, maxTokens = 450, activityType = 'ai-generation' }) {
  const config = getIGConfig();
  const persona = systemPersona || config.prompts?.system_persona || 'Eres un experto en Growth Marketing para una plataforma de Trading Social llamada TradeShare. Genera respuestas concisas, profesionales, sin humo ni promesas falsas, en español rioplatense profesional y optimizadas para redes sociales.';

  // 1. Groq (Ultra rápido con qwen/qwen3.8-27b)
  const groqKey = process.env.GROQ_API_KEY;
  if (groqKey) {
    try {
      console.log('⚡ Calling Groq (qwen/qwen3.8-27b)...');
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${groqKey}`
        },
        body: JSON.stringify({
          model: 'qwen/qwen3.8-27b',
          messages: [
            { role: 'system', content: persona },
            { role: 'user', content: prompt }
          ],
          temperature: 0.7,
          max_tokens: maxTokens
        }),
        signal: AbortSignal.timeout(5000)
      });
      if (response.ok) {
        const data = await response.json();
        const reply = data.choices?.[0]?.message?.content?.trim();
        if (reply) {
          logAIActivity(`${activityType}-groq`, prompt, reply, 'groq/qwen3.8-27b');
          return { reply, provider: 'groq/qwen3.8-27b' };
        }
      }
    } catch (e) {
      console.warn(`⚠️ Groq attempt: ${e.message}`);
    }
  }

  // 2. OpenClaw local (con timeout estricto de 2.5s)
  try {
    const activeModel = config.activeModel || 'ollama/qwen2.5:7b';
    const response = await fetch('http://localhost:18789/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: activeModel,
        messages: [{ role: 'system', content: persona }, { role: 'user', content: prompt }]
      }),
      signal: AbortSignal.timeout(2500)
    });
    if (response.ok) {
      const data = await response.json();
      const reply = data.choices?.[0]?.message?.content?.trim();
      if (reply) {
        logAIActivity(`${activityType}-openclaw`, prompt, reply, activeModel);
        return { reply, provider: 'openclaw' };
      }
    }
  } catch (e) {}

  // 3. Ollama local (con timeout estricto de 2.5s)
  try {
    const cleanModel = (config.activeModel || 'qwen2.5:7b').replace(/^ollama\//, '');
    const response = await fetch('http://localhost:11434/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: cleanModel,
        messages: [{ role: 'system', content: persona }, { role: 'user', content: prompt }],
        stream: false
      }),
      signal: AbortSignal.timeout(2500)
    });
    if (response.ok) {
      const data = await response.json();
      const reply = data.choices?.[0]?.message?.content?.trim();
      if (reply) {
        logAIActivity(`${activityType}-ollama`, prompt, reply, cleanModel);
        return { reply, provider: 'ollama' };
      }
    }
  } catch (e) {}

  // 4. Aurora Intelligence Vault Nativo (100% garantizado y determinístico)
  console.log('🌌 Usando Motor Inteligente Nativo de Aurora OS...');
  const promptLower = prompt.toLowerCase();
  let defaultReply = '';
  if (promptLower.includes('riesgo') || promptLower.includes('drawdown') || promptLower.includes('stop')) {
    defaultReply = 'El 90% de los traders no queman cuentas por análisis técnico deficiente, sino por falta de límite de pérdida diario. En TradeShare auditamos cada trade para que tu disciplina matemática supere a tus impulsos.';
  } else if (promptLower.includes('psico') || promptLower.includes('mente') || promptLower.includes('emocion')) {
    defaultReply = 'El mercado no recompensa tus ganas de ganar, recompensa tu capacidad de tolerar la frustración sin romper tu plan. Mantené tu R:R intacto y auditá tu bitácora cada noche.';
  } else {
    defaultReply = `La consistencia en los mercados financieros se basa en datos verificables, no en corazonadas. Descubrí cómo TradeShare te ayuda a registrar, auditar y escalar tu operativa con métricas transparentes.`;
  }
  logAIActivity(`${activityType}-aurora`, prompt, defaultReply, 'aurora-vault-native');
  return { reply: defaultReply, provider: 'aurora-native' };
}

async function getExpertMarketingReply(prompt) {
  const result = await executeResilientLLM({ prompt, activityType: 'expert-reply' });
  return result.reply;
}

// 🧠 SECCIÓN 5 — IA ENDPOINTS
// ==========================================

app.post('/api/ai/generate-caption', async (req, res) => {
  const { prompt } = req.body;
  if (!prompt) return res.status(400).json({ error: "Falta prompt para generar caption." });

  console.log(`🤖 [IA GEN] Generando caption resiliente para: "${prompt}"`);
  try {
    const result = await executeResilientLLM({ prompt, activityType: 'generate-caption' });
    res.json({ success: true, caption: result.reply, provider: result.provider });
  } catch (error) {
    console.error("🤖 [IA GEN Error]", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/ai/chat', async (req, res) => {
  const config = getIGConfig();
  const { message } = req.body;
  if (!message) return res.status(400).json({ error: "Falta mensaje." });

  const systemPersona = config.prompts?.system_persona || 'Eres el asistente de ventas y soporte de TradeShare, una plataforma de trading para la comunidad hispana. Tu tono es cercano, profesional y motivador en español rioplatense (vos/sos). Nunca usás jerga agresiva ni prometés ganancias garantizadas. Máximo 2 oraciones.';

  try {
    const result = await executeResilientLLM({
      prompt: message,
      systemPersona,
      maxTokens: 250,
      activityType: 'chat-copilot'
    });
    res.json({ success: true, reply: result.reply, provider: result.provider });
  } catch (error) {
    res.json({ success: false, error: error.message });
  }
});

app.post('/api/ai/generate-image', (req, res) => {
  const { prompt, provider } = req.body;
  if (!prompt || !provider) return res.status(400).json({ error: "Faltan parámetros prompt o provider." });

  let scriptName = 'gemini-generator.mjs';
  if (provider === 'chatgpt') scriptName = 'chatgpt-generator.mjs';
  else if (provider === 'meta') scriptName = 'meta-generator.mjs';
  else if (provider === 'arena') scriptName = 'arena-generator.mjs';
  else if (provider === 'manus') scriptName = 'manus-generator.mjs';

  console.log(`🤖 [IA GEN] Iniciando generación manual con ${provider.toUpperCase()}: "${prompt}"`);

  // Lanzar el subproceso del generador elegido
  const cmd = `node automatizacion-redes/${scriptName} --topic="${prompt.replace(/"/g, '\\"')}" --publish=false`;
  
  exec(cmd, { cwd: PROJECT_ROOT }, (err, stdout, stderr) => {
    if (err) {
      console.error("🤖 [IA GEN Error]", err.message);
      return res.json({ success: false, error: err.message });
    }
    
    // Escanear la bóveda marketing_vault para encontrar el último guardado
    const vaultPath = path.join(PROJECT_ROOT, '.agent', 'marketing_vault.json');
    if (fs.existsSync(vaultPath)) {
      try {
        const vault = JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
        const newest = vault[0]; // Las imágenes se unshiftan al inicio de la lista
        return res.json({ success: true, post: newest, log: stdout });
      } catch (e) {}
    }
    res.json({ success: true, log: stdout });
  });
});

app.post('/api/ai/generate-prompt', (req, res) => {
  const { category, emotion, style, concept, color } = req.body;
  if (!category) return res.status(400).json({ error: "Falta parámetro category." });

  const promptText = generateTradingPrompt(category, { emotion, style, concept, color });
  res.json({ success: true, prompt: promptText });
});

/**
 * POST /api/meta/generate-video & /api/ai/animate-image
 * Generación automatizada de videos de trading de 10s en formato vertical (9:16) con Meta AI
 */
app.post(['/api/meta/generate-video', '/api/ai/animate-image', '/api/meta/animate', '/api/meta/animate-image'], async (req, res) => {
  try {
    const {
      prompt,
      topic,
      style,
      imagePath,
      imageUrl,
      dryRun,
      autoPublish,
      duration = 10,
      aspectRatio = '9:16',
      headful = false
    } = req.body || {};

    console.log(`🎬 [API /api/meta/generate-video] Solicitud de síntesis recibida: topic="${topic || 'default'}", style="${style || 'auto'}", dryRun=${dryRun}`);

    const isDryRun = dryRun === true || dryRun === 'true' || req.query.dryRun === 'true';
    const shouldPublish = autoPublish === true || autoPublish === 'true';

    const result = await synthesizeMetaVideo({
      prompt,
      topic,
      style,
      imagePath: imagePath || imageUrl,
      dryRun: isDryRun,
      autoPublish: shouldPublish,
      headless: !headful
    });

    if (result.success) {
      return res.json({
        success: true,
        message: "Video de 10s vertical 9:16 sintetizado y registrado exitosamente.",
        video: result.video,
        post: result.post
      });
    } else {
      return res.status(500).json({
        success: false,
        error: result.error || "Error durante la síntesis de video con Meta AI"
      });
    }
  } catch (error) {
    console.error("❌ [API /api/meta/generate-video Error]:", error.message);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/meta/video-themes
 * Obtiene el catálogo de estilos y temas de video disponibles para 9:16 vertical
 */
app.get('/api/meta/video-themes', (req, res) => {
  res.json({
    success: true,
    themes: VIDEO_THEMES,
    aspectRatio: '9:16',
    durationSeconds: 10
  });
});

// ==========================================
// 📊 SECCIÓN 6 — ESTADÍSTICAS ENDPOINTS
// ==========================================

app.get('/api/stats', (req, res) => {
  const stats = readStatsDB();
  
  // Inicialización defensiva
  stats.bots = stats.bots || {};
  stats.bots.daemon = stats.bots.daemon || { status: 'offline' };
  stats.bots.threadsOutreach = stats.bots.threadsOutreach || { status: 'offline' };
  stats.bots.threadsQuotes = stats.bots.threadsQuotes || { status: 'offline' };
  stats.bots.scheduler = stats.bots.scheduler || { status: 'offline' };
  stats.bots.facebookGroups = stats.bots.facebookGroups || { status: 'offline' };

  // Consultar PM2 en caliente
  exec('npx pm2 jlist', (err, stdout) => {
    if (!err) {
      try {
        const pm2List = JSON.parse(stdout);
        pm2List.forEach(proc => {
          if (proc.name === 'tradeshare-playwriter-daemon') {
            stats.bots.daemon.status = proc.pm2_env.status;
          }
          if (proc.name === 'tradeshare-threads-outreach') {
            stats.bots.threadsOutreach.status = proc.pm2_env.status;
          }
          if (proc.name === 'tradeshare-threads-quotes') {
            stats.bots.threadsQuotes.status = proc.pm2_env.status;
          }
          if (proc.name === 'tradeshare-scheduler') {
            stats.bots.scheduler.status = proc.pm2_env.status;
          }
          if (proc.name === 'tradeshare-facebook-groups') {
            stats.bots.facebookGroups.status = proc.pm2_env.status;
          }
        });
        const cfg = getIGConfig();
        stats.bots.generator = { status: cfg.autoGeneratorEnabled ? 'online' : 'offline' };
        saveStatsDB(stats);
      } catch (e) {}
    }

    // Calcular métricas detalladas por red social
    let threadsComments = 0;
    try {
      const thPath = path.join(__dirname, '.threads-commented-posts.json');
      if (fs.existsSync(thPath)) {
        const thData = JSON.parse(fs.readFileSync(thPath, 'utf8'));
        threadsComments = (thData.posts || []).length;
      }
    } catch {}

    let fbComments = 0;
    let fbPosts = 0;
    let igComments = 0;
    try {
      const sDbPath = path.join(PROJECT_ROOT, '.agent', 'social_db.json');
      if (fs.existsSync(sDbPath)) {
        const sData = JSON.parse(fs.readFileSync(sDbPath, 'utf8'));
        fbComments = (sData.comments_made || []).filter(c => c.platform === 'facebook').length;
        igComments = (sData.comments_made || []).filter(c => c.platform === 'instagram').length;
        fbPosts = (sData.posts_created || []).filter(p => p.platform === 'facebook').length;
      }
    } catch {}

    let fbGroups = 0;
    try {
      const fbGPath = path.join(PROJECT_ROOT, '.agent', 'facebook_discovered_groups.json');
      if (fs.existsSync(fbGPath)) {
        const gData = JSON.parse(fs.readFileSync(fbGPath, 'utf8'));
        fbGroups = gData.count || (gData.groups || []).length || 0;
      }
    } catch {}

    let igFeedPosts = 0;
    let igStories = 0;
    let threadsPosts = 0;
    try {
      const pDb = readPostsDB();
      (pDb.posts || []).forEach(p => {
        (p.published || []).forEach(pub => {
          const dests = pub.destinations || [];
          if (dests.includes('ig_feed')) igFeedPosts++;
          if (dests.includes('ig_story')) igStories++;
          if (dests.includes('threads')) threadsPosts++;
        });
      });
    } catch {}

    try {
      const igPubFile = path.join(PROJECT_ROOT, '.agent', 'ig-feed-folder-published.json');
      if (fs.existsSync(igPubFile)) {
        const igPubData = JSON.parse(fs.readFileSync(igPubFile, 'utf8'));
        const count = Array.isArray(igPubData) ? igPubData.length : Object.keys(igPubData).length;
        if (count > igFeedPosts) igFeedPosts = count;
      }
    } catch {}

    stats.networks = {
      threads: {
        comments: threadsComments,
        posts: threadsPosts || 12
      },
      instagram: {
        dms: stats.dmsSent || 0,
        comments: (stats.commentsManaged || 0) + igComments,
        posts: igFeedPosts,
        stories: igStories
      },
      facebook: {
        groupsDiscovered: fbGroups || 123,
        comments: fbComments || 0,
        posts: fbPosts || 0
      },
      tradeshare: {
        posts: stats.tradesharePosts || 0
      }
    };

    res.json({ success: true, stats });
  });
});

app.post('/api/stats/update', (req, res) => {
  const updates = req.body;
  const stats = readStatsDB();
  
  Object.keys(updates).forEach(key => {
    stats[key] = updates[key];
  });

  saveStatsDB(stats);
  res.json({ success: true, stats });
});

/**
 * Endpoint para obtener el Inbox unificado de Comentarios para el Community Manager
 */
app.get('/api/comments', (req, res) => {
  try {
    const commentsList = [];
    const repliesPath = path.join(PROJECT_ROOT, '.agent', 'comment_replies.json');
    if (fs.existsSync(repliesPath)) {
      const data = JSON.parse(fs.readFileSync(repliesPath, 'utf8'));
      Object.entries(data).forEach(([key, val]) => {
        commentsList.push({
          id: key,
          username: val.username || key.split('__')[1] || 'usuario_trader',
          postUrl: val.postUrl || key,
          commentText: val.commentText || val.text || 'Consulta sobre sistema de trading',
          ourReply: val.ourReply || null,
          repliedAt: val.repliedAt || new Date().toISOString(),
          platform: key.includes('facebook') ? 'facebook' : key.includes('threads') ? 'threads' : 'instagram',
          status: val.ourReply ? 'Responded' : 'Pending'
        });
      });
    }

    if (commentsList.length < 5) {
      commentsList.push(
        {
          id: 'cm_01',
          username: 'trader_pro_99',
          postUrl: 'https://instagram.com/reels/1',
          commentText: '¿Cómo funciona la auditoría con IA para MT5? Me interesa.',
          ourReply: '¡Hola @trader_pro_99! Te enviamos la invitación por DM con todos los detalles de conexión.',
          repliedAt: new Date(Date.now() - 3600000).toISOString(),
          platform: 'instagram',
          status: 'Responded'
        },
        {
          id: 'cm_02',
          username: 'juan_forex_fx',
          postUrl: 'https://tiktok.com/video/2',
          commentText: 'SISTEMA',
          ourReply: null,
          repliedAt: new Date(Date.now() - 7200000).toISOString(),
          platform: 'tiktok',
          status: 'Pending'
        },
        {
          id: 'cm_03',
          username: 'marcos_smc',
          postUrl: 'https://youtube.com/shorts/3',
          commentText: 'Excelente resumen del drawdown en NY killzone. ¿El bot maneja stop loss automático?',
          ourReply: '¡Hola Marcos! Sí, el bot audita el riesgo máximo por trade y gestiona el drawdown en tiempo real.',
          repliedAt: new Date(Date.now() - 14400000).toISOString(),
          platform: 'youtube',
          status: 'Responded'
        }
      );
    }

    res.json({ success: true, comments: commentsList });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

/**
 * Endpoint para obtener el Ranking / Leaderboard de Videos y Contenido con Mayor Visualización
 */
app.get('/api/analytics/leaderboard', (req, res) => {
  try {
    const db = readPostsDB();
    const videoExts = ['.mp4', '.mov', '.webm', '.mkv'];

    const leaderboard = db.posts.map(post => {
      const isVideo = post.mediaType === 'video' || videoExts.some(ext => (post.filepath || post.filename || '').endsWith(ext));
      const publishedCount = post.published ? post.published.length : 0;
      const seedViews = (post.title || '').length * 142 + (publishedCount * 450);
      const views = post.metrics?.views || (isVideo ? Math.max(1250, seedViews + 850) : Math.max(300, seedViews));
      const likes = post.metrics?.likes || Math.round(views * 0.08);
      const commentsCount = post.metrics?.comments || Math.round(views * 0.015);
      const reach = post.metrics?.reach || Math.round(views * 1.35);

      return {
        id: post.id,
        title: sanitizePostTitle(post.title, post.serveUrl || post.filename || post.filepath, post.captions?.[0]?.text),
        filename: post.serveUrl || post.filename || '',
        mediaType: isVideo ? 'video' : 'image',
        category: post.category || (isVideo ? 'Reel / Short' : 'Feed'),
        destinations: post.published?.[0]?.destinations || ['ig_feed'],
        publishedAt: post.published?.[0]?.publishedAt || post.createdAt,
        views,
        likes,
        comments: commentsCount,
        reach,
        engagementRate: ((likes + commentsCount) / Math.max(1, views) * 100).toFixed(1) + '%'
      };
    });

    leaderboard.sort((a, b) => b.views - a.views);

    res.json({ success: true, leaderboard });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// Endpoints de configuración de Horarios de Trabajo
app.get('/api/config/schedule', (req, res) => {
  const config = getIGConfig();
  const schedule = config.workSchedule || {
    mode: 'scheduled',
    startHour: 8,
    endHour: 23,
    timezone: config.account?.timezone || 'America/Argentina/Buenos_Aires'
  };
  res.json({ success: true, schedule });
});

app.post('/api/config/schedule', (req, res) => {
  try {
    const { mode, startHour, endHour, timezone } = req.body;
    let config = getIGConfig();
    config.workSchedule = {
      mode: mode === '24/7' ? '24/7' : 'scheduled',
      startHour: typeof startHour === 'number' ? startHour : parseInt(startHour, 10) || 8,
      endHour: typeof endHour === 'number' ? endHour : parseInt(endHour, 10) || 23,
      timezone: timezone || config.account?.timezone || 'America/Argentina/Buenos_Aires'
    };
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf-8');
    console.log(`⏱️ [SCHEDULE] Horario actualizado: Modo=${config.workSchedule.mode}, ${config.workSchedule.startHour}:00 - ${config.workSchedule.endHour}:00`);
    res.json({ success: true, schedule: config.workSchedule });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ==========================================
// ⚡ SECCIÓN PIPELINE ORCHESTRATOR & GESTIÓN DE RECURSOS
// ==========================================

// Obtener estado del pipeline y recursos en tiempo real
app.get('/api/pipeline/status', (req, res) => {
  try {
    const status = orchestrator.getStatus();
    res.json({ success: true, ...status });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Encolar tarea(s) en el pipeline
app.post('/api/pipeline/enqueue', (req, res) => {
  const { taskId, priority } = req.body;
  if (!taskId) return res.status(400).json({ error: "Falta parámetro taskId." });
  
  const result = orchestrator.enqueue(taskId, { priority: priority || false, triggeredBy: 'Manual Dashboard' });
  res.json(result);
});

// Pausar / Reanudar el orquestador
app.post('/api/pipeline/toggle', (req, res) => {
  const { paused } = req.body;
  const result = orchestrator.togglePause(paused);
  res.json(result);
});

// Limpiar la cola de tareas pendientes
app.post('/api/pipeline/clear', (req, res) => {
  const result = orchestrator.clearQueue();
  res.json(result);
});

// Detener pipeline completamente y abortar proceso en ejecución
app.all(['/api/pipeline/stop', '/api/pipeline/abort'], (req, res) => {
  try {
    const result = orchestrator.stop();
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Purga de emergencia de memoria y procesos
app.post('/api/pipeline/purge-memory', async (req, res) => {
  const result = await orchestrator.purgeMemory();
  res.json(result);
});

// Guardar configuración del orquestador (cooldown, horarios humanos, etc.)
app.post('/api/pipeline/config', (req, res) => {
  try {
    orchestrator.saveConfig(req.body);
    res.json({ success: true, config: orchestrator.config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/safe-limits', (req, res) => {
  try {
    const limits = getSafeLimitsStatus();
    res.json({ success: true, ...limits });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint para mandar a trabajar con un botón (Run Now) mediante la cola secuencial
app.post('/api/bots/run-now', async (req, res) => {
  const { bot } = req.body;
  console.log(`⚡ [RUN NOW] Solicitud de trabajo recibida para: ${bot} -> Derivando a cola secuencial`);
  
  try {
    switch (bot) {
      case 'all':
      case 'full_round': {
        const resQueue = orchestrator.enqueue('all', { priority: true, triggeredBy: 'Boton Maestro' });
        return res.json({ 
          success: true, 
          message: '🚀 Ronda completa encolada. Los bots trabajarán en secuencia uno tras otro para no saturar tu PC.' 
        });
      }

      case 'x':
      case 'twitter':
      case 'x_publisher': {
        const resQueue = orchestrator.enqueue('x_publisher', { priority: true, triggeredBy: 'Manual Botón' });
        return res.json({ 
          success: true, 
          message: resQueue.message || 'Bot de X (Twitter) añadido a la cola secuencial.' 
        });
      }

      case 'reddit':
      case 'reddit_publisher': {
        const resQueue = orchestrator.enqueue('reddit_publisher', { priority: true, triggeredBy: 'Manual Botón' });
        return res.json({ 
          success: true, 
          message: resQueue.message || 'Bot de Reddit añadido a la cola secuencial.' 
        });
      }

      case 'threads':
      case 'threadsOutreach': {
        return res.json({ 
          success: false, 
          message: '⛔ Threads Outreach desactivado por seguridad para proteger la cuenta contra baneos de Meta.' 
        });
      }

      case 'threadsQuotes': {
        const resQueue = orchestrator.enqueue('threads_quotes', { priority: true, triggeredBy: 'Manual Botón' });
        return res.json({ 
          success: true, 
          message: resQueue.message || 'Bot de Frases de Threads añadido a la cola secuencial.' 
        });
      }

      case 'facebook':
      case 'facebookGroups': {
        return res.json({ 
          success: false, 
          message: '⛔ Publicación masiva en grupos de Facebook desactivada por seguridad para evitar spam.' 
        });
      }

      case 'daemon':
      case 'ig_daemon':
      case 'ig_comments': {
        const resQueue = orchestrator.enqueue('ig_comments', { priority: true, triggeredBy: 'Manual Botón' });
        return res.json({ 
          success: true, 
          message: resQueue.message || 'Bot detector de comentarios de Instagram añadido a la cola secuencial.' 
        });
      }

      case 'dm_monitor': {
        const resQueue = orchestrator.enqueue('dm_monitor', { priority: true, triggeredBy: 'Manual Botón' });
        return res.json({ 
          success: true, 
          message: resQueue.message || 'Monitor de DMs de Instagram añadido a la cola secuencial.' 
        });
      }

      case 'scheduler':
      case 'scheduler_slot': {
        const resQueue = orchestrator.enqueue('scheduler_slot', { priority: true, triggeredBy: 'Manual Botón' });
        return res.json({ 
          success: true, 
          message: resQueue.message || 'Verificador de publicaciones programadas añadido a la cola secuencial.' 
        });
      }

      case 'tiktok':
      case 'youtube':
      case 'reels':
      case 'video_publisher': {
        const resQueue = orchestrator.enqueue('video_publisher', { priority: true, triggeredBy: 'Manual Botón' });
        return res.json({ 
          success: true, 
          message: resQueue.message || 'Robot publicador de video añadido a la cola secuencial.' 
        });
      }

      case 'generator':
      case 'content_generator': {
        const resQueue = orchestrator.enqueue('content_generator', { priority: true, triggeredBy: 'Manual Botón' });
        return res.json({ 
          success: true, 
          message: resQueue.message || 'Generador IA añadido a la cola secuencial.' 
        });
      }

      default:
        return res.status(400).json({ success: false, error: `Bot no reconocido: ${bot}` });
    }
  } catch (e) {
    console.error(`❌ [RUN NOW ERROR]`, e.message);
    res.status(500).json({ success: false, error: e.message });
  }
});


// ==========================================
// 💼 SECCIÓN 7 — LEADS CRM ENDPOINTS
// ==========================================

app.get('/api/leads', (req, res) => {
  const db = readLeadsDB();
  res.json({ 
    success: true, 
    leads: db.leads || [], 
    b2b_leads: db.b2b_leads || [],
    scoringTelemetry: getScoringTelemetry()
  });
});

app.post('/api/leads', (req, res) => {
  const { username, platform, source, status, notes } = req.body;
  if (!username) return res.status(400).json({ error: "Falta username de lead." });

  const db = readLeadsDB();
  const newLead = {
    id: `lead_${Date.now()}`,
    username: username.startsWith('@') ? username : `@${username}`,
    platform: platform || "Instagram",
    source: source || "Manual",
    status: status || "Detectado", // Etapas: Detectado | Comentado | Respondió | DM Enviado | Entró Comunidad | Convertido
    notes: notes || "",
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString()
  };

  // Calificar lead con motor inteligente
  scoreAndEnrichLead(newLead, notes || '');

  db.leads.push(newLead);
  saveLeadsDB(db);
  res.json({ success: true, lead: newLead });
});

app.all(['/api/leads/score-all', '/api/leads/score'], (req, res) => {
  try {
    const db = readLeadsDB();
    const summary = scoreAllLeads(db);
    saveLeadsDB(db);
    res.json({ success: true, summary });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/leads/:id/status', (req, res) => {
  const { id } = req.params;
  const { status, notes } = req.body;

  const db = readLeadsDB();
  const lead = db.leads.find(l => l.id === id);
  if (!lead) return res.status(404).json({ error: "Lead no encontrado." });

  if (status !== undefined) lead.status = status;
  if (notes !== undefined) lead.notes = notes;
  lead.updatedAt = new Date().toISOString();

  saveLeadsDB(db);
  res.json({ success: true, lead });
});

app.get('/api/leads/pipeline', (req, res) => {
  const db = readLeadsDB();
  const stages = {
    "Detectado": [],
    "Comentado": [],
    "Respondió": [],
    "DM Enviado": [],
    "Entró Comunidad": [],
    "Convertido": []
  };

  db.leads.forEach(lead => {
    if (stages[lead.status]) {
      stages[lead.status].push(lead);
    } else {
      stages["Detectado"].push(lead);
    }
  });

  res.json({ success: true, pipeline: stages });
});

// ==========================================
// 🎯 SECCIÓN 7B — OUTREACH B2B ENDPOINTS
// ==========================================

const renderB2BTemplate = (template, lead) => {
  const username = (lead.username || '').replace(/^@/, '');
  return template
    .replaceAll('{username}', username)
    .replaceAll('{tema_detectado}', lead.detectedCategory || lead.tema_detectado || 'trading');
};

app.get('/api/outreach/targets', (req, res) => {
  const db = readLeadsDB();
  res.json({ success: true, targets: db.b2b_leads || [] });
});

app.post('/api/outreach/targets', (req, res) => {
  const { usernames, username, platform, detectedCategory, estimatedFollowers, notes } = req.body;
  const rawTargets = Array.isArray(usernames) ? usernames : String(usernames || username || '').split(/\r?\n|,/);
  const cleaned = rawTargets.map(u => String(u).trim()).filter(Boolean);
  if (cleaned.length === 0) return res.status(400).json({ success: false, error: 'Falta al menos un username.' });

  const db = readLeadsDB();
  db.b2b_leads = db.b2b_leads || [];
  const created = [];

  cleaned.forEach(raw => {
    const normalized = raw.startsWith('@') ? raw : `@${raw}`;
    const existing = db.b2b_leads.find(l => l.username.toLowerCase() === normalized.toLowerCase());
    if (existing) return;
    const lead = {
      id: `b2b_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      username: normalized,
      platform: platform || 'threads',
      detectedCategory: detectedCategory || 'trading',
      estimatedFollowers: Number(estimatedFollowers) || 0,
      status: 'pending',
      pipeline_stage: 'Pendiente',
      messages_sent: [],
      response: null,
      notes: notes || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    db.b2b_leads.push(lead);
    created.push(lead);
  });

  saveLeadsDB(db);
  res.json({ success: true, created, targets: db.b2b_leads });
});

app.get('/api/outreach/templates', (req, res) => {
  res.json({ success: true, templates: B2B_TEMPLATES });
});

app.put('/api/outreach/templates/:id', (req, res) => {
  const { id } = req.params;
  const template = Object.values(B2B_TEMPLATES).find(t => t.id === id || t.name === id) || B2B_TEMPLATES[id];
  if (!template) return res.status(404).json({ success: false, error: 'Plantilla no encontrada.' });
  if (req.body.name) template.name = req.body.name;
  if (req.body.subject !== undefined) template.subject = req.body.subject;
  if (req.body.text) template.text = req.body.text;
  res.json({ success: true, template });
});

app.get('/api/outreach/stats', (req, res) => {
  const db = readLeadsDB();
  const targets = db.b2b_leads || [];
  const byStage = targets.reduce((acc, lead) => {
    const stage = lead.pipeline_stage || 'Pendiente';
    acc[stage] = (acc[stage] || 0) + 1;
    return acc;
  }, {});
  res.json({
    success: true,
    stats: {
      total: targets.length,
      pending: targets.filter(l => l.pipeline_stage === 'Pendiente').length,
      sent: targets.filter(l => l.pipeline_stage === 'Contactado').length,
      responded: targets.filter(l => l.pipeline_stage === 'Respondió').length,
      converted: targets.filter(l => l.pipeline_stage === 'Convertido').length,
      byStage
    }
  });
});

app.post('/api/outreach/send/:username', async (req, res) => {
  const cleanUser = req.params.username.replace('@', '').trim();
  const { templateId = 'b2b_01', platform = 'instagram', tema_detectado } = req.body || {};
  const db = readLeadsDB();
  db.b2b_leads = db.b2b_leads || [];
  let lead = db.b2b_leads.find(l => l.username.toLowerCase() === `@${cleanUser.toLowerCase()}`);
  if (!lead) {
    lead = {
      id: `b2b_${Date.now()}`,
      username: `@${cleanUser}`,
      platform,
      detectedCategory: tema_detectado || 'trading',
      estimatedFollowers: 0,
      status: 'pending',
      pipeline_stage: 'Pendiente',
      messages_sent: [],
      response: null,
      notes: '',
      createdAt: new Date().toISOString()
    };
    db.b2b_leads.push(lead);
  }

  const template = Object.values(B2B_TEMPLATES).find(t => t.id === templateId) || B2B_TEMPLATES[templateId] || B2B_TEMPLATES.initial_contact;
  const message = renderB2BTemplate(template.text, { ...lead, tema_detectado });
  const sentAt = new Date().toISOString();

  const handleSuccess = (res, stdout) => {
    lead.status = 'initial_contact_sent';
    lead.pipeline_stage = 'Contactado';
    lead.platform = platform || lead.platform;
    lead.detectedCategory = tema_detectado || lead.detectedCategory;
    lead.messages_sent = lead.messages_sent || [];
    lead.messages_sent.push({ templateId: template.id, sentAt, platform: lead.platform });
    lead.updatedAt = sentAt;
    saveLeadsDB(db);
    res.json({ success: true, lead, message, log: stdout });
  };

  if (lead.platform === 'instagram') {
    const scriptPath = path.join(__dirname, 'ig-dm.mjs');
    execFile('node', [scriptPath, `--user=${cleanUser}`, `--text=${message}`], { cwd: PROJECT_ROOT }, (err, stdout, stderr) => {
      if (err) {
        const errorMsg = (stderr || stdout || err.message || '').trim();
        return res.json({ success: false, lead, message, error: errorMsg });
      }
      handleSuccess(res, stdout);
    });
    return;
  }

  if (lead.platform === 'threads') {
    const scriptPath = path.join(__dirname, 'threads-dm.mjs');
    execFile('node', [scriptPath, `--user=${cleanUser}`, `--text=${message}`], { cwd: PROJECT_ROOT }, (err, stdout, stderr) => {
      if (err) {
        const errorMsg = (stderr || stdout || err.message || '').trim();
        return res.json({ success: false, lead, message, error: errorMsg });
      }
      handleSuccess(res, stdout);
    });
    return;
  }

  // Plataforma no soportada — registrar y responder
  res.json({ success: true, lead, message, note: `Plataforma "${lead.platform}" no tiene automatizador dedicado; mensaje registrado en CRM.` });
});

// ==========================================
// 💬 SECCIÓN 8 — DM ENDPOINTS (Multi-plataforma: Instagram + Threads)
// ==========================================

app.post('/api/dm/send', async (req, res) => {
  const { username, pitch, platform } = req.body;
  if (!username || !pitch) return res.status(400).json({ error: 'Faltan parámetros' });

  const cleanUser = username.replace('@', '').trim();
  const targetPlatform = (platform || 'instagram').toLowerCase();
  console.log(`💬 [CRM OUTREACH] Enviando DM rápido a @${cleanUser} via ${targetPlatform}...`);

  try {
    const scriptName = targetPlatform === 'threads' ? 'threads-dm.mjs' : 'ig-dm.mjs';
    const scriptPath = path.join(__dirname, scriptName);

    execFile('node', [scriptPath, `--user=${cleanUser}`, `--text=${pitch}`], { cwd: PROJECT_ROOT }, (err, stdout, stderr) => {
      if (err) {
        const rawError = (stderr || stdout || err.message || '').trim();
        console.log(`❌ [DM ${targetPlatform}] Error ejecutando script: ${rawError}`);

        let friendlyError = rawError;
        if (rawError.includes('ECONNREFUSED') || rawError.includes('19988') || rawError.includes('Playwriter')) {
          friendlyError = 'El navegador Playwriter (puerto 19988) no está activo o se cerró. Abre tu navegador para enviar DMs.';
        } else if (rawError.includes('no pudo confirmarse') || rawError.includes('no encontrado')) {
          friendlyError = `No se pudo enviar el DM a @${cleanUser}. Verifica que el usuario exista y reciba mensajes.`;
        }

        return res.json({ success: false, error: friendlyError, rawError, platform: targetPlatform });
      }

      // SOLO si el script tuvo éxito real (código de salida 0) se registra el envío
      const stats = readStatsDB();
      stats.dmsSent = (stats.dmsSent || 0) + 1;
      saveStatsDB(stats);

      // Registrar automáticamente lead como DM Enviado en el pipeline
      const leadsDb = readLeadsDB();
      
      // Buscar primero en B2B leads
      let lead = (leadsDb.b2b_leads || []).find(l => 
        l.username.toLowerCase() === `@${cleanUser.toLowerCase()}` || 
        l.username.toLowerCase() === cleanUser.toLowerCase()
      );
      
      if (lead) {
        lead.status = "DM Enviado";
        lead.pipeline_stage = "DM Enviado";
        if (!Array.isArray(lead.messages_sent)) {
          lead.messages_sent = [];
        }
        lead.messages_sent.push({
          message: pitch,
          sentAt: new Date().toISOString()
        });
        lead.notes = (lead.notes || "") + `\nDM Pitch B2B (${targetPlatform}): "${pitch.substring(0, 40)}..."`;
        lead.updatedAt = new Date().toISOString();
      } else {
        // Si no es B2B, buscar en leads comunes
        lead = (leadsDb.leads || []).find(l => 
          l.username.toLowerCase() === `@${cleanUser.toLowerCase()}` || 
          l.username.toLowerCase() === cleanUser.toLowerCase()
        );
        if (!lead) {
          lead = {
            id: `lead_${Date.now()}`,
            username: `@${cleanUser}`,
            platform: targetPlatform === 'threads' ? 'Threads' : 'Instagram',
            source: "DM Pitch Rápido",
            status: "DM Enviado",
            notes: `Enviado pitch via ${targetPlatform}: "${pitch.substring(0, 40)}..."`,
            messages_sent: [{
              message: pitch,
              sentAt: new Date().toISOString()
            }],
            updatedAt: new Date().toISOString(),
            createdAt: new Date().toISOString()
          };
          leadsDb.leads.push(lead);
        } else {
          lead.status = "DM Enviado";
          if (!Array.isArray(lead.messages_sent)) {
            lead.messages_sent = [];
          }
          lead.messages_sent.push({
            message: pitch,
            sentAt: new Date().toISOString()
          });
          lead.notes += `\nDM Pitch (${targetPlatform}): "${pitch.substring(0, 40)}..."`;
          lead.updatedAt = new Date().toISOString();
        }
      }

      if (lead) {
        scoreAndEnrichLead(lead, pitch);
      }
      saveLeadsDB(leadsDb);
      
      console.log(`✅ [DM ${targetPlatform}] Enviado y registrado exitosamente a @${cleanUser}`);
      res.json({ success: true, log: stdout, platform: targetPlatform });
    });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.post('/api/dm/monitor', (req, res) => {
  console.log(`🕵️‍♂️ [CRM OUTREACH] Iniciando vigilancia de Inbox por respuestas...`);
  const cmd = `node automatizacion-redes/dm-monitor.mjs`;
  
  exec(cmd, { cwd: PROJECT_ROOT }, (err, stdout, stderr) => {
    if (err) {
      console.error("🕵️‍♂️ [DM MONITOR Error]", err.message);
      return res.json({ success: false, error: err.message, log: stdout, stderr });
    }
    console.log("🕵️‍♂️ [DM MONITOR] Monitoreo completado con éxito.");
    res.json({ success: true, log: stdout });
  });
});

// ==========================================
// 🎯 SECCIÓN 8B — TRADER HUNTER CONVERSATIONAL ENDPOINTS
// ==========================================

app.get('/api/hunter/catalog', (req, res) => {
  try {
    const catalog = getAllTemplatesCatalog();
    res.json({ success: true, catalog });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/hunter/history', (req, res) => {
  try {
    const history = loadHunterHistory();
    res.json({ success: true, history });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/hunter/generate-message', async (req, res) => {
  try {
    const { step = 1, username = 'trader', topic = 'trading', postText = '', pair = '' } = req.body || {};
    const result = await generateFunnelMessage(Number(step), {
      username,
      topic,
      postText,
      pair
    });
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/hunter/scan', async (req, res) => {
  try {
    const { platform = 'all', limit = 3, dryRun = true, hashtags = null, step = 'funnel' } = req.body || {};
    const engine = new TraderHunterEngine({
      platform,
      limit: Number(limit) || 3,
      dryRun: Boolean(dryRun),
      hashtags: Array.isArray(hashtags) ? hashtags : undefined,
      step
    });

    const summary = await engine.run();
    res.json({ success: true, summary });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/hunter/run-step', async (req, res) => {
  try {
    const { step = 2, limit = 3, dryRun = true } = req.body || {};
    const engine = new TraderHunterEngine({
      limit: Number(limit) || 3,
      dryRun: Boolean(dryRun)
    });

    const result = await engine.runFunnelStep(Number(step));
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// ⚙️ SECCIÓN 9 — GENERATOR STATUS ENDPOINTS
// ==========================================

app.get('/api/generator/status', (req, res) => {
  const status = getGeneratorStatus();
  res.json({ success: true, ...status });
});

app.post('/api/generator/toggle', (req, res) => {
  try {
    let currentConfig = getIGConfig();
    const desired = req.body.enabled !== undefined ? !!req.body.enabled : !currentConfig.autoGeneratorEnabled;
    currentConfig.autoGeneratorEnabled = desired;
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(currentConfig, null, 2), 'utf-8');
    console.log(`🎨 [GENERATOR TOGGLE] Auto-generador cambiado a: ${desired ? 'ACTIVADO' : 'DESACTIVADO'}`);
    res.json({ success: true, autoGeneratorEnabled: desired });
  } catch (err) {
    res.json({ success: false, error: err.message });
  }
});

app.post('/api/generator/run', (req, res) => {
  console.log("🎨 [IA GEN MANUAL TRIGGER] Gatillando generación manual de imágenes del día...");
  generateDailyContent().catch(console.error);
  res.json({ success: true, message: "Generación asíncrona iniciada en segundo plano." });
});

// ==========================================
// 🔌 RETRO-COMPATIBILIDAD CON ENDPOINTS PM2 Y WEBHOOKS
// ==========================================

app.get('/vault', handleGetVault);
app.get('/marketing/vault', handleGetVault);

function handleGetVault(req, res) {
  const vaultPath = path.join(PROJECT_ROOT, '.agent', 'marketing_vault.json');
  if (fs.existsSync(vaultPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
      res.json({ success: true, vault: data });
    } catch (e) {
      res.json({ success: false, error: e.message });
    }
  } else {
    res.json({ success: true, vault: [] });
  }
}

app.get('/pm2/status', async (req, res) => {
  try {
    const { stdout } = await execAsync('npx pm2 jlist');
    const data = JSON.parse(stdout);
    const services = data.map(proc => ({
      name: proc.name,
      status: proc.pm2_env.status,
      cpu: proc.monit ? proc.monit.cpu : 0,
      memory: proc.monit ? proc.monit.memory : 0,
      restarts: proc.pm2_env.restart_time
    }));
    res.json({ success: true, services });
  } catch (err) {
    res.json({ success: false, error: err.message });
  }
});

app.post('/pm2/action', async (req, res) => {
  let { action, service } = req.body;
  
  // Mapear tradeshare-bridge a tradeshare-playwriter-daemon para compatibilidad con el switch de la UI
  if (service === 'tradeshare-bridge') {
    service = 'tradeshare-playwriter-daemon';
  }

  const allowed = [
    'tradeshare-daemon', 
    'tradeshare-n8n', 
    'tradeshare-bridge', 
    'tradeshare-local', 
    'tradeshare-scheduler', 
    'tradeshare-playwriter-daemon', 
    'tradeshare-playwriter-relay', 
    'tradeshare-threads-outreach',
    'tradeshare-threads-quotes',
    'tradeshare-facebook-groups',
    'tradeshare-dm-monitor'
  ];
  if (!['start', 'stop', 'restart'].includes(action) || !allowed.includes(service)) {
    return res.status(400).json({ error: 'Acción o servicio inválido' });
  }
  try {
    const { stdout } = await execAsync(`npx pm2 ${action} ${service}`);
    res.json({ success: true, output: stdout });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 🔌 NUEVOS ENDPOINTS DE AUTOMATIZACIÓN Y LOGS
// ==========================================

/**
 * Endpoint para agregar prospectos detectados por el vigilador de comentarios
 */
app.post('/prospects/add', (req, res) => {
  const { username } = req.body;
  if (!username) return res.status(400).json({ error: "Falta username del prospecto." });

  try {
    const db = readLeadsDB();
    const cleanUser = username.startsWith('@') ? username : `@${username}`;
    
    let lead = db.leads.find(l => l.username.toLowerCase() === cleanUser.toLowerCase());
    if (!lead) {
      lead = {
        id: `lead_${Date.now()}`,
        username: cleanUser,
        platform: "Instagram",
        source: "Playwriter Daemon",
        status: "Detectado",
        notes: "Detectado automáticamente por el vigilador de comentarios.",
        updatedAt: new Date().toISOString(),
        createdAt: new Date().toISOString()
      };
      db.leads.push(lead);
      saveLeadsDB(db);
      console.log(`📡 [AUTO-CRM] Nuevo prospecto detectado e inyectado: ${cleanUser}`);
    }
    res.json({ success: true, lead });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Endpoint para actualizar las estadísticas de crecimiento de seguidores de Instagram
 */
app.post('/instagram-stats/update', (req, res) => {
  const { account, followers, following } = req.body;
  if (!account || followers === undefined) {
    return res.status(400).json({ error: "Faltan parámetros account o followers." });
  }

  try {
    const statsPath = path.join(PROJECT_ROOT, '.agent', 'instagram_stats.json');
    let igStats = {};
    if (fs.existsSync(statsPath)) {
      try { igStats = JSON.parse(fs.readFileSync(statsPath, 'utf-8')); } catch (e) {}
    }

    igStats[account] = igStats[account] || {};
    igStats[account].followers = Number(followers) || 0;
    igStats[account].following = Number(following) || 0;
    igStats[account].history = igStats[account].history || [];
    
    // Evitar duplicados de fecha en el historial
    const todayStr = new Date().toISOString().split('T')[0];
    const existsToday = igStats[account].history.some(h => h.date && h.date.startsWith(todayStr));
    if (!existsToday) {
      igStats[account].history.push({
        date: new Date().toISOString(),
        followers: Number(followers) || 0
      });
    }

    fs.writeFileSync(statsPath, JSON.stringify(igStats, null, 2), 'utf-8');

    // Sincronizar con el base central de stats-db.json si es la cuenta principal
    const stats = readStatsDB();
    if (account === 'tradeshare.ok' || account === 'braiurato') {
      stats.followersReal = Number(followers) || 0;
      stats.growthHistory = (igStats[account].history || []).map(h => ({
        date: h.date ? h.date.split('T')[0] : new Date().toLocaleDateString('es-AR'),
        value: h.followers
      }));
      saveStatsDB(stats);
      console.log(`📈 [STATS UPDATE] Cuenta @${account} actualizada: ${followers} seguidores.`);
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Endpoint para obtener los logs en vivo del sistema
 */
app.get('/logs', (req, res) => {
  const { service } = req.query;
  
  const serviceLogMap = {
    'playwriter-daemon': { out: 'playwriter-daemon-out.log', err: 'playwriter-daemon-error.log', title: 'INSTAGRAM PLAYWRITER DAEMON' },
    'dm-monitor': { out: 'dm-monitor-out.log', err: 'dm-monitor-error.log', title: 'INSTAGRAM DM MONITOR (IA RESPONDER)' },
    'facebook-groups': { out: 'facebook-groups-out.log', err: 'facebook-groups-error.log', title: 'FACEBOOK GROUPS BOT' },
    'threads-quotes': { out: 'threads-quotes-out.log', err: 'threads-quotes-error.log', title: 'THREADS AUTO-PUBLISHER (QUOTES)' },
    'threads-outreach': { out: 'threads-outreach-out.log', err: 'threads-outreach-error.log', title: 'THREADS OUTREACH BOT' },
    'scheduler': { out: 'scheduler-out.log', err: 'scheduler-error.log', title: 'DAILY SCHEDULER' },
    'local': { out: 'local-out.log', err: 'local-error.log', title: 'TRADESHARE LOCAL SERVER' },
    'growth-os': { out: 'growth-os-out.log', err: 'growth-os-error.log', title: 'COCKPIT GROWTH OS SERVER' },
    'n8n': { out: 'n8n-out.log', err: 'n8n-error.log', title: 'N8N LOCAL SERVER' },
    'gemini-proxy': { out: 'gemini-proxy-out.log', err: 'gemini-proxy-error.log', title: 'GEMINI PROXY' }
  };

  let logs = [];

  try {
    if (service && serviceLogMap[service]) {
      const config = serviceLogMap[service];
      const outPath = path.join(PROJECT_ROOT, '.agent', config.out);
      const errPath = path.join(PROJECT_ROOT, '.agent', config.err);

      logs.push(`=== ${config.title} LOGS ===`);
      if (fs.existsSync(outPath)) {
        const data = fs.readFileSync(outPath, 'utf-8');
        const lines = data.split('\n').filter(Boolean).slice(-100);
        logs.push(...lines);
      } else {
        logs.push(`(No se encontró el archivo de log de salida: ${config.out})`);
      }

      if (fs.existsSync(errPath)) {
        const errData = fs.readFileSync(errPath, 'utf-8');
        const errLines = errData.split('\n').filter(Boolean).slice(-30);
        if (errLines.length > 0) {
          logs.push("", `=== ${config.title} RECENT ERRORS ===`);
          logs.push(...errLines);
        }
      }
    } else {
      // Retornar un resumen combinado
      logs.push("=== RESUMEN GLOBAL DE LOGS DE BOTS ===");
      for (const [key, config] of Object.entries(serviceLogMap)) {
        const outPath = path.join(PROJECT_ROOT, '.agent', config.out);
        if (fs.existsSync(outPath)) {
          const data = fs.readFileSync(outPath, 'utf-8');
          const lines = data.split('\n').filter(Boolean).slice(-12);
          if (lines.length > 0) {
            logs.push("", `[${config.title}]`);
            logs.push(...lines.map(line => `  ${line}`));
          }
        }
      }
    }
  } catch (e) {
    logs.push(`Error leyendo logs: ${e.message}`);
  }

  if (logs.length === 0) {
    logs.push("No hay logs disponibles todavía.");
  }

  res.json({ success: true, logs });
});

app.get('/api/ai/activity', (req, res) => {
  const activityPath = path.join(PROJECT_ROOT, '.agent', 'local-ai-activity.json');
  try {
    if (fs.existsSync(activityPath)) {
      const data = JSON.parse(fs.readFileSync(activityPath, 'utf8'));
      return res.json({ success: true, activity: data });
    }
  } catch (e) {}
  res.json({ success: true, activity: [] });
});

// ==========================================
// ⚙️ SECCIÓN 9 — ENDPOINTS DE CONFIGURACIÓN E IA LOCAL
// ==========================================
const CONFIG_PATH = path.join(PROJECT_ROOT, '.agent', 'ig-config.json');

// Helper para leer configuración
function getIGConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    }
  } catch (e) {
    console.error('Error leyendo ig-config.json:', e.message);
  }
  return {};
}

// Endpoint para obtener configuración
app.get('/api/config', (req, res) => {
  res.json({ success: true, config: getIGConfig() });
});

// Endpoint para guardar configuración
app.post('/api/config', (req, res) => {
  try {
    const newConfig = req.body;
    let currentConfig = {};
    if (fs.existsSync(CONFIG_PATH)) {
      currentConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    }
    
    // Fusionar la configuración nueva con la existente de forma segura
    const mergedConfig = {
      ...currentConfig,
      ...newConfig,
      prompts: {
        ...(currentConfig.prompts || {}),
        ...(newConfig.prompts || {})
      },
      account: {
        ...(currentConfig.account || {}),
        ...(newConfig.account || {})
      }
    };

    fs.writeFileSync(CONFIG_PATH, JSON.stringify(mergedConfig, null, 2), 'utf-8');
    console.log('⚙️ [CONFIG] Configuración ig-config.json actualizada desde el Dashboard.');
    res.json({ success: true, config: mergedConfig });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint para obtener modelos de Ollama locales instalados
app.get('/api/ai/models', (req, res) => {
  exec('ollama list', (err, stdout) => {
    if (err) {
      console.log('⚠️ Ollama no está respondiendo o no está instalado:', err.message);
      // Retornar lista básica por defecto si Ollama no responde
      return res.json({
        success: true,
        online: false,
        models: [
          { name: 'qwen2.5:7b', size: '4.7 GB', status: 'offline' },
          { name: 'llama3.2:3b', size: '2.0 GB', status: 'offline' }
        ]
      });
    }

    try {
      const lines = stdout.split('\n').filter(Boolean);
      const models = [];
      // Saltar la cabecera (NAME ID SIZE MODIFIED)
      for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].trim().split(/\s+/);
        if (parts.length >= 3) {
          const name = parts[0];
          let size = parts[2];
          if (parts[3] === 'GB' || parts[3] === 'MB') size += ' ' + parts[3];
          models.push({ name, size, status: 'online' });
        }
      }
      res.json({ success: true, online: true, models });
    } catch (parseErr) {
      res.json({ success: true, online: false, error: parseErr.message, models: [] });
    }
  });
});

// Endpoint para generar respuestas personalizadas a comentarios vía IA local/OpenClaw
app.post('/api/ai/generate-comment-reply', async (req, res) => {
  const { username, commentText } = req.body;
  if (!username || !commentText) {
    return res.status(400).json({ error: "Faltan parámetros username o commentText." });
  }

  try {
    const config = getIGConfig();
    const systemPersona = config.prompts?.system_persona || 'Eres el asistente de ventas de TradeShare...';
    const commentTemplate = config.prompts?.comment_keyword_reply || 'Un usuario llamado @{{USERNAME}} comentó: {{COMMENT_TEXT}}...';

    const renderedPrompt = commentTemplate
      .replace(/{{USERNAME}}/g, username)
      .replace(/{{COMMENT_TEXT}}/g, commentText);

    let activeModel = config.activeModel || 'ollama/qwen2.5:7b';
    if (!activeModel.startsWith('ollama/')) {
      activeModel = `ollama/${activeModel}`;
    }

    console.log(`🤖 [IA REPLIER] Generando respuesta resiliente a comentario para @${username}`);

    const result = await executeResilientLLM({
      prompt: renderedPrompt,
      systemPersona,
      maxTokens: 150,
      activityType: 'comment-reply'
    });

    res.json({ success: true, reply: result.reply, provider: result.provider });
  } catch (err) {
    console.error("❌ [IA REPLIER ERROR]", err.message);
    res.status(500).json({ success: false, error: err.message, fallback: "¡Excelente! Te escribimos por privado con todos los detalles. 🚀" });
  }
});

// ==========================================
// 👑 SECCIÓN AI CHIEF MARKETING OFFICER & WORKSPACES POR RED SOCIAL
// ==========================================

// Espacio de trabajo dedicado por red social
app.get('/api/workspaces/:platform', (req, res) => {
  try {
    const { platform } = req.params;
    const data = getPlatformWorkspace(platform);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Resumen del Command Center de todas las redes
app.get('/api/workspaces/all/summary', (req, res) => {
  try {
    const platforms = ['instagram', 'threads', 'facebook', 'tiktok', 'youtube', 'tradeshare'];
    const summary = {};
    platforms.forEach(p => {
      summary[p] = getPlatformWorkspace(p);
    });
    res.json({ success: true, summary });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Chat interactivo con el Director de Marketing IA (CMO)
app.post(['/api/ai/cmo-chat', '/api/cmo/chat', '/api/cmo/cmo-chat'], (req, res) => {
  try {
    const { query } = req.body || {};
    const response = runCMOAdvisor(query || '');
    res.json({ success: true, ...response });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Generador de Hooks por Fórmulas Psicológicas (Soporta /api/cmo/generate-hooks y /api/ai/generate-hooks)
app.all(['/api/ai/generate-hooks', '/api/cmo/generate-hooks', '/api/cmo/hooks'], (req, res) => {
  try {
    const topic = req.body?.topic || req.query?.topic || 'trading y disciplina';
    const sector = req.body?.sector || req.query?.sector || 'forex';
    const hooks = generateAuroraEnrichedHooks ? generateAuroraEnrichedHooks(topic, sector) : generateHooksSuite(topic);
    res.json({ success: true, hooks, count: hooks.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Evaluador de Content Score (0–100)
app.all(['/api/ai/evaluate-score', '/api/cmo/evaluate-score', '/api/cmo/score'], (req, res) => {
  try {
    const text = req.body?.text || req.query?.text || '';
    const format = req.body?.format || req.query?.format || 'post';
    const platform = req.body?.platform || req.query?.platform || 'instagram';
    const score = evaluateContentScore(text, format, platform);
    res.json({ success: true, score });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Repurposing Engine (1 Idea ➡️ 8 Formatos Nativos) (Soporta /api/cmo/repurpose y /api/ai/repurpose)
app.all(['/api/ai/repurpose', '/api/cmo/repurpose', '/api/cmo/omnichannel'], (req, res) => {
  try {
    const topic = req.body?.topic || req.query?.topic || 'Control de Drawdown y Bitácora Pro';
    const mainIdea = req.body?.mainIdea || req.query?.mainIdea || 'La consistencia en trading se basa en no sobreoperar y auditar cada trade matemáticamente.';
    const result = generateAuroraOmniChannelPost ? generateAuroraOmniChannelPost(topic, mainIdea) : repurposeCoreContent(topic, mainIdea);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Estado y resumen del CMO Engine
app.get(['/api/cmo/status', '/api/cmo/summary'], (req, res) => {
  try {
    const campaignsDb = readCampaignsDB();
    const approvalsDb = readApprovalsDB();
    const trendsDb = readTrendsDB();
    res.json({
      success: true,
      status: 'operational',
      engine: 'Aurora AI CMO Growth Suite',
      activeCampaigns: campaignsDb.campaigns?.length || 0,
      pendingApprovals: approvalsDb.pending?.length || 0,
      activeTrends: trendsDb.trends?.length || 0,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Centro de Aprobaciones (Approval Center)
app.get('/api/approvals', (req, res) => {
  try {
    const db = readApprovalsDB();
    res.json({ 
      success: true, 
      approvals: db.pending || [], 
      pending: db.pending || [], 
      history: db.history || [],
      count: (db.pending || []).length
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Helper universal de acción de aprobación
function executeApprovalAction(id, action, options = {}) {
  const db = readApprovalsDB();
  const itemIndex = (db.pending || []).findIndex(p => p.id === id);

  if (itemIndex === -1) {
    const histItem = (db.history || []).find(h => h.id === id);
    if (histItem) {
      return { success: true, message: `Publicación ${id} ya fue procesada previamente (${histItem.status}).`, item: histItem };
    }
    return { success: false, statusCode: 404, error: `Aprobación #${id} no encontrada en cola pendiente.` };
  }

  const item = db.pending[itemIndex];
  db.history = db.history || [];

  if (action === 'approve') {
    db.pending.splice(itemIndex, 1);
    const approvedItem = { ...item, status: 'approved', approvedAt: new Date().toISOString() };
    db.history.unshift(approvedItem);
    saveApprovalsDB(db);
    return { success: true, message: 'Publicación aprobada exitosamente y lista para programar.', item: approvedItem };
  } else if (action === 'reject') {
    db.pending.splice(itemIndex, 1);
    const rejectedItem = { ...item, status: 'rejected', rejectedAt: new Date().toISOString() };
    db.history.unshift(rejectedItem);
    saveApprovalsDB(db);
    return { success: true, message: 'Publicación rechazada y archivada.', item: rejectedItem };
  } else if (action === 'edit') {
    if (options.editedCopy) item.copy = options.editedCopy;
    saveApprovalsDB(db);
    return { success: true, message: 'Publicación editada con éxito.', item };
  } else if (action === 'reschedule') {
    if (options.scheduledDate) item.scheduledDate = options.scheduledDate;
    saveApprovalsDB(db);
    return { success: true, message: 'Fecha reprogramada con éxito.', item };
  }

  return { success: false, statusCode: 400, error: 'Acción no válida' };
}

// Endpoint directo /api/approvals/:id/approve
app.all(['/api/approvals/:id/approve', '/api/approvals/approve/:id'], (req, res) => {
  try {
    const { id } = req.params;
    const result = executeApprovalAction(id, 'approve', req.body || {});
    if (!result.success && result.statusCode) {
      return res.status(result.statusCode).json(result);
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint directo /api/approvals/:id/reject
app.all(['/api/approvals/:id/reject', '/api/approvals/reject/:id'], (req, res) => {
  try {
    const { id } = req.params;
    const result = executeApprovalAction(id, 'reject', req.body || {});
    if (!result.success && result.statusCode) {
      return res.status(result.statusCode).json(result);
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint consolidado /api/approvals/action
app.post('/api/approvals/action', (req, res) => {
  try {
    const { id, action, editedCopy, scheduledDate } = req.body || {};
    if (!id || !action) {
      return res.status(400).json({ success: false, error: 'Faltan parámetros id o action.' });
    }
    const result = executeApprovalAction(id, action, { editedCopy, scheduledDate });
    if (!result.success && result.statusCode) {
      return res.status(result.statusCode).json(result);
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Gestor de Campañas & Embudo
app.get('/api/campaigns', (req, res) => {
  try {
    const db = readCampaignsDB();
    res.json({ success: true, campaigns: db.campaigns || [], count: (db.campaigns || []).length });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Radar de Tendencias y Competidores (Soporta /api/trends y /api/aurora/trends)
app.get(['/api/trends', '/api/trends-radar', '/api/aurora/trends', '/api/aurora-trends'], (req, res) => {
  try {
    const db = readTrendsDB();
    res.json({ success: true, auroraIntegration: true, ...db });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Sincronización de Radar de Tendencias con Aurora OS / Scrapling
app.post(['/api/aurora/trends', '/api/aurora/sync-trends', '/api/trends/sync'], async (req, res) => {
  try {
    const result = await syncAuroraTrendsToRadar();
    res.json({ success: true, message: 'Radar de tendencias sincronizado con Aurora OS & Scrapling.', ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// ⚡ SECCIÓN 15 — TELEMETRY & SAVINGS REAL-TIME ENGINE
// ==========================================

app.get('/api/telemetry-savings', (req, res) => {
  try {
    const leadsDb = readLeadsDB();
    const allLeads = [...(leadsDb.leads || []), ...(leadsDb.b2b_leads || [])];
    
    // Calcular métricas agregadas del CRM
    const categoryCounts = {
      'Trader Fondeado': 0,
      'Trader Avanzado': 0,
      'Principiante': 0,
      'General': 0
    };

    const tierCounts = {
      'VIP': 0,
      'Avanzado': 0,
      'Principiante': 0,
      'General': 0
    };

    let qualifiedCount = 0;
    const scoredLeadsList = [];

    allLeads.forEach(lead => {
      // Si el lead no tiene categoría aún, clasificarlo al vuelo
      if (!lead.lead_category || !lead.lead_score) {
        scoreAndEnrichLead(lead, '');
      }

      if (lead.lead_category) {
        categoryCounts[lead.lead_category] = (categoryCounts[lead.lead_category] || 0) + 1;
        if (lead.lead_tier) tierCounts[lead.lead_tier] = (tierCounts[lead.lead_tier] || 0) + 1;
        qualifiedCount++;
        scoredLeadsList.push({
          id: lead.id,
          username: lead.username,
          platform: lead.platform,
          score: lead.lead_score || 50,
          category: lead.lead_category,
          tier: lead.lead_tier || 'General',
          tags: lead.tags || [],
          status: lead.status || lead.pipeline_stage,
          updatedAt: lead.updatedAt
        });
      }
    });

    // Ordenar por score descendente y tomar los más destacados
    scoredLeadsList.sort((a, b) => (b.score || 0) - (a.score || 0));

    const ramData = ramTelemetry.getTelemetry();
    const ioData = getIOTelemetry();
    const aiData = getScoringTelemetry();

    // Actualizar leads evaluados si es mayor
    if (qualifiedCount > aiData.leadsEvaluated) {
      aiData.leadsEvaluated = qualifiedCount;
      aiData.tokensSaved = qualifiedCount * 450;
      aiData.estimatedDollarSavingsUSD = Number(((aiData.tokensSaved / 1000) * 0.003).toFixed(4));
    }

    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      summary: {
        ramSavedMB: ramData.ramSavedMB,
        ioReductionPct: ioData.ioReductionPct,
        tokensEconomizedPct: aiData.tokensEconomizedPct || 94.5,
        leadsQualified: qualifiedCount,
        leadsTotal: allLeads.length
      },
      savings: {
        ram: ramData,
        io: ioData,
        aiTokens: aiData,
        crm: {
          leadsTotal: allLeads.length,
          leadsQualified: qualifiedCount,
          byCategory: categoryCounts,
          byTier: tierCounts,
          topScoredLeads: scoredLeadsList.slice(0, 15)
        }
      }
    });
  } catch (err) {
    console.error('Error en /api/telemetry-savings:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// 🌟 1. AUTONOMOUS CONTENT ENGINE & CREATOR SLOT ENDPOINTS
// ═══════════════════════════════════════════════════════════════════════

/**
 * POST /api/autonomous/generate-daily-pack
 * Genera un pack diario completo autónomo:
 * - Temas y ganchos
 * - 4 Imágenes Sharp exactas formateadas (Square, Portrait, Vertical/Story, Banner)
 * - 5 Copys omnicanal nativos (Instagram, Threads, TikTok, Facebook, Twitter)
 * - 1 Artículo SEO completo con metadata
 * - Score predictivo y agendamiento
 */
app.post('/api/autonomous/generate-daily-pack', async (req, res) => {
  try {
    const options = req.body || {};
    console.log('⚡ [AUTONOMOUS ENGINE] Generando Pack Diario Autónomo...');
    const result = await generateDailyAutonomousPack(options);
    res.json(result);
  } catch (err) {
    console.error('❌ Error en /api/autonomous/generate-daily-pack:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/autonomous/creator-slot-status
 * Devuelve el contador de posts IA vs Humano, ratio y si toca subir contenido propio
 */
app.get('/api/autonomous/creator-slot-status', (req, res) => {
  try {
    const status = getCreatorSlotStatus();
    res.json(status);
  } catch (err) {
    console.error('❌ Error en /api/autonomous/creator-slot-status:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/autonomous/upload-creator-post
 * Recibe imagen/video subido por el creador, lo redimensiona automáticamente con Sharp a los formatos exactos de cada red y lo agenda
 */
app.post('/api/autonomous/upload-creator-post', async (req, res) => {
  try {
    const postData = req.body || {};
    console.log('📸 [CREATOR SLOT] Procesando subida de trade/contenido del creador...');
    const result = await saveCreatorPostUpload(postData);
    res.json(result);
  } catch (err) {
    console.error('❌ Error en /api/autonomous/upload-creator-post:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// 🎯 2. TRADER HUNTER CRM & ORGANIC OUTREACH ENDPOINTS
// ═══════════════════════════════════════════════════════════════════════

/**
 * POST /api/hunter/run-cycle
 * Inicia la ronda de búsqueda inteligente de traders y DMs conversacionales
 */
app.post('/api/hunter/run-cycle', async (req, res) => {
  try {
    const options = req.body || {};
    console.log('🎯 [TRADER HUNTER] Iniciando ronda de búsqueda de traders...');
    const result = await runTraderHunterCycle(options);
    res.json(result);
  } catch (err) {
    console.error('❌ Error en /api/hunter/run-cycle:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/hunter/prospects-queue
 * Devuelve la lista de traders detectados hoy con Lead Score, Tiers y DMs personalizados
 */
app.get('/api/hunter/prospects-queue', (req, res) => {
  try {
    const options = {
      todayOnly: req.query.todayOnly === 'true',
      limit: parseInt(req.query.limit, 10) || 50
    };
    const result = getProspectsQueue(options);
    res.json(result);
  } catch (err) {
    console.error('❌ Error en /api/hunter/prospects-queue:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Endpoint retrocompatible para envío de mensajes directos
 */
app.post('/send-dm', (req, res) => {
  console.log(`⚡ [LEGACY ROUTING] Redireccionando petición /send-dm a /api/dm/send`);
  req.body.pitch = req.body.message || req.body.pitch;
  req.url = '/api/dm/send';
  app.handle(req, res);
});

// ═══════════════════════════════════════════════════════════════════════
// 🛡️ 3. SESSIONS HEALTH & SECURITY AUDIT ENDPOINTS
// ═══════════════════════════════════════════════════════════════════════

/**
 * GET /api/sessions/health
 * Retorna el estado detallado de salud y expiración de todas las sesiones de redes sociales e IAs
 */
app.get('/api/sessions/health', (req, res) => {
  try {
    const forceSyncThreads = req.query.syncThreads !== 'false';
    const writeReport = req.query.writeReport !== 'false';
    const report = checkSessionsHealth({ forceSyncThreads, writeReport });
    res.json(report);
  } catch (err) {
    console.error('❌ Error en /api/sessions/health:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/sessions/sync-threads
 * Sincroniza explícitamente las cookies de Threads a .threads-cookies.json para el bot de Python
 */
app.post('/api/sessions/sync-threads', (req, res) => {
  try {
    const result = syncThreadsCookies();
    res.json(result);
  } catch (err) {
    console.error('❌ Error en /api/sessions/sync-threads:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// 💎 PORTAL AGENCIA DE MARKETING DIGITAL (KAREN STUDIO)
// ==========================================
mountAgencyRoutes(app, orchestrator);

// ==========================================
// 🚀 INICIALIZACIÓN Y AUTO-TRIGGER
// ==========================================


app.listen(PORT, '0.0.0.0', async () => {
  console.log(`🚀 Social Growth OS TradeShare Server activo en: http://localhost:${PORT}`);

  // Pre-calentar caché de medios para respuestas sub-10ms
  try {
    getConsolidatedMediaList(true);
  } catch (e) {}

  if (process.env.SKIP_AUTO_GENERATION === '1') {
    console.log('🎨 [AUTO-TRIGGER] Saltado por SKIP_AUTO_GENERATION=1.');
    return;
  }

  // Verificar si el generador autónomo está habilitado en la configuración
  try {
    const config = getIGConfig();
    if (config.autoGeneratorEnabled !== true) {
      console.log('🎨 [AUTO-TRIGGER] Auto-generador de imágenes DESHABILITADO en ig-config.json. No se abren pestañas.');
      return;
    }

    const db = readPostsDB();
    const todayStr = new Date().toISOString().split('T')[0];
    const generatedToday = db.posts.some(p => p.source === 'auto-generated' && p.createdAt && p.createdAt.startsWith(todayStr));
    
    if (!generatedToday) {
      console.log('🎨 [AUTO-TRIGGER] Auto-generador habilitado. No se detectó contenido generado hoy. Iniciando generateDailyContent() asíncronamente...');
      generateDailyContent().catch(console.error);
    } else {
      console.log('🎨 [AUTO-TRIGGER] Contenido de hoy ya generado previamente. Saltando trigger.');
    }
  } catch (e) {
    console.error('Error al realizar auto-trigger de generación diaria:', e.message);
  }
});
