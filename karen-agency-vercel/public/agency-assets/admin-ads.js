// Sección Publicidad: campañas pagas de cada cliente, métricas y el Asesor de publicidad
// (lee los resultados cargados y recomienda tipo de anuncio, inversión y retorno esperado).
// Datos: /api/agency/admin/ads (puente y nube, lógica en api/_shared/agency-ads.mjs).
(function () {
  'use strict';
  const G = {
    apiAdmin: () => typeof apiAdmin === 'function' ? apiAdmin : undefined,
    fetchAdminEndpoint: () => typeof fetchAdminEndpoint === 'function' ? fetchAdminEndpoint : undefined,
    getAdminToken: () => typeof getAdminToken === 'function' ? getAdminToken : undefined,
    bridgeOnline: () => typeof bridgeOnline !== 'undefined' ? bridgeOnline : false,
    bridge: () => typeof bridge === 'function' ? bridge : undefined,
    syncCloudAndBridge: () => typeof syncCloudAndBridge === 'function' ? syncCloudAndBridge : undefined,
    showToast: () => typeof showToast === 'function' ? showToast : undefined
  };
  const g = (k) => { try { return G[k]?.(); } catch { return undefined; } };
  const toast = (m) => g('showToast')?.(m);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const nf = (n, d = 0) => Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: d });
  const usd = (n, d = 2) => `US$ ${nf(n, d)}`;
  const money = (n) => { const v = Number(n || 0); return v >= 1e4 ? `US$ ${nf(v / 1e3, 1)}k` : usd(v, v >= 100 ? 0 : 2); };
  const fdate = (iso) => { if (!iso) return '—'; const d = new Date(String(iso).length === 10 ? `${iso}T12:00:00` : iso); return isNaN(d) ? '—' : d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' }); };
  const monthName = (k) => { const [y, m] = String(k).split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'short' }).replace('.', ''); };
  const ic = (n, cls = '') => `<span class="material-symbols-outlined ksx-ic ${cls}" aria-hidden="true">${n}</span>`;
  const plural = (n, a, b) => `${nf(n)} ${n === 1 ? a : b}`;
  const C = {
    btn: 'height:36px;padding:0 12px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-weight:600;font-size:13px;cursor:pointer',
    gold: 'height:36px;padding:0 12px;border-radius:10px;border:0;background:#f5b942;color:#040712;font-weight:700;font-size:13px;cursor:pointer',
    dlg: 'max-width:520px;width:94vw;padding:20px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(245,185,66,.3);border-radius:16px'
  };
  const STATUS_TONE = { activa: 'ter', pausada: 'sec', terminada: 'neu', borrador: 'neu' };
  const TIP = { bad: ['err', 'error'], warn: ['sec', 'warning'], good: ['ter', 'trending_up'], info: ['neu', 'info'] };
  const PHASE = { prueba: ['sec', 'Fase de prueba'], escala: ['ter', 'Para escalar'], ajuste: ['err', 'Hay que ajustar'] };
  const CLOUD_ORIGIN = 'https://autredes.vercel.app';
  const S = { data: null, loadedAt: 0, loading: false, error: '', month: '', clientId: '', analysis: {}, mount: null, busy: false, metaBusy: false, autoTried: false };

  async function load(force = false) {
    if (S.loading || (!force && S.data && Date.now() - S.loadedAt < 30000)) return;
    S.loading = true; S.error = ''; paint();
    try {
      const sync = g('syncCloudAndBridge');
      if (force && g('bridgeOnline') && sync && location.origin !== g('bridge')?.()) { try { await sync(); } catch {} }
      const path = `/api/agency/admin/ads${S.month ? `?month=${encodeURIComponent(S.month)}` : ''}`;
      let res = null;
      try { res = await g('apiAdmin')(path); } catch {}
      // Puente con la versión vieja (sin esta ruta): se lee de la nube
      if (!res?.success) { try { res = (await g('fetchAdminEndpoint')('', path, {}, g('getAdminToken')(false)))?.data; } catch {} }
      if (!res?.success) throw new Error(res?.error || 'No se pudo leer la publicidad (¿actualizaste el puente?)');
      S.data = res.control; S.loadedAt = Date.now();
      if (!S.month) S.month = res.control.month;
      setTimeout(autoSync, 0);
    } catch (err) { S.error = err.message || String(err); }
    S.loading = false; paint();
  }

  async function call(path, opts = {}) {
    const res = await g('apiAdmin')(path, opts);
    if (!res?.success) throw new Error(res?.error || 'No se pudo guardar');
    return res;
  }
  // Meta Ads y la IA corren en la nube (tienen el token y la clave). Si el panel se abrió desde la PC, '' sería el puente.
  // Si la nube no tiene la ruta (sin publicar) o no responde, se prueba con el puente de la PC.
  async function cloud(path, opts = {}) {
    const onBridgePage = location.origin === g('bridge')?.() || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    let data = null, err = null;
    try { data = (await g('fetchAdminEndpoint')(onBridgePage ? CLOUD_ORIGIN : '', path, opts, g('getAdminToken')(false)))?.data; } catch (e) { err = e; }
    if (data?.success) return data;
    // Al puente solo si la nube no tiene la ruta (devuelve HTML) o no se pudo conectar; otro error se muestra tal cual
    if (err && !/HTML|Failed to fetch|NetworkError|Load failed/i.test(String(err.message || err))) throw err;
    if (data && !/no encontr|not found|cannot (get|post|put)/i.test(String(data.error || ''))) throw new Error(data.error || 'La nube no respondió');
    if (g('bridgeOnline') || !onBridgePage) {
      let local = null;
      try { local = onBridgePage ? await g('apiAdmin')(path, opts) : (await g('fetchAdminEndpoint')(g('bridge')?.() || '', path, opts, g('getAdminToken')(false)))?.data; } catch {}
      if (local?.success) return local;
      if (local?.error && !/no encontr|not found|cannot/i.test(local.error)) throw new Error(local.error);
    }
    throw new Error('Esta función todavía no está publicada en la nube (falta subir la actualización) y el puente de la PC tampoco la tiene: reinicialo.');
  }
  const clientById = (id) => S.data?.clients.find(c => c.clientId === id);
  const objLabel = (k) => S.data?.objectives?.[k]?.label || k;

  // ── Piezas ──────────────────────────────────────────────────────────────
  function kpi(label, value, sub, opts = {}) {
    return `<article class="ksx-card ksx-kpi${opts.gold ? ' gold' : ''}">
      <header class="ksx-between"><span class="ksx-label${opts.gold ? ' c-sec' : ''}">${label}</span>${ic(opts.icon || 'insights', 'lg ' + (opts.iconTone || ''))}</header>
      <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap"><span class="ksx-display ${opts.tone || ''}">${value}</span><span class="ksx-body-sm ${opts.subTone || ''}">${sub}</span></div></article>`;
  }
  const roasTone = (m) => !m.revenueUSD ? '' : m.roas >= 3 ? 'c-ter' : m.roas >= 1.5 ? 'c-sec' : 'c-err';
  function kpiRow(m, extra = {}) {
    return `<section class="ksx-g4" aria-label="Resumen de publicidad">
      ${kpi('Inversión', money(m.spendUSD), extra.spendSub || `${plural(m.impressions, 'impresión', 'impresiones')}`, { gold: true, tone: 'c-sec', icon: 'payments', iconTone: 'c-sec', subTone: 'c-ter' })}
      ${kpi('Resultados', nf(m.results), m.results ? `${usd(m.cpr)} c/u · ${nf(m.resultRate, 1)}% de los clics` : 'sin resultados cargados', { icon: 'forum', iconTone: 'c-pri' })}
      ${kpi('Ventas e ingresos', money(m.revenueUSD), `${plural(m.sales, 'venta', 'ventas')}${m.sales ? ` · ${usd(m.cpa)} por venta` : ''}`, { icon: 'shopping_bag', iconTone: 'c-ter', subTone: 'c-ter' })}
      ${kpi('ROAS', m.revenueUSD ? `${nf(m.roas, 2)}x` : '—', !m.revenueUSD ? 'cargá ventas para medir el retorno' : m.profitUSD === null ? 'cargá el margen para ver la ganancia' : `ROI ${nf(m.roi, 0)}% · ganancia ${usd(m.profitUSD, 0)}`, { tone: roasTone(m), icon: 'trending_up', iconTone: 'c-ter' })}
    </section>`;
  }
  function metricStrip(m) {
    const cell = (l, v, hint) => `<div title="${esc(hint)}" style="display:flex;flex-direction:column;gap:2px;min-width:92px"><span class="ksx-label">${l}</span><span class="ksx-title-md">${v}</span></div>`;
    return `<div class="ksx-card" style="flex-direction:row;flex-wrap:wrap;gap:20px;padding:16px 24px" aria-label="Métricas de entrega">
      ${cell('Alcance', nf(m.reach), 'Personas distintas que vieron los anuncios')}
      ${cell('Frecuencia', nf(m.frequency, 2), 'Veces promedio que cada persona vio el anuncio (más de 3,5 = fatiga)')}
      ${cell('Clics', nf(m.clicks), 'Clics en el enlace o botón')}
      ${cell('CTR', `${nf(m.ctr, 2)}%`, 'Clics / impresiones: qué tanto frena el scroll')}
      ${cell('CPC', usd(m.cpc), 'Costo por clic')}
      ${cell('CPM', usd(m.cpm), 'Costo cada mil impresiones')}
      ${cell('Costo por resultado', usd(m.cpr), 'Inversión / resultados')}
      ${cell('Cierre', `${nf(m.closeRate, 1)}%`, 'Ventas / resultados')}
    </div>`;
  }
  function bars(monthly, curMonth) {
    const max = Math.max(1, ...monthly.map(m => Math.max(m.spendUSD, m.revenueUSD)));
    const h = (v) => Math.max(3, Math.round(v / max * 80));
    return `<div style="display:flex;align-items:flex-end;gap:10px;height:128px;padding-top:6px" aria-label="Inversión e ingresos por mes">
      ${monthly.map(m => `<div title="${esc(m.month)}: invertido ${usd(m.spendUSD)} · ingresos ${usd(m.revenueUSD)} · ${m.results} resultados" style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0">
        <span style="font-size:11px;color:var(--ks-text-soft)">${m.spendUSD ? '$' + nf(m.spendUSD) : ''}</span>
        <div style="display:flex;align-items:flex-end;gap:3px;width:100%;max-width:52px;justify-content:center">
          <div style="flex:1;height:${h(m.spendUSD)}px;border-radius:6px 6px 2px 2px;background:${m.month === curMonth ? 'linear-gradient(180deg,#f5b942,#e11d89)' : 'rgba(245,185,66,.35)'}"></div>
          <div style="flex:1;height:${h(m.revenueUSD)}px;border-radius:6px 6px 2px 2px;background:${m.month === curMonth ? 'var(--md-emerald,#10b981)' : 'rgba(16,185,129,.35)'}"></div></div>
        <span style="font-size:11.5px;color:var(--ks-text-muted)">${esc(monthName(m.month))}</span></div>`).join('')}</div>
      <div class="ksx-body-sm" style="display:flex;gap:16px"><span>▮ <span style="color:var(--ks-gold-text)">Inversión</span></span><span>▮ <span style="color:var(--md-emerald,#10b981)">Ingresos atribuidos</span></span></div>`;
  }
  const tipRow = (t, extra = '') => { const [tone, icon] = TIP[t.level] || TIP.info; return `<li style="display:flex;gap:8px;align-items:flex-start"><span class="ksx-pill ${tone}" style="flex:0 0 auto">${ic(icon)}</span><span class="ksx-body-sm" style="color:var(--md-on-surface)">${extra}${esc(t.text)}</span></li>`; };

  // ── Vista general (todos los clientes) ─────────────────────────────────
  function hero(title, sub, tools = '') {
    return `<section class="ksx-hero"><div><h1>${title}</h1><p>${sub}</p></div>
      <div class="ksx-tools">
        <label class="ksx-sync" style="cursor:pointer" title="Elegir mes">${ic('calendar_month')}<input type="month" data-ad-input="month" value="${esc(S.month === 'all' ? '' : S.month)}" aria-label="Mes" style="border:0;background:transparent;color:inherit;font:inherit;padding:0;height:auto;width:120px"></label>
        <button type="button" data-ad="allMonths" class="ksx-act ghost">${S.month === 'all' ? 'Solo este mes' : 'Todo el historial'}</button>
        <button type="button" data-ad="reload" class="ksx-act ghost">${ic(S.loading ? 'hourglass_top' : 'refresh')}&nbsp;${S.loading ? 'Cargando…' : 'Actualizar'}</button>
        ${tools}</div></section>`;
  }
  function renderOverview() {
    const d = S.data, t = d.totals;
    const alerts = d.alerts || [];
    const rows = d.clients.map(c => {
      const m = c.metrics, a = c.advice;
      const [ptone, plabel] = PHASE[a.phase] || PHASE.prueba;
      return `<div class="ksx-row" role="button" tabindex="0" data-ad="open" data-cid="${esc(c.clientId)}">
        <div class="ksx-row-l"><div class="ksx-round" style="width:44px;height:44px;background:var(--md-magenta-soft);color:var(--md-primary)">${ic('campaign', 'lg')}</div>
          <div class="ksx-row-t"><div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap"><span class="ksx-pill ${c.activeCampaigns ? 'ter' : 'neu'}">${plural(c.activeCampaigns, 'activa', 'activas')}</span><span class="ksx-pill ${ptone}">${plabel}</span><span class="ksx-label">${esc(c.industry)}</span></div>
            <p class="ksx-title-md" style="margin:0">${esc(c.businessName)}${c.igHandle ? ` · @${esc(String(c.igHandle).replace(/^@/, ''))}` : ''}</p>
            <p class="ksx-body-sm" style="margin:0">${m.spendUSD ? `${usd(m.spendUSD)} invertidos · ${nf(m.results)} resultados · ${m.revenueUSD ? `ROAS ${nf(m.roas, 2)}x` : 'sin ventas cargadas'}` : `Asesor: ${esc(a.objectiveLabel)} con ~${usd(a.dailyBudgetUSD)}/día`}</p></div></div>
        <span class="ksx-act ghost">Abrir${ic('arrow_forward')}</span></div>`;
    }).join('');
    return `<div style="display:flex;flex-direction:column;gap:32px">
      ${hero(`Publicidad de clientes. <em>${t.activeCampaigns ? `${plural(t.activeCampaigns, 'campaña activa', 'campañas activas')}${alerts.length ? ` · ${plural(alerts.length, 'alerta', 'alertas')}` : ''}.` : 'Sin campañas activas.'}</em>`,
        'Inversión, resultados y retorno de los anuncios pagos de cada marca, con el Asesor que lee los números y recomienda.',
        `${d.clients.some(c => c.meta) ? `<button type="button" data-ad="metaSyncAll" class="ksx-act ghost"${S.busy ? ' disabled' : ''}>${ic('sync', 'c-var')}&nbsp;Sincronizar Meta Ads</button>` : ''}<button type="button" data-ad="import" class="ksx-act ghost">${ic('upload_file', 'c-var')}&nbsp;Importar CSV de Ads Manager</button>`)}
      ${S.error ? `<div class="ksx-card"><span class="c-err">❌ ${esc(S.error)}</span></div>` : ''}
      ${kpiRow(t, { spendSub: `${plural(t.clientsWithAds, 'marca', 'marcas')} con anuncios` })}
      ${metricStrip(t)}
      <section class="ksx-cols">
        <div class="ksx-card"><div class="ksx-between"><h2 class="ksx-h2">Clientes</h2><span class="ksx-pill sec">${d.clients.length}</span></div>
          <div class="ksx-list">${rows || '<div class="ksx-row" style="cursor:default"><span class="ksx-body-sm">No hay clientes activos.</span></div>'}</div></div>
        <aside class="ksx-card" aria-label="Asesor de publicidad">
          <div class="ksx-between"><h2 class="ksx-h2">${ic('smart_toy', 'c-sec')} Asesor de publicidad</h2><span class="ksx-label c-ter">Lee todo solo</span></div>
          ${alerts.length ? `<ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px">${alerts.slice(0, 8).map(a => tipRow(a, `<a href="#" data-ad="open" data-cid="${esc(a.clientId)}" class="ksx-link" style="display:inline">${esc(a.businessName)} · ${esc(a.campaignName)}</a>: `)).join('')}</ul>`
            : '<p class="ksx-body-sm" style="margin:0">Sin alertas: ninguna campaña cargada muestra problemas. Abrí un cliente para ver qué publicidad le conviene, cuánto invertir y qué retorno esperar.</p>'}
          <div style="padding-top:8px;border-top:1px solid rgba(var(--md-on-surface-rgb),.1)"><span class="ksx-label">Inversión vs ingresos · 6 meses</span>${bars(d.monthly, d.month)}</div>
        </aside>
      </section></div>`;
  }

  // ── Vista de un cliente ────────────────────────────────────────────────
  function campaignCard(cp, tips) {
    const m = cp.metrics, tot = cp.totalMetrics;
    const last = (cp.results || []).slice(0, 6);
    return `<div class="ksx-card" style="gap:10px">
      <div class="ksx-between" style="flex-wrap:wrap;gap:8px"><div class="ksx-row-t">
        <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center"><span class="ksx-pill ${STATUS_TONE[cp.status] || 'neu'}">${esc(S.data.statuses?.[cp.status] || cp.status)}</span><span class="ksx-label">${esc(objLabel(cp.objective))} · ${esc(S.data.platforms?.[cp.platform] || cp.platform)}</span>${cp.metaCampaignId ? `<span class="ksx-pill soft" title="Se actualiza sola desde Meta Ads">${ic('sync')} Meta</span>` : ''}</div>
        <p class="ksx-title-lg" style="margin:0">${esc(cp.name)}</p>
        <p class="ksx-body-sm" style="margin:0">${cp.dailyBudgetUSD ? `${usd(cp.dailyBudgetUSD)}/día` : 'Sin presupuesto diario'}${cp.startDate ? ` · desde ${fdate(cp.startDate)}` : ''}${cp.endDate ? ` hasta ${fdate(cp.endDate)}` : ''}${cp.audience ? ` · Público: ${esc(cp.audience)}` : ''}</p></div>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <button type="button" data-ad="result" data-id="${esc(cp.id)}" class="ksx-act pri">${ic('add_chart')}&nbsp;Cargar resultados</button>
          <button type="button" data-ad="editCamp" data-id="${esc(cp.id)}" class="ksx-act ghost">Editar</button>
          <button type="button" data-ad="delCamp" data-id="${esc(cp.id)}" class="ksx-act ghost" aria-label="Borrar campaña">${ic('delete')}</button></div></div>
      <div class="ksx-body-sm" style="display:flex;flex-wrap:wrap;gap:6px 16px;color:var(--md-on-surface)">
        <span>Período: <b>${usd(m.spendUSD)}</b></span><span>Resultados <b>${nf(m.results)}</b> (${usd(m.cpr)} c/u)</span><span>CTR <b>${nf(m.ctr, 2)}%</b></span><span>CPM <b>${usd(m.cpm)}</b></span><span>Frecuencia <b>${nf(m.frequency, 2)}</b></span><span>Ventas <b>${nf(m.sales)}</b></span><span>ROAS <b class="${roasTone(m)}">${m.revenueUSD ? nf(m.roas, 2) + 'x' : '—'}</b></span>
        <span class="c-var">Total histórico: ${usd(tot.spendUSD)} · ${nf(tot.results)} resultados · ${tot.revenueUSD ? `ROAS ${nf(tot.roas, 2)}x` : 'sin ventas'}</span></div>
      ${tips.length ? `<ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">${tips.map(t => tipRow(t)).join('')}</ul>` : ''}
      ${last.length ? `<details><summary class="ksx-body-sm" style="cursor:pointer">Períodos cargados (${(cp.results || []).length})</summary><div class="ksx-list" style="margin-top:6px">${last.map(r => `<div class="ksx-row" style="cursor:default;padding:8px 12px;font-size:12.5px;flex-wrap:wrap">
        <span style="min-width:120px">${fdate(r.from)} → ${fdate(r.to)}</span><span>${usd(r.spendUSD)}</span><span>${nf(r.impressions)} imp.</span><span>${nf(r.clicks)} clics</span><span>${nf(r.results)} result.</span><span>${nf(r.sales)} ventas</span><span>${usd(r.revenueUSD)}</span>
        <button type="button" data-ad="delResult" data-id="${esc(cp.id)}" data-rid="${esc(r.id)}" class="ksx-act ghost" aria-label="Borrar período">${ic('close')}</button></div>`).join('')}</div></details>` : ''}
    </div>`;
  }
  function advisorCard(c) {
    const a = c.advice, s = c.settings || {};
    const [ptone, plabel] = PHASE[a.phase] || PHASE.prueba;
    const p = a.projection;
    const analysis = S.analysis[c.clientId] || c.aiAnalysis;
    const scen = p ? `<div class="ksx-table-wrap" style="box-shadow:none"><table class="ksx-table ks-ad-scen" style="min-width:0"><thead><tr><th></th><th>Result.</th><th>Ventas</th><th>Ingresos</th><th>ROAS</th><th>Ganancia</th></tr></thead><tbody>
      ${[['pesimista', 'Pesimista'], ['esperado', 'Esperado'], ['optimista', 'Optimista']].map(([k, l]) => `<tr${k === 'esperado' ? ' style="font-weight:700"' : ''}><td>${l}</td><td>${nf(p[k].results)}</td><td>${nf(p[k].sales, 1)}</td><td>${usd(p[k].revenueUSD, 0)}</td><td class="${p[k].roas >= 3 ? 'c-ter' : p[k].roas >= 1.5 ? 'c-sec' : 'c-err'}">${nf(p[k].roas, 2)}x</td><td class="${p[k].profitUSD === null ? '' : p[k].profitUSD >= 0 ? 'c-ter' : 'c-err'}">${p[k].profitUSD === null ? '—' : usd(p[k].profitUSD, 0)}</td></tr>`).join('')}
      </tbody></table><style>.ks-ad-scen th,.ks-ad-scen td{padding:8px 6px!important;font-size:12px!important;white-space:nowrap}</style></div>` : `<p class="ksx-body-sm" style="margin:0">Alcance estimado: ~${nf(a.reachEstimate)} personas en el mes. ${a.missing.length ? `Para proyectar ventas y retorno falta: ${esc(a.missing.join(' y '))}.` : ''}</p>`;
    return `<aside class="ksx-card" aria-label="Asesor de publicidad">
      <div class="ksx-between" style="flex-wrap:wrap"><h2 class="ksx-h2">${ic('smart_toy', 'c-sec')} Asesor de publicidad</h2><span class="ksx-pill ${ptone}">${plabel}</span></div>
      <div><span class="ksx-label">Qué publicidad hacer</span><p class="ksx-title-lg" style="margin:2px 0">${esc(a.objectiveLabel)}</p><p class="ksx-body-sm" style="margin:0">${esc(a.format)}</p></div>
      <section class="ksx-g2">
        <div><span class="ksx-label">Invertir</span><p class="ksx-display c-sec" style="margin:0;font-size:28px">${usd(a.dailyBudgetUSD)}<span class="ksx-body-sm">/día</span></p><span class="ksx-body-sm">${usd(a.monthlyBudgetUSD, 0)} al mes${s.monthlyBudgetUSD ? ` · tope ${usd(s.monthlyBudgetUSD, 0)}` : ''}</span></div>
        <div><span class="ksx-label">Costo por ${esc(a.resultLabel)}</span><p class="ksx-display" style="margin:0;font-size:28px">${usd(a.expectedCpr)}</p><span class="ksx-body-sm">${a.breakEvenCpr ? `máx. rentable ${usd(a.breakEvenCpr)}` : `referencia del rubro ${usd(a.referenceCpr)}`}</span></div>
      </section>
      ${scen}
      ${a.marginAssumed ? `<p class="ksx-body-sm" style="margin:0">${ic('info', 'c-sec')} Ganancia calculada con un margen supuesto de <b>${nf(a.marginPct)}%</b>. <a href="#" data-ad="settings" class="ksx-link" style="display:inline">Cargá el real</a>.</p>` : ''}
      <p class="ksx-body-sm" style="margin:0">${esc(a.why)} Confianza <b>${esc(a.confidence)}</b>: ${a.learnedFromResults ? `aprendió de ${plural(a.learnedFromResults, 'resultado real', 'resultados reales')} del cliente` : 'todavía usa referencias del rubro'} (${esc(a.industry)}).</p>
      <ol style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px">${a.steps.map(x => `<li class="ksx-body-sm" style="color:var(--md-on-surface)">${esc(x)}</li>`).join('')}</ol>
      ${a.options?.length > 1 ? `<details><summary class="ksx-body-sm" style="cursor:pointer">Comparar objetivos (por cada US$ 100)</summary><div class="ksx-list" style="margin-top:6px">${a.options.map(o => `<div class="ksx-row" style="cursor:default;padding:8px 12px;font-size:12.5px;flex-wrap:wrap"><b style="flex:1 1 160px">${esc(o.label)}</b><span>${usd(o.cpr)} c/u</span><span>cierre ${nf(o.close, 1)}%</span>${o.profitPer100 === null ? `<span>ROAS ${nf(o.roasPer100, 2)}x</span>` : `<span class="${o.profitPer100 >= 0 ? 'c-ter' : 'c-err'}">${o.profitPer100 >= 0 ? '+' : ''}${usd(o.profitPer100, 0)}</span>`}</div>`).join('')}</div></details>` : ''}
      <div style="display:flex;gap:6px;flex-wrap:wrap;padding-top:8px;border-top:1px solid rgba(var(--md-on-surface-rgb),.1)">
        <button type="button" data-ad="settings" class="ksx-act ghost">${ic('tune')}&nbsp;Datos del negocio</button>
        <button type="button" data-ad="analysis" class="ksx-act pri"${S.busy ? ' disabled' : ''}>${ic(S.busy ? 'hourglass_top' : 'auto_awesome')}&nbsp;${S.busy ? 'Analizando…' : 'Análisis completo con IA'}</button></div>
      ${analysis?.text ? `<div class="ksx-card" style="padding:14px;gap:6px;background:color-mix(in srgb,var(--md-surface-ctr) 60%,transparent)"><span class="ksx-label">${ic('auto_awesome', 'c-sec')} Análisis IA · ${fdate(analysis.at)}</span><div class="ksx-body-sm" style="white-space:pre-wrap;color:var(--md-on-surface)">${esc(analysis.text)}</div></div>` : ''}
    </aside>`;
  }
  function metaCard(c) {
    const m = c.meta;
    if (!m) return `<div class="ksx-card" style="gap:8px"><div class="ksx-between" style="flex-wrap:wrap;gap:8px"><div class="ksx-row-t"><span class="ksx-label">${ic('link')} Meta Ads</span>
      <p class="ksx-body-sm" style="margin:0">Se conecta sola si la cuenta publicitaria del cliente usa su mismo Instagram. Si no, elegila acá y las campañas, la inversión y los resultados se cargan solos.</p></div>
      <button type="button" data-ad="metaLink" class="ksx-act pri"${S.metaBusy ? ' disabled' : ''}>${ic(S.metaBusy ? 'hourglass_top' : 'add_link')}&nbsp;${S.metaBusy ? 'Buscando cuentas…' : 'Conectar Meta Ads'}</button></div></div>`;
    return `<div class="ksx-card" style="gap:8px"><div class="ksx-between" style="flex-wrap:wrap;gap:8px"><div class="ksx-row-t">
      <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap">${(() => { const noRate = m.currency && m.currency !== 'USD' && !(Number(m.usdRate) > 0); return `<span class="ksx-pill ${noRate ? 'sec' : m.lastError ? 'err' : 'ter'}">${noRate ? 'Falta la cotización' : m.lastError ? 'Error al sincronizar' : 'Conectada'}</span>`; })()}<span class="ksx-label">Meta Ads · ${esc(m.currency || '')}${m.currency && m.currency !== 'USD' ? (Number(m.usdRate) > 0 ? ` · US$ 1 = ${nf(m.usdRate, 2)} ${esc(m.currency)}` : ' · <span class="c-err">falta la cotización</span>') : ''}</span></div>
      <p class="ksx-title-md" style="margin:0">${esc(m.accountName || m.accountId)}${m.linkedBy === 'instagram' ? ' <span class="ksx-label">· se conectó sola por Instagram</span>' : m.linkedBy === 'nombre' ? ' <span class="ksx-label">· se conectó sola por nombre</span>' : ''}</p>
      <p class="ksx-body-sm" style="margin:0">${m.lastError ? `<span class="c-err">${esc(m.lastError)}</span>` : m.lastSyncAt && !isNaN(new Date(m.lastSyncAt)) ? `Última sincronización ${fdate(m.lastSyncAt)} ${new Date(m.lastSyncAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}` : 'Todavía no se sincronizó'}</p></div>
      <div style="display:flex;gap:4px;flex-wrap:wrap"><button type="button" data-ad="metaSync" class="ksx-act pri"${S.busy ? ' disabled' : ''}>${ic(S.busy ? 'hourglass_top' : 'sync')}&nbsp;${S.busy ? 'Sincronizando…' : 'Sincronizar'}</button>
        <button type="button" data-ad="metaLink" class="ksx-act ghost"${S.metaBusy ? ' disabled' : ''}>${S.metaBusy ? 'Buscando…' : m.currency && m.currency !== 'USD' && !(Number(m.usdRate) > 0) ? 'Cargar cotización' : 'Cambiar'}</button></div></div></div>`;
  }
  function renderClient(c) {
    const tipsBy = Object.fromEntries((c.advice.campaigns || []).map(x => [x.id, x.tips]));
    const s = c.settings || {};
    return `<div style="display:flex;flex-direction:column;gap:32px">
      <div><a href="#" data-ad="back" class="ksx-link">${ic('arrow_back')}Todos los clientes</a></div>
      ${hero(`${esc(c.businessName)}. <em>${c.activeCampaigns ? plural(c.activeCampaigns, 'campaña activa', 'campañas activas') : 'Sin campañas activas'}.</em>`,
        `${esc(c.industry)}${s.avgTicketUSD ? ` · ticket ${usd(s.avgTicketUSD)}` : ''}${s.marginPct ? ` · margen ${nf(s.marginPct)}%` : ` · margen supuesto ${nf(c.advice.marginPct)}%`}${s.closeRatePct ? ` · cierre ${nf(s.closeRatePct)}%` : ''}`,
        `<button type="button" data-ad="import" class="ksx-act ghost">${ic('upload_file', 'c-var')}&nbsp;Importar CSV</button><button type="button" data-ad="newCamp" class="ksx-act pri">${ic('add')}&nbsp;Nueva campaña</button>`)}
      ${S.error ? `<div class="ksx-card"><span class="c-err">❌ ${esc(S.error)}</span></div>` : ''}
      ${kpiRow(c.metrics)}
      ${metricStrip(c.metrics)}
      <section class="ksx-cols">
        <div style="display:flex;flex-direction:column;gap:16px">
          ${metaCard(c)}
          <div data-ads-live></div>
          ${c.campaigns.length ? c.campaigns.map(cp => campaignCard(cp, tipsBy[cp.id] || [])).join('') : `<div class="ksx-card"><h2 class="ksx-h2">Campañas</h2><p class="ksx-body-sm" style="margin:0">Todavía no hay campañas. Creá una a mano o importá el CSV de Ads Manager; el asesor ya te dice abajo con qué arrancar.</p><div><button type="button" data-ad="newCamp" class="ksx-act pri">${ic('add')}&nbsp;Nueva campaña</button></div></div>`}
        </div>
        ${advisorCard(c)}
      </section></div>`;
  }

  function render() {
    if (!S.data) return `<div style="display:flex;flex-direction:column;gap:32px">${hero('Publicidad de clientes. <em>Cargando…</em>', 'Inversión, resultados y retorno de los anuncios pagos de cada marca.')}<div class="ksx-card"><span class="${S.error ? 'c-err' : 'ksx-body-sm'}">${S.error ? '❌ ' + esc(S.error) : 'Leyendo campañas…'}</span></div></div>`;
    const c = S.clientId && clientById(S.clientId);
    return c ? renderClient(c) : renderOverview();
  }
  function paint() {
    if (!S.mount?.isConnected) return;
    S.mount.innerHTML = render();
    const live = S.mount.querySelector('[data-ads-live]');
    if (live && S.clientId) window.KSAdsLive?.attach(live, S.clientId);
  }

  // ── Diálogos ───────────────────────────────────────────────────────────
  function dialog(title, fields, onSubmit, submitText = 'Guardar') {
    const d = document.createElement('dialog');
    d.className = 'premium-dialog';
    d.style.cssText = C.dlg;
    d.innerHTML = `<form method="dialog" style="display:flex;flex-direction:column;gap:10px;max-height:80vh;overflow:auto">
      <h3 style="margin:0;font-family:'Playfair Display',serif;color:var(--ks-gold-text)">${title}</h3>${fields}
      <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" data-cancel style="${C.btn}">Cancelar</button><button type="submit" style="${C.gold}">${submitText}</button></div></form>`;
    document.body.appendChild(d);
    d.querySelector('[data-cancel]').onclick = () => d.close('cancel');
    d.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('[type="submit"]');
      if (btn.disabled) return;
      btn.disabled = true; btn.textContent = 'Guardando…';
      try { await onSubmit(Object.fromEntries(new FormData(e.target).entries()), d); d.close(); }
      catch (err) { btn.disabled = false; btn.textContent = submitText; toast('❌ ' + (err.message || err)); }
    };
    d.addEventListener('close', () => d.remove(), { once: true });
    d.showModal();
    return d;
  }
  const inp = (label, name, attrs = '', val = '') => `<label style="font-size:13px">${label}<input name="${name}" value="${esc(val)}" ${attrs} style="width:100%"></label>`;
  const sel = (label, name, opts, val) => `<label style="font-size:13px">${label}<select name="${name}" style="width:100%">${Object.entries(opts).map(([k, l]) => `<option value="${esc(k)}" ${k === val ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const two = (a, b) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${a}${b}</div>`;
  const objOpts = () => Object.fromEntries(Object.entries(S.data.objectives).map(([k, o]) => [k, o.label]));
  const base = (cid) => `/api/agency/admin/ads/${encodeURIComponent(cid)}`;
  // Aplica la respuesta del servidor al cliente en pantalla sin esperar otra lectura completa
  const applyRes = (cid, res) => { S.loadedAt = 0; if (res?.analysis) S.analysis[cid] = res.analysis; };

  function campaignDialog(cid, cp = null) {
    const today = new Date().toLocaleDateString('en-CA');
    const advice = clientById(cid)?.advice;
    dialog(cp ? `✏️ Editar campaña` : `📣 Nueva campaña · ${esc(clientById(cid)?.businessName)}`,
      inp('Nombre', 'name', 'required maxlength="120" placeholder="Ej: Promo 2x1 diciembre"', cp?.name || '')
      + two(sel('Plataforma', 'platform', S.data.platforms, cp?.platform || 'meta'), sel('Objetivo', 'objective', objOpts(), cp?.objective || advice?.objective || 'mensajes'))
      + two(sel('Estado', 'status', S.data.statuses, cp?.status || 'activa'), inp('Presupuesto diario (US$)', 'dailyBudgetUSD', 'type="number" min="0" step="0.01"', cp?.dailyBudgetUSD ?? advice?.dailyBudgetUSD ?? ''))
      + two(inp('Desde', 'startDate', 'type="date"', cp?.startDate || today), inp('Hasta (opcional)', 'endDate', 'type="date"', cp?.endDate || ''))
      + inp('Público', 'audience', 'maxlength="240" placeholder="Ej: 25–55, 5 km del local, intereses comida"', cp?.audience || '')
      + inp('Creativo / anuncio', 'creative', 'maxlength="240" placeholder="Ej: reel del 2x1 con la cara del dueño"', cp?.creative || '')
      + inp('Notas', 'notes', 'maxlength="400"', cp?.notes || ''),
      async (body) => { const res = await call(`${base(cid)}/campaigns`, { method: 'POST', body: JSON.stringify(cp ? { ...body, id: cp.id } : body) }); applyRes(cid, res); toast(cp ? '✅ Campaña actualizada' : '✅ Campaña creada'); await load(true); });
  }
  function resultDialog(cid, cpId) {
    const cp = clientById(cid)?.campaigns.find(x => x.id === cpId);
    if (!cp) return;
    const today = new Date().toLocaleDateString('en-CA');
    const from = new Date(Date.now() - 6 * 864e5).toLocaleDateString('en-CA');
    const n = (l, k, ph = '0') => inp(l, k, `type="number" min="0" step="${k.endsWith('USD') ? '0.01' : '1'}" placeholder="${ph}"`);
    dialog(`📊 Cargar resultados · ${esc(cp.name)}`,
      (cp.metaCampaignId ? `<p style="margin:0;color:var(--ks-text-muted);font-size:13px">Esta campaña se sincroniza sola desde Meta Ads: cargá solo las <b>ventas cerradas e ingresos</b> que salieron de ella (Meta no ve lo que se vende por chat). Se suman al mes en la próxima sincronización.</p>`
        : `<p style="margin:0;color:var(--ks-text-muted);font-size:13px">Copiá los números que muestra Ads Manager para estas fechas. Las ventas e ingresos son las que el negocio cerró gracias al anuncio.</p>`)
      + two(inp('Desde', 'from', `type="date" max="${today}"`, from), inp('Hasta', 'to', `type="date" max="${today}"`, today))
      + two(n('Importe gastado (US$)', 'spendUSD'), n('Impresiones', 'impressions'))
      + two(n('Alcance', 'reach'), n('Clics en el enlace', 'clicks'))
      + two(n(`Resultados (${esc(S.data.objectives[cp.objective]?.resultPl || 'resultados')})`, 'results'), n('Ventas cerradas', 'sales'))
      + n('Ingresos por esas ventas (US$)', 'revenueUSD'),
      async (body) => { const res = await call(`${base(cid)}/campaigns/${encodeURIComponent(cpId)}/results`, { method: 'POST', body: JSON.stringify(body) }); applyRes(cid, res); toast('✅ Resultados cargados: el asesor ya los tiene en cuenta'); await load(true); });
  }
  function settingsDialog(cid) {
    const s = clientById(cid)?.settings || {};
    dialog(`🧮 Datos del negocio · ${esc(clientById(cid)?.businessName)}`,
      `<p style="margin:0;color:var(--ks-text-muted);font-size:13px">Con esto el asesor calcula cuánto se puede pagar por cada resultado sin perder plata y qué retorno esperar.</p>`
      + two(inp('Ticket promedio (US$)', 'avgTicketUSD', 'type="number" min="0" step="0.01"', s.avgTicketUSD ?? ''), inp('Margen de ganancia (%)', 'marginPct', `type="number" min="0" max="100" step="1" placeholder="Vacío = ${nf(clientById(cid)?.advice?.marginPct || 30)}% supuesto"`, s.marginPct ?? ''))
      + two(inp('Cierre de ventas por chat/contacto (%)', 'closeRatePct', 'type="number" min="0" max="100" step="0.1" placeholder="Si no sabés, dejalo vacío"', s.closeRatePct ?? ''), inp('Tope de inversión mensual (US$)', 'monthlyBudgetUSD', 'type="number" min="0" step="1"', s.monthlyBudgetUSD ?? ''))
      + sel('Objetivo preferido', 'goal', { '': 'Que elija el asesor', ...objOpts() }, s.goal || '')
      + `<label style="font-size:13px;display:flex;gap:8px;align-items:center"><input type="checkbox" name="hasStore" value="true" ${s.hasStore ? 'checked' : ''}> Tiene tienda online con píxel de Meta</label>`
      + inp('Notas para el asesor', 'notes', 'maxlength="400" placeholder="Temporada fuerte, productos estrella…"', s.notes || ''),
      async (body) => { body.hasStore = body.hasStore === 'true'; const res = await call(`${base(cid)}/settings`, { method: 'PUT', body: JSON.stringify(body) }); applyRes(cid, res); toast('✅ Datos guardados'); await load(true); });
  }
  function importDialog(cid) {
    const clients = Object.fromEntries(S.data.clients.map(c => [c.clientId, c.businessName]));
    const d = dialog('⬆️ Importar CSV de Ads Manager',
      `<p style="margin:0;color:var(--ks-text-muted);font-size:13px">En Ads Manager: Campañas → elegí las fechas → <b>Exportar tabla</b> (CSV). Se crea una campaña por nombre (o se suma a la que ya existe) con inversión, impresiones, alcance, clics y resultados.</p>`
      + sel('Cliente', 'clientId', clients, cid || Object.keys(clients)[0])
      + sel('Objetivo de las campañas nuevas', 'objective', objOpts(), 'mensajes')
      + `<label style="font-size:13px">Archivo CSV<input type="file" accept=".csv,text/csv" data-csv-file style="width:100%"></label>
         <label style="font-size:13px">…o pegá el contenido<textarea name="csv" rows="5" style="width:100%;font-family:monospace;font-size:12px" placeholder="Nombre de la campaña,Importe gastado (USD),Impresiones,…"></textarea></label>`,
      async (body) => {
        const res = await call(`${base(body.clientId)}/import`, { method: 'POST', body: JSON.stringify({ csv: body.csv, objective: body.objective }) });
        applyRes(body.clientId, res);
        const r = res.imported || {};
        toast(`✅ ${plural(r.rows || 0, 'fila leída', 'filas leídas')} · ${plural(r.created || 0, 'campaña nueva', 'campañas nuevas')} · ${plural(r.added || 0, 'período cargado', 'períodos cargados')}${r.replaced ? ` · ${plural(r.replaced, 'actualizado', 'actualizados')}` : ''}`);
        S.clientId = body.clientId; await load(true);
      }, 'Importar');
    d.querySelector('[data-csv-file]').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      if (f.size > 400_000) { toast('❌ El archivo es demasiado grande'); return; }
      d.querySelector('[name="csv"]').value = await f.text();
    };
  }

  async function analysis(cid) {
    if (S.busy) return;
    S.busy = true; paint();
    try {
      const data = await cloud(`${base(cid)}/analysis`, { method: 'POST', body: '{}' });
      S.analysis[cid] = data.analysis;
      toast('✅ Análisis listo');
    } catch (err) { toast('❌ ' + (err.message || err)); }
    S.busy = false; paint();
  }
  async function metaDialog(cid) {
    const c = clientById(cid);
    if (S.metaBusy) return;
    S.metaBusy = true; paint();
    let info;
    try { info = await cloud('/api/agency/admin/ads/meta/accounts'); }
    catch (err) { S.metaBusy = false; paint(); dialog('🔗 Conectar Meta Ads', `<p style="margin:0;font-size:13px;line-height:1.5" class="c-err">${esc(err.message || err)}</p>`, async () => {}, 'Entendido'); return; }
    S.metaBusy = false; paint();
    if (!info.configured) {
      dialog('🔗 Conectar Meta Ads', `<div style="font-size:13px;line-height:1.5;display:flex;flex-direction:column;gap:6px">
        <p style="margin:0">Falta el token de la agencia en el servidor. Una sola vez:</p>
        <ol style="margin:0;padding-left:18px">
          <li>En <b>business.facebook.com</b> → Configuración del negocio → Usuarios del sistema: creá uno (Administrador).</li>
          <li>Asignale las cuentas publicitarias de los clientes (cada cliente te comparte su cuenta como socio).</li>
          <li>«Generar token» con la app de la agencia y el permiso <b>ads_read</b>.</li>
          <li>En Vercel → proyecto karen-agency-vercel → Environment Variables: <code>META_ADS_ACCESS_TOKEN</code> = ese token, y redeploy.</li>
        </ol></div>`, async () => {}, 'Entendido');
      return;
    }
    const cur = c?.meta || {};
    const accounts = Object.fromEntries(info.accounts.map(a => [a.id, `${a.name} · ${a.currency}${a.business ? ` · ${a.business}` : ''}${a.active ? '' : ' (inactiva)'}`]));
    if (cur.accountId && !accounts[cur.accountId]) accounts[cur.accountId] = `${cur.accountName || cur.accountId} (sin acceso del token)`;
    const opts = { '': cur.accountId ? '— Desconectar —' : '— Elegí una cuenta —', ...accounts };
    dialog(`🔗 Meta Ads · ${esc(c?.businessName)}`,
      (info.accounts.length ? sel('Cuenta publicitaria', 'accountId', opts, cur.accountId || '') : `<p style="margin:0;color:var(--ks-text-muted);font-size:13px">El token no ve ninguna cuenta todavía: pedile al cliente que comparta su cuenta publicitaria con el Business de la agencia, o pegá el ID.</p>` + inp('ID de la cuenta (act_…)', 'accountId', 'pattern="(act_)?[0-9]{5,20}" placeholder="act_1234567890"', cur.accountId || ''))
      + inp('Cotización: cuánto vale US$ 1 en la moneda de la cuenta', 'usdRate', 'type="number" min="0" step="0.01" placeholder="Solo si la cuenta no está en USD (ej: 1200 para ARS)"', cur.currency && cur.currency !== 'USD' ? cur.usdRate || '' : '')
      + `<p style="margin:0;color:var(--ks-text-muted);font-size:12px">Al sincronizar se traen las campañas y los resultados de este mes y el anterior (mensajes, contactos, compras e ingresos que registra Meta).</p>`,
      async (body) => {
        const res = await cloud(`${base(cid)}/meta`, { method: 'PUT', body: JSON.stringify(body) });
        if (res.meta?.accountId) { toast('✅ Cuenta ligada: sincronizando…'); await metaSync(cid); }
        else { toast('Meta Ads desconectado'); await load(true); }
      }, 'Guardar');
  }
  async function metaSync(cid) {
    if (S.busy) return;
    S.busy = true; paint();
    try {
      const res = await cloud(`/api/agency/admin/ads/${cid ? encodeURIComponent(cid) : 'all'}/meta/sync`, { method: 'POST', body: '{}' });
      const list = res.synced || [];
      if (res.autoLinked?.length) toast(`🔗 Se conectó solo: ${res.autoLinked.map(x => x.businessName || x.accountName).join(', ')}`);
      const ok = list.filter(x => x.ok), bad = list.filter(x => !x.ok);
      const sum = (k) => ok.reduce((s, x) => s + (x[k] || 0), 0);
      toast(bad.length && !ok.length ? `❌ ${bad[0].error}` : `✅ Meta Ads: ${plural(sum('created'), 'campaña nueva', 'campañas nuevas')} · ${plural(sum('periods'), 'período actualizado', 'períodos actualizados')}${bad.length ? ` · ${plural(bad.length, 'cliente con error', 'clientes con error')}` : ''}`);
    } catch (err) { toast('❌ ' + (err.message || err)); }
    S.busy = false;
    await load(true);
  }
  // Al abrir Publicidad (como mucho cada 3 h): liga solas las cuentas nuevas y trae los números de Meta
  async function autoSync() {
    if (S.autoTried || S.busy) return;
    S.autoTried = true;
    let last = 0;
    try { last = Number(localStorage.getItem('ksAdsMetaAuto') || 0); } catch {}
    if (Date.now() - last < 3 * 3600e3) return;
    try { localStorage.setItem('ksAdsMetaAuto', String(Date.now())); } catch {}
    S.busy = true;
    try {
      const res = await cloud('/api/agency/admin/ads/all/meta/sync', { method: 'POST', body: '{}' });
      const linked = res.autoLinked || [], ok = (res.synced || []).filter(x => x.ok);
      if (linked.length) toast(`🔗 Meta Ads se conectó solo: ${linked.map(x => x.businessName || x.accountName).join(', ')}`);
      S.busy = false;
      if (linked.length || ok.length) await load(true);
    } catch {}
    S.busy = false; paint();
  }
  async function remove(path, msg) {
    const ok = await (window.ksInAppQuestion?.({ title: 'Confirmar', message: msg, confirmText: 'Borrar' }) ?? Promise.resolve(confirm(msg)));
    if (!ok) return;
    try { await call(path, { method: 'DELETE' }); toast('Borrado'); await load(true); } catch (err) { toast('❌ ' + (err.message || err)); }
  }

  function onClick(e) {
    const el = e.target.closest('[data-ad]');
    if (!el || !S.mount?.contains(el)) return;
    e.preventDefault();
    const a = el.dataset.ad, cid = S.clientId;
    if (a === 'reload') load(true);
    else if (a === 'allMonths') { S.month = S.month === 'all' ? '' : 'all'; load(true); }
    else if (a === 'open') { S.clientId = el.dataset.cid; paint(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    else if (a === 'back') { S.clientId = ''; paint(); }
    else if (a === 'import') importDialog(cid);
    else if (a === 'newCamp' && cid) campaignDialog(cid);
    else if (a === 'editCamp' && cid) campaignDialog(cid, clientById(cid)?.campaigns.find(x => x.id === el.dataset.id));
    else if (a === 'delCamp' && cid) remove(`${base(cid)}/campaigns/${encodeURIComponent(el.dataset.id)}`, '¿Borrar la campaña y todos sus resultados cargados?');
    else if (a === 'result' && cid) resultDialog(cid, el.dataset.id);
    else if (a === 'delResult' && cid) remove(`${base(cid)}/campaigns/${encodeURIComponent(el.dataset.id)}/results/${encodeURIComponent(el.dataset.rid)}`, '¿Borrar este período de resultados?');
    else if (a === 'settings' && cid) settingsDialog(cid);
    else if (a === 'analysis' && cid) analysis(cid);
    else if (a === 'metaLink' && cid) metaDialog(cid);
    else if (a === 'metaSync' && cid) metaSync(cid);
    else if (a === 'metaSyncAll') metaSync('');
  }
  function onKey(e) { if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('[role="button"][data-ad]')) onClick(e); }
  function onChange(e) {
    if (e.target?.dataset?.adInput !== 'month' || !S.mount?.contains(e.target)) return;
    S.month = e.target.value || '';
    load(true);
  }

  // admin-design.js llama a mount() cada vez que dibuja la sección Publicidad
  function mount(el) {
    if (!el) return;
    S.mount = el;
    if (!el.dataset.adBound) { el.dataset.adBound = '1'; el.addEventListener('click', onClick); el.addEventListener('keydown', onKey); el.addEventListener('change', onChange); }
    paint();
    load(false);
  }
  window.KSAds = { mount, reload: () => load(true), _h: { cloud, dialog, toast } };
  if (document.getElementById('ksAdsMount')) mount(document.getElementById('ksAdsMount'));
})();
