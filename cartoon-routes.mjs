/**
 * Sector "Dibujos animados" del panel: historias cortas (2-3 clips de ~10 s) que genera Google Flow con la
 * cuenta premium de la agencia y se unen solas en un reel.
 *
 * - Cada cliente arranca DESHABILITADO; el admin lo habilita a mano desde su ficha.
 * - Un solo trabajo de Flow a la vez (es una sola cuenta premium).
 * - Se lleva el consumo de puntos (lo que Flow cobra por clip) y el saldo real que muestra Flow.
 * Datos en .agent/cartoon.json; videos en media/historias-animadas/<cliente>/<historia>/ (los sirve /media).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeStory, normalizeStory, scenePrompt, loadGeminiKey } from './cartoon-story-bot.mjs';
import { mountCartoonStudio, studioDefaults, withPublication, characterJob } from './cartoon-studio.mjs';
import { buildFeedFrames } from './cartoon-publish.mjs';
import { resolvePresetList, recommendPresetForClient, CARTOON_PRESET_CHARACTERS } from './cartoon-presets.mjs';
import { createFlowAccountsStore, pickNextFlowAccount, applyFlowBalance, totalFlowPoints, ensureFlowChromeProfiles } from './flow-profiles.mjs';
import { pcAllows } from './pc-roles.mjs';
import { markBusy, clearBusy } from './bridge-busy.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
export const CARTOON_MEDIA_DIR = path.join(DIR, 'media', 'historias-animadas');

/** Archivo local de la imagen de un personaje prediseñado (/media/historias-animadas/... o preset por id/filename), sin salir de esa carpeta. */
export function presetImageFile(url, elegido = null) {
  const clean = String(url || '').split('?')[0];
  if (clean.startsWith('/media/historias-animadas/')) {
    const rel = clean.slice('/media/historias-animadas/'.length);
    const file = path.resolve(CARTOON_MEDIA_DIR, rel);
    if (file.startsWith(CARTOON_MEDIA_DIR + path.sep) && fs.existsSync(file)) return file;
  }
  const fname = elegido?.filename ? path.basename(String(elegido.filename)) : '';
  if (fname) {
    const file = path.resolve(CARTOON_MEDIA_DIR, 'preset-characters', fname);
    if (file.startsWith(CARTOON_MEDIA_DIR + path.sep) && fs.existsSync(file)) return file;
  }
  const id = String(elegido?.id || '').trim();
  if (id.startsWith('preset-')) {
    const slug = id.slice('preset-'.length).replace(/[^a-z0-9_-]/gi, '');
    const file = path.resolve(CARTOON_MEDIA_DIR, 'preset-characters', `${slug}.jpg`);
    if (file.startsWith(CARTOON_MEDIA_DIR + path.sep) && fs.existsSync(file)) return file;
  }
  return '';
}
const BOT = path.join(DIR, 'flow-video-bot.mjs');
const CHAR_BOT = path.join(DIR, 'flow-character-bot.mjs');
const MAX_HISTORIAS = 60;
const MAX_CONSUMO = 1000;
const ESTADOS_ACTIVOS = new Set(['en-cola', 'generando']);
// Errores de Chrome que no son culpa de la historia (otro bot cerró la ventana o Chrome estuvo lleno).
const CHROME_TRANSITORIO = /has been closed|Chrome estuvo ocupado|Target closed|browser has disconnected/i;
const MAX_REINTENTOS = 3;
const REINTENTO_MS = 10 * 60_000;

const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const later = (fn, ms) => setTimeout(fn, ms).unref?.();
const safeId = v => (/^[\w-]{1,80}$/.test(String(v || '')) ? String(v) : '');

export function defaultData() {
  return { config: { cuenta: '', limiteMensual: 1000, maxPuntosClip: 40 }, saldo: null, consumo: [], clients: {} };
}

export function createCartoonStore(file) {
  const read = () => {
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      const base = defaultData();
      return { ...base, ...d, config: { ...base.config, ...(d.config || {}) }, consumo: Array.isArray(d.consumo) ? d.consumo : [], clients: d.clients || {} };
    } catch { return defaultData(); }
  };
  const write = data => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  };
  /** Lee, cambia y guarda en un solo paso (todo es sincrónico: no se pisan cambios). */
  const update = fn => { const d = read(); const out = fn(d); write(d); return out; };
  return { read, write, update };
}

export function clientEntry(data, clientId) {
  if (!data.clients[clientId]) data.clients[clientId] = { enabled: false, historias: [] };
  const c = data.clients[clientId];
  c.enabled = c.enabled === true;
  if (!Array.isArray(c.historias)) c.historias = [];
  return c;
}

/** Inicio del ciclo actual: el mes calendario (Flow renueva una vez por mes). */
function cycleStart(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
}

/** Resumen para la barra: lo que gastó el sistema este mes y el saldo real que mostró Flow. */
export function creditSummary(data, now = new Date()) {
  const desde = cycleStart(now);
  const usadoSistema = data.consumo.filter(c => c.at >= desde).reduce((a, c) => a + (Number(c.puntos) || 0), 0);
  const limite = Math.max(1, Number(data.config.limiteMensual) || 1000);
  const restante = data.saldo?.puntos ?? null;
  const usado = restante != null ? Math.max(0, limite - restante) : usadoSistema;
  const porCliente = {};
  for (const c of data.consumo) if (c.at >= desde) porCliente[c.clientId] = (porCliente[c.clientId] || 0) + (Number(c.puntos) || 0);
  return {
    limite, usado, usadoSistema, restante, porCliente,
    pct: Math.min(100, Math.round((usado / limite) * 100)),
    reset: data.saldo?.reset || '', plan: data.saldo?.plan || '', leidoEn: data.saldo?.leidoEn || null,
    clipsRestantes: restante != null ? Math.floor(restante / 30) : null
  };
}

/** Resuelve las fotos locales de TODO el reparto del capítulo (protagonista + secundarios del elenco compartido). */
export function resolveCastImages(story, elegido = null) {
  const refNames = [];
  const personajeImgs = [];
  const seenFiles = new Set();
  const add = (nombre, file) => {
    if (!file || seenFiles.has(file) || personajeImgs.length >= 3) return;
    seenFiles.add(file);
    personajeImgs.push(file);
    if (nombre) refNames.push(String(nombre).trim());
  };
  if (elegido?.preset) {
    add(elegido.nombre, presetImageFile(elegido.img, elegido));
  }
  const cast = Array.isArray(story?.personajes) ? story.personajes : [];
  for (const p of cast) {
    const pid = String(p?.id || '').trim().toLowerCase();
    const pfile = String(p?.filename || '').trim().toLowerCase();
    const pname = String(p?.nombre || '').trim().toLowerCase();
    const preset = CARTOON_PRESET_CHARACTERS.find(c =>
      (pid && c.id.toLowerCase() === pid) ||
      (pfile && c.filename.toLowerCase() === pfile) ||
      (pname && c.nombre.toLowerCase() === pname)
    );
    if (preset) add(preset.nombre, presetImageFile('', preset));
  }
  return { refNames, personajeImgs };
}

/** Lo que el bot de Flow recibe: un prompt completo por clip (estilo + personajes + escena).
 *  Con continuidad, las fotos del elenco van solo en el clip 1 (los demás parten del último cuadro), así que solo ahí se nombran. */
export function planFromStory(story, { maxPuntosClip = 40, proyecto = '', personaje = '', personajeImg = '', personajeImgs = [], refNames = [], continuidad = false } = {}) {
  const imgs = [...new Set([personajeImg, ...(Array.isArray(personajeImgs) ? personajeImgs : [])].filter(Boolean))].slice(0, 3);
  const names = Array.isArray(refNames) && refNames.length ? refNames : (personaje ? [personaje] : []);
  return {
    titulo: story.titulo, formato: story.formato, resolucion: story.resolucion === '360p' ? '360p' : '720p',
    clips: story.escenas.map((e, k) => ({ prompt: scenePrompt(story, k, { hasPrevFrame: continuidad && k > 0, refNames: continuidad && k > 0 ? [] : names }), duracion: e.duracion })),
    unir: true, maxPuntosClip, proyecto, personaje, personajeImg: imgs[0] || '', personajeImgs: imgs, continuidad
  };
}

export function maskEmail(email) {
  const [u, d] = String(email || '').split('@');
  return d ? `${u.slice(0, 3)}…@${d}` : '';
}

export function mountCartoonRoutes(app, deps) {
  const { readAgencyDB, DATA_DIR, nicheOf = () => '', log = m => console.log(m), spawnImpl = spawn, geminiKey = () => loadGeminiKey(),
    addClientPost = () => { throw new Error('Publicar no está conectado.'); }, removeClientPost = () => false } = deps;
  const store = createCartoonStore(path.join(DATA_DIR, 'cartoon.json'));
  const flowAccounts = createFlowAccountsStore(path.join(DATA_DIR, 'flow-accounts.json'));
  try { ensureFlowChromeProfiles(); } catch {}
  const findClient = id => (readAgencyDB().clients || []).find(c => c.id === id) || null;
  let running = null; // { clientId, historiaId, child } | { saldo: true, child }

  // Si el puente se cortó con un trabajo a medias, vuelve a la cola (los clips ya bajados no se rehacen).
  store.update(d => {
    if (d.botPid) { try { process.kill(d.botPid, 'SIGTERM'); log(`🎨 Corté un bot de Flow que quedó suelto (pid ${d.botPid}).`); } catch {} d.botPid = null; }
    for (const c of Object.values(d.clients)) {
      for (const h of c.historias || []) if (h.estado === 'generando') h.estado = 'en-cola';
      if (c.personaje?.estado === 'creando') c.personaje.estado = 'en-cola';
    }
  });

  const publicHistoria = (clientId, h) => {
    const base = `/media/historias-animadas/${clientId}/${h.id}`;
    const urls = {
      clips: (h.archivos?.clips || []).map(f => `${base}/${path.basename(f)}`),
      reel: h.archivos?.reel ? `${base}/reel.mp4` : '',
      feed: (h.archivos?.feed || []).map(f => `${base}/${path.basename(f)}`)
    };
    return { ...withPublication(findClient(clientId), h), urls };
  };

  function runBot(args, onEvent, { timeoutMs = 45 * 60_000, script = BOT } = {}) {
    return new Promise(resolve => {
      const child = spawnImpl('node', [script, ...args], { cwd: DIR, env: process.env });
      let buf = '';
      const onData = chunk => {
        buf += chunk.toString();
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (line.startsWith('FLOW:')) { try { onEvent(JSON.parse(line.slice(5))); } catch {} }
          else if (line) log(`🎨 Flow: ${line.slice(0, 300)}`);
        }
      };
      child.stdout?.on('data', onData);
      child.stderr?.on('data', onData);
      child.on('error', err => { log(`🎨 Flow no arrancó: ${err.message}`); resolve(1); });
      const timer = setTimeout(() => { log('🎨 Flow tardó demasiado: corto el bot.'); child.kill?.('SIGTERM'); }, timeoutMs);
      timer.unref?.();
      child.on('close', code => { clearTimeout(timer); store.update(d => { d.botPid = null; }); resolve(code ?? 1); });
      if (child.pid) store.update(d => { d.botPid = child.pid; });
      if (running) running.child = child;
    });
  }

  const setSaldo = (d, ev) => { if (ev.puntos != null) d.saldo = { puntos: ev.puntos, reset: str(ev.reset, 40), plan: str(ev.plan, 10), leidoEn: new Date().toISOString() }; };

  async function generate(clientId, historiaId) {
    const d0 = store.read();
    const c0 = clientEntry(d0, clientId);
    const h0 = c0.historias.find(h => h.id === historiaId);
    if (!h0 || c0.enabled !== true) return;
    const outDir = path.join(CARTOON_MEDIA_DIR, clientId, historiaId);
    fs.mkdirSync(outDir, { recursive: true });
    const planFile = path.join(outDir, 'plan.json');
    // Con personaje elegido: se usa el proyecto de Flow del cliente (donde vive el personaje) y cada clip sigue al anterior.
    const personaje = c0.personaje?.elegido?.nombre || '';
    const proyecto = h0.proyecto || (personaje ? c0.proyecto || '' : '');
    const { refNames, personajeImgs } = resolveCastImages(h0.story, c0.personaje?.elegido);
    const personajeImg = personajeImgs[0] || (c0.personaje?.elegido?.preset ? presetImageFile(c0.personaje.elegido.img, c0.personaje.elegido) : '');
    fs.writeFileSync(planFile, JSON.stringify(planFromStory(h0.story, { maxPuntosClip: d0.config.maxPuntosClip, proyecto, personaje, personajeImg, personajeImgs, refNames, continuidad: true }), null, 2));
    const patch = fn => store.update(d => { const h = clientEntry(d, clientId).historias.find(x => x.id === historiaId); if (h) fn(h, d); });
    patch(h => { h.estado = 'generando'; h.error = ''; h.inicio = new Date().toISOString(); });
    const chosenFlow = pickNextFlowAccount(flowAccounts.read(), h0.story?.escenas?.length * 30 || 30);
    const args = [`--plan=${planFile}`, `--salida=${outDir}`];
    if (chosenFlow?.email) args.push(`--cuenta=${chosenFlow.email}`);
    else if (d0.config.cuenta) args.push(`--cuenta=${d0.config.cuenta}`);
    let lastError = '';
    const code = await runBot(args, ev => {
      if (ev.type === 'saldo') {
        store.update(d => setSaldo(d, ev));
        if (chosenFlow) flowAccounts.write(applyFlowBalance(flowAccounts.read(), chosenFlow.id, ev));
      }
      else if (ev.type === 'proyecto') patch((h, d) => { h.proyecto = str(ev.url, 200); const c = clientEntry(d, clientId); if (!c.proyecto && personaje) c.proyecto = h.proyecto; });
      else if (ev.type === 'aviso') patch(h => { h.avisos = [...(h.avisos || []), str(ev.message, 200)].slice(-6); });
      else if (ev.type === 'clip' && Number(ev.puntos) > 0) patch((h, d) => {
        const puntos = Number(ev.puntos) || 0;
        h.puntos = (h.puntos || 0) + puntos;
        d.consumo.push({ at: new Date().toISOString(), clientId, historiaId, clip: ev.clip, puntos });
        if (d.consumo.length > MAX_CONSUMO) d.consumo = d.consumo.slice(-MAX_CONSUMO);
        if (d.saldo?.puntos != null) d.saldo.puntos = Math.max(0, d.saldo.puntos - puntos);
      });
      if (ev.type === 'clip') patch(h => { h.archivos = h.archivos || { clips: [] }; h.archivos.clips = [...new Set([...(h.archivos.clips || []), path.basename(ev.file)])].sort(); });
      else if (ev.type === 'reel') patch(h => { h.archivos = h.archivos || { clips: [] }; h.archivos.reel = 'reel.mp4'; });
      else if (ev.type === 'error') lastError = str(ev.message, 300);
    });
    if (code === 0) {
      // Cuadros para el carrusel del feed (uno por escena; el último lleva el cartel hacia Reels).
      const clips = (store.read().clients[clientId]?.historias?.find(x => x.id === historiaId)?.archivos?.clips || []).map(f => path.join(outDir, f));
      const feed = await buildFeedFrames(outDir, clips, { titulo: h0.story.titulo }).catch(() => []);
      patch(h => { h.archivos.feed = feed.map(f => path.basename(f)); });
    }
    // Chrome compartido con otros bots: si otro lo cerró o estaba ocupado, se reintenta más tarde (los clips bajados se conservan).
    let reintento = false;
    patch(h => {
      h.fin = new Date().toISOString();
      if (code !== 0 && CHROME_TRANSITORIO.test(lastError) && (h.reintentos || 0) < MAX_REINTENTOS) {
        reintento = true;
        h.reintentos = (h.reintentos || 0) + 1;
        h.estado = 'en-cola';
        h.reintentarDesde = new Date(Date.now() + REINTENTO_MS).toISOString();
        h.error = '';
        h.avisos = [...(h.avisos || []), `Chrome ocupado o cerrado por otro bot: reintento ${h.reintentos}/${MAX_REINTENTOS} en 10 min.`].slice(-6);
        return;
      }
      h.estado = code === 0 ? 'listo' : 'error';
      h.error = code === 0 ? '' : (lastError || `El bot de Flow terminó con código ${code}.`);
      if (code === 0) { delete h.reintentos; delete h.reintentarDesde; }
    });
    if (reintento) { later(pump, REINTENTO_MS + 1000); log(`🎨 Dibujos ${clientId}/${historiaId}: Chrome ocupado (${lastError}); reintento en 10 min.`); return; }
    log(`🎨 Dibujos ${clientId}/${historiaId}: ${code === 0 ? 'listo' : `error (${lastError})`}`);
    if (code === 0 && studioDefaults({ ...store.read().clients[clientId] }).modo === 'auto') {
      await studio.schedule(clientId, historiaId).catch(err => log(`🎨 Auto ${clientId}: ${err.message}`));
    }
  }

  /** Flow dibuja las opciones de personaje del cliente (no son videos: casi no gastan puntos). */
  async function createCharacters(clientId) {
    const d0 = store.read();
    const c0 = studioDefaults(clientEntry(d0, clientId));
    const outDir = path.join(CARTOON_MEDIA_DIR, clientId, 'personaje');
    fs.mkdirSync(outDir, { recursive: true });
    const jobFile = path.join(outDir, 'pedido.json');
    fs.writeFileSync(jobFile, JSON.stringify(characterJob(c0), null, 2));
    const patchP = fn => store.update(d => { const c = clientEntry(d, clientId); if (c.personaje && !c.personaje.elegido) fn(c.personaje, c, d); });
    patchP(p => { p.estado = 'creando'; p.error = ''; });
    const args = [`--personajes=${jobFile}`, `--salida=${outDir}`];
    if (d0.config.cuenta) args.push(`--cuenta=${d0.config.cuenta}`);
    let lastError = '';
    const stamp = Date.now().toString(36);
    const code = await runBot(args, ev => {
      if (ev.type === 'saldo') store.update(d => setSaldo(d, ev));
      else if (ev.type === 'proyecto') patchP((p, c) => { c.proyecto = str(ev.url, 200); });
      else if (ev.type === 'personaje') patchP(p => { const o = p.opciones?.[ev.i]; if (o) o.img = `/media/historias-animadas/${clientId}/personaje/${path.basename(ev.file)}?v=${stamp}`; });
      else if (ev.type === 'aviso' || ev.type === 'error') lastError = str(ev.message, 300);
    }, { script: CHAR_BOT, timeoutMs: 20 * 60_000 });
    patchP(p => {
      const hechas = (p.opciones || []).filter(o => o.img).length;
      p.estado = hechas ? 'eligiendo' : 'error';
      p.error = hechas ? (lastError && hechas < p.opciones.length ? `Algunas opciones fallaron: ${lastError}` : '') : (lastError || `Flow terminó con código ${code}.`);
    });
  }

  /** Toma el próximo de la cola (uno por vez para toda la agencia). */
  async function pump() {
    if (!pcAllows('cartoons')) return; // panel → PCs: ¿qué PC hace los dibujos?
    if (running) return;
    const d = store.read();
    // Primero los personajes pedidos (son rápidos y destraban los videos).
    const pj = Object.entries(d.clients).find(([, c]) => c.enabled === true && c.personaje?.estado === 'en-cola');
    if (pj) {
      running = { clientId: pj[0], personaje: true };
      markBusy('dibujos', { tipo: 'dibujos', detalle: `${pj[0]} · personajes` });
      try { await createCharacters(pj[0]); }
      catch (err) { log(`🎨 Personajes: ${err.message}`); store.update(x => { const p = x.clients[pj[0]]?.personaje; if (p && !p.elegido) { p.estado = 'error'; p.error = str(err.message, 300); } }); }
      finally { running = null; clearBusy('dibujos'); later(pump, 1000); }
      return;
    }
    let next = null;
    for (const [clientId, c] of Object.entries(d.clients)) {
      if (c.enabled !== true) continue;
      for (const h of c.historias || []) {
        if (h.estado !== 'en-cola' || (h.reintentarDesde && Date.parse(h.reintentarDesde) > Date.now())) continue;
        if (!next || h.encolada < next.h.encolada) next = { clientId, h };
      }
    }
    if (!next) return;
    running = { clientId: next.clientId, historiaId: next.h.id };
    markBusy('dibujos', { tipo: 'dibujos', detalle: `${next.clientId} · capítulo ${next.h.id}` });
    try { await generate(next.clientId, next.h.id); }
    catch (err) {
      log(`🎨 Dibujos: ${err.message}`);
      store.update(d => {
        const h = clientEntry(d, next.clientId).historias.find(x => x.id === next.h.id);
        if (h && ESTADOS_ACTIVOS.has(h.estado)) { h.estado = 'error'; h.error = str(err.message, 300); }
      });
    }
    finally { running = null; clearBusy('dibujos'); later(pump, 1000); }
  }
  later(pump, 5000);
  // Revisa la cola cada 5 min: retoma reintentos pendientes aunque el puente se haya reiniciado.
  setInterval(() => pump().catch?.(() => {}), 5 * 60_000).unref?.();

  const requireClient = (req, res) => {
    const id = safeId(req.params.id);
    const client = id && findClient(id);
    if (!client) { res.status(404).json({ success: false, error: 'Cliente no encontrado.' }); return null; }
    return client;
  };

  // ── Cuenta premium y barra de puntos ─────────────────────
  app.get('/api/agency/admin/dibujos/estado', (req, res) => {
    const d = store.read();
    const cola = [];
    for (const [clientId, c] of Object.entries(d.clients)) for (const h of c.historias || []) if (ESTADOS_ACTIVOS.has(h.estado)) cola.push({ clientId, id: h.id, titulo: h.story?.titulo, estado: h.estado });
    res.json({
      success: true,
      cuenta: maskEmail(d.config.cuenta), limiteMensual: d.config.limiteMensual, maxPuntosClip: d.config.maxPuntosClip,
      creditos: creditSummary(d), cola, leyendoSaldo: Boolean(running?.saldo),
      cuentasFlow: flowAccounts.read(),
      puntosTotalesFlow: totalFlowPoints(flowAccounts.read()),
      habilitados: Object.entries(d.clients).filter(([, c]) => c.enabled === true).map(([id]) => id)
    });
  });

  app.put('/api/agency/admin/dibujos/config', (req, res) => {
    const b = req.body || {};
    const cfg = store.update(d => {
      if (b.cuenta !== undefined) {
        const email = str(b.cuenta, 120).toLowerCase();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
        d.config.cuenta = email;
      }
      if (b.limiteMensual !== undefined) d.config.limiteMensual = Math.max(10, Math.min(100000, Math.round(Number(b.limiteMensual) || 1000)));
      if (b.maxPuntosClip !== undefined) d.config.maxPuntosClip = Math.max(5, Math.min(200, Math.round(Number(b.maxPuntosClip) || 40)));
      return d.config;
    });
    if (!cfg) return res.status(400).json({ success: false, error: 'El email de la cuenta de Flow no es válido.' });
    res.json({ success: true, cuenta: maskEmail(cfg.cuenta), limiteMensual: cfg.limiteMensual, maxPuntosClip: cfg.maxPuntosClip });
  });

  /** Lee el saldo real en Flow (abre tu Chrome un momento). */
  app.post('/api/agency/admin/dibujos/saldo', (req, res) => {
    if (running) return res.json({ success: true, started: false, ocupado: true });
    const d = store.read();
    running = { saldo: true };
    const args = ['--saldo'];
    if (d.config.cuenta) args.push(`--cuenta=${d.config.cuenta}`);
    runBot(args, ev => { if (ev.type === 'saldo') store.update(x => setSaldo(x, ev)); })
      .finally(() => { running = null; later(pump, 1000); });
    res.json({ success: true, started: true });
  });

  // ── Por cliente ──────────────────────────────────────────
  app.get('/api/agency/admin/clients/:id/dibujos', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    const d = store.read();
    const c = studioDefaults({ ...(d.clients[client.id] || { enabled: false, historias: [] }) });
    const historias = (c.historias || []).map(h => publicHistoria(client.id, h));
    const presets = resolvePresetList(d.presetUrls || {});
    // La propuesta del showrunner (personaje + serie con biblia) solo preselecciona: el dueño confirma eligiendo.
    const propuesta = !c.personaje?.elegido && c.propuesta?.personaje?.id ? c.propuesta : null;
    const preseleccionadoId = propuesta?.personaje?.id || c.personaje?.preseleccionadoId || recommendPresetForClient(client)?.id || presets[0]?.id || '';
    res.json({
      success: true, enabled: c.enabled === true,
      modo: c.modo, porSemana: c.porSemana, hora: c.hora, clips: c.clips, redes: c.redes,
      personaje: c.personaje || null, series: c.series, tieneProyecto: Boolean(c.proyecto),
      pausaGasto: c.pausaGasto || '',
      presets,
      preseleccionadoId,
      propuesta,
      historias,
      resultados: studio.resultsFor(client, c.historias || []),
      creditos: creditSummary(d),
      generando: running?.clientId === client.id ? (running.historiaId || (running.personaje ? 'personaje' : null)) : null,
      nicho: str(nicheOf(client), 120)
    });
  });

  app.put('/api/agency/admin/clients/:id/dibujos', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    const b = req.body || {};
    const prev = store.read().clients[client.id]?.enabled === true;
    const enabled = b.enabled === undefined ? prev : b.enabled === true;
    const cfg = store.update(d => {
      const c = studioDefaults(clientEntry(d, client.id));
      c.enabled = enabled;
      if (b.modo !== undefined) c.modo = b.modo === 'auto' ? 'auto' : 'manual';
      if (b.porSemana !== undefined) c.porSemana = b.porSemana;
      if (b.hora !== undefined) c.hora = b.hora;
      if (b.clips !== undefined) c.clips = b.clips;
      if (b.redes && typeof b.redes === 'object') c.redes = { ...c.redes, ...b.redes };
      studioDefaults(c);
      if (!enabled) for (const h of c.historias) if (h.estado === 'en-cola') h.estado = 'borrador';
      if (!enabled && c.personaje?.estado === 'en-cola') c.personaje.estado = 'propuestas';
      return { modo: c.modo, porSemana: c.porSemana, hora: c.hora, clips: c.clips, redes: c.redes };
    });
    if (!enabled && running?.clientId === client.id) { log(`🎨 ${client.id} desactivado: corto Flow.`); running.child?.kill?.('SIGTERM'); }
    if (enabled) later(pump, 500);
    res.json({ success: true, enabled, ...cfg });
  });

  const requireEnabled = (client, res) => {
    if (store.read().clients[client.id]?.enabled === true) return true;
    res.status(403).json({ success: false, error: 'Los dibujos animados están deshabilitados para este cliente. Activalos primero.' });
    return false;
  };

  const studio = mountCartoonStudio(app, {
    store, clientEntry, requireClient, requireEnabled, findClient, publicHistoria, kick: () => later(pump, 200),
    geminiKey, nicheOf, addClientPost, removeClientPost, log, mediaDir: CARTOON_MEDIA_DIR
  });

  /** Escribe la historia (guion, personajes y escenas con plano/cámara/luz). No gasta puntos de Flow. */
  app.post('/api/agency/admin/clients/:id/dibujos/historia', async (req, res) => {
    const client = requireClient(req, res);
    if (!client || !requireEnabled(client, res)) return;
    const clips = [2, 3].includes(Number(req.body?.clips)) ? Number(req.body.clips) : 3;
    const duracion = Math.max(4, Math.min(15, Math.round(Number(req.body?.duracion) || 10)));
    const nicho = str(nicheOf(client), 120);
    const idea = str(req.body?.idea, 800) || `Una historia animada, llamativa y emotiva relacionada con ${nicho || 'el rubro del negocio'}, que deje una enseñanza y den ganas de compartir.`;
    const apiKey = geminiKey();
    if (!apiKey) return res.status(503).json({ success: false, error: 'No hay clave de Gemini para escribir la historia.' });
    try {
      const story = await writeStory(idea, { apiKey, escenas: clips, duracion });
      const historia = { id: `h${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`, idea, creada: new Date().toISOString(), estado: 'borrador', story, puntos: 0, archivos: { clips: [] } };
      store.update(d => {
        const c = clientEntry(d, client.id);
        c.historias.unshift(historia);
        c.historias = c.historias.slice(0, MAX_HISTORIAS);
      });
      res.json({ success: true, historia: publicHistoria(client.id, historia) });
    } catch (err) {
      res.status(502).json({ success: false, error: `No se pudo escribir la historia: ${err.message}` });
    }
  });

  /** Guarda cambios hechos a mano en la historia (solo mientras es borrador o tuvo error). */
  app.put('/api/agency/admin/clients/:id/dibujos/historia/:hid', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    let story;
    try { story = normalizeStory(req.body?.story); } catch (err) { return res.status(400).json({ success: false, error: err.message }); }
    if (story.escenas.length > 3) return res.status(400).json({ success: false, error: 'Máximo 3 escenas por reel.' });
    const out = store.update(d => {
      const h = clientEntry(d, client.id).historias.find(x => x.id === safeId(req.params.hid));
      if (!h) return 'no';
      if (ESTADOS_ACTIVOS.has(h.estado)) return 'ocupada';
      if (JSON.stringify(h.story) !== JSON.stringify(story) && (h.archivos?.clips?.length || h.proyecto)) {
        // Cambió el guion: los clips bajados ya no sirven (si no, el reel mezclaría versiones).
        fs.rmSync(path.join(CARTOON_MEDIA_DIR, client.id, h.id), { recursive: true, force: true });
        h.archivos = { clips: [] };
        h.proyecto = '';
        if (h.estado === 'listo') h.estado = 'borrador';
      }
      if (JSON.stringify(h.story) !== JSON.stringify(story)) { delete h.calidad; h.revision = []; } // la revisión era del guion anterior
      h.story = story;
      return h;
    });
    if (out === 'no') return res.status(404).json({ success: false, error: 'Esa historia ya no existe.' });
    if (out === 'ocupada') return res.status(409).json({ success: false, error: 'La historia se está generando: esperá a que termine.' });
    res.json({ success: true, historia: publicHistoria(client.id, out) });
  });

  /** Manda la historia a Flow (gasta puntos). Rehacer: borra los clips bajados y empieza de cero. */
  app.post('/api/agency/admin/clients/:id/dibujos/historia/:hid/generar', (req, res) => {
    const client = requireClient(req, res);
    if (!client || !requireEnabled(client, res)) return;
    const rehacer = req.body?.rehacer === true;
    const out = store.update(d => {
      const h = clientEntry(d, client.id).historias.find(x => x.id === safeId(req.params.hid));
      if (!h) return 'no';
      if (ESTADOS_ACTIVOS.has(h.estado)) return 'ocupada';
      const costo = h.story.escenas.reduce((a, e) => a + e.duracion * 3, 0);
      if (d.saldo?.puntos != null && d.saldo.puntos < costo) return { faltan: costo, quedan: d.saldo.puntos };
      if (rehacer) {
        fs.rmSync(path.join(CARTOON_MEDIA_DIR, client.id, h.id), { recursive: true, force: true });
        h.archivos = { clips: [] };
        h.proyecto = '';
      }
      h.estado = 'en-cola';
      h.encolada = new Date().toISOString();
      return h;
    });
    if (out === 'no') return res.status(404).json({ success: false, error: 'Esa historia ya no existe.' });
    if (out === 'ocupada') return res.json({ success: true, yaEnCurso: true });
    if (out.faltan) return res.status(402).json({ success: false, error: `Quedan ${out.quedan} puntos en Flow y esta historia necesita unos ${out.faltan}.` });
    later(pump, 200);
    res.json({ success: true, historia: publicHistoria(client.id, out), enCola: Boolean(running) });
  });

  app.delete('/api/agency/admin/clients/:id/dibujos/historia/:hid', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    const hid = safeId(req.params.hid);
    const out = store.update(d => {
      const c = clientEntry(d, client.id);
      const h = c.historias.find(x => x.id === hid);
      if (!h) return 'no';
      if (ESTADOS_ACTIVOS.has(h.estado)) return 'ocupada';
      c.historias = c.historias.filter(x => x.id !== hid);
      return 'ok';
    });
    if (out === 'no') return res.status(404).json({ success: false, error: 'Esa historia ya no existe.' });
    if (out === 'ocupada') return res.status(409).json({ success: false, error: 'No se puede borrar mientras se genera.' });
    if (hid) fs.rmSync(path.join(CARTOON_MEDIA_DIR, client.id, hid), { recursive: true, force: true });
    res.json({ success: true });
  });

  return { store, pump, studio, isRunning: () => Boolean(running) };
}
