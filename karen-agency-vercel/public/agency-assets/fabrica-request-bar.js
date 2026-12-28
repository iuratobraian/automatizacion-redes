// ✨ Barra de pedidos rápidos al equipo IA + "Armar Carrusel" + "Enviar para programar" en la Fábrica de Reels
// Estilo claro integrado, FUERA de la grilla principal para no romper el diseño de columnas.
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
    if (!bp) return;
    const isCar = bp.format === 'carrusel';
    // 1. Cambiar el selector "Qué generar" automáticamente
    const kindTarget = isCar ? 'carousel' : 'reel';
    const kindBtn = document.querySelector(`#outKindGroup [data-kind="${kindTarget}"]`);
    if (kindBtn) kindBtn.click();
    // 2. Cargar el texto en el campo de guiones de la Fábrica si está disponible
    const scriptText = isCar
      ? (bp.slides || []).map(s => `${s.headline}`).join('\n')
      : (bp.beats || []).map(b => b.text).join('\n');
    const pasteBox = document.getElementById('scriptInput') || document.getElementById('bulkScriptsInput') || document.querySelector('textarea[placeholder*="guion" i]');
    if (pasteBox && scriptText) {
      pasteBox.value = scriptText;
      pasteBox.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function showBlueprint(bp, outEl) {
    if (!outEl || !bp) return;
    applyBlueprintToFactory(bp);
    const isCar = bp.format === 'carrusel';
    const body = isCar
      ? (bp.slides || []).map(s => `<li><strong>Lámina ${s.slide} (${esc(s.role)}):</strong> ${esc(s.headline)}</li>`).join('')
      : (bp.beats || []).map(b => `<li><strong>${esc(b.role)}:</strong> ${esc(b.text)}${b.visual ? ` <span style="color:#64748b">[${esc(b.visual)}]</span>` : ''}</li>`).join('');
    outEl.hidden = false;
    outEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
        <strong style="color:#0f172a;font-size:13px">${isCar ? '🖼️ Carrusel listo' : '🎬 Reel listo'}: ${esc(bp.hook || bp.title)}</strong>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" id="ksReqCopyBtn" style="padding:5px 10px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-size:11.5px;font-weight:600;cursor:pointer">📋 Copiar</button>
          <button type="button" id="ksReqHideBtn" style="padding:5px 10px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#475569;font-size:11.5px;cursor:pointer">Ocultar</button>
        </div>
      </div>
      <ul style="margin:0;padding-left:18px;font-size:12px;line-height:1.45;color:#1e293b">${body}</ul>
      ${bp.visualPlan ? `<div style="margin-top:6px;font-size:11.5px;color:#1d4ed8"><strong>Armado visual:</strong> ${esc(bp.visualPlan)}</div>` : ''}
      ${bp.cta ? `<div style="margin-top:4px;font-size:11.5px;color:#15803d"><strong>Cierre:</strong> ${esc(bp.cta)}</div>` : ''}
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
    // Insertar justo debajo del header superior, FUERA de la grilla principal .workspace / .app
    const topHeader = document.querySelector('header') || document.body.firstElementChild;
    const box = document.createElement('div');
    box.id = 'ksFabricaRequestBar';
    box.style.cssText = 'display:block;width:calc(100% - 28px);max-width:1600px;margin:8px auto 4px;padding:10px 14px;box-sizing:border-box;border-radius:14px;background:rgba(255,255,255,0.92);border:1px solid rgba(15,23,42,0.1);box-shadow:0 4px 16px rgba(15,23,42,0.05);color:#0f172a;font-family:system-ui,-apple-system,sans-serif;clear:both;position:relative;z-index:20;';
    box.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
        <strong style="font-size:12.5px;color:#0f172a;white-space:nowrap">✨ Pedir al equipo IA:</strong>
        <input id="ksReqInput" type="text" placeholder="Ej: Quiero un reel sobre la salud mental en la actualidad…" style="flex:1;min-width:220px;padding:7px 11px;border-radius:9px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-size:12.5px" />
        <button id="ksReqReelBtn" type="button" style="padding:7px 13px;border-radius:999px;border:none;background:#e11d48;color:#fff;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap">🎬 Armar Reel</button>
        <button id="ksReqCarBtn" type="button" style="padding:7px 13px;border-radius:999px;border:none;background:#2563eb;color:#fff;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap">🖼️ Armar Carrusel</button>
      </div>
      <div id="ksReqStatus" style="font-size:11.5px;color:#475569;margin-top:4px"></div>
      <div id="ksReqOutput" hidden style="margin-top:8px;padding:10px 12px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0"></div>
    `;
    if (topHeader && topHeader.parentNode) {
      topHeader.parentNode.insertBefore(box, topHeader.nextSibling);
    } else {
      document.body.prepend(box);
    }

    const runPrompt = async format => {
      const inp = box.querySelector('#ksReqInput');
      const st = box.querySelector('#ksReqStatus');
      const outEl = box.querySelector('#ksReqOutput');
      const prompt = String(inp.value || '').trim();
      if (prompt.length < 5) { st.textContent = 'Escribí primero qué tema querés armar.'; return; }
      st.textContent = format === 'carrusel' ? 'Armando carrusel por láminas con el equipo IA…' : 'Armando guion y plan visual del reel con el equipo IA…';
      try {
        const res = await apiReq('/api/agency/admin/idea-bank/from-prompt', {
          method: 'POST',
          body: JSON.stringify({ prompt, format, clientId, niche })
        });
        st.textContent = `Listo y guardado (${res.model || 'equipo IA'}).`;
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
        box.querySelector('#ksReqStatus').textContent = `Cargado desde tu banco (${initialFormat}). Modo "${initialFormat}" seleccionado.`;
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
