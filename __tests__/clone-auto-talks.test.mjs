import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAutoTalks, pickAutoTalkTopic, isAutoTalkDue, pendingAutoTalk, parseAutoTalkResponse,
  buildAutoTalkPrompt, localDayKey, AUTO_TALK_HOUR
} from '../clone-auto-talks.mjs';
import {
  pickAvatarAngle, angleForSeed, findCloserByPhrase, closersInstruction, AVATAR_CAMERA_ANGLES, AVATAR_SCENE_CLOSERS
} from '../avatar-scenes.mjs';
import { getHooksForNiche, avatarHookKey, avatarVoiceCode, buildLockedVoiceLine, buildAvatarVideoPrompt } from '../avatar-hooks.mjs';
import { buildCloneVideoPrompt, cloneActivePhrases, CLONE_DEFAULT_PHRASES } from '../clone-video.mjs';

const base = { id: 'c1', igHandle: '@negocio', avatarConfig: { photoUrl: 'https://x/y.jpg' }, niche: 'fitness', cloneConfig: { autoTalks: { enabled: true } } };
const at = (h) => new Date(2026, 11, 23, h, 0);

test('normalizeAutoTalks: apagada por defecto (beta) y valida la fecha', () => {
  assert.equal(normalizeAutoTalks().enabled, false);
  assert.equal(normalizeAutoTalks({ enabled: true }).enabled, true);
  assert.equal(normalizeAutoTalks({ enabled: false }).enabled, false);
  assert.equal(normalizeAutoTalks({ lastRunDay: 'ayer' }).lastRunDay, '');
  assert.equal(normalizeAutoTalks({ lastRunDay: '2026-12-23' }).lastRunDay, '2026-12-23');
});

test('isAutoTalkDue: hora, una por día, foto, usuario y pausa', () => {
  assert.equal(isAutoTalkDue(base, at(AUTO_TALK_HOUR + 1)), true);
  assert.equal(isAutoTalkDue(base, at(Math.max(0, AUTO_TALK_HOUR - 1))), AUTO_TALK_HOUR === 0);
  const done = { ...base, cloneConfig: { autoTalks: { enabled: true, lastRunDay: localDayKey(at(15)) } } };
  assert.equal(isAutoTalkDue(done, at(15)), false);
  assert.equal(isAutoTalkDue({ ...base, avatarConfig: {} }, at(15)), false);
  assert.equal(isAutoTalkDue({ ...base, igHandle: '' }, at(15)), false);
  assert.equal(isAutoTalkDue({ ...base, cloneConfig: { autoTalks: { enabled: false } } }, at(15)), false);
});

test('pickAutoTalkTopic: dossier primero y sin repetir', () => {
  const c = { ...base, nicheDossier: { frequentQuestions: ['¿Cuántas veces entreno por semana?'], painPoints: ['No tengo tiempo para entrenar'] } };
  const t1 = pickAutoTalkTopic(c, []);
  assert.equal(t1, '¿Cuántas veces entreno por semana?');
  assert.equal(pickAutoTalkTopic(c, [t1]), 'No tengo tiempo para entrenar');
  assert.ok(pickAutoTalkTopic(base, []).length > 5); // sin dossier usa los del nicho
});

test('pendingAutoTalk: retoma solo automáticas sin terminar y con menos de 3 intentos', () => {
  const c = { cloneTalks: [
    { id: 'a', auto: true, status: 'done' },
    { id: 'b', auto: true, status: 'error', autoAttempts: 3 },
    { id: 'm', status: 'error' },
    { id: 'c', auto: true, status: 'error', autoAttempts: 1 }
  ] };
  assert.equal(pendingAutoTalk(c)?.id, 'c');
  assert.equal(pendingAutoTalk({ cloneTalks: [] }), null);
});

test('parseAutoTalkResponse limpia comillas y duplicados', () => {
  const r = parseAutoTalkResponse({ title: 'Mitos', phrases: ['"Hola, ¿cómo va?"', 'Hola, ¿cómo va?', 'Te cuento algo', 'Seguime para más'] });
  assert.deepEqual(r.phrases, ['Hola, ¿cómo va?', 'Te cuento algo', 'Seguime para más']);
  assert.equal(r.title, 'Mitos');
  assert.equal(parseAutoTalkResponse({ phrases: ['una', 'dos'] }), null);
  assert.equal(parseAutoTalkResponse(null), null);
});

test('buildAutoTalkPrompt incluye tema y frases ya grabadas', () => {
  const p = buildAutoTalkPrompt({ client: base, topic: 'Cómo arrancar', knownPhrases: ['Mirá esto'] });
  assert.match(p, /Cómo arrancar/);
  assert.match(p, /"Mirá esto"/);
});

test('ángulos y cierres de escena', () => {
  assert.equal(pickAvatarAngle(0).id, AVATAR_CAMERA_ANGLES[0].id);
  assert.equal(pickAvatarAngle(AVATAR_CAMERA_ANGLES.length).id, AVATAR_CAMERA_ANGLES[0].id);
  assert.equal(pickAvatarAngle(-1).id, AVATAR_CAMERA_ANGLES.at(-1).id);
  assert.equal(angleForSeed('talk_x').id, angleForSeed('talk_x').id);
  const c = AVATAR_SCENE_CLOSERS[0];
  assert.equal(findCloserByPhrase(c.phrase.toUpperCase())?.id, c.id);
  assert.match(closersInstruction([c]), /Frase 1/);
});

test('banco de ganchos: 150+ por nicho sin repetidos', () => {
  const hooks = getHooksForNiche('trading');
  assert.ok(hooks.length >= 150, `solo ${hooks.length}`);
  assert.equal(new Set(hooks.map(avatarHookKey)).size, hooks.length);
});

test('voz fija: misma persona, misma voz (Avatar y MI clon)', () => {
  assert.equal(avatarVoiceCode('c1'), avatarVoiceCode('c1'));
  assert.notEqual(avatarVoiceCode('c1'), avatarVoiceCode('c2'));
  assert.equal(buildLockedVoiceLine({ seed: 'c1' }), buildLockedVoiceLine({ seed: 'c1' }));
  const av = buildAvatarVideoPrompt({ hooks: ['a uno', 'b dos', 'c tres'], voiceSeed: 'c1', angle: 'selfie_mano', closers: [AVATAR_SCENE_CLOSERS[1]] });
  assert.ok(av.includes(avatarVoiceCode('c1')));
  assert.match(av, /selfi/);
  assert.ok(av.includes(AVATAR_SCENE_CLOSERS[1].gesture));
  assert.match(av, /Nunca sin remera/); // los cierres salían sin remera: la ropa va fija en todo video del avatar
  const cl = buildCloneVideoPrompt({ phrases: ['hola che'], voiceSeed: 'c1', angle: 'escritorio' });
  assert.ok(cl.includes(avatarVoiceCode('c1')));
  assert.match(cl, /escritorio/);
});

test('frases de MI clon: banco grande, propias primero y las quitadas no vuelven', () => {
  assert.ok(CLONE_DEFAULT_PHRASES.length >= 140);
  assert.equal(cloneActivePhrases().length, CLONE_DEFAULT_PHRASES.length);
  const act = cloneActivePhrases({ customPhrases: ['Mi frase propia', CLONE_DEFAULT_PHRASES[0]], removedPhrases: [CLONE_DEFAULT_PHRASES[1]] });
  assert.equal(act[0], 'Mi frase propia');
  assert.ok(!act.includes(CLONE_DEFAULT_PHRASES[1]));
  assert.equal(act.length, CLONE_DEFAULT_PHRASES.length); // +1 propia -1 quitada, sin duplicar la del banco
});
