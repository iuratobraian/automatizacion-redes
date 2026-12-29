import test from 'node:test';
import assert from 'node:assert/strict';
import {
  uploadSourceKey,
  recordUploadTombstones,
  applyUploadTombstones,
  isUploadSourceKeyDeleted
} from '../karen-agency-vercel/api/_shared/upload-tombstones.mjs';

test('uploadSourceKey genera clave estable para Drive y Google Photos', () => {
  assert.equal(uploadSourceKey({ id: 'u1', driveFileId: 'abc123' }), 'drive:abc123');
  assert.equal(uploadSourceKey({ id: 'u2', googlePhotosId: 'gp_xyz' }), 'gp:gp_xyz');
  assert.equal(uploadSourceKey({ id: 'u3', url: 'https://res.cloudinary.com/x/y.jpg' }), '');
});

test('borrado explícito impide resurrección por sync y bloquea re-import desde Drive/Photos', () => {
  const client = {
    uploads: [
      { id: 'u_keep', driveFileId: 'd_keep' }
    ]
  };
  const removed = [
    { id: 'u_del_drive', driveFileId: 'd_gone' },
    { id: 'u_del_gp', googlePhotosId: 'gp_gone' }
  ];
  recordUploadTombstones(client, removed, { recordSourceKeys: true });

  assert.equal(isUploadSourceKeyDeleted(client, 'drive:d_gone'), true);
  assert.equal(isUploadSourceKeyDeleted(client, 'gp:gp_gone'), true);
  assert.equal(isUploadSourceKeyDeleted(client, 'drive:d_keep'), false);

  // Copia vieja de otro lado (PC o nube) trae de vuelta los archivos borrados
  const staleIncoming = {
    uploads: [
      { id: 'u_keep', driveFileId: 'd_keep' },
      { id: 'u_del_drive', driveFileId: 'd_gone' },
      { id: 'u_del_gp', googlePhotosId: 'gp_gone' },
      { id: 'u_new', driveFileId: 'd_new' }
    ]
  };
  applyUploadTombstones(staleIncoming, client);
  assert.deepEqual(staleIncoming.uploads.map(u => u.id), ['u_keep', 'u_new']);
  assert.equal(isUploadSourceKeyDeleted(staleIncoming, 'drive:d_gone'), true);
});

test('remove-duplicates (recordSourceKeys: false) y copias gemelas no bloquean el origen', () => {
  const client = {
    uploads: [
      { id: 'u_gp_1', googlePhotosId: 'gp_same' }
    ]
  };
  // Caso 1: borrado de duplicado
  recordUploadTombstones(client, [{ id: 'u_gp_2', googlePhotosId: 'gp_same' }], { recordSourceKeys: false });
  assert.deepEqual(client.deletedUploadIds, ['u_gp_2']);
  assert.equal(isUploadSourceKeyDeleted(client, 'gp:gp_same'), false);

  // Caso 2: borrado explícito mientras todavía queda otra copia con el mismo googlePhotosId
  recordUploadTombstones(client, [{ id: 'u_gp_3', googlePhotosId: 'gp_same' }], { recordSourceKeys: true });
  assert.ok(client.deletedUploadIds.includes('u_gp_3'));
  assert.equal(isUploadSourceKeyDeleted(client, 'gp:gp_same'), false);
});
