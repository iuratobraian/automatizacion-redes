/* LÁMINA DE FEED (estático 1080×1350) editada en la VISTA PREVIA de la Fábrica, igual que un reel.
 *
 * Con una plantilla del sector «Feed 4:5» elegida y el formato en Feed, la vista previa muestra la lámina en la
 * franja 4:5: cada texto es una capa `feed:<ruta>` que se arrastra, se agranda (rueda / esquinas), cambia de color
 * (barra de selección) y se edita con doble clic. Logo y textos extra: con las herramientas de Diseños KS.
 *
 * Datos: row.cfg.feedTemplate (id de plantilla) · row.cfg.feedEdit = { item?, brandId?, colors?, bgMedia?, dim? }
 *        row.cfg.layoutOverrides['feed:<ruta>'] = { dx, dy, scale, color } (en puntos de la vista previa).
 * API: FeedEditor.active(row, renderOpts) · draw(ctx, row, t, hitBoxes, renderOpts, media)
 *      resolve(row, tplId) (lo usa PostDesigner.renderFeedRow) · getText / setText(row, ruta) · reset(row)
 */
(() => {
  'use strict';
  const PD = () => window.PostDesigner;
  const LW = 540, LH = 960, FEED_H = LW * 1.25, FEED_TOP = (LH - FEED_H) / 2, K = LW / 1080;
  const imgCache = new Map(); // dataURL -> imagen (fotos/logos guardados por la versión anterior del editor)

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

  /* Variables de cliente ({negocio}, {producto}…) del módulo de guiones publicitarios */
  const fill = v => (typeof v === 'string' && window.AdScripts?.fillVars ? window.AdScripts.fillVars(v) : v);
  const deepFill = o => Array.isArray(o) ? o.map(deepFill) : (o && typeof o === 'object')
    ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deepFill(v)])) : fill(o);

  const getP = (o, p) => String(p).split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  function setP(o, p, v) {
    const ks = String(p).split('.');
    let a = o;
    ks.slice(0, -1).forEach((k, i) => {
      if (a[k] == null || typeof a[k] !== 'object') a[k] = /^\d+$/.test(ks[i + 1]) ? [] : {};
      a = a[k];
    });
    a[ks[ks.length - 1]] = v;
  }

  const tplOf = row => PD()?.FEED_BY_ID?.[row?.cfg?.feedTemplate] || null;
  const rowIndex = row => Math.max(0, (window.ReelStudio?.state?.rows || []).indexOf(row));
  // Texto de la lámina: el editado, o el que sale del reel (gancho / revelación / CTA) mientras no se toque
  function rawItem(row, tplId) {
    const ed = row?.cfg?.feedEdit;
    if (ed?.item && (!ed.tplId || ed.tplId === tplId)) return ed.item;
    return PD().itemFromRow(row, tplId, rowIndex(row));
  }

  /* Movimientos/escala/color de cada bloque, pasados de puntos de vista previa a píxeles de la lámina */
  function blockTx(row) {
    const out = {};
    Object.entries(row?.cfg?.layoutOverrides || {}).forEach(([k, ov]) => {
      if (!k.startsWith('feed:') || !ov) return;
      out[k.slice(5)] = { dx: (Number(ov.dx) || 0) / K, dy: (Number(ov.dy) || 0) / K, scale: Number(ov.scale) || 1, color: ov.color || '', hidden: Boolean(ov.hidden) };
    });
    return out;
  }

  /* Fondo: foto del reel (o la subida en la versión anterior) con un velo de la paleta */
  function underlayFor(row, media) {
    const ed = row?.cfg?.feedEdit || {};
    // La casilla «Foto del reel de fondo» manda (también sobre la foto subida en la versión anterior)
    const photo = ed.bgMedia === false ? null : (ed.bgMedia && media) || readyImg(ed.photo);
    if (!photo) return null;
    const ov = row?.cfg?.layoutOverrides?.['feed:@fondo'] || {};
    return (ctx, W, H, b) => {
      const nw = photo.naturalWidth || photo.videoWidth || photo.width, nh = photo.naturalHeight || photo.videoHeight || photo.height;
      if (!nw || !nh) return;
      const s = Math.max(W / nw, H / nh) * (Number(ov.scale) || 1);
      const w = nw * s, h = nh * s;
      ctx.drawImage(photo, (W - w) / 2 + (Number(ov.dx) || 0) / K, (H - h) / 2 + (Number(ov.dy) || 0) / K, w, h);
      const dim = Math.min(0.95, Math.max(0, Number(ed.dim ?? ed.photoDim ?? 0.45)));
      const g = ctx.createLinearGradient(0, 0, 0, H);
      ctx.save(); ctx.globalAlpha = dim; g.addColorStop(0, b.bg); g.addColorStop(1, b.bg2);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
    };
  }
  function overlayFor(row) {
    const ed = row?.cfg?.feedEdit || {};
    const logo = readyImg(ed.logo);
    if (!logo) return null;
    return (ctx, W, H) => {
      const size = Math.min(420, Math.max(80, Number(ed.logoSize) || 170));
      const r = logo.naturalWidth / logo.naturalHeight;
      const w = r >= 1 ? size : size * r, h = r >= 1 ? size / r : size;
      const m = 54, pos = ed.logoPos || 'tr';
      const x = pos.endsWith('l') ? m : pos.endsWith('c') ? (W - w) / 2 : W - m - w;
      const y = pos.startsWith('t') ? m : H - m - h;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 18; ctx.drawImage(logo, x, y, w, h); ctx.restore();
    };
  }

  function resolve(row, tplId, media) {
    const tpl = PD()?.FEED_BY_ID?.[tplId] || tplOf(row);
    if (!tpl) return null;
    // Paleta, movimientos y fondo son de la plantilla elegida en la fila; las demás miniaturas salen limpias
    const own = tpl.id === row?.cfg?.feedTemplate;
    const ed = own ? (row.cfg.feedEdit || {}) : {};
    return {
      item: deepFill(rawItem(row, tpl.id)),
      opts: {
        brandId: ed.brandId || tpl.brandId, brand: ed.colors || {}, handle: fill(ed.handle ?? window.ReelStudio?.state?.handle ?? ''), index: rowIndex(row),
        blockTx: own ? blockTx(row) : {}, underlay: own ? underlayFor(row, media) : null, overlay: own ? overlayFor(row) : null,
        // Plantilla de fondo + fuente del editor (editor-plantillas.js); vale para todas las miniaturas de la fila
        templateId: row?.cfg?.feedEdit?.bgTemplate || '', fontId: row?.cfg?.feedEdit?.fontId || '', presetId: row?.cfg?.feedEdit?.presetId || ''
      }
    };
  }
  async function preloadRow(row) {
    const ed = row?.cfg?.feedEdit;
    if (ed) await Promise.all([loadImg(ed.photo), loadImg(ed.logo)]);
  }

  /* ¿Se dibuja la lámina en lugar del reel? Vista previa en formato Feed, o exportando la imagen de feed */
  function active(row, renderOpts = {}) {
    if (!tplOf(row) || !PD()?.render) return false;
    if (renderOpts.exporting || renderOpts.measuring) return Boolean(renderOpts.feedStill);
    return window.KSLayer?.format?.() === 'feed';
  }

  let cache = { key: '', canvas: null, boxes: null };
  function draw(ctx, row, t, hitBoxes, renderOpts = {}, media = null) {
    const tpl = tplOf(row);
    const r = resolve(row, tpl.id, media);
    if (!r) return false;
    const ed = row.cfg.feedEdit || {};
    const mediaKey = ed.bgMedia && media ? (media.currentSrc || media.src || 'm') : '';
    const key = JSON.stringify([tpl.id, r.opts.index, Boolean(readyImg(ed.photo)), Boolean(readyImg(ed.logo)), document.fonts?.status, r.item, r.opts.brandId, r.opts.brand, r.opts.handle, r.opts.blockTx, mediaKey, r.opts.templateId, r.opts.fontId, r.opts.presetId, Boolean(r.opts.templateId && window.EditorPlantillas?.image?.(r.opts.templateId)), ed.dim, ed.photo?.length, ed.logo?.length, row.cfg.layoutOverrides?.['feed:@fondo']]);
    if (cache.key !== key || !cache.canvas) {
      const boxes = {};
      cache = { key, canvas: PD().render(r.item, { ...r.opts, format: 'feed', boxes }), boxes };
    }
    ctx.save();
    ctx.fillStyle = '#0b0a10';
    ctx.fillRect(0, 0, LW, LH);
    ctx.drawImage(cache.canvas, 0, FEED_TOP, LW, FEED_H);
    ctx.restore();
    if (hitBoxes) {
      if (ed.bgMedia && media) hitBoxes['feed:@fondo'] = { x: 0, y: FEED_TOP, w: LW, h: FEED_H };
      Object.entries(cache.boxes).forEach(([p, b]) => {
        if (b.w > 0 && b.h > 0) hitBoxes[`feed:${p}`] = { x: b.x * K, y: FEED_TOP + b.y * K, w: b.w * K, h: b.h * K };
      });
    }
    return true;
  }

  /* Edición de texto con doble clic en la vista previa */
  const pathOf = key => String(key || '').replace(/^feed:/, '');
  function getText(row, key) {
    const tpl = tplOf(row);
    if (!tpl) return '';
    const p = pathOf(key);
    const v = getP(rawItem(row, tpl.id), p);
    if (v == null && p === 'emoji' && tpl.kind === 'cover') return '✨';
    return v == null ? '' : String(v);
  }
  function setText(row, key, val) {
    const tpl = tplOf(row);
    const p = pathOf(key);
    if (!tpl || !p || p.startsWith('@')) return false;
    row.cfg.feedEdit ??= {};
    const ed = row.cfg.feedEdit;
    if (!ed.item || (ed.tplId && ed.tplId !== tpl.id)) ed.item = JSON.parse(JSON.stringify(PD().itemFromRow(row, tpl.id, rowIndex(row))));
    ed.tplId = tpl.id;
    setP(ed.item, p, p === 'n' && /^\d+$/.test(val) ? Number(val) : val);
    return true;
  }
  const isEditable = key => String(key || '').startsWith('feed:') && !pathOf(key).startsWith('@');

  /* «Texto original»: vuelve al texto del reel y a la posición de la plantilla */
  function reset(row) {
    if (!row?.cfg) return;
    if (row.cfg.feedEdit) { delete row.cfg.feedEdit.item; delete row.cfg.feedEdit.tplId; }
    Object.keys(row.cfg.layoutOverrides || {}).forEach(k => { if (k.startsWith('feed:')) delete row.cfg.layoutOverrides[k]; });
  }

  window.FeedEditor = Object.freeze({ active, draw, resolve, preloadRow, getText, setText, isEditable, reset });
})();
