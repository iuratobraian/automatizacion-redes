import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('PUT /api/agency/client/avatar-config auto-configura y deja aviso sin crear contentRequests', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-avatar-'));
  const saved = { ...process.env };
  for (const k of [
    'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'POSTGRES_URL', 'DATABASE_URL',
    'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN',
    'VERCEL', 'NODE_ENV', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'
  ]) delete process.env[k];
  Object.assign(process.env, {
    KAREN_AGENCY_DB_FILE: path.join(tmp, 'db.json'),
    KAREN_DEMO_MODE: 'false',
    ADMIN_PASSWORD: 'clave-de-prueba-123',
    ADMIN_SESSION_SECRET: 'secreto-de-prueba-123456789'
  });

  const { default: app } = await import('../karen-agency-vercel/api/index.js');
  const server = app.listen(0);
  t.after(() => {
    server.close();
    process.env = saved;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, body, token) => fetch(base + p, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body)
  }).then(r => r.json());
  const put = (p, body, token) => fetch(base + p, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body)
  }).then(r => r.json());
  const get = (p, token) => fetch(base + p, {
    headers: { authorization: `Bearer ${token}` }
  }).then(r => r.json());

  const alta = await post('/api/agency/quotes', {
    name: 'Lucía',
    businessName: 'Estudio Avatar',
    email: 'lucia@example.com',
    igHandle: 'estudioavatar',
    password: 'contraseña-larga-123',
    acceptImmediately: true,
    plan: { postsPerMonth: 12, reelsPerMonth: 4 }
  });
  assert.equal(alta.success, true, alta.error);
  const clientToken = alta.token;

  const login = await post('/api/agency/admin/login', { password: 'clave-de-prueba-123' });
  assert.equal(login.success, true, login.error);

  // 1) Primera carga de foto → auto-configura enabled/requested y deja aviso "cargó"
  const photo1 = 'https://res.cloudinary.com/dpm4bnral/image/upload/v1798040388/karen-studio/avatars/foto1.jpg';
  const r1 = await put('/api/agency/client/avatar-config', { photoUrl: photo1 }, clientToken);
  assert.equal(r1.success, true, r1.error);
  assert.equal(r1.photoChanged, true);
  assert.equal(r1.avatarConfig.photoUrl, photo1);
  assert.equal(r1.avatarConfig.enabled, true);
  assert.equal(r1.avatarConfig.requested, true);
  assert.equal((r1.client.contentRequests || []).length, 0);

  let notifs = await get('/api/agency/admin/notifications', login.token);
  let avatarNotifs = notifs.notifications.filter(n => n.type === 'avatar_updated');
  assert.equal(avatarNotifs.length, 1);
  assert.match(avatarNotifs[0].message, /cargó su foto de Avatar Real/);
  assert.match(avatarNotifs[0].message, /configurada automáticamente/);

  // 2) Misma foto sin notifyRequest → no duplica aviso
  const rSame = await put('/api/agency/client/avatar-config', { photoUrl: photo1 }, clientToken);
  assert.equal(rSame.success, true, rSame.error);
  assert.equal(rSame.photoChanged, false);
  notifs = await get('/api/agency/admin/notifications', login.token);
  avatarNotifs = notifs.notifications.filter(n => n.type === 'avatar_updated');
  assert.equal(avatarNotifs.length, 1);

  // 3) Cambio de foto → actualiza y deja aviso "cambió", sin contentRequests
  const photo2 = 'https://res.cloudinary.com/dpm4bnral/image/upload/v1798040388/karen-studio/avatars/foto2.jpg';
  const r2 = await put('/api/agency/client/avatar-config', { photoUrl: photo2 }, clientToken);
  assert.equal(r2.success, true, r2.error);
  assert.equal(r2.photoChanged, true);
  assert.equal(r2.avatarConfig.photoUrl, photo2);
  assert.equal(r2.avatarConfig.enabled, true);
  assert.equal(r2.avatarConfig.requested, true);
  assert.equal((r2.client.contentRequests || []).length, 0);

  notifs = await get('/api/agency/admin/notifications', login.token);
  avatarNotifs = notifs.notifications.filter(n => n.type === 'avatar_updated');
  assert.equal(avatarNotifs.length, 2);
  assert.match(avatarNotifs[0].message, /cambió su foto de Avatar Real/);

  // 4) notifyRequest: true con foto ya existente → deja aviso sin crear contentRequests
  const rReq = await put('/api/agency/client/avatar-config', {
    photoUrl: photo2,
    enabled: true,
    requested: true,
    notifyRequest: true
  }, clientToken);
  assert.equal(rReq.success, true, rReq.error);
  assert.equal(rReq.photoChanged, false);
  assert.equal((rReq.client.contentRequests || []).length, 0);

  notifs = await get('/api/agency/admin/notifications', login.token);
  avatarNotifs = notifs.notifications.filter(n => n.type === 'avatar_updated');
  assert.equal(avatarNotifs.length, 3);
  assert.match(avatarNotifs[0].message, /avisó que quiere videos de Avatar Real/);
  assert.match(avatarNotifs[0].message, /configurada automáticamente/);
});
