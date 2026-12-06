/**
 * qa-endpoints-battery.mjs
 * Batería de Pruebas de Calidad de Endpoints (QA Suite)
 * TradeShare Social Growth OS
 */

import http from 'http';

const BASE_URL = 'http://localhost:5680';

const testCases = [
  { name: '1. Pipeline Status', method: 'GET', path: '/api/pipeline/status' },
  { name: '2. Pipeline Enqueue', method: 'POST', path: '/api/pipeline/enqueue', body: { taskId: 'dm_monitor', priority: false } },
  { name: '3. Pipeline Stop', method: 'POST', path: '/api/pipeline/stop' },
  { name: '4. Telemetry Savings', method: 'GET', path: '/api/telemetry-savings' },
  { name: '5. Posts List', method: 'GET', path: '/api/posts' },
  { name: '6. Scheduled Posts', method: 'GET', path: '/api/scheduled-posts' },
  { name: '7. Schedule Calendar', method: 'GET', path: '/api/schedule' },
  { name: '8. Leads List & CRM', method: 'GET', path: '/api/leads' },
  { name: '9. Leads Score All', method: 'POST', path: '/api/leads/score-all' },
  { name: '10. Approvals List', method: 'GET', path: '/api/approvals' },
  { name: '11. Approvals Approve Action', method: 'POST', path: '/api/approvals/app_1/approve' },
  { name: '12. Trends Radar', method: 'GET', path: '/api/trends' },
  { name: '13. Aurora Trends Radar', method: 'GET', path: '/api/aurora/trends' },
  { name: '14. Media Feed (Images)', method: 'GET', path: '/api/media/feed' },
  { name: '15. Media Videos (Reels)', method: 'GET', path: '/api/media/videos' },
  { name: '16. Media Consolidated', method: 'GET', path: '/api/media' },
  { name: '17. CMO Generate Hooks', method: 'POST', path: '/api/cmo/generate-hooks', body: { topic: 'Psicotrading y Drawdown' } },
  { name: '18. CMO Repurpose Omnichannel', method: 'POST', path: '/api/cmo/repurpose', body: { topic: 'Gestión de Riesgo', mainIdea: 'Auditar trades en tiempo real elimina el sesgo emocional.' } },
  { name: '19. CMO Advisor Chat', method: 'POST', path: '/api/cmo/chat', body: { query: '¿Qué estrategia de contenido sugerís para captar traders en Threads hoy?' } },
  { name: '20. CMO Evaluate Score', method: 'POST', path: '/api/cmo/evaluate-score', body: { text: 'El 90% de los traders quema su cuenta por sobreapalancamiento. Descubrí cómo blindar tu capital en TradeShare.', format: 'post', platform: 'instagram' } },
  { name: '21. Session Security Health Audit', method: 'GET', path: '/api/sessions/health' },
  { name: '22. Sync Threads Cookies', method: 'POST', path: '/api/sessions/sync-threads' },
  { name: '23. Meta Video Themes Catalog', method: 'GET', path: '/api/meta/video-themes' },
  { name: '24. Meta Video Generate (Dry-Run)', method: 'POST', path: '/api/meta/generate-video', body: { topic: 'SMC Neon Order Block', style: 'order_block_neon', dryRun: true } }
];

async function runTest(test) {
  const start = performance.now();
  const url = `${BASE_URL}${test.path}`;
  const options = {
    method: test.method,
    headers: {
      'Content-Type': 'application/json'
    }
  };

  if (test.body) {
    options.body = JSON.stringify(test.body);
  }

  try {
    const res = await fetch(url, options);
    const duration = performance.now() - start;
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    let data = null;
    let jsonValid = false;

    if (isJson) {
      try {
        data = await res.json();
        jsonValid = typeof data === 'object' && data !== null;
      } catch (err) {
        jsonValid = false;
      }
    } else {
      await res.text();
    }

    const isOk = res.status >= 200 && res.status < 300;
    const isFast = duration < 50;

    return {
      name: test.name,
      method: test.method,
      path: test.path,
      status: res.status,
      statusOk: isOk,
      durationMs: Number(duration.toFixed(2)),
      isFast,
      isJson,
      jsonValid,
      successField: data?.success !== false,
      sampleResponse: data ? JSON.stringify(data).substring(0, 100) + '...' : 'non-json'
    };
  } catch (err) {
    const duration = performance.now() - start;
    return {
      name: test.name,
      method: test.method,
      path: test.path,
      status: 0,
      statusOk: false,
      durationMs: Number(duration.toFixed(2)),
      isFast: false,
      isJson: false,
      jsonValid: false,
      error: err.message
    };
  }
}

async function main() {
  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log('🧪 INICIANDO BATERÍA QA COMPLETA DE ENDPOINTS EN TRADESHARE GROWTH OS');
  console.log('═══════════════════════════════════════════════════════════════════════\n');

  const results = [];
  for (const t of testCases) {
    const res = await runTest(t);
    results.push(res);
    const icon = res.statusOk && res.jsonValid ? (res.isFast ? '🟢' : '🟡') : '🔴';
    console.log(`${icon} [${res.method}] ${res.path.padEnd(30)} ➔ Status: ${res.status} | Latencia: ${res.durationMs}ms | JSON: ${res.jsonValid ? 'Válido' : 'Inválido'}`);
  }

  console.log('\n═══════════════════════════════════════════════════════════════════════');
  console.log('📊 RESUMEN DE RESULTADOS DE QA');
  console.log('═══════════════════════════════════════════════════════════════════════');
  
  const total = results.length;
  const passed = results.filter(r => r.statusOk && r.jsonValid).length;
  const fast = results.filter(r => r.isFast).length;
  const avgLatency = (results.reduce((acc, r) => acc + r.durationMs, 0) / total).toFixed(2);

  console.log(`Total Endpoints Testeados: ${total}`);
  console.log(`Endpoints 200 OK & JSON Válido: ${passed}/${total} (${((passed/total)*100).toFixed(1)}%)`);
  console.log(`Endpoints <50ms (Ultra-rápidos): ${fast}/${total} (${((fast/total)*100).toFixed(1)}%)`);
  console.log(`Latencia Promedio: ${avgLatency}ms`);
  console.log('═══════════════════════════════════════════════════════════════════════');
}

main();
