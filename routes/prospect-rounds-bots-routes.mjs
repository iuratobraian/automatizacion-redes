// Ronda automática de prospectos, aprobaciones, ronda de DMs, seguidores y arranque/parada de bots
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { readAgencyDB, saveAgencyDB, computeClientEnabledPanels } from '../agency-manager.mjs';
import { mountFollowRoutes } from '../ig-follow-routes.mjs';
import { watchChild } from '../child-watchdog.mjs';
import { buildOutreachMessage, MESSAGE_VERSION } from '../prospect-search-plan.mjs';
import { localDay, isFollowUpDue, buildFollowUpMessage, personalizeProspectMessageWithAI, outreachVariant } from '../prospect-messages.mjs';
import { resolveClientBrowserConfig } from '../browser-profile-resolver.mjs';
import { isControlEnabled } from '../system-controls.mjs';
import { giftReady } from '../prospect-gift.mjs';
import { applyProspectStatus, contactAt, PROSPECT_STATUSES } from '../prospect-pipeline.mjs';
import { removeGiftFiles } from './prospect-gift-routes.mjs';
import { markProspectCaseOutcome } from '../prospect-cases.mjs';

export function mountProspectRoundsBotsRoutes(app, deps) {
  const {
    agencyProspectAutoSettings, slotAllowed, startAgencyProspectHunt, AP_HOT_SCORE, agencyDmState, controlOn,
    agencyAccountClient, activeBrowsers, countSentToday, activeProcesses, appendLog, buildAgencyDm, __dirname,
    dmRoundsPreparing, commentRoundsPreparing, DM_ROUND_TIMEOUT_MS, BOT_PROCESS_TIMEOUT_MS
  } = deps;

  /** Una vez por día (desde la hora elegida) busca prospectos nuevos sola. La llama el planificador. */
  function runAgencyProspectAutoTick() {
    const db = readAgencyDB();
    if (!isControlEnabled(db, 'agency_prospect_hunter')) return;
    const auto = agencyProspectAutoSettings(db);
    const now = new Date();
    const today = localDay(now); // día local: con UTC, después de las 21 h (AR) ya disparaba la búsqueda de mañana
    if (!auto.enabled || auto.lastRunDate === today || !slotAllowed('prospect_hunter', now)) return;
    const r = startAgencyProspectHunt({ max: auto.max, origin: 'auto' });
    const fresh = readAgencyDB();
    fresh.settings = { ...(fresh.settings || {}), agencyProspectAuto: { ...(fresh.settings?.agencyProspectAuto || {}), ...(r.ok ? { lastRunDate: today, lastSkip: '' } : { lastSkip: `${now.toISOString()} · ${r.error}` }) } };
    saveAgencyDB(fresh);
    console.log(r.ok ? '🎯 [Prospectos] Búsqueda diaria iniciada.' : `🎯 [Prospectos] Búsqueda diaria pospuesta: ${r.error}`);
  }

  app.post('/api/agency/admin/agency-prospects/hunt', (req, res) => {
    const r = startAgencyProspectHunt({ hashtags: req.body?.hashtags, max: req.body?.max, minScore: req.body?.minScore ?? 45, origin: 'manual', nicheId: req.body?.nicheId });
    if (!r.ok) return res.status(r.code).json({ success: false, error: r.error });
    res.json({ success: true, message: r.message });
  });

  // Ejecutar ya la búsqueda del día (mismo camino que la automática)
  app.post('/api/agency/admin/agency-prospects/hunt-today', (req, res) => {
    const r = startAgencyProspectHunt({ max: agencyProspectAutoSettings(readAgencyDB()).max, origin: 'plan' });
    if (!r.ok) return res.status(r.code).json({ success: false, error: r.error });
    res.json({ success: true, message: r.message });
  });

  app.put('/api/agency/admin/agency-prospects/:username', (req, res) => {
    const db = readAgencyDB();
    const p = (db.agencyProspects || []).find(x => x.username === req.params.username);
    if (!p) return res.status(404).json({ success: false, error: 'Prospecto no encontrado' });
    const { status, message, note } = req.body || {};
    if (message !== undefined && String(message).slice(0, 900) !== p.message) {
      p.message = String(message).slice(0, 900);
      p.messageEdited = true; // editado a mano: no se reescribe solo
    }
    if (note !== undefined) p.note = String(note).slice(0, 300);
    if (status && PROSPECT_STATUSES.includes(status) && status !== p.status) {
      // Contacto a mano (copiar y pegar): queda registrado, con su texto, sin descontar del tope diario de la ronda de DMs
      if (['contacted', 'replied', 'client'].includes(status) && !contactAt(p)) { p.contactedWithGift = giftReady(p); p.sentMessage = p.message || ''; }
      applyProspectStatus(p, status);
    }
    saveAgencyDB(db);
    // Contestó o se hizo cliente: el diagnóstico de sus reels de prueba pasa a ser lección del equipo
    if (status) { try { markProspectCaseOutcome(p.username, p.status); } catch {} }
    res.json({ success: true, prospect: p });
  });

  // 🔄 Otro mensaje: arma una versión distinta para ese prospecto
  app.post('/api/agency/admin/agency-prospects/:username/regenerate', (req, res) => {
    const db = readAgencyDB();
    const p = (db.agencyProspects || []).find(x => x.username === req.params.username);
    if (!p) return res.status(404).json({ success: false, error: 'Prospecto no encontrado' });
    p.messageVariant = (Number(p.messageVariant) || 0) + 1;
    p.message = buildOutreachMessage(p, db.settings?.agencyName || 'Karen Studio', { variant: p.messageVariant, senderName: db.settings?.agencySenderName || '' });
    p.messageVersion = MESSAGE_VERSION;
    p.messageEdited = false;
    saveAgencyDB(db);
    res.json({ success: true, message: p.message });
  });

  app.delete('/api/agency/admin/agency-prospects/:username', (req, res) => {
    const db = readAgencyDB();
    db.agencyProspects = (db.agencyProspects || []).filter(x => x.username !== req.params.username);
    saveAgencyDB(db);
    removeGiftFiles(req.params.username);
    res.json({ success: true });
  });

  // ✅ Aprobar lote: pasa a 'approved' las carpetas nuevas más calientes (score >= minScore), hasta `count`.
  app.post('/api/agency/admin/agency-prospects/approve-batch', (req, res) => {
    const db = readAgencyDB();
    const rawMin = Number(req.body?.minScore);
    const minScore = Number.isFinite(rawMin) && req.body?.minScore !== '' && req.body?.minScore != null ? Math.max(0, Math.min(100, rawMin)) : AP_HOT_SCORE;
    const rawCount = Number(req.body?.count);
    if (req.body?.count != null && (!Number.isFinite(rawCount) || rawCount < 1)) return res.status(400).json({ success: false, error: 'No hay carpetas para aprobar en este lote.' });
    const count = Math.min(60, req.body?.count != null ? Math.floor(rawCount) : Number(db.settings?.agencyDmDailyLimit || 15));
    const picked = (db.agencyProspects || [])
      .filter(p => p.status === 'new' && (p.score || 0) >= minScore)
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, count);
    const now = new Date().toISOString();
    for (const p of picked) Object.assign(p, { status: 'approved', approvedAt: now });
    if (picked.length) saveAgencyDB(db);
    res.json({ success: true, approved: picked.length, message: picked.length ? `✅ ${picked.length} carpetas aprobadas (score ≥ ${minScore}).` : `No hay carpetas nuevas con score ≥ ${minScore}.` });
  });

  // Ronda de DMs: primero los SEGUIMIENTOS vencidos (3 días sin respuesta), después los APROBADOS por mayor score.
  // De a uno, con pausas largas y tope diario (primer mensaje + seguimientos suman al mismo tope).
  app.post('/api/agency/admin/agency-prospects/dm-round', (req, res) => {
    if (req.body?.stop) { agencyDmState.stopRequested = true; return res.json({ success: true, message: 'Se detendrá después del mensaje actual.' }); }
    if (!controlOn('agency_prospect_dms')) return res.status(403).json({ success: false, error: 'El envío de DMs a prospectos está deshabilitado en Control del Sistema.' });
    const db = readAgencyDB();
    const acc = agencyAccountClient(db);
    if (!acc) return res.status(400).json({ success: false, error: 'Primero elegí la cuenta de la agencia.' });
    if (agencyDmState.running) return res.status(409).json({ success: false, error: 'Ya hay una ronda de DMs en curso.' });
    if (activeBrowsers.has(acc.id)) return res.status(409).json({ success: false, error: 'El perfil de la cuenta de la agencia está en uso. Esperá a que termine.' });
    const limit = Number(db.settings?.agencyDmDailyLimit || 15);
    const sentToday = countSentToday(db.agencyProspects || []);
    const rawCount = Number(req.body?.count);
    if (req.body?.count != null && (!Number.isInteger(rawCount) || rawCount < 1)) return res.status(400).json({ success: false, error: 'La cantidad de DMs tiene que ser un número entero mayor a 0.' });
    const budget = Math.max(0, Math.min(req.body?.count != null ? rawCount : limit, limit - sentToday));
    const byScore = (a, b) => (b.score || 0) - (a.score || 0);
    const followUps = (db.agencyProspects || []).filter(p => isFollowUpDue(p)).sort(byScore).map(p => ({ ...p, isFollowUp: true }));
    const firsts = (db.agencyProspects || []).filter(p => p.status === 'approved').sort(byScore);
    // Candidatos completos (no recortados): si alguno se saltea por cambiar de estado, su cupo lo usa el siguiente
    const queue = [...followUps, ...firsts];
    if (!budget) return res.status(429).json({ success: false, error: `Ya se enviaron ${sentToday}/${limit} DMs hoy. Mañana sigue.` });
    if (!queue.length) return res.status(400).json({ success: false, error: 'No hay prospectos aprobados ni seguimientos pendientes. Aprobá algunos de la lista primero.' });
    const agencyName = db.settings?.agencyName || 'Karen Studio';
    const planned = queue.slice(0, budget);
    const nFollow = planned.filter(t => t.isFollowUp).length;
    const cfg = resolveClientBrowserConfig(acc);
    const key = 'agency:dm_round';
    const procInfo = { status: 'running', startedAt: new Date().toISOString(), logs: [`💬 Ronda de DMs de la agencia: ${planned.length} mensajes con @${acc.igHandle}`] };
    activeProcesses.set(key, procInfo);
    agencyDmState.running = true;
    agencyDmState.stopRequested = false;
    activeBrowsers.set(acc.id, { status: 'agency_dm', startedAt: new Date().toISOString() });
    (async () => {
      let sent = 0;
      let attempts = 0; // envíos intentados (ok o fallidos): no superan el cupo del día
      const recentSentInRound = [];
      try {
        for (const queued of queue) {
          if (attempts >= budget) break;
          if (agencyDmState.stopRequested) { appendLog(key, '🛑 Ronda detenida.'); break; }
          // La ronda dura 30-75 min: se relee la base antes de cada envío. Si lo marcaste como respondido,
          // cliente, descartado, contactado a mano o lo borraste mientras tanto, se saltea; y se usa el mensaje actualizado.
          const cur = (readAgencyDB().agencyProspects || []).find(x => x.username === queued.username);
          const stillValid = cur && (queued.isFollowUp ? isFollowUpDue(cur) : cur.status === 'approved');
          if (!stillValid) { appendLog(key, `↷ @${queued.username} salteado (cambió de estado).`); continue; }
          const target = { ...cur, isFollowUp: queued.isFollowUp };
          const rawText = target.isFollowUp
            ? buildFollowUpMessage(target, agencyName)
            : (target.message?.trim() || buildAgencyDm(target, agencyName));
          // El mensaje del regalo y el que escribiste a mano salen tal cual los viste; el resto lo varía la IA
          const verbatim = giftReady(target) || (!target.isFollowUp && target.messageEdited);
          const text = verbatim ? rawText : await personalizeProspectMessageWithAI({
            prospect: { ...target, __db: readAgencyDB() },
            agencyName,
            baseMessage: rawText,
            isFollowUp: target.isFollowUp,
            recentMessages: recentSentInRound
          }).catch(() => rawText);
          if (text) recentSentInRound.push(text);
          if (recentSentInRound.length > 6) recentSentInRound.shift();
          appendLog(key, `→ @${target.username}${target.isFollowUp ? ' (seguimiento)' : ''}`);
          let lastLine = '';
          attempts++;
          // Se envía desde TU Chrome personal con Playwriter (el navegador bot está siendo detectado).
          // ig-dm verifica que en tu Chrome esté abierta la cuenta de la agencia antes de escribir.
          const code = await new Promise(resolve => {
            const child = spawn(process.execPath, [
              path.join(__dirname, 'ig-dm.mjs'), `--user=${target.username}`, `--text=${text}`,
              `--account=${acc.igHandle}`, '--my-chrome=1', `--session-file=${cfg.sessionFile}`
            ], { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: acc.igHandle, KS_ROBOT_BROWSER: '0' } });
            procInfo.pid = child.pid;
            // Un DM colgado dejaba la ronda "en curso" para siempre (no se podía lanzar otra hasta reiniciar el puente),
            // y un error al lanzar el proceso no resolvía nunca esta espera.
            watchChild(child, {
              timeoutMs: 8 * 60_000,
              onTimeout: () => { lastLine = 'Se cortó por tiempo (8 min): revisá en Instagram si el DM salió antes de volver a mandarlo.'; },
              onError: error => { lastLine = `No se pudo lanzar el envío: ${error.message}`; resolve(-1); }
            });
            const onOut = (d, isErr) => {
              const t = d.toString().trim();
              if (!t) return;
              appendLog(key, isErr ? `ERR: ${t}` : t);
              const errLines = t.split('\n').filter(l => isErr || /\[ERROR\]/.test(l));
              if (errLines.length) lastLine = errLines.pop().replace(/^(\[[^\]]*\]\s*)+/, '');
            };
            child.stdout.on('data', d => onOut(d, false));
            child.stderr.on('data', d => onOut(d, true));
            child.on('close', resolve);
          });
          const fresh = readAgencyDB();
          const p = (fresh.agencyProspects || []).find(x => x.username === target.username);
          if (p) {
            // Si durante el envío lo marcaste como respondido/cliente/descartado, no se pisa ese estado
            const sentAt = new Date().toISOString();
            if (code === 0 && target.isFollowUp) Object.assign(p, { followUpSentAt: sentAt, followUpMessage: text, followUpMessages: [...(Array.isArray(p.followUpMessages) ? p.followUpMessages : (p.followUpMessage ? [p.followUpMessage] : [])), text].slice(-2), followUpCount: (Number(p.followUpCount) || 0) + 1, lastError: '' });
            else if (code === 0) Object.assign(p, { ...(p.status === 'approved' ? { status: 'contacted' } : {}), contactedAt: sentAt, contactedWithGift: giftReady(target), messageVariant: outreachVariant(target), messageRewritten: !verbatim, channel: 'instagram', sentMessage: text, lastError: '', sentWith: 'chrome-personal' });
            else p.lastError = `El envío falló: ${lastLine.slice(0, 220) || `código ${code}`}`;
            saveAgencyDB(fresh);
          }
          if (code === 0) sent++;
          // Si tu Chrome no está listo (Playwriter apagado o abierta otra cuenta) no sigue intentando con los demás
          if (code !== 0 && /Playwriter|Salteado|Chrome|sesión/i.test(lastLine)) {
            appendLog(key, `⏸ Ronda pausada: ${lastLine}`);
            break;
          }
          // Pausa humana entre mensajes (2 a 5 minutos) para no disparar los límites de Instagram
          if (attempts < budget && queued !== queue[queue.length - 1] && !agencyDmState.stopRequested) await new Promise(r => setTimeout(r, 120_000 + Math.random() * 180_000));
        }
      } finally {
        agencyDmState.running = false;
        activeBrowsers.delete(acc.id);
        procInfo.status = 'completed';
        appendLog(key, `✅ Ronda terminada: ${sent}/${planned.length} enviados.`);
      }
    })();
    res.json({ success: true, message: `Ronda iniciada desde tu Chrome personal (Playwriter) con @${acc.igHandle}: ${planned.length} DMs (${nFollow} seguimientos) con pausas de 2-5 min (tope diario ${limit}).` });
  });

  // Bot de seguir (EN PRUEBA): estado, lista "No te siguen" y ajustes. El arranque usa /bot/run con botType ig_follow.
  mountFollowRoutes(app, { activeProcesses });

  app.post('/api/agency/admin/clients/:id/bot/run', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { botType } = req.body || {};
    const BOT_CONTROL_MAP = {
      ig_publish_feed: 'ig_browser_publish',
      ig_publish_reel: 'ig_browser_publish',
      ig_publish_story: 'ig_browser_publish',
      ig_comments: 'ig_browser_comments',
      dm_monitor: 'ig_browser_dms',
      ig_follow: 'ig_follow_bot'
    };
    const reqControl = BOT_CONTROL_MAP[botType];
    if (reqControl && !controlOn(reqControl)) {
      return res.status(403).json({ success: false, error: 'Este bot está deshabilitado en el Panel de Control del Sistema.' });
    }
    const key = `${client.id}:${botType}`;
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    const commonArgs = [
      `--account=${client.igHandle}`,
      `--client-id=${client.id}`,
      `--profile-dir=${cfg.profileDir}`,
      `--session-file=${cfg.sessionFile}`,
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : [])
    ];

    let scriptFile = '';
    let args = [];

    switch (botType) {
      case 'ig_publish_feed':
        scriptFile = 'ig-publisher.mjs';
        args = ['--type=feed', ...commonArgs];
        break;
      case 'ig_publish_reel':
        scriptFile = 'ig-publisher.mjs';
        args = ['--type=reel', ...commonArgs];
        break;
      case 'ig_publish_story':
        scriptFile = 'ig-publisher.mjs';
        args = ['--type=story', ...commonArgs];
        break;
      case 'ig_comments':
        scriptFile = 'ig-comments-bot.mjs';
        args = commonArgs;
        break;
      case 'dm_monitor':
        scriptFile = 'dm-monitor.mjs';
        args = [...commonArgs, '--once'];
        break;
      case 'threads_quotes':
        scriptFile = 'threads-quotes-bot.mjs';
        args = commonArgs;
        break;
      case 'ig_follow': {
        // Bot de seguir (EN PRUEBA): solo con el módulo habilitado en el perfil, en tu Chrome (Playwriter)
        if (!computeClientEnabledPanels(client).follow) return res.status(403).json({ success: false, error: 'El Bot de seguir no está habilitado en este perfil.' });
        if (activeProcesses.get(key)?.status === 'running') return res.status(409).json({ success: false, error: 'El Bot de seguir ya está trabajando en este perfil.' });
        const mode = ['auto', 'follow', 'unfollow', 'scan'].includes(req.body?.mode) ? req.body.mode : 'auto';
        scriptFile = 'ig-follow-bot.mjs';
        args = [`--client-id=${client.id}`, `--mode=${mode}`, ...(req.body?.once ? ['--once'] : [])];
        break;
      }
      default:
        return res.status(400).json({ success: false, error: `Bot desconocido: ${botType}` });
    }

    const absScript = path.join(__dirname, scriptFile);
    if (!fs.existsSync(absScript)) {
      return res.status(404).json({ success: false, error: `Script no encontrado: ${scriptFile}` });
    }
    // Un bot de cada tipo por cuenta: antes dos clics lanzaban dos procesos sobre las mismas respuestas en cola
    // (DM o comentario enviado dos veces).
    const preparing = (botType === 'dm_monitor' && dmRoundsPreparing.has(client.id))
      || (botType === 'ig_comments' && commentRoundsPreparing.has(client.id));
    if (preparing || activeProcesses.get(key)?.status === 'running') {
      return res.status(409).json({ success: false, error: 'Ese bot ya está corriendo en esta cuenta. Esperá a que termine o detenelo.' });
    }

    const child = spawn(process.execPath, [absScript, ...args], {
      cwd: __dirname,
      env: { ...process.env, IG_ACCOUNT: client.igHandle }
    });

    const procInfo = {
      pid: child.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🤖 Iniciando ${botType} para @${client.igHandle} (PID ${child.pid})...`]
    };
    activeProcesses.set(key, procInfo);

    child.stdout.on('data', d => appendLog(key, d.toString().trim()));
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    // Tiempo máximo para las rondas (DMs, comentarios, frases). El de seguir y los publicadores no se cortan:
    // el de seguir trabaja horas a propósito y cortar una publicación a medias puede duplicarla.
    const botTimeoutMs = ['dm_monitor', 'ig_comments'].includes(botType) ? DM_ROUND_TIMEOUT_MS
      : (botType === 'ig_follow' || String(botType).startsWith('ig_publish_')) ? 0 : BOT_PROCESS_TIMEOUT_MS;
    watchChild(child, {
      timeoutMs: botTimeoutMs,
      onTimeout: () => appendLog(key, `⏱️ ${botType} superó ${Math.round(botTimeoutMs / 60_000)} min y se cortó.`),
      onError: error => { procInfo.status = 'error'; appendLog(key, `No se pudo lanzar ${botType}: ${error.message}`); }
    });
    child.on('close', code => {
      procInfo.status = code === 0 ? 'completed' : 'error';
      appendLog(key, `Finalizado con código ${code}`);
    });

    res.json({
      success: true,
      message: `Bot ${botType} lanzado en tu PC para @${client.igHandle}.`,
      pid: child.pid
    });
  });

  app.post('/api/agency/admin/clients/:id/bot/stop', (req, res) => {
    const { botType } = req.body || {};
    const key = `${req.params.id}:${botType}`;
    const proc = activeProcesses.get(key);
    if (proc && proc.pid) {
      try {
        process.kill(proc.pid, 'SIGTERM');
        proc.status = 'stopped';
        appendLog(key, '🛑 Bot detenido manualmente por Admin.');
      } catch (e) {}
    }
    res.json({ success: true });
  });
  return { runAgencyProspectAutoTick };
}
