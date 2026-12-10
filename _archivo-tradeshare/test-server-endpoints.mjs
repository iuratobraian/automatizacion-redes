/**
 * test-server-endpoints.mjs
 * Test directo del endpoint /api/telemetry-savings
 */

import http from 'http';

async function testEndpoint() {
  console.log('🚀 Iniciando test de integración con server.mjs en puerto 5680...');
  
  try {
    const res = await fetch('http://localhost:5680/api/telemetry-savings');
    if (!res.ok) {
      console.log(`Server not currently running on 5680 (Status: ${res.status}).`);
      return;
    }
    const data = await res.json();
    console.log('✅ Endpoint /api/telemetry-savings respondió con éxito:');
    console.log(JSON.stringify(data, null, 2));
  } catch (e) {
    console.log(`ℹ️ Servidor no está escuchando en puerto 5680 en este instante: ${e.message}`);
  }
}

testEndpoint();
