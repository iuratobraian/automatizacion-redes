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
  const isCarouselRow = r => Boolean(r?.cfg?.isCarousel || r?.cfg?.staticCarousel || r?.format === 'carousel' || r?.directorPlan?.isCarousel || r?.directorPlan?.staticCarousel);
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

  /** @returns {{ beats: Array<{kind,text,sub?,dur,variant?,interactionType?,badge?}>, total: number, interaction?: object }} sin tiempos absolutos */
  function planFor(row = {}) {
    const hook = shortLine(row.hook || '¿Te pasa esto?', 16);
    const beats = [{ kind: 'hook', text: hook, dur: clamp(2.2 + words(hook).length * 0.12, 2.8, 3.8) }];
    screensFor(row).forEach(s => beats.push({ kind: 'screen', text: s, dur: clamp(1.2 + words(s).length * 0.3, 2.4, 3.8) }));
    const kw = keywordFor(row);
    const format = formatFor(row);
    const ND = window.NarrativeDirector;
    const hasExplicitInteraction = Boolean(
      row.interaction || row.interactionType || row.commentKeyword || row.question || row.gift ||
      (row.cta && /\?|coment|guard|compart|dm|escrib|mensaje|etiquet|complet|contam|contan|probal|reto|adivin|1 o 2|a o b/i.test(String(row.cta)))
    );
    const interaction = ND?.resolveInteraction && (hasExplicitInteraction || !row.cfg?.directorClose)
      ? ND.resolveInteraction(row, bridge()?.handle?.() || '')
      : null;
    if (row.cfg?.directorClose === 'regalo' || (format === 'regalo' && !interaction?.type) || (interaction?.variant === 'regalo' && row.gift)) {
      const gift = shortLine(row.gift || 'la guía con los pasos', 10);
      const useKw = interaction?.keyword || kw;
      beats.push({ kind: 'gift', text: `🎁 Te regalo ${gift.replace(/^(un|una|el|la)\s+/i, m => m.toLowerCase())}`, sub: `Comentá «${useKw}»`, dur: 3.4, interactionType: 'palabra-clave', badge: interaction?.badge || 'REGALO' });
      beats.push({ kind: 'desc', text: 'La solución completa está en la descripción', sub: '👇 Leela mientras se repite', dur: 3.2 });
    } else if (row.cfg?.directorClose === 'descripcion') {
      beats.push({ kind: 'desc', text: 'La solución completa está en la descripción', sub: '👇 Leela mientras se repite', dur: 3.6 });
    } else if (interaction && ['palabra-clave', 'encuesta', 'guardar', 'etiquetar', 'opinion', 'completar', 'experiencia', 'reto', 'dm', 'adivinar'].includes(interaction.type)) {
      beats.push({
        kind: 'close',
        variant: interaction.variant || (interaction.type === 'guardar' ? 'guardar' : 'pregunta'),
        interactionType: interaction.type,
        badge: interaction.badge || '',
        text: shortLine(interaction.text, 14),
        sub: shortLine(interaction.sub || '', 12),
        dur: interaction.type === 'guardar' ? 3.4 : 3.8
      });
    } else if (format === 'descripcion') {
      beats.push({ kind: 'desc', text: 'La solución completa está en la descripción', sub: '👇 Leela mientras se repite', dur: 3.6 });
    } else if (format === 'pregunta') {
      beats.push({ kind: 'close', variant: 'pregunta', text: shortLine(row.question || '¿Vos qué opinás?', 12), sub: '💬 Te leo en comentarios', dur: 3.8 });
    } else if (format === 'guardar') {
      beats.push({ kind: 'close', variant: 'guardar', text: 'Guardalo para cuando lo necesites', sub: 'Y mandáselo a quien le sirva', dur: 3.4 });
    } else {
      beats.push({ kind: 'close', variant: 'seguir', text: 'Seguime para más', sub: '', dur: 3.4 });
    }
    return { beats, total: beats.reduce((a, b) => a + b.dur, 0), keyword: interaction?.keyword || kw, format, typeCode: typeCodeOf(row), interaction: interaction || null };
  }

  /** Enriquece row.directorPlan con el contrato único NarrativePlan y renderReady. */
  function attachNarrativePlan(row, { style = '', beats = [], total = 0, wordTimings = [], hasOwnVideo = false } = {}) {
    if (!row?.directorPlan) return;
    const ND = window.NarrativeDirector;
    if (ND?.buildNarrativePlan) {
      try {
        const np = ND.buildNarrativePlan(row, {
          style: style || row.directorPlan.style || '',
          beats,
          total,
          wordTimings,
          hasOwnVideo,
          handle: bridge()?.handle?.() || ''
        });
        Object.assign(row.directorPlan, np);
      } catch (_) {}
    }
    row.directorPlan.renderReady = true;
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

  async function apiJson(url, init) {
    const f = bridge()?.fetch;
    if (!f) throw new Error('Fábrica sin servidor');
    const { res } = await (init ? f(url, init) : f(url));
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
    return new Set((clientMediaCache.all || []).filter(x => !x.isAvatarHook && !x.avatarTalkVideo && (isTrashed(x) || isSpent(x) || isFactoryExport(x)))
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
      // Una charla del Avatar ya unida es la persona hablando: no sirve de apoyo
      .filter(x => x.kind === 'video' && !x.isAvatarHook && !x.avatarTalkVideo && x.cloneUnit !== 'palabra' && !isSpent(x) && !isFactoryExport(x) && !used.client.has(x.url))
      // Primero los que nunca se usaron; entre iguales, al azar (antes siempre salía el primero de la lista)
      .map(x => ({ x, k: timesUsed(x) + Math.random() * 0.5 }))
      .sort((a, b) => a.k - b.k)
      .map(o => o.x);
  }

  // Varias búsquedas por reel (cada video sale de una distinta): tema, cada palabra clave y el rubro.
  // Antes todo el reel salía de UNA sola búsqueda y los reels del lote se parecían entre sí.
  function queriesFor(row) {
    const catalog = window.StockNicheCatalog;
    const rawNiche = row.topicId || row.topic || window.__reelsClientTopic || '';
    const catalogQs = catalog?.queriesForReel ? catalog.queriesForReel(rawNiche, row, 6) : [];
    const list = [
      String(row.mediaQuery || '').trim(),
      ...catalogQs,
      ...String(row.keywords || '').split(/[,|]/).map(x => x.trim()),
      queryFor(row)
    ].filter(Boolean).map(q => q.slice(0, 40));
    return list.filter((q, i) => list.findIndex(x => x.toLowerCase() === q.toLowerCase()) === i).slice(0, 6);
  }
  const seedOf = str => { let h = 2166136261; for (const c of String(str || '')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

  function queryFor(row) {
    const q = String(row.mediaQuery || '').trim();
    if (q) return q;
    const kw = String(row.keywords || '').split(/[,|]/)[0]?.trim();
    return kw || String(row.topic || row.topicId || 'small business').replace(/[^\p{L}\s]/gu, ' ').trim().slice(0, 40);
  }

  // Palabras que no sirven para saber si el video "es del tema" (aparecen en cualquier escena)
  const GENERIC = new Set(['person', 'people', 'man', 'woman', 'friends', 'hand', 'hands', 'night', 'day', 'home', 'kitchen', 'phone', 'smartphone', 'looking', 'worried', 'happy', 'sharing', 'party', 'screen', 'monitor', 'desk', 'office', 'room', 'city', 'luxury', 'modern', 'lifestyle', 'close', 'up', 'in', 'on', 'at', 'the', 'a', 'of', 'with', 'and', 'for', 'de', 'la', 'el', 'en', 'con', 'y']);

  // Tags fuera de tema (hospital, frutas, utensilios, yoga, cascadas, golf, TV retro, veleros, medieval, béisbol, algas, flores, hombre sin remera, código, puentes, caminos, pulgar 3D, etc.)
  const OFF_TOPIC_STOCK_RE = /\b(covid|coronavirus|mask|surgical|hospital|doctor|nurse|patient|sick|virus|vaccine|medicine|clinic|surgery|bed|sleeping|baby|toddler|lemon|orange|citrus|fruit|vegetable|spoon|fork|cutlery|kitchenware|yoga|meditat\w*|waterfall|golf|firework\w*|crt|television|retro tv|tv screen|sailboat|marina|yacht|jet ski|elderly|senior portrait|autumn forest|medieval|costume|cosplay|baseball|sports card|vintage card|seaweed|algae|fish|seafood|flower|flowers|floral|bouquet|candle|candles|garden|plant|leaf|leaves|wedding|bride|painting|illustration|drawing|sketch|animal|bird|insect|dog|cat|horse|cartoon|3d|render|green screen|chroma|shirtless|bare chest|towel|mirror|naked|nsfw|bikini|lingerie|nigeria|africa|street market|vendor|headscarf|market stall|thumbs?\s*up|like button|source code|programming|coding|javascript|python|html|css|unity|matrix|hacker|suspension bridge|bridge|highway|dirt road|aerial road|hiking|trail|back of head)\b/i;
  const HEALTH_NICHE_RE = /(salud|health|medic|doctor|clinic|psicol|therap|estet|beauty|skin|spa|mascot|pet|dog|cat)/i;
  const FINANCE_NICHE_RE = /(trading|finanz|dinero|crypto|cripto|bolsa|invers|forex|econom)/i;
  const FINANCE_TAGS_RE = /\b(stock market|stock chart|stock exchange|stocks|candlestick|trading|forex|crypto|cryptocurrency|bitcoin|btc|eth|finance|financial|money|dollar|dollars|cash|currency|economy|economic|investor|investment|wall street|nasdaq|bank|banking|analytics|graph|graphs|chart|charts|portfolio|ticker|broker)\b/i;
  const DESK_TAGS_RE = /\b(laptop|computer|monitor|office|workspace|desk|calculator|notebook|screen)\b/i;
  const DESK_BIZ_RE = /\b(business|work|data|market|chart|finance|money|trade|analysis|trading|plan|strategy|economy|investing|growth|report)\b/i;
  const NATURE_NICHE_RE = /(turismo|travel|viaj|fitness|gym|salud|psicol|gastro|cocina|comida|mascota|pet)/i;
  const isHealthQuery = (q, row) => HEALTH_NICHE_RE.test(`${q || ''} ${row?.topicId || ''} ${row?.topic || ''} ${typeof window !== 'undefined' ? window.__reelsClientTopic || '' : ''}`);
  const isFinanceRow = (q, row) => FINANCE_NICHE_RE.test(`${q || ''} ${row?.topicId || ''} ${row?.topic || ''} ${typeof window !== 'undefined' ? window.__reelsClientTopic || '' : ''}`);
  const isNatureRow = (q, row) => NATURE_NICHE_RE.test(`${q || ''} ${row?.topicId || ''} ${row?.topic || ''} ${typeof window !== 'undefined' ? window.__reelsClientTopic || '' : ''}`);
  const tagHasWord = (tagsLower, word) => {
    const esc = String(word || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return esc ? new RegExp(`\\b${esc}\\b`, 'i').test(tagsLower) : false;
  };

  /** Busca y se queda con videos curados por el agente IA (Pixabay + Pexels, sin repetir ni fuera de tema). */
  async function pixabayVideos(query, need, seed = 0, row = null, kind = 'video', phraseOverride = '') {
    const picked = [];
    // 1) Intentar primero el curador IA local (Pixabay + Pexels + planificación visual por frase + memoria anti-repetición)
    try {
      const clientId = typeof window !== 'undefined' ? String(window.ReelStudio?.state?.clientContext?.id || '') : '';
      const niche = String(row?.topicId || row?.topic || (typeof window !== 'undefined' ? window.__reelsClientTopic || '' : '')).trim();
      const phrase = String(phraseOverride || row?.hook || row?.script || query || '').slice(0, 260);
      const curated = await apiJson('/api/agency/admin/stock/curate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          phrase,
          niche,
          clientId,
          kind,
          need,
          planQuery: Boolean(phraseOverride || row?.hook),
          excludeIds: [...used.pixabay]
        })
      }).catch(() => null);
      if (curated?.success && Array.isArray(curated.items) && curated.items.length) {
        const allowHealthC = isHealthQuery(query, row);
        const allowNatureC = isNatureRow(query, row);
        const financeStrictC = isFinanceRow(query, row);
        for (const it of curated.items) {
          const sid = String(it?.id ?? '');
          const tagsLower = String(it?.tags || '').toLowerCase();
          if (!it?.url || !sid || used.pixabay.has(sid) || picked.some(p => String(p.id) === sid)) continue;
          // Doble control local: jamás aceptar stock basura o fuera de rubro aunque el modelo IA lo haya devuelto
          if (tagsLower && !allowHealthC && !allowNatureC && OFF_TOPIC_STOCK_RE.test(tagsLower)) continue;
          if (tagsLower && financeStrictC && !FINANCE_TAGS_RE.test(tagsLower) && !(DESK_TAGS_RE.test(tagsLower) && DESK_BIZ_RE.test(tagsLower))) continue;
          picked.push(it);
          if (picked.length >= need) return picked;
        }
      }
    } catch (_) {}

    const w = words(query.toLowerCase());
    const anchors = w.filter(x => !GENERIC.has(x) && x.length > 2);
    const allowHealth = isHealthQuery(query, row);
    const financeStrict = isFinanceRow(query, row) && !/\b(yacht|luxury sports car|mansion|jet ski|private jet|fine dining|watch)\b/i.test(query);
    const allowNature = isNatureRow(query, row);
    // Mantener al menos 2 palabras con sentido cuando existen (evita caer a búsquedas de 1 palabra genérica)
    const twoWord = anchors.length >= 2 ? anchors.slice(0, 2).join(' ') : '';
    const tries = [query, twoWord, w.slice(0, 3).join(' ')]
      .filter((q, i, a) => q && a.indexOf(q) === i);
    // La página de resultados varía por reel (la 1 siempre traía los mismos videos para todos)
    const pages = [String(1 + (seed % 3)), '1'].filter((p, i, a) => a.indexOf(p) === i);
    for (const q of tries.flatMap(q => pages.map(page => ({ q, page })))) {
      const data = await apiJson(`/api/agency/admin/pixabay/search?${new URLSearchParams({ q: q.q, kind, page: q.page, orientation: 'vertical', lang: /[ñáéíóú]/i.test(q.q) ? 'es' : 'en' })}`).catch(() => ({}));
      const items = (data.items || []).filter(it => {
        const tags = String(it.tags || '');
        const tagsLower = tags.toLowerCase();
        const sid = String(it?.id ?? '');
        if (!it.url || !sid || used.pixabay.has(sid) || picked.some(p => String(p.id) === sid)) return false;
        if (kind === 'video' && Number(it.duration) < 3) return false;
        if (/facebook|instagram|youtube|tiktok|logo|icon|emoji|animation|cartoon|3d|render|text|green screen|chroma/i.test(tags)) return false;
        if (!allowHealth && !allowNature && OFF_TOPIC_STOCK_RE.test(tags)) return false;
        if (financeStrict && !FINANCE_TAGS_RE.test(tagsLower) && !(DESK_TAGS_RE.test(tagsLower) && DESK_BIZ_RE.test(tagsLower))) return false;
        if (anchors.length && !anchors.some(a => tagHasWord(tagsLower, a))) return false;
        return true;
      });
      items.sort((a, b) => {
        const va = Number(a.height) > Number(a.width) ? 1 : 0;
        const vb = Number(b.height) > Number(b.width) ? 1 : 0;
        if (vb !== va) return vb - va;
        const hda = Math.min(Number(a.width) || 0, Number(a.height) || 0) >= 720 ? 1 : 0;
        const hdb = Math.min(Number(b.width) || 0, Number(b.height) || 0) >= 720 ? 1 : 0;
        if (hdb !== hda) return hdb - hda;
        return (Number(b.width) || 0) * (Number(b.height) || 0) - (Number(a.width) || 0) * (Number(a.height) || 0);
      });
      // Entre los 6 mejores se sortea el orden: misma calidad, distinta combinación en cada reel
      const top = items.slice(0, 6);
      for (let n = top.length - 1; n > 0; n--) { const j = (seed >>> (n % 16)) % (n + 1); [top[n], top[j]] = [top[j], top[n]]; }
      picked.push(...top.slice(0, need - picked.length));
      if (picked.length >= need) break;
    }
    return picked;
  }

  /* ---------- Apoyo acorde a lo que se dice ----------
   * Antes: cualquier video del cliente (el menos usado) y, si no había, UNA búsqueda genérica por reel → apoyos que no
   * tenían nada que ver con la frase. Ahora cada apoyo se busca con el rubro + el concepto de SU frase. */
  const NICHE_EN = { trading: 'trading', finanzas: 'finance', dinero: 'money', estetica: 'beauty salon', gastronomia: 'restaurant food',
    fitness: 'gym workout', inmobiliaria: 'real estate house', marketing: 'social media marketing', ia: 'technology computer', salud: 'health doctor',
    turismo: 'travel', automotor: 'car', construccion: 'construction', 'legal-contable': 'office documents', educacion: 'study classroom',
    moda: 'fashion clothes', ecommerce: 'online shopping', mascotas: 'dog pet', eventos: 'party event', psicologia: 'therapy calm',
    productividad: 'desk planning', emprendimiento: 'small business', servicios: 'professional work', creadores: 'content creator camera', motivacion: 'sunrise success' };
  const CONCEPTS = [
    [/gr[aá]fic|vela|chart|tendenc|soporte|resistenc|indicador/, 'chart'], [/p[eé]rdid|perd[eéi]|quem|liquid/, 'loss stress'], [/cripto|bitcoin|btc/, 'bitcoin'],
    [/mercado|bolsa|acciones|nasdaq/, 'stock market'], [/ganan|ganar|profit|beneficio|rentab/, 'success money'], [/dinero|plata|d[oó]lar|capital/, 'money'],
    [/celular|tel[eé]fono|notific|whatsapp|mensaje/, 'smartphone'], [/computadora|pantalla|monitor|laptop|plataforma/, 'computer screen'],
    [/miedo|ansied|estr[eé]s|nervi|emoci/, 'stress'], [/plan|estrateg|regla|disciplin|diario|anot/, 'planning notebook'], [/tiempo|esper|paciencia|reloj/, 'clock'],
    [/riesgo|peligro|cuidado/, 'warning risk'], [/cliente|venta|vend[eé]/, 'customer'], [/equipo|reuni/, 'team meeting'], [/aprend|estudi|curso|clase/, 'study'],
    [/comida|cocin|plato|receta/, 'cooking'], [/entren|ejercic|rutina/, 'workout'], [/piel|facial|bellez/, 'skincare'], [/casa|depto|propiedad|alquil/, 'house'],
    [/feliz|logr|[eé]xito|celebr|libertad/, 'happy success'], [/cansad|agotad|frustr|error/, 'frustrated'], [/noche|dormir/, 'night city'], [/caf[eé]|mañana/, 'morning coffee']
  ];
  const normTxt = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const nicheOf = row => NICHE_EN[row.topicId] || NICHE_EN[row.topic] || NICHE_EN[window.__reelsClientTopic] || '';
  const EMOTIONAL_CONCEPTS = new Set(['loss stress', 'stress', 'warning risk', 'clock', 'frustrated']);
  function phraseQuery(text, row, idx = 0) {
    const catalog = window.StockNicheCatalog;
    if (catalog?.queryForPhrase) {
      const rawNiche = row.topicId || row.topic || window.__reelsClientTopic || '';
      return catalog.queryForPhrase(rawNiche, text, seedOf(`${row.id || ''}|${row.hook || ''}|${idx}`));
    }
    const s = normTxt(text);
    const niche = nicheOf(row);
    const concept = CONCEPTS.find(([re]) => re.test(s))?.[1] || '';
    // Nunca buscar una palabra emocional suelta (stress/loss/clock) sin anclarla al rubro
    const safeConcept = (!niche && EMOTIONAL_CONCEPTS.has(concept)) ? '' : concept;
    return [niche, safeConcept].filter(Boolean).join(' ').trim() || queryFor(row);
  }
  /** ¿El video del cliente tiene que ver con el reel? (nombre, carpeta o descripción comparten palabras con el guion/rubro) */
  function clientRelevance(x, row, phrases) {
    const meta = normTxt(`${x.filename || ''} ${x.title || ''} ${x.description || ''} ${x.tags || ''} ${x.aiDescription || ''} ${x.category || ''} ${x.groupName || ''}`)
      .replace(/\.(mp4|mov|webm)\b/g, ' ');
    const words = new Set(normTxt(`${phrases.join(' ')} ${row.hook || ''} ${nicheOf(row)} ${row.topicId || ''}`).split(/[^a-z0-9]+/).filter(w => w.length > 4));
    let hits = 0;
    for (const w of words) if (meta.includes(w)) hits++;
    return hits;
  }

  /** Índices de video en la biblioteca para este reel (como mucho `need`). */
  async function gatherVideos(i, need, log, { ignoreOwn = false, phrases = [] } = {}) {
    const b = bridge();
    const row = b.row(i);
    const own = ownVideoIndexes(row);
    if (own.length && !ignoreOwn) return own;
    row.__fromStock = true;

    const files = [];
    // Con frases (apoyo del avatar): solo material del cliente que tenga que ver con el guion; lo demás queda de respaldo
    const clientAll = await clientVideos();
    const clientPool = phrases.length ? clientAll.filter(x => clientRelevance(x, row, phrases) > 0) : clientAll;
    for (const it of clientPool.slice(0, need)) {
      try {
        log?.(`📂 Material del cliente: ${it.filename || 'video'}`);
        files.push(new File([await blobFrom(it.url, '/api/agency/admin/media-proxy')], it.filename || `cliente-${files.length + 1}.mp4`, { type: 'video/mp4' }));
        used.client.add(it.url);
        countClientUse(b.clientId?.(), it.url);
      } catch {}
    }
    if (files.length < need && phrases.length) {
      // Un apoyo por frase, buscado con el rubro + lo que dice esa frase (con rotación real al re-armar)
      const seed = seedOf(`${row.id || ''}|${row.hook || ''}|${Number(row.__buildNonce) || 0}`);
      const qs = phrases.slice(0, need - files.length).map((p, idx) => phraseQuery(p, row, idx + (Number(row.__buildNonce) || 0)));
      log?.(`🔎 Curando videos por frase: «${qs.join('», «')}»`);
      const found = [];
      for (let v = 0; v < qs.length; v++) {
        const got = await pixabayVideos(qs[v], 1, seed + v, row, 'video', phrases[v] || qs[v]).catch(() => []);
        const it = got.find(g => !found.some(f => String(f.id) === String(g.id)));
        if (it) { found.push(it); used.pixabay.add(String(it.id)); }
      }
      const needStock = need - files.length;
      if (found.length < needStock) {
        const fallbackQs = queriesFor(row);
        for (let k = 0; k < fallbackQs.length && found.length < needStock; k++) {
          const got = await pixabayVideos(fallbackQs[(k + (Number(row.__buildNonce) || 0)) % fallbackQs.length], needStock - found.length, seed + 17 + k, row, 'video', phrases[found.length] || row.hook || '').catch(() => []);
          got.forEach(it => { if (found.length < needStock && !found.some(f => String(f.id) === String(it.id))) { found.push(it); used.pixabay.add(String(it.id)); } });
        }
      }
      for (const it of found) {
        try { files.push(new File([await blobFrom(it.urlLight || it.url, '/api/agency/admin/pixabay/file')], `pixabay-${it.id}.mp4`, { type: 'video/mp4' })); } catch {}
      }
      // Si Pixabay no completó: recién ahí el resto del material del cliente
      if (files.length < need) {
        for (const it of clientAll.filter(x => !clientPool.includes(x) && !used.client.has(x.url)).slice(0, need - files.length)) {
          try {
            files.push(new File([await blobFrom(it.url, '/api/agency/admin/media-proxy')], it.filename || `cliente-${files.length + 1}.mp4`, { type: 'video/mp4' }));
            used.client.add(it.url);
            countClientUse(b.clientId?.(), it.url);
          } catch {}
        }
      }
    }
    if (!files.length) {
      const qs = queriesFor(row);
      const seed = seedOf(`${row.id || ''}|${row.hook || ''}|${Number(row.__buildNonce) || 0}`);
      log?.(`🔎 Curando videos: «${qs.join('», «')}»`);
      // Un video por búsqueda (rotando), y si alguna no trae nada se completa con la principal
      const found = [];
      for (let v = 0; v < need && qs.length; v++) {
        const got = await pixabayVideos(qs[(seed + v) % qs.length], 1, seed + v, row, 'video', row.hook || '').catch(() => []);
        got.forEach(it => { if (!found.some(f => String(f.id) === String(it.id))) { found.push(it); used.pixabay.add(String(it.id)); } });
      }
      if (found.length < need) (await pixabayVideos(qs[0] || queryFor(row), need - found.length, seed, row, 'video', row.hook || '').catch(() => [])).forEach(it => { if (!found.some(f => String(f.id) === String(it.id))) found.push(it); });
      for (const it of found) {
        try {
          files.push(new File([await blobFrom(it.urlLight || it.url, '/api/agency/admin/pixabay/file')], `pixabay-${it.id}.mp4`, { type: 'video/mp4' }));
          used.pixabay.add(String(it.id));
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
      dyn: [{ id: `ch-cta-${i}`, kind: 'cta', emoji: '', text: `Comentá «${plan.keyword}»`, start: ctaStart, dur: total - ctaStart, inAnim: 'fade-slide', outAnim: 'fade-slide', align: 'center', zone: 7, variant: 0, skin: 'btn-ig', tilt: 0, rain: false, scale: 1.25, maxTextW: 260 }],
      fx: [],
      stickers: [],
      sfx: [{ id: `ch-sfx-${i}`, preset: 'check-crystal', time: ctaStart, auto: true, autoDirector: true }]
    };
    row.directorPlan = { style: 'charla', editable: true, hookSource: row.hook || '', chunks, hook: shortLine(row.hook || '', 16), hookEnd, keyword: plan.keyword, total: Number(total.toFixed(2)), beats: [{ kind: 'charla', start: 0, dur: total }], design };
    attachNarrativePlan(row, { style: 'charla', beats: row.directorPlan.beats, total: row.directorPlan.total, wordTimings: chunks, hasOwnVideo: true });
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
  // Una charla del Avatar ya unida (cloneType 'complete') es un video largo, no un clip para intercalar.
  // Los clips viejos de MI clon viven en la carpeta Avatar (`cloneLegacy`) pero tienen otra ropa: siguen siendo del clon.
  const isAvatarItem = it => Boolean(it && (it.category === 'avatar' || it.groupId === 'folder_avatar' || it.isAvatarHook) && it.cloneType !== 'complete' && !it.cloneLegacy);

  /** Clips de la carpeta Avatar del cliente (se piden una vez por cliente). */
  async function loadAvatarMedia(id) {
    if (!id) return [];
    // Sale del material fresco del cliente (sin papelera): antes quedaba fijo toda la sesión
    avatarMediaCache = (await fetchClientMedia(id)).filter(x => x.kind === 'video' && isAvatarItem(x) && !x.lookDisabled);
    avatarMediaCache.clientId = id;
    return avatarMediaCache;
  }

  /** Clips sueltos del avatar y de MI clon (el «pie» del estilo asistente). */
  let cueMediaCache = null;
  const isCloneItem = it => Boolean(it && (it.category === 'mi_clon' || it.groupId === 'folder_mi_clon' || it.isCloneVideo) && it.cloneType !== 'complete'
    // Las palabras sueltas de MI clon («vos», «que») no son apoyo: solo sirven unidas en un texto.
    && it.cloneUnit !== 'palabra');
  /**
   * Grupos de clips con la misma ropa: por look (`avatarLookId`); sin look todavía, Avatar y clon viejo van aparte.
   * El primero sale al azar según cuántos clips tiene cada uno (así se usan todos), el resto por tamaño.
   */
  let lastPickedLookKey = '';
  const LOOK_HISTORY_KEY = 'ks-director-recent-looks';
  function readRecentLooks() {
    try { return JSON.parse(localStorage.getItem(LOOK_HISTORY_KEY) || '[]') || []; } catch { return []; }
  }
  function pushRecentLook(key) {
    if (!key) return;
    lastPickedLookKey = key;
    try {
      const prev = readRecentLooks().filter(x => x !== key);
      localStorage.setItem(LOOK_HISTORY_KEY, JSON.stringify([key, ...prev].slice(0, 3)));
    } catch {}
  }
  function lookGroups(items) {
    const m = new Map();
    for (const x of items) {
      const k = x.avatarLookId || (x.cloneLegacy || !isAvatarItem(x) ? '_clon' : '_avatar');
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    const entries = [...m.entries()].sort((a, b) => b[1].length - a[1].length);
    // Rotación PAREJA entre todos los looks con al menos 3 clips (evita repetir siempre el look más grande)
    const rich = entries.filter(([, g]) => g.length >= 3);
    let pickPool = rich.length ? rich : entries;
    const recent = new Set([lastPickedLookKey, ...readRecentLooks()].filter(Boolean));
    if (pickPool.length > 1 && recent.size) {
      const fresh = pickPool.filter(([k]) => !recent.has(k));
      if (fresh.length) pickPool = fresh;
      else if (lastPickedLookKey) {
        const notLast = pickPool.filter(([k]) => k !== lastPickedLookKey);
        if (notLast.length) pickPool = notLast;
      }
    }
    const chosenEntry = pickPool[Math.floor(Math.random() * pickPool.length)] || entries[0];
    if (chosenEntry) {
      pushRecentLook(chosenEntry[0]);
      const idx = entries.findIndex(([k]) => k === chosenEntry[0]);
      if (idx > 0) entries.unshift(...entries.splice(idx, 1));
    }
    return entries.map(([, g]) => g);
  }
  async function listCueMedia(id) {
    const videos = (await fetchClientMedia(id)).filter(x => x.kind === 'video');
    // Un reel usa un solo look: si se mezclan clips con distinta ropa se nota el corte.
    const pool = videos.filter(x => (isAvatarItem(x) || isCloneItem(x)) && !x.lookDisabled);
    cueMediaCache = lookGroups(pool)[0] || [];
    cueMediaCache.clientId = id;
    return cueMediaCache;
  }
  const assistantCtx = () => ({ bridge: bridge(), listMedia: listCueMedia, listAllMedia: fetchClientMedia, blobFrom, gatherVideos, ownVideoIndexes });

  /** ¿El cliente tiene clon digital listo (3+ frases sueltas)? */
  async function hasAvatarClone() {
    const id = bridge()?.clientId?.();
    const items = await loadAvatarMedia(id).catch(() => []);
    if (new Set(items.filter(x => x.avatarPhrase).map(x => String(x.avatarPhrase).trim().toLowerCase())).size >= 3) return true;
    // MI clon también cuenta: con 3+ frases sueltas el director ya puede armar videos con el clon
    // Directo de los medios (listCueMedia elige un solo grupo al azar y a veces no trae los del clon).
    const clone = id ? await fetchClientMedia(id).catch(() => []) : [];
    return new Set(clone.filter(x => isCloneItem(x) && x.clonePhrase && !String(x.clonePhrase).includes(' | ')).map(x => String(x.clonePhrase).trim().toLowerCase())).size >= 3;
  }

  async function avatarVideoIndexes(row, log) {
    const b = bridge();
    const AA = window.AvatarAutopilot;
    const own = ownVideoIndexes(row).filter(ix => {
      const v = b.videos()[ix];
      return v && v.avatarRole !== 'silent' && v.spokenRole !== 'silencio' && AA.isAvatarVideo(v);
    });
    if (own.length) return own.slice(0, 3);
    const id = b.clientId?.();
    if (!id) return [];
    await loadAvatarMedia(id);
    // Clon digital: 3 frases sueltas de videos distintos, las menos usadas (cada reel sale con otra combinación)
    const usesKey = `ks-avatar-uses:${id}`;
    let uses = {};
    try { uses = JSON.parse(localStorage.getItem(usesKey) || '{}') || {}; } catch { uses = {}; }
    // Manda el conteo del servidor (igual en todas las PCs); el local solo cubre lo usado antes de refrescar el material
    for (const x of avatarMediaCache) {
      const n = Number(x.usageCount) || 0;
      if (x.url && n > (Number(uses[x.url]) || 0)) uses[x.url] = n;
    }
    // Solo frases que encajan con ESTE guion: el avatar nunca abre prometiendo un tema que el reel no explica
    const guion = AA.guionContext ? AA.guionContext(row) : null;
    // Las frases de un reel salen todas del mismo look (misma ropa): se prueba un look y, si nada encaja, el siguiente.
    let group = [];
    for (const pool of lookGroups(avatarMediaCache)) {
      group = AA.pickAvatarPhraseClips(pool, { uses, sessionUsed: used.client, guion, retention: window.__ksAvatarRetention || null });
      if (!Array.isArray(group) || group.length) break;
    }
    if (Array.isArray(group) && !group.length && guion) {
      // Respaldo: priorizar frases universales/genéricas menos usadas antes de dejar el reel sin avatar
      const universalPool = avatarMediaCache.filter(x => x && x.avatarUniversal);
      const fallbackPools = universalPool.length ? lookGroups(universalPool) : lookGroups(avatarMediaCache);
      for (const pool of fallbackPools) {
        group = AA.pickAvatarPhraseClips(pool, { uses, sessionUsed: used.client, guion: null, retention: window.__ksAvatarRetention || null });
        if (Array.isArray(group) && group.length) {
          log?.('🧑 Ninguna frase específica encajó; uso frase universal/genérica del avatar para no dejar el reel sin avatar');
          break;
        }
      }
    }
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
      // El menos usado (conteo guardado entre sesiones), no el primero de la lista: antes cada sesión nueva
      // arrancaba con el mismo video porque `used.client` se vacía al recargar
      const timesUsed = x => (Number(uses[x.url]) || 0) + (used.client.has(x.url) ? 50 : 0);
      const it = [...pool].sort((a, b2) => timesUsed(a) - timesUsed(b2))[0];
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
    try {
      const onBridge = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
      const tok = (onBridge ? localStorage.getItem('karen_admin_bridge_token') : '') || localStorage.getItem('karen_admin_token') || '';
      fetch(`/api/agency/admin/clients/${encodeURIComponent(id)}/media/usage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
        body: JSON.stringify({ uploadIds: group.map(x => x.id).filter(Boolean), urls: group.map(x => x.url).filter(Boolean) })
      }).catch(() => {});
    } catch {}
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
    // Imágenes de apoyo de primera clase (no consumen el cupo de 4 reproductores de video)
    const libImages = b.images?.() || [];
    const seenImg = new Set();
    const imageFillers = [];
    const pushImgFiller = idx => {
      const n = Number(idx);
      if (!Number.isInteger(n) || n < 0 || seenImg.has(n) || !libImages[n]) return;
      seenImg.add(n);
      imageFillers.push({ type: 'image', mediaIndex: n, duration: 2.8 });
    };
    (Array.isArray(row.clips) ? row.clips : []).forEach(c => { if (c?.type === 'image') pushImgFiller(c.mediaIndex); });
    libImages.forEach((_, idx) => pushImgFiller(idx));

    // Apoyo: máx. 4 reproductores de video en total al grabar (del 5.º en adelante salen en negro)
    const freeVideoSlots = Math.max(0, 4 - avIdx.length);
    const maxFill = imageFillers.length ? freeVideoSlots : Math.max(1, freeVideoSlots);
    let fillIdx = ownVideoIndexes(row).filter(ix => !avIdx.includes(ix) && !AA.isAvatarVideo(b.videos()[ix]));
    const silentFillIdx = new Set();
    if (!fillIdx.length && freeVideoSlots > 0) {
      const id = b.clientId?.();
      if (id) {
        const allClient = await fetchClientMedia(id).catch(() => []);
        const silentPool = allClient.filter(x => x && x.kind === 'video'
          && (x.avatarRole === 'silent' || x.spokenRole === 'silencio')
          && !isTrashed(x) && !isSpent(x) && !isFactoryExport(x));
        if (silentPool.length) {
          const sUses = readClientUses(id);
          silentPool.sort((a, b2) => ((Number(sUses[a.url]) || 0) + (Number(a.usageCount) || 0)) - ((Number(sUses[b2.url]) || 0) + (Number(b2.usageCount) || 0)));
          const pick = silentPool[0];
          try {
            const blob = await blobFrom(pick.url, '/api/agency/admin/media-proxy');
            const [sIx] = await b.addVideos([new File([blob], `apoyo-${String(pick.filename || 'silent.mp4').replace(/^avatar-/i, '')}`, { type: 'video/mp4' })]);
            if (Number.isInteger(sIx) && b.videos()[sIx]) {
              const sv = b.videos()[sIx];
              sv.avatarRole = pick.avatarRole || 'silent';
              sv.spokenRole = pick.spokenRole || 'silencio';
              fillIdx.push(sIx);
              silentFillIdx.add(sIx);
              countClientUse(id, pick.url);
              log?.(`🧑 Apoyo humano silencioso: ${pick.filename || 'clip silent'}`);
            }
          } catch (_) {}
        }
      }
    }
    // Cada video de apoyo se busca con la frase que va a llevar encima (no una sola búsqueda genérica por reel)
    const screenTexts = plan.beats.filter(x => x.kind === 'screen').map(x => x.text);
    if (!fillIdx.length && !imageFillers.length) fillIdx = await gatherVideos(i, Math.min(maxFill, avatarSegs.length), log, { ignoreOwn: true, phrases: screenTexts }).catch(() => []);
    delete row.__fromStock;
    const videoFillers = fillIdx.filter(ix => !avIdx.includes(ix)).slice(0, maxFill)
      .map(ix => ({
        type: 'video',
        mediaIndex: ix,
        duration: (d => Math.max(Math.min(d, 0.8), d - 0.4))(Number(b.videos()[ix]?.duration) || 3),
        ...(silentFillIdx.has(ix) ? { muted: true } : {})
      }));
    const fillers = [...imageFillers, ...videoFillers];
    // avatar → apoyo → avatar → PLANTILLA → avatar → apoyo…: uno de cada dos huecos va con una plantilla (otro ritmo).
    // Sin apoyo, todos los huecos llevan plantilla. Los huecos con plantilla son pausas «between-N» de la línea de tiempo.
    const clips = [];
    const slots = []; // en orden: { kind: 'broll', clip } | { kind: 'template', after: índice del clip anterior }
    let gap = 0, tplPending = false;
    for (const c of AA.buildInterleavedClips({ avatarSegs, fillers })) {
      if (c.avatar) {
        if (clips.length && clips[clips.length - 1].avatar && !tplPending) slots.push({ kind: 'template', after: clips.length - 1 });
        tplPending = false;
        clips.push(c);
      } else if (gap++ % 2 === 1 && clips.length) {
        slots.push({ kind: 'template', after: clips.length - 1 });
        tplPending = true;
      } else {
        slots.push({ kind: 'broll', clip: c });
        clips.push(c);
      }
    }
    if (!fillers.length) for (let k = 0; k < clips.length - 1; k++) if (!slots.some(s => s.after === k)) slots.push({ kind: 'template', after: k });
    // Una pausa «después del último clip» no existe en la línea de tiempo: ahí va la pantalla de CTA
    for (let k = slots.length - 1; k >= 0; k--) if (slots[k].kind === 'template' && slots[k].after >= clips.length - 1) slots.splice(k, 1);
    slots.sort((a, b) => (a.kind === 'broll' ? clips.indexOf(a.clip) - 0.5 : a.after) - (b.kind === 'broll' ? clips.indexOf(b.clip) - 0.5 : b.after));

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

    // Textos: las frases del guion en orden, repartidas entre apoyos y plantillas; el cierre va en la pantalla de CTA
    const screens = plan.beats.filter(x => x.kind === 'screen');
    const closing = [...plan.beats].reverse().find(x => !['hook', 'screen'].includes(x.kind)) || null;
    const TPL_GAP = 2.4, CTA_DUR = 3.4;
    const brainNiche = window.DirectorBrain?.nicheOf(row) || 'general';
    const brainReel = window.DirectorBrain?.reelKey(row, i);
    const tplStyles = new Set();
    const templateFor = text => {
      const tpl = window.ReelPresets?.templateById || {};
      const s = String(text || '').toLowerCase();
      const wish = /mito|te dijeron|no es verdad/.test(s) ? 'mito-vs-realidad' : /error|no hagas|evit|nunca|cuidado|riesgo/.test(s) ? 'error-comun'
        : /[?¿]/.test(s) ? 'pregunta-directa' : /tip|truco|consejo|paso|primero/.test(s) ? 'tip-numerado' : /\d/.test(s) ? 'hud-metrica'
        : /antes|después|despues|vs|en vez de/.test(s) ? 'antes-y-despues' : '';
      const pool = ['tip-numerado', 'pregunta-directa', 'hud-metrica', 'checklist-3-pasos', 'error-comun', 'mito-vs-realidad', 'antes-y-despues'].filter(id => tpl[id]);
      let id = wish && tpl[wish] && !tplStyles.has(wish) ? wish : pool.find(p => !tplStyles.has(p)) || pool[0] || '';
      // La red elige entre las plantillas posibles: la de la regla arranca con ventaja, lo aprendido decide
      const B = window.DirectorBrain;
      if (B && pool.length) {
        id = B.choose('template', pool.map(p => ({ id: p, prior: (p === id ? 1 : 0.3) - (tplStyles.has(p) ? 0.5 : 0) })),
          { niche: brainNiche, style: 'avatar', text }, { reel: brainReel, avoid: [...tplStyles], explore: 0.3 }) || id;
      }
      if (id) tplStyles.add(id);
      return id;
    };
    const segments = [];
    const tplAfter = new Map(); // índice de clip → beat de plantilla que va después
    let j = 0;
    for (const s of slots) {
      const src = screens[j++] || null;
      if (s.kind === 'broll') { s.clip.__text = src?.text || ''; s.clip.__textForTx = src?.text || ''; s.clip.__sub = src?.sub || ''; continue; }
      const text = src?.text || '';
      tplAfter.set(s.after, text);
      segments.push({ id: `between-${s.after}`, enabled: true, duration: TPL_GAP, transition: 'crossfade', styleId: templateFor(text) || undefined,
        hook: text.slice(0, 120), reveal: String(src?.sub || '').slice(0, 220) });
    }
    // Las demás pausas quedan apagadas (si no, la línea de tiempo las prende solas)
    for (let k = 0; k < clips.length - 1; k++) if (!tplAfter.has(k)) segments.push({ id: `between-${k}`, enabled: false, duration: TPL_GAP, transition: 'crossfade' });
    // Cierre: pantalla de CTA sobre plantilla de fondo (antes el reel terminaba cortado en el último avatar)
    let ctaHook = closing?.kind === 'gift' && plan.keyword ? `Comentá «${plan.keyword}»` : (closing?.text || 'Seguime para más ideas como esta');
    let ctaReveal = closing?.kind === 'gift' ? String(closing.text || '').replace(/^🎁\s*/, '') : (closing?.sub || 'Guardá este video para tenerlo a mano 📌');
    // Si el avatar cierra pidiendo algo («Guardalo», «Comentá…», «Seguime»), la pantalla final pide LO MISMO
    // (antes podía decir «Seguime» y la pantalla «Comentá X»: el Director no escuchaba al avatar)
    // Texto que dice un tramo de avatar: el clip guarda el número de frase (1, 2, 3) del video «a | b | c»
    const saidBy = c => {
      const v = b.videos()[c.mediaIndex] || {};
      const parts = String(v.avatarPhrase || v.avatarHook || '').split(/\s*\|\s*/).filter(Boolean);
      return parts.length > 1 ? (parts[(Number(c.avatarPhrase) || 1) - 1] || '') : (parts[0] || '');
    };
    const lastAvatar = [...clips].reverse().find(c => c.avatar);
    const closerSaid = lastAvatar ? saidBy(lastAvatar) : '';
    const fromCloser = closing?.kind === 'gift' ? null : window.PhraseIntent?.ctaFromCloser?.(closerSaid, plan.keyword);
    if (fromCloser) { ctaHook = fromCloser.hook; ctaReveal = fromCloser.reveal; }
    segments.push({ id: 'tail', enabled: true, duration: CTA_DUR, transition: 'crossfade', styleId: window.ReelPresets?.templateById?.['tarjeta-story-cta'] ? 'tarjeta-story-cta' : undefined,
      hook: ctaHook.slice(0, 120), reveal: ctaReveal.slice(0, 220) });

    let t = 0;
    const beats = [];
    clips.forEach((c, k) => {
      const dur = c.type === 'image' ? Number(c.duration) || 2.5 : c.trimEnd - c.trimStart;
      beats.push({ kind: c.avatar ? 'avatar' : 'broll', start: Number(t.toFixed(2)), dur: Number(dur.toFixed(2)), src: Number(c.trimStart) || 0, mediaIndex: c.mediaIndex,
        text: c.avatar ? '' : (c.__text || ''), sub: c.avatar ? '' : (c.__sub || '') });
      delete c.__text; delete c.__sub;
      t += dur;
      // La plantilla dibuja su propio texto: el director no escribe nada encima
      if (tplAfter.has(k)) { beats.push({ kind: 'template', start: Number(t.toFixed(2)), dur: TPL_GAP, text: '', sub: '', templateText: tplAfter.get(k) }); t += TPL_GAP; }
    });
    beats.push({ kind: 'cta', start: Number(t.toFixed(2)), dur: CTA_DUR, text: '', sub: '' });
    t += CTA_DUR;
    // Escenas 3D, emojis vivos, botón y sonidos en los apoyos y el CTA (sobre el avatar no va nada)
    const art = window.DirectorDesign?.buildBroll?.(row, beats, i, { keyword: plan.keyword }) || { fx: [], stickers: [], sfx: [] };
    // Transiciones con motivo (phrase-intent.js): el avatar entra con corte seco (se ve entero y quieto) y el apoyo
    // entra según lo que dice el avatar antes o el texto que lleva (giro → barrido, número → zoom…), espaciadas ≥ 3 s.
    // La red del Director solo puede cambiarla por otra del MISMO motivo, nunca poner efectos sin razón.
    // Todas las transiciones de corte que dibuja el renderer (antes 9): phrase-intent elige según la frase
    const AV_TX = (window.ReelPresets?.clipTransitions || []).map(x => x.id).filter(id => id && id !== 'none');
    if (!AV_TX.length) AV_TX.push('zoom-in', 'zoom-blur', 'crossfade', 'slide-up', 'slide-left', 'whip-pan', 'glitch-cut', 'shake-cut', 'wipe-diagonal');
    const PI = window.PhraseIntent;
    const phraseOfClip = c => (c.avatar ? saidBy(c) : String(c.__textForTx || ''));
    let clipAt = 0;
    const cuts = clips.map((c, n) => {
      const at = clipAt;
      clipAt += c.type === 'image' ? Number(c.duration) || 2.5 : (c.trimEnd - c.trimStart);
      if (tplAfter.has(n)) clipAt += TPL_GAP;
      // Lo que «pide» el apoyo: su propio texto o, si no tiene, lo que el avatar acaba de decir para presentarlo
      const text = c.avatar ? '' : (phraseOfClip(c) || (n > 0 && clips[n - 1].avatar ? phraseOfClip(clips[n - 1]) : ''));
      return { toAvatar: Boolean(c.avatar), text, at };
    });
    const motivated = PI?.planTransitions ? PI.planTransitions(cuts, AV_TX) : clips.map((c, n) => (n && !c.avatar ? 'crossfade' : 'none'));
    clips.forEach((c, n) => {
      delete c.__textForTx;
      if (n === 0) return;
      const ruled = motivated[n] || 'none';
      const B = window.DirectorBrain;
      const family = PI?.intentOf ? PI.intentOf(cuts[n].text) : 'neutral';
      // Con motivo, la red elige entre transiciones de esa misma intención (aprende cuál prefiere el usuario)
      const options = ruled === 'none' ? [] : [...new Set([ruled, ...AV_TX.filter(t => t !== ruled && PI?.transitionFor?.({ text: cuts[n].text, allowed: [t], index: n }) === t)])];
      c.transition = B && options.length > 1
        ? B.choose('transition', options.map(t => ({ id: t, prior: t === ruled ? 0.7 : 0.4 })),
          { niche: brainNiche, style: 'avatar', prev: n > 1 ? clips[n - 1].transition : '', position: n / clips.length, text: family },
          { reel: brainReel, avoid: n > 1 ? [clips[n - 1].transition] : [], explore: 0.2 }) || ruled
        : ruled;
      c.sfx = c.transition === 'none' ? 'none' : 'auto';
      // Del avatar al apoyo (ya terminó su frase) la transición se ve; hacia el avatar sigue siendo corte seco
      if (c.transition !== 'none' && !c.avatar && clips[n - 1]?.avatar) c.allowAvatarTransition = true;
    });
    row.clips = clips;
    row.avatarMode = true;
    row.directorPlan = { style: 'avatar', editable: true, hookSource: row.hook || '', keyword: plan.keyword, beats, subs, total: Number(t.toFixed(2)) };
    attachNarrativePlan(row, { style: 'avatar', beats, total: Number(t.toFixed(2)), wordTimings: Object.values(subs).flat(), hasOwnVideo: true });
    row.cfg = {
      // beatsOn: false → sin los chips automáticos (iban sobre la cara, encima de los subtítulos, cortados a 58
      // letras y con un segundo CTA): el Director ya pone sus textos, plantillas y pantalla de cierre
      ...(row.cfg || {}), director: true, interleaveTemplate: true, templateGap: TPL_GAP, templateSegments: segments, speed: 1, beatsOn: false, beats: [],
      duration: Number(t.toFixed(2)), // incluye las plantillas y la pantalla de CTA del final
      dynamicFx: [...(row.cfg?.dynamicFx || []).filter(f => f && !f.auto && !f.autoDirector), ...art.fx],
      ksElements: (row.cfg?.ksElements || []).filter(e => e && !e.auto && !e.autoDirector),
      stickers: [...(row.cfg?.stickers || []).filter(st => !st.auto && !st.autoDirector), ...art.stickers],
      extraTexts: (row.cfg?.extraTexts || []).filter(x => !x.autoRevealStage),
      customSfx: [...(row.cfg?.customSfx || []).filter(x => !x.auto && !x.autoFx && !x.autoDirector), ...art.sfx]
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
    const row = opts.row || {};
    const subsOn = window.StudioAudio?.subtitlesOn?.() !== false;
    const hasKaraokeSubs = Array.isArray(row.subtitles) && row.subtitles.length > 0;
    if (beat.kind === 'avatar') {
      const srcT = beat.src + (t - beat.start);
      const c = subsOn && (plan.subs?.[beat.mediaIndex] || []).find(x => srcT >= x.start && srcT < x.end + 0.12);
      text = c ? c.text : '';
      sub = '';
    } else if (beat.kind === 'template') {
      return;
    } else if (plan.style === 'asistente' && beat.kind === 'broll' && subsOn && hasKaraokeSubs) {
      // Los subtítulos palabra por palabra ya muestran lo que se dice: no dibujar un segundo cartel repetido encima
      return;
    }
    if (!text) return;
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

  /** Los 5 formatos editoriales oficiales de la Fábrica de Reels. */
  const REEL_FORMATS = Object.freeze({
    cinematic: { id: 'cinematic', label: 'Cinemático (B-roll + voz en off)' },
    avatar_support: { id: 'avatar_support', label: 'Avatar + escenas de apoyo' },
    talking_head: { id: 'talking_head', label: 'Persona hablando a cámara' },
    editorial_data: { id: 'editorial_data', label: 'Editorial limpio (datos y comparaciones)' },
    real_story: { id: 'real_story', label: 'Historia o transformación real' }
  });

  function selectReelFormat(row = {}, { ownVideos = [], hasMatchingAvatar = false, hasVerifiedStory = false } = {}) {
    const firstDur = Number(ownVideos?.[0]?.duration) || 0;
    if (ownVideos.length === 1 && firstDur >= 8) return 'talking_head';
    if (hasMatchingAvatar) return 'avatar_support';
    const code = String(row?.contentTypeCode || row?.contentType || '').trim().charAt(0).toUpperCase();
    if (hasVerifiedStory && (code === 'G' || /\b(historia|caso real|antes y despu[eé]s|transformaci[oó]n)\b/i.test(`${row?.hook || ''} ${row?.problem || ''}`))) {
      return 'real_story';
    }
    if (['B', 'C', 'D'].includes(code) || /\b(mito|vs\.?|versus|compar|\d+\s*%|\b\d+\s+(pasos|errores|reglas|claves))\b/i.test(`${row?.hook || ''} ${row?.problem || ''} ${row?.development || ''}`)) {
      return 'editorial_data';
    }
    return 'cinematic';
  }

  async function prepareStaticCarousel(i, row, plan, log) {
    const b = bridge();
    const ECS = window.EditorialCarouselStyle;
    const SLIDE_DUR = 3;
    const existingBeats = Array.isArray(row?.directorPlan?.beats) && row.directorPlan.beats.length
      ? row.directorPlan.beats
      : (ECS?.buildEditorialPlanBeats ? ECS.buildEditorialPlanBeats(row, plan) : (plan?.beats || []));
    let acc = 0;
    const beats = existingBeats.map((bt, idx) => {
      const start = acc;
      acc += SLIDE_DUR;
      return {
        ...bt,
        kind: bt?.kind === 'avatar' ? 'screen' : (bt?.kind || (idx === 0 ? 'hook' : 'screen')),
        start,
        dur: SLIDE_DUR,
        transition: 'none'
      };
    });

    // Solo fotos limpias de Pixabay/Pexels (o sin fondo si el usuario lo eligió); NUNCA videos ni placas viejas con texto del cliente.
    row.clips = [];
    const wantNoBg = Boolean(row.cfg?.carouselNoBg);
    if (!wantNoBg && window.ReelStudio?.state?.images) {
      const usedIds = new Set();
      const byUrl = new Map();
      const need = Math.max(1, beats.length);
      for (let k = 0; k < need; k++) {
        const bt = beats[k] || {};
        const q = String(bt.imageQuery || bt.visual || phraseQuery(bt.text || row.hook || '', row, k) || 'minimal workspace dark').trim();
        const hits = await pixabayVideos(q, 1, seedOf(`${row.id || ''}|${row.hook || ''}|${k}`), row, 'photo', bt.text || row.hook || '').catch(() => []);
        const picked = hits?.[0];
        if (!picked?.url) {
          row.clips.push({ type: 'image', mediaIndex: -1, duration: SLIDE_DUR, transition: 'none', sfx: 'none', bgEffect: 'none' });
          continue;
        }
        usedIds.add(String(picked.id));
        used.pixabay.add(String(picked.id));
        let mediaIndex = byUrl.has(picked.url) ? byUrl.get(picked.url) : -1;
        if (mediaIndex < 0) {
          const loaded = await new Promise(resolve => {
            const loadImg = (src, crossOrigin) => new Promise(res => {
              const el = new Image();
              if (crossOrigin) el.crossOrigin = crossOrigin;
              el.onload = () => res({ el, src });
              el.onerror = () => res(null);
              el.src = src;
            });
            blobFrom(picked.url, '/api/agency/admin/pixabay/file')
              .then(async blob => {
                if (blob && blob.size > 0) {
                  const objUrl = URL.createObjectURL(blob);
                  const ok = await loadImg(objUrl, '');
                  if (ok) return resolve(ok);
                  try { URL.revokeObjectURL(objUrl); } catch {}
                }
                resolve(await loadImg(picked.url, 'anonymous'));
              })
              .catch(async () => {
                resolve(await loadImg(picked.url, 'anonymous'));
              });
          });
          if (!loaded) {
            row.clips.push({ type: 'image', mediaIndex: -1, duration: SLIDE_DUR, transition: 'none', sfx: 'none', bgEffect: 'none' });
            continue;
          }
          mediaIndex = window.ReelStudio.state.images.length;
          window.ReelStudio.state.images.push({ name: `stock-${picked.source || 'foto'}-${k + 1}.jpg`, url: loaded.src, img: loaded.el, width: loaded.el.naturalWidth || 1080, height: loaded.el.naturalHeight || 1350 });
          byUrl.set(picked.url, mediaIndex);
        }
        row.clips.push({ type: 'image', mediaIndex, duration: SLIDE_DUR, transition: 'none', sfx: 'none', bgEffect: 'none' });
      }
      if (!row.clips.some(c => c.mediaIndex >= 0)) row.clips = [];
    }

    row.avatarMode = false;
    row.format = 'carousel';
    row.cfg = {
      ...(row.cfg || {}),
      isCarousel: true,
      staticCarousel: true,
      director: true,
      directorStyle: 'editorial',
      editorialMode: true,
      editorialBreathe: false,
      editorialTransition: 'none',
      sceneTransition: 'none',
      clipTransition: 'none',
      clipSfx: 'none',
      textSfx: 'none',
      bgEffect: 'none',
      colorGrade: 'none',
      dynamicFx: [],
      stickers: [],
      interleaveTemplate: false,
      beatsOn: false,
      beats: []
    };
    row.directorPlan = {
      style: 'editorial',
      isCarousel: true,
      staticCarousel: true,
      editorialMode: true,
      allowSilent: true,
      editable: true,
      hookSource: row.hook || '',
      keyword: '',
      beats,
      total: Math.max(SLIDE_DUR, acc)
    };
    const attached = ECS?.attachToPlan?.(row) || null;
    if (Array.isArray(row.directorPlan.editorialSlides)) {
      row.directorPlan.editorialSlides.forEach(s => { s.transition = 'none'; });
    }
    log?.(`🖼️ Carrusel estático listo (${beats.length} láminas, sin transiciones ni videos del avatar${row.clips.length ? `, ${row.clips.length} imágenes` : ''}).`);
    return { ok: true, total: row.directorPlan.total, style: 'editorial', isCarousel: true, theme: attached?.theme?.id || '' };
  }

  async function prepare(i, { log } = {}) {
    const b = bridge();
    const row = b?.row(i);
    if (!row) return { ok: false, reason: 'No existe el reel' };
    if (isPlaceholderText(row.hook) && !String(row.problem || row.development || row.voiceover || '').trim()) {
      return { ok: false, reason: 'Este reel tiene solo el texto de ejemplo («Escribe aquí…»). Cargá un guion real primero.' };
    }
    // Cada nuevo armado rota la semilla para no repetir siempre el mismo video, página ni corte
    row.__buildNonce = (Number(row.__buildNonce) || 0) + 1;
    // Antes de rehacerlo: si cambiaste algo de lo que eligió, lo aprende. Después, las elecciones viejas sin premio se olvidan
    try { window.DirectorMind?.learnFromEdits(row, window.DirectorBrain?.nicheOf(row)); } catch (_) {}
    delete row.__dirSnapshot; // la foto vieja no sirve para el plan nuevo
    window.DirectorBrain?.forget(window.DirectorBrain.reelKey(row, i));
    const plan = planFor(row);
    // Los carruseles de feed son siempre estáticos: sin videos del avatar, sin B-roll de video y sin transiciones.
    if (isCarouselRow(row)) {
      return prepareStaticCarousel(i, row, plan, log);
    }
    if (!row.cfg?.reelLength && window.__reelsDirectorLength) row.cfg = { ...(row.cfg || {}), reelLength: window.__reelsDirectorLength() };
    // Por defecto el Director siempre usa las plantillas de estilo Editorial; las demás quedan disponibles si se eligen manualmente.
    const style = row.cfg?.directorStyle || 'editorial';
    // Material del cliente al día ANTES de mirar los videos propios (para descartar los usados o en la papelera)
    await fetchClientMedia(b.clientId?.()).catch(() => []);
    const own = ownVideoIndexes(row);
    const ownObjs = own.map(ix => b.videos()[ix]).filter(Boolean);
    // Avatar: si el reel ya trae un video de avatar (o se eligió el estilo), sus frases se intercalan con apoyo.
    const ownAvatar = row.avatarMode !== false && own.some(ix => window.AvatarAutopilot?.isAvatarVideo(b.videos()[ix]));
    // Clon digital: solo entra si tiene clips compatibles; si no encaja, se sigue con formato limpio sin avatar
    const cloneTurn = style === 'auto' && !own.length && row.avatarMode !== false && await hasAvatarClone();
    const selectedFormat = selectReelFormat(row, {
      ownVideos: ownObjs,
      hasMatchingAvatar: Boolean(ownAvatar || row.avatarMode === true || cloneTurn),
      hasVerifiedStory: Boolean(row.verifiedStory || row.isRealCase)
    });
    if (row.cfg) row.cfg.reelFormat = selectedFormat;
    else row.cfg = { reelFormat: selectedFormat };
    log?.(`🎯 Formato editorial elegido: ${REEL_FORMATS[selectedFormat].label}`);
    // ¿Aplicar el estilo «Editorial Carrusel» (misma estética que los carruseles + avatar si tiene)?
    const wantsEditorial = Boolean(window.EditorialCarouselStyle && (style === 'editorial' || style === 'clone_editorial' || style === 'auto'));
    // Helper: adapta los bloques editoriales (hook/screen/body/broll) para pedir Motion 3D contextual a DirectorDesign sin duplicar CTA
    const buildEditorialMotionCandidates = (targetBeats = [], keyword = '') => {
      if (!window.DirectorDesign?.buildBroll) return [];
      const adapted = (Array.isArray(targetBeats) ? targetBeats : [])
        .filter(bt => bt && bt.kind !== 'avatar' && bt.kind !== 'template' && bt.kind !== 'cta' && bt.kind !== 'close' && (bt.text || bt.sub))
        .map(bt => ({ ...bt, kind: 'broll', dur: Math.max(2.0, Number(bt.dur) || 3.0), text: String(bt.text || bt.sub || '').trim() }));
      if (!adapted.length) return [];
      const built = window.DirectorDesign.buildBroll(row, adapted, i, { keyword });
      return (built?.fx || []).filter(Boolean);
    };
    const finalizeEditorial = (res, { allowSilent = false } = {}) => {
      if (!res?.ok || !wantsEditorial || !row.directorPlan) return res;
      const ECS = window.EditorialCarouselStyle;
      const attached = ECS.attachToPlan(row);
      if (attached?.theme) {
        // Generar hasta 3 escenas Motion 3D editoriales limpias en las ventanas de respiro (nunca encimadas al texto ni al avatar)
        const existingAutoFx = (row.cfg?.dynamicFx || []).filter(f => {
          if (!f || !f.auto || !f.modelId) return false;
          if (f.keepInEditorial || f.autoFollowPopup) return false; // se preservan aparte sin pasar por breatheWindows
          const clean = window.DirectorDesign?.CLEAN_EDITORIAL_FX;
          return clean ? clean.has(f.modelId) : !/(save-this|follow|comment|dm|cta)/i.test(String(f.modelId || f.preset || ''));
        });
        const keptEditorialFx = (row.cfg?.dynamicFx || []).filter(f => f && (!f.auto && !f.autoDirector || f.keepInEditorial || f.autoFollowPopup));
        let candidateFx = existingAutoFx;
        if (!candidateFx.length) {
          candidateFx = buildEditorialMotionCandidates(row.directorPlan.beats || [], row.directorPlan.keyword);
        }
        const followBridge = row.directorPlan.followBridge || null;
        const rawBreatheFx = ECS.scheduleMotionInBreatheWindows(attached.slides || [], candidateFx, {
          maxCount: 3,
          breatheEnabled: row.cfg?.editorialBreathe !== false,
          holdRatio: Number(row.cfg?.editorialHoldRatio) || 0.60
        });
        const breatheFx = followBridge
          ? rawBreatheFx.filter(f => {
              const s0 = Number(f?.start) || 0;
              const e0 = s0 + (Number(f?.duration ?? f?.dur) || 2.5);
              return e0 <= Number(followBridge.start) + 0.1 || s0 >= Number(followBridge.end) - 0.1;
            })
          : rawBreatheFx;
        row.cfg = {
          ...(row.cfg || {}),
          // Escenas Motion 3D editoriales limpias + popup intencional de Seguinos en el puente de cierre + capas manuales
          dynamicFx: [...keptEditorialFx, ...breatheFx],
          stickers: (row.cfg?.stickers || []).filter(s => s && !s.auto && !s.autoDirector),
          ksElements: (row.cfg?.ksElements || []).filter(e => e && !e.auto && !e.autoDirector),
          interleaveTemplate: false,
          templateSegments: [],
          beatsOn: false,
          beats: []
        };
        if (allowSilent) row.directorPlan.allowSilent = true;
        log?.(`📰 Estilo editorial aplicado: «${attached.theme.name}» (${attached.slides.length} placas${breatheFx.length ? ` + ${breatheFx.length} Motion 3D` : ''})`);
      }
      return res;
    };
    // Modo OPCIONAL «Editorial + Mi Clon (armar frases)»: arma apertura/cierre con clips palabra por palabra + AVATAR en el cuerpo
    if (style === 'clone_editorial') {
      const clRes = await prepareCloneEditorial(i, row, plan, log, { finalizeEditorial }).catch(err => ({ ok: false, reason: err.message }));
      if (clRes?.ok) return clRes;
      log?.(`${clRes?.reason || 'Sin palabras de Mi Clon'} → sigo con Editorial Carrusel normal`);
    }
    // Si eligió «editorial» explícitamente, verificar si el cliente tiene avatar/clon para integrarlo
    const editorialHasAvatar = style === 'editorial' && row.avatarMode !== false && (ownAvatar || row.avatarMode === true || await hasAvatarClone());
    // Avatar + asistente: el avatar/clon abre y cierra, la asistente (voz gratis) explica sobre el apoyo
    const useAssistant = window.AssistantDirector && (
      style === 'asistente'
      || ((style === 'auto' || style === 'editorial') && !row.cfg?.avatarOnlyVoice && (row.cfg?.assistantVoiceProvider || row.cfg?.lastDirectorStyle === 'asistente' || (!ownAvatar && (row.avatarMode || cloneTurn || editorialHasAvatar))))
    );
    let skipForcedAvatar = false;
    if (useAssistant) {
      const r = await window.AssistantDirector.prepare(i, row, plan, log, assistantCtx()).catch(err => ({ ok: false, reason: err.message }));
      // Lote con voz: si la asistente no puede, sigue Producción Premium o Editorial Carrusel;
      // nunca el avatar solo con frases sueltas ni forzado cuando no encaja con el guion
      if (r.ok || (style === 'asistente' && !row.cfg?.directorFallback)) {
        if (r.ok) {
          attachNarrativePlan(row, { style: 'asistente', beats: row.directorPlan?.beats || [], total: r.total || row.directorPlan?.total || 0, wordTimings: (Array.isArray(r.wordTimings) && r.wordTimings.length ? r.wordTimings : row.voiceWordTimings) || [], hasOwnVideo: own.length > 0 });
          finalizeEditorial(r);
        }
        return r;
      }
      const noAvatarFit = /encaj|compat|gancho|avatar|clip|tema|frase|sin.*video/i.test(String(r.reason || ''));
      if ((style === 'auto' || style === 'editorial') && noAvatarFit && !ownAvatar) {
        skipForcedAvatar = true;
        row.cfg.reelFormat = selectReelFormat(row, { ownVideos: ownObjs, hasMatchingAvatar: false, hasVerifiedStory: Boolean(row.verifiedStory || row.isRealCase) });
        log?.(`${r.reason} → sin forzar avatar, sigo con formato ${REEL_FORMATS[row.cfg.reelFormat].label}`);
      } else {
        log?.(style === 'asistente' ? `${r.reason} → sigo con Producción Premium (voz + guion)` : `${r.reason} → sigo con Avatar + apoyo`);
      }
    }
    if (style === 'avatar' || ((style === 'auto' || style === 'editorial') && !skipForcedAvatar && (ownAvatar || row.avatarMode || cloneTurn || editorialHasAvatar))) {
      const r = await prepareAvatar(i, row, plan, log).catch(err => ({ ok: false, reason: err.message }));
      if (r.ok || style === 'avatar') return finalizeEditorial(r);
      log?.(`${r.reason} → sigo con formato limpio sin avatar`);
    }
    if (style === 'charla' || (style === 'auto' && own.length === 1 && Number(b.videos()[own[0]]?.duration) >= 8)) {
      if (own.length) {
        const r = await prepareCharla(i, row, own[0], plan, log).catch(err => ({ ok: false, reason: err.message }));
        if (r.ok || style === 'charla') return r;
        log?.(`${r.reason} → estilo editorial`);
      } else if (style === 'charla') {
        return { ok: false, reason: 'El estilo Charla necesita un video del cliente hablando a cámara' };
      }
    }
    // Estilo «Editorial Carrusel» sin avatar (cliente sin avatar aún, o ninguna frase encajó):
    // arma el reel con la misma estética exacta de los carruseles sobre B-roll / fotos veladas + voz opcional.
    if (wantsEditorial) {
      const edRes = await prepareEditorial(i, row, plan, log).catch(err => ({ ok: false, reason: err.message }));
      if (edRes?.ok) return edRes;
      log?.(`${edRes?.reason || 'Sin placas editoriales'} → sigo con Producción Premium`);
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
      const stockSkip = row.__fromStock && vDur > 6 ? Math.round((0.3 + Math.min(1.6, vDur * 0.2) * ((seedOf(`${row.id || ''}|${ix}|${Number(row.__buildNonce) || 0}`) % 100) / 100)) * 100) / 100 : 0;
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
    if (design) clips.forEach((c, n) => {
      if (n > 0) {
        c.transition = design.transitions[n % design.transitions.length] || 'none';
        c.sfx = 'none';
      }
    });

    row.clips = clips;
    row.directorPlan = { hookSource: row.hook || '', beats: plan.beats, keyword: plan.keyword, total: Number(t.toFixed(2)), design, editable: true, fromStock: Boolean(row.__fromStock) };
    attachNarrativePlan(row, { style: 'tarjetas', beats: plan.beats, total: Number(t.toFixed(2)), hasOwnVideo: own.length > 0 });
    delete row.__fromStock;
    row.cfg = {
      ...(row.cfg || {}),
      director: true,
      interleaveTemplate: false,
      // Todo lo que agrega el Director queda en las capas del editor: se puede mover, agrandar y editar
      // Diseño manual respetado: si ya hay widgets manuales, el Director no suma los suyos (no se enciman)
      dynamicFx: (() => { const man = (row.cfg?.dynamicFx || []).filter(f => f && !f.auto && !f.autoDirector); return man.length ? man : (design?.fx || []); })(),
      stickers: [...(row.cfg?.stickers || []).filter(s => !s.auto && !s.autoDirector), ...(design?.stickers || [])],
      beats: [{ id: `dir-hook-${i}`, kind: 'opener', emoji: '', text: plan.beats[0].text, start: 0.1, dur: Math.max(1, plan.beats[0].dur - 0.15),
        inAnim: 'fade-slide', outAnim: 'fade-slide', align: 'center', zone: 1, variant: 0, skin: 'rounded', tilt: 0, rain: false, scale: 1.45, maxTextW: 240 },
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
    await b.autoMusic?.(row.topicId || row.topic || '');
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

  /** Estilo «Editorial Carrusel» sin avatar: secuencia de placas editoriales 01/N..N/N sobre B-roll velado + voz opcional. */
  async function prepareEditorial(i, row, plan, log) {
    const b = bridge();
    const ECS = window.EditorialCarouselStyle;
    if (!ECS) return { ok: false, reason: 'Falta el módulo Editorial Carrusel' };
    const beats = ECS.buildEditorialPlanBeats(row, plan);
    if (!beats.length) return { ok: false, reason: 'El guion no tiene contenido para las placas editoriales' };

    // Voz opcional por placa (si VoxStudio está disponible): ajusta la duración de cada placa a la voz
    let allowSilent = false;
    let voiceFile = null;
    const voiceParts = [];
    if (window.VoxPanel?.generateVoiceFile && row.cfg?.editorialVoice !== false) {
      const voiceName = row.cfg?.assistantVoice || 'Kore';
      const voiceStyle = row.cfg?.assistantVoiceStyle || 'Tono natural, conversacional, cercano y humano, con fluidez y calidez.';
      const provider = row.cfg?.assistantVoiceProvider === 'gemini' ? 'gemini' : 'free';
      const AC = window.AudioContext || window.webkitAudioContext;
      const decodeBuf = async f => {
        const ac = new AC();
        try { return await ac.decodeAudioData(await f.arrayBuffer()); } finally { ac.close?.().catch?.(() => {}); }
      };
      let voiceOkAll = true;
      const prepSpeak = s => String(s || '')
        .replace(/([0-9#*])\uFE0F?\u20E3/g, '$1.')
        .replace(/[\u20E3\uFE0F\uFE0E\u200D\uFFFD]/g, '')
        .replace(/[\u2010\u2011\u2012]/g, '-')
        .replace(/[🎁👇💬📌«»""]/gu, '')
        .replace(/(\d)\s*-\s*(?=\d)/g, '$1, ')
        .replace(/\s*[—–]\s*/g, ', ')
        .replace(/\s+-\s+/g, ', ')
        .replace(/([\p{L}])-(?=[\p{L}])/gu, '$1 ')
        .replace(/\s+/g, ' ')
        .trim();
      const normSpeak = s => prepSpeak(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
      let lastSpokenNorm = '';
      for (let k = 0; k < beats.length; k++) {
        const headClean = prepSpeak(beats[k].text || '');
        let subClean = prepSpeak(beats[k].sub || '');
        const hNorm = normSpeak(headClean);
        const sNorm = normSpeak(subClean);
        // Evitar repetir la misma frase o el mismo CTA ("Comentá PAUSA" dos veces seguidas)
        if (sNorm && hNorm && (sNorm === hNorm || hNorm.includes(sNorm) || (/^comenta\s+\w+/.test(sNorm) && /^comenta\s+\w+/.test(hNorm)))) {
          subClean = '';
        }
        const headEnd = /[.!?,;:]$/.test(headClean) ? '' : (subClean && !/^[¿¡]/.test(subClean) ? ': ' : '. ');
        let speakTxt = (headClean && subClean ? `${headClean}${headEnd}${subClean}` : (headClean || subClean)).trim();
        speakTxt = speakTxt.replace(/\b(coment[aá]\s+\p{L}{2,20})\b[.,;\s]+(?:y\s+(?:otra\s+vez\s+)?)?\1\b/giu, '$1');
        if (normSpeak(speakTxt) && normSpeak(speakTxt) === lastSpokenNorm) { voiceParts.push(null); continue; }
        lastSpokenNorm = normSpeak(speakTxt);
        if (!speakTxt || speakTxt.length < 4) { voiceParts.push(null); continue; }
        log?.(`🎙️ Voz editorial placa ${k + 1}/${beats.length}…`);
        let f = null;
        for (let a = 0; a < 2 && !f; a++) {
          try { f = await window.VoxPanel.generateVoiceFile(speakTxt, voiceName, voiceStyle, { provider }); }
          catch { await new Promise(r => setTimeout(r, 900)); }
        }
        if (!f || !AC) { voiceOkAll = false; break; }
        try {
          const rawBuf = await decodeBuf(f);
          const trimmed = window.AssistantDirector?.trimAudioSilence?.(rawBuf) || { buffer: rawBuf, dur: rawBuf.duration };
          voiceParts.push({ buf: trimmed.buffer, dur: trimmed.dur });
          beats[k].dur = Number(Math.max(1.6, trimmed.dur + 0.09).toFixed(2));
        } catch {
          voiceOkAll = false;
          break;
        }
      }
      if (voiceOkAll && voiceParts.some(Boolean) && window.AssistantDirector?.encodeWav) {
        let cursor = 0;
        beats.forEach(bt => { bt.start = Number(cursor.toFixed(2)); cursor += bt.dur; });
        const firstBuf = voiceParts.find(Boolean).buf;
        const rate = firstBuf.sampleRate;
        const out = new Float32Array(Math.ceil(cursor * rate));
        voiceParts.forEach((vp, k) => {
          if (!vp) return;
          const src = vp.buf.getChannelData(0);
          const off = Math.round(((Number(beats[k].start) || 0) + 0.03) * rate);
          for (let j = 0; j < src.length && off + j < out.length; j++) out[off + j] += src[j];
        });
        voiceFile = new File([window.AssistantDirector.encodeWav(out, rate)], `editorial-${Date.now().toString(36)}.wav`, { type: 'audio/wav' });
      } else {
        allowSilent = true;
      }
    } else {
      allowSilent = true;
    }

    let cursor = 0;
    beats.forEach(bt => { bt.start = Number(cursor.toFixed(2)); cursor += bt.dur; });
    const total = Number(cursor.toFixed(2));

    // Material de fondo sutil (cliente o stock curado por frase; si no hay, fondo editorial limpio)
    const MAX_CLIPS = 4;
    const phrases = beats.map(x => x.text).filter(Boolean);
    const vids = await gatherVideos(i, Math.min(MAX_CLIPS, beats.length), log, { ignoreOwn: false, phrases }).catch(() => []);
    if (!vids.length) log?.('Sin videos de apoyo: armo fondo editorial puro');
    const clips = [];
    if (vids.length) {
      let k = 0;
      const target = total / vids.length;
      for (let v = 0; v < vids.length && k < beats.length; v++) {
        const ix = vids[v];
        const vDur = Number(b.videos()[ix]?.duration) || 6;
        const full = Math.max(1, vDur - 0.4);
        const isLast = v === vids.length - 1;
        let dur = 0;
        while (k < beats.length) {
          const next = beats[k].dur;
          if (dur > 0 && (dur + next > full - 0.05 || (!isLast && dur >= target - 0.4))) break;
          dur += next; k++;
        }
        clips.push({ type: 'video', mediaIndex: ix, trimStart: 0, trimEnd: Number(Math.min(full, Math.max(1, dur)).toFixed(2)), muted: true, transition: v > 0 ? 'crossfade' : 'none', sfx: 'none' });
      }
      while (k < beats.length && clips.length < 6) {
        const ix = b.cloneVideo(vids[clips.length % vids.length]);
        const full = Math.max(1, (Number(b.videos()[ix]?.duration) || 6) - 0.4);
        let dur = 0;
        while (k < beats.length && (dur === 0 || dur + beats[k].dur <= full - 0.05)) { dur += beats[k].dur; k++; }
        clips.push({ type: 'video', mediaIndex: ix, trimStart: 0, trimEnd: Number(Math.min(full, Math.max(1, dur)).toFixed(2)), muted: true, transition: 'crossfade', sfx: 'none' });
      }
    }

    const sfx = [
      { id: `ed-sfx-open-${i}`, preset: 'sub-drop', time: 0.04, auto: true, autoDirector: true },
      ...(beats.length >= 3 ? [{ id: `ed-sfx-mid-${i}`, preset: 'soft-whoosh-dark', time: Math.max(3.6, Number(beats[Math.floor(beats.length / 2)].start) || 6), auto: true, autoDirector: true }] : []),
      ...(beats.length >= 2 ? [{ id: `ed-sfx-end-${i}`, preset: 'check-crystal', time: Math.max(7.2, Number(beats[beats.length - 1].start) || total - 3), auto: true, autoDirector: true }] : [])
    ].slice(0, 3);

    row.clips = clips;
    row.avatarMode = false;
    row.directorPlan = {
      style: 'editorial',
      editorialMode: true,
      allowSilent,
      editable: true,
      hookSource: row.hook || '',
      keyword: plan.keyword,
      beats,
      total: clips.length ? Number(clips.reduce((a, c) => a + (c.trimEnd - c.trimStart), 0).toFixed(2)) : total
    };
    const attached = ECS.attachToPlan(row);
    // Agregar automáticamente hasta 3 escenas Motion 3D editoriales en las ventanas de respiro entre placas
    const motionAdaptedBeats = beats
      .filter(bt => bt && bt.kind !== 'avatar' && bt.kind !== 'template' && bt.kind !== 'cta' && bt.kind !== 'close' && (bt.text || bt.sub))
      .map(bt => ({ ...bt, kind: 'broll', dur: Math.max(2.0, Number(bt.dur) || 3.0), text: String(bt.text || bt.sub || '').trim() }));
    const builtArt = motionAdaptedBeats.length
      ? (window.DirectorDesign?.buildBroll?.(row, motionAdaptedBeats, i, { keyword: plan.keyword }) || { fx: [] })
      : { fx: [] };
    const breatheFx = ECS.scheduleMotionInBreatheWindows(attached?.slides || [], builtArt.fx || [], {
      maxCount: 3,
      breatheEnabled: row.cfg?.editorialBreathe !== false,
      holdRatio: Number(row.cfg?.editorialHoldRatio) || 0.60
    });
    attachNarrativePlan(row, { style: 'editorial', beats, total: row.directorPlan.total, hasOwnVideo: false });
    row.cfg = {
      ...(row.cfg || {}),
      director: true,
      interleaveTemplate: false,
      templateSegments: [],
      beatsOn: false,
      beats: [],
      dynamicFx: [...(row.cfg?.dynamicFx || []).filter(f => f && !f.auto && !f.autoDirector), ...breatheFx],
      stickers: (row.cfg?.stickers || []).filter(s => s && !s.auto && !s.autoDirector),
      ksElements: (row.cfg?.ksElements || []).filter(e => e && !e.auto && !e.autoDirector),
      extraTexts: (row.cfg?.extraTexts || []).filter(x => !x.autoRevealStage),
      customSfx: [...(row.cfg?.customSfx || []).filter(s => !s.auto && !s.autoFx && !s.autoDirector), ...sfx],
      duration: row.directorPlan.total,
      speed: 1,
      directorShade: 0.08
    };
    delete row.cfg.durationMode;
    delete row.cfg.layoutSig;
    if (voiceFile && window.StudioAudio?.setGeneratedVoiceAndSubtitles) {
      await window.StudioAudio.setGeneratedVoiceAndSubtitles(i, {
        file: voiceFile,
        scriptText: beats.map(x => [x.text, x.sub].filter(Boolean).join(' ')).join(' '),
        wordTimings: []
      }).catch(() => {});
    }
    await b.autoMusic?.(row.topicId || row.topic || '');
    b.refresh(i);
    log?.(`📰 Reel editorial armado con «${attached?.theme?.name || 'Editorial'}» (${attached?.slides?.length || beats.length} placas${allowSilent ? ', música' : ', voz + música'})`);
    return { ok: true, total: row.directorPlan.total, style: 'editorial' };
  }

  /**
   * Modo OPCIONAL «Editorial + Mi Clon (armar frases)»:
   * Busca clips palabra por palabra grabados en Mi Clon, arma un saludo inicial y/o el cierre
   * («Gracias por quedarte hasta el final») uniendo los clips reales del cliente, y en el medio
   * reproduce el reel Editorial Carrusel ágil con Motion 3D y voz femenina.
   */
  const isPlaceholderText = t => /^(escribe aqu[ií] una frase|tu t[ií]tulo aqu[ií]|desarrolla aqu[ií] la idea)/i.test(String(t || '').trim());

  async function prepareCloneEditorial(i, row, plan, log, { finalizeEditorial } = {}) {
    const b = bridge();
    const ECS = window.EditorialCarouselStyle;
    const id = b.clientId?.();
    if (!ECS || !id) return { ok: false, reason: 'Sin cliente para armar frases con Mi Clon' };
    const allMedia = await fetchClientMedia(id).catch(() => []);
    const allCloneClips = allMedia.filter(x => x && x.kind === 'video' && (x.category === 'mi_clon' || x.groupId === 'folder_mi_clon' || x.isCloneVideo) && x.url);
    const wordClips = allCloneClips.filter(x => x.cloneUnit === 'palabra');
    if (!wordClips.length) return { ok: false, reason: 'No hay palabras sueltas grabadas en Mi Clon' };

    // Precalcular mapa de conectores entre todos los videos del clon del cliente
    const cloneGraph = ECS.buildCloneConnectorGraph(allCloneClips);
    log?.(`🧬 Conectores de Mi Clon listos (${cloneGraph.nodes} clips · ${cloneGraph.totalEdges} uniones válidas)`);

    const greetingOptions = ['Hola como estas', 'Buen dia', 'Buenas', 'Hola'];
    const closingOptions = ['Gracias por quedarte hasta el final', 'Gracias'];
    const openSeq = greetingOptions.map(p => ECS.matchCloneWordSequence(p, wordClips)).find(s => s.length) || [];
    const closeSeq = closingOptions.map(p => ECS.matchCloneWordSequence(p, wordClips)).find(s => s.length) || [];
    if (!openSeq.length && !closeSeq.length) {
      return { ok: false, reason: 'Las palabras grabadas en Mi Clon todavía no alcanzan para armar una frase' };
    }

    // Armar primero el cuerpo usando el AVATAR del cliente si está disponible (sino Editorial Carrusel ágil)
    let edRes = null;
    if (window.AssistantDirector && row.avatarMode !== false) {
      try {
        const avRes = await window.AssistantDirector.prepare(i, row, plan, log, assistantCtx());
        if (avRes?.ok) {
          attachNarrativePlan(row, { style: 'asistente', beats: row.directorPlan?.beats || [], total: avRes.total || row.directorPlan?.total || 0, wordTimings: (Array.isArray(avRes.wordTimings) && avRes.wordTimings.length ? avRes.wordTimings : row.voiceWordTimings) || [], hasOwnVideo: false });
          if (typeof finalizeEditorial === 'function') finalizeEditorial(avRes);
          edRes = avRes;
          log?.('🧑‍💼 Cuerpo de «Editorial + Mi Clon» armado CON tu avatar + placas + Motion 3D');
        }
      } catch {}
    }
    if (!edRes?.ok) {
      edRes = await prepareEditorial(i, row, plan, log);
    }
    if (!edRes?.ok) return edRes;

    const loadSeq = async (seq, tag) => {
      const files = [];
      const meta = [];
      for (const c of seq) {
        try {
          const blob = await blobFrom(c.url, '/api/agency/admin/media-proxy');
          files.push(new File([blob], `clon-${tag}-${String(c.filename || 'w.mp4').replace(/^clon-/i, '')}`, { type: 'video/mp4' }));
          meta.push(c);
        } catch {}
      }
      if (!files.length) return [];
      const ixs = await b.addVideos(files);
      return ixs.map((ix, k) => {
        const v = b.videos()[ix];
        const srcMeta = meta[k] || {};
        if (v) { v.isAvatar = true; v.singlePhrase = true; v.avatarPhrase = srcMeta.clonePhrase || srcMeta.avatarPhrase || ''; }
        const edge = ECS.computeWordClipTrim(srcMeta, Number(v?.duration) || 0.85);
        return {
          mediaIndex: ix,
          trimStart: edge.trimStart,
          trimEnd: edge.trimEnd,
          dur: edge.dur,
          text: srcMeta.clonePhrase || srcMeta.avatarPhrase || '',
          id: srcMeta.id || srcMeta.filename || ''
        };
      });
    };

    const openLoaded = openSeq.length ? await loadSeq(openSeq, 'open') : [];
    const closeLoaded = closeSeq.length ? await loadSeq(closeSeq, 'close') : [];
    if (!openLoaded.length && !closeLoaded.length) return edRes;

    const newClips = [];
    const newBeats = [];
    const subs = { ...(row.directorPlan?.subs || {}) };
    let t = 0;
    const pushWordClips = (arr, role) => {
      for (const item of arr) {
        newClips.push({
          type: 'video',
          mediaIndex: item.mediaIndex,
          trimStart: item.trimStart,
          trimEnd: item.trimEnd,
          avatar: true,
          avatarPhrase: 1,
          isCloneWord: true,
          transition: 'none',
          sfx: 'none'
        });
        newBeats.push({
          kind: 'avatar',
          role,
          isCloneWord: true,
          skipAutoSubs: true,
          start: Number(t.toFixed(2)),
          dur: item.dur,
          src: item.trimStart,
          mediaIndex: item.mediaIndex,
          text: '',
          sub: ''
        });
        // No cargar subs duplicados en clips de palabra de Mi Clon (ya traen texto quemado en el video)
        delete subs[item.mediaIndex];
        t += item.dur;
      }
    };

    pushWordClips(openLoaded, 'opener');
    const shift = Number(t.toFixed(2));
    for (const c of (row.clips || [])) newClips.push(c);
    for (const bt of (row.directorPlan?.beats || [])) {
      newBeats.push({ ...bt, start: Number(((Number(bt.start) || 0) + shift).toFixed(2)) });
    }
    const clipsBodyDur = (row.clips || []).reduce((a, c) => a + Math.max(0.2, (Number(c.trimEnd) || Number(c.duration) || 0) - (Number(c.trimStart) || 0)), 0);
    const beatsBodyEnd = newBeats.reduce((m, x) => Math.max(m, (Number(x.start) || 0) + (Number(x.dur) || 0)), shift);
    t = Math.max(beatsBodyEnd, shift + clipsBodyDur);
    pushWordClips(closeLoaded, 'closer');

    const exactClipsTotal = newClips.reduce((a, c) => a + Math.max(0.2, (Number(c.trimEnd) || Number(c.duration) || 0) - (Number(c.trimStart) || 0)), 0);
    const finalTotal = Number(Math.max(t, exactClipsTotal).toFixed(2));

    row.clips = newClips;
    row.avatarMode = true;
    row.directorPlan = {
      ...row.directorPlan,
      style: 'clone_editorial',
      editorialMode: true,
      beats: newBeats,
      subs,
      total: finalTotal,
      cloneConnectorGraph: { nodes: cloneGraph.nodes, totalEdges: cloneGraph.totalEdges },
      voiceSpans: Array.isArray(row.directorPlan?.voiceSpans)
        ? row.directorPlan.voiceSpans.map(vs => ({ ...vs, at: Number(((Number(vs.at) || 0) + shift).toFixed(2)) }))
        : undefined,
      clonePhrasesBuilt: [
        ...(openLoaded.length ? [openLoaded.map(x => x.text).join(' ')] : []),
        ...(closeLoaded.length ? [closeLoaded.map(x => x.text).join(' ')] : [])
      ]
    };
    const attached = ECS.attachToPlan(row);
    // Desplazar también el Motion 3D y SFX al nuevo reloj con la apertura de Mi Clon
    row.cfg.dynamicFx = (row.cfg.dynamicFx || []).map(f => f?.editorialMotion ? { ...f, start: Number(((Number(f.start) || 0) + shift).toFixed(2)) } : f);
    row.cfg.customSfx = (row.cfg.customSfx || []).map(s => s?.autoDirector ? { ...s, time: Number(((Number(s.time) || 0) + shift).toFixed(2)) } : s);
    row.cfg.duration = finalTotal;
    if (shift > 0 && row.voice) {
      row.voiceClips = Array.isArray(row.voiceClips) && row.voiceClips.length
        ? row.voiceClips.map(vc => ({ ...vc, start: Number(((Number(vc.start) || 0) + shift).toFixed(2)) }))
        : [{ start: shift, srcIn: 0, dur: null }];
    }
    if (shift > 0 && Array.isArray(row.subtitles) && row.subtitles.length) {
      row.subtitles = row.subtitles.map(sb => ({
        ...sb,
        start: Number(((Number(sb.start) || 0) + shift).toFixed(2)),
        end: Number(((Number(sb.end) || 0) + shift).toFixed(2))
      }));
    }
    log?.(`🧪 Mi Clon armó frases reales: ${row.directorPlan.clonePhrasesBuilt.map(p => `"${p}"`).join(' · ')} (${attached?.slides?.length || 0} placas · ${finalTotal}s)`);
    b.refresh(i);
    return { ok: true, total: finalTotal, style: 'clone_editorial' };
  }

  function draw(ctx, row, t, W, H, opts = {}) {
    const plan = row?.directorPlan;
    if (!plan?.beats?.length) return;
    if (plan.editorialMode && window.EditorialCarouselStyle?.drawFrame) {
      window.EditorialCarouselStyle.drawFrame(ctx, row, plan, t, W, H, { ...opts, row });
      return;
    }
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
    delete c.editorialTheme;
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
  /** Diálogo al activar el Director: estilo, duración y de quién es la voz. Aplica la elección a todas las filas. */
  function askDirectorStart() {
    const dlg = document.getElementById('directorStartDialog');
    if (!dlg?.showModal) return Promise.resolve(true);
    const $ = id => document.getElementById(id);
    const style = $('directorStartStyle'), len = $('directorStartLength'), voice = $('directorStartVoice');
    const curStyle = $('directorStyleSelect')?.value || 'editorial';
    if (style) style.value = curStyle;
    if (len) len.value = $('directorLengthSelect')?.value || 'corto';
    let savedVoice = 'avatar';
    try { savedVoice = localStorage.getItem('ks-director-voice') || (curStyle === 'asistente' ? 'free' : 'avatar'); } catch {}
    if (voice) voice.value = ['avatar', 'free', 'gemini'].includes(savedVoice) ? savedVoice : 'avatar';
    // Guiones de otro tema (p. ej. marketing con un cliente de trading): ofrecer cambiarlos antes de armar
    const F = window.__reelsFactory;
    const off = F?.offTopicRows?.() || [];
    const topicWrap = $('directorStartTopicWrap');
    if (topicWrap) {
      topicWrap.hidden = !off.length;
      const t = F?.clientTopicId?.() || '';
      const label = window.ReelsIdeaLibrary?.themes?.find(x => x.id === t)?.label || t;
      if ($('directorStartTopicText')) $('directorStartTopicText').textContent = `Cambiar ${off.length} guion(es) de otro tema por guiones de ${label} (el rubro del cliente)`;
      if ($('directorStartTopic')) $('directorStartTopic').checked = true;
    }
    // Si todos los guiones actuales ya se armaron, ofrecer y tildar "traer guiones nuevos" para no repetir siempre el mismo reel
    const freshWrap = $('directorStartFreshWrap');
    const freshChk = $('directorStartFresh');
    const allBuilt = (() => {
      const b = bridge();
      let total = 0, built = 0;
      for (let k = 0; b?.row(k); k++) {
        total++;
        const r = b.row(k);
        if (r?.directorPlan?.beats?.length || ['listo', 'entregado'].includes(r?.production?.stage)) built++;
      }
      return total > 0 && built === total;
    })();
    if (freshWrap) freshWrap.hidden = !allBuilt;
    if (freshChk) freshChk.checked = allBuilt;
    // La voz solo importa cuando el video lleva avatar
    const syncVoice = () => {
      const show = ['editorial', 'clone_editorial', 'auto', 'avatar', 'asistente'].includes(style?.value);
      if ($('directorStartVoiceWrap')) $('directorStartVoiceWrap').hidden = !show;
      if ($('directorStartVoiceNote')) $('directorStartVoiceNote').hidden = !show;
    };
    if (style) style.onchange = syncVoice;
    syncVoice();
    return new Promise(resolve => {
      let done = false;
      const finish = ok => {
        if (done) return;
        done = true;
        dlg.removeEventListener('close', onClose);
        if (dlg.open) dlg.close();
        if (ok && off.length && $('directorStartTopic')?.checked) F?.replaceScriptsForClient?.();
        if (ok) applyDirectorStart(style?.value || 'editorial', len?.value || 'corto', voice?.value || 'avatar');
        resolve(ok ? { ok: true, rotateScripts: Boolean(allBuilt && $('directorStartFresh')?.checked) } : false);
      };
      const onClose = () => finish(false);
      dlg.addEventListener('close', onClose);
      if ($('directorStartConfirm')) $('directorStartConfirm').onclick = () => finish(true);
      if ($('directorStartCancel')) $('directorStartCancel').onclick = () => finish(false);
      if ($('directorStartClose')) $('directorStartClose').onclick = () => finish(false);
      try { if (!dlg.open) dlg.showModal(); } catch { finish(false); }
    });
  }

  function applyDirectorStart(styleIn, length, voice) {
    // La voz decide avatar o asistente: «toda la voz del avatar» = solo sus videos; voz gratis/Gemini = asistente
    let style = styleIn;
    if (style === 'avatar' && voice !== 'avatar') style = 'asistente';
    else if (style === 'asistente' && voice === 'avatar') style = 'avatar';
    try { localStorage.setItem('ks-director-voice', voice); } catch {}
    const sel = document.getElementById('directorStyleSelect');
    if (sel) sel.value = style;
    const lenSel = document.getElementById('directorLengthSelect');
    if (lenSel) { lenSel.value = length; try { localStorage.setItem('ks-director-length', length); } catch {} }
    const dur = document.getElementById('aiTargetDuration');
    if (dur) dur.value = length;
    const b = bridge();
    for (let i = 0; b?.row(i); i++) {
      const row = b.row(i);
      const cfg = { ...(row.cfg || {}), directorStyle: style, reelLength: length };
      if (voice === 'avatar') { delete cfg.assistantVoiceProvider; if (style === 'auto' || style === 'editorial' || style === 'clone_editorial') cfg.avatarOnlyVoice = true; else delete cfg.avatarOnlyVoice; }
      else { cfg.assistantVoiceProvider = voice; delete cfg.avatarOnlyVoice; }
      row.cfg = cfg;
      // La voz que había grabado la asistente no puede quedar sonando encima del avatar
      if (row.directorPlan?.style === 'asistente' && voice === 'avatar') {
        for (const k of ['voice', 'voiceClips', '_voiceMapClips', 'voiceCutCues', 'voiceWordTimings', 'voiceWordTimingsSrc', '_voiceWordsSig']) delete row[k];
        if (row.subtitlesSource === 'voice') { row.subtitles = []; delete row.subtitlesSource; }
      }
      delete row.directorPlan;
    }
    b?.refresh?.(0);
  }

  function bindUi() {
    const tg = document.getElementById('directorModeToggle');
    // Activar el Director: los guiones quedan en su lugar y la AI Video Factory arma cada video (cola + control de calidad)
    if (tg) tg.onchange = async () => {
      if (tg.checked) {
        // Antes de armar nada, preguntar estilo, duración y voz; si cancela, el Director queda apagado
        const started = await askDirectorStart();
        if (!started) { tg.checked = false; return; }
        const rotateScripts = Boolean(started && typeof started === 'object' && started.rotateScripts);
        window.__reelsDirectorArmed = true;
        try { localStorage.setItem('ks-director-mode', '1'); } catch {}
        window.__reelsSetDirectorMode?.(true);
        const st = document.getElementById('factoryStatus');
        const say = m => { if (st) st.textContent = m; };
        const r = await window.__reelsFactory?.produceRows?.({ force: true, autoScripts: true, autoExport: true, rotateScripts }).catch(err => ({ ok: false, reason: err?.message || String(err) }));
        if (r?.busy) say('⏳ Ya hay un lote en marcha: esperá a que termine.');
        else if (r?.ok === false && r?.reason) say(`⚠️ ${r.reason}`);
        else if (r && !r.count) say('⚠️ No había guiones ni biblioteca disponible para armar el lote.');
        return;
      }
      window.__reelsDirectorArmed = false; // solo arma reels si el usuario lo activó en esta sesión
      try { localStorage.setItem('ks-director-mode', '0'); } catch {}
      window.__reelsSetDirectorMode?.(false);
      return undirectAll();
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
      btn.closest('details')?.removeAttribute('open');
      btn.disabled = true;
      // Con la AI Video Factory disponible, «armar todos» pasa por su cola (estados, control de calidad, reintentos)
      const F = window.__reelsFactory;
      if (F?.produceRows) {
        window.__reelsDirectorArmed = true;
        window.__reelsSetDirectorMode?.(true);
        const r = await F.produceRows({ force: true, autoScripts: true, autoExport: true }).catch(err => ({ ok: false, reason: err.message }));
        btn.disabled = false;
        if (r?.busy) say('⏳ Ya hay un lote en marcha: esperá a que termine.');
        else if (r?.ok === false && r?.reason) say(`⚠️ ${r.reason}`);
        else if (!r?.count) say('⚠️ No había guiones ni biblioteca disponible para armar el lote.');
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

  /** Activar el Director desde otro lado (tablero de la Factory): pregunta y después arma. */
  async function start() {
    const started = await askDirectorStart();
    if (!started) return false;
    const rotateScripts = Boolean(started && typeof started === 'object' && started.rotateScripts);
    const tg = document.getElementById('directorModeToggle');
    if (tg) tg.checked = true;
    try { localStorage.setItem('ks-director-mode', '1'); } catch {}
    window.__reelsDirectorArmed = true;
    window.__reelsSetDirectorMode?.(true);
    const st = document.getElementById('factoryStatus');
    const say = m => { if (st) st.textContent = m; };
    window.__reelsFactory?.produceRows?.({ force: true, autoScripts: true, autoExport: true, rotateScripts })
      .then(r => {
        if (r?.busy) say('⏳ Ya hay un lote en marcha: esperá a que termine.');
        else if (r?.ok === false && r?.reason) say(`⚠️ ${r.reason}`);
        else if (r && !r.count) say('⚠️ No había guiones ni biblioteca disponible para armar el lote.');
      })
      .catch(err => say(`⚠️ ${err?.message || err}`));
    return true;
  }

  window.ReelDirector = Object.freeze({
    REEL_FORMATS,
    selectReelFormat,
    start,
    planFor,
    prepare,
    draw,
    isOn: row => Boolean(row?.cfg?.director && row?.directorPlan?.beats?.length)
  });
})();
