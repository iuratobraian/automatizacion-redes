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
  const SECTIONS = [['inicio', 'Inicio'], ['clientes', 'Clientes'], ['contenido', 'Contenido'], ['prospectos', 'Prospectos'], ['bots', 'Bots'], ['agencia', 'Agencia']];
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
    card: 'padding:20px;border-radius:18px;background:rgba(14,21,46,0.55);border:1px solid rgba(255,255,255,0.1);display:flex;flex-direction:column;gap:10px',
    row: 'display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;background:#090f24',
    h2: "margin:0;font-family:'Playfair Display',serif;font-size:20px",
    muted: 'color:#94a3b8;font-size:13px',
    btnGold: 'height:44px;padding:0 16px;border-radius:10px;border:0;background:#f5b942;color:#040712;font-weight:700',
    btnGhost: 'height:44px;padding:0 14px;border-radius:10px;border:1px solid rgba(255,255,255,0.14);background:transparent;color:#f8fafc',
    btnBox: 'height:44px;padding:0 16px;border-radius:12px;border:1px solid rgba(255,255,255,0.14);background:#0b1228;color:#f8fafc;font-weight:600',
    btnGrad: 'height:44px;padding:0 18px;border-radius:12px;border:0;background:linear-gradient(135deg,#e11d89,#f5b942);color:#fff;font-weight:700;font-size:14px;box-shadow:0 6px 20px rgba(225,29,137,0.28)',
    ok: 'padding:4px 10px;border-radius:999px;background:rgba(16,185,129,0.12);color:#6ee7b7;font-size:12px',
    bad: 'padding:4px 10px;border-radius:999px;background:rgba(251,113,133,0.14);color:#fda4af;font-size:12px',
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
    if (days != null && days < 0 && !paid) return { text: 'Vencido', color: '#fda4af', days };
    if (days != null && days >= 0 && days <= 7) return { text: days === 0 ? 'Vence hoy' : `Vence en ${days} día${days === 1 ? '' : 's'}`, color: '#fde68a', days };
    if (paid || !due) return { text: 'Al día', color: '#6ee7b7', days };
    return { text: 'Pago pendiente', color: '#fde68a', days };
  }
  function nextPostLabel(c) {
    const now = Date.now();
    const next = (c.posts || []).filter(p => PENDING.includes(p.status) && p.scheduledAt && new Date(p.scheduledAt).getTime() >= now - 3600000)
      .sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt)))[0];
    if (!next) return isConnected(c) ? ['Sin programar', '#94a3b8'] : ['Espera conexión', '#94a3b8'];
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
    el.innerHTML = `
            <header class="ksd-hdr" style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px 24px 12px;text-align:center">
        <div data-a="nav" data-k="inicio" style="display:flex;align-items:center;justify-content:center;gap:14px;cursor:pointer">
          <img src="/agency-assets/karen-ks-logo.webp" alt="KS" style="height:54px;width:auto;display:block">
          <div style="text-align:left"><div style="font-size:11px;letter-spacing:0.2em;color:#f5b942;font-weight:700">CENTRO DE MANDO</div><strong style="font-size:20px;font-family:'Playfair Display',serif">Karen Studio</strong></div>
        </div>
        <div class="ksd-hdr-row" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:14px 22px"><nav class="ksd-nav" aria-label="Secciones" style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center">
          ${SECTIONS.map(([k, l]) => `<a href="#" data-a="nav" data-k="${k}" style="padding:10px 16px;border-radius:10px;text-decoration:none;white-space:nowrap;${k === active ? 'background:rgba(245,185,66,0.14);color:#fde68a;font-weight:700' : 'color:#cbd5e1;font-weight:500'}">${l}${k === 'bots' && n ? ` <span style="margin-left:4px;padding:2px 8px;border-radius:999px;background:rgba(225,29,137,0.2);color:#ff8fcb;font-size:12px">${n}</span>` : ''}</a>`).join('')}
        </nav>
        <div class="ksd-hdr-right" style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;position:relative">
          <span data-a="click" data-id="topBridgePill" title="Conexión con la PC" style="cursor:pointer;display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;${online ? 'background:rgba(16,185,129,0.12);color:#6ee7b7' : 'background:rgba(251,113,133,0.14);color:#fda4af'};font-size:13px"><span class="${online ? 'ksd-pulse' : ''}" style="width:8px;height:8px;border-radius:50%;background:${online ? '#10b981' : '#fb7185'}"></span>${online ? 'PC conectada' : 'PC apagada'}</span>
          <button type="button" data-a="openBible" title="Biblia Studio KS Marketing" style="height:44px;padding:0 12px;border-radius:12px;border:1px solid rgba(245,185,66,0.35);background:#0b1228;color:#fde68a;font-weight:700;font-size:13px;cursor:pointer">📖 Biblia KS</button>
          <button type="button" data-a="click" data-id="notifsBtn" aria-label="Notificaciones" style="position:relative;width:44px;height:44px;border-radius:12px;border:1px solid rgba(255,255,255,0.14);background:#0b1228;color:#f8fafc;font-size:16px">🔔${unread ? `<span style="position:absolute;top:-5px;right:-5px;min-width:18px;height:18px;border-radius:9px;background:#e11d89;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;padding:0 4px">${unread}</span>` : ''}</button>
          <button type="button" data-a="newClient" style="${T.btnGrad}">+ Nuevo cliente</button>
          <button type="button" data-a="menu" aria-label="Más opciones" style="width:44px;height:44px;border-radius:12px;border:1px solid rgba(255,255,255,0.14);background:#0b1228;color:#f8fafc;font-size:18px">⋯</button>
          ${S.menuOpen ? `<div style="position:absolute;top:52px;right:0;z-index:60;min-width:230px;padding:8px;border-radius:14px;background:#0b1228;border:1px solid rgba(255,255,255,0.14);box-shadow:0 24px 60px rgba(0,0,0,0.65);display:flex;flex-direction:column;gap:2px">
            ${[['click', 'openGlobalConfigBtn', '⚙️ Configuración'], ['link', '/soporte?tab=admin', '🛟 Soporte y reclamos'], ['link', portalHref(), '👤 Ver panel del cliente'], ['link', '/agency', '🌐 Portal público']].map(([t, v, l]) => t === 'click'
              ? `<button type="button" data-a="click" data-id="${v}" style="text-align:left;padding:11px 12px;border-radius:8px;border:0;background:transparent;color:#f8fafc">${l}</button>`
              : `<a href="${v}" style="padding:11px 12px;border-radius:8px;color:#f8fafc;text-decoration:none">${l}</a>`).join('')}
            <button type="button" data-a="click" data-id="adminLogoutBtn" style="text-align:left;padding:11px 12px;border-radius:8px;border:0;background:transparent;color:#fda4af">🚪 Salir</button>
          </div>` : ''}
        </div>
      </div></header>`;
  }

  // ── 1 · Inicio ────────────────────────────────────────────────────────────
  const clk = (cid, tab) => cid ? `data-a="client" data-id="${esc(cid)}"${tab ? ` data-tab="${tab}"` : ''} role="link" tabindex="0" title="Abrir"` : '';
  function kpiCard(label, value, sub, valueColor, gold, icon, pct) {
    const bar = pct == null ? '' : `<div class="ksd-track" style="margin-top:6px"><div class="ksd-fill" style="width:${Math.round(pct * 100)}%"></div></div>`;
    return `<div class="ksd-glass ksd-lift ksd-in" style="padding:18px;border-radius:16px;border:1px solid ${gold ? 'rgba(245,185,66,0.35)' : 'rgba(255,255,255,0.1)'}${gold ? ';box-shadow:0 0 28px rgba(245,185,66,0.10)' : ''}">
      <div style="display:flex;justify-content:space-between;align-items:center"><span style="${T.muted}">${label}</span><span style="font-size:18px" aria-hidden="true">${icon || ''}</span></div>
      <div style="font-family:'Playfair Display',serif;font-size:36px;font-weight:700;${valueColor ? 'color:' + valueColor : ''}">${value}</div>
      <div style="${T.muted}">${sub}</div>${bar}</div>`;
  }
  function dayBanner(done, total, missing) {
    const pct = total ? Math.round(done / total * 100) : 0;
    const subTxt = missing > 0
      ? `<span style="color:#6ee7b7">${done}</span> de ${total} hechas · <span style="color:#fde68a">${missing} faltan publicar hoy</span>`
      : (total > 0 ? `<span style="color:#6ee7b7">${done}</span> de ${total} hechas · todo lo de hoy publicado ✨` : 'Sin publicaciones programadas hoy');
    return `<section role="button" tabindex="0" data-a="todayPublished" aria-label="Progreso de hoy en todas las cuentas" class="ksd-glass ksd-lift ksd-in" style="padding:16px 20px;border-radius:16px;border:1px solid rgba(110,231,183,0.28);display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;cursor:pointer">
      <div style="min-width:210px"><div style="${T.muted}">Hoy en todas las cuentas <span style="color:#6ee7b7;font-weight:600;margin-left:6px">Ver publicadas →</span></div><div style="font-size:20px;font-weight:700">${subTxt}</div></div>
      <div style="flex:1 1 260px;min-width:0"><div class="ksd-track" style="height:12px"><div class="ksd-fill" style="width:${pct}%"></div></div></div>
      <strong style="font-size:22px;color:#6ee7b7">${pct}%</strong></section>`;
  }
  function weekBanner(done, total) {
    const pct = total ? Math.round(done / total * 100) : 0;
    return `<section aria-label="Progreso de la semana" class="ksd-glass ksd-in" style="padding:16px 20px;border-radius:16px;border:1px solid rgba(255,255,255,0.1);display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px">
      <div style="min-width:180px"><div style="${T.muted}">Esta semana en todas las cuentas</div><div style="font-size:20px;font-weight:700"><span style="color:#6ee7b7">${done}</span> de ${total} publicaciones hechas</div></div>
      <div style="flex:1 1 260px;min-width:0"><div class="ksd-track" style="height:12px"><div class="ksd-fill" style="width:${pct}%"></div></div></div>
      <strong style="font-size:22px;color:#fde68a">${pct}%</strong></section>`;
  }
  function renderInicio() {
    const cs = clients(), today = todayStr();
    const approvals = [], todayPosts = [], todayPublished = [];
    let published = 0, msgs = 0, dueSoon = 0, wDone = 0, wTotal = 0;
    cs.forEach(c => {
      const ws0 = weekStats(c); wDone += ws0.done; wTotal += ws0.total;
      (c.posts || []).forEach(p => {
        if (p.status === 'pending_approval') approvals.push({ c, p });
        if (p.status === 'published' && dayOf(p.publishedAt) === today) { published++; todayPublished.push({ c, p }); }
        if (p.scheduledAt && dayOf(p.scheduledAt) === today && ['pending_approval', 'pending_publish', 'scheduled'].includes(p.status)) todayPosts.push({ c, p });
      });
      msgs += unreadDms(c).length + pendingComments(c);
      const b = billingInfo(c); if (b.days != null && b.days >= 0 && b.days <= 7) dueSoon++;
    });
    todayPosts.sort((a, b) => String(a.p.scheduledAt).localeCompare(String(b.p.scheduledAt)));
    todayPublished.sort((a, b) => String(b.p.publishedAt || '').localeCompare(String(a.p.publishedAt || '')));
    window._ksdTodayPublished = todayPublished;
    window._ksdTodayPending = todayPosts;

    const items = [];
    approvals.slice(0, 4).forEach(({ c, p }) => items.push(`
      <div ${clk(c.id, 'calendario')} style="${T.row};cursor:pointer">
        <div style="width:48px;height:48px;border-radius:10px;background:#1e2a52;flex:0 0 auto;position:relative;overflow:hidden">${postThumb(p)}</div>
        <div style="flex:1;min-width:0"><div style="font-weight:600">${typeLabel(p)} «${esc(p.title || 'Publicación')}»</div><div style="${T.muted}">${esc(handleOf(c))}${p.scheduledAt ? ' · ' + whenLabel(p.scheduledAt) : ''}</div></div>
        <button type="button" data-a="approve" data-cid="${esc(c.id)}" data-id="${esc(p.id)}" style="${T.btnGold}">Aprobar</button>
      </div>`));
    cs.filter(c => !isConnected(c)).slice(0, 3).forEach(c => items.push(`
      <div ${clk(c.id, 'ajustes')} style="${T.row};cursor:pointer">
        <div style="width:48px;height:48px;border-radius:10px;background:rgba(251,113,133,0.15);color:#fb7185;display:flex;align-items:center;justify-content:center;font-weight:800;flex:0 0 auto">!</div>
        <div style="flex:1;min-width:0"><div style="font-weight:600">Falta conectar Instagram</div><div style="${T.muted}">${esc(handleOf(c))} · ya tiene el botón en su portal</div></div>
        <button type="button" data-a="remind" data-id="${esc(c.id)}" style="${T.btnGhost}">Recordar</button>
      </div>`));
    cs.filter(c => unreadDms(c).length).slice(0, 3).forEach(c => {
      const last = unreadDms(c)[0];
      items.push(`
      <div ${clk(c.id, 'mensajes')} style="${T.row};cursor:pointer">
        <div style="width:48px;height:48px;border-radius:10px;background:rgba(225,29,137,0.18);flex:0 0 auto"></div>
        <div style="flex:1;min-width:0"><div style="font-weight:600">${unreadDms(c).length > 1 ? unreadDms(c).length + ' mensajes directos nuevos' : 'Nuevo mensaje directo'} · ${esc(handleOf(c))}</div><div style="${T.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(String(last?.text || last?.message || 'Respuesta sugerida lista').slice(0, 90))}</div></div>
        <button type="button" data-a="client" data-id="${esc(c.id)}" data-tab="mensajes" style="${T.btnGhost}">Responder</button>
      </div>`);
    });

    const agendaCs = todayPosts[0]?.c || cs[0];
    return `
    <main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:28px 32px;display:flex;flex-direction:column;gap:24px">
      ${window.__ksOverviewState === 'error' ? `<div role="alert" style="padding:14px 18px;border-radius:14px;background:rgba(251,113,133,0.12);border:1px solid rgba(251,113,133,0.4);display:flex;flex-wrap:wrap;align-items:center;gap:12px"><span style="flex:1 1 260px">⚠️ No se pudieron traer los datos de tus clientes (ni de la PC ni de la nube). Por eso todo aparece en 0.${window.__ksOverviewError ? `<br><small style="color:#fda4af">${esc(window.__ksOverviewError)}</small>` : ''}</span><button type="button" data-a="reload" style="${T.btnGold}">Reintentar</button></div>` : !window.__ksOverviewState ? `<div style="padding:12px 16px;border-radius:12px;background:rgba(245,185,66,0.08);color:#fde68a">Cargando tus clientes…</div>` : ''}
      <div><h1 style="margin:0;font-family:'Playfair Display',serif;font-size:34px">${greeting()}. Esto es lo de hoy.</h1>
        <p style="margin:6px 0 0;color:#94a3b8;font-size:15px">Primero lo que necesita una decisión tuya. Lo demás lo hacen los bots solos.</p></div>
      ${dayBanner(published, published + todayPosts.length, todayPosts.length)}
      ${weekBanner(wDone, wTotal)}
      <section aria-label="Resumen" class="ksd-g4" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px">
        ${kpiCard('Para aprobar', approvals.length, 'publicaciones esperan tu OK', '#fde68a', true, '📝')}
        <div role="button" tabindex="0" data-a="todayPublished" style="cursor:pointer">${kpiCard('Publicadas hoy', published, 'en todas las cuentas · ver links', '#6ee7b7', false, '🚀', published + todayPosts.length ? published / (published + todayPosts.length) : null)}</div>
        ${kpiCard('Mensajes sin responder', msgs, 'comentarios y directos', '#ff8fcb', false, '💬')}
        ${kpiCard('Cobros por vencer', dueSoon, 'en los próximos 7 días', '#fcd34d', false, '💳')}
      </section>
      <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
        <section aria-label="Necesita tu decisión" style="${T.card};flex:1 1 400px;min-width:0">
          <h2 style="${T.h2}">Necesita tu decisión</h2>
          ${items.length ? items.join('') : `<div style="${T.row};color:#6ee7b7">Todo al día. No hay nada que decidir ahora ✨</div>`}
        </section>
        <section aria-label="Agenda de hoy" style="${T.card};flex:1 1 300px;min-width:0">
          <h2 style="${T.h2}">Agenda de hoy</h2>
          ${todayPosts.length ? todayPosts.slice(0, 8).map(({ c, p }) => `<div ${clk(c.id, 'calendario')} style="display:flex;gap:12px;font-size:14px;cursor:pointer;padding:6px 8px;border-radius:8px;background:#090f24"><span style="color:#f5b942;font-weight:700;width:48px">${hhmm(p.scheduledAt)}</span><span>${typeLabel(p)} · ${esc(handleOf(c))}</span></div>`).join('') : `<div style="${T.muted}">No hay nada programado para hoy.</div>`}
          ${agendaCs ? `<a href="#" data-a="client" data-id="${esc(agendaCs.id)}" data-tab="calendario" style="font-size:14px;font-weight:600;margin-top:4px;color:#fde68a">Ver calendario completo</a>` : ''}
        </section>
      </div>
      ${clientsSection()}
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
    return `<div class="ksd-av" style="width:${size}px;height:${size}px;flex:0 0 auto;border-radius:50%;padding:2px;background:linear-gradient(135deg,#e11d89,#f5b942)"><div style="width:100%;height:100%;border-radius:50%;background:#0b1228;border:2px solid #040712;box-sizing:border-box;overflow:hidden;display:flex;align-items:center;justify-content:center;font-weight:700;color:#fde68a">${inner}</div></div>`;
  }
  function clientRows() {
    const q = S.search.trim().toLowerCase();
    const list = clients().filter(c => !q || (nameOf(c) + ' ' + handleOf(c)).toLowerCase().includes(q));
    if (!list.length) return `<tr><td colspan="6" style="padding:18px 8px;${T.muted}">${q ? 'Ningún cliente coincide con la búsqueda.' : 'Todavía no hay clientes. Tocá «+ Nuevo cliente».'}</td></tr>`;
    return list.map(c => {
      const [chipStyle, chipText] = connChip(c), [next, nextColor] = nextPostLabel(c), w = weekStats(c), b = billingInfo(c);
      return `<tr ${clk(c.id)} style="border-top:1px solid rgba(255,255,255,0.06);cursor:pointer">
        <td style="padding:12px 8px"><div style="display:flex;align-items:center;gap:12px">${miniAvatar(c)}<div><strong>${esc(nameOf(c))}</strong><div style="color:#94a3b8;font-size:12px">${esc(handleOf(c))}</div></div></div></td>
        <td style="padding:12px 8px"><span style="${chipStyle}">${chipText}</span></td>
        <td style="padding:12px 8px;${nextColor ? 'color:' + nextColor : ''}">${esc(next)}</td>
        <td style="padding:12px 8px">${w.total ? `${w.done} de ${w.total}<div class="ksd-track" style="margin-top:5px;width:90px;height:5px"><div class="ksd-fill" style="width:${Math.round(w.done / w.total * 100)}%"></div></div>` : '—'}</td>
        <td style="padding:12px 8px;color:${b.color}">${b.text}</td>
        <td style="padding:12px 8px;text-align:right"><a href="#" data-a="client" data-id="${esc(c.id)}" style="font-weight:700;color:#fde68a">Abrir</a></td></tr>`;
    }).join('');
  }
  function clientsSection() {
    return `<section aria-label="Clientes" style="${T.card}">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <h2 style="${T.h2}">Clientes</h2>
        <input id="ksdSearch" aria-label="Buscar cliente" placeholder="Buscar marca o @cuenta" value="${esc(S.search)}" style="margin-left:auto;flex:0 1 280px;height:40px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:#090f24;color:#f8fafc;font-size:14px">
      </div>
      <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px;min-width:640px">
        <thead><tr style="color:#94a3b8;text-align:left;font-size:12px"><th style="padding:8px;font-weight:600">Cliente</th><th style="padding:8px;font-weight:600">Conexión</th><th style="padding:8px;font-weight:600">Próxima publicación</th><th style="padding:8px;font-weight:600">Esta semana</th><th style="padding:8px;font-weight:600">Cobro</th><th style="padding:8px"></th></tr></thead>
        <tbody id="ksdClientsBody">${clientRows()}</tbody></table></div></section>`;
  }
  function renderClientes() {
    return `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:28px 32px;display:flex;flex-direction:column;gap:24px">
      <div><h1 style="margin:0;font-family:'Playfair Display',serif;font-size:34px">Clientes</h1>
        <p style="margin:6px 0 0;color:#94a3b8;font-size:15px">Tocá «Abrir» para entrar a la ficha de una cuenta.</p></div>
      ${clientsSection()}</main>`;
  }

  // ── 2 · Ficha del cliente ─────────────────────────────────────────────────
  const TABS = [['todo', 'Todo'], ['estrategia', 'Estrategia & Biblia'], ['contenido', 'Contenido'], ['calendario', 'Calendario'], ['mensajes', 'Mensajes'], ['estadisticas', 'Estadísticas'], ['tienda', 'Tienda'], ['ajustes', 'Ajustes']];
  const LEGACY_TABS = ['mensajes', 'estadisticas', 'tienda', 'todo'];
  function fichaHead(c) {
    const b = billingInfo(c), conn = isConnected(c);
    const av = picOf(c) ? `<img src="${esc(picOf(c))}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover;border:2px solid #040712;box-sizing:border-box">` : `<div style="width:100%;height:100%;border-radius:50%;background:#1e2a52;border:2px solid #040712;box-sizing:border-box"></div>`;
    const pend = (c.posts || []).filter(p => PENDING.includes(p.status)).length;
    const msgs = unreadDms(c).length + pendingComments(c);
    return `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:24px 32px 0;display:flex;flex-direction:column;gap:18px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:16px">
        <div style="width:60px;height:60px;${T.ring}">${av}</div>
        <div style="flex:1 1 300px;min-width:0"><h1 style="margin:0;font-family:'Playfair Display',serif;font-size:30px">${esc(nameOf(c))}</h1>
          <div style="color:#94a3b8;font-size:14px;margin-top:2px">${esc(handleOf(c))} · Plan ${esc(c.plan?.name || 'Mensual')} · cobro ${b.text.toLowerCase()}</div></div>
        <a href="${portalHref(c.id)}" target="_blank" rel="noopener" style="padding:9px 14px;border-radius:10px;border:1px solid rgba(255,255,255,0.14);color:#f8fafc;text-decoration:none;font-size:13px;font-weight:600">👤 Ver su portal</a>
        <span style="padding:8px 12px;border-radius:999px;font-size:13px;${conn ? 'background:rgba(16,185,129,0.12);color:#6ee7b7' : 'background:rgba(251,113,133,0.14);color:#fda4af'}">${conn ? 'Instagram conectado' : 'Instagram sin conectar'}</span>
      </div>
      <nav aria-label="Pestañas del cliente" class="ksd-tabs" style="display:flex;gap:2px;border-bottom:1px solid rgba(255,255,255,0.08);flex-wrap:wrap">
        <a href="#" data-a="back" style="padding:12px 16px;color:#fde68a;text-decoration:none;font-weight:700" title="Volver a Clientes">←</a>
        ${TABS.map(([k, l]) => {
          const on = k === S.tab;
          const extra = k === 'calendario' && pend ? ` <span style="color:#94a3b8;font-weight:400">· ${pend}</span>` : k === 'mensajes' && msgs ? ` <span style="color:#ff8fcb;font-weight:400">· ${msgs}</span>` : '';
          return `<a href="#" data-a="tab" data-k="${k}" style="padding:12px 16px;text-decoration:none;white-space:nowrap;${on ? 'color:#fde68a;font-weight:700;border-bottom:2px solid #f5b942' : 'color:#cbd5e1'}">${l}${extra}</a>`;
        }).join('')}
      </nav></main>`;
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
    const ta = (id, label, hint, v, rows = 3) => `<label style="display:flex;flex-direction:column;gap:4px;font-size:13px"><strong>${label}</strong><span style="${T.muted}">${hint}</span><textarea id="${id}" rows="${rows}" style="width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,0.14);background:#060b1c;color:#f8fafc;font-size:13px;resize:vertical">${esc(v)}</textarea></label>`;

    return `<div class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:20px 32px 60px;display:flex;flex-direction:column;gap:18px">
      <section style="${T.card}">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
          <div>
            <h2 style="${T.h2}">📖 Dossier de Investigación del Nicho</h2>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
              <span style="${researched ? T.ok : T.bad}">${researched ? `✅ Investigado (${d.researchProvider || 'IA'})` : '⚠️ Falta investigar nicho'}</span>
              <span style="${clientDone ? T.ok : 'padding:4px 10px;border-radius:999px;background:rgba(245,185,66,0.14);color:#fde68a;font-size:12px'}">${clientDone ? '💬 Cliente cargó datos reales' : '⏳ Cliente aún no completó su ficha'}</span>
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
              return `<div style="padding:8px 10px;border-radius:10px;background:#090f24">
                <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px"><strong>${code} · ${label}</strong><span style="color:${done < tgt ? '#fde68a' : '#6ee7b7'}">${done} / ${tgt}</span></div>
                <div style="height:6px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden"><div style="height:100%;width:${pct}%;background:${done < tgt ? '#f5b942' : '#10b981'}"></div></div>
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
              <button type="button" data-a="delSeries" data-id="${esc(c.id)}" data-idx="${idx}" style="border:0;background:transparent;color:#fda4af;cursor:pointer;font-size:16px" title="Quitar serie">✕</button>
            </div>`).join('') : `<div style="${T.muted}">Todavía no hay series activas. Creá una abajo o usá «Investigar nicho con IA».</div>`}
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.08)">
            <input id="ksdNewSeriesTitle" placeholder="Nombre de la serie (ej: Errores en el consultorio)" style="padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,0.14);background:#060b1c;color:#f8fafc;font-size:13px">
            <input id="ksdNewSeriesPremise" placeholder="Premisa o próximo episodio" style="padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,0.14);background:#060b1c;color:#f8fafc;font-size:13px">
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
    const rmBtn = inFolder && !isTrashed ? `<button type="button" data-a="carRemove" data-gid="${esc(u.groupId)}" data-id="${esc(u.id)}" title="Quitar del carrusel" style="position:absolute;top:6px;right:6px;width:24px;height:24px;border-radius:50%;border:0;background:rgba(4,7,18,0.82);color:#fda4af;font-size:13px;font-weight:700;cursor:pointer;z-index:3">×</button>` : '';
    const editBtn = !isTrashed && u.type !== 'video' ? `<button type="button" data-a="editPhoto" data-id="${esc(u.id)}" title="Editar foto" style="position:absolute;right:7px;bottom:7px;z-index:4;border:1px solid rgba(255,255,255,.24);border-radius:7px;padding:4px 6px;background:rgba(3,6,14,.84);color:#fff;cursor:pointer">✏️</button>` : '';
    const restoreBtn = isTrashed ? `<button type="button" data-a="restorePhoto" data-id="${esc(u.id)}" title="Restaurar desde papelera" style="position:absolute;top:7px;left:38px;z-index:4;border:1px solid rgba(110,231,183,.45);border-radius:7px;padding:4px 6px;background:rgba(6,78,59,.9);color:#d1fae5;cursor:pointer">↩</button>` : '';
    const deleteBtn = `<button type="button" data-a="${isTrashed ? 'deletePhoto' : 'trashPhoto'}" data-id="${esc(u.id)}" title="${isTrashed ? 'Eliminar definitivamente' : 'Mover a papelera'}" style="position:absolute;top:7px;left:7px;z-index:4;border:1px solid rgba(251,113,133,.42);border-radius:7px;padding:4px 6px;background:${isTrashed ? 'rgba(127,29,29,.9)' : 'rgba(3,6,14,.84)'};color:#fda4af;cursor:pointer">🗑️</button>`;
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
    const photoBadge = !statusBadge && photoState ? `<span title="Foto procesada" style="position:absolute;left:7px;bottom:7px;z-index:3;padding:3px 5px;border-radius:6px;background:rgba(3,6,14,.84);font-size:11px">${photoState.enhanced ? '✨' : ''}${photoState.filter && photoState.filter !== 'none' ? '🎨' : ''}</span>` : '';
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
    return `<div data-a="openFolder" data-gid="${esc(gid)}" style="border-radius:14px;background:#0b1228;border:1px solid rgba(245,185,66,0.35);overflow:hidden;display:flex;flex-direction:column;cursor:pointer">
      <div style="aspect-ratio:1/1;background:${bg};position:relative;overflow:hidden">
        ${media}
        <span style="position:absolute;top:8px;left:8px;padding:3px 8px;border-radius:8px;background:rgba(4,7,18,0.82);color:#fde68a;font-size:11px;font-weight:700;z-index:2">🧩 ${items.length} fotos</span>
        ${statusBadge}
      </div>
      <div style="padding:8px 10px;display:flex;align-items:center;gap:4px">
        <div style="flex:1;min-width:0;font-size:12px;font-weight:700;color:#fde68a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(name)}">${esc(name)}</div>
        <button type="button" data-a="carRename" data-gid="${esc(gid)}" title="Cambiar nombre" style="width:26px;height:26px;border-radius:7px;border:1px solid rgba(255,255,255,0.14);background:transparent;color:#cbd5e1;font-size:12px;cursor:pointer;flex:0 0 auto">✏️</button>
        <button type="button" data-a="carAdd" data-gid="${esc(gid)}" title="Agregar fotos" style="width:26px;height:26px;border-radius:7px;border:1px solid rgba(255,255,255,0.14);background:transparent;color:#cbd5e1;font-size:13px;font-weight:700;cursor:pointer;flex:0 0 auto">+</button>
        <button type="button" data-a="carPublish" data-gid="${esc(gid)}" title="${info?.state === 'available' ? 'Publicar o programar' : 'Volver a usar'}" style="width:26px;height:26px;border-radius:7px;border:0;background:rgba(245,185,66,0.2);color:#fde68a;font-size:12px;cursor:pointer;flex:0 0 auto">🚀</button>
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
    const tabBtn = (k, l) => `<div data-a="phoneTab" data-k="${k}" style="flex:1;padding:8px;cursor:pointer;${S.phoneTab === k ? 'border-bottom:2px solid #fff;font-weight:700' : 'color:#94a3b8'}">${l}</div>`;
    const av = picOf(c) ? `<img src="${esc(picOf(c))}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover;border:2px solid #000;box-sizing:border-box">` : `<div style="width:100%;height:100%;border-radius:50%;background:#1e2a52;border:2px solid #000;box-sizing:border-box"></div>`;
    return `<aside aria-label="Vista previa en el celular" class="ksd-phone" style="flex:1 1 330px;max-width:360px;min-width:0;display:flex;flex-direction:column;gap:10px">
      <div style="border-radius:38px;padding:10px;background:#0b1228;border:1px solid rgba(245,185,66,0.45);box-shadow:0 24px 60px rgba(0,0,0,0.65)">
        <div style="border-radius:30px;background:#000;overflow:hidden">
          <div style="display:flex;justify-content:space-between;padding:10px 18px 4px;font-size:12px;font-weight:700"><span>9:41</span><span>5G</span></div>
          <div style="text-align:center;font-weight:700;font-size:14px;padding:4px 0 8px">${esc(handleOf(c))}</div>
          <div style="display:flex;align-items:center;gap:12px;padding:0 14px 10px">
            <div style="width:64px;height:64px;${T.ring}">${av}</div>
            <div style="flex:1;display:flex;justify-content:space-around;text-align:center;font-size:12px"><div><strong style="font-size:15px">${published.length.toLocaleString('es-AR')}</strong><br>posts</div><div><strong style="font-size:15px">${Number(c.metrics?.followers || 0).toLocaleString('es-AR')}</strong><br>seguidores</div></div>
          </div>
          <div style="display:flex;border-top:1px solid #222;font-size:12px;text-align:center">${tabBtn('feed', 'Feed')}${tabBtn('reels', 'Reels')}${tabBtn('stories', 'Historias')}</div>
          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px">${cells.join('')}</div>
        </div></div>
      <p style="margin:0;color:#94a3b8;font-size:13px;text-align:center">El celular muestra cómo queda el perfil con lo que vas eligiendo.</p></aside>`;
  }
  const isAvatarUpload = (u) => Boolean(u && (u.category === 'avatar' || u.groupId === 'folder_avatar' || u.isAvatarHook));
  const avatarHooksCache = new Map();
  async function ensureAvatarHooks(c) {
    const niche = c?.avatarConfig?.niche || c?.niche || 'general';
    if (avatarHooksCache.has(niche)) return avatarHooksCache.get(niche);
    try {
      const r = await fetch(`/api/agency/avatar-hooks?niche=${encodeURIComponent(niche)}`).then(x => x.json());
      if (r?.success && Array.isArray(r.hooks)) { avatarHooksCache.set(niche, r.hooks); return r.hooks; }
    } catch {}
    return ['¿Sabías que...?', 'Prestá mucha atención a esto', 'Nadie te está contando esto', 'El error que casi todos cometen'];
  }
  function renderAvatarFolderPanel(c, all, sel) {
    const avatarItems = all.filter(isAvatarUpload);
    const cfg = c.avatarConfig || {};
    const photo = cfg.photoUrl || picOf(c);
    const nicheKey = cfg.niche || c.niche || 'general';
    const hooks = (cfg.customHooks && cfg.customHooks.length) ? cfg.customHooks : (avatarHooksCache.get(nicheKey) || []);
    if (!hooks.length && !avatarHooksCache.has(nicheKey)) {
      ensureAvatarHooks(c).then(() => { if (S.matFolder === 'folder_avatar') renderScreen(); });
    }
    return `
      <div style="display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:16px;background:linear-gradient(135deg,rgba(245,185,66,0.1),rgba(14,21,46,0.75));border:1px solid rgba(245,185,66,0.38)">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">
          <button type="button" data-a="closeFolder" style="${T.btnGhost};height:36px;padding:0 12px">← Volver</button>
          <strong style="color:#fde68a;font-size:16px">🧑 Carpeta Avatar (${avatarItems.length} clips)</strong>
          <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
            <label style="${T.btnGhost};height:36px;padding:0 12px;font-size:13px;display:inline-flex;align-items:center;cursor:pointer">📷 ${photo ? 'Cambiar foto avatar' : 'Subir foto avatar'}<input id="ksdAvatarPhotoInput" type="file" accept="image/*" hidden></label>
            <button type="button" data-a="avatarGenerate" style="${T.btnGrad};height:36px;padding:0 14px;font-size:13px">🤖 Generar videos con Gemini</button>
            <button type="button" data-a="openFabrica" style="${T.btnGold};height:36px;padding:0 14px;font-size:13px">🎬 Abrir en Fábrica</button>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center">
          ${photo ? `<img src="${esc(photo)}" alt="Avatar" style="width:62px;height:62px;border-radius:50%;object-fit:cover;border:2px solid #f5b942">` : `<div style="width:62px;height:62px;border-radius:50%;background:#1e2a52;border:2px dashed rgba(245,185,66,0.5);display:flex;align-items:center;justify-content:center;font-size:22px">🧑</div>`}
          <div style="flex:1;min-width:220px">
            <div style="font-size:13px;font-weight:700;color:#f8fafc">Ganchos fuertes de 3s (nicho: ${esc(nicheKey)})</div>
            <div style="color:#94a3b8;font-size:12px;margin-top:2px">Estilo cuadro con vida · poco movimiento · estudio difuminado · listos para unir en Fábrica de Reels.</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
              ${hooks.map((h, idx) => `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#0b1228;border:1px solid rgba(255,255,255,0.14);font-size:12px;color:#fde68a">${esc(h)}<button type="button" data-a="avatarRemoveHook" data-idx="${idx}" style="border:0;background:transparent;color:#fda4af;cursor:pointer;padding:0;font-weight:700">×</button></span>`).join('')}
            </div>
            <div style="display:flex;gap:6px;margin-top:8px;max-width:460px">
              <input id="ksdAvatarNewHook" type="text" placeholder="Agregar otro gancho (ej: ¿Sabías que...?)" style="flex:1;height:36px;padding:0 10px;border-radius:9px;border:1px solid rgba(255,255,255,0.16);background:#090f24;color:#fff;font-size:13px">
              <button type="button" data-a="avatarAddHook" style="${T.btnGhost};height:36px;padding:0 12px;font-size:12px">+ Gancho</button>
            </div>
          </div>
        </div>
      </div>
      ${avatarItems.length
        ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px">${avatarItems.map((u, i) => matCell(u, i, sel, false)).join('')}</div>`
        : `<div style="padding:28px 12px;text-align:center;border:1px dashed rgba(245,185,66,0.35);border-radius:14px;color:#cbd5e1">Todavía no hay videos Avatar generados. Subí una foto de frente del cliente y tocá «🤖 Generar videos con Gemini».</div>`}`;
  }

  function renderContenido(c) {
    const { all, list, counts, stateOf, sel } = matList(c);
    const avatarCount = all.filter(isAvatarUpload).length;
    const chip = (k, l, n) => { const on = S.matFilter === k; return `<button type="button" data-a="matFilter" data-k="${k}" style="height:38px;padding:0 14px;border-radius:999px;${on ? 'border:0;background:rgba(245,185,66,0.14);color:#fde68a;font-weight:700' : 'border:1px solid rgba(255,255,255,0.12);background:transparent;color:#cbd5e1'}">${l}${n != null ? ' · ' + n : ''}</button>`; };
    const n = sel.size;
    let bodyHtml = '';
    let hasMore = false;
    let moreCount = 0;

    const folderItems = S.matFolder ? all.filter(u => u.groupId === S.matFolder) : [];
    if (S.matFolder === 'folder_avatar') {
      bodyHtml = renderAvatarFolderPanel(c, all, sel);
    } else if (S.matFolder && folderItems.length) {
      const fName = folderItems[0].groupName || `Carrusel ${folderItems.length} fotos`;
      const fInfo = stateOf(folderItems[0]);
      bodyHtml = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;border-radius:14px;background:rgba(245,185,66,0.08);border:1px solid rgba(245,185,66,0.3)">
          <button type="button" data-a="closeFolder" style="${T.btnGhost};height:36px;padding:0 12px">← Volver</button>
          <strong style="color:#fde68a;font-size:15px">🧩 ${esc(fName)}</strong>
          <span style="color:#94a3b8;font-size:13px">(${folderItems.length} fotos)</span>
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
        if (u.groupId) {
          if (!folders.has(u.groupId)) folders.set(u.groupId, []);
          folders.get(u.groupId).push(u);
        } else {
          loose.push(u);
        }
      });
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
        <div data-a="openFolder" data-gid="folder_avatar" style="border-radius:14px;background:linear-gradient(135deg,rgba(245,185,66,0.16),#0b1228);border:1px solid rgba(245,185,66,0.5);overflow:hidden;display:flex;flex-direction:column;cursor:pointer">
          <div style="aspect-ratio:1/1;background:#131b3a;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden">
            ${(c.avatarConfig?.photoUrl || picOf(c)) ? `<img src="${esc(c.avatarConfig?.photoUrl || picOf(c))}" alt="Avatar" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.75">` : `<span style="font-size:44px">🧑</span>`}
            <span style="position:absolute;top:8px;left:8px;padding:3px 8px;border-radius:8px;background:rgba(4,7,18,0.88);color:#fde68a;font-size:11px;font-weight:700;z-index:2">🧑 Avatar · ${avatarCount}</span>
          </div>
          <div style="padding:8px 10px;display:flex;align-items:center;justify-content:space-between;gap:6px">
            <div style="font-size:12px;font-weight:700;color:#fde68a">Carpeta Avatar (3s)</div>
            <span style="font-size:11px;color:#cbd5e1">🤖 Gemini</span>
          </div>
        </div>` : '';
      bodyHtml = (avatarFolderCard || folderCards || looseCards)
        ? `<div class="ksd-mat" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px">${avatarFolderCard}${folderCards}${looseCards}</div>`
        : `<div style="padding:34px 12px;text-align:center;border:1px dashed rgba(255,255,255,0.12);border-radius:14px;color:#94a3b8">${emptyMsg}</div>`;
    }

    return `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:18px 32px 28px;display:flex;flex-direction:column;gap:18px">
      <div style="display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start">
        <section aria-label="Material" style="flex:999 1 600px;min-width:0;display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
            <h2 style="margin:0 10px 0 0;font-family:'Playfair Display',serif;font-size:20px">Material del cliente</h2>
            ${chip('available', 'Material', counts.available)}${chip('photo', 'Fotos')}${chip('video', 'Videos')}<button type="button" data-a="openFolder" data-gid="folder_avatar" style="height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(245,185,66,0.45);background:${S.matFolder === 'folder_avatar' ? 'rgba(245,185,66,0.2)' : 'transparent'};color:#fde68a;font-weight:700">🧑 Avatar · ${avatarCount}</button>${chip('scheduled', 'Programados', counts.scheduled)}${chip('published', 'Publicados', counts.published)}${chip('trashed', '🗑️ Papelera', counts.trashed)}
            <div style="margin-left:auto;display:flex;gap:8px">
              <button type="button" data-a="photos" style="${T.btnBox};border-color:rgba(139,61,255,0.55)">🖼 Carrusel de fotos</button><button type="button" data-a="click" data-id="adminUploadMediaBtn" style="${T.btnBox}">Subir</button>
              <button type="button" data-a="click" data-id="adminGPhotosMediaBtn" style="${T.btnBox};font-weight:400;padding:0 14px">Google Photos</button>
            </div>
          </div>
          ${bodyHtml}
          ${hasMore ? `<button type="button" data-a="matMore" style="${T.btnGhost};align-self:center">Ver más (${moreCount})</button>` : ''}
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:14px 16px;border-radius:16px;background:#0b1228;border:1px solid rgba(245,185,66,0.35)">
            <strong>${n ? `${n} elegido${n === 1 ? '' : 's'}` : 'Elegí material'}</strong>
            <span style="color:#94a3b8;font-size:14px">${n ? 'La IA escribe la descripción mirando las fotos.' : 'Tocá fotos o videos para armar una publicación o carrusel.'}</span>
            <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" data-a="toggleSelectMode" style="${T.btnGhost};border-color:${S.selectMode ? '#f5b942' : 'rgba(255,255,255,0.14)'}">${S.selectMode ? '✅ Terminar selección' : '☑️ Seleccionar'}</button>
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
  const COLORS = { pub: ['rgba(16,185,129,0.16)', '#6ee7b7'], prog: ['rgba(245,185,66,0.16)', '#fde68a'], ok: ['rgba(225,29,137,0.2)', '#ff8fcb'] };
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
      const col = over ? '#fda4af' : full ? '#6ee7b7' : '#fde68a';
      return `<span style="padding:6px 10px;border-radius:999px;background:#090f24;border:1px solid ${over ? 'rgba(251,113,133,.5)' : 'rgba(255,255,255,0.1)'};font-size:13px"><span style="color:#94a3b8">${label}</span> <strong style="color:${col}">${used}${quota ? ' / ' + quota : ''}</strong>${over ? ' <span style="color:#fda4af">· se pasa del plan</span>' : ''}</span>`;
    };
    return `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
      ${chip('Feed del mes', feed, qf)}${chip('Reels del mes', reels, qr)}
      ${qs ? `<span style="padding:6px 10px;border-radius:999px;background:#090f24;border:1px solid rgba(255,255,255,0.1);font-size:13px"><span style="color:#94a3b8">Historias</span> <strong style="color:#fde68a">${qs} por día</strong></span>` : ''}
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
      if (!inMonth) { cells += `<div style="min-height:84px;padding:8px;border-radius:10px;box-sizing:border-box;border:1px solid rgba(255,255,255,0.05)" class="ksd-cal-cell"></div>`; continue; }
      const ds = `${S.calY}-${pad(S.calM + 1)}-${pad(n)}`, ps = (byDay[ds] || []).slice().sort((a, b) => String(postDate(a)).localeCompare(String(postDate(b))));
      const isToday = ds === today, isSel = ds === sel;
      // Día cargado: más de 2 fotos/reels el mismo día (las historias no cuentan) le quita alcance a la cuenta
      const heavy = ps.filter(p => p.type !== 'story' && COUNTED.includes(p.status)).length > 2;
      cells += `<div data-a="calDay" data-d="${ds}" class="ksd-cal-cell" ${heavy ? 'title="Día cargado: más de 2 publicaciones de feed/reel"' : ''} style="min-height:84px;padding:8px;border-radius:10px;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;background:#090f24;cursor:pointer;border:1px solid ${heavy ? '#fb7185' : isToday || isSel ? '#f5b942' : 'rgba(255,255,255,0.05)'}">
        <div style="font-size:12px;color:${isToday ? '#f5b942' : '#cbd5e1'};font-weight:700">${n}</div>
        ${ps.slice(0, 2).map(p => { const [bg, fg] = COLORS[kindOf(p)]; return `<div style="padding:3px 6px;border-radius:6px;font-size:11px;font-weight:700;background:${bg};color:${fg};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${typeLabel(p)}</div>`; }).join('')}
        ${ps.length > 2 ? `<div style="font-size:11px;color:#94a3b8">+${ps.length - 2} más</div>` : ''}</div>`;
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
            <button type="button" data-a="calMonth" data-d="-1" aria-label="Mes anterior" style="width:40px;height:40px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:transparent;color:#f8fafc">‹</button>
            <button type="button" data-a="calMonth" data-d="1" aria-label="Mes siguiente" style="width:40px;height:40px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:transparent;color:#f8fafc">›</button>
            <div style="margin-left:auto;display:flex;gap:12px;font-size:12px;color:#cbd5e1;flex-wrap:wrap">${legend('#10b981', 'Publicado')}${legend('#f5b942', 'Programado')}${legend('#e11d89', 'Para aprobar')}</div>
          </div>
          ${quotaStrip(c)}
          <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;font-size:12px;color:#94a3b8;text-align:center;font-weight:700">${['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'].map(d => `<div>${d}</div>`).join('')}</div>
          <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px">${cells}</div>
        </section>
        <aside class="ksd-phone" style="flex:1 1 330px;max-width:360px;min-width:0;display:flex;flex-direction:column;gap:14px">
          <div style="${T.card};padding:18px;border:1px solid rgba(245,185,66,0.22)">
            <h2 style="${T.h2}">${esc(dayTitle)}</h2>
            ${dayPosts.length ? dayPosts.map(p => {
              const isErr = p.publishState === 'error' && p.status !== 'published';
              const k = kindOf(p), why = isErr ? 'Error al publicar (en cola)' : p.status === 'published' ? 'Publicada' : p.status === 'pending_approval' ? 'Espera tu aprobación' : p.status === 'scheduled' ? 'Programada' : 'Lista para publicar';
              return `<div data-a="preview" data-id="${esc(p.id)}" style="display:flex;gap:10px;align-items:center;padding:10px;border-radius:12px;background:#090f24;cursor:pointer">
                <div style="width:44px;height:44px;border-radius:10px;background:#2a1d3f;flex:0 0 auto;position:relative;overflow:hidden">${postThumb(p)}</div>
                <div style="flex:1;min-width:0;font-size:13px"><strong>${typeLabel(p)}${postDate(p) ? ' · ' + hhmm(postDate(p)) : ''}</strong><br><span style="color:${isErr ? '#fda4af' : k === 'ok' ? '#ff8fcb' : k === 'pub' ? '#6ee7b7' : '#94a3b8'}">${why}</span></div>
                ${p.status === 'pending_approval' ? `<button type="button" data-a="approve" data-cid="${esc(c.id)}" data-id="${esc(p.id)}" style="height:34px;padding:0 10px;border-radius:8px;border:0;background:#f5b942;color:#040712;font-weight:700;font-size:12px">Aprobar</button>` : ''}
                ${p.status === 'published' ? `<button type="button" data-a="republish" data-id="${esc(p.id)}" title="Volver a publicar" style="height:34px;padding:0 9px;border-radius:8px;border:1px solid rgba(245,185,66,0.4);background:rgba(245,185,66,0.12);color:#fde68a;font-size:12px;cursor:pointer">🔄</button>` : ''}</div>`;
            }).join('') : `<div style="${T.muted}">No hay publicaciones este día.</div>`}
            <button type="button" data-a="schedule" data-d="${sel}" style="${T.btnGrad}">+ Programar en este día</button>
          </div>
          <div style="${T.card};padding:18px;gap:8px">
            <h2 style="${T.h2}">Pendientes sin fecha</h2>
            ${noDate.length ? noDate.map(p => `<div data-a="preview" data-id="${esc(p.id)}" style="font-size:14px;color:#cbd5e1;cursor:pointer">${typeLabel(p)} «${esc(p.title || 'Publicación')}» · falta elegir día</div>`).join('') : `<div style="${T.muted}">No hay nada pendiente sin fecha.</div>`}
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
    const item = (title, ok, okText, noText, btn) => `<div style="padding:14px;border-radius:12px;background:#090f24"><div style="font-weight:600">${title}</div><div style="color:${ok ? '#6ee7b7' : '#fcd34d'};font-size:13px;margin-top:4px">${ok ? okText : noText}</div>${btn || ''}</div>`;
    const mini = (a, v, label) => `<button type="button" data-a="${a}" ${v ? `data-id="${v}"` : ''} style="margin-top:10px;height:36px;padding:0 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:transparent;color:#cbd5e1;font-size:13px">${label}</button>`;
    const modes = [['auto', 'Automático', 'Reels y fotos por API. Historias con stickers por tu Chrome.'], ['api', 'Solo API', 'No usa tu PC. Historias sin stickers.'], ['chrome', 'Solo tu Chrome', 'Todo con Playwriter. La PC tiene que estar prendida.']];
    const modeCard = ([k, l, h]) => { const on = d.mode === k; return `<label style="padding:14px;border-radius:12px;display:flex;gap:10px;align-items:flex-start;cursor:pointer;${on ? 'background:rgba(245,185,66,0.14);border:2px solid #f5b942' : 'background:#090f24;border:1px solid rgba(255,255,255,0.14)'}"><input type="radio" name="ksdMode" value="${k}" ${on ? 'checked' : ''} style="margin-top:3px"><span><strong>${l}</strong><br><span style="color:#cbd5e1;font-size:13px">${h}</span></span></label>`; };
    const box = (title, inner) => `<section style="padding:20px;border-radius:16px;background:#0b1228;border:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:12px"><h2 style="margin:0;font-size:17px">${title}</h2>${inner}</section>`;
    const info = (l, v) => `<div style="padding:14px;border-radius:12px;background:#090f24"><div style="color:#94a3b8;font-size:13px">${l}</div><div style="font-weight:600;margin-top:4px">${v}</div></div>`;
    const tool = (id, label) => $id(id) ? `<button type="button" data-a="click" data-id="${id}" style="height:44px;padding:0 14px;border-radius:10px;border:1px solid rgba(255,255,255,0.14);background:#090f24;color:#f8fafc;text-align:left">${label}</button>` : '';
    const group = (title, btns) => btns.replace(/\s/g, '') ? `<div style="display:flex;flex-direction:column;gap:8px"><div style="color:#fde68a;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">${title}</div>${btns}</div>` : '';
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
      <p style="margin:0;color:#94a3b8;font-size:15px">Todo lo que decide cómo trabajan los bots en esta cuenta, en un solo lugar.</p>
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
    return `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:28px 32px 8px;display:flex;flex-direction:column;gap:22px">
      <div><h1 style="margin:0;font-family:'Playfair Display',serif;font-size:34px">${p.title}</h1><p style="margin:6px 0 0;color:#94a3b8;font-size:15px">${p.sub}</p></div>
      ${k === 'agencia' ? '<div id="ksFinanceMount"></div><div id="ksCatalogMount"></div>' : ''}
      ${p.tiles.length ? `<div class="ksd-g3" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px">${p.tiles.map(([t, v, title, desc]) => {
        const attrs = t === 'link' ? `href="${v}"` : `href="#" data-a="${t}" data-id="${v}"`;
        return `<a ${attrs} style="${T.card};text-decoration:none;color:#f8fafc;transition:border-color .15s"><h2 style="margin:0;font-family:'Playfair Display',serif;font-size:20px;color:#fde68a">${title}</h2><p style="margin:0;color:#94a3b8;font-size:13px">${desc}</p></a>`;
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
    const empty = (t) => `<div style="color:#94a3b8;font-size:14px;padding:4px 2px">${t}</div>`;
    return `<main class="ksd-main" style="max-width:1360px;width:100%;box-sizing:border-box;margin:0 auto;padding:28px 32px;display:flex;flex-direction:column;gap:22px">
      <div><h1 style="margin:0;font-family:'Playfair Display',serif;font-size:30px">Bots</h1>
        <p style="margin:6px 0 0;color:#94a3b8;font-size:15px">Cada fila dice en una frase qué hace el bot, en qué cuenta, y si espera, por qué.</p></div>
      <section aria-label="Tu Chrome" style="display:flex;flex-wrap:wrap;align-items:center;gap:16px;padding:16px 18px;border-radius:14px;background:#0b1228;border:1px solid rgba(255,255,255,0.08)">
        <strong>Tu Chrome</strong>
        ${cs.length ? cs.map(c => { const ok = Boolean(c.chromeProfile?.loggedInAt); return `<span style="padding:6px 12px;border-radius:999px;font-size:13px;${ok ? 'background:rgba(16,185,129,0.12);color:#6ee7b7' : 'background:rgba(245,185,66,0.14);color:#cbd5e1'}">Perfil KS-${esc(String(c.igHandle || '').replace(/^@/, ''))} · ${ok ? 'sesión iniciada' : 'sin preparar'}</span>`; }).join('') : ''}
        <span style="margin-left:auto;color:#94a3b8;font-size:13px">Los bots usan Chrome de a uno. ${turn}</span>
      </section>
      <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
        <section aria-label="Ahora" style="flex:1 1 400px;min-width:0;display:flex;flex-direction:column;gap:10px">
          <h2 style="margin:0;font-size:16px;color:#fde68a">Trabajando ahora · ${run.length}</h2>
          ${run.length ? run.map(r => `<div ${clk(r.cid)} style="cursor:${r.cid ? 'pointer' : 'default'};padding:14px 16px;border-radius:12px;background:#0b1228;border:1px solid rgba(245,185,66,0.35);display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><strong>${esc(r.title)}</strong><span style="color:#94a3b8;font-size:13px">${esc(ago(r.startedAt))}</span></div>
            <div class="ksd-bar" style="height:6px;border-radius:999px;background:rgba(255,255,255,0.08);overflow:hidden"><div></div></div>
            <div style="color:#cbd5e1;font-size:13px">${esc(r.why)}</div></div>`).join('') : empty('Ningún bot trabajando ahora.')}
          <h2 style="margin:10px 0 0;font-size:16px">Esperando turno · ${wait.length}</h2>
          ${wait.length ? wait.map(r => `<div ${clk(r.cid)} style="cursor:${r.cid ? 'pointer' : 'default'};padding:14px 16px;border-radius:12px;background:#0b1228;border:1px solid rgba(255,255,255,0.08)"><strong>${esc(r.title)}</strong><div style="color:#94a3b8;font-size:13px;margin-top:4px">${esc(r.who ? r.who + ' · ' : '')}${esc(r.why)}</div></div>`).join('') : empty('Nadie esperando turno.')}
        </section>
        <section aria-label="Salteados y errores" style="flex:1 1 400px;min-width:0;display:flex;flex-direction:column;gap:10px">
          <h2 style="margin:0;font-size:16px;color:#fcd34d">Salteados · necesitan algo de vos</h2>
          ${attn.length ? attn.map(r => `<div style="padding:14px 16px;border-radius:12px;background:rgba(245,185,66,0.08);border:1px solid rgba(245,185,66,0.4);display:flex;flex-wrap:wrap;align-items:center;gap:12px">
            <div style="flex:1 1 240px;min-width:0"><strong>${esc(r.title)}</strong><div style="color:#fde68a;font-size:13px;margin-top:4px">${esc(r.why)}</div></div>
            ${r.cid ? `<button type="button" data-a="client" data-id="${esc(r.cid)}" data-tab="ajustes" style="${T.btnGold}">Abrir su perfil</button>` : ''}</div>`).join('') : empty('Todo en orden ✨')}
          <h2 style="margin:10px 0 0;font-size:16px">Terminados hoy · ${done.length}</h2>
          ${done.length ? done.slice(0, 12).map(r => `<div ${clk(r.cid)} style="cursor:${r.cid ? 'pointer' : 'default'};padding:12px 16px;border-radius:12px;background:#0b1228;border:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:14px"><span>${esc(r.title)}${r.who && !r.title.includes(r.who) ? ' · ' + esc(r.who) : ''}</span><span style="color:#6ee7b7">OK</span></div>`).join('') : empty('Todavía nada terminado hoy.')}
          <button type="button" data-a="tech" style="align-self:flex-start;height:40px;padding:0 14px;border-radius:10px;border:1px solid rgba(255,255,255,0.14);background:transparent;color:#cbd5e1">Ver detalle técnico</button>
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
      if (S.tab === 'contenido') html += renderContenido(c);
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
      d.style.cssText = 'max-width:460px;width:92vw;padding:20px;background:#0b1228;color:#f8fafc;border:1px solid rgba(245,185,66,.3);border-radius:16px;';
      d.innerHTML = `<form method="dialog" style="display:flex;flex-direction:column;gap:12px"><h3 style="margin:0;font-family:'Playfair Display',serif;color:#fde68a">${esc(title)}</h3><p style="margin:0;color:#cbd5e1;font-size:14px;line-height:1.45">${esc(message)}</p>${input ? `<input id="ksQuestionInput" value="${esc(value)}" style="width:100%" autofocus>` : ''}<div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" data-cancel style="${T.btnGhost};height:38px">Cancelar</button><button type="submit" style="${T.btnGold};height:38px">${esc(confirmText)}</button></div></form>`;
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
          body: JSON.stringify({ photoUrl, hooks: hooks.slice(0, 4), maxVideos: 4 })
        }, true);
        if (!res?.success) throw new Error(res?.error || 'No se pudo iniciar el bot de Gemini');
        toast(res.message || '🤖 Bot de Gemini Avatar iniciado');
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
    viewMedia: (el) => {
      const c = clientById(S.clientId), item = (c?.uploads || []).find(u => u.id === el.dataset.id);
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
        dlg.style.cssText = 'max-width:760px;width:95vw;background:rgba(9,15,36,0.97);border:1px solid rgba(110,231,183,0.3);padding:20px;';
        document.body.appendChild(dlg);
      }
      const pubRows = pubList.length
        ? pubList.map(({ c, p }) => {
            const safeIgUrl = /^https?:\/\//i.test(String(p.igPostUrl || '')) ? p.igPostUrl : '';
            const link = safeIgUrl
              ? `<a href="${esc(safeIgUrl)}" target="_blank" rel="noopener" style="padding:5px 10px;border-radius:8px;background:rgba(16,185,129,0.2);border:1px solid rgba(110,231,183,0.4);color:#6ee7b7;font-size:12px;font-weight:700;text-decoration:none;white-space:nowrap;">Ver en IG ↗</a>`
              : `<span style="font-size:11.5px;color:#94a3b8;white-space:nowrap;">Sin link</span>`;
            return `<div style="${T.row};align-items:center;">
              <div style="width:46px;height:46px;border-radius:10px;background:#1e2a52;flex:0 0 auto;position:relative;overflow:hidden">${postThumb(p)}</div>
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(handleOf(c))} · ${typeLabel(p)}</div>
                <div style="${T.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.publishedAt ? hhmm(p.publishedAt) + ' hs · ' : ''}${esc(p.title || p.caption || 'Publicación')}</div>
              </div>
              ${link}
            </div>`;
          }).join('')
        : `<div style="padding:14px;color:#94a3b8;font-size:13px;border:1px dashed rgba(255,255,255,0.1);border-radius:10px;">Todavía no hay publicaciones salidas hoy.</div>`;
      const pendRows = pendList.length
        ? `<div style="margin-top:16px;"><h3 style="margin:0 0 8px;font-size:14px;color:#fde68a;">⏰ Faltan publicar hoy (${pendList.length})</h3>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${pendList.map(({ c, p }) => `<div style="display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(245,185,66,0.08);border:1px solid rgba(245,185,66,0.22);font-size:13px;">
                <span style="color:#f5b942;font-weight:700;width:48px;">${hhmm(p.scheduledAt)}</span>
                <span style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(handleOf(c))} · ${typeLabel(p)} · ${esc(p.title || 'Publicación')}</span>
                <span style="font-size:11px;color:#cbd5e1;">${p.status === 'pending_approval' ? 'Por aprobar' : 'Programada'}</span>
              </div>`).join('')}
            </div></div>`
        : '';
      dlg.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
          <h2 id="ksdTodayPubTitle" style="margin:0;font-family:'Playfair Display',serif;font-size:20px;">🚀 Hoy en todas las cuentas</h2>
          <button type="button" id="ksdTodayPubCloseBtn" class="btn btn-outline btn-icon" aria-label="Cerrar">✕</button>
        </div>
        <h3 style="margin:0 0 8px;font-size:14px;color:#6ee7b7;">✅ Publicadas hoy (${pubList.length})</h3>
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
        dlg.style.cssText = 'max-width:720px;width:95vw;background:rgba(9,15,36,0.96);border:1px solid rgba(245,185,66,0.28);padding:18px;';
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
            return `<button type="button" data-pick-id="${esc(u.id)}" style="aspect-ratio:1/1;border-radius:10px;overflow:hidden;border:2px solid rgba(255,255,255,0.14);background:#090f24;padding:0;position:relative;cursor:pointer;">${media}<span class="ksd-add-chk" style="display:none;position:absolute;top:6px;right:6px;width:22px;height:22px;border-radius:50%;background:#f5b942;color:#040712;font-weight:800;font-size:12px;align-items:center;justify-content:center;">✓</span></button>`;
          }).join('') : `<div style="grid-column:1/-1;color:#94a3b8;padding:24px;text-align:center;">${availableSlots ? 'No hay fotos sueltas disponibles en el material. Subí nuevas fotos primero con «Subir».' : 'Este carrusel ya tiene 20 fotos, el máximo permitido por Instagram.'}</div>`}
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
          b.style.borderColor = 'rgba(255,255,255,0.14)';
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
        dlg.style.cssText = 'max-width:780px;width:92vw;max-height:86vh;border-radius:18px;border:1px solid rgba(245,185,66,0.35);background:#090f24;color:#f8fafc;padding:22px;overflow:auto';
        document.body.appendChild(dlg);
      }
      dlg.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><strong style="font-size:20px;color:#fde68a">📖 Biblia Operativa — Studio KS Marketing</strong><button type="button" onclick="this.closest(\'dialog\').close()" style="border:0;background:transparent;color:#94a3b8;font-size:20px;cursor:pointer">✕</button></div><div id="ksdBibleBody" style="font-size:14px;line-height:1.6;color:#cbd5e1">Cargando Biblia...</div>';
      dlg.showModal();
      try {
        const r = await fetch('/api/agency/bible').then(x => x.json());
        const body = $id('ksdBibleBody');
        if (!body) return;
        const typesHtml = (r.contentTypes || []).map(t => `<li><strong>${esc(t.label)}</strong>: ${esc(t.guide)}</li>`).join('');
        const stepsHtml = (r.narrativeSteps || []).map(s => `<li>${esc(s)}</li>`).join('');
        const checkHtml = (r.checklist10 || []).map((q, i) => `<li>${i + 1}. ${esc(q.label)}${q.critical ? ' <span style="color:#fde68a">(Crítico)</span>' : ''}</li>`).join('');
        body.innerHTML = `<p style="padding:12px;border-radius:12px;background:rgba(245,185,66,0.1);border:1px solid rgba(245,185,66,0.25);color:#fde68a"><strong>Principio Fundamental:</strong> Creá contenido para personas, no simplemente videos para redes sociales. Nunca mezcles estrategias ni publiques contenido vacío.</p>
          <h3 style="color:#fff;margin:14px 0 6px">Los 7 Tipos de Contenido (A–G)</h3><ul style="margin:0;padding-left:18px">${typesHtml}</ul>
          <h3 style="color:#fff;margin:14px 0 6px">Estructura Narrativa Obligatoria (7 pasos)</h3><ul style="margin:0;padding-left:18px">${stepsHtml}</ul>
          <h3 style="color:#fff;margin:14px 0 6px">Autocontrol de Calidad (10 puntos antes de entregar)</h3><ul style="margin:0;padding-left:18px">${checkHtml}</ul>`;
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
      const folder = e.target.closest('[data-a="openFolder"][data-gid]:not([data-gid="folder_avatar"])');
      if (!chip && !folder) return;
      e.preventDefault();
      if (chip) chip.style.outline = '2px solid #fb7185';
      if (folder) folder.style.outline = '2px solid #f5b942';
    });
    root.addEventListener('dragleave', (e) => {
      const chip = e.target.closest('[data-a="matFilter"][data-k="trashed"]');
      const folder = e.target.closest('[data-a="openFolder"][data-gid]:not([data-gid="folder_avatar"])');
      if (chip) chip.style.outline = '';
      if (folder) folder.style.outline = '';
    });
    root.addEventListener('drop', async (e) => {
      const chip = e.target.closest('[data-a="matFilter"][data-k="trashed"]');
      const folder = e.target.closest('[data-a="openFolder"][data-gid]:not([data-gid="folder_avatar"])');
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
    window.addEventListener('ks-overview', () => { if (!document.activeElement || document.activeElement.tagName !== 'INPUT') renderAll(); });
    const inClient = !$id('workspaceView')?.classList.contains('hidden') && g('currentClient')?.();
    if (inClient) { S.section = 'clientes'; S.clientId = g('currentClient')().id; S.tab = 'todo'; }
    renderAll();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
