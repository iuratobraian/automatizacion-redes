/**
 * motion-auto-director.mjs — «Motion automático»: un generador de contenido APARTE de las historias diarias,
 * los carruseles automáticos y la Fábrica. Tiene su propio estilo (reels animados con el motor de escenas,
 * historias animadas y carruseles con las plantillas del editor), su propia configuración por cliente
 * (client.motionAutoConfig) y su propia memoria para no repetir temas ni estilos.
 *
 *   motionAutoConfig(client)                → configuración normalizada (apagado por defecto)
 *   dueMotionFormats(client, now)           → qué formatos tocan ahora según cuántos por semana
 *   planMotionPack(client, { now, seed })    → plan (MotionPlanner) + tema + estilo elegidos
 *   generateMotionAutoForClient(client, deps)→ renderiza, sube y devuelve los posts nuevos + memoria
 *
 * Nada se publica sin aprobación salvo que el cliente tenga motionAutoConfig.autoApprove = true.
 * No inventa cifras: saca del plan las escenas de «dato» (los números del banco no son de este cliente).
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { SCENE_BRAND_IDS, SCENE_BRANDS, SUB_STYLES } from './fabrica de reels/hyperframes-scenes.mjs';
import { renderTemplateSlide, EditorPlantillas } from './editor-template-renderer.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PLANNER_FILE = path.join(ROOT, 'fabrica de reels', 'motion-planner.js');
export const MOTION_AUTO_SOURCE = 'motion_auto';
const DAY = 86_400_000;

let plannerCache = null;
/** Carga motion-planner.js (es del navegador) en un contexto aislado. */
export function loadMotionPlanner() {
  if (plannerCache) return plannerCache;
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(PLANNER_FILE, 'utf8'), sandbox, { filename: 'motion-planner.js' });
  plannerCache = sandbox.window.MotionPlanner;
  if (!plannerCache?.plan) throw new Error('No se pudo cargar el planificador de Motion.');
  return plannerCache;
}

/* Rubro del cliente → tema del planificador */
const TOPIC_RULES = [
  [/trad|forex|cripto|bolsa|inversi/, 'trading'], [/estetic|belleza|spa|u[ñn]as|peluq|skin|cosmet|depil/, 'estetica'],
  [/gastro|restaur|comida|cafe|bar\b|pizz|panader|cocina|food/, 'gastronomia'], [/fitness|gym|gimnas|entren|deport|yoga|pilates/, 'fitness'],
  [/inmobil|propiedad|real ?estate|alquiler|departament/, 'inmobiliaria'], [/\bia\b|intelig|automatiz|software|tecnolog|\btech/, 'ia'],
  [/finanz|contad|ahorro|presupuest|seguro/, 'finanzas'], [/psicolog|terap|coach|mental|bienestar/, 'psicologia'],
  [/creador|influenc|youtub|contenido|podcast/, 'creadores'], [/productiv|organiz|habito/, 'productividad'],
  [/marketing|agencia|redes|social media|publicidad/, 'marketing'], [/emprend|negocio|pyme|tienda|venta|comerc/, 'emprendimiento']
];
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export function topicsForClient(client = {}) {
  const text = norm(`${client.niche || ''} ${client.category || ''} ${client.businessType || ''} ${client.description || ''}`);
  const out = [];
  for (const [re, id] of TOPIC_RULES) if (re.test(text) && !out.includes(id)) out.push(id);
  return out.length ? out : ['emprendimiento', 'marketing'];
}

const FORMATS = ['reel', 'stories', 'carousel'];
const DEFAULTS = Object.freeze({
  enabled: false,
  autoApprove: false,
  perWeek: { reel: 3, stories: 2, carousel: 1 },
  hours: { reel: 19, stories: 12, carousel: 21 },
  look: 'moderno',
  subStyle: 'auto',
  storyGapMinutes: 3
});
const clampInt = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

export function motionAutoConfig(client = {}) {
  const c = client.motionAutoConfig || {};
  const perWeek = {}, hours = {};
  for (const f of FORMATS) {
    perWeek[f] = clampInt(c.perWeek?.[f], 0, 7, DEFAULTS.perWeek[f]);
    hours[f] = clampInt(c.hours?.[f], 6, 23, DEFAULTS.hours[f]);
  }
  return {
    enabled: c.enabled === true,
    autoApprove: c.autoApprove === true,
    perWeek, hours,
    look: c.look === 'clasico' ? 'clasico' : 'moderno',
    subStyle: SUB_STYLES.includes(c.subStyle) ? c.subStyle : 'auto',
    storyGapMinutes: clampInt(c.storyGapMinutes, 1, 120, DEFAULTS.storyGapMinutes)
  };
}
/** Valida lo que llega del panel (solo campos conocidos). */
export function sanitizeMotionAutoConfig(input = {}) {
  return motionAutoConfig({ motionAutoConfig: input && typeof input === 'object' ? input : {} });
}

export function getMotionMemory(client = {}) {
  const m = client.motionAutoMemory || {};
  const arr = v => (Array.isArray(v) ? v.slice(0, 60) : []);
  return { scripts: arr(m.scripts), topics: arr(m.topics), brands: arr(m.brands), titles: arr(m.titles), lastAt: { ...(m.lastAt || {}) }, lastTry: { ...(m.lastTry || {}) }, history: arr(m.history), seed: Number(m.seed) || 0 };
}

/** Formatos que tocan: cada uno cada 7/perWeek días (con 10 % de margen para que no se corra el horario). */
export function dueMotionFormats(client = {}, now = Date.now()) {
  const cfg = motionAutoConfig(client), mem = getMotionMemory(client);
  return FORMATS.filter(f => {
    if (!cfg.perWeek[f]) return false;
    const last = Date.parse(mem.lastAt[f] || '') || 0;
    const tried = Date.parse(mem.lastTry[f] || '') || 0;
    // Si el último intento falló, espera 3 h antes de reintentar (no martilla el render ni la subida)
    return now - last >= (7 / cfg.perWeek[f]) * DAY * 0.9 && now - tried >= 3 * 3_600_000;
  });
}

/** Próximo horario libre del formato: desde mañana, a la hora configurada, sin otro post Motion ese día y formato. */
export function nextMotionSlot(client = {}, format = 'reel', now = Date.now()) {
  const cfg = motionAutoConfig(client);
  const busy = new Set((client.posts || [])
    .filter(p => p && p.source === MOTION_AUTO_SOURCE && p.motionMeta?.format === format && p.scheduledAt && !['archived', 'discarded', 'rejected'].includes(p.status))
    .map(p => new Date(p.scheduledAt).toDateString()));
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(cfg.hours[format], format === 'reel' ? 0 : format === 'stories' ? 15 : 30, 0, 0);
  for (let i = 0; i < 60 && busy.has(d.toDateString()); i++) d.setDate(d.getDate() + 1);
  return d.toISOString();
}

/**
 * Guion de la biblioteca de la Fábrica (los mismos de los reels e historias): primero la carpeta del
 * cliente (por nombre o @), si no hay, los del tema de su rubro. Nunca repite uno ya usado por Motion.
 */
export function pickScriptForClient(library = null, client = {}, used = [], seed = 0, topics = []) {
  const lists = Array.isArray(library?.scripts?.customLists) ? library.scripts.customLists : [];
  if (!lists.length) return null;
  const names = [client.businessName, client.name, client.igHandle].map(norm).map(x => x.replace(/^@/, '').trim()).filter(x => x.length >= 3);
  const own = lists.filter(l => names.some(n => norm(`${l.label} ${l.id}`).includes(n)));
  const byTopic = lists.filter(l => topics.some(t => String(l.id).includes(t)) || (l.items || []).some(it => topics.includes(it.topicId)));
  const usedSet = new Set(used);
  for (const group of [own, byTopic]) {
    const items = group.flatMap(l => (l.items || []).filter(it => it?.hook && (it.problem || it.solution || it.development)))
      .filter(it => !usedSet.has(norm(it.hook).slice(0, 80)));
    if (items.length) return items[Math.abs(seed) % items.length];
  }
  return null;
}

const pickFresh = (pool, recent, seed) => {
  const fresh = pool.filter(x => !recent.slice(0, Math.max(1, Math.floor(pool.length / 2))).includes(x));
  const list = fresh.length ? fresh : pool;
  return list[Math.abs(seed) % list.length];
};

/** Plan del paquete: tema y estilo que no se repitan, sin escenas de cifras inventadas. */
export function planMotionPack(client = {}, { now = Date.now(), seed = null, library = null } = {}) {
  const MP = loadMotionPlanner();
  const mem = getMotionMemory(client), cfg = motionAutoConfig(client);
  const s = seed ?? ((mem.seed + 1) * 7919 + Math.floor(now / DAY));
  const topics = topicsForClient(client).filter(t => MP.topics.includes(t));
  const topicId = pickFresh(topics.length ? topics : ['marketing'], mem.topics, s);
  const brandId = pickFresh(SCENE_BRAND_IDS, mem.brands, s * 31 + 7);
  const script = pickScriptForClient(library, client, mem.scripts, s, topics);
  const plan = MP.plan({ topicId: (script && MP.topics.includes(script.topicId)) ? script.topicId : topicId, script, handle: client.igHandle ? `@${String(client.igHandle).replace(/^@/, '')}` : '', brandId, seed: s });
  // Las cifras del banco son de ejemplo: el automático no las publica
  plan.reel.scenes = plan.reel.scenes.filter(sc => sc.type !== 'counter');
  plan.reel.duration = plan.reel.scenes.reduce((a, sc) => a + sc.dur, 0);
  plan.stories.frames = plan.stories.frames.filter(f => f.kind !== 'stat');
  plan.carousel.slides = plan.carousel.slides.filter(sl => sl.kind !== 'stat');
  const subStyle = cfg.subStyle !== 'auto' ? cfg.subStyle : ['palabra-activa', 'caja-activa', 'de-a-dos'][Math.abs(s) % 3];
  return { plan, script, topicId, brandId, brand: SCENE_BRANDS[brandId], seed: s, look: cfg.look, subStyle };
}

/* Carrusel: láminas del plan → textos de plantilla (portada, lista, pasos, antes/después, cierre) */
export function carouselTextsFromPlan(plan = {}) {
  return (plan.carousel?.slides || []).map(sl => {
    switch (sl.kind) {
      case 'cover': return { headline: sl.title, highlightWord: String(sl.accent || '').split(/\s+/)[0], subtext: sl.sub, kicker: 'Deslizá' };
      case 'list': return { kicker: sl.title, headline: sl.note || sl.title, items: sl.items, role: 'lista' };
      case 'step': return { kicker: `Paso ${sl.n}`, headline: sl.title, subtext: sl.body, role: 'pasos' };
      case 'versus': return { kicker: 'Después de aplicarlo', headline: (sl.right?.items || []).join(' y ') || 'Después', highlightWord: String((sl.right?.items || [])[0] || '').split(/\s+/)[0], subtext: `Antes: ${(sl.left?.items || []).join(', ').toLowerCase()}.`, role: 'problema' };
      case 'cta': return { kicker: 'Te lo mando', headline: `Comentá ${sl.keyword}`, highlightWord: sl.keyword, subtext: sl.note, cta: 'Guardalo y compartilo', role: 'cierre' };
      default: return { headline: sl.title || '', subtext: sl.note || sl.body || '' };
    }
  });
}

/**
 * Genera lo que toca para un cliente. deps:
 *   renderReel(input) → { filePath }   (motor de escenas / HyperFrames)
 *   upload(buffer, filename, kind)     → url pública ('video' | 'image')
 * Devuelve { createdPosts, nextMemory, formats }.
 */
export async function generateMotionAutoForClient(client = {}, { renderReel, upload, now = Date.now(), formats = null, library = null, log = () => {} } = {}) {
  if (typeof renderReel !== 'function' || typeof upload !== 'function') throw new Error('Faltan renderReel/upload.');
  const cfg = motionAutoConfig(client);
  const want = [...new Set((formats && formats.length ? formats : dueMotionFormats(client, now)).filter(f => FORMATS.includes(f)))];
  const memory = getMotionMemory(client);
  if (!want.length) return { createdPosts: [], nextMemory: memory, formats: [] };
  const pack = planMotionPack(client, { now, library });
  const { plan, brandId, seed, look, subStyle } = pack;
  const status = cfg.autoApprove ? 'scheduled' : 'pending_approval';
  const handle = plan.handle || '';
  const tag = crypto.createHash('sha1').update(`${client.id}|${seed}|${now}`).digest('hex').slice(0, 6);
  const base = { status, autoPublish: status === 'scheduled', holdForReview: status !== 'scheduled', publishVia: 'meta_api', source: MOTION_AUTO_SOURCE, createdAt: new Date(now).toISOString() };
  const meta = f => ({ format: f, scriptId: pack.script?.id || '', fromScript: Boolean(pack.script), topicId: pack.topicId, brandId, look, subStyle, keyword: plan.keyword, seed });
  const createdPosts = [];
  const done = [];

  for (const f of want) {
    try {
      if (f === 'reel') {
        const out = await renderReel({ engine: 'scenes', scenes: plan.reel.scenes, brandId, handle, seed, look, subStyle, subtitles: true, quality: '1080x1920@30', filename: `motion-auto-${tag}` });
        const url = await upload(fs.readFileSync(out.filePath), `motion-auto-reel-${tag}.mp4`, 'video');
        if (!url) throw new Error('no se pudo subir el reel');
        createdPosts.push({ ...base, id: `post_ma_${tag}_r`, type: 'reel', format: 'reel', targetFormat: 'reel', title: plan.hook.slice(0, 80), caption: plan.caption, mediaUrl: url, mediaUrls: [url], scheduledAt: nextMotionSlot(client, 'reel', now), motionMeta: meta('reel') });
      } else if (f === 'stories') {
        const start = Date.parse(nextMotionSlot(client, 'stories', now));
        const storyPosts = [];
        let k = 0;
        for (const fr of plan.stories.frames) {
          if (!fr.scene) continue;
          const out = await renderReel({ engine: 'scenes', scenes: [fr.scene], brandId, handle, seed: seed + k, look, subStyle, subtitles: false, progressBar: false, quality: '1080x1920@30', filename: `motion-auto-historia-${tag}-${k + 1}` });
          const url = await upload(fs.readFileSync(out.filePath), `motion-auto-historia-${tag}-${k + 1}.mp4`, 'video');
          // La cadena va completa o no va: una historia faltante deja el paquete sin sentido
          if (!url) throw new Error(`no se pudo subir la historia ${k + 1}`);
          storyPosts.push({ ...base, id: `post_ma_${tag}_s${k + 1}`, type: 'story', format: 'story', targetFormat: 'story', title: String(fr.title || '').slice(0, 80), caption: '', storyText: String(fr.title || '').slice(0, 140), mediaUrl: url, mediaUrls: [url], scheduledAt: new Date(start + k * cfg.storyGapMinutes * 60_000).toISOString(), motionMeta: { ...meta('stories'), index: k + 1 } });
          k++;
        }
        if (!k) throw new Error('no salió ninguna historia');
        createdPosts.push(...storyPosts);
      } else if (f === 'carousel') {
        const texts = carouselTextsFromPlan(plan);
        const tpls = EditorPlantillas.planCarouselTemplates(texts, { seed, presetId: seed % 2 ? 'oscuro-dorado' : '' });
        const urls = [];
        for (let i = 0; i < texts.length; i++) {
          const r = await renderTemplateSlide({ ...texts[i], templateId: tpls[i].templateId, role: tpls[i].role, presetId: seed % 2 ? 'oscuro-dorado' : '', slideIndex: i + 1, totalSlides: texts.length, width: 1080, height: 1350 });
          const url = await upload(r.buffer, `motion-auto-carrusel-${tag}-${String(i + 1).padStart(2, '0')}.png`, 'image');
          if (!url) throw new Error(`no se pudo subir la lámina ${i + 1}`);
          urls.push(url);
        }
        createdPosts.push({ ...base, id: `post_ma_${tag}_c`, type: 'carousel', format: 'feed', targetFormat: 'feed', title: plan.hook.slice(0, 80), caption: plan.caption, mediaUrl: urls[0], mediaUrls: urls, scheduledAt: nextMotionSlot(client, 'carousel', now), motionMeta: { ...meta('carousel'), templateIds: tpls.map(t => t.templateId) } });
      }
      done.push(f);
    } catch (err) {
      log(`[Motion automático] ${client.businessName || client.id}: ${f} falló (${err.message})`);
    }
  }

  const iso = new Date(now).toISOString();
  const nextMemory = {
    ...memory,
    seed: memory.seed + 1,
    topics: [pack.topicId, ...memory.topics].slice(0, 20),
    scripts: pack.script && done.length ? [norm(pack.script.hook).slice(0, 80), ...memory.scripts].slice(0, 60) : memory.scripts,
    brands: [brandId, ...memory.brands].slice(0, 30),
    titles: [plan.hook, ...memory.titles].slice(0, 40),
    lastAt: { ...memory.lastAt, ...Object.fromEntries(done.map(f => [f, iso])) },
    lastTry: { ...memory.lastTry, ...Object.fromEntries(want.map(f => [f, iso])) },
    history: [{ at: iso, formats: done, topicId: pack.topicId, brandId, posts: createdPosts.length }, ...memory.history].slice(0, 30)
  };
  return { createdPosts, nextMemory, formats: done };
}
