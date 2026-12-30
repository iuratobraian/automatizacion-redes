/* editor-plantillas.js — 40 plantillas de fondo + 20 fuentes del editor (carruseles, historias y reels).
 * ──────────────────────────────────────────────────────────────────────────────────
 * Un solo catálogo para el navegador (Fábrica / panel) y el servidor (render con sharp):
 *   - 4 sets × 10 fondos 1080×1350 (assets/editor/plantillas/<set>-NN.webp, miniatura en plantillas/mini/).
 *     El número de la plantilla es su uso recomendado (01 portada … 10 cierre), igual en los 4 sets.
 *   - Cada fondo trae su ZONA SEGURA para el texto (fracciones del 1080×1350), alineación, color de texto
 *     (claro sobre fondo oscuro, oscuro sobre claro) y color de acento para la palabra destacada.
 *   - 20 fuentes libres servidas desde assets/editor/fuentes/ (TTF de Google Fonts, licencia OFL / Apache).
 *   - Historias y reels 1080×1920: el fondo 4:5 se EXTIENDE (espejo arriba y abajo, sin deformar) o se recorta
 *     tipo cover; mapZone() pasa la zona segura al formato vertical.
 *
 * Navegador: window.EditorPlantillas (inyecta los @font-face al cargar)
 * Node:      require('./fabrica de reels/editor-plantillas.js')
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EditorPlantillas = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  /* Usos por número (aplican a cada set) */
  const ROLES = [
    { num: 1, id: 'portada', label: 'Portada de alto impacto' },
    { num: 2, id: 'gancho', label: 'Pregunta incómoda o gancho' },
    { num: 3, id: 'storytelling', label: 'Reflexión o storytelling' },
    { num: 4, id: 'frase', label: 'Frase protagonista' },
    { num: 5, id: 'lista', label: 'Consejos y listas' },
    { num: 6, id: 'mitos', label: 'Mitos y errores' },
    { num: 7, id: 'educativo', label: 'Contenido educativo' },
    { num: 8, id: 'pasos', label: 'Pasos o metodología' },
    { num: 9, id: 'problema', label: 'Problema y solución' },
    { num: 10, id: 'cierre', label: 'Cierre y llamada a la acción' }
  ];
  const ROLE_BY_ID = Object.fromEntries(ROLES.map(r => [r.id, r]));

  /* Fuentes. family = nombre propio del @font-face del navegador; svg = cómo la ve fontconfig en el servidor;
   * em = ancho medio por carácter (en tamaños de fuente) medido con el render real, para acomodar texto sin canvas. */
  const FONTS = [
    ['archivo-expanded-black-italic', 'Archivo Expanded Black Italic', 'impacto', ['Archivo Expanded Black', 'italic', 900], 0.666],
    ['archivo-expanded-black', 'Archivo Expanded Black', 'impacto', ['Archivo Expanded Black', 'normal', 900], 0.666],
    ['racing-sans-one', 'Racing Sans One', 'impacto', ['Racing Sans One', 'normal', 400], 0.476],
    ['rubik-mono-one', 'Rubik Mono One', 'impacto', ['Rubik Mono One', 'normal', 400], 0.847],
    ['changa-one-italic', 'Changa One Italic', 'impacto', ['Changa One', 'italic', 400], 0.477],
    ['russo-one', 'Russo One', 'impacto', ['Russo One', 'normal', 400], 0.531],
    ['rubik-black-italic', 'Rubik Black Italic', 'impacto', ['Rubik Black', 'italic', 900], 0.542],
    ['rammetto-one', 'Rammetto One', 'impacto', ['Rammetto One', 'normal', 400], 0.636],
    ['fugaz-one', 'Fugaz One', 'impacto', ['Fugaz One', 'normal', 400], 0.512],
    ['barlow-extrabold-italic', 'Barlow ExtraBold Italic', 'impacto', ['Barlow ExtraBold', 'italic', 800], 0.451],
    ['allura', 'Allura', 'cursiva', ['Allura', 'normal', 400], 0.336],
    ['pacifico', 'Pacifico', 'cursiva', ['Pacifico', 'normal', 400], 0.42],
    ['great-vibes', 'Great Vibes', 'cursiva', ['Great Vibes', 'normal', 400], 0.294],
    ['dancing-script', 'Dancing Script', 'cursiva', ['Dancing Script', 'normal', 700], 0.374],
    ['lobster', 'Lobster', 'cursiva', ['Lobster', 'normal', 400], 0.401],
    ['mr-dafoe', 'Mr Dafoe (en lugar de Playlist Script)', 'cursiva', ['Mr Dafoe', 'normal', 400], 0.368, 'Playlist Script no es libre para uso comercial'],
    ['satisfy', 'Satisfy', 'cursiva', ['Satisfy', 'normal', 400], 0.391],
    ['kaushan-script', 'Kaushan Script', 'cursiva', ['Kaushan Script', 'normal', 400], 0.404],
    ['yellowtail', 'Yellowtail (en lugar de Brush Script MT)', 'cursiva', ['Yellowtail', 'normal', 400], 0.344, 'Brush Script MT no es libre'],
    ['caveat', 'Caveat (en lugar de Segoe Script)', 'cursiva', ['Caveat', 'normal', 700], 0.352, 'Segoe Script no es libre']
  ].map(([id, label, kind, [svgFamily, svgStyle, svgWeight], em, replaces]) => ({
    id, label, kind, file: `fuentes/${id}.ttf`, family: `KS ${label.replace(/\s*\(.*\)$/, '')}`,
    svgFamily, svgStyle, svgWeight, em, script: kind === 'cursiva', ...(replaces ? { replaces } : {})
  }));
  const FONT_BY_ID = Object.fromEntries(FONTS.map(f => [f.id, f]));

  /* Sets: nombre, carpeta original, nombres de estilo, colores y fuente sugerida */
  const SETS = {
    editorial: {
      id: 'editorial', label: 'Editorial minimalista', folder: '01_editorial_minimalista',
      names: ['Crema terracota', 'Noche lineal', 'Ola arena', 'Marco noche', 'Puntos oliva', 'Diagonal oliva', 'Hoja botánica', 'Arco nocturno', 'Líneas finas', 'Arcos oliva'],
      light: { text: '#1C1A17', accent: '#B5553C', panel: 'rgba(246,239,228,0.86)' },
      dark: { text: '#F4EDE3', accent: '#D9B99B', panel: 'rgba(28,26,26,0.72)' },
      fontId: 'barlow-extrabold-italic'
    },
    impacto: {
      id: 'impacto', label: 'Premium impacto', folder: '02_premium_impacto_recreada',
      names: ['Diagonales de alto impacto', 'Pinceladas artísticas', 'Círculos premium', 'Ondas editoriales', 'Marco de autoridad', 'Geometría minimalista', 'Papel rasgado', 'Pincelada protagonista', 'Diagonales contundentes', 'Geometría circular'],
      light: { text: '#171512', accent: '#A67C2E', panel: 'rgba(250,243,232,0.86)' },
      dark: { text: '#FFFFFF', accent: '#D4AF37', panel: 'rgba(12,12,12,0.66)' },
      fontId: 'archivo-expanded-black'
    },
    dorado: {
      id: 'dorado', label: 'Premium dorado', folder: '03_premium_dorado',
      names: ['Luxury diagonal', 'Artistic brush', 'Golden vortex', 'Fluid luxury', 'Dark authority', 'Minimal geometric', 'Ripped paper', 'Editorial brushstroke', 'Golden speed', 'Circular premium'],
      light: { text: '#171512', accent: '#A67C2E', panel: 'rgba(250,243,232,0.86)' },
      dark: { text: '#FFFFFF', accent: '#D4AF37', panel: 'rgba(10,10,10,0.62)' },
      fontId: 'archivo-expanded-black-italic'
    },
    pastel: {
      id: 'pastel', label: 'Pastel', folder: '04_pastel',
      names: ['Pastel Organic', 'Botanical Minimal', 'Soft Geometry', 'Pink Waves', 'Pastel Luxury', 'Modern Arcs', 'Watercolor Editorial', 'Pastel Dynamic', 'Botanical Premium', 'Abstract Soft'],
      light: { text: '#3A2D2A', accent: '#C25E73', panel: 'rgba(252,240,233,0.84)' },
      dark: { text: '#FFFFFF', accent: '#F2C4CE', panel: 'rgba(40,30,30,0.6)' },
      fontId: 'changa-one-italic', accentFontId: 'great-vibes'
    }
  };
  const SET_IDS = Object.keys(SETS);

  /* Zona segura de cada fondo, mirada a ojo sobre cada PNG: [x, y, ancho, alto, alineación, oscuro?, velo?]
   * (fracciones del 1080×1350). velo = el fondo es cargado: se pone un panel translúcido detrás del texto. */
  const ZONES = {
    editorial: [
      [0.16, 0.30, 0.74, 0.50, 'left', 0], [0.18, 0.16, 0.70, 0.66, 'left', 1], [0.10, 0.36, 0.80, 0.36, 'center', 0],
      [0.14, 0.14, 0.72, 0.70, 'center', 1], [0.10, 0.28, 0.80, 0.46, 'left', 0], [0.14, 0.32, 0.72, 0.34, 'center', 1],
      [0.44, 0.30, 0.50, 0.46, 'left', 0], [0.24, 0.12, 0.68, 0.48, 'left', 1], [0.14, 0.38, 0.72, 0.38, 'left', 0],
      [0.10, 0.32, 0.80, 0.32, 'center', 1]
    ],
    impacto: [
      [0.24, 0.30, 0.64, 0.28, 'left', 0], [0.46, 0.36, 0.46, 0.46, 'left', 0], [0.12, 0.14, 0.76, 0.36, 'center', 1],
      [0.10, 0.54, 0.80, 0.34, 'center', 0], [0.48, 0.40, 0.44, 0.48, 'left', 1], [0.32, 0.30, 0.60, 0.36, 'left', 0],
      [0.10, 0.18, 0.80, 0.60, 'center', 1], [0.13, 0.12, 0.42, 0.52, 'left', 0], [0.46, 0.55, 0.48, 0.38, 'right', 1],
      [0.10, 0.36, 0.80, 0.30, 'center', 0]
    ],
    dorado: [
      [0.10, 0.48, 0.80, 0.38, 'left', 1], [0.18, 0.22, 0.70, 0.40, 'left', 0], [0.16, 0.26, 0.68, 0.48, 'center', 1],
      [0.10, 0.22, 0.80, 0.40, 'center', 0], [0.10, 0.20, 0.78, 0.48, 'left', 1], [0.30, 0.14, 0.60, 0.52, 'left', 0],
      [0.10, 0.24, 0.80, 0.54, 'center', 1], [0.12, 0.06, 0.38, 0.38, 'left', 0], [0.10, 0.30, 0.80, 0.40, 'center', 1, 1],
      [0.10, 0.32, 0.80, 0.40, 'center', 0]
    ],
    pastel: [
      [0.14, 0.30, 0.76, 0.34, 'center', 0], [0.50, 0.16, 0.44, 0.66, 'left', 0], [0.10, 0.30, 0.80, 0.30, 'center', 0],
      [0.10, 0.44, 0.80, 0.32, 'center', 0], [0.14, 0.30, 0.72, 0.40, 'center', 0], [0.12, 0.20, 0.76, 0.30, 'center', 0],
      [0.10, 0.30, 0.80, 0.34, 'center', 0, 1], [0.10, 0.36, 0.80, 0.30, 'center', 0, 1], [0.08, 0.10, 0.60, 0.50, 'left', 0],
      [0.10, 0.28, 0.80, 0.30, 'center', 0]
    ]
  };

  const pad2 = n => String(n).padStart(2, '0');
  const TEMPLATES = [];
  for (const setId of SET_IDS) {
    const set = SETS[setId];
    ZONES[setId].forEach(([x, y, w, h, align, dark, panel], i) => {
      const role = ROLES[i];
      const colors = dark ? set.dark : set.light;
      TEMPLATES.push({
        id: `${setId}-${pad2(i + 1)}`, set: setId, setLabel: set.label, num: i + 1,
        name: set.names[i], role: role.id, roleLabel: role.label,
        label: `${set.label} ${pad2(i + 1)} · ${set.names[i]}`,
        file: `plantillas/${setId}-${pad2(i + 1)}.webp`, thumb: `plantillas/mini/${setId}-${pad2(i + 1)}.webp`,
        dark: Boolean(dark), panel: Boolean(panel),
        zone: { x, y, w, h, align },
        text: colors.text, accent: colors.accent, panelColor: colors.panel,
        fontId: set.fontId, accentFontId: set.accentFontId || ''
      });
    });
  }
  const TEMPLATE_BY_ID = Object.fromEntries(TEMPLATES.map(t => [t.id, t]));

  /* Preset recomendado: fondos oscuros + Archivo Expanded Black Italic en blanco con una palabra en dorado */
  const PRESETS = [
    {
      id: 'oscuro-dorado', label: '★ Oscuro + Archivo Expanded Black Italic blanco, palabra en dorado',
      onlyDark: true, sets: ['dorado', 'impacto'], fontId: 'archivo-expanded-black-italic', text: '#FFFFFF', accent: '#D4AF37', recommended: true
    }
  ];
  const PRESET_BY_ID = Object.fromEntries(PRESETS.map(p => [p.id, p]));

  /* ── Elección automática ─────────────────────────────────────────── */
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  /** Rol de una lámina por su texto (palabras clave) o, si no dice nada, por su posición. */
  function roleForSlide(index, total, slide = {}) {
    const i = Math.max(0, Number(index) || 0), n = Math.max(1, Number(total) || 1);
    if (slide.role && ROLE_BY_ID[slide.role]) return slide.role;
    if (i === 0) return 'portada';
    if (i === n - 1) return 'cierre';
    const t = norm(`${slide.kicker || ''} ${slide.headline || slide.title || ''} ${slide.subtext || ''}`);
    if (/\b(mito|mitos|error|errores|falso|mentira)\b/.test(t)) return 'mitos';
    if (/\b(paso|pasos|metodo|proceso|primero|segundo)\b/.test(t)) return 'pasos';
    if (/\b(problema|solucion|antes|despues)\b/.test(t)) return 'problema';
    if (/\b(tips?|consejos?|claves?|lista|razones|formas)\b/.test(t) || /^\s*\d/.test(t)) return 'lista';
    if (/\?/.test(`${slide.headline || slide.title || ''}`)) return 'gancho';
    if (/["“”«»]/.test(`${slide.headline || slide.title || ''}`)) return 'frase';
    const middle = ['gancho', 'lista', 'educativo', 'pasos', 'storytelling', 'mitos', 'problema', 'frase'];
    return middle[(i - 1) % middle.length];
  }

  /** Plantilla para un rol dentro de un set (o de cualquiera si no se pide). opts.onlyDark para el preset oscuro. */
  function pickTemplateForRole(role, { set = '', seed = 0, onlyDark = false, exclude = [] } = {}) {
    const r = ROLE_BY_ID[role] || ROLES[0];
    const ex = new Set(exclude || []);
    let pool = TEMPLATES.filter(t => (!set || t.set === set) && !ex.has(t.id));
    if (onlyDark) {
      const dark = pool.filter(t => t.dark);
      if (dark.length) pool = dark;
    }
    const exact = pool.filter(t => t.role === r.id);
    if (exact.length) return exact[Math.abs(Math.floor(Number(seed) || 0)) % exact.length];
    // Sin la del número exacto (p. ej. preset oscuro): la del número más cercano
    const byDist = [...pool].sort((a, b) => Math.abs(a.num - r.num) - Math.abs(b.num - r.num) || a.num - b.num);
    return byDist[0] || TEMPLATES[0];
  }

  /** Plantillas para todas las láminas de un carrusel: un set, rol por lámina, sin repetir fondo si se puede. */
  function planCarouselTemplates(slides = [], { set = '', seed = 0, presetId = '' } = {}) {
    const preset = PRESET_BY_ID[presetId];
    const sets = preset ? preset.sets : SET_IDS;
    const s = set && SETS[set] ? set : sets[Math.abs(Math.floor(Number(seed) || 0)) % sets.length];
    const used = [];
    const out = new Array(slides.length);
    // Portada y cierre eligen primero (son las que más importan); después las del medio sin repetir fondo
    const order = slides.map((_, i) => i).sort((a, b) => (a === 0 || a === slides.length - 1 ? 0 : 1) - (b === 0 || b === slides.length - 1 ? 0 : 1));
    for (const i of order) {
      const role = roleForSlide(i, slides.length, slides[i]);
      let t = pickTemplateForRole(role, { set: s, seed: seed + i, onlyDark: Boolean(preset?.onlyDark), exclude: used });
      if (used.includes(t.id)) t = pickTemplateForRole(role, { set: s, seed: seed + i, onlyDark: Boolean(preset?.onlyDark) });
      used.push(t.id);
      out[i] = { role, templateId: t.id };
    }
    return out;
  }

  /** Estilo final (color de texto, acento, fuente) de una plantilla con un preset y/o elección manual. */
  function styleFor(templateId, { presetId = '', fontId = '', text = '', accent = '' } = {}) {
    const t = TEMPLATE_BY_ID[templateId] || TEMPLATES[0];
    const p = PRESET_BY_ID[presetId];
    const usePreset = p && (!p.onlyDark || t.dark);
    return {
      template: t,
      font: FONT_BY_ID[fontId] || FONT_BY_ID[usePreset ? p.fontId : t.fontId] || FONTS[0],
      accentFont: FONT_BY_ID[t.accentFontId] && !fontId && !usePreset ? FONT_BY_ID[t.accentFontId] : null,
      text: /^#[0-9a-f]{6}$/i.test(text) ? text : (usePreset ? p.text : t.text),
      accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : (usePreset ? p.accent : t.accent)
    };
  }

  /* ── Formatos verticales (historias / reels 1080×1920) ──────────── */
  const FEED_W = 1080, FEED_H = 1350;
  /** Cómo va el fondo 4:5 en un lienzo W×H: 'extend' (entero, centrado, espejo arriba/abajo) o 'cover'. */
  function placement(W = FEED_W, H = FEED_H, mode = 'extend') {
    if (Math.abs(W / H - FEED_W / FEED_H) < 0.01) return { mode: 'exact', x: 0, y: 0, w: W, h: H };
    if (mode === 'cover') {
      const s = Math.max(W / FEED_W, H / FEED_H);
      return { mode, x: (W - FEED_W * s) / 2, y: (H - FEED_H * s) / 2, w: FEED_W * s, h: FEED_H * s };
    }
    const s = W / FEED_W;
    return { mode: 'extend', x: 0, y: (H - FEED_H * s) / 2, w: W, h: FEED_H * s };
  }
  /** Zona segura en píxeles del lienzo W×H (respeta márgenes de historias: 220 arriba, 290 abajo). */
  function mapZone(templateId, W = FEED_W, H = FEED_H, mode = 'extend') {
    const t = TEMPLATE_BY_ID[templateId] || TEMPLATES[0];
    const p = placement(W, H, mode);
    let x = p.x + t.zone.x * p.w, y = p.y + t.zone.y * p.h, w = t.zone.w * p.w, h = t.zone.h * p.h;
    const minX = W * 0.07, maxX = W * 0.93;
    if (x < minX) { w -= minX - x; x = minX; }
    if (x + w > maxX) w = maxX - x;
    if (H > FEED_H * (W / FEED_W) + 1) {
      const top = H * (220 / 1920), bottom = H - H * (290 / 1920);
      if (y < top) { h -= top - y; y = top; }
      if (y + h > bottom) h = bottom - y;
    }
    return { x: Math.round(x), y: Math.round(y), w: Math.max(120, Math.round(w)), h: Math.max(120, Math.round(h)), align: t.zone.align };
  }

  /* ── Navegador: @font-face, carga de imágenes y fuentes ─────────── */
  const isBrowser = typeof document !== 'undefined';
  let BASE = 'assets/editor/';
  if (isBrowser) {
    try {
      const src = document.currentScript?.src || '';
      if (src) BASE = new URL('assets/editor/', src).href;
    } catch {}
  }
  const assetUrl = (rel, base = BASE) => `${String(base).replace(/\/?$/, '/')}${rel}`;
  const templateUrl = (id, { thumb = false, base } = {}) => {
    const t = TEMPLATE_BY_ID[id];
    return t ? assetUrl(thumb ? t.thumb : t.file, base) : '';
  };
  /** Pila CSS de una fuente (con respaldo por tipo). */
  const fontStack = id => {
    const f = FONT_BY_ID[id];
    if (!f) return '';
    return `"${f.family}", ${f.script ? '"Dancing Script", cursive' : '"Archivo Black", Impact, sans-serif'}`;
  };
  function fontFaceCss(base = BASE) {
    // Rango de pesos para que el navegador no "engorde" ni incline de más una fuente de un solo peso
    return FONTS.map(f => `@font-face{font-family:"${f.family}";src:url("${assetUrl(f.file, base)}") format("truetype");font-weight:100 900;font-style:normal;font-display:swap}`).join('\n');
  }

  const imgCache = new Map();
  const listeners = new Set();
  const notify = () => listeners.forEach(fn => { try { fn(); } catch {} });
  function onReady(fn) { if (typeof fn === 'function') listeners.add(fn); return () => listeners.delete(fn); }
  /** Imagen del fondo ya cargada (o null; si no está, la empieza a cargar y avisa con onReady). */
  function image(id) {
    if (!isBrowser || !TEMPLATE_BY_ID[id]) return null;
    let im = imgCache.get(id);
    if (!im) {
      im = new Image();
      im.decoding = 'async';
      im.onload = notify;
      im.src = templateUrl(id);
      imgCache.set(id, im);
    }
    return im.complete && im.naturalWidth ? im : null;
  }
  function preload(id) {
    if (!isBrowser) return Promise.resolve(null);
    const im = image(id) || imgCache.get(id);
    if (!im) return Promise.resolve(null);
    if (im.complete && im.naturalWidth) return Promise.resolve(im);
    return new Promise(res => { im.addEventListener('load', () => res(im), { once: true }); im.addEventListener('error', () => res(null), { once: true }); });
  }
  const fontAsked = new Set();
  /** Pide la fuente al navegador (una vez) y avisa con onReady cuando llegó. */
  function loadFont(id) {
    const f = FONT_BY_ID[id];
    if (!isBrowser || !f || !document.fonts?.load) return Promise.resolve(false);
    if (fontAsked.has(id)) return document.fonts.check(`40px "${f.family}"`) ? Promise.resolve(true) : document.fonts.load(`40px "${f.family}"`).then(() => true, () => false);
    fontAsked.add(id);
    return document.fonts.load(`40px "${f.family}"`).then(() => { notify(); return true; }, () => false);
  }

  /** Dibuja el fondo de una plantilla en un lienzo W×H (4:5 exacto, o 9:16 con espejo / cover). */
  function drawBackground(ctx, id, W, H, mode = 'extend') {
    const t = TEMPLATE_BY_ID[id];
    const im = image(id);
    if (!t) return false;
    if (!im) { ctx.fillStyle = t.dark ? '#121212' : '#F6EFE4'; ctx.fillRect(0, 0, W, H); return false; }
    const p = placement(W, H, mode);
    ctx.drawImage(im, p.x, p.y, p.w, p.h);
    if (p.mode === 'extend' && p.y > 0) {
      ctx.save(); ctx.translate(0, p.y); ctx.scale(1, -1); ctx.drawImage(im, 0, 0, p.w, p.h); ctx.restore();
      ctx.save(); ctx.translate(0, p.y + p.h); ctx.scale(1, -1); ctx.drawImage(im, 0, -p.h, p.w, p.h); ctx.restore();
    }
    return true;
  }

  if (isBrowser && !document.getElementById('editor-plantillas-fonts')) {
    const st = document.createElement('style');
    st.id = 'editor-plantillas-fonts';
    st.textContent = fontFaceCss();
    (document.head || document.documentElement).appendChild(st);
  }

  return Object.freeze({
    ROLES, ROLE_BY_ID, FONTS, FONT_BY_ID, SETS, SET_IDS, TEMPLATES, TEMPLATE_BY_ID, PRESETS, PRESET_BY_ID,
    roleForSlide, pickTemplateForRole, planCarouselTemplates, styleFor, placement, mapZone,
    templateUrl, assetUrl, fontStack, fontFaceCss, image, preload, loadFont, onReady, drawBackground
  });
});
