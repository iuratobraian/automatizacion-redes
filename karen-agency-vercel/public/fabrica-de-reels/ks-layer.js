/* ks-layer.js — Diseños KS dentro de la Fábrica (pestaña «Diseños KS ✦» en 2 · Diseño).
 * Un diseño es una capa de elementos (textos con las 5 tipografías, destacados, botones, etiquetas, íconos, logo)
 * que se dibuja ENCIMA de cada reel. Así se usan todas las herramientas de la Fábrica (clips, efectos, música,
 * línea de tiempo) y el diseño se edita en la vista previa: tocar, arrastrar, agrandar con las esquinas o la rueda.
 * Formato del lote: 🎬 Reel 9:16 · 📱 Historia 9:16 · 🖼 Feed 4:5 (en Feed se muestra la franja que se publica).
 * Reel → se exporta como siempre (video). Historia y Feed → también como imágenes, o se envían al cliente para aprobar.
 * Los elementos viven en row.cfg.ksElements (clave «ks:<id>» en la vista previa y en la línea de tiempo).
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const qs = new URLSearchParams(location.search);
  const TPL = () => window.KSTemplates;
  const RS = () => window.ReelStudio;
  const st = () => RS()?.state;
  const onBridge = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const token = () => { try { return (onBridge ? localStorage.getItem('karen_admin_bridge_token') : '') || localStorage.getItem('karen_admin_token') || ''; } catch { return ''; } };
  async function api(path, init = {}) {
    const res = await fetch(path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token()}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Tu sesión de admin venció: volvé a entrar al panel de admin.');
    if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  // ── Cliente (por la dirección o el cliente abierto en el admin) y su marca ──
  function parentClients() { try { return (window.parent !== window && window.parent.ksAdminClients?.()) || []; } catch { return []; } }
  let pickedClient = null;
  function client() {
    if (pickedClient) return pickedClient;
    if (qs.get('clientId')) return { id: qs.get('clientId'), name: qs.get('client') || 'Cliente' };
    try { const c = window.parent !== window && window.parent.currentClient?.(); if (c) return { id: c.id, name: c.businessName || c.name || c.igHandle || 'Cliente' }; } catch {}
    return null;
  }
  const K = { brand: null, brandFor: null, format: 'reel', previews: false };
  async function loadBrand(force) {
    const c = client();
    if (!force && K.brand && K.brandFor === (c?.id || '')) return;
    K.brandFor = c?.id || '';
    K.brand = { ...TPL().defaultBrand };
    if (c) {
      try {
        const d = await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/brand-kit`);
        Object.entries(d.brandKit || {}).forEach(([k, v]) => { if (v && k !== 'updatedAt') K.brand[k] = v; });
      } catch {}
    }
    if (K.brand.logoUrl) { try { K.brand._logo = await TPL().loadImage(K.brand.logoUrl); } catch {} }
    redraw();
  }

  // ── Dibujo dentro de la vista previa y de la exportación (llamado por app.js en cada cuadro) ──
  const LW = 540, LH = 960, FEED_H = LW * 1.25, FEED_TOP = (LH - FEED_H) / 2;
  const band = () => K.format === 'feed' ? { top: FEED_TOP, h: FEED_H } : { top: 0, h: LH };
  function mediaFor(row, t) {
    const s = st(); if (!row || !s) return null;
    let clip = null; try { clip = RS().activeClip?.(t); } catch {}
    if (!clip || clip.type !== 'image') clip = (row.clips || []).find(c => c.type === 'image') || null;
    return clip ? s.images[clip.mediaIndex]?.img || null : null;
  }
  function drawPass(ctx, row, t, hitBoxes, renderOpts = {}, pass = 'all') {
    const els = row?.cfg?.ksElements;
    const ks = row?.cfg?.ks;
    if (!TPL() || (!els?.length && !ks)) return;
    const b = band(), k = LW / 1080;
    ctx.save();
    ctx.translate(0, b.top);
    ctx.scale(k, k);
    const boxes = TPL().drawLayer(ctx, els || [], K.brand, { height: b.h / k, t, shade: ks?.shade || 0, frame: ks?.frame, streaks: ks?.streaks, settle: !renderOpts.exporting && !st()?.playing, media: mediaFor(row, t), pass });
    ctx.restore();
    if (hitBoxes) {
      boxes.forEach(({ id, box }) => {
        if (box.w > 0 && box.h > 0) hitBoxes[`ks:${id}`] = { x: box.x * k, y: b.top + box.y * k, w: box.w * k, h: box.h * k };
      });
    }
  }
  function drawBackdrop(ctx, row, t, hitBoxes, renderOpts = {}) {
    // Las capas materializadas de Motion Studio se montan sobre la plantilla
    // normal; su backdrop no debe cubrir el video ni la composición base.
    if (row?.cfg?.ksOverlayOnly) return;
    drawPass(ctx, row, t, hitBoxes, renderOpts, 'backdrop');
  }
  function draw(ctx, row, t, hitBoxes, renderOpts = {}) {
    drawPass(ctx, row, t, hitBoxes, renderOpts, 'foreground');
  }
  // Franja de Feed: en la vista previa se oscurece lo que queda afuera del 4:5
  function mask(ctx, renderOpts) {
    if (K.format !== 'feed' || renderOpts?.exporting) return;
    ctx.save();
    ctx.fillStyle = 'rgba(4,3,10,0.72)';
    ctx.fillRect(0, 0, LW, FEED_TOP); ctx.fillRect(0, FEED_TOP + FEED_H, LW, LH - FEED_TOP - FEED_H);
    ctx.strokeStyle = 'rgba(192,132,252,0.9)'; ctx.setLineDash([8, 6]); ctx.lineWidth = 1.5;
    ctx.strokeRect(1, FEED_TOP, LW - 2, FEED_H);
    ctx.setLineDash([]); ctx.fillStyle = '#e9d5ff'; ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('FEED 4:5 · lo que se publica', 12, FEED_TOP - 10);
    ctx.restore();
  }
  function redraw() { const s = st(); if (s && !s.exporting && !s.playing) RS().drawCurrent(s.scrubT || 0); }

  // ── Aplicar diseños ──
  const uid = () => `ks-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  function curRow() { const s = st(); return s?.rows?.[s.current] || null; }

  function splitHookPair(hook, highlight) {
    const clean = String(hook || '').trim();
    if (!clean) return ['', ''];
    const hl = String(highlight || '').trim();
    if (hl && clean.toLowerCase().endsWith(hl.toLowerCase()) && clean.length > hl.length + 3) {
      return [clean.slice(0, clean.length - hl.length).trim(), clean.slice(clean.length - hl.length).trim()];
    }
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length <= 2) return [clean, ''];
    const cut = Math.ceil(words.length * 0.56);
    return [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
  }

  function buildBulletItems(bk) {
    const msgs = Array.isArray(bk.messages) ? bk.messages.map(m => String(m || '').trim()).filter(Boolean) : [];
    const fromReveal = String(bk.reveal || '')
      .split(/(?<=[.!?])\s+|\s*·\s*|\s[—–-]\s/)
      .map(s => s.replace(/^[¿¡"'\s]+|["'\s.]+$/g, '').trim())
      .filter(s => s.length >= 6);
    const pool = [...msgs, ...fromReveal];
    const seen = new Set();
    const out = [];
    for (const p of pool) {
      const short = (window.ScriptClarity ? window.ScriptClarity.fitChars(p, 40) : p);
      const k = short.toLowerCase();
      if (!seen.has(k)) { seen.add(k); out.push(short); }
      if (out.length >= 4) break;
    }
    return out;
  }

  function adaptScriptToElements(els, bk) {
    if (!Array.isArray(els) || !els.length || !bk) return;
    const isFeed = K.format === 'feed';
    const hasScript = Boolean(bk.hook || bk.reveal || bk.cta || bk.badge);
    if (!hasScript || isFeed) return;

    const textEls = els.filter(e => e.kind === 'text');
    // 1. Títulos principales (grandes >= 68px o titulo/destacado arriba/centro)
    const headlineEls = textEls.filter(e =>
      (Number(e.size) >= 68 || ['titulo', 'destacado'].includes(e.font))
      && !els.some(ic => (ic.kind === 'icon' || ic.kind === 'iconRing') && Math.abs((ic.y || 0) - (e.y || 0)) < 0.05)
    );
    const primaryTitle = headlineEls.find(e => e.font === 'titulo' || e.font === 'manuscrita' || Number(e.size) >= 84) || headlineEls[0];
    const accentTitle = headlineEls.find(e => e !== primaryTitle && (e.gradient || e.font === 'destacado' || Number(e.size) >= 72) && Math.abs((e.y || 0) - (primaryTitle?.y || 0)) < 0.16);

    if (bk.hook && primaryTitle) {
      if (accentTitle) {
        const [part1, part2] = splitHookPair(bk.hook, bk.highlight);
        primaryTitle.text = part1;
        accentTitle.text = part2 || (bk.highlight || '');
        if (!accentTitle.text) accentTitle.hidden = true;
      } else {
        primaryTitle.text = bk.hook;
      }
    }

    // 2. Bullets / ítems junto a íconos (check o iconRing)
    const bulletTextEls = textEls.filter(e =>
      e !== primaryTitle && e !== accentTitle &&
      els.some(ic => (ic.kind === 'icon' || ic.kind === 'iconRing') && Math.abs((ic.y || 0) - (e.y || 0)) < 0.045)
    );
    const bullets = buildBulletItems(bk);
    bulletTextEls.forEach((el, idx) => {
      if (bullets[idx]) el.text = bullets[idx];
    });

    // 3. Subtítulo / cuerpo principal (el primer texto chico/medio que no sea bullet ni firma final)
    const subEl = textEls.find(e =>
      e !== primaryTitle && e !== accentTitle && !bulletTextEls.includes(e)
      && (e.font === 'subtitulo' || e.font === 'texto' || Number(e.size) <= 56)
      && Number(e.y || 0) < 0.86
    );
    if (subEl) {
      const subText = bulletTextEls.length && bk.hook2
        ? bk.hook2
        : (bk.reveal || bk.hook2 || '');
      if (subText) subEl.text = (window.ScriptClarity ? window.ScriptClarity.fitChars(subText, 140) : subText);
    }

    // 4. Firma / frase inferior manuscrita si existe aparte
    const footerScript = textEls.find(e =>
      e !== primaryTitle && e !== accentTitle && e !== subEl && !bulletTextEls.includes(e)
      && e.font === 'manuscrita' && Number(e.y || 0) >= 0.72
    );
    if (footerScript && bk.hook2 && bk.hook2 !== subEl?.text) {
      footerScript.text = (window.ScriptClarity ? window.ScriptClarity.fitChars(bk.hook2, 44) : bk.hook2);
    }

    // 5. Badge y Botón CTA
    const badgeEl = els.find(e => e.kind === 'badge');
    if (badgeEl && bk.badge) badgeEl.text = String(bk.badge).slice(0, 18);

    const btnEl = els.find(e => e.kind === 'button');
    if (btnEl) {
      const ctaRaw = String(bk.cta || '').trim();
      if (ctaRaw) {
        btnEl.text = (window.ScriptClarity ? window.ScriptClarity.fitChars(ctaRaw, 36) : ctaRaw);
      } else if (bk.badge) {
        btnEl.text = `Comentá ${String(bk.badge).slice(0, 12)}`;
      }
    }

    // 6. Anti-colisión vertical simple entre bloques en la misma franja horizontal
    const flowEls = els
      .filter(e => !e.hidden && ['text', 'button', 'badge'].includes(e.kind) && !bulletTextEls.includes(e))
      .sort((a, b) => (a.y || 0) - (b.y || 0));
    for (let i = 1; i < flowEls.length; i++) {
      const prev = flowEls[i - 1];
      const cur = flowEls[i];
      const sameCol = Math.abs((prev.x || 0.5) - (cur.x || 0.5)) < 0.35;
      const minGap = ((Number(prev.size) || 40) + (Number(cur.size) || 40)) / 1920 * 0.9 + 0.035;
      if (sameCol && (cur.y - prev.y) < minGap) {
        cur.y = Math.min(0.93, prev.y + minGap);
      }
    }
  }

  function applyPreset(row, presetId) {
    if (!TPL()) return;
    const fp = TPL().freePreset(presetId);
    if (!row || !fp) return;
    row.cfg ??= {};
    if (!row.cfg.ksBackup || row.hook || row.reveal) {
      row.cfg.ksBackup = {
        hook: row.hook || row.cfg.ksBackup?.hook || '',
        hook2: row.hook2 || row.cfg.ksBackup?.hook2 || '',
        reveal: row.reveal || row.cfg.ksBackup?.reveal || '',
        cta: row.cta || row.cfg.ksBackup?.cta || '',
        highlight: row.highlight || row.cfg.ksBackup?.highlight || '',
        badge: row.badge || row.cfg.ksBackup?.badge || '',
        messages: Array.isArray(row.messages) && row.messages.length ? row.messages.slice() : (row.cfg.ksBackup?.messages || [])
      };
    }
    const bk = row.cfg.ksBackup;
    const els = fp.elements.map(e => ({ ...e, id: uid(), start: 0, dur: 0, anim: 'pop' }));
    adaptScriptToElements(els, bk);
    els.forEach((e, i) => {
      e.start = ['background', 'photo'].includes(e.kind) ? 0 : Math.min(2.4, i * 0.15);
      if (e.kind === 'background') e.anim = 'none';
      if (e.kind === 'photo') e.anim = 'zoom';
    });
    row.cfg.ksElements = els;
    row.cfg.ks = { preset: presetId, shade: fp.shade, frame: fp.frame, streaks: fp.streaks };
    // Aislamiento total: resetear herencia de plantilla previa para que arranque limpio,
    // pero permitiendo que el usuario agregue efectos/textos/stickers luego desde la línea de tiempo.
    row.cfg.beatsOn = false;
    row.cfg.colorGrade = 'none';
    row.cfg.bgEffect = 'none';
    row.cfg.sceneTransition = 'none';
    row.cfg.framing = 'full';
    row.cfg.cameraMotion = 'still';
    row.cfg.shade = 0;
    if (Array.isArray(row.cfg.stickers)) row.cfg.stickers = row.cfg.stickers.filter(s => !s.auto);
    if (Array.isArray(row.cfg.customSfx)) row.cfg.customSfx = row.cfg.customSfx.filter(s => !s.auto);
    // Los textos propios de la plantilla del reel se apagan (vuelven al quitar el diseño)
    row.hook = ''; row.reveal = ''; row.badge = '';
  }
  function removeDesign(row) {
    if (!row?.cfg) return;
    const bk = row.cfg.ksBackup;
    if (bk) {
      row.hook = bk.hook || '';
      if (bk.hook2 !== undefined) row.hook2 = bk.hook2;
      row.reveal = bk.reveal || '';
      if (bk.cta !== undefined) row.cta = bk.cta;
      if (bk.highlight !== undefined) row.highlight = bk.highlight;
      row.badge = bk.badge || '';
      if (Array.isArray(bk.messages) && bk.messages.length) row.messages = bk.messages.slice();
    }
    delete row.cfg.ksElements; delete row.cfg.ks; delete row.cfg.ksBackup;
    if (row.cfg.beatsOn === false) delete row.cfg.beatsOn;
    if (row.cfg.colorGrade === 'none') delete row.cfg.colorGrade;
    if (row.cfg.bgEffect === 'none') delete row.cfg.bgEffect;
    if (row.cfg.sceneTransition === 'none') delete row.cfg.sceneTransition;
    if (row.cfg.framing === 'full') delete row.cfg.framing;
    if (row.cfg.cameraMotion === 'still') delete row.cfg.cameraMotion;
    if (row.cfg.shade === 0) delete row.cfg.shade;
  }
  function applyPresetToCurrent(presetId) {
    const row = curRow();
    if (!row) return RS().toast?.(K.format === 'reel' ? 'Creá o elegí un reel primero (1 · Guiones).' : 'Tocá «Una lámina por cada foto» o creá un reel primero.');
    K.lastPreset = presetId;
    applyPreset(row, presetId);
    after('✦ Diseño KS+ aplicado: guion adaptado sin superposiciones');
  }
  function syncFromRowTexts(row) {
    if (!row?.cfg?.ksElements?.length) return;
    const prev = row.cfg.ksBackup || {};
    const bk = {
      hook: row.hook || prev.hook || '',
      hook2: row.hook2 || prev.hook2 || '',
      reveal: row.reveal || prev.reveal || '',
      cta: row.cta || prev.cta || '',
      highlight: row.highlight || prev.highlight || '',
      badge: row.badge || prev.badge || '',
      messages: Array.isArray(row.messages) && row.messages.length ? row.messages.slice() : (prev.messages || [])
    };
    adaptScriptToElements(row.cfg.ksElements, bk);
    row.cfg.ksBackup = bk;
    row.hook = ''; row.reveal = ''; row.badge = '';
  }
  function clearFromRow(row) {
    removeDesign(row);
  }
  function after(msg) {
    const s = st();
    s.selectedElement = null;
    RS().refreshAll?.();
    RS().changed?.();
    redraw(); panel(); renderQuickBar(); syncTimelineKsControls();
    if (msg) RS().toast?.(msg);
  }

  // Una lámina por foto (Feed / Historia): cada foto de la biblioteca es un «reel» corto de 1 foto
  function slidesFromPhotos() {
    const s = st();
    if (!s.images.length) return RS().toast?.('Primero subí fotos con «↑ Subir medios» o «📁 Material del cliente».');
    const preset = K.lastPreset || 'libre_neon';
    const start = s.rows.length;
    s.images.forEach((im, mediaIndex) => {
      const row = { id: `ks-slide-${Date.now().toString(36)}-${mediaIndex}`, badge: '', hook: '', reveal: '', description: '', hashtags: '', clips: [{ type: 'image', mediaIndex, duration: 4 }], cfg: { clipTransition: 'none', clipSfx: 'none', ksFormat: K.format } };
      applyPreset(row, preset);
      row.cfg.ksBackup = { hook: '', reveal: '', badge: '' };
      s.rows.push(row);
    });
    s.current = start; s.selectedClipIdx = 0; s.scrubT = 1.2;
    if ($('to')) $('to').value = String(s.rows.length);
    after(`🖼 ${s.images.length} láminas creadas (una por foto). Editalas en la vista previa.`);
  }

  // ── Exportar imágenes (Feed 4:5, Historia 9:16 o Reel 9:16) y enviar al cliente ──
  async function stills(rowsIdx, fmtOverride) {
    const s = st(), cv = $('canvas'), w0 = cv.width, h0 = cv.height, cur = s.current, t0 = s.scrubT || 0;
    const fmt = fmtOverride || K.format || 'reel';
    const out = [];
    const fmt0 = K.format;
    try {
      K.format = fmt; // las capas KS se ubican en la franja del formato que se exporta, aunque la vista previa esté en otro
      cv.width = 1080; cv.height = 1920;
      if (fmt === 'feed') await document.fonts?.ready; // que la lámina salga con las mismas fuentes que la vista previa
      for (const i of rowsIdx) {
        s.current = i;
        const rowI = s.rows[i];
        // Carrusel estático: UNA imagen 1080×1350 por lámina (antes salía una sola imagen por carrusel)
        const isCar = Boolean(rowI?.cfg?.isCarousel || rowI?.cfg?.staticCarousel || rowI?.format === 'carousel');
        const carSlides = isCar ? (rowI?.directorPlan?.editorialSlides || rowI?.directorPlan?.beats || []) : [];
        if (isCar && carSlides.length) {
          await document.fonts?.ready;
          for (const sl of carSlides) {
            const st0 = Number(sl.start) || 0;
            const dur0 = Number(sl.dur) || Math.max(0.5, (Number(sl.end) || st0 + 3) - st0);
            RS().drawCurrent(st0 + Math.min(1, dur0 / 2), { exporting: true, still: true, pixelWidth: 1080, pixelHeight: 1920 });
            const cc = document.createElement('canvas');
            cc.width = 1080; cc.height = 1350;
            cc.getContext('2d').drawImage(cv, 0, 285, 1080, 1350, 0, 0, 1080, 1350);
            const blobC = await new Promise((res, rej) => { try { cc.toBlob(b => b ? res(b) : rej(new Error('vacía')), 'image/jpeg', 0.94); } catch (e) { rej(e); } });
            out.push(new File([blobC], `carrusel-${String(out.length + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg' }));
          }
          continue;
        }
        // Fila con plantilla de Feed 4:5: la lámina nativa (la misma de la vista previa, con lo editado ahí y las capas KS)
        const feedStill = fmt === 'feed' && Boolean(s.rows[i]?.cfg?.feedTemplate);
        if (feedStill) await window.FeedEditor?.preloadRow?.(s.rows[i]);
        const els = s.rows[i]?.cfg?.ksElements || [];
        const t = Math.max(1.4, ...els.map(e => (Number(e.start) || 0) + 0.6));
        RS().drawCurrent(t, { exporting: true, still: true, feedStill, pixelWidth: 1080, pixelHeight: 1920 });
        const c = document.createElement('canvas');
        if (fmt === 'feed') { c.width = 1080; c.height = 1350; c.getContext('2d').drawImage(cv, 0, 285, 1080, 1350, 0, 0, 1080, 1350); }
        else { c.width = 1080; c.height = 1920; c.getContext('2d').drawImage(cv, 0, 0); }
        const blob = await new Promise((res, rej) => { try { c.toBlob(b => b ? res(b) : rej(new Error('vacía')), 'image/jpeg', 0.93); } catch (e) { rej(e); } });
        out.push(new File([blob], `${fmt}-${String(out.length + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg' }));
      }
    } finally {
      K.format = fmt0;
      cv.width = w0; cv.height = h0; s.current = cur;
      RS().drawCurrent(t0);
    }
    return out;
  }
  const exportRangeIdx = () => {
    const s = st();
    if (!s?.rows?.length) return [];
    const fromVal = Number($('from')?.value);
    const toVal = Number($('to')?.value);
    if (Number.isFinite(fromVal) && Number.isFinite(toVal) && fromVal >= 1 && toVal >= fromVal) {
      const a = Math.max(0, fromVal - 1), b = Math.min(s.rows.length - 1, toVal - 1);
      return Array.from({ length: b - a + 1 }, (_, k) => a + k);
    }
    return s.rows.map((_, i) => i);
  };
  const which = () => {
    const s = st();
    const sel = $('kslScope')?.value;
    if (sel) {
      const all = s.rows.map((_, i) => i);
      return sel === 'current' ? [s.current] : sel === 'all' ? all : all.filter(i => s.rows[i]?.cfg?.ksElements?.length);
    }
    return exportRangeIdx();
  };
  const say = t => {
    if ($('kslStatus')) $('kslStatus').textContent = t || '';
    if ($('status') && t) $('status').textContent = t;
  };
  const tainted = err => (String(err?.message).includes('Tainted') || err?.name === 'SecurityError') ? 'Una foto no permite exportarse (viene de otro sitio). Subila con «↑ Subir medios».' : err.message;
  async function downloadStills(opts = {}) {
    const idx = opts.rowsIdx || which();
    const allFeed = idx.length > 0 && idx.every(i => Boolean(st()?.rows?.[i]?.cfg?.feedTemplate || st()?.rows?.[i]?.cfg?.isCarousel || st()?.rows?.[i]?.cfg?.staticCarousel || st()?.rows?.[i]?.format === 'carousel'));
    const fmt = opts.format || (allFeed ? 'feed' : null) || (st()?.outKind && st().outKind !== 'both' ? st().outKind : K.format) || 'reel';
    if (!idx.length) return say('No hay láminas o reels para exportar como imagen.');
    say(`Preparando ${idx.length} imagen(es) en formato ${fmt === 'feed' ? 'Feed 4:5' : fmt === 'story' ? 'Historia 9:16' : 'Reel 9:16'}…`);
    try {
      const files = await stills(idx, fmt);
      if (window.PostDesigner?.zip && files.length > 1) {
        const blob = await window.PostDesigner.zip(files.map(f => ({ name: f.name, blob: f })));
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${fmt}-${(client()?.name || 'lote').replace(/[^\w-]+/g, '-')}.zip`; a.click();
      } else files.forEach(f => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); });
      say(`⬇ ${files.length} imagen(es) descargadas (${fmt})`);
    } catch (err) { say(`❌ ${tainted(err)}`); }
  }
  async function sendToClient(opts = {}) {
    const c = client();
    if (!c) return say('Elegí el cliente (en Diseño → KS+ o abriendo desde el panel) para poder enviárselo.');
    const idx = opts.rowsIdx || which();
    const hasCar = idx.some(i => Boolean(st()?.rows?.[i]?.cfg?.isCarousel || st()?.rows?.[i]?.cfg?.staticCarousel || st()?.rows?.[i]?.format === 'carousel'));
    const fmt = opts.format || (hasCar ? 'feed' : (st()?.outKind === 'feed' ? 'feed' : st()?.outKind === 'story' ? 'story' : K.format)) || 'feed';
    const postFmt = fmt === 'feed' ? 'feed' : 'story';
    if (!idx.length) return say('No hay láminas para enviar.');
    if (postFmt === 'feed' && idx.length > 10) return say('Instagram admite hasta 10 láminas por carrusel: elegí menos.');
    try {
      say('Preparando imágenes…');
      const files = await stills(idx, postFmt);
      const urls = [];
      for (let i = 0; i < files.length; i++) { say(`Subiendo ${i + 1} de ${files.length}…`); urls.push((await window.KSDirectUpload.upload(files[i], { folder: `clientes/${c.id}/${postFmt === 'feed' ? 'carruseles' : 'historias'}` })).url); }
      const when = $('kslWhen')?.value ? new Date($('kslWhen').value).toISOString() : undefined;
      const first = st().rows[idx[0]]?.cfg?.ksElements?.find(e => e.kind === 'text')?.text || st().rows[idx[0]]?.hook || '';
      const title = String(first || (postFmt === 'feed' ? `Carrusel ${files.length} fotos` : 'Historia')).replace(/\s+/g, ' ').slice(0, 80);
      if (postFmt === 'feed') {
        await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/posts`, { method: 'POST', body: JSON.stringify({ type: 'feed', title, caption: $('kslCaption')?.value || st().rows[idx[0]]?.caption || st().rows[idx[0]]?.description || '', mediaUrls: urls, scheduledAt: when, status: 'pending_approval' }) });
      } else {
        for (const u of urls) await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/posts`, { method: 'POST', body: JSON.stringify({ type: 'story', title, caption: '', mediaUrl: u, scheduledAt: when, status: 'pending_approval' }) });
      }
      say(`✅ Enviado a ${c.name} para aprobar (${files.length} ${postFmt === 'feed' ? 'láminas en un carrusel' : 'historias'}).`);
      RS().toast?.('📤 Enviado al cliente para aprobar');
      try { window.parent?.loadOverview?.(true); } catch {}
    } catch (err) { say(`❌ ${tainted(err)}`); }
  }

  // ── Pestaña «Diseños KS ✦» en 2 · Diseño ──
  const FONT_LABEL = { titulo: 'Títulos · Montserrat ExtraBold', destacado: 'Destacado · Montserrat Bold Italic', subtitulo: 'Subtítulo · Poppins Medium', texto: 'Texto · DM Sans', manuscrita: 'Manuscrita · Caveat' };
  const ADD = [['text', '🔤 Texto'], ['manuscrita', '✍️ Frase'], ['destacado', '✨ Destacado'], ['button', '🔘 Botón'], ['badge', '🏷 Etiqueta'], ['icon', '⭐ Ícono'], ['iconRing', '💠 Ícono neón'], ['glowline', '➖ Línea'], ['logo', '🅺 Logo']];
  const ANIMS = [['pop', 'Pop'], ['fade', 'Aparecer'], ['slide-up', 'Subir'], ['slide-left', 'Entrar de costado'], ['zoom', 'Zoom'], ['none', 'Sin animación']];
  function newElement(kind) {
    const m = { text: { kind: 'text', text: 'Tu texto', font: 'titulo', size: 90 }, manuscrita: { kind: 'text', text: 'Tu frase', font: 'manuscrita', size: 90 }, destacado: { kind: 'text', text: 'DESTACADO', font: 'destacado', size: 100, gradient: true, glow: true },
      button: { kind: 'button', text: K.brand?.cta || '¡Hablemos!', size: 48 }, badge: { kind: 'badge', text: 'NUEVO', size: 40, style: 'filled' }, icon: { kind: 'icon', icon: 'star', size: 100, color: '#c084fc' },
      iconRing: { kind: 'iconRing', icon: 'megaphone', size: 90 }, glowline: { kind: 'glowline', size: 40 }, logo: { kind: 'logo', size: 80 },
      caja: { kind: 'button', style: 'card', text: 'Tu idea clave en\ndos o tres líneas', size: 44, anim: 'slide-up' },
      vidrio: { kind: 'button', style: 'glass', text: 'Dato importante', size: 50, anim: 'blur' },
      boton3d: { kind: 'button', style: '3d', text: K.brand?.cta || 'Escribime', size: 52, anim: 'bounce', idle: 'pulse' },
      brillo: { kind: 'button', style: 'shine', text: 'Link en la bio', size: 50, anim: 'zoom' },
      sticker: { kind: 'badge', style: 'sticker', text: '¡NUEVO!', size: 44, anim: 'stamp', idle: 'wiggle' },
      marcador: { kind: 'badge', style: 'marker', text: 'la parte clave', size: 56, anim: 'typewriter' },
      globo: { kind: 'button', style: 'bubble', text: '¿Te pasó esto?', size: 46, anim: 'drop', idle: 'float' },
      contorno: { kind: 'button', style: 'outline', text: 'Guardalo', size: 46, anim: 'slide-right' } }[kind] || { kind: 'text', text: 'Tu texto', font: 'titulo', size: 90 };
    return { id: uid(), x: 0.5, y: 0.5, start: Math.round((st()?.scrubT || 0) * 10) / 10, dur: 0, anim: 'pop', ...m };
  }
  const selected = () => { const key = st()?.selectedElement; if (!String(key || '').startsWith('ks:')) return null; const id = key.slice(3); return curRow()?.cfg?.ksElements?.find(e => e.id === id) || null; };

  const FMT_ORDER = ['reel', 'story', 'feed'];
  const FMT_LABEL = { reel: '🎬 Reel 9:16', story: '📱 Historia 9:16', feed: '🖼 Feed 4:5' };
  function syncFormatBtn() {
    const btn = $('batchFormatCycleBtn');
    if (btn) btn.textContent = FMT_LABEL[K.format] || FMT_LABEL.reel;
  }
  function setFormat(fmt, { silent = false } = {}) {
    if (!FMT_ORDER.includes(fmt)) return;
    K.format = fmt;
    const s = st();
    if (s) s.ksFormat = fmt;
    syncFormatBtn();
    renderQuickBar();
    redraw();
    if (!silent) RS().toast?.(`Formato del lote: ${FMT_LABEL[fmt]}`);
  }
  function cycleFormat() {
    const next = FMT_ORDER[(FMT_ORDER.indexOf(K.format) + 1) % FMT_ORDER.length];
    setFormat(next);
  }
  function addElement(kind) {
    const row = curRow(), s = st();
    if (!row) return RS().toast?.('Creá o elegí un reel primero.');
    row.cfg ??= {}; row.cfg.ksElements ??= []; row.cfg.ks ??= { shade: 0 };
    const el = newElement(kind);
    row.cfg.ksElements.push(el);
    s.selectedElement = `ks:${el.id}`;
    s.selectedTimelineLayer = `ks:${el.id}`;
    RS().refreshSelection?.();
    RS().changed?.();
    redraw();
    renderQuickBar();
  }
  function syncTimelineKsControls() {
    const row = curRow();
    if ($('tlKsShade')) $('tlKsShade').value = String(row?.cfg?.ks?.shade ?? 0);
    if ($('tlKsFrame')) $('tlKsFrame').checked = Boolean(row?.cfg?.ks?.frame);
    if ($('tlKsStreaks')) $('tlKsStreaks').checked = Boolean(row?.cfg?.ks?.streaks);
  }
  // Estilo de caja y movimiento continuo del elemento KS elegido (se guardan con data-el)
  function elStyleRow() {
    const el = selected(); if (!el) return '';
    const T = TPL() || {};
    const opt = (list, cur) => (list || []).map(o => `<option value="${esc(o.id)}" ${String(cur || '') === o.id ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
    const isBox = el.kind === 'button' || el.kind === 'badge';
    return `<div class="ksl-row" style="font-size:12px;">
      ${isBox ? `<label class="ksl-field">Estilo de caja<select data-el="style">${opt(T.boxStyles, el.style)}</select></label>` : ''}
      <label class="ksl-field">Entrada<select data-el="anim">${opt(T.anims, el.anim || 'pop')}</select></label>
      <label class="ksl-field">Movimiento<select data-el="idle">${opt(T.idles, el.idle)}</select></label>
    </div>`;
  }
  function renderQuickBar() {
    const bar = $('ksQuickBar');
    if (!bar) return;
    const s = st(), row = curRow(), c = client(), list = parentClients();
    const show = s?.tplFilter === 'ks' || Boolean(row?.cfg?.ks) || K.format !== 'reel';
    bar.hidden = !show;
    if (!show) return;
    bar.innerHTML = `
      <div class="ksl-row">
        <button type="button" class="mini-btn accent-mini" data-k="applyAll" ${row?.cfg?.ks ? '' : 'disabled'}>✦ Usar este diseño en todos</button>
        <button type="button" class="mini-btn" data-k="remove" ${row?.cfg?.ks ? '' : 'disabled'}>Quitar diseño KS+</button>
        ${K.format !== 'reel' ? '<button type="button" class="mini-btn" data-k="slides">🖼 1 lámina por foto</button>' : ''}
        <span class="ksl-client" style="font-size:12px;">${list.length ? `Cliente: <select data-k="client"><option value="">— elegir —</option>${list.map(x => `<option value="${esc(x.id)}" ${c?.id === x.id ? 'selected' : ''}>${esc(x.businessName || x.name || x.igHandle || x.id)}</option>`).join('')}</select>` : c ? `Cliente: <strong>${esc(c.name)}</strong>` : '<span class="ksl-hint">Sin cliente</span>'}</span>
      </div>
      ${elStyleRow()}
      <details class="ksl-brand-details">
        <summary class="ksl-title" style="font-size:12px;">🎨 Marca del cliente (sigla, nombre, colores, logo)</summary>
        <div class="ksl-row" style="margin-top:6px;">
          ${[['mono', 'Sigla'], ['name', 'Nombre'], ['tagline', 'Frase corta'], ['cta', 'Botón']].map(([k, l]) => `<label class="ksl-field">${l}<input data-b="${k}" value="${esc(K.brand?.[k] || '')}"></label>`).join('')}
          <label class="ksl-color">Principal<input type="color" data-b="accent" value="${esc(K.brand?.accent || '#8b3dff')}"></label>
          <label class="ksl-color">Brillo<input type="color" data-b="accent2" value="${esc(K.brand?.accent2 || '#c084fc')}"></label>
          <label class="ksl-field">Logo<input type="file" accept="image/*" data-k="logo"></label>
          <button type="button" class="mini-btn accent-mini" data-k="brandSave" ${c ? '' : 'disabled'}>💾 Guardar marca</button>
        </div>
      </details>`;
  }

  function build() {
    if ($('batchFormatCycleBtn') && !$('batchFormatCycleBtn').dataset.ksBound) {
      $('batchFormatCycleBtn').dataset.ksBound = '1';
      $('batchFormatCycleBtn').addEventListener('click', cycleFormat);
      syncFormatBtn();
    }
    const qbar = $('ksQuickBar');
    if (qbar && !qbar.dataset.ksBound) {
      qbar.dataset.ksBound = '1';
      qbar.addEventListener('click', onClick);
      qbar.addEventListener('input', onInput);
      qbar.addEventListener('change', onInput);
    }
    const tlBar = $('tlKsBar');
    if (tlBar && !tlBar.dataset.ksBound) {
      tlBar.dataset.ksBound = '1';
      // Cajas y botones con estilos nuevos (vidrio, 3D, sticker, marcador, globo…), cada uno con su entrada animada
      let anchor = tlBar.querySelector('[data-ks-add="logo"]');
      [['caja', '📦 Caja'], ['vidrio', '🧊 Vidrio'], ['boton3d', '🎯 Botón 3D'], ['brillo', '✨ Botón brillo'], ['contorno', '⬜ Contorno'], ['sticker', '🏷 Sticker'], ['marcador', '🖍 Marcador'], ['globo', '💬 Globo']]
        .forEach(([k, l]) => { if (tlBar.querySelector(`[data-ks-add="${k}"]`)) return; const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'mini-btn'; btn.dataset.ksAdd = k; btn.textContent = l; if (anchor) { anchor.after(btn); anchor = btn; } else tlBar.append(btn); });
      tlBar.addEventListener('click', e => {
        const b = e.target.closest('[data-ks-add]');
        if (b) addElement(b.dataset.ksAdd);
      });
      const onBackdropOpt = (ev, key, isCheck) => {
        const row = curRow(); if (!row) return;
        row.cfg ??= {}; row.cfg.ks ??= {};
        row.cfg.ks[key] = isCheck ? ev.target.checked : Number(ev.target.value);
        redraw();
        if (ev.type === 'change') RS().changed?.();
      };
      $('tlKsShade')?.addEventListener('input', e => onBackdropOpt(e, 'shade', false));
      $('tlKsShade')?.addEventListener('change', e => onBackdropOpt(e, 'shade', false));
      $('tlKsFrame')?.addEventListener('change', e => onBackdropOpt(e, 'frame', true));
      $('tlKsStreaks')?.addEventListener('change', e => onBackdropOpt(e, 'streaks', true));
    }
    if ($('exportImagesBtn') && !$('exportImagesBtn').dataset.ksBound) {
      $('exportImagesBtn').dataset.ksBound = '1';
      $('exportImagesBtn').addEventListener('click', () => downloadStills());
    }
    if ($('sendClientImagesBtn') && !$('sendClientImagesBtn').dataset.ksBound) {
      $('sendClientImagesBtn').dataset.ksBound = '1';
      $('sendClientImagesBtn').addEventListener('click', () => sendToClient());
    }
    renderQuickBar();
    syncTimelineKsControls();
  }
  function showTab() { renderQuickBar(); }
  function panel() { renderQuickBar(); syncTimelineKsControls(); }
  async function drawPreviews() {
    if (!TPL()) return;
    const s = st(), row = curRow();
    const im = row?.clips?.find(c => c.type === 'image') ? s.images[row.clips.find(c => c.type === 'image').mediaIndex]?.img : s.images[0]?.img;
    for (const p of TPL().presets) {
      const c = document.querySelector(`#panelKs canvas[data-pv="${p.id}"]`);
      if (!c) continue;
      const ctx = c.getContext('2d'), k = c.width / 1080, HH = c.height / k;
      ctx.fillStyle = '#16131f'; ctx.fillRect(0, 0, c.width, c.height);
      if (im) { const sc = Math.max(c.width / im.width, c.height / im.height); ctx.drawImage(im, (c.width - im.width * sc) / 2, (c.height - im.height * sc) / 2, im.width * sc, im.height * sc); }
      const fp = TPL().freePreset(p.id);
      ctx.save(); ctx.scale(k, k);
      TPL().drawLayer(ctx, fp.elements, K.brand, { height: HH, shade: fp.shade, frame: fp.frame, streaks: fp.streaks, media: im });
      ctx.restore();
    }
  }

  async function onClick(e) {
    const t = e.target.closest('[data-k]');
    if (!t || t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type === 'file')) return;
    const a = t.dataset.k, v = t.dataset.v, row = curRow(), s = st();
    switch (a) {
      case 'fmt': K.format = v; s.ksFormat = v; if (row) { row.cfg ??= {}; } panel(); redraw(); break;
      case 'preset':
        if (!row) return RS().toast?.(K.format === 'reel' ? 'Creá o elegí un reel primero (1 · Guiones).' : 'Tocá «Una lámina por cada foto» o creá un reel primero.');
        K.lastPreset = v; applyPreset(row, v); after('✦ Diseño aplicado: tocá cualquier texto en la vista previa para editarlo'); break;
      case 'applyAll': {
        const src = row?.cfg; if (!src?.ks) return;
        s.rows.forEach(r => { if (r === row) return; applyPreset(r, src.ks.preset); r.cfg.ksElements = src.ksElements.map(x => ({ ...x, id: uid() })); r.cfg.ks = { ...src.ks }; });
        after(`✦ Diseño copiado a ${s.rows.length - 1} reel(s)`); break;
      }
      case 'remove': removeDesign(row); after('Diseño quitado de este reel'); break;
      case 'slides': slidesFromPhotos(); break;
      case 'add':
        if (!row) return RS().toast?.('Creá o elegí un reel primero.');
        row.cfg ??= {}; row.cfg.ksElements ??= []; row.cfg.ks ??= { shade: 0 };
        { const el = newElement(v); row.cfg.ksElements.push(el); s.selectedElement = `ks:${el.id}`; }
        RS().refreshSelection?.(); RS().changed?.(); redraw(); panel(); break;
      case 'elDup': { const el = selected(); if (!el) return; const c = { ...el, id: uid(), dx: (Number(el.dx) || 0) + 14, dy: (Number(el.dy) || 0) + 14 }; row.cfg.ksElements.push(c); s.selectedElement = `ks:${c.id}`; RS().changed?.(); redraw(); panel(); break; }
      case 'elDel': { const el = selected(); if (!el) return; row.cfg.ksElements = row.cfg.ksElements.filter(x => x !== el); s.selectedElement = null; RS().refreshSelection?.(); RS().changed?.(); redraw(); panel(); break; }
      case 'brandSave': { const c = client(); if (!c) return; try { const { _logo, ...b } = K.brand; await api(`/api/agency/admin/clients/${encodeURIComponent(c.id)}/brand-kit`, { method: 'PUT', body: JSON.stringify(b) }); RS().toast?.(`💾 Marca guardada para ${c.name}`); } catch (err) { RS().toast?.(err.message); } break; }
      case 'download': downloadStills(); break;
      case 'send': sendToClient(); break;
    }
  }
  async function onInput(e) {
    const t = e.target, row = curRow();
    if (t.dataset.k === 'client') { if (e.type !== 'change') return; const f = parentClients().find(x => x.id === t.value); pickedClient = f ? { id: f.id, name: f.businessName || f.name || f.igHandle } : null; await loadBrand(true); panel(); return; }
    if (t.dataset.k === 'logo' && t.files?.[0]) {
      try { const up = await window.KSDirectUpload.upload(t.files[0], { folder: `clientes/${client()?.id || 'sin-cliente'}/marca` }); K.brand.logoUrl = up.url; K.brand._logo = await TPL().loadImage(up.url); redraw(); RS().toast?.('Logo listo: tocá «Guardar marca del cliente» para dejarlo fijo.'); } catch (err) { RS().toast?.(err.message); }
      return;
    }
    if (t.dataset.el) {
      const el = selected(); if (!el) return;
      const k = t.dataset.el;
      el[k] = t.type === 'checkbox' ? t.checked : (t.type === 'range' || t.type === 'number') ? Number(t.value) : t.value;
      redraw();
      if (e.type === 'change') { RS().changed?.(); if (k === 'start' || k === 'dur') RS().renderLayersTimeline?.(); }
    } else if (t.dataset.ks && row) {
      row.cfg ??= {}; row.cfg.ks ??= {};
      row.cfg.ks[t.dataset.ks] = t.type === 'checkbox' ? t.checked : Number(t.value);
      redraw(); if (e.type === 'change') RS().changed?.();
    } else if (t.dataset.b) {
      K.brand[t.dataset.b] = t.value; redraw();
      if (e.type === 'change') drawPreviews();
    }
  }

  // Sincronización periódica con selección, formato y cliente en el admin
  function bindPreview() {
    let last = '';
    setInterval(() => {
      const key = String(st()?.selectedElement || '') + '|' + (st()?.current ?? '');
      if (key !== last) { last = key; panel(); }
      const fmt = st()?.ksFormat; if (fmt && fmt !== K.format) { K.format = fmt; panel(); }
      const c = client(); if ((c?.id || '') !== K.brandFor) loadBrand(true).then(panel);
    }, 400);
  }

  function open(format) {
    if (format) setFormat(format, { silent: true });
    RS()?.showStep?.('designCard');
    const ksBtn = $('filterKsTpl');
    if (ksBtn) ksBtn.click();
    redraw();
  }

  function init() {
    if (!RS() || !TPL()) return setTimeout(init, 300);
    TPL().loadFonts();
    build();
    bindPreview();
    loadBrand(true);
    const m = qs.get('mode');
    if (m === 'fotos' || m === 'feed') setTimeout(() => open('feed'), 400);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  // ── Capas KS automáticas (Director, Fábrica y lote): 1 etiqueta en la mitad y 1 botón en el cierre, solo donde
  // la franja de arriba está libre (sin widgets Motion ni otras capas en ese momento). Llevan auto/autoKs para
  // rehacerlas sin duplicar y para que el Director las limpie al regenerar.
  const PILLAR_LABEL = { educativo: 'TOMÁ NOTA ✍️', autoridad: 'DATO REAL 📊', emocional: 'LEELO 👀', conversion: 'OPORTUNIDAD 🔥', entretenimiento: 'POV 😅' };
  // opts (estilo Avatar + asistente): { badge: false, buttonY, buttonStart } para no tapar títulos ni la cara
  function autoAccents(row, total, opts = {}) {
    if (!row) return 0;
    row.cfg ??= {};
    const keep = (row.cfg.ksElements || []).filter(e => e && !e.autoKs);
    row.cfg.ksElements = keep;
    // Con un diseño KS completo (plantilla) no se suma nada: ya tiene su propia composición
    if (row.cfg.ks?.preset && row.cfg.ks.preset !== 'motion-studio') return 0;
    const dur = Math.max(4, Number(total) || 0);
    if (dur < 7) return 0;
    let seed = 0; for (const c of String(`${row.id || ''}|${row.hook || ''}`)) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
    const pickS = arr => arr[seed++ % arr.length];
    const topBusy = (a, b) => (row.cfg.dynamicFx || []).some(f => {
      const s0 = Number(f.start) || 0, s1 = s0 + (Number(f.duration) || 3);
      const fy = Number(f.y) || 0.5;
      // Las escenas Motion grandes (ms-*) ocupan casi todo el alto: también cuentan como ocupado arriba
      return a < s1 && b > s0 && (fy <= 0.42 || (String(f.preset || '').startsWith('ms-') && fy <= 0.6));
    }) || keep.some(e => {
      const s0 = Number(e.start) || 0, d = Number(e.dur) || dur, ey = Number(e.y) || 0.5;
      return a < s0 + d && b > s0 && ey < 0.3;
    });
    const added = [];
    // 1) Etiqueta en la mitad del reel (arriba a la izquierda)
    const pillar = String(row.pillar || '').toLowerCase();
    const label = PILLAR_LABEL[pillar] || pickS(['LA CLAVE 🔑', 'OJO 👀', 'TIP 💡', 'IMPORTANTE ⚡']);
    for (const f of opts.badge === false ? [] : [0.42, 0.52, 0.34, 0.6]) {
      const st0 = Math.round(dur * f * 10) / 10, en = st0 + 2.6;
      if (en > dur - 3.4 || topBusy(st0, en)) continue;
      added.push({ id: uid(), kind: 'badge', style: pickS(['sticker', 'marker', 'filled']), text: label, size: 40, x: 0.24, y: 0.15,
        start: st0, dur: 2.6, anim: pickS(['stamp', 'pop', 'typewriter']), idle: 'wiggle', auto: true, autoKs: true });
      break;
    }
    // 2) Botón de acción en el cierre (arriba al centro), con el pedido real del CTA
    const cta = String(row.cta || '').toLowerCase();
    const btnText = /compart|envi|mand|etiquet/.test(cta) ? 'Mandáselo a alguien 📤'
      : /segu|perfil/.test(cta) ? 'Seguime para más ➕'
      : /link|bio|web/.test(cta) ? 'Link en la bio 🔗'
      : 'Guardalo para después 📌';
    const bs = Number.isFinite(Number(opts.buttonStart)) && opts.buttonStart !== null
      ? Math.round(Math.max(0, Math.min(dur - 1.5, Number(opts.buttonStart) + 0.3)) * 10) / 10
      : Math.round((dur - 3.0) * 10) / 10;
    const by = Number(opts.buttonY) > 0 ? Number(opts.buttonY) : 0.14;
    if (by > 0.5 || !topBusy(bs, dur)) {
      added.push({ id: uid(), kind: 'button', style: pickS(['shine', '3d', 'glass']), text: btnText, size: 42, x: 0.5, y: by,
        start: bs, dur: Math.round((dur - bs - 0.1) * 10) / 10, anim: pickS(['zoom', 'bounce', 'slide-up']), idle: 'pulse', auto: true, autoKs: true });
    }
    row.cfg.ksElements = keep.concat(added);
    return added.length;
  }

  window.KSLayer = Object.freeze({
    draw, drawBackdrop, mask, open, format: () => K.format, brand: () => K.brand, mediaFor,
    setFormat, cycleFormat, applyPreset, applyPresetToCurrent, clearFromRow, syncFromRowTexts,
    addElement, renderQuickBar, syncFormatBtn, downloadStills, sendToClient, autoAccents
  });
})();
