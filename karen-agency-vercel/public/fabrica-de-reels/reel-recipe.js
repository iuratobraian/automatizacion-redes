/* reel-recipe.js — Recetas de reel: crear reels con un JSON, sin abrir el editor.
 *
 * Una "receta" describe uno o varios reels en lenguaje de producción (guion, plantilla, fuentes,
 * transiciones, dinamismo, escenas de Motion Studio, música). La Fábrica la valida y la arma con
 * su mismo motor, así que todo lo que se mejore en el editor le llega también a las recetas.
 *
 *   window.ReelRecipe.catalog()            → valores válidos (plantillas, fuentes, transiciones…)
 *   window.ReelRecipe.validate(receta)     → { ok, errors, warnings, recipe }  (normalizada)
 *   await window.ReelRecipe.apply(receta)  → arma los reels en la Fábrica (reemplaza la lista)
 *   await window.ReelRecipe.preview(i)     → hoja de contacto PNG (dataURL) del reel i
 *
 * Lo usa tools/fabrica-receta.mjs (línea de comandos para agentes de IA). Guía completa:
 * .agent/skills/fabrica-reel-recipe/SKILL.md
 */
(() => {
  'use strict';

  const VERSION = 1;
  const SCENE_TYPES = {
    lista: 'ms-list', checklist: 'ms-checklist', contador: 'ms-counter', encuesta: 'ms-poll',
    versus: 'ms-versus', sello: 'ms-stamp', cita: 'ms-quote', comenta: 'ms-keyword-cta', pasos: 'ms-steps'
  };
  const DYN_KEYS = ['punch', 'keyword', 'beatSync', 'storyBar', 'breathe'];
  const SCRIPT_FIELDS = {
    gancho: 'hook', gancho2: 'hook2', puente: 'bridge', problema: 'problem', desarrollo: 'development',
    valor: 'value', solucion: 'solution', aplicacion: 'application', pregunta: 'question', cta: 'cta',
    revelacion: 'reveal', palabraClave: 'commentKeyword', etiqueta: 'badge', descripcion: 'description', hashtags: 'hashtags'
  };

  const P = () => window.ReelPresets;
  const F = () => window.ReelsFactory;
  const S = () => window.ReelStudio;

  function catalog() {
    const p = P() || {};
    const ids = list => (list || []).map(x => ({ id: x.id, label: x.label }));
    return {
      version: VERSION,
      plantillas: (p.templates || []).map(t => ({ id: t.id, label: t.label, categoria: t.category, dinamica: Boolean(t.dynamicLayout) })),
      fuentes: (p.fonts || []).map(f => ({ id: f.id, label: f.label, cursiva: Boolean(f.script) })),
      paletas: ids(p.palettes),
      transiciones: ids((p.clipTransitions || []).filter(x => x.id !== 'none')).concat([{ id: 'auto', label: 'Automática (alterna direcciones)' }]),
      animacionesTexto: ids(p.transitions),
      modosTexto: ids(p.textModes),
      camaras: ids(p.cameraMotions),
      musica: (window.ReelMusic?.tracks || []).map(t => ({ id: t.id, label: t.label, bpm: t.bpm })),
      dinamismo: DYN_KEYS,
      escenas: Object.keys(SCENE_TYPES),
      widgets: (window.DynamicFX?.CATALOG || []).map(c => ({ id: c.id, label: c.label, categoria: c.category })),
      camposGuion: [...Object.keys(SCRIPT_FIELDS), 'mensajes']
    };
  }

  // Sugerencia "¿quisiste decir…?" para un id mal escrito
  function closest(id, list) {
    const a = String(id || '').toLowerCase();
    const lev = (x, y) => {
      const d = Array.from({ length: x.length + 1 }, (_, i) => [i]);
      for (let j = 1; j <= y.length; j++) d[0][j] = j;
      for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
      }
      return d[x.length][y.length];
    };
    let best = '', score = Infinity;
    list.forEach(b => {
      const s = String(b).toLowerCase();
      let pre = 0;
      while (pre < a.length && pre < s.length && a[pre] === s[pre]) pre++;
      const sc = s.includes(a) || a.includes(s) ? Math.abs(s.length - a.length) * 0.5 : pre >= 5 ? 1.5 : lev(a, s);
      if (sc < score) { score = sc; best = b; }
    });
    return score <= Math.max(3, a.length * 0.5) ? best : '';
  }

  function validate(input) {
    const errors = [];
    const warnings = [];
    let recipe;
    try { recipe = typeof input === 'string' ? JSON.parse(input) : JSON.parse(JSON.stringify(input || {})); }
    catch (e) { return { ok: false, errors: [`JSON inválido: ${e.message}`], warnings, recipe: null }; }
    const cat = catalog();
    const tplIds = cat.plantillas.map(x => x.id);
    const fontIds = cat.fuentes.map(x => x.id);
    const txIds = cat.transiciones.map(x => x.id);
    const camIds = cat.camaras.map(x => x.id);
    const palIds = cat.paletas.map(x => x.id);
    const musicIds = cat.musica.map(x => x.id);
    const widgetIds = cat.widgets.map(x => x.id);
    const check = (val, ids, where, fallback) => {
      if (val === undefined || val === null || val === '' || val === 'auto') return val === 'auto' ? 'auto' : undefined;
      const resolved = ids === tplIds ? (P()?.resolveStyleId?.(val) || val) : val;
      if (ids.includes(resolved)) return resolved;
      const hint = closest(val, ids);
      if (fallback !== undefined) { warnings.push(`${where}: "${val}" no existe${hint ? ` (¿"${hint}"?)` : ''}; se usa ${fallback === 'auto' ? 'automático' : `"${fallback}"`}.`); return fallback; }
      errors.push(`${where}: "${val}" no existe${hint ? ` (¿quisiste decir "${hint}"?)` : ''}.`);
      return undefined;
    };

    if (!Array.isArray(recipe.reels) || !recipe.reels.length) errors.push('Falta "reels": una lista con al menos un reel.');
    if (recipe.reels?.length > 25) errors.push('Máximo 25 reels por receta.');
    recipe.musica = check(recipe.musica, musicIds, 'musica', undefined);

    (recipe.reels || []).forEach((r, n) => {
      const at = `reels[${n}]`;
      if (!r || typeof r !== 'object') { errors.push(`${at}: tiene que ser un objeto.`); return; }
      r.guion ??= {};
      if (!String(r.guion.gancho || '').trim()) errors.push(`${at}.guion.gancho: es obligatorio (la primera frase del reel).`);
      Object.keys(r.guion).forEach(k => { if (!SCRIPT_FIELDS[k] && k !== 'mensajes') warnings.push(`${at}.guion.${k}: campo desconocido, se ignora. Válidos: ${Object.keys(SCRIPT_FIELDS).join(', ')}.`); });
      if (String(r.guion.gancho || '').split(/\s+/).length > 16) warnings.push(`${at}.guion.gancho: tiene más de 16 palabras; un gancho corto retiene más.`);
      r.plantilla = check(r.plantilla, tplIds, `${at}.plantilla`, 'auto');
      r.fuente = check(r.fuente, fontIds, `${at}.fuente`, 'auto');
      r.fuenteTexto = check(r.fuenteTexto, fontIds, `${at}.fuenteTexto`, 'auto');
      r.paleta = check(r.paleta, palIds, `${at}.paleta`, 'auto');
      r.camara = check(r.camara, camIds, `${at}.camara`, 'auto');
      if (r.duracion !== undefined && r.duracion !== 'auto') {
        const d = Number(r.duracion);
        if (!(d >= 6 && d <= 90)) { warnings.push(`${at}.duracion: debe estar entre 6 y 90 s; se usa automática.`); r.duracion = 'auto'; }
      }
      if (Array.isArray(r.transiciones)) r.transiciones = r.transiciones.map((tx, k) => check(tx, txIds, `${at}.transiciones[${k}]`, 'auto'));
      else if (r.transiciones !== undefined && r.transiciones !== 'auto') { warnings.push(`${at}.transiciones: usá "auto" o una lista; se usa "auto".`); r.transiciones = 'auto'; }
      if (r.dinamismo !== undefined && r.dinamismo !== 'auto') {
        if (typeof r.dinamismo !== 'object') { warnings.push(`${at}.dinamismo: usá "auto" o un objeto { ${DYN_KEYS.join(', ')} }.`); r.dinamismo = 'auto'; }
        else Object.keys(r.dinamismo).forEach(k => { if (!DYN_KEYS.includes(k)) { warnings.push(`${at}.dinamismo.${k}: desconocido (válidos: ${DYN_KEYS.join(', ')}).`); delete r.dinamismo[k]; } });
      }
      if (r.motion !== undefined && !['auto', 'ninguno'].includes(r.motion)) { warnings.push(`${at}.motion: usá "auto" o "ninguno".`); r.motion = 'auto'; }
      for (const campo of ['medios', 'escenas', 'textos']) {
        if (r[campo] !== undefined && r[campo] !== null && !Array.isArray(r[campo])) { errors.push(`${at}.${campo}: tiene que ser una lista (por ejemplo [ ... ]).`); r[campo] = []; }
      }
      (r.medios || []).forEach((m, k) => {
        if (!m?.url) errors.push(`${at}.medios[${k}]: falta "url".`);
        if (m?.tipo && !['video', 'imagen'].includes(m.tipo)) warnings.push(`${at}.medios[${k}].tipo: usá "video" o "imagen".`);
        if (m?.transicion) m.transicion = check(m.transicion, txIds, `${at}.medios[${k}].transicion`, 'auto');
      });
      (r.escenas || []).forEach((sc, k) => {
        const id = sc?.modelo ? sc.modelo : SCENE_TYPES[sc?.tipo];
        if (!id) { errors.push(`${at}.escenas[${k}]: "tipo" tiene que ser ${Object.keys(SCENE_TYPES).join(', ')} (o usá "modelo" con el id de un widget).`); return; }
        if (!widgetIds.includes(id)) errors.push(`${at}.escenas[${k}]: el widget "${id}" no existe${closest(id, widgetIds) ? ` (¿"${closest(id, widgetIds)}"?)` : ''}.`);
        if (sc.tipo === 'contador' && !/\d/.test(String(sc.valor || ''))) warnings.push(`${at}.escenas[${k}]: el contador necesita "valor" con una cifra REAL del cliente (no inventes datos).`);
      });
    });
    return { ok: errors.length === 0, errors, warnings, recipe };
  }

  async function fileFrom(url, tipo) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`No se pudo descargar ${url} (${res.status})`);
    const blob = await res.blob();
    const isImg = tipo === 'imagen' || /^image\//.test(blob.type) || /\.(jpe?g|png|webp|avif|gif)(\?|$)/i.test(url);
    const name = decodeURIComponent(String(url).split('/').pop().split('?')[0] || (isImg ? 'foto.jpg' : 'video.mp4'));
    const type = blob.type && blob.type !== 'application/octet-stream' ? blob.type : (isImg ? 'image/jpeg' : 'video/mp4');
    return { file: new File([blob], name, { type }), isImg };
  }

  function sceneToFx(sc) {
    const id = sc.modelo || SCENE_TYPES[sc.tipo];
    const items = Array.isArray(sc.items) ? sc.items.join(' | ') : (sc.items || '');
    const fields = {
      title: sc.titulo, subtitle: sc.subtitulo ?? (items || undefined), value: sc.valor, badge: sc.etiqueta
    };
    if (sc.tipo === 'versus') {
      fields.title = sc.antesTitulo || sc.titulo || 'Antes';
      fields.badge = sc.despuesTitulo || 'Después';
      fields.subtitle = (Array.isArray(sc.antes) ? sc.antes : []).join(' | ');
      fields.value = (Array.isArray(sc.despues) ? sc.despues : []).join(' | ');
    }
    if (sc.tipo === 'encuesta') fields.subtitle = [].concat(Array.isArray(sc.opciones) ? sc.opciones : Array.isArray(sc.items) ? sc.items : []).join(' | ');
    if (sc.tipo === 'comenta') { fields.title = sc.titulo || 'Comentá'; fields.value = String(sc.palabra || sc.valor || 'GUIA').toUpperCase(); fields.subtitle = sc.despues ?? sc.subtitulo; }
    Object.keys(fields).forEach(k => fields[k] === undefined && delete fields[k]);
    return window.DynamicFX.createEffect(id, {
      ...fields,
      start: Number(sc.inicio) || 0,
      duration: Number(sc.duracion) || undefined,
      x: Number.isFinite(Number(sc.x)) ? Number(sc.x) : 0.5,
      y: Number.isFinite(Number(sc.y)) ? Number(sc.y) : undefined,
      scale: Number(sc.escala) || 0.9,
      theme: sc.tema || 'dark'
    });
  }

  async function apply(input, { log = () => {} } = {}) {
    const v = validate(input);
    if (!v.ok) throw new Error(`Receta inválida:\n- ${v.errors.join('\n- ')}`);
    const recipe = v.recipe;
    const studio = S();
    const factory = F();
    if (!studio || !factory) throw new Error('La Fábrica todavía no terminó de cargar.');
    const st = studio.state;
    // Una receta manda: sin Director ni Producción Premium (no buscan material ni generan voz por su cuenta)
    st.factoryMode = false;
    st.directorMode = false;
    st.autoExport = false;
    if (recipe.cliente?.handle) factory.setHandle(recipe.cliente.handle);

    // 1) Medios: se descargan una sola vez aunque se repitan entre reels
    const mediaMap = new Map();
    const startV = st.videos.length;
    const startI = st.images.length;
    const toLoad = [];
    for (const r of recipe.reels) for (const m of Array.isArray(r.medios) ? r.medios : []) if (!mediaMap.has(m.url)) { mediaMap.set(m.url, null); toLoad.push(m); }
    const files = [];
    for (const m of toLoad) {
      log(`Descargando ${m.url}`);
      const got = await fileFrom(m.url, m.tipo);
      files.push({ url: m.url, ...got });
    }
    if (files.length) await studio.addToLibrary(files.map(f => f.file));
    let vi = startV, ii = startI;
    files.forEach(f => mediaMap.set(f.url, f.isImg ? { type: 'image', index: ii++ } : { type: 'video', index: vi++ }));

    // 2) Filas del lote con el guion de cada reel
    const rows = recipe.reels.map((r, n) => {
      const row = { id: r.id || `receta-${n + 1}` };
      Object.entries(SCRIPT_FIELDS).forEach(([es, en]) => { if (r.guion[es] !== undefined) row[en] = String(r.guion[es]); });
      if (Array.isArray(r.guion.mensajes)) row.messages = r.guion.mensajes.map(String);
      if (!row.reveal) row.reveal = [row.value, row.solution].filter(Boolean).join(' ');
      if (Number(r.duracion) > 0) row.estimatedDuration = Number(r.duracion);
      row.contentType = r.tipo || 'receta';
      const cfg = { durationMode: 'auto' };
      if (r.plantilla && r.plantilla !== 'auto') {
        const tpl = P().templateById[r.plantilla];
        const d = tpl?.defaults || {};
        Object.assign(cfg, { style: tpl.id, font: d.font, bodyFont: d.bodyFont, textMode: d.textMode, textEffect: d.textEffect, transition: d.transition, framing: d.framing, cameraMotion: d.cameraMotion, colorGrade: d.colorGrade, bgEffect: d.bgEffect, textScale: tpl.scale || 1 });
      }
      if (r.fuente && r.fuente !== 'auto') cfg.font = r.fuente;
      if (r.fuenteTexto && r.fuenteTexto !== 'auto') cfg.bodyFont = r.fuenteTexto;
      if (r.paleta && r.paleta !== 'auto') cfg.palette = r.paleta;
      if (r.camara && r.camara !== 'auto') cfg.cameraMotion = r.camara;
      if (r.encuadre) cfg.framing = r.encuadre;
      const clips = (Array.isArray(r.medios) ? r.medios : []).map((m, k) => {
        const ref = mediaMap.get(m.url);
        if (!ref) return null;
        const c = ref.type === 'image'
          ? { type: 'image', mediaIndex: ref.index, duration: Number(m.duracion) || 2.2 }
          : { type: 'video', mediaIndex: ref.index, trimStart: Number(m.desde) || 0, ...(Number(m.hasta) > 0 ? { trimEnd: Number(m.hasta) } : {}) };
        if (k > 0 && m.transicion && m.transicion !== 'auto') c.transition = m.transicion;
        return c;
      }).filter(Boolean);
      if (clips.length) row.clips = clips;
      else cfg.video = 'none';
      row.cfg = cfg;
      return row;
    });
    factory.loadRows(rows);

    // 3) Ajustes por reel que dependen de los clips ya cargados
    await new Promise(res => setTimeout(res, 300));
    recipe.reels.forEach((r, i) => {
      const row = st.rows[i];
      if (!row) return;
      row.cfg ??= {};
      if (Array.isArray(r.transiciones) && row.clips?.length > 1) {
        row.clips.forEach((c, k) => { if (k > 0 && !c.transition) { const tx = r.transiciones[(k - 1) % r.transiciones.length]; if (tx && tx !== 'auto') c.transition = tx; } });
        if (r.transiciones.includes('auto')) factory.varyCuts(i);
      } else if (row.clips?.length > 1 && !(Array.isArray(r.medios) ? r.medios : []).some((m, k) => k > 0 && m.transicion && m.transicion !== 'auto')) {
        factory.varyCuts(i);
      }
      if (r.dinamismo && r.dinamismo !== 'auto') row.cfg.dyn = { ...(row.cfg.dyn || {}), ...Object.fromEntries(DYN_KEYS.map(k => [k, Boolean(r.dinamismo[k])])) };
      if (row.cfg.dyn?.beatSync) factory.snapCutsToBeat(i);
      if (r.motion === 'ninguno') row.cfg.dynamicFx = (row.cfg.dynamicFx || []).filter(f => !f.auto);
      if (Array.isArray(r.escenas) && r.escenas.length) {
        const fx = r.escenas.map(sceneToFx);
        // Las escenas pedidas reemplazan a los Motion automáticos que caigan en el mismo momento
        const taken = fx.map(f => [f.start, f.start + f.duration]);
        row.cfg.dynamicFx = [
          ...(row.cfg.dynamicFx || []).filter(f => !f.auto || !taken.some(([a, b]) => f.start < b && f.start + f.duration > a)),
          ...fx
        ];
      }
      if (Array.isArray(r.textos) && r.textos.length) {
        row.cfg.extraTexts = [...(row.cfg.extraTexts || []), ...r.textos.map((t, k) => ({
          id: `receta-txt-${i}-${k}`, kind: t.tipo === 'titulo' ? 'hook' : 'reveal', text: String(t.texto || ''),
          start: Number(t.inicio) || 0, duration: Number(t.duracion) || 2.5, scale: Number(t.escala) || 1,
          ...(t.color ? { color: t.color } : {}), ...(t.fuente ? { font: t.fuente } : {}), transition: t.animacion || 'auto-flow'
        }))];
      }
    });
    const warnings = [...v.warnings];
    if (recipe.musica) {
      log(`Música: ${recipe.musica}`);
      if (typeof window.__reelsDirectorBridge?.setMusicTrack === 'function') await window.__reelsDirectorBridge.setMusicTrack(recipe.musica);
      else warnings.push(`musica: "${recipe.musica}" no se aplicó porque el Director (setMusicTrack) no está disponible; los reels quedan sin esa música.`);
    }
    await factory.select(0);
    factory.refresh();
    return { ok: true, reels: st.rows.length, warnings, durations: st.rows.map((_, i) => Number(factory.duration(i).toFixed(2))) };
  }

  /* Hoja de contacto: N cuadros del reel i para que un agente "vea" el resultado sin exportar */
  async function preview(i = 0, { frames = 8, width = 180 } = {}) {
    const factory = F();
    const studio = S();
    await factory.select(i);
    const D = factory.duration(i);
    const canvas = document.getElementById('canvas');
    const h = Math.round(width * 16 / 9);
    const out = document.createElement('canvas');
    out.width = width * frames;
    out.height = h + 22;
    const g = out.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, out.width, out.height);
    for (let k = 0; k < frames; k++) {
      const t = Math.min(D - 0.05, (D * (k + 0.5)) / frames);
      studio.drawCurrent(t);
      await new Promise(r => setTimeout(r, 180));
      studio.drawCurrent(t);
      g.drawImage(canvas, k * width, 22, width, h);
      g.fillStyle = '#ffd84d';
      g.font = '13px sans-serif';
      g.fillText(`${t.toFixed(1)}s`, k * width + 6, 15);
    }
    return { dataUrl: out.toDataURL('image/jpeg', 0.86), duration: Number(D.toFixed(2)) };
  }

  /* Exporta todos los reels. Con onFile cada video se entrega apenas se graba (sin acumular base64) y se
     devuelve solo la lista de metadatos; sin onFile devuelve los archivos en base64 (comportamiento anterior). */
  async function exportAll({ onFile } = {}) {
    // Si la música todavía se está cargando, esperarla para que no se grabe sin audio
    const pending = window.ReelStudio?.state?._musicPending;
    if (pending && typeof pending.then === 'function') await pending.catch(() => {});
    const toB64 = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
    const meta = [];
    const pack = async (f, i) => {
      const entry = { filename: f.filename, mime: f.blob.type || 'video/webm', index: f.index ?? i, format: f.format, heldForReview: !!f.heldForReview, size: f.blob.size };
      const base64 = await toB64(f.blob);
      if (onFile) {
        // Si la entrega falla, queda anotado en la lista (no se pierde en silencio)
        try { await onFile({ filename: entry.filename, mime: entry.mime, base64, index: entry.index, format: entry.format, heldForReview: entry.heldForReview }); }
        catch (err) { entry.error = String(err?.message || err); }
      } else entry.base64 = base64;
      meta.push(entry);
    };
    let n = 0;
    const files = await F().exportBatch({ autoDownload: false, ...(onFile ? { onItem: item => pack(item, n++) } : {}) });
    // exportBatch viejo (sin onItem) o sin entregar: procesar lo que haya devuelto con blob
    if (!onFile || meta.length === 0) for (const f of files || []) if (f?.blob) await pack(f, n++);
    return meta;
  }

  window.ReelRecipe = Object.freeze({ version: VERSION, catalog, validate, apply, preview, exportAll });
})();
