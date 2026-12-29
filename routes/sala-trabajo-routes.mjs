// Sala de trabajo: revisión, estado de ideas, ajustes y prueba de OpenCode
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import path from 'path';
import { DATA_DIR, readAgencyDB, saveAgencyDB } from '../agency-manager.mjs';
import { DEFAULT_QUEUE_SETTINGS } from '../content-queue.mjs';
import { callOpenCodeCli } from '../llm-router.mjs';
import { createSalaTrabajoService } from '../sala-trabajo.mjs';

export function mountSalaTrabajoRoutes(app, deps) {
  const {
    contentQueue
  } = deps;

  // ═══════════════════════════════════════════════════════════════
  // 🏢 Sala de Trabajo — Equipo visible, reportes diarios, cupos y revisión de jefes
  // ═══════════════════════════════════════════════════════════════
  const salaTrabajo = createSalaTrabajoService({
    historyPath: path.join(DATA_DIR, 'sala-trabajo-history.json')
  });

  app.get('/api/agency/admin/sala-trabajo', async (req, res) => {
    try {
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const snapshot = await salaTrabajo.getSnapshot({ db, queueItems });
      return res.json({ success: true, ...snapshot });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/sala-trabajo/review', async (req, res) => {
    try {
      const bossId = String(req.body?.bossId || '').trim();
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const review = await salaTrabajo.runBossReview({ bossId, db, queueItems, origin: 'manual' });
      return res.json({ success: true, review });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/sala-trabajo/idea-status', (req, res) => {
    const ideaId = String(req.body?.ideaId || '').trim();
    const status = String(req.body?.status || '').trim();
    if (!ideaId || !['aplicada', 'descartada', 'pendiente'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Idea o estado inválido' });
    }
    const result = salaTrabajo.updateIdeaStatus(ideaId, status);
    return res.json({ success: result.ok, ...result });
  });

  app.put('/api/agency/admin/sala-trabajo/settings', (req, res) => {
    try {
      const body = req.body || {};
      const db = readAgencyDB();
      db.settings = db.settings || {};
      db.settings.contentQueue = { ...DEFAULT_QUEUE_SETTINGS, ...(db.settings.contentQueue || {}) };
      db.settings.metaRound = { ...(db.settings.metaRound || {}) };
      db.settings.salaTrabajo = { ...(db.settings.salaTrabajo || {}) };
      if (body.autoPublish !== undefined) db.settings.contentQueue.autoPublish = Boolean(body.autoPublish);
      if (body.autoApproveScore !== undefined) {
        const n = Number(body.autoApproveScore);
        if (Number.isFinite(n)) db.settings.contentQueue.autoApproveScore = Math.max(50, Math.min(100, Math.round(n)));
      }
      if (body.minScore !== undefined) {
        const n = Number(body.minScore);
        if (Number.isFinite(n)) db.settings.contentQueue.minScore = Math.max(0, Math.min(100, Math.round(n)));
      }
      if (body.metaRoundEnabled !== undefined) db.settings.metaRound.enabled = Boolean(body.metaRoundEnabled);
      if (['09:00', '18:00', 'manual'].includes(String(body.reviewSchedule || ''))) {
        db.settings.salaTrabajo.reviewSchedule = String(body.reviewSchedule);
      }
      if (body.sectors && typeof body.sectors === 'object') {
        const allowedSectors = new Set(['Contenido', 'Video', 'Diseño', 'Crecimiento', 'Estrategia', 'Relación', 'Técnica']);
        const nextSectors = { ...(db.settings.salaTrabajo.sectors || {}) };
        for (const [k, v] of Object.entries(body.sectors)) {
          if (!allowedSectors.has(k) || !v || typeof v !== 'object') continue;
          nextSectors[k] = {
            active: v.active !== undefined ? Boolean(v.active) : true,
            engine: String(v.engine || '').slice(0, 80)
          };
        }
        db.settings.salaTrabajo.sectors = nextSectors;
      }
      saveAgencyDB(db);
      return res.json({
        success: true,
        settings: {
          autoPublish: Boolean(db.settings.contentQueue.autoPublish),
          autoApproveScore: Number(db.settings.contentQueue.autoApproveScore) || 85,
          minScore: Number(db.settings.contentQueue.minScore) || 80,
          metaRoundEnabled: Boolean(db.settings.metaRound.enabled),
          reviewSchedule: String(db.settings.salaTrabajo.reviewSchedule || '09:00'),
          sectors: db.settings.salaTrabajo.sectors || {}
        }
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/sala-trabajo/test-opencode', async (req, res) => {
    try {
      const out = await callOpenCodeCli({
        systemPrompt: 'Sos Lucas Cabrera, auditor de Studio KS Marketing. Respondé en una frase corta y simple en español sin tecnicismos.',
        userPrompt: 'Confirmá que estás activo y listo para auditar la agencia.',
        timeoutMs: 25_000
      });
      if (!out?.text) return res.status(503).json({ success: false, error: 'OpenCode no respondió en este momento.' });
      return res.json({ success: true, model: out.model, reply: out.text.slice(0, 260) });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });
  return { salaTrabajo };
}
