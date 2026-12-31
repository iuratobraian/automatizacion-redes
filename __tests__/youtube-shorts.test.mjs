import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildMetadata, shortUrlFrom, parseEventLine, eventLine, spawnYouTubeBot, runYouTubeBot } from '../youtube-publisher.mjs';
import { shortMetadata, dueShorts, mountCartoonStudio } from '../cartoon-studio.mjs';
import { clientEntry } from '../cartoon-routes.mjs';

// ── youtube-publisher: buildMetadata ────────────────────────

test('buildMetadata: agrega #Shorts al título y lo deja al final de la descripción', () => {
  const m = buildMetadata({ title: 'La panadería', description: '¿A quién no le pasó?' });
  assert.equal(m.title, 'La panadería #Shorts');
  assert.equal(m.description, '¿A quién no le pasó?\n\n#Shorts');
  assert.ok(m.description.endsWith('#Shorts'));
});

test('buildMetadata: no duplica #Shorts si ya está', () => {
  const m = buildMetadata({ title: 'La panadería #Shorts', description: 'Hola #Shorts' });
  assert.equal(m.title, 'La panadería #Shorts');
  assert.equal(m.description, 'Hola #Shorts');
  const minuscula = buildMetadata({ title: 'Hola #shorts', description: 'Mundo #SHORTS' });
  assert.equal(minuscula.title, 'Hola #shorts');
  assert.equal(minuscula.description, 'Mundo #SHORTS');
});

test('buildMetadata: título largo queda en ≤100 y quita < y >', () => {
  const largo = buildMetadata({ title: 'Ho<la> ' + 'a'.repeat(150) + ' mun<do>', description: 'x<y>z' });
  assert.ok(largo.title.length <= 100);
  assert.ok(largo.title.endsWith('#Shorts'));
  assert.doesNotMatch(largo.title, /[<>]/);
  assert.doesNotMatch(largo.description, /[<>]/);
  assert.match(largo.title, /^Hola a+ #Shorts$/);
});

test('buildMetadata: descripción vacía queda "#Shorts"', () => {
  assert.equal(buildMetadata({ title: 'X', description: '' }).description, '#Shorts');
  assert.equal(buildMetadata({ title: 'X' }).description, '#Shorts');
  assert.deepEqual(buildMetadata({}), { title: 'Nuevo capítulo #Shorts', description: '#Shorts' });
});

// ── youtube-publisher: shortUrlFrom ─────────────────────────

test('shortUrlFrom: normaliza shorts, youtu.be y watch a /shorts/ID; basura → ""', () => {
  const esperado = 'https://youtube.com/shorts/abc123XYZ_-';
  assert.equal(shortUrlFrom('https://www.youtube.com/shorts/abc123XYZ_-'), esperado);
  assert.equal(shortUrlFrom('https://youtu.be/abc123XYZ_-'), esperado);
  assert.equal(shortUrlFrom('https://www.youtube.com/watch?v=abc123XYZ_-&t=5s'), esperado);
  assert.equal(shortUrlFrom('https://example.com/algo'), '');
  assert.equal(shortUrlFrom('sin link'), '');
  assert.equal(shortUrlFrom(''), '');
  assert.equal(shortUrlFrom(null), '');
  assert.equal(shortUrlFrom(undefined), '');
  assert.equal(shortUrlFrom('https://youtu.be/abc'), ''); // id menor a 6 chars
});

// ── youtube-publisher: parseEventLine / eventLine ───────────

test('parseEventLine/eventLine: ida y vuelta; sin prefijo → null', () => {
  assert.deepEqual(parseEventLine(eventLine('publicado', { url: 'https://youtube.com/shorts/abc123' })),
    { type: 'publicado', url: 'https://youtube.com/shorts/abc123' });
  assert.deepEqual(parseEventLine(eventLine('error', { message: 'falló', login: true })),
    { type: 'error', message: 'falló', login: true });
  assert.equal(parseEventLine('publicado sin prefijo'), null);
  assert.equal(parseEventLine(''), null);
  assert.equal(parseEventLine('YOUTUBE:no-es-json'), null);
});

// ── youtube-publisher: spawnYouTubeBot ──────────────────────

const fakeChild = () => {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = () => true;
  return child;
};

test('spawnYouTubeBot: evento publicado y close 0 → code 0 con url', async () => {
  let child;
  const spawnImpl = () => { child = fakeChild(); return child; };
  const p = spawnYouTubeBot({ video: 'v.mp4', title: 'T', description: 'D' }, { spawnImpl, log: () => {} });
  child.stdout.emit('data', 'YOUTUBE:{"type":"publicado","url":"https://youtube.com/shorts/abc123"}\n');
  child.emit('close', 0);
  const r = await p;
  assert.equal(r.code, 0);
  assert.equal(r.url, 'https://youtube.com/shorts/abc123');
  assert.equal(r.error, '');
  assert.equal(r.login, false);
});

test('spawnYouTubeBot: close 2 → login:true', async () => {
  let child;
  const spawnImpl = () => { child = fakeChild(); return child; };
  const p = spawnYouTubeBot({ video: 'v.mp4', title: 'T', description: 'D' }, { spawnImpl, log: () => {} });
  child.emit('close', 2);
  const r = await p;
  assert.equal(r.code, 2);
  assert.equal(r.login, true);
});

test('spawnYouTubeBot: evento error + close 1 → error con el mensaje', async () => {
  let child;
  const spawnImpl = () => { child = fakeChild(); return child; };
  const p = spawnYouTubeBot({ video: 'v.mp4', title: 'T', description: 'D' }, { spawnImpl, log: () => {} });
  child.stdout.emit('data', 'YOUTUBE:{"type":"error","message":"sin sesión en YouTube"}\n');
  child.emit('close', 1);
  const r = await p;
  assert.equal(r.code, 1);
  assert.equal(r.error, 'sin sesión en YouTube');
});

// ── youtube-publisher: runYouTubeBot ────────────────────────

test('runYouTubeBot: mode=check devuelve 0 y no llama upload', async () => {
  let uploadCalls = 0;
  const open = async () => ({ page: {}, close: async () => {} });
  const upload = async () => { uploadCalls++; return { url: '' }; };
  const code = await runYouTubeBot({ mode: 'check' }, { open, upload, log: () => {} });
  assert.equal(code, 0);
  assert.equal(uploadCalls, 0);
});

test('runYouTubeBot: open que lanza error con code=2 devuelve 2', async () => {
  const err = new Error('falta iniciar sesión');
  err.code = 2;
  const open = async () => { throw err; };
  const upload = async () => ({ url: '' });
  const code = await runYouTubeBot({ mode: 'check' }, { open, upload, log: () => {} });
  assert.equal(code, 2);
});

test('runYouTubeBot: publish con video inexistente lanza error', async () => {
  const open = async () => { throw new Error('no debería abrir'); };
  const upload = async () => ({ url: '' });
  const video = path.join(os.tmpdir(), `yt-no-existe-${Date.now()}.mp4`);
  await assert.rejects(
    runYouTubeBot({ mode: 'publish', video, title: 'T', description: 'D' }, { open, upload, log: () => {} }),
    /No existe el video/
  );
});

test('runYouTubeBot: publish OK devuelve 0 y llama close', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-shorts-'));
  const video = path.join(dir, 'reel.mp4');
  fs.writeFileSync(video, 'fake');
  try {
    let closes = 0;
    let seen = null;
    const page = { id: 'page' };
    const open = async () => ({ page, close: async () => { closes++; } });
    const upload = async (pg, opts) => { seen = { pg, opts }; return { url: 'https://youtube.com/shorts/abc123' }; };
    const code = await runYouTubeBot(
      { mode: 'publish', video, title: 'Título', description: 'Descripción' },
      { open, upload, log: () => {} }
    );
    assert.equal(code, 0);
    assert.equal(closes, 1);
    assert.equal(seen.pg, page);
    assert.equal(seen.opts.video, path.resolve(video));
    assert.equal(seen.opts.title, 'Título');
    assert.equal(seen.opts.description, 'Descripción');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── cartoon-studio: shortMetadata ───────────────────────────

test('shortMetadata: título "X · Cap. 2" y descripción caption + hashtags con #', () => {
  const m = shortMetadata({
    capitulo: 2,
    story: { titulo: 'X', caption: '¿A quién no le pasó?', hashtags: ['pan', '#local'] }
  });
  assert.equal(m.title, 'X · Cap. 2');
  assert.equal(m.description, '¿A quién no le pasó?\n\n#pan #local');
  // Sin capítulo no agrega el sufijo; sin título usa el genérico.
  assert.equal(shortMetadata({ story: { titulo: 'X', caption: '', hashtags: [] } }).title, 'X');
  assert.equal(shortMetadata({ capitulo: 1, story: {} }).title, 'Nuevo capítulo · Cap. 1');
});

// ── cartoon-studio: dueShorts ───────────────────────────────

test('dueShorts: solo enabled, pendiente, con reel, programado ≤ now y sin reintentarDesde futuro', () => {
  const now = Date.parse('2026-12-21T12:00:00.000Z');
  const past = new Date(now - 60_000).toISOString();
  const future = new Date(now + 60_000).toISOString();
  const justo = new Date(now).toISOString();
  const hist = (id, youtube, archivos = { reel: 'reel.mp4' }) => ({ id, archivos, publicacion: { youtube } });
  const data = {
    clients: {
      c1: {
        enabled: true,
        historias: [
          hist('h-ok', { estado: 'pendiente', programado: past }),
          hist('h-justo', { estado: 'pendiente', programado: justo }),
          hist('h-reintento-pasado', { estado: 'pendiente', programado: past, reintentarDesde: past }),
          hist('h-futuro', { estado: 'pendiente', programado: future }),
          hist('h-reintento-futuro', { estado: 'pendiente', programado: past, reintentarDesde: future }),
          hist('h-publicado', { estado: 'publicado', programado: past }),
          hist('h-sin-reel', { estado: 'pendiente', programado: past }, {}),
          { id: 'h-sin-publicacion', archivos: { reel: 'reel.mp4' } }
        ]
      },
      c2: { enabled: false, historias: [hist('h-apagado', { estado: 'pendiente', programado: past })] }
    }
  };
  assert.deepEqual(dueShorts(data, now), [
    { clientId: 'c1', hid: 'h-ok' },
    { clientId: 'c1', hid: 'h-justo' },
    { clientId: 'c1', hid: 'h-reintento-pasado' }
  ]);
});

// ── cartoon-studio: youtubeTick ─────────────────────────────

function storeEnMemoria(clients) {
  let data = { clients: structuredClone(clients) };
  return {
    read: () => structuredClone(data),
    write: d => { data = structuredClone(d); },
    update: fn => { const d = structuredClone(data); const out = fn(d); data = structuredClone(d); return out; }
  };
}

const montar = ({ clients, publishShort }) => {
  const store = storeEnMemoria(clients);
  const app = { get: () => {}, post: () => {}, put: () => {}, delete: () => {} };
  const studio = mountCartoonStudio(app, { store, clientEntry, log: () => {}, mediaDir: '/tmp/x', publishShort });
  return { store, studio };
};

const historiaYT = (id, ytExtra = {}) => ({
  id,
  capitulo: 2,
  story: { titulo: 'La panadería', caption: '¿A quién no le pasó?', hashtags: ['pan', '#local'] },
  archivos: { reel: 'reel.mp4' },
  publicacion: { youtube: { estado: 'pendiente', programado: new Date(Date.now() - 60_000).toISOString(), ...ytExtra } }
});

const clienteYT = historias => ({ c1: { enabled: true, historias } });
const ytDe = (store, cid, hid) => store.read().clients[cid].historias.find(h => h.id === hid).publicacion.youtube;

test('youtubeTick: OK → publicacion.youtube publicado con url y publicadoEn', async () => {
  const calls = [];
  const publishShort = async job => { calls.push(job); return { code: 0, url: 'https://youtube.com/shorts/abc123' }; };
  const { store, studio } = montar({ clients: clienteYT([historiaYT('h1')]), publishShort });
  await studio.youtubeTick();
  const yt = ytDe(store, 'c1', 'h1');
  assert.equal(yt.estado, 'publicado');
  assert.equal(yt.url, 'https://youtube.com/shorts/abc123');
  assert.equal(typeof yt.publicadoEn, 'string');
  assert.ok(!Number.isNaN(Date.parse(yt.publicadoEn)));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].video, '/tmp/x/c1/h1/reel.mp4');
  assert.equal(calls[0].title, 'La panadería · Cap. 2');
});

test('youtubeTick: {code:1, error:"falló"} → estado error con error', async () => {
  const publishShort = async () => ({ code: 1, error: 'falló' });
  const { store, studio } = montar({ clients: clienteYT([historiaYT('h1')]), publishShort });
  await studio.youtubeTick();
  const yt = ytDe(store, 'c1', 'h1');
  assert.equal(yt.estado, 'error');
  assert.equal(yt.error, 'falló');
});

test('youtubeTick: login → queda pendiente con reintentarDesde futuro y no intenta el segundo', async () => {
  let calls = 0;
  const publishShort = async () => { calls++; return { code: 2, login: true, error: 'sin sesión' }; };
  const { store, studio } = montar({ clients: clienteYT([historiaYT('h1'), historiaYT('h2')]), publishShort });
  await studio.youtubeTick();
  assert.equal(calls, 1);
  const yt1 = ytDe(store, 'c1', 'h1');
  assert.equal(yt1.estado, 'pendiente');
  assert.ok(Date.parse(yt1.reintentarDesde) > Date.now());
  assert.ok(Date.parse(yt1.reintentarDesde) <= Date.now() + 31 * 60_000);
  const yt2 = ytDe(store, 'c1', 'h2');
  assert.equal(yt2.estado, 'pendiente');
  assert.equal(yt2.reintentarDesde, undefined);
});

test('youtubeTick: programado futuro → no llama publishShort', async () => {
  let calls = 0;
  const publishShort = async () => { calls++; return { code: 0, url: 'https://youtube.com/shorts/abc123' }; };
  const futuro = { programado: new Date(Date.now() + 3600_000).toISOString() };
  const { store, studio } = montar({ clients: clienteYT([historiaYT('h1', futuro)]), publishShort });
  await studio.youtubeTick();
  assert.equal(calls, 0);
  assert.equal(ytDe(store, 'c1', 'h1').estado, 'pendiente');
});

test('youtubeTick: al montar, uno en publicando pasa a error', async () => {
  const publishShort = async () => ({ code: 0, url: '' });
  const { store } = montar({ clients: clienteYT([historiaYT('h1', { estado: 'publicando' })]), publishShort });
  const yt = ytDe(store, 'c1', 'h1');
  assert.equal(yt.estado, 'error');
  assert.match(yt.error, /Se cortó mientras subía a YouTube/);
});

test('checksState: espera mientras YouTube dice «Comprobando» y sigue cuando terminó', async () => {
  const { checksState } = await import('../youtube-publisher.mjs');
  assert.equal(checksState('Comprobando 9 % ... Quedan 10 minutos'), 'checking');
  assert.equal(checksState('Checking 40% ... 3 minutes left'), 'checking');
  assert.equal(checksState('Comprobaciones completadas. No se ha encontrado ningún problema.'), 'done');
  assert.equal(checksState('Checks complete. No issues found.'), 'done');
  assert.equal(checksState(''), 'done');
});
