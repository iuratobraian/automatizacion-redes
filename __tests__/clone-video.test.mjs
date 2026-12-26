import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLONE_PHRASE_GROUPS,
  CLONE_DEFAULT_PHRASES,
  CLONE_CONNECTOR_CHIPS,
  cloneActivePhrases,
  clonePhraseKey,
  pickUnusedClonePhrases,
  markClonePhrasesUsed,
  parseCloneScriptPhrases,
  groupClonePhrases,
  buildCloneVideoPrompt,
  normalizeCloneJoinMode
} from '../clone-video.mjs';

const BASE_KEYS = ['arranques', 'transiciones', 'enfasis', 'suavizadores', 'reacciones', 'cierres'];

test('CLONE_PHRASE_GROUPS y CLONE_DEFAULT_PHRASES incluyen las categorías rioplatenses', () => {
  assert.deepEqual(CLONE_PHRASE_GROUPS.slice(0, BASE_KEYS.length).map(g => g.key), BASE_KEYS);
  const flat = CLONE_PHRASE_GROUPS.flatMap(g => g.phrases);
  // Mismas frases que los grupos (sin perder ni sumar ninguna); los conectores van primero y en su orden.
  assert.deepEqual([...CLONE_DEFAULT_PHRASES].sort(), [...flat].sort());
  const baseFlat = CLONE_PHRASE_GROUPS.slice(0, BASE_KEYS.length).flatMap(g => g.phrases);
  assert.deepEqual(CLONE_DEFAULT_PHRASES.slice(0, baseFlat.length), baseFlat);
  assert.ok(CLONE_DEFAULT_PHRASES.length >= 30);
});

test('banco de frases del clon: muchos grupos nuevos, cortas y sin repetidas', () => {
  const bank = CLONE_PHRASE_GROUPS.slice(BASE_KEYS.length);
  assert.ok(bank.length >= 20, `grupos nuevos: ${bank.length}`);
  assert.ok(bank.some(g => g.key.startsWith('rubro_')), 'hay grupos por rubro de cliente');
  const keys = CLONE_PHRASE_GROUPS.map(g => g.key);
  assert.equal(new Set(keys).size, keys.length, 'claves de grupo únicas');
  const all = CLONE_PHRASE_GROUPS.flatMap(g => g.phrases);
  assert.ok(all.length >= 1000, `frases: ${all.length}`);
  assert.equal(new Set(all.map(clonePhraseKey)).size, all.length, 'ninguna frase repetida (por clonePhraseKey)');
  assert.ok(bank.every(g => g.label && g.phrases.every(p => p.length <= 90)), 'frases de ~3 s');
});

test('CLONE_DEFAULT_PHRASES rota de a 3 entre grupos: una toma no junta 3 frases del mismo tema seguido', () => {
  const bank = CLONE_PHRASE_GROUPS.slice(BASE_KEYS.length);
  const start = CLONE_DEFAULT_PHRASES.length - bank.reduce((n, g) => n + g.phrases.length, 0);
  assert.deepEqual(CLONE_DEFAULT_PHRASES.slice(start, start + 3), bank[0].phrases.slice(0, 3));
  assert.deepEqual(CLONE_DEFAULT_PHRASES.slice(start + 3, start + 6), bank[1].phrases.slice(0, 3));
  // Grabada la primera toma del banco, la siguiente ya es de otro tema
  const next = pickUnusedClonePhrases(CLONE_DEFAULT_PHRASES, CLONE_DEFAULT_PHRASES.slice(0, start + 3), 3);
  assert.deepEqual(next, bank[1].phrases.slice(0, 3));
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

test('markClonePhrasesUsed recuerda más frases que el banco entero (no recicla las ya grabadas)', () => {
  const out = markClonePhrasesUsed([], CLONE_DEFAULT_PHRASES);
  assert.equal(out.length, CLONE_DEFAULT_PHRASES.length);
  assert.deepEqual(pickUnusedClonePhrases(CLONE_DEFAULT_PHRASES, out, 3), []);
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
  assert.match(pKeep, /fondo interior moderno/i);
  assert.match(pKeep, /remera blanca/i);
  assert.match(pKeep, /español rioplatense/i);
  assert.match(pKeep, /postura neutra/i);
  assert.match(pKeep, /0\.7 segundos/i);
  assert.match(pKeep, /sonrisa leve y calma/i);

  const pLegacyKeep = buildCloneVideoPrompt({
    phrases: ['Mirá, te digo la verdad.', 'Posta que funciona.'],
    keepBackground: true,
    matchAvatarWardrobe: false
  });
  assert.match(pLegacyKeep, /mismo fondo difuminado/i);

  const pStudio = buildCloneVideoPrompt({
    phrases: ['Hola a todos.'],
    keepBackground: false,
    matchAvatarWardrobe: false
  });
  assert.match(pStudio, /estudio profesional moderno/i);
  assert.doesNotMatch(pStudio, /0\.7 segundos/i);
});

test('cloneActivePhrases con includeAgency false excluye las frases de la agencia pero no conectores ni custom', () => {
  const cfg = { customPhrases: ['Frase propia del cliente.'] };
  const sinAgencia = cloneActivePhrases(cfg, { includeAgency: false });
  assert.ok(!sinAgencia.includes('Dirijo una agencia de redes sociales.'));
  assert.ok(sinAgencia.includes('Mirá, te digo la verdad.'));
  assert.ok(sinAgencia.includes('Frase propia del cliente.'));

  const conAgencia = cloneActivePhrases(cfg);
  assert.ok(conAgencia.includes('Dirijo una agencia de redes sociales.'));
});

test('normalizeCloneJoinMode y chips rioplatenses', () => {
  assert.equal(normalizeCloneJoinMode('directo'), 'directo');
  assert.equal(normalizeCloneJoinMode('dinamico'), 'dinamico');
  assert.equal(normalizeCloneJoinMode('cualquier-cosa'), 'dinamico');
  assert.ok(Array.isArray(CLONE_CONNECTOR_CHIPS) && CLONE_CONNECTOR_CHIPS.length >= 5);
});
