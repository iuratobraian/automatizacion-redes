/* ks-plan-builder.js — Armador interactivo "Diseñemos juntos el plan para tu marca".
 * 1) ¿Qué necesitás? (varios servicios a la vez, distingue tienda nueva / migración / redes / landing...)
 * 2) Unas preguntas por servicio elegido (el plan de redes arranca en el más económico)
 * 3) Resumen con precios en vivo + datos + pago, y compra de todo junto (KSCheckout).
 * Uso: KSPlanBuilder.mount(elemento, { preselect: ['cm'] })
 */
(function () {
  'use strict';

  const NEEDS = [
    { key: 'migrar', emoji: '🔁', title: 'Ya tengo tienda online y me quiero pasar', text: 'Mudamos tu tienda a TiendaCloud y nos ocupamos de la mudanza.', service: 'srv_tiendacloud', excludes: ['tienda'] },
    { key: 'tienda', emoji: '🛍️', title: 'Quiero mi primera tienda online', text: 'Catálogo, carrito, pagos y dominio de regalo, lista para vender.', service: 'srv_tiendacloud', excludes: ['migrar'] },
    { key: 'cm', emoji: '📱', title: 'Que gestionen mis redes (community manager)', text: 'Feed, reels, historias, comentarios y mensajes, todos los meses.', plan: true },
    { key: 'landing', emoji: '🎯', title: 'Necesito una landing page', text: 'Una página que convierte visitas en consultas, turnos o ventas. Dominio de regalo.', service: 'srv_landingpage' },
    { key: 'ads', emoji: '📣', title: 'Publicidad en Meta y Google', text: 'Campañas armadas para llegar a quien ya busca lo que vendés.', service: 'srv_meta_google_ads' },
    { key: 'maps', emoji: '📍', title: 'Aparecer en Google Maps', text: 'Para negocios con local a la calle: perfil, fotos y reseñas.', service: 'srv_google_maps' },
    { key: 'admin', emoji: '🧰', title: 'Que administren mi tienda o web', text: 'Productos, precios, stock, banners y SEO al día, todos los meses.', service: 'srv_store_management' },
    { key: 'sistema', emoji: '⚙️', title: 'Un sistema o herramienta a medida', text: 'WhatsApp, stock, planillas, CRM o reportes para tu operación.', service: 'srv_custom_automation' }
  ];
  const GOALS = ['Generar ventas y consultas diarias', 'Llenar agenda de turnos y reservas', 'Elevar la imagen y autoridad de marca', 'Delegar todo para recuperar mi tiempo'];
  const CHEAPEST = { postsPerMonth: 4, reelsPerMonth: 0, storiesPerDay: 0, communityManagement: false, dmAutomation: false };
  // Planes armados: los mismos que muestran las tarjetas de la portada (mountCards) y los botones del paso 2.
  const PRESETS = {
    // Doble de contenido a precio fijo: deben coincidir con PRICING_CONFIG.packages del servidor.
    esencial: { label: 'Esencial', postsPerMonth: 16, reelsPerMonth: 8, storiesPerDay: 0, communityManagement: false, dmAutomation: false },
    crecimiento: { label: 'Crecimiento', postsPerMonth: 24, reelsPerMonth: 16, storiesPerDay: 2, communityManagement: true, dmAutomation: false },
    full: { label: 'Marca completa', postsPerMonth: 40, reelsPerMonth: 24, storiesPerDay: 4, communityManagement: true, dmAutomation: true }
  };
  // Respaldo si el cálculo del servidor falla: precios de lista por paquete y el desde más barato.
  const FALLBACK_PRICES = { esencial: 252, crecimiento: 426, full: 597 };
  const FALLBACK_PRICES_BY_LABEL = { Esencial: 252, Crecimiento: 426, 'Marca completa': 597 };
  const FALLBACK_CHEAPEST_PRICE = 168;
  function fallbackPlanPrice(plan) {
    for (const [key, preset] of Object.entries(PRESETS)) {
      if (Object.keys(CHEAPEST).every(k => preset[k] === plan?.[k])) return FALLBACK_PRICES[key] ?? FALLBACK_PRICES_BY_LABEL[preset.label] ?? FALLBACK_CHEAPEST_PRICE;
    }
    if (Object.keys(CHEAPEST).every(k => CHEAPEST[k] === plan?.[k])) return FALLBACK_CHEAPEST_PRICE;
    const p = plan || CHEAPEST;
    return 95 + Number(p.postsPerMonth || 0) * 7 + Number(p.reelsPerMonth || 0) * 14 + Number(p.storiesPerDay || 0) * 25 + 45
      + (p.communityManagement ? 65 : 0) + (p.dmAutomation ? 75 : 0);
  }
  const CARDS = {
    esencial: { tag: 'Para empezar', pitch: 'Tus redes activas todo el mes sin que tengas que pensar qué subir.',
      items: ['16 publicaciones de feed', '8 reels editados', 'Textos y hashtags listos', 'Todo el mes planificado y programado'] },
    crecimiento: { tag: 'El más elegido', pitch: 'Más presencia todos los días y alguien cuidando lo que te comentan.',
      items: ['24 publicaciones de feed', '16 reels editados', '2 historias por día', 'Respuesta de comentarios y cuidado del perfil'] },
    full: { tag: 'Delegás todo', pitch: 'Te olvidás de las redes: publicamos, respondemos y te contamos cómo va.',
      items: ['40 publicaciones de feed', '24 reels editados', '4 historias por día', 'Comentarios y mensajes privados atendidos'] }
  };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const opts = list => list.map(v => `<option>${esc(v)}</option>`).join('');

  const DOMAIN_OPTS = ['No, quiero mi dominio de regalo', 'Sí, ya tengo uno (lo conectan)'];
  const domainHtml = key => `
        <label>Dominio (tumarca.com)<select data-q="${key}.dominio">${opts(DOMAIN_OPTS)}</select></label>
        <p class="kb-novedad kb-wide">🌐 <b>NOVEDAD:</b> el dominio propio va de regalo con tu ${key === 'landing' ? 'landing' : 'tienda'}, incluido en el pago.</p>`;

  function detailHtml(key) {
    switch (key) {
      case 'migrar': return `
        <label>¿En qué plataforma está tu tienda hoy?<select data-q="migrar.plataforma">${opts(['Tiendanube', 'Shopify', 'WooCommerce', 'Mercado Shops', 'Empretienda', 'Otra'])}</select></label>
        <label>¿Cuántos productos tenés?<select data-q="migrar.productos">${opts(['Hasta 50', 'De 50 a 300', 'Más de 300'])}</select></label>
        <label class="kb-wide">Link de tu tienda actual<input type="text" data-q="migrar.url" placeholder="https://mitienda.com" /></label>
        ${domainHtml('migrar')}`;
      case 'tienda': return `
        <label>¿Cuántos productos vas a vender?<select data-q="tienda.productos">${opts(['Hasta 50', 'De 50 a 300', 'Más de 300'])}</select></label>
        ${domainHtml('tienda')}`;
      case 'cm': return `
        <div class="kb-wide kb-presets" role="group" aria-label="Planes sugeridos">
          ${Object.entries(PRESETS).map(([k, p]) => `<button type="button" class="kb-preset" data-preset="${k}">${esc(p.label)}</button>`).join('')}
        </div>
        <div class="kb-wide kb-sliders">
          <label>Publicaciones de feed <b data-out="posts"></b><input type="range" class="luxury-range" data-plan="postsPerMonth" min="4" max="40" step="2" value="4" /></label>
          <label>Reels producidos <b data-out="reels"></b><input type="range" class="luxury-range" data-plan="reelsPerMonth" min="0" max="24" step="1" value="0" /></label>
          <label>Historias por día <b data-out="stories"></b><input type="range" class="luxury-range" data-plan="storiesPerDay" min="0" max="5" step="1" value="0" /></label>
        </div>
        <label class="kb-check"><input type="checkbox" data-plan="communityManagement" /> 💬 Gestión de comunidad (comentarios y perfil)</label>
        <label class="kb-check"><input type="checkbox" data-plan="dmAutomation" /> 📩 Seguimiento de mensajes privados</label>
        <label class="kb-wide">¿Cuál es tu prioridad número uno?<select data-q="cm.objetivo">${opts(GOALS)}</select></label>`;
      case 'landing': return `
        <label>¿Para qué la querés?<select data-q="landing.objetivo">${opts(['Recibir turnos o reservas', 'Consultas por WhatsApp', 'Vender un producto o servicio', 'Captar contactos (leads)'])}</select></label>
        ${domainHtml('landing')}`;
      case 'ads': return `
        <label>¿Dónde querés anunciar?<select data-q="ads.plataformas">${opts(['Meta (Instagram y Facebook)', 'Google', 'Ambas'])}</select></label>
        <label>Presupuesto mensual de pauta (lo pagás directo a Meta/Google)<select data-q="ads.presupuesto">${opts(['Menos de US$ 100', 'US$ 100 a 300', 'US$ 300 a 1.000', 'Más de US$ 1.000', 'Todavía no sé'])}</select></label>`;
      case 'maps': return `
        <label class="kb-wide">Dirección de tu local<input type="text" data-q="maps.direccion" placeholder="Calle, número, ciudad" /></label>
        <label class="kb-check kb-wide"><input type="checkbox" data-q="maps.local" /> Tengo un local con dirección abierta al público (requisito de Google)</label>`;
      case 'admin': return `
        <label class="kb-wide">¿Qué tienda o web administramos? (link)<input type="text" data-q="admin.url" placeholder="https://..." /></label>`;
      case 'sistema': return `
        <label class="kb-wide">¿Qué necesitás resolver?<textarea rows="3" data-q="sistema.alcance" placeholder="Ej: avisar por WhatsApp cuando entra un pedido, controlar stock, ordenar contactos..."></textarea></label>`;
      default: return '';
    }
  }

  function mount(root, options = {}) {
    if (!root || !window.KSCheckout) return;
    const C = window.KSCheckout;
    const st = {
      step: 1, picked: new Set(options.preselect || []), services: {}, plan: { ...CHEAPEST }, planPrice: null,
      cheapestPrice: FALLBACK_CHEAPEST_PRICE, receipt: { image: '', filename: '' }, busy: false, months: 1, giftShownFor: ''
    };
    const O = window.KSOffers || null;

    root.innerHTML = `
      <div class="kb">
        <div class="kb-head">
          <div>
            <span class="badge badge-gold">PLANIFICACIÓN A MEDIDA · DEDICACIÓN PLENA</span>
            <h2 class="font-serif kb-title">Diseñemos juntos el plan para tu marca</h2>
            <p class="kb-lead">Elegí todo lo que necesitás, respondé un par de preguntas y contratá todo junto en un solo pedido.</p>
          </div>
          <div class="kb-total" aria-live="polite">
            <span class="kb-total-label">Tu pedido</span>
            <strong class="font-serif tabular" data-out="totalMonthly">—</strong>
            <span class="tabular" data-out="totalOnce"></span>
            <span class="kb-from" data-out="from"></span>
          </div>
        </div>
        <div class="kb-tabs" role="tablist">
          <button type="button" class="wtab" data-step="1">01 · ¿Qué necesitás?</button>
          <button type="button" class="wtab" data-step="2">02 · Detalles</button>
          <button type="button" class="wtab" data-step="3">03 · Resumen y compra</button>
        </div>
        <section class="kb-pane" data-pane="1">
          <div class="kb-needs"></div>
          <div class="kb-nav"><span class="kb-hint" data-out="hint1"></span><button type="button" class="btn btn-primary" data-go="2">Siguiente: detalles →</button></div>
        </section>
        <section class="kb-pane" data-pane="2" hidden>
          <div class="kb-details"></div>
          <div class="kb-nav"><button type="button" class="btn btn-outline" data-go="1">← Cambiar servicios</button><button type="button" class="btn btn-primary" data-go="3">Ver resumen y comprar →</button></div>
        </section>
        <section class="kb-pane" data-pane="3" hidden>
          <div class="kb-sum">
            <div class="kb-card"><span class="badge badge-gold">TU PEDIDO</span><ul class="kb-lines"></ul><div class="kb-bonus" data-out="bonus"></div>
              <div class="kb-months" hidden><span class="kb-months-q">¿Cuántos meses querés pagar de lo mensual?</span><div class="kb-month-opts" role="radiogroup" aria-label="Meses a pagar"></div></div>
              <div class="kb-paytoday"></div>
              <div class="kb-gifts" hidden><span class="badge badge-magenta">🎁 TUS REGALOS</span><ul></ul></div></div>
            <form class="kb-card kb-form" novalidate>
              <div class="kb-grid">
                <label>Tu nombre<input name="name" required placeholder="Ej: Lucía Fernández" /></label>
                <label>Nombre de tu marca<input name="businessName" required placeholder="Ej: Estudio Palermo" /></label>
                <label>Email<input name="email" type="email" required placeholder="vos@tumarca.com" /></label>
                <label>Instagram<input name="igHandle" placeholder="@tumarca" /></label>
                <label>Rubro<input name="niche" placeholder="Estética, moda, gastronomía..." /></label>
                <label data-only="plan">Contraseña de tu Panel Cliente (mín. 12)<input name="password" type="password" minlength="12" autocomplete="new-password" /></label>
                <label>Medio de pago<select name="method"><option value="mercadopago">MercadoPago (link de pago / cuotas)</option><option value="transfer">Transferencia bancaria</option><option value="card">Tarjeta de crédito / débito</option><option value="usdt">Cripto (USDT)</option></select></label>
                <label>N° de comprobante (opcional)<input name="reference" placeholder="Si ya pagaste" /></label>
              </div>
              <div class="kb-proof" tabindex="0" role="button">📋 Si ya pagaste: pegá la captura (Ctrl+V) o tocá para subir el comprobante<input type="file" accept="image/*" hidden /><span data-out="proof"></span></div>
              <p class="kb-note">Sin contratos forzosos. Te confirmamos el pago y empezamos; el plan mensual habilita tu Panel Cliente al instante.</p>
              <div class="kb-error" role="alert" hidden></div>
              <div class="kb-nav"><button type="button" class="btn btn-outline" data-go="2">← Ajustar</button><button type="submit" class="btn btn-primary">Contratar todo junto →</button></div>
            </form>
          </div>
          <div class="kb-done" hidden></div>
        </section>
      </div>`;

    const $ = sel => root.querySelector(sel);
    const $$ = sel => Array.from(root.querySelectorAll(sel));
    const out = (k, v) => { const el = $(`[data-out="${k}"]`); if (el) el.textContent = v; };
    let catalog = { services: [] };
    const srvOf = id => catalog.services.find(s => s.id === id);
    const available = () => NEEDS.filter(n => n.plan || srvOf(n.service));

    function renderNeeds() {
      $('.kb-needs').innerHTML = available().map(n => {
        const s = n.service ? srvOf(n.service) : null;
        const price = n.plan
          ? (st.cheapestPrice ? `desde ${C.money(st.cheapestPrice)}/mes` : 'mensual')
          : `${s.billingType === 'monthly' ? '' : 'pago único · '}${C.money(s.priceUSD)}${s.billingType === 'monthly' ? '/mes' : ''}${n.service === 'srv_custom_automation' ? ' (desde)' : ''}`;
        return `<button type="button" class="kb-need${st.picked.has(n.key) ? ' is-on' : ''}" data-need="${n.key}" aria-pressed="${st.picked.has(n.key)}">
          <span class="kb-need-emoji">${n.emoji}</span><strong>${esc(n.title)}</strong><small>${esc(n.text)}</small><em class="tabular">${esc(price)}</em><span class="kb-tick">${st.picked.has(n.key) ? '✓' : '+'}</span></button>`;
      }).join('');
      out('hint1', st.picked.size ? `${st.picked.size} elegido${st.picked.size > 1 ? 's' : ''} · podés sumar más` : 'Elegí uno o varios');
    }

    function renderDetails() {
      const keys = available().map(n => n.key).filter(k => st.picked.has(k));
      $('.kb-details').innerHTML = keys.map(k => {
        const n = NEEDS.find(x => x.key === k);
        return `<fieldset class="kb-card kb-detail" data-detail="${k}"><legend>${n.emoji} ${esc(n.title)}</legend><div class="kb-grid">${detailHtml(k)}</div></fieldset>`;
      }).join('');
      // restaurar respuestas y plan
      $$('[data-q]').forEach(el => { const v = st.services[el.dataset.q]; if (v !== undefined) { if (el.type === 'checkbox') el.checked = v; else el.value = v; } });
      $$('[data-plan]').forEach(el => { const v = st.plan[el.dataset.plan]; if (el.type === 'checkbox') el.checked = Boolean(v); else el.value = v; });
      syncPlanOutputs();
    }

    function syncPlanOutputs() {
      out('posts', `${st.plan.postsPerMonth} / mes`); out('reels', `${st.plan.reelsPerMonth} / mes`); out('stories', `${st.plan.storiesPerDay} / día`);
      $$('input[type="range"][data-plan]').forEach(el => {
        const pct = ((Number(el.value) - Number(el.min)) / Math.max(1, Number(el.max) - Number(el.min))) * 100;
        el.style.setProperty('--pct', `${pct}%`);
      });
      $$('.kb-preset').forEach(b => {
        const p = PRESETS[b.dataset.preset];
        b.classList.toggle('is-on', Object.keys(CHEAPEST).every(k => p[k] === st.plan[k]));
      });
    }

    // Regalos y meses que quedan anotados en cada pedido (el equipo los ve en el panel)
    function serviceGiftNotes(key, monthly) {
      if (!O) return [];
      const notes = [];
      if (O.WELCOME[key]) notes.push(`Regalo de bienvenida: ${O.WELCOME[key]}`);
      if (O.DOMAIN_NEEDS.includes(key)) notes.push(O.FREE_DOMAIN);
      if (monthly && st.months > 1) {
        notes.push(`Paga ${st.months} meses por adelantado (-${O.prepayTerm(st.months).discountPct}%)`);
        notes.push(...O.prepayPerks([key], st.months).map(t => `Bonus por meses: ${t}`));
      }
      return notes;
    }
    function giftsNow() {
      if (!O) return [];
      return [...O.welcomeBonus(pickedKeys()), ...O.prepayPerks(pickedKeys(), st.months).map(t => `${t} (por pagar ${st.months} meses)`)];
    }

    function pickedServices() {
      return available().filter(n => n.service && st.picked.has(n.key)).map(n => {
        const s = srvOf(n.service);
        const ans = Object.entries(st.services).filter(([k]) => k.startsWith(`${n.key}.`)).map(([k, v]) => `${k.split('.')[1]}: ${v === true ? 'sí' : v}`);
        const kind = n.key === 'migrar' ? 'MIGRACIÓN de tienda existente' : n.key === 'tienda' ? 'Tienda NUEVA (primera tienda)' : '';
        return { id: s.id, title: n.key === 'migrar' ? `${s.title} — migración` : s.title, priceUSD: Number(s.priceUSD) || 0, monthly: s.billingType === 'monthly',
          notes: [kind, ...ans, ...serviceGiftNotes(n.key, s.billingType === 'monthly')].filter(Boolean).join(' · '), scope: n.key === 'sistema' ? st.services['sistema.alcance'] || '' : '' };
      });
    }
    const planParams = () => ({ ...st.plan, contentCreation: 'hybrid', platforms: ['instagram'], includeWebBundle: pickedServices().length > 0, billingMonths: st.months });
    const pickedKeys = () => available().map(n => n.key).filter(k => st.picked.has(k));

    let quoteSeq = 0;
    async function refreshPrices() {
      const seq = ++quoteSeq;
      if (st.picked.has('cm')) {
        try { const p = await C.quotePlan(planParams()); if (seq === quoteSeq) st.planPrice = p; } catch { if (seq === quoteSeq) st.planPrice = { totalUSD: fallbackPlanPrice(st.plan) }; }
      } else st.planPrice = null;
      if (seq !== quoteSeq) return;
      const srv = pickedServices();
      const monthly = srv.filter(s => s.monthly).reduce((a, s) => a + s.priceUSD, 0) + (st.planPrice?.totalUSD || 0);
      const once = srv.filter(s => !s.monthly).reduce((a, s) => a + s.priceUSD, 0);
      out('totalMonthly', monthly ? `${C.money(monthly)}/mes` : (once ? C.money(once) : 'US$ —'));
      out('totalOnce', monthly && once ? `+ ${C.money(once)} pago único` : (once && !monthly ? 'pago único' : ''));
      out('from', st.cheapestPrice ? `Redes desde ${C.money(st.cheapestPrice)}/mes` : '');
      st.totals = { monthly, once };
      renderSummary(srv);
    }

    function renderSummary(srv = pickedServices()) {
      const lines = [];
      if (st.picked.has('cm')) {
        const p = st.plan;
        lines.push(`<li><span>📱 Gestión de redes · ${p.postsPerMonth} feed, ${p.reelsPerMonth} reels, ${p.storiesPerDay} historias/día${p.communityManagement ? ', comunidad' : ''}${p.dmAutomation ? ', mensajes' : ''}</span><b class="tabular">${st.planPrice ? `${C.money(st.planPrice.totalUSD)}/mes` : '—'}</b></li>`);
      }
      srv.forEach(s => lines.push(`<li><span>${esc(s.title)}</span><b class="tabular">${C.money(s.priceUSD)}${s.monthly ? '/mes' : ''}${s.id === 'srv_custom_automation' ? ' (desde)' : ''}</b></li>`));
      $('.kb-lines').innerHTML = lines.join('') || '<li><span>Todavía no elegiste servicios.</span></li>';
      const bonus = st.planPrice?.bundleDiscountUSD > 0;
      out('bonus', bonus ? `🎁 Bonificación combo aplicada: -${C.money(st.planPrice.bundleDiscountUSD)}/mes en tu plan de redes.`
        : (st.picked.has('cm') && !srv.length ? '💡 Sumá web, tienda o publicidad a tu plan de redes y activá hasta 10% de bonificación mensual.' : ''));
      $$('[data-only="plan"]').forEach(el => { el.hidden = !st.picked.has('cm'); });
      renderPayToday(srv);
    }

    // ¿Cuántos meses? + lo que se paga hoy + regalos
    function renderPayToday(srv) {
      if (!O) return;
      const monthlyItems = srv.filter(s => s.monthly);
      const hasMonthly = st.picked.has('cm') || monthlyItems.length > 0;
      const box = $('.kb-months'); box.hidden = !hasMonthly;
      if (!hasMonthly) st.months = 1;
      $('.kb-month-opts').innerHTML = O.PREPAY.map(p => `<button type="button" class="kb-month${p.months === st.months ? ' is-on' : ''}" role="radio" aria-checked="${p.months === st.months}" data-months="${p.months}">
        <strong>${esc(p.label)}</strong>${p.tag ? `<small>${esc(p.tag)}</small>` : '<small>precio de lista</small>'}</button>`).join('');
      // Misma fórmula que el servidor (prepayQuote): plan y cada servicio mensual por separado
      const planPre = st.picked.has('cm') && st.planPrice ? O.prepayTotal(st.planPrice.totalUSD, st.months) : null;
      const srvPre = monthlyItems.map(s => O.prepayTotal(s.priceUSD, st.months));
      const monthlyToday = (planPre?.totalUSD || 0) + srvPre.reduce((a, p) => a + p.totalUSD, 0);
      const saved = (planPre?.discountUSD || 0) + srvPre.reduce((a, p) => a + p.discountUSD, 0);
      const once = st.totals?.once || 0;
      const today = monthlyToday + once;
      $('.kb-paytoday').innerHTML = today ? `<div class="kb-today"><span>Pagás hoy${hasMonthly ? ` (${st.months === 1 ? '1 mes' : `${st.months} meses`}${once ? ' + pagos únicos' : ''})` : ''}</span><b class="tabular">${C.money(today)}</b></div>
        ${saved ? `<p class="kb-saved">Ahorrás ${C.money(saved)} por pagar ${st.months} meses juntos.</p>` : (hasMonthly ? '<p class="kb-saved is-hint">💡 Pagando 6 meses o el año ahorrás hasta 15% y sumás bonus.</p>' : '')}` : '';
      const gifts = giftsNow();
      const g = $('.kb-gifts'); g.hidden = !gifts.length;
      g.querySelector('ul').innerHTML = gifts.map(t => `<li>${esc(t)}</li>`).join('');
    }

    // Popup "por elegirnos te regalamos…" al llegar a los datos de pago
    function showGiftPopup() {
      if (!O || st.step !== 3 || !$('.kb-sum') || $('.kb-sum').hidden) return;
      const sig = `${pickedKeys().join(',')}|${st.months}`;
      const gifts = O.welcomeBonus(pickedKeys());
      if (!gifts.length || st.giftShownFor === sig) return;
      st.giftShownFor = sig;
      const monthlyKeys = pickedKeys().filter(k => O.PERKS[k]);
      const upsell = monthlyKeys.length && st.months < 12
        ? `<p class="kb-gift-up">Y si pagás <b>el año completo</b> sumás <b>-15%</b> y: ${esc(O.prepayPerks(monthlyKeys, 12).join(' · '))}.</p>` : '';
      let dlg = document.getElementById('ksGiftDialog');
      if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'ksGiftDialog'; dlg.className = 'kb-gift-dialog'; document.body.appendChild(dlg); }
      dlg.innerHTML = `<div class="kb-gift-box">
        <div class="kb-gift-emoji" aria-hidden="true">🎁</div>
        <h3 class="font-serif">¡Gracias por elegirnos!</h3>
        <p>Por contratar con Karen Studio te regalamos:</p>
        <ul>${gifts.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
        ${upsell}
        <p class="kb-gift-small">Queda anotado en tu pedido: no tenés que hacer nada más.</p>
        <div class="kb-nav">${upsell ? '<button type="button" class="btn btn-outline" data-gift="year">Quiero el año con bonus</button>' : ''}<button type="button" class="btn btn-primary" data-gift="ok">¡Genial, sigo!</button></div>
      </div>`;
      dlg.onclick = e => {
        const b = e.target.closest('[data-gift]');
        if (e.target === dlg || b) dlg.close();
        if (b?.dataset.gift === 'year') { st.months = 12; st.giftShownFor = `${pickedKeys().join(',')}|12`; refreshPrices(); }
        if (b) $('.kb-form input[name="name"]')?.focus();
      };
      if (dlg.open) return;
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    }

    function go(step, scroll = true) {
      if (step > 1 && !st.picked.size) { showError('Elegí al menos un servicio para seguir.', 1); return; }
      if (step === 3) {
        if (st.picked.has('maps') && !st.services['maps.local']) { go(2); showError('Google Maps requiere un local con dirección abierta al público: confirmalo en Detalles.', 2); return; }
        if (st.picked.has('sistema') && !String(st.services['sistema.alcance'] || '').trim()) { go(2); showError('Contanos brevemente qué sistema necesitás.', 2); return; }
      }
      st.step = step;
      if (step === 2) renderDetails();
      $$('.kb-pane').forEach(p => { p.hidden = Number(p.dataset.pane) !== step; });
      $$('.kb-tabs .wtab').forEach(t => { const n = Number(t.dataset.step); t.classList.toggle('active', n === step); t.classList.toggle('done', n < step); });
      refreshPrices();
      if (scroll) root.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (step === 3) setTimeout(showGiftPopup, 450);
    }
    function showError(msg, step) {
      const box = $('.kb-error');
      if (step === 3 && box) { box.textContent = msg; box.hidden = false; }
      if (typeof window.showToast === 'function') window.showToast(msg); else if (step !== 3) alert(msg);
    }

    root.addEventListener('click', e => {
      const need = e.target.closest('[data-need]');
      if (need) {
        const n = NEEDS.find(x => x.key === need.dataset.need);
        if (st.picked.has(n.key)) st.picked.delete(n.key); else { st.picked.add(n.key); (n.excludes || []).forEach(k => st.picked.delete(k)); }
        renderNeeds(); refreshPrices(); return;
      }
      const preset = e.target.closest('[data-preset]');
      if (preset) { const { label, ...p } = PRESETS[preset.dataset.preset]; Object.assign(st.plan, p); renderDetails(); refreshPrices(); return; }
      const mBtn = e.target.closest('[data-months]');
      if (mBtn) { st.months = Number(mBtn.dataset.months) || 1; refreshPrices(); return; }
      const goBtn = e.target.closest('[data-go]');
      if (goBtn) { go(Number(goBtn.dataset.go)); return; }
      const tab = e.target.closest('.kb-tabs [data-step]');
      if (tab) go(Number(tab.dataset.step));
    });
    root.addEventListener('input', e => {
      const el = e.target;
      if (el.dataset.plan) { st.plan[el.dataset.plan] = el.type === 'checkbox' ? el.checked : Number(el.value); syncPlanOutputs(); refreshPrices(); }
      if (el.dataset.q) st.services[el.dataset.q] = el.type === 'checkbox' ? el.checked : el.value;
    });
    root.addEventListener('change', e => { if (e.target.dataset.q) st.services[e.target.dataset.q] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; });

    // Comprobante: clic o pegar
    const proof = $('.kb-proof'); const fileInp = proof.querySelector('input[type="file"]');
    const takeFile = async f => { try { st.receipt = await C.readReceipt(f); out('proof', ` ✓ ${st.receipt.filename}`); } catch (err) { showError(err.message, 3); } };
    proof.addEventListener('click', () => fileInp.click());
    proof.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInp.click(); } });
    fileInp.addEventListener('change', () => { if (fileInp.files?.[0]) takeFile(fileInp.files[0]); fileInp.value = ''; });
    root.addEventListener('paste', e => { for (const it of e.clipboardData?.items || []) if (it.type?.startsWith('image/')) { e.preventDefault(); takeFile(it.getAsFile()); break; } });

    $('.kb-form').addEventListener('submit', async e => {
      e.preventDefault();
      if (st.busy) return;
      const f = new FormData(e.target); const v = k => String(f.get(k) || '').trim();
      $('.kb-error').hidden = true;
      if (!v('name') || !v('businessName')) return showError('Completá tu nombre y el de tu marca.', 3);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('email'))) return showError('Ingresá un email válido.', 3);
      if (st.picked.has('cm') && String(f.get('password') || '').length < 12) return showError('Creá una contraseña de al menos 12 caracteres para tu Panel Cliente.', 3);
      const btn = e.target.querySelector('[type="submit"]'); st.busy = true; btn.disabled = true; btn.textContent = 'Registrando tu pedido...';
      try {
        const res = await C.submit({
          contact: { name: v('name'), businessName: v('businessName'), email: v('email'), igHandle: v('igHandle'), niche: v('niche'), password: String(f.get('password') || '') },
          payment: { method: v('method'), reference: v('reference'), receiptImage: st.receipt.image, receiptFilename: st.receipt.filename },
          plan: st.picked.has('cm') ? { params: planParams(), goal: st.services['cm.objetivo'] || GOALS[0], notes: [`Origen: ${options.sector || 'portada'}`, ...serviceGiftNotes('cm', true)].join(' · ') } : null,
          services: pickedServices(),
          billingMonths: st.months,
          summary: [`Origen: ${options.sector || 'portada'}`, giftsNow().length ? `Regalos: ${giftsNow().join('; ')}` : ''].filter(Boolean).join(' · ')
        });
        const paid = st.receipt.image || v('reference');
        const done = $('.kb-done');
        done.innerHTML = `<div class="kb-card kb-ok"><strong>✨ ¡Pedido ${esc(res.orderId)} registrado, ${esc(v('name'))}!</strong>
          <p>${paid ? 'Recibimos tu comprobante: lo confirmamos y arrancamos.' : `Te escribimos a <b>${esc(v('email'))}</b> con los datos de pago y los próximos pasos.`}</p>
          ${res.failed.length ? `<p class="kb-warn">No pudimos registrar: ${res.failed.map(x => esc(x.title)).join(', ')}. Escribinos y lo sumamos a mano.</p>` : ''}
          ${res.token ? '<a href="/client" class="btn btn-gold btn-sm">Entrar a mi Panel Cliente →</a>' : ''}</div>`;
        done.hidden = false; $('.kb-sum').hidden = true;
        if (typeof window.showCelebration === 'function') {
          window.showCelebration(`¡Felicitaciones, ${v('name')}!`, 'Recibimos tu pedido. Nuestro equipo te contacta hoy para arrancar.', res.token ? { href: '/client', label: 'Ir a mi Panel Cliente →' } : undefined);
        }
      } catch (err) {
        showError(err.message, 3);
      } finally {
        st.busy = false; btn.disabled = false; btn.textContent = 'Contratar todo junto →';
      }
    });

    C.loadCatalog().then(async cat => {
      catalog = cat;
      try { st.cheapestPrice = (await C.quotePlan({ ...CHEAPEST, contentCreation: 'hybrid', platforms: ['instagram'] })).totalUSD; } catch { st.cheapestPrice = FALLBACK_CHEAPEST_PRICE; }
      renderNeeds();
      go(st.picked.size && options.startAtDetails ? 2 : 1, false);
    });
    renderNeeds();
    $$('.kb-tabs .wtab')[0].classList.add('active');

    // Elegir un plan armado desde afuera (tarjetas de la portada): suma redes, aplica el plan y va a Detalles.
    root._ksChoosePlan = key => {
      if (!PRESETS[key]) return;
      const { label, ...p } = PRESETS[key];
      st.picked.add('cm');
      Object.assign(st.plan, p);
      renderNeeds();
      go(2);
    };
  }

  // Tarjetas de planes armados. El precio lo calcula el servidor con la misma fórmula del armador.
  function mountCards(el, builderRoot) {
    if (!el || !window.KSCheckout) return;
    const C = window.KSCheckout;
    el.innerHTML = Object.entries(PRESETS).map(([k, p]) => {
      const c = CARDS[k];
      return `<article class="ks-pack${k === 'crecimiento' ? ' is-featured' : ''}">
        <span class="ks-pack-tag">${esc(c.tag)}</span>
        <h3 class="font-serif ks-pack-name">${esc(p.label)}</h3>
        <p class="ks-pack-pitch">${esc(c.pitch)}</p>
        <div class="ks-pack-price"><strong class="font-serif tabular" data-pack-price="${k}">…</strong><span>/mes</span></div>
        <p class="ks-pack-save" data-pack-save="${k}" hidden></p>
        <ul class="ks-pack-list">${c.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
        <button type="button" class="btn ${k === 'crecimiento' ? 'btn-primary' : 'btn-outline'} ks-pack-btn" data-pack="${k}">Quiero este plan →</button>
      </article>`;
    }).join('');
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-pack]');
      if (b && builderRoot?._ksChoosePlan) builderRoot._ksChoosePlan(b.dataset.pack);
    });
    Object.entries(PRESETS).forEach(async ([k, { label, ...p }]) => {
      const box = el.querySelector(`[data-pack-price="${k}"]`);
      try {
        const q = await C.quotePlan({ ...p, contentCreation: 'hybrid', platforms: ['instagram'] });
        box.textContent = C.money(q.totalUSD);
        const save = el.querySelector(`[data-pack-save="${k}"]`);
        if (q.packageSavingsUSD > 0 && save) { save.textContent = `Doble de contenido: por separado costaría ${C.money(q.subtotalUSD)}`; save.hidden = false; }
      } catch { box.textContent = C.money(FALLBACK_PRICES[k] ?? FALLBACK_PRICES_BY_LABEL[label] ?? FALLBACK_CHEAPEST_PRICE); }
    });
  }

  window.KSPlanBuilder = { mount, mountCards, NEEDS, PRESETS };
})();
