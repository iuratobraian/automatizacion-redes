import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextSlot, planPublications, pieceState, metricsOf, resultsSummary, STORY_TEXT } from '../cartoon-publish.mjs';
import {
  ESTILO_CARTOON, normalizeCharacter, lockCharacter,
  characterIdeasPrompt, characterImagePrompt, seriesIdeasPrompt, storyIdeasPrompt, episodePrompt
} from '../cartoon-series-writer.mjs';
import { studioDefaults, MODOS } from '../cartoon-studio.mjs';

// ── cartoon-publish: nextSlot ───────────────────────────────

test('nextSlot: empieza mañana a la hora pedida (19 por defecto)', () => {
  const desde = new Date(2026, 11, 20, 12, 30, 15); // 20 dic, mediodía local
  const t = nextSlot([], { hora: 19, desde });
  assert.equal(t.getFullYear(), 2026);
  assert.equal(t.getMonth(), 11);
  assert.equal(t.getDate(), 21);
  assert.equal(t.getHours(), 19);
  assert.equal(t.getMinutes(), 0);
  assert.equal(t.getSeconds(), 0);
  // Sin hora explícita usa 19; la hora 0 (medianoche) es válida.
  assert.equal(nextSlot([], { desde }).getHours(), 19);
  const medianoche = nextSlot([], { hora: 0, desde });
  assert.equal(medianoche.getDate(), 21);
  assert.equal(medianoche.getHours(), 0);
});

test('nextSlot: salta los días ocupados completos', () => {
  const desde = new Date(2026, 11, 20, 12, 0, 0);
  // Ocupado el 21 (a otra hora) y el 22 → recién el 23 a las 19.
  const t = nextSlot(['2026-12-21T09:00:00', new Date(2026, 11, 22, 19)], { hora: 19, desde });
  assert.equal(t.getDate(), 23);
  assert.equal(t.getHours(), 19);
  // Entradas vacías/nulas se ignoran.
  const t2 = nextSlot([null, '', undefined, '2026-12-21T19:00:00'], { hora: 19, desde });
  assert.equal(t2.getDate(), 22);
});

// ── cartoon-publish: planPublications ───────────────────────

const historiaParaPlan = (extra = {}) => ({
  capitulo: 2,
  story: { titulo: 'La panadería', caption: '¿A quién no le pasó?', hashtags: ['pan', '#local'] },
  archivos: { feed: ['feed-1.jpg', 'feed-2.jpg'] },
  ...extra
});
const diffMin = (iso, desde) => (new Date(iso).getTime() - desde.getTime()) / 60_000;

test('planPublications: reel a T, historia a T+20 y feed a T+180', () => {
  const cuando = new Date(2026, 11, 21, 19, 0, 0);
  const posts = planPublications('/media/h1', historiaParaPlan(), { cuando, redes: { tiktok: true } });
  assert.deepEqual(Object.keys(posts), ['reel', 'historia', 'feed']);

  assert.equal(posts.reel.type, 'reel');
  assert.equal(posts.reel.title, '🎬 La panadería · Cap. 2');
  assert.equal(posts.reel.caption, '¿A quién no le pasó?\n\n#pan #local');
  assert.equal(posts.reel.mediaUrl, '/media/h1/reel.mp4');
  assert.equal(posts.reel.autoPublish, true);
  assert.equal(diffMin(posts.reel.scheduledAt, cuando), 0);

  assert.equal(posts.historia.type, 'story');
  assert.equal(posts.historia.mediaUrl, '/media/h1/clip-01.mp4');
  assert.equal(posts.historia.storyText, STORY_TEXT);
  assert.equal(diffMin(posts.historia.scheduledAt, cuando), 20);

  assert.equal(posts.feed.type, 'feed');
  assert.deepEqual(posts.feed.mediaUrls, ['/media/h1/feed-1.jpg', '/media/h1/feed-2.jpg']);
  assert.equal(diffMin(posts.feed.scheduledAt, cuando), 180);
  assert.match(posts.feed.caption, /La panadería: ¿cómo termina\?/);
  assert.match(posts.feed.caption, /#pan #local/);
});

test('planPublications: alsoTikTok sigue a redes.tiktok', () => {
  const cuando = new Date(2026, 11, 21, 19, 0, 0);
  const h = historiaParaPlan({ archivos: { feed: [] } });
  assert.equal(planPublications('/b', h, { cuando, redes: { tiktok: false } }).reel.alsoTikTok, false);
  assert.equal(planPublications('/b', h, { cuando, redes: { tiktok: true } }).reel.alsoTikTok, true);
  // Sin redes o sin la clave tiktok: también va a TikTok.
  assert.equal(planPublications('/b', h, { cuando }).reel.alsoTikTok, true);
  assert.equal(planPublications('/b', h, { cuando, redes: {} }).reel.alsoTikTok, true);
});

test('planPublications: sin feed si hay menos de 2 cuadros', () => {
  const cuando = new Date(2026, 11, 21, 19, 0, 0);
  for (const archivos of [{ feed: ['solo.jpg'] }, { feed: [] }, {}, undefined]) {
    const posts = planPublications('/b', historiaParaPlan({ archivos }), { cuando });
    assert.equal('feed' in posts, false);
    assert.equal(posts.reel.type, 'reel');
    assert.equal(posts.historia.type, 'story');
  }
  // Justo 2 alcanza.
  const con2 = planPublications('/b', historiaParaPlan({ archivos: { feed: ['a.jpg', 'b.jpg'] } }), { cuando });
  assert.equal(con2.feed.type, 'feed');
});

// ── cartoon-publish: pieceState / metricsOf ─────────────────

test('pieceState: publicado, con tiktok y métricas', () => {
  const p = pieceState({
    status: 'published', scheduledAt: '2026-12-21T19:00:00.000Z', publishedAt: '2026-12-21T19:05:00.000Z',
    igPostUrl: 'https://instagram.com/p/abc', tiktok: { state: 'published', postUrl: 'https://tiktok.com/@x/video/1' },
    metrics: { views: 1200, likes: 90, comments: 7, collectedAt: '2026-12-23T00:00:00.000Z' }
  });
  assert.equal(p.estado, 'publicado');
  assert.equal(p.programado, '2026-12-21T19:00:00.000Z');
  assert.equal(p.publicadoEn, '2026-12-21T19:05:00.000Z');
  assert.equal(p.url, 'https://instagram.com/p/abc');
  assert.equal(p.error, '');
  assert.deepEqual(p.tiktok, { estado: 'published', url: 'https://tiktok.com/@x/video/1' });
  assert.equal(p.metricas.views, 1200);
  // `publishState: 'published'` también cuenta como publicado.
  assert.equal(pieceState({ publishState: 'published' }).estado, 'publicado');
});

test('pieceState: error, programado, publicando y sin-post', () => {
  const largo = 'x'.repeat(250);
  const err = pieceState({ status: 'failed', publishState: 'error', lastPublishError: `falló: ${largo}` });
  assert.equal(err.estado, 'error');
  assert.equal(err.error.length, 200);
  assert.equal(pieceState({ publishState: 'error' }).estado, 'error');
  assert.equal(pieceState({ scheduledAt: '2026-12-25T19:00:00' }).estado, 'programado');
  assert.equal(pieceState({ publishState: 'publishing' }).estado, 'publicando');
  assert.deepEqual(pieceState(null), { estado: 'sin-post' });
  assert.deepEqual(pieceState(undefined), { estado: 'sin-post' });
});

test('pieceState: tiktok ausente o parcial', () => {
  assert.equal(pieceState({}).tiktok, null);
  assert.deepEqual(pieceState({ tiktok: {} }).tiktok, { estado: 'pending', url: '' });
  assert.deepEqual(pieceState({ tiktok: { url: 'https://tiktok.com/v/2' } }).tiktok,
    { estado: 'pending', url: 'https://tiktok.com/v/2' });
});

test('metricsOf: prioriza post.metrics sobre los campos planos', () => {
  const m = metricsOf({
    views: 9999, likes: 1, comments: 1, reach: 500, shares: 3, metricsUpdatedAt: 'plano',
    metrics: { views: 10, likes: 2, comments: 3, collectedAt: 'de-metrics' }
  });
  assert.deepEqual(m, { views: 10, likes: 2, comments: 3, reach: 500, shares: 3, at: 'de-metrics' });
  // Si a metrics le falta un campo, cae al plano; `at` cae a metricsUpdatedAt.
  assert.deepEqual(metricsOf({ views: 9, metrics: { likes: 5 }, metricsUpdatedAt: 'plano' }),
    { views: 9, likes: 5, comments: null, reach: null, shares: null, at: 'plano' });
});

test('metricsOf: usa plays/campos planos y devuelve null sin datos', () => {
  assert.deepEqual(metricsOf({ plays: 7, likes: 2, comments: 1, reach: '100' }),
    { views: 7, likes: 2, comments: 1, reach: 100, shares: null, at: null });
  assert.equal(metricsOf({ views: 0 }).views, 0);
  assert.equal(metricsOf(null), null);
  assert.equal(metricsOf(undefined), null);
  assert.equal(metricsOf({}), null);
});

// ── cartoon-publish: resultsSummary ─────────────────────────

const conReel = (id, titulo, reel) => ({ id, story: { titulo }, publicacion: { reel } });

test('resultsSummary: promedio, mejor capítulo y publicados', () => {
  const hs = [
    conReel('h1', 'Uno', { estado: 'publicado', publicadoEn: '2026-12-21T19:00:00', metricas: { views: 100 } }),
    conReel('h2', 'Dos', { estado: 'publicado', publicadoEn: '2026-12-22T19:00:00', metricas: { views: 300 } }),
    conReel('h3', 'Tres', { estado: 'publicado', publicadoEn: '2026-12-22T19:00:00', metricas: { views: 200 } }),
    conReel('h4', 'Cuatro', { estado: 'publicado', publicadoEn: '2026-12-23T19:00:00', metricas: null }),
    conReel('h5', 'Cinco', { estado: 'programado', programado: '2026-12-24T19:00:00', metricas: { views: 9999 } })
  ];
  const s = resultsSummary(hs);
  assert.equal(s.publicados, 4);
  assert.equal(s.conVistas, 3);
  assert.equal(s.promedioVistas, 200);
  assert.deepEqual(s.mejor, { id: 'h2', titulo: 'Dos', views: 300 });
  // El mejor día es el del 22 (promedio 250) contra el 21 (100): mismo cálculo de locale.
  assert.equal(s.mejorDia, new Date('2026-12-22T19:00:00').toLocaleDateString('es-AR', { weekday: 'long' }));
});

test('resultsSummary: sin publicados o sin vistas', () => {
  assert.deepEqual(resultsSummary([]),
    { publicados: 0, conVistas: 0, promedioVistas: null, mejor: null, mejorDia: '' });
  const s = resultsSummary([conReel('h1', 'Uno', { estado: 'publicado', publicadoEn: '2026-12-21T19:00:00', metricas: null })]);
  assert.deepEqual(s, { publicados: 1, conVistas: 0, promedioVistas: null, mejor: null, mejorDia: '' });
});

// ── cartoon-series-writer ───────────────────────────────────

test('normalizeCharacter: limpia, recorta y descarta campos extra', () => {
  const p = normalizeCharacter({
    nombre: `  ${'A'.repeat(50)}  `, descripcion: 'd'.repeat(501), personalidad: 'p'.repeat(301),
    edad: 'e'.repeat(30), porQue: 'q'.repeat(201), extra: 'no va'
  });
  assert.deepEqual(Object.keys(p), ['nombre', 'descripcion', 'personalidad', 'edad', 'porQue']);
  assert.equal(p.nombre.length, 40);
  assert.equal(p.descripcion.length, 500);
  assert.equal(p.personalidad.length, 300);
  assert.equal(p.edad.length, 20);
  assert.equal(p.porQue.length, 200);
  // Sin los opcionales quedan en ''.
  assert.deepEqual(normalizeCharacter({ nombre: 'Ana', descripcion: 'una panadera' }),
    { nombre: 'Ana', descripcion: 'una panadera', personalidad: '', edad: '', porQue: '' });
});

test('normalizeCharacter: exige nombre y descripción', () => {
  for (const malo of [null, undefined, 'Ana', {}, { nombre: 'Ana' }, { descripcion: 'x' }, { nombre: '  ', descripcion: 'x' }]) {
    assert.throws(() => normalizeCharacter(malo), /nombre y descripción/);
  }
});

test('lockCharacter: protagonista fijo y como mucho 1 secundario', () => {
  const personaje = { nombre: 'Ana', descripcion: 'panadera de 30, delantal verde' };
  const secundario = { nombre: 'Bruno', descripcion: 'cliente apurado', imagenes: ['b.jpg'] };
  const story = {
    titulo: 'T', escenas: [{ accion: 'corre' }],
    personajes: [{ nombre: 'ANA', descripcion: 'otra descripción', imagenes: ['vieja.jpg'] }, secundario, { nombre: 'Ceci', descripcion: 'vecina' }]
  };
  const out = lockCharacter(story, personaje);
  assert.equal(out.titulo, 'T');
  assert.equal(out.estilo, ESTILO_CARTOON);
  assert.equal(out.personajes.length, 2);
  assert.deepEqual(out.personajes[0], { nombre: 'Ana', descripcion: 'panadera de 30, delantal verde', imagenes: [] });
  assert.deepEqual(out.personajes[1], secundario);
  // Sin secundarios: solo el protagonista.
  assert.deepEqual(lockCharacter({ personajes: [{ nombre: 'ana', descripcion: 'x' }] }, personaje).personajes,
    [{ nombre: 'Ana', descripcion: 'panadera de 30, delantal verde', imagenes: [] }]);
});

test('characterIdeasPrompt: pide personas, con nicho, cantidad y notas', () => {
  const t = characterIdeasPrompt({ nicho: 'panadería', notas: 'con humor', cantidad: 4 });
  assert.match(t, /negocio de panadería/);
  assert.match(t, /Proponé 4 protagonistas/);
  assert.match(t, /Pedido del cliente: con humor/);
  assert.match(t, /personajes son SIEMPRE personas/);
  assert.match(t, /nada de animales que hablan/);
  const def = characterIdeasPrompt({});
  assert.match(def, /negocio de servicios/);
  assert.match(def, /Proponé 3 protagonistas/);
  assert.doesNotMatch(def, /Pedido del cliente/);
});

test('characterImagePrompt y seriesIdeasPrompt: personas y protagonista fijo', () => {
  const img = characterImagePrompt({ nombre: 'Ana', descripcion: 'panadera con delantal verde' });
  assert.match(img, /^Ana\. panadera con delantal verde\./);
  assert.match(img, /personajes humanos caricaturescos/);
  assert.match(img, /Cuerpo entero, de frente/);
  assert.match(img, /sin texto/);

  const s = seriesIdeasPrompt({ personaje: { nombre: 'Ana', descripcion: 'panadera', personalidad: 'apurada' }, nicho: 'panadería', cantidad: 2 });
  assert.match(s, /Protagonista fijo: Ana — panadera\. Personalidad: apurada\./);
  assert.match(s, /Proponé 2 ideas de serie/);
  assert.match(s, /personajes son SIEMPRE personas/);
  // Sin personalidad usa el tono por defecto.
  assert.match(seriesIdeasPrompt({ personaje: { nombre: 'Ana', descripcion: 'panadera' } }), /Personalidad: simpático\./);
});

test('storyIdeasPrompt: serie, anteriores y cantidad', () => {
  const t = storyIdeasPrompt({
    personaje: { nombre: 'Ana', personalidad: 'apurada' },
    serie: { titulo: 'Mañanas', premisa: 'cada mañana un problema nuevo' },
    anteriores: [{ titulo: 'El horno roto' }, { titulo: 'La cola larga' }], cantidad: 6, nicho: 'panadería'
  });
  assert.match(t, /Protagonista: Ana — apurada\./);
  assert.match(t, /Serie: "Mañanas"\. cada mañana un problema nuevo/);
  assert.match(t, /Ya se contaron: "El horno roto", "La cola larga"\. No repitas\./);
  assert.match(t, /Proponé 6 ideas de capítulo/);
  const def = storyIdeasPrompt({ personaje: { nombre: 'Ana' } });
  assert.match(def, /Proponé 5 ideas de capítulo/);
  assert.doesNotMatch(def, /Ya se contaron/);
});

test('storyIdeasPrompt debería mencionar que los personajes son personas', () => {
  const t = storyIdeasPrompt({ personaje: { nombre: 'Ana', personalidad: 'apurada' } });
  assert.match(t, /personajes son SIEMPRE personas/);
});

test('episodePrompt: protagonista fijo, escenas fijas y capítulos anteriores', () => {
  const t = episodePrompt({
    personaje: { nombre: 'Ana', descripcion: 'panadera', personalidad: 'apurada' },
    serie: { titulo: 'Mañanas', premisa: 'problemas de cada día' }, capitulo: 3,
    anteriores: [1, 2, 3, 4, 5].map(n => ({ capitulo: n, titulo: `T${n}`, resumen: `r${n}` })),
    escenas: 2, duracion: 10, gancho: 'GANCHO_X'
  });
  assert.match(t, /Protagonista FIJO \(siempre igual\): Ana — panadera\./);
  assert.match(t, /Serie: "Mañanas"\. problemas de cada día\nEste es el capítulo 3\./);
  assert.match(t, /personajes son SIEMPRE personas/);
  assert.match(t, /como máximo 1 personaje secundario/);
  assert.match(t, /Exactamente 2 escenas de 10 segundos \(total 20 s\)/);
  assert.match(t, /Escena 1: gancho en los primeros 2 segundos \(GANCHO_X\)/);
  assert.match(t, /máx 20 palabras por escena/);
  // Recuerda solo los últimos 4 capítulos.
  assert.match(t, /Cap\. 2: T2 — r2/);
  assert.match(t, /Cap\. 5: T5 — r5/);
  assert.doesNotMatch(t, /Cap\. 1:/);
  // Por defecto: 3 escenas de 10 s.
  assert.match(episodePrompt({ personaje: { nombre: 'Ana', descripcion: 'panadera' }, gancho: 'G' }),
    /Exactamente 3 escenas de 10 segundos/);
});

// ── cartoon-studio: studioDefaults ──────────────────────────

test('studioDefaults: todo arrancando en manual con valores por defecto', () => {
  assert.deepEqual(MODOS, ['manual', 'auto']);
  const c = {};
  const out = studioDefaults(c);
  assert.equal(out, c); // ajusta y devuelve el mismo objeto
  assert.equal(c.modo, 'manual');
  assert.equal(c.porSemana, 2);
  assert.equal(c.hora, 19);
  assert.equal(c.clips, 3);
  assert.deepEqual(c.redes, { instagram: true, tiktok: true, youtube: true });
  assert.deepEqual(c.series, []);
  assert.equal(c.proyecto, '');
});

test('studioDefaults: modo, porSemana entre 1 y 14', () => {
  assert.equal(studioDefaults({ modo: 'auto' }).modo, 'auto');
  assert.equal(studioDefaults({ modo: 'manual' }).modo, 'manual');
  assert.equal(studioDefaults({ modo: 'turbo' }).modo, 'manual');
  assert.equal(studioDefaults({ porSemana: 1 }).porSemana, 1);
  assert.equal(studioDefaults({ porSemana: 14 }).porSemana, 14);
  assert.equal(studioDefaults({ porSemana: 99 }).porSemana, 14);
  assert.equal(studioDefaults({ porSemana: -3 }).porSemana, 1);
  assert.equal(studioDefaults({ porSemana: 2.6 }).porSemana, 3);
  assert.equal(studioDefaults({ porSemana: 0 }).porSemana, 2);
  assert.equal(studioDefaults({ porSemana: '5' }).porSemana, 5);
});

test('studioDefaults: hora entre 0 y 23 y clips 2 o 3', () => {
  assert.equal(studioDefaults({ hora: undefined }).hora, 19);
  assert.equal(studioDefaults({ hora: null }).hora, 19);
  assert.equal(studioDefaults({ hora: 0 }).hora, 0);
  assert.equal(studioDefaults({ hora: 23 }).hora, 23);
  assert.equal(studioDefaults({ hora: 24 }).hora, 23);
  assert.equal(studioDefaults({ hora: -1 }).hora, 0);
  assert.equal(studioDefaults({ hora: 19.6 }).hora, 20);
  assert.equal(studioDefaults({ hora: '8' }).hora, 8);

  assert.equal(studioDefaults({ clips: 2 }).clips, 2);
  assert.equal(studioDefaults({ clips: 3 }).clips, 3);
  assert.equal(studioDefaults({ clips: '2' }).clips, 2);
  assert.equal(studioDefaults({ clips: 1 }).clips, 3);
  assert.equal(studioDefaults({ clips: 4 }).clips, 3);
  assert.equal(studioDefaults({ clips: undefined }).clips, 3);
});

test('studioDefaults: hora no numérica debería volver a 19', () => {
  assert.equal(studioDefaults({ hora: 'no-numero' }).hora, 19);
  assert.equal(studioDefaults({ hora: NaN }).hora, 19);
});

test('studioDefaults: redes encendidas por defecto y respeta tiktok=false', () => {
  assert.deepEqual(studioDefaults({ redes: { tiktok: false } }).redes,
    { instagram: true, tiktok: false, youtube: true });
  assert.deepEqual(studioDefaults({ redes: { instagram: false, tiktok: false, youtube: false } }).redes,
    { instagram: false, tiktok: false, youtube: false });
  assert.deepEqual(studioDefaults({ redes: { instagram: false } }).redes,
    { instagram: false, tiktok: true, youtube: true });
});

test('studioDefaults: series, personaje y proyecto', () => {
  const serie = { id: 's1', titulo: 'Mañanas' };
  assert.deepEqual(studioDefaults({ series: [serie] }).series, [serie]);
  assert.deepEqual(studioDefaults({ series: 'no' }).series, []);

  const personaje = { nombre: 'Ana' };
  assert.equal(studioDefaults({ personaje }).personaje, personaje);
  assert.equal(studioDefaults({ personaje: 'Ana' }).personaje, null);
  assert.equal(studioDefaults({ personaje: 42 }).personaje, null);
  assert.equal(studioDefaults({ personaje: null }).personaje, null);

  const valido = 'https://flow.google.com/project/abc-123_X';
  assert.equal(studioDefaults({ proyecto: valido }).proyecto, valido);
  assert.equal(studioDefaults({ proyecto: 'https://evil.com/project/x' }).proyecto, '');
  assert.equal(studioDefaults({ proyecto: 'http://flow.google.com/project/x' }).proyecto, '');
});
