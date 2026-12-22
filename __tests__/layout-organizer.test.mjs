import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const LO = require('../fabrica de reels/layout-organizer.js');
const W = 540, H = 960;

// Medición falsa: cada capa ocupa una caja centrada en su x/y actual (como haría el dibujo real)
function fakeMeasure(row, fixed = {}) {
  const box = (x, y, w, h) => ({ x: x * W - w / 2, y: y * H - h / 2, w, h });
  return t => {
    const out = { ...fixed };
    (row.cfg.dynamicFx || []).forEach(f => { if (t >= f.start && t <= f.start + f.duration) out[`dynamicfx:${f.id}`] = box(f.x, f.y, 360 * (f.scale || 1), 200 * (f.scale || 1)); });
    (row.cfg.ksElements || []).forEach(e => { if (t >= e.start && t <= e.start + e.dur) out[`ks:${e.id}`] = box(e.x, e.y, 200, 50); });
    (row.cfg.stickers || []).forEach(s => { if (t >= s.start && t <= s.start + s.duration) out[`emoji:${s.id}`] = box(s.x, s.y, 80, 80); });
    return out;
  };
}

function overlapsAny(row, fixed, t) {
  const boxes = Object.entries(fakeMeasure(row, fixed)(t));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    if (LO.boxesOverlap(boxes[i][1], boxes[j][1])) return `${boxes[i][0]} × ${boxes[j][0]}`;
  }
  return '';
}

test('mueve el widget automático que pisa el gancho a un lugar libre', () => {
  const hook = { x: 40, y: 120, w: 460, h: 160 }; // gancho arriba (y 120–280)
  const row = { cfg: { dynamicFx: [{ id: 'a', auto: true, start: 0, duration: 4, x: 0.5, y: 0.2 }] } };
  const res = LO.organize(row, { W, H, total: 10, measure: fakeMeasure(row, { hook }) });
  assert.equal(res.moved, 1);
  assert.equal(overlapsAny(row, { hook }, 1), '');
  assert.ok(row.cfg.dynamicFx[0].y + 0.11 <= 0.82, 'no baja a la zona de la descripción');
});

test('sticker y etiqueta KS esquivan al widget y entre sí', () => {
  const row = { cfg: {
    dynamicFx: [{ id: 'w', motionAuto: true, start: 2, duration: 4, x: 0.5, y: 0.46 }],
    ksElements: [{ id: 'k', autoKs: true, start: 2, dur: 3, x: 0.5, y: 0.46 }],
    stickers: [{ id: 's', auto: true, start: 2, duration: 3, x: 0.5, y: 0.46 }]
  } };
  LO.organize(row, { W, H, total: 10, measure: fakeMeasure(row) });
  assert.equal(overlapsAny(row, {}, 3), '');
  assert.equal(row.cfg.dynamicFx.length, 1, 'el widget principal se queda');
});

test('no toca lo manual ni lo que el usuario movió', () => {
  const hook = { x: 40, y: 380, w: 460, h: 200 };
  const row = { cfg: { dynamicFx: [
    { id: 'm', start: 0, duration: 4, x: 0.5, y: 0.5 },
    { id: 'u', auto: true, dx: 12, start: 0, duration: 4, x: 0.5, y: 0.5 }
  ] } };
  const res = LO.organize(row, { W, H, total: 10, measure: fakeMeasure(row, { hook }) });
  assert.equal(res.moved + res.removed, 0);
  assert.deepEqual(row.cfg.dynamicFx.map(f => f.y), [0.5, 0.5]);
});

test('si no hay ningún lugar libre, quita el sticker en vez de encimarlo', () => {
  const wall = { x: 0, y: 0, w: W, h: H }; // todo ocupado
  const row = { cfg: { stickers: [{ id: 's', auto: true, start: 1, duration: 2, x: 0.5, y: 0.5 }] } };
  const res = LO.organize(row, { W, H, total: 10, measure: fakeMeasure(row, { hook: wall }) });
  assert.equal(res.removed, 1);
  assert.equal(row.cfg.stickers.length, 0);
});

test('la huella cambia cuando cambian las capas', () => {
  const row = { hook: 'x', cfg: { stickers: [{ id: 'a', start: 1 }] } };
  const a = LO.signature(row);
  row.cfg.stickers.push({ id: 'b', start: 2 });
  assert.notEqual(a, LO.signature(row));
});
