import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLONE_WORDS_PER_TAKE, CLONE_WORD_GROUPS, CLONE_WORD_UNITS,
  cloneActiveWords, speechTokens, planCloneSpeech, recordedCloneUnits
} from '../clone-words.mjs';
import { clonePhraseKey, buildCloneVideoPrompt } from '../clone-video.mjs';
import { normalizeTalk, talkCoverage, missingTalkPhrases } from '../clone-talks.mjs';

test('el banco de palabras carga grupos sin repetidas', () => {
  assert.equal(CLONE_WORDS_PER_TAKE, 6);
  assert.ok(CLONE_WORD_GROUPS.length >= 5);
  const keys = CLONE_WORD_UNITS.map(clonePhraseKey);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.includes('hola'));
  assert.ok(keys.includes('vos'));
});

test('cloneActiveWords suma las propias y saca las quitadas', () => {
  const words = cloneActiveWords({ customPhrases: ['Che'], removedPhrases: ['hola'] });
  assert.equal(words[0], 'Che');
  assert.ok(!words.map(clonePhraseKey).includes('hola'));
});

test('speechTokens marca la palabra que cierra una pregunta', () => {
  const t = speechTokens('Hola, ¿cómo estás?');
  assert.deepEqual(t.map(x => x.word), ['Hola', 'cómo', 'estás']);
  assert.deepEqual(t.map(x => x.ask), [false, false, true]);
});

test('planCloneSpeech usa la expresión más larga y deja sueltas las desconocidas', () => {
  const plan = planCloneSpeech('Hola, te hago una pregunta: vos zapallo', ['Hola', 'te hago una pregunta', 'te', 'vos']);
  assert.deepEqual(plan, ['Hola', 'te hago una pregunta', 'vos', 'zapallo']);
});

test('una expresión de pregunta solo entra donde el texto pregunta', () => {
  const units = ['¿Sabés qué?', 'sabés', 'qué'];
  assert.deepEqual(planCloneSpeech('sabés qué es esto', units), ['sabés', 'qué', 'es', 'esto']);
  assert.deepEqual(planCloneSpeech('¿sabés qué?', units), ['¿Sabés qué?']);
});

test('planCloneSpeech respeta el tope de unidades', () => {
  assert.equal(planCloneSpeech('a b c d e f', [], { max: 3 }).length, 3);
});

test('recordedCloneUnits toma clips sueltos de MI clon y no tomas enteras ni del Avatar', () => {
  const out = recordedCloneUnits([
    { category: 'mi_clon', clonePhrase: 'Hola', cloneUnit: 'palabra' },
    { category: 'avatar', clonePhrase: 'Che', isCloneVideo: true, cloneLegacy: true },
    { category: 'mi_clon', clonePhrase: 'a | b | c' },
    { category: 'mi_clon', clonePhrase: 'vos', cloneType: 'complete' },
    { category: 'avatar', clonePhrase: 'yo', avatarTalkClip: true },
    { category: 'mi_clon', clonePhrase: 'che', status: 'trashed' }
  ]);
  assert.deepEqual(out, ['Hola']);
});

test('un texto de palabras queda como charla kind palabras y cubre con clips del clon', () => {
  const talk = normalizeTalk({ title: 'x', phrases: ['Hola', 'vos'], look: 'clon', kind: 'palabras', joinMode: 'directo' });
  assert.equal(talk.kind, 'palabras');
  assert.equal(talk.joinMode, 'directo');
  const uploads = [{ id: 'u1', category: 'mi_clon', isCloneVideo: true, cloneType: 'clip', cloneUnit: 'palabra', clonePhrase: 'Hola' }];
  const missing = missingTalkPhrases(talkCoverage(talk.phrases, uploads, { look: 'clon', kind: 'palabras' }));
  assert.deepEqual(missing, ['vos']);
});

test('el prompt de palabras pide tono neutro, pausas y ~10 s', () => {
  const p = buildCloneVideoPrompt({ phrases: ['Hola', 'vos', 'yo', 'que', 'con', 'su'], unit: 'palabra' });
  assert.match(p, /10 segundos/);
  assert.match(p, /pausa/i);
});

test('el corte acepta palabras cortas solo si se pide minSeg chico', async () => {
  const { phraseSegmentsFromSilences } = await import('../avatar-split.mjs');
  // 3 palabras de ~0,4 s separadas por pausas de 0,7 s
  const sils = [{ start: 0, end: 0.5 }, { start: 0.9, end: 1.6 }, { start: 2.0, end: 2.7 }, { start: 3.1, end: 3.6 }];
  assert.equal(phraseSegmentsFromSilences(sils, 3.6, { phrases: 3 }), null);
  const segs = phraseSegmentsFromSilences(sils, 3.6, { phrases: 3, minSeg: 0.3 });
  assert.equal(segs.length, 3);
});

test('palabras con guion o barra se separan y las frases largas propias no entran', async () => {
  const { isCloneWordUnit } = await import('../clone-words.mjs');
  assert.deepEqual(speechTokens('post-venta online/offline').map(t => t.word), ['post', 'venta', 'online', 'offline']);
  assert.equal(isCloneWordUnit('una frase vieja demasiado larga para ser una palabra'), false);
  const words = cloneActiveWords({ customPhrases: ['una frase vieja demasiado larga para ser una palabra', 'Che'] });
  assert.equal(words[0], 'Che');
});

test('la migración pasa lo viejo de MI clon a Avatar y no lo mezcla con palabras', async () => {
  const { migrateLegacyCloneUploads } = await import('../clone-talks.mjs');
  const client = { uploads: [
    { id: 'a', category: 'mi_clon', isCloneVideo: true, cloneType: 'clip', clonePhrase: 'Hola' },
    { id: 'b', category: 'mi_clon', isCloneVideo: true, cloneType: 'complete', clonePhrase: '' },
    { id: 'c', category: 'mi_clon', isCloneVideo: true, cloneType: 'clip', cloneUnit: 'palabra', clonePhrase: 'Hola' },
    { id: 'd', category: 'avatar', avatarTalkClip: true, clonePhrase: 'Hola' }
  ] };
  assert.equal(migrateLegacyCloneUploads(client), 2);
  assert.equal(migrateLegacyCloneUploads(client), 0);
  const [a, b, c] = client.uploads;
  assert.equal(a.groupId, 'folder_avatar');
  assert.equal(a.cloneLegacy, true);
  assert.equal(b.avatarTalkVideo, true);
  assert.equal(c.category, 'mi_clon');
  // Charla vieja de frases: usa el clip viejo; texto de palabras: usa la palabra suelta.
  assert.equal(talkCoverage(['Hola'], client.uploads, { look: 'clon' })[0].uploadId, 'a');
  assert.equal(talkCoverage(['Hola'], client.uploads, { look: 'clon', kind: 'palabras' })[0].uploadId, 'c');
  assert.equal(talkCoverage(['Hola'], client.uploads, { look: 'avatar' })[0].uploadId, 'd');
});
