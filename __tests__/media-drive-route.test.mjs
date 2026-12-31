// Nube: /api/agency/media-drive abre en Google Drive el respaldo de un material (o el original si no tiene) y no
// inventa miniaturas de lo que no está respaldado.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

test('nube: media-drive redirige al respaldo de Drive y si no hay, al original', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-media-drive-'));
  const saved = { ...process.env };
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'POSTGRES_URL', 'DATABASE_URL', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'VERCEL', 'NODE_ENV', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID']) delete process.env[k];
  const dbFile = path.join(tmp, 'db.json');
  const CLD = 'https://res.cloudinary.com/demo/image/upload/v1/karen-studio/abc123.jpg';
  fs.writeFileSync(dbFile, JSON.stringify({ clients: [{ id: 'c1', businessName: 'Prueba', uploads: [
    { id: 'u1', url: CLD, filename: 'foto.jpg', driveBackup: { fileId: 'DRIVEFILE123456' } }
  ], posts: [] }] }));
  Object.assign(process.env, { KAREN_AGENCY_DB_FILE: dbFile, KAREN_DEMO_MODE: 'false', ADMIN_PASSWORD: 'clave-de-prueba-123', ADMIN_SESSION_SECRET: 'secreto-de-prueba-123456789' });
  const { default: app } = await import('../karen-agency-vercel/api/index.js');
  const server = app.listen(0);
  t.after(() => { server.close(); process.env = saved; fs.rmSync(tmp, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (q) => fetch(`${base}/api/agency/media-drive?${q}`, { redirect: 'manual' });

  const view = await get(`v=view&u=${encodeURIComponent(CLD)}`);
  assert.equal(view.status, 302);
  assert.equal(view.headers.get('location'), 'https://drive.google.com/file/d/DRIVEFILE123456/view');

  const local = await get(`v=view&u=${encodeURIComponent('/agency-uploads/c1/foto.jpg')}`);
  assert.equal(local.headers.get('location'), 'https://drive.google.com/file/d/DRIVEFILE123456/view');

  const other = 'https://res.cloudinary.com/demo/image/upload/v1/karen-studio/sinrespaldo.jpg';
  const fallback = await get(`v=view&u=${encodeURIComponent(other)}`);
  assert.equal(fallback.status, 302);
  assert.equal(fallback.headers.get('location'), other);

  assert.equal((await get(`u=${encodeURIComponent(other)}`)).status, 404, 'sin respaldo no hay miniatura');
  assert.equal((await get('u=')).status, 400);
});
