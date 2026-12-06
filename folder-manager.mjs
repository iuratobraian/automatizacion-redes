/**
 * folder-manager.mjs — TradeShare & Aurora OS Sector Folder Manager
 * ═════════════════════════════════════════════════════════════════════════════════════
 * Permite explorar, abrir en el sistema operativo nativo (Linux, Windows, Mac),
 * listar, subir y eliminar archivos de cada sector de contenido:
 *
 * 1. 🖼️ Feed (Imágenes Cuadradas / 4:5 para Instagram Feed & Facebook)
 * 2. 📱 Historias (Formato 9:16 Vertical para Stories de Instagram)
 * 3. 🎬 Videos (Videos .mp4 / .mov para Reels, TikTok, YouTube Shorts y FB)
 * 4. 🎨 Estudio (Creaciones y composiciones exportadas del Estudio Visual)
 * 5. 📸 Trade Propio / Creador (Capturas y operaciones de la comunidad)
 * 6. 🤖 Posts Generados IA (Borradores y posts de los generadores)
 * 7. ⚙️ BBDD & Agente (.agent con posts-db.json, cookies, sesiones)
 * ═════════════════════════════════════════════════════════════════════════════════════
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { exec } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { MEDIA_DIRS } from './utils/media-resolver.mjs';

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const homedir = os.homedir();

export const SECTORS_DEFINITION = {
  feed: {
    id: 'feed',
    name: 'Feed (Imágenes Cuadradas / 4:5)',
    icon: '🖼️',
    description: 'Imágenes optimizadas para el Feed de Instagram, Facebook y TradeShare. Ratios 1:1 y 4:5.',
    primaryPath: MEDIA_DIRS.feed,
    desktopPath: path.join(homedir, 'Escritorio', 'media', 'feed'),
    acceptedTypes: ['.png', '.jpg', '.jpeg', '.webp'],
    mediaType: 'image',
    webPrefix: '/images/feed/'
  },
  historias: {
    id: 'historias',
    name: 'Historias / Stories (9:16)',
    icon: '📱',
    description: 'Imágenes verticales (1080x1920) para Stories de Instagram y estados diarios.',
    primaryPath: MEDIA_DIRS.historias,
    desktopPath: path.join(homedir, 'Escritorio', 'media', 'historias'),
    acceptedTypes: ['.png', '.jpg', '.jpeg', '.webp'],
    mediaType: 'image',
    webPrefix: '/images/historias/'
  },
  videos: {
    id: 'videos',
    name: 'Videos & Reels (Multi-Red)',
    icon: '🎬',
    description: 'Videos en formato MP4/MOV para Reels de Instagram, TikTok y YouTube Shorts.',
    primaryPath: MEDIA_DIRS.videos,
    desktopPath: path.join(homedir, 'Escritorio', 'media', 'videos'),
    secondaryPath: MEDIA_DIRS.mediaVideos,
    acceptedTypes: ['.mp4', '.mov', '.webm', '.mkv'],
    mediaType: 'video',
    webPrefix: '/videos/'
  },
  studio: {
    id: 'studio',
    name: 'Estudio & Diseños Exportados',
    icon: '🎨',
    description: 'Diseños creados por el Estudio Visual de TradeShare en los 4 formatos maestros.',
    primaryPath: MEDIA_DIRS.studio,
    desktopPath: null,
    acceptedTypes: ['.png', '.jpg', '.jpeg', '.webp'],
    mediaType: 'image',
    webPrefix: '/media/studio/'
  },
  creator: {
    id: 'creator',
    name: 'Trades Propios / Creador',
    icon: '📸',
    description: 'Capturas de trades reales subidas manualmente para dar prueba social y testimonios.',
    primaryPath: MEDIA_DIRS.creator,
    desktopPath: null,
    acceptedTypes: ['.png', '.jpg', '.jpeg', '.webp'],
    mediaType: 'image',
    webPrefix: '/images/creator/'
  },
  generated: {
    id: 'generated',
    name: 'Posts Generados con IA',
    icon: '🤖',
    description: 'Imágenes y piezas generadas por Gemini, ChatGPT, Ollama y Meta AI.',
    primaryPath: MEDIA_DIRS.generatedPosts,
    desktopPath: null,
    acceptedTypes: ['.png', '.jpg', '.jpeg', '.webp', '.json'],
    mediaType: 'mixed',
    webPrefix: '/generated_posts/'
  },
  agent: {
    id: 'agent',
    name: 'Bases de Datos & Cookies (.agent)',
    icon: '⚙️',
    description: 'Archivos JSON de configuración, posts-db, cookies de sesiones y analítica.',
    primaryPath: path.join(ROOT, '.agent'),
    desktopPath: null,
    acceptedTypes: ['.json', '.txt', '.log'],
    mediaType: 'data',
    webPrefix: null
  }
};

/**
 * Asegura la existencia de todas las carpetas de sectores
 */
export function ensureAllSectorFolders() {
  for (const sector of Object.values(SECTORS_DEFINITION)) {
    if (sector.primaryPath && !fs.existsSync(sector.primaryPath)) {
      try { fs.mkdirSync(sector.primaryPath, { recursive: true }); } catch {}
    }
    if (sector.desktopPath && !fs.existsSync(sector.desktopPath)) {
      try { fs.mkdirSync(sector.desktopPath, { recursive: true }); } catch {}
    }
  }
}

/**
 * Obtiene el resumen consolidado de todos los sectores para el Dashboard
 */
export function getSectorsOverview() {
  ensureAllSectorFolders();
  const result = [];

  for (const [key, sec] of Object.entries(SECTORS_DEFINITION)) {
    let count = 0;
    let totalBytes = 0;
    const pathsToCheck = [sec.primaryPath, sec.secondaryPath, sec.desktopPath].filter(Boolean);

    const existingPaths = [];
    for (const p of pathsToCheck) {
      if (fs.existsSync(p)) {
        existingPaths.push(p);
        try {
          const files = fs.readdirSync(p);
          for (const f of files) {
            const ext = path.extname(f).toLowerCase();
            if (sec.acceptedTypes.includes(ext)) {
              count++;
              try {
                const stat = fs.statSync(path.join(p, f));
                totalBytes += stat.size;
              } catch {}
            }
          }
        } catch {}
      }
    }

    result.push({
      id: sec.id,
      name: sec.name,
      icon: sec.icon,
      description: sec.description,
      primaryPath: sec.primaryPath,
      desktopPath: sec.desktopPath,
      activePath: existingPaths[0] || sec.primaryPath,
      fileCount: count,
      totalBytes,
      totalMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
      acceptedTypes: sec.acceptedTypes,
      mediaType: sec.mediaType,
      exists: existingPaths.length > 0
    });
  }

  return result;
}

/**
 * Abre la carpeta en el Explorador de Archivos del Sistema Operativo
 * Soporta Linux (xdg-open), Windows (explorer) y macOS (open)
 */
export async function openSectorInOS(sectorId) {
  const sector = SECTORS_DEFINITION[sectorId];
  if (!sector) {
    throw new Error(`Sector no reconocido: ${sectorId}`);
  }

  // Priorizar la ruta que exista en disco
  let targetPath = sector.primaryPath;
  if (!fs.existsSync(targetPath) && sector.desktopPath && fs.existsSync(sector.desktopPath)) {
    targetPath = sector.desktopPath;
  }

  // Crear la carpeta si no existe
  if (!fs.existsSync(targetPath)) {
    fs.mkdirSync(targetPath, { recursive: true });
  }

  const platform = os.platform();
  let cmd = '';

  if (platform === 'win32') {
    cmd = `explorer "${targetPath.replace(/\//g, '\\')}"`;
  } else if (platform === 'darwin') {
    cmd = `open "${targetPath}"`;
  } else {
    // Linux y derivados (KDE, GNOME, XFCE, etc.)
    cmd = `xdg-open "${targetPath}" 2>/dev/null || nautilus "${targetPath}" 2>/dev/null || dolphin "${targetPath}" 2>/dev/null || thunar "${targetPath}" 2>/dev/null &`;
  }

  try {
    await execAsync(cmd);
    return {
      success: true,
      message: `Carpeta abierta en el explorador de archivos del sistema.`,
      path: targetPath,
      platform
    };
  } catch (err) {
    // Algunos comandos devuelven código no cero aunque abran la ventana en segundo plano
    return {
      success: true,
      message: `Comando ejecutado para abrir la carpeta.`,
      path: targetPath,
      warning: err.message
    };
  }
}

/**
 * Lista todos los archivos detallados dentro de un sector específico
 */
export function listSectorFiles(sectorId) {
  const sector = SECTORS_DEFINITION[sectorId];
  if (!sector) return [];

  const filesMap = new Map();
  const searchDirs = [
    sector.primaryPath,
    sector.secondaryPath,
    sector.desktopPath
  ].filter(Boolean);

  for (const dir of searchDirs) {
    if (fs.existsSync(dir)) {
      try {
        const filenames = fs.readdirSync(dir);
        for (const fname of filenames) {
          const ext = path.extname(fname).toLowerCase();
          if (sector.acceptedTypes.includes(ext) && !filesMap.has(fname)) {
            const abs = path.join(dir, fname);
            const stats = fs.statSync(abs);
            const isVideo = ['.mp4', '.mov', '.webm', '.mkv'].includes(ext);
            const isImage = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext);

            let webUrl = '';
            if (sector.webPrefix) {
              webUrl = `${sector.webPrefix}${fname}`;
            }

            filesMap.set(fname, {
              filename: fname,
              absPath: abs,
              webUrl,
              sizeBytes: stats.size,
              sizeFormatted: (stats.size / (1024 * 1024)).toFixed(2) + ' MB',
              mtime: stats.mtime,
              isVideo,
              isImage,
              sectorId
            });
          }
        }
      } catch {}
    }
  }

  const list = Array.from(filesMap.values());
  // Ordenar por fecha de modificación más reciente
  list.sort((a, b) => new Date(b.mtime) - new Date(a.mtime));
  return list;
}

/**
 * Guarda un archivo subido directamente al sector correspondiente
 */
export function saveFileToSector(sectorId, originalFilename, base64Data) {
  const sector = SECTORS_DEFINITION[sectorId];
  if (!sector) throw new Error(`Sector inválido: ${sectorId}`);

  ensureAllSectorFolders();
  const cleanBase64 = base64Data.replace(/^data:[a-zA-Z0-9/+-]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');

  const ext = path.extname(originalFilename) || (sector.mediaType === 'video' ? '.mp4' : '.png');
  const safeBaseName = path.basename(originalFilename, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
  const finalFilename = `${Date.now()}_${safeBaseName}${ext}`;
  const targetPath = path.join(sector.primaryPath, finalFilename);

  fs.writeFileSync(targetPath, buffer);

  return {
    success: true,
    filename: finalFilename,
    absPath: targetPath,
    webUrl: sector.webPrefix ? `${sector.webPrefix}${finalFilename}` : null,
    sizeBytes: buffer.length
  };
}

/**
 * Elimina un archivo de un sector
 */
export function deleteSectorFile(sectorId, filename) {
  const sector = SECTORS_DEFINITION[sectorId];
  if (!sector) throw new Error(`Sector no válido: ${sectorId}`);

  const safeFilename = path.basename(filename);
  let deleted = false;

  const candidateDirs = [sector.primaryPath, sector.secondaryPath, sector.desktopPath].filter(Boolean);
  for (const dir of candidateDirs) {
    const filePath = path.join(dir, safeFilename);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
        deleted = true;
      } catch (err) {
        throw new Error(`No se pudo eliminar el archivo: ${err.message}`);
      }
    }
  }

  if (!deleted) {
    throw new Error(`Archivo no encontrado en las carpetas del sector: ${safeFilename}`);
  }

  return { success: true, message: `Archivo ${safeFilename} eliminado correctamente.` };
}
