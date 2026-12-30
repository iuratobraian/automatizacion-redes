import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  topicsForClient, motionAutoConfig, sanitizeMotionAutoConfig, dueMotionFormats, nextMotionSlot,
  planMotionPack, carouselTextsFromPlan, generateMotionAutoForClient, MOTION_AUTO_SOURCE
} from '../motion-auto-director.mjs';
import { buildSceneReelHtml } from '../fabrica de reels/hyperframes-scenes.mjs';

const NOW = Date.parse('2027-01-10T10:00:00Z');

test('motion automático: apagado por defecto y la configuración se valida', () => {
  assert.equal(motionAutoConfig({}).enabled, false);
  const c = sanitizeMotionAutoConfig({ enabled: true, perWeek: { reel: 99, stories: -3 }, hours: { reel: 2 }, look: 'raro', subStyle: 'x', hack: 1 });
  assert.equal(c.enabled, true);
  assert.equal(c.perWeek.reel, 7);
  assert.equal(c.perWeek.stories, 0);
  assert.equal(c.hours.reel, 6);
  assert.equal(c.look, 'moderno');
  assert.equal(c.subStyle, 'auto');
  assert.equal(c.hack, undefined);
});

test('motion automático: tema por rubro y formatos que tocan según la última vez', () => {
  assert.deepEqual(topicsForClient({ niche: 'Gimnasio y entrenamiento' }), ['fitness']);
  assert.deepEqual(topicsForClient({ niche: '' }), ['emprendimiento', 'marketing']);
  const client = { motionAutoConfig: { enabled: true, perWeek: { reel: 7, stories: 0, carousel: 1 } }, motionAutoMemory: { lastAt: { reel: new Date(NOW - 3600_000).toISOString() } } };
  assert.deepEqual(dueMotionFormats(client, NOW), ['carousel']);
});

test('motion automático: el horario salta los días que ya tienen una pieza del mismo formato', () => {
  const first = nextMotionSlot({ posts: [] }, 'reel', NOW);
  const busy = { posts: [{ source: MOTION_AUTO_SOURCE, status: 'scheduled', scheduledAt: first, motionMeta: { format: 'reel' } }] };
  const second = nextMotionSlot(busy, 'reel', NOW);
  assert.ok(Date.parse(second) - Date.parse(first) >= 86_400_000 - 3600_000);
});

test('motion automático: el plan no trae cifras inventadas y las historias tienen escena animada', () => {
  const { plan, brandId } = planMotionPack({ niche: 'estética' }, { now: NOW, seed: 5 });
  assert.ok(brandId);
  assert.ok(!plan.reel.scenes.some(s => s.type === 'counter'));
  assert.ok(!plan.carousel.slides.some(s => s.kind === 'stat'));
  assert.ok(plan.stories.frames.every(f => f.scene && f.scene.type));
  const texts = carouselTextsFromPlan(plan);
  assert.equal(texts.length, plan.carousel.slides.length);
  assert.equal(texts.at(-1).role, 'cierre');
});

test('motion automático: genera reel, historias y carrusel para aprobar (sin publicar solo)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-auto-'));
  const fake = path.join(dir, 'x.mp4');
  fs.writeFileSync(fake, Buffer.from('mp4'));
  const renders = [];
  const client = { id: 'c1', niche: 'inmobiliaria', igHandle: 'demo', motionAutoConfig: { enabled: true }, posts: [] };
  const r = await generateMotionAutoForClient(client, {
    now: NOW,
    renderReel: async input => { renders.push(input); return { filePath: fake }; },
    upload: async (buf, name) => `https://cdn.test/${name}`
  });
  assert.deepEqual(r.formats.sort(), ['carousel', 'reel', 'stories']);
  assert.ok(r.createdPosts.every(p => p.status === 'pending_approval' && p.autoPublish === false && p.source === MOTION_AUTO_SOURCE));
  assert.equal(r.createdPosts.filter(p => p.type === 'reel').length, 1);
  assert.ok(r.createdPosts.filter(p => p.type === 'story').length >= 3);
  assert.ok(r.createdPosts.find(p => p.type === 'carousel').mediaUrls.length >= 5);
  assert.ok(renders.every(x => x.engine === 'scenes' && x.look === 'moderno'));
  assert.ok(r.nextMemory.lastAt.reel && r.nextMemory.brands.length === 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('escenas: look moderno con fuentes nuevas, subtítulos de palabra activa y escena de impacto', () => {
  const html = buildSceneReelHtml({ scenes: [{ type: 'kinetic', dur: 3, caption: 'hola', data: { text: 'Dejá de perder clientes', accent: 'clientes' } }], brandId: 'fuego', seed: 1 });
  assert.match(html, /family=Anton/);
  assert.match(html, /class="grain"|\.grain\{/);
  assert.match(html, /"subStyle":"palabra-activa"/);
  assert.match(html, /kinetic\(d, emoji\)/);
  const classic = buildSceneReelHtml({ scenes: [{ type: 'title', dur: 3, data: { lines: ['x'] } }], look: 'clasico' });
  assert.doesNotMatch(classic, /\.grain\{/);
});
