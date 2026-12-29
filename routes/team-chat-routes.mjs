// Chat del equipo de IAs: mensajes, cerebro, post-producción y mesa redonda
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import { readAgencyDB } from '../agency-manager.mjs';
import {
  readTeamChat, postTeamMessage, runPostProductionDebrief, runGrowthRoundtable, replyToOwnerMessage
} from '../team-chat-bus.mjs';

export function mountTeamChatRoutes(app, deps) {
  const {
    teamChatPath, contentQueue
  } = deps;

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
