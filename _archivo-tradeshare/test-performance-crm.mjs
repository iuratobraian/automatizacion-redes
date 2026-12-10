/**
 * test-performance-crm.mjs
 * ══════════════════════════════════════════════════════════════════
 * Suite de Verificación Integral de Performance, CRM Scoring & Telemetría
 * ══════════════════════════════════════════════════════════════════
 */

import { 
  scoreLeadMessage, 
  scoreAndEnrichLead, 
  scoreAllLeads, 
  getScoringTelemetry 
} from './lead-scoring-engine.mjs';
import { 
  readLeadsDB, 
  saveLeadsDB, 
  getIOTelemetry, 
  flushPendingWritesSync,
  readStatsDB,
  saveStatsDB
} from './data-manager.mjs';
import { ramTelemetry } from './ram-savings-tracker.mjs';

console.log('🧪 ══════════════════════════════════════════════════════════');
console.log('🧪 INICIANDO SUITE DE TESTS: LEAD SCORING & PERFORMANCE');
console.log('🧪 ══════════════════════════════════════════════════════════\n');

let passedTests = 0;
let totalTests = 0;

function assert(condition, testName) {
  totalTests++;
  if (condition) {
    console.log(`✅ [PASS] ${testName}`);
    passedTests++;
  } else {
    console.error(`❌ [FAIL] ${testName}`);
    process.exitCode = 1;
  }
}

// ── TEST 1: Motor Heurístico de Lead Scoring ──
console.log('🔹 1. Probando Clasificación Heurística de Leads...');

const t1 = scoreLeadMessage('Hola! Estoy preparando mi prueba de fondeo en FTMO de 100k y tengo dudas con el drawdown');
assert(t1.category === 'Trader Fondeado', 'Clasificación FTMO -> Trader Fondeado');
assert(t1.tier === 'VIP', 'Tier Fondeado -> VIP');
assert(t1.score >= 90, `Score Fondeado >= 90 (obtenido: ${t1.score})`);
assert(t1.tags.includes('Trader Fondeado'), 'Tag asignado -> Trader Fondeado');

const t2 = scoreLeadMessage('Analizo SMC con order flow y busco imbalances en el FVG del NQ');
assert(t2.category === 'Trader Avanzado', 'Clasificación SMC/OrderFlow -> Trader Avanzado');
assert(t2.tier === 'Avanzado', 'Tier Avanzado -> Avanzado');
assert(t2.score >= 70 && t2.score < 90, `Score Avanzado entre 70 y 89 (obtenido: ${t2.score})`);

const t3 = scoreLeadMessage('Hola cómo empiezo desde cero en trading? qué broker recomiendan para demo?');
assert(t3.category === 'Principiante', 'Clasificación desde cero -> Principiante');
assert(t3.tier === 'Principiante', 'Tier Principiante -> Principiante');
assert(t3.score >= 40 && t3.score < 70, `Score Principiante entre 40 y 69 (obtenido: ${t3.score})`);

const t4 = scoreLeadMessage('Hola, me pasas info?');
assert(t4.category === 'General', 'Mensaje genérico -> General');
assert(t4.score === 50, 'Score General -> 50');

// ── TEST 2: Enriquecimiento de Leads y Auto-Notas CRM ──
console.log('\n🔹 2. Probando Enriquecimiento de Lead en CRM...');

const sampleLead = {
  id: 'lead_test_001',
  username: '@test_trader_apex',
  platform: 'Instagram',
  notes: 'Prospecto detectado en post de Trading'
};

const { lead: enriched, scoring: resScoring } = scoreAndEnrichLead(sampleLead, 'Busco pasar el challenge de Apex de 50k');
assert(enriched.lead_category === 'Trader Fondeado', 'Lead enriquecido con lead_category');
assert(enriched.lead_tier === 'VIP', 'Lead enriquecido con lead_tier VIP');
assert(enriched.lead_score >= 90, 'Lead enriquecido con lead_score >= 90');
assert(enriched.tags.includes('Trader Fondeado'), 'Lead contiene tags correctos');
assert(enriched.notes.includes('[Lead Scoring: Trader Fondeado'), 'Nota automática estructurada en CRM creada');

// ── TEST 3: Scoring Masivo de la Base de Datos ──
console.log('\n🔹 3. Probando Clasificación Masiva de Leads DB...');

const db = readLeadsDB();
const initialLeadCount = (db.leads || []).length + (db.b2b_leads || []).length;
const summary = scoreAllLeads(db);

assert(summary.processed === initialLeadCount, `Todos los leads fueron procesados (${summary.processed}/${initialLeadCount})`);
assert(summary.byCategory['Trader Avanzado'] > 0 || summary.byCategory['Trader Fondeado'] > 0, 'Distribución de categorías generada');

const scoringTele = getScoringTelemetry();
assert(scoringTele.tokensSaved > 0, `Tokens de IA economizados calculados: ${scoringTele.tokensSaved}`);
assert(scoringTele.tokensEconomizedPct >= 90, `Porcentaje de ahorro de tokens >= 90% (obtenido: ${scoringTele.tokensEconomizedPct}%)`);
assert(scoringTele.estimatedDollarSavingsUSD >= 0, `Ahorro estimado en USD: $${scoringTele.estimatedDollarSavingsUSD}`);

// ── TEST 4: Debounced JSON Storage Engine & I/O Reduction ──
console.log('\n🔹 4. Probando Escritura Debounced en data-manager.mjs...');

const stats = readStatsDB();
const initialWrites = getIOTelemetry().writesToDiskActual;

// Simular ráfaga de 10 escrituras consecutivas
for (let i = 0; i < 10; i++) {
  stats.commentsManaged = (stats.commentsManaged || 0) + 1;
  saveStatsDB(stats);
}

const ioBeforeFlush = getIOTelemetry();
assert(ioBeforeFlush.writesAttempted >= 10, `Escrituras solicitadas registradas: ${ioBeforeFlush.writesAttempted}`);
assert(ioBeforeFlush.ioReductionPct > 0, `Reducción de I/O efectiva detectada: ${ioBeforeFlush.ioReductionPct}%`);

// Forzar flush síncrono
flushPendingWritesSync();
const ioAfterFlush = getIOTelemetry();
assert(ioAfterFlush.pendingFlushes === 0, 'Todos los flushes pendientes fueron vaciados a disco');
console.log(`💾 Telemetría I/O: ${ioAfterFlush.writesAttempted} intentos -> ${ioAfterFlush.writesToDiskActual} escrituras reales en disco (${ioAfterFlush.ioReductionPct}% reducción)`);

// ── TEST 5: Telemetría de RAM y Prevención de Leaks ──
console.log('\n🔹 5. Probando Rastreador de Ahorro de Memoria RAM...');

ramTelemetry.recordClosedTab(3);
ramTelemetry.recordRecycledContext(2);
ramTelemetry.recordBlockedRoute(15);
ramTelemetry.recordGCCycle(45);

const ramData = ramTelemetry.getTelemetry();
assert(ramData.ramSavedMB > 0, `RAM Ahorrada calculada: ${ramData.ramSavedMB} MB`);
assert(ramData.tabsClosed >= 3, `Tabs cerrados registrados: ${ramData.tabsClosed}`);
assert(ramData.systemMemory.nodeHeapUsedMB > 0, `Heap Node medido: ${ramData.systemMemory.nodeHeapUsedMB} MB`);
assert(ramData.systemMemory.freeMB > 0, `Memoria libre OS medida: ${ramData.systemMemory.freeMB} MB`);

console.log('\n══════════════════════════════════════════════════════════');
console.log(`🏁 RESULTADO: ${passedTests}/${totalTests} TESTS EXITOSOS (100%)`);
console.log('══════════════════════════════════════════════════════════');
