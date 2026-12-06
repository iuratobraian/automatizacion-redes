/**
 * test-autonomous-qa.mjs
 * ══════════════════════════════════════════════════════════════════════════════════
 * Suite de Validación y QA End-to-End para Nuevas Capacidades Autónomas
 * TradeShare Social Growth OS
 * ══════════════════════════════════════════════════════════════════════════════════
 */

import sharp from 'sharp';

const BASE_URL = 'http://localhost:5680';

async function runTestSuite() {
  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log('🧪 BATERÍA DE PRUEBAS END-TO-END: CAPACIDADES AUTÓNOMAS & SOCIAL CRM');
  console.log('═══════════════════════════════════════════════════════════════════════\n');

  let passedCount = 0;
  let totalCount = 0;

  async function test(name, fn) {
    totalCount++;
    const start = performance.now();
    try {
      await fn();
      const dur = (performance.now() - start).toFixed(1);
      console.log(`✅ [PASS] ${name.padEnd(50)} (${dur}ms)`);
      passedCount++;
    } catch (err) {
      const dur = (performance.now() - start).toFixed(1);
      console.error(`❌ [FAIL] ${name.padEnd(50)} (${dur}ms): ${err.message}`);
    }
  }

  // 1. Validar Servidor Frontend
  await test('1. Frontend HTML Index (GET /)', async () => {
    const res = await fetch(`${BASE_URL}/`);
    if (!res.ok) throw new Error(`HTTP Status ${res.status}`);
    const text = await res.text();
    if (!text.includes('Espacio del Creador') || !text.includes('Trader Hunter')) {
      throw new Error('index.html no contiene las tarjetas del Creador o Trader Hunter');
    }
  });

  // 2. Validar app.js y style.css
  await test('2. Frontend Assets (app.js & style.css)', async () => {
    const [resApp, resCss] = await Promise.all([
      fetch(`${BASE_URL}/app.js`),
      fetch(`${BASE_URL}/style.css`)
    ]);
    if (!resApp.ok) throw new Error(`app.js HTTP ${resApp.status}`);
    if (!resCss.ok) throw new Error(`style.css HTTP ${resCss.status}`);
    const appText = await resApp.text();
    if (!appText.includes('CreatorSlotModule') || !appText.includes('TraderHunterModule')) {
      throw new Error('app.js no contiene los módulos de CreatorSlot y TraderHunter');
    }
  });

  // 3. Validar Creator Slot Status
  await test('3. Creator Slot Status (GET /api/autonomous/creator-slot-status)', async () => {
    const res = await fetch(`${BASE_URL}/api/autonomous/creator-slot-status`);
    if (!res.ok) throw new Error(`HTTP Status ${res.status}`);
    const data = await res.json();
    if (!data.success || !data.ratioText || !data.badge || !Array.isArray(data.suggestions)) {
      throw new Error('Estructura de respuesta inválida en creator-slot-status');
    }
  });

  // 4. Validar Generación de Daily Pack con Sharp y SEO
  await test('4. Daily Autonomous Pack (POST /api/autonomous/generate-daily-pack)', async () => {
    const res = await fetch(`${BASE_URL}/api/autonomous/generate-daily-pack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: 'Psicología y Control de Drawdown en Cuentas de Fondeo' })
    });
    if (!res.ok) throw new Error(`HTTP Status ${res.status}`);
    const data = await res.json();
    if (!data.success || !data.pack || !data.pack.images || !data.pack.copies || !data.pack.seoArticle) {
      throw new Error('Estructura incompleta del Daily Pack');
    }
    if (!data.pack.images.square || !data.pack.images.vertical) {
      throw new Error('Formatos de imagen Sharp no encontrados');
    }
  });

  // 5. Validar Subida de Trade del Creador con Auto-resizing Sharp
  await test('5. Creator Post Upload & Resizing (POST /api/autonomous/upload-creator-post)', async () => {
    const dummyChart = await sharp({
      create: { width: 600, height: 400, channels: 4, background: { r: 16, g: 185, b: 129, alpha: 1 } }
    }).png().toBuffer();

    const res = await fetch(`${BASE_URL}/api/autonomous/upload-creator-post`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: dummyChart.toString('base64'),
        title: 'Entrada en Order Block Oro 5m +4.1R',
        asset: 'XAUUSD',
        pnl: '+4.1R (+$2,050)',
        tradeType: 'Ganador',
        description: 'Mitigación limpia del FVG en sesión de Londres con stop de 8 pips.'
      })
    });
    if (!res.ok) throw new Error(`HTTP Status ${res.status}`);
    const data = await res.json();
    if (!data.success || !data.formats || !data.formats.square || !data.formats.vertical) {
      throw new Error('Respuesta inválida al procesar trade del creador');
    }
  });

  // 6. Validar Trader Hunter Run Cycle
  await test('6. Trader Hunter Run Cycle (POST /api/hunter/run-cycle)', async () => {
    const res = await fetch(`${BASE_URL}/api/hunter/run-cycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit: 3 })
    });
    if (!res.ok) throw new Error(`HTTP Status ${res.status}`);
    const data = await res.json();
    if (!data.success || !data.cycle || !Array.isArray(data.cycle.prospects) || data.cycle.prospects.length === 0) {
      throw new Error('Ciclo de búsqueda falló o no devolvió prospectos');
    }
    const first = data.cycle.prospects[0];
    if (!first.leadScore || !first.tier || !first.suggestedDM) {
      throw new Error('Prospecto sin Lead Score o DM sugerido');
    }
  });

  // 7. Validar Trader Hunter Prospects Queue
  await test('7. Prospects Queue (GET /api/hunter/prospects-queue)', async () => {
    const res = await fetch(`${BASE_URL}/api/hunter/prospects-queue?limit=10`);
    if (!res.ok) throw new Error(`HTTP Status ${res.status}`);
    const data = await res.json();
    if (!data.success || !Array.isArray(data.prospects) || typeof data.total !== 'number') {
      throw new Error('Cola de prospectos inválida');
    }
  });

  console.log('\n═══════════════════════════════════════════════════════════════════════');
  console.log(`📊 RESUMEN FINAL: ${passedCount}/${totalCount} PRUEBAS EXITOSAS (${((passedCount/totalCount)*100).toFixed(1)}%)`);
  console.log('═══════════════════════════════════════════════════════════════════════\n');

  if (passedCount < totalCount) {
    process.exit(1);
  }
}

runTestSuite().catch(e => {
  console.error('Error fatal ejecutando QA suite:', e);
  process.exit(1);
});
