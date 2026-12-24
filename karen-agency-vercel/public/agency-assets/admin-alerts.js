// Avisos en vivo del admin: cada 45 s mira las notificaciones de la nube y de la PC (puente).
// Si llega una nueva (alta, comprobante, pedido…) muestra un cartel, actualiza la campanita
// y recarga el panel sincronizando los dos lados. Sin esto, un alta hecha en la nube no
// aparecía hasta recargar la página.
(function () {
  'use strict';
  const POLL_MS = 45000;
  const IMPORTANT = /new_client|new_quote|payment|order|extra|proof/;
  const known = new Set();
  let primed = false;
  let busy = false;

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
      const lists = [await fetchList('', false)];
      const bridgeFn = get('bridge');
      if (get('bridgeOnline') && typeof bridgeFn === 'function' && location.origin !== bridgeFn()) lists.push(await fetchList(bridgeFn(), true));
      const all = lists.flat().filter(n => n && n.id);
      if (!primed) { all.forEach(n => known.add(n.id)); rememberCurrent(); primed = true; return; }
      const fresh = all.filter(n => !known.has(n.id) && !n.read);
      all.forEach(n => known.add(n.id));
      if (!fresh.length) return;
      const top = fresh.find(n => IMPORTANT.test(String(n.type || ''))) || fresh[0];
      const msg = formatAlertMessage(top, fresh.length);
      const isMeta = String(top.type || '').toLowerCase().includes('meta_ai');
      get('showToast')?.(msg, {
        duration: 12000,
        actionLabel: isMeta ? 'Ir a Meta AI →' : (top.clientId ? 'Abrir →' : 'Ver avisos →'),
        onClick: () => openNotificationTarget(top)
      });
      systemNotify(top);
      const badge = document.getElementById('unreadBadge');
      if (badge) badge.textContent = String((Number(badge.textContent) || 0) + fresh.length);
      // Recarga con sincronización para que el alta/pago aparezca en Clientes y en el panel de cobros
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

  window.addEventListener('ks-overview', rememberCurrent);
  setTimeout(tick, 8000);
  setInterval(tick, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  window.KSAdminAlerts = { tick };
})();
