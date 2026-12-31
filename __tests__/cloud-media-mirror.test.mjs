import test from 'node:test';
import assert from 'node:assert/strict';
import { mirrorKey, mergeMediaMirror, pendingUploads, referencedLocalPaths, deniedMirrorClouds } from '../cloud-media-mirror.mjs';

const CLD = n => `https://res.cloudinary.com/demo/image/upload/${n}.jpg`;

test('mirrorKey: sin token, decodificada y solo rutas locales', () => {
  assert.equal(mirrorKey('/agency-uploads/cli_a/foto%201.jpg?token=x'), '/agency-uploads/cli_a/foto 1.jpg');
  assert.equal(mirrorKey('/media/profiles/ks/reels/a.mp4'), '/media/profiles/ks/reels/a.mp4');
  assert.equal(mirrorKey('https://res.cloudinary.com/x.jpg'), '');
});

test('referencedLocalPaths deja afuera la papelera y lo descartado', () => {
  const refs = referencedLocalPaths({ clients: [{
    posts: [{ status: 'scheduled', mediaUrl: '/media/a.mp4', mediaUrls: [{ url: '/agency-uploads/c/b.jpg' }] }, { status: 'discarded', mediaUrl: '/media/x.mp4' }],
    uploads: [{ status: 'trashed', url: '/agency-uploads/c/t.jpg' }, { status: 'pending', url: CLD('ya') }],
    producedReels: [{ url: '/media/profiles/ks/r.mp4', thumbnailUrl: '/media/profiles/ks/r.jpg' }]
  }] });
  assert.deepEqual([...refs.keys()].sort(), ['/agency-uploads/c/b.jpg', '/media/a.mp4', '/media/profiles/ks/r.jpg', '/media/profiles/ks/r.mp4']);
});

test('mergeMediaMirror une, gana lo más nuevo, descarta links que no son de Cloudinary y lo que nadie usa', () => {
  const a = { '/media/a.mp4': { url: CLD('a1'), at: '2026-12-30T00:01:00Z' }, '/media/viejo.mp4': { url: CLD('v'), at: 'x' } };
  const b = { '/media/a.mp4': { url: CLD('a2'), at: '2026-12-30T00:02:00Z' }, '/media/mal.mp4': { url: 'http://192.168.0.5/x' } };
  const out = mergeMediaMirror(a, b, new Set(['/media/a.mp4', '/media/mal.mp4']));
  assert.deepEqual(out, { '/media/a.mp4': { url: CLD('a2'), at: '2026-12-30T00:02:00Z' } });
});

test('pendingUploads: fotos antes que videos y salta lo que ya está en la nube o no está en este disco', () => {
  const db = { mediaMirror: { '/media/listo.jpg': { url: CLD('l'), preview: true }, '/media/f.jpg': { url: CLD('vieja-completa') } }, clients: [{ posts: [
    { status: 'scheduled', mediaUrl: '/media/v.mp4', thumbnailUrl: '/media/f.jpg', createdAt: '2026-12-29' },
    { status: 'scheduled', mediaUrl: '/media/listo.jpg' },
    { status: 'scheduled', mediaUrl: '/media/otra-pc.jpg' }
  ] }] };
  const todo = pendingUploads(db, k => (k.includes('otra-pc') ? null : `/disco${k}`));
  assert.deepEqual(todo.map(t => t.key), ['/media/f.jpg', '/media/v.mp4']);
});

test('mergeMediaMirror: la copia liviana le gana a la completa vieja aunque sea más vieja', () => {
  const a = { '/media/a.mp4': { url: CLD('completa'), at: '2026-12-30T02:00:00Z' } };
  const b = { '/media/a.mp4': { url: CLD('liviana'), at: '2026-12-30T01:00:00Z', preview: true } };
  assert.equal(mergeMediaMirror(a, b)['/media/a.mp4'].url, CLD('liviana'));
});

test('pendingUploads: el video de un programado va antes que las fotos de lo ya publicado', () => {
  const db = { clients: [{ posts: [
    { status: 'published', mediaUrl: '/media/vieja.jpg', createdAt: '2026-12-29' },
    { status: 'scheduled', mediaUrl: '/agency-uploads/c/reel.mp4', createdAt: '2026-12-01' }
  ] }] };
  const todo = pendingUploads(db, k => `/disco${k}`);
  assert.deepEqual(todo.map(t => t.key), ['/agency-uploads/c/reel.mp4', '/media/vieja.jpg']);
});

import { staleFullCopies } from '../cloud-media-mirror.mjs';
test('staleFullCopies: solo borra copias completas que ninguna entrada usa', () => {
  const u = n => `https://res.cloudinary.com/demo/video/upload/v1/karen-studio/${n}.mp4`;
  const resources = [{ secure_url: u('espejo/a') }, { secure_url: u('espejo/b') }, { secure_url: u('espejo-liviano/c') }];
  const mirror = { '/media/b.mp4': { url: u('espejo/b') }, '/media/c.mp4': { url: u('espejo-liviano/c'), preview: true } };
  assert.deepEqual(staleFullCopies(resources, mirror), [u('espejo/a')]);
});

test('pendingUploads vuelve a subir las copias que quedaron en una cuenta bloqueada', () => {
  const db = {
    clients: [{ posts: [{ status: 'scheduled', mediaUrl: '/media/a.jpg' }, { status: 'scheduled', mediaUrl: '/media/b.jpg' }] }],
    mediaMirror: {
      '/media/a.jpg': { url: 'https://res.cloudinary.com/bloqueada/image/upload/a.jpg', at: '2026-12-29', preview: true },
      '/media/b.jpg': { url: 'https://res.cloudinary.com/sana/image/upload/b.jpg', at: '2026-12-29', preview: true }
    }
  };
  const fileFor = k => `/disco${k}`;
  assert.deepEqual(pendingUploads(db, fileFor).map(x => x.key), []);
  assert.deepEqual(pendingUploads(db, fileFor, new Set(['bloqueada'])).map(x => x.key), ['/media/a.jpg']);
});

test('deniedMirrorClouds marca la cuenta que responde 401', async () => {
  const mirror = {
    a: { url: 'https://res.cloudinary.com/bloqueada/image/upload/a.jpg', at: '1' },
    b: { url: 'https://res.cloudinary.com/sana/image/upload/b.jpg', at: '1' }
  };
  const fake = async url => ({ status: url.includes('/bloqueada/') ? 401 : 200 });
  assert.deepEqual([...await deniedMirrorClouds(mirror, fake)], ['bloqueada']);
});

test('mergeMediaMirror conserva las copias de Google Drive (antes se borraban en cada sincronización)', () => {
  const drive = { url: 'https://lh3.googleusercontent.com/d/abc123=w1200', at: '2026-12-31T01:00:00.000Z', preview: true };
  const video = { url: 'https://drive.usercontent.google.com/download?id=xyz&export=download', at: '2026-12-31T01:00:00.000Z', preview: true };
  const out = mergeMediaMirror({ '/agency-uploads/c1/a.png': drive }, { '/agency-uploads/c1/b.mp4': video, '/agency-uploads/c1/x.png': { url: 'https://evil.example.com/x.png', at: '2026-12-31' } });
  assert.deepEqual(out['/agency-uploads/c1/a.png'], drive);
  assert.deepEqual(out['/agency-uploads/c1/b.mp4'], video);
  assert.equal(out['/agency-uploads/c1/x.png'], undefined);
});
