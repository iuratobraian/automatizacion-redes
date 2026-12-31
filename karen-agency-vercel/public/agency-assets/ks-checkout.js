/* ks-checkout.js — Compra desde la web pública (portada y landings por sector).
 * Un pedido puede llevar el plan mensual de redes y varios servicios juntos:
 *  - el plan crea el Panel Cliente con POST /api/agency/quotes (necesita contraseña);
 *  - cada servicio se registra con POST /api/agency/one-time-orders (el precio lo pone el servidor);
 *  - el comprobante (si ya pagó) va una sola vez y los demás pedidos lo referencian por el número de pedido.
 * Expone window.KSCheckout = { loadCatalog, quotePlan, submit, readReceipt, money }.
 */
(function () {
  'use strict';

  // Referido: www.../?ref=CODIGO queda guardado 60 días para mandarlo en el alta del plan.
  try {
    const refCode = String(new URLSearchParams(location.search || '').get('ref') || '')
      .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (refCode) localStorage.setItem('ks_ref', JSON.stringify({ code: refCode, at: Date.now() }));
  } catch { /* sin almacenamiento */ }

  function referralCode() {
    try {
      const raw = JSON.parse(localStorage.getItem('ks_ref') || 'null');
      const at = Number(raw?.at);
      if (!raw?.code || !Number.isFinite(at) || Date.now() - at > 60 * 24 * 60 * 60 * 1000) return '';
      return String(raw.code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    } catch { return ''; }
  }

  async function post(path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const resp = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) });
    let data = {};
    try { data = await resp.json(); } catch { /* respuesta vacía */ }
    if (!resp.ok || !data.success) throw new Error(data.error || 'No pudimos registrar el pedido. Intentá nuevamente.');
    return data;
  }

  let catalogPromise = null;
  /** Servicios visibles en la web + tarifas del plan de redes. Cacheado por página. */
  function loadCatalog() {
    if (!catalogPromise) {
      catalogPromise = fetch('/api/agency/pricing-config')
        .then(r => r.json())
        .then(res => ({
          services: (Array.isArray(res?.services) ? res.services : []).filter(s => s && s.visible !== false),
          config: res?.config || null
        }))
        .catch(() => ({ services: [], config: null }));
    }
    return catalogPromise;
  }

  /** Precio mensual del plan de redes calculado por el servidor. */
  async function quotePlan(params) {
    const res = await post('/api/agency/quotes/calculate', params);
    return res.pricing;
  }

  const money = n => `US$ ${Math.round(Number(n) || 0).toLocaleString('es-AR')}`;

  /** Lee una imagen de comprobante y la achica a JPEG (máx. 1200 px de ancho). */
  function readReceipt(file) {
    return new Promise((resolve, reject) => {
      if (!file || !String(file.type || '').startsWith('image/')) return reject(new Error('El comprobante tiene que ser una imagen.'));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No pudimos leer la imagen.'));
      reader.onload = () => {
        const im = new Image();
        im.onerror = () => reject(new Error('No pudimos leer la imagen.'));
        im.onload = () => {
          const scale = im.width > 1200 ? 1200 / im.width : 1;
          const c = document.createElement('canvas');
          c.width = Math.round(im.width * scale);
          c.height = Math.round(im.height * scale);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          resolve({ image: c.toDataURL('image/jpeg', 0.82), filename: file.name || `comprobante_${Date.now()}.jpg` });
        };
        im.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

  /**
   * Registra el pedido completo.
   * order = {
   *   contact: { name, businessName, email, igHandle, niche, password? },
   *   payment: { method, reference, receiptImage, receiptFilename },
   *   plan: null | { params, goal, notes, monthlyUSD },
   *   services: [{ id, title, notes, scope, monthly }],
   *   billingMonths: 1 | 3 | 6 | 12 (meses que se pagan juntos de lo mensual; el descuento lo calcula el servidor),
   *   summary: 'texto con las respuestas del asistente'
   * }
   * Devuelve { orderId, token, client, pricing, orders, failed }.
   */
  async function submit(order) {
    const { contact = {}, payment = {}, plan = null, services = [], summary = '', billingMonths = 1 } = order || {};
    if (!plan && !services.length) throw new Error('Elegí al menos un servicio.');
    if (!contact.businessName || !contact.email) throw new Error('Completá el nombre de tu marca y tu email.');
    if (plan && String(contact.password || '').length < 12) throw new Error('Creá una contraseña de al menos 12 caracteres para tu Panel Cliente.');

    const orderId = `KS-${Date.now().toString(36).toUpperCase()}`;
    const hasProof = Boolean(payment.receiptImage || String(payment.reference || '').trim());
    const proofRef = hasProof ? `Comprobante en el pedido ${orderId}` : '';
    const allTitles = [plan ? 'Gestión de redes (plan mensual)' : '', ...services.map(s => s.title)].filter(Boolean);
    const comboNote = allTitles.length > 1 ? ` · Pedido combinado: ${allTitles.join(' + ')}` : '';
    const out = { orderId, token: '', client: null, pricing: null, orders: [], failed: [] };
    let proofUsed = false;

    if (plan) {
      const res = await post('/api/agency/quotes', {
        name: contact.name, businessName: contact.businessName, email: contact.email,
        igHandle: contact.igHandle, niche: contact.niche, password: contact.password,
        primaryGoal: plan.goal || '', acceptImmediately: true,
        referralCode: referralCode(),
        accessNotes: clip(`Pedido ${orderId}${comboNote}. ${plan.notes || ''} ${summary}`, 1000),
        plan: { ...plan.params, billingMonths, includeWebBundle: Boolean(plan.params?.includeWebBundle || services.length) }
      });
      out.token = res.token;
      out.client = res.client;
      out.pricing = res.pricing;
      try { localStorage.setItem('karen_client_token', res.token); } catch { /* sin almacenamiento */ }
      if (hasProof) {
        try {
          await post('/api/agency/client/payment-proof', {
            method: payment.method || 'transfer', amountUSD: res.pricing?.prepay?.totalUSD ?? res.pricing?.totalUSD,
            reference: clip(payment.reference, 200) || `Pedido ${orderId}`,
            receiptImage: payment.receiptImage || '', receiptFilename: payment.receiptFilename || '',
            notes: clip(`Pedido ${orderId}${comboNote}`, 300)
          }, res.token);
          proofUsed = true;
        } catch (err) {
          out.failed.push({ title: 'Comprobante del plan mensual', error: err.message });
        }
      }
    }

    for (const s of services) {
      const carriesProof = hasProof && !proofUsed;
      try {
        const res = await post('/api/agency/one-time-orders', {
          serviceId: s.id, name: contact.name, businessName: contact.businessName, email: contact.email,
          igHandle: contact.igHandle, paymentMethod: payment.method || 'mercadopago',
          reference: carriesProof ? clip(payment.reference, 200) : proofRef,
          receiptImage: carriesProof ? (payment.receiptImage || '') : '',
          receiptFilename: carriesProof ? (payment.receiptFilename || '') : '',
          automationScope: clip(s.scope, 300),
          ...(s.monthly ? { billingMonths } : {}),
          notes: clip(`[Pedido ${orderId}${comboNote}] ${s.notes || ''}${contact.niche ? ` · Rubro: ${contact.niche}` : ''}`, 800)
        });
        if (carriesProof) proofUsed = true;
        out.orders.push(res.order);
      } catch (err) {
        out.failed.push({ title: s.title, error: err.message });
      }
    }
    if (!out.client && !out.orders.length) {
      throw new Error(out.failed[0]?.error || 'No pudimos registrar el pedido. Intentá nuevamente.');
    }
    return out;
  }

  window.KSCheckout = { loadCatalog, quotePlan, submit, readReceipt, money };
})();
