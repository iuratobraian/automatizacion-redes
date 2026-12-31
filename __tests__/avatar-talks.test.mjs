// Charlas largas del Avatar: las nuevas se arman solo con clips de charlas del Avatar y no se mezclan
// con los clips viejos de MI clon (cambia la ropa y el corte se notaría).
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTalk, talkCoverage, missingTalkPhrases, normalizeTalkLook, isAvatarTalkClip, clipPhraseText } from '../clone-talks.mjs';
import { cloneVocabularySize } from '../clone-auto-talks.mjs';
import { buildCloneVideoPrompt } from '../clone-video.mjs';

const clonClip = { id: 'c1', category: 'mi_clon', isCloneVideo: true, cloneType: 'clip', clonePhrase: 'Hola, ¿cómo estás?' };
const avatarClip = { id: 'a1', category: 'avatar', isAvatarHook: true, avatarTalkClip: true, cloneType: 'clip', clonePhrase: 'Te cuento algo', avatarPhrase: 'Te cuento algo' };
const avatarHook = { id: 'h1', category: 'avatar', isAvatarHook: true, avatarPhrase: 'Hola, ¿cómo estás?' };
const avatarComplete = { id: 'v1', category: 'avatar', avatarTalkVideo: true, cloneType: 'complete', clonePhrase: 'Te cuento algo' };

test('normalizeTalk: sin look es charla vieja de MI clon; el look avatar se guarda', () => {
  assert.equal(normalizeTalk({ phrases: ['a uno', 'b dos'] }).look, 'clon');
  assert.equal(normalizeTalk({ phrases: ['a uno', 'b dos'], look: 'avatar' }).look, 'avatar');
  assert.equal(normalizeTalkLook('cualquiera'), 'clon');
});

test('talkCoverage: una charla del Avatar solo usa clips de charlas del Avatar', () => {
  const uploads = [clonClip, avatarClip, avatarHook, avatarComplete];
  const cov = talkCoverage(['Hola, ¿cómo estás?', 'Te cuento algo'], uploads, { look: 'avatar' });
  assert.equal(cov[0].uploadId, null, 'ni el clip de MI clon ni el gancho del Avatar cubren la frase');
  assert.equal(cov[1].uploadId, 'a1');
  assert.deepEqual(missingTalkPhrases(cov), ['Hola, ¿cómo estás?']);
});

test('talkCoverage: una charla vieja de MI clon no toma clips del Avatar', () => {
  const cov = talkCoverage(['Hola, ¿cómo estás?', 'Te cuento algo'], [clonClip, avatarClip]);
  assert.equal(cov[0].uploadId, 'c1');
  assert.equal(cov[1].uploadId, null);
});

test('isAvatarTalkClip y clipPhraseText', () => {
  assert.equal(isAvatarTalkClip(avatarClip), true);
  assert.equal(isAvatarTalkClip(avatarComplete), false);
  assert.equal(isAvatarTalkClip(avatarHook), false);
  assert.equal(clipPhraseText(avatarHook), 'Hola, ¿cómo estás?');
});

test('cloneVocabularySize: cuenta las frases del Avatar por defecto y las de MI clon con look clon', () => {
  const uploads = [clonClip, avatarClip, avatarComplete];
  assert.equal(cloneVocabularySize(uploads), 1);
  assert.equal(cloneVocabularySize(uploads, { look: 'clon' }), 1);
  assert.equal(cloneVocabularySize([avatarHook]), 0);
});

test('buildCloneVideoPrompt look avatar: remera blanca, mismo fondo y pausas para cortar', () => {
  const p = buildCloneVideoPrompt({ phrases: ['uno dos', 'tres cuatro', 'cinco seis'], look: 'avatar', voiceSeed: 'x' });
  assert.match(p, /remera blanca/);
  assert.match(p, /no cambies de lugar/);
  assert.match(p, /pausa silenciosa/);
  assert.doesNotMatch(p, /misma ropa/);
  // Por defecto MI clon también lleva remera blanca unificada; solo el modo legado mantiene la ropa de la foto.
  const nuevoClon = buildCloneVideoPrompt({ phrases: ['uno dos', 'tres cuatro'], voiceSeed: 'x' });
  assert.match(nuevoClon, /remera blanca/);
  const viejo = buildCloneVideoPrompt({ phrases: ['uno dos', 'tres cuatro'], voiceSeed: 'x', matchAvatarWardrobe: false });
  assert.doesNotMatch(viejo, /remera blanca/);
});

test('talkCoverage: una frase del Avatar ya grabada con otro look se reutiliza (y gana la del look actual)', () => {
  const clip = (id, phrase, lookId) => ({ id, category: 'avatar', isAvatarHook: true, avatarTalkClip: true, cloneType: 'clip', clonePhrase: phrase, avatarPhrase: phrase, avatarLookId: lookId });
  const uploads = [clip('viejo', 'Y fijate una cosa.', 'look_borrado'), clip('actual', 'Y fijate una cosa.', 'look_actual'), clip('otro', 'Te cuento algo', 'look_otro'), clip('apagado', 'Probalo y contame.', 'look_apagado')];
  const cov = talkCoverage(['Y fijate una cosa.', 'Te cuento algo', 'Probalo y contame.'], uploads, { look: 'avatar', lookId: 'look_actual', disabledLookIds: new Set(['look_apagado']) });
  assert.equal(cov[0].uploadId, 'actual', 'con dos clips de la misma frase usa el del look actual');
  assert.equal(cov[1].uploadId, 'otro', 'la frase grabada con otro look ya no se vuelve a pedir');
  assert.equal(cov[2].uploadId, null, 'un look apagado no se usa');
  assert.deepEqual(missingTalkPhrases(cov), ['Probalo y contame.']);
});
