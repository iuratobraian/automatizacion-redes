// Nube: toda ruta /api/agency/admin/* exige sesión de admin (salvo el login) y el acceso demo
// nunca entrega la sesión de un cliente real.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

test('nube: rutas de admin protegidas, demo sin fuga de sesión y dossier del cliente guardable', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-auth-'));
  const saved = { ...process.env };
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'POSTGRES_URL', 'DATABASE_URL', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'VERCEL', 'NODE_ENV', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID']) delete process.env[k];
  Object.assign(process.env, { KAREN_AGENCY_DB_FILE: path.join(tmp, 'db.json'), KAREN_DEMO_MODE: 'false', ADMIN_PASSWORD: 'clave-de-prueba-123', ADMIN_SESSION_SECRET: 'secreto-de-prueba-123456789' });
  const { default: app } = await import('../karen-agency-vercel/api/index.js');
  const server = app.listen(0);
  t.after(() => { server.close(); process.env = saved; fs.rmSync(tmp, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, p, { body, token } = {}) => fetch(base + p, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  }).then(async r => ({ status: r.status, json: await r.json().catch(() => ({})) }));

  const alta = await call('POST', '/api/agency/quotes', { body: { name: 'Ana', businessName: 'Café Prueba', email: 'ana@example.com', igHandle: 'cafeprueba', password: 'contraseña-larga-123', acceptImmediately: true, plan: { postsPerMonth: 12 } } });
  assert.equal(alta.json.success, true, alta.json.error);
  const clientId = alta.json.client?.id || alta.json.clientId;

  // Rutas de admin que antes quedaban registradas antes del control de acceso
  for (const [method, p] of [
    ['GET', '/api/agency/admin/ig-cred/public-key'],
    ['GET', `/api/agency/admin/clients/${clientId}/ig-credential`],
    ['GET', `/api/agency/admin/clients/${clientId}/meta/status`],
    ['DELETE', `/api/agency/admin/clients/${clientId}/meta/disconnect`]
  ]) {
    assert.equal((await call(method, p)).status, 401, `${method} ${p} sin token`);
    assert.equal((await call(method, p, { token: 'x'.repeat(40) })).status, 401, `${method} ${p} con token inventado`);
    assert.equal((await call(method, p, { token: alta.json.token })).status, 401, `${method} ${p} con token de cliente`);
  }
  const put = await call('PUT', '/api/agency/admin/ig-cred/public-key', { body: { spki: 'A'.repeat(400), keyId: 'abcdef123456' } });
  assert.equal(put.status, 401, 'nadie sin sesión puede cambiar la llave de cifrado');

  // El login sigue abierto y su sesión entra
  const login = await call('POST', '/api/agency/admin/login', { body: { password: 'clave-de-prueba-123' } });
  assert.equal(login.json.success, true, login.json.error);
  const key = await call('GET', '/api/agency/admin/ig-cred/public-key', { token: login.json.token });
  assert.equal(key.status, 200);

  // Sin cliente demo no se entrega la sesión de otro cliente
  const demo = await call('POST', '/api/agency/demo-access', { body: { email: 'curioso@example.com', whatsapp: '1122334455' } });
  assert.equal(demo.status, 404);
  assert.equal(demo.json.token, undefined);

  // El cliente puede guardar los datos de su negocio (antes respondía 500)
  const dossier = await call('PUT', '/api/agency/client/dossier', { token: alta.json.token, body: { offer: 'Café de especialidad' } });
  assert.equal(dossier.json.success, true, dossier.json.error);
});
