// Panel de Karen Studio — pantallas del diseño aprobado el 11/12/2026 (lienzo «nuevo panel ordenado»).
// Cada pantalla copia el dibujo (tipografías, tarjetas, colores, distribución) y se llena con los datos reales.
// Los botones llaman a las mismas funciones de siempre: solo cambia cómo se ve y dónde está cada cosa.
//   Inicio · Clientes (ficha con pestañas) · Contenido · Prospectos · Bots · Agencia
(function () {
  'use strict';
  const $id = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  // Datos y funciones del script principal del admin (son globales de ese script)
  const G = {
    overviewData: () => typeof overviewData !== 'undefined' ? overviewData : undefined,
    currentClient: () => typeof currentClient === 'function' ? currentClient : undefined,
    selectedUploadIds: () => typeof selectedUploadIds !== 'undefined' ? selectedUploadIds : new Set(),
    showOverviewView: () => typeof showOverviewView === 'function' ? showOverviewView : undefined,
    enterClientSpace: () => typeof enterClientSpace === 'function' ? enterClientSpace : undefined,
    renderBotsTerminal: () => typeof renderBotsTerminal === 'function' ? renderBotsTerminal : undefined,
    renderClientWorkspace: () => typeof renderClientWorkspace === 'function' ? renderClientWorkspace : undefined,
    renderWalletAndPortfolio: () => typeof renderWalletAndPortfolio === 'function' ? renderWalletAndPortfolio : undefined,
    closeFabricaReelsView: () => typeof closeFabricaReelsView === 'function' ? closeFabricaReelsView : undefined,
    fetchAdminEndpoint: () => typeof fetchAdminEndpoint === 'function' ? fetchAdminEndpoint : undefined,
    getAdminToken: () => typeof getAdminToken === 'function' ? getAdminToken : undefined,
    apiAdmin: () => typeof apiAdmin === 'function' ? apiAdmin : undefined,
    loadOverview: () => typeof loadOverview === 'function' ? loadOverview : undefined,
    bridgeOnline: () => typeof bridgeOnline !== 'undefined' ? bridgeOnline : false,
    bridge: () => typeof bridge === 'function' ? bridge : undefined,
    showToast: () => typeof showToast === 'function' ? showToast : undefined,
    IG_MODES: () => typeof IG_MODES !== 'undefined' ? IG_MODES : undefined,
    openIgApiDialog: () => typeof openIgApiDialog === 'function' ? openIgApiDialog : undefined,
    openMetaApiDialog: () => typeof openMetaApiDialog === 'function' ? openMetaApiDialog : undefined,
    openChromeProfileDialog: () => typeof openChromeProfileDialog === 'function' ? openChromeProfileDialog : undefined
  };
  const g = (name) => { try { return G[name]?.(); } catch { return undefined; } };
  const toast = (m) => g('showToast')?.(m);

  // ── Estado de la pantalla ─────────────────────────────────────────────────
  const SECTIONS = [['inicio', 'Inicio'], ['clientes', 'Clientes'], ['contenido', 'Contenido'], ['prospectos', 'Prospectos'], ['bots', 'Bots'], ['publicidad', 'Publicidad'], ['agencia', 'Agencia']];
  const S = {
    section: 'inicio', clientId: '', tab: 'todo',
    search: '', matFilter: 'available', matFolder: '', matLimit: 40, phoneTab: 'feed', selectMode: false,
    calY: new Date().getFullYear(), calM: new Date().getMonth(), calDay: '',
    draft: null, menuOpen: false
  };
  let techOpen = false;
  let botsTimer = null;

  // ── Estilos del diseño (valores tal cual los dibujos) ─────────────────────
  const T = {
    card: 'padding:24px;border-radius:20px;background:color-mix(in srgb,var(--md-surface-low) 55%,transparent);-webkit-backdrop-filter:blur(40px);backdrop-filter:blur(40px);border:1px solid rgba(var(--md-on-surface-rgb),0.15);box-shadow:inset 0 0 0 1px rgba(var(--md-on-surface-rgb),0.1),var(--md-shadow-xl);display:flex;flex-direction:column;gap:12px',
    row: 'display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:16px;background:color-mix(in srgb,var(--md-surface-ctr) 60%,transparent);border:1px solid rgba(var(--md-on-surface-rgb),0.1)',
    h2: "margin:0;font-family:'Playfair Display',serif;font-style:italic;font-weight:600;font-size:22px;line-height:28px",
    muted: 'color:var(--ks-text-muted);font-size:13px',
    btnGold: 'min-height:32px;padding:4px 16px;border-radius:999px;border:0;background:var(--md-primary-ctr);color:var(--md-on-primary-ctr);font-weight:600;font-size:12px;cursor:pointer',
    btnGhost: 'min-height:32px;padding:4px 16px;border-radius:999px;border:1px solid rgba(var(--md-on-surface-rgb),0.15);background:color-mix(in srgb,var(--md-surface-high) 70%,transparent);color:var(--md-on-surface);font-weight:600;font-size:12px;cursor:pointer',
    btnBox: 'min-height:32px;padding:4px 16px;border-radius:999px;border:1px solid rgba(var(--md-on-surface-rgb),0.15);background:color-mix(in srgb,var(--md-surface-high) 70%,transparent);color:var(--md-on-surface);font-weight:600;font-size:12px;cursor:pointer',
    btnGrad: 'min-height:32px;padding:4px 18px;border-radius:999px;border:0;background:linear-gradient(to right,var(--md-magenta),var(--md-gold));color:#fff;font-weight:600;font-size:13px;box-shadow:0 10px 15px -3px rgba(0,0,0,.15);cursor:pointer',
    ok: 'padding:2px 8px;border-radius:999px;background:var(--md-tertiary-ctr);color:var(--md-on-tertiary-ctr);font-size:12px;font-weight:600',
    bad: 'padding:2px 8px;border-radius:999px;background:var(--md-error-ctr);color:var(--md-on-error-ctr);font-size:12px;font-weight:600',
    ring: 'border-radius:50%;padding:2px;background:linear-gradient(135deg,#e11d89,#f5b942);flex:0 0 auto'
  };

  // ── Ayudas de datos ───────────────────────────────────────────────────────
  const pad = (n) => String(n).padStart(2, '0');
  const dayOf = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const todayStr = () => dayOf(new Date());
  const hhmm = (iso) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const postDate = (p) => p.scheduledAt || p.publishedAt || '';
  const clients = () => g('overviewData')?.clients || [];
  const clientById = (id) => clients().find(c => c.id === id);
  const handleOf = (c) => '@' + String(c.igHandle || '').replace(/^@/, '');
  const nameOf = (c) => c.businessName || c.name || handleOf(c);
  const typeLabel = (p) => p.type === 'reel' ? 'Reel' : p.type === 'story' ? 'Historia' : (Array.isArray(p.mediaUrls) && p.mediaUrls.length > 1) ? 'Carrusel' : 'Foto';
  const PENDING = ['pending_approval', 'pending_publish', 'scheduled'];
  const isConnected = (c) => Boolean(c.metaInstagramConnected || c.composioConnected || c.igConnected || c.chromeProfile?.loggedInAt);
  const unreadDms = (c) => (c.dms || []).filter(d => d.direction === 'received' && !['replied', 'auto_replied', 'filtered_manual'].includes(d.status));
  const pendingComments = (c) => (c.comments || []).filter(x => !x.status || x.status === 'pending').length;

  function connChip(c) {
    const meta = Boolean(c.metaInstagramConnected), api = Boolean(c.composioConnected), ch = Boolean(c.chromeProfile?.loggedInAt);
    if (meta && ch) return [T.ok, 'Meta API + Chrome'];
    if (meta) return [T.ok, 'Meta API'];
    if (api && ch) return [T.ok, 'Composio + Chrome'];
    if (api) return [T.ok, 'Composio'];
    if (ch) return [T.ok, 'Chrome'];
    if (c.igConnected) return [T.ok, 'Sesión del bot'];
    return [T.bad, 'Sin conectar'];
  }
  function billingInfo(c) {
    const due = c.billing?.dueDate, paid = c.billing?.paymentStatus === 'paid';
    const days = due ? Math.ceil((new Date(due + 'T23:59:59') - new Date()) / 86400000) : null;
    if (days != null && days < 0 && !paid) return { text: 'Vencido', color: 'var(--ks-rose-text)', days };
    if (days != null && days >= 0 && days <= 7) return { text: days === 0 ? 'Vence hoy' : `Vence en ${days} día${days === 1 ? '' : 's'}`, color: 'var(--ks-gold-text)', days };
    if (paid || !due) return { text: 'Al día', color: 'var(--ks-green-text)', days };
    return { text: 'Pago pendiente', color: 'var(--ks-gold-text)', days };
  }
  function nextPostLabel(c) {
    const now = Date.now();
    const next = (c.posts || []).filter(p => PENDING.includes(p.status) && p.scheduledAt && new Date(p.scheduledAt).getTime() >= now - 3600000)
      .sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt)))[0];
    if (!next) return isConnected(c) ? ['Sin programar', 'var(--ks-text-muted)'] : ['Espera conexión', 'var(--ks-text-muted)'];
    const d = dayOf(next.scheduledAt), t = todayStr(), tm = dayOf(new Date(Date.now() + 86400000));
    const day = d === t ? 'Hoy' : d === tm ? 'Mañana' : new Date(next.scheduledAt).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
    return [`${day} ${hhmm(next.scheduledAt)} · ${typeLabel(next)}`, ''];
  }
  function weekStats(c) {
    const now = new Date(), dow = (now.getDay() + 6) % 7;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow), end = new Date(start.getTime() + 7 * 86400000);
    const inWeek = (c.posts || []).filter(p => { const t = postDate(p); if (!t) return false; const d = new Date(t); return d >= start && d < end; });
    return { done: inWeek.filter(p => p.status === 'published').length, total: inWeek.length };
  }

  // ── Encabezado (igual en todas las pantallas) ─────────────────────────────
  function runningBots() { return botRows().filter(r => r.state === 'running' || r.state === 'waiting').length; }
  function renderHeader() {
    const el = $id('ksdHeader');
    if (!el) return;
    const online = g('bridgeOnline');
    const active = S.clientId ? 'clientes' : S.section;
    const n = runningBots();
    const unread = Number(g('overviewData')?.unreadCount || 0);
    const light = document.documentElement.dataset.theme === 'light';
    el.innerHTML = `
      <header class="ksd-hdr ksx-hdr"><div class="ksx-hdr-in">
        <a href="#" data-a="nav" data-k="inicio" class="ksx-brand"><img src="/agency-assets/karen-ks-logo.webp" alt="KS" class="ksx-logo"><span><small>CENTRO DE MANDO</small><strong>Karen Studio</strong></span></a>
        <nav class="ksd-nav ksx-nav" aria-label="Navegación principal">
          ${SECTIONS.map(([k, l]) => `<a href="#" data-a="nav" data-k="${k}" class="${k === active ? 'on' : ''}"${k === active ? ' aria-current="page"' : ''}>${l}${k === 'bots' && n ? ` <span class="ksx-count">${n}</span>` : ''}</a>`).join('')}
        </nav>
        <div class="ksd-hdr-right ksx-right">
          <span data-a="click" data-id="topBridgePill" title="Conexión con la PC" class="${online ? 'ksx-chip-ok' : 'ksx-chip-bad'}"><span class="ksx-dot" aria-hidden="true"></span>${online ? 'PC conectada' : 'PC apagada'}</span>
          <button type="button" data-a="openBible" title="Biblia Studio KS Marketing" class="ksx-btn"><span class="material-symbols-outlined ksx-ic gold" aria-hidden="true">menu_book</span>Biblia KS</button>
          <button type="button" class="ksx-icon-btn" data-ks-theme-toggle aria-label="${light ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro'}" title="Tema claro / oscuro">${light ? '☾' : '☀'}</button>
          <button type="button" data-a="click" data-id="notifsBtn" aria-label="Notificaciones" class="ksx-icon-btn"><span class="material-symbols-outlined ksx-ic lg" aria-hidden="true">notifications</span>${unread ? `<span class="ksx-count ksx-badge">${unread}</span>` : ''}</button>
          <button type="button" data-a="newClient" class="ksx-cta"><span class="material-symbols-outlined ksx-ic" aria-hidden="true">add</span>Nuevo cliente</button>
          <button type="button" data-a="menu" aria-label="Más opciones" class="ksx-icon-btn"><span class="material-symbols-outlined ksx-ic lg" aria-hidden="true">more_horiz</span></button>
          ${S.menuOpen ? `<div class="ksx-menu">
            ${[['click', 'openGlobalConfigBtn', '⚙️ Configuración'], ['link', '/soporte?tab=admin', '🛟 Soporte y reclamos'], ['link', portalHref(), '👤 Ver panel del cliente'], ['link', '/agency', '🌐 Portal público']].map(([t, v, l]) => t === 'click'
              ? `<button type="button" data-a="click" data-id="${v}">${l}</button>`
              : `<a href="${v}">${l}</a>`).join('')}
            <button type="button" data-a="click" data-id="adminLogoutBtn" style="color:var(--md-error)">🚪 Salir</button>
          </div>` : ''}
        </div>
      </div></header>`;
  }

  // ── 1 · Inicio ────────────────────────────────────────────────────────────
  const clk = (cid, tab) => cid ? `data-a="client" data-id="${esc(cid)}"${tab ? ` data-tab="${tab}"` : ''} role="link" tabindex="0" title="Abrir"` : '';
  const ic = (name, cls = '') => `<span class="material-symbols-outlined ksx-ic ${cls}" aria-hidden="true">${name}</span>`;
  // Tarjeta KPI del diseño: etiqueta + ícono arriba, número grande en cursiva y aclaración al lado
  function kpiCard(label, value, sub, tone, gold, icon, extra = '') {
    return `<article class="ksx-card ksx-kpi${gold ? ' gold' : ''}" ${extra}>
      <header class="ksx-between"><span class="ksx-label${gold ? ' c-sec' : ''}">${label}</span>${ic(icon, 'lg ' + (tone || ''))}</header>
      <div style="display:flex;align-items:baseline;gap:8px"><span class="ksx-display ${gold || tone === 'c-err' ? tone : ''}">${value}</span><span class="ksx-body-sm">${sub}</span></div></article>`;
  }
  function dayBanner(done, total, missing) {
    const pct = total ? Math.round(done / total * 100) : 0;
    const txt = total > 0 ? `${done} de ${total} hechas · ${missing > 0 ? `${missing} faltan publicar hoy` : 'todo lo de hoy publicado ✨'}` : 'Sin publicaciones programadas hoy';
    return `<a href="#" role="button" data-a="todayPublished" aria-label="Progreso de hoy en todas las cuentas" class="ksx-card ksx-click" style="text-decoration:none">
      <div class="ksx-between"><div><span class="ksx-label">${ic('today', 'c-ter')}Progreso del día</span><p class="ksx-title-lg">${txt}</p></div><span class="ksx-display c-ter">${pct}%</span></div>
      <div class="ksx-bar"><div style="width:${pct}%"></div></div>
      <div class="ksx-between c-var"><span class="ksx-body-sm">Tocá para ver ${done === 1 ? 'el link publicado' : `los ${done} links publicados`} hoy en Instagram</span>${ic('arrow_forward')}</div></a>`;
  }
  function weekBanner(done, total, accounts) {
    const pct = total ? Math.round(done / total * 100) : 0;
    return `<div aria-label="Progreso de la semana" class="ksx-card">
      <div class="ksx-between"><div><span class="ksx-label">${ic('date_range', 'c-sec')}Progreso de la semana</span><p class="ksx-title-lg">${done} de ${total} publicaciones hechas</p></div><span class="ksx-display c-sec">${pct}%</span></div>
      <div class="ksx-bar gold"><div style="width:${pct}%"></div></div>
      <div class="ksx-between c-var"><span class="ksx-body-sm">${accounts} cuenta${accounts === 1 ? '' : 's'} activa${accounts === 1 ? '' : 's'} · ${Math.max(0, total - done)} pieza${total - done === 1 ? '' : 's'} restante${total - done === 1 ? '' : 's'} hasta el domingo</span></div></div>`;
  }
  function renderInicio() {
    const cs = clients(), today = todayStr();
    const approvals = [], todayPosts = [], todayPublished = [];
    let published = 0, msgs = 0, dmsN = 0, comN = 0, dueSoon = 0, wDone = 0, wTotal = 0;
    cs.forEach(c => {
      const ws0 = weekStats(c); wDone += ws0.done; wTotal += ws0.total;
      (c.posts || []).forEach(p => {
        if (p.status === 'pending_approval') approvals.push({ c, p });
        if (p.status === 'published' && dayOf(p.publishedAt) === today) { published++; todayPublished.push({ c, p }); }
        if (p.scheduledAt && dayOf(p.scheduledAt) === today && ['pending_approval', 'pending_publish', 'scheduled'].includes(p.status)) todayPosts.push({ c, p });
      });
      dmsN += unreadDms(c).length; comN += pendingComments(c); msgs += unreadDms(c).length + pendingComments(c);
      const b = billingInfo(c); if (b.days != null && b.days >= 0 && b.days <= 7) dueSoon++;
    });
    todayPosts.sort((a, b) => String(a.p.scheduledAt).localeCompare(String(b.p.scheduledAt)));
    todayPublished.sort((a, b) => String(b.p.publishedAt || '').localeCompare(String(a.p.publishedAt || '')));
    window._ksdTodayPublished = todayPublished;
    window._ksdTodayPending = todayPosts;

    const items = [];
    const typeIcon = (p) => p.type === 'reel' ? 'movie' : p.type === 'story' ? 'auto_stories' : typeLabel(p) === 'Carrusel' ? 'view_carousel' : 'image';
    approvals.slice(0, 4).forEach(({ c, p }, i) => items.push(`
      <div ${clk(c.id, 'calendario')} class="ksx-row">
        <div class="ksx-row-l"><div class="ksx-thumb${i % 2 ? ' gold' : ''}">${ic(typeIcon(p), 'lg')}${postThumb(p)}</div>
          <div class="ksx-row-t"><div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap"><span class="ksx-pill soft">${typeLabel(p)} · Para aprobar</span>${p.scheduledAt ? `<span class="ksx-body-sm c-sec">${esc(whenLabel(p.scheduledAt).replace(/^hoy/, 'Hoy').replace(/^mañana/, 'Mañana'))}</span>` : ''}</div>
            <p class="ksx-title-md" style="margin:0">${esc(handleOf(c))} · ${esc(p.title || 'Publicación')}</p>
            <p class="ksx-body-sm" style="margin:0">${esc(nameOf(c))}${p.source ? ' · ' + esc(p.source) : ''}</p></div></div>
        <button type="button" data-a="approve" data-cid="${esc(c.id)}" data-id="${esc(p.id)}" class="ksx-act pri">Aprobar</button>
      </div>`));
    cs.filter(c => unreadDms(c).length).slice(0, 3).forEach(c => {
      const last = unreadDms(c)[0];
      items.push(`
      <div ${clk(c.id, 'mensajes')} class="ksx-row">
        <div class="ksx-row-l"><div class="ksx-round">${ic('chat', 'lg')}</div>
          <div class="ksx-row-t"><div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap"><span class="ksx-pill neu">${unreadDms(c).length > 1 ? unreadDms(c).length + ' DMs nuevos' : 'DM nuevo'} · ${esc(handleOf(c))}</span></div>
            <p class="ksx-title-md" style="margin:0">"${esc(String(last?.text || last?.message || 'Mensaje nuevo').slice(0, 90))}"</p>
            <p class="ksx-body-sm" style="margin:0">Borrador sugerido por IA listo para revisar</p></div></div>
        <button type="button" data-a="client" data-id="${esc(c.id)}" data-tab="mensajes" class="ksx-act ghost">Responder</button>
      </div>`);
    });
    cs.filter(c => !isConnected(c)).slice(0, 3).forEach(c => items.push(`
      <div ${clk(c.id, 'ajustes')} class="ksx-row">
        <div class="ksx-row-l"><div class="ksx-round err">${ic('priority_high', 'lg')}</div>
          <div class="ksx-row-t"><div><span class="ksx-pill err">Sin IG conectado</span></div>
            <p class="ksx-title-md" style="margin:0">${esc(nameOf(c))} · ${esc(handleOf(c))}</p>
            <p class="ksx-body-sm" style="margin:0">Falta que complete su conexión en el portal del cliente</p></div></div>
        <button type="button" data-a="remind" data-id="${esc(c.id)}" class="ksx-act ghost">Recordar</button>
      </div>`));

    const agendaCs = todayPosts[0]?.c || cs[0];
    const online = g('bridgeOnline');
    const [hi, ...rest] = greeting().split(' ');
    const how = (c, p) => p.status === 'pending_approval' ? 'Esperando tu OK' : (c.metaInstagramConnected ? 'Meta API' : c.composioConnected ? 'Composio' : c.chromeProfile?.loggedInAt ? 'Chrome' : 'Programada');
    return `
    <main class="ksd-main ksx-main">
      ${window.__ksOverviewState === 'error' ? `<div role="alert" class="ksx-card" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:12px;border-color:color-mix(in srgb,var(--md-error) 50%,transparent)"><span style="flex:1 1 260px">⚠️ No se pudieron traer los datos de tus clientes (ni de la PC ni de la nube). Por eso todo aparece en 0.${window.__ksOverviewError ? `<br><small class="c-err">${esc(window.__ksOverviewError)}</small>` : ''}</span><button type="button" data-a="reload" class="ksx-act pri">Reintentar</button></div>` : !window.__ksOverviewState ? `<div class="ksx-sync" style="align-self:flex-start">${ic('hourglass_top')}Cargando tus clientes…</div>` : ''}
      <section class="ksx-hero">
        <div><h1>${esc([hi, ...rest].join(' '))}. <em>Esto es lo de hoy.</em></h1>
          <p>Primero lo que necesita una decisión tuya; lo demás lo hacen los bots solos.</p></div>
        <span class="ksx-sync">${ic(online ? 'cloud_done' : 'cloud')}${online ? 'Nube + PC sincronizadas' : 'Solo nube · PC apagada'}</span>
      </section>
      <section class="ksx-g2">
        ${dayBanner(published, published + todayPosts.length, todayPosts.length)}
        ${weekBanner(wDone, wTotal, cs.length)}
      </section>
      <section aria-label="Resumen" class="ksx-g4">
        ${kpiCard('Para aprobar', approvals.length, 'esperando OK', 'c-sec', true, 'pending_actions')}
        ${kpiCard('Publicadas hoy', published, `de ${published + todayPosts.length}`, 'c-ter', false, 'check_circle', 'role="button" tabindex="0" data-a="todayPublished" style="cursor:pointer"')}
        ${kpiCard('Mensajes sin responder', msgs, `${dmsN} DM${dmsN === 1 ? '' : 's'} · ${comN} comentario${comN === 1 ? '' : 's'}`, 'c-pri', false, 'forum')}
        ${kpiCard('Cobros por vencer', dueSoon, 'próximos 7 días', 'c-err', false, 'payments')}
      </section>
      ${clientsSection()}
      <section class="ksx-cols">
        <div aria-label="Necesita tu decisión" class="ksx-card">
          <div class="ksx-between"><div style="display:flex;align-items:center;gap:8px"><h2 class="ksx-h2">Necesita tu decisión</h2>${items.length ? `<span class="ksx-pill pri lg">${items.length} prioritaria${items.length === 1 ? '' : 's'}</span>` : ''}</div><span class="ksx-body-sm">Ordenado por urgencia</span></div>
          <div class="ksx-list">${items.length ? items.join('') : `<div class="ksx-row" style="cursor:default"><span class="ksx-title-md c-ter">Todo al día. No hay nada que decidir ahora ✨</span></div>`}</div>
        </div>
        <aside aria-label="Agenda de hoy" class="ksx-card">
          <div class="ksx-between"><h2 class="ksx-h2">Agenda de hoy</h2>${agendaCs ? `<a href="#" data-a="client" data-id="${esc(agendaCs.id)}" data-tab="calendario" class="ksx-link">Ver calendario completo${ic('calendar_month')}</a>` : ''}</div>
          ${todayPosts.length ? `<ul class="ksx-agenda">${todayPosts.slice(0, 8).map(({ c, p }) => `<li ${clk(c.id, 'calendario')}>
            <div class="ksx-row-l" style="gap:16px"><span class="ksx-time">${hhmm(p.scheduledAt)}</span><div class="ksx-row-t" style="gap:0"><span class="ksx-title-md">${typeLabel(p)} · ${esc(handleOf(c))}</span><span class="ksx-body-sm">${how(c, p)}</span></div></div>
            ${p.status === 'pending_approval' ? '<span class="ksx-pill pri">Aprobar</span>' : '<span class="ksx-pill sec">Programada</span>'}</li>`).join('')}</ul>` : `<p class="ksx-body-sm" style="margin:0">No hay publicaciones programadas para hoy.</p>`}
        </aside>
      </section>

    </main>`;
  }
  function portalHref(id) {
    const cid = id || S.clientId || (clients()[0] || {}).id || '';
    return cid ? `/client?admin=1&client=${encodeURIComponent(cid)}` : '/client?admin=1';
  }
  const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches'; };
  function whenLabel(iso) {
    const d = dayOf(iso), t = todayStr(), tm = dayOf(new Date(Date.now() + 86400000));
    return `${d === t ? 'hoy' : d === tm ? 'mañana' : new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })} ${hhmm(iso)}`;
  }
  function postThumb(p) {
    const fn = window.karenPostMediaHtml;
    const style = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block';
    if (fn) { try { return fn(p, { style }); } catch {} }
    const u = p.thumbnailUrl || p.mediaUrl || (p.mediaUrls || [])[0];
    return u ? `<img src="${esc(u)}" alt="" loading="lazy" style="${style}" onerror="this.remove()">` : '';
  }

  // ── Tabla de clientes (Inicio y Clientes) ─────────────────────────────────
  const picOf = (c) => c.profilePicUrl || c.instagramSnapshot?.profilePicUrl || c.igAnalytics?.account?.profilePicUrl || '';
  function miniAvatar(c, size = 42) {
    const ini = esc((nameOf(c) || '?').trim().charAt(0).toUpperCase());
    const inner = picOf(c)
      ? `<img src="${esc(picOf(c))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'${ini}'}))" style="width:100%;height:100%;border-radius:50%;object-fit:cover;display:block">`
      : `<span>${ini}</span>`;
    return `<div class="ksd-av" style="width:${size}px;height:${size}px;flex:0 0 auto;border-radius:50%;padding:2px;background:linear-gradient(135deg,#e11d89,#f5b942)"><div style="width:100%;height:100%;border-radius:50%;background:var(--ks-card);border:2px solid var(--ks-ground);box-sizing:border-box;overflow:hidden;display:flex;align-items:center;justify-content:center;font-weight:700;color:var(--ks-gold-text)">${inner}</div></div>`;
  }
  const CFILTERS = [['all', 'Todas'], ['pending', 'Con pendientes'], ['billing', 'Cobro pendiente'], ['no-ig', 'Sin IG']];
  function clientTags(c) {
    const b = billingInfo(c), t = [];
    if ((c.posts || []).some(p => p.status === 'pending_approval') || unreadDms(c).length || pendingComments(c)) t.push('pending');
    if (b.text !== 'Al día') t.push('billing');
    if (!isConnected(c)) t.push('no-ig');
    return t;
  }
  function clientRows() {
    const q = S.search.trim().toLowerCase(), f = S.cfilter || 'all', full = S.section === 'clientes' && !S.clientId;
    const list = clients().filter(c => (!q || (nameOf(c) + ' ' + handleOf(c) + ' ' + (c.niche || '') + ' ' + (c.category || '')).toLowerCase().includes(q)) && (f === 'all' || clientTags(c).includes(f)));
    if (!list.length) return `<tr><td colspan="6" class="ksx-body-sm" style="padding:18px 16px">${q || f !== 'all' ? 'Ningún cliente coincide con la búsqueda.' : 'Todavía no hay clientes. Tocá «Nuevo cliente».'}</td></tr>`;
    return list.map(c => {
      const [, chipText] = connChip(c), [next] = nextPostLabel(c), w = weekStats(c), b = billingInfo(c);
      const ini = esc((nameOf(c) || '?').trim().split(/\s+/).slice(0, 2).map(x => x.charAt(0)).join('').toUpperCase());
      const pic = picOf(c);
      const bTone = b.text === 'Al día' ? 'ter' : b.text === 'Vencido' ? 'err' : 'sec';
      const pct = w.total ? Math.round(w.done / w.total * 100) : 0;
      const avatar = !isConnected(c) && full
        ? `<div class="ksx-av" style="background:var(--md-error-ctr);border:1px solid color-mix(in srgb,var(--md-error) 40%,transparent)"><div style="background:transparent;color:var(--md-on-error-ctr);font-family:'Playfair Display',serif;font-style:italic">${ini}</div></div>`
        : `<div class="ksx-av"${full ? ' style="width:40px;height:40px"' : ''}><div${full ? ` style="background:var(--md-surface-lowest);font-family:'Playfair Display',serif;font-style:italic"` : ''}>${pic ? `<img src="${esc(pic)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createTextNode('${ini}'))">` : ini}</div></div>`;
      if (full) {
        const appr = (c.posts || []).filter(p => p.status === 'pending_approval').length, dms = unreadDms(c).length;
        const pend = !isConnected(c) ? '<span class="ksx-body-sm">Falta conectar Instagram</span>'
          : appr || dms ? `<div style="display:flex;align-items:center;gap:4px">${appr ? `<span class="ksx-pill soft">${appr} por aprobar</span>` : ''}${dms ? `<span class="ksx-body-sm">${dms} DM${dms === 1 ? '' : 's'}${appr ? '' : ' nuevo' + (dms === 1 ? '' : 's')}</span>` : ''}</div>`
          : '<span class="ksx-body-sm c-ter">Todo aprobado</span>';
        const billTone = b.text === 'Al día' ? 'ter' : b.text === 'Vencido' ? 'err' : 'sec';
        const barCls = !isConnected(c) ? ' err' : pct < 70 ? ' gold' : '';
        return `<tr ${clk(c.id)}>
        <td><div style="display:flex;align-items:center;gap:8px">${avatar}<div style="display:flex;flex-direction:column"><span class="ksx-title-md">${esc(nameOf(c))}</span><span class="ksx-body-sm">${esc(handleOf(c))}${c.plan?.name ? ' · ' + esc(c.plan.name) : ''}</span></div></div></td>
        <td><span class="ksx-pill lg ${isConnected(c) ? (c.metaInstagramConnected ? 'ter' : 'neu') : 'err'}">${isConnected(c) ? chipText : 'Sin IG conectado'}</span></td>
        <td>${pend}</td>
        <td>${w.total ? `<div style="display:flex;align-items:center;gap:8px"><span>${w.done} de ${w.total}</span><div class="ksx-bar sm${barCls}"><div style="width:${Math.max(pct, 4)}%"></div></div></div>` : '<span class="c-var">—</span>'}</td>
        <td><span class="ksx-pill lg ${billTone}">${b.text}</span></td>
        <td style="text-align:right"><a href="#" data-a="client" data-id="${esc(c.id)}" class="ksx-act ${appr ? 'pri' : 'ghost'}">Abrir ficha</a></td></tr>`;
      }
      return `<tr ${clk(c.id)}>
        <td><div style="display:flex;align-items:center;gap:8px">${avatar}<div style="display:flex;flex-direction:column"><span class="ksx-title-md">${esc(nameOf(c))}</span><span class="ksx-body-sm">${esc(handleOf(c))}</span></div></div></td>
        <td><span class="ksx-pill lg ${isConnected(c) ? (c.metaInstagramConnected ? 'ter' : 'neu') : 'err'}">${chipText}</span></td>
        <td>${esc(next)}</td>
        <td>${w.total ? `<div style="display:flex;align-items:center;gap:8px"><span>${w.done} de ${w.total}</span><div class="ksx-bar sm${pct < 70 ? ' gold' : ''}"><div style="width:${pct}%"></div></div></div>` : '<span class="c-var">—</span>'}</td>
        <td><span class="ksx-pill lg ${bTone}">${b.text}</span></td>
        <td style="text-align:right"><a href="#" data-a="client" data-id="${esc(c.id)}" class="ksx-act ghost">Abrir</a></td></tr>`;
    }).join('');
  }
  function clientsSection(title = 'Clientes activos') {
    const n = clients().length, f = S.cfilter || 'all';
    return `<section aria-label="Clientes" style="display:flex;flex-direction:column;gap:16px">
      <div class="ksx-between" style="flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:8px"><h2 class="ksx-h2">${title}</h2><span class="ksx-body-sm" style="font-size:13px">${n} cuenta${n === 1 ? '' : 's'}</span></div>
        <div class="ksx-tools">
          <div class="ksx-search">${ic('search')}<input id="ksdSearch" type="search" aria-label="Buscar cliente por marca o cuenta" placeholder="Buscar marca o @cuenta..." value="${esc(S.search)}"></div>
          ${CFILTERS.map(([k, l]) => `<button type="button" data-a="cfilter" data-k="${k}" class="ksx-chip${k === f ? ' on' : ''}">${l}</button>`).join('')}
        </div>
      </div>
      <div class="ksx-table-wrap"><table class="ksx-table">
        <thead><tr><th scope="col">Cliente</th><th scope="col">Conexión</th><th scope="col">Próxima publicación</th><th scope="col">Progreso semanal</th><th scope="col">Estado de cobro</th><th scope="col" style="text-align:right">Acción</th></tr></thead>
        <tbody id="ksdClientsBody">${clientRows()}</tbody></table></div></section>`;
  }
  function renderClientes() {
    const cs = clients(), n = cs.length;
    const cap = (() => { const v = parseInt(localStorage.getItem('ks-agency-capacity') || '', 10); return v > 0 ? v : 25; })();
    const withAppr = cs.filter(c => (c.posts || []).some(p => p.status === 'pending_approval')).length;
    const noIg = cs.filter(c => !isConnected(c)).length;
    const upToDate = cs.filter(c => billingInfo(c).text === 'Al día').length;
    const f = S.cfilter || 'all';
    const kpi = (label, value, sub, icon, o = {}) => `<article class="ksx-card ksx-kpi${o.gold ? ' gold' : ''}">
      <header class="ksx-between"><span class="ksx-label${o.gold ? ' c-sec' : ''}">${label}</span>${ic(icon, 'lg ' + (o.iconTone || ''))}</header>
      <div style="display:flex;align-items:baseline;gap:8px"><span class="ksx-display ${o.tone || ''}">${value}</span><span class="ksx-body-sm ${o.subTone || ''}">${sub}</span></div></article>`;
    return `<main class="ksd-main ksx-main">
      <section class="ksx-hero">
        <div><h1>Cartera de clientes. <em>${n} marca${n === 1 ? '' : 's'} activa${n === 1 ? '' : 's'}.</em></h1>
          <p>Entrá a la ficha de cada marca para revisar su grilla, dossier estratégico, mensajes y cobros.</p></div>
        <div class="ksx-tools">
          ${noIg ? `<button type="button" data-a="cfilter" data-k="no-ig" class="ksx-act" style="gap:4px;background:color-mix(in srgb,var(--md-error-ctr) 80%,transparent) !important;border-color:color-mix(in srgb,var(--md-error) 30%,transparent);color:var(--md-on-error-ctr)">${ic('link_off', 'c-err')}${noIg} sin IG conectado</button>` : ''}
          <button type="button" data-a="nav" data-k="prospectos" class="ksx-act ghost" style="gap:4px">${ic('person_add', 'c-sec')}Importar desde Prospectos</button>
        </div></section>
      <section class="ksx-g4" aria-label="Resumen de la cartera">
        ${kpi('Con piezas por aprobar', withAppr, `marca${withAppr === 1 ? '' : 's'} esperando OK`, 'pending_actions', { gold: true, tone: 'c-sec', iconTone: 'c-sec' })}
        ${kpi('Cuentas activas', n, `de ${cap} cupos`, 'storefront', { iconTone: 'c-ter', subTone: 'c-ter' })}
        ${kpi('IG conectado', n - noIg, noIg ? `${noIg} pendiente${noIg === 1 ? '' : 's'}` : 'todas conectadas', 'verified', { iconTone: 'c-ter', subTone: noIg ? 'c-err' : 'c-ter' })}
        ${kpi('Abonos al día', upToDate, `${n - upToDate} por gestionar`, 'payments', { iconTone: 'c-pri' })}
      </section>
      <section aria-label="Directorio de clientes" style="display:flex;flex-direction:column;gap:16px">
        <div class="ksx-between" style="flex-wrap:wrap">
          <div class="ksx-search" style="flex:0 1 320px">${ic('search')}<input id="ksdSearch" type="search" aria-label="Buscar cliente por marca, rubro o cuenta" placeholder="Buscar marca, rubro o @cuenta..." value="${esc(S.search)}" style="width:100%"></div>
          <div class="ksx-tools" style="gap:4px">${CFILTERS.map(([k, l]) => `<button type="button" data-a="cfilter" data-k="${k}" class="ksx-chip${k === f ? ' on' : ''}">${k === 'all' ? `${l} (${n})` : l}</button>`).join('')}</div>
        </div>
        <div class="ksx-table-wrap"><table class="ksx-table">
          <thead><tr><th scope="col">Cliente &amp; Plan</th><th scope="col">Conexión</th><th scope="col">Pendientes / DMs</th><th scope="col">Progreso semanal</th><th scope="col">Cobro</th><th scope="col" style="text-align:right">Ficha</th></tr></thead>
          <tbody id="ksdClientsBody">${clientRows()}</tbody></table></div>
      </section></main>`;
  }


  // ── 2 · Ficha del cliente ─────────────────────────────────────────────────
  const TABS = [['todo', 'Todo'], ['estrategia', 'Estrategia & Biblia'], ['contenido', 'Contenido'], ['calendario', 'Calendario'], ['mensajes', 'Mensajes'], ['estadisticas', 'Estadísticas'], ['tienda', 'Tienda'], ['ajustes', 'Ajustes']];
  const LEGACY_TABS = ['mensajes', 'estadisticas', 'tienda', 'todo'];
  function fichaHead(c) {
    const b = billingInfo(c), conn = isConnected(c);
    const pend = (c.posts || []).filter(p => PENDING.includes(p.status)).length;
    const msgs = unreadDms(c).length + pendingComments(c);
    const ini = esc((nameOf(c) || '?').trim().split(/\s+/).slice(0, 2).map(x => x.charAt(0)).join('').toUpperCase());
    const av = picOf(c) ? `<img src="${esc(picOf(c))}" alt="" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;display:block">` : ini;
    const perMonth = Number(c.plan?.postsPerMonth || 0) + Number(c.plan?.reelsPerMonth || 0);
    const planTxt = `${esc(c.plan?.name || 'Plan mensual')}${perMonth ? ` · ${perMonth} piezas/mes` : ''}`;
    const bTone = b.text === 'Al día' ? 'ter' : b.text === 'Vencido' ? 'err' : 'sec';
    const sub = [c.niche || c.category, c.city, c.autoPublisher === false ? 'Publicación automática pausada' : 'Publicación automática activa'].filter(Boolean).map(esc).join(' · ');
    return `<section class="ksx-ficha" aria-label="Ficha del cliente"><div class="ksx-ficha-in">
      <div class="ksx-between" style="flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:16px;min-width:0">
          <a href="#" data-a="back" aria-label="Volver a Clientes" title="Volver a Clientes" class="ksx-icon-btn" style="width:36px;height:36px;flex:0 0 auto">${ic('arrow_back')}</a>
          <div class="ksx-av" style="width:48px;height:48px;box-shadow:var(--md-shadow-md)"><div style="background:var(--md-surface-lowest);font:italic 600 15px 'Playfair Display',serif">${av}</div></div>
          <div style="display:flex;flex-direction:column;min-width:0">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px"><h1 class="ksx-h2" style="font-size:22px">${esc(nameOf(c))}</h1><span class="ksx-body-sm" style="font-size:13px">${esc(handleOf(c))}</span><span class="ksx-pill sec">${planTxt}</span><span class="ksx-pill ${bTone}">${b.text}</span></div>
            <span class="ksx-body-sm">${sub}</span></div>
        </div>
        <div class="ksx-tools">
          <span class="${conn ? 'ksx-chip-ok' : 'ksx-chip-bad'}" style="cursor:default"><span class="ksx-dot" aria-hidden="true" style="animation:none"></span>${conn ? 'Instagram conectado' : 'Instagram sin conectar'}</span>
          <a href="${portalHref(c.id)}" target="_blank" rel="noopener" class="ksx-act ghost" style="gap:4px">${ic('person', 'c-sec')}Ver su portal</a>
        </div>
      </div>
      <nav aria-label="Pestañas de la ficha del cliente" role="tablist" class="ksd-tabs ksx-tabs">
        ${TABS.map(([k, l]) => {
          const on = k === S.tab;
          const extra = k === 'calendario' && pend ? `<span class="ksx-count" style="background:var(--md-surface-high);color:var(--md-secondary)">${pend}</span>` : k === 'mensajes' && msgs ? `<span class="ksx-count">${msgs}</span>` : '';
          return `<a href="#" role="tab" aria-selected="${on}" data-a="tab" data-k="${k}" class="${on ? 'on' : ''}">${l}${extra}</a>`;
        }).join('')}
      </nav></div></section>`;
  }

  // «Todo»: resumen compacto arriba (el material, simulador, notas y publicados siguen debajo)
  function renderTodoSummary(c) {
    const posts = c.posts || [];
    const analytics = c.igAnalytics || c.instagramSnapshot?.insights || null, acc = analytics?.account || {};
    const fmt = (n) => Number(n || 0).toLocaleString('es-AR');
    const short = (n) => { n = Number(n || 0); return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1).replace('.0', '') + 'K' : fmt(n); };
    const followers = Number(acc.followers ?? c.metrics?.followers ?? c.instagramSnapshot?.followers ?? 0);
    const ym = new Date().toISOString().slice(0, 7);
    const month = (Array.isArray(c.monthlyStats) ? c.monthlyStats : []).find(m => m.month === ym) || null;
    const now = Number(month?.followersEnd ?? followers);
    const start = Number(month?.followersStart ?? c.metrics?.followersStart ?? now);
    const gain = start > 0 ? now - start : 0;
    const goal = Number(month?.followersGoal || c.metrics?.monthlyFollowersGoal || Math.max(start + 100, Math.round(start * 1.15)));
    const gPct = now > start ? Math.min(100, Math.round((now - start) / Math.max(1, goal - start) * 100)) : 0;
    const perMonth = Number(c.plan?.postsPerMonth || 0) + Number(c.plan?.reelsPerMonth || 0);
    const pubMonth = posts.filter(p => p.status === 'published' && String(p.publishedAt || '').slice(0, 7) === ym).length;
    const objs = (c.objectives || []).slice(0, 1);
    const tile = (label, value, tone = '') => `<div style="border-radius:12px;background:color-mix(in srgb,var(--md-surface-ctr) 60%,transparent);padding:8px 12px"><span class="ksx-label">${label}</span><p class="ksx-h2 ${tone}" style="margin:2px 0 0;font-variant-numeric:tabular-nums">${value}</p></div>`;
    const objectives = `<details class="ksx-card" style="padding:16px 24px;gap:0">
      <summary class="ksx-between" style="cursor:pointer;list-style:none;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:8px">${ic('track_changes', 'lg c-pri')}<span class="ksx-title-md">Objetivos &amp; Seguidores</span><div class="ksx-bar gold" style="width:128px;height:6px"><div style="width:${gPct}%"></div></div></div>
        <div style="display:flex;align-items:center;gap:8px">${gain ? `<span class="ksx-pill ter">${gain > 0 ? '+' : ''}${fmt(gain)} este mes</span>` : ''}<span class="ksx-label">Ver detalle ▾</span></div></summary>
      <div class="ksx-g3x" style="margin-top:16px;padding-top:16px;border-top:1px solid rgba(var(--md-on-surface-rgb),.1)">
        ${tile('Meta mensual seguidores', `${fmt(now)} / ${fmt(goal)}`)}
        ${objs.map(o => tile(esc(o.title || 'Objetivo'), `${fmt(o.current)} / ${fmt(o.target)}${o.unit ? ' ' + esc(o.unit) : ''}`, (o.current || 0) >= (o.target || 1) ? 'c-ter' : '')).join('') || tile('Mensajes sin responder', fmt(unreadDms(c).length + pendingComments(c)), 'c-pri')}
        ${tile('Piezas del plan', perMonth ? `${pubMonth} / ${perMonth}` : fmt(pubMonth), 'c-sec')}
      </div></details>`;
    const unread = unreadDms(c).length + pendingComments(c);
    const inbox = `<div class="ksx-card ksx-between" style="flex-direction:row;padding:16px 24px;flex-wrap:wrap">
      <div style="display:flex;align-items:center;gap:8px">${ic('forum', 'lg c-pri')}<span class="ksx-title-md">Bandeja de Mensajes</span>${unread ? `<span class="ksx-pill pri">${unread} sin leer</span>` : '<span class="ksx-pill ter">Al día</span>'}</div>
      <a href="#" data-a="tab" data-k="mensajes" class="ksx-link" style="font-size:12px">Abrir / Filtrar →</a></div>`;
    const upcoming = posts.filter(p => PENDING.includes(p.status)).sort((x, y) => String(x.scheduledAt || '9').localeCompare(String(y.scheduledAt || '9')));
    const sched = upcoming.filter(p => p.status === 'scheduled' || p.status === 'pending_publish').length;
    const pcard = (p) => {
      const appr = p.status === 'pending_approval';
      const when = p.scheduledAt ? whenLabel(p.scheduledAt).replace(/^hoy/, 'Hoy').replace(/^mañana/, 'Mañana') : 'Sin fecha';
      return `<div style="border-radius:16px;background:color-mix(in srgb,var(--md-surface-ctr) 60%,transparent);border:1px solid ${appr ? 'color-mix(in srgb,var(--md-primary) 40%,transparent)' : 'rgba(var(--md-on-surface-rgb),.1)'};padding:16px;display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0">
        <div style="min-width:0"><span class="ksx-label ${appr ? 'c-pri' : 'c-sec'}">${esc(when)} · ${typeLabel(p).toUpperCase()}</span><p class="ksx-title-md" style="margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.title || p.caption?.slice(0, 50) || 'Publicación')}</p></div>
        ${appr ? `<button type="button" data-a="approve" data-cid="${esc(c.id)}" data-id="${esc(p.id)}" class="ksx-act pri" style="flex:0 0 auto">Aprobar</button>` : '<span class="ksx-pill ter" style="flex:0 0 auto">AUTO</span>'}</div>`;
    };
    const pending = `<section class="ksx-card">
      <div class="ksx-between" style="flex-wrap:wrap"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${ic('inventory_2', 'lg c-sec')}<h2 class="ksx-h2">Pendientes &amp; Programación</h2><span class="ksx-pill sec">${upcoming.length} POSTS · ${sched} PROG.</span></div>
        <a href="#" data-a="tab" data-k="calendario" class="ksx-act ghost">Calendario</a></div>
      ${upcoming.length ? `<div class="ksx-g3x">${upcoming.slice(0, 3).map(pcard).join('')}</div>${upcoming.length > 3 ? `<a href="#" data-a="tab" data-k="calendario" class="ksx-link" style="align-self:flex-end">Ver los ${upcoming.length} en el calendario →</a>` : ''}` : '<p class="ksx-body-sm" style="margin:0">No hay publicaciones pendientes ni programadas.</p>'}
    </section>`;
    const reach = Number(acc.reach28d ?? c.metrics?.reachMonthly ?? 0), views = Number(acc.views28d ?? 0), pv = Number(acc.profileViews28d ?? 0);
    let eng = Number(acc.engagementRate ?? c.metrics?.engagementRate ?? 0);
    if (!eng && followers > 0) { const it = Number(acc.totalInteractions28d ?? acc.accountsEngaged28d ?? 0); if (it > 0) eng = Number((it / followers * 100).toFixed(2)); }
    const ts = analytics?.updatedAt || c.instagramSnapshot?.scrapedAt;
    const st = (label, value, sub, tone = '') => `<div style="border-radius:16px;background:color-mix(in srgb,var(--md-surface-ctr) 70%,transparent);border:1px solid rgba(var(--md-on-surface-rgb),.1);padding:16px;display:flex;flex-direction:column;gap:4px"><span class="ksx-label">${label}</span><span class="ksx-display ${tone}" style="font-size:28px;line-height:36px">${value}</span><span class="ksx-body-sm">${sub}</span></div>`;
    const stats = `<section class="ksx-card">
      <div class="ksx-between" style="flex-wrap:wrap"><div><span class="ksx-label c-ter" style="letter-spacing:.05em">ANALÍTICA PROPIA · BOT SCRAPER IG + CRM</span><h2 class="ksx-h2">Estadísticas de la Cuenta</h2></div>
        <div class="ksx-tools">${c.instagramSnapshot || analytics ? '<span class="ksx-pill sec">BOT SCRAPER IG (PROPIO)</span>' : '<span class="ksx-pill neu">Sin sincronizar</span>'}${ts ? `<span class="ksx-body-sm">Actualizado: ${new Date(ts).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' })}</span>` : ''}<a href="#" data-a="tab" data-k="estadisticas" class="ksx-act pri">Ver más</a></div></div>
      <div class="ksx-g5">
        ${st('SEGUIDORES', fmt(followers), gain ? `${gain > 0 ? '+' : ''}${fmt(gain)} este mes` : 'Cuenta activa')}
        ${st('ENGAGEMENT RATE', eng > 0 ? `${eng}%` : '—', (acc.avgLikes || acc.avgComments) ? `${fmt(acc.avgLikes)} likes · ${fmt(acc.avgComments)} com.` : 'Promedio por publicación', 'c-pri')}
        ${st('ALCANCE (28 DÍAS)', reach ? short(reach) : '—', 'Panel profesional IG')}
        ${st('VISTAS / REPROD.', views ? short(views) : '—', pv ? `${fmt(pv)} visitas al perfil` : 'Últimos 28 días', 'c-sec')}
        ${st('VENTAS POR DM', fmt(c.metrics?.dmSalesCount), 'Cargadas en el CRM', 'c-ter')}
      </div></section>`;
    const shop = `<div class="ksx-card ksx-between" style="flex-direction:row;padding:16px 24px;flex-wrap:wrap">
      <div style="display:flex;align-items:center;gap:8px">${ic('storefront', 'lg c-sec')}<div><span class="ksx-label" style="display:block">TIENDACLOUD</span><span class="ksx-title-md">Tienda Online, Productos &amp; Stock</span></div></div>
      <a href="#" data-a="tab" data-k="tienda" class="ksx-act pri">Abrir tienda</a></div>`;
    return `<main class="ksd-main ksx-main" style="padding-top:24px;padding-bottom:8px;gap:16px">${inbox}${pending}${stats}${shop}</main>`;
  }

  const KS_TYPES_META = [
    ['A', 'Problemas cotidianos'], ['B', 'Educación'], ['C', 'Mitos y realidades'],
    ['D', 'Preguntas y debates'], ['E', 'Entretenimiento'], ['F', 'Demostraciones'], ['G', 'Historias reales']
  ];

  function renderEstrategia(c) {
    const d = c.nicheDossier || {};
    const researched = Boolean(d.researchedAt);
    const clientDone = Boolean(d.clientCompletedAt);
    const cutoff = Date.now() - 30 * 86400_000;
    const counts = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, G: 0 };
    (c.posts || []).forEach(p => {
      if (!p || p.status === 'discarded') return;
      const ts = p.publishedAt || p.scheduledAt || p.createdAt;
      if (ts && new Date(ts).getTime() < cutoff) return;
      const code = String(p.contentType || p.productionSheet?.contentType || '').trim().charAt(0).toUpperCase();
      if (counts[code] !== undefined) counts[code]++;
    });
    const targets = d.contentMixTargets || { A: 3, B: 3, C: 3, D: 2, E: 3, F: 3, G: 3 };
    const series = Array.isArray(d.recurringSeries) ? d.recurringSeries : [];
    const lines = (arr) => Array.isArray(arr) ? arr.join('\n') : String(arr || '');
    const ta = (id, label, hint, v, rows = 3) => `<label style="display:flex;flex-direction:column;gap:4px;font-size:13px"><strong>${label}</strong><span style="${T.muted}">${hint}</span><textarea id="${id}" rows="${rows}" style="width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-deep);color:var(--ks-text);font-size:13px;resize:vertical">${esc(v)}</textarea></label>`;

    return `<div class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:20px 32px 60px;display:flex;flex-direction:column;gap:18px">
      <section style="${T.card}">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
          <div>
            <h2 style="${T.h2}">📖 Dossier de Investigación del Nicho</h2>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
              <span style="${researched ? T.ok : T.bad}">${researched ? `✅ Investigado (${d.researchProvider || 'IA'})` : '⚠️ Falta investigar nicho'}</span>
              <span style="${clientDone ? T.ok : 'padding:4px 10px;border-radius:999px;background:rgba(245,185,66,0.14);color:var(--ks-gold-text);font-size:12px'}">${clientDone ? '💬 Cliente cargó datos reales' : '⏳ Cliente aún no completó su ficha'}</span>
            </div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button type="button" data-a="researchDossier" data-id="${esc(c.id)}" style="${T.btnGrad}">🔍 Investigar nicho con IA</button>
            <button type="button" data-a="saveDossierAdmin" data-id="${esc(c.id)}" style="${T.btnGold}">💾 Guardar Dossier</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;margin-top:10px">
          ${ta('ksdDosFacts', '✅ Datos comprobados (hechos reales)', 'Solo datos confirmados por el cliente, DMs o métricas reales (1 por línea).', lines(d.verifiedFacts), 4)}
          ${ta('ksdDosHyp', '🧪 Hipótesis creativas (a validar)', 'Ángulos o dolores propuestos para testear con contenido.', lines(d.creativeHypotheses), 4)}
          ${ta('ksdDosPain', '😣 Dolores del público', 'Frustraciones reales que vive la audiencia.', lines(d.painPoints))}
          ${ta('ksdDosFreq', '❓ Preguntas frecuentes', 'Dudas que llegan por WhatsApp, DM o comentarios.', lines(d.frequentQuestions))}
          ${ta('ksdDosMistakes', '⚠️ Errores comunes', 'Equivocaciones habituales antes de contratar/comprar.', lines(d.commonMistakes))}
          ${ta('ksdDosMyths', '🔥 Mitos y realidades', 'Creencias falsas del rubro para desmentir.', lines(d.industryMyths))}
          ${ta('ksdDosDebate', '💬 Temas de debate', 'Dilemas que generan opiniones y comentarios.', lines(d.debateTopics))}
          ${ta('ksdDosNever', '🚫 Nunca decir en esta marca', 'Frases prohibidas, promesas irreales o palabras que no van.', lines(d.voiceAndLimits?.neverSay))}
        </div>
      </section>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px">
        <section style="${T.card}">
          <h2 style="${T.h2}">📊 Balance de los 7 tipos (últimos 30 días)</h2>
          <p style="${T.muted}">La Biblia exige variar entre los 7 formatos (A–G) para no aburrir ni repetir plantillas.</p>
          <div style="display:flex;flex-direction:column;gap:8px">
            ${KS_TYPES_META.map(([code, label]) => {
              const done = counts[code] || 0, tgt = Number(targets[code] ?? 3);
              const pct = tgt ? Math.min(100, Math.round((done / tgt) * 100)) : 100;
              return `<div style="padding:8px 10px;border-radius:10px;background:var(--ks-navy)">
                <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px"><strong>${code} · ${label}</strong><span style="color:${done < tgt ? 'var(--ks-gold-text)' : 'var(--ks-green-text)'}">${done} / ${tgt}</span></div>
                <div style="height:6px;border-radius:999px;background:rgba(var(--ks-ink-rgb),0.08);overflow:hidden"><div style="height:100%;width:${pct}%;background:${done < tgt ? '#f5b942' : '#10b981'}"></div></div>
              </div>`;
            }).join('')}
          </div>
        </section>

        <section style="${T.card}">
          <h2 style="${T.h2}">🎬 Series con continuidad</h2>
          <p style="${T.muted}">Personajes, escenarios o temas recurrentes para que la audiencia espere el próximo episodio.</p>
          <div style="display:flex;flex-direction:column;gap:8px">
            ${series.length ? series.map((s, idx) => `<div style="${T.row};justify-content:space-between">
              <div style="min-width:0"><strong>${esc(s.title)}</strong><div style="${T.muted}">${esc(s.premise || s.nextEpisodeIdea || '')}</div></div>
              <button type="button" data-a="delSeries" data-id="${esc(c.id)}" data-idx="${idx}" style="border:0;background:transparent;color:var(--ks-rose-text);cursor:pointer;font-size:16px" title="Quitar serie">✕</button>
            </div>`).join('') : `<div style="${T.muted}">Todavía no hay series activas. Creá una abajo o usá «Investigar nicho con IA».</div>`}
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;padding-top:10px;border-top:1px solid rgba(var(--ks-ink-rgb),0.08)">
            <input id="ksdNewSeriesTitle" placeholder="Nombre de la serie (ej: Errores en el consultorio)" style="padding:10px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-deep);color:var(--ks-text);font-size:13px">
            <input id="ksdNewSeriesPremise" placeholder="Premisa o próximo episodio" style="padding:10px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-deep);color:var(--ks-text);font-size:13px">
            <button type="button" data-a="addSeries" data-id="${esc(c.id)}" style="${T.btnBox};align-self:flex-start">+ Agregar serie</button>
          </div>
        </section>
      </div>
    </div>`;
  }

  // Contenido: material + celular
  function uploadStatusInfo(c, u) {
    if (u.status === 'trashed') return { state: 'trashed', post: null };
    const posts = c.posts || [];
    const matching = posts.filter(p =>
      p.sourceUploadId === u.id ||
      (Array.isArray(p.sourceUploadIds) && p.sourceUploadIds.includes(u.id)) ||
      (u.url && (p.mediaUrl === u.url || (Array.isArray(p.mediaUrls) && p.mediaUrls.includes(u.url)))) ||
      (u.groupId && p.groupId === u.groupId)
    );
    const pub = matching.find(p => p.status === 'published');
    if (pub) return { state: 'published', post: pub };
    const sched = matching.find(p => ['pending_publish', 'scheduled', 'pending_approval'].includes(p.status));
    if (sched) return { state: 'scheduled', post: sched };
    if (u.status === 'used' || (u.usageCount || 0) > 0) return { state: 'published', post: null };
    return { state: 'available', post: null };
  }
  function matList(c) {
    const sel = g('selectedUploadIds');
    const raw = (c.uploads || []).filter(u => (u.targetFormat || 'feed') !== 'photo_bank');
    const infoMap = new Map();
    const groupState = new Map();
    raw.forEach(u => {
      const info = uploadStatusInfo(c, u);
      infoMap.set(u.id, info);
      if (u.groupId && info.state !== 'trashed') {
        const prev = groupState.get(u.groupId);
        if (!prev || (info.state === 'published') || (info.state === 'scheduled' && prev.state === 'available')) {
          groupState.set(u.groupId, info);
        }
      }
    });
    const stateOf = (u) => u.status === 'trashed' ? infoMap.get(u.id) : (u.groupId ? (groupState.get(u.groupId) || infoMap.get(u.id)) : infoMap.get(u.id));
    const counts = { available: 0, scheduled: 0, published: 0, trashed: 0 };
    raw.forEach(u => { const k = stateOf(u).state; counts[k] = (counts[k] || 0) + 1; });
    const list = raw.filter(u => {
      const st = stateOf(u).state;
      if (S.matFilter === 'trashed') return st === 'trashed';
      if (st === 'trashed') return false;
      if (S.matFilter === 'scheduled') return st === 'scheduled';
      if (S.matFilter === 'published') return st === 'published';
      if (st !== 'available') return false;
      if (S.matFilter === 'photo') return u.type !== 'video';
      if (S.matFilter === 'video') return u.type === 'video';
      return true;
    });
    return { all: raw, list, counts, stateOf, sel };
  }
  function durLabel(u) {
    const s = Number(u.durationSec || u.duration || 0);
    return s > 0 ? `${Math.floor(s / 60)}:${pad(Math.round(s % 60))}` : '▶';
  }
  function matCell(u, i, sel, inFolder = false, info = null) {
    const order = [...sel].indexOf(u.id);
    const on = order >= 0;
    const isTrashed = u.status === 'trashed';
    const bg = i % 2 ? '#1e2a52' : '#2a1d3f';
    const src = u.thumbnailUrl || (u.type !== 'video' ? u.url : '');
    const media = src ? `<img src="${esc(src)}" alt="" loading="eager" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:12px" onerror="window.karenShowVideoPlaceholder ? window.karenShowVideoPlaceholder(this, '🖼️', 'Imagen no disponible') : this.remove()">`
      : u.type === 'video' && u.url ? `<video src="${esc(u.url)}#t=0.5" preload="metadata" muted playsinline style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:12px"></video>` : '';
    const rmBtn = inFolder && !isTrashed ? `<button type="button" data-a="carRemove" data-gid="${esc(u.groupId)}" data-id="${esc(u.id)}" title="Quitar del carrusel" style="position:absolute;top:6px;right:6px;width:24px;height:24px;border-radius:50%;border:0;background:rgba(var(--ks-ground-rgb),0.82);color:var(--ks-rose-text);font-size:13px;font-weight:700;cursor:pointer;z-index:3">×</button>` : '';
    const editBtn = !isTrashed && u.type !== 'video' ? `<button type="button" data-a="editPhoto" data-id="${esc(u.id)}" title="Editar foto" style="position:absolute;right:7px;bottom:7px;z-index:4;border:1px solid rgba(var(--ks-ink-rgb),.24);border-radius:7px;padding:4px 6px;background:rgba(var(--ks-ground-rgb),.84);color:var(--ks-text);cursor:pointer">✏️</button>` : '';
    const restoreBtn = isTrashed ? `<button type="button" data-a="restorePhoto" data-id="${esc(u.id)}" title="Restaurar desde papelera" style="position:absolute;top:7px;left:38px;z-index:4;border:1px solid rgba(110,231,183,.45);border-radius:7px;padding:4px 6px;background:rgba(6,78,59,.9);color:var(--ks-green-text);cursor:pointer">↩</button>` : '';
    const deleteBtn = `<button type="button" data-a="${isTrashed ? 'deletePhoto' : 'trashPhoto'}" data-id="${esc(u.id)}" title="${isTrashed ? 'Eliminar definitivamente' : 'Mover a papelera'}" style="position:absolute;top:7px;left:7px;z-index:4;border:1px solid rgba(251,113,133,.42);border-radius:7px;padding:4px 6px;background:${isTrashed ? 'rgba(127,29,29,.9)' : 'rgba(3,6,14,.84)'};color:var(--ks-rose-text);cursor:pointer">🗑️</button>`;
    let statusBadge = '';
    if (!isTrashed && info?.state === 'published') {
      const dt = info.post?.publishedAt ? whenLabel(info.post.publishedAt) : (u.usedAt ? whenLabel(u.usedAt) : 'Publicado');
      const link = info.post?.igPostUrl ? `<a href="${esc(info.post.igPostUrl)}" target="_blank" rel="noopener" style="color:#040712;text-decoration:underline;margin-left:4px" onclick="event.stopPropagation()">Ver ↗</a>` : '';
      statusBadge = `<span style="position:absolute;bottom:7px;left:7px;max-width:calc(100% - 46px);padding:2px 6px;border-radius:6px;background:rgba(16,185,129,0.92);color:#040712;font-size:10px;font-weight:800;z-index:3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">✓ ${esc(dt)}${link}</span>`;
    } else if (!isTrashed && info?.state === 'scheduled') {
      const dt = info.post?.scheduledAt ? whenLabel(info.post.scheduledAt) : 'Programado';
      statusBadge = `<span style="position:absolute;bottom:7px;left:7px;max-width:calc(100% - 46px);padding:2px 6px;border-radius:6px;background:rgba(245,185,66,0.92);color:#040712;font-size:10px;font-weight:800;z-index:3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">⏰ ${esc(dt)}</span>`;
    }
    const photoState = u.photoEnhancement;
    const photoBadge = !statusBadge && photoState ? `<span title="Foto procesada" style="position:absolute;left:7px;bottom:7px;z-index:3;padding:3px 5px;border-radius:6px;background:rgba(var(--ks-ground-rgb),.84);font-size:11px">${photoState.enhanced ? '✨' : ''}${photoState.filter && photoState.filter !== 'none' ? '🎨' : ''}</span>` : '';
    const action = !isTrashed && S.selectMode ? 'pick' : 'viewMedia';
    return `<div data-a="${action}" data-id="${esc(u.id)}" draggable="${!isTrashed}" data-drag-id="${esc(u.id)}" title="${esc(isTrashed ? 'En papelera' : (S.selectMode ? 'Seleccionar material' : 'Abrir y reproducir'))}" style="aspect-ratio:1/1;border-radius:14px;background:${bg};border:2px solid ${on ? '#f5b942' : 'transparent'};box-sizing:border-box;position:relative;cursor:pointer">
      ${media}${on ? `<span style="position:absolute;top:8px;left:8px;width:24px;height:24px;border-radius:7px;background:#f5b942;color:#040712;font-size:13px;font-weight:800;display:flex;align-items:center;justify-content:center;z-index:2">${order + 1}</span>` : ''}
      ${rmBtn}
      ${statusBadge}${photoBadge}${editBtn}${restoreBtn}${deleteBtn}
      ${u.type === 'video' ? `<span style="position:absolute;bottom:8px;right:8px;padding:2px 8px;border-radius:6px;background:rgba(0,0,0,0.7);font-size:12px;z-index:2">${durLabel(u)}</span>` : ''}</div>`;
  }
  function carouselFolderCard(gid, items, info, idx) {
    const cover = items[0];
    const name = cover.groupName || `Carrusel ${items.length} fotos`;
    const bg = idx % 2 ? '#1e2a52' : '#2a1d3f';
    const src = cover.thumbnailUrl || (cover.type !== 'video' ? cover.url : '');
    const media = src ? `<img src="${esc(src)}" alt="" loading="lazy" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`
      : cover.type === 'video' && cover.url ? `<video src="${esc(cover.url)}#t=0.5" preload="metadata" muted playsinline style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video>` : '';
    const statusBadge = info?.state === 'scheduled'
      ? `<span style="position:absolute;bottom:8px;left:8px;padding:2px 8px;border-radius:6px;background:rgba(245,185,66,0.92);color:#040712;font-size:10.5px;font-weight:800;z-index:2">⏰ ${info.post?.scheduledAt ? whenLabel(info.post.scheduledAt) : 'Programado'}</span>`
      : info?.state === 'published'
        ? `<span style="position:absolute;bottom:8px;left:8px;padding:2px 8px;border-radius:6px;background:rgba(16,185,129,0.92);color:#040712;font-size:10.5px;font-weight:800;z-index:2">✓ ${info.post?.publishedAt ? whenLabel(info.post.publishedAt) : 'Publicado'}${info.post?.igPostUrl ? ` <a href="${esc(info.post.igPostUrl)}" target="_blank" rel="noopener" style="color:#040712;text-decoration:underline;margin-left:3px" onclick="event.stopPropagation()">Ver ↗</a>` : ''}</span>`
        : '';
    return `<div data-a="openFolder" data-gid="${esc(gid)}" style="border-radius:14px;background:var(--ks-card);border:1px solid rgba(245,185,66,0.35);overflow:hidden;display:flex;flex-direction:column;cursor:pointer">
      <div style="aspect-ratio:1/1;background:${bg};position:relative;overflow:hidden">
        ${media}
        <span style="position:absolute;top:8px;left:8px;padding:3px 8px;border-radius:8px;background:rgba(var(--ks-ground-rgb),0.82);color:var(--ks-gold-text);font-size:11px;font-weight:700;z-index:2">🧩 ${items.length} fotos</span>
        ${statusBadge}
      </div>
      <div style="padding:8px 10px;display:flex;align-items:center;gap:4px">
        <div style="flex:1;min-width:0;font-size:12px;font-weight:700;color:var(--ks-gold-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(name)}">${esc(name)}</div>
        <button type="button" data-a="carRename" data-gid="${esc(gid)}" title="Cambiar nombre" style="width:26px;height:26px;border-radius:7px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:transparent;color:var(--ks-text-soft);font-size:12px;cursor:pointer;flex:0 0 auto">✏️</button>
        <button type="button" data-a="carAdd" data-gid="${esc(gid)}" title="Agregar fotos" style="width:26px;height:26px;border-radius:7px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:transparent;color:var(--ks-text-soft);font-size:13px;font-weight:700;cursor:pointer;flex:0 0 auto">+</button>
        <button type="button" data-a="carPublish" data-gid="${esc(gid)}" title="${info?.state === 'available' ? 'Publicar o programar' : 'Volver a usar'}" style="width:26px;height:26px;border-radius:7px;border:0;background:rgba(245,185,66,0.2);color:var(--ks-gold-text);font-size:12px;cursor:pointer;flex:0 0 auto">🚀</button>
      </div>
    </div>`;
  }
  function phoneCell(html, i, nuevo) {
    return `<div style="aspect-ratio:4/5;background:${i % 2 ? '#1e2a52' : '#2a1d3f'};position:relative;overflow:hidden;${nuevo ? 'outline:2px solid #f5b942;outline-offset:-2px' : ''}">${html || ''}${nuevo ? '<span style="position:absolute;top:5px;right:5px;padding:1px 5px;border-radius:5px;background:#f5b942;color:#040712;font-size:9px;font-weight:800;z-index:2">NUEVO</span>' : ''}</div>`;
  }
  function phone(c, sel) {
    const published = (c.posts || []).filter(p => p.status === 'published');
    const filt = S.phoneTab === 'reels' ? published.filter(p => p.type === 'reel') : S.phoneTab === 'stories' ? published.filter(p => p.type === 'story') : published.filter(p => p.type !== 'reel' && p.type !== 'story');
    const cells = [];
    const firstSel = (c.uploads || []).find(u => u.id === [...sel][0]);
    if (firstSel) {
      const src = firstSel.thumbnailUrl || (firstSel.type !== 'video' ? firstSel.url : '');
      const cellMedia = src
        ? `<img src="${esc(src)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`
        : (firstSel.type === 'video' && firstSel.url
          ? `<video src="${esc(firstSel.url)}#t=0.5" preload="metadata" muted playsinline style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video>`
          : '');
      cells.push(phoneCell(cellMedia, 0, true));
    }
    filt.slice().sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))).slice(0, 6 - cells.length).forEach(p => cells.push(phoneCell(postThumb(p), cells.length, false)));
    while (cells.length < 6) cells.push(phoneCell('', cells.length, false));
    const tabBtn = (k, l) => `<div data-a="phoneTab" data-k="${k}" style="flex:1;padding:8px;cursor:pointer;${S.phoneTab === k ? 'border-bottom:2px solid #fff;font-weight:700' : 'color:var(--ks-text-muted)'}">${l}</div>`;
    const av = picOf(c) ? `<img src="${esc(picOf(c))}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover;border:2px solid #000;box-sizing:border-box">` : `<div style="width:100%;height:100%;border-radius:50%;background:var(--ks-raised);border:2px solid #000;box-sizing:border-box"></div>`;
    return `<aside aria-label="Vista previa en el celular" class="ksd-phone" style="flex:1 1 330px;max-width:360px;min-width:0;display:flex;flex-direction:column;gap:10px">
      <div style="border-radius:38px;padding:10px;background:var(--ks-card);border:1px solid rgba(245,185,66,0.45);box-shadow:0 24px 60px rgba(0,0,0,0.65)">
        <div class="ks-phone-screen" style="border-radius:30px;background:#000;overflow:hidden">
          <div style="display:flex;justify-content:space-between;padding:10px 18px 4px;font-size:12px;font-weight:700"><span>9:41</span><span>5G</span></div>
          <div style="text-align:center;font-weight:700;font-size:14px;padding:4px 0 8px">${esc(handleOf(c))}</div>
          <div style="display:flex;align-items:center;gap:12px;padding:0 14px 10px">
            <div style="width:64px;height:64px;${T.ring}">${av}</div>
            <div style="flex:1;display:flex;justify-content:space-around;text-align:center;font-size:12px"><div><strong style="font-size:15px">${published.length.toLocaleString('es-AR')}</strong><br>posts</div><div><strong style="font-size:15px">${Number(c.metrics?.followers || 0).toLocaleString('es-AR')}</strong><br>seguidores</div></div>
          </div>
          <div style="display:flex;border-top:1px solid #222;font-size:12px;text-align:center">${tabBtn('feed', 'Feed')}${tabBtn('reels', 'Reels')}${tabBtn('stories', 'Historias')}</div>
          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px">${cells.join('')}</div>
        </div></div>
      <p style="margin:0;color:var(--ks-text-muted);font-size:13px;text-align:center">El celular muestra cómo queda el perfil con lo que vas eligiendo.</p></aside>`;
  }
  // Los de la papelera no cuentan como material de la carpeta (se ven solo en «🗑️ Papelera»)
  const isAvatarUpload = (u) => Boolean(u && u.status !== 'trashed' && (u.category === 'avatar' || u.groupId === 'folder_avatar' || u.isAvatarHook));
  // Sector «MI clon»: separado de «Avatar», usa la misma foto del Avatar y genera frases rioplatenses sin repetir.
  const isCloneUpload = (u) => Boolean(u && u.status !== 'trashed' && (u.category === 'mi_clon' || u.groupId === 'folder_mi_clon' || u.isCloneVideo));
  const CLONE_JOIN_MODES = { dinamico: 'Dinámico (micro-zoom + crossfade)', directo: 'Directo (corte limpio + crossfade)' };
  const CLONE_PHRASE_GROUPS = [
    { key: 'arranques', label: 'Arranques', phrases: ['Mirá, te digo la verdad.', 'Escuchá esto.', 'Bueno, a ver...', 'La verdad que...', '¿Sabés qué pasa?', '¿Viste cuando pasa esto?'] },
    { key: 'transiciones', label: 'Transiciones', phrases: ['Y aparte...', 'Encima...', 'Igual, ojo con esto.', 'El tema es que...', 'Pasa que...', 'O sea, para que te des una idea...', 'Básicamente funciona así.', 'Por eso mismo...', 'Entonces ahí...', 'Así que fijate.'] },
    { key: 'enfasis', label: 'Énfasis', phrases: ['Posta que sí.', 'En serio te digo.', 'Esto es clave.', 'Es un golazo.', 'Literal, tal cual.', 'Olvidate.', 'Sirve un montón.', 'Es re fácil de aplicar.'] },
    { key: 'suavizadores', label: 'Suavizadores', phrases: ['Por ahí te conviene esto.', 'Al principio abruma un poco, ¿viste?', 'Medio que cuesta arrancar.', '¿Me explico?', '¿Se entiende?'] },
    { key: 'cierres', label: 'Cierres', phrases: ['Así que nada...', 'Probalo hoy y después me contás.', 'Fijate qué te parece y lo vemos.', 'Cualquier cosa me escribís.'] }
  ];
  const CLONE_DEFAULT_PHRASES = CLONE_PHRASE_GROUPS.flatMap(g => g.phrases);
  const clonePhraseKey = h => String(h || '').replace(/×/g, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();
  function sortCloneItems(items) {
    const firstSeen = new Map();
    items.forEach((u, i) => { const k = u.cloneSourceId || u.id; if (!firstSeen.has(k)) firstSeen.set(k, i); });
    return [...items].sort((a, b) => {
      const aFull = a.cloneType === 'complete' ? 0 : 1;
      const bFull = b.cloneType === 'complete' ? 0 : 1;
      if (aFull !== bFull) return aFull - bFull;
      const ka = firstSeen.get(a.cloneSourceId || a.id), kb = firstSeen.get(b.cloneSourceId || b.id);
      return ka !== kb ? ka - kb : (a.clonePhraseIndex ?? 0) - (b.clonePhraseIndex ?? 0);
    });
  }
  const avatarHooksCache = new Map();
  // Mismas claves que avatar-hooks.mjs (puente) y la validación de Vercel.
  const AVATAR_VOICES = { natural: 'Natural y cercana', energica: 'Enérgica y entusiasta', seria: 'Seria y profesional', calida: 'Cálida y suave', divertida: 'Divertida y canchera', autoridad: 'Firme, con autoridad' };
  const AVATAR_LANGS = { 'es-AR': 'Español rioplatense', 'es-neutro': 'Español neutro', 'es-ES': 'Español de España', en: 'Inglés', 'pt-BR': 'Portugués de Brasil', it: 'Italiano' };
  async function ensureAvatarHooks(c) {
    const niche = c?.avatarConfig?.niche || c?.niche || 'general';
    if (avatarHooksCache.has(niche)) return avatarHooksCache.get(niche);
    try {
      const r = await fetch(`/api/agency/avatar-hooks?niche=${encodeURIComponent(niche)}`).then(x => x.json());
      if (r?.success && Array.isArray(r.hooks)) { avatarHooksCache.set(niche, r.hooks); return r.hooks; }
    } catch {}
    return ['¿Sabías que...?', 'Prestá mucha atención a esto', 'Nadie te está contando esto', 'El error que casi todos cometen'];
  }
  // Misma clave que avatarHookKey de avatar-hooks.mjs (puente)
  const avatarHookKey = h => String(h || '').replace(/×/g, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();

  /** Las 3 frases de un mismo video quedan juntas y en orden (frase 1, 2, 3); los videos más nuevos primero. */
  function sortAvatarClips(items) {
    const firstSeen = new Map();
    items.forEach((u, i) => { const k = u.avatarSourceId || u.id; if (!firstSeen.has(k)) firstSeen.set(k, i); });
    return [...items].sort((a, b) => {
      const ka = firstSeen.get(a.avatarSourceId || a.id), kb = firstSeen.get(b.avatarSourceId || b.id);
      return ka !== kb ? ka - kb : (a.avatarPhraseIndex ?? 0) - (b.avatarPhraseIndex ?? 0);
    });
  }

  /** Cajita de cada clip de avatar con el texto que dice. */
  function avatarClipBox(u, i, sel) {
    const phrase = u.avatarPhrase || String(u.avatarHook || u.notes || '').replace(/^Avatar (Hook|frase \d+\/\d+):\s*/i, '');
    const label = Number.isInteger(u.avatarPhraseIndex)
      ? `Frase ${u.avatarPhraseIndex + 1}/${u.avatarPhraseCount || 3}`
      : (phrase.includes(' | ') ? 'Video entero (3 frases)' : 'Clip');
    const text = phrase.split(' | ').map(p => `“${esc(p)}”`).join('<br>');
    return `<div style="display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:14px;background:var(--ks-card);border:1px solid rgba(245,185,66,0.32)">
      ${matCell(u, i, sel, false)}
      <div style="font-size:11px;font-weight:700;color:var(--ks-gold-text)">🗣️ ${label}</div>
      <div style="font-size:12px;line-height:1.35;color:var(--ks-text)">${text || '<span style="color:var(--ks-text-muted)">Sin texto</span>'}</div>
    </div>`;
  }

  function renderAvatarFolderPanel(c, all, sel) {
    const avatarItems = all.filter(isAvatarUpload);
    const cfg = c.avatarConfig || {};
    const photo = cfg.photoUrl || picOf(c);
    const nicheKey = cfg.niche || c.niche || 'general';
    const hooks = (cfg.customHooks && cfg.customHooks.length) ? cfg.customHooks : (avatarHooksCache.get(nicheKey) || []);
    const usedKeys = new Set((cfg.usedHooks || []).map(avatarHookKey));
    if (!hooks.length && !avatarHooksCache.has(nicheKey)) {
      ensureAvatarHooks(c).then(() => { if (S.matFolder === 'folder_avatar') renderScreen(); });
    }
    return `
      <div style="display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:16px;background:linear-gradient(135deg,rgba(245,185,66,0.1),rgba(var(--ks-ground-rgb),0.75));border:1px solid rgba(245,185,66,0.38)">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">
          <button type="button" data-a="closeFolder" style="${T.btnGhost};height:36px;padding:0 12px">← Volver</button>
          <strong style="color:var(--ks-gold-text);font-size:16px">🧑 Carpeta Avatar (${avatarItems.length} clips)</strong>
          <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
            <label style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px;display:inline-flex;align-items:center;cursor:pointer">📷 ${photo ? 'Cambiar foto avatar' : 'Subir foto avatar'}<input id="ksdAvatarPhotoInput" type="file" accept="image/*" hidden></label>
            <button type="button" data-a="avatarGenerate" style="${T.btnGrad};height:36px;padding:0 14px;font-size:13px">🤖 Generar videos con Gemini</button>
            <button type="button" data-a="openFabrica" style="${T.btnGold};height:36px;padding:0 14px;font-size:13px">🎬 Abrir en Fábrica</button>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center">
          ${photo ? `<img src="${esc(photo)}" alt="Avatar" style="width:62px;height:62px;border-radius:50%;object-fit:cover;border:2px solid #f5b942">` : `<div style="width:62px;height:62px;border-radius:50%;background:var(--ks-raised);border:2px dashed rgba(245,185,66,0.5);display:flex;align-items:center;justify-content:center;font-size:22px">🧑</div>`}
          <div style="flex:1;min-width:220px">
            <div style="font-size:13px;font-weight:700;color:var(--ks-text)">Ganchos fuertes de 3s (nicho: ${esc(nicheKey)})</div>
            <div style="color:var(--ks-text-muted);font-size:12px;margin-top:2px">Cada video dura ~10 s y dice 3 frases sin usar (las tachadas ya salieron y no se repiten) con una pausa entre cada una, para cortarlo en 3 clips · explicando con gestos de manos · estudio difuminado.</div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;align-items:center;font-size:12px;color:var(--ks-text-soft)">
              <label style="display:inline-flex;align-items:center;gap:6px">🎙️ Voz
                <select id="ksdAvatarVoice" style="height:32px;border-radius:8px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-navy);color:var(--ks-text);font-size:12px">${Object.entries(AVATAR_VOICES).map(([k, l]) => `<option value="${k}"${(cfg.voiceStyle || 'natural') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
              </label>
              <label style="display:inline-flex;align-items:center;gap:6px">🌐 Idioma
                <select id="ksdAvatarLang" style="height:32px;border-radius:8px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-navy);color:var(--ks-text);font-size:12px">${Object.entries(AVATAR_LANGS).map(([k, l]) => `<option value="${k}"${(cfg.language || 'es-AR') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
              </label>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
              ${hooks.map((h, idx) => { const used = usedKeys.has(avatarHookKey(h)); return `<span title="${used ? 'Ya usado en un video: no se vuelve a pedir' : 'Sin usar'}" style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.14);font-size:12px;color:${used ? 'var(--ks-text-muted)' : 'var(--ks-gold-text)'};${used ? 'text-decoration:line-through;opacity:.65' : ''}">${used ? '✓ ' : ''}${esc(h)}<button type="button" data-a="avatarRemoveHook" data-idx="${idx}" style="border:0;background:transparent;color:var(--ks-rose-text);cursor:pointer;padding:0;font-weight:700">×</button></span>`; }).join('')}
            </div>
            <div style="display:flex;gap:6px;margin-top:8px;max-width:460px">
              <input id="ksdAvatarNewHook" type="text" placeholder="Agregar otro gancho (ej: ¿Sabías que...?)" style="flex:1;height:36px;padding:0 10px;border-radius:9px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-navy);color:var(--ks-text);font-size:13px">
              <button type="button" data-a="avatarAddHook" style="${T.btnGhost};height:36px;padding:0 12px;font-size:12px">+ Gancho</button>
            </div>
          </div>
        </div>
      </div>
      ${avatarItems.length
        ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px">${sortAvatarClips(avatarItems).map((u, i) => avatarClipBox(u, i, sel)).join('')}</div>`
        : `<div style="padding:28px 12px;text-align:center;border:1px dashed rgba(245,185,66,0.35);border-radius:14px;color:var(--ks-text-soft)">Todavía no hay videos Avatar generados. Subí una foto de frente del cliente y tocá «🤖 Generar videos con Gemini».</div>`}`;
  }

  function cloneVideoBox(u, i, sel) {
    const isComplete = u.cloneType === 'complete';
    const dur = Number(u.durationSec || u.duration || 0);
    const durText = dur > 0 ? ` · ${dur.toFixed(1)}s` : '';
    const order = [...sel].indexOf(u.id);
    const picked = order >= 0;
    if (isComplete) {
      const modeLabel = u.cloneJoinMode === 'directo' ? 'Corte limpio' : 'Dinámico';
      const clipsLabel = u.cloneClipCount ? `${u.cloneClipCount} clips` : 'Video completo';
      const scriptPreview = String(u.cloneScript || u.notes || '').replace(/^MI clon[^:]*:\s*/i, '').trim();
      return `<div style="display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:14px;background:var(--ks-card);border:1px solid rgba(139,92,246,0.5)">
        ${matCell(u, i, sel, false)}
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;font-weight:700;color:#c4b5fd">
          <span>🎬 Video completo</span>
          <span style="color:var(--ks-text-muted);font-weight:600">${esc(clipsLabel)}${esc(durText)}</span>
        </div>
        <div style="font-size:11px;color:var(--ks-text-muted)">Unión: ${esc(modeLabel)}</div>
        <div style="font-size:12px;line-height:1.35;color:var(--ks-text);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${scriptPreview ? esc(scriptPreview) : '<span style="color:var(--ks-text-muted)">Sin guion</span>'}</div>
      </div>`;
    }
    const phrase = u.clonePhrase || String(u.notes || '').replace(/^MI clon[^:]*:\s*/i, '').trim();
    const label = Number.isInteger(u.clonePhraseIndex) ? `Frase ${u.clonePhraseIndex + 1}/${u.clonePhraseCount || 3}` : 'Clip';
    return `<div style="display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:14px;background:var(--ks-card);border:1px solid ${picked ? '#a78bfa' : 'rgba(139,92,246,0.32)'}">
      ${matCell(u, i, sel, false)}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;font-weight:700;color:#c4b5fd">
        <span>🗣️ ${esc(label)}${esc(durText)}</span>
      </div>
      <div style="font-size:12px;line-height:1.35;color:var(--ks-text)">${phrase ? `“${esc(phrase)}”` : '<span style="color:var(--ks-text-muted)">Sin texto</span>'}</div>
      <button type="button" data-a="pick" data-id="${esc(u.id)}" style="height:28px;border-radius:8px;border:1px solid rgba(139,92,246,0.45);background:${picked ? 'rgba(139,92,246,0.28)' : 'transparent'};color:${picked ? '#fff' : '#c4b5fd'};font-size:11px;font-weight:700;cursor:pointer">${picked ? `#${order + 1} elegido para unir` : '+ Elegir para unir'}</button>
    </div>`;
  }

  function renderMiClonFolderPanel(c, all, sel) {
    const cloneItems = sortCloneItems(all.filter(isCloneUpload));
    const cloneIdsSet = new Set(cloneItems.map(u => u.id));
    const selectedCloneIds = [...sel].filter(id => cloneIdsSet.has(id));
    const cfg = c.cloneConfig || {};
    // Usa siempre la foto del Avatar subida por el cliente
    const photo = c.avatarConfig?.photoUrl || picOf(c);
    const activePhrases = (cfg.customPhrases && cfg.customPhrases.length) ? cfg.customPhrases : CLONE_DEFAULT_PHRASES;
    const usedKeys = new Set((cfg.usedPhrases || []).map(clonePhraseKey).filter(Boolean));
    const activeKeys = new Set(activePhrases.map(clonePhraseKey).filter(Boolean));
    const createdCount = activePhrases.filter(p => usedKeys.has(clonePhraseKey(p))).length;
    const remainingCount = activePhrases.length - createdCount;
    const keepBg = cfg.keepBackground !== false;

    const categoryByKey = new Map();
    CLONE_PHRASE_GROUPS.forEach(g => g.phrases.forEach(p => categoryByKey.set(clonePhraseKey(p), g.key)));
    const groupedBuckets = [
      ...CLONE_PHRASE_GROUPS.map(g => ({
        label: g.label,
        items: activePhrases.filter(p => categoryByKey.get(clonePhraseKey(p)) === g.key)
      })),
      {
        label: 'Personalizadas',
        items: activePhrases.filter(p => !categoryByKey.has(clonePhraseKey(p)))
      }
    ].filter(b => b.items.length > 0);
    // Asegurar que no queden frases huérfanas
    const missingLabel = activePhrases.filter(p => !activeKeys.has(clonePhraseKey(p)));
    if (missingLabel.length) groupedBuckets.push({ label: 'Otras', items: missingLabel });

    const renderPill = (p) => {
      const used = usedKeys.has(clonePhraseKey(p));
      return `<span title="${used ? 'Ya creada: no se vuelve a generar' : 'Pendiente de crear'}" style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--ks-card);border:1px solid ${used ? 'rgba(var(--ks-ink-rgb),0.1)' : 'rgba(139,92,246,0.42)'};font-size:12px;color:${used ? 'var(--ks-text-muted)' : '#ddd6fe'};${used ? 'text-decoration:line-through;opacity:.6' : ''}">${used ? '✓ ' : ''}${esc(p)}<button type="button" data-a="cloneRemovePhrase" data-phrase="${esc(p)}" style="border:0;background:transparent;color:var(--ks-rose-text);cursor:pointer;padding:0;font-weight:700">×</button></span>`;
    };

    return `
      <div style="display:flex;flex-direction:column;gap:14px;padding:16px;border-radius:16px;background:linear-gradient(135deg,rgba(139,92,246,0.14),rgba(var(--ks-ground-rgb),0.8));border:1px solid rgba(139,92,246,0.45)">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">
          <button type="button" data-a="closeFolder" style="${T.btnGhost};height:36px;padding:0 12px">← Volver</button>
          <strong style="color:#c4b5fd;font-size:16px">🧬 MI clon (${cloneItems.length})</strong>
          <span style="padding:3px 9px;border-radius:999px;background:rgba(139,92,246,0.18);color:#c4b5fd;font-size:11px;font-weight:700">${createdCount}/${activePhrases.length} frases creadas</span>
          <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
            ${!photo ? `<button type="button" data-a="openFolder" data-gid="folder_avatar" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px">📷 Ir a Avatar a subir foto</button>` : ''}
            <button type="button" data-a="cloneCompose" ${selectedCloneIds.length >= 2 ? '' : 'disabled'} style="${T.btnGhost};height:36px;padding:0 14px;font-size:13px;border-color:rgba(139,92,246,0.55);color:#ddd6fe;${selectedCloneIds.length >= 2 ? '' : 'opacity:.45;cursor:not-allowed'}">🎬 Unir elegidos (${selectedCloneIds.length})</button>
            <button type="button" data-a="cloneGenerate" ${remainingCount > 0 ? '' : 'disabled'} style="${T.btnGrad};height:36px;padding:0 14px;font-size:13px;${remainingCount > 0 ? '' : 'opacity:.5;cursor:not-allowed'}">🤖 Crear próximas 3 frases</button>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:flex-start">
          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;flex:0 0 auto">
            ${photo ? `<img src="${esc(photo)}" alt="Foto del Avatar" style="width:74px;height:74px;border-radius:14px;object-fit:cover;border:2px solid #8b5cf6">` : `<div style="width:74px;height:74px;border-radius:14px;background:var(--ks-raised);border:2px dashed rgba(139,92,246,0.55);display:flex;align-items:center;justify-content:center;font-size:26px">🧬</div>`}
            <span style="font-size:10px;color:var(--ks-text-muted);text-align:center;max-width:86px">Usa la misma foto del Avatar</span>
          </div>
          <div style="flex:1;min-width:260px;display:flex;flex-direction:column;gap:10px">
            <div style="font-size:12px;color:var(--ks-text-soft);line-height:1.4">Igual que en <strong>Avatar</strong>: cada generación crea <strong>3 frases sin usar</strong> (las tachadas ya están creadas y no se repiten), las corta en clips y luego podés elegir 2 o más clips en orden para unirlos en un video completo.</div>
            <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:12px;color:var(--ks-text-soft)">
              <label style="display:inline-flex;align-items:center;gap:6px">🎙️ Voz
                <select id="ksdCloneVoice" style="height:32px;border-radius:8px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-navy);color:var(--ks-text);font-size:12px">${Object.entries(AVATAR_VOICES).map(([k, l]) => `<option value="${k}"${(cfg.voiceStyle || 'natural') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
              </label>
              <label style="display:inline-flex;align-items:center;gap:6px">🌐 Idioma
                <select id="ksdCloneLang" style="height:32px;border-radius:8px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-navy);color:var(--ks-text);font-size:12px">${Object.entries(AVATAR_LANGS).map(([k, l]) => `<option value="${k}"${(cfg.language || 'es-AR') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
              </label>
              <label style="display:inline-flex;align-items:center;gap:6px">🎞️ Unión
                <select id="ksdCloneJoinMode" style="height:32px;border-radius:8px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-navy);color:var(--ks-text);font-size:12px">${Object.entries(CLONE_JOIN_MODES).map(([k, l]) => `<option value="${k}"${(cfg.joinMode || 'dinamico') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
              </label>
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer">
                <input id="ksdCloneKeepBg" type="checkbox"${keepBg ? ' checked' : ''}>
                Mantener fondo exacto de la foto
              </label>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px">
              <div style="font-size:12px;color:#c4b5fd;font-weight:700">${createdCount} / ${activePhrases.length} frases creadas · quedan ${remainingCount} sin crear</div>
              ${groupedBuckets.map(b => `<div style="display:flex;flex-direction:column;gap:5px"><div style="font-size:11px;font-weight:700;color:var(--ks-text-muted);text-transform:uppercase;letter-spacing:.04em">${esc(b.label)}</div><div style="display:flex;flex-wrap:wrap;gap:6px">${b.items.map(renderPill).join('')}</div></div>`).join('')}
              <div style="display:flex;gap:6px;margin-top:4px;max-width:480px">
                <input id="ksdCloneNewPhrase" type="text" placeholder="Agregar otra frase o conector (ej: ¿Sabés qué es clave?)" style="flex:1;height:36px;padding:0 10px;border-radius:9px;border:1px solid rgba(139,92,246,0.38);background:var(--ks-navy);color:var(--ks-text);font-size:13px">
                <button type="button" data-a="cloneAddPhrase" style="${T.btnGhost};height:36px;padding:0 12px;font-size:12px">+ Frase</button>
              </div>
            </div>
          </div>
        </div>
      </div>
      ${cloneItems.length
        ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px">${cloneItems.map((u, i) => cloneVideoBox(u, i, sel)).join('')}</div>`
        : `<div style="padding:28px 12px;text-align:center;border:1px dashed rgba(139,92,246,0.4);border-radius:14px;color:var(--ks-text-soft)">Todavía no hay clips en MI clon. Tocá «🤖 Crear próximas 3 frases» para empezar con la foto del Avatar.</div>`}`;
  }

  function renderContenido(c) {
    const { all, list, counts, stateOf, sel } = matList(c);
    const avatarCount = all.filter(isAvatarUpload).length;
    const cloneCount = all.filter(isCloneUpload).length;
    const chip = (k, l, n) => { const on = S.matFilter === k; return `<button type="button" data-a="matFilter" data-k="${k}" style="height:38px;padding:0 14px;border-radius:999px;${on ? 'border:0;background:rgba(245,185,66,0.14);color:var(--ks-gold-text);font-weight:700' : 'border:1px solid rgba(var(--ks-ink-rgb),0.12);background:transparent;color:var(--ks-text-soft)'}">${l}${n != null ? ' · ' + n : ''}</button>`; };
    const n = sel.size;
    let bodyHtml = '';
    let hasMore = false;
    let moreCount = 0;

    const folderItems = S.matFolder ? all.filter(u => u.groupId === S.matFolder && u.status !== 'trashed') : [];
    let visibleGalleryItems = [];
    let visibleGalleryTitle = 'Material del cliente';
    if (S.matFolder === 'folder_avatar') {
      visibleGalleryItems = all.filter(isAvatarUpload);
      visibleGalleryTitle = 'Carpeta Avatar';
      bodyHtml = renderAvatarFolderPanel(c, all, sel);
    } else if (S.matFolder === 'folder_mi_clon') {
      visibleGalleryItems = all.filter(isCloneUpload);
      visibleGalleryTitle = 'MI clon';
      bodyHtml = renderMiClonFolderPanel(c, all, sel);
    } else if (S.matFolder && folderItems.length) {
      const fName = folderItems[0].groupName || `Carrusel ${folderItems.length} fotos`;
      const fInfo = stateOf(folderItems[0]);
      visibleGalleryItems = folderItems;
      visibleGalleryTitle = fName;
      bodyHtml = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;border-radius:14px;background:rgba(245,185,66,0.08);border:1px solid rgba(245,185,66,0.3)">
          <button type="button" data-a="closeFolder" style="${T.btnGhost};height:36px;padding:0 12px">← Volver</button>
          <strong style="color:var(--ks-gold-text);font-size:15px">🧩 ${esc(fName)}</strong>
          <span style="color:var(--ks-text-muted);font-size:13px">(${folderItems.length} fotos)</span>
          <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" data-a="carRename" data-gid="${esc(S.matFolder)}" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px">✏️ Cambiar nombre</button>
            <button type="button" data-a="carAdd" data-gid="${esc(S.matFolder)}" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px">+ Agregar fotos</button>
            <button type="button" data-a="carPublish" data-gid="${esc(S.matFolder)}" style="${T.btnGrad};height:36px;padding:0 14px;font-size:13px">${fInfo.state === 'available' ? '🚀 Publicar / Programar' : '🚀 Volver a usar'}</button>
          </div>
        </div>
        <div class="ksd-mat" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px">${folderItems.map((u, i) => matCell(u, i, sel, true, stateOf(u))).join('')}</div>`;
    } else {
      if (S.matFolder) S.matFolder = '';
      const folders = new Map();
      const loose = [];
      list.forEach(u => {
        if ((u.groupId === 'folder_avatar' || u.groupId === 'folder_mi_clon') && (S.matFilter === 'available' || S.matFilter === 'video')) return;
        if (u.groupId) {
          if (!folders.has(u.groupId)) folders.set(u.groupId, []);
          folders.get(u.groupId).push(u);
        } else {
          loose.push(u);
        }
      });
      visibleGalleryItems = [...Array.from(folders.values()).flat(), ...loose];
      const shownLoose = loose.slice(0, S.matLimit);
      hasMore = loose.length > shownLoose.length;
      moreCount = loose.length - shownLoose.length;
      const folderCards = [...folders.entries()].map(([gid, items], idx) => carouselFolderCard(gid, items, stateOf(items[0]), idx)).join('');
      const looseCards = shownLoose.map((u, i) => matCell(u, i, sel, false, stateOf(u))).join('');
      const emptyMsg = S.matFilter === 'scheduled'
        ? 'No hay carruseles ni material programado todavía.'
        : S.matFilter === 'published'
          ? 'Todavía no hay material publicado.'
          : all.length
            ? 'Todo el material disponible ya fue programado o publicado. Revisá «Programados» o «Publicados».'
            : 'Todavía no hay material. Tocá «Subir» o «Google Photos».';
      const avatarFolderCard = (S.matFilter === 'available' || S.matFilter === 'video') ? `
        <div data-a="openFolder" data-gid="folder_avatar" style="border-radius:14px;background:linear-gradient(135deg,rgba(245,185,66,0.16),var(--ks-card));border:1px solid rgba(245,185,66,0.5);overflow:hidden;display:flex;flex-direction:column;cursor:pointer">
          <div style="aspect-ratio:1/1;background:#131b3a;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden">
            ${(c.avatarConfig?.photoUrl || picOf(c)) ? `<img src="${esc(c.avatarConfig?.photoUrl || picOf(c))}" alt="Avatar" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.75">` : `<span style="font-size:44px">🧑</span>`}
            <span style="position:absolute;top:8px;left:8px;padding:3px 8px;border-radius:8px;background:rgba(var(--ks-ground-rgb),0.88);color:var(--ks-gold-text);font-size:11px;font-weight:700;z-index:2">🧑 Avatar · ${avatarCount}</span>
          </div>
          <div style="padding:8px 10px;display:flex;align-items:center;justify-content:space-between;gap:6px">
            <div style="font-size:12px;font-weight:700;color:var(--ks-gold-text)">Carpeta Avatar (3s)</div>
            <span style="font-size:11px;color:var(--ks-text-soft)">🤖 Gemini</span>
          </div>
        </div>` : '';
      const cloneFolderCard = (S.matFilter === 'available' || S.matFilter === 'video') ? `
        <div data-a="openFolder" data-gid="folder_mi_clon" style="border-radius:14px;background:linear-gradient(135deg,rgba(139,92,246,0.2),var(--ks-card));border:1px solid rgba(139,92,246,0.55);overflow:hidden;display:flex;flex-direction:column;cursor:pointer">
          <div style="aspect-ratio:1/1;background:#1b1533;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden">
            ${(c.avatarConfig?.photoUrl || picOf(c)) ? `<img src="${esc(c.avatarConfig?.photoUrl || picOf(c))}" alt="MI clon" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.78">` : `<span style="font-size:44px">🧬</span>`}
            <span style="position:absolute;top:8px;left:8px;padding:3px 8px;border-radius:8px;background:rgba(var(--ks-ground-rgb),0.88);color:#c4b5fd;font-size:11px;font-weight:700;z-index:2">🧬 MI clon · ${cloneCount}</span>
          </div>
          <div style="padding:8px 10px;display:flex;align-items:center;justify-content:space-between;gap:6px">
            <div style="font-size:12px;font-weight:700;color:#c4b5fd">Videos propios completos</div>
            <span style="font-size:11px;color:var(--ks-text-soft)">🎬 Guion</span>
          </div>
        </div>` : '';
      bodyHtml = (avatarFolderCard || cloneFolderCard || folderCards || looseCards)
        ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px">${avatarFolderCard}${cloneFolderCard}${folderCards}${looseCards}</div>`
        : `<div style="padding:34px 12px;text-align:center;border:1px dashed rgba(var(--ks-ink-rgb),0.12);border-radius:14px;color:var(--ks-text-muted)">${emptyMsg}</div>`;
    }
    S.visibleGalleryItems = visibleGalleryItems;
    S.visibleGalleryTitle = visibleGalleryTitle;

    return `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 32px 28px;display:flex;flex-direction:column;gap:18px">
      <div style="display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start">
        <section aria-label="Material" style="flex:999 1 600px;min-width:0;display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
            <h2 style="margin:0 10px 0 0;font-family:'Playfair Display',serif;font-size:20px">Material del cliente</h2>
            ${chip('available', 'Material', counts.available)}${chip('photo', 'Fotos')}${chip('video', 'Videos')}<button type="button" data-a="openFolder" data-gid="folder_avatar" style="height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(245,185,66,0.45);background:${S.matFolder === 'folder_avatar' ? 'rgba(245,185,66,0.2)' : 'transparent'};color:var(--ks-gold-text);font-weight:700">🧑 Avatar · ${avatarCount}</button><button type="button" data-a="openFolder" data-gid="folder_mi_clon" style="height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(139,92,246,0.5);background:${S.matFolder === 'folder_mi_clon' ? 'rgba(139,92,246,0.22)' : 'transparent'};color:#c4b5fd;font-weight:700">🧬 MI clon · ${cloneCount}</button>${chip('scheduled', 'Programados', counts.scheduled)}${chip('published', 'Publicados', counts.published)}${chip('trashed', '🗑️ Papelera', counts.trashed)}
            <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" data-a="openGallery" ${visibleGalleryItems.length ? '' : 'disabled'} title="Abrir galería en pantalla completa" aria-label="Abrir galería en pantalla completa" style="${T.btnBox};${visibleGalleryItems.length ? '' : 'opacity:.45;cursor:not-allowed'}">⛶ Galería</button>
              <button type="button" data-a="photos" style="${T.btnBox};border-color:rgba(139,61,255,0.55)">🖼 Carrusel de fotos</button><button type="button" data-a="click" data-id="adminUploadMediaBtn" style="${T.btnBox}">Subir</button>
              <button type="button" data-a="click" data-id="adminGPhotosMediaBtn" style="${T.btnBox};font-weight:400;padding:0 14px">Google Photos</button>
            </div>
          </div>
          ${bodyHtml}
          ${hasMore ? `<button type="button" data-a="matMore" style="${T.btnGhost};align-self:center">Ver más (${moreCount})</button>` : ''}
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:14px 16px;border-radius:16px;background:var(--ks-card);border:1px solid rgba(245,185,66,0.35)">
            <strong>${n ? `${n} elegido${n === 1 ? '' : 's'}` : 'Elegí material'}</strong>
            <span style="color:var(--ks-text-muted);font-size:14px">${n ? 'La IA escribe la descripción mirando las fotos.' : 'Tocá fotos o videos para armar una publicación o carrusel.'}</span>
            <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" data-a="toggleSelectMode" style="${T.btnGhost};border-color:${S.selectMode ? '#f5b942' : 'rgba(var(--ks-ink-rgb),0.14)'}">${S.selectMode ? '✅ Terminar selección' : '☑️ Seleccionar'}</button>
              <button type="button" data-a="bulkEditSelected" ${n ? '' : 'disabled'} style="${T.btnGhost};${n ? '' : 'opacity:.45;cursor:not-allowed'}">✨ Mejorar selección</button>
              <select data-a="moveSel" ${n ? '' : 'disabled'} style="${T.btnGhost};padding:0 10px;${n ? '' : 'opacity:.45;cursor:not-allowed'}" title="Mover material seleccionado">
                <option value="">📂 Mover a…</option>
                <option value="feed">⊞ Feed</option>
                <option value="story">◎ Historias</option>
                <option value="reel">▶ Reels</option>
                <option value="logo_business">🏢 Logo</option>
                <option value="photo_bank">📸 Banco Fotos</option>
                <option value="trashed">🗑️ Papelera</option>
              </select>
              <button type="button" data-a="click" data-id="createFromSelectedBtn" ${n ? '' : 'disabled'} style="${T.btnGrad};${n ? '' : 'opacity:.45;cursor:not-allowed'}">Crear publicación</button>
              <button type="button" data-a="click" data-id="createCarouselFromSelectedBtn" ${n > 1 && n <= 20 ? '' : 'disabled'} style="${T.btnGhost};${n > 1 && n <= 20 ? '' : 'opacity:.45;cursor:not-allowed'}">Carrusel${n > 20 ? ' · máx. 20' : ''}</button>
              <button type="button" data-a="click" data-id="clientQuickReelsBtn" style="${T.btnGhost}">Hacer reel</button>
              ${n ? `<button type="button" data-a="clearSel" style="${T.btnGhost}">Quitar</button>` : ''}
            </div>
          </div>
        </section>
        ${phone(c, sel)}
      </div></main>`;
  }

  // Calendario del mes
  const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const COLORS = { pub: ['rgba(16,185,129,0.16)', 'var(--ks-green-text)'], prog: ['rgba(245,185,66,0.16)', 'var(--ks-gold-text)'], ok: ['rgba(225,29,137,0.2)', 'var(--ks-pink-text)'] };
  const kindOf = (p) => p.status === 'published' ? 'pub' : p.status === 'pending_approval' ? 'ok' : 'prog';
  const COUNTED = ['scheduled', 'pending_publish', 'published', 'pending_approval'];
  /** Cupo del mes que se ve en el calendario: usado / contratado por tipo. */
  function quotaStrip(c) {
    const ym = `${S.calY}-${pad(S.calM + 1)}`;
    const inMonth = (c.posts || []).filter(p => COUNTED.includes(p.status) && dayOf(postDate(p)).startsWith(ym));
    const feed = inMonth.filter(p => p.type !== 'reel' && p.type !== 'story').length;
    const reels = inMonth.filter(p => p.type === 'reel').length;
    const qf = Number(c.plan?.postsPerMonth) || 0, qr = Number(c.plan?.reelsPerMonth) || 0, qs = Number(c.plan?.storiesPerDay) || 0;
    const chip = (label, used, quota) => {
      const over = quota && used > quota, full = quota && used === quota;
      const col = over ? 'var(--ks-rose-text)' : full ? 'var(--ks-green-text)' : 'var(--ks-gold-text)';
      return `<span style="padding:6px 10px;border-radius:999px;background:var(--ks-navy);border:1px solid ${over ? 'rgba(251,113,133,.5)' : 'rgba(var(--ks-ink-rgb),0.1)'};font-size:13px"><span style="color:var(--ks-text-muted)">${label}</span> <strong style="color:${col}">${used}${quota ? ' / ' + quota : ''}</strong>${over ? ' <span style="color:var(--ks-rose-text)">· se pasa del plan</span>' : ''}</span>`;
    };
    return `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
      ${chip('Feed del mes', feed, qf)}${chip('Reels del mes', reels, qr)}
      ${qs ? `<span style="padding:6px 10px;border-radius:999px;background:var(--ks-navy);border:1px solid rgba(var(--ks-ink-rgb),0.1);font-size:13px"><span style="color:var(--ks-text-muted)">Historias</span> <strong style="color:var(--ks-gold-text)">${qs} por día</strong></span>` : ''}
      <span style="${T.muted};font-size:12px">${qf || qr ? 'El bot reparte lo contratado en los mejores días y horarios, sin pasarse.' : 'Sin cupo en el plan: se usa el régimen diario.'}</span></div>`;
  }
  function renderCalendario(c) {
    const first = new Date(S.calY, S.calM, 1), lead = (first.getDay() + 6) % 7;
    const dim = new Date(S.calY, S.calM + 1, 0).getDate();
    const total = Math.ceil((lead + dim) / 7) * 7, today = todayStr();
    const byDay = {};
    (c.posts || []).forEach(p => { const d = dayOf(postDate(p)); if (d) (byDay[d] = byDay[d] || []).push(p); });
    const sel = S.calDay || today;
    let cells = '';
    for (let i = 0; i < total; i++) {
      const n = i - lead + 1, inMonth = n >= 1 && n <= dim;
      if (!inMonth) { cells += `<div style="min-height:84px;padding:8px;border-radius:10px;box-sizing:border-box;border:1px solid rgba(var(--ks-ink-rgb),0.05)" class="ksd-cal-cell"></div>`; continue; }
      const ds = `${S.calY}-${pad(S.calM + 1)}-${pad(n)}`, ps = (byDay[ds] || []).slice().sort((a, b) => String(postDate(a)).localeCompare(String(postDate(b))));
      const isToday = ds === today, isSel = ds === sel;
      // Día cargado: más de 2 fotos/reels el mismo día (las historias no cuentan) le quita alcance a la cuenta
      const heavy = ps.filter(p => p.type !== 'story' && COUNTED.includes(p.status)).length > 2;
      cells += `<div data-a="calDay" data-d="${ds}" class="ksd-cal-cell" ${heavy ? 'title="Día cargado: más de 2 publicaciones de feed/reel"' : ''} style="min-height:84px;padding:8px;border-radius:10px;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;background:var(--ks-navy);cursor:pointer;border:1px solid ${heavy ? '#fb7185' : isToday || isSel ? '#f5b942' : 'rgba(var(--ks-ink-rgb),0.05)'}">
        <div style="font-size:12px;color:${isToday ? 'var(--ks-gold-text)' : 'var(--ks-text-soft)'};font-weight:700">${n}</div>
        ${ps.slice(0, 2).map(p => { const [bg, fg] = COLORS[kindOf(p)]; return `<div style="padding:3px 6px;border-radius:6px;font-size:11px;font-weight:700;background:${bg};color:${fg};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${typeLabel(p)}</div>`; }).join('')}
        ${ps.length > 2 ? `<div style="font-size:11px;color:var(--ks-text-muted)">+${ps.length - 2} más</div>` : ''}</div>`;
    }
    const dayPosts = (byDay[sel] || []).slice().sort((a, b) => String(postDate(a)).localeCompare(String(postDate(b))));
    const sd = new Date(sel + 'T12:00:00');
    const dayTitle = sd.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' }).replace(/^./, m => m.toUpperCase());
    const noDate = (c.posts || []).filter(p => ['pending_approval', 'pending_publish'].includes(p.status) && !p.scheduledAt);
    const legend = (col, l) => `<span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${col}"></span> ${l}</span>`;
    return `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 32px 28px;display:flex;flex-direction:column;gap:18px">
      <div style="display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start">
        <section aria-label="Calendario del mes" style="${T.card};flex:999 1 640px;min-width:0;padding:18px;gap:12px">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h1 style="margin:0;font-family:'Playfair Display',serif;font-size:24px">${MONTHS[S.calM]}${S.calY !== new Date().getFullYear() ? ' ' + S.calY : ''}</h1>
            <button type="button" data-a="calMonth" data-d="-1" aria-label="Mes anterior" style="width:40px;height:40px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.12);background:transparent;color:var(--ks-text)">‹</button>
            <button type="button" data-a="calMonth" data-d="1" aria-label="Mes siguiente" style="width:40px;height:40px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.12);background:transparent;color:var(--ks-text)">›</button>
            <div style="margin-left:auto;display:flex;gap:12px;font-size:12px;color:var(--ks-text-soft);flex-wrap:wrap">${legend('#10b981', 'Publicado')}${legend('#f5b942', 'Programado')}${legend('#e11d89', 'Para aprobar')}</div>
          </div>
          ${quotaStrip(c)}
          <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;font-size:12px;color:var(--ks-text-muted);text-align:center;font-weight:700">${['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'].map(d => `<div>${d}</div>`).join('')}</div>
          <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px">${cells}</div>
        </section>
        <aside class="ksd-phone" style="flex:1 1 330px;max-width:360px;min-width:0;display:flex;flex-direction:column;gap:14px">
          <div style="${T.card};padding:18px;border:1px solid rgba(245,185,66,0.22)">
            <h2 style="${T.h2}">${esc(dayTitle)}</h2>
            ${dayPosts.length ? dayPosts.map(p => {
              const isErr = p.publishState === 'error' && p.status !== 'published';
              const k = kindOf(p), why = isErr ? 'Error al publicar (en cola)' : p.status === 'published' ? 'Publicada' : p.status === 'pending_approval' ? 'Espera tu aprobación' : p.status === 'scheduled' ? 'Programada' : 'Lista para publicar';
              return `<div data-a="preview" data-id="${esc(p.id)}" style="display:flex;gap:10px;align-items:center;padding:10px;border-radius:12px;background:var(--ks-navy);cursor:pointer">
                <div style="width:44px;height:44px;border-radius:10px;background:#2a1d3f;flex:0 0 auto;position:relative;overflow:hidden">${postThumb(p)}</div>
                <div style="flex:1;min-width:0;font-size:13px"><strong>${typeLabel(p)}${postDate(p) ? ' · ' + hhmm(postDate(p)) : ''}</strong><br><span style="color:${isErr ? 'var(--ks-rose-text)' : k === 'ok' ? 'var(--ks-pink-text)' : k === 'pub' ? 'var(--ks-green-text)' : 'var(--ks-text-muted)'}">${why}</span></div>
                ${p.status === 'pending_approval' ? `<button type="button" data-a="approve" data-cid="${esc(c.id)}" data-id="${esc(p.id)}" style="height:34px;padding:0 10px;border-radius:8px;border:0;background:#f5b942;color:#040712;font-weight:700;font-size:12px">Aprobar</button>` : ''}
                ${p.status === 'published' ? `<button type="button" data-a="republish" data-id="${esc(p.id)}" title="Volver a publicar" style="height:34px;padding:0 9px;border-radius:8px;border:1px solid rgba(245,185,66,0.4);background:rgba(245,185,66,0.12);color:var(--ks-gold-text);font-size:12px;cursor:pointer">🔄</button>` : ''}</div>`;
            }).join('') : `<div style="${T.muted}">No hay publicaciones este día.</div>`}
            <button type="button" data-a="schedule" data-d="${sel}" style="${T.btnGrad}">+ Programar en este día</button>
          </div>
          <div style="${T.card};padding:18px;gap:8px">
            <h2 style="${T.h2}">Pendientes sin fecha</h2>
            ${noDate.length ? noDate.map(p => `<div data-a="preview" data-id="${esc(p.id)}" style="font-size:14px;color:var(--ks-text-soft);cursor:pointer">${typeLabel(p)} «${esc(p.title || 'Publicación')}» · falta elegir día</div>`).join('') : `<div style="${T.muted}">No hay nada pendiente sin fecha.</div>`}
          </div>
        </aside>
      </div></main>`;
  }

  // Ajustes del cliente (una sola ventana)
  function draftFor(c) {
    if (!S.draft || S.draft.id !== c.id) S.draft = { id: c.id, mode: (c.igPublishMode === 'browser' ? 'chrome' : c.igPublishMode) || 'auto', fb: Boolean(c.crossPost?.facebook), th: Boolean(c.crossPost?.threads), dirty: false };
    return S.draft;
  }
  function renderAjustes(c) {
    const d = draftFor(c);
    const tt = c.socialAccounts?.tiktok || {};
    const item = (title, ok, okText, noText, btn) => `<div style="padding:14px;border-radius:12px;background:var(--ks-navy)"><div style="font-weight:600">${title}</div><div style="color:${ok ? 'var(--ks-green-text)' : 'var(--ks-gold-text)'};font-size:13px;margin-top:4px">${ok ? okText : noText}</div>${btn || ''}</div>`;
    const mini = (a, v, label) => `<button type="button" data-a="${a}" ${v ? `data-id="${v}"` : ''} style="margin-top:10px;height:36px;padding:0 12px;border-radius:8px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:transparent;color:var(--ks-text-soft);font-size:13px">${label}</button>`;
    const modes = [['auto', 'Automático', 'Reels y fotos por API. Historias con stickers por tu Chrome.'], ['api', 'Solo API', 'No usa tu PC. Historias sin stickers.'], ['chrome', 'Solo tu Chrome', 'Todo con Playwriter. La PC tiene que estar prendida.']];
    const modeCard = ([k, l, h]) => { const on = d.mode === k; return `<label style="padding:14px;border-radius:12px;display:flex;gap:10px;align-items:flex-start;cursor:pointer;${on ? 'background:rgba(245,185,66,0.14);border:2px solid #f5b942' : 'background:var(--ks-navy);border:1px solid rgba(var(--ks-ink-rgb),0.14)'}"><input type="radio" name="ksdMode" value="${k}" ${on ? 'checked' : ''} style="margin-top:3px"><span><strong>${l}</strong><br><span style="color:var(--ks-text-soft);font-size:13px">${h}</span></span></label>`; };
    const box = (title, inner) => `<section style="padding:20px;border-radius:16px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.08);display:flex;flex-direction:column;gap:12px"><h2 style="margin:0;font-size:17px">${title}</h2>${inner}</section>`;
    const info = (l, v) => `<div style="padding:14px;border-radius:12px;background:var(--ks-navy)"><div style="color:var(--ks-text-muted);font-size:13px">${l}</div><div style="font-weight:600;margin-top:4px">${v}</div></div>`;
    const tool = (id, label) => $id(id) ? `<button type="button" data-a="click" data-id="${id}" style="height:44px;padding:0 14px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-navy);color:var(--ks-text);text-align:left">${label}</button>` : '';
    const group = (title, btns) => btns.replace(/\s/g, '') ? `<div style="display:flex;flex-direction:column;gap:8px"><div style="color:var(--ks-gold-text);font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">${title}</div>${btns}</div>` : '';
    const toolsHtml = [
      group('Instagram', tool('connectIgBotBtn', '🤖 Conectar con el bot') + tool('launchBrowserBtn', '🌐 Abrir su perfil') + tool('verifyBrowserBtn', '✅ Verificar sesión')),
      group('TikTok', tool('launchTikTokBtn', '🔐 Iniciar sesión') + tool('verifyTikTokBtn', '✅ Verificar sesión') + tool('publishTikTokBtn', '🚀 Publicar último reel')),
      group('Datos', tool('scrapeIgBtn', '🔍 Recolectar perfil') + tool('dailyStatsBtn', '📈 Estadísticas de hoy') + tool('openAdvisorBtn', '🧠 Asesor de crecimiento')),
      group('Contenido con IA', tool('metaRunBtn', '🎥 Generar videos ahora') + tool('metaConfigBtn', '🗂️ Régimen y prompts')),
      group('Contrato e integraciones', tool('openSettingsBtn', '⚙️ Redes, perfil y cobros') + tool('syncDriveNowBtn', '☁️ Sincronizar Google Drive'))
    ].join('');
    const b = billingInfo(c);
    return `<main class="ksd-main" style="max-width:1100px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 32px 28px;display:flex;flex-direction:column;gap:18px">
      <h1 style="margin:0;font-family:'Playfair Display',serif;font-size:28px">Ajustes de ${esc(handleOf(c))}</h1>
      <p style="margin:0;color:var(--ks-text-muted);font-size:15px">Todo lo que decide cómo trabajan los bots en esta cuenta, en un solo lugar.</p>
      ${box('1 · Conexión', `<div class="ksd-g3" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">
        ${item('API propia de Meta (Directa)', c.metaInstagramConnected, `Conectada${c.metaInstagramUsername ? ' · @' + esc(c.metaInstagramUsername) : ''}${c.metaInstagramExpiresAt ? ' · vence ' + new Date(c.metaInstagramExpiresAt).toLocaleDateString('es-AR') : ''}`, 'Sin conectar', mini('fn', 'openMetaApiDialog', 'Configurar / conectar'))}
        ${item('API oficial (Composio)', c.composioConnected, 'Conectada · el cliente tocó «Conectar»', 'Sin conectar', mini('fn', 'openIgApiDialog', 'Revisar / conectar'))}
        ${item('Clave de Instagram', c.igCredentialSaved || c.igCredential?.data, 'Guardada cifrada', 'El cliente no la cargó (la carga en su portal)')}
        ${item('Perfil de Chrome', c.chromeProfile?.loggedInAt, `KS-${esc(String(c.igHandle || '').replace(/^@/, ''))} · sesión iniciada`, 'Sin preparar', mini('fn', 'openChromeProfileDialog', 'Preparar perfil'))}</div>`)}
      ${box('2 · Cómo publica', `<div class="ksd-g3" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px">${modes.map(modeCard).join('')}</div>
        <div style="display:flex;flex-wrap:wrap;gap:18px;font-size:14px">
          <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="ksdFb" ${d.fb ? 'checked' : ''}> Compartir también en Facebook</label>
          <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="ksdTh" ${d.th ? 'checked' : ''}> Compartir también en Threads</label>
          <span style="${T.muted}">${c.crossPost?.answeredAt ? 'Elegido el ' + new Date(c.crossPost.answeredAt).toLocaleDateString('es-AR') : 'El cliente todavía no eligió: lo puede hacer en su portal.'}</span></div>`)}
      ${box('3 · Ritmo y respuestas', `<div class="ksd-g3" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;font-size:14px">
        ${info('Reparto según el plan', (c.plan?.postsPerMonth || c.plan?.reelsPerMonth) ? `${Number(c.plan.postsPerMonth || 0)} de feed y ${Number(c.plan.reelsPerMonth || 0)} reels al mes${c.plan?.storiesPerDay ? ` · ${Number(c.plan.storiesPerDay)} historias por día` : ''} <span style="${T.muted}">(≈${Math.max(1, Math.round((Number(c.plan.postsPerMonth || 0) + Number(c.plan.reelsPerMonth || 0)) / 4.33))} por semana, en los mejores días y horarios; nunca más de lo contratado)</span>` : 'Sin cupo cargado: el bot usa el régimen diario')}
        ${info('Respuestas a mensajes', 'La IA sugiere, vos aprobás')}
        ${info('Descripciones', 'Las escribe la IA')}</div>`)}
      ${box('4 · Contrato y otras redes', `<div class="ksd-g3" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;font-size:14px">
        ${info('Contrato y cobro', `Plan ${esc(c.plan?.name || 'Mensual')}${c.billing?.dueDate ? ' · vence ' + esc(c.billing.dueDate) : ''} · <span style="color:${b.color}">${b.text}</span>`)}
        ${info('TikTok', tt.connected ? `Sesión guardada${tt.handle ? ' · @' + esc(String(tt.handle).replace(/^@/, '')) : ''}` : 'Sin sesión')}
        ${info('Google Drive / Photos', c.driveFolderId ? 'Carpeta vinculada' : 'Sin vincular')}</div>`)}
      ${toolsHtml.trim() ? box('5 · Herramientas de la cuenta', `<div class="ksd-g3" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px 12px">${toolsHtml}</div>`) : ''}
      <div style="display:flex;justify-content:flex-end;align-items:center;gap:10px">
        ${d.dirty ? `<span style="${T.muted}">Hay cambios sin guardar</span>` : ''}
        <button type="button" data-a="saveSettings" style="${T.btnGrad.replace('border-radius:12px', 'border-radius:10px')};${d.dirty ? '' : 'opacity:.7'}">Guardar</button>
      </div></main>`;
  }

  // ── 3, 4, 6 · Contenido · Prospectos · Agencia ────────────────────────────
  const PAGES = {
    contenido: { title: 'Contenido', sub: 'Las herramientas para producir, para cualquier cliente.', tiles: [
      ['click', 'openFabricaReelsBtn', '🎬 Fábrica de Reels', 'Plantillas, filtros, velocidad y VoxStudio (voces en off)'],
      ['photos', '', '🖼 Carrusel de fotos (feed)', 'Plantillas con la marca de cada cliente, listo para aprobar'],
      ['click', 'topMetaBtn', '🎥 Videos con Meta AI', 'Ronda diaria y régimen de cada cliente'],
      ['click', 'topQueueBtn', '🏭 Cola de creación', 'Cada video nuevo se convierte en reel solo']] },
    prospectos: { title: 'Prospectos', sub: 'Buscar clientes nuevos para la agencia.', tiles: [] },
    agencia: { title: 'Agencia', sub: 'El negocio de la agencia: cobros, altas, sitio, música y bitácora.', tiles: [
      ['dialog', 'newClientDialog', '➕ Alta rápida de cliente', 'Sumar una cuenta nueva'],
      ['click', 'openGlobalConfigBtn', '🌐 Servicios y precios, sitio y landing', 'Textos y servicios (Google Maps incluido)'],
      ['dialog', 'portalMusicDialog', '🎵 Música del portal', 'Audio ambiente del portal'],
      ['dialog', 'quickNotesDialog', '📝 Bitácora interna', 'Recordatorios y seguimiento'],
      ['portal', '', '👤 Ver el portal del cliente', 'Cómo lo ve tu cliente']] }
  };
  function renderPage(k) {
    const p = PAGES[k];
    if (k === 'prospectos') return `<main class="ksd-main ksx-main" style="padding-bottom:8px"><div id="ksProspectsMount"></div></main>`;
    if (k === 'publicidad') return `<main class="ksd-main ksx-main"><div id="ksAdsMount"></div></main>`;
    if (k === 'agencia') {
      const icons = { newClientDialog: 'person_add', openGlobalConfigBtn: 'language', portalMusicDialog: 'music_note', quickNotesDialog: 'edit_note', '': 'visibility' };
      return `<main class="ksd-main ksx-main">
      <div id="ksFinanceMount"></div>
      <section aria-label="Atajos de la agencia" class="ksx-card" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:8px;padding:16px 24px">
        <span class="ksx-label" style="margin-right:8px">Atajos</span>
        ${p.tiles.map(([t, v, title, desc]) => `<a href="#" data-a="${t}" data-id="${v}" title="${desc}" class="ksx-act ghost" style="gap:4px"><span class="material-symbols-outlined ksx-ic c-sec" aria-hidden="true">${icons[v] || 'arrow_forward'}</span>${title.replace(/^\S+\s/, '')}</a>`).join('')}
      </section>
      <div id="ksCatalogMount"></div></main>`;
    }
    return `<main class="ksd-main" style="max-width:1280px;width:100%;box-sizing:border-box;margin:0 auto;padding:24px 24px 8px;display:flex;flex-direction:column;gap:22px">
      <div><h1 style="margin:0;font-family:'Playfair Display',serif;font-size:34px">${p.title}</h1><p style="margin:6px 0 0;color:var(--ks-text-muted);font-size:15px">${p.sub}</p></div>
      ${k === 'agencia' ? '<div id="ksFinanceMount"></div><div id="ksCatalogMount"></div>' : ''}
      ${p.tiles.length ? `<div class="ksd-g3" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px">${p.tiles.map(([t, v, title, desc]) => {
        const attrs = t === 'link' ? `href="${v}"` : `href="#" data-a="${t}" data-id="${v}"`;
        return `<a ${attrs} style="${T.card};text-decoration:none;color:var(--ks-text);transition:border-color .15s"><h2 style="margin:0;font-family:'Playfair Display',serif;font-size:20px;color:var(--ks-gold-text)">${title}</h2><p style="margin:0;color:var(--ks-text-muted);font-size:13px">${desc}</p></a>`;
      }).join('')}</div>` : ''}</main>`;
  }

  // ── 5 · Bots ──────────────────────────────────────────────────────────────
  function botRows() {
    const bots = g('overviewData')?.bots || {};
    const cs = clients();
    return Object.entries(bots).map(([key, b]) => {
      const [cid] = key.split(':');
      const c = cs.find(x => x.id === cid);
      const logs = (b.logs || []).map(l => String(l).replace(/^\[[^\]]*\]\s*/, ''));
      const clean = (t) => String(t).replace(/^[^\p{L}\p{N}"«¿¡@]+/u, '').trim();
      const title = clean((logs[0] || key).replace(/\.\.\.$/, ''));
      const last = logs[logs.length - 1] || '';
      const tail = logs.slice(-6).join('\n');
      let state = 'done';
      if (b.status === 'running') state = /⏳.*(ocupado|turno)/i.test(last) ? 'waiting' : 'running';
      else if (/Salteado/.test(tail)) state = 'skipped';
      else if (b.status === 'error') state = 'error';
      const why = state === 'skipped' ? (tail.match(/⏸[^\n]*/) || [last])[0] : state === 'error' ? (tail.match(/(❌|ERR:)[^\n]*/g) || [last]).pop() : last;
      const human = String(why).replace(/^ERR:\s*/, '').replace(/^Finalizado con código 0$/, 'Terminado bien').replace(/^Finalizado con código (\d+)$/, 'Terminó con un problema (código $1). Abrí «Ver detalle técnico».');
      return { key, cid, state, title, why: clean(human), who: c ? handleOf(c) : '', startedAt: b.startedAt || '' };
    }).sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  }
  function ago(iso) {
    const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    return !iso || isNaN(s) ? '' : s < 60 ? `hace ${s} s` : s < 3600 ? `hace ${Math.round(s / 60)} min` : `hace ${Math.round(s / 3600)} h`;
  }
  function renderBots() {
    const rows = botRows();
    const by = (st) => rows.filter(r => st.includes(r.state));
    const run = by(['running']), wait = by(['waiting']), attn = by(['skipped', 'error']), done = by(['done']);
    const cs = clients();
    const turn = run[0] ? `Turno actual: ${esc(run[0].title)}` : 'Ningún bot está usando Chrome ahora';
    const empty = (t) => `<div style="color:var(--ks-text-muted);font-size:14px;padding:4px 2px">${t}</div>`;
    return `<main class="ksd-main" style="max-width:1280px;width:100%;box-sizing:border-box;margin:0 auto;padding:24px 24px;display:flex;flex-direction:column;gap:22px">
      <div><h1 style="margin:0;font-family:'Playfair Display',serif;font-size:30px">Bots</h1>
        <p style="margin:6px 0 0;color:var(--ks-text-muted);font-size:15px">Cada fila dice en una frase qué hace el bot, en qué cuenta, y si espera, por qué.</p></div>
      <section aria-label="Tu Chrome" style="display:flex;flex-wrap:wrap;align-items:center;gap:16px;padding:16px 18px;border-radius:14px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.08)">
        <strong>Tu Chrome</strong>
        ${cs.length ? cs.map(c => { const ok = Boolean(c.chromeProfile?.loggedInAt); return `<span style="padding:6px 12px;border-radius:999px;font-size:13px;${ok ? 'background:rgba(16,185,129,0.12);color:var(--ks-green-text)' : 'background:rgba(245,185,66,0.14);color:var(--ks-text-soft)'}">Perfil KS-${esc(String(c.igHandle || '').replace(/^@/, ''))} · ${ok ? 'sesión iniciada' : 'sin preparar'}</span>`; }).join('') : ''}
        <span style="margin-left:auto;color:var(--ks-text-muted);font-size:13px">Los bots usan Chrome de a uno. ${turn}</span>
      </section>
      <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
        <section aria-label="Ahora" style="flex:1 1 400px;min-width:0;display:flex;flex-direction:column;gap:10px">
          <h2 style="margin:0;font-size:16px;color:var(--ks-gold-text)">Trabajando ahora · ${run.length}</h2>
          ${run.length ? run.map(r => `<div ${clk(r.cid)} style="cursor:${r.cid ? 'pointer' : 'default'};padding:14px 16px;border-radius:12px;background:var(--ks-card);border:1px solid rgba(245,185,66,0.35);display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><strong>${esc(r.title)}</strong><span style="color:var(--ks-text-muted);font-size:13px">${esc(ago(r.startedAt))}</span></div>
            <div class="ksd-bar" style="height:6px;border-radius:999px;background:rgba(var(--ks-ink-rgb),0.08);overflow:hidden"><div></div></div>
            <div style="color:var(--ks-text-soft);font-size:13px">${esc(r.why)}</div></div>`).join('') : empty('Ningún bot trabajando ahora.')}
          <h2 style="margin:10px 0 0;font-size:16px">Esperando turno · ${wait.length}</h2>
          ${wait.length ? wait.map(r => `<div ${clk(r.cid)} style="cursor:${r.cid ? 'pointer' : 'default'};padding:14px 16px;border-radius:12px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.08)"><strong>${esc(r.title)}</strong><div style="color:var(--ks-text-muted);font-size:13px;margin-top:4px">${esc(r.who ? r.who + ' · ' : '')}${esc(r.why)}</div></div>`).join('') : empty('Nadie esperando turno.')}
        </section>
        <section aria-label="Salteados y errores" style="flex:1 1 400px;min-width:0;display:flex;flex-direction:column;gap:10px">
          <h2 style="margin:0;font-size:16px;color:var(--ks-gold-text)">Salteados · necesitan algo de vos</h2>
          ${attn.length ? attn.map(r => `<div style="padding:14px 16px;border-radius:12px;background:rgba(245,185,66,0.08);border:1px solid rgba(245,185,66,0.4);display:flex;flex-wrap:wrap;align-items:center;gap:12px">
            <div style="flex:1 1 240px;min-width:0"><strong>${esc(r.title)}</strong><div style="color:var(--ks-gold-text);font-size:13px;margin-top:4px">${esc(r.why)}</div></div>
            ${r.cid ? `<button type="button" data-a="client" data-id="${esc(r.cid)}" data-tab="ajustes" style="${T.btnGold}">Abrir su perfil</button>` : ''}</div>`).join('') : empty('Todo en orden ✨')}
          <h2 style="margin:10px 0 0;font-size:16px">Terminados hoy · ${done.length}</h2>
          ${done.length ? done.slice(0, 12).map(r => `<div ${clk(r.cid)} style="cursor:${r.cid ? 'pointer' : 'default'};padding:12px 16px;border-radius:12px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.08);display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:14px"><span>${esc(r.title)}${r.who && !r.title.includes(r.who) ? ' · ' + esc(r.who) : ''}</span><span style="color:var(--ks-green-text)">OK</span></div>`).join('') : empty('Todavía nada terminado hoy.')}
          <button type="button" data-a="tech" style="align-self:flex-start;height:40px;padding:0 14px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:transparent;color:var(--ks-text-soft)">Ver detalle técnico</button>
        </section>
      </div></main>`;
  }

  // ── Pintar la pantalla que corresponde ────────────────────────────────────
  function renderScreen() {
    const el = $id('ksdScreen');
    if (!el) return;
    const c = S.clientId ? clientById(S.clientId) : null;
    let html = '';
    if (S.clientId && c) {
      html = fichaHead(c);
      if (S.tab === 'todo') html += renderTodoSummary(c);
      else if (S.tab === 'contenido') html += renderContenido(c);
      else if (S.tab === 'estrategia') html += renderEstrategia(c);
      else if (S.tab === 'calendario') html += renderCalendario(c);
      else if (S.tab === 'ajustes') html += renderAjustes(c);
    } else if (S.section === 'inicio') html = renderInicio();
    else if (S.section === 'clientes') html = renderClientes();
    else if (S.section === 'bots') html = renderBots();
    else html = renderPage(S.section);
    // Mantener el foco del buscador mientras se re-dibuja
    const hadFocus = document.activeElement?.id === 'ksdSearch';
    el.innerHTML = html;
    if (!S.clientId && S.section === 'prospectos') window.KSProspects?.mount($id('ksProspectsMount'));
    if (!S.clientId && S.section === 'publicidad') window.KSAds?.mount($id('ksAdsMount'));
    if (!S.clientId && S.section === 'agencia') { window.KSFinance?.mount($id('ksFinanceMount')); window.KSCatalog?.mount($id('ksCatalogMount')); }
    if (hadFocus) { const i = $id('ksdSearch'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  }

  // Qué partes viejas del panel se muestran debajo (mensajes, estadísticas, tienda, prospectos…)
  function applyViews() {
    const ov = $id('overviewView'), ws = $id('workspaceView');
    const showOv = !S.clientId && ['contenido', 'prospectos', 'agencia'].includes(S.section);
    const showWs = Boolean(S.clientId) && LEGACY_TABS.includes(S.tab);
    ov?.classList.toggle('ksd-show', showOv);
    ws?.classList.toggle('ksd-show', showWs);
    if (ov) ov.dataset.ovMode = S.section;
    if (ws) ws.dataset.wsTab = S.tab;
    if (ws) ws.dataset.mobileTab = 'all';
    if (showOv && S.section === 'prospectos') { window.KarenCollapse?.open($id('agencyProspectsCard')); window.loadAgencyProspects?.(); }
    if (showOv && S.section === 'contenido') { ['contentQueueDetails', 'metaRoundDetails'].forEach(id => { const d = $id(id); if (d && 'open' in d) d.open = true; }); }
    if (showWs && S.tab === 'mensajes') ['dmInboxDetails', 'dmQueueDetails', 'commentsInboxDetails'].forEach(id => { const d = $id(id); if (d && 'open' in d) d.open = true; });
    const bots = S.section === 'bots' && !S.clientId;
    clearInterval(botsTimer); botsTimer = null;
    if (bots) botsTimer = setInterval(() => { if (S.section === 'bots' && !S.clientId) { renderScreen(); renderHeader(); } }, 3000);
  }
  function renderAll() {
    document.body.classList.add('ksd');
    renderHeader();
    renderScreen();
    applyViews();
  }

  // ── Navegación ────────────────────────────────────────────────────────────
  let inside = false; // evita que nuestras llamadas a las funciones viejas vuelvan a pasar por los enganches
  function callOrig(fn, ...args) { inside = true; try { return fn(...args); } finally { inside = false; } }
  const TAB_MAP = { material: 'contenido', ig: 'contenido', pending: 'calendario', calendar: 'calendario', dms: 'mensajes', comments: 'mensajes', tiendacloud: 'tienda', stats: 'estadisticas', recommendations: 'estadisticas', all: 'todo' };
  const mapTab = (t) => TAB_MAP[t] || (TABS.some(x => x[0] === t) ? t : 'todo');

  function go(section) {
    S.menuOpen = false;
    const wasClient = Boolean(S.clientId);
    S.section = section; S.clientId = '';
    if (wasClient || !$id('overviewView') || $id('overviewView').classList.contains('hidden') || !$id('fabricaReelsView')?.classList.contains('hidden')) {
      const f = g('showOverviewView'); if (f) callOrig(f);
    }
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function openClient(id, tab) {
    S.menuOpen = false;
    S.section = 'clientes'; S.clientId = id; S.tab = mapTab(tab); S.matLimit = 40; S.draft = null; S.calDay = '';
    const now = new Date(); S.calY = now.getFullYear(); S.calM = now.getMonth();
    const f = g('enterClientSpace');
    if (f) callOrig(f, id, {}); // carga los datos del cliente con la función de siempre
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function setTab(k) {
    S.tab = mapTab(k); S.menuOpen = false;
    if (S.tab === 'ajustes') S.draft = null;
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveForClient(path, body) {
    const c = g('currentClient')?.() || clientById(S.clientId);
    if (!c) return;
    const fetchAdmin = g('fetchAdminEndpoint'), tokenOf = g('getAdminToken'), apiAdmin = g('apiAdmin');
    const opts = { method: 'PUT', body: JSON.stringify(body) };
    let saved = 0, err = null;
    try { const r = await fetchAdmin('', path, opts, tokenOf(false)); r.resp.ok ? saved++ : (err = new Error(r.data?.error || `Error ${r.resp.status}`)); } catch (e) { err = e; }
    if (g('bridgeOnline') && location.origin !== g('bridge')?.()) { try { await apiAdmin(path, opts, true); saved++; } catch (e) { err = err || e; } }
    if (!saved) throw err || new Error('No se pudo guardar');
  }

  // Abre la Fábrica y, adentro, el Estudio de fotos (carrusel de feed)
  function openPhotoStudio() {
    document.getElementById('openFabricaReelsBtn')?.click();
    let n = 0;
    const t = setInterval(() => {
      const w = document.getElementById('fabricaReelsFrame')?.contentWindow;
      if (w?.KSLayer) { clearInterval(t); w.KSLayer.open('feed'); } else if (++n > 60) clearInterval(t);
    }, 300);
  }
  function inAppQuestion({ title = 'Confirmar acción', message = '', input = false, value = '', confirmText = 'Aceptar' } = {}) {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'premium-dialog';
      d.style.cssText = 'max-width:460px;width:92vw;padding:20px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(245,185,66,.3);border-radius:16px;';
      d.innerHTML = `<form method="dialog" style="display:flex;flex-direction:column;gap:12px"><h3 style="margin:0;font-family:'Playfair Display',serif;color:var(--ks-gold-text)">${esc(title)}</h3><p style="margin:0;color:var(--ks-text-soft);font-size:14px;line-height:1.45">${esc(message)}</p>${input ? `<input id="ksQuestionInput" value="${esc(value)}" style="width:100%" autofocus>` : ''}<div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" data-cancel style="${T.btnGhost};height:38px">Cancelar</button><button type="submit" style="${T.btnGold};height:38px">${esc(confirmText)}</button></div></form>`;
      document.body.appendChild(d);
      d.querySelector('[data-cancel]').onclick = () => { d.close('cancel'); };
      d.addEventListener('close', () => { const ok = d.returnValue !== 'cancel'; const val = d.querySelector('#ksQuestionInput')?.value ?? true; d.remove(); resolve(ok ? val : null); }, { once: true });
      d.showModal();
    });
  }
  window.ksInAppQuestion = inAppQuestion;
  const ACTIONS = {
    photos: () => openPhotoStudio(),
    portal: () => window.open(portalHref(), '_blank', 'noopener'),
    reload: () => { window.__ksOverviewState = ''; renderAll(); g('loadOverview')?.(true); },
    nav: (el) => go(el.dataset.k),
    cfilter: (el) => { S.cfilter = el.dataset.k; document.querySelectorAll('[data-a="cfilter"]').forEach(b => b.classList.toggle('on', b.dataset.k === S.cfilter)); const b = $id('ksdClientsBody'); if (b) b.innerHTML = clientRows(); },
    client: (el) => openClient(el.dataset.id, el.dataset.tab),
    tab: (el) => setTab(el.dataset.k),
    back: () => go('clientes'),
    menu: () => { S.menuOpen = !S.menuOpen; renderHeader(); },
    newClient: () => { S.menuOpen = false; $id('newClientBtn')?.click(); },
    click: (el) => { S.menuOpen = false; $id(el.dataset.id)?.click(); renderHeader(); },
    dialog: (el) => $id(el.dataset.id)?.showModal?.(),
    fn: (el) => { const f = g(el.dataset.id); if (typeof f === 'function') f(); },
    tech: () => { techOpen = true; $id('botMonitorDialog')?.classList.remove('hidden'); },
    matFilter: (el) => { S.matFilter = el.dataset.k; S.matFolder = ''; S.matLimit = 40; renderScreen(); },
    matMore: () => { S.matLimit += 40; renderScreen(); },
    openFolder: (el) => { S.matFolder = el.dataset.gid || ''; renderScreen(); },
    closeFolder: () => { S.matFolder = ''; renderScreen(); },
    avatarAddHook: async () => {
      const c = clientById(S.clientId), inp = $id('ksdAvatarNewHook');
      const val = inp?.value.trim();
      if (!c || !val) return;
      const base = (c.avatarConfig?.customHooks?.length ? c.avatarConfig.customHooks : await ensureAvatarHooks(c));
      const next = [...base, val].slice(0, 15);
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar-config`, { method: 'PUT', body: JSON.stringify({ customHooks: next }) });
        if (res?.success) { c.avatarConfig = res.avatarConfig; inp.value = ''; renderScreen(); }
      } catch (err) { toast(err.message); }
    },
    avatarRemoveHook: async (el) => {
      const c = clientById(S.clientId), idx = Number(el.dataset.idx);
      if (!c || !Number.isInteger(idx)) return;
      const base = (c.avatarConfig?.customHooks?.length ? [...c.avatarConfig.customHooks] : [...(await ensureAvatarHooks(c))]);
      base.splice(idx, 1);
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar-config`, { method: 'PUT', body: JSON.stringify({ customHooks: base }) });
        if (res?.success) { c.avatarConfig = res.avatarConfig; renderScreen(); }
      } catch (err) { toast(err.message); }
    },
    avatarGenerate: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const photoUrl = c.avatarConfig?.photoUrl || picOf(c);
      if (!photoUrl) return toast('Subí primero la foto del avatar (📷 Subir foto avatar).');
      const hooks = c.avatarConfig?.customHooks?.length ? c.avatarConfig.customHooks : await ensureAvatarHooks(c);
      try {
        toast('🤖 Iniciando bot de Gemini para generar Avatares...');
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/generate`, {
          method: 'POST',
          // Un video de ~10 s con las 3 primeras frases (pausas entre frases para cortarlas en 3 clips).
          // Van todos: el puente salta los ya usados y toma los 3 siguientes sin usar.
          body: JSON.stringify({ photoUrl, hooks: hooks.slice(0, 15), maxVideos: 1, voiceStyle: c.avatarConfig?.voiceStyle || 'natural', language: c.avatarConfig?.language || 'es-AR' })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar el bot de Gemini');
        toast(res.message || '🤖 Bot de Gemini Avatar iniciado');
      } catch (err) { toast(err.message); }
    },
    cloneAddPhrase: async () => {
      const c = clientById(S.clientId), inp = $id('ksdCloneNewPhrase');
      const val = inp?.value.trim();
      if (!c || !val) return;
      const base = (c.cloneConfig?.customPhrases?.length ? [...c.cloneConfig.customPhrases] : [...CLONE_DEFAULT_PHRASES]);
      if (base.some(p => clonePhraseKey(p) === clonePhraseKey(val))) {
        return toast('Esa frase ya está en el listado.');
      }
      const next = [...base, val].slice(0, 80);
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone-config`, { method: 'PUT', body: JSON.stringify({ customPhrases: next }) });
        if (res?.success) { c.cloneConfig = res.cloneConfig; inp.value = ''; renderScreen(); toast('✅ Frase agregada a MI clon'); }
        else throw new Error(res?.error || 'No se pudo agregar la frase');
      } catch (err) { toast(err.message); }
    },
    cloneRemovePhrase: async (el) => {
      const c = clientById(S.clientId), phrase = el.dataset.phrase || '';
      if (!c || !phrase) return;
      const base = (c.cloneConfig?.customPhrases?.length ? [...c.cloneConfig.customPhrases] : [...CLONE_DEFAULT_PHRASES]);
      const key = clonePhraseKey(phrase);
      const next = base.filter(p => clonePhraseKey(p) !== key);
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone-config`, { method: 'PUT', body: JSON.stringify({ customPhrases: next }) });
        if (res?.success) { c.cloneConfig = res.cloneConfig; renderScreen(); }
        else throw new Error(res?.error || 'No se pudo quitar la frase');
      } catch (err) { toast(err.message); }
    },
    cloneGenerate: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const photoUrl = c.avatarConfig?.photoUrl || picOf(c);
      if (!photoUrl) return toast('Subí primero la foto en la carpeta Avatar para usarla en MI clon.');
      const phrases = (c.cloneConfig?.customPhrases?.length ? c.cloneConfig.customPhrases : CLONE_DEFAULT_PHRASES);
      try {
        toast('🧬 Iniciando MI clon con las próximas 3 frases sin crear...');
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/generate`, {
          method: 'POST',
          body: JSON.stringify({
            phrases,
            voiceStyle: $id('ksdCloneVoice')?.value || c.cloneConfig?.voiceStyle || 'natural',
            language: $id('ksdCloneLang')?.value || c.cloneConfig?.language || 'es-AR',
            joinMode: $id('ksdCloneJoinMode')?.value || c.cloneConfig?.joinMode || 'dinamico',
            keepBackground: $id('ksdCloneKeepBg') ? $id('ksdCloneKeepBg').checked : (c.cloneConfig?.keepBackground !== false)
          })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar MI clon');
        toast(res.message || '🧬 MI clon iniciado');
      } catch (err) { toast(err.message); }
    },
    cloneCompose: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const sel = g('selectedUploadIds');
      const cloneIdsSet = new Set((c.uploads || []).filter(isCloneUpload).map(u => u.id));
      const uploadIds = [...(sel || [])].filter(id => cloneIdsSet.has(id));
      if (uploadIds.length < 2) return toast('Elegí al menos 2 clips de MI clon para unir en un video completo.');
      try {
        toast(`🎬 Uniendo ${uploadIds.length} clips de MI clon...`);
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/compose`, {
          method: 'POST',
          body: JSON.stringify({
            uploadIds,
            joinMode: $id('ksdCloneJoinMode')?.value || c.cloneConfig?.joinMode || 'dinamico'
          })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudieron unir los clips');
        uploadIds.forEach(id => sel?.delete?.(id));
        toast(`✅ Video completo unido (${res.clipCount} clips · ${res.durationSec}s)`);
        await g('loadOverview')?.(true);
      } catch (err) { toast(err.message); }
    },
    openFabrica: () => {
      const c = clientById(S.clientId);
      if (c && typeof window.openFabricaReelsView === 'function') window.openFabricaReelsView(c.id);
      else $id('openFabricaReelsBtn')?.click();
    },
    carRename: async (el) => {
      const c = clientById(S.clientId), gid = el.dataset.gid; if (!c || !gid) return;
      const items = (c.uploads || []).filter(u => u.groupId === gid);
      const cur = items[0]?.groupName || `Carrusel ${items.length} fotos`;
      const next = await inAppQuestion({ title: 'Renombrar carrusel', message: 'Elegí un nombre para identificarlo fácilmente.', input: true, value: cur, confirmText: 'Guardar' });
      if (next === null || !next.trim() || next.trim() === cur) return;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/uploads/group/${encodeURIComponent(gid)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ groupName: next.trim() })
        });
        if (!res?.success) throw new Error(res?.error || 'No se pudo renombrar');
        toast(`✏️ Carrusel renombrado a "${res.groupName}"`);
        await g('loadOverview')?.(true);
      } catch (err) { toast(String(err.message || err)); }
    },
    carRemove: async (el) => {
      const c = clientById(S.clientId), gid = el.dataset.gid, uid = el.dataset.id; if (!c || !gid || !uid) return;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/uploads/group/${encodeURIComponent(gid)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ removeUploadIds: [uid] })
        });
        if (!res?.success) throw new Error(res?.error || 'No se pudo quitar');
        toast('Foto quitada del carrusel');
        await g('loadOverview')?.(true);
      } catch (err) { toast(String(err.message || err)); }
    },
    carPublish: (el) => {
      const c = clientById(S.clientId), gid = el.dataset.gid; if (!c || !gid) return;
      const items = (c.uploads || []).filter(u => u.groupId === gid);
      if (!items.length) return;
      window.openComposerWithItems?.(items, { groupId: gid, groupName: items[0].groupName || 'Carrusel' });
    },
    editPhoto: (el) => {
      const c = clientById(S.clientId), item = (c?.uploads || []).find(u => u.id === el.dataset.id);
      if (item) window.editAdminPhoto?.(item.id);
    },
    trashPhoto: async (el) => {
      const c = clientById(S.clientId), item = (c?.uploads || []).find(u => u.id === el.dataset.id);
      if (!c || !item) return;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/uploads/${encodeURIComponent(item.id)}`, { method: 'PUT', body: JSON.stringify({ status: 'trashed' }) });
        if (!res?.success) throw new Error(res?.error || 'No se pudo mover a papelera');
        g('selectedUploadIds')?.delete(item.id);
        toast('🗑️ Movido a Papelera');
        await g('loadOverview')?.(true);
      } catch (err) { toast(String(err.message || err)); }
    },
    restorePhoto: async (el) => {
      const c = clientById(S.clientId), item = (c?.uploads || []).find(u => u.id === el.dataset.id);
      if (!c || !item) return;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/uploads/${encodeURIComponent(item.id)}`, { method: 'PUT', body: JSON.stringify({ status: item.previousStatus || 'pending' }) });
        if (!res?.success) throw new Error(res?.error || 'No se pudo restaurar');
        toast('↩ Material restaurado');
        await g('loadOverview')?.(true);
      } catch (err) { toast(String(err.message || err)); }
    },
    deletePhoto: async (el) => {
      const c = clientById(S.clientId), item = (c?.uploads || []).find(u => u.id === el.dataset.id);
      if (!c || !item) return;
      const ok = await inAppQuestion({ title: 'Eliminar definitivamente', message: `¿Querés eliminar DEFINITIVAMENTE “${item.filename || 'este archivo'}”? Esta acción no se puede deshacer.`, confirmText: 'Eliminar' });
      if (ok === null) return;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/uploads/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
        if (!res?.success) throw new Error(res?.error || 'No se pudo eliminar');
        g('selectedUploadIds')?.delete(item.id);
        toast('🗑️ Material eliminado definitivamente');
        await g('loadOverview')?.(true);
      } catch (err) { toast(String(err.message || err)); }
    },
    openGallery: () => {
      const list = Array.isArray(S.visibleGalleryItems) ? S.visibleGalleryItems : [];
      if (!list.length) return;
      if (window.openAdminGalleryLightbox) {
        window.openAdminGalleryLightbox(list, 0, {
          initialView: list.length > 1 ? 'grid' : 'stage',
          title: S.visibleGalleryTitle || 'Material del cliente'
        });
      }
    },
    viewMedia: (el) => {
      const c = clientById(S.clientId);
      const list = Array.isArray(S.visibleGalleryItems) && S.visibleGalleryItems.length
        ? S.visibleGalleryItems
        : (c?.uploads || []);
      const idx = list.findIndex(u => String(u.id) === String(el.dataset.id));
      if (idx >= 0 && window.openAdminGalleryLightbox) {
        window.openAdminGalleryLightbox(list, idx, {
          initialView: 'stage',
          title: S.visibleGalleryTitle || 'Material del cliente'
        });
        return;
      }
      const item = (c?.uploads || []).find(u => String(u.id) === String(el.dataset.id));
      if (!item) return;
      window.openAdminLightbox?.(item.url, item.filename || 'Material', item.notes || '', item.type || 'image');
    },
    toggleSelectMode: () => { S.selectMode = !S.selectMode; if (!S.selectMode) g('selectedUploadIds')?.clear?.(); renderScreen(); },
    bulkEditSelected: () => window.editAdminPhotosBulk?.([...g('selectedUploadIds')]),
    todayPublished: () => {
      const pubList = window._ksdTodayPublished || [];
      const pendList = window._ksdTodayPending || [];
      let dlg = $id('ksdTodayPubDialog');
      if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'ksdTodayPubDialog';
        dlg.setAttribute('closedby', 'any');
        dlg.setAttribute('aria-labelledby', 'ksdTodayPubTitle');
        dlg.className = 'premium-dialog';
        dlg.style.cssText = 'max-width:760px;width:95vw;background:rgba(var(--ks-ground-rgb),0.97);border:1px solid rgba(110,231,183,0.3);padding:20px;';
        document.body.appendChild(dlg);
      }
      const pubRows = pubList.length
        ? pubList.map(({ c, p }) => {
            const safeIgUrl = /^https?:\/\//i.test(String(p.igPostUrl || '')) ? p.igPostUrl : '';
            const link = safeIgUrl
              ? `<a href="${esc(safeIgUrl)}" target="_blank" rel="noopener" style="padding:5px 10px;border-radius:8px;background:rgba(16,185,129,0.2);border:1px solid rgba(110,231,183,0.4);color:var(--ks-green-text);font-size:12px;font-weight:700;text-decoration:none;white-space:nowrap;">Ver en IG ↗</a>`
              : `<span style="font-size:11.5px;color:var(--ks-text-muted);white-space:nowrap;">Sin link</span>`;
            return `<div style="${T.row};align-items:center;">
              <div style="width:46px;height:46px;border-radius:10px;background:var(--ks-raised);flex:0 0 auto;position:relative;overflow:hidden">${postThumb(p)}</div>
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(handleOf(c))} · ${typeLabel(p)}</div>
                <div style="${T.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.publishedAt ? hhmm(p.publishedAt) + ' hs · ' : ''}${esc(p.title || p.caption || 'Publicación')}</div>
              </div>
              ${link}
            </div>`;
          }).join('')
        : `<div style="padding:14px;color:var(--ks-text-muted);font-size:13px;border:1px dashed rgba(var(--ks-ink-rgb),0.1);border-radius:10px;">Todavía no hay publicaciones salidas hoy.</div>`;
      const pendRows = pendList.length
        ? `<div style="margin-top:16px;"><h3 style="margin:0 0 8px;font-size:14px;color:var(--ks-gold-text);">⏰ Faltan publicar hoy (${pendList.length})</h3>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${pendList.map(({ c, p }) => `<div style="display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(245,185,66,0.08);border:1px solid rgba(245,185,66,0.22);font-size:13px;">
                <span style="color:var(--ks-gold-strong);font-weight:700;width:48px;">${hhmm(p.scheduledAt)}</span>
                <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(handleOf(c))} · ${typeLabel(p)} · ${esc(p.title || 'Publicación')}</span>
                <span style="font-size:11px;color:var(--ks-text-soft);">${p.status === 'pending_approval' ? 'Por aprobar' : 'Programada'}</span>
              </div>`).join('')}
            </div></div>`
        : '';
      dlg.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
          <h2 id="ksdTodayPubTitle" style="margin:0;font-family:'Playfair Display',serif;font-size:20px;">🚀 Hoy en todas las cuentas</h2>
          <button type="button" id="ksdTodayPubCloseBtn" class="btn btn-outline btn-icon" aria-label="Cerrar">✕</button>
        </div>
        <h3 style="margin:0 0 8px;font-size:14px;color:var(--ks-green-text);">✅ Publicadas hoy (${pubList.length})</h3>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:48vh;overflow-y:auto;">${pubRows}</div>
        ${pendRows}`;
      dlg.querySelector('#ksdTodayPubCloseBtn').onclick = () => dlg.close();
      dlg.showModal();
    },
    carAdd: (el) => {
      const c = clientById(S.clientId), gid = el.dataset.gid; if (!c || !gid) return;
      const items = (c.uploads || []).filter(u => u.groupId === gid);
      const carName = items[0]?.groupName || 'Carrusel';
      const availableSlots = Math.max(0, 20 - items.length);
      const loose = (c.uploads || []).filter(u => !u.groupId && (u.targetFormat || 'feed') !== 'photo_bank' && uploadStatusInfo(c, u).state === 'available').slice(0, availableSlots);
      let dlg = $id('ksdAddPhotosDialog');
      if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'ksdAddPhotosDialog';
        dlg.setAttribute('closedby', 'any');
        dlg.setAttribute('aria-labelledby', 'ksdAddPhotosTitle');
        dlg.className = 'premium-dialog';
        dlg.style.cssText = 'max-width:720px;width:95vw;background:rgba(var(--ks-ground-rgb),0.96);border:1px solid rgba(245,185,66,0.28);padding:18px;';
        document.body.appendChild(dlg);
      }
      const picked = new Set();
      dlg.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;">
          <h2 id="ksdAddPhotosTitle" style="margin:0;font-family:'Playfair Display',serif;font-size:19px;">➕ Agregar fotos a «${esc(carName)}»</h2>
          <button type="button" id="ksdAddCloseBtn" class="btn btn-outline btn-icon" aria-label="Cerrar">✕</button>
        </div>
        <div id="ksdAddGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px;max-height:55vh;overflow-y:auto;padding:4px;">
          ${loose.length ? loose.map(u => {
            const src = u.thumbnailUrl || (u.type !== 'video' ? u.url : '');
            const media = src ? `<img src="${esc(src)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block">`
              : `<video src="${esc(u.url)}#t=0.5" preload="metadata" muted playsinline style="width:100%;height:100%;object-fit:cover;display:block"></video>`;
            return `<button type="button" data-pick-id="${esc(u.id)}" style="aspect-ratio:1/1;border-radius:10px;overflow:hidden;border:2px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-navy);padding:0;position:relative;cursor:pointer;">${media}<span class="ksd-add-chk" style="display:none;position:absolute;top:6px;right:6px;width:22px;height:22px;border-radius:50%;background:#f5b942;color:#040712;font-weight:800;font-size:12px;align-items:center;justify-content:center;">✓</span></button>`;
          }).join('') : `<div style="grid-column:1/-1;color:var(--ks-text-muted);padding:24px;text-align:center;">${availableSlots ? 'No hay fotos sueltas disponibles en el material. Subí nuevas fotos primero con «Subir».' : 'Este carrusel ya tiene 20 fotos, el máximo permitido por Instagram.'}</div>`}
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
          <button type="button" id="ksdAddCancelBtn" class="btn btn-outline btn-sm">Cancelar</button>
          <button type="button" id="ksdAddConfirmBtn" class="btn btn-primary btn-sm" disabled>Agregar seleccionadas (0)</button>
        </div>`;
      const confirmBtn = dlg.querySelector('#ksdAddConfirmBtn');
      dlg.querySelector('#ksdAddCloseBtn').onclick = () => dlg.close();
      dlg.querySelector('#ksdAddCancelBtn').onclick = () => dlg.close();
      dlg.querySelector('#ksdAddGrid').onclick = (ev) => {
        const b = ev.target.closest('[data-pick-id]');
        if (!b) return;
        const id = b.dataset.pickId;
        const chk = b.querySelector('.ksd-add-chk');
        if (picked.has(id)) {
          picked.delete(id);
          b.style.borderColor = 'rgba(var(--ks-ink-rgb),0.14)';
          if (chk) chk.style.display = 'none';
        } else {
          picked.add(id);
          b.style.borderColor = '#f5b942';
          if (chk) chk.style.display = 'flex';
        }
        confirmBtn.disabled = picked.size === 0;
        confirmBtn.textContent = `Agregar seleccionadas (${picked.size})`;
      };
      confirmBtn.onclick = async () => {
        if (!picked.size) return;
        confirmBtn.disabled = true;
        try {
          const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/uploads/group/${encodeURIComponent(gid)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ addUploadIds: [...picked] })
          });
          if (!res?.success) throw new Error(res?.error || 'No se pudieron agregar');
          dlg.close();
          toast(`➕ ${picked.size} foto(s) agregada(s) a "${res.groupName}"`);
          await g('loadOverview')?.(true);
        } catch (err) {
          toast(String(err.message || err));
          confirmBtn.disabled = false;
        }
      };
      dlg.showModal();
    },
    phoneTab: (el) => { S.phoneTab = el.dataset.k; renderScreen(); },
    pick: (el) => { window.toggleUploadSelection?.(el.dataset.id); renderScreen(); },
    clearSel: () => { $id('clearSelectedUploadsBtn')?.click(); renderScreen(); },
    calMonth: (el) => { S.calM += Number(el.dataset.d); if (S.calM < 0) { S.calM = 11; S.calY--; } if (S.calM > 11) { S.calM = 0; S.calY++; } renderScreen(); },
    calDay: (el) => { S.calDay = el.dataset.d; renderScreen(); },
    preview: (el) => window.openPendingPreviewModal?.(el.dataset.id),
    republish: (el) => window.republishClientPost?.(el.dataset.id, 'now'),
    schedule: (el) => {
      $id('openComposerModalBtn')?.click();
      setTimeout(() => { const i = $id('postScheduledAt'); if (i) { i.value = `${el.dataset.d}T12:00`; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); } }, 250);
    },
    approve: async (el) => {
      const btn = el; btn.disabled = true; btn.textContent = 'Aprobando…';
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${el.dataset.cid}/posts/${el.dataset.id}/approve`, { method: 'POST' });
        if (!res.success) throw new Error(res.error || 'No se pudo aprobar');
        toast('✅ Publicación aprobada y programada');
        await g('loadOverview')?.(true);
      } catch (err) { toast(String(err.message || err)); btn.disabled = false; btn.textContent = 'Aprobar'; }
    },
    remind: async (el) => {
      const c = clientById(el.dataset.id); if (!c) return;
      const txt = `Hola ${nameOf(c)}! Entrá a tu portal ${location.origin}/client y tocá «Conectar Instagram» así podemos publicar y responder por vos. Son 30 segundos 🙌`;
      try { await navigator.clipboard.writeText(txt); toast('Mensaje copiado: pegáselo al cliente por WhatsApp'); } catch { toast(txt); }
    },
    saveSettings: async () => {
      const c = clientById(S.clientId), d = S.draft; if (!c || !d) return;
      try {
        if (d.mode !== (c.igPublishMode || 'auto')) {
          await saveForClient(`/api/agency/admin/clients/${c.id}/ig-publish-mode`, { mode: d.mode });
          c.igPublishMode = d.mode; c.igPublishModeUpdatedAt = new Date().toISOString();
        }
        if (d.fb !== Boolean(c.crossPost?.facebook) || d.th !== Boolean(c.crossPost?.threads)) {
          await saveForClient(`/api/agency/admin/clients/${c.id}/cross-post`, { facebook: d.fb, threads: d.th });
          c.crossPost = { facebook: d.fb, threads: d.th, answeredAt: new Date().toISOString() };
        }
        d.dirty = false; renderScreen(); toast('Ajustes guardados');
      } catch (err) { toast('No se pudo guardar: ' + err.message); }
    },
    openBible: async () => {
      let dlg = $id('ksdBibleDialog');
      if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'ksdBibleDialog';
        dlg.style.cssText = 'max-width:780px;width:92vw;max-height:86vh;border-radius:18px;border:1px solid rgba(245,185,66,0.35);background:var(--ks-navy);color:var(--ks-text);padding:22px;overflow:auto';
        document.body.appendChild(dlg);
      }
      dlg.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><strong style="font-size:20px;color:var(--ks-gold-text)">📖 Biblia Operativa — Studio KS Marketing</strong><button type="button" onclick="this.closest(\'dialog\').close()" style="border:0;background:transparent;color:var(--ks-text-muted);font-size:20px;cursor:pointer">✕</button></div><div id="ksdBibleBody" style="font-size:14px;line-height:1.6;color:var(--ks-text-soft)">Cargando Biblia...</div>';
      dlg.showModal();
      try {
        const r = await fetch('/api/agency/bible').then(x => x.json());
        const body = $id('ksdBibleBody');
        if (!body) return;
        const typesHtml = (r.contentTypes || []).map(t => `<li><strong>${esc(t.label)}</strong>: ${esc(t.guide)}</li>`).join('');
        const stepsHtml = (r.narrativeSteps || []).map(s => `<li>${esc(s)}</li>`).join('');
        const checkHtml = (r.checklist10 || []).map((q, i) => `<li>${i + 1}. ${esc(q.label)}${q.critical ? ' <span style="color:var(--ks-gold-text)">(Crítico)</span>' : ''}</li>`).join('');
        body.innerHTML = `<p style="padding:12px;border-radius:12px;background:rgba(245,185,66,0.1);border:1px solid rgba(245,185,66,0.25);color:var(--ks-gold-text)"><strong>Principio Fundamental:</strong> Creá contenido para personas, no simplemente videos para redes sociales. Nunca mezcles estrategias ni publiques contenido vacío.</p>
          <h3 style="color:var(--ks-text);margin:14px 0 6px">Los 7 Tipos de Contenido (A–G)</h3><ul style="margin:0;padding-left:18px">${typesHtml}</ul>
          <h3 style="color:var(--ks-text);margin:14px 0 6px">Estructura Narrativa Obligatoria (7 pasos)</h3><ul style="margin:0;padding-left:18px">${stepsHtml}</ul>
          <h3 style="color:var(--ks-text);margin:14px 0 6px">Autocontrol de Calidad (10 puntos antes de entregar)</h3><ul style="margin:0;padding-left:18px">${checkHtml}</ul>`;
      } catch (e) { const body = $id('ksdBibleBody'); if (body) body.textContent = 'No se pudo cargar la Biblia: ' + e.message; }
    },
    researchDossier: async (el) => {
      const cid = el.dataset.id; const c = clientById(cid); if (!c) return;
      el.disabled = true; const prev = el.textContent; el.textContent = '⏳ Investigando nicho...';
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${cid}/dossier/research`, { method: 'POST', body: JSON.stringify({}) });
        if (!res.success) throw new Error(res.error || 'No se pudo investigar');
        c.nicheDossier = res.dossier;
        toast(`✅ Nicho investigado con ${res.provider || 'IA'}`);
        renderScreen();
      } catch (err) { toast('❌ ' + (err.message || err)); el.disabled = false; el.textContent = prev; }
    },
    saveDossierAdmin: async (el) => {
      const cid = el.dataset.id; const c = clientById(cid); if (!c) return;
      const split = (id) => String($id(id)?.value || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const payload = {
        ...(c.nicheDossier || {}),
        verifiedFacts: split('ksdDosFacts'),
        creativeHypotheses: split('ksdDosHyp'),
        painPoints: split('ksdDosPain'),
        frequentQuestions: split('ksdDosFreq'),
        commonMistakes: split('ksdDosMistakes'),
        industryMyths: split('ksdDosMyths'),
        debateTopics: split('ksdDosDebate'),
        voiceAndLimits: { ...(c.nicheDossier?.voiceAndLimits || {}), neverSay: split('ksdDosNever') }
      };
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${cid}/dossier`, { method: 'PUT', body: JSON.stringify(payload) });
        if (!res.success) throw new Error(res.error || 'Error guardando dossier');
        c.nicheDossier = res.dossier;
        toast('✅ Dossier guardado');
        renderScreen();
      } catch (err) { toast('❌ ' + (err.message || err)); }
    },
    addSeries: async (el) => {
      const cid = el.dataset.id; const c = clientById(cid); if (!c) return;
      const title = String($id('ksdNewSeriesTitle')?.value || '').trim();
      const premise = String($id('ksdNewSeriesPremise')?.value || '').trim();
      if (!title) return toast('Escribí un nombre para la serie');
      const next = [...(c.nicheDossier?.recurringSeries || []), { id: 'ser_' + Date.now().toString(36), title, premise, recurringElement: '', episodesCount: 0, nextEpisodeIdea: premise }];
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${cid}/dossier`, { method: 'PUT', body: JSON.stringify({ ...(c.nicheDossier || {}), recurringSeries: next }) });
        if (!res.success) throw new Error(res.error || 'Error');
        c.nicheDossier = res.dossier;
        toast('✅ Serie agregada');
        renderScreen();
      } catch (err) { toast('❌ ' + (err.message || err)); }
    },
    delSeries: async (el) => {
      const cid = el.dataset.id; const idx = Number(el.dataset.idx); const c = clientById(cid); if (!c) return;
      const next = (c.nicheDossier?.recurringSeries || []).filter((_, i) => i !== idx);
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${cid}/dossier`, { method: 'PUT', body: JSON.stringify({ ...(c.nicheDossier || {}), recurringSeries: next }) });
        if (!res.success) throw new Error(res.error || 'Error');
        c.nicheDossier = res.dossier;
        renderScreen();
      } catch (err) { toast('❌ ' + (err.message || err)); }
    }
  };

  function bind() {
    const root = $id('ksdRoot');
    if (!root || root.dataset.bound) return;
    root.dataset.bound = '1';
    root.addEventListener('click', (e) => {
      const el = e.target.closest('[data-a]');
      if (!el || !root.contains(el)) { if (S.menuOpen && !e.target.closest('.ksd-hdr-right')) { S.menuOpen = false; renderHeader(); } return; }
      const fn = ACTIONS[el.dataset.a];
      if (!fn) return;
      if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault();
      fn(el);
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.id === 'ksdCloneNewPhrase') {
        e.preventDefault();
        ACTIONS.cloneAddPhrase?.();
        return;
      }
      if (e.key !== 'Enter' || e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return;
      const el = e.target.closest('[role="link"][data-a]');
      if (el) ACTIONS[el.dataset.a]?.(el);
    });
    root.addEventListener('input', (e) => {
      if (e.target.id === 'ksdSearch') { S.search = e.target.value; const b = $id('ksdClientsBody'); if (b) b.innerHTML = clientRows(); }
    });
    root.addEventListener('change', async (e) => {
      if (e.target.dataset?.a === 'moveSel') {
        const dest = e.target.value;
        e.target.value = '';
        if (!dest) return;
        const c = clientById(S.clientId);
        const ids = [...(g('selectedUploadIds') || [])];
        if (!c || !ids.length) return;
        if (typeof window.moveAdminUploadsTo === 'function') {
          await window.moveAdminUploadsTo(ids, dest);
        }
        return;
      }
      if (e.target.id === 'ksdAvatarVoice' || e.target.id === 'ksdAvatarLang') {
        const c = clientById(S.clientId);
        if (!c) return;
        const patch = e.target.id === 'ksdAvatarVoice' ? { voiceStyle: e.target.value } : { language: e.target.value };
        try {
          const saved = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar-config`, { method: 'PUT', body: JSON.stringify(patch) });
          if (saved?.success) { c.avatarConfig = saved.avatarConfig; toast(e.target.id === 'ksdAvatarVoice' ? '🎙️ Estilo de voz guardado' : '🌐 Idioma guardado'); }
          else throw new Error(saved?.error || 'No se pudo guardar');
        } catch (err) { toast(err.message); }
        return;
      }
      if (e.target.id === 'ksdAvatarPhotoInput' && e.target.files?.[0]) {
        const c = clientById(S.clientId);
        const file = e.target.files[0];
        if (!c) return;
        try {
          toast('⏳ Subiendo foto para el Avatar...');
          let photoUrl = '';
          if (window.KSDirectUpload) {
            const up = await window.KSDirectUpload.upload(file, { folder: 'karen-studio/avatars' });
            photoUrl = up.url;
          }
          const body = photoUrl ? { photoUrl, enabled: true } : {
            enabled: true,
            photoDataUrl: await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); })
          };
          const saved = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar-config`, { method: 'PUT', body: JSON.stringify(body) });
          if (saved?.success) { c.avatarConfig = saved.avatarConfig; renderScreen(); toast('✅ Foto del avatar guardada'); }
        } catch (err) { toast(err.message); }
        return;
      }
      if (e.target.id === 'ksdCloneVoice' || e.target.id === 'ksdCloneLang' || e.target.id === 'ksdCloneJoinMode' || e.target.id === 'ksdCloneKeepBg') {
        const c = clientById(S.clientId);
        if (!c) return;
        const patch = e.target.id === 'ksdCloneVoice'
          ? { voiceStyle: e.target.value }
          : e.target.id === 'ksdCloneLang'
            ? { language: e.target.value }
            : e.target.id === 'ksdCloneJoinMode'
              ? { joinMode: e.target.value }
              : { keepBackground: e.target.checked };
        try {
          const saved = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone-config`, { method: 'PUT', body: JSON.stringify(patch) });
          if (saved?.success) { c.cloneConfig = saved.cloneConfig; toast('✅ Configuración de MI clon guardada'); }
          else throw new Error(saved?.error || 'No se pudo guardar');
        } catch (err) { toast(err.message); }
        return;
      }
      const d = S.draft; if (!d) return;
      if (e.target.name === 'ksdMode') { d.mode = e.target.value; d.dirty = true; renderScreen(); }
      else if (e.target.id === 'ksdFb') { d.fb = e.target.checked; d.dirty = true; renderScreen(); }
      else if (e.target.id === 'ksdTh') { d.th = e.target.checked; d.dirty = true; renderScreen(); }
    });
    root.addEventListener('dragstart', (e) => {
      const card = e.target.closest('[data-drag-id]');
      if (!card) return;
      const id = card.dataset.dragId;
      e.dataTransfer?.setData('text/plain', id);
      window._adminDraggingUploadId = id;
    });
    root.addEventListener('dragover', (e) => {
      const chip = e.target.closest('[data-a="matFilter"][data-k="trashed"]');
      const folder = e.target.closest('[data-a="openFolder"][data-gid]:not([data-gid="folder_avatar"]):not([data-gid="folder_mi_clon"])');
      if (!chip && !folder) return;
      e.preventDefault();
      if (chip) chip.style.outline = '2px solid #fb7185';
      if (folder) folder.style.outline = '2px solid #f5b942';
    });
    root.addEventListener('dragleave', (e) => {
      const chip = e.target.closest('[data-a="matFilter"][data-k="trashed"]');
      const folder = e.target.closest('[data-a="openFolder"][data-gid]:not([data-gid="folder_avatar"]):not([data-gid="folder_mi_clon"])');
      if (chip) chip.style.outline = '';
      if (folder) folder.style.outline = '';
    });
    root.addEventListener('drop', async (e) => {
      const chip = e.target.closest('[data-a="matFilter"][data-k="trashed"]');
      const folder = e.target.closest('[data-a="openFolder"][data-gid]:not([data-gid="folder_avatar"]):not([data-gid="folder_mi_clon"])');
      if (!chip && !folder) return;
      e.preventDefault();
      if (chip) chip.style.outline = '';
      if (folder) folder.style.outline = '';
      const dragId = e.dataTransfer?.getData('text/plain') || window._adminDraggingUploadId || '';
      window._adminDraggingUploadId = '';
      const sel = g('selectedUploadIds');
      const ids = dragId && sel?.has?.(dragId) ? [...sel] : (dragId ? [dragId] : []);
      if (!ids.length) return;
      if (folder) {
        const c = clientById(S.clientId), gid = folder.dataset.gid;
        if (!c || !gid) return;
        try {
          const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/uploads/group/${encodeURIComponent(gid)}`, {
            method: 'PUT',
            body: JSON.stringify({ addUploadIds: ids })
          });
          if (!res?.success) throw new Error(res?.error || 'No se pudo agregar al carrusel');
          ids.forEach(id => sel?.delete?.(id));
          toast(`🧩 Agregado(s) a «${res.groupName || 'Carrusel'}» (${res.count}/20)`);
          await g('loadOverview')?.(true);
        } catch (err) { toast(String(err.message || err)); }
        return;
      }
      if (typeof window.moveAdminUploadsTo === 'function') {
        await window.moveAdminUploadsTo(ids, 'trashed');
      }
    });
  }

  // ── Enganches con el panel existente ──────────────────────────────────────
  function hook() {
    const origEnter = g('enterClientSpace');
    if (typeof origEnter === 'function' && !origEnter.__ksd) {
      const w = function (id, opts = {}) {
        const r = origEnter.apply(this, arguments);
        if (!inside) { S.section = 'clientes'; S.clientId = id; S.tab = mapTab(opts?.tab); S.draft = null; S.calDay = ''; renderAll(); }
        return r;
      };
      w.__ksd = true; window.enterClientSpace = w; try { enterClientSpace = w; } catch {}
    }
    const origOv = g('showOverviewView');
    if (typeof origOv === 'function' && !origOv.__ksd) {
      const w = function () {
        const r = origOv.apply(this, arguments);
        if (!inside) { if (S.clientId) S.section = 'clientes'; S.clientId = ''; renderAll(); }
        return r;
      };
      w.__ksd = true; window.showOverviewView = w; try { showOverviewView = w; } catch {}
    }
    // Cuando llegan datos nuevos (cada vez que se actualiza el panel) se vuelve a dibujar
    ['renderClientWorkspace', 'renderWalletAndPortfolio'].forEach(name => {
      const orig = g(name);
      if (typeof orig === 'function' && !orig.__ksd) {
        const w = function () { const r = orig.apply(this, arguments); try { renderAll(); } catch (e) { console.warn('[panel]', e); } return r; };
        w.__ksd = true; window[name] = w;
      }
    });
    const origBots = g('renderBotsTerminal');
    if (typeof origBots === 'function' && !origBots.__ksd) {
      const w = function () {
        const r = origBots.apply(this, arguments);
        if (!techOpen) $id('botMonitorDialog')?.classList.add('hidden'); // el cuadro técnico solo se abre si lo pedís
        try { renderHeader(); if (S.section === 'bots' && !S.clientId) renderScreen(); } catch {}
        return r;
      };
      w.__ksd = true; window.renderBotsTerminal = w;
    }
    $id('closeBotMonitorBtn')?.addEventListener('click', () => { techOpen = false; });
    // Los atajos viejos (menús, enlaces) llevan a la pestaña nueva que corresponde.
    // Las llamadas internas de enterClientSpace (con skipHistory) no cambian la pestaña.
    window.setAdminMobileTab = (tab, opts) => { if (inside || opts?.skipHistory || !S.clientId) return; setTab(mapTab(tab)); };
  }

  function tagWorkspace() {
    const ws = $id('workspaceView');
    if (!ws || ws.dataset.ksdTagged) return;
    ws.dataset.ksdTagged = '1';
    ws.querySelectorAll('[data-admin-sec]').forEach(el => { el.dataset.wsSec = TAB_MAP[el.dataset.adminSec] || 'todo'; });
    const obj = $id('unifiedObjectivesCard'); if (obj) obj.dataset.wsSec = 'estadisticas';
    const adv = $id('advisorBlock'); if (adv) adv.dataset.wsSec = 'estadisticas';
  }
  function tagOverview() {
    const ov = $id('overviewView');
    if (!ov || ov.dataset.ksdTagged) return;
    ov.dataset.ksdTagged = '1';
    const tag = (el, v) => { if (el) el.dataset.ovSec = v; };
    [...ov.children].forEach(ch => { if (!ch.dataset.ovSec) ch.dataset.ovSec = 'inicio'; });
    tag($id('ovAutomations'), 'contenido');
    tag($id('metaRoundCard'), 'contenido');
    tag($id('contentQueueCard'), 'contenido');
    tag($id('agencyProspectsCard'), 'prospectos');
    tag($id('ovPendingPayAlert'), 'agencia');
  }

  function init() {
    const shell = $id('adminMainShell');
    if (!shell || typeof g('showOverviewView') !== 'function') return setTimeout(init, 200);
    if (!$id('ksdRoot')) {
      const root = document.createElement('div');
      root.id = 'ksdRoot';
      root.innerHTML = '<div id="ksdHeader"></div><div id="ksdScreen"></div>';
      shell.prepend(root);
    }
    tagOverview(); tagWorkspace(); bind(); hook();
    window.ksAdminClients = () => clients();
    window.addEventListener('ks-overview', () => { if (!document.activeElement || (document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA')) renderAll(); });
    const inClient = !$id('workspaceView')?.classList.contains('hidden') && g('currentClient')?.();
    if (inClient) { S.section = 'clientes'; S.clientId = g('currentClient')().id; S.tab = 'todo'; }
    renderAll();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
