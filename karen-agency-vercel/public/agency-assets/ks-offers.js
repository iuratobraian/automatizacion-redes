/* ks-offers.js — Beneficios de la web pública, todo en un solo lugar para poder ajustarlos.
 *  - PREPAY: pagar 1, 3, 6 o 12 meses de los servicios mensuales (el descuento lo vuelve a calcular el servidor).
 *  - welcomeBonus(): regalo "por elegirnos" según lo que se compra (popup al llegar al pago).
 *  - prepayPerks(): beneficios extra por pagar varios meses, según el servicio.
 *  - FREE_DOMAIN: dominio propio de regalo con la tienda online o la landing page.
 * Expone window.KSOffers.
 */
(function () {
  'use strict';

  // Tiene que coincidir con PREPAY_DISCOUNTS de los dos servidores.
  const PREPAY = [
    { months: 1, discountPct: 0, label: '1 mes', tag: '' },
    { months: 3, discountPct: 5, label: '3 meses', tag: '-5%' },
    { months: 6, discountPct: 10, label: '6 meses', tag: '-10% + bonus' },
    { months: 12, discountPct: 15, label: 'Anual (12 meses)', tag: '-15% + bonus máximo' }
  ];

  const FREE_DOMAIN = 'Dominio propio de regalo (tumarca.com), incluido en tu pago';
  const DOMAIN_NEEDS = ['migrar', 'tienda', 'landing'];

  // Regalo de bienvenida por servicio elegido (clave = necesidad del asistente).
  const WELCOME = {
    cm: '1 reel extra de bienvenida en tu primer mes + auditoría completa de tu perfil',
    migrar: '30 días de soporte y ajustes sin cargo después de la mudanza',
    tienda: '30 días de soporte y ajustes sin cargo después de la entrega',
    landing: '1 sección extra en tu landing sin costo',
    ads: '3 diseños de anuncio listos para tu primera campaña',
    maps: 'Optimización de hasta 10 fotos de tu local en Google',
    admin: '1 banner promocional extra en tu primer mes',
    sistema: '30 días de ajustes sin cargo después de la entrega'
  };
  const COMBO_GIFT = 'Kit de 5 plantillas de historias con tu marca (por contratar más de un servicio)';

  // Beneficios por pagar varios meses (solo servicios mensuales).
  const PERKS = {
    cm: { 6: '+2 reels por mes de regalo', 12: '+4 reels por mes de regalo + reunión de estrategia cada 3 meses' },
    admin: { 6: '+1 banner promocional por mes', 12: '+2 banners por mes + revisión SEO cada 3 meses' },
    maps: { 6: 'Informe mensual de búsquedas y llamadas', 12: 'Informe mensual + respuesta prioritaria a reseñas (24 h)' }
  };

  function prepayTerm(months) {
    return PREPAY.find(p => p.months === Number(months)) || PREPAY[0];
  }

  /** Total a pagar hoy por `months` meses de un monto mensual (mismo redondeo que el servidor). */
  function prepayTotal(monthlyUSD, months) {
    const t = prepayTerm(months);
    const gross = Math.round((Number(monthlyUSD) || 0) * t.months);
    const discountUSD = Math.round(gross * t.discountPct / 100);
    return { months: t.months, discountPct: t.discountPct, grossUSD: gross, discountUSD, totalUSD: gross - discountUSD };
  }

  /** Regalos de bienvenida para lo elegido (lista de textos). */
  function welcomeBonus(needKeys = []) {
    const keys = needKeys.filter(k => WELCOME[k]);
    const gifts = keys.map(k => WELCOME[k]);
    if (keys.some(k => DOMAIN_NEEDS.includes(k))) gifts.push(FREE_DOMAIN);
    if (keys.length > 1) gifts.push(COMBO_GIFT);
    return gifts;
  }

  /** Beneficios por pagar varios meses, para las necesidades mensuales elegidas. */
  function prepayPerks(needKeys = [], months = 1) {
    const m = Number(months) >= 12 ? 12 : Number(months) >= 6 ? 6 : 0;
    if (!m) return [];
    return needKeys.filter(k => PERKS[k]).map(k => PERKS[k][m]);
  }

  window.KSOffers = { PREPAY, FREE_DOMAIN, DOMAIN_NEEDS, WELCOME, PERKS, COMBO_GIFT, prepayTerm, prepayTotal, welcomeBonus, prepayPerks };
})();
