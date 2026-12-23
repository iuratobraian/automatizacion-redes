/* Editor de LÁMINAS DE FEED (estático 1080×1350) de la Fábrica de Reels.
 *
 * Al elegir una plantilla del sector «Feed 4:5» se abre este editor: textos por tipo de lámina,
 * paleta y colores, @usuario, foto de fondo, logo del comercio y exportación PNG/JPG/copiar.
 * Lo editado queda en row.cfg.feedEdit y PostDesigner.renderFeedRow lo usa (también al exportar el lote).
 *
 * API: FeedEditor.open({ row, index, tplId, onSave })  ·  FeedEditor.resolve(row, tplId)
 *      FeedEditor.preloadRow(row) -> Promise (carga foto/logo antes de exportar)
 */
(() => {
  'use strict';
  const PD = () => window.PostDesigner;
  const imgCache = new Map(); // dataURL -> HTMLImageElement cargada

  function loadImg(src) {
    if (!src) return Promise.resolve(null);
    const hit = imgCache.get(src);
    if (hit?.complete && hit.naturalWidth) return Promise.resolve(hit);
    return new Promise(res => {
      const im = new Image();
      im.onload = () => { imgCache.set(src, im); res(im); };
      im.onerror = () => res(null);
      im.src = src;
    });
  }
  const readyImg = src => { const im = src && imgCache.get(src); return im?.complete && im.naturalWidth ? im : null; };

  /* Variables de cliente ({negocio}, {producto}…) que completa el módulo de guiones publicitarios */
  const fill = v => (typeof v === 'string' && window.AdScripts?.fillVars ? window.AdScripts.fillVars(v) : v);
  const deepFill = o => Array.isArray(o) ? o.map(deepFill) : (o && typeof o === 'object')
    ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deepFill(v)])) : fill(o);

  /* Dibujo de foto de fondo (cover + velo con el color de la paleta) y logo */
  function layers(ed) {
    const photo = readyImg(ed.photo), logo = readyImg(ed.logo);
    const underlay = photo ? (ctx, W, H, b) => {
      const s = Math.max(W / photo.naturalWidth, H / photo.naturalHeight);
      const w = photo.naturalWidth * s, h = photo.naturalHeight * s;
      ctx.drawImage(photo, (W - w) / 2, (H - h) / 2, w, h);
      const dim = Math.min(0.95, Math.max(0, Number(ed.photoDim ?? 0.55)));
      const g = ctx.createLinearGradient(0, 0, 0, H);
      ctx.save();
      ctx.globalAlpha = dim; g.addColorStop(0, b.bg); g.addColorStop(1, b.bg2);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    } : null;
    const overlay = logo ? (ctx, W, H) => {
      const size = Math.min(420, Math.max(80, Number(ed.logoSize) || 170));
      const r = logo.naturalWidth / logo.naturalHeight;
      const w = r >= 1 ? size : size * r, h = r >= 1 ? size / r : size;
      const m = 54, pos = ed.logoPos || 'tr';
      const x = pos.endsWith('l') ? m : pos.endsWith('c') ? (W - w) / 2 : W - m - w;
      const y = pos.startsWith('t') ? m : H - m - h;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 18;
      ctx.drawImage(logo, x, y, w, h); ctx.restore();
    } : null;
    return { underlay, overlay };
  }

  function resolve(row, tplId) {
    const ed = row?.cfg?.feedEdit;
    if (!ed?.item || (tplId && ed.tplId !== tplId)) return null;
    return { item: deepFill(ed.item), opts: { brandId: ed.brandId, brand: ed.colors || {}, handle: fill(ed.handle ?? ''), ...layers(ed) } };
  }
  async function preloadRow(row) {
    const ed = row?.cfg?.feedEdit;
    if (ed) await Promise.all([loadImg(ed.photo), loadImg(ed.logo)]);
  }

  /* Campos editables por tipo de lámina: [ruta, etiqueta, tipo] (lines = uno por renglón) */
  const FIELDS = {
    cover: [['title', 'Título', 'area'], ['accent', 'Palabra destacada (del título)'], ['sub', 'Etiqueta de abajo'], ['emoji', 'Emoji']],
    quote: [['text', 'Frase', 'area'], ['accent', 'Palabra destacada'], ['tag', 'Etiqueta arriba'], ['note', 'Firma / nota'], ['emoji', 'Emoji']],
    stat: [['value', 'Número grande'], ['title', 'Título (arriba)'], ['note', 'Explicación', 'area'], ['emoji', 'Emoji']],
    list: [['title', 'Título', 'area'], ['items', 'Ítems (uno por renglón, máx 4)', 'lines'], ['tone', 'Tono', 'tone'], ['note', 'Nota final'], ['emoji', 'Emoji']],
    step: [['n', 'Número de paso'], ['title', 'Título', 'area'], ['body', 'Texto', 'area'], ['emoji', 'Emoji']],
    versus: [['title', 'Título', 'area'], ['left.title', 'Columna izquierda'], ['left.items', 'Ítems izquierda', 'lines'], ['right.title', 'Columna derecha'], ['right.items', 'Ítems derecha', 'lines']],
    question: [['title', 'Pregunta', 'area'], ['items.0', 'Frase de la tarjeta', 'area'], ['options', 'Botones (uno por renglón)', 'lines'], ['emoji', 'Emoji']],
    poll: [['title', 'Pregunta', 'area'], ['options', 'Opciones (una por renglón, máx 3)', 'lines'], ['emoji', 'Emoji']],
    cta: [['title', 'Llamado (arriba)'], ['keyword', 'Palabra clave'], ['note', 'Texto', 'area'], ['foot', 'Pie', 'area'], ['emoji', 'Emoji']]
  };
  const KIND_LABEL = { cover: 'Portada', quote: 'Cita', stat: 'Dato / precio', list: 'Lista', step: 'Paso a paso', versus: 'Antes / después', question: 'Pregunta', poll: 'Encuesta', cta: 'Llamado a la acción' };
  const getP = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
  const setP = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); const t = ks.reduce((a, k) => (a[k] ??= /^\d+$/.test(k) ? [] : {}), o); t[last] = v; };

  const css = `
  .fe-dlg{border:0;padding:0;border-radius:16px;width:min(1100px,96vw);max-height:94vh;background:var(--md-surface-container,#15171c);color:var(--ink,#eee);box-shadow:0 30px 80px rgba(0,0,0,.5)}
  .fe-dlg::backdrop{background:rgba(0,0,0,.6)}
  .fe-wrap{display:grid;grid-template-columns:minmax(280px,440px) 1fr;gap:18px;padding:16px;max-height:94vh;box-sizing:border-box}
  .fe-prev{display:flex;flex-direction:column;gap:10px;align-items:center}
  .fe-prev canvas{width:100%;aspect-ratio:4/5;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.35);background:#222}
  .fe-form{overflow:auto;max-height:calc(94vh - 32px);display:flex;flex-direction:column;gap:10px;padding-right:6px}
  .fe-form h3{margin:2px 0 0;font-size:15px}.fe-form h4{margin:8px 0 0;font-size:12px;text-transform:uppercase;letter-spacing:.06em;opacity:.7}
  .fe-form label{display:flex;flex-direction:column;gap:4px;font-size:12px}
  .fe-form input[type=text],.fe-form textarea,.fe-form select{font:inherit;font-size:13px;padding:7px 9px;border-radius:8px;border:1px solid var(--line,#333);background:var(--md-surface-container-low,#0f1115);color:inherit}
  .fe-form textarea{min-height:54px;resize:vertical}
  .fe-row{display:flex;gap:8px;flex-wrap:wrap;align-items:end}.fe-row>label{flex:1;min-width:120px}
  .fe-colors{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.fe-colors input{width:100%;height:32px;border:0;background:none;padding:0}
  .fe-actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
  .fe-btn{font:inherit;font-size:12px;padding:8px 12px;border-radius:999px;border:1px solid var(--line,#333);background:var(--md-surface-container-high,#222);color:inherit;cursor:pointer}
  .fe-btn.primary{background:var(--accent,#e8743b);border-color:transparent;color:#fff;font-weight:700}
  .fe-hint{font-size:11px;opacity:.65;line-height:1.4}
  @media (max-width:760px){.fe-wrap{grid-template-columns:1fr}.fe-form{max-height:none}}`;

  let dlg = null;
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k.startsWith('on')) n[k] = v; else n.setAttribute(k, v); });
    kids.flat().forEach(k => k != null && n.append(k));
    return n;
  }
  const btn = (txt, on, cls = '') => el('button', { type: 'button', class: `fe-btn ${cls}`, onclick: on }, txt);

  /* Achica una imagen subida a dataURL (para no inflar el guardado del lote) */
  function shrinkFile(file, maxSide, type) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onerror = () => rej(new Error('No se pudo leer la imagen'));
      fr.onload = () => {
        const im = new Image();
        im.onerror = () => rej(new Error('Formato de imagen no soportado'));
        im.onload = () => {
          const s = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
          const c = document.createElement('canvas');
          c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          res(c.toDataURL(type, 0.85));
        };
        im.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  function open({ row = null, base: baseIn = null, index = 0, tplId, onSave } = {}) {
    if (!PD()?.FEED_TEMPLATES) return alert('El diseñador de feed no cargó.');
    if (!document.getElementById('feed-editor-css')) document.head.append(el('style', { id: 'feed-editor-css' }, css));
    dlg?.remove();
    const tpl0 = PD().FEED_BY_ID[tplId] || PD().FEED_BY_ID[row?.cfg?.feedTemplate] || PD().FEED_TEMPLATES[0];
    const saved = row?.cfg?.feedEdit;
    const base = row || baseIn || { hook: 'Tu idea en una frase', reveal: 'Primero esto / después aquello / y el cierre', cta: 'Comentá INFO' };
    const ed = saved && saved.tplId === tpl0.id ? structuredClone(saved) : {
      tplId: tpl0.id, brandId: tpl0.brandId, colors: {}, handle: row?.cfg?.handle ?? '',
      item: PD().itemFromRow(base, tpl0.id, index), photo: '', photoDim: 0.55, logo: '', logoPos: 'tr', logoSize: 170
    };

    const cv = el('canvas', { width: 1080, height: 1350 });
    let raf = 0;
    const draw = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(async () => {
        await Promise.all([loadImg(ed.photo), loadImg(ed.logo)]);
        const r = resolve({ cfg: { feedEdit: ed } }, ed.tplId);
        const c = PD().render(r.item, { ...r.opts, format: 'feed', index });
        cv.getContext('2d').drawImage(c, 0, 0);
      });
    };
    const finalCanvas = async () => {
      await document.fonts?.ready;
      await Promise.all([loadImg(ed.photo), loadImg(ed.logo)]);
      const r = resolve({ cfg: { feedEdit: ed } }, ed.tplId);
      return PD().render(r.item, { ...r.opts, format: 'feed', index });
    };
    const fileName = ext => `feed-${String(fill(ed.item.title || ed.item.text || 'lamina')).toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'lamina'}.${ext}`;
    const download = async (type, ext) => {
      try {
        const c = await finalCanvas();
        const blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('vacía')), type, 0.93));
        const a = el('a', { href: URL.createObjectURL(blob), download: fileName(ext) }); a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        hint.textContent = `⬇ Descargada ${a.download} (1080×1350).`;
      } catch (e) { hint.textContent = `❌ No se pudo exportar: ${e.message}`; }
    };
    const copy = async () => {
      try {
        const c = await finalCanvas();
        const blob = await new Promise(res => c.toBlob(res, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        hint.textContent = '📋 Imagen copiada: pegala en WhatsApp, Canva o Instagram web.';
      } catch { hint.textContent = 'Tu navegador no deja copiar imágenes: usá «Descargar PNG».'; }
    };

    const form = el('div', { class: 'fe-form' });
    const hint = el('div', { class: 'fe-hint' }, 'Los cambios se ven al instante. {negocio}, {producto}, etc. se completan con los datos del cliente (Guiones publicitarios).');
    const fieldsBox = el('div', { style: 'display:flex;flex-direction:column;gap:8px' });

    const renderFields = () => {
      fieldsBox.replaceChildren();
      (FIELDS[ed.item.kind] || FIELDS.cover).forEach(([path, label, type]) => {
        let input;
        const v = getP(ed.item, path);
        if (type === 'lines') {
          input = el('textarea', { rows: '4' }); input.value = (v || []).join('\n');
          input.oninput = () => { setP(ed.item, path, input.value.split('\n').map(s => s.trim()).filter(Boolean)); draw(); };
        } else if (type === 'tone') {
          input = el('select', {}, el('option', { value: 'good' }, '✓ Positivo (verde)'), el('option', { value: 'bad' }, '✕ Errores (rojo)'));
          input.value = v === 'good' ? 'good' : 'bad';
          input.onchange = () => { ed.item.tone = input.value; draw(); };
        } else {
          input = el(type === 'area' ? 'textarea' : 'input', type === 'area' ? { rows: '2' } : { type: 'text' });
          input.value = v ?? '';
          input.oninput = () => { setP(ed.item, path, path === 'n' ? (Number(input.value) || input.value) : input.value); draw(); };
        }
        fieldsBox.append(el('label', {}, label, input));
      });
    };

    // Plantilla y tipo de lámina
    const tplSel = el('select', {}, PD().FEED_TEMPLATES.map(t => el('option', { value: t.id }, `${t.label} · ${KIND_LABEL[t.kind] || t.kind}`)));
    tplSel.value = ed.tplId;
    tplSel.onchange = () => {
      const t = PD().FEED_BY_ID[tplSel.value];
      const prevTitle = ed.item.title || ed.item.text;
      ed.tplId = t.id; ed.brandId = t.brandId; ed.colors = {};
      ed.item = PD().itemFromRow(base, t.id, index);
      if (prevTitle && t.kind !== 'cta') { if (t.kind === 'quote') ed.item.text = prevTitle; else ed.item.title = prevTitle; }
      brandSel.value = ed.brandId; syncColors(); renderFields(); draw();
    };

    // Paleta (50 marcas agrupadas) + colores a mano
    const groups = {};
    PD().BRAND_LIST.forEach(b => (groups[b.category] ??= []).push(b));
    const brandSel = el('select', {}, Object.entries(groups).map(([cat, list]) => el('optgroup', { label: cat }, list.map(b => el('option', { value: b.id }, b.label)))));
    brandSel.value = ed.brandId;
    brandSel.onchange = () => { ed.brandId = brandSel.value; ed.colors = {}; syncColors(); draw(); };
    const colorKeys = [['bg', 'Fondo'], ['bg2', 'Fondo 2'], ['ink', 'Texto'], ['accent', 'Acento']];
    const colorInputs = {};
    const colorsBox = el('div', { class: 'fe-colors' }, colorKeys.map(([k, lab]) => {
      const i = el('input', { type: 'color' });
      i.oninput = () => { ed.colors[k] = i.value; draw(); };
      colorInputs[k] = i;
      return el('label', {}, lab, i);
    }));
    const syncColors = () => { const b = PD().BRANDS[ed.brandId] || {}; colorKeys.forEach(([k]) => { colorInputs[k].value = ed.colors[k] || b[k] || '#000000'; }); };

    const handleIn = el('input', { type: 'text', placeholder: '@tucomercio' });
    handleIn.value = ed.handle || '';
    handleIn.oninput = () => { ed.handle = handleIn.value; draw(); };

    // Foto de fondo y logo
    const photoIn = el('input', { type: 'file', accept: 'image/*' });
    photoIn.onchange = async () => { const f = photoIn.files?.[0]; if (!f) return; try { ed.photo = await shrinkFile(f, 1350, 'image/jpeg'); draw(); } catch (e) { hint.textContent = `❌ ${e.message}`; } };
    const dimIn = el('input', { type: 'range', min: '0', max: '0.95', step: '0.05' });
    dimIn.value = String(ed.photoDim ?? 0.55);
    dimIn.oninput = () => { ed.photoDim = Number(dimIn.value); draw(); };
    const logoIn = el('input', { type: 'file', accept: 'image/*' });
    logoIn.onchange = async () => { const f = logoIn.files?.[0]; if (!f) return; try { ed.logo = await shrinkFile(f, 480, 'image/png'); draw(); } catch (e) { hint.textContent = `❌ ${e.message}`; } };
    const posSel = el('select', {}, [['tl', 'Arriba izquierda'], ['tr', 'Arriba derecha'], ['bl', 'Abajo izquierda'], ['bc', 'Abajo centro'], ['br', 'Abajo derecha']].map(([v, l]) => el('option', { value: v }, l)));
    posSel.value = ed.logoPos || 'tr';
    posSel.onchange = () => { ed.logoPos = posSel.value; draw(); };
    const sizeIn = el('input', { type: 'range', min: '80', max: '420', step: '10' });
    sizeIn.value = String(ed.logoSize || 170);
    sizeIn.oninput = () => { ed.logoSize = Number(sizeIn.value); draw(); };

    const save = () => {
      if (row) {
        row.cfg ??= {};
        row.cfg.feedTemplate = ed.tplId;
        row.cfg.feedEdit = { ...structuredClone(ed), stamp: Date.now() };
        onSave?.(row);
      }
      dlg.close();
    };
    const reset = () => {
      const t = PD().FEED_BY_ID[ed.tplId];
      Object.assign(ed, { brandId: t.brandId, colors: {}, item: PD().itemFromRow(base, t.id, index) });
      brandSel.value = ed.brandId; syncColors(); renderFields(); draw();
    };

    form.append(
      el('h3', {}, row ? 'Editor de lámina de feed · 1080×1350' : 'Lámina de feed suelta (sin reel) · 1080×1350'),
      el('label', {}, 'Plantilla', tplSel),
      el('h4', {}, 'Textos'), fieldsBox,
      el('h4', {}, 'Diseño'),
      el('div', { class: 'fe-row' }, el('label', {}, 'Paleta', brandSel), el('label', {}, '@usuario (opcional)', handleIn)),
      colorsBox,
      el('h4', {}, 'Foto y logo del comercio'),
      el('div', { class: 'fe-row' }, el('label', {}, 'Foto de fondo', photoIn), el('label', {}, 'Velo sobre la foto', dimIn), btn('Quitar foto', () => { ed.photo = ''; photoIn.value = ''; draw(); })),
      el('div', { class: 'fe-row' }, el('label', {}, 'Logo (PNG transparente ideal)', logoIn), el('label', {}, 'Posición', posSel), el('label', {}, 'Tamaño', sizeIn), btn('Quitar logo', () => { ed.logo = ''; logoIn.value = ''; draw(); })),
      hint
    );
    const actions = el('div', { class: 'fe-actions' },
      btn('⬇ Descargar PNG', () => download('image/png', 'png'), 'primary'),
      btn('⬇ JPG', () => download('image/jpeg', 'jpg')),
      btn('📋 Copiar', copy),
      row ? btn('💾 Guardar en el reel', save) : null,
      btn('↺ Texto original', reset),
      btn('Cerrar', () => dlg.close())
    );
    dlg = el('dialog', { class: 'fe-dlg', 'aria-label': 'Editor de lámina de feed' },
      el('div', { class: 'fe-wrap' }, el('div', { class: 'fe-prev' }, cv, actions), form));
    dlg.addEventListener('close', () => setTimeout(() => dlg?.remove(), 0));
    document.body.append(dlg);
    syncColors(); renderFields();
    dlg.showModal();
    (document.fonts?.ready || Promise.resolve()).then(draw);
  }

  window.FeedEditor = Object.freeze({ open, resolve, preloadRow, FIELDS, KIND_LABEL });
})();
