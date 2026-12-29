/* director-head.js — Cabeza única del Director de la Fábrica de Reels.
 * ──────────────────────────────────────────────────────────────────────────────
 * Concentra en un solo punto de mando a todos los especialistas internos de la Fábrica:
 *   - Guion y estructura (narrative-director.js)
 *   - Edición y armado visual (reel-director.js)
 *   - Avatar/Clon + asistente con voz (assistant-director.js)
 *   - Arte y tarjetas en pantalla (director-design.js)
 *   - Aprendizaje automático (director-brain.js y reel-brain.js)
 *   - Autocrítica del plan (director-mind.js)
 *   - Control de calidad (video-qc.js)
 *
 * Navegador: window.DirectorHead
 * Node (tests): module.exports
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DirectorHead = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const get = name => {
    try { return root && root[name] ? root[name] : null; } catch { return null; }
  };

  function ensureLearningReady() {
    const mind = get('DirectorMind');
    const brain = get('DirectorBrain');
    try {
      if (mind && typeof mind.ensureBase === 'function') mind.ensureBase();
    } catch {}
    return Boolean(brain);
  }

  /** Estado claro y en español de cada especialista bajo el mando del Director. */
  function status() {
    const specialists = [
      { id: 'narrative', name: 'Guion y estructura', ready: Boolean(get('NarrativeDirector')) },
      { id: 'visual', name: 'Edición y pantalla', ready: Boolean(get('ReelDirector')) },
      { id: 'assistant', name: 'Avatar y asistente con voz', ready: Boolean(get('AssistantDirector')) },
      { id: 'design', name: 'Arte y tarjetas', ready: Boolean(get('DirectorDesign')) },
      { id: 'brain', name: 'Aprendizaje automático', ready: Boolean(get('DirectorBrain') || get('ReelBrain')) },
      { id: 'mind', name: 'Autocrítica del plan', ready: Boolean(get('DirectorMind')) },
      { id: 'qc', name: 'Control de calidad', ready: Boolean(get('VideoQC') || get('ReelQC')) }
    ];
    const readyCount = specialists.filter(s => s.ready).length;
    return {
      head: 'DirectorHead',
      version: 1,
      readyCount,
      total: specialists.length,
      allReady: readyCount === specialists.length,
      specialists,
      summary: readyCount === specialists.length
        ? 'Todo el equipo del Director está activo y coordinado bajo una sola dirección.'
        : `El Director coordina ${readyCount} de ${specialists.length} especialistas activos.`
    };
  }

  /** ¿El Director está encendido para esta pieza? */
  function isOn(row) {
    const rd = get('ReelDirector');
    if (rd && typeof rd.isOn === 'function') return Boolean(rd.isOn(row));
    return Boolean(row?.cfg?.director);
  }

  /** Resumen unificado del aprendizaje de los cerebros locales. */
  function summary() {
    const dBrain = get('DirectorBrain');
    if (dBrain && typeof dBrain.unifiedSummary === 'function') {
      try { return dBrain.unifiedSummary(); } catch {}
    }
    return status();
  }

  /** Plan único: coordina narrativa, armado visual y autocrítica. */
  function plan(row, index = 0, opts = {}) {
    ensureLearningReady();
    const nd = get('NarrativeDirector');
    const rd = get('ReelDirector');

    let narrative = null;
    if (nd && typeof nd.buildNarrativePlan === 'function') {
      try { narrative = nd.buildNarrativePlan(row, opts); } catch {}
    }

    let visual = null;
    if (rd && typeof rd.planFor === 'function') {
      try { visual = rd.planFor(row, index); } catch {}
    }

    return {
      head: 'DirectorHead',
      version: 1,
      active: isOn(row),
      style: String(row?.cfg?.directorStyle || visual?.style || 'auto'),
      narrative,
      visual,
      learningReady: Boolean(get('DirectorBrain') || get('ReelBrain')),
      qcAvailable: Boolean(get('VideoQC') || get('ReelQC'))
    };
  }

  /**
   * Arma un reel pasando por una sola cabeza: si el Director está activo usa ReelDirector
   * (que a su vez coordina Asistente, Avatar, Arte y Premium si corresponde); si no, Premium.
   */
  async function prepare(index = 0, { viaDirector = true, directorOpts = {}, premiumOpts = {} } = {}) {
    ensureLearningReady();
    const rd = get('ReelDirector');
    const pp = get('PremiumProducer');

    if (viaDirector && rd && typeof rd.prepare === 'function') {
      return rd.prepare(index, directorOpts);
    }
    if (pp && typeof pp.prepareReel === 'function') {
      return pp.prepareReel(index, premiumOpts);
    }
    return { ok: false, error: 'El editor principal del Director no está cargado.' };
  }

  /** Dibuja el cuadro actual delegando al editor visual principal. */
  function draw(ctx, row, t, W, H, opts = {}) {
    const rd = get('ReelDirector');
    if (!rd || typeof rd.draw !== 'function') return false;
    return rd.draw(ctx, row, t, W, H, opts);
  }

  /* ---------- Autocorrección en vivo: lo que la autocrítica detecta y se puede arreglar sin rehacer el reel ---------- */
  const STAGE_RE = /^(?:mostrando|explicando)\s+c[oó]mo\s+/i;
  const TX_ALT = { avatar: ['zoom-in', 'circle-reveal', 'crossfade', 'slide-up'], broll: ['whip-pan', 'slide-up', 'light-leak', 'zoom-in', 'circle-reveal', 'crossfade'] };
  const unStage = v => {
    const t = String(v || '').trim();
    if (!STAGE_RE.test(t)) return null;
    const out = t.replace(STAGE_RE, '');
    return out.charAt(0).toUpperCase() + out.slice(1);
  };

  /** Arregla en el reel: transiciones repetidas seguidas, indicaciones de guion en pantalla y voz encima del avatar. */
  function selfCorrect(row, index = 0) {
    const fixes = [];
    if (!row) return fixes;
    const clips = Array.isArray(row.clips) ? row.clips : [];
    let tx = 0;
    clips.forEach((c, k) => {
      if (!k || !c?.transition || c.transition === 'none' || clips[k - 1]?.transition !== c.transition) return;
      const alt = (c.avatar ? TX_ALT.avatar : TX_ALT.broll).find(t => t !== c.transition && t !== clips[k + 1]?.transition);
      if (alt) { c.transition = alt; tx++; }
    });
    if (tx) fixes.push(`varié ${tx} transición(es) repetida(s)`);
    let leaks = 0;
    const scrub = (obj, keys) => keys.forEach(key => { const n = unStage(obj?.[key]); if (n) { obj[key] = n; leaks++; } });
    (row.directorPlan?.beats || []).forEach(b => scrub(b, ['text', 'templateText']));
    (row.cfg?.templateSegments || []).forEach(seg => scrub(seg, ['hook', 'reveal']));
    (row.cfg?.extraTexts || []).forEach(x => scrub(x, ['text']));
    if (leaks) fixes.push(`limpié ${leaks} indicación(es) de guion («Mostrando cómo…») de la pantalla`);
    const ve = get('VoiceEdit');
    const clashes = ve?.voiceClashes?.(row) || 0;
    if (clashes && ve.fixAvatarOverlap?.(index)) fixes.push(`saqué la voz de encima del avatar en ${clashes} tramo(s)`);
    return fixes;
  }

  /**
   * Punto único de aprendizaje después de cada reel: evita premios duplicados o dispersos.
   * Coordina DirectorBrain + ReelBrain + autocrítica y foto del plan (DirectorMind).
   */
  function learnOutcome(row, index = 0, { ok = false, qcScore = 0, viaDirector = false } = {}) {
    const dBrain = get('DirectorBrain');
    const rBrain = get('ReelBrain');
    const mind = get('DirectorMind');

    const brainKey = dBrain && typeof dBrain.reelKey === 'function' ? dBrain.reelKey(row, index) : null;
    if (brainKey && row) row.__brainKey = brainKey;

    if (!ok) {
      if (brainKey && dBrain && typeof dBrain.reward === 'function') {
        try { dBrain.reward(brainKey, 0.15); } catch {}
      }
      return { ok: false, brainKey, rewarded: Boolean(brainKey), learnedFeatures: false, critiqued: false };
    }

    const score100 = Math.max(0, Math.min(100, Number(qcScore) || 0));
    let rewarded = false;
    if (brainKey && dBrain && typeof dBrain.reward === 'function') {
      try { dBrain.reward(brainKey, score100 / 100, { keep: true }); rewarded = true; } catch {}
    }

    let learnedFeatures = false;
    if (viaDirector && rBrain && typeof rBrain.learnFromEvaluation === 'function' && row) {
      try {
        rBrain.learnFromEvaluation({
          id: row.id || brainKey || `dir-${index}`,
          hook: row.hook,
          archetype: row.directorPlan?.archetype || row.cfg?.archetype || '',
          hookLayout: row.directorPlan?.hookLayout || row.cfg?.hookLayout || '',
          palette: row.cfg?.palette || '',
          subtitleStyle: row.cfg?.subtitleStyle || '',
          musicTrackId: row.cfg?.musicTrackId || '',
          template: row.cfg?.style || row.suggestedTemplate || '',
          pillar: row.pillar || '',
          contentTypeCode: String(row.contentTypeCode || '').charAt(0).toUpperCase(),
          interactionType: row.directorPlan?.interaction?.type || row.interaction || '',
          directorStyle: row.directorPlan?.style || row.cfg?.directorStyle || 'auto',
          hookFormula: row.directorPlan?.hookType || ''
        }, Math.max(0.1, score100 / 10));
        learnedFeatures = true;
      } catch {}
    }

    // Primero corrige lo que se puede arreglar en este mismo reel; después se critica el reel ya corregido
    let fixes = [];
    try { fixes = selfCorrect(row, index); } catch {}
    let critiqued = false;
    if (brainKey && mind && row) {
      try {
        const crit = mind.critique(row, brainKey);
        if (fixes.length) crit.thoughts.splice(1, 0, `Corregí en vivo: ${fixes.join(' · ')}.`);
        if (row.directorPlan) row.directorPlan.thoughts = crit.thoughts;
        row.__dirSnapshot = mind.snapshot(row);
        critiqued = true;
      } catch {}
    }

    return { ok: true, brainKey, rewarded, learnedFeatures, critiqued, fixes };
  }

  return Object.freeze({ status, isOn, summary, plan, prepare, draw, learnOutcome, ensureLearningReady, selfCorrect });
});
