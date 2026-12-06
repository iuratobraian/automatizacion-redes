/**
 * aurora-colmena-hive.mjs — Aurora Multi-Agent Colmena Orchestrator for TradeShare
 * ═════════════════════════════════════════════════════════════════════════════════════
 * Arquitectura de Colmena (Hive) multi-agente donde Aurora coordina agentes especializados:
 *
 * 1. 👑 Aurora Supreme Director: Estrategia, tono institucional, sin humo, drawdown y R:R
 * 2. 🎣 Viral Hook Agent: Alimentado por las 26 fórmulas de instagram-agent-skill + hookscore
 * 3. 🧼 Anti-Slop Humanizer Agent: Limpieza con humanize.py, caption linter y detector de IA
 * 4. 🎬 Video Pipeline Agent: Ingesta de videos para Reels, TikTok, YouTube Shorts y FB
 * 5. 📅 Smart Scheduler Agent: Organiza los posts para los próximos días según la configuración
 *    exacta de cada red (cantidad de posts por día, horarios y días activos)
 * 6. 🚀 Multi-Network Swarm: Ejecutores para Instagram, TikTok, Threads, Facebook, YouTube y TradeShare
 * ═════════════════════════════════════════════════════════════════════════════════════
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readPostsDB, savePostsDB, readStatsDB, saveStatsDB } from './data-manager.mjs';
import { 
  scoreHook, 
  lintCaption, 
  humanizeText, 
  generateBeatSheet, 
  getHooksCatalog,
  sanitizeSpanishTradingCopy 
} from './instagram-agent-bridge.mjs';
import { getAuroraKnowledgeVault } from './aurora-social-bridge.mjs';
import { MEDIA_DIRS, resolveMediaAbsolutePath, getSafeFallbackDiskPath } from './utils/media-resolver.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const CONFIG_FILE = path.join(ROOT, '.agent', 'network-schedules-config.json');

// ─── CONFIGURACIÓN PREDETERMINADA POR RED SOCIAL ──────────────────────────────
export const DEFAULT_NETWORK_CONFIGS = {
  instagram: {
    name: "Instagram Studio",
    icon: "📸",
    enabled: true,
    postsPerDay: 3,
    postingHours: ["09:00", "15:00", "21:00"],
    activeDays: ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"],
    formats: ["reels", "feed", "stories"],
    preferredVideoRatio: "9:16",
    autoHumanize: true,
    hashtagsMax: 5,
    hashtags: ["#trading", "#forex", "#reels", "#tradeshare", "#inversiones"]
  },
  tiktok: {
    name: "TikTok Studio",
    icon: "🎵",
    enabled: true,
    postsPerDay: 2,
    postingHours: ["12:00", "19:30"],
    activeDays: ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"],
    formats: ["reels", "short_form"],
    preferredVideoRatio: "9:16",
    autoHumanize: true,
    hashtagsMax: 4,
    hashtags: ["#tradingtok", "#forex", "#trader", "#tradeshare"]
  },
  youtube: {
    name: "YouTube Hub",
    icon: "🔴",
    enabled: true,
    postsPerDay: 2,
    postingHours: ["11:30", "18:00"],
    activeDays: ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"],
    formats: ["shorts"],
    preferredVideoRatio: "9:16",
    autoHumanize: true,
    hashtagsMax: 3,
    hashtags: ["#Shorts", "#Trading", "#TradeShare"]
  },
  threads: {
    name: "Threads Studio",
    icon: "🧵",
    enabled: true,
    postsPerDay: 3,
    postingHours: ["08:30", "13:30", "20:30"],
    activeDays: ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"],
    formats: ["quote", "debate", "tips"],
    preferredVideoRatio: "square",
    autoHumanize: true,
    hashtagsMax: 3,
    hashtags: ["#trading", "#forex", "#tradeshare"]
  },
  facebook: {
    name: "Facebook Hub",
    icon: "👥",
    enabled: true,
    postsPerDay: 2,
    postingHours: ["10:00", "17:00"],
    activeDays: ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"],
    formats: ["post", "group_share", "reels"],
    preferredVideoRatio: "16:9",
    autoHumanize: true,
    hashtagsMax: 4,
    hashtags: ["#TradingLatam", "#Forex", "#Inversiones", "#TradeShare"]
  },
  tradeshare: {
    name: "TradeShare Feed",
    icon: "🚀",
    enabled: true,
    postsPerDay: 3,
    postingHours: ["09:00", "14:00", "20:00"],
    activeDays: ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"],
    formats: ["analysis", "mindset", "signals"],
    preferredVideoRatio: "feed",
    autoHumanize: true,
    hashtagsMax: 4,
    hashtags: ["#ComunidadTradeShare", "#BitacoraAuditada", "#SmartMoney"]
  }
};

/**
 * Carga la configuración de redes desde .agent/network-schedules-config.json
 */
export function loadNetworkScheduleConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      return { ...DEFAULT_NETWORK_CONFIGS, ...saved };
    }
  } catch (err) {
    console.warn(`[Colmena] Error cargando config de redes: ${err.message}`);
  }
  return { ...DEFAULT_NETWORK_CONFIGS };
}

/**
 * Guarda la configuración de redes
 */
export function saveNetworkScheduleConfig(newConfig) {
  try {
    const dir = path.dirname(CONFIG_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(newConfig, null, 2), 'utf8');
    return { success: true };
  } catch (err) {
    console.error(`[Colmena] Error guardando config de redes: ${err.message}`);
    return { success: false, error: err.message };
  }
}

// ─── AGENTE 1: 👑 AURORA SUPREME DIRECTOR ─────────────────────────────────────
export class AuroraSupremeDirector {
  constructor() {
    this.name = "Aurora Supreme Director";
    this.role = "CMO & Estrategia General";
  }

  getBrandDirectives() {
    return getAuroraKnowledgeVault();
  }

  getDailyFocusTopic(date = new Date()) {
    const days = [
      { day: 0, theme: "Planificación Semanal & Análisis Macro (Domingo)", category: "Plan Semanal" },
      { day: 1, theme: "Apertura London & New York: Barridos de Liquidez (Lunes)", category: "Smart Money" },
      { day: 2, theme: "Gestión Estricta del 1% y Control de Drawdown (Martes)", category: "Gestión de Riesgo" },
      { day: 3, theme: "Psicología y Por Qué los Traders Rompen sus Reglas (Miércoles)", category: "Psicotrading" },
      { day: 4, theme: "La Importancia de la Bitácora Auditada en TradeShare (Jueves)", category: "Bitácora Pro" },
      { day: 5, theme: "Cierre de Semana: Lecciones y Métricas del Win-rate (Viernes)", category: "Auditoría" },
      { day: 6, theme: "Backtesting de Fin de Semana & Preparación (Sábado)", category: "Educación" }
    ];
    const dayOfWeek = date.getDay();
    return days.find(d => d.day === dayOfWeek) || days[1];
  }
}

// ─── AGENTE 2: 🎣 VIRAL HOOK SPECIALIST ───────────────────────────────────────
export class ViralHookAgent {
  constructor() {
    this.name = "Viral Hook Specialist";
    this.role = "Ingeniería de Ganchos Virales";
    this.catalog = getHooksCatalog();
  }

  /**
   * Genera 3 ganchos candidatos basados en fórmulas reales de instagram-agent-skill
   */
  async generateHooksForTopic(topic, category = 'Trading') {
    const templates = [
      { id: 1, spoken: "$1,800 dólares es lo que me costó no anotar cada trade en una bitácora auditada.", screen: "$1,800 POR NO AUDITAR" },
      { id: 2, spoken: "Dejá de operar en los primeros 15 minutos de New York. Esperá la confirmación del Order Block.", screen: "NO OPERES A LAS 9:30" },
      { id: 3, spoken: "Nadie te dice que el 90% de los traders queman cuentas por no frenar en -3% diario.", screen: "POR QUÉ QUEMAN CUENTAS" },
      { id: 4, spoken: "Esta bitácora en TradeShare reemplazó 3 pantallas de Excel y 2 horas de anotaciones.", screen: "EXCEL -> TRADESHARE" },
      { id: 5, spoken: "Auditar mis trades antes me tomaba 2 horas cada noche. Ahora me toma 60 segundos.", screen: "2 HORAS -> 60 SEGUNDOS" },
      { id: 8, spoken: "Robate este checklist institucional de 4 pasos antes de meter una orden en el Oro.", screen: "CHECKLIST INSTITUCIONAL" },
      { id: 12, spoken: "El stop loss no está para hacerte perder plata: es tu mejor seguro contra la quiebra.", screen: "LA VERDAD DEL STOP LOSS" }
    ];

    const results = [];
    for (const t of templates) {
      const score = await scoreHook(t.spoken);
      results.push({
        formulaId: t.id,
        spoken: t.spoken,
        onScreen: t.screen,
        score: score.score || 75,
        verdict: score.verdict || 'STRONG',
        details: score.checks || {}
      });
    }

    results.sort((a, b) => b.score - a.score);
    return results;
  }
}

// ─── AGENTE 3: 🧼 ANTI-SLOP & HUMANIZER AGENT ─────────────────────────────────
export class AntiSlopHumanizerAgent {
  constructor() {
    this.name = "Anti-Slop & Humanizer Specialist";
    this.role = "Purificación de Lenguaje & Linter";
  }

  async processCaption(rawCaption, options = {}) {
    const { keywords = ['trading', 'tradeshare', 'forex'] } = options;
    const humanized = await humanizeText(rawCaption);
    const lint = await lintCaption(humanized.text, keywords);

    return {
      cleanedText: humanized.text,
      report: humanized.report || {},
      lintResult: lint,
      isHumanPass: lint.verdict === 'PASS' || lint.verdict === 'REVIEW'
    };
  }
}

// ─── AGENTE 4: 🎬 VIDEO PIPELINE AGENT ────────────────────────────────────────
export class VideoPipelineAgent {
  constructor() {
    this.name = "Video Pipeline Agent";
    this.role = "Gestión de Videos para Reels, TikTok y YouTube Shorts";
  }

  scanAvailableVideos() {
    const videoDirs = [
      MEDIA_DIRS.videos,
      MEDIA_DIRS.mediaVideos,
      path.join(ROOT, 'public', 'videos'),
      path.join(process.env.HOME || '', 'Escritorio', 'media', 'videos')
    ];

    const foundVideos = [];
    const seenNames = new Set();
    const validExts = ['.mp4', '.mov', '.webm', '.mkv'];

    for (const dir of videoDirs) {
      if (fs.existsSync(dir)) {
        try {
          const files = fs.readdirSync(dir);
          for (const file of files) {
            const ext = path.extname(file).toLowerCase();
            if (validExts.includes(ext) && !seenNames.has(file)) {
              seenNames.add(file);
              const absPath = path.join(dir, file);
              const stats = fs.statSync(absPath);
              foundVideos.push({
                filename: file,
                absPath,
                webUrl: `/videos/${file}`,
                sizeBytes: stats.size,
                mtime: stats.mtime
              });
            }
          }
        } catch (e) {}
      }
    }

    return foundVideos;
  }
}

// ─── AGENTE 5: 📅 SMART SCHEDULER AGENT ───────────────────────────────────────
export class SmartSchedulerAgent {
  constructor() {
    this.name = "Smart Scheduler Agent";
    this.role = "Organizador Autónomo de Calendario";
    this.hookAgent = new ViralHookAgent();
    this.humanizer = new AntiSlopHumanizerAgent();
    this.videoAgent = new VideoPipelineAgent();
    this.director = new AuroraSupremeDirector();
  }

  /**
   * Auto-organiza de forma inteligente todos los posts para el resto de los días
   * según las publicaciones diarias y los horarios configurados por cada red social.
   *
   * @param {number} daysAhead - Cantidad de días hacia el futuro a organizar (ej. 7, 14, 30)
   * @param {object} customConfig - Configuración opcional sobrescribiendo la guardada
   */
  async autoOrganizeAllPosts(daysAhead = 7, customConfig = null) {
    const config = customConfig || loadNetworkScheduleConfig();
    const db = readPostsDB();
    const availableVideos = this.videoAgent.scanAvailableVideos();

    // Obtener imágenes disponibles de feed e historias
    const feedDir = MEDIA_DIRS.feed;
    const storiesDir = MEDIA_DIRS.historias;

    const feedImages = fs.existsSync(feedDir)
      ? fs.readdirSync(feedDir).filter(f => /\.(png|jpe?g|webp)$/i.test(f)).map(f => `/images/feed/${f}`)
      : [];

    const storiesImages = fs.existsSync(storiesDir)
      ? fs.readdirSync(storiesDir).filter(f => /\.(png|jpe?g|webp)$/i.test(f)).map(f => `/images/historias/${f}`)
      : [];

    let totalOrganized = 0;
    const summaryByNetwork = {};
    const createdPosts = [];

    // Pre-generar un conjunto de ganchos virales para TradeShare
    const hooksList = await this.hookAgent.generateHooksForTopic("Trading & Bitácora TradeShare");

    // Recorrer los próximos N días
    for (let dayOffset = 0; dayOffset < daysAhead; dayOffset++) {
      const targetDate = new Date();
      // Ajuste horario Argentina UTC-3
      targetDate.setDate(targetDate.getDate() + dayOffset);
      const dateIso = targetDate.toISOString().split('T')[0];
      const dailyFocus = this.director.getDailyFocusTopic(targetDate);

      // Iterar por cada red social configurada
      for (const [netKey, netConfig] of Object.entries(config)) {
        if (!netConfig.enabled) continue;
        if (!summaryByNetwork[netKey]) summaryByNetwork[netKey] = 0;

        const postsCount = Math.max(1, parseInt(netConfig.postsPerDay) || 2);
        const hoursList = (netConfig.postingHours && netConfig.postingHours.length > 0)
          ? netConfig.postingHours
          : ["09:00", "15:00", "21:00"];

        for (let postIdx = 0; postIdx < postsCount; postIdx++) {
          const hourStr = hoursList[postIdx % hoursList.length] || "12:00";
          const [hh, mm] = hourStr.split(':').map(Number);

          // Construir fecha UTC exacta (Argentina UTC-3 -> sumar 3 horas)
          const [y, m, d] = dateIso.split('-').map(Number);
          const slotUtc = new Date(Date.UTC(y, m - 1, d, (hh || 12) + 3, mm || 0, 0, 0));
          const slotIso = slotUtc.toISOString();

          // Evitar colisiones exactas en la misma red y slot
          const alreadyScheduled = db.posts.some(p => 
            p.scheduled && p.scheduled.some(s => 
              s.scheduledAt === slotIso && s.destinations && (s.destinations.includes(netKey) || s.destinations.includes('all'))
            )
          );

          if (alreadyScheduled) {
            continue;
          }

          // Determinar si asignamos video o imagen según los formatos preferidos de la red
          const isVideoPreferred = (netConfig.formats.includes('reels') || netConfig.formats.includes('shorts') || netConfig.formats.includes('short_form')) && availableVideos.length > 0;
          let assignedMedia = null;
          let isVideo = false;

          if (isVideoPreferred && availableVideos.length > 0) {
            const vIndex = (totalOrganized + postIdx) % availableVideos.length;
            assignedMedia = availableVideos[vIndex].webUrl;
            isVideo = true;
          } else if (feedImages.length > 0) {
            const imgIndex = (totalOrganized + postIdx) % feedImages.length;
            assignedMedia = feedImages[imgIndex];
          } else if (storiesImages.length > 0) {
            const imgIndex = (totalOrganized + postIdx) % storiesImages.length;
            assignedMedia = storiesImages[imgIndex];
          } else {
            assignedMedia = "/images/default_trading.png";
          }

          // Seleccionar gancho y construir copy humanizado
          const hookData = hooksList[(totalOrganized + postIdx) % hooksList.length] || hooksList[0];
          const rawCaption = `🧠 ${hookData.spoken}\n\n` +
            `En el mercado, la diferencia entre quemar una cuenta o escalar capital está en la disciplina matemática del drawdown.\n\n` +
            `En TradeShare auditamos cada trade, medimos el factor de profit y eliminamos el revenge trading.\n\n` +
            `👉 Registrate gratis o comentá "BITACORA" para entrar a la comunidad.\n\n` +
            `${(netConfig.hashtags || ['#trading', '#forex', '#tradeshare']).join(' ')}`;

          // Pasar por el Agente Humanizador & Anti-slop
          const humanized = await this.humanizer.processCaption(rawCaption, {
            keywords: ['trading', 'tradeshare', 'bitacora']
          });

          const postTitle = `${dailyFocus.category}: ${hookData.onScreen || 'Estrategia TradeShare'}`;
          const newPost = {
            id: `post_auto_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            title: postTitle,
            topic: dailyFocus.theme,
            category: dailyFocus.category,
            mediaType: isVideo ? "video" : "image",
            filename: assignedMedia,
            filepath: assignedMedia,
            aspectRatio: isVideo ? "9:16" : (netConfig.preferredVideoRatio || "4:5"),
            hookFormulaId: hookData.formulaId,
            hookScore: hookData.score,
            captions: [
              {
                id: "c1",
                label: "Copy Principal Optimizado IA",
                text: humanized.cleanedText,
                isHumanPass: humanized.isHumanPass
              }
            ],
            status: "Scheduled",
            scheduled: [
              {
                scheduledAt: slotIso,
                destinations: [netKey, ...(isVideo ? ['reels', 'tiktok', 'youtube_shorts'] : [])],
                captionId: "c1",
                status: "pending"
              }
            ],
            published: [],
            author: "aurora_colmena_hive",
            createdAt: new Date().toISOString()
          };

          db.posts.push(newPost);
          createdPosts.push(newPost);
          totalOrganized++;
          summaryByNetwork[netKey]++;
        }
      }
    }

    savePostsDB(db);

    return {
      success: true,
      daysOrganized: daysAhead,
      totalPostsOrganized: totalOrganized,
      summaryByNetwork,
      samplePosts: createdPosts.slice(0, 5)
    };
  }
}

// ─── INSTANCIA MAESTRA DE LA COLMENA ──────────────────────────────────────────
export const colmena = {
  director: new AuroraSupremeDirector(),
  hookAgent: new ViralHookAgent(),
  humanizer: new AntiSlopHumanizerAgent(),
  videoAgent: new VideoPipelineAgent(),
  scheduler: new SmartSchedulerAgent(),

  getStatus() {
    const config = loadNetworkScheduleConfig();
    const db = readPostsDB();
    const scheduledCount = (db.posts || []).filter(p => p.status === 'Scheduled').length;
    const publishedCount = (db.posts || []).filter(p => p.status === 'Posted' || p.status === 'Published').length;
    const videos = this.videoAgent.scanAvailableVideos();

    return {
      name: "TradeShare Aurora Colmena Hive",
      state: "ONLINE",
      activeAgents: [
        { name: "Aurora Supreme Director", status: "STANDBY_ACTIVE", role: "CMO & Gobernanza" },
        { name: "Viral Hook Specialist", status: "READY", role: "26 Fórmulas & HookScore" },
        { name: "Anti-Slop Humanizer", status: "READY", role: "Caption Linter & Pure Text" },
        { name: "Video Pipeline Agent", status: "READY", role: `${videos.length} videos detectados en cola` },
        { name: "Smart Scheduler Agent", status: "ONLINE", role: `${scheduledCount} slots programados activos` }
      ],
      totalScheduledPosts: scheduledCount,
      totalPublishedPosts: publishedCount,
      detectedVideosCount: videos.length,
      networkConfigs: config
    };
  }
};
