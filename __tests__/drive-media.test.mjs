// Respaldo en Google Drive: de un link original (Cloudinary o ruta de la PC) al archivo de Drive que lo respalda.
import test from 'node:test';
import assert from 'node:assert/strict';
import { postMediaKey, localKeyOf, mediaLookupKey, driveFileIdFor, fetchDriveThumbnail } from '../karen-agency-vercel/api/_shared/drive-media.mjs';

const CLD = 'https://res.cloudinary.com/dpm4bnral/image/upload/v1797435055/karen-studio/abc123.jpg';

test('claves: id de Cloudinary, ruta de la PC (también vía media-mirror) y nada para links ajenos', () => {
  assert.equal(mediaLookupKey(CLD), 'c:abc123');
  assert.equal(mediaLookupKey('/agency-uploads/c1/foto.jpg?token=x'), 'l:/agency-uploads/c1/foto.jpg');
  assert.equal(mediaLookupKey('http://127.0.0.1:5680/agency-uploads/c1/foto.jpg'), 'l:/agency-uploads/c1/foto.jpg');
  assert.equal(mediaLookupKey('https://autredes.vercel.app/api/agency/media-mirror?p=%2Fagency-uploads%2Fc1%2Ffoto.jpg'), 'l:/agency-uploads/c1/foto.jpg');
  assert.equal(localKeyOf('/agency-uploads/../../etc/passwd'), '');
  assert.equal(mediaLookupKey('https://example.com/x.jpg'), '');
  assert.equal(postMediaKey(CLD, 3), 'abc123');
  assert.equal(postMediaKey('/media/profiles/k/reels/r.mp4?x=1', 0), '0:r.mp4');
});

test('driveFileIdFor: encuentra el respaldo de materiales (por link y por archivo) y de archivos de posts', () => {
  const db = { clients: [{ id: 'c1',
    uploads: [
      { id: 'u1', url: CLD, filename: 'foto.jpg', driveBackup: { fileId: 'DRIVE_U1' } },
      { id: 'u2', url: 'https://res.cloudinary.com/d/image/upload/v1/k/sinrespaldo.jpg' }
    ],
    posts: [
      { id: 'p1', mediaUrls: ['https://res.cloudinary.com/d/video/upload/v1/k/reel9.mp4'], thumbnailUrl: 'https://res.cloudinary.com/d/video/upload/so_1/v1/k/reel9.jpg', driveBackups: { reel9: { fileId: 'DRIVE_P1' } } },
      { id: 'p2', mediaUrl: '/media/profiles/k/reels/r.mp4', driveBackups: { '0:r.mp4': { fileId: 'DRIVE_P2' } } }
    ] }] };
  assert.equal(driveFileIdFor(db, CLD), 'DRIVE_U1');
  assert.equal(driveFileIdFor(db, '/agency-uploads/c1/foto.jpg'), 'DRIVE_U1');
  assert.equal(driveFileIdFor(db, 'https://res.cloudinary.com/d/video/upload/v1/k/reel9.mp4'), 'DRIVE_P1');
  assert.equal(driveFileIdFor(db, '/api/agency/media-mirror?p=%2Fmedia%2Fprofiles%2Fk%2Freels%2Fr.mp4'), 'DRIVE_P2');
  assert.equal(driveFileIdFor(db, 'https://res.cloudinary.com/d/image/upload/v1/k/sinrespaldo.jpg'), '');
});

test('fetchDriveThumbnail: pide la miniatura al tamaño pedido y rechaza ids o links raros', async () => {
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push(url);
    if (url.includes('/drive/v3/files/')) return new Response(JSON.stringify({ thumbnailLink: 'https://lh3.googleusercontent.com/drive-storage/AAA=s220' }), { status: 200 });
    return new Response(Buffer.from('img'), { status: 200, headers: { 'content-type': 'image/png' } });
  };
  const out = await fetchDriveThumbnail('tok', 'ABCDEFGHIJ12345', 600, fetchFn);
  assert.equal(out.type, 'image/png');
  assert.equal(calls[1], 'https://lh3.googleusercontent.com/drive-storage/AAA=s600');
  assert.equal(await fetchDriveThumbnail('tok', '../x', 600, fetchFn), null);
  const evil = async (url) => url.includes('/drive/v3/') ? new Response(JSON.stringify({ thumbnailLink: 'https://evil.example/x' }), { status: 200 }) : new Response('x');
  assert.equal(await fetchDriveThumbnail('tok', 'ABCDEFGHIJ12345', 600, evil), null);
});
