import test from 'node:test';
import assert from 'node:assert/strict';
import { getPublicCloudinaryConfig } from '../karen-agency-vercel/api/_shared/cloudinary.mjs';
import { storeRawClientId, PANEL_UPLOADS_ID } from '../routes/bridge-sync-routes.mjs';

test('con CLOUDINARY_DISABLED=1 el navegador no recibe cuentas de Cloudinary', () => {
  const cfg = getPublicCloudinaryConfig({
    CLOUDINARY_DISABLED: '1', CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_UPLOAD_PRESET: 'p'
  });
  assert.equal(cfg.disabled, true);
  assert.deepEqual(cfg.accounts, []);
  assert.equal(cfg.uploadPreset, '');
});

test('sin el interruptor sigue dando la cuenta configurada', () => {
  const cfg = getPublicCloudinaryConfig({ CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_UPLOAD_PRESET: 'p' });
  assert.notEqual(cfg.disabled, true);
  assert.equal(cfg.accounts[0]?.cloudName, 'demo');
});

test('subida del navegador: el cliente logueado siempre guarda en lo suyo', () => {
  const owner = { id: 'cli_a' };
  assert.equal(storeRawClientId({ owner, headerClientId: 'cli_b', folder: 'clientes/cli_b', clients: [owner, { id: 'cli_b' }] }), 'cli_a');
});

test('subida del navegador: el admin usa el cliente de la carpeta o de la cabecera, si existe', () => {
  const clients = [{ id: 'cli_a' }, { id: 'cli_b' }];
  assert.equal(storeRawClientId({ isAdmin: true, folder: 'clientes/cli_b/marca', clients }), 'cli_b');
  assert.equal(storeRawClientId({ isAdmin: true, headerClientId: 'cli_a', folder: 'clientes/cli_b', clients }), 'cli_b');
  assert.equal(storeRawClientId({ isAdmin: true, headerClientId: 'cli_a', folder: 'karen-studio', clients }), 'cli_a');
  assert.equal(storeRawClientId({ isAdmin: true, folder: 'karen-studio/avatars', clients }), PANEL_UPLOADS_ID);
  assert.equal(storeRawClientId({ isAdmin: true, headerClientId: '../../etc', clients }), PANEL_UPLOADS_ID);
});

test('subida del navegador: sin sesión no hay carpeta', () => {
  assert.equal(storeRawClientId({ clients: [{ id: 'cli_a' }] }), '');
});
