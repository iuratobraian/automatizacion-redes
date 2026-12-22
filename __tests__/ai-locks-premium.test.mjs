// Prueba H: edición manual + candados → volver a correr Producción Premium → lo protegido sigue intacto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Locks = require('../fabrica de reels/ai-locks.js');
globalThis.ReelAILocks = Locks;
const Premium = require('../fabrica de reels/premium-production.js');

function fakeBridge(row) {
  const music = [];
  return {
    music,
    row: i => (i === 0 ? row : null),
    videos: () => [{ duration: 12, name: 'cliente.mp4' }, { duration: 9, name: 'cliente2.mp4' }],
    images: () => [],
    clientMeta: () => ({ niche: 'marketing' }),
    clientId: () => '',
    handle: () => '@cliente',
    fetch: async () => ({ ok: false, json: async () => ({}) }),
    setMusicTrack: async id => { music.push(id); },
    setVoiceAndSubtitles: async () => false,
    motionAutopilot: () => false,
    refresh: () => {}
  };
}

function manualRow() {
  return {
    id: 'r-manual',
    hook: 'El error que frena tus ventas',
    body: 'Publicás todos los días y no vende. El problema es que no hay una oferta clara. Hacé esto.',
    cta: 'Comentá OFERTA',
    voice: { url: 'blob:voz-del-cliente', duration: 14, name: 'voz.wav' },
    voiceClips: [{ id: 'v1', start: 0, srcIn: 0, dur: null }],
    subtitles: [{ start: 0.2, end: 1.4, text: 'Subtítulo editado a mano' }],
    clips: [{ type: 'video', mediaIndex: 1, start: 0, trimStart: 2, trimEnd: 6, transition: 'none' }],
    cfg: {
      palette: 'mi-paleta', font: 'mi-fuente', hookLayout: 'mi-layout', subtitleStyle: 'mi-sub',
      ksElements: [{ id: 'ks-manual', type: 'badge' }, { id: 'ks-ia', type: 'badge', auto: true }, { id: 'ks-ia-bloq', type: 'badge', auto: true, locked: true }],
      dynamicFx: [{ id: 'fx-manual', kind: 'counter', start: 3, duration: 2 }],
      stickers: [{ id: 'st-manual', start: 1 }, { id: 'st-ia', start: 2, autoDirector: true }],
      customSfx: [{ id: 'sfx-manual', preset: 'pop', time: 4 }],
      aiLocks: { clips: true, subtitles: true, style: true, music: true, voice: true }
    }
  };
}

test('Premium respeta candados de clips, voz, subtítulos, estilo y música', async () => {
  const row = manualRow();
  const bridge = fakeBridge(row);
  globalThis.__reelsDirectorBridge = bridge;
  const clipsBefore = JSON.stringify(row.clips);
  const res = await Premium.prepareReel(0, { useVoice: false });
  assert.equal(res.ok, true);
  assert.equal(JSON.stringify(row.clips), clipsBefore, 'clips bloqueados intactos');
  assert.equal(row.voice?.url, 'blob:voz-del-cliente', 'voz del usuario conservada');
  assert.equal(row.subtitles[0].text, 'Subtítulo editado a mano');
  assert.equal(row.cfg.palette, 'mi-paleta');
  assert.equal(row.cfg.font, 'mi-fuente');
  assert.equal(row.cfg.hookLayout, 'mi-layout');
  assert.equal(row.cfg.subtitleStyle, 'mi-sub');
  assert.deepEqual(bridge.music, [], 'música bloqueada: no se cambia');
  assert.deepEqual(row.directorPlan.aiReport.respected.sort(), ['clips', 'music', 'style', 'subtitles', 'voice']);
});

test('Premium conserva capas manuales y bloqueadas; reemplaza solo las de la IA', async () => {
  const row = manualRow();
  globalThis.__reelsDirectorBridge = fakeBridge(row);
  await Premium.prepareReel(0, { useVoice: false });
  const ks = row.cfg.ksElements.map(e => e.id);
  assert.ok(ks.includes('ks-manual') && ks.includes('ks-ia-bloq') && !ks.includes('ks-ia'));
  assert.ok(row.cfg.dynamicFx.some(f => f.id === 'fx-manual'), 'efecto manual conservado tras el control de calidad');
  const st = row.cfg.stickers.map(s => s.id);
  assert.ok(st.includes('st-manual') && !st.includes('st-ia'));
  assert.ok(row.cfg.customSfx.some(s => s.id === 'sfx-manual'));
});

test('Premium sin voz no borra la voz que subió el usuario (aun sin candado)', async () => {
  const row = manualRow();
  delete row.cfg.aiLocks;
  globalThis.__reelsDirectorBridge = fakeBridge(row);
  await Premium.prepareReel(0, { useVoice: false });
  assert.equal(row.voice?.url, 'blob:voz-del-cliente');
});

test('Premium sin voz sí quita una voz que generó la propia IA', async () => {
  const row = manualRow();
  delete row.cfg.aiLocks;
  row.voice.generatedBy = 'premium';
  globalThis.__reelsDirectorBridge = fakeBridge(row);
  await Premium.prepareReel(0, { useVoice: false });
  assert.equal(row.voice, undefined);
});

test('ReelAILocks: setLock / keep', () => {
  const r = {};
  Locks.setLock(r, 'clips', true);
  assert.equal(Locks.isLocked(r, 'clips'), true);
  Locks.setLock(r, 'clips', false);
  assert.equal(r.cfg.aiLocks, undefined);
  assert.equal(Locks.keep({ auto: true }), false);
  assert.equal(Locks.keep({ auto: true, locked: true }), true);
  assert.equal(Locks.keep({}), true);
});
