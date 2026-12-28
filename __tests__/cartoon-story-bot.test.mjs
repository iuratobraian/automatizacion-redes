// cartoon-story-bot: funciones puras y generateClip con fetch falso (sin red, sin ffmpeg, sin gastar API).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PRICE_PER_SECOND,
  buildVideoRequest,
  estimateCost,
  extractVideo,
  fileIdFromUri,
  generateClip,
  looksLikeMp4,
  parseArgs,
  normalizeStory,
  scenePrompt,
  slugify
} from '../cartoon-story-bot.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cartoon-story-bot-'));
test.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const tmpPng = (name, content) => {
  const file = path.join(tmpDir, name);
  fs.writeFileSync(file, content);
  return file;
};
const escena = (extra = {}) => ({
  accion: 'Un zorro mira la luna',
  narracion: 'Había una vez un zorro.',
  duracion: 8,
  ...extra
});
const historia = (extra = {}) => normalizeStory({
  titulo: 'Historia de prueba',
  estilo: 'estilo de prueba único',
  idioma: 'español latino neutro',
  formato: '9:16',
  resolucion: '720p',
  personajes: [{ nombre: 'Tito', descripcion: 'zorrito naranja con bufanda roja', imagenes: [] }],
  escenas: [escena()],
  ...extra
});

// ── normalizeStory ─────────────────────────────────────────────
test('normalizeStory: sin escenas tira error', () => {
  assert.throws(() => normalizeStory({}), /no tiene "escenas"/);
  assert.throws(() => normalizeStory({ escenas: [] }), /no tiene "escenas"/);
  assert.throws(() => normalizeStory(null), /no tiene "escenas"/);
});

test('normalizeStory: más de 12 escenas tira error', () => {
  const escenas = Array.from({ length: 13 }, () => escena());
  assert.throws(() => historia({ escenas }), /Máximo 12 escenas/);
});

test('normalizeStory: escena sin "accion" tira error', () => {
  assert.throws(() => historia({ escenas: [escena({ accion: '   ' })] }), /escena 1 no tiene "accion"/);
  assert.throws(() => historia({ escenas: [escena(), { narracion: 'sin acción' }] }), /escena 2 no tiene "accion"/);
});

test('normalizeStory: la duración se limita a 3..15', () => {
  const s = historia({ escenas: [escena({ duracion: 1 }), escena({ duracion: 2 }), escena({ duracion: 99 }), escena({ duracion: 15 })] });
  assert.deepEqual(s.escenas.map(e => e.duracion), [3, 3, 15, 15]);
});

test('normalizeStory: resolución inválida pasa a 720p y formato distinto de 16:9 queda 9:16', () => {
  assert.equal(historia({ resolucion: '8k' }).resolucion, '720p');
  assert.equal(historia({ resolucion: undefined }).resolucion, '720p');
  assert.equal(historia({ resolucion: '1080p' }).resolucion, '1080p');
  assert.equal(historia({ formato: '4:3' }).formato, '9:16');
  assert.equal(historia({ formato: undefined }).formato, '9:16');
  assert.equal(historia({ formato: '16:9' }).formato, '16:9');
});

test('normalizeStory: el ejemplo del zorrito no tira error', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(here, '..', 'cartoon-stories', 'el-zorrito-que-guardaba-la-luna.json'), 'utf8'));
  const s = normalizeStory(raw);
  assert.equal(s.escenas.length, raw.escenas.length);
  assert.ok(s.escenas.every(e => e.accion && e.duracion >= 3 && e.duracion <= 15));
});

// ── estimateCost ───────────────────────────────────────────────
test('estimateCost: suma los segundos y multiplica por PRICE_PER_SECOND', () => {
  const s = historia({ resolucion: '720p', escenas: [escena({ duracion: 7 }), escena({ duracion: 8 }), escena({ duracion: 9 })] });
  assert.deepEqual(estimateCost(s), { seconds: 24, usd: Math.round(24 * PRICE_PER_SECOND['720p'] * 100) / 100 });
  assert.equal(estimateCost(s).usd, 1.68);
  const barato = historia({ resolucion: '360p', escenas: [escena({ duracion: 10 })] });
  assert.deepEqual(estimateCost(barato), { seconds: 10, usd: 0.23 });
});

// ── scenePrompt ────────────────────────────────────────────────
test('scenePrompt: incluye estilo, personajes y narración entre comillas; el cuadro anterior solo con hasPrevFrame', () => {
  const s = historia({ escenas: [escena({ narracion: 'El zorro guardó la luna.' })] });
  const sinPrev = scenePrompt(s, 0);
  assert.match(sinPrev, /estilo de prueba único/);
  assert.match(sinPrev, /Tito: zorrito naranja con bufanda roja/);
  assert.ok(sinPrev.includes('"El zorro guardó la luna."'));
  assert.ok(!sinPrev.includes('cuadro final de la escena anterior'));

  const conPrev = scenePrompt(s, 0, { hasPrevFrame: true });
  assert.ok(conPrev.includes('cuadro final de la escena anterior'));
  assert.ok(conPrev.includes('arrancá desde ahí'));
});

// ── buildVideoRequest ──────────────────────────────────────────
test('buildVideoRequest: sin imágenes el input es string y response_format lleva duration/aspect_ratio/resolution', () => {
  const s = historia({ formato: '16:9', resolucion: '1080p', escenas: [escena({ duracion: 7 })] });
  const req = buildVideoRequest(s, 0);
  assert.equal(typeof req.input, 'string');
  assert.ok(req.input.includes('Un zorro mira la luna'));
  assert.deepEqual(req.response_format, { type: 'video', aspect_ratio: '16:9', resolution: '1080p', duration: '7s' });
});

test('buildVideoRequest: con refFiles + prevFrame el input es lista, imágenes primero y texto al final, máx. 6 imágenes', () => {
  const refs = Array.from({ length: 8 }, (_, i) => tmpPng(`ref-${i}.png`, `png-ref-${i}`));
  const prev = tmpPng('prev.png', 'png-prev');
  const s = historia({
    personajes: [{ nombre: 'Tito', descripcion: 'zorrito naranja con bufanda roja', imagenes: [refs[0]] }],
    escenas: [escena({ duracion: 5 })]
  });
  const req = buildVideoRequest(s, 0, { refFiles: refs, prevFrame: prev });
  assert.ok(Array.isArray(req.input));
  const imagenes = req.input.filter(x => x.type === 'image');
  assert.equal(imagenes.length, 6);
  assert.equal(req.input.length, 7);
  assert.ok(req.input.slice(0, 6).every(x => x.type === 'image'));
  assert.equal(req.input[req.input.length - 1].type, 'text');
  assert.equal(imagenes[0].data, Buffer.from('png-ref-0').toString('base64'));
  assert.equal(imagenes[0].mime_type, 'image/png');
  assert.equal(imagenes[4].data, Buffer.from('png-ref-4').toString('base64'));
  assert.equal(imagenes[5].data, Buffer.from('png-prev').toString('base64'));
  assert.ok(req.input[req.input.length - 1].text.includes('cuadro final de la escena anterior'));
  assert.deepEqual(req.response_format, { type: 'video', aspect_ratio: '9:16', resolution: '720p', duration: '5s' });
});

// ── extractVideo ───────────────────────────────────────────────
test('extractVideo: data en steps[].content[], uri en steps, output_video y null si no hay video', () => {
  assert.deepEqual(
    extractVideo({ steps: [{ content: [{ type: 'text', text: 'hola' }, { type: 'video', data: 'QUJD' }] }] }),
    { data: 'QUJD' }
  );
  assert.deepEqual(
    extractVideo({ steps: [{ type: 'video', uri: 'https://ejemplo.test/video.mp4' }] }),
    { uri: 'https://ejemplo.test/video.mp4' }
  );
  assert.deepEqual(extractVideo({ output_video: { data: 'REVG' } }), { data: 'REVG' });
  assert.deepEqual(extractVideo({ output_video: { uri: 'https://ejemplo.test/final.mp4' } }), { uri: 'https://ejemplo.test/final.mp4' });
  assert.equal(extractVideo({}), null);
  assert.equal(extractVideo({ steps: [{ content: [{ type: 'text', text: 'sin video' }] }] }), null);
  assert.equal(extractVideo(null), null);
});

// ── generateClip (fetch falso) ─────────────────────────────────
const respuestaFake = (json, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: status === 200 ? 'OK' : 'Bad Request',
  text: async () => JSON.stringify(json)
});
// MP4 falso: tamaño 0x18 + 'ftyp' + etiqueta, relleno hasta pasar 1 KB.
const fakeMp4 = tag => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.from(tag), Buffer.alloc(1100)]);
const jsonVideo = tag => ({ steps: [{ content: [{ type: 'video', data: fakeMp4(tag).toString('base64') }] }] });

test('generateClip: respuesta directa con data devuelve el Buffer correcto', async () => {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, opts });
    return respuestaFake(jsonVideo('video-directo'));
  };
  const buf = await generateClip({ model: 'test', input: 'hola' }, { apiKey: 'clave-falsa', fetchImpl, pollMs: 1 });
  assert.ok(Buffer.isBuffer(buf));
  assert.ok(buf.equals(fakeMp4('video-directo')));
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/interactions'));
});

test('generateClip: si viene in_progress, consulta por GET hasta tener el video (pollMs: 1)', async () => {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, opts });
    return calls.length === 1
      ? respuestaFake({ id: 'clip-123', status: 'in_progress' })
      : respuestaFake(jsonVideo('video-tras-poll'));
  };
  const buf = await generateClip({ model: 'test', input: 'hola' }, { apiKey: 'clave-falsa', fetchImpl, pollMs: 1 });
  assert.ok(buf.equals(fakeMp4('video-tras-poll')));
  assert.equal(calls.length, 2);
  assert.equal(calls[1].opts.method, 'GET');
  assert.ok(calls[1].url.endsWith('/interactions/clip-123'));
});

test('generateClip: un 400 rechaza con err.status', async () => {
  const fetchImpl = async () => respuestaFake({ error: { message: 'petición inválida' } }, 400);
  await assert.rejects(
    generateClip({ model: 'test', input: 'hola' }, { apiKey: 'clave-falsa', fetchImpl, pollMs: 1 }),
    err => {
      assert.equal(err.status, 400);
      assert.match(err.message, /400/);
      assert.match(err.message, /petición inválida/);
      return true;
    }
  );
});

// ── slugify ────────────────────────────────────────────────────
test('slugify: saca acentos y normaliza a guiones', () => {
  assert.equal(slugify('El Águila Ñandú corrió'), 'el-aguila-nandu-corrio');
  assert.equal(slugify('¡Qué día tan lindo!'), 'que-dia-tan-lindo');
  assert.equal(slugify(''), 'historia');
});

test('generateClip: si Google devuelve algo que no es MP4, falla en vez de guardar un clip roto', async () => {
  const fetchImpl = async () => respuestaFake({ steps: [{ content: [{ type: 'video', data: Buffer.from('no-es-video').toString('base64') }] }] });
  await assert.rejects(generateClip({ model: 'test', input: 'hola' }, { apiKey: 'x', fetchImpl, pollMs: 1 }), /MP4/);
});

test('generateClip: un estado intermedio desconocido también se sigue consultando', async () => {
  let n = 0;
  const fetchImpl = async () => (++n === 1 ? respuestaFake({ id: 'a', status: 'processing' }) : respuestaFake(jsonVideo('ok')));
  const buf = await generateClip({ model: 'test', input: 'hola' }, { apiKey: 'x', fetchImpl, pollMs: 1 });
  assert.ok(looksLikeMp4(buf));
  assert.equal(n, 2);
});

test('parseArgs: acepta --clave=valor, --clave valor y --confirmar sin valor', () => {
  assert.deepEqual(parseArgs(['--historia', 'a.json', '--confirmar', '--rehacer=3']), { historia: 'a.json', confirmar: true, rehacer: '3' });
  assert.deepEqual(parseArgs(['--confirmar', 'x.json']), { confirmar: true });
});

test('fileIdFromUri: saca el id aunque la uri termine en :download o tenga query', () => {
  assert.equal(fileIdFromUri('https://generativelanguage.googleapis.com/v1beta/files/abc123:download?alt=media'), 'abc123');
  assert.equal(fileIdFromUri('files/xyz'), 'xyz');
});
