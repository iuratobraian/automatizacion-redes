import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLONE_PHRASE_GROUPS,
  CLONE_DEFAULT_PHRASES,
  CLONE_CONNECTOR_CHIPS,
  clonePhraseKey,
  pickUnusedClonePhrases,
  markClonePhrasesUsed,
  parseCloneScriptPhrases,
  groupClonePhrases,
  buildCloneVideoPrompt,
  normalizeCloneJoinMode
} from '../clone-video.mjs';

test('CLONE_PHRASE_GROUPS y CLONE_DEFAULT_PHRASES incluyen las categorías rioplatenses', () => {
  assert.deepEqual(
    CLONE_PHRASE_GROUPS.map(g => g.key),
    ['arranques', 'transiciones', 'enfasis', 'suavizadores', 'reacciones', 'cierres']
  );
  const flat = CLONE_PHRASE_GROUPS.flatMap(g => g.phrases);
  assert.deepEqual(CLONE_DEFAULT_PHRASES, flat);
  assert.ok(CLONE_DEFAULT_PHRASES.length >= 30);
});

test('clonePhraseKey normaliza tildes, mayúsculas, signos y ×', () => {
  assert.equal(clonePhraseKey('Mirá, te digo la verdad. ×'), clonePhraseKey('mira te digo la verdad'));
  assert.equal(clonePhraseKey('¿Sabés qué pasa?'), 'sabes que pasa');
});

test('pickUnusedClonePhrases salta las creadas y nunca recicla al agotar el listado', () => {
  const candidates = ['Mirá esto.', 'El tema es que...', 'Posta que sí.', 'Probalo hoy.'];
  const first = pickUnusedClonePhrases(candidates, [], 3);
  assert.deepEqual(first, ['Mirá esto.', 'El tema es que...', 'Posta que sí.']);

  const second = pickUnusedClonePhrases(candidates, ['mira esto', 'EL TEMA ES QUE', 'Posta que sí.'], 3);
  assert.deepEqual(second, ['Probalo hoy.']);

  const exhausted = pickUnusedClonePhrases(candidates, candidates, 3);
  assert.deepEqual(exhausted, []);
});

test('markClonePhrasesUsed agrega sin duplicar por clave', () => {
  const out = markClonePhrasesUsed(['Mirá esto.'], ['mira esto', 'Posta que sí.', 'posta que si']);
  assert.deepEqual(out, ['Mirá esto.', 'Posta que sí.']);
});

test('parseCloneScriptPhrases separa por líneas y limpia viñetas/numeración', () => {
  const script = `
    1) Mirá, te digo la verdad.
    - El tema es que nadie te explica esto.

    • O sea, para que te des una idea...
  `;
  const phrases = parseCloneScriptPhrases(script);
  assert.deepEqual(phrases, [
    'Mirá, te digo la verdad.',
    'El tema es que nadie te explica esto.',
    'O sea, para que te des una idea...'
  ]);
});

test('parseCloneScriptPhrases subdivide líneas largas (>95 chars) por puntuación y respeta maxPhrases', () => {
  const longLine = 'Primera idea bastante larga para pasar el límite de caracteres sin problemas. Segunda oración clara para el video! Tercera oración breve?';
  const phrases = parseCloneScriptPhrases(longLine, 2);
  assert.equal(phrases.length, 2);
  assert.match(phrases[0], /^Primera idea/);
  assert.match(phrases[1], /^Segunda oración/);
});

test('groupClonePhrases agrupa secuencialmente sin reciclar ni duplicar frases', () => {
  const groups = groupClonePhrases(['a', 'b', 'c', 'd', 'e'], 3);
  assert.deepEqual(groups, [
    ['a', 'b', 'c'],
    ['d', 'e']
  ]);
});

test('buildCloneVideoPrompt respeta keepBackground, tono, voz e idioma rioplatense', () => {
  const pKeep = buildCloneVideoPrompt({
    phrases: ['Mirá, te digo la verdad.', 'Posta que funciona.'],
    voiceStyle: 'natural',
    language: 'es-AR',
    keepBackground: true,
    toneNotes: 'sonrisa leve y calma'
  });
  assert.match(pKeep, /mismo fondo difuminado/i);
  assert.match(pKeep, /español rioplatense/i);
  assert.match(pKeep, /postura neutra/i);
  assert.match(pKeep, /0\.7 segundos/i);
  assert.match(pKeep, /sonrisa leve y calma/i);

  const pStudio = buildCloneVideoPrompt({
    phrases: ['Hola a todos.'],
    keepBackground: false
  });
  assert.match(pStudio, /estudio profesional moderno/i);
  assert.doesNotMatch(pStudio, /0\.7 segundos/i);
});

test('normalizeCloneJoinMode y chips rioplatenses', () => {
  assert.equal(normalizeCloneJoinMode('directo'), 'directo');
  assert.equal(normalizeCloneJoinMode('dinamico'), 'dinamico');
  assert.equal(normalizeCloneJoinMode('cualquier-cosa'), 'dinamico');
  assert.ok(Array.isArray(CLONE_CONNECTOR_CHIPS) && CLONE_CONNECTOR_CHIPS.length >= 5);
});
