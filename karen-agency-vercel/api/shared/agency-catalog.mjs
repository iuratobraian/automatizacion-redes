// Servicios y precios de la agencia: qué se muestra en la web, a qué precio y si es coherente.
// Lo usan el puente local y la nube (cada uno guarda sus propios ajustes en db.settings).

// Planes de "panel por cuentas": ocultos en la web hasta que el dueño los active desde el panel.
export const HIDDEN_BY_DEFAULT = new Set(['saas_solo', 'saas_creator', 'saas_studio', 'saas_agency']);
// Cuántas cuentas incluye cada plan de panel (para calcular el precio por cuenta)
export const PLAN_ACCOUNTS = { saas_solo: 1, saas_creator: 3, saas_studio: 5, saas_agency: 10 };
// Un plan de panel no debería costar por cuenta menos que este porcentaje del plan administrado típico
export const MIN_SHARE_OF_MANAGED = 0.12;
// Plan administrado típico (lo que más se vende): 12 posteos, 4 reels, 2 historias por día
export const TYPICAL_PLAN = { postsPerMonth: 12, reelsPerMonth: 4, storiesPerDay: 2, contentCreation: 'hybrid' };

export function isServiceVisible(id, settings = {}) {
  const v = settings?.serviceVisibility?.[id];
  return typeof v === 'boolean' ? v : !HIDDEN_BY_DEFAULT.has(id);
}

/** Agrega `visible` a cada servicio del catálogo efectivo. */
export function withVisibility(catalog = [], settings = {}) {
  return catalog.map(s => ({ ...s, visible: isServiceVisible(s.id, settings) }));
}

/** Lo que ve el público: solo los servicios visibles. */
export function publicServices(catalog = [], settings = {}) {
  return withVisibility(catalog, settings).filter(s => s.visible);
}

/**
 * Aplica cambios de precio/visibilidad que vienen del panel. Devuelve el parche de settings.
 * body.services = { [id]: { priceUSD?, visible? } }. Ignora ids que no existen.
 */
export function applyCatalogUpdate(settings = {}, body = {}, knownIds = []) {
  const known = new Set(knownIds);
  const servicePrices = { ...(settings.servicePrices || {}) };
  const serviceVisibility = { ...(settings.serviceVisibility || {}) };
  const serviceOverrides = { ...(settings.serviceOverrides || {}) };
  const errors = [];
  for (const [id, raw] of Object.entries(body?.services || {})) {
    if (!known.has(id) || !raw || typeof raw !== 'object') continue;
    if (raw.priceUSD !== undefined && raw.priceUSD !== '') {
      const n = Number(raw.priceUSD);
      if (!Number.isFinite(n) || n < 0 || n > 100000) { errors.push(`Precio inválido para ${id}`); continue; }
      const price = Math.round(n * 100) / 100;
      servicePrices[id] = price;
      // En la nube un precio guardado en serviceOverrides gana: se mantiene alineado
      if (serviceOverrides[id] && typeof serviceOverrides[id] === 'object' && serviceOverrides[id].priceUSD !== undefined) {
        serviceOverrides[id] = { ...serviceOverrides[id], priceUSD: price };
      }
    }
    if (typeof raw.visible === 'boolean') serviceVisibility[id] = raw.visible;
  }
  return { patch: { servicePrices, serviceVisibility, serviceOverrides }, errors };
}

/**
 * Revisa que los precios tengan sentido entre sí. `typicalUSD` = precio del plan administrado típico.
 * Devuelve avisos por servicio (vacío si todo está bien).
 */
export function pricingCoherence(catalog = [], typicalUSD = 0) {
  const issues = [];
  const typical = Number(typicalUSD) || 0;
  const floor = Math.round(typical * MIN_SHARE_OF_MANAGED);
  for (const s of catalog) {
    const price = Number(s.priceUSD) || 0;
    const accounts = PLAN_ACCOUNTS[s.id];
    if (accounts) {
      const perAccount = Math.round((price / accounts) * 100) / 100;
      if (typical && perAccount < floor) {
        issues.push({ id: s.id, level: 'alto', message: `${s.title}: US$ ${perAccount} por cuenta es muy poco (el plan administrado típico sale US$ ${typical}/mes; mínimo sugerido US$ ${floor} por cuenta).` });
      }
    }
    if (price <= 0) issues.push({ id: s.id, level: 'alto', message: `${s.title}: no tiene precio.` });
  }
  // Los planes de más cuentas no deberían costar menos que los de menos cuentas
  const plans = catalog.filter(s => PLAN_ACCOUNTS[s.id]).sort((a, b) => PLAN_ACCOUNTS[a.id] - PLAN_ACCOUNTS[b.id]);
  for (let i = 1; i < plans.length; i++) {
    if (Number(plans[i].priceUSD) < Number(plans[i - 1].priceUSD)) {
      issues.push({ id: plans[i].id, level: 'medio', message: `${plans[i].title} cuesta menos que ${plans[i - 1].title}.` });
    }
  }
  return { typicalUSD: typical, minPerAccountUSD: floor, issues };
}
