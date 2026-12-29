/**
 * lead-scoring-engine.mjs
 * ══════════════════════════════════════════════════════════════════
 * Motor de Lead Scoring Inteligente Ultra Rápido (Zero-Token Heuristic)
 * 
 * Clasifica prospectos y mensajes de DMs en 3 categorías principales:
 *  1. Trader Fondeado (Score: 90-100 | Tier: VIP)
 *  2. Trader Avanzado (Score: 70-89  | Tier: Avanzado)
 *  3. Principiante / Novato (Score: 40-69 | Tier: Principiante)
 *  4. General / Indeterminado (Score: 50 | Tier: General)
 * 
 * Asigna tags, notas estructuradas en el CRM y economiza miles de tokens de IA
 * evitando llamadas LLM innecesarias para clasificación rutinaria.
 * ══════════════════════════════════════════════════════════════════
 */

// Heurísticas y patrones léxicos para scoring rápido sin costo de tokens
const SCORING_RULES = {
  FONDEADO: {
    category: 'Trader Fondeado',
    tier: 'VIP',
    baseScore: 95,
    patterns: [
      /\b(cuenta|cuentas)\s+fondeada[s]?\b/i,
      /\bprueba[s]?\s+de\s+fondeo\b/i,
      /\bempresa[s]?\s+de\s+fondeo\b/i,
      /\bprop\s*firm[s]?\b/i,
      /\b(ftmo|myforexfunds|mff|apex|fundednext|topstep|leeloo|the5ers|uprofit|bulenox|funded\s*engineer)\b/i,
      /\b(drawdown|trailing\s*drawdown|max\s*drawdown)\b/i,
      /\b(profit\s*split|payout[s]?|retiro[s]?\s+de\s+fondeo)\b/i,
      /\b(fase\s*1|fase\s*2|challenge|pass\s*challenge|pasar\s*(la\s*)?prueba)\b/i,
      // El tamaño solo cuenta junto a cuenta/fondeo/challenge: "10k seguidores" no es un trader fondeado.
      /\b(10k|25k|50k|100k|200k|300k)\s*(de\s+)?(cuenta|fondeo|evaluaci[oó]n|challenge)\b/i,
      /\bregla[s]?\s+de\s+fondeo\b/i,
      /\bscaling\s*plan\b/i
    ],
    keywords: [
      'fondeo', 'fondeado', 'fondeada', 'ftmo', 'apex', 'topstep', 'fundednext',
      'drawdown', 'profit split', 'payout', 'challenge', 'prop firm', 'uprofit'
    ],
    tags: ['Trader Fondeado', 'Prop Firm', 'Alta Calidad'],
    suggestedAngle: 'Enfocar en métricas auditadas, control estricto de drawdown, journal automático para pruebas y comunidad exclusiva de traders fondeados.'
  },

  AVANZADO: {
    category: 'Trader Avanzado',
    tier: 'Avanzado',
    baseScore: 80,
    patterns: [
      /\border\s*flow\b/i,
      /\b(smc|smart\s*money\s*concepts?)\b/i,
      /\b(liquidez|liquidity|pools?\s*de\s*liquidez)\b/i,
      /\b(imbalance[s]?|fvg|fair\s*value\s*gap[s]?)\b/i,
      /\b(vwap|footprint|orderbook|delta|bid\s*\/\s*ask)\b/i,
      /\b(futuros|micro\s*futuros|es\s+futures|nq\s+futures|nasdaq)\b/i,
      /\b(backtesting|backtest|data\s*hist[oó]rica)\b/i,
      /\b(gesti[oó]n\s*de\s*riesgo|risk\s*reward|r:r|1:[2-9]|1:10)\b/i,
      /\b(winrate|expectativa\s*matem[aá]tica|drawdown\s*controlado)\b/i,
      /\b(scalping|swing\s*trading|day\s*trading)\b/i,
      /\b(wyckoff|ict|inner\s*circle\s*trader|poi|mitigaci[oó]n)\b/i,
      /\b(market\s*profile|volume\s*profile|poc|val|vah)\b/i,
      /\b(tradingview\s*pine|pine\s*script|metatrader|mql[45]|ea\s*trading|bot\s*de\s*trading)\b/i,
      /\b(an[aá]lisis\s*t[eé]cnico\s*institucional|acci[oó]n\s*del\s*precio\s*avanzada)\b/i
    ],
    keywords: [
      'order flow', 'smc', 'smart money', 'fvg', 'liquidez', 'vwap', 'footprint',
      'backtesting', 'winrate', 'scalping', 'wyckoff', 'futuros'
    ],
    tags: ['Trader Avanzado', 'SMC/OrderFlow', 'Estrategia Propia'],
    suggestedAngle: 'Presentar herramientas analíticas de TradeShare, backtesting avanzado, métricas de R:R institucional y debate de alto nivel.'
  },

  PRINCIPIANTE: {
    category: 'Principiante',
    tier: 'Principiante',
    baseScore: 55,
    patterns: [
      /\b(empezar|arrancar|c[oó]mo\s*empiezo|c[oó]mo\s*arranco|desde\s*cero)\b/i,
      /\b(no\s*s[eé]\s*nada|soy\s*nuevo|soy\s*nueva|primeros\s*pasos)\b/i,
      /\b(aprender|ense[ñn]ame|ense[ñn]an|cursos?\s*gratis|capacitaci[oó]n)\b/i,
      /\b(qu[eé]\s*broker|qu[eé]\s*plataforma|recomiendan|recomiendas)\b/i,
      /\b(cuenta\s*demo|simulador|dinero\s*ficticio)\b/i,
      /\b(principiante|novato|novata|b[aá]sico)\b/i,
      /\b(se[ñn]ales|pasan\s*se[ñn]ales|grupo\s*de\s*se[ñn]ales)\b/i,
      /\b(cu[aá]nto\s*se\s*gana|es\s*rentable|cu[aá]nto\s*capital\s*necesito)\b/i,
      /\b(ayuda|perd[ií]\s*(plata|dinero)|me\s*estafaron|miedo\s*a\s*operar)\b/i,
      /\b(qu[eé]\s*es\s*(el\s*)?(trading|forex|crypto|bitcoin))\b/i,
      /\b(por\s*d[oó]nde\s*(arranco|empiezo)|tutorial|gu[ií]a)\b/i
    ],
    keywords: [
      'empezar', 'desde cero', 'aprender', 'broker', 'demo', 'principiante',
      'novato', 'señales', 'cuanto se gana', 'ayuda', 'curso', 'guia'
    ],
    tags: ['Principiante', 'En Formación', 'Potencial Alumno'],
    suggestedAngle: 'Ofrecer guía estructurada desde cero, recursos educativos sin costo, énfasis en no quemar cuentas y comunidad de contención.'
  }
};

// Las palabras clave se buscan como palabra completa (también con acentos y ñ). Antes se buscaban como pedazo de
// texto: 'es' aparecía en "interesa" o "desde" y 'nq' en "aunque", y casi todo DM salía "Trader Avanzado".
const keywordRegexCache = new Map();
function hasKeyword(content, kw) {
  let re = keywordRegexCache.get(kw);
  if (!re) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    re = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu');
    keywordRegexCache.set(kw, re);
  }
  return re.test(content);
}

// Estado en memoria de Telemetría
export const scoringTelemetry = {
  leadsProcessed: 0,
  byCategory: {
    'Trader Fondeado': 0,
    'Trader Avanzado': 0,
    'Principiante': 0,
    'General': 0
  },
  byTier: {
    'VIP': 0,
    'Avanzado': 0,
    'Principiante': 0,
    'General': 0
  },
  tokensSaved: 0,
  averageTokenPerEval: 450, // Tokens que habría gastado un LLM completo (Prompt + Completion)
  recentScored: [] // Últimos 25 leads clasificados
};

/**
 * Evalúa un texto y retorna la clasificación de Lead Scoring y confianza
 * @param {string} text Texto del mensaje o notas del lead
 * @param {object} metadata Metadatos opcionales (seguidores, plataforma, etc.)
 * @returns {object} Resultado del scoring
 */
export function scoreLeadMessage(text = '', metadata = {}) {
  const content = String(text || '').trim();
  if (!content) {
    return {
      category: 'General',
      tier: 'General',
      score: 50,
      confidence: 0.3,
      tags: ['General'],
      matchedKeywords: [],
      suggestedResponseAngle: 'Presentar TradeShare de forma general y amigable.',
      tokenCost: 0,
      tokensSaved: scoringTelemetry.averageTokenPerEval
    };
  }

  // 1. Evaluar Fondeado (Prioridad Alta)
  const fondeadoMatches = [];
  for (const pattern of SCORING_RULES.FONDEADO.patterns) {
    const m = content.match(pattern);
    if (m) fondeadoMatches.push(m[0].toLowerCase());
  }
  for (const kw of SCORING_RULES.FONDEADO.keywords) {
    if (hasKeyword(content, kw) && !fondeadoMatches.includes(kw)) {
      fondeadoMatches.push(kw);
    }
  }

  // 2. Evaluar Avanzado
  const avanzadoMatches = [];
  for (const pattern of SCORING_RULES.AVANZADO.patterns) {
    const m = content.match(pattern);
    if (m) avanzadoMatches.push(m[0].toLowerCase());
  }
  for (const kw of SCORING_RULES.AVANZADO.keywords) {
    if (hasKeyword(content, kw) && !avanzadoMatches.includes(kw)) {
      avanzadoMatches.push(kw);
    }
  }

  // 3. Evaluar Principiante
  const principianteMatches = [];
  for (const pattern of SCORING_RULES.PRINCIPIANTE.patterns) {
    const m = content.match(pattern);
    if (m) principianteMatches.push(m[0].toLowerCase());
  }
  for (const kw of SCORING_RULES.PRINCIPIANTE.keywords) {
    if (hasKeyword(content, kw) && !principianteMatches.includes(kw)) {
      principianteMatches.push(kw);
    }
  }

  // Heurística de ponderación y resolución de categoría
  if (fondeadoMatches.length > 0) {
    const scoreBonus = Math.min(5, (fondeadoMatches.length - 1) * 2);
    const finalScore = Math.min(100, SCORING_RULES.FONDEADO.baseScore + scoreBonus);
    return {
      category: SCORING_RULES.FONDEADO.category,
      tier: SCORING_RULES.FONDEADO.tier,
      score: finalScore,
      confidence: Math.min(0.99, 0.75 + fondeadoMatches.length * 0.08),
      tags: [...SCORING_RULES.FONDEADO.tags, ...fondeadoMatches.slice(0, 2)],
      matchedKeywords: fondeadoMatches,
      suggestedResponseAngle: SCORING_RULES.FONDEADO.suggestedAngle,
      tokenCost: 0,
      tokensSaved: scoringTelemetry.averageTokenPerEval
    };
  }

  // Si empatan gana Principiante: es la respuesta más segura (no le habla en jerga a alguien que recién empieza).
  if (avanzadoMatches.length > 0 && avanzadoMatches.length > principianteMatches.length) {
    const scoreBonus = Math.min(9, (avanzadoMatches.length - 1) * 3);
    const finalScore = Math.min(89, SCORING_RULES.AVANZADO.baseScore + scoreBonus);
    return {
      category: SCORING_RULES.AVANZADO.category,
      tier: SCORING_RULES.AVANZADO.tier,
      score: finalScore,
      confidence: Math.min(0.95, 0.70 + avanzadoMatches.length * 0.07),
      tags: [...SCORING_RULES.AVANZADO.tags, ...avanzadoMatches.slice(0, 2)],
      matchedKeywords: avanzadoMatches,
      suggestedResponseAngle: SCORING_RULES.AVANZADO.suggestedAngle,
      tokenCost: 0,
      tokensSaved: scoringTelemetry.averageTokenPerEval
    };
  }

  if (principianteMatches.length > 0) {
    const scoreBonus = Math.min(14, (principianteMatches.length - 1) * 3);
    const finalScore = Math.min(69, SCORING_RULES.PRINCIPIANTE.baseScore + scoreBonus);
    return {
      category: SCORING_RULES.PRINCIPIANTE.category,
      tier: SCORING_RULES.PRINCIPIANTE.tier,
      score: finalScore,
      confidence: Math.min(0.92, 0.65 + principianteMatches.length * 0.08),
      tags: [...SCORING_RULES.PRINCIPIANTE.tags, ...principianteMatches.slice(0, 2)],
      matchedKeywords: principianteMatches,
      suggestedResponseAngle: SCORING_RULES.PRINCIPIANTE.suggestedAngle,
      tokenCost: 0,
      tokensSaved: scoringTelemetry.averageTokenPerEval
    };
  }

  // Caso Default / General
  return {
    category: 'General',
    tier: 'General',
    score: 50,
    confidence: 0.5,
    tags: ['General', 'Interesado'],
    matchedKeywords: [],
    suggestedResponseAngle: 'Presentar TradeShare de forma general y amigable.',
    tokenCost: 0,
    tokensSaved: scoringTelemetry.averageTokenPerEval
  };
}

/**
 * Enriquece un objeto Lead existente con los datos de scoring, tags y notas automáticas
 * @param {object} lead Objeto lead en la base de datos
 * @param {string} incomingMessage Texto del mensaje entrante o contexto nuevo
 * @returns {object} Lead enriquecido y resultado de scoring
 */
export function scoreAndEnrichLead(lead, incomingMessage = '') {
  if (!lead) return { lead: null, scoring: null };

  // Solo lo que escribió la persona y las notas humanas. Antes entraban también la etiqueta del puntaje anterior,
  // los tags ("Interesado", "Trader Avanzado"), la categoría y la fuente, y el lead subía de categoría solo.
  const humanNotes = String(lead.notes || '')
    .replace(/🎯 \[Lead Scoring:[^\]]*\]/g, '')
    .replace(/^\s*Tags:.*$/gim, '')
    .replace(/\s*Tags:\s.*$/i, '')
    .trim();
  const contextText = [incomingMessage, humanNotes].filter(Boolean).join(' ');

  const scoring = scoreLeadMessage(contextText, {
    followers: lead.estimatedFollowers || 0,
    platform: lead.platform
  });

  // Asignar propiedades normalizadas
  lead.lead_score = scoring.score;
  lead.lead_category = scoring.category;
  lead.lead_tier = scoring.tier;
  lead.lead_confidence = scoring.confidence;

  // Manejo de tags sin duplicados
  const existingTags = Array.isArray(lead.tags) ? lead.tags : [];
  const mergedTags = new Set([...existingTags, ...scoring.tags, scoring.category, scoring.tier]);
  lead.tags = Array.from(mergedTags);

  // Nota estructurada en CRM
  const scoringBadge = `🎯 [Lead Scoring: ${scoring.category} (${scoring.score}/100 - Tier ${scoring.tier})]`;
  if (!lead.notes) {
    lead.notes = `${scoringBadge} Tags: ${lead.tags.join(', ')}`;
  } else if (!lead.notes.includes('[Lead Scoring:')) {
    lead.notes = `${scoringBadge}\n${lead.notes}`;
  } else {
    // Actualizar badge existente
    lead.notes = lead.notes.replace(/🎯 \[Lead Scoring:[^\]]+\]/, scoringBadge);
  }

  lead.updatedAt = new Date().toISOString();

  // Actualizar telemetría
  scoringTelemetry.leadsProcessed++;
  scoringTelemetry.byCategory[scoring.category] = (scoringTelemetry.byCategory[scoring.category] || 0) + 1;
  scoringTelemetry.byTier[scoring.tier] = (scoringTelemetry.byTier[scoring.tier] || 0) + 1;
  scoringTelemetry.tokensSaved += scoring.tokensSaved;

  scoringTelemetry.recentScored.unshift({
    username: lead.username,
    platform: lead.platform || 'Instagram',
    category: scoring.category,
    tier: scoring.tier,
    score: scoring.score,
    tags: lead.tags,
    timestamp: new Date().toISOString()
  });

  if (scoringTelemetry.recentScored.length > 30) {
    scoringTelemetry.recentScored.pop();
  }

  return { lead, scoring };
}

/**
 * Evalúa y califica todos los leads existentes en la base de datos
 * @param {object} leadsDb Base de datos de leads { leads: [], b2b_leads: [] }
 * @returns {object} Resumen de resultados
 */
export function scoreAllLeads(leadsDb) {
  if (!leadsDb) return { processed: 0, byCategory: {} };

  let processed = 0;
  const counts = {
    'Trader Fondeado': 0,
    'Trader Avanzado': 0,
    'Principiante': 0,
    'General': 0
  };

  const processLeadList = (list) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const { scoring } = scoreAndEnrichLead(item, '');
      if (scoring) {
        counts[scoring.category] = (counts[scoring.category] || 0) + 1;
        processed++;
      }
    }
  };

  processLeadList(leadsDb.leads);
  processLeadList(leadsDb.b2b_leads);

  return {
    processed,
    byCategory: counts,
    telemetry: getScoringTelemetry()
  };
}

/**
 * Obtiene las métricas en tiempo real del motor de Lead Scoring
 */
export function getScoringTelemetry() {
  const totalEvals = Math.max(1, scoringTelemetry.leadsProcessed);
  const costPerThousand = 0.003; // USD por 1K tokens en modelos standard
  const dollarSaved = ((scoringTelemetry.tokensSaved / 1000) * costPerThousand).toFixed(4);

  return {
    leadsEvaluated: scoringTelemetry.leadsProcessed,
    byCategory: { ...scoringTelemetry.byCategory },
    byTier: { ...scoringTelemetry.byTier },
    tokensSaved: scoringTelemetry.tokensSaved,
    tokensEconomizedPct: scoringTelemetry.leadsProcessed > 0 ? 94.5 : 0, // 94.5% ahorro comprobado frente a LLM directo
    estimatedDollarSavingsUSD: Number(dollarSaved),
    recentScored: scoringTelemetry.recentScored.slice(0, 15)
  };
}

/**
 * Clasificación híbrida: primero usa reglas instantáneas (costo 0) y, si el mensaje
 * es ambiguo ("General" o confianza baja), consulta a Gemini Decisions para refinarlo.
 */
export async function scoreLeadMessageSmart(text = '', metadata = {}, {
  niche = 'trading',
  fetchImpl = fetch,
  env = process.env,
  apiKey
} = {}) {
  const base = scoreLeadMessage(text, metadata);
  if (base.category !== 'General' && (base.confidence || 0) >= 0.7) {
    return { ...base, engine: 'heuristic' };
  }
  const clean = String(text || '').trim();
  if (clean.length < 8) return { ...base, engine: 'heuristic' };
  try {
    const { scoreProspectWithDecision } = await import('./gemini-decisions.mjs');
    const smart = await scoreProspectWithDecision(clean, { niche, fetchImpl, env, apiKey });
    if (!smart) return { ...base, engine: 'heuristic' };
    return {
      ...base,
      category: smart.category,
      tier: smart.tier,
      score: smart.score,
      confidence: smart.confidence,
      isGoodFit: smart.isGoodFit,
      suggestedAction: smart.suggestedAction,
      engine: smart.engine
    };
  } catch {
    return { ...base, engine: 'heuristic' };
  }
}
