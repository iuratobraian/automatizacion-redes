// ✨ Barra de pedidos rápidos al equipo IA + "Armar Carrusel" + "Enviar para programar" en la Fábrica de Reels
// Ubicada limpiamente DENTRO de la columna derecha (justo arriba de las pestañas 1-4) y crea el reel real con ReelsFactory.appendRows().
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

  function applyBlueprintToFactory(bp) {
    if (!bp) return 0;
    const isCar = bp.format === 'carrusel';
    const kindBtn = document.querySelector(`#outKindGroup [data-kind="${isCar ? 'carousel' : 'reel'}"]`);
    if (kindBtn) kindBtn.click();

    const beats = Array.isArray(bp.beats) ? bp.beats : [];
    const slides = Array.isArray(bp.slides) ? bp.slides : [];
    const hookText = String(bp.hook || bp.title || (beats[0]?.text) || '').trim();
    const restBeats = beats.slice(1).map(b => b.text).filter(Boolean);
    const revealText = restBeats.join(' · ') || String(bp.cta || '').trim();
    const description = [bp.script || '', bp.cta || ''].filter(Boolean).join('\n\n').slice(0, 900);

    let added = 0;
    if (window.ReelsFactory?.appendRows) {
      if (isCar && slides.length >= 2) {
        const rows = slides.map((s, idx) => ({
          badge: `LÁMINA ${idx + 1}`,
          hook: String(s.headline || '').trim() || hookText,
          reveal: idx === slides.length - 1 ? String(bp.cta || '') : '',
          description,
          cta: String(bp.cta || ''),
          format: 'carousel',
          cfg: { isCarousel: true }
        }));
        added = window.ReelsFactory.appendRows(rows) || 0;
      } else if (hookText) {
        added = window.ReelsFactory.appendRows([{
          badge: isCar ? 'CARRUSEL' : 'IA',
          hook: hookText,
          reveal: revealText,
          description,
          cta: String(bp.cta || ''),
          beats: beats.map(b => b.text).filter(Boolean),
          cfg: isCar ? { isCarousel: true } : {}
        }]) || 0;
      }
      if (added > 0 && isCar && window.KSLayer?.setFormat) {
        try { window.KSLayer.setFormat('feed', { silent: true }); } catch {}
      }
    }
    return added;
  }

  function showBlueprint(bp, outEl) {
    if (!outEl || !bp) return;
    const added = applyBlueprintToFactory(bp);
    const isCar = bp.format === 'carrusel';
    const body = isCar
      ? (bp.slides || []).map(s => `<li><strong>Lámina ${s.slide} (${esc(s.role)}):</strong> ${esc(s.headline)}</li>`).join('')
      : (bp.beats || []).map(b => `<li><strong>${esc(b.role)}:</strong> ${esc(b.text)}${b.visual ? ` <span style="color:#64748b">[${esc(b.visual)}]</span>` : ''}</li>`).join('');
    outEl.hidden = false;
    outEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
        <strong style="color:#0f172a;font-size:12.5px">${isCar ? '🖼️ Carrusel' : '🎬 Reel'} ${added ? 'creado en la Fábrica ✓' : 'listo'}: ${esc(bp.hook || bp.title)}</strong>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" id="ksReqCopyBtn" style="padding:4px 9px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-size:11px;font-weight:600;cursor:pointer">📋 Copiar</button>
          <button type="button" id="ksReqHideBtn" style="padding:4px 9px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#475569;font-size:11px;cursor:pointer">Ocultar</button>
        </div>
      </div>
      <ul style="margin:0;padding-left:18px;font-size:11.5px;line-height:1.45;color:#1e293b">${body}</ul>
      ${bp.visualPlan ? `<div style="margin-top:5px;font-size:11px;color:#1d4ed8"><strong>Armado visual:</strong> ${esc(bp.visualPlan)}</div>` : ''}
      ${bp.cta ? `<div style="margin-top:3px;font-size:11px;color:#15803d"><strong>Cierre:</strong> ${esc(bp.cta)}</div>` : ''}
    `;
    outEl.querySelector('#ksReqCopyBtn')?.addEventListener('click', async () => {
      const txt = isCar
        ? (bp.slides || []).map(s => `Slide ${s.slide}: ${s.headline}`).join('\n') + (bp.cta ? `\n\nCierre: ${bp.cta}` : '')
        : `${bp.hook}\n\n${bp.script}${bp.cta ? `\n\n${bp.cta}` : ''}`;
      try { await navigator.clipboard.writeText(txt); } catch {}
    });
    outEl.querySelector('#ksReqHideBtn')?.addEventListener('click', () => { outEl.hidden = true; });
  }

  function mountRequestBar() {
    if (document.getElementById('ksFabricaRequestBar')) return;
    // Ubicar DENTRO de la columna derecha, justo arriba de las pestañas (1 Clips y Audio | 2 Guiones | ...)
    const wsTabs = document.querySelector('.ws-tabs') || document.getElementById('scriptsCard');
    const box = document.createElement('div');
    box.id = 'ksFabricaRequestBar';
    box.style.cssText = 'display:block;width:100%;margin:6px 0 8px;padding:9px 12px;box-sizing:border-box;border-radius:14px;background:#fff;border:1px solid rgba(15,23,42,0.09);box-shadow:0 3px 12px rgba(15,23,42,0.04);color:#0f172a;font-family:system-ui,-apple-system,sans-serif;';
    box.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:7px">
        <strong style="font-size:12px;color:#0f172a;white-space:nowrap">✨ Pedir al equipo IA:</strong>
        <input id="ksReqInput" type="text" placeholder="Ej: Quiero un reel sobre la salud mental en la actualidad…" style="flex:1;min-width:200px;padding:6px 10px;border-radius:9px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px" />
        <button id="ksReqReelBtn" type="button" style="padding:6px 12px;border-radius:999px;border:none;background:#e11d48;color:#fff;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap">🎬 Armar Reel</button>
        <button id="ksReqCarBtn" type="button" style="padding:6px 12px;border-radius:999px;border:none;background:#2563eb;color:#fff;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap">🖼️ Armar Carrusel</button>
      </div>
      <div id="ksReqStatus" style="font-size:11px;color:#475569;margin-top:4px"></div>
      <div id="ksReqOutput" hidden style="margin-top:7px;padding:9px 11px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0"></div>
    `;
    if (wsTabs && wsTabs.parentNode) {
      wsTabs.parentNode.insertBefore(box, wsTabs);
    } else {
      document.body.prepend(box);
    }

    const runPrompt = async format => {
      const inp = box.querySelector('#ksReqInput');
      const st = box.querySelector('#ksReqStatus');
      const outEl = box.querySelector('#ksReqOutput');
      const prompt = String(inp.value || '').trim();
      if (prompt.length < 5) { st.textContent = 'Escribí primero qué tema querés armar.'; return; }
      st.textContent = format === 'carrusel' ? 'Armando y creando carrusel en la Fábrica…' : 'Armando y creando reel en la Fábrica…';
      try {
        const res = await apiReq('/api/agency/admin/idea-bank/from-prompt', {
          method: 'POST',
          body: JSON.stringify({ prompt, format, clientId, niche })
        });
        st.textContent = `Creado en la Fábrica y guardado en tu banco (${res.model || 'equipo IA'}).`;
        showBlueprint(res.blueprint, outEl);
      } catch (err) {
        st.textContent = `No se pudo armar: ${err.message}`;
      }
    };
    box.querySelector('#ksReqReelBtn').onclick = () => runPrompt('reel');
    box.querySelector('#ksReqCarBtn').onclick = () => runPrompt('carrusel');

    if (initialIdeaId) {
      apiReq(`/api/agency/admin/idea-bank/${encodeURIComponent(initialIdeaId)}/produce`, {
        method: 'POST', body: JSON.stringify({ target: initialFormat })
      }).then(res => {
        box.querySelector('#ksReqStatus').textContent = `Cargado desde tu banco (${initialFormat}).`;
        showBlueprint(res.blueprint, box.querySelector('#ksReqOutput'));
      }).catch(() => {});
    }
  }

  function mountDirectorCarouselBtn() {
    const dirBtns = Array.from(document.querySelectorAll('button')).filter(b =>
      /Armar reels con el Director/i.test(b.textContent || '')
    );
    dirBtns.forEach((btn, idx) => {
      const id = `directorBuildCarouselBtn_${idx}`;
      if (btn.parentNode?.querySelector(`#${id}`)) return;
      const carBtn = document.createElement('button');
      carBtn.id = id;
      carBtn.type = 'button';
      carBtn.textContent = '🖼️ Armar carrusel';
      carBtn.title = 'Armar un carrusel completo por láminas con el equipo IA';
      carBtn.style.cssText = 'margin-left:6px;padding:7px 12px;border-radius:999px;border:none;background:#2563eb;color:#fff;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;';
      carBtn.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        document.getElementById('ksFabricaRequestBar')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const inp = document.getElementById('ksReqInput');
        if (inp) { inp.placeholder = 'Ej: Quiero un carrusel de 5 láminas sobre errores de trading…'; inp.focus(); }
      };
      btn.parentNode?.insertBefore(carBtn, btn.nextSibling);
    });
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
    mountDirectorCarouselBtn();
    mountScheduleBtn();
  }
  setInterval(mountDirectorCarouselBtn, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
