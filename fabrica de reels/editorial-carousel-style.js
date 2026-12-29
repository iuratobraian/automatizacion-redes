/* editorial-carousel-style.js — 📰 Estilo «Editorial Carrusel» para la Fábrica de Reels.
 * ──────────────────────────────────────────────────────────────────────────────────
 * 16 paletas sobrias (incluye las 8 de los carruseles de Meta AI + 8 editoriales nuevas)
 * × 12 diseños de plantilla distintos (6 base + 6 editoriales para frases/historias) × 5 transiciones.
 *
 * Ritmo dinámico (revelar → leer → salir con transición → ver el video limpio → volver a entrar):
 *   - Cada placa entra con una transición suave y distinta a la anterior.
 *   - Se mantiene el tiempo necesario para leer cómodo.
 *   - Luego desaparece con transición dejando ver el video de fondo 100 % limpio (respiro visual).
 *   - La siguiente placa vuelve a aparecer con otra transición y otro diseño editorial.
 *   - La placa de cierre permanece visible con el botón de acción («Comentá y contanos»).
 *
 * Además incluye un editor en vivo (`openEditor`) para modificar TODOS los textos (etiqueta,
 * titular, bajada, palabra destacada y botón de cierre), tema, diseño, transiciones y respiro.
 *
 * Navegador: window.EditorialCarouselStyle
 * Node (tests): module.exports
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EditorialCarouselStyle = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);
  const cleanText = s => String(s || '')
    .replace(/([0-9#*])\uFE0F?\u20E3/g, '$1.')
    .replace(/[\u20E3\uFE0F\uFE0E\u200D\u200B\u200C\uFFFD]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\u2010\u2011\u2012]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const pad2 = n => String(Math.max(1, Math.floor(Number(n) || 1))).padStart(2, '0');

  const DISPLAY_SANS = '"Oswald", "Barlow Condensed", "Montserrat", "Plus Jakarta Sans", "Inter", system-ui, sans-serif';
  const BODY_SANS = '"Plus Jakarta Sans", "Inter", system-ui, sans-serif';
  const EDITORIAL_SERIF = '"Playfair Display", "Cormorant Garamond", "Fraunces", Georgia, serif';

  /** 8 paletas base idénticas a los carruseles de Meta AI (misma identidad entre carruseles y reels). */
  const CAROUSEL_THEMES = Object.freeze([
    {
      id: 'deep_navy_guide', name: 'Azul Noche Ejecutivo',
      archetypes: ['high_trust_guide', 'contrast_80_20', 'autoridad', 'educativo'],
      mode: 'dark', bgBase: '#071326', bgDeep: '#030914', veilTop: 0.72, veilBottom: 0.88,
      glow: 'rgba(212, 163, 89, 0.10)', text: '#F4F7FB', subtext: 'rgba(224, 233, 245, 0.86)',
      accent: '#D4A359', rule: 'rgba(244, 247, 251, 0.30)', pillBorder: 'rgba(244, 247, 251, 0.55)',
      pillBg: 'rgba(7, 19, 38, 0.58)', headlineFont: DISPLAY_SANS, headlineWeight: 800,
      headlineScale: 1.0, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'obsidian_gold', name: 'Grafito Nocturno & Oro Mate',
      archetypes: ['editorial_magazine', 'contrast_80_20', 'comercial', 'autoridad'],
      mode: 'dark', bgBase: '#131315', bgDeep: '#09090B', veilTop: 0.72, veilBottom: 0.88,
      glow: 'rgba(197, 165, 114, 0.11)', text: '#F5F4F0', subtext: 'rgba(235, 232, 224, 0.84)',
      accent: '#C5A572', rule: 'rgba(245, 244, 240, 0.28)', pillBorder: 'rgba(197, 165, 114, 0.62)',
      pillBg: 'rgba(19, 19, 21, 0.58)', headlineFont: EDITORIAL_SERIF, headlineWeight: 700,
      headlineScale: 0.94, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'paper_editorial', name: 'Papel Crema Editorial',
      archetypes: ['editorial_magazine', 'pain_to_action', 'emocional', 'educativo'],
      mode: 'light', bgBase: '#F4EFE6', bgDeep: '#EAE2D3', veilTop: 0.90, veilBottom: 0.95,
      glow: 'rgba(176, 90, 60, 0.08)', text: '#1D1B18', subtext: 'rgba(29, 27, 24, 0.78)',
      accent: '#B05A3C', rule: 'rgba(29, 27, 24, 0.26)', pillBorder: 'rgba(29, 27, 24, 0.52)',
      pillBg: 'rgba(244, 239, 230, 0.78)', headlineFont: EDITORIAL_SERIF, headlineWeight: 700,
      headlineScale: 0.94, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'swiss_mono', name: 'Afiche Suizo Blanco y Negro',
      archetypes: ['contrast_80_20', 'pain_to_action', 'polemico'],
      mode: 'light', bgBase: '#F7F7F5', bgDeep: '#EBEBE7', veilTop: 0.91, veilBottom: 0.96,
      glow: 'rgba(15, 15, 16, 0.05)', text: '#0F0F10', subtext: 'rgba(15, 15, 16, 0.74)',
      accent: '#52525B', rule: 'rgba(15, 15, 16, 0.35)', pillBorder: 'rgba(15, 15, 16, 0.78)',
      pillBg: 'rgba(255, 255, 255, 0.85)', headlineFont: DISPLAY_SANS, headlineWeight: 800,
      headlineScale: 1.0, subFont: BODY_SANS, brandFont: BODY_SANS
    },
    {
      id: 'slate_forest', name: 'Piedra Clara & Verde Bosque',
      archetypes: ['high_trust_guide', 'editorial_magazine', 'educativo'],
      mode: 'light', bgBase: '#EAECE8', bgDeep: '#DCE0D9', veilTop: 0.90, veilBottom: 0.95,
      glow: 'rgba(47, 93, 70, 0.09)', text: '#17211C', subtext: 'rgba(23, 33, 28, 0.78)',
      accent: '#2F5D46', rule: 'rgba(23, 33, 28, 0.24)', pillBorder: 'rgba(47, 93, 70, 0.62)',
      pillBg: 'rgba(234, 236, 232, 0.80)', headlineFont: DISPLAY_SANS, headlineWeight: 700,
      headlineScale: 0.96, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'split_contrast', name: 'Doble Bloque de Contraste',
      archetypes: ['contrast_80_20', 'pain_to_action', 'polemico', 'comercial'],
      mode: 'dark', bgBase: '#17171A', bgDeep: '#0E0E10', veilTop: 0.74, veilBottom: 0.90,
      glow: 'rgba(140, 58, 50, 0.14)', text: '#F6F4EF', subtext: 'rgba(246, 244, 239, 0.84)',
      accent: '#D16A5E', rule: 'rgba(246, 244, 239, 0.30)', pillBorder: 'rgba(209, 106, 94, 0.68)',
      pillBg: 'rgba(23, 23, 26, 0.65)', headlineFont: DISPLAY_SANS, headlineWeight: 800,
      headlineScale: 1.0, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'warm_sand_notes', name: 'Arena Cálida & Notas',
      archetypes: ['pain_to_action', 'high_trust_guide', 'emocional'],
      mode: 'light', bgBase: '#EFE7DA', bgDeep: '#E2D7C5', veilTop: 0.90, veilBottom: 0.95,
      glow: 'rgba(107, 112, 92, 0.09)', text: '#26221E', subtext: 'rgba(38, 34, 30, 0.78)',
      accent: '#6B705C', rule: 'rgba(38, 34, 30, 0.24)', pillBorder: 'rgba(107, 112, 92, 0.62)',
      pillBg: 'rgba(239, 231, 218, 0.80)', headlineFont: EDITORIAL_SERIF, headlineWeight: 700,
      headlineScale: 0.94, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'noir_photo_editorial', name: 'Editorial Atmosférico Oscuro',
      archetypes: ['high_trust_guide', 'editorial_magazine', 'autoridad', 'emocional'],
      mode: 'dark', bgBase: '#111317', bgDeep: '#07080A', veilTop: 0.66, veilBottom: 0.86,
      glow: 'rgba(200, 191, 168, 0.10)', text: '#FAFAFA', subtext: 'rgba(238, 235, 226, 0.84)',
      accent: '#C8BFA8', rule: 'rgba(250, 250, 250, 0.30)', pillBorder: 'rgba(200, 191, 168, 0.62)',
      pillBg: 'rgba(17, 19, 23, 0.56)', headlineFont: DISPLAY_SANS, headlineWeight: 700,
      headlineScale: 0.98, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    }
  ]);

  /** 8 paletas editoriales adicionales para mucha más variedad (cero neón, 100 % estética revista). */
  const EXTRA_EDITORIAL_THEMES = Object.freeze([
    {
      id: 'bordeaux_cream', name: 'Burdeos & Crema',
      archetypes: ['editorial_magazine', 'emocional', 'comercial'],
      mode: 'dark', bgBase: '#240E14', bgDeep: '#12060A', veilTop: 0.74, veilBottom: 0.90,
      glow: 'rgba(217, 167, 115, 0.12)', text: '#F9F2EC', subtext: 'rgba(249, 242, 236, 0.84)',
      accent: '#D9A773', rule: 'rgba(249, 242, 236, 0.28)', pillBorder: 'rgba(217, 167, 115, 0.66)',
      pillBg: 'rgba(36, 14, 20, 0.62)', headlineFont: EDITORIAL_SERIF, headlineWeight: 700,
      headlineScale: 0.94, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'forest_ivory', name: 'Verde Botánico & Marfil',
      archetypes: ['high_trust_guide', 'autoridad', 'educativo'],
      mode: 'dark', bgBase: '#10211B', bgDeep: '#07120E', veilTop: 0.74, veilBottom: 0.90,
      glow: 'rgba(200, 178, 122, 0.10)', text: '#F3F2EC', subtext: 'rgba(243, 242, 236, 0.84)',
      accent: '#C8B27A', rule: 'rgba(243, 242, 236, 0.28)', pillBorder: 'rgba(200, 178, 122, 0.62)',
      pillBg: 'rgba(16, 33, 27, 0.60)', headlineFont: DISPLAY_SANS, headlineWeight: 800,
      headlineScale: 0.98, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'terracotta_linen', name: 'Terracota & Lino',
      archetypes: ['pain_to_action', 'emocional', 'comercial'],
      mode: 'light', bgBase: '#EFE5DA', bgDeep: '#E2D2C0', veilTop: 0.90, veilBottom: 0.95,
      glow: 'rgba(166, 75, 42, 0.10)', text: '#2A1E19', subtext: 'rgba(42, 30, 25, 0.78)',
      accent: '#A64B2A', rule: 'rgba(42, 30, 25, 0.26)', pillBorder: 'rgba(166, 75, 42, 0.65)',
      pillBg: 'rgba(239, 229, 218, 0.80)', headlineFont: EDITORIAL_SERIF, headlineWeight: 700,
      headlineScale: 0.94, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'slate_blue_paper', name: 'Azul Pizarra & Papel',
      archetypes: ['high_trust_guide', 'educativo', 'autoridad'],
      mode: 'light', bgBase: '#EEF2F5', bgDeep: '#DDE4EA', veilTop: 0.91, veilBottom: 0.96,
      glow: 'rgba(53, 92, 125, 0.08)', text: '#17222D', subtext: 'rgba(23, 34, 45, 0.78)',
      accent: '#355C7D', rule: 'rgba(23, 34, 45, 0.24)', pillBorder: 'rgba(53, 92, 125, 0.62)',
      pillBg: 'rgba(238, 242, 245, 0.82)', headlineFont: DISPLAY_SANS, headlineWeight: 700,
      headlineScale: 0.98, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'espresso_champagne', name: 'Espresso & Champán',
      archetypes: ['editorial_magazine', 'comercial', 'autoridad'],
      mode: 'dark', bgBase: '#1A1411', bgDeep: '#0D0907', veilTop: 0.74, veilBottom: 0.90,
      glow: 'rgba(212, 180, 131, 0.12)', text: '#F6F0E8', subtext: 'rgba(246, 240, 232, 0.84)',
      accent: '#D4B483', rule: 'rgba(246, 240, 232, 0.28)', pillBorder: 'rgba(212, 180, 131, 0.64)',
      pillBg: 'rgba(26, 20, 17, 0.62)', headlineFont: EDITORIAL_SERIF, headlineWeight: 700,
      headlineScale: 0.94, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'olive_stone', name: 'Oliva & Piedra',
      archetypes: ['educativo', 'high_trust_guide', 'pain_to_action'],
      mode: 'light', bgBase: '#E7E6DF', bgDeep: '#D8D6CC', veilTop: 0.90, veilBottom: 0.95,
      glow: 'rgba(94, 107, 60, 0.09)', text: '#20241A', subtext: 'rgba(32, 36, 26, 0.78)',
      accent: '#5E6B3C', rule: 'rgba(32, 36, 26, 0.24)', pillBorder: 'rgba(94, 107, 60, 0.62)',
      pillBg: 'rgba(231, 230, 223, 0.82)', headlineFont: DISPLAY_SANS, headlineWeight: 800,
      headlineScale: 0.98, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'cobalt_chalk', name: 'Cobalto Profundo & Tiza',
      archetypes: ['contrast_80_20', 'educativo', 'autoridad'],
      mode: 'dark', bgBase: '#0D1F3C', bgDeep: '#061021', veilTop: 0.72, veilBottom: 0.88,
      glow: 'rgba(143, 178, 217, 0.12)', text: '#F5F7FA', subtext: 'rgba(245, 247, 250, 0.84)',
      accent: '#8FB2D9', rule: 'rgba(245, 247, 250, 0.28)', pillBorder: 'rgba(143, 178, 217, 0.64)',
      pillBg: 'rgba(13, 31, 60, 0.60)', headlineFont: DISPLAY_SANS, headlineWeight: 800,
      headlineScale: 1.0, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    },
    {
      id: 'graphite_copper', name: 'Grafito & Cobre',
      archetypes: ['contrast_80_20', 'polemico', 'comercial'],
      mode: 'dark', bgBase: '#18181A', bgDeep: '#0B0B0C', veilTop: 0.72, veilBottom: 0.88,
      glow: 'rgba(201, 130, 91, 0.12)', text: '#F4F1ED', subtext: 'rgba(244, 241, 237, 0.84)',
      accent: '#C9825B', rule: 'rgba(244, 241, 237, 0.28)', pillBorder: 'rgba(201, 130, 91, 0.66)',
      pillBg: 'rgba(24, 24, 26, 0.60)', headlineFont: DISPLAY_SANS, headlineWeight: 800,
      headlineScale: 1.0, subFont: BODY_SANS, brandFont: EDITORIAL_SERIF
    }
  ]);

  const EDITORIAL_THEMES = Object.freeze([...CAROUSEL_THEMES, ...EXTRA_EDITORIAL_THEMES]);
  const THEME_BY_ID = Object.freeze(Object.fromEntries(EDITORIAL_THEMES.map(t => [t.id, t])));

  /** 12 diseños editoriales distintos (6 base + 6 nuevos para frases diarias, Historias, Feed y Reels). */
  const EDITORIAL_LAYOUTS = Object.freeze([
    { id: 'classic-left', name: 'Clásico revista (izq.)' },
    { id: 'centered-poster', name: 'Póster centrado' },
    { id: 'bottom-card', name: 'Panel inferior (video arriba)' },
    { id: 'split-band', name: 'Franja de acento lateral' },
    { id: 'top-hero-quote', name: 'Titular superior (video abajo)' },
    { id: 'numbered-editorial', name: 'Numeral gigante editorial' },
    { id: 'editorial-quote', name: 'Cita con comillas editoriales' },
    { id: 'daily-note-card', name: 'Nota del día (tarjeta revista)' },
    { id: 'minimal-luxury', name: 'Minimalista de lujo' },
    { id: 'split-photo-color', name: 'Mitad foto y bloque de color' },
    { id: 'rule-principle', name: 'Regla / Principio numerado' },
    { id: 'contrast-duo', name: 'Contraste rápido (dos bloques)' }
  ]);
  const LAYOUT_IDS = EDITORIAL_LAYOUTS.map(l => l.id);

  /** 5 transiciones editoriales sobrias de entrada y salida (se van alternando sin repetir). */
  const EDITORIAL_TRANSITIONS = Object.freeze([
    { id: 'fade-rise', name: 'Fundido + elevación' },
    { id: 'slide-left', name: 'Deslizamiento lateral' },
    { id: 'wipe-right', name: 'Cortina de revista' },
    { id: 'curtain-open', name: 'Apertura central' },
    { id: 'soft-scale', name: 'Enfoque suave' }
  ]);
  const TRANSITION_IDS = EDITORIAL_TRANSITIONS.map(t => t.id);

  const RECENT_KEY = 'ks-editorial-reel-themes';

  function readRecent(clientId = '') {
    try {
      const k = clientId ? `${RECENT_KEY}:${clientId}` : RECENT_KEY;
      const arr = JSON.parse(root.localStorage?.getItem(k) || '[]');
      return Array.isArray(arr) ? arr.filter(x => typeof x === 'string') : [];
    } catch { return []; }
  }

  function rememberTheme(themeId, clientId = '') {
    if (!themeId) return;
    try {
      const k = clientId ? `${RECENT_KEY}:${clientId}` : RECENT_KEY;
      const prev = readRecent(clientId).filter(id => id !== themeId);
      root.localStorage?.setItem(k, JSON.stringify([themeId, ...prev].slice(0, 6)));
    } catch {}
  }

  function hashStr(s) {
    let h = 2166136261;
    for (const ch of String(s || '')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function pickTheme({ clientId = '', archetype = '', preferred = '', exclude = [], seed = '', remember = true } = {}) {
    const pref = String(preferred || '').trim();
    if (pref && THEME_BY_ID[pref]) {
      if (remember) rememberTheme(pref, clientId);
      return THEME_BY_ID[pref];
    }
    const recent = [...(Array.isArray(exclude) ? exclude : []), ...readRecent(clientId)];
    const blocked = new Set(recent.slice(0, 6));
    const archId = String(archetype || '').trim().toLowerCase();
    const isCarSeed = String(seed || '').startsWith('car|');
    const PHOTO_CAROUSEL_IDS = new Set(['noir_photo_editorial', 'espresso_champagne', 'forest_ivory', 'bordeaux_cream', 'cobalt_chalk', 'graphite_copper', 'split_contrast']);
    const baseList = isCarSeed ? EDITORIAL_THEMES.filter(t => PHOTO_CAROUSEL_IDS.has(t.id)) : EDITORIAL_THEMES;
    const byArch = archId ? baseList.filter(t => t.archetypes.includes(archId)) : [];
    const freshArch = byArch.filter(t => !blocked.has(t.id));
    const freshAll = baseList.filter(t => !blocked.has(t.id));
    const lastId = recent[0] || '';
    const withoutLast = baseList.filter(t => t.id !== lastId);
    const pool = freshArch.length ? freshArch : (freshAll.length ? freshAll : (withoutLast.length ? withoutLast : baseList));
    const h = seed ? hashStr(seed) : Math.floor(Math.random() * pool.length);
    const chosen = pool[h % pool.length] || EDITORIAL_THEMES[0];
    if (remember) rememberTheme(chosen.id, clientId);
    return chosen;
  }

  function hexToRgba(hex, alpha = 1) {
    const h = String(hex || '#000000').replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
    const n = parseInt(full, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(alpha, 0, 1).toFixed(3)})`;
  }

  const STOP_WORDS = new Set([
    'a', 'al', 'de', 'del', 'el', 'la', 'las', 'lo', 'los', 'un', 'una', 'unos', 'unas',
    'y', 'o', 'e', 'u', 'que', 'con', 'sin', 'en', 'por', 'para', 'tu', 'tus', 'su', 'sus',
    'mi', 'mis', 'se', 'te', 'me', 'no', 'muy', 'mas', 'más', 'es', 'son', 'si', 'ni', 'pero',
    'como', 'cuando', 'sobre', 'entre', 'desde', 'hasta', 'donde', 'esta', 'este', 'esto',
    'todo', 'toda', 'todos', 'todas', 'nada', 'algo', 'solo', 'sólo', 'hay', 'ser', 'tiene',
    'tener', 'hace', 'hacer', 'está', 'están', 'esta', 'estan', 'cada', 'cual', 'quien'
  ]);
  const DANGLING_END = new Set(['a', 'al', 'de', 'del', 'el', 'la', 'las', 'lo', 'los', 'un', 'una', 'unos', 'unas', 'y', 'o', 'e', 'u', 'que', 'con', 'sin', 'en', 'por', 'para', 'tu', 'tus', 'su', 'sus', 'mi', 'mis', 'se', 'te', 'me', 'no', 'ni', 'pero', 'como', 'cuando', 'si', 'es', 'son']);

  const normWord = w => String(w || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\d%]/gu, '');

  function pickHighlightWords(text, explicitHighlight = '') {
    const set = new Set();
    const exp = words(explicitHighlight).map(normWord).filter(w => w.length >= 2);
    if (exp.length) { exp.forEach(w => set.add(w)); return set; }
    const ws = words(text);
    const pct = ws.find(w => /\d+\s*%/.test(w));
    if (pct) { set.add(normWord(pct)); return set; }
    const num = ws.find(w => /^\$?\d[\d.,]*[xXkKmM+]?$/.test(w.replace(/[.,;:!?]/g, '')));
    if (num) { set.add(normWord(num)); return set; }
    const strong = ws
      .map(raw => ({ raw, norm: normWord(raw) }))
      .filter(o => o.norm.length >= 4 && !STOP_WORDS.has(o.norm));
    if (strong.length) {
      const chosen = ws.length <= 4 ? strong[strong.length - 1] : [...strong].sort((a, b) => b.norm.length - a.norm.length)[0];
      set.add(chosen.norm);
    }
    return set;
  }

  function resolveBrand(row = {}, opts = {}) {
    const st = root.ReelStudio?.state || {};
    const rawHandle = String(opts.handle || row.handle || st.handle || '').trim();
    const handle = rawHandle ? (rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`) : '';
    const rawName = String(
      opts.businessName || row.businessName || st.clientContext?.name || st.clientContext?.businessName || handle.replace(/^@/, '') || ''
    ).trim();
    const nameWords = words(rawName);
    const brandName = nameWords.length > 3 ? nameWords.slice(0, 3).join(' ') : rawName;
    return { brandName: brandName.slice(0, 26), handle: handle.slice(0, 30) };
  }

  const KICKERS_MIDDLE = ['PUNTO CLAVE', 'PROBLEMA', 'SOLUCIÓN', 'CONSEJO', 'PASO', 'ERROR COMÚN', 'DETALLE'];
  const JARGON_KICKER_RE = /\b(gancho|hook|giro|prueba|costo|agitaci[oó]n|desarrollo|cta|cierre|carrusel\b.*l[aá]minas|l[aá]mina\s*\d*)\b/i;

  function inferKicker(beat = {}, slideIdx = 0, totalSlides = 1, row = {}) {
    const staticCar = isStaticCarousel(row, row?.directorPlan);
    const explicit = cleanText(beat.kicker || '');
    if (explicit && !JARGON_KICKER_RE.test(explicit)) return explicit.toUpperCase().slice(0, 22);
    if (slideIdx === 0) {
      if (staticCar) return '';
      const p = cleanText(row.badge || row.pillar || row.topic || '');
      if (p && p.length <= 20 && !JARGON_KICKER_RE.test(p)) return p.toUpperCase();
      return '';
    }
    const isLast = slideIdx >= totalSlides - 1 || beat.kind === 'cta' || beat.kind === 'close' || beat.kind === 'gift';
    if (isLast) return beat.kind === 'gift' ? 'REGALO' : (beat.variant === 'guardar' ? 'PARA GUARDAR' : 'RESUMEN');
    const txt = `${beat.text || ''} ${beat.rawText || ''} ${beat.headline || ''} ${beat.sub || ''}`.toLowerCase();
    const roleHint = String(beat.role || beat.stage || '').toLowerCase();
    if (/\b(mito|myth)\b/iu.test(roleHint)) return 'MITO';
    if (/\b(error|problema|problem|costo)\b/iu.test(roleHint)) return 'ERROR';
    if (/(?<!\p{L})(creer que|creen que|pensar que|piensan que|mito|mentira|falso|te dijeron|se repite que|enga[nñ]o)(?!\p{L})/iu.test(txt)) return 'MITO';
    if (/(?<!\p{L})(error|equivoc\p{L}*|no pid\p{L}*|no hac\p{L}*|evit[aá]|mal h[aá]bito|nunca|perder|pierd\p{L}*|falla|frena|mata)(?!\p{L})/iu.test(txt)) return 'ERROR';
    if (/(?<!\p{L})(soluci[oó]n|paso|hac[eé]|aplic[aá]|us[aá]|defin[ií]|empez[aá]|prob[aá]|cambi[aá]|arm[aá]|organiz[aá]|eleg[ií]|regla|clave)(?!\p{L})/iu.test(txt)) return 'SOLUCIÓN';
    if (/\d+\s*%/.test(txt)) return 'DATO';
    if (/¿|\?/.test(txt)) return 'PREGUNTA';
    return staticCar ? `PUNTO ${slideIdx}` : KICKERS_MIDDLE[(slideIdx - 1) % KICKERS_MIDDLE.length];
  }

  function trimNoDangle(str = '', maxLen = 68) {
    const clean = cleanText(str);
    if (clean.length <= maxLen) return clean;
    const ws = words(clean);
    const picked = [];
    for (const w of ws) {
      const next = [...picked, w].join(' ');
      if (picked.length >= 2 && next.length > maxLen) break;
      picked.push(w);
    }
    while (picked.length > 2 && DANGLING_END.has(normWord(picked[picked.length - 1]))) picked.pop();
    return picked.join(' ').replace(/[,;:]+$/, '');
  }

  function distillSubline(voice = '', headline = '') {
    const v = cleanText(voice).replace(/^🎁\s*/, '');
    if (!v || v.length < 18) return '';
    const headNorm = normWord(headline).slice(0, 20);
    const sentences = v.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length >= 16);
    const pick = sentences.find(s => { const sn = normWord(s); return !headNorm || !sn.startsWith(headNorm); }) || sentences[0] || v;
    if (normWord(pick) === normWord(headline)) return '';
    const hlClean = cleanText(headline).replace(/[?.!,;:]+$/g, '');
    let out = pick;
    if (hlClean.length >= 8 && out.toLowerCase().startsWith(hlClean.toLowerCase())) {
      const rest = out.slice(hlClean.length).replace(/^[\s.,;:—-]+/, '').trim();
      if (rest.length >= 12) out = rest.charAt(0).toUpperCase() + rest.slice(1);
    }
    return trimNoDangle(out, 118);
  }

  function splitHeadlineAndSub(text = '', fallbackSub = '', voiceText = '') {
    const cleaned = cleanText(text).replace(/^🎁\s*/, '');
    if (fallbackSub) return { headline: trimNoDangle(cleaned, 62), subline: trimNoDangle(fallbackSub, 128) };
    const parts = cleaned.split(/(?<=[.!?])\s+|\s*[:;—]\s+/).map(s => s.trim()).filter(Boolean);
    if (parts.length >= 2) return { headline: trimNoDangle(parts[0].replace(/[.]+$/, ''), 62), subline: trimNoDangle(parts.slice(1).join(' '), 128) };
    const ws = words(cleaned);
    if (ws.length > 7 || cleaned.length > 52) {
      const splitIdx = ws.findIndex((w, i) => i >= 3 && i <= 7 && /^(o|pero|porque|cuando|sin|donde)$/i.test(w));
      const cut = splitIdx >= 3 ? splitIdx : Math.min(5, ws.length - 2);
      const headWords = ws.slice(0, Math.max(2, cut));
      while (headWords.length > 2 && DANGLING_END.has(normWord(headWords[headWords.length - 1]))) headWords.pop();
      return { headline: headWords.join(' ').replace(/[,;:]+$/, ''), subline: trimNoDangle(ws.slice(headWords.length).join(' '), 128) };
    }
    return { headline: cleaned, subline: distillSubline(voiceText, cleaned) };
  }

  /** Asigna diseño y transición variados por placa (sin repetir dos seguidos). */
  function assignVariety(slides = [], { globalLayout = 'auto', globalTransition = 'auto', seed = 0 } = {}) {
    let prevLayout = '';
    let prevTx = '';
    const off = Math.abs(Math.floor(Number(seed) || 0));
    return slides.map((s, idx) => {
      let layout = globalLayout && globalLayout !== 'auto' && LAYOUT_IDS.includes(globalLayout)
        ? globalLayout
        : (s.isCover ? ['classic-left', 'centered-poster', 'numbered-editorial'][off % 3]
          : s.isLast ? ['classic-left', 'centered-poster', 'bottom-card'][(off + 1) % 3]
            : LAYOUT_IDS[(off + idx) % LAYOUT_IDS.length]);
      if (globalLayout === 'auto' && layout === prevLayout) {
        layout = LAYOUT_IDS.find(id => id !== prevLayout) || 'classic-left';
      }
      let tx = globalTransition && globalTransition !== 'auto' && TRANSITION_IDS.includes(globalTransition)
        ? globalTransition
        : TRANSITION_IDS[(off + idx * 2) % TRANSITION_IDS.length];
      if (globalTransition === 'auto' && tx === prevTx) {
        tx = TRANSITION_IDS.find(id => id !== prevTx) || 'fade-rise';
      }
      prevLayout = layout;
      prevTx = tx;
      return { ...s, layout: s.layout || layout, transition: s.transition || tx };
    });
  }

  /**
   * Calcula la fase visual de una placa en el instante `t`:
   *  - enter: transición de entrada (0..1)
   *  - hold: placa quieta y nítida para leer
   *  - exit: transición de salida (0..1) — revela el video de fondo limpio
   *  - breathe: 100 % video de fondo limpio (sin velo ni texto) hasta la siguiente placa
   */
  function slideShowEnd(slide, holdRatio = 0.60) {
    const dur = Math.max(0.2, Number(slide?.dur) || 3);
    const enterDur = Math.min(0.26, dur * 0.14);
    const exitDur = Math.min(0.28, dur * 0.12);
    const ratio = clamp(Number(holdRatio) || 0.60, 0.45, 0.90);
    // Lectura ágil (mín. 1.7 s) y respiro real para ver el video / Motion 3D (mín. 0.85 s)
    const showEnd = clamp(dur * ratio, Math.min(dur - 0.85, Math.max(1.7, enterDur + exitDur + 0.6)), Math.max(enterDur + exitDur + 0.35, dur - 0.85));
    return { enterDur, exitDur, showEnd, exitStart: Math.max(enterDur + 0.4, showEnd - exitDur) };
  }

  function computeSlidePhase(slide, t, { breatheEnabled = true, holdRatio = 0.60 } = {}) {
    const start = Number(slide.start) || 0;
    const dur = Math.max(0.2, Number(slide.dur) || 3);
    const local = Math.max(0, t - start);
    const enterDur = Math.min(0.26, dur * 0.14);
    const canBreathe = Boolean(breatheEnabled && !slide.isLast && dur >= 2.8);

    if (!canBreathe) {
      const exitDur = slide.isLast ? 0 : Math.min(0.18, dur * 0.09);
      if (local < enterDur) return { phase: 'enter', p: clamp(local / Math.max(0.01, enterDur), 0, 1), visible: true };
      if (!slide.isLast && local > dur - exitDur) return { phase: 'exit', p: clamp((local - (dur - exitDur)) / Math.max(0.01, exitDur), 0, 1), visible: true };
      return { phase: 'hold', p: 1, visible: true };
    }

    const { showEnd, exitStart } = slideShowEnd(slide, holdRatio);

    if (local < enterDur) return { phase: 'enter', p: clamp(local / Math.max(0.01, enterDur), 0, 1), visible: true };
    if (local < exitStart) return { phase: 'hold', p: 1, visible: true };
    if (local < showEnd) return { phase: 'exit', p: clamp((local - exitStart) / Math.max(0.01, showEnd - exitStart), 0, 1), visible: true };
    return { phase: 'breathe', p: 0, visible: false };
  }

  /**
   * Programa escenas Motion 3D editoriales limpias en las ventanas de respiro (cuando el texto de la
   * placa ya salió y se ve el video limpio), evitando encimar jamás el titular, otro Motion 3D o la cara del avatar.
   */
  function scheduleMotionInBreatheWindows(slides = [], fxList = [], { maxCount = 3, breatheEnabled = true, holdRatio = 0.60 } = {}) {
    const out = [];
    const usable = (Array.isArray(fxList) ? fxList : []).filter(Boolean);
    if (!usable.length || !Array.isArray(slides) || !slides.length || !breatheEnabled) return out;
    const windows = [];
    for (const s of slides) {
      if (s.isLast || s.kind === 'cta' || s.kind === 'close' || s.kind === 'avatar') continue;
      const start = Number(s.start) || 0;
      const dur = Number(s.dur) || 0;
      if (dur < 2.8) continue;
      const { showEnd } = slideShowEnd(s, holdRatio);
      const wStart = start + showEnd;
      const wDur = (start + dur) - wStart;
      if (wDur >= 0.85) windows.push({ start: Number(wStart.toFixed(2)), dur: Number(wDur.toFixed(2)), slide: s });
    }
    const count = Math.min(maxCount, usable.length, windows.length);
    if (!count) return out;
    for (let idx = 0; idx < count; idx++) {
      const fx = usable[idx];
      const winIdx = count === 1 ? Math.floor(windows.length / 2) : Math.floor(idx * (windows.length - 1) / (count - 1));
      const win = windows[winIdx];
      out.push({
        ...fx,
        start: win.start,
        duration: Number(clamp(win.dur, 0.85, 2.6).toFixed(2)),
        x: 0.5,
        y: 0.48,
        scale: Math.min(0.95, Number(fx.scale) || 0.90),
        editorialMotion: true,
        auto: true,
        autoDirector: true
      });
    }
    return out;
  }

  /**
   * Arma una frase real usando clips sueltos palabra por palabra de MI clon (`unit: 'palabra'`).
   * Busca primero la expresión más larga que coincida con el banco grabado del cliente.
   */
  function matchCloneWordSequence(targetPhrase = '', wordClips = []) {
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const map = new Map();
    for (const c of (Array.isArray(wordClips) ? wordClips : [])) {
      const k = norm(c?.clonePhrase || c?.avatarPhrase || '');
      if (!k || !c?.url) continue;
      if (!map.has(k)) map.set(k, c);
    }
    const targetWords = norm(targetPhrase).split(' ').filter(Boolean);
    const seq = [];
    let i = 0;
    while (i < targetWords.length) {
      let matched = null;
      let matchedLen = 0;
      for (let len = Math.min(4, targetWords.length - i); len >= 1; len--) {
        const key = targetWords.slice(i, i + len).join(' ');
        if (map.has(key)) { matched = map.get(key); matchedLen = len; break; }
      }
      if (!matched) return [];
      seq.push(matched);
      i += matchedLen;
    }
    return seq;
  }

  /**
   * Calcula el recorte limpio de entrada y salida de un clip de palabra/frase de Mi Clon
   * para evitar pausas muertas o boca congelada al unir dos videos seguidos.
   */
  function computeWordClipTrim(clip = {}, rawDuration = 0.85) {
    const raw = Math.max(0.35, Number(rawDuration) || Number(clip?.duration) || 0.85);
    const hasSpeechBounds = Number.isFinite(Number(clip?.speechStart)) && Number.isFinite(Number(clip?.speechEnd)) && Number(clip.speechEnd) > Number(clip.speechStart) + 0.15;
    if (hasSpeechBounds) {
      const s = clamp(Number(clip.speechStart) - 0.04, 0, Math.max(0, raw - 0.25));
      const e = clamp(Number(clip.speechEnd) + 0.08, s + 0.25, raw);
      return { trimStart: Number(s.toFixed(2)), trimEnd: Number(e.toFixed(2)), dur: Number((e - s).toFixed(2)) };
    }
    const lead = Number.isFinite(Number(clip?.leadTrim)) ? Math.max(0, Number(clip.leadTrim)) : (raw > 0.7 ? 0.10 : 0.04);
    const tail = Number.isFinite(Number(clip?.tailTrim)) ? Math.max(0, Number(clip.tailTrim)) : (raw > 0.9 ? 0.16 : 0.05);
    const trimStart = clamp(lead, 0, Math.max(0, raw - 0.30));
    const trimEnd = clamp(raw - tail, trimStart + 0.28, raw);
    const dur = Math.min(1.05, Math.max(0.28, trimEnd - trimStart));
    return {
      trimStart: Number(trimStart.toFixed(2)),
      trimEnd: Number((trimStart + dur).toFixed(2)),
      dur: Number(dur.toFixed(2))
    };
  }

  const CLONE_FLOW_PAIRS = new Set([
    'hola>como estas', 'hola>buen dia', 'hola>buenas', 'buenas>como estas', 'buen dia>como estas',
    'gracias>por', 'por>quedarte', 'quedarte>hasta', 'hasta>el', 'el>final',
    'por>ver', 'ver>el', 'ver>este', 'si>te', 'no>te', 'en>este', 'te>voy'
  ]);

  /**
   * Evalúa qué tan natural queda unir dos clips de Mi Clon (misma ropa/look, rol compatible,
   * continuidad de frase y cero repetición).
   */
  function scoreCloneTransition(prevClip, nextClip) {
    if (!prevClip || !nextClip) return 0;
    const prevId = String(prevClip.id || prevClip.url || prevClip.filename || '');
    const nextId = String(nextClip.id || nextClip.url || nextClip.filename || '');
    if (prevId && nextId && prevId === nextId) return -100;
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    let score = 0;
    const lookA = prevClip.avatarLookId || prevClip.lookId || prevClip.look || '';
    const lookB = nextClip.avatarLookId || nextClip.lookId || nextClip.look || '';
    if (lookA && lookB) score += (lookA === lookB ? 40 : -30);
    const phraseA = norm(prevClip.clonePhrase || prevClip.avatarPhrase || '');
    const phraseB = norm(nextClip.clonePhrase || nextClip.avatarPhrase || '');
    if (phraseA && phraseB && CLONE_FLOW_PAIRS.has(`${phraseA}>${phraseB}`)) score += 35;
    if (prevClip.cloneUnit === 'palabra' && nextClip.cloneUnit === 'palabra') score += 15;
    const roleA = String(prevClip.avatarRole || '');
    const roleB = String(nextClip.avatarRole || '');
    if (roleA && roleB) {
      if ((roleA === 'hook' && roleB === 'body') || (roleA === 'body' && roleB === 'connector') || (roleA === 'connector' && roleB === 'closer')) score += 18;
      else if (roleA === 'closer' && roleB === 'hook') score -= 12;
    }
    if (prevClip.bgGroup && nextClip.bgGroup) score += (prevClip.bgGroup === nextClip.bgGroup ? 20 : -15);
    return score;
  }

  /**
   * Construye el mapa de conectores precalculados entre todos los videos del clon del cliente
   * para que la IA elija uniones limpias y consistentes sin cortes bruscos.
   */
  function buildCloneConnectorGraph(cloneClips = []) {
    const list = (Array.isArray(cloneClips) ? cloneClips : []).filter(c => c && c.url);
    const edges = {};
    let totalEdges = 0;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const key = String(a.id || a.filename || a.url || i);
      const nexts = [];
      for (let j = 0; j < list.length; j++) {
        if (i === j) continue;
        const b = list[j];
        const sc = scoreCloneTransition(a, b);
        if (sc >= 15) {
          nexts.push({ id: String(b.id || b.filename || b.url || j), phrase: b.clonePhrase || b.avatarPhrase || '', score: sc });
          totalEdges++;
        }
      }
      nexts.sort((x, y) => y.score - x.score);
      edges[key] = nexts.slice(0, 8);
    }
    return { nodes: list.length, totalEdges, edges };
  }

  function applySlideOverrides(slides = [], overrides = {}) {
    if (!overrides || typeof overrides !== 'object') return slides;
    return slides.map(s => {
      const ov = overrides[s.index] || overrides[String(s.index)];
      if (!ov || typeof ov !== 'object') return s;
      return {
        ...s,
        ...(ov.kicker !== undefined ? { kicker: String(ov.kicker).toUpperCase().slice(0, 24) } : {}),
        ...(ov.headline !== undefined ? { headline: String(ov.headline).slice(0, 90) } : {}),
        ...(ov.subline !== undefined ? { subline: String(ov.subline).slice(0, 150) } : {}),
        ...(ov.highlight !== undefined ? { highlight: String(ov.highlight).slice(0, 40) } : {}),
        ...(ov.pill !== undefined ? { pill: String(ov.pill).slice(0, 40) } : {}),
        ...(ov.layout && LAYOUT_IDS.includes(ov.layout) ? { layout: ov.layout } : {}),
        ...(ov.transition && TRANSITION_IDS.includes(ov.transition) ? { transition: ov.transition } : {})
      };
    });
  }

  function isStaticCarousel(row, plan) {
    return Boolean(
      row?.cfg?.isCarousel ||
      row?.cfg?.staticCarousel ||
      row?.format === 'carousel' ||
      plan?.isCarousel ||
      plan?.staticCarousel
    );
  }

  function isStoryFormat(row, plan) {
    return Boolean(
      row?.format === 'story' ||
      row?.cfg?.isStory ||
      row?.cfg?.outFormat === 'story' ||
      plan?.isStory ||
      plan?.format === 'story'
    );
  }

  function buildSlidesFromBeats(beats = [], row = {}, { keyword = '' } = {}) {
    const slideBeats = beats.filter(b => b && b.kind !== 'avatar' && b.kind !== 'template');
    const groups = [];
    for (const b of slideBeats) {
      const prev = groups[groups.length - 1];
      if (prev && b.kind === 'broll' && prev.kind === 'broll' && b.block !== undefined && prev.block === b.block) {
        prev.end = Math.max(prev.end, (Number(b.start) || 0) + (Number(b.dur) || 0));
        prev.dur = Math.max(0.1, prev.end - prev.start);
        continue;
      }
      const start = Number(b.start) || 0;
      const dur = Math.max(0.1, Number(b.dur) || 2.8);
      groups.push({
        kind: b.kind, block: b.block, start, end: start + dur, dur,
        rawText: b.text || b.headline || '', rawSub: b.sub || b.subline || '',
        rawVoice: b.voice || '', variant: b.variant || '', kicker: b.kicker || ''
      });
    }

    const total = Math.max(1, groups.length);
    const rawSlides = groups.map((g, idx) => {
      const isLast = idx === total - 1;
      const { headline, subline } = splitHeadlineAndSub(g.rawText, g.rawSub, g.rawVoice);
      let pill = '';
      const staticModeEarly = isStaticCarousel(row, row?.directorPlan);
      const storyModeEarly = isStoryFormat(row, row?.directorPlan);
      if (isLast || g.kind === 'cta' || g.kind === 'close' || g.kind === 'gift') {
        if (storyModeEarly) {
          pill = cleanText(g.pill || row.storyCta || 'Respondeme esta historia').slice(0, 34);
        } else if (g.kind === 'gift' || (keyword && /coment/i.test(`${headline} ${subline}`))) pill = `Comentá «${keyword || 'INFO'}»`;
        else if (g.variant === 'guardar' || /guard/i.test(`${headline} ${subline}`)) pill = staticModeEarly ? 'Guardá este carrusel' : 'Guardá este reel';
        else if (g.variant === 'seguir' || /seguim/i.test(`${headline} ${subline}`)) pill = 'Seguime para más';
        else pill = 'Comentá y contanos';
      }
      const kicker = inferKicker(g, idx, total, row);
      const fallbackSub = !subline && isLast ? (storyModeEarly ? '' : (row.question || 'Te leo abajo en comentarios.')) : subline;
      return {
        index: idx + 1, total,
        start: Number(g.start.toFixed(2)), end: Number(g.end.toFixed(2)), dur: Number(g.dur.toFixed(2)),
        kind: g.kind, kicker,
        // Nunca cortar a mitad de palabra ("…pero conecta p"): recorte en palabra entera
        headline: headline || trimNoDangle(row.hook || '', 72),
        subline: trimNoDangle(fallbackSub, 128),
        pill, isCover: idx === 0, isLast,
        ctaHint: (!isLast && !storyModeEarly) ? 'Seguí →' : ''
      };
    });
    const staticMode = isStaticCarousel(row, row?.directorPlan);
    const varied = assignVariety(rawSlides, {
      globalLayout: row?.cfg?.editorialLayout || 'auto',
      globalTransition: staticMode ? 'none' : (row?.cfg?.editorialTransition || 'auto'),
      seed: hashStr(`${row?.id || ''}|${row?.hook || ''}|${Number(row?.__buildNonce) || 0}`)
    });
    const out = applySlideOverrides(varied, row?.cfg?.editorialOverrides);
    return staticMode ? out.map(s => ({ ...s, transition: 'none' })) : out;
  }

  function readingDuration(text = '', sub = '', min = 2.8, max = 4.8) {
    const wc = words(`${text} ${sub}`).length;
    // Ritmo ágil de reel (lectura cómoda + breve respiro para video / Motion 3D)
    return Number(clamp(1.7 + wc * 0.21, min, max).toFixed(2));
  }

  function buildEditorialPlanBeats(row = {}, plan = {}) {
    const rawBeats = Array.isArray(plan?.beats) ? plan.beats : [];
    if (rawBeats.length) {
      let t = 0;
      return rawBeats.map(b => {
        const readDur = readingDuration(b.text || b.headline || '', b.sub || b.subline || '');
        const dur = Number(Math.max(Number(b.dur) || 0, readDur).toFixed(2));
        const start = Number(t.toFixed(2));
        t += dur;
        return { ...b, start, dur };
      });
    }
    const items = [];
    const hook = cleanText(row.hook || 'Esto cambia tu resultado');
    const hookSub = cleanText(row.bridge || row.hook2 || '');
    items.push({ kind: 'hook', text: hook, sub: hookSub, dur: readingDuration(hook, hookSub, 2.8, 4.6) });
    [row.problem, row.development, row.delivery || row.value]
      .map(cleanText).filter(Boolean).slice(0, 3)
      .forEach(text => items.push({ kind: 'screen', text, dur: readingDuration(text, '', 2.8, 4.8) }));
    const closeText = cleanText(row.cta || row.question || '¿Qué harías en tu caso?');
    let closeSub = cleanText(row.reveal || 'Te leo abajo en comentarios.');
    const normCmp = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const ctN = normCmp(closeText), csN = normCmp(closeSub);
    if (csN && ctN && (csN === ctN || ctN.includes(csN) || (/^comenta\s+\w+/.test(csN) && ctN.includes(csN.split(' ').slice(0, 2).join(' '))))) {
      closeSub = row.question && normCmp(row.question) !== ctN ? cleanText(row.question) : '';
    }
    items.push({
      kind: 'close',
      variant: row.commentKeyword ? 'pregunta' : (row.question ? 'pregunta' : 'guardar'),
      text: closeText, sub: closeSub, dur: readingDuration(closeText, closeSub, 2.8, 4.6)
    });
    let t = 0;
    return items.map(it => { const start = Number(t.toFixed(2)); t += it.dur; return { ...it, start }; });
  }

  function wrapLines(ctx, text, maxW) {
    const out = [];
    let line = '';
    for (const w of words(text)) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width > maxW && line) { out.push(line); line = w; }
      else line = next;
    }
    if (line) out.push(line);
    return out;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else {
      const rad = Math.min(r, w / 2, h / 2);
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + w, y, x + w, y + h, rad);
      ctx.arcTo(x + w, y + h, x, y + h, rad);
      ctx.arcTo(x, y + h, x, y, rad);
      ctx.arcTo(x, y, x + w, y, rad);
      ctx.closePath();
    }
  }

  /** Flecha vectorial nítida (evita que «→» salga como punto si una fuente no trae el glifo). */
  function drawVectorArrow(ctx, x, y, size, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, size * 0.12);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + size, y);
    ctx.moveTo(x + size * 0.62, y - size * 0.34);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x + size * 0.62, y + size * 0.34);
    ctx.stroke();
    ctx.restore();
  }

  function activeAvatarOverlayLayout(row, t) {
    const clips = Array.isArray(row?.clips) ? row.clips : [];
    let cursor = 0;
    for (const c of clips) {
      if (!c) continue;
      const dur = c.type === 'image' ? (Number(c.duration) || 2.5) : Math.max(0.1, (Number(c.trimEnd) || 0) - (Number(c.trimStart) || 0));
      if (t >= cursor - 0.01 && t < cursor + dur + 0.01) {
        if (c.avatar) return 'full-avatar';
        const mode = c.overlayMedia?.mode || c.overlayMedia?.layout || '';
        if (mode === 'split-side') return 'split-side';
        if (mode === 'split' || mode === 'split-50' || mode === 'split-video-focus') return 'split-bottom';
        if (mode === 'pip-editorial') return 'pip-editorial';
        return 'none';
      }
      cursor += dur;
    }
    return 'none';
  }

  function drawBrandFooter(ctx, theme, brand, W, H, { y = H * 0.805, left = W * 0.075, showArrow = false, centered = false, alpha = 1 } = {}) {
    if (!brand.brandName && !brand.handle && !showArrow) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.textBaseline = 'top';
    if (centered) {
      ctx.textAlign = 'center';
      if (brand.brandName) {
        ctx.font = `600 ${Math.round(W * 0.044)}px ${theme.brandFont}`;
        ctx.fillStyle = theme.text;
        ctx.fillText(brand.brandName, W / 2, y);
      }
      if (brand.handle) {
        ctx.font = `500 ${Math.round(W * 0.025)}px ${theme.subFont}`;
        ctx.fillStyle = theme.subtext;
        ctx.fillText(brand.handle, W / 2, y + W * 0.050);
      }
    } else {
      ctx.textAlign = 'left';
      if (brand.brandName) {
        ctx.font = `600 ${Math.round(W * 0.044)}px ${theme.brandFont}`;
        ctx.fillStyle = theme.text;
        ctx.shadowColor = theme.mode === 'dark' ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.25)';
        ctx.shadowBlur = theme.mode === 'dark' ? 8 : 0;
        ctx.fillText(brand.brandName, left, y);
      }
      if (brand.handle) {
        const hy = y + W * 0.050;
        ctx.font = `500 ${Math.round(W * 0.025)}px ${theme.subFont}`;
        ctx.fillStyle = theme.subtext;
        ctx.fillText(brand.handle, left, hy);
        const hw = ctx.measureText(brand.handle).width;
        ctx.beginPath();
        ctx.arc(left + hw + W * 0.014, hy + W * 0.013, Math.max(3, W * 0.005), 0, Math.PI * 2);
        ctx.fillStyle = theme.accent;
        ctx.fill();
      }
      if (showArrow) {
        ctx.shadowColor = 'transparent';
        ctx.textAlign = 'right';
        ctx.font = `600 ${Math.round(W * 0.028)}px ${theme.subFont}`;
        ctx.fillStyle = theme.text;
        const label = 'Seguí';
        const arrowW = W * 0.028;
        const textRight = W - W * 0.075 - arrowW - W * 0.012;
        ctx.fillText(label, textRight, y + W * 0.044);
        drawVectorArrow(ctx, textRight + W * 0.012, y + W * 0.058, arrowW, theme.accent);
      }
    }
    ctx.restore();
  }

  function drawAvatarSubtitles(ctx, theme, text, W, H, alpha, brand) {
    if (text) {
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      const maxW = W * 0.80;
      const fontSize = Math.round(W * 0.054);
      ctx.font = `800 ${fontSize}px ${BODY_SANS}`;
      const lines = wrapLines(ctx, text, maxW).slice(0, 3);
      const lh = fontSize * 1.24;
      const y0 = H * 0.655;
      const g = ctx.createLinearGradient(0, y0 - H * 0.05, 0, H);
      g.addColorStop(0, 'rgba(4,8,16,0)');
      g.addColorStop(0.35, 'rgba(4,8,16,0.48)');
      g.addColorStop(1, 'rgba(4,8,16,0.78)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y0 - H * 0.05, W, H - (y0 - H * 0.05));

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';
      const hlSet = pickHighlightWords(text);
      lines.forEach((ln, li) => {
        const ly = y0 + li * lh;
        const ws = ln.split(' ');
        const fullW = ctx.measureText(ln).width;
        let x = W / 2 - fullW / 2;
        ws.forEach((word, wi) => {
          const isHl = hlSet.has(normWord(word));
          ctx.lineWidth = Math.max(4, W * 0.008);
          ctx.strokeStyle = 'rgba(0,0,0,0.68)';
          ctx.strokeText(word, x + ctx.measureText(word).width / 2, ly);
          ctx.fillStyle = isHl ? theme.accent : '#FFFFFF';
          ctx.fillText(word, x + ctx.measureText(word).width / 2, ly);
          x += ctx.measureText(wi < ws.length - 1 ? `${word} ` : word).width;
        });
      });
      ctx.restore();
    }
    drawBrandFooter(ctx, { ...theme, text: '#FFFFFF', subtext: 'rgba(255,255,255,0.78)', mode: 'dark' }, brand, W, H, { y: H * 0.815, alpha: 0.86 });
  }

  /** Transformación + recorte de transición (entrada / salida editorial suave). */
  function transitionParams(txId, phase, p, W, H) {
    const ease = phase === 'enter' ? (1 - Math.pow(1 - p, 3)) : (phase === 'exit' ? 1 - Math.pow(p, 2.2) : 1);
    const out = { alpha: clamp(ease, 0, 1), dx: 0, dy: 0, scale: 1, clipRect: null };
    if (phase === 'hold') return out;
    const dir = phase === 'enter' ? 1 : -1;
    if (txId === 'slide-left') {
      out.dx = (1 - ease) * W * 0.14 * dir;
    } else if (txId === 'wipe-right') {
      const w = W * ease;
      out.clipRect = phase === 'enter' ? [0, 0, w, H] : [W - w, 0, w, H];
    } else if (txId === 'curtain-open') {
      const ch = H * ease;
      out.clipRect = [0, (H - ch) / 2, W, ch];
    } else if (txId === 'soft-scale') {
      out.scale = phase === 'enter' ? (1.05 - 0.05 * ease) : (1.0 - 0.03 * (1 - ease));
    } else {
      // fade-rise
      out.dy = (1 - ease) * H * 0.025 * dir;
    }
    return out;
  }

  function drawHeadlineLine(ctx, ln, startX, ly, hlSet, theme, align) {
    const ws = ln.split(' ');
    const fullW = ctx.measureText(ln).width;
    let x = align === 'center' ? startX - fullW / 2 : startX;
    ctx.textAlign = 'left';
    ws.forEach((word, wi) => {
      ctx.fillStyle = hlSet.has(normWord(word)) ? theme.accent : theme.text;
      ctx.fillText(word, x, ly);
      x += ctx.measureText(wi < ws.length - 1 ? `${word} ` : word).width;
    });
  }

  function drawPill(ctx, theme, text, x, y, maxW, W, centered = false, scale = 1) {
    const sc = Math.max(0.6, Math.min(1.8, Number(scale) || 1));
    const pillH = Math.round(W * 0.088 * sc);
    const pillFont = Math.round(W * 0.032 * sc);
    ctx.font = `600 ${pillFont}px ${BODY_SANS}`;
    const iconGap = W * 0.056 * sc;
    const padX = W * 0.044 * sc;
    const pw = Math.min(maxW, ctx.measureText(text).width + iconGap + padX * 2);
    const px = centered ? (W - pw) / 2 : x;
    drawRoundedRect(ctx, px, y, pw, pillH, pillH / 2);
    ctx.fillStyle = theme.pillBg;
    ctx.fill();
    ctx.lineWidth = Math.max(2, W * 0.003);
    ctx.strokeStyle = theme.pillBorder;
    ctx.stroke();

    const icX = px + padX + W * 0.015 * sc;
    const icY = y + pillH / 2 - W * 0.001 * sc;
    const icR = W * 0.0125 * sc;
    ctx.beginPath();
    ctx.arc(icX, icY, icR, Math.PI * 0.85, Math.PI * 2.65);
    ctx.lineTo(icX - icR * 0.95, icY + icR * 1.05);
    ctx.closePath();
    ctx.lineWidth = Math.max(2, W * 0.0026);
    ctx.strokeStyle = theme.accent;
    ctx.stroke();

    ctx.fillStyle = theme.text;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, px + padX + iconGap, y + pillH / 2 + 1);
    return { h: pillH, x: px, w: pw };
  }

  function drawFrame(ctx, row, plan, t, W, H, opts = {}) {
    if (!ctx || !plan) return false;
    const isStory = Boolean(opts?.storyMode || isStoryFormat(row, plan));
    // Carrusel de feed (NO historias): se diseña dentro de la franja 4:5 (1080×1350) centrada.
    // Historias siempre usan pantalla completa 9:16 (1080×1920) con zonas seguras superior/inferior.
    if (!opts._feedBand && !isStory && isStaticCarousel(row, plan) && H / W > 1.5) {
      const bandH = Math.round(W * 1350 / 1080);
      const offY = Math.round((H - bandH) / 2);
      ctx.save();
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, offY);
      ctx.fillRect(0, offY + bandH, W, H - offY - bandH);
      ctx.translate(0, offY);
      const hbBefore = opts.hitBoxes ? new Set(Object.keys(opts.hitBoxes)) : null;
      const r = drawFrame(ctx, row, plan, t, W, bandH, { ...opts, _feedBand: true });
      ctx.restore();
      if (hbBefore) {
        for (const [k, box] of Object.entries(opts.hitBoxes)) {
          if (!hbBefore.has(k) && box && typeof box.y === 'number') box.y += offY;
        }
      }
      return r;
    }
    const theme = (plan.editorialTheme && typeof plan.editorialTheme === 'object' && plan.editorialTheme.bgBase)
      ? plan.editorialTheme
      : (THEME_BY_ID[plan.editorialThemeId] || EDITORIAL_THEMES[0]);
    const brand = resolveBrand(row, opts);
    const beats = Array.isArray(plan.beats) ? plan.beats : [];
    const curBeat = beats.find(x => t >= (Number(x.start) || 0) && t < (Number(x.start) || 0) + (Number(x.dur) || 0)) || beats[beats.length - 1];
    const staticCar = isStaticCarousel(row, plan);
    const overlayLayout = staticCar ? 'none' : activeAvatarOverlayLayout(row, t);

    // 1) Avatar hablando a pantalla completa: cara 100 % limpia + subtítulos editoriales abajo (NUNCA en carruseles estáticos)
    if (!staticCar && (curBeat?.kind === 'avatar' || (!curBeat && overlayLayout === 'full-avatar'))) {
      const subsOn = root.StudioAudio?.subtitlesOn?.() !== false;
      const skipCloneSub = Boolean(curBeat?.isCloneWord || curBeat?.skipAutoSubs);
      let text = '';
      if (subsOn && !skipCloneSub && curBeat?.kind === 'avatar') {
        const srcT = (Number(curBeat.src) || 0) + (t - (Number(curBeat.start) || 0));
        const cue = (plan.subs?.[curBeat.mediaIndex] || []).find(x => srcT >= x.start && srcT < x.end + 0.14);
        text = cue ? cue.text : '';
      }
      const alpha = curBeat ? clamp(Math.min((t - curBeat.start) / 0.18, (curBeat.start + curBeat.dur - t) / 0.18 + 0.25), 0, 1) : 1;
      drawAvatarSubtitles(ctx, theme, text, W, H, alpha, brand);
      return true;
    }

    // 2) Placa editorial con fase dinámica (enter → hold → exit → breathe con video limpio)
    const slides = Array.isArray(plan.editorialSlides) && plan.editorialSlides.length
      ? plan.editorialSlides
      : buildSlidesFromBeats(beats, row, { keyword: plan.keyword });
    const slide = staticCar
      ? (slides.find(s => t >= s.start && t < s.end) || slides[slides.length - 1] || null)
      : (slides.find(s => t >= s.start - 0.05 && t <= s.end + 0.05)
        || (slides.length && t <= slides[slides.length - 1].end + 0.6 ? slides[slides.length - 1] : null));
    if (!slide) return false;

    const breatheEnabled = staticCar ? false : (row?.cfg?.editorialBreathe !== false);
    const holdRatio = Number(row?.cfg?.editorialHoldRatio) || 0.64;
    const phaseInfo = staticCar
      ? { phase: 'hold', p: 1, visible: true }
      : computeSlidePhase(slide, t, { breatheEnabled, holdRatio });

    // En fase BREATHE: cero velo ni texto — solo video real respirando + firma sutilísima
    if (!phaseInfo.visible) {
      if (brand.handle && !row?.cfg?.hideWatermark) {
        ctx.save();
        ctx.globalAlpha = 0.58;
        ctx.font = `600 ${Math.round(W * 0.024)}px ${BODY_SANS}`;
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 8;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(brand.handle, W * 0.075, H * 0.82);
        ctx.restore();
      }
      return true;
    }

    const tx = staticCar
      ? { alpha: 1, dx: 0, dy: 0, scale: 1, clipRect: null }
      : transitionParams(slide.transition || 'fade-rise', phaseInfo.phase, phaseInfo.p, W, H);
    const isSplitBottom = overlayLayout === 'split-bottom';
    const isSplitSide = overlayLayout === 'split-side';
    const layout = (isSplitBottom || isSplitSide) ? 'classic-left' : (slide.layout || 'classic-left');
    const isCentered = layout === 'centered-poster' || layout === 'minimal-luxury' || layout === 'editorial-quote' || layout === 'daily-note-card' || layout === 'rule-principle';
    const isBottomCard = layout === 'bottom-card';
    const isTopHero = layout === 'top-hero-quote';
    const isSplitBand = layout === 'split-band';
    const isNumbered = layout === 'numbered-editorial';
    const isQuote = layout === 'editorial-quote';
    const isDailyNote = layout === 'daily-note-card';
    const isMinimalLux = layout === 'minimal-luxury';
    const isSplitPhotoColor = layout === 'split-photo-color';
    const isRulePrinciple = layout === 'rule-principle';
    const isContrastDuo = layout === 'contrast-duo';

    ctx.save();
    if (tx.clipRect && ctx.rect && ctx.clip) {
      ctx.beginPath();
      ctx.rect(tx.clipRect[0], tx.clipRect[1], tx.clipRect[2], tx.clipRect[3]);
      ctx.clip();
    }
    ctx.globalAlpha = tx.alpha;

    const activeClip = Array.isArray(row?.clips) ? row.clips[Math.max(0, (Number(slide.index) || 1) - 1)] : null;
    const solidNoBg = Boolean((staticCar || isStory) && (row?.cfg?.carouselNoBg || row?.cfg?.storyNoBg || !Array.isArray(row?.clips) || !row.clips.length || !activeClip || activeClip.mediaIndex < 0));
    const isPhotoCarousel = staticCar && !solidNoBg;
    // En carruseles con foto real: velo sutil para que la imagen se vea viva, nítida y con profundidad
    const vTop = solidNoBg ? 1 : (isPhotoCarousel ? Math.min(theme.veilTop, theme.mode === 'light' ? 0.34 : 0.48) : theme.veilTop);
    const vBot = solidNoBg ? 1 : (isPhotoCarousel ? Math.min(theme.veilBottom, theme.mode === 'light' ? 0.56 : 0.72) : theme.veilBottom);
    const glassCardMode = isPhotoCarousel && !isBottomCard && !isTopHero && !isSplitPhotoColor && !isDailyNote && !isContrastDuo && !isSplitBottom && !isSplitSide;
    const drawTheme = glassCardMode
      ? { ...theme, mode: 'dark', text: '#FAFAFA', subtext: 'rgba(242, 240, 235, 0.90)', rule: 'rgba(255, 255, 255, 0.32)', pillBg: 'rgba(12, 14, 18, 0.58)' }
      : theme;

    // Velo / panel editorial según el diseño de esta placa
    if (isSplitBottom) {
      const gv = ctx.createLinearGradient(0, 0, 0, H * 0.56);
      gv.addColorStop(0, hexToRgba(theme.bgDeep, Math.min(0.95, vTop + 0.12)));
      gv.addColorStop(0.85, hexToRgba(theme.bgBase, vBot));
      gv.addColorStop(1, hexToRgba(theme.bgBase, solidNoBg ? 1 : 0));
      ctx.fillStyle = gv;
      ctx.fillRect(0, 0, W, solidNoBg ? H : H * 0.56);
    } else if (isSplitSide) {
      const gh = ctx.createLinearGradient(0, 0, W * 0.62, 0);
      gh.addColorStop(0, hexToRgba(theme.bgDeep, Math.min(0.96, vTop + 0.14)));
      gh.addColorStop(0.80, hexToRgba(theme.bgBase, vBot));
      gh.addColorStop(1, hexToRgba(theme.bgBase, solidNoBg ? 1 : 0));
      ctx.fillStyle = gh;
      ctx.fillRect(0, 0, solidNoBg ? W : W * 0.62, H);
    } else if (isSplitPhotoColor) {
      const splitY = isStory ? 0.45 : 0.46;
      if (solidNoBg) {
        ctx.fillStyle = theme.bgDeep;
        ctx.fillRect(0, 0, W, H * splitY);
        ctx.fillStyle = theme.bgBase;
        ctx.fillRect(0, H * splitY, W, H * (1 - splitY));
        ctx.fillStyle = hexToRgba(theme.accent, 0.14);
        ctx.fillRect(W * 0.08, H * 0.16, W * 0.84, H * (splitY - 0.22));
      } else {
        // Mitad superior con foto limpia; corte horizontal limpio y bloque editorial sólido abajo
        const gt = ctx.createLinearGradient(0, 0, 0, H * 0.16);
        gt.addColorStop(0, hexToRgba(theme.bgDeep, 0.45));
        gt.addColorStop(1, hexToRgba(theme.bgDeep, 0));
        ctx.fillStyle = gt;
        ctx.fillRect(0, 0, W, H * 0.16);
        ctx.fillStyle = theme.bgBase;
        ctx.fillRect(0, H * splitY, W, H * (1 - splitY));
      }
      ctx.fillStyle = theme.accent;
      ctx.fillRect(0, H * splitY - 2, W, Math.max(4, W * 0.006));
    } else if (isBottomCard) {
      if (solidNoBg) {
        const gFull = ctx.createLinearGradient(0, 0, 0, H);
        gFull.addColorStop(0, theme.bgDeep);
        gFull.addColorStop(1, theme.bgBase);
        ctx.fillStyle = gFull;
        ctx.fillRect(0, 0, W, H);
      } else {
        // Mitad superior foto libre; tarjeta editorial con espacio cómodo para titular + bajada + botón + firma
        const cardTop = staticCar ? 0.44 : 0.50;
        const gradStart = staticCar ? 0.28 : 0.34;
        const gc = ctx.createLinearGradient(0, H * gradStart, 0, H * (cardTop + 0.02));
        gc.addColorStop(0, hexToRgba(theme.bgBase, 0));
        gc.addColorStop(1, hexToRgba(theme.bgBase, vBot));
        ctx.fillStyle = gc;
        ctx.fillRect(0, H * gradStart, W, H * (cardTop + 0.02 - gradStart));
        ctx.fillStyle = hexToRgba(theme.bgDeep, Math.min(0.96, vBot + 0.04));
        ctx.fillRect(0, H * cardTop, W, H * (1 - cardTop));
      }
    } else if (isTopHero) {
      if (solidNoBg) {
        const gFull = ctx.createLinearGradient(0, 0, 0, H);
        gFull.addColorStop(0, theme.bgDeep);
        gFull.addColorStop(1, theme.bgBase);
        ctx.fillStyle = gFull;
        ctx.fillRect(0, 0, W, H);
      } else {
        // Zona inferior libre para la foto; velo elegante solo en la mitad superior
        const gt = ctx.createLinearGradient(0, 0, 0, H * 0.60);
        gt.addColorStop(0, hexToRgba(theme.bgDeep, Math.min(0.95, vTop + 0.14)));
        gt.addColorStop(0.75, hexToRgba(theme.bgBase, vBot * 0.9));
        gt.addColorStop(1, hexToRgba(theme.bgBase, 0));
        ctx.fillStyle = gt;
        ctx.fillRect(0, 0, W, H * 0.60);
      }
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, hexToRgba(theme.bgDeep, vTop));
      g.addColorStop(0.55, hexToRgba(theme.bgBase, (vTop + vBot) / 2));
      g.addColorStop(1, hexToRgba(theme.bgDeep, vBot));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      const rg = ctx.createRadialGradient(W * 0.72, H * 0.42, W * 0.05, W * 0.72, H * 0.42, W * 0.85);
      rg.addColorStop(0, theme.glow);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }

    // Aplicar desplazamiento/escala suave al contenido editorial
    if (tx.dx || tx.dy || tx.scale !== 1) {
      ctx.translate(W / 2 + tx.dx, H / 2 + tx.dy);
      ctx.scale(tx.scale, tx.scale);
      ctx.translate(-W / 2, -H / 2);
    }

    const left = isSplitBand ? W * 0.115 : W * 0.075;
    const right = W - W * 0.075;
    const maxW = isSplitSide ? W * 0.44 : (W - left - W * 0.075);
    const posMap = row?.cfg?.editorialOverrides?.[slide.index]?.pos || {};
    const pOf = f => {
      const p = posMap[f] || {};
      return { dx: Number(p.dx) || 0, dy: Number(p.dy) || 0, scale: clamp(Number(p.scale) || 1, 0.5, 2.2) };
    };
    const kickerPos = pOf('kicker');
    const headPos = pOf('headline');
    const subPos = pOf('subline');
    const pillPos = pOf('pill');

    const headerY = (isBottomCard ? H * (staticCar ? 0.468 : 0.515) : (isSplitPhotoColor ? H * 0.49 : (isSplitBottom ? H * 0.072 : (isStory ? H * 0.14 : H * 0.088)))) + kickerPos.dy;
    const headerX = left + kickerPos.dx;
    const counterText = isStory ? '' : `${pad2(slide.index)} / ${pad2(slide.total)}`;
    const kickerSize = Math.round(W * 0.029 * kickerPos.scale);

    // Decoración de fondo propia de los 6 nuevos diseños editoriales
    if (isDailyNote) {
      const cardX = W * 0.068;
      const cardW = W * 0.864;
      const cardY = isStory ? H * 0.21 : H * 0.19;
      const cardH = isStory ? H * 0.56 : H * 0.58;
      ctx.save();
      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, W * 0.036);
      ctx.fillStyle = theme.mode === 'dark' ? hexToRgba(theme.bgDeep, 0.90) : 'rgba(255,253,249,0.95)';
      ctx.fill();
      ctx.lineWidth = Math.max(2, W * 0.0025);
      ctx.strokeStyle = hexToRgba(theme.accent, 0.45);
      ctx.stroke();
      ctx.restore();
    } else if (isQuote) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${Math.round(W * 0.34)}px ${EDITORIAL_SERIF}`;
      ctx.fillStyle = hexToRgba(theme.accent, theme.mode === 'dark' ? 0.20 : 0.18);
      ctx.fillText('“', W / 2, isStory ? H * 0.175 : H * 0.13);
      ctx.restore();
    } else if (isRulePrinciple) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const ruleTag = slide.kicker || `REGLA ${pad2(slide.index)}`;
      ctx.font = `800 ${Math.round(W * 0.24)}px ${DISPLAY_SANS}`;
      ctx.fillStyle = hexToRgba(theme.accent, theme.mode === 'dark' ? 0.18 : 0.16);
      ctx.fillText(pad2(slide.index), W / 2, isStory ? H * 0.18 : H * 0.15);
      ctx.font = `700 ${Math.round(W * 0.026)}px ${BODY_SANS}`;
      ctx.fillStyle = theme.accent;
      ctx.fillText(ruleTag.slice(0, 22).split('').join('\u200A'), W / 2, (isStory ? H * 0.18 : H * 0.15) + W * 0.22);
      ctx.restore();
    } else if (isMinimalLux) {
      ctx.save();
      ctx.fillStyle = hexToRgba(theme.accent, 0.68);
      ctx.fillRect(W / 2 - W * 0.06, isStory ? H * 0.27 : H * 0.24, W * 0.12, Math.max(2, W * 0.003));
      ctx.fillRect(W / 2 - W * 0.06, isStory ? H * 0.72 : H * 0.73, W * 0.12, Math.max(2, W * 0.003));
      ctx.restore();
    }

    // Numeral gigante sutil de fondo en diseño `numbered-editorial`
    if (isNumbered) {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${Math.round(W * 0.40)}px ${DISPLAY_SANS}`;
      ctx.fillStyle = hexToRgba(theme.accent, theme.mode === 'dark' ? 0.10 : 0.12);
      ctx.fillText(pad2(slide.index), left - W * 0.015, H * 0.175);
      ctx.restore();
    }

    // Encabezado (etiqueta + filete + contador — en Historias se omite el contador tipo carrusel)
    ctx.textBaseline = 'top';
    if (isMinimalLux || isRulePrinciple) {
      // Minimalista de lujo y Regla/Principio ya dibujan su acento propio en el lienzo
    } else if (isCentered) {
      const topLblY = isDailyNote ? (isStory ? H * 0.245 : H * 0.225) : (isQuote ? (isStory ? H * 0.165 : H * 0.12) : headerY);
      ctx.textAlign = 'center';
      ctx.font = `700 ${kickerSize}px ${BODY_SANS}`;
      ctx.fillStyle = theme.accent;
      if (slide.kicker) {
        ctx.fillText(slide.kicker.split('').join('\u200A'), W / 2 + kickerPos.dx, topLblY);
        ctx.fillStyle = theme.accent;
        ctx.fillRect(W / 2 - W * 0.045 + kickerPos.dx, topLblY + kickerSize + W * 0.016, W * 0.09, Math.max(3, W * 0.0045));
      }
      if (counterText) {
        ctx.font = `600 ${Math.round(kickerSize * 0.9)}px ${BODY_SANS}`;
        ctx.fillStyle = theme.subtext;
        ctx.fillText(counterText, W / 2 + kickerPos.dx, topLblY + kickerSize + W * 0.036);
      }
    } else {
      ctx.textAlign = 'left';
      ctx.font = `700 ${kickerSize}px ${BODY_SANS}`;
      ctx.fillStyle = theme.accent;
      if (slide.kicker) {
        ctx.fillText(slide.kicker.split('').join('\u200A'), headerX, headerY);
        ctx.fillRect(headerX, headerY + kickerSize + W * 0.016, W * 0.068, Math.max(3, W * 0.0045));
      }
      if (!isSplitSide && counterText) {
        ctx.textAlign = 'right';
        ctx.font = `600 ${Math.round(W * 0.029)}px ${BODY_SANS}`;
        ctx.fillStyle = theme.accent;
        ctx.fillText(counterText, right, isBottomCard ? H * (staticCar ? 0.468 : 0.515) : (isSplitPhotoColor ? H * 0.49 : (isSplitBottom ? H * 0.072 : H * 0.088)));
      }
    }

    // Titular + palabra clave destacada
    const hlSet = pickHighlightWords(slide.headline, slide.highlight || (slide.isCover ? (row.highlight || '') : ''));
    const baseHeadSize = Math.round(W * (isSplitBottom ? 0.072 : (isSplitSide ? 0.066 : (isBottomCard ? (staticCar ? 0.076 : 0.082) : 0.098))) * theme.headlineScale * headPos.scale);
    let headSize = baseHeadSize;
    let lines = [];
    const maxHeadLines = (isSplitBottom || isBottomCard) ? 3 : 4;
    for (let attempt = 0; attempt < 6; attempt++) {
      ctx.font = `${theme.headlineWeight} ${headSize}px ${theme.headlineFont}`;
      lines = wrapLines(ctx, slide.headline, maxW);
      if (lines.length <= maxHeadLines || headSize <= W * 0.048) break;
      headSize = Math.round(headSize * 0.90);
    }
    let lineH = headSize * 1.08;
    let headBlockH = lines.length * lineH;

    let subSize = Math.round(W * (isSplitBottom ? 0.032 : (isSplitSide ? 0.030 : 0.035)) * subPos.scale);
    ctx.font = `400 ${subSize}px ${theme.subFont}`;
    let subLines = slide.subline ? wrapLines(ctx, slide.subline, maxW).slice(0, (isSplitBottom || isBottomCard) ? 2 : 3) : [];
    let subLineH = subSize * 1.36;
    let ruleGap = W * 0.032;
    let subGap = W * 0.028;
    let pillGap = W * 0.040;
    let pillH = slide.pill ? Math.round(W * 0.088 * pillPos.scale) : 0;

    const safeTop = isSplitPhotoColor
      ? H * 0.54
      : isDailyNote
        ? (isStory ? H * 0.305 : H * 0.285)
        : isQuote
          ? (isStory ? H * 0.30 : H * 0.26)
          : isRulePrinciple
            ? (isStory ? H * 0.36 : H * 0.34)
            : isMinimalLux
              ? (isStory ? H * 0.32 : H * 0.30)
              : isBottomCard
                ? H * (staticCar ? 0.525 : 0.545)
                : isSplitBottom
                  ? H * 0.145
                  : isTopHero
                    ? H * (isStory ? 0.18 : 0.165)
                    : H * (isStory ? 0.22 : 0.21);
    const safeBottom = isDailyNote
      ? (isStory ? H * 0.72 : H * 0.71)
      : isMinimalLux
        ? (isStory ? H * 0.69 : H * 0.70)
        : isBottomCard
          ? H * (staticCar ? 0.815 : 0.775)
          : isSplitBottom
            ? H * 0.46
            : isTopHero
              ? H * 0.51
              : H * (isStory ? 0.79 : (staticCar ? 0.815 : 0.75));
    const maxAvailH = Math.max(120, safeBottom - safeTop);

    // Diseño `contrast-duo`: dos bloques apilados (creencia / realidad o problema / consejo)
    const hb = opts && opts.hitBoxes ? opts.hitBoxes : null;
    if (isContrastDuo) {
      const cardX = W * 0.075;
      const cardW = W * 0.85;
      const card1Y = isStory ? H * 0.27 : H * 0.25;
      const cardH = isStory ? H * 0.195 : H * 0.20;
      const gap = isStory ? H * 0.035 : H * 0.032;
      const card2Y = card1Y + cardH + gap;
      const topLabel = isStory ? 'LO QUE CREÉS' : 'ANTES';
      const botLabel = isStory ? 'LA REALIDAD' : 'AHORA';

      ctx.save();
      drawRoundedRect(ctx, cardX, card1Y, cardW, cardH, W * 0.028);
      ctx.fillStyle = theme.mode === 'dark' ? hexToRgba('#FFFFFF', 0.06) : hexToRgba(theme.bgDeep, 0.70);
      ctx.fill();
      ctx.lineWidth = Math.max(2, W * 0.0025);
      ctx.strokeStyle = hexToRgba(theme.rule || theme.subtext, 0.35);
      ctx.stroke();

      drawRoundedRect(ctx, cardX, card2Y, cardW, cardH, W * 0.028);
      ctx.fillStyle = hexToRgba(theme.accent, theme.mode === 'dark' ? 0.18 : 0.14);
      ctx.fill();
      ctx.strokeStyle = theme.accent;
      ctx.stroke();

      const innerX = cardX + W * 0.055;
      const innerW = cardW - W * 0.11;
      const tagFs = Math.round(W * 0.024);
      const txtFs = Math.round(W * 0.052 * headPos.scale);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${tagFs}px ${BODY_SANS}`;
      ctx.fillStyle = theme.subtext;
      ctx.fillText(topLabel.split('').join('\u200A'), innerX, card1Y + H * 0.026);
      ctx.font = `${theme.headlineWeight} ${txtFs}px ${theme.headlineFont}`;
      ctx.fillStyle = theme.text;
      const l1 = wrapLines(ctx, slide.headline, innerW).slice(0, 3);
      l1.forEach((ln, li) => ctx.fillText(ln, innerX, card1Y + H * 0.062 + li * txtFs * 1.12));

      ctx.font = `700 ${tagFs}px ${BODY_SANS}`;
      ctx.fillStyle = theme.accent;
      ctx.fillText(botLabel.split('').join('\u200A'), innerX, card2Y + H * 0.026);
      ctx.font = `600 ${Math.round(W * 0.042 * subPos.scale)}px ${theme.subFont}`;
      ctx.fillStyle = theme.text;
      const l2 = wrapLines(ctx, slide.subline || 'Enfocate en el proceso que podés repetir cada día.', innerW).slice(0, 3);
      l2.forEach((ln, li) => ctx.fillText(ln, innerX, card2Y + H * 0.062 + li * W * 0.05));
      ctx.restore();

      const duoFooterY = isStory ? H * 0.825 : (staticCar ? H * 0.855 : H * 0.805);
      drawBrandFooter(ctx, theme, brand, W, H, { y: duoFooterY, showArrow: !isStory && !isSplitSide && !slide.isLast, centered: true, alpha: 1 });
      ctx.restore();
      return true;
    }

    const calcContentH = () => headBlockH
      + (subLines.length ? ruleGap + subGap + subLines.length * subLineH : 0)
      + (slide.pill && !isSplitBottom ? pillGap + pillH : 0);

    // Ajuste proporcional automático: nunca encimar titular, bajada, botón y firma
    for (let fit = 0; fit < 6 && calcContentH() > maxAvailH; fit++) {
      headSize = Math.max(Math.round(W * 0.046), Math.round(headSize * 0.90));
      ctx.font = `${theme.headlineWeight} ${headSize}px ${theme.headlineFont}`;
      lines = wrapLines(ctx, slide.headline, maxW);
      lineH = headSize * 1.06;
      headBlockH = lines.length * lineH;
      subSize = Math.max(Math.round(W * 0.026), Math.round(subSize * 0.92));
      ctx.font = `400 ${subSize}px ${theme.subFont}`;
      subLines = slide.subline ? wrapLines(ctx, slide.subline, maxW).slice(0, 2) : [];
      subLineH = subSize * 1.32;
      ruleGap = Math.max(W * 0.020, ruleGap * 0.88);
      subGap = Math.max(W * 0.018, subGap * 0.88);
      pillGap = Math.max(W * 0.026, pillGap * 0.88);
    }

    const contentH = calcContentH();
    const availH = Math.max(contentH, safeBottom - safeTop);
    let y = safeTop + Math.max(0, (availH - contentH) * (isTopHero || isBottomCard ? 0.14 : 0.38));

    // Tarjeta translúcida tipo cristal sobre foto viva en carruseles (estética revista moderna)
    if (glassCardMode) {
      const padX = W * 0.055;
      const padY = W * 0.055;
      const gx = Math.max(W * 0.038, left - padX);
      const gw = Math.min(W - gx * 2, maxW + padX * 2);
      const gy = Math.max(H * 0.15, y - padY);
      const gh = Math.min(H * 0.80 - gy, contentH + padY * 2);
      ctx.save();
      drawRoundedRect(ctx, gx, gy, gw, gh, W * 0.032);
      ctx.fillStyle = theme.mode === 'dark' ? 'rgba(10, 12, 16, 0.56)' : 'rgba(14, 18, 22, 0.54)';
      ctx.fill();
      ctx.lineWidth = Math.max(2, W * 0.0024);
      ctx.strokeStyle = hexToRgba(theme.accent, 0.48);
      ctx.stroke();
      ctx.restore();
    }

    // Franja vertical de acento en diseño `split-band`
    if (isSplitBand) {
      ctx.fillStyle = drawTheme.accent;
      ctx.fillRect(W * 0.072, y + 6, Math.max(6, W * 0.010), Math.max(60, contentH - 12));
    }

    ctx.font = `${drawTheme.headlineWeight} ${headSize}px ${drawTheme.headlineFont}`;
    ctx.textBaseline = 'top';
    const headTopY = y + headPos.dy;
    const headX = (isCentered ? W / 2 : left) + headPos.dx;
    if (drawTheme.mode === 'dark') { ctx.shadowColor = 'rgba(0,0,0,0.32)'; ctx.shadowBlur = 12; }
    lines.forEach((ln, li) => {
      drawHeadlineLine(ctx, ln, headX, headTopY + li * lineH, hlSet, drawTheme, isCentered ? 'center' : 'left');
    });
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    if (hb) {
      hb[`edslide:${slide.index}:headline`] = { x: Math.max(0, left + headPos.dx - 12), y: Math.max(0, headTopY - 8), w: Math.min(W, maxW + 24), h: headBlockH + 16 };
      hb[`edslide:${slide.index}:kicker`] = { x: Math.max(0, headerX - 10), y: Math.max(0, headerY - 10), w: Math.min(W * 0.65, maxW), h: Math.round(W * 0.075 * kickerPos.scale) };
    }
    y += headBlockH;

    if (subLines.length) {
      y += ruleGap;
      const ruleW = Math.min(maxW, isSplitSide ? maxW * 0.9 : W * 0.44);
      ctx.fillStyle = drawTheme.rule;
      ctx.fillRect((isCentered ? W / 2 - ruleW / 2 : left) + subPos.dx, y + subPos.dy, ruleW, Math.max(2, W * 0.0028));
      y += subGap;
      const subTopY = y + subPos.dy;
      const subX = (isCentered ? W / 2 : left) + subPos.dx;
      ctx.font = `400 ${subSize}px ${drawTheme.subFont}`;
      ctx.fillStyle = drawTheme.subtext;
      ctx.textAlign = isCentered ? 'center' : 'left';
      subLines.forEach((sln, si) => {
        ctx.fillText(sln, subX, subTopY + si * subLineH);
      });
      if (hb) {
        hb[`edslide:${slide.index}:subline`] = { x: Math.max(0, left + subPos.dx - 12), y: Math.max(0, subTopY - 8), w: Math.min(W, maxW + 24), h: subLines.length * subLineH + 16 };
      }
      y += subLines.length * subLineH;
    }

    if (slide.pill && !isSplitBottom) {
      y += pillGap;
      const pillY = y + pillPos.dy;
      const pillInfo = drawPill(ctx, drawTheme, slide.pill, left + pillPos.dx, pillY, maxW, W, isCentered, pillPos.scale);
      if (hb) {
        hb[`edslide:${slide.index}:pill`] = { x: Math.max(0, pillInfo.x - 8), y: Math.max(0, pillY - 6), w: pillInfo.w + 16, h: pillInfo.h + 12 };
      }
    }

    // Firma editorial inferior (en Historias queda dentro de la zona segura y sin flecha de deslizar)
    const footerY = isStory ? H * 0.825 : (staticCar ? H * 0.855 : H * 0.805);
    if (isSplitBottom) {
      drawBrandFooter(ctx, { ...theme, text: '#FFFFFF', subtext: 'rgba(255,255,255,0.82)', mode: 'dark' }, brand, W, H, { y: H * 0.815, alpha: 0.92 });
    } else if (isTopHero) {
      drawBrandFooter(ctx, { ...theme, text: '#FFFFFF', subtext: 'rgba(255,255,255,0.82)', mode: 'dark' }, brand, W, H, {
        y: footerY, showArrow: !isStory && !slide.isLast, alpha: 0.90
      });
    } else {
      const footerTheme = glassCardMode
        ? { ...theme, text: '#FFFFFF', subtext: 'rgba(242,240,235,0.86)', mode: 'dark' }
        : theme;
      drawBrandFooter(ctx, footerTheme, brand, W, H, {
        y: footerY, showArrow: !isStory && !isSplitSide && !slide.isLast, centered: isCentered, alpha: 1
      });
    }

    ctx.restore();
    return true;
  }

  function attachToPlan(row, { preferredTheme = '' } = {}) {
    if (!row?.directorPlan) return null;
    const plan = row.directorPlan;
    const st = root.ReelStudio?.state || {};
    const clientId = String(st.clientContext?.id || '');
    const theme = pickTheme({
      clientId,
      archetype: plan.archetype || row.archetype || row.cfg?.archetype || '',
      preferred: preferredTheme || row.cfg?.editorialTheme || '',
      seed: `${row.id || ''}|${row.hook || ''}|${Number(row.__buildNonce) || 0}`
    });
    const slides = buildSlidesFromBeats(plan.beats || [], row, { keyword: plan.keyword });
    plan.editorialMode = true;
    plan.editorialThemeId = theme.id;
    plan.editorialTheme = theme;
    plan.editorialSlides = slides;
    row.cfg = { ...(row.cfg || {}), editorialTheme: theme.id, accent: theme.accent };
    return { theme, slides };
  }

  /* ---------- Editor visual en vivo (modificar todos los textos, diseño, tema y respiro) ---------- */
  function rebuildAndRedraw(row, idx) {
    if (!row?.directorPlan) return;
    const themeId = row.cfg?.editorialTheme || row.directorPlan.editorialThemeId;
    const theme = THEME_BY_ID[themeId] || EDITORIAL_THEMES[0];
    row.directorPlan.editorialMode = true;
    row.directorPlan.editorialThemeId = theme.id;
    row.directorPlan.editorialTheme = theme;
    row.directorPlan.editorialSlides = buildSlidesFromBeats(row.directorPlan.beats || [], row, { keyword: row.directorPlan.keyword });
    row.cfg.accent = theme.accent;
    const b = root.__reelsDirectorBridge;
    if (b?.redrawCurrent) b.redrawCurrent();
    else b?.refresh?.(idx);
  }

  function openEditor(rowIdx = null) {
    if (typeof document === 'undefined') return false;
    const b = root.__reelsDirectorBridge;
    const idx = rowIdx == null ? (b?.currentIndex?.() ?? 0) : rowIdx;
    const row = b?.row?.(idx);
    if (!row) { alert('Cargá o armá un reel primero para editar sus placas.'); return false; }
    if (!row.directorPlan?.beats?.length) {
      row.directorPlan = {
        style: 'editorial', editorialMode: true, allowSilent: true, editable: true,
        hookSource: row.hook || '', keyword: '', beats: buildEditorialPlanBeats(row, {}), total: 16
      };
      attachToPlan(row);
    } else if (!row.directorPlan.editorialMode) {
      attachToPlan(row);
    }

    let dlg = document.getElementById('editorialSlidesEditorDialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'editorialSlidesEditorDialog';
      dlg.className = 'modal';
      dlg.style.cssText = 'max-width:680px;width:94vw;max-height:86vh;overflow:auto;padding:18px;border-radius:16px;';
      document.body.appendChild(dlg);
    }

    const cfg = (row.cfg = row.cfg || {});
    cfg.editorialOverrides = cfg.editorialOverrides || {};
    const slides = row.directorPlan.editorialSlides || buildSlidesFromBeats(row.directorPlan.beats || [], row, { keyword: row.directorPlan.keyword });
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const themeOpts = EDITORIAL_THEMES.map(t => `<option value="${t.id}"${t.id === (cfg.editorialTheme || row.directorPlan.editorialThemeId) ? ' selected' : ''}>${esc(t.name)} (${t.mode === 'light' ? 'claro' : 'oscuro'})</option>`).join('');
    const layoutOpts = (cur) => `<option value="auto"${!cur || cur === 'auto' ? ' selected' : ''}>Automático (variado)</option>` + EDITORIAL_LAYOUTS.map(l => `<option value="${l.id}"${l.id === cur ? ' selected' : ''}>${esc(l.name)}</option>`).join('');
    const txOpts = (cur) => `<option value="auto"${!cur || cur === 'auto' ? ' selected' : ''}>Automática (variada)</option>` + EDITORIAL_TRANSITIONS.map(x => `<option value="${x.id}"${x.id === cur ? ' selected' : ''}>${esc(x.name)}</option>`).join('');

    const cards = slides.map(s => {
      const ov = cfg.editorialOverrides[s.index] || {};
      return `
        <div class="ed-slide-card" data-sidx="${s.index}" data-start="${s.start}" data-dur="${s.dur}" style="border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:12px;margin-top:10px;background:rgba(255,255,255,.03)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <strong>Placa ${pad2(s.index)} / ${pad2(s.total)}</strong>
            <button type="button" class="mini-btn ed-jump-btn" data-t="${(s.start + Math.min(0.9, s.dur * 0.35)).toFixed(2)}">👁 Ver en vista previa</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <label style="font-size:12px">Etiqueta<input class="ed-inp" data-field="kicker" value="${esc(ov.kicker ?? s.kicker)}" style="width:100%;margin-top:2px"></label>
            <label style="font-size:12px">Palabra destacada<input class="ed-inp" data-field="highlight" placeholder="automática" value="${esc(ov.highlight ?? '')}" style="width:100%;margin-top:2px"></label>
          </div>
          <label style="display:block;font-size:12px;margin-top:8px">Titular<input class="ed-inp" data-field="headline" value="${esc(ov.headline ?? s.headline)}" style="width:100%;margin-top:2px"></label>
          <label style="display:block;font-size:12px;margin-top:8px">Bajada / contexto<input class="ed-inp" data-field="subline" value="${esc(ov.subline ?? s.subline)}" style="width:100%;margin-top:2px"></label>
          ${s.isLast ? `<label style="display:block;font-size:12px;margin-top:8px">Botón de cierre<input class="ed-inp" data-field="pill" value="${esc(ov.pill ?? s.pill)}" style="width:100%;margin-top:2px"></label>` : ''}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">
            <label style="font-size:12px">Diseño<select class="ed-inp" data-field="layout" style="width:100%;margin-top:2px">${layoutOpts(ov.layout || 'auto')}</select></label>
            <label style="font-size:12px">Transición<select class="ed-inp" data-field="transition" style="width:100%;margin-top:2px">${txOpts(ov.transition || 'auto')}</select></label>
          </div>
        </div>`;
    }).join('');

    dlg.innerHTML = `
      <div class="modal-head" style="display:flex;justify-content:space-between;align-items:center">
        <h3 style="margin:0">📰 Editar placas editoriales</h3>
        <button id="edCloseBtn" type="button" class="icon-btn" aria-label="Cerrar">×</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px">
        <label style="font-size:12px">Paleta visual (16 estilos)<select id="edGlobalTheme" style="width:100%;margin-top:3px">${themeOpts}</select></label>
        <label style="font-size:12px">Diseño general<select id="edGlobalLayout" style="width:100%;margin-top:3px">${layoutOpts(cfg.editorialLayout || 'auto')}</select></label>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
        <label style="font-size:12px">Transiciones<select id="edGlobalTx" style="width:100%;margin-top:3px">${txOpts(cfg.editorialTransition || 'auto')}</select></label>
        <label style="font-size:12px;display:flex;align-items:center;gap:6px;padding-top:16px">
          <input id="edBreatheToggle" type="checkbox"${cfg.editorialBreathe !== false ? ' checked' : ''}> Dejar ver el video entre placas
        </label>
      </div>
      <label style="display:block;font-size:12px;margin-top:10px">
        Tiempo visible del texto: <strong id="edHoldLabel">${Math.round((Number(cfg.editorialHoldRatio) || 0.64) * 100)}%</strong>
        <input id="edHoldRange" type="range" min="45" max="90" step="5" value="${Math.round((Number(cfg.editorialHoldRatio) || 0.64) * 100)}" style="width:100%">
      </label>
      <div id="edSlidesList">${cards}</div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
        <button id="edResetBtn" type="button" class="secondary-btn">↺ Restaurar textos</button>
        <button id="edDoneBtn" type="button" class="bank-action">Listo</button>
      </div>`;

    const applyAndDraw = () => rebuildAndRedraw(row, idx);
    dlg.querySelector('#edCloseBtn').onclick = () => dlg.close();
    dlg.querySelector('#edDoneBtn').onclick = () => { applyAndDraw(); dlg.close(); };
    dlg.querySelector('#edResetBtn').onclick = () => {
      delete cfg.editorialOverrides;
      cfg.editorialLayout = 'auto';
      cfg.editorialTransition = 'auto';
      applyAndDraw();
      dlg.close();
      openEditor(idx);
    };
    dlg.querySelector('#edGlobalTheme').onchange = e => { cfg.editorialTheme = e.target.value; applyAndDraw(); };
    dlg.querySelector('#edGlobalLayout').onchange = e => { cfg.editorialLayout = e.target.value; applyAndDraw(); };
    dlg.querySelector('#edGlobalTx').onchange = e => { cfg.editorialTransition = e.target.value; applyAndDraw(); };
    dlg.querySelector('#edBreatheToggle').onchange = e => { cfg.editorialBreathe = Boolean(e.target.checked); applyAndDraw(); };
    dlg.querySelector('#edHoldRange').oninput = e => {
      const pct = Number(e.target.value) || 64;
      cfg.editorialHoldRatio = pct / 100;
      const lbl = dlg.querySelector('#edHoldLabel');
      if (lbl) lbl.textContent = `${pct}%`;
      applyAndDraw();
    };
    dlg.querySelectorAll('.ed-jump-btn').forEach(btn => {
      btn.onclick = () => { b?.seekTo?.(Number(btn.dataset.t) || 0); };
    });
    dlg.querySelectorAll('.ed-slide-card').forEach(card => {
      const sIdx = card.dataset.sidx;
      card.querySelectorAll('.ed-inp').forEach(inp => {
        const handler = () => {
          cfg.editorialOverrides = cfg.editorialOverrides || {};
          cfg.editorialOverrides[sIdx] = cfg.editorialOverrides[sIdx] || {};
          const f = inp.dataset.field;
          const v = inp.value;
          if ((f === 'layout' || f === 'transition') && v === 'auto') delete cfg.editorialOverrides[sIdx][f];
          else if ((f === 'highlight') && !v.trim()) delete cfg.editorialOverrides[sIdx][f];
          else cfg.editorialOverrides[sIdx][f] = v;
          applyAndDraw();
          const tPreview = Number(card.dataset.start) + Math.min(0.9, (Number(card.dataset.dur) || 3) * 0.35);
          b?.seekTo?.(tPreview);
        };
        inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', handler);
      });
    });

    try { if (!dlg.open) dlg.showModal(); } catch {}
    return true;
  }

  return Object.freeze({
    CAROUSEL_THEMES,
    EDITORIAL_THEMES,
    EDITORIAL_LAYOUTS,
    EDITORIAL_TRANSITIONS,
    THEME_BY_ID,
    pickTheme,
    pickHighlightWords,
    buildSlidesFromBeats,
    buildEditorialPlanBeats,
    computeSlidePhase,
    scheduleMotionInBreatheWindows,
    matchCloneWordSequence,
    computeWordClipTrim,
    scoreCloneTransition,
    buildCloneConnectorGraph,
    applySlideOverrides,
    activeAvatarOverlayLayout,
    isStoryFormat,
    drawFrame,
    attachToPlan,
    rebuildAndRedraw,
    resolveBrand,
    openEditor
  });
});
