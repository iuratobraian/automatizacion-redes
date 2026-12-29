// Chat del equipo de IAs: mensajes, cerebro, post-producción, mesa redonda y chat directo con el encargado de cada sector
import { readAgencyDB, saveAgencyDB } from '../agency-manager.mjs';
import {
  readTeamChat, postTeamMessage, runPostProductionDebrief, runGrowthRoundtable, replyToOwnerMessage, CHAT_DIRECTORY
} from '../team-chat-bus.mjs';
import { auditClientCalendar, optimizeClientCalendar, optimizeAllClientsCalendars } from '../calendar-strategist.mjs';
import { applyProductionMode } from '../content-production-modes.mjs';
import { recordBrainRule } from '../evolution-memory.mjs';
import { buildTrainedSystemPrompt } from '../agency-ai-bible.mjs';
import { callFreeLlmApi } from '../llm-router.mjs';

export const SECTOR_MANAGERS = {
  inicio: {
    sector: 'inicio', label: 'Inicio', agentId: 'gemini-boss', roleKey: 'system_auditor', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Resumen de hoy' },
      { id: 'optimize_all_calendars', label: '✨ Ordenar todos los calendarios' },
      { id: 'save_rule_hint', label: '📌 Dejar una regla' }
    ]
  },
  clientes: {
    sector: 'clientes', label: 'Clientes', agentId: 'lucia-navarro', roleKey: 'marketing_consultant', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado de cuentas' },
      { id: 'optimize_all_calendars', label: '✨ Ordenar todos los calendarios' }
    ]
  },
  todo: {
    sector: 'todo', label: 'Resumen de cuenta', agentId: 'gemini-boss', roleKey: 'system_auditor', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado de la cuenta' },
      { id: 'optimize_calendar', label: '✨ Ordenar calendario' }
    ]
  },
  contenido: {
    sector: 'contenido', label: 'Contenido', agentId: 'sofia-mendoza', roleKey: 'carousel_director', room: 'fabrica',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado de contenido' },
      { id: 'set_mode_factory_full', label: '🏭 100% Fábrica' },
      { id: 'set_mode_client_to_factory', label: '✨ Material → Fábrica' },
      { id: 'set_mode_client_as_is', label: '📤 Usar tal cual' }
    ]
  },
  calendario: {
    sector: 'calendario', label: 'Calendario', agentId: 'sofia-mendoza', roleKey: 'calendar_strategist', room: 'general',
    quickActions: [
      { id: 'optimize_calendar', label: '✨ Ordenar calendario' },
      { id: 'audit_calendar', label: '📊 Revisar horarios' },
      { id: 'toggle_stories', label: '◎ Activar/pausar historias' }
    ]
  },
  publicados: {
    sector: 'publicados', label: 'Publicados', agentId: 'bruno-acosta', roleKey: 'quality_judge', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Resumen publicados' }
    ]
  },
  avatar: {
    sector: 'avatar', label: 'Mi Avatar', agentId: 'tomas-herrera', roleKey: 'video_editor', room: 'fabrica',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado de reels' },
      { id: 'toggle_auto_reels', label: '🎬 Activar/pausar reels auto' }
    ]
  },
  miclon: {
    sector: 'miclon', label: 'Mi Clon', agentId: 'diego-ferreyra', roleKey: 'voice_director', room: 'fabrica',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado de material' }
    ]
  },
  dibujos: {
    sector: 'dibujos', label: 'Dibujos animados', agentId: 'valentina-rios', roleKey: 'cartoon_showrunner', room: 'fabrica',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado del sector' }
    ]
  },
  virales: {
    sector: 'virales', label: 'Virales', agentId: 'martin-pereyra', roleKey: 'viral_researcher', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Resumen del nicho' }
    ]
  },
  mensajes: {
    sector: 'mensajes', label: 'Mensajes', agentId: 'julieta-morales', roleKey: 'dm_assistant', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Sin responder' }
    ]
  },
  whatsapp: {
    sector: 'whatsapp', label: 'WhatsApp', agentId: 'julieta-morales', roleKey: 'dm_assistant', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado de atención' }
    ]
  },
  estadisticas: {
    sector: 'estadisticas', label: 'Estadísticas', agentId: 'bruno-acosta', roleKey: 'quality_judge', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Resumen de métricas' }
    ]
  },
  prospectos: {
    sector: 'prospectos', label: 'Prospectos', agentId: 'nicolas-vega', roleKey: 'prospect_outreach', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado de prospectos' }
    ]
  },
  bots: {
    sector: 'bots', label: 'Bots', agentId: 'lucas-cabrera', roleKey: 'system_auditor', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado de bots' }
    ]
  },
  sala: {
    sector: 'sala', label: 'Sala de Trabajo', agentId: 'sofia-mendoza', roleKey: 'carousel_director', room: 'fabrica',
    quickActions: [
      { id: 'sector_summary', label: '📊 Resumen del equipo' }
    ]
  },
  publicidad: {
    sector: 'publicidad', label: 'Publicidad', agentId: 'mateo-alvarez', roleKey: 'ads_specialist', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado de anuncios' }
    ]
  },
  agencia: {
    sector: 'agencia', label: 'Agencia', agentId: 'bruno-acosta', roleKey: 'marketing_consultant', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Resumen agencia' },
      { id: 'optimize_all_calendars', label: '✨ Ordenar todos los calendarios' }
    ]
  },
  ajustes: {
    sector: 'ajustes', label: 'Ajustes', agentId: 'lucas-cabrera', roleKey: 'system_auditor', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Revisar configuración' },
      { id: 'toggle_stories', label: '◎ Activar/pausar historias' },
      { id: 'toggle_auto_reels', label: '🎬 Activar/pausar reels auto' }
    ]
  },
  tienda: {
    sector: 'tienda', label: 'Tienda', agentId: 'lucia-navarro', roleKey: 'marketing_consultant', room: 'general',
    quickActions: [
      { id: 'sector_summary', label: '📊 Estado comercial' }
    ]
  }
};

export function getSectorManager(sector = 'inicio') {
  const key = String(sector || 'inicio').trim().toLowerCase();
  const base = SECTOR_MANAGERS[key] || SECTOR_MANAGERS.inicio;
  const profile = CHAT_DIRECTORY[base.agentId] || CHAT_DIRECTORY['gemini-boss'];
  return {
    sector: base.sector,
    label: base.label,
    roleKey: base.roleKey,
    room: base.room,
    agentId: profile.id,
    name: profile.name,
    role: profile.role,
    color: profile.color,
    photo: profile.photo,
    quickActions: base.quickActions || []
  };
}

function buildLiveSectorSummary({ sector, client, db }) {
  const clients = Array.isArray(db?.clients) ? db.clients.filter(c => c && !c.archived) : [];
  if (!client) {
    let pendingAppr = 0;
    let unreadDms = 0;
    let scheduledTotal = 0;
    let publishedToday = 0;
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
    for (const c of clients) {
      for (const p of c.posts || []) {
        if (p.status === 'pending_approval') pendingAppr++;
        if (p.status === 'scheduled' || p.status === 'pending_publish') scheduledTotal++;
        if (p.status === 'published' && p.publishedAt && new Date(p.publishedAt).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }) === today) publishedToday++;
      }
      unreadDms += (c.dms || []).filter(d => d.direction === 'received' && !['replied', 'auto_replied', 'filtered_manual'].includes(d.status)).length;
    }
    return `En la agencia tenés ${clients.length} cuenta(s) activa(s): ${publishedToday} publicada(s) hoy, ${scheduledTotal} programada(s) a futuro, ${pendingAppr} esperando tu aprobación y ${unreadDms} mensaje(s) sin responder.`;
  }

  const posts = Array.isArray(client.posts) ? client.posts : [];
  const pub = posts.filter(p => p.status === 'published').length;
  const sched = posts.filter(p => p.status === 'scheduled' || p.status === 'pending_publish').length;
  const pend = posts.filter(p => p.status === 'pending_approval').length;
  const dms = (client.dms || []).filter(d => d.direction === 'received' && !['replied', 'auto_replied', 'filtered_manual'].includes(d.status)).length;
  const comms = (client.comments || []).filter(x => !x.status || x.status === 'pending').length;
  const handle = `@${String(client.igHandle || client.businessName || 'cuenta').replace(/^@/, '')}`;

  if (sector === 'calendario') {
    const a = auditClientCalendar(client);
    const future = Object.entries(a.byDay).filter(([d]) => d > a.today).sort().slice(0, 4);
    const daysLine = future.length
      ? future.map(([d, info]) => `${d.slice(5)}: ${info.total} (${info.feed}F/${info.reel}R/${info.story}H)`).join(' · ')
      : 'sin días futuros cargados aún';
    return `${handle} tiene ${sched} programada(s), ${pend} esperando aprobación y ${a.fixableOverlaps.length} choque(s) por corregir. Próximos días: ${daysLine}.`;
  }
  if (sector === 'mensajes' || sector === 'whatsapp') {
    return `${handle} tiene ${dms} mensaje(s) directo(s) sin responder y ${comms} comentario(s) pendiente(s).`;
  }
  if (sector === 'contenido' || sector === 'avatar' || sector === 'miclon' || sector === 'ajustes') {
    const cfg = client.autoContentConfig || {};
    const modeLabel = cfg.productionMode === 'factory_full' ? '100% Fábrica orgánica' : cfg.productionMode === 'client_as_is' ? 'Usar tal cual' : 'Material → Fábrica';
    return `${handle} está en modo "${modeLabel}". Historias automáticas: ${cfg.autoDailyStories ? 'activas' : 'pausadas'}. Reels automáticos: ${cfg.autoFactoryReels ? 'activos' : 'pausados'}. Material subido: ${(client.uploads || []).filter(u => u.status !== 'trashed').length}.`;
  }
  return `${handle}: ${pub} publicada(s), ${sched} programada(s), ${pend} esperando aprobación, ${dms} mensaje(s) y ${comms} comentario(s) pendientes.`;
}

function detectActionFromText(text = '', sector = '', hasClient = false) {
  const low = String(text || '').toLowerCase();
  if (/orden[aá]|reorgani[cz]|acomod[aá]|rot[aá].*calendario|sin encimar/.test(low)) {
    if (!hasClient || /todos los clientes|todas las cuentas|todos los calendarios/.test(low)) return 'optimize_all_calendars';
    return 'optimize_calendar';
  }
  if (/(revis[aá]|audita|estado|c[oó]mo est[aá]).*calendario|choques|encimad/.test(low) && hasClient) return 'audit_calendar';
  if (/100%\s*f[aá]brica|modo f[aá]brica|f[aá]brica org[aá]nica/.test(low) && hasClient) return 'set_mode_factory_full';
  if (/usar tal cual|tal cual lo sube/.test(low) && hasClient) return 'set_mode_client_as_is';
  if (/material.*f[aá]brica|h[ií]brido/.test(low) && hasClient) return 'set_mode_client_to_factory';
  if (/(activ|prend|paus|desactiv|apag).*historias?/.test(low) && hasClient) return 'toggle_stories';
  if (/(activ|prend|paus|desactiv|apag).*reels?/.test(low) && hasClient) return 'toggle_auto_reels';
  if (/^(regla:|record[aá] que|siempre |nunca |evit[aá] |prioriz[aá] )/i.test(text.trim())) return 'save_rule';
  if (/^(resumen|estado|c[oó]mo venimos|qu[eé] hay hoy)/i.test(text.trim())) return 'sector_summary';
  return '';
}

export async function handleSectorChatRequest({
  sector = 'inicio',
  clientId = '',
  text = '',
  action = '',
  db = null,
  saveDbFn = saveAgencyDB,
  teamChatPath = undefined,
  evolutionPath = undefined,
  callLlmFn = callFreeLlmApi
} = {}) {
  const mgr = getSectorManager(sector);
  const cleanText = String(text || '').trim();
  const resolvedDb = db || readAgencyDB();
  const client = clientId ? (resolvedDb.clients || []).find(c => c.id === clientId) : null;
  const chosenAction = String(action || '').trim() || detectActionFromText(cleanText, mgr.sector, Boolean(client));

  const userDisplay = cleanText || mgr.quickActions.find(a => a.id === chosenAction)?.label || 'Consulta de sector';
  const userMsg = postTeamMessage({
    from: 'owner',
    text: `[${mgr.label}${client ? ` · @${String(client.igHandle || client.businessName).replace(/^@/, '')}` : ''}] ${userDisplay}`,
    tag: mgr.sector,
    room: mgr.room,
    ...(teamChatPath ? { filePath: teamChatPath } : {})
  });

  let replyText = '';
  let engine = 'accion-directa';
  let refreshUi = false;
  let actionExecuted = '';

  if (chosenAction === 'optimize_calendar' && client) {
    const report = optimizeClientCalendar(client, { apply: true });
    if (report.totalMoved > 0) saveDbFn(resolvedDb);
    replyText = `Listo, ya ordené el calendario de @${String(client.igHandle || client.businessName).replace(/^@/, '')} con ritmo rotativo. ${report.summary}`;
    actionExecuted = 'optimize_calendar';
    refreshUi = true;
  } else if (chosenAction === 'optimize_all_calendars') {
    const report = optimizeAllClientsCalendars(resolvedDb, { apply: true, onlyIfNeeded: false });
    if (report.clientsChanged > 0) saveDbFn(resolvedDb);
    replyText = `Listo: revisé ${report.clientsChecked} cuenta(s) y reordené ${report.totalMoved} publicaciones con ritmo rotativo y sin saturar ningún día ni cargar hoy.`;
    actionExecuted = 'optimize_all_calendars';
    refreshUi = true;
  } else if (chosenAction === 'audit_calendar' && client) {
    replyText = buildLiveSectorSummary({ sector: 'calendario', client, db: resolvedDb });
    actionExecuted = 'audit_calendar';
  } else if (['set_mode_factory_full', 'set_mode_client_to_factory', 'set_mode_client_as_is'].includes(chosenAction) && client) {
    const modeMap = {
      set_mode_factory_full: ['factory_full', '100% Fábrica orgánica'],
      set_mode_client_to_factory: ['client_to_factory', 'Material → Fábrica'],
      set_mode_client_as_is: ['client_as_is', 'Usar tal cual']
    };
    const [modeKey, modeName] = modeMap[chosenAction];
    client.autoContentConfig = applyProductionMode(client.autoContentConfig, modeKey);
    saveDbFn(resolvedDb);
    replyText = `Hecho: pasé a @${String(client.igHandle || client.businessName).replace(/^@/, '')} al modo "${modeName}".`;
    actionExecuted = chosenAction;
    refreshUi = true;
  } else if (chosenAction === 'toggle_stories' && client) {
    const prev = Boolean(client.autoContentConfig?.autoDailyStories);
    const next = /activ|prend/i.test(cleanText) ? true : /paus|desactiv|apag/i.test(cleanText) ? false : !prev;
    client.autoContentConfig = { ...(client.autoContentConfig || {}), autoDailyStories: next, updatedAt: new Date().toISOString() };
    saveDbFn(resolvedDb);
    replyText = `Listo: las historias automáticas de @${String(client.igHandle || client.businessName).replace(/^@/, '')} quedaron ${next ? 'ACTIVAS' : 'PAUSADAS'}.`;
    actionExecuted = 'toggle_stories';
    refreshUi = true;
  } else if (chosenAction === 'toggle_auto_reels' && client) {
    const prev = Boolean(client.autoContentConfig?.autoFactoryReels);
    const next = /activ|prend/i.test(cleanText) ? true : /paus|desactiv|apag/i.test(cleanText) ? false : !prev;
    client.autoContentConfig = { ...(client.autoContentConfig || {}), autoFactoryReels: next, updatedAt: new Date().toISOString() };
    saveDbFn(resolvedDb);
    replyText = `Listo: los reels automáticos de @${String(client.igHandle || client.businessName).replace(/^@/, '')} quedaron ${next ? 'ACTIVOS' : 'PAUSADOS'}.`;
    actionExecuted = 'toggle_auto_reels';
    refreshUi = true;
  } else if (chosenAction === 'sector_summary') {
    replyText = buildLiveSectorSummary({ sector: mgr.sector, client, db: resolvedDb });
    actionExecuted = 'sector_summary';
  } else if (chosenAction === 'save_rule' && cleanText.length >= 10) {
    recordBrainRule({
      rule: cleanText.replace(/^(regla:\s*)/i, ''),
      niche: client?.niche || '',
      area: mgr.sector,
      supervisedBy: `${mgr.name} (indicado desde ${mgr.label})`,
      source: 'orden-sector'
    }, evolutionPath ? { filePath: evolutionPath } : undefined);
    replyText = `Perfecto, ya guardé esa indicación en mi memoria del sector "${mgr.label}" para aplicarla desde ahora.`;
    actionExecuted = 'save_rule';
  } else if (chosenAction === 'save_rule_hint') {
    replyText = `Escribime la regla empezando con "Regla:" o "Siempre..." / "Nunca..." y la dejo guardada para que todo el equipo la respete.`;
    actionExecuted = 'save_rule_hint';
  } else {
    // Respuesta natural del especialista del sector con contexto real
    const liveSummary = buildLiveSectorSummary({ sector: mgr.sector, client, db: resolvedDb });
    try {
      const systemPrompt = buildTrainedSystemPrompt(mgr.roleKey, {
        client,
        niche: client?.niche || '',
        format: mgr.sector
      });
      const res = await callLlmFn({
        systemPrompt: `${systemPrompt}\n\nRespondé como ${mgr.name} (${mgr.role}), encargado/a del sector "${mgr.label}". Sé muy claro, cercano y breve (máximo 3 frases, sin tecnicismos ni nombres de archivos).`,
        userPrompt: `Situación actual real: ${liveSummary}\nMensaje de la dueña: "${cleanText}"`,
        temperature: 0.4,
        maxTokens: 260,
        profile: 'fast'
      });
      const raw = String(res?.text || res || '').trim();
      if (raw) {
        replyText = raw.slice(0, 600);
        engine = res?.model || 'freellmapi';
      }
    } catch {}
    if (!replyText) {
      replyText = `Te escucho desde ${mgr.label}. ${liveSummary} Si querés que cambie algo puntual (como ordenar el calendario, cambiar el modo de producción, activar o pausar historias/reels, o guardar una regla con "Regla: ..."), pedímelo directo y lo hago acá.`;
      engine = 'respaldo-local';
    }
  }

  const replyMsg = postTeamMessage({
    from: mgr.agentId,
    text: replyText,
    tag: mgr.sector,
    room: mgr.room,
    engine,
    ...(teamChatPath ? { filePath: teamChatPath } : {})
  });

  return {
    success: true,
    sector: mgr.sector,
    manager: mgr,
    userMsg,
    replyMsg,
    reply: replyText,
    actionExecuted,
    refreshUi,
    engine
  };
}

export function mountTeamChatRoutes(app, deps) {
  const {
    teamChatPath, contentQueue
  } = deps;

  app.get('/api/agency/admin/team-chat/sectors', (_req, res) => {
    const sectors = Object.fromEntries(Object.keys(SECTOR_MANAGERS).map(k => [k, getSectorManager(k)]));
    return res.json({ success: true, sectors });
  });

  app.post('/api/agency/admin/team-chat/sector', async (req, res) => {
    try {
      const body = req.body || {};
      const sector = String(body.sector || 'inicio').trim().toLowerCase();
      const clientId = String(body.clientId || '').trim();
      const text = String(body.text || '').trim();
      const action = String(body.action || '').trim();
      if (!text && !action) {
        return res.status(400).json({ success: false, error: 'Escribí un mensaje o elegí una acción rápida.' });
      }
      const out = await handleSectorChatRequest({ sector, clientId, text, action, teamChatPath });
      return res.json(out);
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || 'No se pudo procesar tu mensaje.' });
    }
  });

  app.get('/api/agency/admin/team-chat', (req, res) => {
    try {
      const limit = Number(req.query?.limit) || 60;
      const room = String(req.query?.room || 'all').trim().toLowerCase();
      return res.json({ success: true, ...readTeamChat({ room, limit, filePath: teamChatPath }) });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/team-chat/brain', (req, res) => {
    try {
      const snap = readTeamChat({ room: 'cerebro', limit: 40, filePath: teamChatPath });
      return res.json({ success: true, brainRules: snap.brainRules || [], messages: snap.messages || [], lastSupervisionAt: snap.lastSupervisionAt });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/team-chat/message', (req, res) => {
    try {
      const { from, text, tag, room, engine } = req.body || {};
      const entry = postTeamMessage({ from, text, tag, room, engine, filePath: teamChatPath });
      if (!entry) return res.status(400).json({ success: false, error: 'Mensaje vacío.' });
      return res.json({ success: true, message: entry });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/team-chat/post-production', async (req, res) => {
    if (deps.roundtableBusy) return res.json({ success: true, queued: false, busy: true });
    deps.roundtableBusy = true;
    try {
      const body = req.body || {};
      const out = await runPostProductionDebrief({
        niche: String(body.niche || '').trim().slice(0, 80) || 'general',
        okCount: Math.max(0, Math.trunc(Number(body.okCount) || 0)),
        failCount: Math.max(0, Math.trunc(Number(body.failCount) || 0)),
        avgScore: body.avgScore != null && Number.isFinite(Number(body.avgScore)) ? Number(body.avgScore) : null,
        issues: Array.isArray(body.issues) ? body.issues.slice(0, 5) : [],
        filePath: teamChatPath
      });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      deps.roundtableBusy = false;
    }
  });

  app.post('/api/agency/admin/team-chat/roundtable', async (req, res) => {
    if (deps.roundtableBusy) return res.status(429).json({ success: false, error: 'Ya hay una ronda de aprendizaje en curso.' });
    deps.roundtableBusy = true;
    try {
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const niche = String(req.body?.niche || '').trim().slice(0, 80);
      const topic = String(req.body?.topic || '').trim().slice(0, 160);
      const out = await runGrowthRoundtable({ niche, topic, db, queueItems, filePath: teamChatPath });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      deps.roundtableBusy = false;
    }
  });

  app.post('/api/agency/admin/team-chat/send', async (req, res) => {
    try {
      const text = String(req.body?.text || '').trim();
      if (!text) return res.status(400).json({ success: false, error: 'Escribí un mensaje para el equipo.' });
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const out = await replyToOwnerMessage({ text, db, queueItems, filePath: teamChatPath });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });
}
