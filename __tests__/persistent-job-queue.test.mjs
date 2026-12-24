import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PersistentJobQueue } from '../persistent-job-queue.mjs';

const quiet = { warn() {}, log() {} };
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pjq-')), 'jobs.json');
const until = async (check, ms = 3000) => {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (check()) return true;
    await new Promise(r => setTimeout(r, 10));
  }
  return false;
};

test('cola persistente: un trabajo colgado se corta por tiempo, queda fallido sin reintento y libera la cola', async () => {
  let calls = 0;
  const q = new PersistentJobQueue({
    filePath: tmpFile(), concurrency: 1, logger: quiet, jobTimeoutMs: 60,
    handler: async job => { calls++; if (job.type === 'colgado') return new Promise(() => {}); return 'ok'; }
  });
  q.start();
  const hung = q.enqueue('colgado', {}, { maxAttempts: 3 });
  const next = q.enqueue('normal', {});
  assert.equal(await q.waitFor(next.id, 3000), 'ok');
  const failed = q.get(hung.id);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.timedOut, true);
  assert.match(failed.lastError, /tiempo máximo/);
  q.stop();
  assert.equal(calls, 2);
});

test('cola persistente: waitFor despierta apenas termina el trabajo (sin esperar el sondeo)', async () => {
  const q = new PersistentJobQueue({
    filePath: tmpFile(), logger: quiet,
    handler: async () => { await new Promise(r => setTimeout(r, 30)); return { listo: true }; }
  });
  q.start();
  const job = q.enqueue('rapido', {});
  const t0 = Date.now();
  assert.deepEqual(await q.waitFor(job.id, 5000), { listo: true });
  assert.ok(Date.now() - t0 < 1000, 'tendría que volver en menos de 1 s');
  assert.equal(q.waiters.size, 0, 'no quedan esperas colgadas en memoria');
  q.stop();
});

test('cola persistente: si falla guardar "completado", el trabajo no vuelve a la cola ni se repite', async () => {
  let calls = 0;
  const q = new PersistentJobQueue({ filePath: tmpFile(), logger: quiet, handler: async () => { calls++; return 'publicado'; } });
  const realWrite = q.writeState.bind(q);
  q.writeState = state => {
    if (state.jobs.some(j => j.status === 'completed')) throw new Error('disco lleno');
    return realWrite(state);
  };
  q.start();
  const job = q.enqueue('publish_post', {}, { maxAttempts: 5 });
  await until(() => q.running === 0 && calls === 1);
  await new Promise(r => setTimeout(r, 50));
  q.stop();
  assert.equal(calls, 1);
  assert.notEqual(q.get(job.id).status, 'retrying');
});

test('cola persistente: un archivo dañado se copia antes de que la próxima escritura lo pise', () => {
  const file = tmpFile();
  fs.writeFileSync(file, '{"jobs": [ roto');
  const q = new PersistentJobQueue({ filePath: file, logger: quiet, handler: async () => null });
  assert.deepEqual(q.readState().jobs, []);
  const copies = fs.readdirSync(path.dirname(file)).filter(name => name.includes('.corrupt-'));
  assert.equal(copies.length, 1);
  assert.equal(fs.readFileSync(path.join(path.dirname(file), copies[0]), 'utf8'), '{"jobs": [ roto');
});
