/* photo-enhance.js — Mejora de calidad y filtros de color para fotos, en el navegador.
 * - Mejora: niveles automáticos (estira luces y sombras), un poco más de contraste y color, y nitidez suave.
 * - Filtros de color: Cálido, Frío, Vívido, Suave, Cine, Vintage, Luminoso y Blanco y negro.
 * - Preferencia del cliente: "auto" (se aplica sola), "ask" (pregunta en cada foto, con comparación en vivo)
 *   u "off" (no se toca nada). Si todavía no eligió, se le pregunta la primera vez.
 * Todo se hace con píxeles (sin depender de ctx.filter) para que funcione igual en iPhone y Android.
 * Uso: const out = await KSPhotoEnhance.prepare(file, { settings, saveSettings, batch })
 */
(() => {
  'use strict';
  // La mejora no debe achicar la foto. El límite de Cloudinary se resuelve
  // después, únicamente si el archivo pesa demasiado para subirlo.
  const MAX_SIDE = 8192;

  // Matrices de color 3x3 + desplazamiento (r,g,b en 0..255)
  const FILTERS = {
    none: { label: 'Sin filtro' },
    calido: { label: 'Cálido', m: [[1.08, 0.02, 0], [0, 1.02, 0], [0, 0, 0.88]], add: [8, 3, -4] },
    frio: { label: 'Frío', m: [[0.92, 0, 0], [0, 1.0, 0.02], [0, 0.03, 1.1]], add: [-4, 0, 8] },
    vivido: { label: 'Vívido', sat: 1.35, con: 1.08 },
    suave: { label: 'Suave', sat: 0.88, con: 0.9, add: [10, 10, 10] },
    cine: { label: 'Cine', m: [[1.02, 0.04, -0.02], [0, 1.0, 0.03], [-0.02, 0.06, 0.96]], con: 1.12, sat: 0.9, add: [-4, 2, 6] },
    vintage: { label: 'Vintage', sepia: 0.35, con: 0.95, add: [10, 4, -6] },
    luminoso: { label: 'Luminoso', add: [14, 14, 12], con: 0.98, sat: 1.08 },
    bn: { label: 'Blanco y negro', gray: true, con: 1.1 }
  };

  const clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v);

  async function loadBitmap(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }

  /**
   * Niveles automáticos sobre la LUZ (la misma curva para los tres canales, así no cambia el color de la
   * foto: estirar cada canal por separado teñía las fotos de noche y las de interiores). Suave: solo recorta
   * lo que sobra en las puntas y nunca estira más de un 18 %.
   */
  function autoLevels(d) {
    const hist = new Uint32Array(256);
    const n = d.length / 4;
    const step = n > 2_000_000 ? 4 : 1;
    let count = 0;
    for (let i = 0; i < d.length; i += 4 * step) { hist[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8]++; count++; }
    let lo = 0, hi = 255, acc = 0, sum = 0;
    const cut = count * 0.003;
    for (let v = 0; v < 256; v++) sum += v * hist[v];
    const mean = sum / Math.max(1, count);
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > cut) { lo = v; break; } }
    acc = 0;
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > cut) { hi = v; break; } }
    lo = Math.min(lo, 8); hi = Math.max(hi, 240);
    if (lo <= 1 && hi >= 254) return;
    // Curva que deja el brillo medio donde estaba: solo se abren las puntas (antes oscurecía las fotos de noche)
    const x = (mean - lo) / Math.max(1, hi - lo);
    const gamma = x > 0.02 && x < 0.98 && mean > 2 ? Math.max(0.85, Math.min(1.2, Math.log(mean / 255) / Math.log(x))) : 1;
    const t = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) t[v] = v <= lo ? 0 : v >= hi ? 255 : clamp(Math.round(255 * Math.pow((v - lo) / (hi - lo), gamma)));
    for (let i = 0; i < d.length; i += 4) { d[i] = t[d[i]]; d[i + 1] = t[d[i + 1]]; d[i + 2] = t[d[i + 2]]; }
  }

  /** Vivacidad: sube el color de lo apagado y casi no toca lo que ya tiene color (protege la piel). */
  function vibrance(d, amount = 0.12) {
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      // En las sombras casi no se toca: ahí subir el color solo resalta el grano de color
      const k = 1 + amount * (1 - (mx - mn) / 255) * Math.min(1, l / 100);
      d[i] = clamp(l + (r - l) * k); d[i + 1] = clamp(l + (g - l) * k); d[i + 2] = clamp(l + (b - l) * k);
    }
  }

  function colorPass(d, { m, add, sat = 1, con = 1, sepia = 0, gray = false }) {
    const [ar, ag, ab] = add || [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (m) {
        const nr = r * m[0][0] + g * m[0][1] + b * m[0][2];
        const ng = r * m[1][0] + g * m[1][1] + b * m[1][2];
        const nb = r * m[2][0] + g * m[2][1] + b * m[2][2];
        r = nr; g = ng; b = nb;
      }
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      if (gray) { r = g = b = l; }
      else if (sat !== 1) { r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat; }
      if (sepia) {
        const sr = l * 1.07 + 25, sg = l * 0.95 + 10, sb = l * 0.78;
        r = r * (1 - sepia) + sr * sepia; g = g * (1 - sepia) + sg * sepia; b = b * (1 - sepia) + sb * sepia;
      }
      if (con !== 1) { r = (r - 128) * con + 128; g = (g - 128) * con + 128; b = (b - 128) * con + 128; }
      d[i] = clamp(r + ar); d[i + 1] = clamp(g + ag); d[i + 2] = clamp(b + ab);
    }
  }

  /**
   * Nitidez solo en los bordes (máscara de enfoque con umbral sobre la luz). Las zonas lisas y el grano de
   * las fotos con poca luz NO se tocan: antes se enfocaba todo y el ruido quedaba más marcado.
   */
  function sharpen(img, amount = 0.25, threshold = 10) {
    const { width: w, height: h, data: src } = img;
    const out = new Uint8ClampedArray(src);
    const row = w * 4;
    const lum = i => src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        const l = lum(i);
        const blur = (4 * l + 2 * (lum(i - 4) + lum(i + 4) + lum(i - row) + lum(i + row))
          + lum(i - row - 4) + lum(i - row + 4) + lum(i + row - 4) + lum(i + row + 4)) / 16;
        const diff = l - blur;
        if (diff > -threshold && diff < threshold) continue;
        const add = Math.max(-24, Math.min(24, diff * amount));
        out[i] = clamp(src[i] + add); out[i + 1] = clamp(src[i + 1] + add); out[i + 2] = clamp(src[i + 2] + add);
      }
    }
    img.data.set(out);
  }

  /** Aplica mejora y/o filtro sobre un lienzo y devuelve uno nuevo. */
  function render(baseCanvas, { enhance = true, filter = 'none' } = {}) {
    const c = document.createElement('canvas');
    c.width = baseCanvas.width; c.height = baseCanvas.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(baseCanvas, 0, 0);
    if (!enhance && (filter === 'none' || !FILTERS[filter])) return c;
    const img = ctx.getImageData(0, 0, c.width, c.height);
    if (enhance) {
      autoLevels(img.data);
      vibrance(img.data, 0.12);
      colorPass(img.data, { con: 1.03 });
      if (c.width * c.height <= 16_000_000) sharpen(img);
    }
    const f = FILTERS[filter];
    if (f && filter !== 'none') colorPass(img.data, f);
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // Se guarda UNA sola vez y ya dentro del límite de subida (10 MB): antes salía al 98 % y pesaba de más,
  // y la subida la volvía a comprimir (doble compresión = foto borrosa y con manchas).
  const MAX_BYTES = 9.5 * 1024 * 1024;
  const blobOf = (canvas, q) => new Promise(r => canvas.toBlob(r, 'image/jpeg', q));
  function scaled(canvas, side) {
    const k = side / Math.max(canvas.width, canvas.height);
    if (k >= 1) return canvas;
    const c = document.createElement('canvas');
    c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, c.width, c.height);
    return c;
  }
  async function toFile(canvas, name) {
    let blob = null;
    // Instagram muestra hasta 1440 px: 4096 px al 95 % ya es más de lo que se ve, sin pérdida visible.
    const full = Math.max(canvas.width, canvas.height);
    const tries = [[full, 0.95], [4096, 0.95], [3072, 0.95], [3072, 0.9], [2560, 0.9]].filter(([s], i) => i === 0 || s < full);
    for (const [side, q] of tries) {
      blob = await blobOf(scaled(canvas, side), q);
      if (blob && blob.size <= MAX_BYTES) break;
    }
    if (!blob) throw new Error('No se pudo guardar la foto mejorada.');
    return new File([blob], name.replace(/\.(png|webp|heic|heif|jpe?g)$/i, '') + '.jpg', { type: 'image/jpeg' });
  }

  async function apply(file, opts) {
    if (opts?.enhance === false && (!opts?.filter || opts.filter === 'none')) return file;
    const base = await loadBitmap(file);
    const out = await toFile(render(base, opts), file.name);
    out.__ksPhotoEnhancement = { enhanced: opts?.enhance !== false, filter: opts?.filter || 'none', processedAt: new Date().toISOString() };
    return out;
  }

  // ── Diálogos ──
  const css = `
  .kspe-dlg{width:min(860px,96vw);max-height:94vh;padding:0;border:1px solid rgba(255,255,255,.12);border-radius:18px;background:#0b1124;color:#eef0f8;box-shadow:0 30px 80px rgba(0,0,0,.7);font-family:inherit}
  .kspe-dlg::backdrop{background:rgba(2,4,12,.72)}
  .kspe-body{display:flex;flex-direction:column;gap:12px;padding:16px 18px}
  .kspe-head{display:flex;justify-content:space-between;align-items:center;gap:8px}
  .kspe-head h3{margin:0;font-size:17px}
  .kspe-head small{color:#9aa3bd}
  .kspe-cmp{position:relative;border-radius:12px;overflow:hidden;background:#000;user-select:none;touch-action:none;max-height:58vh;display:flex;justify-content:center}
  .kspe-cmp canvas{display:block;max-width:100%;max-height:58vh;width:auto;height:auto}
  .kspe-after{position:absolute;inset:0;display:flex;justify-content:center;clip-path:inset(0 0 0 50%)}
  .kspe-line{position:absolute;top:0;bottom:0;left:50%;width:2px;background:#f5b942;box-shadow:0 0 8px rgba(0,0,0,.6)}
  .kspe-knob{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:34px;height:34px;border-radius:50%;background:#f5b942;color:#1a1205;display:grid;place-items:center;font-weight:800;font-size:13px;cursor:ew-resize}
  .kspe-tag{position:absolute;top:8px;padding:3px 8px;border-radius:8px;font-size:11px;background:rgba(0,0,0,.6)}
  .kspe-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .kspe-chip{padding:6px 11px;border-radius:999px;font-size:12px;cursor:pointer;color:inherit;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12)}
  .kspe-chip.on{background:#f5b942;color:#1a1205;border-color:transparent}
  .kspe-toggle{display:flex;align-items:center;gap:6px;font-size:13px}
  .kspe-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
  .kspe-btn{padding:9px 14px;border-radius:12px;font-weight:700;font-size:13px;cursor:pointer;border:1px solid rgba(255,255,255,.15);background:rgba(255,255,255,.06);color:inherit}
  .kspe-btn.main{background:linear-gradient(135deg,#e11d89,#b3166c);border-color:transparent}
  .kspe-opts{display:grid;gap:8px}
  .kspe-opt{display:flex;gap:10px;align-items:flex-start;padding:12px;border-radius:12px;border:1px solid rgba(255,255,255,.1);cursor:pointer;background:rgba(255,255,255,.03)}
  .kspe-opt b{display:block;font-size:14px}.kspe-opt small{color:#9aa3bd}
  .kspe-bulk-dlg{width:min(1120px,96vw)}
  .kspe-bulk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;max-height:54vh;overflow:auto;padding:2px}
  .kspe-bulk-card{padding:8px;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);min-width:0}
  .kspe-bulk-card>small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#cbd5e1;margin-bottom:7px}
  .kspe-bulk-pair{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  .kspe-bulk-pair>div{position:relative;min-width:0;aspect-ratio:1/1;background:#050816;border-radius:8px;overflow:hidden}
  .kspe-bulk-canvas{width:100%;height:100%;object-fit:contain;display:block}
  .kspe-bulk-pair span{position:absolute;left:4px;bottom:4px;padding:2px 5px;border-radius:5px;background:rgba(0,0,0,.7);font-size:10px;color:#fff}
  .kspe-muted{font-size:12px;color:#9aa3bd}`;
  function ensureStyle() {
    if (document.getElementById('kspe-style')) return;
    const st = document.createElement('style');
    st.id = 'kspe-style';
    st.textContent = css;
    document.head.appendChild(st);
  }

  /** Primera vez: ¿qué hacemos con tus fotos? Devuelve { mode, enhance, filter }. */
  function askPreference(current = {}) {
    ensureStyle();
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'kspe-dlg';
      d.innerHTML = `<form method="dialog" class="kspe-body">
        <div class="kspe-head"><div><h3>✨ ¿Mejoramos tus fotos?</h3><small>Podemos ajustar luz, color y nitidez de cada foto antes de subirla, y aplicarle un filtro.</small></div></div>
        <div class="kspe-opts">
          <label class="kspe-opt"><input type="radio" name="m" value="auto" checked><span><b>Sí, siempre y automático</b><small>Todas las fotos se mejoran solas con lo que elijas abajo.</small></span></label>
          <label class="kspe-opt"><input type="radio" name="m" value="ask"><span><b>Preguntarme en cada foto</b><small>Vas a ver la original al lado de la mejorada y elegís.</small></span></label>
          <label class="kspe-opt"><input type="radio" name="m" value="off"><span><b>No, dejá mis fotos como están</b><small>Se suben tal cual.</small></span></label>
        </div>
        <label class="kspe-toggle"><input type="checkbox" name="e" checked> Mejorar calidad (luz, color y nitidez)</label>
        <div class="kspe-row" data-filters>${Object.entries(FILTERS).map(([k, f]) => `<button type="button" class="kspe-chip${k === (current.filter || 'none') ? ' on' : ''}" data-f="${k}">${f.label}</button>`).join('')}</div>
        <span class="kspe-muted">Lo podés cambiar cuando quieras desde tu panel, en "Mejoras de fotos".</span>
        <div class="kspe-actions"><button class="kspe-btn main" value="ok">Guardar y seguir</button></div>
      </form>`;
      document.body.appendChild(d);
      let filter = current.filter || 'none';
      d.querySelector('[data-filters]').onclick = e => {
        const b = e.target.closest('[data-f]'); if (!b) return;
        filter = b.dataset.f;
        d.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b));
      };
      d.addEventListener('close', () => {
        const f = d.querySelector('form');
        const out = { mode: f.m.value || 'auto', enhance: f.e.checked, filter };
        d.remove();
        resolve(out);
      });
      d.showModal();
    });
  }

  /** Comparación en vivo de una foto. Devuelve { file, remember } (file = original si eligió no tocarla). */
  async function compare(file, defaults = {}, { batchLeft = 0 } = {}) {
    ensureStyle();
    const base = await loadBitmap(file);
    let opts = { enhance: defaults.enhance !== false, filter: defaults.filter || 'none' };
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'kspe-dlg';
      d.innerHTML = `<div class="kspe-body">
        <div class="kspe-head"><div><h3>✨ Mejorar esta foto</h3><small>${file.name}${batchLeft ? ` · quedan ${batchLeft} más` : ''}</small></div><small>Arrastrá la barra para comparar</small></div>
        <div class="kspe-cmp" data-cmp>
          <span data-before></span>
          <div class="kspe-after" data-after></div>
          <span class="kspe-tag" style="left:8px">Original</span><span class="kspe-tag" style="right:8px">Mejorada</span>
          <div class="kspe-line" data-line></div><div class="kspe-knob" data-knob>⇆</div>
        </div>
        <label class="kspe-toggle"><input type="checkbox" data-enh ${opts.enhance ? 'checked' : ''}> Mejorar calidad (luz, color y nitidez)</label>
        <div class="kspe-row" data-filters>${Object.entries(FILTERS).map(([k, f]) => `<button type="button" class="kspe-chip${k === opts.filter ? ' on' : ''}" data-f="${k}">${f.label}</button>`).join('')}</div>
        ${batchLeft ? '<label class="kspe-toggle"><input type="checkbox" data-all> Usar esta misma opción en las otras fotos de esta tanda</label>' : ''}
        <div class="kspe-actions">
          <button type="button" class="kspe-btn" data-orig>Subir la original</button>
          <button type="button" class="kspe-btn main" data-use>Usar la mejorada</button>
        </div>
      </div>`;
      document.body.appendChild(d);
      const before = base; before.style.maxHeight = '58vh';
      d.querySelector('[data-before]').replaceWith(before);
      const afterHost = d.querySelector('[data-after]');
      let afterCanvas = null;
      const redraw = () => {
        afterCanvas = render(base, opts);
        afterCanvas.style.maxHeight = '58vh';
        afterHost.replaceChildren(afterCanvas);
      };
      redraw();
      const cmp = d.querySelector('[data-cmp]');
      const setPos = clientX => {
        const r = cmp.getBoundingClientRect();
        const pct = Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100));
        afterHost.style.clipPath = `inset(0 0 0 ${pct}%)`;
        d.querySelector('[data-line]').style.left = `${pct}%`;
        d.querySelector('[data-knob]').style.left = `${pct}%`;
      };
      let drag = false;
      cmp.addEventListener('pointerdown', e => { drag = true; cmp.setPointerCapture(e.pointerId); setPos(e.clientX); });
      cmp.addEventListener('pointermove', e => { if (drag) setPos(e.clientX); });
      cmp.addEventListener('pointerup', () => { drag = false; });
      d.querySelector('[data-enh]').onchange = e => { opts = { ...opts, enhance: e.target.checked }; redraw(); };
      d.querySelector('[data-filters]').onclick = e => {
        const b = e.target.closest('[data-f]'); if (!b) return;
        opts = { ...opts, filter: b.dataset.f };
        d.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b));
        redraw();
      };
      const finish = async useEnhanced => {
        const remember = d.querySelector('[data-all]')?.checked ? { ...opts, original: !useEnhanced } : null;
        const out = useEnhanced ? await toFile(afterCanvas, file.name) : file;
        out.__ksPhotoEnhancement = useEnhanced
          ? { enhanced: opts.enhance !== false, filter: opts.filter || 'none', processedAt: new Date().toISOString() }
          : { enhanced: false, filter: 'none', processedAt: new Date().toISOString() };
        d.close(); d.remove();
        resolve({ file: out, remember, enhancement: out.__ksPhotoEnhancement });
      };
      d.querySelector('[data-orig]').onclick = () => finish(false);
      d.querySelector('[data-use]').onclick = () => finish(true);
      d.addEventListener('cancel', e => { e.preventDefault(); finish(false); });
      d.showModal();
    });
  }

  /** Editor masivo: muestra todas las fotos originales y sus previsualizaciones juntas. */
  async function compareBatch(files, defaults = {}) {
    ensureStyle();
    const entries = await Promise.all((files || []).map(async file => ({ file, base: await loadBitmap(file) })));
    if (!entries.length) return null;
    let opts = { enhance: defaults.enhance !== false, filter: defaults.filter || 'none' };
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'kspe-dlg kspe-bulk-dlg';
      d.innerHTML = `<div class="kspe-body">
        <div class="kspe-head"><div><h3>✨ Editar ${entries.length} fotos juntas</h3><small>El mismo ajuste se aplicará a todas las fotos seleccionadas.</small></div><button type="button" class="kspe-btn" data-close>Cancelar</button></div>
        <label class="kspe-toggle"><input type="checkbox" data-enh ${opts.enhance ? 'checked' : ''}> Mejorar calidad (luz, color y nitidez)</label>
        <div class="kspe-row" data-filters>${Object.entries(FILTERS).map(([k, f]) => `<button type="button" class="kspe-chip${k === opts.filter ? ' on' : ''}" data-f="${k}">${f.label}</button>`).join('')}</div>
        <div class="kspe-bulk-grid" data-grid></div>
        <div class="kspe-actions"><button type="button" class="kspe-btn" data-close>Cancelar</button><button type="button" class="kspe-btn main" data-apply>Aplicar a ${entries.length} fotos</button></div>
      </div>`;
      document.body.appendChild(d);
      const grid = d.querySelector('[data-grid]');
      const close = value => { d.close(); d.remove(); resolve(value); };
      const redraw = () => {
        grid.replaceChildren(...entries.map(({ file, base }) => {
          const card = document.createElement('div');
          card.className = 'kspe-bulk-card';
          const before = base;
          before.className = 'kspe-bulk-canvas';
          const after = render(base, opts);
          after.className = 'kspe-bulk-canvas';
          const label = document.createElement('small'); label.textContent = file.name;
          const pair = document.createElement('div'); pair.className = 'kspe-bulk-pair';
          const beforeBox = document.createElement('div'); beforeBox.append(before, Object.assign(document.createElement('span'), { textContent: 'Original' }));
          const afterBox = document.createElement('div'); afterBox.append(after, Object.assign(document.createElement('span'), { textContent: 'Vista editada' }));
          pair.append(beforeBox, afterBox); card.append(label, pair); return card;
        }));
      };
      d.querySelector('[data-enh]').onchange = e => { opts = { ...opts, enhance: e.target.checked }; redraw(); };
      d.querySelector('[data-filters]').onclick = e => {
        const b = e.target.closest('[data-f]'); if (!b) return;
        opts = { ...opts, filter: b.dataset.f };
        d.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b)); redraw();
      };
      d.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => close(null); });
      d.querySelector('[data-apply]').onclick = async () => {
        const btn = d.querySelector('[data-apply]'); btn.disabled = true; btn.textContent = 'Procesando…';
        try {
          const result = await Promise.all(entries.map(async ({ file, base }) => {
            const out = await toFile(render(base, opts), file.name);
            out.__ksPhotoEnhancement = { enhanced: opts.enhance !== false, filter: opts.filter || 'none', processedAt: new Date().toISOString() };
            return { file: out, enhancement: out.__ksPhotoEnhancement };
          }));
          close(result);
        } catch (err) { btn.disabled = false; btn.textContent = 'Reintentar'; window.dispatchEvent(new CustomEvent('ks-photo-error', { detail: err })); }
      };
      d.addEventListener('cancel', e => { e.preventDefault(); close(null); }, { once: true });
      redraw(); d.showModal();
    });
  }

  /**
   * Punto de entrada al subir una foto.
   * settings: { mode: 'auto'|'ask'|'off', enhance, filter } (null = todavía no eligió)
   * saveSettings(s): guarda la preferencia elegida la primera vez.
   * batch: objeto compartido por las fotos de una misma tanda ({ left, remember }).
   */
  async function prepare(file, { settings = null, saveSettings = null, batch = null } = {}) {
    if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type || '')) return file;
    let s = settings;
    if (!s || !s.mode) {
      s = await askPreference(s || {});
      try { await saveSettings?.(s); } catch {}
    }
    if (s.mode === 'off') return file;
    try {
      if (s.mode === 'auto') return await apply(file, s);
      if (batch?.remember) return batch.remember.original ? file : await apply(file, batch.remember);
      const r = await compare(file, s, { batchLeft: Math.max(0, (batch?.left || 1) - 1) });
      if (batch) { batch.left = Math.max(0, (batch.left || 1) - 1); if (r.remember) batch.remember = r.remember; }
      return r.file;
    } catch {
      return file; // si algo falla, se sube la original
    }
  }

  window.KSPhotoEnhance = Object.freeze({ prepare, apply, render, compare, compareBatch, askPreference, FILTERS });
  window.__ksSettingsCache = window.__ksSettingsCache || {};
})();
