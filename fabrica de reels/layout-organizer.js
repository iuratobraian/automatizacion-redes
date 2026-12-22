/* layout-organizer.js — Organizador de capas: que nada automático quede encimado.
 *
 * Mide las cajas REALES de cada capa dibujando el cuadro en varios momentos (measure(t) → hitBoxes) y, si una capa
 * automática pisa a otra, la mueve al lugar libre más cercano; si no hay ninguno, achica (widgets) o la quita.
 * Solo toca lo que generó la máquina y el usuario no movió a mano (dx/dy = 0). Lo manual, los textos del reel
 * (gancho, revelación, mensajes), la marca de agua y el logo son obstáculos fijos.
 *
 * Prioridad (el de mayor prioridad se ubica primero y los demás lo esquivan):
 *   widgets Motion (dynamicfx) 3 > capas KS automáticas 2 > stickers 1
 * Además, en ningún momento hay más de MAX_AT_ONCE piezas automáticas a la vez (fluidez: no amontonar).
 *
 * window.LayoutOrganizer = { organize(row, { measure, W, H, total }), signature(row), boxesOverlap }
 */
(() => {
  'use strict';

  const MAX_AT_ONCE = 3;
  const PAD = 6;              // aire mínimo entre cajas (px sobre 540×960)
  const TOP = 0.06, BOTTOM = 0.80; // debajo de 0.80 va la descripción / barra de Instagram
  const IGNORE = new Set(['media']);

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const isAuto = x => Boolean(x && (x.auto || x.motionAuto || x.autoDirector || x.autoKs));
  const userMoved = x => Boolean(num(x?.dx) || num(x?.dy));

  function overlapRatio(a, b, pad = PAD) {
    if (!a || !b) return 0;
    const x0 = Math.max(a.x - pad, b.x), y0 = Math.max(a.y - pad, b.y);
    const x1 = Math.min(a.x + a.w + pad, b.x + b.w), y1 = Math.min(a.y + a.h + pad, b.y + b.h);
    if (x1 <= x0 || y1 <= y0) return 0;
    const inter = (x1 - x0) * (y1 - y0);
    return inter / Math.max(1, Math.min(a.w * a.h, b.w * b.h));
  }
  const boxesOverlap = (a, b) => overlapRatio(a, b) > 0.04;

  /** Capas automáticas que se pueden reubicar, con su tiempo y cómo moverlas. */
  function movableItems(row, total) {
    const cfg = row?.cfg || {};
    const out = [];
    (cfg.dynamicFx || []).forEach(f => {
      if (!f?.id || !isAuto(f) || userMoved(f)) return;
      const s = num(f.start), d = num(f.duration, 3);
      out.push({ key: `dynamicfx:${f.id}`, obj: f, kind: 'fx', prio: 3, start: s, end: s + d, x: num(f.x, 0.5), y: num(f.y, 0.5), scaleKey: 'scale' });
    });
    (cfg.ksElements || []).forEach(e => {
      if (!e?.id || !e.autoKs || userMoved(e)) return;
      const s = num(e.start), d = num(e.dur) > 0 ? num(e.dur) : Math.max(0.5, total - s);
      out.push({ key: `ks:${e.id}`, obj: e, kind: 'ks', prio: 2, start: s, end: s + d, x: num(e.x, 0.5), y: num(e.y, 0.5), scaleKey: null });
    });
    (cfg.stickers || []).forEach(st => {
      if (!st?.id || !isAuto(st) || userMoved(st)) return;
      const s = num(st.start), d = num(st.duration, 2);
      out.push({ key: `emoji:${st.id}`, obj: st, kind: 'emoji', prio: 1, start: s, end: s + d, x: num(st.x, 0.5), y: num(st.y, 0.5), scaleKey: 'scale' });
    });
    return out.sort((a, b) => b.prio - a.prio || a.start - b.start);
  }

  /** Momentos a medir: después de la entrada de cada pieza y a mitad de camino (no en la animación de entrada). */
  function sampleTimes(items, total) {
    const ts = new Set();
    items.forEach(it => {
      const d = it.end - it.start;
      [it.start + Math.min(0.75, d * 0.45), it.start + d * 0.7].forEach(t => {
        if (t > 0 && t < total - 0.05) ts.add(Math.round(t * 20) / 20);
      });
    });
    return [...ts].sort((a, b) => a - b);
  }

  // Lugares candidatos por tipo (fracciones del cuadro). El actual siempre va primero.
  function candidates(it) {
    const ys = it.kind === 'fx' ? [0.30, 0.38, 0.46, 0.54, 0.62, 0.70, 0.22]
      : it.kind === 'ks' ? [0.12, 0.16, 0.22, 0.30, 0.66, 0.72]
        : [0.12, 0.20, 0.30, 0.42, 0.55, 0.66, 0.74];
    const xs = it.kind === 'fx' ? [it.x, 0.5]
      : it.kind === 'ks' ? [it.x, 0.25, 0.5, 0.75]
        : [it.x, 0.16, 0.84, 0.5];
    const scales = it.kind === 'fx' ? [1, 0.86, 0.74] : [1];
    const list = [];
    scales.forEach(sc => xs.forEach(x => [it.y, ...ys].forEach(y => list.push({ x, y, sc }))));
    const seen = new Set();
    return list.filter(c => { const k = `${c.x}|${c.y}|${c.sc}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => (a.sc !== b.sc ? b.sc - a.sc : (Math.abs(a.y - it.y) + Math.abs(a.x - it.x)) - (Math.abs(b.y - it.y) + Math.abs(b.x - it.x))));
  }

  // Caja medida → caja si la pieza estuviera en el candidato (mueve el centro y escala alrededor del centro)
  function project(box, it, c, W, H) {
    const cx = box.x + box.w / 2 + (c.x - it.x) * W, cy = box.y + box.h / 2 + (c.y - it.y) * H;
    const w = box.w * c.sc, h = box.h * c.sc;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }
  const inFrame = (b, W, H) => b.x >= 4 && b.x + b.w <= W - 4 && b.y >= H * TOP && b.y + b.h <= H * (BOTTOM + 0.02);

  /**
   * @param {object} row
   * @param {{ measure: (t:number) => Record<string,{x,y,w,h}>, W?: number, H?: number, total: number, passes?: number }} opts
   * @returns {{ moved: number, removed: number, checked: number }}
   */
  function organize(row, opts = {}) {
    const W = opts.W || 540, H = opts.H || 960;
    const total = Math.max(1, num(opts.total, 10));
    const measure = opts.measure;
    const stats = { moved: 0, removed: 0, checked: 0 };
    if (!row?.cfg || typeof measure !== 'function') return stats;

    for (let pass = 0; pass < (opts.passes || 2); pass++) {
      const items = movableItems(row, total);
      if (!items.length) break;
      const times = sampleTimes(items, total);
      const frames = times.map(t => ({ t, boxes: measure(t) || {} }));
      const movableKeys = new Set(items.map(i => i.key));
      const placed = new Map(); // key → (t → caja final) de las piezas ya ubicadas en este pase
      let changes = 0;

      for (const it of items) {
        const mine = frames.filter(f => f.t >= it.start && f.t <= it.end && f.boxes[it.key]);
        if (!mine.length) continue;
        stats.checked++;
        const obstaclesAt = f => {
          const obs = [];
          Object.entries(f.boxes).forEach(([k, b]) => {
            if (k === it.key || IGNORE.has(k) || !b || !(b.w > 0 && b.h > 0)) return;
            // Los subtítulos ya esquivan solos a los widgets Motion
            if (k === 'subtitle' && it.kind === 'fx') return;
            // Piezas automáticas: solo cuentan las ya ubicadas (las de menor prioridad se mueven después)
            if (movableKeys.has(k)) { const p = placed.get(k)?.get(f.t); if (p) obs.push(p); return; }
            obs.push(b);
          });
          return obs;
        };
        // Fluidez: no más de MAX_AT_ONCE piezas automáticas visibles a la vez (los stickers ceden primero)
        const crowded = it.kind !== 'fx' && mine.some(f => [...placed.keys()].filter(k => placed.get(k).has(f.t)).length >= MAX_AT_ONCE);
        let best = null;
        if (!crowded) {
          for (const c of candidates(it)) {
            const ok = mine.every(f => {
              const b = project(f.boxes[it.key], it, c, W, H);
              return inFrame(b, W, H) && obstaclesAt(f).every(o => !boxesOverlap(b, o));
            });
            if (ok) { best = c; break; }
          }
        }
        if (!best) {
          // Sin lugar libre: se quita (lo automático no puede tapar el mensaje)
          const list = it.kind === 'fx' ? row.cfg.dynamicFx : it.kind === 'ks' ? row.cfg.ksElements : row.cfg.stickers;
          const ix = list.indexOf(it.obj);
          if (ix >= 0) { list.splice(ix, 1); stats.removed++; changes++; }
          continue;
        }
        if (best.x !== it.x || best.y !== it.y || best.sc !== 1) {
          it.obj.x = Math.round(best.x * 1000) / 1000;
          it.obj.y = Math.round(best.y * 1000) / 1000;
          if (best.sc !== 1 && it.scaleKey) it.obj[it.scaleKey] = Math.round(num(it.obj[it.scaleKey], 1) * best.sc * 100) / 100;
          stats.moved++; changes++;
        }
        const finalBoxes = new Map();
        mine.forEach(f => finalBoxes.set(f.t, project(f.boxes[it.key], it, best, W, H)));
        placed.set(it.key, finalBoxes);
      }
      if (!changes) break; // segundo pase solo para confirmar con cajas reales lo que se movió
    }
    return stats;
  }

  /** Huella de las capas automáticas: si no cambió, no hace falta volver a organizar. */
  function signature(row) {
    const cfg = row?.cfg || {};
    const ids = [...(cfg.dynamicFx || []), ...(cfg.ksElements || []), ...(cfg.stickers || []), ...(cfg.beats || []), ...(cfg.extraTexts || [])]
      .map(x => `${x?.id || ''}@${num(x?.start)}`);
    return `${ids.length}|${ids.join(',')}|${row?.hook || ''}`;
  }

  const api = Object.freeze({ organize, signature, boxesOverlap, overlapRatio, movableItems });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.LayoutOrganizer = api;
})();
