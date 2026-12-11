// Portal del cliente en el celular — pantalla 7 del diseño aprobado (11/12/2026).
// Solo se activa en pantallas angostas (celular). En la computadora el portal sigue como siempre.
//   Inicio: saludo, aviso «para aprobar», cómo se ve el perfil, «Subir material» y «Calendario»
//   Barra de abajo: Inicio · Contenido · Números · Mi cuenta (cada una muestra las secciones de siempre)
(function () {
  'use strict';
  const $id = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const mq = window.matchMedia('(max-width: 760px)');
  const data = () => { try { return typeof clientData !== 'undefined' ? clientData : null; } catch { return null; } };
  const pad = (n) => String(n).padStart(2, '0');
  const dayOf = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const hhmm = (iso) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const typeLabel = (p) => p.type === 'reel' ? 'Reel' : p.type === 'story' ? 'Historia' : (Array.isArray(p.mediaUrls) && p.mediaUrls.length > 1) ? 'Carrusel' : 'Publicación';
  const TAB_FOR = { gallery: 'contenido', calendar: 'contenido', stats: 'numeros', objectives: 'numeros', extras: 'cuenta', ig: 'inicio', all: 'inicio' };
  const S = { tab: 'inicio', feed: 'feed', menu: false };
  const ring = 'border-radius:50%;padding:2px;background:linear-gradient(135deg,#e11d89,#f5b942);flex:0 0 auto';

  function thumb(p) {
    const fn = window.karenPostMediaHtml;
    const style = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block';
    if (fn) { try { return fn(p, { style }); } catch {} }
    const u = p.thumbnailUrl || p.mediaUrl || (p.mediaUrls || [])[0];
    return u ? `<img src="${esc(u)}" alt="" loading="lazy" style="${style}" onerror="this.remove()">` : '';
  }
  const cell = (inner, i, badge) => `<div style="aspect-ratio:4/5;background:${i % 2 ? '#1e2a52' : '#2a1d3f'};position:relative;overflow:hidden">${inner || ''}${badge ? `<span style="position:absolute;top:6px;right:6px;padding:1px 6px;border-radius:6px;background:#f5b942;color:#040712;font-size:10px;font-weight:700;z-index:2">${badge}</span>` : ''}</div>`;

  function home(c) {
    const posts = c.posts || [], today = dayOf(new Date());
    const published = posts.filter(p => p.status === 'published');
    const approvals = posts.filter(p => p.status === 'pending_approval').sort((a, b) => String(a.scheduledAt || '9999').localeCompare(String(b.scheduledAt || '9999')));
    const todayPost = posts.find(p => p.scheduledAt && dayOf(p.scheduledAt) === today && p.status !== 'published');
    const feedPosts = (S.feed === 'reels' ? published.filter(p => p.type === 'reel') : S.feed === 'stories' ? published.filter(p => p.type === 'story') : published.filter(p => p.type !== 'reel' && p.type !== 'story'))
      .slice().sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    const cells = [];
    if (todayPost && S.feed === 'feed') cells.push(cell(thumb(todayPost), 0, 'HOY'));
    feedPosts.slice(0, 6 - cells.length).forEach(p => cells.push(cell(thumb(p), cells.length)));
    while (cells.length < 6) cells.push(cell('', cells.length));
    const acc = (c.igAnalytics || c.instagramSnapshot?.insights || {}).account || {};
    const followers = Number(acc.followers ?? c.metrics?.followers ?? c.instagramSnapshot?.followers ?? 0);
    const following = Number(acc.following ?? c.instagramSnapshot?.following ?? 0);
    const av = c.profilePicUrl ? `<img src="${esc(c.profilePicUrl)}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover;border:2px solid #000;box-sizing:border-box">` : `<div style="width:100%;height:100%;border-radius:50%;background:#1e2a52;border:2px solid #000;box-sizing:border-box"></div>`;
    const tabBtn = (k, l) => `<div data-k="feed:${k}" style="flex:1;padding:8px;cursor:pointer;${S.feed === k ? 'border-bottom:2px solid #f8fafc;font-weight:700' : 'color:#94a3b8'}">${l}</div>`;
    const first = approvals[0];
    return `<div style="padding:12px 16px;display:flex;flex-direction:column;gap:12px">
      ${first ? `<div style="padding:12px;border-radius:14px;background:rgba(245,185,66,0.1);border:1px solid rgba(245,185,66,0.35);display:flex;align-items:center;gap:10px">
        <div style="flex:1;font-size:13px"><strong>${approvals.length} publicación${approvals.length === 1 ? '' : 'es'} para aprobar</strong><br><span style="color:#cbd5e1">${esc(typeLabel(first))}${first.scheduledAt ? (dayOf(first.scheduledAt) === today ? ' de hoy ' : ' del ' + new Date(first.scheduledAt).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ') + hhmm(first.scheduledAt) : ''}</span></div>
        <button type="button" data-k="approve:${esc(first.id)}" style="height:44px;padding:0 14px;border-radius:10px;border:0;background:#f5b942;color:#040712;font-weight:700">Ver</button></div>` : ''}
      <div style="border-radius:22px;border:1px solid rgba(245,185,66,0.35);background:#000;overflow:hidden">
        <div style="padding:12px 14px;display:flex;align-items:center;gap:12px">
          <div style="width:58px;height:58px;${ring}">${av}</div>
          <div style="flex:1;display:flex;justify-content:space-around;text-align:center;font-size:12px">
            <div><strong style="font-size:15px">${published.length.toLocaleString('es-AR')}</strong><br>posts</div>
            <div><strong style="font-size:15px">${followers.toLocaleString('es-AR')}</strong><br>seguidores</div>
            <div><strong style="font-size:15px">${following.toLocaleString('es-AR')}</strong><br>seguidos</div></div></div>
        <div style="padding:0 14px 10px;font-size:13px"><strong>@${esc(String(c.igHandle || '').replace(/^@/, ''))}</strong><br><span style="color:#cbd5e1">Así se va a ver tu perfil esta semana</span></div>
        <div style="display:flex;border-top:1px solid #222;font-size:12px;text-align:center">${tabBtn('feed', 'Feed')}${tabBtn('reels', 'Reels')}${tabBtn('stories', 'Historias')}</div>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px">${cells.join('')}</div></div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
        <button type="button" data-k="upload" style="height:48px;border-radius:12px;border:0;background:linear-gradient(135deg,#e11d89,#f5b942);color:#fff;font-weight:700">Subir material</button>
        <button type="button" data-k="calendar" style="height:48px;border-radius:12px;border:1px solid rgba(255,255,255,0.14);background:#0b1228;color:#f8fafc;font-weight:600">Calendario</button></div></div>`;
  }

  function account() {
    const row = (k, label, sub) => `<button type="button" data-k="${k}" style="display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;padding:14px;border-radius:12px;border:1px solid rgba(255,255,255,0.08);background:#0b1228;color:#f8fafc;text-align:left"><strong style="font-size:14px">${label}</strong><span style="color:#94a3b8;font-size:12px">${sub}</span></button>`;
    const needsConnect = $id('igConnectChip') && !$id('igConnectChip').hidden;
    return `<div style="padding:12px 16px 0;display:flex;flex-direction:column;gap:8px">
      ${needsConnect ? row('igconnect', '🔗 Conectar Instagram', 'Un toque y listo: así podemos publicar por vos') : ''}
      ${row('igaccess', '🔒 Mi Instagram', 'Tu acceso va cifrado y solo se usa para gestionar tu cuenta')}
      ${row('support', '🛟 Soporte', 'Escribinos si necesitás ayuda')}
      ${$id('logoutBtn') && !$id('logoutBtn').classList.contains('hidden') ? row('logout', $id('logoutBtn').textContent || 'Salir', 'Cerrar la sesión en este celular') : ''}</div>`;
  }

  function header(c) {
    const first = String(c.name || c.contactName || c.businessName || '').trim().split(/\s+/)[0] || 'de nuevo';
    const connected = Boolean(c.composioConnected || c.igConnected || c.chromeProfile?.loggedInAt || ($id('igConnectChip') && $id('igConnectChip').hidden));
    return `<div style="height:3px;background:linear-gradient(90deg,#e11d89,#f5b942)"></div>
      <header style="display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,0.08)">
        <div style="width:34px;height:34px;border-radius:10px;border:1px solid rgba(245,185,66,0.4);color:#f5b942;font-family:'Playfair Display',serif;font-weight:700;display:flex;align-items:center;justify-content:center">KS</div>
        <strong style="font-size:15px">Hola, ${esc(first)}</strong>
        <span data-k="${connected ? 'noop' : 'igconnect'}" style="margin-left:auto;padding:5px 10px;border-radius:999px;font-size:12px;${connected ? 'background:rgba(16,185,129,0.12);color:#6ee7b7' : 'background:rgba(251,113,133,0.14);color:#fda4af;cursor:pointer'}">${connected ? 'Instagram ✓' : 'Conectar Instagram'}</span>
      </header>`;
  }

  function nav() {
    const items = [['inicio', 'Inicio'], ['contenido', 'Contenido'], ['numeros', 'Números'], ['cuenta', 'Mi cuenta']];
    return `<nav aria-label="Secciones del portal" style="display:flex;border-top:1px solid rgba(255,255,255,0.08);background:#090f24;font-size:11px;text-align:center">
      ${items.map(([k, l]) => `<a href="#" data-k="tab:${k}" style="flex:1;padding:12px 4px;text-decoration:none;${S.tab === k ? 'color:#fde68a;font-weight:700' : 'color:#94a3b8'}">${l}</a>`).join('')}</nav>`;
  }

  function render() {
    const app = $id('kscApp');
    const dash = $id('dashSection');
    const c = data();
    const on = mq.matches && c && dash && !dash.classList.contains('hidden');
    document.body.classList.toggle('ksc-on', Boolean(on));
    if (!app) return;
    if (!on) { app.innerHTML = ''; return; }
    if (dash) { dash.dataset.mobileTab = 'all'; dash.dataset.ksc = S.tab; }
    app.innerHTML = `${header(c)}<div id="kscBody">${S.tab === 'inicio' ? home(c) : S.tab === 'cuenta' ? account() : ''}</div><div id="kscNav">${nav()}</div>`;
  }

  function setTab(k, then) {
    S.tab = k;
    render();
    window.scrollTo({ top: 0 });
    if (then) setTimeout(then, 80);
  }

  const ACTIONS = {
    tab: (v) => setTab(v),
    feed: (v) => { S.feed = v; render(); },
    upload: () => $id('openClientUploadBtn')?.click(),
    calendar: () => setTab('contenido', () => $id('clientCalendarSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' })),
    approve: (v) => { if (typeof window.openClientPostDetail === 'function') window.openClientPostDetail(v); },
    igconnect: () => $id('igConnectChip')?.click(),
    igaccess: () => $id('igAccessChip')?.click(),
    support: () => { location.href = '/soporte'; },
    logout: () => $id('logoutBtn')?.click(),
    noop: () => {}
  };

  function init() {
    if (!$id('dashSection')) return setTimeout(init, 200);
    if (!$id('kscApp')) {
      const app = document.createElement('div');
      app.id = 'kscApp';
      document.body.prepend(app);
      app.addEventListener('click', (e) => {
        const el = e.target.closest('[data-k]');
        if (!el) return;
        e.preventDefault();
        const [a, ...rest] = el.dataset.k.split(':');
        ACTIONS[a]?.(rest.join(':'));
      });
    }
    // Los atajos viejos del portal llevan a la pestaña nueva que corresponde
    window.setClientMobileTab = (tab) => { if (mq.matches) setTab(TAB_FOR[tab] || 'inicio'); else { const d = $id('dashSection'); if (d) d.dataset.mobileTab = tab || 'all'; } };
    const orig = typeof renderDashboard === 'function' ? renderDashboard : null;
    if (orig && !orig.__ksc) {
      const w = function () { const r = orig.apply(this, arguments); try { render(); } catch (e) { console.warn('[portal]', e); } return r; };
      w.__ksc = true; window.renderDashboard = w;
    }
    mq.addEventListener?.('change', render);
    // Por si algo cambia sin pasar por renderDashboard (entrar, salir, chips de Instagram)
    setInterval(() => { const dash = $id('dashSection'); const on = mq.matches && data() && dash && !dash.classList.contains('hidden'); if (Boolean(on) !== document.body.classList.contains('ksc-on') || (on && !$id('kscBody'))) render(); }, 1000);
    render();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
