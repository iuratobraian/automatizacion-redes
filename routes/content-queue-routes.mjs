// Cola de contenido: listado, producción en vivo, ajustes, correr y borrar
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { readAgencyDB, DATA_DIR, saveAgencyDB } from '../agency-manager.mjs';
import { DEFAULT_QUEUE_SETTINGS } from '../content-queue.mjs';
import { gapsSummary } from '../karen-agency-vercel/api/_shared/content-gaps.mjs';

export function mountContentQueueRoutes(app, deps) {
  const {
    contentQueue, activeProcesses, contentQueueSettings, queueOrganizer, isSeparateWorkMaterial, queueKindFor,
    runContentQueueTick
  } = deps;

  app.get('/api/agency/admin/content-queue', (req, res) => {
    const db = readAgencyDB();
    const names = new Map((db.clients || []).map(c => [c.id, c.businessName]));
    const items = contentQueue.list().slice(-60).reverse().map(i => ({ ...i, clientName: names.get(i.clientId) || i.clientId }));
    const logs = deps.contentJobRunning ? (activeProcesses.get(`${deps.contentJobRunning.clientId}:content_factory`)?.logs || []).slice(-12) : [];
    res.json({
      success: true,
      settings: contentQueueSettings(db),
      running: deps.contentJobRunning ? { ...deps.contentJobRunning, clientName: names.get(deps.contentJobRunning.clientId) || '' } : null,
      items,
      logs,
      organizer: queueOrganizer.snapshot(),
      // Lo que le falta a cada cuenta para su banco de 30 días, en el orden en que se completa
      gaps: gapsSummary(db.clients || [])
    });
  });

  // Estado EN VIVO para el box "Producción en vivo" del Admin Central (lenguaje claro, sin tecnicismos)
  let _prodLiveCache = { at: 0, payload: null };
  let _prodFeedCache = { mtimeMs: 0, items: [] };
  app.get('/api/agency/admin/production-live', (req, res) => {
    const nowMs = Date.now();
    if (_prodLiveCache.payload && nowMs - _prodLiveCache.at < 3000) {
      return res.json(_prodLiveCache.payload);
    }
    const db = readAgencyDB();
    const clients = db.clients || [];
    const names = new Map(clients.map(c => [c.id, c.businessName || c.igHandle || c.id]));
    const cfg = contentQueueSettings(db);
    const allItems = contentQueue.list();
    const todayIso = new Date().toISOString().slice(0, 10);
    const pendingCount = allItems.filter(i => i && (i.status === 'pending' || i.status === 'queued' || i.status === 'retry')).length;
    const doneTodayCount = allItems.filter(i => i && (i.status === 'done' || i.status === 'completed') && String(i.finishedAt || '').startsWith(todayIso)).length;
    const lastDoneRaw = allItems
      .filter(i => i && (i.status === 'done' || i.status === 'completed' || i.status === 'fallback') && i.finishedAt)
      .sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt))[0] || null;

    const kindLabel = k => (k === 'reel' ? 'Reel' : k === 'carousel' || k === 'carrusel' ? 'Carrusel' : k === 'story' ? 'Historia' : 'Reel + Carrusel');
    const botLabel = b => ({
      content_factory: 'Produciendo videos y carruseles',
      auto_publish: 'Publicando en redes',
      ig_publish: 'Publicando en Instagram',
      story_director: 'Armando historias',
      dm_bot: 'Respondiendo mensajes',
      follow_bot: 'Interacción diaria',
      chatgpt_carousel: 'Armando carrusel'
    }[b] || 'Proceso automático activo');

    const activeBots = [];
    for (const [key, proc] of activeProcesses.entries()) {
      if (!proc || proc.status === 'stopped' || proc.status === 'error') continue;
      const [cid, botType] = String(key).split(':');
      const lastLog = Array.isArray(proc.logs) && proc.logs.length ? String(proc.logs[proc.logs.length - 1]?.text || proc.logs[proc.logs.length - 1] || '').slice(0, 160) : '';
      activeBots.push({
        clientId: cid,
        clientName: names.get(cid) || 'Agencia',
        type: botType,
        label: botLabel(botType),
        startedAt: proc.startedAt || null,
        elapsedSec: proc.startedAt ? Math.max(0, Math.round((Date.now() - Date.parse(proc.startedAt)) / 1000)) : 0,
        lastStep: lastLog
      });
    }

    let running = null;
    if (deps.contentJobRunning) {
      const fLogs = (activeProcesses.get(`${deps.contentJobRunning.clientId}:content_factory`)?.logs || []);
      const lastLine = fLogs.length ? String(fLogs[fLogs.length - 1]?.text || fLogs[fLogs.length - 1] || '').slice(0, 160) : 'Preparando guion y materiales…';
      running = {
        clientId: deps.contentJobRunning.clientId,
        clientName: names.get(deps.contentJobRunning.clientId) || 'Cuenta',
        kind: kindLabel(deps.contentJobRunning.kind),
        startedAt: deps.contentJobRunning.startedAt,
        elapsedSec: deps.contentJobRunning.startedAt ? Math.max(0, Math.round((Date.now() - Date.parse(deps.contentJobRunning.startedAt)) / 1000)) : 0,
        currentStep: lastLine,
        logs: fLogs.slice(-4).map(l => String(l?.text || l || '').slice(0, 160))
      };
    } else if (activeBots.length) {
      const b0 = activeBots[0];
      running = {
        clientId: b0.clientId,
        clientName: b0.clientName,
        kind: b0.label,
        startedAt: b0.startedAt,
        elapsedSec: b0.elapsedSec,
        currentStep: b0.lastStep || 'Trabajando en segundo plano…',
        logs: activeBots.slice(0, 3).map(b => `${b.clientName}: ${b.label}`)
      };
    }

    // Últimas acciones del equipo en la sala Fábrica (con caché por fecha de modificación)
    let recentTeamFeed = _prodFeedCache.items;
    try {
      const histFile = path.join(DATA_DIR, 'team-chat-history.json');
      if (fs.existsSync(histFile)) {
        const mtimeMs = fs.statSync(histFile).mtimeMs;
        if (mtimeMs !== _prodFeedCache.mtimeMs) {
          const hist = JSON.parse(fs.readFileSync(histFile, 'utf8'));
          const list = Array.isArray(hist) ? hist : (hist.messages || hist.rooms?.fabrica || []);
          recentTeamFeed = list
            .filter(m => m && (!m.room || m.room === 'fabrica'))
            .slice(-4)
            .reverse()
            .map(m => ({
              at: m.at || m.createdAt || null,
              text: String(m.text || m.msg || '').slice(0, 180)
            }));
          _prodFeedCache = { mtimeMs, items: recentTeamFeed };
        }
      } else {
        recentTeamFeed = [];
        _prodFeedCache = { mtimeMs: 0, items: [] };
      }
    } catch {}

    const activeAccounts = clients
      .filter(c => c && (c.id === 'cli_mxqq4ux8_185675' || c.id === 'cli_mxdxuhzx_f37b8d' || c.botConfig?.autoPublisher))
      .map(c => c.businessName || c.igHandle || c.id);

    const payload = {
      success: true,
      autoEnabled: Boolean(cfg.enabled),
      autoPublish: Boolean(cfg.autoPublish),
      minScore: Number(cfg.minScore) || 80,
      autoApproveScore: Number(cfg.autoApproveScore) || 85,
      activeAccounts,
      running,
      activeBots,
      pendingCount,
      doneTodayCount,
      lastCompleted: lastDoneRaw ? {
        clientName: names.get(lastDoneRaw.clientId) || 'Cuenta',
        kind: kindLabel(lastDoneRaw.kind),
        finishedAt: lastDoneRaw.finishedAt,
        status: lastDoneRaw.status === 'fallback' ? 'Con observación' : 'Terminada'
      } : null,
      recentTeamFeed,
      checkedAt: new Date().toISOString()
    };
    _prodLiveCache = { at: nowMs, payload };
    res.json(payload);
  });

  app.put('/api/agency/admin/content-queue/settings', (req, res) => {
    const body = req.body || {};
    const db = readAgencyDB();
    const current = contentQueueSettings(db);
    const next = {
      ...(db.settings?.contentQueue || {}),
      enabled: body.enabled === undefined ? current.enabled : Boolean(body.enabled),
      kind: ['auto', 'both', 'reel'].includes(body.kind) ? body.kind : current.kind,
      autoPublish: body.autoPublish === undefined ? current.autoPublish : Boolean(body.autoPublish),
      maxPerJob: Math.max(1, Math.min(8, Math.trunc(Number(body.maxPerJob ?? current.maxPerJob) || 4))),
      geminiVideo: body.geminiVideo === undefined ? current.geminiVideo : Boolean(body.geminiVideo),
      qualityGate: body.qualityGate === undefined ? current.qualityGate : Boolean(body.qualityGate),
      minScore: Math.max(0, Math.min(100, Math.trunc(Number.isFinite(Number(body.minScore ?? current.minScore)) && (body.minScore ?? current.minScore) !== '' ? Number(body.minScore ?? current.minScore) : DEFAULT_QUEUE_SETTINGS.minScore))),
      autoApproveScore: Math.max(50, Math.min(100, Math.trunc(Number.isFinite(Number(body.autoApproveScore ?? current.autoApproveScore)) && (body.autoApproveScore ?? current.autoApproveScore) !== '' ? Number(body.autoApproveScore ?? current.autoApproveScore) : DEFAULT_QUEUE_SETTINGS.autoApproveScore)))
    };
    db.settings = db.settings || {};
    // Al activar la cola solo cuentan los videos subidos desde ese momento
    if (next.enabled && !current.enabled) next.enabledSince = new Date().toISOString();
    db.settings.contentQueue = next;
    saveAgencyDB(db);
    res.json({ success: true, settings: contentQueueSettings(db) });
  });

  /** "Procesar ahora": mete en la cola los videos sin usar de un cliente (aunque sean anteriores) y arranca. */
  app.post('/api/agency/admin/content-queue/run', (req, res) => {
    const db = readAgencyDB();
    const cfg = contentQueueSettings(db);
    const clientId = String(req.body?.clientId || '');
    let added = 0;
    if (clientId) {
      const client = (db.clients || []).find(c => c.id === clientId);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      for (const up of client.uploads || []) {
        if (up.type !== 'video' || up.status === 'used' || up.status === 'trashed' || up.targetFormat === 'logo_business' || isSeparateWorkMaterial(up)) continue;
        if (contentQueue.enqueue({ clientId, uploadId: up.id, kind: queueKindFor(up, cfg, client) })) added++;
      }
    }
    setImmediate(() => runContentQueueTick({ force: true }).catch(e => console.warn('[COLA]', e.message)));
    res.json({ success: true, added, busy: Boolean(deps.contentJobRunning) });
  });

  app.delete('/api/agency/admin/content-queue/:id', (req, res) => {
    res.json({ success: contentQueue.cancel(req.params.id) });
  });
}
