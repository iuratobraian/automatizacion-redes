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

  function applyEditorialStyleToCarouselRows(startIdx, count) {
    const ECS = window.EditorialCarouselStyle;
    const rows = window.ReelStudio?.state?.rows;
    if (!ECS || typeof ECS.pickTheme !== 'function' || !Array.isArray(rows) || count <= 0) return null;
    const clientId = String(window.ReelStudio?.state?.clientContext?.id || '');
    const firstRow = rows[startIdx] || {};
    const theme = ECS.pickTheme({
      clientId,
      archetype: firstRow.archetype || 'editorial_magazine',
      preferred: firstRow.cfg?.editorialTheme || '',
      seed: `car|${firstRow.id || ''}|${firstRow.hook || ''}`
    });
    if (!theme) return null;
    for (let k = 0; k < count; k++) {
      const idx = startIdx + k;
      const r = rows[idx];
      if (!r) continue;
      r.cfg = {
        ...(r.cfg || {}),
        isCarousel: true,
        director: true,
        directorStyle: 'editorial',
        editorialMode: true,
        editorialTheme: theme.id,
        accent: theme.accent
      };
      const rawBeats = typeof ECS.buildEditorialPlanBeats === 'function'
        ? ECS.buildEditorialPlanBeats(r, {})
        : [];
      const beats = Array.isArray(rawBeats) && rawBeats.length
        ? rawBeats
        : [{ kind: 'screen', stage: k === 0 ? 'hook' : 'body', text: r.hook || '', sub: r.reveal || '', start: 0, dur: 4 }];
      r.directorPlan = {
        style: 'editorial',
        editorialMode: true,
        allowSilent: true,
        editable: true,
        hookSource: r.hook || '',
        keyword: '',
        beats,
        total: Math.max(4, beats.reduce((acc, b) => acc + (Number(b?.dur) || 0), 0))
      };
      try { ECS.attachToPlan?.(r, { preferredTheme: theme.id }); } catch {}
    }
    const lastIdx = Math.max(0, startIdx + count - 1);
    try { ECS.rebuildAndRedraw?.(rows[lastIdx], lastIdx); } catch {}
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
    enableDirectorMode();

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
      const beforeLen = window.ReelStudio?.state?.rows?.length || 0;
      if (isCar && slides.length >= 2) {
        const rows = slides.map((s, idx) => ({
          badge: `LÁMINA ${idx + 1}`,
          hook: String(s.headline || '').trim() || hookText,
          reveal: idx === slides.length - 1 ? String(bp.cta || '') : '',
          description,
          cta: idx === slides.length - 1 ? String(bp.cta || '') : '',
          format: 'carousel',
          cfg: { isCarousel: true, director: true, directorStyle: 'editorial', editorialMode: true }
        }));
        added = window.ReelsFactory.appendRows(rows) || 0;
      } else if (hookText) {
        added = window.ReelsFactory.appendRows([{
          badge: isCar ? 'CARRUSEL' : 'EDITORIAL',
          hook: hookText,
          reveal: revealText,
          description,
          cta: String(bp.cta || ''),
          beats: beats.map(b => b.text).filter(Boolean),
          cfg: isCar
            ? { isCarousel: true, director: true, directorStyle: 'editorial', editorialMode: true }
            : { director: true, directorStyle: 'editorial', editorialMode: true }
        }]) || 0;
      }
      if (added > 0) {
        rowIndex = Math.max(0, (window.ReelStudio?.state?.rows?.length || 1) - 1);
        if (isCar) {
          if (window.KSLayer?.setFormat) {
            try { window.KSLayer.setFormat('feed', { silent: true }); } catch {}
          }
          theme = applyEditorialStyleToCarouselRows(beforeLen, added);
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
      { slide: 1, role: 'Portada', headline: title },
      { slide: 2, role: 'Idea 1', headline: chunks[0] || `El error más común en ${topicLabel} que frena tus resultados.` },
      { slide: 3, role: 'Idea 2', headline: chunks[1] || 'Simplificá tu proceso: menos ruido y más foco en lo que funciona.' },
      { slide: 4, role: 'Idea 3', headline: chunks[2] || 'Medí cada cambio con datos reales antes de volver a ajustar.' },
      { slide: 5, role: 'Cierre', headline: 'Guardalo para aplicarlo hoy mismo.' }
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
        sayBoth(`✅ Carrusel Editorial listo (${added} láminas${theme?.name ? ` · ${theme.name}` : ''}) · ${modelLabel}.`);
        try {
          window.DirectorTeamLog?.push?.('Director', 'Dirección', `Carrusel Editorial listo con ${added} láminas.`, 'ok');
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
    document.querySelectorAll('[id^="directorBuildCarouselBtn_"]').forEach(el => el.remove());
  }

  function mountScheduleBtn() {
    const exportBtn = document.getElementById('export');
    if (!exportBtn || document.getElementById('ksSendToScheduleBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'ksSendToScheduleBtn';
    btn.type = 'button';
    btn.className = 'secondary-btn fx-ic icon-tip';
    btn.textContent = '📤 Enviar para programar';
    btn.title = 'Envía este reel o carrusel directo a la cola del perfil sin descargarlo a tu compu';
    btn.onclick = () => {
      const kindOn = document.querySelector('#outKindGroup .on')?.dataset?.kind || 'reel';
      const sendClient = document.getElementById('sendClientImagesBtn');
      const st = document.getElementById('status');
      if (kindOn === 'carousel' || kindOn === 'feed' || kindOn === 'story') {
        if (sendClient) { sendClient.click(); return; }
      }
      if (typeof window.sendCurrentReelToSchedule === 'function') {
        window.sendCurrentReelToSchedule();
      } else if (sendClient && !sendClient.disabled) {
        sendClient.click();
      } else if (st) {
        st.textContent = 'Listo: elegí el perfil y usá "Enviar al cliente" para dejarlo programado sin descargarlo.';
      }
    };
    exportBtn.parentNode?.insertBefore(btn, exportBtn.nextSibling);
  }

  function init() {
    mountRequestBar();
    cleanupDuplicateCarouselBtns();
    mountScheduleBtn();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
