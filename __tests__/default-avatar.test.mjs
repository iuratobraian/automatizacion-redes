import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildDefaultAvatarPrompt,
  ensureClientAvatarPhoto,
  loadImageBufferFromRef
} from '../default-avatar.mjs';
import { GEMINI_NO_PERSON_RE } from '../gemini-avatar-bot.mjs';

test('GEMINI_NO_PERSON_RE detects Modo Vida logo refusal message immediately', () => {
  const sample = 'La imagen adjunta ( ref-my8hk6ih.jpg ) es un logotipo gráfico ("MODO VIDA - COMUNIDAD DIGITAL") y no muestra a ninguna persona, por lo que no es posible generar un video de un presentador hablando a cámara.';
  assert.match(sample, GEMINI_NO_PERSON_RE);
  assert.doesNotMatch('Generando tu video vertical de 10 segundos...', GEMINI_NO_PERSON_RE);
});

test('buildDefaultAvatarPrompt produces deterministic niche-adapted photorealistic portrait prompts', () => {
  const p1 = buildDefaultAvatarPrompt({ businessName: 'Modo Vida', niche: 'comunidad digital de bienestar', clientId: 'cli_123' });
  const p2 = buildDefaultAvatarPrompt({ businessName: 'Modo Vida', niche: 'comunidad digital de bienestar', clientId: 'cli_123' });
  assert.equal(p1, p2);
  assert.match(p1, /Photorealistic vertical smartphone portrait/i);
  assert.match(p1, /zero logos, zero text/i);
});

test('ensureClientAvatarPhoto NUNCA pone una persona de reemplazo: si la foto de perfil es un logo, no se hace', async () => {
  const client = {
    id: 'cli_test_logo',
    businessName: 'Modo Vida',
    niche: 'comunidad digital de bienestar',
    profilePicUrl: 'https://example.com/logo.jpg',
    avatarConfig: {}
  };
  const fakeBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const res = await ensureClientAvatarPhoto({
    client,
    loadImageFn: async () => ({ ok: true, buffer: fakeBuffer, mimeType: 'image/jpeg' }),
    classifyFn: async () => ({ checked: true, hasPerson: false, isLogoOrGraphic: true, reason: 'Es un logotipo comercial' }),
    env: {}
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /no se hace/i);
  assert.equal(client.avatarConfig.photoUrl, undefined);
  assert.notEqual(client.avatarConfig.isDefaultAvatar, true);
});

test('ensureClientAvatarPhoto: si la foto del cliente no se puede abrir (Cloudinary bloqueado), frena y no la cambia', async () => {
  const configured = 'https://res.cloudinary.com/x/image/upload/v1/foto.jpg';
  const client = {
    id: 'cli_bloqueado',
    profilePicUrl: 'https://example.com/perfil.jpg',
    avatarConfig: { photoUrl: configured, currentLookId: 'look_a' }
  };
  let classified = 0;
  const res = await ensureClientAvatarPhoto({
    client,
    loadImageFn: async (url) => (url === configured ? { ok: false, error: 'HTTP 401' } : { ok: true, buffer: Buffer.from([1]), mimeType: 'image/jpeg' }),
    classifyFn: async () => { classified++; return { checked: true, hasPerson: true }; },
    env: {}
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /No se pudo abrir la foto/);
  assert.equal(classified, 0, 'no debe probar otra foto en su lugar');
  assert.equal(client.avatarConfig.photoUrl, configured);
  assert.equal(client.avatarConfig.currentLookId, 'look_a');
});

test('ensureClientAvatarPhoto rechaza una foto de reemplazo aunque esté guardada como la del Avatar', async () => {
  const client = {
    id: 'cli_chica',
    avatarConfig: { photoUrl: '/media/generated/default-avatars/default-avatar-cli_chica.jpg', isDefaultAvatar: true }
  };
  const res = await ensureClientAvatarPhoto({
    client,
    loadImageFn: async () => { throw new Error('no debe leerla'); },
    classifyFn: async () => { throw new Error('no debe clasificarla'); },
    env: {}
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /reemplazo/);
});

test('ensureClientAvatarPhoto keeps profilePicUrl when Vision confirms it is a real person', async () => {
  const client = {
    id: 'cli_test_person',
    businessName: 'Juan Coaching',
    niche: 'fitness',
    profilePicUrl: 'https://example.com/juan.jpg',
    avatarConfig: {}
  };
  const fakeBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const res = await ensureClientAvatarPhoto({
    client,
    loadImageFn: async () => ({ ok: true, buffer: fakeBuffer, mimeType: 'image/jpeg' }),
    classifyFn: async () => ({ checked: true, hasPerson: true, isLogoOrGraphic: false, reason: 'Foto real de una persona' }),
    generateImageFn: async () => { throw new Error('No debería generar avatar si la foto es una persona real'); }
  });
  assert.equal(res.ok, true);
  assert.equal(res.isDefaultAvatar, false);
  assert.equal(res.generated, false);
  assert.equal(res.photoUrl, 'https://example.com/juan.jpg');
});

test('loadImageBufferFromRef blocks path traversal on /media/', async () => {
  const tmpMedia = fs.mkdtempSync(path.join(os.tmpdir(), 'media-safe-'));
  try {
    const res = await loadImageBufferFromRef('/media/../../etc/passwd', { mediaDir: tmpMedia });
    assert.equal(res.ok, false);
    assert.match(res.error, /inválida/i);
  } finally {
    fs.rmSync(tmpMedia, { recursive: true, force: true });
  }
});

test('generateAndSaveDefaultAvatar falls back to bundled presenter bank if Cloudflare returns 429', async () => {
  const { generateAndSaveDefaultAvatar } = await import('../default-avatar.mjs');
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'avatar-out-'));
  const tmpFb = fs.mkdtempSync(path.join(os.tmpdir(), 'avatar-fb-'));
  try {
    const sample = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    fs.writeFileSync(path.join(tmpFb, 'base-01.jpg'), sample);
    const res = await generateAndSaveDefaultAvatar({
      client: { id: 'cli_fb_test', businessName: 'Test Marca', niche: 'bienestar' },
      outDir: tmpOut,
      fallbackDir: tmpFb,
      generateImageFn: async () => ({ ok: false, status: 429, error: 'Cloudflare respondió 429' }),
      uploadFn: async () => null
    });
    assert.equal(res.ok, true);
    assert.equal(res.isDefaultAvatar, true);
    assert.match(res.model, /^fallback-bank:/);
    assert.equal(fs.existsSync(res.localPath), true);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
    fs.rmSync(tmpFb, { recursive: true, force: true });
  }
});
