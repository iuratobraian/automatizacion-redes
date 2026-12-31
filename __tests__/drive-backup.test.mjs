// Respaldo en Google Drive: qué material se sube, a qué carpeta y qué se saltea.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { backupFolderFor, pendingBackups } from '../drive-backup.mjs';

test('backupFolderFor: avatar y logos a Identidad, banco a Biblioteca, el resto a Material', () => {
  assert.equal(backupFolderFor({ category: 'avatar' }), 'identidad');
  assert.equal(backupFolderFor({ groupId: 'folder_avatar' }), 'identidad');
  assert.equal(backupFolderFor({ isCloneVideo: true }), 'identidad');
  assert.equal(backupFolderFor({ targetFormat: 'photo_bank' }), 'reutilizable');
  assert.equal(backupFolderFor({ category: 'feed' }), 'material');
});

test('pendingBackups: sube lo que tiene archivo en la PC y saltea lo respaldado, borrado o sin archivo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-backup-'));
  fs.mkdirSync(path.join(dir, 'c1'));
  fs.writeFileSync(path.join(dir, 'c1', 'a.mp4'), 'x');
  fs.writeFileSync(path.join(dir, 'c1', 'b.jpg'), 'x');
  fs.writeFileSync(path.join(dir, 'nube.png'), 'x');
  const db = { clients: [{ id: 'c1', uploads: [
    { id: 'u1', filename: 'a.mp4', category: 'avatar' },
    { id: 'u2', filename: 'b.jpg', driveBackup: { fileId: 'ya' } },
    { id: 'u3', filename: 'b.jpg', status: 'trashed' },
    { id: 'u4', filename: 'no-existe.jpg' },
    { id: 'u5', url: 'https://res.cloudinary.com/demo/image/upload/v1/carpeta/abc123.png' }
  ] }] };
  const index = new Map([['abc123', path.join(dir, 'nube.png')]]);
  const list = pendingBackups(db, { uploadsDir: dir, index });
  assert.deepEqual(list.map(x => x.uploadId), ['u1', 'u5']);
  assert.equal(list[0].folder, 'identidad');
  assert.equal(list[1].name, 'nube.png');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('pendingBackups: respalda el archivo terminado de cada post, sin repetir materiales ni lo ya respaldado', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-backup-posts-'));
  const reel = path.join(dir, 'reel.mp4');
  fs.writeFileSync(reel, 'x');
  fs.writeFileSync(path.join(dir, 'story.jpg'), 'x');
  const db = { clients: [{ id: 'c1', uploads: [
    { id: 'u1', url: 'https://res.cloudinary.com/demo/image/upload/v1/k/mat111.jpg' }
  ], posts: [
    { id: 'p1', status: 'scheduled', mediaUrl: '/agency-reels/reel.mp4', localFilePath: reel },
    { id: 'p2', status: 'scheduled', mediaUrls: ['https://res.cloudinary.com/demo/image/upload/v1/k/mat111.jpg'] },
    { id: 'p3', status: 'published', mediaUrls: ['https://res.cloudinary.com/demo/image/upload/v1/k/sto222.jpg'] },
    { id: 'p4', status: 'discarded', mediaUrl: '/agency-reels/reel.mp4', localFilePath: reel },
    { id: 'p5', status: 'scheduled', mediaUrls: ['https://res.cloudinary.com/demo/image/upload/v1/k/sto222.jpg'], driveBackups: { sto222: { fileId: 'ya' } } }
  ] }] };
  const index = new Map([['sto222', path.join(dir, 'story.jpg')]]);
  const list = pendingBackups(db, { uploadsDir: dir, index });
  assert.deepEqual(list.map(x => x.postId), ['p1', 'p3']);
  assert.equal(list[0].folder, 'publicados');
  assert.equal(list[1].mediaKey, 'sto222');
  fs.rmSync(dir, { recursive: true, force: true });
});
