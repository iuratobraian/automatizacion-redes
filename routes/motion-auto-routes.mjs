// «Motion automático»: rutas del panel y horario propio. Es un generador APARTE (no toca historias diarias,
// carruseles automáticos ni la cola de la Fábrica). Se monta desde fabrica-render-routes.mjs, después del
// login de admin (todo /api/agency/admin pide sesión).
import { readAgencyDB, updateAgencyDB, uploadBase64ToCloudinary, saveRawClientUploadFile } from '../agency-manager.mjs';
import { pcAllows } from '../pc-roles.mjs';
import {
  generateMotionAutoForClient, motionAutoConfig, sanitizeMotionAutoConfig, getMotionMemory,
  dueMotionFormats, MOTION_AUTO_SOURCE
} from '../motion-auto-director.mjs';

const TICK_MS = 20 * 60_000;
const ACTIVE = c => c && !c.archived && !['cancelled', 'inactive'].includes(c.status);

export function mountMotionAutoRoutes(app, { renderSceneReelMp4 } = {}) {
  const busy = new Set();

  const uploadFor = clientId => async (buffer, filename, kind) => {
    const mime = kind === 'video' ? 'video/mp4' : 'image/png';
    let url = '';
    for (let attempt = 0; attempt < 2 && !url; attempt++) {
      try { url = (await uploadBase64ToCloudinary(`data:${mime};base64,${buffer.toString('base64')}`, filename, kind === 'video' ? 'video' : 'image'))?.url || ''; } catch {}
    }
    if (!url) url = saveRawClientUploadFile(clientId, filename, buffer)?.url || '';
    return url;
  };

  async function runForClient(clientId, { formats = null, force = false } = {}) {
    if (busy.has(clientId)) return { skipped: 'ocupado' };
    const db = readAgencyDB();
    const c = (db.clients || []).find(x => x.id === clientId);
    if (!c) throw new Error('Cliente no encontrado.');
    if (!force && !motionAutoConfig(c).enabled) return { skipped: 'apagado' };
    if (typeof renderSceneReelMp4 !== 'function') throw new Error('El motor de render no está disponible en este puente.');
    busy.add(clientId);
    try {
      const { createdPosts, nextMemory, formats: done } = await generateMotionAutoForClient(c, {
        formats, library: db.factoryLibrary || null, renderReel: renderSceneReelMp4, upload: uploadFor(clientId), log: m => console.warn(m)
      });
      updateAgencyDB(fresh => {
        const t = (fresh.clients || []).find(x => x.id === clientId);
        if (!t) return;
        t.posts = Array.isArray(t.posts) ? t.posts : [];
        // Mientras se renderizaba pudieron apagar «publicar sin aprobar»: manda la configuración de ahora
        const reviewNow = !motionAutoConfig(t).autoApprove;
        const ids = new Set(t.posts.map(p => p.id));
        const fresh_ = [];
        for (const p of createdPosts) {
          if (ids.has(p.id)) continue;
          ids.add(p.id);
          fresh_.push(reviewNow ? { ...p, status: 'pending_approval', autoPublish: false, holdForReview: true } : p);
        }
        t.posts.unshift(...fresh_);
        t.motionAutoMemory = nextMemory;
      });
      if (createdPosts.length) console.log(`🎞️ [Motion automático] ${c.businessName || c.igHandle || c.id}: ${createdPosts.length} pieza(s) (${done.join(', ')}).`);
      return { created: createdPosts.length, formats: done, posts: createdPosts.map(p => ({ id: p.id, type: p.type, status: p.status, scheduledAt: p.scheduledAt })) };
    } finally {
      busy.delete(clientId);
    }
  }

  app.get('/api/agency/admin/clients/:id/motion-auto', (req, res) => {
    const c = (readAgencyDB().clients || []).find(x => x.id === req.params.id);
    if (!c) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    const mem = getMotionMemory(c);
    const pieces = (c.posts || []).filter(p => p?.source === MOTION_AUTO_SOURCE).slice(0, 30)
      .map(p => ({ id: p.id, type: p.type, status: p.status, scheduledAt: p.scheduledAt, title: p.title, mediaUrl: p.mediaUrl }));
    res.json({ success: true, config: motionAutoConfig(c), due: dueMotionFormats(c), history: mem.history, pieces, running: busy.has(c.id) });
  });

  app.put('/api/agency/admin/clients/:id/motion-auto', (req, res) => {
    const config = sanitizeMotionAutoConfig(req.body?.config || req.body || {});
    let found = false;
    updateAgencyDB(fresh => {
      const t = (fresh.clients || []).find(x => x.id === req.params.id);
      if (!t) return;
      found = true;
      t.motionAutoConfig = config;
    });
    if (!found) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    res.json({ success: true, config });
  });

  // «Generar ahora»: corre en segundo plano (un reel tarda 1–3 min); el panel consulta el GET para ver el avance.
  app.post('/api/agency/admin/clients/:id/motion-auto/run', (req, res) => {
    const allowed = ['reel', 'stories', 'carousel'];
    const formats = [...new Set(Array.isArray(req.body?.formats) ? req.body.formats.filter(f => allowed.includes(f)) : [])];
    const c = (readAgencyDB().clients || []).find(x => x.id === req.params.id);
    if (!c) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    if (!ACTIVE(c)) return res.status(409).json({ success: false, error: 'El cliente está archivado o inactivo.' });
    if (!formats.length) return res.status(400).json({ success: false, error: 'Elegí al menos un formato (poné 1 o más por semana).' });
    if (busy.has(c.id)) return res.status(409).json({ success: false, error: 'Ya está generando para este cliente.' });
    runForClient(c.id, { formats, force: true })
      .catch(err => console.warn(`[Motion automático] ${err.message}`));
    res.status(202).json({ success: true, started: true });
  });

  // Horario propio: cada 20 min revisa los clientes con el piloto prendido y genera lo que toca.
  if (process.env.NODE_ENV !== 'test' && !globalThis.__motionAutoStarted) {
    globalThis.__motionAutoStarted = true;
    const tick = async () => {
      let clients = [];
      try { clients = (readAgencyDB().clients || []).filter(c => ACTIVE(c) && motionAutoConfig(c).enabled && dueMotionFormats(c).length); } catch { return; }
      for (const c of clients) {
        if (!pcAllows('factory_reels', c.id)) continue;
        try { await runForClient(c.id); } catch (err) { console.warn(`[Motion automático] ${c.id}: ${err.message}`); }
      }
    };
    setTimeout(() => { tick(); setInterval(tick, TICK_MS).unref?.(); }, 90_000).unref?.();
  }
}
