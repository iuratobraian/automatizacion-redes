// Portal del Cliente — Vista Minimalista y Práctica (Light) · KS Studio
// Conecta 100% de los datos reales, modales y acciones de client.html
// con el diseño limpio de 5 pestañas + bento de 3 columnas + celular IG en vivo.
(function () {
  'use strict';
  const $id = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const data = () => { try { return typeof clientData !== 'undefined' ? clientData : null; } catch { return null; } };
  const pad = (n) => String(n).padStart(2, '0');
  const fmtNum = (n) => Number(n || 0).toLocaleString('es-AR');
  const dayOf = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const hhmm = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  };
  const relDay = (iso) => {
    if (!iso) return 'Sin fecha';
    const d = new Date(iso);
    if (isNaN(d)) return 'Sin fecha';
    const now = new Date();
    const todayKey = dayOf(now);
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const targetKey = dayOf(d);
    const time = hhmm(iso);
    if (targetKey === todayKey) return `Hoy ${time} hs`;
    if (targetKey === dayOf(tomorrow)) return `Mañana ${time} hs`;
    return `${d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })} ${time} hs`;
  };
  const typeLabel = (p) => {
    if (!p) return 'Post';
    if (p.type === 'reel') return 'Reel';
    if (p.type === 'story') return 'Historia';
    if (Array.isArray(p.mediaUrls) && p.mediaUrls.length > 1) return 'Carrusel';
    return 'Post';
  };
  const initialsOf = (c) => {
    const raw = String(c?.name || c?.contactName || c?.businessName || c?.igHandle || 'KS').replace(/^@/, '').trim();
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return raw.slice(0, 2).toUpperCase() || 'KS';
  };
  const firstNameOf = (c) => {
    const raw = String(c?.name || c?.contactName || c?.businessName || '').trim();
    return raw.split(/\s+/)[0] || 'Cliente';
  };
  const isIgConnected = (c) => Boolean(
    c?.metaInstagramConnected ||
    c?.composioConnected ||
    c?.igConnected ||
    c?.chromeProfile?.loggedInAt ||
    ($id('igConnectChip') && $id('igConnectChip').hidden)
  );

  const TAB_FOR = {
    gallery: 'material',
    calendar: 'calendario',
    published: 'publicados',
    extras: 'extras',
    stats: 'resumen',
    objectives: 'resumen',
    ig: 'resumen',
    all: 'resumen',
    inicio: 'resumen',
    todo: 'resumen',
    contenido: 'material',
    numeros: 'resumen',
    cuenta: 'extras',
    reporte: 'mimes',
    mes: 'mimes'
  };
  const VALID_TABS = ['resumen', 'material', 'calendario', 'publicados', 'mimes', 'extras'];

  const S = {
    tab: 'resumen',
    feed: 'feed',
    ring: 'instagram',
    ringOpen: false,
    ringSig: true,
    ringZoom: 100,
    ringY: 0,
    ringImg: null,
    ringBlobUrl: '',
    ringTried: false,
    ringClientId: '',
    ringSourceUrl: '',
    ringCustom: false,
    ringBusy: false,
    ringMsg: '',
    avatarMsg: ''
  };
  let ringDrawSeq = 0;
  let ringFileSeq = 0;
  const DEFAULT_RING_CSS = 'conic-gradient(from 215deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5,#feda75)';
  const ringObj = (id) => {
    const list = window.KSTemplates?.rings || [];
    return list.find(r => r.id === (id || S.ring)) || list[0] || { id: 'instagram', name: 'Sunset IG', preview: DEFAULT_RING_CSS };
  };

  function clientAuthToken() {
    try {
      return sessionStorage.getItem('karen_admin_preview_client_token') || localStorage.getItem('karen_client_token') || '';
    } catch {
      return '';
    }
  }

  function refreshPortalData() {
    try {
      if (typeof window.fetchClientData === 'function') return window.fetchClientData();
      if (typeof fetchClientData === 'function') return fetchClientData();
    } catch {}
    render();
  }

  // ── Foto de perfil con aro de color (editor en modal + tarjeta en Material) ──
  function revokeRingBlob() {
    if (S.ringBlobUrl) { try { URL.revokeObjectURL(S.ringBlobUrl); } catch {} S.ringBlobUrl = ''; }
  }
  function syncRingClient(c) {
    if (!c) return;
    const cid = String(c.id || c.igHandle || c.businessName || '');
    const sourceUrl = String(c.profilePicOriginalUrl || c.instagramSnapshot?.profilePicUrl || c.profilePicUrl || '');
    if (cid !== S.ringClientId) {
      revokeRingBlob();
      S.ringClientId = cid;
      S.ringSourceUrl = sourceUrl;
      S.ringImg = null;
      S.ringTried = false;
      S.ringCustom = false;
      S.ringZoom = 100;
      S.ringY = 0;
      S.ringMsg = '';
      const valid = window.KSTemplates?.rings?.some(r => r.id === c.profileRingStyle);
      if (valid) S.ring = c.profileRingStyle;
    } else if (!S.ringCustom && sourceUrl !== S.ringSourceUrl) {
      revokeRingBlob();
      S.ringSourceUrl = sourceUrl;
      S.ringImg = null;
      S.ringTried = false;
    }
  }
  function setRingMsg(msg) {
    S.ringMsg = msg || '';
    const el = $id('kscRingMsg');
    if (el) {
      el.textContent = S.ringMsg;
      el.hidden = !S.ringMsg;
    }
  }
  function setRingBusy(busy) {
    S.ringBusy = Boolean(busy);
    document.querySelectorAll('.ksc-ring-actions button, .ksc-ring-meta button, .ksc-ring-chips button, #kscRingZoom, #kscRingY, #kscRingSig, #kscRingFile').forEach(el => {
      el.disabled = S.ringBusy;
    });
  }
  function ringCardInner(c) {
    const T = window.KSTemplates;
    if (!T) return '<p class="ksc-muted">Cargando editor de foto…</p>';
    syncRingClient(c);
    const canReset = Boolean(S.ringCustom || (c?.profilePicOriginalUrl && c.profilePicOriginalUrl !== c.profilePicUrl));
    return `<div class="ksc-ring-body">
      <div class="ksc-ring-top">
        <div class="ksc-ring-canvas-wrap"><canvas id="kscRing" width="1080" height="1080"></canvas></div>
        <div class="ksc-ring-chips">
          ${T.rings.map(r => `<button type="button" class="ksc-ring-chip${S.ring === r.id ? ' is-active' : ''}" data-k="ring:${esc(r.id)}" aria-pressed="${S.ring === r.id ? 'true' : 'false'}"><span class="ksc-ring-swatch" style="background:${r.preview || DEFAULT_RING_CSS}"></span><span>${esc(r.name)}</span></button>`).join('')}
        </div>
      </div>
      <div class="ksc-ring-controls">
        <label><span>Zoom <strong id="kscRingZoomVal">${S.ringZoom}%</strong></span><input id="kscRingZoom" type="range" min="100" max="220" step="2" value="${S.ringZoom}"></label>
        <label><span>Encuadre vertical</span><input id="kscRingY" type="range" min="-100" max="100" step="2" value="${S.ringY}"></label>
      </div>
      <div class="ksc-ring-meta">
        <label><input id="kscRingSig" type="checkbox"${S.ringSig ? ' checked' : ''}> Firma KS en el aro</label>
        ${canReset ? `<button type="button" data-k="ringReset" style="border:0;background:transparent;color:var(--ksc-secondary);font-size:12px;font-weight:600;padding:2px 4px;cursor:pointer">Usar original</button>` : ''}
      </div>
      <div id="kscRingMsg" style="font-size:12px;color:var(--ksc-secondary);line-height:1.35"${S.ringMsg ? '' : ' hidden'}>${esc(S.ringMsg)}</div>
      <div class="ksc-ring-actions">
        <label class="ksc-ring-btn">📷 Otra foto<input id="kscRingFile" type="file" accept="image/*" hidden></label>
        <button type="button" class="ksc-ring-btn ksc-ring-btn--gold" data-k="ringDownload">⬇️ Descargar</button>
        <button type="button" class="ksc-ring-btn ksc-ring-btn--accent" data-k="ringSave">✅ Usar en mi perfil</button>
        <button type="button" class="ksc-ring-btn" data-k="ringAsk">📩 Que la cambien en IG</button>
      </div>
    </div>`;
  }
  async function loadProfileImageSafe(url, seq) {
    const T = window.KSTemplates;
    if (!url || !T) return null;
    const tk = clientAuthToken();
    const isIgCdn = /(cdninstagram\.com|fbcdn\.net)/i.test(url);
    const viaProxy = async () => {
      if (!/^https:\/\//i.test(url)) return null;
      const headers = tk ? { Authorization: `Bearer ${tk}` } : {};
      const r = await fetch(`/api/agency/client/media-proxy?url=${encodeURIComponent(url)}`, { headers });
      if (!r.ok) return null;
      const blob = await r.blob();
      if (seq !== ringDrawSeq) return null;
      const objUrl = URL.createObjectURL(blob);
      try {
        const img = await T.loadImage(objUrl);
        if (seq !== ringDrawSeq) {
          try { URL.revokeObjectURL(objUrl); } catch {}
          return null;
        }
        revokeRingBlob();
        S.ringBlobUrl = objUrl;
        return img;
      } catch {
        try { URL.revokeObjectURL(objUrl); } catch {}
        return null;
      }
    };
    if (isIgCdn) {
      const p = await viaProxy().catch(() => null);
      if (p) return p;
      return await T.loadImage(url).catch(() => null);
    }
    const direct = await T.loadImage(url).catch(() => null);
    if (direct) return direct;
    return await viaProxy().catch(() => null);
  }
  async function drawRing(opts = {}) {
    const T = window.KSTemplates, cv = $id('kscRing'), c = data();
    if (!T || !cv || !c) return;
    if (!opts.force && !S.ringOpen) return;
    const seq = ++ringDrawSeq;
    syncRingClient(c);
    try {
      if (!opts.skipLoad && !S.ringImg && !S.ringTried) {
        S.ringTried = true;
        const pic = S.ringSourceUrl;
        if (pic) {
          setRingMsg('Cargando tu foto actual…');
          const img = await loadProfileImageSafe(pic, seq);
          if (seq !== ringDrawSeq || !cv.isConnected) return;
          S.ringImg = img;
          const hasSavedRing = Boolean(c.profilePicOriginalUrl && c.profilePicOriginalUrl !== c.profilePicUrl && !S.ringCustom);
          setRingMsg(img
            ? (hasSavedRing ? 'Mostrando tu foto original para probar otro aro (tu foto guardada sigue activa).' : '')
            : 'Elegí tu foto con «Otra foto» para verla con el aro.');
        } else {
          setRingMsg('Elegí tu foto con «Otra foto» para verla con el aro.');
        }
      }
      if (seq !== ringDrawSeq || !cv.isConnected) return;
      await T.ring(S.ringImg, S.ring, null, {
        canvas: cv,
        signature: S.ringSig,
        adjust: { zoom: S.ringZoom, y: S.ringY }
      });
    } catch {
      if (seq === ringDrawSeq) setRingMsg('No se pudo dibujar la vista previa. Probá elegir tu foto con «Otra foto».');
    }
  }
  function updateRingPreviewChrome() {
    const cur = ringObj();
    document.querySelectorAll('.ksc-ring-chip').forEach(btn => {
      const active = btn.dataset.k === `ring:${S.ring}`;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const sub = $id('kscRingSub');
    if (sub) sub.textContent = `${cur.name} · Gratis`;
    document.querySelectorAll('[data-ksc-avring="1"]').forEach(el => {
      el.style.background = cur.preview || DEFAULT_RING_CSS;
    });
  }
  function updateAvatarImgs(url) {
    if (!url) return;
    document.querySelectorAll('[data-ksc-avring="1"]').forEach(wrap => {
      const inner = wrap.querySelector('.ksc-avatar-inner');
      if (!inner) return;
      let img = inner.querySelector('img');
      if (!img) {
        inner.innerHTML = `<img src="${esc(url)}" alt="" />`;
        return;
      }
      img.style.visibility = '';
      img.src = url;
    });
  }
  async function renderOffscreenRing() {
    const T = window.KSTemplates;
    if (!T || !S.ringImg) throw new Error('Primero elegí tu foto con «Otra foto».');
    return await T.ring(S.ringImg, S.ring, null, {
      signature: S.ringSig,
      adjust: { zoom: S.ringZoom, y: S.ringY }
    });
  }
  async function exportRingDataUrl(mime = 'image/jpeg', quality = 0.92) {
    const off = await renderOffscreenRing();
    try {
      return off.toDataURL(mime, quality);
    } catch {
      throw new Error('Tu foto actual no permite exportar por permisos externos: tocá «Otra foto» y elegila de tu dispositivo.');
    }
  }
  async function ringDownload() {
    if (S.ringBusy) return;
    if (!S.ringImg) { setRingMsg('Primero elegí tu foto con «Otra foto».'); return; }
    try {
      const off = await renderOffscreenRing();
      const blob = await new Promise((res, rej) => {
        try {
          if (off.toBlob) off.toBlob(b => b ? res(b) : rej(new Error('blob')), 'image/png');
          else res(null);
        } catch (e) { rej(e); }
      });
      const a = document.createElement('a');
      if (blob) {
        const u = URL.createObjectURL(blob);
        a.href = u; a.download = `foto-perfil-${S.ring}.png`; a.click();
        setTimeout(() => { try { URL.revokeObjectURL(u); } catch {} }, 15000);
      } else {
        a.href = off.toDataURL('image/png'); a.download = `foto-perfil-${S.ring}.png`; a.click();
      }
      setRingMsg('Listo, descargada. En Instagram: Editar perfil → Cambiar foto → elegí la imagen.');
    } catch {
      setRingMsg('Tu foto actual no se puede descargar desde acá: tocá «Otra foto» y elegila de tu celular.');
    }
  }
  async function uploadProfileRing(photoDataUrl) {
    const tk = clientAuthToken();
    const r = await fetch('/api/agency/client/profile-photo', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
      body: JSON.stringify({ photoDataUrl, ringStyle: S.ring })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.success) throw new Error(j.error || 'No se pudo guardar la foto de perfil.');
    const c = data();
    if (c) {
      c.profilePicUrl = j.profilePicUrl;
      if (j.profilePicOriginalUrl) c.profilePicOriginalUrl = j.profilePicOriginalUrl;
      c.profileRingStyle = j.profileRingStyle || S.ring;
    }
    updateAvatarImgs(j.profilePicUrl);
    return j;
  }
  async function ringSave() {
    if (S.ringBusy) return;
    if (!S.ringImg) { setRingMsg('Primero elegí tu foto con «Otra foto».'); return; }
    setRingBusy(true);
    setRingMsg('⏳ Guardando tu nueva foto de perfil…');
    try {
      const dataUrl = await exportRingDataUrl('image/jpeg', 0.92);
      await uploadProfileRing(dataUrl);
      S.ringMsg = '✅ ¡Foto actualizada en tu panel! Para Instagram podés descargarla o tocar «Que la cambien en IG».';
      render();
      openRingModal();
    } catch (e) {
      setRingMsg(`⚠️ ${e.message}`);
    } finally {
      setRingBusy(false);
    }
  }
  async function ringReset() {
    if (S.ringBusy) return;
    const c = data();
    if (S.ringCustom && (!c?.profilePicOriginalUrl || c.profilePicOriginalUrl === c.profilePicUrl)) {
      revokeRingBlob();
      S.ringCustom = false;
      S.ringImg = null;
      S.ringTried = false;
      S.ringZoom = 100;
      S.ringY = 0;
      S.ringMsg = '';
      openRingModal();
      return;
    }
    setRingBusy(true);
    setRingMsg('⏳ Restaurando tu foto original…');
    try {
      const tk = clientAuthToken();
      const r = await fetch('/api/agency/client/profile-photo', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
        body: JSON.stringify({ resetToOriginal: true })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success) throw new Error(j.error || 'No se pudo restaurar la foto original.');
      if (c) {
        c.profilePicUrl = j.profilePicUrl;
        c.profileRingStyle = '';
      }
      revokeRingBlob();
      S.ringCustom = false;
      S.ringSourceUrl = j.profilePicUrl || '';
      S.ringImg = null;
      S.ringTried = false;
      S.ringZoom = 100;
      S.ringY = 0;
      S.ringMsg = '✅ Foto original restaurada.';
      updateAvatarImgs(j.profilePicUrl);
      render();
      openRingModal();
    } catch (e) {
      setRingMsg(`⚠️ ${e.message}`);
    } finally {
      setRingBusy(false);
    }
  }
  async function sendRequest(topic, description, extra = {}) {
    const tk = clientAuthToken();
    const res = await fetch('/api/agency/client/content-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
      body: JSON.stringify({ topic, format: 'cambio', description, ...extra })
    }).then(r => r.json()).catch(() => ({}));
    if (!res.success) throw new Error(res.error || 'No se pudo enviar. Probá de nuevo.');
  }
  async function askRing() {
    if (S.ringBusy) return;
    if (!S.ringImg) { setRingMsg('Primero elegí tu foto con «Otra foto».'); return; }
    setRingBusy(true);
    setRingMsg('⏳ Guardando tu foto y enviando el pedido al equipo…');
    try {
      const dataUrl = await exportRingDataUrl('image/jpeg', 0.92);
      const saved = await uploadProfileRing(dataUrl);
      const name = ringObj().name || S.ring;
      await sendRequest(
        'Pedido: foto de perfil con aro',
        `El cliente quiere su foto de perfil en Instagram con el aro «${name}». Imagen lista: ${saved.profilePicUrl}`,
        { imageUrl: saved.profilePicUrl }
      );
      S.ringMsg = '✅ ¡Listo! Guardamos tu foto en el panel y se la enviamos al equipo para actualizarla en Instagram.';
      openRingModal();
    } catch (e) {
      setRingMsg(`⚠️ ${e.message}`);
    } finally {
      setRingBusy(false);
    }
  }
  function openRingModal() {
    let dlg = $id('kscRingDialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'kscRingDialog';
      dlg.className = 'ksc-dialog';
      dlg.setAttribute('closedby', 'any');
      document.body.appendChild(dlg);
      dlg.addEventListener('close', () => { S.ringOpen = false; });
    }
    const c = data() || {};
    dlg.innerHTML = `<div class="ksc-dialog-head">
      <div>
        <h2 class="ksc-dialog-title">Mejorá tu foto de perfil</h2>
        <p class="ksc-dialog-sub">Elegí un aro de color, ajustá el encuadre y guardala gratis.</p>
      </div>
      <button type="button" class="ksc-dialog-close" data-k="closeRing" aria-label="Cerrar">✕</button>
    </div>
    ${ringCardInner(c)}`;
    S.ringOpen = true;
    if (!dlg.open) dlg.showModal();
    drawRing({ force: true });
  }

  // ── Quick Modal para + Nuevo objetivo y Pedir cambio desde Resumen ──
  function openQuickModal(kind) {
    let dlg = $id('kscQuickDialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'kscQuickDialog';
      dlg.className = 'ksc-dialog ksc-dialog--sm';
      dlg.setAttribute('closedby', 'any');
      document.body.appendChild(dlg);
    }
    if (kind === 'objective') {
      dlg.innerHTML = `<div class="ksc-dialog-head">
        <div>
          <h2 class="ksc-dialog-title">Nuevo objetivo</h2>
          <p class="ksc-dialog-sub">Definí una meta mensual para seguir tu progreso.</p>
        </div>
        <button type="button" class="ksc-dialog-close" data-k="closeQuick" aria-label="Cerrar">✕</button>
      </div>
      <form id="kscQuickObjForm" class="ksc-form">
        <label>Objetivo<input id="kscQuickObjTitle" required placeholder="Ej: Conseguir 40 consultas por semana" /></label>
        <div class="ksc-form-row">
          <label>Meta<input id="kscQuickObjTarget" type="number" min="1" required value="40" /></label>
          <label>Unidad<input id="kscQuickObjUnit" required value="consultas" placeholder="unidad" /></label>
        </div>
        <div id="kscQuickMsg" class="ksc-form-msg" hidden></div>
        <div class="ksc-form-actions">
          <button type="button" class="ksc-btn-soft" data-k="closeQuick">Cancelar</button>
          <button type="submit" class="ksc-btn-primary">Guardar objetivo</button>
        </div>
      </form>`;
      dlg.querySelector('#kscQuickObjForm').onsubmit = async (e) => {
        e.preventDefault();
        const msg = dlg.querySelector('#kscQuickMsg');
        const btn = dlg.querySelector('button[type="submit"]');
        btn.disabled = true;
        msg.hidden = false; msg.textContent = 'Guardando…';
        try {
          const r = await fetch('/api/agency/client/objectives', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clientAuthToken()}` },
            body: JSON.stringify({
              title: $id('kscQuickObjTitle').value.trim(),
              target: Number($id('kscQuickObjTarget').value),
              unit: $id('kscQuickObjUnit').value.trim()
            })
          }).then(x => x.json());
          if (!r.success) throw new Error(r.error || 'No se pudo guardar.');
          dlg.close();
          refreshPortalData();
        } catch (err) {
          msg.textContent = '⚠️ ' + (err.message || 'Error al guardar');
          btn.disabled = false;
        }
      };
    } else {
      dlg.innerHTML = `<div class="ksc-dialog-head">
        <div>
          <h2 class="ksc-dialog-title">Pedir cambio o pieza</h2>
          <p class="ksc-dialog-sub">Contanos qué necesitás ajustar o sumar este mes.</p>
        </div>
        <button type="button" class="ksc-dialog-close" data-k="closeQuick" aria-label="Cerrar">✕</button>
      </div>
      <form id="kscQuickReqForm" class="ksc-form">
        <label>Tema o pedido<input id="kscQuickReqTopic" required placeholder="Ej: Armar promo fin de semana" /></label>
        <label>Formato
          <select id="kscQuickReqFormat">
            <option value="feed">Post Feed</option>
            <option value="reel">Reel</option>
            <option value="story">Historia</option>
            <option value="cambio">Ajuste general</option>
          </select>
        </label>
        <div id="kscQuickMsg" class="ksc-form-msg" hidden></div>
        <div class="ksc-form-actions">
          <button type="button" class="ksc-btn-soft" data-k="closeQuick">Cancelar</button>
          <button type="submit" class="ksc-btn-primary">Enviar pedido</button>
        </div>
      </form>`;
      dlg.querySelector('#kscQuickReqForm').onsubmit = async (e) => {
        e.preventDefault();
        const msg = dlg.querySelector('#kscQuickMsg');
        const btn = dlg.querySelector('button[type="submit"]');
        btn.disabled = true;
        msg.hidden = false; msg.textContent = 'Enviando…';
        try {
          const r = await fetch('/api/agency/client/content-requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clientAuthToken()}` },
            body: JSON.stringify({
              topic: $id('kscQuickReqTopic').value.trim(),
              format: $id('kscQuickReqFormat').value
            })
          }).then(x => x.json());
          if (!r.success) throw new Error(r.error || 'No se pudo enviar.');
          msg.textContent = '✅ Pedido enviado al equipo.';
          setTimeout(() => dlg.close(), 900);
        } catch (err) {
          msg.textContent = '⚠️ ' + (err.message || 'Error al enviar');
          btn.disabled = false;
        }
      };
    }
    if (!dlg.open) dlg.showModal();
  }

  // ── Avatar Real ──
  const AVATAR_PHOTO_TIPS = [
    ['🙂', 'De frente y mirando a la cámara', 'Cara centrada, de los hombros para arriba. Sin perfil ni cabeza inclinada.'],
    ['💡', 'Buena luz de frente', 'Parate mirando a una ventana o con luz pareja en la cara. Nada de contraluz ni sombras fuertes.'],
    ['😐', 'Boca cerrada y gesto tranquilo', 'Expresión natural y amable, ojos bien abiertos. La IA después te hace hablar.'],
    ['🚫', 'Nada tapando la cara', 'Sin anteojos de sol, gorra, manos, micrófono ni pelo sobre los ojos.'],
    ['📱', 'Foto nítida y sin filtros', 'Celular a la altura de los ojos, a un brazo de distancia, sin zoom, sin modo retrato ni filtros de belleza.'],
    ['🧍', 'Solo vos, foto vertical', 'Que no aparezca otra persona. El fondo no importa: lo cambiamos por un estudio.'],
    ['👕', 'Vestite como querés salir', 'La ropa y el peinado de la foto son los que van a aparecer en todos los videos.']
  ];
  function avatarPhotoGuide(open) {
    return `<details ${open ? 'open' : ''} class="ksc-avatar-guide">
      <summary>📸 Cómo sacar la foto para que tu Avatar salga bien</summary>
      <img src="/agency-assets/avatar-foto-ejemplo.svg" alt="Ejemplo de foto frontal con luz pareja" loading="lazy">
      <ul>${AVATAR_PHOTO_TIPS.map(([icon, title, text]) => `<li><span>${icon}</span><span><strong>${title}.</strong> ${text}</span></li>`).join('')}</ul>
      <p>Una foto así hace que el video respete tu cara y que los labios coincidan con lo que decís.</p>
    </details>`;
  }
  function countAvatarVideos(c) {
    return (c?.uploads || []).filter(u => !u?.trashed && (u.category === 'avatar' || u.groupId === 'folder_avatar' || u.isAvatarHook)).length;
  }
  function avatarCardInGallery(c) {
    const cfg = c?.avatarConfig || {};
    const photo = cfg.photoUrl || c?.profilePicUrl || c?.instagramSnapshot?.profilePicUrl || '';
    const avatarCount = countAvatarVideos(c);
    return `<section id="kscAvatarCard" class="ksc-card ksc-avatar-gallery-card">
      <div class="ksc-card-head">
        <div class="ksc-card-title-wrap">
          ${photo ? `<img src="${esc(photo)}" alt="Avatar" class="ksc-avatar-thumb">` : `<span class="material-symbols-outlined ksc-icon-primary" aria-hidden="true">face_retouching_natural</span>`}
          <div>
            <h2 class="ksc-card-title">Tu Avatar Real</h2>
            <p class="ksc-card-desc">Subí una foto tuya de frente para generar clips cortos con ganchos virales y fondo de estudio.</p>
          </div>
        </div>
        ${avatarCount ? `<span class="ksc-pill ksc-pill--emerald">${avatarCount} video${avatarCount === 1 ? '' : 's'} listo${avatarCount === 1 ? '' : 's'}</span>` : ''}
      </div>
      ${(cfg.requested || avatarCount) ? avatarPhotoGuide(!photo) : ''}
      ${S.avatarMsg ? `<div class="ksc-status-note">${esc(S.avatarMsg)}</div>` : ''}
      <div class="ksc-btn-pair">
        <label class="ksc-btn-soft">${photo ? 'Cambiar foto' : 'Subir foto de frente'}<input id="kscAvatarFileGallery" type="file" accept="image/*" hidden></label>
        <button type="button" class="ksc-btn-gradient" data-k="avatarAsk">Pedir mis Avatares</button>
      </div>
    </section>`;
  }
  async function saveAvatarPhoto(file) {
    const tk = clientAuthToken();
    S.avatarMsg = '⏳ Subiendo tu foto para el Avatar…';
    render();
    try {
      let photoUrl = '';
      if (window.KSDirectUpload) {
        // Si Cloudinary rechaza (cuenta bloqueada: «action is disabled»), la foto va directo al servidor.
        try {
          const up = await window.KSDirectUpload.upload(file, { folder: 'karen-studio/avatars' });
          photoUrl = up.url;
        } catch (upErr) {
          console.warn('[Avatar] Subida directa falló, se manda al servidor:', upErr?.message || upErr);
        }
      }
      const body = photoUrl ? { photoUrl, enabled: true, requested: true } : {
        enabled: true,
        requested: true,
        photoDataUrl: await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); })
      };
      const r = await fetch('/api/agency/client/avatar-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
        body: JSON.stringify(body)
      }).then(x => x.json());
      if (!r.success) throw new Error(r.error || 'No se pudo guardar la foto.');
      if (data()) data().avatarConfig = r.avatarConfig;
      S.avatarMsg = '✅ Foto configurada automáticamente. Ya le avisamos al equipo.';
    } catch (e) {
      S.avatarMsg = `⚠️ ${e.message}`;
    }
    render();
  }
  async function askAvatar() {
    const c = data();
    const photo = c?.avatarConfig?.photoUrl || c?.profilePicUrl || c?.instagramSnapshot?.profilePicUrl || '';
    const tk = clientAuthToken();
    if (!photo) {
      if (!c?.avatarConfig?.requested) {
        try {
          const r = await fetch('/api/agency/client/avatar-config', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
            body: JSON.stringify({ requested: true })
          }).then(x => x.json());
          if (r?.success && c) c.avatarConfig = r.avatarConfig;
        } catch {}
      }
      S.avatarMsg = 'Primero subí una foto de frente con «Subir foto».';
      render();
      return;
    }
    try {
      const r = await fetch('/api/agency/client/avatar-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
        body: JSON.stringify({ photoUrl: photo, enabled: true, requested: true, notifyRequest: true })
      }).then(x => x.json());
      if (!r?.success) throw new Error(r?.error || 'No se pudo avisar al equipo. Probá de nuevo.');
      if (c) c.avatarConfig = r.avatarConfig;
      S.avatarMsg = '🚀 Listo, tu Avatar quedó pedido y avisamos al equipo.';
    } catch (e) {
      S.avatarMsg = `⚠️ ${e.message}`;
    }
    render();
  }

  // ── Branding ──
  const BRANDING_RANGE = 'USD 200 – 600';
  async function askBranding() {
    if (!confirm('¿Querés que te pasemos un presupuesto de logo y branding personalizado? Te escribimos sin compromiso.')) return;
    try {
      await sendRequest('Pedido: logo y branding personalizado', `El cliente pidió presupuesto de logo y branding (valor de mercado de referencia ${BRANDING_RANGE}).`);
      alert('¡Listo! Te escribimos con el presupuesto.');
    } catch (e) {
      alert(e.message);
    }
  }

  // ── Dossier / Ficha ──
  function clientDossierForm(c) {
    const d = c?.nicheDossier || {};
    const val = (arr) => Array.isArray(arr) ? arr.join('\n') : String(arr || '');
    const inp = (id, label, ph, v) => `<label class="ksc-dossier-field"><strong>${label}</strong><textarea id="${id}" rows="2" placeholder="${ph}">${esc(v)}</textarea></label>`;
    return `<section class="ksc-card ksc-dossier-card">
      <div>
        <h3 class="ksc-card-title">Contanos sobre tu negocio</h3>
        <p class="ksc-card-desc">Con 3 o 4 respuestas reales tuyas armamos guiones que suenan 100% a vos.</p>
      </div>
      <div class="ksc-dossier-grid">
        ${inp('kscDosFreq', '1. ¿Qué te preguntan todos los días por WhatsApp o Instagram?', 'Ej: ¿Cuánto sale?, ¿hacen envíos?, ¿sirve para piel sensible?', val(d.frequentQuestions))}
        ${inp('kscDosPain', '2. ¿Qué problemas o frustraciones reales traen tus clientes?', 'Ej: Compran cosas que no les sirven, pierden tiempo...', val(d.painPoints))}
        ${inp('kscDosMistakes', '3. ¿Qué errores comunes o mitos ves en tu rubro?', 'Ej: Creen que más caro es mejor...', val(d.commonMistakes))}
        ${inp('kscDosDebate', '4. ¿Qué temas generan charla o debate con tu público?', 'Ej: ¿Preferís turno rápido o atención detallada?', val(d.debateTopics))}
        ${inp('kscDosNever', '5. ¿Qué cosas NUNCA querés que digamos o prometamos?', 'Ej: No prometer resultados mágicos...', val(d.voiceAndLimits?.neverSay))}
        ${inp('kscDosOffers', '6. ¿Qué servicios o productos querés destacar ahora?', 'Ej: Tratamiento facial de invierno, pack mensual...', val(d.priorityOffers))}
        ${inp('kscDosStories', '7. Contanos 2 o 3 historias reales de clientes (una por renglón, sin nombres)', 'Ej: Una clienta vino con la piel irritada por un producto de farmacia; en 3 sesiones…', val(d.realStories))}
      </div>
      <p class="ksc-muted">Las historias se cuentan en los videos tal cual las escribiste: no inventamos anécdotas.</p>
      <div class="ksc-dossier-foot">
        <button type="button" class="ksc-btn-primary" data-k="saveDossier">Guardar datos para mi contenido</button>
        <span id="kscDosStatus" class="ksc-muted">${d.clientCompletedAt ? '✅ Última actualización: ' + new Date(d.clientCompletedAt).toLocaleDateString('es-AR') : ''}</span>
      </div>
    </section>`;
  }
  async function saveClientDossier() {
    const status = $id('kscDosStatus');
    const tok = clientAuthToken();
    if (!tok) return;
    if (status) status.textContent = 'Guardando…';
    const body = {
      frequentQuestions: $id('kscDosFreq')?.value || '',
      painPoints: $id('kscDosPain')?.value || '',
      commonMistakes: $id('kscDosMistakes')?.value || '',
      debateTopics: $id('kscDosDebate')?.value || '',
      neverSay: $id('kscDosNever')?.value || '',
      priorityOffers: $id('kscDosOffers')?.value || '',
      realStories: $id('kscDosStories')?.value || ''
    };
    try {
      const res = await fetch('/api/agency/client/dossier', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify(body)
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo guardar');
      if (data() && json.dossier) data().nicheDossier = json.dossier;
      if (status) status.textContent = '✅ ¡Guardado! Ya lo usamos en tus próximos guiones.';
    } catch (e) {
      if (status) status.textContent = '❌ ' + (e.message || 'Error al guardar');
    }
  }

  function clientBusinessForm(c) {
    const b = c?.nicheDossier?.business || {};
    const offer = b.offer || {};
    const attends = b.attendsPublic === true ? 'si' : b.attendsPublic === false ? 'no' : '';
    const inp = (id, label, ph, v) => `<label class="ksc-dossier-field"><strong>${label}</strong><input id="${id}" placeholder="${ph}" value="${esc(v)}"></label>`;
    const ta = (id, label, ph, v) => `<label class="ksc-dossier-field"><strong>${label}</strong><textarea id="${id}" rows="2" placeholder="${ph}">${esc(v)}</textarea></label>`;
    const sel = (id, label, opts, v) => `<label class="ksc-dossier-field"><strong>${label}</strong><select id="${id}">${opts.map(o => `<option value="${o[0]}"${String(v || '') === o[0] ? ' selected' : ''}>${o[1]}</option>`).join('')}</select></label>`;
    return `<section class="ksc-card ksc-dossier-card">
      <div>
        <h3 class="ksc-card-title">Datos de tu negocio</h3>
        <p class="ksc-card-desc">Los usamos en los reels que lo necesitan (por ejemplo los que muestran el local o una oferta). En un consejo o un video divertido no los ponemos.</p>
      </div>
      <div class="ksc-dossier-grid">
        ${sel('kscBizKind', '¿Qué tipo de cuenta es?', [['', 'Elegí una opción'], ['local', 'Local comercial con atención al público'], ['marca_personal', 'Marca personal / Instagram personal'], ['domicilio', 'Servicio a domicilio'], ['online', 'Venta online / envíos']], b.kind)}
        ${sel('kscBizAttends', '¿Atendés al público en un lugar?', [['', '—'], ['si', 'Sí'], ['no', 'No']], attends)}
        ${inp('kscBizAddress', 'Dirección (solo si la gente puede ir)', 'Ej: Av. Rivadavia 1234, Caballito', b.address)}
        ${inp('kscBizHours', 'Días y horarios', 'Ej: Lun a Sáb de 9 a 20', b.hours)}
        ${inp('kscBizWhatsapp', 'WhatsApp o teléfono para consultas', 'Ej: 11 5555-5555', b.whatsapp)}
        ${inp('kscBizZone', '¿A qué zona llegás? (si vas a domicilio o hacés envíos)', 'Ej: Zona oeste / envíos a todo el país', b.zone)}
        ${ta('kscBizProducts', '¿Qué vendés? Productos o servicios estrella', 'Ej: Cortes, color y peinados de fiesta', b.products)}
        ${inp('kscBizPayments', 'Medios de pago', 'Ej: Efectivo, transferencia, Mercado Pago, 3 cuotas', b.payments)}
        ${ta('kscBizOffer', '¿Tenés una oferta esta semana?', 'Ej: 2x1 en lavado y brushing de lunes a miércoles', offer.text)}
        <label class="ksc-dossier-field"><strong>¿Hasta cuándo vale la oferta?</strong><input type="date" id="kscBizOfferUntil" value="${esc(offer.until)}"><span class="ksc-muted">Si no ponés fecha, la usamos 7 días. Vencida, no se publica.</span></label>
      </div>
      <div class="ksc-dossier-foot">
        <button type="button" class="ksc-btn-primary" data-k="saveBusiness">Guardar datos del negocio</button>
        <span id="kscBizStatus" class="ksc-muted">${b.updatedAt ? '✅ Última actualización: ' + new Date(b.updatedAt).toLocaleDateString('es-AR') : ''}</span>
      </div>
    </section>`;
  }
  async function saveClientBusiness() {
    const status = $id('kscBizStatus');
    const tok = clientAuthToken();
    if (!tok) return;
    if (status) status.textContent = 'Guardando…';
    const attends = $id('kscBizAttends')?.value || '';
    const body = {
      business: {
        kind: $id('kscBizKind')?.value || '',
        attendsPublic: attends === 'si' ? true : attends === 'no' ? false : null,
        address: $id('kscBizAddress')?.value || '',
        hours: $id('kscBizHours')?.value || '',
        whatsapp: $id('kscBizWhatsapp')?.value || '',
        zone: $id('kscBizZone')?.value || '',
        products: $id('kscBizProducts')?.value || '',
        payments: $id('kscBizPayments')?.value || '',
        offer: {
          text: $id('kscBizOffer')?.value || '',
          until: $id('kscBizOfferUntil')?.value || ''
        }
      }
    };
    try {
      const res = await fetch('/api/agency/client/dossier', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify(body)
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo guardar');
      if (data() && json.dossier) data().nicheDossier = json.dossier;
      if (status) status.textContent = '✅ ¡Guardado! Lo usamos en tus próximos reels.';
    } catch (e) {
      if (status) status.textContent = '❌ ' + (e.message || 'Error al guardar');
    }
  }

  // ── Cálculo de datos reales del cliente ──
  function computeStats(c) {
    const posts = Array.isArray(c?.posts) ? c.posts : [];
    const published = posts.filter(p => p.status === 'published');
    const scheduled = posts.filter(p => p.status !== 'published' && p.status !== 'cancelled' && p.status !== 'trashed');
    const upcoming = scheduled
      .filter(p => p.scheduledAt || p.status === 'pending_approval')
      .sort((a, b) => String(a.scheduledAt || '9999').localeCompare(String(b.scheduledAt || '9999')));

    const analytics = c?.igAnalytics || c?.instagramSnapshot?.insights || {};
    const acc = analytics.account || {};
    const followers = Number(acc.followers ?? c?.metrics?.followers ?? c?.instagramSnapshot?.followers ?? 0);
    const reach28d = Number(acc.reach28d ?? c?.metrics?.reachMonthly ?? 0);
    const views28d = Number(acc.views28d ?? 0);
    const profileViews = Number(acc.profileViews28d ?? 0);
    const interactions = Number(acc.totalInteractions28d ?? acc.accountsEngaged28d ?? 0);
    const postsTotal = Number(acc.mediaCount ?? c?.metrics?.igPostsTotal ?? c?.instagramSnapshot?.postsTotal ?? published.length);

    // Objetivos del mes
    const objs = Array.isArray(c?.objectives) ? c.objectives : [];
    let objDone = published.length;
    let objTarget = Number(c?.plan?.postsPerMonth || c?.monthlyTarget || 16);
    let objUnit = 'publicaciones';
    let objPct = Math.min(100, Math.round((objDone / Math.max(1, objTarget)) * 100));
    if (objs.length > 0) {
      const firstObj = objs[0];
      objDone = Number(firstObj.current || 0);
      objTarget = Math.max(1, Number(firstObj.target || 16));
      objUnit = firstObj.unit || 'publicaciones';
      objPct = Math.round(objs.reduce((sum, o) => sum + Math.min(100, Math.round(((o.current || 0) / Math.max(1, o.target)) * 100)), 0) / objs.length);
    }

    // Material (uploads)
    const uploads = (Array.isArray(c?.uploads) ? c.uploads : []).filter(u => !u?.trashed && u.status !== 'trashed');
    const isVideo = (u) => u.mediaType === 'video' || u.type === 'video' || /^video\//i.test(u.mimeType || '') || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u.url || u.mediaUrl || '');
    const videosCount = uploads.filter(isVideo).length;
    const photosCount = Math.max(0, uploads.length - videosCount);
    const folderIds = new Set();
    uploads.forEach(u => {
      if (u.groupId) folderIds.add(u.groupId);
      else if (u.category) folderIds.add('cat:' + u.category);
    });
    const foldersCount = folderIds.size || (uploads.length > 0 ? 1 : 0);

    return {
      posts, published, scheduled, upcoming,
      followers, reach28d, views28d, profileViews, interactions, postsTotal,
      objDone, objTarget, objUnit, objPct,
      videosCount, photosCount, foldersCount,
      avatarCount: countAvatarVideos(c)
    };
  }

  // ── Header (exacto al diseño Light + 5 pestañas) ──
  function renderHeader(c, st) {
    const first = firstNameOf(c);
    const init = initialsOf(c);
    const handle = String(c?.igHandle || '').replace(/^@/, '');
    const biz = String(c?.businessName || c?.plan?.name || '').trim();
    const pic = c?.profilePicUrl || c?.instagramSnapshot?.profilePicUrl || '';
    const connected = isIgConnected(c);
    const curRing = ringObj();

    const tabBtn = (id, label, badgeHtml = '') => {
      const active = S.tab === id;
      return `<button type="button" role="tab" aria-selected="${active ? 'true' : 'false'}" data-k="tab:${id}" class="ksc-tab${active ? ' is-active' : ''}">${label}${badgeHtml}</button>`;
    };

    return `<header class="ksc-header">
      <div class="ksc-header-inner">
        <div class="ksc-header-top">
          <div class="ksc-identity">
            <div class="ksc-avatar-ring" data-ksc-avring="1" style="background:${curRing.preview || DEFAULT_RING_CSS}">
              <div class="ksc-avatar-inner">${pic ? `<img src="${esc(pic)}" alt="${esc(first)}" onerror="this.remove()">` : `<span>${esc(init)}</span>`}</div>
            </div>
            <div class="ksc-identity-text">
              <h1 class="ksc-greeting">Hola, ${esc(first)}</h1>
              ${handle ? `<span class="ksc-handle">@${esc(handle)}</span>` : ''}
              ${biz ? `<span class="ksc-biz-badge">${esc(biz)}</span>` : ''}
            </div>
          </div>

          <div class="ksc-header-actions">
            <button type="button" data-k="${connected ? 'noop' : 'igconnect'}" data-tip="${connected ? 'Instagram conectado' : 'Conectar Instagram'}" title="${connected ? 'Instagram conectado' : 'Conectar Instagram'}" aria-label="${connected ? 'Instagram conectado' : 'Conectar Instagram'}" class="ksc-icon-tip ksc-conn-dot-btn">
              <span class="ksc-conn-dot${connected ? ' is-ok' : ' is-off'}" aria-hidden="true"></span>
            </button>
            <button type="button" data-k="openFicha" class="ksc-btn-ficha">
              <span class="material-symbols-outlined" aria-hidden="true">assignment</span>
              <span>Completar ficha</span>
            </button>
            <button type="button" data-k="upload" class="ksc-btn-upload">
              <span class="material-symbols-outlined" aria-hidden="true">cloud_upload</span>
              <span>Subir material</span>
            </button>
          </div>
        </div>

        <nav role="tablist" aria-label="Navegación del portal" class="ksc-tablist">
          ${tabBtn('resumen', 'Resumen')}
          ${tabBtn('material', 'Material & Avatar')}
          ${tabBtn('calendario', 'Calendario', ` <span class="ksc-tab-badge ksc-tab-badge--gold">${st.scheduled.length}</span>`)}
          ${tabBtn('publicados', 'Publicados', ` <span class="ksc-tab-badge ksc-tab-badge--green">${st.published.length}</span>`)}
          ${tabBtn('mimes', 'Mi mes')}
          ${tabBtn('extras', 'Módulos del plan')}
        </nav>
      </div>
    </header>`;
  }

  // ── Celular de Instagram en vivo + popup de estadísticas (idéntico al panel de admin) ──
  const ic = (name, cls = '') => `<span class="material-symbols-outlined ksx-ic${cls ? ' ' + cls : ''}" aria-hidden="true">${name}</span>`;
  const picOf = (c) => c?.profilePicUrl || c?.instagramSnapshot?.profilePicUrl || c?.igAnalytics?.account?.profilePicUrl || '';
  const nameOf = (c) => c?.businessName || c?.name || 'Tu marca';
  const handleOf = (c) => '@' + String(c?.igHandle || 'marca').replace(/^@/, '');
  const shortN = (n) => { n = Number(n || 0); return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1).replace('.0', '') + 'K' : fmtNum(n); };
  const DOW = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  function dayHs(iso) {
    if (!iso) return 'Sin fecha';
    const d = new Date(iso); if (isNaN(d)) return 'Sin fecha';
    const k = dayOf(iso), t = dayOf(new Date()), tm = dayOf(new Date(Date.now() + 86400000)), ye = dayOf(new Date(Date.now() - 86400000));
    const diff = (d - new Date()) / 86400000;
    const day = k === t ? 'Hoy' : k === tm ? 'Mañana' : k === ye ? 'Ayer' : (diff > 0 && diff < 6) ? DOW[d.getDay()] : d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
    return `${day} · ${hhmm(iso)} hs`;
  }
  function postThumb(p) {
    const fn = window.karenPostMediaHtml;
    const style = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block';
    if (fn) { try { return fn(p, { style }); } catch {} }
    const u = p.thumbnailUrl || p.mediaUrl || (p.mediaUrls || [])[0];
    return u ? `<img src="${esc(u)}" alt="" loading="lazy" style="${style}" onerror="this.remove()">` : '';
  }
  function postLikes(p) {
    const raw = p?.likes ?? p?.metrics?.likes;
    if (raw === null || raw === undefined || raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  function postHoverOverlay(p) {
    const likes = postLikes(p);
    const label = likes !== null ? shortN(likes) : 'Ver';
    const icon = likes !== null
      ? `<span class="material-symbols-outlined kst-heart" aria-hidden="true">favorite</span>`
      : `<span class="material-symbols-outlined" aria-hidden="true">open_in_new</span>`;
    return `<span class="kst-cell-hover" aria-hidden="true">${icon}<strong>${esc(label)}</strong></span>`;
  }
  function openIgPostModal(c, p) {
    if (!c || !p) return;
    let dlg = $id('ksdPostDialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'ksdPostDialog';
      dlg.className = 'kst-post-dlg';
      dlg.setAttribute('closedby', 'any');
      dlg.setAttribute('aria-labelledby', 'ksdPostDlgTitle');
      document.body.appendChild(dlg);
      dlg.addEventListener('close', () => {
        dlg.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} });
      });
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        const outside = (e) => {
          const r = dlg.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        let pressedOutside = false;
        dlg.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
        dlg.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) dlg.close(); });
      }
    }

    const urls = Array.isArray(p.mediaUrls) && p.mediaUrls.length
      ? p.mediaUrls.filter(Boolean)
      : (p.mediaUrl ? [p.mediaUrl] : []);
    const isVideo = p.type === 'reel' || p.type === 'video' || (urls[0] && window.karenIsVideoUrl?.(urls[0]));
    const isDirectVideo = urls[0] && /\.(mp4|mov|webm|m4v)(\?|$|#)/i.test(urls[0]);
    const poster = p.thumbnailUrl || '';
    const safeUrl = (u) => (/^(https?:\/\/|\/|data:image\/)/i.test(String(u || '').trim()) ? String(u).trim() : '');

    let mediaHtml = '';
    if (isVideo && isDirectVideo && safeUrl(urls[0])) {
      mediaHtml = `<video src="${esc(safeUrl(urls[0]))}"${safeUrl(poster) ? ` poster="${esc(safeUrl(poster))}"` : ''} controls playsinline preload="metadata"></video>`;
    } else if (urls.length > 1) {
      mediaHtml = `<img id="ksdPostSlideImg" src="${esc(safeUrl(urls[0]))}" alt="${esc(p.title || 'Publicación')}" referrerpolicy="no-referrer">
        <button type="button" class="kst-slide-btn prev" id="ksdPostPrev" aria-label="Imagen anterior">‹</button>
        <button type="button" class="kst-slide-btn next" id="ksdPostNext" aria-label="Siguiente imagen">›</button>
        <span class="kst-slide-count" id="ksdPostCount">1 / ${urls.length}</span>`;
    } else {
      const imgSrc = safeUrl(poster || urls[0]);
      mediaHtml = imgSrc
        ? `<img src="${esc(imgSrc)}" alt="${esc(p.title || 'Publicación')}" referrerpolicy="no-referrer">`
        : `<div class="kst-post-nomedia">${ic(isVideo ? 'movie' : 'image')}<span>Sin vista previa</span></div>`;
    }

    const numOrNull = (v) => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const statsList = [
      ['favorite', 'Me gusta', numOrNull(p.likes ?? p.metrics?.likes), 'pri'],
      ['chat_bubble', 'Comentarios', numOrNull(p.comments ?? p.metrics?.comments), ''],
      ['visibility', 'Vistas', numOrNull(p.views ?? p.metrics?.views), 'sec'],
      ['group', 'Alcance', numOrNull(p.reach), 'ter'],
      ['bookmark', 'Guardados', numOrNull(p.saved ?? p.saves), ''],
      ['share', 'Compartidos', numOrNull(p.shares), ''],
      ['touch_app', 'Interacciones', numOrNull(p.totalInteractions), ''],
      ['person_search', 'Visitas perfil', numOrNull(p.profileVisits), ''],
      ['person_add', 'Nuevos seg.', numOrNull(p.follows), '']
    ].filter(([, , val]) => val !== null);

    const avgWatch = numOrNull(p.avgWatchSec);
    if (avgWatch !== null && avgWatch > 0) {
      statsList.push(['schedule', 'Retención prom.', `${avgWatch.toFixed(1).replace('.', ',')} s`, '']);
    }

    const statsHtml = statsList.length === 0
      ? `<p class="kst-post-empty">Todavía no hay estadísticas sincronizadas para esta publicación.</p>`
      : `<div class="kst-post-stats">${statsList.map(([icon, label, val, tone]) =>
          `<div class="kst-pstat ${tone}"><span>${ic(icon)}<small>${esc(label)}</small></span><strong>${typeof val === 'number' ? fmtNum(val) : esc(val)}</strong></div>`
        ).join('')}</div>`;

    const updatedAt = p.metricsUpdatedAt || p.metrics?.collectedAt;
    const safeIgUrl = /^https?:\/\//i.test(String(p.igPostUrl || '').trim()) ? String(p.igPostUrl).trim() : '';
    const av = picOf(c) ? `<img src="${esc(picOf(c))}" alt="" referrerpolicy="no-referrer">` : esc(initialsOf(c));
    const caption = String(p.caption || '').trim();
    const titleText = String(p.title || caption.split('\n')[0] || 'Publicación').trim().slice(0, 80);

    dlg.innerHTML = `<div class="kst-post-shell">
      <div class="kst-post-media">${mediaHtml}</div>
      <div class="kst-post-side">
        <div class="kst-post-head">
          <div class="kst-post-author">
            <div class="ksx-av kst-post-av"><div>${av}</div></div>
            <div style="min-width:0">
              <strong>${esc(handleOf(c))}</strong>
              <small>${esc(typeLabel(p))} · ${esc(dayHs(p.publishedAt))}</small>
            </div>
          </div>
          <form method="dialog" style="margin:0"><button type="submit" class="kst-dlg-close" aria-label="Cerrar" autofocus>✕</button></form>
        </div>
        <div class="kst-post-body">
          <h1 id="ksdPostDlgTitle" class="kst-post-title">${esc(titleText)}</h1>
          ${caption ? `<p class="kst-post-cap">${esc(caption)}</p>` : ''}
          <div class="kst-post-sec">
            <div class="kst-post-sec-head">
              <strong>Estadísticas</strong>
              ${updatedAt ? `<small>Act. ${esc(dayHs(updatedAt))}</small>` : ''}
            </div>
            ${statsHtml}
          </div>
        </div>
        <div class="kst-post-foot">
          ${safeIgUrl ? `<a href="${esc(safeIgUrl)}" target="_blank" rel="noopener noreferrer" class="kst-post-iglink">${ic('open_in_new')}Ver en Instagram</a>` : '<span></span>'}
          <form method="dialog" style="margin:0"><button type="submit" class="kst-post-closebtn">Cerrar</button></form>
        </div>
      </div>
    </div>`;

    if (urls.length > 1) {
      let idx = 0;
      const img = dlg.querySelector('#ksdPostSlideImg');
      const cnt = dlg.querySelector('#ksdPostCount');
      const show = (next) => {
        idx = (next + urls.length) % urls.length;
        if (img) img.src = safeUrl(urls[idx]);
        if (cnt) cnt.textContent = `${idx + 1} / ${urls.length}`;
      };
      dlg.querySelector('#ksdPostPrev')?.addEventListener('click', () => show(idx - 1));
      dlg.querySelector('#ksdPostNext')?.addEventListener('click', () => show(idx + 1));
    }

    dlg.showModal();
  }

  function renderPhonePreview(c, st) {
    const snap = c?.instagramSnapshot || {};
    const analytics = c?.igAnalytics || snap.insights || {};
    const acc = analytics.account || {};
    const followers = Number(st?.followers ?? acc.followers ?? c?.metrics?.followers ?? snap.followers ?? 0);
    const pub = (c?.posts || []).filter(p => p.status === 'published').sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    const postsTotal = Number(acc.mediaCount ?? acc.postsTotal ?? c?.metrics?.igPostsTotal ?? snap.postsTotal ?? pub.length);
    const following = Number(acc.following ?? snap.following ?? 0);
    const av = picOf(c) ? `<img src="${esc(picOf(c))}" alt="" referrerpolicy="no-referrer">` : esc(initialsOf(c));
    const bio = snap.biography || snap.bio || c?.bio || '';
    const hl = (Array.isArray(snap.highlights) ? snap.highlights : []).filter(h => h && (h.title || h.name)).slice(0, 4);
    const HL_TONES = ['pri', 'sec', 'ter', 'pri'];
    const tones = ['a', 'b', 'c', 'd', 'e', 'f'];
    const cells = [];
    pub.slice(0, 9).forEach((p, i) => {
      const likes = postLikes(p);
      const aria = `${p.title || typeLabel(p)}${likes !== null ? ` — ${fmtNum(likes)} me gusta` : ''} (ver publicación y estadísticas)`;
      cells.push(`<button type="button" class="kst-cell t-${tones[i % 6]}" data-k="openIgPost:${esc(p.id)}" aria-label="${esc(aria)}">${postThumb(p)}<span class="kst-cell-ic">${ic(p.type === 'reel' ? 'movie' : typeLabel(p) === 'Carrusel' ? 'filter_none' : p.type === 'story' ? 'auto_stories' : 'image')}</span>${p.title ? `<span class="kst-cell-t">${esc(String(p.title).slice(0, 18))}</span>` : ''}${postHoverOverlay(p)}</button>`);
    });
    while (cells.length < 9) cells.push(`<div class="kst-cell t-${tones[cells.length % 6]}"></div>`);
    return `<aside class="kst-phone-wrap" aria-label="Instagram del cliente"><div class="kst-phone"><div class="kst-screen">
      <div class="kst-status"><span>9:41</span><span class="kst-notch" aria-hidden="true"></span><span>${ic('signal_cellular_alt')}${ic('battery_full')}</span></div>
      <div class="kst-ighead"><span class="kst-t12">${esc(handleOf(c).slice(1))}</span><span>${ic('add_box')}${ic('menu')}</span></div>
      <div class="kst-igprof"><div class="ksx-av kst-igav"><div>${av}</div></div>
        <div class="kst-igcounts"><div><strong>${shortN(postsTotal)}</strong><span>Posts</span></div><div><strong>${followers ? shortN(followers) : '—'}</strong><span>Seguid.</span></div><div><strong>${following ? shortN(following) : '—'}</strong><span>Seguidos</span></div></div></div>
      <div class="kst-igbio"><strong>${esc(nameOf(c))}${c?.city ? ` · ${esc(c.city)}` : ''}</strong>${bio ? `<p>${esc(String(bio).slice(0, 120))}</p>` : ''}</div>
      ${hl.length ? `<div class="kst-hls">${hl.map((h, i) => `<div><span class="kst-hl ${HL_TONES[i]}">${h.coverUrl ? `<img src="${esc(h.coverUrl)}" alt="" referrerpolicy="no-referrer">` : ic('auto_awesome')}</span><small>${esc(String(h.title || h.name).slice(0, 10))}</small></div>`).join('')}</div>` : ''}
      <div class="kst-grid">${cells.join('')}</div>
    </div></div></aside>`;
  }

  // ── Pestaña 1: RESUMEN (exacta al diseño) ──
  function renderResumen(c, st) {
    const avatarCfg = c?.avatarConfig || {};
    const avatarPhoto = avatarCfg.photoUrl || c?.profilePicUrl || c?.instagramSnapshot?.profilePicUrl || '';
    const nextPosts = st.upcoming.slice(0, 2);
    const curRing = ringObj();

    // Recomendación principal del equipo (real si existe)
    const recs = Array.isArray(c?.recommendations) ? c.recommendations : [];
    const topRec = recs[0];
    const recTitle = topRec?.title || 'Mejorá tus próximos videos';
    const recBody = topRec?.message || topRec?.description || 'Contanos qué te preguntan tus clientes para guiones a medida.';

    const upcomingHtml = nextPosts.length
      ? nextPosts.map(p => {
          const isApproval = p.status === 'pending_approval';
          const statusClass = isApproval ? 'is-approval' : 'is-sched';
          const statusLabel = isApproval ? 'Para aprobar' : 'Programado';
          const title = `${typeLabel(p)} · ${String(p.title || p.caption || 'Sin título').slice(0, 42)}`;
          return `<div class="ksc-upcoming-row">
            <div class="ksc-upcoming-meta">
              <span class="ksc-upcoming-status ${statusClass}">${statusLabel} · ${esc(relDay(p.scheduledAt))}</span>
              <p class="ksc-upcoming-title">${esc(title)}</p>
            </div>
            <button type="button" data-k="approve:${esc(p.id)}" data-tip="${isApproval ? 'Aprobar' : 'Reprogramar'}" title="${isApproval ? 'Aprobar' : 'Reprogramar'}" aria-label="${isApproval ? 'Aprobar publicación' : 'Reprogramar publicación'}" class="ksc-icon-tip ksc-circle-btn ${isApproval ? 'is-green' : 'is-neutral'}">
              <span class="material-symbols-outlined" aria-hidden="true">${isApproval ? 'check' : 'event'}</span>
            </button>
          </div>`;
        }).join('')
      : `<div class="ksc-upcoming-empty">Todavía no hay publicaciones programadas próximamente.</div>`;

    return `<div class="ksc-resumen">
      <!-- 1. Tira de 4 estadísticas clave -->
      <section class="ksc-kpi-grid" aria-label="Estadísticas clave">
        <div class="ksc-kpi-card">
          <span class="ksc-kpi-label">Seguidores</span>
          <div class="ksc-kpi-val-row">
            <span class="ksc-kpi-value">${fmtNum(st.followers)}</span>
            <span class="ksc-pill ksc-pill--muted">${fmtNum(st.postsTotal)} posts</span>
          </div>
        </div>
        <div class="ksc-kpi-card">
          <span class="ksc-kpi-label">Alcance (28 días)</span>
          <div class="ksc-kpi-val-row">
            <span class="ksc-kpi-value">${fmtNum(st.reach28d)}</span>
            <span class="ksc-pill ksc-pill--emerald">Activo</span>
          </div>
        </div>
        <div class="ksc-kpi-card">
          <span class="ksc-kpi-label">Vistas</span>
          <div class="ksc-kpi-val-row">
            <span class="ksc-kpi-value">${fmtNum(st.views28d)}</span>
            <span class="ksc-pill ksc-pill--gold">${fmtNum(st.profileViews)} perfil</span>
          </div>
        </div>
        <div class="ksc-kpi-card">
          <span class="ksc-kpi-label">Interacciones</span>
          <div class="ksc-kpi-val-row">
            <span class="ksc-kpi-value is-primary">${fmtNum(st.interactions)}</span>
            <span class="ksc-pill ksc-pill--magenta">28 días</span>
          </div>
        </div>
      </section>

      <!-- 2. Barra compacta de objetivos del mes -->
      <section class="ksc-obj-bar">
        <div class="ksc-obj-head">
          <div class="ksc-obj-left">
            <span class="material-symbols-outlined ksc-icon-primary" aria-hidden="true">flag</span>
            <strong>Objetivos del mes</strong>
            <span class="ksc-obj-sub">· ${fmtNum(st.objDone)} / ${fmtNum(st.objTarget)} ${esc(st.objUnit)}</span>
          </div>
          <div class="ksc-obj-right">
            <button type="button" data-k="newObjective" class="ksc-pill-btn">+ Nuevo objetivo</button>
            <button type="button" data-k="requestChange" class="ksc-pill-btn">Pedir cambio</button>
            <span class="ksc-pill ksc-pill--magenta">${st.objPct}%</span>
          </div>
        </div>
        <div class="ksc-progress-track" role="progressbar" aria-valuenow="${st.objPct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progreso de objetivos mensuales">
          <div class="ksc-progress-fill" style="width:${st.objPct}%"></div>
        </div>
      </section>

      <!-- 3. Bento de 3 columnas simétrico con el celular -->
      <div class="ksc-bento">
        <!-- Columna izquierda (5 cols) -->
        <div class="ksc-bento-col ksc-bento-left">
          <section class="ksc-card">
            <div class="ksc-card-head">
              <div class="ksc-card-title-wrap">
                <span class="material-symbols-outlined ksc-icon-primary" aria-hidden="true">face_retouching_natural</span>
                <h2 class="ksc-card-title">Tu Avatar Real</h2>
              </div>
              <span class="ksc-pill ksc-pill--emerald">${st.avatarCount} video${st.avatarCount === 1 ? '' : 's'} listo${st.avatarCount === 1 ? '' : 's'}</span>
            </div>
            <p class="ksc-card-desc">Subí una foto tuya de frente para generar clips cortos con ganchos virales y fondo de estudio.</p>
            ${S.avatarMsg ? `<div class="ksc-status-note">${esc(S.avatarMsg)}</div>` : ''}
            <div class="ksc-btn-pair">
              <label class="ksc-btn-soft">${avatarPhoto ? 'Cambiar foto' : 'Subir foto'}<input id="kscAvatarFile" type="file" accept="image/*" hidden></label>
              <button type="button" data-k="avatarAsk" class="ksc-btn-gradient">Pedir mis Avatares</button>
            </div>
          </section>

          <section class="ksc-card">
            <div class="ksc-card-head">
              <div class="ksc-card-title-wrap">
                <span class="material-symbols-outlined ksc-icon-gold" aria-hidden="true">calendar_month</span>
                <h2 class="ksc-card-title">Próximo en calendario</h2>
              </div>
              <button type="button" data-k="tab:calendario" class="ksc-link-btn">Ver todo →</button>
            </div>
            <div class="ksc-upcoming-list">${upcomingHtml}</div>
          </section>
        </div>

        <!-- Columna central (4 cols) -->
        <div class="ksc-bento-col ksc-bento-mid">
          <section class="ksc-card">
            <div class="ksc-card-head">
              <div class="ksc-card-title-wrap">
                <span class="material-symbols-outlined ksc-icon-gold" aria-hidden="true">photo_library</span>
                <h2 class="ksc-card-title">Tu Material</h2>
              </div>
              <button type="button" data-k="tab:material" class="ksc-link-btn">Abrir galería →</button>
            </div>
            <div class="ksc-mat-grid">
              <div class="ksc-mat-tile">
                <strong>${fmtNum(st.videosCount)}</strong>
                <span>Videos</span>
              </div>
              <div class="ksc-mat-tile">
                <strong>${fmtNum(st.photosCount)}</strong>
                <span>Fotos</span>
              </div>
              <div class="ksc-mat-tile is-accent">
                <strong>${fmtNum(st.foldersCount)}</strong>
                <span>Carpetas</span>
              </div>
            </div>
            <div class="ksc-mat-foot">
              <span>Subí fotos, videos o Drive</span>
              <button type="button" data-k="upload" data-tip="Abrir cargador" title="Abrir cargador" aria-label="Abrir cargador de archivos" class="ksc-icon-tip ksc-circle-btn is-primary">
                <span class="material-symbols-outlined" aria-hidden="true">upload_file</span>
              </button>
            </div>
          </section>

          <section class="ksc-card ksc-card--recs">
            <div class="ksc-card-head">
              <div class="ksc-card-title-wrap">
                <span class="material-symbols-outlined ksc-icon-primary" aria-hidden="true">campaign</span>
                <h2 class="ksc-card-title">Recomendaciones</h2>
              </div>
              <span class="ksc-pill ksc-pill--magenta">Equipo KS</span>
            </div>
            <div class="ksc-rec-stack">
              <button type="button" data-k="openFicha" class="ksc-rec-box is-warm">
                <strong>${esc(recTitle)}</strong>
                <p>${esc(recBody)}</p>
              </button>
              <button type="button" data-k="openRing" class="ksc-rec-box is-row">
                <div>
                  <strong>Mejorá tu foto de perfil</strong>
                  <span id="kscRingSub">${esc(curRing.name)} · Gratis</span>
                </div>
                <span class="material-symbols-outlined" aria-hidden="true">chevron_right</span>
              </button>
            </div>
          </section>
        </div>

        <!-- Columna derecha (3 cols): celular IG -->
        ${renderPhonePreview(c, st)}
      </div>
    </div>`;
  }

  // ── Pestaña 5: Módulos del plan ──
  function renderExtras(c) {
    const dmBadge = $id('clDmBtnBadge')?.textContent || '0';
    const comBadge = $id('clCommentsBtnBadge')?.textContent || '0';
    const canLogout = $id('logoutBtn') && !$id('logoutBtn').classList.contains('hidden');
    return `<div class="ksc-extras">
      <section class="ksc-card">
        <h2 class="ksc-extras-title">Módulos disponibles según tu plan</h2>
        <div class="ksc-modules-grid">
          <div class="ksc-module-card">
            <div>
              <h3>Mensajes Directos (DM)</h3>
              <p>Bandeja ordenada y respuestas preparadas.</p>
            </div>
            <button type="button" data-k="openDms" class="ksc-module-btn">Abrir panel${Number(dmBadge) > 0 ? ` (${esc(dmBadge)})` : ''} →</button>
          </div>
          <div class="ksc-module-card">
            <div>
              <h3>Comentarios en Instagram</h3>
              <p>Lectura y respuestas automáticas.</p>
            </div>
            <button type="button" data-k="openComments" class="ksc-module-btn">Abrir panel${Number(comBadge) > 0 ? ` (${esc(comBadge)})` : ''} →</button>
          </div>
          <div class="ksc-module-card">
            <div>
              <h3>Foto de perfil con aro</h3>
              <p>Personalizá tu foto de perfil con aro de color.</p>
            </div>
            <button type="button" data-k="openRing" class="ksc-module-btn">Editar foto →</button>
          </div>
          <div class="ksc-module-card">
            <div>
              <h3>Logo y branding</h3>
              <p>Identidad visual completa (${BRANDING_RANGE}).</p>
            </div>
            <button type="button" data-k="branding" class="ksc-module-btn">Pedir presupuesto →</button>
          </div>
          <div class="ksc-module-card">
            <div>
              <h3>Mi Instagram</h3>
              <p>Tu acceso va cifrado y solo se usa para tu cuenta.</p>
            </div>
            <button type="button" data-k="igaccess" class="ksc-module-btn">Configurar →</button>
          </div>
          <div class="ksc-module-card">
            <div>
              <h3>Referí y ganá</h3>
              <p>Traé otro negocio y los dos suman reels extra.</p>
            </div>
            <button type="button" data-k="tab:mimes" class="ksc-module-btn">Ver mi link →</button>
          </div>
          <div class="ksc-module-card">
            <div>
              <h3>Soporte</h3>
              <p>Escribinos si necesitás ayuda con tu cuenta.</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" data-k="support" class="ksc-module-btn">Ir a soporte →</button>
              ${canLogout ? `<button type="button" data-k="logout" class="ksc-module-btn">Salir</button>` : ''}
            </div>
            <button type="button" data-k="pause" style="background:none;border:0;padding:0;margin-top:8px;font-size:11px;color:inherit;opacity:.6;text-decoration:underline;cursor:pointer;text-align:left">Pausar o dar de baja</button>
          </div>
        </div>
      </section>
      ${clientBusinessForm(c)}
      ${clientDossierForm(c)}
    </div>`;
  }

  function placeAvatarCard(on) {
    let host = $id('kscAvatarHost');
    const gallery = $id('clientGallerySection');
    if (!on || !gallery || S.tab !== 'material') { host?.remove(); return; }
    if (!host) {
      host = document.createElement('div');
      host.id = 'kscAvatarHost';
      host.style.cssText = 'margin-bottom:16px';
    }
    if (gallery.firstElementChild !== host) gallery.prepend(host);
    host.innerHTML = avatarCardInGallery(data());
  }

  function render() {
    const app = $id('kscApp');
    const dash = $id('dashSection');
    const c = data();
    const on = Boolean(c && dash && !dash.classList.contains('hidden'));
    document.body.classList.toggle('ksc-on', on);
    document.body.classList.toggle('ksc-desk', on);
    if (!app) return;
    if (!on) {
      app.innerHTML = '';
      placeAvatarCard(false);
      return;
    }
    if (!VALID_TABS.includes(S.tab)) S.tab = TAB_FOR[S.tab] || 'resumen';
    dash.dataset.mobileTab = 'all';
    dash.dataset.ksc = S.tab;

    const st = computeStats(c);
    const bodyHtml = S.tab === 'resumen'
      ? renderResumen(c, st)
      : S.tab === 'extras'
        ? renderExtras(c)
        : '';

    app.innerHTML = `<div class="ksc-shell">
      <div class="ksc-ambient" aria-hidden="true"></div>
      ${renderHeader(c, st)}
      <main id="kscBody" class="ksc-main">${bodyHtml}</main>
    </div>`;
    placeAvatarCard(true);
  }

  function setTab(k, then) {
    const mapped = TAB_FOR[k] || (VALID_TABS.includes(k) ? k : 'resumen');
    S.tab = mapped;
    render();
    if (mapped === 'mimes' && typeof window.loadClientMonthlyReport === 'function') window.loadClientMonthlyReport();
    window.scrollTo({ top: 0 });
    if (then) setTimeout(then, 80);
  }

  const ACTIONS = {
    tab: (v) => setTab(v),
    feed: (v) => { S.feed = v; render(); },
    upload: () => $id('openClientUploadBtn')?.click(),
    approve: (v) => { if (typeof window.openClientPostDetail === 'function') window.openClientPostDetail(v); },
    openIgPost: (v) => {
      const c = data();
      const p = (c?.posts || []).find(x => String(x.id) === String(v));
      if (c && p) openIgPostModal(c, p);
    },
    igconnect: () => $id('igConnectChip')?.click(),
    igaccess: () => $id('igAccessChip')?.click(),
    openDms: () => $id('openClientDmBtn')?.click(),
    openComments: () => $id('openClientCommentsBtn')?.click(),
    support: () => { location.href = '/soporte'; },
    logout: () => $id('logoutBtn')?.click(),
    pause: () => { if (typeof window.openClientPauseDialog === 'function') window.openClientPauseDialog(); },
    openRing: () => openRingModal(),
    closeRing: () => $id('kscRingDialog')?.close(),
    ring: (v) => { if (S.ringBusy) return; S.ring = v; updateRingPreviewChrome(); drawRing({ force: true }); },
    ringDownload: () => ringDownload(),
    ringSave: () => ringSave(),
    ringReset: () => ringReset(),
    ringAsk: () => askRing(),
    newObjective: () => openQuickModal('objective'),
    requestChange: () => openQuickModal('change'),
    closeQuick: () => $id('kscQuickDialog')?.close(),
    avatarAsk: () => askAvatar(),
    branding: () => askBranding(),
    openFicha: () => typeof window.openClientOnboardingModal === 'function' ? window.openClientOnboardingModal({ force: true }) : setTab('extras'),
    saveDossier: () => saveClientDossier(),
    saveBusiness: () => saveClientBusiness(),
    noop: () => {}
  };

  function init() {
    if (!$id('dashSection')) return setTimeout(init, 200);
    if (!$id('kscApp')) {
      const app = document.createElement('div');
      app.id = 'kscApp';
      document.body.prepend(app);

      document.addEventListener('click', (e) => {
        if (!e.target.closest('#kscApp, #kscAvatarHost, #kscRingDialog, #kscQuickDialog')) return;
        const el = e.target.closest('[data-k]');
        if (!el) return;
        e.preventDefault();
        const [a, ...rest] = el.dataset.k.split(':');
        ACTIONS[a]?.(rest.join(':'));
      });

      document.addEventListener('input', (e) => {
        if (e.target.id === 'kscRingZoom') {
          S.ringZoom = Number(e.target.value) || 100;
          const lbl = $id('kscRingZoomVal'); if (lbl) lbl.textContent = `${S.ringZoom}%`;
          drawRing({ force: true, skipLoad: true });
        } else if (e.target.id === 'kscRingY') {
          S.ringY = Number(e.target.value) || 0;
          drawRing({ force: true, skipLoad: true });
        }
      });

      document.addEventListener('change', async (e) => {
        if ((e.target.id === 'kscAvatarFile' || e.target.id === 'kscAvatarFileGallery') && e.target.files?.[0]) {
          const f = e.target.files[0];
          e.target.value = '';
          return saveAvatarPhoto(f);
        }
        if (e.target.id === 'kscRingSig') {
          S.ringSig = Boolean(e.target.checked);
          drawRing({ force: true, skipLoad: true });
          return;
        }
        if (e.target.id !== 'kscRingFile' || !e.target.files?.[0]) return;
        const file = e.target.files[0];
        e.target.value = '';
        if (!/^image\//i.test(file.type || '')) {
          setRingMsg('Elegí un archivo de imagen (JPG, PNG o WebP).');
          return;
        }
        const fseq = ++ringFileSeq;
        ringDrawSeq++;
        const objUrl = URL.createObjectURL(file);
        try {
          const img = await window.KSTemplates.loadImage(objUrl);
          if (fseq !== ringFileSeq) {
            try { URL.revokeObjectURL(objUrl); } catch {}
            return;
          }
          revokeRingBlob();
          S.ringBlobUrl = objUrl;
          S.ringImg = img;
          S.ringCustom = true;
          S.ringTried = true;
          S.ringZoom = 100;
          S.ringY = 0;
          S.ringMsg = 'Foto lista. Elegí el aro y tocá «Descargar» o «Usar en mi perfil».';
          openRingModal();
        } catch {
          try { URL.revokeObjectURL(objUrl); } catch {}
          if (fseq === ringFileSeq) setRingMsg('No se pudo abrir esa foto.');
        }
      });
    }

    window.setClientMobileTab = (tab) => setTab(TAB_FOR[tab] || 'resumen');

    const orig = typeof renderDashboard === 'function' ? renderDashboard : null;
    if (orig && !orig.__ksc) {
      const w = function () {
        const r = orig.apply(this, arguments);
        try { render(); } catch (e) { console.warn('[portal]', e); }
        return r;
      };
      w.__ksc = true;
      window.renderDashboard = w;
    }

    setInterval(() => {
      const dash = $id('dashSection');
      const on = Boolean(data() && dash && !dash.classList.contains('hidden'));
      if (on !== document.body.classList.contains('ksc-on') || (on && !$id('kscBody'))) render();
    }, 1000);

    render();
  }

  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
