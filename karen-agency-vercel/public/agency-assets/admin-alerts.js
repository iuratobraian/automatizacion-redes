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
      const extra = fresh.length > 1 ? ` (+${fresh.length - 1} más)` : '';
      get('showToast')?.(`🔔 ${top.clientName ? top.clientName + ': ' : ''}${String(top.message || 'Aviso nuevo').slice(0, 140)}${extra}`);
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
