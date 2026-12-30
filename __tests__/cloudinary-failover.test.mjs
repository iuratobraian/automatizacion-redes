import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildSignedUploadParams,
  deleteCloudinaryAssetIfConfigured,
  deleteUnreferencedCloudinaryAssets,
  extractCloudinaryAssetInfo,
  getCloudinaryAccounts,
  getOrderedCloudinaryAccounts,
  getPublicCloudinaryConfig,
  hasPartialBackupConfig,
  isCloudinaryFailoverError,
  isMediaUrlReferencedInDb,
  resetCloudinaryCooldowns,
  uploadToCloudinaryWithFailover
} from '../karen-agency-vercel/api/_shared/cloudinary.mjs';

function jsonRes(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

test('partial backup config without cloud name is safely ignored', () => {
  resetCloudinaryCooldowns();
  const env = {
    CLOUDINARY_CLOUD_NAME: 'primary-cloud',
    CLOUDINARY_UPLOAD_PRESET: 'preset_a',
    CLOUDINARY_BACKUP_API_KEY: '111222',
    CLOUDINARY_BACKUP_API_SECRET: 'secret_should_not_leak'
  };
  assert.equal(hasPartialBackupConfig(env), true);
  const accounts = getCloudinaryAccounts(env);
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0].id, 'primary');
  const pub = getPublicCloudinaryConfig(env);
  assert.equal(pub.backupConfigured, false);
  assert.equal(pub.backupPendingCloudName, true);
  assert.equal(JSON.stringify(pub).includes('secret_should_not_leak'), false);
});

test('primary upload succeeds without calling backup', async () => {
  resetCloudinaryCooldowns();
  const env = {
    CLOUDINARY_CLOUD_NAME: 'primary-cloud',
    CLOUDINARY_UPLOAD_PRESET: 'preset_a',
    CLOUDINARY_BACKUP_CLOUD_NAME: 'backup-cloud',
    CLOUDINARY_BACKUP_API_KEY: '999',
    CLOUDINARY_BACKUP_API_SECRET: 'topsecret'
  };
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: init.body });
    return jsonRes({ secure_url: 'https://res.cloudinary.com/primary-cloud/image/upload/v1/ok.jpg', public_id: 'ok' });
  };
  const res = await uploadToCloudinaryWithFailover({
    file: 'data:image/jpeg;base64,AAA',
    resourceType: 'image',
    env,
    fetchImpl
  });
  assert.equal(res.url, 'https://res.cloudinary.com/primary-cloud/image/upload/v1/ok.jpg');
  assert.equal(res.accountId, 'primary');
  assert.equal(res.usedBackup, false);
  // 1 subida + 1 comprobación de que se puede ver (hay respaldo)
  assert.equal(calls.filter(c => c.body).length, 1);
});

test('upload accepted but delivery denied (ACL deny) fails over to backup', async () => {
  resetCloudinaryCooldowns();
  const env = {
    CLOUDINARY_CLOUD_NAME: 'primary-cloud',
    CLOUDINARY_UPLOAD_PRESET: 'preset_a',
    CLOUDINARY_BACKUP_CLOUD_NAME: 'backup-cloud',
    CLOUDINARY_BACKUP_API_KEY: '999',
    CLOUDINARY_BACKUP_API_SECRET: 'topsecret'
  };
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET' });
    if (init.method === 'HEAD') {
      const denied = url.includes('/primary-cloud/');
      return { ok: !denied, status: denied ? 401 : 200, headers: { get: k => (denied && k === 'x-cld-error' ? 'ACL deny' : null) } };
    }
    const cloud = url.includes('/primary-cloud/') ? 'primary-cloud' : 'backup-cloud';
    return jsonRes({ secure_url: `https://res.cloudinary.com/${cloud}/image/upload/v1/x.jpg`, public_id: 'x' });
  };
  const res = await uploadToCloudinaryWithFailover({ file: 'data:image/jpeg;base64,AAA', env, fetchImpl, logger: { warn: () => {} } });
  assert.equal(res.accountId, 'backup');
  assert.equal(res.url.includes('backup-cloud'), true);
  assert.equal(getOrderedCloudinaryAccounts(env)[0].id, 'backup');

  // Con solo la cuenta bloqueada como opción, se usa igual (no hay a dónde pasar).
  const second = await uploadToCloudinaryWithFailover({ file: 'data:image/jpeg;base64,BBB', env, fetchImpl, logger: { warn: () => {} } });
  assert.equal(second.accountId, 'backup');
});

test('quota error fails over to signed backup and puts primary on cooldown', async () => {
  resetCloudinaryCooldowns();
  const env = {
    CLOUDINARY_CLOUD_NAME: 'primary-cloud',
    CLOUDINARY_UPLOAD_PRESET: 'preset_a',
    CLOUDINARY_BACKUP_CLOUD_NAME: 'backup-cloud',
    CLOUDINARY_BACKUP_API_KEY: '999',
    CLOUDINARY_BACKUP_API_SECRET: 'topsecret'
  };
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, fd: init.body });
    if (url.includes('/primary-cloud/')) {
      return jsonRes({ error: { message: 'You have exceeded your monthly credit quota' } }, 402);
    }
    return jsonRes({ secure_url: 'https://res.cloudinary.com/backup-cloud/image/upload/v1/b.jpg', public_id: 'b' });
  };

  const first = await uploadToCloudinaryWithFailover({
    file: 'data:image/jpeg;base64,AAA',
    resourceType: 'image',
    folder: 'karen-studio',
    env,
    fetchImpl,
    logger: { warn: () => {} }
  });
  assert.equal(first.accountId, 'backup');
  assert.equal(first.authMode, 'signed');
  assert.equal(first.usedBackup, true);
  assert.equal(calls.length, 2);

  // Verificar firma SHA-1 del segundo pedido
  const fd = calls[1].fd;
  const ts = fd.get('timestamp');
  const folder = fd.get('folder');
  const sig = fd.get('signature');
  const expectedSig = crypto.createHash('sha1').update(`folder=${folder}&timestamp=${ts}topsecret`).digest('hex');
  assert.equal(sig, expectedSig);
  assert.equal(fd.get('api_key'), '999');

  // Segunda subida debe ir directo al respaldo sin reintentar la principal agotada
  const ordered = getOrderedCloudinaryAccounts(env);
  assert.equal(ordered[0].id, 'backup');
  const second = await uploadToCloudinaryWithFailover({
    file: 'data:image/jpeg;base64,BBB',
    resourceType: 'image',
    env,
    fetchImpl,
    logger: { warn: () => {} }
  });
  assert.equal(second.accountId, 'backup');
  assert.equal(calls.filter(c => c.fd).length, 3);
});

test('per-file size error does not trigger failover or cooldown', async () => {
  resetCloudinaryCooldowns();
  const env = {
    CLOUDINARY_CLOUD_NAME: 'primary-cloud',
    CLOUDINARY_UPLOAD_PRESET: 'preset_a',
    CLOUDINARY_BACKUP_CLOUD_NAME: 'backup-cloud',
    CLOUDINARY_BACKUP_UPLOAD_PRESET: 'preset_b'
  };
  assert.equal(isCloudinaryFailoverError(400, 'File size too large. Got 120000000. Maximum is 104857600.'), false);
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return jsonRes({ error: { message: 'File size too large. Got 120000000. Maximum is 104857600.' } }, 400);
  };
  const res = await uploadToCloudinaryWithFailover({
    file: 'data:video/mp4;base64,AAA',
    resourceType: 'video',
    env,
    fetchImpl
  });
  assert.equal(res.url, null);
  assert.equal(calls.length, 1);
  assert.equal(getOrderedCloudinaryAccounts(env)[0].id, 'primary');
});

test('public config and sign params never expose apiSecret', () => {
  resetCloudinaryCooldowns();
  const env = {
    CLOUDINARY_CLOUD_NAME: 'primary-cloud',
    CLOUDINARY_UPLOAD_PRESET: 'preset_a',
    CLOUDINARY_BACKUP_CLOUD_NAME: 'backup-cloud',
    CLOUDINARY_BACKUP_API_KEY: '999',
    CLOUDINARY_BACKUP_API_SECRET: 'ultra-secret'
  };
  const pub = getPublicCloudinaryConfig(env);
  assert.equal(pub.backupConfigured, true);
  assert.equal(pub.accounts.length, 2);
  assert.equal(pub.accounts[1].mode, 'signed');
  assert.equal(pub.accounts[1].needsSignature, true);
  assert.equal(JSON.stringify(pub).includes('ultra-secret'), false);

  const signed = buildSignedUploadParams(getCloudinaryAccounts(env)[1], { folder: '../hack/attempt', timestamp: 1700000000 });
  assert.equal(signed.folder, '');
  assert.equal(JSON.stringify(signed).includes('ultra-secret'), false);

  const safeSigned = buildSignedUploadParams(getCloudinaryAccounts(env)[1], { folder: 'clientes/abc', timestamp: 1700000000 });
  assert.equal(safeSigned.folder, 'clientes/abc');
});

test('deleteCloudinaryAssetIfConfigured picks the account matching URL cloudName', async () => {
  const env = {
    CLOUDINARY_CLOUD_NAME: 'primary-cloud',
    CLOUDINARY_API_KEY: 'key1',
    CLOUDINARY_API_SECRET: 'sec1',
    CLOUDINARY_BACKUP_CLOUD_NAME: 'backup-cloud',
    CLOUDINARY_BACKUP_API_KEY: 'key2',
    CLOUDINARY_BACKUP_API_SECRET: 'sec2'
  };
  const info = extractCloudinaryAssetInfo('https://res.cloudinary.com/backup-cloud/video/upload/v123/karen-studio/clip.mp4');
  assert.deepEqual(info, { cloudName: 'backup-cloud', resourceType: 'video', publicId: 'karen-studio/clip' });

  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: init.body });
    return jsonRes({ result: 'ok' });
  };
  const ok = await deleteCloudinaryAssetIfConfigured(
    'https://res.cloudinary.com/backup-cloud/video/upload/v123/karen-studio/clip.mp4',
    { env, fetchImpl }
  );
  assert.equal(ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.cloudinary.com/v1_1/backup-cloud/video/destroy');
  assert.equal(calls[0].body.get('api_key'), 'key2');
});

test('deleteUnreferencedCloudinaryAssets only destroys URLs no longer referenced in db', async () => {
  const env = {
    CLOUDINARY_CLOUD_NAME: 'primary-cloud',
    CLOUDINARY_API_KEY: 'key1',
    CLOUDINARY_API_SECRET: 'sec1'
  };
  const sharedUrl = 'https://res.cloudinary.com/primary-cloud/image/upload/v1/karen-studio/shared.png';
  const orphanUrl = 'https://res.cloudinary.com/primary-cloud/image/upload/v2/karen-studio/orphan.png';
  const externalUrl = 'https://example.com/photo.png';
  const db = {
    clients: [
      {
        uploads: [{ id: 'u1', url: sharedUrl }],
        posts: []
      }
    ]
  };
  assert.equal(isMediaUrlReferencedInDb(db, sharedUrl), true);
  assert.equal(isMediaUrlReferencedInDb(db, orphanUrl), false);

  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, publicId: init.body.get('public_id') });
    return jsonRes({ result: 'ok' });
  };
  const out = await deleteUnreferencedCloudinaryAssets(db, [sharedUrl, orphanUrl, orphanUrl, externalUrl], { env, fetchImpl });
  assert.deepEqual(out, { attemptedCount: 1, deletedCount: 1, skippedReferencedCount: 1, configured: true });
  assert.deepEqual(calls.map(c => c.publicId), ['karen-studio/orphan']);
});
