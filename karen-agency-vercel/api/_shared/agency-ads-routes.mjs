// Rutas de Publicidad (panel admin → sección Publicidad). Las montan la nube y el puente local
// con su propia lectura/escritura de la base; todas van detrás de la verificación de admin.
import {
  computeAdsControl, adviseClient, adMetrics, updateAdSettings, upsertCampaign, deleteCampaign,
  addCampaignResult, deleteCampaignResult, importAdsCsv, ensureAds, AD_OBJECTIVES
} from './agency-ads.mjs';
import { metaAdsToken, listAdAccounts, getAdAccount, normalizeAccountId, syncClientMetaAds, autoLinkMetaAccounts, linkClientAccount, knownRate } from './meta-ads.mjs';
import { tokenPermissions, fetchLiveAccount, boostIdentity, boostPlan, createBoost, recordBoost, setStatus, boostablePosts, BOOST_GOALS } from './meta-ads-manage.mjs';

const MAX_CSV = 400_000;

/**
 * @param {import('express').Express} app
 * @param {{ readDB: () => any, saveDB: (db: any) => any, askAI?: (prompt: string) => Promise<string|null>, metaToken?: () => string, fetchImpl?: typeof fetch }} io
 */
export function mountAdsRoutes(app, { readDB, saveDB, askAI = null, metaToken = () => metaAdsToken(), fetchImpl = globalThis.fetch }) {
  const BASE = '/api/agency/admin/ads';
  const deleted = (db) => new Set(db?.deletedClientIds || []);
  const findClient = (db, id) => (db.clients || []).find(c => c.id === id && !deleted(db).has(c.id));

  // Carga el cliente, aplica el cambio y guarda; los errores de validación vuelven como 400
  const withClient = (fn) => async (req, res) => {
    try {
      const db = await readDB();
      const client = findClient(db, req.params.clientId);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      let out;
      try { out = await fn(client, req, db); } catch (err) { return res.status(400).json({ success: false, error: err.message || String(err) }); }
      await saveDB(db);
      res.json({ success: true, ...out, ads: ensureAds(client), advice: adviseClient(client) });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message || 'Error al guardar' });
    }
  };

  const metaOpts = () => ({ token: metaToken(), fetchImpl });

  // ── Meta Ads: cuentas de la agencia, ligar cuenta al cliente y sincronizar ──
  app.get(`${BASE}/meta/accounts`, async (req, res) => {
    if (!metaToken()) return res.json({ success: true, configured: false, accounts: [] });
    try { res.json({ success: true, configured: true, accounts: await listAdAccounts(metaOpts()) }); }
    catch (err) { res.status(502).json({ success: false, configured: true, error: err.message }); }
  });

  // { accountId: 'act_…' | '', usdRate?: número } — accountId vacío desliga la cuenta
  app.put(`${BASE}/:clientId/meta`, withClient(async (c, req, db) => {
    const ads = ensureAds(c);
    const body = req.body || {};
    const now = new Date().toISOString();
    if (!body.accountId) { ads.meta = { accountId: '', manualUnlink: true, updatedAt: now }; return { meta: ads.meta }; }
    const rateIn = body.usdRate === undefined || body.usdRate === '' ? null : Number(body.usdRate);
    if (rateIn !== null && (!Number.isFinite(rateIn) || rateIn <= 0 || rateIn > 1e7)) throw new Error('Cotización inválida');
    const id = normalizeAccountId(body.accountId);
    if (!metaToken()) throw new Error('Falta configurar META_ADS_ACCESS_TOKEN en el servidor');
    const acc = await getAdAccount(id, metaOpts());
    // La cotización guardada solo vale para la misma cuenta y moneda
    const same = ads.meta?.accountId === acc.id && ads.meta?.currency === acc.currency;
    const rate = rateIn ?? (same ? Number(ads.meta?.usdRate) || 0 : knownRate(db.clients, acc.currency));
    if (acc.currency !== 'USD' && !rate) throw new Error(`La cuenta está en ${acc.currency}: cargá cuántos ${acc.currency} vale US$ 1`);
    return { meta: linkClientAccount(c, acc, { usdRate: rate }) };
  }));

  // Sincroniza un cliente (o todos los ligados con clientId «all»); guarda también el error si falla
  app.post(`${BASE}/:clientId/meta/sync`, async (req, res) => {
    try {
      if (!metaToken()) return res.status(400).json({ success: false, error: 'Falta configurar META_ADS_ACCESS_TOKEN en el servidor' });
      const db = await readDB();
      const months = Math.min(12, Math.max(1, Number(req.body?.months) || 2));
      const all = req.params.clientId === 'all';
      // «Sincronizar todo» primero liga solas las cuentas publicitarias nuevas con su cliente
      let autoLinked = [];
      if (all) { try { autoLinked = await autoLinkMetaAccounts((db.clients || []).filter(c => !deleted(db).has(c.id)), metaOpts()); } catch (err) { autoLinked = []; } }
      const targets = all ? (db.clients || []).filter(c => !deleted(db).has(c.id) && c.ads?.meta?.accountId) : [findClient(db, req.params.clientId)].filter(Boolean);
      if (!targets.length) { if (autoLinked.length) await saveDB(db); return res.status(all ? 200 : 404).json({ success: all, error: all ? undefined : 'Cliente no encontrado', synced: [], autoLinked }); }
      const synced = [];
      for (const c of targets) {
        try { synced.push({ clientId: c.id, ok: true, ...(await syncClientMetaAds(c, { months, ...metaOpts() })) }); }
        catch (err) { synced.push({ clientId: c.id, ok: false, error: err.message }); }
      }
      await saveDB(db);
      const one = !all ? targets[0] : null;
      if (one && !synced[0].ok) return res.status(400).json({ success: false, error: synced[0].error, ads: ensureAds(one) });
      res.json({ success: true, synced, autoLinked, ...(one ? { ads: ensureAds(one), advice: adviseClient(one) } : {}) });
    } catch (err) { res.status(500).json({ success: false, error: err.message || 'No se pudo sincronizar' }); }
  });

  // ── Manejo en vivo: ver campañas/anuncios, boost (siempre en pausa) y pausar/reanudar ──
  app.get(`${BASE}/meta/permissions`, async (req, res) => {
    if (!metaToken()) return res.json({ success: true, configured: false, ok: false, granted: [], missing: ['ads_read', 'ads_management'] });
    try { res.json({ success: true, configured: true, ...(await tokenPermissions(metaOpts())) }); }
    catch (err) { res.json({ success: true, configured: true, ok: false, granted: [], missing: [], error: err.message }); }
  });

  // Estado en vivo de la cuenta ligada al cliente; sin token o sin cuenta responde qué falta (no es error)
  app.get(`${BASE}/:clientId/meta/live`, async (req, res) => {
    try {
      const db = await readDB();
      const c = findClient(db, req.params.clientId);
      if (!c) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const ads = ensureAds(c);
      const base = { success: true, configured: Boolean(metaToken()), linked: Boolean(ads.meta?.accountId), boosts: ads.boosts || [], posts: boostablePosts(c) };
      if (!base.configured || !base.linked) return res.json(base);
      try { res.json({ ...base, live: await fetchLiveAccount(ads.meta.accountId, { preset: String(req.query.preset || ''), ...metaOpts() }) }); }
      catch (err) { res.json({ ...base, error: err.message, code: err.code || null }); }
    } catch (err) { res.status(500).json({ success: false, error: err.message || 'No se pudo leer Meta Ads' }); }
  });

  // Datos para armar un boost: posts promocionables, Instagram/página de la cuenta y moneda
  app.get(`${BASE}/:clientId/meta/boost-setup`, async (req, res) => {
    try {
      if (!metaToken()) return res.status(400).json({ success: false, error: 'Falta configurar META_ADS_ACCESS_TOKEN en el servidor' });
      const db = await readDB();
      const c = findClient(db, req.params.clientId);
      if (!c) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const meta = ensureAds(c).meta || {};
      if (!meta.accountId) return res.status(400).json({ success: false, error: 'Primero conectá la cuenta de Meta Ads del cliente' });
      const identity = await boostIdentity(meta.accountId, c, metaOpts());
      res.json({ success: true, currency: meta.currency || 'USD', accountName: meta.accountName || meta.accountId, identity, posts: boostablePosts(c), goals: Object.fromEntries(Object.entries(BOOST_GOALS).map(([k, g]) => [k, g.label])) });
    } catch (err) { res.status(502).json({ success: false, error: err.message }); }
  });

  // Crea el boost en PAUSED. confirm:true + confirmTotal (el total que vio el usuario) obligatorios
  app.post(`${BASE}/:clientId/meta/boost`, withClient(async (c, req) => {
    const body = req.body || {};
    const meta = ensureAds(c).meta || {};
    if (!metaToken()) throw new Error('Falta configurar META_ADS_ACCESS_TOKEN en el servidor');
    if (!meta.accountId) throw new Error('Primero conectá la cuenta de Meta Ads del cliente');
    const plan = boostPlan(body, { currency: meta.currency || 'USD' });
    if (body.confirm !== true || Math.abs(Number(body.confirmTotal) - plan.total) > 0.005) throw new Error(`Confirmá el gasto: ${plan.total} ${plan.currency} en ${plan.days} días`);
    const identity = await boostIdentity(meta.accountId, c, metaOpts());
    const ids = await createBoost(meta.accountId, plan, identity, metaOpts());
    return { boost: recordBoost(c, ids, plan) };
  }));

  // { id, status: 'ACTIVE'|'PAUSED', confirm } — reanudar exige confirm:true
  app.post(`${BASE}/:clientId/meta/status`, withClient(async (c, req) => {
    if (!metaToken()) throw new Error('Falta configurar META_ADS_ACCESS_TOKEN en el servidor');
    return { changed: await setStatus(c, req.body || {}, metaOpts()) };
  }));

  app.get(BASE, async (req, res) => {
    try {
      const db = await readDB();
      res.json({ success: true, control: computeAdsControl(db, { month: String(req.query.month || '') }) });
    } catch (err) { res.status(500).json({ success: false, error: err.message || 'No se pudo leer la publicidad' }); }
  });

  app.put(`${BASE}/:clientId/settings`, withClient((c, req) => ({ settings: updateAdSettings(c, req.body || {}) })));
  app.post(`${BASE}/:clientId/campaigns`, withClient((c, req) => ({ campaign: upsertCampaign(c, req.body || {}) })));
  app.delete(`${BASE}/:clientId/campaigns/:campaignId`, withClient((c, req) => { deleteCampaign(c, req.params.campaignId); return {}; }));
  app.post(`${BASE}/:clientId/campaigns/:campaignId/results`, withClient((c, req) => ({ result: addCampaignResult(c, req.params.campaignId, req.body || {}) })));
  app.delete(`${BASE}/:clientId/campaigns/:campaignId/results/:resultId`, withClient((c, req) => { deleteCampaignResult(c, req.params.campaignId, req.params.resultId); return {}; }));
  app.post(`${BASE}/:clientId/import`, withClient((c, req) => {
    const csv = String(req.body?.csv || '');
    if (!csv.trim()) throw new Error('Pegá o subí el CSV exportado de Ads Manager');
    if (csv.length > MAX_CSV) throw new Error('El CSV es demasiado grande');
    const objective = AD_OBJECTIVES[req.body?.objective] ? req.body.objective : 'mensajes';
    return { imported: importAdsCsv(c, csv, { objective }) };
  }));

  // Análisis escrito por la IA a partir de las métricas y la recomendación calculada
  app.post(`${BASE}/:clientId/analysis`, withClient(async (c) => {
    if (!askAI) throw new Error('El análisis con IA corre en la nube');
    const advice = adviseClient(c);
    const prompt = buildAnalysisPrompt(c, advice);
    const text = String(await askAI(prompt) || '').trim();
    if (!text) throw new Error('La IA no respondió. Probá de nuevo en un rato.');
    const ads = ensureAds(c);
    ads.aiAnalysis = { text: text.slice(0, 4000), at: new Date().toISOString() };
    return { analysis: ads.aiAnalysis };
  }));
}

export function buildAnalysisPrompt(client, advice) {
  const ads = client.ads || {};
  const s = ads.settings || {};
  const camps = (ads.campaigns || []).slice(0, 8).map(cp => {
    const m = adMetrics(cp.results || [], s);
    return `- «${cp.name}» (${AD_OBJECTIVES[cp.objective]?.label || cp.objective}, ${cp.status}, US$ ${cp.dailyBudgetUSD || 0}/día): inversión US$ ${m.spendUSD}, impresiones ${m.impressions}, alcance ${m.reach}, frecuencia ${m.frequency}, clics ${m.clicks}, CTR ${m.ctr}%, CPC US$ ${m.cpc}, CPM US$ ${m.cpm}, resultados ${m.results}, costo por resultado US$ ${m.cpr}, ventas ${m.sales}, ingresos US$ ${m.revenueUSD}, ROAS ${m.roas}x`;
  }).join('\n') || '- Sin campañas cargadas todavía.';
  const p = advice.projection?.esperado;
  return `Sos el asesor de publicidad paga de Karen Studio, una agencia de redes para comercios de Argentina.
Escribí en español rioplatense, claro y directo, para el dueño de la agencia. Nada de inventar datos: usá solo los números de abajo.

Cliente: ${client.businessName || 'Cliente'} · rubro: ${client.niche || client.industry || advice.industry} · ciudad: ${client.city || client.location || 'sin dato'}
Seguidores en Instagram: ${client.metrics?.followers || client.metaInstagram?.followersCount || 'sin dato'}
Datos del negocio: ticket promedio ${s.avgTicketUSD ? `US$ ${s.avgTicketUSD}` : 'sin dato'}, cierre de ventas ${s.closeRatePct ? `${s.closeRatePct}%` : 'sin dato'}, margen ${s.marginPct ? `${s.marginPct}%` : `${advice.marginPct}% (supuesto, el cliente no lo cargó)`}, tope mensual ${s.monthlyBudgetUSD ? `US$ ${s.monthlyBudgetUSD}` : 'sin tope'}, tiene tienda online: ${s.hasStore ? 'sí' : 'no'}.

Campañas:
${camps}

Recomendación calculada por el sistema: objetivo «${advice.objectiveLabel}», fase ${advice.phase}, US$ ${advice.monthlyBudgetUSD}/mes (US$ ${advice.dailyBudgetUSD}/día), costo por ${advice.resultLabel} esperado US$ ${advice.expectedCpr} (referencia del rubro US$ ${advice.referenceCpr}), máximo rentable ${advice.breakEvenCpr ? `US$ ${advice.breakEvenCpr}` : 'sin dato'}.
${p ? `Proyección esperada: ${p.results} resultados, ${p.sales} ventas, ingresos US$ ${p.revenueUSD}, ROAS ${p.roas}x, ganancia US$ ${p.profitUSD}.` : 'Sin proyección de retorno (falta el ticket promedio).'}

Respondé en máximo 14 líneas, con estas partes y títulos cortos:
1) Diagnóstico (qué está funcionando y qué no, con números).
2) Qué publicidad hacer ahora (objetivo, formato, público, cuántos anuncios).
3) Cuánto invertir y en cuántos días, y qué retorno esperar (rango realista).
4) Tres ideas concretas de anuncio para este rubro (gancho de la primera frase).
5) Qué medir la semana que viene y cuándo cortar o escalar.`;
}
