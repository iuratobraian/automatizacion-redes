/* Elementos libres de un reel: mensajes dinámicos, textos extra y emojis.
 * Se pueden mover, agrandar y quitar desde la vista previa y la línea de tiempo.
 * app.js crea `window.ReelStudio` (estado y funciones) antes de usar este módulo. */
(() => {
  'use strict';

  const studio = () => window.ReelStudio;
  const LISTS = { extra: 'extraTexts', emoji: 'stickers', beat: 'beats', ks: 'ksElements' };
  const NAMES = { extra: 'Texto', emoji: 'Emoji', beat: 'Mensaje', ks: 'Elemento de diseño' };

  const parseKey = key => {
    const [kind, ...rest] = String(key || '').split(':');
    return LISTS[kind] && rest.length ? { kind, id: rest.join(':') } : null;
  };

  const isLongRow = row => {
    const s = studio();
    const i = s.state.rows.indexOf(row);
    return i >= 0 && Boolean(s.autoLongTiming?.(i));
  };
  // Reels largos: los mensajes dinámicos se encienden solos si no hay etapas autoRevealStage activas en plantilla
  const hasAutoRevealStages = row => !row?.cfg?.director && Array.isArray(row?.cfg?.extraTexts) && row.cfg.extraTexts.some(x => x && x.autoRevealStage && x.text);
  const beatsVisible = row => {
    if (Object.hasOwn(row?.cfg || {}, 'beatsOn')) return row.cfg.beatsOn === true;
    if (row?.cfg?.cleanPhotosOnly === true) return false;
    if (hasAutoRevealStages(row)) return false;
    return Boolean(studio().state.dynamicBeats || isLongRow(row));
  };

  function autoBeats(i) {
    const { state, effectiveReelDuration } = studio();
    const row = state.rows[i];
    if (!row || !window.ReelDynamics) return [];
    const long = studio().autoLongTiming?.(i) || null;
    return window.ReelDynamics.beatsFor(row, i, effectiveReelDuration(i), row.topicId || state.clientContext?.topic || '', state.varietySeed,
      long ? { from: long.hookStart + long.hookDuration, to: long.revealStart, cuts: long.cuts } : {});
  }

  /** Mensajes que se ven en el reel i: los editados a mano o, si no hay, los automáticos. */
  function beats(i) {
    const row = studio().state.rows[i];
    if (!row || !beatsVisible(row)) return [];
    return row.cfg?.beats || autoBeats(i);
  }

  /** Convierte los mensajes automáticos en una copia editable guardada en el reel. */
  function materializeBeats(i) {
    const row = studio().state.rows[i];
    row.cfg ??= {};
    row.cfg.beats ??= autoBeats(i).map(b => ({ ...b }));
    return row.cfg.beats;
  }

  /** Objeto editable detrás de una clave 'beat:…', 'extra:…' o 'emoji:…' del reel actual. */
  function find(key) {
    const parsed = parseKey(key);
    const { state } = studio();
    const row = state.rows[state.current];
    if (!parsed || !row) return null;
    const list = parsed.kind === 'beat' ? materializeBeats(state.current) : row.cfg?.[LISTS[parsed.kind]];
    return (list || []).find(x => x.id === parsed.id) || null;
  }

  /** Para arrastrar/escalar en la vista previa: el propio objeto con dx, dy y scale numéricos. */
  function transformFor(key) {
    const item = find(key);
    if (!item) return null;
    item.dx = Number(item.dx) || 0;
    item.dy = Number(item.dy) || 0;
    item.scale = Number(item.scale) || 1;
    return item;
  }

  function remove(key) {
    const parsed = parseKey(key);
    const s = studio();
    const row = s.state.rows[s.state.current];
    if (!parsed || !row) return false;
    if (parsed.kind === 'beat') materializeBeats(s.state.current);
    row.cfg[LISTS[parsed.kind]] = (row.cfg[LISTS[parsed.kind]] || []).filter(x => x.id !== parsed.id);
    s.state.selectedElement = null;
    s.state.selectedTimelineLayer = null;
    s.refreshSelection();
    s.changed();
    s.toast(`${NAMES[parsed.kind]} quitado`);
    return true;
  }

  function addBeat() {
    const s = studio();
    const row = s.state.rows[s.state.current];
    if (!row) return s.toast('Crea o selecciona un reel primero');
    row.cfg ??= {};
    if (!beatsVisible(row)) row.cfg.beats ??= [];
    row.cfg.beatsOn = true;
    const list = materializeBeats(s.state.current);
    const total = s.effectiveReelDuration(s.state.current);
    const start = Math.max(0, Math.min(Math.round(s.state.scrubT * 10) / 10, total - 0.9));
    const item = {
      id: `msg-${Date.now().toString(36)}`, kind: 'teaser', emoji: '👀', text: 'Tu mensaje', start, dur: 2,
      inAnim: 'pop', outAnim: 'fade-slide', align: 'center', zone: 1, variant: 0
    };
    list.push(item);
    s.state.selectedTimelineLayer = `beat:${item.id}`;
    s.renderLayersTimeline();
    s.drawCurrent(start + 0.45);
    s.changed();
  }

  function restoreAutoBeats() {
    const s = studio();
    const row = s.state.rows[s.state.current];
    if (!row) return;
    delete row.cfg?.beats;
    delete row.cfg?.beatsOn;
    s.state.selectedElement = null;
    s.state.selectedTimelineLayer = null;
    s.refreshSelection();
    s.changed();
    s.toast('Mensajes automáticos restablecidos');
  }

  /** Filas de la línea de tiempo para los mensajes. */
  function timelineTracks(i, totalDur) {
    // Elementos de los diseños KS (textos, íconos, botones): cada uno con su entrada en la línea de tiempo
    const row = studio().state.rows[i];
    const ksTracks = (row?.cfg?.ksElements || []).map(el => {
      const start = Math.max(0, Math.min(Number(el.start) || 0, totalDur - 0.3));
      const dur = Number(el.dur) > 0 ? Math.max(0.3, Math.min(Number(el.dur), totalDur - start)) : Math.max(0.3, totalDur - start);
      return {
        key: `ks:${el.id}`, icon: '✦', label: 'Diseño', text: el.text || el.icon || el.kind,
        start, dur, cls: 'layer-beat', draggable: true,
        onTimingChange: (ns, nd) => { const it = find(`ks:${el.id}`); if (it) { it.start = ns; it.dur = nd; } }
      };
    });
    return [...ksTracks, ...beats(i).map(b => {
      const start = Math.max(0, Math.min(Number(b.start) || 0, totalDur - 0.3));
      return {
        key: `beat:${b.id}`, icon: b.emoji || '💬', label: 'Mensaje', text: b.text,
        start, dur: Math.max(0.3, Math.min(Number(b.dur) || 1.5, totalDur - start)),
        cls: 'layer-beat', draggable: true,
        onTimingChange: (ns, nd) => {
          const item = find(`beat:${b.id}`);
          if (item) { item.start = ns; item.dur = nd; }
        }
      };
    })];
  }

  document.addEventListener('keydown', e => {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const { state } = studio();
    const key = parseKey(state.selectedElement) ? state.selectedElement : state.selectedTimelineLayer;
    if (parseKey(key)) { e.preventDefault(); remove(key); }
  });

  document.getElementById('tlAddBeatBtn')?.addEventListener('click', addBeat);
  document.getElementById('tlAutoBeatsBtn')?.addEventListener('click', restoreAutoBeats);

  window.StudioItems = Object.freeze({ parseKey, NAMES, beats, beatsVisible, materializeBeats, find, transformFor, remove, addBeat, timelineTracks });
})();
