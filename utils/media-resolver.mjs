import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');
const AUTOMATIZACION_DIR = path.resolve(__dirname, '..');

// Directorios canónicos del ecosistema TradeShare & Aurora OS
export const MEDIA_DIRS = {
  root: ROOT,
  public: path.join(ROOT, 'public'),
  feed: path.join(ROOT, 'public', 'images', 'feed'),
  historias: path.join(ROOT, 'public', 'images', 'historias'),
  creator: path.join(ROOT, 'public', 'images', 'creator'),
  studio: path.join(AUTOMATIZACION_DIR, 'media', 'studio'),
  publicStudio: path.join(ROOT, 'public', 'images', 'studio'),
  generatedPosts: path.join(ROOT, 'public', 'generated_posts'),
  videos: path.join(ROOT, 'public', 'videos'),
  mediaVideos: path.join(AUTOMATIZACION_DIR, 'media', 'videos'),
  media: path.join(AUTOMATIZACION_DIR, 'media'),
  fallbackLogo: path.join(ROOT, 'public', 'logo.png'),
  fallbackAstronaut: path.join(ROOT, 'public', 'astronaut.png')
};

// Asegurar que existan los directorios clave
try {
  [MEDIA_DIRS.feed, MEDIA_DIRS.historias, MEDIA_DIRS.creator, MEDIA_DIRS.studio, MEDIA_DIRS.publicStudio, MEDIA_DIRS.generatedPosts, MEDIA_DIRS.videos, MEDIA_DIRS.mediaVideos].forEach(dir => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
} catch (e) {
  // Silencioso en caso de permisos o entornos restringidos
}

/**
 * Normaliza y mapea el ratio preferido
 */
function normalizeRatio(ratio) {
  if (!ratio) return 'square';
  const r = String(ratio).toLowerCase();
  if (['portrait', '4:5', 'feed_portrait', 'feed', 'ig_feed', 'feed_post'].includes(r)) return 'portrait';
  if (['vertical', '9:16', 'story', 'stories', 'ig_story', 'reel', 'reels', 'ig_reel', 'tiktok', 'shorts', 'youtube_shorts', 'vertical_story_reel'].includes(r)) return 'vertical';
  if (['horizontal', '16:9', 'banner', 'web', 'seo', 'web_seo_og', 'facebook', 'fb', 'twitter', 'threads_banner'].includes(r)) return 'horizontal';
  return 'square'; // 1:1, square, feed_square, default
}

/**
 * Extrae el valor raw del asset desde un objeto complejo o string
 */
function extractRawMediaValue(imagePathOrObj, preferredRatio = 'square') {
  if (!imagePathOrObj) return '';
  
  if (typeof imagePathOrObj === 'string') {
    return imagePathOrObj.trim();
  }

  if (Array.isArray(imagePathOrObj)) {
    if (imagePathOrObj.length === 0) return '';
    return extractRawMediaValue(imagePathOrObj[0], preferredRatio);
  }

  if (typeof imagePathOrObj === 'object') {
    // Si viene dentro de un post con .images o .formats
    const formats = imagePathOrObj.images || imagePathOrObj.formats || imagePathOrObj.exportedFiles || imagePathOrObj;
    const normRatio = normalizeRatio(preferredRatio);

    const candidatesByRatio = {
      portrait: ['portrait', 'feed_portrait', 'square', 'feed_square', 'horizontal', 'web_seo_og', 'vertical', 'vertical_story_reel'],
      vertical: ['vertical', 'vertical_story_reel', 'story', 'historias', 'portrait', 'feed_portrait', 'square', 'feed_square'],
      horizontal: ['horizontal', 'web_seo_og', 'banner', 'square', 'feed_square', 'portrait', 'feed_portrait'],
      square: ['square', 'feed_square', 'portrait', 'feed_portrait', 'horizontal', 'web_seo_og', 'vertical', 'vertical_story_reel']
    };

    const keysToCheck = candidatesByRatio[normRatio] || candidatesByRatio.square;

    for (const key of keysToCheck) {
      if (formats[key]) {
        const val = formats[key];
        if (typeof val === 'string') return val;
        if (typeof val === 'object' && val !== null) {
          if (val.filePath) return val.filePath;
          if (val.filepath) return val.filepath;
          if (val.url) return val.url;
          if (val.fileName) return val.fileName;
          if (val.filename) return val.filename;
        }
      }
    }

    // Probar propiedades directas del post
    if (imagePathOrObj.filepath) return imagePathOrObj.filepath;
    if (imagePathOrObj.filePath) return imagePathOrObj.filePath;
    if (imagePathOrObj.filename) return imagePathOrObj.filename;
    if (imagePathOrObj.fileName) return imagePathOrObj.fileName;
    if (imagePathOrObj.serveUrl) return imagePathOrObj.serveUrl;
    if (imagePathOrObj.imagenUrl) return imagePathOrObj.imagenUrl;
    if (imagePathOrObj.imagen) return imagePathOrObj.imagen;
    if (imagePathOrObj.image) return imagePathOrObj.image;
    if (imagePathOrObj.url) return imagePathOrObj.url;
  }

  return '';
}

/**
 * Resuelve cualquier ruta web, relativa o local en una ruta ABSOLUTA válida en disco fs.
 * Si el archivo no existe, aplica búsqueda multi-directorio y fallback robusto.
 * 
 * @param {string|object|Array} imagePathOrObj - Ruta o payload con formatos (1:1, 4:5, 9:16, 16:9)
 * @param {string} [preferredRatio='square'] - Ratio preferido para bots ('portrait' para IG Feed, 'vertical' para Stories/Reels, 'horizontal' para FB/Web)
 * @param {object} [options={}] - Opciones adicionales (allowFallback, strict, targetFolder)
 * @returns {string} Ruta absoluta verificada en disco
 */
export function resolveMediaAbsolutePath(imagePathOrObj, preferredRatio = 'square', options = {}) {
  const { allowFallback = true, strict = false } = options;
  const rawValue = extractRawMediaValue(imagePathOrObj, preferredRatio);

  if (!rawValue) {
    if (allowFallback) return getSafeFallbackDiskPath();
    return '';
  }

  // Si es una URL http/https local
  let cleanPath = rawValue.split('?')[0].split('#')[0].trim();
  if (cleanPath.startsWith('http://') || cleanPath.startsWith('https://')) {
    try {
      const parsedUrl = new URL(cleanPath);
      // Si apunta al host local o localhost/tradeshare
      if (parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1' || parsedUrl.pathname) {
        cleanPath = parsedUrl.pathname;
      }
    } catch {
      // Dejar intacto si no es parseable
    }
  }

  // 1. Probar ruta directa si es absoluta
  if (path.isAbsolute(cleanPath) && fs.existsSync(cleanPath)) {
    return path.resolve(cleanPath);
  }

  // 2. Probar resolución basada en prefijos de URL web conocidos
  const prefixMappings = [
    { prefix: '/images/feed/', baseDir: MEDIA_DIRS.feed },
    { prefix: '/images/historias/', baseDir: MEDIA_DIRS.historias },
    { prefix: '/images/creator/', baseDir: MEDIA_DIRS.creator },
    { prefix: '/images/studio/', baseDir: MEDIA_DIRS.studio },
    { prefix: '/media/studio/', baseDir: MEDIA_DIRS.studio },
    { prefix: '/media/videos/', baseDir: MEDIA_DIRS.mediaVideos },
    { prefix: '/videos/', baseDir: MEDIA_DIRS.videos },
    { prefix: '/generated_posts/', baseDir: MEDIA_DIRS.generatedPosts },
    { prefix: '/media/', baseDir: MEDIA_DIRS.media },
    { prefix: '/images/', baseDir: path.join(ROOT, 'public', 'images') },
    { prefix: '/', baseDir: MEDIA_DIRS.public }
  ];

  for (const { prefix, baseDir } of prefixMappings) {
    if (cleanPath.startsWith(prefix)) {
      const subPath = cleanPath.substring(prefix.length);
      const testPath = path.join(baseDir, subPath);
      if (fs.existsSync(testPath)) {
        return path.resolve(testPath);
      }
    }
  }

  // 3. Probar relativo a ROOT y AUTOMATIZACION_DIR
  const testRoot = path.resolve(ROOT, cleanPath.replace(/^\.?\//, ''));
  if (fs.existsSync(testRoot)) return testRoot;

  const testPublic = path.resolve(MEDIA_DIRS.public, cleanPath.replace(/^\.?\//, ''));
  if (fs.existsSync(testPublic)) return testPublic;

  const testAuto = path.resolve(AUTOMATIZACION_DIR, cleanPath.replace(/^\.?\//, ''));
  if (fs.existsSync(testAuto)) return testAuto;

  // 4. Búsqueda profunda por basename en todos los depósitos de medios
  const baseName = path.basename(cleanPath);
  if (baseName) {
    const searchDirs = [
      MEDIA_DIRS.feed,
      MEDIA_DIRS.historias,
      MEDIA_DIRS.studio,
      MEDIA_DIRS.creator,
      MEDIA_DIRS.publicStudio,
      MEDIA_DIRS.generatedPosts,
      MEDIA_DIRS.videos,
      MEDIA_DIRS.mediaVideos,
      path.join(ROOT, 'public', 'images'),
      MEDIA_DIRS.media,
      MEDIA_DIRS.public
    ];

    for (const sDir of searchDirs) {
      if (fs.existsSync(sDir)) {
        const candidate = path.join(sDir, baseName);
        if (fs.existsSync(candidate)) {
          return path.resolve(candidate);
        }
      }
    }
  }

  // 5. Si strict es true y no se encontró
  if (strict) {
    return '';
  }

  // 6. Fallback final garantizado
  if (allowFallback) {
    return getSafeFallbackDiskPath();
  }

  return cleanPath;
}

/**
 * Retorna la URL pública de servicio web para el cliente (navegador/frontend)
 */
export function resolveMediaPublicUrl(imagePathOrObj, preferredRatio = 'square') {
  const rawValue = extractRawMediaValue(imagePathOrObj, preferredRatio);
  if (!rawValue) return '/logo.png';

  if (rawValue.startsWith('http://') || rawValue.startsWith('https://')) {
    return rawValue;
  }

  let clean = rawValue.split('?')[0].trim();

  // Si ya es un path público web válido
  if (clean.startsWith('/images/') || clean.startsWith('/media/') || clean.startsWith('/videos/') || clean.startsWith('/generated_posts/')) {
    return clean;
  }

  // Si es un path de disco, convertir a url pública
  const absPath = resolveMediaAbsolutePath(clean, preferredRatio, { allowFallback: false });
  if (absPath && fs.existsSync(absPath)) {
    if (absPath.startsWith(MEDIA_DIRS.feed)) {
      return `/images/feed/${path.basename(absPath)}`;
    }
    if (absPath.startsWith(MEDIA_DIRS.historias)) {
      return `/images/historias/${path.basename(absPath)}`;
    }
    if (absPath.startsWith(MEDIA_DIRS.creator)) {
      return `/images/creator/${path.basename(absPath)}`;
    }
    if (absPath.startsWith(MEDIA_DIRS.studio)) {
      return `/media/studio/${path.basename(absPath)}`;
    }
    if (absPath.startsWith(MEDIA_DIRS.mediaVideos)) {
      return `/media/videos/${path.basename(absPath)}`;
    }
    if (absPath.startsWith(MEDIA_DIRS.videos)) {
      return `/videos/${path.basename(absPath)}`;
    }
    if (absPath.startsWith(MEDIA_DIRS.generatedPosts)) {
      return `/generated_posts/${path.basename(absPath)}`;
    }
    if (absPath.startsWith(MEDIA_DIRS.public)) {
      return '/' + path.relative(MEDIA_DIRS.public, absPath).replace(/\\/g, '/');
    }
  }

  const base = path.basename(clean);
  if (base) {
    return `/images/feed/${base}`;
  }

  return '/logo.png';
}

/**
 * Obtiene el mapa completo de variantes de Aspect Ratio (1:1, 4:5, 9:16, 16:9)
 */
export function getMediaAspectRatioVariants(imagePathOrObj) {
  const ratios = ['square', 'portrait', 'vertical', 'horizontal'];
  const variants = {};

  ratios.forEach(ratio => {
    const absPath = resolveMediaAbsolutePath(imagePathOrObj, ratio, { allowFallback: false, strict: true });
    const exists = Boolean(absPath && fs.existsSync(absPath));
    const webUrl = exists ? resolveMediaPublicUrl(absPath, ratio) : resolveMediaPublicUrl(imagePathOrObj, ratio);

    variants[ratio] = {
      ratio,
      label: getRatioLabel(ratio),
      aspectRatioCss: getRatioCss(ratio),
      diskPath: absPath || '',
      webUrl: webUrl || '/logo.png',
      exists
    };
  });

  return variants;
}

function getRatioLabel(ratio) {
  switch (ratio) {
    case 'square': return '1:1 Cuadrado';
    case 'portrait': return '4:5 Portrait IG';
    case 'vertical': return '9:16 Vertical Story/Reel';
    case 'horizontal': return '16:9 Banner Web/FB';
    default: return ratio;
  }
}

function getRatioCss(ratio) {
  switch (ratio) {
    case 'square': return '1 / 1';
    case 'portrait': return '4 / 5';
    case 'vertical': return '9 / 16';
    case 'horizontal': return '16 / 9';
    default: return '1 / 1';
  }
}

/**
 * Retorna un fallback absoluto válido en disco que garantizadamente existe
 */
export function getSafeFallbackDiskPath() {
  if (fs.existsSync(MEDIA_DIRS.fallbackLogo)) {
    return MEDIA_DIRS.fallbackLogo;
  }
  if (fs.existsSync(MEDIA_DIRS.fallbackAstronaut)) {
    return MEDIA_DIRS.fallbackAstronaut;
  }

  // Buscar primer archivo en feed
  if (fs.existsSync(MEDIA_DIRS.feed)) {
    const feedFiles = fs.readdirSync(MEDIA_DIRS.feed).filter(f => /\.(png|jpg|jpeg|webp)$/i.test(f));
    if (feedFiles.length > 0) {
      return path.join(MEDIA_DIRS.feed, feedFiles[0]);
    }
  }

  // Buscar en studio
  if (fs.existsSync(MEDIA_DIRS.studio)) {
    const studioFiles = fs.readdirSync(MEDIA_DIRS.studio).filter(f => /\.(png|jpg|jpeg|webp)$/i.test(f));
    if (studioFiles.length > 0) {
      return path.join(MEDIA_DIRS.studio, studioFiles[0]);
    }
  }

  return MEDIA_DIRS.fallbackLogo;
}

/**
 * Asegura que un archivo esté copiado en una carpeta servible de public/ y retorna su URL
 */
export function ensurePublicMediaCopy(sourcePath, targetFolder = 'feed') {
  const absSrc = resolveMediaAbsolutePath(sourcePath, 'square', { allowFallback: false });
  if (!absSrc || !fs.existsSync(absSrc)) {
    return '/logo.png';
  }

  const baseName = path.basename(absSrc);
  const targetDir = targetFolder === 'historias' ? MEDIA_DIRS.historias : (targetFolder === 'creator' ? MEDIA_DIRS.creator : MEDIA_DIRS.feed);
  
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const destPath = path.join(targetDir, baseName);
  if (path.resolve(absSrc) !== path.resolve(destPath)) {
    try {
      fs.copyFileSync(absSrc, destPath);
    } catch (e) {
      console.warn(`[MEDIA RESOLVER] Error copiando a ${destPath}:`, e.message);
    }
  }

  return targetFolder === 'historias' ? `/images/historias/${baseName}` : (targetFolder === 'creator' ? `/images/creator/${baseName}` : `/images/feed/${baseName}`);
}

export default {
  MEDIA_DIRS,
  resolveMediaAbsolutePath,
  resolveMediaPublicUrl,
  getMediaAspectRatioVariants,
  getSafeFallbackDiskPath,
  ensurePublicMediaCopy
};
