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

test('episodePrompt includes shared cast and forbids inventing outside names', async () => {
  const { episodePrompt } = await import('../cartoon-series-writer.mjs');
  const camila = CARTOON_PRESET_CHARACTERS.find(p => p.id === 'preset-camila');
  const elenco = CARTOON_PRESET_CHARACTERS.filter(p => p.id !== 'preset-camila');
  const prompt = episodePrompt({
    nicho: 'marketing',
    personaje: camila,
    escenas: 3,
    duracion: 10,
    elenco
  });
  assert.match(prompt, /Elenco disponible con imagen propia/);
  assert.match(prompt, /PROHIBIDO inventar nombres nuevos/);
  assert.match(prompt, /- Alex \(/);
  assert.match(prompt, /- Nico \(/);
  assert.doesNotMatch(prompt, /- Camila \(/);
});

test('lockCharacter links secondary characters to exact cast preset records', async () => {
  const { lockCharacter } = await import('../cartoon-series-writer.mjs');
  const camila = CARTOON_PRESET_CHARACTERS.find(p => p.id === 'preset-camila');
  const elenco = CARTOON_PRESET_CHARACTERS.filter(p => p.id !== 'preset-camila');
  const locked = lockCharacter({
    titulo: 'T',
    formato: '9:16',
    resolucion: '720p',
    estilo: '',
    personajes: [
      { nombre: 'camila', descripcion: 'otra' },
      { nombre: 'alex', descripcion: 'desc vieja' },
      { nombre: 'nico', descripcion: 'desc vieja 2' }
    ],
    escenas: [{ accion: 'Caminan', duracion: 10 }]
  }, camila, elenco);

  assert.equal(locked.personajes.length, 3);
  assert.equal(locked.personajes[0].id, 'preset-camila');
  assert.equal(locked.personajes[1].id, 'preset-alex');
  assert.equal(locked.personajes[1].filename, 'alex.jpg');
  assert.equal(locked.personajes[1].descripcion, CARTOON_PRESET_CHARACTERS.find(p => p.id === 'preset-alex').descripcion);
  assert.equal(locked.personajes[2].id, 'preset-nico');
});

test('planFromStory passes multiple personajeImgs and refNames into scene prompts', async () => {
  const { planFromStory, resolveCastImages } = await import('../cartoon-routes.mjs');
  const camila = CARTOON_PRESET_CHARACTERS.find(p => p.id === 'preset-camila');
  const alex = CARTOON_PRESET_CHARACTERS.find(p => p.id === 'preset-alex');
  const story = {
    titulo: 'Prueba Elenco',
    formato: '9:16',
    resolucion: '720p',
    estilo: 'animación 3D',
    idioma: 'es',
    personajes: [
      { id: camila.id, nombre: camila.nombre, descripcion: camila.descripcion, filename: camila.filename },
      { id: alex.id, nombre: alex.nombre, descripcion: alex.descripcion, filename: alex.filename }
    ],
    escenas: [{ accion: 'Camila y Alex corren por el pasillo', duracion: 10 }]
  };
  const { refNames, personajeImgs } = resolveCastImages(story, { ...camila, preset: true, img: '/media/historias-animadas/preset-characters/camila.jpg' });
  assert.deepEqual(refNames, ['Camila', 'Alex']);
  assert.equal(personajeImgs.length, 2);
  const plan = planFromStory(story, { personaje: camila.nombre, personajeImg: personajeImgs[0], personajeImgs, refNames, continuidad: true });
  assert.equal(plan.personajeImgs.length, 2);
  assert.match(plan.clips[0].prompt, /Camila, Alex/);
});

test('Santiago Paredes is registered as trained cartoon_showrunner in academy and bible', async () => {
  const { MEMBER_ROLE, MENTOR_MAP, ROLE_CRAFT } = await import('../team-academy.mjs');
  const { buildTrainedSystemPrompt } = await import('../agency-ai-bible.mjs');

  assert.equal(MEMBER_ROLE['santiago-paredes'], 'cartoon_showrunner');
  assert.ok(Array.isArray(MENTOR_MAP['santiago-paredes']) && MENTOR_MAP['santiago-paredes'].length >= 2);
  assert.ok(Array.isArray(ROLE_CRAFT.cartoon_showrunner) && ROLE_CRAFT.cartoon_showrunner.length >= 6);

  const sysPrompt = buildTrainedSystemPrompt('cartoon_showrunner', { niche: 'marketing' });
  assert.match(sysPrompt, /Santiago Paredes/);
  assert.match(sysPrompt, /elenco/i);
  assert.match(sysPrompt, /Fotogramas/);
});
