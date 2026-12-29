// Métricas de posts (API y navegador), insights de crecimiento y su tick
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import path from 'path';
import { spawn } from 'child_process';
import { readAgencyDB, saveAgencyDB, addAdminNotification } from '../agency-manager.mjs';
import { buildGrowthInsights } from '../gemini-growth.mjs';
import { shortcodeFromUrl } from '../ig-post-metrics.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';
import { resolveComposioApiKey, fetchComposioInstagramAnalytics } from '../composio-instagram.mjs';
import { resolveMetaConfig, getInstagramAnalytics, applyMetaAnalyticsToClient } from '../meta-instagram-api.mjs';

export function mountGrowthMetricsRoutes(app, deps) {
  const {
    METRICS_MIN_AGE_MS, METRICS_MAX_AGE_MS, METRICS_REFRESH_MS, METRICS_ATTEMPT_COOLDOWN_MS, activeProcesses,
    appendLog, isIgBrowserBotsSuspended, activeBrowsers, __dirname, resolveClientSessionFile, geminiKey
  } = deps;

  function postsNeedingMetrics(client, now = Date.now(), { ignoreCooldown = false } = {}) {
    return (client.posts || []).filter(p => {
      if (!p.publishedAt || !['reel', 'feed', 'carousel', 'post', 'image'].includes(p.type || 'reel')) return false;
      const age = now - new Date(p.publishedAt).getTime();
      if (!(age >= METRICS_MIN_AGE_MS && age <= METRICS_MAX_AGE_MS)) return false;
      const collectedMs = p.metrics?.collectedAt ? Date.parse(p.metrics.collectedAt) : 0;
      const updatedMs = p.metricsUpdatedAt ? Date.parse(p.metricsUpdatedAt) : 0;
      const last = Math.max(
        Number.isFinite(collectedMs) ? collectedMs : 0,
        Number.isFinite(updatedMs) ? updatedMs : 0
      );
      if (now - last < METRICS_REFRESH_MS) return false;
      if (!ignoreCooldown && p.metricsAttemptAt) {
        const lastTry = new Date(p.metricsAttemptAt).getTime();
        if (Number.isFinite(lastTry) && now - lastTry < METRICS_ATTEMPT_COOLDOWN_MS) return false;
      }
      return true;
    });
  }

  function markMetricsAttempted(client, postIds, nowIso) {
    if (!postIds.size) return;
    for (const post of client.posts || []) {
      if (postIds.has(post.id)) post.metricsAttemptAt = nowIso;
    }
  }

  /** Une los números leídos con las publicaciones: por enlace y, si no hay enlace, por hora de publicación. */
  function applyMetricsToClient(client, rows, now = Date.now(), { ignoreCooldown = false } = {}) {
    const byCode = new Map();
    for (const r of rows) if (r.shortcode) byCode.set(r.shortcode, { ...(byCode.get(r.shortcode) || {}), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined)) });
    const all = [...byCode.values()];
    const usedCodes = new Set();
    let updated = 0;
    for (const post of postsNeedingMetrics(client, now, { ignoreCooldown })) {
      let row = byCode.get(shortcodeFromUrl(post.igPostUrl));
      if (!row) {
        const t = new Date(post.publishedAt).getTime();
        const near = all.filter(r => r.takenAt && !usedCodes.has(r.shortcode) && Math.abs(new Date(r.takenAt).getTime() - t) <= 3 * 3600_000);
        if (near.length === 1) row = near[0];
      }
      if (!row) continue;
      usedCodes.add(row.shortcode);
      if (!post.igPostUrl) post.igPostUrl = `https://www.instagram.com/reel/${row.shortcode}/`;
      post.metrics = { views: row.views ?? null, likes: row.likes ?? null, comments: row.comments ?? null, collectedAt: new Date(now).toISOString() };
      post.metricsHistory = [...(post.metricsHistory || []), { ...post.metrics }].slice(-6);
      delete post.metricsAttemptAt;
      updated++;
    }
    return updated;
  }

  function runPostMetricsViaApi(clientId, { onDone, ignoreCooldown = false } = {}) {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return false;
    const provider = client.igApiProvider || 'auto';
    const hasMeta = Boolean(client.metaInstagram?.accessToken);
    const composioApiKey = resolveComposioApiKey(db.settings);
    const hasComposio = Boolean(composioApiKey && client.composioConnected);
    if (!hasMeta && !hasComposio) return false;

    const need = postsNeedingMetrics(client, Date.now(), { ignoreCooldown });
    const attemptedIds = new Set(need.map(p => p.id).filter(Boolean));
    const key = `${client.id}:post_metrics`;
    const metaCfg = resolveMetaConfig(db.settings);
    const metaToken = client.metaInstagram?.accessToken || '';
    const metaIgUserId = client.metaInstagram?.igUserId || 'me';
    const composioUserId = client.composioUserId || client.id;
    const igHandle = client.igHandle || client.businessName || client.id;

    deps.metricsJobRunning = { clientId: client.id, startedAt: Date.now(), via: 'api' };
    activeProcesses.set(key, { pid: null, status: 'running', startedAt: new Date().toISOString(), logs: [`📡 Leyendo números de @${igHandle} por API oficial (sin navegador)...`] });

    (async () => {
      let sourceLabel = '';
      let rows = [];
      let metaAnalytics = null;
      let errMsg = '';

      if (hasMeta && (provider !== 'composio' || !hasComposio)) {
        try {
          metaAnalytics = await getInstagramAnalytics({
            accessToken: metaToken,
            igUserId: metaIgUserId,
            mediaLimit: 25,
            apiVersion: metaCfg.apiVersion
          });
          sourceLabel = 'API propia de Meta';
          rows = (metaAnalytics.recentMedia || []).map(m => ({
            shortcode: shortcodeFromUrl(m.permalink),
            views: m.insights?.views ?? null,
            likes: Number.isFinite(Number(m.like_count)) ? Number(m.like_count) : null,
            comments: Number.isFinite(Number(m.comments_count)) ? Number(m.comments_count) : null,
            takenAt: m.timestamp || null
          })).filter(r => r.shortcode);
        } catch (e) {
          errMsg = `Meta API: ${e.message}`;
          appendLog(key, `⚠️ ${errMsg}`);
        }
      }

      if (!sourceLabel && hasComposio) {
        try {
          const data = await fetchComposioInstagramAnalytics({ apiKey: composioApiKey, userId: composioUserId, mediaLimit: 25 });
          sourceLabel = 'Composio';
          rows = (data.topPosts || []).map(m => ({
            shortcode: shortcodeFromUrl(m.permalink),
            views: m.views ?? null,
            likes: Number.isFinite(Number(m.likes)) ? Number(m.likes) : null,
            comments: Number.isFinite(Number(m.comments)) ? Number(m.comments) : null,
            takenAt: m.timestamp || null
          })).filter(r => r.shortcode);
        } catch (e) {
          errMsg = [errMsg, `Composio: ${e.message}`].filter(Boolean).join(' · ');
          appendLog(key, `⚠️ Composio: ${e.message}`);
        }
      }

      let updated = 0;
      let code = sourceLabel ? 0 : 1;
      try {
        const fresh = readAgencyDB();
        const fc = (fresh.clients || []).find(c => c.id === client.id);
        if (fc) {
          const now = Date.now();
          const nowIso = new Date(now).toISOString();
          if (metaAnalytics) {
            applyMetaAnalyticsToClient(fc, metaAnalytics);
            // Sincronizar metrics/metricsHistory para las publicaciones actualizadas por Meta API en esta corrida
            for (const post of fc.posts || []) {
              if (!attemptedIds.has(post.id)) continue;
              const updMs = post.metricsUpdatedAt ? Date.parse(post.metricsUpdatedAt) : 0;
              if (post.metricsSource === 'meta_api' && updMs >= now) {
                post.metrics = { views: post.views ?? null, likes: post.likes ?? null, comments: post.comments ?? null, collectedAt: nowIso };
                post.metricsHistory = [...(post.metricsHistory || []), { ...post.metrics }].slice(-6);
                delete post.metricsAttemptAt;
                updated++;
              }
            }
          }
          if (sourceLabel && rows.length) {
            updated += applyMetricsToClient(fc, rows, now, { ignoreCooldown });
          }
          // Marcar las que no coincidieron (o si falló la API) para no reintentar cada 20 min en bucle
          markMetricsAttempted(fc, new Set([...attemptedIds].filter(id => {
            const p = (fc.posts || []).find(x => x.id === id);
            return p && !(p.metrics?.collectedAt === nowIso);
          })), nowIso);
          fc.lastPostMetricsAt = nowIso;
          saveAgencyDB(fresh);
        }
        const proc = activeProcesses.get(key);
        if (proc) proc.status = code === 0 ? 'completed' : 'error';
        if (sourceLabel) appendLog(key, `✅ ${updated} publicación(es) actualizadas vía ${sourceLabel} (sin abrir navegador).`);
        else appendLog(key, `❌ No se pudieron leer métricas por API (${errMsg || 'sin detalle'}). Reintento en 12 h.`);
      } catch (e) {
        code = 1;
        console.warn('[METRICAS-API]', e.message);
        appendLog(key, `❌ Error guardando métricas: ${e.message}`);
      } finally {
        deps.metricsJobRunning = null;
        try { onDone?.(code, updated); } catch {}
      }
    })();
    return true;
  }

  function runPostMetricsForClient(clientId, { onDone, ignoreCooldown = false } = {}) {
    if (deps.metricsJobRunning) return false;
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return false;
    // Si tiene API de Meta o Composio conectada, leer por API y nunca abrir el navegador
    const hasMeta = Boolean(client.metaInstagram?.accessToken);
    const hasComposio = Boolean(client.composioConnected && resolveComposioApiKey(db.settings));
    if (hasMeta || hasComposio) {
      return runPostMetricsViaApi(clientId, { onDone, ignoreCooldown });
    }
    if (isIgBrowserBotsSuspended()) return false;
    if (!client.igHandle) return false;
    if (activeBrowsers.has(clientId)) return false;
    const need = postsNeedingMetrics(client, Date.now(), { ignoreCooldown });
    const attemptedIds = new Set(need.map(p => p.id).filter(Boolean));
    const codes = need.map(p => shortcodeFromUrl(p.igPostUrl)).filter(Boolean);
    const cfgB = resolveClientBrowserConfig(client);
    const args = [
      path.join(__dirname, 'ig-post-metrics.mjs'),
      `--username=${client.igHandle}`,
      `--profile-dir=${cfgB.profileDir}`,
      `--session-file=${resolveClientSessionFile(client)}`,
      ...(cfgB.profileName ? [`--profile-name=${cfgB.profileName}`] : []),
      ...(cfgB.executablePath ? [`--executable-path=${cfgB.executablePath}`] : []),
      ...(codes.length ? [`--shortcodes=${codes.join(',')}`] : [])
    ];
    const key = `${client.id}:post_metrics`;
    activeBrowsers.set(client.id, { status: 'post_metrics', startedAt: new Date().toISOString() });
    deps.metricsJobRunning = { clientId: client.id, startedAt: Date.now() };
    const child = spawn('node', args, { cwd: __dirname, env: process.env });
    activeProcesses.set(key, { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`📈 Leyendo números de @${client.igHandle}...`] });
    const rows = [];
    let followers = null;
    let buf = '';
    child.stdout.on('data', d => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines.map(l => l.trim()).filter(Boolean)) {
        const m = line.match(/^METRICS:(\{.*\})$/);
        if (m) { try { rows.push(JSON.parse(m[1])); } catch {} continue; }
        const pf = line.match(/^PROFILE:(\{.*\})$/);
        if (pf) { try { followers = JSON.parse(pf[1]).followers; } catch {} continue; }
        appendLog(key, line);
      }
    });
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', code => {
      activeBrowsers.delete(client.id);
      deps.metricsJobRunning = null;
      const proc = activeProcesses.get(key);
      if (proc) proc.status = code === 0 ? 'completed' : 'error';
      let updated = 0;
      try {
        const fresh = readAgencyDB();
        const fc = (fresh.clients || []).find(c => c.id === client.id);
        if (fc) {
          const now = Date.now();
          const nowIso = new Date(now).toISOString();
          updated = applyMetricsToClient(fc, rows, now, { ignoreCooldown });
          markMetricsAttempted(fc, new Set([...attemptedIds].filter(id => {
            const p = (fc.posts || []).find(x => x.id === id);
            return p && !(p.metrics?.collectedAt === nowIso);
          })), nowIso);
          if (Number.isFinite(followers)) fc.metrics = { ...(fc.metrics || {}), followers };
          fc.lastPostMetricsAt = nowIso;
          saveAgencyDB(fresh);
        }
        appendLog(key, `✅ ${updated} publicación(es) con números actualizados.`);
      } catch (e) { console.warn('[METRICAS]', e.message); }
      try { onDone?.(code, updated); } catch {}
    });
    return true;
  }

  async function refreshGrowthInsights(clientId) {
    const apiKey = geminiKey();
    if (!apiKey) throw new Error('Falta GEMINI_API_KEY en .env.local');
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) throw new Error('Cliente no encontrado');
    const insights = await buildGrowthInsights({ apiKey, client });
    if (!insights) return null;
    const fresh = readAgencyDB();
    const fc = (fresh.clients || []).find(c => c.id === clientId);
    if (!fc) return null;
    fc.growthInsights = insights;
    addAdminNotification(fresh, {
      clientId: fc.id,
      clientName: fc.businessName,
      type: 'growth_insights',
      message: `📈 Aprendizaje semanal de ${fc.businessName} (confianza ${insights.confidence}): ${insights.summary.slice(0, 220)}`
    });
    saveAgencyDB(fresh);
    return insights;
  }

  /** Ciclo automático: mide un cliente por vez y, una vez por semana, Gemini saca conclusiones. */
  async function runGrowthTick() {
    if (deps.metricsJobRunning || deps.contentJobRunning || activeBrowsers.size > 0) return;
    const db = readAgencyDB();
    const now = Date.now();
    const clients = (db.clients || []).filter(c => c.igHandle && c.igConnected);
    const suspendedIgBrowser = isIgBrowserBotsSuspended();
    const composioReady = Boolean(resolveComposioApiKey(db.settings));
    // a) Métricas: el cliente con publicaciones sin medir que hace más tiempo no se revisa
    const toMeasure = clients
      .filter(c => (!suspendedIgBrowser || c.metaInstagram?.accessToken || (c.composioConnected && composioReady)) && postsNeedingMetrics(c, now).length)
      .sort((a, b) => String(a.lastPostMetricsAt || '').localeCompare(String(b.lastPostMetricsAt || '')))[0];
    if (toMeasure) { runPostMetricsForClient(toMeasure.id); return; }
    // b) Aprendizaje semanal
    if (!geminiKey()) return;
    const due = clients.find(c => {
      const last = c.growthInsights?.updatedAt ? new Date(c.growthInsights.updatedAt).getTime() : 0;
      const lastTry = c.growthInsightsTriedAt ? new Date(c.growthInsightsTriedAt).getTime() : 0;
      return now - last >= 7 * 86_400_000 && now - lastTry >= 86_400_000 && (c.posts || []).filter(p => p.metrics).length >= 3;
    });
    if (!due) return;
    const d2 = readAgencyDB();
    const c2 = (d2.clients || []).find(c => c.id === due.id);
    if (c2) { c2.growthInsightsTriedAt = new Date().toISOString(); saveAgencyDB(d2); }
    await refreshGrowthInsights(due.id).catch(e => console.warn('[APRENDIZAJE]', e.message));
  }

  app.get('/api/agency/admin/clients/:id/growth', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const posts = (client.posts || [])
      .filter(p => p.metrics || p.quality)
      .sort((a, b) => String(b.publishedAt || b.scheduledAt || '').localeCompare(String(a.publishedAt || a.scheduledAt || '')))
      .slice(0, 20)
      .map(p => ({ id: p.id, title: p.title, type: p.type, status: p.status, publishedAt: p.publishedAt, igPostUrl: p.igPostUrl || '', templateId: p.templateId || '', pillar: p.pillar || '', metrics: p.metrics || null, quality: p.quality || null }));
    const logs = activeProcesses.get(`${client.id}:post_metrics`)?.logs?.slice(-6) || [];
    res.json({ success: true, insights: client.growthInsights || null, posts, measuring: deps.metricsJobRunning?.clientId === client.id, pendingMeasure: postsNeedingMetrics(client).length, logs, geminiReady: Boolean(geminiKey()) });
  });

  app.post('/api/agency/admin/clients/:id/growth/metrics', (req, res) => {
    const started = runPostMetricsForClient(req.params.id, { ignoreCooldown: true });
    res.json({ success: started, message: started ? '📈 Leyendo los números de las publicaciones…' : 'Ahora no se puede: hay otro bot usando el navegador de la cuenta o ya se está midiendo.' });
  });

  app.post('/api/agency/admin/clients/:id/growth/insights', async (req, res) => {
    try {
      const insights = await refreshGrowthInsights(req.params.id);
      res.json({ success: true, insights, message: insights ? '🧠 Aprendizaje actualizado' : 'Todavía no hay al menos 3 publicaciones con números para sacar conclusiones.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
  return { runGrowthTick };
}
