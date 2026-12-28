// ✨ Barra de pedidos rápidos al equipo IA + "Armar Carrusel" + "Enviar para programar" en la Fábrica de Reels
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

  function showBlueprint(bp, outEl) {
    if (!outEl || !bp) return;
    const isCar = bp.format === 'carrusel';
    const body = isCar
      ? (bp.slides || []).map(s => `<li><strong>Lámina ${s.slide} (${esc(s.role)}):</strong> ${esc(s.headline)}</li>`).join('')
      : (bp.beats || []).map(b => `<li><strong>${esc(b.role)}:</strong> ${esc(b.text)}${b.visual ? ` <span style="opacity:.7">[${esc(b.visual)}]</span>` : ''}</li>`).join('');
    outEl.hidden = false;
    outEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
        <strong style="color:#fbbf24">${isCar ? '🖼️ Carrusel armado' : '🎬 Reel armado'}: ${esc(bp.hook || bp.title)}</strong>
        <button type="button" id="ksReqCopyBtn" class="mini-btn">📋 Copiar guion</button>
      </div>
      <ul style="margin:0;padding-left:18px;font-size:12px;line-height:1.45">${body}</ul>
      ${bp.visualPlan ? `<div style="margin-top:6px;font-size:11.5px;color:#93c5fd"><strong>Armado visual:</strong> ${esc(bp.visualPlan)}</div>` : ''}
      ${bp.cta ? `<div style="margin-top:4px;font-size:11.5px;color:#86efac"><strong>Cierre:</strong> ${esc(bp.cta)}</div>` : ''}
    `;
    outEl.querySelector('#ksReqCopyBtn')?.addEventListener('click', async () => {
      const txt = isCar
        ? (bp.slides || []).map(s => `Slide ${s.slide}: ${s.headline}`).join('\n') + (bp.cta ? `\n\nCierre: ${bp.cta}` : '')
        : `${bp.hook}\n\n${bp.script}${bp.cta ? `\n\n${bp.cta}` : ''}`;
      try { await navigator.clipboard.writeText(txt); } catch {}
    });
  }

  function mountRequestBar() {
    if (document.getElementById('ksFabricaRequestBar')) return;
    const target = document.querySelector('.workspace') || document.querySelector('main') || document.body;
    const box = document.createElement('section');
    box.id = 'ksFabricaRequestBar';
    box.style.cssText = 'margin:10px 14px;padding:12px 14px;border-radius:14px;background:rgba(15,23,42,0.86);border:1px solid rgba(251,191,36,0.38);color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;';
    box.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
        <strong style="font-size:12.5px;color:#fbbf24">✨ Pedir al equipo IA:</strong>
        <input id="ksReqInput" type="text" placeholder="Ej: Quiero un reel sobre la salud mental en la actualidad…" style="flex:1;min-width:240px;padding:8px 11px;border-radius:9px;border:1px solid rgba(148,163,184,0.35);background:#0b141a;color:#f8fafc;font-size:12.5px" />
        <button id="ksReqReelBtn" type="button" class="primary-btn" style="padding:8px 12px;font-size:12px">🎬 Armar Reel</button>
        <button id="ksReqCarBtn" type="button" class="secondary-btn" style="padding:8px 12px;font-size:12px;border-color:#3b82f6;color:#93c5fd">🖼️ Armar Carrusel</button>
      </div>
      <div id="ksReqStatus" style="font-size:11.5px;color:#94a3b8;margin-top:5px"></div>
      <div id="ksReqOutput" hidden style="margin-top:8px;padding:10px 12px;border-radius:10px;background:rgba(30,41,59,0.75);border:1px solid rgba(148,163,184,0.22)"></div>
    `;
    target.parentNode?.insertBefore(box, target);

    const runPrompt = async format => {
      const inp = box.querySelector('#ksReqInput');
      const st = box.querySelector('#ksReqStatus');
      const outEl = box.querySelector('#ksReqOutput');
      const prompt = String(inp.value || '').trim();
      if (prompt.length < 5) { st.textContent = 'Escribí primero qué tema querés armar.'; return; }
      st.textContent = format === 'carrusel' ? 'El equipo está armando el carrusel por láminas…' : 'El equipo está armando todo el guion y plan visual del reel…';
      try {
        const res = await apiReq('/api/agency/admin/idea-bank/from-prompt', {
          method: 'POST',
          body: JSON.stringify({ prompt, format, clientId, niche })
        });
        st.textContent = `Listo y guardado en el banco (${res.model || 'equipo IA'}).`;
        showBlueprint(res.blueprint, outEl);
      } catch (err) {
        st.textContent = `No se pudo armar: ${err.message}`;
      }
    };
    box.querySelector('#ksReqReelBtn').onclick = () => runPrompt('reel');
    box.querySelector('#ksReqCarBtn').onclick = () => runPrompt('carrusel');

    // Si llegaste desde "Fabricar Reel / Carrusel" en Ideas y Guiones, lo carga automáticamente
    if (initialIdeaId) {
      apiReq(`/api/agency/admin/idea-bank/${encodeURIComponent(initialIdeaId)}/produce`, {
        method: 'POST', body: JSON.stringify({ target: initialFormat })
      }).then(res => {
        box.querySelector('#ksReqStatus').textContent = `Cargado desde tu banco de ideas (${initialFormat}).`;
        showBlueprint(res.blueprint, box.querySelector('#ksReqOutput'));
      }).catch(() => {});
    }
  }

  function mountDirectorCarouselBtn() {
    // Busca el botón "Armar reels con el Director" o "Armar todos"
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
      carBtn.style.cssText = 'margin-left:6px;padding:7px 12px;border-radius:999px;border:1px solid #2563eb;background:#2563eb;color:#fff;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;';
      carBtn.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        const bar = document.getElementById('ksFabricaRequestBar');
        bar?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const inp = document.getElementById('ksReqInput');
        if (inp) { inp.placeholder = 'Ej: Quiero un carrusel de 5 láminas sobre errores de trading…'; inp.focus(); }
      };
      btn.parentNode?.insertBefore(carBtn, btn.nextSibling);
    });
    const prepAll = document.getElementById('directorPrepareAll');
    if (prepAll && !document.getElementById('directorBuildCarouselBtn')) {
      const btn = document.createElement('button');
      btn.id = 'directorBuildCarouselBtn';
      btn.type = 'button';
      btn.className = 'mini-btn';
      btn.textContent = '🖼️ Armar carrusel';
      btn.onclick = () => {
        document.getElementById('ksReqInput')?.focus();
        document.getElementById('ksFabricaRequestBar')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };
      prepAll.parentNode?.insertBefore(btn, prepAll.nextSibling);
    }
  }

  function mountScheduleBtn() {
    const exportBtn = document.getElementById('export');
    if (!exportBtn || document.getElementById('ksSendToScheduleBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'ksSendToScheduleBtn';
    btn.type = 'button';
    btn.className = 'secondary-btn fx-ic icon-tip';
    btn.textContent = '📤 Enviar para programar';
    btn.title = 'Envía este reel o carrusel directo a la cola del perfil para programar, sin descargarlo a tu compu';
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
