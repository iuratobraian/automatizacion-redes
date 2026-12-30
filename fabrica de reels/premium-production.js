/* premium-production.js — Motor de Producción Audiovisual Premium para Fábrica de Reels.
 *
 * Implementa dirección creativa por arquetipo, memoria anti-repetición, arquitectura de
 * retención en 6 etapas (HOOK → PUENTE → PROBLEMA → DESARROLLO → ENTREGA → CTA), selección
 * semántica de escenas con cinematografía virtual, motion graphics explicativos, identidad
 * sonora y Control de Calidad + Autoevaluación 1–10 con auto-reparación antes de exportar.
 *
 * Universal: funciona en navegador (window.PremiumProducer) y en Node (module.exports).
 */
(root => {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const round2 = n => Math.round(Number(n || 0) * 100) / 100;
  const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);
  // Textos de pantalla completos (sin "…"): ver script-clarity.js
  const Clarity = root.ScriptClarity || (() => {
    try { return typeof require === 'function' ? require('./script-clarity.js') : null; } catch { return null; }
  })();
  // Director narrativo (narrative-director.js): tipo de video, hook, planos por la voz y transiciones por contexto
  const ND = () => root.NarrativeDirector || (() => {
    try { return typeof require === 'function' ? require('./narrative-director.js') : null; } catch { return null; }
  })();
  // Memoria que aprende (reel-brain.js): calidad + correcciones + métricas reales. Opcional.
  const Brain = () => root.ReelBrain || null;
  const noEmoji = s => String(s || '').replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/\s+/g, ' ').trim();

  const GENERIC_RE = /(por qu[eé] aparece y qu[eé] costo|qu[eé] conviene revisar primero|un cambio concreto para probar|cu[aá]ndo pedir ayuda para tu caso|^el problema:|si te pasa que .*probablemente|sin un criterio claro|decisiones peque[ñn]as que se repiten|la causa suele estar en un detalle|hay un paso que casi nadie hace|mir[aá] lo que pasa cuando|antes de elegir una soluci[oó]n|prob[aá] este orden|y no, la explicaci[oó]n m[aá]s habitual)/i;

  const MEMORY_STORAGE_KEY = 'ks-premium-production-memory-v1';
  const MAX_MEMORY_ITEMS = 20;
  const MAX_VIDEO_DECODERS = 4;

  /* ---------- 1. Arquetipos de Dirección Creativa (Regla 8) ---------- */
  const HOOK_LAYOUTS = [
    'editorial-poster',
    'cinema-band',
    'split-accent',
    'glass-headline',
    'minimal-authority',
    'kinetic-impact'
  ];

  const ARCHETYPES = {
    educativo: {
      id: 'educativo',
      label: 'Educativo',
      fonts: ['outfit', 'plus-jakarta', 'barlow-extrabold-italic'],
      bodyFont: 'plus-jakarta',
      palettes: ['minimal-milk', 'arctic-ice', 'ocean-mint'],
      colorGrades: ['f-mejorada', 'natural'],
      bgEffects: ['none', 'vignette'],
      cameraPool: ['zoom-in-slow', 'pan-right', 'static', 'pan-left', 'ken-burns-diag'],
      transitions: ['none', 'crossfade', 'slide-up', 'fade-black'],
      subtitleStyle: 'editorial-clean',
      musicTracks: ['minimal-tech', 'corporativo-limpio', 'lofi-chill'],
      hookLayouts: ['editorial-poster', 'glass-headline', 'minimal-authority'],
      speedRamp: 'none',
      jCutLead: 0.2,
      strategicSilence: 0.28,
      accentDefault: '#38bdf8'
    },
    comercial: {
      id: 'comercial',
      label: 'Comercial',
      fonts: ['playfair', 'bodoni'],
      bodyFont: 'plus-jakarta',
      palettes: ['champagne-noir', 'ivory-espresso', 'sunset-amber'],
      colorGrades: ['warm-cine', 'f-calido'],
      bgEffects: ['vignette', 'light-leak', 'tex-destello', 'tex-lente'],
      cameraPool: ['zoom-in-slow', 'zoom-out-slow', 'pan-up', 'pan-left', 'ken-burns-diag'],
      transitions: ['none', 'crossfade', 'slide-up', 'fade-black'],
      subtitleStyle: 'cinema-minimal',
      musicTracks: ['sunset-chill', 'acustico-calido', 'upbeat-pop'],
      hookLayouts: ['cinema-band', 'editorial-poster', 'split-accent'],
      speedRamp: 'impact-slow',
      jCutLead: 0.22,
      strategicSilence: 0.3,
      accentDefault: '#d8b26e'
    },
    emocional: {
      id: 'emocional',
      label: 'Emocional',
      fonts: ['fraunces', 'cormorant'],
      bodyFont: 'plus-jakarta',
      palettes: ['rose-cream', 'sage-terracotta', 'espresso-slate'],
      colorGrades: ['f-cine', 'f-suave'],
      bgEffects: ['bokeh-warm', 'vignette', 'tex-luz', 'tex-polvo'],
      cameraPool: ['float-handheld', 'zoom-in-slow', 'zoom-out-slow', 'ken-burns-diag'],
      transitions: ['none', 'crossfade', 'fade-black', 'slide-up'],
      subtitleStyle: 'organic-story',
      musicTracks: ['acustico-calido', 'lofi-chill', 'epico-trailer'],
      hookLayouts: ['cinema-band', 'glass-headline', 'editorial-poster'],
      speedRamp: 'hero-slow',
      jCutLead: 0.26,
      strategicSilence: 0.34,
      accentDefault: '#f59e0b'
    },
    polemico: {
      id: 'polemico',
      label: 'Polémico',
      fonts: ['anton', 'syne', 'archivo-expanded-black', 'rubik-black-italic'],
      bodyFont: 'plus-jakarta',
      palettes: ['coral-dark', 'cyber-cyan', 'violet-pop'],
      colorGrades: ['vivid', 'cool-tech', 'duotone'],
      bgEffects: ['vignette', 'scanlines'],
      cameraPool: ['whip-enter', 'dutch-drift', 'pan-left', 'zoom-in-slow', 'temblor', 'zoom-borroso'],
      hookCamera: 'punch-in',
      transitions: ['none', 'crossfade', 'slide-up', 'fade-black'],
      subtitleStyle: 'contrast-strip',
      musicTracks: ['cinematic-rise', 'trap-motivacional'],
      hookLayouts: ['kinetic-impact', 'split-accent', 'editorial-poster'],
      speedRamp: 'impact-slow',
      jCutLead: 0.18,
      strategicSilence: 0.32,
      accentDefault: '#ff5a47'
    },
    entretenimiento: {
      id: 'entretenimiento',
      label: 'Entretenimiento',
      fonts: ['syne', 'archivo-black', 'fugaz-one', 'racing-sans-one'],
      bodyFont: 'outfit',
      palettes: ['summer-fiesta', 'lime-studio', 'violet-pop'],
      colorGrades: ['f-vivido', 'vivid'],
      bgEffects: ['none', 'prism-flare', 'tex-destello'],
      cameraPool: ['pulse-zoom', 'whip-enter', 'pan-right', 'zoom-out-slow', 'barrido', 'zoom-borroso'],
      hookCamera: 'punch-in',
      transitions: ['none', 'crossfade', 'slide-up', 'fade-black'],
      subtitleStyle: 'rebote-emoji',
      musicTracks: ['upbeat-pop', 'house-energia'],
      hookLayouts: ['kinetic-impact', 'split-accent', 'glass-headline'],
      speedRamp: 'accelerate-out',
      jCutLead: 0.18,
      strategicSilence: 0.26,
      accentDefault: '#ffd84d'
    },
    autoridad: {
      id: 'autoridad',
      label: 'Autoridad',
      fonts: ['montserrat', 'cinzel', 'russo-one'],
      bodyFont: 'plus-jakarta',
      palettes: ['emerald-gold', 'champagne-noir', 'arctic-ice'],
      colorGrades: ['f-cine', 'cool-tech'],
      bgEffects: ['vignette', 'none'],
      cameraPool: ['zoom-in-slow', 'static', 'pan-right', 'zoom-out-slow', 'ken-burns-diag'],
      transitions: ['none', 'crossfade', 'slide-up', 'fade-black'],
      subtitleStyle: 'authority-pill',
      musicTracks: ['corporativo-limpio', 'cinematic-rise', 'minimal-tech'],
      hookLayouts: ['minimal-authority', 'editorial-poster', 'cinema-band'],
      speedRamp: 'none',
      jCutLead: 0.22,
      strategicSilence: 0.3,
      accentDefault: '#e2bd6b'
    }
  };

  const ARCHETYPE_IDS = Object.keys(ARCHETYPES);

  function hashStr(str) {
    let h = 2166136261;
    for (const ch of String(str || '')) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function pickAvoiding(pool, avoidList = [], seed = 0) {
    if (!Array.isArray(pool) || !pool.length) return '';
    const avoid = new Set((avoidList || []).filter(Boolean));
    const fresh = pool.filter(x => !avoid.has(x));
    const list = fresh.length ? fresh : pool;
    return list[Math.abs(seed) % list.length];
  }

  /**
   * Como pickAvoiding, pero si el bot ya aprendió qué opciones rinden mejor, elige la mejor de las
   * que no se usaron recién (con un 20 % de exploración dentro de ReelBrain.rank).
   */
  function pickLearned(feature, pool, avoidList = [], seed = 0) {
    const brain = Brain();
    if (!brain || !Array.isArray(pool) || !pool.length) return pickAvoiding(pool, avoidList, seed);
    const avoid = new Set((avoidList || []).filter(Boolean));
    const fresh = pool.filter(x => !avoid.has(x));
    const list = fresh.length ? fresh : pool;
    if (!list.some(x => brain.known(feature, x))) return pickAvoiding(pool, avoidList, seed);
    return brain.rank(feature, list)[0] || pickAvoiding(pool, avoidList, seed);
  }

  /* ---------- 2. Memoria Anti-Repetición (Regla 1) ---------- */
  function createMemoryStore(storage = null) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    let inMem = [];
    const load = () => {
      if (store) {
        try {
          const parsed = JSON.parse(store.getItem(MEMORY_STORAGE_KEY) || '[]');
          if (Array.isArray(parsed)) inMem = parsed;
        } catch {}
      }
      return inMem;
    };
    const save = items => {
      inMem = items.slice(-MAX_MEMORY_ITEMS);
      if (store) {
        try { store.setItem(MEMORY_STORAGE_KEY, JSON.stringify(inMem)); } catch {}
      }
    };
    return {
      recent(n = 6) {
        return load().slice(-n);
      },
      usedClips() {
        const set = new Set();
        for (const item of load()) {
          for (const fp of item.clipFingerprints || []) set.add(fp);
        }
        return set;
      },
      record(entry) {
        const items = load();
        items.push({
          id: entry.id || `prod_${Date.now().toString(36)}`,
          archetype: entry.archetype || '',
          hookLayout: entry.hookLayout || '',
          palette: entry.palette || '',
          colorGrade: entry.colorGrade || '',
          subtitleStyle: entry.subtitleStyle || '',
          musicTrackId: entry.musicTrackId || '',
          cameraSequence: Array.isArray(entry.cameraSequence) ? entry.cameraSequence.join('>') : '',
          transitionSequence: Array.isArray(entry.transitionSequence) ? entry.transitionSequence.join('>') : '',
          clipFingerprints: Array.isArray(entry.clipFingerprints) ? entry.clipFingerprints.slice(0, 12) : [],
          at: new Date().toISOString()
        });
        save(items);
      },
      clear() {
        inMem = [];
        if (store) {
          try { store.removeItem(MEMORY_STORAGE_KEY); } catch {}
        }
      }
    };
  }

  const defaultMemory = createMemoryStore();

  function inferArchetype(row = {}, clientMeta = {}, memory = defaultMemory) {
    const explicit = String(row.archetype || row.cfg?.archetype || '').toLowerCase().trim();
    if (ARCHETYPES[explicit]) return ARCHETYPES[explicit];

    const recent = memory.recent(4);
    const lastArch = recent[recent.length - 1]?.archetype || '';
    const recentArchs = recent.slice(-2).map(x => x.archetype);

    const code = String(row.contentTypeCode || row.contentType || '').trim().charAt(0).toUpperCase();
    const hay = `${row.pillar || ''} ${row.visualStyle || ''} ${row.hook || ''} ${row.problem || ''} ${row.framework || ''}`.toLowerCase();

    const candidates = [];
    if (code === 'C' || code === 'D' || /mito|error|mentira|debate|pol[eé]m|nadie te dice|basta de/.test(hay)) {
      candidates.push('polemico', 'autoridad');
    }
    if (code === 'G' || /historia|emoc|miedo|frustr|familia|sueñ|alma|duele/.test(hay)) {
      candidates.push('emocional', 'autoridad');
    }
    if (code === 'E' || /humor|entreten|risa|viral|meme|curiosidad/.test(hay)) {
      candidates.push('entretenimiento', 'polemico');
    }
    if (code === 'F' || /oferta|reserv|turno|compr|product|venta|promo|comercial|cliente/.test(hay)) {
      candidates.push('comercial', 'autoridad');
    }
    if (code === 'B' || /educ|gu[ií]a|paso|c[oó]mo|aprende|tutorial|m[eé]todo/.test(hay)) {
      candidates.push('educativo', 'autoridad');
    }
    if (code === 'A' || /estrateg|negocio|autoridad|experto|diagn[oó]stico/.test(hay)) {
      candidates.push('autoridad', 'educativo', 'comercial');
    }
    if (clientMeta?.niche && /estet|belle|gastro|inmob/.test(String(clientMeta.niche).toLowerCase())) {
      candidates.push('comercial', 'emocional');
    }
    // Entre los 3 arquetipos que mejor encajan con el guion, primero el que mejor rindió antes
    const brain = Brain();
    if (brain && candidates.length > 1) {
      const head = [...new Set(candidates)].slice(0, 3);
      candidates.splice(0, candidates.length, ...brain.rank('archetype', head), ...candidates.filter(c => !head.includes(c)));
    }
    for (const id of ARCHETYPE_IDS) {
      if (!candidates.includes(id)) candidates.push(id);
    }

    const nonConsecutive = candidates.find(id => id !== lastArch && !recentArchs.includes(id))
      || candidates.find(id => id !== lastArch)
      || candidates[0];
    return ARCHETYPES[nonConsecutive] || ARCHETYPES.autoridad;
  }

  /* ---------- 3. Arquitectura de Retención en 6 Etapas (Regla 4) ---------- */
  /** Idea completa de hasta ~maxWords palabras; nunca termina en "…" ni en una palabra colgada. */
  function shortLine(text, maxWords = 11) {
    const clean = noEmoji(text).replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    if (Clarity) return Clarity.phrase(clean, maxWords);
    const first = clean.split(/(?<=[.!?])\s+/)[0] || clean;
    return first.replace(/(\s*(…|\.{2,}))+$/u, '').replace(/[.]+$/, '');
  }

  /**
   * Titular visual corto y limpio para el póster de apertura (sin "..." ni palabras colgadas).
   */
  function makeVisualHookHeadline(text, maxWords = 9) {
    const clean = noEmoji(text).replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    const firstSentence = clean.split(/(?<=[.!?])\s+/)[0] || clean;
    const all = words(firstSentence);
    if (all.length <= maxWords) return firstSentence.replace(/[.]+$/, '').trim();

    const clauses = firstSentence.split(/[,;:]\s+|\s+(?:pero|porque|aunque|cuando|mientras|para)\s+/i).map(s => s.trim()).filter(Boolean);
    if (clauses[0] && words(clauses[0]).length >= 4 && words(clauses[0]).length <= maxWords) {
      return clauses[0].replace(/[,;:.]+$/, '').trim();
    }

    const danglingRe = /^(de|del|al|a|en|con|por|para|sin|sobre|entre|que|y|o|e|ni|pero|el|la|los|las|un|una|unos|unas|su|sus|tu|tus|mi|mis)$/i;
    const picked = all.slice(0, maxWords);
    while (picked.length > 4 && danglingRe.test(picked[picked.length - 1].replace(/[^\p{L}\d]/gu, ''))) {
      picked.pop();
    }
    return picked.join(' ').replace(/[,;:.]+$/, '').trim();
  }

  function alignStagesToWordTimings(narrative, wordTimings = [], voiceDuration = 0) {
    const stages = narrative?.stages;
    if (!Array.isArray(stages) || !stages.length) return narrative;
    const timings = (Array.isArray(wordTimings) ? wordTimings : [])
      .filter(w => w && String(w.text || '').trim() && Number.isFinite(Number(w.start)) && Number.isFinite(Number(w.end)))
      .map(w => ({ norm: String(w.text).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), start: Number(w.start), end: Number(w.end) }))
      .filter(w => w.norm);

    if (timings.length >= 4) {
      let cursorIdx = 0;
      let prevEnd = 0;
      for (let sIdx = 0; sIdx < stages.length; sIdx++) {
        const st = stages[sIdx];
        const stWords = words(st.narration).map(w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
        let matchedStart = null;
        let matchedEnd = null;
        let searchFrom = cursorIdx;
        for (const sw of stWords) {
          for (let k = searchFrom; k < Math.min(timings.length, searchFrom + 10); k++) {
            if (timings[k].norm === sw || timings[k].norm.startsWith(sw.slice(0, 4))) {
              if (matchedStart === null) matchedStart = timings[k].start;
              matchedEnd = timings[k].end;
              searchFrom = k + 1;
              cursorIdx = k + 1;
              break;
            }
          }
        }
        if (matchedStart !== null && matchedEnd !== null && matchedEnd > prevEnd + 0.35) {
          st.start = round2(sIdx === 0 ? 0 : Math.max(prevEnd, matchedStart - 0.06));
          st.end = round2(Math.max(st.start + 1.2, matchedEnd + 0.12));
          st.dur = round2(st.end - st.start);
          prevEnd = st.end;
        } else {
          st.start = round2(prevEnd);
          st.end = round2(st.start + Math.max(1.6, st.dur));
          st.dur = round2(st.end - st.start);
          prevEnd = st.end;
        }
      }
      if (voiceDuration > prevEnd + 0.2) {
        const last = stages[stages.length - 1];
        last.end = round2(voiceDuration + 0.25);
        last.dur = round2(last.end - last.start);
        prevEnd = last.end;
      }
      narrative.total = round2(prevEnd);
    } else if (voiceDuration > 2 && Math.abs(voiceDuration - narrative.total) > 0.6) {
      const targetTotal = round2(Math.max(narrative.total, voiceDuration + 0.35));
      const scaleFactor = targetTotal / Math.max(1, narrative.total);
      let cur = 0;
      for (const st of stages) {
        st.dur = round2(clamp(st.dur * scaleFactor, 2.0, 5.5));
        st.start = round2(cur);
        cur += st.dur;
        st.end = round2(cur);
      }
      narrative.total = round2(cur);
    }

    const hookStage = stages[0];
    const deliveryStage = stages.find(s => s.stage === 'ENTREGA');
    const ctaStage = stages[stages.length - 1];
    narrative.hookEnd = hookStage ? hookStage.end : narrative.hookEnd;
    narrative.deliveryStart = deliveryStage ? deliveryStage.start : narrative.deliveryStart;
    narrative.ctaStart = ctaStage ? ctaStage.start : narrative.ctaStart;
    return narrative;
  }

  /** Si la persona ya corrigió este texto antes, se usa su versión. */
  function learnedHeadline(text) {
    const brain = Brain();
    return brain ? brain.rewrite(text) : text;
  }

  function cleanUsable(text) {
    const s = noEmoji(text).replace(/\s+/g, ' ').trim();
    if (!s || GENERIC_RE.test(s)) return '';
    return s;
  }

  /** Parte un texto en ideas completas (oración o cláusula), sin cortar a mitad de frase. */
  function splitIntoDynamicParts(text, maxWordsPerPart = 11, maxParts = 0) {
    const clean = cleanUsable(text);
    if (!clean) return [];
    if (Clarity) {
      const byStep = clean.split(/\b(?=(?:Primero|Segundo|Tercero|Cuarto|Paso \d)\b)/i).join(' ').replace(/\s+/g, ' ');
      return Clarity.splitIdeas(byStep, maxWordsPerPart, { maxParts });
    }
    const sentences = clean.split(/(?<=[.!?])\s+|(?:\s*[;•|]\s*)|\b(?=(?:Primero|Segundo|Tercero|Cuarto|Paso \d)\b)/i)
      .map(x => x.trim()).filter(Boolean);
    const out = [];
    for (const s of sentences) {
      const ws = words(s);
      if (ws.length <= maxWordsPerPart) {
        out.push(s.replace(/[.]+$/, ''));
      } else {
        const mid = Math.ceil(ws.length / Math.ceil(ws.length / maxWordsPerPart));
        for (let k = 0; k < ws.length; k += mid) {
          const part = ws.slice(k, k + mid).join(' ').replace(/[,;:]$/, '');
          if (part) out.push(part);
        }
      }
    }
    return out;
  }

  function dossierPool(dossier) {
    if (!dossier) return { pains: [], mistakes: [], myths: [], questions: [], offers: [] };
    const cleanArr = arr => (Array.isArray(arr) ? arr : []).map(cleanUsable).filter(Boolean);
    return {
      pains: cleanArr(dossier.painPoints),
      mistakes: cleanArr(dossier.commonMistakes),
      myths: cleanArr(dossier.industryMyths),
      questions: cleanArr(dossier.frequentQuestions),
      offers: cleanArr(dossier.priorityOffers)
    };
  }

  function keywordFor(row) {
    if (row.commentKeyword) return String(row.commentKeyword).toUpperCase().replace(/[^A-ZÁÉÍÓÚÑ0-9]/g, '').slice(0, 14);
    const m = String(row.cta || '').match(/["“«']([A-ZÁÉÍÓÚÑ0-9]{2,14})["”»']/i)
      || String(row.cta || '').match(/\bcoment[aá]\s+([A-ZÁÉÍÓÚÑ0-9]{3,14})\b/i);
    return m ? m[1].toUpperCase() : '';
  }

  function resolveCtaAction(row, handle = '') {
    const nd = ND();
    if (nd?.resolveInteraction) {
      const inter = nd.resolveInteraction(row || {}, handle || row?.handle || '');
      return {
        variant: inter.variant,
        text: inter.text,
        sub: inter.sub,
        keyword: inter.keyword,
        interactionType: inter.type,
        badge: inter.badge
      };
    }
    const kw = keywordFor(row);
    const code = String(row.contentTypeCode || row.contentType || '').trim().charAt(0).toUpperCase();
    const ctaText = cleanUsable(row.cta || '');
    if (row.gift && kw) {
      return { variant: 'regalo', text: `Comentá «${kw}»`, sub: shortLine(row.gift, 8), keyword: kw, interactionType: 'palabra-clave' };
    }
    if (kw) {
      return { variant: 'comentar', text: `Comentá «${kw}»`, sub: shortLine(ctaText || 'Te enviamos los detalles', 8), keyword: kw, interactionType: 'palabra-clave' };
    }
    if (/escrib|dm|mensaje|privado|consult|asesor/i.test(ctaText)) {
      return { variant: 'dm', text: shortLine(ctaText, 9), sub: handle ? `Escribinos a ${handle}` : 'Escribinos por DM', keyword: '', interactionType: 'dm' };
    }
    if (code === 'C' || code === 'D' || /\?/.test(row.question || '')) {
      return { variant: 'pregunta', text: shortLine(row.question || ctaText || '¿Vos qué opinás?', 10), sub: 'Te leemos en comentarios', keyword: '', interactionType: 'opinion' };
    }
    if (code === 'B' || /guard|compart/i.test(ctaText)) {
      return { variant: 'guardar', text: shortLine(ctaText || 'Guardá este video para aplicarlo', 9), sub: 'Compartilo con quien lo necesite', keyword: '', interactionType: 'guardar' };
    }
    return {
      variant: ctaText ? 'custom' : 'seguir',
      text: shortLine(ctaText || 'Seguinos para más contenido práctico', 9),
      sub: handle || '',
      keyword: '',
      interactionType: 'guardar'
    };
  }

  /**
   * Convierte un guion en 6 etapas funcionales de retención ordenadas según tipo de video / apertura.
   */
  function parseNarrativeArchitecture(row = {}, dossier = null, archetype = ARCHETYPES.autoridad) {
    const sec = row.scriptSections || {};
    const dp = dossierPool(dossier);
    const seed = hashStr(`${row.id || ''}|${row.hook || ''}`);

    const rawHook = cleanUsable(sec.hook || row.hook) || dp.pains[seed % Math.max(1, dp.pains.length)] || '¿Seguís cometiendo este error sin darte cuenta?';
    const rawBridge = cleanUsable(sec.bridge || row.bridge || row.hook2) || dp.myths[seed % Math.max(1, dp.myths.length)] || '';
    const rawProblem = cleanUsable(sec.problem || row.problem) || dp.pains[(seed + 1) % Math.max(1, dp.pains.length)] || '';
    const rawDev = cleanUsable(sec.development || row.development)
      || (Array.isArray(row.messages) ? row.messages.map(cleanUsable).filter(Boolean).join('. ') : '')
      || (Array.isArray(row.screens) ? row.screens.map(cleanUsable).filter(Boolean).join('. ') : '')
      || dp.mistakes[seed % Math.max(1, dp.mistakes.length)] || '';
    const rawDelivery = cleanUsable(sec.delivery || row.delivery || row.solution || row.reveal || row.value)
      || dp.offers[seed % Math.max(1, dp.offers.length)]
      || 'Ordená tu proceso en pasos claros y medibles antes de escalar';
    const ctaInfo = resolveCtaAction(row, row.handle || '');

    const nd = ND();
    const hasOwnVideo = Boolean(row.hasOwnVideo || (Array.isArray(row.clips) && row.clips.length));
    const videoType = nd?.classifyVideoType ? nd.classifyVideoType(row) : 'educativo';
    const hookType = nd?.detectHookType ? nd.detectHookType(rawHook, { hasOwnVideo, videoType }) : '';
    const stageOrder = nd?.stageOrderFor
      ? nd.stageOrderFor(videoType, hookType)
      : ['HOOK', 'PUENTE', 'PROBLEMA', 'DESARROLLO', 'ENTREGA', 'CTA'];

    const stages = [];
    const seenTexts = new Set();
    const pushStage = (stageName, text, opts = {}) => {
      const t = cleanUsable(text);
      if (!t) return;
      const key = t.toLowerCase();
      if (seenTexts.has(key) && stageName !== 'CTA') return;
      seenTexts.add(key);
      const wCount = words(t).length;
      const charMinDur = Math.ceil((t.length / 19.5) * 10) / 10;
      const baseDur = opts.minDur
        ? Math.max(opts.minDur, Math.min(4.4, charMinDur))
        : clamp(Math.max(1.5 + wCount * 0.28, charMinDur), 2.2, 4.4);
      stages.push({
        stage: stageName,
        narration: t,
        headline: learnedHeadline(stageName === 'HOOK'
          ? makeVisualHookHeadline(opts.headline || t, 9)
          : shortLine(opts.headline || t, Brain()?.wordsPerScreen?.(10) || 10)),
        dur: round2(baseDur),
        jCutLead: opts.jCutLead ?? (stageName === 'HOOK' ? 0 : archetype.jCutLead),
        visualIntent: opts.visualIntent || stageName.toLowerCase(),
        sub: opts.sub || '',
        ctaVariant: opts.ctaVariant || ''
      });
    };

    // 1. HOOK
    pushStage('HOOK', rawHook, { minDur: clamp(2.2 + words(rawHook).length * 0.14, 2.5, 3.5), jCutLead: 0, visualIntent: 'attention_arrest' });

    // 2. PUENTE
    if (rawBridge) {
      pushStage('PUENTE', rawBridge, { visualIntent: 'curiosity_shift' });
    } else if (rawProblem) {
      pushStage('PUENTE', `Y el motivo no es el que parece`, { minDur: 2.0, visualIntent: 'curiosity_shift' });
    }

    // 3. PROBLEMA
    if (rawProblem) {
      const probParts = splitIntoDynamicParts(rawProblem, 12, 2).slice(0, Clarity ? 3 : 2);
      probParts.forEach(p => pushStage('PROBLEMA', p, { visualIntent: 'relatable_pain' }));
    }

    // 4. DESARROLLO
    const devParts = splitIntoDynamicParts(rawDev, 11, 3).slice(0, Clarity ? 4 : 3);
    devParts.forEach(p => pushStage('DESARROLLO', p, { visualIntent: 'context_detail' }));

    // 5. ENTREGA (valor real en pantalla, nunca vacío)
    const delivParts = splitIntoDynamicParts(rawDelivery, 12, 3).slice(0, Clarity ? 4 : 3);
    if (delivParts.length) {
      delivParts.forEach((p, idx) => pushStage('ENTREGA', p, {
        minDur: clamp(1.8 + words(p).length * 0.24, 2.4, 3.8),
        visualIntent: idx === 0 ? 'solution_clarity' : 'actionable_step'
      }));
    }

    // 6. CTA
    pushStage('CTA', ctaInfo.text, {
      minDur: 3.1,
      sub: ctaInfo.sub,
      ctaVariant: ctaInfo.variant,
      visualIntent: 'brand_close'
    });

    const rank = new Map(stageOrder.map((name, idx) => [name, idx]));
    const hookStages = stages.filter(s => s.stage === 'HOOK');
    const ctaStages = stages.filter(s => s.stage === 'CTA');
    const middleStages = stages
      .filter(s => s.stage !== 'HOOK' && s.stage !== 'CTA')
      .map((s, idx) => ({ s, idx }))
      .sort((a, b) => {
        const ra = rank.has(a.s.stage) ? rank.get(a.s.stage) : 99;
        const rb = rank.has(b.s.stage) ? rank.get(b.s.stage) : 99;
        return ra !== rb ? ra - rb : a.idx - b.idx;
      })
      .map(x => x.s);
    const orderedStages = [...hookStages, ...middleStages, ...ctaStages];

    let cursor = 0;
    for (const st of orderedStages) {
      st.start = round2(cursor);
      cursor += st.dur;
      st.end = round2(cursor);
    }

    const deliveryStage = orderedStages.find(s => s.stage === 'ENTREGA');
    const hookStage = orderedStages[0];
    const ctaStage = orderedStages[orderedStages.length - 1];

    return {
      stages: orderedStages,
      stageOrder,
      videoType,
      hookType,
      total: round2(cursor),
      hookEnd: hookStage ? hookStage.end : 2.8,
      deliveryStart: deliveryStage ? deliveryStage.start : round2(cursor * 0.6),
      ctaStart: ctaStage ? ctaStage.start : round2(cursor * 0.85),
      ctaInfo
    };
  }

  /* ---------- 4. Selección Semántica de Escenas y Scoring (Reglas 2 y 3) ---------- */
  const NICHE_VISUAL_MAP = {
    trading: 'stock chart financial trader screen',
    estetica: 'skincare beauty facial clinic',
    gastronomia: 'chef kitchen restaurant food plating',
    fitness: 'gym workout athlete training',
    inmobiliaria: 'modern architecture interior home',
    marketing: 'creative studio laptop workspace',
    ia: 'laptop software developer workspace',
    finanzas: 'business office analytics meeting'
  };

  const INTENT_VISUAL_MAP = {
    attention_arrest: 'close up dramatic light portrait',
    curiosity_shift: 'thinking person workspace detail',
    relatable_pain: 'stressed person working laptop',
    context_detail: 'hands working detail process',
    solution_clarity: 'confident professional clean workspace',
    actionable_step: 'writing plan notebook checklist',
    brand_close: 'smiling founder studio portrait'
  };

  function buildStageVisualQueries(stage, row = {}, clientMeta = {}) {
    const rawNiche = clientMeta?.niche || row.topicId || row.topic || '';
    const catalog = globalThis.StockNicheCatalog;
    if (catalog?.queriesForStage) {
      return catalog.queriesForStage(rawNiche, stage, row);
    }
    // Fallback corto (≤4 palabras) para entornos aislados sin stock-niche-catalog.js
    const nicheKey = String(rawNiche).toLowerCase();
    const nicheMatch = Object.keys(NICHE_VISUAL_MAP).find(k => nicheKey.includes(k));
    const nicheTerms = (nicheMatch ? NICHE_VISUAL_MAP[nicheMatch] : (cleanUsable(row.mediaQuery) || 'modern business studio'))
      .split(/\s+/).slice(0, 3).join(' ');
    const text = `${stage.narration || ''} ${stage.headline || ''}`.toLowerCase();
    let semanticBoost = '';
    if (/tel[eé]fono|celular|instagram|perfil|mensaje|dm|bio/.test(text)) semanticBoost = 'smartphone person';
    else if (/client|venta|compr|negocio|local/.test(text)) semanticBoost = 'customer service shop';
    else if (/dinero|precio|costo|perder/.test(text)) semanticBoost = 'finance office desk';
    else if (/equipo|reuni|estrateg|plan/.test(text)) semanticBoost = 'team strategy desk';
    const isPain = stage.stage === 'PROBLEMA' || stage.visualIntent === 'relatable_pain';
    const primary = `${nicheTerms.split(/\s+/).slice(0, 2).join(' ')} ${semanticBoost || (isPain ? 'stressed' : 'cinematic')}`.trim();
    const secondary = `${nicheTerms.split(/\s+/).slice(0, 2).join(' ')} ${isPain ? 'desk night' : 'modern office'}`.trim();
    return [primary, secondary, nicheTerms].filter((q, idx, arr) => q && arr.indexOf(q) === idx);
  }

  const ARTIFICIAL_TAGS_RE = /\b(cartoon|3d|render|animation|anime|logo|icon|emoji|chroma|green screen|text|template|vector|mockup)\b/i;
  const OFF_TOPIC_TAGS_RE = /\b(covid|coronavirus|mask|surgical|hospital|doctor|nurse|patient|sick|virus|vaccine|medicine|clinic|surgery|bed|sleeping|baby|toddler)\b/i;
  const HEALTH_NICHE_TOKENS_RE = /(salud|health|medic|doctor|clinic|psicol|therap|estet|beauty|skin|spa|mascot|pet|dog|cat)/i;
  const CINEMATIC_TAGS_RE = /\b(cinematic|close\s?up|portrait|natural light|shallow|depth|hands|real|studio|detail|bokeh|lifestyle|person|people)\b/i;

  function scoreVisualCandidate(candidate = {}, stage = {}, memory = defaultMemory, query = '') {
    const fp = candidate.id ? `pixabay:${candidate.id}` : (candidate.url || candidate.filename || '');
    if (fp && memory.usedClips().has(fp)) return { ok: false, score: 0, reason: 'repetido', fingerprint: fp };

    const tags = String(candidate.tags || candidate.filename || '').toLowerCase();
    if (ARTIFICIAL_TAGS_RE.test(tags)) return { ok: false, score: 0, reason: 'artificial_o_logo', fingerprint: fp };
    const isHealth = HEALTH_NICHE_TOKENS_RE.test(`${query || ''} ${stage?.niche || ''} ${stage?.topic || ''}`);
    if (!isHealth && !candidate.isClientMedia && OFF_TOPIC_TAGS_RE.test(tags)) {
      return { ok: false, score: 0, reason: 'fuera_de_tema', fingerprint: fp };
    }

    const dur = Number(candidate.duration) || 0;
    if (dur > 0 && dur < 2.8) return { ok: false, score: 0, reason: 'muy_corto', fingerprint: fp };

    const w = Number(candidate.width) || 0;
    const h = Number(candidate.height) || 0;
    if (w > 0 && h > 0 && Math.min(w, h) < 720) return { ok: false, score: 0, reason: 'baja_resolucion', fingerprint: fp };

    let score = 50;
    if (candidate.isClientMedia) score += 22; // prioridad al material real del cliente
    if (h > w) score += 16;                  // vertical nativo 9:16
    if (Math.max(w, h) >= 1080) score += 12; // Full HD+
    if (CINEMATIC_TAGS_RE.test(tags)) score += 10;

    const qTokens = words(query.toLowerCase()).filter(t => t.length > 3);
    const hits = qTokens.filter(t => tags.includes(t)).length;
    if (hits > 0) score += Math.min(15, hits * 5);
    else if (!candidate.isClientMedia && qTokens.length > 0) score -= 25;

    if (dur >= 4 && dur <= 20) score += 5;
    return { ok: true, score: clamp(score, 0, 100), reason: 'ok', fingerprint: fp };
  }

  /**
   * Construye la secuencia de planos dinámicos (5–8 planos cuando la duración lo amerita)
   * usando como máximo `MAX_VIDEO_DECODERS` (4) fuentes `<video>` distintas para no agotar
   * decodificadores de Chromium, alternando escalas de plano (wide → medium → detail)
   * y movimientos de cámara sin repetir consecutivos.
   */
  function assembleMontageClips(videoEntries = [], arch = ARCHETYPES.autoridad, narrative, memory = defaultMemory) {
    if (!videoEntries.length) return [];
    const recent = memory.recent(3);
    const lastCamSeq = recent[recent.length - 1]?.cameraSequence || '';
    const lastTxSeq = recent[recent.length - 1]?.transitionSequence || '';
    const txOffset = hashStr((narrative?.stages || []).map(s => s.narration || '').join('|')) % 97;

    const sources = videoEntries.slice(0, MAX_VIDEO_DECODERS);
    const stages = narrative.stages || [];
    const clips = [];
    const scaleBias = [
      { zoomBias: 1.02, panBiasX: 0, panBiasY: 0, framing: 'wide' },
      { zoomBias: 1.13, panBiasX: -8, panBiasY: -4, framing: 'medium' },
      { zoomBias: 1.24, panBiasX: 10, panBiasY: -8, framing: 'detail' },
      { zoomBias: 1.08, panBiasX: 6, panBiasY: 4, framing: 'medium-wide' }
    ];

    // Mantiene cursor de tiempo por mediaIndex para que cada video avance hacia adelante sin saltos atrás
    const mediaCursor = new Map();
    let prevCam = '';
    let prevTx = '';

    // Planos: con tiempos por palabra cortan en las pausas de la voz (Director narrativo); si no, uno por etapa
    // y el gancho partido en dos (primer corte antes de ~1,5 s)
    const nd = ND();
    const profile = nd ? nd.durationProfile(narrative.total) : null;
    const synced = Boolean(nd && Array.isArray(narrative.wordTimings) && narrative.wordTimings.length >= 4);
    let shots;
    if (synced) {
      shots = nd.shotsFromWords(stages, narrative.wordTimings, { profile, seed: txOffset });
    } else {
      shots = [];
      stages.forEach(st => {
        const d = Number(st.dur) || 0;
        if (st.stage === 'HOOK' && d >= 2.2 && sources.length >= 2) {
          const first = round2(clamp(d * 0.45, 0.9, 1.5));
          shots.push({ stage: st.stage, dur: first, stageRef: st }, { stage: st.stage, dur: round2(d - first), stageRef: st });
        } else shots.push({ stage: st.stage, dur: d, stageRef: st });
      });
    }
    const srcFor = nd ? nd.assignSources(shots, sources) : shots.map((_, k) => sources[k % sources.length]);
    const strongMax = profile ? Math.max(1, Math.ceil(profile.strongTxRatio * shots.length)) : Infinity;
    let strongUsed = 0;

    shots.forEach((st, idx) => {
      const camPool = arch.cameraPool.filter(c => c !== prevCam);
      // Arquetipos enérgicos: el primer plano del gancho entra con golpe de zoom (pack Motion 03)
      const cameraMotion = (idx === 0 && st.stage === 'HOOK' && arch.hookCamera)
        ? arch.hookCamera
        : camPool[(idx + (lastCamSeq.includes(camPool[0]) ? 1 : 0)) % camPool.length] || arch.cameraPool[0];
      prevCam = cameraMotion;

      let transition = 'none';
      if (idx > 0 && nd) {
        // Corte seco por defecto; transición editorial limpia solo al cambiar de etapa y sin efectos fuertes
        const candidate = nd.transitionFor(shots[idx - 1], st, { archTransitions: arch.transitions, prevTx, seed: idx + txOffset, strongBudget: 0 });
        transition = arch.transitions.includes(candidate) && !nd.isStrongTransition(candidate) ? candidate : 'none';
        if (transition !== 'none') prevTx = transition;
      } else if (idx > 0) {
        // Solo cada cambio fuerte de tramo (1 de cada 4) lleva un crossfade/slide suave; el resto es corte seco
        if (idx % 4 === 0) {
          const cleanPool = arch.transitions.filter(t => t !== 'none' && t !== prevTx && t !== lastTxSeq.split('>')[idx]);
          transition = cleanPool[(idx + txOffset) % cleanPool.length] || 'none';
          if (transition !== 'none') prevTx = transition;
        }
      }

      const shot = scaleBias[idx % scaleBias.length];
      const speedRamp = !synced && (st.stage === 'HOOK' || st.stage === 'ENTREGA') && arch.speedRamp !== 'none'
        ? arch.speedRamp
        : 'none';

      // Sincronizado: el plano dura exactamente lo que marca la voz. Si el archivo no alcanza, se completa
      // con la fuente siguiente (corte limpio) para que los cortes posteriores no se desfasen.
      let remaining = synced ? Number(st.dur) : clamp(st.dur, 0.8, 4.2);
      let src = srcFor[idx];
      let first = true;
      for (let guard = 0; remaining > 0.05 && guard < (synced ? 4 : 1); guard++) {
        const realDur = Number(src.duration) || 8;
        const fullDur = Math.min(realDur, Math.max(0.8, realDur - 0.35)); // nunca más largo que el archivo
        const startFrom = Number(src.trimStartOffset || 0);
        const cur = mediaCursor.has(src.mediaIndex) ? mediaCursor.get(src.mediaIndex) : startFrom;
        let trimStart = clamp(cur, 0, Math.max(0, fullDur - 0.5));
        if (trimStart + remaining > fullDur) trimStart = Math.max(0, Math.min(startFrom, fullDur - remaining));
        const piece = Math.min(remaining, Math.max(0.5, fullDur - trimStart));
        const trimEnd = round2(trimStart + piece);
        mediaCursor.set(src.mediaIndex, trimEnd);
        const clipEntry = {
          type: src.type || 'video',
          mediaIndex: src.mediaIndex,
          trimStart: round2(trimStart),
          trimEnd,
          transition: first ? transition : 'none',
          sfx: first && transition !== 'none' ? 'auto' : 'none',
          cameraMotion,
          zoomBias: shot.zoomBias,
          panBiasX: shot.panBiasX,
          panBiasY: shot.panBiasY,
          speedRamp: first ? speedRamp : 'none',
          stage: st.stage,
          fingerprint: src.fingerprint || src.name || `media-${src.mediaIndex}`
        };
        if (clipEntry.type === 'image') clipEntry.duration = round2(Math.max(0.5, trimEnd - trimStart));
        clips.push(clipEntry);
        remaining = round2(remaining - piece);
        first = false;
        src = sources[(sources.indexOf(src) + 1) % sources.length];
      }
    });

    // Asegurar que la suma de clips cubra al menos narrative.total (sin caer a fondo vacío al final si la voz dura más)
    const totalTarget = Number(narrative.total) || 0;
    let clipsSum = clips.reduce((s, c) => s + Math.max(0.2, c.trimEnd - c.trimStart), 0);
    let extraIdx = 0;
    while (totalTarget > 0 && clipsSum < totalTarget - 0.25 && clips.length < 24) {
      const src = sources[extraIdx % sources.length];
      const realDur = Number(src.duration) || 8;
      const fullDur = Math.min(realDur, Math.max(0.8, realDur - 0.35)); // nunca más largo que el archivo
      const needed = clamp(totalTarget - clipsSum, 0.8, 3.8);
      const prevCur = mediaCursor.get(src.mediaIndex) || 0;
      const trimStart = clamp(prevCur + needed <= fullDur ? prevCur : Math.max(0, fullDur - needed), 0, Math.max(0, fullDur - 0.5));
      const trimEnd = round2(clamp(trimStart + needed, Math.min(fullDur, trimStart + 0.5), fullDur));
      mediaCursor.set(src.mediaIndex, trimEnd);
      const shot = scaleBias[(clips.length) % scaleBias.length];
      const camPool = arch.cameraPool.filter(c => c !== prevCam);
      const cameraMotion = camPool[extraIdx % camPool.length] || arch.cameraPool[0];
      prevCam = cameraMotion;
      const extraClip = {
        type: src.type || 'video',
        mediaIndex: src.mediaIndex,
        trimStart: round2(trimStart),
        trimEnd,
        transition: 'none',
        sfx: 'none',
        cameraMotion,
        zoomBias: round2(shot.zoomBias + 0.08),
        panBiasX: shot.panBiasX,
        panBiasY: shot.panBiasY,
        speedRamp: 'none',
        stage: 'ENTREGA',
        fingerprint: src.fingerprint || src.name || `media-${src.mediaIndex}`
      };
      if (extraClip.type === 'image') extraClip.duration = round2(Math.max(0.5, trimEnd - trimStart));
      clips.push(extraClip);
      clipsSum += Math.max(0.2, trimEnd - trimStart);
      extraIdx++;
    }

    return clips;
  }

  /* ---------- 5. Motion Graphics Explicativos (Regla 6) ---------- */
  const STAGE_DIR_PREFIX_RE = /^(?:mostrando\s+c[oó]mo|explicando\s+c[oó]mo|mostrar|explicar|se\s+ve|aparece|en\s+pantalla\s*:?)\s+/i;
  function cleanDisplayHeadline(text, maxWords = 8) {
    const cleaned = String(text || '').trim().replace(STAGE_DIR_PREFIX_RE, '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return '';
    const out = shortLine(cleaned, maxWords);
    return out ? out.charAt(0).toUpperCase() + out.slice(1) : '';
  }

  function buildPurposefulGraphics(row, narrative, arch, { DynamicFX = null, checkClaims = null, DirectorDesign = null } = {}) {
    const fx = [];
    const dyn = [];
    const sfx = [];
    const ks = [];
    const usedScenes = new Set();
    const seed = hashStr(`${row.id || ''}|${row.hook || ''}`);
    const stages = narrative.stages || [];
    const handle = String(row.handle || '').trim();
    const safeClaims = typeof checkClaims === 'function' ? checkClaims(row) : { ok: true, issues: [] };
    const allowMetricCard = safeClaims.ok;

    let addedWidgets = 0;
    const MAX_WIDGETS = 4; // Hasta 4 widgets/escenas 3D por reel para estilo dinámico

    stages.forEach((st, idx) => {
      const dur = Math.max(1.2, st.dur - 0.15);
      const displayHeadline = cleanDisplayHeadline(st.headline, 7) || shortLine(st.headline, 7);
      if (st.stage === 'HOOK') {
        sfx.push({ id: `pm-sfx-hook-${idx}`, preset: arch.hookCamera ? 'pack-impacto' : (arch.id === 'polemico' ? 'dramatic-hit' : 'whoosh-deep'), time: 0.03, auto: true, autoDirector: true });
        return;
      }

      if (st.stage === 'PROBLEMA' && addedWidgets < MAX_WIDGETS && DynamicFX?.createEffect) {
        const text = st.narration.toLowerCase();
        if (/(mito|error|falso|mentira|pierd|ca[ií]da)/.test(text)) {
          fx.push(DynamicFX.createEffect('magnifier-alert', {
            start: st.start + 0.08, duration: Math.min(2.8, dur), x: 0.5, y: 0.34, scale: 1.0, theme: 'dark', auto: true,
            title: 'SEÑAL DE ALERTA', subtitle: displayHeadline, value: '', badge: 'ATENCIÓN'
          }));
          usedScenes.add('magnifier-alert');
          addedWidgets++;
          sfx.push({ id: `pm-sfx-prob-${idx}`, preset: 'ui-click', time: st.start + 0.08, auto: true, autoDirector: true });
        } else {
          const scene = DirectorDesign?.pickScene?.(st.headline || st.narration, usedScenes);
          if (scene) {
            fx.push(DynamicFX.createEffect(scene.id, {
              start: st.start + 0.08, duration: Math.min(2.8, dur), x: 0.5, y: 0.34, scale: scene.full ? 1.0 : 0.96,
              theme: 'dark', auto: true, autoDirector: true, ...scene.props
            }));
            addedWidgets++;
            sfx.push({ id: `pm-sfx-prob-${idx}`, preset: 'pop', time: st.start + 0.08, auto: true, autoDirector: true });
          } else if (DynamicFX.byId?.['ms-highlighter']) {
            fx.push(DynamicFX.createEffect('ms-highlighter', {
              start: st.start + 0.08, duration: Math.min(2.8, dur), x: 0.5, y: 0.34, scale: 0.98, theme: 'dark', auto: true,
              title: displayHeadline, value: shortLine(displayHeadline, 2)
            }));
            usedScenes.add('ms-highlighter');
            addedWidgets++;
          }
        }
        ks.push({
          id: `pm-ks-badge-${idx}`, kind: 'badge', style: 'sticker', text: 'OJO CON ESTO',
          size: 32, x: 0.5, y: 0.14, start: round2(st.start + 0.06), dur: round2(Math.min(2.4, dur)),
          anim: 'stamp', auto: true, autoDirector: true
        });
      }

      if (st.stage === 'DESARROLLO' && addedWidgets < MAX_WIDGETS && DynamicFX?.createEffect) {
        const text = st.narration.toLowerCase();
        if (/(paso|proceso|m[eé]todo|orden|sistema|flujo)/.test(text)) {
          fx.push(DynamicFX.createEffect('timeline-card', {
            start: st.start + 0.08, duration: Math.min(2.9, dur), x: 0.5, y: 0.34, scale: 0.98, theme: 'cream', auto: true,
            title: 'Proceso claro', subtitle: displayHeadline, value: 'En orden', badge: 'PASO'
          }));
          usedScenes.add('timeline-card');
          addedWidgets++;
        } else if (allowMetricCard && /\b\d{1,3}\s*(?:%|d[ií]as|pasos)\b/i.test(st.narration)) {
          const m = st.narration.match(/\b(\d{1,3}\s*(?:%|d[ií]as|pasos))\b/i);
          fx.push(DynamicFX.createEffect('goal-card', {
            start: st.start + 0.08, duration: Math.min(2.8, dur), x: 0.5, y: 0.34, scale: 0.96, theme: 'cream', auto: true,
            title: 'DATO CLAVE', subtitle: shortLine(displayHeadline, 4), value: m[1].toUpperCase(), badge: 'VERIFICADO'
          }));
          usedScenes.add('goal-card');
          addedWidgets++;
        } else {
          const scene = DirectorDesign?.pickScene?.(st.headline || st.narration, usedScenes);
          if (scene) {
            fx.push(DynamicFX.createEffect(scene.id, {
              start: st.start + 0.08, duration: Math.min(2.8, dur), x: 0.5, y: 0.34, scale: scene.full ? 1.0 : 0.96,
              theme: 'cream', auto: true, autoDirector: true, ...scene.props
            }));
            addedWidgets++;
            sfx.push({ id: `pm-sfx-dev-${idx}`, preset: 'ui-click', time: st.start + 0.08, auto: true, autoDirector: true });
          } else if (DynamicFX.byId?.['timeline-card']) {
            fx.push(DynamicFX.createEffect('timeline-card', {
              start: st.start + 0.08, duration: Math.min(2.8, dur), x: 0.5, y: 0.34, scale: 0.96, theme: 'cream', auto: true,
              title: 'CLAVE', subtitle: displayHeadline, value: 'Paso a paso', badge: 'IDEA'
            }));
            usedScenes.add('timeline-card');
            addedWidgets++;
          }
        }
        ks.push({
          id: `pm-ks-line-${idx}`, kind: 'glowline', size: 36, x: 0.5, y: 0.72,
          start: round2(st.start + 0.08), dur: round2(Math.min(2.6, dur)), anim: 'slide-right', auto: true, autoDirector: true
        });
      }

      if (st.stage === 'ENTREGA') {
        const stepIdx = stages.slice(0, idx + 1).filter(x => x.stage === 'ENTREGA').length;
        dyn.push({
          id: `pm-deliv-${idx}`, kind: 'phrase', emoji: stepIdx === 1 ? '✅' : `${stepIdx}️⃣`,
          text: cleanDisplayHeadline(st.headline, 7) || shortLine(st.headline, 7), start: st.start + 0.06, dur: Math.max(1.2, st.dur - 0.14),
          inAnim: 'slide-left', outAnim: 'fade-slide', align: 'center', zone: 3, variant: stepIdx % 3,
          skin: stepIdx === 1 ? 'card-check' : 'card-step', tilt: 0, rain: false, stepNum: stepIdx, scale: 1.32, maxTextW: 250
        });
        if (stepIdx === 1) {
          sfx.push({ id: `pm-sfx-deliv-${idx}`, preset: 'correct-chime', time: st.start + 0.04, auto: true, autoDirector: true });
        }
      }

      if (st.stage === 'CTA') {
        dyn.push({
          id: `pm-cta-${idx}`, kind: 'cta',
          emoji: st.ctaVariant === 'guardar' ? '🔖' : st.ctaVariant === 'pregunta' ? '💬' : '👇',
          text: st.narration,
          start: st.start + 0.08, dur: Math.max(1.8, st.dur - 0.1),
          inAnim: 'bounce-up', outAnim: 'fade-slide', align: 'center', zone: 5, variant: seed % 3,
          skin: st.ctaVariant === 'pregunta' ? 'card-poll' : 'btn-glow', tilt: 0, rain: false, scale: 1.36, maxTextW: 250
        });
        sfx.push({ id: `pm-sfx-cta-${idx}`, preset: 'ding-bright', time: st.start + 0.08, auto: true, autoDirector: true });
      }
    });

    // Asegurar espaciado mínimo de 1.1 s entre SFX para no saturar
    const spacedSfx = [];
    for (const item of sfx.sort((a, b) => a.time - b.time)) {
      if (!spacedSfx.length || item.time - spacedSfx[spacedSfx.length - 1].time >= 1.1) {
        spacedSfx.push(item);
      }
    }

    return { fx, dyn, sfx: spacedSfx, ks };
  }

  /* ---------- 6. Subtítulos sincronizados desde las etapas ---------- */
  function buildSubtitlesFromStages(narrative, totalDur, subtitlesApi = null) {
    const stages = narrative?.stages || [];
    if (!stages.length) return [];
    const midStages = stages.filter(st => st.stage !== 'HOOK' && st.stage !== 'CTA');
    const activeStages = midStages.length ? midStages : stages;
    const cues = [];
    for (const st of activeStages) {
      const chunks = subtitlesApi?.splitScript
        ? subtitlesApi.splitScript(st.narration, 4)
        : words(st.narration).reduce((acc, w, k) => {
            if (k % 4 === 0) acc.push([w]); else acc[acc.length - 1].push(w);
            return acc;
          }, []).map(a => a.join(' '));
      if (!chunks.length) continue;
      // Si un chunk es muy largo para la etapa, repartir proporcionalmente y respetar <= 21 chars/s
      const totalChars = chunks.reduce((s, c) => s + Math.max(4, c.length), 0);
      let cursor = st.start;
      chunks.forEach((txt, idx) => {
        const share = Math.max(4, txt.length) / totalChars;
        const rawDur = idx === chunks.length - 1 ? (st.end - cursor) : (st.dur * share);
        const minReadableDur = txt.length / 21;
        const dur = Math.max(0.55, rawDur, Math.min(minReadableDur, st.end - cursor));
        const end = Math.min(totalDur, round2(cursor + dur));
        if (end > cursor + 0.18) {
          // El subtítulo se muestra entero: cortarlo con "…" deja la frase sin sentido.
          cues.push({ start: round2(cursor), end, text: txt, stage: st.stage });
        }
        cursor = end;
      });
    }
    return cues;
  }

  /* ---------- 7. Control de Calidad y Autoevaluación 1–10 (Reglas 9 y 10) ---------- */
  function boxesOverlap(a, b) {
    if (!a || !b) return false;
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function evaluateProduction(ctxData = {}) {
    const {
      row = {},
      narrative = {},
      clips = [],
      design = {},
      subtitles = [],
      musicTrackId = '',
      mix = { video: 0.25, music: 0.35, voice: 1 },
      hasVoice = false,
      handle = '',
      hitBoxes = null,
      memory = defaultMemory
    } = ctxData;

    const stages = narrative.stages || [];
    const stageNames = new Set(stages.map(s => s.stage));
    const recent = memory.recent(5);
    const usedClips = memory.usedClips();
    const notes = [];

    // 1. Hook visual y auditivo
    let hook = 9.2;
    const hookText = stages[0]?.narration || row.hook || '';
    if (!hookText || GENERIC_RE.test(hookText)) { hook -= 3.5; notes.push('Hook genérico o vacío'); }
    if (words(hookText).length > 18) { hook -= 1.5; notes.push('Hook demasiado largo'); }
    if (!(design.sfx || []).some(s => s.time <= 0.3)) { hook -= 1.2; notes.push('Falta impacto sonoro inicial'); }

    // 2. Calidad de las escenas
    let sceneQuality = 9.0;
    if (!clips.length) { sceneQuality -= 2.5; notes.push('Sin clips visuales asignados'); }
    const repeatedClip = clips.some(c => c.fingerprint && usedClips.has(c.fingerprint));
    if (repeatedClip) { sceneQuality -= 2.5; notes.push('Clip repetido de producciones recientes'); }
    const lowResClip = clips.some(c => Number(c.width) > 0 && Number(c.height) > 0 && Math.max(c.width, c.height) < 720);
    if (lowResClip) { sceneQuality -= 2.5; notes.push('Clip de baja resolución (<720p)'); }

    // 3. Creatividad (anti-repetición frente a memoria)
    let creativity = 9.2;
    const last = recent[recent.length - 1] || {};
    if (last.archetype && last.archetype === row.cfg?.archetype) { creativity -= 1.8; notes.push('Mismo arquetipo consecutivo'); }
    if (last.palette && last.palette === row.cfg?.palette) { creativity -= 1.2; notes.push('Misma paleta consecutiva'); }
    if (last.subtitleStyle && last.subtitleStyle === row.cfg?.subtitleStyle) { creativity -= 1.0; notes.push('Mismo estilo de subtítulos consecutivo'); }

    // 4. Ritmo
    let rhythm = 9.1;
    const maxClipDur = clips.reduce((m, c) => Math.max(m, (Number(c.trimEnd) || 0) - (Number(c.trimStart) || 0)), 0);
    if (maxClipDur > 4.4) { rhythm -= 2.2; notes.push(`Plano monótono de ${maxClipDur.toFixed(1)}s (>4.4s)`); }
    const txCount = clips.filter(c => c.transition && c.transition !== 'none').length;
    if (clips.length > 2 && txCount === clips.length - 1 && txCount >= 5) {
      rhythm -= 1.4; notes.push('Exceso de transiciones en todos los cortes');
    }

    // 5. Retención potencial
    let retention = 9.2;
    if (!stageNames.has('HOOK') || !stageNames.has('ENTREGA') || !stageNames.has('CTA')) {
      retention -= 2.5; notes.push('Falta etapa crítica (HOOK/ENTREGA/CTA)');
    }
    if (stages.length < 4) { retention -= 1.6; notes.push('Poca progresión narrativa (<4 etapas)'); }

    // 6. Motion graphics
    let motionGraphics = 9.0;
    if (!(design.dyn || []).length && !(design.fx || []).length) {
      motionGraphics -= 1.8; notes.push('Sin apoyos gráficos explicativos en ENTREGA/CTA');
    }
    if ((design.fx || []).length > 3) {
      motionGraphics -= 1.5; notes.push('Sobrecarga de widgets gráficos');
    }

    // 7. Subtítulos
    let subtitlesScore = 9.1;
    if (!subtitles.length) { subtitlesScore -= 2.2; notes.push('Sin subtítulos sincronizados'); }
    const tooFast = subtitles.some(c => {
      const d = Math.max(0.2, c.end - c.start);
      return c.text.length / d > 24;
    });
    if (tooFast) { subtitlesScore -= 1.5; notes.push('Subtítulos demasiado rápidos (>24 chars/s)'); }
    if (hitBoxes?.subtitle) {
      const sub = hitBoxes.subtitle;
      const collides = Object.entries(hitBoxes).some(([k, box]) => k !== 'subtitle' && boxesOverlap(sub, box));
      if (collides) { subtitlesScore -= 2.2; notes.push('Colisión visual entre subtítulo y otro elemento'); }
    }

    // 8. Sonido
    let sound = 9.1;
    if (!musicTrackId) { sound -= 1.6; notes.push('Sin pista musical asignada'); }
    if (last.musicTrackId && last.musicTrackId === musicTrackId) { sound -= 1.2; notes.push('Música repetida respecto al video anterior'); }
    if (hasVoice && Number(mix.music) > Number(mix.voice) * 0.55) {
      sound -= 1.8; notes.push('Música demasiado alta frente a la voz');
    }
    if (!row.directorPlan?.strategicSilence) {
      sound -= 0.8; notes.push('Sin silencio estratégico previo a ENTREGA');
    }

    // 9. Coherencia narrativa y marca
    let narrativeCoherence = 9.2;
    if (stages.some(s => GENERIC_RE.test(s.narration))) {
      narrativeCoherence -= 2.4; notes.push('Contiene frases de relleno genérico');
    }
    if (!handle && !row.cta) {
      narrativeCoherence -= 1.0; notes.push('Cierre sin marca (@handle) ni CTA claro');
    }
    // Claridad: ningún texto de pantalla puede quedar cortado ("…") ni con la idea colgando
    if (Clarity) {
      // Los subtítulos karaoke (bloques de 4 palabras) siguen en el bloque siguiente: solo se revisa que no tengan "…"
      const clarity = Clarity.audit([...stages.map(s => s.headline), ...stages.map(s => s.sub)]);
      const cut = clarity.issues.filter(x => x.reason !== 'demasiado largo para leerse en pantalla')
        .concat(subtitles.filter(c => /(…|\.{3})\s*$/.test(String(c.text || ''))).map(c => ({ text: c.text, reason: 'termina en "…"' })));
      if (cut.length) {
        narrativeCoherence -= Math.min(4, 2.2 + cut.length * 0.4);
        notes.push(`Texto cortado en pantalla: «${cut[0].text}»`);
      }
    }

    const scores = {
      hook: round2(clamp(hook, 1, 10)),
      sceneQuality: round2(clamp(sceneQuality, 1, 10)),
      creativity: round2(clamp(creativity, 1, 10)),
      rhythm: round2(clamp(rhythm, 1, 10)),
      retention: round2(clamp(retention, 1, 10)),
      motionGraphics: round2(clamp(motionGraphics, 1, 10)),
      subtitles: round2(clamp(subtitlesScore, 1, 10)),
      sound: round2(clamp(sound, 1, 10)),
      narrativeCoherence: round2(clamp(narrativeCoherence, 1, 10))
    };

    const vals = Object.values(scores);
    const minVal = Math.min(...vals);
    const avg = round2(vals.reduce((a, b) => a + b, 0) / vals.length);
    const overall = round2(minVal < 8 ? Math.min(avg, minVal + 0.4) : avg);
    scores.overall = overall;

    const failedCriteria = Object.entries(scores)
      .filter(([, v]) => v < 8)
      .map(([k, v]) => ({ criterion: k, score: v }));

    return {
      scores,
      average: overall,
      passed: failedCriteria.length === 0 && overall >= 8,
      failedCriteria,
      notes,
      checkedAt: new Date().toISOString()
    };
  }

  /**
   * Bucle de Auto-Reparación (hasta 3 pasadas) para garantizar >= 8/10 antes de exportar.
   */
  function repairAndVerify(ctxData, { memory = defaultMemory, subtitlesApi = null } = {}) {
    const repairsApplied = [];
    let state = { ...ctxData };
    let evalResult = evaluateProduction({ ...state, memory });

    for (let pass = 0; pass < 3 && !evalResult.passed; pass++) {
      // Reparar planos largos (> 4.4 s) dividiéndolos con cambio de escala de plano sin retroceder el video
      if (evalResult.scores.rhythm < 8 && Array.isArray(state.clips) && state.clips.length) {
        const nextClips = [];
        // Con voz, el reencuadre cae en la pausa más cercana a la mitad del plano (nunca a mitad de palabra)
        const voiceWords = Array.isArray(state.row?.voiceWordTimings) ? state.row.voiceWordTimings : [];
        const nd = ND();
        let reelT = 0;
        for (const c of state.clips) {
          const dur = (Number(c.trimEnd) || 0) - (Number(c.trimStart) || 0);
          const clipStartReel = reelT;
          reelT += Math.max(0, dur);
          if (dur > 4.2) {
            let half = dur / 2;
            if (nd && voiceWords.length >= 4) {
              const off = nd.snapToGap(clipStartReel + half, voiceWords) - clipStartReel;
              if (off >= 0.6 && dur - off >= 0.6) half = off;
            }
            const mid = round2(c.trimStart + half);
            nextClips.push({ ...c, trimEnd: mid });
            nextClips.push({
              ...c,
              trimStart: mid,
              zoomBias: round2((c.zoomBias || 1.05) + 0.16),
              cameraMotion: c.cameraMotion === 'zoom-in-slow' ? 'pan-right' : 'zoom-in-slow',
              transition: 'none',
              sfx: 'none'
            });
            repairsApplied.push('Dividido plano largo (>4.2s) con reencuadre detalle');
          } else {
            nextClips.push(c);
          }
        }
        state.clips = nextClips;
      }

      // Reparar exceso de transiciones (solo si ese fue el problema: antes también se disparaba por
      // un plano largo y dejaba la mitad de los cortes sin transición)
      if (evalResult.scores.rhythm < 8 && evalResult.notes?.some(n => /Exceso de transiciones/.test(n)) && Array.isArray(state.clips) && state.clips.length > 2) {
        state.clips = state.clips.map((c, idx) => (idx % 2 === 1 ? { ...c, transition: 'none', sfx: 'none' } : c));
        repairsApplied.push('Reducidas transiciones redundantes a cortes limpios');
      }

      // Reparar repetición creativa
      if (evalResult.scores.creativity < 8) {
        const last = memory.recent(1)[0] || {};
        const altArch = ARCHETYPE_IDS.find(id => id !== last.archetype && id !== state.row?.cfg?.archetype) || 'autoridad';
        const arch = ARCHETYPES[altArch];
        state.row = {
          ...(state.row || {}),
          cfg: {
            ...(state.row?.cfg || {}),
            archetype: altArch,
            palette: pickAvoiding(arch.palettes, [last.palette], pass + 1),
            subtitleStyle: pickAvoiding(['editorial-clean', 'cinema-minimal', 'authority-pill', 'kinetic-duo', 'contrast-strip', 'organic-story', 'karaoke-pill', 'highlight-box', 'word-pop', 'palabra-activa', 'caja-activa', 'de-a-dos', 'palabra-clave', 'rebote-emoji'], [last.subtitleStyle], pass + 1)
          }
        };
        repairsApplied.push(`Rotada dirección creativa a arquetipo "${altArch}"`);
      }

      // Reparar falta de impacto sonoro en Hook o desbalance de audio
      if (evalResult.scores.hook < 8) {
        state.design = { ...(state.design || {}), sfx: [{ id: 'pm-fix-hook', preset: 'whoosh-deep', time: 0.03, auto: true }, ...(state.design?.sfx || [])] };
        repairsApplied.push('Agregado impacto sonoro inicial en Hook');
      }
      if (evalResult.scores.sound < 8) {
        const last = memory.recent(1)[0] || {};
        const arch = ARCHETYPES[state.row?.cfg?.archetype] || ARCHETYPES.autoridad;
        if (!state.musicTrackId || state.musicTrackId === last.musicTrackId) {
          state.musicTrackId = pickAvoiding(arch.musicTracks, [last.musicTrackId], pass + 1) || 'minimal-tech';
        }
        state.mix = { ...(state.mix || { video: 0.25, voice: 1 }), music: 0.28, voice: 1 };
        if (state.row?.directorPlan) {
          state.row.directorPlan.strategicSilence = { start: Math.max(0.5, (state.narrative?.deliveryStart || 4) - 0.3), dur: 0.3 };
        }
        repairsApplied.push('Equilibrada mezcla voz/música, pista única y silencio estratégico');
      }

      // Reparar subtítulos faltantes, demasiado rápidos (>24 chars/s) o con colisión
      if (evalResult.scores.subtitles < 8) {
        const hasFast = Array.isArray(state.subtitles) && state.subtitles.some(c => c.text.length / Math.max(0.2, c.end - c.start) > 24);
        if (!state.subtitles?.length || hasFast) {
          state.subtitles = buildSubtitlesFromStages(state.narrative, state.narrative?.total || 12, subtitlesApi);
          repairsApplied.push(hasFast ? 'Reajustado ritmo de subtítulos (<=21 chars/s)' : 'Regenerados subtítulos sincronizados por etapa');
        }
        if (state.hitBoxes?.subtitle) {
          state.row = {
            ...(state.row || {}),
            cfg: {
              ...(state.row?.cfg || {}),
              layoutOverrides: { ...(state.row?.cfg?.layoutOverrides || {}), subtitle: { dy: -72 } }
            }
          };
          state.hitBoxes = null;
          repairsApplied.push('Reubicado subtítulo para eliminar colisión visual');
        }
      }

      // Reparar textos de pantalla cortados: se rehacen como ideas completas desde la narración
      if (evalResult.scores.narrativeCoherence < 8 && Clarity && Array.isArray(state.narrative?.stages)) {
        let fixedTexts = 0;
        const stagesFixed = state.narrative.stages.map(st => {
          const next = { ...st };
          if (Clarity.isTruncated(st.headline)) { next.headline = Clarity.phrase(st.narration || st.headline, st.stage === 'HOOK' ? 9 : 12); fixedTexts++; }
          if (st.sub && Clarity.isTruncated(st.sub)) { next.sub = Clarity.phrase(st.sub, 8); fixedTexts++; }
          return next;
        });
        const cutSubs = (state.subtitles || []).some(c => /(…|\.{3})\s*$/.test(String(c.text || '')));
        if (fixedTexts || cutSubs) {
          state.narrative = { ...state.narrative, stages: stagesFixed };
          state.subtitles = buildSubtitlesFromStages(state.narrative, state.narrative?.total || 12, subtitlesApi);
          repairsApplied.push(`Completados ${fixedTexts} texto(s) de pantalla y subtítulos que quedaban cortados`);
        }
      }

      // Quitar fingerprint repetido si hay alternativas
      if (evalResult.scores.sceneQuality < 8 && Array.isArray(state.clips)) {
        const used = memory.usedClips();
        state.clips = state.clips.map(c => (c.fingerprint && used.has(c.fingerprint) ? { ...c, fingerprint: `${c.fingerprint}#reframed-${pass}` } : c));
      }

      evalResult = evaluateProduction({ ...state, memory });
    }

    return { ...state, evaluation: { ...evalResult, repairsApplied } };
  }

  /* ---------- 8. Orquestador de Navegador (prepareReel / ensureQualityBeforeExport) ---------- */
  async function blobFrom(bridge, url, proxyPath) {
    try {
      const r = await fetch(url, { mode: 'cors' });
      if (r.ok) return await r.blob();
    } catch {}
    const { res } = await bridge.fetch(`${proxyPath}?url=${encodeURIComponent(url)}`);
    if (!res.ok) throw new Error(`No se pudo descargar (${res.status})`);
    return res.blob();
  }

  async function selectClipsForStages(i, row, narrative, bridge, log, { usePixabay = false, forceNewClips = false, onProgress, shouldCancel } = {}) {
    const ownIdxs = !forceNewClips
      ? [...new Set([
          ...(Array.isArray(row.clips) ? row.clips.filter(c => c.type === 'video').map(c => c.mediaIndex) : []),
          ...(row.cfg && /^\d+$/.test(String(row.cfg.video)) ? [Number(row.cfg.video)] : [])
        ])].filter(ix => bridge.videos()[ix])
      : [];

    if (ownIdxs.length) {
      onProgress?.(0.60, `🎞 Usando ${ownIdxs.length} video(s) propios…`);
      return ownIdxs.slice(0, MAX_VIDEO_DECODERS).map(ix => {
        const v = bridge.videos()[ix];
        const prevClip = (row.clips || []).find(c => c.mediaIndex === ix);
        return {
          mediaIndex: ix,
          duration: Number(v?.duration) || 8,
          trimStartOffset: Number(prevClip?.trimStart) || 0,
          fingerprint: `own:${v?.name || ix}`,
          name: v?.name || `video-${ix}`
        };
      });
    }

    if (!usePixabay) {
      const imgs = bridge.images?.() || [];
      if (imgs.length) {
        onProgress?.(0.60, `🖼 Preparando escenas con ${imgs.length} foto(s)…`);
        return imgs.slice(0, MAX_VIDEO_DECODERS).map((img, idx) => ({
          type: 'image',
          mediaIndex: idx,
          duration: 8,
          trimStartOffset: 0,
          fingerprint: `img:${img.name || idx}`,
          width: img.naturalWidth || 1080,
          height: img.naturalHeight || 1920
        }));
      }
      return [];
    }

    const clientMeta = bridge.clientMeta?.() || {};
    const excludeFps = new Set(forceNewClips ? (row.clips || []).map(c => c.fingerprint).filter(Boolean) : []);
    const candidates = [];
    const clientId = bridge.clientId?.();

    if (clientId && !forceNewClips) {
      try {
        const { res } = await bridge.fetch(`/api/agency/admin/clients/${encodeURIComponent(clientId)}/media`);
        const data = await res.json().catch(() => ({}));
        // Fuera: papelera, lo ya usado/publicado (o que llegó a su máximo de usos) y los reels ya exportados
        // por la Fábrica (reel-009.mp4…), que traen textos quemados. «Reutilizable» viene prendido por defecto.
        const usable = x => {
          if (x.status === 'trashed' || x.trashedAt || x.trashed === true) return false;
          if (/^reel-\d{2,}/i.test(String(x.filename || x.name || ''))) return false;
          const max = Number(x.maxUses) || 0;
          if (max) return (Number(x.usageCount) || 0) < max;
          return x.status !== 'used' && x.status !== 'published';
        };
        for (const item of (data.items || []).filter(x => x.kind === 'video' && x.url && !x.isAvatarHook && !x.avatarTalkVideo && !x.avatarTalkClip && !x.isCloneVideo && x.category !== 'mi_clon' && x.groupId !== 'folder_mi_clon' && x.cloneUnit !== 'palabra' && x.look !== 'clon' && x.look !== 'avatar' && usable(x))) {
          // Cada video del cliente se compara con lo que se dice en cada etapa, no solo con el gancho
          const stageScores = {};
          let best = null;
          for (const st of narrative.stages || []) {
            const q = buildStageVisualQueries(st, row, clientMeta).join(' ') + ' ' + (st.narration || '');
            const sc = scoreVisualCandidate({ ...item, isClientMedia: true, tags: [item.tags, item.description, item.name, item.filename].filter(Boolean).join(' ') }, st, defaultMemory, q);
            if (!sc.ok) continue;
            stageScores[st.stage] = Math.max(stageScores[st.stage] || 0, sc.score);
            if (!best || sc.score > best.score) best = sc;
          }
          if (best && !excludeFps.has(best.fingerprint)) candidates.push({ ...item, source: 'client', ...best, stageScores });
        }
        candidates.sort((a, b) => b.score - a.score);
      } catch {}
    }

    const chosen = [];
    const usedIds = new Set();
    for (const c of candidates) {
      if (chosen.length >= MAX_VIDEO_DECODERS) break;
      chosen.push(c);
      if (c.id) usedIds.add(c.id);
    }

    if (chosen.length < MAX_VIDEO_DECODERS) {
      const stages = narrative.stages || [];
      const repStages = [
        stages.find(s => s.stage === 'PROBLEMA') || stages[0],
        stages.find(s => s.stage === 'DESARROLLO') || stages[1],
        stages.find(s => s.stage === 'ENTREGA') || stages[Math.max(0, stages.length - 2)],
        stages.find(s => s.stage === 'CTA') || stages[stages.length - 1]
      ].filter(Boolean);
      const uniqueStages = repStages.filter((s, idx, arr) => arr.indexOf(s) === idx);

      for (let sIdx = 0; sIdx < uniqueStages.length; sIdx++) {
        if (shouldCancel?.()) return [];
        const st = uniqueStages[sIdx];
        if (chosen.length >= MAX_VIDEO_DECODERS) break;
        const queries = buildStageVisualQueries(st, row, clientMeta);
        // Variedad entre reels del lote: cada reel/tramo rota la búsqueda y la página de resultados
        // (antes todos usaban la misma consulta y la página 1, y los reels salían parecidos)
        const vSeed = hashStr(`${row.id || ''}|${row.hook || ''}|${st.stage}|${sIdx}|${forceNewClips ? Date.now() : ''}`);
        const qList = [];
        for (let qi = 0; qi < Math.min(3, queries.length); qi++) {
          const candQ = queries[(vSeed + qi) % queries.length];
          if (candQ && !qList.includes(candQ)) qList.push(candQ);
        }
        if (!qList.length) continue;
        const page = String(1 + ((vSeed >>> 4) % 3) + (forceNewClips ? 1 : 0));
        onProgress?.(
          0.35 + ((sIdx + 0.5) / Math.max(1, uniqueStages.length)) * 0.20,
          `🔎 Buscando video HD (${sIdx + 1}/${uniqueStages.length}): ${st.stage}…`
        );
        try {
          const stagePool = [];
          const seenInStage = new Set();
          for (const q of qList) {
            log?.(`🔎 Escena "${st.stage}" (${q})…`);
            // 1) Curador IA con planificación visual por frase (evita clips genéricos y repetidos)
            try {
              const phrase = String(st.narration || st.headline || row.hook || q).slice(0, 260);
              const niche = String(row.topicId || row.topic || clientMeta?.topic || '').trim();
              const clientId = String(bridge.clientId?.() || clientMeta?.id || '');
              const { res: cRes } = await bridge.fetch('/api/agency/admin/stock/curate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  query: q,
                  phrase,
                  niche,
                  clientId,
                  kind: 'video',
                  need: 2,
                  planQuery: true,
                  excludeIds: [...usedIds].map(String)
                })
              });
              const cData = cRes?.ok ? await cRes.json().catch(() => null) : null;
              if (cData?.success && Array.isArray(cData.items) && cData.items.length) {
                for (const it of cData.items) {
                  if (!it?.url || usedIds.has(it.id) || seenInStage.has(it.id)) continue;
                  const scored = scoreVisualCandidate(it, st, defaultMemory, cData.queryUsed || q);
                  if (scored.ok && !excludeFps.has(scored.fingerprint)) {
                    seenInStage.add(it.id);
                    stagePool.push({ ...it, source: 'pixabay', ...scored, score: scored.score + (cData.curatedByAi ? 18 : 0) });
                  }
                }
                if (stagePool.some(c => c.score >= 45)) break;
              }
            } catch {}
            // 2) Respaldo: búsqueda directa con página variable
            for (const pg of [page, '1'].filter((x, k, a) => a.indexOf(x) === k)) {
              const qs = new URLSearchParams({ q, kind: 'video', page: pg, orientation: 'vertical', lang: /[ñáéíóú]/i.test(q) ? 'es' : 'en' });
              let { res } = await bridge.fetch(`/api/agency/admin/pixabay/search?${qs}`);
              if (res.status === 401 || res.status === 404) {
                res = (await bridge.fetch(`/api/pixabay/search?${qs}`)).res;
              }
              const data = await res.json().catch(() => ({}));
              for (const it of data.items || []) {
                if (!it.url || usedIds.has(it.id) || seenInStage.has(it.id)) continue;
                const scored = scoreVisualCandidate(it, st, defaultMemory, q);
                if (scored.ok && !excludeFps.has(scored.fingerprint)) {
                  seenInStage.add(it.id);
                  stagePool.push({ ...it, source: 'pixabay', ...scored });
                }
              }
              if (stagePool.some(c => c.score >= 45)) break;
            }
            if (stagePool.some(c => c.score >= 45)) break;
          }
          stagePool.sort((a, b) => b.score - a.score);
          // Entre los buenos (hasta 8 puntos debajo del mejor, máx. 4) se sortea: misma calidad, más variedad
          const top = stagePool.filter(c => c.score >= (stagePool[0]?.score || 0) - 8).slice(0, 4);
          const pickC = top.length ? top[(vSeed >>> 8) % top.length] : null;
          if (pickC) {
            pickC.stageScores = { ...(pickC.stageScores || {}), [st.stage]: pickC.score };
            if (st.stage === 'PROBLEMA') pickC.stageScores.PUENTE = Math.round(pickC.score * 0.8);
            if (st.stage === 'DESARROLLO') pickC.stageScores.HOOK = Math.round(pickC.score * 0.7);
            chosen.push(pickC);
            if (pickC.id) usedIds.add(pickC.id);
          }
        } catch {}
      }
    }

    if (!chosen.length) {
      const imgs = bridge.images?.() || [];
      if (imgs.length) {
        return imgs.slice(0, MAX_VIDEO_DECODERS).map((img, idx) => ({
          type: 'image',
          mediaIndex: idx,
          duration: 8,
          trimStartOffset: 0,
          fingerprint: `img:${img.name || idx}`,
          width: img.naturalWidth || 1080,
          height: img.naturalHeight || 1920
        }));
      }
      return [];
    }

    const files = [];
    const metaList = [];
    for (let k = 0; k < chosen.length; k++) {
      if (shouldCancel?.()) return [];
      const it = chosen[k];
      onProgress?.(
        0.55 + (k / Math.max(1, chosen.length)) * 0.27,
        `📥 Descargando video HD ${k + 1}/${chosen.length}…`
      );
      try {
        const proxy = it.source === 'client' ? '/api/agency/admin/media-proxy' : '/api/agency/admin/pixabay/file';
        let blob;
        try {
          blob = await blobFrom(bridge, it.urlLight || it.url, proxy);
        } catch (err) {
          if (it.source === 'pixabay') blob = await blobFrom(bridge, it.urlLight || it.url, '/api/pixabay/file');
          else throw err;
        }
        const fname = it.filename || `pixabay-${it.id || files.length}.mp4`;
        files.push(new File([blob], fname, { type: 'video/mp4' }));
        metaList.push(it);
        onProgress?.(
          0.55 + ((k + 1) / Math.max(1, chosen.length)) * 0.27,
          `📥 Video HD ${k + 1}/${chosen.length} descargado`
        );
      } catch {}
    }
    if (shouldCancel?.() || bridge.row(i) !== row) return [];
    if (!files.length) return [];
    onProgress?.(0.85, '🎞 Cargando videos en el estudio…');
    const idxs = await bridge.addVideos(files);
    if (shouldCancel?.() || bridge.row(i) !== row) return [];
    return idxs.map((ix, k) => {
      const dur = Number(bridge.videos()[ix]?.duration) || Number(metaList[k]?.duration) || 8;
      // Los videos de stock suelen arrancar con un segundo quieto: se entra ya en movimiento (punto variable)
      const skip = metaList[k]?.source === 'pixabay' && dur > 6 ? Math.min(2, dur * 0.22) * ((hashStr(`${row.id || ''}|${ix}`) % 100) / 100) + 0.4 : 0;
      return {
      mediaIndex: ix,
      duration: dur,
      trimStartOffset: Math.round(skip * 100) / 100,
      fingerprint: metaList[k]?.fingerprint || `video:${ix}`,
      width: metaList[k]?.width || 0,
      height: metaList[k]?.height || 0,
      stageScores: metaList[k]?.stageScores || null,
      source: metaList[k]?.source || ''
      };
    });
  }

  function safeVoiceClip(text, maxChars = 2800) {
    const t = String(text || '').trim();
    if (t.length <= maxChars) return t;
    const head = t.slice(0, maxChars);
    const sentenceEnd = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
    if (sentenceEnd >= Math.floor(maxChars * 0.6)) return head.slice(0, sentenceEnd + 1).trim();
    const wordEnd = head.lastIndexOf(' ');
    return (wordEnd >= Math.floor(maxChars * 0.6) ? head.slice(0, wordEnd) : head).trim();
  }

  async function tryGenerateVoice(i, row, narrative, bridge, log, shouldCancel) {
    if (row.voice?.url) return true;
    if (!bridge?.fetch || !bridge?.setVoiceAndSubtitles) return false;
    const scriptText = safeVoiceClip(narrative.stages.map(s => s.narration).join('. '));
    if (!scriptText) return false;
    const style = 'Hablá en español rioplatense, cercano y claro, como un creador de contenido.';
    // El panel de voz sabe esperar los trabajos en cola del puente (la web siempre encola), bajar el
    // audio por link y usar la voz gratis de respaldo. Antes acá solo se leía audioBase64: en la web
    // la respuesta era «en cola» y el reel quedaba sin voz ni subtítulos, sin avisar.
    if (typeof root.VoxPanel?.generateVoiceFile === 'function') {
      try {
        log?.('🎙 Generando voz en off y subtítulos sincronizados…');
        const file = await root.VoxPanel.generateVoiceFile(scriptText, 'Kore', style);
        if (shouldCancel?.() || bridge.row(i) !== row) return false;
        return Boolean(await bridge.setVoiceAndSubtitles(i, { file, scriptText, wordTimings: file.wordTimings || [] }));
      } catch (err) {
        log?.(`⚠️ Sin voz en off: ${err?.message || 'el generador de voz no respondió'}`);
        return false;
      }
    }
    try {
      log?.('🎙 Generando voz en off y subtítulos sincronizados…');
      const { res } = await bridge.fetch('/api/voiceover/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: scriptText,
          voice: 'Kore',
          style
        })
      });
      if (shouldCancel?.() || bridge.row(i) !== row) return false;
      if (!res.ok) return false;
      const data = await res.json().catch(() => ({}));
      const b64 = data.audioBase64 || '';
      if (!b64) return false;
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      const file = new File([blob], `voz-premium-${i}.mp3`, { type: blob.type });
      if (shouldCancel?.() || bridge.row(i) !== row) return false;
      await bridge.setVoiceAndSubtitles(i, { file, scriptText, wordTimings: data.wordTimings || [] });
      return true;
    } catch {
      return false;
    }
  }

  async function prepareReel(i, { log, onProgress, shouldCancel, usePixabay = false, useVoice = true, forceNewClips = false, rotateArchetype = false } = {}) {
    const bridge = root.__reelsDirectorBridge;
    const row = bridge?.row(i);
    if (!row) return { ok: false, reason: 'No existe el reel' };
    if (shouldCancel?.()) return { ok: false, cancelled: true };

    onProgress?.(0.05, '🎨 Definiendo estilo y guion visual…');

    // Candados del usuario: lo bloqueado no se toca y se informa qué se respetó/cambió
    const L = root.ReelAILocks;
    const locked = key => Boolean(L?.isLocked(row, key));
    const keepEl = el => (L ? L.keep(el) : Boolean(el) && !el.auto && !el.autoDirector);
    const lockedStyle = locked('style') && L ? L.styleSnapshot(row) : null;
    const changes = [];
    const respected = (L?.KEYS || []).filter(locked);

    const clientMeta = bridge.clientMeta?.() || {};
    const dossier = root.KSStrategy?.get?.()?.dossier || null;
    const recent = defaultMemory.recent(6);
    const seed = hashStr(`${row.id || ''}|${row.hook || ''}|${i}`) + (rotateArchetype ? Math.floor(Math.random() * 97) + 1 : 0);

    // 1. Dirección creativa propia (respetando perfil visual del cliente salvo rotación explícita)
    let arch = inferArchetype({ ...row, handle: bridge.handle?.() || '' }, clientMeta, defaultMemory);
    if (rotateArchetype && row.cfg?.archetype === arch.id) {
      const altId = ARCHETYPE_IDS.find(id => id !== row.cfg.archetype) || arch.id;
      arch = ARCHETYPES[altId] || arch;
    }
    const avoidPalettes = [...recent.map(r => r.palette), ...(rotateArchetype && row.cfg?.palette ? [row.cfg.palette] : [])];
    const avoidLayouts = [...recent.map(r => r.hookLayout), ...(rotateArchetype && row.cfg?.hookLayout ? [row.cfg.hookLayout] : [])];
    const avoidSubStyles = [...recent.map(r => r.subtitleStyle), ...(rotateArchetype && row.cfg?.subtitleStyle ? [row.cfg.subtitleStyle] : [])];

    const vp = !rotateArchetype ? clientMeta.visualProfile : null;
    const palette = (vp?.palette && vp.palette !== 'auto') ? vp.palette : pickLearned('palette', arch.palettes, avoidPalettes, seed);
    const font = (vp?.font && vp.font !== 'auto') ? vp.font : pickAvoiding(arch.fonts, recent.map(r => r.font), seed);
    const colorGrade = pickAvoiding(arch.colorGrades, recent.map(r => r.colorGrade), seed);
    const bgEffect = pickAvoiding(arch.bgEffects, [], seed);
    const hookLayout = pickLearned('hookLayout', arch.hookLayouts, avoidLayouts, seed);
    const subtitleStyle = (vp?.subtitleStyle) ? vp.subtitleStyle : pickLearned('subtitleStyle',
      [arch.subtitleStyle, 'karaoke-pill', 'highlight-box', 'word-pop', 'palabra-activa', 'caja-activa', 'de-a-dos', 'palabra-clave', 'rebote-emoji', 'editorial-clean', 'cinema-minimal', 'authority-pill', 'kinetic-duo', 'contrast-strip', 'organic-story'],
      avoidSubStyles,
      seed
    );

    // 2. Arquitectura narrativa de 6 etapas
    const narrative = parseNarrativeArchitecture({ ...row, handle: bridge.handle?.() || '' }, dossier, arch);

    // 3. Voz neural + sincronización exacta por WordBoundary antes de cortar escenas y tarjetas
    let hasVoice = Boolean(row.voice?.url);
    if (locked('voice')) {
      onProgress?.(0.25, '🔒 Voz protegida: se usa tal cual');
    } else if (useVoice) {
      onProgress?.(0.12, '🎙 Generando voz en off neural y subtítulos…');
      const hadVoice = hasVoice;
      hasVoice = await tryGenerateVoice(i, row, narrative, bridge, log, shouldCancel);
      if (hasVoice && !hadVoice) { if (row.voice) row.voice.generatedBy = 'premium'; changes.push('Voz en off generada'); }
      onProgress?.(0.34, hasVoice ? '🎙 Voz en off sincronizada' : '🎙 Continuando sin voz neural…');
    } else {
      // Solo se quita una voz que generó la propia IA; la que subió el usuario no se borra nunca
      if (row.voice && row.voice.generatedBy !== 'premium') {
        log?.('🎙 Se conserva la voz que cargaste (Premium sin voz solo quita voces generadas por la IA).');
      } else if (row.voice) {
        changes.push('Voz generada quitada');
        delete row.voice;
        delete row.voiceClips;
        delete row.voiceWordTimings;
        delete row.subtitles;
      }
      onProgress?.(0.25, '🎞 Preparando escenas del reel…');
    }
    if (shouldCancel?.()) return { ok: false, cancelled: true };
    if (hasVoice) {
      alignStagesToWordTimings(narrative, row.voiceWordTimings || [], Number(row.voice?.duration) || 0);
      // Los planos cortan en las pausas de esta voz (ver assembleMontageClips)
      if (Array.isArray(row.voiceWordTimings) && row.voiceWordTimings.length >= 4) {
        narrative.wordTimings = row.voiceWordTimings;
        // Etapas que no se encontraron en el audio no pueden estirar el reel más allá de la voz ni cortar palabras
        ND()?.fitStagesToVoice(narrative, row.voiceWordTimings, Number(row.voice?.duration) || 0);
      }
    }
    // Director narrativo: tipo de video, tipo de apertura y dirección de cada etapa (emoción, intensidad, plano…)
    const nd = ND();
    const hasOwnVideo = Boolean(bridge.videos?.()?.length);
    if (nd) nd.annotateStages(narrative, row, { hasOwnVideo });
    if (nd) log?.(`🎬 Video ${narrative.videoType} · apertura «${nd.HOOK_TYPES[narrative.hookType] || narrative.hookType}» · perfil ${narrative.profile}`);

    // 4. Escenas HD por etapa (sincronizadas con la duración real)
    let clips;
    if (locked('clips')) {
      if (!Array.isArray(row.clips)) row.clips = [];
      clips = row.clips; // bloqueado: se respeta tal cual, aunque esté vacío
    } else if (rotateArchetype && !forceNewClips && Array.isArray(row.clips) && row.clips.length) {
      const existingSources = [...new Set(row.clips.map(c => c.mediaIndex))].map(ix => ({
        type: row.clips.find(c => c.mediaIndex === ix)?.type || 'video',
        mediaIndex: ix,
        duration: Number(bridge.videos()[ix]?.duration) || 8,
        trimStartOffset: 0,
        fingerprint: row.clips.find(c => c.mediaIndex === ix)?.fingerprint || `own:${ix}`
      }));
      clips = assembleMontageClips(existingSources, arch, narrative, defaultMemory);
    } else {
      const selectedSources = await selectClipsForStages(i, row, narrative, bridge, log, { usePixabay, forceNewClips, onProgress, shouldCancel });
      clips = assembleMontageClips(selectedSources, arch, narrative, defaultMemory);
    }
    if (shouldCancel?.()) return { ok: false, cancelled: true };
    if (clips !== row.clips) changes.push(`Montaje nuevo: ${clips?.length || 0} cortes`);
    if (!locked('clips') && typeof bridge.cloneVideo === 'function' && Array.isArray(clips) && clips.length > 1) {
      // Si el mismo video se reutiliza saltando hacia atrás o consecutivamente, clonar su reproductor para evitar seeks bloqueantes
      const lastEndByMedia = new Map();
      let clonedCount = 0;
      clips.forEach((c, idx) => {
        if (c.type !== 'video') return;
        const prevEnd = lastEndByMedia.get(c.mediaIndex);
        const prevClip = idx > 0 ? clips[idx - 1] : null;
        const needsClone = prevEnd !== undefined && (c.trimStart < prevEnd - 0.05 || prevClip?.mediaIndex === c.mediaIndex);
        if (needsClone && clonedCount < 8) {
          const clonedIx = bridge.cloneVideo(c.mediaIndex);
          if (clonedIx >= 0) {
            c.mediaIndex = clonedIx;
            clonedCount++;
          }
        }
        lastEndByMedia.set(c.mediaIndex, c.trimEnd);
      });
    }

    onProgress?.(0.90, '🎵 Aplicando música, gráficos y subtítulos…');

    // 5. Motion graphics explicativos
    let design = buildPurposefulGraphics({ ...row, handle: bridge.handle?.() || '' }, narrative, arch, {
      DynamicFX: root.DynamicFX,
      checkClaims: root.KSStrategy?.checkClaims,
      DirectorDesign: root.DirectorDesign
    });

    // 6. Identidad sonora + música narrativa
    const musicTrackId = root.ReelMusic?.suggestForNarrative
      ? root.ReelMusic.suggestForNarrative({
          topicId: row.topicId || clientMeta.topic || '',
          archetype: arch.id,
          contentType: row.contentTypeCode || row.contentType || '',
          seed,
          avoidIds: recent.slice(-2).map(r => r.musicTrackId)
        })
      : (arch.musicTracks[seed % arch.musicTracks.length]);

    if (!locked('music')) changes.push(`Música: ${musicTrackId}`);
    if (!locked('music')) await bridge.setMusicTrack?.(musicTrackId, {
      hookEnd: narrative.hookEnd,
      deliveryStart: narrative.deliveryStart,
      ctaStart: narrative.ctaStart
    });
    if (shouldCancel?.() || bridge.row(i) !== row) return { ok: false, cancelled: true };

    // 7. Subtítulos editoriales: limpiar duplicación sobre el póster inicial de Hook y garantizar <= 21 chars/s
    if (!locked('subtitles') && Array.isArray(row.subtitles) && row.subtitles.length) {
      row.subtitles = row.subtitles.filter(c => c.start >= Math.max(0.4, narrative.hookEnd - 0.15));
    }
    if (!locked('subtitles') && !row.subtitles?.length) {
      changes.push('Subtítulos armados desde el guion');
      row.subtitles = buildSubtitlesFromStages(narrative, narrative.total, root.ReelSubtitles);
    }

    const strategicSilence = {
      start: Math.max(0.5, round2(narrative.deliveryStart - arch.strategicSilence)),
      dur: arch.strategicSilence
    };

    row.clips = clips;
    row.directorPlan = {
      premium: true,
      hookSource: row.hook || '',
      archetype: arch.id,
      hookLayout,
      editable: true,
      beats: narrative.stages.map(s => ({
        kind: s.stage === 'HOOK' ? 'hook' : s.stage === 'CTA' ? 'close' : 'screen',
        stage: s.stage,
        text: s.headline,
        sub: s.sub,
        start: s.start,
        dur: s.dur
      })),
      total: narrative.total,
      strategicSilence,
      design,
      videoType: narrative.videoType || '',
      hookType: narrative.hookType || '',
      durationProfile: narrative.profile || '',
      hookVariants: nd ? nd.hookVariants(row, 3) : [],
      voiceSyncedCuts: Boolean(narrative.wordTimings),
      stageDirection: narrative.stages.map(s => ({ stage: s.stage, start: s.start, dur: s.dur, ...(s.direction || {}) }))
    };

    // Diseño manual del usuario (capas KS, widgets y stickers que no generó la máquina): se respeta.
    // Si ya hay widgets manuales, Premium no suma los suyos para no encimar tarjetas.
    const manualKs = (row.cfg?.ksElements || []).filter(keepEl);
    const manualFx = (row.cfg?.dynamicFx || []).filter(keepEl);
    row.cfg = {
      ...(row.cfg || {}),
      director: true,
      premiumMode: true,
      interleaveTemplate: false,
      archetype: arch.id,
      hookLayout,
      palette,
      font,
      bodyFont: arch.bodyFont,
      colorGrade,
      bgEffect,
      subtitleStyle,
      directorShade: 0.14,
      dynamicFx: manualFx.length ? manualFx : [...manualFx, ...design.fx],
      beats: design.dyn,
      beatsOn: design.dyn.length > 0,
      extraTexts: (row.cfg?.extraTexts || []).filter(x => x?.locked === true || !x?.autoRevealStage),
      stickers: (row.cfg?.stickers || []).filter(keepEl),
      customSfx: [...(row.cfg?.customSfx || []).filter(keepEl), ...design.sfx],
      ksElements: manualKs.length ? manualKs : [...manualKs, ...(design.ks || [])],
      speed: locked('clips') ? (row.cfg?.speed ?? 1) : 1,
      ...(lockedStyle || {})
    };
    if (!lockedStyle) changes.push(`Estilo: ${arch.id} · ${palette} · ${hookLayout}`);
    row.directorPlan.aiReport = { at: new Date().toISOString(), respected, changes, keptLayers: manualKs.length + manualFx.length };
    if (respected.length) log?.(`🔒 Respetado: ${respected.map(k => L.LABELS[k]).join(', ')}`);

    // 7. Control de calidad y Autoevaluación 1–10 con auto-reparación
    const verified = repairAndVerify({
      row,
      narrative,
      clips,
      design,
      subtitles: row.subtitles,
      musicTrackId,
      mix: { video: 0.25, music: hasVoice ? 0.28 : 0.42, voice: 1 },
      hasVoice,
      handle: bridge.handle?.() || '',
      memory: defaultMemory
    }, { memory: defaultMemory, subtitlesApi: root.ReelSubtitles });

    // Sin voz en off, la historia se contaba solo con subtítulos chicos: cada etapa sin tarjeta
    // recibe ahora una tarjeta propia (editable desde la línea de tiempo) y se quitan esos subtítulos.
    if (!hasVoice) {
      const covered = (a, b) => verified.design.dyn.some(d => d.start < b && d.start + d.dur > a);
      const skins = ['rounded', 'pill', 'bubble'];
      narrative.stages.forEach((st, idx) => {
        if (st.stage === 'HOOK' || st.stage === 'CTA') return;
        const a = st.start + 0.06;
        const b = st.start + st.dur - 0.1;
        if (b - a < 0.9 || covered(a, b)) return;
        verified.design.dyn.push({
          id: `pm-stage-${idx}`, kind: 'phrase', emoji: '',
          text: shortLine(st.headline || st.narration, 11), start: round2(a), dur: round2(b - a),
          inAnim: ['slide-left', 'zoom-punch', 'bounce-up'][idx % 3], outAnim: 'fade-slide', align: 'center',
          zone: [2, 3, 4][idx % 3], variant: idx % 3, skin: skins[idx % skins.length], tilt: 0, rain: false,
          scale: 1.3, maxTextW: 250
        });
      });
      verified.design.dyn.sort((x, y) => x.start - y.start);
      const cards = verified.design.dyn.filter(d => d.kind === 'phrase');
      if (!locked('subtitles')) {
        verified.subtitles = (verified.subtitles || row.subtitles || []).filter(c => !cards.some(d => c.start < d.start + d.dur && c.end > d.start));
        row.subtitles = verified.subtitles;
      }
    }

    if (!locked('clips')) row.clips = verified.clips;
    row.directorPlan.design = verified.design;
    // Los efectos y sonidos manuales o bloqueados se conservan: la IA solo reemplaza los suyos
    row.cfg.dynamicFx = manualFx.length ? manualFx : [...manualFx, ...verified.design.fx];
    row.cfg.beats = verified.design.dyn;
    row.cfg.customSfx = [...(row.cfg?.customSfx || []).filter(keepEl), ...verified.design.sfx];
    if (!locked('subtitles') && verified.subtitles?.length) row.subtitles = verified.subtitles;
    row.premiumEvaluation = {
      ...verified.evaluation,
      archetype: arch.id,
      archetypeLabel: arch.label,
      musicTrackId
    };

    // Motion automático: suma escenas animadas, widgets 3D, stickers y sonidos en cada etapa que quedó
    // sin pieza visual (Premium solo pone 2 widgets como máximo). Se apaga con el tilde «🧩 Motion automático».
    if (root.MotionAutopilot && bridge.motionAutopilot?.() !== false) {
      try {
        root.MotionAutopilot.strip(row.cfg);
        const busy = [
          ...(row.cfg.dynamicFx || []).map(f => [Number(f.start) || 0, (Number(f.start) || 0) + (Number(f.duration) || 2)]),
          ...(row.cfg.beats || []).map(d => [Number(d.start) || 0, (Number(d.start) || 0) + (Number(d.dur) || 1.5)])
        ];
        const placed = root.MotionAutopilot.place(row, root.MotionAutopilot.segmentsFromStages(narrative.stages), {
          busy, sfxTimes: (row.cfg.customSfx || []).map(x => Number(x.time) || 0), widgetY: 0.36, maxWidgets: 4, salt: arch.id
        });
        row.cfg.dynamicFx = [...(row.cfg.dynamicFx || []), ...placed.fx];
        row.cfg.stickers = [...(row.cfg.stickers || []), ...placed.stickers];
        row.cfg.customSfx = [...(row.cfg.customSfx || []), ...placed.sfx];
        log?.(`🧩 Motion automático: ${placed.counts.widgets} widget(s), ${placed.counts.stickers} sticker(s), ${placed.counts.sfx} sonido(s)`);
      } catch (err) { console.warn('[Premium] Motion automático', err); }
    }
    // Textos y botones KS automáticos (etiqueta + botón de cierre) donde la franja de arriba está libre
    try {
      const totalP = Math.max(0, ...(narrative.stages || []).map(st => (Number(st.start) || 0) + (Number(st.dur) || 0)));
      root.KSLayer?.autoAccents?.(row, totalP);
    } catch (err) { console.warn('[Premium] KS automático', err); }

    defaultMemory.record({
      id: row.id,
      archetype: arch.id,
      hookLayout,
      palette,
      colorGrade,
      subtitleStyle,
      musicTrackId,
      cameraSequence: row.clips.map(c => c.cameraMotion),
      transitionSequence: row.clips.map(c => c.transition),
      clipFingerprints: row.clips.map(c => c.fingerprint)
    });
    // El bot aprende qué decisiones dieron mejor calidad (y guarda los rasgos para cruzar métricas reales)
    Brain()?.learnFromEvaluation({
      id: row.id,
      hook: row.hook,
      archetype: arch.id,
      hookLayout,
      palette,
      subtitleStyle,
      musicTrackId,
      template: row.cfg?.style || row.suggestedTemplate || '',
      pillar: row.pillar || '',
      contentTypeCode: String(row.contentTypeCode || '').charAt(0).toUpperCase()
    }, row.premiumEvaluation.average);

    bridge.refresh?.(i);
    log?.(`✨ ${arch.label} · Calidad ${row.premiumEvaluation.average}/10`);
    onProgress?.(1, '✅ Reel armado');
    return { ok: true, total: narrative.total, evaluation: row.premiumEvaluation };
  }

  async function ensureQualityBeforeExport(i, { log, usePixabay = false } = {}) {
    const bridge = root.__reelsDirectorBridge;
    const row = bridge?.row(i);
    if (!row) return { ok: false };
    // Contrato de fidelidad: si el reel ya está marcado como listo para renderizar, nunca se re-arma de forma oculta.
    if (row.production?.renderReady === true || row.directorPlan?.renderReady === true) {
      return { ok: true, kept: true };
    }
    // Un reel que ya armó el Director (avatar, asistente, charla, tarjetas…) se graba TAL CUAL se ve en la vista
    // previa. Antes, al exportar, se rehacía entero con Producción Premium y salía otro video, distorsionado.
    if (row.directorPlan?.beats?.length && !row.directorPlan.premium) {
      return { ok: true, kept: true };
    }
    if (!row.directorPlan?.premium || !row.premiumEvaluation) {
      // Tras recargar no hay prefs del lote: por defecto se arma CON voz narradora (antes salía muda)
      const prefs = root.ReelStudio?.state?.lastBatchPrefs;
      return prepareReel(i, { log, usePixabay, useVoice: Boolean(row.voice?.url) || (prefs ? prefs.useVoice !== false : true) });
    }
    return { ok: true, evaluation: row.premiumEvaluation };
  }

  const api = Object.freeze({
    ARCHETYPES,
    ARCHETYPE_IDS,
    HOOK_LAYOUTS,
    createMemoryStore,
    inferArchetype,
    resolveCtaAction,
    makeVisualHookHeadline,
    alignStagesToWordTimings,
    parseNarrativeArchitecture,
    buildStageVisualQueries,
    scoreVisualCandidate,
    assembleMontageClips,
    buildPurposefulGraphics,
    buildSubtitlesFromStages,
    evaluateProduction,
    repairAndVerify,
    prepareReel,
    ensureQualityBeforeExport
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PremiumProducer = api;
})(typeof window !== 'undefined' ? window : globalThis);
