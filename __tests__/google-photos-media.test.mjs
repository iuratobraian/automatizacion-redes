import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseGooglePhotosAlbum, parseGooglePhotosAlbumTitle, googlePhotosAlbumFolderId,
  googlePhotosMediaUrl, repairGooglePhotosItems,
  publishableGooglePhotosUrl, isGooglePhotosVideoUrl
} from '../karen-agency-vercel/api/_shared/google-photos-media.mjs';

const PHOTO = 'https://lh3.googleusercontent.com/pw/AP1photo_AAA';
const LIVE = 'https://lh3.googleusercontent.com/pw/AP1live_BBB';
const VIDEO = 'https://lh3.googleusercontent.com/pw/AP1video_CCC';
// Recorte con la forma real del álbum compartido (barras escapadas como las manda Google)
const html = `data:[["AF1QipPhoto",["${PHOTO}",3024,4032,null,[null,null,14],[1]],1,"x",-1,1,{"15":1}],`
  + `["AF1QipLive",["${LIVE}",3024,4032,null,[null,null,14],[1],null,[[null,null,1]]],1,"x",-1,1,{"15":1,"146008172":[null,1894]}],`
  + `["AF1QipVideo",["${VIDEO}",1080,1920,null,[null,null,1],[1]],1,"x",-1,1,{"15":1,"76647426":[4885,null,1080,1920,null,4]}]]`
    .replaceAll('/', '\\/');

test('el álbum distingue videos de fotos y Live Photos', () => {
  assert.deepEqual(parseGooglePhotosAlbum(html), [
    { base: PHOTO, type: 'image' },
    { base: LIVE, type: 'image' },
    { base: VIDEO, type: 'video' }
  ]);
  assert.deepEqual(parseGooglePhotosAlbum('<html>sin datos</html>'), []);
});

test('enlaces: video original y foto grande sin superposiciones', () => {
  assert.equal(googlePhotosMediaUrl(`${VIDEO}=w1600`, 'video'), `${VIDEO}=dv`);
  assert.equal(googlePhotosMediaUrl(`${PHOTO}=w1600`, 'image'), `${PHOTO}=s2560-no`);
  assert.equal(isGooglePhotosVideoUrl(`${VIDEO}=dv`), true);
  assert.equal(isGooglePhotosVideoUrl(`${PHOTO}=s2560-no`), false);
});

test('arregla materiales y publicaciones pendientes, no las ya publicadas', () => {
  const client = {
    uploads: [{ url: `${VIDEO}=w1600`, type: 'image', filename: 'gphotos_v.jpg' }, { url: `${PHOTO}=w1600`, type: 'image' }],
    posts: [
      { status: 'scheduled', mediaUrl: `${PHOTO}=w1600`, mediaUrls: [`${PHOTO}=w1600`, `${VIDEO}=w1600`] },
      { status: 'published', mediaUrl: `${VIDEO}=w1600`, mediaUrls: [`${VIDEO}=w1600`] }
    ]
  };
  const changed = repairGooglePhotosItems(client, parseGooglePhotosAlbum(html));
  assert.ok(changed > 0);
  assert.deepEqual(client.uploads[0], { url: `${VIDEO}=dv`, type: 'video', filename: 'gphotos_v.mp4' });
  assert.equal(client.uploads[1].url, `${PHOTO}=s2560-no`);
  assert.deepEqual(client.posts[0].mediaUrls, [`${PHOTO}=s2560-no`, `${VIDEO}=dv`]);
  assert.equal(client.posts[0].mediaUrl, `${PHOTO}=s2560-no`);
  assert.equal(client.posts[1].mediaUrl, `${VIDEO}=w1600`);
  assert.equal(repairGooglePhotosItems(client, parseGooglePhotosAlbum(html)), 0);
});

test('al publicar: el video pasa por Cloudinary y la foto va grande', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, file: opts.body.get('file') });
    return { json: async () => ({ secure_url: 'https://res.cloudinary.com/x/video/upload/v1/clip.mov' }) };
  };
  assert.equal(await publishableGooglePhotosUrl(`${VIDEO}=dv`, { fetchImpl }), 'https://res.cloudinary.com/x/video/upload/v1/clip.mov');
  assert.equal(calls[0].url, 'https://api.cloudinary.com/v1_1/dpm4bnral/video/upload');
  assert.equal(calls[0].file, `${VIDEO}=dv`);
  assert.equal(await publishableGooglePhotosUrl(`${PHOTO}=w1600`, { fetchImpl }), `${PHOTO}=s2560-no`);
  assert.equal(await publishableGooglePhotosUrl('https://res.cloudinary.com/x/image/upload/a.jpg', { fetchImpl }), 'https://res.cloudinary.com/x/image/upload/a.jpg');
  assert.equal(calls.length, 1);
});

test('readGooglePhotosAlbum lista el álbum sin salir de Google Fotos', async () => {
  const { readGooglePhotosAlbum, isGooglePhotosAlbumLink } = await import('../karen-agency-vercel/api/_shared/google-photos-media.mjs');
  assert.equal(isGooglePhotosAlbumLink('https://photos.app.goo.gl/abc'), true);
  assert.equal(isGooglePhotosAlbumLink('http://photos.app.goo.gl/abc'), false);
  assert.equal(isGooglePhotosAlbumLink('https://evil.com/photos.google.com'), false);
  const hops = {
    'https://photos.app.goo.gl/abc': { status: 302, location: 'https://photos.google.com/share/XYZ?key=1' },
    'https://photos.google.com/share/XYZ?key=1': { status: 200, body: html }
  };
  const fetchImpl = async url => {
    const h = hops[url];
    return { status: h.status, ok: h.status === 200, headers: { get: () => h.location || null }, text: async () => h.body };
  };
  const out = await readGooglePhotosAlbum('https://photos.app.goo.gl/abc', { fetchImpl });
  assert.equal(out.total, 3);
  assert.equal(out.items[2].type, 'video');
  assert.equal(out.items[2].url, `${VIDEO}=dv`);
  assert.equal(out.items[0].url, `${PHOTO}=s2560-no`);
  const evil = async () => ({ status: 302, ok: false, headers: { get: () => 'http://169.254.169.254/' } });
  await assert.rejects(readGooglePhotosAlbum('https://photos.app.goo.gl/abc', { fetchImpl: evil }), /no lleva a un álbum/);
  await assert.rejects(readGooglePhotosAlbum('https://example.com/x'), /Link inválido/);
});

test('extrae el nombre real del álbum y genera un ID de carpeta estable', () => {
  assert.equal(
    parseGooglePhotosAlbumTitle('<meta property="og:title" content="Sesi&oacute;n Verano 2026 - Google Fotos">'),
    'Sesión Verano 2026'
  );
  assert.equal(
    parseGooglePhotosAlbumTitle('<meta property="og:title" content="Fotos Café &amp; Brunch - Google Fotos">'),
    'Fotos Café & Brunch'
  );
  assert.equal(
    parseGooglePhotosAlbumTitle('<meta content="Evento &#39;VIP&#39; - Google Photos" property="og:title">'),
    "Evento 'VIP'"
  );
  assert.equal(
    parseGooglePhotosAlbumTitle('<meta content="Evento \'VIP\' - Google Photos" property="og:title">'),
    "Evento 'VIP'"
  );
  assert.equal(
    parseGooglePhotosAlbumTitle('<meta property="og:title" content="Raro &#1114112; &amp;lt;tag&amp;gt; - Google Fotos">'),
    'Raro &lt;tag&gt;'
  );
  assert.equal(
    parseGooglePhotosAlbumTitle('<html><head><title>Catálogo Invierno · Google Fotos</title></head></html>'),
    'Catálogo Invierno'
  );
  assert.equal(parseGooglePhotosAlbumTitle('<meta property="og:title" content="Google Fotos">'), '');
  assert.equal(parseGooglePhotosAlbumTitle('<title>Álbum compartido - Google Photos</title>'), '');
  assert.equal(parseGooglePhotosAlbumTitle('<html>sin titulo</html>'), '');

  const idA1 = googlePhotosAlbumFolderId('https://photos.app.goo.gl/AbCdEf123');
  const idA2 = googlePhotosAlbumFolderId('https://PHOTOS.APP.GOO.GL/AbCdEf123/');
  const idB = googlePhotosAlbumFolderId('https://photos.app.goo.gl/OtroAlbum456');
  assert.match(idA1, /^album_gp_[a-z0-9]+$/);
  assert.equal(idA1, idA2);
  assert.notEqual(idA1, idB);
});

test('detecta duplicadas entre álbumes y nunca borra la última copia ni fotos usadas', async () => {
  const { mediaDedupeKey, findSafeDuplicateUploadIds } = await import('../karen-agency-vercel/api/_shared/google-photos-media.mjs');
  const id1 = 'AP1GczDuplicadaUno1234567890';
  const id2 = 'AP1GczDuplicadaDos1234567890';
  assert.equal(mediaDedupeKey(`https://lh3.googleusercontent.com/pw/${id1}=w1600`), mediaDedupeKey(`https://lh4.googleusercontent.com/pw/${id1}=s2560-no`));
  const client = {
    uploads: [
      { id: 'u1', googlePhotosId: id1, url: `https://lh3.googleusercontent.com/pw/${id1}=s2560-no`, googlePhotosAlbumUrl: 'https://photos.app.goo.gl/A', usageCount: 0, usedInPostIds: [], uploadedAt: '2026-12-01T00:00:00Z' },
      { id: 'u2', googlePhotosId: id1, url: `https://lh4.googleusercontent.com/pw/${id1}=w1600`, googlePhotosAlbumUrl: 'https://photos.app.goo.gl/B', usageCount: 0, usedInPostIds: [], uploadedAt: '2026-12-02T00:00:00Z' },
      { id: 'u3', googlePhotosId: id2, url: `https://lh3.googleusercontent.com/pw/${id2}=s2560-no`, googlePhotosAlbumUrl: 'https://photos.app.goo.gl/B', usageCount: 1, usedInPostIds: ['p1'], uploadedAt: '2026-12-02T00:00:00Z' },
      { id: 'u4', googlePhotosId: id2, url: `https://lh3.googleusercontent.com/pw/${id2}=s2560-no`, googlePhotosAlbumUrl: 'https://photos.app.goo.gl/B', usageCount: 0, usedInPostIds: [], uploadedAt: '2026-12-03T00:00:00Z' },
      { id: 'u5', googlePhotosId: 'AP1GczUnica1234567890123456', url: 'https://lh3.googleusercontent.com/pw/AP1GczUnica1234567890123456=s2560-no', googlePhotosAlbumUrl: 'https://photos.app.goo.gl/B', usageCount: 0, usedInPostIds: [], uploadedAt: '2026-12-03T00:00:00Z' }
    ],
    posts: []
  };
  const delB = findSafeDuplicateUploadIds(client, { albumUrl: 'https://photos.app.goo.gl/B' });
  assert.deepEqual(delB.sort(), ['u2', 'u4']);
});
