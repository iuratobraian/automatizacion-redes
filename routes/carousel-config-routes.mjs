// Carruseles: fechas libres e inserción atómica, calendario, modo de producción, dibujos y bloqueos de proveedores de IA
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import path from 'path';
import { optimizeClientCalendar, optimizeAllClientsCalendars } from '../calendar-strategist.mjs';
import { readAgencyDB, saveAgencyDB, DATA_DIR, updateAgencyDB } from '../agency-manager.mjs';
import { createCartoonStore, clientEntry as cartoonClientEntry } from '../cartoon-routes.mjs';
import { CONTENT_PRODUCTION_MODES, applyProductionMode, normalizeProductionMode } from '../content-production-modes.mjs';
import { localDay } from '../prospect-messages.mjs';
import { formatChatgptResetLabel, getChatgptCooldown, nextLocalMidnight, recordChatgptCooldown } from '../chatgpt-carousel-bot.mjs';

export function mountCarouselConfigRoutes(app, deps) {
  const {
    getClientTokenFromReq
  } = deps;

  const autoCarouselBusy = new Set();
  const pickNextFreeCarouselDateIso = (existingPosts = [], usedDayKeys = new Set(), now = new Date()) => {
    const busyDays = new Set(usedDayKeys);
    for (const p of existingPosts) {
      if (!p || p.status === 'archived' || p.status === 'discarded') continue;
      if (p.type !== 'carousel') continue;
      if (!p.scheduledAt) continue;
      const d = new Date(p.scheduledAt);
      if (Number.isFinite(d.getTime())) busyDays.add(d.toISOString().slice(0, 10));
    }
    const cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 22, 0, 0, 0));
    for (let i = 0; i < 365; i++) {
      const dayKey = cursor.toISOString().slice(0, 10);
      if (!busyDays.has(dayKey)) {
        usedDayKeys.add(dayKey);
        return cursor.toISOString();
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return cursor.toISOString();
  };

  const insertNewCarouselsAtomic = (clientId, created) => {
    if (!Array.isArray(created) || !created.length) return [];
    const fresh = readAgencyDB();
    const target = (fresh.clients || []).find(x => x.id === clientId);
    if (!target) return [];
    target.posts = Array.isArray(target.posts) ? target.posts : [];
    const existingGids = new Set(target.posts.filter(p => p && p.status !== 'archived' && p.groupId).map(p => String(p.groupId)));
    const batchGids = new Set();
    const toAdd = [];
    for (const p of created) {
      if (!p) continue;
      const gid = p.groupId ? String(p.groupId) : '';
      if (gid && (existingGids.has(gid) || batchGids.has(gid))) continue;
      if (gid) batchGids.add(gid);
      toAdd.push(p);
    }
    if (!toAdd.length) return [];
    const usedDayKeys = new Set();
    for (const p of toAdd) {
      if (!p.scheduledAt) {
        p.scheduledAt = pickNextFreeCarouselDateIso(target.posts, usedDayKeys);
      } else {
        const d = new Date(p.scheduledAt);
        if (Number.isFinite(d.getTime())) usedDayKeys.add(d.toISOString().slice(0, 10));
      }
      if (!p.status || p.status === 'pending_approval') {
        p.status = 'scheduled';
      }
      if (p.status === 'scheduled') {
        if (p.autoPublish === undefined) p.autoPublish = true;
        if (!p.approvedAt) p.approvedAt = new Date().toISOString();
      }
    }
    target.posts.unshift(...toAdd);
    saveAgencyDB(fresh);
    return toAdd;
  };

  // ── IA Organizadora Estratégica de Calendario ────────────────────────────
  app.post('/api/agency/admin/clients/:id/calendar/optimize', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const dryRun = req.query.dryRun === '1' || req.body?.dryRun === true;
      const onlyCarousels = req.body?.onlyCarousels === true;
      const report = optimizeClientCalendar(client, { apply: !dryRun, onlyCarousels });
      if (!dryRun && report.totalMoved > 0) saveAgencyDB(db);
      return res.json({ success: true, dryRun, ...report });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || 'No se pudo optimizar el calendario.' });
    }
  });

  app.post('/api/agency/admin/calendar/optimize-all', (req, res) => {
    try {
      const db = readAgencyDB();
      const dryRun = req.query.dryRun === '1' || req.body?.dryRun === true;
      const onlyIfNeeded = req.body?.onlyIfNeeded !== false;
      const report = optimizeAllClientsCalendars(db, { apply: !dryRun, onlyIfNeeded });
      if (!dryRun && report.clientsChanged > 0) saveAgencyDB(db);
      return res.json({ success: true, dryRun, ...report });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || 'No se pudieron optimizar los calendarios.' });
    }
  });

  // Sincroniza el modo automático de dibujos animados en Google Flow (.agent/cartoon.json) sin pisar datos previos
  const cartoonStoreSync = createCartoonStore(path.join(DATA_DIR, 'cartoon.json'));
  function syncCartoonConfigForClient(clientId, autoCartoonFlow) {
    try {
      cartoonStoreSync.update(d => {
        const entry = cartoonClientEntry(d, clientId);
        if (autoCartoonFlow) {
          entry.enabled = true;
          entry.modo = 'auto';
        } else {
          entry.modo = 'manual';
        }
      });
    } catch (e) {
      console.warn('[CARTOON-SYNC]', clientId, e.message);
    }
  }

  // Selector de los 3 modos de producción por el propio cliente
  app.put('/api/agency/client/content-production-mode', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const mode = String(req.body?.mode || '').trim();
    if (!CONTENT_PRODUCTION_MODES[mode]) {
      return res.status(400).json({ success: false, error: 'Modo inválido. Elegí client_as_is, client_to_factory o factory_full.' });
    }
    client.autoContentConfig = applyProductionMode(client.autoContentConfig, mode);
    saveAgencyDB(db);
    syncCartoonConfigForClient(client.id, client.autoContentConfig.autoCartoonFlow === true);
    return res.json({
      success: true,
      productionMode: client.autoContentConfig.productionMode,
      autoContentConfig: client.autoContentConfig
    });
  });

  // Interruptores por cliente: 3 modos de producción + Reels/Carruseles/Historias/Avatar/IA/Cloudflare/Flow
  app.put('/api/agency/admin/clients/:id/auto-content-config', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const out = updateAgencyDB((db) => {
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return null;
      const prev = client.autoContentConfig && typeof client.autoContentConfig === 'object' ? client.autoContentConfig : {};
      const base = body.productionMode && CONTENT_PRODUCTION_MODES[String(body.productionMode).trim()]
        ? applyProductionMode(prev, String(body.productionMode).trim())
        : { ...prev };
      const next = {
        ...base,
        useClientReelsFolder: body.useClientReelsFolder !== undefined ? Boolean(body.useClientReelsFolder) : (base.useClientReelsFolder !== false),
        autoCarouselsFromFeed: body.autoCarouselsFromFeed !== undefined ? Boolean(body.autoCarouselsFromFeed) : Boolean(base.autoCarouselsFromFeed),
        autoDailyStories: body.autoDailyStories !== undefined ? Boolean(body.autoDailyStories) : Boolean(base.autoDailyStories),
        autoAvatarDaily: body.autoAvatarDaily !== undefined ? Boolean(body.autoAvatarDaily) : Boolean(base.autoAvatarDaily),
        autoChatgptCarousels: body.autoChatgptCarousels !== undefined ? Boolean(body.autoChatgptCarousels) : Boolean(base.autoChatgptCarousels),
        autoFactoryReels: body.autoFactoryReels !== undefined ? Boolean(body.autoFactoryReels) : Boolean(base.autoFactoryReels),
        autoCloudflareImages: body.autoCloudflareImages !== undefined ? Boolean(body.autoCloudflareImages) : Boolean(base.autoCloudflareImages),
        autoCartoonFlow: body.autoCartoonFlow !== undefined ? Boolean(body.autoCartoonFlow) : Boolean(base.autoCartoonFlow),
        updatedAt: new Date().toISOString()
      };
      next.productionMode = normalizeProductionMode(body.productionMode, next);
      client.autoContentConfig = next;
      return { clientId: client.id, next };
    });
    if (!out) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (body.productionMode !== undefined || body.autoCartoonFlow !== undefined) {
      syncCartoonConfigForClient(out.clientId, Boolean(out.next.autoCartoonFlow));
    }
    return res.json({ success: true, productionMode: out.next.productionMode, autoContentConfig: out.next });
  });

  function getAiProviderBlockInfo(cfg = {}, provider = 'chatgpt', igAccount = '', today = localDay(new Date()), now = new Date()) {
    const nowMs = now.getTime();
    const safeCfg = cfg && typeof cfg === 'object' ? cfg : {};
    const untilField = `${provider}BlockedUntil`;
    const resetTextField = `${provider}BlockedResetText`;
    const reasonField = `${provider}BlockedReason`;
    const msgField = `${provider}BlockedMessage`;

    let bestUntilMs = 0;
    let bestResetText = '';
    let bestReason = '';
    let bestMessage = '';

    const rawUntil = String(safeCfg[untilField] || '').trim();
    const dbUntilMs = rawUntil ? Date.parse(rawUntil) : NaN;
    if (Number.isFinite(dbUntilMs) && dbUntilMs > nowMs) {
      bestUntilMs = dbUntilMs;
      bestResetText = String(safeCfg[resetTextField] || '').trim() || formatChatgptResetLabel(new Date(dbUntilMs), now);
      bestReason = String(safeCfg[reasonField] || 'limit');
      bestMessage = String(safeCfg[msgField] || '');
    }

    if (provider === 'chatgpt' && igAccount) {
      const fileCd = getChatgptCooldown(igAccount, now);
      if (fileCd) {
        const fMs = Date.parse(fileCd.resetAt);
        if (Number.isFinite(fMs) && fMs > nowMs && fMs >= bestUntilMs) {
          bestUntilMs = fMs;
          bestResetText = fileCd.resetText || formatChatgptResetLabel(new Date(fMs), now);
          bestReason = 'limit';
          bestMessage = fileCd.message || bestMessage;
        }
      }
    }

    if (bestUntilMs > nowMs) {
      return {
        blocked: true,
        until: new Date(bestUntilMs).toISOString(),
        resetText: bestResetText || formatChatgptResetLabel(new Date(bestUntilMs), now),
        reason: bestReason || 'limit',
        message: bestMessage
      };
    }

    // Compatibilidad con bloqueo legacy por fecha local (solo si no hubo una hora explícita ya vencida)
    const hasExpiredUntil = Boolean(rawUntil && Number.isFinite(dbUntilMs) && dbUntilMs <= nowMs);
    const blockedDate = safeCfg.dailyAiCarouselCounts?.date === today
      ? safeCfg.dailyAiCarouselCounts?.[`${provider}BlockedDate`]
      : '';
    if (!hasExpiredUntil && blockedDate === today) {
      const fallbackUntil = nextLocalMidnight(now);
      return {
        blocked: true,
        until: fallbackUntil.toISOString(),
        resetText: formatChatgptResetLabel(fallbackUntil, now),
        reason: String(safeCfg[reasonField] || 'daily_block'),
        message: String(safeCfg[msgField] || '')
      };
    }

    return { blocked: false, until: '', resetText: '', reason: '', message: '' };
  }

  function markAiProviderBlocked(clientId, provider, { igAccount = '', code = 3, limitEvent = null, now = new Date() } = {}) {
    const today = localDay(now);
    let savedUntil = '';
    let savedResetText = '';
    let savedMessage = '';
    if (code === 3) {
      const parsedMs = Date.parse(limitEvent?.resetAt || '');
      const untilDate = Number.isFinite(parsedMs) && parsedMs > now.getTime() ? new Date(parsedMs) : nextLocalMidnight(now);
      savedUntil = untilDate.toISOString();
      savedResetText = formatChatgptResetLabel(untilDate, now);
      savedMessage = String(limitEvent?.message || '').trim() || `Límite diario de imágenes alcanzado en ${provider === 'meta' ? 'Meta AI' : 'ChatGPT'}.`;
      if (provider === 'chatgpt' && igAccount) {
        recordChatgptCooldown(igAccount, { message: savedMessage, resetAt: savedUntil, resetText: savedResetText }, now);
      }
    }
    try {
      const dBlk = readAgencyDB();
      const cBlk = (dBlk.clients || []).find(x => x.id === clientId);
      if (cBlk) {
        const prev = cBlk.autoContentConfig?.dailyAiCarouselCounts?.date === today
          ? cBlk.autoContentConfig.dailyAiCarouselCounts
          : { date: today, chatgpt: 0, meta: 0, chatgptBlockedDate: '', metaBlockedDate: '' };
        const patch = {
          ...(cBlk.autoContentConfig || {}),
          dailyAiCarouselCounts: { ...prev, [`${provider}BlockedDate`]: today }
        };
        if (code === 3) {
          patch[`${provider}BlockedUntil`] = savedUntil;
          patch[`${provider}BlockedResetText`] = savedResetText;
          patch[`${provider}BlockedReason`] = 'limit';
          patch[`${provider}BlockedMessage`] = savedMessage;
        } else if (code === 2) {
          const curUntilMs = Date.parse(patch[`${provider}BlockedUntil`] || '');
          if (!Number.isFinite(curUntilMs) || curUntilMs <= now.getTime()) {
            patch[`${provider}BlockedReason`] = 'needs_login';
          }
        }
        cBlk.autoContentConfig = patch;
        saveAgencyDB(dBlk);
      }
    } catch {}
    return { until: savedUntil, resetText: savedResetText, message: savedMessage };
  }
  return { autoCarouselBusy, insertNewCarouselsAtomic, getAiProviderBlockInfo, markAiProviderBlocked };
}
