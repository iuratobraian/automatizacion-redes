import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();

function loadAssistantDirector() {
  const code = fs.readFileSync(path.join(ROOT, 'fabrica de reels/assistant-director.js'), 'utf8');
  const ctx = { console, Math, Date, Map, Set, Array, Object, String, Number, Boolean, RegExp, JSON, Float32Array, ArrayBuffer, DataView, globalThis: {} };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.globalThis.__AssistantDirectorForTests;
}

// agency-routes.mjs es el orquestador; las rutas viven en routes/*.mjs
function agencyRoutesSource() {
  const routesDir = path.join(ROOT, 'routes');
  const mods = fs.existsSync(routesDir) ? fs.readdirSync(routesDir).filter(f => f.endsWith('.mjs')).sort() : [];
  return [path.join(ROOT, 'agency-routes.mjs'), ...mods.map(f => path.join(routesDir, f))].map(f => fs.readFileSync(f, 'utf8')).join('\n');
}

test('agency-routes.mjs importa avatar-phrase-kit.mjs y pasa node --check', () => {
  const src = agencyRoutesSource();
  assert.match(src, /import\s*\{[^}]*avatarPhraseFunction[^}]*\}\s*from\s*'\.\.?\/avatar-phrase-kit\.mjs'/);
  assert.match(src, /import\s*\{[^}]*avatarKitCoverage[^}]*\}\s*from\s*'\.\.?\/avatar-phrase-kit\.mjs'/);
  assert.match(src, /import\s*\{[^}]*planAvatarSlots[^}]*\}\s*from\s*'\.\.?\/avatar-phrase-kit\.mjs'/);
  assert.match(src, /\/api\/agency\/admin\/clients\/:id\/character\/status/);
  assert.match(src, /\/api\/agency\/admin\/clients\/:id\/media\/usage/);
  assert.match(src, /\/api\/agency\/admin\/clients\/:id\/media\/:uploadId\/resplit/);
  execFileSync(process.execPath, ['--check', path.join(ROOT, 'agency-routes.mjs')]);
});

test('AssistantDirector.pickCues respeta guard de look (no mezcla avatar y clon si hay del mismo look)', () => {
  const AD = loadAssistantDirector();
  const items = [
    { id: 'av1', url: 'https://x/av1.mp4', category: 'avatar', isAvatarHook: true, avatarPhrase: 'Mirá esto antes de seguir.', look: 'avatar' },
    { id: 'av2', url: 'https://x/av2.mp4', category: 'avatar', isAvatarHook: true, avatarPhrase: 'Te explico por qué pasa.', look: 'avatar' },
    { id: 'av4', url: 'https://x/av4.mp4', category: 'avatar', isAvatarHook: true, avatarPhrase: 'Ahora fijate este detalle.', look: 'avatar' },
    { id: 'av3', url: 'https://x/av3.mp4', category: 'avatar', isAvatarHook: true, avatarPhrase: 'Guardalo para tenerlo a mano.', look: 'avatar', avatarCloser: true },
    { id: 'cl1', url: 'https://x/cl1.mp4', category: 'mi_clon', isCloneVideo: true, clonePhrase: 'Seguime para más consejos.', look: 'clon', avatarCloser: true },
    { id: 'cl2', url: 'https://x/cl2.mp4', category: 'mi_clon', isCloneVideo: true, clonePhrase: 'Y acá viene lo importante.', look: 'clon' }
  ];
  const uses = { 'https://x/av3.mp4': 5, 'https://x/cl1.mp4': 0, 'https://x/av2.mp4': 5, 'https://x/av4.mp4': 5, 'https://x/cl2.mp4': 0 };
  const picked = AD.pickCues(items, { length: 'corto', uses, rnd: () => 0 });
  assert.ok(picked, 'debería elegir cues');
  assert.equal(picked.opener.look, 'avatar');
  assert.equal(picked.closer.look, 'avatar', 'el cierre debería priorizar el mismo look que la apertura aunque tenga más usos');
  for (const m of picked.mids) {
    assert.equal(m.look, 'avatar', 'los pies intermedios deberían priorizar el mismo look que la apertura');
  }
});

test('AssistantDirector.pickCues es estricto con targetLook (prefiere pie avatar antes que cierre clon)', () => {
  const AD = loadAssistantDirector();
  const items = [
    { id: 'av1', url: 'https://x/av1.mp4', category: 'avatar', isAvatarHook: true, avatarPhrase: 'Mirá esto antes de seguir.', look: 'avatar' },
    { id: 'av2', url: 'https://x/av2.mp4', category: 'avatar', isAvatarHook: true, avatarPhrase: 'Te explico por qué pasa.', look: 'avatar' },
    { id: 'cl1', url: 'https://x/cl1.mp4', category: 'mi_clon', isCloneVideo: true, clonePhrase: 'Seguime para más consejos.', look: 'clon', avatarCloser: true }
  ];
  const picked = AD.pickCues(items, { length: 'corto', uses: {}, rnd: () => 0 });
  assert.ok(picked, 'debería elegir cues');
  assert.equal(picked.opener.look, 'avatar');
  assert.equal(picked.closer.look, 'avatar', 'debe elegir pie avatar antes que mezclar con cierre clon');
});

test('premium-production.js excluye clips de MI clon y charlas del Avatar del B-roll genérico', () => {
  const src = fs.readFileSync(path.join(ROOT, 'fabrica de reels/premium-production.js'), 'utf8');
  assert.match(src, /!x\.isAvatarHook && !x\.avatarTalkVideo && !x\.avatarTalkClip && !x\.isCloneVideo/);
  assert.match(src, /x\.category !== 'mi_clon'/);
  assert.match(src, /x\.groupId !== 'folder_mi_clon'/);
  assert.match(src, /x\.cloneUnit !== 'palabra'/);
  assert.match(src, /x\.look !== 'clon' && x\.look !== 'avatar'/);
});
