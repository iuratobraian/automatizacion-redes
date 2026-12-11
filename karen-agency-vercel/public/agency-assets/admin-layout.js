// Panel ordenado de Karen Studio (diseño aprobado el 11/12/2026).
// Capa de organización sobre el admin existente: NO cambia cómo funciona cada cosa, solo dónde está.
//  · Arriba 6 secciones: Inicio · Clientes · Contenido · Prospectos · Bots · Agencia
//  · Ficha del cliente con pestañas: Contenido · Calendario · Mensajes · Estadísticas · Tienda · Ajustes · Todo
//  · Bots: qué trabaja, qué espera turno, qué se salteó y por qué (en una frase)
//  · Ajustes del cliente: conexión, cómo publica, Facebook/Threads y todas las acciones en un solo lugar
(function () {
  'use strict';
  const $id = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  // Lee funciones y datos del script principal del admin (son globales de ese script)
  const G = {
    overviewData: () => typeof overviewData !== 'undefined' ? overviewData : undefined,
    currentClient: () => typeof currentClient === 'function' ? currentClient : undefined,
    showOverviewView: () => typeof showOverviewView === 'function' ? showOverviewView : undefined,
    enterClientSpace: () => typeof enterClientSpace === 'function' ? enterClientSpace : undefined,
    renderBotsTerminal: () => typeof renderBotsTerminal === 'function' ? renderBotsTerminal : undefined,
    closeFabricaReelsView: () => typeof closeFabricaReelsView === 'function' ? closeFabricaReelsView : undefined,
    fetchAdminEndpoint: () => typeof fetchAdminEndpoint === 'function' ? fetchAdminEndpoint : undefined,
    getAdminToken: () => typeof getAdminToken === 'function' ? getAdminToken : undefined,
    apiAdmin: () => typeof apiAdmin === 'function' ? apiAdmin : undefined,
    bridgeOnline: () => typeof bridgeOnline !== 'undefined' ? bridgeOnline : false,
    bridge: () => typeof bridge === 'function' ? bridge : undefined,
    showToast: () => typeof showToast === 'function' ? showToast : undefined,
    IG_MODES: () => typeof IG_MODES !== 'undefined' ? IG_MODES : undefined,
    openIgApiDialog: () => typeof openIgApiDialog === 'function' ? openIgApiDialog : undefined,
    openChromeProfileDialog: () => typeof openChromeProfileDialog === 'function' ? openChromeProfileDialog : undefined
  };
  const g = (name) => { try { return G[name]?.(); } catch { return undefined; } };

  // ── 1. Secciones de arriba ───────────────────────────────────────────────
  const SECTIONS = [
    ['inicio', 'Inicio', 'Lo que hay que hacer hoy'],
    ['clientes', 'Clientes', 'Todas las cuentas'],
    ['contenido', 'Contenido', 'Fábrica, VoxStudio, Meta AI y cola'],
    ['prospectos', 'Prospectos', 'Clientes nuevos para la agencia'],
    ['bots', 'Bots', 'Qué corre, qué espera y por qué'],
    ['agencia', 'Agencia', 'Cobros, sitio, música y bitácora']
  ];
  let current = 'inicio';

  function buildTopNav() {
    const nav = document.querySelector('.ks-top-nav');
    if (!nav || $id('ksMainNav')) return;
    nav.querySelectorAll(':scope > .ks-chip:not(#topBridgePill)').forEach(b => b.classList.add('ks-legacy-hidden'));
    const wrap = document.createElement('div');
    wrap.id = 'ksMainNav';
    wrap.className = 'ks-main-nav';
    wrap.innerHTML = SECTIONS.map(([k, label, tip]) => `<button type="button" class="ks-nav-btn" data-ks-nav="${k}" title="${esc(tip)}">${label}${k === 'bots' ? ' <span id="ksNavBotsCount" class="ks-nav-count hidden">0</span>' : ''}</button>`).join('');
    nav.prepend(wrap);
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ks-nav]');
      if (b) go(b.dataset.ksNav);
    });
    // Menú del celular: las mismas secciones arriba de todo
    const drawer = document.querySelector('#adminMobileDrawer .ks-drawer-sheet');
    if (drawer && !$id('ksDrawerNav')) {
      const d = document.createElement('div');
      d.id = 'ksDrawerNav';
      d.className = 'ks-drawer-nav';
      d.innerHTML = SECTIONS.map(([k, label]) => `<button type="button" class="ks-drawer-link" data-drawer-close data-ks-nav="${k}"><span>${label}</span><span>→</span></button>`).join('');
      drawer.prepend(d);
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ks-nav]');
        if (!b) return;
        $id('adminMobileDrawer')?.close?.();
        go(b.dataset.ksNav);
      });
    }
  }

  function markNav(k) {
    current = k;
    document.querySelectorAll('[data-ks-nav]').forEach(b => b.classList.toggle('is-active', b.dataset.ksNav === k));
  }

  const OV_TITLES = {
    inicio: ['Buen día. Esto es lo de hoy.', 'Primero lo que necesita una decisión tuya. Lo demás lo hacen los bots.'],
    clientes: ['Clientes', 'Tocá una cuenta para abrir su ficha.'],
    contenido: ['Contenido', 'Las herramientas para producir, para cualquier cliente.'],
    prospectos: ['Prospectos', 'Buscar negocios que necesitan marketing.'],
    agencia: ['Agencia', 'El negocio: cobros, sitio, música y bitácora.']
  };

  function go(k) {
    if (k === 'bots') return showBots();
    hideBots();
    const showOv = g('showOverviewView');
    const fabricaOpen = !$id('fabricaReelsView')?.classList.contains('hidden');
    if ($id('overviewView')?.classList.contains('hidden') || fabricaOpen) showOv?.();
    setOvMode(k);
    markNav(k);
    if (k === 'prospectos') { const d = $id('agencyProspectsDetails'); if (d && 'open' in d) d.open = true; }
    if (k === 'contenido') { const d1 = $id('contentQueueDetails'); const d2 = $id('metaRoundDetails'); if (d1 && 'open' in d1) d1.open = true; if (d2 && 'open' in d2) d2.open = true; }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function tagOverview() {
    const ov = $id('overviewView');
    if (!ov || ov.dataset.ksTagged) return;
    ov.dataset.ksTagged = '1';
    const tag = (el, v) => { if (el) el.dataset.ovSec = v; };
    // Todo lo que no se nombra acá aparece en Inicio
    [...ov.children].forEach(ch => { if (!ch.dataset.ovSec) ch.dataset.ovSec = 'inicio'; });
    tag(ov.querySelector('.ov-hero'), 'inicio clientes contenido prospectos agencia');
    tag($id('ovPendingPayAlert'), 'inicio agencia');
    tag(ov.querySelector('.ov-kpi-strip'), 'inicio');
    tag($id('todayInboxCard'), 'inicio');
    tag($id('ovAutomations'), 'contenido prospectos');
    tag($id('metaRoundCard'), 'contenido');
    tag($id('contentQueueCard'), 'contenido');
    tag($id('agencyProspectsCard'), 'prospectos');
    tag($id('ovClientsBlock'), 'inicio clientes');
    const tools = ov.querySelector('.ov-hero-tools');
    if (tools) tools.dataset.ovSec = 'agencia';

    // Contenido: accesos a las herramientas de producción
    const contentTools = document.createElement('section');
    contentTools.id = 'ksContentTools';
    contentTools.dataset.ovSec = 'contenido';
    contentTools.className = 'ks-tiles';
    contentTools.innerHTML = `
      <button type="button" class="ks-tile" data-ks-click="openFabricaReelsBtn"><b>🎬 Fábrica de Reels</b><small>Plantillas, filtros, velocidad y VoxStudio (voces en off)</small></button>
      <button type="button" class="ks-tile" data-ks-click="topMetaBtn"><b>🎥 Videos con Meta AI</b><small>Ronda diaria y régimen de cada cliente</small></button>
      <button type="button" class="ks-tile" data-ks-click="topQueueBtn"><b>🏭 Cola de creación</b><small>Cada video nuevo se convierte en reel solo</small></button>`;
    const hero = ov.querySelector('.ov-hero');
    hero ? hero.after(contentTools) : ov.prepend(contentTools);

    // Agencia: todo lo del negocio en un lugar
    const agency = document.createElement('section');
    agency.id = 'ksAgencyPanel';
    agency.dataset.ovSec = 'agencia';
    agency.className = 'ks-tiles';
    agency.innerHTML = `
      <button type="button" class="ks-tile" data-ks-dialog="walletSalesDialog"><b>💼 Cobros, ingresos y vencimientos</b><small>Comprobantes, pagos y quién vence</small></button>
      <button type="button" class="ks-tile" data-ks-dialog="newClientDialog"><b>➕ Alta de cliente</b><small>Sumar una cuenta nueva</small></button>
      <button type="button" class="ks-tile" data-ks-click="openGlobalConfigBtn"><b>🌐 Sitio, servicios y precios</b><small>Landing, textos y servicios (Google Maps incluido)</small></button>
      <button type="button" class="ks-tile" data-ks-dialog="portalMusicDialog"><b>🎵 Música del portal</b><small>Audio ambiente del portal</small></button>
      <button type="button" class="ks-tile" data-ks-dialog="quickNotesDialog"><b>📝 Bitácora interna</b><small>Recordatorios y seguimiento</small></button>
      <a class="ks-tile" href="/client?admin=1"><b>👤 Ver el portal del cliente</b><small>Cómo lo ve tu cliente</small></a>`;
    (hero || ov.firstElementChild)?.after(agency);

    ov.addEventListener('click', (e) => {
      const c = e.target.closest('[data-ks-click]');
      if (c) { $id(c.dataset.ksClick)?.click(); return; }
      const d = e.target.closest('[data-ks-dialog]');
      if (d) $id(d.dataset.ksDialog)?.showModal?.();
    });
  }

  function setOvMode(k) {
    const ov = $id('overviewView');
    if (!ov) return;
    tagOverview();
    ov.dataset.ovMode = k;
    const t = OV_TITLES[k];
    const h1 = ov.querySelector('.ov-hero h1');
    const sub = $id('overviewPulseSubtitle');
    if (t && h1) h1.textContent = t[0];
    if (t && sub) sub.textContent = t[1];
    const where = $id('topWhere');
    if (where) where.textContent = (SECTIONS.find(s => s[0] === k) || [])[1] || 'Inicio';
  }

  // ── 2. Ficha del cliente con pestañas ─────────────────────────────────────
  const WS_TABS = [
    ['contenido', 'Contenido'], ['calendario', 'Calendario'], ['mensajes', 'Mensajes'],
    ['estadisticas', 'Estadísticas'], ['tienda', 'Tienda'], ['ajustes', 'Ajustes'], ['todo', 'Todo']
  ];
  const SEC_MAP = { material: 'contenido', ig: 'contenido', pending: 'calendario', calendar: 'calendario', dms: 'mensajes', comments: 'mensajes', stats: 'estadisticas', recommendations: 'estadisticas', tiendacloud: 'tienda' };
  const OLD_TAB_MAP = { material: 'contenido', ig: 'contenido', pending: 'calendario', calendar: 'calendario', dms: 'mensajes', comments: 'mensajes', tiendacloud: 'tienda', stats: 'estadisticas', all: 'todo' };
  let wsTab = 'contenido';

  function buildWsTabs() {
    const ws = $id('workspaceView');
    if (!ws || $id('ksWsTabs')) return;
    ws.querySelectorAll('[data-admin-sec]').forEach(el => { el.dataset.wsSec = SEC_MAP[el.dataset.adminSec] || 'todo'; });
    const obj = $id('unifiedObjectivesCard'); if (obj) obj.dataset.wsSec = 'estadisticas';
    const adv = $id('advisorBlock'); if (adv) adv.dataset.wsSec = 'estadisticas';
    const nav = document.createElement('nav');
    nav.id = 'ksWsTabs';
    nav.className = 'ks-ws-tabs';
    nav.setAttribute('aria-label', 'Pestañas del cliente');
    nav.innerHTML = `<button type="button" class="ks-ws-back" title="Volver a Clientes">←</button>` +
      WS_TABS.map(([k, l]) => `<button type="button" class="ks-ws-tab" data-ws-tab="${k}">${l}</button>`).join('');
    const bar = $id('adminMobileSectionBar');
    bar ? bar.after(nav) : ws.prepend(nav);
    nav.addEventListener('click', (e) => {
      if (e.target.closest('.ks-ws-back')) return go('clientes');
      const b = e.target.closest('[data-ws-tab]');
      if (b) setWsTab(b.dataset.wsTab);
    });
    const panel = document.createElement('section');
    panel.id = 'ksSettingsPanel';
    panel.dataset.wsSec = 'ajustes';
    panel.className = 'ks-settings';
    nav.after(panel);
    // Los atajos viejos (menú del celular, enlaces) llevan a la pestaña nueva que corresponde
    window.setAdminMobileTab = (tab) => setWsTab(OLD_TAB_MAP[tab] || 'todo');
  }

  function setWsTab(k) {
    const ws = $id('workspaceView');
    if (!ws) return;
    wsTab = k;
    ws.dataset.mobileTab = 'all'; // apaga las reglas viejas del celular
    ws.dataset.wsTab = k;
    document.querySelectorAll('#ksWsTabs [data-ws-tab]').forEach(b => b.classList.toggle('is-active', b.dataset.wsTab === k));
    if (k === 'mensajes') { ['dmInboxDetails', 'dmQueueDetails', 'commentsInboxDetails'].forEach(id => { const d = $id(id); if (d && 'open' in d) d.open = true; }); }
    if (k === 'ajustes' || k === 'todo') renderSettings();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ── 3. Ajustes del cliente ────────────────────────────────────────────────
  function renderSettings() {
    const panel = $id('ksSettingsPanel');
    const c = g('currentClient')?.();
    if (!panel || !c) return;
    const mode = c.igPublishMode || 'auto';
    const modes = g('IG_MODES') || [['auto', 'Automático', ''], ['api', 'Solo API oficial', ''], ['chrome', 'Mi Chrome (Playwriter)', ''], ['browser', 'Navegador robot', '']];
    const cp = c.crossPost || {};
    const ok = (v, yes, no) => v ? `<span class="ks-ok">✅ ${yes}</span>` : `<span class="ks-warn">⚠️ ${no}</span>`;
    const btn = (id, label) => $id(id) ? `<button type="button" class="btn btn-outline btn-sm" data-ks-click="${id}">${label}</button>` : '';
    panel.innerHTML = `
      <div class="ks-set-card">
        <h3>1 · Conexión de @${esc(c.igHandle || '')}</h3>
        <div class="ks-set-grid">
          <div class="ks-set-item"><b>API oficial</b>${ok(c.composioConnected, 'Conectada', 'Sin conectar')}<button type="button" class="btn btn-outline btn-sm" data-ks-fn="openIgApiDialog">Revisar / conectar</button></div>
          <div class="ks-set-item"><b>Clave de Instagram</b>${ok(c.igCredentialSaved || c.igCredential?.data, 'Guardada cifrada', 'El cliente no la cargó')}<small>La carga el cliente en su portal («🔒 Mi Instagram»).</small></div>
          <div class="ks-set-item"><b>Perfil de Chrome</b>${ok(c.chromeProfile?.loggedInAt, 'Sesión iniciada', 'Sin preparar')}<button type="button" class="btn btn-outline btn-sm" data-ks-fn="openChromeProfileDialog">Preparar perfil</button></div>
        </div>
      </div>
      <div class="ks-set-card">
        <h3>2 · Cómo publica</h3>
        <div class="ks-set-grid">
          ${modes.map(([k, label, help]) => `<label class="ks-mode ${k === mode ? 'is-on' : ''}"><input type="radio" name="ksMode" value="${k}" ${k === mode ? 'checked' : ''}><span><b>${esc(label)}</b><small>${esc(help)}</small></span></label>`).join('')}
        </div>
        <div class="ks-set-row">
          <label><input type="checkbox" id="ksCpFb" ${cp.facebook ? 'checked' : ''}> Compartir también en Facebook</label>
          <label><input type="checkbox" id="ksCpTh" ${cp.threads ? 'checked' : ''}> Compartir también en Threads</label>
          <small>${cp.answeredAt ? 'Elegido el ' + new Date(cp.answeredAt).toLocaleDateString() : 'El cliente todavía no eligió: lo puede hacer en su portal.'}</small>
        </div>
      </div>
      <div class="ks-set-card">
        <h3>3 · Herramientas de la cuenta</h3>
        <div class="ks-set-groups">
          <div><h4>Instagram</h4>${btn('connectIgBotBtn', '🤖 Conectar con el bot')}${btn('launchBrowserBtn', '🌐 Abrir su perfil')}${btn('verifyBrowserBtn', '✅ Verificar sesión')}</div>
          <div><h4>TikTok</h4>${btn('launchTikTokBtn', '🔐 Iniciar sesión')}${btn('verifyTikTokBtn', '✅ Verificar sesión')}${btn('publishTikTokBtn', '🚀 Publicar último reel')}</div>
          <div><h4>Datos</h4>${btn('scrapeIgBtn', '🔍 Recolectar perfil')}${btn('dailyStatsBtn', '📈 Estadísticas de hoy')}${btn('openAdvisorBtn', '🧠 Asesor de crecimiento')}</div>
          <div><h4>Contenido con IA</h4>${btn('metaRunBtn', '🎥 Generar videos ahora')}${btn('metaConfigBtn', '🗂️ Régimen y prompts')}</div>
          <div><h4>Contrato e integraciones</h4>${btn('openSettingsBtn', '⚙️ Redes, perfil y cobros')}${btn('syncDriveNowBtn', '☁️ Sincronizar Google Drive')}</div>
        </div>
      </div>`;
  }

  async function saveForClient(path, body) {
    const c = g('currentClient')?.();
    if (!c) return;
    const fetchAdmin = g('fetchAdminEndpoint'), tokenOf = g('getAdminToken'), apiAdmin = g('apiAdmin');
    const opts = { method: 'PUT', body: JSON.stringify(body) };
    let saved = 0, err = null;
    try { const r = await fetchAdmin('', path, opts, tokenOf(false)); r.resp.ok ? saved++ : (err = new Error(r.data?.error || `Error ${r.resp.status}`)); } catch (e) { err = e; }
    if (g('bridgeOnline') && location.origin !== g('bridge')?.()) { try { await apiAdmin(path, opts, true); saved++; } catch (e) { err = err || e; } }
    if (!saved) throw err || new Error('No se pudo guardar');
  }

  function bindSettings() {
    const panel = $id('ksSettingsPanel');
    if (!panel || panel.dataset.bound) return;
    panel.dataset.bound = '1';
    panel.addEventListener('click', (e) => {
      const fn = e.target.closest('[data-ks-fn]');
      if (fn) { const f = g(fn.dataset.ksFn); if (typeof f === 'function') f(); return; }
      const c = e.target.closest('[data-ks-click]');
      if (c) { $id('actionsMenuPanel')?.classList.add('hidden'); $id(c.dataset.ksClick)?.click(); }
    });
    panel.addEventListener('change', async (e) => {
      const c = g('currentClient')?.();
      if (!c) return;
      try {
        if (e.target.name === 'ksMode') {
          await saveForClient(`/api/agency/admin/clients/${c.id}/ig-publish-mode`, { mode: e.target.value });
          c.igPublishMode = e.target.value;
          c.igPublishModeUpdatedAt = new Date().toISOString();
          renderSettings();
          g('showToast')?.('Forma de publicar guardada');
        } else if (e.target.id === 'ksCpFb' || e.target.id === 'ksCpTh') {
          const body = { facebook: $id('ksCpFb').checked, threads: $id('ksCpTh').checked };
          await saveForClient(`/api/agency/admin/clients/${c.id}/cross-post`, body);
          c.crossPost = { ...body, answeredAt: new Date().toISOString() };
          renderSettings();
          g('showToast')?.('Guardado');
        }
      } catch (err) { g('showToast')?.('No se pudo guardar: ' + err.message); }
    });
  }

  // ── 4. Bots ───────────────────────────────────────────────────────────────
  let botsTimer = null;
  let techOpen = false; // el registro técnico flotante solo se abre si lo pedís
  function buildBotsView() {
    if ($id('ksBotsView')) return;
    const shell = $id('adminMainShell');
    if (!shell) return;
    const v = document.createElement('section');
    v.id = 'ksBotsView';
    v.className = 'ks-bots hidden';
    v.innerHTML = `
      <header class="ks-bots-head">
        <div><h1 class="font-serif">Bots</h1><p>Cada fila dice qué hace el bot, en qué cuenta y, si espera o se saltea, por qué.</p></div>
        <div class="ks-bots-tools"><span id="ksBotsPc" class="ks-pill">PC…</span><button type="button" class="btn btn-outline btn-sm" id="ksBotsTech">Ver detalle técnico</button></div>
      </header>
      <div class="ks-bots-cols">
        <section><h2>Trabajando ahora</h2><div id="ksBotsRunning"></div><h2>Esperando turno</h2><div id="ksBotsWaiting"></div></section>
        <section><h2 class="ks-amber">Salteados o con error · necesitan algo de vos</h2><div id="ksBotsAttention"></div><h2>Terminados</h2><div id="ksBotsDone"></div></section>
      </div>`;
    const ov = $id('overviewView');
    ov ? ov.after(v) : shell.prepend(v);
    $id('ksBotsTech').onclick = () => { techOpen = true; $id('botMonitorDialog')?.classList.remove('hidden'); };
    $id('closeBotMonitorBtn')?.addEventListener('click', () => { techOpen = false; });
  }

  function botRows() {
    const bots = g('overviewData')?.bots || {};
    const clients = g('overviewData')?.clients || [];
    const rows = Object.entries(bots).map(([key, b]) => {
      const [cid] = key.split(':');
      const c = clients.find(x => x.id === cid);
      const logs = (b.logs || []).map(l => String(l).replace(/^\[[^\]]*\]\s*/, ''));
      const title = (logs[0] || key).replace(/\.\.\.$/, '');
      const last = logs[logs.length - 1] || '';
      const tail = logs.slice(-6).join('\n');
      let state = 'done';
      if (b.status === 'running') state = /⏳.*(ocupado|turno)/i.test(last) ? 'waiting' : 'running';
      else if (/Salteado/.test(tail)) state = 'skipped';
      else if (b.status === 'error') state = 'error';
      const why = state === 'skipped' ? (tail.match(/⏸[^\n]*/) || [last])[0] : state === 'error' ? (tail.match(/(❌|ERR:)[^\n]*/g) || [last]).pop() : last;
      const human = String(why).replace(/^ERR:\s*/, '').replace(/^Finalizado con código 0$/, '✅ Terminado bien').replace(/^Finalizado con código (\d+)$/, '❌ Terminó con un problema (código $1). Abrí «Ver detalle técnico».');
      return { key, state, title, why: human, who: c ? (c.businessName || c.name || '@' + c.igHandle) : '', startedAt: b.startedAt || '' };
    });
    return rows.sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  }

  function renderBots() {
    const rows = botRows();
    const card = (r, cls) => `<div class="ks-bot ${cls}"><div class="ks-bot-top"><b>${esc(r.title)}</b><span>${esc(r.who)}</span></div><div class="ks-bot-why">${esc(r.why)}</div></div>`;
    const fill = (id, list, cls, empty) => { const el = $id(id); if (el) el.innerHTML = list.length ? list.map(r => card(r, cls)).join('') : `<div class="ks-bot-empty">${empty}</div>`; };
    fill('ksBotsRunning', rows.filter(r => r.state === 'running'), 'is-run', 'Ningún bot trabajando ahora.');
    fill('ksBotsWaiting', rows.filter(r => r.state === 'waiting'), 'is-wait', 'Nadie esperando turno.');
    fill('ksBotsAttention', rows.filter(r => r.state === 'skipped' || r.state === 'error'), 'is-attn', 'Todo en orden ✨');
    fill('ksBotsDone', rows.filter(r => r.state === 'done').slice(0, 12), 'is-done', 'Todavía nada terminado hoy.');
    const online = g('bridgeOnline');
    const pc = $id('ksBotsPc');
    if (pc) { pc.textContent = online ? '🟢 PC conectada' : '⚪ PC apagada: los bots de Chrome no corren'; pc.className = 'ks-pill ' + (online ? 'is-ok' : 'is-off'); }
    const running = rows.filter(r => r.state === 'running' || r.state === 'waiting').length;
    const badge = $id('ksNavBotsCount');
    if (badge) { badge.textContent = running; badge.classList.toggle('hidden', !running); }
  }

  function showBots() {
    buildBotsView();
    $id('overviewView')?.classList.add('hidden');
    $id('workspaceView')?.classList.add('hidden');
    if (!$id('fabricaReelsView')?.classList.contains('hidden')) g('closeFabricaReelsView')?.({ skipHistory: true });
    $id('ksBotsView')?.classList.remove('hidden');
    markNav('bots');
    const where = $id('topWhere'); if (where) where.textContent = 'Bots';
    renderBots();
    clearInterval(botsTimer);
    botsTimer = setInterval(renderBots, 3000);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function hideBots() {
    $id('ksBotsView')?.classList.add('hidden');
    clearInterval(botsTimer);
    botsTimer = null;
  }

  // ── 5. Enganches con el panel existente ───────────────────────────────────
  function hook() {
    const origEnter = g('enterClientSpace');
    if (typeof origEnter === 'function' && !origEnter.__ks) {
      const wrapped = function (...args) {
        hideBots();
        const r = origEnter.apply(this, args);
        markNav('clientes');
        buildWsTabs();
        bindSettings();
        const asked = args[1]?.tab;
        setWsTab(asked ? (OLD_TAB_MAP[asked] || 'contenido') : 'contenido');
        return r;
      };
      wrapped.__ks = true;
      window.enterClientSpace = wrapped;
      try { enterClientSpace = wrapped; } catch {}
    }
    const origOv = g('showOverviewView');
    if (typeof origOv === 'function' && !origOv.__ks) {
      const wrapped = function (...args) {
        hideBots();
        const r = origOv.apply(this, args);
        // Volver desde un cliente lleva a la lista de Clientes; si no, se queda en la sección que estaba
        const mode = current === 'clientes' ? 'clientes' : ($id('overviewView')?.dataset.ovMode || 'inicio');
        setOvMode(mode);
        markNav(mode);
        return r;
      };
      wrapped.__ks = true;
      window.showOverviewView = wrapped;
      try { showOverviewView = wrapped; } catch {}
    }
    // Si los datos de bots cambian mientras se ve Bots, se refresca solo (además del reloj)
    const origRender = g('renderBotsTerminal');
    if (typeof origRender === 'function' && !origRender.__ks) {
      const wrapped = function (...args) {
        const r = origRender.apply(this, args);
        if (!techOpen) $id('botMonitorDialog')?.classList.add('hidden'); // ya no salta solo: está la sección Bots
        try { renderBots(); } catch {}
        return r;
      };
      wrapped.__ks = true;
      try { renderBotsTerminal = wrapped; } catch {}
    }
  }

  function init() {
    if (!$id('overviewView') || typeof g('showOverviewView') !== 'function') return setTimeout(init, 200);
    document.body.classList.add('ks-ordered');
    buildTopNav();
    tagOverview();
    buildBotsView();
    buildWsTabs();
    bindSettings();
    hook();
    const inClient = !$id('workspaceView')?.classList.contains('hidden');
    if (inClient) { markNav('clientes'); setWsTab('contenido'); }
    else setOvMode('inicio'), markNav('inicio');
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
