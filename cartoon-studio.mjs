/**
 * Estudio de dibujos animados (lo que se suma a cartoon-routes.mjs):
 *  - Personaje fijo del cliente: se proponen 3 personas en dibujo animado, Flow crea sus imágenes y el cliente elige UNO (una sola vez).
 *  - Series: capítulos con el mismo personaje que recuerdan lo anterior.
 *  - Modo manual (revisás el guion y generás) o automático (escribe, genera y programa solo, N por semana).
 *  - Publicar: reel (+TikTok y Shorts), historia con el clip 1 y carrusel en el feed, como posts del cliente.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { suggestCharacters, suggestSeries, suggestStories, writeEpisode, writeSeriesBible, characterImagePrompt, normalizeCharacter } from './cartoon-series-writer.mjs';
import { hasBible, normalizeBible, cartoonLearningBlock } from './cartoon-writers-room.mjs';
import { planPublications, pieceState, nextSlot, resultsSummary, buildFeedFrames } from './cartoon-publish.mjs';
import { spawnYouTubeBot } from './youtube-publisher.mjs';
import { findCartoonPreset, resolvePresetList, recommendPresetForClient, CARTOON_PRESET_CHARACTERS } from './cartoon-presets.mjs';
import { pcAllows } from './pc-roles.mjs';

const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const later = (fn, ms) => setTimeout(fn, ms).unref?.();
const newId = p => `${p}${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
const WEEK = 7 * 24 * 3600_000;
const YT_LOGIN_PAUSA = 30 * 60_000; // sin sesión en YouTube: no abrir Chrome de nuevo hasta dentro de 30 min
export const MODOS = ['manual', 'auto'];

/** Ajustes del cliente con valores por defecto (todo arranca apagado y en manual). */
export function studioDefaults(c) {
  c.modo = MODOS.includes(c.modo) ? c.modo : 'manual';
  c.porSemana = Math.max(1, Math.min(14, Math.round(Number(c.porSemana) || 2)));
  const hora = Number(c.hora ?? 19);
  c.hora = Number.isFinite(hora) ? Math.max(0, Math.min(23, Math.round(hora))) : 19;
  c.clips = [2, 3].includes(Number(c.clips)) ? Number(c.clips) : 3;
  c.redes = { instagram: c.redes?.instagram !== false, tiktok: c.redes?.tiktok !== false, youtube: c.redes?.youtube !== false };
  if (!Array.isArray(c.series)) c.series = [];
  if (c.personaje && typeof c.personaje !== 'object') c.personaje = null;
  c.proyecto = /^https:\/\/flow\.google\.com\/project\/[\w-]+$/.test(String(c.proyecto || '')) ? c.proyecto : '';
  return c;
}

/** Título y descripción del Short a partir del capítulo (youtube-publisher le agrega #Shorts). */
export function shortMetadata(h) {
  const s = h?.story || {};
  const title = `${s.titulo || 'Nuevo capítulo'}${h?.capitulo ? ` · Cap. ${h.capitulo}` : ''}`;
  const tags = (s.hashtags || []).map(t => (String(t).startsWith('#') ? t : `#${t}`)).join(' ');
  return { title, description: [s.caption, tags].filter(Boolean).join('\n\n') };
}

/** Capítulos con el Short pendiente cuya hora ya llegó (los clientes apagados no publican). */
export function dueShorts(data, now = Date.now()) {
  const out = [];
  for (const [clientId, c] of Object.entries(data?.clients || {})) {
    if (c?.enabled !== true) continue;
    for (const h of c.historias || []) {
      const yt = h.publicacion?.youtube;
      if (yt?.estado !== 'pendiente' || !h.archivos?.reel) continue;
      if (Date.parse(yt.programado) > now || (yt.reintentarDesde && Date.parse(yt.reintentarDesde) > now)) continue;
      out.push({ clientId, hid: h.id });
    }
  }
  return out;
}

/** Estado de publicación de cada pieza, leído de los posts del cliente (el publicador los va actualizando). */
export function withPublication(client, h) {
  if (!h.publicacion) return h;
  const posts = client?.posts || [];
  const pub = {};
  for (const [k, v] of Object.entries(h.publicacion)) {
    if (!v?.postId) { pub[k] = v; continue; }
    pub[k] = { postId: v.postId, ...pieceState(posts.find(p => p.id === v.postId)) };
  }
  const piezas = ['reel', 'historia', 'feed'].map(k => pub[k]).filter(Boolean);
  const estadoPub = piezas.length && piezas.every(p => p.estado === 'publicado') ? 'publicado'
    : piezas.some(p => p.estado === 'publicado') ? 'parcial' : piezas.some(p => p.estado === 'error') ? 'error' : piezas.length ? 'programado' : '';
  return { ...h, publicacion: pub, estadoPub };
}

export function mountCartoonStudio(app, ctx) {
  const { store, clientEntry, requireClient, requireEnabled, findClient, publicHistoria, kick, geminiKey, nicheOf, addClientPost, removeClientPost, log, mediaDir } = ctx;
  const publishShort = ctx.publishShort || (job => spawnYouTubeBot(job, { log }));
  const entry = (d, id) => studioDefaults(clientEntry(d, id));
  const needKey = res => { const k = geminiKey(); if (!k) res.status(503).json({ success: false, error: 'No hay clave de Gemini para escribir.' }); return k; };
  const castFor = personaje => CARTOON_PRESET_CHARACTERS.filter(p => p.nombre.toLowerCase() !== String(personaje?.nombre || '').toLowerCase());

  // ── Personaje fijo ───────────────────────────────────────
  /** 1) Gemini propone 3 personas en dibujo animado según el rubro (no gasta puntos). */
  app.post('/api/agency/admin/clients/:id/dibujos/personaje/sugerir', async (req, res) => {
    const client = requireClient(req, res);
    if (!client || !requireEnabled(client, res)) return;
    if (store.read().clients[client.id]?.personaje?.elegido) return res.status(409).json({ success: false, error: 'Este cliente ya eligió su personaje.' });
    const apiKey = needKey(res); if (!apiKey) return;
    try {
      const opciones = await suggestCharacters({ nicho: str(nicheOf(client), 120), notas: str(req.body?.notas, 400) }, { apiKey });
      if (!opciones.length) throw new Error('no devolvió personajes');
      store.update(d => { entry(d, client.id).personaje = { estado: 'propuestas', opciones, creado: new Date().toISOString() }; });
      res.json({ success: true, opciones });
    } catch (err) { res.status(502).json({ success: false, error: `No se pudieron proponer personajes: ${err.message}` }); }
  });

  /** 2) Flow dibuja las opciones (una imagen por personaje, en el proyecto del cliente). Se pueden editar antes. */
  app.post('/api/agency/admin/clients/:id/dibujos/personaje/crear', (req, res) => {
    const client = requireClient(req, res);
    if (!client || !requireEnabled(client, res)) return;
    let opciones;
    try { opciones = (Array.isArray(req.body?.opciones) ? req.body.opciones : []).slice(0, 3).map(normalizeCharacter); }
    catch (err) { return res.status(400).json({ success: false, error: err.message }); }
    const out = store.update(d => {
      const c = entry(d, client.id);
      if (c.personaje?.elegido) return 'elegido';
      if (c.personaje?.estado === 'en-cola' || c.personaje?.estado === 'creando') return 'ocupado';
      const list = opciones.length ? opciones : (c.personaje?.opciones || []);
      if (!list.length) return 'vacio';
      c.personaje = { ...(c.personaje || {}), estado: 'en-cola', opciones: list.map(o => ({ ...o, img: '' })), encolado: new Date().toISOString(), error: '' };
      return c.personaje;
    });
    if (out === 'elegido') return res.status(409).json({ success: false, error: 'Este cliente ya eligió su personaje.' });
    if (out === 'ocupado') return res.json({ success: true, yaEnCurso: true });
    if (out === 'vacio') return res.status(400).json({ success: false, error: 'Primero pedí propuestas de personaje.' });
    kick();
    res.json({ success: true, personaje: out });
  });

  /** 3) El cliente elige su personaje: queda fijo para siempre en todos sus videos. */
  app.post('/api/agency/admin/clients/:id/dibujos/personaje/elegir', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    const i = Number(req.body?.indice);
    const out = store.update(d => {
      const c = entry(d, client.id);
      const p = c.personaje;
      if (p?.elegido) return 'elegido';
      const o = p?.opciones?.[i];
      if (!o?.img) return 'no';
      c.personaje = { estado: 'listo', elegido: { ...o, elegidoEn: new Date().toISOString() }, opciones: p.opciones };
      return c.personaje;
    });
    if (out === 'elegido') return res.status(409).json({ success: false, error: 'El personaje ya está elegido.' });
    if (out === 'no') return res.status(400).json({ success: false, error: 'Esa opción todavía no tiene imagen.' });
    res.json({ success: true, personaje: out });
  });

  /** 3b) El cliente elige uno de los 10 avatares animados predeterminados de cuerpo entero. */
  app.post('/api/agency/admin/clients/:id/dibujos/personaje/elegir-preset', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    const presetId = str(req.body?.presetId, 60);
    const preset = findCartoonPreset(presetId);
    if (!preset) return res.status(404).json({ success: false, error: 'Ese personaje predeterminado no existe.' });
    const out = store.update(d => {
      const c = entry(d, client.id);
      if (c.personaje?.elegido) return 'elegido';
      const resolved = resolvePresetList(d.presetUrls || {}).find(x => x.id === preset.id) || { ...preset, img: `/media/historias-animadas/preset-characters/${preset.filename}` };
      c.personaje = {
        estado: 'listo',
        preseleccionadoId: preset.id,
        elegido: {
          id: resolved.id,
          nombre: resolved.nombre,
          descripcion: resolved.descripcion,
          personalidad: resolved.personalidad,
          rubro: resolved.rubro,
          img: resolved.img,
          preset: true,
          elegidoEn: new Date().toISOString()
        },
        opciones: c.personaje?.opciones || []
      };
      return c.personaje;
    });
    if (out === 'elegido') return res.status(409).json({ success: false, error: 'El personaje ya está elegido.' });
    res.json({ success: true, personaje: out });
  });

  /** Solo admin: empezar de nuevo (por si se eligió por error). Pide confirmar en el panel. */
  app.delete('/api/agency/admin/clients/:id/dibujos/personaje', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    if (req.body?.confirmar !== true) return res.status(400).json({ success: false, error: 'Falta confirmar.' });
    store.update(d => { entry(d, client.id).personaje = null; });
    res.json({ success: true });
  });

  // ── Series e ideas ───────────────────────────────────────
  app.post('/api/agency/admin/clients/:id/dibujos/series/sugerir', async (req, res) => {
    const client = requireClient(req, res);
    if (!client || !requireEnabled(client, res)) return;
    const personaje = store.read().clients[client.id]?.personaje?.elegido;
    if (!personaje) return res.status(409).json({ success: false, error: 'Primero elegí el personaje del cliente.' });
    const apiKey = needKey(res); if (!apiKey) return;
    try {
      const ideas = await suggestSeries({ client, nicho: str(nicheOf(client), 120), personaje, elenco: castFor(personaje) }, { apiKey });
      // Se guardan las biblias propuestas: al elegir una serie, se le pega su biblia aunque el panel mande solo título y premisa
      store.update(d => { entry(d, client.id).sugerenciasSerie = ideas.map(i => ({ titulo: i.titulo, biblia: i.biblia })).slice(0, 5); });
      res.json({ success: true, ideas });
    }
    catch (err) { res.status(502).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/clients/:id/dibujos/series', (req, res) => {
    const client = requireClient(req, res);
    if (!client || !requireEnabled(client, res)) return;
    const titulo = str(req.body?.titulo, 100);
    const premisa = str(req.body?.premisa, 400);
    if (!titulo || !premisa) return res.status(400).json({ success: false, error: 'La serie necesita título y premisa.' });
    const serie = { id: newId('s'), titulo, premisa, tono: str(req.body?.tono, 80), creada: new Date().toISOString(), activa: true };
    store.update(d => {
      const c = entry(d, client.id);
      const cached = (c.sugerenciasSerie || []).find(x => x.titulo === titulo)?.biblia;
      const biblia = req.body?.biblia && typeof req.body.biblia === 'object' ? normalizeBible(req.body.biblia) : cached;
      if (biblia) serie.biblia = biblia;
      c.series.forEach(s => { s.activa = false; });
      c.series.unshift(serie);
      c.series = c.series.slice(0, 20);
    });
    res.json({ success: true, serie });
  });

  app.put('/api/agency/admin/clients/:id/dibujos/series/:sid', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    const out = store.update(d => {
      const c = entry(d, client.id);
      const s = c.series.find(x => x.id === req.params.sid);
      if (!s) return null;
      if (req.body?.activa === true) c.series.forEach(x => { x.activa = x.id === s.id; });
      if (req.body?.titulo) s.titulo = str(req.body.titulo, 100);
      if (req.body?.premisa) s.premisa = str(req.body.premisa, 400);
      return s;
    });
    if (!out) return res.status(404).json({ success: false, error: 'Esa serie no existe.' });
    res.json({ success: true, serie: out });
  });

  app.post('/api/agency/admin/clients/:id/dibujos/ideas', async (req, res) => {
    const client = requireClient(req, res);
    if (!client || !requireEnabled(client, res)) return;
    const c = store.read().clients[client.id] || {};
    if (!c.personaje?.elegido) return res.status(409).json({ success: false, error: 'Primero elegí el personaje del cliente.' });
    const serie = (c.series || []).find(s => s.id === req.body?.serieId) || null;
    const apiKey = needKey(res); if (!apiKey) return;
    const anteriores = (c.historias || []).filter(h => !serie || h.serieId === serie.id).map(h => ({ titulo: h.story?.titulo }));
    try { res.json({ success: true, ideas: await suggestStories({ client, nicho: str(nicheOf(client), 120), personaje: c.personaje.elegido, serie, anteriores }, { apiKey }) }); }
    catch (err) { res.status(502).json({ success: false, error: err.message }); }
  });

  /** Escribe el próximo capítulo (con el personaje fijo y lo que pasó antes). Lo usan el botón y el modo automático. */
  async function writeNextEpisode(clientId, { serieId, idea = '', clips } = {}) {
    const client = findClient(clientId);
    const c = store.read().clients[clientId];
    const personaje = c?.personaje?.elegido;
    if (!client || !personaje) throw Object.assign(new Error('Primero elegí el personaje del cliente.'), { status: 409 });
    const serie = (c.series || []).find(s => s.id === serieId) || (serieId === '' ? null : (c.series || []).find(s => s.activa)) || null;
    const anteriores = (c.historias || []).filter(h => serie && h.serieId === serie.id)
      .map(h => ({ capitulo: h.capitulo, titulo: h.story?.titulo, resumen: h.resumen, plan: h.plan || null })).sort((a, b) => a.capitulo - b.capitulo);
    const capitulo = serie ? anteriores.length + 1 : 0;
    const escenas = [2, 3].includes(Number(clips)) ? Number(clips) : (c.clips || 3);
    const apiKey = geminiKey();
    if (!apiKey) throw Object.assign(new Error('No hay clave de Gemini para escribir.'), { status: 503 });
    const elenco = castFor(personaje);
    // Series viejas sin biblia: se completa una sola vez (deseo, defecto, obstáculo, muletilla, arco de temporada)
    if (serie && !hasBible(serie)) {
      try {
        const biblia = await writeSeriesBible({ client, nicho: str(nicheOf(client), 120), personaje, serie, elenco }, { apiKey });
        if (biblia.deseo || biblia.obstaculo) {
          serie.biblia = biblia;
          store.update(d => { const s = (entry(d, clientId).series || []).find(x => x.id === serie.id); if (s) s.biblia = biblia; });
          log(`🎬 Showrunner: completé la biblia de la serie "${serie.titulo}" (${clientId}).`);
        }
      } catch (err) { log(`🎬 Showrunner: no pude completar la biblia de "${serie.titulo}": ${err.message}`); }
    }
    const aprendizaje = cartoonLearningBlock((c.historias || []).filter(h => !serie || h.serieId === serie.id).map(h => withPublication(client, h)));
    const { story, resumen, conflicto, plan, revision, calidad } = await writeEpisode({ client, nicho: str(nicheOf(client), 120), personaje, serie, anteriores, capitulo, idea, escenas, duracion: 10, elenco, aprendizaje }, { apiKey });
    if (revision?.length) log(`🎬 Guion "${story.titulo}" (${clientId}) quedó con observaciones: ${revision.join(' · ')}`);
    const historia = { id: newId('h'), idea, creada: new Date().toISOString(), estado: 'borrador', story, resumen, conflicto, plan, revision: revision || [], calidad, serieId: serie?.id || '', capitulo, puntos: 0, archivos: { clips: [] } };
    store.update(d => {
      const e = entry(d, clientId);
      e.historias.unshift(historia);
      e.historias = e.historias.slice(0, 60);
    });
    return historia;
  }

  app.post('/api/agency/admin/clients/:id/dibujos/capitulo', async (req, res) => {
    const client = requireClient(req, res);
    if (!client || !requireEnabled(client, res)) return;
    try {
      const h = await writeNextEpisode(client.id, { serieId: req.body?.serieId, idea: str(req.body?.idea, 800), clips: req.body?.clips });
      res.json({ success: true, historia: publicHistoria(client.id, h) });
    } catch (err) { res.status(err.status || 502).json({ success: false, error: `No se pudo escribir el capítulo: ${err.message}` }); }
  });

  // ── Publicar ─────────────────────────────────────────────
  async function schedule(clientId, hid, { cuando } = {}) {
    const d = store.read();
    const c = entry(d, clientId);
    const h = c.historias.find(x => x.id === hid);
    if (!h || h.estado !== 'listo' || !h.archivos?.reel) throw Object.assign(new Error('La historia todavía no tiene el reel terminado.'), { status: 409 });
    if (h.publicacion?.reel?.postId) throw Object.assign(new Error('Ya está programada.'), { status: 409 });
    const dir = path.join(mediaDir, clientId, hid);
    if (!(h.archivos.feed || []).length) {
      const clips = (h.archivos.clips || []).map(f => path.join(dir, f));
      const feed = await buildFeedFrames(dir, clips, { titulo: h.story.titulo }).catch(() => []);
      h.archivos.feed = feed.map(f => path.basename(f));
    }
    const ocupados = c.historias.map(x => x.publicacion?.reel?.programado).filter(Boolean);
    const t = cuando && !Number.isNaN(Date.parse(cuando)) ? new Date(cuando) : nextSlot(ocupados, { hora: c.hora });
    const posts = planPublications(`/media/historias-animadas/${clientId}/${hid}`, h, { cuando: t, redes: c.redes });
    const publicacion = {};
    for (const [k, fields] of Object.entries(posts)) {
      if (k !== 'reel' && !c.redes.instagram) continue;
      const post = addClientPost(clientId, fields);
      publicacion[k] = { postId: post.id, programado: post.scheduledAt };
    }
    // YouTube Shorts: youtubeTick lo sube solo cuando llega la hora (con tu Chrome y YouTube Studio).
    if (c.redes.youtube) publicacion.youtube = { estado: 'pendiente', programado: t.toISOString() };
    store.update(x => {
      const hh = entry(x, clientId).historias.find(y => y.id === hid);
      if (hh) { hh.publicacion = publicacion; hh.archivos.feed = h.archivos.feed; }
    });
    log(`🎨 Dibujos ${clientId}/${hid}: programado para ${t.toLocaleString('es-AR')}`);
    return publicacion;
  }

  app.post('/api/agency/admin/clients/:id/dibujos/historia/:hid/publicar', async (req, res) => {
    const client = requireClient(req, res);
    if (!client || !requireEnabled(client, res)) return;
    try { res.json({ success: true, publicacion: await schedule(client.id, String(req.params.hid), { cuando: req.body?.cuando }) }); }
    catch (err) { res.status(err.status || 500).json({ success: false, error: err.message }); }
  });

  /** Cancela lo programado que todavía no salió (lo publicado no se toca). */
  app.delete('/api/agency/admin/clients/:id/dibujos/historia/:hid/publicar', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    const h = store.read().clients[client.id]?.historias?.find(x => x.id === req.params.hid);
    if (!h?.publicacion) return res.status(404).json({ success: false, error: 'No hay nada programado.' });
    let quedan = 0;
    const pub = {};
    for (const [k, v] of Object.entries(h.publicacion)) {
      if (v?.postId && !removeClientPost(client.id, v.postId)) { pub[k] = v; quedan++; }
      else if (k === 'youtube' && ['publicado', 'publicando'].includes(v?.estado)) { pub[k] = v; quedan++; }
    }
    store.update(d => { const hh = entry(d, client.id).historias.find(y => y.id === h.id); if (hh) hh.publicacion = quedan ? pub : null; });
    res.json({ success: true, quedanPublicados: quedan });
  });

  app.post('/api/agency/admin/clients/:id/dibujos/historia/:hid/youtube', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    const url = str(req.body?.url, 200);
    if (url && !/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(url)) return res.status(400).json({ success: false, error: 'Pegá el enlace del Short de YouTube.' });
    const ok = store.update(d => {
      const h = entry(d, client.id).historias.find(y => y.id === req.params.hid);
      if (!h) return false;
      h.publicacion = { ...(h.publicacion || {}), youtube: { estado: 'publicado', url, publicadoEn: new Date().toISOString() } };
      return true;
    });
    if (!ok) return res.status(404).json({ success: false, error: 'Esa historia ya no existe.' });
    res.json({ success: true });
  });

  /** Si quedó en error, vuelve a la cola de Shorts para subirlo ya. */
  app.post('/api/agency/admin/clients/:id/dibujos/historia/:hid/youtube/reintentar', (req, res) => {
    const client = requireClient(req, res);
    if (!client) return;
    const out = store.update(d => {
      const h = entry(d, client.id).historias.find(y => y.id === req.params.hid);
      if (!h?.publicacion?.youtube) return 'no';
      const yt = h.publicacion.youtube;
      if (!(yt.estado === 'error' || (yt.estado === 'pendiente' && yt.reintentarDesde))) return 'estado';
      h.publicacion.youtube = { estado: 'pendiente', programado: new Date().toISOString() }; // sin aviso ni pausa de login
      return 'ok';
    });
    if (out === 'no') return res.status(404).json({ success: false, error: 'Ese capítulo no tiene Short programado.' });
    if (out === 'estado') return res.status(409).json({ success: false, error: 'Solo se reintenta un Short que falló o quedó en pausa.' });
    later(youtubeTick, 500);
    res.json({ success: true });
  });

  // ── YouTube Shorts automático ────────────────────────────
  const patchYoutube = (clientId, hid, fn) => store.update(d => {
    const h = entry(d, clientId).historias.find(y => y.id === hid);
    if (h?.publicacion?.youtube) fn(h.publicacion.youtube, h);
    return h?.publicacion?.youtube || null;
  });

  // Si el puente se cortó mientras subía, no se sabe si salió: queda en error para revisar el canal (no se sube dos veces).
  store.update(d => {
    for (const c of Object.values(d.clients || {})) for (const h of c.historias || []) {
      const yt = h.publicacion?.youtube;
      if (yt?.estado === 'publicando') h.publicacion.youtube = { ...yt, estado: 'error', error: 'Se cortó mientras subía a YouTube. Revisá el canal: si no está, tocá Reintentar.' };
    }
  });

  /** Sube de a uno los Shorts cuya hora ya llegó y guarda el resultado en la historia. */
  let ytBusy = false;
  async function youtubeTick(now = Date.now()) {
    if (!pcAllows('principal')) return; // publicar en YouTube: solo la PC principal
    if (ytBusy) return;
    ytBusy = true;
    try {
      for (const { clientId, hid } of dueShorts(store.read(), now)) {
        // Se marca «publicando» antes de abrir Chrome: si otra vuelta llega, no lo sube dos veces.
        let h = null;
        const yt = store.update(d => {
          const hh = entry(d, clientId).historias.find(y => y.id === hid);
          if (hh?.publicacion?.youtube?.estado !== 'pendiente') return null;
          h = hh;
          hh.publicacion.youtube = { ...hh.publicacion.youtube, estado: 'publicando', inicio: new Date().toISOString() };
          return hh.publicacion.youtube;
        });
        if (!yt || !h) continue;
        const video = path.join(mediaDir, clientId, hid, path.basename(h.archivos.reel));
        let r;
        try { r = await publishShort({ video, ...shortMetadata(h) }); }
        catch (err) { r = { code: 1, error: err.message }; }
        if (r?.code === 0) {
          patchYoutube(clientId, hid, (v, hh) => { hh.publicacion.youtube = { estado: 'publicado', url: String(r.url || ''), publicadoEn: new Date().toISOString(), programado: v.programado }; });
          log(`▶️ Shorts ${clientId}/${hid}: publicado ${r.url || ''}`);
        } else if (r?.login) {
          // Falta la sesión de YouTube: vuelve a pendiente y espera, así no abre tu Chrome a cada rato.
          patchYoutube(clientId, hid, v => { v.estado = 'pendiente'; v.aviso = String(r.error || 'Falta iniciar sesión en YouTube Studio.').slice(0, 300); v.reintentarDesde = new Date(Date.now() + YT_LOGIN_PAUSA).toISOString(); delete v.inicio; });
          log(`▶️ Shorts: ${r.error || 'falta iniciar sesión en YouTube Studio'} (reintento en 30 min)`);
          break; // los demás tampoco van a poder
        } else {
          patchYoutube(clientId, hid, (v, hh) => { hh.publicacion.youtube = { estado: 'error', error: String(r?.error || 'No se pudo subir a YouTube.').slice(0, 300), programado: v.programado }; });
          log(`▶️ Shorts ${clientId}/${hid}: ${r?.error || 'error'}`);
        }
      }
    } finally { ytBusy = false; }
  }
  const ytTimer = setInterval(youtubeTick, 5 * 60_000);
  ytTimer.unref?.();
  later(youtubeTick, 90_000);

  // ── Modo automático ──────────────────────────────────────
  /**
   * Cada 15 min, para clientes habilitados en modo automático con personaje elegido:
   * programa lo que ya está listo y, si faltan capítulos esta semana y no hay nada en marcha, escribe y encola el próximo.
   */
  /**
   * Cuenta trabada en "eligiendo personaje": el sistema NO elige. Arma una propuesta (personaje recomendado +
   * serie con biblia) y la deja guardada esperando que el dueño la confirme en el panel (elegir ese preset).
   */
  async function proposeForOwner(clientId, c) {
    const client = findClient(clientId);
    const apiKey = geminiKey();
    if (!client || !apiKey) return null;
    const preset = findCartoonPreset(c.personaje?.preseleccionadoId) || recommendPresetForClient(client);
    if (!preset) return null;
    store.update(d => { entry(d, clientId).propuestaIntentoAt = new Date().toISOString(); });
    const ideas = await suggestSeries({ client, nicho: str(nicheOf(client), 120), personaje: preset, elenco: castFor(preset), cantidad: 1 }, { apiKey });
    const serie = ideas[0] || null;
    const propuesta = { personaje: { id: preset.id, nombre: preset.nombre }, serie, creada: new Date().toISOString(), estado: 'esperando-confirmacion' };
    store.update(d => { const e = entry(d, clientId); if (!e.personaje?.elegido) e.propuesta = propuesta; });
    log(`🎬 Showrunner: propuesta para ${client.businessName || clientId}: ${preset.nombre}${serie ? ` en «${serie.titulo}»` : ''}. Espera que el dueño la confirme.`);
    return propuesta;
  }

  let ticking = false;
  async function autoTick() {
    if (!pcAllows('cartoons')) return; // panel → PCs: ¿qué PC hace los dibujos?
    if (ticking) return;
    ticking = true;
    try {
      const d = store.read();
      for (const [clientId, raw] of Object.entries(d.clients)) {
        const c = studioDefaults({ ...raw });
        if (raw.enabled === true && !c.personaje?.elegido && c.personaje?.estado === 'eligiendo' && !raw.propuesta
          && !(Date.now() - Date.parse(raw.propuestaIntentoAt || 0) < 6 * 3600_000)) {
          await proposeForOwner(clientId, c).catch(err => log(`🎬 Propuesta ${clientId}: ${err.message}`));
        }
        if (raw.enabled !== true || c.modo !== 'auto' || !c.personaje?.elegido) continue;
        if (raw.pausaGasto) continue;
        if (!(c.series || []).length) {
          const apiKey = geminiKey();
          const client = findClient(clientId);
          if (apiKey && client) {
            try {
              // Si el dueño confirmó el personaje propuesto, se usa la serie que venía con la propuesta
              const prop = raw.propuesta?.personaje?.id && raw.propuesta.personaje.id === c.personaje.elegido.id ? raw.propuesta.serie : null;
              const ideas = prop?.titulo ? [prop] : await suggestSeries({ client, nicho: str(nicheOf(client), 120), personaje: c.personaje.elegido, elenco: castFor(c.personaje.elegido) }, { apiKey });
              if (ideas.length) {
                const serie = { id: newId('s'), titulo: ideas[0].titulo, premisa: ideas[0].premisa, tono: str(ideas[0].tono, 80), creada: new Date().toISOString(), activa: true, ...(ideas[0].biblia ? { biblia: ideas[0].biblia } : {}) };
                store.update(x => {
                  const e = entry(x, clientId);
                  e.series.forEach(s => { s.activa = false; });
                  e.series.unshift(serie);
                  e.series = e.series.slice(0, 20);
                });
                c.series = [serie];
                log(`🎬 Showrunner (Santiago Paredes): creó la serie "${serie.titulo}" para ${clientId}.`);
              }
            } catch (err) {
              log(`🎬 Showrunner auto ${clientId}: ${err.message}`);
            }
          }
        }
        for (const h of c.historias || []) {
          if (h.estado === 'listo' && !h.publicacion) await schedule(clientId, h.id).catch(err => log(`🎨 Auto ${clientId}: ${err.message}`));
        }
        const enMarcha = (c.historias || []).some(h => ['en-cola', 'generando'].includes(h.estado) || (h.auto && h.estado === 'borrador'));
        const semana = (c.historias || []).filter(h => Date.now() - Date.parse(h.creada) < WEEK).length;
        const costo = c.clips * 30;
        if (enMarcha || semana >= c.porSemana || (d.saldo?.puntos != null && d.saldo.puntos < costo)) continue;
        try {
          const h = await writeNextEpisode(clientId, {});
          if (h.calidad?.aprobado === false) {
            // No se gastan puntos en un guion que no se entiende: queda como borrador para que el dueño lo corrija, lo genere igual o lo borre.
            store.update(x => { const hh = entry(x, clientId).historias.find(y => y.id === h.id); if (hh) { hh.auto = true; hh.avisos = ['El automático frenó este guion: editalo, generalo igual o borralo para que siga con otro.']; } });
            log(`🎨 Auto ${clientId}: "${h.story.titulo}" no pasó la revisión y quedó para revisar (no se gastaron puntos).`);
            continue;
          }
          store.update(x => { const hh = entry(x, clientId).historias.find(y => y.id === h.id); if (hh) { hh.estado = 'en-cola'; hh.encolada = new Date().toISOString(); hh.auto = true; } });
          log(`🎨 Auto ${clientId}: escribí "${h.story.titulo}" y lo mandé a Flow.`);
          kick();
        } catch (err) { log(`🎨 Auto ${clientId}: ${err.message}`); }
      }
    } finally { ticking = false; }
  }
  const timer = setInterval(autoTick, 15 * 60_000);
  timer.unref?.();
  setTimeout(autoTick, 60_000).unref?.();

  return { schedule, autoTick, youtubeTick, writeNextEpisode, resultsFor: (client, historias) => resultsSummary(historias.map(h => withPublication(client, h))) };
}

/** Texto que Flow recibe para dibujar cada opción de personaje. */
export function characterJob(c) {
  return {
    proyecto: c.proyecto || '',
    personajes: (c.personaje?.opciones || []).map(o => ({ nombre: o.nombre, prompt: characterImagePrompt(o), info: [o.personalidad, o.porQue].filter(Boolean).join(' ') }))
  };
}

export const fileExists = f => { try { return fs.statSync(f).size > 0; } catch { return false; } };
