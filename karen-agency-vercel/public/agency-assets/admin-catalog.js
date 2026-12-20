// Servicios y precios (Agencia → debajo del panel de control).
// Precio de cada servicio, si se muestra en la web, precio del plan mensual administrado y aviso
// cuando algo no es coherente. Se guarda en la nube (la web sale de ahí) y, si está, en la PC.
(function () {
  'use strict';
  const G = {
    fetchAdminEndpoint: () => typeof fetchAdminEndpoint === 'function' ? fetchAdminEndpoint : undefined,
    getAdminToken: () => typeof getAdminToken === 'function' ? getAdminToken : undefined,
    bridgeOnline: () => typeof bridgeOnline !== 'undefined' ? bridgeOnline : false,
    bridge: () => typeof bridge === 'function' ? bridge : undefined,
    showToast: () => typeof showToast === 'function' ? showToast : undefined
  };
  const g = (k) => { try { return G[k]?.(); } catch { return undefined; } };
  const toast = (m) => g('showToast')?.(m);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const C = {
    card: 'padding:18px;border-radius:18px;background:rgba(var(--ks-ground-rgb),0.55);border:1px solid rgba(var(--ks-ink-rgb),0.1);display:flex;flex-direction:column;gap:12px;min-width:0',
    h2: "margin:0;font-family:'Playfair Display',serif;font-size:20px;color:var(--ks-gold-text)",
    btn: 'height:36px;padding:0 12px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-weight:600;font-size:13px;cursor:pointer',
    gold: 'height:36px;padding:0 14px;border-radius:10px;border:0;background:#f5b942;color:#040712;font-weight:700;font-size:13px;cursor:pointer',
    row: 'display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:var(--ks-navy)',
    input: 'width:96px;height:34px;border-radius:8px;padding:0 8px'
  };
  const CATS = { saas: 'Planes de panel (por cuentas)', ecommerce: 'Tiendas', web: 'Web', ads: 'Publicidad', management: 'Gestión mensual', local: 'Negocios con local', automation: 'Desarrollo a medida' };
  const PRICE_FIELDS = [
    ['baseManagementUSD', 'Base de gestión (US$/mes)'], ['perFeedPostUSD', 'Cada posteo de feed'], ['perReelUSD', 'Cada reel'],
    ['perDailyStorySlotUSD', 'Cada historia diaria (por mes)'], ['hybrid', 'Creación de contenido (híbrida)']
  ];
  const S = { data: null, loading: false, saving: false, error: '', mount: null, dirty: {}, cfgDirty: {} };

  async function call(base, path, opts, bridgeSide) {
    const r = await g('fetchAdminEndpoint')(base, path, opts || {}, g('getAdminToken')(bridgeSide));
    if (!r?.data?.success) throw new Error(r?.data?.error || `Error ${r?.resp?.status || ''}`);
    return r.data;
  }
  const bridgeBase = () => (g('bridgeOnline') && g('bridge') && location.origin !== g('bridge')()) ? g('bridge')() : '';

  async function load() {
    if (S.loading) return;
    S.loading = true; S.error = ''; paint();
    try { S.data = await call('', '/api/agency/admin/catalog', {}, false); S.dirty = {}; S.cfgDirty = {}; }
    catch (err) { S.error = err.message || String(err); }
    S.loading = false; paint();
  }

  // Guarda en la nube (de ahí sale la web) y repite en la PC si está conectada
  async function saveBoth(path, method, body) {
    const opts = { method, body: JSON.stringify(body) };
    const cloud = await call('', path, opts, false);
    const b = bridgeBase();
    if (b) { try { await call(b, path, opts, true); } catch (err) { toast(`Guardado en la nube; la PC no respondió (${err.message})`); } }
    return cloud;
  }

  async function save() {
    if (S.saving) return;
    S.saving = true; paint();
    try {
      if (Object.keys(S.cfgDirty).length) {
        const p = {}, mult = {};
        for (const [k, v] of Object.entries(S.cfgDirty)) { if (k === 'hybrid') mult.hybrid = Number(v); else p[k] = Number(v); }
        if (Object.keys(mult).length) p.contentCreationMultiplier = mult;
        await saveBoth('/api/agency/admin/settings', 'PUT', { pricingConfig: p });
      }
      S.data = await saveBoth('/api/agency/admin/catalog', 'PUT', { services: S.dirty });
      S.dirty = {}; S.cfgDirty = {};
      toast('✅ Servicios y precios guardados. La web ya muestra los cambios.');
    } catch (err) { toast('❌ ' + (err.message || err)); }
    S.saving = false; paint();
  }

  function render() {
    const d = S.data;
    const head = `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px"><h2 style="${C.h2};margin-right:auto">🏷️ Servicios y precios</h2>
      <button type="button" data-ca="reload" style="${C.btn}">↻ Recargar</button>
      <button type="button" data-ca="save" style="${C.gold}" ${S.saving ? 'disabled' : ''}>${S.saving ? 'Guardando…' : 'Guardar cambios'}</button></div>`;
    if (!d) return `<section style="${C.card}">${head}<div style="color:${S.error ? 'var(--ks-rose-text)' : 'var(--ks-text-muted)'};font-size:13px">${S.error ? '❌ ' + esc(S.error) : 'Cargando servicios…'}</div></section>`;
    const issues = d.coherence?.issues || [];
    const cfg = d.pricingConfig || {};
    const cfgVal = (k) => S.cfgDirty[k] ?? (k === 'hybrid' ? cfg.contentCreationMultiplier?.hybrid : cfg[k]);
    const byCat = {};
    for (const s of d.services) (byCat[s.category || 'otros'] ||= []).push(s);
    const val = (s, k) => S.dirty[s.id]?.[k] ?? s[k];
    return `<section style="${C.card}">${head}
      <div style="color:var(--ks-text-muted);font-size:13px">Plan mensual administrado típico (12 posteos, 4 reels, 2 historias por día): <b style="color:var(--ks-text)">US$ ${esc(d.typicalPlan?.totalUSD)}</b>/mes. Los planes de panel deberían costar al menos <b style="color:var(--ks-text)">US$ ${esc(d.coherence?.minPerAccountUSD)}</b> por cuenta.</div>
      ${issues.length ? `<div style="padding:10px 12px;border-radius:12px;background:rgba(251,113,133,.1);border:1px solid rgba(251,113,133,.35);color:var(--ks-rose-text);font-size:13px;display:flex;flex-direction:column;gap:4px">${issues.map(i => `<span>⚠️ ${esc(i.message)}</span>`).join('')}</div>` : '<div style="color:var(--ks-green-text);font-size:13px">✅ Los precios son coherentes entre sí.</div>'}
      <details style="border-radius:12px;background:var(--ks-navy);padding:10px 12px"><summary style="cursor:pointer;font-weight:600">Precio del plan mensual (el que arma el cliente en la web)</summary>
        <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:10px">${PRICE_FIELDS.map(([k, l]) => `<label style="font-size:12.5px;color:var(--ks-text-soft);display:flex;flex-direction:column;gap:4px">${esc(l)}<input type="number" min="0" step="1" data-cfg="${k}" value="${esc(cfgVal(k) ?? '')}" style="${C.input}"></label>`).join('')}</div></details>
      ${Object.entries(byCat).map(([cat, list]) => `<div style="display:flex;flex-direction:column;gap:6px"><strong style="font-size:13px;color:var(--ks-text-soft)">${esc(CATS[cat] || cat)}</strong>
        ${list.map(s => { const vis = val(s, 'visible'); const warn = issues.some(i => i.id === s.id); return `<div style="${C.row};${warn ? 'border:1px solid rgba(251,113,133,.4)' : ''}">
          <span style="flex:1 1 240px;min-width:0;font-size:13.5px">${esc(s.title)}<span style="color:var(--ks-text-muted)"> · ${s.billingType === 'monthly' ? 'mensual' : 'pago único'}</span></span>
          <label style="font-size:12.5px;color:var(--ks-text-muted);display:flex;align-items:center;gap:6px">US$ <input type="number" min="0" step="1" data-price="${esc(s.id)}" value="${esc(val(s, 'priceUSD'))}" style="${C.input}"></label>
          <label style="font-size:12.5px;display:flex;align-items:center;gap:6px;cursor:pointer;color:${vis ? 'var(--ks-green-text)' : 'var(--ks-text-muted)'}"><input type="checkbox" data-vis="${esc(s.id)}" ${vis ? 'checked' : ''}> ${vis ? 'Se muestra en la web' : 'Oculto en la web'}</label>
        </div>`; }).join('')}</div>`).join('')}
    </section>`;
  }

  function paint() { if (S.mount?.isConnected) S.mount.innerHTML = render(); }

  function onClick(e) {
    const el = e.target.closest('[data-ca]');
    if (!el || !S.mount?.contains(el)) return;
    if (el.dataset.ca === 'reload') load();
    else if (el.dataset.ca === 'save') save();
  }
  function onInput(e) {
    const t = e.target;
    if (!S.mount?.contains(t)) return;
    if (t.dataset.price) (S.dirty[t.dataset.price] ||= {}).priceUSD = t.value;
    else if (t.dataset.vis) { (S.dirty[t.dataset.vis] ||= {}).visible = t.checked; paint(); }
    else if (t.dataset.cfg) S.cfgDirty[t.dataset.cfg] = t.value;
  }

  function mount(el) {
    if (!el) return;
    S.mount = el;
    if (!el.dataset.caBound) { el.dataset.caBound = '1'; el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onInput); }
    paint();
    if (!S.data && !S.loading) load();
  }
  window.KSCatalog = { mount, reload: load };
  if (document.getElementById('ksCatalogMount')) mount(document.getElementById('ksCatalogMount'));
})();
