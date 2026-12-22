/* Candados de edición: qué partes de un reel puede tocar la IA (Premium, Director, Motion automático).
 *
 * Por reel:   row.cfg.aiLocks = { clips, voice, subtitles, style, music }  (true = la IA no lo toca)
 * Por capa:   cualquier elemento con `locked: true` (ksElements, stickers, extraTexts, customSfx, dynamicFx)
 *             se conserva aunque lo haya creado la IA.
 * Las capas que el usuario agregó a mano (sin `auto`/`autoDirector`) también se conservan siempre.
 * Funciona en el navegador (window.ReelAILocks) y en Node para las pruebas. */
(root => {
  'use strict';

  const KEYS = Object.freeze(['clips', 'voice', 'subtitles', 'style', 'music']);
  const LABELS = Object.freeze({
    clips: '🎞 Clips y cortes',
    voice: '🎙 Voz en off',
    subtitles: '💬 Subtítulos',
    style: '🎨 Estilo (paleta, fuentes, layout)',
    music: '🎵 Música'
  });
  /** Campos de row.cfg que forman el "estilo" visual. */
  const STYLE_FIELDS = Object.freeze(['hookLayout', 'palette', 'font', 'bodyFont', 'colorGrade', 'bgEffect', 'subtitleStyle', 'archetype']);

  const locksOf = row => (row?.cfg?.aiLocks && typeof row.cfg.aiLocks === 'object' ? row.cfg.aiLocks : {});
  const isLocked = (row, key) => locksOf(row)[key] === true;

  /** ¿La IA debe conservar este elemento al regenerar? (manual o bloqueado) */
  const keep = el => Boolean(el) && (el.locked === true || (!el.auto && !el.autoDirector));

  /** Devuelve los elementos que se conservan de una lista de capas. */
  const kept = list => (Array.isArray(list) ? list.filter(keep) : []);

  function setLock(row, key, on) {
    if (!row || !KEYS.includes(key)) return;
    row.cfg = row.cfg || {};
    const next = { ...locksOf(row), [key]: Boolean(on) };
    if (!next[key]) delete next[key];
    if (Object.keys(next).length) row.cfg.aiLocks = next; else delete row.cfg.aiLocks;
  }

  /** Copia del estilo actual, para restaurarlo si está bloqueado. */
  const styleSnapshot = row => Object.fromEntries(STYLE_FIELDS.filter(k => row?.cfg?.[k] !== undefined).map(k => [k, row.cfg[k]]));

  /* ---------- Panel (solo navegador) ---------- */

  function bindPanel() {
    const doc = root.document;
    const box = doc?.getElementById('aiLocksBox');
    if (!box) return;
    const studio = () => root.ReelStudio;
    const row = () => studio()?.state?.rows?.[studio().state.current] || null;
    const body = box.querySelector('.ai-locks-body');
    body.innerHTML = KEYS.map(k => `<label class="checkline"><input type="checkbox" data-ai-lock="${k}"> ${LABELS[k]}</label>`).join('')
      + '<p class="hint">Lo tildado no lo cambia Producción Premium ni el Director en este reel. Las capas que agregaste a mano se conservan siempre.</p>';
    const refresh = () => {
      const r = row();
      body.querySelectorAll('[data-ai-lock]').forEach(inp => { inp.checked = isLocked(r, inp.dataset.aiLock); inp.disabled = !r; });
      const n = KEYS.filter(k => isLocked(r, k)).length;
      const sum = box.querySelector('summary');
      if (sum) sum.textContent = n ? `🔒 Protegido (${n}) ▾` : '🔒 Proteger de la IA ▾';
    };
    body.addEventListener('change', e => {
      const key = e.target?.dataset?.aiLock;
      const r = row();
      if (!key || !r) return;
      setLock(r, key, e.target.checked);
      studio()?.changed?.();
      refresh();
    });
    box.addEventListener('toggle', refresh);
    box.addEventListener('pointerenter', refresh);
    refresh();
  }

  const api = Object.freeze({ KEYS, LABELS, STYLE_FIELDS, locksOf, isLocked, keep, kept, setLock, styleSnapshot, bindPanel });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.ReelAILocks = api;
    if (root.document) {
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', bindPanel);
      else bindPanel();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
