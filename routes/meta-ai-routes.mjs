// Meta AI: rondas de generación, regímenes de publicación y ajustes
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import {
  readAgencyDB, DATA_DIR, saveRawClientUploadFile, saveAgencyDB, addAdminNotification,
  generateCopyAndCtaWithAI
} from '../agency-manager.mjs';
import { normalizeProductionMode } from '../content-production-modes.mjs';
import {
  buildMetaCampaigns, templateFor as metaTemplateFor, TEMPLATE_IDS as META_TEMPLATE_IDS, META_TEMPLATES
} from '../meta-prompts.mjs';
import {
  dayKey as regimeDayKey, dayStatus, nextSlots as regimeNextSlots, regimeFor, REGIME_IDS, REGIMES
} from '../publishing-regimes.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';

export function mountMetaAiRoutes(app, deps) {
  const {
    META_ROUND_FILE, canClientPublishOrAutomate, activeBrowsers, activeProcesses, geminiKey, appendLog,
    __dirname, registerAdminClientUpload, contentQueueSettings
  } = deps;

  function metaAiSettings(db) {
    return { enabled: false, videosPerAccount: 5, startHour: 1, pauseMinSec: 25, pauseMaxSec: 45, ...(db.settings?.metaAi || {}) };
  }
  function readMetaRound() {
    try { const s = JSON.parse(fs.readFileSync(META_ROUND_FILE, 'utf8')); return { order: [], priority: [], lastRun: {}, usage: {}, cursor: 0, ...s }; }
    catch { return { order: [], priority: [], lastRun: {}, usage: {}, cursor: 0 }; }
  }
  function saveMetaRound(state) {
    // Solo se guarda el uso de los últimos 3 días
    const keep = new Set([0, 1, 2].map(d => regimeDayKey(Date.now() - d * 86_400_000)));
    for (const acc of Object.keys(state.usage || {})) for (const d of Object.keys(state.usage[acc])) if (!keep.has(d)) delete state.usage[acc][d];
    fs.writeFileSync(META_ROUND_FILE, JSON.stringify(state, null, 2));
  }
  const metaEligible = c => c && c.metaAi?.enabled === true && canClientPublishOrAutomate(c).ready && !['paused', 'inactive', 'cancelled', 'archived'].includes(String(c.status || '').toLowerCase());

  /** Con qué perfil de navegador (cuenta de Meta) trabaja el cliente. */
  function metaAccountFor(db, client) {
    const mode = client.metaAi?.account || 'auto';
    const agency = (db.clients || []).find(c => c.id === db.settings?.agencyAccountClientId) || null;
    const useAgency = mode === 'agency' || (mode === 'auto' && client.metaAi?.session === 'missing' && agency);
    const owner = useAgency ? agency : client;
    if (!owner) return null;
    const cfgB = resolveClientBrowserConfig(owner);
    return { owner, ownerId: owner.id, key: cfgB.profileDir, cfgB, shared: useAgency, label: useAgency ? `agencia (@${owner.igHandle || owner.businessName})` : `propia (@${owner.igHandle || owner.businessName})` };
  }
  function metaRemaining(state, settings, accountKey, day = regimeDayKey()) {
    return Math.max(0, settings.videosPerAccount - (state.usage?.[accountKey]?.[day] || 0));
  }

  async function startMetaJob(clientId, { manual = false } = {}) {
    const db = readAgencyDB();
    const settings = metaAiSettings(db);
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return { ok: false, error: 'Cliente no encontrado' };
    const account = metaAccountFor(db, client);
    if (!account) return { ok: false, error: 'No hay cuenta de Meta: el cliente no tiene perfil y no hay cuenta de agencia designada.' };
    if (activeBrowsers.has(account.ownerId)) return { ok: false, error: 'Ese navegador está ocupado con otro bot. Probá en unos minutos.' };
    const state = readMetaRound();
    const day = regimeDayKey();
    const remaining = metaRemaining(state, settings, account.key, day);
    const want = Math.min(remaining, Math.max(1, Number(client.metaAi?.videosPerDay) || settings.videosPerAccount));
    if (want <= 0) return { ok: false, error: `La cuenta ${account.label} ya usó sus ${settings.videosPerAccount} videos de hoy.` };

    deps.metaJobRunning = { clientId, startedAt: Date.now(), account: account.label, phase: 'Gemini escribiendo las campañas' };
    activeBrowsers.set(account.ownerId, { status: 'meta_ai_videos', startedAt: new Date().toISOString() });
    const key = `${client.id}:meta_ai`;
    activeProcesses.set(key, { status: 'running', startedAt: new Date().toISOString(), logs: [`🎥 Meta AI para ${client.businessName} con la cuenta ${account.label}${manual ? ' (manual)' : ''}...`] });
    try {
      const plan = await buildMetaCampaigns({ apiKey: geminiKey(), client, maxClips: want, insights: client.growthInsights || null });
      appendLog(key, `📝 ${plan.campaigns.length} campaña(s) (${plan.source}, plantilla ${plan.template}).`);
      const outDir = path.join(DATA_DIR, 'meta-ai-tmp', client.id);
      const jobFile = path.join(DATA_DIR, `meta-job-${Date.now().toString(36)}.json`);
      fs.writeFileSync(jobFile, JSON.stringify({ outDir, maxVideos: want, pauseMinSec: settings.pauseMinSec, pauseMaxSec: settings.pauseMaxSec, campaigns: plan.campaigns }));
      const byId = new Map(plan.campaigns.map(c => [c.id, c]));
      const args = [
        path.join(__dirname, 'meta-ai-video-bot.mjs'),
        `--job=${jobFile}`,
        `--profile-dir=${account.cfgB.profileDir}`,
        ...(account.cfgB.profileName ? [`--profile-name=${account.cfgB.profileName}`] : []),
        ...(account.cfgB.executablePath ? [`--executable-path=${account.cfgB.executablePath}`] : [])
      ];
      deps.metaJobRunning.phase = 'Meta AI generando videos';
      const child = spawn('node', args, { cwd: __dirname, env: process.env });
      const proc = activeProcesses.get(key);
      if (proc) proc.pid = child.pid;
      let got = 0;
      let limitHit = false;
      const services = new Set();
      const usedMetaTitles = new Set();
      const usedMetaLines = [];
      let buf = '';
      const onLine = line => {
        const v = line.match(/^VIDEO:(\{.*\})$/);
        if (v) {
          try {
            const info = JSON.parse(v[1]);
            const camp = byId.get(info.campaignId) || {};
            const clip = camp.clips?.[info.clipIndex] || {};
            const buffer = fs.readFileSync(info.file);
            const fresh = readAgencyDB();
            const fc = (fresh.clients || []).find(c => c.id === client.id);
            if (fc) {
              const savedFile = saveRawClientUploadFile(fc.id, path.basename(info.file), buffer);
              const result = registerAdminClientUpload({
                db: fresh, client: fc, finalUrl: savedFile.url, filename: savedFile.filename, isVideo: true,
                notes: [camp.title, clip.line].filter(Boolean).join(' — ').slice(0, 480),
                processingMode: 'edit', targetFormat: 'reel', groupId: info.campaignId, groupName: camp.title || 'Campaña Meta AI',
                sizeBytes: savedFile.sizeBytes, provider: 'meta-ai'
              });
              // Datos extra del clip (orden dentro de la campaña y origen IA)
              const db2 = readAgencyDB();
              const c2 = (db2.clients || []).find(c => c.id === client.id);
              const up = (c2?.uploads || []).find(u => u.id === result.upload.id);
              if (up) { up.clipIndex = info.clipIndex; up.aiGenerated = true; up.metaPrompt = String(info.prompt || '').slice(0, 600); saveAgencyDB(db2); }
            }
            fs.unlinkSync(info.file);
            got++;
            if (camp.service) services.add(camp.service);
            if (camp.title) usedMetaTitles.add(String(camp.title).slice(0, 80));
            if (clip.line) usedMetaLines.push(String(clip.line).slice(0, 120));
            appendLog(key, `⬇️ Video ${got}/${want} guardado en el material del cliente (${camp.title || 'campaña'}, clip ${info.clipIndex + 1}).`);
          } catch (e) { appendLog(key, `⚠️ No se pudo guardar un video: ${e.message}`); }
          return;
        }
        if (/^LIMIT:/.test(line)) { limitHit = true; return; }
        appendLog(key, line);
      };
      child.stdout.on('data', d => { buf += d.toString(); const lines = buf.split('\n'); buf = lines.pop() || ''; lines.map(l => l.trim()).filter(Boolean).forEach(onLine); });
      child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
      child.on('close', code => {
        activeBrowsers.delete(account.ownerId);
        deps.metaJobRunning = null;
        try { fs.unlinkSync(jobFile); } catch {}
        const p = activeProcesses.get(key);
        if (p) p.status = code === 0 || code === 3 ? 'completed' : 'error';
        const st = readMetaRound();
        st.usage[account.key] = st.usage[account.key] || {};
        st.usage[account.key][day] = limitHit ? settings.videosPerAccount : (st.usage[account.key][day] || 0) + got;
        const needsLogin = code === 2;
        // Sin sesión propia: se marca y se reintenta hoy con la cuenta de la agencia
        if (!needsLogin || account.shared) st.lastRun[client.id] = { day, videos: got, account: account.label, code, at: new Date().toISOString() };
        st.priority = (st.priority || []).filter(id => id !== client.id || (needsLogin && !account.shared));
        saveMetaRound(st);
        const d3 = readAgencyDB();
        const c3 = (d3.clients || []).find(c => c.id === client.id);
        if (c3) {
          c3.metaAi = { ...(c3.metaAi || {}) };
          if (!account.shared) c3.metaAi.session = needsLogin ? 'missing' : 'ok';
          c3.metaAi.history = [
            ...(c3.metaAi.history || []),
            ...[...services].map(service => ({ day, service })),
            ...(usedMetaTitles.size || usedMetaLines.length ? [{ day, title: [...usedMetaTitles][0] || '', lines: usedMetaLines.slice(-6) }] : []),
            { day, videos: got }
          ].slice(-40);
          addAdminNotification(d3, {
            clientId: c3.id, clientName: c3.businessName, type: 'meta_ai_round',
            message: needsLogin
              ? `🔐 ${c3.businessName}: la cuenta ${account.label} no tiene sesión en Meta AI${account.shared ? '' : '; se intenta con la de la agencia'}.`
              : `🎥 Meta AI generó ${got} video(s) para ${c3.businessName}${limitHit ? ' (se alcanzó el límite del día)' : ''}. Pasan a la cola de creación.`
          });
          saveAgencyDB(d3);
        }
        appendLog(key, needsLogin ? '🔐 Falta iniciar sesión en Meta AI en ese perfil.' : `✅ ${got} video(s) generados.`);
      });
      return { ok: true, want, account: account.label };
    } catch (e) {
      activeBrowsers.delete(account.ownerId);
      deps.metaJobRunning = null;
      appendLog(key, `❌ ${e.message}`);
      return { ok: false, error: e.message };
    }
  }

  /** Elige el próximo cliente de la ronda: primero los pedidos manuales/urgentes, después en orden. */
  async function runMetaRoundTick({ force = false } = {}) {
    if (deps.metaJobRunning || deps.contentJobRunning || deps.metricsJobRunning || activeBrowsers.size > 0) return;
    const db = readAgencyDB();
    const settings = metaAiSettings(db);
    const state = readMetaRound();
    if (!settings.enabled && !force && !(state.priority || []).length) return;
    const hourAR = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires', hour: 'numeric', hour12: false })) % 24;
    if (!force && !(state.priority || []).length && hourAR < settings.startHour) return;
    const day = regimeDayKey();
    const eligible = (db.clients || []).filter(metaEligible);
    const ids = eligible.map(c => c.id);
    state.order = [...(state.order || []).filter(id => ids.includes(id)), ...ids.filter(id => !(state.order || []).includes(id))];
    const doneToday = id => state.lastRun?.[id]?.day === day;
    const hasQuota = c => { const acc = metaAccountFor(db, c); return acc && metaRemaining(state, settings, acc.key, day) > 0; };
    let nextId = (state.priority || []).find(id => ids.includes(id) && hasQuota(eligible.find(c => c.id === id)));
    if (!nextId && settings.enabled) {
      for (let k = 0; k < state.order.length; k++) {
        const id = state.order[(state.cursor + k) % state.order.length];
        const c = eligible.find(x => x.id === id);
        if (!doneToday(id) && hasQuota(c)) { nextId = id; state.cursor = (state.cursor + k + 1) % state.order.length; break; }
      }
    }
    saveMetaRound(state);
    if (nextId) await startMetaJob(nextId, { manual: (state.priority || []).includes(nextId) });
  }

  // ═══════════════════════════════════════════════════════════════
  // 📅 Régimen de publicación: completar el día con lo disponible y avisar si falta
  // ═══════════════════════════════════════════════════════════════
  async function runRegimeTick() {
    const db = readAgencyDB();
    const cfgQ = contentQueueSettings(db);
    const tomorrow = regimeDayKey(Date.now() + 86_400_000);
    const today = regimeDayKey();
    const state = readMetaRound();
    let changedRound = false;
    for (const client of (db.clients || []).filter(metaEligible)) {
      const clientProdMode = normalizeProductionMode(null, client.autoContentConfig);
      for (const day of [tomorrow]) {
        const st = dayStatus(client, day);
        // a) Feed e historias faltantes: se completan con fotos del cliente sin usar (no en modo 100% fábrica orgánica, y siempre desde mañana para no sobrecargar hoy)
        if (clientProdMode !== 'factory_full') {
          for (const kind of ['feed', 'story']) {
            let missing = st.missing[kind];
            if (missing <= 0) continue;
            const fresh = readAgencyDB();
            const fc = (fresh.clients || []).find(c => c.id === client.id);
            const activeSourceIds = new Set((fc?.posts || []).filter(p => p && (p.status === 'pending_approval' || p.status === 'scheduled') && p.sourceUploadId).map(p => p.sourceUploadId));
            const images = (fc?.uploads || []).filter(u => u.type === 'image' && u.status === 'pending' && u.targetFormat === kind && !activeSourceIds.has(u.id));
            // Siempre desde mañana (startTomorrow: true) para no sumar publicaciones en el día en curso
            const slots = regimeNextSlots(fc, kind, 12, { maxDays: 2, startTomorrow: true })
              .filter(s => regimeDayKey(s) === day)
              .slice(0, Math.min(missing, images.length, 3));
            for (let i = 0; i < slots.length; i++) {
              const up = images[i];
              const copy = await generateCopyAndCtaWithAI({ client: fc, topic: up.notes || fc.niche || '', format: kind === 'story' ? 'story' : 'feed', brief: up.notes || '' }).catch(() => null);
              const nowIso = new Date().toISOString();
              const post = {
                id: `post_${Date.now().toString(36)}_${i}`,
                type: kind === 'story' ? 'story' : 'feed',
                title: (copy?.title || copy?.hook || up.notes || `${kind === 'story' ? 'Historia' : 'Publicación'} ${fc.businessName}`).slice(0, 80),
                caption: copy?.caption || up.notes || '',
                mediaUrl: up.url, mediaUrls: [up.url], sourceUploadId: up.id,
                scheduledAt: slots[i], autoPublish: true,
                status: (cfgQ.autoPublish || fc.requireApproval !== true) ? 'scheduled' : 'pending_approval',
                createdByAgent: `Régimen ${regimeFor(fc).label} · completar el día`,
                likes: 0, comments: 0
              };
              fc.posts = [post, ...(fc.posts || [])];
              up.status = 'used'; up.usedAt = nowIso; up.usedInPostIds = [...(up.usedInPostIds || []), post.id];
              missing--;
            }
            if (slots.length) saveAgencyDB(fresh);
          }
        }
        // b) Faltan reels mañana y no hay videos sin usar: el cliente pasa adelante en la ronda de Meta AI
        if (day === tomorrow && st.missing.reel > 0) {
          const pendingVideos = (client.uploads || []).filter(u => u.type === 'video' && u.status === 'pending').length;
          if (!pendingVideos && !(state.priority || []).includes(client.id) && state.lastRun?.[client.id]?.day !== today) {
            state.priority = [...(state.priority || []), client.id];
            changedRound = true;
          }
        }
      }
    }
    if (changedRound) saveMetaRound(state);

    // c) A las 21 h: aviso de los clientes que no completaron el día
    const hourAR = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires', hour: 'numeric', hour12: false })) % 24;
    const fresh = readAgencyDB();
    if (hourAR >= 21 && fresh.settings?.regimeReportDay !== today) {
      const late = (fresh.clients || []).filter(metaEligible).map(c => ({ c, s: dayStatus(c, today) })).filter(x => x.s.progress < 100);
      fresh.settings = { ...(fresh.settings || {}), regimeReportDay: today };
      if (late.length) {
        addAdminNotification(fresh, {
          clientId: '', clientName: 'Agencia', type: 'regime_report',
          message: `📅 Régimen del día: ${late.length} cliente(s) sin completar — ${late.slice(0, 6).map(x => `${x.c.businessName} ${x.s.progress}% (faltan ${x.s.missing.reel} reel, ${x.s.missing.feed} feed, ${x.s.missing.story} historias)`).join('; ')}.`
        });
      }
      saveAgencyDB(fresh);
    }
  }

  app.get('/api/agency/admin/meta-ai', (req, res) => {
    const db = readAgencyDB();
    const settings = metaAiSettings(db);
    const state = readMetaRound();
    const day = regimeDayKey();
    const eligible = (db.clients || []).filter(metaEligible);
    const order = [...(state.priority || []).filter(id => eligible.some(c => c.id === id)), ...(state.order || []).filter(id => !(state.priority || []).includes(id))];
    let nextMarked = false;
    const rows = order.map(id => eligible.find(c => c.id === id)).filter(Boolean).map(c => {
      const acc = metaAccountFor(db, c);
      const last = state.lastRun?.[c.id];
      const remaining = acc ? metaRemaining(state, settings, acc.key, day) : 0;
      let status = last?.day === day ? 'hecho hoy' : (!acc ? 'sin cuenta' : remaining <= 0 ? 'sin cupo hoy' : 'en espera');
      if (deps.metaJobRunning?.clientId === c.id) status = 'en curso';
      else if (status === 'en espera' && !nextMarked) { status = (state.priority || []).includes(c.id) ? 'siguiente (prioridad)' : 'siguiente'; nextMarked = true; }
      return { clientId: c.id, name: c.businessName, handle: c.igHandle || '', status, account: acc?.label || '—', remaining, lastRun: last || null, template: metaTemplateFor(c).id, session: c.metaAi?.session || '', regime: regimeFor(c).id, today: dayStatus(c, day) };
    });
    const logs = deps.metaJobRunning ? (activeProcesses.get(`${deps.metaJobRunning.clientId}:meta_ai`)?.logs || []).slice(-10) : [];
    res.json({ success: true, settings, running: deps.metaJobRunning, rows, logs, templates: META_TEMPLATE_IDS.map(id => ({ id, label: META_TEMPLATES[id].label })), regimes: REGIME_IDS.map(id => REGIMES[id]) });
  });

  app.put('/api/agency/admin/meta-ai/settings', (req, res) => {
    const b = req.body || {};
    const db = readAgencyDB();
    const cur = metaAiSettings(db);
    db.settings = db.settings || {};
    db.settings.metaAi = {
      enabled: b.enabled === undefined ? cur.enabled : Boolean(b.enabled),
      videosPerAccount: Math.max(1, Math.min(20, Math.trunc(Number(b.videosPerAccount ?? cur.videosPerAccount) || 5))),
      startHour: Math.max(0, Math.min(23, Math.trunc(Number(b.startHour ?? cur.startHour) || 0))),
      pauseMinSec: Math.max(5, Math.trunc(Number(b.pauseMinSec ?? cur.pauseMinSec) || 25)),
      pauseMaxSec: Math.max(5, Math.trunc(Number(b.pauseMaxSec ?? cur.pauseMaxSec) || 45))
    };
    saveAgencyDB(db);
    res.json({ success: true, settings: metaAiSettings(db) });
  });

  /** Configuración de Meta AI y régimen de un cliente. */
  app.put('/api/agency/admin/clients/:id/meta-ai', (req, res) => {
    const b = req.body || {};
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const m = { ...(client.metaAi || {}) };
    if (b.enabled !== undefined) m.enabled = Boolean(b.enabled);
    if (b.template !== undefined) m.template = META_TEMPLATE_IDS.includes(b.template) ? b.template : '';
    if (b.brief !== undefined) m.brief = String(b.brief || '').slice(0, 4000);
    if (b.account !== undefined) m.account = ['auto', 'client', 'agency'].includes(b.account) ? b.account : 'auto';
    if (b.videosPerDay !== undefined) m.videosPerDay = Math.max(1, Math.min(20, Math.trunc(Number(b.videosPerDay) || 5)));
    if (b.account === 'client') delete m.session; // volver a probar la sesión propia
    client.metaAi = m;
    if (b.regime !== undefined) client.regime = REGIME_IDS.includes(b.regime) ? b.regime : '';
    saveAgencyDB(db);
    res.json({ success: true, metaAi: client.metaAi, regime: regimeFor(client).id, today: dayStatus(client) });
  });
  return { metaAccountFor, readMetaRound, saveMetaRound, startMetaJob, metaEligible, runMetaRoundTick, runRegimeTick };
}
