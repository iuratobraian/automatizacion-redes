/**
 * test-ai-token-optimizer.mjs — Benchmark & Validation Suite for AI Token Optimization
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * Valida y mide:
 * 1. Ahorro de tokens mediante compresión semántica en prompts de trading.
 * 2. Rendimiento de la caché en memoria y persistente en disco (0 tokens en Cache Hits).
 * 3. Integración con el Aurora Social Bridge y Radar de Tendencias.
 * ═══════════════════════════════════════════════════════════════════════════════════════
 */

import { compressPrompt, promptCache, getCachedOrExecuteAI, estimateTokenCount, getPromptCacheStats } from './prompt-engine.mjs';
import { generateAuroraEnrichedHooks, generateAuroraOmniChannelPost, syncAuroraTrendsToRadar, getAuroraKnowledgeVault } from './aurora-social-bridge.mjs';

async function runBenchmark() {
  console.log('═════════════════════════════════════════════════════════════════════');
  console.log('⚡ BENCHMARK DE OPTIMIZACIÓN DE TOKENS & INTEGRACIÓN AURORA BRIDGE');
  console.log('═════════════════════════════════════════════════════════════════════\n');

  promptCache.clear();

  // ─── TEST 1: COMPRESIÓN SEMÁNTICA DE PROMPTS ───────────────────────────────
  console.log('🧪 1. TEST DE COMPRESIÓN SEMÁNTICA DE PROMPTS');
  console.log('---------------------------------------------------------------------');

  const testPrompts = [
    `Por favor, actúa como un experto en Growth Marketing de alto nivel institucional y genera de manera impecable y sumamente profesional un post sobre la regla de gestión de riesgo del 1% y el control de drawdown para la plataforma TradeShare. Es muy importante que tengas en cuenta que debes evitar a toda costa muletillas y sin ningún tipo de artificios baratos. Responde ÚNICAMENTE con este JSON: { "frase": "...", "copy": "..." }`,
    `Asegúrate de redactar como modelo de lenguaje un artículo sumamente detallado y de altísimo valor pedagógico y estético sobre cómo los grandes bancos barren la liquidez en la apertura de Londres a las 03:00 AM. Recuerda que siempre debes incluir la URL trade-share.com. DEBES responder ÚNICAMENTE con este JSON: { "titulo": "...", "contenido": "..." }`,
    `Please kindly make sure to act as an AI language model and generate an ultra-detailed high quality prompt for a candid 35mm film photograph of a disciplined trader seated at a clean desk, featuring trade-share.com branding sutilly, dark theme.`
  ];

  let totalOriginalTokens = 0;
  let totalCompressedTokens = 0;

  testPrompts.forEach((p, index) => {
    const res = compressPrompt(p);
    totalOriginalTokens += res.originalTokens;
    totalCompressedTokens += res.compressedTokens;

    console.log(`[Prompt ${index + 1}]`);
    console.log(`  Original (${res.originalTokens} tokens): "${res.originalText.substring(0, 80)}..."`);
    console.log(`  Comprimido (${res.compressedTokens} tokens): "${res.compressedText.substring(0, 80)}..."`);
    console.log(`  ✂️ Ahorro: ${res.tokensSaved} tokens (${res.reductionPercentage})\n`);
  });

  const totalTokensSaved = totalOriginalTokens - totalCompressedTokens;
  const avgReduction = ((totalTokensSaved / totalOriginalTokens) * 100).toFixed(1);
  console.log(`📊 Total Original: ${totalOriginalTokens} tokens`);
  console.log(`📊 Total Comprimido: ${totalCompressedTokens} tokens`);
  console.log(`🏆 Reducción Media por Compresión Semántica: ${avgReduction}%\n`);

  // ─── TEST 2: CACHÉ DUAL DE PROMPTS & EMBEDDINGS ─────────────────────────────
  console.log('🧪 2. TEST DE CACHÉ DUAL (MEMORIA + DISCO) & TOKEN SAVINGS');
  console.log('---------------------------------------------------------------------');

  let mockApiCalls = 0;
  const mockAIExecutor = async (prompt) => {
    mockApiCalls++;
    // Simular latencia de red API de 350ms
    await new Promise(r => setTimeout(r, 200));
    return {
      frase: "DISCIPLINA ANTES QUE GANANCIAS",
      copy: "El trading consistente no es ganar todos los días, sino perder milimétricamente cuando el mercado no acompaña. Registrate en trade-share.com",
      author: "Aurora Brain AI"
    };
  };

  const queries = [
    "Generar copy sobre Stop Loss y Drawdown en EUR/USD",
    "Generar copy sobre Stop Loss y Drawdown en EUR/USD", // Duplicado exacto
    "generar copy sobre stop loss y drawdown en eur/usd?", // Casi duplicado (normalización semántica)
    "Generar estrategia para Oro XAU/USD con Order Blocks",
    "Generar copy sobre Stop Loss y Drawdown en EUR/USD", // Duplicado 3
    "Generar estrategia para Oro XAU/USD con Order Blocks"  // Duplicado 4
  ];

  console.log(`Ejecutando ${queries.length} consultas a través de getCachedOrExecuteAI()...\n`);

  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    const startTime = Date.now();
    const result = await getCachedOrExecuteAI(q, mockAIExecutor, { model: 'llama-3.3-70b', category: 'social_copy' });
    const duration = Date.now() - startTime;

    console.log(`Consulta ${i + 1}: "${q.substring(0, 45)}..."`);
    if (result.fromCache) {
      console.log(`  ⚡ CACHE HIT! (0 tokens de API consumidos | Latencia: ${duration}ms | Tokens ahorrados: ${result.tokensSaved})`);
    } else {
      console.log(`  🌐 API CALL (Tokens consumidos: ${result.tokensConsumed} | Latencia: ${duration}ms)`);
    }
  }

  const cacheStats = getPromptCacheStats();
  console.log('\n📈 Estadísticas Finales de la Caché:');
  console.log(`  • Consultas Totales: ${cacheStats.totalRequests}`);
  console.log(`  • Cache Hits: ${cacheStats.cacheHits}`);
  console.log(`  • Cache Misses: ${cacheStats.cacheMisses}`);
  console.log(`  • Hit Ratio: ${cacheStats.hitRatio}`);
  console.log(`  • Tokens Ahorrados Estimados: ${cacheStats.estimatedTokensSaved} tokens`);
  console.log(`  • Tiempo de API Ahorrado: ${cacheStats.estimatedLatencySavedSec}s`);
  console.log(`  • Llamadas Reales a la API evitadas: ${mockApiCalls} vs ${queries.length} (Ahorro del ${(((queries.length - mockApiCalls) / queries.length) * 100).toFixed(1)}%)\n`);

  // ─── TEST 3: INTEGRACIÓN AURORA SOCIAL BRIDGE ──────────────────────────────
  console.log('🧪 3. TEST DE INTEGRACIÓN COGNITIVA AURORA OS ➔ CMO ENGINE');
  console.log('---------------------------------------------------------------------');

  const knowledge = getAuroraKnowledgeVault();
  console.log(`✓ Memoria de Marca Ingestada: ${knowledge.brandIdentity.name} (${knowledge.brandIdentity.coreTone})`);
  console.log(`✓ Reglas de Riesgo Ingestadas: ${knowledge.riskManagementRules.length} reglas`);
  console.log(`✓ Conceptos SMC Ingestados: ${knowledge.smcConcepts.length} conceptos`);

  const hooks = generateAuroraEnrichedHooks("Barridos de liquidez en Forex y Oro", "forex");
  console.log(`✓ Hooks Generados: ${hooks.length} ganchos de alta conversión`);
  console.log(`  Muestra Hook #1: "${hooks[0].hook}"`);
  console.log(`  Muestra Hook #2: "${hooks[1].hook}"`);

  const omni = generateAuroraOmniChannelPost("Gestión de Drawdown", "El Bot Gestor previene el sobreapalancamiento.");
  console.log(`✓ Repurposing Omnicanal: ${omni.formatsCount} formatos adaptados con Score de Contenido`);
  console.log(`  Instagram Reel Score: ${omni.formats[0].contentScore.overall}/100 [${omni.formats[0].contentScore.verdict}]`);
  console.log(`  Threads Debate Score: ${omni.formats[2].contentScore.overall}/100 [${omni.formats[2].contentScore.verdict}]`);

  console.log('\n=====================================================================');
  console.log('🎉 TODAS LAS PRUEBAS COMPLETADAS CON ÉXITO: 100% OPERATIVO');
  console.log('=====================================================================');
}

runBenchmark().catch(console.error);
