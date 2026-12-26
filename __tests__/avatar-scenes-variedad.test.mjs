import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  AVATAR_SCENE_CLOSERS, AVATAR_CAMERA_ANGLES, AVATAR_LOCATIONS, AVATAR_VIDEO_MOODS, pickAvatarScene, findCloserByPhrase
} from '../avatar-scenes.mjs';
import { avatarKitPhrases } from '../avatar-phrase-kit.mjs';
import { getHooksForNiche, avatarHookKey, buildAvatarVideoPrompt, isUniversalAvatarHook, AVATAR_WARDROBE_LINE } from '../avatar-hooks.mjs';

const words = s => s.trim().split(/\s+/).length;

test('cierres: 60+ con gesto, sin repetir y cortos (~3 s)', () => {
  assert.ok(AVATAR_SCENE_CLOSERS.length >= 60, `solo ${AVATAR_SCENE_CLOSERS.length}`);
  assert.equal(new Set(AVATAR_SCENE_CLOSERS.map(c => c.id)).size, AVATAR_SCENE_CLOSERS.length);
  assert.equal(new Set(AVATAR_SCENE_CLOSERS.map(c => avatarHookKey(c.phrase))).size, AVATAR_SCENE_CLOSERS.length);
  for (const c of AVATAR_SCENE_CLOSERS) {
    assert.ok(c.gesture, `${c.id} sin gesto`);
    assert.ok(words(c.phrase) <= 8, `${c.phrase} es largo`);
    assert.equal(findCloserByPhrase(c.phrase)?.id, c.id);
  }
});

test('ganchos: universales de retención + guiones de trading, cortos y sin chocar con cierres', () => {
  // Las frases del kit del nicho van primero (ver avatar-phrase-kit.test.mjs); acá se mira lo que sigue
  const trading = getHooksForNiche('trading').slice(avatarKitPhrases('trading').length);
  const guiones = JSON.parse(fs.readFileSync(new URL('../avatar-hooks-bank/trading-guiones.json', import.meta.url), 'utf8'));
  const retencion = JSON.parse(fs.readFileSync(new URL('../avatar-hooks-bank/_retencion.json', import.meta.url), 'utf8'));
  assert.ok(retencion.length >= 100);
  assert.ok(guiones.length >= 50);
  // Los de los guiones de trading van antes que el banco general (entre los del rubro)
  assert.equal(trading.findIndex(h => avatarHookKey(h) === avatarHookKey(guiones[0])) < 30, true);
  // Cada toma de 3 frases: arranque universal, frase del rubro y conector para volver entre explicaciones
  const univ = new Set(retencion.map(avatarHookKey));
  const conectores = new Set(JSON.parse(fs.readFileSync(new URL('../avatar-hooks-bank/_conectores.json', import.meta.url), 'utf8')).map(avatarHookKey));
  for (let t = 0; t < 10; t++) {
    const take = trading.slice(t * 3, t * 3 + 3);
    assert.ok(univ.has(avatarHookKey(take[0])), `toma ${t + 1} abre con universal: ${take.join(' | ')}`);
    assert.ok(conectores.has(avatarHookKey(take[2])), `toma ${t + 1} cierra con conector: ${take.join(' | ')}`);
  }
  assert.ok(getHooksForNiche('fitness').some(h => h === retencion[0]));
  for (const h of [...guiones, ...retencion]) assert.ok(words(h) <= 9, `${h} es largo`);
  const closerKeys = new Set(AVATAR_SCENE_CLOSERS.map(c => avatarHookKey(c.phrase)));
  assert.equal(trading.filter(h => closerKeys.has(avatarHookKey(h))).length, 0);
});

test('escena: automático rota ángulo, lugar y estilo; lo fijado se respeta', () => {
  const combos = new Set(Array.from({ length: 30 }, (_, n) => { const s = pickAvatarScene(n); return `${s.angle.id}|${s.location.id}|${s.mood.id}`; }));
  assert.equal(combos.size, 30);
  const fixed = pickAvatarScene(3, { angle: 'escritorio', location: 'cafe', mood: 'secreto' });
  assert.deepEqual([fixed.angle.id, fixed.location.id, fixed.mood.id], ['escritorio', 'cafe', 'secreto']);
  // Caminando nunca cae en un lugar donde no se camina (si el lugar está en automático)
  for (let n = 0; n < 30; n++) {
    const s = pickAvatarScene(n, { angle: 'selfie_caminando' });
    assert.ok(s.location.walk, `${s.location.id} no se camina`);
  }
  // Con lugar fijo sin caminar y ángulo automático, cambia el ángulo
  for (let n = 0; n < 30; n++) assert.notEqual(pickAvatarScene(n, { location: 'auto' }).angle.id, 'selfie_caminando');
});

test('el prompt lleva lugar y estilo elegidos', () => {
  const p = buildAvatarVideoPrompt({ hooks: ['a uno', 'b dos', 'c tres'], voiceSeed: 'c1', angle: 'selfie_mano', location: 'parque', mood: 'secreto' });
  assert.match(p, /Lugar: la persona está en un parque/);
  assert.match(p, /tono de confidencia/);
  assert.doesNotMatch(p, /estudio profesional moderno/);
});

test('el panel ofrece las mismas claves que avatar-scenes.mjs', () => {
  const src = fs.readFileSync(new URL('../karen-agency-vercel/public/agency-assets/admin-design.js', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf('const AVATAR_SCENE_OPTS'), src.indexOf('const avatarSceneKey'));
  for (const list of [AVATAR_CAMERA_ANGLES, AVATAR_LOCATIONS, AVATAR_VIDEO_MOODS]) {
    for (const x of list) assert.ok(new RegExp(`\\b${x.id}: '`).test(block), `falta ${x.id} en el panel`);
  }
});

test('conectores del avatar: cortos, sin repetir, universales y el Director los usa entre explicaciones', async () => {
  const vm = await import('node:vm');
  const ctx = { console }; ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(new URL('../fabrica de reels/assistant-director.js', import.meta.url), 'utf8'), ctx);
  const AD = ctx.__AssistantDirectorForTests;
  const list = JSON.parse(fs.readFileSync(new URL('../avatar-hooks-bank/_conectores.json', import.meta.url), 'utf8'));
  assert.ok(list.length >= 40, `solo ${list.length}`);
  assert.equal(new Set(list.map(avatarHookKey)).size, list.length);
  for (const h of list) {
    assert.ok(words(h) <= 7, `${h} es largo (~3 s)`);
    assert.ok(isUniversalAvatarHook(h), `${h} tiene que servir para cualquier guion`);
    assert.equal(AD.classifyCue({ avatarPhrase: h }), 'pie', `${h} tiene que ir entre explicaciones`);
  }
  // Un gancho de retención sigue abriendo
  assert.equal(AD.classifyCue({ avatarPhrase: 'Nadie habla de esto y debería' }), 'gancho');
});

test('ropa del avatar: siempre remera blanca lisa, en cualquier lugar', () => {
  assert.match(AVATAR_WARDROBE_LINE, /remera blanca lisa/);
  assert.match(AVATAR_WARDROBE_LINE, /sin logos/);
  const p = buildAvatarVideoPrompt({ hooks: ['a uno', 'b dos', 'c tres'], location: 'playa' });
  assert.ok(p.includes(AVATAR_WARDROBE_LINE));
  assert.doesNotMatch(p, /misma ropa que se ve en la foto/);
});
