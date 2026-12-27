/* Pensamiento del Director: lo que hace que su red neuronal (director-brain.js) aprenda de verdad.
 *
 * 1. Conocimiento base (pretrain): antes del primer video, la red estudia el catálogo real de escenas 3D,
 *    plantillas y transiciones con frases de ejemplo de cada intención (mito, error, número, pregunta…).
 *    Así arranca sabiendo qué encaja con qué, en vez de en cero.
 * 2. Autocrítica (critique): cuando termina un plan, el Director revisa cada elección suya (¿la escena
 *    encaja con lo que dice la frase? ¿repitió transición? ¿la plantilla va con la idea?), se pone nota,
 *    aprende de eso y deja escritos sus «pensamientos» para mostrarlos en la AI Video Factory.
 * 3. Imitación (learnFromEdits): si cambiás una transición, una escena o una plantilla que eligió él,
 *    aprende que lo tuyo era mejor para ese contexto y la próxima vez lo elige solo.
 * Navegador: window.DirectorMind. Node (tests): module.exports.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DirectorMind = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  const CURRICULUM_VERSION = 5;
  const brain = () => root.DirectorBrain;

  // Perfiles de audio aprendidos de las referencias favoritas (-14.5 LUFS, sin pausas muertas >0.4s)
  const REFERENCE_SOUND_PROFILES = Object.freeze({
    dark_gold_data: { music: 'dark-pulse-finance', openingSfx: 'sub-drop', stepSfx: 'data-tick', transitionSfx: 'soft-whoosh-dark', twistSfx: 'stamp-slam', positiveSfx: 'check-crystal', riserSfx: 'riser-hit-dark', targetLufs: -14.5 },
    cinematic_story_dialogue: { music: 'cinema-tension-doc', openingSfx: 'deep-braam', stepSfx: 'sonar-ping', transitionSfx: 'soft-whoosh-dark', twistSfx: 'stamp-slam', positiveSfx: 'riser-hit-dark', riserSfx: 'riser-hit-dark', targetLufs: -14.6 },
    minimal_dark_infographic: { music: 'minimal-tech', openingSfx: 'sub-drop', stepSfx: 'data-tick', transitionSfx: 'soft-whoosh-dark', twistSfx: 'stamp-slam', positiveSfx: 'check-crystal', riserSfx: 'riser-hit-dark', targetLufs: -14.5 },
    paper_chart_guide: { music: 'corporativo-limpio', openingSfx: 'ui-click', stepSfx: 'data-tick', transitionSfx: 'soft-whoosh-dark', twistSfx: 'ui-click', positiveSfx: 'check-crystal', riserSfx: 'whoosh-fast', targetLufs: -14.5 },
    myth_stamp_cards: { music: 'suspenso-oscuro', openingSfx: 'sub-drop', stepSfx: 'card-flip', transitionSfx: 'soft-whoosh-dark', twistSfx: 'stamp-slam', positiveSfx: 'check-crystal', riserSfx: 'riser-hit-dark', targetLufs: -14.5 },
    live_flow_step: { music: 'minimal-tech', openingSfx: 'ui-click', stepSfx: 'notification', transitionSfx: 'soft-whoosh-dark', twistSfx: 'pop', positiveSfx: 'check-crystal', riserSfx: 'whoosh-fast', targetLufs: -14.5 },
    good_vs_bad_live: { music: 'corporativo-limpio', openingSfx: 'ui-click', stepSfx: 'pop', transitionSfx: 'soft-whoosh-dark', twistSfx: 'stamp-slam', positiveSfx: 'check-crystal', riserSfx: 'whoosh-fast', targetLufs: -14.5 }
  });

  function soundProfileFor(styleId = '', niche = '') {
    const s = String(styleId || '').toLowerCase();
    if (REFERENCE_SOUND_PROFILES[s]) return REFERENCE_SOUND_PROFILES[s];
    const n = String(niche || '').toLowerCase();
    if (/trading|cripto|propfirm|fondeo|forex|nasdaq|wyckoff/.test(n)) return REFERENCE_SOUND_PROFILES.dark_gold_data;
    if (/finanza|dinero|invers/.test(n)) return REFERENCE_SOUND_PROFILES.paper_chart_guide;
    return REFERENCE_SOUND_PROFILES.minimal_dark_infographic;
  }

  // Cuándo usar avatar hablado sin sonido bajo voz en off vs pantalla completa limpia (aprendido del usuario)
  const VISUAL_MODES = ['full_video', 'muted_avatar_pip', 'muted_avatar_split_side', 'muted_avatar_split_focus', 'spoken_avatar'];
  const VISUAL_MODE_FOR = {
    comparacion: 'muted_avatar_split_side',
    mito: 'muted_avatar_split_side',
    pregunta: 'muted_avatar_pip',
    tip: 'muted_avatar_pip',
    error: 'muted_avatar_split_focus',
    secreto: 'muted_avatar_split_focus',
    porcentaje: 'full_video',
    numero: 'full_video',
    lista: 'full_video',
    cta: 'spoken_avatar'
  };
  const AV_TX = ['zoom-in', 'circle-reveal', 'crossfade', 'slide-up', 'whip-pan', 'light-leak'];
  // Qué tan bien queda cada transición al ENTRAR el avatar (cara a cámara) o al pasar a un apoyo
  const TX_INTO_AVATAR = { 'zoom-in': 0.85, 'circle-reveal': 0.85, crossfade: 0.8, 'slide-up': 0.65, 'whip-pan': 0.4, 'light-leak': 0.45 };
  const TX_INTO_BROLL = { 'whip-pan': 0.85, 'slide-up': 0.8, 'light-leak': 0.75, 'zoom-in': 0.7, 'circle-reveal': 0.6, crossfade: 0.55 };
  const TEMPLATE_FOR = { mito: 'mito-vs-realidad', error: 'error-comun', pregunta: 'pregunta-directa', tip: 'tip-numerado',
    numero: 'hud-metrica', porcentaje: 'hud-metrica', comparacion: 'antes-y-despues', lista: 'checklist-3-pasos' };
  const TEMPLATES = ['tip-numerado', 'pregunta-directa', 'hud-metrica', 'checklist-3-pasos', 'error-comun', 'mito-vs-realidad', 'antes-y-despues'];

  // Frases de ejemplo por intención y por rubro para el conocimiento base
  const EXAMPLES = [
    // Mito / Creencia falsa
    'Mito: necesitás mucho capital para empezar en trading',
    'Te dijeron que hay que publicar todos los días y no es verdad',
    'Es falso que entrenar en ayunas queme más grasa',
    'Mito: para bajar de peso tenés que dejar los hidratos',
    // Error / Riesgo / Pérdida
    'El error que más plata te hace perder en el mercado',
    'Nunca entres sin stop, es el riesgo más grande',
    'El error de marketing que te cuesta clientes todas las semanas',
    'Evitá firmar un alquiler sin revisar estas cláusulas',
    'Por qué tu negocio vende bien pero siempre pierde margen',
    // Porcentaje / Estadística
    'El 90% abandona en el primer mes de trading',
    'Subí 35% las ventas en dos semanas con este ajuste',
    'Solo el 15% de tus seguidores ve un post sin gancho',
    'Reducí un 40% las consultas perdidas respondiendo rápido',
    // Números / Cantidades
    '3 reglas de gestión de riesgo que uso todos los días',
    'Hice 120 clientes con este sistema de marketing',
    '5 minutos de orden a la mañana cambian toda tu semana',
    '4 métricas que miro antes de lanzar cualquier campaña',
    // Preguntas
    '¿Por qué siempre entrás tarde al movimiento en trading?',
    '¿Sabés cuánto arriesgás en cada operación?',
    '¿Por qué tus reels tienen vistas pero no generan mensajes?',
    '¿Sentís que trabajás todo el día y no avanzás?',
    '¿Sabías qué te está frenando hoy para crecer?',
    // Tips / Consejos / Pasos
    'Tip clave: definí tu stop antes de entrar al gráfico',
    'Consejo: grabá en luz natural y con un solo tema por video',
    'Primero definí tu oferta, después armá el anuncio',
    'Paso práctico: revisá tu plan antes de abrir la plataforma',
    'El hábito que cambió mi mentalidad y mi disciplina diaria',
    // Listas
    'Plan, disciplina, paciencia',
    'Proteína, descanso, constancia',
    'Gancho, historia, llamado a la acción',
    'Capital, riesgo, ratio beneficio',
    // Comparaciones
    'Operar por impulso vs operar con plan',
    'Antes improvisaba en redes, después tuve un sistema',
    'Vender precio vs vender confianza en tu servicio',
    'Trabajar ocupado vs avanzar en lo importante',
    // Secretos / Claves
    'Lo que nadie te dice del apalancamiento en trading',
    'La clave está en la gestión de riesgo y el tamaño de lote',
    'El secreto de un buen gancho en los primeros 3 segundos',
    'Lo que nadie te cuenta sobre construir marca personal',
    // Llamados a la acción y general
    'Comentá PLAN y te mando la guía por mensaje',
    'Guardalo para revisar antes de tu próxima operación',
    'La constancia gana siempre cuando tenés un método',
    'Esto cambia tu forma de trabajar desde hoy',
    'Escuchá esto si sentís que te cuesta sostener el foco',
    // Pack entrenado desde referencias reales: trading, propfirms, liquidez, disciplina y decisiones
    'Nadie ve los días en que no operaste: eso también es disciplina',
    'Antes de abrir el gráfico escribí una sola regla y cumplila',
    'Tu cuenta de fondeo de 50.000 no es de 50.000: tu cuenta real es tu pérdida máxima',
    'Dividí tu pérdida máxima entre 20 para calcular el riesgo por operación',
    'Trailing drawdown: ibas ganando y te cerraron la cuenta en un retroceso',
    'Regla de consistencia: ganaste 3.000 y no podés cobrar por tu mejor día',
    'Liquidez institucional: la ballena acumula semanas mientras vos querés entrar hoy',
    'Canal bajista, pánico, rango y spring: cómo acumulan las instituciones en trading',
    'Buena decisión vs mala decisión: una ganancia puede esconder un error grave',
    'Una pérdida respetando tu plan sigue siendo una buena decisión en trading',
    '¿El trading es una estafa? Estas son las 3 mentiras más comunes sobre el trading',
    'Paso 1 escucha, paso 2 entiende, paso 3 agenda, paso 4 reporta',
    '66 días seguidos: tu cerebro se vuelve bueno en lo que repetís',
    // Pack Estética / Belleza / Skincare (karenisilva) + escenas 3D de Motion editorial
    'Mito: usar más sérum te da resultados más rápido en la piel',
    'Rutina de skincare de mañana vs rutina de noche en 3 pasos',
    'El 80% de las manchas en la piel se evitan con protector solar diario',
    '4 errores al limpiar tu rostro que arruinan tu barrera cutánea',
    'Hidratación, protección solar, constancia: la base de una piel luminosa',
    'Antes usaba cremas al azar, después armé una rutina estética simple',
    '¿Tu piel se siente tirante después de lavarla? Estás fallando en este paso',
    'Resultados de cabina facial en 28 días con seguimiento constante',
    'Paso 1 limpiador suave, paso 2 sérum hidratante, paso 3 protector solar',
    'Comparación real: operación impulsiva vs entrada con confirmación y plan'
  ];

  function nicheOfExample(text) {
    const s = String(text || '').toLowerCase();
    if (/trading|stop|apalancamiento|lote|mercado|gr[aá]fico|operaci[oó]n|capital|ratio|fondeo|drawdown|consistencia|liquidez|ballena|spring|wyckoff|estafa|propfirm/.test(s)) return 'trading';
    if (/marketing|reels?|seguidores|campa[ñn]a|anuncio|oferta|marca personal|gancho|publicar/.test(s)) return 'marketing';
    if (/skincare|piel|facial|s[eé]rum|cremas?|est[eé]tica|cabina|protector solar|manchas|barrera cut[aá]nea|limpiador/.test(s)) return 'estetica';
    if (/mentalidad|disciplina|frenando|avanz[aá]s|foco|h[aá]bito|constancia|motivaci/.test(s)) return 'coaching';
    return '';
  }

  const intentsOf = text => brain()?.intents?.(text) || ['general'];

  /* ---------- 1. Conocimiento base ---------- */

  /**
   * Preentrena la red con el catálogo real. deps (para tests): { sceneOptions(text), hasScene(id), hasTemplate(id) }.
   * Devuelve cuántos ejemplos estudió (0 si ya estaba hecho).
   */
  function pretrain(deps = {}, { force = false } = {}) {
    const B = brain();
    if (!B) return 0;
    if (!force && B.baseVersion() >= CURRICULUM_VERSION) return 0;
    const DD = root.DirectorDesign;
    const sceneOptions = deps.sceneOptions || DD?.sceneOptions;
    if (typeof sceneOptions !== 'function') return 0; // el catálogo no cargó: se reintenta después
    const hasScene = deps.hasScene || (id => Boolean(root.DynamicFX?.byId?.[id]));
    const hasTemplate = deps.hasTemplate || (id => Boolean(root.ReelPresets?.templateById?.[id]) || !root.ReelPresets);
    const examples = [];
    const add = (type, option, ctx, value) => examples.push([type, option, ctx, value]);

    // Escenas: las que el catálogo propone para la frase son buenas (más cuanto mejor rankeadas); las demás, no
    if (typeof sceneOptions === 'function') {
      const perText = EXAMPLES.map(text => ({ text, opts: sceneOptions(text).filter(o => hasScene(o.id)) }));
      const universe = [...new Set(perText.flatMap(p => p.opts.map(o => o.id)))];
      for (const { text, opts } of perText) {
        const good = new Map();
        for (const o of opts) if (!good.has(o.id) || o.rank < good.get(o.id)) good.set(o.id, o.rank); // el mejor rank
        for (const id of universe) {
          const rank = good.get(id);
          const score = rank == null ? 0.15 : rank === 0 ? 0.92 : rank === 1 ? 0.74 : 0.6;
          add('scene', id, { text, niche: 'general' }, score);
          const specNiche = nicheOfExample(text);
          if (specNiche) add('scene', id, { text, niche: specNiche }, score);
        }
      }
    }
    // Plantillas: la que va con la intención de la frase
    for (const text of EXAMPLES) {
      const wish = intentsOf(text).map(it => TEMPLATE_FOR[it]).filter(Boolean);
      const specNiche = nicheOfExample(text);
      for (const id of TEMPLATES.filter(hasTemplate)) {
        const val = wish.includes(id) ? 0.88 : 0.3;
        add('template', id, { text, niche: 'general', style: 'avatar' }, val);
        if (specNiche) add('template', id, { text, niche: specNiche, style: 'avatar' }, val);
      }
    }
    // Transiciones: suaves al entrar el avatar, con energía al pasar a un apoyo, nunca la misma dos veces seguidas
    for (const kind of ['avatar', 'apoyo']) {
      const table = kind === 'avatar' ? TX_INTO_AVATAR : TX_INTO_BROLL;
      for (const position of [0.1, 0.5, 0.9]) {
        for (const prev of ['', ...AV_TX]) {
          for (const id of AV_TX) {
            let v = table[id] + (position > 0.8 && id === 'crossfade' ? 0.08 : 0);
            if (prev && prev === id) v = 0.1;
            add('transition', id, { text: kind, style: 'avatar', niche: 'general', position, prev }, Math.min(0.95, v));
          }
        }
      }
    }
    // Modo visual (avatar sin sonido moderado vs apoyo editorial limpio a pantalla completa)
    for (const text of EXAMPLES) {
      const its = intentsOf(text);
      const preferred = its.map(it => VISUAL_MODE_FOR[it]).filter(Boolean);
      const specNiche = nicheOfExample(text);
      for (const vm of VISUAL_MODES) {
        const isPref = preferred.includes(vm);
        const val = isPref ? 0.90 : (vm === 'full_video' ? 0.65 : 0.28);
        add('visual_mode', vm, { text, niche: 'general', style: 'editorial' }, val);
        if (specNiche) add('visual_mode', vm, { text, niche: specNiche, style: 'editorial' }, val);
      }
    }
    // Varias pasadas en orden mezclado (siempre el mismo, para que sea reproducible)
    let seed = 11;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let epoch = 0; epoch < 12; epoch++) {
      const order = examples.map((e, k) => [rand(), k]).sort((a, b) => a[0] - b[0]);
      for (const [, k] of order) { const [t, o, c, v] = examples[k]; B.teach(t, o, c, v, { source: 'base', persist: false, count: epoch === 0 }); }
    }
    // Sin el catálogo de escenas todavía no se da por estudiado: se reintenta cuando cargue
    if (examples.some(e => e[0] === 'scene')) B.baseVersion(CURRICULUM_VERSION); else B.flush();
    return examples.length;
  }

  /* ---------- 2. Autocrítica ---------- */

  const QC_PENALTIES = {
    'hook-saludo': { pen: 0.15, msg: 'El gancho arranca con saludo: conviene abrir directo con el problema o la promesa.' },
    'hook-largo': { pen: 0.12, msg: 'El gancho es demasiado largo para los primeros segundos: conviene acortarlo.' },
    'guion-repetitivo': { pen: 0.15, msg: 'El guion repite ideas entre bloques: mejor aportar un dato nuevo en cada tramo.' },
    'cta-sin-interaccion': { pen: 0.15, msg: 'El CTA no incluye disparador de interacción (palabra clave, pregunta o acción concreta).' },
    'avatar-cara-tapada': { pen: 0.2, msg: 'Un elemento en pantalla tapa la cara del avatar: conviene moverlo a una zona segura.' },
    'avatar-tramo-largo': { pen: 0.12, msg: 'Un tramo del avatar dura demasiado sin corte ni apoyo visual.' },
    'avatar-subtitulo-ilegible': { pen: 0.1, msg: 'Hay subtítulos demasiado rápidos o largos para leerse cómodamente sobre el avatar.' },
    'avatar-subtitulo-invalido': { pen: 0.1, msg: 'Hay subtítulos con tiempos inválidos en el tramo del avatar.' }
  };

  const hasVal = v => {
    if (v == null || v === false) return false;
    if (typeof v === 'string') return v.trim().length > 0;
    if (typeof v === 'object') return Object.values(v).some(hasVal);
    return true;
  };

  /**
   * El Director revisa su propio plan: nota por elección (entrena la red) y pensamientos en palabras.
   * deps: { sceneOptions, evaluateScript } para tests. Devuelve { score (0..1), thoughts: [texto] }.
   */
  function critique(row, reel, deps = {}) {
    const B = brain();
    const thoughts = [];
    if (!B || !row) return { score: 0, thoughts };
    const sceneOptions = deps.sceneOptions || root.DirectorDesign?.sceneOptions;
    const decisions = B.decisionsFor(reel);
    const notes = [];
    const note = (type, option, value, thought) => {
      notes.push(value);
      B.rewardChoice(reel, type, option, value, { source: 'self' });
      if (thought) thoughts.push(thought);
    };
    const short = t => `«${String(t || '').slice(0, 40)}${String(t || '').length > 40 ? '…' : ''}»`;
    for (const d of decisions) {
      const text = d.why?.text || '';
      if (d.type === 'scene' && typeof sceneOptions === 'function') {
        const hit = sceneOptions(text).find(o => o.id === d.option);
        if (!hit) note('scene', d.option, 0.25, `Puse ${d.option} en ${short(text)} pero no encaja con lo que dice: la próxima elijo otra.`);
        else note('scene', d.option, hit.rank === 0 ? 0.9 : 0.72, hit.rank === 0 ? `${d.option} en ${short(text)}: encaja justo con la idea.` : '');
      } else if (d.type === 'template') {
        const wish = intentsOf(text).map(it => TEMPLATE_FOR[it]).filter(Boolean);
        const good = !wish.length || wish.includes(d.option);
        note('template', d.option, good ? 0.85 : 0.45, good ? '' : `La plantilla ${d.option} para ${short(text)} no es la ideal (mejor: ${wish[0]}).`);
      }
    }
    // Transiciones: mirar la secuencia real del video
    const clips = Array.isArray(row.clips) ? row.clips : [];
    let repeats = 0;
    clips.forEach((c, k) => {
      if (!k || !c?.transition || c.transition === 'none') return;
      const same = clips[k - 1]?.transition === c.transition;
      if (same) repeats++;
      const table = c.avatar ? TX_INTO_AVATAR : TX_INTO_BROLL;
      note('transition', c.transition, same ? 0.15 : (table[c.transition] ?? 0.6), '');
    });
    if (repeats) thoughts.push(`Repetí la misma transición ${repeats} vez/veces seguidas: queda monótono, voy a variar.`);
    // Ritmo y estructura del video
    const plan = row.directorPlan || {};
    const beats = Array.isArray(plan.beats) ? plan.beats : [];
    const total = Number(plan.total) || beats.reduce((m, b) => Math.max(m, (+b.start || 0) + (+b.dur || 0)), 0);
    const len = row.cfg?.reelLength === 'largo' ? 'largo' : 'corto';
    const range = len === 'largo' ? [40, 80] : [15, 38];
    let structure = 1;
    if (total && (total < range[0] || total > range[1])) { structure -= 0.25; thoughts.push(`Dura ${total.toFixed(0)} s y el reel ${len} debería ir entre ${range[0]} y ${range[1]} s.`); }
    const longAvatar = beats.filter(b => b.kind === 'avatar' && b.dur > 5).length;
    if (longAvatar) { structure -= 0.15; thoughts.push(`${longAvatar} tramo(s) del avatar pasan los 5 s: conviene cortar antes para mantener la atención.`); }
    if (beats.length && !beats.some(b => b.kind === 'cta')) { structure -= 0.2; thoughts.push('No tiene pantalla de cierre con CTA: el video termina cortado.'); }
    const kinds = new Set(beats.map(b => b.kind));
    if (beats.length && kinds.size >= 3) thoughts.push(`Ritmo variado: ${[...kinds].join(' → ')}.`);
    const hookWords = String(row.hook || '').split(/\s+/).filter(Boolean).length;
    if (hookWords > 16) { structure -= 0.1; thoughts.push(`El gancho tiene ${hookWords} palabras: en los primeros 2 s se lee mejor con 12 o menos.`); }
    // 1. Repetición de clips de apoyo (B-roll) dentro del mismo reel
    const nonAvatar = clips.filter(c => c && !c.avatar && c.mediaIndex != null);
    const brollRepeats = nonAvatar.length - new Set(nonAvatar.map(c => `${c.type || 'video'}:${c.mediaIndex}`)).size;
    if (brollRepeats > 0) {
      structure -= Math.min(0.25, brollRepeats * 0.1);
      thoughts.push(`Repetí ${brollRepeats} clip(s) de apoyo en el mismo reel: cada video o imagen debe mostrarse una sola vez.`);
    }
    // 1b. Control de fatiga del avatar sin sonido: máx. ~40% de los bloques y nunca repetir el mismo clip
    const mutedOvClips = nonAvatar.filter(c => c.overlayMedia?.role === 'silent-avatar' && c.overlayMedia?.mediaIndex != null);
    const mutedUnique = new Set(mutedOvClips.map(c => c.overlayMedia.mediaIndex)).size;
    if (mutedOvClips.length > mutedUnique) {
      structure -= 0.18;
      thoughts.push('Repetí el mismo video del avatar en silencio dentro del reel: conviene alternar con distintos clips hablados sin sonido.');
    }
    if (nonAvatar.length >= 3 && mutedOvClips.length / nonAvatar.length > 0.45) {
      structure -= 0.15;
      thoughts.push('El avatar en silencio aparece demasiadas veces: conviene dejar más respiro con videos de apoyo y placas limpias.');
    }
    // 2. Cobertura de escenas 3D en tramos de apoyo
    const brollBlocks = new Set(beats.filter(b => b.kind === 'broll').map(b => b.block ?? b.start)).size;
    const fxCount = (row.cfg?.dynamicFx || []).length;
    if (brollBlocks >= 4 && fxCount < 3) {
      structure -= 0.15;
      thoughts.push('Faltan escenas 3D en los tramos de apoyo: conviene cubrir cada bloque con un recurso visual distinto.');
    }
    // 3. Fuga de indicación de guion («Mostrando cómo…») en títulos en pantalla
    if (beats.some(b => /^(?:mostrando|explicando)\s+c[oó]mo\b/i.test(String(b?.text || '').trim()))) {
      structure -= 0.12;
      thoughts.push('Quedó una indicación de guion («Mostrando cómo…») como título en pantalla: conviene limpiarla.');
    }
    // Señales reales de QC editorial y de avatar (row.qcReport y ReelQC.evaluateScript si existe)
    const evalFn = typeof deps.evaluateScript === 'function'
      ? deps.evaluateScript
      : (typeof root.ReelQC?.evaluateScript === 'function' ? root.ReelQC.evaluateScript : null);
    const qcIssuesRaw = [];
    if (Array.isArray(row.qcReport?.issues)) qcIssuesRaw.push(...row.qcReport.issues);
    if (evalFn) {
      try {
        const extra = evalFn(row);
        const list = Array.isArray(extra) ? extra : (Array.isArray(extra?.issues) ? extra.issues : []);
        qcIssuesRaw.push(...list);
      } catch (_) {}
    }
    const seenCodes = new Set();
    for (const iss of qcIssuesRaw) {
      const code = iss?.code;
      if (!code || !QC_PENALTIES[code] || seenCodes.has(code)) continue;
      seenCodes.add(code);
      const spec = QC_PENALTIES[code];
      structure -= spec.pen;
      thoughts.push(iss.message ? String(iss.message) : spec.msg);
    }
    // Verificar disparador de interacción en cierre/CTA cuando no lo reportó ya el QC
    const hasCtaBeat = beats.some(b => b.kind === 'cta' || b.kind === 'close');
    const hasInteraction = hasVal(plan.interaction) || hasVal(row.interaction) || hasVal(row.question) || hasVal(row.commentKeyword)
      || /comenta|comentá|escribi|escribí|decime|guarda|guardá|comparti|compartí|manda|mandá|dm|link|\?|¿/i.test(String(row.cta || ''));
    if (hasCtaBeat && !hasInteraction && !seenCodes.has('cta-sin-interaccion')) {
      structure -= 0.15;
      thoughts.push('El cierre/CTA no tiene disparador de interacción (pregunta, palabra clave o acción concreta).');
    }
    // Verificar repetición de escenas 3D Motion editoriales (cada escena debe aportar un recurso visual distinto)
    const autoFxModels = (row.cfg?.dynamicFx || []).filter(f => f && (f.auto || f.editorialMotion) && f.modelId).map(f => f.modelId);
    if (autoFxModels.length >= 2 && new Set(autoFxModels).size < autoFxModels.length) {
      structure -= 0.14;
      thoughts.push('Repetí la misma escena 3D de Motion dos veces: conviene alternar gráficos distintos (comparación, pasos, métrica, mito).');
    }
    const choiceAvg = notes.length ? notes.reduce((a, b) => a + b, 0) / notes.length : 0.6;
    const rawScore = Math.max(0, Math.min(1, choiceAvg * 0.6 + Math.max(0, structure) * 0.4));
    const premRaw = row.premiumEvaluation?.average;
    const premAvg = Number(premRaw);
    const hasPrem = premRaw != null && Number.isFinite(premAvg);
    const score = hasPrem
      ? Math.max(0, Math.min(1, rawScore * 0.7 + Math.max(0, Math.min(1, premAvg / 10)) * 0.3))
      : rawScore;
    if (hasPrem) thoughts.unshift(`Evaluación editorial: ${premAvg.toFixed(1)}/10.`);
    thoughts.unshift(`Me pongo ${Math.round(score * 100)}/100 en este plan (${decisions.length} decisión(es) revisadas).`);
    return { score, thoughts: thoughts.slice(0, 8) };
  }

  /* ---------- 3. Imitación: aprender de tus correcciones ---------- */

  /** Foto de lo que eligió el Director, para comparar después con lo que dejaste vos. */
  function snapshot(row) {
    if (!row) return null;
    const fx = (row.cfg?.dynamicFx || []).filter(f => f && (f.autoDirector || f.auto) && f.modelId);
    return {
      tx: (row.clips || []).map(c => c?.transition || 'none'),
      avatar: (row.clips || []).map(c => Boolean(c?.avatar)),
      fx: fx.map(f => ({ id: f.id, model: f.modelId, start: Number(f.start) || 0 })),
      tpl: (row.cfg?.templateSegments || []).filter(sg => sg?.enabled && sg.styleId).map(sg => ({ id: sg.id, style: sg.styleId }))
    };
  }

  const beatText = (row, t) => {
    const b = (row.directorPlan?.beats || []).find(x => t >= (+x.start || 0) - 0.05 && t < (+x.start || 0) + (+x.dur || 0));
    return b?.text || b?.templateText || '';
  };

  /**
   * Compara la foto del Director con el reel actual. Lo que cambiaste vos: lo suyo baja, lo tuyo sube.
   * Devuelve las lecciones aprendidas (texto) y actualiza la foto para no contar dos veces lo mismo.
   */
  function learnFromEdits(row, niche = 'general') {
    const B = brain();
    const snap = row?.__dirSnapshot;
    if (!B || !snap) return [];
    const lessons = [];
    const now = snapshot(row);
    // Se juntan los ejemplos y se estudian intercalados (lo tuyo y lo suyo a la vez), así uno no tapa al otro
    const queue = [];
    const teach = (type, option, ctx, v) => queue.push([type, option, { niche, ...ctx }, v]);
    if (now.tx.length === snap.tx.length) {
      now.tx.forEach((tx, k) => {
        const before = snap.tx[k];
        if (!k || tx === before) return;
        if (now.avatar[k] !== snap.avatar[k]) return; // ese clip ya no es el mismo: no hay con qué comparar
        const ctx = { style: 'avatar', text: now.avatar[k] ? 'avatar' : 'apoyo', position: k / now.tx.length, prev: now.tx[k - 1] };
        const ctxBefore = { ...ctx, prev: snap.tx[k - 1] };
        if (before && before !== 'none') teach('transition', before, ctxBefore, 0.1);
        if (tx && tx !== 'none') { teach('transition', tx, ctx, 0.95); lessons.push(`preferís «${tx}» en vez de «${before}» ${now.avatar[k] ? 'al volver al avatar' : 'al pasar al apoyo'}`); }
      });
    }
    const nowFx = new Map(now.fx.map(f => [f.id, f]));
    for (const f of snap.fx) {
      const cur = nowFx.get(f.id);
      const text = beatText(row, f.start);
      if (!cur) { teach('scene', f.model, { text }, 0.1); lessons.push(`sacaste la escena ${f.model} de ${text ? `«${text.slice(0, 30)}»` : 'un tramo'}`); }
      else if (cur.model !== f.model) { teach('scene', f.model, { text }, 0.1); teach('scene', cur.model, { text }, 0.95); lessons.push(`cambiaste ${f.model} por ${cur.model}`); }
    }
    // Escenas que agregaste vos a mano
    const snapIds = new Set(snap.fx.map(f => f.id));
    for (const f of (row.cfg?.dynamicFx || [])) {
      if (!f?.modelId || f.autoDirector || f.auto || snapIds.has(f.id)) continue;
      const text = beatText(row, Number(f.start) || 0);
      if (text) { teach('scene', f.modelId, { text }, 0.95); lessons.push(`agregaste ${f.modelId} en «${text.slice(0, 30)}»`); }
    }
    const nowTpl = new Map(now.tpl.map(t => [t.id, t.style]));
    for (const t of snap.tpl) {
      const cur = nowTpl.get(t.id);
      const text = (row.cfg?.templateSegments || []).find(sg => sg.id === t.id)?.hook || '';
      if (!cur) { teach('template', t.style, { text, style: 'avatar' }, 0.15); lessons.push(`quitaste la plantilla ${t.style}`); }
      else if (cur !== t.style) { teach('template', t.style, { text, style: 'avatar' }, 0.1); teach('template', cur, { text, style: 'avatar' }, 0.95); lessons.push(`cambiaste la plantilla ${t.style} por ${cur}`); }
    }
    for (let e = 0; e < 4; e++) queue.forEach(([t, o, c, v], k) => B.teach(t, o, c, v, { source: 'edits', persist: false, count: e === 0 }));
    row.__dirSnapshot = now;
    if (lessons.length) {
      B.flush(); // guarda lo aprendido
      root.__directorLessons = [...lessons.map(l => `Aprendí que ${l}.`), ...(root.__directorLessons || [])].slice(0, 12);
    }
    return lessons;
  }

  /* ---------- 4. Mentor IA en tiempo real (acompaña al Director y entrena su red) ---------- */
  const aiPending = new WeakSet();

  async function critiqueWithAI(row, plan, { niche = 'general', onUpdate, force = false } = {}) {
    if (!row || !plan || typeof fetch !== 'function') return null;
    if (typeof window === 'undefined') return null; // solo en el navegador de Fábrica de Reels
    if (!force && (plan.aiMentor || aiPending.has(plan))) return plan.aiMentor || null;
    aiPending.add(plan);
    try {
      const B = brain();
      const idx = Math.max(0, root.ReelStudio?.state?.rows?.indexOf(row) ?? 0);
      const rKey = row.__brainKey || B?.reelKey?.(row, idx);
      const decisions = (rKey && B?.decisionsFor?.(rKey)) || [];
      const payload = {
        hook: String(row.hook || '').slice(0, 220),
        niche,
        videoType: plan.videoType || plan.style || '',
        localScore: Math.round((Number(plan.brainScore) || 0) * 100) || null,
        localThoughts: Array.isArray(plan.thoughts) ? plan.thoughts.slice(0, 6) : [],
        beats: (Array.isArray(plan.beats) ? plan.beats : []).slice(0, 10).map(b => ({
          role: b.stage || b.role || b.kind || '',
          text: String(b.text || b.templateText || '').slice(0, 140)
        })),
        decisions: decisions.slice(0, 8).map(d => ({
          type: d.type,
          option: d.option,
          text: String(d.why?.text || '').slice(0, 80)
        }))
      };
      const reqInit = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      };
      const localFetch = root.__reelsLocalApiFetch;
      const res = typeof localFetch === 'function'
        ? (await localFetch('/api/director/ai-critique', reqInit)).res
        : await fetch('/api/director/ai-critique', reqInit);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data.critique) return null;
      const c = data.critique;
      plan.aiMentor = {
        at: new Date().toISOString(),
        model: data.model || '',
        score: Number.isFinite(Number(c.score)) ? Math.max(0, Math.min(100, Math.round(Number(c.score)))) : null,
        verdict: String(c.verdict || '').slice(0, 220),
        strengths: Array.isArray(c.strengths) ? c.strengths.map(s => String(s).slice(0, 140)).slice(0, 3) : [],
        improvements: Array.isArray(c.improvements) ? c.improvements.map(s => String(s).slice(0, 160)).slice(0, 3) : [],
        hookSuggestion: String(c.hookSuggestion || '').slice(0, 180)
      };
      if (plan.aiMentor.verdict) {
        const line = `Mentor IA (${plan.aiMentor.score ?? '—'}/100): ${plan.aiMentor.verdict}`;
        plan.thoughts = [line, ...(plan.thoughts || []).filter(t => !String(t).startsWith('Mentor IA ('))].slice(0, 9);
      }
      // Enseñar a la red neuronal del Director a partir del feedback del Mentor IA
      if (B && Array.isArray(c.decisionFeedback) && c.decisionFeedback.length) {
        const lessons = [];
        for (const df of c.decisionFeedback.slice(0, 6)) {
          if (!df || !['scene', 'template', 'transition'].includes(df.type) || !df.option) continue;
          const match = decisions.find(d => d.type === df.type && d.option === df.option);
          const ctxText = match?.why?.text || payload.hook;
          B.teach(df.type, df.option, { niche, text: ctxText }, df.good ? 0.9 : 0.2, { source: 'ai-mentor', persist: false });
          if (df.reason) lessons.push(`${df.good ? 'confirmé' : 'ajusté'} ${df.option}: ${String(df.reason).slice(0, 80)}`);
        }
        B.flush?.();
        if (lessons.length) {
          root.__directorLessons = [...lessons.map(l => `Mentor IA: ${l}`), ...(root.__directorLessons || [])].slice(0, 12);
        }
      }
      if (typeof onUpdate === 'function') onUpdate(plan.aiMentor);
      return plan.aiMentor;
    } catch (_) {
      return null;
    } finally {
      aiPending.delete(plan);
    }
  }

  // En el navegador: el conocimiento base se carga solo, cuando ya están el catálogo de escenas y las plantillas
  if (typeof document !== 'undefined') {
    // Espera a que estén el catálogo de escenas y las plantillas (scripts que cargan después); reintenta unas veces
    let tries = 0;
    const boot = () => setTimeout(() => {
      if (!root.DirectorDesign?.sceneOptions || !root.DynamicFX?.byId) { if (++tries < 10) boot(); return; }
      try { pretrain(); } catch (_) {}
    }, 1200);
    if (document.readyState === 'complete') boot(); else root.addEventListener('load', boot, { once: true });
  }

  return Object.freeze({ CURRICULUM_VERSION, REFERENCE_SOUND_PROFILES, soundProfileFor, pretrain, critique, critiqueWithAI, snapshot, learnFromEdits });
});
