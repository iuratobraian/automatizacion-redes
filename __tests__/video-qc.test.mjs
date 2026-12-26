// VQC: los errores medibles se detectan, los críticos bloquean y la reparación no toca lo manual/bloqueado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const QC = require('../fabrica de reels/video-qc.js');

const clip = (mediaIndex, a, b, extra = {}) => ({ type: 'video', mediaIndex, trimStart: a, trimEnd: b, fingerprint: `m${mediaIndex}`, ...extra });

function goodRow() {
  return {
    voice: { url: 'blob:v', duration: 9.6 },
    voiceClips: [{ id: 'v', start: 0, srcIn: 0, dur: null }],
    subtitles: [
      { start: 0.1, end: 2, text: 'Tu negocio pierde clientes' },
      { start: 2, end: 4.5, text: 'por no responder a tiempo' },
      { start: 4.5, end: 9.4, text: 'Automatizá las respuestas y comentá AGENDA' }
    ],
    clips: [clip(0, 0, 1.8), clip(1, 0, 3.1), clip(2, 1, 3.4), clip(0, 3, 5.6)],
    cfg: {
      beats: [{ kind: 'screen', text: '3 de cada 10 consultas se pierden', start: 2.2, dur: 2.2 }, { kind: 'close', text: 'Comentá AGENDA', start: 8, dur: 1.6 }],
      customSfx: [{ preset: 'whoosh', time: 0.05, auto: true }, { preset: 'pop', time: 2.2, auto: true }]
    }
  };
}

test('reel bien armado: aprobado', () => {
  const r = QC.evaluate(goodRow(), { total: 10 });
  assert.equal(r.critical.length, 0, JSON.stringify(r.issues));
  assert.match(r.status, /^aprobado/);
  assert.ok(r.score >= 80);
});

test('voz más larga que el reel: crítico y rechazado aunque lo demás esté bien', () => {
  const row = goodRow();
  row.voice.duration = 16;
  const r = QC.evaluate(row, { total: 10 });
  assert.equal(r.status, 'rechazado');
  assert.ok(r.critical.some(x => x.code === 'voz-cortada'));
});

test('clips que no cubren el reel: fondo vacío crítico', () => {
  const row = goodRow();
  row.clips = [clip(0, 0, 3)];
  const r = QC.evaluate(row, { total: 10 });
  assert.ok(r.critical.some(x => x.code === 'fondo-vacio'));
});

test('fotos y videos sin recorte no cuentan como fondo vacío', () => {
  const row = goodRow();
  row.clips = [{ type: 'image', mediaIndex: 0, duration: 5 }, { type: 'image', mediaIndex: 1, duration: 5 }];
  assert.ok(!QC.evaluate(row, { total: 10 }).critical.some(x => x.code === 'fondo-vacio'));
  row.clips = [{ type: 'video', mediaIndex: 0 }];
  assert.ok(!QC.evaluate(row, { total: 10 }).critical.some(x => x.code === 'fondo-vacio'));
  // Con la duración real que pasa la Fábrica sí se detecta el faltante
  assert.ok(QC.evaluate(row, { total: 10, clipDuration: () => 4 }).critical.some(x => x.code === 'fondo-vacio'));
});

test('voz obligatoria ausente: crítico', () => {
  const row = goodRow();
  delete row.voice;
  const r = QC.evaluate(row, { total: 10, voiceRequired: true });
  assert.ok(r.critical.some(x => x.code === 'voz-faltante'));
});

test('subtítulos desincronizados con la voz: crítico', () => {
  const row = goodRow();
  row.subtitles.push({ start: 9.5, end: 14, text: 'Esto ya no se dice' });
  const r = QC.evaluate(row, { total: 16 });
  assert.ok(r.critical.some(x => x.code === 'subtitulos-desincronizados'));
});

test('CTA cortado al final: crítico', () => {
  const row = goodRow();
  row.cfg.beats[1].start = 9.6;
  const r = QC.evaluate(row, { total: 10 });
  assert.ok(r.critical.some(x => x.code === 'cta-cortado'));
});

test('texto editorial igual al subtítulo: se detecta y la reparación oculta el subtítulo', () => {
  const row = goodRow();
  row.cfg.beats[0].text = 'por no responder a tiempo';
  const before = QC.evaluate(row, { total: 10 });
  assert.ok(before.issues.some(x => x.code === 'texto-duplicado'));
  const { report, repairs } = QC.repair(row, { total: 10 });
  assert.ok(repairs.length >= 1);
  assert.ok(!report.issues.some(x => x.code === 'texto-duplicado'));
  assert.ok(!row.subtitles.some(c => c.text === 'por no responder a tiempo'));
});

test('reparación respeta subtítulos bloqueados y SFX/stickers manuales', () => {
  const row = goodRow();
  row.cfg.aiLocks = { subtitles: true };
  row.cfg.beats[0].text = 'por no responder a tiempo';
  row.cfg.customSfx = Array.from({ length: 12 }, (_, k) => ({ preset: 'pop', time: k * 0.8, auto: k % 2 === 0 }));
  row.cfg.stickers = [{ id: 'm1' }, { id: 'a1', auto: true }, { id: 'a2', auto: true }, { id: 'a3', auto: true }, { id: 'a4', auto: true }, { id: 'a5', auto: true, locked: true }];
  globalThis.ReelAILocks = require('../fabrica de reels/ai-locks.js');
  QC.repair(row, { total: 10 });
  assert.ok(row.subtitles.some(c => c.text === 'por no responder a tiempo'), 'subtítulos bloqueados intactos');
  assert.equal(row.cfg.customSfx.filter(s => !s.auto).length, 6, 'SFX manuales intactos');
  const ids = row.cfg.stickers.map(s => s.id);
  assert.ok(ids.includes('m1') && ids.includes('a5'), 'sticker manual y bloqueado intactos');
  assert.ok(ids.filter(id => /^a[1-4]$/.test(id)).length <= 3);
});

test('voz más allá del máximo de 90 s: crítico', () => {
  const row = goodRow();
  row.voice.duration = 95;
  const r = QC.evaluate(row, { total: 90 });
  assert.ok(r.critical.some(x => x.code === 'voz-excede-maximo'));
});

test('el gancho que dibuja la plantilla del Director cuenta como texto inicial', () => {
  const row = goodRow();
  row.subtitles = row.subtitles.map(c => ({ ...c, start: c.start + 2, end: c.end + 2 }));
  row.cfg.beats = [];
  assert.ok(QC.evaluate(row, { total: 12 }).issues.some(x => x.code === 'hook-tarde'));
  row.directorPlan = { beats: [{ kind: 'hook', stage: 'HOOK', text: 'Tu negocio pierde clientes', start: 0, dur: 2.5 }] };
  assert.ok(!QC.evaluate(row, { total: 12 }).issues.some(x => x.code === 'hook-tarde'));
});

test('cola larga sin voz al final: aviso', () => {
  const row = goodRow();
  assert.ok(QC.evaluate(row, { total: 15 }).issues.some(x => x.code === 'cola-sin-voz'));
  assert.ok(!QC.evaluate(row, { total: 10 }).issues.some(x => x.code === 'cola-sin-voz'));
});

test('reel largo sin clips: aviso de falta de material', () => {
  const row = goodRow();
  row.clips = [];
  assert.ok(QC.evaluate(row, { total: 12 }).issues.some(x => x.code === 'sin-material'));
});

test('reel de 8 s con un guion para contar: rechazado por no desarrollar la idea', () => {
  const script = {
    hook: 'Perdiste una semana entera y pensás en dejar todo.',
    hook2: 'Una mala semana duele, pero decidir desde ese dolor casi nunca es una buena idea.',
    problem: 'Tomar decisiones grandes en medio del desánimo te lleva a abandonar o a arriesgar de más para recuperar.',
    development: 'Imaginá que cerrás la semana en rojo y el lunes duplicás el tamaño para recuperar todo de golpe.'
  };
  const short = QC.evaluate({ ...script, clips: [{ trimStart: 0, trimEnd: 8 }] }, { total: 8.2 });
  assert.ok(short.critical.some(x => x.code === 'guion-sin-desarrollar'), JSON.stringify(short.critical));
  assert.equal(short.status, 'rechazado');
  // Con el tiempo necesario, no salta
  const ok = QC.evaluate({ ...script, clips: [{ trimStart: 0, trimEnd: 32 }] }, { total: 32 });
  assert.ok(!ok.issues.some(x => x.code === 'guion-sin-desarrollar'));
  // Sin guion largo (una frase suelta), un reel corto sigue siendo solo una advertencia
  const frase = QC.evaluate({ hook: 'Hoy es viernes', clips: [{ trimStart: 0, trimEnd: 4 }] }, { total: 4 });
  assert.ok(!frase.critical.some(x => x.code === 'guion-sin-desarrollar'));
  // Frase cotidiana (gancho + remate corto): reel corto a propósito, no se rechaza
  const cotidiana = QC.evaluate({ hook: 'Me prometí dormir temprano… otra vez', hook2: 'Y acá estoy, mirando reels a la una',
    reveal: 'Esta noche probá dejar el celular lejos de la cama. Mañana me contás si funcionó.', clips: [{ trimStart: 0, trimEnd: 11 }] }, { total: 11 });
  assert.ok(!cotidiana.critical.some(x => x.code === 'guion-sin-desarrollar'));
});
