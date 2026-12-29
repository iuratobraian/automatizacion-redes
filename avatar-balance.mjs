/**
 * avatar-balance.mjs — Controlador y equiparador de Ganchos, Conectores y Cierres del Avatar.
 *
 * Funciones puras para:
 * - Clasificar cada clip grabado en `gancho` ('hook'), `conector` ('connector'), `cierre` ('closer') o `silencio`.
 * - Calcular el inventario global y por look (`avatarLookId`) con déficits y próxima tanda equilibrada (1:1:1).
 * - Armar la próxima tanda de grabación (`balanced`, `hooks`, `connectors`, `closers`) sin repetir frases usadas.
 */
import {
  avatarHookKey,
  getConnectorsBank,
  getHooksForFocus,
  getPureHooksForNiche,
  isConnectorAvatarPhrase,
  normalizeAvatarNiche,
  pickUnusedAvatarHooks,
  AVATAR_PHRASES_PER_VIDEO
} from './avatar-hooks.mjs';
import { avatarKitForNiche, avatarPhraseFunction } from './avatar-phrase-kit.mjs';
import { AVATAR_SCENE_CLOSERS, findCloserByPhrase } from './avatar-scenes.mjs';

export const AVATAR_SPOKEN_ROLES = Object.freeze(['gancho', 'conector', 'cierre']);

const ROLE_ES_TO_AVATAR = {
  gancho: 'hook',
  conector: 'connector',
  cierre: 'closer'
};

const VIDEO_EXT_RE = /\/video\/upload\/|\.(mp4|mov|webm|m4v|mkv|avi)(\?|$)/i;

export function roleEsToAvatarRole(roleEs = '') {
  return ROLE_ES_TO_AVATAR[roleEs] || 'hook';
}

export function classifyAvatarPhraseRole(phrase = '', niche = '') {
  const clean = String(phrase || '').replace(/×/g, '').trim();
  if (!clean) return 'gancho';
  if (findCloserByPhrase(clean)) return 'cierre';
  const fn = avatarPhraseFunction(clean, niche);
  if (/^cierra_/.test(fn)) return 'cierre';
  if (isConnectorAvatarPhrase(clean)) return 'conector';
  if (/^giro_/.test(fn)) return 'conector';
  return 'gancho';
}

export function classifyAvatarUploadRole(upload, niche = '') {
  if (!upload || upload.status === 'trashed') return null;
  if (upload.category === 'mi_clon' || upload.groupId === 'folder_mi_clon' || (upload.isCloneVideo && !upload.avatarTalkClip)) {
    return null;
  }
  const isAvatarSide = upload.category === 'avatar' || upload.groupId === 'folder_avatar' || upload.isAvatarHook || upload.avatarTalkClip;
  if (!isAvatarSide) return null;
  const isVideo = upload.type === 'video' || VIDEO_EXT_RE.test(String(upload.url || ''));
  if (!isVideo) return null;
  if (upload.cloneType === 'complete' || upload.cloneUnit === 'palabra') return null;

  if (upload.avatarRole === 'silent') return 'silencio';
  if (upload.avatarRole === 'unsplit' || upload.avatarUnsplit) return null;
  if (upload.avatarRole === 'closer' || upload.avatarCloser) return 'cierre';
  if (upload.avatarRole === 'connector') return 'conector';
  if (upload.avatarRole === 'hook') return 'gancho';

  const rawPhrase = String(upload.avatarPhrase || upload.avatarHook || '').trim()
    || String(upload.notes || '').replace(/^Avatar (?:Hook|frase \d+\/\d+|video entero[^:]*|sin cortar):\s*/i, '').trim();
  if (!rawPhrase || rawPhrase.includes(' | ')) return null;
  return classifyAvatarPhraseRole(rawPhrase, niche);
}

export function planBalancedTake(counts = {}, slots = AVATAR_PHRASES_PER_VIDEO) {
  const totalSlots = Math.max(0, Math.floor(Number(slots) || 0));
  const sim = {
    gancho: Math.max(0, Number(counts.gancho) || 0),
    conector: Math.max(0, Number(counts.conector) || 0),
    cierre: Math.max(0, Number(counts.cierre) || 0)
  };
  const plan = { gancho: 0, conector: 0, cierre: 0 };
  for (let i = 0; i < totalSlots; i++) {
    let pick = AVATAR_SPOKEN_ROLES[0];
    for (const r of AVATAR_SPOKEN_ROLES) {
      if (sim[r] < sim[pick]) pick = r;
    }
    sim[pick] += 1;
    plan[pick] += 1;
  }
  const sequence = [];
  for (const r of AVATAR_SPOKEN_ROLES) {
    for (let i = 0; i < plan[r]; i++) sequence.push(r);
  }
  return { gancho: plan.gancho, conector: plan.conector, cierre: plan.cierre, sequence };
}

function dedupePhrases(list = []) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item || '').replace(/×/g, '').trim();
    const k = avatarHookKey(clean);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(clean);
  }
  return out;
}

export function getRolePools(client = {}, { niche = '', focus = '', customHooks = null } = {}) {
  const n = normalizeAvatarNiche(niche || client?.avatarConfig?.niche || client?.niche || '');
  const kit = avatarKitForNiche(n);
  const kitGiro = kit.filter(x => /^giro_/.test(x.fn)).map(x => x.phrase);
  const kitCierra = kit.filter(x => /^cierra_/.test(x.fn)).map(x => x.phrase);
  const focusList = focus ? getHooksForFocus(focus) : [];
  const ownHooks = Array.isArray(customHooks)
    ? customHooks
    : (Array.isArray(client?.avatarConfig?.customHooks) ? client.avatarConfig.customHooks : []);

  const gancho = dedupePhrases([
    ...(focusList.length ? focusList : ownHooks),
    ...getPureHooksForNiche(n)
  ]).filter(p => !isConnectorAvatarPhrase(p) && !findCloserByPhrase(p));

  const conector = dedupePhrases([
    ...kitGiro,
    ...getConnectorsBank()
  ]);

  const cierre = dedupePhrases([
    ...kitCierra,
    ...AVATAR_SCENE_CLOSERS.map(c => c.phrase)
  ]);

  return { gancho, conector, cierre };
}

function pluralRole(role, n) {
  if (role === 'gancho') return n === 1 ? 'gancho' : 'ganchos';
  if (role === 'conector') return n === 1 ? 'conector' : 'conectores';
  if (role === 'cierre') return n === 1 ? 'cierre' : 'cierres';
  return role;
}

export function formatTakeSummary(take = {}) {
  const parts = [];
  for (const r of AVATAR_SPOKEN_ROLES) {
    const n = Number(take[r]) || 0;
    if (n > 0) parts.push(`${n} ${pluralRole(r, n)}`);
  }
  return parts.join(' + ') || '3 clips';
}

function buildStatusText(counts, deficit, nextTake) {
  if (counts.total === 0) {
    return `Sin clips todavía · próxima tanda: ${formatTakeSummary(nextTake)}`;
  }
  if (counts.gancho === counts.conector && counts.conector === counts.cierre) {
    return `Equiparados (${counts.gancho} · ${counts.conector} · ${counts.cierre})`;
  }
  const missing = [];
  for (const r of AVATAR_SPOKEN_ROLES) {
    if (deficit[r] > 0) missing.push(`${deficit[r]} ${pluralRole(r, deficit[r])}`);
  }
  return `Faltan ${missing.join(' y ')} para equiparar`;
}

function emptyCounts() {
  return { gancho: 0, conector: 0, cierre: 0, silent: 0, total: 0 };
}

function summarizeCounts(raw) {
  const counts = {
    gancho: raw.gancho || 0,
    conector: raw.conector || 0,
    cierre: raw.cierre || 0,
    silent: raw.silent || 0,
    total: (raw.gancho || 0) + (raw.conector || 0) + (raw.cierre || 0)
  };
  const max = Math.max(counts.gancho, counts.conector, counts.cierre);
  const deficit = {
    gancho: max - counts.gancho,
    conector: max - counts.conector,
    cierre: max - counts.cierre
  };
  const balanced = counts.total > 0 && counts.gancho === counts.conector && counts.conector === counts.cierre;
  const plan = planBalancedTake(counts, AVATAR_PHRASES_PER_VIDEO);
  const nextTake = { gancho: plan.gancho, conector: plan.conector, cierre: plan.cierre };
  const statusText = buildStatusText(counts, deficit, nextTake);
  return { counts, max, deficit, balanced, nextTake, statusText };
}

export function computeAvatarInventory(client = {}, { lookId = '' } = {}) {
  const niche = normalizeAvatarNiche(client?.avatarConfig?.niche || client?.niche || '');
  const usedHooks = Array.isArray(client?.avatarConfig?.usedHooks) ? client.avatarConfig.usedHooks : [];
  const usedKeys = new Set(usedHooks.map(avatarHookKey).filter(Boolean));

  const validLookIds = new Set(
    (Array.isArray(client?.avatarConfig?.looks) ? client.avatarConfig.looks : [])
      .map(l => String(l?.id || '').trim())
      .filter(Boolean)
  );
  const globalRaw = emptyCounts();
  const byLookRaw = {};
  for (const u of (client?.uploads || [])) {
    const role = classifyAvatarUploadRole(u, niche);
    if (!role) continue;
    const rawLk = String(u.avatarLookId || '').trim();
    const lk = (rawLk && (!validLookIds.size || validLookIds.has(rawLk))) ? rawLk : '_none';
    if (!byLookRaw[lk]) byLookRaw[lk] = emptyCounts();
    if (role === 'silencio') {
      globalRaw.silent += 1;
      byLookRaw[lk].silent += 1;
    } else {
      globalRaw[role] += 1;
      byLookRaw[lk][role] += 1;
    }
  }

  const byLook = {};
  for (const [lk, raw] of Object.entries(byLookRaw)) {
    byLook[lk] = summarizeCounts(raw);
  }

  const scopeKey = String(lookId || '').trim();
  const scoped = scopeKey
    ? (byLook[scopeKey] || summarizeCounts(emptyCounts()))
    : summarizeCounts(globalRaw);

  const pools = getRolePools(client, { niche });
  const bankAvailable = {
    gancho: pools.gancho.filter(p => !usedKeys.has(avatarHookKey(p))).length,
    conector: pools.conector.filter(p => !usedKeys.has(avatarHookKey(p))).length,
    cierre: pools.cierre.filter(p => !usedKeys.has(avatarHookKey(p))).length
  };
  const bankTotal = {
    gancho: pools.gancho.length,
    conector: pools.conector.length,
    cierre: pools.cierre.length
  };

  return {
    niche,
    lookId: scopeKey,
    ...scoped,
    bankAvailable,
    bankTotal,
    byLook,
    ...(byLook.look_remera_blanca ? { whiteLook: byLook.look_remera_blanca } : {})
  };
}

export function pickBalancedBatch(client = {}, {
  lookId = '',
  niche = '',
  focus = '',
  customHooks = null,
  maxVideos = 1,
  kind = 'balanced'
} = {}) {
  const n = normalizeAvatarNiche(niche || client?.avatarConfig?.niche || client?.niche || '');
  const inv = computeAvatarInventory(client, { lookId });
  const totalSlots = Math.max(1, Math.min(5, Number(maxVideos) || 1)) * AVATAR_PHRASES_PER_VIDEO;
  const usedHooks = Array.isArray(client?.avatarConfig?.usedHooks) ? client.avatarConfig.usedHooks : [];

  let plannedCounts;
  if (kind === 'connectors') {
    plannedCounts = { gancho: 0, conector: totalSlots, cierre: 0 };
  } else if (kind === 'closers') {
    plannedCounts = { gancho: 0, conector: 0, cierre: totalSlots };
  } else if (kind === 'hooks') {
    plannedCounts = { gancho: totalSlots, conector: 0, cierre: 0 };
  } else {
    const plan = planBalancedTake(inv.counts, totalSlots);
    plannedCounts = { gancho: plan.gancho, conector: plan.conector, cierre: plan.cierre };
  }

  const pools = getRolePools(client, { niche: n, focus, customHooks });
  const items = [];
  const chosenKeys = new Set();
  let recycled = false;

  for (const roleEs of AVATAR_SPOKEN_ROLES) {
    const need = plannedCounts[roleEs] || 0;
    if (!need) continue;
    const pool = pools[roleEs].filter(p => !chosenKeys.has(avatarHookKey(p)));
    const poolKeys = new Set(pool.map(avatarHookKey));
    // Evitar reciclar frases de otros roles si un pool está agotado: filtrar usedHooks a los del propio pool cuando hay reciclaje
    const { picked, recycled: r } = pickUnusedAvatarHooks(pool, usedHooks.filter(u => poolKeys.has(avatarHookKey(u))), [], need);
    if (r) recycled = true;
    for (const phrase of picked) {
      chosenKeys.add(avatarHookKey(phrase));
      items.push({
        phrase,
        roleEs,
        role: roleEsToAvatarRole(roleEs)
      });
    }
  }

  const groups = [];
  for (let i = 0; i < items.length; i += AVATAR_PHRASES_PER_VIDEO) {
    const slice = items.slice(i, i + AVATAR_PHRASES_PER_VIDEO);
    if (!slice.length) continue;
    const phrases = slice.map(x => x.phrase);
    const roles = slice.map(x => x.role);
    const closers = slice.map(x => (x.role === 'closer' ? findCloserByPhrase(x.phrase) : null));
    groups.push({ phrases, roles, closers, items: slice });
  }

  const shortfall = Math.max(0, totalSlots - items.length);
  return {
    groups,
    pickedPhrases: items.map(x => x.phrase),
    plannedCounts,
    currentCounts: inv.counts,
    recycled,
    ...(shortfall > 0 ? { shortfall } : {})
  };
}
