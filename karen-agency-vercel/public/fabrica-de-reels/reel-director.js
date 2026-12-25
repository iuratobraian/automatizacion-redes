/* reel-director.js — 🎬 Director automático de la Fábrica de Reels.
 *
 * Arma un reel "limpio" sin intervención:
 *  1. Guion de pantalla: gancho (0–3 s) → 3-5 frases de problema/agitación, UNA por vez →
 *     🎁 regalo + «Comentá PALABRA» → 👇 «La solución completa está en la descripción».
 *     (La solución va en la descripción: el video sigue en loop mientras la leen.)
 *  2. Material: los videos que ya tenga el reel → material del cliente → Pixabay (por la
 *     búsqueda que propone la IA). Un clip por frase, cortado a lo que dura la frase.
 *  3. Dibujo: video a pantalla completa y un solo texto a la vez, dentro de la zona segura de
 *     Instagram (sin tapar la barra de la derecha ni la descripción). Nada de stickers,
 *     modelos 3D ni capas de plantilla encima: eso era lo que encimaba los mensajes.
 *
 * Lo usa app.js: drawCurrent (si row.cfg.director) y exportRange (prepara antes de grabar).
 * window.ReelDirector = { planFor, prepare, draw, isOn }
 */
(() => {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);
  const FONT = '"Plus Jakarta Sans", "Inter", system-ui, sans-serif';
  const used = { pixabay: new Set(), client: new Set() };
  let clientMediaCache = null;

  /* ---------- 1. Guion de pantalla ---------- */

  /** Primera oración, máx. `max` palabras, sin cortar a mitad de idea si se puede. */
  function shortLine(text, max = 11) {
    const first = String(text || '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/)[0] || '';
    // Idea completa (oración o cláusula), sin "…": ver script-clarity.js
    if (window.ScriptClarity) return window.ScriptClarity.phrase(first, max);
    return first.replace(/(\s*(…|\.{2,}))+$/u, '').replace(/[.]$/, '');
  }

  function keywordFor(row) {
    if (row.commentKeyword) return String(row.commentKeyword).toUpperCase();
    const m = String(row.cta || '').match(/["“«']([A-ZÁÉÍÓÚÑ0-9]{2,14})["”»']/i) || String(row.cta || '').match(/\b([A-ZÁÉÍÓÚÑ]{4,14})\b/);
    return m ? m[1].toUpperCase() : 'GUÍA';
  }

  // Frases de relleno que el motor de guiones pone cuando falta información: hacían todos los reels iguales
  const GENERIC_RE = /(por qu[eé] aparece y qu[eé] costo|qu[eé] conviene revisar primero|un cambio concreto para probar|cu[aá]ndo pedir ayuda para tu caso|^el problema:|si te pasa que .*probablemente|sin un criterio claro|decisiones peque[ñn]as que se repiten|la causa suele estar en un detalle|hay un paso que casi nadie hace|mir[aá] lo que pasa cuando|antes de elegir una soluci[oó]n|prob[aá] este orden|y no, la explicaci[oó]n m[aá]s habitual)/i;

  /** Datos reales del cliente (dossier de la estrategia) para completar, distintos en cada reel. */
  function dossierLines(row) {
    const d = window.KSStrategy?.get?.()?.dossier;
    if (!d) return [];
    const pool = [...(d.painPoints || []), ...(d.commonMistakes || []), ...(d.industryMyths || []).map(m => `Mito: ${m}`), ...(d.frequentQuestions || [])]
      .map(s => shortLine(s, 11)).filter(s => s && !GENERIC_RE.test(s));
    if (!pool.length) return [];
    let h = 0;
    for (const ch of String(row.hook || row.id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return pool.map((_, k) => pool[(h + k) % pool.length]);
  }

  function screensFor(row) {
    const clean = arr => arr.map(s => shortLine(s, 11)).filter(s => s && !GENERIC_RE.test(s));
    const own = clean(Array.isArray(row.screens) ? row.screens : []);
    if (own.length >= 2) return own.slice(0, 5);
    const pool = clean([row.problem, row.development || row.bridge, row.value || row.hook2, ...(Array.isArray(row.messages) ? row.messages : []), ...dossierLines(row)]);
    const out = [];
    const hook = String(row.hook || '').toLowerCase();
    for (const s of pool) {
      if (out.length >= 4) break;
      if (!out.some(o => o.toLowerCase() === s.toLowerCase()) && s.toLowerCase() !== hook) out.push(s);
    }
    // Último recurso: frases del propio gancho/revelación, nunca una frase fija igual para todos
    if (out.length < 3) clean(String(row.reveal || row.description || '').split(/(?<=[.!?])\s+/)).forEach(s => { if (out.length < 3 && !out.includes(s)) out.push(s); });
    return out.length ? out : [shortLine(row.reveal || row.hook || '', 11)];
  }

  /** @returns {{ beats: Array<{kind,text,sub?,dur}>, total: number }} sin tiempos absolutos */
  function planFor(row = {}) {
    const hook = shortLine(row.hook || '¿Te pasa esto?', 16);
    const beats = [{ kind: 'hook', text: hook, dur: clamp(2.2 + words(hook).length * 0.12, 2.8, 3.8) }];
    screensFor(row).forEach(s => beats.push({ kind: 'screen', text: s, dur: clamp(1.2 + words(s).length * 0.3, 2.4, 3.8) }));
    const kw = keywordFor(row);
    const format = formatFor(row);
    if (format === 'regalo') {
      const gift = shortLine(row.gift || 'la guía con los pasos', 10);
      beats.push({ kind: 'gift', text: `🎁 Te regalo ${gift.replace(/^(un|una|el|la)\s+/i, m => m.toLowerCase())}`, sub: `Comentá «${kw}»`, dur: 3.4 });
      beats.push({ kind: 'desc', text: 'La solución completa está en la descripción', sub: '👇 Leela mientras se repite', dur: 3.2 });
    } else if (format === 'descripcion') {
      beats.push({ kind: 'desc', text: 'La solución completa está en la descripción', sub: '👇 Leela mientras se repite', dur: 3.6 });
    } else if (format === 'pregunta') {
      beats.push({ kind: 'close', variant: 'pregunta', text: shortLine(row.question || '¿Vos qué opinás?', 12), sub: '💬 Te leo en comentarios', dur: 3.8 });
    } else if (format === 'guardar') {
      beats.push({ kind: 'close', variant: 'guardar', text: 'Guardalo para cuando lo necesites', sub: 'Y mandáselo a quien le sirva', dur: 3.4 });
    } else {
      beats.push({ kind: 'close', variant: 'seguir', text: 'Seguime para más', sub: '', dur: 3.4 });
    }
    return { beats, total: beats.reduce((a, b) => a + b.dur, 0), keyword: kw, format, typeCode: typeCodeOf(row) };
  }

  /* Cierre según el tipo de contenido A–G de la Biblia (no todos los reels terminan con regalo):
     A problema → solución en la descripción · B educación → guardar · C mito / D debate → pregunta ·
     E entretenimiento / G historia → seguir · F demostración → regalo. Sin tipo (guiones sin IA):
     se reparte por el gancho para que un lote no salga igual. El regalo se usa en A/B/F si el guion lo trae. */
  const CLOSE_BY_TYPE = { A: 'descripcion', B: 'guardar', C: 'pregunta', D: 'pregunta', E: 'seguir', F: 'regalo', G: 'seguir' };
  const typeCodeOf = row => String(row.contentTypeCode || row.contentType || '').trim().charAt(0).toUpperCase();
  function formatFor(row) {
    const forced = row.cfg?.directorClose;
    if (['regalo', 'descripcion', 'pregunta', 'guardar', 'seguir'].includes(forced)) return forced;
    const code = typeCodeOf(row);
    if (row.gift && ['A', 'B', 'F'].includes(code)) return 'regalo';
    if (CLOSE_BY_TYPE[code]) return CLOSE_BY_TYPE[code];
    let h = 0;
    for (const ch of String(row.hook || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return ['descripcion', 'guardar', 'pregunta', 'seguir', 'regalo'][h % 5];
  }

  /* ---------- 2. Material ---------- */

  const bridge = () => window.__reelsDirectorBridge;

  async function apiJson(url) {
    const f = bridge()?.fetch;
    if (!f) throw new Error('Fábrica sin servidor');
    const { res } = await f(url);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  async function blobFrom(url, proxyPath) {
    try {
      const r = await fetch(url, { mode: 'cors' });
      if (r.ok) return await r.blob();
    } catch {}
    const { res } = await bridge().fetch(`${proxyPath}?url=${encodeURIComponent(url)}`);
    if (!res.ok) throw new Error(`No se pudo descargar (${res.status})`);
    return res.blob();
  }

  /* Material del cliente: se vuelve a pedir cada pocos segundos (antes quedaba en caché toda la sesión y un video
   * mandado a la papelera después de abrir la Fábrica se seguía usando; tampoco cambiaba al cambiar de cliente). */
  const MEDIA_TTL_MS = 15000;
  async function fetchClientMedia(id) {
    if (!id) return [];
    const fresh = clientMediaCache && clientMediaCache.clientId === id && Date.now() - clientMediaCache.at < MEDIA_TTL_MS;
    if (!fresh) {
      try {
        const data = await apiJson(`/api/agency/admin/clients/${encodeURIComponent(id)}/media`);
        const all = (data.items || []).filter(x => x && x.url);
        clientMediaCache = { clientId: id, at: Date.now(), all, items: all.filter(x => !isTrashed(x)) };
      } catch {
        if (!clientMediaCache || clientMediaCache.clientId !== id) clientMediaCache = { clientId: id, at: 0, all: [], items: [] };
      }
    }
    return clientMediaCache.items;
  }
  const isTrashed = x => x.status === 'trashed' || Boolean(x.trashedAt) || x.trashed === true;
  /** ¿Ya se usó y no se puede repetir? Con un máximo de usos cargado, manda ese máximo; si no, lo «usado»/«publicado»
   * no se repite. («Reutilizable» viene prendido por defecto en TODO el material, también en lo importado de
   * Google Fotos, así que antes un video usado se seguía metiendo en cada reel.) */
  const isSpent = x => {
    const max = Number(x.maxUses) || 0;
    if (max) return (Number(x.usageCount) || 0) >= max;
    return x.status === 'used' || x.status === 'published';
  };
  // Un reel ya exportado por la Fábrica (reel-009.mp4…) trae textos quemados: nunca sirve de video de apoyo
  const isFactoryExport = x => /^reel-\d{2,}/i.test(String(x.filename || x.name || ''));
  const baseName = v => String(v?.name || '').replace(/\s*\(copia\)\s*$/i, '').trim();
  /** Nombres del material del cliente que no se pueden usar (papelera, ya usados, reels exportados) */
  function blockedClientNames() {
    const id = bridge()?.clientId?.();
    if (!id || !clientMediaCache || clientMediaCache.clientId !== id) return new Set();
    return new Set((clientMediaCache.all || []).filter(x => !x.isAvatarHook && (isTrashed(x) || isSpent(x) || isFactoryExport(x)))
      .map(x => String(x.filename || '').trim()).filter(Boolean));
  }

  // Usos de cada video del cliente en reels del director (queda guardado: al recargar no vuelve a arrancar por el primero)
  const clientUsesKey = id => `ks-director-client-uses:${id}`;
  const readClientUses = id => { try { return JSON.parse(localStorage.getItem(clientUsesKey(id)) || '{}') || {}; } catch { return {}; } };
  function countClientUse(id, url) {
    if (!id || !url) return;
    const uses = readClientUses(id);
    uses[url] = (Number(uses[url]) || 0) + 1;
    try { localStorage.setItem(clientUsesKey(id), JSON.stringify(uses)); } catch {}
  }

  async function clientVideos() {
    const id = bridge()?.clientId?.();
    if (!id) return [];
    const uses = readClientUses(id);
    const timesUsed = x => (Number(uses[x.url]) || 0) + (Number(x.usageCount) || 0);
    return (await fetchClientMedia(id))
      .filter(x => x.kind === 'video' && !x.isAvatarHook && !isSpent(x) && !isFactoryExport(x) && !used.client.has(x.url))
      // Primero los que nunca se usaron; entre iguales, al azar (antes siempre salía el primero de la lista)
      .map(x => ({ x, k: timesUsed(x) + Math.random() * 0.5 }))
      .sort((a, b) => a.k - b.k)
      .map(o => o.x);
  }

  // Varias búsquedas por reel (cada video sale de una distinta): tema, cada palabra clave y el rubro.
  // Antes todo el reel salía de UNA sola búsqueda y los reels del lote se parecían entre sí.
  function queriesFor(row) {
    const list = [String(row.mediaQuery || '').trim(), ...String(row.keywords || '').split(/[,|]/).map(x => x.trim()), queryFor(row)]
      .filter(Boolean).map(q => q.slice(0, 40));
    return list.filter((q, i) => list.findIndex(x => x.toLowerCase() === q.toLowerCase()) === i).slice(0, 4);
  }
  const seedOf = str => { let h = 2166136261; for (const c of String(str || '')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

  function queryFor(row) {
    const q = String(row.mediaQuery || '').trim();
    if (q) return q;
    const kw = String(row.keywords || '').split(/[,|]/)[0]?.trim();
    return kw || String(row.topic || row.topicId || 'small business').replace(/[^\p{L}\s]/gu, ' ').trim().slice(0, 40);
  }

  // Palabras que no sirven para saber si el video "es del tema" (aparecen en cualquier escena)
  const GENERIC = new Set(['person', 'people', 'man', 'woman', 'friends', 'hand', 'hands', 'night', 'day', 'home', 'kitchen', 'phone', 'smartphone', 'looking', 'worried', 'happy', 'sharing', 'party', 'in', 'on', 'at', 'the', 'a', 'of', 'with', 'and', 'for', 'de', 'la', 'el', 'en', 'con', 'y']);

  /** Busca y se queda con videos cuyas etiquetas incluyan la palabra concreta (ej. «pizza»). */
  async function pixabayVideos(query, need, seed = 0) {
    const w = words(query.toLowerCase());
    const anchors = w.filter(x => !GENERIC.has(x) && x.length > 2);
    const anchor = anchors[0] || w[0] || '';
    // De más específica a más amplia, pero siempre con la palabra ancla
    const tries = [query, [anchor, ...anchors.slice(1, 2)].join(' '), anchor, w.slice(0, 2).join(' ')]
      .filter((q, i, a) => q && a.indexOf(q) === i);
    const picked = [];
    // La página de resultados varía por reel (la 1 siempre traía los mismos videos para todos)
    const pages = [String(1 + (seed % 3)), '1'].filter((p, i, a) => a.indexOf(p) === i);
    for (const q of tries.flatMap(q => pages.map(page => ({ q, page })))) {
      const data = await apiJson(`/api/agency/admin/pixabay/search?${new URLSearchParams({ q: q.q, kind: 'video', page: q.page, orientation: 'vertical', lang: /[ñáéíóú]/i.test(q.q) ? 'es' : 'en' })}`).catch(() => ({}));
      const items = (data.items || []).filter(it => it.url && !used.pixabay.has(it.id) && !picked.some(p => p.id === it.id) && Number(it.duration) >= 3
        && !/facebook|instagram|youtube|tiktok|logo|icon|emoji|animation|cartoon|3d|render|text|green screen|chroma/i.test(String(it.tags || ''))
        && (!anchors.length || anchors.some(a => String(it.tags || '').toLowerCase().includes(a))));
      items.sort((a, b) => (b.height > b.width) - (a.height > a.width));
      // Entre los 6 mejores se sortea el orden: misma calidad, distinta combinación en cada reel
      const top = items.slice(0, 6);
      for (let n = top.length - 1; n > 0; n--) { const j = (seed >>> (n % 16)) % (n + 1); [top[n], top[j]] = [top[j], top[n]]; }
      picked.push(...top.slice(0, need - picked.length));
      if (picked.length >= need) break;
    }
    return picked;
  }

  /** Índices de video en la biblioteca para este reel (como mucho `need`). */
  async function gatherVideos(i, need, log, { ignoreOwn = false } = {}) {
    const b = bridge();
    const row = b.row(i);
    const own = ownVideoIndexes(row);
    if (own.length && !ignoreOwn) return own;
    row.__fromStock = true;

    const files = [];
    for (const it of (await clientVideos()).slice(0, need)) {
      try {
        log?.(`📂 Material del cliente: ${it.filename || 'video'}`);
        files.push(new File([await blobFrom(it.url, '/api/agency/admin/media-proxy')], it.filename || `cliente-${files.length + 1}.mp4`, { type: 'video/mp4' }));
        used.client.add(it.url);
        countClientUse(b.clientId?.(), it.url);
      } catch {}
    }
    if (!files.length) {
      const qs = queriesFor(row);
      const seed = seedOf(`${row.id || ''}|${row.hook || ''}`);
      log?.(`🔎 Pixabay: «${qs.join('», «')}»`);
      // Un video por búsqueda (rotando), y si alguna no trae nada se completa con la principal
      const found = [];
      for (let v = 0; v < need && qs.length; v++) {
        const got = await pixabayVideos(qs[(seed + v) % qs.length], 1, seed + v).catch(() => []);
        got.forEach(it => { if (!found.some(f => f.id === it.id)) { found.push(it); used.pixabay.add(it.id); } });
      }
      if (found.length < need) (await pixabayVideos(qs[0] || queryFor(row), need - found.length, seed).catch(() => [])).forEach(it => { if (!found.some(f => f.id === it.id)) found.push(it); });
      for (const it of found) {
        try {
          files.push(new File([await blobFrom(it.urlLight || it.url, '/api/agency/admin/pixabay/file')], `pixabay-${it.id}.mp4`, { type: 'video/mp4' }));
          used.pixabay.add(it.id);
        } catch {}
      }
    }
    if (!files.length) return [];
    return b.addVideos(files);
  }

  /**
   * Deja el reel `i` listo: material + clips cortados por frase + tiempos del guion de pantalla.
   * @returns {Promise<{ ok: boolean, reason?: string, total?: number }>}
   */
  /* ---------- Estilo Charla: persona hablando a cámara + subtítulos palabra por palabra ---------- */

  function ownVideoIndexes(row) {
    const b = bridge();
    if (row.directorPlan?.fromStock) return [];
    // Un reel que ya armó el Director no tiene videos «propios»: lo que tiene lo puso el armado anterior.
    // Antes, al volver a armarlo, reusaba esos mismos videos y uno quedaba pegado para siempre (también tras recargar).
    if (row.directorPlan || row.cfg?.director) return [];
    const blocked = blockedClientNames();
    return [...new Set([
      ...(Array.isArray(row.clips) ? row.clips.filter(c => c.type === 'video').map(c => c.mediaIndex) : []),
      ...(row.cfg && /^\d+$/.test(String(row.cfg.video)) ? [Number(row.cfg.video)] : [])
    ])].filter(ix => b.videos()[ix] && !b.videos()[ix].isClone && !blocked.has(baseName(b.videos()[ix])));
  }

  async function prepareCharla(i, row, ix, plan, log) {
    const b = bridge();
    const v = b.videos()[ix];
    const full = Number(v?.duration) || 0;
    const cacheKey = `${v?.name}|${full.toFixed(1)}`;
    let chunks = row.charla?.key === cacheKey ? row.charla.chunks : null;
    if (!chunks) {
      log?.('🎙 Transcribiendo lo que se dice en el video…');
      const blob = await fetch(v.url).then(r => r.blob());
      const { res } = await b.fetch(`/api/agency/admin/fabrica/transcribe?duration=${full.toFixed(2)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) return { ok: false, reason: data.error || `Transcripción: error ${res.status}` };
      if (!data.speech || !data.chunks?.length) return { ok: false, reason: 'En el video no se escucha a nadie hablando' };
      chunks = data.chunks;
      row.charla = { key: cacheKey, chunks };
    }
    const total = Math.min(full - 0.3, 90);
    row.clips = [{ type: 'video', mediaIndex: ix, trimStart: 0, trimEnd: Number(total.toFixed(2)), transition: 'none', sfx: 'none' }];
    // El gancho como título arriba hasta que termina la primera idea (3,5 a 5 s)
    const hookEnd = clamp((chunks.find(c => c.end >= 3.5)?.end) || 4, 3.5, 5);
    const ctaStart = Math.max(hookEnd + 2, total - 4);
    const design = {
      dyn: [{ id: `ch-cta-${i}`, kind: 'cta', emoji: '💬', text: `Comentá «${plan.keyword}»`, start: ctaStart, dur: total - ctaStart, inAnim: 'bounce-up', outAnim: 'fade-slide', align: 'center', zone: 7, variant: 0, skin: 'btn-ig', tilt: 0, rain: false, scale: 1.35, maxTextW: 260 }],
      fx: [],
      stickers: [{ id: `ch-tap-${i}`, motionPreset: 'tap-finger', emoji: '👆', x: 0.72, y: 0.83, scale: 0.6, start: ctaStart + 0.5, duration: total - ctaStart - 0.5, transition: 'pop', autoDirector: true }],
      sfx: [{ id: `ch-sfx-${i}`, preset: 'pop', time: ctaStart, auto: true, autoDirector: true }]
    };
    row.directorPlan = { style: 'charla', editable: true, hookSource: row.hook || '', chunks, hook: shortLine(row.hook || '', 16), hookEnd, keyword: plan.keyword, total: Number(total.toFixed(2)), beats: [{ kind: 'charla', start: 0, dur: total }], design };
    row.cfg = {
      ...(row.cfg || {}), director: true, interleaveTemplate: false, speed: 1,
      // El diseño manual (capas KS y widgets que no generó la máquina) se respeta
      dynamicFx: (row.cfg?.dynamicFx || []).filter(f => f && !f.auto && !f.autoDirector),
      ksElements: (row.cfg?.ksElements || []).filter(e => e && !e.auto && !e.autoDirector),
      beats: design.dyn, beatsOn: true,
      stickers: [...(row.cfg?.stickers || []).filter(s => !s.auto && !s.autoDirector), ...design.stickers],
      extraTexts: (row.cfg?.extraTexts || []).filter(x => !x.autoRevealStage),
      customSfx: [...(row.cfg?.customSfx || []).filter(s => !s.auto && !s.autoFx && !s.autoDirector), ...design.sfx]
    };
    delete row.cfg.durationMode;
    try { window.KSLayer?.autoAccents?.(row, total); } catch (_) {} // textos y botones KS automáticos
    b.refresh(i);
    return { ok: true, total: row.directorPlan.total, style: 'charla' };
  }

  /** Subtítulos tipo karaoke: el trozo actual aparece palabra por palabra en el centro. */
  function drawCharla(ctx, plan, t, W, H, opts) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    const row = opts.row || {};
    const hov = overrideOf(row, 'hook');
    const sov = overrideOf(row, 'subtitle');
    if (plan.hook && t < plan.hookEnd) {
      const a = Math.min(clamp(t / 0.25, 0, 1), clamp((plan.hookEnd - t) / 0.3, 0, 1));
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(W / 2 + hov.dx, H * 0.075 + hov.dy);
      ctx.scale(hov.scale, hov.scale);
      ctx.translate(-W / 2, -H * 0.075);
      ctx.font = `800 ${W * 0.052}px ${FONT}`;
      const lines = wrap(ctx, hookTextOf(row, plan, plan.hook), W * 0.8);
      const lw = Math.max(...lines.map(l => ctx.measureText(l).width));
      registerBox(opts, 'hook', { x: W / 2 - lw / 2, y: H * 0.075, w: lw, h: lines.length * W * 0.064 }, { x: W / 2, y: H * 0.075 }, hov);
      lines.forEach((ln, k) => {
        const y = H * 0.075 + k * W * 0.064;
        ctx.lineWidth = W * 0.012; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.strokeText(ln, W / 2, y);
        ctx.fillStyle = '#fff'; ctx.fillText(ln, W / 2, y);
      });
      ctx.restore();
    }
    const subsOn = window.StudioAudio?.subtitlesOn?.() !== false;
    const c = subsOn && plan.chunks.find(x => t >= x.start && t < x.end + 0.12);
    if (c) {
      ctx.translate(W / 2 + sov.dx, H * 0.55 + sov.dy);
      ctx.scale(sov.scale, sov.scale);
      ctx.translate(-W / 2, -H * 0.55);
      const ws = words(c.text);
      const step = Math.max(0.08, (c.end - c.start) / ws.length);
      const shown = ws.filter((_, k) => t >= c.start + k * step * 0.85);
      ctx.globalAlpha = 1;
      ctx.font = `800 ${W * 0.062}px ${FONT}`;
      const lines = wrap(ctx, shown.join(' '), W * 0.78);
      registerBox(opts, 'subtitle', { x: W * 0.11, y: H * 0.55, w: W * 0.78, h: Math.max(1, lines.length) * W * 0.076 }, { x: W / 2, y: H * 0.55 }, sov);
      lines.forEach((ln, k) => {
        const y = H * 0.55 + k * W * 0.076;
        ctx.lineWidth = W * 0.014; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(ln, W / 2, y);
        ctx.fillStyle = '#fff'; ctx.fillText(ln, W / 2, y);
      });
      // La última palabra dicha, resaltada con el color de acento
      const last = shown[shown.length - 1];
      if (last && lines.length) {
        const ln = lines[lines.length - 1];
        const lw = ctx.measureText(ln).width;
        const before = ctx.measureText(ln.slice(0, ln.length - last.length)).width;
        const y = H * 0.55 + (lines.length - 1) * W * 0.076;
        ctx.textAlign = 'left';
        ctx.fillStyle = opts.accent || '#ffd84d';
        ctx.fillText(last, W / 2 - lw / 2 + before, y);
      }
    }
    ctx.restore();
  }

  /* ---------- Estilo Avatar (regla de la AI Video Factory) ----------
   * Un video de avatar de ~10 s trae 3 frases distintas de ~3 s separadas por pausas. Se corta en esas pausas y
   * cada frase va en su lugar: avatar → apoyo (Pexels/Pixabay/cliente) → avatar → apoyo … hasta cerrar la idea.
   * Con el avatar en pantalla nada va arriba (la cara): subtítulos y textos van de la mitad para abajo. */
  let avatarMediaCache = null;
  const isAvatarItem = it => Boolean(it && (it.category === 'avatar' || it.groupId === 'folder_avatar' || it.isAvatarHook));

  /** Clips de la carpeta Avatar del cliente (se piden una vez por cliente). */
  async function loadAvatarMedia(id) {
    if (!id) return [];
    // Sale del material fresco del cliente (sin papelera): antes quedaba fijo toda la sesión
    avatarMediaCache = (await fetchClientMedia(id)).filter(x => x.kind === 'video' && isAvatarItem(x));
    avatarMediaCache.clientId = id;
    return avatarMediaCache;
  }

  /** Clips sueltos del avatar y de MI clon (el «pie» del estilo asistente). */
  let cueMediaCache = null;
  const isCloneItem = it => Boolean(it && (it.category === 'mi_clon' || it.groupId === 'folder_mi_clon' || it.isCloneVideo) && it.cloneType !== 'complete');
  async function listCueMedia(id) {
    cueMediaCache = (await fetchClientMedia(id)).filter(x => x.kind === 'video' && (isAvatarItem(x) || isCloneItem(x)));
    cueMediaCache.clientId = id;
    return cueMediaCache;
  }
  const assistantCtx = () => ({ bridge: bridge(), listMedia: listCueMedia, blobFrom, gatherVideos, ownVideoIndexes });

  /** ¿El cliente tiene clon digital listo (3+ frases sueltas)? */
  async function hasAvatarClone() {
    const id = bridge()?.clientId?.();
    const items = await loadAvatarMedia(id).catch(() => []);
    if (new Set(items.filter(x => x.avatarPhrase).map(x => String(x.avatarPhrase).trim().toLowerCase())).size >= 3) return true;
    // MI clon también cuenta: con 3+ frases sueltas el director ya puede armar videos con el clon
    const clone = id ? await listCueMedia(id).catch(() => []) : [];
    return new Set(clone.filter(x => isCloneItem(x) && x.clonePhrase && !String(x.clonePhrase).includes(' | ')).map(x => String(x.clonePhrase).trim().toLowerCase())).size >= 3;
  }

  async function avatarVideoIndexes(row, log) {
    const b = bridge();
    const AA = window.AvatarAutopilot;
    const own = ownVideoIndexes(row).filter(ix => AA.isAvatarVideo(b.videos()[ix]));
    if (own.length) return own.slice(0, 3);
    const id = b.clientId?.();
    if (!id) return [];
    await loadAvatarMedia(id);
    // Clon digital: 3 frases sueltas de videos distintos, las menos usadas (cada reel sale con otra combinación)
    const usesKey = `ks-avatar-uses:${id}`;
    let uses = {};
    try { uses = JSON.parse(localStorage.getItem(usesKey) || '{}') || {}; } catch { uses = {}; }
    // Solo frases que encajan con ESTE guion: el avatar nunca abre prometiendo un tema que el reel no explica
    const guion = AA.guionContext ? AA.guionContext(row) : null;
    let group = AA.pickAvatarPhraseClips(avatarMediaCache, { uses, sessionUsed: used.client, guion, retention: window.__ksAvatarRetention || null });
    if (Array.isArray(group) && !group.length && guion) {
      log?.('🧑 Ninguna frase del avatar encaja con este guion: no se usa el avatar en este reel');
      return [];
    }
    if (!group?.length) {
      // Sin clips cortados: un video entero distinto por reel mientras haya, y solo si TODO lo que dice encaja
      const fitsAll = x => {
        const said = String(x.avatarHook || x.avatarPhrase || '').split(/\s*\|\s*/).filter(Boolean);
        return !guion || !AA.avatarPhraseFit || (said.length > 0 && said.every(p => AA.avatarPhraseFit(p, guion).fits));
      };
      const pool = avatarMediaCache.filter(fitsAll);
      const it = pool.find(x => !used.client.has(x.url)) || pool[0];
      group = it ? [it] : [];
      if (!group.length && avatarMediaCache.length) log?.('🧑 Ningún video del avatar encaja con este guion: no se usa el avatar en este reel');
    }
    if (!group.length) return [];
    log?.(`🧑 Clon del cliente dice: ${group.map(x => `"${x.avatarPhrase || x.avatarHook || x.filename || 'video'}"`).join(' → ')}`);
    const files = [];
    for (const x of group) {
      const blob = await blobFrom(x.url, '/api/agency/admin/media-proxy');
      used.client.add(x.url);
      files.push(new File([blob], `avatar-${String(x.filename || 'cliente.mp4').replace(/^avatar-/i, '')}`, { type: 'video/mp4' }));
    }
    const ixs = await b.addVideos(files);
    // Los usos se cuentan recién cuando los clips entraron al reel
    group.forEach(x => { uses[x.url] = (Number(uses[x.url]) || 0) + 1; });
    try { localStorage.setItem(usesKey, JSON.stringify(uses)); } catch {}
    ixs.forEach((ix, k) => {
      const v = b.videos()[ix];
      if (!v) return;
      v.isAvatar = true;
      if (group[k]?.avatarPhrase) { v.singlePhrase = true; v.avatarPhrase = group[k].avatarPhrase; }
    });
    return ixs;
  }

  async function prepareAvatar(i, row, plan, log) {
    const b = bridge();
    const AA = window.AvatarAutopilot;
    if (!AA) return { ok: false, reason: 'Falta el módulo Auto-avatar' };
    const avIdx = await avatarVideoIndexes(row, log);
    if (!avIdx.length) {
      return { ok: false, reason: avatarMediaCache?.length
        ? 'Ninguna frase del avatar encaja con este guion (para no decir algo de otro tema)'
        : 'No hay videos de avatar (carpeta Avatar del cliente)' };
    }
    log?.('✂️ Cortando las 3 frases de cada avatar en sus pausas…');
    const avatarSegs = [];
    for (const ix of avIdx) {
      (await AA.phraseSegmentsFor(b.videos()[ix])).forEach((sg, k) => avatarSegs.push({ mediaIndex: ix, start: sg.start, end: sg.end, phrase: k }));
    }
    // Apoyo: máx. 4 reproductores de video en total al grabar (del 5.º en adelante salen en negro)
    const maxFill = Math.max(1, 4 - avIdx.length);
    let fillIdx = ownVideoIndexes(row).filter(ix => !avIdx.includes(ix) && !AA.isAvatarVideo(b.videos()[ix]));
    if (!fillIdx.length) fillIdx = await gatherVideos(i, Math.min(maxFill, avatarSegs.length), log, { ignoreOwn: true }).catch(() => []);
    delete row.__fromStock;
    const fillers = fillIdx.filter(ix => !avIdx.includes(ix)).slice(0, maxFill)
      .map(ix => ({ type: 'video', mediaIndex: ix, duration: (d => Math.max(Math.min(d, 0.8), d - 0.4))(Number(b.videos()[ix]?.duration) || 3) }));
    const clips = AA.buildInterleavedClips({ avatarSegs, fillers });

    // Subtítulos de lo que dice el avatar (opcional: si la transcripción falla, el reel sale igual)
    const subs = {};
    for (const ix of avIdx) {
      const v = b.videos()[ix];
      try {
        const blob = await fetch(v.url).then(r => r.blob());
        const { res } = await b.fetch(`/api/agency/admin/fabrica/transcribe?duration=${(Number(v.duration) || 10).toFixed(2)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success && data.chunks?.length) subs[ix] = data.chunks;
      } catch (_) {}
      if (!subs[ix] && v?.avatarPhrase) {
        // Sin transcripción: la frase guardada del clip, repartida en tramos de 3 palabras
        const words = String(v.avatarPhrase).split(/\s+/).filter(Boolean);
        const d = Number(v.duration) || 3;
        const groups = [];
        for (let k = 0; k < words.length; k += 3) groups.push(words.slice(k, k + 3).join(' '));
        subs[ix] = groups.map((text, k) => ({ start: +(k * d / groups.length).toFixed(2), end: +((k + 1) * d / groups.length).toFixed(2), text }));
      }
    }

    // Textos del apoyo: las frases del guion en orden y el cierre (regalo / descripción / pregunta) en el último
    const screens = plan.beats.filter(x => x.kind === 'screen');
    const closing = [...plan.beats].reverse().find(x => !['hook', 'screen'].includes(x.kind)) || null;
    const nBroll = clips.filter(c => !c.avatar).length;
    let t = 0, j = 0;
    const beats = clips.map(c => {
      const dur = c.type === 'image' ? Number(c.duration) || 2.5 : c.trimEnd - c.trimStart;
      const beat = { kind: c.avatar ? 'avatar' : 'broll', start: Number(t.toFixed(2)), dur: Number(dur.toFixed(2)), src: Number(c.trimStart) || 0, mediaIndex: c.mediaIndex, text: '', sub: '' };
      if (!c.avatar) {
        const src = j === nBroll - 1 && closing ? closing : screens[j];
        beat.text = src?.text || '';
        beat.sub = src?.sub || '';
        j++;
      }
      t += dur;
      return beat;
    });
    row.clips = clips;
    row.avatarMode = true;
    row.directorPlan = { style: 'avatar', editable: true, hookSource: row.hook || '', keyword: plan.keyword, beats, subs, total: Number(t.toFixed(2)) };
    row.cfg = {
      ...(row.cfg || {}), director: true, interleaveTemplate: false, speed: 1,
      dynamicFx: (row.cfg?.dynamicFx || []).filter(f => f && !f.auto && !f.autoDirector),
      ksElements: (row.cfg?.ksElements || []).filter(e => e && !e.auto && !e.autoDirector),
      stickers: (row.cfg?.stickers || []).filter(st => !st.auto && !st.autoDirector),
      extraTexts: (row.cfg?.extraTexts || []).filter(x => !x.autoRevealStage),
      customSfx: (row.cfg?.customSfx || []).filter(x => !x.auto && !x.autoFx && !x.autoDirector)
    };
    delete row.cfg.durationMode;
    delete row.cfg.layoutSig;
    b.refresh(i);
    return { ok: true, total: row.directorPlan.total, style: 'avatar' };
  }

  /** Textos del estilo Avatar: siempre debajo de la cara (desde el 64 % del alto). */
  function drawAvatar(ctx, plan, t, W, H, opts) {
    const beat = plan.beats.find(x => t >= x.start && t < x.start + x.dur) || plan.beats[plan.beats.length - 1];
    if (!beat) return;
    let text = beat.text, sub = beat.sub;
    if (beat.kind === 'avatar') {
      const subsOn = window.StudioAudio?.subtitlesOn?.() !== false;
      const srcT = beat.src + (t - beat.start);
      const c = subsOn && (plan.subs?.[beat.mediaIndex] || []).find(x => srcT >= x.start && srcT < x.end + 0.12);
      text = c ? c.text : '';
      sub = '';
    }
    if (!text) return;
    const row = opts.row || {};
    const ov = overrideOf(row, 'subtitle');
    const top = plan.style === 'asistente' && beat.kind === 'broll';
    const y0 = top ? H * 0.12 : H * 0.64;
    // Pasado el último tramo el valor da negativo y el canvas lo ignoraría (dejaría el texto a opacidad plena)
    const alpha = Math.max(0, Math.min(1, (t - beat.start) / 0.2, (beat.start + beat.dur - t) / 0.2 + 0.2));
    if (alpha <= 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2 + ov.dx, y0 + ov.dy);
    ctx.scale(ov.scale, ov.scale);
    ctx.translate(-W / 2, -y0);
    ctx.font = `800 ${W * 0.06}px ${FONT}`;
    const lines = wrap(ctx, text, W * 0.8).slice(0, 4);
    const lh = W * 0.074;
    const lw = Math.max(...lines.map(l => ctx.measureText(l).width));
    lines.forEach((ln, k) => {
      ctx.lineWidth = W * 0.014; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(ln, W / 2, y0 + k * lh);
      ctx.fillStyle = '#fff'; ctx.fillText(ln, W / 2, y0 + k * lh);
    });
    let h = lines.length * lh;
    if (sub) {
      ctx.font = `700 ${W * 0.042}px ${FONT}`;
      ctx.lineWidth = W * 0.01; ctx.strokeText(sub, W / 2, y0 + h + 6);
      ctx.fillStyle = opts.accent || '#ffd84d'; ctx.fillText(sub, W / 2, y0 + h + 6);
      h += W * 0.06;
    }
    registerBox(opts, 'subtitle', { x: W / 2 - lw / 2, y: y0, w: lw, h }, { x: W / 2, y: y0 }, ov);
    ctx.restore();
  }

  async function prepare(i, { log } = {}) {
    const b = bridge();
    const row = b?.row(i);
    if (!row) return { ok: false, reason: 'No existe el reel' };
    const plan = planFor(row);
    if (!row.cfg?.reelLength && window.__reelsDirectorLength) row.cfg = { ...(row.cfg || {}), reelLength: window.__reelsDirectorLength() };
    // Estilo: «charla» si el reel tiene UN video propio de alguien hablando (como el ejemplo de referencia);
    // si no se escucha a nadie, sigue con el estilo de tarjetas sobre B-roll.
    const style = row.cfg?.directorStyle || 'auto';
    // Material del cliente al día ANTES de mirar los videos propios (para descartar los usados o en la papelera)
    await fetchClientMedia(b.clientId?.()).catch(() => []);
    const own = ownVideoIndexes(row);
    // Avatar: si el reel ya trae un video de avatar (o se eligió el estilo), sus 3 frases se intercalan con apoyo.
    const ownAvatar = own.some(ix => window.AvatarAutopilot?.isAvatarVideo(b.videos()[ix]));
    // Clon digital: sin video propio, uno de cada dos reels sale con el avatar (frases distintas cada vez)
    const cloneTurn = style === 'auto' && !own.length && row.avatarMode !== false && i % 2 === 0 && await hasAvatarClone();
    // Avatar + asistente: el avatar/clon abre y cierra, la asistente (voz gratis) explica sobre el apoyo
    const useAssistant = window.AssistantDirector && (style === 'asistente' || (style === 'auto' && (row.cfg?.lastDirectorStyle === 'asistente' || (!ownAvatar && (row.avatarMode || cloneTurn)))));
    if (useAssistant) {
      const r = await window.AssistantDirector.prepare(i, row, plan, log, assistantCtx()).catch(err => ({ ok: false, reason: err.message }));
      if (r.ok || style === 'asistente') return r;
      log?.(`${r.reason} → sigo con Avatar + apoyo`);
    }
    if (style === 'avatar' || (style === 'auto' && (ownAvatar || row.avatarMode || cloneTurn))) {
      const r = await prepareAvatar(i, row, plan, log).catch(err => ({ ok: false, reason: err.message }));
      if (r.ok || style === 'avatar') return r;
      log?.(`${r.reason} → sigo con el estilo normal`);
    }
    if (style === 'charla' || (style === 'auto' && own.length === 1 && Number(b.videos()[own[0]]?.duration) >= 8)) {
      if (own.length) {
        const r = await prepareCharla(i, row, own[0], plan, log).catch(err => ({ ok: false, reason: err.message }));
        if (r.ok || style === 'charla') return r;
        log?.(`${r.reason} → estilo tarjetas`);
      } else if (style === 'charla') {
        return { ok: false, reason: 'El estilo Charla necesita un video del cliente hablando a cámara' };
      }
    }
    // Si no es Charla y PremiumProducer está disponible (y no fue desactivado), delegar al Modo Producción Audiovisual Premium
    if (style !== 'charla' && own.length !== 1 && window.PremiumProducer && row.cfg?.premiumMode !== false) {
      return window.PremiumProducer.prepareReel(i, { log, usePixabay: Boolean(b?.directorMode?.()) });
    }
    if (style !== 'charla' && window.PremiumProducer && row.cfg?.premiumMode !== false) {
      // Si hay 1 video propio, solo usar Charla si tiene voz hablada; si no, PremiumProducer lo dirige
      const r = await prepareCharla(i, row, own[0], plan, log).catch(err => ({ ok: false, reason: err.message }));
      if (r.ok) return r;
      log?.(`${r.reason} → Producción Premium`);
      return window.PremiumProducer.prepareReel(i, { log, usePixabay: Boolean(b?.directorMode?.()) });
    }
    // Máx. 4 clips por reel: al grabar, el navegador deja de decodificar a partir del 5.º reproductor
    // (las escenas salían en negro). Cada clip cubre varias frases; los textos van por su cuenta.
    const MAX_CLIPS = 4;
    // Sin material (sin videos del cliente ni Pixabay) igual sale el reel dirigido sobre fondo liso:
    // antes volvía a la plantilla vieja, con todas sus capas encimadas.
    // Solo buscar en Pixabay si el usuario activó explícitamente el modo Director.
    const vids = b?.directorMode?.()
      ? await gatherVideos(i, Math.min(MAX_CLIPS, plan.beats.length), log).catch(() => [])
      : own.slice(0, MAX_CLIPS);
    if (!vids.length) log?.('Sin material: se arma sobre fondo liso');

    let t = 0;
    plan.beats.forEach(beat => { beat.start = Number(t.toFixed(2)); t += beat.dur; });
    const total = Number(t.toFixed(2));

    // Reparto: cada video toma frases enteras mientras le alcance la duración; el objetivo es
    // repartir parejo entre los videos disponibles.
    const clips = [];
    const target = total / Math.min(vids.length, MAX_CLIPS);
    // En videos del cliente se respeta el tramo que ya estaba elegido (p. ej. el mejor tramo según Gemini)
    const ownStart = new Map((row.clips || []).filter(c => c.type === 'video').map(c => [c.mediaIndex, Number(c.trimStart) || 0]));
    let k = 0;
    for (let v = 0; v < vids.length && k < plan.beats.length; v++) {
      const ix = vids[v];
      const vDur = Number(b.videos()[ix]?.duration) || 6;
      // Stock: se entra ya en movimiento (los videos suelen arrancar con un segundo quieto); punto variable por reel
      const stockSkip = row.__fromStock && vDur > 6 ? Math.round((0.3 + Math.min(1.6, vDur * 0.2) * ((seedOf(`${row.id || ''}|${ix}`) % 100) / 100)) * 100) / 100 : 0;
      const from = ownStart.get(ix) || stockSkip;
      // Margen de 0,4 s: el archivo termina unas décimas antes de su duración y el final salía en negro
      const full = Math.max(1, (Number(b.videos()[ix]?.duration) || 6) - from - 0.4);
      const isLast = v === vids.length - 1;
      let dur = 0;
      while (k < plan.beats.length) {
        const next = plan.beats[k].dur;
        // Ritmo: el primer video cubre solo el gancho, así el primer corte llega enseguida
        if (dur > 0 && (dur + next > full - 0.05 || (!isLast && dur >= target - 0.5) || (v === 0 && vids.length > 1))) break;
        dur += next; k++;
      }
      clips.push({ type: 'video', mediaIndex: ix, trimStart: Number(from.toFixed(2)), trimEnd: Number((from + Math.min(full, dur)).toFixed(2)), transition: 'none', sfx: 'none' });
    }
    // Si faltaron frases (videos cortos), se reparte lo que queda en otra pasada por los mismos videos
    while (k < plan.beats.length && clips.length < 8) {
      const ix = b.cloneVideo(vids[clips.length % vids.length]);
      const full = Math.max(1, (Number(b.videos()[ix]?.duration) || 6) - 0.4);
      let dur = 0;
      while (k < plan.beats.length && (dur === 0 || dur + plan.beats[k].dur <= full - 0.05)) { dur += plan.beats[k].dur; k++; }
      clips.push({ type: 'video', mediaIndex: ix, trimStart: 0, trimEnd: Number(Math.min(full, dur).toFixed(2)), transition: 'none', sfx: 'none' });
    }
    t = clips.length ? clips.reduce((a, c) => a + (c.trimEnd - c.trimStart), 0) : total;

    // Arte con las piezas de la Fábrica (tarjetas, widgets 3D, stickers, sonidos, transiciones)
    const design = window.DirectorDesign?.build(row, plan, i) || null;
    if (design) clips.forEach((c, n) => { if (n > 0) { c.transition = design.transitions[n % design.transitions.length]; c.sfx = 'auto'; } });

    row.clips = clips;
    row.directorPlan = { hookSource: row.hook || '', beats: plan.beats, keyword: plan.keyword, total: Number(t.toFixed(2)), design, editable: true, fromStock: Boolean(row.__fromStock) };
    delete row.__fromStock;
    row.cfg = {
      ...(row.cfg || {}),
      director: true,
      interleaveTemplate: false,
      // Todo lo que agrega el Director queda en las capas del editor: se puede mover, agrandar y editar
      // Diseño manual respetado: si ya hay widgets manuales, el Director no suma los suyos (no se enciman)
      dynamicFx: (() => { const man = (row.cfg?.dynamicFx || []).filter(f => f && !f.auto && !f.autoDirector); return man.length ? man : (design?.fx || []); })(),
      stickers: [...(row.cfg?.stickers || []).filter(s => !s.auto && !s.autoDirector), ...(design?.stickers || [])],
      beats: [{ id: `dir-hook-${i}`, kind: 'opener', emoji: '🔥', text: plan.beats[0].text, start: 0.1, dur: Math.max(1, plan.beats[0].dur - 0.15),
        inAnim: 'zoom-punch', outAnim: 'fade-slide', align: 'left-in', zone: 1, variant: 0, skin: 'rounded', tilt: 0, rain: false, scale: 1.55, maxTextW: 230 },
        ...(design?.dyn || [])],
      beatsOn: true,
      extraTexts: (row.cfg?.extraTexts || []).filter(x => !x.autoRevealStage),
      // Sonidos de cada mensaje: los dispara la Fábrica en vivo y en la exportación
      customSfx: [...(row.cfg?.customSfx || []).filter(s => !s.auto && !s.autoFx && !s.autoDirector), ...(design?.sfx || [])],
      ksElements: (row.cfg?.ksElements || []).filter(e => e && !e.auto && !e.autoDirector),
      speed: 1
    };
    delete row.cfg.durationMode;
    if (!clips.length) row.cfg.duration = Number(total.toFixed(2)); // sin clips la duración sale de la configuración
    b.autoMusic?.(row.topicId || row.topic || '');
    try { window.KSLayer?.autoAccents?.(row, total); } catch (_) {} // textos y botones KS automáticos
    b.refresh(i);
    return { ok: true, total: row.directorPlan.total };
  }

  /* ---------- 3. Dibujo ---------- */

  function wrap(ctx, text, maxW) {
    const out = [];
    let line = '';
    for (const w of words(text)) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width > maxW && line) { out.push(line); line = w; } else line = next;
    }
    if (line) out.push(line);
    return out;
  }

  function box(ctx, x, y, w, h, r, fill) {
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  /** Texto en caja: palabras del «destacado» en color de acento. Devuelve el alto usado. */
  let lastTextBox = null;
  // Caja de selección de una pieza del Director (misma transformación que su dibujo: mover + escalar)
  function registerBox(opts, key, rect, anchor, ov) {
    if (!opts?.hitBoxes || !rect) return;
    const s = ov.scale;
    opts.hitBoxes[key] = {
      x: anchor.x + (rect.x - anchor.x) * s + ov.dx - 6,
      y: anchor.y + (rect.y - anchor.y) * s + ov.dy - 6,
      w: rect.w * s + 12,
      h: rect.h * s + 12
    };
  }
  const overrideOf = (row, key) => {
    const o = row?.cfg?.layoutOverrides?.[key] || {};
    return { dx: Number(o.dx) || 0, dy: Number(o.dy) || 0, scale: Math.max(0.5, Math.min(2.3, Number(o.scale) || 1)) };
  };
  // Si la persona cambió el gancho después de armar el reel, se muestra su texto nuevo
  const hookTextOf = (row, plan, fallback) => (plan.hookSource !== undefined && row.hook && row.hook !== plan.hookSource ? row.hook : fallback);

  function textBox(ctx, text, { W, y, size, weight = 800, fg = '#fff', bg = 'rgba(8,10,18,0.78)', accent = '#ffd84d', highlight = '', align = 'left', maxHeight = 0 }) {
    let curSize = size;
    let padX = curSize * 0.62, padY = curSize * 0.5;
    const left = W * 0.06;
    let maxW = W * 0.82 - padX * 2;
    ctx.font = `${weight} ${curSize}px ${FONT}`;
    let lines = wrap(ctx, text, maxW);
    if (maxHeight > 0) {
      for (let k = 0; k < 6 && lines.length * curSize * 1.22 + padY * 2 > maxHeight && curSize > W * 0.048; k++) {
        curSize *= 0.9;
        padX = curSize * 0.62;
        padY = curSize * 0.5;
        maxW = W * 0.82 - padX * 2;
        ctx.font = `${weight} ${curSize}px ${FONT}`;
        lines = wrap(ctx, text, maxW);
      }
    }
    const lh = curSize * 1.22;
    const wMax = Math.max(...lines.map(l => ctx.measureText(l).width));
    const bw = wMax + padX * 2, bh = lines.length * lh + padY * 2;
    const bx = align === 'center' ? (W - bw) / 2 : left;
    lastTextBox = { x: bx, y, w: bw, h: bh };
    box(ctx, bx, y, bw, bh, curSize * 0.45, bg);
    const hl = new Set(words(highlight).map(w => w.toLowerCase().replace(/[^\p{L}\d]/gu, '')).filter(w => w.length > 2));
    ctx.textBaseline = 'top';
    lines.forEach((ln, li) => {
      let x = bx + padX;
      for (const w of ln.split(' ')) {
        ctx.fillStyle = hl.has(w.toLowerCase().replace(/[^\p{L}\d]/gu, '')) ? accent : fg;
        ctx.fillText(w, x, y + padY + li * lh + curSize * 0.06);
        x += ctx.measureText(`${w} `).width;
      }
    });
    return bh;
  }

  function draw(ctx, row, t, W, H, opts = {}) {
    const plan = row?.directorPlan;
    if (!plan?.beats?.length) return;
    if (plan.style === 'avatar' || plan.style === 'asistente') {
      drawAvatar(ctx, plan, t, W, H, { ...opts, row });
      return;
    }
    if (plan.style === 'charla') {
      drawCharla(ctx, plan, t, W, H, { ...opts, row });
      if (!plan.editable && window.DirectorDesign) window.DirectorDesign.draw(ctx, row, t, W, H, opts);
      return;
    }
    if (plan.editable) {
      if (plan.premium && plan.beats[0]?.kind === 'hook' && t < plan.beats[0].dur) {
        drawPremiumHook(ctx, row, plan, t, W, H, opts);
      }
      const wmStart = Number.isFinite(Number(row.cfg?.watermarkStart)) ? Number(row.cfg.watermarkStart) : 0;
      const wmDur = Number(row.cfg?.watermarkDuration) > 0 ? Number(row.cfg.watermarkDuration) : Infinity;
      if (opts.handle && !row.cfg?.hideWatermark && t >= wmStart && t <= wmStart + wmDur) {
        ctx.save();
        ctx.globalAlpha = 0.78;
        ctx.font = `700 ${W * 0.028}px ${FONT}`;
        ctx.fillStyle = '#fff';
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 6;
        ctx.fillText(opts.handle.startsWith('@') ? opts.handle : `@${opts.handle}`, W * 0.06, H * 0.068);
        ctx.restore();
      }
      return; // tarjetas, widgets y stickers los dibuja el editor (capas movibles)
    }
    const beat = plan.beats.find(b => t >= b.start && t < b.start + b.dur) || (t >= plan.total ? plan.beats[plan.beats.length - 1] : null);
    if (!beat) return;
    const local = t - beat.start;
    const inP = clamp(local / 0.22, 0, 1);
    const outP = clamp((beat.start + beat.dur - t) / 0.16, 0, 1);
    const ease = 1 - Math.pow(1 - inP, 3);
    const accent = opts.accent || '#ffd84d';

    ctx.save();
    ctx.textAlign = 'left';
    ctx.shadowColor = 'transparent';
    const firstFrameVisible = beat.kind === 'hook' && beat.start <= 0.01 ? 0.9 : 0; // portada con el gancho
    ctx.globalAlpha = Math.min(Math.max(ease, firstFrameVisible), beat === plan.beats[plan.beats.length - 1] ? 1 : outP);
    ctx.translate(0, (1 - ease) * H * 0.012);
    if (beat.kind === 'hook') {
      // Etiqueta del tema arriba del gancho (píldora de color)
      const badge = String(row.badge || row.pillar || '').toUpperCase().slice(0, 18);
      if (badge) {
        ctx.font = `800 ${W * 0.032}px ${FONT}`;
        const bw = ctx.measureText(badge).width + W * 0.05;
        box(ctx, W * 0.06, H * 0.15 - W * 0.075, bw, W * 0.058, W * 0.029, accent);
        ctx.fillStyle = '#111';
        ctx.textBaseline = 'middle';
        ctx.fillText(badge, W * 0.085, H * 0.15 - W * 0.046);
      }
      const hb = textBox(ctx, beat.text, { W, y: H * 0.15, size: W * 0.08, fg: '#0b0b12', bg: 'rgba(255,255,255,0.96)', accent: '#e11d48', highlight: row.highlight });
      box(ctx, W * 0.06, H * 0.15 + hb - W * 0.012, W * 0.16 * Math.min(1, local / 0.6), W * 0.012, W * 0.006, accent);
    } else if (plan.design && window.DirectorDesign) {
      // tarjetas, widgets 3D y stickers: los dibuja director-design.js (abajo, fuera del save)
    } else if (beat.kind === 'screen') {
      const n = plan.beats.filter(b => b.kind === 'screen').indexOf(beat) + 1;
      const total = plan.beats.filter(b => b.kind === 'screen').length;
      textBox(ctx, beat.text, { W, y: H * 0.52, size: W * 0.07, accent, highlight: row.highlight });
      ctx.font = `700 ${W * 0.03}px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(`${n}/${total}`, W * 0.06, H * 0.52 - W * 0.05);
    } else if (beat.kind === 'gift') {
      const h = textBox(ctx, beat.text, { W, y: H * 0.44, size: W * 0.07, fg: '#111', bg: accent, align: 'center' });
      textBox(ctx, beat.sub, { W, y: H * 0.44 + h + W * 0.03, size: W * 0.056, fg: '#fff', bg: 'rgba(8,10,18,0.85)', align: 'center' });
    } else {
      const h = textBox(ctx, beat.text, { W, y: H * 0.48, size: W * 0.066, align: 'center' });
      const bounce = Math.abs(Math.sin(local * 4)) * H * 0.012;
      ctx.font = `${W * 0.11}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('👇', W * 0.45, H * 0.48 + h + W * 0.04 + bounce);
      ctx.textAlign = 'left';
      ctx.font = `600 ${W * 0.036}px ${FONT}`;
      ctx.fillStyle = '#fff';
      ctx.fillText(beat.sub.replace(/^👇\s*/, ''), W * 0.24, H * 0.48 + h + W * 0.19);
    }
    ctx.restore();
    if (plan.design && window.DirectorDesign) window.DirectorDesign.draw(ctx, row, t, W, H, opts);

    const wmStart = Number.isFinite(Number(row.cfg?.watermarkStart)) ? Number(row.cfg.watermarkStart) : 0;
    const wmDur = Number(row.cfg?.watermarkDuration) > 0 ? Number(row.cfg.watermarkDuration) : Infinity;
    if (opts.handle && !row.cfg?.hideWatermark && t >= wmStart && t <= wmStart + wmDur) {
      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.font = `700 ${W * 0.03}px ${FONT}`;
      ctx.fillStyle = '#fff';
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 6;
      ctx.fillText(opts.handle.startsWith('@') ? opts.handle : `@${opts.handle}`, W * 0.06, H * 0.1);
      ctx.restore();
    }
  }

  /** Dibuja el titular de apertura según el hookLayout elegido para cada arquetipo (sin repetir estética). */
  function drawPremiumHook(ctx, row, plan, t, W, H, opts = {}) {
    const beat0 = plan.beats[0];
    if (!beat0?.text) return;
    const beat = { ...beat0, text: hookTextOf(row, plan, beat0.text) };
    // Movible, escalable y editable como cualquier texto (clave 'hook' del editor)
    const ov = overrideOf(row, 'hook');
    const anchor = { x: W * 0.06, y: H * 0.15 };
    lastTextBox = null;
    const local = Math.max(0, t - beat.start);
    const inP = clamp(local / 0.24, 0, 1);
    const outP = clamp((beat.start + beat.dur - t) / 0.18, 0, 1);
    const ease = 1 - Math.pow(1 - inP, 3);
    const accent = opts.accent || '#ffd84d';
    const layout = plan.hookLayout || 'editorial-poster';
    const badge = String(row.badge || row.pillar || '').toUpperCase().slice(0, 18);

    ctx.save();
    // El gancho se ve desde el primer cuadro (portada y arranque de la grabación): entra con movimiento, no desde transparente
    ctx.globalAlpha = Math.min(Math.max(ease, beat.start <= 0.01 ? 0.9 : 0), outP);
    ctx.translate(ov.dx, ov.dy + (1 - ease) * H * 0.015);
    ctx.translate(anchor.x, anchor.y);
    ctx.scale(ov.scale, ov.scale);
    ctx.translate(-anchor.x, -anchor.y);
    ctx.textAlign = 'left';
    ctx.shadowColor = 'transparent';

    if (layout === 'cinema-band') {
      box(ctx, 0, H * 0.14, W, H * 0.19, 0, 'rgba(8,10,16,0.72)');
      textBox(ctx, beat.text, { W, y: H * 0.155, size: W * 0.072, fg: '#faf7f2', bg: 'rgba(0,0,0,0)', accent, highlight: row.highlight, align: 'center', maxHeight: H * 0.17 });
    } else if (layout === 'split-accent') {
      const hb = textBox(ctx, beat.text, { W, y: H * 0.15, size: W * 0.076, fg: '#ffffff', bg: 'rgba(10,12,18,0.82)', accent, highlight: row.highlight, maxHeight: H * 0.22 });
      box(ctx, W * 0.042, H * 0.15, W * 0.014, hb, 4, accent);
    } else if (layout === 'glass-headline') {
      textBox(ctx, beat.text, { W, y: H * 0.155, size: W * 0.074, fg: '#ffffff', bg: 'rgba(18,22,34,0.68)', accent, highlight: row.highlight, align: 'center', maxHeight: H * 0.22 });
    } else if (layout === 'minimal-authority') {
      if (badge) {
        ctx.font = `800 ${W * 0.028}px ${FONT}`;
        ctx.fillStyle = accent;
        ctx.fillText(badge, W * 0.06, H * 0.125);
      }
      textBox(ctx, beat.text, { W, y: H * 0.155, size: W * 0.074, fg: '#f8fafc', bg: 'rgba(10,14,22,0.88)', accent, highlight: row.highlight, maxHeight: H * 0.22 });
    } else if (layout === 'kinetic-impact') {
      const hb = textBox(ctx, beat.text.toUpperCase(), { W, y: H * 0.15, size: W * 0.078, fg: '#111111', bg: accent, accent: '#ffffff', highlight: row.highlight, maxHeight: H * 0.22 });
      box(ctx, W * 0.06, H * 0.15 + hb + 6, W * 0.22 * Math.min(1, local / 0.45), 6, 3, '#ffffff');
    } else {
      // editorial-poster
      const hb = textBox(ctx, beat.text, { W, y: H * 0.15, size: W * 0.078, fg: '#0b0b12', bg: 'rgba(255,255,255,0.95)', accent: '#e11d48', highlight: row.highlight, maxHeight: H * 0.22 });
      box(ctx, W * 0.06, H * 0.15 + hb - W * 0.01, W * 0.18 * Math.min(1, local / 0.55), W * 0.01, W * 0.005, accent);
    }
    ctx.restore();
    registerBox(opts, 'hook', lastTextBox, anchor, ov);
  }

  /** Saca del reel todo lo que puso el Director (vuelve a la plantilla normal; lo manual se conserva). */
  function undirect(row) {
    if (!row?.cfg) return;
    const c = row.cfg;
    if (Array.isArray(c.beats)) c.beats = c.beats.filter(b => !String(b.id || '').startsWith('dir-') && !String(b.id || '').startsWith('ch-') && !String(b.id || '').startsWith('pm-'));
    if (Array.isArray(c.dynamicFx)) c.dynamicFx = c.dynamicFx.filter(f => !f.auto);
    if (Array.isArray(c.stickers)) c.stickers = c.stickers.filter(s => !s.autoDirector);
    if (Array.isArray(c.customSfx)) c.customSfx = c.customSfx.filter(s => !s.autoDirector);
    if (c.director) { delete c.director; if (!c.beats?.length) delete c.beatsOn; }
    delete c.premiumMode;
    delete c.archetype;
    delete c.hookLayout;
    delete c.subtitleStyle;
    delete row.directorPlan;
    delete row.premiumEvaluation;
    delete row.__dirTried;
  }
  function undirectAll() {
    const b = bridge();
    for (let i = 0; b?.row(i); i++) undirect(b.row(i));
    b?.refresh(0);
  }

  /* ---------- Controles ---------- */
  function bindUi() {
    const tg = document.getElementById('directorModeToggle');
    // Activar el Director: los guiones quedan en su lugar y la AI Video Factory arma cada video (cola + control de calidad)
    if (tg) tg.onchange = () => {
      try { localStorage.setItem('ks-director-mode', tg.checked ? '1' : '0'); } catch {}
      window.__reelsSetDirectorMode?.(tg.checked);
      if (!tg.checked) return undirectAll();
      window.__reelsFactory?.produceRows?.().catch(() => {});
    };
    // Recordar el Director entre recargas: si estaba prendido, los reels ya armados se conservan
    let savedOn = false;
    try { savedOn = localStorage.getItem('ks-director-mode') === '1'; } catch {}
    if (tg && savedOn) {
      tg.checked = true;
      setTimeout(() => window.__reelsSetDirectorMode?.(true), 0);
    }
    // Al abrir con el Director apagado se limpian piezas que hayan quedado de antes en el proyecto guardado
    if (tg && !tg.checked) setTimeout(undirectAll, 800);
    const len = document.getElementById('directorLengthSelect');
    if (len) {
      const saved = localStorage.getItem('ks-director-length');
      if (saved === 'corto' || saved === 'largo') len.value = saved;
      const apply = () => {
        const b = bridge();
        try { localStorage.setItem('ks-director-length', len.value); } catch {}
        for (let i = 0; b?.row(i); i++) {
          const row = b.row(i);
          if (row.cfg?.reelLength !== len.value) { row.cfg = { ...(row.cfg || {}), reelLength: len.value }; delete row.directorPlan; }
        }
        // Los guiones que crea la IA salen con el largo elegido
        const dur = document.getElementById('aiTargetDuration');
        if (dur) dur.value = len.value;
        b?.refresh?.(0);
      };
      len.onchange = apply;
      setTimeout(() => { const dur = document.getElementById('aiTargetDuration'); if (dur) dur.value = len.value; }, 0);
      window.__reelsDirectorLength = () => len.value;
    }
    const sel = document.getElementById('directorStyleSelect');
    if (sel) sel.onchange = () => {
      const b = bridge();
      for (let i = 0; b?.row(i); i++) {
        const row = b.row(i);
        row.cfg = { ...(row.cfg || {}), directorStyle: sel.value };
        delete row.directorPlan; // se vuelve a armar con el estilo nuevo
      }
      b?.refresh(0);
    };
    const btn = document.getElementById('directorPrepareAll');
    if (!btn) return;
    btn.onclick = async () => {
      const b = bridge();
      const st = document.getElementById('factoryStatus');
      const say = m => { if (st) st.textContent = m; };
      btn.disabled = true;
      // Con la AI Video Factory disponible, «armar todos» pasa por su cola (estados, control de calidad, reintentos)
      const F = window.__reelsFactory;
      if (F?.produceRows) {
        window.__reelsSetDirectorMode?.(true);
        const r = await F.produceRows({ force: true }).catch(err => ({ ok: false, reason: err.message }));
        btn.disabled = false;
        if (r?.busy) say('⏳ Ya hay un lote en marcha: esperá a que termine.');
        return;
      }
      // Que la vista previa no arme el mismo reel en paralelo (pedía la voz dos veces y una pisaba a la otra)
      for (let i = 0; b?.row(i); i++) b.row(i).__dirTried = true;
      let ok = 0, n = 0, voiced = 0, charla = 0;
      for (let i = 0; b?.row(i); i++) {
        n++;
        const r = await prepare(i, { log: m => say(`🎬 Reel ${i + 1}: ${m}`) }).catch(err => ({ ok: false, reason: err.message }));
        if (r.ok) ok++; else say(`⚠️ Reel ${i + 1}: ${r.reason}`);
        if (b.row(i)?.voice?.url) voiced++;
        else if (r.style === 'charla') charla++; // habla la persona del video: no lleva voz en off
      }
      btn.disabled = false;
      const missing = n - voiced - charla;
      say(`🎬 Director: ${ok}/${n} reels armados${missing > 0 ? ` · ⚠️ ${missing} sin voz en off (¿VoxStudio o el puente están abiertos?)` : ''}. Revisalos y tocá Exportar.`);
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindUi); else bindUi();

  window.ReelDirector = Object.freeze({
    planFor,
    prepare,
    draw,
    isOn: row => Boolean(row?.cfg?.director && row?.directorPlan?.beats?.length)
  });
})();
