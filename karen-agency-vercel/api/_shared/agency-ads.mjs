// Publicidad paga por cliente: campañas, resultados cargados (a mano o CSV de Ads Manager),
// métricas (CTR, CPC, CPM, costo por resultado, ROAS, ROI…) y el Asesor de publicidad:
// lee el historial del cliente, lo mezcla con referencias del mercado y recomienda
// qué tipo de anuncio hacer, cuánto invertir y qué retorno esperar.
// Lógica pura (sin servidor): la usan el puente local y la nube.

import crypto from 'crypto';
import { localDay, isBillableClient } from './agency-finance.mjs';

const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const pos = (v) => Math.max(0, num(v));
const r2 = (n) => Math.round(num(n) * 100) / 100;
const div = (a, b) => (b > 0 ? a / b : 0);
const clean = (s, max = 120) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
// Fecha YYYY-MM-DD que existe de verdad (rechaza 2026-99-99 o 31 de febrero)
const isDay = (v) => { const t = String(v ?? ''); if (!DAY_RE.test(t)) return false; const d = new Date(`${t}T12:00:00Z`); return !isNaN(d) && d.toISOString().slice(0, 10) === t; };
const newId = (p) => `${p}_${crypto.randomBytes(6).toString('hex')}`;

// Margen que se supone cuando el cliente no cargó el suyo (conservador para un comercio),
// así siempre se puede calcular ganancia, ROI y máximo rentable. Se muestra como «supuesto».
export const DEFAULT_MARGIN_PCT = 30;
export const marginOf = (settings) => (num(settings?.marginPct) > 0 ? num(settings.marginPct) : DEFAULT_MARGIN_PCT);

export const AD_PLATFORMS = { meta: 'Meta (Instagram + Facebook)', google: 'Google Ads', tiktok: 'TikTok Ads' };
export const AD_STATUS = { activa: 'Activa', pausada: 'Pausada', terminada: 'Terminada', borrador: 'Borrador' };

/**
 * Referencias de partida (Meta Ads, pymes de Argentina/LatAm, en US$). El asesor las corrige
 * con los resultados reales de cada cliente a medida que se cargan.
 *  cpr = costo por resultado · ctr en % · cpm = costo cada mil impresiones
 *  close = qué parte de los resultados termina en venta (si el resultado ya es la venta, 1)
 */
export const AD_OBJECTIVES = {
  mensajes: { label: 'Mensajes a WhatsApp / DM', result: 'conversación', resultPl: 'conversaciones', cpr: 1.1, ctr: 1.3, cpm: 2.6, close: 0.12, sales: true,
    format: 'Reel vertical 9:16 de 10–15 s con oferta clara y botón «Enviar mensaje»', why: 'El comercio local vende por chat: cada conversación es una venta posible y se mide fácil.' },
  leads: { label: 'Formulario de contactos (leads)', result: 'contacto', resultPl: 'contactos', cpr: 2.4, ctr: 1.1, cpm: 3.2, close: 0.07, sales: true,
    format: 'Carrusel o imagen con beneficio + formulario instantáneo de 2–3 preguntas', why: 'Sirve para servicios de ticket alto que necesitan llamar o cotizar.' },
  ventas: { label: 'Ventas en tienda online', result: 'venta', resultPl: 'ventas', cpr: 9, ctr: 1.0, cpm: 4.5, close: 1, sales: true, needsStore: true,
    format: 'Anuncio de catálogo / carrusel de productos con precio y envío', why: 'Con tienda y píxel, Meta optimiza directo a compras.' },
  trafico: { label: 'Visitas al sitio o perfil', result: 'clic', resultPl: 'clics', cpr: 0.14, ctr: 1.0, cpm: 1.6, close: 0.015, sales: true, needsStore: true,
    format: 'Imagen o reel con llamado a «Ver más» hacia la web o la tienda', why: 'Barato para llevar gente, pero convierte menos que mensajes.' },
  alcance: { label: 'Reconocimiento / alcance local', result: 'mil personas', resultPl: 'miles de personas', cpr: 1.4, ctr: 0.6, cpm: 1.4, close: 0, sales: false,
    format: 'Reel de marca o historia en un radio de 3–5 km del local', why: 'Para aperturas, eventos o hacerse conocido en el barrio.' },
  seguidores: { label: 'Seguidores e interacción', result: 'seguidor', resultPl: 'seguidores', cpr: 0.16, ctr: 0.9, cpm: 1.5, close: 0, sales: false,
    format: 'Promocionar el reel que mejor funcionó en orgánico', why: 'Hace crecer la cuenta; no trae ventas directas.' }
};

// Cuánto más caro (o barato) suele ser el resultado según el rubro (1 = promedio)
const INDUSTRY = [
  [/gastro|resto|comida|caf[eé]|bar|pizz|hamburg|helad|panader|delivery/i, 0.8, 'gastronomía'],
  [/est[eé]tica|belleza|u[ñn]as|peluquer|barber|spa|cosm[eé]t|maquill|depil/i, 0.9, 'estética y belleza'],
  [/gym|gimnas|fitness|crossfit|yoga|pilates|entrenad/i, 0.9, 'fitness'],
  [/ropa|indumentaria|moda|calzado|accesorio|joy|boutique|tienda/i, 1.0, 'moda y tiendas'],
  [/salud|odont|dentist|m[eé]dic|cl[ií]nica|kinesi|psic|nutric|veterin/i, 1.25, 'salud'],
  [/educ|curso|academ|idioma|capacita|escuela/i, 1.15, 'educación'],
  [/inmobili|propiedad|bienes ra[ií]ces|alquiler/i, 1.6, 'inmobiliaria'],
  [/auto|moto|taller|concesion/i, 1.35, 'autos y talleres'],
  [/abogad|contad|estudio|consultor|seguro|finanz|trading/i, 1.4, 'servicios profesionales'],
  [/turismo|hotel|viaje|caba[ñn]a|hosped/i, 1.2, 'turismo']
];
export function industryFactor(client) {
  const txt = [client?.industry, client?.rubro, client?.category, client?.businessType, client?.niche, client?.businessName].filter(Boolean).join(' ');
  for (const [re, f, label] of INDUSTRY) if (re.test(txt)) return { factor: f, label };
  return { factor: 1, label: 'general' };
}

// ── Datos ────────────────────────────────────────────────────────────────────
export function ensureAds(client) {
  if (!client.ads || typeof client.ads !== 'object') client.ads = {};
  if (!Array.isArray(client.ads.campaigns)) client.ads.campaigns = [];
  if (!client.ads.settings || typeof client.ads.settings !== 'object') client.ads.settings = {};
  return client.ads;
}

/** Datos del negocio que usa el asesor (ticket, cierre, margen, tope de inversión). */
export function updateAdSettings(client, input = {}) {
  const ads = ensureAds(client);
  const s = { ...ads.settings };
  const setNum = (k, max) => { if (input[k] === undefined) return; if (input[k] === '' || input[k] === null) { delete s[k]; return; } const v = num(input[k]); if (v < 0 || v > max) throw new Error(`Valor fuera de rango: ${k}`); s[k] = r2(v); };
  setNum('avgTicketUSD', 1e6); setNum('closeRatePct', 100); setNum('marginPct', 100); setNum('monthlyBudgetUSD', 1e6);
  if (input.goal !== undefined) s.goal = AD_OBJECTIVES[input.goal] ? input.goal : '';
  if (input.hasStore !== undefined) s.hasStore = input.hasStore === true || input.hasStore === 'true' || input.hasStore === 'on';
  if (input.notes !== undefined) s.notes = clean(input.notes, 400);
  s.updatedAt = new Date().toISOString();
  ads.settings = s;
  return s;
}

export function upsertCampaign(client, input = {}, { now = Date.now() } = {}) {
  const ads = ensureAds(client);
  const name = clean(input.name);
  const prev = input.id ? ads.campaigns.find(c => c.id === input.id) : null;
  if (input.id && !prev) throw new Error('Campaña no encontrada');
  if (!prev && !name) throw new Error('Poné un nombre a la campaña');
  const budget = input.dailyBudgetUSD === undefined || input.dailyBudgetUSD === '' ? null : num(input.dailyBudgetUSD);
  if (budget !== null && (budget < 0 || budget > 1e5)) throw new Error('Presupuesto diario fuera de rango');
  for (const k of ['startDate', 'endDate']) if (input[k] && !isDay(input[k])) throw new Error('Fecha inválida');
  const sd = input.startDate !== undefined ? input.startDate : prev?.startDate, ed = input.endDate !== undefined ? input.endDate : prev?.endDate;
  if (sd && ed && ed < sd) throw new Error('La fecha de fin es anterior al inicio');
  const c = prev || { id: newId('adc'), createdAt: new Date(now).toISOString(), results: [] };
  if (name) c.name = name;
  if (input.platform !== undefined) c.platform = AD_PLATFORMS[input.platform] ? input.platform : 'meta';
  if (input.objective !== undefined) c.objective = AD_OBJECTIVES[input.objective] ? input.objective : 'mensajes';
  if (input.status !== undefined) c.status = AD_STATUS[input.status] ? input.status : 'activa';
  for (const k of ['startDate', 'endDate']) if (input[k] !== undefined) c[k] = isDay(input[k]) ? String(input[k]) : '';
  if (budget !== null) c.dailyBudgetUSD = r2(budget);
  if (input.audience !== undefined) c.audience = clean(input.audience, 240);
  if (input.creative !== undefined) c.creative = clean(input.creative, 240);
  if (input.notes !== undefined) c.notes = clean(input.notes, 400);
  c.platform ||= 'meta'; c.objective ||= 'mensajes'; c.status ||= 'activa';
  c.updatedAt = new Date(now).toISOString();
  if (!prev) ads.campaigns.unshift(c);
  return c;
}

export function deleteCampaign(client, campaignId) {
  const ads = ensureAds(client);
  const i = ads.campaigns.findIndex(c => c.id === campaignId);
  if (i < 0) throw new Error('Campaña no encontrada');
  // Si venía de Meta Ads, que la sincronización no la vuelva a traer
  if (ads.campaigns[i].metaCampaignId) { (ads.ignoredMetaIds ||= []).push(ads.campaigns[i].metaCampaignId); ads.ignoredMetaIds = ads.ignoredMetaIds.slice(-2000); }
  ads.campaigns.splice(i, 1);
  (ads.deletedIds ||= []).push(campaignId);
  if (ads.deletedIds.length > 5000) ads.deletedIds = ads.deletedIds.slice(-5000);
}

const RESULT_FIELDS = ['spendUSD', 'impressions', 'reach', 'clicks', 'results', 'sales', 'revenueUSD'];
/** Carga un período de resultados (lo que dice Ads Manager entre dos fechas). */
export function addCampaignResult(client, campaignId, input = {}, { now = Date.now() } = {}) {
  const c = ensureAds(client).campaigns.find(x => x.id === campaignId);
  if (!c) throw new Error('Campaña no encontrada');
  for (const k of ['from', 'to']) if (input[k] && !isDay(input[k])) throw new Error('Fecha inválida (usá AAAA-MM-DD)');
  const to = input.to ? String(input.to) : localDay(now);
  const from = input.from ? String(input.from) : to;
  if (from > to) throw new Error('La fecha «desde» es posterior a «hasta»');
  const e = { id: newId('adr'), from, to, createdAt: new Date(now).toISOString() };
  for (const k of RESULT_FIELDS) e[k] = k.endsWith('USD') ? r2(pos(input[k])) : Math.round(pos(input[k]));
  if (!e.spendUSD && !e.impressions && !e.clicks && !e.results && !e.sales && !e.revenueUSD) throw new Error('Cargá al menos la inversión, algún resultado o las ventas');
  if (e.reach > e.impressions && e.impressions) e.reach = e.impressions;
  // En campañas de ventas el resultado ya es la compra
  if (c.objective === 'ventas' && !e.sales && e.results) e.sales = e.results;
  (c.results ||= []).unshift(e);
  // El más reciente por fecha primero (el diagnóstico mira results[0])
  c.results.sort((x, y) => String(y.to || '').localeCompare(String(x.to || '')) || String(y.createdAt || '').localeCompare(String(x.createdAt || '')));
  c.updatedAt = e.createdAt;
  return e;
}

export function deleteCampaignResult(client, campaignId, resultId) {
  const c = ensureAds(client).campaigns.find(x => x.id === campaignId);
  if (!c) throw new Error('Campaña no encontrada');
  const before = (c.results || []).length;
  c.results = (c.results || []).filter(r => r.id !== resultId);
  if (c.results.length === before) throw new Error('Resultado no encontrado');
  (c.deletedResultIds ||= []).push(resultId);
  if (c.deletedResultIds.length > 5000) c.deletedResultIds = c.deletedResultIds.slice(-5000);
}

// ── Métricas ─────────────────────────────────────────────────────────────────
/** Suma resultados y calcula todas las métricas (margen en % para la ganancia). */
export function adMetrics(results = [], settings = {}) {
  const t = Object.fromEntries(RESULT_FIELDS.map(k => [k, 0]));
  for (const r of results) for (const k of RESULT_FIELDS) t[k] += pos(r?.[k]);
  // Sin margen cargado se usa el margen mínimo supuesto (DEFAULT_MARGIN_PCT)
  const grossProfit = t.revenueUSD * marginOf(settings) / 100;
  return {
    spendUSD: r2(t.spendUSD), impressions: Math.round(t.impressions), reach: Math.round(t.reach), clicks: Math.round(t.clicks),
    results: Math.round(t.results), sales: Math.round(t.sales), revenueUSD: r2(t.revenueUSD),
    ctr: r2(div(t.clicks, t.impressions) * 100),
    cpc: r2(div(t.spendUSD, t.clicks)),
    cpm: r2(div(t.spendUSD, t.impressions) * 1000),
    frequency: r2(div(t.impressions, t.reach)),
    cpr: r2(div(t.spendUSD, t.results)),
    resultRate: r2(div(t.results, t.clicks) * 100),
    closeRate: r2(div(t.sales, t.results) * 100),
    cpa: r2(div(t.spendUSD, t.sales)),
    roas: r2(div(t.revenueUSD, t.spendUSD)),
    profitUSD: grossProfit === null ? null : r2(grossProfit - t.spendUSD),
    roi: grossProfit === null ? null : r2(div(grossProfit - t.spendUSD, t.spendUSD) * 100)
  };
}
const inMonth = (r, month) => !month || month === 'all' || String(r.to || r.from || '').slice(0, 7) === month;

// ── Asesor de publicidad ─────────────────────────────────────────────────────
const PRIOR = 12; // cuántos «resultados de referencia» pesa el mercado frente al historial propio

/** Costo por resultado esperado para un objetivo: referencia del rubro corregida con lo real. */
function learnedCpr(objective, factor, campaigns) {
  const ref = AD_OBJECTIVES[objective].cpr * factor;
  const own = campaigns.filter(c => c.objective === objective).flatMap(c => c.results || []);
  const m = adMetrics(own);
  const est = m.results > 0 || m.spendUSD > 0 ? (m.spendUSD + PRIOR * ref) / (m.results + PRIOR) : ref;
  return { cpr: r2(est), ref: r2(ref), ownResults: m.results, ownSpend: m.spendUSD, learned: m.results >= 5 };
}
function learnedClose(objective, settings, campaigns) {
  const own = adMetrics(campaigns.filter(c => c.objective === objective).flatMap(c => c.results || []));
  const base = objective === 'ventas' ? 1 : (num(settings.closeRatePct) > 0 ? num(settings.closeRatePct) / 100 : AD_OBJECTIVES[objective].close);
  if (objective === 'ventas' || own.results < 10 || !own.sales) return base;
  return (own.sales + 10 * base) / (own.results + 10);
}

function project(budget, cpr, close, ticket, marginPct) {
  const results = div(budget, cpr);
  const sales = results * close;
  const revenue = sales * ticket;
  const profit = revenue * marginPct / 100 - budget;
  return { budgetUSD: r2(budget), results: Math.round(results), sales: r2(sales), revenueUSD: r2(revenue), roas: r2(div(revenue, budget)), profitUSD: profit === null ? null : r2(profit), roi: profit === null ? null : r2(div(profit, budget) * 100), cpr: r2(cpr) };
}

/** Diagnóstico de una campaña con su último período y su total. */
export function diagnoseCampaign(c, settings = {}, factor = 1) {
  const obj = AD_OBJECTIVES[c.objective] || AD_OBJECTIVES.mensajes;
  const tips = [];
  const res = c.results || [];
  if (!res.length) return c.status === 'activa' ? [{ level: 'info', text: 'Todavía no cargaste resultados: cargá lo que muestra Ads Manager para que el asesor la evalúe.' }] : [];
  const last = adMetrics(res.slice(0, 1), settings);
  const all = adMetrics(res, settings);
  const ref = obj.cpr * factor;
  const ticket = num(settings.avgTicketUSD), margin = marginOf(settings);
  // Cierre real de la campaña si ya hay ventas cargadas; si no, el del negocio o la referencia
  const close = c.objective === 'ventas' ? 1 : all.sales > 0 && all.results >= 10 ? all.sales / all.results : (num(settings.closeRatePct) / 100 || obj.close);
  const maxCpr = ticket > 0 && margin > 0 && obj.sales ? ticket * (margin / 100) * close : 0;
  if (last.impressions >= 1000 && last.clicks > 0 && last.ctr < obj.ctr * 0.6) tips.push({ level: 'warn', text: `CTR bajo (${last.ctr}% vs ~${obj.ctr}% esperado): el anuncio no frena el scroll. Cambiá el gancho de los primeros 2 segundos o la imagen.` });
  if (last.frequency >= 3.5) tips.push({ level: 'warn', text: `Frecuencia ${last.frequency}: la misma gente ve el anuncio demasiadas veces. Renová el creativo o ampliá el público.` });
  if (last.cpm > obj.cpm * factor * 1.8 && last.impressions >= 1000) tips.push({ level: 'warn', text: `CPM caro (US$ ${last.cpm}): público muy chico o muy competido. Probá un público más amplio o Advantage+.` });
  if (all.spendUSD >= ref * 8 && !all.results) tips.push({ level: 'bad', text: `Invertiste US$ ${all.spendUSD} sin resultados: pausala y revisá objetivo, público y botón.` });
  if (all.results >= 5 && maxCpr > 0 && all.cpr > maxCpr) tips.push({ level: 'bad', text: `Cada ${obj.result} cuesta US$ ${all.cpr} y el máximo rentable es US$ ${r2(maxCpr)}: no paga. Bajá el costo (creativo/público) o subí ticket/cierre.` });
  else if (all.results >= 5 && all.cpr > ref * 1.5) tips.push({ level: 'warn', text: `Costo por ${obj.result} (US$ ${all.cpr}) bastante arriba de la referencia (US$ ${r2(ref)}).` });
  if (all.revenueUSD > 0 && all.roas >= 3) tips.push({ level: 'good', text: `ROAS ${all.roas}x: funciona. Escalá de a 20% cada 3–4 días para no reiniciar el aprendizaje.` });
  else if (all.results >= 5 && all.cpr > 0 && all.cpr <= ref * 0.8 && (!maxCpr || all.cpr <= maxCpr)) tips.push({ level: 'good', text: `Costo por ${obj.result} mejor que el mercado (US$ ${all.cpr} vs US$ ${r2(ref)}). Candidata a escalar.` });
  if (obj.sales && all.results >= 10 && !all.sales) tips.push({ level: 'info', text: 'Cargá cuántas ventas salieron de estos resultados: sin eso no se puede medir el retorno.' });
  return tips;
}

/**
 * Recomendación para un cliente: objetivo y formato, presupuesto mensual, proyección de retorno
 * (pesimista / esperado / optimista), punto de equilibrio y diagnóstico de cada campaña.
 */
export function adviseClient(client, { now = Date.now() } = {}) {
  const ads = client?.ads || {};
  const settings = ads.settings || {};
  const campaigns = Array.isArray(ads.campaigns) ? ads.campaigns : [];
  const { factor, label: industry } = industryFactor(client);
  const ticket = num(settings.avgTicketUSD);
  const margin = marginOf(settings);
  const marginAssumed = !(num(settings.marginPct) > 0);
  const hasStore = Boolean(settings.hasStore || client?.tiendacloud?.connected || client?.storeUrl);
  const missing = [];
  if (!ticket) missing.push('ticket promedio');
  if (marginAssumed) missing.push('margen de ganancia');

  // Ranking de objetivos que traen ventas, por ganancia esperada con US$ 100
  const options = Object.entries(AD_OBJECTIVES).filter(([k, o]) => o.sales && (!o.needsStore || hasStore)).map(([k, o]) => {
    const l = learnedCpr(k, factor, campaigns);
    const close = learnedClose(k, settings, campaigns);
    const p = project(100, l.cpr, close, ticket || 0, margin);
    return { objective: k, label: o.label, ...l, close: r2(close * 100), roasPer100: p.roas, profitPer100: p.profitUSD };
  }).sort((a, b) => (margin > 0 ? b.profitPer100 - a.profitPer100 : b.roasPer100 - a.roasPer100) || a.cpr - b.cpr);

  let pick = settings.goal && AD_OBJECTIVES[settings.goal] ? settings.goal : '';
  let reason = '';
  if (pick) reason = 'Es el objetivo que elegiste para este cliente.';
  else if (!ticket) { pick = 'mensajes'; reason = 'Sin ticket promedio cargado, lo más seguro para un comercio es arrancar por mensajes: es barato y se ve rápido si hay demanda.'; }
  else { pick = options[0]?.objective || 'mensajes'; reason = `Es el que más ganancia proyecta por cada US$ 100 en ${industry}${options[0]?.learned ? ', con los resultados reales del cliente' : ''}.`; }
  const obj = AD_OBJECTIVES[pick];
  const l = learnedCpr(pick, factor, campaigns);
  const close = obj.sales ? learnedClose(pick, settings, campaigns) : 0;

  // Presupuesto: fase de prueba (≈50 resultados en el mes, mín. US$ 5/día) o escala si ya rinde
  const last30 = adMetrics(campaigns.flatMap(c => (c.results || []).filter(r => String(r.to) >= localDay(now - 30 * 86_400_000))), settings);
  const breakEvenCpr = ticket > 0 && margin > 0 && obj.sales ? r2(ticket * (margin / 100) * close) : 0;
  const profitable = breakEvenCpr > 0 && l.cpr < breakEvenCpr;
  let phase = 'prueba';
  let budget = Math.max(150, Math.ceil(l.cpr * 50 / 10) * 10);
  if (last30.spendUSD > 0 && profitable && l.learned) { phase = 'escala'; budget = Math.ceil(last30.spendUSD * 1.3 / 10) * 10; }
  else if (last30.spendUSD > 0 && breakEvenCpr && !profitable && l.learned) { phase = 'ajuste'; budget = Math.max(30, Math.ceil(last30.spendUSD * 0.7 / 10) * 10); }
  const cap = num(settings.monthlyBudgetUSD);
  if (cap > 0) budget = Math.min(budget, cap);
  budget = r2(budget);

  const scen = (k) => project(budget, l.cpr * k, close, ticket, margin);
  const projection = obj.sales && ticket > 0 ? { pesimista: scen(1.35), esperado: scen(1), optimista: scen(0.75) } : null;
  const reachEst = Math.round(div(budget, obj.cpm * factor) * 1000 / 2.2);

  const steps = [];
  if (phase === 'prueba') steps.push(`Arrancar con US$ ${r2(budget / 30)} por día durante 14 días, 2–3 anuncios distintos en el mismo conjunto, y dejar que Meta elija el mejor.`);
  if (phase === 'escala') steps.push(`Ya rinde: subir el presupuesto 20% cada 3–4 días hasta ~US$ ${r2(budget / 30)}/día, sin tocar el anuncio ganador.`);
  if (phase === 'ajuste') steps.push(`Hoy no paga: bajar a ~US$ ${r2(budget / 30)}/día y probar creativos nuevos antes de volver a subir.`);
  steps.push(`Formato: ${obj.format}.`);
  if (breakEvenCpr) steps.push(`Pagar como máximo US$ ${breakEvenCpr} por ${obj.result}; más caro que eso, se pierde plata.`);
  if (breakEvenCpr && !profitable && pick !== 'ventas' && ticket > 0) {
    const needClose = r2(div(l.cpr, ticket * (margin / 100)) * 100);
    if (needClose <= 60) steps.push(`Con el costo actual, para no perder hay que cerrar al menos ${needClose}% de ${obj.resultPl} en venta (hoy ~${r2(close * 100)}%). Mejorar la respuesta y el guion de venta rinde más que subir la inversión.`);
    else steps.push(`Con un ticket de US$ ${ticket} los anuncios difícilmente paguen solos: conviene armar combos o un producto de entrada de mayor valor.`);
  }
  if (pick === 'mensajes') steps.push('Responder los mensajes en menos de 15 minutos: después de 1 hora la venta cae a la mitad.');
  if (missing.length) steps.push(`Cargá ${missing.join(' y ')} del negocio para que el retorno proyectado sea exacto${marginAssumed ? ` (mientras tanto calculo con un margen supuesto de ${DEFAULT_MARGIN_PCT}%)` : ''}.`);

  const confidence = l.ownResults >= 50 ? 'alta' : l.ownResults >= 10 ? 'media' : 'baja';
  return {
    objective: pick, objectiveLabel: obj.label, resultLabel: obj.result, resultPlural: obj.resultPl, format: obj.format, why: `${obj.why} ${reason}`.trim(),
    industry, industryFactor: factor, phase, monthlyBudgetUSD: budget, dailyBudgetUSD: r2(budget / 30),
    expectedCpr: l.cpr, referenceCpr: l.ref, learnedFromResults: l.ownResults, closeRatePct: r2(close * 100), breakEvenCpr, marginPct: margin, marginAssumed,
    reachEstimate: reachEst, projection, steps, missing, confidence, options,
    campaigns: campaigns.map(c => ({ id: c.id, tips: diagnoseCampaign(c, settings, factor) }))
  };
}

// ── Resumen para el panel ────────────────────────────────────────────────────
export function computeAdsControl(db, { now = Date.now(), month = '' } = {}) {
  const today = localDay(now);
  const curMonth = /^\d{4}-\d{2}$/.test(month) || month === 'all' ? month : today.slice(0, 7);
  const deleted = new Set(db?.deletedClientIds || []);
  const live = (db?.clients || []).filter(c => c?.id && !deleted.has(c.id) && isBillableClient(c));
  const months = [];
  const base = curMonth === 'all' ? today.slice(0, 7) : curMonth;
  for (let i = 5; i >= 0; i--) { const [y, m] = base.split('-').map(Number); months.push(new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7)); }
  const monthly = months.map(k => ({ month: k, spendUSD: 0, revenueUSD: 0, results: 0 }));
  const allPeriod = [];
  const clients = live.map(c => {
    const settings = c.ads?.settings || {};
    const campaigns = (c.ads?.campaigns || []).map(cp => {
      const period = (cp.results || []).filter(r => inMonth(r, curMonth));
      allPeriod.push(...period);
      for (const r of cp.results || []) { const mm = monthly.find(x => x.month === String(r.to || '').slice(0, 7)); if (mm) { mm.spendUSD = r2(mm.spendUSD + pos(r.spendUSD)); mm.revenueUSD = r2(mm.revenueUSD + pos(r.revenueUSD)); mm.results += Math.round(pos(r.results)); } }
      return { ...cp, results: (cp.results || []).slice(0, 60), periodResults: period, metrics: adMetrics(period, settings), totalMetrics: adMetrics(cp.results || [], settings) };
    });
    const period = campaigns.flatMap(cp => cp.periodResults);
    for (const cp of campaigns) delete cp.periodResults;
    return {
      clientId: c.id, businessName: c.businessName || c.name || 'Cliente', igHandle: c.igHandle || '', industry: industryFactor(c).label,
      settings, campaigns, metrics: adMetrics(period, settings), aiAnalysis: c.ads?.aiAnalysis || null,
      meta: c.ads?.meta?.accountId ? c.ads.meta : null,
      activeCampaigns: campaigns.filter(cp => cp.status === 'activa').length,
      advice: adviseClient(c, { now })
    };
  });
  clients.sort((a, b) => b.metrics.spendUSD - a.metrics.spendUSD || b.activeCampaigns - a.activeCampaigns || a.businessName.localeCompare(b.businessName));
  const totals = adMetrics(allPeriod);
  // La ganancia total suma la de cada cliente (cada uno con su margen, real o supuesto)
  totals.profitUSD = r2(clients.reduce((sum, c) => sum + num(c.metrics.profitUSD), 0));
  totals.roi = r2(div(totals.profitUSD, totals.spendUSD) * 100);
  const alerts = clients.flatMap(c => c.advice.campaigns.flatMap(cp => cp.tips.filter(t => t.level === 'bad' || t.level === 'warn').map(t => ({ clientId: c.clientId, businessName: c.businessName, campaignId: cp.id, campaignName: c.campaigns.find(x => x.id === cp.id)?.name || '', ...t }))));
  return {
    generatedAt: new Date(now).toISOString(), today, month: curMonth,
    totals: { ...totals, activeCampaigns: clients.reduce((s, c) => s + c.activeCampaigns, 0), clientsWithAds: clients.filter(c => c.campaigns.length).length, clients: clients.length },
    monthly, clients, alerts: alerts.slice(0, 30),
    objectives: Object.fromEntries(Object.entries(AD_OBJECTIVES).map(([k, o]) => [k, { label: o.label, result: o.result, resultPl: o.resultPl, format: o.format }])),
    platforms: AD_PLATFORMS, statuses: AD_STATUS
  };
}

// ── Importar CSV exportado de Meta Ads Manager ───────────────────────────────
function splitCsvLine(line, sep) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim());
}
const COLS = {
  name: /^(nombre de la campa[ñn]a|campaign name|nombre del anuncio|ad name)/i,
  spendUSD: /^(importe gastado|amount spent|gasto)/i,
  impressions: /^(impresiones|impressions)/i,
  reach: /^(alcance|reach)/i,
  clicks: /^(clics en el enlace|link clicks|clics \(todos\)|clicks \(all\)|clics)/i,
  results: /^(resultados|results|conversaciones con mensajes iniciadas|messaging conversations started|clientes potenciales|leads)/i,
  sales: /^(compras|purchases)$/i,
  revenueUSD: /^(valor de conversi[oó]n de compras|purchases conversion value|valor de compras)/i,
  from: /^(inicio del informe|reporting starts)/i,
  to: /^(fin del informe|reporting ends)/i
};
// Fechas del CSV: AAAA-MM-DD o DD/MM/AAAA (Ads Manager en español)
const csvDay = (v) => { const t = String(v || '').trim(); if (isDay(t)) return t; const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (!m) return ''; const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return isDay(iso) ? iso : ''; };
const parseNum = (s) => {
  let v = String(s ?? '').replace(/[^\d.,-]/g, '');
  if (/^-?\d{1,3}(\.\d{3})+$/.test(v)) return num(v.replace(/\./g, ''));
  if (/,\d{1,2}$/.test(v)) v = v.replace(/\./g, '').replace(',', '.'); else v = v.replace(/,/g, '');
  return num(v);
};
/** Lee el CSV de Ads Manager: una fila por campaña → { name, from, to, spendUSD, … }. */
export function parseAdsManagerCsv(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) throw new Error('El CSV no tiene filas');
  if (lines.length > 501) throw new Error('El CSV tiene demasiadas filas (máx. 500)');
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ',';
  const head = splitCsvLine(lines[0], sep);
  const idx = {};
  for (const [k, re] of Object.entries(COLS)) { const i = head.findIndex(h => re.test(h)); if (i >= 0) idx[k] = i; }
  if (idx.name === undefined || idx.spendUSD === undefined) throw new Error('No encontré las columnas «Nombre de la campaña» e «Importe gastado»');
  return lines.slice(1).map(l => splitCsvLine(l, sep)).map(cells => {
    const row = { name: clean(cells[idx.name]) };
    for (const k of RESULT_FIELDS) row[k] = idx[k] !== undefined ? parseNum(cells[idx[k]]) : 0;
    for (const k of ['from', 'to']) row[k] = idx[k] !== undefined ? csvDay(cells[idx[k]]) : '';
    return row;
  }).filter(r => r.name && (r.spendUSD || r.impressions || r.results));
}

/** Aplica las filas del CSV al cliente: campaña existente por nombre, o nueva. */
export function importAdsCsv(client, text, { now = Date.now(), objective = 'mensajes' } = {}) {
  const rows = parseAdsManagerCsv(text);
  const ads = ensureAds(client);
  let created = 0, added = 0, replaced = 0;
  for (const r of rows) {
    let c = ads.campaigns.find(x => x.name.toLowerCase() === r.name.toLowerCase());
    if (!c) { c = upsertCampaign(client, { name: r.name, objective, platform: 'meta', status: 'activa' }, { now }); created++; }
    const same = r.to ? (c.results || []).find(x => x.from === (r.from || r.to) && x.to === r.to) : null;
    if (same) { deleteCampaignResult(client, c.id, same.id); replaced++; } else added++;
    addCampaignResult(client, c.id, r, { now });
  }
  return { rows: rows.length, created, added, replaced };
}

/**
 * Une la publicidad de dos copias del mismo cliente (sync nube ↔ PC): campañas y resultados
 * por id; gana la copia de la campaña editada más tarde y se respetan los borrados.
 */
export function mergeAds(a, b) {
  if (!a || typeof a !== 'object') return b;
  if (!b || typeof b !== 'object') return a;
  const delC = new Set([...(a.deletedIds || []), ...(b.deletedIds || [])]);
  const map = new Map();
  for (const c of [...(a.campaigns || []), ...(b.campaigns || [])]) {
    if (!c?.id || delC.has(c.id)) continue;
    const prev = map.get(c.id);
    if (!prev) { map.set(c.id, c); continue; }
    const newer = String(c.updatedAt || '') >= String(prev.updatedAt || '') ? c : prev;
    const delR = new Set([...(prev.deletedResultIds || []), ...(c.deletedResultIds || [])]);
    const res = new Map();
    for (const r of [...(prev.results || []), ...(c.results || [])]) if (r?.id && !delR.has(r.id)) res.set(r.id, r);
    // Un mismo mes de Meta sincronizado en la nube y en la PC: queda solo la copia más nueva
    const metaBy = new Map();
    for (const r of res.values()) if (r.source === 'meta') { const o = metaBy.get(r.from); if (!o || String(r.createdAt || '') > String(o.createdAt || '')) { if (o) res.delete(o.id); metaBy.set(r.from, r); } else res.delete(r.id); }
    map.set(c.id, { ...newer, deletedResultIds: [...delR].slice(-5000), results: [...res.values()].sort((x, y) => String(y.to || '').localeCompare(String(x.to || '')) || String(y.createdAt || '').localeCompare(String(x.createdAt || ''))) });
  }
  const sa = a.settings?.updatedAt || '', sb = b.settings?.updatedAt || '';
  return {
    ...b, ...a,
    settings: sa >= sb ? (a.settings || {}) : (b.settings || {}),
    deletedIds: [...delC].slice(-5000),
    ignoredMetaIds: [...new Set([...(a.ignoredMetaIds || []), ...(b.ignoredMetaIds || [])])].slice(-2000),
    meta: String(a.meta?.updatedAt || '') >= String(b.meta?.updatedAt || '') ? (a.meta || b.meta) : b.meta,
    aiAnalysis: String(a.aiAnalysis?.at || '') >= String(b.aiAnalysis?.at || '') ? (a.aiAnalysis || b.aiAnalysis) : b.aiAnalysis,
    // Boosts creados desde el panel (nube o PC): por campaña, gana el más nuevo
    boosts: (() => {
      const m = new Map();
      for (const x of [...(b.boosts || []), ...(a.boosts || [])]) if (x?.campaignId && (!m.has(x.campaignId) || String(x.updatedAt || '') >= String(m.get(x.campaignId).updatedAt || ''))) m.set(x.campaignId, x);
      return [...m.values()].sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || ''))).slice(0, 200);
    })(),
    campaigns: [...map.values()].sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')))
  };
}
