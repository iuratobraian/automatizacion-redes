/**
 * factory-library-store.mjs — Almacén compartido con fusión segura para la Fábrica de Reels.
 * ─────────────────────────────────────────────────────────────────────────────────────────
 * Usado por el Puente local (agency-routes.mjs), Vercel/Supabase (api/index.js)
 * y el servidor standalone (fabrica de reels/server.mjs).
 *
 * Garantiza que cada CSV, idea de IA o guion manual se guarde en la BD real del sistema,
 * se fusione sin sobrescribir ni perder listas de otros dispositivos, y evite duplicados.
 */

import { upgradeScriptStrategy } from './reel-scripts.mjs';

export function normalizeHookKey(hook) {
  return String(hook || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function cleanStr(v, max = 0) {
  const s = String(v ?? '').trim();
  return max > 0 ? s.slice(0, max) : s;
}

function cleanStrArray(arr, maxItems = 8, maxLen = 120) {
  if (!Array.isArray(arr)) return [];
  return arr.map(x => cleanStr(x, maxLen)).filter(Boolean).slice(0, maxItems);
}

export function normalizeScriptItem(item = {}, listId = 'custom', listLabel = 'Guiones', idx = 0, source = 'csv') {
  const hook = cleanStr(item.hook || item.gancho, 240);
  if (!hook) return null;
  const messages = cleanStrArray(item.messages || item.mensajes, 8, 90);
  const out = {
    id: cleanStr(item.id) || `${listId}-${Date.now().toString(36)}-${String(idx + 1).padStart(3, '0')}`,
    topicId: cleanStr(item.topicId) || listId,
    topic: cleanStr(item.topic) || listLabel,
    badge: cleanStr(item.badge || item.etiqueta || listLabel.toUpperCase().slice(0, 22), 28).toUpperCase(),
    hook,
    hook2: cleanStr(item.hook2 || item.gancho2, 200),
    bridge: cleanStr(item.bridge || item.puente, 700),
    problem: cleanStr(item.problem || item.problema, 700),
    development: cleanStr(item.development || item.desarrollo, 900),
    value: cleanStr(item.value || item.valor, 700),
    solution: cleanStr(item.solution || item.solucion || item.solución, 700),
    delivery: cleanStr(item.delivery || item.entrega, 900),
    application: cleanStr(item.application || item.aplicacion || item.aplicación, 700),
    question: cleanStr(item.question || item.preguntaInteraccion || item.interactionQuestion, 260),
    messages,
    reveal: cleanStr(item.reveal || item.revelacion || item.revelación, 600),
    cta: cleanStr(item.cta || item.llamadoAccion, 180),
    highlight: cleanStr(item.highlight || item.destacado, 80),
    voiceover: cleanStr(item.voiceover || item.vozEnOff || item.vo, 1200),
    description: cleanStr(item.description || item.descripcion || item.descripción, 1600),
    hashtags: cleanStr(item.hashtags, 300),
    pinnedComment: cleanStr(item.pinnedComment || item.comentarioFijado, 260),
    coverText: cleanStr(item.coverText || item.textoPortada, 80),
    pillar: cleanStr(item.pillar || item.pilar, 40),
    framework: cleanStr(item.framework || item.formato || item.format, 60),
    interaction: cleanStr(item.interaction || item.interaccion || item.interacción, 60),
    contentFormat: cleanStr(item.contentFormat || item.formatoAudiovisual, 40),
    visualStyle: cleanStr(item.visualStyle || item.estiloVisual, 40),
    suggestedTemplate: cleanStr(item.suggestedTemplate || item.plantillaSugerida, 60),
    ksPreset: cleanStr(item.ksPreset, 60),
    suggestedStickers: cleanStrArray(item.suggestedStickers, 4, 40),
    suggestedSfx: cleanStrArray(item.suggestedSfx, 4, 40),
    beatSkin: cleanStr(item.beatSkin, 32),
    source: cleanStr(item.source || source, 24) || 'csv',
    createdAt: cleanStr(item.createdAt) || new Date().toISOString()
  };
  const strategic = upgradeScriptStrategy(out, { topic: out.topic || listLabel });
  Object.assign(out, {
    originalConcept: strategic.originalConcept,
    problem: cleanStr(strategic.problem, 700),
    development: cleanStr(strategic.development, 900),
    value: cleanStr(strategic.value, 700),
    solution: cleanStr(strategic.solution, 700),
    question: cleanStr(strategic.question, 260),
    interactionQuestion: cleanStr(strategic.interactionQuestion, 260),
    contactReason: cleanStr(strategic.contactReason, 320),
    strategyVersion: strategic.strategyVersion,
    strategyChecklist: strategic.strategyChecklist
    ,scriptSections: strategic.scriptSections
    ,bridge: cleanStr(strategic.bridge, 700)
    ,delivery: cleanStr(strategic.delivery, 900)
    ,application: cleanStr(strategic.application, 700)
    ,hook2: cleanStr(strategic.bridge, 200)
  });
  if (item.score && typeof item.score === 'object') {
    out.score = item.score;
  }
  return out;
}

function richnessScore(item) {
  if (!item || typeof item !== 'object') return 0;
  let s = 0;
  for (const k of ['hook2', 'reveal', 'cta', 'highlight', 'voiceover', 'description', 'hashtags', 'pinnedComment', 'coverText', 'pillar', 'visualStyle', 'suggestedTemplate', 'problem', 'development', 'value', 'solution', 'question']) {
    if (item[k]) s += 1;
  }
  if (Array.isArray(item.messages) && item.messages.length) s += 2;
  if (item.score?.average) s += 1;
  return s;
}

function preferRicherItem(a, b) {
  if (!a) return b;
  if (!b) return a;
  return richnessScore(b) > richnessScore(a)
    ? { ...a, ...b, id: a.id || b.id, createdAt: a.createdAt || b.createdAt }
    : { ...b, ...a, id: a.id || b.id, createdAt: a.createdAt || b.createdAt };
}

function normalizeListEntry(list, fallbackSource = 'csv') {
  if (!list || typeof list !== 'object' || !list.id) return null;
  const id = cleanStr(list.id, 80);
  const label = cleanStr(list.label || id, 120) || id;
  const createdAt = cleanStr(list.createdAt) || new Date().toISOString();
  const source = cleanStr(list.source || fallbackSource, 24);
  const seen = new Set();
  const items = [];
  for (let i = 0; i < (Array.isArray(list.items) ? list.items.length : 0); i++) {
    const norm = normalizeScriptItem(list.items[i], id, label, i, source);
    if (!norm) continue;
    const key = normalizeHookKey(norm.hook);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push(norm);
  }
  if (!items.length) return null;
  return { id, label, source, createdAt, updatedAt: cleanStr(list.updatedAt) || createdAt, items };
}

function normalizeDeletedMap(raw) {
  const out = {};
  if (Array.isArray(raw)) {
    for (const id of raw) {
      if (id) out[String(id)] = new Date(0).toISOString();
    }
    return out;
  }
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      if (k) out[String(k)] = cleanStr(v) || new Date(0).toISOString();
    }
  }
  return out;
}

export function mergeScriptLibraries(existingScripts = null, incomingScripts = null) {
  const a = existingScripts && typeof existingScripts === 'object' ? existingScripts : {};
  const b = incomingScripts && typeof incomingScripts === 'object' ? incomingScripts : {};

  const deletedMap = { ...normalizeDeletedMap(a.deletedListIds), ...normalizeDeletedMap(b.deletedListIds) };
  for (const [k, v] of Object.entries(normalizeDeletedMap(a.deletedListIds))) {
    if (deletedMap[k] && v > deletedMap[k]) deletedMap[k] = v;
  }

  const byId = new Map();
  const ingest = (lists) => {
    for (const rawList of Array.isArray(lists) ? lists : []) {
      const list = normalizeListEntry(rawList);
      if (!list) continue;
      const delTs = deletedMap[list.id];
      if (delTs && String(list.updatedAt || list.createdAt) <= delTs) continue;
      if (!byId.has(list.id)) {
        byId.set(list.id, list);
        continue;
      }
      const prev = byId.get(list.id);
      const hookMap = new Map();
      for (const it of [...prev.items, ...list.items]) {
        const hk = normalizeHookKey(it.hook);
        if (!hk) continue;
        hookMap.set(hk, preferRicherItem(hookMap.get(hk), { ...it, topicId: list.id, topic: list.label || prev.label }));
      }
      byId.set(list.id, {
        id: list.id,
        label: list.label || prev.label,
        source: list.source || prev.source,
        createdAt: prev.createdAt <= list.createdAt ? prev.createdAt : list.createdAt,
        updatedAt: String(list.updatedAt || '') > String(prev.updatedAt || '') ? list.updatedAt : prev.updatedAt,
        items: [...hookMap.values()]
      });
    }
  };

  ingest(a.customLists);
  ingest(b.customLists);

  const edits = { ...(a.edits && typeof a.edits === 'object' ? a.edits : {}), ...(b.edits && typeof b.edits === 'object' ? b.edits : {}) };
  const hidden = [...new Set([...(Array.isArray(a.hidden) ? a.hidden : []), ...(Array.isArray(b.hidden) ? b.hidden : [])])];

  return {
    customLists: [...byId.values()].sort((x, y) => String(y.updatedAt || y.createdAt).localeCompare(String(x.updatedAt || x.createdAt))),
    edits,
    hidden,
    deletedListIds: deletedMap
  };
}

export function mergeTemplateLibraries(existingTpl = null, incomingTpl = null) {
  const a = existingTpl && typeof existingTpl === 'object' ? existingTpl : null;
  const b = incomingTpl && typeof incomingTpl === 'object' ? incomingTpl : null;
  if (!a) return b;
  if (!b) return a;
  const byId = new Map();
  for (const t of [...(Array.isArray(a.customTemplates) ? a.customTemplates : []), ...(Array.isArray(b.customTemplates) ? b.customTemplates : [])]) {
    if (t && t.id) byId.set(t.id, t);
  }
  return {
    customTemplates: [...byId.values()],
    blocked: [...new Set([...(Array.isArray(a.blocked) ? a.blocked : []), ...(Array.isArray(b.blocked) ? b.blocked : [])])],
    deleted: [...new Set([...(Array.isArray(a.deleted) ? a.deleted : []), ...(Array.isArray(b.deleted) ? b.deleted : [])])]
  };
}

export function mergeFactoryLibraries(existingLib = null, incomingLib = null) {
  const a = existingLib && typeof existingLib === 'object' ? existingLib : {};
  const b = incomingLib && typeof incomingLib === 'object' ? incomingLib : {};
  const tsA = String(a.updatedAt || '');
  const tsB = String(b.updatedAt || '');
  const updatedAt = tsB >= tsA ? (tsB || new Date().toISOString()) : tsA;
  return {
    templates: mergeTemplateLibraries(a.templates, b.templates),
    scripts: mergeScriptLibraries(a.scripts, b.scripts),
    updatedAt
  };
}

/**
 * Agrega o fusiona un lote de guiones (CSV, IA o manual) dentro de `library.scripts.customLists`
 * deduplicando por hook normalizado contra TODA la biblioteca y enriqueciendo duplicados si traen más campos.
 */
export function appendScriptsToLibrary(existingLib = null, { listId, label, source = 'csv', items = [] } = {}) {
  const baseLib = existingLib && typeof existingLib === 'object' ? existingLib : {};
  const scripts = mergeScriptLibraries(baseLib.scripts, null);
  const now = new Date().toISOString();

  const cleanLabel = cleanStr(label || listId || 'Listado CSV', 120) || 'Listado CSV';
  // Sin listId: id determinista igual al del cliente (scriptsFolderIdFor en app.js) para no abrir otra carpeta.
  const slug = cleanLabel.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/🤖\s*ia(\s*ks\+)?\s*·\s*/gi, '').replace(/\s*\(.*$/, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'variados';
  const targetId = cleanStr(listId, 80) || `ia-${slug}`;

  // Quitar tombstone si el usuario vuelve a crear/cargar esta lista explícitamente
  if (scripts.deletedListIds && scripts.deletedListIds[targetId]) {
    delete scripts.deletedListIds[targetId];
  }

  // Índice global de hooks existentes para evitar duplicados entre listas
  const globalHookIndex = new Map();
  for (const lst of scripts.customLists) {
    for (let i = 0; i < lst.items.length; i++) {
      const k = normalizeHookKey(lst.items[i].hook);
      if (k && !globalHookIndex.has(k)) {
        globalHookIndex.set(k, { list: lst, idx: i });
      }
    }
  }

  let targetList = scripts.customLists.find(l => l.id === targetId);
  if (!targetList) {
    targetList = { id: targetId, label: cleanLabel, source, createdAt: now, updatedAt: now, items: [] };
    scripts.customLists.unshift(targetList);
  } else {
    targetList.label = cleanLabel || targetList.label;
    targetList.updatedAt = now;
  }

  let addedCount = 0;
  let updatedCount = 0;
  let duplicateCount = 0;

  for (let i = 0; i < (Array.isArray(items) ? items.length : 0); i++) {
    const norm = normalizeScriptItem(items[i], targetId, targetList.label, targetList.items.length + i, source);
    if (!norm) continue;
    const key = normalizeHookKey(norm.hook);
    if (!key) continue;

    const existingRef = globalHookIndex.get(key);
    if (existingRef) {
      const prev = existingRef.list.items[existingRef.idx];
      if (richnessScore(norm) > richnessScore(prev)) {
        existingRef.list.items[existingRef.idx] = preferRicherItem(prev, norm);
        updatedCount++;
      } else {
        duplicateCount++;
      }
      continue;
    }

    targetList.items.push(norm);
    globalHookIndex.set(key, { list: targetList, idx: targetList.items.length - 1 });
    addedCount++;
  }

  // No dejar listas vacías si no se agregó nada nuevo y era una lista recién creada
  scripts.customLists = scripts.customLists.filter(l => l.items.length > 0);

  const nextLib = {
    templates: baseLib.templates || null,
    scripts,
    updatedAt: now
  };
  const stats = libraryStats(nextLib);
  return {
    library: nextLib,
    list: targetList.items.length ? targetList : null,
    listId: targetId,
    label: cleanLabel,
    addedCount,
    updatedCount,
    duplicateCount,
    ...stats
  };
}

export function deleteListFromLibrary(existingLib = null, listId = '') {
  const targetId = cleanStr(listId, 80);
  const baseLib = existingLib && typeof existingLib === 'object' ? existingLib : {};
  const scripts = mergeScriptLibraries(baseLib.scripts, null);
  const before = scripts.customLists.length;
  scripts.customLists = scripts.customLists.filter(l => l.id !== targetId);
  const now = new Date().toISOString();
  if (targetId) {
    scripts.deletedListIds = { ...(scripts.deletedListIds || {}), [targetId]: now };
  }
  const nextLib = {
    templates: baseLib.templates || null,
    scripts,
    updatedAt: now
  };
  return {
    removed: scripts.customLists.length !== before,
    library: nextLib,
    ...libraryStats(nextLib)
  };
}

export function extractExistingHooks(library = null, topicHint = '', limit = 30) {
  const lists = library?.scripts?.customLists;
  if (!Array.isArray(lists) || !lists.length) return [];
  const hint = cleanStr(topicHint).toLowerCase();
  const prioritized = [];
  const rest = [];
  for (const l of lists) {
    const matchTopic = hint && hint !== 'all' && (String(l.id).toLowerCase().includes(hint) || String(l.label).toLowerCase().includes(hint));
    for (const it of l.items || []) {
      if (!it?.hook) continue;
      if (matchTopic) prioritized.push(it.hook);
      else rest.push(it.hook);
    }
  }
  const seen = new Set();
  const out = [];
  for (const h of [...prioritized, ...rest]) {
    const k = normalizeHookKey(h);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(h);
    if (out.length >= limit) break;
  }
  return out;
}

export function libraryStats(library = null) {
  const lists = Array.isArray(library?.scripts?.customLists) ? library.scripts.customLists : [];
  const customScriptsCount = lists.reduce((acc, l) => acc + (Array.isArray(l.items) ? l.items.length : 0), 0);
  return {
    customListsCount: lists.length,
    customScriptsCount,
    updatedAt: library?.updatedAt || null
  };
}
