#!/usr/bin/env node
/**
 * Migración segura del banco KS Marketing (determinista o con Gemini --ai).
 * Uso determinista:
 *   node tools/upgrade-script-bank.mjs --input banco.json --output banco.upgraded.json
 * Uso con IA (por lotes, con checkpoint reanudable y reporte de revisión):
 *   node tools/upgrade-script-bank.mjs --ai --all-banks --output .agent/script-bank-pilot-20.json --limit 20 --sample-across-lists
 *   node tools/upgrade-script-bank.mjs --ai --all-banks --output .agent/script-bank-upgraded.json --resume
 *
 * Nunca sobrescribe los archivos de origen.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { normalizeScriptItem } from '../karen-agency-vercel/api/_shared/factory-library-store.mjs';
import { KS_SCRIPT_RULES } from '../karen-agency-vercel/api/_shared/script-guidelines-ks.mjs';
import { evaluateBibleChecklist10, extractJsonRobust } from '../karen-agency-vercel/api/_shared/studio-ks-bible.mjs';
import { parseReelScripts } from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';
import { detectUnverifiedClaims } from '../karen-agency-vercel/api/_shared/claims-check.mjs';
import { AGENCY_DB_PATH, loadAuroraEnvKey, readAgencyDB, saveAgencyDB } from '../agency-manager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_IDEAS_LIB_PATH = path.join(REPO_ROOT, 'fabrica de reels', 'ideas-library.js');

const args = process.argv.slice(2);
const hasFlag = name => args.includes(name);
const flag = name => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : '';
};

const useAi = hasFlag('--ai');
const allBanks = hasFlag('--all-banks');
const curatedIdeas = hasFlag('--curated-ideas');
const applyDbMode = hasFlag('--apply-db');
const applyIdeasLibMode = hasFlag('--apply-ideas-library');
const resumeMode = hasFlag('--resume');
const retryManual = hasFlag('--retry-manual');
const input = flag('--input');
const checkpointArg = flag('--checkpoint');
const perTheme = Math.max(1, Number(flag('--per-theme')) || 15);
const sampleAcrossLists = hasFlag('--sample-across-lists');
const output = flag('--output') || (
  allBanks
    ? path.join(REPO_ROOT, '.agent', 'script-bank.upgraded.json')
    : curatedIdeas
      ? path.join(REPO_ROOT, '.agent', 'ideas-library-curated.json')
      : (input ? input.replace(/(\.[^.]+)?$/, '.upgraded$1') : 'script-bank.upgraded.json')
);
const reviewMdPath = flag('--review-md') || `${output}.review.md`;
const checkpointPath = checkpointArg || `${output}.checkpoint.json`;
const reportPath = `${output}.report.json`;
const limit = Math.max(0, Number(flag('--limit')) || 0);
const batchSize = Math.max(1, Number(flag('--batch-size')) || (useAi ? 10 : 100));
const delayMs = Math.max(0, Number(flag('--delay-ms')) || 1500);

if (!applyDbMode && !applyIdeasLibMode && !curatedIdeas && !allBanks && !input) {
  throw new Error('Falta --input <archivo>, --all-banks, --curated-ideas, --apply-db o --apply-ideas-library');
}

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-3.8-flash'];
const FORBIDDEN_INTRO_RE = /^(?:¿?\s*sab[ií]as que|hoy vamos a hablar|te traemos|hola\b)/i;
const GENERIC_OLD_FILLER_RE = /sin un criterio claro|Antes de elegir una soluci[oó]n, revis[aá]|Antes de buscar una herramienta o contratar/i;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const cell = value => `"${String(value ?? '').replaceAll('"', '""')}"`;

function parseCsv(text) {
  const rows = []; let row = []; let field = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === ';') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some(Boolean)) rows.push(row);
      row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const headers = (rows.shift() || []).map(x => x.trim().toLowerCase());
  return rows.map((r, idx) => {
    const o = { id: r[0] || String(idx + 1) };
    headers.forEach((h, i) => { o[h] = r[i] || ''; });
    return o;
  });
}

function loadIdeasLibraryEntries(filePath) {
  const code = fsSync.readFileSync(filePath, 'utf8');
  const ctx = { window: {}, globalThis: {} };
  ctx.window = ctx;
  ctx.self = ctx;
  vm.runInNewContext(code, ctx);
  const lib = ctx.ReelsIdeaLibrary;
  if (!lib || typeof lib.all !== 'function') {
    throw new Error(`No se encontró ReelsIdeaLibrary.all() en ${filePath}`);
  }
  const allItems = lib.all();
  const labelMap = new Map((lib.themes || []).map(t => [t.id, t.label || t.id]));
  return allItems.map((item, idx) => {
    const listId = item.topicId || 'general';
    const listLabel = labelMap.get(listId) || item.topic || listId;
    const itemId = String(item.id || `ideas-${idx + 1}`);
    return {
      key: `ideas-library:${listId}:${itemId}`,
      bankSource: 'ideas-library',
      listId,
      listLabel,
      item
    };
  });
}

function loadJsonOrCsvSource(filePath, bankSource = 'input') {
  const raw = fsSync.readFileSync(filePath, 'utf8');
  const isCsv = path.extname(filePath).toLowerCase() === '.csv';
  const data = isCsv ? parseCsv(raw) : JSON.parse(raw);

  let sourceLists = null;
  let formatKind = isCsv ? 'csv' : 'array';
  const entries = [];

  if (Array.isArray(data)) {
    data.forEach((item, idx) => {
      const listId = item.topicId || 'upgrade-batch';
      const listLabel = item.topic || 'Banco KS Marketing';
      const itemId = String(item.id || `row-${idx + 1}`);
      entries.push({ key: `${bankSource}:${listId}:${itemId}`, bankSource, listId, listLabel, item });
    });
  } else if (Array.isArray(data?.customLists)) {
    formatKind = 'customLists';
    sourceLists = data.customLists;
  } else if (Array.isArray(data?.scripts?.customLists)) {
    formatKind = 'scripts.customLists';
    sourceLists = data.scripts.customLists;
  } else if (Array.isArray(data?.factoryLibrary?.scripts?.customLists)) {
    formatKind = 'factoryLibrary.scripts.customLists';
    sourceLists = data.factoryLibrary.scripts.customLists;
  } else {
    throw new Error(`Formato no reconocido en ${filePath}`);
  }

  if (sourceLists) {
    for (const list of sourceLists) {
      const listId = list.id || 'custom';
      const listLabel = list.label || listId;
      (list.items || []).forEach((item, idx) => {
        const itemId = String(item.id || `${listId}-${idx + 1}`);
        entries.push({ key: `${bankSource}:${listId}:${itemId}`, bankSource, listId, listLabel, item });
      });
    }
  }

  return { data, formatKind, isCsv, sourceLists, entries };
}

function getGeminiApiKey() {
  return (
    loadAuroraEnvKey('GEMINI_API_KEY') ||
    loadAuroraEnvKey('GOOGLE_API_KEY') ||
    loadAuroraEnvKey('GOOGLE_AI_API_KEY') ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
}

async function callGeminiJson(prompt, { expectArray = true, temperature = 0.7 } = {}) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) throw new Error('Falta GEMINI_API_KEY en el entorno o .env');

  const backoffs = [4000, 8000, 15000];
  const errors = [];
  for (const model of GEMINI_MODELS) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            signal: AbortSignal.timeout(120_000),
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: {
                temperature,
                maxOutputTokens: 16384,
                responseMimeType: 'application/json'
              }
            })
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = data?.error?.message || `HTTP ${res.status}`;
          if (res.status === 401 || res.status === 403) {
            throw new Error(`Autenticación Gemini fallida (${res.status}): ${msg}`);
          }
          errors.push(`${model}#${attempt} (${res.status}): ${msg}`);
          if ((res.status === 429 || res.status === 503) && attempt < 3) {
            await sleep(backoffs[attempt - 1] || 8000);
            continue;
          }
          break;
        }
        const text = (data?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
        const parsed = extractJsonRobust(text, expectArray);
        return { data: parsed, model };
      } catch (err) {
        if (String(err.message || '').includes('Autenticación Gemini fallida')) throw err;
        errors.push(`${model}#${attempt}: ${err.message}`);
        if (attempt < 3) await sleep(backoffs[attempt - 1] || 4000);
      }
    }
  }
  throw new Error(`Gemini falló en todos los modelos: ${errors.join(' | ')}`);
}

function targetDurationFor(entry) {
  const dur = Number(entry.item?.estimatedDuration || 0);
  if (['ks-disenos', 'buenos-dias', 'buenas-tardes', 'buenas-noches'].includes(entry.listId)) return 'corto';
  if (dur > 0 && dur <= 22) return 'corto';
  if (dur > 40) return 'largo';
  return 'medio';
}

function summarizeOriginal(item = {}) {
  const parts = [
    item.originalConcept?.reveal,
    item.reveal,
    item.problem,
    item.delivery,
    item.description
  ].map(s => String(s || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  return (parts[0] || '').slice(0, 260);
}

function buildRewriteBatchPrompt(entries) {
  const itemsText = entries.map((e, i) => {
    const dur = targetDurationFor(e);
    const durSpec = dur === 'corto'
      ? 'corto (12-18s, 40-60 palabras en vozEnOff)'
      : dur === 'largo'
        ? 'largo (40-60s, 95-140 palabras en vozEnOff)'
        : 'medio (25-38s, 65-95 palabras en vozEnOff)';
    return JSON.stringify({
      index: i + 1,
      id: e.key,
      categoria: e.listLabel,
      topicId: e.listId,
      duracionObjetivo: durSpec,
      ganchoOriginal: String(e.item.hook || e.item.gancho || '').trim(),
      conceptoOriginal: summarizeOriginal(e.item)
    });
  }).join('\n');

  return `Sos el AGENTE MASTER de Studio KS Marketing. Tu tarea es REESCRIBIR los siguientes ${entries.length} guiones existentes para que cumplan al 100% las reglas oficiales de Studio KS Marketing, conservando el concepto/tema original de cada uno pero reconstruyendo su desarrollo desde un PROBLEMA REAL del público de su nicho.

${KS_SCRIPT_RULES}

REGLAS ESTRICTAS PARA ESTA REESCRITURA:
1. Cada objeto devuelto debe conservar EXACTAMENTE el mismo "id" recibido.
2. Adaptá cada guion a SU nicho real (marketing, trading, gastronomía, estética, salud, inmobiliaria, etc.). Si el ítem viene de una frase suelta o motivacional (por ej. "frases_instagram_para_ks" o "buenos-dias"), transformá la esencia de esa frase en un problema/situación real cotidiana del público de redes/emprendedores y desarrollá los 8 pasos completos (cero frases vacías).
3. Variá los enfoques y ganchos dentro del lote: ninguno debe parecer escrito igual a otro.
4. Español rioplatense natural (voseo), directo, conversacional, narrable en voz alta.
5. "gancho": entre 6 y 15 palabras (MÁXIMO 16 palabras). PROHIBIDO empezar con "¿Sabías que...?", "Hoy vamos a hablar de...", "Te traemos...", "Hola...".
6. PROHIBIDO inventar cifras, porcentajes, precios, estadísticas, testimonios o anécdotas en primera persona ("ayer un cliente me dijo..."). Usá segunda persona ("Si te pasa que...", "Cuando publicás...").
7. "pantallas": array de 3 a 5 frases cortas (máx. 12 palabras cada una, sin emojis) que se entiendan solas sin audio.
8. "regalo" y "palabraClave": SOLO si el guion ofrece un recurso gratis concreto por DM (checklist, guía, plantilla); si no, dejalos como "".
9. "busquedaVideo": 2 a 4 palabras EN INGLÉS para buscar video vertical de apoyo.
10. "tipoContenido": EXCLUSIVAMENTE UNA SOLA LETRA MAYÚSCULA entre "A", "B", "C", "D", "E", "F", "G" (no escribas palabras ni descripciones en este campo). (A: Problemas cotidianos, B: Educación, C: Mitos y realidades, D: Preguntas y debates, E: Entretenimiento, F: Demostraciones, G: Historias reales).

GUIONES A REESCRIBIR:
${itemsText}

Devolvé SOLO un array JSON válido (sin markdown ni texto fuera del JSON) con exactamente ${entries.length} objetos. Cada objeto debe tener las claves:
"id", "gancho", "puente", "problema", "desarrollo", "entrega", "aplicacion", "solucion", "valor", "motivoContacto", "preguntaInteraccion", "cta", "pantallas", "vozEnOff", "descripcion", "hashtags", "tipoContenido", "pilar", "regalo", "palabraClave", "busquedaVideo", "revelacion", "mensajes", "destacado", "etiqueta", "textoPortada", "comentarioFijado", "formato", "formatoAudiovisual", "interaccion", "estiloVisual", "plantillaSugerida".`;
}

function buildSingleFixPrompt(entry, prevItem, reasons) {
  return `Reescribí UN SOLO guion de Studio KS Marketing corrigiendo exactamente estos problemas detectados:
PROBLEMAS A CORREGIR:
- ${reasons.join('\n- ')}

DATOS DEL GUION ORIGINAL:
- id: ${entry.key}
- categoria: ${entry.listLabel} (${entry.listId})
- duracionObjetivo: ${targetDurationFor(entry)}
- ganchoOriginal: ${String(entry.item.hook || entry.item.gancho || '').trim()}
- conceptoOriginal: ${summarizeOriginal(entry.item)}
- borradorPrevio: ${JSON.stringify({
    gancho: prevItem?.hook || prevItem?.gancho || '',
    puente: prevItem?.bridge || prevItem?.puente || '',
    problema: prevItem?.problem || prevItem?.problema || '',
    entrega: prevItem?.delivery || prevItem?.entrega || '',
    cta: prevItem?.cta || ''
  })}

${KS_SCRIPT_RULES}

Recordá:
- "gancho": entre 6 y 15 palabras (MÁXIMO 16 palabras). Sin empezar con "¿Sabías que...?", "Hoy vamos a hablar...", "Te traemos...", "Hola...".
- "tipoContenido": EXCLUSIVAMENTE UNA SOLA LETRA MAYÚSCULA entre "A", "B", "C", "D", "E", "F", "G".
- Sin cifras inventadas, sin porcentajes, sin anécdotas de clientes en primera persona.
- "pantallas": 3 a 5 frases de máx. 12 palabras sin emojis.
- "vozEnOff": guion narrado completo (>= 40 palabras para corto, >= 65 para medio).
- "busquedaVideo": 2 a 4 palabras en inglés.
- "regalo" y "palabraClave": "" si no hay recurso concreto.

Devolvé SOLO un objeto JSON válido con el mismo "id" ("${entry.key}") y todas las claves:
"id", "gancho", "puente", "problema", "desarrollo", "entrega", "aplicacion", "solucion", "valor", "motivoContacto", "preguntaInteraccion", "cta", "pantallas", "vozEnOff", "descripcion", "hashtags", "tipoContenido", "pilar", "regalo", "palabraClave", "busquedaVideo", "revelacion", "mensajes", "destacado", "etiqueta", "textoPortada", "comentarioFijado", "formato", "formatoAudiovisual", "interaccion", "estiloVisual", "plantillaSugerida".`;
}

function mergeAiResult(entry, rawAi, modelName) {
  const orig = entry.item;
  const parsedList = parseReelScripts(JSON.stringify([rawAi]), 1, entry.listLabel, {
    ksMode: entry.listId === 'ks-disenos',
    verifiedFacts: []
  });
  const parsed = parsedList[0];
  if (!parsed) return null;

  const contactReason = String(rawAi.motivoContacto || rawAi.contactReason || parsed.contactReason || '').trim();
  const gift = String(rawAi.regalo || rawAi.gift || '').trim().slice(0, 90);
  const commentKeyword = gift
    ? String(rawAi.palabraClave || rawAi.commentKeyword || parsed.commentKeyword || '').replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9]/g, '').toUpperCase().slice(0, 14)
    : '';

  let contentTypeCode = parsed.contentTypeCode;
  if (!/^[A-G]$/.test(String(contentTypeCode || ''))) {
    const hint = `${rawAi.tipoContenido || ''} ${rawAi.formato || ''} ${parsed.pillar || ''} ${parsed.hook || ''}`.toLowerCase();
    if (/mito/.test(hint)) contentTypeCode = 'C';
    else if (/pregunta|debate|opini/.test(hint)) contentTypeCode = 'D';
    else if (/entreten|humor|cotidian/.test(hint)) contentTypeCode = 'E';
    else if (/demo|paso|tutorial/.test(hint)) contentTypeCode = 'F';
    else if (/historia|caso|antes/.test(hint)) contentTypeCode = 'G';
    else if (/educa|error|consejo|estrateg/.test(hint)) contentTypeCode = 'B';
    else contentTypeCode = 'A';
  }

  return {
    ...orig,
    ...parsed,
    contentTypeCode,
    contentType: parsed.contentType || contentTypeCode,
    id: orig.id || parsed.id,
    topicId: orig.topicId || entry.listId,
    topic: orig.topic || entry.listLabel,
    listId: entry.listId,
    bankSource: entry.bankSource,
    contactReason,
    gift,
    commentKeyword,
    originalConcept: orig.originalConcept || {
      hook: String(orig.hook || orig.gancho || '').trim(),
      reveal: String(orig.reveal || orig.revelacion || orig.description || '').trim().slice(0, 260)
    },
    source: orig.source || 'ai-rewrite',
    createdAt: orig.createdAt || new Date().toISOString(),
    rewrittenAt: new Date().toISOString(),
    rewrittenBy: modelName,
    strategyVersion: 'ks-guidelines-ai-v3'
  };
}

function validateRewrittenScript(merged) {
  const reasons = [];
  if (!merged) {
    return { ok: false, reasons: ['La IA no devolvió un guion parseable'], bibleChecklist: null, claimsCheck: null };
  }

  const bibleChecklist = evaluateBibleChecklist10(merged, { verifiedFacts: [] });
  const claimsCheck = detectUnverifiedClaims(merged, []);

  if (!bibleChecklist.passed || bibleChecklist.passedCount < 8) {
    reasons.push(`Checklist Biblia ${bibleChecklist.passedCount}/10 (${bibleChecklist.warnings.slice(0, 3).join('; ')})`);
  }
  if (!claimsCheck.ok) {
    reasons.push(`Afirmación no verificada: ${claimsCheck.issues.map(i => i.text).join(', ')}`);
  }
  if (FORBIDDEN_INTRO_RE.test(merged.hook || '')) {
    reasons.push(`Gancho arranca con intro prohibida: "${merged.hook}"`);
  }
  const combined = `${merged.hook} ${merged.problem} ${merged.delivery} ${merged.reveal}`;
  if (GENERIC_OLD_FILLER_RE.test(combined)) {
    reasons.push('Contiene frases genéricas del formato anterior');
  }

  const requiredFields = [
    ['hook', 'gancho'],
    ['bridge', 'puente'],
    ['problem', 'problema'],
    ['development', 'desarrollo'],
    ['delivery', 'entrega'],
    ['value', 'valor'],
    ['solution', 'solucion'],
    ['contactReason', 'motivoContacto'],
    ['question', 'preguntaInteraccion'],
    ['cta', 'cta'],
    ['hashtags', 'hashtags']
  ];
  for (const [k, label] of requiredFields) {
    if (!String(merged[k] || '').trim()) reasons.push(`Falta campo obligatorio: ${label}`);
  }
  if (String(merged.description || '').trim().length < 50) {
    reasons.push('Descripción demasiado corta (< 50 caracteres)');
  }
  const voWords = String(merged.voiceover || '').trim().split(/\s+/).filter(Boolean).length;
  if (voWords < 35) {
    reasons.push(`vozEnOff demasiado corta (${voWords} palabras, mínimo 35)`);
  }
  const screens = Array.isArray(merged.screens) ? merged.screens : [];
  if (screens.length < 3 || screens.length > 5) {
    reasons.push(`pantallas debe tener 3 a 5 frases (tiene ${screens.length})`);
  } else {
    const tooLong = screens.find(s => String(s).trim().split(/\s+/).filter(Boolean).length > 14);
    if (tooLong) reasons.push(`Pantalla excede 14 palabras: "${tooLong}"`);
  }
  const mqWords = String(merged.mediaQuery || '').trim().split(/\s+/).filter(Boolean).length;
  if (mqWords < 2 || mqWords > 5) {
    reasons.push(`busquedaVideo debe tener 2 a 4 palabras en inglés (tiene ${mqWords})`);
  }
  if (!/^[A-G]$/.test(String(merged.contentTypeCode || ''))) {
    reasons.push('tipoContenido debe ser A–G');
  }

  return {
    ok: reasons.length === 0,
    reasons,
    bibleChecklist,
    claimsCheck
  };
}

function selectSampleAcrossLists(pendingEntries, maxCount) {
  if (!maxCount || pendingEntries.length <= maxCount) return pendingEntries;

  const byBankAndList = new Map();
  for (const e of pendingEntries) {
    const groupKey = `${e.bankSource}::${e.listId}`;
    if (!byBankAndList.has(groupKey)) byBankAndList.set(groupKey, []);
    byBankAndList.get(groupKey).push(e);
  }

  const pickFromGroups = (groups, quota) => {
    const selected = [];
    const queues = groups.map(g => [...g]);
    while (selected.length < quota && queues.some(q => q.length > 0)) {
      for (const q of queues) {
        if (selected.length >= quota) break;
        if (q.length > 0) selected.push(q.shift());
      }
    }
    return selected;
  };

  if (allBanks) {
    const dbGroups = [];
    const libGroups = [];
    for (const [k, list] of byBankAndList.entries()) {
      if (k.startsWith('agency-db::')) dbGroups.push(list);
      else libGroups.push(list);
    }
    const half = Math.ceil(maxCount / 2);
    const dbPicked = pickFromGroups(dbGroups, Math.min(half, dbGroups.reduce((a, b) => a + b.length, 0)));
    const libPicked = pickFromGroups(libGroups, maxCount - dbPicked.length);
    return [...dbPicked, ...libPicked].slice(0, maxCount);
  }

  return pickFromGroups([...byBankAndList.values()], maxCount);
}

function buildReviewMarkdown(entries, byId, report) {
  const lines = [
    `# Revisión de Guiones Reescritos (${report.version})`,
    '',
    `- Generado: ${new Date().toISOString()}`,
    `- Procesados en esta corrida: **${report.processedInRun}** (Total en checkpoint: **${Object.keys(byId).length}** / ${report.totalAvailable})`,
    `- Aprobados: **${report.okCount}** · Revisión manual: **${report.manualReviewCount}** · Errores: **${report.errorCount}**`,
    ''
  ];

  let shown = 0;
  for (const e of entries) {
    const rec = byId[e.key];
    if (!rec) continue;
    shown++;
    const orig = e.item;
    const item = rec.script;
    const statusLabel = rec.status === 'ok' ? '✅ APROBADO' : '⚠️ REVISIÓN MANUAL';
    lines.push(`## ${shown}. [${e.bankSource}] ${e.listLabel} · \`${orig.id}\` — ${statusLabel}`);
    lines.push(`- **Modelo:** ${rec.model || 'n/a'} · **Tipo:** ${item.contentTypeCode || item.contentType || '-'} · **Pilar:** ${item.pilar || item.pillar || '-'} · **Checklist Biblia:** ${rec.bibleScore ?? '-'}/10 · **Claims:** ${rec.claimsOk ? 'OK' : 'Revisar'}`);
    if (rec.reasons?.length) lines.push(`- **Motivos revisión manual:** ${rec.reasons.join(' | ')}`);
    lines.push('');
    lines.push('**ANTES:**');
    lines.push(`- Gancho: ${orig.hook || orig.gancho || '(vacío)'}`);
    lines.push(`- Puente: ${orig.bridge || orig.hook2 || '(vacío)'}`);
    lines.push(`- Problema: ${orig.problem || '(vacío)'}`);
    lines.push(`- Entrega/Revelación: ${orig.delivery || orig.reveal || '(vacío)'}`);
    lines.push('');
    lines.push('**DESPUÉS:**');
    lines.push(`- **Gancho:** ${item.hook || ''}`);
    lines.push(`- **Puente:** ${item.bridge || ''}`);
    lines.push(`- **Problema:** ${item.problem || ''}`);
    lines.push(`- **Profundización:** ${item.development || ''}`);
    lines.push(`- **Entrega (solución):** ${item.delivery || item.solution || ''}`);
    lines.push(`- **Valor diferencial:** ${item.value || ''}`);
    lines.push(`- **Motivo para contactar:** ${item.contactReason || ''}`);
    lines.push(`- **Interacción:** ${item.question || ''}`);
    lines.push(`- **CTA:** ${item.cta || ''}`);
    lines.push(`- **Pantallas (${(item.screens || []).length}):** ${(item.screens || []).join(' | ')}`);
    lines.push(`- **Voz en off:** ${item.voiceover || ''}`);
    lines.push(`- **Búsqueda video:** \`${item.mediaQuery || ''}\` · **Regalo:** ${item.gift ? `${item.gift} (${item.commentKeyword})` : '(ninguno)'}`);
    lines.push(`- **Descripción:** ${String(item.description || '').replace(/\n/g, ' / ')}`);
    lines.push('');
    lines.push('---');
    lines.push('');
  }
  return lines.join('\n');
}

// ── Aplicar checkpoint a agency-db.json (--apply-db) ──────────
if (applyDbMode) {
  if (!fsSync.existsSync(checkpointPath)) {
    throw new Error(`No existe el checkpoint: ${checkpointPath}`);
  }
  const cp = JSON.parse(await fs.readFile(checkpointPath, 'utf8'));
  const byIdMap = cp?.byId || {};
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${AGENCY_DB_PATH}.pre-rewrite-${stamp}.bak.json`;
  await fs.copyFile(AGENCY_DB_PATH, backupPath);

  const db = readAgencyDB();
  const lists = db?.factoryLibrary?.scripts?.customLists || [];
  let updatedCount = 0;
  let skippedCount = 0;
  let totalInDb = 0;

  for (const list of lists) {
    const listId = list.id || 'custom';
    list.items = (list.items || []).map((orig, idx) => {
      totalInDb++;
      const itemId = String(orig.id || `${listId}-${idx + 1}`);
      const key = `agency-db:${listId}:${itemId}`;
      const rec = byIdMap[key];
      if (rec && rec.status === 'ok' && rec.script) {
        updatedCount++;
        return {
          ...rec.script,
          id: orig.id || rec.script.id,
          createdAt: orig.createdAt || rec.script.createdAt
        };
      }
      skippedCount++;
      return orig;
    });
    list.updatedAt = new Date().toISOString();
  }
  db.factoryLibrary = db.factoryLibrary || {};
  db.factoryLibrary.updatedAt = new Date().toISOString();
  saveAgencyDB(db);

  console.log(JSON.stringify({ backupPath, updatedCount, skippedCount, totalInDb }, null, 2));
  process.exit(0);
}

// ── Aplicar checkpoint a ideas-library.js (--apply-ideas-library) ──
if (applyIdeasLibMode) {
  if (!fsSync.existsSync(checkpointPath)) {
    throw new Error(`No existe el checkpoint: ${checkpointPath}`);
  }
  const cp = JSON.parse(await fs.readFile(checkpointPath, 'utf8'));
  const byIdMap = cp?.byId || {};
  const srcLibPath = DEFAULT_IDEAS_LIB_PATH;
  const vercelLibPath = path.join(REPO_ROOT, 'karen-agency-vercel', 'public', 'fabrica-de-reels', 'ideas-library.js');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(REPO_ROOT, '.agent', `ideas-library.js.pre-rewrite-${stamp}.bak.js`);
  await fs.copyFile(srcLibPath, backupPath);

  const KEEP_FIELDS = [
    'id', 'topicId', 'topic', 'badge', 'hook', 'hook2', 'bridge', 'problem', 'development',
    'value', 'delivery', 'application', 'solution', 'contactReason', 'question', 'interactionQuestion',
    'reveal', 'cta', 'messages', 'screens', 'voiceover', 'description', 'hashtags', 'highlight',
    'coverText', 'pinnedComment', 'contentType', 'contentTypeCode', 'pillar', 'framework',
    'contentFormat', 'interaction', 'visualStyle', 'suggestedTemplate', 'ksPreset',
    'suggestedStickers', 'suggestedSfx', 'beatSkin', 'gift', 'commentKeyword', 'mediaQuery',
    'estimatedDuration', 'originalConcept', 'strategyVersion', 'rewrittenAt', 'rewrittenBy', 'score'
  ];

  const curatedItems = [];
  for (const [k, rec] of Object.entries(byIdMap)) {
    if (!k.startsWith('ideas-library:')) continue;
    const raw = rec?.script;
    if (!raw || !raw.hook) continue;
    const clean = {};
    for (const f of KEEP_FIELDS) {
      if (raw[f] !== undefined && raw[f] !== '') clean[f] = raw[f];
    }
    clean.v2 = true;
    curatedItems.push(clean);
  }
  if (!curatedItems.length) throw new Error('El checkpoint no contiene guiones válidos de ideas-library.');

  let code = await fs.readFile(srcLibPath, 'utf8');

  // 1. Evitar que upgradeStrategy pise guiones IA ks-guidelines-ai-v3
  const upgradeTarget = '  function upgradeStrategy(item) {\n';
  if (!code.includes(upgradeTarget)) throw new Error('No se encontró upgradeStrategy(item) en ideas-library.js');
  if (!code.includes("item.strategyVersion === 'ks-guidelines-ai-v3'")) {
    code = code.replace(
      upgradeTarget,
      `${upgradeTarget}    if (item && item.strategyVersion === 'ks-guidelines-ai-v3') {\n      item.hook2 = item.hook2 || item.bridge || '';\n      item.interactionQuestion = item.interactionQuestion || item.question || '';\n      item.scriptSections = item.scriptSections || { hook: item.hook, bridge: item.bridge, problem: item.problem, development: item.development, delivery: item.delivery, application: item.application, interaction: item.question, cta: item.cta };\n      return item;\n    }\n`
    );
  }

  // 2. Reemplazar el generador combinatorio por CURATED_AI_BANK
  const allStart = code.indexOf('  const all = [];');
  const shuffledStart = code.indexOf('  function shuffled(items) {');
  if (allStart < 0 || shuffledStart < 0 || shuffledStart <= allStart) {
    throw new Error('No se encontraron los marcadores del banco combinatorio en ideas-library.js');
  }
  const bankBlock = `  const CURATED_AI_BANK = ${JSON.stringify(curatedItems, null, 2)};\n  const all = CURATED_AI_BANK.map((it, idx) => enrichScript(it, idx));\n\n`;
  code = code.slice(0, allStart) + bankBlock + code.slice(shuffledStart);

  // 3. Actualizar baseThemeList para contar dinámicamente desde `all`
  const themeListStart = code.indexOf('  const baseThemeList = [');
  const themeListEnd = code.indexOf('  ];', themeListStart);
  if (themeListStart < 0 || themeListEnd < 0) {
    throw new Error('No se encontró baseThemeList en ideas-library.js');
  }
  const newThemeList = `  const countByTopic = new Map();\n  for (const it of all) countByTopic.set(it.topicId, (countByTopic.get(it.topicId) || 0) + 1);\n  const baseThemeList = [\n    { id: 'ks-disenos', label: '✦ Diseños KS+ (50 guiones)', count: countByTopic.get('ks-disenos') || 0 },\n    { id: 'saludo-hora', label: \`🕒 Saludo automático según la hora (Ahora: \${slotNow.label})\`, count: (countByTopic.get('buenos-dias') || 0) + (countByTopic.get('buenas-tardes') || 0) + (countByTopic.get('buenas-noches') || 0) },\n    { id: 'buenos-dias', label: greetingBanks['buenos-dias'].label, count: countByTopic.get('buenos-dias') || 0 },\n    { id: 'buenas-tardes', label: greetingBanks['buenas-tardes'].label, count: countByTopic.get('buenas-tardes') || 0 },\n    { id: 'buenas-noches', label: greetingBanks['buenas-noches'].label, count: countByTopic.get('buenas-noches') || 0 },\n    ...themes.map(t => ({ id: t.id, label: t.label, count: countByTopic.get(t.id) || 0 }))\n  ];`;
  code = code.slice(0, themeListStart) + newThemeList + code.slice(themeListEnd + 4);

  await fs.writeFile(srcLibPath, code);
  await fs.writeFile(vercelLibPath, code);
  const st = await fs.stat(srcLibPath);
  console.log(JSON.stringify({
    backupPath,
    totalWritten: curatedItems.length,
    fileSizeKb: Math.round(st.size / 1024),
    syncedToVercel: true
  }, null, 2));
  process.exit(0);
}

// ── Carga de fuentes ────────────────────────────────────────────
let loadedSources = [];
let singleSourceMeta = null;
const inputBankSource = input && (path.resolve(input) === path.resolve(AGENCY_DB_PATH) || path.basename(input) === 'agency-db.json')
  ? 'agency-db'
  : 'input';

if (allBanks) {
  const dbSrc = loadJsonOrCsvSource(AGENCY_DB_PATH, 'agency-db');
  const libEntries = loadIdeasLibraryEntries(DEFAULT_IDEAS_LIB_PATH);
  loadedSources = [...dbSrc.entries, ...libEntries];
  singleSourceMeta = { dbSrc };
} else if (curatedIdeas) {
  const allLib = loadIdeasLibraryEntries(DEFAULT_IDEAS_LIB_PATH);
  const keepAll = new Set(['ks-disenos', 'buenos-dias', 'buenas-tardes', 'buenas-noches']);
  const byTheme = new Map();
  for (const e of allLib) {
    if (!byTheme.has(e.listId)) byTheme.set(e.listId, []);
    byTheme.get(e.listId).push(e);
  }
  const selected = [];
  for (const [listId, items] of byTheme.entries()) {
    if (keepAll.has(listId) || items.length <= perTheme) {
      selected.push(...items);
    } else {
      const step = items.length / perTheme;
      for (let i = 0; i < perTheme; i++) {
        selected.push(items[Math.floor(i * step)]);
      }
    }
  }
  loadedSources = selected;
  singleSourceMeta = { formatKind: 'ideas-library-curated' };
} else if (path.extname(input).toLowerCase() === '.js') {
  loadedSources = loadIdeasLibraryEntries(input);
  singleSourceMeta = { formatKind: 'ideas-library-js' };
} else {
  const src = loadJsonOrCsvSource(input, inputBankSource);
  loadedSources = src.entries;
  singleSourceMeta = src;
}

if (!useAi) {
  // Modo determinista legado compatible hacia atrás
  const upgraded = [];
  const report = {
    version: 'ks-hook-puente-entrega-v2',
    input: allBanks ? 'all-banks' : input,
    output,
    total: loadedSources.length,
    processed: 0,
    batches: [],
    startedAt: new Date().toISOString()
  };
  for (let start = 0; start < loadedSources.length; start += batchSize) {
    const slice = loadedSources.slice(start, start + batchSize);
    const batch = slice.map((e, idx) => normalizeScriptItem(e.item, e.listId, e.listLabel, start + idx, e.item.source || 'migration')).filter(Boolean);
    upgraded.push(...batch);
    report.processed = upgraded.length;
    report.batches.push({ start, count: batch.length, finishedAt: new Date().toISOString() });
    await fs.mkdir(path.dirname(path.resolve(checkpointPath)), { recursive: true });
    await fs.writeFile(checkpointPath, JSON.stringify({ report, items: upgraded }, null, 2));
  }
  if (singleSourceMeta?.isCsv) {
    const headers = ['id', 'topic', 'hook', 'bridge', 'problem', 'development', 'value', 'delivery', 'application', 'solution', 'question', 'contactReason', 'reveal', 'cta', 'messages', 'description', 'hashtags', 'badge', 'pillar', 'visualStyle', 'suggestedTemplate'];
    const lines = [headers.join(',')];
    for (const x of upgraded) lines.push(headers.map(h => cell(h === 'messages' ? (x.messages || []).join(' | ') : x[h])).join(','));
    await fs.writeFile(output, `\uFEFF${lines.join('\r\n')}\r\n`);
  } else {
    await fs.writeFile(output, JSON.stringify(upgraded, null, 2));
  }
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ output, total: report.total, processed: report.processed, batches: report.batches.length }, null, 2));
  process.exit(0);
}

// ── Modo IA (--ai) ──────────────────────────────────────────────
await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });

let byId = {};
if (resumeMode && fsSync.existsSync(checkpointPath)) {
  try {
    const cp = JSON.parse(await fs.readFile(checkpointPath, 'utf8'));
    if (cp?.byId && typeof cp.byId === 'object') byId = cp.byId;
  } catch (err) {
    console.warn(`⚠️ No se pudo leer checkpoint previo (${err.message}); arrancando limpio.`);
  }
}

const pending = loadedSources.filter(e => {
  const prev = byId[e.key];
  if (!prev) return true;
  if (retryManual && prev.status === 'manual_review') return true;
  return false;
});
const toProcess = sampleAcrossLists
  ? selectSampleAcrossLists(pending, limit || pending.length)
  : (limit > 0 ? pending.slice(0, limit) : pending);

const report = {
  version: 'ks-guidelines-ai-v3',
  mode: 'ai',
  sources: allBanks ? [AGENCY_DB_PATH, DEFAULT_IDEAS_LIB_PATH] : [input],
  output,
  reviewMdPath,
  totalAvailable: loadedSources.length,
  alreadyInCheckpoint: Object.keys(byId).length,
  selectedForRun: toProcess.length,
  processedInRun: 0,
  okCount: 0,
  manualReviewCount: 0,
  errorCount: 0,
  byCategory: {},
  batches: [],
  errors: [],
  startedAt: new Date().toISOString()
};

console.log(`🚀 Iniciando reescritura IA | Total banco: ${loadedSources.length} | Pendientes: ${pending.length} | A procesar ahora: ${toProcess.length} | Lote: ${batchSize}`);

for (let start = 0; start < toProcess.length; start += batchSize) {
  const batch = toProcess.slice(start, start + batchSize);
  let rawByKey = new Map();
  let batchModel = '';

  try {
    const prompt = buildRewriteBatchPrompt(batch);
    const res = await callGeminiJson(prompt, { expectArray: true, temperature: 0.7 });
    batchModel = res.model;
    const arr = Array.isArray(res.data) ? res.data : (res.data?.items || []);
    for (const obj of arr) {
      if (obj && obj.id) rawByKey.set(String(obj.id), obj);
    }
  } catch (err) {
    console.error(`❌ Error en lote ${start}-${start + batch.length}: ${err.message}`);
    report.errors.push({ batchStart: start, error: err.message });
    if (/Autenticación Gemini fallida|\((429|503)\)/i.test(String(err.message || ''))) {
      // Si se cortó por cuota, saturación 503 o clave, guardamos checkpoint y frenamos limpio
      await fs.writeFile(checkpointPath, JSON.stringify({ report, byId }, null, 2));
      throw err;
    }
  }

  for (const entry of batch) {
    let raw = rawByKey.get(entry.key);
    let modelUsed = batchModel || 'gemini';
    let merged = raw ? mergeAiResult(entry, raw, modelUsed) : null;
    let validation = validateRewrittenScript(merged);

    if (!validation.ok) {
      try {
        if (delayMs > 0) await sleep(Math.min(delayMs, 1000));
        const fixPrompt = buildSingleFixPrompt(entry, merged || raw || entry.item, validation.reasons);
        const fixRes = await callGeminiJson(fixPrompt, { expectArray: false, temperature: 0.65 });
        modelUsed = fixRes.model;
        const fixedRaw = Array.isArray(fixRes.data) ? fixRes.data[0] : fixRes.data;
        const fixedMerged = fixedRaw ? mergeAiResult(entry, fixedRaw, modelUsed) : null;
        const fixedVal = validateRewrittenScript(fixedMerged);
        if (fixedVal.ok) {
          merged = fixedMerged;
          validation = fixedVal;
        } else {
          validation = fixedVal;
        }
      } catch (fixErr) {
        validation.reasons.push(`Reintento individual falló: ${fixErr.message}`);
        report.errors.push({ id: entry.key, error: fixErr.message });
      }
    }

    const catKey = `${entry.bankSource}:${entry.listId}`;
    report.byCategory[catKey] = report.byCategory[catKey] || { label: entry.listLabel, ok: 0, manualReview: 0 };

    if (validation.ok && merged) {
      byId[entry.key] = {
        status: 'ok',
        model: modelUsed,
        bibleScore: validation.bibleChecklist?.passedCount ?? 10,
        claimsOk: Boolean(validation.claimsCheck?.ok),
        reasons: [],
        script: merged
      };
      report.okCount++;
      report.byCategory[catKey].ok++;
    } else {
      byId[entry.key] = {
        status: 'manual_review',
        model: modelUsed,
        bibleScore: validation.bibleChecklist?.passedCount ?? 0,
        claimsOk: Boolean(validation.claimsCheck?.ok),
        reasons: validation.reasons,
        script: {
          ...entry.item,
          needsManualReview: true,
          manualReviewReasons: validation.reasons
        }
      };
      report.manualReviewCount++;
      report.byCategory[catKey].manualReview++;
    }
    report.processedInRun++;
  }

  report.batches.push({ start, count: batch.length, model: batchModel, finishedAt: new Date().toISOString() });
  await fs.writeFile(checkpointPath, JSON.stringify({ report, byId }, null, 2));
  console.log(`✅ Lote ${start + 1}–${start + batch.length} guardado (${report.okCount} OK, ${report.manualReviewCount} revisión manual)`);

  if (start + batchSize < toProcess.length && delayMs > 0) {
    await sleep(delayMs);
  }
}

report.errorCount = report.errors.length;
report.finishedAt = new Date().toISOString();

// Escribir salida estructurada sin pisar el origen
if (allBanks) {
  const dbOut = structuredClone(singleSourceMeta.dbSrc.data);
  const lists = dbOut.factoryLibrary?.scripts?.customLists || [];
  for (const list of lists) {
    list.items = (list.items || []).map((it, idx) => {
      const k = `agency-db:${list.id || 'custom'}:${String(it.id || `${list.id}-${idx + 1}`)}`;
      return byId[k]?.script || it;
    });
  }
  const ideasItems = loadedSources
    .filter(e => e.bankSource === 'ideas-library')
    .map(e => byId[e.key]?.script || e.item);
  await fs.writeFile(output, JSON.stringify({
    version: report.version,
    generatedAt: report.finishedAt,
    agencyDb: dbOut,
    ideasLibraryItems: ideasItems
  }, null, 2));
} else if (singleSourceMeta?.formatKind === 'factoryLibrary.scripts.customLists' || singleSourceMeta?.formatKind === 'scripts.customLists' || singleSourceMeta?.formatKind === 'customLists') {
  const out = structuredClone(singleSourceMeta.data);
  const targetLists = out.customLists || out.scripts?.customLists || out.factoryLibrary?.scripts?.customLists;
  for (const list of targetLists) {
    list.items = (list.items || []).map((it, idx) => {
      const k = `${inputBankSource}:${list.id || 'custom'}:${String(it.id || `${list.id}-${idx + 1}`)}`;
      return byId[k]?.script || it;
    });
  }
  await fs.writeFile(output, JSON.stringify(out, null, 2));
} else {
  const outItems = loadedSources.map(e => byId[e.key]?.script || e.item);
  await fs.writeFile(output, JSON.stringify(outItems, null, 2));
}

await fs.writeFile(reportPath, JSON.stringify(report, null, 2));
await fs.writeFile(reviewMdPath, buildReviewMarkdown(
  loadedSources.filter(e => byId[e.key]),
  byId,
  report
));

console.log(JSON.stringify({
  output,
  reviewMdPath,
  reportPath,
  totalAvailable: report.totalAvailable,
  processedInRun: report.processedInRun,
  okCount: report.okCount,
  manualReviewCount: report.manualReviewCount,
  errorCount: report.errorCount
}, null, 2));
