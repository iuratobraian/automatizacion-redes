/**
 * ig-follow-routes.mjs — Rutas del panel del Bot de seguir (EN PRUEBA). Solo en el puente de la PC:
 * el bot usa tu Chrome y su estado vive en .agent/ig-follow/<cuenta>.json.
 *
 *   GET  /api/agency/admin/clients/:id/follow          estado, listas y log del bot
 *   PUT  /api/agency/admin/clients/:id/follow/config   ajustes (validados; no se pueden pasar los topes duros)
 *   POST /api/agency/admin/clients/:id/follow/list     { action: protect|unprotect|queue|unqueue, usernames: [] }
 *
 * Arrancar/detener: POST /bot/run y /bot/stop con botType "ig_follow" (y mode auto|follow|unfollow|scan).
 */
import { readAgencyDB, computeClientEnabledPanels } from './agency-manager.mjs';
import { loadState, saveState, updateConfig, summarize, protectUser, queueUnfollow, normalizeUsername } from './ig-follow-engine.mjs';

const LIST_ACTIONS = new Set(['protect', 'unprotect', 'queue', 'unqueue']);

function findClient(id) {
  const db = readAgencyDB();
  return (db.clients || []).find(c => c.id === id) || null;
}

export function mountFollowRoutes(app, { activeProcesses = new Map() } = {}) {
  const ctx = (req, res, { needEnabled = true } = {}) => {
    const client = findClient(req.params.id);
    if (!client) { res.status(404).json({ success: false, error: 'Cliente no encontrado' }); return null; }
    const handle = normalizeUsername(client.igHandle);
    if (!handle) { res.status(400).json({ success: false, error: 'El perfil no tiene @ de Instagram cargado' }); return null; }
    const enabled = Boolean(computeClientEnabledPanels(client).follow);
    if (needEnabled && !enabled) { res.status(403).json({ success: false, error: 'El Bot de seguir no está habilitado en este perfil' }); return null; }
    return { client, handle, enabled };
  };

  app.get('/api/agency/admin/clients/:id/follow', (req, res) => {
    const c = ctx(req, res, { needEnabled: false });
    if (!c) return;
    if (!c.enabled) return res.json({ success: true, enabled: false });
    const proc = activeProcesses.get(`${c.client.id}:ig_follow`);
    res.json({
      success: true,
      enabled: true,
      running: proc?.status === 'running',
      logs: (proc?.logs || []).slice(-40),
      summary: summarize(loadState(c.handle))
    });
  });

  app.put('/api/agency/admin/clients/:id/follow/config', (req, res) => {
    const c = ctx(req, res);
    if (!c) return;
    const state = loadState(c.handle);
    updateConfig(state, req.body || {});
    saveState(state);
    res.json({ success: true, summary: summarize(state) });
  });

  app.post('/api/agency/admin/clients/:id/follow/list', (req, res) => {
    const c = ctx(req, res);
    if (!c) return;
    const { action, usernames } = req.body || {};
    if (!LIST_ACTIONS.has(action)) return res.status(400).json({ success: false, error: 'Acción inválida' });
    const list = (Array.isArray(usernames) ? usernames : [usernames]).slice(0, 2000);
    const state = loadState(c.handle);
    let changed = 0;
    for (const u of list) {
      const ok = action === 'protect' ? protectUser(state, u, true)
        : action === 'unprotect' ? protectUser(state, u, false)
          : queueUnfollow(state, u, action === 'queue');
      if (ok) changed++;
    }
    saveState(state);
    res.json({ success: true, changed, summary: summarize(state) });
  });
}
