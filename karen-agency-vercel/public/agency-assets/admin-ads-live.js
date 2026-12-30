// Publicidad → Meta Ads en vivo (por cliente): campañas y anuncios reales con estado, gasto, alcance y clics;
// promocionar un post (boost, se crea PAUSADO) y pausar/reanudar con confirmación del monto y la duración.
// Rutas: /api/agency/admin/ads/:clientId/meta/{live,boost-setup,boost,status} (api/_shared/meta-ads-manage.mjs).
// admin-ads.js deja un <div data-ads-live> en la vista del cliente y llama a KSAdsLive.attach(el, clientId).
(function () {
  'use strict';
  const H = () => window.KSAds?._h || {};
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const nf = (n, d = 0) => Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: d });
  const ic = (n, cls = '') => `<span class="material-symbols-outlined ksx-ic ${cls}" aria-hidden="true">${n}</span>`;
  const toast = (m) => H().toast?.(m);
  const fdt = (iso) => { const d = new Date(iso); return iso && !isNaN(d) ? d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'; };
  const STATUS = {
    ACTIVE: ['ter', 'Activa'], PAUSED: ['sec', 'Pausada'], CAMPAIGN_PAUSED: ['sec', 'Campaña pausada'], ADSET_PAUSED: ['sec', 'Conjunto pausado'],
    IN_PROCESS: ['neu', 'Procesando'], WITH_ISSUES: ['err', 'Con problemas'], PENDING_REVIEW: ['neu', 'En revisión'], DISAPPROVED: ['err', 'Rechazado'],
    PREAPPROVED: ['neu', 'Preaprobado'], PENDING_BILLING_INFO: ['err', 'Falta medio de pago'], ARCHIVED: ['neu', 'Archivada'], DELETED: ['neu', 'Borrada']
  };
  const PRESETS = { last_7d: '7 días', last_30d: '30 días', last_90d: '90 días', maximum: 'Todo' };
  const S = { byClient: {}, perms: null, permsAt: 0, preset: 'last_30d', busy: '' };
  let el = null, cid = '';

  // Solo enlaces/imágenes http(s): nada de javascript: ni data: que venga de Meta
  const safeUrl = (u) => { try { const x = new URL(String(u || '')); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
  const money = (v, cur) => `${nf(v, v >= 1000 ? 0 : 2)} ${esc(cur || '')}`;
  const pill = (st) => { const [t, l] = STATUS[st] || ['neu', st || '—']; return `<span class="ksx-pill ${t}">${esc(l)}</span>`; };
  const cloud = (path, opts) => { const f = H().cloud; if (!f) throw new Error('Recargá la página (falta admin-ads.js)'); return f(path, opts); };
  // Igual que el servidor: total = centavos diarios redondeados × días
  const NO_CENTS = new Set(['CLP', 'COP', 'CRC', 'HUF', 'ISK', 'IDR', 'JPY', 'KRW', 'PYG', 'TWD', 'VND']);
  const factor = (cur) => (NO_CENTS.has(String(cur).toUpperCase()) ? 1 : 100);
  const roundDaily = (v, cur) => Math.round(Number(v) * factor(cur)) / factor(cur);
  const boostTotal = (b) => Math.round(Number(b.daily) * factor(b.currency)) * b.days / factor(b.currency);
  const base = (id) => `/api/agency/admin/ads/${encodeURIComponent(id)}/meta`;

  async function load(force = false) {
    const id = cid, st = S.byClient[id] || (S.byClient[id] = {});
    if (st.loading) { if (force) st.again = true; return; }
    if (!force && st.at && Date.now() - st.at < 60000) return;
    st.loading = true; paint();
    try {
      if (force || !S.perms || Date.now() - S.permsAt > 10 * 60e3) { try { S.perms = await cloud('/api/agency/admin/ads/meta/permissions'); S.permsAt = Date.now(); } catch { S.perms = null; } }
      st.data = await cloud(`${base(id)}/live?preset=${S.preset}`); st.error = '';
    } catch (err) { st.error = err.message || String(err); }
    st.loading = false; st.at = st.error ? 0 : Date.now();
    if (id === cid) paint();
    if (st.again) { st.again = false; load(true); }
  }

  function howTo(missing) {
    return `<ol class="ksx-body-sm" style="margin:4px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:3px">
      <li>business.facebook.com → Configuración del negocio → <b>Usuarios del sistema</b>: creá uno (Administrador).</li>
      <li>Asignale la cuenta publicitaria del cliente con control total y la cuenta de Instagram del cliente.</li>
      <li><b>Generar token</b> con la app de la agencia y los permisos <b>${esc(missing.join(', ') || 'ads_read, ads_management')}</b>.</li>
      <li>Vercel → karen-agency-vercel → Environment Variables: <code>META_ADS_ACCESS_TOKEN</code> = ese token, y redeploy.</li></ol>`;
  }
  function notice(tone, title, body) { return `<div class="ksx-card" style="gap:6px"><span class="ksx-label ${tone}">${ic('info')} ${title}</span>${body}</div>`; }

  function campaignRow(c, cur, canWrite, boost) {
    const i = c.insights;
    const budget = c.dailyBudget ? `${money(c.dailyBudget, cur)}/día` : c.lifetimeBudget ? `${money(c.lifetimeBudget, cur)} total` : 'presupuesto en los conjuntos';
    const btn = !canWrite ? '' : c.status === 'ACTIVE'
      ? `<button type="button" data-al="pause" data-id="${esc(c.id)}" class="ksx-act ghost"${S.busy ? ' disabled' : ''}>${ic('pause')}&nbsp;Pausar</button>`
      : c.status === 'PAUSED' ? `<button type="button" data-al="resume" data-id="${esc(c.id)}" class="ksx-act pri"${S.busy ? ' disabled' : ''}>${ic('play_arrow')}&nbsp;${boost && !boost.activatedAt ? 'Activar' : 'Reanudar'}</button>` : '';
    const ads = c.ads.map(a => `<div class="ksx-row" style="cursor:default;padding:8px 12px;font-size:12.5px;flex-wrap:wrap;gap:8px">
        ${safeUrl(a.thumbnail) ? `<img src="${esc(safeUrl(a.thumbnail))}" alt="" loading="lazy" style="width:36px;height:36px;object-fit:cover;border-radius:6px">` : ''}
        <span style="flex:1 1 140px">${esc(a.name)}${safeUrl(a.permalink) ? ` · <a href="${esc(safeUrl(a.permalink))}" target="_blank" rel="noopener" class="ksx-link" style="display:inline">ver post</a>` : ''}</span>${pill(a.effectiveStatus)}
        <span>${money(a.insights.spend, cur)}</span><span>${nf(a.insights.reach)} alcance</span><span>${nf(a.insights.clicks)} clics</span>
        ${!canWrite || (boost && !boost.activatedAt) ? '' : a.status === 'ACTIVE' ? `<button type="button" data-al="pause" data-id="${esc(a.id)}" class="ksx-act ghost" aria-label="Pausar anuncio"${S.busy ? ' disabled' : ''}>${ic('pause')}</button>` : a.status === 'PAUSED' ? `<button type="button" data-al="resume" data-id="${esc(a.id)}" data-ad-of="${esc(c.id)}" class="ksx-act ghost" aria-label="Reanudar anuncio"${S.busy ? ' disabled' : ''}>${ic('play_arrow')}</button>` : ''}</div>`).join('');
    return `<div class="ksx-card" style="gap:8px;padding:14px 16px">
      <div class="ksx-between" style="flex-wrap:wrap;gap:8px"><div class="ksx-row-t">
        <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap">${pill(c.effectiveStatus)}<span class="ksx-label">${esc(c.objective.replace(/^OUTCOME_/, '').toLowerCase())}${boost ? ' · creada desde el panel' : ''}</span></div>
        <p class="ksx-title-md" style="margin:0">${esc(c.name)}</p>
        <p class="ksx-body-sm" style="margin:0">${budget}${c.stopTime ? ` · termina ${fdt(c.stopTime)}` : ''}${boost && !boost.activatedAt ? ` · al activar corre ${boost.days} días` : ''}</p></div>${btn}</div>
      <div class="ksx-body-sm" style="display:flex;flex-wrap:wrap;gap:6px 16px;color:var(--md-on-surface)"><span>Gasto <b>${money(i.spend, cur)}</b></span><span>Alcance <b>${nf(i.reach)}</b></span><span>Impresiones <b>${nf(i.impressions)}</b></span><span>Clics <b>${nf(i.clicks)}</b></span></div>
      ${c.ads.length ? `<details><summary class="ksx-body-sm" style="cursor:pointer">Anuncios (${c.ads.length})</summary><div class="ksx-list" style="margin-top:6px">${ads}</div></details>` : ''}</div>`;
  }

  function render() {
    const st = S.byClient[cid] || {};
    const d = st.data, p = S.perms;
    const head = (tools = '') => `<div class="ksx-between" style="flex-wrap:wrap;gap:8px"><h2 class="ksx-h2">${ic('campaign', 'c-sec')} Meta Ads en vivo</h2><div style="display:flex;gap:4px;flex-wrap:wrap">${tools}<button type="button" data-al="reload" class="ksx-act ghost"${st.loading ? ' disabled' : ''}>${ic(st.loading ? 'hourglass_top' : 'refresh')}</button></div></div>`;
    if (!d) return `<div class="ksx-card" style="gap:8px">${head()}<span class="${st.error ? 'c-err' : 'ksx-body-sm'}">${st.error ? '❌ ' + esc(st.error) : 'Leyendo la cuenta publicitaria…'}</span></div>`;
    if (!d.configured) return notice('c-err', 'Falta conectar Meta Ads en el servidor', `<p class="ksx-body-sm" style="margin:0">Sin el token de la agencia no se pueden ver ni manejar anuncios. Una sola vez:</p>${howTo(['ads_read', 'ads_management'])}`);
    if (!d.linked) return notice('c-sec', 'Este cliente no tiene cuenta publicitaria conectada', '<p class="ksx-body-sm" style="margin:0">Usá «Conectar Meta Ads» arriba y elegí su cuenta (act_…). Si no aparece, el cliente tiene que compartir su cuenta publicitaria con el Business de la agencia.</p>');
    // Sin datos de permisos (no se pudo consultar) se muestran los botones: el servidor igual explica si falta ads_management
    const canWrite = !p ? true : Boolean(p.configured) && !(p.missing || []).includes('ads_management');
    const permNote = p && !p.error && (p.missing || []).length ? notice('c-sec', `El token no tiene ${esc(p.missing.join(' ni '))}`, `<p class="ksx-body-sm" style="margin:0">${p.missing.includes('ads_management') ? 'Se pueden ver los números, pero para promocionar posts y pausar/reanudar hay que regenerar el token:' : 'Regenerá el token con los permisos que faltan:'}</p>${howTo(p.missing)}`) : '';
    if (d.error) return `<div class="ksx-card" style="gap:8px">${head()}<span class="c-err">❌ ${esc(d.error)}</span>${d.code === 200 || d.code === 10 ? howTo(['ads_read', 'ads_management']) : ''}</div>${permNote}`;
    const stale = st.error ? `<span class="c-err">❌ No se pudo actualizar: ${esc(st.error)} (se muestran los últimos datos)</span>` : '';
    const live = d.live, cur = live.account.currency;
    const boosts = new Map((d.boosts || []).map(b => [b.campaignId, b]));
    const tot = live.campaigns.reduce((t, c) => ({ spend: t.spend + c.insights.spend, reach: t.reach + c.insights.reach, clicks: t.clicks + c.insights.clicks }), { spend: 0, reach: 0, clicks: 0 });
    const presetSel = `<select data-al-input="preset" aria-label="Período" style="height:36px;border-radius:10px">${Object.entries(PRESETS).map(([k, l]) => `<option value="${k}"${k === S.preset ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
    const boostBtn = canWrite ? `<button type="button" data-al="boost" class="ksx-act pri"${S.busy ? ' disabled' : ''}>${ic('rocket_launch')}&nbsp;Promocionar un post</button>` : '';
    return `<div class="ksx-card" style="gap:10px">${head(presetSel + boostBtn)}${stale}
      <p class="ksx-body-sm" style="margin:0">${esc(live.account.name)} · ${esc(cur)}${live.account.active ? '' : ' · <span class="c-err">la cuenta no está activa en Meta (revisá el medio de pago o restricciones)</span>'} · últimos ${esc(PRESETS[live.preset] || live.preset)}: <b>${money(tot.spend, cur)}</b> gastados · ${nf(tot.reach)} de alcance (sumado por campaña) · ${nf(tot.clicks)} clics</p>
      ${live.campaigns.length ? live.campaigns.map(c => campaignRow(c, cur, canWrite, boosts.get(c.id))).join('') : '<p class="ksx-body-sm" style="margin:0">La cuenta no tiene campañas todavía.</p>'}
    </div>${permNote}`;
  }

  function paint() {
    if (!el?.isConnected) return;
    el.innerHTML = render();
  }

  // Confirmación propia: solo el botón confirma (Esc o fuera = cancelar)
  function confirmSpend(title, lines, confirmText) {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'premium-dialog';
      d.style.cssText = 'max-width:480px;width:92vw;padding:20px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(245,185,66,.3);border-radius:16px';
      d.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px"><h3 style="margin:0;font-family:'Playfair Display',serif;color:var(--ks-gold-text)">${esc(title)}</h3>
        <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.5">${lines.map(l => `<li>${l}</li>`).join('')}</ul>
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" data-no class="ksx-act ghost">Cancelar</button><button type="button" data-yes class="ksx-act pri">${esc(confirmText)}</button></div></div>`;
      document.body.appendChild(d);
      let ok = false;
      d.querySelector('[data-no]').onclick = () => d.close();
      d.querySelector('[data-yes]').onclick = () => { ok = true; d.close(); };
      d.addEventListener('close', () => { d.remove(); resolve(ok); }, { once: true });
      d.showModal();
    });
  }

  async function changeStatus(id, status, adOf) {
    const d = S.byClient[cid]?.data, cur = d?.live?.account?.currency || '';
    if (status === 'ACTIVE') {
      const camp = d?.live?.campaigns.find(c => c.id === (adOf || id));
      const boost = (d?.boosts || []).find(b => b.campaignId === id);
      const lines = boost
        ? [`Presupuesto total (tope): <b>${money(boostTotal(boost), cur)}</b> (~${money(boost.daily, cur)} por día)`, `Duración: <b>${boost.days} días</b>, hasta el ${fdt(Date.now() + boost.days * 864e5)}`]
        : [camp?.dailyBudget ? `Presupuesto: <b>${money(camp.dailyBudget, cur)}</b> por día` : camp?.lifetimeBudget ? `Presupuesto total: <b>${money(camp.lifetimeBudget, cur)}</b>` : 'El presupuesto está en los conjuntos de anuncios (ver en Ads Manager)',
          camp?.stopTime ? `Termina: <b>${fdt(camp.stopTime)}</b>` : '<b>Sin fecha de fin</b>: gasta todos los días hasta que la pauses'];
      const ok = await confirmSpend(adOf ? 'Reanudar anuncio (gasta plata)' : boost && !boost.activatedAt ? 'Activar promoción (gasta plata)' : 'Reanudar campaña (gasta plata)',
        [`<b>${esc(camp?.name || id)}</b>`, ...lines, 'Meta empieza a cobrar a la cuenta publicitaria del cliente.'], 'Sí, activar y gastar');
      if (!ok) return;
    }
    S.busy = id; paint();
    try {
      const boost = (d?.boosts || []).find(b => b.campaignId === id);
      await cloud(`${base(cid)}/status`, { method: 'POST', body: JSON.stringify({ id, status, confirm: status === 'ACTIVE', ...(boost && status === 'ACTIVE' ? { confirmTotal: boostTotal(boost) } : {}) }) });
      toast(status === 'ACTIVE' ? '✅ Activado en Meta' : '⏸️ Pausado en Meta');
    } catch (err) { toast('❌ ' + (err.message || err)); }
    S.busy = ''; await load(true);
  }

  async function boostDialog() {
    const id = cid;
    let setup;
    S.busy = 'boost'; paint();
    try { setup = await cloud(`${base(id)}/boost-setup`); } catch (err) { S.busy = ''; paint(); toast('❌ ' + (err.message || err)); return; }
    S.busy = ''; paint();
    const cur = setup.currency;
    if (!setup.identity?.instagram) { toast('❌ La cuenta publicitaria no tiene el Instagram del cliente: asignalo en Business Manager → Cuentas de Instagram'); return; }
    const postOpts = setup.posts.map(p => `<option value="${esc(p.mediaId)}">${esc(fdt(p.publishedAt))} · ${esc(p.caption || p.type || p.mediaId)}</option>`).join('');
    const dialog = H().dialog;
    if (!dialog) return;
    dialog(`🚀 Promocionar un post · @${esc(setup.identity.instagram.username || '')}`,
      `<p style="margin:0;color:var(--ks-text-muted);font-size:13px">Se crea en Meta <b>PAUSADO</b>: no gasta nada hasta que toques «Activar» y confirmes. Cuenta: ${esc(setup.accountName)} (${esc(cur)}).</p>
      <label style="font-size:13px">Post publicado<select name="mediaId" style="width:100%">${postOpts}<option value="">— Otro: pego el ID de Instagram —</option></select></label>
      <label style="font-size:13px">…o pegá el ID del post de Instagram (si lo completás, gana sobre la lista)<input name="mediaOther" pattern="[0-9]{5,25}" placeholder="17900000000000000" style="width:100%"></label>
      <label style="font-size:13px">Objetivo<select name="goal" style="width:100%">${Object.entries(setup.goals).map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join('')}</select></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><label style="font-size:13px">Presupuesto por día (${esc(cur)})<input name="dailyBudget" type="number" min="0.01" step="0.01" required style="width:100%"></label>
        <label style="font-size:13px">Duración (días)<input name="days" type="number" min="1" max="30" value="5" required style="width:100%"></label></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px"><label style="font-size:13px">Edad desde<input name="ageMin" type="number" min="18" max="65" value="18" style="width:100%"></label>
        <label style="font-size:13px">hasta<input name="ageMax" type="number" min="18" max="65" value="65" style="width:100%"></label>
        <label style="font-size:13px">Género<select name="gender" style="width:100%"><option value="">Todos</option><option value="2">Mujeres</option><option value="1">Hombres</option></select></label></div>
      <label style="font-size:13px">Países (códigos, separados por coma)<input name="countries" value="AR" style="width:100%"></label>`,
      async (body) => {
        const mediaId = String(body.mediaOther || '').trim() || body.mediaId;
        const daily = roundDaily(String(body.dailyBudget).replace(',', '.'), cur), days = Math.round(Number(body.days));
        if (!mediaId) throw new Error('Elegí un post o pegá su ID');
        if (!(daily > 0) || !(days >= 1 && days <= 30)) throw new Error('Revisá presupuesto y duración');
        const total = boostTotal({ daily, days, currency: cur });
        const post = setup.posts.find(p => p.mediaId === mediaId);
        const ok = await confirmSpend('Confirmar promoción', [
          `Post: <b>${esc(post ? (post.caption || post.mediaId) : mediaId)}</b>`,
          `Presupuesto total (tope): <b>${money(total, cur)}</b> en <b>${days} días</b> (~${money(daily, cur)} por día)`,
          `Público: ${esc(body.countries || 'AR')}, ${esc(body.ageMin || 18)}–${esc(body.ageMax || 65)} años${body.gender === '2' ? ', mujeres' : body.gender === '1' ? ', hombres' : ''}`,
          'Se crea <b>PAUSADO</b>: no se cobra nada hasta que lo actives.'], 'Crear en pausa');
        if (!ok) throw new Error('Cancelado');
        const res = await cloud(`${base(id)}/boost`, { method: 'POST', body: JSON.stringify({ ...body, mediaId, dailyBudget: daily, days, confirm: true, confirmTotal: total }) });
        toast(`✅ Promoción creada en pausa (campaña ${res.boost?.campaignId || ''}). Activala cuando quieras.`);
        await load(true);
      }, 'Revisar y crear');
  }

  function onClick(e) {
    const b = e.target.closest('[data-al]');
    if (!b || !el?.contains(b)) return;
    e.preventDefault(); e.stopPropagation();
    const a = b.dataset.al;
    if (a === 'reload') load(true);
    else if (a === 'pause') changeStatus(b.dataset.id, 'PAUSED');
    else if (a === 'resume') changeStatus(b.dataset.id, 'ACTIVE', b.dataset.adOf || '');
    else if (a === 'boost') boostDialog();
  }
  function onChange(e) {
    if (e.target?.dataset?.alInput !== 'preset') return;
    S.preset = PRESETS[e.target.value] ? e.target.value : 'last_30d';
    load(true);
  }

  function attach(node, clientId) {
    if (!node) return;
    el = node; cid = clientId;
    if (!node.dataset.alBound) { node.dataset.alBound = '1'; node.addEventListener('click', onClick); node.addEventListener('change', onChange); }
    paint();
    load(false);
  }
  window.KSAdsLive = { attach, reload: () => load(true) };
})();
