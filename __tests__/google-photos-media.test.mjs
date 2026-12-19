import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseGooglePhotosAlbum, googlePhotosMediaUrl, repairGooglePhotosItems,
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
