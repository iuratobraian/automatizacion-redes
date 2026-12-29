// Caza de prospectos y DMs por API (sincronizar y responder sin leer)
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import path from 'path';
import { spawn } from 'child_process';
import { readAgencyDB, saveAgencyDB, analyzeAndReplyDm, addAdminNotification } from '../agency-manager.mjs';
import { watchChild } from '../child-watchdog.mjs';
import { todaysSearch, buildOutreachMessage, MESSAGE_VERSION, capProspects } from '../prospect-search-plan.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';
import { resolveMetaConfig, getInstagramConversations, sendInstagramReply } from '../meta-instagram-api.mjs';
import { buildSetterCoachingHint } from '../setter-analytics.mjs';

export function mountProspectHuntDmsApi(app, deps) {
  const {
    agencyAccountClient, activeProcesses, activeBrowsers, agencyProspectAutoSettings, __dirname,
    BOT_PROCESS_TIMEOUT_MS, appendLog, controlOn
  } = deps;

  /** Lanza el buscador con la cuenta de la agencia. Sin hashtags usa el nicho del día del plan de búsqueda. */
  function startAgencyProspectHunt({ hashtags = '', max = 25, minScore = 45, origin = 'manual', nicheId = '' } = {}) {
    const db = readAgencyDB();
    const acc = agencyAccountClient(db);
    if (!acc) return { ok: false, code: 400, error: 'Primero elegí la cuenta de la agencia.' };
    const key = 'agency:prospect_hunt';
    if (activeProcesses.get(key)?.status === 'running') return { ok: false, code: 409, error: 'Ya hay una búsqueda en curso.' };
    if (activeBrowsers.has(acc.id)) return { ok: false, code: 409, error: 'El perfil de la cuenta de la agencia está abierto. Cerralo primero.' };
    const cfg = resolveClientBrowserConfig(acc);
    const known = [...(db.agencyProspects || []).map(p => p.username), ...(db.clients || []).map(c => c.igHandle)].filter(Boolean);
    const plan = todaysSearch(new Date(), agencyProspectAutoSettings(db).countries, db.settings?.agencyProspectNiches || [], String(nicheId || '').slice(0, 80));
    if (!plan.hashtags.length && !String(hashtags || '').trim()) return { ok: false, code: 400, error: 'Ese rubro no tiene hashtags para los países elegidos.' };
    const customTags = String(hashtags || '').slice(0, 300).trim();
    const tags = customTags || plan.hashtags.join(',');
    const agencyName = db.settings?.agencyName || 'Karen Studio';
    const run = { id: `run_${Date.now()}`, date: new Date().toISOString(), origin, niche: customTags ? 'Hashtags elegidos a mano' : plan.nicheLabel, hashtags: tags, found: 0, status: 'running' };
    db.agencyProspectRuns = [run, ...(db.agencyProspectRuns || [])].slice(0, 60);
    saveAgencyDB(db);
    const args = [
      path.join(__dirname, 'agency-prospect-hunter.mjs'),
      `--profile-dir=${cfg.profileDir}`, `--session-file=${cfg.sessionFile}`,
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
      `--hashtags=${tags}`, `--max=${Number(max) || 25}`, `--min-score=${Number(minScore ?? 45)}`,
      `--exclude=${known.join(',')}`
    ];
    activeBrowsers.set(acc.id, { status: 'prospect_hunt', startedAt: new Date().toISOString() });
    const child = spawn(process.execPath, args, { cwd: __dirname, env: process.env });
    const procInfo = { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`🎯 Buscando prospectos (${origin === 'auto' ? 'automático diario' : 'manual'}): #${tags.split(',').join(' #')}`] };
    activeProcesses.set(key, procInfo);
    let buffer = '';
    let found = 0;
    const saveRun = (patch) => {
      const fresh = readAgencyDB();
      const r = (fresh.agencyProspectRuns || []).find(x => x.id === run.id);
      if (r) { Object.assign(r, patch); saveAgencyDB(fresh); }
    };
    // Si la búsqueda se cuelga, la cuenta quedaba ocupada (activeBrowsers) hasta reiniciar el puente.
    watchChild(child, {
      timeoutMs: BOT_PROCESS_TIMEOUT_MS,
      onTimeout: () => appendLog(key, `⏱️ La búsqueda pasó ${BOT_PROCESS_TIMEOUT_MS / 60_000} min: la corto.`),
      onError: (err) => {
        appendLog(key, `ERR: no pude lanzar la búsqueda: ${err.message}`);
        activeBrowsers.delete(acc.id);
        procInfo.status = 'error';
        saveRun({ status: 'error', found, error: String(err.message).slice(0, 200) });
      }
    });
    child.stdout.on('data', d => {
      buffer += d.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('PROSPECT:')) { if (line.trim()) appendLog(key, line.trim()); continue; }
        try {
          const p = JSON.parse(line.slice(9));
          const fresh = readAgencyDB();
          fresh.agencyProspects = fresh.agencyProspects || [];
          if (!fresh.agencyProspects.some(x => x.username === p.username)) {
            found++;
            fresh.agencyProspects.unshift({ ...p, status: 'new', message: buildOutreachMessage({ ...p, niche: run.niche }, agencyName), messageVersion: MESSAGE_VERSION, foundAt: new Date().toISOString(), runId: run.id, niche: run.niche, ...(customTags ? {} : { nicheId: plan.niche }), addedBy: 'bot' });
            fresh.agencyProspects = capProspects(fresh.agencyProspects);
            const r = (fresh.agencyProspectRuns || []).find(x => x.id === run.id);
            if (r) r.found = found;
            saveAgencyDB(fresh);
            appendLog(key, `➕ @${p.username} (puntaje ${p.score})`);
          }
        } catch {}
      }
    });
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', code => {
      activeBrowsers.delete(acc.id);
      procInfo.status = code === 0 ? 'completed' : 'error';
      saveRun({ status: code === 0 ? 'completed' : 'error', found, ...(code !== 0 ? { error: String((procInfo.logs || []).slice(-1)[0] || `código ${code}`).slice(0, 200) } : {}) });
    });
    return { ok: true, message: `Buscando prospectos con @${acc.igHandle} en #${tags.split(',').join(' #')}... aparecen como carpetas a medida que se encuentran.` };
  }

  /** Lee DMs recibidos por la API oficial de Meta (sin navegador) y los guarda en la bandeja del cliente. */
  async function syncClientDmsViaApi(clientId) {
    if (!controlOn('meta_api_dm_sync')) return { ok: false, skipped: true, error: 'Lectura de DMs por API deshabilitada en Control del Sistema.' };
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return { ok: false, error: 'Cliente no encontrado' };
    if (!client.metaInstagram?.accessToken) return { ok: false, error: 'Esta cuenta no tiene la API oficial de Meta conectada.' };
    const metaCfg = resolveMetaConfig(db.settings);
    const selfId = String(client.metaInstagram.igUserId || '');
    const selfHandle = String(client.igHandle || '').replace(/^@/, '').toLowerCase();
    const threads = await getInstagramConversations({
      accessToken: client.metaInstagram.accessToken,
      igUserId: client.metaInstagram.igUserId || 'me',
      limit: 25,
      messagesPerThread: 15,
      apiVersion: metaCfg.apiVersion
    });
    const fresh = readAgencyDB();
    const fc = (fresh.clients || []).find(c => c.id === clientId);
    if (!fc) return { ok: false, error: 'Cliente no encontrado' };
    fc.dms = Array.isArray(fc.dms) ? fc.dms : [];
    const seen = new Set(fc.dms.map(d => d.igMessageId).filter(Boolean));
    let added = 0;
    for (const thread of threads) {
      const participants = Array.isArray(thread?.participants?.data) ? thread.participants.data : [];
      const other = participants.find(p => String(p.id || '') !== selfId && String(p.username || '').toLowerCase() !== selfHandle) || participants[0] || {};
      const msgs = Array.isArray(thread?.messages?.data) ? thread.messages.data : [];
      for (const m of msgs) {
        if (!m?.id || seen.has(m.id) || !m.message) continue;
        const fromId = String(m.from?.id || '');
        const fromUser = String(m.from?.username || other.username || 'usuario').replace(/^@/, '');
        const isOutgoing = (selfId && fromId === selfId) || (selfHandle && fromUser.toLowerCase() === selfHandle);
        fc.dms.unshift({
          id: `dm_api_${m.id.slice(-14)}`,
          igMessageId: m.id,
          igThreadId: thread.id || '',
          igSenderId: isOutgoing ? String(other.id || '') : fromId,
          direction: isOutgoing ? 'sent' : 'received',
          username: isOutgoing ? String(other.username || fromUser).replace(/^@/, '') : fromUser,
          message: String(m.message).slice(0, 1200),
          timestamp: m.created_time || thread.updated_time || new Date().toISOString(),
          status: isOutgoing ? 'sent' : 'unread',
          via: 'meta_api'
        });
        seen.add(m.id);
        added++;
      }
    }
    fc.dms.sort((a, b) => (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0));
    fc.dms = fc.dms.slice(0, 400);
    fc.lastDmApiSyncAt = new Date().toISOString();
    saveAgencyDB(fresh);
    return { ok: true, threads: threads.length, added, total: fc.dms.length };
  }

  /** Responde automáticamente DMs entrantes sin leer (API oficial, ventana <24 h) usando el Agente Setter consultivo. */
  async function autoReplyUnreadDmsViaApi(clientId, { maxReplies = 5 } = {}) {
    if (!controlOn('meta_api_dm_agent')) return { ok: false, skipped: true, replied: 0 };
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client?.metaInstagram?.accessToken) return { ok: false, replied: 0 };
    const excluded = new Set((Array.isArray(client.dmExcludedUsers) ? client.dmExcludedUsers : []).map(u => String(u || '').replace(/^@/, '').toLowerCase()).filter(Boolean));
    const cutoff = Date.now() - 23 * 3600_000;
    const allDms = Array.isArray(client.dms) ? client.dms : [];
    const latestSentByUser = new Map();
    for (const d of allDms) {
      if (d.direction !== 'sent') continue;
      const u = String(d.username || '').replace(/^@/, '').toLowerCase();
      const ts = Date.parse(d.timestamp || 0) || 0;
      if (u && ts > (latestSentByUser.get(u) || 0)) latestSentByUser.set(u, ts);
    }
    const pendingByUser = new Map();
    for (const d of allDms) {
      // Estricto: SOLO responder a mensajes recibidos iniciados por el usuario, dentro de la ventana de 23 h (límite Meta: 24 h). Nunca mensajes en frío.
      if (d.direction !== 'received' || d.via !== 'meta_api' || d.status !== 'unread' || !d.igSenderId) continue;
      const u = String(d.username || '').replace(/^@/, '').toLowerCase();
      if (!u || excluded.has(u)) continue;
      const ts = Date.parse(d.timestamp || 0) || 0;
      if (!ts || ts < cutoff) continue;
      if ((latestSentByUser.get(u) || 0) >= ts) continue;
      if (!pendingByUser.has(u)) pendingByUser.set(u, d);
    }
    const targets = [...pendingByUser.values()].slice(0, maxReplies);
    if (!targets.length) return { ok: true, replied: 0, flagged: 0 };
    const metaCfg = resolveMetaConfig(db.settings);
    const coachingHint = buildSetterCoachingHint(db, { niche: client.niche || '', country: client.country || '' });
    const recentReplies = allDms.filter(d => d.direction === 'sent').map(d => d.message).filter(Boolean).slice(0, 12);
    let replied = 0;
    let flagged = 0;
    for (const dm of targets) {
      const uKey = String(dm.username || '').replace(/^@/, '').toLowerCase();
      const threadHistory = allDms
        .filter(x => String(x.username || '').replace(/^@/, '').toLowerCase() === uKey)
        .slice(0, 8)
        .reverse()
        .map(x => ({ direction: x.direction, text: x.message }));
      let out;
      try {
        out = await analyzeAndReplyDm({
          client,
          incomingText: dm.message,
          senderUsername: dm.username,
          threadHistory,
          recentReplies,
          coachingHint
        });
      } catch {
        continue;
      }
      if (!out?.reply) continue;
      if (out.blockedInjection || out.needsHuman) {
        const fresh = readAgencyDB();
        const fc = (fresh.clients || []).find(c => c.id === clientId);
        const fd = fc?.dms?.find(x => x.id === dm.id);
        if (fd) {
          fd.status = 'filtered_manual';
          fd.aiSuggestedReply = out.reply;
          addAdminNotification(fresh, {
            clientId: fc.id,
            clientName: fc.businessName || fc.igHandle,
            type: 'dm_review',
            message: `💬 DM de @${dm.username} requiere revisión manual (${out.summary || 'marcado por el filtro de seguridad'}).`
          });
          saveAgencyDB(fresh);
          flagged++;
        }
        continue;
      }
      try {
        await sendInstagramReply({
          accessToken: client.metaInstagram.accessToken,
          igUserId: client.metaInstagram.igUserId || 'me',
          recipientId: dm.igSenderId,
          message: out.reply,
          apiVersion: metaCfg.apiVersion
        });
        const fresh = readAgencyDB();
        const fc = (fresh.clients || []).find(c => c.id === clientId);
        if (fc) {
          fc.dms = Array.isArray(fc.dms) ? fc.dms : [];
          const fd = fc.dms.find(x => x.id === dm.id);
          if (fd) {
            fd.status = 'auto_replied';
            fd.hotLead = Boolean(out.hotLead);
            fd.aiIntent = out.intent || '';
          }
          fc.dms.unshift({
            id: `dm_setter_${Date.now().toString(36)}_${replied}`,
            igSenderId: dm.igSenderId,
            igThreadId: dm.igThreadId || '',
            direction: 'sent',
            username: dm.username,
            message: out.reply,
            timestamp: new Date().toISOString(),
            status: 'sent',
            via: 'meta_api_setter'
          });
          fc.metrics = fc.metrics || {};
          fc.metrics.dmsSent = (fc.metrics.dmsSent || 0) + 1;
          if (out.hotLead) {
            addAdminNotification(fresh, {
              clientId: fc.id,
              clientName: fc.businessName || fc.igHandle,
              type: 'hot_lead_dm',
              message: `🔥 Lead caliente en @${fc.igHandle} (@${dm.username}): "${String(dm.message || '').slice(0, 100)}" — El setter ya respondió.`
            });
          }
          saveAgencyDB(fresh);
          recentReplies.unshift(out.reply);
          replied++;
        }
      } catch (sendErr) {
        console.warn(`💬 [SETTER API] @${client.igHandle} → @${dm.username}: ${sendErr.message}`);
      }
    }
    return { ok: true, replied, flagged };
  }

  app.post('/api/agency/admin/clients/:id/dms/sync-api', async (req, res) => {
    try {
      const r = await syncClientDmsViaApi(req.params.id);
      if (!r.ok) return res.status(r.skipped ? 403 : 400).json({ success: false, error: r.error });
      const autoAgent = req.body?.autoReply !== false ? await autoReplyUnreadDmsViaApi(req.params.id) : { replied: 0, flagged: 0 };
      res.json({ success: true, ...r, autoReplied: autoAgent.replied || 0, flaggedForReview: autoAgent.flagged || 0 });
    } catch (err) {
      res.status(502).json({ success: false, error: `Meta API no devolvió DMs: ${err.message}` });
    }
  });
  return { startAgencyProspectHunt, syncClientDmsViaApi, autoReplyUnreadDmsViaApi };
}
