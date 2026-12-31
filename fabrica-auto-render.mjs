#!/usr/bin/env node
/**
 * fabrica-auto-render.mjs — Fábrica de Reels sin pantalla.
 * ─────────────────────────────────────────────────────────────
 * Lo lanza el puente (cola de creación) con --job=<archivo.json>. Abre la Fábrica de Reels
 * en un Chrome oculto, carga los videos del cliente, deja que elija plantilla/guion/música
 * para cada uno, graba los reels (y historias) y los guarda en el perfil del cliente
 * llamando al propio puente (reels-factory/save-production).
 *
 * Salida por consola (el puente la lee):
 *   SAVED:{"ok":true,"postId":"...","uploadId":"...","format":"reel","filename":"..."}
 * Código de salida: 0 = guardó al menos uno · 1 = error.
 *
 * Variables: FACTORY_TOKEN (token admin interno), FACTORY_HEADED=1 (ver la ventana),
 *            FACTORY_CHROME_PATH (Chrome a usar), FACTORY_TIMEOUT_MS (por defecto 30 min).
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);

const jobPath = arg('job');
if (!jobPath || !fs.existsSync(jobPath)) {
  console.error('Falta --job=<archivo.json>');
  process.exit(1);
}
const job = JSON.parse(fs.readFileSync(jobPath, 'utf8'));
const token = process.env.FACTORY_TOKEN || '';
const profileDir = arg('profile-dir') || path.join(__dirname, '.agent', 'factory-browser-profile');
const headed = process.env.FACTORY_HEADED === '1';
const TIMEOUT_MS = Number(process.env.FACTORY_TIMEOUT_MS) || 30 * 60_000;

// /agency-uploads y /media/profiles piden token. Sin Cloudinary, el video de stock solo existe en la PC: la Fábrica lo
// pedía sin token (401 «No se pudo descargar el video») y la cola caía al método rápido de ffmpeg (30-dic, TradeShare).
const absUrl = u => {
  const s = String(u || '');
  if (/^https?:\/\//i.test(s)) return s;
  const full = `${job.baseUrl}${s.startsWith('/') ? '' : '/'}${s}`;
  if (!token || !/^\/?(agency-uploads|media\/profiles)\//.test(s) || /[?&]token=/.test(s)) return full;
  return `${full}${full.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
};

async function launch() {
  fs.mkdirSync(profileDir, { recursive: true });
  const gpuArgs = fs.existsSync('/dev/dri/renderD128')
    ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
    : [];
  const base = {
    headless: !headed,
    viewport: { width: 1280, height: 900 },
    args: [
      '--autoplay-policy=no-user-gesture-required',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      ...gpuArgs,
      // Grabar en tiempo real necesita que el navegador no "duerma" la pestaña oculta
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows'
    ]
  };
  const candidates = [
    arg('executable-path'),
    process.env.FACTORY_CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/brave-browser',
    '/opt/brave.com/brave/brave',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);
  for (const exe of candidates) {
    if (fs.existsSync(exe)) {
      console.log(`🌐 Usando navegador con soporte de video: ${exe}`);
      return chromium.launchPersistentContext(profileDir, { ...base, executablePath: exe });
    }
  }
  try {
    return await chromium.launchPersistentContext(profileDir, { ...base, channel: 'chrome' });
  } catch (e) {
    console.log(`⚠️ No encontré Google Chrome/Brave (${String(e.message).split('\n')[0]}). Uso el Chromium de Playwright: puede no leer videos H.264.`);
    return chromium.launchPersistentContext(profileDir, base);
  }
}

function withTimeout(promise, ms, label) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label}: se agotó el tiempo (${Math.round(ms / 60000)} min).`)), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

let context;
let exitCode = 1;
let okCount = 0;
let reported = 0;
try {
  console.log(`🏭 Fábrica automática para ${job.businessName}: ${job.videos.length} video(s), salida "${job.kind}".`);
  context = await launch();
  // La Fábrica (misma dirección que el puente) usa estos datos para sincronizar su biblioteca y guardar
  await context.addInitScript(t => {
    try {
      localStorage.setItem('karen_admin_token', t);
      localStorage.setItem('karen_admin_bridge_token', t);
    } catch {}
  }, token);

  const page = context.pages()[0] || await context.newPage();
  page.on('console', m => { if (m.type() === 'error') console.log(`[página] ${m.text().slice(0, 220)}`); });
  page.on('pageerror', e => console.log(`[página] error: ${String(e.message).slice(0, 220)}`));
  page.on('response', r => { if (r.status() >= 400) console.log(`[página] HTTP ${r.status()} ${r.url().slice(0, 140)}`); });
  // Cada pieza se informa apenas se guarda (el puente lee las líneas SAVED a medida que llegan):
  // si el lote se corta por tiempo, lo ya subido no se pierde ni se vuelve a hacer.
  await page.exposeFunction('__fabricaGuardada', s => {
    console.log(`SAVED:${JSON.stringify(s)}`);
    reported++;
    if (s?.ok) okCount++;
  });

  const qs = new URLSearchParams({ client: job.businessName || '', clientId: job.clientId || '', handle: job.handle || '', topic: job.topic || '' });
  await page.goto(`${job.baseUrl}/fabrica-de-reels/?${qs}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(
    () => window.ReelsFactory && window.ReelStudio && typeof window.ReelsFactory.exportBatch === 'function',
    null,
    { timeout: 60_000 }
  );
  // Deja que la biblioteca guardada (plantillas editadas, bloqueadas, guiones) se descargue del servidor
  await page.waitForTimeout(3500);

  const cfg = {
    kind: job.kind,
    token,
    saveUrl: job.saveUrl,
    autoPublish: Boolean(job.autoPublish),
    isFactoryAvatarReel: Boolean(job.isFactoryAvatarReel),
    slots: job.slots || [],
    storySlots: job.storySlots || [],
    videos: job.videos.map(v => ({ id: v.id, name: v.name, url: absUrl(v.url), idea: v.idea || null, endCard: v.endCard || null, groupId: v.groupId || '', clipIndex: Number(v.clipIndex) || 0 })),
    preferTemplates: Array.isArray(job.preferTemplates) ? job.preferTemplates : [],
    avoidTemplates: Array.isArray(job.avoidTemplates) ? job.avoidTemplates : []
  };

  console.log('🎬 Cargando videos en la Fábrica y eligiendo plantillas...');
  const saved = await withTimeout(page.evaluate(async c => {
    const api = window.ReelsFactory;
    const st = window.ReelStudio.state;
    st.outKind = c.kind;          // reel | story | both
    st.factoryMode = true;
    st.premiumMode = true;
    st.directorMode = true;
    st.autoExport = false;        // exportamos nosotros, una sola vez
    // Aprendizaje: las plantillas que mejor rindieron se usan más (60 % de las tandas); el resto explora
    if (c.preferTemplates.length >= 2 && Math.random() < 0.6) {
      st.favorites = c.preferTemplates.slice();
      st.onlyFavorites = true;
    } else {
      st.onlyFavorites = false;
    }
    await api.loadVideosFromUrls(c.videos.map(v => ({ url: v.url, name: v.name })), { replace: true });
    if (!api.getRows().length) throw new Error('La Fábrica no armó ningún reel con esos videos.');

    // Guion escrito por Gemini mirando cada video: reemplaza el texto genérico y recorta el mejor tramo
    const R = window.ReelStudio;
    await new Promise(r => setTimeout(r, 1500)); // duración de cada video
    st.rows.forEach(row => { row._members = [Number(row.cfg?.video ?? 0)]; });
    // Guion COMPLETO (reels de prueba de prospectos y publicitarios: idea.fullScript): cada fila arranca con un guion de
    // la biblioteca del rubro y sus secciones (scriptSections, screens, question…) tienen prioridad sobre problem/
    // development. Se reemplaza el guion entero para que ninguna etapa muestre texto de la biblioteca que no es de esta marca.
    const applyFullScript = (row, idea) => {
      if (!idea?.fullScript) return;
      row.scriptSections = {
        hook: idea.hook || '', bridge: idea.bridge || '', problem: idea.problem || '', development: idea.development || '',
        delivery: idea.delivery || '', application: '', interaction: idea.question || '', cta: idea.cta || ''
      };
      row.screens = Array.isArray(idea.messages) ? idea.messages.slice(0, 6) : [];
      row.solution = idea.delivery || idea.development || '';
      row.value = '';
      row.application = '';
      row.question = idea.question || '';
      row.voiceover = '';
      row.body = '';
      row.badge = idea.badge || '';
      row.topic = idea.badge || row.topic;
      // Palabra para comentar y regalo de la biblioteca: solo si el guion los trae
      row.commentKeyword = idea.commentKeyword || '';
      row.gift = idea.gift || '';
    };

    // Campañas (clips de Meta AI de una misma historia): se unen en UN reel, en orden, con continuidad
    const groups = new Map();
    c.videos.forEach((v, idx) => { if (v.groupId) groups.set(v.groupId, [...(groups.get(v.groupId) || []), idx]); });
    for (const members of groups.values()) {
      if (members.length < 2) continue;
      members.sort((a, b) => c.videos[a].clipIndex - c.videos[b].clipIndex);
      const rowOf = idx => st.rows.findIndex(r => Number(r.cfg?.video) === idx);
      const mainIdx = rowOf(members[0]);
      if (mainIdx < 0) continue;
      const main = st.rows[mainIdx];
      const clips = R.ensureRowClips(mainIdx);
      clips.length = 0;
      for (const idx of members) {
        const v = st.videos[idx];
        const idea = c.videos[idx].idea || {};
        clips.push({ type: 'video', mediaIndex: idx, trimStart: idea.trimStart || 0, trimEnd: idea.trimEnd || v?.duration || 0 });
      }
      // Guion de la campaña: gancho del primer clip, el desarrollo de los del medio y el cierre del último
      const ideas = members.map(idx => c.videos[idx].idea).filter(Boolean);
      if (ideas.length) {
        main.hook = ideas[0].hook || main.hook;
        main.messages = ideas.flatMap((d, k) => [...(k > 0 && d.hook ? [d.hook] : []), ...(d.messages || [])]).slice(0, 10);
        main.reveal = ideas[ideas.length - 1].reveal || main.reveal;
        if (ideas[0].caption) main.description = ideas[0].caption;
        if (ideas[0].hashtags) main.hashtags = ideas[0].hashtags;
        // Guion completo del primer clip (reels de prueba y publicitarios lo traen entero): si no, el Director
        // completa problema, desarrollo y cierre con textos genéricos de su biblioteca que no son de esta marca
        for (const k of ['hook2', 'bridge', 'problem', 'development', 'delivery', 'archetype', 'cta', 'visualStyle', 'suggestedTemplate', 'gift', 'commentKeyword']) {
          if (ideas[0][k]) main[k] = ideas[0][k];
        }
        applyFullScript(main, ideas[0]);
      }
      if (c.videos[members[0]]?.endCard) main.businessEndCard = c.videos[members[0]].endCard;
      main._members = members;
      main._merged = true;
      st.rows = st.rows.filter((r, k) => k === mainIdx || !members.includes(Number(r.cfg?.video)));
    }

    st.rows.forEach((row, i) => {
      if (row._merged) return;
      const vIdx = Number(row.cfg?.video ?? i);
      // Placa final con los datos del negocio (solo en los reels que la necesitan: ver business-info.mjs)
      if (c.videos[vIdx]?.endCard) row.businessEndCard = c.videos[vIdx].endCard;
      const idea = c.videos[vIdx]?.idea;
      if (!idea) return;
      if (idea.hook) row.hook = idea.hook;
      if (idea.hook2) row.hook2 = idea.hook2;
      if (idea.bridge) row.bridge = idea.bridge;
      if (idea.problem) row.problem = idea.problem;
      if (idea.development) row.development = idea.development;
      if (idea.delivery) row.delivery = idea.delivery;
      if (idea.archetype) row.archetype = idea.archetype;
      if (idea.reveal) row.reveal = idea.reveal;
      if (idea.cta) row.cta = idea.cta;
      if (idea.visualStyle) row.visualStyle = idea.visualStyle;
      if (idea.suggestedTemplate) row.suggestedTemplate = idea.suggestedTemplate;
      if (Array.isArray(idea.messages) && idea.messages.length) row.messages = idea.messages.slice(0, 8);
      if (idea.caption) row.description = idea.caption;
      if (idea.hashtags) row.hashtags = idea.hashtags;
      applyFullScript(row, idea);
      // Director (reel-director.js): regalo y palabra para comentar
      if (idea.gift) row.gift = idea.gift;
      if (idea.commentKeyword) row.commentKeyword = idea.commentKeyword;
      if (idea.trimEnd && typeof R.ensureRowClips === 'function') {
        const clips = R.ensureRowClips(i);
        if (Array.isArray(clips) && clips.length === 1 && clips[0].type === 'video') {
          clips[0].trimStart = idea.trimStart || 0;
          clips[0].trimEnd = idea.trimEnd;
        }
      }
      // Si tocó una plantilla que rindió mal, se cambia por otra
      const tpl = R.value ? R.value(i, 'style') : '';
      if (tpl && c.avoidTemplates.includes(tpl) && c.preferTemplates.length) {
        row.cfg = { ...(row.cfg || {}), style: c.preferTemplates[i % c.preferTemplates.length] };
      }
      if (st.premiumMode && row.cfg) {
        if (Array.isArray(row.cfg.extraTexts)) row.cfg.extraTexts = row.cfg.extraTexts.filter(x => !x?.autoRevealStage);
        if (Array.isArray(row.cfg.stickers)) row.cfg.stickers = row.cfg.stickers.filter(s => !s?.auto && !s?.autoDirector);
      }
    });
    const templateOf = i => { try { return R.value ? String(R.value(i, 'style') || '') : ''; } catch { return ''; } };
    const report = async s => { try { await window.__fabricaGuardada(s); } catch {} return s; };

    // Node corta las cabeceras de más de ~16 KB (error 431 y el reel no se guarda): se achican los datos opcionales
    const fitHeaders = headers => {
      const size = () => Object.entries(headers).reduce((n, [k, v]) => n + k.length + String(v).length + 4, 0);
      for (const k of ['X-Premium-Evaluation', 'X-QC-Report', 'X-Avatar-Phrases']) if (size() > 12_000) headers[k] = '';
      if (size() > 12_000) {
        // Cortar sin dejar una letra con tilde a medias (%C3 suelto): el servidor haría decodeURIComponent y fallaría
        let cap = headers['X-Caption'].slice(0, 6000).replace(/%[0-9A-F]?$/i, '');
        for (let k = 0; k < 4; k++) { try { decodeURIComponent(cap); break; } catch { cap = cap.replace(/%[0-9A-F]{2}$/i, ''); } }
        headers['X-Caption'] = cap;
      }
      return headers;
    };

    // Sube UNA pieza al perfil del cliente apenas se graba (no se juntan todos los videos en memoria)
    const saveOne = async it => {
      if (!it?.blob) return report({ ok: false, index: it?.index, format: it?.format || 'reel', filename: it?.filename, error: 'La grabación no devolvió el video.' });
      // Frenado por calidad (grabación a saltos, etc.): no se sube al perfil del cliente
      if (it.heldForReview) {
        return report({ ok: false, index: it.index, format: it.format || 'reel', filename: it.filename, qcStatus: 'intervencion', error: it.idea?.production?.error || 'Necesita revisión' });
      }
      const rowIdx = Number.isFinite(Number(it.index)) ? Number(it.index) : 0;
      const members = Array.isArray(it.idea?._members) && it.idea._members.length ? it.idea._members : [Number(it.idea?.cfg?.video) || 0];
      const src = c.videos[members[0]] || c.videos[0];
      const uploadIds = members.map(m => c.videos[m]?.id).filter(Boolean);
      // Reels y historias en los horarios de su tipo según el régimen del cliente
      const slotList = it.format === 'story' && c.storySlots.length ? c.storySlots : c.slots;
      const baseSlot = slotList[rowIdx] ? new Date(slotList[rowIdx]).getTime() : 0;
      const slotIso = baseSlot ? new Date(baseSlot + (it.format === 'story' && !c.storySlots.length ? 4 * 3600_000 : 0)).toISOString() : '';
      const idea = it.idea || {};
      const headers = {
        Authorization: `Bearer ${c.token}`,
        'Content-Type': String(it.blob.type || 'video/webm').split(';')[0].trim() || 'video/webm',
        'X-Filename': encodeURIComponent(it.filename || `reel_${Date.now()}.webm`),
        'X-Hook': encodeURIComponent(idea.hook || ''),
        'X-Reveal': encodeURIComponent(idea.reveal || ''),
        'X-Caption': encodeURIComponent(idea.description || ''),
        'X-Hashtags': encodeURIComponent(idea.hashtags || ''),
        'X-Auto-Publish': c.autoPublish ? '1' : '0',
        'X-Factory-Avatar-Reel': c.isFactoryAvatarReel ? '1' : '0',
        'X-Publish-Now': '0',
        'X-Format': it.format === 'story' ? 'story' : 'reel',
        // Para el ranking de retención: qué dijo el avatar (en orden) y cuánto dura el reel
        'X-Avatar-Phrases': encodeURIComponent(JSON.stringify((it.avatarPhrases || []).slice(0, 6).map(p => String(p).slice(0, 140)))),
        'X-Duration-Sec': String(Number(it.durationSec) || ''),
        'X-Source-Upload-Id': src.id,
        'X-Template-Id': encodeURIComponent(templateOf(rowIdx)),
        'X-Pillar': encodeURIComponent(src.idea?.pillar || ''),
        'X-Content-Type': encodeURIComponent(src.idea?.contentType || idea.contentType || ''),
        'X-Series-Id': encodeURIComponent(src.idea?.seriesName || idea.seriesName || ''),
        'X-Archetype': encodeURIComponent(idea.premiumEvaluation?.archetype || idea.cfg?.archetype || ''),
        'X-Premium-Evaluation': idea.premiumEvaluation ? encodeURIComponent(JSON.stringify(idea.premiumEvaluation)) : '',
        // Informe del control de calidad (VQC): estado, puntaje y lo que se reparó
        'X-QC-Report': idea.qcReport ? encodeURIComponent(JSON.stringify({ status: idea.qcReport.status, score: idea.qcReport.score, issues: (idea.qcReport.issues || []).map(x => x.code), repairs: idea.qcReport.repairs || [] })) : ''
      };
      if (slotIso) headers['X-Schedule-At'] = encodeURIComponent(slotIso);
      fitHeaders(headers);
      try {
        // Con tiempo máximo: una subida colgada no frena el resto del lote
        const r = await fetch(c.saveUrl, { method: 'POST', headers, body: it.blob, signal: AbortSignal.timeout(5 * 60_000) });
        const j = await r.json().catch(() => ({}));
        return report({
          ok: Boolean(j.success),
          postId: j.post?.id || '',
          templateId: templateOf(rowIdx),
          uploadId: src.id,
          uploadIds,
          format: it.format || 'reel',
          filename: it.filename,
          premiumScore: idea.premiumEvaluation?.average ?? null,
          qcStatus: idea.qcReport?.status || '',
          qcScore: idea.qcReport?.score ?? null,
          error: j.error || (r.ok ? '' : `HTTP ${r.status}`)
        });
      } catch (e) {
        return report({ ok: false, uploadId: src.id, uploadIds, format: it.format || 'reel', filename: it.filename, error: String(e.message || e) });
      }
    };

    // La música del tema se baja aparte: esperarla ANTES de grabar, si no los reels salen sin música
    if (st._musicPending) {
      try { await st._musicPending; } catch {}
    }
    const exported = await api.exportBatch({ autoDownload: false, onItem: saveOne });
    // Reels que no salieron: los frenó el control de calidad o falló la grabación. Quedan informados para
    // reintentarlos solos, sin rehacer el lote (antes un reel que fallaba al grabar desaparecía sin rastro).
    const exportedIdx = new Set((exported || []).map(it => Number(it.index)));
    for (const [idx, row] of (st.rows || []).entries()) {
      if (!row || exportedIdx.has(idx)) continue;
      if (row.qcReport?.status === 'rechazado') {
        await report({ ok: false, index: idx, qcStatus: 'rechazado', qcScore: row.qcReport.score, error: `Control de calidad: ${(row.qcReport.critical || []).map(x => x.code).join(', ')}` });
      } else {
        await report({ ok: false, index: idx, error: row.production?.error || 'No se pudo grabar este reel.' });
      }
    }
    return (exported || []).length;
  }, cfg), TIMEOUT_MS, 'Render de la Fábrica');

  console.log(okCount ? `✅ ${okCount} pieza(s) guardada(s) en el perfil del cliente (${saved} grabada(s)).` : '❌ No se pudo guardar ninguna pieza.');
  exitCode = okCount ? 0 : 1;
} catch (err) {
  console.error(`❌ ${err.message}`);
  exitCode = 1;
} finally {
  await context?.close().catch(() => {});
}
process.exit(exitCode);
