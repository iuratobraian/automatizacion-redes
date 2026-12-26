import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTalkScript,
  parseTalkIdeas,
  buildTalkPhrases,
  talkCoverage,
  missingTalkPhrases,
  talkClipOrder,
  normalizeTalk,
  CLONE_TALK_PHRASE_MAX_CHARS,
  CLONE_TALK_MAX_PHRASES,
  CLONE_TALK_BANK,
  findBankTalk,
  pickTalkOpener
} from '../clone-talks.mjs';
import { clonePhraseKey } from '../clone-video.mjs';

const clip = (id, clonePhrase, extra = {}) => ({ id, category: 'mi_clon', cloneType: 'clip', clonePhrase, ...extra });

test('parseTalkScript corta por renglón, oración y comas, sin pasar el largo máximo', () => {
  const s = '1) Hoy te cuento algo. Prestá atención.\n- Lo primero es tener una bio clara, que diga qué hacés, para quién y cómo te contactan sin vueltas ni rodeos largos.';
  const out = parseTalkScript(s);
  assert.equal(out[0], 'Hoy te cuento algo.');
  assert.equal(out[1], 'Prestá atención.');
  assert.ok(out.length >= 4);
  assert.ok(out.every(p => p.length <= CLONE_TALK_PHRASE_MAX_CHARS + 1));
  assert.equal(parseTalkScript('a.\nb.\nc.', 2).length, 2);
  // Una palabra larguísima se corta sin perder letras
  assert.equal(parseTalkScript('a'.repeat(91)).join('').length, 91);
});

test('buildTalkPhrases pone arranque y cierre y nunca mete un conector dentro de una oración partida', () => {
  const ideas = parseTalkIdeas('Idea uno. Idea dos larga, que se parte en dos pedazos porque tiene muchísimas palabras y no entra en una sola frase corta del clon. Idea tres. Idea cuatro.');
  const out = buildTalkPhrases({ ideas });
  assert.equal(out[1], 'Idea uno.');
  const i = out.findIndex(p => p.startsWith('Idea dos'));
  assert.ok(!['Y aparte...', 'Encima...'].includes(out[i + 1]), 'el conector no corta la oración');
  assert.ok(out.length > ideas.flat().length);
  assert.deepEqual(buildTalkPhrases({ ideas: ['a', 'b'], withConnectors: false }), ['a', 'b']);
});

test('buildTalkPhrases: cierre que termina (nunca «Así que nada...») y conectores sin posición fija', () => {
  const ideas = ['Idea uno.', 'Idea dos.', 'Idea tres.', 'Idea cuatro.', 'Idea cinco.', 'Idea seis.'];
  const out = buildTalkPhrases({ ideas, availableKeys: new Set(['asi que nada']) });
  assert.notEqual(out.at(-1), 'Así que nada...');
  for (const bad of ['Lo segundo es esto.', 'Y lo tercero...', 'Volviendo a lo anterior...', 'Es un golazo.', 'La verdad que...']) {
    assert.ok(!out.includes(bad), `no mete «${bad}» a ciegas`);
  }
});

test('buildTalkPhrases usa el arranque pedido y puede no sumar cierre (charla automática)', () => {
  const out = buildTalkPhrases({ ideas: [['Frase a.', 'Frase b.']], opener: 'Fijate esto.', closer: false });
  assert.deepEqual(out, ['Fijate esto.', 'Frase a.', 'Frase b.']);
  assert.ok(typeof pickTalkOpener() === 'string' && pickTalkOpener().length > 3);
});

test('buildTalkPhrases prefiere conectores que ya tienen clip', () => {
  const out = buildTalkPhrases({ ideas: ['x'], availableKeys: new Set(['escucha esto']) });
  assert.equal(out[0], 'Escuchá esto.');
});

test('banco de charlas listas: muchas, ids y ganchos únicos, frases cortas', () => {
  assert.ok(CLONE_TALK_BANK.length >= 50, `charlas: ${CLONE_TALK_BANK.length}`);
  const ids = CLONE_TALK_BANK.map(t => t.id);
  assert.equal(new Set(ids).size, ids.length, 'ids únicos');
  const titles = CLONE_TALK_BANK.map(t => clonePhraseKey(t.title));
  assert.equal(new Set(titles).size, titles.length, 'títulos únicos');
  const hooks = CLONE_TALK_BANK.map(t => clonePhraseKey(t.phrases[0]));
  assert.equal(new Set(hooks).size, hooks.length, 'un gancho no se repite entre charlas');
  for (const t of CLONE_TALK_BANK) {
    assert.ok(t.phrases.length >= 6 && t.phrases.length <= CLONE_TALK_MAX_PHRASES, t.id);
    assert.ok(t.phrases.every(p => p.length <= CLONE_TALK_PHRASE_MAX_CHARS), t.id);
    assert.equal(new Set(t.phrases.map(clonePhraseKey)).size, t.phrases.length, `sin frases repetidas: ${t.id}`);
  }
  assert.ok(CLONE_TALK_BANK.some(t => t.rubro !== 'general'), 'hay charlas por rubro');
});

test('findBankTalk encuentra por título (sin importar tildes) o id', () => {
  const t = CLONE_TALK_BANK[0];
  assert.equal(findBankTalk(t.title.toUpperCase())?.id, t.id);
  assert.equal(findBankTalk(t.id)?.id, t.id);
  assert.equal(findBankTalk('Un tema que no está en el banco'), null);
  assert.equal(findBankTalk(''), null);
});

test('buildTalkPhrases no suma arranque ni cierre a una charla del banco (ya abre con gancho y cierra con invitación)', () => {
  const t = CLONE_TALK_BANK[0];
  assert.deepEqual(buildTalkPhrases({ ideas: [t.phrases], withConnectors: true }), t.phrases);
});

test('talkCoverage usa clips sueltos y una toma entera solo si la charla la dice seguida', () => {
  const uploads = [
    clip('u1', 'Así que nada...'),
    clip('u2', 'Segundo. | Tercero.'),
    clip('u3', 'Borrada.', { status: 'trashed' }),
    clip('u4', 'Uno.', { cloneType: 'complete' })
  ];
  const cov = talkCoverage(['Uno.', 'Segundo.', 'Tercero.', 'Borrada.', 'así que nada'], uploads);
  assert.deepEqual(cov.map(c => c.uploadId), [null, 'u2', 'u2', null, 'u1']);
  assert.deepEqual(missingTalkPhrases(cov), ['Uno.', 'Borrada.']);
  assert.deepEqual(talkClipOrder(cov), ['u2', 'u1']);
  // Separadas o en otro orden, la toma entera no sirve (el clon diría frases de más)
  const cov2 = talkCoverage(['Tercero.', 'Segundo.'], uploads);
  assert.deepEqual(cov2.map(c => c.uploadId), [null, null]);
});

test('talkClipOrder repite un conector si la charla lo dice dos veces', () => {
  const cov = talkCoverage(['Encima...', 'a', 'Encima...'], [clip('c', 'Encima...'), clip('a', 'a')]);
  assert.deepEqual(talkClipOrder(cov), ['c', 'a', 'c']);
});

test('normalizeTalk limpia y acota la charla', () => {
  const t = normalizeTalk({ id: '../x', script: 'Hola. Chau.', status: 'raro', joinMode: 'directo' });
  assert.equal(t.id, 'x');
  assert.deepEqual(t.phrases, ['Hola.', 'Chau.']);
  assert.equal(t.status, 'draft');
  assert.equal(t.joinMode, 'directo');
  assert.equal(t.title, 'Hola.');
});

test('buildTalkPhrases no repite un conector que ya está en la charla y normalizeTalk acepta «review»', () => {
  const out = buildTalkPhrases({ ideas: ['Uno.', 'Y fijate una cosa.', 'Tres.', 'Cuatro.', 'Probalo y contame.'], closer: true });
  const keys = out.map(clonePhraseKey);
  assert.equal(new Set(keys).size, keys.length, `sin repetidas: ${out.join(' | ')}`);
  assert.equal(normalizeTalk({ phrases: ['a b', 'c d'], status: 'review' }).status, 'review');
});
