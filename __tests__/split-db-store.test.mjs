import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'zlib';
import { createSplitStore, splitDb, assembleDb, BASE_KEY, CLIENT_PREFIX } from '../karen-agency-vercel/api/_shared/split-db-store.mjs';

const encode = (db) => ({ __encoding: 'gzip+base64', data: zlib.gzipSync(Buffer.from(JSON.stringify(db))).toString('base64') });
const decode = (v) => (v?.__encoding ? JSON.parse(zlib.gunzipSync(Buffer.from(v.data, 'base64')).toString()) : v);

/** Supabase (PostgREST) falso en memoria que entiende las consultas que usa el store. */
function fakeSupabase(initial = {}) {
  const table = new Map(Object.entries(initial).map(([k, v]) => [k, { value: v, updated_at: '2026-12-17T10:00:00.000+00:00' }]));
  const calls = [];
  let tick = 0;
  const parseIn = (q) => decodeURIComponent((q.match(/key=in\.\(([^)]*)\)/) || [])[1] || '').split(',').map(s => s.replace(/"/g, '')).filter(Boolean);
  const request = async (url, init = {}) => {
    const method = init.method || 'GET';
    const q = url.split('?')[1] || '';
    calls.push({ method, q, bytes: init.body ? init.body.length : 0 });
    const ok = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => '' });
    if (method === 'GET' && q.startsWith('select=key,updated_at&key=like.')) {
      return ok([...table.entries()].filter(([k]) => k.startsWith('karen_agency')).map(([key, r]) => ({ key, updated_at: r.updated_at })));
    }
    if (method === 'GET' && q.startsWith('select=key,value,updated_at')) {
      const keys = parseIn(q);
      return ok(keys.filter(k => table.has(k)).map(k => ({ key: k, ...table.get(k) })));
    }
    if (method === 'POST') {
      for (const r of JSON.parse(init.body)) table.set(r.key, { value: r.value, updated_at: r.updated_at });
      return ok(null);
    }
    if (method === 'DELETE') { for (const k of parseIn(q)) table.delete(k); return ok(null); }
    throw new Error(`consulta no esperada ${method} ${q}`);
  };
  const bump = (key, value) => table.set(key, { value, updated_at: `2026-12-17T11:00:0${++tick}.000+00:00` });
  return { table, calls, request, bump };
}

const sampleDb = () => ({
  settings: { a: 1 },
  notifications: [{ id: 'n1' }],
  deletedClientIds: [],
  clients: [{ id: 'c1', igHandle: 'uno', posts: [1, 2] }, { id: 'c2', igHandle: 'dos', posts: [] }]
});

test('splitDb + assembleDb conservan los datos y el orden de clientes', () => {
  const db = sampleDb();
  const rows = splitDb(db);
  assert.ok(rows.has(BASE_KEY) && rows.has(`${CLIENT_PREFIX}c1`) && rows.has(`${CLIENT_PREFIX}c2`));
  const clients = [...rows].filter(([k]) => k !== BASE_KEY).reverse();
  assert.deepEqual(assembleDb(rows.get(BASE_KEY), clients), db);
});

test('lee el formato viejo (todo en una fila) y al guardar lo pasa a una fila por cliente', async () => {
  const sb = fakeSupabase({ [BASE_KEY]: encode(sampleDb()) });
  const store = createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode });
  const db = await store.read();
  assert.equal(db.clients.length, 2);
  const written = await store.save(db);
  assert.deepEqual(written.sort(), [BASE_KEY, `${CLIENT_PREFIX}c1`, `${CLIENT_PREFIX}c2`].sort());
  assert.equal(decode(sb.table.get(BASE_KEY).value).clients, undefined);
  assert.deepEqual(decode(sb.table.get('karen_agency_backup_pre_split').value), sampleDb(), 'queda copia del formato viejo');
  const again = await createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode }).read();
  assert.deepEqual(again, sampleDb());
});

test('guardar un cambio en un cliente sube solo esa fila', async () => {
  const sb = fakeSupabase();
  const store = createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode });
  await store.save(sampleDb());
  const db = await store.read();
  db.clients[1].posts.push('nuevo');
  assert.deepEqual(await store.save(db), [`${CLIENT_PREFIX}c2`]);
  assert.deepEqual(await store.save(db), [], 'sin cambios no sube nada');
});

test('una lectura sin cambios no vuelve a bajar valores; si otra instancia cambia un cliente baja solo ese', async () => {
  const sb = fakeSupabase();
  const writer = createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode });
  await writer.save(sampleDb());
  const reader = createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode });
  await reader.read();
  sb.calls.length = 0;
  await reader.read();
  assert.equal(sb.calls.filter(c => c.q.startsWith('select=key,value')).length, 0);
  sb.bump(`${CLIENT_PREFIX}c1`, encode({ id: 'c1', igHandle: 'uno', posts: [9] }));
  sb.calls.length = 0;
  const db = await reader.read();
  const valueCalls = sb.calls.filter(c => c.q.startsWith('select=key,value'));
  assert.equal(valueCalls.length, 1);
  assert.ok(decodeURIComponent(valueCalls[0].q).includes(`${CLIENT_PREFIX}c1`) && !decodeURIComponent(valueCalls[0].q).includes(`${CLIENT_PREFIX}c2`));
  assert.deepEqual(db.clients[0].posts, [9]);
});

test('dos instancias que cambian clientes distintos no se pisan', async () => {
  const sb = fakeSupabase();
  const a = createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode });
  const b = createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode });
  await a.save(sampleDb());
  const dbA = await a.read();
  const dbB = await b.read();
  dbA.clients[0].posts.push('de A');
  dbB.clients[1].posts.push('de B');
  await a.save(dbA);
  await b.save(dbB);
  const final = await createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode }).read();
  assert.deepEqual(final.clients.find(c => c.id === 'c1').posts, [1, 2, 'de A']);
  assert.deepEqual(final.clients.find(c => c.id === 'c2').posts, ['de B']);
});

test('un cliente que otra instancia agregó no se pierde aunque la base vieja no lo nombre', async () => {
  const sb = fakeSupabase();
  const a = createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode });
  await a.save(sampleDb());
  sb.bump(`${CLIENT_PREFIX}c3`, encode({ id: 'c3', igHandle: 'tres' }));
  const db = await a.read();
  assert.deepEqual(db.clients.map(c => c.id), ['c1', 'c2', 'c3']);
});

test('un cliente eliminado (deletedClientIds) no vuelve y se borra su fila', async () => {
  const sb = fakeSupabase();
  const store = createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode });
  await store.save(sampleDb());
  const db = await store.read();
  db.clients = db.clients.filter(c => c.id !== 'c2');
  db.deletedClientIds = ['c2'];
  await store.save(db);
  assert.equal(sb.table.has(`${CLIENT_PREFIX}c2`), false);
  const again = await createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode }).read();
  assert.deepEqual(again.clients.map(c => c.id), ['c1']);
});

test('stampOf: lo que mandamos (Z) y lo que devuelve Postgres (+00:00) es la misma marca, con microsegundos', async () => {
  const { stampOf } = await import('../karen-agency-vercel/api/_shared/split-db-store.mjs');
  assert.equal(stampOf('2026-12-17T17:00:00.123456Z'), stampOf('2026-12-17T17:00:00.123456+00:00'));
  assert.notEqual(stampOf('2026-12-17T17:00:00.123456Z'), stampOf('2026-12-17T17:00:00.123457Z'));
  assert.equal(stampOf('2026-12-17T17:00:00.12+00:00'), stampOf('2026-12-17T17:00:00.120000Z'));
});

test('dos guardados seguidos usan marcas distintas', async () => {
  const sb = fakeSupabase();
  const store = createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode });
  const db = sampleDb();
  await store.save(db);
  const s1 = sb.table.get(`${CLIENT_PREFIX}c1`).updated_at;
  db.clients[0].posts.push(3);
  await store.save(db);
  assert.notEqual(sb.table.get(`${CLIENT_PREFIX}c1`).updated_at, s1);
});

test('sin fila base devuelve null (base nueva)', async () => {
  const sb = fakeSupabase();
  assert.equal(await createSplitStore({ url: 'https://x', key: 'k', request: sb.request, encode, decode }).read(), null);
});
