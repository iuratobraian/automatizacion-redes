/**
 * autonomous-content-engine.mjs — TradeShare & Aurora OS Autonomous Content Engine
 * ════════════════════════════════════════════════════════════════════════════════════════
 * Motor autónomo de generación de contenido omnicanal, artículos SEO y orquestación
 * del ciclo de publicaciones entre IA y Creador Humano.
 *
 * Funcionalidades clave:
 * 1. Generador de Temas Diarios Dinámicos:
 *    - Ingesta de tendencias de mercado en vivo (Forex, Oro, Cripto, Índices) desde Aurora.
 *    - Síntesis de conceptos SMC (Order Blocks, Stop Hunts, Killzones, FVG).
 *    - Reglas matemáticas de Gestión de Riesgo, Drawdown y Psicología Institucional.
 * 2. Copys Omnicanal con Hooks de Alta Retención:
 *    - Instagram Feed & Carrusel (4:5 / 1:1) con microhistorias y CTAs de conversión.
 *    - Instagram Stories (9:16) con secuencia de 3 slides (Encuesta / Insight / CTA).
 *    - Threads con hilos de debate y preguntas abiertas virales.
 *    - TikTok, Reels y Shorts con guiones de 30-45s, hooks visuales y texto en pantalla.
 *    - Facebook Groups con valor educativo sin spam y debate comunitario.
 *    - Feed Interno de la Plataforma TradeShare con bitácora y parámetros de riesgo.
 * 3. Artículos SEO de Alta Autoridad para TradeShare Web:
 *    - Títulos y Meta Descriptions con CTR optimizado.
 *    - Schema.org JSON-LD (Article + FAQPage para Google Rich Snippets).
 *    - OpenGraph y Twitter Cards listos para compartir.
 *    - Contenido estructurado en Markdown y HTML semántico con tablas y fórmulas.
 * 4. Human Creator Slot Counter:
 *    - Cada 3 publicaciones automáticas de IA, activa obligatoriamente un "Human Creator Slot".
 *    - Genera briefs personalizados solicitando trades reales de MT5, fotos o videos al usuario.
 *    - Mantiene la autenticidad y el balance humano del canal.
 * 5. Integración directa con `image-resizer-studio.mjs` para entrega de paquetes visuales completos.
 * ════════════════════════════════════════════════════════════════════════════════════════
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  resizeImage,
  generateVisualCard,
  batchExportAllRatios,
  FORMAT_PRESETS,
  PUBLIC_IMAGES_DIR,
  DEFAULT_OUTPUT_DIR
} from './image-resizer-studio.mjs';
import {
  getAuroraKnowledgeVault,
  collectMarketTrends
} from './aurora-social-bridge.mjs';
import { readTrendsDB } from './cmo-engine.mjs';
import { PRODUCT_CATALOG } from './product-catalog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');

const STATE_DIR = path.join(PROJECT_ROOT, '.agent');
const PIPELINE_STATE_FILE = path.join(STATE_DIR, 'content_pipeline_state.json');
const HUMAN_SLOTS_LOG_FILE = path.join(STATE_DIR, 'human_creator_slots.json');
const ARTICLES_DIR = path.join(STATE_DIR, 'seo_articles');
const VAULT_PATH = path.join(STATE_DIR, 'marketing_vault.json');

// Asegurar directorios
if (!fs.existsSync(STATE_DIR)) fs.mkdirSync(STATE_DIR, { recursive: true });
if (!fs.existsSync(ARTICLES_DIR)) fs.mkdirSync(ARTICLES_DIR, { recursive: true });

// ─── 1. GESTIÓN DEL ESTADO & HUMAN CREATOR SLOT COUNTER ───────────────────────

/**
 * Carga el estado del contador de slots IA vs Creador Humano
 */
export function loadPipelineState() {
  const defaultState = {
    totalPostsGenerated: 0,
    aiPostsSinceLastHuman: 0,
    humanSlotsCompleted: 0,
    currentSlotType: 'AI_AUTOMATED', // 'AI_AUTOMATED' | 'HUMAN_CREATOR_REQUIRED'
    maxAiConsecutivePosts: 3,
    lastGeneratedAt: null,
    pendingHumanBrief: null,
    history: []
  };

  try {
    if (fs.existsSync(PIPELINE_STATE_FILE)) {
      const data = JSON.parse(fs.readFileSync(PIPELINE_STATE_FILE, 'utf8'));
      return { ...defaultState, ...data };
    }
  } catch (e) {
    console.error(`[content-engine] Error leyendo estado: ${e.message}`);
  }

  savePipelineState(defaultState);
  return defaultState;
}

/**
 * Guarda el estado del pipeline
 */
export function savePipelineState(state) {
  try {
    fs.writeFileSync(PIPELINE_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (e) {
    console.error(`[content-engine] Error guardando estado: ${e.message}`);
  }
}

/**
 * Devuelve el estado actual de los slots y si se requiere acción del creador
 */
export function getSlotStatus() {
  const state = loadPipelineState();
  const remainingAiSlots = Math.max(0, state.maxAiConsecutivePosts - state.aiPostsSinceLastHuman);
  const isHumanSlotActive = state.aiPostsSinceLastHuman >= state.maxAiConsecutivePosts;

  return {
    currentSlotType: isHumanSlotActive ? 'HUMAN_CREATOR_REQUIRED' : 'AI_AUTOMATED',
    aiPostsCount: state.aiPostsSinceLastHuman,
    maxAiConsecutivePosts: state.maxAiConsecutivePosts,
    remainingAiSlotsBeforeHuman: remainingAiSlots,
    totalPostsGenerated: state.totalPostsGenerated,
    humanSlotsCompleted: state.humanSlotsCompleted,
    isHumanSlotActive,
    pendingHumanBrief: state.pendingHumanBrief,
    lastGeneratedAt: state.lastGeneratedAt
  };
}

/**
 * Registra una publicación completada por IA.
 * Incrementa el contador y, si llega a 3, dispara el Human Creator Slot.
 */
export function registerAIPost(postData = {}) {
  const state = loadPipelineState();
  state.totalPostsGenerated += 1;
  state.aiPostsSinceLastHuman += 1;
  state.lastGeneratedAt = new Date().toISOString();

  let humanSlotTriggered = false;

  if (state.aiPostsSinceLastHuman >= state.maxAiConsecutivePosts) {
    state.currentSlotType = 'HUMAN_CREATOR_REQUIRED';
    state.pendingHumanBrief = generateHumanCreatorBrief(postData.topic || null);
    humanSlotTriggered = true;
  } else {
    state.currentSlotType = 'AI_AUTOMATED';
  }

  const logEntry = {
    id: `ai_${Date.now()}`,
    type: 'AI_AUTOMATED',
    title: postData.title || 'AI Generated Post',
    timestamp: state.lastGeneratedAt,
    aiIndex: state.aiPostsSinceLastHuman
  };

  state.history.unshift(logEntry);
  if (state.history.length > 50) state.history = state.history.slice(0, 50);

  savePipelineState(state);

  return {
    success: true,
    aiPostsCount: state.aiPostsSinceLastHuman,
    currentSlotType: state.currentSlotType,
    humanSlotTriggered,
    pendingHumanBrief: state.pendingHumanBrief
  };
}

/**
 * Registra la entrega de contenido por parte del Creador Humano.
 * Resetea el contador de IA a 0 y archiva el brief.
 */
export function registerHumanPost(creatorSubmission = {}) {
  const state = loadPipelineState();
  state.totalPostsGenerated += 1;
  state.aiPostsSinceLastHuman = 0;
  state.humanSlotsCompleted += 1;
  state.currentSlotType = 'AI_AUTOMATED';
  const completedBrief = state.pendingHumanBrief;
  state.pendingHumanBrief = null;
  state.lastGeneratedAt = new Date().toISOString();

  const humanEntry = {
    id: `human_${Date.now()}`,
    type: 'HUMAN_CREATOR',
    title: creatorSubmission.title || completedBrief?.subject || 'Human Creator Trade Post',
    creatorAssetUrl: creatorSubmission.assetUrl || creatorSubmission.imagePath || null,
    userNotes: creatorSubmission.notes || '',
    briefRef: completedBrief,
    timestamp: state.lastGeneratedAt
  };

  state.history.unshift(humanEntry);
  if (state.history.length > 50) state.history = state.history.slice(0, 50);

  savePipelineState(state);

  // Guardar en log dedicado de slots humanos
  try {
    let slotsLog = [];
    if (fs.existsSync(HUMAN_SLOTS_LOG_FILE)) {
      slotsLog = JSON.parse(fs.readFileSync(HUMAN_SLOTS_LOG_FILE, 'utf8'));
    }
    slotsLog.push(humanEntry);
    fs.writeFileSync(HUMAN_SLOTS_LOG_FILE, JSON.stringify(slotsLog, null, 2), 'utf8');
  } catch (e) {}

  return {
    success: true,
    message: '✅ Human Creator Slot completado exitosamente. Contador reiniciado a 0.',
    state: getSlotStatus()
  };
}

/**
 * Genera el brief de solicitud prioritaria para el Creador Humano
 */
export function generateHumanCreatorBrief(contextTopic = null) {
  const humanBriefTemplates = [
    {
      subject: "Captura de Entrada Real en MT5 con ratio 1:3+",
      requestedAsset: "Screenshot de tu terminal MT5 mostrando el punto de entrada, Stop Loss protegido en Break Even y objetivo alcanzado.",
      suggestedCopy: "No hay atajos ni fórmulas mágicas. Esto es disciplina de ejecución diaria. 📊 Trade auditado en la bitácora de TradeShare. Arriesgando 0.5% para buscar 2.5R.",
      actionPrompt: "Sube la captura de tu trade de hoy o de la sesión de ayer con el Bot Gestor activo.",
      priority: "ALTA",
      formatNeeded: "1080x1350 (4:5 Feed) o 1080x1920 (9:16 Story)"
    },
    {
      subject: "Foto de tu Estación de Trading en Killzone de Londres / NY",
      requestedAsset: "Foto real de tu escritorio / monitores mostrando TradingView con el gráfico del día y café en mano.",
      suggestedCopy: "08:30 AM en Nueva York. Esperando la toma de liquidez en EUR/USD antes de apretar el gatillo. La paciencia paga más que la impaciencia.",
      actionPrompt: "Toma una foto limpia de tu espacio de trabajo para conectar con la comunidad.",
      priority: "ALTA",
      formatNeeded: "1080x1350 (4:5 Portrait)"
    },
    {
      subject: "Video Selfie / Audio Insight: Lección de Gestión de Riesgo",
      requestedAsset: "Video corto de 20-30s hablando a cámara sobre una regla que te salvó de quemar una cuenta o el cierre por Daily Drawdown.",
      suggestedCopy: "El día que acepté que perder 1R es parte del negocio, dejé de sobreoperar. Si estás en racha negativa, apaga el terminal.",
      actionPrompt: "Graba un video vertical de 25 segundos con tu teléfono compartiendo tu regla #1.",
      priority: "ALTA",
      formatNeeded: "1080x1920 (9:16 Reels/TikTok)"
    },
    {
      subject: "Registro de Bitácora Semanal: Profit Factor & Win-Rate Real",
      requestedAsset: "Captura del dashboard de TradeShare mostrando las estadísticas de las últimas 20 operaciones (win-rate, drawdown máximo, R:R medio).",
      suggestedCopy: "Los números no mienten. Win-rate de 45%, pero esperanza matemática positiva de +1.2R por trade gracias a ratios asimétricos. ¿Tú auditas tus números?",
      actionPrompt: "Exporta una captura de tu resumen semanal de bitácora.",
      priority: "ALTA",
      formatNeeded: "1080x1080 (1:1 Cuadrado) o 1080x1350 (4:5)"
    }
  ];

  const chosen = humanBriefTemplates[Math.floor(Math.random() * humanBriefTemplates.length)];

  return {
    id: `brief_${Date.now()}`,
    createdAt: new Date().toISOString(),
    status: 'PENDING_HUMAN_UPLOAD',
    ...chosen,
    contextTopic: contextTopic?.title || 'Operativa y Gestión Profesional',
    humanSlotRule: 'Regla 3:1 de TradeShare (3 posts IA -> 1 contenido auténtico del creador)'
  };
}

/**
 * Resetea administrativamente el contador de slots
 */
export function forceResetSlotCounter() {
  const state = loadPipelineState();
  state.aiPostsSinceLastHuman = 0;
  state.currentSlotType = 'AI_AUTOMATED';
  state.pendingHumanBrief = null;
  savePipelineState(state);
  return { success: true, message: 'Contador reseteado a 0.', state: getSlotStatus() };
}

// ─── 2. GENERADOR DE TEMAS BASADO EN AURORA TRENDS & SMC ───────────────────────

export const TRADING_DOMAINS = {
  SMC: {
    id: 'smc',
    name: 'Smart Money Concepts & Liquidez Institucional',
    tags: ['#smc', '#orderblocks', '#liquidez', '#killzones', '#smartmoneyconcepts'],
    topics: [
      {
        title: "Order Blocks Mitigados: La Clave para Entradas de Alta Probabilidad",
        hookConcept: "¿Por qué el 90% de los traders entran tarde en los Order Blocks?",
        keyLevels: ["Order Block H1", "Fair Value Gap (FVG)", "Equilibrium 50%"],
        practicalRule: "Nunca entres en el primer toque si no hubo barrido previo de liquidez (Stop Hunt)."
      },
      {
        title: "Stop Hunts en la Apertura de Nueva York: Cómo Evitar la Trampa",
        hookConcept: "A las 09:30 AM NY los bancos barren los stops de Londres antes del movimiento real.",
        keyLevels: ["Buy-Side Liquidity (BSL)", "Sell-Side Liquidity (SSL)", "NY Open 09:30"],
        practicalRule: "Espera entre 15 y 30 minutos tras la campana de apertura para confirmar el Break of Structure (BOS)."
      },
      {
        title: "Zonas de Prima y Descuento: Deja de Comprar Caro",
        hookConcept: "Si estás comprando por encima del 50% de Fibonacci, eres la liquidez de los bancos.",
        keyLevels: ["Discount Zone (<50%)", "Premium Zone (>50%)", "OTE 61.8% - 78.6%"],
        practicalRule: "Compras exclusivamente en Descuento; Ventas exclusivamente en Prima."
      },
      {
        title: "Fair Value Gaps (FVG): El Vacío de Liquidez que el Algoritmo Siempre Rellena",
        hookConcept: "El desbalance institucional deja huellas invisibles para el trader retail.",
        keyLevels: ["Imbalance M15", "Consolidación Pre-Rally", "Mitigación Inmediata"],
        practicalRule: "El FVG solo es válido si se originó con volumen agresivo que rompió un swing anterior."
      }
    ]
  },
  RISK: {
    id: 'risk',
    name: 'Gestión Matemática de Drawdown & Esperanza Matemática',
    tags: ['#gestionderiesgo', '#drawdown', '#propfirms', '#esperanzamatematica', '#bitacora'],
    topics: [
      {
        title: "La Regla del 1% Máximo: La Única Razón por la que los Pros Sobreviven",
        hookConcept: "Con un riesgo del 1%, necesitas 100 operaciones perdedoras seguidas para quebrar.",
        keyLevels: ["Riesgo Fijo 0.5% - 1%", "Ratio 1:3 Asimétrico", "Preservación de Capital"],
        practicalRule: "Calcula el lotaje exacto en función de los pips de Stop Loss antes de presionar Comprar o Vender."
      },
      {
        title: "Circuito de Seguridad: Bloqueo Automático tras -3% de Pérdida Diaria",
        hookConcept: "El revenge trading destruye en 2 horas lo que construiste en 2 meses.",
        keyLevels: ["Daily Drawdown Limit", "Bot Gestor Auto-Lock", "Cooldown Emocional"],
        practicalRule: "Al tocar el límite diario, el Bot Gestor desconecta la operativa y bloquea la cuenta hasta mañana."
      },
      {
        title: "Cómo Pasar Retos de Fondeo de $100K sin Quemar la Cuenta",
        hookConcept: "Las prop firms no buscan traders con 90% de aciertos; buscan gestores de riesgo matemáticos.",
        keyLevels: ["Max Trailing Drawdown", "Profit Target 8%", "R:R Asimétrico 1:2.5"],
        practicalRule: "Reduce tu riesgo al 0.35% por trade durante las fases de evaluación para amortiguar rachas de 5 stops."
      },
      {
        title: "La Matemática del Win-Rate: Por qué Ganar el 40% te Puede Hacer Rentable",
        hookConcept: "El mito del 90% de acierto es el mayor engaño del marketing de trading.",
        keyLevels: ["Win-Rate 40%", "Average Win 3R", "Average Loss 1R", "EV = +0.6R"],
        practicalRule: "Esperanza matemática positiva = (WinRate * WinSize) - (LossRate * LossSize)."
      }
    ]
  },
  PSYCHOLOGY: {
    id: 'psychology',
    name: 'Psicología Institucional & Bitácora Auditada',
    tags: ['#psicotrading', '#disciplina', '#mentetrader', '#markdouglas', '#bitacoradetrading'],
    topics: [
      {
        title: "El Mercado No te Conoce: Elimina el Sesgo de Revancha",
        hookConcept: "El gráfico no te debe nada. Cada vela es un evento independiente e incierto.",
        keyLevels: ["Desapego del Resultado", "Aceptación del Riesgo", "Probabilidad Cuántica"],
        practicalRule: "Define tu pérdida máxima antes de entrar. Si te toca el stop, dale las gracias y pasa al siguiente setup."
      },
      {
        title: "Auditoría de Bitácora: Lo que No se Mide, No se Puede Escalar",
        hookConcept: "Si no registras tus trades con screenshot y emoción, solo estás apostando.",
        keyLevels: ["Registro de R:R Real", "Emoción al Abrir/Cerrar", "Profit Factor Semanal"],
        practicalRule: "Cada domingo audita tus últimos 15 trades en TradeShare para filtrar tus pares con mayor drawdown."
      },
      {
        title: "FOMO en Velas de Noticia (NFP / CPI): La Trampa del Trader Impulsivo",
        hookConcept: "Ver una vela de 50 pips y entrar por impulso es transferir tu capital a los creadores de mercado.",
        keyLevels: ["Alta Volatilidad", "Deslizamiento (Slippage)", "Spread Ampliado"],
        practicalRule: "Nunca operes los primeros 3 minutos de una noticia de alto impacto. Espera el retroceso al Order Block."
      }
    ]
  },
  MARKET_TRENDS: {
    id: 'market_trends',
    name: 'Tendencias en Vivo & Análisis Macro Aurora',
    tags: ['#forexenvivo', '#oro', '#xauusd', '#eurusd', '#cripto', '#nasdaq'],
    topics: [
      {
        title: "Oro (XAU/USD): Zonas Clave de Oferta y Barridos en Récords Históricos",
        hookConcept: "¿Hasta dónde llegará el rally del oro con la inyección institucional?",
        keyLevels: ["Máximos Históricos", "Liquidez en $2,650-$2,700", "Order Block H4"],
        practicalRule: "El oro se mueve por barridos salvajes; usa Stop Loss amplios con lotaje reducido para no ser sacado antes de la expansión."
      },
      {
        title: "EUR/USD en Killzone de Londres: Absorción en Niveles de Soporte",
        hookConcept: "El par reina del Forex sigue respetando las aperturas institucionales de las 03:00 EST.",
        keyLevels: ["London Open", "Previous Day High/Low", "Judas Swing"],
        practicalRule: "Busca la formación de 'Judas Swing' entre las 02:45 y las 03:15 AM para entrar a favor de la tendencia mayor."
      },
      {
        title: "Bitcoin & Cripto: Flujos Institucionales de ETF y Absorción en Spot",
        hookConcept: "La estructura de mercado en BTC responde al milímetro a los conceptos de liquidez institucional.",
        keyLevels: ["VWAP Semanal", "Puntos de Liquidación", "CVD Divergencia"],
        practicalRule: "Monitorea el mapa de liquidaciones de futuros para anticipar el Stop Hunt antes del rebote."
      }
    ]
  }
};

/**
 * Genera un tema inteligente combinando datos del Radar de Tendencias de Aurora y conceptos institucionales
 */
export async function generateDailyTopic(preferredDomain = null) {
  // Intentar leer tendencias frescas del radar
  let trends = [];
  try {
    trends = readTrendsDB();
  } catch (e) {}

  const domainKeys = Object.keys(TRADING_DOMAINS);
  const selectedDomainKey = preferredDomain && TRADING_DOMAINS[preferredDomain.toUpperCase()]
    ? preferredDomain.toUpperCase()
    : domainKeys[Math.floor(Math.random() * domainKeys.length)];

  const domainObj = TRADING_DOMAINS[selectedDomainKey];
  const chosenTopic = domainObj.topics[Math.floor(Math.random() * domainObj.topics.length)];

  // Enriquecer con catalizador de Aurora si está disponible
  let marketCatalyst = null;
  if (trends && trends.length > 0) {
    const matchedTrend = trends.find(t => t.sector?.toLowerCase() === domainObj.id || t.topic);
    if (matchedTrend) {
      marketCatalyst = {
        title: matchedTrend.topic,
        momentum: matchedTrend.momentum,
        sentiment: matchedTrend.sentiment
      };
    }
  }

  const topicId = `topic_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  return {
    topicId,
    domain: domainObj.id,
    domainName: domainObj.name,
    title: chosenTopic.title,
    hookConcept: chosenTopic.hookConcept,
    keyLevels: chosenTopic.keyLevels,
    practicalRule: chosenTopic.practicalRule,
    tags: domainObj.tags,
    marketCatalyst,
    generatedAt: new Date().toISOString()
  };
}

// ─── 3. GENERADOR DE COPYS OMNICANAL CON RETENCIÓN & HOOKS ────────────────────

/**
 * Genera copys completos adaptados a cada plataforma social
 */
export function generateOmnichannelCopies(topic) {
  const title = topic.title;
  const hook = topic.hookConcept;
  const rule = topic.practicalRule;
  const levels = (topic.keyLevels || []).join(' • ');
  const tagsStr = (topic.tags || []).join(' ');

  // 1. Instagram Feed & Threads Portrait (4:5 / 1:1)
  const instagramFeed = {
    hook: `⚠️ ${hook}\n\nLa mayoría de los traders queman cuentas por operar a ciegas. Guarda este post para tu sesión de hoy 👇`,
    body: `🧠 LA VERDAD INSTITUCIONAL:\n\n1️⃣ ${topic.title}\n2️⃣ Niveles clave a monitorear: ${levels}\n3️⃣ Regla no negociable: ${rule}\n\nEn TradeShare auditamos cada trade en una bitácora matemática. No operamos por corazonadas, operamos por probabilidad y gestión de drawdown.`,
    cta: `💬 Comenta "BITACORA" si quieres auditar tus trades como un profesional y dejar de regalarle tu capital al broker.\n\n🔗 Link en biografía para acceder a la suite TradeShare + Aurora OS.`,
    hashtags: `${tagsStr} #tradeshare #auroraos #tradingrentable #metatrader5 #disciplina`
  };

  // 2. Instagram Stories (Secuencia de 3 slides interactivos)
  const instagramStories = [
    {
      slideIndex: 1,
      type: "interactive_hook",
      stickerType: "POLL",
      question: `¿Operas con límite estricto de Drawdown diario?`,
      options: ["Sí, 1% máximo 🛡️", "No, a veces sobreopero ❌"],
      textOverlay: `🚨 ERROR FATAL:\n${hook}`,
      visualCue: "Fondo oscuro con glow cyan y logo TradeShare"
    },
    {
      slideIndex: 2,
      type: "value_breakdown",
      stickerType: "NONE",
      textOverlay: `📊 REGLA CLAVE:\n\n"${rule}"\n\n🎯 Niveles: ${levels}`,
      visualCue: "Gráfico estilizado con Order Block y Liquidity Sweep"
    },
    {
      slideIndex: 3,
      type: "action_conversion",
      stickerType: "LINK_STICKER",
      stickerText: "Auditar mi Trading Gratis",
      linkUrl: "https://trade-share.com/dashboard",
      textOverlay: `⚡ Deja de regalar dinero.\nAccede a la bitácora profesional auditada de TradeShare.`,
      visualCue: "Tarjeta de CTA con badge VIP y mockups del Bot Gestor"
    }
  ];

  // 3. Threads (Hilo de 4 publicaciones con gancho de debate)
  const threads = {
    firstPostHook: `El 95% de los traders que pierden su reto de fondeo no fallan por su análisis técnico. Fallan por esto: 🧵👇`,
    threadPosts: [
      `1/4 👉 ${hook}`,
      `2/4 👉 ${title}.\n\nLos participantes institucionales buscan liquidez en zonas de desbalance. Tu tarea no es predecir, es reaccionar en: ${levels}.`,
      `3/4 👉 Aplica esta regla de inmediato: "${rule}". Con un riesgo del 0.5% y un ratio 1:3, solo necesitas ganar el 40% de tus trades para ser ultra rentable.`,
      `4/4 💬 Debate abierto:\n¿Cuál es la regla de oro que cambió tu trading para siempre? Los leo en respuestas 👇`
    ]
  };

  // 4. Video Script para Reels, TikTok y YouTube Shorts (9:16)
  const shortVideoScript = {
    durationEstimated: "35-45 segundos",
    visualHook0to3s: "Texto gigante en pantalla: 'DEJA DE OPERAR ASÍ' con sonido de alerta o campana.",
    audioVoiceover: `Si estás perdiendo operaciones en la apertura de Nueva York, mira esto con atención. ${hook}. Los algoritmos institucionales siempre barren la liquidez previa antes de iniciar el verdadero movimiento. La próxima vez que veas este patrón, aplica esta regla: ${rule}. Deja de sobreoperar y audita tus números en TradeShare. Comenta 'RIESGO' y te paso la plantilla.`,
    onScreenCaptions: [
      { timestamp: "00:00 - 00:03", text: "❌ EL ERROR QUE QUEMA CUENTAS" },
      { timestamp: "00:04 - 00:15", text: "🏦 CÓMO MUEVEN EL PRECIO LOS BANCOS" },
      { timestamp: "00:16 - 00:28", text: "🎯 REGLA DE ORO DE GESTIÓN" },
      { timestamp: "00:29 - 00:35", text: "🛡️ AUDITA TUS TRADES EN TRADESHARE" }
    ],
    bRollInstructions: "Gráfico de TradingView mostrando barrido de liquidez y flecha de entrada, alternado con captura de la bitácora de TradeShare.",
    soundVibe: "Dark Cyber Synth / Ambient Phonk sutil."
  };

  // 5. Facebook Groups Post (Educativo y de valor comunitario)
  const facebookGroup = {
    title: `[ANÁLISIS INSTITUCIONAL] ${title}`,
    body: `Buenas tardes a toda la comunidad de traders.\n\nHoy quiero compartir un análisis práctico sobre uno de los temas que más errores genera: ${hook}.\n\n📌 3 Puntos Clave para tu Plan de Trading:\n- Identificación de Zonas: ${levels}\n- Regla de Entrada: ${rule}\n- Gestión Matemática: Nunca arriesgues más del 1% por posición ni operes sin bitácora.\n\n¿Ustedes cómo gestionan sus entradas en estas zonas? Abro debate en los comentarios para compartir experiencias.`,
    cta: `Recuerden que la consistencia es un maratón de probabilidades, no una carrera de velocidad.`
  };

  // 6. Publicación para la Comunidad Web de TradeShare
  const tradeshareWebPost = {
    category: topic.domainName,
    title: title,
    bodyMarkdown: `### 🎯 ${title}\n\n> **Axioma de Mercado:** ${hook}\n\n#### 📊 Parámetros y Niveles de Operativa:\n- **Estructura:** ${levels}\n- **Regla de Ejecución:** ${rule}\n- **Gestión de Drawdown:** Arriesgar máximo 0.5% - 1.0% por trade con Take Profit en ratio mínimo 1:2.5.\n\n---\n*Publicado automáticamente por el motor de contenido de Aurora OS & TradeShare.*`
  };

  return {
    instagramFeed,
    instagramStories,
    threads,
    shortVideoScript,
    facebookGroup,
    tradeshareWebPost
  };
}

// ─── 4. GENERADOR DE ARTÍCULOS SEO CON SCHEMA.ORG & OPENGRAPH ─────────────────

/**
 * Genera un artículo SEO completo de alto impacto para el portal TradeShare
 */
export function generateTradeShareSeoArticle(topic, copies = null) {
  const cleanTitle = topic.title.replace(/[:"']/g, '');
  const slug = `como-operar-${topic.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}`;
  const seoTitle = `${topic.title} | Guía SMC y Gestión de Riesgo 2026`;
  const metaDescription = `Aprende ${topic.title.toLowerCase()}. Descubre cómo aplicar conceptos SMC, evitar stop hunts y proteger tu capital con TradeShare.`;

  const primaryKeyword = topic.title.split(':')[0] || 'Gestión de Riesgo en Trading';
  const secondaryKeywords = [
    'Smart Money Concepts',
    'Order Blocks Forex',
    'Gestión de Drawdown',
    'Retos de Fondeo Prop Firms',
    'Bitácora de Trading Auditada',
    'Psicología de Trading Mark Douglas'
  ];

  const publishDate = new Date().toISOString();
  const canonicalUrl = `https://trade-share.com/articulos/${slug}`;
  const ogImageUrl = `https://trade-share.com/images/studio/${slug}_seo_og_1200x630.jpg`;

  // Cuerpo extenso y profesional en Markdown
  const markdownBody = `
# ${topic.title}

> **Resumen Ejecutivo:** En el entorno de mercado actual, la rentabilidad sostenible no depende de adivinar el futuro, sino de dominar la ventaja estadística matemática, los barridos de liquidez institucional y la gestión rigurosa del Drawdown.

---

## 1. El Problema del Trader Retail: ${topic.hookConcept}

La gran mayoría de los participantes individuales cometen el error crítico de operar con sesgos emocionales y sobreapalancamiento. Cuando el precio se aproxima a niveles clave, las órdenes retail suelen acumularse en los mismos puntos previsibles, convirtiéndose en el combustible (liquidez) necesario para que las grandes instituciones bancarias ejecuten sus órdenes de volumen.

Para romper este ciclo destructivo, es indispensable comprender la mecánica de la subasta del mercado financiero.

---

## 2. Anatomía de la Estructura Institucional: Niveles y Conceptos Clave

Para identificar con precisión las zonas de alta probabilidad, debes monitorear sistemáticamente los siguientes elementos:

- **Zonas Estructurales:** ${Array.isArray(topic.keyLevels) ? topic.keyLevels.join(', ') : topic.keyLevels}
- **Desbalances y Vacíos de Liquidez (FVG):** Áreas donde el volumen unilateral dejó ineficiencias que el algoritmo interbancario tiende a rebalancear.
- **Zonas de Prima y Descuento:** Regla matemática elemental: comprar barato en descuento (por debajo del 50% del rango) y vender caro en prima.

| Concepto SMC | Función en el Mercado | Acción Recomendada |
| :--- | :--- | :--- |
| **Order Block (OB)** | Huella de acumulación / distribución bancaria | Esperar mitigación con confirmación en temporalidad menor |
| **Stop Hunt (Barrido)** | Captura de liquidez de stops minoristas | No entrar en el rompimiento falso; esperar el reingreso |
| **Break of Structure (BOS)** | Confirmación de continuación de tendencia | Buscar retroceso a la zona OTE (Optimal Trade Entry) |

---

## 3. Regla Operativa No Negociable

> **"${topic.practicalRule}"**

Implementar esta regla en tu plan operativo reduce drásticamente las pérdidas innecesarias. Cuando un trader acepta la incertidumbre de cada operación individual y se concentra en la serie de 100 operaciones, el estrés psicológico desaparece.

### Parámetros de Gestión Recomendados:
1. **Riesgo Máximo por Posición:** 0.50% al 1.00% del balance de la cuenta.
2. **Ratio Riesgo:Beneficio (R:R):** Mínimo 1:2.5 o 1:3.0.
3. **Límite de Pérdida Diaria (Daily Loss Limit):** Máximo -2.5% a -3.0% diario. Al alcanzarse, el sistema debe bloquear automáticamente la operativa.

---

## 4. Auditoría y Bitácora: El Factor Diferencial de TradeShare

Ninguna estrategia técnica funciona sin una **bitácora auditada**. Registrar cada entrada con captura de pantalla, ratio planificado vs ratio ejecutado y emoción asociada te permite calcular tu Profit Factor real y optimizar tu esperanza matemática.

En **TradeShare** integramos bitácoras inteligentes conectadas a MetaTrader 5 con el Bot Gestor de Aurora OS para asegurar que nunca excedas tus límites de Drawdown.

---

## 5. Preguntas Frecuentes (FAQ)

### ¿Cómo identifico un Order Block válido?
Un Order Block de alta probabilidad debe cumplir tres requisitos: haber causado un rompimiento de estructura previo (BOS), contener un desbalance o FVG adyacente y originarse tras un barrido de liquidez previa.

### ¿Qué porcentaje de capital debo arriesgar en retos de fondeo?
Para cuentas de evaluación de firmas de fondeo (Prop Firms), el riesgo recomendado es del 0.25% al 0.50% por operación. Esto garantiza resistir rachas negativas de 5 a 8 operaciones sin comprometer el límite de Drawdown total.

### ¿Por qué es obligatoria la bitácora de trading?
Porque lo que no se mide no se puede mejorar. La bitácora transforma el trading de una apuesta a un negocio cuantitativo auditable.
`;

  // Schema.org JSON-LD estructurado (Article + FAQPage)
  const schemaJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${canonicalUrl}#article`,
        "isPartOf": {
          "@type": "WebSite",
          "@id": "https://trade-share.com/#website",
          "name": "TradeShare",
          "url": "https://trade-share.com"
        },
        "headline": seoTitle,
        "description": metaDescription,
        "image": ogImageUrl,
        "datePublished": publishDate,
        "dateModified": publishDate,
        "mainEntityOfPage": canonicalUrl,
        "keywords": [primaryKeyword, ...secondaryKeywords].join(', '),
        "author": {
          "@type": "Organization",
          "name": "TradeShare Research & Aurora Intelligence",
          "url": "https://trade-share.com/research"
        },
        "publisher": {
          "@type": "Organization",
          "name": "TradeShare",
          "logo": {
            "@type": "ImageObject",
            "url": "https://trade-share.com/logo.png"
          }
        }
      },
      {
        "@type": "FAQPage",
        "@id": `${canonicalUrl}#faq`,
        "mainEntity": [
          {
            "@type": "Question",
            "name": "¿Cómo identifico un Order Block válido?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Un Order Block de alta probabilidad debe cumplir tres requisitos: haber causado un rompimiento de estructura previo (BOS), contener un desbalance adyacente y originarse tras un barrido de liquidez previa."
            }
          },
          {
            "@type": "Question",
            "name": "¿Qué porcentaje de capital debo arriesgar en retos de fondeo?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Para cuentas de evaluación de prop firms, el riesgo recomendado es del 0.25% al 0.50% por operación para amortiguar cualquier racha negativa sin tocar el límite de Drawdown."
            }
          },
          {
            "@type": "Question",
            "name": "¿Por qué es obligatoria la bitácora de trading?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Porque lo que no se mide no se puede mejorar. La bitácora transforma el trading de una apuesta a un negocio cuantitativo auditable."
            }
          }
        ]
      }
    ]
  };

  // Metadatos OpenGraph y Twitter Cards
  const openGraph = {
    "og:title": seoTitle,
    "og:description": metaDescription,
    "og:image": ogImageUrl,
    "og:url": canonicalUrl,
    "og:type": "article",
    "og:site_name": "TradeShare Platform",
    "article:published_time": publishDate,
    "article:section": topic.domainName || "Trading Institucional",
    "article:tag": primaryKeyword
  };

  const twitterCard = {
    "twitter:card": "summary_large_image",
    "twitter:title": seoTitle,
    "twitter:description": metaDescription,
    "twitter:image": ogImageUrl,
    "twitter:site": "@TradeShareClub"
  };

  // Convertir Markdown a HTML básico semántico
  const htmlBody = `
  <article class="tradeshare-article">
    <header>
      <h1>${escapeHtml(topic.title)}</h1>
      <p class="lead">${escapeHtml(topic.hookConcept)}</p>
    </header>
    <section class="article-content">
      <h2>1. Mecánica Institucional y Liquidez</h2>
      <p>La gran mayoría de los participantes minoristas sufren pérdidas continuas por no comprender cómo se mueven las grandes posiciones de mercado...</p>
      <h2>2. Regla Operativa Clave</h2>
      <blockquote class="pro-rule">
        <strong>Regla de Oro:</strong> ${escapeHtml(topic.practicalRule)}
      </blockquote>
      <h2>3. Parámetros de Riesgo y Drawdown</h2>
      <p>Niveles clave: <code>${escapeHtml(Array.isArray(topic.keyLevels) ? topic.keyLevels.join(' | ') : topic.keyLevels)}</code></p>
    </section>
  </article>
  `;

  const wordCount = markdownBody.split(/\s+/).length;
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

  const articleRecord = {
    slug,
    seoTitle,
    metaDescription,
    canonicalUrl,
    primaryKeyword,
    secondaryKeywords,
    wordCount,
    readingTimeMinutes,
    publishedAt: publishDate,
    markdownBody,
    htmlBody,
    schemaJsonLd,
    openGraph,
    twitterCard,
    ogImageUrl
  };

  // Guardar archivo JSON del artículo
  try {
    const articleFilePath = path.join(ARTICLES_DIR, `${slug}.json`);
    fs.writeFileSync(articleFilePath, JSON.stringify(articleRecord, null, 2), 'utf8');
    articleRecord.filePath = articleFilePath;
  } catch (e) {}

  return articleRecord;
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
}

// ─── 5. PIPELINE INTEGRADO: GENERACIÓN COMPLETA DE CONTENIDO + IMÁGENES ────────

/**
 * Ejecuta el pipeline autónomo completo:
 * 1. Verifica estado de Human Creator Slot.
 * 2. Si es turno de IA: Genera Tema + Copys Omnicanal + Artículo SEO + Pack de Imágenes en 4 ratios.
 * 3. Si es turno de Creador Humano: Devuelve el Brief prioritario para el usuario.
 */
export async function generateAutonomousContentPackage(options = {}) {
  const slotStatus = getSlotStatus();

  // Si el slot humano está activo y no se forzó override de IA, devolver la solicitud del creador
  if (slotStatus.isHumanSlotActive && !options.forceAi) {
    console.log('🛑 [content-engine] HUMAN CREATOR SLOT ACTIVO (Cada 3 posts de IA se requiere 1 trade/foto real).');
    
    // Generar tarjeta visual de solicitud de creador para historias/feed
    const brief = slotStatus.pendingHumanBrief || generateHumanCreatorBrief();
    const cardRes = await generateVisualCard({
      type: 'creator_slot_card',
      title: brief.subject,
      instruction: brief.actionPrompt,
      tip: brief.suggestedCopy
    }, 'feed_portrait', {
      outputPath: path.join(DEFAULT_OUTPUT_DIR, `human_slot_brief_${Date.now()}.jpg`)
    });

    return {
      success: true,
      slotType: 'HUMAN_CREATOR_REQUIRED',
      message: '🚨 Turno de Contenido Auténtico del Creador (Regla 3:1 activa). Por favor proporciona una captura o foto de trading.',
      slotStatus,
      creatorBrief: brief,
      briefPreviewImage: cardRes.outputPath
    };
  }

  console.log(`🚀 [content-engine] Generando Post Autónomo de IA (Slot ${slotStatus.aiPostsCount + 1}/3)...`);

  // 1. Generar Tema
  const topic = await generateDailyTopic(options.domain);

  // 2. Generar Copys Omnicanal
  const copies = generateOmnichannelCopies(topic);

  // 3. Generar Artículo SEO Web
  const seoArticle = generateTradeShareSeoArticle(topic, copies);

  // 4. Generar o Procesar Imágenes en todos los Ratios Pixel-Perfect
  let imageManifest = null;
  const baseName = `post_${topic.domain}_${Date.now()}`;

  if (options.sourceImagePath && fs.existsSync(options.sourceImagePath)) {
    // Redimensionar imagen externa existente con Zero-Crop & Smart Ambient Blur
    console.log(`🖼️ Redimensionando imagen externa con Sharp Studio: ${options.sourceImagePath}`);
    const batchRes = await batchExportAllRatios(options.sourceImagePath, DEFAULT_OUTPUT_DIR, baseName, {
      watermark: true,
      mode: 'smart_blur'
    });
    imageManifest = batchRes.exportedFiles;
  } else {
    // Generar tarjeta visual sintética de alta conversión con gráficos y citas
    console.log(`🎨 Generando Tarjeta Visual de Trading Sintética en todos los ratios...`);
    const cardData = {
      type: topic.domain === 'smc' ? 'smc_setup' : 'trading_quote',
      quote: topic.hookConcept,
      author: 'TradeShare Research • Aurora OS',
      category: topic.domainName,
      metric: '🎯 Drawdown Máx: 1% • R:R 1:3 • Asimetría Positiva',
      pair: topic.domain === 'smc' ? 'EUR / USD' : 'XAU / USD',
      setupName: topic.title,
      takeaway: topic.practicalRule
    };

    imageManifest = {};
    const targets = [
      { key: 'feed_portrait', preset: FORMAT_PRESETS.feed_portrait, suffix: 'feed_4x5.jpg' },
      { key: 'feed_square', preset: FORMAT_PRESETS.feed_square, suffix: 'square_1x1.jpg' },
      { key: 'vertical_story_reel', preset: FORMAT_PRESETS.vertical_story_reel, suffix: 'vertical_9x16.jpg' },
      { key: 'web_seo_og', preset: FORMAT_PRESETS.web_seo_og, suffix: 'seo_og_1200x630.jpg' }
    ];

    for (const item of targets) {
      const outPath = path.join(DEFAULT_OUTPUT_DIR, `${baseName}_${item.suffix}`);
      const res = await generateVisualCard(cardData, item.preset, { outputPath: outPath });
      imageManifest[item.key] = {
        preset: item.preset.id,
        name: item.preset.name,
        width: res.info.width,
        height: res.info.height,
        aspectRatio: item.preset.aspectRatio,
        filePath: outPath,
        fileName: `${baseName}_${item.suffix}`,
        sizeBytes: res.info.size
      };
    }
  }

  // 5. Registrar el post en el contador de IA
  const slotResult = registerAIPost({
    title: topic.title,
    topic
  });

  // 6. Guardar en Marketing Vault si existe
  try {
    let vault = [];
    if (fs.existsSync(VAULT_PATH)) {
      vault = JSON.parse(fs.readFileSync(VAULT_PATH, 'utf8'));
    }
    const vaultEntry = {
      id: topic.topicId,
      title: topic.title,
      domain: topic.domain,
      createdAt: new Date().toISOString(),
      copies,
      seoArticle: {
        slug: seoArticle.slug,
        seoTitle: seoArticle.seoTitle,
        canonicalUrl: seoArticle.canonicalUrl
      },
      images: imageManifest,
      slotInfo: {
        aiSlotNumber: slotResult.aiPostsCount,
        nextIsHuman: slotResult.humanSlotTriggered
      }
    };
    vault.unshift(vaultEntry);
    fs.writeFileSync(VAULT_PATH, JSON.stringify(vault.slice(0, 100), null, 2), 'utf8');
  } catch (e) {}

  return {
    success: true,
    slotType: 'AI_AUTOMATED',
    topic,
    copies,
    seoArticle,
    images: imageManifest,
    slotResult,
    nextSlotStatus: getSlotStatus()
  };
}

// ─── 6. WRAPPERS DE COMPATIBILIDAD CON ENDPOINTS SERVER.MJS ───────────────────

/**
 * Wrapper para POST /api/autonomous/generate-daily-pack
 */
export async function generateDailyAutonomousPack(options = {}) {
  const result = await generateAutonomousContentPackage({ ...options, forceAi: true });
  
  if (result.success && result.topic) {
    const imagesNorm = {};
    if (result.images) {
      if (result.images.feed_square) imagesNorm.square = `/media/studio/${result.images.feed_square.fileName}`;
      if (result.images.feed_portrait) imagesNorm.portrait = `/media/studio/${result.images.feed_portrait.fileName}`;
      if (result.images.vertical_story_reel) imagesNorm.vertical = `/media/studio/${result.images.vertical_story_reel.fileName}`;
      if (result.images.web_seo_og) imagesNorm.horizontal = `/media/studio/${result.images.web_seo_og.fileName}`;
    }

    return {
      success: true,
      message: '✨ Pack Diario Autónomo generado con éxito (4 Formatos Exactos + Copys Omnicanal + Artículo SEO)',
      pack: {
        id: result.topic.topicId,
        title: result.topic.title,
        domain: result.topic.domain,
        domainName: result.topic.domainName,
        category: result.topic.domainName,
        hook: result.topic.hookConcept,
        takeaway: result.topic.practicalRule,
        images: imagesNorm,
        copies: result.copies,
        seoArticle: result.seoArticle,
        scheduledAt: new Date(Date.now() + 3600000 * 2).toISOString()
      },
      slotStatus: getCreatorSlotStatus()
    };
  }

  return result;
}

/**
 * Wrapper para GET /api/autonomous/creator-slot-status
 */
export function getCreatorSlotStatus() {
  const baseStatus = getSlotStatus();
  const isCreatorTurn = baseStatus.isHumanSlotActive;
  const aiCount = baseStatus.aiPostsCount;
  const maxAi = baseStatus.maxAiConsecutivePosts;

  let badge = '';
  if (isCreatorTurn) {
    badge = `IA: ${aiCount} posts | Tu turno: Sube tu trade`;
  } else {
    const remaining = maxAi - aiCount;
    badge = `IA: ${aiCount}/${maxAi} posts | Siguiente turno en ${remaining} post(s)`;
  }

  return {
    success: true,
    aiPostsCount: aiCount,
    humanPostsCount: baseStatus.humanSlotsCompleted,
    aiPostsSinceLastHuman: aiCount,
    cadenceTarget: maxAi,
    ratioText: `${maxAi}:1 (${maxAi} IA : 1 Creador)`,
    isCreatorTurn,
    badge,
    pendingHumanBrief: baseStatus.pendingHumanBrief,
    suggestions: [
      {
        title: "📸 Captura de Trade Ganador / Setup NQ/Oro",
        hint: "Sube el screenshot de tu entrada en velas de 5m con tu ratio R:R y la explicación del setup."
      },
      {
        title: "🛡️ Bitácora de Gestión de Drawdown / Break Even",
        hint: "Muestra cómo protegiste tu capital en una sesión difícil y evitaste el revenge trading."
      },
      {
        title: "💡 Lección del Día / Trade en Stop Loss Auditado",
        hint: "La transparencia genera máxima autoridad: explica qué aprendiste de un SL controlado."
      }
    ]
  };
}

/**
 * Wrapper para POST /api/autonomous/upload-creator-post
 */
export async function saveCreatorPostUpload(postData = {}) {
  const {
    imageBase64,
    mediaUrl,
    title = 'Trade Real del Creador',
    description = '',
    tradeType = 'Ganador',
    pnl = '+2.5R',
    asset = 'NQ/Oro'
  } = postData;

  let sourceBuffer = null;

  if (imageBase64) {
    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
    sourceBuffer = Buffer.from(cleanBase64, 'base64');
  } else if (mediaUrl) {
    const localPath = mediaUrl.startsWith('/') ? path.join(PROJECT_ROOT, 'public', mediaUrl) : mediaUrl;
    if (fs.existsSync(localPath)) {
      sourceBuffer = fs.readFileSync(localPath);
    }
  }

  if (!sourceBuffer) {
    throw new Error('Se requiere una imagen en base64 o ruta válida para procesar el trade del creador');
  }

  const baseName = `creator_${Date.now()}`;
  const batchRes = await batchExportAllRatios(sourceBuffer, DEFAULT_OUTPUT_DIR, baseName, {
    watermark: true,
    mode: 'smart_blur'
  });

  const formats = {
    square: `/media/studio/${baseName}_square.jpg`,
    vertical: `/media/studio/${baseName}_vertical.jpg`,
    horizontal: `/media/studio/${baseName}_og_seo.jpg`
  };

  const humanSlotRes = registerHumanPost({
    title: `📸 Trade Creador: ${title} (${asset} ${pnl})`,
    notes: description,
    images: formats,
    tradeDetails: { tradeType, pnl, asset }
  });

  return {
    success: true,
    message: '🎉 ¡Trade del creador procesado, adaptado a todos los formatos y agendado con éxito!',
    formats,
    post: humanSlotRes.post,
    slotStatus: getCreatorSlotStatus()
  };
}

// ─── 7. CLI RUNNER ────────────────────────────────────────────────────────────

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  (async () => {
    console.log('🤖 [autonomous-content-engine] Ejecución directa vía CLI.');
    const args = process.argv.slice(2);

    if (args.includes('--status')) {
      console.log('📊 Estado del Pipeline y Human Creator Slots:');
      console.log(JSON.stringify(getCreatorSlotStatus(), null, 2));
      return;
    }

    if (args.includes('--reset-slots')) {
      console.log(forceResetSlotCounter());
      return;
    }

    console.log('⚙️ Ejecutando ciclo de generación de contenido...');
    const result = await generateDailyAutonomousPack();
    console.log('✅ Resultado:', result.message);
  })();
}
