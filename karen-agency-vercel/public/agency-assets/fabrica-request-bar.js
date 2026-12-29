// ✨ Barra minimalista plegable "Pedir al equipo IA" + botón único "Armar carrusel" + producción automática con el Director
// - Empieza siempre plegada para mantener la Fábrica limpia y ordenada.
// - Evita botones duplicados montando un único "Armar carrusel" junto al botón principal del Director.
// - Todo Reel creado desde Ideas y guiones (o desde un pedido rápido) se arma con el Director y el equipo IA completo.
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const params = new URLSearchParams(location.search);
  const clientId = params.get('clientId') || '';
  const niche = params.get('niche') || '';
  const initialIdeaId = params.get('ideaId') || '';
  const initialFormat = params.get('format') || 'reel';

  function authHeaders() {
    const h = { 'Content-Type': 'application/json' };
    try {
      const onLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
      const tok = (onLocal ? localStorage.getItem('karen_admin_bridge_token') : '') || localStorage.getItem('karen_admin_token') || '';
      if (tok) h.Authorization = `Bearer ${tok}`;
    } catch {}
    return h;
  }

  async function apiReq(url, opts = {}) {
    const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.headers || {}) } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.success === false) throw new Error(d.error || `Error ${r.status}`);
    return d;
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function waitForFactoryAndDirector(timeoutMs = 12000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (window.ReelsFactory?.appendRows && (window.__reelsFactory?.produceOneReel || window.ReelDirector?.prepare)) {
        return true;
      }
      await sleep(250);
    }
    return Boolean(window.ReelsFactory?.appendRows);
  }

  function enableDirectorMode() {
    const tg = document.getElementById('directorModeToggle');
    if (tg) tg.checked = true;
    try { localStorage.setItem('ks-director-mode', '1'); } catch {}
    const sel = document.getElementById('directorStyleSelect');
    if (sel && sel.value !== 'editorial' && sel.value !== 'clone_editorial') {
      sel.value = 'editorial';
    }
    window.__reelsDirectorArmed = true;
    try { window.__reelsSetDirectorMode?.(true); } catch {}
  }

  const STATIC_SLIDE_DUR = 3;
  const BAD_STOCK_PHOTO_RE = /\b(text|quote|poster|flyer|banner|infographic|template|mockup|watermark|logo|icon|emoji|cartoon|illustration|vector|3d|render|meme|typography|font|lettering|signage|newspaper|magazine cover|screenshot|chart label)\b/i;

  function buildStockPhotoQuery(slide = {}, topicLabel = '', idx = 0) {
    const explicit = String(slide.imageQuery || slide.visual || '').trim();
    if (explicit && explicit.length >= 3 && explicit.length <= 60) return explicit;
    const raw = `${topicLabel || ''} ${slide.headline || ''} ${slide.sub || ''}`.toLowerCase();
    if (/trading|bolsa|invers|finanz|dinero|stop\s*loss|cripto|btc|forex|mercado/.test(raw)) {
      return ['stock market chart dark', 'trader laptop night', 'financial desk minimal', 'finance analysis workspace', 'business notebook desk'][idx % 5];
    }
    if (/salud|medic|clinica|psicol|terap|mental|ansied|estres/.test(raw)) {
      return ['calm minimalist morning', 'person journaling peaceful', 'wellness light room', 'peaceful coffee desk', 'mindfulness sunlight'][idx % 5];
    }
    if (/fit|gym|entren|rutina|ejercicio/.test(raw)) {
      return ['gym workout minimal', 'fitness training portrait', 'athletic running morning', 'dumbbell dark gym', 'active lifestyle'][idx % 5];
    }
    if (/estetic|piel|belleza|spa|skincare/.test(raw)) {
      return ['minimalist skincare bottle', 'beauty spa aesthetic', 'clean facial care', 'natural light vanity', 'wellness aesthetic'][idx % 5];
    }
    if (/marketing|redes|venta|cliente|negocio|emprend/.test(raw)) {
      return ['modern workspace laptop', 'creative desk minimal', 'business planning coffee', 'smartphone dark aesthetic', 'entrepreneur desk'][idx % 5];
    }
    return ['minimalist dark desk', 'modern workspace aesthetic', 'clean architecture light', 'calm office morning', 'abstract minimal shadow'][idx % 5];
  }

  async function searchCleanStockPhotos(query, usedIds = new Set(), page = 1) {
    const q = String(query || '').trim();
    if (!q) return [];
    const qs = new URLSearchParams({ q, kind: 'photo', page: String(page), orientation: 'vertical', lang: /[ñáéíóú]/i.test(q) ? 'es' : 'en' });
    const data = await apiReq(`/api/agency/admin/pixabay/search?${qs.toString()}`).catch(() => ({}));
    const items = (data.items || []).filter(it => {
      const sid = String(it?.id ?? '');
      const tags = String(it?.tags || '').toLowerCase();
      if (!it?.url || !sid || usedIds.has(sid)) return false;
      if (it.kind && it.kind !== 'photo') return false;
      if (BAD_STOCK_PHOTO_RE.test(tags)) return false;
      return true;
    });
    return items.sort((a, b) => {
      const va = Number(a.height) >= Number(a.width) ? 1 : 0;
      const vb = Number(b.height) >= Number(b.width) ? 1 : 0;
      return vb - va;
    });
  }

  async function attachStaticImagesToCarouselRow(row, slideCount, topicLabel = '') {
    if (!row || !slideCount) return 0;
    if (row.cfg?.carouselNoBg) {
      row.clips = [];
      try { window.ReelStudio?.drawCurrent?.(0); } catch {}
      return 0;
    }
    const st = window.ReelStudio?.state;
    if (!st || !Array.isArray(st.images)) return 0;
    try {
      const slides = Array.isArray(row.directorPlan?.editorialSlides) && row.directorPlan.editorialSlides.length
        ? row.directorPlan.editorialSlides
        : (Array.isArray(row.directorPlan?.beats) ? row.directorPlan.beats : []);
      const usedIds = new Set();
      const loadedByUrl = new Map();
      const clips = [];
      for (let k = 0; k < slideCount; k++) {
        if (k > 0) await sleep(260);
        const s = slides[k] || {};
        const q = buildStockPhotoQuery(s, topicLabel, k);
        let hits = await searchCleanStockPhotos(q, usedIds, 1 + (k % 2));
        if (!hits.length) hits = await searchCleanStockPhotos(buildStockPhotoQuery({}, topicLabel, k + 1), usedIds, 1);
        if (!hits.length) {
          clips.push({ type: 'image', mediaIndex: -1, duration: STATIC_SLIDE_DUR, transition: 'none', sfx: 'none', bgEffect: 'none' });
          continue;
        }
        let candidates = hits.slice(0, 3);
        let picked = null;
        let loaded = null;
        let mediaIndex = -1;
        const tryCandidates = async (list) => {
          for (const cand of list) {
            if (loadedByUrl.has(cand.url)) {
              return { picked: cand, loaded: { reused: true }, mediaIndex: loadedByUrl.get(cand.url) };
            }
            const proxyUrl = `/api/agency/admin/pixabay/file?url=${encodeURIComponent(cand.url)}`;
            const attempt = await new Promise(resolve => {
              const loadImg = (src, crossOrigin) => new Promise(res => {
                const el = new Image();
                if (crossOrigin) el.crossOrigin = crossOrigin;
                el.onload = () => res({ el, src });
                el.onerror = () => res(null);
                el.src = src;
              });
              fetch(proxyUrl, { headers: authHeaders() })
                .then(r => (r.ok ? r.blob() : null))
                .then(async blob => {
                  if (blob && blob.size > 0) {
                    const objUrl = URL.createObjectURL(blob);
                    const ok = await loadImg(objUrl, '');
                    if (ok) return resolve(ok);
                    try { URL.revokeObjectURL(objUrl); } catch {}
                  }
                  resolve(await loadImg(cand.url, 'anonymous'));
                })
                .catch(async () => {
                  resolve(await loadImg(cand.url, 'anonymous'));
                });
            });
            if (attempt) return { picked: cand, loaded: attempt, mediaIndex: -1 };
          }
          return null;
        };
        let found = await tryCandidates(candidates);
        if (!found) {
          // Respaldo automático: si Pixabay frenó las descargas (429), pedir fotos a Openverse (sin clave)
          try {
            const ovUrl = `/api/agency/admin/pixabay/search?provider=openverse&kind=photo&orientation=vertical&lang=en&q=${encodeURIComponent(q)}&page=1`;
            const ovRes = await fetch(ovUrl, { headers: authHeaders() });
            const ovData = ovRes.ok ? await ovRes.json() : null;
            const ovHits = (ovData?.items || []).filter(it => it?.url && !usedIds.has(String(it.id)) && !BAD_STOCK_PHOTO_RE.test(String(it.tags || '').toLowerCase())).slice(0, 3);
            if (ovHits.length) found = await tryCandidates(ovHits);
          } catch {}
        }
        if (found) {
          picked = found.picked;
          loaded = found.loaded;
          mediaIndex = found.mediaIndex;
        }
        if (!picked || !loaded) {
          clips.push({ type: 'image', mediaIndex: -1, duration: STATIC_SLIDE_DUR, transition: 'none', sfx: 'none', bgEffect: 'none' });
          continue;
        }
        usedIds.add(String(picked.id));
        if (!loaded.reused) {
          mediaIndex = st.images.length;
          st.images.push({ name: `stock-${picked.source || 'foto'}-${k + 1}.jpg`, url: loaded.src, img: loaded.el, width: loaded.el.naturalWidth || loaded.el.width || 1080, height: loaded.el.naturalHeight || loaded.el.height || 1350, stockSource: picked.source || 'pixabay' });
          loadedByUrl.set(picked.url, mediaIndex);
        }
        clips.push({
          type: 'image',
          mediaIndex,
          duration: STATIC_SLIDE_DUR,
          transition: 'none',
          sfx: 'none',
          bgEffect: 'none'
        });
      }
      const hasAnyRealImg = clips.some(c => c.mediaIndex >= 0);
      // Si no se encontraron fotos limpias, queda con fondo editorial sólido (sin texto viejo ni videos).
      if (hasAnyRealImg && (!Array.isArray(row.clips) || !row.clips.length)) {
        row.clips = clips;
        try { window.ReelStudio?.drawCurrent?.(0); } catch {}
        return clips.filter(c => c.mediaIndex >= 0).length;
      }
    } catch {}
    return 0;
  }

  const stripBrokenGlyphs = s => String(s || '')
    .replace(/([0-9#*])\uFE0F?\u20E3/g, '$1.')
    .replace(/[\u20E3\uFE0F\uFE0E\u200D\u200B\u200C\uFFFD]/g, '')
    .replace(/[\u2010\u2011\u2012]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  function applyEditorialStyleToCarouselRow(rowIndex, slides, bp) {
    const ECS = window.EditorialCarouselStyle;
    const rows = window.ReelStudio?.state?.rows;
    const r = Array.isArray(rows) ? rows[rowIndex] : null;
    if (!r) return null;
    const cid = String(window.ReelStudio?.state?.clientContext?.id || '');
    const theme = ECS && typeof ECS.pickTheme === 'function'
      ? ECS.pickTheme({
          clientId: cid,
          archetype: r.archetype || 'editorial_magazine',
          preferred: r.cfg?.editorialTheme || '',
          seed: `car|${r.id || ''}|${r.hook || ''}`
        })
      : null;
    const list = Array.isArray(slides) && slides.length
      ? slides
      : [{ slide: 1, role: 'Portada', headline: r.hook || '' }];
    let acc = 0;
    const beats = list.map((s, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === list.length - 1;
      const start = acc;
      acc += STATIC_SLIDE_DUR;
      return {
        kind: isFirst ? 'hook' : (isLast ? 'close' : 'screen'),
        stage: isFirst ? 'hook' : (isLast ? 'cta' : 'body'),
        kicker: isFirst ? '' : (isLast ? 'PARA GUARDAR' : String(s.role || `PUNTO ${idx}`).replace(/.*\b(gancho|hook|giro|prueba|costo|agitaci[oó]n|desarrollo|cta|cierre)\b.*/i, `PUNTO ${idx}`).toUpperCase()),
        text: stripBrokenGlyphs(String(s.headline || r.hook || '').replace(/\b(gancho|hook)\b[:\s-]*/gi, '').replace(/\breel\b/gi, 'carrusel')),
        sub: stripBrokenGlyphs(String(s.sub || (isLast ? (bp?.cta || r.cta || '') : '')).replace(/\b(gancho|hook)\b[:\s-]*/gi, '').replace(/\breel\b/gi, 'carrusel')),
        imageQuery: String(s.imageQuery || s.visual || '').trim(),
        start,
        dur: STATIC_SLIDE_DUR,
        transition: 'none'
      };
    });
    r.format = 'carousel';
    r.clips = Array.isArray(r.clips) ? r.clips.filter(c => c && c.type === 'image') : [];
    r.cfg = {
      ...(r.cfg || {}),
      isCarousel: true,
      staticCarousel: true,
      director: true,
      directorStyle: 'editorial',
      editorialMode: true,
      editorialBreathe: false,
      editorialTransition: 'none',
      sceneTransition: 'none',
      clipTransition: 'none',
      clipSfx: 'none',
      textSfx: 'none',
      bgEffect: 'none',
      colorGrade: 'none',
      dynamicFx: [],
      stickers: [],
      interleaveTemplate: false,
      beatsOn: false,
      beats: [],
      ...(theme ? { editorialTheme: theme.id, accent: theme.accent } : {})
    };
    r.directorPlan = {
      style: 'editorial',
      isCarousel: true,
      staticCarousel: true,
      editorialMode: true,
      allowSilent: true,
      editable: true,
      hookSource: r.hook || '',
      keyword: '',
      beats,
      total: Math.max(STATIC_SLIDE_DUR, acc)
    };
    try { ECS?.attachToPlan?.(r, theme ? { preferredTheme: theme.id } : {}); } catch {}
    if (Array.isArray(r.directorPlan?.editorialSlides)) {
      r.directorPlan.editorialSlides.forEach(sl => { sl.transition = 'none'; });
    }
    try { ECS?.rebuildAndRedraw?.(r, rowIndex); } catch {}
    try { window.ReelStudio?.refreshAll?.(); } catch {}
    try { window.ReelStudio?.drawCurrent?.(0); } catch {}
    return theme;
  }

  let producing = false;

  async function produceRowWithDirector(rowIndex, stEl) {
    if (rowIndex < 0) return { ok: false, reason: 'No se encontró el reel.' };
    if (producing || window.ReelStudio?.state?._batchRunning || window.ReelStudio?.state?.exporting) {
      const msg = 'Ya hay una producción en marcha: esperá a que termine.';
      if (stEl) stEl.textContent = `⏳ ${msg}`;
      return { ok: false, busy: true, reason: msg };
    }
    producing = true;
    enableDirectorMode();
    const updateStatus = msg => { if (stEl && msg) stEl.textContent = msg; };
    const st = document.getElementById('factoryStatus');
    const sayBoth = msg => {
      updateStatus(msg);
      if (st && msg) st.textContent = msg;
    };

    try {
      try {
        window.DirectorTeamLog?.push?.('Director', 'Dirección', `Armando reel #${rowIndex + 1} completo con todo el equipo IA…`, 'info');
      } catch {}

      sayBoth(`🎬 Director y equipo IA armando el reel #${rowIndex + 1}…`);

      if (window.__reelsFactory?.produceOneReel) {
        const res = await window.__reelsFactory.produceOneReel(rowIndex, {
          useVoice: true,
          onProgress: (_frac, msg) => {
            if (msg) sayBoth(`🎬 Director · ${msg}`);
          }
        }).catch(err => ({ ok: false, reason: err?.message || String(err) }));

        if (res?.ok) {
          sayBoth(`✅ Reel #${rowIndex + 1} armado por el Director y el equipo IA.`);
          try { window.DirectorTeamLog?.push?.('Director', 'Dirección', `Reel #${rowIndex + 1} listo con guion, escenas, voz y revisión de calidad.`, 'ok'); } catch {}
        } else {
          sayBoth(`⚠️ El Director no pudo completar el reel: ${res?.reason || 'revisá el tablero'}`);
        }
        return res;
      }

      if (window.ReelDirector?.prepare) {
        const res = await window.ReelDirector.prepare(rowIndex, {
          log: msg => { if (msg) sayBoth(`🎬 Director · ${msg}`); }
        }).catch(err => ({ ok: false, reason: err?.message || String(err) }));
        if (res?.ok) sayBoth(`✅ Reel #${rowIndex + 1} armado por el Director.`);
        else sayBoth(`⚠️ El Director no pudo completar el reel: ${res?.reason || 'revisá el tablero'}`);
        return res;
      }

      return { ok: false, reason: 'El Director no está listo todavía.' };
    } finally {
      producing = false;
    }
  }

  function applyBlueprintToFactory(bp) {
    if (!bp) return { added: 0, rowIndex: -1, theme: null };
    const isCar = bp.format === 'carrusel';
    const kindBtn = document.querySelector(`#outKindGroup [data-kind="${isCar ? 'carousel' : 'reel'}"]`);
    if (kindBtn) kindBtn.click();
    if (!isCar) enableDirectorMode();

    const beats = Array.isArray(bp.beats) ? bp.beats : [];
    const slides = Array.isArray(bp.slides) ? bp.slides : [];
    const hookText = String(bp.hook || bp.title || (beats[0]?.text) || '').trim();
    const restBeats = beats.slice(1).map(b => b.text).filter(Boolean);
    const revealText = restBeats.join(' · ') || String(bp.cta || '').trim();
    const description = [bp.script || '', bp.cta || ''].filter(Boolean).join('\n\n').slice(0, 900);

    let added = 0;
    let rowIndex = -1;
    let theme = null;
    if (window.ReelsFactory?.appendRows) {
      if (isCar) {
        const slideList = slides.length >= 2
          ? slides
          : [{ slide: 1, role: 'Portada', headline: hookText || bp.title || 'Carrusel Editorial' }];
        added = window.ReelsFactory.appendRows([{
          badge: `CARRUSEL · ${slideList.length} LÁMINAS`,
          hook: String(bp.hook || bp.title || slideList[0]?.headline || 'Carrusel Editorial').trim(),
          reveal: String(bp.cta || '').trim(),
          description,
          caption: String(bp.caption || description || '').trim(),
          cta: String(bp.cta || ''),
          format: 'carousel',
          avatarMode: false,
          clips: [],
          cfg: {
            isCarousel: true,
            staticCarousel: true,
            director: true,
            directorStyle: 'editorial',
            editorialMode: true,
            editorialBreathe: false,
            editorialTransition: 'none',
            sceneTransition: 'none',
            clipTransition: 'none',
            clipSfx: 'none',
            textSfx: 'none',
            bgEffect: 'none',
            colorGrade: 'none',
            dynamicFx: [],
            stickers: [],
            interleaveTemplate: false
          }
        }]) || 0;
        if (added > 0) {
          rowIndex = Math.max(0, (window.ReelStudio?.state?.rows?.length || 1) - 1);
          if (window.KSLayer?.setFormat) {
            try { window.KSLayer.setFormat('feed', { silent: true }); } catch {}
          }
          theme = applyEditorialStyleToCarouselRow(rowIndex, slideList, bp);
          const createdRow = window.ReelStudio?.state?.rows?.[rowIndex];
          if (createdRow) {
            attachStaticImagesToCarouselRow(createdRow, slideList.length, bp.niche || niche || '').catch(() => {});
          }
        }
      } else if (hookText) {
        const problemBeat = beats.find(b => /problema|dolor|costo/i.test(b.role || ''))?.text || restBeats[0] || '';
        const devBeat = beats.find(b => /desarrollo|giro|valor/i.test(b.role || ''))?.text || restBeats[1] || '';
        const conclusionBeat = beats.find(b => /conclus|soluci|prueba|entrega/i.test(b.role || ''))?.text || restBeats[restBeats.length - 1] || '';
        const assistantBlocks = restBeats.length >= 2
          ? beats.slice(1).filter(b => b?.text && !/cierre|cta/i.test(b.role || '')).map(b => ({ title: b.text.split(/\s+/).slice(0, 7).join(' '), voice: b.text }))
          : [];
        added = window.ReelsFactory.appendRows([{
          badge: 'EDITORIAL',
          hook: hookText,
          problem: problemBeat,
          development: devBeat,
          solution: conclusionBeat,
          reveal: conclusionBeat || revealText,
          ...(assistantBlocks.length >= 2 ? { assistantBlocks } : {}),
          description,
          cta: String(bp.cta || ''),
          beats: beats.map(b => b.text).filter(Boolean),
          __dirTried: true,
          cfg: { director: true, directorStyle: 'editorial', editorialMode: true }
        }]) || 0;
        if (added > 0) {
          rowIndex = Math.max(0, (window.ReelStudio?.state?.rows?.length || 1) - 1);
        }
      }
    }
    return { added, rowIndex, theme };
  }

  function showBlueprint(bp, outEl, { added = 0 } = {}) {
    if (!outEl || !bp) return;
    const isCar = bp.format === 'carrusel';
    const body = isCar
      ? (bp.slides || []).map(s => `<li><strong>Lámina ${s.slide} (${esc(s.role)}):</strong> ${esc(s.headline)}</li>`).join('')
      : (bp.beats || []).map(b => `<li><strong>${esc(b.role)}:</strong> ${esc(b.text)}${b.visual ? ` <span style="color:#64748b">[${esc(b.visual)}]</span>` : ''}</li>`).join('');
    outEl.hidden = false;
    outEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <strong style="color:#0f172a;font-size:12px">${isCar ? '🖼️ Carrusel' : '🎬 Reel'} ${added ? 'cargado ✓' : 'listo'}: ${esc(bp.hook || bp.title)}</strong>
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          <button type="button" id="ksReqDetailBtn" style="padding:3px 8px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-size:11px;font-weight:600;cursor:pointer">Ver detalle ▾</button>
          <button type="button" id="ksReqCopyBtn" style="padding:3px 8px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-size:11px;font-weight:600;cursor:pointer">📋 Copiar</button>
          <button type="button" id="ksReqHideBtn" style="padding:3px 8px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#475569;font-size:11px;cursor:pointer">Ocultar</button>
        </div>
      </div>
      <div id="ksReqDetailBody" hidden style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0">
        <ul style="margin:0;padding-left:18px;font-size:11.5px;line-height:1.45;color:#1e293b">${body}</ul>
        ${bp.visualPlan ? `<div style="margin-top:5px;font-size:11px;color:#1d4ed8"><strong>Armado visual:</strong> ${esc(bp.visualPlan)}</div>` : ''}
        ${bp.cta ? `<div style="margin-top:3px;font-size:11px;color:#15803d"><strong>Cierre:</strong> ${esc(bp.cta)}</div>` : ''}
      </div>
    `;
    const detBtn = outEl.querySelector('#ksReqDetailBtn');
    const detBody = outEl.querySelector('#ksReqDetailBody');
    detBtn?.addEventListener('click', () => {
      const open = detBody.hidden;
      detBody.hidden = !open;
      detBtn.textContent = open ? 'Ocultar detalle ▴' : 'Ver detalle ▾';
    });
    outEl.querySelector('#ksReqCopyBtn')?.addEventListener('click', async () => {
      const txt = isCar
        ? (bp.slides || []).map(s => `Slide ${s.slide}: ${s.headline}`).join('\n') + (bp.cta ? `\n\nCierre: ${bp.cta}` : '')
        : `${bp.hook}\n\n${bp.script}${bp.cta ? `\n\n${bp.cta}` : ''}`;
      try { await navigator.clipboard.writeText(txt); } catch {}
    });
    outEl.querySelector('#ksReqHideBtn')?.addEventListener('click', () => { outEl.hidden = true; });
  }

  let setRequestBarOpen = () => {};

  function mountRequestBar() {
    if (document.getElementById('ksFabricaRequestBar')) return;
    const wsTabs = document.querySelector('.ws-tabs') || document.getElementById('scriptsCard');
    const box = document.createElement('div');
    box.id = 'ksFabricaRequestBar';
    box.style.cssText = 'display:block;width:100%;margin:4px 0 6px;padding:6px 10px;box-sizing:border-box;border-radius:12px;background:#fff;border:1px solid rgba(15,23,42,0.08);box-shadow:0 2px 8px rgba(15,23,42,0.03);color:#0f172a;font-family:system-ui,-apple-system,sans-serif;';
    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <button id="ksReqToggleBtn" type="button" aria-expanded="false" style="display:flex;align-items:center;gap:6px;padding:3px 6px;border:none;background:transparent;color:#0f172a;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap">
          <span>✨ Pedir al equipo IA</span>
          <span id="ksReqToggleArrow" style="font-size:10px;color:#64748b">▾</span>
        </button>
        <div id="ksReqStatus" style="font-size:11px;color:#475569;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;text-align:right"></div>
      </div>
      <div id="ksReqBody" hidden style="margin-top:7px;padding-top:7px;border-top:1px solid #f1f5f9">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
          <input id="ksReqInput" type="text" placeholder="Ej: Quiero un reel sobre la salud mental en la actualidad…" style="flex:1;min-width:180px;padding:6px 10px;border-radius:9px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px" />
          <button id="ksReqReelBtn" type="button" style="padding:6px 11px;border-radius:999px;border:none;background:#e11d48;color:#fff;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap">🎬 Armar Reel</button>
          <button id="ksReqCarBtn" type="button" style="padding:6px 11px;border-radius:999px;border:none;background:#2563eb;color:#fff;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap">🖼️ Armar Carrusel</button>
        </div>
        <div id="ksReqOutput" hidden style="margin-top:7px;padding:8px 10px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0"></div>
      </div>
    `;
    if (wsTabs && wsTabs.parentNode) {
      wsTabs.parentNode.insertBefore(box, wsTabs);
    } else {
      document.body.prepend(box);
    }

    const body = box.querySelector('#ksReqBody');
    const toggleBtn = box.querySelector('#ksReqToggleBtn');
    const arrow = box.querySelector('#ksReqToggleArrow');
    const inp = box.querySelector('#ksReqInput');
    const st = box.querySelector('#ksReqStatus');
    const outEl = box.querySelector('#ksReqOutput');

    setRequestBarOpen = (open, { focus = false, placeholder = '' } = {}) => {
      body.hidden = !open;
      toggleBtn.setAttribute('aria-expanded', String(open));
      if (arrow) arrow.textContent = open ? '▴' : '▾';
      if (placeholder && inp) inp.placeholder = placeholder;
      if (open && focus && inp) setTimeout(() => inp.focus(), 60);
    };

    toggleBtn.onclick = () => setRequestBarOpen(body.hidden, { focus: body.hidden });
    inp.addEventListener('keydown', e => {
      if (e.key === 'Escape') setRequestBarOpen(false);
    });

    const runPrompt = async format => {
      if (producing) {
        st.textContent = '⏳ Ya hay una producción en marcha: esperá a que termine.';
        return;
      }
      const prompt = String(inp.value || '').trim();
      if (prompt.length < 5) {
        setRequestBarOpen(true, { focus: true });
        st.textContent = 'Escribí primero qué tema querés armar.';
        return;
      }
      const reelBtn = box.querySelector('#ksReqReelBtn');
      const carBtn = box.querySelector('#ksReqCarBtn');
      if (reelBtn) reelBtn.disabled = true;
      if (carBtn) carBtn.disabled = true;
      st.textContent = format === 'carrusel' ? 'Armando carrusel…' : 'Armando guion para el Director…';
      try {
        const res = await apiReq('/api/agency/admin/idea-bank/from-prompt', {
          method: 'POST',
          body: JSON.stringify({ prompt, format, clientId, niche })
        });
        await waitForFactoryAndDirector(8000);
        const { added, rowIndex, theme } = applyBlueprintToFactory(res.blueprint);
        showBlueprint(res.blueprint, outEl, { added });
        inp.value = '';
        if (format === 'reel') {
          setRequestBarOpen(false);
          if (rowIndex >= 0) {
            await produceRowWithDirector(rowIndex, st);
          } else {
            st.textContent = '⚠️ No se pudo agregar el reel a la lista.';
          }
        } else {
          setRequestBarOpen(false);
          st.textContent = added > 0
            ? `✅ Carrusel Editorial creado${theme?.name ? ` (${theme.name})` : ''} · ${res.model || 'equipo IA'}.`
            : '⚠️ No se pudo agregar el carrusel a la lista.';
        }
      } catch (err) {
        st.textContent = `No se pudo armar: ${err.message}`;
      } finally {
        if (reelBtn) reelBtn.disabled = false;
        if (carBtn) carBtn.disabled = false;
      }
    };
    box.querySelector('#ksReqReelBtn').onclick = () => runPrompt('reel');
    box.querySelector('#ksReqCarBtn').onclick = () => runPrompt('carrusel');

    if (initialIdeaId) {
      st.textContent = initialFormat === 'carrusel'
        ? 'Cargando carrusel desde Ideas y guiones…'
        : 'Cargando idea y llamando al Director con el equipo IA…';
      apiReq(`/api/agency/admin/idea-bank/${encodeURIComponent(initialIdeaId)}/produce`, {
        method: 'POST', body: JSON.stringify({ target: initialFormat })
      }).then(async res => {
        await waitForFactoryAndDirector(12000);
        const { added, rowIndex, theme } = applyBlueprintToFactory(res.blueprint);
        showBlueprint(res.blueprint, outEl, { added });
        if (initialFormat !== 'carrusel') {
          if (rowIndex >= 0) {
            await produceRowWithDirector(rowIndex, st);
          } else {
            st.textContent = '⚠️ No se pudo agregar el reel a la lista.';
          }
        } else {
          st.textContent = added > 0
            ? `✅ Carrusel Editorial cargado${theme?.name ? ` (${theme.name})` : ''}.`
            : '⚠️ No se pudo agregar el carrusel.';
        }
      }).catch(err => {
        st.textContent = `No se pudo cargar la idea: ${err.message}`;
      });
    }
  }

  function buildAutoCarouselFallback(topicLabel, curRow) {
    const baseHook = String(curRow?.hook || '').trim();
    const isPlaceholder = !baseHook || /escribe aqu[ií]|^ola$/i.test(baseHook);
    const title = isPlaceholder ? `Claves reales sobre ${topicLabel}` : baseHook;
    const rawBody = String(curRow?.development || curRow?.reveal || curRow?.description || '').trim();
    const chunks = rawBody
      ? rawBody.split(/(?<=[.!?])\s+|\n+|·/).map(s => s.trim()).filter(s => s.length > 8).slice(0, 3)
      : [];
    const slides = [
      { slide: 1, role: 'Portada', headline: title, sub: `Lo clave que conviene entender hoy sobre ${topicLabel}.` },
      { slide: 2, role: 'Problema', headline: chunks[0] || `El error más común en ${topicLabel} que frena tus resultados.`, sub: 'Muchas veces no es falta de esfuerzo, sino falta de criterio claro.' },
      { slide: 3, role: 'Solución', headline: chunks[1] || 'Definí una regla simple y respetala antes de decidir.', sub: 'Eso baja el ruido y te ayuda a sostener consistencia.' },
      { slide: 4, role: 'Paso clave', headline: chunks[2] || 'Revisá qué funcionó y qué no antes de cambiar de plan.', sub: 'Ajustar con hechos reales rinde más que improvisar.' },
      { slide: 5, role: 'Resumen', headline: 'Guardalo para volver a revisarlo cuando lo necesites.', sub: '¿Cuál de estos puntos te cuesta más aplicar hoy?' }
    ];
    return {
      format: 'carrusel',
      title,
      hook: title,
      slides,
      cta: String(curRow?.cta || 'Guardá este carrusel y compartilo con quien lo necesite.').trim()
    };
  }

  async function buildCarouselAutomatically() {
    const st = document.getElementById('ksReqStatus');
    const facSt = document.getElementById('factoryStatus');
    const carBtn = document.querySelector('#factoryBoard [data-fb-carousel]');
    const sayBoth = msg => {
      if (st && msg) st.textContent = msg;
      if (facSt && msg) facSt.textContent = msg;
    };
    if (producing || window.ReelStudio?.state?._batchRunning || window.ReelStudio?.state?.exporting) {
      sayBoth('⏳ Ya hay una producción en marcha: esperá a que termine.');
      return;
    }
    producing = true;
    if (carBtn) carBtn.disabled = true;
    try {
      await waitForFactoryAndDirector(8000);
      const studioState = window.ReelStudio?.state || {};
      const client = studioState.clientContext || {};
      const topicId = window.__reelsFactory?.clientTopicId?.() || niche || client.topic || client.niche || '';
      const topicLabel = window.ReelsIdeaLibrary?.themes?.find(x => x.id === topicId)?.label
        || client.niche
        || topicId
        || 'este rubro';
      const curRow = studioState.rows?.[studioState.current ?? 0] || null;
      const curHook = String(curRow?.hook || '').trim();
      const hasRealHook = curHook.length >= 10 && !/escribe aqu[ií]|^ola$/i.test(curHook);
      const autoPrompt = hasRealHook
        ? `Armá un carrusel editorial de 5 láminas basado en este tema para ${topicLabel}: ${curHook}`
        : `Armá un carrusel editorial de 5 láminas práctico y de alto valor para un perfil de ${topicLabel}${client.name ? ` (${client.name})` : ''}.`;

      sayBoth('🖼️ Armando carrusel Editorial automático con el equipo IA…');
      try {
        window.DirectorTeamLog?.push?.('Director', 'Dirección', `Armando carrusel Editorial automático sobre ${topicLabel}…`, 'info');
      } catch {}

      let bp = null;
      let modelLabel = 'equipo IA';
      try {
        const res = await apiReq('/api/agency/admin/idea-bank/from-prompt', {
          method: 'POST',
          body: JSON.stringify({ prompt: autoPrompt, format: 'carrusel', clientId: clientId || client.id || '', niche: topicLabel })
        });
        bp = res?.blueprint || null;
        if (res?.model) modelLabel = res.model;
      } catch {}

      if (!bp || !Array.isArray(bp.slides) || bp.slides.length < 2) {
        bp = buildAutoCarouselFallback(topicLabel, curRow);
        modelLabel = 'Director Editorial';
      }

      const { added, theme } = applyBlueprintToFactory(bp);
      const outEl = document.getElementById('ksReqOutput');
      if (outEl) showBlueprint(bp, outEl, { added });
      if (added > 0) {
        const slideCount = Array.isArray(bp?.slides) ? bp.slides.length : 0;
        sayBoth(`✅ Carrusel Editorial listo (${slideCount ? `${slideCount} láminas` : '1 carrusel'}${theme?.name ? ` · ${theme.name}` : ''}) · ${modelLabel}.`);
        try {
          window.DirectorTeamLog?.push?.('Director', 'Dirección', `Carrusel Editorial listo${slideCount ? ` con ${slideCount} láminas` : ''}.`, 'ok');
        } catch {}
      } else {
        sayBoth('⚠️ No se pudo agregar el carrusel a la lista.');
      }
    } finally {
      producing = false;
      if (carBtn) carBtn.disabled = false;
    }
  }

  window.__ksOpenCarouselPrompt = () => {
    buildCarouselAutomatically();
  };

  function cleanupDuplicateCarouselBtns() {
    document.querySelectorAll('[id^="directorBuildCarouselBtn_"], #ksSendToScheduleBtn').forEach(el => el.remove());
  }

  function init() {
    mountRequestBar();
    cleanupDuplicateCarouselBtns();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
