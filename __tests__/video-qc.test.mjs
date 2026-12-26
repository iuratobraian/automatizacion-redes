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

test('avatar y charla con voiceRequired no emiten voz-faltante si hay clip de video válido', () => {
  const avatarRow = {
    directorPlan: { style: 'avatar', total: 10, beats: [{ kind: 'avatar', mediaIndex: 0, src: 0, start: 0, dur: 4.5 }] },
    clips: [clip(0, 0, 10, { avatar: true })]
  };
  assert.ok(!QC.evaluate(avatarRow, { total: 10, voiceRequired: true }).critical.some(x => x.code === 'voz-faltante'));

  const charlaRow = {
    directorPlan: { style: 'charla', total: 8, beats: [] },
    clips: [{ type: 'video', mediaIndex: 0 }] // duración desconocida, pero hay clip de video
  };
  assert.ok(!QC.evaluate(charlaRow, { total: 8, voiceRequired: true }).critical.some(x => x.code === 'voz-faltante'));

  const avatarFlagRow = {
    avatarMode: true,
    clips: [clip(0, 0, 6, { avatar: true })]
  };
  assert.ok(!QC.evaluate(avatarFlagRow, { total: 6, voiceRequired: true }).critical.some(x => x.code === 'voz-faltante'));

  // Sin clips de video (solo vacío o imagen) sí emite voz-faltante
  const noVideo = {
    directorPlan: { style: 'avatar', total: 10, beats: [] },
    clips: [{ type: 'image', mediaIndex: 0, duration: 10 }]
  };
  assert.ok(QC.evaluate(noVideo, { total: 10, voiceRequired: true }).critical.some(x => x.code === 'voz-faltante'));
});

test('directorPlan.subs detecta subtítulos inválidos, ilegibles y fuera de tiempo', () => {
  const row = {
    directorPlan: {
      style: 'avatar',
      total: 10,
      beats: [
        { kind: 'avatar', mediaIndex: 0, src: 0, start: 0, dur: 4 },
        { kind: 'avatar', mediaIndex: 1, src: 2, start: 4, dur: 3 }
      ],
      subs: {
        0: [
          { start: 2, end: 2, text: 'Invertido' },
          { start: 0.5, end: 1.0, text: 'Este subtítulo tiene muchísimo texto para leerse en solo medio segundo en pantalla' },
          { start: 3.5, end: 5.0, text: 'Excede el plano' }
        ],
        1: [
          { start: 2.0, end: 5.3, text: 'Dentro del margen' } // src 2 + dur 3 + 0.4 = 5.4
        ]
      }
    },
    clips: [clip(0, 0, 4, { avatar: true }), clip(1, 2, 5, { avatar: true })]
  };
  const r = QC.evaluate(row, { total: 7 });
  const codes = r.issues.map(x => x.code);
  assert.ok(codes.includes('avatar-subtitulo-invalido'), JSON.stringify(r.issues));
  assert.ok(codes.includes('avatar-subtitulo-ilegible'), JSON.stringify(r.issues));
  assert.ok(codes.includes('avatar-subtitulo-fuera-de-tiempo'), JSON.stringify(r.issues));
});

test('avatar-cara-tapada detecta superposición y repair mueve solo automáticos no bloqueados a y=0.72', () => {
  const row = {
    directorPlan: {
      style: 'avatar',
      total: 10,
      beats: [{ kind: 'avatar', mediaIndex: 0, src: 0, start: 0, dur: 5 }]
    },
    clips: [clip(0, 0, 5, { avatar: true }), clip(1, 0, 5)],
    cfg: {
      dynamicFx: [
        { id: 'fx-auto', start: 1, duration: 2, y: 0.3, auto: true },
        { id: 'fx-manual', start: 1, duration: 2, y: 0.25 },
        { id: 'fx-hidden', start: 1, duration: 2, y: 0.2, auto: true, hidden: true }
      ],
      stickers: [{ id: 'st-locked', start: 2, duration: 2, y: 0.35, auto: true, locked: true }],
      extraTexts: [{ id: 'ex-auto', start: 0.5, dur: 1.5, y: 0.4, autoDirector: true }],
      ksElements: [
        { id: 'ks-auto', start: 3, dur: 1.5, y: 0.45, motionAuto: true },
        { id: 'ks-later', start: 6, dur: 2, y: 0.2, motionAuto: true } // fuera del tramo avatar
      ]
    }
  };
  const before = QC.evaluate(row, { total: 10 });
  const faceIssue = before.issues.find(x => x.code === 'avatar-cara-tapada');
  assert.ok(faceIssue, JSON.stringify(before.issues));
  assert.equal(faceIssue.category, 'visual');
  assert.match(faceIssue.message, /5 elemento/); // fx-auto, fx-manual, st-locked, ex-auto, ks-auto

  const { report, repairs } = QC.repair(row, { total: 10 });
  assert.ok(repairs.some(r => /avatar/i.test(r)), JSON.stringify(repairs));
  assert.equal(row.cfg.dynamicFx[0].y, 0.72);
  assert.equal(row.cfg.extraTexts[0].y, 0.72);
  assert.equal(row.cfg.ksElements[0].y, 0.72);
  // Intactos: manual, bloqueado, oculto y fuera de tiempo
  assert.equal(row.cfg.dynamicFx[1].y, 0.25);
  assert.equal(row.cfg.dynamicFx[2].y, 0.2);
  assert.equal(row.cfg.stickers[0].y, 0.35);
  assert.equal(row.cfg.ksElements[1].y, 0.2);
  // Quedan solo los 2 que no se pueden tocar (fx-manual y st-locked)
  const afterFace = report.issues.find(x => x.code === 'avatar-cara-tapada');
  assert.ok(afterFace);
  assert.match(afterFace.message, /2 elemento/);
});

test('avatar-tramo-largo avisa cuando un beat avatar supera 5.5 s', () => {
  const longRow = {
    directorPlan: {
      style: 'avatar',
      total: 8,
      beats: [{ kind: 'avatar', mediaIndex: 0, src: 0, start: 0, dur: 6.2 }]
    },
    clips: [clip(0, 0, 8, { avatar: true })]
  };
  const r1 = QC.evaluate(longRow, { total: 8 });
  assert.ok(r1.issues.some(x => x.code === 'avatar-tramo-largo' && x.category === 'movimiento'));

  longRow.directorPlan.beats[0].dur = 5.5;
  const r2 = QC.evaluate(longRow, { total: 8 });
  assert.ok(!r2.issues.some(x => x.code === 'avatar-tramo-largo'));
});

test('evaluateScript detecta saludo, hook largo, guion repetitivo, CTA sin interacción y aprueba un guion limpio', () => {
  const greeting = QC.evaluateScript({ hook: 'Hola amigos, hoy te voy a hablar de ventas' });
  assert.equal(greeting.ok, false);
  assert.ok(greeting.issues.some(x => x.code === 'hook-saludo' && x.category === 'narrativa'));

  const longHook = QC.evaluateScript({
    hook: 'Esta frase tiene claramente más de quince palabras seguidas para probar que el control editorial lo detecta rápido'
  });
  assert.ok(longHook.issues.some(x => x.code === 'hook-largo'));

  const repetitive = QC.evaluateScript({
    hook: 'Perdés clientes sin darte cuenta',
    problem: 'Tu negocio pierde consultas todos los días por responder tarde los mensajes de Instagram',
    development: 'Todos los días tu negocio pierde consultas por responder tarde los mensajes en Instagram'
  });
  assert.ok(repetitive.issues.some(x => x.code === 'guion-repetitivo'));

  const repetitiveReveal = QC.evaluateScript({
    hook: 'Revisá tu embudo hoy',
    problem: 'Responder tarde te hace perder ventas calientes todos los días',
    reveal: 'Responder tarde te hace perder ventas calientes cada día'
  });
  assert.ok(repetitiveReveal.issues.some(x => x.code === 'guion-repetitivo'));

  const badCta = QC.evaluateScript({
    hook: 'Dejá de regalar clientes',
    interaction: 'comentario',
    cta: 'Seguinos para más contenido',
    cfg: { beats: [{ kind: 'close', text: 'Gracias por mirar' }] }
  });
  assert.ok(badCta.issues.some(x => x.code === 'cta-sin-interaccion'));

  // evaluate() también incluye las advertencias de evaluateScript
  const ev = QC.evaluate({ hook: 'Buen día, este es un video', clips: [clip(0, 0, 10)] }, { total: 10 });
  assert.ok(ev.issues.some(x => x.code === 'hook-saludo'));

  const clean = QC.evaluateScript({
    hook: 'Perdés 3 de cada 10 ventas por esto',
    problem: 'Cuando tardás horas en contestar, el cliente ya compró en otro lado.',
    development: 'Con un flujo automático respondés en segundos y filtrás al comprador real.',
    delivery: 'Así tu equipo solo habla con gente lista para cerrar.',
    interactionType: 'keyword',
    commentKeyword: 'AGENDA',
    cta: 'Comentá AGENDA y te paso la plantilla.'
  });
  assert.equal(clean.ok, true, JSON.stringify(clean.issues));
  assert.equal(clean.issues.length, 0);
  assert.equal(clean.score, 100);
});
