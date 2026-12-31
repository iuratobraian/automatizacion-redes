import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHITE_LOOK_ID, ensureWhiteLook, ensureLookForPhoto, resolveClientLookId, normalizeLooks, findLook,
  unassignedTakes, parseLookGroups, applyLookGroups, buildLooksPrompt, isAvatarFolderVideo, groupByLook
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

test('buildLooksPrompt nombra los looks que ya existen y aclara que las tomas distintas van juntas', () => {
  const p = buildLooksPrompt({ count: 3, refs: [{ id: WHITE_LOOK_ID, name: 'Remera blanca' }] });
  assert.match(p, /Foto 1…Foto 3/);
  assert.match(p, /look_remera_blanca = «Remera blanca»/);
  assert.match(p, /misma ropa en tomas o lugares distintos/i);
  assert.match(buildLooksPrompt({ count: 1 }), /Todavía no hay looks/);
});

test('unassignedTakes detecta clips con look huérfano que no existe en looks', () => {
  const uploads = [
    clip('ok1', { avatarLookId: 'look_valido' }),
    clip('h1', { avatarLookId: 'look_borrado', avatarSourceId: 'T_H' }),
    clip('h2', { avatarLookId: 'look_borrado', avatarSourceId: 'T_H' }),
    clip('s1', { avatarSourceId: 'T_S' })
  ];
  const takes = unassignedTakes(uploads, new Set(['look_valido']));
  assert.deepEqual(takes.map(t => [t.key, t.uploads.length]), [['T_H', 2], ['T_S', 1]]);
});

test('ensureLookForPhoto reutiliza el mismo look con variaciones de URL y crea uno nuevo si cambia la foto', () => {
  const c = {};
  const id1 = ensureLookForPhoto(c, 'https://res.cloudinary.com/demo/avatar.png?v=1', { name: 'Blazer negro' });
  const id2 = ensureLookForPhoto(c, 'https://res.cloudinary.com/demo/avatar.png?v=2#frag');
  assert.equal(id1, id2);
  assert.equal(c.avatarConfig.looks.length, 1);
  const id3 = ensureLookForPhoto(c, 'https://res.cloudinary.com/demo/otra-ropa.png', { name: 'Camisa' });
  assert.notEqual(id3, id1);
  assert.equal(c.avatarConfig.looks.length, 2);
  assert.equal(c.avatarConfig.currentLookId, id3);
});

test('resolveClientLookId nunca devuelve un currentLookId inexistente', () => {
  const c = {
    avatarConfig: {
      photoUrl: 'https://res.cloudinary.com/demo/avatar.png',
      looks: [{ id: 'look_real', name: 'Blazer negro', photoUrl: 'https://res.cloudinary.com/demo/avatar.png?cache=1' }],
      currentLookId: 'look_fantasma'
    }
  };
  assert.equal(resolveClientLookId(c), 'look_real');
  const staleOnly = { avatarConfig: { photoUrl: 'https://res.cloudinary.com/demo/otra.png', looks: [], currentLookId: 'look_fantasma' } };
  assert.equal(resolveClientLookId(staleOnly), WHITE_LOOK_ID);
});

test('mergeAvatarConfigs: la copia que llega por sync no borra los looks creados en la PC', async () => {
  const { mergeAvatarConfigs } = await import('../avatar-looks.mjs');
  const local = { photoUrl: 'a.png', currentLookId: 'look_pc', looks: [{ id: 'look_remera_blanca', name: 'Remera blanca' }, { id: 'look_pc', name: 'Look PC' }], usedHooks: ['uno'] };
  const incoming = { photoUrl: 'b.png', currentLookId: '', looks: [{ id: 'look_remera_blanca', name: 'Remera blanca' }, { id: 'look_nube', name: 'Look nube' }], usedHooks: ['dos', 'uno'] };
  const out = mergeAvatarConfigs(local, incoming);
  assert.deepEqual(out.looks.map(l => l.id), ['look_remera_blanca', 'look_pc', 'look_nube']);
  assert.equal(out.photoUrl, 'b.png', 'los ajustes que llegan ganan');
  assert.equal(out.currentLookId, 'look_pc');
  assert.deepEqual(out.usedHooks.sort(), ['dos', 'uno']);
});

test('una persona de reemplazo no vuelve como look al mezclar las bases de las dos PCs', async () => {
  const { mergeAvatarConfigs, normalizeLooks } = await import('../avatar-looks.mjs');
  const chica = '/media/generated/default-avatars/default-avatar-cli_x.jpg';
  const nube = 'https://res.cloudinary.com/y/image/upload/v1/chica.jpg';
  const local = { photoUrl: 'https://res.cloudinary.com/y/image/upload/v1/real.jpg', replacementPhotoUrls: [nube], looks: [{ id: 'look_real', name: 'Real', photoUrl: 'https://res.cloudinary.com/y/image/upload/v1/real.jpg' }] };
  const incoming = { photoUrl: chica, isDefaultAvatar: true, looks: [{ id: 'look_chica', name: 'Look 9', photoUrl: chica }, { id: 'look_nube', name: 'Look 1', photoUrl: nube }] };
  const out = mergeAvatarConfigs(local, incoming);
  assert.deepEqual(out.looks.map(l => l.id), ['look_real']);
  assert.equal(out.photoUrl, local.photoUrl);
  assert.equal(out.isDefaultAvatar, false);
  assert.deepEqual(normalizeLooks([{ id: 'a', photoUrl: chica }]), []);
});
