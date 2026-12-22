/* Cola de producción de la fábrica: estado individual de cada reel del lote, persistente en row.production.
 *
 * Etapas (en orden):  pendiente → analisis → material → edicion → control → listo → render → entregado
 * Fuera de la línea:  error (falló algo: se puede reintentar)  ·  intervencion (el control de calidad lo frenó)
 *
 *   ProductionQueue.mark(row, stage, note)      cambia de etapa y deja historial
 *   ProductionQueue.fromProgress(frac, label)   etapa a partir del progreso de Premium (0–1)
 *   ProductionQueue.fail(row, err) / needsHuman(row, reason)
 *   ProductionQueue.afterQc(row, report)        listo / intervencion según el VQC
 *   ProductionQueue.summary(rows)               conteo por etapa para el tablero
 *   ProductionQueue.normalizeAfterReload(rows)  lo que quedó a medias vuelve a pendiente
 * Un error en un reel nunca frena el lote: cada reel guarda su propio estado. */
(root => {
  'use strict';

  const STAGES = Object.freeze({
    pendiente: { label: 'Pendiente', icon: '⏳', order: 0 },
    analisis: { label: 'Analizando guion y voz', icon: '🧠', order: 1 },
    material: { label: 'Buscando material', icon: '🔎', order: 2 },
    edicion: { label: 'Editando', icon: '✂️', order: 3 },
    control: { label: 'Control de calidad', icon: '🧪', order: 4 },
    listo: { label: 'Listo para grabar', icon: '✅', order: 5 },
    render: { label: 'Grabando', icon: '🎥', order: 6 },
    entregado: { label: 'Grabado', icon: '📦', order: 7 },
    error: { label: 'Con error', icon: '⚠️', order: 8 },
    intervencion: { label: 'Necesita revisión', icon: '✋', order: 9 }
  });
  const ACTIVE = new Set(['analisis', 'material', 'edicion', 'control', 'render']);
  const MAX_HISTORY = 20;

  const now = () => new Date().toISOString();

  function ensure(row) {
    if (!row) return null;
    if (!row.production || typeof row.production !== 'object') row.production = { stage: 'pendiente', attempts: 0, history: [] };
    if (!Array.isArray(row.production.history)) row.production.history = [];
    if (!STAGES[row.production.stage]) row.production.stage = 'pendiente';
    return row.production;
  }

  function mark(row, stage, note = '') {
    const p = ensure(row);
    if (!p || !STAGES[stage]) return p;
    if (p.stage === stage && p.note === note) return p;
    p.stage = stage;
    p.note = String(note || '').slice(0, 200);
    p.updatedAt = now();
    if (stage === 'analisis' && (p.history[p.history.length - 1]?.stage !== 'analisis')) p.attempts = (Number(p.attempts) || 0) + 1;
    if (stage !== 'error' && stage !== 'intervencion') delete p.error;
    p.history.push({ stage, at: p.updatedAt, note: p.note });
    if (p.history.length > MAX_HISTORY) p.history.splice(0, p.history.length - MAX_HISTORY);
    return p;
  }

  /** Premium informa progreso 0–1 con un texto: se traduce a la etapa visible del tablero. */
  function fromProgress(frac, label = '') {
    const t = String(label).toLowerCase();
    // La voz va primero: «Generando voz en off y subtítulos…» es análisis, no edición
    if (/voz|guion|estilo/.test(t)) return 'analisis';
    if (/descarg|busc|pixabay|video hd|escenas|propios|fotos/.test(t)) return 'material';
    if (/m(ú|u)sica|gr(á|a)fic|subt(í|i)tul|motion|arm/.test(t)) return 'edicion';
    const f = Number(frac) || 0;
    return f < 0.35 ? 'analisis' : f < 0.86 ? 'material' : 'edicion';
  }

  function fail(row, err) {
    const p = mark(row, 'error', '');
    if (p) p.error = String(err?.message || err || 'Error inesperado').slice(0, 300);
    return p;
  }

  function needsHuman(row, reason) {
    const p = mark(row, 'intervencion', '');
    if (p) p.error = String(reason || 'El control de calidad encontró un problema grave').slice(0, 300);
    return p;
  }

  /** Después del VQC: un crítico frena el reel (intervención); si no, queda listo con su puntaje. */
  function afterQc(row, report) {
    if (!report) return mark(row, 'listo', '');
    const p = ensure(row);
    p.qc = { status: report.status, score: report.score, issues: (report.issues || []).map(x => x.code).slice(0, 12) };
    if (report.status === 'rechazado') return needsHuman(row, (report.critical || []).map(x => x.message).join(' '));
    return mark(row, 'listo', report.status === 'aprobado' ? '' : 'con observaciones');
  }

  function summary(rows = []) {
    const counts = Object.fromEntries(Object.keys(STAGES).map(k => [k, 0]));
    for (const r of rows) {
      const st = r?.production?.stage;
      counts[STAGES[st] ? st : 'pendiente']++; // una etapa desconocida (dato viejo o manipulado) cuenta como pendiente
    }
    const done = counts.listo + counts.entregado;
    return { counts, total: rows.length, done, failed: counts.error + counts.intervencion, active: [...ACTIVE].reduce((s, k) => s + counts[k], 0) };
  }

  /** Al recargar la página nada sigue corriendo: lo que estaba en curso vuelve a pendiente para reintentarlo. */
  function normalizeAfterReload(rows = []) {
    let n = 0;
    for (const r of rows) {
      const st = r?.production?.stage;
      if (st && (ACTIVE.has(st) || st === 'listo')) { mark(r, 'pendiente', 'interrumpido al recargar'); n++; }
    }
    return n;
  }

  const canRetry = row => ['error', 'intervencion', 'pendiente'].includes(row?.production?.stage || 'pendiente');

  const api = Object.freeze({ STAGES, mark, fromProgress, fail, needsHuman, afterQc, summary, normalizeAfterReload, canRetry, ensure });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ProductionQueue = api;
})(typeof window !== 'undefined' ? window : globalThis);
