import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { factoryVideoUrl } from '../routes/content-jobs.mjs';

const uploadsDir = path.join(path.sep, 'datos', 'client-uploads');
const cloud = 'https://res.cloudinary.com/x/video/upload/v1/karen-studio/abc.mp4';

test('video de Cloudinary con copia en la PC: la Fábrica usa el link local del puente', () => {
  const url = factoryVideoUrl(cloud, { uploadsDir, localFor: () => path.join(uploadsDir, 'cli_1', 'mi video.mp4') });
  assert.equal(url, '/agency-uploads/cli_1/mi%20video.mp4');
});

test('sin copia local queda el link de la nube', () => {
  assert.equal(factoryVideoUrl(cloud, { uploadsDir, localFor: () => null }), cloud);
});

test('una copia fuera de la carpeta de subidas no se sirve por /agency-uploads', () => {
  assert.equal(factoryVideoUrl(cloud, { uploadsDir, localFor: () => path.join(path.sep, 'otro', 'abc.mp4') }), cloud);
});
