// Avisos en vivo del admin:
// - Consulta la PC (puente local) cada 15 s y la nube cada 45 s.
// - Si un bot necesita ayuda humana (Playwriter, inicio de sesión, verificación, captcha…),
//   muestra un popup persistente en el panel con botón para abrir Chrome y atenderlo.
// - Para otros avisos (altas, pagos, comprobantes…) muestra un cartel, actualiza la campana
//   y recarga el panel sincronizando ambos lados.
(function () {
  'use strict';
  const CLOUD_POLL_MS = 45000;
  const BRIDGE_POLL_MS = 15000;
  const HELP_FRESH_WINDOW_MS = 30 * 60 * 1000;
  const DISMISSED_KEY = 'ks_dismissed_bot_help_ids';
  const IMPORTANT = /new_client|new_quote|payment|order|extra|proof|bot_help|playwriter_setup/;
  const known = new Set();
  let primed = false;
  let busy = false;
  let lastCloudPollAt = 0;
  let helpQueue = [];
  let activeHelpIndex = 0;
  let helpDialogEl = null;

  // Las variables del script principal del admin son globales de script: se leen por nombre con typeof
  const G = {
    overviewData: () => typeof overviewData !== 'undefined' ? overviewData : undefined,
    fetchAdminEndpoint: () => typeof fetchAdminEndpoint === 'function' ? fetchAdminEndpoint : undefined,
    getAdminToken: () => typeof getAdminToken === 'function' ? getAdminToken : undefined,
    bridgeOnline: () => typeof bridgeOnline !== 'undefined' ? bridgeOnline : false,
    bridge: () => typeof bridge === 'function' ? bridge : undefined,
    showToast: () => typeof showToast === 'function' ? showToast : undefined,
    loadOverview: () => typeof loadOverview === 'function' ? loadOverview : undefined
  };
  const get = (name) => { try { return G[name]?.(); } catch { return undefined; } };
  const has = (name) => get(name) !== undefined;

  function loadDismissedIds() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || '[]');
      return new Set(Array.isArray(raw) ? raw : []);
    } catch { return new Set(); }
  }

  function saveDismissedId(id) {
    if (!id) return;
    try {
      const set = loadDismissedIds();
      set.add(id);
      const arr = [...set].slice(-80);
      sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(arr));
    } catch {}
  }

  function isHelpNotification(n) {
    if (!n || n.read) return false;
    const t = String(n.type || '').toLowerCase();
    return Boolean(n.needsHumanHelp || t === 'bot_help' || t === 'playwriter_setup');
  }

  function isRecentHelp(n) {
    if (!n?.createdAt) return true;
    const ts = Date.parse(n.createdAt);
    if (!Number.isFinite(ts)) return true;
    return Date.now() - ts <= HELP_FRESH_WINDOW_MS;
  }

  function bridgeTarget() {
    const bridgeFn = get('bridge');
    const url = typeof bridgeFn === 'function' ? bridgeFn() : '';
    const isRemoteBridge = Boolean(get('bridgeOnline') && url && location.origin !== url);
    return { url, isRemoteBridge };
  }

  function rememberCurrent() {
    const list = get('overviewData')?.notifications;
    if (Array.isArray(list)) list.forEach(n => n?.id && known.add(n.id));
  }

  async function fetchList(base, bridgeSide) {
    const fetchAdmin = get('fetchAdminEndpoint'), tokenOf = get('getAdminToken');
    if (typeof fetchAdmin !== 'function' || typeof tokenOf !== 'function') return [];
    const token = tokenOf(bridgeSide);
    if (!token) return [];
    try {
      const r = await fetchAdmin(base, '/api/agency/admin/notifications', {}, token);
      return r?.data?.success && Array.isArray(r.data.notifications) ? r.data.notifications : [];
    } catch { return []; }
  }

  async function markNotificationRead(id) {
    const fetchAdmin = get('fetchAdminEndpoint'), tokenOf = get('getAdminToken');
    if (typeof fetchAdmin !== 'function' || typeof tokenOf !== 'function' || !id) return;
    const tasks = [];
    const tMain = tokenOf(false);
    if (tMain) {
      tasks.push(fetchAdmin('', '/api/agency/admin/notifications/read', {
        method: 'POST',
        body: JSON.stringify({ id })
      }, tMain).catch(() => {}));
    }
    const { url, isRemoteBridge } = bridgeTarget();
    if (isRemoteBridge) {
      const tBridge = tokenOf(true);
      if (tBridge) {
        tasks.push(fetchAdmin(url, '/api/agency/admin/notifications/read', {
          method: 'POST',
          body: JSON.stringify({ id })
        }, tBridge).catch(() => {}));
      }
    }
    await Promise.all(tasks);
    const list = get('overviewData')?.notifications;
    if (Array.isArray(list)) {
      const hit = list.find(n => n && n.id === id);
      if (hit) hit.read = true;
      const badge = document.getElementById('unreadBadge');
      if (badge) {
        const count = list.filter(n => n && !n.read).length;
        badge.textContent = String(count);
        badge.classList.toggle('is-zero', !count);
      }
    }
  }

  async function openChromeForClient(clientId) {
    const fetchAdmin = get('fetchAdminEndpoint'), tokenOf = get('getAdminToken');
    const toast = get('showToast');
    if (!clientId || typeof fetchAdmin !== 'function' || typeof tokenOf !== 'function') {
      toast?.('Abrí Chrome desde la ficha del cliente.');
      return false;
    }
    const { url, isRemoteBridge } = bridgeTarget();
    const base = isRemoteBridge ? url : '';
    const token = tokenOf(isRemoteBridge);
    if (!token) {
      toast?.('No encontré conexión con tu PC para abrir Chrome.');
      return false;
    }
    try {
      const r = await fetchAdmin(base, `/api/agency/admin/clients/${encodeURIComponent(clientId)}/chrome-profile/open`, {
        method: 'POST'
      }, token);
      if (r?.data?.success) {
        toast?.(`🪟 Abrí el perfil de Chrome "${r.data.profile || ''}" para que lo atiendas.`);
        return true;
      }
      toast?.(r?.data?.error || 'No se pudo abrir Chrome desde el panel.');
      return false;
    } catch {
      toast?.('No se pudo conectar con tu PC para abrir Chrome. Abrilo manualmente.');
      return false;
    }
  }

  function ensureHelpStyles() {
    if (document.getElementById('botHelpDialogStyles')) return;
    const style = document.createElement('style');
    style.id = 'botHelpDialogStyles';
    style.textContent = [
      'dialog#botHelpDialog { max-width: 520px; width: 94vw; border: 1px solid rgba(245,185,66,0.45); box-shadow: 0 24px 60px rgba(0,0,0,0.55); }',
      'dialog#botHelpDialog:modal { overscroll-behavior: contain; }',
      'dialog#botHelpDialog::backdrop { overflow: hidden; overscroll-behavior: contain; background: rgba(6,8,14,0.68); backdrop-filter: blur(4px); }',
      '.bh-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 12px; }',
      '.bh-title { margin: 0; font-size: 1.25rem; line-height: 1.25; }',
      '.bh-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }',
      '.bh-body { font-size: 0.94rem; line-height: 1.5; color: var(--ks-text, #f3f4f6); background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1); border-radius: 10px; padding: 12px 14px; margin-bottom: 10px; }',
      '.bh-hint { font-size: 0.8rem; color: var(--text-muted, #a1a1aa); margin: 0 0 14px; }',
      '.bh-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  function ensureHelpDialog() {
    if (helpDialogEl && document.body.contains(helpDialogEl)) return helpDialogEl;
    ensureHelpStyles();
    const dlg = document.createElement('dialog');
    dlg.id = 'botHelpDialog';
    dlg.className = 'premium-dialog';
    dlg.setAttribute('aria-labelledby', 'botHelpDialogTitle');
    dlg.setAttribute('closedby', 'closerequest');

    const head = document.createElement('div');
    head.className = 'bh-head';
    const titleWrap = document.createElement('div');
    const title = document.createElement('h1');
    title.id = 'botHelpDialogTitle';
    title.className = 'font-serif bh-title';
    title.textContent = '🤖 Un bot necesita tu ayuda';
    const sub = document.createElement('div');
    sub.id = 'botHelpDialogSub';
    sub.style.cssText = 'font-size:12px; color:var(--text-muted, #a1a1aa); margin-top:3px;';
    titleWrap.append(title, sub);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-outline btn-sm';
    closeBtn.setAttribute('aria-label', 'Cerrar aviso');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => {
      const current = helpQueue[activeHelpIndex];
      if (current?.id) saveDismissedId(current.id);
      dlg.close('dismiss');
    });
    head.append(titleWrap, closeBtn);

    const meta = document.createElement('div');
    meta.id = 'botHelpDialogMeta';
    meta.className = 'bh-meta';

    const body = document.createElement('div');
    body.id = 'botHelpDialogBody';
    body.className = 'bh-body';

    const hint = document.createElement('p');
    hint.className = 'bh-hint';
    hint.textContent = 'Los navegadores de los bots se abren minimizados para no molestarte. Cuando lo atiendas, tocá "Ya lo atendí" así no vuelve a aparecer.';

    const actions = document.createElement('div');
    actions.className = 'bh-actions';

    const laterBtn = document.createElement('button');
    laterBtn.type = 'button';
    laterBtn.id = 'botHelpLaterBtn';
    laterBtn.className = 'btn btn-outline btn-sm';
    laterBtn.textContent = 'Cerrar por ahora';
    laterBtn.addEventListener('click', () => {
      const current = helpQueue[activeHelpIndex];
      if (current?.id) saveDismissedId(current.id);
      dlg.close('dismiss');
    });

    const clientBtn = document.createElement('button');
    clientBtn.type = 'button';
    clientBtn.id = 'botHelpClientBtn';
    clientBtn.className = 'btn btn-outline btn-sm';
    clientBtn.textContent = 'Ver cliente →';
    clientBtn.addEventListener('click', () => {
      const current = helpQueue[activeHelpIndex];
      dlg.close('client');
      if (current) openNotificationTarget(current);
    });

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.id = 'botHelpDoneBtn';
    doneBtn.className = 'btn btn-outline btn-sm';
    doneBtn.textContent = '✓ Ya lo atendí';
    doneBtn.addEventListener('click', async () => {
      const current = helpQueue[activeHelpIndex];
      if (!current) { dlg.close('done'); return; }
      doneBtn.disabled = true;
      try {
        await markNotificationRead(current.id);
        helpQueue = helpQueue.filter(item => item.id !== current.id);
        if (activeHelpIndex >= helpQueue.length) activeHelpIndex = 0;
        if (helpQueue.length) {
          renderHelpDialog();
        } else {
          dlg.close('done');
        }
      } finally {
        doneBtn.disabled = false;
      }
    });

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.id = 'botHelpOpenChromeBtn';
    openBtn.className = 'btn btn-gold btn-sm';
    openBtn.setAttribute('autofocus', '');
    openBtn.textContent = '🪟 Abrir Chrome para atenderlo';
    openBtn.addEventListener('click', async () => {
      const current = helpQueue[activeHelpIndex];
      if (!current) return;
      openBtn.disabled = true;
      try {
        const ok = current.clientId ? await openChromeForClient(current.clientId) : false;
        if (!ok) {
          dlg.close('open');
          openNotificationTarget(current);
        }
      } finally {
        openBtn.disabled = false;
      }
    });

    actions.append(laterBtn, clientBtn, doneBtn, openBtn);
    dlg.append(head, meta, body, hint, actions);

    dlg.addEventListener('close', () => {
      const rv = dlg.returnValue;
      dlg.returnValue = '';
      // Si se cerró con Esc, se oculta solo este aviso en esta sesión para no interrumpir otra vez.
      if (rv === '') {
        const current = helpQueue[activeHelpIndex];
        if (current?.id) saveDismissedId(current.id);
      }
    });

    document.body.appendChild(dlg);
    helpDialogEl = dlg;
    return dlg;
  }

  function renderHelpDialog() {
    const dlg = ensureHelpDialog();
    const current = helpQueue[activeHelpIndex];
    if (!current) {
      if (dlg.open) dlg.close('empty');
      return;
    }
    const sub = document.getElementById('botHelpDialogSub');
    if (sub) {
      const pos = helpQueue.length > 1 ? `Aviso ${activeHelpIndex + 1} de ${helpQueue.length} · ` : '';
      const when = current.createdAt
        ? new Date(current.createdAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
        : '';
      sub.textContent = `${pos}${when ? `Recibido a las ${when}` : 'Pendiente de atención'}`;
    }

    const meta = document.getElementById('botHelpDialogMeta');
    if (meta) {
      meta.textContent = '';
      const badge = document.createElement('span');
      badge.className = 'badge badge-danger';
      badge.style.fontSize = '11px';
      badge.textContent = `🤖 ${current.bot || (current.type === 'playwriter_setup' ? 'Chrome / Playwriter' : 'Bot')}`;
      meta.appendChild(badge);

      const labelParts = [];
      if (current.clientName) labelParts.push(current.clientName);
      if (current.handle) labelParts.push(`@${String(current.handle).replace(/^@+/, '')}`);
      if (labelParts.length) {
        const who = document.createElement('strong');
        who.style.cssText = 'font-size:13px; color:var(--gold-light, #f5b942);';
        who.textContent = labelParts.join(' · ');
        meta.appendChild(who);
      }

      if (current.profileName) {
        const prof = document.createElement('span');
        prof.className = 'badge badge-outline';
        prof.style.fontSize = '10.5px';
        prof.textContent = `Perfil ${current.profileName}`;
        meta.appendChild(prof);
      }
    }

    const body = document.getElementById('botHelpDialogBody');
    if (body) body.textContent = String(current.message || 'El bot se detuvo y necesita tu intervención para continuar.');

    const clientBtn = document.getElementById('botHelpClientBtn');
    const clients = get('overviewData')?.clients;
    const hasClient = Boolean(current.clientId && (!Array.isArray(clients) || clients.some(c => c && c.id === current.clientId)));
    if (clientBtn) clientBtn.style.display = hasClient ? '' : 'none';

    const openBtn = document.getElementById('botHelpOpenChromeBtn');
    if (openBtn) {
      openBtn.textContent = current.clientId ? '🪟 Abrir Chrome para atenderlo' : 'Ver avisos →';
    }

    if (!dlg.open) dlg.showModal();
  }

  function syncHelpQueue(allNotifications, { includeRecentOnFirstLoad = false } = {}) {
    const dismissed = loadDismissedIds();
    const map = new Map();
    for (const n of allNotifications) {
      if (!n?.id) continue;
      const prev = map.get(n.id);
      map.set(n.id, prev ? { ...prev, ...n, read: Boolean(prev.read || n.read) } : n);
    }
    const active = [...map.values()]
      .filter(n => isHelpNotification(n) && !dismissed.has(n.id) && (!includeRecentOnFirstLoad || isRecentHelp(n)))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const prevCurrentId = helpQueue[activeHelpIndex]?.id || '';
    helpQueue = active;
    if (!helpQueue.length) {
      activeHelpIndex = 0;
      if (helpDialogEl?.open) helpDialogEl.close('resolved');
      return;
    }
    const keptIdx = prevCurrentId ? helpQueue.findIndex(x => x.id === prevCurrentId) : -1;
    activeHelpIndex = keptIdx >= 0 ? keptIdx : 0;
    renderHelpDialog();
  }

  function systemNotify(n) {
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      new Notification('Karen Studio', { body: `${n.clientName ? n.clientName + ': ' : ''}${n.message || ''}`.slice(0, 180), icon: '/icons/ks-192.png', tag: n.id });
    } catch {}
  }

  function openNotificationTarget(n) {
    try {
      const type = String(n?.type || '').toLowerCase();
      const rawClientId = n?.clientId ? String(n.clientId) : '';
      const clients = get('overviewData')?.clients;
      const clientId = rawClientId && (!Array.isArray(clients) || clients.some(c => c && c.id === rawClientId)) ? rawClientId : '';
      if (type.includes('meta_ai')) {
        if (clientId && typeof enterClientSpace === 'function') {
          enterClientSpace(clientId, { skipTodayPopup: true });
          if (typeof openMetaConfig === 'function') {
            setTimeout(() => { try { openMetaConfig(clientId); } catch {} }, 160);
          }
          return;
        }
        if (typeof showOverviewView === 'function') showOverviewView();
        const details = document.getElementById('metaRoundDetails');
        if (details) {
          details.open = true;
          details.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
      }
      if (clientId && typeof enterClientSpace === 'function') {
        enterClientSpace(clientId, { skipTodayPopup: true });
        return;
      }
      if (typeof renderNotifsCenter === 'function') renderNotifsCenter();
      const dlg = document.getElementById('notifsDialog');
      if (dlg && !dlg.open) dlg.showModal();
    } catch {}
  }

  function formatAlertMessage(top, freshCount) {
    const raw = String(top.message || 'Aviso nuevo');
    const name = String(top.clientName || '').trim();
    const hasName = name && (raw.startsWith(name) || raw.includes(name + ':'));
    const prefix = name && !hasName ? `${name}: ` : '';
    const extra = freshCount > 1 ? ` (+${freshCount - 1} más)` : '';
    return `🔔 ${prefix}${raw.slice(0, 140)}${extra}`;
  }

  async function tick() {
    if (busy || document.hidden) return;
    if (!has('getAdminToken') || !get('getAdminToken')?.()) return;
    busy = true;
    try {
      const now = Date.now();
      const { url, isRemoteBridge } = bridgeTarget();
      const shouldPollCloud = !primed || !isRemoteBridge || (now - lastCloudPollAt >= CLOUD_POLL_MS);
      const lists = [];
      if (shouldPollCloud) {
        lists.push(await fetchList('', false));
        lastCloudPollAt = now;
      }
      if (isRemoteBridge) {
        lists.push(await fetchList(url, true));
      }
      const fetched = lists.flat().filter(n => n && n.id);
      const existingList = Array.isArray(get('overviewData')?.notifications) ? get('overviewData').notifications : [];
      const all = [...fetched, ...(!shouldPollCloud ? existingList : [])].filter(n => n && n.id);

      if (!primed) {
        all.forEach(n => known.add(n.id));
        rememberCurrent();
        primed = true;
        // Mostrar igualmente cualquier pedido reciente de ayuda de un bot que ya estaba pendiente.
        syncHelpQueue(all, { includeRecentOnFirstLoad: true });
        return;
      }

      const fresh = fetched.filter(n => !known.has(n.id) && !n.read);
      fetched.forEach(n => known.add(n.id));
      syncHelpQueue(all, { includeRecentOnFirstLoad: false });

      if (!fresh.length) return;
      const freshHelp = fresh.filter(isHelpNotification);
      if (freshHelp.length) {
        systemNotify(freshHelp[0]);
      } else {
        const top = fresh.find(n => IMPORTANT.test(String(n.type || ''))) || fresh[0];
        const msg = formatAlertMessage(top, fresh.length);
        const isMeta = String(top.type || '').toLowerCase().includes('meta_ai');
        get('showToast')?.(msg, {
          duration: 12000,
          actionLabel: isMeta ? 'Ir a Meta AI →' : (top.clientId ? 'Abrir →' : 'Ver avisos →'),
          onClick: () => openNotificationTarget(top)
        });
        systemNotify(top);
      }
      const badge = document.getElementById('unreadBadge');
      if (badge) {
        const nextCount = (Number(badge.textContent) || 0) + fresh.length;
        badge.textContent = String(nextCount);
        badge.classList.toggle('is-zero', !nextCount);
      }
      // Recarga con sincronización para que el alta/pago/aviso aparezca en el panel
      const load = get('loadOverview');
      if (typeof load === 'function') { await load(); rememberCurrent(); }
      window.dispatchEvent(new CustomEvent('ks-new-notifications', { detail: fresh }));
    } finally { busy = false; }
  }

  // Pide permiso para avisos del sistema la primera vez que se abre la campanita
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('#notifsBtn')) return;
    try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch {}
  });

  window.addEventListener('ks-overview', () => {
    rememberCurrent();
    const list = get('overviewData')?.notifications;
    if (Array.isArray(list)) syncHelpQueue(list, { includeRecentOnFirstLoad: true });
  });
  setTimeout(tick, 4000);
  setInterval(tick, BRIDGE_POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  window.KSAdminAlerts = { tick, openChromeForClient, markNotificationRead };
})();
