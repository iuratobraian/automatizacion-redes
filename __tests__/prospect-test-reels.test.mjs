import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeAgentPlan, planTestReels, reelToFactoryIdea } from '../prospect-reel-agent.mjs';
import { buildPhotoClips, buildProspectFactoryJob, downloadImages, photoOrder, reelIndexOf } from '../prospect-test-reels.mjs';
import { markProspectCaseOutcome, prospectCasesBlock, recordProspectCase, readCases } from '../prospect-cases.mjs';

const reel = i => ({
  titulo: `Reel ${i}`, angulo: 'muestra el producto', gancho: `Probá algo distinto hoy ${i}`, problema: 'No se ve lo que vendés',
  solucion: 'Mostrá tus productos en cada reel', aplicacion: 'Grabá tu mostrador', cta: 'Escribinos por mensaje',
  mensajes: ['Café de especialidad', 'Hecho a diario'], items: ['uno', 'dos', 'tres'], descripcion: 'Texto para publicar',
  hashtags: '#cafe #especialidad malo #a'
});
const goodPlan = () => ({
  diagnostico: { resumen: 'Cuenta sin llamado', problemas: [{ problema: 'Bio sin llamado a la acción', evidencia: 'La bio no invita', solucion: 'Sumar un llamado claro' }] },
  reels: [1, 2, 3].map(reel)
});
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ptr-'));

test('normalizeAgentPlan valida el plan de la IA', () => {
  const g = goodPlan();
  assert.equal(normalizeAgentPlan({ ...g, reels: g.reels.slice(0, 2) }), null);
  for (const bad of ['Cuesta $1500 por mes', 'Tenemos 20% off hoy']) {
    const p = goodPlan(); p.reels[1].solucion = bad;
    assert.equal(normalizeAgentPlan(p), null, bad);
  }
  const ok = normalizeAgentPlan(goodPlan());
  assert.equal(ok.reels.length, 3);
  assert.equal(ok.reels[0].hashtags, '#cafe #especialidad #a'.replace(' #a', ''));
  assert.equal(ok.diagnosis.problems.length, 1);
});

test('planTestReels usa la IA o cae al guion del rubro', async () => {
  const p = { username: 'cafe', fullName: 'Café Luna', niche: 'Cafeterías', country: 'AR' };
  const ia = await planTestReels(p, { llm: async () => ({ json: goodPlan() }) });
  assert.equal(ia.source, 'ia');
  assert.equal(ia.reels.length, 3);
  const fb = await planTestReels(p, { llm: async () => { throw new Error('sin cupo'); } });
  assert.equal(fb.source, 'rubro');
  assert.equal(fb.reels.length, 3);
});

test('reelToFactoryIdea pasa gancho, mensajes y descripción', () => {
  const r = normalizeAgentPlan(goodPlan()).reels[0];
  const idea = reelToFactoryIdea(r);
  assert.equal(idea.hook, r.hook);
  assert.equal(idea.caption, 'Texto para publicar');
  assert.ok(idea.messages.includes('Café de especialidad'));
  assert.equal(idea.cta, r.cta);
});

test('photoOrder reparte las fotos en 3 reels de 3 clips', () => {
  const o = photoOrder(6);
  assert.equal(o.length, 3);
  assert.ok(o.every(g => g.length === 3));
  assert.equal(new Set(o.map(g => g[0])).size, 3);
  assert.deepEqual(photoOrder(0), []);
});

test('buildProspectFactoryJob agrupa los clips y pone la idea solo en el primero', () => {
  const plan = normalizeAgentPlan(goodPlan());
  const job = buildProspectFactoryJob({
    p: { username: 'cafe', fullName: 'Café' }, plan, groups: [['r0c0.mp4', 'r0c1.mp4'], ['r1c0.mp4'], ['r2c0.mp4', 'r2c1.mp4', 'r2c2.mp4']],
    mediaBase: 'http://x/m', baseUrl: 'http://x', saveUrl: 'http://x/save'
  });
  assert.equal(job.autoPublish, false);
  assert.equal(job.clientId, '');
  assert.equal(job.videos.length, 6);
  const by = Object.fromEntries(job.videos.map(v => [v.id, v]));
  assert.equal(by.r0c0.groupId, 'prueba-0');
  assert.equal(by.r1c0.groupId, '');
  assert.ok(by.r0c0.idea && by.r1c0.idea && by.r2c0.idea);
  assert.equal(by.r0c1.idea, null);
  assert.equal(by.r2c2.idea, null);
  assert.equal(by.r0c0.url, 'http://x/m/r0c0.mp4');
});

test('reelIndexOf lee el número de reel', () => {
  assert.equal(reelIndexOf('r2c0'), 2);
  assert.equal(reelIndexOf('x'), -1);
});

test('downloadImages saltea lo que no es imagen o es muy chico', async () => {
  const mk = (type, n, ok = true) => ({ ok, headers: { get: () => type }, arrayBuffer: async () => new Uint8Array(n).buffer });
  const map = { 'https://a/ok.jpg': mk('image/jpeg', 5000), 'https://a/html': mk('text/html', 5000), 'https://a/small.jpg': mk('image/jpeg', 100) };
  const out = await downloadImages([...Object.keys(map), 'http://a/insecure.jpg'], { fetchImpl: async u => map[u] });
  assert.equal(out.length, 1);
  assert.match(out[0], /^data:image\/jpeg;base64,/);
});

test('buildPhotoClips arma 3 grupos de 3 y limpia las fotos temporales', async () => {
  const dir = tmp();
  try {
    const px = 'data:image/png;base64,iVBORw0KGgo=';
    const calls = [];
    const groups = await buildPhotoClips([px, px], dir, { run: async (_f, args) => { calls.push(args); fs.writeFileSync(args[args.length - 1], 'x'); } });
    assert.equal(groups.length, 3);
    assert.ok(groups.every(g => g.length === 3));
    assert.equal(calls.length, 9);
    assert.equal(fs.readdirSync(dir).filter(f => f.startsWith('foto-')).length, 0);
    assert.ok(groups.flat().every(f => fs.existsSync(path.join(dir, f))));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('casos de prospectos: registro, orden y aprendizaje una sola vez por etapa', () => {
  const dir = tmp();
  const filePath = path.join(dir, 'cases.json');
  try {
    const plan = (user, hook) => ({ nicheKey: 'cafe', lang: 'es', source: 'ia', diagnosis: { summary: 's', problems: [{ problem: 'Bio vacía', solution: 'Sumar llamado' }] }, reels: [{ hook }] });
    assert.equal(recordProspectCase({ nicheKey: 'cafe', diagnosis: { problems: [] } }, { username: 'sin' }, { filePath }), null);
    assert.equal(readCases(filePath).length, 0);
    recordProspectCase(plan('a', 'Gancho A'), { username: 'a', status: 'new' }, { filePath });
    recordProspectCase(plan('b', 'Gancho B'), { username: 'b', status: 'client' }, { filePath });
    recordProspectCase(plan('c', 'Gancho C'), { username: 'c', status: 'new' }, { filePath });
    const block = prospectCasesBlock('cafe', { filePath }).split('\n');
    assert.match(block[0], /\[se hizo cliente\]/);
    assert.match(block[0], /Gancho B/);

    const learned = [];
    const learn = (role, text) => learned.push(role);
    assert.ok(markProspectCaseOutcome('a', 'replied', { filePath, learn }));
    assert.deepEqual(learned, ['marketing_consultant', 'ads_specialist']);
    assert.equal(markProspectCaseOutcome('a', 'replied', { filePath, learn }), null);
    assert.equal(learned.length, 2);
    assert.equal(readCases(filePath).find(c => c.username === 'a').outcome, 'replied');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
