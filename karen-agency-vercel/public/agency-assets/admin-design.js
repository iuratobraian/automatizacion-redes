// Panel de Karen Studio — pantallas del diseño aprobado el 11/12/2026 (lienzo «nuevo panel ordenado»).
// Cada pantalla copia el dibujo (tipografías, tarjetas, colores, distribución) y se llena con los datos reales.
// Los botones llaman a las mismas funciones de siempre: solo cambia cómo se ve y dónde está cada cosa.
//   Inicio · Clientes (ficha con pestañas) · Contenido · Prospectos · Bots · Agencia
(function () {
  'use strict';
  const $id = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  if (typeof document !== 'undefined' && !$id('ksd-bento-css')) {
    const st = document.createElement('style');
    st.id = 'ksd-bento-css';
    st.textContent = `
      .ksd-bento-2col { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 16px; align-items: start; }
      @media (max-width: 1024px) { .ksd-bento-2col { grid-template-columns: minmax(0, 1fr); } }
      .ksd-bento-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
      .ksd-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      @media (max-width: 600px) { .ksd-grid-2 { grid-template-columns: minmax(0, 1fr); } }
      .ksd-glass-card { border-radius: 20px; background: var(--ks-card); border: 1px solid rgba(var(--ks-ink-rgb), 0.12); padding: 16px; box-shadow: 0 12px 32px rgba(11, 28, 48, 0.08); display: flex; flex-direction: column; gap: 14px; min-width: 0; }
      .ksd-soft-box { border-radius: 14px; background: var(--ks-raised); border: 1px solid rgba(var(--ks-ink-rgb), 0.09); padding: 10px 12px; min-width: 0; }
      .ksd-pill-input { flex: 1; min-width: 0; height: 38px; padding: 0 14px; border-radius: 999px; border: 1px solid rgba(var(--ks-ink-rgb), 0.14); background: var(--ks-navy); color: var(--ks-text); font-size: 13px; outline: none; box-sizing: border-box; }
      .ksd-pill-input:focus { border-color: #DC1786; }
      .ksd-select-box { width: 100%; height: 38px; padding: 0 28px 0 12px; border-radius: 12px; border: 1px solid rgba(var(--ks-ink-rgb), 0.14); background: var(--ks-navy); color: var(--ks-text); font-size: 12px; font-weight: 600; box-sizing: border-box; }
      .ksd-h-serif { margin: 0; font-family: 'Playfair Display', Georgia, serif; font-style: italic; font-weight: 700; color: var(--ks-text); line-height: 1.2; }
      dialog.ksd-modal:modal { overscroll-behavior: contain; }
      dialog.ksd-modal::backdrop { overflow: hidden; overscroll-behavior: contain; background: rgba(4, 7, 18, 0.55); }
      @media (max-width: 640px) { .ksd-mat { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }
    `;
    document.head?.appendChild(st);
  }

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
  const SECTIONS = [['inicio', 'Inicio'], ['clientes', 'Clientes'], ['contenido', 'Contenido'], ['prospectos', 'Prospectos'], ['bots', 'Bots'], ['sala', 'Sala de Trabajo'], ['publicidad', 'Publicidad'], ['agencia', 'Agencia'], ['config', 'Configuración']];
  const S = {
    section: 'inicio', clientId: '', tab: 'todo',
    search: '', matFilter: 'available', matFolder: '', avatarLook: '', avatarLocsOpen: false, matLimit: 14, feedLooseLimit: 14, storyLimit: 14, reelLimit: 14, folderItemsLimit: 14, phoneTab: 'feed', selectMode: false,
    calY: new Date().getFullYear(), calM: new Date().getMonth(), calDay: '',
    draft: null, menuOpen: false, ajustesSub: 'config',
    pendingSel: new Set(),
    dossierGroup: 'base', dossierShowAll: false, dossierEditing: {}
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
  const PENDING = ['pending_approval', 'pending_publish', 'scheduled', 'publishing'];
  const ACTIVE_POST_STATUSES = new Set(['published', ...PENDING]);
  const effectivePostDate = (p) => p?.status === 'published' ? (p.publishedAt || p.scheduledAt || '') : (p?.scheduledAt || p?.publishedAt || '');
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
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow + 7);
    const inWeek = (c.posts || []).filter(p => {
      if (!p || !ACTIVE_POST_STATUSES.has(p.status)) return false;
      const t = effectivePostDate(p);
      if (!t) return false;
      const d = new Date(t);
      return !isNaN(d) && d >= start && d < end;
    });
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
          ${SECTIONS.filter(([k]) => !['publicidad', 'config'].includes(k) || active === k).map(([k, l]) => `<a href="#" data-a="nav" data-k="${k}" class="${k === active ? 'on' : ''}"${k === active ? ' aria-current="page"' : ''}>${l}${k === 'bots' && n ? ` <span class="ksx-count">${n}</span>` : ''}</a>`).join('')}
        </nav>
        <div class="ksd-hdr-right ksx-right">
          ${(() => { const cur = S.clientId ? clientById(S.clientId) : null; const lbl = cur ? `Abrir Fábrica de Reels con ${esc(nameOf(cur))}` : 'Abrir Fábrica de Reels'; return `<button type="button" data-a="openFabrica" title="${lbl}" class="ksx-btn"><span class="material-symbols-outlined ksx-ic pri" aria-hidden="true">movie_edit</span>Fábrica de Reels</button>`; })()}
          <button type="button" data-a="openNotifsCenter" aria-label="Notificaciones" class="ksx-icon-btn"><span class="material-symbols-outlined ksx-ic lg" aria-hidden="true">notifications</span>${unread ? `<span class="ksx-count ksx-badge">${unread}</span>` : ''}</button>
          <button type="button" data-a="newClient" class="ksx-cta"><span class="material-symbols-outlined ksx-ic" aria-hidden="true">add</span>Nuevo cliente</button>
          <button type="button" data-a="menu" aria-label="Más opciones" class="ksx-icon-btn"><span class="material-symbols-outlined ksx-ic lg" aria-hidden="true">more_horiz</span></button>
          ${S.menuOpen ? `<div class="ksx-menu">
            <button type="button" data-a="click" data-id="topBridgePill">${online ? '🟢 PC conectada' : '🔴 PC apagada'}</button>
            <button type="button" data-a="theme">${light ? '☾ Tema oscuro' : '☀ Tema claro'}</button>
            <button type="button" data-a="nav" data-k="publicidad">📣 Publicidad</button>
            ${S.clientId ? `<button type="button" data-a="tab" data-k="ajustes">🛠️ Ajustes del cliente</button>` : ''}
            <button type="button" data-a="nav" data-k="config">⚙️ Configuración</button>
            ${[['link', '/soporte?tab=admin', '🛟 Soporte y reclamos'], ['link', portalHref(), '👤 Ver panel del cliente'], ['link', '/agency', '🌐 Portal público']].map(([t, v, l]) => t === 'click'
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
  // Tarjeta KPI del diseño: compacta, clicable para ver desglose por cliente
  function kpiCard(label, value, sub, tone, gold, icon, extra = '') {
    const isClick = extra.includes('data-a=');
    return `<article class="ksx-card ksx-kpi${gold ? ' gold' : ''}${isClick ? ' ksx-click' : ''}" ${extra}>
      <header class="ksx-between"><span class="ksx-label${gold ? ' c-sec' : ''}">${label}</span>${ic(icon, 'lg ' + (tone || ''))}</header>
      <div class="ksx-kpi-val"><span class="ksx-display ${gold || tone === 'c-err' ? tone : ''}">${value}</span><span class="ksx-body-sm ksx-kpi-sub">${sub}</span>${isClick ? ic('chevron_right', 'ksx-kpi-go') : ''}</div></article>`;
  }
  function dayBanner(done, total, missing) {
    const pct = total ? Math.min(100, Math.max(0, Math.round(done / total * 100))) : 0;
    const txt = total > 0 ? `${done} de ${total} hechas · ${missing > 0 ? `${missing} faltan hoy` : 'todo publicado ✨'}` : 'Sin publicaciones hoy';
    return `<a href="#" role="button" data-a="todayPublished" aria-label="Progreso de hoy en todas las cuentas" class="ksx-card ksx-banner ksx-click" style="text-decoration:none">
      <div class="ksx-between"><div style="min-width:0"><span class="ksx-label">${ic('today', 'c-ter')}Progreso del día</span><p class="ksx-title-lg">${txt}</p></div><span class="ksx-display c-ter">${pct}%</span></div>
      <div class="ksx-bar"><div style="width:${pct}%"></div></div>
      <div class="ksx-between c-var"><span class="ksx-body-sm">Ver ${done === 1 ? 'link publicado' : `los ${done} links publicados`} y pendientes de hoy</span>${ic('arrow_forward', 'ksx-hint-ic')}</div></a>`;
  }
  function weekBanner(done, total, accounts) {
    const pct = total ? Math.min(100, Math.max(0, Math.round(done / total * 100))) : 0;
    return `<div role="button" tabindex="0" data-a="statDetail" data-k="week" aria-label="Progreso de la semana por cliente" class="ksx-card ksx-banner ksx-click">
      <div class="ksx-between"><div style="min-width:0"><span class="ksx-label">${ic('date_range', 'c-sec')}Progreso de la semana</span><p class="ksx-title-lg">${done} de ${total} hechas</p></div><span class="ksx-display c-sec">${pct}%</span></div>
      <div class="ksx-bar gold"><div style="width:${pct}%"></div></div>
      <div class="ksx-between c-var"><span class="ksx-body-sm">${accounts} cuenta${accounts === 1 ? '' : 's'} · ${Math.max(0, total - done)} restante${total - done === 1 ? '' : 's'} hasta el domingo · ver por cliente</span>${ic('arrow_forward', 'ksx-hint-ic')}</div></div>`;
  }
  function renderInicio() {
    const cs = clients(), today = todayStr();
    const approvals = [], todayPosts = [], todayPublished = [];
    let published = 0, msgs = 0, dmsN = 0, comN = 0, dueSoon = 0, wDone = 0, wTotal = 0;
    cs.forEach(c => {
      const ws0 = weekStats(c); wDone += ws0.done; wTotal += ws0.total;
      (c.posts || []).forEach(p => {
        if (p.status === 'pending_approval') approvals.push({ c, p });
        if (p.status === 'published' && dayOf(effectivePostDate(p)) === today) { published++; todayPublished.push({ c, p }); }
        if (p.scheduledAt && dayOf(p.scheduledAt) === today && PENDING.includes(p.status)) todayPosts.push({ c, p });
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
      <div id="ksLiveProductionMount"></div>
      <section class="ksx-g2">
        ${dayBanner(published, published + todayPosts.length, todayPosts.length)}
        ${weekBanner(wDone, wTotal, cs.length)}
      </section>
      <section aria-label="Resumen" class="ksx-g4">
        ${kpiCard('Para aprobar', approvals.length, 'esperando OK', 'c-sec', true, 'pending_actions', 'role="button" tabindex="0" data-a="statDetail" data-k="approvals" aria-label="Ver desglose de publicaciones para aprobar"')}
        ${kpiCard('Publicadas hoy', published, `de ${published + todayPosts.length}`, 'c-ter', false, 'check_circle', 'role="button" tabindex="0" data-a="todayPublished" aria-label="Ver publicaciones de hoy por cuenta"')}
        ${kpiCard('Mensajes sin responder', msgs, `${dmsN} DM${dmsN === 1 ? '' : 's'} · ${comN} com.`, 'c-pri', false, 'forum', 'role="button" tabindex="0" data-a="statDetail" data-k="messages" aria-label="Ver desglose de mensajes sin responder por cuenta"')}
        ${kpiCard('Cobros por vencer', dueSoon, 'próximos 7 días', 'c-err', false, 'payments', 'role="button" tabindex="0" data-a="statDetail" data-k="billing" aria-label="Ver desglose de cobros por vencer y pendientes"')}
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
  // ── Tarjeta Google Drive central de la agencia (5 TB Pro) ───────────────────
  let _agencyDriveState = { loading: false, configured: true, drive: null, note: '', preview: null };
  let _agencyDriveMsgBound = false;
  async function agencyDriveFetch(path, opts = {}) {
    const token = adminAuthToken();
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      const cloudTok = localStorage.getItem('karen_admin_token') || '';
      if (cloudTok) headers['x-cloud-token'] = cloudTok;
    } catch {}
    const resp = await fetch(path, { ...opts, headers });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data.success === false) throw new Error(data.error || `Error ${resp.status}`);
    return data;
  }
  function renderAgencyDriveCard(el) {
    if (!el) return;
    const d = _agencyDriveState.drive || {};
    const connected = Boolean(d.connected);
    const days = Number(d.retentionDays) || 30;
    const autoOn = d.autoCleanupEnabled !== false;
    const note = _agencyDriveState.note;
    const prev = _agencyDriveState.preview;
    const statusBadge = connected
      ? `<span style="padding:3px 10px;border-radius:999px;background:rgba(16,185,129,0.16);color:var(--ks-green-text);font-size:12px;font-weight:700">🟢 Conectado${d.email ? ` · ${esc(d.email)}` : ''}</span>`
      : `<span style="padding:3px 10px;border-radius:999px;background:rgba(245,185,66,0.16);color:var(--ks-gold-text);font-size:12px;font-weight:700">⚪ Sin conectar</span>`;
    const folderSummary = connected
      ? `<div style="display:flex;flex-wrap:wrap;gap:8px;font-size:12px;color:var(--ks-text-soft)">
          <span style="padding:5px 10px;border-radius:10px;background:var(--ks-navy);border:1px solid rgba(var(--ks-ink-rgb),0.1)">📁 <strong>${esc(d.rootFolderName || 'Karen Studio Agencia')}</strong></span>
          <span style="padding:5px 10px;border-radius:10px;background:var(--ks-navy);border:1px solid rgba(var(--ks-ink-rgb),0.1)">👥 ${d.clientsOrganized || 0} / ${d.clientsTotal || 0} clientes ordenados</span>
          <span style="padding:5px 10px;border-radius:10px;background:var(--ks-navy);border:1px solid rgba(16,185,129,0.3);color:var(--ks-green-text)">🛡️ Protegido: Identidad, Avatar y Biblioteca reutilizable</span>
        </div>`
      : `<div style="font-size:12.5px;color:var(--ks-text-soft)">Conectá tu cuenta Google Pro (<strong>${esc(d.expectedEmail || 'karen84074070@gmail.com')}</strong>) una sola vez. Se creará automáticamente la carpeta <strong>Karen Studio Agencia</strong> con una subcarpeta por cada cliente (<em>Material nuevo</em>, <em>Publicados</em>, <em>Identidad y Avatar</em> y <em>Biblioteca reutilizable</em>) y una biblioteca reutilizable compartida.</div>`;
    const previewBox = prev ? `<div style="padding:10px 12px;border-radius:12px;background:rgba(59,130,246,0.1);border:1px solid rgba(59,130,246,0.3);font-size:12.5px;color:var(--ks-text)">
      <strong>Vista previa de limpieza (${prev.retentionDays} días):</strong> ${prev.eligibleCount} archivo${prev.eligibleCount === 1 ? '' : 's'} publicado${prev.eligibleCount === 1 ? '' : 's'} listo${prev.eligibleCount === 1 ? '' : 's'} para mover a la papelera de Drive · <strong>${prev.protectedSkipped}</strong> archivo${prev.protectedSkipped === 1 ? '' : 's'} reutilizables/identidad protegidos.
    </div>` : '';
    const lastSum = d.lastCleanupSummary ? `<span style="font-size:11.5px;color:var(--ks-text-muted)">Última limpieza: ${esc(whenLabel(d.lastCleanupSummary.ranAt || d.lastCleanupAt))} (${d.lastCleanupSummary.trashedCount || 0} movidos a papelera)</span>` : '';
    el.innerHTML = `<section aria-label="Almacenamiento Google Drive de la agencia" class="ksx-card" style="padding:18px 20px;border-radius:16px;gap:12px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <strong style="font-size:15px;color:var(--ks-text)">☁️ Google Drive 5 TB (Agencia)</strong>
          ${statusBadge}
        </div>
        ${lastSum}
      </div>
      ${folderSummary}
      ${!_agencyDriveState.configured ? `<div style="padding:8px 12px;border-radius:10px;background:rgba(245,185,66,0.14);border:1px solid rgba(245,185,66,0.4);font-size:12px;color:var(--ks-text)">Falta habilitar el permiso de conexión con Google en el servidor para iniciar la vinculación.</div>` : ''}
      ${note ? `<div style="padding:8px 12px;border-radius:10px;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.35);font-size:12.5px;color:var(--ks-text)">${esc(note)}</div>` : ''}
      ${previewBox}
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
        ${!connected
          ? `<button type="button" id="ksDriveConnectBtn" style="${T.btnGrad};height:36px;padding:0 16px;font-size:13px">Conectar Google Drive (5 TB)</button>`
          : `<button type="button" id="ksDriveOrganizeBtn" style="${T.btnGhost};height:36px;padding:0 12px;font-size:12.5px">📂 Ordenar clientes</button>
             <button type="button" id="ksDrivePreviewBtn" style="${T.btnGhost};height:36px;padding:0 12px;font-size:12.5px">👀 Ver qué se limpiaría</button>
             <button type="button" id="ksDriveCleanupBtn" style="${T.btnGrad};height:36px;padding:0 14px;font-size:12.5px">🧹 Limpiar publicados (+${days} días)</button>
             <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--ks-text-soft);margin-left:auto">Limpiar a los
               <input id="ksDriveDaysInput" type="number" min="7" max="365" value="${days}" style="width:62px;height:32px;border-radius:8px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-navy);color:var(--ks-text);padding:0 8px;font-size:12px"> días
             </label>
             <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--ks-text-soft);cursor:pointer">
               <input id="ksDriveAutoChk" type="checkbox"${autoOn ? ' checked' : ''}> Auto
             </label>
             <button type="button" id="ksDriveSaveCfgBtn" style="${T.btnGhost};height:32px;padding:0 10px;font-size:12px">Guardar</button>
             <button type="button" id="ksDriveDisconnectBtn" style="${T.btnGhost};height:32px;padding:0 10px;font-size:12px;color:var(--ks-rose-text)">Desconectar</button>`}
      </div>
    </section>`;
    $id('ksDriveConnectBtn')?.addEventListener('click', async () => {
      try {
        _agencyDriveState.note = 'Abriendo ventana de autorización de Google…'; renderAgencyDriveCard(el);
        const data = await agencyDriveFetch('/api/agency/admin/drive/connect', { method: 'POST', body: JSON.stringify({ openerOrigin: location.origin }) });
        const pop = window.open(data.url, 'ksAgencyDriveOAuth', 'width=520,height=660');
        if (!pop) { _agencyDriveState.note = 'Permití ventanas emergentes para conectar Google Drive.'; renderAgencyDriveCard(el); }
      } catch (e) { _agencyDriveState.note = e.message; renderAgencyDriveCard(el); }
    });
    $id('ksDriveOrganizeBtn')?.addEventListener('click', async () => {
      try {
        _agencyDriveState.note = 'Creando y ordenando carpetas por cliente…'; renderAgencyDriveCard(el);
        const data = await agencyDriveFetch('/api/agency/admin/drive/organize', { method: 'POST' });
        _agencyDriveState.drive = data.drive;
        _agencyDriveState.note = `Carpetas listas para ${data.result?.clientsOrganized || 0} cliente(s).`;
        renderAgencyDriveCard(el);
      } catch (e) { _agencyDriveState.note = e.message; renderAgencyDriveCard(el); }
    });
    $id('ksDrivePreviewBtn')?.addEventListener('click', async () => {
      try {
        const data = await agencyDriveFetch('/api/agency/admin/drive/cleanup', { method: 'POST', body: JSON.stringify({ dryRun: true }) });
        _agencyDriveState.preview = data.report;
        _agencyDriveState.note = '';
        renderAgencyDriveCard(el);
      } catch (e) { _agencyDriveState.note = e.message; renderAgencyDriveCard(el); }
    });
    $id('ksDriveCleanupBtn')?.addEventListener('click', async () => {
      if (!confirm(`¿Mover a la papelera de Google Drive los archivos ya publicados hace más de ${days} días? La Biblioteca reutilizable y la Identidad/Avatar NO se tocan.`)) return;
      try {
        _agencyDriveState.note = 'Limpiando archivos publicados vencidos…'; renderAgencyDriveCard(el);
        const data = await agencyDriveFetch('/api/agency/admin/drive/cleanup', { method: 'POST', body: JSON.stringify({ dryRun: false }) });
        _agencyDriveState.drive = data.drive;
        _agencyDriveState.preview = null;
        _agencyDriveState.note = `Listo: ${data.report?.trashedCount || 0} archivo(s) movidos a papelera. ${data.report?.protectedSkipped || 0} protegidos sin tocar.`;
        renderAgencyDriveCard(el);
      } catch (e) { _agencyDriveState.note = e.message; renderAgencyDriveCard(el); }
    });
    $id('ksDriveSaveCfgBtn')?.addEventListener('click', async () => {
      try {
        const retentionDays = Number($id('ksDriveDaysInput')?.value) || 30;
        const autoCleanupEnabled = Boolean($id('ksDriveAutoChk')?.checked);
        const data = await agencyDriveFetch('/api/agency/admin/drive/config', { method: 'POST', body: JSON.stringify({ retentionDays, autoCleanupEnabled }) });
        _agencyDriveState.drive = data.drive;
        _agencyDriveState.note = `Regla guardada: limpiar publicados a los ${data.drive.retentionDays} días (${data.drive.autoCleanupEnabled ? 'automático activo' : 'manual'}).`;
        renderAgencyDriveCard(el);
      } catch (e) { _agencyDriveState.note = e.message; renderAgencyDriveCard(el); }
    });
    $id('ksDriveDisconnectBtn')?.addEventListener('click', async () => {
      if (!confirm('¿Desconectar el Google Drive de la agencia? No se borra ningún archivo en tu Drive.')) return;
      try {
        const data = await agencyDriveFetch('/api/agency/admin/drive/disconnect', { method: 'POST' });
        _agencyDriveState.drive = data.drive;
        _agencyDriveState.preview = null;
        _agencyDriveState.note = 'Google Drive desconectado. Los archivos siguen intactos en tu cuenta.';
        renderAgencyDriveCard(el);
      } catch (e) { _agencyDriveState.note = e.message; renderAgencyDriveCard(el); }
    });
  }
  async function mountAgencyDriveCard(el) {
    if (!el) return;
    if (!_agencyDriveMsgBound) {
      _agencyDriveMsgBound = true;
      window.addEventListener('message', (ev) => {
        const okOrigins = new Set([location.origin, 'https://autredes.vercel.app', 'https://karen-agency-vercel.vercel.app']);
        if (!okOrigins.has(ev.origin) || ev.data?.type !== 'karen-agency-drive-oauth') return;
        const target = $id('ksAgencyDriveMount');
        _agencyDriveState.note = ev.data.message || (ev.data.status === 'connected' ? 'Google Drive conectado.' : 'No se pudo conectar Google Drive.');
        mountAgencyDriveCard(target);
      });
    }
    if (_agencyDriveState.drive) renderAgencyDriveCard(el);
    try {
      const data = await agencyDriveFetch('/api/agency/admin/drive/status');
      _agencyDriveState.configured = data.configured !== false;
      _agencyDriveState.drive = data.drive;
      renderAgencyDriveCard(el);
    } catch {
      renderAgencyDriveCard(el);
    }
  }

  function renderClientes() {
    const cs = clients(), n = cs.length;
    const cap = (() => { const v = parseInt(localStorage.getItem('ks-agency-capacity') || '', 10); return v > 0 ? v : 25; })();
    const withAppr = cs.filter(c => (c.posts || []).some(p => p.status === 'pending_approval')).length;
    const noIg = cs.filter(c => !isConnected(c)).length;
    const upToDate = cs.filter(c => billingInfo(c).text === 'Al día').length;
    const f = S.cfilter || 'all';
    return `<main class="ksd-main ksx-main">
      <section class="ksx-hero">
        <div><h1>Cartera de clientes. <em>${n} marca${n === 1 ? '' : 's'} activa${n === 1 ? '' : 's'}.</em></h1>
          <p>Entrá a la ficha de cada marca para revisar su grilla, dossier estratégico, mensajes y cobros.</p></div>
        <div class="ksx-tools">
          ${noIg ? `<button type="button" data-a="statDetail" data-k="igStatus" class="ksx-act" style="gap:4px;background:color-mix(in srgb,var(--md-error-ctr) 80%,transparent) !important;border-color:color-mix(in srgb,var(--md-error) 30%,transparent);color:var(--md-on-error-ctr)">${ic('link_off', 'c-err')}${noIg} sin IG conectado</button>` : ''}
          <button type="button" data-a="nav" data-k="prospectos" class="ksx-act ghost" style="gap:4px">${ic('person_add', 'c-sec')}Importar desde Prospectos</button>
        </div></section>
      <section class="ksx-g4" aria-label="Resumen de la cartera">
        ${kpiCard('Con piezas por aprobar', withAppr, `marca${withAppr === 1 ? '' : 's'} esperando OK`, 'c-sec', true, 'pending_actions', 'role="button" tabindex="0" data-a="statDetail" data-k="approvals" aria-label="Ver marcas con piezas por aprobar"')}
        ${kpiCard('Cuentas activas', n, `de ${cap} cupos`, 'c-ter', false, 'storefront', 'role="button" tabindex="0" data-a="statDetail" data-k="accounts" aria-label="Ver todas las cuentas ordenadas por demanda"')}
        ${kpiCard('IG conectado', n - noIg, noIg ? `${noIg} pendiente${noIg === 1 ? '' : 's'}` : 'todas conectadas', noIg ? 'c-err' : 'c-ter', false, 'verified', 'role="button" tabindex="0" data-a="statDetail" data-k="igStatus" aria-label="Ver estado de conexión de Instagram por cuenta"')}
        ${kpiCard('Abonos al día', upToDate, `${n - upToDate} por gestionar`, 'c-pri', false, 'payments', 'role="button" tabindex="0" data-a="statDetail" data-k="billingAll" aria-label="Ver estado de abonos por cuenta"')}
      </section>
      <section aria-label="Directorio de clientes" style="display:flex;flex-direction:column;gap:12px">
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
  const TABS = [['todo', 'Todo'], ['contenido', 'Contenido'], ['avatar', '🧑 Mi Avatar'], ['miclon', '🧬 Mi Clon'], ['dibujos', '🎨 Dibujos animados'], ['publicados', 'Publicados'], ['calendario', 'Calendario'], ['virales', '🔥 Virales'], ['mensajes', 'Mensajes'], ['whatsapp', '<span style="display:inline-flex;align-items:center;gap:5px"><svg width="14" height="14" viewBox="0 0 24 24" fill="#25D366" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.85 9.85 0 0 0 12.04 2zm5.82 14.12c-.24.68-1.42 1.3-1.95 1.38-.5.07-1.13.1-1.83-.12-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.37-.14-.2-1.18-1.57-1.18-2.99 0-1.42.74-2.12 1.01-2.41.27-.29.58-.36.77-.36.2 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.82 2 .89 2.14.07.15.12.32.02.51-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.3-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.06 1.31 2.35 1.46.29.15.46.12.63-.07.17-.2.73-.85.92-1.14.2-.29.39-.24.66-.15.27.1 1.71.81 2 .95.29.15.49.22.56.34.07.12.07.7-.17 1.38z"/></svg>WhatsApp</span>'], ['estadisticas', 'Estadísticas']];
  const LEGACY_TABS = ['mensajes', 'estadisticas', 'tienda'];
  const ymNow = () => new Date().toISOString().slice(0, 7);
  const publishedThisMonth = (c) => (c.posts || []).filter(p => p.status === 'published' && String(p.publishedAt || '').slice(0, 7) === ymNow());
  const initialsOf = (c) => esc((nameOf(c) || '?').trim().split(/\s+/).slice(0, 2).map(x => x.charAt(0)).join('').toUpperCase());
  const fmtN = (n) => Number(n || 0).toLocaleString('es-AR');
  const shortN = (n) => { n = Number(n || 0); return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1).replace('.0', '') + 'K' : fmtN(n); };
  const DOW = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  function dayHs(iso) {
    if (!iso) return 'Sin fecha';
    const d = new Date(iso); if (isNaN(d)) return 'Sin fecha';
    const k = dayOf(iso), t = todayStr(), tm = dayOf(new Date(Date.now() + 86400000)), ye = dayOf(new Date(Date.now() - 86400000));
    const diff = (d - new Date()) / 86400000;
    const day = k === t ? 'Hoy' : k === tm ? 'Mañana' : k === ye ? 'Ayer' : (diff > 0 && diff < 6) ? DOW[d.getDay()] : d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
    return `${day} · ${hhmm(iso)} hs`;
  }

  function fichaHead(c) {
    const b = billingInfo(c), conn = isConnected(c);
    const pend = (c.posts || []).filter(p => PENDING.includes(p.status)).length;
    const msgs = unreadDms(c).length + pendingComments(c);
    const pubN = publishedThisMonth(c).length;
    const av = picOf(c) ? `<img src="${esc(picOf(c))}" alt="" referrerpolicy="no-referrer">` : initialsOf(c);
    const bTone = b.text === 'Al día' ? 'ter' : b.text === 'Vencido' ? 'err' : 'sec';
    return `<section class="ksx-ficha" aria-label="Ficha del cliente"><div class="ksx-ficha-in kst-head">
      <div class="ksx-between" style="flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:8px;min-width:0">
          <a href="#" data-a="back" aria-label="Volver a Clientes" title="Volver a Clientes" class="kst-ibtn">${ic('arrow_back')}</a>
          <div class="ksx-av kst-av"><div>${av}</div></div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px;min-width:0">
            <h1 class="ksx-h2" style="font-size:22px">${esc(nameOf(c))}</h1>
            <button type="button" data-a="editClientIdentity" class="kst-ibtn" title="Cambiar nombre, etiqueta o tipo de cuenta" aria-label="Cambiar nombre, etiqueta o tipo de cuenta" style="width:28px;height:28px;min-width:28px">${ic('edit', 'c-sec')}</button>
            <span class="ksx-body-sm" style="font-size:13px">${esc(handleOf(c))}</span>
            <span class="ksx-pill sec">${esc(c.plan?.name || (c.accountType === 'personal' ? 'Cuenta personal' : 'Plan mensual'))}</span><span class="ksx-pill ${bTone}">${b.text}</span></div>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <span class="kst-conn" title="${conn ? 'Instagram conectado' : 'Instagram sin conectar'}" aria-label="${conn ? 'Instagram conectado' : 'Instagram sin conectar'}"><span class="kst-dot${conn ? '' : ' off'}" aria-hidden="true"></span></span>
          <button type="button" data-a="tab" data-k="tienda" class="kst-ibtn${S.tab === 'tienda' ? ' on' : ''}" title="Tienda del cliente" aria-label="Tienda del cliente" aria-pressed="${S.tab === 'tienda'}">${ic('storefront', 'c-sec')}</button>
          <a href="${portalHref(c.id)}" target="_blank" rel="noopener" class="kst-portal" title="Abrir portal del cliente">${ic('person', 'c-sec')}Ver portal</a>
        </div>
      </div>
      <nav aria-label="Pestañas de la ficha del cliente" role="tablist" class="ksd-tabs ksx-tabs">
        ${TABS.map(([k, l]) => {
          const on = k === S.tab;
          const extra = k === 'calendario' && pend ? `<span class="kst-tcount sec">${pend}</span>` : k === 'mensajes' && msgs ? `<span class="kst-tcount pri">${msgs}</span>` : k === 'publicados' && pubN ? `<span class="kst-tcount ter">${pubN}</span>` : '';
          return `<a href="#" role="tab" aria-selected="${on}" data-a="tab" data-k="${k}" class="${on ? 'on' : ''}">${l}${extra}</a>`;
        }).join('')}
      </nav></div></section>`;
  }

  // «Todo»: estadísticas, objetivos del mes y bento de 3 columnas (cola + avisos · material + mensajes · celular)
  function renderTodoSummary(c) {
    const posts = c.posts || [];
    const analytics = c.igAnalytics || c.instagramSnapshot?.insights || null, acc = analytics?.account || {};
    const snap = c.instagramSnapshot || {};
    const followers = Number(acc.followers ?? c.metrics?.followers ?? snap.followers ?? 0);
    const month = (Array.isArray(c.monthlyStats) ? c.monthlyStats : []).find(m => m.month === ymNow()) || null;
    const now = Number(month?.followersEnd ?? followers);
    const start = Number(month?.followersStart ?? c.metrics?.followersStart ?? now);
    const gain = start > 0 ? now - start : 0;
    const goal = Number(month?.followersGoal || c.metrics?.monthlyFollowersGoal || Math.max(start + 100, Math.round(start * 1.15)));
    const perMonth = Number(c.plan?.postsPerMonth || 0) + Number(c.plan?.reelsPerMonth || 0);
    const pubM = publishedThisMonth(c);
    const reach = Number(acc.reach28d ?? c.metrics?.reachMonthly ?? 0), views = Number(acc.views28d ?? 0);
    let eng = Number(acc.engagementRate ?? c.metrics?.engagementRate ?? 0);
    if (!eng && followers > 0) { const it = Number(acc.totalInteractions28d ?? acc.accountsEngaged28d ?? 0); if (it > 0) eng = Number((it / followers * 100).toFixed(2)); }
    const pubAll = posts.filter(p => p.status === 'published');
    const reelShare = pubAll.length ? Math.round(pubAll.filter(p => p.type === 'reel').length / pubAll.length * 100) : 0;
    const engTxt = eng >= 4 ? 'Muy alto' : eng >= 2 ? 'Bueno' : eng > 0 ? 'Bajo' : '';

    const stat = (label, value, pill, tone = 'ter', valTone = '') => `<div class="kst-card kst-stat"><span class="ksx-label">${label}</span>
      <div class="ksx-between" style="gap:8px"><span class="kst-num ${valTone}">${value}</span>${pill ? `<span class="ksx-pill ${tone}">${pill}</span>` : ''}</div></div>`;
    const stats = `<section class="kst-stats" aria-label="Estadísticas de la cuenta">
      ${stat('Seguidores', followers ? shortN(followers) : '—', gain ? `${gain > 0 ? '+' : ''}${fmtN(gain)} mes` : '')}
      ${stat('Alcance', reach ? shortN(reach) : '—', reach ? '28 días' : '')}
      ${stat('Vistas', views ? shortN(views) : '—', reelShare ? `Reels ${reelShare}%` : '', 'sec')}
      ${stat('Engagement', eng > 0 ? `${eng}%` : '—', engTxt, 'soft', 'c-pri')}
    </section>
    <section id="ksProfileHubMount" aria-label="Ideas, Plan Diario y WhatsApp integrados" style="margin-top:12px;border-radius:16px;background:#fff;border:1px solid rgba(15,23,42,0.08);box-shadow:0 4px 18px rgba(15,23,42,0.04);overflow:hidden"></section>`;

    // Objetivos del mes: piezas del plan, seguidores y el primer objetivo propio del cliente
    const goals = [];
    if (perMonth) goals.push(['Piezas', `${pubM.length}/${perMonth}`, pubM.length / perMonth]);
    if (goal > start) goals.push(['Seguidores', `${gain > 0 ? '+' : ''}${fmtN(gain)}/${fmtN(goal - start)}`, Math.max(0, gain) / (goal - start)]);
    const o = (c.objectives || [])[0];
    if (o && Number(o.target) > 0) goals.push([esc(o.title || 'Objetivo'), `${fmtN(o.current)}/${fmtN(o.target)}`, Number(o.current || 0) / Number(o.target)]);
    const gPct = goals.length ? Math.round(goals.reduce((s, x) => s + Math.min(1, x[2]), 0) / goals.length * 100) : 0;
    const dailyProg = typeof window.getClientDailyProgress === 'function'
      ? window.getClientDailyProgress(c, { recordSeen: true })
      : { doneCount: 0, totalCount: 0, pct: 100, pendingTasks: [] };
    const dSummary = dailyProg.totalCount === 0 ? 'Al día' : `${dailyProg.doneCount}/${dailyProg.totalCount} tareas`;
    const dPct = Number(dailyProg.pct || 0);
    const objectives = `<div class="kst-goal-grid">
      <section class="kst-card kst-goal" role="button" tabindex="0" onclick="document.getElementById('objectivesDetailDialog')?.showModal()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();document.getElementById('objectivesDetailDialog')?.showModal()}" title="Clic para ver y editar los objetivos propuestos del mes">
        <div class="ksx-between" style="flex-wrap:wrap;gap:8px">
          <div style="display:flex;align-items:center;gap:4px">${ic('flag', 'c-pri')}<span class="kst-t13">Objetivos propuestos del mes</span></div>
          <div class="kst-goal-nums">${goals.map(([l, v]) => `<span>${l}: <strong>${v}</strong></span>`).join('')}<span class="ksx-pill soft">${gPct}%</span></div>
        </div>
        <div class="kst-bar" role="progressbar" aria-valuenow="${gPct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progreso de objetivos del mes"><div style="width:${gPct}%"></div></div>
      </section>
      <section class="kst-card kst-goal" role="button" tabindex="0" onclick="window.openDailyTaskPopup?.()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();window.openDailyTaskPopup?.()}" title="Clic para ver y finalizar las tareas de hoy de este cliente">
        <div class="ksx-between" style="flex-wrap:wrap;gap:8px">
          <div style="display:flex;align-items:center;gap:4px">${ic('check_circle', 'c-ter')}<span class="kst-t13">Objetivos diarios</span></div>
          <div class="kst-goal-nums"><span>Hoy: <strong>${esc(dSummary)}</strong></span><span class="ksx-pill ter">${dPct}%</span></div>
        </div>
        <div class="kst-bar is-daily" role="progressbar" aria-valuenow="${dPct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progreso de objetivos diarios"><div style="width:${dPct}%"></div></div>
      </section>
    </div>`;

    // Próximo en cola
    const upcoming = posts.filter(p => PENDING.includes(p.status) || p.status === 'draft')
      .sort((x, y) => String(x.scheduledAt || '9').localeCompare(String(y.scheduledAt || '9')));
    const qrow = (p) => {
      const appr = p.status === 'pending_approval', draft = p.status === 'draft';
      const pill = appr ? '<span class="ksx-pill sec">Por aprobar</span>' : draft ? '<span class="ksx-pill neu">Borrador</span>' : '<span class="ksx-pill ter">Programado</span>';
      const btn = appr ? `<button type="button" data-a="approve" data-cid="${esc(c.id)}" data-id="${esc(p.id)}" class="kst-ibtn ok" title="Aprobar pieza" aria-label="Aprobar pieza">${ic('check')}</button>`
        : draft ? `<a href="#" data-a="tab" data-k="calendario" class="kst-ibtn" title="Programar fecha" aria-label="Programar fecha">${ic('event')}</a>`
          : `<button type="button" data-a="preview" data-id="${esc(p.id)}" class="kst-ibtn" title="Ver / editar" aria-label="Ver o editar publicación">${ic('edit')}</button>`;
      return `<div class="kst-qrow"><div style="min-width:0;flex:1"><div style="display:flex;align-items:center;gap:8px">${pill}<span class="ksx-body-sm kst-strong">${esc(dayHs(p.scheduledAt))}</span></div>
        <button type="button" data-a="preview" data-id="${esc(p.id)}" class="kst-t13 kst-ell kst-qtitle" title="${appr ? 'Ver publicación y aprobar' : 'Ver o editar publicación'}">${typeLabel(p)} · ${esc(p.title || p.caption?.slice(0, 60) || 'Publicación')}</button></div>${btn}</div>`;
    };
    const queue = `<section class="kst-card kst-box">
      <div class="ksx-between"><div class="kst-ttl">${ic('calendar_month', 'lg c-pri')}<h2>Próximo en cola</h2></div>
        <div style="display:flex;align-items:center;gap:6px"><button type="button" data-a="openFabrica" class="kst-ibtn pri" title="Crear Reel en Fábrica" aria-label="Crear Reel en Fábrica">${ic('add')}</button>
        <a href="#" data-a="tab" data-k="calendario" class="kst-more">Ver todo →</a></div></div>
      <div class="kst-qlist">${upcoming.length ? upcoming.slice(0, 3).map(qrow).join('') : '<p class="ksx-body-sm" style="margin:0">No hay publicaciones pendientes ni programadas.</p>'}</div>
    </section>`;

    // Bots y avisos
    const today = todayStr();
    const comAuto = (c.comments || []).filter(x => x.status === 'replied' || x.status === 'auto_replied' || x.status === 'queued_reply').length;
    const dmAuto = (c.dms || []).filter(d => d.direction === 'received' && d.status === 'auto_replied' && dayOf(d.timestamp || d.createdAt) === today).length;
    const lastRec = (Array.isArray(c.recommendations) ? c.recommendations : [])[0];
    const mini = (label, val, on) => `<div class="kst-mini"><div><span class="ksx-body-sm" style="display:block">${label}</span><span class="kst-t15">${val}</span></div><span class="kst-dot${on ? '' : ' off'}" aria-hidden="true"></span></div>`;
    const bots = `<section class="kst-card kst-box">
      <div class="ksx-between"><div class="kst-ttl">${ic('smart_toy', 'lg c-ter')}<h2>Bots y Avisos</h2></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" data-a="openFollowBot" class="kst-chipbtn" title="Abrir Bot de seguir / dejar de seguir (prueba)">🧪 Bot de seguir</button>
          <button type="button" data-a="focusAviso" class="kst-chipbtn">${ic('campaign')}Nuevo aviso</button>
        </div></div>
      <div class="kst-g2">${mini('Comentarios auto', `${fmtN(comAuto)} respondidos`, isConnected(c))}${mini('DMs auto', `${fmtN(dmAuto)} hoy`, isConnected(c))}</div>
      <div><div class="kst-aviso"><input id="ksdAvisoInput" type="text" maxlength="400" aria-label="Aviso destacado para el portal del cliente" placeholder="${esc(lastRec?.message || lastRec?.title || `Escribí un aviso para ${handleOf(c)}…`)}">
        <button type="button" data-a="sendAviso" class="kst-ibtn pri lg" title="Enviar aviso al portal" aria-label="Enviar aviso al portal">${ic('send')}</button></div></div>
    </section>`;

    // Material del cliente
    const ups = (c.uploads || []).filter(u => u.status !== 'trashed' && (u.targetFormat || 'feed') !== 'photo_bank');
    const vids = ups.filter(u => u.type === 'video').length;
    const weekAgo = Date.now() - 7 * 86400000;
    const upDate = (u) => u.uploadedAt || u.createdAt || '';
    const fresh = ups.filter(u => !(u.usageCount > 0) && u.status !== 'used' && new Date(upDate(u)).getTime() >= weekAgo).length;
    const lastUp = ups.map(upDate).filter(Boolean).sort().pop();
    const mbox = (n, l, hot, kind) => `<button type="button" data-a="openMaterial" data-k="${kind}" class="kst-mbox kst-mbox-btn${hot ? ' hot' : ''}" title="Ver ${l.toLowerCase()} en galería" aria-label="Ver ${fmtN(n)} ${l.toLowerCase()} en galería"><span class="kst-num md">${fmtN(n)}</span><span class="ksx-body-sm">${l}</span></button>`;
    const material = `<section class="kst-card kst-box">
      <div class="ksx-between"><div class="kst-ttl">${ic('folder_open', 'lg c-sec')}<h2>Material del cliente</h2></div><span class="ksx-body-sm">${fmtN(ups.length)} archivos</span></div>
      <div class="kst-g3">${mbox(vids, 'Videos', false, 'video')}${mbox(ups.length - vids, 'Fotos', false, 'photo')}${mbox(fresh, 'Nuevos', true, 'new')}</div>
      <div class="ksx-between"><span class="ksx-body-sm">${lastUp ? `Último envío: ${esc(dayHs(lastUp).replace(' · ', ' ').toLowerCase())}` : 'Todavía no envió material'}</span>
        <div style="display:flex;gap:6px"><button type="button" data-a="click" data-id="adminUploadMediaBtn" class="kst-ibtn" title="Subir material" aria-label="Subir material">${ic('upload_file')}</button>
        <button type="button" data-a="openFabrica" class="kst-ibtn pri" title="Abrir en Fábrica de Reels" aria-label="Abrir en Fábrica de Reels">${ic('movie_edit')}</button></div></div>
    </section>`;

    // Mensajes recientes: DMs sin responder + comentarios pendientes, lo más nuevo primero
    const ts = (x) => String(x.timestamp || x.createdAt || '');
    const inbox = [
      ...unreadDms(c).map(d => ({ kind: 'DM', user: d.username, text: d.message || d.text, at: ts(d) })),
      ...(c.comments || []).filter(x => !x.status || x.status === 'pending').map(x => ({ kind: 'Comentario', user: x.username, text: x.text, at: ts(x) }))
    ].sort((a, b) => b.at.localeCompare(a.at));
    const mrow = (m) => `<div class="kst-msg"><div style="min-width:0"><div style="display:flex;align-items:center;gap:6px"><span class="kst-t12">@${esc(String(m.user || 'usuario').replace(/^@/, ''))}</span><span class="ksx-pill ${m.kind === 'DM' ? 'soft' : 'sec'}">${m.kind}</span></div>
      <p class="ksx-body-sm kst-ell" style="margin:0">${esc(String(m.text || '').slice(0, 140))}</p></div>
      <a href="#" data-a="tab" data-k="mensajes" class="kst-ibtn${m.kind === 'DM' ? ' pri' : ''}" title="Responder" aria-label="Responder a ${esc(m.user || 'usuario')}">${ic('reply')}</a></div>`;
    const messages = `<section class="kst-card kst-box kst-hot">
      <div class="ksx-between"><div class="kst-ttl">${ic('forum', 'lg c-pri')}<h2>Mensajes recientes</h2></div><a href="#" data-a="tab" data-k="mensajes" class="kst-more">${inbox.length ? `Ver los ${inbox.length} →` : 'Abrir →'}</a></div>
      <div class="kst-mlist">${inbox.length ? inbox.slice(0, 2).map(mrow).join('') : '<p class="ksx-body-sm" style="margin:0">Sin mensajes pendientes ✨</p>'}</div>
    </section>`;

    return `<main class="ksd-main ksx-main kst-main">${stats}${objectives}
      <div class="kst-bento">
        <div class="kst-col kst-c5">${queue}${bots}</div>
        <div class="kst-col kst-c4">${material}${messages}</div>
        ${igPhone(c, { followers, snap, acc })}
      </div></main>`;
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

    // Las rutas locales del puente (/agency-uploads/...) se traducen a la copia en la nube o al puente;
    // sin esto, desde Vercel el video pedía el archivo al propio dominio y daba 404.
    const resolveUrl = (u) => (u && typeof window.karenResolveMediaUrl === 'function' ? window.karenResolveMediaUrl(u) : u);
    const rawUrls = Array.isArray(p.mediaUrls) && p.mediaUrls.length
      ? p.mediaUrls.filter(Boolean)
      : (p.mediaUrl ? [p.mediaUrl] : []);
    const urls = rawUrls.map(resolveUrl);
    const isVideo = p.type === 'reel' || p.type === 'video' || (rawUrls[0] && window.karenIsVideoUrl?.(rawUrls[0]));
    const isDirectVideo = rawUrls[0] && (/\.(mp4|mov|webm|m4v)(\?|$|#)/i.test(rawUrls[0]) || /^\/(agency-uploads|media)\//i.test(rawUrls[0]) || /\/video\/upload\//i.test(rawUrls[0]));
    const poster = resolveUrl(p.thumbnailUrl || '');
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

    const likesFallback = statsList.length === 0;
    const statsHtml = likesFallback
      ? `<p class="kst-post-empty">Todavía no hay estadísticas sincronizadas para esta publicación.</p>`
      : `<div class="kst-post-stats">${statsList.map(([icon, label, val, tone]) =>
          `<div class="kst-pstat ${tone}"><span>${ic(icon)}<small>${esc(label)}</small></span><strong>${typeof val === 'number' ? fmtN(val) : esc(val)}</strong></div>`
        ).join('')}</div>`;

    const updatedAt = p.metricsUpdatedAt || p.metrics?.collectedAt;
    const safeIgUrl = /^https?:\/\//i.test(String(p.igPostUrl || '').trim()) ? String(p.igPostUrl).trim() : '';
    const av = picOf(c) ? `<img src="${esc(picOf(c))}" alt="" referrerpolicy="no-referrer">` : initialsOf(c);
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

  // Celular con el perfil de Instagram del cliente (últimas 9 publicaciones)
  function igPhone(c, { followers, snap, acc }) {
    const pub = (c.posts || []).filter(p => p.status === 'published').sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    const postsTotal = Number(acc.mediaCount ?? acc.postsTotal ?? c.metrics?.igPostsTotal ?? snap.postsTotal ?? pub.length);
    const following = Number(acc.following ?? snap.following ?? 0);
    const av = picOf(c) ? `<img src="${esc(picOf(c))}" alt="" referrerpolicy="no-referrer">` : initialsOf(c);
    const bio = snap.biography || snap.bio || c.bio || '';
    const hl = (Array.isArray(snap.highlights) ? snap.highlights : []).filter(h => h && (h.title || h.name)).slice(0, 4);
    const HL_TONES = ['pri', 'sec', 'ter', 'pri'];
    const tones = ['a', 'b', 'c', 'd', 'e', 'f'];
    const cells = [];
    pub.slice(0, 9).forEach((p, i) => {
      const likes = postLikes(p);
      const aria = `${p.title || typeLabel(p)}${likes !== null ? ` — ${fmtN(likes)} me gusta` : ''} (ver publicación y estadísticas)`;
      cells.push(`<button type="button" class="kst-cell t-${tones[i % 6]}" data-a="openIgPost" data-cid="${esc(c.id)}" data-pid="${esc(p.id)}" aria-label="${esc(aria)}">${postThumb(p)}<span class="kst-cell-ic">${ic(p.type === 'reel' ? 'movie' : typeLabel(p) === 'Carrusel' ? 'filter_none' : p.type === 'story' ? 'auto_stories' : 'image')}</span>${p.title ? `<span class="kst-cell-t">${esc(String(p.title).slice(0, 18))}</span>` : ''}${postHoverOverlay(p)}</button>`);
    });
    while (cells.length < 9) cells.push(`<div class="kst-cell t-${tones[cells.length % 6]}"></div>`);
    return `<aside class="kst-phone-wrap" aria-label="Instagram del cliente"><div class="kst-phone"><div class="kst-screen">
      <div class="kst-status"><span>9:41</span><span class="kst-notch" aria-hidden="true"></span><span>${ic('signal_cellular_alt')}${ic('battery_full')}</span></div>
      <div class="kst-ighead"><span class="kst-t12">${esc(handleOf(c).slice(1))}</span><span>${ic('add_box')}${ic('menu')}</span></div>
      <div class="kst-igprof"><div class="ksx-av kst-igav"><div>${av}</div></div>
        <div class="kst-igcounts"><div><strong>${shortN(postsTotal)}</strong><span>Posts</span></div><div><strong>${followers ? shortN(followers) : '—'}</strong><span>Seguid.</span></div><div><strong>${following ? shortN(following) : '—'}</strong><span>Seguidos</span></div></div></div>
      <div class="kst-igbio"><strong>${esc(nameOf(c))}${c.city ? ` · ${esc(c.city)}` : ''}</strong>${bio ? `<p>${esc(String(bio).slice(0, 120))}</p>` : ''}</div>
      ${hl.length ? `<div class="kst-hls">${hl.map((h, i) => `<div><span class="kst-hl ${HL_TONES[i]}">${h.coverUrl ? `<img src="${esc(h.coverUrl)}" alt="" referrerpolicy="no-referrer">` : ic('auto_awesome')}</span><small>${esc(String(h.title || h.name).slice(0, 10))}</small></div>`).join('')}</div>` : ''}
      <div class="kst-grid">${cells.join('')}</div>
    </div></div></aside>`;
  }

  // «Publicados»: lo publicado este mes con su link
  function renderPublicados(c) {
    const pub = publishedThisMonth(c).sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    const card = (p) => `<div class="kst-pub" data-a="preview" data-id="${esc(p.id)}" role="button" tabindex="0" style="cursor:pointer" title="Clic para ver esta publicación"><div class="kst-pub-media">${postThumb(p)}</div><div style="min-width:0;display:flex;flex-direction:column;gap:2px">
      <span class="ksx-label c-pri">${typeLabel(p)} · ${esc(dayHs(p.publishedAt))}</span>
      <p class="kst-t13 kst-ell">${esc(p.title || p.caption?.slice(0, 60) || 'Publicación')}</p>
      ${p.igPostUrl ? `<a href="${esc(p.igPostUrl)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" class="kst-more">Ver en Instagram ↗</a>` : ''}</div></div>`;
    return `<main class="ksd-main ksx-main kst-main"><section class="kst-card kst-box">
      <div class="ksx-between" style="flex-wrap:wrap"><h2 class="ksx-h2">Publicados este mes (${pub.length})</h2><a href="#" data-a="tab" data-k="estadisticas" class="kst-more">Ver estadísticas →</a></div>
      ${pub.length ? `<div class="kst-pubs">${pub.map(card).join('')}</div>` : '<p class="ksx-body-sm" style="margin:0">Todavía no hay publicaciones este mes.</p>'}
    </section></main>`;
  }

  const KS_TYPES_META = [
    ['A', 'Problemas cotidianos', 'pri'], ['B', 'Educación', 'ter'], ['C', 'Mitos y realidades', 'sec'],
    ['D', 'Preguntas y debates', 'pri'], ['E', 'Entretenimiento', 'sec'], ['F', 'Demostraciones', 'ter'], ['G', 'Historias reales', 'pri']
  ];

  const KS_DOSSIER_GROUPS = [
    { key: 'base', label: 'Base y Dolores', blocks: [
      { id: 'ksdDosFacts', key: 'verifiedFacts', title: 'Datos comprobados', icon: 'check_circle', tone: 'ter', tip: 'Editar datos', empty: 'Sin datos comprobados todavía. Tocá editar para agregar (1 por línea).', rows: 4 },
      { id: 'ksdDosPain', key: 'painPoints', title: 'Dolores del público', icon: 'sentiment_dissatisfied', tone: 'pri', tip: 'Editar dolores', empty: 'Sin dolores cargados todavía. Tocá editar para agregar (1 por línea).', rows: 3 }
    ]},
    { key: 'dudas', label: 'Dudas y Errores', blocks: [
      { id: 'ksdDosFreq', key: 'frequentQuestions', title: 'Preguntas frecuentes', icon: 'help', tone: 'sec', tip: 'Editar preguntas', empty: 'Sin preguntas frecuentes cargadas todavía.', rows: 3 },
      { id: 'ksdDosMistakes', key: 'commonMistakes', title: 'Errores comunes', icon: 'warning', tone: 'sec', tip: 'Editar errores', empty: 'Sin errores comunes cargados todavía.', rows: 3 }
    ]},
    { key: 'mitos', label: 'Mitos y Debates', blocks: [
      { id: 'ksdDosMyths', key: 'industryMyths', title: 'Mitos y realidades', icon: 'local_fire_department', tone: 'pri', tip: 'Editar mitos', empty: 'Sin mitos cargados todavía.', rows: 3 },
      { id: 'ksdDosDebate', key: 'debateTopics', title: 'Temas de debate', icon: 'forum', tone: 'ter', tip: 'Editar debates', empty: 'Sin temas de debate cargados todavía.', rows: 3 }
    ]},
    { key: 'limites', label: 'Hipótesis y Límites', blocks: [
      { id: 'ksdDosHyp', key: 'creativeHypotheses', title: 'Hipótesis creativas', icon: 'psychology', tone: 'ter', tip: 'Editar hipótesis', empty: 'Sin hipótesis creativas cargadas todavía.', rows: 4 },
      { id: 'ksdDosNever', key: 'neverSay', title: 'Nunca decir en esta marca', icon: 'block', tone: 'err', tip: 'Editar prohibidos', empty: 'Sin frases prohibidas cargadas todavía.', rows: 3, danger: true }
    ]}
  ];

  function dossierBlockItems(d, key) {
    const raw = key === 'neverSay' ? d.voiceAndLimits?.neverSay : d[key];
    if (Array.isArray(raw)) return raw.map(x => String(x || '').trim()).filter(Boolean);
    return String(raw || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  }

  function renderDossierListHtml(items, tone, empty, danger) {
    if (!items.length) return `<p class="ksdos-empty">${esc(empty)}</p>`;
    return `<ul class="ksdos-list${danger ? ' is-danger' : ''}">${items.map(item =>
      `<li><span class="ksdos-bdot ${tone}" aria-hidden="true"></span><span>${esc(item)}</span></li>`
    ).join('')}</ul>`;
  }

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
    const activeGroup = KS_DOSSIER_GROUPS.some(g => g.key === S.dossierGroup) ? S.dossierGroup : 'base';
    const showAll = Boolean(S.dossierShowAll);
    const editing = S.dossierEditing || {};
    const providerLabel = String(d.researchProvider || '').trim() || 'Gemini 2.5';

    return `<main class="ksd-main ksdos-main">
      <!-- 1. DOSSIER DE INVESTIGACIÓN DEL NICHO -->
      <section class="ksdos-card">
        <div class="ksdos-head">
          <div class="ksdos-head-left">
            ${ic('menu_book', 'ksdos-head-ic c-pri')}
            <h2 class="ksdos-h2">Dossier de Investigación del Nicho</h2>
            ${researched
              ? `<span class="ksdos-pill ter">${ic('auto_awesome', 'ksdos-pill-ic')}${esc(providerLabel)}</span>`
              : `<span class="ksdos-pill err">${ic('warning', 'ksdos-pill-ic')}Falta investigar</span>`}
            <span class="ksdos-pill ${clientDone ? 'ter' : 'sec'}">${clientDone ? 'Datos reales cargados' : 'Ficha pendiente'}</span>
          </div>
          <div class="ksdos-head-actions">
            <button type="button" data-a="researchDossier" data-id="${esc(c.id)}" class="ksdos-btn-sec">${ic('search', 'c-sec')}<span>Investigar con IA</span></button>
            <button type="button" data-a="saveDossierAdmin" data-id="${esc(c.id)}" class="ksdos-btn-pri">${ic('save')}<span>Guardar Dossier</span></button>
          </div>
        </div>

        <div class="ksdos-toolbar">
          <div role="tablist" aria-label="Bloques del dossier" class="ksdos-seg">
            ${KS_DOSSIER_GROUPS.map(grp => {
              const on = !showAll && grp.key === activeGroup;
              return `<button type="button" role="tab" aria-selected="${on}" data-a="dossierGroup" data-group="${grp.key}" class="ksdos-tab${on ? ' on' : ''}">${esc(grp.label)}</button>`;
            }).join('')}
          </div>
          <button type="button" data-a="dossierToggleAll" class="ksdos-more">${showAll ? 'Ver resumido →' : 'Ver los 8 bloques →'}</button>
        </div>

        ${KS_DOSSIER_GROUPS.map(grp => {
          const visible = showAll || grp.key === activeGroup;
          return `<div id="dossier-${grp.key}" class="ksdos-group"${visible ? '' : ' hidden'}>
            ${grp.blocks.map(b => {
              const items = dossierBlockItems(d, b.key);
              const isEdit = Boolean(editing[b.id]);
              return `<article class="ksdos-blk${b.danger ? ' is-danger' : ''}" data-block-id="${b.id}">
                <div class="ksdos-blk-head">
                  <div class="ksdos-blk-title">
                    ${ic(b.icon, `c-${b.tone}`)}
                    <h3>${esc(b.title)}</h3>
                  </div>
                  <button type="button" data-a="dossierEditBlock" data-target="${b.id}" data-tone="${b.tone}" data-empty="${esc(b.empty)}" data-danger="${b.danger ? '1' : ''}" data-tip="${isEdit ? 'Listo' : esc(b.tip)}" title="${isEdit ? 'Listo' : esc(b.tip)}" aria-label="${isEdit ? 'Terminar edición de ' + esc(b.title) : esc(b.tip)}" class="ksdos-edit-btn${isEdit ? ' is-active' : ''}">${ic(isEdit ? 'check' : 'edit')}</button>
                </div>
                <div class="ksdos-blk-view" id="${b.id}View"${isEdit ? ' hidden' : ''}>${renderDossierListHtml(items, b.tone, b.empty, b.danger)}</div>
                <textarea id="${b.id}" class="ksdos-ta" rows="${b.rows}" placeholder="${esc(b.empty)}"${isEdit ? '' : ' hidden'}>${esc(items.join('\n'))}</textarea>
              </article>`;
            }).join('')}
          </div>`;
        }).join('')}
      </section>

      <!-- 2. BENTO INFERIOR EQUILIBRADO: BALANCE DE 7 FORMATOS + SERIES CON CONTINUIDAD -->
      <div class="ksdos-bento">
        <section class="ksdos-card ksdos-bento-card">
          <div class="ksdos-bento-head">
            <div class="ksdos-bento-title">
              ${ic('bar_chart', 'c-sec')}
              <h2 class="ksdos-h2-sm">Balance de los 7 formatos</h2>
            </div>
            <span class="ksdos-pill neu">Últimos 30 días</span>
          </div>
          <div class="ksdos-mix">
            ${KS_TYPES_META.map(([code, label, tone]) => {
              const done = counts[code] || 0, tgt = Number(targets[code] ?? 3);
              const pct = tgt ? Math.min(100, Math.round((done / tgt) * 100)) : 100;
              return `<div class="ksdos-mix-row">
                <span class="ksdos-mix-lbl">${code} · ${esc(label)}</span>
                <div class="ksdos-track"><div class="ksdos-fill ${tone}" style="width:${pct}%"></div></div>
                <span class="ksdos-mix-num">${done} / ${tgt}</span>
              </div>`;
            }).join('')}
          </div>
        </section>

        <section class="ksdos-card ksdos-bento-card">
          <div class="ksdos-bento-head">
            <div class="ksdos-bento-title">
              ${ic('movie', 'c-pri')}
              <h2 class="ksdos-h2-sm">Series con continuidad</h2>
            </div>
            <span class="ksdos-pill soft">${series.length} ${series.length === 1 ? 'activa' : 'activas'}</span>
          </div>
          <div class="ksdos-series-list">
            ${series.length ? series.map((s, idx) => `<div class="ksdos-series">
              <div class="ksdos-series-copy">
                <h3>${esc(s.title)}</h3>
                <p>${esc(s.premise || s.nextEpisodeIdea || '')}</p>
              </div>
              <button type="button" data-a="delSeries" data-id="${esc(c.id)}" data-idx="${idx}" data-tip="Quitar serie" title="Quitar serie" aria-label="Quitar serie ${esc(s.title)}" class="ksdos-del-btn">${ic('close')}</button>
            </div>`).join('') : `<p class="ksdos-empty ksdos-series-empty">Todavía no hay series activas. Creá una abajo o usá «Investigar con IA».</p>`}
          </div>
          <div class="ksdos-series-add">
            <input id="ksdNewSeriesTitle" type="text" aria-label="Nombre de la nueva serie" placeholder="Nombre de la serie..." class="ksdos-in ksdos-in-title">
            <input id="ksdNewSeriesPremise" type="text" aria-label="Premisa del próximo episodio" placeholder="Premisa o próximo episodio..." class="ksdos-in ksdos-in-premise">
            <button type="button" data-a="addSeries" data-id="${esc(c.id)}" class="ksdos-btn-pri ksdos-btn-add">${ic('add')}<span>Agregar</span></button>
          </div>
        </section>
      </div>
    </main>`;
  }

  // Contenido: material + celular
  function uploadStatusInfo(c, u) {
    if (u.status === 'trashed') return { state: 'trashed', post: null };
    const posts = c.posts || [];
    const realGroup = u.groupId && !SPECIAL_FOLDERS.has(u.groupId) ? u.groupId : '';
    const matching = posts.filter(p =>
      p.sourceUploadId === u.id ||
      (Array.isArray(p.sourceUploadIds) && p.sourceUploadIds.includes(u.id)) ||
      (u.url && (p.mediaUrl === u.url || (Array.isArray(p.mediaUrls) && p.mediaUrls.includes(u.url)))) ||
      (realGroup && p.groupId === realGroup)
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
      if (u.groupId && !SPECIAL_FOLDERS.has(u.groupId) && info.state !== 'trashed') {
        const prev = groupState.get(u.groupId);
        if (!prev || (info.state === 'published') || (info.state === 'scheduled' && prev.state === 'available')) {
          groupState.set(u.groupId, info);
        }
      }
    });
    const stateOf = (u) => u.status === 'trashed' ? infoMap.get(u.id) : (u.groupId && !SPECIAL_FOLDERS.has(u.groupId) ? (groupState.get(u.groupId) || infoMap.get(u.id)) : infoMap.get(u.id));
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
  const ADMIN_PROXY_HOST_RE = /(^|\.)(googleusercontent\.com|drive\.google\.com|cloudinary\.com|cdninstagram\.com|fbcdn\.net|unsplash\.com|pixabay\.com)$/i;
  const adminProxyBlobCache = new Map();
  function uploadTimeMs(u) {
    if (!u || typeof u !== 'object') return 0;
    const raw = u.uploadedAt || u.createdAt || u.updatedAt || u.addedAt || u.importedAt || '';
    if (!raw) return 0;
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : 0;
  }
  function normalizeAdminMediaUrl(url) {
    const s = String(url || '').trim();
    if (!s) return '';
    const driveFile = s.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i) || s.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]+)/i);
    if (driveFile) return `https://lh3.googleusercontent.com/d/${driveFile[1]}=w1200`;
    if (/^http:\/\/res\.cloudinary\.com\//i.test(s)) return s.replace(/^http:/i, 'https:');
    // Archivos locales (/agency-uploads, /media/...): el puente pide token y un <img> no manda el header,
    // así que se resuelven igual que en el portal (token en la URL y dirección del puente si hace falta).
    if (/^\/(agency-uploads|media)\//i.test(s) && typeof window.karenResolveMediaUrl === 'function') {
      return window.karenResolveMediaUrl(s);
    }
    return s;
  }
  function pickLatestFolderCover(items) {
    const arr = Array.isArray(items) ? items.filter(u => u && u.status !== 'trashed') : [];
    if (!arr.length) return null;
    const withMedia = arr.filter(u => u.thumbnailUrl || u.url);
    const pool = withMedia.length ? withMedia : arr;
    let best = pool[0];
    let bestMs = uploadTimeMs(best);
    for (let i = 1; i < pool.length; i++) {
      const ms = uploadTimeMs(pool[i]);
      if (ms > bestMs) { best = pool[i]; bestMs = ms; }
    }
    return best;
  }
  function adminAuthToken() {
    const onBridge = /^(localhost|127\.0\.0\.1)$/.test(location.hostname || '');
    try {
      if (onBridge) {
        return localStorage.getItem('karen_admin_bridge_token') || localStorage.getItem('karen_admin_token') || '';
      }
      return localStorage.getItem('karen_admin_token') || localStorage.getItem('karen_admin_bridge_token') || '';
    } catch { return ''; }
  }
  function swapImgToVideo(el, videoUrl, icon, label) {
    if (!el || !el.parentNode) return;
    const vid = document.createElement('video');
    vid.setAttribute('style', `${el.getAttribute('style') || ''};background:var(--ks-navy)`);
    vid.preload = 'metadata';
    vid.muted = true;
    vid.playsInline = true;
    vid.src = videoUrl.includes('#') ? videoUrl : `${videoUrl}#t=0.5`;
    vid.onerror = () => { if (window.karenShowVideoPlaceholder) window.karenShowVideoPlaceholder(vid, icon, label); else vid.remove(); };
    el.replaceWith(vid);
  }
  window.karenAdminImgError = function (el, altUrl = '', videoUrl = '', icon = '🖼️', label = 'Imagen no disponible') {
    if (!el || !el.parentNode) return;
    const step = Number(el.dataset.ksErrStep || 0);
    const orig = String(el.dataset.ksOrigSrc || el.getAttribute('src') || '').trim();
    if (!el.dataset.ksOrigSrc) el.dataset.ksOrigSrc = orig;
    const alt = normalizeAdminMediaUrl(altUrl);
    if (step === 0 && alt && alt !== orig) {
      el.dataset.ksErrStep = '1';
      el.src = alt;
      return;
    }
    if (step <= 1) {
      el.dataset.ksErrStep = '2';
      const candidates = [...new Set([orig, alt].filter(u => {
        try { const p = new URL(u); return p.protocol === 'https:' && ADMIN_PROXY_HOST_RE.test(p.hostname); } catch { return false; }
      }))];
      const token = adminAuthToken();
      if (candidates.length && token) {
        (async () => {
          for (const target of candidates) {
            if (adminProxyBlobCache.has(target)) {
              const cached = adminProxyBlobCache.get(target);
              if (cached && el.parentNode) { el.src = cached; return; }
              continue;
            }
            try {
              const resp = await fetch(`/api/agency/admin/media-proxy?url=${encodeURIComponent(target)}`, {
                headers: { Authorization: `Bearer ${token}` }
              });
              if (!resp.ok) { adminProxyBlobCache.set(target, ''); continue; }
              const blob = await resp.blob();
              if (!blob || !/^image\//i.test(blob.type || '')) { adminProxyBlobCache.set(target, ''); continue; }
              const objUrl = URL.createObjectURL(blob);
              adminProxyBlobCache.set(target, objUrl);
              if (el.parentNode) { el.src = objUrl; return; }
              return;
            } catch {}
          }
          if (videoUrl && el.parentNode) { swapImgToVideo(el, videoUrl, icon, label); return; }
          if (window.karenShowVideoPlaceholder && el.parentNode) window.karenShowVideoPlaceholder(el, icon, label);
          else if (el.parentNode) el.remove();
        })();
        return;
      }
    }
    if (videoUrl) { swapImgToVideo(el, videoUrl, icon, label); return; }
    if (window.karenShowVideoPlaceholder) window.karenShowVideoPlaceholder(el, icon, label);
    else el.remove();
  };
  const FEED_LOOSE_PAGE_SIZE = 14;
  function buildLightThumbUrl(url, isVideo = false) {
    if (window.karenLightThumbUrl) return window.karenLightThumbUrl(url, isVideo);
    const s = String(url || '').trim();
    if (!s || /^data:/i.test(s) || /^blob:/i.test(s)) return s;
    if (s.includes('res.cloudinary.com') && !isVideo && s.includes('/image/upload/') && !/\/image\/upload\/[^/]*(c_limit,w_360|w_360,)/i.test(s)) {
      return s.replace('/image/upload/', '/image/upload/c_limit,w_360,h_360,q_auto:eco,f_auto/');
    }
    if (/^https:\/\/lh[3-6]\.googleusercontent\.com\//i.test(s) && !s.includes('?')) {
      if (/=dv$/i.test(s)) return s.replace(/=dv$/i, '=w360');
      if (/=(s|w|h)\d+[^/]*$/i.test(s) || /=d$/i.test(s)) return s.replace(/=[^=/]+$/i, '=w360');
      if (!/=[^/]+$/.test(s)) return `${s}=w360`;
    }
    return s;
  }
  function uploadCoverMedia(u, style, icon = '🖼️', label = 'Imagen no disponible', eager = false) {
    if (!u) return '';
    const isVideo = u.type === 'video';
    const rawUrl = normalizeAdminMediaUrl(u.url);
    const rawThumb = normalizeAdminMediaUrl(u.thumbnailUrl);
    const videoThumb = isVideo && window.karenVideoThumbUrl ? normalizeAdminMediaUrl(window.karenVideoThumbUrl(rawUrl, rawThumb)) : '';
    const baseCandidate = isVideo ? (videoThumb || rawThumb) : (rawThumb || rawUrl);
    const lightPrimary = baseCandidate ? buildLightThumbUrl(baseCandidate, isVideo) : '';
    const primary = lightPrimary || baseCandidate;
    // Respaldo automático: si la miniatura optimizada falla, probar la original sin perder la imagen
    const alt = isVideo
      ? ((lightPrimary && baseCandidate && lightPrimary !== baseCandidate) ? baseCandidate : '')
      : ((lightPrimary && rawThumb && lightPrimary !== rawThumb) ? rawThumb : ((lightPrimary && rawUrl && lightPrimary !== rawUrl) ? rawUrl : ((rawThumb && rawUrl && rawThumb !== rawUrl) ? rawUrl : '')));
    const vFallback = isVideo ? rawUrl : '';
    if (primary) {
      return `<img src="${esc(primary)}" alt="" loading="${eager ? 'eager' : 'lazy'}" decoding="async"${eager ? '' : ' fetchpriority="low"'} referrerpolicy="no-referrer" style="${style}" onerror="window.karenAdminImgError(this, '${esc(alt)}', '${esc(vFallback)}', '${esc(icon)}', '${esc(label)}')">`;
    }
    if (vFallback) {
      return `<video src="${esc(vFallback)}#t=0.5" preload="metadata" muted playsinline style="${style};background:var(--ks-navy)" onerror="window.karenShowVideoPlaceholder && window.karenShowVideoPlaceholder(this, '${esc(icon)}', '${esc(label)}')"></video>`;
    }
    return '';
  }
  function matCell(u, i, sel, inFolder = false, info = null) {
    const order = [...sel].indexOf(u.id);
    const on = order >= 0;
    const isTrashed = u.status === 'trashed';
    const bg = i % 2 ? '#1e2a52' : '#2a1d3f';
    const media = uploadCoverMedia(u, 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:12px', u.type === 'video' ? '🎬' : '🖼️', u.type === 'video' ? 'Video no disponible' : 'Imagen no disponible', false);
    const rmBtn = inFolder && !isTrashed ? `<button type="button" data-a="carRemove" data-gid="${esc(u.groupId)}" data-id="${esc(u.id)}" title="Quitar del carrusel" style="position:absolute;top:6px;right:6px;width:24px;height:24px;border-radius:50%;border:0;background:rgba(var(--ks-ground-rgb),0.82);color:var(--ks-rose-text);font-size:13px;font-weight:700;cursor:pointer;z-index:3">×</button>` : '';
    const editBtn = !isTrashed && u.type !== 'video' ? `<button type="button" data-a="editPhoto" data-id="${esc(u.id)}" title="Editar foto" style="position:absolute;right:7px;bottom:7px;z-index:4;border:1px solid rgba(var(--ks-ink-rgb),.24);border-radius:7px;padding:4px 6px;background:rgba(var(--ks-ground-rgb),.84);color:var(--ks-text);cursor:pointer">✏️</button>` : '';
    const restoreBtn = isTrashed ? `<button type="button" data-a="restorePhoto" data-id="${esc(u.id)}" title="Restaurar desde papelera" style="position:absolute;top:7px;left:38px;z-index:4;border:1px solid rgba(110,231,183,.45);border-radius:7px;padding:4px 6px;background:rgba(6,78,59,.9);color:var(--ks-green-text);cursor:pointer">↩</button>` : '';
    const deleteBtn = `<button type="button" data-a="${isTrashed ? 'deletePhoto' : 'trashPhoto'}" data-id="${esc(u.id)}" title="${isTrashed ? 'Eliminar definitivamente' : 'Mover a papelera'}" style="position:absolute;top:7px;left:7px;z-index:4;border:1px solid rgba(251,113,133,.42);border-radius:7px;padding:4px 6px;background:${isTrashed ? 'rgba(127,29,29,.9)' : 'rgba(3,6,14,.84)'};color:var(--ks-rose-text);cursor:pointer">🗑️</button>`;
    // Respaldo en Google Drive: abre el archivo con el link directo de Google
    const driveId = !isTrashed ? (u.driveBackup?.fileId || u.driveFileId || '') : '';
    const driveBtn = driveId ? `<a href="https://drive.google.com/file/d/${esc(encodeURIComponent(driveId))}/view" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Ver en Google Drive (respaldo)" style="position:absolute;top:7px;right:${rmBtn ? 36 : 7}px;z-index:4;border:1px solid rgba(var(--ks-ink-rgb),.24);border-radius:7px;padding:3px 6px;background:rgba(var(--ks-ground-rgb),.84);color:var(--ks-text);font-size:11px;font-weight:700;text-decoration:none">Drive ↗</a>` : '';
    let statusBadge = '';
    if (!isTrashed && info?.state === 'published') {
      const dt = info.post?.publishedAt ? whenLabel(info.post.publishedAt) : (u.usedAt ? whenLabel(u.usedAt) : 'Publicado');
      const link = info.post?.igPostUrl ? `<a href="${esc(info.post.igPostUrl)}" target="_blank" rel="noopener" style="color:#040712;text-decoration:underline;margin-left:4px" onclick="event.stopPropagation()">Ver ↗</a>` : '';
      statusBadge = `<span style="position:absolute;bottom:7px;left:7px;max-width:calc(100% - 46px);padding:2px 6px;border-radius:6px;background:rgba(16,185,129,0.92);color:#040712;font-size:10px;font-weight:800;z-index:3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">✓ ${esc(dt)}${link}</span>`;
    } else if (!isTrashed && info?.state === 'scheduled') {
      const isAppr = info.post?.status === 'pending_approval' && !info.post?.scheduledAt;
      const dt = isAppr ? 'Para aprobar' : (info.post?.scheduledAt ? whenLabel(info.post.scheduledAt) : 'Programado');
      statusBadge = `<span style="position:absolute;bottom:7px;left:7px;max-width:calc(100% - 46px);padding:2px 6px;border-radius:6px;background:${isAppr ? 'rgba(225,29,137,0.92);color:#fff' : 'rgba(245,185,66,0.92);color:#040712'};font-size:10px;font-weight:800;z-index:3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${isAppr ? '📝' : '⏰'} ${esc(dt)}</span>`;
    }
    const photoState = u.photoEnhancement;
    const photoBadge = !statusBadge && photoState ? `<span title="Foto procesada" style="position:absolute;left:7px;bottom:7px;z-index:3;padding:3px 5px;border-radius:6px;background:rgba(var(--ks-ground-rgb),.84);font-size:11px">${photoState.enhanced ? '✨' : ''}${photoState.filter && photoState.filter !== 'none' ? '🎨' : ''}</span>` : '';
    const action = !isTrashed && S.selectMode ? 'pick' : 'viewMedia';
    return `<div data-a="${action}" data-id="${esc(u.id)}" draggable="${!isTrashed}" data-drag-id="${esc(u.id)}" title="${esc(isTrashed ? 'En papelera' : (S.selectMode ? 'Seleccionar material' : 'Abrir y reproducir'))}" style="aspect-ratio:1/1;border-radius:14px;background:${bg};border:2px solid ${on ? '#f5b942' : 'transparent'};box-sizing:border-box;position:relative;cursor:pointer">
      ${media}${on ? `<span style="position:absolute;top:8px;left:8px;width:24px;height:24px;border-radius:7px;background:#f5b942;color:#040712;font-size:13px;font-weight:800;display:flex;align-items:center;justify-content:center;z-index:2">${order + 1}</span>` : ''}
      ${rmBtn}${driveBtn}
      ${statusBadge}${photoBadge}${editBtn}${restoreBtn}${deleteBtn}
      ${u.type === 'video' ? `<span style="position:absolute;bottom:8px;right:8px;padding:2px 8px;border-radius:6px;background:rgba(0,0,0,0.7);font-size:12px;z-index:2">${durLabel(u)}</span>` : ''}</div>`;
  }
  function carouselFolderCard(gid, items, info, idx) {
    const cover = pickLatestFolderCover(items) || items[0];
    const name = cover.groupName || `Carrusel ${items.length} fotos`;
    const bg = idx % 2 ? '#1e2a52' : '#2a1d3f';
    const media = uploadCoverMedia(cover, 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover', '🧩', 'Sin vista previa', false);
    const isApprFolder = info?.state === 'scheduled' && info.post?.status === 'pending_approval' && !info.post?.scheduledAt;
    const statusBadge = info?.state === 'scheduled'
      ? `<span style="position:absolute;bottom:8px;left:8px;padding:2px 8px;border-radius:6px;background:${isApprFolder ? 'rgba(225,29,137,0.92);color:#fff' : 'rgba(245,185,66,0.92);color:#040712'};font-size:10.5px;font-weight:800;z-index:2">${isApprFolder ? '📝 Para aprobar' : `⏰ ${info.post?.scheduledAt ? whenLabel(info.post.scheduledAt) : 'Programado'}`}</span>`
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
        <button type="button" data-a="carDelete" data-gid="${esc(gid)}" title="Eliminar carrusel" style="width:26px;height:26px;border-radius:7px;border:1px solid rgba(251,113,133,.42);background:transparent;color:var(--ks-rose-text);font-size:12px;cursor:pointer;flex:0 0 auto">🗑️</button>
        <button type="button" data-a="carPublish" data-gid="${esc(gid)}" title="${info?.state === 'available' ? 'Publicar o programar' : 'Volver a usar'}" style="width:26px;height:26px;border-radius:7px;border:0;background:rgba(245,185,66,0.2);color:var(--ks-gold-text);font-size:12px;cursor:pointer;flex:0 0 auto">🚀</button>
      </div>
    </div>`;
  }
  function phoneCell(html, i, nuevo, c, p) {
    if (p && c) {
      const likes = postLikes(p);
      const aria = `${p.title || typeLabel(p)}${likes !== null ? ` — ${fmtN(likes)} me gusta` : ''} (ver publicación y estadísticas)`;
      return `<button type="button" class="kst-cell" data-a="openIgPost" data-cid="${esc(c.id)}" data-pid="${esc(p.id)}" aria-label="${esc(aria)}" style="aspect-ratio:4/5;background:${i % 2 ? '#1e2a52' : '#2a1d3f'}">${html || ''}${postHoverOverlay(p)}</button>`;
    }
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
    filt.slice().sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))).slice(0, 6 - cells.length).forEach(p => cells.push(phoneCell(postThumb(p), cells.length, false, c, p)));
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
  const SPECIAL_FOLDERS = new Set(['folder_avatar', 'folder_mi_clon', 'folder_feed', 'folder_story', 'folder_reel']);
  const isAvatarUpload = (u) => Boolean(u && u.status !== 'trashed' && (u.category === 'avatar' || u.groupId === 'folder_avatar' || u.isAvatarHook));
  // Sector «MI clon»: separado de «Avatar», usa la misma foto del Avatar y genera frases rioplatenses sin repetir.
  const isCloneUpload = (u) => Boolean(u && !u.cloneLegacy && u.status !== 'trashed' && (u.category === 'mi_clon' || u.groupId === 'folder_mi_clon' || u.isCloneVideo));
  const isReelUpload = (u) => Boolean(u && u.status !== 'trashed' && !isAvatarUpload(u) && !isCloneUpload(u) && (u.targetFormat === 'reel' || (!u.targetFormat && u.groupId === 'folder_reel')));
  const isStoryUpload = (u) => Boolean(u && u.status !== 'trashed' && !isAvatarUpload(u) && !isCloneUpload(u) && (u.targetFormat === 'story' || (!u.targetFormat && u.groupId === 'folder_story')));
  const isFeedUpload = (u) => Boolean(u && u.status !== 'trashed' && !isAvatarUpload(u) && !isCloneUpload(u) && !isReelUpload(u) && !isStoryUpload(u) && (u.targetFormat === 'feed' || !u.targetFormat));
  const CLONE_JOIN_MODES = { dinamico: 'Dinámico (micro-zoom + crossfade)', directo: 'Directo (corte limpio + crossfade)' };
  const CLONE_PHRASE_GROUPS = [
    { key: 'saludos', label: 'Saludos', phrases: ['Hola', 'Buenas', 'Buen día', 'Buenas tardes', 'Buenas noches', '¿Cómo estás?', '¿Todo bien?', '¿Qué tal?', 'Bienvenido', 'Bienvenida', 'Gracias', 'Muchas gracias', 'De nada', 'Un abrazo', 'Chau', 'Nos vemos', 'Hasta luego'] },
    { key: 'personas', label: 'Personas', phrases: ['yo', 'vos', 'nosotros', 'ustedes', 'él', 'ella', 'ellos', 'la gente', 'todos', 'nadie', 'alguien', 'mi', 'mis', 'tu', 'tus', 'me', 'te', 'nos', 'le', 'les', 'lo', 'los', 'las', 'conmigo', 'con vos'] },
    { key: 'preguntas', label: 'Preguntas', phrases: ['Te hago una pregunta', '¿Sabés qué?', '¿Por qué?', '¿Cómo?', '¿Cuándo?', '¿Dónde?', '¿Cuánto?', '¿Quién?', '¿Viste?', '¿Me explico?', '¿Se entiende?', '¿Te pasó?'] },
    { key: 'conectores', label: 'Conectores', phrases: ['y', 'o', 'pero', 'porque', 'entonces', 'así que', 'o sea', 'además', 'también', 'tampoco', 'igual', 'encima', 'por eso', 'en cambio', 'si', 'cuando', 'mientras', 'después', 'antes', 'ahora', 'hoy', 'mañana', 'ayer', 'siempre', 'nunca', 'a veces'] },
    { key: 'verbos', label: 'Verbos', phrases: ['es', 'son', 'está', 'están', 'hay', 'tengo', 'tenés', 'tiene', 'tenemos', 'quiero', 'querés', 'puedo', 'podés', 'hago', 'hacés', 'hacer', 'sé', 'sabés', 'saber', 'digo', 'decir', 'voy', 'vas', 'va', 'vamos', 'mirá', 'fijate', 'escuchá', 'pensá', 'probá', 'contame', 'escribime', 'seguime', 'necesito', 'necesitás', 'conviene', 'sirve', 'funciona', 'cuesta', 'ganar', 'perder', 'empezar', 'arrancar'] },
    { key: 'palabras', label: 'Palabras clave', phrases: ['no', 'sí', 'muy', 'más', 'menos', 'mucho', 'poco', 'todo', 'nada', 'algo', 'bien', 'mal', 'mejor', 'peor', 'bueno', 'fácil', 'difícil', 'rápido', 'nuevo', 'gratis', 'plata', 'tiempo', 'trabajo', 'negocio', 'cliente', 'clientes', 'problema', 'solución', 'resultado', 'idea', 'consejo', 'error', 'forma', 'cosa', 'cosas', 'día', 'mes', 'año', 'vez', 'el', 'la', 'un', 'una', 'de', 'del', 'en', 'con', 'para', 'por', 'sin', 'a', 'al', 'que', 'lo que', 'como', 'esto', 'eso'] },
    { key: 'numeros', label: 'Números', phrases: ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'diez', 'cien', 'mil', 'primero', 'segundo', 'último'] },
    { key: 'reacciones', label: 'Reacciones', phrases: ['Claro', 'Exacto', 'Obvio', 'Dale', 'Posta', 'Ojo', 'Listo', 'Tranqui', 'Increíble', '¡Qué bueno!'] },
    { key: 'cierres', label: 'Cierres', phrases: ['Seguime para más', 'Escribime', 'Contame en los comentarios', 'Guardalo', 'Compartilo', 'Nos vemos en el próximo'] },
  ];
  const CLONE_DEFAULT_PHRASES = CLONE_PHRASE_GROUPS.flatMap(g => g.phrases);
  /** Igual que cloneActivePhrases del puente: banco (menos las quitadas) + propias del cliente. */
  function cloneActivePhrases(cfg = {}) {
    const removed = new Set((cfg.removedPhrases || []).map(clonePhraseKey).filter(Boolean));
    const seen = new Set();
    return [...(cfg.customPhrases || []), ...CLONE_DEFAULT_PHRASES].filter(p => {
      const k = clonePhraseKey(p);
      // Igual que el servidor: una frase vieja larga (más de 6 palabras o 60 letras) no es palabra de MI clon.
      if (!k || removed.has(k) || seen.has(k) || String(p).trim().length > 60 || k.split(' ').length > 6) return false;
      seen.add(k);
      return true;
    });
  }
  /** Agrega o quita una frase de MI clon. Las del banco que se quitan quedan anotadas para que no vuelvan. */
  async function saveClonePhrase(c, text, mode) {
    const val = String(text || '').replace(/×/g, '').trim();
    if (!c || !val) return false;
    const cfg = c.cloneConfig || {};
    const key = clonePhraseKey(val);
    let customPhrases = [...(cfg.customPhrases || [])];
    let removedPhrases = [...(cfg.removedPhrases || [])];
    if (mode === 'add') {
      if (cloneActivePhrases(cfg).some(p => clonePhraseKey(p) === key)) { toast('Esa palabra ya está en el listado.'); return false; }
      customPhrases = [val, ...customPhrases].slice(0, 200);
      removedPhrases = removedPhrases.filter(p => clonePhraseKey(p) !== key);
    } else {
      customPhrases = customPhrases.filter(p => clonePhraseKey(p) !== key);
      if (CLONE_DEFAULT_PHRASES.some(p => clonePhraseKey(p) === key)) removedPhrases = [...removedPhrases, val].slice(-300);
    }
    try {
      const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone-config`, { method: 'PUT', body: JSON.stringify({ customPhrases, removedPhrases }) });
      if (!res?.success) throw new Error(res?.error || 'No se pudo guardar la palabra');
      c.cloneConfig = res.cloneConfig;
      toast(mode === 'add' ? '✅ Palabra agregada a MI clon' : 'Palabra quitada');
      return true;
    } catch (err) { toast(err.message); return false; }
  }
  /** Popup con todas las frases de MI clon por categoría (arranques, transiciones, énfasis…). */
  function openClonePhrasesDialog(c) {
    const d = document.createElement('dialog');
    d.className = 'premium-dialog';
    d.style.cssText = 'max-width:680px;width:94vw;max-height:84vh;padding:18px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(139,92,246,.45);border-radius:16px;';
    const paint = () => {
      const fresh = clientById(c.id) || c;
      const cfg = fresh.cloneConfig || {};
      const active = cloneActivePhrases(cfg);
      const usedKeys = new Set((cfg.usedPhrases || []).map(clonePhraseKey).filter(Boolean));
      const groupOf = new Map();
      CLONE_PHRASE_GROUPS.forEach(gr => gr.phrases.forEach(p => groupOf.set(clonePhraseKey(p), gr.key)));
      const buckets = [...CLONE_PHRASE_GROUPS.map(gr => ({ label: gr.label, items: active.filter(p => groupOf.get(clonePhraseKey(p)) === gr.key) })),
        { label: '★ Propias', items: active.filter(p => !groupOf.has(clonePhraseKey(p))) }].filter(b => b.items.length);
      const unused = active.filter(p => !usedKeys.has(clonePhraseKey(p))).length;
      const pill = p => { const used = usedKeys.has(clonePhraseKey(p)); return `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--ks-raised);border:1px solid ${used ? 'rgba(var(--ks-ink-rgb),0.12)' : 'rgba(139,92,246,0.42)'};font-size:12px;color:${used ? 'var(--ks-text-muted)' : 'var(--ks-violet-text)'};${used ? 'text-decoration:line-through;opacity:.6' : ''}">${used ? '✓ ' : ''}${esc(p)}<button type="button" data-del="${esc(p)}" title="Quitar" style="border:0;background:transparent;color:var(--ks-rose-text);cursor:pointer;padding:0;font-weight:700">×</button></span>`; };
      d.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;align-items:center;gap:8px"><h3 style="margin:0;font-family:'Playfair Display',serif;color:var(--ks-violet-text)">Palabras de MI clon</h3>
          <button type="button" data-close style="${T.btnGhost};height:32px;padding:0 10px;margin-left:auto">✕</button></div>
        <div style="font-size:12px;color:var(--ks-text-soft)">${active.length} palabras · <strong style="color:var(--ks-violet-text)">${unused} sin grabar</strong> (≈ ${Math.ceil(unused / 6)} tomas más). Las tachadas ya están grabadas y el clon las usa para decir cualquier texto.</div>
        <div style="display:flex;gap:6px"><input data-new type="text" maxlength="140" placeholder="Agregar otra palabra o expresión (ej: ¿Viste?)" style="flex:1;height:36px;padding:0 10px;border-radius:9px;border:1px solid rgba(139,92,246,0.38);background:var(--ks-navy);color:var(--ks-text);font-size:13px"><button type="button" data-add style="${T.btnGhost};height:36px;padding:0 12px;font-size:12px">+ Palabra</button></div>
        <div style="overflow:auto;max-height:58vh;display:flex;flex-direction:column;gap:10px">${buckets.map(b => `<div style="display:flex;flex-direction:column;gap:5px"><div style="font-size:11px;font-weight:700;color:var(--ks-text-muted);text-transform:uppercase;letter-spacing:.04em">${esc(b.label)} (${b.items.length})</div><div style="display:flex;flex-wrap:wrap;gap:6px">${b.items.map(pill).join('')}</div></div>`).join('')}</div>
      </div>`;
      d.querySelector('[data-close]').onclick = () => d.close();
      const inp = d.querySelector('[data-new]');
      const add = async () => { if (await saveClonePhrase(fresh, inp.value, 'add')) paint(); };
      d.querySelector('[data-add]').onclick = add;
      inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
      d.querySelectorAll('[data-del]').forEach(b => { b.onclick = async () => { if (await saveClonePhrase(fresh, b.dataset.del, 'remove')) paint(); }; });
    };
    document.body.appendChild(d);
    d.addEventListener('close', () => { d.remove(); renderScreen(); }, { once: true });
    paint();
    d.showModal();
  }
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
  // Prompts predeterminados para variar los videos. Mismas claves que avatar-scenes.mjs (puente); '' = automático (rota solo).
  const AVATAR_SCENE_OPTS = {
    angle: { label: '🎥 Ángulo', opts: { selfie_mano: 'Selfi a mano', selfie_cerca: 'Selfi de cerca', selfie_caminando: 'Selfi caminando', selfie_lateral: 'Selfi en ángulo 3/4', escritorio: 'Celular en el escritorio', plano_medio: 'Plano medio en trípode', contrapicado: 'Desde abajo (presencia)', sentado: 'Sentado en charla', de_pie: 'De pie, plano americano' } },
    location: { label: '📍 Lugar', opts: { estudio: 'Estudio profesional', oficina: 'Oficina moderna', calle: 'Calle de la ciudad', living: 'Living de casa', setup: 'Escritorio con pantallas', parque: 'Parque', cafe: 'Cafetería', negocio: 'El local de la marca', terraza: 'Terraza al atardecer', auto: 'Dentro del auto', podcast: 'Set de podcast', pasillo: 'Pasillo de oficinas' } },
    mood: { label: '🎭 Estilo del video', opts: { explicando: 'Explicando (clásico)', secreto: 'Contando un secreto', energico: 'Enérgico, ritmo alto', serio: 'Serio, advertencia', charla: 'Charla relajada', historia: 'Contando una historia', autoridad: 'Experto con autoridad', empatico: 'Cálido y empático', sorpresa: 'Reacción / sorpresa', inspirador: 'Inspirador (estilo de vida)', envivo: 'En vivo, estilo streamer' } },
    // Mismas claves que AVATAR_FOCUS de avatar-hooks.mjs: en vez de los ganchos del rubro usa un banco de ese tema
    focus: { label: '💬 De qué habla', auto: '🔀 Ganchos del rubro', opts: { libertad_financiera: 'Libertad financiera', libertad_tiempo: 'Libertad de tiempo', salir_rutina: 'Salir de la rutina' } }
  };
  // Escenarios del rubro y de estilo de vida que manda el puente con los ganchos (avatar-scenes.mjs + _escenarios.json)
  const avatarScenariosCache = new Map();
  const avatarScenariosOf = c => avatarScenariosCache.get(c?.avatarConfig?.niche || c?.niche || 'general') || null;
  const AVATAR_LOCATION_ID = /^[a-z][a-z0-9_]{1,40}$/;
  // Lo elegido queda guardado en este navegador para cada cliente y viaja en el pedido de generar.
  const avatarSceneKey = id => `ksAvatarScene:${id}`;
  function avatarScene(id) {
    try { const v = JSON.parse(localStorage.getItem(avatarSceneKey(id)) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
  }
  function setAvatarScene(id, patch) {
    try { localStorage.setItem(avatarSceneKey(id), JSON.stringify({ ...avatarScene(id), ...patch })); } catch {}
  }
  /** Campos del pedido: ángulo, lugar y estilo (vacío = automático) + indicación extra libre. */
  function avatarSceneBody(c) {
    const s = avatarScene(c.id), out = {};
    for (const k of Object.keys(AVATAR_SCENE_OPTS)) if (AVATAR_SCENE_OPTS[k].opts[s[k]]) out[k] = s[k];
    // El lugar también puede ser un escenario del rubro / estilo de vida o un automático (auto_rubro, auto_vida),
    // pero solo si está en el selector que se ve: si el cliente cambió de rubro, uno viejo no viaja escondido.
    const sc = avatarScenariosOf(c);
    const shown = sc && AVATAR_LOCATION_ID.test(String(s.location || ''))
      && (Object.prototype.hasOwnProperty.call(sc.autos || {}, s.location) || [...(sc.rubro || []), ...(sc.vida || [])].some(x => x.id === s.location));
    if (!out.location && shown) out.location = s.location;
    if (s.keepPhoto) {
      out.keepPhoto = true;
      delete out.location;
    }
    const extra = String(s.extra || '').trim().slice(0, 300);
    if (extra) out.style = extra;
    return out;
  }
  function avatarScenePicker(c) {
    const s = avatarScene(c.id);
    const keepPhoto = Boolean(s.keepPhoto);
    const sc = avatarScenariosOf(c);
    const opt = (k, v, l) => `<option value="${esc(v)}"${s[k] === v ? ' selected' : ''}>${esc(l)}</option>`;
    const nicheName = sc?.niche ? sc.niche[0].toUpperCase() + sc.niche.slice(1) : 'Rubro';
    const locationOpts = () => {
      const generic = Object.entries(AVATAR_SCENE_OPTS.location.opts).map(([v, l]) => opt('location', v, l)).join('');
      if (!sc || (!sc.rubro?.length && !sc.vida?.length)) return `<option value="">Automático (cambia en cada video)</option>${generic}`;
      return `<option value="">Automático: ${esc(nicheName)} + estilo de vida</option>
        ${Object.entries(sc.autos || {}).map(([v, l]) => opt('location', v, `🔀 ${l}`)).join('')}
        ${sc.rubro?.length ? `<optgroup label="🎯 ${esc(nicheName)}">${sc.rubro.map(x => opt('location', x.id, x.label)).join('')}</optgroup>` : ''}
        ${sc.vida?.length ? `<optgroup label="🌴 Estilo de vida y libertad">${sc.vida.map(x => opt('location', x.id, x.label)).join('')}</optgroup>` : ''}
        <optgroup label="📍 Lugares generales">${generic}</optgroup>`;
    };
    const sel = (k) => `<label style="display:flex;flex-direction:column;gap:5px;min-width:0;${k === 'location' && keepPhoto ? 'opacity:.55;' : ''}"><span style="font-size:12px;font-weight:600;color:var(--ks-text-soft)">${AVATAR_SCENE_OPTS[k].label}</span>
      <select data-avatar-scene="${k}" class="ksd-select-box"${k === 'location' && keepPhoto ? ' disabled' : ''}>${k === 'location' ? locationOpts() : `<option value="">${esc(AVATAR_SCENE_OPTS[k].auto || 'Automático (cambia en cada video)')}</option>${Object.entries(AVATAR_SCENE_OPTS[k].opts).map(([v, l]) => opt(k, v, l)).join('')}`}</select></label>`;
    const fixed = Object.keys(avatarSceneBody(c)).length;
    const picked = sc && [...(sc.rubro || []), ...(sc.vida || [])].find(x => x.id === s.location);
    const rotating = !sc ? [] : s.location === 'auto_vida' ? (sc.vida || []) : s.location === 'auto_rubro' ? (sc.rubro || []) : !s.location ? [...(sc.rubro || []), ...(sc.libertad || !sc.rubro?.length ? (sc.vida || []) : [])] : [];
    const forceWhiteShirt = Boolean(c.avatarConfig?.forceWhiteShirt);
    const preview = keepPhoto
      ? 'Se mantiene exactamente el lugar, la luz, la ropa, los tatuajes y el estilo de la foto subida (sin cambiar el fondo ni la ropa).'
      : picked
        ? `La persona está en ${esc(picked.prompt)}.`
        : rotating.length ? `Cada video usa otro escenario: ${rotating.map(x => esc(x.label)).join(' · ')}.` : 'En automático cada video combina un escenario del rubro, ángulo y estilo distintos.';
    return `<section class="ksd-glass-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:8px">
          <span style="font-size:16px">🎬</span>
          <h3 class="ksd-h-serif" style="font-size:18px">Escenario y estilo</h3>
        </div>
        <span style="padding:3px 10px;border-radius:999px;background:rgba(245,185,66,0.18);color:var(--ks-gold-text);font-size:11px;font-weight:700">${fixed ? `${fixed} fijo${fixed > 1 ? 's' : ''}` : 'Automático'}</span>
      </div>
      <div class="ksd-grid-2">
        ${['location', 'angle', 'mood', 'focus'].map(sel).join('')}
      </div>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;font-weight:600;color:var(--ks-text);padding:8px 10px;border-radius:10px;background:${keepPhoto ? 'rgba(245,185,66,0.14)' : 'rgba(var(--ks-ink-rgb),0.04)'};border:1px solid ${keepPhoto ? 'rgba(245,185,66,0.45)' : 'rgba(var(--ks-ink-rgb),0.12)'}">
        <input data-avatar-scene="keepPhoto" type="checkbox"${keepPhoto ? ' checked' : ''} style="width:16px;height:16px;accent-color:#f5b942">
        <span>📷 Mantener también el fondo y la luz de la foto${forceWhiteShirt ? ` (sin ${esc(avatarOutfitLabel(c))})` : ''}</span>
      </label>
      <div class="ksd-soft-box">
        <div style="font-size:12px;font-weight:700;color:var(--ks-magenta-text,#DC1786);margin-bottom:3px">Prompt del escenario</div>
        <div style="font-size:12px;color:var(--ks-text-soft);line-height:1.48">${preview}</div>
      </div>
      <input data-avatar-scene="extra" type="text" maxlength="300" value="${esc(s.extra || '')}" placeholder="Indicación extra (ej: camisa azul, de noche, con una taza en la mano)" class="ksd-pill-input" style="width:100%">
    </section>`;
  }
  async function ensureAvatarHooks(c) {
    const niche = c?.avatarConfig?.niche || c?.niche || 'general';
    if (avatarHooksCache.has(niche)) return avatarHooksCache.get(niche);
    try {
      // Vía apiAdmin: va al puente (tiene el banco de 160+ por nicho); Vercel solo trae unos pocos.
      const r = await g('apiAdmin')(`/api/agency/avatar-hooks?niche=${encodeURIComponent(niche)}`);
      if (r?.success && Array.isArray(r.hooks)) {
        avatarHooksCache.set(niche, r.hooks);
        if (r.niche) avatarHooksCache.set(r.niche, r.hooks); // el avatarConfig guardado trae el nicho normalizado
        if (r.scenarios && typeof r.scenarios === 'object') {
          const scen = { ...r.scenarios, niche: r.niche || niche };
          avatarScenariosCache.set(niche, scen);
          if (r.niche) avatarScenariosCache.set(r.niche, scen);
        }
        return r.hooks;
      }
    } catch {}
    const fallback = ['¿Sabías que...?', 'Prestá mucha atención a esto', 'Nadie te está contando esto', 'El error que casi todos cometen'];
    avatarHooksCache.set(niche, fallback); // así el panel no reintenta en bucle si el puente no responde
    return fallback;
  }
  // Mismo código que avatarVoiceCode de avatar-hooks.mjs (puente): la voz fija de cada persona.
  const avatarVoiceCode = (seed) => {
    let h = 2166136261;
    for (const ch of String(seed || 'avatar')) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
    return `VOZ-${h.toString(36).toUpperCase().slice(0, 6)}`;
  };
  /** Ganchos de la carpeta Avatar: los propios del cliente primero y después los del nicho (sin repetir). */
  function avatarHookList(c) {
    const cfg = c.avatarConfig || {};
    const nicheKey = cfg.niche || c.niche || 'general';
    const own = (cfg.customHooks || []).map(h => ({ text: h, own: true }));
    const seen = new Set();
    return [...own, ...(avatarHooksCache.get(nicheKey) || []).map(h => ({ text: h, own: false }))]
      .filter(h => { const k = avatarHookKey(h.text); if (!k || seen.has(k)) return false; seen.add(k); return true; });
  }
  function openAvatarHooksDialog(c) {
    const d = document.createElement('dialog');
    d.className = 'premium-dialog';
    d.style.cssText = 'max-width:640px;width:94vw;max-height:84vh;padding:18px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(245,185,66,.35);border-radius:16px;';
    const paint = () => {
      const fresh = clientById(c.id) || c;
      const usedKeys = new Set((fresh.avatarConfig?.usedHooks || []).map(avatarHookKey));
      const list = avatarHookList(fresh);
      const unused = list.filter(h => !usedKeys.has(avatarHookKey(h.text))).length;
      d.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;align-items:center;gap:8px"><h3 style="margin:0;font-family:'Playfair Display',serif;color:var(--ks-gold-text)">Ganchos fuertes de 3 s</h3>
          <button type="button" data-close style="${T.btnGhost};height:32px;padding:0 10px;margin-left:auto">✕</button></div>
        <div style="font-size:12px;color:var(--ks-text-soft)">${list.length} ganchos · <strong style="color:var(--ks-gold-text)">${unused} sin usar</strong> (≈ ${Math.floor(unused / 3)} videos más). Los tachados ya salieron en un video. Los ★ son propios del cliente.</div>
        <div style="display:flex;gap:6px"><input data-new type="text" maxlength="120" placeholder="Agregar otro gancho (ej: ¿Sabías que...?)" style="flex:1;height:36px;padding:0 10px;border-radius:9px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-navy);color:var(--ks-text);font-size:13px"><button type="button" data-add style="${T.btnGold};height:36px;padding:0 12px;font-size:12px">+ Gancho</button></div>
        <div style="overflow:auto;max-height:58vh;display:flex;flex-wrap:wrap;gap:6px;align-content:flex-start">${list.map(h => { const used = usedKeys.has(avatarHookKey(h.text)); return `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--ks-raised);border:1px solid ${h.own ? 'rgba(245,185,66,.5)' : 'rgba(var(--ks-ink-rgb),0.14)'};font-size:12px;color:${used ? 'var(--ks-text-muted)' : 'var(--ks-gold-text)'};${used ? 'text-decoration:line-through;opacity:.6' : ''}">${h.own ? '★ ' : ''}${used ? '✓ ' : ''}${esc(h.text)}${h.own ? `<button type="button" data-del="${esc(h.text)}" title="Quitar" style="border:0;background:transparent;color:var(--ks-rose-text);cursor:pointer;padding:0;font-weight:700">×</button>` : ''}</span>`; }).join('')}</div>
      </div>`;
      d.querySelector('[data-close]').onclick = () => d.close();
      const inp = d.querySelector('[data-new]');
      const add = async () => { if (await saveAvatarHook(fresh, inp.value, 'add')) paint(); };
      d.querySelector('[data-add]').onclick = add;
      inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
      d.querySelectorAll('[data-del]').forEach(b => { b.onclick = async () => { if (await saveAvatarHook(fresh, b.dataset.del, 'remove')) paint(); }; });
    };
    document.body.appendChild(d);
    d.addEventListener('close', () => { d.remove(); if (S.matFolder === 'folder_avatar') renderScreen(); }, { once: true });
    ensureAvatarHooks(c).then(paint);
    paint();
    d.showModal();
  }
  /** Agrega o quita un gancho propio del cliente (los del nicho quedan siempre). */
  async function saveAvatarHook(c, text, mode) {
    const val = String(text || '').trim();
    if (!c || !val) return false;
    const own = [...(c.avatarConfig?.customHooks || [])];
    let next;
    if (mode === 'add') {
      if (avatarHookList(c).some(h => avatarHookKey(h.text) === avatarHookKey(val))) { toast('Ese gancho ya está en la lista.'); return false; }
      next = [val, ...own].slice(0, 100);
    } else {
      next = own.filter(h => avatarHookKey(h) !== avatarHookKey(val));
    }
    try {
      const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar-config`, { method: 'PUT', body: JSON.stringify({ customHooks: next }) });
      if (!res?.success) throw new Error(res?.error || 'No se pudo guardar el gancho');
      c.avatarConfig = res.avatarConfig;
      if (mode === 'add') toast('✅ Gancho agregado');
      return true;
    } catch (err) { toast(err.message); return false; }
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
  function avatarLocationLabel(c, locId) {
    const id = String(locId || '').trim();
    if (!id) return 'Sin lugar';
    const sc = avatarScenariosOf(c);
    const hit = sc && [...(sc.rubro || []), ...(sc.vida || [])].find(x => x.id === id);
    if (hit?.label) return hit.label;
    if (AVATAR_SCENE_OPTS.location?.opts?.[id]) return AVATAR_SCENE_OPTS.location.opts[id];
    return id.replace(/^(trading|vida|general)_/, '').replace(/_/g, ' ').replace(/\b\w/g, m => m.toUpperCase());
  }
  function renderAvatarLocationsBar(c, vids) {
    const counts = new Map();
    for (const u of vids) {
      const k = String(u.avatarLocation || '').trim() || '_none';
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    const sc = avatarScenariosOf(c);
    const expected = sc ? [...(sc.rubro || []), ...(sc.vida || [])].map(x => ({ id: x.id, label: x.label, group: sc.rubro?.some(r => r.id === x.id) ? 'rubro' : 'vida' })) : [];
    const seen = new Set(expected.map(x => x.id));
    const extras = [...counts.keys()].filter(k => k !== '_none' && !seen.has(k)).map(k => ({ id: k, label: avatarLocationLabel(c, k), group: 'extra' }));
    const allLocs = [...expected, ...extras];
    const missing = expected.filter(x => !(counts.get(x.id) > 0)).length;
    const active = S.avatarLoc || '';
    const isOpen = Boolean(S.avatarLocsOpen);
    const chip = (id, label, n, isMissing = false) => {
      const on = active === id;
      const border = on ? 'rgba(245,185,66,0.75)' : isMissing ? 'rgba(244,63,94,0.35)' : 'rgba(var(--ks-ink-rgb),0.14)';
      const bg = on ? 'rgba(245,185,66,0.22)' : isMissing ? 'rgba(244,63,94,0.08)' : 'var(--ks-raised)';
      const color = on ? 'var(--ks-gold-text)' : isMissing ? 'var(--ks-rose-text)' : 'var(--ks-text-soft)';
      return `<button type="button" data-a="avatarLocFilter" data-loc="${esc(id)}" style="height:26px;padding:0 9px;border-radius:999px;border:1px solid ${border};background:${bg};color:${color};font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap">${esc(label)} · ${n}</button>`;
    };
    const noneCount = counts.get('_none') || 0;
    const totalLocs = allLocs.length + (noneCount ? 1 : 0);
    const activeLabel = active ? (active === '_none' ? 'Sin lugar' : avatarLocationLabel(c, active)) : '';
    return `<div style="display:flex;flex-direction:column;gap:7px;padding:10px 12px;border-radius:14px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.12)">
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
        <strong style="font-size:12px;color:var(--ks-text)">📍 Lugares grabados</strong>
        <span style="font-size:11px;color:${missing ? 'var(--ks-rose-text)' : 'var(--ks-green-text)'};font-weight:700">${expected.length ? (missing ? `Faltan ${missing} lugar${missing === 1 ? '' : 'es'}` : 'Todos cubiertos') : `${counts.size - (noneCount ? 1 : 0)} lugar(es)`}</span>
        ${active && !isOpen ? `<span style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;background:rgba(245,185,66,0.22);border:1px solid rgba(245,185,66,0.55);color:var(--ks-gold-text);font-size:11px;font-weight:700">${esc(activeLabel)}<button type="button" data-a="avatarLocFilter" data-loc="" aria-label="Quitar filtro" style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0;font-weight:700;line-height:1">×</button></span>` : ''}
        <div style="margin-left:auto;display:flex;align-items:center;gap:6px">
          ${active && isOpen ? `<button type="button" data-a="avatarLocFilter" data-loc="" style="height:26px;padding:0 9px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.18);background:transparent;color:var(--ks-text-soft);font-size:11px;font-weight:600;cursor:pointer">Mostrar todos</button>` : ''}
          <button type="button" data-a="avatarLocsToggle" aria-expanded="${isOpen ? 'true' : 'false'}" style="height:26px;padding:0 10px;border-radius:999px;border:1px solid rgba(245,185,66,0.45);background:${isOpen ? 'rgba(245,185,66,0.18)' : 'var(--ks-raised)'};color:var(--ks-gold-text);font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap">${isOpen ? 'Ocultar filtro ▴' : `Ver todos (${totalLocs}) ▾`}</button>
        </div>
      </div>
      ${isOpen ? `<div style="display:flex;flex-wrap:wrap;gap:6px;padding-top:6px;border-top:1px solid rgba(var(--ks-ink-rgb),0.08)">
        ${chip('', 'Todos', vids.length)}
        ${allLocs.map(x => { const n = counts.get(x.id) || 0; return chip(x.id, x.label, n, n === 0); }).join('')}
        ${noneCount ? chip('_none', 'Sin lugar', noneCount, false) : ''}
      </div>` : ''}
    </div>`;
  }
  function avatarClipBox(u, i, sel, c = null) {
    const phrase = u.avatarPhrase || String(u.avatarHook || u.notes || '').replace(/^Avatar (?:Hook|frase \d+\/\d+|video entero[^:]*|sin cortar):\s*/i, '');
    const isSilent = u.avatarRole === 'silent' || u.spokenRole === 'silencio';
    const isUnsplit = !isSilent && (u.avatarRole === 'unsplit' || Boolean(u.avatarUnsplit) || phrase.includes(' | '));
    const isCloser = !isSilent && !isUnsplit && (u.avatarRole === 'closer' || Boolean(u.avatarCloser) || u.spokenRole === 'cierre');
    const isConnector = !isSilent && !isUnsplit && !isCloser && (u.avatarRole === 'connector' || u.spokenRole === 'giro');
    const rolePrefix = isSilent ? '🤫 Silencio 10 s'
      : isUnsplit ? '✂️ Sin cortar'
      : isCloser ? '👋 Cierre'
      : isConnector ? '🔗 Conector'
      : '🪝 Gancho';
    const idxSuffix = (!isSilent && !isUnsplit && Number.isInteger(u.avatarPhraseIndex) && u.avatarPhraseIndex >= 0)
      ? ` · Frase ${u.avatarPhraseIndex + 1}/${u.avatarPhraseCount || 3}`
      : (isUnsplit ? ' · Video entero' : '');
    const label = `${rolePrefix}${idxSuffix}`;
    const roleColor = isCloser ? 'var(--ks-magenta-text,#DC1786)'
      : isConnector ? 'var(--ks-green-text,#10b981)'
      : (isSilent || isUnsplit) ? 'var(--ks-text-muted)'
      : 'var(--ks-gold-text)';
    const text = phrase.split(' | ').map(p => `“${esc(p)}”`).join('<br>');
    const locId = String(u.avatarLocation || '').trim();
    const locTag = `<div style="font-size:10px;font-weight:600;color:${locId ? 'var(--ks-text-soft)' : 'var(--ks-text-muted)'}">📍 ${esc(avatarLocationLabel(c, locId))}</div>`;
    return `<div style="display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:14px;background:var(--ks-card);border:1px solid rgba(245,185,66,0.32)">
      ${matCell(u, i, sel, false)}
      <div style="font-size:11px;font-weight:700;color:${roleColor}">${label}</div>
      ${locTag}
      <div style="font-size:12px;line-height:1.35;color:var(--ks-text)">${text || '<span style="color:var(--ks-text-muted)">Sin texto</span>'}</div>
    </div>`;
  }

  // ── Controlador de inventario y balanceo: Ganchos, Conectores y Cierres ──
  const avatarInventoryCache = new Map(); // clientId -> { data, ts, loading, error }
  const avatarInventorySeq = new Map(); // clientId -> token de petición para descartar respuestas viejas
  function invalidateAvatarInventory(clientId) {
    if (!clientId) return;
    avatarInventorySeq.set(clientId, (avatarInventorySeq.get(clientId) || 0) + 1);
    avatarInventoryCache.delete(clientId);
  }
  async function loadAvatarInventory(c, force = false) {
    if (!c?.id) return;
    const entry = avatarInventoryCache.get(c.id);
    if (entry?.loading) return;
    if (!force && entry?.data && Date.now() - (entry.ts || 0) < 15000) return;
    const seq = (avatarInventorySeq.get(c.id) || 0) + 1;
    avatarInventorySeq.set(c.id, seq);
    avatarInventoryCache.set(c.id, { data: entry?.data || null, ts: entry?.ts || 0, loading: true, error: '' });
    try {
      const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/inventory`);
      if (!r?.success) throw new Error(r?.error || 'Sin inventario');
      if (avatarInventorySeq.get(c.id) !== seq) return;
      avatarInventoryCache.set(c.id, { data: r, ts: Date.now(), loading: false, error: '' });
    } catch (err) {
      if (avatarInventorySeq.get(c.id) !== seq) return;
      avatarInventoryCache.set(c.id, { data: entry?.data || null, ts: Date.now(), loading: false, error: err?.message || '' });
    }
    if (S.matFolder === 'folder_avatar' && S.clientId === c.id) renderScreen();
  }
  function formatAvatarTake(take = {}) {
    const parts = [];
    const g = Number(take.gancho) || 0, co = Number(take.conector) || 0, ci = Number(take.cierre) || 0;
    if (g > 0) parts.push(`${g} ${g === 1 ? 'gancho' : 'ganchos'}`);
    if (co > 0) parts.push(`${co} ${co === 1 ? 'conector' : 'conectores'}`);
    if (ci > 0) parts.push(`${ci} ${ci === 1 ? 'cierre' : 'cierres'}`);
    return parts.join(' + ') || '1 gancho + 1 conector + 1 cierre';
  }
  function summarizeAvatarCounts(raw) {
    const counts = { gancho: raw.gancho || 0, conector: raw.conector || 0, cierre: raw.cierre || 0, silent: raw.silent || 0 };
    counts.total = counts.gancho + counts.conector + counts.cierre;
    const max = Math.max(counts.gancho, counts.conector, counts.cierre);
    const deficit = { gancho: max - counts.gancho, conector: max - counts.conector, cierre: max - counts.cierre };
    const balanced = counts.total > 0 && counts.gancho === counts.conector && counts.conector === counts.cierre;
    const sim = { gancho: counts.gancho, conector: counts.conector, cierre: counts.cierre };
    const nextTake = { gancho: 0, conector: 0, cierre: 0 };
    for (let i = 0; i < 3; i++) {
      let pick = 'gancho';
      for (const r of ['gancho', 'conector', 'cierre']) if (sim[r] < sim[pick]) pick = r;
      sim[pick] += 1;
      nextTake[pick] += 1;
    }
    const missing = [];
    if (deficit.gancho > 0) missing.push(`${deficit.gancho} ${deficit.gancho === 1 ? 'gancho' : 'ganchos'}`);
    if (deficit.conector > 0) missing.push(`${deficit.conector} ${deficit.conector === 1 ? 'conector' : 'conectores'}`);
    if (deficit.cierre > 0) missing.push(`${deficit.cierre} ${deficit.cierre === 1 ? 'cierre' : 'cierres'}`);
    const statusText = counts.total === 0
      ? `Sin clips todavía · próxima tanda: ${formatAvatarTake(nextTake)}`
      : balanced
      ? `Equiparados (${counts.gancho} · ${counts.conector} · ${counts.cierre})`
      : `Faltan ${missing.join(' y ')} para equiparar`;
    return { counts, max, deficit, balanced, nextTake, statusText };
  }
  function estimateAvatarInventory(avatarItems = [], lookId = '') {
    const raw = { gancho: 0, conector: 0, cierre: 0, silent: 0 };
    for (const u of avatarItems) {
      if (!u || u.status === 'trashed' || u.cloneType === 'complete' || u.cloneUnit === 'palabra') continue;
      if (lookId && (u.avatarLookId || '_none') !== lookId) continue;
      if (u.avatarRole === 'silent' || u.spokenRole === 'silencio') raw.silent += 1;
      else if (u.avatarRole === 'unsplit' || u.avatarUnsplit) continue;
      else if (u.avatarRole === 'closer' || u.avatarCloser || u.spokenRole === 'cierre') raw.cierre += 1;
      else if (u.avatarRole === 'connector' || u.spokenRole === 'giro') raw.conector += 1;
      else {
        const p = String(u.avatarPhrase || u.avatarHook || '').trim()
          || String(u.notes || '').replace(/^Avatar (?:Hook|frase \d+\/\d+|video entero[^:]*|sin cortar):\s*/i, '').trim();
        if (u.avatarRole === 'hook' || (p && !p.includes(' | '))) raw.gancho += 1;
      }
    }
    return summarizeAvatarCounts(raw);
  }
  // Prenda fija del Avatar (avatarConfig.fixedOutfit; vacía = remera blanca). Mismas reglas que avatar-scenes.mjs y
  // fixedLookIdFor() de avatar-looks.mjs del puente.
  const AVATAR_OUTFIT_SUGGESTIONS = ['remera blanca lisa', 'remera negra lisa', 'camisa blanca', 'camisa celeste', 'saco negro sobre remera blanca', 'blazer beige', 'buzo gris', 'chomba azul marino', 'sweater color crema'];
  const avatarFixedOutfit = (c) => String(c?.avatarConfig?.fixedOutfit || '').replace(/\s+/g, ' ').trim();
  const isWhiteOutfit = (o) => !o || /^(una )?remera blanca( lisa)?( de manga corta)?$/i.test(String(o).trim());
  const avatarOutfitLabel = (c) => (isWhiteOutfit(avatarFixedOutfit(c)) ? 'remera blanca' : avatarFixedOutfit(c));
  function avatarFixedLookId(c) {
    const o = avatarFixedOutfit(c);
    if (isWhiteOutfit(o)) return 'look_remera_blanca';
    const slug = o.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
    return slug ? `look_fijo_${slug}` : 'look_remera_blanca';
  }
  function getAvatarInventoryView(c, avatarItems, lookId = '') {
    const server = avatarInventoryCache.get(c.id)?.data;
    if (server) {
      if (lookId) {
        return server.byLook?.[lookId] || summarizeAvatarCounts({ gancho: 0, conector: 0, cierre: 0, silent: 0 });
      }
      if (c.avatarConfig?.forceWhiteShirt) {
        const fixedId = avatarFixedLookId(c);
        const fixedView = fixedId === 'look_remera_blanca' ? (server.whiteLook || server.byLook?.[fixedId]) : server.byLook?.[fixedId];
        const label = avatarOutfitLabel(c);
        if (fixedView) return { ...fixedView, scopeLabel: label.charAt(0).toUpperCase() + label.slice(1), globalTotal: server.counts?.total || 0, bankAvailable: server.bankAvailable };
      }
      return { ...server, scopeLabel: 'Total', globalTotal: server.counts?.total || 0, bankAvailable: server.bankAvailable };
    }
    const est = estimateAvatarInventory(avatarItems, lookId);
    return { ...est, scopeLabel: lookId ? 'Look' : 'Estimado', globalTotal: est.counts.total, bankAvailable: null };
  }
  function renderAvatarBalanceCard(inv) {
    const { counts, deficit, balanced, nextTake, statusText, scopeLabel, globalTotal, bankAvailable } = inv;
    const takeLabel = formatAvatarTake(nextTake);
    const tile = (icon, name, n, def, color, avail) => {
      const ok = counts.total > 0 && def === 0;
      const badge = counts.total === 0 ? '0' : (ok ? '✓ al día' : `faltan ${def}`);
      const badgeBg = counts.total === 0 ? 'var(--ks-raised)' : (ok ? 'rgba(16,185,129,0.16)' : 'rgba(245,185,66,0.22)');
      const badgeColor = counts.total === 0 ? 'var(--ks-text-muted)' : (ok ? 'var(--ks-green-text)' : 'var(--ks-gold-text)');
      const sub = avail != null ? ` · ${avail} libres` : '';
      return `<div style="display:flex;flex-direction:column;gap:4px;padding:10px 11px;border-radius:12px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.10)">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:4px">
          <span style="font-size:11px;font-weight:700;color:var(--ks-text-muted)">${icon} ${name}</span>
          <span style="padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;background:${badgeBg};color:${badgeColor};white-space:nowrap">${badge}</span>
        </div>
        <div style="display:flex;align-items:baseline;gap:4px">
          <span class="ksd-h-serif" style="font-size:22px;color:${color}">${n}</span>
          <span style="font-size:10px;color:var(--ks-text-muted)">grabados${sub}</span>
        </div>
      </div>`;
    };
    const showGlobalNote = scopeLabel === 'Remera blanca' && globalTotal > counts.total;
    return `
      <div class="ksd-soft-box" style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px">
          <div style="display:flex;align-items:center;gap:6px">
            <span style="font-size:11px;font-weight:700;color:var(--ks-text-muted);text-transform:uppercase;letter-spacing:.06em">Controlador de cantidad</span>
            <span style="padding:1px 7px;border-radius:999px;background:var(--ks-raised);color:var(--ks-text-muted);font-size:10px;font-weight:700">${esc(scopeLabel || 'Avatar')}${showGlobalNote ? ` · ${globalTotal} total` : ''}</span>
          </div>
          <span style="font-size:11px;font-weight:700;color:${balanced ? 'var(--ks-green-text)' : 'var(--ks-gold-text)'}">${esc(statusText)}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">
          ${tile('🪝', 'Ganchos', counts.gancho, deficit.gancho, 'var(--ks-gold-text)', bankAvailable?.gancho)}
          ${tile('🔗', 'Conectores', counts.conector, deficit.conector, 'var(--ks-green-text,#10b981)', bankAvailable?.conector)}
          ${tile('👋', 'Cierres', counts.cierre, deficit.cierre, 'var(--ks-magenta-text,#DC1786)', bankAvailable?.cierre)}
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          <button type="button" data-a="avatarBalanced" title="Graba los 3 clips que más faltan para equiparar: ${esc(takeLabel)}" style="height:36px;padding:0 16px;border-radius:999px;border:0;background:linear-gradient(135deg,#7C5800,#b47d00);color:#fff;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 3px 10px rgba(124,88,0,0.25)">⚖️ Grabar equilibrado (3 clips)</button>
          <span style="font-size:11px;color:var(--ks-text-muted)">Próxima tanda: <strong style="color:var(--ks-text)">${esc(takeLabel)}</strong></span>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding-top:6px;border-top:1px solid rgba(var(--ks-ink-rgb),0.08)">
          <span style="font-size:10px;font-weight:700;color:var(--ks-text-muted);text-transform:uppercase;letter-spacing:.05em;padding-right:2px">Manual:</span>
          <button type="button" data-a="avatarHooksOnly" title="Grabar 3 ganchos de apertura" style="height:30px;padding:0 11px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-size:11px;font-weight:600;cursor:pointer">🪝 3 ganchos</button>
          <button type="button" data-a="avatarConnectors" title="Grabar 3 conectores/giros para unir ideas" style="height:30px;padding:0 11px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-size:11px;font-weight:600;cursor:pointer">🔗 3 conectores</button>
          <button type="button" data-a="avatarClosers" title="3 clips de cierre (mano a la cámara, saludo, señalar el botón…) para que el director termine los videos" style="height:30px;padding:0 11px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-size:11px;font-weight:600;cursor:pointer">👋 3 cierres</button>
          <button type="button" data-a="avatarSilent" title="Video de ~10 s sin hablar (boca cerrada, gestos naturales) reutilizable mientras explicás con textos o voz en off" style="height:30px;padding:0 11px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-size:11px;font-weight:600;cursor:pointer">🤫 Silencio 10 s</button>
        </div>
      </div>`;
  }

  function renderAvatarFolderPanel(c, all, sel) {
    const avatarItems = all.filter(u => isAvatarUpload(u) && u.type === 'video' && u.status !== 'trashed');
    const cfg = c.avatarConfig || {};
    const photo = cfg.photoUrl || picOf(c);
    const nicheKey = cfg.niche || c.niche || 'general';
    const hookList = avatarHookList(c);
    const usedKeys = new Set((cfg.usedHooks || []).map(avatarHookKey));
    const unusedHooks = hookList.filter(h => !usedKeys.has(avatarHookKey(h.text))).length;
    if (!avatarHooksCache.has(nicheKey)) {
      ensureAvatarHooks(c).then(() => { if (S.matFolder === 'folder_avatar') renderScreen(); });
    }
    loadAvatarInventory(c);
    const invView = getAvatarInventoryView(c, avatarItems);
    const hasSilent = avatarItems.some(u => u && u.status !== 'trashed' && (u.avatarRole === 'silent' || u.spokenRole === 'silencio'));
    const forceWhiteShirt = Boolean(cfg.forceWhiteShirt);
    return `
      <div class="ksd-bento-2col">
        <div class="ksd-bento-col">
          <section class="ksd-glass-card">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
              <div style="display:flex;align-items:center;gap:10px;min-width:0">
                <button type="button" data-a="closeFolder" title="Volver a Material" aria-label="Volver a Material" style="width:32px;height:32px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.12);background:var(--ks-raised);color:var(--ks-text-soft);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto">←</button>
                <div style="position:relative;width:44px;height:44px;border-radius:12px;background:var(--ks-raised);border:1px solid rgba(var(--ks-ink-rgb),0.14);flex:0 0 auto;display:flex;align-items:center;justify-content:center">
                  ${photo ? `<img src="${esc(photo)}" alt="Avatar" style="width:44px;height:44px;border-radius:12px;object-fit:cover">` : '<span style="font-size:20px">🧑</span>'}
                  <label title="${photo ? 'Cambiar foto avatar' : 'Subir foto avatar'}" aria-label="${photo ? 'Cambiar foto avatar' : 'Subir foto avatar'}" style="position:absolute;bottom:-4px;right:-4px;width:20px;height:20px;border-radius:999px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.18);display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:10px;box-shadow:0 2px 6px rgba(0,0,0,0.18)">📷<input id="ksdAvatarPhotoInput" type="file" accept="image/*" hidden></label>
                </div>
                <div style="min-width:0">
                  <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
                    <h2 class="ksd-h-serif" style="font-size:20px">Carpeta Avatar</h2>
                    <span style="padding:2px 9px;border-radius:999px;background:var(--ks-raised);color:var(--ks-text);font-size:11px;font-weight:700">${avatarItems.length} clips</span>
                    <span style="padding:2px 9px;border-radius:999px;background:${hasSilent ? 'rgba(16,185,129,0.16)' : 'rgba(245,185,66,0.22)'};color:${hasSilent ? 'var(--ks-green-text)' : 'var(--ks-gold-text)'};font-size:11px;font-weight:700">Silencio 10 s: ${hasSilent ? 'listo' : 'falta'}</span>
                  </div>
                  <div style="font-size:12px;color:var(--ks-text-muted);margin-top:2px">3 frases por toma · ${forceWhiteShirt ? `${esc(avatarOutfitLabel(c))} fija` : 'mantiene la ropa de la foto'} · cambio de ángulo automático</div>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <button type="button" data-a="toggleAutoContent" data-key="autoAvatarDaily" style="height:36px;padding:0 12px;border-radius:999px;border:1px solid ${(c.autoContentConfig?.autoAvatarDaily) ? 'rgba(16,185,129,0.55)' : 'rgba(var(--ks-ink-rgb),0.18)'};background:${(c.autoContentConfig?.autoAvatarDaily) ? 'rgba(16,185,129,0.18)' : 'transparent'};color:${(c.autoContentConfig?.autoAvatarDaily) ? 'var(--ks-green-text)' : 'var(--ks-text-soft)'};font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap">${(c.autoContentConfig?.autoAvatarDaily) ? '🟢 Auto-Avatar diario: ON' : '⏸ Auto-Avatar diario: OFF'}</button>
                <button type="button" data-a="openFabrica" style="height:36px;padding:0 14px;border-radius:999px;border:0;background:linear-gradient(135deg,#DC1786,#e11d89);color:#fff;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 6px 18px rgba(220,23,134,0.28);white-space:nowrap">🎬 Abrir en Fábrica</button>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;font-size:12px;font-weight:600;color:var(--ks-text);padding:9px 12px;border-radius:12px;background:${forceWhiteShirt ? 'rgba(16,185,129,0.12)' : 'rgba(var(--ks-ink-rgb),0.04)'};border:1px solid ${forceWhiteShirt ? 'rgba(16,185,129,0.45)' : 'rgba(var(--ks-ink-rgb),0.12)'}">
              <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;cursor:pointer">
                <span style="display:inline-flex;align-items:center;gap:8px">
                  <input id="ksdAvatarWhiteShirt" type="checkbox"${forceWhiteShirt ? ' checked' : ''} style="width:16px;height:16px;accent-color:#10b981">
                  <span>👕 Fijar vestimenta para este cliente</span>
                </span>
                <span style="font-size:11px;font-weight:700;color:${forceWhiteShirt ? 'var(--ks-green-text)' : 'var(--ks-text-muted)'}">${forceWhiteShirt ? `Activada: ${esc(avatarOutfitLabel(c))}` : 'Apagada · usa la ropa de su foto'}</span>
              </label>
              <label style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-weight:600;color:var(--ks-text-soft)">
                <span style="font-size:11px">Prenda</span>
                <input id="ksdAvatarOutfit" type="text" maxlength="80" list="ksdAvatarOutfitList" value="${esc(avatarFixedOutfit(c))}" placeholder="remera blanca lisa" title="Qué ropa lleva siempre en los videos nuevos y las charlas (vacío = remera blanca). Enter para guardar." class="ksd-select-box" style="flex:1 1 220px;min-width:0;height:32px">
                <datalist id="ksdAvatarOutfitList">${[...new Set([...AVATAR_OUTFIT_SUGGESTIONS, ...((cfg.looks || []).map(l => String(l?.name || '').toLowerCase()).filter(n => n && n !== 'look' && !/^look \d+$/.test(n)))])].map(o => `<option value="${esc(o)}"></option>`).join('')}</datalist>
              </label>
              <div style="font-size:11px;font-weight:500;color:var(--ks-text-muted)">Los videos nuevos del Avatar y las charlas piden esta ropa a Gemini y sus clips quedan en un look con ese nombre.</div>
            </div>
            ${renderAvatarBalanceCard(invView)}
            <div class="ksd-grid-2">
              <div class="ksd-soft-box" style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                <div style="min-width:0">
                  <div style="font-size:11px;font-weight:600;color:var(--ks-text-muted)">Banco de ganchos</div>
                  <div style="margin-top:2px"><span class="ksd-h-serif" style="font-size:20px">${unusedHooks} libres</span> <span style="font-size:11px;color:var(--ks-text-muted)">/ ${hookList.length} · ≈ ${Math.floor(unusedHooks / 3)} videos</span></div>
                </div>
                <button type="button" data-a="avatarHooksDialog" style="flex:0 0 auto;height:30px;padding:0 12px;border-radius:999px;border:1px solid rgba(220,23,134,0.28);background:rgba(220,23,134,0.1);color:var(--ks-magenta-text,#DC1786);font-size:12px;font-weight:700;cursor:pointer">Ver</button>
              </div>
              <details class="ksd-soft-box" style="font-size:12px;color:var(--ks-text-soft)">
                <summary style="cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:8px" title="La voz queda fija para esta persona en todos los videos">
                  <div>
                    <div style="font-size:11px;font-weight:600;color:var(--ks-text-muted)">Voz fija asignada</div>
                    <div style="font-size:13px;font-weight:700;color:var(--ks-text);margin-top:2px">${esc(avatarVoiceCode(c.id))}</div>
                  </div>
                  <span style="font-size:16px">🎙️</span>
                </summary>
                <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(var(--ks-ink-rgb),0.08)">
                  <label style="display:flex;flex-direction:column;gap:3px;flex:1;min-width:110px;font-size:11px">Estilo
                    <select id="ksdAvatarVoice" class="ksd-select-box" style="height:32px">${Object.entries(AVATAR_VOICES).map(([k, l]) => `<option value="${k}"${(cfg.voiceStyle || 'natural') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
                  </label>
                  <label style="display:flex;flex-direction:column;gap:3px;flex:1;min-width:110px;font-size:11px">Idioma
                    <select id="ksdAvatarLang" class="ksd-select-box" style="height:32px">${Object.entries(AVATAR_LANGS).map(([k, l]) => `<option value="${k}"${(cfg.language || 'es-AR') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
                  </label>
                </div>
              </details>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <input id="ksdAvatarNewHook" type="text" maxlength="120" placeholder="Agregar otro gancho (ej: ¿Sabías que...?)" class="ksd-pill-input">
              <button type="button" data-a="avatarAddHook" style="flex:0 0 auto;height:38px;padding:0 16px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-raised);color:var(--ks-text);font-size:12px;font-weight:700;cursor:pointer">+ Gancho</button>
            </div>
          </section>
        </div>
        <div class="ksd-bento-col">
          ${renderCloneTalksSection(c)}
          ${avatarScenePicker(c)}
        </div>
      </div>
      ${renderAvatarLooksSection(c, all, sel)}`;
  }

  // ── Looks (vestuarios) del Avatar: una tarjeta por ropa; adentro, sus clips. Nada une clips de looks distintos ──
  const avatarLooksCache = new Map(); // clientId -> { looks, classifying, error }
  let avatarLooksTimer = null;
  async function loadAvatarLooks(c) {
    const entry = avatarLooksCache.get(c.id) || { looks: null, classifying: false, error: '' };
    avatarLooksCache.set(c.id, entry);
    try {
      const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/looks`);
      if (!r?.success) throw new Error(r?.error || 'No se pudieron leer los looks');
      const wasRunning = entry.classifying;
      entry.looks = r.looks || []; entry.classifying = Boolean(r.classifying); entry.error = '';
      if (wasRunning && !entry.classifying) await g('loadOverview')?.(true);
    } catch (err) {
      entry.error = /404|not found|no encontr/i.test(err.message) ? 'Los looks se ordenan en el puente de la PC: si recién se actualizó, reiniciá el puente (./reiniciar-servidor.sh).' : err.message;
    }
    if (S.matFolder === 'folder_avatar' && S.clientId === c.id) renderScreen();
    clearTimeout(avatarLooksTimer);
    if (entry.classifying) avatarLooksTimer = setTimeout(() => { if (S.matFolder === 'folder_avatar' && S.clientId === c.id) loadAvatarLooks(c); }, 8000);
  }
  const lookKeyOf = (u) => u.avatarLookId || '_none';
  function avatarLooksOf(c) {
    const cached = avatarLooksCache.get(c.id)?.looks;
    return (cached || c.avatarConfig?.looks || []).map(l => ({ id: l.id, name: l.name || 'Look', photoUrl: l.photoUrl || '', disabled: Boolean(l.disabled) }));
  }
  /** Caja de un clip dentro de su look, con botón para elegirlo y unirlo. */
  function lookClipBox(u, i, sel, c = null) {
    if (u.cloneLegacy || u.cloneType === 'complete') return cloneVideoBox(u, i, sel);
    const order = [...sel].indexOf(u.id);
    const picked = order >= 0;
    return avatarClipBox(u, i, sel, c).replace(/<\/div>\s*$/, `<button type="button" data-a="pick" data-id="${esc(u.id)}" style="height:28px;border-radius:8px;border:1px solid rgba(245,185,66,0.45);background:${picked ? '#f5b942' : 'transparent'};color:${picked ? '#040712' : 'var(--ks-gold-text)'};font-size:11px;font-weight:700;cursor:pointer">${picked ? `#${order + 1} elegido para unir` : '+ Elegir para unir'}</button></div>`);
  }
  function renderAvatarLooksSection(c, all, sel) {
    const allVids = all.filter(u => isAvatarUpload(u) && u.type === 'video' && u.status !== 'trashed');
    const locFilter = S.avatarLoc || '';
    const vids = locFilter
      ? allVids.filter(u => (String(u.avatarLocation || '').trim() || '_none') === locFilter)
      : allVids;
    const entry = avatarLooksCache.get(c.id);
    if (!entry) loadAvatarLooks(c);
    const looks = avatarLooksOf(c);
    const byLook = new Map();
    const validLookIds = new Set(looks.map(l => l.id));
    for (const u of vids) {
      const rawK = lookKeyOf(u);
      // Si un clip apunta a un look que no existe en la lista, no crear una tarjeta fantasma «Look».
      const k = (rawK !== '_none' && validLookIds.has(rawK)) ? rawK : '_none';
      if (!byLook.has(k)) byLook.set(k, []);
      byLook.get(k).push(u);
    }
    const cards = looks.map(l => ({ ...l, items: byLook.get(l.id) || [] }));
    if (byLook.get('_none')?.length) cards.push({ id: '_none', name: 'Sin ordenar', photoUrl: '', items: byLook.get('_none') });
    const classifying = Boolean(entry?.classifying);
    const errBox = entry?.error ? `<div style="font-size:12px;color:var(--ks-rose-text)">${esc(entry.error)}</div>` : '';
    const locsBar = allVids.length ? renderAvatarLocationsBar(c, allVids) : '';
    if (!allVids.length && !cards.length) {
      return `<div style="padding:28px 12px;text-align:center;border:1px dashed rgba(245,185,66,0.35);border-radius:14px;color:var(--ks-text-soft)">Todavía no hay videos Avatar generados. Subí una foto de frente del cliente y tocá «🤖 Generar videos con Gemini».</div>`;
    }
    const open = S.avatarLook ? cards.find(l => l.id === S.avatarLook) : null;
    if (!open) {
      const card = (l) => {
        const first = l.items[0];
        const cover = l.photoUrl ? `<img src="${esc(l.photoUrl)}" alt="" loading="lazy" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`
          : first?.url ? `<video src="${esc(first.url)}#t=0.6" preload="metadata" muted playsinline style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none"></video>`
          : `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:34px">👕</div>`;
        const real = l.id !== '_none';
        const toggleBtn = real
          ? `<button type="button" data-a="avatarLookToggle" data-id="${esc(l.id)}" data-disabled="${l.disabled ? '1' : '0'}" title="${l.disabled ? 'Volver a usar este look en los reels' : 'Restringir este look para que el Director no lo use'}" style="height:26px;border-radius:8px;border:1px solid ${l.disabled ? 'rgba(52,211,153,0.45)' : 'rgba(244,63,94,0.45)'};background:transparent;color:${l.disabled ? 'var(--ks-green-text)' : 'var(--ks-rose-text)'};font-size:11px;font-weight:700;cursor:pointer">${l.disabled ? '✅ Activar en reels' : '🚫 No usar en reels'}</button>`
          : '';
        // Graba una tanda nueva de videos del Avatar con la foto y la ropa de este look.
        const createBtn = real
          ? `<button type="button" data-a="avatarLookGenerate" data-id="${esc(l.id)}" title="Grabar videos nuevos del Avatar con este look" style="${T.btnGrad};height:28px;padding:0 8px;font-size:11px">🎬 Crear con este look</button>`
          : '';
        return `<div style="display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:14px;background:var(--ks-card);border:1px solid ${l.id === '_none' ? 'rgba(var(--ks-ink-rgb),0.2)' : l.disabled ? 'rgba(244,63,94,0.38)' : 'rgba(245,185,66,0.38)'};${l.disabled ? 'opacity:.68;' : ''}">
          <div data-a="avatarLookOpen" data-id="${esc(l.id)}" title="Abrir este look" style="cursor:pointer;display:flex;flex-direction:column;gap:6px">
            <div style="position:relative;aspect-ratio:3/4;border-radius:10px;overflow:hidden;background:var(--ks-raised)">${cover}${real ? `<span style="position:absolute;top:6px;left:6px;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;background:rgba(4,7,18,0.78);color:${l.disabled ? '#fb7185' : '#34d399'}">${l.disabled ? '🚫 Pausado' : '✅ Activo'}</span>` : ''}</div>
            <div style="font-size:13px;font-weight:700;color:var(--ks-text)">${l.id === '_none' ? '❔ ' : '👕 '}${esc(l.name)}</div>
            <div style="font-size:11px;color:var(--ks-text-muted)">${l.items.length} clip${l.items.length === 1 ? '' : 's'}</div>
          </div>
          ${createBtn}
          ${toggleBtn}
        </div>`;
      };
      return `<div style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">
          <strong style="color:var(--ks-gold-text);font-size:15px">👕 Looks del Avatar (${cards.filter(l => l.id !== '_none').length})</strong>
          <span style="font-size:12px;color:var(--ks-text-muted)">Cada look es una ropa distinta: los reels y las charlas usan clips de un solo look.</span>
          <button type="button" data-a="avatarLooksClassify" ${classifying ? 'disabled' : ''} style="margin-left:auto;${T.btnGhost};height:34px;padding:0 12px;font-size:12px;${classifying ? 'opacity:.55;cursor:wait' : ''}">${classifying ? '⏳ Ordenando looks…' : '🔄 Ordenar looks'}</button>
        </div>
        ${locsBar}
        ${errBox}
        <div class="ksd-mat" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,185px));gap:10px;justify-content:start">${cards.map(card).join('')}</div>
      </div>`;
    }
    const items = sortAvatarClips(open.items);
    const joinable = new Set(items.filter(u => u.cloneType !== 'complete').map(u => u.id));
    const picked = [...sel].filter(id => joinable.has(id));
    const others = cards.filter(l => l.id !== open.id && l.id !== '_none');
    const real = open.id !== '_none';
    const lookInv = getAvatarInventoryView(c, vids, open.id);
    const lookMini = `🪝${lookInv.counts.gancho} · 🔗${lookInv.counts.conector} · 👋${lookInv.counts.cierre}`;
    const lookTake = formatAvatarTake(lookInv.nextTake);
    return `<div style="display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
        <button type="button" data-a="avatarLookBack" style="${T.btnGhost};height:34px;padding:0 12px;font-size:12px">← Looks</button>
        <strong style="color:var(--ks-gold-text);font-size:15px">👕 ${esc(open.name)} (${items.length})</strong>
        <span style="padding:2px 9px;border-radius:999px;background:var(--ks-raised);color:${lookInv.balanced ? 'var(--ks-green-text)' : 'var(--ks-text-soft)'};font-size:11px;font-weight:700" title="${esc(lookInv.statusText)}">${lookMini}</span>
        ${real ? `<button type="button" data-a="avatarLookRename" data-id="${esc(open.id)}" style="${T.btnGhost};height:34px;padding:0 10px;font-size:12px">✏️ Renombrar</button>
        <button type="button" data-a="avatarLookToggle" data-id="${esc(open.id)}" data-disabled="${open.disabled ? '1' : '0'}" title="${open.disabled ? 'Volver a usar este look en los reels' : 'Restringir este look para que el Director no lo use'}" style="height:34px;padding:0 10px;border-radius:8px;border:1px solid ${open.disabled ? 'rgba(52,211,153,0.45)' : 'rgba(244,63,94,0.45)'};background:transparent;color:${open.disabled ? 'var(--ks-green-text)' : 'var(--ks-rose-text)'};font-size:12px;font-weight:700;cursor:pointer">${open.disabled ? '✅ Activar en reels' : '🚫 No usar en reels'}</button>` : ''}
        <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          ${real ? `<button type="button" data-a="avatarLookGenerate" data-id="${esc(open.id)}" title="Próxima tanda equilibrada en este look: ${esc(lookTake)}" style="${T.btnGrad};height:34px;padding:0 12px;font-size:12px">⚖️ Grabar equilibrado (${esc(lookTake)})</button>` : ''}
          <button type="button" data-a="cloneCompose" ${picked.length >= 2 ? '' : 'disabled'} style="${T.btnGhost};height:34px;padding:0 12px;font-size:12px;${picked.length >= 2 ? '' : 'opacity:.45;cursor:not-allowed'}">🎬 Unir elegidos (${picked.length})</button>
          ${others.length ? `<select id="ksdLookMoveTo" style="height:34px;padding:0 24px 0 8px;width:auto;border-radius:8px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-navy);color:var(--ks-text);font-size:12px">${others.map(l => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('')}</select>
          <button type="button" data-a="avatarLookMove" style="${T.btnGhost};height:34px;padding:0 10px;font-size:12px" title="Mueve las tomas de los clips elegidos a ese look">↪ Mover elegidos</button>` : ''}
        </div>
      </div>
      ${real ? '' : `<div style="font-size:12px;color:var(--ks-text-muted)">Estos clips todavía no tienen look. Tocá «← Looks» y «🔄 Ordenar looks», o elegilos y movelos a mano.</div>`}
      ${locsBar}
      ${errBox}
      <div class="ksd-mat" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,185px));gap:10px;justify-content:start">${items.map((u, i) => lookClipBox(u, i, sel, c)).join('')}</div>
    </div>`;
  }

  /** Popup con UN video (la carpeta Avatar): no abre la galería entera a pantalla completa. */
  function openVideoPopup(u) {
    const d = document.createElement('dialog');
    d.style.cssText = 'padding:0;border:0;background:transparent;max-width:none;max-height:none;width:100vw;height:100vh;';
    const caption = u.avatarPhrase || u.clonePhrase || String(u.avatarHook || '').replace(/\s*\|\s*/g, ' · ') || u.filename || '';
    d.innerHTML = `<div data-bg style="position:fixed;inset:0;background:rgba(0,0,0,0.72);display:flex;align-items:center;justify-content:center;padding:16px">
      <div style="width:min(420px,92vw);max-height:85vh;display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:16px;background:var(--ks-card);border:1px solid rgba(245,185,66,0.35)">
        <video src="${esc(u.url)}" controls autoplay playsinline style="width:100%;max-height:calc(85vh - 110px);border-radius:12px;background:#000"></video>
        ${caption ? `<div style="font-size:13px;line-height:1.4;color:var(--ks-text)">“${esc(caption)}”</div>` : ''}
        <button type="button" data-close style="${T.btnGhost};height:36px">✕ Cerrar</button>
      </div>
    </div>`;
    document.body.appendChild(d);
    const close = () => { const v = d.querySelector('video'); try { v?.pause(); v?.removeAttribute('src'); v?.load(); } catch {} if (d.open) d.close(); d.remove(); };
    d.querySelector('[data-close]').onclick = close;
    d.querySelector('[data-bg]').addEventListener('click', (e) => { if (e.target === e.currentTarget) close(); });
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    d.showModal();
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
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;font-weight:700;color:var(--ks-violet-text)">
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
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;font-weight:700;color:var(--ks-violet-text)">
        <span>🗣️ ${esc(label)}${esc(durText)}</span>
      </div>
      <div style="font-size:12px;line-height:1.35;color:var(--ks-text)">${phrase ? `“${esc(phrase)}”` : '<span style="color:var(--ks-text-muted)">Sin texto</span>'}</div>
      <button type="button" data-a="pick" data-id="${esc(u.id)}" style="height:28px;border-radius:8px;border:1px solid rgba(139,92,246,0.45);background:${picked ? '#7c3aed' : 'transparent'};color:${picked ? '#fff' : 'var(--ks-violet-text)'};font-size:11px;font-weight:700;cursor:pointer">${picked ? `#${order + 1} elegido para unir` : '+ Elegir para unir'}</button>
    </div>`;
  }

  // ── Charlas largas de MI clon: guion largo → se generan solas las frases que faltan → un video largo ──
  const cloneTalksCache = new Map(); // clientId -> { talks, error, loading, editId }
  const cloneSayCache = new Map(); // clientId -> { title, text, units, missingCount, takesNeeded, error } («Que tu clon diga…»)
  let cloneTalksTimer = null;
  async function loadCloneTalks(c, { quiet = false } = {}) {
    const entry = cloneTalksCache.get(c.id) || { talks: [], error: '', editId: '' };
    entry.loading = !quiet;
    cloneTalksCache.set(c.id, entry);
    try {
      const [r, auto] = await Promise.all([
        g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/talks`),
        g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/auto-talks`).catch(() => null)
      ]);
      if (!r?.success) throw new Error(r?.error || 'No se pudieron leer las charlas');
      entry.talks = r.talks || []; entry.error = '';
      entry.auto = auto?.success ? auto : null;
    } catch (err) {
      entry.error = /404|not found|no encontr/i.test(err.message) ? 'Las charlas largas corren en el puente de la PC: abrí el panel en la PC y, si recién se actualizó, reiniciá el puente (./reiniciar-servidor.sh).' : err.message;
    }
    entry.loading = false;
    const typing = ['ksdTalkTitle', 'ksdTalkScript', 'ksdCloneSayTitle', 'ksdCloneSayText'].includes(document.activeElement?.id);
    if (['folder_avatar', 'folder_mi_clon'].includes(S.matFolder) && S.clientId === c.id && !(quiet && typing)) renderScreen();
    clearTimeout(cloneTalksTimer);
    if (entry.talks.some(t => t.running)) {
      cloneTalksTimer = setTimeout(() => { if (['folder_avatar', 'folder_mi_clon'].includes(S.matFolder) && S.clientId === c.id) loadCloneTalks(c, { quiet: true }).then(() => g('loadOverview')?.(true)); }, 10000);
    }
  }
  function openCustomAutoTalkDialog(c, nextTopic = '') {
    const d = document.createElement('dialog');
    d.className = 'premium-dialog ksd-modal';
    d.setAttribute('aria-labelledby', 'ksdAutoTalkModalTitle');
    d.setAttribute('closedby', 'any');
    d.style.cssText = 'max-width:480px;width:92vw;padding:20px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(245,185,66,.35);border-radius:16px;';
    d.innerHTML = `<form method="dialog" style="display:flex;flex-direction:column;gap:12px;margin:0">
      <div style="display:flex;align-items:center;gap:8px">
        <h1 id="ksdAutoTalkModalTitle" class="ksd-h-serif" style="margin:0;font-size:20px;color:var(--ks-gold-text)">Crear charla con IA</h1>
        <button type="button" data-close-modal aria-label="Cerrar" style="${T.btnGhost};height:32px;padding:0 10px;margin-left:auto">✕</button>
      </div>
      <div style="font-size:12px;color:var(--ks-text-soft);line-height:1.45">Escribí el tema específico del que querés que hable la IA. Si lo dejás vacío, usa el próximo tema automático del nicho.</div>
      ${nextTopic ? `<div style="padding:8px 11px;border-radius:10px;background:var(--ks-raised);font-size:12px;color:var(--ks-text-soft)">Próximo tema sugerido: <strong style="color:var(--ks-text)">${esc(nextTopic)}</strong></div>` : ''}
      <label style="display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:700;color:var(--ks-text)">Tema específico (opcional)
        <input id="ksdAutoTalkTopicInput" type="text" maxlength="140" autofocus placeholder="${esc(nextTopic || 'Ej: El error que más clientes te hace perder')}" class="ksd-pill-input" style="width:100%;flex:none">
      </label>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
        <button type="button" data-close-modal style="${T.btnGhost};height:36px;padding:0 14px;border-radius:999px;font-size:12px;font-weight:600">Cancelar</button>
        <button type="submit" value="create" style="height:36px;padding:0 16px;border-radius:999px;border:0;background:linear-gradient(135deg,#7C5800,#b47d00);color:#fff;font-size:12px;font-weight:700;cursor:pointer">✨ Crear charla con IA</button>
      </div>
    </form>`;
    d.querySelectorAll('[data-close-modal]').forEach(btn => { btn.onclick = () => d.close('cancel'); });
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = d.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      d.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
      d.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) d.close(); });
    }
    d.addEventListener('close', async () => {
      const action = d.returnValue;
      const customTopic = String(d.querySelector('#ksdAutoTalkTopicInput')?.value || '').trim();
      d.returnValue = '';
      d.remove();
      if (action !== 'create') return;
      try {
        toast(customTopic ? `🤖 Escribiendo charla con IA sobre «${customTopic}»…` : '🤖 Escribiendo la charla del día con IA…');
        const payload = customTopic ? { runNow: true, topic: customTopic } : { runNow: true };
        const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/auto-talks`, { method: 'POST', body: JSON.stringify(payload) }, true);
        if (!r?.success) throw new Error(r?.error || 'No se pudo crear la charla');
        toast(r.review ? `📝 «${r.title || 'Charla'}»: ${r.message}` : `🎙️ «${r.title || 'Charla'}»: ${r.message || 'en marcha'}`);
      } catch (err) { toast(err.message); }
      loadCloneTalks(c);
    }, { once: true });
    document.body.appendChild(d);
    d.showModal();
  }
  const TALK_STATUS = { draft: ['Borrador', 'var(--ks-text-muted)'], review: ['👀 Para revisar', 'var(--ks-violet-text)'],generating: ['⏳ Generando frases', 'var(--ks-gold-text)'], composing: ['🎞️ Uniendo', 'var(--ks-gold-text)'], done: ['✅ Lista', 'var(--ks-green-text)'], error: ['⚠️ Se frenó', 'var(--ks-rose-text)'] };
  /** Estado del bot que crea una charla por día (activar, progreso del «vocabulario», hacer la de hoy). */
  function autoTalksBox(c, entry) {
    const a = entry?.auto;
    if (!a) return '';
    const cfg = a.autoTalks || {};
    const pct = Math.min(100, Math.round((a.vocabulary / (a.contextGoal || 150)) * 100));
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const running = (entry.talks || []).some(t => t.running);
    return `<div class="ksd-soft-box" style="display:flex;flex-direction:column;gap:8px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font-size:12px">
        <label style="display:inline-flex;align-items:center;gap:7px;cursor:pointer;font-weight:700;color:var(--ks-text)"><input id="ksdAutoTalks" type="checkbox"${cfg.enabled ? ' checked' : ''}> Charla diaria automática</label>
        <span style="padding:2px 9px;border-radius:999px;background:${cfg.enabled ? 'rgba(16,185,129,0.16)' : 'rgba(245,185,66,0.22)'};color:${cfg.enabled ? 'var(--ks-green-text)' : 'var(--ks-gold-text)'};font-size:11px;font-weight:700">${(entry.talks || []).some(t => t.status === 'review') ? 'Para revisar' : cfg.lastRunDay === todayKey ? 'Hoy lista' : cfg.enabled ? `Activa · ${a.hour} h` : 'Pausada'}</span>
      </div>
      <div style="font-size:12px;color:var(--ks-text-soft)">Próximo tema: <strong style="color:var(--ks-text)">${esc(a.nextTopic || '—')}</strong></div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
        <div style="flex:1;height:6px;border-radius:999px;background:rgba(var(--ks-ink-rgb),0.12);overflow:hidden"><div style="width:${Math.max(pct, 3)}%;height:100%;border-radius:999px;background:#DC1786"></div></div>
        <button type="button" data-a="cloneAutoTalkNow" data-next-topic="${esc(a.nextTopic || '')}" ${running ? 'disabled' : ''} style="flex:0 0 auto;height:30px;padding:0 12px;border-radius:999px;border:0;background:linear-gradient(135deg,#7C5800,#b47d00);color:#fff;font-size:12px;font-weight:700;cursor:pointer;${running ? 'opacity:.5;cursor:not-allowed' : ''}">✨ Crear charla con IA</button>
      </div>
      ${cfg.lastError ? `<div style="font-size:12px;color:var(--ks-rose-text)">Última vez: ${esc(cfg.lastError)}</div>` : ''}
    </div>`;
  }

  function renderCloneTalksSection(c) {
    const entry = cloneTalksCache.get(c.id);
    if (!entry) { loadCloneTalks(c); }
    const talks = (entry?.talks || []).filter(t => t.kind !== 'palabras');
    const editing = entry?.editId ? talks.find(t => t.id === entry.editId) : null;
    const draft = entry?.draft || { title: editing?.title || '', script: editing ? (editing.phrases || []).join('\n') : '', connectors: !editing };
    const vocab = entry?.auto?.vocabulary ?? 0;
    const goal = entry?.auto?.contextGoal ?? 150;
    const talkCard = (t) => {
      const [stLabel, stColor] = TALK_STATUS[t.status] || TALK_STATUS.draft;
      const cov = t.coverage || [];
      const withClip = cov.filter(x => x.uploadId).length;
      const missingItems = cov.filter(x => !x.uploadId && !x.repeat);
      const chips = cov.map(x => `<span title="${x.repeat ? 'Repetida: usa el mismo clip, no se graba de nuevo' : x.uploadId ? 'Ya tiene clip' : 'Se va a generar'}" style="padding:2px 8px;border-radius:999px;font-size:11px;border:1px ${x.uploadId ? 'solid rgba(16,185,129,0.4)' : x.repeat ? 'dotted rgba(139,92,246,0.35)' : 'dashed rgba(var(--ks-ink-rgb),0.3)'};color:${x.uploadId ? 'var(--ks-green-text)' : 'var(--ks-text-soft)'};background:var(--ks-card);${x.repeat && !x.uploadId ? 'opacity:.7' : ''}">${x.uploadId ? '✓ ' : x.repeat ? '↻ ' : ''}${esc(x.phrase)}</span>`).join('');
      const busy = t.running || t.status === 'generating' || t.status === 'composing';
      const review = t.status === 'review';
      const isErr = t.status === 'error';
      return `<div style="display:flex;flex-direction:column;gap:9px;padding:13px;border-radius:14px;background:${isErr ? 'rgba(201,75,96,0.08)' : 'var(--ks-raised)'};border:1px solid ${isErr ? 'rgba(201,75,96,0.28)' : 'rgba(var(--ks-ink-rgb),0.1)'}">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div style="min-width:0;flex:1">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
              <strong style="font-size:13px;color:var(--ks-text)">${esc(t.title)}</strong>
              <span style="padding:2px 8px;border-radius:999px;background:rgba(var(--ks-ink-rgb),0.08);font-size:11px;font-weight:700;color:${stColor}">${stLabel}</span>
            </div>
            <div style="font-size:11px;color:${isErr ? 'var(--ks-rose-text)' : 'var(--ks-text-muted)'};margin-top:2px">${withClip}/${(t.phrases || []).length} frases con clip${t.missingCount ? ` · faltan ${t.missingCount}` : ''}</div>
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
            ${t.video ? `<button type="button" data-a="cloneTalkToFabrica" data-talk="${esc(t.id)}" style="${T.btnGold};height:28px;padding:0 10px;font-size:11px;border-radius:999px">🎬 Fábrica</button><a href="${esc(t.video.url)}" target="_blank" rel="noopener" style="${T.btnGhost};height:28px;padding:0 10px;font-size:11px;border-radius:999px;display:inline-flex;align-items:center;text-decoration:none">▶ Ver</a>` : ''}
            <button type="button" data-a="cloneTalkRun" data-talk="${esc(t.id)}" ${busy ? 'disabled' : ''} style="height:28px;padding:0 12px;border-radius:999px;border:0;background:linear-gradient(135deg,#DC1786,#e11d89);color:#fff;font-size:11px;font-weight:700;cursor:pointer;${busy ? 'opacity:.5;cursor:not-allowed' : ''}">${review ? 'Confirmar' : t.video ? '↻ Rehacer' : t.missingCount ? 'Crear charla' : 'Unir charla'}</button>
            <button type="button" data-a="cloneTalkEdit" data-talk="${esc(t.id)}" ${busy ? 'disabled' : ''} title="Editar guion" style="width:28px;height:28px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.12);background:var(--ks-card);color:var(--ks-text-soft);font-size:11px;cursor:pointer">✏️</button>
            <button type="button" data-a="cloneTalkDelete" data-talk="${esc(t.id)}" ${busy ? 'disabled' : ''} title="Eliminar" style="width:28px;height:28px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.12);background:var(--ks-card);color:var(--ks-rose-text);font-size:11px;cursor:pointer">🗑</button>
          </div>
        </div>
        ${t.progress ? `<div style="font-size:12px;color:var(--ks-gold-text)">${esc(t.progress)}</div>` : ''}
        ${t.error ? `<div style="font-size:11px;color:var(--ks-rose-text)">${esc(t.error)}</div>` : ''}
        ${review ? `<div style="display:flex;flex-direction:column;gap:4px;padding:9px;border-radius:10px;background:rgba(139,92,246,0.08);border:1px solid rgba(139,92,246,0.3)">
          <span style="font-size:11px;font-weight:700;color:var(--ks-violet-text)">Leé el guion de corrido. Si está bien, tocá «Confirmar».</span>
          <span style="font-size:12px;line-height:1.45;color:var(--ks-text)">${esc((t.phrases || []).join(' '))}</span>
        </div>` : ''}
        <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center">
          ${withClip > 0 ? `<span style="padding:2px 9px;border-radius:999px;background:rgba(16,185,129,0.16);color:var(--ks-green-text);font-size:11px;font-weight:700">${withClip} frases listas</span>` : ''}
          ${missingItems.slice(0, 2).map(x => `<span style="padding:2px 8px;border-radius:999px;font-size:11px;border:1px dashed rgba(var(--ks-ink-rgb),0.3);color:var(--ks-text-soft);background:var(--ks-card)">${esc(x.phrase.length > 32 ? x.phrase.slice(0, 32) + '…' : x.phrase)}</span>`).join('')}
        </div>
        <details style="padding-top:6px;border-top:1px solid rgba(var(--ks-ink-rgb),0.08)">
          <summary style="cursor:pointer;font-size:11px;font-weight:600;color:var(--ks-text-muted);list-style:none">Ver las ${(t.phrases || []).length} frases</summary>
          <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px">${chips}</div>
        </details>
      </div>`;
    };
    return `<aside class="ksd-glass-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:7px">
          <h2 class="ksd-h-serif" style="font-size:20px">Charlas largas del Avatar</h2>
          <span style="padding:2px 8px;border-radius:999px;background:rgba(139,92,246,0.15);color:var(--ks-violet-text);font-size:10px;font-weight:700">BETA</span>
        </div>
        <span style="font-size:11px;font-weight:600;color:var(--ks-text-muted)">${vocab} / ${goal} frases</span>
      </div>
      <div style="font-size:12px;color:var(--ks-text-soft);line-height:1.45">Una charla diaria automática sobre un tema del nicho. Cada frase grabada queda suelta en esta carpeta para reutilizarse en próximos reels.</div>
      ${autoTalksBox(c, entry)}
      ${entry?.error ? `<div style="font-size:12px;color:var(--ks-rose-text)">${esc(entry.error)}</div>` : ''}
      ${entry?.loading && !talks.length ? '<div style="font-size:12px;color:var(--ks-text-muted)">Cargando charlas…</div>' : ''}
      ${talks.map(talkCard).join('')}
      <details${editing ? ' open' : ''} style="padding-top:6px;border-top:1px solid rgba(var(--ks-ink-rgb),0.08)">
        <summary style="cursor:pointer;font-size:12px;font-weight:700;color:var(--ks-magenta-text,#DC1786);list-style:none">+ Escribir charla a mano</summary>
        <div style="display:flex;flex-direction:column;gap:7px;margin-top:8px">
          <input id="ksdTalkTitle" type="text" maxlength="120" placeholder="Título (ej: 3 errores al vender por Instagram)" value="${esc(draft.title)}" class="ksd-pill-input" style="width:100%">
          <textarea id="ksdTalkScript" rows="4" placeholder="Escribí la charla: una idea por renglón o en párrafos." style="padding:9px 12px;border-radius:12px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-navy);color:var(--ks-text);font-size:12px;line-height:1.45;resize:vertical">${esc(draft.script)}</textarea>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:11px;color:var(--ks-text-soft)">
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer"><input id="ksdTalkConnectors" type="checkbox"${draft.connectors ? ' checked' : ''}> Intercalar conectores</label>
            <div style="margin-left:auto;display:flex;gap:6px">
              ${editing ? `<button type="button" data-a="cloneTalkCancelEdit" style="${T.btnGhost};height:30px;padding:0 10px;font-size:11px;border-radius:999px">Cancelar</button>` : ''}
              <button type="button" data-a="cloneTalkSave" style="height:30px;padding:0 12px;border-radius:999px;border:0;background:#DC1786;color:#fff;font-size:11px;font-weight:700;cursor:pointer">${editing ? 'Guardar cambios' : 'Guardar guion'}</button>
            </div>
          </div>
        </div>
      </details>
    </aside>`;
  }

  function renderMiClonFolderPanel(c, all, sel) {
    const cloneItems = sortCloneItems(all.filter(isCloneUpload));
    const cloneIdsSet = new Set(cloneItems.filter(u => u.cloneType !== 'complete').map(u => u.id));
    const selectedCloneIds = [...sel].filter(id => cloneIdsSet.has(id));
    const cfg = c.cloneConfig || {};
    // Usa siempre la foto del Avatar subida por el cliente
    const photo = c.avatarConfig?.photoUrl || picOf(c);
    const activePhrases = cloneActivePhrases(cfg);
    const usedKeys = new Set((cfg.usedPhrases || []).map(clonePhraseKey).filter(Boolean));
    const createdCount = activePhrases.filter(p => usedKeys.has(clonePhraseKey(p))).length;
    const remainingCount = activePhrases.length - createdCount;
    const keepBg = cfg.keepBackground !== false;
    const say = cloneSayCache.get(c.id) || {};
    const sayTalksEntry = cloneTalksCache.get(c.id);
    if (!sayTalksEntry) loadCloneTalks(c);
    const sayTalks = (sayTalksEntry?.talks || []).filter(t => t.kind === 'palabras');
    const sayChips = (say.units || []).map(u => `<span style="padding:2px 8px;border-radius:999px;font-size:11px;border:1px ${u.recorded ? 'solid rgba(16,185,129,0.45)' : 'dotted rgba(var(--ks-ink-rgb),0.35)'};color:${u.recorded ? 'var(--ks-green-text)' : 'var(--ks-text-soft)'};background:var(--ks-card)">${u.recorded ? '✓ ' : ''}${esc(u.text)}</span>`).join('');
    const sayTalkCard = (t) => {
      const [stLabel, stColor] = TALK_STATUS[t.status] || TALK_STATUS.draft;
      return `<div style="display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:12px;background:var(--ks-card);border:1px solid rgba(139,92,246,0.3)">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          <strong style="font-size:13px;color:var(--ks-text)">${esc(t.title || 'Video del clon')}</strong>
          <span style="font-size:11px;font-weight:700;color:${stColor}">${stLabel}</span>
          <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">
            ${t.video ? `<a href="${esc(t.video.url)}" target="_blank" rel="noopener" style="${T.btnGhost};height:30px;padding:0 10px;font-size:12px;display:inline-flex;align-items:center;text-decoration:none">▶ Ver</a>` : ''}
            <button type="button" data-a="cloneTalkRun" data-talk="${esc(t.id)}" ${t.running ? 'disabled' : ''} style="${T.btnGrad};height:30px;padding:0 10px;font-size:12px;${t.running ? 'opacity:.5;cursor:not-allowed' : ''}">${t.video ? '↻ Rehacer' : '🤖 Seguir'}</button>
            <button type="button" data-a="cloneTalkDelete" data-talk="${esc(t.id)}" style="${T.btnGhost};height:30px;padding:0 10px;font-size:12px;color:var(--ks-rose-text)">🗑</button>
          </div>
        </div>
        ${t.progress ? `<div style="font-size:12px;color:var(--ks-gold-text)">${esc(t.progress)}</div>` : ''}
        ${t.error ? `<div style="font-size:12px;color:var(--ks-rose-text)">${esc(t.error)}</div>` : ''}
      </div>`;
    };
    const saySection = `<aside class="ksd-glass-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <h2 class="ksd-h-serif" style="font-size:20px">Que tu clon diga…</h2>
        <span style="padding:2px 9px;border-radius:999px;background:rgba(139,92,246,0.15);color:var(--ks-violet-text);font-size:11px;font-weight:700">Palabras</span>
      </div>
      <div style="font-size:12px;color:var(--ks-text-soft);line-height:1.45">Escribí cualquier texto para que tu clon lo diga uniendo las palabras grabadas. Si falta alguna, la graba sola con remera blanca.</div>
      <input id="ksdCloneSayTitle" type="text" maxlength="120" placeholder="Título opcional (ej: Saludo de hoy)" value="${esc(say.title || '')}" class="ksd-pill-input" style="width:100%">
      <textarea id="ksdCloneSayText" rows="4" maxlength="600" placeholder="Escribí cualquier texto para que tu clon lo diga uniendo las palabras grabadas…" style="padding:10px 12px;border-radius:12px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-navy);color:var(--ks-text);font-size:13px;line-height:1.45;resize:vertical">${esc(say.text || '')}</textarea>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <button type="button" data-a="cloneSayPlan" style="height:34px;padding:0 13px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-raised);color:var(--ks-text);font-size:12px;font-weight:600;cursor:pointer">🔎 Ver qué falta</button>
        <button type="button" data-a="cloneSaySend" style="height:34px;padding:0 15px;border-radius:999px;border:0;background:linear-gradient(135deg,#DC1786,#e11d89);color:#fff;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(220,23,134,0.25)">🎬 Crear video</button>
      </div>
      ${say.error ? `<div style="font-size:12px;color:var(--ks-rose-text)">${esc(say.error)}</div>` : ''}
      ${(say.units || []).length ? `<div class="ksd-soft-box" style="display:flex;flex-direction:column;gap:6px">
        <div style="display:flex;flex-wrap:wrap;gap:5px">${sayChips}</div>
        <div style="font-size:12px;font-weight:700;color:${say.missingCount ? 'var(--ks-gold-text)' : 'var(--ks-green-text)'}">${say.missingCount ? `Faltan ${say.missingCount} palabras (${say.takesNeeded || 0} toma${(say.takesNeeded || 0) === 1 ? '' : 's'} de Gemini)` : 'Todo grabado: se une al instante'}</div>
      </div>` : ''}
      ${sayTalksEntry?.error ? `<div style="font-size:12px;color:var(--ks-rose-text)">${esc(sayTalksEntry.error)}</div>` : ''}
      ${sayTalks.map(sayTalkCard).join('')}
    </aside>`;

    const oldWordsCount = cloneItems.filter(u => u && u.cloneUnit === 'palabra' && !u.sharedWardrobe).length;
    return `
      <div class="ksd-bento-2col">
        <div class="ksd-bento-col">
          <section class="ksd-glass-card">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
              <div style="display:flex;align-items:center;gap:10px;min-width:0">
                <button type="button" data-a="closeFolder" title="Volver a Material" aria-label="Volver a Material" style="width:32px;height:32px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.12);background:var(--ks-raised);color:var(--ks-text-soft);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto">←</button>
                <div style="position:relative;width:44px;height:44px;border-radius:12px;background:var(--ks-raised);border:1px solid rgba(var(--ks-ink-rgb),0.14);flex:0 0 auto;display:flex;align-items:center;justify-content:center">
                  ${photo ? `<img src="${esc(photo)}" alt="Foto del Avatar" style="width:44px;height:44px;border-radius:12px;object-fit:cover">` : '<span style="font-size:20px">🧬</span>'}
                </div>
                <div style="min-width:0">
                  <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
                    <h2 class="ksd-h-serif" style="font-size:20px">MI clon</h2>
                    <span style="padding:2px 9px;border-radius:999px;background:var(--ks-raised);color:var(--ks-text);font-size:11px;font-weight:700">${cloneItems.length} clips</span>
                    <span style="padding:2px 9px;border-radius:999px;background:rgba(16,185,129,0.16);color:var(--ks-green-text);font-size:11px;font-weight:700">👕 Remera blanca</span>
                  </div>
                  <div style="font-size:12px;color:var(--ks-text-muted);margin-top:2px">6 palabras por toma · misma ropa y fondo limpio que el Avatar</div>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${!photo ? `<button type="button" data-a="openFolder" data-gid="folder_avatar" style="height:36px;padding:0 12px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-raised);color:var(--ks-text);font-size:12px;font-weight:600;cursor:pointer">📷 Foto en Avatar</button>` : ''}
                <button type="button" data-a="openFabrica" style="height:36px;padding:0 14px;border-radius:999px;border:0;background:linear-gradient(135deg,#DC1786,#e11d89);color:#fff;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 6px 18px rgba(220,23,134,0.28);white-space:nowrap">🎬 Abrir en Fábrica</button>
              </div>
            </div>
            <div class="ksd-soft-box" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
              <span style="font-size:11px;font-weight:700;color:var(--ks-text-muted);text-transform:uppercase;letter-spacing:.06em;padding:0 4px">Grabar</span>
              <button type="button" data-a="cloneGenerate" ${remainingCount > 0 ? '' : 'disabled'} style="height:34px;padding:0 14px;border-radius:999px;border:0;background:linear-gradient(135deg,#7C5800,#b47d00);color:#fff;font-size:12px;font-weight:700;cursor:pointer;${remainingCount > 0 ? '' : 'opacity:.5;cursor:not-allowed'}">✨ Grabar próximas 6 palabras</button>
              <button type="button" data-a="cloneCompose" ${selectedCloneIds.length >= 2 ? '' : 'disabled'} style="height:34px;padding:0 12px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-size:12px;font-weight:600;cursor:pointer;${selectedCloneIds.length >= 2 ? '' : 'opacity:.45;cursor:not-allowed'}">🎬 Unir elegidos (${selectedCloneIds.length})</button>
              ${oldWordsCount > 0 ? `<button type="button" data-a="cloneResetWardrobe" title="Archiva las palabras viejas grabadas sin remera blanca y las libera para regrabarlas con remera blanca y fondo limpio" style="height:34px;padding:0 12px;border-radius:999px;border:1px solid rgba(245,158,11,0.55);background:rgba(245,185,66,0.16);color:var(--ks-gold-text);font-size:12px;font-weight:700;cursor:pointer">👕 Regrabar ${oldWordsCount} viejas</button>` : ''}
            </div>
            <div class="ksd-grid-2">
              <div class="ksd-soft-box" style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                <div style="min-width:0">
                  <div style="font-size:11px;font-weight:600;color:var(--ks-text-muted)">Banco de palabras</div>
                  <div style="margin-top:2px"><span class="ksd-h-serif" style="font-size:20px">${remainingCount} libres</span> <span style="font-size:11px;color:var(--ks-text-muted)">/ ${activePhrases.length} · ${createdCount} grabadas</span></div>
                </div>
                <button type="button" data-a="clonePhrasesDialog" style="flex:0 0 auto;height:30px;padding:0 12px;border-radius:999px;border:1px solid rgba(220,23,134,0.28);background:rgba(220,23,134,0.1);color:var(--ks-magenta-text,#DC1786);font-size:12px;font-weight:700;cursor:pointer">Ver</button>
              </div>
              <details class="ksd-soft-box" style="font-size:12px;color:var(--ks-text-soft)">
                <summary style="cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:8px" title="Voz fija, idioma, unión y fondo">
                  <div>
                    <div style="font-size:11px;font-weight:600;color:var(--ks-text-muted)">Voz y unión</div>
                    <div style="font-size:13px;font-weight:700;color:var(--ks-text);margin-top:2px">${esc(avatarVoiceCode(c.id))}</div>
                  </div>
                  <span style="font-size:16px">⚙️</span>
                </summary>
                <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;padding-top:8px;border-top:1px solid rgba(var(--ks-ink-rgb),0.08)">
                  <label style="display:flex;flex-direction:column;gap:3px;flex:1;min-width:110px;font-size:11px">Estilo
                    <select id="ksdCloneVoice" class="ksd-select-box" style="height:32px">${Object.entries(AVATAR_VOICES).map(([k, l]) => `<option value="${k}"${(cfg.voiceStyle || 'natural') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
                  </label>
                  <label style="display:flex;flex-direction:column;gap:3px;flex:1;min-width:110px;font-size:11px">Idioma
                    <select id="ksdCloneLang" class="ksd-select-box" style="height:32px">${Object.entries(AVATAR_LANGS).map(([k, l]) => `<option value="${k}"${(cfg.language || 'es-AR') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
                  </label>
                  <label style="display:flex;flex-direction:column;gap:3px;width:100%;font-size:11px">Unión
                    <select id="ksdCloneJoinMode" class="ksd-select-box" style="height:32px">${Object.entries(CLONE_JOIN_MODES).map(([k, l]) => `<option value="${k}"${(cfg.joinMode || 'dinamico') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
                  </label>
                  <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-size:11px">
                    <input id="ksdCloneKeepBg" type="checkbox"${keepBg ? ' checked' : ''}>
                    Mantener fondo exacto (solo modo legado)
                  </label>
                </div>
              </details>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <input id="ksdCloneNewPhrase" type="text" placeholder="Agregar otra palabra o expresión (ej: ¿Viste?)" class="ksd-pill-input">
              <button type="button" data-a="cloneAddPhrase" style="flex:0 0 auto;height:38px;padding:0 16px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-raised);color:var(--ks-text);font-size:12px;font-weight:700;cursor:pointer">+ Palabra</button>
            </div>
          </section>
        </div>
        ${saySection}
      </div>
      ${cloneItems.length
        ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,185px));gap:10px;justify-content:start">${cloneItems.map((u, i) => cloneVideoBox(u, i, sel)).join('')}</div>`
        : `<div style="padding:28px 12px;text-align:center;border:1px dashed rgba(139,92,246,0.4);border-radius:14px;color:var(--ks-text-soft)">Todavía no hay clips en MI clon. Tocá «✨ Grabar próximas 6 palabras» para empezar con la foto del Avatar.</div>`}`;
  }

  function renderContenido(c) {
    const { all, list, counts, stateOf, sel } = matList(c);
    const avatarCount = all.filter(isAvatarUpload).length;
    const cloneCount = all.filter(isCloneUpload).length;
    const feedAll = all.filter(isFeedUpload);
    const storyAll = all.filter(isStoryUpload);
    const reelAll = all.filter(isReelUpload);
    const feedCount = feedAll.length;
    const storyCount = storyAll.length;
    const reelCount = reelAll.length;
    const chip = (k, l, n) => { const on = S.matFilter === k; return `<button type="button" data-a="matFilter" data-k="${k}" style="height:38px;padding:0 14px;border-radius:999px;${on ? 'border:0;background:rgba(245,185,66,0.14);color:var(--ks-gold-text);font-weight:700' : 'border:1px solid rgba(var(--ks-ink-rgb),0.12);background:transparent;color:var(--ks-text-soft)'}">${l}${n != null ? ' · ' + n : ''}</button>`; };
    const n = sel.size;
    let bodyHtml = '';
    let hasMore = false;
    let moreCount = 0;

    const folderItems = S.matFolder ? all.filter(u => u.groupId === S.matFolder && u.status !== 'trashed') : [];
    if (folderItems.length > 1 && folderItems.some(u => Number(u?.slideOrder) > 0 || /(\d{1,3})\.(?:png|jpe?g|webp)(?:\?|$)/i.test(String(u?.filename || '')))) {
      const orderOf = (u) => {
        const so = Number(u?.slideOrder);
        if (Number.isFinite(so) && so > 0) return so;
        const m = String(u?.filename || u?.url || '').match(/(\d{1,3})\.(?:png|jpe?g|webp)(?:\?|$)/i);
        return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
      };
      folderItems.sort((a, b) => orderOf(a) - orderOf(b));
    }
    let visibleGalleryItems = [];
    let visibleGalleryTitle = 'Material del cliente';
    const rawGalleryPool = all.filter(u => u.status !== 'trashed');
    if (S.matFolder === 'folder_avatar') {
      visibleGalleryItems = all.filter(u => isAvatarUpload(u) && u.status !== 'trashed');
      visibleGalleryTitle = 'Carpeta Avatar';
      bodyHtml = renderAvatarFolderPanel(c, all, sel);
    } else if (S.matFolder === 'folder_mi_clon') {
      visibleGalleryItems = all.filter(isCloneUpload);
      visibleGalleryTitle = 'MI clon';
      bodyHtml = renderMiClonFolderPanel(c, all, sel);
    } else if (S.matFolder === 'folder_feed') {
      const carousels = new Map();
      const looseFeed = [];
      feedAll.forEach(u => {
        if (u.groupId && !SPECIAL_FOLDERS.has(u.groupId)) {
          if (!carousels.has(u.groupId)) carousels.set(u.groupId, []);
          carousels.get(u.groupId).push(u);
        } else {
          looseFeed.push(u);
        }
      });
      visibleGalleryItems = feedAll;
      visibleGalleryTitle = 'Carpeta Feed';
      const feedLimit = Math.max(FEED_LOOSE_PAGE_SIZE, Number(S.feedLooseLimit) || FEED_LOOSE_PAGE_SIZE);
      const shownLooseFeed = looseFeed.slice(0, feedLimit);
      const feedRemaining = Math.max(0, looseFeed.length - shownLooseFeed.length);
      const nextBatch = Math.min(FEED_LOOSE_PAGE_SIZE, feedRemaining);
      const carCards = [...carousels.entries()].map(([gid, items], idx) => carouselFolderCard(gid, items, stateOf(items[0]), idx)).join('');
      const feedCards = shownLooseFeed.map((u, i) => matCell(u, i, sel, false, stateOf(u))).join('');
      const autoCfg = c.autoContentConfig || {};
      const autoCarOn = Boolean(autoCfg.autoCarouselsFromFeed);
      const autoCgptOn = Boolean(autoCfg.autoChatgptCarousels);
      const cgptSt = c.chatgptCarouselStatus || null;
      const nowMs = Date.now();
      const fmtBlockUntil = (iso) => {
        const d = new Date(iso);
        if (!Number.isFinite(d.getTime())) return '';
        const pad = n => String(n).padStart(2, '0');
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      };
      const cgptUntilMs = Date.parse(autoCfg.chatgptBlockedUntil || '');
      const cgptPaused = Number.isFinite(cgptUntilMs) && cgptUntilMs > nowMs;
      const cgptPauseLabel = cgptPaused ? (autoCfg.chatgptBlockedResetText || fmtBlockUntil(autoCfg.chatgptBlockedUntil)) : '';
      const metaUntilMs = Date.parse(autoCfg.metaBlockedUntil || '');
      const metaPaused = Number.isFinite(metaUntilMs) && metaUntilMs > nowMs;
      const metaPauseLabel = metaPaused ? (autoCfg.metaBlockedResetText || fmtBlockUntil(autoCfg.metaBlockedUntil)) : '';
      const cgptPauseBanner = [
        cgptPaused ? `<div style="padding:8px 12px;border-radius:10px;font-size:12px;background:rgba(245,185,66,0.14);border:1px solid rgba(245,185,66,0.4);color:var(--ks-text)">🛑 <strong>ChatGPT en pausa:</strong> alcanzó su límite de imágenes. No se enviarán más pedidos hasta <strong>${esc(cgptPauseLabel)}</strong>.</div>` : '',
        metaPaused ? `<div style="padding:8px 12px;border-radius:10px;font-size:12px;background:rgba(245,185,66,0.14);border:1px solid rgba(245,185,66,0.4);color:var(--ks-text)">🛑 <strong>Meta AI en pausa:</strong> alcanzó su límite de imágenes. No se enviarán más pedidos hasta <strong>${esc(metaPauseLabel)}</strong>.</div>` : ''
      ].filter(Boolean).join('');
      const cgptNote = cgptSt?.message
        ? `<div style="padding:8px 12px;border-radius:10px;font-size:12px;background:${cgptSt.state === 'needs_login' || cgptSt.state === 'limit' ? 'rgba(245,185,66,0.14)' : cgptSt.state === 'error' ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)'};border:1px solid ${cgptSt.state === 'needs_login' || cgptSt.state === 'limit' ? 'rgba(245,185,66,0.4)' : cgptSt.state === 'error' ? 'rgba(239,68,68,0.35)' : 'rgba(16,185,129,0.35)'};color:var(--ks-text)">${cgptSt.state === 'running' ? '⏳' : cgptSt.state === 'needs_login' ? '🔐' : cgptSt.state === 'limit' ? '🛑' : cgptSt.state === 'error' ? '⚠️' : '✅'} <strong>${cgptSt.provider === 'meta' ? 'Meta AI' : 'ChatGPT'}:</strong> ${esc(cgptSt.message)}</div>`
        : '';
      bodyHtml = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;border-radius:14px;background:rgba(59,130,246,0.08);border:1px solid rgba(59,130,246,0.3)">
          <button type="button" data-a="closeFolder" style="${T.btnGhost};height:36px;padding:0 12px">← Volver</button>
          <strong style="color:var(--ks-text);font-size:15px">⊞ Carpeta Feed</strong>
          <span style="color:var(--ks-text-muted);font-size:13px">(${carousels.size} carrusel${carousels.size === 1 ? '' : 'es'} · ${looseFeed.length} suelta${looseFeed.length === 1 ? '' : 's'})</span>
          <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <button type="button" data-a="toggleAutoContent" data-key="autoCarouselsFromFeed" title="Diseña automáticamente con texto editorial tus carpetas de fotos propias (no toca los de ChatGPT ni Meta AI)" style="height:36px;padding:0 12px;border-radius:999px;border:1px solid ${autoCarOn ? 'rgba(16,185,129,0.55)' : 'rgba(var(--ks-ink-rgb),0.18)'};background:${autoCarOn ? 'rgba(16,185,129,0.18)' : 'transparent'};color:${autoCarOn ? 'var(--ks-green-text)' : 'var(--ks-text-soft)'};font-size:12px;font-weight:700;cursor:pointer">${autoCarOn ? '🟢 Auto-Carruseles: ON' : '⏸ Auto-Carruseles: OFF'}</button>
            <button type="button" data-a="toggleAutoContent" data-key="autoChatgptCarousels" title="Genera carruseles automáticos por día con Meta AI. ChatGPT ya no se usa solo: queda el botón manual." style="height:36px;padding:0 12px;border-radius:999px;border:1px solid ${autoCgptOn ? 'rgba(139,92,246,0.55)' : 'rgba(var(--ks-ink-rgb),0.18)'};background:${autoCgptOn ? 'rgba(139,92,246,0.18)' : 'transparent'};color:${autoCgptOn ? 'var(--ks-violet-text)' : 'var(--ks-text-soft)'};font-size:12px;font-weight:700;cursor:pointer">${autoCgptOn ? '🟢 Auto-IA Meta: ON' : '⏸ Auto-IA Meta: OFF'}</button>
            <button type="button" data-a="chatgptGenerateCarousel" data-provider="chatgpt" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px${cgptPaused ? ';opacity:0.55' : ''}" title="${cgptPaused ? `En pausa por límite hasta ${esc(cgptPauseLabel)}` : 'Genera 1 hoja 2×2 en ChatGPT y la corta en 4 placas 1080×1350'}">${cgptPaused ? `⏸ ChatGPT (${esc(cgptPauseLabel)})` : '🎨 ChatGPT 4 placas'}</button>
            <button type="button" data-a="chatgptGenerateCarousel" data-provider="meta" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px${metaPaused ? ';opacity:0.55' : ''}" title="${metaPaused ? `En pausa por límite hasta ${esc(metaPauseLabel)}` : 'Genera 1 hoja 2×2 en Meta AI y la corta en 4 placas 1080×1350'}">${metaPaused ? `⏸ Meta AI (${esc(metaPauseLabel)})` : '✨ Meta AI 4 placas'}</button>
            <button type="button" data-a="autoGenerateCarousels" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px">✨ Armar carruseles ahora</button>
            <button type="button" data-a="factoryGenerateCarousel" title="La Fábrica arma un carrusel nuevo de 4 láminas (imágenes del nicho + texto editorial) sin ChatGPT ni Meta AI" style="${T.btnGold};height:36px;padding:0 12px;font-size:13px">🏭 Crear con la Fábrica</button>
            <button type="button" data-a="photos" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px">🧩 + Nuevo carrusel</button>
            <button type="button" data-a="uploadToFolder" data-cat="feed" style="${T.btnGrad};height:36px;padding:0 14px;font-size:13px">↑ Subir a Feed</button>
          </div>
        </div>
        ${cgptPauseBanner}
        ${cgptNote}
        <div style="display:flex;flex-direction:column;gap:8px">
          <div style="font-size:13px;font-weight:700;color:var(--ks-gold-text)">🧩 Carruseles (${carousels.size}) <span style="font-weight:400;color:var(--ks-text-muted)">· Cada subcarpeta es 1 carrusel</span></div>
          ${carCards
            ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,185px));gap:10px;justify-content:start">${carCards}</div>`
            : `<div style="padding:18px 12px;text-align:center;border:1px dashed rgba(245,185,66,0.32);border-radius:12px;color:var(--ks-text-muted);font-size:13px">Todavía no hay subcarpetas de carruseles. Tocá «🧩 + Nuevo carrusel» o agrupá fotos.</div>`}
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <div style="font-size:13px;font-weight:700;color:var(--ks-text-soft)">📷 Fotos y piezas de Feed (${looseFeed.length})${feedRemaining > 0 ? ` <span style="font-weight:400;color:var(--ks-text-muted)">· mostrando ${shownLooseFeed.length} de ${looseFeed.length}</span>` : ''}</div>
          ${feedCards
            ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,185px));gap:10px;justify-content:start">${feedCards}</div>`
            : `<div style="padding:20px 12px;text-align:center;border:1px dashed rgba(var(--ks-ink-rgb),0.14);border-radius:12px;color:var(--ks-text-muted);font-size:13px">No hay fotos sueltas en Feed todavía. Tocá «↑ Subir a Feed».</div>`}
          ${feedRemaining > 0 ? `<button type="button" data-a="feedLooseMore" style="${T.btnGhost};align-self:center;margin-top:4px">Ver ${nextBatch} más (${feedRemaining} restante${feedRemaining === 1 ? '' : 's'})</button>` : ''}
        </div>`;
    } else if (S.matFolder === 'folder_story') {
      visibleGalleryItems = storyAll;
      visibleGalleryTitle = 'Carpeta Historias';
      const stLimit = Math.max(FEED_LOOSE_PAGE_SIZE, Number(S.storyLimit) || FEED_LOOSE_PAGE_SIZE);
      const shownStories = storyAll.slice(0, stLimit);
      const stRemaining = Math.max(0, storyAll.length - shownStories.length);
      const stNextBatch = Math.min(FEED_LOOSE_PAGE_SIZE, stRemaining);
      const stCards = shownStories.map((u, i) => matCell(u, i, sel, false, stateOf(u))).join('');
      const autoStoryOn = Boolean((c.autoContentConfig || {}).autoDailyStories);
      bodyHtml = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;border-radius:14px;background:rgba(236,72,153,0.08);border:1px solid rgba(236,72,153,0.3)">
          <button type="button" data-a="closeFolder" style="${T.btnGhost};height:36px;padding:0 12px">← Volver</button>
          <strong style="color:var(--ks-text);font-size:15px">◎ Carpeta Historias</strong>
          <span style="color:var(--ks-text-muted);font-size:13px">(${storyAll.length} archivo${storyAll.length === 1 ? '' : 's'}${stRemaining > 0 ? ` · mostrando ${shownStories.length}` : ''})</span>
          <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <button type="button" data-a="toggleAutoContent" data-key="autoDailyStories" title="Genera y programa Historias diarias alternando frases limpias y fotos de Pexels/Pixabay, publicadas directo por API oficial" style="height:36px;padding:0 12px;border-radius:999px;border:1px solid ${autoStoryOn ? 'rgba(16,185,129,0.55)' : 'rgba(var(--ks-ink-rgb),0.18)'};background:${autoStoryOn ? 'rgba(16,185,129,0.18)' : 'transparent'};color:${autoStoryOn ? 'var(--ks-green-text)' : 'var(--ks-text-soft)'};font-size:12px;font-weight:700;cursor:pointer">${autoStoryOn ? '🟢 Auto-Historias: ON' : '⏸ Auto-Historias: OFF'}</button>
            <button type="button" data-a="autoGenerateStories" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px">✨ Generar Historias de hoy</button>
            <button type="button" data-a="factoryRequestStories" title="La Fábrica crea las historias que pidas y las programa en horarios libres" style="${T.btnGold};height:36px;padding:0 12px;font-size:13px">🏭 Pedir a la Fábrica</button>
            <button type="button" data-a="uploadToFolder" data-cat="story" style="${T.btnGrad};height:36px;padding:0 14px;font-size:13px">↑ Subir a Historias</button>
          </div>
        </div>
        ${stCards
          ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,185px));gap:10px;justify-content:start">${stCards}</div>`
          : `<div style="padding:28px 12px;text-align:center;border:1px dashed rgba(236,72,153,0.35);border-radius:14px;color:var(--ks-text-muted);font-size:13px">Todavía no hay material en Historias. Activá «Auto-Historias», tocá «✨ Generar Historias de hoy» o subí archivos con «↑ Subir a Historias».</div>`}
        ${stRemaining > 0 ? `<button type="button" data-a="storyMore" style="${T.btnGhost};align-self:center;margin-top:4px">Ver ${stNextBatch} más (${stRemaining} restante${stRemaining === 1 ? '' : 's'})</button>` : ''}`;
    } else if (S.matFolder === 'folder_reel') {
      visibleGalleryItems = reelAll;
      visibleGalleryTitle = 'Carpeta Reels';
      const rlLimit = Math.max(FEED_LOOSE_PAGE_SIZE, Number(S.reelLimit) || FEED_LOOSE_PAGE_SIZE);
      const shownReels = reelAll.slice(0, rlLimit);
      const rlRemaining = Math.max(0, reelAll.length - shownReels.length);
      const rlNextBatch = Math.min(FEED_LOOSE_PAGE_SIZE, rlRemaining);
      const rlCards = shownReels.map((u, i) => matCell(u, i, sel, false, stateOf(u))).join('');
      const autoReelOn = (c.autoContentConfig?.useClientReelsFolder !== false);
      bodyHtml = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;border-radius:14px;background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.3)">
          <button type="button" data-a="closeFolder" style="${T.btnGhost};height:36px;padding:0 12px">← Volver</button>
          <strong style="color:var(--ks-text);font-size:15px">▶ Carpeta Reels</strong>
          <span style="color:var(--ks-text-muted);font-size:13px">(${reelAll.length} archivo${reelAll.length === 1 ? '' : 's'}${rlRemaining > 0 ? ` · mostrando ${shownReels.length}` : ''})</span>
          <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <button type="button" data-a="toggleAutoContent" data-key="useClientReelsFolder" style="height:36px;padding:0 12px;border-radius:999px;border:1px solid ${autoReelOn ? 'rgba(16,185,129,0.55)' : 'rgba(var(--ks-ink-rgb),0.18)'};background:${autoReelOn ? 'rgba(16,185,129,0.18)' : 'transparent'};color:${autoReelOn ? 'var(--ks-green-text)' : 'var(--ks-text-soft)'};font-size:12px;font-weight:700;cursor:pointer">${autoReelOn ? '🟢 Auto-Reels: ON' : '⏸ Auto-Reels: OFF'}</button>
            <button type="button" data-a="factoryRequestReels" title="Manda a la cola de la Fábrica los reels que pidas (video de avatar o de stock del nicho + guion con IA)" style="${T.btnGold};height:36px;padding:0 12px;font-size:13px">🏭 Pedir a la Fábrica</button>
            <button type="button" data-a="uploadToFolder" data-cat="reel" style="${T.btnGrad};height:36px;padding:0 14px;font-size:13px">↑ Subir a Reels</button>
          </div>
        </div>
        ${rlCards
          ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,185px));gap:10px;justify-content:start">${rlCards}</div>`
          : `<div style="padding:28px 12px;text-align:center;border:1px dashed rgba(16,185,129,0.35);border-radius:14px;color:var(--ks-text-muted);font-size:13px">Todavía no hay videos en Reels. Subí material exclusivo para reels con «↑ Subir a Reels».</div>`}
        ${rlRemaining > 0 ? `<button type="button" data-a="reelMore" style="${T.btnGhost};align-self:center;margin-top:4px">Ver ${rlNextBatch} más (${rlRemaining} restante${rlRemaining === 1 ? '' : 's'})</button>` : ''}`;
    } else if (S.matFolder && folderItems.length) {
      const fName = folderItems[0].groupName || `Carrusel ${folderItems.length} fotos`;
      const fInfo = stateOf(folderItems[0]);
      visibleGalleryItems = folderItems;
      visibleGalleryTitle = fName;
      const fiLimit = Math.max(FEED_LOOSE_PAGE_SIZE, Number(S.folderItemsLimit) || FEED_LOOSE_PAGE_SIZE);
      const shownFolderItems = folderItems.slice(0, fiLimit);
      const fiRemaining = Math.max(0, folderItems.length - shownFolderItems.length);
      const fiNextBatch = Math.min(FEED_LOOSE_PAGE_SIZE, fiRemaining);
      bodyHtml = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;border-radius:14px;background:rgba(245,185,66,0.08);border:1px solid rgba(245,185,66,0.3)">
          <button type="button" data-a="closeFolder" style="${T.btnGhost};height:36px;padding:0 12px">← Volver</button>
          <strong style="color:var(--ks-gold-text);font-size:15px">🧩 ${esc(fName)}</strong>
          <span style="color:var(--ks-text-muted);font-size:13px">(${folderItems.length} fotos${fiRemaining > 0 ? ` · mostrando ${shownFolderItems.length}` : ''})</span>
          <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" data-a="autoGenerateCarousels" data-gid="${esc(S.matFolder)}" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px">✨ Armar con IA</button>
            <button type="button" data-a="carRename" data-gid="${esc(S.matFolder)}" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px">✏️ Cambiar nombre</button>
            <button type="button" data-a="carAdd" data-gid="${esc(S.matFolder)}" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px">+ Agregar fotos</button>
            <button type="button" data-a="carDelete" data-gid="${esc(S.matFolder)}" style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px;color:var(--ks-rose-text);border-color:rgba(251,113,133,.42)">🗑️ Eliminar carrusel</button>
            <button type="button" data-a="carPublish" data-gid="${esc(S.matFolder)}" style="${T.btnGrad};height:36px;padding:0 14px;font-size:13px">${fInfo.state === 'available' ? '🚀 Publicar / Programar' : '🚀 Volver a usar'}</button>
          </div>
        </div>
        <div class="ksd-mat" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,185px));gap:10px;justify-content:start">${shownFolderItems.map((u, i) => matCell(u, i, sel, true, stateOf(u))).join('')}</div>
        ${fiRemaining > 0 ? `<button type="button" data-a="folderItemsMore" style="${T.btnGhost};align-self:center;margin-top:4px">Ver ${fiNextBatch} más (${fiRemaining} restante${fiRemaining === 1 ? '' : 's'})</button>` : ''}`;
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
      visibleGalleryItems = loose;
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
      const avatarCover = pickLatestFolderCover(all.filter(isAvatarUpload));
      const cloneCover = pickLatestFolderCover(all.filter(isCloneUpload));
      const fallbackAvatarSrc = normalizeAdminMediaUrl(c.avatarConfig?.photoUrl || picOf(c));
      const avatarCardMedia = avatarCover
        ? uploadCoverMedia(avatarCover, 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.85', '🧑', '', false)
        : (fallbackAvatarSrc ? `<img src="${esc(fallbackAvatarSrc)}" alt="Avatar" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.75" onerror="window.karenAdminImgError(this, '', '', '🧑', '')">` : `<span style="font-size:44px">🧑</span>`);
      const cloneCardMedia = cloneCover
        ? uploadCoverMedia(cloneCover, 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.85', '🧬', '', false)
        : (fallbackAvatarSrc ? `<img src="${esc(fallbackAvatarSrc)}" alt="MI clon" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.78" onerror="window.karenAdminImgError(this, '', '', '🧬', '')">` : `<span style="font-size:44px">🧬</span>`);
      const avatarFolderCard = (S.matFilter === 'available' || S.matFilter === 'video') ? `
        <div data-a="openFolder" data-gid="folder_avatar" style="border-radius:14px;background:linear-gradient(135deg,rgba(245,185,66,0.16),var(--ks-card));border:1px solid rgba(245,185,66,0.5);overflow:hidden;display:flex;flex-direction:column;cursor:pointer">
          <div style="aspect-ratio:1/1;background:#131b3a;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden">
            ${avatarCardMedia}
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
            ${cloneCardMedia}
            <span style="position:absolute;top:8px;left:8px;padding:3px 8px;border-radius:8px;background:rgba(var(--ks-ground-rgb),0.88);color:var(--ks-violet-text);font-size:11px;font-weight:700;z-index:2">🧬 MI clon · ${cloneCount}</span>
          </div>
          <div style="padding:8px 10px;display:flex;align-items:center;justify-content:space-between;gap:6px">
            <div style="font-size:12px;font-weight:700;color:var(--ks-violet-text)">Videos propios completos</div>
            <span style="font-size:11px;color:var(--ks-text-soft)">🎬 Guion</span>
          </div>
        </div>` : '';
      const fixedCatCard = (gid, icon, title, subtitle, count, rgb, items) => {
        if (S.matFilter !== 'available') return '';
        const cover = pickLatestFolderCover(items);
        const coverMedia = cover ? uploadCoverMedia(cover, 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover', icon, '', true) : '';
        return `
        <div data-a="openFolder" data-gid="${gid}" style="border-radius:14px;background:linear-gradient(135deg,rgba(${rgb},0.16),var(--ks-card));border:1px solid rgba(${rgb},0.45);overflow:hidden;display:flex;flex-direction:column;cursor:pointer">
          <div style="aspect-ratio:4/3;background:rgba(${rgb},0.12);position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden">
            ${coverMedia ? `${coverMedia}<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(4,7,18,0.42) 0%,rgba(4,7,18,0.04) 48%,rgba(4,7,18,0.22) 100%);pointer-events:none"></div>` : `<span style="font-size:32px">${icon}</span>`}
            <span style="position:absolute;top:7px;left:7px;padding:2px 7px;border-radius:7px;background:rgba(var(--ks-ground-rgb),0.88);color:var(--ks-text);font-size:10.5px;font-weight:700;z-index:2">${icon} ${title} · ${count}</span>
          </div>
          <div style="padding:7px 9px;display:flex;align-items:center;justify-content:space-between;gap:4px">
            <div style="font-size:11.5px;font-weight:700;color:var(--ks-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${subtitle}</div>
            <span style="font-size:11px;color:var(--ks-text-soft)">→</span>
          </div>
        </div>`;
      };
      const feedFolderCard = fixedCatCard('folder_feed', '⊞', 'Feed', 'Fotos y Carruseles', feedCount, '59,130,246', feedAll);
      const storyFolderCard = fixedCatCard('folder_story', '◎', 'Historias', 'Material de historias', storyCount, '236,72,153', storyAll);
      const reelFolderCard = fixedCatCard('folder_reel', '▶', 'Reels', 'Videos para reels', reelCount, '16,185,129', reelAll);
      bodyHtml = (feedFolderCard || storyFolderCard || reelFolderCard || folderCards || looseCards)
        ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,185px));gap:10px;justify-content:start">${feedFolderCard}${storyFolderCard}${reelFolderCard}${folderCards}${looseCards}</div>`
        : `<div style="padding:34px 12px;text-align:center;border:1px dashed rgba(var(--ks-ink-rgb),0.12);border-radius:14px;color:var(--ks-text-muted)">${emptyMsg}</div>`;
    }
    S.visibleGalleryItems = visibleGalleryItems;
    S.visibleGalleryAll = (SPECIAL_FOLDERS.has(S.matFolder) || (S.matFolder && folderItems.length)) ? visibleGalleryItems : rawGalleryPool;
    S.visibleGalleryTitle = visibleGalleryTitle;
    S.visibleGalleryInFolder = Boolean(S.matFolder);

    const pillBase = 'height:32px;padding:0 12px;border-radius:999px;border:0;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;flex:0 0 auto;';
    const navChip = (k, l, n) => {
      const on = !S.matFolder && S.matFilter === k;
      return `<button type="button" data-a="matFilter" data-k="${k}" style="${pillBase}${on ? 'background:rgba(245,185,66,0.22);color:var(--ks-gold-text);font-weight:700;box-shadow:0 1px 3px rgba(0,0,0,0.08)' : 'background:transparent;color:var(--ks-text-soft)'}">${l}${n != null ? ' · ' + n : ''}</button>`;
    };
    const folderPill = (gid, label, rgb) => {
      const on = S.matFolder === gid;
      return `<button type="button" data-a="openFolder" data-gid="${gid}" style="${pillBase}${on ? `background:rgba(${rgb},0.26);border:1px solid rgba(${rgb},0.5);color:var(--ks-text);font-weight:700;box-shadow:0 1px 3px rgba(0,0,0,0.08)` : 'background:transparent;color:var(--ks-text-soft)'}">${label}</button>`;
    };
    const avOn = S.matFolder === 'folder_avatar';
    const clOn = S.matFolder === 'folder_mi_clon';
    const prodCfg = c.autoContentConfig || {};
    const activeProdMode = ['client_as_is', 'client_to_factory', 'factory_full'].includes(prodCfg.productionMode)
      ? prodCfg.productionMode
      : ((prodCfg.autoAvatarDaily || prodCfg.autoFactoryReels || prodCfg.autoChatgptCarousels || prodCfg.autoDailyStories || prodCfg.autoCloudflareImages || prodCfg.autoCartoonFlow) && prodCfg.useClientReelsFolder === false
        ? 'factory_full'
        : (prodCfg.useClientReelsFolder !== false ? 'client_to_factory' : 'client_as_is'));
    const modeChip = (m, label, title) => {
      const on = activeProdMode === m;
      return `<button type="button" data-a="setProductionMode" data-mode="${m}" title="${esc(title)}" style="height:30px;padding:0 11px;border-radius:999px;border:1px solid ${on ? 'rgba(16,185,129,0.6)' : 'rgba(var(--ks-ink-rgb),0.14)'};background:${on ? 'rgba(16,185,129,0.18)' : 'transparent'};color:${on ? 'var(--ks-green-text)' : 'var(--ks-text-soft)'};font-size:11.5px;font-weight:${on ? '700' : '600'};cursor:pointer;white-space:nowrap">${label}</button>`;
    };
    const prodModeBar = `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:9px 12px;border-radius:14px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.1)">
      <span style="font-size:12px;font-weight:700;color:var(--ks-text);margin-right:4px">🎬 Modo de producción:</span>
      ${modeChip('client_as_is', '📤 Usar tal cual', 'Publica el material que sube el cliente tal cual lo envía.')}
      ${modeChip('client_to_factory', '✨ Material → Fábrica', 'Usa las fotos y videos del cliente para generar Reels y Carruseles.')}
      ${modeChip('factory_full', '🏭 100% Fábrica orgánica', 'Genera todo con nuestra fábrica (avatares, guiones, reels, carruseles, historias, imágenes y Flow) sin tocar lo que sube el cliente.')}
    </div>`;
    const iconCircle = 'width:36px;height:36px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-size:14px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;box-shadow:0 1px 3px rgba(0,0,0,0.06)';
    return `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 24px 28px;display:flex;flex-direction:column;gap:16px">
      <section aria-label="Material" style="width:100%;min-width:0;display:flex;flex-direction:column;gap:16px">
        ${prodModeBar}
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
          <div style="display:flex;align-items:center;gap:4px;overflow-x:auto;border-radius:999px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.1);padding:4px;box-shadow:0 2px 8px rgba(11,28,48,0.06);max-width:100%">
            ${navChip('available', 'Material', counts.available)}${folderPill('folder_feed', `Feed · ${feedCount}`, '59,130,246')}${folderPill('folder_story', `Historias · ${storyCount}`, '236,72,153')}${folderPill('folder_reel', `Reels · ${reelCount}`, '16,185,129')}${navChip('photo', 'Fotos')}${navChip('video', 'Videos')}${navChip('scheduled', 'Programados', counts.scheduled)}${navChip('published', 'Publicados', counts.published)}${navChip('trashed', 'Papelera', counts.trashed)}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex:0 0 auto">
            <button type="button" data-a="openGallery" ${S.visibleGalleryAll.length ? '' : 'disabled'} title="Vista Galería" aria-label="Vista Galería" style="${iconCircle};${S.visibleGalleryAll.length ? '' : 'opacity:.45;cursor:not-allowed'}">⊞</button>
            <button type="button" data-a="photos" title="Carrusel de fotos" aria-label="Carrusel de fotos" style="${iconCircle}">🖼</button>
            <button type="button" data-a="click" data-id="adminGPhotosMediaBtn" title="Google Photos" aria-label="Google Photos" style="${iconCircle}">☁</button>
            <button type="button" data-a="click" data-id="adminUploadMediaBtn" style="height:36px;padding:0 14px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 1px 3px rgba(0,0,0,0.06)">↑ Subir</button>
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
    </main>`;
  }

  // Calendario del mes
  const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const COLORS = { pub: ['rgba(16,185,129,0.16)', 'var(--ks-green-text)'], prog: ['rgba(245,185,66,0.16)', 'var(--ks-gold-text)'], ok: ['rgba(225,29,137,0.2)', 'var(--ks-pink-text)'] };
  const kindOf = (p) => p.status === 'published' ? 'pub' : p.status === 'pending_approval' ? 'ok' : 'prog';
  const COUNTED = ['scheduled', 'pending_publish', 'published', 'pending_approval'];
  const CAL_VISIBLE = new Set(['published', 'scheduled', 'pending_publish', 'pending_approval', 'publishing']);
  const PLACEHOLDER_TITLE_RE = /^(\.\.\.|…|primera frase (natural|gancho)|sin t[íi]tulo|publicaci[oó]n|(photo|img|image|video|clip|reel)[_-]?\d[\w.-]*)$/i;
  function postDisplayTitle(p) {
    const cands = [
      p?.title,
      p?.carouselSlides?.[0]?.headline,
      p?.hook,
      String(p?.caption || '').split('\n').map(l => l.trim()).find(Boolean)
    ];
    for (const raw of cands) {
      const s = String(raw || '').replace(/\s+/g, ' ').trim();
      if (s && s.length > 2 && !PLACEHOLDER_TITLE_RE.test(s)) return s;
    }
    return '';
  }
  function findDayOverlapIds(posts) {
    const overlapIds = new Set();
    const timed = posts
      .map(p => ({ p, ts: Date.parse(postDate(p)) }))
      .filter(x => Number.isFinite(x.ts));
    for (let i = 0; i < timed.length; i++) {
      for (let j = i + 1; j < timed.length; j++) {
        const a = timed[i], b = timed[j];
        const diffMin = Math.abs(a.ts - b.ts) / 60_000;
        const aFR = a.p.type !== 'story', bFR = b.p.type !== 'story';
        const minGap = (aFR && bFR) ? 90 : 30;
        if (diffMin < minGap) {
          overlapIds.add(String(a.p.id));
          overlapIds.add(String(b.p.id));
        }
      }
    }
    return overlapIds;
  }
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
      <span style="${T.muted};font-size:12px">Ritmo rotativo por crecimiento: el agente alterna días, formatos y horarios (mañana, mediodía, tarde y noche) sin saturar la cuenta.</span></div>`;
  }
  function renderCalendario(c) {
    const first = new Date(S.calY, S.calM, 1), lead = (first.getDay() + 6) % 7;
    const dim = new Date(S.calY, S.calM + 1, 0).getDate();
    const total = Math.ceil((lead + dim) / 7) * 7, today = todayStr();
    const visiblePosts = (c.posts || []).filter(p => p && CAL_VISIBLE.has(p.status));
    const byDay = {};
    visiblePosts.forEach(p => { const d = dayOf(postDate(p)); if (d) (byDay[d] = byDay[d] || []).push(p); });
    const sel = S.calDay || today;
    let cells = '';
    for (let i = 0; i < total; i++) {
      const n = i - lead + 1, inMonth = n >= 1 && n <= dim;
      if (!inMonth) { cells += `<div style="min-height:84px;padding:8px;border-radius:10px;box-sizing:border-box;border:1px solid rgba(var(--ks-ink-rgb),0.05)" class="ksd-cal-cell"></div>`; continue; }
      const ds = `${S.calY}-${pad(S.calM + 1)}-${pad(n)}`, ps = (byDay[ds] || []).slice().sort((a, b) => String(postDate(a)).localeCompare(String(postDate(b))));
      const isToday = ds === today, isSel = ds === sel;
      // Día cargado: más de 2 fotos/reels el mismo día (las historias no cuentan) le quita alcance a la cuenta
      const heavy = ps.filter(p => p.type !== 'story' && COUNTED.includes(p.status)).length > 2;
      const dayOverlaps = findDayOverlapIds(ps);
      const hasOverlap = dayOverlaps.size > 0;
      const cellTitle = hasOverlap
        ? 'Atención: hay publicaciones con horario muy junto o encimado'
        : heavy ? 'Día cargado: más de 2 publicaciones de feed/reel'
        : 'Clic para ver las publicaciones del día · Soltá acá para mover una publicación';
      cells += `<div data-a="calDay" data-d="${ds}" class="ksd-cal-cell" ondragover="event.preventDefault();this.classList.add('drag-over')" ondragleave="this.classList.remove('drag-over')" ondrop="event.preventDefault();this.classList.remove('drag-over');window.handleCalendarDrop?.(event,'${ds}')" title="${cellTitle}" style="min-height:88px;padding:8px;border-radius:10px;box-sizing:border-box;display:flex;flex-direction:column;gap:5px;background:var(--ks-navy);cursor:pointer;border:1px solid ${heavy ? '#fb7185' : hasOverlap ? '#f59e0b' : isToday || isSel ? '#f5b942' : 'rgba(var(--ks-ink-rgb),0.05)'}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:4px"><span style="font-size:12px;color:${isToday ? 'var(--ks-gold-text)' : 'var(--ks-text-soft)'};font-weight:700">${n}</span>${hasOverlap ? `<span title="Hay horarios encimados este día" style="font-size:10px;font-weight:800;color:#b45309;background:rgba(245,158,11,0.2);padding:1px 5px;border-radius:999px">⚠ ${dayOverlaps.size}</span>` : ''}</div>
        ${ps.slice(0, 2).map(p => { const [bg, fg] = COLORS[kindOf(p)]; const drag = p.status !== 'published'; const shortT = postDisplayTitle(p).slice(0, 18); const chipTxt = shortT ? `${typeLabel(p)} · ${shortT}` : typeLabel(p); return `<div ${drag ? `draggable="true" ondragstart="event.dataTransfer.setData('text/plain',this.dataset.postId);window._ksDraggingPostId=this.dataset.postId"` : ''} data-post-id="${esc(p.id)}" onclick="event.stopPropagation();window.openPendingPreviewModal?.(this.dataset.postId)" title="${esc((postDisplayTitle(p) || typeLabel(p)).slice(0, 90))}${drag ? ' · Arrastrá a otro día para mover' : ''}" style="padding:3px 6px;border-radius:6px;font-size:11px;font-weight:700;background:${bg};color:${fg};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:${drag ? 'grab' : 'pointer'}">${esc(chipTxt)}</div>`; }).join('')}
        ${ps.length > 2 ? `<div style="font-size:11px;color:var(--ks-text-muted);font-weight:700">+${ps.length - 2} más</div>` : ''}</div>`;
    }
    const dayPosts = (byDay[sel] || []).slice().sort((a, b) => String(postDate(a)).localeCompare(String(postDate(b))));
    const dayOverlapIds = findDayOverlapIds(dayPosts);
    const sd = new Date(sel + 'T12:00:00');
    const dayTitle = sd.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' }).replace(/^./, m => m.toUpperCase());
    const noDate = visiblePosts.filter(p => ['pending_approval', 'pending_publish', 'scheduled'].includes(p.status) && !p.scheduledAt);
    S.lastNoDateIds = noDate.map(p => String(p.id));
    for (const id of [...S.pendingSel]) {
      if (!S.lastNoDateIds.includes(id)) S.pendingSel.delete(id);
    }
    const legend = (col, l) => `<span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${col}"></span> ${l}</span>`;
    return `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 32px 28px;display:flex;flex-direction:column;gap:18px">
      <div style="display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start">
        <section aria-label="Calendario del mes" style="${T.card};flex:999 1 640px;min-width:0;padding:18px;gap:12px">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h1 style="margin:0;font-family:'Playfair Display',serif;font-size:24px">${MONTHS[S.calM]}${S.calY !== new Date().getFullYear() ? ' ' + S.calY : ''}</h1>
            <button type="button" data-a="calMonth" data-d="-1" aria-label="Mes anterior" style="width:40px;height:40px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.12);background:transparent;color:var(--ks-text)">‹</button>
            <button type="button" data-a="calMonth" data-d="1" aria-label="Mes siguiente" style="width:40px;height:40px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.12);background:transparent;color:var(--ks-text)">›</button>
            <button type="button" data-a="optimizeCalendar" data-cid="${esc(c.id)}" style="${T.btnGold};height:36px;padding:0 14px;display:inline-flex;align-items:center;gap:6px" title="El agente separa horarios encimados y ordena los temas del calendario">✨ Ordenar calendario</button>
            <div style="margin-left:auto;display:flex;gap:12px;font-size:12px;color:var(--ks-text-soft);flex-wrap:wrap">${legend('#10b981', 'Publicado')}${legend('#f5b942', 'Programado')}${legend('#e11d89', 'Para aprobar')}</div>
          </div>
          ${quotaStrip(c)}
          <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;font-size:12px;color:var(--ks-text-muted);text-align:center;font-weight:700">${['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'].map(d => `<div>${d}</div>`).join('')}</div>
          <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px">${cells}</div>
        </section>
        <aside class="ksd-phone" style="flex:1 1 330px;max-width:360px;min-width:0;display:flex;flex-direction:column;gap:14px">
          <div style="${T.card};padding:18px;border:1px solid rgba(245,185,66,0.22)">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <h2 style="${T.h2}">${esc(dayTitle)}</h2>
              ${dayOverlapIds.size ? `<span style="font-size:11px;font-weight:700;color:#b45309;background:rgba(245,158,11,0.18);padding:3px 8px;border-radius:999px">⚠ ${dayOverlapIds.size} muy juntas</span>` : ''}
            </div>
            ${dayPosts.length ? dayPosts.map(p => {
              const isErr = p.publishState === 'error' && p.status !== 'published';
              const isOv = dayOverlapIds.has(String(p.id));
              const k = kindOf(p), why = isErr ? 'Error al publicar (en cola)' : p.status === 'published' ? 'Publicada' : p.status === 'pending_approval' ? 'Espera tu aprobación' : p.status === 'scheduled' ? 'Programada' : 'Lista para publicar';
              const niceTitle = postDisplayTitle(p);
              return `<div data-a="preview" data-id="${esc(p.id)}" style="display:flex;gap:10px;align-items:center;padding:10px;border-radius:12px;background:var(--ks-navy);cursor:pointer;border:1px solid ${isOv ? 'rgba(245,158,11,0.45)' : 'transparent'}">
                <div style="width:48px;height:48px;border-radius:10px;background:#2a1d3f;flex:0 0 auto;position:relative;overflow:hidden">${postThumb(p)}</div>
                <div style="flex:1;min-width:0;font-size:13px;display:flex;flex-direction:column;gap:2px">
                  <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><strong>${typeLabel(p)}${postDate(p) ? ' · ' + hhmm(postDate(p)) : ''}</strong>${isOv ? `<span title="Horario muy junto con otra publicación" style="font-size:10px;font-weight:700;color:#b45309;background:rgba(245,158,11,0.2);padding:1px 5px;border-radius:999px">Encimada</span>` : ''}</div>
                  ${niceTitle ? `<span title="${esc(niceTitle)}" style="font-size:12px;color:var(--ks-text);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.25">${esc(niceTitle)}</span>` : ''}
                  <span style="font-size:11.5px;color:${isErr ? 'var(--ks-rose-text)' : k === 'ok' ? 'var(--ks-pink-text)' : k === 'pub' ? 'var(--ks-green-text)' : 'var(--ks-text-muted)'}">${why}</span>
                </div>
                ${p.status === 'pending_approval' ? `<button type="button" data-a="approve" data-cid="${esc(c.id)}" data-id="${esc(p.id)}" style="height:34px;padding:0 10px;border-radius:8px;border:0;background:#f5b942;color:#040712;font-weight:700;font-size:12px;flex:0 0 auto">Aprobar</button>` : ''}
                ${p.status === 'published' ? `<button type="button" data-a="republish" data-id="${esc(p.id)}" title="Volver a publicar" style="height:34px;padding:0 9px;border-radius:8px;border:1px solid rgba(245,185,66,0.4);background:rgba(245,185,66,0.12);color:var(--ks-gold-text);font-size:12px;cursor:pointer;flex:0 0 auto">🔄</button>` : ''}</div>`;
            }).join('') : `<div style="${T.muted}">No hay publicaciones este día.</div>`}
            <button type="button" data-a="schedule" data-d="${sel}" style="${T.btnGrad}">+ Programar en este día</button>
          </div>
          <div style="${T.card};padding:18px;gap:8px;max-height:580px;overflow-y:auto">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <h2 style="${T.h2}">Pendientes sin fecha${noDate.length ? ` (${noDate.length})` : ''}</h2>
              ${noDate.length ? `<button type="button" data-a="${S.pendingSel.size >= noDate.length ? 'pendClear' : 'pendSelectAll'}" style="${T.btnGhost};min-height:28px;padding:0 10px;font-size:11px">${S.pendingSel.size >= noDate.length ? 'Ninguno' : '☑ Todos'}</button>` : ''}
            </div>
            ${S.pendingSel.size > 0 ? `<div style="display:flex;gap:6px;flex-wrap:wrap;padding:8px 10px;border-radius:10px;background:rgba(245,185,66,0.1);border:1px solid rgba(245,185,66,0.3);align-items:center">
              <span style="font-size:12px;font-weight:700;color:var(--ks-gold-text)">${S.pendingSel.size} elegido${S.pendingSel.size === 1 ? '' : 's'}</span>
              <button type="button" data-a="pendApproveSel" style="height:28px;padding:0 10px;border-radius:8px;border:0;background:#f5b942;color:#040712;font-size:11.5px;font-weight:700;cursor:pointer">✓ Aprobar</button>
              <button type="button" data-a="pendDeleteSel" style="height:28px;padding:0 10px;border-radius:8px;border:1px solid rgba(251,113,133,0.45);background:rgba(251,113,133,0.14);color:var(--ks-rose-text);font-size:11.5px;font-weight:700;cursor:pointer">🗑 Borrar</button>
              <button type="button" data-a="pendClear" style="margin-left:auto;height:28px;padding:0 8px;border-radius:8px;border:0;background:transparent;color:var(--ks-text-muted);font-size:11.5px;cursor:pointer">✕</button>
            </div>` : ''}
            ${noDate.length ? noDate.map(p => {
              const pOn = S.pendingSel.has(String(p.id));
              return `<div draggable="true" data-post-id="${esc(p.id)}" ondragstart="event.dataTransfer.setData('text/plain',this.dataset.postId);window._ksDraggingPostId=this.dataset.postId" style="display:flex;gap:8px;align-items:center;padding:8px;border-radius:12px;background:var(--ks-navy);border:1px solid ${pOn ? 'rgba(245,185,66,0.65)' : 'transparent'};cursor:grab" title="Arrastrá a un día del calendario para programar">
              <button type="button" data-a="pendToggle" data-id="${esc(p.id)}" aria-label="Seleccionar" style="width:22px;height:22px;border-radius:6px;border:1px solid ${pOn ? '#f5b942' : 'rgba(var(--ks-ink-rgb),0.24)'};background:${pOn ? '#f5b942' : 'transparent'};color:#040712;font-size:12px;font-weight:900;flex:0 0 auto;cursor:pointer;display:grid;place-items:center">${pOn ? '✓' : ''}</button>
              <div data-a="preview" data-id="${esc(p.id)}" style="width:44px;height:44px;border-radius:10px;background:#2a1d3f;flex:0 0 auto;position:relative;overflow:hidden;cursor:pointer" title="Ver video o imagen">${postThumb(p)}</div>
              <div data-a="preview" data-id="${esc(p.id)}" style="flex:1;min-width:0;font-size:12.5px;cursor:pointer">
                <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ks-text)">${esc(postDisplayTitle(p) || 'Publicación')}</strong>
                <span style="color:var(--ks-text-muted)">${typeLabel(p)} · ${p.status === 'pending_approval' ? 'Espera aprobación' : 'Sin fecha'}</span>
              </div>
              <div style="display:flex;gap:4px;flex:0 0 auto">
                <button type="button" data-a="preview" data-id="${esc(p.id)}" title="Ver video / editar" style="width:28px;height:28px;border-radius:8px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);cursor:pointer;font-size:12px">👁</button>
                ${p.status === 'pending_approval' ? `<button type="button" data-a="approve" data-cid="${esc(c.id)}" data-id="${esc(p.id)}" title="Aprobar y programar" style="width:28px;height:28px;border-radius:8px;border:0;background:#f5b942;color:#040712;cursor:pointer;font-size:12px;font-weight:700">✓</button>` : ''}
                <button type="button" data-a="deletePost" data-id="${esc(p.id)}" title="Borrar publicación" style="width:28px;height:28px;border-radius:8px;border:1px solid rgba(251,113,133,0.4);background:rgba(251,113,133,0.1);color:var(--ks-rose-text);cursor:pointer;font-size:12px">🗑</button>
              </div>
            </div>`;
            }).join('') : `<div style="${T.muted}">No hay nada pendiente sin fecha.</div>`}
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
    const b = billingInfo(c);
    const fmtDate = (iso) => {
      if (!iso) return '';
      const dt = new Date(iso);
      return isNaN(dt) ? '' : dt.toLocaleDateString('es-AR');
    };
    const lastChangeRaw = c.igPublishModeUpdatedAt || c.crossPost?.answeredAt || '';
    const lastChangeTxt = fmtDate(lastChangeRaw);
    const chosenRaw = c.crossPost?.answeredAt || c.igPublishModeUpdatedAt || '';
    const chosenTxt = fmtDate(chosenRaw);

    const metaOk = Boolean(c.metaInstagramConnected);
    const composioOk = Boolean(c.composioConnected);
    const igPassOk = Boolean(c.igCredentialSaved || c.igCredential?.data);
    const chromeOk = Boolean(c.chromeProfile?.loggedInAt);
    const activeCount = [metaOk, composioOk, igPassOk, chromeOk].filter(Boolean).length;
    const igClean = esc(String(c.igHandle || '').replace(/^@/, ''));

    const metaDesc = metaOk
      ? `Conectada${c.metaInstagramUsername ? ' · @' + esc(c.metaInstagramUsername) : ''}${c.metaInstagramExpiresAt ? ' · vence ' + fmtDate(c.metaInstagramExpiresAt) : ''}`
      : 'Sin conectar';
    const composioDesc = composioOk ? 'Conectada · el cliente tocó «Conectar»' : 'Sin conectar';
    const igPassDesc = igPassOk ? 'Guardada cifrada' : 'Sin cargar (portal del cliente)';
    const chromeDesc = chromeOk ? `KS-${igClean} · sesión iniciada` : 'Sin preparar';

    const modes = [
      ['auto', 'Automático', 'Reels y fotos por API. Historias con stickers por tu Chrome.'],
      ['api', 'Solo API', 'No usa tu PC. Historias sin stickers.'],
      ['chrome', 'Solo tu Chrome', 'Todo con Playwright. La PC tiene que estar prendida.']
    ];
    const modeCard = ([k, l, h]) => {
      const on = d.mode === k;
      return `<label class="ks-cfg-mode${on ? ' is-active' : ''}">
        <div class="ks-cfg-mode-head">
          <input type="radio" name="ksdMode" value="${k}" ${on ? 'checked' : ''}>
          <span class="ks-cfg-sub-title">${l}</span>
        </div>
        <p class="ks-cfg-mode-desc">${h}</p>
      </label>`;
    };

    const planText = (c.plan?.postsPerMonth || c.plan?.reelsPerMonth)
      ? `${Number(c.plan.postsPerMonth || 0)} de feed y ${Number(c.plan.reelsPerMonth || 0)} reels al mes${c.plan?.storiesPerDay ? ` · ${Number(c.plan.storiesPerDay)} historia${Number(c.plan.storiesPerDay) === 1 ? '' : 's'} por día` : ''} (≈${Math.max(1, Math.round((Number(c.plan.postsPerMonth || 0) + Number(c.plan.reelsPerMonth || 0)) / 4.33))} por semana, en los mejores días y horarios; nunca más de lo contratado).`
      : 'Sin cupo cargado: el bot usa el régimen diario.';

    const billTone = b.days != null && b.days < 0 && c.billing?.paymentStatus !== 'paid'
      ? 'err'
      : (b.days != null && b.days >= 0 && b.days <= 7) ? 'sec' : (c.billing?.paymentStatus === 'paid' || !c.billing?.dueDate ? 'ter' : 'sec');
    const billBadge = b.text === 'Al día' ? 'Plan al día' : b.text;

    const toolBtn = (id, icon, tone, label, highlight = false) => $id(id)
      ? `<button type="button" data-a="click" data-id="${id}" class="ks-cfg-tool${highlight ? ' is-highlight' : ''}">
          ${ic(icon, tone)}
          <span>${label}</span>
        </button>`
      : '';

    const socialTools = [
      toolBtn('connectIgBotBtn', 'smart_toy', 'c-pri', 'Conectar bot IG'),
      toolBtn('launchBrowserBtn', 'open_in_new', 'c-var', 'Abrir perfil IG'),
      toolBtn('verifyBrowserBtn', 'verified', 'c-ter', 'Verificar sesiones'),
      toolBtn('publishTikTokBtn', 'rocket_launch', 'c-sec', 'Publicar último reel')
    ].join('');

    const aiTools = [
      toolBtn('scrapeIgBtn', 'sync', 'c-var', 'Recolectar perfil'),
      toolBtn('dailyStatsBtn', 'trending_up', 'c-ter', 'Estadísticas hoy'),
      toolBtn('openAdvisorBtn', 'psychology', 'c-pri', 'Asesor crecimiento'),
      toolBtn('metaRunBtn', 'movie_creation', 'c-pri', 'Generar videos', true),
      toolBtn('metaConfigBtn', 'edit_note', 'c-sec', 'Régimen y prompts'),
      toolBtn('openSettingsBtn', 'settings', 'c-var', 'Redes y cobros')
    ].join('');

    const hasTools = Boolean(socialTools.trim() || aiTools.trim());

    const subNav = `<div style="display:inline-flex;align-items:center;gap:4px;border-radius:999px;background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),0.12);padding:4px;margin-bottom:14px">
      <button type="button" data-a="ajustesSub" data-k="config" style="height:32px;padding:0 14px;border-radius:999px;border:0;font-size:12.5px;font-weight:700;cursor:pointer;${S.ajustesSub !== 'estrategia' ? 'background:rgba(245,185,66,0.22);color:var(--ks-gold-text)' : 'background:transparent;color:var(--ks-text-soft)'}">⚙️ Configuración</button>
      <button type="button" data-a="ajustesSub" data-k="estrategia" style="height:32px;padding:0 14px;border-radius:999px;border:0;font-size:12.5px;font-weight:700;cursor:pointer;${S.ajustesSub === 'estrategia' ? 'background:rgba(245,185,66,0.22);color:var(--ks-gold-text)' : 'background:transparent;color:var(--ks-text-soft)'}">📖 Estrategia & Biblia</button>
    </div>`;
    if (S.ajustesSub === 'estrategia') {
      const inner = String(renderEstrategia(c) || '').replace(/^<main[^>]*>/i, '').replace(/<\/main>\s*$/i, '');
      return `<main class="ksd-main ksx-main ks-cfg-main">${subNav}${inner}</main>`;
    }

    return `<main class="ksd-main ksx-main ks-cfg-main">
      ${subNav}
      <div class="ks-cfg-topbar">
        <div>
          <h2 class="ks-cfg-title">Configuración de la cuenta</h2>
          <p class="ks-cfg-subtitle">Conexiones, modo de publicación, ritmo de IA y herramientas operativas.</p>
        </div>
        <div class="ks-cfg-topbar-actions">
          ${d.dirty ? `<span class="ksx-pill sec">Cambios sin guardar</span>` : (lastChangeTxt ? `<span class="ks-cfg-date-pill">Último cambio: ${esc(lastChangeTxt)}</span>` : '')}
          <button type="button" data-a="saveSettings" class="ks-cfg-save${d.dirty ? ' is-dirty' : ''}">
            ${ic('check')}
            <span>Guardar</span>
          </button>
        </div>
      </div>

      <div class="ks-cfg-grid">
        <div class="ks-cfg-col-left">
          <section class="ksx-card ks-cfg-card">
            <div class="ks-cfg-card-head">
              <div class="ks-cfg-card-title-wrap">
                <span class="ks-cfg-step">1</span>
                <h3 class="ks-cfg-card-title">Conexión</h3>
              </div>
              <span class="ksx-pill ${activeCount > 0 ? 'ter' : 'sec'}">${activeCount} de 4 activas</span>
            </div>

            <div class="ks-cfg-conn-grid">
              <div class="ks-cfg-sub ks-cfg-sub-col">
                <div class="ks-cfg-sub-top">
                  <div class="ks-cfg-min0">
                    <p class="ks-cfg-sub-title">API propia de Meta</p>
                    <p class="ks-cfg-sub-status ks-cfg-truncate ${metaOk ? 'c-ter' : 'c-sec'}" title="${esc(metaOk ? 'Conectada' + (c.metaInstagramUsername ? ' · @' + c.metaInstagramUsername : '') : 'Sin conectar')}">${metaDesc}</p>
                  </div>
                  <span class="ks-cfg-dot ${metaOk ? 'is-ok' : 'is-warn'}" aria-hidden="true"></span>
                </div>
                <div>
                  <button type="button" data-a="fn" data-id="openMetaApiDialog" class="ks-cfg-btn">Configurar</button>
                </div>
              </div>

              <div class="ks-cfg-sub ks-cfg-sub-col">
                <div class="ks-cfg-sub-top">
                  <div class="ks-cfg-min0">
                    <p class="ks-cfg-sub-title">API oficial (Composio)</p>
                    <p class="ks-cfg-sub-status ${composioOk ? 'c-ter' : 'c-sec'}">${composioDesc}</p>
                  </div>
                  <span class="ks-cfg-dot ${composioOk ? 'is-ok' : 'is-warn'}" aria-hidden="true"></span>
                </div>
                <div>
                  <button type="button" data-a="fn" data-id="openIgApiDialog" class="ks-cfg-btn is-sec">Revisar / conectar</button>
                </div>
              </div>

              <div class="ks-cfg-sub ks-cfg-sub-row">
                <div class="ks-cfg-min0">
                  <p class="ks-cfg-sub-title">Clave de Instagram</p>
                  <p class="ks-cfg-sub-status ${igPassOk ? 'c-ter' : 'c-var'}">${igPassDesc}</p>
                </div>
                ${ic('lock', igPassOk ? 'c-ter' : 'c-var')}
              </div>

              <div class="ks-cfg-sub ks-cfg-sub-row">
                <div class="ks-cfg-min0">
                  <p class="ks-cfg-sub-title">Perfil de Chrome</p>
                  <p class="ks-cfg-sub-status ks-cfg-truncate ${chromeOk ? 'c-ter' : 'c-sec'}">${chromeDesc}</p>
                </div>
                <button type="button" data-a="fn" data-id="openChromeProfileDialog" class="ks-cfg-btn ks-cfg-shrink0">Preparar</button>
              </div>
            </div>
          </section>

          <section class="ksx-card ks-cfg-card">
            <div class="ks-cfg-card-head">
              <div class="ks-cfg-card-title-wrap">
                <span class="ks-cfg-step">2</span>
                <h3 class="ks-cfg-card-title">Cómo publica</h3>
              </div>
              <span class="ks-cfg-meta">${chosenTxt ? `Elegido el ${esc(chosenTxt)}` : 'Pendiente de elegir'}</span>
            </div>

            <div class="ks-cfg-mode-grid">
              ${modes.map(modeCard).join('')}
            </div>

            <div class="ks-cfg-checks">
              <label class="ks-cfg-check">
                <input type="checkbox" id="ksdFb" ${d.fb ? 'checked' : ''}>
                <span>Compartir también en Facebook</span>
              </label>
              <label class="ks-cfg-check">
                <input type="checkbox" id="ksdTh" ${d.th ? 'checked' : ''}>
                <span>Compartir también en Threads</span>
              </label>
            </div>
          </section>

          <section class="ksx-card ks-cfg-card">
            <div class="ks-cfg-card-head">
              <div class="ks-cfg-card-title-wrap">
                <span class="ks-cfg-step">3</span>
                <h3 class="ks-cfg-card-title">Ritmo, respuestas y contrato</h3>
              </div>
              <span class="ksx-pill ${billTone}">${esc(billBadge)}</span>
            </div>

            <div class="ks-cfg-sub ks-cfg-sub-stack">
              <span class="ks-cfg-sub-label">Reparto según el plan</span>
              <p class="ks-cfg-sub-val">${esc(planText)}</p>
            </div>

            <div class="ks-cfg-rhythm-grid">
              <div class="ks-cfg-sub ks-cfg-sub-stack">
                <span class="ks-cfg-sub-label">Respuestas a mensajes</span>
                <div class="ks-cfg-static-field" title="Actualmente definido en la configuración global de IA">
                  <span>La IA sugiere, vos aprobás</span>
                  ${ic('expand_more', 'c-var')}
                </div>
              </div>

              <div class="ks-cfg-sub ks-cfg-sub-stack">
                <span class="ks-cfg-sub-label">Descripciones</span>
                <div class="ks-cfg-static-field" title="Actualmente definido en la configuración global de IA">
                  <span>Las escribe la IA</span>
                  ${ic('expand_more', 'c-var')}
                </div>
              </div>

              <div class="ks-cfg-sub ks-cfg-sub-col">
                <span class="ks-cfg-sub-label">Contrato y cobro</span>
                <p class="ks-cfg-sub-val ks-cfg-tabular">Plan ${esc(c.plan?.name || 'Mensual')}${c.billing?.dueDate ? ' · vence ' + esc(c.billing.dueDate) : ''}</p>
              </div>
            </div>
          </section>
        </div>

        <div class="ks-cfg-col-right">
          <section class="ksx-card ks-cfg-card">
            <div class="ks-cfg-card-head">
              <div class="ks-cfg-card-title-wrap">
                <span class="ks-cfg-step">4</span>
                <h3 class="ks-cfg-card-title">Otras redes y Drive</h3>
              </div>
            </div>

            <div class="ks-cfg-stack">
              <div class="ks-cfg-sub ks-cfg-sub-row">
                <div class="ks-cfg-min0">
                  <p class="ks-cfg-sub-title">TikTok</p>
                  <p class="ks-cfg-sub-status ks-cfg-truncate ${tt.connected ? 'c-ter' : 'c-var'}">${tt.connected ? `Sesión guardada${tt.handle ? ' · @' + esc(String(tt.handle).replace(/^@/, '')) : ''}` : 'Sin sesión activa'}</p>
                </div>
                <div class="ks-cfg-btn-group">
                  ${$id('verifyTikTokBtn') ? `<button type="button" data-a="click" data-id="verifyTikTokBtn" class="ks-cfg-btn ks-cfg-shrink0" title="Verificar sesión de TikTok">Verificar</button>` : ''}
                  ${$id('launchTikTokBtn') ? `<button type="button" data-a="click" data-id="launchTikTokBtn" class="ks-cfg-btn ks-cfg-shrink0">Iniciar sesión</button>` : ''}
                </div>
              </div>

              <div class="ks-cfg-sub ks-cfg-sub-row">
                <div class="ks-cfg-min0">
                  <p class="ks-cfg-sub-title">Google Drive / Photos</p>
                  <p class="ks-cfg-sub-status ${c.driveFolderId ? 'c-ter' : 'c-var'}">${c.driveFolderId ? 'Carpeta vinculada' : 'Sin vincular'}</p>
                </div>
                ${$id('syncDriveNowBtn') ? `<button type="button" data-a="click" data-id="syncDriveNowBtn" class="ks-cfg-btn ks-cfg-shrink0">Sincronizar</button>` : ''}
              </div>
            </div>
          </section>

          ${hasTools ? `<section class="ksx-card ks-cfg-card">
            <div class="ks-cfg-card-head">
              <div class="ks-cfg-card-title-wrap">
                <span class="ks-cfg-step">5</span>
                <h3 class="ks-cfg-card-title">Herramientas de la cuenta</h3>
              </div>
            </div>

            ${socialTools.trim() ? `<div class="ks-cfg-tool-group">
              <span class="ks-cfg-group-label">Redes y sesiones</span>
              <div class="ks-cfg-tools-grid">${socialTools}</div>
            </div>` : ''}

            ${aiTools.trim() ? `<div class="ks-cfg-tool-group">
              <span class="ks-cfg-group-label">Datos e Inteligencia Artificial</span>
              <div class="ks-cfg-tools-grid">${aiTools}</div>
            </div>` : ''}
          </section>` : ''}
        </div>
      </div>
    </main>`;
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
    if (k === 'prospectos') return `<main class="ksd-main ksx-main" style="padding-bottom:8px"><div id="ksProspectsMount"></div><div id="ksProspectWork"></div></main>`;
    if (k === 'sala') return `<main class="ksd-main ksx-main"><div id="ksSalaMount"></div></main>`;
    if (k === 'publicidad') return `<main class="ksd-main ksx-main"><div id="ksAdsMount"></div></main>`;
    if (k === 'config') return `<main class="ksd-main ksx-main"><div id="ksSettingsMount"></div></main>`;
    if (k === 'agencia') {
      const icons = { newClientDialog: 'person_add', openGlobalConfigBtn: 'language', portalMusicDialog: 'music_note', quickNotesDialog: 'edit_note', '': 'visibility' };
      return `<main class="ksd-main ksx-main">
      <div id="ksFinanceMount"></div>
      <div id="ksAgencyDriveMount"></div>
      <section aria-label="Atajos de la agencia" class="ksx-card" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 18px;border-radius:16px">
        <span class="ksx-label" style="margin-right:6px">Atajos</span>
        ${p.tiles.map(([t, v, title, desc]) => `<a href="#" data-a="${t}" data-id="${v}" title="${esc(desc)}" class="ksx-act ghost" style="gap:4px">${ic(icons[v] || 'arrow_forward', 'c-sec')}${esc(title.replace(/^\S+\s/, ''))}</a>`).join('')}
      </section>
      <div id="ksCatalogMount"></div></main>`;
    }
    if (k === 'contenido') {
      const cs = clients(), today = todayStr();
      let apprN = 0, todayN = 0, wDone = 0, wTotal = 0, unschedN = 0;
      const nowMs = Date.now();
      cs.forEach(c => {
        const ws = weekStats(c); wDone += ws.done; wTotal += ws.total;
        let hasFuture = false;
        (c.posts || []).forEach(post => {
          if (post.status === 'pending_approval') apprN++;
          if (post.scheduledAt && dayOf(post.scheduledAt) === today && PENDING.includes(post.status)) todayN++;
          if (PENDING.includes(post.status) && post.scheduledAt && new Date(post.scheduledAt).getTime() >= nowMs - 3600000) hasFuture = true;
        });
        if (!hasFuture) unschedN++;
      });
      const tileIcons = { openFabricaReelsBtn: ['movie_edit', 'c-pri'], '': ['view_carousel', 'c-sec'], topMetaBtn: ['auto_awesome', 'c-ter'], topQueueBtn: ['queue_play_next', 'c-sec'] };
      return `<main class="ksd-main ksx-main">
        <section class="ksx-hero">
          <div><h1>Producción de contenido. <em>Listo para crear.</em></h1>
            <p>${esc(p.sub)}</p></div>
          <span class="ksx-sync">${ic('palette', 'c-sec')}${cs.length} cuenta${cs.length === 1 ? '' : 's'} activa${cs.length === 1 ? '' : 's'}</span>
        </section>
        <section class="ksx-g4" aria-label="Resumen de contenido">
          ${kpiCard('Para aprobar', apprN, 'esperando OK', 'c-sec', true, 'pending_actions', 'role="button" tabindex="0" data-a="statDetail" data-k="approvals" aria-label="Ver publicaciones para aprobar por cliente"')}
          ${kpiCard('Programadas hoy', todayN, 'en agenda de hoy', 'c-ter', false, 'today', 'role="button" tabindex="0" data-a="todayPublished" aria-label="Ver agenda y publicadas de hoy"')}
          ${kpiCard('Semana actual', `${wDone}/${wTotal}`, `${Math.max(0, wTotal - wDone)} restante${wTotal - wDone === 1 ? '' : 's'}`, 'c-sec', false, 'date_range', 'role="button" tabindex="0" data-a="statDetail" data-k="week" aria-label="Ver progreso semanal por cliente"')}
          ${kpiCard('Sin programar', unschedN, `cuenta${unschedN === 1 ? '' : 's'} sin cola`, unschedN ? 'c-err' : 'c-ter', false, 'event_busy', 'role="button" tabindex="0" data-a="statDetail" data-k="unscheduled" aria-label="Ver cuentas sin publicaciones futuras programadas"')}
        </section>
        <section aria-label="Herramientas de producción" class="ksx-g2">
          ${p.tiles.map(([t, v, title, desc]) => {
            const [iconName, iconTone] = tileIcons[v] || ['auto_fix_high', 'c-sec'];
            return `<a href="#" data-a="${t}" data-id="${v}" class="ksx-card ksx-banner ksx-click" style="text-decoration:none;flex-direction:row;align-items:center;gap:14px">
              <div class="ksx-round" style="width:44px;height:44px;flex:0 0 auto">${ic(iconName, 'lg ' + iconTone)}</div>
              <div style="flex:1;min-width:0"><h2 class="ksx-h2" style="font-size:18px;line-height:24px">${esc(title.replace(/^\S+\s/, ''))}</h2><p class="ksx-body-sm" style="margin:2px 0 0">${esc(desc)}</p></div>
              ${ic('arrow_forward', 'ksx-hint-ic c-var')}</a>`;
          }).join('')}
        </section>
      </main>`;
    }
    return `<main class="ksd-main ksx-main">
      <section class="ksx-hero"><div><h1>${esc(p.title)}</h1><p>${esc(p.sub)}</p></div></section>
      ${p.tiles.length ? `<div class="ksx-g2">${p.tiles.map(([t, v, title, desc]) => {
        const attrs = t === 'link' ? `href="${v}"` : `href="#" data-a="${t}" data-id="${v}"`;
        return `<a ${attrs} class="ksx-card ksx-banner ksx-click" style="text-decoration:none"><h2 class="ksx-h2" style="font-size:19px">${title}</h2><p class="ksx-body-sm" style="margin:0">${desc}</p></a>`;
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
    const turn = run[0] ? `Turno actual: ${run[0].title}` : 'Ningún bot usando Chrome ahora';
    const empty = (t) => `<p class="ksx-body-sm" style="margin:0">${t}</p>`;
    return `<main class="ksd-main ksx-main">
      <section class="ksx-hero">
        <div><h1>Estado de los bots. <em>${attn.length ? `${attn.length} para revisar.` : run.length ? `${run.length} trabajando ahora.` : 'Todo en orden.'}</em></h1>
          <p>Cada fila dice qué hace el bot, en qué cuenta y, si espera o se salteó, por qué.</p></div>
        <div class="ksx-tools">
          <span class="ksx-sync">${ic(run.length ? 'play_circle' : 'check_circle', run.length ? 'c-sec' : 'c-ter')}${esc(turn)}</span>
          <button type="button" data-a="tech" class="ksx-act ghost">${ic('terminal')}Detalle técnico</button>
        </div>
      </section>
      <section class="ksx-g4" aria-label="Resumen de bots">
        ${kpiCard('Trabajando ahora', run.length, run.length ? 'en Chrome' : 'sin uso', 'c-sec', run.length > 0, 'play_circle', 'role="button" tabindex="0" data-a="statDetail" data-k="botsRun" aria-label="Ver bots trabajando ahora"')}
        ${kpiCard('Esperando turno', wait.length, 'en cola', 'c-pri', false, 'schedule', 'role="button" tabindex="0" data-a="statDetail" data-k="botsWait" aria-label="Ver bots esperando turno"')}
        ${kpiCard('Salteados / errores', attn.length, attn.length ? 'requieren acción' : 'sin alertas', attn.length ? 'c-err' : 'c-ter', false, 'warning', 'role="button" tabindex="0" data-a="statDetail" data-k="botsAttn" aria-label="Ver bots salteados o con errores"')}
        ${kpiCard('Terminados hoy', done.length, 'ejecuciones OK', 'c-ter', false, 'task_alt', 'role="button" tabindex="0" data-a="statDetail" data-k="botsDone" aria-label="Ver bots terminados hoy"')}
      </section>
      <section aria-label="Tu Chrome" class="ksx-card" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 18px;border-radius:16px">
        <span class="ksx-label" style="margin-right:6px">${ic('laptop_chromebook', 'c-sec')}Perfiles Chrome</span>
        ${cs.length ? cs.map(c => { const ok = Boolean(c.chromeProfile?.loggedInAt); return `<a href="#" data-a="client" data-id="${esc(c.id)}" data-tab="ajustes" class="ksx-pill lg ${ok ? 'ter' : 'sec'}" style="text-decoration:none" title="Abrir ajustes de ${esc(nameOf(c))}">${esc(handleOf(c))} · ${ok ? 'OK' : 'sin preparar'}</a>`; }).join('') : empty('Sin cuentas')}
      </section>
      <section class="ksx-cols">
        <div class="ksx-card">
          <div class="ksx-between"><h2 class="ksx-h2">Trabajando ahora</h2><span class="ksx-pill ${run.length ? 'sec' : 'neu'}">${run.length}</span></div>
          <div class="ksx-list">
            ${run.length ? run.map(r => `<div ${clk(r.cid)} class="ksx-row" style="flex-direction:column;align-items:stretch;gap:6px">
              <div class="ksx-between"><span class="ksx-title-md">${esc(r.title)}</span><span class="ksx-body-sm">${esc(ago(r.startedAt))}</span></div>
              <div class="ksd-bar" style="height:5px;border-radius:999px;background:rgba(var(--ks-ink-rgb),0.08);overflow:hidden"><div></div></div>
              <span class="ksx-body-sm">${esc(r.why)}</span></div>`).join('') : empty('Ningún bot trabajando ahora.')}
          </div>
          <div class="ksx-between" style="margin-top:8px;padding-top:12px;border-top:1px solid rgba(var(--md-on-surface-rgb),0.1)"><h2 class="ksx-h2" style="font-size:18px">Esperando turno</h2><span class="ksx-pill neu">${wait.length}</span></div>
          <div class="ksx-list">
            ${wait.length ? wait.map(r => `<div ${clk(r.cid)} class="ksx-row"><div class="ksx-row-t"><span class="ksx-title-md">${esc(r.title)}</span><span class="ksx-body-sm">${esc(r.who ? r.who + ' · ' : '')}${esc(r.why)}</span></div></div>`).join('') : empty('Nadie esperando turno.')}
          </div>
        </div>
        <aside class="ksx-card">
          <div class="ksx-between"><h2 class="ksx-h2">Salteados / errores</h2><span class="ksx-pill ${attn.length ? 'err' : 'ter'}">${attn.length}</span></div>
          <div class="ksx-list">
            ${attn.length ? attn.map(r => `<div class="ksx-row" style="cursor:default">
              <div class="ksx-row-t"><span class="ksx-title-md">${esc(r.title)}</span><span class="ksx-body-sm c-sec">${esc(r.why)}</span></div>
              ${r.cid ? `<button type="button" data-a="client" data-id="${esc(r.cid)}" data-tab="ajustes" class="ksx-act pri">Revisar</button>` : ''}</div>`).join('') : empty('Todo en orden ✨')}
          </div>
          <div class="ksx-between" style="margin-top:8px;padding-top:12px;border-top:1px solid rgba(var(--md-on-surface-rgb),0.1)"><h2 class="ksx-h2" style="font-size:18px">Terminados hoy</h2><span class="ksx-pill ter">${done.length}</span></div>
          <div class="ksx-list">
            ${done.length ? done.slice(0, 10).map(r => `<div ${clk(r.cid)} class="ksx-row"><span class="ksx-body-sm" style="color:var(--md-on-surface)">${esc(r.title)}${r.who && !r.title.includes(r.who) ? ' · ' + esc(r.who) : ''}</span><span class="ksx-pill ter">OK</span></div>`).join('') : empty('Todavía nada terminado hoy.')}
          </div>
        </aside>
      </section></main>`;
  }

  // ── Pintar la pantalla que corresponde ────────────────────────────────────
  function renderScreen() {
    const el = $id('ksdScreen');
    if (!el) return;
    const c = S.clientId ? clientById(S.clientId) : null;
    let html = '';
    if (S.clientId && c) {
      if (S.tab === 'estrategia') { S.tab = 'ajustes'; S.ajustesSub = 'estrategia'; }
      html = fichaHead(c);
      if (S.tab === 'todo') html += renderTodoSummary(c);
      else if (S.tab === 'contenido') html += renderContenido(c);
      else if (S.tab === 'avatar') {
        S.matFolder = 'folder_avatar';
        const { all, sel } = matList(c);
        S.visibleGalleryItems = all.filter(u => isAvatarUpload(u) && u.status !== 'trashed');
        S.visibleGalleryAll = S.visibleGalleryItems;
        S.visibleGalleryTitle = 'Mi Avatar';
        S.visibleGalleryInFolder = true;
        html += `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 24px 28px;display:flex;flex-direction:column;gap:16px">${renderAvatarFolderPanel(c, all, sel)}</main>`;
      }
      else if (S.tab === 'miclon') {
        S.matFolder = 'folder_mi_clon';
        const { all, sel } = matList(c);
        S.visibleGalleryItems = all.filter(isCloneUpload);
        S.visibleGalleryAll = S.visibleGalleryItems;
        S.visibleGalleryTitle = 'Mi Clon';
        S.visibleGalleryInFolder = true;
        html += `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 24px 28px;display:flex;flex-direction:column;gap:16px">${renderMiClonFolderPanel(c, all, sel)}</main>`;
      }
      else if (S.tab === 'dibujos') html += `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 32px 28px"><section aria-label="Dibujos animados" id="ksDibujosMount"></section></main>`;
      else if (S.tab === 'estrategia') { S.tab = 'ajustes'; S.ajustesSub = 'estrategia'; html += renderAjustes(c); }
      else if (S.tab === 'publicados') html += renderPublicados(c);
      else if (S.tab === 'calendario') html += renderCalendario(c);
      else if (S.tab === 'ajustes') html += renderAjustes(c);
      else if (S.tab === 'virales') html += `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 32px 28px"><section aria-label="Virales del nicho" id="ksViralesMount" style="${T.card};padding:18px 20px"></section></main>`;
      else if (S.tab === 'whatsapp') html += `<main class="ksd-main" style="max-width:1100px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 32px 28px"><section aria-label="WhatsApp del cliente" id="ksWhatsappMount" style="${T.card};padding:20px 22px"></section></main>`;
    } else if (S.section === 'inicio') html = renderInicio();
    else if (S.section === 'clientes') html = renderClientes();
    else if (S.section === 'bots') html = renderBots();
    else html = renderPage(S.section);
    // Mantener el foco del buscador mientras se re-dibuja
    const hadFocus = document.activeElement?.id === 'ksdSearch';
    const sectorBarHtml = `<div style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:12px 24px 0;display:flex;justify-content:flex-end;align-items:center"><div id="ksSectorBarMount"></div></div>`;
    el.innerHTML = sectorBarHtml + html;
    try {
      window.KSTeamChat?.setContext?.({
        sector: (S.clientId && c) ? S.tab : S.section,
        clientId: (S.clientId && c) ? c.id : '',
        clientName: (S.clientId && c) ? nameOf(c) : ''
      });
    } catch {}
    if (!S.clientId && S.section === 'inicio') window.KSLiveProduction?.mount?.($id('ksLiveProductionMount'));
    if (!S.clientId && S.section === 'prospectos') window.KSProspects?.mount($id('ksProspectsMount'));
    if (!S.clientId && S.section === 'sala') window.KSSalaTrabajo?.mount($id('ksSalaMount'));
    if (S.clientId && S.tab === 'virales') window.KSVirales?.mount($id('ksViralesMount'), S.clientId);
    if (S.clientId && S.tab === 'dibujos') window.KSDibujos?.mount($id('ksDibujosMount'), S.clientId);
    if (S.clientId && S.tab === 'todo') window.KSIdeaBank?.mountInline($id('ksProfileHubMount'), c);
    if (S.clientId && S.tab === 'whatsapp') window.KSWhatsapp?.mount($id('ksWhatsappMount'), c);
    window.KSAdminOpenTab = tabId => { S.tab = tabId; renderScreen(); applyViews(); };
    if (!S.clientId && S.section === 'publicidad') window.KSAds?.mount($id('ksAdsMount'));
    if (!S.clientId && S.section === 'config') window.KSSettings?.mount($id('ksSettingsMount'));
    if (!S.clientId && S.section === 'prospectos') { window.KSSetterStats?.mount($id('ksSetterStatsMount')); }
    if (!S.clientId && S.section === 'agencia') { window.KSFinance?.mount($id('ksFinanceMount')); mountAgencyDriveCard($id('ksAgencyDriveMount')); window.KSCatalog?.mount($id('ksCatalogMount')); }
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
  const VALID_TABS = new Set([...TABS.map(x => x[0]), 'tienda', 'ajustes']);
  const TAB_MAP = { material: 'contenido', ig: 'contenido', pending: 'calendario', calendar: 'calendario', dms: 'mensajes', comments: 'mensajes', tiendacloud: 'tienda', stats: 'estadisticas', recommendations: 'estadisticas', all: 'todo', estrategia: 'estrategia' };
  const mapTab = (t) => TAB_MAP[t] || (VALID_TABS.has(t) ? t : 'todo');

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
  window.KSAdminGo = section => go(section);
  function openClient(id, tab) {
    const rawTab = mapTab(tab);
    S.menuOpen = false;
    S.section = 'clientes'; S.clientId = id;
    if (rawTab === 'estrategia') { S.tab = 'ajustes'; S.ajustesSub = 'estrategia'; }
    else { S.tab = rawTab; S.ajustesSub = 'config'; }
    S.matFolder = rawTab === 'avatar' ? 'folder_avatar' : rawTab === 'miclon' ? 'folder_mi_clon' : '';
    S.matLimit = FEED_LOOSE_PAGE_SIZE; S.feedLooseLimit = FEED_LOOSE_PAGE_SIZE; S.storyLimit = FEED_LOOSE_PAGE_SIZE; S.reelLimit = FEED_LOOSE_PAGE_SIZE; S.folderItemsLimit = FEED_LOOSE_PAGE_SIZE; S.draft = null; S.calDay = '';
    S.avatarLoc = '';
    S.dossierGroup = 'base'; S.dossierShowAll = false; S.dossierEditing = {};
    const now = new Date(); S.calY = now.getFullYear(); S.calM = now.getMonth();
    const f = g('enterClientSpace');
    if (f) callOrig(f, id, {}); // carga los datos del cliente con la función de siempre
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function setTab(k) {
    const next = mapTab(k);
    if (next === 'estrategia') {
      S.tab = 'ajustes';
      S.ajustesSub = 'estrategia';
    } else {
      S.tab = next;
      if (next === 'ajustes') S.ajustesSub = 'config';
      if (next === 'avatar') S.matFolder = 'folder_avatar';
      else if (next === 'miclon') S.matFolder = 'folder_mi_clon';
      else if (S.matFolder === 'folder_avatar' || S.matFolder === 'folder_mi_clon') S.matFolder = '';
    }
    S.menuOpen = false;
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
  // Pregunta cuántas piezas pedirle a la Fábrica (null si cancela)
  async function askFactoryCount(label, max, def, cuantos = 'Cuántos') {
    const val = await inAppQuestion({ title: `🏭 Pedir ${label} a la Fábrica`, message: `¿${cuantos} ${label} querés crear? (de 1 a ${max})`, input: true, value: String(def), confirmText: 'Crear' });
    if (val == null) return null;
    const n = Math.round(Number(String(val).trim()));
    if (!Number.isFinite(n) || n < 1) { toast('Poné un número de 1 en adelante.'); return null; }
    return Math.min(max, n);
  }
  window.ksAskCarouselTarget = function () {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'premium-dialog';
      d.style.cssText = 'max-width:440px;width:92vw;padding:20px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(245,185,66,.35);border-radius:16px;';
      d.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px"><h3 style="margin:0;font-family:'Playfair Display',serif;color:var(--ks-gold-text)">¿Dónde querés guardar el carrusel?</h3><p style="margin:0;color:var(--ks-text-soft);font-size:13.5px;line-height:1.45">Elegí la carpeta de destino para que quede todo ordenado y listo para automatizar.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" data-pick="feed" style="${T.btnGrad};flex:1;height:42px">⊞ Feed (Carruseles)</button><button type="button" data-pick="story" style="${T.btnGhost};flex:1;height:42px">◎ Historias</button></div><button type="button" data-pick="" style="align-self:flex-end;background:transparent;border:0;color:var(--ks-text-muted);font-size:12.5px;cursor:pointer">Cancelar</button></div>`;
      document.body.appendChild(d);
      d.querySelectorAll('[data-pick]').forEach(btn => {
        btn.onclick = () => { const v = btn.dataset.pick || ''; d.close(v || 'cancel'); };
      });
      d.addEventListener('close', () => { const rv = d.returnValue; d.remove(); resolve(rv === 'feed' || rv === 'story' ? rv : null); }, { once: true });
      d.showModal();
    });
  };
  window.ksdRenderScreen = renderScreen;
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
    openNotifsCenter: () => { S.menuOpen = false; if (window.KSNotifsCenter?.open) window.KSNotifsCenter.open(); else $id('notifsBtn')?.click(); },
    openFollowBot: () => { const c = clientById(S.clientId); if (c && window.KSFollow?.open) window.KSFollow.open(c); else g('showToast')?.('No se pudo abrir el Bot de seguir en este momento.'); },
    editClientIdentity: () => {
      const c = clientById(S.clientId);
      if (!c) return;
      const existing = $id('ksdEditIdentityDialog');
      if (existing) existing.remove();
      const d = document.createElement('dialog');
      d.id = 'ksdEditIdentityDialog';
      d.className = 'premium-dialog';
      d.style.cssText = 'max-width:440px;width:92vw;border-radius:16px;padding:20px;background:var(--ks-surface,#fff);color:var(--ks-text,#1a1c1c);border:1px solid rgba(15,23,42,.12);box-shadow:0 20px 50px rgba(15,23,42,.18);';
      const inferredPersonal = c.accountType === 'personal' || (c.accountType !== 'business' && ['marca personal', 'cuenta personal', 'personal'].includes(String(c.category || '').trim().toLowerCase()));
      d.innerHTML = `<form method="dialog" id="ksdEditIdentityForm" style="display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <h2 style="margin:0;font-size:18px;font-weight:700;">Editar nombre de la cuenta</h2>
          <button type="button" data-close="1" class="kst-ibtn" aria-label="Cerrar" style="width:30px;height:30px;min-width:30px">✕</button>
        </div>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
          Nombre visible
          <input type="text" id="ksdIdBizName" maxlength="80" required value="${esc(c.businessName || c.name || '')}" placeholder="Ej: Braian Iurato" style="padding:9px 11px;border-radius:10px;border:1px solid rgba(15,23,42,.18);font-size:14px;background:transparent;color:inherit;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
          Etiqueta (debajo del nombre)
          <input type="text" id="ksdIdPlanName" maxlength="60" value="${esc(c.plan?.name || '')}" placeholder="Ej: Instagram personal (dejar vacío para automático)" style="padding:9px 11px;border-radius:10px;border:1px solid rgba(15,23,42,.18);font-size:14px;background:transparent;color:inherit;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
          Tipo de cuenta
          <select id="ksdIdAccountType" style="padding:9px 11px;border-radius:10px;border:1px solid rgba(15,23,42,.18);font-size:14px;background:var(--ks-surface,#fff);color:inherit;">
            <option value="personal"${inferredPersonal ? ' selected' : ''}>Cuenta personal</option>
            <option value="business"${!inferredPersonal ? ' selected' : ''}>Negocio / Marca comercial</option>
          </select>
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
          <button type="button" data-close="1" class="btn btn-outline btn-sm">Cancelar</button>
          <button type="submit" class="btn btn-gold btn-sm">Guardar cambios</button>
        </div>
      </form>`;
      document.body.appendChild(d);
      d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
      d.addEventListener('close', () => d.remove(), { once: true });
      const form = d.querySelector('#ksdEditIdentityForm');
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        const businessName = (d.querySelector('#ksdIdBizName')?.value || '').trim();
        const planName = (d.querySelector('#ksdIdPlanName')?.value || '').trim();
        const accountType = d.querySelector('#ksdIdAccountType')?.value === 'personal' ? 'personal' : 'business';
        if (!businessName) return;
        if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
        try {
          const payload = { businessName, planName, accountType };
          if (accountType === 'personal' && !c.category) payload.category = 'Marca personal';
          const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/profile`, {
            method: 'PUT',
            body: JSON.stringify(payload)
          });
          if (!res?.success) throw new Error(res?.error || 'No se pudieron guardar los cambios.');
          Object.assign(c, res.client || {});
          const brUrl = g('bridge')?.() || '';
          const onRemoteBridge = Boolean(g('bridgeOnline') && brUrl && location.origin !== brUrl);
          if (onRemoteBridge && typeof g('getAdminToken') === 'function') {
            await fetch(`/api/agency/admin/clients/${c.id}/profile`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${g('getAdminToken')(false)}` },
              body: JSON.stringify(payload)
            }).catch(() => null);
          }
          d.close();
          g('showToast')?.('✅ Nombre y tipo de cuenta actualizados');
          renderAll();
          g('loadOverview')?.(true);
        } catch (err) {
          if (btn) { btn.disabled = false; btn.textContent = 'Guardar cambios'; }
          g('showToast')?.(g('explainFetchError')?.(err) || err.message || 'Error al guardar');
        }
      });
      d.showModal();
      setTimeout(() => d.querySelector('#ksdIdBizName')?.select(), 30);
    },
    dialog: (el) => $id(el.dataset.id)?.showModal?.(),
    fn: (el) => { const f = g(el.dataset.id); if (typeof f === 'function') f(); },
    tech: () => { techOpen = true; $id('botMonitorDialog')?.classList.remove('hidden'); },
    matFilter: (el) => { S.matFilter = el.dataset.k; S.matFolder = ''; S.matLimit = FEED_LOOSE_PAGE_SIZE; S.feedLooseLimit = FEED_LOOSE_PAGE_SIZE; S.storyLimit = FEED_LOOSE_PAGE_SIZE; S.reelLimit = FEED_LOOSE_PAGE_SIZE; S.folderItemsLimit = FEED_LOOSE_PAGE_SIZE; renderScreen(); },
    matMore: () => { S.matLimit = (Number(S.matLimit) || FEED_LOOSE_PAGE_SIZE) + FEED_LOOSE_PAGE_SIZE; renderScreen(); },
    feedLooseMore: () => { S.feedLooseLimit = (Number(S.feedLooseLimit) || FEED_LOOSE_PAGE_SIZE) + FEED_LOOSE_PAGE_SIZE; renderScreen(); },
    storyMore: () => { S.storyLimit = (Number(S.storyLimit) || FEED_LOOSE_PAGE_SIZE) + FEED_LOOSE_PAGE_SIZE; renderScreen(); },
    reelMore: () => { S.reelLimit = (Number(S.reelLimit) || FEED_LOOSE_PAGE_SIZE) + FEED_LOOSE_PAGE_SIZE; renderScreen(); },
    folderItemsMore: () => { S.folderItemsLimit = (Number(S.folderItemsLimit) || FEED_LOOSE_PAGE_SIZE) + FEED_LOOSE_PAGE_SIZE; renderScreen(); },
    ajustesSub: (el) => { S.ajustesSub = el.dataset.k === 'estrategia' ? 'estrategia' : 'config'; renderScreen(); },
    openFolder: (el) => {
      const gid = el.dataset.gid || '';
      if (gid === 'folder_avatar') { S.avatarLook = ''; return setTab('avatar'); }
      if (gid === 'folder_mi_clon') { S.avatarLook = ''; return setTab('miclon'); }
      S.feedLooseLimit = FEED_LOOSE_PAGE_SIZE;
      S.storyLimit = FEED_LOOSE_PAGE_SIZE;
      S.reelLimit = FEED_LOOSE_PAGE_SIZE;
      S.folderItemsLimit = FEED_LOOSE_PAGE_SIZE;
      S.matFolder = gid; S.avatarLook = ''; renderScreen();
    },
    closeFolder: () => {
      if (S.tab === 'avatar' || S.tab === 'miclon') return setTab('contenido');
      S.matFolder = ''; S.avatarLook = ''; S.feedLooseLimit = FEED_LOOSE_PAGE_SIZE; S.storyLimit = FEED_LOOSE_PAGE_SIZE; S.reelLimit = FEED_LOOSE_PAGE_SIZE; S.folderItemsLimit = FEED_LOOSE_PAGE_SIZE; renderScreen();
    },
    avatarLookOpen: (el) => { S.avatarLook = el.dataset.id || ''; g('selectedUploadIds')?.clear?.(); renderScreen(); },
    avatarLookBack: () => { S.avatarLook = ''; g('selectedUploadIds')?.clear?.(); renderScreen(); },
    avatarLooksClassify: async () => {
      const c = clientById(S.clientId); if (!c) return;
      try {
        const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/looks/classify`, { method: 'POST', body: '{}' }, true);
        if (!r?.success) throw new Error(r?.error || 'No se pudieron ordenar los looks');
        toast(r.unassigned ? `🔄 Ordenando ${r.unassigned} clip(s) por ropa con Gemini…` : '✅ Todos los clips ya tienen look');
        await loadAvatarLooks(c);
      } catch (err) { toast(err.message); }
    },
    avatarLookRename: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      const cur = avatarLooksOf(c).find(l => l.id === el.dataset.id);
      const name = await inAppQuestion({ title: 'Renombrar look', message: 'Un nombre corto que describa la ropa (ej: «Campera negra con gorra»).', input: true, value: cur?.name || '', confirmText: 'Guardar' });
      if (!name || !String(name).trim()) return;
      try {
        const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/looks/${encodeURIComponent(el.dataset.id)}`, { method: 'PUT', body: JSON.stringify({ name: String(name).trim() }) }, true);
        if (!r?.success) throw new Error(r?.error || 'No se pudo renombrar');
        avatarLooksCache.set(c.id, { ...(avatarLooksCache.get(c.id) || {}), looks: r.looks, classifying: Boolean(r.classifying), error: '' });
        renderScreen();
      } catch (err) { toast(err.message); }
    },
    avatarLocsToggle: () => {
      S.avatarLocsOpen = !S.avatarLocsOpen;
      renderScreen();
    },
    avatarLocFilter: (el) => {
      S.avatarLoc = String(el.dataset.loc || '');
      renderScreen();
    },
    avatarLookToggle: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      const lookId = el.dataset.id;
      const nextDisabled = el.dataset.disabled !== '1';
      try {
        const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/looks/${encodeURIComponent(lookId)}`, { method: 'PUT', body: JSON.stringify({ disabled: nextDisabled }) }, true);
        if (!r?.success) throw new Error(r?.error || 'No se pudo actualizar el look');
        avatarLooksCache.set(c.id, { ...(avatarLooksCache.get(c.id) || {}), looks: r.looks, classifying: Boolean(r.classifying), error: '' });
        toast(nextDisabled ? '🚫 Look restringido: el Director no usará esta carpeta en reels' : '✅ Look activado: el Director ya puede usar esta carpeta');
        renderScreen();
      } catch (err) { toast(err.message); }
    },
    avatarLookMove: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const lookId = $id('ksdLookMoveTo')?.value;
      const vids = new Set((c.uploads || []).filter(u => isAvatarUpload(u) && lookKeyOf(u) === S.avatarLook).map(u => u.id));
      const uploadIds = [...(g('selectedUploadIds') || [])].filter(id => vids.has(id));
      if (!lookId || !uploadIds.length) return toast('Elegí los clips a mover (+ Elegir) y el look de destino.');
      try {
        const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/looks/move`, { method: 'POST', body: JSON.stringify({ uploadIds, lookId }) }, true);
        if (!r?.success) throw new Error(r?.error || 'No se pudieron mover');
        g('selectedUploadIds')?.clear?.();
        toast(`✅ ${r.moved} clip(s) movidos (la toma entera va junta)`);
        await g('loadOverview')?.(true);
        await loadAvatarLooks(c);
      } catch (err) { toast(err.message); }
    },
    avatarLookGenerate: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      const lookId = el.dataset.id;
      const hooks = avatarScene(c.id).focus ? [] : (c.avatarConfig?.customHooks || []);
      try {
        toast('⚖️ Iniciando tanda equilibrada para este look…');
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/generate`, {
          method: 'POST',
          body: JSON.stringify({ lookId, kind: 'balanced', photoUrl: c.avatarConfig?.photoUrl || picOf(c), hooks: hooks.slice(0, 100), maxVideos: 1, voiceStyle: c.avatarConfig?.voiceStyle || 'natural', language: c.avatarConfig?.language || 'es-AR', ...avatarSceneBody(c) })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar el bot de Gemini');
        invalidateAvatarInventory(c.id);
        toast(res.message || '⚖️ Tanda equilibrada iniciada para este look');
      } catch (err) { toast(err.message); }
    },
    avatarHooksDialog: () => { const c = clientById(S.clientId); if (c) openAvatarHooksDialog(c); },
    avatarAddHook: async () => {
      const c = clientById(S.clientId), inp = $id('ksdAvatarNewHook');
      if (await saveAvatarHook(c, inp?.value, 'add')) { inp.value = ''; renderScreen(); }
    },
    avatarBalanced: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const photoUrl = c.avatarConfig?.photoUrl || picOf(c);
      if (!photoUrl) return toast('Subí primero la foto del avatar (📷 Subir foto avatar).');
      const hooks = avatarScene(c.id).focus ? [] : (c.avatarConfig?.customHooks || []);
      try {
        toast('⚖️ Iniciando tanda equilibrada con Gemini...');
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/generate`, {
          method: 'POST',
          body: JSON.stringify({ photoUrl, kind: 'balanced', hooks: hooks.slice(0, 100), maxVideos: 1, voiceStyle: c.avatarConfig?.voiceStyle || 'natural', language: c.avatarConfig?.language || 'es-AR', forceWhiteShirt: Boolean(c.avatarConfig?.forceWhiteShirt), ...avatarSceneBody(c) })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar el bot de Gemini');
        invalidateAvatarInventory(c.id);
        toast(res.message || '⚖️ Tanda equilibrada en marcha');
      } catch (err) { toast(err.message); }
    },
    avatarConnectors: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const photoUrl = c.avatarConfig?.photoUrl || picOf(c);
      if (!photoUrl) return toast('Subí primero la foto del avatar (📷 Subir foto avatar).');
      try {
        toast('🔗 Generando 3 conectores con Gemini...');
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/generate`, {
          method: 'POST', body: JSON.stringify({ photoUrl, kind: 'connectors', maxVideos: 1, voiceStyle: c.avatarConfig?.voiceStyle || 'natural', language: c.avatarConfig?.language || 'es-AR', forceWhiteShirt: Boolean(c.avatarConfig?.forceWhiteShirt), ...avatarSceneBody(c) })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar el bot de Gemini');
        invalidateAvatarInventory(c.id);
        toast(res.message || '🔗 Conectores en marcha');
      } catch (err) { toast(err.message); }
    },
    avatarClosers: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const photoUrl = c.avatarConfig?.photoUrl || picOf(c);
      if (!photoUrl) return toast('Subí primero la foto del avatar (📷 Subir foto avatar).');
      try {
        toast('👋 Generando 3 cierres de escena con Gemini...');
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/generate`, {
          method: 'POST', body: JSON.stringify({ photoUrl, kind: 'closers', maxVideos: 1, voiceStyle: c.avatarConfig?.voiceStyle || 'natural', language: c.avatarConfig?.language || 'es-AR', forceWhiteShirt: Boolean(c.avatarConfig?.forceWhiteShirt), ...avatarSceneBody(c) })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar el bot de Gemini');
        invalidateAvatarInventory(c.id);
        toast(res.message || '👋 Cierres en marcha');
      } catch (err) { toast(err.message); }
    },
    avatarSilent: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const photoUrl = c.avatarConfig?.photoUrl || picOf(c);
      if (!photoUrl) return toast('Subí primero la foto del avatar (📷 Subir foto avatar).');
      try {
        toast(c.avatarConfig?.forceWhiteShirt ? `🤫 Generando video en silencio de 10 s con ${avatarOutfitLabel(c)}...` : '🤫 Generando video en silencio de 10 s...');
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/generate`, {
          method: 'POST', body: JSON.stringify({ photoUrl, kind: 'silent', maxVideos: 1, forceWhiteShirt: Boolean(c.avatarConfig?.forceWhiteShirt), ...avatarSceneBody(c) })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar el bot de Gemini');
        invalidateAvatarInventory(c.id);
        toast(res.message || '🤫 Video en silencio de 10 s en marcha');
      } catch (err) { toast(err.message); }
    },
    avatarHooksOnly: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const photoUrl = c.avatarConfig?.photoUrl || picOf(c);
      if (!photoUrl) return toast('Subí primero la foto del avatar (📷 Subir foto avatar).');
      const hooks = avatarScene(c.id).focus ? [] : (c.avatarConfig?.customHooks || []);
      try {
        toast('🪝 Generando 3 ganchos con Gemini...');
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/generate`, {
          method: 'POST',
          body: JSON.stringify({ photoUrl, kind: 'hooks', hooks: hooks.slice(0, 100), maxVideos: 1, voiceStyle: c.avatarConfig?.voiceStyle || 'natural', language: c.avatarConfig?.language || 'es-AR', forceWhiteShirt: Boolean(c.avatarConfig?.forceWhiteShirt), ...avatarSceneBody(c) })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar el bot de Gemini');
        invalidateAvatarInventory(c.id);
        toast(res.message || '🪝 Ganchos en marcha');
      } catch (err) { toast(err.message); }
    },
    avatarGenerate: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const photoUrl = c.avatarConfig?.photoUrl || picOf(c);
      if (!photoUrl) return toast('Subí primero la foto del avatar (📷 Subir foto avatar).');
      const hooks = avatarScene(c.id).focus ? [] : (c.avatarConfig?.customHooks || []);
      try {
        toast('⚖️ Iniciando tanda equilibrada con Gemini...');
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar/generate`, {
          method: 'POST',
          body: JSON.stringify({ photoUrl, kind: 'balanced', hooks: hooks.slice(0, 100), maxVideos: 1, voiceStyle: c.avatarConfig?.voiceStyle || 'natural', language: c.avatarConfig?.language || 'es-AR', forceWhiteShirt: Boolean(c.avatarConfig?.forceWhiteShirt), ...avatarSceneBody(c) })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar el bot de Gemini');
        invalidateAvatarInventory(c.id);
        toast(res.message || '⚖️ Bot de Gemini Avatar iniciado');
      } catch (err) { toast(err.message); }
    },
    clonePhrasesDialog: () => { const c = clientById(S.clientId); if (c) openClonePhrasesDialog(c); },
    cloneAddPhrase: async () => {
      const c = clientById(S.clientId), inp = $id('ksdCloneNewPhrase');
      if (!c || !inp?.value.trim()) return;
      if (await saveClonePhrase(c, inp.value, 'add')) { inp.value = ''; renderScreen(); }
    },
    cloneRemovePhrase: async (el) => {
      const c = clientById(S.clientId);
      if (c && await saveClonePhrase(c, el.dataset.phrase || '', 'remove')) renderScreen();
    },
    cloneResetWardrobe: async () => {
      const c = clientById(S.clientId); if (!c) return;
      if (!confirm('¿Archivar las palabras viejas grabadas sin remera blanca (ej. en cuero/playa) y liberarlas para volver a grabarlas con remera blanca y fondo limpio?')) return;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/words/reset-wardrobe`, { method: 'POST', body: '{}' }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudieron resetear las palabras');
        const n = Number(res.trashedCount) || 0;
        const f = Array.isArray(res.freedWords) ? res.freedWords.length : 0;
        toast(n || f ? `👕 Listo: ${n} clip(s) viejo(s) archivados y ${f} palabra(s) liberadas para grabar con remera blanca.` : '👕 No había palabras viejas sin remera blanca para archivar.');
        await g('loadOverview')?.(true);
        renderScreen();
      } catch (err) { toast(err.message); }
    },
    cloneGenerate: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const photoUrl = c.avatarConfig?.photoUrl || picOf(c);
      if (!photoUrl) return toast('Subí primero la foto en la carpeta Avatar para usarla en MI clon.');
      const phrases = cloneActivePhrases(c.cloneConfig || {});
      try {
        toast('🧬 Iniciando MI clon con las próximas 6 palabras sin grabar...');
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/generate`, {
          method: 'POST',
          body: JSON.stringify({
            phrases,
            unit: 'palabra',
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
      const inLook = S.matFolder === 'folder_avatar';
      const validClones = (c.uploads || []).filter(u => (isCloneUpload(u) || u.cloneLegacy || (inLook && isAvatarUpload(u) && u.type === 'video')) && u.cloneType !== 'complete');
      const cloneIdsSet = new Set(validClones.map(u => u.id));
      const uploadIds = [...(sel || [])].filter(id => cloneIdsSet.has(id));
      if (uploadIds.length < 2) return toast('Elegí al menos 2 clips de MI clon para unir en un video completo.');
      const cloneById = new Map(validClones.map(u => [u.id, u]));
      if (uploadIds.some(id => cloneById.get(id)?.cloneLegacy) && uploadIds.some(id => !cloneById.get(id)?.cloneLegacy)) return toast(inLook ? 'No mezcles clips viejos del clon con clips del Avatar: elegí solo de un grupo.' : 'No mezcles clips viejos del clon con palabras nuevas: elegí solo de un grupo.');
      if (inLook && new Set(uploadIds.map(id => cloneById.get(id)?.avatarLookId || '')).size > 1) return toast('No mezcles looks: elegí clips de un solo look.');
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
    theme: () => { window.ksTheme?.toggle(); S.menuOpen = false; renderHeader(); },
    focusAviso: () => { const i = $id('ksdAvisoInput'); if (i) { i.value = ''; i.focus(); } },
    sendAviso: async (el) => {
      const c = clientById(S.clientId), i = $id('ksdAvisoInput');
      const txt = String(i?.value || '').trim();
      if (!c || !txt) { i?.focus(); return toast('Escribí el aviso primero.'); }
      el.disabled = true;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/recommendations`, { method: 'POST', body: JSON.stringify({ title: txt.slice(0, 80), severity: 'info', message: txt }) });
        if (!res?.success) throw new Error(res?.error || 'No se pudo enviar el aviso');
        c.recommendations = res.recommendations || [res.recommendation, ...(c.recommendations || [])];
        try { await window.pushBridgeToCloud?.(); } catch {}
        toast(`✅ Aviso enviado al portal de ${handleOf(c)}`);
        renderScreen();
      } catch (err) { toast(String(err.message || err)); el.disabled = false; }
    },
    openFabrica: () => {
      const c = S.clientId ? clientById(S.clientId) : null;
      if (typeof window.openFabricaReelsView === 'function') {
        window.openFabricaReelsView(false, c ? { clientId: c.id } : {});
      } else {
        $id('openFabricaReelsBtn')?.click();
      }
    },
    openMaterial: (el) => {
      const c = clientById(S.clientId);
      if (!c) return;
      const kind = el?.dataset?.k || 'all';
      const ups = (c.uploads || []).filter(u => u.status !== 'trashed' && (u.targetFormat || 'feed') !== 'photo_bank');
      const weekAgo = Date.now() - 7 * 86400000;
      const upDate = (u) => u.uploadedAt || u.createdAt || '';
      let list = ups;
      let title = 'Material del cliente';
      let initialFilter = 'all';
      let emptyMsg = 'No hay material en este cliente.';
      if (kind === 'video') {
        list = ups.filter(u => u.type === 'video');
        title = 'Material del cliente · Videos';
        emptyMsg = 'No hay videos en el material de este cliente.';
      } else if (kind === 'photo') {
        list = ups.filter(u => u.type !== 'video');
        title = 'Material del cliente · Fotos';
        emptyMsg = 'No hay fotos en el material de este cliente.';
      } else if (kind === 'new') {
        list = ups.filter(u => !(u.usageCount > 0) && u.status !== 'used' && new Date(upDate(u)).getTime() >= weekAgo);
        title = 'Material del cliente · Nuevos (7 días)';
        emptyMsg = 'No hay material nuevo sin usar de los últimos 7 días.';
      }
      if (!list.length) return toast(emptyMsg);
      if (window.openAdminGalleryLightbox) {
        window.openAdminGalleryLightbox(list, 0, {
          initialView: list.length > 1 ? 'grid' : 'stage',
          initialFilter,
          title
        });
      }
    },
    cloneAutoTalkNow: (el) => {
      const c = clientById(S.clientId); if (!c) return;
      openCustomAutoTalkDialog(c, el?.dataset?.nextTopic || cloneTalksCache.get(c.id)?.auto?.nextTopic || '');
    },
    cloneTalkSave: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const entry = cloneTalksCache.get(c.id) || { talks: [] };
      const script = ($id('ksdTalkScript')?.value || '').trim();
      if (!script) return toast('Escribí la charla primero (una idea por renglón o en párrafos).');
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/talks`, {
          method: 'POST',
          body: JSON.stringify({
            id: entry.editId || undefined,
            title: $id('ksdTalkTitle')?.value || '',
            script,
            withConnectors: Boolean($id('ksdTalkConnectors')?.checked),
            joinMode: $id('ksdCloneJoinMode')?.value || c.cloneConfig?.joinMode || 'dinamico'
          })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo guardar la charla');
        entry.editId = ''; entry.draft = null;
        cloneTalksCache.set(c.id, entry);
        toast(`✅ Charla guardada: ${res.talk.phrases.length} frases, ${res.talk.missingCount} sin clip`);
        await loadCloneTalks(c);
      } catch (err) { toast(err.message); }
    },
    cloneTalkEdit: (el) => {
      const c = clientById(S.clientId); const entry = c && cloneTalksCache.get(c.id); if (!entry) return;
      entry.editId = el.dataset.talk; entry.draft = null;
      renderScreen();
      $id('ksdTalkScript')?.focus();
    },
    cloneTalkCancelEdit: () => {
      const entry = cloneTalksCache.get(S.clientId); if (!entry) return;
      entry.editId = ''; entry.draft = null;
      renderScreen();
    },
    cloneTalkDelete: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      const ok = await inAppQuestion({ title: 'Borrar charla', message: 'Se borra el guion. Los clips y el video ya creados quedan en MI clon.', confirmText: 'Borrar' });
      if (ok === null || ok === false) return;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/talks/${encodeURIComponent(el.dataset.talk)}`, { method: 'DELETE' }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo borrar');
        await loadCloneTalks(c);
      } catch (err) { toast(err.message); }
    },
    cloneTalkRun: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      if (!(c.avatarConfig?.photoUrl || picOf(c))) return toast('Subí primero la foto en la carpeta Avatar para grabar la charla.');
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/talks/${encodeURIComponent(el.dataset.talk)}/run`, {
          method: 'POST',
          body: JSON.stringify({
            // Las charlas viven en la carpeta Avatar: usan la voz e idioma del Avatar
            voiceStyle: $id('ksdAvatarVoice')?.value || c.avatarConfig?.voiceStyle || c.cloneConfig?.voiceStyle || 'natural',
            language: $id('ksdAvatarLang')?.value || c.avatarConfig?.language || c.cloneConfig?.language || 'es-AR',
            keepBackground: $id('ksdCloneKeepBg') ? $id('ksdCloneKeepBg').checked : (c.cloneConfig?.keepBackground !== false)
          })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar la charla');
        toast(res.message || '🎙️ Charla en marcha');
        await loadCloneTalks(c);
      } catch (err) { toast(err.message); }
    },
    cloneSayPlan: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const title = $id('ksdCloneSayTitle')?.value || '';
      const rawText = $id('ksdCloneSayText')?.value || '';
      const text = rawText.trim();
      cloneSayCache.set(c.id, { ...(cloneSayCache.get(c.id) || {}), title, text: rawText });
      if (!text) return toast('Escribí qué querés que diga tu clon.');
      try {
        const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/words/plan`, {
          method: 'POST',
          body: JSON.stringify({ text })
        }, true);
        if (!r?.success) throw new Error(r?.error || 'No se pudo revisar qué falta');
        cloneSayCache.set(c.id, { title, text: rawText, units: r.units || [], missingCount: r.missingCount || 0, takesNeeded: r.takesNeeded || 0, error: '' });
      } catch (err) {
        cloneSayCache.set(c.id, { title, text: rawText, units: [], missingCount: 0, takesNeeded: 0, error: err.message });
        toast(err.message);
      }
      renderScreen();
    },
    cloneSaySend: async () => {
      const c = clientById(S.clientId); if (!c) return;
      const title = $id('ksdCloneSayTitle')?.value || '';
      const rawText = $id('ksdCloneSayText')?.value || '';
      const text = rawText.trim();
      cloneSayCache.set(c.id, { ...(cloneSayCache.get(c.id) || {}), title, text: rawText });
      if (!text) return toast('Escribí qué querés que diga tu clon.');
      try {
        const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/words/say`, {
          method: 'POST',
          body: JSON.stringify({ text, title })
        }, true);
        if (!r?.success) throw new Error(r?.error || 'No se pudo crear el video');
        toast(r.message || '🎬 Tu clon está creando el video…');
        cloneSayCache.set(c.id, { title: '', text: '' });
        await loadCloneTalks(c);
      } catch (err) { toast(err.message); }
    },
    cloneTalkToFabrica: (el) => {
      const c = clientById(S.clientId); if (!c) return;
      const t = (cloneTalksCache.get(c.id)?.talks || []).find(x => x.id === el.dataset.talk);
      if (!t?.video?.url) return toast('Esta charla todavía no tiene video.');
      // La Fábrica (mismo sitio) lo levanta de acá y lo carga como video del reel
      try { localStorage.setItem('ks-fabrica-clone-talk', JSON.stringify({ clientId: c.id, url: t.video.url, title: t.title, at: Date.now() })); } catch {}
      ACTIONS.openFabrica();
      toast('🎬 Abriendo la charla en la Fábrica…');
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
    carDelete: async (el) => {
      const c = clientById(S.clientId), gid = el.dataset.gid; if (!c || !gid) return;
      const items = (c.uploads || []).filter(u => u.groupId === gid);
      if (!items.length) return;
      const name = items[0].groupName || `Carrusel ${items.length} fotos`;
      const ok = await inAppQuestion({ title: 'Eliminar carrusel', message: `¿Eliminar “${name}” y sus ${items.length} foto${items.length === 1 ? '' : 's'}? No se puede deshacer. Si ya estaba programado, el post queda sin esas fotos.`, confirmText: 'Eliminar' });
      if (ok === null || ok === false) return;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/uploads/bulk`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', ids: items.map(u => u.id) })
        });
        if (!res?.success) throw new Error(res?.error || 'No se pudo eliminar el carrusel');
        items.forEach(u => g('selectedUploadIds')?.delete(u.id));
        if (S.matFolder === gid) S.matFolder = 'folder_feed';
        toast(`🗑️ Carrusel eliminado (${res.count || items.length} fotos)`);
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
      if (ok === null || ok === false) return;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/uploads/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
        if (!res?.success) throw new Error(res?.error || 'No se pudo eliminar');
        g('selectedUploadIds')?.delete(item.id);
        toast('🗑️ Material eliminado definitivamente');
        await g('loadOverview')?.(true);
      } catch (err) { toast(String(err.message || err)); }
    },
    openGallery: () => {
      const list = Array.isArray(S.visibleGalleryAll) && S.visibleGalleryAll.length
        ? S.visibleGalleryAll
        : (Array.isArray(S.visibleGalleryItems) ? S.visibleGalleryItems : []);
      if (!list.length) return;
      if (window.openAdminGalleryLightbox) {
        const isSpecialFolder = SPECIAL_FOLDERS.has(S.matFolder);
        window.openAdminGalleryLightbox(list, 0, {
          initialView: list.length > 1 ? 'grid' : 'stage',
          initialFilter: isSpecialFolder ? 'all' : 'available',
          folderId: (S.matFolder && !isSpecialFolder) ? S.matFolder : '',
          flat: isSpecialFolder,
          title: S.visibleGalleryTitle || 'Material del cliente'
        });
      }
    },
    viewMedia: (el) => {
      const c = clientById(S.clientId);
      if (S.matFolder === 'folder_avatar') {
        const it = (c?.uploads || []).find(u => String(u.id) === String(el.dataset.id));
        if (it?.type === 'video' && it.url) return openVideoPopup(it);
      }
      const list = Array.isArray(S.visibleGalleryItems) && S.visibleGalleryItems.length
        ? S.visibleGalleryItems
        : (c?.uploads || []);
      const idx = list.findIndex(u => String(u.id) === String(el.dataset.id));
      if (idx >= 0 && window.openAdminGalleryLightbox) {
        window.openAdminGalleryLightbox(list, idx, {
          initialView: 'stage',
          initialFilter: 'all',
          flat: true,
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
    statDetail: (el) => {
      const kind = el?.dataset?.k || '';
      const cs = clients();
      let dlg = $id('ksdStatDetailDialog');
      if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'ksdStatDetailDialog';
        dlg.setAttribute('closedby', 'any');
        dlg.setAttribute('aria-labelledby', 'ksdStatDetailTitle');
        dlg.className = 'premium-dialog';
        dlg.style.cssText = 'max-width:760px;width:95vw;background:rgba(var(--ks-ground-rgb),0.97);border:1px solid rgba(var(--md-on-surface-rgb),0.18);padding:20px;';
        document.body.appendChild(dlg);
      }
      const goBtn = (cid, tab, label, cls = 'ghost') =>
        `<button type="button" class="ksx-act ${cls}" data-go-cid="${esc(cid)}" data-go-tab="${esc(tab)}">${esc(label)}</button>`;
      const emptyBox = (txt) => `<div style="padding:14px;color:var(--ks-text-muted);font-size:13px;border:1px dashed rgba(var(--ks-ink-rgb),0.12);border-radius:12px;">${txt}</div>`;
      const rowWrap = (c, middle, right) => `
        <div style="${T.row};align-items:center;justify-content:space-between;gap:12px;">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
            ${miniAvatar(c, 38)}
            <div style="min-width:0;flex:1;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(nameOf(c))}</span>
                <span class="ksx-body-sm">${esc(handleOf(c))}</span>
              </div>
              <div style="margin-top:3px;">${middle}</div>
            </div>
          </div>
          <div style="flex:0 0 auto;display:flex;align-items:center;gap:8px;">${right}</div>
        </div>`;

      let title = 'Detalle';
      let subtitle = '';
      let bodyHtml = '';

      if (kind === 'approvals') {
        const rows = cs.map(c => {
          const list = (c.posts || []).filter(p => p.status === 'pending_approval')
            .sort((a, b) => String(a.scheduledAt || '').localeCompare(String(b.scheduledAt || '')));
          return { c, list };
        }).filter(x => x.list.length > 0).sort((a, b) => b.list.length - a.list.length);
        const total = rows.reduce((s, r) => s + r.list.length, 0);
        title = `Para aprobar (${total})`;
        subtitle = 'Ordenado por clientes con más publicaciones esperando tu OK.';
        bodyHtml = rows.length ? rows.map(({ c, list }) => {
          const preview = list.slice(0, 2).map(p => `${typeLabel(p)}${p.scheduledAt ? ' · ' + whenLabel(p.scheduledAt) : ''}`).join(' — ');
          return rowWrap(c,
            `<span class="ksx-body-sm">${esc(preview)}${list.length > 2 ? ` · +${list.length - 2} más` : ''}</span>`,
            `<span class="ksx-pill sec lg">${list.length}</span>${goBtn(c.id, 'calendario', 'Revisar', 'pri')}`
          );
        }).join('') : emptyBox('No hay publicaciones pendientes de aprobación en ninguna cuenta. ✨');
      } else if (kind === 'messages') {
        const rows = cs.map(c => {
          const dms = unreadDms(c).length;
          const com = pendingComments(c);
          return { c, dms, com, total: dms + com };
        }).filter(x => x.total > 0).sort((a, b) => b.total - a.total);
        const totalAll = rows.reduce((s, r) => s + r.total, 0);
        title = `Mensajes sin responder (${totalAll})`;
        subtitle = 'Ordenado por clientes con más DMs y comentarios pendientes.';
        bodyHtml = rows.length ? rows.map(({ c, dms, com, total }) => {
          const detail = `${dms} DM${dms === 1 ? '' : 's'} · ${com} comentario${com === 1 ? '' : 's'}`;
          return rowWrap(c,
            `<span class="ksx-body-sm">${detail}</span>`,
            `<span class="ksx-pill pri lg">${total}</span>${goBtn(c.id, 'mensajes', 'Responder', 'pri')}`
          );
        }).join('') : emptyBox('Todos los DMs y comentarios están respondidos. ✨');
      } else if (kind === 'week') {
        const rows = cs.map(c => {
          const w = weekStats(c);
          const rem = Math.max(0, w.total - w.done);
          const pct = w.total ? Math.round(w.done / w.total * 100) : 0;
          return { c, w, rem, pct };
        }).sort((a, b) => b.rem - a.rem || b.w.total - a.w.total);
        const totalDone = rows.reduce((s, r) => s + r.w.done, 0);
        const totalAll = rows.reduce((s, r) => s + r.w.total, 0);
        title = `Progreso semanal (${totalDone} de ${totalAll})`;
        subtitle = 'Ordenado por clientes con más piezas restantes hasta el domingo.';
        bodyHtml = rows.length ? rows.map(({ c, w, rem, pct }) => {
          const bar = w.total
            ? `<div style="display:flex;align-items:center;gap:8px;"><span class="ksx-body-sm">${w.done} de ${w.total} hechas (${pct}%) · ${rem > 0 ? `<strong class="c-sec">${rem} restante${rem === 1 ? '' : 's'}</strong>` : '<strong class="c-ter">Completa</strong>'}</span><div class="ksx-bar sm${pct < 70 ? ' gold' : ''}"><div style="width:${pct}%"></div></div></div>`
            : `<span class="ksx-body-sm">Sin publicaciones programadas esta semana</span>`;
          return rowWrap(c, bar, goBtn(c.id, 'calendario', 'Abrir calendario', rem > 0 ? 'pri' : 'ghost'));
        }).join('') : emptyBox('Todavía no hay clientes cargados.');
      } else if (kind === 'billing') {
        const soon = [];
        const others = [];
        cs.forEach(c => {
          const b = billingInfo(c);
          if (b.days != null && b.days >= 0 && b.days <= 7) soon.push({ c, b });
          else if (b.text !== 'Al día') others.push({ c, b });
        });
        soon.sort((a, b) => (a.b.days ?? 99) - (b.b.days ?? 99));
        others.sort((a, b) => (a.b.days ?? 999) - (b.b.days ?? 999));
        title = `Cobros por vencer (${soon.length})`;
        subtitle = 'El contador muestra clientes que vencen en los próximos 7 días.';
        const soonHtml = soon.length ? soon.map(({ c, b }) => rowWrap(c,
          `<span class="ksx-body-sm">${esc(c.billing?.dueDate ? 'Vence: ' + c.billing.dueDate : 'Sin fecha')}</span>`,
          `<span class="ksx-pill sec lg">${esc(b.text)}</span>${goBtn(c.id, 'ajustes', 'Abrir ajustes', 'pri')}`
        )).join('') : emptyBox('No hay cobros que venzan en los próximos 7 días.');
        const othersHtml = others.length ? `
          <h3 style="margin:16px 0 8px;font-size:13.5px;color:var(--ks-gold-text);">Otros pagos pendientes / vencidos (${others.length})</h3>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${others.map(({ c, b }) => rowWrap(c,
              `<span class="ksx-body-sm">${esc(c.billing?.dueDate ? 'Vencimiento: ' + c.billing.dueDate : 'Sin fecha asignada')}</span>`,
              `<span class="ksx-pill ${b.text === 'Vencido' ? 'err' : 'sec'} lg">${esc(b.text)}</span>${goBtn(c.id, 'ajustes', 'Gestionar', 'ghost')}`
            )).join('')}
          </div>` : '';
        bodyHtml = `<h3 style="margin:0 0 8px;font-size:13.5px;color:var(--md-on-surface);">Próximos 7 días (${soon.length})</h3><div style="display:flex;flex-direction:column;gap:8px;">${soonHtml}</div>${othersHtml}`;
      } else if (kind === 'accounts') {
        const rows = cs.map(c => {
          const appr = (c.posts || []).filter(p => p.status === 'pending_approval').length;
          const dms = unreadDms(c).length;
          const com = pendingComments(c);
          return { c, appr, dms, com, score: appr * 2 + dms + com };
        }).sort((a, b) => b.score - a.score || nameOf(a.c).localeCompare(nameOf(b.c)));
        title = `Cuentas activas (${rows.length})`;
        subtitle = 'Ordenadas por mayor demanda (aprobaciones, DMs y comentarios pendientes).';
        bodyHtml = rows.length ? rows.map(({ c, appr, dms, com }) => {
          const tags = [
            appr ? `<span class="ksx-pill sec">${appr} por aprobar</span>` : '',
            dms ? `<span class="ksx-pill pri">${dms} DM${dms === 1 ? '' : 's'}</span>` : '',
            com ? `<span class="ksx-pill neu">${com} com.</span>` : '',
            !isConnected(c) ? `<span class="ksx-pill err">Sin IG</span>` : ''
          ].filter(Boolean).join(' ') || `<span class="ksx-body-sm c-ter">Todo al día</span>`;
          return rowWrap(c, `<div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center">${tags}</div>`, goBtn(c.id, 'todo', 'Abrir ficha', appr || dms ? 'pri' : 'ghost'));
        }).join('') : emptyBox('Todavía no hay clientes cargados.');
      } else if (kind === 'igStatus') {
        const disc = cs.filter(c => !isConnected(c));
        const conn = cs.filter(c => isConnected(c));
        title = `Conexión de Instagram (${conn.length} de ${cs.length})`;
        subtitle = 'Primero las cuentas sin conectar para resolverlas rápido.';
        const discHtml = disc.length ? disc.map(c => rowWrap(c,
          `<span class="ksx-body-sm c-err">Falta vincular Meta API, Composio o Chrome</span>`,
          goBtn(c.id, 'ajustes', 'Conectar', 'pri')
        )).join('') : emptyBox('Todas las cuentas tienen Instagram conectado. ✨');
        const connHtml = conn.length ? `<h3 style="margin:16px 0 8px;font-size:13.5px;color:var(--ks-green-text);">Conectadas (${conn.length})</h3><div style="display:flex;flex-direction:column;gap:8px;">${conn.map(c => {
          const [, label] = connChip(c);
          return rowWrap(c, `<span class="ksx-pill ter">${esc(label)}</span>`, goBtn(c.id, 'ajustes', 'Ajustes', 'ghost'));
        }).join('')}</div>` : '';
        bodyHtml = `<h3 style="margin:0 0 8px;font-size:13.5px;color:var(--md-error);">Sin conectar (${disc.length})</h3><div style="display:flex;flex-direction:column;gap:8px;">${discHtml}</div>${connHtml}`;
      } else if (kind === 'billingAll') {
        const manage = [], ok = [];
        cs.forEach(c => {
          const b = billingInfo(c);
          if (b.text === 'Al día') ok.push({ c, b });
          else manage.push({ c, b });
        });
        manage.sort((a, b) => (a.b.days ?? 999) - (b.b.days ?? 999));
        title = `Abonos y cobros (${ok.length} al día)`;
        subtitle = 'Primero los clientes con pago vencido o pendiente de gestionar.';
        const mHtml = manage.length ? manage.map(({ c, b }) => rowWrap(c,
          `<span class="ksx-body-sm">${esc(c.billing?.dueDate ? 'Vencimiento: ' + c.billing.dueDate : 'Sin fecha asignada')}</span>`,
          `<span class="ksx-pill ${b.text === 'Vencido' ? 'err' : 'sec'} lg">${esc(b.text)}</span>${goBtn(c.id, 'ajustes', 'Gestionar', 'pri')}`
        )).join('') : emptyBox('Todos los abonos están al día. ✨');
        const okHtml = ok.length ? `<h3 style="margin:16px 0 8px;font-size:13.5px;color:var(--ks-green-text);">Al día (${ok.length})</h3><div style="display:flex;flex-direction:column;gap:8px;">${ok.map(({ c }) => rowWrap(c,
          `<span class="ksx-body-sm c-ter">Plan ${esc(c.plan?.name || 'Mensual')}</span>`,
          goBtn(c.id, 'ajustes', 'Ver ficha', 'ghost')
        )).join('')}</div>` : '';
        bodyHtml = `<h3 style="margin:0 0 8px;font-size:13.5px;color:var(--ks-gold-text);">Por gestionar (${manage.length})</h3><div style="display:flex;flex-direction:column;gap:8px;">${mHtml}</div>${okHtml}`;
      } else if (kind === 'unscheduled') {
        const nowMs = Date.now();
        const unsched = cs.filter(c => !(c.posts || []).some(p => PENDING.includes(p.status) && p.scheduledAt && new Date(p.scheduledAt).getTime() >= nowMs - 3600000));
        title = `Sin programar (${unsched.length})`;
        subtitle = 'Cuentas que no tienen publicaciones futuras en la cola.';
        bodyHtml = unsched.length ? unsched.map(c => rowWrap(c,
          `<span class="ksx-body-sm">${isConnected(c) ? 'Sin cola próxima' : 'Además espera conexión de IG'}</span>`,
          goBtn(c.id, 'contenido', 'Crear contenido', 'pri')
        )).join('') : emptyBox('Todas las cuentas tienen publicaciones futuras programadas. ✨');
      } else if (kind.startsWith('bots')) {
        const rows = botRows();
        const map = {
          botsRun: ['Trabajando ahora', ['running'], 'Bots usando Chrome en este momento.'],
          botsWait: ['Esperando turno', ['waiting'], 'Bots en cola esperando a que se libere Chrome.'],
          botsAttn: ['Salteados / errores', ['skipped', 'error'], 'Ejecuciones que requieren revisar la cuenta o el perfil.'],
          botsDone: ['Terminados hoy', ['done'], 'Ejecuciones completadas correctamente hoy.']
        };
        const [t, states, sub] = map[kind] || ['Bots', [], ''];
        const filtered = rows.filter(r => states.includes(r.state));
        title = `${t} (${filtered.length})`;
        subtitle = sub;
        bodyHtml = filtered.length ? filtered.map(r => `<div style="${T.row};align-items:center;justify-content:space-between;gap:12px;">
          <div style="min-width:0;flex:1;">
            <div style="font-weight:700;font-size:13.5px;">${esc(r.title)}${r.who && !r.title.includes(r.who) ? ` · <span class="ksx-body-sm">${esc(r.who)}</span>` : ''}</div>
            <div class="ksx-body-sm" style="margin-top:2px;">${esc(r.why || (r.startedAt ? ago(r.startedAt) : ''))}</div>
          </div>
          ${r.cid ? goBtn(r.cid, 'ajustes', 'Abrir cuenta', states.includes('skipped') || states.includes('error') ? 'pri' : 'ghost') : ''}
        </div>`).join('') : emptyBox('No hay bots en este estado.');
      } else {
        return;
      }

      dlg.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;">
          <div>
            <h2 id="ksdStatDetailTitle" style="margin:0;font-family:'Playfair Display',serif;font-style:italic;font-size:21px;">${esc(title)}</h2>
            ${subtitle ? `<p class="ksx-body-sm" style="margin:4px 0 0;">${esc(subtitle)}</p>` : ''}
          </div>
          <button type="button" id="ksdStatDetailCloseBtn" class="btn btn-outline btn-icon" aria-label="Cerrar">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:60vh;overflow-y:auto;">${bodyHtml}</div>`;
      dlg.querySelector('#ksdStatDetailCloseBtn').onclick = () => dlg.close();
      dlg.querySelectorAll('[data-go-cid]').forEach(btn => {
        btn.onclick = () => {
          dlg.close();
          openClient(btn.dataset.goCid, btn.dataset.goTab || 'todo');
        };
      });
      dlg.showModal();
    },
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
              <button type="button" class="ksx-act ghost" data-go-cid="${esc(c.id)}" data-go-tab="publicados">Abrir</button>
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
                <span style="font-size:11px;color:var(--ks-text-soft);">${p.status === 'pending_approval' ? 'Por aprobar' : p.status === 'publishing' ? 'Publicando…' : p.status === 'pending_publish' ? 'Lista para publicar' : 'Programada'}</span>
                <button type="button" class="ksx-act ${p.status === 'pending_approval' ? 'pri' : 'ghost'}" data-go-cid="${esc(c.id)}" data-go-tab="calendario">${p.status === 'pending_approval' ? 'Revisar' : 'Abrir'}</button>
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
      dlg.querySelectorAll('[data-go-cid]').forEach(btn => {
        btn.onclick = () => {
          dlg.close();
          openClient(btn.dataset.goCid, btn.dataset.goTab || 'calendario');
        };
      });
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
    openIgPost: (el) => {
      const c = clientById(el.dataset.cid) || clientById(S.clientId);
      const p = c && (c.posts || []).find(x => String(x.id) === String(el.dataset.pid));
      if (c && p) openIgPostModal(c, p);
    },
    pick: (el) => { window.toggleUploadSelection?.(el.dataset.id); renderScreen(); },
    clearSel: () => { $id('clearSelectedUploadsBtn')?.click(); renderScreen(); },
    calMonth: (el) => { S.calM += Number(el.dataset.d); if (S.calM < 0) { S.calM = 11; S.calY--; } if (S.calM > 11) { S.calM = 0; S.calY++; } renderScreen(); },
    calDay: (el) => {
      const ds = el.dataset.d;
      S.calDay = ds;
      renderScreen();
      const c = clientById(S.clientId);
      const hasPosts = (c?.posts || []).some(p => dayOf(postDate(p)) === ds);
      if (hasPosts && typeof window.openAdminCalendarDayModal === 'function') {
        window.openAdminCalendarDayModal(ds);
      }
    },
    preview: (el) => window.openPendingPreviewModal?.(el.dataset.id),
    deletePost: (el) => { if (el?.dataset?.id) window.deleteClientPost?.(el.dataset.id); },
    pendToggle: (el) => {
      const id = String(el?.dataset?.id || '');
      if (!id) return;
      if (S.pendingSel.has(id)) S.pendingSel.delete(id); else S.pendingSel.add(id);
      renderScreen();
    },
    pendSelectAll: () => {
      const ids = Array.isArray(S.lastNoDateIds) ? S.lastNoDateIds : [];
      ids.forEach(id => S.pendingSel.add(String(id)));
      renderScreen();
    },
    pendClear: () => { S.pendingSel.clear(); renderScreen(); },
    pendApproveSel: async () => {
      const c = clientById(S.clientId);
      const ids = [...S.pendingSel];
      if (!c || !ids.length) return;
      let ok = 0;
      for (const id of ids) {
        try {
          const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/posts/${id}/approve`, { method: 'POST' });
          if (r?.success) ok++;
        } catch {}
      }
      S.pendingSel.clear();
      toast(`✅ ${ok} publicación(es) aprobada(s) y programada(s)`);
      await g('loadOverview')?.(true);
    },
    pendDeleteSel: async () => {
      const c = clientById(S.clientId);
      const ids = [...S.pendingSel];
      if (!c || !ids.length) return;
      const okConfirm = await inAppQuestion({ title: 'Borrar seleccionadas', message: `¿Seguro que querés borrar ${ids.length} publicación(es) sin fecha?`, confirmText: `Borrar ${ids.length}` });
      if (okConfirm === null || okConfirm === false) return;
      let ok = 0;
      for (const id of ids) {
        try {
          const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/posts/${id}`, { method: 'DELETE' });
          if (r?.success) ok++;
        } catch {}
      }
      S.pendingSel.clear();
      toast(`🗑️ ${ok} publicación(es) borrada(s)`);
      await g('loadOverview')?.(true);
    },
    setProductionMode: async (el) => {
      const c = clientById(S.clientId);
      const mode = el?.dataset?.mode;
      if (!c || !mode) return;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/auto-content-config`, {
          method: 'PUT',
          body: JSON.stringify({ productionMode: mode })
        });
        if (!res?.success) throw new Error(res?.error || 'No se pudo cambiar el modo de producción');
        c.autoContentConfig = res.autoContentConfig;
        const labels = {
          client_as_is: 'Usar material tal cual lo envía',
          client_to_factory: 'Usar material para generar contenido',
          factory_full: 'Generar todo con nuestra fábrica (100% orgánico)'
        };
        toast(`✅ Modo activo: ${labels[mode] || mode}`);
        renderScreen();
      } catch (err) { toast(String(err.message || err)); }
    },
    toggleAutoContent: async (el) => {
      const c = clientById(S.clientId);
      const key = el?.dataset?.key;
      if (!c || !key) return;
      const curCfg = c.autoContentConfig || {};
      const curVal = key === 'useClientReelsFolder' ? (curCfg.useClientReelsFolder !== false) : Boolean(curCfg[key]);
      const nextVal = !curVal;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/auto-content-config`, {
          method: 'PUT',
          body: JSON.stringify({ [key]: nextVal })
        });
        if (!res?.success) throw new Error(res?.error || 'No se pudo guardar el ajuste');
        c.autoContentConfig = res.autoContentConfig;
        const labels = {
          useClientReelsFolder: 'Auto-Reels con carpeta Reels',
          autoCarouselsFromFeed: 'Auto-Carruseles desde Feed',
          autoDailyStories: 'Auto-Historias diarias (frases + stock)',
          autoAvatarDaily: 'Auto-Avatar diario',
          autoChatgptCarousels: 'Auto-Carruseles con Meta AI',
          autoFactoryReels: 'Auto-Reels orgánicos con Avatar y guion',
          autoCloudflareImages: 'Banco diario de imágenes (Cloudflare)',
          autoCartoonFlow: 'Videos animados automáticos (Google Flow)'
        };
        toast(`${nextVal ? '🟢 Activado' : '⏸ Pausado'}: ${labels[key] || key}`);
        renderScreen();
      } catch (err) { toast(String(err.message || err)); }
    },
    chatgptGenerateCarousel: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      const provider = el?.dataset?.provider || 'auto';
      const label = provider === 'meta' ? 'Meta AI' : 'ChatGPT';
      if (el) { el.disabled = true; el.textContent = `⏳ Iniciando ${label}…`; }
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/carousels/chatgpt-generate`, {
          method: 'POST',
          body: JSON.stringify({ sheets: 1, provider })
        }, true);
        if (!res?.success) throw new Error(res?.error || `No se pudo iniciar ${label}`);
        c.chatgptCarouselStatus = { state: 'running', provider: res.provider || provider, topic: res.topic, message: res.message };
        toast(`🎨 ${res.message || `Bot ${label} iniciado en el perfil del cliente.`}`);
        setTimeout(() => g('loadOverview')?.(true), 2500);
      } catch (err) { toast(String(err.message || err)); }
      finally { renderScreen(); }
    },
    autoGenerateCarousels: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      const gid = el?.dataset?.gid || '';
      if (el) { el.disabled = true; el.textContent = '⏳ Armando…'; }
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/carousels/auto-generate`, {
          method: 'POST',
          body: JSON.stringify(gid ? { groupId: gid, maxPerRun: 1 } : { maxPerRun: 3 })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudieron armar los carruseles');
        toast(res.createdCount > 0 ? `🧩 ${res.createdCount} carrusel(es) creado(s) en Pendiente de aprobación` : (res.message || 'No hay subcarpetas nuevas pendientes.'));
        await g('loadOverview')?.(true);
      } catch (err) { toast(String(err.message || err)); }
      finally { renderScreen(); }
    },
    factoryGenerateCarousel: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      const count = await askFactoryCount('carruseles', 10, 3);
      if (!count) return;
      if (el) { el.disabled = true; el.textContent = '⏳ Enviando…'; }
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/carousels/factory-generate`, {
          method: 'POST',
          body: JSON.stringify({ count, slides: 4 })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'La Fábrica no pudo tomar el pedido');
        toast(`🏭 La Fábrica está armando ${count} carrusel(es) (1-2 min cada uno). Van apareciendo en el calendario y te aviso al terminar.`);
      } catch (err) { toast(String(err.message || err)); }
      finally { renderScreen(); }
    },
    factoryRequestReels: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      const count = await askFactoryCount('reels', 10, 3);
      if (!count) return;
      if (el) { el.disabled = true; el.textContent = '⏳ Enviando…'; }
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/reels-factory/queue`, {
          method: 'POST',
          body: JSON.stringify({ count })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo mandar el pedido a la cola');
        toast(`🏭 Pedido de ${count} reel(s) enviado a la cola de la Fábrica. Se renderizan de a uno.`);
      } catch (err) { toast(String(err.message || err)); }
      finally { renderScreen(); }
    },
    factoryRequestStories: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      const count = await askFactoryCount('historias', 8, 4, 'Cuántas');
      if (!count) return;
      if (el) { el.disabled = true; el.textContent = '⏳ Creando…'; }
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/stories/auto-generate`, {
          method: 'POST',
          body: JSON.stringify({ count })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudieron crear las Historias');
        toast(res.createdCount > 0 ? `◎ La Fábrica creó ${res.createdCount} historia(s) y las programó` : (res.message || 'No quedan horarios libres para más historias.'));
        await g('loadOverview')?.(true);
      } catch (err) { toast(String(err.message || err)); }
      finally { renderScreen(); }
    },
    autoGenerateStories: async (el) => {
      const c = clientById(S.clientId); if (!c) return;
      if (el) { el.disabled = true; el.textContent = '⏳ Generando…'; }
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/stories/auto-generate`, {
          method: 'POST',
          body: JSON.stringify({})
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudieron generar las Historias');
        toast(res.createdCount > 0 ? `◎ ${res.createdCount} historia(s) creada(s) y programada(s) por API` : (res.message || 'El cupo diario de hoy ya está cubierto.'));
        await g('loadOverview')?.(true);
      } catch (err) { toast(String(err.message || err)); }
      finally { renderScreen(); }
    },
    uploadToFolder: (el) => {
      const cat = el?.dataset?.cat || 'feed';
      $id('adminUploadMediaBtn')?.click();
      setTimeout(() => { window.selectAdminUploadFormat?.(cat); }, 80);
    },
    republish: (el) => window.republishClientPost?.(el.dataset.id, 'now'),
    schedule: (el) => {
      $id('openComposerModalBtn')?.click();
      setTimeout(() => { const i = $id('postScheduledAt'); if (i) { i.value = `${el.dataset.d}T12:00`; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); } }, 250);
    },
    optimizeCalendar: async (el) => {
      const cid = el?.dataset?.cid || S.clientId;
      if (!cid) return;
      const prevTxt = el.textContent;
      el.disabled = true;
      el.textContent = 'Ordenando…';
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${encodeURIComponent(cid)}/calendar/optimize`, { method: 'POST' });
        if (!res?.success) throw new Error(res?.error || 'No se pudo ordenar el calendario');
        toast(`✨ ${res.summary || 'Calendario ordenado'}`);
        await g('loadOverview')?.(true);
      } catch (err) {
        toast(String(err.message || err));
      } finally {
        el.disabled = false;
        el.textContent = prevTxt;
      }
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
        const currentMode = c.igPublishMode === 'browser' ? 'chrome' : (c.igPublishMode || 'auto');
        if (d.mode !== currentMode) {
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
    dossierGroup: (el) => {
      const grp = el.dataset.group;
      if (!grp) return;
      S.dossierGroup = grp;
      S.dossierShowAll = false;
      const root = el.closest('.ksdos-card');
      if (!root) return renderScreen();
      root.querySelectorAll('.ksdos-tab').forEach(b => {
        const on = b.dataset.group === grp;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
      });
      root.querySelectorAll('.ksdos-group').forEach(g => {
        if (g.id === 'dossier-' + grp) g.removeAttribute('hidden');
        else g.setAttribute('hidden', '');
      });
      const more = root.querySelector('.ksdos-more');
      if (more) more.textContent = 'Ver los 8 bloques →';
    },
    dossierToggleAll: (el) => {
      S.dossierShowAll = !S.dossierShowAll;
      const root = el.closest('.ksdos-card');
      if (!root) return renderScreen();
      const activeGroup = S.dossierGroup || 'base';
      root.querySelectorAll('.ksdos-group').forEach(g => {
        if (S.dossierShowAll || g.id === 'dossier-' + activeGroup) g.removeAttribute('hidden');
        else g.setAttribute('hidden', '');
      });
      root.querySelectorAll('.ksdos-tab').forEach(b => {
        const on = !S.dossierShowAll && b.dataset.group === activeGroup;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
      });
      el.textContent = S.dossierShowAll ? 'Ver resumido →' : 'Ver los 8 bloques →';
    },
    dossierEditBlock: (el) => {
      const target = el.dataset.target;
      if (!target) return;
      const ta = $id(target);
      const view = $id(target + 'View');
      if (!ta || !view) return;
      S.dossierEditing = S.dossierEditing || {};
      const next = !S.dossierEditing[target];
      S.dossierEditing[target] = next;
      if (next) {
        view.setAttribute('hidden', '');
        ta.removeAttribute('hidden');
        el.classList.add('is-active');
        el.innerHTML = ic('check');
        el.dataset.tip = 'Listo';
        el.title = 'Listo';
        const blockTitle = el.closest('.ksdos-blk')?.querySelector('h3')?.textContent || '';
        el.setAttribute('aria-label', blockTitle ? 'Terminar edición de ' + blockTitle : 'Listo');
        ta.focus();
      } else {
        const items = String(ta.value || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        view.innerHTML = renderDossierListHtml(items, el.dataset.tone || 'ter', el.dataset.empty || '', el.dataset.danger === '1');
        ta.setAttribute('hidden', '');
        view.removeAttribute('hidden');
        el.classList.remove('is-active');
        el.innerHTML = ic('edit');
        const tip = el.closest('.ksdos-blk')?.querySelector('h3')?.textContent || 'Editar';
        el.dataset.tip = 'Editar ' + tip.toLowerCase();
        el.title = el.dataset.tip;
        el.setAttribute('aria-label', el.dataset.tip);
      }
    },
    researchDossier: async (el) => {
      const cid = el.dataset.id; const c = clientById(cid); if (!c) return;
      el.disabled = true; const prev = el.innerHTML; el.innerHTML = `${ic('hourglass_top', 'c-sec')}<span>Investigando...</span>`;
      try {
        const res = await g('apiAdmin')(`/api/agency/admin/clients/${cid}/dossier/research`, { method: 'POST', body: JSON.stringify({}) });
        if (!res.success) throw new Error(res.error || 'No se pudo investigar');
        c.nicheDossier = res.dossier;
        S.dossierEditing = {};
        toast(`✅ Nicho investigado con ${res.provider || 'IA'}`);
        renderScreen();
      } catch (err) { toast('❌ ' + (err.message || err)); el.disabled = false; el.innerHTML = prev; }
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
        S.dossierEditing = {};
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
      if (e.key === 'Enter' && (e.target.id === 'ksdNewSeriesTitle' || e.target.id === 'ksdNewSeriesPremise')) {
        e.preventDefault();
        const addBtn = e.target.closest('.ksdos-series-add')?.querySelector('[data-a="addSeries"]');
        if (addBtn) ACTIONS.addSeries?.(addBtn);
        return;
      }
      if ((e.key !== 'Enter' && e.key !== ' ') || e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      const el = e.target.closest('[role="link"][data-a], [role="button"][data-a]');
      if (el) {
        if (e.key === ' ') e.preventDefault();
        ACTIONS[el.dataset.a]?.(el);
      }
    });
    root.addEventListener('input', (e) => {
      if (e.target.id === 'ksdSearch') { S.search = e.target.value; const b = $id('ksdClientsBody'); if (b) b.innerHTML = clientRows(); }
      // Borrador de la charla: sobrevive a los repintados del panel
      if (e.target.id === 'ksdTalkTitle' || e.target.id === 'ksdTalkScript' || e.target.id === 'ksdTalkConnectors') {
        const entry = cloneTalksCache.get(S.clientId);
        if (entry) entry.draft = { title: $id('ksdTalkTitle')?.value || '', script: $id('ksdTalkScript')?.value || '', connectors: Boolean($id('ksdTalkConnectors')?.checked) };
      }
      // Borrador de «Que tu clon diga…»: sobrevive a los repintados del panel
      if (e.target.id === 'ksdCloneSayTitle' || e.target.id === 'ksdCloneSayText') {
        cloneSayCache.set(S.clientId, { ...(cloneSayCache.get(S.clientId) || {}), title: $id('ksdCloneSayTitle')?.value || '', text: $id('ksdCloneSayText')?.value || '' });
      }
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
      if (e.target.dataset?.avatarScene) {
        const c = clientById(S.clientId);
        if (!c) return;
        const k = e.target.dataset.avatarScene;
        if (k === 'keepPhoto') {
          const on = Boolean(e.target.checked);
          setAvatarScene(c.id, { keepPhoto: on });
          toast(on ? '📷 Se mantiene también el fondo y la luz de la foto' : '🎬 Volvió el modo con escenario rotativo');
          renderScreen();
          return;
        }
        setAvatarScene(c.id, { [k]: k === 'extra' ? String(e.target.value || '').trim().slice(0, 300) : e.target.value });
        toast(e.target.value ? '🎬 Guardado: los próximos videos usan esto' : '🔀 En automático: cambia en cada video');
        renderScreen();
        return;
      }
      if (e.target.id === 'ksdAvatarWhiteShirt') {
        const c = clientById(S.clientId);
        if (!c) return;
        const on = Boolean(e.target.checked);
        try {
          const saved = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar-config`, { method: 'PUT', body: JSON.stringify({ forceWhiteShirt: on }) });
          if (saved?.success) {
            c.avatarConfig = saved.avatarConfig;
            invalidateAvatarInventory(c.id);
            renderScreen();
            toast(on ? `👕 Vestimenta fijada para este cliente: ${avatarOutfitLabel(c)}` : '📷 Vestimenta libre: se mantiene la ropa de su foto');
          } else throw new Error(saved?.error || 'No se pudo guardar');
        } catch (err) {
          e.target.checked = !on;
          toast(err.message);
        }
        return;
      }
      if (e.target.id === 'ksdAvatarOutfit') {
        const c = clientById(S.clientId);
        if (!c) return;
        const outfit = String(e.target.value || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (outfit === avatarFixedOutfit(c)) return;
        try {
          // Escribir una prenda la deja fijada (si estaba apagado, se prende).
          const saved = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/avatar-config`, { method: 'PUT', body: JSON.stringify({ fixedOutfit: outfit, forceWhiteShirt: true }) });
          if (saved?.success) {
            c.avatarConfig = saved.avatarConfig;
            invalidateAvatarInventory(c.id);
            renderScreen();
            toast(`👕 Vestimenta fijada: ${avatarOutfitLabel(c)}. Los videos nuevos y las charlas la usan.`);
          } else throw new Error(saved?.error || 'No se pudo guardar');
        } catch (err) {
          e.target.value = avatarFixedOutfit(c);
          toast(err.message);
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
      if (e.target.id === 'ksdAutoTalks') {
        const c = clientById(S.clientId);
        if (!c) return;
        try {
          const r = await g('apiAdmin')(`/api/agency/admin/clients/${c.id}/clone/auto-talks`, { method: 'POST', body: JSON.stringify({ enabled: e.target.checked }) });
          if (!r?.success) throw new Error(r?.error || 'No se pudo guardar');
          toast(e.target.checked ? '🤖 Charla diaria activada' : '⏸️ Charla diaria pausada');
          loadCloneTalks(c);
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
            // Si Cloudinary rechaza (cuenta bloqueada: «action is disabled»), la foto va directo al servidor.
            try {
              const up = await window.KSDirectUpload.upload(file, { folder: 'karen-studio/avatars' });
              photoUrl = up.url;
            } catch (upErr) {
              console.warn('[Avatar] Subida directa falló, se manda al servidor:', upErr?.message || upErr);
            }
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
    const FIXED_DEST_MAP = { folder_feed: 'feed', folder_story: 'story', folder_reel: 'reel' };
    root.addEventListener('dragover', (e) => {
      const chip = e.target.closest('[data-a="matFilter"][data-k="trashed"]');
      const fixed = e.target.closest('[data-a="openFolder"][data-gid="folder_feed"], [data-a="openFolder"][data-gid="folder_story"], [data-a="openFolder"][data-gid="folder_reel"]');
      const folder = e.target.closest('[data-a="openFolder"][data-gid]:not([data-gid="folder_avatar"]):not([data-gid="folder_mi_clon"]):not([data-gid="folder_feed"]):not([data-gid="folder_story"]):not([data-gid="folder_reel"])');
      if (!chip && !folder && !fixed) return;
      e.preventDefault();
      if (chip) chip.style.outline = '2px solid #fb7185';
      if (fixed) fixed.style.outline = '2px solid #10b981';
      if (folder) folder.style.outline = '2px solid #f5b942';
    });
    root.addEventListener('dragleave', (e) => {
      const chip = e.target.closest('[data-a="matFilter"][data-k="trashed"]');
      const fixed = e.target.closest('[data-a="openFolder"][data-gid="folder_feed"], [data-a="openFolder"][data-gid="folder_story"], [data-a="openFolder"][data-gid="folder_reel"]');
      const folder = e.target.closest('[data-a="openFolder"][data-gid]:not([data-gid="folder_avatar"]):not([data-gid="folder_mi_clon"]):not([data-gid="folder_feed"]):not([data-gid="folder_story"]):not([data-gid="folder_reel"])');
      if (chip) chip.style.outline = '';
      if (fixed) fixed.style.outline = '';
      if (folder) folder.style.outline = '';
    });
    root.addEventListener('drop', async (e) => {
      const chip = e.target.closest('[data-a="matFilter"][data-k="trashed"]');
      const fixed = e.target.closest('[data-a="openFolder"][data-gid="folder_feed"], [data-a="openFolder"][data-gid="folder_story"], [data-a="openFolder"][data-gid="folder_reel"]');
      const folder = e.target.closest('[data-a="openFolder"][data-gid]:not([data-gid="folder_avatar"]):not([data-gid="folder_mi_clon"]):not([data-gid="folder_feed"]):not([data-gid="folder_story"]):not([data-gid="folder_reel"])');
      if (!chip && !folder && !fixed) return;
      e.preventDefault();
      if (chip) chip.style.outline = '';
      if (fixed) fixed.style.outline = '';
      if (folder) folder.style.outline = '';
      const dragId = e.dataTransfer?.getData('text/plain') || window._adminDraggingUploadId || '';
      window._adminDraggingUploadId = '';
      const sel = g('selectedUploadIds');
      const ids = dragId && sel?.has?.(dragId) ? [...sel] : (dragId ? [dragId] : []);
      if (!ids.length) return;
      if (fixed) {
        const dest = FIXED_DEST_MAP[fixed.dataset.gid];
        if (dest && typeof window.moveAdminUploadsTo === 'function') {
          await window.moveAdminUploadsTo(ids, dest);
        }
        return;
      }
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
        if (!inside) { S.section = 'clientes'; S.clientId = id; S.tab = mapTab(opts?.tab); S.draft = null; S.calDay = ''; S.dossierGroup = 'base'; S.dossierShowAll = false; S.dossierEditing = {}; renderAll(); }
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
