import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHITE_LOOK_ID, ensureWhiteLook, normalizeLooks, findLook, unassignedTakes, parseLookGroups, applyLookGroups,
  buildLooksPrompt, isAvatarFolderVideo, groupByLook
} from '../avatar-looks.mjs';

const clip = (id, extra = {}) => ({ id, type: 'video', category: 'avatar', groupId: 'folder_avatar', ...extra });

test('ensureWhiteLook crea el look de remera blanca una sola vez', () => {
  const c = {};
  assert.equal(ensureWhiteLook(c), WHITE_LOOK_ID);
  ensureWhiteLook(c);
  assert.equal(c.avatarConfig.looks.length, 1);
  assert.equal(findLook(c, WHITE_LOOK_ID).name, 'Remera blanca');
});

test('normalizeLooks limpia ids, saca repetidos y pone nombre', () => {
  const out = normalizeLooks([{ id: 'look a!' }, { id: 'looka' }, { id: '' }, { id: 'b', name: '  Campera   negra ' }]);
  assert.deepEqual(out.map(l => l.id), ['looka', 'b']);
  assert.equal(out[0].name, 'Look');
  assert.equal(out[1].name, 'Campera negra');
});

test('unassignedTakes agrupa por toma y saltea los que ya tienen look, papelera e imágenes', () => {
  const uploads = [
    clip('a1', { avatarSourceId: 'T1' }), clip('a2', { avatarSourceId: 'T1' }),
    clip('b1', { cloneLegacy: true, category: 'avatar', cloneSourceId: 'T2' }),
    clip('c1', { avatarLookId: 'x' }),
    clip('d1', { status: 'trashed' }),
    clip('e1', { type: 'image' }),
    { id: 'z', type: 'video', category: 'otro' }
  ];
  const takes = unassignedTakes(uploads);
  assert.deepEqual(takes.map(t => [t.key, t.uploads.length]), [['T1', 2], ['T2', 1]]);
  assert.equal(isAvatarFolderVideo(uploads[6]), false);
});

test('parseLookGroups valida índices, respeta ids conocidos y deja solas las fotos que faltan', () => {
  const g = parseLookGroups({ groups: [
    { lookId: WHITE_LOOK_ID, name: 'Remera blanca', fotos: [1, 3, 3, 9] },
    { lookId: 'inventado', name: 'Campera negra', fotos: ['2'] },
    { lookId: '', name: 'vacío', fotos: [] }
  ] }, 4, [WHITE_LOOK_ID]);
  assert.deepEqual(g, [
    { lookId: WHITE_LOOK_ID, name: 'Remera blanca', takes: [0, 2] },
    { lookId: '', name: 'Campera negra', takes: [1] },
    { lookId: '', name: '', takes: [3] }
  ]);
  assert.deepEqual(parseLookGroups(null, 2), [{ lookId: '', name: '', takes: [0] }, { lookId: '', name: '', takes: [1] }]);
});

test('applyLookGroups marca todos los clips de cada toma y crea los looks nuevos con portada', () => {
  const c = { uploads: [clip('a1', { avatarSourceId: 'T1' }), clip('a2', { avatarSourceId: 'T1' }), clip('b1')] };
  ensureWhiteLook(c);
  const takes = unassignedTakes(c.uploads);
  const marked = applyLookGroups(c, takes, [
    { lookId: WHITE_LOOK_ID, name: '', takes: [0] },
    { lookId: '', name: 'Campera negra', takes: [1] }
  ], [undefined, '/agency-uploads/x/look.jpg']);
  assert.equal(marked, 3);
  assert.equal(c.uploads[0].avatarLookId, WHITE_LOOK_ID);
  assert.equal(c.uploads[1].avatarLookId, WHITE_LOOK_ID);
  const nuevo = c.avatarConfig.looks.find(l => l.name === 'Campera negra');
  assert.ok(nuevo && nuevo.id !== WHITE_LOOK_ID);
  assert.equal(nuevo.photoUrl, '/agency-uploads/x/look.jpg');
  assert.equal(nuevo.coverUploadId, 'b1');
  assert.equal(c.uploads[2].avatarLookId, nuevo.id);
  assert.deepEqual([...groupByLook(c.uploads).keys()].sort(), [nuevo.id, WHITE_LOOK_ID].sort());
});

test('buildLooksPrompt nombra los looks que ya existen', () => {
  const p = buildLooksPrompt({ count: 3, refs: [{ id: WHITE_LOOK_ID, name: 'Remera blanca' }] });
  assert.match(p, /Foto 1…Foto 3/);
  assert.match(p, /look_remera_blanca = «Remera blanca»/);
  assert.match(buildLooksPrompt({ count: 1 }), /Todavía no hay looks/);
});
