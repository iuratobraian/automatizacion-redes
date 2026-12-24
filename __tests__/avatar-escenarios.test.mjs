import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  AVATAR_CAMERA_ANGLES, AVATAR_VIDEO_MOODS, pickAvatarScene, avatarScenariosFor, findAvatarLocation, locationInstruction
} from '../avatar-scenes.mjs';
import { AVATAR_HOOKS_BY_NICHE, AVATAR_FOCUS, getHooksForFocus, buildAvatarVideoPrompt, avatarHookKey } from '../avatar-hooks.mjs';

const bank = JSON.parse(fs.readFileSync(new URL('../avatar-hooks-bank/_escenarios.json', import.meta.url), 'utf8'));
const angleIds = new Set(AVATAR_CAMERA_ANGLES.map(a => a.id));
const moodIds = new Set(AVATAR_VIDEO_MOODS.map(m => m.id));
const words = s => s.trim().split(/\s+/).length;

test('escenarios: cada rubro tiene pantalla y 4+ escenarios válidos, sin ids repetidos', () => {
  const ids = new Set();
  const all = [...bank._universal];
  for (const niche of Object.keys(AVATAR_HOOKS_BY_NICHE)) {
    const e = bank[niche];
    assert.ok(e, `falta el rubro ${niche}`);
    assert.ok(e.pantalla, `${niche} sin pantalla`);
    assert.ok(e.escenarios.length >= 4, `${niche} tiene ${e.escenarios.length}`);
    for (const s of e.escenarios) assert.ok(s.id.startsWith(`${niche}_`), `${s.id} no empieza con ${niche}_`);
    all.push(...e.escenarios);
  }
  for (const s of all) {
    assert.ok(!ids.has(s.id), `id repetido ${s.id}`);
    ids.add(s.id);
    assert.ok(s.label && s.prompt, `${s.id} incompleto`);
    assert.ok(s.angles.length >= 2 && s.angles.every(a => angleIds.has(a)), `${s.id} con ángulos inválidos`);
    assert.ok(moodIds.has(s.mood), `${s.id} con estilo inválido ${s.mood}`);
    assert.equal(s.angles.includes('selfie_caminando'), !!s.walk, `${s.id}: caminando y walk no coinciden`);
  }
});

test('automático con rubro: alterna escenarios del rubro y de estilo de vida con ángulos que tienen sentido', () => {
  const seen = new Set();
  for (let n = 0; n < 24; n++) {
    const s = pickAvatarScene(n, { niche: 'trading' });
    seen.add(s.location.id.split('_')[0]);
    assert.ok(s.location.angles.includes(s.angle.id), `${s.location.id} con ${s.angle.id}`);
    if (s.angle.id === 'selfie_caminando') assert.ok(s.location.walk);
  }
  assert.deepEqual([...seen].sort(), ['trading', 'vida']);
  // Sin rubro sigue como antes: lugares generales
  assert.ok(!pickAvatarScene(0).location.scenario);
});

test('automáticos del rubro y de estilo de vida, y escenario fijo respetado', () => {
  for (let n = 0; n < 12; n++) {
    assert.ok(pickAvatarScene(n, { niche: 'trading', location: 'auto_rubro' }).location.id.startsWith('trading_'));
    assert.ok(pickAvatarScene(n, { niche: 'marketing', location: 'auto_vida' }).location.id.startsWith('vida_'));
    const fixed = pickAvatarScene(n, { niche: 'trading', location: 'trading_streamer' });
    assert.equal(fixed.location.id, 'trading_streamer');
    assert.ok(fixed.location.angles.includes(fixed.angle.id));
  }
  // Ángulo caminando fijo: el lugar automático cae en un escenario donde se camina
  for (let n = 0; n < 12; n++) assert.ok(pickAvatarScene(n, { niche: 'trading', angle: 'selfie_caminando' }).location.walk);
});

test('estilo de vida: la compu muestra lo del rubro y el prompt lleva el escenario', () => {
  const playa = findAvatarLocation('vida_playa', 'marketing');
  assert.match(playa.prompt, /métricas de Instagram/);
  assert.doesNotMatch(playa.prompt, /\{pantalla\}/);
  assert.match(findAvatarLocation('vida_cafe', 'trading').prompt, /velas japonesas/);
  assert.match(locationInstruction(playa), /^Escenario: la persona está en un deck/);
  const p = buildAvatarVideoPrompt({ hooks: ['a uno', 'b dos', 'c tres'], voiceSeed: 'c1', niche: 'trading', angle: 'escritorio', location: 'trading_streamer', mood: 'envivo' });
  assert.match(p, /setup de streamer/);
  assert.match(p, /transmisión en vivo/);
  // Un escenario de otro rubro igual se encuentra (si el cliente cambió de nicho)
  assert.equal(avatarScenariosFor('marketing').own.some(s => s.id === 'trading_sala'), false);
  assert.equal(findAvatarLocation('trading_sala', 'marketing')?.id, 'trading_sala');
});

test('de qué habla: bancos de libertad financiera, de tiempo y salir de la rutina', () => {
  const keys = new Set();
  for (const k of Object.keys(AVATAR_FOCUS)) {
    const hooks = getHooksForFocus(k);
    assert.ok(hooks.length >= 60, `${k} tiene ${hooks.length}`);
    for (const h of hooks) {
      assert.ok(words(h) <= 9, `${h} es largo`);
      assert.doesNotMatch(h, /garantiz|sin esfuerzo|hacete rico|dinero f[aá]cil/i);
      assert.ok(!keys.has(avatarHookKey(h)), `repetido: ${h}`);
      keys.add(avatarHookKey(h));
    }
  }
  assert.deepEqual(getHooksForFocus('otro'), []);
});

test('el panel ofrece los mismos temas que AVATAR_FOCUS', () => {
  const src = fs.readFileSync(new URL('../karen-agency-vercel/public/agency-assets/admin-design.js', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf('const AVATAR_SCENE_OPTS'), src.indexOf('const avatarSceneKey'));
  for (const k of Object.keys(AVATAR_FOCUS)) assert.ok(new RegExp(`\\b${k}: '`).test(block), `falta ${k} en el panel`);
});
