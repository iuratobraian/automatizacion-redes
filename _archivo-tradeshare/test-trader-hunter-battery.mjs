/**
 * test-trader-hunter-battery.mjs
 * ═══════════════════════════════════════════════════════════════════════════
 * Batería de Pruebas y Validación Integral para Trader Hunter Conversacional
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { getAllTemplatesCatalog, getFunnelTemplate, renderTemplate, normalizeTopicKey } from './outreach-templates.mjs';
import { generateFunnelMessage, TraderHunterEngine, updateLeadInCRM, loadHunterHistory, saveHunterHistory } from './trader-hunter-conversational.mjs';
import { scoreAndEnrichLead, scoreLeadMessage } from './lead-scoring-engine.mjs';
import { readLeadsDB, saveLeadsDB } from './data-manager.mjs';
import { CircuitBreaker } from './utils/stealth-driver.mjs';

async function runBattery() {
  console.log('═'.repeat(75));
  console.log('🚀 INICIANDO BATERÍA DE PRUEBAS DEL MOTOR CONVERSACIONAL TRADESHARE');
  console.log('═'.repeat(75));

  let totalTests = 0;
  let passedTests = 0;

  function assert(condition, testName, details = '') {
    totalTests++;
    if (condition) {
      console.log(`  ✅ [PASS] ${testName}`);
      passedTests++;
    } else {
      console.error(`  ❌ [FAIL] ${testName} -> ${details}`);
    }
  }

  // ─────────────────────────────────────────────────────────────
  // 1. Verificación del Catálogo de Plantillas y Cobertura
  // ─────────────────────────────────────────────────────────────
  console.log('\n📦 1. VERIFICACIÓN DE PLANTILLAS Y COBERTURA TEMÁTICA');
  const catalog = getAllTemplatesCatalog();
  console.log(`  • Total de plantillas compiladas: ${catalog.summary.grandTotal}`);
  console.log(`  • Paso 1 (Comentarios de valor): ${catalog.summary.totalStep1Comments}`);
  console.log(`  • Paso 2 (DMs iniciales empáticos): ${catalog.summary.totalStep2DMs}`);
  console.log(`  • Paso 3 (Preguntas TradeShare): ${catalog.summary.totalStep3Inquiries}`);
  console.log(`  • Paso 4 (Invitaciones suaves sin presión): ${catalog.summary.totalStep4Invitations}`);
  console.log(`  • Plantillas B2B Pro: ${catalog.summary.totalB2BTemplates}`);

  assert(catalog.summary.grandTotal >= 30, 'El catálogo cuenta con más de 30 plantillas dinámicas variadas');
  assert(catalog.summary.totalStep1Comments >= 8, 'Paso 1 tiene cobertura multi-tópico amplia (Oro, NQ, SMC, Fondeo, etc.)');
  assert(catalog.summary.totalStep2DMs >= 8, 'Paso 2 cuenta con al menos 8 variaciones de icebreakers empáticos');
  assert(catalog.summary.totalStep3Inquiries >= 8, 'Paso 3 cuenta con al menos 8 preguntas orgánicas sobre TradeShare');
  assert(catalog.summary.totalStep4Invitations >= 8, 'Paso 4 cuenta con al menos 8 invitaciones suaves sin presión de venta');

  // ─────────────────────────────────────────────────────────────
  // 2. Verificación de Evasión de Spam & Placeholders Dinámicos
  // ─────────────────────────────────────────────────────────────
  console.log('\n🎭 2. VERIFICACIÓN DE PLACEHOLDERS DINÁMICOS Y EVASIÓN DE SPAM');
  const sampleTopics = ['gold', 'nasdaq', 'smc', 'propfirm', 'psicotrading', 'forex', 'crypto'];
  
  for (const t of sampleTopics) {
    const p1 = renderTemplate(getFunnelTemplate(1, t).text, { username: 'trader_pro', topic: t });
    const p2 = renderTemplate(getFunnelTemplate(2, t).text, { username: 'trader_pro', topic: t });
    const p3 = renderTemplate(getFunnelTemplate(3, t).text, { username: 'trader_pro', topic: t });
    const p4 = renderTemplate(getFunnelTemplate(4, t).text, { username: 'trader_pro', topic: t });

    const hasOrphans = [p1, p2, p3, p4].some(txt => /\{[a-z_]+\}/i.test(txt));
    assert(!hasOrphans, `Renderizado limpio sin placeholders huérfanos para tópico [${t.toUpperCase()}]`);
  }

  // ─────────────────────────────────────────────────────────────
  // 3. Simulación del Embudo de Prospección en 4 Pasos
  // ─────────────────────────────────────────────────────────────
  console.log('\n🎯 3. SIMULACIÓN COMPLETA DEL EMBUDO EN 4 PASOS');
  const mockTrader = `trader_fondeado_${Date.now().toString(36)}`;

  console.log(`  👤 Prospecto de Prueba: @${mockTrader}`);

  // Paso 1
  const step1Msg = await generateFunnelMessage(1, {
    username: mockTrader,
    topic: 'gold',
    postText: 'Operando el retroceso en XAUUSD en la sesión americana con confirmación en M5'
  });
  console.log(`  💬 [Paso 1 - Comentario]: "${step1Msg.message}"`);
  const leadStep1 = updateLeadInCRM({
    username: mockTrader,
    platform: 'Instagram',
    step: 1,
    postUrl: 'https://instagram.com/p/test12345',
    messageText: step1Msg.message,
    topic: 'gold'
  });
  assert(leadStep1.funnel_step === 1 && leadStep1.status === 'Comentado', 'Lead registrado en CRM en Paso 1 (Comentado)');

  // Paso 2
  const step2Msg = await generateFunnelMessage(2, {
    username: mockTrader,
    topic: 'gold'
  });
  console.log(`  💬 [Paso 2 - DM Inicial]: "${step2Msg.message}"`);
  const leadStep2 = updateLeadInCRM({
    username: mockTrader,
    platform: 'Instagram',
    step: 2,
    messageText: step2Msg.message,
    topic: 'gold'
  });
  assert(leadStep2.funnel_step === 2 && leadStep2.status === 'DM Inicial Enviado', 'Lead avanzado en CRM a Paso 2 (DM Inicial Enviado)');

  // Paso 3
  const step3Msg = await generateFunnelMessage(3, {
    username: mockTrader,
    topic: 'fondeo'
  });
  console.log(`  💬 [Paso 3 - Pregunta TradeShare]: "${step3Msg.message}"`);
  const leadStep3 = updateLeadInCRM({
    username: mockTrader,
    platform: 'Instagram',
    step: 3,
    messageText: step3Msg.message,
    topic: 'fondeo'
  });
  assert(leadStep3.funnel_step === 3 && leadStep3.status === 'En Conversación', 'Lead avanzado en CRM a Paso 3 (En Conversación)');

  // Paso 4
  const step4Msg = await generateFunnelMessage(4, {
    username: mockTrader,
    topic: 'fondeo'
  });
  console.log(`  💬 [Paso 4 - Invitación Suave]: "${step4Msg.message}"`);
  const leadStep4 = updateLeadInCRM({
    username: mockTrader,
    platform: 'Instagram',
    step: 4,
    messageText: step4Msg.message,
    topic: 'fondeo'
  });
  assert(leadStep4.funnel_step === 4 && leadStep4.status === 'Invitado a TradeShare', 'Lead completó el embudo en Paso 4 (Invitado)');
  assert(leadStep4.leadScore >= 80, `Lead calificado con score institucional (${leadStep4.leadScore}/100 - ${leadStep4.leadCategory})`);
  assert(leadStep4.tags.includes('Trader Fondeado') || leadStep4.tags.includes('Tier: VIP') || leadStep4.tags.includes('Prop Firm'), 'Lead enriquecido con tags estratégicos de fondeo y tier');

  // ─────────────────────────────────────────────────────────────
  // 4. Verificación del Circuit Breaker
  // ─────────────────────────────────────────────────────────────
  console.log('\n🛡️ 4. VERIFICACIÓN DEL CIRCUIT BREAKER Y STEALTH');
  const threadsCb = await CircuitBreaker.isTripped('threads');
  const igCb = await CircuitBreaker.isTripped('instagram');

  assert(typeof threadsCb.isTripped === 'boolean', 'Circuit Breaker de Threads responde con estado válido');
  assert(typeof igCb.isTripped === 'boolean', 'Circuit Breaker de Instagram responde con estado válido');

  // ─────────────────────────────────────────────────────────────
  // 5. Verificación de Dry-Run con TraderHunterEngine
  // ─────────────────────────────────────────────────────────────
  console.log('\n⚙️ 5. VERIFICACIÓN DEL MOTOR EN MODO DRY-RUN');
  const engine = new TraderHunterEngine({
    platform: 'threads',
    limit: 2,
    dryRun: true,
    step: 1
  });

  assert(engine.dryRun === true, 'TraderHunterEngine configurado correctamente en modo DRY RUN');
  assert(engine.hashtags.length >= 8, 'TraderHunterEngine cubre los 8 hashtags estratégicos solicitados');

  // ─────────────────────────────────────────────────────────────
  // RESULTADOS GLOBALES
  // ─────────────────────────────────────────────────────────────
  console.log('\n' + '═'.repeat(75));
  console.log(`🏁 RESUMEN FINAL: ${passedTests} de ${totalTests} pruebas superadas (${Math.round((passedTests / totalTests) * 100)}% de éxito)`);
  console.log('═'.repeat(75) + '\n');

  if (passedTests === totalTests) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runBattery().catch(err => {
  console.error('💥 Error fatal en test battery:', err);
  process.exit(1);
});
