import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAutoTalks, pickAutoTalkTopic, isAutoTalkDue, pendingAutoTalk, reviewAutoTalk, parseAutoTalkResponse,
  buildAutoTalkPrompt, buildAutoTalkReviewPrompt, localDayKey, AUTO_TALK_HOUR, autoTalkTopics, usesAgencyTalkBank, bankAutoTalk
} from '../clone-auto-talks.mjs';
import { CLONE_TALK_BANK } from '../clone-talks.mjs';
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

test('buildAutoTalkPrompt incluye tema, arranque y frases grabadas con contenido (no conectores sueltos)', () => {
  const p = buildAutoTalkPrompt({ client: base, topic: 'Cómo arrancar', knownPhrases: ['Mirá esto', 'No hace falta ser experto.'], opener: 'Escuchá esto.' });
  assert.match(p, /Cómo arrancar/);
  assert.match(p, /"No hace falta ser experto\."/);
  assert.doesNotMatch(p, /"Mirá esto"/);
  assert.match(p, /ya arranca con la frase «Escuchá esto\.»/);
  assert.match(p, /monólogo/);
});

test('buildAutoTalkReviewPrompt pasa las frases en orden y pide no tocar las que están bien', () => {
  const p = buildAutoTalkReviewPrompt({ topic: 'Trading', opener: 'Fijate esto.', phrases: ['Uno dos tres cuatro.', 'Cinco seis siete ocho.'] });
  assert.match(p, /\["Uno dos tres cuatro\.","Cinco seis siete ocho\."\]/);
  assert.match(p, /Fijate esto\./);
  assert.match(p, /EXACTAMENTE igual/);
});

test('charla diaria de la agencia: usa el banco de charlas listas, en orden y sin repetir', () => {
  const agency = { ...base, niche: 'marketing', cloneTalks: [] };
  assert.equal(usesAgencyTalkBank(agency), true);
  assert.equal(usesAgencyTalkBank(base), false);
  const first = CLONE_TALK_BANK[0].title;
  assert.equal(pickAutoTalkTopic(agency, []), first);
  assert.equal(pickAutoTalkTopic(agency, [first]), CLONE_TALK_BANK[1].title);
  // Aunque se pierda la lista de temas usados, no repite una charla que ya tiene
  const withTalk = { ...agency, cloneTalks: [{ id: 'x', title: first, topic: first }] };
  assert.equal(pickAutoTalkTopic(withTalk, []), CLONE_TALK_BANK[1].title);
});

test('los clientes de otros rubros no reciben las charlas de la agencia', () => {
  const titles = new Set(CLONE_TALK_BANK.map(t => t.title));
  for (const niche of ['fitness', 'gastronomia', 'estetica', 'inmobiliaria', '']) {
    assert.ok(!autoTalkTopics({ niche }).some(t => titles.has(t)), niche || 'sin rubro');
  }
  // Ni aunque su dossier traiga un tema igual al título de una charla del banco
  const same = `¿${CLONE_TALK_BANK[0].title.toLowerCase()}?`;
  const c = { niche: 'fitness', nicheDossier: { frequentQuestions: [same, '¿Cuántas veces entreno por semana?'] } };
  assert.equal(pickAutoTalkTopic(c, []), '¿Cuántas veces entreno por semana?');
});

test('pickAutoTalkTopic: con todo usado vuelve al tema usado hace más tiempo y tolera usedTopics roto', () => {
  const topics = autoTalkTopics(base);
  const history = [...topics.slice(1), topics[0]]; // el primero se usó hace poco, el segundo es el más viejo
  assert.equal(pickAutoTalkTopic(base, history), topics[1]);
  assert.equal(pickAutoTalkTopic(base, [...history, topics[1]]), topics[2]);
  assert.equal(pickAutoTalkTopic(base, null), topics[0]);
  assert.equal(pickAutoTalkTopic(base, 'texto'), topics[0]);
});

test('charla del banco: no depende de lo que conteste la IA', () => {
  const t = CLONE_TALK_BANK[0];
  assert.deepEqual(parseAutoTalkResponse({ basura: true }, t.title), { title: t.title, phrases: t.phrases, bankId: t.id });
  assert.deepEqual(parseAutoTalkResponse(null, t.title)?.phrases, t.phrases);
  assert.equal(bankAutoTalk('Tema inventado por la IA'), null);
  const p = buildAutoTalkPrompt({ client: { niche: 'marketing' }, topic: t.title });
  assert.match(p, /ya está escrita/);
  assert.ok(p.includes(JSON.stringify(t.phrases[0])));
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
  assert.match(av, /remera blanca lisa/); // la ropa va fija en todo video del avatar (sin disparadores negativos en Gemini)
  const banned = /persona real|mismo rostro|tatuajes|torso|sin remera|fotorrealista|voz real|foto de perfil|idénticos a la foto|pijama/i;
  assert.doesNotMatch(av, banned);
  const avKeep = buildAvatarVideoPrompt({ hooks: ['a uno', 'b dos', 'c tres'], businessName: 'Karen', niche: 'marketing', voiceSeed: 'c1', angle: 'selfie_lateral', mood: 'inspirador', keepPhoto: true });
  assert.doesNotMatch(avKeep, banned);
  assert.doesNotMatch(avKeep, /para la marca Karen/i);
  const cl = buildCloneVideoPrompt({ phrases: ['hola che'], voiceSeed: 'c1', angle: 'escritorio' });
  assert.ok(cl.includes(avatarVoiceCode('c1')));
  assert.match(cl, /escritorio/);
  assert.doesNotMatch(cl, banned);
});

test('frases de MI clon: banco grande, propias primero y las quitadas no vuelven', () => {
  assert.ok(CLONE_DEFAULT_PHRASES.length >= 140);
  assert.equal(cloneActivePhrases().length, CLONE_DEFAULT_PHRASES.length);
  const act = cloneActivePhrases({ customPhrases: ['Mi frase propia', CLONE_DEFAULT_PHRASES[0]], removedPhrases: [CLONE_DEFAULT_PHRASES[1]] });
  assert.equal(act[0], 'Mi frase propia');
  assert.ok(!act.includes(CLONE_DEFAULT_PHRASES[1]));
  assert.equal(act.length, CLONE_DEFAULT_PHRASES.length); // +1 propia -1 quitada, sin duplicar la del banco
});

test('una charla automática «para revisar» no se graba sola: espera la confirmación', () => {
  const c = { cloneTalks: [{ id: 'r', auto: true, status: 'review' }, { id: 'm', status: 'draft' }] };
  assert.equal(pendingAutoTalk(c), null);
  assert.equal(reviewAutoTalk(c)?.id, 'r');
  assert.equal(reviewAutoTalk({ cloneTalks: [{ id: 'x', auto: true, status: 'error' }] }), null);
});
