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

test('ensureClientAvatarPhoto generates and saves default avatar when profilePicUrl is a logo', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'default-avatar-test-'));
  try {
    const client = {
      id: 'cli_test_logo',
      businessName: 'Modo Vida',
      niche: 'comunidad digital de bienestar',
      profilePicUrl: 'https://example.com/logo.jpg',
      avatarConfig: {}
    };
    let generatedCalls = 0;
    const fakeBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const res = await ensureClientAvatarPhoto({
      client,
      loadImageFn: async () => ({ ok: true, buffer: fakeBuffer, mimeType: 'image/jpeg' }),
      classifyFn: async () => ({ checked: true, hasPerson: false, isLogoOrGraphic: true, reason: 'Es un logotipo comercial' }),
      generateImageFn: async () => {
        generatedCalls++;
        return { ok: true, buffer: fakeBuffer, item: { filename: 'cf_test.jpg', model: 'phoenix-1.0', r2Stored: false } };
      },
      uploadFn: async () => ({ url: 'https://cdn.example.com/default-avatar-cli_test_logo.jpg' }),
      env: {}
    });

    assert.equal(res.ok, true);
    assert.equal(res.isDefaultAvatar, true);
    assert.equal(res.generated, true);
    assert.equal(generatedCalls, 1);
    assert.equal(client.avatarConfig.isDefaultAvatar, true);
    assert.equal(client.avatarConfig.photoUrl, 'https://cdn.example.com/default-avatar-cli_test_logo.jpg');
    assert.equal(client.avatarConfig.profilePicCheck.isLogoOrGraphic, true);

    // Segunda llamada: usa el avatar predeterminado ya guardado sin volver a generar
    const res2 = await ensureClientAvatarPhoto({
      client,
      loadImageFn: async () => { throw new Error('No debería volver a descargar'); },
      classifyFn: async () => { throw new Error('No debería volver a clasificar'); },
      generateImageFn: async () => { throw new Error('No debería volver a generar'); }
    });
    assert.equal(res2.ok, true);
    assert.equal(res2.generated, false);
    assert.equal(res2.isDefaultAvatar, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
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
