import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { publicDriveMediaUrl, uploadToPublicDrive, cloudinaryUrlIsDenied, resetDeniedCloudsForTests, mimeForFile } from '../public-drive-upload.mjs';
import { cloudIdOf, buildLocalCopyIndex } from '../cloud-local-copy.mjs';
import { isVideoMediaUrl } from '../meta-instagram-api.mjs';
import { ensurePublicPublishFolder, cleanupPublicPublishFolder } from '../karen-agency-vercel/api/_shared/agency-drive.mjs';

const json = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body, headers: { get: k => headers[k.toLowerCase()] ?? null } });

test('el link de Drive deja ver si es foto o video', () => {
  assert.equal(isVideoMediaUrl(publicDriveMediaUrl('abc', 'reel 1.mp4')), true);
  assert.equal(isVideoMediaUrl(publicDriveMediaUrl('abc', 'foto.png')), false);
  assert.match(publicDriveMediaUrl('a b', 'x.jpg'), /id=a%20b&export=download&confirm=t&name=x\.jpg$/);
  assert.equal(mimeForFile('/a/b.MP4'), 'video/mp4');
  assert.equal(mimeForFile('/a/b.txt'), '');
});

test('uploadToPublicDrive pide la sesión a la nube y sube los bytes a Google', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdu-'));
  const file = path.join(dir, 'foto.png');
  fs.writeFileSync(file, Buffer.from('hola'));
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    if (url.endsWith('/public-upload-session')) return json(200, { success: true, sessionUrl: 'https://upload.google/s1' });
    return json(200, { id: 'FILE1' });
  };
  const out = await uploadToPublicDrive(file, { fetchImpl, cloudUrl: 'https://nube.test', cloudToken: 'tok' });
  assert.equal(out.fileId, 'FILE1');
  assert.match(out.url, /id=FILE1/);
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer tok');
  assert.deepEqual(JSON.parse(calls[0].opts.body), { name: 'foto.png', mimeType: 'image/png', size: 4 });
  assert.equal(calls[1].url, 'https://upload.google/s1');
  assert.equal(calls[1].opts.method, 'PUT');
});

test('uploadToPublicDrive avisa si la nube no prepara la subida', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdu-'));
  const file = path.join(dir, 'v.mp4');
  fs.writeFileSync(file, Buffer.from('x'));
  await assert.rejects(
    uploadToPublicDrive(file, { fetchImpl: async () => json(409, { error: 'Todavía no conectaste el Google Drive' }), cloudUrl: 'https://n', cloudToken: 't' }),
    /Google Drive/
  );
});

test('cloudinaryUrlIsDenied: 401 es bloqueo, 200 no, y otro host no se consulta', async () => {
  resetDeniedCloudsForTests();
  assert.equal(await cloudinaryUrlIsDenied('https://res.cloudinary.com/aaa/image/upload/v1/x.png', async () => ({ status: 401 })), true);
  assert.equal(await cloudinaryUrlIsDenied('https://res.cloudinary.com/bbb/image/upload/v1/x.png', async () => ({ status: 200 })), false);
  assert.equal(await cloudinaryUrlIsDenied('https://example.com/x.png', async () => { throw new Error('no'); }), false);
});

test('copia local: se encuentra por el id de Cloudinary y no sale del directorio', () => {
  assert.equal(cloudIdOf('https://res.cloudinary.com/c/image/upload/f_auto,w_360/v1/karen-studio/abc123.png'), 'abc123');
  const db = { clients: [{ id: 'cli1', uploads: [
    { filename: 'foto.png', url: 'https://res.cloudinary.com/c/image/upload/v1/k/abc123.png' },
    { filename: '../../etc/passwd', url: 'https://res.cloudinary.com/c/image/upload/v1/k/malo.png' },
    { filename: 'v.mp4', type: 'video', url: 'https://res.cloudinary.com/c/video/upload/v1/k/vid1.mp4', thumbnailUrl: 'https://res.cloudinary.com/c/image/upload/v1/k/thumb9.jpg' }
  ] }] };
  const map = buildLocalCopyIndex(db, { uploadsDir: '/datos', fileForKey: () => null, exists: () => true });
  assert.equal(map.get('abc123'), '/datos/cli1/foto.png');
  assert.equal(map.get('malo'), '/datos/cli1/passwd');
  assert.equal(map.get('vid1'), '/datos/cli1/v.mp4');
  assert.equal(map.has('thumb9'), false);
});

test('carpeta pública: se crea, se comparte una sola vez y se limpia lo viejo', async () => {
  const calls = [];
  const fetchFn = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body });
    if (url.includes('/permissions')) return json(200, { id: 'p1' });
    if (opts.method === 'POST') return json(200, { id: url.includes('files?fields') ? 'NEW' : 'x', name: 'n' });
    if (opts.method === 'DELETE') return json(204, {});
    if (url.includes('createdTime')) return json(200, { files: [{ id: 'old1' }, { id: 'old2' }] });
    if (url.includes('?q=')) return json(200, { files: [] });
    return json(200, { id: 'ROOT', mimeType: 'application/vnd.google-apps.folder', trashed: false, name: 'r' });
  };
  const db = { settings: { agencyDrive: { rootFolderId: 'ROOT' } } };
  const id = await ensurePublicPublishFolder('tok', db, { fetchFn });
  assert.equal(id, 'NEW');
  assert.equal(db.settings.agencyDrive.publicFolderShared, true);
  assert.deepEqual(JSON.parse(calls.find(c => c.url.includes('/permissions')).body), { role: 'reader', type: 'anyone' });
  const before = calls.filter(c => c.url.includes('/permissions')).length;
  const fetch2 = async (url, opts = {}) => (url.includes('/permissions') ? assert.fail('no debe volver a compartir') : json(200, { id: url.includes('NEW') ? 'NEW' : 'ROOT', mimeType: 'application/vnd.google-apps.folder', trashed: false }));
  await ensurePublicPublishFolder('tok', db, { fetchFn: fetch2 });
  assert.equal(before, 1);
  const out = await cleanupPublicPublishFolder('tok', 'NEW', { fetchFn, nowMs: Date.parse('2026-12-30T00:00:00Z') });
  assert.equal(out.deleted, 2);
  assert.ok(decodeURIComponent(calls.find(c => c.url.includes('createdTime')).url).includes("createdTime < '2026-12-27T00:00:00.000Z'"));
});
