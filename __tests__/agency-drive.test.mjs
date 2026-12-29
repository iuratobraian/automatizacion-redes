import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENCY_DRIVE_ROOT_NAME,
  AGENCY_DRIVE_CLIENTS_NAME,
  AGENCY_DRIVE_SHARED_REUSABLE_NAME,
  CLIENT_DRIVE_SUBFOLDERS,
  clampRetentionDays,
  isProtectedUpload,
  resolveTargetFolderKey,
  sanitizeAgencyDriveSettings,
  findExpiredPublishedDriveItems,
  cleanupExpiredAgencyDriveFiles,
  ensureAgencyDriveStructure
} from '../karen-agency-vercel/api/_shared/agency-drive.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;

test('clampRetentionDays enforces 7..365 with default 30', () => {
  assert.equal(clampRetentionDays(undefined), 30);
  assert.equal(clampRetentionDays('abc'), 30);
  assert.equal(clampRetentionDays(2), 7);
  assert.equal(clampRetentionDays(900), 365);
  assert.equal(clampRetentionDays(45.4), 45);
});

test('isProtectedUpload protects reusable, identity, avatar, clone, logo and photo_bank', () => {
  assert.equal(isProtectedUpload({ reusable: true }), true);
  assert.equal(isProtectedUpload({ driveProtected: true }), true);
  assert.equal(isProtectedUpload({ category: 'avatar' }), true);
  assert.equal(isProtectedUpload({ category: 'mi_clon' }), true);
  assert.equal(isProtectedUpload({ targetFormat: 'photo_bank' }), true);
  assert.equal(isProtectedUpload({ targetFormat: 'logo_business' }), true);
  assert.equal(isProtectedUpload({ agencyDriveFolderKey: 'reutilizable' }), true);
  assert.equal(isProtectedUpload({ agencyDriveFolderKey: 'identidad' }), true);
  assert.equal(isProtectedUpload({ targetFormat: 'feed', category: 'general' }), false);
});

test('resolveTargetFolderKey routes uploads to safe folders', () => {
  assert.equal(resolveTargetFolderKey('reutilizable'), 'reutilizable');
  assert.equal(resolveTargetFolderKey('avatar'), 'identidad');
  assert.equal(resolveTargetFolderKey('publicados'), 'publicados');
  assert.equal(resolveTargetFolderKey({ reusable: true }), 'reutilizable');
  assert.equal(resolveTargetFolderKey({ targetFormat: 'logo_business' }), 'identidad');
  assert.equal(resolveTargetFolderKey({ targetFormat: 'feed' }), 'material');
});

test('sanitizeAgencyDriveSettings never leaks refreshToken', () => {
  const safe = sanitizeAgencyDriveSettings({
    refreshToken: 'v1.secret.token.data',
    email: 'karen84074070@gmail.com',
    retentionDays: 30,
    rootFolderId: 'root_1'
  }, [{ id: 'c1', agencyDriveFolders: { rootId: 'cf1' } }, { id: 'c2' }]);
  assert.equal(safe.connected, true);
  assert.equal('refreshToken' in safe, false);
  assert.equal(safe.clientsOrganized, 1);
  assert.equal(safe.clientsTotal, 2);
});

test('findExpiredPublishedDriveItems only returns published items older than retentionDays and never protected', () => {
  const nowMs = Date.parse('2026-12-28T12:00:00Z');
  const oldIso = new Date(nowMs - 35 * DAY_MS).toISOString();
  const freshIso = new Date(nowMs - 10 * DAY_MS).toISOString();
  const db = {
    clients: [{
      id: 'c1',
      businessName: 'Modo Vida',
      uploads: [
        { id: 'u_old', driveFileId: 'drv_old', filename: 'old.mp4', targetFormat: 'reel' },
        { id: 'u_fresh', driveFileId: 'drv_fresh', filename: 'fresh.mp4', targetFormat: 'reel' },
        { id: 'u_unpub', driveFileId: 'drv_unpub', filename: 'unpub.mp4', targetFormat: 'reel' },
        { id: 'u_reusable', driveFileId: 'drv_reuse', filename: 'reuse.png', reusable: true },
        { id: 'u_avatar', driveFileId: 'drv_avatar', filename: 'avatar.jpg', category: 'avatar' },
        { id: 'u_trashed', driveFileId: 'drv_done', filename: 'done.mp4', driveTrashedAt: freshIso }
      ],
      posts: [
        { id: 'p1', status: 'published', sourceUploadId: 'u_old', publishedAt: oldIso },
        { id: 'p2', status: 'published', sourceUploadId: 'u_fresh', publishedAt: freshIso },
        { id: 'p3', status: 'published', sourceUploadId: 'u_reusable', publishedAt: oldIso },
        { id: 'p4', status: 'published', sourceUploadId: 'u_avatar', publishedAt: oldIso },
        { id: 'p5', status: 'scheduled', sourceUploadId: 'u_unpub', scheduledAt: oldIso }
      ]
    }]
  };

  const { expired, protectedSkipped } = findExpiredPublishedDriveItems(db, { retentionDays: 30, nowMs });
  assert.deepEqual(expired.map(x => x.uploadId), ['u_old']);
  assert.equal(protectedSkipped, 2);
});

test('cleanupExpiredAgencyDriveFiles supports dryRun and trashes only eligible files', async () => {
  const nowMs = Date.parse('2026-12-28T12:00:00Z');
  const oldIso = new Date(nowMs - 40 * DAY_MS).toISOString();
  const db = {
    settings: {},
    clients: [{
      id: 'c1',
      businessName: 'Modo Vida',
      uploads: [
        { id: 'u_old', driveFileId: 'drv_old', filename: 'old.mp4', targetFormat: 'reel' },
        { id: 'u_reuse', driveFileId: 'drv_reuse', filename: 'reuse.png', reusable: true }
      ],
      posts: [
        { id: 'p1', status: 'published', sourceUploadId: 'u_old', publishedAt: oldIso },
        { id: 'p2', status: 'published', sourceUploadId: 'u_reuse', publishedAt: oldIso }
      ]
    }]
  };

  const calls = [];
  const fakeFetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    return { ok: true, status: 200, json: async () => ({ id: 'drv_old', trashed: true }) };
  };

  const dry = await cleanupExpiredAgencyDriveFiles('tok', db, { retentionDays: 30, dryRun: true, nowMs, fetchFn: fakeFetch });
  assert.equal(dry.eligibleCount, 1);
  assert.equal(dry.protectedSkipped, 1);
  assert.equal(calls.length, 0);

  const real = await cleanupExpiredAgencyDriveFiles('tok', db, { retentionDays: 30, dryRun: false, nowMs, fetchFn: fakeFetch });
  assert.equal(real.trashedCount, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'PATCH');
  assert.deepEqual(calls[0].body, { trashed: true });
  assert.ok(db.clients[0].uploads[0].driveTrashedAt);
  assert.equal(db.clients[0].uploads[1].driveTrashedAt, undefined);
});

test('ensureAgencyDriveStructure creates root, shared library, clients and 4 subfolders', async () => {
  let seq = 1;
  const created = [];
  const fakeFetch = async (url, init = {}) => {
    if ((init.method || 'GET') === 'GET' && url.includes('?q=')) {
      return { ok: true, status: 200, json: async () => ({ files: [] }) };
    }
    if ((init.method || 'GET') === 'POST') {
      const body = JSON.parse(init.body);
      const id = `f_${seq++}`;
      created.push({ id, name: body.name, parent: body.parents?.[0] || null });
      return { ok: true, status: 200, json: async () => ({ id, name: body.name }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const db = { settings: {}, clients: [{ id: 'c1', businessName: 'Modo Vida', igHandle: '@modovida5' }] };
  const out = await ensureAgencyDriveStructure('tok', db, { fetchFn: fakeFetch });
  assert.equal(out.clientsOrganized, 1);
  assert.ok(created.some(f => f.name === AGENCY_DRIVE_ROOT_NAME));
  assert.ok(created.some(f => f.name === AGENCY_DRIVE_SHARED_REUSABLE_NAME));
  assert.ok(created.some(f => f.name === AGENCY_DRIVE_CLIENTS_NAME));
  assert.ok(created.some(f => f.name === 'Modo Vida (@modovida5)'));
  for (const subName of Object.values(CLIENT_DRIVE_SUBFOLDERS)) {
    assert.ok(created.some(f => f.name === subName), `missing subfolder ${subName}`);
  }
});
