import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARTOON_PRESET_CHARACTERS,
  findCartoonPreset,
  recommendPresetForClient,
  resolvePresetList
} from '../cartoon-presets.mjs';

test('CARTOON_PRESET_CHARACTERS provides 10 full-body preset characters', () => {
  assert.equal(CARTOON_PRESET_CHARACTERS.length, 10);
  const ids = new Set(CARTOON_PRESET_CHARACTERS.map(p => p.id));
  assert.equal(ids.size, 10);
  for (const p of CARTOON_PRESET_CHARACTERS) {
    assert.ok(p.nombre);
    assert.ok(p.rubro);
    assert.ok(p.descripcion);
    assert.ok(p.filename.endsWith('.jpg'));
  }
});

test('recommendPresetForClient maps the 4 active accounts to distinct characters', () => {
  const recs = [
    recommendPresetForClient({ businessName: 'Karen', igHandle: 'agenciaKSmarketing', niche: 'marketing' }),
    recommendPresetForClient({ businessName: 'tradeshare', igHandle: 'braianiurato', niche: 'trading' }),
    recommendPresetForClient({ businessName: 'Modo Vida', igHandle: 'modovida5', niche: 'comunidad digital de bienestar' }),
    recommendPresetForClient({ businessName: 'kareni', igHandle: 'karenisilva', niche: 'personal' })
  ];
  assert.deepEqual(recs.map(r => r.nombre), ['Alex', 'Nico', 'Luna', 'Camila']);
});

test('resolvePresetList prefers cloud URLs and falls back to local /media/ paths', () => {
  const list = resolvePresetList({ 'preset-alex': 'https://cdn.example.com/alex.jpg' });
  assert.equal(list.find(x => x.id === 'preset-alex').img, 'https://cdn.example.com/alex.jpg');
  assert.equal(list.find(x => x.id === 'preset-nico').img, '/media/historias-animadas/preset-characters/nico.jpg');
  assert.ok(findCartoonPreset('preset-luna'));
  assert.equal(findCartoonPreset('nope'), null);
});

test('presetImageFile resolves local file even when elegido.img is a Cloudinary URL', async () => {
  const { presetImageFile } = await import('../cartoon-routes.mjs');
  const file = presetImageFile(
    'https://res.cloudinary.com/dpm4bnral/image/upload/v1798536083/karen-studio/sepj43qoffycidsonkuy.jpg',
    { id: 'preset-camila', preset: true }
  );
  assert.match(file, /preset-characters\/camila\.jpg$/);
});
