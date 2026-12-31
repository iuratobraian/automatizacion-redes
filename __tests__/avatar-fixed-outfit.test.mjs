// «Fijar vestimenta»: el cliente elige la prenda (no solo remera blanca); el prompt la pide y sus clips van a su look.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wardrobeLineFor, isWhiteShirtOutfit, normalizeFixedOutfit, AVATAR_WARDROBE_LINE, buildSilentPresencePrompt } from '../avatar-scenes.mjs';
import { buildAvatarVideoPrompt } from '../avatar-hooks.mjs';
import { buildCloneVideoPrompt } from '../clone-video.mjs';
import { fixedLookIdFor, ensureFixedLook, resolveClientLookId, WHITE_LOOK_ID } from '../avatar-looks.mjs';

test('wardrobeLineFor: vacío o remera blanca = la línea de siempre; otra prenda la pide tal cual', () => {
  assert.equal(wardrobeLineFor(''), AVATAR_WARDROBE_LINE);
  assert.equal(wardrobeLineFor('Remera blanca lisa'), AVATAR_WARDROBE_LINE);
  assert.ok(isWhiteShirtOutfit('remera blanca'));
  const line = wardrobeLineFor('saco negro sobre camisa blanca');
  assert.match(line, /lleva siempre saco negro sobre camisa blanca/);
  assert.match(line, /durante todo el video/);
  assert.doesNotMatch(line, /remera blanca lisa de manga corta/);
  assert.equal(normalizeFixedOutfit('  camisa\n"celeste" <b> '), 'camisa celeste b');
});

test('los tres prompts del Avatar usan la prenda fija', () => {
  const outfit = 'camisa celeste';
  assert.match(buildAvatarVideoPrompt({ hooks: ['Hola'], outfit }), /lleva siempre camisa celeste/);
  assert.match(buildSilentPresencePrompt({ outfit }), /lleva siempre camisa celeste/);
  assert.match(buildCloneVideoPrompt({ phrases: ['uno', 'dos', 'tres'], look: 'avatar', matchAvatarWardrobe: true, wardrobe: outfit }), /lleva siempre camisa celeste/);
  // Sin prenda: la remera blanca de siempre; manteniendo la ropa de la foto no se pide prenda.
  assert.ok(buildAvatarVideoPrompt({ hooks: ['Hola'] }).includes(AVATAR_WARDROBE_LINE));
  assert.doesNotMatch(buildAvatarVideoPrompt({ hooks: ['Hola'], outfit, keepOutfit: true }), /camisa celeste/);
});

test('look de la prenda fija: remera blanca = look de siempre; otra prenda = look propio con su nombre', () => {
  assert.equal(fixedLookIdFor(''), WHITE_LOOK_ID);
  assert.equal(fixedLookIdFor('remera blanca lisa'), WHITE_LOOK_ID);
  assert.equal(fixedLookIdFor('Saco negro, camisa'), 'look_fijo_saco_negro_camisa');
  const client = { avatarConfig: { forceWhiteShirt: true, fixedOutfit: 'saco negro', looks: [] } };
  const id = ensureFixedLook(client);
  assert.equal(id, 'look_fijo_saco_negro');
  assert.equal(client.avatarConfig.looks.find(l => l.id === id)?.name, 'Saco negro');
  assert.equal(ensureFixedLook(client), id, 'no duplica el look');
  assert.equal(client.avatarConfig.looks.length, 1);
  assert.equal(resolveClientLookId(client), id);
  client.avatarConfig.fixedOutfit = '';
  assert.equal(resolveClientLookId(client), WHITE_LOOK_ID);
});
