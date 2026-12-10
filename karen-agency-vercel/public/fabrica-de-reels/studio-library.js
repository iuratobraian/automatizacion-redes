/* Cambiar el contenido de un clip por otro de la biblioteca, y plantillas libres:
 * guardan todo el diseño de un reel (con sus accesorios) para reutilizarlo en otros. */
(() => {
  'use strict';

  const studio = () => window.ReelStudio;
  const $ = id => document.getElementById(id);
  const KEY = 'reels-factory-free-templates-v1';
  const EXTRA_CFG = ['layoutOverrides', 'hookStyle', 'revealStyle', 'hookStart', 'hookDuration', 'revealStart', 'revealDuration', 'extraTexts', 'stickers', 'customSfx', 'beats', 'beatsOn', 'free'];
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' });

  /* ---------- Reemplazar contenido de un clip ---------- */

  let replaceIdx = -1;

  /** Pone en el clip elegido otro video o foto, conservando duración, corte y sonido. */
  function replaceWith(type, mediaIndex) {
    const s = studio();
    const clips = s.ensureRowClips(s.state.current);
    const old = clips[replaceIdx];
    if (!old) return;
    const speed = s.speed();
    const shown = s.clipEffectiveDuration(old, speed);
    const next = { type, mediaIndex };
    for (const k of ['transition', 'sfx', 'volume']) if (old[k] !== undefined) next[k] = old[k];
    if (type === 'image') {
      next.duration = Number(shown.toFixed(2));
    } else {
      const full = s.state.videos[mediaIndex]?.duration || 6;
      next.trimStart = 0;
      next.trimEnd = Number(Math.min(full, shown * speed).toFixed(2));
    }
    clips[replaceIdx] = next;
    s.state.selectedClipIdx = replaceIdx;
    $('replaceDialog').close();
    s.reloadMedia();
    s.toast(`Contenido del clip #${replaceIdx + 1} cambiado`);
  }

  function fillPicker() {
    const { state } = studio();
    const grid = $('replaceGrid');
    grid.replaceChildren();
    const add = (type, media, idx) => {
      const btn = el('button', 'replace-item');
      btn.type = 'button';
      const thumb = el(type === 'image' ? 'img' : 'video', 'replace-thumb');
      thumb.src = type === 'image' ? media.url : `${media.url}#t=0.1`;
      if (type === 'video') { thumb.muted = true; thumb.preload = 'metadata'; }
      btn.append(thumb, el('span', '', `${type === 'image' ? '🖼' : '🎬'} ${media.name}`));
      btn.onclick = () => replaceWith(type, idx);
      grid.append(btn);
    };
    state.videos.forEach((v, i) => add('video', v, i));
    state.images.forEach((im, i) => add('image', im, i));
    if (!grid.children.length) grid.append(el('p', 'hint', 'Todavía no subiste videos ni fotos.'));
  }

  function openReplace(idx) {
    replaceIdx = idx;
    fillPicker();
    $('replaceTitle').textContent = `⇄ Cambiar el contenido del clip #${idx + 1}`;
    $('replaceDialog').showModal();
  }

  /* ---------- Plantillas libres ---------- */

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
  const save = list => {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { studio().toast('No hay espacio para guardar la plantilla'); }
  };

  function capture(i) {
    const s = studio();
    const r = s.state.rows[i];
    const design = {};
    s.configKeys.filter(k => k !== 'video').forEach(k => { design[k] = s.value(i, k); });
    EXTRA_CFG.forEach(k => { if (r.cfg?.[k] !== undefined) design[k] = r.cfg[k]; });
    if (window.StudioItems.beatsVisible(r)) {
      design.beats = window.StudioItems.beats(i);
      design.beatsOn = true;
    } else {
      design.beatsOn = false;
    }
    const { state } = s;
    return JSON.parse(JSON.stringify({
      design,
      badge: r.badge || '',
      global: {
        watermarkSize: state.watermarkSize, logoSize: state.logoSize, logoOpacity: state.logoOpacity,
        audioVolume: state.audioVolume, mix: state.mix, music: state.audio?.library || ''
      }
    }));
  }

  function apply(tpl, indexes) {
    const s = studio();
    indexes.forEach(i => {
      const r = s.state.rows[i];
      const keep = r.cfg?.video !== undefined ? { video: r.cfg.video } : {};
      r.cfg = { ...keep, ...JSON.parse(JSON.stringify(tpl.design)) };
      if (tpl.badge) r.badge = tpl.badge;
    });
    const g = tpl.global || {};
    for (const k of ['watermarkSize', 'logoSize', 'logoOpacity', 'audioVolume']) if (g[k] !== undefined) s.state[k] = g[k];
    if (g.mix) s.state.mix = { ...s.state.mix, ...g.mix };
    if (g.music && s.state.audio?.library !== g.music) s.applyLibraryMusic(g.music, { silent: true });
    s.state.selectedElement = null;
    s.state.selectedTimelineLayer = null;
    s.refreshAll();
    s.changed();
  }

  function blankReel() {
    const s = studio();
    const n = s.state.rows.length + 1;
    s.state.rows.push({
      id: `libre-${Date.now().toString(36)}`, badge: '', hook: '', reveal: '', description: '', hashtags: '',
      cfg: { free: true, beats: [], beatsOn: true }
    });
    s.state.current = n - 1;
    s.refreshAll();
    s.changed();
    s.toast('Reel en blanco: sumá accesorios y guardalo como plantilla');
  }

  function render() {
    const s = studio();
    const box = $('freeTplList');
    const list = load();
    box.replaceChildren();
    if (!list.length) box.append(el('p', 'hint', 'Todavía no guardaste plantillas libres.'));
    list.forEach((tpl, idx) => {
      const item = el('div', 'free-tpl');
      item.append(el('strong', '', tpl.name));
      const button = (text, title, fn) => {
        const b = el('button', 'mini-btn', text);
        b.type = 'button';
        b.title = title;
        b.onclick = fn;
        item.append(b);
      };
      const needReel = fn => () => (s.state.rows.length ? fn() : s.toast('Creá o seleccioná un reel primero'));
      button('Aplicar', 'Aplicar a este reel', needReel(() => { apply(tpl, [s.state.current]); s.toast(`Plantilla "${tpl.name}" aplicada`); }));
      button('A todos', 'Aplicar a todo el lote', needReel(() => { apply(tpl, s.state.rows.map((_, i) => i)); s.toast('Plantilla aplicada a todo el lote'); }));
      button('💾', 'Actualizar con el reel actual', needReel(() => {
        list[idx] = { name: tpl.name, ...capture(s.state.current) };
        save(list);
        s.toast('Plantilla actualizada');
      }));
      button('🗑', 'Borrar plantilla', () => {
        if (!window.confirm(`¿Borrar la plantilla "${tpl.name}"?`)) return;
        list.splice(idx, 1);
        save(list);
        render();
      });
      box.append(item);
    });
  }

  function bind() {
    const s = studio();
    $('replaceClose').onclick = () => $('replaceDialog').close();
    $('replaceUpload').addEventListener('change', async e => {
      const files = [...e.target.files];
      e.target.value = '';
      if (!files.length) return;
      await s.addToLibrary(files);
      fillPicker();
    });

    $('freeTplSave').onclick = () => {
      if (!s.state.rows.length) return s.toast('Creá o seleccioná un reel primero');
      const list = load();
      const name = $('freeTplName').value.trim() || `Mi plantilla ${list.length + 1}`;
      list.push({ name, ...capture(s.state.current) });
      save(list);
      $('freeTplName').value = '';
      render();
      s.toast(`Plantilla "${name}" guardada`);
    };
    $('freeTplBlank').onclick = blankReel;
    $('freeTplExport').onclick = () => s.download(new Blob([JSON.stringify(load(), null, 2)], { type: 'application/json' }), 'plantillas-libres.json');
    $('freeTplImport').addEventListener('change', async e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const incoming = JSON.parse(await f.text()).filter(t => t && typeof t.name === 'string' && t.design);
        if (!incoming.length) throw new Error('vacío');
        save([...load(), ...incoming]);
        render();
        s.toast(`${incoming.length} plantilla(s) importadas`);
      } catch { s.toast('Ese archivo no tiene plantillas válidas'); }
    });

    // Caja de accesorios: reutiliza los botones de la línea de tiempo y del panel.
    document.querySelectorAll('[data-accessory]').forEach(btn => {
      btn.onclick = () => {
        if (!s.state.rows.length) return s.toast('Creá un reel (o uno en blanco) primero');
        s.showStep('timelineCard');
        $(btn.dataset.accessory).click();
      };
    });
  }

  bind();
  render();
  window.StudioLibrary = Object.freeze({ openReplace, capture, apply });
})();
