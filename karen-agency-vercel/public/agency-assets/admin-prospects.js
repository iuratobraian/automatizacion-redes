// Prospectos (Centro de Mando) — resumen con el diseño «Pipeline y Prospección IA» arriba de la herramienta completa.
// Lee los datos que ya carga el panel (apState.data de /api/agency/admin/agency-prospects, vía la PC) y usa los
// mismos botones y rutas de siempre: buscar ahora, aprobar, abrir carpeta, ajustes. No guarda nada nuevo en el servidor.
(function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const ic = (n, cls = '') => `<span class="material-symbols-outlined ksx-ic ${cls}" aria-hidden="true">${n}</span>`;
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const pctOf = (a, b) => b > 0 ? Math.min(100, Math.round(a / b * 100)) : 0;
  const G = {
    state: () => typeof apState !== 'undefined' ? apState : undefined,
    overview: () => typeof overviewData !== 'undefined' ? overviewData : undefined,
    online: () => typeof bridgeOnline !== 'undefined' ? bridgeOnline : false,
    api: () => typeof apiAdmin === 'function' ? apiAdmin : undefined,
    toast: () => typeof showToast === 'function' ? showToast : undefined
  };
  const g = (k) => { try { return G[k](); } catch { return undefined; } };
  const GOAL_KEY = 'ks-prospect-goal';
  const goal = () => { const v = parseInt(localStorage.getItem(GOAL_KEY) || '', 10); return v > 0 ? v : 6; };
  const S = { mount: null, below: null, filter: 'all' };
  const dayKey = (d) => new Date(d).toLocaleDateString('en-CA');
  const ago = (iso) => {
    if (!iso) return '';
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    return m < 60 ? `hace ${Math.max(1, m)} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${plural(Math.round(m / 1440), 'día', 'días')}`;
  };
  const initials = (p) => esc(String(p.fullName || p.username || '?').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).slice(0, 2).map(x => x.charAt(0)).join('').toUpperCase() || '?');
  const where = (p) => /maps|google/i.test(String(p.source || '')) ? 'Google Maps' : 'Instagram';

  const STAGE = {
    replied: ['sec', 'Respondió', 'hot'], new: ['soft', 'Nueva', 'new'], approved: ['soft', 'DM aprobado', 'draft'],
    contacted: ['neu', 'Contactado', 'contacted'], client: ['ter', 'Cliente', 'client']
  };
  function row(p) {
    const [tone, label, stage] = STAGE[p.status] || STAGE.new;
    const round = { sec: 'background:color-mix(in srgb,var(--md-secondary-ctr) 80%,transparent);border-color:color-mix(in srgb,var(--md-secondary) 30%,transparent);color:var(--md-on-secondary-ctr)', soft: 'background:var(--md-magenta-soft);border-color:color-mix(in srgb,var(--md-primary) 25%,transparent);color:var(--md-primary)', ter: 'background:var(--md-tertiary-ctr);border-color:color-mix(in srgb,var(--md-tertiary) 30%,transparent);color:var(--md-on-tertiary-ctr)', neu: '' }[tone];
    const when = p.status === 'replied' || p.status === 'contacted' ? (p.contactedAt || p.manualContactAt ? `Contactado ${ago(p.contactedAt || p.manualContactAt)}` : '') : (p.foundAt ? `Detectado ${ago(p.foundAt)}` : '');
    const why = (Array.isArray(p.reasons) && p.reasons[0]) || p.diagnosis || p.bio || '';
    const meta = [`${Number(p.followers || 0).toLocaleString('es-AR')} seguidores`, p.city, p.niche || p.category].filter(Boolean).join(' · ');
    const main = p.status === 'new'
      ? `<button type="button" data-kp="approve" data-u="${esc(p.username)}" class="ksx-act pri">Aprobar DM</button>`
      : `<button type="button" data-kp="open" data-u="${esc(p.username)}" class="ksx-act ${p.status === 'replied' ? 'pri' : 'ghost'}">${p.status === 'replied' ? 'Responder' : 'Abrir carpeta'}</button>`;
    return `<div class="ksx-row" style="cursor:default" data-lead-stage="${stage}">
      <div class="ksx-row-l"><div class="ksx-round" style="width:44px;height:44px;font:600 12px var(--font-sans);${round}">${initials(p)}</div>
        <div class="ksx-row-t"><div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap"><span class="ksx-pill ${tone}">${label} · Score ${Number(p.score || 0)}/100</span>${when ? `<span class="ksx-body-sm ${p.status === 'replied' ? 'c-ter' : ''}">${esc(when)}</span>` : ''}</div>
          <p class="ksx-title-md" style="margin:0">${esc(p.fullName || p.username)} · @${esc(p.username)}</p>
          <p class="ksx-body-sm" style="margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(why ? String(why).slice(0, 110) : meta)}</p></div></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end">${p.status === 'new' ? `<button type="button" data-kp="open" data-u="${esc(p.username)}" class="ksx-act ghost">Abrir</button>` : ''}${main}</div></div>`;
  }

  function render() {
    const st = g('state'), d = st?.data, online = Boolean(g('online'));
    const ps = d?.prospects || [];
    const by = (s) => ps.filter(p => p.status === s);
    const replied = by('replied'), news = by('new'), approved = by('approved');
    const hotScore = d?.hotScore || 70;
    const today = dayKey(Date.now());
    const foundToday = ps.filter(p => p.foundAt && dayKey(p.foundAt) === today);
    const maps = foundToday.filter(p => where(p) === 'Google Maps').length;
    // Los descartados después de escribirles también cuentan: sacarlos inflaba la tasa
    const didReply = (p) => Boolean(p.repliedAt) || ['replied', 'client'].includes(p.status);
    const contactedAll = ps.filter(p => p.contactedAt || p.manualContactAt || ['contacted', 'replied', 'client'].includes(p.status));
    const rate = pctOf(contactedAll.filter(didReply).length, contactedAll.length);
    const weekAgo = Date.now() - 7 * 86400000;
    const weekSent = contactedAll.filter(p => new Date(p.contactedAt || p.manualContactAt || 0).getTime() >= weekAgo);
    const weekReplied = weekSent.filter(didReply).length;
    const now = new Date();
    const altas = (g('overview')?.clients || []).filter(c => { const t = new Date(c.createdAt || 0); return t.getFullYear() === now.getFullYear() && t.getMonth() === now.getMonth(); }).length;
    const gl = goal();
    const ready = replied.length + news.filter(p => (p.score || 0) >= hotScore).length;
    const auto = d?.auto || {};
    const chipTxt = !online ? 'PC apagada · la prospección usa tu PC' : !d ? 'Cargando prospectos…' : d.hunting ? 'Buscando prospectos ahora…' : d.dmRunning ? 'Ronda de DMs en curso…'
      : auto.enabled === false ? 'Búsqueda automática pausada' : `Búsqueda automática diaria · ${auto.hour ?? 10} hs`;
    const counts = ps.reduce((a, p) => (a[p.status] = (a[p.status] || 0) + 1, a), {});
    const summary = d ? `${plural(counts.new || 0, 'carpeta nueva', 'carpetas nuevas')} (${d.hotNew || 0} calientes) · ${counts.approved || 0} aprobadas · ${plural(d.followUpsDue || 0, 'seguimiento pendiente', 'seguimientos pendientes')} · ${d.sentToday || 0}/${d.dailyLimit || 0} DMs hoy` : '';
    const hero = `<section class="ksx-hero">
      <div style="display:flex;flex-direction:column;gap:4px">${summary ? `<span class="ksx-sync" style="width:fit-content;background:color-mix(in srgb,var(--md-surface-lowest) 80%,transparent);box-shadow:none"><i class="apx-dot ok"></i>${esc(summary)}</span>` : ''}<h1>Prospección activa. <em>${d ? (ready ? `${plural(ready, 'oportunidad lista', 'oportunidades listas')}.` : 'Sin urgencias.') : 'Oportunidades listas.'}</em></h1>
        <p>Los bots detectan marcas con potencial en Instagram y Google Maps; vos decidís a quién contactar o cerrar.</p></div>
      <div class="ksx-tools">
        <span class="ksx-sync" style="background:color-mix(in srgb,var(--md-surface-lowest) 75%,transparent)">${ic(online ? 'radar' : 'power_off', online ? 'c-ter' : 'c-err')}${esc(chipTxt)}</span>
        <button type="button" data-kp="hunt" class="ksx-act pri" style="gap:4px"${online ? '' : ' disabled title="Encendé la PC para buscar"'}>${ic('person_search')}Lanzar búsqueda</button>
      </div></section>`;
    if (!d) return { top: `<div style="display:flex;flex-direction:column;gap:32px">${hero}<div class="ksx-card"><span class="ksx-body-sm">${online ? 'Cargando prospectos…' : 'Encendé la PC (puente local) para ver y buscar prospectos: las búsquedas usan el navegador de tu PC.'}</span></div></div>`, below: '' };

    const card = (icon, iconTone, label, title, pct, tone, bar, foot, attrs = '') => `<div class="ksx-card ksx-banner${attrs ? ' ksx-click' : ''}"${attrs}>
      <div class="ksx-between"><div style="min-width:0"><span class="ksx-label">${ic(icon, iconTone)}${label}</span><p class="ksx-title-lg">${title}</p></div><span class="ksx-display ${tone}">${pct}%</span></div>
      <div class="ksx-bar ${bar}"><div style="width:${pct}%"></div></div><div class="ksx-between c-var"><span class="ksx-body-sm">${foot}</span>${attrs ? ic('arrow_forward', 'ksx-hint-ic') : ''}</div></div>`;
    const monthName = now.toLocaleDateString('es-AR', { month: 'long' });
    const goals = `<section class="ksx-g2">
      ${card('flag', 'c-ter', `Meta de nuevos clientes (${monthName})`, `${altas} de ${plural(gl, 'alta cerrada', 'altas cerradas')} este mes`, pctOf(altas, gl), 'c-ter', '', altas >= gl ? 'Meta del mes cumplida ✨ · tocá para cambiarla' : `Faltan ${plural(gl - altas, 'cierre', 'cierres')} · tocá para cambiarla`, ' role="button" tabindex="0" data-kp="goal"')}
      ${card('mark_chat_read', 'c-sec', 'Conversaciones iniciadas esta semana', `${plural(weekReplied, 'respuesta', 'respuestas')} de ${plural(weekSent.length, 'DM enviado', 'DMs enviados')}`, pctOf(weekReplied, weekSent.length), 'c-sec', 'gold', `${d.sentToday || 0}/${d.dailyLimit || 0} DMs hoy · ${plural(d.followUpsDue || 0, 'seguimiento pendiente', 'seguimientos pendientes')}`, ' role="button" tabindex="0" data-kp="openFilter" data-k="contacted"')}
    </section>`;
    const kpi = (label, value, sub, icon, o = {}) => `<article class="ksx-card ksx-kpi${o.gold ? ' gold' : ''}${o.attrs ? ' ksx-click' : ''}"${o.attrs || ''}>
      <header class="ksx-between"><span class="ksx-label${o.gold ? ' c-sec' : ''}">${label}</span>${ic(icon, 'lg ' + (o.iconTone || ''))}</header>
      <div class="ksx-kpi-val"><span class="ksx-display ${o.tone || ''}">${value}</span><span class="ksx-body-sm ksx-kpi-sub ${o.subTone || ''}">${sub}</span>${o.attrs ? ic('chevron_right', 'ksx-kpi-go') : ''}</div></article>`;
    const kpis = `<section class="ksx-g4" aria-label="Resumen de prospección">
      ${kpi('Calientes para cerrar', replied.length, 'respondieron', 'local_fire_department', { gold: true, tone: 'c-sec', iconTone: 'c-sec', attrs: ' role="button" tabindex="0" data-kp="filterScroll" data-k="hot" aria-label="Ver prospectos calientes que respondieron"' })}
      ${kpi('Detectados hoy', foundToday.length, maps ? `IG + Maps (${maps})` : 'Instagram', 'travel_explore', { iconTone: 'c-ter', subTone: 'c-ter', attrs: ' role="button" tabindex="0" data-kp="openFilter" data-k="new" aria-label="Ver prospectos detectados nuevos"' })}
      ${kpi('Tasa de respuesta', `${rate}%`, `de ${plural(contactedAll.length, 'contactado', 'contactados')}`, 'trending_up', { iconTone: 'c-ter', subTone: 'c-ter', attrs: ' role="button" tabindex="0" data-kp="openFilter" data-k="contacted" aria-label="Ver prospectos contactados"' })}
      ${kpi('DMs para aprobar', d.hotNew || 0, `score ${hotScore}+`, 'send', { tone: 'c-pri', iconTone: 'c-pri', attrs: ' role="button" tabindex="0" data-kp="filterScroll" data-k="new" aria-label="Ver carpetas con DM para aprobar"' })}
    </section>`;

    const filters = [['all', 'Todos'], ['hot', 'Calientes'], ['new', 'Nuevas'], ['draft', 'DM aprobado']];
    const pool = [...replied.sort((a, b) => (b.score || 0) - (a.score || 0)), ...news.sort((a, b) => (b.score || 0) - (a.score || 0)), ...approved.sort((a, b) => (b.score || 0) - (a.score || 0))];
    const shown = pool.filter(p => S.filter === 'all' || (STAGE[p.status] || STAGE.new)[2] === S.filter).slice(0, 8);
    const opps = `<div class="ksx-card">
      <div class="ksx-between" style="flex-wrap:wrap"><div style="display:flex;align-items:center;gap:8px"><h2 class="ksx-h2">Oportunidades destacadas</h2>${ready ? `<span class="ksx-pill pri lg">${ready} prioritaria${ready === 1 ? '' : 's'}</span>` : ''}</div>
        <div class="ksx-tools" style="gap:4px">${filters.map(([k, l]) => `<button type="button" data-kp="filter" data-k="${k}" class="ksx-chip${S.filter === k ? ' on' : ''}" style="padding:4px 8px">${l}</button>`).join('')}</div></div>
      <div class="ksx-list">${shown.length ? shown.map(row).join('') : '<div class="ksx-row" style="cursor:default"><span class="ksx-body-sm">No hay oportunidades en esta lista. Lanzá una búsqueda o esperá la automática del día.</span></div>'}</div>
    </div>`;

    const li = (icon, tone, title, sub, pill) => `<li style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 16px;border-radius:16px;background:color-mix(in srgb,var(--md-surface-ctr) 60%,transparent);border:1px solid rgba(var(--md-on-surface-rgb),.1)">
      <div style="display:flex;align-items:center;gap:8px;min-width:0">${ic(icon, 'lg ' + tone)}<div class="ksx-row-t" style="gap:0"><span class="ksx-title-md">${title}</span><span class="ksx-body-sm">${sub}</span></div></div>${pill}</li>`;
    const pill = (tone, t) => `<span class="ksx-pill ${tone}" style="flex:0 0 auto">${t}</span>`;
    const runs = (d.runs || []).slice(0, 3);
    const active = (auto.enabled !== false ? 1 : 0) + (d.dmRunning ? 1 : 0) + (d.hunting ? 1 : 0);
    const discarded = by('discarded').length;
    const campaigns = `<aside class="ksx-card" aria-label="Campañas de bots">
      <div class="ksx-between"><h2 class="ksx-h2">Campañas de bots</h2><span class="ksx-label c-ter">${plural(active, 'activa', 'activas')}</span></div>
      <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px">
        ${li(auto.enabled === false ? 'pause_circle' : 'smart_toy', auto.enabled === false ? 'c-var' : 'c-ter', d.plan?.today?.nicheLabel ? `Hoy: ${esc(d.plan.today.nicheLabel)}` : 'Búsqueda automática diaria', `Desde las ${auto.hour ?? 10} hs · hasta ${auto.max ?? 25} perfiles`, d.hunting ? pill('ter', 'Buscando') : auto.enabled === false ? pill('neu', 'Pausada') : pill('ter', 'Activa'))}
        ${li('schedule_send', 'c-sec', 'Ronda de DMs', `Chrome local · ${d.sentToday || 0}/${d.dailyLimit || 0} hoy · ${plural(approved.length, 'aprobado', 'aprobados')} en cola`, d.dmRunning ? pill('ter', 'En curso') : approved.length ? pill('sec', 'En cola') : pill('neu', 'Sin cola'))}
        ${li('forum', 'c-pri', 'Seguimientos', `${plural(d.followUpsDue || 0, 'pendiente', 'pendientes')} de responder`, (d.followUpsDue || 0) ? pill('sec', 'Pendiente') : pill('ter', 'Al día'))}
        ${runs.map(r => li(r.origin === 'auto' ? 'location_on' : 'manage_search', 'c-ter', esc(r.niche || 'Búsqueda'), `${plural(r.found || 0, 'prospecto nuevo', 'prospectos nuevos')} · ${new Date(r.date).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })} · ${r.origin === 'auto' ? 'automática' : 'a mano'}`, pill('neu', 'Hecha'))).join('')}
      </ul>
      <div class="ksx-between" style="padding-top:8px;border-top:1px solid rgba(var(--md-on-surface-rgb),.1);flex-wrap:wrap">
        <button type="button" data-kp="tool" class="ksx-act ghost" style="gap:4px">${ic('edit_note', 'c-sec')}Ajustes, guiones y rubros</button>
        <a href="#" data-kp="discarded" class="ksx-link">Ver descartados (${discarded})${ic('arrow_forward')}</a>
      </div></aside>`;

    // Orden del diseño: encabezado arriba, herramienta de carpetas en el medio (#agencyProspectsCard), y debajo metas, KPIs, oportunidades y campañas
    return { top: hero, below: `<div style="display:flex;flex-direction:column;gap:18px">${goals}${kpis}<section class="ksx-cols">${opps}${campaigns}</section></div>` };
  }

  function paint() {
    if (!S.mount?.isConnected) return;
    const r = render();
    S.mount.innerHTML = r.top;
    const below = document.getElementById('ksProspectsBelow');
    if (below) {
      if (!below.dataset.kpBound) { below.dataset.kpBound = '1'; below.addEventListener('click', onClick); }
      S.below = below;
      below.innerHTML = r.below;
    }
    window.KSProspectWork?.sync();
  }
  function openTool(filter, username) {
    const st = g('state');
    if (st) { if (filter) st.filter = filter; st.open = username || null; }
    const cardEl = document.getElementById('agencyProspectsCard');
    window.KarenCollapse?.open(cardEl);
    try { window.renderAgencyProspects?.(); } catch {}
    setTimeout(() => cardEl?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }
  async function onClick(e) {
    const el = e.target.closest('[data-kp]');
    if (!el || !(S.mount?.contains(el) || S.below?.contains(el))) return;
    e.preventDefault();
    const a = el.dataset.kp, st = g('state'), p = (st?.data?.prospects || []).find(x => x.username === el.dataset.u);
    if (a === 'filter') { S.filter = el.dataset.k; paint(); }
    else if (a === 'filterScroll') { S.filter = el.dataset.k; paint(); setTimeout(() => S.below?.querySelector('.ksx-cols')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40); }
    else if (a === 'openFilter') openTool(el.dataset.k, null);
    else if (a === 'hunt') document.getElementById('apHuntTodayBtn')?.click();
    else if (a === 'open' && p) openTool(p.status, p.username);
    else if (a === 'tool') openTool('', null);
    else if (a === 'discarded') openTool('discarded', null);
    else if (a === 'goal') {
      const ask = window.ksInAppQuestion?.({ title: 'Meta de nuevos clientes', message: '¿Cuántas altas querés cerrar por mes?', input: true, value: String(goal()), confirmText: 'Guardar' }) ?? prompt('¿Cuántas altas querés cerrar por mes?', String(goal()));
      const n = parseInt(await Promise.resolve(ask), 10);
      if (n > 0 && n < 1000) { localStorage.setItem(GOAL_KEY, String(n)); paint(); }
    } else if (a === 'approve' && p) {
      el.disabled = true;
      try {
        await g('api')(`/api/agency/admin/agency-prospects/${encodeURIComponent(p.username)}`, { method: 'PUT', body: JSON.stringify({ status: 'approved' }) }, true);
        p.status = 'approved';
        g('toast')?.(`✅ DM aprobado para @${p.username}: sale en la próxima ronda`);
        window.loadAgencyProspects?.();
        paint();
      } catch (err) { el.disabled = false; g('toast')?.('❌ ' + (err.message || err)); }
    }
  }
  // Cada vez que el panel vuelve a dibujar la herramienta de prospectos, se actualiza este resumen
  const orig = window.renderAgencyProspects;
  if (typeof orig === 'function' && !orig.__ksx) {
    const wrapped = function () { const r = orig.apply(this, arguments); paint(); return r; };
    wrapped.__ksx = true;
    window.renderAgencyProspects = wrapped;
  }
  function mount(el) {
    if (!el) return;
    S.mount = el;
    if (!el.dataset.kpBound) {
      el.dataset.kpBound = '1';
      el.addEventListener('click', onClick);
      el.addEventListener('keydown', (e) => {
        if ((e.key !== 'Enter' && e.key !== ' ') || ['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
        const target = e.target.closest('[role="button"][data-kp]');
        if (target) { e.preventDefault(); onClick(e); }
      });
    }
    paint();
  }
  window.KSProspects = { mount, paint, openFolder: openTool };
})();
