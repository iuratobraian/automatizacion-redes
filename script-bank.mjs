/**
 * script-bank.mjs — Banco de guiones por cliente, escritos por ChatGPT de a tandas.
 * ─────────────────────────────────────────────────────────────
 * ChatGPT (bot de texto, chatgpt-text-bot.mjs) recibe UN pedido de 100 guiones (si corta la respuesta, en la misma
 * charla se le dice «seguí» hasta completar) = 100 por tanda y POR NICHO (trading, marketing, motivación…): las cuentas del mismo rubro comparten el banco y
 * cada guion se usa UNA sola vez (dos cuentas nunca publican lo mismo). Quedan en `db.scriptBank` (viaja con la
 * base y se une por id entre las dos PCs). La Fábrica toma uno cada vez que arma una pieza: primero el banco,
 * después la IA gratuita, nunca texto de relleno. Si al nicho le quedan menos de BANK_MIN, se pide otra tanda.
 *
 * Hoy: formato 'carousel' (feed). El mismo banco admite 'reel' y 'story' cuando se sumen sus prompts.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { readAgencyDB, updateAgencyDB } from './agency-manager.mjs';
import { fillerReason, repeatedCarouselTitle } from './content-filler-guard.mjs';
import { resolveReelTopic } from './reel-scripts.mjs';

export const BANK_MIN = 15;
export const BANK_BATCH = 100;     // guiones por pedido: se piden los 100 de una
export const BANK_MESSAGES = 1;    // un solo pedido; si ChatGPT corta la respuesta, se le dice «seguí» (BANK_FOLLOW_UPS)
export const BANK_FOLLOW_UPS = 8;
export const BANK_KEEP_USED_DAYS = 7;
export const BANK_REFILL_TIMEOUT_MS = 30 * 60_000;
const ARCHETYPES = ['editorial_magazine', 'contrast_80_20', 'high_trust_guide', 'pain_to_action'];
const ACCENTS = ['#D8C39E', '#C6E832', '#C96A4B', '#E4E4E7'];
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Nicho de una cuenta (mismo criterio que los reels: trading, marketing, motivacion, emprendimiento…). */
export const nicheKeyOf = (client = {}) => resolveReelTopic(client);

/** Guiones sin usar de un nicho y formato. */
export function bankAvailable(db = {}, niche, format = 'carousel') {
  return (Array.isArray(db.scriptBank) ? db.scriptBank : []).filter(x => x && x.niche === niche && x.format === format && !x.usedAt);
}

export function needsRefill(db = {}, niche, format = 'carousel', { min = BANK_MIN } = {}) {
  return bankAvailable(db, niche, format).length < min;
}

/** Cuentas activas de un nicho. */
export function clientsOfNiche(db = {}, niche) {
  return (db.clients || []).filter(c => c && !c.archived && !['inactive', 'cancelled', 'paused', 'archived'].includes(String(c.status || '').toLowerCase()) && nicheKeyOf(c) === niche);
}

/** Normaliza un guion de carrusel que escribió ChatGPT; null si está incompleto o tiene relleno. */
export function normalizeCarouselScript(raw = {}, { slides = 4 } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const list = Array.isArray(raw.slides) ? raw.slides : Array.isArray(raw.placas) ? raw.placas : [];
  if (list.length < slides) return null;
  const out = {
    format: 'carousel',
    title: clip(raw.title || raw.titulo, 80),
    archetype: ARCHETYPES.includes(raw.archetype) ? raw.archetype : ARCHETYPES[Math.floor(Math.random() * ARCHETYPES.length)],
    accentColor: ACCENTS.includes(String(raw.accentColor || '').toUpperCase()) ? String(raw.accentColor).toUpperCase() : '#D8C39E',
    slides: list.slice(0, slides).map((s, i) => ({
      index: i + 1,
      kicker: clip(s?.kicker, 26).toUpperCase(),
      headline: clip(s?.headline || s?.titular, 80),
      highlightWord: clip(s?.highlightWord, 28),
      subtext: clip(s?.subtext || s?.texto, 160),
      textPosition: ['bottom', 'center', 'top'].includes(s?.textPosition) ? s.textPosition : 'bottom'
    })),
    caption: clip(raw.caption || raw.texto, 1800),
    cta: clip(raw.cta, 140),
    hashtags: (Array.isArray(raw.hashtags) ? raw.hashtags : String(raw.hashtags || '').split(/\s+/))
      .map(h => clip(h, 40)).filter(h => /^#[\p{L}\d_]+$/u.test(h)).slice(0, 6)
  };
  if (!out.title || out.caption.length < 40 || out.slides.some(s => !s.headline)) return null;
  if (fillerReason({ type: 'carousel', ...out, carouselSlides: out.slides, aiEngine: 'chatgpt' })) return null;
  return out;
}

/**
 * Saca el arreglo JSON de la respuesta de ChatGPT (con o sin ```json). Si la respuesta vino cortada, rescata los
 * objetos completos que alcanzaron a salir.
 */
export function parseBankAnswer(text = '') {
  const raw = String(text || '');
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)(?:```|$)/i);
  const body = fenced ? fenced[1] : raw;
  const start = body.indexOf('[');
  if (start < 0) return [];
  const tryParse = (str) => { try { const a = JSON.parse(str); return Array.isArray(a) ? a : null; } catch { return null; } };
  const end = body.lastIndexOf(']');
  const whole = end > start ? tryParse(body.slice(start, end + 1)) : null;
  if (whole) return whole;
  // Cortada: probar cerrando el arreglo después de cada «}» desde el final (máx. 60 intentos)
  let pos = body.length;
  for (let n = 0; n < 60; n++) {
    pos = body.lastIndexOf('}', pos - 1);
    if (pos <= start) break;
    const arr = tryParse(`${body.slice(start, pos + 1)}]`);
    if (arr) return arr;
  }
  return [];
}

/** Títulos del nicho ya usados o en el banco (para no repetir temas entre tandas ni entre cuentas). */
export function knownTitles(db = {}, niche, limit = 120) {
  const fromBank = (db.scriptBank || []).filter(x => x?.niche === niche).map(x => x.title);
  const fromPosts = clientsOfNiche(db, niche).flatMap(c => (c.posts || []).filter(p => p?.type === 'carousel').map(p => p.title));
  return [...new Set([...fromBank, ...fromPosts].filter(Boolean).map(t => clip(t, 70)))].slice(-limit);
}

/** Prompt para ChatGPT: `count` guiones de carrusel del NICHO en JSON, sin nombres de marca, sin repetir lo conocido. */
export function buildCarouselBankPrompt(db = {}, niche, { count = BANK_BATCH, part = 1, parts = BANK_MESSAGES, avoid = [] } = {}) {
  const cs = clientsOfNiche(db, niche);
  const rubro = [...new Set(cs.map(c => clip(c.niche, 140)).filter(Boolean))].join(' / ') || niche;
  const audience = [...new Set(cs.map(c => clip(c.targetAudience, 140)).filter(Boolean))].join(' / ');
  const head = part === 1 ? [
    `Sos redactor senior de contenido para Instagram del rubro: ${rubro}.`,
    audience ? `Público: ${audience}.` : '',
    `Los vamos a usar varias cuentas del mismo rubro: NO nombres marcas, personas ni cuentas; hablale al público de vos a vos.`,
    `Escribí en español rioplatense natural (vos, tenés, sabés), sin errores de ortografía ni frases traducidas del inglés.`,
    parts > 1
      ? `Vamos a armar ${count * parts} guiones de CARRUSEL en ${parts} mensajes de ${count}. Cada carrusel tiene 4 placas:`
      : `Escribí ${count} guiones de CARRUSEL distintos, todos en esta respuesta. Si se corta, cuando te diga «seguí» continuás desde el siguiente sin repetir. Cada carrusel tiene 4 placas:`,
    `placa 1 = portada gancho (dolor o promesa concreta), placas 2 y 3 = desarrollo con datos o pasos concretos del rubro, placa 4 = cierre con pregunta real.`,
    `Prohibido: títulos genéricos ("Claves de…", "Punto 1", "Tips"), promesas de ganancias garantizadas, cifras inventadas.`,
    `Variá los temas: errores comunes, mitos, paso a paso, comparaciones, historias, preguntas frecuentes, objeciones.`
  ] : [`Seguí con los próximos ${count} (parte ${part} de ${parts}), con temas distintos a los anteriores.`];
  return [
    ...head,
    avoid.length ? `No repitas estos temas: ${avoid.slice(-60).join(' | ')}` : '',
    `Respondé SOLO con un arreglo JSON de ${count} objetos, sin texto antes ni después, con esta forma exacta:`,
    `[{"title":"título corto","archetype":"editorial_magazine|contrast_80_20|high_trust_guide|pain_to_action","accentColor":"#D8C39E|#C6E832|#C96A4B|#E4E4E7","slides":[{"kicker":"1-2 palabras","headline":"máx 7 palabras","highlightWord":"una palabra del titular","subtext":"máx 15 palabras","textPosition":"bottom|center|top"}],"caption":"3 a 5 líneas + pregunta para comentarios","cta":"frase corta","hashtags":["#tag1","#tag2","#tag3","#tag4"]}]`
  ].filter(Boolean).join('\n');
}

/** Mensaje para que ChatGPT siga cuando cortó la respuesta antes de completar la tanda. */
export function buildBankFollowUp() {
  return 'Seguí desde el siguiente guion, sin repetir ninguno de los anteriores, hasta completar los pedidos. Respondé SOLO con el arreglo JSON de los que faltan, con la misma forma exacta.';
}

/** Agrega guiones al banco del nicho (sin repetir títulos). Devuelve cuántos entraron. */
export function addToBank(niche, items = [], { now = new Date().toISOString(), engine = 'chatgpt', update = updateAgencyDB } = {}) {
  let added = 0;
  update((db) => {
    const bank = Array.isArray(db.scriptBank) ? db.scriptBank : [];
    const seen = new Set(knownTitles(db, niche, 1000).map(norm));
    for (const it of items) {
      const key = norm(it?.title);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      bank.push({ ...it, niche, id: `scr_${crypto.randomBytes(5).toString('hex')}`, engine, createdAt: now, updatedAt: now });
      added++;
    }
    // Lo usado hace más de una semana se borra (el carrusel ya quedó en las publicaciones de la cuenta)
    const cutoff = Date.parse(now) - BANK_KEEP_USED_DAYS * 86400_000;
    db.scriptBank = bank.filter(x => !x.usedAt || Date.parse(x.usedAt) > cutoff);
  });
  return added;
}

/** Deja el guion en `n` placas: si sobran, se sacan del medio (la portada y el cierre quedan siempre). */
export function fitSlides(slides = [], n = 4) {
  if (slides.length <= n) return slides;
  const kept = [...slides.slice(0, n - 1), slides[slides.length - 1]];
  return kept.map((s, i) => ({ ...s, index: i + 1 }));
}

/**
 * Toma (y marca usado por esta cuenta) un guion de carrusel del nicho con al menos `slides` placas. Devuelve el plan
 * con la misma forma que buildCarouselPlanWithAI, o null si no hay. `pick:'last'` lo usa la segunda PC: así las dos
 * no toman el mismo guion entre una sincronización y la otra. Si al nicho le quedan pocos, pide otra tanda.
 */
export function takeCarouselPlan(client = {}, { slides = 4, pick = 'first', now = new Date().toISOString(), update = updateAgencyDB } = {}) {
  let plan = null;
  let left = 0;
  const niche = nicheKeyOf(client);
  update((db) => {
    // Sin temas que la cuenta ya tiene en cola o publicó (no se gasta un guion que después se descartaría)
    const fit = bankAvailable(db, niche, 'carousel').filter(x => Array.isArray(x.slides) && x.slides.length >= slides
      && !repeatedCarouselTitle(client, x.title));
    const item = pick === 'last' ? fit[fit.length - 1] : fit[0];
    left = Math.max(0, bankAvailable(db, niche, 'carousel').length - (item ? 1 : 0));
    if (!item) return;
    Object.assign(item, { usedAt: now, usedBy: client.id, updatedAt: now });
    plan = {
      title: item.title, archetype: item.archetype, accentColor: item.accentColor, slides: fitSlides(item.slides, slides),
      caption: item.caption, cta: item.cta, hashtags: item.hashtags, engine: `banco/${item.engine || 'chatgpt'}`, bankId: item.id
    };
  });
  if (left < BANK_MIN && typeof refillTrigger === 'function') {
    try { refillTrigger(niche); } catch {}
  }
  return plan;
}

/** Devuelve al banco un guion tomado que al final no se usó (el carrusel no se armó o no entró a la cola). */
export function releaseBankItem(bankId, { now = new Date().toISOString(), update = updateAgencyDB } = {}) {
  if (!bankId) return false;
  let ok = false;
  update((db) => {
    const item = (db.scriptBank || []).find(x => x?.id === bankId);
    if (!item || !item.usedAt) return;
    delete item.usedAt;
    delete item.usedBy;
    item.updatedAt = now;
    ok = true;
  });
  return ok;
}

// El puente registra acá cómo pedir otra tanda (routes/automation-schedulers.mjs): así, cada vez que se crea una pieza
// de un nicho y el banco quedó bajo, ChatGPT lo recarga sin esperar la vuelta programada.
let refillTrigger = null;
export function setRefillTrigger(fn) { refillTrigger = typeof fn === 'function' ? fn : null; }

/**
 * Pide una tanda a ChatGPT (chatgpt-text-bot.mjs, perfil de Chrome de `account`) y la guarda en el banco del nicho.
 * Devuelve { added, answers, code, limit }.
 */
export async function refillNicheBank({ niche, account, db = readAgencyDB(), messages = BANK_MESSAGES, count = BANK_BATCH, spawnImpl, log = console.log, timeoutMs = BANK_REFILL_TIMEOUT_MS } = {}) {
  const avoid = knownTitles(db, niche);
  const prompts = Array.from({ length: messages }, (_, i) => buildCarouselBankPrompt(db, niche, { count, part: i + 1, parts: messages, avoid }));
  const target = count * messages;
  const dir = path.join(os.tmpdir(), 'ks-script-bank');
  fs.mkdirSync(dir, { recursive: true });
  const jobFile = path.join(dir, `job-${niche}-${Date.now()}.json`);
  // target: el bot cuenta los guiones que van llegando y, si ChatGPT cortó antes, le dice «seguí» (máx. BANK_FOLLOW_UPS)
  fs.writeFileSync(jobFile, JSON.stringify({ prompts, target, followUp: buildBankFollowUp(), maxFollowUps: BANK_FOLLOW_UPS }));
  const spawnFn = spawnImpl || (await import('child_process')).spawn;
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'chatgpt-text-bot.mjs');
  let added = 0;
  let answers = 0;
  let limit = null;
  const code = await new Promise((resolve) => {
    const child = spawnFn(process.execPath, [script, `--job=${jobFile}`, `--account=${account}`], { cwd: path.dirname(script), env: process.env });
    let buf = '';
    let done = false;
    const finish = (c) => { if (done) return; done = true; clearTimeout(timer); resolve(c); };
    // Si el bot se cuelga, se corta: así la cuenta y el navegador no quedan tomados hasta reiniciar el puente
    const timer = setTimeout(() => { log(`⏱️ [BANCO] ${niche}: ChatGPT tardó más de ${Math.round(timeoutMs / 60_000)} min, se corta.`); try { child.kill('SIGTERM'); } catch {} finish(1); }, timeoutMs);
    timer.unref?.();
    child.stdout?.setEncoding?.('utf8');
    const onLine = (line) => {
      if (line.startsWith('ANSWER:')) {
        try {
          const { text } = JSON.parse(line.slice(7));
          answers++;
          var items = parseBankAnswer(text).map(r => normalizeCarouselScript(r)).filter(Boolean);
        } catch (e) { log(`⚠️ [BANCO] respuesta ilegible: ${e.message}`); return; }
        // Guardar aparte del parseo: si la base está ocupada un momento, se reintenta (no se pierden los guiones)
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const n = addToBank(niche, items);
            added += n;
            log(`📚 [BANCO] ${niche}: ChatGPT mandó ${items.length} guiones válidos, ${n} nuevos al banco.`);
            break;
          } catch (e) { log(`⚠️ [BANCO] no se pudo guardar (intento ${attempt + 1}): ${e.message}`); }
        }
      } else if (line.startsWith('LIMIT:')) {
        try { limit = JSON.parse(line.slice(6)); } catch { limit = { message: 'límite' }; }
      }
      else if (line) log(`[BANCO/ChatGPT] ${line.slice(0, 300)}`);
    };
    child.stdout?.on('data', (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i).trim()); buf = buf.slice(i + 1); }
    });
    child.stderr?.on('data', (d) => log(`[BANCO] ${String(d).trim().slice(0, 300)}`));
    child.on('error', () => finish(1));
    child.on('close', (c) => { if (buf.trim()) onLine(buf.trim()); finish(c ?? 1); });
  });
  try { fs.unlinkSync(jobFile); } catch {}
  return { added, answers, code, limit };
}

/** Nichos con cuentas activas, del que menos guiones tiene al que más. */
export function nichesByNeed(db = {}, format = 'carousel') {
  const niches = [...new Set((db.clients || []).filter(c => clientsOfNiche(db, nicheKeyOf(c)).includes(c)).map(nicheKeyOf))];
  return niches.map(niche => ({ niche, available: bankAvailable(db, niche, format).length, clients: clientsOfNiche(db, niche) }))
    .sort((a, b) => a.available - b.available);
}

export function bankSummary(db = readAgencyDB()) {
  return nichesByNeed(db).map(n => ({ nicho: n.niche, carruseles: n.available, cuentas: n.clients.map(c => c.businessName || c.igHandle) }));
}
