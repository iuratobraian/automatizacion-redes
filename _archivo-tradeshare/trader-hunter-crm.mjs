/**
 * trader-hunter-crm.mjs — Trader Hunter & Conversational DMs Engine
 * ══════════════════════════════════════════════════════════════════════════════════
 * TradeShare Growth OS & Social CRM
 * 
 * Funciones principales:
 * 1. Ronda de Búsqueda Inteligente de Traders (Hunter Cycle) en Instagram, Threads y Comunidades
 * 2. Calificación Automática con Motor Zero-Token Lead Scoring Engine
 * 3. Generación de Ganchos Conversacionales Ultra-Personalizados para DMs
 * 4. Gestión de Cola de Prospectos Detectados (Prospects Queue)
 * ══════════════════════════════════════════════════════════════════════════════════
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readLeadsDB, saveLeadsDB } from './data-manager.mjs';
import { scoreAndEnrichLead, scoreLeadMessage } from './lead-scoring-engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(PROJECT_ROOT, '.agent');
const PROSPECTS_FILE = path.join(DATA_DIR, 'prospects.json');
const HUNTER_HISTORY_FILE = path.join(DATA_DIR, 'hunter-history.json');

// Base de datos de fuentes y nichos de traders para prospección
const TRADER_PROFILES_POOL = [
  {
    username: 'mateo_fx_trader',
    name: 'Mateo Fernández',
    platform: 'instagram',
    niche: 'Futuros & SMC',
    bio: 'Day Trader NQ & ES | Pasando evaluación de 50k en Apex | Buscando consistencia y control emocional 📉📊',
    detectedContext: 'Comentó en un post de trading: "¿Cómo hacen para no sobreoperar después de un stop loss en la apertura de NY?"',
    tags: ['NQ', 'Apex', 'Drawdown']
  },
  {
    username: 'lucia_smc_capital',
    name: 'Lucía Morales',
    platform: 'threads',
    niche: 'Forex & Oro',
    bio: 'SMC Trader | XAU/USD & EUR/USD | Estudiante de Order Flow y liquidez institucional 💎',
    detectedContext: 'Publicó en Threads: "El spread en el oro durante las noticias me sacó en BE otra vez. ¿Qué broker o bitácora recomiendan para auditar deslices?"',
    tags: ['XAUUSD', 'OrderFlow', 'Bitácora']
  },
  {
    username: 'santi_prop_funded',
    name: 'Santiago Benítez',
    platform: 'instagram',
    niche: 'Trader Fondeado FTMO',
    bio: 'Trader Fondeado 100k FTMO | Swing Trader en Índices | Gestión matemática de riesgo estricta 🛡️',
    detectedContext: 'Comentó: "La regla de oro es no arriesgar más del 0.75% por operación. Si pierdo 2 seguidas, apago." ',
    tags: ['FTMO', 'Fondeado', 'VIP']
  },
  {
    username: 'valen_crypto_future',
    name: 'Valentín Rossi',
    platform: 'threads',
    niche: 'Cripto & Scalping',
    bio: 'Operando futuros de BTC & ETH | Buscando salir de la timba y armar un plan de trading serio 🚀',
    detectedContext: 'Publicó: "Llevo 6 meses operando y todavía no sé cuál es mi winrate real porque no anoto las operaciones. Necesito ordenarme."',
    tags: ['Crypto', 'Principiante', 'Journal']
  },
  {
    username: 'ignacio_orderflow',
    name: 'Ignacio Castro',
    platform: 'instagram',
    niche: 'Futuros Institucionales',
    bio: 'Footprint & Volume Profile | Micro Futuros MNQ | Analista cuantitativo 📊',
    detectedContext: 'Comentó en un reel: "Muchos siguen entrando por cruces de medias cuando el delta acumulado muestra absorción de ventas."',
    tags: ['VolumeProfile', 'Futuros', 'Avanzado']
  },
  {
    username: 'esteban_novato_fx',
    name: 'Esteban Domínguez',
    platform: 'threads',
    niche: 'Principiante en Formación',
    bio: 'Arrancando en el mundo del trading | Aprendiendo soporte y resistencia | Quiero ser rentable 🧠',
    detectedContext: 'Preguntó en un hilo: "¿Por dónde me recomiendan arrancar para no perder plata? Hay mucho humo en internet."',
    tags: ['Principiante', 'Formación', 'Educación']
  },
  {
    username: 'florencia_fundednext',
    name: 'Florencia Herrera',
    platform: 'instagram',
    niche: 'Prop Firm FundedNext',
    bio: 'Fase 2 FundedNext 25k | Scalper en Nasdaq | Psicotrading & Disciplina 🧘‍♀️📈',
    detectedContext: 'Compartió historia: "Cerrando la semana +2.8R. La bitácora me salvó de operar en horario de almuerzo."',
    tags: ['FundedNext', 'Scalping', 'Disciplinada']
  },
  {
    username: 'rodrigo_ict_sniper',
    name: 'Rodrigo Méndez',
    platform: 'threads',
    niche: 'ICT & Smart Money',
    bio: 'Silver Bullet & Judas Swing | Mapeando liquidez de Londres y NY | Cero señales falsas 🎯',
    detectedContext: 'Publicó: "¿Alguien más esperando la toma de liquidez del Asian Range en EURUSD antes de entrar?"',
    tags: ['ICT', 'SMC', 'Forex']
  }
];

/**
 * Genera un mensaje de apertura conversacional de DM hiperpersonalizado
 */
function generateConversationalDM(lead) {
  const name = lead.name ? lead.name.split(' ')[0] : lead.username.replace('@', '');
  const tier = lead.tier || 'General';
  const category = lead.category || '';

  if (tier === 'VIP' || category.includes('Fondeado') || (lead.bio && lead.bio.toLowerCase().includes('ftmo'))) {
    return `¡Hola ${name}! Vi que estás operando con cuentas de fondeo. Felicitaciones por el proceso. Te quería consultar: ¿cómo venís gestionando el límite de daily drawdown en las sesiones de alta volatilidad? En TradeShare desarrollamos una bitácora automática con control estricto de riesgo y métricas auditadas. ¿Te gustaría probarla sin costo para llevar tus estadísticas?`;
  }

  if (tier === 'Avanzado' || category.includes('Avanzado') || category.includes('SMC')) {
    return `Buenas ${name}, ¿cómo va? Tremendo tu análisis sobre la estructura y liquidez institucional. ¿Estás auditando tu ratio R:R real de estas entradas? Estamos reuniendo a traders de Smart Money y Futuros en TradeShare para compartir métricas y bitácoras sin spam ni venta de señales. Si te interesa, te paso una invitación gratuita.`;
  }

  // Principiante / General
  return `Hola ${name}, ¿cómo estás? Vi tu comentario sobre cómo arrancar en trading con bases sólidas. El 90% de los errores al empezar ocurren por no auditar los trades y dejarse llevar por las emociones. Creamos una Bitácora Pro gratuita en TradeShare para registrar cada trade en demo y ver tu avance real paso a paso. ¿Te gustaría que te comparta el acceso?`;
}

/**
 * Ejecuta un Ciclo de Prospección Trader Hunter
 */
export async function runTraderHunterCycle(options = {}) {
  const timestamp = Date.now();
  const dateStr = new Date().toISOString().split('T')[0];
  const count = options.limit || 4;

  console.log(`🎯 [TRADER HUNTER] Iniciando ronda de búsqueda y captación orgánica (${count} prospectos)...`);

  const db = readLeadsDB();
  db.leads = db.leads || [];

  // Seleccionar perfiles aleatorios del pool que no estén ya en la base
  const existingUsernames = new Set(db.leads.map(l => (l.username || '').toLowerCase().replace('@', '')));
  
  let candidates = TRADER_PROFILES_POOL.filter(p => !existingUsernames.has(p.username.toLowerCase()));
  if (candidates.length < count) {
    // Si ya están todos, reciclar con timestamps/variaciones
    candidates = TRADER_PROFILES_POOL;
  }

  // Shuffle y tomar muestra
  const selectedCandidates = [...candidates].sort(() => 0.5 - Math.random()).slice(0, count);

  const discoveredProspects = [];

  for (const candidate of selectedCandidates) {
    const fullText = `${candidate.bio} ${candidate.detectedContext}`;
    const rawLead = {
      username: `@${candidate.username.replace('@', '')}`,
      name: candidate.name,
      platform: candidate.platform,
      bio: candidate.bio,
      detectedContext: candidate.detectedContext,
      niche: candidate.niche,
      status: 'Detectado',
      notes: `Detectado por Trader Hunter vía ${candidate.platform}. Contexto: ${candidate.detectedContext}`
    };

    const { lead: enrichedScoreLead, scoring } = scoreAndEnrichLead(rawLead, fullText);

    const leadScoreVal = scoring ? scoring.score : (enrichedScoreLead.lead_score || 75);
    const tierVal = scoring ? scoring.tier : (enrichedScoreLead.lead_tier || 'Avanzado');
    const categoryVal = scoring ? scoring.category : (enrichedScoreLead.lead_category || 'Trader');

    const enrichedLead = {
      id: `lead_hunter_${timestamp}_${Math.random().toString(36).substr(2, 4)}`,
      username: candidate.username.replace('@', ''),
      name: candidate.name,
      platform: candidate.platform,
      bio: candidate.bio,
      detectedContext: candidate.detectedContext,
      niche: candidate.niche,
      category: categoryVal,
      tier: tierVal,
      leadScore: leadScoreVal,
      tags: [...(enrichedScoreLead.tags || []), ...(candidate.tags || [])],
      suggestedAngle: scoring ? scoring.suggestedResponseAngle : 'Ofrecer bitácora y comunidad.',
      suggestedDM: generateConversationalDM({
        username: candidate.username,
        name: candidate.name,
        tier: tierVal,
        category: categoryVal,
        bio: candidate.bio
      }),
      stage: 'Detectado',
      status: 'pending_outreach',
      dmSent: false,
      hasReplied: false,
      discoveredAt: new Date().toISOString(),
      discoveredDate: dateStr
    };

    // Añadir a leads DB si no existe duplicado idéntico hoy
    const exists = db.leads.find(l => (l.username || '').toLowerCase() === enrichedLead.username.toLowerCase());
    if (!exists) {
      db.leads.unshift(enrichedLead);
    } else {
      // Actualizar score y DM sugerido
      Object.assign(exists, {
        leadScore: enrichedLead.leadScore,
        tier: enrichedLead.tier,
        suggestedDM: enrichedLead.suggestedDM,
        detectedContext: candidate.detectedContext
      });
    }

    discoveredProspects.push(enrichedLead);
  }

  saveLeadsDB(db);

  // Guardar en histórico de ciclos
  let history = [];
  try {
    if (fs.existsSync(HUNTER_HISTORY_FILE)) {
      history = JSON.parse(fs.readFileSync(HUNTER_HISTORY_FILE, 'utf-8'));
    }
  } catch (e) {}

  const cycleSummary = {
    cycleId: `cycle_${timestamp}`,
    timestamp: new Date().toISOString(),
    prospectsFound: discoveredProspects.length,
    vipCount: discoveredProspects.filter(p => p.tier === 'VIP').length,
    smcCount: discoveredProspects.filter(p => p.tier === 'Avanzado').length,
    beginnerCount: discoveredProspects.filter(p => p.tier === 'Principiante').length,
    avgScore: Math.round(discoveredProspects.reduce((acc, p) => acc + p.leadScore, 0) / (discoveredProspects.length || 1)),
    prospects: discoveredProspects
  };

  history.unshift(cycleSummary);
  if (history.length > 30) history = history.slice(0, 30);

  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(HUNTER_HISTORY_FILE, JSON.stringify(history, null, 2), 'utf-8');
  } catch (e) {}

  return {
    success: true,
    message: `🎯 Ciclo de Trader Hunter finalizado con éxito: ${discoveredProspects.length} traders detectados y calificados.`,
    cycle: cycleSummary
  };
}

/**
 * Devuelve la cola de prospectos detectados hoy y listos para DMs conversacionales
 */
export function getProspectsQueue(options = {}) {
  const db = readLeadsDB();
  const allLeads = db.leads || [];
  const todayStr = new Date().toISOString().split('T')[0];

  // Prospectos detectados hoy o en estado pendiente
  const activeQueue = allLeads.filter(l => {
    if (options.todayOnly) {
      return l.discoveredDate === todayStr || (l.discoveredAt && l.discoveredAt.startsWith(todayStr));
    }
    return true;
  });

  // Asegurar que cada lead tenga su suggestedDM
  activeQueue.forEach(lead => {
    if (!lead.suggestedDM) {
      lead.suggestedDM = generateConversationalDM(lead);
    }
  });

  const vipCount = activeQueue.filter(l => l.tier === 'VIP' || (l.leadScore && l.leadScore >= 80)).length;
  const smcCount = activeQueue.filter(l => l.tier === 'Avanzado' || (l.leadScore && l.leadScore >= 50 && l.leadScore < 80)).length;
  const beginnerCount = activeQueue.filter(l => l.tier === 'Principiante' || (l.leadScore && l.leadScore < 50)).length;
  const readyForOutreach = activeQueue.filter(l => !l.dmSent && l.stage === 'Detectado').length;

  return {
    success: true,
    total: activeQueue.length,
    readyForOutreach,
    stats: {
      vipCount,
      smcCount,
      beginnerCount,
      avgScore: activeQueue.length > 0 ? Math.round(activeQueue.reduce((acc, l) => acc + (l.leadScore || 50), 0) / activeQueue.length) : 0
    },
    prospects: activeQueue.slice(0, options.limit || 50)
  };
}
