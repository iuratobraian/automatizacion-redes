// Servicios y precios (Agencia → debajo del control del sistema).
// Organizado por categorías, con valores de mercado AR/LATAM/USD investigados,
// sugerencia competitiva en 1 clic, vista USD/ARS/BRL y chequeo de coherencia.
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
  const fmt = (n, dec = 0) => Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec });

  const CATS = {
    all: 'Todos',
    ecommerce: 'Tiendas',
    web: 'Web',
    ads: 'Publicidad',
    management: 'Gestión mensual',
    local: 'Google Maps',
    automation: 'A medida',
    saas: 'Panel SaaS'
  };
  const POS_STYLE = {
    very_low: { bg: 'rgba(251,113,133,.15)', fg: '#fda4af', icon: '⬇️' },
    low: { bg: 'rgba(251,191,36,.15)', fg: '#fcd34d', icon: '↘️' },
    competitive: { bg: 'rgba(52,211,153,.15)', fg: '#6ee7b7', icon: '✅' },
    in_range: { bg: 'rgba(96,165,250,.15)', fg: '#93c5fd', icon: '👌' },
    high: { bg: 'rgba(192,132,252,.15)', fg: '#d8b4fe', icon: '⬆️' },
    unknown: { bg: 'rgba(148,163,184,.15)', fg: '#cbd5e1', icon: '•' }
  };
  const PRICE_FIELDS = [
    ['baseManagementUSD', 'Base de gestión (US$/mes)'],
    ['perFeedPostUSD', 'Cada posteo de feed'],
    ['perReelUSD', 'Cada reel'],
    ['perDailyStorySlotUSD', 'Cada historia diaria (por mes)'],
    ['hybrid', 'Creación de contenido (híbrida)']
  ];
  const S = { data: null, loading: false, saving: false, error: '', mount: null, dirty: {}, cfgDirty: {}, cat: 'all' };

  function injectStyles() {
    if (document.getElementById('ksCatalogStyles')) return;
    const st = document.createElement('style');
    st.id = 'ksCatalogStyles';
    st.textContent = `
      .ksc-card{padding:20px;border-radius:18px;background:rgba(var(--ks-ground-rgb),.58);border:1px solid rgba(var(--ks-ink-rgb),.1);display:flex;flex-direction:column;gap:14px;min-width:0}
      .ksc-head{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
      .ksc-title{margin:0;font-family:'Playfair Display',serif;font-size:20px;color:var(--ks-gold-text);margin-right:auto}
      .ksc-btn{height:35px;padding:0 12px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),.14);background:var(--ks-card);color:var(--ks-text);font-weight:600;font-size:12.5px;cursor:pointer}
      .ksc-btn.gold{border:0;background:#f5b942;color:#040712;font-weight:700}
      .ksc-btn:disabled{opacity:.55;cursor:not-allowed}
      .ksc-hero{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;padding:14px 16px;border-radius:14px;background:var(--ks-navy);border:1px solid rgba(245,185,66,.24)}
      .ksc-hero strong{font-size:22px;color:var(--ks-text);font-variant-numeric:tabular-nums}
      .ksc-hero small{display:block;font-size:11.5px;color:var(--ks-text-muted);margin-bottom:3px}
      .ksc-tabs{display:flex;gap:6px;flex-wrap:wrap}
      .ksc-tab{height:30px;padding:0 12px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),.14);background:transparent;color:var(--ks-text-soft);font-size:12px;font-weight:600;cursor:pointer}
      .ksc-tab.is-active{background:#f5b942;color:#040712;border-color:transparent;font-weight:700}
      .ksc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px}
      .ksc-item{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:14px;background:var(--ks-navy);border:1px solid rgba(var(--ks-ink-rgb),.09)}
      .ksc-item.is-warn{border-color:rgba(251,113,133,.45)}
      .ksc-item-top{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
      .ksc-item-title{font-size:13.5px;font-weight:700;color:var(--ks-text);line-height:1.3}
      .ksc-pill{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;white-space:nowrap}
      .ksc-price-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .ksc-input{width:104px;height:36px;border-radius:9px;padding:0 10px;border:1px solid rgba(var(--ks-ink-rgb),.16);background:rgba(var(--ks-ground-rgb),.6);color:var(--ks-text);font-size:14px;font-weight:700;font-variant-numeric:tabular-nums}
      .ksc-conv{font-size:11.5px;color:var(--ks-text-muted);font-variant-numeric:tabular-nums}
      .ksc-market{padding:8px 10px;border-radius:10px;background:rgba(var(--ks-ground-rgb),.45);font-size:11.5px;color:var(--ks-text-soft);display:flex;flex-direction:column;gap:4px}
      .ksc-market-top{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
      .ksc-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:6px;border-top:1px solid rgba(var(--ks-ink-rgb),.07);font-size:12px}
      .ksc-suggest{height:26px;padding:0 9px;border-radius:8px;border:1px solid rgba(245,185,66,.35);background:rgba(245,185,66,.12);color:var(--ks-gold-text);font-size:11px;font-weight:700;cursor:pointer}
    `;
    document.head.appendChild(st);
  }

  const CLOUD_ORIGIN = 'https://autredes.vercel.app';
  const bridgeUrl = () => (typeof g('bridge') === 'function' ? g('bridge')() : '') || '';
  const isOnBridgePage = () => {
    const b = bridgeUrl();
    return Boolean((b && location.origin === b) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(location.origin));
  };
  const cloudBase = () => isOnBridgePage() ? CLOUD_ORIGIN : '';
  const localBase = () => isOnBridgePage() ? '' : ((g('bridgeOnline') && bridgeUrl()) ? bridgeUrl() : '');

  async function call(base, path, opts, bridgeSide) {
    const r = await g('fetchAdminEndpoint')(base, path, opts || {}, g('getAdminToken')(bridgeSide));
    if (!r?.data?.success) throw new Error(r?.data?.error || `Error ${r?.resp?.status || ''}`);
    return r.data;
  }

  async function load() {
    if (S.loading) return;
    S.loading = true; S.error = ''; paint();
    try {
      const firstBase = isOnBridgePage() ? '' : cloudBase();
      const firstBridge = isOnBridgePage();
      try { S.data = await call(firstBase, '/api/agency/admin/catalog', {}, firstBridge); }
      catch (err) {
        const altBase = isOnBridgePage() ? CLOUD_ORIGIN : localBase();
        const altBridge = !firstBridge;
        if (!altBase && altBase !== '') throw err;
        S.data = await call(altBase, '/api/agency/admin/catalog', {}, altBridge);
      }
      S.dirty = {}; S.cfgDirty = {};
    } catch (err) { S.error = err.message || String(err); }
    S.loading = false; paint();
  }

  async function callCloudViaProxy(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const bridgeTok = g('getAdminToken')(true);
    const cloudTok = g('getAdminToken')(false);
    if (bridgeTok) headers.Authorization = `Bearer ${bridgeTok}`;
    if (cloudTok) headers['x-cloud-token'] = cloudTok;
    const resp = await fetch('/api/agency/admin/cloud-proxy', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        path,
        method: opts.method || 'GET',
        body: opts.body ? JSON.parse(opts.body) : undefined
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data?.success === false) {
      throw new Error(data?.error || `HTTP ${resp.status}`);
    }
    return data;
  }

  async function saveBoth(path, method, body) {
    const opts = { method, body: JSON.stringify(body) };
    const cBase = cloudBase();
    const lBase = localBase();
    let localRes = null;
    let cloudRes = null;
    let cloudErr = '';
    if (isOnBridgePage()) {
      localRes = await call('', path, opts, true);
      try { cloudRes = await callCloudViaProxy(path, opts); }
      catch (err) { cloudErr = err.message || String(err); }
      if (!cloudRes) throw new Error(`Guardado en tu PC, pero NO se pudo actualizar la nube (${cloudErr || 'sin sesión en la nube'}). Verificá sesión o conexión e intentá de nuevo.`);
      return localRes;
    }
    cloudRes = await call(cBase, path, opts, false);
    if (lBase) { try { await call(lBase, path, opts, true); } catch (err) { toast(`Guardado en la nube; la PC no respondió (${err.message})`); } }
    return cloudRes;
  }

  async function syncLocalToCloud() {
    if (!S.data || S.saving) return;
    S.saving = true; paint();
    try {
      const services = {};
      for (const s of S.data.services || []) {
        services[s.id] = {
          priceUSD: Number(S.dirty[s.id]?.priceUSD ?? s.priceUSD),
          visible: Boolean(S.dirty[s.id]?.visible ?? s.visible)
        };
      }
      const cfg = S.data.pricingConfig || {};
      const pricingPatch = {
        baseManagementUSD: Number(S.cfgDirty.baseManagementUSD ?? cfg.baseManagementUSD),
        perFeedPostUSD: Number(S.cfgDirty.perFeedPostUSD ?? cfg.perFeedPostUSD),
        perReelUSD: Number(S.cfgDirty.perReelUSD ?? cfg.perReelUSD),
        perDailyStorySlotUSD: Number(S.cfgDirty.perDailyStorySlotUSD ?? cfg.perDailyStorySlotUSD),
        contentCreationMultiplier: {
          ...(cfg.contentCreationMultiplier || {}),
          ...(S.cfgDirty.hybrid !== undefined ? { hybrid: Number(S.cfgDirty.hybrid) } : {})
        }
      };
      await saveBoth('/api/agency/admin/settings', 'PUT', { pricingConfig: pricingPatch });
      S.data = await saveBoth('/api/agency/admin/catalog', 'PUT', { services });
      S.dirty = {}; S.cfgDirty = {};
      toast('☁️ ¡Todos los precios quedaron sincronizados en tu PC y en la nube (web pública)!');
    } catch (err) { toast('❌ ' + (err.message || err)); }
    S.saving = false; paint();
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
      toast('✅ Precios guardados. La web ya muestra los cambios.');
    } catch (err) { toast('❌ ' + (err.message || err)); }
    S.saving = false; paint();
  }

  function posFor(priceUSD, bench) {
    if (!bench) return { status: 'unknown', label: 'Sin referencia' };
    const p = Number(priceUSD) || 0;
    if (p < bench.minUSD * 0.75) return { status: 'very_low', label: 'Muy por debajo' };
    if (p < bench.minUSD) return { status: 'low', label: 'Algo bajo' };
    if (p > bench.maxUSD) return { status: 'high', label: 'Por encima' };
    if (p <= bench.recommendedUSD * 1.1) return { status: 'competitive', label: 'Competitivo' };
    return { status: 'in_range', label: 'En rango' };
  }

  function render() {
    const d = S.data;
    const dirtyCount = Object.keys(S.dirty).length + Object.keys(S.cfgDirty).length;
    const head = `<div class="ksc-head">
      <div style="margin-right:auto">
        <h2 class="ksc-title">🏷️ Servicios y precios</h2>
        <div style="font-size:12.5px;color:var(--ks-text-muted)">Comparados contra valores reales del mercado AR/LATAM para no quedar ni baratos ni caros.</div>
      </div>
      <button type="button" data-ca="reload" class="ksc-btn">↻ Recargar</button>
      <button type="button" data-ca="syncCloud" class="ksc-btn" ${S.saving || !d ? 'disabled' : ''} title="Copia todos los precios actuales a tu PC y a la nube (web pública)">☁️ Sincronizar nube</button>
      <button type="button" data-ca="save" class="ksc-btn gold" ${S.saving || !dirtyCount ? 'disabled' : ''}>${S.saving ? 'Guardando…' : dirtyCount ? `Guardar cambios (${dirtyCount})` : 'Guardar cambios'}</button>
    </div>`;

    if (!d) return `<section class="ksc-card">${head}<div style="color:${S.error ? 'var(--ks-rose-text)' : 'var(--ks-text-muted)'};font-size:13px">${S.error ? '❌ ' + esc(S.error) : 'Cargando servicios y valores de mercado…'}</div></section>`;

    const issues = d.coherence?.issues || [];
    const cfg = d.pricingConfig || {};
    const arsRate = Number(cfg.currencies?.ARS?.rate) || 1180;
    const brlRate = Number(cfg.currencies?.BRL?.rate) || 5.75;
    const cfgVal = (k) => S.cfgDirty[k] ?? (k === 'hybrid' ? cfg.contentCreationMultiplier?.hybrid : cfg[k]);
    const val = (s, k) => S.dirty[s.id]?.[k] ?? s[k];
    const typicalTotal = Number(d.typicalPlan?.totalUSD || 0);
    const typBench = d.typicalPlan?.benchmark || { minUSD: 350, maxUSD: 800, recommendedUSD: 420, note: 'Agencia PyME (1 red, 12 posts + reels + historias): US$ 350–800/mes.' };
    const typPos = posFor(typicalTotal, typBench);
    const typSt = POS_STYLE[typPos.status] || POS_STYLE.unknown;

    const services = d.services || [];
    const filtered = S.cat === 'all' ? services : services.filter(s => s.category === S.cat);

    return `<section class="ksc-card">
      ${head}
      <div class="ksc-hero">
        <div>
          <small>Plan mensual típico (12 posts · 4 reels · 2 hist./día)</small>
          <strong>US$ ${fmt(typicalTotal)}<span style="font-size:13px;font-weight:500;color:var(--ks-text-muted)">/mes</span></strong>
          <div class="ksc-conv">≈ ARS $${fmt(typicalTotal * arsRate)} · R$ ${fmt(typicalTotal * brlRate)}</div>
        </div>
        <div>
          <small>Referencia de mercado (AR/LATAM)</small>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:3px">
            <strong style="font-size:18px">US$ ${fmt(typBench.minUSD)} – ${fmt(typBench.maxUSD)}</strong>
            <span class="ksc-pill" style="background:${typSt.bg};color:${typSt.fg}">${typSt.icon} ${esc(typPos.label)}</span>
          </div>
          <div class="ksc-conv" style="margin-top:4px">${esc(typBench.note)}</div>
        </div>
      </div>

      ${issues.length ? `<div style="padding:10px 12px;border-radius:12px;background:rgba(251,113,133,.1);border:1px solid rgba(251,113,133,.35);color:var(--ks-rose-text);font-size:12.5px;display:flex;flex-direction:column;gap:4px">${issues.map(i => `<span>⚠️ ${esc(i.message)}</span>`).join('')}</div>` : '<div style="color:var(--ks-green-text);font-size:12.5px">✅ Los precios son coherentes entre sí.</div>'}

      <details style="border-radius:12px;background:var(--ks-navy);padding:12px 14px;border:1px solid rgba(var(--ks-ink-rgb),.08)">
        <summary style="cursor:pointer;font-weight:700;font-size:13px;color:var(--ks-text)">🧮 Configurar fórmula del plan mensual (armador de la web)</summary>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:12px;margin-top:12px">
          ${PRICE_FIELDS.map(([k, l]) => `<label style="font-size:12px;color:var(--ks-text-soft);display:flex;flex-direction:column;gap:4px">${esc(l)}<input type="number" min="0" step="1" data-cfg="${k}" value="${esc(cfgVal(k) ?? '')}" class="ksc-input" style="width:100%"></label>`).join('')}
        </div>
      </details>

      <div class="ksc-tabs">
        ${Object.entries(CATS).filter(([k]) => k === 'all' || services.some(s => s.category === k)).map(([k, lbl]) => {
          const cnt = k === 'all' ? services.length : services.filter(s => s.category === k).length;
          return `<button type="button" class="ksc-tab ${S.cat === k ? 'is-active' : ''}" data-ca="cat" data-cat="${k}">${esc(lbl)} (${cnt})</button>`;
        }).join('')}
      </div>

      <div class="ksc-grid">
        ${filtered.map(s => {
          const curPrice = Number(val(s, 'priceUSD')) || 0;
          const vis = val(s, 'visible');
          const warn = issues.some(i => i.id === s.id);
          const bench = s.benchmark || null;
          const pos = posFor(curPrice, bench);
          const pst = POS_STYLE[pos.status] || POS_STYLE.unknown;
          return `<article class="ksc-item ${warn ? 'is-warn' : ''}">
            <div class="ksc-item-top">
              <div>
                <div class="ksc-item-title">${esc(s.title)}</div>
                <div style="font-size:11px;color:var(--ks-text-muted);margin-top:2px">${esc(CATS[s.category] || s.category)} · ${s.billingType === 'monthly' ? 'Mensual' : 'Pago único'}</div>
              </div>
              <span class="ksc-pill" style="background:${pst.bg};color:${pst.fg}">${pst.icon} ${esc(pos.label)}</span>
            </div>
            <div class="ksc-price-row">
              <span style="font-size:12.5px;color:var(--ks-text-muted)">US$</span>
              <input type="number" min="0" step="1" data-price="${esc(s.id)}" value="${esc(curPrice)}" class="ksc-input" aria-label="Precio en dólares de ${esc(s.title)}">
              <span class="ksc-conv">ARS $${fmt(curPrice * arsRate)} · R$ ${fmt(curPrice * brlRate)}</span>
            </div>
            ${bench ? `<div class="ksc-market">
              <div class="ksc-market-top">
                <span>Mercado: <b>US$ ${fmt(bench.minUSD)}–${fmt(bench.maxUSD)}</b></span>
                ${curPrice !== bench.recommendedUSD ? `<button type="button" class="ksc-suggest" data-ca="suggest" data-id="${esc(s.id)}" data-val="${bench.recommendedUSD}">Usar sugerido (US$ ${bench.recommendedUSD})</button>` : '<span style="color:#6ee7b7;font-weight:700">✓ En sugerido</span>'}
              </div>
              <span style="color:var(--ks-text-muted)">${esc(bench.note)}</span>
            </div>` : ''}
            <div class="ksc-foot">
              <label style="display:flex;align-items:center;gap:6px;cursor:pointer;color:${vis ? 'var(--ks-green-text)' : 'var(--ks-text-muted)'}">
                <input type="checkbox" switch data-vis="${esc(s.id)}" ${vis ? 'checked' : ''} style="accent-color:#34d399;width:16px;height:16px">
                ${vis ? 'Visible en la web' : 'Oculto en la web'}
              </label>
              ${s.deliveryDays ? `<span style="font-size:11px;color:var(--ks-text-muted)">${esc(s.deliveryDays)}</span>` : ''}
            </div>
          </article>`;
        }).join('')}
      </div>
    </section>`;
  }

  function paint() { if (S.mount?.isConnected) S.mount.innerHTML = render(); }

  function onClick(e) {
    const el = e.target.closest('[data-ca]');
    if (!el || !S.mount?.contains(el)) return;
    if (el.dataset.ca === 'reload') load();
    else if (el.dataset.ca === 'syncCloud') syncLocalToCloud();
    else if (el.dataset.ca === 'save') save();
    else if (el.dataset.ca === 'cat') { S.cat = el.dataset.cat; paint(); }
    else if (el.dataset.ca === 'suggest') {
      (S.dirty[el.dataset.id] ||= {}).priceUSD = Number(el.dataset.val);
      paint();
    }
  }
  function onInput(e) {
    const t = e.target;
    if (!S.mount?.contains(t)) return;
    if (t.dataset.price) {
      (S.dirty[t.dataset.price] ||= {}).priceUSD = t.value;
      const saveBtn = S.mount.querySelector('[data-ca="save"]');
      if (saveBtn) { const c = Object.keys(S.dirty).length + Object.keys(S.cfgDirty).length; saveBtn.disabled = !c; saveBtn.textContent = c ? `Guardar cambios (${c})` : 'Guardar cambios'; }
    } else if (t.dataset.vis) { (S.dirty[t.dataset.vis] ||= {}).visible = t.checked; paint(); }
    else if (t.dataset.cfg) S.cfgDirty[t.dataset.cfg] = t.value;
  }

  function mount(el) {
    if (!el) return;
    injectStyles();
    S.mount = el;
    if (!el.dataset.caBound) { el.dataset.caBound = '1'; el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onInput); }
    paint();
    if (!S.data && !S.loading) load();
  }
  window.KSCatalog = { mount, reload: load };
  if (document.getElementById('ksCatalogMount')) mount(document.getElementById('ksCatalogMount'));
})();
