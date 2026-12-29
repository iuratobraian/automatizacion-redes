import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createContentQueue } from '../content-queue.mjs';

test('al recortar el historial se conservan los terminados más nuevos, no los primeros de la lista', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cq-'));
  const file = path.join(dir, 'content-queue.json');
  const old = Array.from({ length: 160 }, (_, i) => {
    const at = new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString();
    return { id: `old${i}`, uploadId: `u${i}`, status: 'done', createdAt: at, finishedAt: at };
  });
  fs.writeFileSync(file, JSON.stringify({ items: [{ id: 'nuevo', uploadId: 'x', clientId: 'c', status: 'running', createdAt: '2026-12-29T10:00:00Z' }, ...old] }));
  const q = createContentQueue(file);
  q.finish(['nuevo'], { status: 'done' });
  const items = JSON.parse(fs.readFileSync(file, 'utf8')).items;
  assert.ok(items.some(i => i.id === 'nuevo'));
  assert.ok(!items.some(i => i.id === 'old0'));
  assert.equal(items.length, 150);
  fs.rmSync(dir, { recursive: true, force: true });
});
