import { createHash } from 'crypto';

// Claves que NO viajan en la sincronización continua PC <-> nube:
// - agencyProspects / agencyProspectRuns / factoryLibrary: ya se excluían.
// - pcLan / pcFleet.status: cambian con cada señal de vida (heartbeat); viajan por /api/agency/bridge/heartbeat (~300 bytes).
const EXCLUDED_SYNC_KEYS = new Set([
  'agencyProspects',
  'agencyProspectRuns',
  'factoryLibrary'
]);

export function stripDbForSync(db) {
  const src = db && typeof db === 'object' ? db : {};
  const out = {};
  for (const key of Object.keys(src)) {
    if (EXCLUDED_SYNC_KEYS.has(key)) continue;
    out[key] = src[key];
  }
  return out;
}

function mixString(acc, str) {
  let h = acc >>> 0;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  }
  return h;
}

function stableSmallJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableSmallJson).join(',') + ']';
  const keys = Object.keys(value).sort();
  const parts = [];
  for (const k of keys) {
    if (value[k] === undefined) continue;
    parts.push(JSON.stringify(k) + ':' + stableSmallJson(value[k]));
  }
  return '{' + parts.join(',') + '}';
}

function listDigest(list, fn) {
  if (!Array.isArray(list)) return '0';
  let maxTs = '';
  let xor = 0;
  let sum = 0;
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const { ts, sig } = fn(item);
    if (ts && ts > maxTs) maxTs = ts;
    const v = mixString(2166136261, sig);
    xor = (xor ^ v) >>> 0;
    sum = (sum + v) >>> 0;
  }
  return `${list.length}|${maxTs}|${xor.toString(36)}|${sum.toString(36)}`;
}

function hashClient(hash, c) {
  hash.update(`\nC:${String(c?.id || '')}`);
  const rest = {};
  for (const k of Object.keys(c || {}).sort()) {
    if (k === 'posts' || k === 'uploads' || k === 'producedReels' || k === 'cloneTalks') continue;
    rest[k] = c[k];
  }
  hash.update('|R:' + stableSmallJson(rest));
  hash.update('|P:' + listDigest(c?.posts, p => ({
    ts: String(p?.updatedAt || p?.approvedAt || p?.createdAt || p?.publishedAt || ''),
    sig: `${p?.id || ''}|${p?.status || ''}|${p?.scheduledAt || ''}|${p?.title || ''}|${p?.mediaUrl || ''}|${p?.caption?.length || 0}|${p?.tiktok?.state || ''}|${p?.tiktok?.attempts || 0}|${p?.deletedAt || ''}`
  })));
  hash.update('|U:' + listDigest(c?.uploads, u => ({
    ts: String(u?.updatedAt || u?.uploadedAt || u?.createdAt || ''),
    sig: `${u?.id || ''}|${u?.url || ''}|${u?.deletedAt || ''}|${u?.driveBackup?.fileId || ''}`
  })));
  hash.update('|PR:' + listDigest(c?.producedReels, r => ({
    ts: String(r?.updatedAt || r?.createdAt || ''),
    sig: `${r?.id || ''}|${r?.status || ''}|${r?.url || r?.mediaUrl || ''}`
  })));
  hash.update('|CT:' + listDigest(c?.cloneTalks, t => ({
    ts: String(t?.updatedAt || t?.createdAt || ''),
    sig: `${t?.id || ''}|${t?.status || ''}|${t?.stage || ''}`
  })));
}

/** Hash rápido (~40 ms sobre 15 MB) e independiente del orden de claves para detectar cambios reales antes de sincronizar. */
export function computeSyncHash(db) {
  const base = stripDbForSync(db);
  delete base.pcLan;
  if (base.pcFleet && typeof base.pcFleet === 'object') {
    const { status: _ignoredStatus, ...fleetRoles } = base.pcFleet;
    base.pcFleet = fleetRoles;
  }
  const hash = createHash('sha256');
  for (const k of Object.keys(base).sort()) {
    hash.update(`|K:${k}=`);
    const v = base[k];
    if (k === 'clients' && Array.isArray(v)) {
      const sorted = [...v].sort((a, b) => String(a?.id || '').localeCompare(String(b?.id || '')));
      hash.update(String(sorted.length));
      for (const c of sorted) hashClient(hash, c);
    } else if (k === 'scriptBank' && Array.isArray(v)) {
      let used = 0;
      hash.update('SB:' + listDigest(v, s => {
        if (s?.used || s?.usedAt) used++;
        return {
          ts: String(s?.updatedAt || s?.usedAt || s?.createdAt || ''),
          sig: `${s?.id || ''}|${s?.used ? 1 : 0}|${s?.usedAt || ''}|${s?.niche || ''}`
        };
      }) + `|used:${used}`);
    } else if (k === 'mediaMirror' && v && typeof v === 'object') {
      const keys = Object.keys(v).sort();
      let xor = 0;
      let sum = 0;
      for (const mk of keys) {
        const hv = mixString(2166136261, `${mk}|${v[mk]?.url || ''}`);
        xor = (xor ^ hv) >>> 0;
        sum = (sum + hv) >>> 0;
      }
      hash.update(`MM:${keys.length}|${xor.toString(36)}|${sum.toString(36)}`);
    } else {
      hash.update(stableSmallJson(v ?? null));
    }
  }
  return hash.digest('hex').slice(0, 24);
}
