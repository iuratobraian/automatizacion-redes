/* elastic-fx.js — Texto inflado "gelatina" (Elastic Mesh) para la Fábrica de Reels.
 *
 * El texto se infla como un globo (relieve calculado resolviendo una ecuación de Poisson sobre
 * la silueta) y un dedo virtual lo aprieta y lo estira solo, en momentos fijos. Todo depende
 * únicamente del segundo del efecto (lp): la vista previa y el MP4 exportado salen iguales.
 *
 * Campos del widget:
 *   título    → texto (usar | para cortar en dos líneas)
 *   valor     → color (#hex). Vacío = color de acento del reel
 *   etiqueta  → material: globo | cromo | gelatina | arcilla
 *   subtítulo → "sin dedo" para ocultar el dedo virtual
 */
(() => {
  'use strict';
  const FX = window.DynamicFX;
  if (!FX?.registerWidget || !FX.helpers) return;
  const { clamp, TEXT_FONT } = FX.helpers;

  const RES = 2;            // píxeles de textura por unidad lógica (1080 px de ancho en el export)
  const MAX_W = 460;        // ancho lógico máximo del texto
  const MARGIN = 90;        // margen lógico de la capa para que el estiramiento no se corte
  const COLS = 26;
  const cache = new Map();

  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const easeOut = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function rgbOf(hex, fallback) {
    const m = String(hex || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!m) return fallback ? rgbOf(fallback) : [0.23, 0.36, 1];
    let h = m[1]; if (h.length === 3) h = h.split('').map(c => c + c).join('');
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  }
  const MATERIAL = { globo: 0, balloon: 0, cromo: 1, chrome: 1, gelatina: 2, jelly: 2, arcilla: 3, clay: 3 };

  /* Resorte amortiguado que arranca en 1 y vuelve a 0 rebotando. */
  function spring(t, omega = 15, zeta = 0.3) {
    if (t <= 0) return 1;
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    return Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + (zeta * omega / wd) * Math.sin(wd * t));
  }

  /* ---------- Inflado: ∇²u = -1 dentro de la silueta, u = 0 afuera; altura = √(2u) ---------- */
  function inflate(mask, w, h) {
    const levels = [{ w, h, m: mask }];
    while (Math.max(levels.at(-1).w, levels.at(-1).h) > 40) {
      const p = levels.at(-1), nw = Math.ceil(p.w / 2), nh = Math.ceil(p.h / 2), nm = new Float32Array(nw * nh);
      for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
        let s = 0, c = 0;
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
          const sx = 2 * x + i, sy = 2 * y + j;
          if (sx < p.w && sy < p.h) { s += p.m[sy * p.w + sx]; c++; }
        }
        nm[y * nw + x] = s / c;
      }
      levels.push({ w: nw, h: nh, m: nm });
    }
    let prev = null;
    for (let L = levels.length - 1; L >= 0; L--) {
      const { w: lw, h: lh, m } = levels[L];
      const u = new Float32Array(lw * lh);
      if (prev) {
        const pw = levels[L + 1].w, ph = levels[L + 1].h;
        for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
          const fx = clamp(x / 2 - 0.25, 0, pw - 1), fy = clamp(y / 2 - 0.25, 0, ph - 1);
          const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(pw - 1, x0 + 1), y1 = Math.min(ph - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
          u[y * lw + x] = ((prev[y0 * pw + x0] * (1 - tx) + prev[y0 * pw + x1] * tx) * (1 - ty) + (prev[y1 * pw + x0] * (1 - tx) + prev[y1 * pw + x1] * tx) * ty);
        }
      }
      const src = Math.pow(4, L); // la fuente crece ×4 por nivel porque cada celda mide el doble
      const iters = L === levels.length - 1 ? 260 : 50;
      for (let it = 0; it < iters; it++) {
        for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
          const i = y * lw + x;
          if (m[i] < 0.5) { u[i] = 0; continue; }
          const s = (x > 0 ? u[i - 1] : 0) + (x < lw - 1 ? u[i + 1] : 0) + (y > 0 ? u[i - lw] : 0) + (y < lh - 1 ? u[i + lw] : 0);
          u[i] += ((s + src) * 0.25 - u[i]) * 1.8;
        }
      }
      prev = u;
    }
    return prev;
  }

  function blur(src, w, h, r) {
    const k = [], sig = Math.max(0.5, r / 2.5); let tot = 0;
    for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / (2 * sig * sig)); k.push(v); tot += v; }
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += src[y * w + clamp(x + i, 0, w - 1)] * k[i + r]; tmp[y * w + x] = s / tot; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += tmp[clamp(y + i, 0, h - 1) * w + x] * k[i + r]; out[y * w + x] = s / tot; }
    return out;
  }

  /* ---------- Iluminación de estudio (reflejos) ---------- */
  const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  const SOFTBOXES = [[norm(-0.55, 0.55, 0.62), 9, 7], [norm(0.9, 0.18, 0.4), 30, 3.5], [norm(-0.95, 0.1, 0.32), 30, 2.6], [norm(0, 0.92, 0.38), 14, 2]];
  function studio(rx, ry, rz) {
    const sky = 0.92 + (0.12 - 0.92) * smooth(0, 0.75, ry);
    const ground = 0.12 + (0.01 - 0.12) * smooth(0, -0.4, ry);
    let c = ground + (sky - ground) * smooth(-0.02, 0.02, ry);
    c += 1.6 * Math.exp(-Math.pow((ry - 0.02) / 0.05, 2));
    for (const [d, sharp, power] of SOFTBOXES) c += power * Math.exp(-(1 - (rx * d[0] + ry * d[1] + rz * d[2])) * sharp * 6);
    return c;
  }
  const tone = x => clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1);
  const LIGHT = norm(-0.5, 0.62, 0.62);

  function shade(nx, ny, nz, base, material, depthK) {
    const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;   // reflejo de la vista (0,0,-1)
    const facing = Math.max(nz, 0), fres = Math.pow(1 - facing, 5);
    const dl = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
    const wrap = Math.max((dl + 0.45) / 1.45, 0), occ = 0.55 + 0.45 * depthK;
    const env = studio(rx, ry, rz);
    return base.map(b => {
      if (material === 1) { const tint = 0.4 + 0.6 * b; return tone(env * (tint + (1 - tint) * fres) * (0.55 + 0.45 * depthK) * 1.1); }
      if (material === 2) {
        const core = smooth(0, 1, facing);
        const glow = b * b * 0.35 + (Math.min(b * 1.45 + 0.08, 1) - b * b * 0.35) * core * core;
        const refl = 0.03 + 0.97 * fres;
        return clamp((glow * (0.7 + 0.3 * depthK) + b * wrap * 0.18) * (1 - refl) + tone(env * refl * 0.85), 0, 1);
      }
      if (material === 3) return clamp(b * (0.3 + 0.7 * wrap) * (0.68 + 0.32 * depthK) + b * Math.max(dl, 0) * 0.12 + tone(env * (0.012 + 0.18 * fres)) * 0.5, 0, 1);
      const refl = 0.045 + 0.955 * fres;
      const body = (b * b * 0.55 + (b * 1.08 - b * b * 0.55) * wrap) * occ + b * Math.pow(1 - facing, 2) * 0.18;
      return clamp(body * (1 - refl) + tone(env * refl * 0.9), 0, 1);
    });
  }

  /* ---------- Textura inflada (se calcula una vez por texto/color/material) ---------- */
  function buildTexture(text, rgb, material) {
    const key = `${text}|${rgb.join(',')}|${material}`;
    if (cache.has(key)) return cache.get(key);
    let lines = String(text || 'JELLY').split(/\||\n/).map(s => s.trim()).filter(Boolean).slice(0, 3);
    if (lines.length === 1 && lines[0].length > 10 && lines[0].includes(' ')) {
      // Titular largo sin "|": se corta en el espacio más cercano al medio
      const t = lines[0], mid = t.length / 2;
      let cut = -1; for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (cut < 0 || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i;
      lines = [t.slice(0, cut), t.slice(cut + 1)];
    }
    const meas = document.createElement('canvas').getContext('2d');
    let size = 150 * RES;
    meas.font = `900 ${size}px ${TEXT_FONT}`;
    const widest = Math.max(1, ...lines.map(l => meas.measureText(l).width));
    size = Math.min(size, (MAX_W * RES) / widest * size, (300 * RES) / (lines.length * 1.02));
    const lineH = size * 1.0, pad = Math.round(size * 0.18);
    meas.font = `900 ${size}px ${TEXT_FONT}`;
    const tw = Math.ceil(Math.max(...lines.map(l => meas.measureText(l).width)) + pad * 2);
    const th = Math.ceil(lineH * lines.length + pad * 2);

    const mc = document.createElement('canvas'); mc.width = tw; mc.height = th;
    const m = mc.getContext('2d', { willReadFrequently: true });
    m.font = `900 ${size}px ${TEXT_FONT}`; m.textAlign = 'center'; m.textBaseline = 'middle';
    m.fillStyle = '#fff'; m.strokeStyle = '#fff'; m.lineJoin = 'round'; m.lineWidth = size * 0.07;
    lines.forEach((l, i) => { const y = pad + lineH * (i + 0.5); m.strokeText(l, tw / 2, y); m.fillText(l, tw / 2, y); });
    const alpha = m.getImageData(0, 0, tw, th).data;

    // El relieve se resuelve a la mitad de resolución (rápido) y se interpola.
    const hw = Math.ceil(tw / 2), hh = Math.ceil(th / 2), half = new Float32Array(hw * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) half[y * hw + x] = alpha[((Math.min(th - 1, 2 * y)) * tw + Math.min(tw - 1, 2 * x)) * 4 + 3] > 127 ? 1 : 0;
    const u = blur(inflate(half, hw, hh), hw, hh, 2);
    const hgt = new Float32Array(tw * th);
    let maxH = 1e-3;
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const fx = clamp(x / 2, 0, hw - 1), fy = clamp(y / 2, 0, hh - 1), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(hw - 1, x0 + 1), y1 = Math.min(hh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      const v = (u[y0 * hw + x0] * (1 - tx) + u[y0 * hw + x1] * tx) * (1 - ty) + (u[y1 * hw + x0] * (1 - tx) + u[y1 * hw + x1] * tx) * ty;
      const hv = Math.sqrt(Math.max(0, 2 * v)) * 2;  // u está en px² de media resolución: ×2 vuelve a px de textura
      hgt[y * tw + x] = hv; if (hv > maxH) maxH = hv;
    }

    const out = new ImageData(tw, th), d = out.data;
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const i = y * tw + x, a = alpha[i * 4 + 3];
      if (!a) continue;
      let gx = (hgt[y * tw + Math.min(tw - 1, x + 1)] - hgt[y * tw + Math.max(0, x - 1)]) * 0.5;
      let gy = (hgt[Math.min(th - 1, y + 1) * tw + x] - hgt[Math.max(0, y - 1) * tw + x]) * 0.5;
      const st = Math.hypot(gx, gy); if (st > 7) { gx *= 7 / st; gy *= 7 / st; }
      const [nx, ny, nz] = norm(-gx, gy, 1);
      const c = shade(nx, ny, nz, rgb, material, smooth(0, maxH * 0.6, hgt[i]));
      d[i * 4] = c[0] * 255; d[i * 4 + 1] = c[1] * 255; d[i * 4 + 2] = c[2] * 255; d[i * 4 + 3] = a;
    }
    const tex = document.createElement('canvas'); tex.width = tw; tex.height = th;
    tex.getContext('2d').putImageData(out, 0, 0);

    // Sombra difusa de la silueta (para despegar el texto del video)
    const sh = document.createElement('canvas'); sh.width = tw; sh.height = th;
    const sc = sh.getContext('2d'); sc.drawImage(mc, 0, 0); sc.globalCompositeOperation = 'source-in'; sc.fillStyle = '#000'; sc.fillRect(0, 0, tw, th);

    const rows = Math.max(6, Math.round(COLS * th / tw));
    const occ = new Uint8Array(COLS * rows), cw = tw / COLS, ch = th / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < COLS; i++) {
      let hit = 0;
      for (let y = Math.floor(j * ch); y < Math.min(th, (j + 1) * ch) && !hit; y += 2) for (let x = Math.floor(i * cw); x < Math.min(tw, (i + 1) * cw); x += 2) if (alpha[(y * tw + x) * 4 + 3] > 8) { hit = 1; break; }
      occ[j * COLS + i] = hit;
    }
    const item = { tex, shadow: sh, tw, th, w: tw / RES, h: th / RES, rows, occ };
    if (cache.size > 16) cache.delete(cache.keys().next().value);
    cache.set(key, item);
    return item;
  }

  /* ---------- Guion de toques: siempre el mismo para el mismo efecto ---------- */
  function touches(fx, dur, w, h) {
    const r = rng(hash(`${fx.id}|${fx.title}`));
    const list = []; let t = 0.85, i = 0;
    while (t < dur - 0.7) {
      const kind = i % 3 === 1 ? 'pull' : 'press';
      const ang = (r() < 0.5 ? -1 : 1) * (0.35 + r() * 0.5) + (r() < 0.5 ? 0 : Math.PI);
      list.push({ t, kind, x: (r() - 0.5) * w * 0.7, y: (r() - 0.5) * h * 0.4, dx: Math.cos(ang), dy: Math.sin(ang) * 0.6 });
      t += kind === 'pull' ? 1.35 : 1.0; i++;
    }
    return list;
  }

  function displace(px, py, lp, T, w, h) {
    // Llegada: cae aplastado y rebota como gelatina (respecto de la base)
    const land = spring(lp, 13, 0.28);
    const sy = 1 - 0.38 * land, sx = 1 + 0.22 * land;
    let x = px * sx, y = h / 2 + (py - h / 2) * sy;
    const grabR = Math.min(w, h) * 0.32;
    for (const k of T) {
      const tau = lp - k.t;
      if (tau < 0 || tau > 3) continue;
      const ddx = px - k.x, ddy = py - k.y;
      if (k.kind === 'press') {
        const v = tau < 0.16 ? easeOut(tau / 0.16) : tau < 0.26 ? 1 : spring(tau - 0.26, 16, 0.3);
        const f = Math.exp(-(ddx * ddx + ddy * ddy) / (2 * grabR * grabR * 0.6));
        x += ddx * 0.28 * f * v; y += ddy * 0.28 * f * v;
      } else {
        const L = Math.min(w, h) * 0.42;
        const v = tau < 0.45 ? Math.tanh(easeOut(tau / 0.45) * 1.4) / Math.tanh(1.4) : tau < 0.55 ? 1 : spring(tau - 0.55, 14, 0.24);
        const f = Math.exp(-(ddx * ddx + ddy * ddy) / (2 * grabR * grabR));
        x += k.dx * L * f * v; y += k.dy * L * f * v;
      }
    }
    return [x, y];
  }

  function fingerAt(lp, T) {
    for (const k of T) {
      const tau = lp - k.t;
      if (k.kind === 'press' && tau > -0.25 && tau < 0.5) {
        const a = tau < 0 ? 1 + tau / 0.25 : tau < 0.3 ? 1 : 1 - (tau - 0.3) / 0.2;
        return { x: k.x, y: k.y, a, press: tau >= 0 && tau < 0.26 ? 1 : 0, ring: tau >= 0 ? clamp(tau / 0.4, 0, 1) : 0 };
      }
      if (k.kind === 'pull' && tau > -0.25 && tau < 0.8) {
        const v = tau < 0 ? 0 : tau < 0.45 ? easeOut(tau / 0.45) : 1;
        const a = tau < 0 ? 1 + tau / 0.25 : tau < 0.55 ? 1 : 1 - (tau - 0.55) / 0.25;
        return { x: k.x, y: k.y, a, press: tau >= 0 && tau < 0.55 ? 1 : 0, ring: 0, pull: true };
      }
    }
    return null;
  }

  /* Dibuja la región de textura del triángulo s0-s1-s2 (px de textura) en d0-d1-d2 (px de la capa). */
  function tri(c, img, s, d) {
    const [x0, y0, x1, y1, x2, y2] = s, [u0, v0, u1, v1, u2, v2] = d;
    const cx = (u0 + u1 + u2) / 3, cy = (v0 + v1 + v2) / 3, g = 0.9;
    const grow = (u, v) => { const l = Math.hypot(u - cx, v - cy) || 1; return [u + (u - cx) / l * g, v + (v - cy) / l * g]; };
    const det = x0 * (y1 - y2) + x1 * (y2 - y0) + x2 * (y0 - y1);
    if (Math.abs(det) < 1e-6) return;
    const a = (u0 * (y1 - y2) + u1 * (y2 - y0) + u2 * (y0 - y1)) / det;
    const b = (v0 * (y1 - y2) + v1 * (y2 - y0) + v2 * (y0 - y1)) / det;
    const cc = (u0 * (x2 - x1) + u1 * (x0 - x2) + u2 * (x1 - x0)) / det;
    const dd = (v0 * (x2 - x1) + v1 * (x0 - x2) + v2 * (x1 - x0)) / det;
    const e = (u0 * (x1 * y2 - x2 * y1) + u1 * (x2 * y0 - x0 * y2) + u2 * (x0 * y1 - x1 * y0)) / det;
    const f = (v0 * (x1 * y2 - x2 * y1) + v1 * (x2 * y0 - x0 * y2) + v2 * (x0 * y1 - x1 * y0)) / det;
    c.save();
    c.beginPath(); c.moveTo(...grow(u0, v0)); c.lineTo(...grow(u1, v1)); c.lineTo(...grow(u2, v2)); c.closePath(); c.clip();
    c.transform(a, b, cc, dd, e, f);
    const mnx = Math.max(0, Math.floor(Math.min(x0, x1, x2)) - 2), mny = Math.max(0, Math.floor(Math.min(y0, y1, y2)) - 2);
    const mxx = Math.min(img.width, Math.ceil(Math.max(x0, x1, x2)) + 2), mxy = Math.min(img.height, Math.ceil(Math.max(y0, y1, y2)) + 2);
    c.drawImage(img, mnx, mny, mxx - mnx, mxy - mny, mnx, mny, mxx - mnx, mxy - mny);
    c.restore();
  }

  let layer = null;
  function renderElasticMesh(ctx, fx, lp, dur, pal) {
    const material = MATERIAL[String(fx.badge || '').trim().toLowerCase()] ?? 0;
    const rgb = rgbOf(fx.value, pal.accent);
    const T0 = buildTexture(String(fx.title || 'JELLY').toUpperCase(), rgb, material);
    const { w, h, tw, th, rows, occ } = T0;
    const T = touches(fx, dur, w, h);

    const LW = Math.ceil((w + MARGIN * 2) * RES), LH = Math.ceil((h + MARGIN * 2) * RES);
    if (!layer) layer = document.createElement('canvas');
    if (layer.width !== LW || layer.height !== LH) { layer.width = LW; layer.height = LH; }
    const c = layer.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, LW, LH);

    // Malla deformada (coordenadas lógicas centradas → píxeles de la capa)
    const cols = COLS, P = new Float32Array((cols + 1) * (rows + 1) * 2);
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const [x, y] = displace(-w / 2 + (i / cols) * w, -h / 2 + (j / rows) * h, lp, T, w, h);
      const k = (j * (cols + 1) + i) * 2;
      P[k] = (x + w / 2 + MARGIN) * RES; P[k + 1] = (y + h / 2 + MARGIN) * RES;
    }
    const drawMesh = img => {
      const cw = tw / cols, ch = th / rows;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        if (!occ[j * cols + i]) continue;
        const a = (j * (cols + 1) + i) * 2, b = a + 2, d = a + (cols + 1) * 2, e = d + 2;
        const sx0 = i * cw, sy0 = j * ch, sx1 = sx0 + cw, sy1 = sy0 + ch;
        tri(c, img, [sx0, sy0, sx1, sy0, sx0, sy1], [P[a], P[a + 1], P[b], P[b + 1], P[d], P[d + 1]]);
        tri(c, img, [sx1, sy0, sx1, sy1, sx0, sy1], [P[b], P[b + 1], P[e], P[e + 1], P[d], P[d + 1]]);
      }
    };

    // Sombra: misma malla, desplazada y desenfocada
    c.save(); c.globalAlpha = 0.45; c.translate(4 * RES, 14 * RES); drawMesh(T0.shadow); c.restore();
    drawMesh(T0.tex);

    // Hundimiento al apretar: sombra suave sobre el texto donde está el dedo
    c.save(); c.globalCompositeOperation = 'source-atop';
    for (const k of T) {
      const tau = lp - k.t;
      if (k.kind !== 'press' || tau < 0 || tau > 1.2) continue;
      const v = tau < 0.16 ? easeOut(tau / 0.16) : tau < 0.26 ? 1 : Math.max(0, spring(tau - 0.26, 16, 0.3));
      const cx = (k.x + w / 2 + MARGIN) * RES, cy = (k.y + h / 2 + MARGIN) * RES, r = Math.min(w, h) * 0.3 * RES;
      const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, `rgba(0,0,0,${0.42 * v})`); g.addColorStop(0.6, `rgba(0,0,0,${0.12 * v})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(cx - r, cy - r, r * 2, r * 2);
      const g2 = c.createRadialGradient(cx, cy, r * 0.55, cx, cy, r * 0.95);
      g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(0.5, `rgba(255,255,255,${0.16 * v})`); g2.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g2; c.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    c.restore();

    ctx.drawImage(layer, -w / 2 - MARGIN, -h / 2 - MARGIN, w + MARGIN * 2, h + MARGIN * 2);

    // Dedo virtual (círculo táctil, como en las grabaciones de pantalla del celular)
    const fg = /sin\s*dedo/i.test(String(fx.subtitle || '')) ? null : fingerAt(lp, T);
    if (fg && fg.a > 0) {
      let fx0 = fg.x, fy0 = fg.y;
      if (fg.pull) [fx0, fy0] = displace(fg.x, fg.y, lp, T, w, h);
      const r = fg.press ? 19 : 24;
      ctx.save(); ctx.globalAlpha *= clamp(fg.a, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.5;
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(fx0, fy0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (fg.ring > 0 && fg.ring < 1) { ctx.shadowBlur = 0; ctx.globalAlpha *= 1 - fg.ring; ctx.beginPath(); ctx.arc(fx0, fy0, r + fg.ring * 34, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    }
    return { w: w + 40, h: h + 40 };
  }

  FX.registerWidget({
    id: 'el-elastic-mesh', icon: '🫧', label: 'Texto gelatina inflado',
    desc: 'Texto inflado tipo globo que un dedo aprieta y estira solo. Valor = color #hex · Etiqueta = globo | cromo | gelatina | arcilla',
    category: 'Elásticos', defaultX: 0.5, defaultY: 0.4, defaultDur: 4.6, defaultScale: 1,
    render: renderElasticMesh, autoHeadline: true,
    defaults: { title: 'SQUISH', subtitle: '', value: '', badge: 'globo', theme: 'dark' }
  });
})();
