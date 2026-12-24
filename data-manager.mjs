import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Detectar la raíz del proyecto (trade-share)
const ROOT_CANDIDATE = path.resolve(__dirname, '..');
const PROJECT_ROOT = fs.existsSync(path.join(ROOT_CANDIDATE, '.agent')) 
  ? ROOT_CANDIDATE 
  : (fs.existsSync(path.join(process.cwd(), '.agent')) ? process.cwd() : ROOT_CANDIDATE);

const DATA_DIR = path.join(PROJECT_ROOT, '.agent');
const POSTS_DB = path.join(DATA_DIR, 'posts-db.json');
const STATS_DB = path.join(DATA_DIR, 'stats-db.json');
const LEADS_DB = path.join(DATA_DIR, 'leads-db.json');
const PROMPTS_DB = path.join(DATA_DIR, 'prompts-db.json');
const VAULT_FILE = path.join(DATA_DIR, 'marketing_vault.json');
const MONITORED_FILE = path.join(DATA_DIR, 'monitored_posts.json');
const INSTAGRAM_STATS = path.join(DATA_DIR, 'instagram_stats.json');
const PROSPECTS_FILE = path.join(DATA_DIR, 'prospects.json');
const PITCH_TEMPLATES_DB = path.join(DATA_DIR, 'pitch-templates-db.json');

// Asegurar que exista la carpeta .agent
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// ─────────────────────────────────────────────────────────────
// 🚀 DEBOUNCED I/O STORAGE ENGINE (Eliminación de cuello de botella SSD)
// ─────────────────────────────────────────────────────────────

export const ioTelemetry = {
  writesAttempted: 0,
  writesToDiskActual: 0,
  bytesWritten: 0,
  filesTracked: new Set([
    'posts-db.json',
    'stats-db.json',
    'leads-db.json',
    'prompts-db.json',
    'pitch-templates-db.json',
    'marketing_vault.json'
  ]),
  startTime: Date.now(),

  getReductionPercentage() {
    if (this.writesAttempted === 0) return 0;
    const diff = this.writesAttempted - this.writesToDiskActual;
    if (diff <= 0) return 0;
    return Number(((diff / this.writesAttempted) * 100).toFixed(1));
  }
};

const _cache = new Map();
const DEBOUNCE_DELAY_MS = 2500; // 2.5 segundos de agrupación inteligente
const MAX_DELAY_MS = 5000;       // Forzar flush si pasaron más de 5 segundos de escrituras continuas

/**
 * Flush atómico y seguro a disco de un archivo específico
 */
function flushEntryToDisk(filePath, entry) {
  if (!entry || !entry.isDirty) return;

  try {
    const jsonStr = JSON.stringify(entry.data, null, 2);
    // Escribir a disco
    fs.writeFileSync(filePath, jsonStr, 'utf-8');
    ioTelemetry.writesToDiskActual++;
    ioTelemetry.bytesWritten += Buffer.byteLength(jsonStr, 'utf-8');

    // Ejecutar sincronización secundaria si existe (ej: marketing_vault.json)
    if (typeof entry.secondaryFlush === 'function') {
      try {
        entry.secondaryFlush();
      } catch (secErr) {
        console.error(`[DATA-MANAGER] Error en sincronización secundaria para ${filePath}:`, secErr.message);
      }
    }

    entry.isDirty = false;
    entry.firstDirtyAt = 0;
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
  } catch (e) {
    console.error(`[DATA-MANAGER] Error escribiendo a disco (${path.basename(filePath)}):`, e.message);
  }
}

/**
 * Guarda en memoria y programa escritura diferida agrupada (debounced)
 */
function queueDebouncedWrite(filePath, data, secondaryFlush = null) {
  ioTelemetry.writesAttempted++;
  ioTelemetry.filesTracked.add(path.basename(filePath));

  let entry = _cache.get(filePath);
  if (!entry) {
    entry = {
      data,
      isDirty: true,
      timer: null,
      firstDirtyAt: Date.now(),
      secondaryFlush
    };
    _cache.set(filePath, entry);
  } else {
    entry.data = data;
    entry.isDirty = true;
    if (secondaryFlush) entry.secondaryFlush = secondaryFlush;
    if (!entry.firstDirtyAt) entry.firstDirtyAt = Date.now();
  }

  // Si superó el tiempo máximo de espera acumulada, forzar flush de inmediato
  if (Date.now() - entry.firstDirtyAt >= MAX_DELAY_MS) {
    flushEntryToDisk(filePath, entry);
    return;
  }

  // Reiniciar temporizador debounced
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    flushEntryToDisk(filePath, entry);
  }, DEBOUNCE_DELAY_MS);
}

/**
 * Fuerza el vaciado inmediato y síncrono de todos los buffers pendientes a disco
 */
export function flushPendingWritesSync() {
  for (const [filePath, entry] of _cache.entries()) {
    if (entry.isDirty) {
      flushEntryToDisk(filePath, entry);
    }
  }
}

// Asegurar que no se pierdan datos al cerrar la aplicación o recibir señales del sistema
process.on('exit', () => flushPendingWritesSync());
// Escuchar SIGINT/SIGTERM anula el cierre por defecto: si nadie más los maneja, se sale después de guardar.
process.on('SIGINT', () => {
  flushPendingWritesSync();
  if (process.listenerCount('SIGINT') === 1) process.exit(130);
});
process.on('SIGTERM', () => {
  flushPendingWritesSync();
  if (process.listenerCount('SIGTERM') === 1) process.exit(143);
});
process.on('beforeExit', () => flushPendingWritesSync());

/**
 * Obtiene métricas de rendimiento I/O en tiempo real
 */
export function getIOTelemetry() {
  const pendingDirty = Array.from(_cache.values()).filter(e => e.isDirty).length;
  return {
    writesAttempted: ioTelemetry.writesAttempted,
    writesToDiskActual: ioTelemetry.writesToDiskActual,
    ioReductionPct: ioTelemetry.getReductionPercentage(),
    bytesWritten: ioTelemetry.bytesWritten,
    filesTracked: Array.from(ioTelemetry.filesTracked),
    pendingFlushes: pendingDirty,
    uptimeSeconds: Math.round((Date.now() - ioTelemetry.startTime) / 1000)
  };
}

// ─────────────────────────────────────────────────────────────
// 📁 LECTURA / ESCRITURA DE POSTS
// ─────────────────────────────────────────────────────────────

/**
 * Lee la base de datos de posts (con fallback a marketing_vault.json)
 */
export function readPostsDB() {
  const entry = _cache.get(POSTS_DB);
  if (entry && entry.data) {
    return entry.data;
  }

  try {
    if (fs.existsSync(POSTS_DB)) {
      const parsed = JSON.parse(fs.readFileSync(POSTS_DB, 'utf-8'));
      _cache.set(POSTS_DB, { data: parsed, isDirty: false, timer: null, firstDirtyAt: 0 });
      return parsed;
    }
  } catch (e) {
    console.error('Error leyendo posts-db.json:', e.message);
  }

  // Fallback y migración inicial desde marketing_vault.json
  let posts = [];
  if (fs.existsSync(VAULT_FILE)) {
    try {
      const vault = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf-8'));
      posts = vault.map(item => {
        const captions = [];
        if (item.copy || item.caption) {
          captions.push({
            id: 'c1',
            label: 'Caption por Defecto',
            text: item.copy || item.caption
          });
        }
        
        const scheduled = [];
        if (item.scheduledTime) {
          scheduled.push({
            scheduledAt: item.scheduledTime.includes('T') ? item.scheduledTime : new Date().toISOString().split('T')[0] + 'T' + item.scheduledTime,
            destinations: ['ig_feed', 'threads', 'facebook'],
            captionId: 'c1',
            status: item.instagramFeedUrl ? 'published' : 'pending'
          });
        }

        const published = [];
        if (item.instagramFeedUrl) {
          published.push({
            publishedAt: item.lastPublishedAt || new Date().toISOString(),
            destinations: ['ig_feed'],
            captionId: 'c1',
            link: item.instagramFeedUrl
          });
        }

        return {
          id: item.id || `post_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          filename: item.imagenUrl || item.imageUrl || '',
          captions,
          scheduled,
          published,
          title: item.title || item.frase || 'Aporte Sin Título',
          createdAt: item.createdAt || new Date().toISOString()
        };
      });
    } catch (err) {
      console.error('Error migrando marketing_vault.json:', err.message);
    }
  }

  const db = { posts };
  savePostsDB(db);
  return db;
}

/**
 * Guarda la base de datos de posts de forma diferida e integra sincronización con marketing_vault.json
 */
export function savePostsDB(db) {
  const syncVault = () => {
    try {
      const vault = (db.posts || []).map(post => {
        const activeCaption = post.captions?.[0]?.text || '';
        const lastSched = post.scheduled?.[post.scheduled.length - 1];
        const lastPub = post.published?.[post.published.length - 1];

        return {
          id: post.id,
          title: post.title,
          frase: post.title,
          imageUrl: post.filename,
          imagenUrl: post.filename,
          caption: activeCaption,
          copy: activeCaption,
          date: post.createdAt ? post.createdAt.split('T')[0] : new Date().toISOString().split('T')[0],
          timestamp: new Date(post.createdAt).getTime() || Date.now(),
          scheduledTime: lastSched ? lastSched.scheduledAt : null,
          instagramFeedUrl: lastPub ? lastPub.link : null,
          instagramStoryPosted: (post.published || []).some(p => p.destinations?.includes('ig_story')),
          createdAt: post.createdAt
        };
      });
      fs.writeFileSync(VAULT_FILE, JSON.stringify(vault, null, 2), 'utf-8');
      ioTelemetry.writesToDiskActual++;
    } catch (err) {
      console.error('Error sincronizando marketing_vault.json:', err.message);
    }
  };

  queueDebouncedWrite(POSTS_DB, db, syncVault);
  return true;
}

// ─────────────────────────────────────────────────────────────
// 📊 ESTADÍSTICAS DEL CRM Y BOTS
// ─────────────────────────────────────────────────────────────

export function readStatsDB() {
  const entry = _cache.get(STATS_DB);
  if (entry && entry.data) {
    return entry.data;
  }

  let stats = {
    followersReal: 0,
    postsToday: 0,
    commentsManaged: 0,
    dmsSent: 0,
    conversionRate: 0,
    growthHistory: [],
    bots: {
      daemon: { name: "Instagram Daemon Listener", status: "inactive" },
      threadsOutreach: { name: "Threads Outreach Bot", status: "inactive" },
      threadsQuotes: { name: "Threads Quotes Bot", status: "inactive" },
      scheduler: { name: "Daily Content Scheduler", status: "inactive" }
    }
  };

  try {
    if (fs.existsSync(STATS_DB)) {
      const parsed = JSON.parse(fs.readFileSync(STATS_DB, 'utf-8'));
      _cache.set(STATS_DB, { data: parsed, isDirty: false, timer: null, firstDirtyAt: 0 });
      return parsed;
    }
  } catch (e) {}

  // Fallback e integración de archivos reales
  try {
    if (fs.existsSync(INSTAGRAM_STATS)) {
      const igStats = JSON.parse(fs.readFileSync(INSTAGRAM_STATS, 'utf-8'));
      const mainAcc = igStats['tradeshare.ok'] || igStats['braiurato'] || {};
      stats.followersReal = mainAcc.followers || 0;
      stats.growthHistory = (mainAcc.history || []).map(h => ({
        date: h.date ? h.date.split('T')[0] : new Date().toLocaleDateString('es-AR'),
        value: h.followers
      }));
    }

    if (fs.existsSync(PROSPECTS_FILE)) {
      const prospects = JSON.parse(fs.readFileSync(PROSPECTS_FILE, 'utf-8'));
      const items = Object.values(prospects);
      stats.commentsManaged = items.length;
      stats.dmsSent = items.filter(p => p.status !== 'dm_pendiente').length;
      if (stats.commentsManaged > 0) {
        stats.conversionRate = Math.round((stats.dmsSent / stats.commentsManaged) * 100);
      }
    }

    const postsDb = readPostsDB();
    const todayStr = new Date().toISOString().split('T')[0];
    stats.postsToday = (postsDb.posts || []).filter(p => 
      p.published?.some(pub => pub.publishedAt && pub.publishedAt.startsWith(todayStr))
    ).length;

  } catch (err) {
    console.error('Error recolectando estadísticas en data-manager:', err.message);
  }

  saveStatsDB(stats);
  return stats;
}

export function saveStatsDB(stats) {
  queueDebouncedWrite(STATS_DB, stats);
  return true;
}

// ─────────────────────────────────────────────────────────────
// 🎯 LEADS CRM
// ─────────────────────────────────────────────────────────────

export function readLeadsDB() {
  const entry = _cache.get(LEADS_DB);
  if (entry && entry.data) {
    return entry.data;
  }

  try {
    if (fs.existsSync(LEADS_DB)) {
      const db = JSON.parse(fs.readFileSync(LEADS_DB, 'utf-8'));
      let changed = false;
      if (!Array.isArray(db.leads)) {
        db.leads = [];
        changed = true;
      }
      if (!Array.isArray(db.b2b_leads)) {
        db.b2b_leads = [];
        changed = true;
      }
      _cache.set(LEADS_DB, { data: db, isDirty: changed, timer: null, firstDirtyAt: 0 });
      if (changed) saveLeadsDB(db);
      return db;
    }
  } catch (e) {
    console.error('Error leyendo leads-db.json:', e.message);
  }

  const db = { leads: [], b2b_leads: [] };
  saveLeadsDB(db);
  return db;
}

export function saveLeadsDB(db) {
  queueDebouncedWrite(LEADS_DB, db);
  return true;
}

// ─────────────────────────────────────────────────────────────
// 💡 PROMPTS Y PLANTILLAS
// ─────────────────────────────────────────────────────────────

export function readPromptsDB() {
  const entry = _cache.get(PROMPTS_DB);
  if (entry && entry.data) {
    return entry.data;
  }

  try {
    if (fs.existsSync(PROMPTS_DB)) {
      const parsed = JSON.parse(fs.readFileSync(PROMPTS_DB, 'utf-8'));
      _cache.set(PROMPTS_DB, { data: parsed, isDirty: false, timer: null, firstDirtyAt: 0 });
      return parsed;
    }
  } catch (e) {
    console.error('Error leyendo prompts-db.json:', e.message);
  }

  const db = { prompts: [] };
  savePromptsDB(db);
  return db;
}

export function savePromptsDB(db) {
  queueDebouncedWrite(PROMPTS_DB, db);
  return true;
}

export function readPitchTemplatesDB() {
  const entry = _cache.get(PITCH_TEMPLATES_DB);
  if (entry && entry.data) {
    return entry.data;
  }

  try {
    if (fs.existsSync(PITCH_TEMPLATES_DB)) {
      const parsed = JSON.parse(fs.readFileSync(PITCH_TEMPLATES_DB, 'utf-8'));
      _cache.set(PITCH_TEMPLATES_DB, { data: parsed, isDirty: false, timer: null, firstDirtyAt: 0 });
      return parsed;
    }
  } catch (e) {
    console.error('Error leyendo pitch-templates-db.json:', e.message);
  }
  return { templates: [] };
}

export function savePitchTemplatesDB(db) {
  queueDebouncedWrite(PITCH_TEMPLATES_DB, db);
  return true;
}
