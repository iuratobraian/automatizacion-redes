import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildEditorialImagePrompt,
  getCloudflareImageStatus,
  generateCloudflareImage,
  listCloudflareGallery,
  planDailyCloudflareBatch,
  uploadBufferToCloudflareR2,
  SAFE_DAILY_NEURON_CAP
} from '../cloudflare-image-studio.mjs';

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'cf-studio-'));
}

test('buildEditorialImagePrompt agrega estilo editorial por rubro y evita texto incrustado', () => {
  const p = buildEditorialImagePrompt({
    prompt: 'escritorio minimalista con gráfico limpio',
    niche: 'trading',
    format: 'story'
  });
  assert.match(p, /escritorio minimalista/);
  assert.match(p, /dark charcoal/i);
  assert.match(p, /9:16/);
  assert.match(p, /no text/i);
});

test('generateCloudflareImage genera, guarda archivo/galería y descuenta el cupo diario', async () => {
  const tmp = makeTmpDir();
  const usagePath = path.join(tmp, 'usage.json');
  const outDir = path.join(tmp, 'images');
  const indexPath = path.join(outDir, 'gallery.json');
  const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1500, 1)]);

  let capturedUrl = '';
  const fetchImpl = async (url) => {
    capturedUrl = url;
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      async json() { return { result: { image: fakeJpeg.toString('base64') } }; }
    };
  };

  const out = await generateCloudflareImage({
    prompt: 'frasco minimalista de serum facial sobre piedra travertino',
    niche: 'estetica',
    format: 'carousel',
    model: 'auto',
    clientId: 'cliente-test',
    env: { CLOUDFLARE_ACCOUNT_ID: 'acct-test', CLOUDFLARE_API_TOKEN: 'tok-test' },
    fetchImpl,
    usagePath,
    outDir,
    indexPath
  });

  assert.equal(out.ok, true);
  assert.match(capturedUrl, /flux-1-schnell/);
  assert.equal(out.item.model, 'flux-1-schnell');
  assert.equal(out.item.format, 'carousel');
  assert.ok(fs.existsSync(out.filePath));
  assert.equal(out.quota.imagesGeneratedToday, 1);
  assert.ok(out.quota.neuronsUsed > 0);
  const gallery = listCloudflareGallery({ clientId: 'cliente-test', indexPath });
  assert.equal(gallery.length, 1);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('generateCloudflareImage hace relevo automático a flux-2-klein-4b si falla el primero', async () => {
  const tmp = makeTmpDir();
  const calls = [];
  const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1500, 2)]);
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.includes('flux-1-schnell')) {
      return { ok: false, status: 500, headers: { get: () => 'application/json' }, async json() { return {}; } };
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      async json() { return { result: { image: fakeJpeg.toString('base64') } }; }
    };
  };

  const out = await generateCloudflareImage({
    prompt: 'estudio moderno con luz suave',
    niche: 'marketing',
    format: 'square',
    env: { CLOUDFLARE_ACCOUNT_ID: 'acct', CLOUDFLARE_API_TOKEN: 'tok' },
    fetchImpl,
    saveToDisk: false,
    usagePath: path.join(tmp, 'usage.json')
  });
  assert.equal(out.ok, true);
  assert.equal(out.item.model, 'flux-2-klein-4b');
  assert.equal(calls.length, 2);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('generateCloudflareImage frena antes de superar el tope gratuito diario', async () => {
  const tmp = makeTmpDir();
  const usagePath = path.join(tmp, 'usage.json');
  const day = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(usagePath, JSON.stringify({
    byDay: { [day]: { neuronsUsed: SAFE_DAILY_NEURON_CAP - 10, imagesGenerated: 160 } }
  }));

  let fetchCalled = false;
  const out = await generateCloudflareImage({
    prompt: 'foto de prueba',
    env: { CLOUDFLARE_ACCOUNT_ID: 'acct', CLOUDFLARE_API_TOKEN: 'tok' },
    usagePath,
    fetchImpl: async () => { fetchCalled = true; throw new Error('no debe llamarse'); }
  });
  assert.equal(out.ok, false);
  assert.equal(out.status, 429);
  assert.equal(fetchCalled, false);

  const st = getCloudflareImageStatus({ env: { CLOUDFLARE_ACCOUNT_ID: 'acct', CLOUDFLARE_API_TOKEN: 'tok' }, usagePath });
  assert.equal(st.estimatedFastImagesLeft, 0);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('multi-cuenta duplica el cupo diario y rota automáticamente a la cuenta con más saldo', async () => {
  const tmp = makeTmpDir();
  const usagePath = path.join(tmp, 'usage.json');
  const day = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(usagePath, JSON.stringify({
    byDay: { [day]: { neuronsUsed: SAFE_DAILY_NEURON_CAP, imagesGenerated: 165, byAccount: { cf_1: SAFE_DAILY_NEURON_CAP, cf_2: 0 } } }
  }));
  const env = {
    CLOUDFLARE_ACCOUNT_ID: 'acct1', CLOUDFLARE_API_TOKEN: 'tok1',
    CLOUDFLARE_ACCOUNT_ID_2: 'acct2', CLOUDFLARE_API_TOKEN_2: 'tok2'
  };
  const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1500, 3)]);
  let usedUrl = '';
  const out = await generateCloudflareImage({
    prompt: 'estudio editorial minimalista',
    env,
    usagePath,
    saveToDisk: false,
    uploadToR2: false,
    fetchImpl: async (url) => {
      usedUrl = url;
      return { ok: true, status: 200, headers: { get: () => 'application/json' }, async json() { return { result: { image: fakeJpeg.toString('base64') } }; } };
    }
  });
  assert.equal(out.ok, true);
  assert.match(usedUrl, /acct2/);
  assert.equal(out.item.accountId, 'cf_2');
  assert.equal(out.quota.accountCount, 2);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('planDailyCloudflareBatch prioriza clientes nuevos o con menos días cubiertos', () => {
  const tmp = makeTmpDir();
  const futureDate = (d) => new Date(Date.now() + d * 86_400_000).toISOString();
  const clients = [
    { id: 'viejo', businessName: 'Cliente Viejo', niche: 'trading', posts: Array.from({ length: 10 }, (_, i) => ({ status: 'scheduled', scheduledAt: futureDate(i + 1) })) },
    { id: 'nuevo', businessName: 'Cliente Nuevo', niche: 'estetica', posts: [] }
  ];
  const plan = planDailyCloudflareBatch(clients, {
    env: { CLOUDFLARE_ACCOUNT_ID: 'acct1', CLOUDFLARE_API_TOKEN: 'tok1' },
    usagePath: path.join(tmp, 'usage.json'),
    indexPath: path.join(tmp, 'gallery.json')
  });
  assert.equal(plan.allocations[0].clientId, 'nuevo');
  assert.ok(plan.allocations[0].imagesToGenerate >= plan.allocations[1].imagesToGenerate);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('uploadBufferToCloudflareR2 firma AWS SigV4 y devuelve URL pública cuando está configurado', async () => {
  let seenAuth = '';
  const res = await uploadBufferToCloudflareR2({
    buffer: Buffer.from('fake-jpeg-data'),
    objectKey: 'cloudflare-studio/test/a.jpg',
    env: {
      CLOUDFLARE_R2_ACCESS_KEY_ID: 'ak',
      CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'sk',
      CLOUDFLARE_R2_ENDPOINT: 'https://acct.r2.cloudflarestorage.com',
      CLOUDFLARE_R2_BUCKET: 'agency-media',
      CLOUDFLARE_R2_PUBLIC_URL: 'https://cdn.example.com'
    },
    fetchImpl: async (url, init) => {
      seenAuth = init.headers.Authorization || '';
      assert.match(url, /agency-media\/cloudflare-studio\/test\/a\.jpg$/);
      return { ok: true, status: 200 };
    }
  });
  assert.equal(res.ok, true);
  assert.equal(res.publicUrl, 'https://cdn.example.com/cloudflare-studio/test/a.jpg');
  assert.match(seenAuth, /^AWS4-HMAC-SHA256 Credential=ak\//);
});
