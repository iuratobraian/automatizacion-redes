(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const video = $('bgVideo');
  const audio = $('bgAudio');
  const P = window.ReelPresets;
  const R = window.ReelRenderer;

  const baseDefaults = {
    style: 'clasico',
    palette: 'auto',
    font: 'open-sans',
    textMode: 'word',
    textEffect: 'clean',
    transition: 'fade-up',
    framing: 'full',
    bgEffect: 'vignette',
    colorGrade: 'natural',
    duration: 8,
    speed: 0.75,
    position: 'center',
    textScale: 1,
    grid: 0.2,
    shade: 0.5,
    uppercaseHook: false,
    progressBar: true,
    video: 'auto'
  };

  const state = {
    rows: [],
    current: 0,
    base: { ...baseDefaults },
    handle: '',
    rotate: true,
    varietySeed: 0,
    safeZones: false,
    videos: [],
    audio: null,
    audioVolume: 0.6,
    playing: false,
    exporting: false,
    stop: false,
    raf: 0,
    scrubT: 0,
    searchQuery: '',
    projectName: 'Proyecto de reels'
  };

  let toastTimer = 0;
  let audioGraph = null;

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function status(msg) {
    $('status').textContent = msg;
  }

  function emit(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }

  function cfgFor(i) {
    return state.rows[i]?.cfg || {};
  }

  function autoConfigFor(i) {
    if (!state.rotate) return {};
    return P.curatedConfigForIndex(i, state.varietySeed);
  }

  function value(i, k) {
    const rowCfg = cfgFor(i);
    if (Object.hasOwn(rowCfg, k)) return rowCfg[k];
    // Compatibilidad con proyectos antiguos que usaban animation ('word' | 'block')
    if (k === 'textMode' && Object.hasOwn(rowCfg, 'animation')) return rowCfg.animation;
    const autoCfg = autoConfigFor(i);
    if (Object.hasOwn(autoCfg, k)) return autoCfg[k];
    return state.base[k];
  }

  function options(i) {
    const out = {};
    for (const k of Object.keys(baseDefaults)) {
      out[k] = value(i, k);
    }
    out.handle = state.handle;
    return out;
  }

  function ensureAudioGraph() {
    if (!state.audio) return null;
    if (!audioGraph) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      const ac = new AudioCtx();
      const source = ac.createMediaElementSource(audio);
      const exportGain = ac.createGain();
      const monitorGain = ac.createGain();
      const dest = ac.createMediaStreamDestination();
      source.connect(exportGain);
      exportGain.connect(dest);
      source.connect(monitorGain);
      monitorGain.connect(ac.destination);
      audioGraph = { ac, exportGain, monitorGain, dest };
    }
    if (audioGraph.ac.state === 'suspended') {
      audioGraph.ac.resume().catch(() => {});
    }
    return audioGraph;
  }

  function setAudioMonitor(monitoring) {
    if (!audioGraph) return;
    audioGraph.exportGain.gain.value = state.audioVolume;
    audioGraph.monitorGain.gain.value = monitoring ? state.audioVolume : 0;
  }

  /* CSV Parser & Exporter */
  function parseCSV(text) {
    const lines = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += c;
      } else if (c === '"') {
        quoted = true;
      } else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        if (row.some(x => x.trim())) lines.push(row);
        row = [];
        field = '';
      } else {
        field += c;
      }
    }
    row.push(field);
    if (row.some(x => x.trim())) lines.push(row);
    if (!lines.length) return [];

    const headers = lines.shift().map(x => x.replace(/^\uFEFF/, '').trim().toLowerCase());
    const find = (...keys) => keys.map(k => headers.indexOf(k)).find(i => i >= 0) ?? -1;
    const ix = {
      hook: find('gancho', 'hook', 'titulo', 'title'),
      reveal: find('revelacion', 'revelación', 'revelation', 'texto', 'text'),
      description: find('descripcion', 'descripción', 'description', 'caption'),
      hashtags: find('hashtags', 'hash_tags', 'tags'),
      badge: find('etiqueta', 'badge', 'tag', 'tema', 'topic'),
      number: find('numero', 'número', 'number', 'id')
    };
    if (ix.hook < 0 || ix.reveal < 0) {
      throw Error('El CSV debe incluir las columnas gancho y revelacion.');
    }
    return lines.map((r, i) => ({
      id: String(r[ix.number] || i + 1),
      hook: r[ix.hook] || '',
      reveal: r[ix.reveal] || '',
      description: ix.description < 0 ? '' : r[ix.description] || '',
      hashtags: ix.hashtags < 0 ? '' : r[ix.hashtags] || '',
      badge: ix.badge < 0 ? '' : r[ix.badge] || '',
      cfg: {}
    })).filter(x => x.hook.trim());
  }

  function exportCSV() {
    if (!state.rows.length) {
      toast('No hay reels para exportar a CSV');
      return;
    }
    const cell = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
    const header = '\uFEFFgancho,revelacion,descripcion,hashtags,etiqueta\r\n';
    const body = state.rows.map(r => [r.hook, r.reveal, r.description, r.hashtags, r.badge || ''].map(cell).join(',')).join('\r\n');
    download(new Blob([header + body], { type: 'text/csv;charset=utf-8' }), `${state.projectName || 'reels'}.csv`);
    toast('CSV exportado');
  }

  /* Select & Template Gallery Population */
  function fillSelect(id, items, current) {
    const el = $(id);
    el.replaceChildren(...items.map(x => new Option(x.label, x.id)));
    if ([...el.options].some(o => o.value === current)) el.value = current;
  }

  function initSelects() {
    fillSelect('style', P.templates, state.base.style);
    fillSelect('palette', P.palettes, state.base.palette);
    fillSelect('font', P.fonts, state.base.font);
    fillSelect('textMode', P.textModes, state.base.textMode);
    fillSelect('textEffect', P.textEffects, state.base.textEffect);
    fillSelect('transition', P.transitions, state.base.transition);
    fillSelect('framing', P.videoFramings, state.base.framing);
    fillSelect('colorGrade', P.colorGrades, state.base.colorGrade);
    fillSelect('bgEffect', P.bgEffects, state.base.bgEffect);
  }

  function renderTemplateGrid() {
    const grid = $('templateGrid');
    const activeStyle = state.rows.length ? value(state.current, 'style') : state.base.style;
    grid.replaceChildren();

    P.templates.forEach(tpl => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tpl-card' + (tpl.id === activeStyle ? ' active' : '');
      btn.dataset.styleId = tpl.id;

      const swatch = document.createElement('div');
      swatch.className = 'tpl-swatch';
      const [t0, t1] = tpl.tint || ['#161a24', '#232938'];
      swatch.style.background = `linear-gradient(135deg, ${t0}, ${t1})`;
      swatch.style.color = tpl.fg;

      const sample = document.createElement('span');
      sample.textContent = 'Aa';
      const dot = document.createElement('span');
      dot.style.cssText = `width:10px;height:10px;border-radius:50%;background:${tpl.accent};display:inline-block`;
      swatch.append(sample, dot);

      const name = document.createElement('span');
      name.className = 'tpl-name';
      name.textContent = tpl.label;

      const cat = document.createElement('span');
      cat.className = 'tpl-cat';
      cat.textContent = tpl.category || tpl.mode;

      btn.append(swatch, name, cat);
      btn.onclick = () => {
        $('style').value = tpl.id;
        applySettingChange('style', tpl.id);
      };
      grid.append(btn);
    });
  }

  /* UI Sync & Rendering */
  function setCounter() {
    $('counter').textContent = state.rows.length ? `${state.current + 1} / ${state.rows.length}` : '0 / 0';
  }

  function updateSummaryChips() {
    const wrap = $('previewSummary');
    if (!state.rows.length) {
      wrap.innerHTML = '<span class="summary-chip">Sin reels activos · <strong>Sube videos o carga ideas</strong></span>';
      return;
    }
    const o = options(state.current);
    const tpl = P.templateById[o.style]?.label || o.style;
    const mode = P.textModeById[o.textMode]?.label || o.textMode;
    const trans = P.transitionById[o.transition]?.label || o.transition;
    const framing = P.videoFramingById[o.framing]?.label || o.framing;
    const vItem = videoFor(state.current);

    wrap.replaceChildren();
    const chips = [
      ['Plantilla', tpl],
      ['Letras', mode],
      ['Transición', trans],
      ['Encuadre', framing],
      ['Fondo', vItem ? vItem.name : 'Generado']
    ];
    for (const [k, v] of chips) {
      const span = document.createElement('span');
      span.className = 'summary-chip';
      const strong = document.createElement('strong');
      strong.textContent = k + ': ';
      span.append(strong, document.createTextNode(v));
      wrap.append(span);
    }
  }

  function updateLabels() {
    $('durationVal').textContent = `${$('duration').value} s`;
    $('speedVal').textContent = `${Number($('speed').value).toFixed(2).replace(/0$/, '')}×`;
    $('gridVal').textContent = `${Math.round(Number($('grid').value) * 100)}%`;
    $('shadeVal').textContent = `${Math.round(Number($('shade').value) * 100)}%`;
    $('textScaleVal').textContent = `${Number($('textScale').value).toFixed(2)}×`;
    $('audioVolVal').textContent = `${Math.round(Number($('audioVolume').value) * 100)}%`;
  }

  function syncEditorFields() {
    const r = state.rows[state.current];
    if (!r) return;
    $('editorTitle').textContent = `Editando Reel #${String(state.current + 1).padStart(2, '0')}`;
    $('editBadge').value = r.badge || '';
    $('editHook').value = r.hook || '';
    $('editReveal').value = r.reveal || '';
    $('editDescription').value = r.description || '';
    $('editHashtags').value = r.hashtags || '';
    $('hookChars').textContent = String((r.hook || '').length);
    $('revealChars').textContent = String((r.reveal || '').length);
  }

  function syncControls() {
    const i = state.rows.length ? state.current : 0;
    const fieldMap = {
      style: 'style',
      palette: 'palette',
      font: 'font',
      textMode: 'textMode',
      textEffect: 'textEffect',
      transition: 'transition',
      framing: 'framing',
      colorGrade: 'colorGrade',
      bgEffect: 'bgEffect',
      duration: 'duration',
      speed: 'speed',
      position: 'position',
      textScale: 'textScale',
      grid: 'grid',
      shade: 'shade',
      video: 'videoSelect'
    };
    for (const [key, domId] of Object.entries(fieldMap)) {
      const val = state.rows.length ? value(i, key) : state.base[key];
      $(domId).value = String(val);
    }
    $('uppercaseHook').checked = Boolean(state.rows.length ? value(i, 'uppercaseHook') : state.base.uppercaseHook);
    $('progressBar').checked = Boolean(state.rows.length ? value(i, 'progressBar') : state.base.progressBar);
    $('rotate').checked = state.rotate;
    $('designScopeHint').textContent = state.rotate ? 'Variedad automática activa' : 'Plantilla global uniforme';
    $('handle').value = state.handle;
    $('profileName').textContent = state.handle || 'Tu cuenta';
    $('profileAvatar').textContent = (state.handle.replace(/^@/, '')[0] || '@').toUpperCase();
    $('audioVolume').value = String(state.audioVolume);
    updateLabels();
    renderTemplateGrid();
    updateSummaryChips();
    syncEditorFields();
  }

  function renderList() {
    const list = $('reelList');
    list.replaceChildren();
    const q = state.searchQuery.trim().toLowerCase();

    state.rows.forEach((r, i) => {
      if (q && !`${r.hook} ${r.reveal} ${r.badge || ''}`.toLowerCase().includes(q)) return;

      const rowEl = document.createElement('div');
      rowEl.className = 'reel-row' + (i === state.current ? ' active' : '');
      rowEl.setAttribute('role', 'option');
      rowEl.setAttribute('aria-selected', String(i === state.current));

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'reel-select-btn';

      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(i + 1).padStart(2, '0');

      const title = document.createElement('span');
      title.className = 'title';
      title.textContent = r.hook || '(Sin gancho)';

      const badges = document.createElement('span');
      badges.className = 'row-badges';

      const tplTag = document.createElement('span');
      tplTag.className = 'pill-tag';
      const tplObj = P.templateById[value(i, 'style')];
      tplTag.textContent = tplObj ? tplObj.label.split(' ')[0] : 'Estilo';
      badges.append(tplTag);

      if (state.videos.length) {
        const vidTag = document.createElement('span');
        vidTag.className = 'pill-tag';
        const vSel = value(i, 'video');
        const vIdx = vSel === 'auto' ? (i % state.videos.length) : Number(vSel);
        vidTag.textContent = `V${(Number.isFinite(vIdx) ? vIdx : 0) + 1}`;
        badges.append(vidTag);
      }

      if (Object.keys(r.cfg || {}).length) {
        const ed = document.createElement('span');
        ed.className = 'pill-tag edited';
        ed.textContent = 'EDIT';
        badges.append(ed);
      }

      selectBtn.append(num, title, badges);
      selectBtn.onclick = () => go(i);

      const actions = document.createElement('div');
      actions.className = 'row-actions';

      const makeAct = (label, titleAttr, cls, handler) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'row-act-btn' + (cls ? ' ' + cls : '');
        b.textContent = label;
        b.title = titleAttr;
        b.setAttribute('aria-label', titleAttr);
        b.onclick = e => { e.stopPropagation(); handler(); };
        return b;
      };

      actions.append(
        makeAct('↑', 'Subir reel', '', () => moveRow(i, -1)),
        makeAct('↓', 'Bajar reel', '', () => moveRow(i, 1)),
        makeAct('⧉', 'Duplicar reel', '', () => duplicateRow(i)),
        makeAct('×', 'Eliminar reel', 'danger', () => deleteRow(i))
      );

      rowEl.append(selectBtn, actions);
      list.append(rowEl);
    });

    $('phraseCount').textContent = state.rows.length ? `${state.rows.length} reel${state.rows.length === 1 ? '' : 's'}` : 'Sin reels';
    $('importBox').hidden = state.rows.length > 0;
    $('listWrap').hidden = state.rows.length === 0;
    $('from').max = Math.max(1, state.rows.length);
    $('to').max = Math.max(1, state.rows.length);
    if (Number($('to').value) > state.rows.length || Number($('to').value) < 1) {
      $('to').value = String(Math.max(1, state.rows.length));
    }
  }

  /* Row CRUD */
  function moveRow(i, delta) {
    const target = i + delta;
    if (target < 0 || target >= state.rows.length) return;
    const [item] = state.rows.splice(i, 1);
    state.rows.splice(target, 0, item);
    if (state.current === i) state.current = target;
    else if (state.current === target) state.current = i;
    refreshAll();
    changed();
  }

  function duplicateRow(i) {
    const src = state.rows[i];
    if (!src) return;
    const copy = {
      ...src,
      id: `${src.id}-copia-${Date.now().toString(36).slice(-3)}`,
      cfg: { ...(src.cfg || {}) }
    };
    state.rows.splice(i + 1, 0, copy);
    state.current = i + 1;
    refreshAll();
    changed();
    toast('Reel duplicado');
  }

  function deleteRow(i) {
    if (!state.rows[i]) return;
    state.rows.splice(i, 1);
    if (state.current >= state.rows.length) {
      state.current = Math.max(0, state.rows.length - 1);
    }
    refreshAll();
    changed();
  }

  function addBlankReel() {
    const n = state.rows.length + 1;
    state.rows.push({
      id: `manual-${n}`,
      badge: `IDEA #${String(n).padStart(2, '0')}`,
      hook: 'Escribe aquí una frase que atrape en 2 segundos',
      reveal: 'Desarrolla aquí la idea clave, el ejemplo o el llamado a la acción.',
      description: '',
      hashtags: '#reels #contenido',
      cfg: {}
    });
    state.current = state.rows.length - 1;
    refreshAll();
    changed();
    $('editHook').focus();
    $('editHook').select();
  }

  /* Video & Audio Management */
  function videoFor(i) {
    if (!state.videos.length) return null;
    const selected = state.rows.length ? value(i, 'video') : state.base.video;
    if (selected === 'auto') return state.videos[i % state.videos.length];
    return state.videos[Number(selected)] || state.videos[i % state.videos.length];
  }

  function loadVideo(i) {
    const item = videoFor(i);
    if (!item) {
      video.removeAttribute('src');
      return Promise.resolve();
    }
    return new Promise(resolve => {
      const speed = Number(state.rows.length ? value(i, 'speed') : state.base.speed) || 0.75;
      if (video.src === item.url && video.readyState >= 1) {
        video.playbackRate = speed;
        try { video.currentTime = 0; } catch (_) {}
        return resolve();
      }
      const finish = () => {
        video.playbackRate = speed;
        try { video.currentTime = 0; } catch (_) {}
        resolve();
      };
      video.onloadeddata = finish;
      video.onerror = () => resolve();
      video.src = item.url;
      video.load();
      setTimeout(resolve, 2500);
    });
  }

  function inspectVideoMetadata(url) {
    return new Promise(resolve => {
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.muted = true;
      probe.onloadedmetadata = () => {
        resolve({
          width: probe.videoWidth || 0,
          height: probe.videoHeight || 0,
          duration: Number.isFinite(probe.duration) ? probe.duration : 0
        });
        probe.src = '';
      };
      probe.onerror = () => resolve({ width: 0, height: 0, duration: 0 });
      probe.src = url;
    });
  }

  function updateVideoLibraryUI() {
    const select = $('videoSelect');
    const cur = select.value;
    select.replaceChildren(new Option(
      state.videos.length ? 'Automático (rotar entre subidos)' : 'Automático (fondo animado)',
      'auto'
    ));
    state.videos.forEach((v, idx) => {
      select.append(new Option(`${idx + 1} · ${v.name}`, String(idx)));
    });
    if ([...select.options].some(o => o.value === cur)) select.value = cur;

    const list = $('videoLibraryList');
    list.replaceChildren();
    state.videos.forEach((v, idx) => {
      const item = document.createElement('div');
      item.className = 'media-item';
      const info = document.createElement('div');
      const nameEl = document.createElement('strong');
      nameEl.textContent = `${idx + 1}. ${v.name}`;
      const meta = document.createElement('div');
      meta.className = 'meta';
      const dims = v.width && v.height ? `${v.width}×${v.height}` : 'Video local';
      const dur = v.duration ? ` · ${v.duration.toFixed(1)}s` : '';
      meta.textContent = `${dims}${dur}`;
      info.append(nameEl, meta);

      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'row-act-btn danger';
      rm.textContent = '×';
      rm.title = 'Quitar video';
      rm.onclick = () => removeVideo(idx);

      item.append(info, rm);
      list.append(item);
    });
  }

  function removeVideo(idx) {
    const removed = state.videos.splice(idx, 1)[0];
    if (removed) URL.revokeObjectURL(removed.url);
    state.rows.forEach(r => {
      if (r.cfg && r.cfg.video !== undefined && r.cfg.video !== 'auto') {
        const n = Number(r.cfg.video);
        if (n === idx) delete r.cfg.video;
        else if (n > idx) r.cfg.video = String(n - 1);
      }
    });
    updateVideoLibraryUI();
    renderList();
    syncControls();
    loadVideo(state.current).then(() => drawCurrent(state.scrubT));
  }

  async function handleVideoFiles(fileList) {
    const files = [...fileList].filter(f => f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name));
    if (!files.length) {
      toast('Selecciona archivos de video válidos');
      return;
    }

    const startIdx = state.videos.length;
    for (const f of files) {
      const url = URL.createObjectURL(f);
      const entry = { name: f.name, url, width: 0, height: 0, duration: 0 };
      state.videos.push(entry);
      inspectVideoMetadata(url).then(meta => {
        Object.assign(entry, meta);
        updateVideoLibraryUI();
      });
    }

    // Si todavía no hay guiones, creamos automáticamente 1 reel distinto por cada video subido
    if (!state.rows.length) {
      const ideas = window.ReelsIdeaLibrary
        ? window.ReelsIdeaLibrary.pick('all', files.length)
        : files.map((f, idx) => ({
            hook: `Video ${idx + 1}: idea principal aquí`,
            reveal: `Edita este texto para ${f.name}`,
            description: '',
            hashtags: '#reels'
          }));

      state.rotate = true;
      state.varietySeed++;
      state.rows = ideas.map((idea, idx) => ({
        id: idea.id || `vid-${idx + 1}`,
        badge: idea.topic ? idea.topic.split(' ')[0].toUpperCase() : `REEL ${idx + 1}`,
        hook: idea.hook,
        reveal: idea.reveal,
        description: idea.description || '',
        hashtags: idea.hashtags || '',
        cfg: { video: String(startIdx + idx) }
      }));
      state.current = 0;
      $('to').value = String(state.rows.length);
      toast(`Se crearon ${files.length} reels automáticos con plantillas y estilos distintos`);
    } else {
      // Distribuir videos entre los reels existentes y asegurar variedad visual
      state.rotate = true;
      state.rows.forEach((r, i) => {
        r.cfg ??= {};
        r.cfg.video = String((startIdx + i) % state.videos.length);
      });
      toast(`${files.length} video(s) distribuidos con variedad automática`);
    }

    updateVideoLibraryUI();
    refreshAll();
    await loadVideo(state.current);
    drawCurrent(0);
    changed();
    status(`Listos ${state.videos.length} video(s) en biblioteca. Cada reel tiene estilo y encuadre propio.`);
  }

  /* Drawing & Preview Playback */
  function updateTimeUI(t) {
    const dur = Number(state.rows.length ? value(state.current, 'duration') : state.base.duration) || 8;
    const clampedT = clamp(t, 0, dur);
    $('scrubber').value = String(clampedT / dur);
    $('timeLabel').textContent = `${clampedT.toFixed(1)}s / ${dur.toFixed(1)}s`;
    const revealStart = Math.max(0.85, dur * 0.34);
    $('phaseLabel').textContent = !state.rows.length
      ? 'EN VIVO'
      : clampedT < revealStart ? 'GANCHO' : 'REVELACIÓN';
  }

  function drawCurrent(t = 0, renderOpts = {}) {
    state.scrubT = t;
    const row = state.rows[state.current] || null;
    const o = state.rows.length ? options(state.current) : { ...state.base, handle: state.handle };
    R.draw(ctx, row, state.current, t, o, video, {
      pixelWidth: renderOpts.pixelWidth || 1080,
      pixelHeight: renderOpts.pixelHeight || 1920,
      showSafeZones: renderOpts.exporting ? false : state.safeZones
    });
    if (!renderOpts.exporting) updateTimeUI(t);
  }

  function cancelPlay() {
    state.playing = false;
    cancelAnimationFrame(state.raf);
    video.pause();
    audio.pause();
    $('play').disabled = false;
    $('play').textContent = '▶ Vista previa';
  }

  async function startPreview() {
    if (!state.rows.length || state.exporting) return;
    if (state.playing) {
      cancelPlay();
      return;
    }
    cancelPlay();
    state.playing = true;
    $('play').textContent = '❚❚ Pausar';
    await loadVideo(state.current);
    if (!state.playing) return;

    const dur = Number(options(state.current).duration) || 8;
    const startOffset = state.scrubT >= dur - 0.15 ? 0 : state.scrubT;
    const startClock = performance.now() - startOffset * 1000;

    if (video.src) {
      try { video.currentTime = startOffset % (video.duration || dur); } catch (_) {}
      video.play().catch(() => {});
    }
    if (state.audio && audio.src) {
      ensureAudioGraph();
      setAudioMonitor(true);
      try { audio.currentTime = startOffset % (audio.duration || 30); } catch (_) {}
      audio.play().catch(() => {});
    }

    const tick = now => {
      if (!state.playing) return;
      const t = (now - startClock) / 1000;
      if (t >= dur) {
        cancelPlay();
        drawCurrent(dur);
      } else {
        drawCurrent(t);
        state.raf = requestAnimationFrame(tick);
      }
    };
    state.raf = requestAnimationFrame(tick);
  }

  function go(i) {
    if (state.exporting || !state.rows.length) return;
    cancelPlay();
    state.current = (i + state.rows.length) % state.rows.length;
    setCounter();
    renderList();
    syncControls();
    loadVideo(state.current).then(() => drawCurrent(0));
  }

  function refreshAll() {
    setCounter();
    renderList();
    syncControls();
    drawCurrent(state.scrubT);
  }

  /* Settings & Variety Actions */
  function applySettingChange(key, rawVal) {
    const numKeys = ['duration', 'speed', 'grid', 'shade', 'textScale'];
    const v = numKeys.includes(key) ? Number(rawVal) : rawVal;

    if (!state.rows.length) {
      state.base[key] = v;
      updateLabels();
      renderTemplateGrid();
      drawCurrent(state.scrubT);
      persist();
      return;
    }

    const row = state.rows[state.current];
    row.cfg ??= {};
    row.cfg[key] = v;
    updateLabels();
    renderList();
    renderTemplateGrid();
    updateSummaryChips();

    if (key === 'video') {
      loadVideo(state.current).then(() => drawCurrent(state.scrubT));
    } else {
      drawCurrent(state.scrubT);
    }
    changed();
  }

  function shuffleSingleReel() {
    if (!state.rows.length) {
      toast('Carga primero un reel o sube un video');
      return;
    }
    const seed = Math.floor(Math.random() * 1000) + 1;
    const pick = P.curatedConfigForIndex(state.current + Math.floor(Math.random() * 28), seed);
    const row = state.rows[state.current];
    row.cfg = { ...(row.cfg || {}), ...pick };
    syncControls();
    renderList();
    drawCurrent(state.scrubT);
    changed();
    toast(`Estilo cambiado a "${P.templateById[pick.style]?.label || pick.style}"`);
  }

  function remixEntireBatch() {
    if (!state.rows.length) return;
    state.rotate = true;
    state.varietySeed++;
    const styleKeys = ['style', 'palette', 'font', 'textMode', 'textEffect', 'transition', 'framing', 'bgEffect', 'colorGrade', 'position'];
    state.rows.forEach(r => {
      if (!r.cfg) return;
      for (const k of styleKeys) delete r.cfg[k];
    });
    syncControls();
    renderList();
    drawCurrent(state.scrubT);
    changed();
    toast('Lote re-mezclado con estilos variados');
  }

  /* Persistence & External API */
  function project() {
    return {
      schema: 'fabrica-de-reels/v1',
      name: state.projectName,
      handle: state.handle,
      rotateStyles: state.rotate,
      varietySeed: state.varietySeed,
      defaults: { ...state.base },
      rows: state.rows.map(({ id, badge, hook, reveal, description, hashtags, cfg }) => ({
        id,
        badge: badge || '',
        hook,
        reveal,
        description,
        hashtags,
        config: { ...cfg }
      }))
    };
  }

  function persist() {
    try {
      localStorage.setItem('reels-factory-project-v1', JSON.stringify(project()));
    } catch (_) {}
  }

  function changed() {
    persist();
    emit('reels:project-change', project());
  }

  function restoreLocal() {
    try {
      const p = JSON.parse(localStorage.getItem('reels-factory-project-v1') || 'null');
      if (!p || !Array.isArray(p.rows)) return;
      state.projectName = p.name || state.projectName;
      state.handle = p.handle || '';
      state.rotate = p.rotateStyles !== undefined ? Boolean(p.rotateStyles) : true;
      state.varietySeed = Number(p.varietySeed) || 0;
      state.base = { ...baseDefaults, ...p.defaults };
      state.rows = p.rows.map((r, i) => ({
        id: String(r.id ?? i + 1),
        badge: String(r.badge || ''),
        hook: String(r.hook || ''),
        reveal: String(r.reveal || ''),
        description: String(r.description || ''),
        hashtags: String(r.hashtags || ''),
        cfg: { ...(r.config || {}) }
      })).filter(r => r.hook);
      $('to').value = String(Math.max(1, state.rows.length));
    } catch (_) {}
  }

  function loadRows(rows) {
    state.rows = rows.map((r, i) => ({
      id: String(r.id ?? i + 1),
      badge: String(r.badge ?? r.etiqueta ?? ''),
      hook: String(r.hook ?? r.gancho ?? ''),
      reveal: String(r.reveal ?? r.revelacion ?? ''),
      description: String(r.description ?? r.descripcion ?? ''),
      hashtags: String(r.hashtags ?? ''),
      cfg: { ...(r.config ?? r.cfg ?? {}) }
    })).filter(r => r.hook);
    state.current = 0;
    $('to').value = String(Math.max(1, state.rows.length));
    refreshAll();
    loadVideo(0).then(() => drawCurrent(0));
    changed();
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  /* Export WebM Recording */
  async function recordOne(i, qualitySpec) {
    const [wStr, rest] = qualitySpec.split('x');
    const [hStr, fpsStr] = rest.split('@');
    const pxW = Number(wStr) || 1080;
    const pxH = Number(hStr) || 1920;
    const fps = Number(fpsStr) || 30;
    const bps = pxW >= 1080 ? (fps >= 60 ? 9_500_000 : 7_000_000) : 4_200_000;

    canvas.width = pxW;
    canvas.height = pxH;

    await loadVideo(i);
    const canvasStream = canvas.captureStream(fps);
    const tracks = [...canvasStream.getVideoTracks()];

    let hasAudioTrack = false;
    if (state.audio && audio.src) {
      const ag = ensureAudioGraph();
      if (ag) {
        setAudioMonitor(false);
        try { audio.currentTime = 0; } catch (_) {}
        audio.play().catch(() => {});
        ag.dest.stream.getAudioTracks().forEach(tr => tracks.push(tr));
        hasAudioTrack = true;
      }
    }

    const stream = new MediaStream(tracks);
    const candidates = hasAudioTrack
      ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      : ['video/webm;codecs=vp9', 'video/webm'];
    const mime = candidates.find(m => MediaRecorder.isTypeSupported(m));
    if (!mime) {
      throw Error('Este navegador no permite exportar WebM. Usa Chrome o Edge de escritorio.');
    }

    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bps });
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise(resolve => recorder.onstop = resolve);

    const duration = Number(options(i).duration) || 8;
    if (video.src) {
      try { video.currentTime = 0; } catch (_) {}
      video.play().catch(() => {});
    }

    recorder.start();
    const start = performance.now();
    await new Promise(resolve => {
      const tick = now => {
        const elapsed = (now - start) / 1000;
        if (state.stop || elapsed >= duration) {
          drawCurrent(duration, { pixelWidth: pxW, pixelHeight: pxH, exporting: true });
          resolve();
          return;
        }
        drawCurrent(elapsed, { pixelWidth: pxW, pixelHeight: pxH, exporting: true });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    recorder.stop();
    await done;
    video.pause();
    if (hasAudioTrack) audio.pause();
    canvasStream.getTracks().forEach(t => t.stop());

    return new Blob(chunks, { type: mime });
  }

  /* Tabs setup */
  function setupTabs() {
    const tabs = [...document.querySelectorAll('.tab-btn')];
    const panels = [...document.querySelectorAll('.tab-panel')];
    tabs.forEach(tab => {
      tab.onclick = () => {
        const targetId = tab.getAttribute('aria-controls');
        tabs.forEach(t => t.setAttribute('aria-selected', String(t === tab)));
        panels.forEach(p => { p.hidden = p.id !== targetId; });
      };
    });
  }

  /* Event Bindings */
  function bindEvents() {
    setupTabs();

    const settingInputs = [
      ['style', 'style'],
      ['palette', 'palette'],
      ['font', 'font'],
      ['textMode', 'textMode'],
      ['textEffect', 'textEffect'],
      ['transition', 'transition'],
      ['framing', 'framing'],
      ['colorGrade', 'colorGrade'],
      ['bgEffect', 'bgEffect'],
      ['duration', 'duration'],
      ['speed', 'speed'],
      ['position', 'position'],
      ['textScale', 'textScale'],
      ['grid', 'grid'],
      ['shade', 'shade'],
      ['videoSelect', 'video']
    ];
    for (const [domId, key] of settingInputs) {
      $(domId).addEventListener('input', () => applySettingChange(key, $(domId).value));
    }

    $('uppercaseHook').onchange = () => applySettingChange('uppercaseHook', $('uppercaseHook').checked);
    $('progressBar').onchange = () => applySettingChange('progressBar', $('progressBar').checked);

    $('rotate').onchange = () => {
      state.rotate = $('rotate').checked;
      syncControls();
      renderList();
      drawCurrent(state.scrubT);
      changed();
    };

    $('safeZoneToggle').onchange = () => {
      state.safeZones = $('safeZoneToggle').checked;
      drawCurrent(state.scrubT);
    };

    $('scrubber').oninput = () => {
      if (state.playing) cancelPlay();
      const dur = Number(state.rows.length ? value(state.current, 'duration') : state.base.duration) || 8;
      drawCurrent(Number($('scrubber').value) * dur);
    };

    $('shuffleOne').onclick = shuffleSingleReel;
    $('remixBatchBtn').onclick = remixEntireBatch;

    $('applyAll').onclick = () => {
      const currentOpts = options(state.current);
      state.rotate = false;
      for (const k of Object.keys(baseDefaults)) {
        state.base[k] = currentOpts[k];
      }
      state.rows.forEach(r => { r.cfg = {}; });
      syncControls();
      renderList();
      drawCurrent(state.scrubT);
      changed();
      status('Todos los reels ahora comparten este diseño.');
      toast('Estilo aplicado a todo el lote');
    };

    $('resetOne').onclick = () => {
      if (!state.rows.length) return;
      state.rows[state.current].cfg = {};
      syncControls();
      renderList();
      drawCurrent(state.scrubT);
      changed();
      toast('Reel restablecido');
    };

    // Inline editor
    const bindEditorField = (domId, prop, counterId) => {
      $(domId).addEventListener('input', () => {
        const r = state.rows[state.current];
        if (!r) return;
        r[prop] = $(domId).value;
        if (counterId) $(counterId).textContent = String(r[prop].length);
        renderList();
        drawCurrent(state.scrubT);
        changed();
      });
    };
    bindEditorField('editBadge', 'badge');
    bindEditorField('editHook', 'hook', 'hookChars');
    bindEditorField('editReveal', 'reveal', 'revealChars');
    bindEditorField('editDescription', 'description');
    bindEditorField('editHashtags', 'hashtags');

    $('copyCaptionBtn').onclick = async () => {
      const r = state.rows[state.current];
      if (!r) return;
      const text = [r.description, r.hashtags].filter(Boolean).join('\n\n').trim();
      if (!text) { toast('Este reel no tiene descripción ni hashtags'); return; }
      try {
        await navigator.clipboard.writeText(text);
        toast('Caption y hashtags copiados');
      } catch {
        toast('No se pudo acceder al portapapeles');
      }
    };

    $('addReelBtn').onclick = addBlankReel;
    $('reelSearch').oninput = () => {
      state.searchQuery = $('reelSearch').value;
      renderList();
    };

    $('quickDemoBtn').onclick = () => {
      if (!window.ReelsIdeaLibrary) return;
      const ideas = window.ReelsIdeaLibrary.pick('all', 6);
      state.rotate = true;
      loadRows(ideas.map((x, idx) => ({ ...x, badge: `EJEMPLO ${idx + 1}` })));
      toast('6 reels de ejemplo listos con estilos distintos');
    };

    // CSV & Project JSON
    $('csvFile').onchange = async e => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        loadRows(parseCSV(await f.text()));
        state.projectName = f.name.replace(/\.csv$/i, '');
        status(`Se importaron ${state.rows.length} frases desde ${f.name}.`);
        toast(`${state.rows.length} reels importados`);
      } catch (err) {
        status(err.message || 'No se pudo leer el CSV.');
      }
      e.target.value = '';
    };

    $('exportCsvBtn').onclick = exportCSV;
    $('saveProject').onclick = () => {
      download(new Blob([JSON.stringify(project(), null, 2)], { type: 'application/json' }), 'proyecto-reels.json');
      status('Proyecto JSON guardado en este dispositivo.');
    };

    $('projectFile').onchange = async e => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const p = JSON.parse(await f.text());
        if (!Array.isArray(p.rows)) throw Error('El JSON no contiene una lista rows.');
        state.projectName = p.name || f.name;
        state.handle = p.handle || '';
        state.rotate = p.rotateStyles !== undefined ? Boolean(p.rotateStyles) : true;
        state.varietySeed = Number(p.varietySeed) || 0;
        state.base = { ...baseDefaults, ...p.defaults };
        loadRows(p.rows);
        toast('Proyecto abierto');
      } catch (err) {
        status('No se pudo abrir el proyecto: ' + err.message);
      }
      e.target.value = '';
    };

    // Videos & Dropzone
    $('videoFiles').onchange = e => {
      if (e.target.files.length) handleVideoFiles(e.target.files);
      e.target.value = '';
    };

    const dz = $('videoDropZone');
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', e => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer?.files?.length) handleVideoFiles(e.dataTransfer.files);
    });

    $('autoAssignVideos').onclick = () => {
      if (!state.videos.length) { toast('Primero sube al menos un video'); return; }
      state.rotate = true;
      state.varietySeed++;
      if (!state.rows.length) {
        const ideas = window.ReelsIdeaLibrary
          ? window.ReelsIdeaLibrary.pick('all', state.videos.length)
          : state.videos.map((v, idx) => ({
              hook: `Video ${idx + 1}: idea principal aquí`,
              reveal: `Edita este texto para ${v.name}`,
              description: '',
              hashtags: '#reels'
            }));
        state.rows = ideas.map((idea, idx) => ({
          id: idea.id || `vid-${idx + 1}`,
          badge: idea.topic ? idea.topic.split(' ')[0].toUpperCase() : `REEL ${idx + 1}`,
          hook: idea.hook,
          reveal: idea.reveal,
          description: idea.description || '',
          hashtags: idea.hashtags || '',
          cfg: { video: String(idx % state.videos.length) }
        }));
        state.current = 0;
        $('to').value = String(state.rows.length);
      } else {
        state.rows.forEach((r, i) => {
          r.cfg = { video: String(i % state.videos.length) };
        });
      }
      refreshAll();
      loadVideo(state.current).then(() => drawCurrent(0));
      changed();
      toast('Videos distribuidos y estilos re-variados');
    };

    $('clearVideos').onclick = () => {
      state.videos.forEach(v => URL.revokeObjectURL(v.url));
      state.videos = [];
      video.removeAttribute('src');
      state.rows.forEach(r => { if (r.cfg) delete r.cfg.video; });
      updateVideoLibraryUI();
      refreshAll();
      changed();
    };

    // Audio
    $('audioFile').onchange = e => {
      const f = e.target.files[0];
      if (!f) return;
      if (state.audio?.url) URL.revokeObjectURL(state.audio.url);
      const url = URL.createObjectURL(f);
      state.audio = { name: f.name, url };
      audio.src = url;
      audio.load();
      $('audioName').textContent = f.name;
      toast('Audio de fondo cargado');
      e.target.value = '';
    };

    $('clearAudio').onclick = () => {
      if (state.audio?.url) URL.revokeObjectURL(state.audio.url);
      state.audio = null;
      audio.pause();
      audio.removeAttribute('src');
      $('audioName').textContent = 'Sin audio';
    };

    $('audioVolume').oninput = () => {
      state.audioVolume = Number($('audioVolume').value);
      updateLabels();
      if (audioGraph) setAudioMonitor(state.playing);
    };

    // Navigation & Handle
    $('prev').onclick = () => go(state.current - 1);
    $('next').onclick = () => go(state.current + 1);
    $('play').onclick = startPreview;
    $('handle').oninput = () => {
      state.handle = $('handle').value;
      $('profileName').textContent = state.handle || 'Tu cuenta';
      $('profileAvatar').textContent = (state.handle.replace(/^@/, '')[0] || '@').toUpperCase();
      drawCurrent(state.scrubT);
      changed();
    };

    // Idea Library & Gemini
    const ideaTopic = $('ideaTopic');
    const ideaCount = $('ideaCount');
    const ideaStatus = $('ideaStatus');

    for (const theme of window.ReelsIdeaLibrary.themes) {
      ideaTopic.append(new Option(`${theme.label} · ${theme.count} ideas`, theme.id));
    }
    const updateIdeaLimit = () => {
      const theme = window.ReelsIdeaLibrary.themes.find(t => t.id === ideaTopic.value);
      const max = theme ? theme.count : window.ReelsIdeaLibrary.total;
      ideaCount.max = String(max);
      if (Number(ideaCount.value) > max) ideaCount.value = String(max);
      $('ideaTotal').textContent = `${window.ReelsIdeaLibrary.total.toLocaleString('es-AR')} ideas · ${window.ReelsIdeaLibrary.themes.length} temas`;
    };
    ideaTopic.onchange = updateIdeaLimit;
    updateIdeaLimit();

    const addIdeasToProject = (ideas, source) => {
      if (!ideas.length) throw Error('No llegaron ideas para agregar.');
      const formatted = ideas.map((x, idx) => ({
        ...x,
        badge: x.topic ? x.topic.split(' ')[0].toUpperCase() : `IDEA ${state.rows.length + idx + 1}`
      }));
      loadRows([...state.rows, ...formatted]);
      state.projectName = 'ideas-' + new Date().toISOString().slice(0, 10);
      ideaStatus.textContent = `Se agregaron ${ideas.length} ideas de ${source}.`;
      status(`Listas ${ideas.length} frases nuevas con estilos variados.`);
      toast(`${ideas.length} ideas agregadas`);
    };

    $('useLibrary').onclick = () => {
      try {
        const ideas = window.ReelsIdeaLibrary.pick(ideaTopic.value, Number(ideaCount.value));
        addIdeasToProject(ideas, 'la biblioteca local');
      } catch (err) {
        ideaStatus.textContent = err.message;
      }
    };

    $('downloadBank').onclick = () => {
      download(new Blob([window.ReelsIdeaLibrary.csv()], { type: 'text/csv;charset=utf-8' }), 'biblioteca-ideas-1200.csv');
    };

    $('generateAI').onclick = async () => {
      const count = clamp(Number(ideaCount.value) || 12, 1, 25);
      $('generateAI').disabled = true;
      ideaStatus.textContent = `Gemini está creando hasta ${count} ideas…`;
      try {
        const res = await fetch('/api/generate-ideas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ topic: ideaTopic.value, count, brief: $('ideaBrief').value.trim() })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Error(data.error || `El generador respondió ${res.status}.`);
        addIdeasToProject(data.ideas || [], `Gemini 2.5 Flash (${data.model || 'Aurora'})`);
      } catch (err) {
        ideaStatus.textContent = `No se pudo conectar con el generador: ${err.message}. Para IA, ejecuta node server.mjs.`;
      } finally {
        $('generateAI').disabled = false;
      }
    };

    fetch('/api/status').then(r => r.ok ? r.json() : null).then(info => {
      if (!info) return;
      ideaStatus.textContent = info.geminiReady
        ? 'Aurora detectó la clave; Gemini 2.5 Flash está listo para generar ideas.'
        : 'Servidor local activo; falta GEMINI_API_KEY en Aurora. El banco local de 1.200 ideas sigue disponible.';
    }).catch(() => {});

    // Export batch
    $('stop').onclick = () => {
      state.stop = true;
      status('Deteniendo después del reel actual…');
    };

    $('export').onclick = async () => {
      if (!state.rows.length) {
        status('Sube videos o importa frases antes de exportar.');
        return;
      }
      if (!canvas.captureStream || !window.MediaRecorder) {
        status('Este navegador no soporta grabación WebM. Usa Chrome o Edge de escritorio.');
        return;
      }
      const from = clamp(Number($('from').value) || 1, 1, state.rows.length) - 1;
      const to = clamp(Number($('to').value) || state.rows.length, 1, state.rows.length) - 1;
      if (to < from) {
        status('El reel final debe ser igual o mayor al inicial.');
        return;
      }

      state.exporting = true;
      state.stop = false;
      cancelPlay();
      $('export').disabled = true;
      $('stop').disabled = false;
      $('progress').value = 0;

      const quality = $('exportQuality').value;
      const blobs = [];

      try {
        for (let i = from; i <= to && !state.stop; i++) {
          state.current = i;
          setCounter();
          renderList();
          syncControls();
          status(`Grabando reel ${i + 1} de ${to + 1} (${P.templateById[value(i, 'style')]?.label || ''})…`);

          const blob = await recordOne(i, quality);
          const filename = `reel-${String(i + 1).padStart(3, '0')}.webm`;
          const row = state.rows[i] || {};
          blobs.push({ blob, filename, index: i, row });
          download(blob, filename);

          const pct = Math.round(((i - from + 1) / (to - from + 1)) * 100);
          $('progress').value = pct;
          await new Promise(resolve => setTimeout(resolve, 350));
        }

        const manifest = {
          ...project(),
          exports: blobs.map(x => ({
            filename: x.filename,
            index: x.index + 1,
            mime: x.blob.type,
            size: x.blob.size
          }))
        };
        download(new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }), 'reels-manifest.json');
        emit('reels:exported', { project: manifest, files: blobs });
        if (window.parent && window.parent !== window) {
          try { window.parent.postMessage({ type: 'karen:reels-exported', project: manifest, files: blobs }, '*'); } catch {}
        }
        status(`Exportados ${blobs.length} video(s) WebM y reels-manifest.json.`);
        toast(`¡${blobs.length} reel(s) exportados!`);
      } catch (err) {
        status('Error al exportar: ' + err.message);
      } finally {
        state.exporting = false;
        $('export').disabled = false;
        $('stop').disabled = true;
        state.stop = false;
        canvas.width = 1080;
        canvas.height = 1920;
        drawCurrent(0);
      }
    };

    // Native Help Dialog
    const dialog = $('helpDialog');
    $('help').onclick = () => dialog.showModal();
    $('closeHelp').onclick = () => dialog.close();
    $('closeHelp2').onclick = () => dialog.close();
    dialog.addEventListener('click', e => {
      const rect = dialog.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
        dialog.close();
      }
    });
  }

  async function loadVideosFromUrls(items = [], { replace = false } = {}) {
    if (replace) {
      while (state.videos.length) removeVideo(0);
    }
    const fetchedFiles = [];
    const uploadIds = [];
    for (const item of items) {
      const url = typeof item === 'string' ? item : item?.url;
      const name = (typeof item === 'object' && item?.name) || `video_${fetchedFiles.length + 1}.mp4`;
      if (!url) continue;
      try {
        const resp = await fetch(url);
        if (!resp.ok) continue;
        const blob = await resp.blob();
        const file = new File([blob], name, { type: blob.type || 'video/mp4' });
        fetchedFiles.push(file);
        uploadIds.push(item?.uploadId || null);
      } catch {}
    }
    if (fetchedFiles.length) {
      const startIdx = state.videos.length;
      await handleVideoFiles(fetchedFiles);
      fetchedFiles.forEach((_, idx) => {
        if (state.videos[startIdx + idx] && uploadIds[idx]) {
          state.videos[startIdx + idx].sourceUploadId = uploadIds[idx];
        }
      });
    }
    return fetchedFiles.length;
  }

  function setHandle(nextHandle) {
    state.handle = String(nextHandle || '').trim();
    if ($('handle')) $('handle').value = state.handle;
    if ($('profileName')) $('profileName').textContent = state.handle || 'Tu cuenta';
    drawCurrent(state.scrubT);
    changed();
  }

  async function exportBatch({ fromIndex = 0, toIndex = null, downloadLocal = true } = {}) {
    if (!state.rows.length) throw new Error('No hay guiones/reels cargados.');
    if (!canvas.captureStream || !window.MediaRecorder) throw new Error('Este navegador no soporta grabación WebM.');
    const from = clamp(fromIndex, 0, state.rows.length - 1);
    const to = clamp(toIndex ?? (state.rows.length - 1), from, state.rows.length - 1);

    state.exporting = true;
    state.stop = false;
    cancelPlay();
    $('export').disabled = true;
    $('stop').disabled = false;
    $('progress').value = 0;

    const quality = $('exportQuality').value || '1080x1920@30';
    const blobs = [];
    try {
      for (let i = from; i <= to && !state.stop; i++) {
        state.current = i;
        setCounter();
        renderList();
        syncControls();
        status(`Produciendo reel ${i + 1} de ${to + 1}…`);
        const blob = await recordOne(i, quality);
        const filename = `reel-${String(i + 1).padStart(3, '0')}.webm`;
        const row = state.rows[i] || {};
        const vidIdx = value(i, 'video');
        const vidObj = vidIdx === 'auto' ? state.videos[i % Math.max(1, state.videos.length)] : state.videos[Number(vidIdx)];
        blobs.push({ blob, filename, index: i, row, sourceUploadId: vidObj?.sourceUploadId || null });
        if (downloadLocal) download(blob, filename);
        $('progress').value = Math.round(((i - from + 1) / (to - from + 1)) * 100);
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      const manifest = { ...project(), exports: blobs.map(x => ({ filename: x.filename, index: x.index + 1, mime: x.blob.type, size: x.blob.size })) };
      if (downloadLocal) download(new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }), 'reels-manifest.json');
      emit('reels:exported', { project: manifest, files: blobs });
      status(`Producidos ${blobs.length} reel(s).`);
      return { project: manifest, files: blobs };
    } finally {
      state.exporting = false;
      $('export').disabled = false;
      $('stop').disabled = true;
      state.stop = false;
      canvas.width = 1080;
      canvas.height = 1920;
      drawCurrent(0);
    }
  }

  /* Boot */
  restoreLocal();
  initSelects();
  bindEvents();
  updateVideoLibraryUI();
  refreshAll();
  if (state.rows.length) {
    loadVideo(state.current).then(() => drawCurrent(0));
  } else {
    drawCurrent(0);
  }

  window.ReelsFactory = Object.freeze({
    loadRows,
    loadVideosFromUrls,
    setHandle,
    exportBatch,
    getVideos() { return [...state.videos]; },
    getProject: project,
    setGlobalConfig(config) {
      state.base = { ...state.base, ...config };
      state.rows.forEach(r => { r.cfg = {}; });
      syncControls();
      renderList();
      drawCurrent(0);
      changed();
    },
    onChange(fn) {
      window.addEventListener('reels:project-change', e => fn(e.detail));
    },
    getRows() {
      return project().rows;
    }
  });
})();
