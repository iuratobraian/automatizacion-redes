// 💬 Chat Flotante del Equipo de IAs — Estilo WhatsApp oscuro (Studio KS).
// Popup en la esquina inferior derecha con 3 salas: General · Fábrica de Reels · Cerebro (G&C).
// Orden cronológico limpio (más nuevo abajo), fotos reales de cada IA, auto-aprendizaje continuo.
(function () {
  'use strict';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = iso => {
    try { return new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }); }
    catch { return ''; }
  };
  const initials = n => String(n || 'IA').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('');
  const inFactory = () => /fabrica/i.test(location.pathname || '') || Boolean(window.__reelsFactory);
  const getParentChat = () => {
    try {
      if (window.parent && window.parent !== window && window.parent.KSTeamChat) {
        return window.parent.KSTeamChat;
      }
    } catch {}
    return null;
  };
  const isEmbeddedHost = () => {
    try {
      if (new URLSearchParams(location.search).get('embedded') === '1') return true;
    } catch {}
    try {
      if (window.parent && window.parent !== window) {
        return Boolean(window.parent.KSTeamChat || window.parent.document?.getElementById('fabricaReelsFrame'));
      }
    } catch {}
    return false;
  };

  const ROOMS = [
    { id: 'sector', label: 'Encargado', sub: 'Chat directo con el encargado del sector' },
    { id: 'general', label: 'General', sub: 'Equipo completo · Aprendizaje continuo' },
    { id: 'fabrica', label: 'Fábrica', sub: 'Producción en vivo · Guion, edición y calidad' },
    { id: 'cerebro', label: 'Cerebro', sub: 'Supervisión de Gemini y Claude' }
  ];

  const SECTOR_CACHE = {};
  const SECTOR_LOGS_KEY = 'ks_sector_chat_logs_v1';
  function loadSectorLogs() {
    try { return JSON.parse(localStorage.getItem(SECTOR_LOGS_KEY) || '{}') || {}; } catch { return {}; }
  }
  function saveSectorLogs(logs) {
    try { localStorage.setItem(SECTOR_LOGS_KEY, JSON.stringify(logs)); } catch {}
  }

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
    return r.json().catch(() => ({ success: false }));
  }

  const S = {
    open: false,
    room: inFactory() ? 'fabrica' : 'sector',
    sector: 'inicio',
    clientId: '',
    clientName: '',
    sectorLogs: loadSectorLogs(),
    messages: [],
    counts: { sector: 0, general: 0, fabrica: 0, cerebro: 0 },
    brainRules: [],
    lastSeenId: '',
    unread: 0,
    sending: false,
    pollTimer: null
  };

  function currentManager() {
    return SECTOR_CACHE[S.sector] || {
      sector: S.sector,
      label: S.sector.charAt(0).toUpperCase() + S.sector.slice(1),
      name: 'Encargado IA',
      role: 'Especialista del sector',
      color: '#FDBA54',
      photo: '/agency-assets/team/gemini-boss.webp',
      quickActions: [{ id: 'sector_summary', label: '📊 Resumen de hoy' }]
    };
  }
  function sectorLogKey() {
    return `${S.sector}:${S.clientId || 'global'}`;
  }
  async function loadSectorsDirectory() {
    try {
      const res = await apiReq('/api/agency/admin/team-chat/sectors');
      if (res?.success && res.sectors) {
        Object.assign(SECTOR_CACHE, res.sectors);
        renderSectorBar();
        render();
      }
    } catch {}
  }
  function renderSectorBar() {
    const mount = document.getElementById('ksSectorBarMount');
    if (!mount) return;
    const mgr = currentManager();
    const who = S.clientName ? ` · ${S.clientName}` : '';
    const av = mgr.photo
      ? `<img src="${esc(mgr.photo)}" alt="${esc(mgr.name)}" style="width:24px;height:24px;border-radius:50%;object-fit:cover;border:1.5px solid ${esc(mgr.color || '#FDBA54')};flex:0 0 auto" />`
      : `<span style="width:24px;height:24px;border-radius:50%;background:${esc(mgr.color || '#FDBA54')};color:#0b1020;font-size:10px;font-weight:800;display:grid;place-items:center">${esc(initials(mgr.name))}</span>`;
    mount.innerHTML = `<button type="button" id="ksSectorChatBtn" style="display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px 0 6px;border-radius:999px;border:1px solid rgba(245,185,66,0.42);background:var(--ks-card);color:var(--ks-text);font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,0.08);transition:transform .12s ease,border-color .12s ease" title="Hablar con el encargado de ${esc(mgr.label)}${esc(who)} y pedir cambios directo desde acá">
      ${av}
      <span>Hablar con ${esc(mgr.name)}</span>
      <span style="font-size:11px;font-weight:600;color:var(--ks-text-muted);padding-left:6px;border-left:1px solid rgba(var(--ks-ink-rgb),0.14)">${esc(mgr.label)}</span>
      <span style="width:8px;height:8px;border-radius:50%;background:#34D399;box-shadow:0 0 0 3px rgba(52,211,153,.2)"></span>
    </button>`;
    const btn = mount.querySelector('#ksSectorChatBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        S.room = 'sector';
        S.open = true;
        S.unread = 0;
        S.forceScroll = true;
        render();
        syncWidgetPosition();
        setTimeout(() => popInputFocus(), 80);
      });
    }
  }
  function popInputFocus() {
    try { document.getElementById('kswInput')?.focus(); } catch {}
  }

  const css = `
  .ksw-fab{position:fixed;right:var(--ksw-right,16px);bottom:var(--ksw-fab-bottom,20px);z-index:9990;display:inline-flex;align-items:center;gap:9px;height:48px;padding:0 16px;border-radius:999px;border:1px solid rgba(253,186,84,.45);background:linear-gradient(135deg,#0C1322,#141B2B);color:#DCE2F7;font-family:"Commissioner",system-ui,sans-serif;font-size:13.5px;font-weight:700;cursor:pointer;box-shadow:0 12px 32px rgba(0,0,0,.48);transition:transform .14s ease,border-color .14s ease,bottom .18s ease}
  .ksw-fab:hover{transform:translateY(-2px);border-color:#FDBA54}
  .ksw-fab-dot{width:10px;height:10px;border-radius:50%;background:#34D399;box-shadow:0 0 0 3px rgba(52,211,153,.22)}
  .ksw-badge{min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:#25D366;color:#052E16;font-size:11px;font-weight:800;display:inline-flex;align-items:center;justify-content:center}
  .ksw-popup{position:fixed;right:var(--ksw-right,16px);bottom:var(--ksw-pop-bottom,78px);z-index:9991;width:min(410px,calc(100vw - 24px));height:min(600px,calc(100vh - var(--ksw-pop-bottom,78px) - 18px));display:flex;flex-direction:column;border-radius:16px;overflow:hidden;border:1px solid #323949;background:#0b141a;color:#e9edef;box-shadow:0 24px 70px rgba(0,0,0,.65);font-family:"Commissioner",system-ui,-apple-system,sans-serif;transition:bottom .18s ease}
  .ksw-popup[hidden]{display:none!important}
  .ksw-head{background:#141B2B;border-bottom:1px solid #323949;padding:11px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px}
  .ksw-head-l{display:flex;align-items:center;gap:10px;min-width:0}
  .ksw-h-icon{width:38px;height:38px;border-radius:50%;background:#D99B38;color:#452B00;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0}
  .ksw-head strong{display:block;font-size:14px;color:#DCE2F7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ksw-head small{display:block;font-size:11px;color:#34D399}
  .ksw-h-btn{border:1px solid #323949;background:#191F2F;color:#DCE2F7;border-radius:8px;height:30px;padding:0 10px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
  .ksw-h-btn:hover{border-color:#FDBA54}
  .ksw-rooms{display:flex;gap:4px;padding:6px 10px;background:#101725;border-bottom:1px solid #263042}
  .ksw-room{flex:1;border:1px solid transparent;background:transparent;color:#aebac1;border-radius:8px;padding:6px 6px;font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:4px;transition:all .12s ease}
  .ksw-room:hover{color:#DCE2F7;background:rgba(255,255,255,.04)}
  .ksw-room.is-active{background:#1F2A3E;border-color:rgba(253,186,84,.45);color:#FDBA54}
  .ksw-room-n{font-size:9.5px;padding:1px 5px;border-radius:999px;background:rgba(255,255,255,.08);color:#DCE2F7}
  .ksw-room.is-active .ksw-room-n{background:rgba(253,186,84,.22);color:#FDBA54}
  .ksw-body{flex:1;overflow-y:auto;padding:12px 12px 10px;display:flex;flex-direction:column;gap:9px;background:radial-gradient(circle at 20% 0%,rgba(253,186,84,.05),transparent 45%),#0b141a}
  .ksw-brain-box{background:#141B2B;border:1px solid rgba(253,186,84,.28);border-radius:10px;padding:9px 11px;font-size:11.5px;color:#DCE2F7;margin-bottom:2px}
  .ksw-brain-box strong{display:block;color:#FDBA54;font-size:11px;text-transform:uppercase;letter-spacing:.04em;margin-bottom:5px}
  .ksw-brain-box ul{margin:0;padding-left:16px;display:flex;flex-direction:column;gap:4px;color:#cfd7ec;line-height:1.35}
  .ksw-row{display:flex;align-items:flex-end;gap:7px;max-width:92%}
  .ksw-row.me{align-self:flex-end;flex-direction:row-reverse}
  .ksw-av{width:28px;height:28px;border-radius:50%;object-fit:cover;flex-shrink:0;background:#232A3A;color:#FDBA54;font-size:10.5px;font-weight:700;display:flex;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.12)}
  .ksw-bub{background:#1f2c34;border:1px solid rgba(255,255,255,.05);border-radius:12px 12px 12px 4px;padding:7px 10px 6px;font-size:12.5px;line-height:1.42;color:#e9edef;word-break:break-word}
  .ksw-row.me .ksw-bub{background:#005c4b;border-radius:12px 12px 4px 12px;color:#e9edef}
  .ksw-meta{display:flex;align-items:center;gap:6px;margin-bottom:3px;flex-wrap:wrap}
  .ksw-name{font-size:11.5px;font-weight:700}
  .ksw-role{font-size:10px;color:#aebac1}
  .ksw-tag{font-size:9.5px;padding:1px 6px;border-radius:999px;background:rgba(253,186,84,.16);color:#FDBA54;font-weight:700;text-transform:uppercase}
  .ksw-time{display:block;text-align:right;font-size:9.5px;color:rgba(233,237,239,.62);margin-top:3px}
  .ksw-empty{margin:auto;text-align:center;color:#aebac1;font-size:12.5px;line-height:1.5;padding:18px}
  .ksw-quick{display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px;background:#101725;border-bottom:1px solid #263042}
  .ksw-qbtn{border:1px solid rgba(253,186,84,.36);background:rgba(253,186,84,.1);color:#FDBA54;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap}
  .ksw-qbtn:hover{background:rgba(253,186,84,.22)}
  .ksw-foot{background:#141B2B;border-top:1px solid #323949;padding:8px 10px;display:flex;gap:8px;align-items:center}
  .ksw-input{flex:1;height:38px;border-radius:999px;border:1px solid #323949;background:#232A3A;color:#DCE2F7;padding:0 14px;font:inherit;font-size:12.5px;outline:none}
  .ksw-input:focus{border-color:#FDBA54}
  .ksw-send{width:38px;height:38px;border-radius:50%;border:0;background:#25D366;color:#052E16;font-size:16px;font-weight:900;cursor:pointer;flex-shrink:0}
  .ksw-send:disabled{opacity:.5;cursor:wait}
  `;

  function ensureCss() {
    if (document.getElementById('ksTeamChatCss')) return;
    const st = document.createElement('style');
    st.id = 'ksTeamChatCss';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function render() {
    const fab = document.getElementById('ksWspFab');
    const pop = document.getElementById('ksWspPopup');
    if (!fab || !pop) return;
    fab.innerHTML = `<span class="ksw-fab-dot"></span><span>Equipo IA</span>${S.unread > 0 && !S.open ? `<span class="ksw-badge">${S.unread > 99 ? '99+' : S.unread}</span>` : ''}`;
    pop.hidden = !S.open;

    const meta = ROOMS.find(r => r.id === S.room) || ROOMS[0];
    const mgr = currentManager();
    const titleEl = pop.querySelector('#kswRoomTitle');
    const subEl = pop.querySelector('#kswRoomSub');
    const iconEl = pop.querySelector('#kswHeadIcon');
    const inpEl = pop.querySelector('#kswInput');
    const quickEl = pop.querySelector('#kswQuickBar');
    if (S.room === 'sector') {
      if (titleEl) titleEl.textContent = `${mgr.name} · ${mgr.label}`;
      if (subEl) subEl.textContent = `● ${mgr.role}${S.clientName ? ' · ' + S.clientName : ''}`;
      if (iconEl) iconEl.innerHTML = mgr.photo ? `<img src="${esc(mgr.photo)}" alt="${esc(mgr.name)}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;display:block" />` : esc(initials(mgr.name));
      if (inpEl) inpEl.placeholder = `Escribile a ${mgr.name} para consultar o cambiar algo…`;
      if (quickEl) {
        const qa = Array.isArray(mgr.quickActions) ? mgr.quickActions : [];
        quickEl.hidden = !qa.length;
        quickEl.innerHTML = qa.map(a => `<button type="button" class="ksw-qbtn" data-ksw-action="${esc(a.id)}">${esc(a.label)}</button>`).join('');
        quickEl.querySelectorAll('[data-ksw-action]').forEach(btn => {
          btn.addEventListener('click', () => sendSectorAction(btn.getAttribute('data-ksw-action')));
        });
      }
    } else {
      if (titleEl) titleEl.textContent = `Equipo IA · ${meta.label}`;
      if (subEl) subEl.textContent = `● ${meta.sub}`;
      if (iconEl) iconEl.textContent = 'KS';
      if (inpEl) inpEl.placeholder = 'Escribile al equipo…';
      if (quickEl) { quickEl.hidden = true; quickEl.innerHTML = ''; }
    }

    pop.querySelectorAll('[data-ksw-room]').forEach(btn => {
      const id = btn.getAttribute('data-ksw-room');
      const count = id === 'sector' ? (S.sectorLogs[sectorLogKey()] || []).length : (S.counts[id] || 0);
      btn.classList.toggle('is-active', id === S.room);
      const badge = btn.querySelector('.ksw-room-n');
      if (badge) badge.textContent = String(count);
    });

    const sendBtn = pop.querySelector('#kswSendBtn');
    if (sendBtn) sendBtn.disabled = S.sending;

    const body = pop.querySelector('#kswBody');
    if (!body) return;
    const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 90;

    if (S.room === 'sector') {
      const logs = S.sectorLogs[sectorLogKey()] || [];
      if (!logs.length) {
        body.innerHTML = `<div class="ksw-empty">Hola, soy <strong>${esc(mgr.name)}</strong> (${esc(mgr.role)}).<br>Estoy a cargo de <strong>${esc(mgr.label)}${S.clientName ? ' · ' + esc(S.clientName) : ''}</strong>.<br><br>Escribime lo que necesites o usá los botones de arriba para pedir cambios directo desde acá.</div>`;
        return;
      }
      body.innerHTML = logs.map(m => {
        const isMe = m.fromId === 'owner';
        const av = isMe ? '' : (m.photo
          ? `<img class="ksw-av" src="${esc(m.photo)}" alt="${esc(m.name)}" loading="lazy" />`
          : `<span class="ksw-av">${esc(initials(m.name))}</span>`);
        return `<div class="ksw-row ${isMe ? 'me' : ''}">
          ${av}
          <div class="ksw-bub">
            ${isMe ? '' : `<div class="ksw-meta"><span class="ksw-name" style="color:${esc(m.color || '#FDBA54')}">${esc(m.name)}</span></div>`}
            <div>${esc(m.text)}</div>
            <span class="ksw-time">${esc(fmtTime(m.at))}</span>
          </div>
        </div>`;
      }).join('');
      if (nearBottom || body.dataset.lastRoom !== `sector:${sectorLogKey()}` || S.forceScroll) {
        S.forceScroll = false;
        body.dataset.lastRoom = `sector:${sectorLogKey()}`;
        body.scrollTop = body.scrollHeight;
      }
      return;
    }

    let brainHtml = '';
    if (S.room === 'cerebro' && S.brainRules.length) {
      brainHtml = `<div class="ksw-brain-box">
        <strong>🧠 Reglas activas del Cerebro (Gemini + Claude)</strong>
        <ul>${S.brainRules.slice(0, 6).map(r => `<li>${esc(r.rule)}</li>`).join('')}</ul>
      </div>`;
    }

    if (!S.messages.length) {
      const emptyMsg = S.room === 'fabrica'
        ? 'Cuando el equipo arma reels, acá ves cada paso y la charla post-producción en burbujas limpias.'
        : S.room === 'cerebro'
          ? 'Gemini y Claude supervisan acá cada aprendizaje y guardan reglas para bajar fallas.'
          : 'El equipo conversa solo cada 2 horas y cada vez que llegan tendencias virales.';
      body.innerHTML = `${brainHtml}<div class="ksw-empty">${emptyMsg}</div>`;
      return;
    }

    body.innerHTML = brainHtml + S.messages.map(m => {
      const isMe = m.fromId === 'owner';
      const av = isMe ? '' : (m.photo
        ? `<img class="ksw-av" src="${esc(m.photo)}" alt="${esc(m.name)}" loading="lazy" />`
        : `<span class="ksw-av">${esc(initials(m.name))}</span>`);
      return `
        <div class="ksw-row ${isMe ? 'me' : ''}">
          ${av}
          <div class="ksw-bub">
            ${isMe ? '' : `<div class="ksw-meta">
              <span class="ksw-name" style="color:${esc(m.color || '#FDBA54')}">${esc(m.name)}</span>
              ${m.role ? `<span class="ksw-role">${esc(m.role)}</span>` : ''}
              ${m.tag && m.tag !== 'general' ? `<span class="ksw-tag">${esc(m.tag)}</span>` : ''}
            </div>`}
            <div>${esc(m.text)}</div>
            <span class="ksw-time">${esc(fmtTime(m.at))}</span>
          </div>
        </div>`;
    }).join('');
    if (nearBottom || body.dataset.lastRoom !== S.room || S.forceScroll) {
      S.forceScroll = false;
      body.dataset.lastRoom = S.room;
      body.scrollTop = body.scrollHeight;
      requestAnimationFrame(() => { body.scrollTop = body.scrollHeight; });
    }
  }

  async function refresh() {
    if (S.room === 'sector') { render(); return; }
    try {
      const res = await apiReq(`/api/agency/admin/team-chat?room=${encodeURIComponent(S.room)}&limit=60`);
      if (res?.success && Array.isArray(res.messages)) {
        const prevLast = S.messages[S.messages.length - 1]?.id || '';
        S.messages = res.messages;
        if (res.counts) S.counts = res.counts;
        if (Array.isArray(res.brainRules)) S.brainRules = res.brainRules;
        const newLast = S.messages[S.messages.length - 1]?.id || '';
        if (S.open) {
          S.lastSeenId = newLast;
          S.unread = 0;
        } else if (newLast && newLast !== prevLast) {
          const idx = S.messages.findIndex(x => x.id === S.lastSeenId);
          S.unread = idx >= 0 ? Math.max(0, S.messages.length - 1 - idx) : S.messages.length;
        }
        render();
      }
    } catch {}
  }

  function setRoom(room) {
    if (!ROOMS.some(r => r.id === room)) return;
    S.room = room;
    S.messages = [];
    S.forceScroll = true;
    render();
    loadSectorsDirectory();
    refresh();
  }

  async function sendSectorMessage({ text = '', action = '' } = {}) {
    if ((!text && !action) || S.sending) return;
    const mgr = currentManager();
    const key = sectorLogKey();
    S.sectorLogs[key] = Array.isArray(S.sectorLogs[key]) ? S.sectorLogs[key] : [];
    const labelText = text || (mgr.quickActions || []).find(a => a.id === action)?.label || action;
    S.sectorLogs[key].push({ fromId: 'owner', name: 'Vos', text: labelText, at: new Date().toISOString() });
    S.sectorLogs[key] = S.sectorLogs[key].slice(-40);
    saveSectorLogs(S.sectorLogs);
    S.sending = true;
    S.forceScroll = true;
    render();
    try {
      const res = await apiReq('/api/agency/admin/team-chat/sector', {
        method: 'POST',
        body: JSON.stringify({ sector: S.sector, clientId: S.clientId, text, action })
      });
      const replyTxt = res?.reply || res?.error || 'No pude responder ahora, probá de nuevo en un segundo.';
      const m = res?.manager || mgr;
      S.sectorLogs[key].push({ fromId: m.agentId || 'encargado', name: m.name || mgr.name, photo: m.photo || mgr.photo, color: m.color || mgr.color, text: replyTxt, at: new Date().toISOString() });
      S.sectorLogs[key] = S.sectorLogs[key].slice(-40);
      saveSectorLogs(S.sectorLogs);
      if (res?.refreshUi) {
        try { await window.loadOverview?.(true); } catch {}
      }
    } catch {
      S.sectorLogs[key].push({ fromId: mgr.agentId || 'encargado', name: mgr.name, photo: mgr.photo, color: mgr.color, text: 'Hubo un problema de conexión. Probá de nuevo en un momento.', at: new Date().toISOString() });
      saveSectorLogs(S.sectorLogs);
    } finally {
      S.sending = false;
      S.forceScroll = true;
      render();
    }
  }
  function sendSectorAction(actionId) {
    if (!actionId) return;
    sendSectorMessage({ action: actionId });
  }
  async function sendOwner() {
    const inp = document.getElementById('kswInput');
    const text = String(inp?.value || '').trim();
    if (!text || S.sending) return;
    inp.value = '';
    if (S.room === 'sector') {
      await sendSectorMessage({ text });
      return;
    }
    S.sending = true;
    render();
    try {
      await apiReq('/api/agency/admin/team-chat/send', { method: 'POST', body: JSON.stringify({ text, room: S.room }) });
      await refresh();
    } finally {
      S.sending = false;
      render();
    }
  }

  function syncWidgetPosition() {
    const fab = document.getElementById('ksWspFab');
    const pop = document.getElementById('ksWspPopup');
    if (!fab || !pop) return;
    const isMobile = window.innerWidth <= 768;
    const baseRight = isMobile ? 12 : 16;
    let fabBottom = isMobile ? 14 : 20;

    const player = document.getElementById('ambientPlayer');
    if (player && !player.classList.contains('hidden')) {
      const st = window.getComputedStyle(player);
      const rect = player.getBoundingClientRect();
      const visible = st.display !== 'none' && st.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      const inBottomRight = rect.right > window.innerWidth - 260 && rect.bottom > window.innerHeight - 180;
      if (visible && inBottomRight) {
        const playerTopFromBottom = Math.ceil(window.innerHeight - rect.top);
        fabBottom = Math.max(fabBottom, playerTopFromBottom + 10);
      }
    }

    const fabHeight = Math.ceil(fab.getBoundingClientRect().height) || 48;
    const popBottom = fabBottom + fabHeight + 10;

    fab.style.setProperty('--ksw-right', `${baseRight}px`);
    fab.style.setProperty('--ksw-fab-bottom', `${fabBottom}px`);
    pop.style.setProperty('--ksw-right', `${baseRight}px`);
    pop.style.setProperty('--ksw-pop-bottom', `${popBottom}px`);
  }

  let observedPlayer = null;
  let playerResizeObserver = null;
  function watchAmbientPlayer() {
    const player = document.getElementById('ambientPlayer');
    if (!player || player === observedPlayer) return;
    observedPlayer = player;
    const mo = new MutationObserver(syncWidgetPosition);
    mo.observe(player, { attributes: true, attributeFilter: ['class', 'style'] });
    if (typeof ResizeObserver === 'function') {
      if (playerResizeObserver) playerResizeObserver.disconnect();
      playerResizeObserver = new ResizeObserver(syncWidgetPosition);
      playerResizeObserver.observe(player);
    }
    syncWidgetPosition();
  }

  function mount() {
    if (isEmbeddedHost()) return;
    if (document.getElementById('ksWspFab')) return;
    ensureCss();

    const fab = document.createElement('button');
    fab.id = 'ksWspFab';
    fab.type = 'button';
    fab.className = 'ksw-fab';
    fab.title = 'Abrir chat del equipo de IAs';
    fab.addEventListener('click', () => {
      S.open = !S.open;
      if (S.open) {
        S.unread = 0;
        S.forceScroll = true;
        S.lastSeenId = S.messages[S.messages.length - 1]?.id || '';
        refresh();
      }
      render();
    });

    const pop = document.createElement('aside');
    pop.id = 'ksWspPopup';
    pop.className = 'ksw-popup';
    pop.hidden = true;
    pop.setAttribute('aria-label', 'Chat del equipo de IAs');
    pop.innerHTML = `
      <header class="ksw-head">
        <div class="ksw-head-l">
          <div id="kswHeadIcon" class="ksw-h-icon">KS</div>
          <div>
            <strong id="kswRoomTitle">Equipo IA</strong>
            <small id="kswRoomSub">● Aprendizaje continuo activo</small>
          </div>
        </div>
        <button id="kswCloseBtn" type="button" class="ksw-h-btn" aria-label="Cerrar chat">✕</button>
      </header>
      <nav class="ksw-rooms" aria-label="Salas del equipo">
        ${ROOMS.map(r => `<button type="button" class="ksw-room" data-ksw-room="${r.id}">${esc(r.label)} <span class="ksw-room-n">0</span></button>`).join('')}
      </nav>
      <div id="kswQuickBar" class="ksw-quick" hidden></div>
      <div id="kswBody" class="ksw-body"></div>
      <footer class="ksw-foot">
        <input id="kswInput" class="ksw-input" type="text" placeholder="Escribile al equipo…" />
        <button id="kswSendBtn" type="button" class="ksw-send" title="Enviar">➤</button>
      </footer>
    `;

    document.body.appendChild(fab);
    document.body.appendChild(pop);
    syncWidgetPosition();
    watchAmbientPlayer();
    requestAnimationFrame(syncWidgetPosition);

    const bodyObserver = new MutationObserver(() => {
      watchAmbientPlayer();
      syncWidgetPosition();
    });
    bodyObserver.observe(document.body, { childList: true });
    window.addEventListener('resize', syncWidgetPosition);

    pop.querySelector('#kswCloseBtn').addEventListener('click', () => { S.open = false; render(); });
    pop.querySelectorAll('[data-ksw-room]').forEach(btn => {
      btn.addEventListener('click', () => setRoom(btn.getAttribute('data-ksw-room')));
    });
    pop.querySelector('#kswSendBtn').addEventListener('click', sendOwner);
    pop.querySelector('#kswInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendOwner(); } });

    render();
    loadSectorsDirectory();
    refresh();
    const schedulePoll = () => {
      if (S.pollTimer) clearTimeout(S.pollTimer);
      const delay = S.open ? 5000 : 20000;
      S.pollTimer = setTimeout(async () => {
        if (!document.hidden) await refresh();
        schedulePoll();
      }, delay);
    };
    schedulePoll();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && S.open) refresh(); });
  }

  if (isEmbeddedHost()) {
    window.KSTeamChat = {
      open: (room) => getParentChat()?.open?.(room),
      setRoom: (room) => getParentChat()?.setRoom?.(room),
      refresh: () => getParentChat()?.refresh?.(),
      post: (from, text, tag = 'general', room = '') => {
        const p = getParentChat();
        if (p?.post) return p.post(from, text, tag, room);
        return apiReq('/api/agency/admin/team-chat/message', {
          method: 'POST',
          body: JSON.stringify({ from, text, tag, room })
        }).catch(() => {});
      },
      reportBatchDone: (payload = {}) => {
        const p = getParentChat();
        if (p?.reportBatchDone) return p.reportBatchDone(payload);
        return apiReq('/api/agency/admin/team-chat/post-production', {
          method: 'POST',
          body: JSON.stringify(payload)
        }).catch(() => {});
      }
    };
  } else {
    window.KSTeamChat = {
      open: (room) => {
        if (room && ROOMS.some(r => r.id === room)) S.room = room;
        S.open = true;
        S.unread = 0;
        render();
        syncWidgetPosition();
        refresh();
      },
      openManager: (sector, opts = {}) => {
        if (sector) S.sector = String(sector).toLowerCase();
        if (opts.clientId !== undefined) S.clientId = opts.clientId || '';
        if (opts.clientName !== undefined) S.clientName = opts.clientName || '';
        S.room = 'sector';
        S.open = true;
        S.unread = 0;
        S.forceScroll = true;
        render();
        syncWidgetPosition();
        setTimeout(() => popInputFocus(), 80);
      },
      setContext: ({ sector, clientId, clientName } = {}) => {
        if (sector) S.sector = String(sector).toLowerCase();
        S.clientId = clientId || '';
        S.clientName = clientName || '';
        renderSectorBar();
        if (S.open && S.room === 'sector') render();
      },
      setRoom,
      refresh,
      post: (from, text, tag = 'general', room = '') => apiReq('/api/agency/admin/team-chat/message', {
        method: 'POST',
        body: JSON.stringify({ from, text, tag, room })
      }).catch(() => {}),
      reportBatchDone: (payload = {}) => apiReq('/api/agency/admin/team-chat/post-production', {
        method: 'POST',
        body: JSON.stringify(payload)
      }).then(() => refresh()).catch(() => {})
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
    else mount();
  }
})();
