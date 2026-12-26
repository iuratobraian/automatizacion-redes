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
  const CURRICULUM_VERSION = 1;
  const brain = () => root.DirectorBrain;

  const AV_TX = ['zoom-in', 'circle-reveal', 'crossfade', 'slide-up', 'whip-pan', 'light-leak'];
  // Qué tan bien queda cada transición al ENTRAR el avatar (cara a cámara) o al pasar a un apoyo
  const TX_INTO_AVATAR = { 'zoom-in': 0.85, 'circle-reveal': 0.85, crossfade: 0.8, 'slide-up': 0.65, 'whip-pan': 0.4, 'light-leak': 0.45 };
  const TX_INTO_BROLL = { 'whip-pan': 0.85, 'slide-up': 0.8, 'light-leak': 0.75, 'zoom-in': 0.7, 'circle-reveal': 0.6, crossfade: 0.55 };
  const TEMPLATE_FOR = { mito: 'mito-vs-realidad', error: 'error-comun', pregunta: 'pregunta-directa', tip: 'tip-numerado',
    numero: 'hud-metrica', porcentaje: 'hud-metrica', comparacion: 'antes-y-despues', lista: 'checklist-3-pasos' };
  const TEMPLATES = ['tip-numerado', 'pregunta-directa', 'hud-metrica', 'checklist-3-pasos', 'error-comun', 'mito-vs-realidad', 'antes-y-despues'];

  // Frases de ejemplo por intención (en varios rubros) para el conocimiento base
  const EXAMPLES = [
    'Mito: necesitás mucho capital para empezar', 'Te dijeron que hay que publicar todos los días y no es verdad',
    'El error que más plata te hace perder', 'Nunca entres sin stop, es el riesgo más grande',
    'El 90% abandona en el primer mes', 'Subí 35% las ventas en dos semanas',
    '3 reglas que uso todos los días', 'Hice 120 clientes con este sistema',
    '¿Por qué siempre entrás tarde?', '¿Sabés cuánto arriesgás en cada operación?',
    'Tip clave: definí tu stop antes de entrar', 'Consejo: grabá en luz natural',
    'Plan, disciplina, paciencia', 'Proteína, descanso, constancia',
    'Operar por impulso vs operar con plan', 'Antes improvisaba, después tuve un sistema',
    'Lo que nadie te dice del apalancamiento', 'La clave está en la gestión de riesgo',
    'La constancia gana siempre', 'Esto cambia tu forma de trabajar'
  ];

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
          add('scene', id, { text, niche: 'general' }, rank == null ? 0.15 : rank === 0 ? 0.92 : rank === 1 ? 0.74 : 0.6);
        }
      }
    }
    // Plantillas: la que va con la intención de la frase
    for (const text of EXAMPLES) {
      const wish = intentsOf(text).map(it => TEMPLATE_FOR[it]).filter(Boolean);
      for (const id of TEMPLATES.filter(hasTemplate)) add('template', id, { text, niche: 'general', style: 'avatar' }, wish.includes(id) ? 0.88 : 0.3);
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

  return Object.freeze({ CURRICULUM_VERSION, pretrain, critique, snapshot, learnFromEdits });
});
