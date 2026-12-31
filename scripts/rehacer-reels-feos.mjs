#!/usr/bin/env node
/**
 * rehacer-reels-feos.mjs — Descarta los reels de stock que salieron por el método rápido (ffmpeg: video de stock con
 * texto encima, sin revisión de calidad) y los vuelve a mandar a la cola de la Fábrica para que se hagan bien.
 * Pasó el 30-dic con TradeShare: la Fábrica no podía bajar el stock (401) y caía al método rápido.
 *
 *   node scripts/rehacer-reels-feos.mjs [--cliente=<id>] [--desde=2026-12-30]           (solo muestra)
 *   node scripts/rehacer-reels-feos.mjs [--cliente=<id>] [--desde=2026-12-30] --aplicar  (descarta y encola)
 *
 * Solo toca reels sin publicar. Los descartados quedan con estado «discarded» (no se borran).
 */
import path from 'path';
import { readAgencyDB, updateAgencyDB, DATA_DIR } from '../agency-manager.mjs';
import { createContentQueue } from '../content-queue.mjs';

const arg = (name, def = '') => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').split('=').slice(1).join('=') || def;
const apply = process.argv.includes('--aplicar');
const onlyClient = arg('cliente');
const since = arg('desde', '2026-12-30');
const STOCK_GROUP = 'folder_stock_fabrica';
const OPEN = new Set(['scheduled', 'pending_approval', 'pending_publish', 'approved']);

const found = [];
const scan = db => {
  for (const c of db.clients || []) {
    if (onlyClient && c.id !== onlyClient) continue;
    for (const p of c.posts || []) {
      if (p.publishedAt || !OPEN.has(p.status)) continue;
      if (!/\/reel_auto_/.test(String(p.mediaUrl || ''))) continue;
      const up = (c.uploads || []).find(u => u.id === p.sourceUploadId);
      if (!up || up.groupId !== STOCK_GROUP) continue;
      const made = (c.producedReels || []).find(r => r.id === p.producedReelId)?.createdAt || p.createdOnPcAt || '';
      if (made && made < since) continue;
      found.push({ clientId: c.id, client: c.businessName, postId: p.id, uploadId: up.id, title: p.title });
      if (!apply) continue;
      p.status = 'discarded';
      p.autoPublish = false;
      p.discardedReason = 'Método rápido (stock + texto, sin revisión): se rehace con la Fábrica';
      p.discardedAt = new Date().toISOString();
      // El video de stock vuelve a quedar libre y sin el guion viejo: Gemini lo mira de nuevo
      up.status = 'pending';
      up.usedInPostIds = (up.usedInPostIds || []).filter(id => id !== p.id);
      up.usageCount = Math.max(0, (Number(up.usageCount) || 1) - 1);
      delete up.usedAt;
      delete up.geminiIdea;
    }
  }
};
// En modo prueba solo se lee la base (no se escribe)
if (apply) updateAgencyDB(scan); else scan(readAgencyDB());

const queue = createContentQueue(path.join(DATA_DIR, 'content-queue.json'));
let queued = 0;
if (apply) {
  for (const f of found) {
    const it = queue.enqueue({ clientId: f.clientId, uploadId: f.uploadId, kind: 'reel', force: true, isFactoryAvatarReel: true });
    if (it) queued++;
  }
}
for (const f of found) console.log(`${f.client} · ${f.postId} · ${String(f.title || '').slice(0, 60)}`);
console.log(`\n${found.length} reel(s) feos${apply ? ` descartados · ${queued} vuelto(s) a la cola de la Fábrica` : ' encontrados (modo prueba: agregá --aplicar)'}.`);
