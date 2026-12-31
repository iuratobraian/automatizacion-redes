(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const video = $('bgVideo');
  const audio = $('bgAudio');
  const P = window.ReelPresets;
  const R = window.ReelRenderer;
  const SFX = window.ReelSFX;

  const MIN_AUTO_IMAGES = 5;
  const CLIP_TX_DURATION = 0.75;

  // Canvas ligero para congelar el último fotograma del clip saliente durante una transición
  const prevFrameCanvas = document.createElement('canvas');
  prevFrameCanvas.width = 540;
  prevFrameCanvas.height = 960;
  const prevFrameCtx = prevFrameCanvas.getContext('2d');
  let prevFrameReady = false;

  const baseDefaults = {
    style: 'editorial',
    palette: 'auto',
    font: 'playfair',
    bodyFont: 'auto',
    textMode: 'two-act',
    textEffect: 'clean',
    transition: 'fade-up',
    framing: 'ken-burns',
    cameraMotion: 'auto',
    sceneTransition: 'none',
    clipTransition: 'crossfade',
    clipTransitionDur: 0.75,
    clipSfx: 'auto',
    textSfx: 'pop',
    sfxVolume: 0.75,
    bgEffect: 'vignette',
    colorGrade: 'warm-cine',
    duration: 8,
    speed: 1, // antes 0.75: los videos subidos salían en cámara lenta
    position: 'center',
    textScale: 1,
    grid: 0.15,
    shade: 0.48,
    uppercaseHook: false,
    progressBar: true,
    video: 'auto'
  };

  const FLAGSHIP_FAVORITES = ['glass-float', 'ivory-card', 'editorial', 'blush-script', 'hairline-noir', 'emerald-bar'];
  const AGENCY_LOCAL_ORIGIN = 'http://127.0.0.1:5680';
  const CLIENT_LOGOS_KEY = 'reels-factory-client-logos-v1';

  async function localApiFetch(pathname, init = {}) {
    const isFile = window.location.protocol === 'file:';
    const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    const urls = isFile
      ? [`${AGENCY_LOCAL_ORIGIN}${pathname}`]
      : isLocalHost
        ? [pathname, `${AGENCY_LOCAL_ORIGIN}${pathname}`]
        : [pathname, `${AGENCY_LOCAL_ORIGIN}${pathname}`];

    const authToken = (() => { try { return localStorage.getItem('karen_admin_token') || localStorage.getItem('karen_admin_bridge_token') || ''; } catch { return ''; } })();
    const requestInit = { ...init, headers: { ...(init.headers || {}), ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) } };
    let lastRes = null;
    let lastErr = null;
    for (let idx = 0; idx < urls.length; idx++) {
      const target = urls[idx];
      try {
        const res = await fetch(target, requestInit);
        if (res.ok) return { res, baseUrl: target.startsWith('http') ? AGENCY_LOCAL_ORIGIN : '' };
        const cloneText = await res.clone().text().catch(() => '');
        const shouldFallback = idx === 0 && urls.length > 1 && (res.status === 404 || res.status === 503 || /vercel|no configurada/i.test(cloneText));
        if (!shouldFallback) return { res, baseUrl: target.startsWith('http') ? AGENCY_LOCAL_ORIGIN : '' };
        lastRes = res;
      } catch (err) {
        lastErr = err;
      }
    }
    if (lastRes) return { res: lastRes, baseUrl: '' };
    throw lastErr || new Error('No se pudo conectar con el servidor local de la agencia (puerto 5680).');
  }
  window.__reelsLocalApiFetch = localApiFetch;

  /* Biblioteca en el servidor: plantillas (editadas, creadas, bloqueadas, eliminadas) y guiones propios.
   * Se guarda en la PC (puente) y en la nube (Vercel/Supabase), con cola de reintentos y fusión segura. */
  (() => {
    const LIB_TS_KEY = 'reels-factory-library-updated-v1';
    const PENDING_PUSH_KEY = 'reels-factory-pending-db-push-v1';
    const PATH = '/api/agency/admin/factory-library';
    const SCRIPTS_PATH = '/api/agency/admin/factory-library/scripts';
    const tokenFor = local => {
      try {
        return (local ? localStorage.getItem('karen_admin_bridge_token') : localStorage.getItem('karen_admin_token'))
          || localStorage.getItem('karen_admin_token')
          || localStorage.getItem('karen_admin_bridge_token')
          || '';
      } catch { return ''; }
    };
    const isLocalPage = window.location.protocol === 'file:' || window.location.origin === AGENCY_LOCAL_ORIGIN;
    const targets = () => {
      const list = [];
      if (window.location.protocol !== 'file:') list.push({ url: PATH, scriptsUrl: SCRIPTS_PATH, local: window.location.origin === AGENCY_LOCAL_ORIGIN, label: window.location.origin === AGENCY_LOCAL_ORIGIN ? 'PC' : 'Nube' });
      if (!isLocalPage) list.push({ url: `${AGENCY_LOCAL_ORIGIN}${PATH}`, scriptsUrl: `${AGENCY_LOCAL_ORIGIN}${SCRIPTS_PATH}`, local: true, label: 'PC' });
      else if (window.location.protocol === 'file:') list.push({ url: `${AGENCY_LOCAL_ORIGIN}${PATH}`, scriptsUrl: `${AGENCY_LOCAL_ORIGIN}${SCRIPTS_PATH}`, local: true, label: 'PC' });
      return list;
    };
    const authHeaders = local => {
      const t = tokenFor(local);
      return t ? { authorization: `Bearer ${t}`, 'x-client-token': t } : {};
    };
    const snapshot = () => ({
      templates: window.ReelPresets?.exportLibrary?.() || null,
      scripts: window.ReelsIdeaLibrary?.exportScripts?.() || null
    });
    const setSyncBadge = (text, ok = true) => {
      for (const id of ['dbSyncBadge', 'dbSyncBadgeBrowser']) {
        const el = document.getElementById(id);
        if (!el) continue;
        el.textContent = text;
        el.style.color = ok ? '#86efac' : '#fde68a';
      }
    };
    let pushTimer = null;
    let applying = false;

    function queuePendingPush(payload) {
      try {
        const q = JSON.parse(localStorage.getItem(PENDING_PUSH_KEY) || '[]');
        q.push(payload);
        localStorage.setItem(PENDING_PUSH_KEY, JSON.stringify(q.slice(-20)));
      } catch {}
    }

    async function flushPendingPushes() {
      let q = [];
      try { q = JSON.parse(localStorage.getItem(PENDING_PUSH_KEY) || '[]'); } catch { q = []; }
      if (!Array.isArray(q) || !q.length) return;
      const remaining = [];
      for (const item of q) {
        const res = await pushScriptsToDb(item, { skipQueue: true });
        if (!res.ok) remaining.push(item);
      }
      try { localStorage.setItem(PENDING_PUSH_KEY, JSON.stringify(remaining)); } catch {}
    }

    async function pushScriptsToDb(payload, { skipQueue = false } = {}) {
      if (!payload || !Array.isArray(payload.items) || !payload.items.length) return { ok: false, savedTo: [] };
      const body = JSON.stringify({
        listId: payload.listId,
        label: payload.label,
        source: payload.source || 'csv',
        items: payload.items
      });
      const results = await Promise.all(targets().map(async t => {
        try {
          const r = await fetch(t.scriptsUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...authHeaders(t.local) },
            body
          });
          if (!r.ok) return { ok: false, label: t.label, status: r.status };
          const data = await r.json().catch(() => ({}));
          if (data.updatedAt) { try { localStorage.setItem(LIB_TS_KEY, data.updatedAt); } catch {} }
          return { ok: Boolean(data.success), label: t.label, data };
        } catch {
          return { ok: false, label: t.label, status: 0 };
        }
      }));
      const savedTo = results.filter(x => x.ok).map(x => x.label);
      if (savedTo.length) {
        setSyncBadge(`🟢 Guardado en BD (${savedTo.join(' + ')})`, true);
        return { ok: true, savedTo, results };
      }
      if (!skipQueue) queuePendingPush(payload);
      const needsAuth = results.some(x => x.status === 401);
      setSyncBadge(needsAuth ? '🟡 Guardado local · iniciá sesión admin para sincronizar' : '🟡 Guardado local · pendiente de sincronizar', false);
      return { ok: false, savedTo: [], needsAuth, results };
    }

    async function pushLibrarySnapshot(ts = new Date().toISOString()) {
      try { localStorage.setItem(LIB_TS_KEY, ts); } catch {}
      const body = JSON.stringify({ library: { ...snapshot(), updatedAt: ts } });
      const results = await Promise.all(targets().map(async t => {
        try {
          const r = await fetch(t.url, { method: 'PUT', headers: { 'content-type': 'application/json', ...authHeaders(t.local) }, body });
          return r.ok ? t.label : null;
        } catch { return null; }
      }));
      const okLabels = results.filter(Boolean);
      if (okLabels.length) setSyncBadge(`🟢 BD sincronizada (${okLabels.join(' + ')})`, true);
      return okLabels;
    }

    function schedulePush() {
      if (applying) return;
      const ts = new Date().toISOString();
      try { localStorage.setItem(LIB_TS_KEY, ts); } catch {}
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => { pushLibrarySnapshot(ts).catch(() => {}); }, 1200);
    }

    async function pull() {
      await flushPendingPushes();
      const results = await Promise.all(targets().map(t =>
        fetch(t.url, { headers: authHeaders(t.local) }).then(r => (r.ok ? r.json() : null)).catch(() => null)));
      const valid = results.map(r => r?.library).filter(l => l?.updatedAt);
      const newest = valid.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
      let localTs = '';
      try { localTs = localStorage.getItem(LIB_TS_KEY) || ''; } catch {}
      const localLists = window.ReelsIdeaLibrary?.getCustomLists?.() || [];
      if (!newest) {
        if (localTs || localLists.length) await pushLibrarySnapshot();
        return;
      }
      applying = true;
      const changedTpl = window.ReelPresets?.importLibrary?.(newest.templates);
      const changedScripts = window.ReelsIdeaLibrary?.importScripts?.(newest.scripts);
      try { localStorage.setItem(LIB_TS_KEY, newest.updatedAt); } catch {}
      applying = false;
      setSyncBadge('🟢 BD conectada', true);
      // Si hay listas locales que el servidor todavía no tenía, subirlas sin perder nada
      if (localLists.length && (!newest.scripts?.customLists?.length || String(localTs) > String(newest.updatedAt))) {
        await pushLibrarySnapshot();
      }
      if (changedTpl && !sessionStorage.getItem('reels-lib-reloaded')) {
        sessionStorage.setItem('reels-lib-reloaded', '1');
        location.reload();
      } else if (changedScripts) {
        window.dispatchEvent(new CustomEvent('reels-scripts-library-refresh'));
      }
    }

    async function deleteListFromDb(listId) {
      if (!listId) return;
      const suffix = `/lists/${encodeURIComponent(listId)}`;
      await Promise.all(targets().map(t =>
        fetch(`${t.url}${suffix}`, { method: 'DELETE', headers: authHeaders(t.local) }).catch(() => null)));
    }

    window.__reelsSyncDb = { pushScriptsToDb, pushLibrarySnapshot, deleteListFromDb, pull };
    window.addEventListener('reels-template-library-changed', schedulePush);
    window.addEventListener('reels-scripts-library-changed', schedulePush);
    setTimeout(() => { pull().catch(() => {}); }, 700);
  })();

  const state = {
    rows: [],
    current: 0,
    base: { ...baseDefaults },
    handle: '',
    watermarkSize: 14,
    clientLogoDataUrl: '',
    clientLogoImg: null,
    logoSize: 74,
    logoOpacity: 0.85,
    clientContext: null,
    rotate: true,
    onlyFavorites: false,
    favorites: [],
    tplFilter: 'all',
    varietySeed: 0,
    dynamicBeats: true,
    autoMotionKit: true,
    // Modo fábrica: cada contenido nuevo genera reels solos y (opcional) se exportan solos.
    factoryMode: true,
    autoExport: true,
    premiumMode: true,
    motionAutopilot: true,
    safeZones: false,
    videos: [],
    images: [],
    audio: null,
    audioVolume: 0.72,
    audioFade: false,
    musicClips: [],
    mix: { video: 1, voice: 1 },
    playing: false,
    exporting: false,
    stop: false,
    raf: 0,
    scrubT: 0,
    tlZoom: 1,
    tlMediaCollapsed: (() => { try { return localStorage.getItem('fabrica_tl_media_collapsed') === '1'; } catch { return false; } })(),
    tlMediaCompact: (() => { try { return localStorage.getItem('fabrica_tl_media_compact') === '1'; } catch { return false; } })(),
    searchQuery: '',
    projectName: 'Proyecto de reels',
    // Edición directa en vista previa
    selectedElement: null,
    hoveredElement: null,
    lastHitBoxes: {},
    snapX: false,
    snapY: false,
    editingInlineField: null,
    // Timeline & Trimmer de clips
    selectedClipIdx: 0,
    selectedClipIndices: new Set(),
    selectedTimelineLayers: new Set(),
    trimPlayheadSec: 0,
    activeTimelineClipIdx: -1,
    activeVideoUrl: '',
    lastSfxClipIdx: -1,
    lastTextSfxPhase: ''
  };

  let toastTimer = 0;
  let audioGraph = null;

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  window.__reelsToast = msg => toast(msg);

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function status(msg) {
    $('status').textContent = msg;
  }

  function emit(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }

  function allowedTemplatePool() {
    if (state.onlyFavorites && state.favorites.length > 0) {
      // Favoritas que sigan existiendo y no estén bloqueadas
      const favs = state.favorites.filter(id => P.templateById[id] && !P.isBlocked?.(id) && P.templates.some(t => t.id === id));
      return favs.length ? favs : null;
    }
    return null;
  }

  function cfgFor(i) {
    return state.rows[i]?.cfg || {};
  }

  function autoConfigFor(i) {
    if (!state.rotate && !(state.onlyFavorites && state.favorites.length > 0)) return {};
    const row = state.rows[i] || null;
    if (typeof P.configForScript === 'function') {
      return P.configForScript(row, i, state.varietySeed, allowedTemplatePool());
    }
    return P.curatedConfigForIndex(i, state.varietySeed, allowedTemplatePool());
  }

  function value(i, k) {
    const rowCfg = cfgFor(i);
    if (state.onlyFavorites && state.favorites.length > 0 && k === 'style') {
      if (Object.hasOwn(rowCfg, 'style') && state.favorites.includes(rowCfg.style)) return rowCfg.style;
      const autoCfg = autoConfigFor(i);
      if (Object.hasOwn(autoCfg, 'style') && state.favorites.includes(autoCfg.style)) return autoCfg.style;
      const favPool = allowedTemplatePool() || state.favorites;
      return favPool[i % favPool.length];
    }
    if (Object.hasOwn(rowCfg, k)) return rowCfg[k];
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
    const cfg = state.rows[i]?.cfg || {};
    out.cleanPhotosOnly = cfg.cleanPhotosOnly === true;
    out.handle = state.handle;
    out.dynamicBeats = cfg.cleanPhotosOnly === true ? (cfg.beatsOn === true) : (state.dynamicBeats === true);
    if (window.StudioItems) {
      out.beats = window.StudioItems.beats(i);
      out.dynamicBeats = out.beats.length > 0;
    }
    out.topicId = state.rows[i]?.topicId || state.clientContext?.topic || '';
    out.varietySeed = state.varietySeed;
    out.watermarkSize = state.watermarkSize;
    out.clientLogoImg = state.clientLogoImg;
    out.logoSize = state.logoSize;
    out.logoOpacity = state.logoOpacity;
    out.layoutOverrides = cfg.layoutOverrides || null;
    const lt = autoLongTiming(i);
    if (lt) Object.assign(out, { hookStart: lt.hookStart, hookDuration: lt.hookDuration, revealStart: lt.revealStart, revealDuration: lt.revealDuration });
    if (cfg.hookStart !== undefined) out.hookStart = cfg.hookStart;
    if (cfg.hookDuration !== undefined) out.hookDuration = cfg.hookDuration;
    if (cfg.revealStart !== undefined) out.revealStart = cfg.revealStart;
    if (cfg.revealDuration !== undefined) out.revealDuration = cfg.revealDuration;
    if (cfg.hookStyle) out.hookStyle = cfg.hookStyle;
    if (cfg.revealStyle) out.revealStyle = cfg.revealStyle;
    refitAutoRevealStages(i);
    if (Array.isArray(cfg.extraTexts)) out.extraTexts = state.rows[i].cfg.extraTexts;
    // Zonas ocupadas por Motion Studio: la colocación dinámica del texto las esquiva
    // Efectos de dinamismo opcionales del reel y los momentos exactos de cada corte
    out.dyn = state.rows[i]?.cfg?.dyn || null;
    // BPM de la música elegida (0 si no hay): el "zoom al pulso" late solo con música y a su ritmo
    out.musicBpm = state.audio?.library ? currentMusicBpm() : 0;
    if (out.dyn) {
      let acc = 0;
      out.cutTimes = mediaTimelineEntries(i).map((entry, k) => { const at = acc; acc += entry.duration; return k ? at : null; }).filter(v => v !== null);
    }
    out.fxZones = (state.rows[i]?.cfg?.dynamicFx || []).map(f => ({
      start: Number(f.start) || 0,
      end: (Number(f.start) || 0) + (Number(f.duration) || 2),
      y: Number.isFinite(Number(f.y)) ? Number(f.y) : 0.5
    }));
    if (Array.isArray(cfg.stickers)) out.stickers = cfg.stickers;
    const clips = state.rows[i]?.clips;
    if (Array.isArray(clips) && clips.length > 0) {
      out.duration = effectiveReelDuration(i);
    }
    return out;
  }

  function ensureAudioGraph(forceForSfx = false) {
    if (!state.audio && !forceForSfx) return null;
    if (!audioGraph) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      const ac = new AudioCtx();
      // Limitador maestro suave para evitar saturación o distorsión cuando coinciden voz, música y SFX
      const limiter = ac.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;

      const musicExportGain = ac.createGain();
      const musicMonitorGain = ac.createGain();
      const sfxExportGain = ac.createGain();
      const sfxMonitorGain = ac.createGain();
      const dest = ac.createMediaStreamDestination();
      limiter.connect(dest);

      musicExportGain.connect(limiter);
      musicMonitorGain.connect(ac.destination);
      const voiceExportGain = ac.createGain();
      const voiceMonitorGain = ac.createGain();
      voiceExportGain.connect(limiter);
      voiceMonitorGain.connect(ac.destination);
      try {
        const voiceSource = ac.createMediaElementSource($('voiceAudio'));
        voiceSource.connect(voiceExportGain);
        voiceSource.connect(voiceMonitorGain);
      } catch (_) {}
      sfxExportGain.connect(limiter);
      sfxMonitorGain.connect(ac.destination);

      let mediaSource = null;
      let videoSource = null;
      try {
        mediaSource = ac.createMediaElementSource(audio);
        mediaSource.connect(musicExportGain);
        mediaSource.connect(musicMonitorGain);
      } catch (_) {}
      const videoExportGain = ac.createGain();
      const videoMonitorGain = ac.createGain();
      videoExportGain.connect(limiter);
      videoMonitorGain.connect(ac.destination);
      try {
        videoSource = ac.createMediaElementSource(video);
        videoSource.connect(videoExportGain);
        videoSource.connect(videoMonitorGain);
        // Audio de origen gestionado por Web Audio para monitorizarlo y exportarlo.
        video.muted = false;
      } catch (_) {}

      audioGraph = {
        ac,
        mediaSource,
        videoSource,
        exportGain: musicExportGain,
        monitorGain: musicMonitorGain,
        videoExportGain,
        videoMonitorGain,
        voiceExportGain,
        voiceMonitorGain,
        sfxExportGain,
        sfxMonitorGain,
        dest
      };
    }
    // Los videos de la línea de tiempo también pueden traer voz o ambiente.
    // Se conectan al mismo bus que el fondo para que su pista llegue al preview
    // y al MediaStream de exportación.
    for (const vEntry of state.videos) connectClipVideoAudio(vEntry);
    if (audioGraph.ac.state === 'suspended') {
      audioGraph.ac.resume().catch(() => {});
    }
    return audioGraph;
  }

  function setAudioMonitor(monitoring) {
    if (!audioGraph) return;
    audioGraph.exportGain.gain.value = state.audio ? state.audioVolume : 0;
    audioGraph.monitorGain.gain.value = (monitoring && state.audio) ? state.audioVolume : 0;
    // Este bus sirve tanto al video base como a los videos de la línea de tiempo.
    // El clip activo es el único que se reproduce, por lo que no hay que apagar
    // el bus cuando el reel usa varios clips.
    audioGraph.videoExportGain.gain.value = state.mix.video;
    audioGraph.videoMonitorGain.gain.value = monitoring ? state.mix.video : 0;
    audioGraph.sfxExportGain.gain.value = 1;
    audioGraph.sfxMonitorGain.gain.value = monitoring ? 1 : 0;
  }

  function triggerTransitionSfx(sfxId, transitionId, volume, monitoring) {
    if (!SFX || !sfxId || sfxId === 'none' || transitionId === 'none') return;
    const ag = ensureAudioGraph(true);
    if (!ag) return;
    setAudioMonitor(monitoring);
    SFX.playOnContext(ag.ac, ag.sfxExportGain, sfxId, transitionId, volume);
    if (monitoring) {
      SFX.playOnContext(ag.ac, ag.sfxMonitorGain, sfxId, transitionId, volume);
    }
  }

  /* CSV Parser & Exporter */
  function parseCSV(text) {
    const cleanText = String(text || '').replace(/^\uFEFF/, '');
    const firstLine = cleanText.split(/\r?\n/)[0] || '';
    const semiCount = (firstLine.match(/;/g) || []).length;
    const commaCount = (firstLine.match(/,/g) || []).length;
    const delim = semiCount > commaCount ? ';' : ',';

    const lines = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < cleanText.length; i++) {
      const c = cleanText[i];
      if (quoted) {
        if (c === '"') {
          if (cleanText[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += c;
      } else if (c === '"') {
        quoted = true;
      } else if (c === delim) {
        row.push(field);
        field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && cleanText[i + 1] === '\n') i++;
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

    // Encabezados flexibles: «Gancho principal», «gancho (0-3s)», «Revelación» → gancho_principal, gancho_0_3s, revelacion
    const normHead = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9#]+/g, '_').replace(/^_+|_+$/g, '');
    const rawFirst = lines[0].map(normHead);
    const find = (...keys) => {
      const ks = keys.map(normHead);
      for (const k of ks) { const i = rawFirst.indexOf(k); if (i >= 0) return i; }
      // Después, nombres compuestos que arrancan con la clave («gancho_principal», «texto_revelacion»)
      for (const k of ks) {
        if (k.length < 4) continue;
        const i = rawFirst.findIndex(h => h.startsWith(`${k}_`) || h.endsWith(`_${k}`));
        if (i >= 0) return i;
      }
      return -1;
    };
    // Una columna de números o códigos («04», «KS-MKT-04») nunca es el gancho
    const isIdLike = v => { const t = String(v || '').trim(); return !t || (/^[#\w.-]{1,14}$/.test(t) && /\d/.test(t)); };
    const idColumn = i => i >= 0 && lines.length > 1 && lines.slice(1).every(r => isIdLike(r[i]));
    const ix = {
      hook: find('gancho', 'hook', 'titulo', 'título', 'title', 'frase', 'idea', 'pregunta'),
      hook2: find('gancho2', 'hook2', 'segundo_gancho', 'gancho_2'),
      bridge: find('puente', 'bridge'),
      problem: find('problema', 'problem'),
      development: find('desarrollo', 'development'),
      value: find('valor', 'value'),
      solution: find('solucion', 'solución', 'solution'),
      delivery: find('entrega', 'delivery'),
      application: find('aplicacion', 'aplicación', 'application'),
      question: find('preguntainteraccion', 'pregunta_interaccion', 'question', 'interaccion_pregunta'),
      contactReason: find('motivocontacto', 'motivo_contacto', 'contact_reason'),
      reveal: find('revelacion', 'revelación', 'revelation', 'desarrollo', 'cuerpo', 'texto', 'text', 'respuesta', 'body'),
      cta: find('cta', 'llamado', 'llamado_accion', 'accion'),
      messages: find('mensajes', 'messages', 'beats'),
      highlight: find('destacado', 'highlight'),
      description: find('descripcion', 'descripción', 'description', 'caption'),
      hashtags: find('hashtags', 'hash_tags', 'tags'),
      badge: find('etiqueta', 'badge', 'tag', 'tema', 'topic', 'categoria', 'categoría'),
      pillar: find('pilar', 'pillar'),
      visualStyle: find('estilo', 'estilo_visual', 'visual_style'),
      suggestedTemplate: find('plantilla', 'template', 'plantilla_sugerida'),
      pinnedComment: find('comentario_fijado', 'pinned_comment'),
      coverText: find('portada', 'texto_portada', 'cover_text'),
      voiceover: find('voz', 'voz_en_off', 'voiceover'),
      number: find('numero', 'número', 'number', 'id')
    };

    const enrichRow = (obj, idx) => (window.ReelsIdeaLibrary?.enrichScript ? window.ReelsIdeaLibrary.enrichScript(obj, idx) : obj);
    if (idColumn(ix.hook)) ix.hook = -1;
    if (ix.hook >= 0 && ix.reveal < 0) {
      // Sin columna de revelación con nombre conocido: la primera columna libre que tenga frases
      const used = new Set(Object.values(ix).filter(i => i >= 0));
      const rows = lines.slice(1);
      const texty = i => rows.filter(r => String(r[i] || '').trim().split(/\s+/).length >= 3).length / Math.max(1, rows.length) >= 0.6;
      ix.reveal = [...Array(lines[0].length).keys()].find(i => !used.has(i) && texty(i)) ?? -1;
    }

    if (ix.hook >= 0) {
      lines.shift();
      return lines.map((r, i) => {
        const rawMsgs = ix.messages >= 0 ? String(r[ix.messages] || '').split('|').map(x => x.trim()).filter(Boolean) : [];
        return enrichRow({
          id: String((ix.number >= 0 ? r[ix.number] : '') || i + 1),
          hook: (r[ix.hook] || '').trim(),
          hook2: ix.hook2 >= 0 ? (r[ix.hook2] || '').trim() : '',
          bridge: ix.bridge >= 0 ? (r[ix.bridge] || '').trim() : '',
          problem: ix.problem >= 0 ? (r[ix.problem] || '').trim() : '',
          development: ix.development >= 0 ? (r[ix.development] || '').trim() : '',
          value: ix.value >= 0 ? (r[ix.value] || '').trim() : '',
          solution: ix.solution >= 0 ? (r[ix.solution] || '').trim() : '',
          delivery: ix.delivery >= 0 ? (r[ix.delivery] || '').trim() : '',
          application: ix.application >= 0 ? (r[ix.application] || '').trim() : '',
          question: ix.question >= 0 ? (r[ix.question] || '').trim() : '',
          contactReason: ix.contactReason >= 0 ? (r[ix.contactReason] || '').trim() : '',
          reveal: ix.reveal >= 0 ? (r[ix.reveal] || '').trim() : '',
          cta: ix.cta >= 0 ? (r[ix.cta] || '').trim() : '',
          messages: rawMsgs,
          highlight: ix.highlight >= 0 ? (r[ix.highlight] || '').trim() : '',
          description: ix.description >= 0 ? (r[ix.description] || '').trim() : '',
          hashtags: ix.hashtags >= 0 ? (r[ix.hashtags] || '').trim() : '',
          badge: ix.badge >= 0 ? (r[ix.badge] || '').trim() : '',
          pillar: ix.pillar >= 0 ? (r[ix.pillar] || '').trim() : '',
          visualStyle: ix.visualStyle >= 0 ? (r[ix.visualStyle] || '').trim() : '',
          suggestedTemplate: ix.suggestedTemplate >= 0 ? (r[ix.suggestedTemplate] || '').trim() : '',
          pinnedComment: ix.pinnedComment >= 0 ? (r[ix.pinnedComment] || '').trim() : '',
          coverText: ix.coverText >= 0 ? (r[ix.coverText] || '').trim() : '',
          voiceover: ix.voiceover >= 0 ? (r[ix.voiceover] || '').trim() : '',
          cfg: {}
        }, i);
      }).filter(x => x.hook);
    }

    // CSV sin encabezado reconocible: se saltea la fila de títulos y se usan las columnas con TEXTO
    // (la primera es el gancho, la siguiente la revelación), nunca las de números o códigos.
    const knownHead = /^(n|nro|num|numero|number|id|codigo|code|#|orden|dia|fecha|gancho|hook|titulo|title|frase|idea|revelacion|texto|descripcion|hashtags|tags|tema|categoria)(_|$)/;
    const body = lines.length > 1 && rawFirst.some(h => knownHead.test(h)) ? lines.slice(1) : lines;
    const width = Math.max(...body.map(r => r.length));
    const share = (i, test) => body.filter(r => test(String(r[i] || '').trim())).length / Math.max(1, body.length);
    const textCols = [];
    let tagCol = -1;
    for (let i = 0; i < width; i++) {
      if (tagCol < 0 && share(i, v => /^#\S/.test(v)) >= 0.6) { tagCol = i; continue; }
      if (share(i, v => !isIdLike(v) && v.split(/\s+/).length >= 3) >= 0.6) textCols.push(i);
    }
    const [hookCol = 0, revealCol = -1, descCol = -1] = textCols;
    const idCol = [...Array(width).keys()].find(i => !textCols.includes(i) && i !== tagCol && share(i, v => v && isIdLike(v)) >= 0.8);
    const cell = (r, i) => (i >= 0 ? String(r[i] || '').trim() : '');
    return body.map((r, i) => enrichRow({
      id: cell(r, idCol ?? -1) || String(i + 1),
      hook: cell(r, hookCol),
      reveal: cell(r, revealCol),
      description: cell(r, descCol),
      hashtags: cell(r, tagCol),
      cfg: {}
    }, i)).filter(x => x.hook && !isIdLike(x.hook));
  }

  function exportCSV() {
    if (!state.rows.length) {
      toast('No hay reels para exportar a CSV');
      return;
    }
    const cell = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
    const header = '\uFEFFid,tema,gancho,puente,problema,desarrollo,valor,entrega,aplicacion,solucion,preguntaInteraccion,motivoContacto,revelacion,cta,mensajes,destacado,descripcion,hashtags,etiqueta,pilar,estilo,plantilla\r\n';
    const body = state.rows.map(r => [
      r.id || '',
      r.topic || r.topicId || '',
      r.hook,
      r.bridge || r.hook2 || '',
      r.problem || '',
      r.development || '',
      r.value || '',
      r.delivery || '',
      r.application || '',
      r.solution || '',
      r.question || r.interactionQuestion || '',
      r.contactReason || '',
      r.reveal,
      r.cta || '',
      Array.isArray(r.messages) ? r.messages.join(' | ') : '',
      r.highlight || '',
      r.description,
      r.hashtags,
      r.badge || '',
      r.pillar || '',
      r.visualStyle || '',
      r.suggestedTemplate || ''
    ].map(cell).join(',')).join('\r\n');
    download(new Blob([header + body], { type: 'text/csv;charset=utf-8' }), `${state.projectName || 'reels'}.csv`);
    toast('CSV exportado');
  }

  /* Select & Template Gallery Population */
  function fillSelect(id, items, current) {
    const el = $(id);
    if (!el) return;
    const groups = new Map(), nodes = [];
    items.forEach(x => {
      const opt = new Option(x.label, x.id);
      if (!x.group) { nodes.push(opt); return; }
      if (!groups.has(x.group)) { const og = document.createElement('optgroup'); og.label = x.group; groups.set(x.group, og); nodes.push(og); }
      groups.get(x.group).appendChild(opt);
    });
    el.replaceChildren(...nodes);
    if ([...el.options].some(o => o.value === current)) el.value = current;
  }

  function initSelects() {
    fillSelect('style', P.templates, state.base.style);
    fillSelect('palette', P.palettes, state.base.palette);
    fillSelect('font', P.fonts, state.base.font);
    fillSelect('bodyFont', P.bodyFonts, state.base.bodyFont);
    fillSelect('textMode', P.textModes, state.base.textMode);
    fillSelect('textEffect', P.textEffects, state.base.textEffect);
    fillSelect('transition', P.transitions, state.base.transition);
    fillSelect('framing', P.videoFramings, state.base.framing);
    fillSelect('cameraMotion', P.cameraMotions, state.base.cameraMotion);
    fillSelect('sceneTransition', P.sceneTransitions, state.base.sceneTransition);
    fillSelect('clipTransition', P.clipTransitions, state.base.clipTransition);
    fillSelect('clipSfx', P.transitionSounds, state.base.clipSfx);
    if ($('textSfx') && SFX?.textPresets) fillSelect('textSfx', SFX.textPresets, state.base.textSfx);
    fillSelect('colorGrade', P.colorGrades, state.base.colorGrade);
    fillSelect('bgEffect', P.bgEffects, state.base.bgEffect);
    fillSelect('quickFont', P.fonts, state.base.font);
    fillSelect('quickTransition', P.transitions, state.base.transition);
    if ($('selFont')) fillSelect('selFont', P.fonts, state.base.font);
    if ($('selEffect')) fillSelect('selEffect', P.textEffects, state.base.textEffect);
    if ($('selTransition')) fillSelect('selTransition', P.transitions, state.base.transition);
    if ($('topicPromptSelect') && window.ReelsIdeaLibrary?.themes) {
      fillSelect('topicPromptSelect', window.ReelsIdeaLibrary.themes, 'saludo-hora');
    }
  }

  function persistFavorites() {
    try {
      localStorage.setItem('reels-factory-favorites-v1', JSON.stringify(state.favorites));
    } catch (_) {}
  }

  function toggleFavorite(styleId) {
    const idx = state.favorites.indexOf(styleId);
    if (idx >= 0) {
      state.favorites.splice(idx, 1);
      if (!state.favorites.length && state.onlyFavorites) {
        state.onlyFavorites = false;
        $('onlyFavorites').checked = false;
        toast('Se desactivó "Solo favoritas" porque quitaste la última estrella ★');
      }
    } else {
      state.favorites.push(styleId);
    }
    persistFavorites();
    renderTemplateGrid();
    if (state.onlyFavorites) {
      clearAutoStyleOverrides();
      syncControls();
      renderList();
      drawCurrent(state.scrubT);
    }
    changed();
  }

  function selectTemplateSignature(tpl) {
    const d = tpl.defaults || {};
    const signature = {
      style: tpl.id,
      font: d.font || 'playfair',
      bodyFont: 'auto',
      textMode: d.textMode || 'line-by-line',
      textEffect: d.textEffect || 'clean',
      transition: d.transition || 'fade-up',
      framing: d.framing || 'ken-burns',
      cameraMotion: d.cameraMotion || 'auto',
      sceneTransition: d.sceneTransition || 'none',
      bgEffect: d.bgEffect || 'vignette',
      colorGrade: d.colorGrade || 'natural',
      position: d.position || 'center',
      // Plantillas simples / con filtro traen su propio oscurecido del fondo (más liviano: el video se ve tal cual)
      ...(Number.isFinite(d.shade) ? { shade: d.shade } : {})
    };

    if (!state.rows.length) {
      Object.assign(state.base, signature);
      syncControls();
      drawCurrent(state.scrubT);
      persist();
      return;
    }

    const row = state.rows[state.current];
    const hadKs = Boolean(row.cfg?.ks || row.cfg?.ksElements?.length);
    if (hadKs) window.KSLayer?.clearFromRow?.(row);
    const prevVideo = row.cfg?.video;
    row.cfg = { ...(row.cfg || {}), ...signature };
    if (prevVideo !== undefined) row.cfg.video = prevVideo;

    if (tpl.isZeroBase || tpl.id === 'simple-limpio') {
      row.cfg.beatsOn = false;
      row.cfg.beats = [];
      row.cfg.stickers = [];
      row.cfg.customSfx = [];
      row.cfg.extraTexts = [];
      row.cfg.shade = 0;
      row.cfg.colorGrade = 'none';
      row.cfg.bgEffect = 'none';
      row.cfg.cameraMotion = 'still';
      row.cfg.sceneTransition = 'none';
      row.cfg.clipTransition = 'none';
      row.cfg.textSfx = 'none';
      row.cfg.clipSfx = 'none';
      row.cfg.transition = 'none';
      row.cfg.progressBar = false;
      row.cfg.autoContrast = false;
      row.cfg.grid = 0;
      toast('▫ Simple · Limpio: lienzo en 0 (sin filtros, efectos ni extras)');
    } else {
      if (row.cfg.beatsOn === false) delete row.cfg.beatsOn;
      if (row.cfg.shade === 0 && !Number.isFinite(d.shade)) delete row.cfg.shade;
    }

    if (hadKs) syncEditorFields();
    syncControls();
    renderList();
    renderLayersTimeline();
    drawCurrent(state.scrubT);
    changed();
  }

  /** Abre el editor con la plantilla elegida: la aplica y carga sus colores, nombre y diseño base. */
  function openTemplateEditor(tpl) {
    selectTemplateSignature(tpl);
    const panel = $('tplEditorPanel');
    if (!panel) return;
    panel.open = true;
    panel.dataset.editingId = tpl.id;
    if ($('tplEditName')) $('tplEditName').value = tpl.label || '';
    if ($('tplEditFg')) $('tplEditFg').value = tpl.fg || '#ffffff';
    if ($('tplEditSec')) $('tplEditSec').value = tpl.secondary || '#dcdcdc';
    if ($('tplEditAccent')) $('tplEditAccent').value = tpl.accent || '#d8b26e';
    if ($('tplEditBg')) $('tplEditBg').value = tpl.tint?.[0] || '#141820';
    if ($('tplEditBg2')) $('tplEditBg2').value = tpl.tint?.[1] || '#0b0e14';
    if ($('tplEditScale')) { $('tplEditScale').value = String(tpl.scale || 1); $('tplEditScaleVal').textContent = `${Number(tpl.scale || 1).toFixed(2)}×`; }
    if ($('tplEditLayout')) {
      $('tplEditLayout').innerHTML = (P.layouts || []).map(l => `<option value="${l}">${l}</option>`).join('');
      $('tplEditLayout').value = tpl.layout || P.layouts?.[0] || '';
    }
    if ($('tplEditCategory')) $('tplEditCategory').value = tpl.category || 'Mis plantillas';
    if ($('tplEditingLabel')) $('tplEditingLabel').textContent = `Editando: ${tpl.label}${P.isBuiltIn?.(tpl.id) ? ' (original)' : ' (tuya)'}`;
    if ($('resetTplBtn')) $('resetTplBtn').hidden = !(tpl.customEdited && P.isBuiltIn?.(tpl.id));
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast('✏️ Cambiá colores, diseño, letras y efectos (en las otras pestañas) y tocá "Actualizar plantilla"');
  }

  function renderTemplateGrid() {
    const grid = $('templateGrid');
    const curRow = state.rows[state.current];
    const activeKs = curRow?.cfg?.ks?.preset || '';
    const activeStyle = activeKs ? `ks:${activeKs}` : (state.rows.length ? value(state.current, 'style') : state.base.style);
    const catCount = c => P.templates.filter(t => t.category === c).length;
    const ksPresets = (window.KSTemplates?.presets || []).map(p => ({
      id: `ks:${p.id}`,
      ksId: p.id,
      label: p.name,
      category: 'KS+',
      isKs: true
    }));

    $('filterAllTpl').textContent = `Todas (${P.templates.length + ksPresets.length})`;
    if ($('filterViralTpl')) $('filterViralTpl').textContent = `⚡ Viral & Limpio (${catCount('Viral & Limpio')})`;
    if ($('filterEditorialTpl')) $('filterEditorialTpl').textContent = `✒ Editorial & Lujo (${catCount('Editorial & Lujo')})`;
    if ($('filterCardsTpl')) $('filterCardsTpl').textContent = `🗂 Tarjetas & CTA (${catCount('Tarjetas & Conversión')})`;
    if ($('filterCreativeTpl')) $('filterCreativeTpl').textContent = `◇ Minimal Dinámico (${catCount('Minimal Dinámico') + catCount('Creativo & Canva')})`;
    if ($('filterCinemaTpl')) $('filterCinemaTpl').textContent = `🎬 Cine & Tech (${catCount('Cine & Tech')})`;
    if ($('filterEduTpl')) $('filterEduTpl').textContent = `🎓 Educativo (${catCount('Educativo')})`;
    if ($('filterFeedTpl')) $('filterFeedTpl').textContent = `▭ Feed 4:5 (${window.PostDesigner?.FEED_TEMPLATES?.length || 0})`;
    if ($('filterEduTpl') && !$('filterEduTpl').onclick) $('filterEduTpl').onclick = () => { state.tplFilter = 'edu'; renderTemplateGrid(); };
    if ($('filterFeedTpl') && !$('filterFeedTpl').onclick) $('filterFeedTpl').onclick = () => { state.tplFilter = 'feed'; renderTemplateGrid(); };
    if ($('filterKsTpl')) $('filterKsTpl').textContent = `✦ KS+ (${ksPresets.length})`;
    $('filterFavTpl').textContent = `★ Favoritas (${state.favorites.length})`;

    $('filterAllTpl').classList.toggle('active', state.tplFilter === 'all');
    $('filterViralTpl')?.classList.toggle('active', state.tplFilter === 'viral');
    $('filterEditorialTpl')?.classList.toggle('active', state.tplFilter === 'editorial');
    $('filterCardsTpl')?.classList.toggle('active', state.tplFilter === 'cards');
    $('filterCreativeTpl')?.classList.toggle('active', state.tplFilter === 'creative');
    $('filterCinemaTpl')?.classList.toggle('active', state.tplFilter === 'cinema');
    $('filterKsTpl')?.classList.toggle('active', state.tplFilter === 'ks');
    $('filterEduTpl')?.classList.toggle('active', state.tplFilter === 'edu');
    $('filterFeedTpl')?.classList.toggle('active', state.tplFilter === 'feed');
    $('filterFavTpl').classList.toggle('active', state.tplFilter === 'fav');

    window.KSLayer?.renderQuickBar?.();

    grid.replaceChildren();
    if (state.tplFilter === 'feed') { renderFeedGrid(grid, curRow); return; }
    const visibleTemplates = state.tplFilter === 'ks' ? ksPresets
      : state.tplFilter === 'viral' ? P.templates.filter(t => t.category === 'Viral & Limpio')
      : state.tplFilter === 'editorial' ? P.templates.filter(t => t.category === 'Editorial & Lujo')
      : state.tplFilter === 'cards' ? P.templates.filter(t => t.category === 'Tarjetas & Conversión')
      : state.tplFilter === 'creative' ? P.templates.filter(t => t.category === 'Minimal Dinámico' || t.category === 'Creativo & Canva')
      : state.tplFilter === 'cinema' ? P.templates.filter(t => t.category === 'Cine & Tech')
      : state.tplFilter === 'edu' ? P.templates.filter(t => t.category === 'Educativo')
      : state.tplFilter === 'fav'
      ? [...ksPresets.filter(k => state.favorites.includes(k.id)), ...P.templates.filter(t => state.favorites.includes(t.id))]
      : [...P.templates, ...ksPresets];

    if (!visibleTemplates.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'grid-column:1/-1;padding:18px;text-align:center;color:var(--muted);font-size:12px;border:1px dashed var(--line);border-radius:10px';
      empty.textContent = 'Aún no marcaste plantillas favoritas. Pulsa la estrella ★ en tus preferidas o usa "★ Sugerir 6 de lujo".';
      grid.append(empty);
      return;
    }

    visibleTemplates.forEach(tpl => {
      const wrap = document.createElement('div');
      wrap.className = 'tpl-card-wrap' + (tpl.isKs ? ' is-ks-card' : '');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tpl-card' + (tpl.id === activeStyle ? ' active' : '');
      btn.dataset.styleId = tpl.id;

      const swatch = document.createElement('div');
      swatch.className = 'tpl-swatch';
      if (tpl.isKs) {
        swatch.style.background = 'linear-gradient(135deg, #1b102d, #3a1968)';
        swatch.style.color = '#f5e8ff';
        const dot = document.createElement('span');
        dot.style.cssText = 'width:9px;height:9px;border-radius:50%;background:#c084fc;display:inline-block;flex-shrink:0';
        const sample = document.createElement('span');
        sample.textContent = 'KS+';
        sample.style.fontWeight = '800';
        swatch.append(dot, sample);
      } else {
        const [t0, t1] = tpl.tint || ['#161a24', '#232938'];
        swatch.style.background = `linear-gradient(135deg, ${t0}, ${t1})`;
        swatch.style.color = tpl.fg;
        swatch.style.fontFamily = P.fontById[tpl.defaults?.font]?.stack || 'serif';

        const dot = document.createElement('span');
        dot.style.cssText = `width:9px;height:9px;border-radius:50%;background:${tpl.accent};display:inline-block;flex-shrink:0`;
        const sample = document.createElement('span');
        sample.textContent = 'Aa';
        swatch.append(dot, sample);
      }

      const name = document.createElement('span');
      name.className = 'tpl-name';
      name.textContent = tpl.label;

      const cat = document.createElement('span');
      cat.className = 'tpl-cat' + (tpl.isKs ? ' tpl-cat-ks' : '');
      if (tpl.isKs) {
        cat.textContent = '✦ KS+ · Editable';
      } else {
        const fontShort = (P.fontById[tpl.defaults?.font]?.label || '').split('(')[0].trim();
        cat.textContent = `${tpl.category} · ${fontShort}`;
      }

      btn.append(swatch, name, cat);
      btn.onclick = () => tpl.isKs ? window.KSLayer?.applyPresetToCurrent?.(tpl.ksId) : selectTemplateSignature(tpl);

      const isFav = state.favorites.includes(tpl.id);
      const star = document.createElement('button');
      star.type = 'button';
      star.className = 'tpl-star-btn' + (isFav ? ' fav' : '');
      star.textContent = isFav ? '★' : '☆';
      star.title = isFav ? 'Quitar de favoritas' : 'Marcar como favorita';
      star.setAttribute('aria-label', `${isFav ? 'Quitar' : 'Agregar'} ${tpl.label} a favoritas`);
      star.onclick = e => {
        e.stopPropagation();
        toggleFavorite(tpl.id);
      };

      // Herramientas por plantilla: editar, bloquear (no se usa en automático) y eliminar
      const blocked = P.isBlocked?.(tpl.id);
      if (blocked) wrap.classList.add('tpl-blocked');
      if (tpl.customEdited || tpl.customCreated) {
        const mark = document.createElement('span');
        mark.className = 'tpl-mine';
        mark.textContent = tpl.customCreated ? 'MÍA' : 'EDITADA';
        btn.append(mark);
      }
      const tools = document.createElement('div');
      tools.className = 'tpl-tools';
      const mkTool = (icon, title, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = icon;
        b.title = title;
        b.setAttribute('aria-label', `${title}: ${tpl.label}`);
        b.onclick = e => { e.stopPropagation(); fn(); };
        return b;
      };
      tools.append(
        mkTool('✏️', 'Editar esta plantilla', () => openTemplateEditor(tpl)),
        mkTool(blocked ? '🔓' : '🔒', blocked ? 'Desbloquear (vuelve a usarse en automático)' : 'Bloquear (no se usa en la generación automática)', () => {
          P.setBlocked(tpl.id, !blocked);
          toast(blocked ? `🔓 "${tpl.label}" vuelve a la rotación` : `🔒 "${tpl.label}" bloqueada: no se usará en automático`);
          renderTemplateGrid();
          renderList();
        }),
        mkTool('🗑', 'Eliminar plantilla', () => {
          const msg = P.isBuiltIn?.(tpl.id)
            ? `¿Eliminar "${tpl.label}"? Es una plantilla original: se oculta y la podés recuperar con "Restaurar eliminadas".`
            : `¿Eliminar definitivamente tu plantilla "${tpl.label}"?`;
          if (!confirm(msg)) return;
          P.deleteTemplate(tpl.id);
          const favIdx = state.favorites.indexOf(tpl.id);
          if (favIdx >= 0) { state.favorites.splice(favIdx, 1); persistFavorites(); }
          if ((state.rows.length ? value(state.current, 'style') : state.base.style) === tpl.id) {
            applySettingChange('style', P.templates[0].id);
          }
          fillSelect('style', P.templates, state.rows.length ? value(state.current, 'style') : state.base.style);
          renderTemplateGrid();
          renderList();
          drawCurrent(state.scrubT);
          toast(`🗑 "${tpl.label}" eliminada`);
        })
      );

      wrap.append(btn, star, tools);
      grid.append(wrap);
    });
  }

  /* Sector «Feed 4:5»: láminas estáticas nativas 1080×1350 (PostDesigner) con el texto del reel */
  const feedThumbCache = new Map();
  const feedPreloaded = new Set();
  // Cuando llega un fondo de plantilla o una fuente del editor, se rehacen miniaturas y vista previa
  let epReadyTimer = 0;
  window.EditorPlantillas?.onReady?.(() => {
    clearTimeout(epReadyTimer);
    epReadyTimer = setTimeout(() => { feedThumbCache.clear(); try { renderTemplateGrid(); drawCurrent(state.scrubT || 0); } catch {} }, 120);
  });
  function feedThumb(row, tplId, index, maxW = 300) {
    const key = `${tplId}|${index}|${row.hook || ''}|${row.reveal || ''}|${row.cta || ''}|${row.badge || ''}|${row.emoji || ''}|${tplId === row.cfg?.feedTemplate ? JSON.stringify([row.cfg?.feedEdit || {}, Object.entries(row.cfg?.layoutOverrides || {}).filter(([k]) => k.startsWith('feed:'))]) : ''}|${maxW}`;
    if (feedThumbCache.has(key)) return feedThumbCache.get(key);
    let url = '';
    try {
      const big = window.PostDesigner.renderFeedRow(row, tplId, { index });
      const c = document.createElement('canvas');
      c.width = maxW; c.height = Math.round(maxW * 1350 / 1080);
      c.getContext('2d').drawImage(big, 0, 0, c.width, c.height);
      url = c.toDataURL('image/jpeg', 0.82);
    } catch { url = ''; }
    if (feedThumbCache.size > 120) feedThumbCache.clear();
    feedThumbCache.set(key, url);
    return url;
  }

  /* La lámina se edita en la VISTA PREVIA (feed-editor.js): elegir plantilla la muestra ahí en formato Feed 4:5 */
  const FEED_SAMPLE = { hook: 'Tu idea en una frase', reveal: 'Primero esto / después aquello / y el cierre', cta: 'Comentá GUIA' };
  function showFeedInPreview() {
    if (window.KSLayer?.format?.() !== 'feed') window.KSLayer?.setFormat?.('feed', { silent: true });
    state.selectedElement = null;
    drawCurrent(state.scrubT || 0);
  }
  function pickFeedTemplate(row, tplId) {
    const PD = window.PostDesigner;
    if (!row) {
      // Sin reel cargado: se crea una lámina nueva con texto de ejemplo para editar en la vista previa
      window.ReelsFactory?.appendRows?.([{ ...FEED_SAMPLE, badge: '', cfg: { feedTemplate: tplId } }]);
      showFeedInPreview();
      renderTemplateGrid();
      return toast('🖼 Lámina creada: editala en la vista previa (doble clic en un texto).');
    }
    row.cfg ??= {};
    if (row.cfg.feedTemplate === tplId) {
      window.FeedEditor?.reset?.(row);
      delete row.cfg.feedTemplate; delete row.cfg.feedEdit;
      changed(); renderTemplateGrid(); drawCurrent(state.scrubT || 0);
      return toast('Lámina de feed quitada');
    }
    // Otra plantilla: los textos editados y las posiciones eran de la anterior; paleta y fondo se conservan
    window.FeedEditor?.reset?.(row);
    if (row.cfg.feedEdit) { delete row.cfg.feedEdit.brandId; delete row.cfg.feedEdit.colors; }
    row.cfg.feedTemplate = tplId;
    changed();
    showFeedInPreview();
    renderTemplateGrid();
    toast(`🖼 ${PD.FEED_BY_ID[tplId]?.label || 'Lámina'}: editala en la vista previa (doble clic = texto · arrastrar = mover · rueda = tamaño).`);
  }

  /* Nombre legible de un bloque de la lámina para la barra de selección ('feed:left.items.1' → 'Lámina · Izquierda · ítem 2') */
  function feedBlockLabel(key) {
    const N = { title: 'Título', text: 'Frase', sub: 'Etiqueta', note: 'Nota', foot: 'Pie', tag: 'Etiqueta', value: 'Número', body: 'Texto', n: 'Paso', keyword: 'Palabra clave', emoji: 'Emoji', items: 'ítem', options: 'opción', left: 'Izquierda', right: 'Derecha', '@fondo': 'Foto de fondo' };
    return 'Lámina · ' + key.slice(5).split('.').map(p => /^\d+$/.test(p) ? String(Number(p) + 1) : (N[p] || p)).join(' ').replace(/ (ítem|opción) (\d+)/g, ' · $1 $2');
  }

  function feedControls(row, sel) {
    const PD = window.PostDesigner;
    const tpl = PD.FEED_BY_ID[sel];
    row.cfg.feedEdit ??= {};
    const ed = row.cfg.feedEdit;
    const brand = { ...(PD.BRANDS[ed.brandId || tpl.brandId] || {}), ...(ed.colors || {}) };
    const box = document.createElement('div');
    box.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center';
    const redraw = () => { feedThumbCache.clear(); drawCurrent(state.scrubT || 0); changed(); };
    const lbl = (txt, el) => { const l = document.createElement('label'); l.style.cssText = 'display:inline-flex;gap:4px;align-items:center;color:var(--muted)'; l.append(txt, el); return l; };

    const pal = document.createElement('select');
    pal.title = 'Paleta de la lámina';
    PD.BRAND_LIST.forEach(b => { const o = document.createElement('option'); o.value = b.id; o.textContent = b.label; pal.append(o); });
    pal.value = ed.brandId || tpl.brandId;
    pal.onchange = () => { ed.brandId = pal.value; delete ed.colors; redraw(); renderTemplateGrid(); };
    box.append(lbl('Paleta', pal));
    // Plantillas de fondo (40) y fuentes (20) del editor: editor-plantillas.js
    const EP = window.EditorPlantillas;
    if (EP) {
      const tplSel = document.createElement('select');
      tplSel.title = 'Fondo de plantilla (el número es el uso recomendado: 01 portada … 10 cierre)';
      tplSel.append(new Option('Sin plantilla (paleta)', ''));
      EP.SET_IDS.forEach(setId => {
        const g = document.createElement('optgroup');
        g.label = EP.SETS[setId].label;
        EP.TEMPLATES.filter(t => t.set === setId).forEach(t => g.append(new Option(`${String(t.num).padStart(2, '0')} ${t.name} — ${t.roleLabel}`, t.id)));
        tplSel.append(g);
      });
      tplSel.value = ed.bgTemplate || '';
      tplSel.onchange = () => { ed.bgTemplate = tplSel.value; if (tplSel.value) { delete ed.colors; EP.preload(tplSel.value).then(redraw); } redraw(); renderTemplateGrid(); };
      const fontSel = document.createElement('select');
      fontSel.title = 'Fuente del título';
      fontSel.append(new Option('Fuente de la plantilla', ''));
      [['impacto', 'Impacto'], ['cursiva', 'Cursivas']].forEach(([kind, name]) => {
        const g = document.createElement('optgroup');
        g.label = name;
        EP.FONTS.filter(f => f.kind === kind).forEach(f => { const o = new Option(f.label, f.id); o.style.fontFamily = `"${f.family}"`; g.append(o); });
        fontSel.append(g);
      });
      fontSel.value = ed.fontId || '';
      fontSel.onchange = () => { ed.fontId = fontSel.value; if (fontSel.value) EP.loadFont(fontSel.value).then(redraw); redraw(); renderTemplateGrid(); };
      const preset = document.createElement('button');
      preset.type = 'button';
      preset.className = 'seg-btn' + (ed.presetId ? ' accent-seg' : '');
      preset.textContent = '★ Oscuro + dorado';
      preset.title = EP.PRESETS[0].label;
      preset.onclick = () => {
        if (ed.presetId) { delete ed.presetId; } else {
          ed.presetId = EP.PRESETS[0].id; delete ed.fontId; delete ed.colors;
          if (!EP.TEMPLATE_BY_ID[ed.bgTemplate]?.dark) ed.bgTemplate = EP.pickTemplateForRole(EP.TEMPLATE_BY_ID[ed.bgTemplate]?.role || 'portada', { set: 'dorado', onlyDark: true }).id;
          EP.preload(ed.bgTemplate).then(redraw); EP.loadFont(EP.PRESETS[0].fontId).then(redraw);
        }
        redraw(); renderTemplateGrid();
      };
      box.append(lbl('Fondo', tplSel), lbl('Fuente', fontSel), preset);
    }
    [['bg', 'Fondo'], ['ink', 'Texto'], ['accent', 'Acento'], ['card', 'Tarjeta']].forEach(([k, name]) => {
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.value = /^#[0-9a-f]{6}$/i.test(brand[k] || '') ? brand[k] : '#ffffff';
      inp.style.cssText = 'width:28px;height:22px;padding:0;border:0;background:none';
      inp.oninput = () => { ed.colors = { ...(ed.colors || {}), [k]: inp.value, ...(k === 'bg' ? { bg2: inp.value } : {}) }; redraw(); };
      box.append(lbl(name, inp));
    });
    const bg = document.createElement('input');
    bg.type = 'checkbox'; bg.checked = ed.bgMedia ?? Boolean(ed.photo);
    const dim = document.createElement('input');
    dim.type = 'range'; dim.min = '0'; dim.max = '0.9'; dim.step = '0.05'; dim.value = String(ed.dim ?? 0.45);
    dim.style.width = '70px'; dim.title = 'Velo sobre la foto'; dim.disabled = !bg.checked;
    bg.onchange = () => { ed.bgMedia = bg.checked; dim.disabled = !bg.checked; redraw(); };
    dim.oninput = () => { ed.dim = Number(dim.value); redraw(); };
    box.append(lbl('Foto del reel de fondo', bg), lbl('Velo', dim));
    return box;
  }

  function renderFeedGrid(grid, row) {
    const PD = window.PostDesigner;
    const note = (txt) => {
      const el = document.createElement('div');
      el.style.cssText = 'grid-column:1/-1;padding:14px;text-align:center;color:var(--muted);font-size:12px;border:1px dashed var(--line);border-radius:10px';
      el.textContent = txt;
      grid.append(el);
    };
    if (!PD?.FEED_TEMPLATES) return note('El diseñador de feed no cargó (post-designer.js).');
    const hasText = row && String(row.hook || '').trim();
    // Foto/logo guardados por la versión anterior del editor: se cargan una vez y se redibuja
    const fe = row?.cfg?.feedEdit;
    if (fe && (fe.photo || fe.logo) && !feedPreloaded.has(row.id)) {
      feedPreloaded.add(row.id);
      window.FeedEditor?.preloadRow?.(row).then(() => { feedThumbCache.clear(); renderTemplateGrid(); drawCurrent(state.scrubT || 0); });
    }
    const sample = hasText ? row : FEED_SAMPLE;
    const sel = PD.FEED_BY_ID[row?.cfg?.feedTemplate] ? row.cfg.feedTemplate : '';
    const head = document.createElement('div');
    head.className = 'feed-sector-head';
    head.style.cssText = 'grid-column:1/-1;display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--md-surface-container-low, transparent);font-size:12px;line-height:1.4';
    const title = document.createElement('strong');
    title.textContent = sel ? `Feed 4:5 · ${PD.FEED_BY_ID[sel].label}` : 'Feed 4:5 · láminas estáticas';
    const desc = document.createElement('span');
    desc.style.color = 'var(--muted)';
    desc.textContent = !row
      ? 'Elegí una plantilla: se crea una lámina 1080×1350 que editás en la vista previa.'
      : sel
        ? 'Se edita en la vista previa: doble clic en un texto para cambiarlo, arrastrá para moverlo, rueda o esquinas para el tamaño y la barra de selección para el color. Logo y textos extra: Diseños KS.'
        : `Elegí una plantilla: la lámina 1080×1350 aparece en la vista previa con el texto de este reel${hasText ? '' : ' (todavía sin texto: se ve un ejemplo)'}.`;
    head.append(title, desc);
    if (row && sel) {
      head.append(feedControls(row, sel));
      const actions = document.createElement('div');
      actions.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
      const btn = (txt, fn, accent) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'seg-btn' + (accent ? ' accent-seg' : ''); b.textContent = txt; b.onclick = fn; actions.append(b); };
      if (window.KSLayer?.format?.() !== 'feed') btn('👁 Ver en la vista previa', () => { showFeedInPreview(); renderTemplateGrid(); }, true);
      btn('⬇ Descargar lámina 4:5', () => window.KSLayer?.downloadStills?.({ rowsIdx: [state.current], format: 'feed' }), window.KSLayer?.format?.() === 'feed');
      btn('↺ Texto y posiciones originales', () => { window.FeedEditor?.reset?.(row); feedThumbCache.clear(); changed(); drawCurrent(state.scrubT || 0); });
      btn('Quitar', () => pickFeedTemplate(row, sel));
      head.append(actions);
    }
    grid.append(head);
    PD.FEED_TEMPLATES.forEach(tpl => {
      const wrap = document.createElement('div');
      wrap.className = 'tpl-card-wrap is-feed-card';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tpl-card' + (tpl.id === sel ? ' active' : '');
      btn.dataset.feedId = tpl.id;
      const img = document.createElement('img');
      img.src = feedThumb(sample, tpl.id, state.current);
      img.alt = '';
      img.loading = 'lazy';
      img.style.cssText = 'width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:8px;display:block';
      const name = document.createElement('span');
      name.className = 'tpl-name';
      name.textContent = tpl.label;
      const cat = document.createElement('span');
      cat.className = 'tpl-cat';
      cat.textContent = `Feed 4:5 · ${PD.BRANDS[tpl.brandId]?.label || tpl.brandId}`;
      btn.append(img, name, cat);
      btn.onclick = () => pickFeedTemplate(row, tpl.id);
      wrap.append(btn);
      grid.append(wrap);
    });
  }

  /* UI Sync & Rendering */
  function setCounter() {
    $('counter').textContent = state.rows.length ? `${state.current + 1} / ${state.rows.length}` : '0 / 0';
  }

  function updateSummaryChips() {
    const wrap = $('previewSummary');
    if (!state.rows.length) {
      wrap.innerHTML = '<span class="summary-chip">Sin reels activos · <strong>Sube videos o fotos arriba</strong></span>';
      return;
    }
    const o = options(state.current);
    const tpl = P.templateById[o.style]?.label || o.style;
    const fontLbl = (P.fontById[o.font]?.label || o.font).split('(')[0].trim();
    const mode = P.textModeById[o.textMode]?.label || o.textMode;
    const clips = state.rows[state.current]?.clips;
    let fondoLbl = 'Arte animado';
    if (Array.isArray(clips) && clips.length > 0) {
      const nImg = clips.filter(c => c.type === 'image').length;
      const nVid = clips.filter(c => c.type === 'video').length;
      if (nImg && nVid) fondoLbl = `${nVid} video(s) + ${nImg} foto(s)`;
      else if (nImg) fondoLbl = `${nImg} foto(s) con transiciones`;
      else fondoLbl = `${nVid} clip(s) de video`;
    } else {
      const vItem = videoFor(state.current);
      if (vItem) fondoLbl = vItem.name;
    }

    wrap.replaceChildren();
    const chips = [
      ['Plantilla', tpl],
      ['Fuente', fontLbl],
      ['Letras', mode],
      ['Fondo', fondoLbl]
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
    $('sfxVolVal').textContent = `${Math.round(Number($('sfxVolume').value) * 100)}%`;
    if ($('clipTxDurVal') && $('clipTransitionDur')) {
      $('clipTxDurVal').textContent = `${Number($('clipTransitionDur').value || CLIP_TX_DURATION).toFixed(2)}s`;
    }
    $('watermarkSizeVal').textContent = `${state.watermarkSize} px`;
  }

  function getCarouselSlides(row) {
    if (!row) return [];
    if (Array.isArray(row.directorPlan?.editorialSlides) && row.directorPlan.editorialSlides.length) {
      return row.directorPlan.editorialSlides;
    }
    if (Array.isArray(row.directorPlan?.beats) && row.directorPlan.beats.length) {
      return row.directorPlan.beats.map((b, idx) => ({
        index: idx + 1,
        start: Number(b.start) || idx * 3,
        end: (Number(b.start) || idx * 3) + (Number(b.dur) || 3)
      }));
    }
    return [];
  }

  function syncCarouselPreviewButtons() {
    const row = state.rows[state.current] || null;
    const isCar = isCarouselRow(row);
    const prevBtn = $('carPrevSlideBtn');
    const nextBtn = $('carNextSlideBtn');
    const noBgBtn = $('carNoBgBtn');
    if (prevBtn) prevBtn.hidden = !isCar;
    if (nextBtn) nextBtn.hidden = !isCar;
    const counterEl = $('carSlideCounter');
    if (counterEl) counterEl.hidden = !isCar;
    if (noBgBtn) {
      noBgBtn.hidden = !isCar;
      if (isCar) {
        const noBg = Boolean(row?.cfg?.carouselNoBg);
        noBgBtn.textContent = noBg ? '🖼' : '🎨';
        noBgBtn.classList.toggle('is-on', noBg);
        noBgBtn.title = noBg
          ? 'Volver a usar fotos de Pixabay/Pexels en cada lámina'
          : 'Usar fondo editorial limpio sin foto';
      }
    }
    if (isCar && counterEl) {
      const slides = getCarouselSlides(row);
      const t = Number(state.scrubT) || 0;
      const curIdx = slides.findIndex(s => t >= Number(s.start) && t < Number(s.end));
      const shown = curIdx >= 0 ? curIdx + 1 : (slides.length && t >= Number(slides[slides.length - 1].end) ? slides.length : 1);
      const txt = slides.length ? `${shown}/${slides.length}` : '';
      if (counterEl.textContent !== txt) counterEl.textContent = txt;
    }
  }

  function stepCarouselSlide(delta = 1) {
    const row = state.rows[state.current] || null;
    if (!isCarouselRow(row)) return;
    cancelPlay();
    const slides = getCarouselSlides(row);
    if (!slides.length) return;
    const t = Number(state.scrubT) || 0;
    let curIdx = slides.findIndex(s => t >= Number(s.start) && t < Number(s.end));
    if (curIdx < 0) curIdx = 0;
    const nextIdx = (curIdx + delta + slides.length) % slides.length;
    const targetT = Number(slides[nextIdx].start) || 0;
    drawCurrent(targetT);
    syncCarouselPreviewButtons();
  }

  function syncQuickPreviewControls() {
    syncCarouselPreviewButtons();
    const i = state.rows.length ? state.current : 0;
    const isRev = state.selectedElement === 'reveal';
    if ($('quickFontTargetLbl')) $('quickFontTargetLbl').textContent = isRev ? 'Fuente Rev.' : 'Fuente';
    if ($('quickFont')) {
      const fontKey = isRev ? 'bodyFont' : 'font';
      const fontList = isRev ? P.bodyFonts : P.fonts;
      const curFont = state.rows.length ? value(i, fontKey) : state.base[fontKey];
      fillSelect('quickFont', fontList, curFont);
    }

    const hasClips = Boolean(state.rows[state.current]?.clips?.length > 1);
    if ($('quickTxTargetLbl')) $('quickTxTargetLbl').textContent = hasClips ? 'Trans. Clips' : 'Trans. Texto';
    if ($('quickTransition')) {
      const txKey = hasClips ? 'clipTransition' : 'transition';
      const txList = hasClips ? P.clipTransitions : P.transitions;
      const curTx = state.rows.length ? value(i, txKey) : state.base[txKey];
      fillSelect('quickTransition', txList, curTx);
    }

    const selBar = $('previewSelectionBar');
    if (state.selectedElement && state.rows.length) {
      const names = {
        hook: 'Gancho',
        reveal: 'Revelación',
        badge: 'Etiqueta',
        watermark: 'Marca de agua',
        logo: 'Logo cliente',
        subtitle: 'Subtítulos',
        media: 'Fondo'
      };
      const freeItem = window.StudioItems?.parseKey(state.selectedElement);
      const ksObj = freeItem?.kind === 'ks' ? window.StudioItems.find(state.selectedElement) : null;
      $('selectedElemLabel').textContent = ksObj
        ? `✦ ${ksObj.kind === 'brandBlock' ? 'Marca' : ksObj.kind === 'button' ? 'Botón' : ksObj.kind === 'badge' ? 'Etiqueta' : ksObj.kind === 'photo' ? 'Foto' : 'Diseño KS+'}`
        : freeItem
          ? window.StudioItems.NAMES[freeItem.kind]
          : state.selectedElement.startsWith('edslide:')
            ? ({ kicker: 'Etiqueta', headline: 'Titular', subline: 'Bajada', pill: 'Botón' }[state.selectedElement.split(':')[2]] || 'Lámina')
          : state.selectedElement.startsWith('feed:') ? feedBlockLabel(state.selectedElement)
          : names[state.selectedElement] || state.selectedElement;
      $('selDelete').hidden = !freeItem;
      // Fuente / efecto / transición son del reel: en un bloque de la lámina de feed no aplican
      selBar.querySelector('.sel-quick-row').hidden = Boolean(freeItem) || state.selectedElement === 'subtitle' || state.selectedElement.startsWith('feed:') || state.selectedElement.startsWith('edslide:');
      const ov = state.rows[state.current]?.cfg?.layoutOverrides?.[state.selectedElement] || {};
      const tpl = P.templateById[value(i, 'style')] || P.templates[0];
      const fallbackColor = state.selectedElement === 'reveal' ? (tpl?.secondary || '#dcdcdc')
        : state.selectedElement === 'badge' ? (tpl?.accent || '#d8b26e')
        : (tpl?.fg || '#ffffff');
      const rawSelCol = ksObj?.color || ov.color || fallbackColor;
      if ($('selColor')) $('selColor').value = /^#[0-9a-f]{6}$/i.test(rawSelCol) ? rawSelCol : '#ffffff';
      if ($('selFont')) fillSelect('selFont', isRev ? P.bodyFonts : P.fonts, state.rows.length ? value(i, isRev ? 'bodyFont' : 'font') : state.base[isRev ? 'bodyFont' : 'font']);
      if ($('selEffect')) fillSelect('selEffect', P.textEffects, value(i, 'textEffect'));
      if ($('selTransition')) fillSelect('selTransition', P.transitions, value(i, 'transition'));
      if ($('selEditText')) $('selEditText').hidden = !isTextEditableKey(state.selectedElement);
      selBar.hidden = false;
    } else {
      selBar.hidden = true;
    }
  }

  function syncTemplateEditor() {
    const i = state.rows.length ? state.current : 0;
    const styleId = state.rows.length ? value(i, 'style') : state.base.style;
    const tpl = P.templateById[styleId] || P.templates[0];
    if (!tpl || !$('tplEditName')) return;
    $('tplEditName').value = tpl.label || '';
    const scaleVal = Number(state.rows.length ? value(i, 'textScale') : (tpl.scale || 1)) || 1;
    $('tplEditScale').value = String(scaleVal);
    if ($('tplEditScaleVal')) $('tplEditScaleVal').textContent = `${scaleVal.toFixed(2)}×`;
    if (/^#[0-9a-f]{6}$/i.test(tpl.fg || '')) $('tplEditFg').value = tpl.fg;
    if (/^#[0-9a-f]{6}$/i.test(tpl.secondary || '')) $('tplEditSec').value = tpl.secondary;
    if (/^#[0-9a-f]{6}$/i.test(tpl.accent || '')) $('tplEditAccent').value = tpl.accent;
    if (/^#[0-9a-f]{6}$/i.test(tpl.tint?.[0] || '')) $('tplEditBg').value = tpl.tint[0];
  }

  function evalBibleChecklistClient(r = {}) {
    const hook = String(r.hook || '').trim();
    const hook2 = String(r.hook2 || '').trim();
    const reveal = String(r.reveal || '').trim();
    const problem = String(r.problem || '').trim();
    const value = String(r.value || '').trim();
    const solution = String(r.solution || '').trim();
    const question = String(r.question || '').trim();
    const cta = String(r.cta || '').trim();
    const msgs = Array.isArray(r.messages) ? r.messages.filter(Boolean) : [];
    const combined = `${hook} ${hook2} ${reveal} ${value} ${solution}`.trim();
    const greetingRe = /^\s*(hola(\s+a\s+todos|\s+gente|\s+amigos)?|buen(os|as)\s+(d[ií]as|tardes|noches)|bienvenid[oa]s|qu[eé]\s+tal|somos\s+[a-z0-9]|en\s+este\s+video\s+te\s+vamos\s+a\s+contar|hoy\s+te\s+traemos)\b/i;
    const fillerRe = /(el [eé]xito comienza cuando|invertir en vos|cree en vos mismo|todo depende de tu actitud|sue[ñn]a en grande|el l[ií]mite sos vos|el secreto del [eé]xito|lluvia de reaccion|esto (te )?va a cambiar(te)? la vida|no vas a creer (esto|lo que)|f[oó]rmula m[aá]gica|resultados garantizados)/i;
    const adOnlyRe = /\b(compr[aá]\s+ya|aprovech[aá]\s+esta\s+promo|descuento\s+imperdible|2x1\s+solo\s+hoy|somos\s+l[ií]deres)\b/i;
    // Anécdotas de clientes y cifras que no están en los «Datos comprobados» del dossier (strategy-panel.js)
    const claims = window.KSStrategy?.checkClaims?.(r) || { ok: true, issues: [] };
    const hasFiller = fillerRe.test(combined) || !claims.ok;
    const isAdOnly = adOnlyRe.test(combined) && !problem && !value;
    const hookWords = hook.split(/\s+/).filter(Boolean).length;
    const checks = [
      { label: 'Idea clara', critical: true, ok: Boolean(hook && reveal && !hasFiller) },
      { label: 'Explica algo concreto', critical: true, ok: Boolean((reveal.length >= 45 || value.length >= 40) && !hasFiller) },
      { label: 'Aborda duda o problema', critical: true, ok: Boolean(problem.length >= 20 || /\?|error|mito|evit|problema|por qu[eé]|c[oó]mo/i.test(hook)) },
      { label: 'Interesante sin conocer la marca', critical: false, ok: Boolean(hook && !/^\s*(somos|nuestro)\b/i.test(hook) && !isAdOnly) },
      { label: 'Gancho sin saludo corporativo', critical: true, ok: Boolean(hook && !greetingRe.test(hook) && hookWords >= 3 && hookWords <= 18) },
      { label: 'Recursos visuales / ritmo', critical: true, ok: Boolean(r.visualResources || r.editingStyle || msgs.length >= 2 || (r.scenes && r.scenes.length >= 2)) },
      { label: 'Razón para seguir mirando', critical: false, ok: Boolean(hook2 || msgs.length >= 2 || r.development) },
      { label: 'Genera comentarios/compartidos', critical: false, ok: Boolean(question.length >= 10 || /[?¿]|coment[aá]|contanos|eleg[ií]|vos/i.test(cta || reveal)) },
      { label: 'Suena natural', critical: false, ok: Boolean(!hasFiller && !/!{3,}/.test(combined) && hook.toUpperCase() !== hook) },
      { label: 'Contenido para personas (no anuncio)', critical: true, ok: Boolean(!isAdOnly && !hasFiller) }
    ];
    const okCount = checks.filter(c => c.ok).length;
    const critFail = checks.filter(c => c.critical && !c.ok).length;
    const status = (hasFiller || critFail >= 2 || okCount < 6) ? 'red' : (critFail >= 1 || okCount < 9) ? 'yellow' : 'green';
    const warnings = checks.filter(c => !c.ok).map(c => c.label);
    if (!claims.ok) warnings.unshift(`Dato no comprobado: ${claims.issues.map(x => `«${x.text}»`).join(', ')}`);
    return { checks, okCount, total: 10, status, hasFiller, claims, warnings };
  }

  function buildPreprodSheetItems(r = {}) {
    const sh = r.productionSheet || {};
    const clientName = $('clientNameInput')?.value?.trim() || state.clientName || 'Cliente actual';
    const topic = state.selectedTopic || r.topic || 'Nicho del cliente';
    return [
      ['1. Nicho y público', sh.nicheAndAudience || `${clientName} · ${topic}`],
      ['2. Tema seleccionado', sh.topic || r.coverText || r.hook || '—'],
      ['3. Problema que aborda', sh.problem || r.problem || '—'],
      ['4. Por qué interesa', sh.whyItMatters || r.whyItMatters || 'Responde una duda real del público objetivo'],
      ['5. Gancho inicial', r.hook || '—'],
      ['6. Guion completo', r.voiceover || [r.hook, r.hook2, r.reveal, r.cta].filter(Boolean).join(' · ') || '—'],
      ['7. Recursos visuales', sh.visualResources || r.visualResources || 'Planos reales del proceso y detalle final'],
      ['8. Estilo de edición', sh.editingStyle || r.editingStyle || 'Vertical 9:16, subtítulos claros, cortes con sentido'],
      ['9. Textos en pantalla', sh.onScreenTexts || [r.hook, r.highlight, ...(r.messages || [])].filter(Boolean).join(' · ') || '—'],
      ['10. Música y efectos', sh.musicNotes || r.musicNotes || 'Música coherente y moderada por debajo de la voz'],
      ['11. Pregunta / CTA', sh.interactionAndCta || [r.question, r.cta].filter(Boolean).join(' / ') || '—'],
      ['12. Título y descripción', sh.titleAndDescription || `${r.coverText || r.hook || ''} — ${r.description || ''}`],
      ['13. Palabras clave y hashtags', sh.keywordsAndHashtags || [r.keywords, r.hashtags].filter(Boolean).join(' | ') || '—']
    ];
  }

  function renderBibleUi(r) {
    if (!r) return;
    const ev = evalBibleChecklistClient(r);
    const badge = ev.status === 'green'
      ? `✅ <strong>${ev.okCount}/10 Listo</strong> · Cumple la Biblia Studio KS`
      : ev.status === 'yellow'
        ? `⚠️ <strong>${ev.okCount}/10 Revisar</strong> · Mejorar: ${ev.warnings.slice(0, 3).join(', ')}`
        : `🛑 <strong>${ev.okCount}/10 ${ev.claims && !ev.claims.ok ? 'Dato inventado o sin comprobar' : ev.hasFiller ? 'Contenido vacío detectado' : 'Reescribir'}</strong> · ${ev.warnings.slice(0, 3).join(', ')} · <em>aviso, podés exportar igual</em>`;
    const bg = ev.status === 'green' ? 'rgba(16,185,129,0.12)' : ev.status === 'yellow' ? 'rgba(245,185,66,0.12)' : 'rgba(244,63,94,0.15)';
    const col = ev.status === 'green' ? '#6ee7b7' : ev.status === 'yellow' ? '#fde68a' : '#fda4af';
    for (const id of ['ksBibleSemaforo', 'ksExportSemaforo']) {
      const box = $(id);
      if (box) { box.style.background = bg; box.style.color = col; box.innerHTML = badge; }
    }
    const body = $('ksPreprodBody');
    if (body) {
      body.innerHTML = buildPreprodSheetItems(r).map(([k, v]) =>
        `<div style="padding:8px;border-radius:8px;background:rgba(2,6,23,0.45)"><strong style="color:#fde68a;display:block;margin-bottom:2px">${k}</strong><span style="color:#cbd5e1;word-break:break-word">${String(v || '—').slice(0, 200)}</span></div>`
      ).join('');
    }
  }

  function syncEditorFields() {
    const r = state.rows[state.current];
    if (!r) return;
    $('editorTitle').textContent = `Editando Reel #${String(state.current + 1).padStart(2, '0')}`;
    $('editBadge').value = r.badge || '';
    $('editHook').value = r.hook || '';
    if ($('editHook2')) $('editHook2').value = r.hook2 || '';
    $('editReveal').value = r.reveal || '';
    if ($('editCta')) $('editCta').value = r.cta || '';
    if ($('editContentType')) {
      const code = String(r.contentTypeCode || r.contentType || '').trim().charAt(0).toUpperCase();
      $('editContentType').value = /^[A-G]$/.test(code) ? code : '';
    }
    if ($('editSeriesName')) $('editSeriesName').value = r.seriesName || '';
    if ($('editMessages')) $('editMessages').value = Array.isArray(r.messages) ? r.messages.join('\n') : '';
    $('editDescription').value = r.description || '';
    $('editHashtags').value = r.hashtags || '';
    $('hookChars').textContent = String((r.hook || '').length);
    $('revealChars').textContent = String((r.reveal || '').length);
    renderBibleUi(r);
  }

  function syncControls() {
    const i = state.rows.length ? state.current : 0;
    const fieldMap = {
      style: 'style',
      palette: 'palette',
      font: 'font',
      bodyFont: 'bodyFont',
      textMode: 'textMode',
      textEffect: 'textEffect',
      transition: 'transition',
      framing: 'framing',
      cameraMotion: 'cameraMotion',
      sceneTransition: 'sceneTransition',
      clipTransition: 'clipTransition',
      clipTransitionDur: 'clipTransitionDur',
      clipSfx: 'clipSfx',
      textSfx: 'textSfx',
      sfxVolume: 'sfxVolume',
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
      if (!$(domId)) continue;
      const val = state.rows.length ? value(i, key) : state.base[key];
      $(domId).value = String(val);
    }
    $('uppercaseHook').checked = Boolean(state.rows.length ? value(i, 'uppercaseHook') : state.base.uppercaseHook);
    $('progressBar').checked = Boolean(state.rows.length ? value(i, 'progressBar') : state.base.progressBar);
    $('rotate').checked = state.rotate;
    $('onlyFavorites').checked = state.onlyFavorites;
    syncTemplateEditor();

    if (state.onlyFavorites && state.favorites.length) {
      $('designScopeHint').textContent = `Usando solo ${state.favorites.length} favorita(s) ★`;
    } else if (state.rotate) {
      $('designScopeHint').textContent = `Variedad automática activa (${P.templates.length} diseños)`;
    } else {
      $('designScopeHint').textContent = 'Plantilla global uniforme';
    }

    $('handle').value = state.handle;
    $('watermarkSize').value = String(state.watermarkSize);
    $('profileAvatar').textContent = (state.handle.replace(/^@/, '')[0] || '@').toUpperCase();
    $('audioVolume').value = String(state.audioVolume);
    updateLabels();
    renderTemplateGrid();
    updateSummaryChips();
    syncEditorFields();
    syncQuickPreviewControls();
    renderClipTimeline();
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

      const isCarRow = isCarouselRow(r);
      const curStyle = value(i, 'style');
      const tplTag = document.createElement('span');
      tplTag.className = 'pill-tag';
      if (isCarRow) {
        const nSlides = Array.isArray(r.directorPlan?.editorialSlides) && r.directorPlan.editorialSlides.length
          ? r.directorPlan.editorialSlides.length
          : (Array.isArray(r.directorPlan?.beats) && r.directorPlan.beats.length ? r.directorPlan.beats.length : (Array.isArray(r.clips) ? r.clips.length : 0));
        tplTag.style.background = '#2563eb';
        tplTag.style.color = '#fff';
        tplTag.style.fontWeight = '700';
        tplTag.textContent = nSlides > 0 ? `🧩 CARRUSEL · ${nSlides} láminas` : '🧩 CARRUSEL';
        rowEl.classList.add('is-carousel-row');
      } else {
        const tplObj = P.templateById[curStyle];
        const favPrefix = state.favorites.includes(curStyle) ? '★ ' : '';
        tplTag.textContent = r.premiumEvaluation
          ? `✨ ${r.premiumEvaluation.archetypeLabel} · ${r.premiumEvaluation.average}/10`
          : (favPrefix + (tplObj ? tplObj.label.split(' ')[0] : 'Estilo'));
      }
      badges.append(tplTag);

      if (Array.isArray(r.clips) && r.clips.length > 0) {
        const clipTag = document.createElement('span');
        clipTag.className = 'pill-tag edited';
        const nImg = r.clips.filter(c => c.type === 'image').length;
        const nVid = r.clips.filter(c => c.type === 'video').length;
        clipTag.textContent = nImg && nVid ? `${nVid}V+${nImg}F` : nImg ? `🖼 ${nImg}F` : `🎞 ${nVid}V`;
        badges.append(clipTag);
      } else if (state.videos.length) {
        const vidTag = document.createElement('span');
        vidTag.className = 'pill-tag';
        const vSel = value(i, 'video');
        const vIdx = vSel === 'auto' ? (i % state.videos.length) : Number(vSel);
        vidTag.textContent = `V${(Number.isFinite(vIdx) ? vIdx : 0) + 1}`;
        badges.append(vidTag);
      }

      if (r.voice?.url) {
        const vTag = document.createElement('span');
        vTag.className = 'pill-tag';
        vTag.title = 'Voz neural sincronizada';
        vTag.textContent = '🎙';
        badges.append(vTag);
      }
      if (state.audio?.url) {
        const mTag = document.createElement('span');
        mTag.className = 'pill-tag';
        mTag.title = 'Música de fondo lista';
        mTag.textContent = '🎵';
        badges.append(mTag);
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
        makeAct('🔄', 'Cambiar clips de Pixabay para este reel', '', async () => {
          if (!window.PremiumProducer) return toast('Producción Premium no disponible');
          if (state.rows[i]?.cfg?.cleanPhotosOnly) delete state.rows[i].cfg.cleanPhotosOnly;
          status(`🔄 Buscando nuevos clips HD de Pixabay para reel ${i + 1}…`);
          state.directorMode = true;
          state.premiumMode = true;
          await window.PremiumProducer.prepareReel(i, {
            usePixabay: true,
            useVoice: true, // si ya tiene voz no se vuelve a generar; si no la tenía, se intenta de nuevo
            forceNewClips: true,
            log: m => status(`Reel ${i + 1}: ${m}`)
          });
          if (state.current === i) await loadVideo(i).then(() => drawCurrent(0));
          renderList();
          changed();
          toast(`🔄 Nuevos clips HD listos para reel ${i + 1}`);
        }),
        makeAct('🎨', 'Cambiar estilo / arquetipo de este reel', '', async () => {
          if (!window.PremiumProducer) return toast('Producción Premium no disponible');
          if (state.rows[i]?.cfg?.cleanPhotosOnly) delete state.rows[i].cfg.cleanPhotosOnly;
          status(`🎨 Rotando estilo del reel ${i + 1}…`);
          state.premiumMode = true;
          await window.PremiumProducer.prepareReel(i, {
            usePixabay: false,
            useVoice: true, // si ya tiene voz no se vuelve a generar; si no la tenía, se intenta de nuevo
            rotateArchetype: true,
            log: m => status(`Reel ${i + 1}: ${m}`)
          });
          if (state.current === i) await loadVideo(i).then(() => drawCurrent(0));
          renderList();
          changed();
          toast(`🎨 Estilo actualizado para reel ${i + 1}`);
        }),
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
      cfg: structuredClone(src.cfg || {})
    };
    for (const k of ['clips', 'voiceClips', 'subtitles']) {
      if (src[k]) copy[k] = structuredClone(src[k]);
    }
    state.rows.splice(i + 1, 0, copy);
    state.current = i + 1;
    refreshAll();
    changed();
    toast('Reel duplicado');
  }

  function deleteRow(i) {
    if (!state.rows[i]) return;
    // Borrar mientras la fábrica exporta deja el índice apuntando a un reel que ya no existe («6 / 3»).
    if (state.exporting) { toast('Esperá a que termine la exportación para borrar reels.'); return; }
    window.DirectorBrain?.reward(window.DirectorBrain.reelKey(state.rows[i], i), 0.1);
    state.rows.splice(i, 1);
    if (state.current >= state.rows.length) {
      state.current = Math.max(0, state.rows.length - 1);
    }
    refreshAll();
    changed();
  }

  function activateWorkspaceStep(cardId) {
    const panels = [...document.querySelectorAll('.ws-panel')];
    const navBtns = [...document.querySelectorAll('.ws-step-btn')];
    if (!panels.length) return;
    panels.forEach(p => {
      const match = p.id === cardId;
      p.classList.toggle('is-active', match);
      if (match && p.tagName === 'DETAILS') p.open = true;
    });
    navBtns.forEach(b => {
      b.classList.toggle('active', b.dataset.wsTarget === cardId);
    });
  }

  const isPlaceholderRow = r => Boolean(r && (r.isPlaceholder || /^(escribe aqu[ií] una frase|tu t[ií]tulo aqu[ií]|desarrolla aqu[ií] la idea)/i.test(String(r.hook || '').trim())) && !String(r.problem || r.development || r.voiceover || '').trim());

  function addBlankReel() {
    const n = state.rows.length + 1;
    state.rows.push({
      id: `manual-${n}`,
      badge: `EDICIÓN ${String(n).padStart(2, '0')}`,
      hook: 'Escribe aquí una frase que atrape en 2 segundos',
      reveal: 'Desarrolla aquí la idea clave, el ejemplo o el cierre editorial.',
      description: '',
      hashtags: '#reels #contenido',
      isPlaceholder: true,
      cfg: {}
    });
    state.current = state.rows.length - 1;
    activateWorkspaceStep('scriptsCard');
    refreshAll();
    changed();
    $('editHook').focus();
    $('editHook').select();
  }

  /* Clip Timeline, Multi-Image (min 5), Multi-Video & Trimmer Engine */
  function videoFor(i) {
    if (!state.videos.length) return null;
    const selected = state.rows.length ? value(i, 'video') : state.base.video;
    if (selected === 'auto') return state.videos[i % state.videos.length];
    return state.videos[Number(selected)] || state.videos[i % state.videos.length];
  }

  function videoIndexFor(i) {
    if (!state.videos.length) return -1;
    const selected = state.rows.length ? value(i, 'video') : state.base.video;
    if (selected === 'auto') return i % state.videos.length;
    if (selected === 'none') return -1; // reel sin video (fondo de la plantilla), p. ej. desde una receta
    const n = Number(selected);
    return Number.isFinite(n) && state.videos[n] ? n : (i % state.videos.length);
  }

  function clipSourceDuration(clip) {
    if (!clip) return 4;
    if (clip.type === 'image') return Math.max(0.5, Number(clip.duration) || 1.8);
    const v = state.videos[clip.mediaIndex];
    const fullDur = (v && v.duration > 0.2) ? v.duration : 6;
    return fullDur;
  }

  function clipEffectiveDuration(clip, speed = 1) {
    if (!clip) return 2;
    if (clip.type === 'image') {
      return Math.max(0.5, Number(clip.duration) || 1.8);
    }
    const full = clipSourceDuration(clip);
    const s = clamp(Number(clip.trimStart) || 0, 0, Math.max(0, full - 0.3));
    const e = clamp(Number(clip.trimEnd) > 0 ? Number(clip.trimEnd) : full, s + 0.3, full);
    return Math.max(0.35, (e - s) / Math.max(0.1, (Number(speed) || 1) * clipSpeedOf(clip)));
  }

  // Velocidad propia de cada video (se multiplica por la velocidad general del reel + speedRamp opcional)
  /** Clip de avatar (marcado por Auto-avatar/Director o porque el video es de la carpeta Avatar). */
  function isAvatarClip(clip) {
    if (!clip || clip.type !== 'video') return false;
    if (clip.avatar) return true;
    const v = state.videos[clip.mediaIndex];
    return Boolean(v && (v.isAvatar || window.AvatarAutopilot?.isAvatarVideo?.(v)));
  }

  function clipSpeedOf(clip, localT = 0, clipDur = 0) {
    const v = Number(clip?.speed);
    let base = clip?.type === 'video' && Number.isFinite(v) && v > 0 ? clamp(v, 0.25, 3) : 1;
    if (clip?.speedRamp && clipDur > 0.8) {
      const p = clamp(localT / clipDur, 0, 1);
      if (clip.speedRamp === 'impact-slow') base *= p < 0.35 ? 1.24 : 0.88;
      else if (clip.speedRamp === 'accelerate-out') base *= p > 0.65 ? 1.24 : 0.92;
      else if (clip.speedRamp === 'hero-slow') base *= 0.86;
    }
    return clamp(base, 0.25, 3);
  }

  function getClipsForRow(i) {
    const row = state.rows[i];
    if (!row) return [];
    if (Array.isArray(row.clips) && row.clips.length > 0) {
      return row.clips;
    }
    const vIdx = videoIndexFor(i);
    if (vIdx >= 0 && state.videos[vIdx]) {
      const v = state.videos[vIdx];
      return [{
        type: 'video',
        mediaIndex: vIdx,
        trimStart: 0,
        trimEnd: v.duration > 0.2 ? v.duration : 0,
        _virtual: true
      }];
    }
    return [];
  }

  /** Frases que dice el avatar/clon en este reel, en el orden de los cortes (la primera es la apertura). */
  function avatarPhrasesOfRow(i) {
    const out = [];
    for (const c of getClipsForRow(i)) {
      if (c.type !== 'video') continue;
      const v = state.videos[c.mediaIndex];
      const p = String(v?.avatarPhrase || v?.clonePhrase || '').replace(/\s+/g, ' ').trim();
      if (p && !out.includes(p)) out.push(p);
    }
    return out.slice(0, 6);
  }

  function hasMultiClips(i) {
    const row = state.rows[i];
    return Boolean(row && Array.isArray(row.clips) && row.clips.length > 1);
  }

  // La duración pasa a depender de la historia: una advertencia no necesita
  // el mismo aire que un caso, una comparación o un mini tutorial.
  // Segundos que un texto necesita en pantalla para leerse cómodo (~2.8 palabras/s + entrada).
  function readSeconds(text, min = 1.6, max = 6.5) {
    const words = String(text || '').split(/\s+/).filter(Boolean).length;
    return clamp(0.7 + words / 2.8, min, max);
  }

  // Quita repetidos y piezas que se pisan. Si un texto largo es la suma de otros más cortos
  // (la revelación suele ser valor + solución) se quedan los cortos: se leen mejor en pantalla.
  function uniqueScriptPieces(pieces) {
    const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    let list = pieces.map(p => ({ ...p, text: String(p.text || '').replace(/\s+/g, ' ').trim() }))
      .map(p => ({ ...p, n: norm(p.text) })).filter(p => p.n);
    list = list.filter((p, k) => list.findIndex(q => q.n === p.n) === k);
    const drop = new Set();
    for (const p of list) {
      const inner = list.filter(q => q !== p && p.n.includes(q.n));
      if (!inner.length) continue;
      const covered = inner.reduce((sum, q) => sum + q.n.length, 0);
      if (covered >= p.n.length * 0.8) drop.add(p);
      else inner.forEach(q => drop.add(q));
    }
    return list.filter(p => !drop.has(p)).map(({ n, ...rest }) => rest);
  }

  /** Subtítulo de escena de hasta 140 caracteres sin cortar palabras ni ideas (sin "…"). */
  function clipCaption140(text) {
    const s = String(text || '');
    return s.length <= 140 ? s : (window.ScriptClarity ? window.ScriptClarity.fitChars(s, 140) : s.slice(0, s.lastIndexOf(' ', 140)));
  }

  /** Texto de etapa completo: si es muy largo se resume a una idea entera, nunca con "…". */
  function cutAtWord(text, max = 150) {
    const s = String(text || '').trim();
    if (s.length <= max) return s;
    if (window.ScriptClarity) return window.ScriptClarity.fitChars(s, max);
    return s;
  }

  /**
   * Arma las etapas de texto que cuentan el guion después del gancho. Cada etapa dura
   * lo que tarda en leerse, se encadenan sin huecos y llegan hasta el final del reel
   * (la pregunta / CTA queda como cierre). Si no entran todas, se descartan primero
   * las de menor prioridad para no acelerar la lectura.
   */
  function planRevealStages(row, idx = 0) {
    if (!row) return [];
    const D = effectiveReelDuration(idx) || 12;
    const pieces = uniqueScriptPieces([
      { text: row.bridge || row.hook2, prio: 3 },
      { text: row.problem, prio: 4 },
      { text: row.development, prio: 1 },
      { text: row.value, prio: 5 },
      { text: row.delivery, prio: 5 },
      { text: row.solution, prio: 6 },
      { text: row.application, prio: 2 },
      { text: row.question || row.interactionQuestion, prio: 7 }
    ]).filter(p => p.text !== String(row.hook || '').trim())
      // Lo que la persona ya corrigió antes se usa corregido; lo que descartó no se vuelve a mostrar
      .map(p => ({ ...p, text: window.ReelBrain?.rewrite?.(p.text) || p.text }))
      .filter(p => !window.ReelBrain?.isBanned?.(p.text));
    let source = pieces.length ? pieces
      : String(row.reveal || '').split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean).map((text, k) => ({ text, prio: 10 - k }));
    if (!source.length) return [];
    const hookEnd = getLayerTiming(idx, 'hook')?.end || Math.min(3.4, D * 0.3);
    // La primera etapa toma la posta justo cuando sale el gancho (cruce corto): nunca hay pantalla vacía
    // y cada texto queda solo, grande y legible.
    const startAt = clamp(hookEnd - 0.2, 0.8, Math.max(0.8, D - 2.5));
    const endAt = Math.max(startAt + 1.5, D - 0.05);
    const avail = endAt - startAt;
    const need = list => list.reduce((sum, p) => sum + readSeconds(p.text), 0);
    // Sin apurar la lectura: si no entran, se saca la etapa de menor prioridad (mínimo 2).
    while (source.length > 2 && need(source) > avail * 1.25) {
      const drop = source.reduce((low, p) => (p.prio < low.prio ? p : low), source[0]);
      source = source.filter(p => p !== drop);
    }
    // Reels largos con poco texto: no estirar cada frase más del doble; se suman frases de la revelación.
    if (need(source) * 2 < avail) {
      const extra = String(row.reveal || '').split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean)
        .map(text => ({ text, prio: 0 }));
      source = uniqueScriptPieces([...source.slice(0, -1), ...extra, ...source.slice(-1)]);
    }
    const weights = source.map(p => readSeconds(p.text));
    const total = weights.reduce((a, b) => a + b, 0);
    let cursor = startAt;
    return source.map((p, n) => {
      const isLast = n === source.length - 1;
      const dur = isLast ? endAt - cursor : avail * (weights[n] / total);
      const start = cursor;
      cursor += dur;
      const words = p.text.split(/\s+/).length;
      // Junto al gancho se lee como subtítulo; sola en pantalla se agranda para que se lea en el celular.
      const scale = words <= 9 ? 1.3 : words <= 16 ? 1.18 : 1.06;
      return {
        id: `reveal-stage-${row.id || idx}-${n + 1}`,
        kind: 'reveal',
        autoRevealStage: true,
        stage: n + 1,
        text: cutAtWord(p.text, 150),
        start: Number(start.toFixed(2)),
        duration: Number(Math.max(0.6, dur).toFixed(2)),
        scale,
        // 'auto-flow': el renderer elige scroll desde arriba o desde abajo según hacia dónde se mueve el texto
        transition: 'auto-flow',
        plannedFor: Number(D.toFixed(2))
      };
    }).map(s => Object.assign(s, { _autoStart: s.start, _autoDur: s.duration, _autoText: s.text }));
  }

  /**
   * Si la duración del reel cambió (se subieron clips, voz o se recortó) y las etapas
   * automáticas no se tocaron a mano, se vuelven a repartir para no dejar huecos ni cortarlas.
   */
  function refitAutoRevealStages(i) {
    const row = state.rows[i];
    const list = row?.cfg?.extraTexts;
    if (!Array.isArray(list) || row.cfg.revealStagesVersion !== 'v2') return;
    const stages = list.filter(x => x?.autoRevealStage);
    if (!stages.length || stages.some(s => !(s.plannedFor > 0) || s.manual)) return;
    const D = effectiveReelDuration(i);
    if (Math.abs(D - stages[0].plannedFor) < 0.25) return;
    // Si la persona movió o estiró una etapa, sus tiempos mandan y no se reacomodan más.
    if (stages.some(s => s._autoStart !== s.start || s._autoDur !== s.duration)) {
      stages.forEach(s => { s.manual = true; });
      return;
    }
    const fresh = planRevealStages(row, i);
    if (!fresh.length) return;
    // Conserva los textos que se corrigieron a mano en las etapas existentes
    fresh.forEach(f => {
      const old = stages.find(s => s.id === f.id);
      if (old && old._autoText !== undefined && old.text !== old._autoText) f.text = old.text;
    });
    row.cfg.extraTexts = list.filter(x => !x?.autoRevealStage).concat(fresh);
  }

  function scriptDurationForRow(row, index = 0) {
    if (!row) return 8;
    const text = uniqueScriptPieces([row.hook, row.bridge, row.hook2, row.problem, row.development, row.value, row.delivery, row.solution, row.application, row.question, row.cta, row.reveal]
      .map(t => ({ text: t }))).map(p => p.text).join(' ');
    const words = text.split(/\s+/).filter(Boolean).length;
    const type = `${row.contentType || ''} ${row.contentFormat || ''} ${row.pillar || ''} ${row.framework || ''}`.toLowerCase();
    const mode = /hist|caso|story|detr[aá]s/.test(type) ? 'historia'
      : /tutorial|educ|paso|gu[ií]a/.test(type) ? 'tutorial'
        : /compar|mito|debate|opini/.test(type) ? 'contraste' : 'problema';
    const floors = { problema: 11, contraste: 16, tutorial: 22, historia: 28 };
    const ceilings = { problema: 18, contraste: 27, tutorial: 38, historia: 52 };
    const base = Math.round(words / 2.45 + (mode === 'problema' ? 2 : 4));
    const jitter = ((String(row.id || index).split('').reduce((n, c) => n + c.charCodeAt(0), 0) % 5) - 2);
    return clamp(base + jitter, floors[mode], ceilings[mode]);
  }

  function narrativeModeForRow(row, index = 0) {
    const type = `${row?.contentType || ''} ${row?.contentFormat || ''} ${row?.pillar || ''} ${row?.framework || ''}`.toLowerCase();
    if (/hist|caso|story|detr[aá]s/.test(type)) return 'historia';
    if (/tutorial|educ|paso|gu[ií]a/.test(type)) return 'tutorial';
    if (/compar|mito|debate|opini/.test(type)) return 'contraste';
    return ['problema', 'tutorial', 'contraste', 'historia'][index % 4];
  }

  function mediaTotalDuration(i) {
    const clips = getClipsForRow(i);
    const speed = Number(state.rows.length ? value(i, 'speed') : state.base.speed) || 1;
    return clips.reduce((sum, clip) => sum + clipEffectiveDuration(clip, speed), 0);
  }

  function templateSegmentConfig(row, id, fallbackDuration) {
    row.cfg ??= {};
    row.cfg.templateSegments ??= [];
    let segment = row.cfg.templateSegments.find(item => item.id === id);
    if (!segment) {
      segment = { id, enabled: true, duration: Number(fallbackDuration.toFixed(2)), transition: 'crossfade' };
      row.cfg.templateSegments.push(segment);
    }
    segment.enabled = segment.enabled !== false;
    segment.duration = clamp(Number(segment.duration) || fallbackDuration, 0.4, 12);
    segment.transition ||= 'crossfade';
    // Cada pausa puede tener su plantilla y su texto (vacío = plantilla y texto del reel)
    if (segment.styleId && !P.templateById[segment.styleId]) delete segment.styleId;
    return segment;
  }

  // Plantillas del pack «Pausa» que se reparten al activar las pausas, para que cada una se vea distinta
  const PAUSE_ROTATION = ['mito-vs-realidad', 'checklist-3-pasos', 'hud-metrica', 'pregunta-directa', 'antes-y-despues', 'error-comun', 'tip-numerado', 'tarjeta-story-cta'];
  function templateSegmentLabel(segment, row) {
    const id = segment?.styleId || row?.cfg?.style || state.base.style;
    return P.templateById[id]?.label || 'plantilla';
  }
  // Inspector de una pausa: su plantilla y su texto propio (gancho + revelación)
  function syncTemplateSegmentEditor(segment, row) {
    const anchor = $('layerInspTxWrap');
    if (!anchor) return;
    let wrap = $('layerInspTplSegWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'layerInspTplSegWrap';
      wrap.className = 'field';
      wrap.innerHTML = '<label for="tlSegStyle">Plantilla de esta pausa</label><select id="tlSegStyle"></select>'
        + '<label for="tlSegHook" style="margin-top:6px">Texto principal de la pausa</label><input id="tlSegHook" type="text" maxlength="120" placeholder="Vacío = gancho del reel">'
        + '<label for="tlSegReveal" style="margin-top:6px">Texto secundario</label><textarea id="tlSegReveal" rows="2" maxlength="220" placeholder="Vacío = revelación del reel. Para listas: 1. … / 2. … / 3. …"></textarea>';
      anchor.after(wrap);
    }
    wrap.hidden = !segment;
    if (!segment) return;
    const sel = $('tlSegStyle');
    const rowStyle = row?.cfg?.style || value(state.current, 'style');
    const groups = {};
    P.templates.forEach(tpl => { (groups[tpl.category || 'Otras'] ??= []).push(tpl); });
    sel.replaceChildren();
    const same = document.createElement('option');
    same.value = '';
    same.textContent = `Igual que el reel (${P.templateById[rowStyle]?.label || rowStyle})`;
    sel.append(same);
    Object.entries(groups).forEach(([cat, list]) => {
      const og = document.createElement('optgroup');
      og.label = cat;
      list.forEach(tpl => { const op = document.createElement('option'); op.value = tpl.id; op.textContent = tpl.label; og.append(op); });
      sel.append(og);
    });
    sel.value = segment.styleId && P.templateById[segment.styleId] ? segment.styleId : '';
    $('tlSegHook').value = segment.hook || '';
    $('tlSegReveal').value = segment.reveal || '';
    const apply = (persist) => {
      const st = sel.value;
      if (st) segment.styleId = st; else delete segment.styleId;
      segment.hook = $('tlSegHook').value.trim().slice(0, 120);
      segment.reveal = $('tlSegReveal').value.trim().slice(0, 220);
      if (!segment.hook) delete segment.hook;
      if (!segment.reveal) delete segment.reveal;
      drawCurrent(state.scrubT);
      if (persist) { renderLayersTimeline(); changed(); }
    };
    sel.onchange = () => apply(true);
    $('tlSegHook').oninput = () => apply(false);
    $('tlSegReveal').oninput = () => apply(false);
    $('tlSegHook').onchange = () => apply(true);
    $('tlSegReveal').onchange = () => apply(true);
  }

  function setInterleaveTemplates(i, on) {
    const row = state.rows[i];
    if (!row) return;
    row.cfg ??= {};
    row.cfg.interleaveTemplate = Boolean(on);
    if (on) {
      const clips = getClipsForRow(i);
      const rowStyle = P.resolveStyleId?.(value(i, 'style')) || value(i, 'style');
      const pool = PAUSE_ROTATION.filter(id => P.templateById[id] && id !== rowStyle);
      clips.slice(0, -1).forEach((_, idx) => {
        const seg = templateSegmentConfig(row, `between-${idx}`, clamp(Number(row.cfg.templateGap) || 2.1, 0.8, 4.5));
        seg.enabled = true;
        if (!seg.styleId && pool.length) seg.styleId = pool[idx % pool.length];
      });
    }
  }

  // La plantilla recupera el protagonismo entre medios. Estos segmentos son
  // virtuales: no alteran los clips guardados y permiten intercalar video,
  // imagen y diseño sin duplicar archivos ni romper proyectos anteriores.
  /** Duración de cada clip tal como la usa la línea de tiempo (para el control de calidad). */
  function qcClipDuration(i) {
    const speed = Number(state.rows.length ? value(i, 'speed') : state.base.speed) || 1;
    return clip => {
      let d = clipEffectiveDuration(clip, speed);
      // Las plantillas intercaladas (y la del final) también tienen imagen: cuentan como cobertura del clip anterior
      const entries = mediaTimelineEntries(i);
      const k = entries.findIndex(e => e.kind === 'media' && e.clip === clip);
      if (k >= 0 && entries[k + 1]?.kind === 'template') d += Number(entries[k + 1].duration) || 0;
      return d;
    };
  }

  function mediaTimelineEntries(i) {
    const clips = getClipsForRow(i);
    if (!clips.length) return [];
    const row = state.rows[i] || {};
    const speed = Number(state.rows.length ? value(i, 'speed') : state.base.speed) || 1;
    const gap = clamp(Number(row.cfg?.templateGap) || 2.1, 0.8, 4.5);
    const between = row.cfg?.interleaveTemplate === true && clips.length > 1;
    const entries = [];
    let mediaSum = 0;
    clips.forEach((clip, idx) => {
      const duration = clipEffectiveDuration(clip, speed);
      entries.push({ kind: 'media', clip, clipIndex: idx, duration });
      mediaSum += duration;
      if (between && idx < clips.length - 1) {
        const segment = templateSegmentConfig(row, `between-${idx}`, gap);
        if (segment.enabled) entries.push({ kind: 'template', templateId: segment.id, segment, duration: segment.duration });
      }
    });
    const configured = row.cfg?.durationMode === 'auto'
      ? (Number(row.estimatedDuration) > 0 ? clamp(Number(row.estimatedDuration), 10, 60) : scriptDurationForRow(row, i))
      : Number(value(i, 'duration')) || mediaSum;
    const minimum = mediaSum + entries.filter(entry => entry.kind === 'template').reduce((sum, entry) => sum + entry.duration, 0);
    const desired = Math.max(minimum, configured);
    const current = entries.reduce((sum, entry) => sum + entry.duration, 0);
    if (row.cfg?.interleaveTemplate === true && desired > current + 0.05) {
      const segment = templateSegmentConfig(row, 'tail', desired - current);
      if (segment.enabled) entries.push({ kind: 'template', templateId: segment.id, segment, duration: segment.duration, tail: true });
    }
    // Placa final con los datos del negocio (dirección, horario, WhatsApp u oferta). La pone la creación automática
    // solo en los reels que la necesitan (business-info.mjs); va siempre al final aunque el Director apague las pausas.
    // En las historias no va (duran 15 s y la placa se comería el video).
    const card = row.businessEndCard;
    if (card && !state._storyPass && (card.title || (Array.isArray(card.lines) && card.lines.length))) {
      const segment = templateSegmentConfig(row, 'business-card', 3);
      if (P.templateById['tarjeta-story-cta']) segment.styleId = 'tarjeta-story-cta';
      segment.hook = String(card.title || '').slice(0, 120);
      segment.reveal = (Array.isArray(card.lines) ? card.lines : []).join('  ·  ').slice(0, 420);
      segment.badge = String(card.badge || '');
      if (segment.enabled) entries.push({ kind: 'template', templateId: segment.id, segment, duration: segment.duration, tail: true });
    }
    return entries;
  }

  function effectiveReelDuration(i) {
    const row = state.rows[i];
    const voice = window.StudioAudio?.voiceEnd(i) || 0;
    if (row && Array.isArray(row.clips) && row.clips.length > 0) {
      const clipsTotal = Math.max(1.5, Number(mediaTimelineEntries(i).reduce((sum, entry) => sum + entry.duration, 0).toFixed(2)));
      const dirTotal = Number(row.directorPlan?.total) || 0;
      const best = Math.max(clipsTotal, voice > clipsTotal ? Math.min(90, Number(voice.toFixed(2))) : 0, dirTotal > clipsTotal ? Math.min(90, dirTotal) : 0);
      return state._storyPass ? Math.min(best, 15) : best;
    }
    const rowAutoDuration = row?.cfg?.durationMode === 'auto'
      ? (Number(row.estimatedDuration) > 0 ? clamp(Number(row.estimatedDuration), 10, 60) : scriptDurationForRow(row, i))
      : 0;
    // Un reel armado por el Director/Premium dura lo que planeó (ya ajustado a la voz), no la duración genérica de la plantilla
    const planTotal = Number(row?.directorPlan?.total) > 0 ? Math.min(90, Number(row.directorPlan.total)) : 0;
    const base = planTotal || rowAutoDuration || Number(state.rows.length ? value(i, 'duration') : state.base.duration) || 8;
    const total = voice > base ? Math.min(90, Number(voice.toFixed(2))) : base;
    // Al grabar la versión HISTORIA, Instagram corta a los 15 s: se ajusta para que el cierre se vea
    return state._storyPass ? Math.min(total, 15) : total;
  }

  function isCarouselRow(row) {
    return Boolean(row?.cfg?.isCarousel || row?.cfg?.staticCarousel || row?.format === 'carousel' || row?.directorPlan?.isCarousel || row?.directorPlan?.staticCarousel);
  }

  function ensureRowClips(i) {
    const row = state.rows[i];
    if (!row) return [];
    if (isCarouselRow(row)) {
      row.clips = Array.isArray(row.clips) ? row.clips.filter(c => c && c.type === 'image') : [];
      return row.clips;
    }
    if (!Array.isArray(row.clips) || !row.clips.length) {
      const vIdx = videoIndexFor(i);
      if (vIdx >= 0 && state.videos[vIdx]) {
        const v = state.videos[vIdx];
        row.clips = [{
          type: 'video',
          mediaIndex: vIdx,
          trimStart: 0,
          trimEnd: v.duration > 0.2 ? v.duration : 6
        }];
      } else {
        row.clips = [];
      }
    }
    return row.clips;
  }

  function resolveTimelineAt(i, t) {
    const entries = mediaTimelineEntries(i);
    if (!entries.length) return null;
    let acc = 0;
    let afterTemplate = false;
    for (const entry of entries) {
      const dur = entry.duration;
      if (t < acc + dur || entry === entries[entries.length - 1]) {
        const localT = clamp(t - acc, 0, dur);
        if (entry.kind === 'template') {
          return { clipIndex: -1, clip: null, prevClip: null, clipLocalT: localT, clipDur: dur,
            clipStartGlobal: acc, transitionId: entry.segment?.transition || 'none', transitionProgress: 1, isTemplate: true,
            segment: entry.segment ? { ...entry.segment, start: acc, duration: dur } : null };
        }
        const c = entry.clip;
        const idx = entry.clipIndex;
        const txId = c.transition || value(i, 'clipTransition') || 'crossfade';
        const clips = getClipsForRow(i);
        const customTxDur = Number(c.transitionDur) || Number(value(i, 'clipTransitionDur')) || CLIP_TX_DURATION;
        const txDur = Math.min(customTxDur, dur * 0.65);
        const inTx = idx > 0 && txId !== 'none' && localT < txDur;
        return {
          clipIndex: idx,
          clip: c,
          // Después de una pausa de plantilla no hay clip saliente: no mezclar con un cuadro de antes de la pausa
          prevClip: idx > 0 && !afterTemplate ? clips[idx - 1] : null,
          clipLocalT: localT,
          clipDur: dur,
          clipStartGlobal: acc,
          transitionId: txId,
          transitionProgress: inTx ? clamp(localT / Math.max(0.05, txDur), 0, 1) : 1
        };
      }
      acc += dur;
      afterTemplate = entry.kind === 'template';
    }
    return null;
  }

  function capturePrevFrameFromSource(src) {
    if (!src) return;
    try {
      const sw = src.videoWidth || src.naturalWidth || 0;
      const sh = src.videoHeight || src.naturalHeight || 0;
      if (!sw || !sh) return;
      prevFrameCanvas.width = sw;
      prevFrameCanvas.height = sh;
      prevFrameCtx.imageSmoothingEnabled = true;
      prevFrameCtx.imageSmoothingQuality = 'high';
      prevFrameCtx.clearRect(0, 0, sw, sh);
      prevFrameCtx.drawImage(src, 0, 0, sw, sh);
      prevFrameReady = true;
    } catch (_) {
      prevFrameReady = false;
    }
  }

  function getClipVideoElement(vEntry) {
    if (!vEntry) return null;
    if (!vEntry.el) {
      const el = document.createElement('video');
      // No silenciar el elemento: su pista se enruta por Web Audio.
      // `muted=true` aquí eliminaba también el audio del MediaElementSource.
      el.muted = false;
      el.playsInline = true;
      el.preload = 'metadata';
      if (/^https?:/i.test(String(vEntry.url || ''))) el.crossOrigin = 'anonymous';
      el.addEventListener('loadeddata', () => {
        if (!state.playing && !state.exporting) drawCurrent(state.scrubT);
      });
      el.addEventListener('error', () => {
        el._waitingReady = false;
        const code = el.error?.code || 0;
        console.warn('[VideoClip] Error cargando video:', vEntry.name, code, el.error?.message || '');
      });
      el.src = vEntry.url;
      vEntry.el = el;
    }
    connectClipVideoAudio(vEntry);
    return vEntry.el;
  }

  function connectClipVideoAudio(vEntry) {
    if (!audioGraph || !vEntry?.el || vEntry.audioSource) return;
    try {
      vEntry.audioSource = audioGraph.ac.createMediaElementSource(vEntry.el);
      vEntry.audioSource.connect(audioGraph.videoExportGain);
      vEntry.audioSource.connect(audioGraph.videoMonitorGain);
      vEntry.el.muted = false;
    } catch (_) {
      // Un elemento solo puede tener un MediaElementSource; si ya fue conectado
      // por el navegador conservamos la reproducción visual sin romper el reel.
    }
  }

  /** Libera los reproductores de video que el reel `i` no usa. Al grabar varios reels seguidos se
   * acumulaban decenas de <video> en HD y el navegador dejaba de decodificar: escenas en negro. */
  function releaseClipVideosExcept(i) {
    const keep = new Set();
    getClipsForRow(i).forEach(c => {
      if (c.type === 'video') keep.add(c.mediaIndex);
      if (c.overlayMedia?.type === 'video' && Number.isInteger(Number(c.overlayMedia.mediaIndex))) {
        keep.add(Number(c.overlayMedia.mediaIndex));
      }
    });
    state.videos.forEach((v, ix) => {
      if (!v?.el || keep.has(ix) || v.el === video) return;
      try { v.el.pause(); v.el.removeAttribute('src'); v.el.load(); } catch (_) {}
      try { v.audioSource?.disconnect(); } catch (_) {}
      v.el = null;
      v.audioSource = null;
    });
  }

  function pauseAllClipVideos(exceptEl = null, exceptEl2 = null) {
    for (const vEntry of state.videos) {
      if (vEntry?.el && vEntry.el !== exceptEl && vEntry.el !== exceptEl2 && !vEntry.el.paused) {
        try { vEntry.el.pause(); } catch (_) {}
      }
    }
  }

  /** Avatar en pantalla sin hablar: clip de avatar silenciado o marcado como «silencio». */
  function isSilentAvatarClip(clip) {
    if (!isAvatarClip(clip)) return false;
    if (clip.muted && clip.keepAudio !== true) return true;
    const v = state.videos[clip.mediaIndex];
    return clip.avatarRole === 'silent' || v?.avatarRole === 'silent' || v?.spokenRole === 'silencio';
  }

  /** Apoyo (video que no es avatar, o imagen) más cercano al clip dentro del reel; si no hay, cualquiera cargado. */
  function silentAvatarSupport(rowIdx, clip) {
    const clips = getClipsForRow(rowIdx) || [];
    const at = clips.indexOf(clip);
    const usable = c => c && c !== clip && (c.type === 'image'
      ? Boolean(state.images[c.mediaIndex]?.img)
      : c.type === 'video' && Boolean(state.videos[c.mediaIndex]) && !isAvatarClip(c));
    if (at >= 0) {
      for (let d = 1; d < clips.length; d++) {
        for (const c of [clips[at + d], clips[at - d]]) if (usable(c)) return { type: c.type, mediaIndex: c.mediaIndex };
      }
    }
    const vi = state.videos.findIndex((v, ix) => v && !isAvatarClip({ type: 'video', mediaIndex: ix }));
    if (vi >= 0) return { type: 'video', mediaIndex: vi };
    const ii = state.images.findIndex(x => x?.img);
    return ii >= 0 ? { type: 'image', mediaIndex: ii } : null;
  }

  function resolveOverlayMedia(clip, clipLocalT, speed, opts = {}, rowIdx = state.current) {
    let ov = clip?.overlayMedia;
    // Regla: el avatar en silencio nunca va a pantalla completa. Si es el clip base va en pantalla dividida
    // (apoyo arriba, avatar abajo); como superpuesto solo se acepta el círculo o la dividida.
    if (isSilentAvatarClip(clip)) {
      const ovIdx = Number(ov?.mediaIndex);
      const ovOk = ov && typeof ov === 'object' && Number.isInteger(ovIdx) && ovIdx >= 0
        && (ov.type === 'image' ? Boolean(state.images[ovIdx]?.img)
          : ov.type === 'video' && Boolean(state.videos[ovIdx]) && !isAvatarClip({ type: 'video', mediaIndex: ovIdx }));
      const support = ovOk ? { type: ov.type, mediaIndex: ovIdx } : silentAvatarSupport(rowIdx, clip);
      if (support) ov = { ...support, mode: 'split', splitRatio: 0.5, position: 'bottom', role: 'silent-avatar-base', layout: 'split-50' };
    } else if (ov && typeof ov === 'object' && ov.type === 'video'
      && (ov.mode === 'pip' || ov.mode === 'pip-circle' || ov.mode === 'pip-editorial' || ov.mode === 'broll' || ov.mode === 'split' || ov.mode === 'split-side')
      && !isAvatarClip(clip) && isAvatarClip({ type: 'video', mediaIndex: Number(ov.mediaIndex) })) {
      // Avatar superpuesto en silencio: permite los encuadres editoriales dinámicos (split, split-side, pip-editorial);
      // normaliza burbuja circular o pantalla completa a dividida 50/50.
      const keepDynamic = ov.mode === 'split' || ov.mode === 'split-side' || ov.mode === 'pip-editorial';
      const nextMode = keepDynamic ? ov.mode : 'split';
      const nextRatio = nextMode === 'split' ? (Number.isFinite(Number(ov.splitRatio)) ? clamp(Number(ov.splitRatio), 0.35, 0.72) : 0.5) : undefined;
      ov = {
        ...ov,
        mode: nextMode,
        ...(nextRatio ? { splitRatio: nextRatio } : {}),
        ...(ov.layout ? { layout: String(ov.layout) } : {}),
        position: nextMode === 'split-side' ? 'right' : nextMode === 'pip-editorial' ? 'bottom-right' : 'bottom',
        role: 'silent-avatar'
      };
    }
    if (!ov || typeof ov !== 'object') return null;
    const mode = ['split', 'split-side', 'pip-editorial', 'pip', 'pip-circle', 'broll'].includes(ov.mode) ? ov.mode : null;
    if (!mode) return null;
    const position = ['top', 'bottom', 'right', 'bottom-right'].includes(ov.position) ? ov.position : 'bottom';
    const splitRatio = mode === 'split' && Number.isFinite(Number(ov.splitRatio)) ? clamp(Number(ov.splitRatio), 0.35, 0.72) : 0;
    const layout = typeof ov.layout === 'string' ? ov.layout : '';
    const role = typeof ov.role === 'string' ? ov.role : '';
    const idx = Number(ov.mediaIndex);
    if (!Number.isInteger(idx) || idx < 0) return null;
    if (ov.type === 'image') {
      const img = state.images[idx]?.img || null;
      return img ? { type: 'image', mode, position, ...(splitRatio ? { splitRatio } : {}), ...(layout ? { layout } : {}), ...(role ? { role } : {}), src: img } : null;
    }
    if (ov.type === 'video') {
      const vEntry = state.videos[idx];
      if (!vEntry) return null;
      const ovVid = getClipVideoElement(vEntry);
      if (!ovVid) return null;
      ovVid.muted = true; // apoyo visual: el audio lo mantiene el clip base
      const ovDur = vEntry.duration > 0.2 ? vEntry.duration : 10;
      const targetT = clamp((clipLocalT * speed) % ovDur, 0, Math.max(0, ovDur - 0.05));
      const redrawOv = () => {
        if (!state.playing && !state.exporting) drawCurrent(state.scrubT);
      };
      if (ovVid.readyState >= 2) {
        const drift = Math.abs((ovVid.currentTime || 0) - targetT);
        if (state.playing || opts.exporting) {
          if (!ovVid.seeking && drift > 0.45) {
            try { ovVid.currentTime = targetT; } catch (_) {}
          }
          if (ovVid.paused) ovVid.play().catch(() => {});
        } else if (!ovVid.seeking && drift > 0.08) {
          ovVid.addEventListener('seeked', redrawOv, { once: true });
          try { ovVid.currentTime = targetT; } catch (_) {}
        }
      } else if (!ovVid._waitingReady) {
        ovVid._waitingReady = true;
        ovVid.addEventListener('canplay', () => {
          ovVid._waitingReady = false;
          if (state.playing || opts.exporting) ovVid.play().catch(() => {});
          else redrawOv();
        }, { once: true });
        if (ovVid.networkState === 0) ovVid.load();
      }
      return { type: 'video', mode, position, ...(splitRatio ? { splitRatio } : {}), ...(layout ? { layout } : {}), ...(role ? { role } : {}), src: ovVid, el: ovVid };
    }
    return null;
  }

  function preloadClipVideo(vEntry, speed = 1, startTime = 0) {
    const el = getClipVideoElement(vEntry);
    if (!el) return Promise.resolve();
    return new Promise(resolve => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        el.playbackRate = speed;
        resolve();
      };
      const seekAndReady = () => {
        el.playbackRate = speed;
        if (Math.abs((el.currentTime || 0) - startTime) > 0.04) {
          el.onseeked = finish;
          try { el.currentTime = startTime; } catch (_) { finish(); }
        } else {
          finish();
        }
      };
      if (el.readyState >= 2) {
        seekAndReady();
        setTimeout(finish, 1200);
        return;
      }
      el.onloadeddata = seekAndReady;
      el.onerror = finish;
      if (!el.src) el.src = vEntry.url;
      el.load();
      setTimeout(finish, 3000);
    });
  }

  async function preloadReelVideos(i) {
    const clips = getClipsForRow(i);
    const speed = Number(state.rows.length ? value(i, 'speed') : state.base.speed) || 1;
    if (!clips.length) return;
    const seen = new Map();
    for (const c of clips) {
      if (c.type === 'video' && state.videos[c.mediaIndex] && !seen.has(c.mediaIndex)) {
        seen.set(c.mediaIndex, Number(c.trimStart) || 0);
      }
    }
    const jobs = [];
    for (const [mIdx, startT] of seen.entries()) {
      if (jobs.length >= 2) break; // precarga máx. 2 decodificadores para cuidar RAM/CPU; el resto carga bajo demanda
      jobs.push(preloadClipVideo(state.videos[mIdx], speed, startT));
    }
    await Promise.all(jobs);
  }

  function loadVideoUrl(url, speed = 1, startTime = 0) {
    if (!url) {
      video.removeAttribute('src');
      state.activeVideoUrl = '';
      return Promise.resolve();
    }
    return new Promise(resolve => {
      if (state.activeVideoUrl === url && video.readyState >= 2) {
        video.playbackRate = speed;
        try { video.currentTime = startTime; } catch (_) {}
        return resolve();
      }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        video.playbackRate = speed;
        try { video.currentTime = startTime; } catch (_) {}
        resolve();
      };
      video.onloadeddata = done;
      video.onerror = done;
      state.activeVideoUrl = url;
      video.src = url;
      video.load();
      setTimeout(done, 2500);
    });
  }

  function loadVideo(i) {
    const clips = getClipsForRow(i);
    const speed = Number(state.rows.length ? value(i, 'speed') : state.base.speed) || 1;
    state.activeTimelineClipIdx = -1;
    state.lastSfxClipIdx = -1;
    prevFrameReady = false;
    pauseAllClipVideos();
    releaseClipVideosExcept(i);

    if (isCarouselRow(state.rows[i])) {
      video.pause();
      video.removeAttribute('src');
      state.activeVideoUrl = '';
      return Promise.resolve();
    }

    if (clips.length > 0) {
      video.pause();
      return preloadReelVideos(i);
    }

    const item = videoFor(i);
    if (!item) {
      video.removeAttribute('src');
      state.activeVideoUrl = '';
      return Promise.resolve();
    }
    return loadVideoUrl(item.url, speed, 0);
  }

  function buildMediaStateFor(i, t, opts = {}) {
    const info = resolveTimelineAt(i, t);
    if (!info) {
      return video;
    }

    if (info.isTemplate) {
      pauseAllClipVideos();
      if (!video.paused) video.pause();
      state.activeTimelineClipIdx = -1;
      prevFrameReady = false;
      return { current: null, prev: null, transition: 'none', transitionProgress: 1,
        clipTime: info.clipLocalT, clipDuration: info.clipDur, clipIndex: -1, isTemplate: true, segment: info.segment };
    }

    const speed = Number(state.rows.length ? value(i, 'speed') : state.base.speed) || 1;
    const isCarMedia = isCarouselRow(state.rows[i]);
    const { clipIndex, clip, prevClip, clipLocalT, clipDur, transitionProgress } = info;
    // En carruseles estáticos: nunca videos, nunca transiciones ni efectos.
    if (isCarMedia) {
      pauseAllClipVideos();
      if (!video.paused) video.pause();
      prevFrameReady = false;
      state.activeTimelineClipIdx = clipIndex;
      const noBg = Boolean(state.rows[i]?.cfg?.carouselNoBg);
      const staticImg = !noBg && clip?.type === 'image' ? (state.images[clip.mediaIndex]?.img || null) : null;
      return {
        current: staticImg,
        prev: null,
        transition: 'none',
        transitionProgress: 1,
        clipTime: 0,
        clipDuration: clipDur,
        clipIndex,
        isStaticCarousel: true
      };
    }
    // El avatar se ve entero y quieto: sin transiciones que lo mezclen ni efectos de cámara
    const avatarNow = isAvatarClip(clip);
    // …salvo que el Director pida que el avatar entre o salga con transición (allowAvatarTransition)
    const transitionId = ((avatarNow || isAvatarClip(prevClip)) && !clip?.allowAvatarTransition) ? 'none' : info.transitionId;
    const clipChanged = clipIndex !== state.activeTimelineClipIdx;

    if (clipChanged) {
      // Congelar fotograma saliente antes de cambiar de clip para transición limpia y respaldo durante seek
      let capturedOutgoing = false;
      if (state.activeTimelineClipIdx >= 0 && prevClip) {
        if (prevClip.type === 'image' && state.images[prevClip.mediaIndex]?.img) {
          capturePrevFrameFromSource(state.images[prevClip.mediaIndex].img);
          capturedOutgoing = true;
        } else if (prevClip.type === 'video') {
          const prevVidEl = state.videos[prevClip.mediaIndex]?.el || video;
          if (prevVidEl && prevVidEl.readyState >= 2 && prevVidEl.videoWidth > 0) {
            capturePrevFrameFromSource(prevVidEl);
            capturedOutgoing = true;
          }
        }
      }
      if (!capturedOutgoing) {
        // Si no había prevClip (p. ej. salto de cabezal) pero el video actual ya tiene un frame válido, conservarlo como respaldo
        const curVidEl = clip.type === 'video' ? state.videos[clip.mediaIndex]?.el : null;
        if (curVidEl && curVidEl.readyState >= 2 && curVidEl.videoWidth > 0) {
          capturePrevFrameFromSource(curVidEl);
        } else if (!prevClip) {
          prevFrameReady = false;
        }
      }
      state.activeTimelineClipIdx = clipIndex;

      // Disparar sonido de transición (SFX) en cortes reales durante reproducción o exportación
      if ((state.playing || opts.exporting) && clipIndex > 0 && clipIndex !== state.lastSfxClipIdx) {
        state.lastSfxClipIdx = clipIndex;
        const sfxId = clip.sfx || value(i, 'clipSfx') || 'auto';
        const sfxVol = Number(value(i, 'sfxVolume') ?? 0.75);
        triggerTransitionSfx(sfxId, transitionId, sfxVol, !opts.exporting);
      }
    }

    const overlay = resolveOverlayMedia(clip, clipLocalT, speed, opts, i);
    let currentSource = null;
    if (clip.type === 'image') {
      currentSource = state.images[clip.mediaIndex]?.img || null;
      if (!video.paused) video.pause();
      pauseAllClipVideos(overlay?.el || null);
    } else if (clip.type === 'video') {
      const vEntry = state.videos[clip.mediaIndex];
      if (vEntry) {
        const clipVid = getClipVideoElement(vEntry);
        // La precarga del próximo clip y el apoyo superpuesto dejan el elemento silenciado: al pasar a ser el clip
        // activo hay que devolverle el sonido siempre (antes solo con Web Audio armado, es decir con música
        // cargada; sin música la voz del avatar quedaba muda).
        if (clip.keepAudio === true) {
          if (clip.muted) clip.muted = false;
          clipVid.muted = false;
        } else if (!clip.muted) {
          clipVid.muted = false;
        } else if (!audioGraph) {
          clipVid.muted = true; // sin Web Audio el silencio del clip lo pone el propio elemento
        }
        pauseAllClipVideos(clipVid, overlay?.el || null);
        const trimStart = Number(clip.trimStart) || 0;
        const fullDur = vEntry.duration > 0.2 ? vEntry.duration : 10;
        const trimEnd = Number(clip.trimEnd) > trimStart + 0.2 ? Math.min(Number(clip.trimEnd), fullDur) : fullDur;
        const clipSpeed = speed * clipSpeedOf(clip, clipLocalT, clipDur);
        const targetTime = clamp(trimStart + clipLocalT * clipSpeed, trimStart, Math.max(trimStart, trimEnd - 0.03));

        clipVid.playbackRate = clamp(clipSpeed, 0.0625, 16);
        // En pausa (vista previa / línea de tiempo) hay que volver a dibujar cuando el
        // video termina de cargar o de posicionarse; si no, la vista previa queda negra.
        const redrawWhenReady = () => {
          if (!state.playing && !state.exporting) drawCurrent(state.scrubT);
        };
        if (clipVid.readyState < 2) {
          // Una sola espera por reproductor: antes se sumaban 2 oyentes por cuadro mientras cargaba
          // (decenas al grabar) y al llegar disparaban todos juntos, con saltos de posición repetidos.
          if (!clipVid._waitingReady) {
            clipVid._waitingReady = true;
            const onCanPlayOrSeek = () => {
              clipVid._waitingReady = false;
              const target = clipVid._readyTarget ?? targetTime;
              if (Math.abs((clipVid.currentTime || 0) - target) > 0.12 && !clipVid.seeking) {
                try { clipVid.currentTime = target; } catch (_) {}
                clipVid.addEventListener('seeked', redrawWhenReady, { once: true });
              }
              if (state.playing || opts.exporting) clipVid.play().catch(() => {});
              else redrawWhenReady();
            };
            const onErr = () => { clipVid._waitingReady = false; };
            clipVid.addEventListener('loadeddata', onCanPlayOrSeek, { once: true });
            clipVid.addEventListener('canplay', onCanPlayOrSeek, { once: true });
            clipVid.addEventListener('seeked', redrawWhenReady, { once: true });
            clipVid.addEventListener('error', onErr, { once: true });
            if (clipVid.networkState === 0) clipVid.load();
          }
          clipVid._readyTarget = targetTime; // la posición que corresponde AHORA, no la del primer cuadro
          // En Chrome en pausa, algunos MP4 quedan en readyState=1 hasta pedir explícitamente el primer frame.
          if (!state.playing && !opts.exporting && clipVid.readyState === 1 && !clipVid.seeking) {
            try { clipVid.currentTime = targetTime > 0 ? targetTime : 0.001; } catch (_) {}
          }
        } else if (state.playing || opts.exporting) {
          // No re-asignar currentTime mientras seeking === true ni demasiado seguido (evita seek-thrashing y congelamientos)
          const nowMs = performance.now();
          const drift = clipVid.currentTime - targetTime;
          const absDrift = Math.abs(drift);
          const canSeek = !clipVid.seeking && (nowMs - (clipVid._lastSeekAt || 0) >= 650 || clipChanged);
          if (canSeek && ((clipChanged && absDrift > 0.08) || absDrift > 0.95)) {
            clipVid._lastSeekAt = nowMs;
            try { clipVid.currentTime = targetTime; } catch (_) {}
          } else if (!clipChanged && absDrift > 0.15 && absDrift <= 0.95) {
            // Micro-ajuste suave de velocidad (±6%) en lugar de salto brusco
            clipVid.playbackRate = clamp(clipSpeed * (drift > 0 ? 0.94 : 1.06), 0.0625, 16);
          }
          if (clipVid.paused) clipVid.play().catch(() => {});
          // Pre-calentamiento del próximo clip de video (<= 1.2 s antes del corte) para evitar cuadros congelados
          if (clipDur - clipLocalT <= 1.2) {
            const rowClips = getClipsForRow(i);
            const nextClip = rowClips[clipIndex + 1];
            if (nextClip && nextClip.type === 'video') {
              const nextEntry = state.videos[nextClip.mediaIndex];
              const nextVid = nextEntry ? getClipVideoElement(nextEntry) : null;
              if (nextVid && nextVid !== clipVid && !nextVid.seeking) {
                const nextTrimStart = Number(nextClip.trimStart) || 0;
                if (nextVid.readyState >= 1 && Math.abs((nextVid.currentTime || 0) - nextTrimStart) > 0.12) {
                  nextVid.muted = true;
                  try { nextVid.pause(); nextVid.currentTime = nextTrimStart; } catch (_) {}
                } else if (nextVid.networkState === 0) {
                  try { nextVid.load(); } catch (_) {}
                }
              }
            }
          }
        } else if (!clipVid.seeking && Math.abs((clipVid.currentTime || 0) - targetTime) > 0.06) {
          clipVid.addEventListener('seeked', redrawWhenReady, { once: true });
          try { clipVid.currentTime = targetTime; } catch (_) {}
        }
        // Durante la transición NO se recaptura; fuera de ella solo al inicio o en los últimos 0.25 s
        // antes de un próximo clip con transición (evita copiar un canvas 1080×1920 en cada cuadro).
        const nextForTx = getClipsForRow(i)[clipIndex + 1];
        const nearTx = Boolean(nextForTx && nextForTx.transition && nextForTx.transition !== 'none' && (clipDur - clipLocalT <= 0.25));
        if (transitionProgress >= 0.999 && (clipChanged || nearTx) && clipVid.readyState >= 2 && clipVid.videoWidth > 0 && !clipVid.seeking) {
          capturePrevFrameFromSource(clipVid);
        }
        currentSource = clipVid;
      }
    }

    let prevSource = null;
    if (transitionProgress < 0.999 && prevClip) {
      if (prevClip.type === 'image' && state.images[prevClip.mediaIndex]?.img) {
        prevSource = state.images[prevClip.mediaIndex].img;
      } else if (prevFrameReady) {
        prevSource = prevFrameCanvas;
      }
    }

    return {
      current: currentSource,
      prev: prevSource,
      fallback: prevFrameReady ? prevFrameCanvas : null,
      transition: transitionId,
      transitionProgress,
      clipTime: clipLocalT,
      clipDuration: clipDur,
      clipIndex,
      isImage: clip.type === 'image',
      clipCameraMotion: avatarNow ? (clip.cameraMotion || (clipIndex % 2 === 0 ? 'zoom-in-slow' : 'zoom-out-slow')) : (clip.cameraMotion || ''),
      clipColorGrade: avatarNow ? 'none' : (clip.colorGrade || ''),
      clipZoomBias: Number(clip.zoomBias) || 1,
      clipPanBiasX: Number(clip.panBiasX) || 0,
      clipPanBiasY: Number(clip.panBiasY) || 0,
      isAvatar: avatarNow,
      overlayMedia: overlay ? {
        type: overlay.type,
        mode: overlay.mode,
        position: overlay.position || 'bottom',
        ...(overlay.splitRatio ? { splitRatio: overlay.splitRatio } : {}),
        ...(overlay.layout ? { layout: overlay.layout } : {}),
        role: overlay.role || '',
        src: overlay.src
      } : null
    };
  }

  function inspectVideoMetadata(url) {
    return new Promise(resolve => {
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.muted = true;
      // Un archivo que no avisa ni carga ni error dejaba colgada la subida entera: a los 10 s se sigue sin datos.
      // Al terminar se suelta el reproductor (src = '' no alcanza para liberarlo).
      let timer = 0;
      const finish = info => {
        clearTimeout(timer);
        probe.onloadedmetadata = probe.onerror = null;
        try { probe.removeAttribute('src'); probe.load(); } catch (_) {}
        resolve(info);
      };
      probe.onloadedmetadata = () => finish({
        width: probe.videoWidth || 0,
        height: probe.videoHeight || 0,
        duration: Number.isFinite(probe.duration) ? probe.duration : 0
      });
      probe.onerror = () => finish({ width: 0, height: 0, duration: 0 });
      timer = setTimeout(() => finish({ width: 0, height: 0, duration: 0 }), 10_000);
      probe.src = url;
    });
  }

  function loadImageFile(file) {
    return new Promise(resolve => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        resolve({
          id: `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          url,
          img,
          width: img.naturalWidth || 0,
          height: img.naturalHeight || 0
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }

  function updateVideoLibraryUI() {
    // Las copias internas del director (cloneVideo) no se muestran: son el mismo archivo.
    const isShown = v => !v?.isClone;
    const vCount = state.videos.filter(isShown).length;
    const iCount = state.images.length;

    const qv = $('quickVideoStatus');
    if (qv) {
      qv.textContent = vCount
        ? `${vCount} video${vCount === 1 ? '' : 's'}`
        : 'Sin videos';
      qv.classList.toggle('edited', vCount > 0);
    }

    const qi = $('quickImageStatus');
    if (qi) {
      qi.textContent = iCount
        ? `${iCount} foto${iCount === 1 ? '' : 's'}`
        : 'Sin fotos';
      qi.classList.toggle('edited', iCount >= MIN_AUTO_IMAGES);
    }

    // Banner de requisito mínimo de 5 imágenes para reel automatizado
    const banner = $('imageRequirementBanner');
    if (iCount > 0) {
      banner.hidden = false;
      if (iCount < MIN_AUTO_IMAGES) {
        const missing = MIN_AUTO_IMAGES - iCount;
        banner.className = 'req-banner';
        banner.textContent = `📸 Tienes ${iCount} imagen${iCount === 1 ? '' : 'es'}. Sube al menos ${MIN_AUTO_IMAGES} imágenes (faltan ${missing}) para crear un reel automatizado con fotos, transiciones y sonidos.`;
      } else {
        banner.className = 'req-banner ready';
        banner.textContent = `✅ ${iCount} imágenes listas (mín. ${MIN_AUTO_IMAGES} cumplido). Pulsa "🖼 Crear reel con fotos" para generar un reel automatizado.`;
      }
    } else {
      banner.hidden = true;
    }

    $('createImageReelBtn').disabled = iCount < MIN_AUTO_IMAGES;
    $('createMultiVideoReelBtn').disabled = vCount < 2;

    const makeMediaTile = (type, media, idx) => {
      const tile = document.createElement('div');
      tile.className = 'media-tile';
      tile.draggable = true;
      tile.title = `Arrastra a la línea de tiempo o pulsa + para sumar (${type === 'video' ? 'video' : 'foto'})`;
      tile.ondragstart = e => {
        tile.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'copy';
          e.dataTransfer.setData('application/x-reels-media', JSON.stringify({ type, mediaIndex: idx }));
        }
      };
      tile.ondragend = () => tile.classList.remove('is-dragging');

      if (type === 'image') {
        const img = document.createElement('img');
        img.className = 'media-tile-preview';
        img.src = media.url;
        img.alt = '';
        tile.append(img);
      } else {
        const vid = document.createElement('video');
        vid.className = 'media-tile-preview';
        vid.src = `${media.url}#t=0.1`;
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = 'none';
        tile.addEventListener('pointerenter', () => { if (vid.preload === 'none') { vid.preload = 'metadata'; } }, { once: true });
        tile.append(vid);
        if (media.duration) {
          const dur = document.createElement('span');
          dur.className = 'media-tile-dur';
          dur.textContent = `${media.duration.toFixed(1)}s`;
          tile.append(dur);
        }
      }

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'media-tile-add';
      addBtn.textContent = '+';
      addBtn.title = 'Agregar a la línea de tiempo';
      addBtn.onclick = e => { e.stopPropagation(); addMediaToCurrentReel(type, idx); };

      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'media-tile-rm';
      rm.textContent = '×';
      rm.title = type === 'video' ? 'Quitar video' : 'Quitar imagen';
      rm.onclick = e => { e.stopPropagation(); if (type === 'video') removeVideo(idx); else removeImage(idx); };

      tile.append(addBtn, rm);
      return tile;
    };

    // Tarjetas visuales grandes de videos (sin nombre de archivo, arrastrables)
    const chipsWrap = $('quickVideoChips');
    chipsWrap.replaceChildren();
    chipsWrap.hidden = vCount === 0;
    state.videos.forEach((v, idx) => { if (isShown(v)) chipsWrap.append(makeMediaTile('video', v, idx)); });

    // Tarjetas visuales grandes de imágenes (sin nombre de archivo, arrastrables)
    const imgChipsWrap = $('quickImageChips');
    imgChipsWrap.replaceChildren();
    imgChipsWrap.hidden = iCount === 0;
    state.images.forEach((im, idx) => imgChipsWrap.append(makeMediaTile('image', im, idx)));

    // Bandeja de medios dentro de Sección 3 (Clips y Audio) para arrastrar directo a la línea de tiempo
    const tray = $('timelineMediaTray');
    if (tray) {
      tray.replaceChildren();
      tray.hidden = (vCount + iCount) === 0;
      if (!tray.hidden) {
        // Plegada por defecto: es la misma galería de "Medios", acá solo como atajo para arrastrar.
        const box = document.createElement('details');
        box.className = 'timeline-media-tray-box';
        try { box.open = localStorage.getItem('fx-collapse:tlMediaTray') === 'open'; } catch (_) {}
        box.addEventListener('toggle', () => {
          try { localStorage.setItem('fx-collapse:tlMediaTray', box.open ? 'open' : 'closed'); } catch (_) {}
        });
        const lbl = document.createElement('summary');
        lbl.className = 'timeline-media-tray-lbl';
        lbl.textContent = `🎞 Tus medios (${vCount + iCount}) — abrir para arrastrar a la línea de tiempo`;
        const row = document.createElement('div');
        row.className = 'timeline-media-tray-row';
        state.videos.forEach((v, idx) => { if (isShown(v)) row.append(makeMediaTile('video', v, idx)); });
        state.images.forEach((im, idx) => row.append(makeMediaTile('image', im, idx)));
        box.append(lbl, row);
        tray.append(box);
      }
    }

    const select = $('videoSelect');
    const cur = select.value;
    select.replaceChildren(new Option(
      vCount ? 'Automático (rotar entre subidos)' : 'Automático (arte animado)',
      'auto'
    ));
    state.videos.forEach((v, idx) => {
      if (!isShown(v)) return;
      select.append(new Option(`${idx + 1} · ${v.name}`, String(idx)));
    });
    if ([...select.options].some(o => o.value === cur)) select.value = cur;

    const list = $('videoLibraryList');
    list.replaceChildren();
    state.videos.forEach((v, idx) => {
      if (!isShown(v)) return;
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
    // Quitar un video también quita sus copias internas (misma URL), de mayor a menor índice.
    const target = state.videos[idx];
    const same = target && !target.isClone
      ? state.videos.map((v, i) => (i === idx || (v.isClone && v.url === target.url)) ? i : -1).filter(i => i >= 0).sort((x, y) => y - x)
      : [idx];
    same.forEach(removeVideoAt);
    updateVideoLibraryUI();
    renderList();
    syncControls();
    loadVideo(state.current).then(() => drawCurrent(state.scrubT));
  }

  function removeVideoAt(idx) {
    const removed = state.videos.splice(idx, 1)[0];
    // Las copias del director comparten la URL: no revocarla mientras otra entrada la use.
    if (removed && !state.videos.some(v => v.url === removed.url)) URL.revokeObjectURL(removed.url);
    state.rows.forEach(r => {
      if (r.cfg && r.cfg.video !== undefined && r.cfg.video !== 'auto') {
        const n = Number(r.cfg.video);
        if (n === idx) delete r.cfg.video;
        else if (n > idx) r.cfg.video = String(n - 1);
      }
      if (Array.isArray(r.clips)) {
        r.clips = r.clips
          .filter(c => !(c.type === 'video' && c.mediaIndex === idx))
          .map(c => c.type === 'video' && c.mediaIndex > idx ? { ...c, mediaIndex: c.mediaIndex - 1 } : c);
      }
    });
  }

  function removeImage(idx) {
    const removed = state.images.splice(idx, 1)[0];
    if (removed) URL.revokeObjectURL(removed.url);
    state.rows.forEach(r => {
      if (Array.isArray(r.clips)) {
        r.clips = r.clips
          .filter(c => !(c.type === 'image' && c.mediaIndex === idx))
          .map(c => c.type === 'image' && c.mediaIndex > idx ? { ...c, mediaIndex: c.mediaIndex - 1 } : c);
      }
    });
    updateVideoLibraryUI();
    renderList();
    syncControls();
    drawCurrent(state.scrubT);
  }

  function clearAutoStyleOverrides() {
    const styleKeys = ['style', 'palette', 'font', 'bodyFont', 'textMode', 'textEffect', 'transition', 'framing', 'cameraMotion', 'sceneTransition', 'bgEffect', 'colorGrade', 'position'];
    state.rows.forEach(r => {
      if (!r.cfg) return;
      for (const k of styleKeys) delete r.cfg[k];
    });
  }

  /* ---------- Tema del reel: preguntar o dejar que elija la Fábrica ---------- */
  // El admin manda el rubro como texto libre («Trading», «Trading de futuros»). La biblioteca solo entiende
  // ids de tema («trading»): sin esto pick() no encuentra guiones del tema y mezcla todos (salía marketing).
  function normalizeClientTopic(raw, meta = {}) {
    const lib = window.ReelsIdeaLibrary;
    const text = String(raw || '').trim();
    const known = new Set([...(lib?.baseThemeIds?.() || []), ...((lib?.getCustomLists?.() || []).map(l => l.id))]);
    if (text && known.has(text)) return text;
    if (text && known.has(text.toLowerCase())) return text.toLowerCase();
    return lib?.resolveTopicForClient?.({ ...meta, topic: '', niche: text || meta.niche || '' }) || text.toLowerCase() || 'marketing';
  }
  function autoTopicChoice() {
    const ctxTopic = state.clientContext?.topic;
    if (ctxTopic) return ctxTopic;
    // Sin cliente: respeta el tema elegido en el panel de Ideas.
    const picked = $('ideaTopic')?.value;
    if (picked && picked !== 'all') return picked;
    // Si la Fábrica ya eligió un tema en esta sesión, lo sigue usando (cuenta coherente).
    if (state.factoryTopic) return state.factoryTopic;
    const guess = window.ReelsIdeaLibrary?.resolveTopicForClient?.({ name: state.handle || '', handle: state.handle || '' });
    return guess && guess !== 'marketing' ? guess : 'all';
  }

  async function askTopic(count, kind = 'video') {
    const fallback = { topic: autoTopicChoice(), customTopic: '', useAI: false, auto: true };
    // En modo fábrica no se frena para preguntar: usa el tema del cliente o lo elige solo.
    if (state.factoryMode) return fallback;
    if (typeof state._promptTopicChoice !== 'function') return fallback;
    const choice = await state._promptTopicChoice(count, { kind, defaultTopic: state.clientContext?.topic || '', autoTopic: fallback.topic });
    if (!choice) return fallback; // Omitir = automático
    return choice.topic ? choice : { ...choice, topic: fallback.topic };
  }

  /* ---------- Transiciones variadas: ningún reel queda igual a otro ---------- */
  // Familias por dirección: cada corte cambia de eje respecto del anterior (vertical → profundidad →
  // vertical → lateral…). El scroll vertical domina porque es el gesto nativo de Reels/TikTok, y
  // dentro de un mismo video alterna hacia abajo y hacia arriba.
  const CUT_FAMILIES = {
    vertical: ['scroll-down', 'stack-up', 'whip-up', 'slide-up', 'scroll-up', 'stack-down', 'whip-down', 'slide-down'],
    depth: ['zoom-in', 'spin-zoom', 'zoom-out', 'circle-reveal', 'crossfade', 'portal-iris'],
    lateral: ['whip-pan', 'slide-left', 'slide-right', 'cube-spin'],
    accent: ['light-leak', 'flash-white', 'wipe-diagonal', 'glitch-cut', 'laser-slice', 'prism-split', 'film-burn', 'glass-shatter', 'tetris-blocks', 'tx-destello', 'tx-quemado']
  };
  const CUT_AXIS_PATTERN = ['vertical', 'depth', 'vertical', 'lateral', 'vertical', 'accent', 'vertical', 'depth'];
  const CUT_ROTATION = Object.values(CUT_FAMILIES).flat();
  function varyCuts(clips, seedKey) {
    let h = 0;
    String(seedKey || '').split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) >>> 0; });
    let verticalDown = h % 2 === 0;
    clips.forEach((clip, idx) => {
      if (idx === 0) return;
      const family = CUT_AXIS_PATTERN[(h + idx - 1) % CUT_AXIS_PATTERN.length];
      let pool = CUT_FAMILIES[family];
      if (family === 'vertical') {
        // Alterna el sentido: un corte baja, el siguiente vertical sube
        pool = verticalDown
          ? ['scroll-down', 'stack-up', 'whip-up', 'slide-up'] // lo siguiente entra desde abajo
          : ['scroll-up', 'stack-down', 'whip-down', 'slide-down']; // lo siguiente entra desde arriba
        verticalDown = !verticalDown;
      }
      clip.transition = pool[(h + idx * 3) % pool.length];
    });
    return clips;
  }

  /* ---------- Música libre de derechos: elegir por tema ---------- */
  async function applyLibraryMusic(trackId, opts = {}) {
    const job = applyLibraryMusicNow(trackId, opts);
    state._musicPending = job;
    try { await job; } finally { if (state._musicPending === job) state._musicPending = null; }
  }

  async function applyLibraryMusicNow(trackId, opts = {}) {
    const { silent = false, arc = null } = opts || {};
    if (!window.ReelMusic) return;
    const pill = $('audioName');
    try {
      if (pill) pill.textContent = 'Generando música…';
      const secs = Math.min(60, Math.max(20, Math.ceil(effectiveReelDuration(state.current) || 30) + 4));
      const track = await window.ReelMusic.render(trackId, secs, { arc: arc || null });
      await window.StudioAudio.setMusic({ name: track.name, url: track.url, library: trackId });
      const sel = $('musicLibrary');
      if (sel) sel.value = trackId;
      if (!silent) toast('🎵 Música libre de derechos lista');
    } catch (err) {
      if (pill) pill.textContent = state.audio?.name || 'Sin audio';
      toast(err.message || 'No se pudo generar la música');
    }
  }

  function autoMusicForTopic(topicId) {
    if (state.audio) return Promise.resolve(state.audio);
    if (state._musicPending) return state._musicPending;
    if (!window.ReelMusic) return Promise.resolve(null);
    return applyLibraryMusic(window.ReelMusic.suggestFor(topicId, state.varietySeed), { silent: true });
  }

  async function createAutomatedImageReel(imageIndexes = null) {
    const indexes = Array.isArray(imageIndexes) && imageIndexes.length
      ? imageIndexes
      : state.images.map((_, idx) => idx);
    if (indexes.length < MIN_AUTO_IMAGES) {
      toast(`Necesitas al menos ${MIN_AUTO_IMAGES} imágenes para crear un reel automatizado (tienes ${indexes.length}).`);
      return -1;
    }
    const photoChoice = await askTopic(indexes.length, 'foto');
    const idea = window.ReelsIdeaLibrary
      ? window.ReelsIdeaLibrary.pick(photoChoice.topic || 'all', 1)[0]
      : {
          hook: 'Historia visual en movimiento',
          reveal: `Secuencia automatizada con ${indexes.length} fotografías y transiciones.`,
          description: '',
          hashtags: '#reels #fotografia #storytelling'
        };
    if (state.factoryMode && !state.factoryTopic && idea.topicId && photoChoice.topic === 'all') state.factoryTopic = idea.topicId;
    const DUR_PATTERN = [1.7, 1.2, 1.9, 1.3, 1.6, 1.1];
    const clips = varyCuts(indexes.map((mediaIndex, k) => ({
      type: 'image',
      mediaIndex,
      duration: DUR_PATTERN[k % DUR_PATTERN.length]
    })), idea.hook);
    const n = state.rows.length + 1;
    state.rows.push({
      id: `img-reel-${Date.now().toString(36)}`,
      topicId: idea.topicId || photoChoice.topic || '',
      badge: idea.topic ? idea.topic.split(' ')[0].toUpperCase() : `GALERÍA ${String(n).padStart(2, '0')}`,
      hook: idea.hook,
      reveal: idea.reveal,
      description: idea.description || '',
      hashtags: idea.hashtags || '#reels #fotos',
      clips,
      cfg: {
        clipTransition: 'zoom-in',
        clipSfx: 'auto',
        sfxVolume: 0.75
      }
    });
    $('to').value = String(state.rows.length);
    if (state.exporting) {
      renderList();
    } else {
      state.current = state.rows.length - 1;
      state.selectedClipIdx = 0;
      activateWorkspaceStep('timelineCard');
      refreshAll();
      loadVideo(state.current).then(() => drawCurrent(0));
    }
    changed();
    autoMusicForTopic(idea.topicId || photoChoice.topic);
    toast(`✨ Reel automatizado creado con ${clips.length} imágenes, transiciones variadas y música`);
    return state.rows.length - 1;
  }

  function createMultiVideoReel() {
    if (state.videos.length < 1) {
      toast('Primero sube al menos 2 videos para unirlos en un solo reel');
      return;
    }
    const idea = window.ReelsIdeaLibrary
      ? window.ReelsIdeaLibrary.pick('all', 1)[0]
      : {
          hook: 'Secuencia multi-video en ritmo pro',
          reveal: `${state.videos.length} videos unidos con transiciones y efectos de sonido.`,
          description: '',
          hashtags: '#reels #video #edicion'
        };
    const clips = varyCuts(state.videos.map((v, idx) => ({
      type: 'video',
      mediaIndex: idx,
      trimStart: 0,
      trimEnd: v.duration > 0.2 ? v.duration : 4
    })), idea.hook);
    const n = state.rows.length + 1;
    state.rows.push({
      id: `multivid-${Date.now().toString(36)}`,
      badge: idea.topic ? idea.topic.split(' ')[0].toUpperCase() : `SECUENCIA ${String(n).padStart(2, '0')}`,
      hook: idea.hook,
      reveal: idea.reveal,
      description: idea.description || '',
      hashtags: idea.hashtags || '#reels #video',
      clips,
      cfg: {
        clipTransition: 'whip-pan',
        clipSfx: 'auto',
        sfxVolume: 0.75
      }
    });
    state.current = state.rows.length - 1;
    state.selectedClipIdx = 0;
    $('to').value = String(state.rows.length);
    activateWorkspaceStep('timelineCard');
    refreshAll();
    loadVideo(state.current).then(() => drawCurrent(0));
    changed();
    toast(`🎞 Reel multi-video creado con ${clips.length} clips (sin límite de videos)`);
  }

  function resolveTargetCategoryForAi({ topic = '', customTopic = '', ksMode = false, suggestedLabel = '' } = {}) {
    const cleanSlug = String(topic || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'variados';
    const normText = s => String(s || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/🤖\s*ia(\s*ks\+)?\s*·\s*/gi, '')
      .replace(/^📂\s*/, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

    const lists = window.ReelsIdeaLibrary?.getCustomLists?.() || [];
    const themeObj = (window.ReelsIdeaLibrary?.themes || []).find(t => t.id === topic);
    const themeTitle = (customTopic || themeObj?.label || topic || 'Variados').replace(/^📂\s*/, '').split('·')[0].trim();
    const wantedNorm = normText(themeTitle);

    // Tema base de la biblioteca (Motivación, Frases cotidianas…): los guiones nuevos se suman a ESA
    // carpeta (lista propia con el mismo id) en vez de crear otra "🤖 IA · …" distinta cada vez.
    const isBaseTheme = Boolean(themeObj) && !themeObj.custom && !customTopic && topic !== 'all';
    if (isBaseTheme) {
      const baseId = topic === 'saludo-hora'
        ? (window.ReelsIdeaLibrary?.getTimeGreetingSlot?.().id || topic)
        : topic;
      const baseTheme = (window.ReelsIdeaLibrary?.themes || []).find(t => t.id === baseId) || themeObj;
      const baseLabel = String(baseTheme.label || baseId).replace(/^📂\s*/, '').replace(/\s*\(.*$/, '').trim();
      return { listId: baseId, listLabel: baseLabel || baseId, isNew: false };
    }

    const existing = lists.find(l => {
      if (l.id === topic) return true;
      if (l.id === `ia-${cleanSlug}` || l.id === `ia-ks-${cleanSlug}`) return true;
      if (wantedNorm && normText(l.label) === wantedNorm) return true;
      return false;
    });
    if (existing) {
      return { listId: existing.id, listLabel: existing.label, isNew: false };
    }

    // Sin preguntar (modo fábrica / sin diálogo): id determinista a partir del nombre, así
    // el mismo tema siempre cae en la MISMA carpeta y no se crea una nueva por click.
    const finalLabel = String(suggestedLabel || (topic === 'all' && !customTopic ? 'Variados' : themeTitle)).trim() || 'Variados';
    const sameName = findScriptsFolderByLabel(finalLabel);
    if (sameName) return { ...sameName, isNew: false };
    return { listId: scriptsFolderIdFor(finalLabel), listLabel: finalLabel, isNew: true };
  }

  /* ---------- Carpetas de guiones: id determinista + diálogo "¿en qué carpeta van?" ---------- */
  function scriptsFolderNorm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/🤖\s*ia(\s*ks\+)?\s*·\s*/gi, '')
      .replace(/^📂\s*/, '')
      .replace(/\s*\(.*$/, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }
  function scriptsFolderIdFor(label) {
    const slug = scriptsFolderNorm(label).replace(/\s+/g, '-').slice(0, 72) || 'variados';
    return `ia-${slug}`;
  }
  /** Busca una carpeta (tema base o propia) que ya tenga ese nombre, para no duplicarla. */
  function findScriptsFolderByLabel(label) {
    const want = scriptsFolderNorm(label);
    if (!want) return null;
    const lib = window.ReelsIdeaLibrary;
    const baseIds = new Set(lib?.baseThemeIds?.() || []);
    const base = (lib?.themes || []).find(t => baseIds.has(t.id) && t.id !== 'saludo-hora' && scriptsFolderNorm(t.label) === want);
    if (base) return { listId: base.id, listLabel: String(base.label).replace(/\s*\(.*$/, '').trim() };
    const wantId = scriptsFolderIdFor(label);
    const own = (lib?.getCustomLists?.() || []).find(l => scriptsFolderNorm(l.label) === want || l.id === wantId);
    return own ? { listId: own.id, listLabel: own.label } : null;
  }

  /**
   * Diálogo para elegir la carpeta destino de guiones nuevos (temas base + carpetas propias, o una nueva).
   * Devuelve { listId, listLabel } o null si se cancela. `suggested` viene de resolveTargetCategoryForAi.
   */
  function pickScriptsFolder({ title = '📁 ¿En qué carpeta van estos guiones?', desc = '', suggested = null, okLabel = 'Guardar en esta carpeta', excludeId = '' } = {}) {
    return new Promise(resolve => {
      const lib = window.ReelsIdeaLibrary;
      let dlg = document.getElementById('scriptsFolderDialog');
      if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'scriptsFolderDialog';
        dlg.className = 'modal';
        dlg.setAttribute('aria-labelledby', 'scriptsFolderTitle');
        dlg.innerHTML = `
          <div class="modal-head">
            <h3 id="scriptsFolderTitle"></h3>
            <button type="button" class="icon-btn" data-act="cancel" aria-label="Cerrar">×</button>
          </div>
          <p id="scriptsFolderDesc"></p>
          <div class="field-grid" style="margin-top:10px">
            <div class="field full">
              <label for="scriptsFolderSelect">Carpeta</label>
              <select id="scriptsFolderSelect"></select>
            </div>
            <div class="field full" id="scriptsFolderNewWrap" hidden>
              <label for="scriptsFolderNew">Nombre de la carpeta nueva</label>
              <input id="scriptsFolderNew" type="text" maxlength="60" placeholder="Ej.: Trading positivo, Clientes de estética…">
              <small id="scriptsFolderHint" style="opacity:.75"></small>
            </div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;flex-wrap:wrap">
            <button type="button" class="secondary-btn" data-act="cancel">Cancelar</button>
            <button type="button" class="primary-btn" data-act="ok"></button>
          </div>`;
        document.body.append(dlg);
      }
      const sel = dlg.querySelector('#scriptsFolderSelect');
      const newWrap = dlg.querySelector('#scriptsFolderNewWrap');
      const newInput = dlg.querySelector('#scriptsFolderNew');
      const hint = dlg.querySelector('#scriptsFolderHint');
      dlg.querySelector('#scriptsFolderTitle').textContent = title;
      dlg.querySelector('#scriptsFolderDesc').textContent = desc || 'Elegí un tema o una carpeta que ya tengas. Creá una nueva solo si ninguna corresponde.';
      dlg.querySelector('[data-act="ok"]').textContent = okLabel;

      const baseIds = new Set(lib?.baseThemeIds?.() || []);
      const themes = lib?.themes || [];
      const own = (lib?.getCustomLists?.() || []).filter(l => !baseIds.has(l.id) && l.id !== excludeId);
      sel.replaceChildren();
      const gOwn = document.createElement('optgroup');
      gOwn.label = 'Tus carpetas';
      own.forEach(l => gOwn.append(new Option(`📂 ${l.label} · ${l.count}`, l.id)));
      const gBase = document.createElement('optgroup');
      gBase.label = 'Temas';
      themes.filter(t => baseIds.has(t.id) && t.id !== 'saludo-hora' && t.id !== excludeId)
        .forEach(t => gBase.append(new Option(`${String(t.label).replace(/\s*\(.*$/, '')} · ${t.count}`, t.id)));
      if (own.length) sel.append(gOwn);
      sel.append(gBase, new Option('➕ Nueva carpeta…', '__new__'));

      const sugId = suggested?.listId || '';
      const sugExists = Boolean(sugId) && [...sel.options].some(o => o.value === sugId);
      sel.value = sugExists ? sugId : (suggested ? '__new__' : (sel.options[0]?.value || '__new__'));
      newInput.value = sugExists ? '' : String(suggested?.listLabel || '').replace(/🤖\s*IA(\s*KS\+)?\s*·\s*/i, '');
      const syncNew = () => {
        newWrap.hidden = sel.value !== '__new__';
        const match = sel.value === '__new__' ? findScriptsFolderByLabel(newInput.value) : null;
        hint.textContent = match ? `Ya existe "${match.listLabel}": se van a guardar ahí.` : '';
      };
      sel.onchange = () => { syncNew(); if (sel.value === '__new__') newInput.focus(); };
      newInput.oninput = syncNew;
      syncNew();

      let done = false;
      const finish = result => {
        if (done) return;
        done = true;
        if (dlg.open) dlg.close();
        resolve(result);
      };
      dlg.oncancel = e => { e.preventDefault(); finish(null); };
      dlg.querySelectorAll('[data-act="cancel"]').forEach(b => { b.onclick = () => finish(null); });
      dlg.querySelector('[data-act="ok"]').onclick = () => {
        if (sel.value === '__new__') {
          const name = newInput.value.trim();
          if (!name) { newInput.focus(); return; }
          finish(findScriptsFolderByLabel(name) || { listId: scriptsFolderIdFor(name), listLabel: name });
          return;
        }
        const ownHit = own.find(l => l.id === sel.value);
        const baseHit = themes.find(t => t.id === sel.value);
        finish({ listId: sel.value, listLabel: ownHit?.label || String(baseHit?.label || sel.value).replace(/\s*\(.*$/, '').trim() });
      };
      dlg.showModal();
    });
  }

  /* ---------- Fábrica: ideas para un lote de contenido nuevo ---------- */
  async function ideasForUpload(count, kind = 'video') {
    const choice = await askTopic(count, kind);
    const topic = choice.topic || 'marketing';
    let ideas = null;
    if (choice.useAI) {
      const autoCat = resolveTargetCategoryForAi({ topic, customTopic: choice.customTopic || '' });
      // En modo fábrica no se frena: usa la carpeta determinista. A mano, pregunta dónde guardarlos.
      const targetCat = state.factoryMode ? autoCat : ((await pickScriptsFolder({
        desc: `La IA va a crear guiones para ${count} archivo(s). Elegí en qué carpeta guardarlos.`,
        suggested: autoCat
      })) || autoCat);
      try {
        const { res } = await localApiFetch('/api/generate-ideas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic,
            customTopic: choice.customTopic || '',
            clientId: state.clientContext?.id || '',
            saveToDb: true,
            listId: targetCat.listId,
            listLabel: targetCat.listLabel,
            count: Math.min(25, Math.max(1, count)),
            targetDuration: $('aiTargetDuration')?.value || 'medio',
            brief: choice.customTopic || state.clientContext?.name || '',
            learnedHints: window.ReelBrain?.promptHints?.() || '',
            ...(window.KSStrategy?.requestExtras?.() || {})
          })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(data.ideas) && data.ideas.length) {
          ideas = data.ideas;
          if (window.ReelsIdeaLibrary?.appendToList) {
            const listId = data.dbSaved?.listId || targetCat.listId;
            const label = data.dbSaved?.label || targetCat.listLabel;
            window.ReelsIdeaLibrary.appendToList({ id: listId, label, source: 'ai', items: ideas });
            window.__reelsSyncDb?.pushScriptsToDb?.({ listId, label, source: 'ai', items: ideas }).catch(() => {});
          }
        }
      } catch (_) {}
    }
    let usedTopic = topic;
    if (!ideas && window.ReelsIdeaLibrary) {
      // Un lote = un solo tema: si no hay tema definido se elige uno y se usa para todo el lote,
      // así no salen reels de trading, belleza y cocina mezclados para la misma cuenta.
      if (!usedTopic || usedTopic === 'all') {
        const seedIdea = window.ReelsIdeaLibrary.pick('all', 1)[0];
        usedTopic = seedIdea?.topicId || 'marketing';
        state.factoryTopic = usedTopic;
      }
      ideas = window.ReelsIdeaLibrary.pick(usedTopic, count);
    }
    if (!ideas) ideas = [];
    // Si la biblioteca devuelve menos ideas que videos, se repiten con otro orden.
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push(ideas.length ? { ...ideas[i % ideas.length] } : {
        hook: `Video ${i + 1}: idea principal aquí`,
        reveal: 'Editá este texto con el mensaje del video.',
        description: '',
        hashtags: '#reels'
      });
    }
    return { ideas: out, topic: usedTopic };
  }

  /* ---------- Fábrica: cola de exportación automática ----------
   * Cada lote nuevo se agrega a la cola y se graba en orden, aunque lleguen
   * contenidos mientras otro lote se está exportando. */
  const factoryQueue = [];
  let factoryRunning = false;
  function queueFactoryExport(from, to) {
    if (!state.rows.length || to < from) return;
    factoryQueue.push({ from, to });
    updateFactoryStatus();
    if (!factoryRunning) runFactoryQueue();
  }
  async function runFactoryQueue() {
    factoryRunning = true;
    try {
      while (factoryQueue.length) {
        if (state.exporting || typeof state._exportRange !== 'function') {
          await new Promise(r => setTimeout(r, 800));
          continue;
        }
        const job = factoryQueue.shift();
        updateFactoryStatus(job);
        try {
          await new Promise(r => setTimeout(r, 400)); // deja que carguen los videos nuevos
          if (state._musicPending) await state._musicPending.catch(() => {}); // y la música del tema
          const files = await state._exportRange({ from: job.from, to: Math.min(job.to, state.rows.length - 1), autoDownload: true });
          toast(`🏭 Fábrica: ${files.length} reel(s) exportados`);
        } catch (err) {
          status('Fábrica: error al exportar: ' + err.message);
          toast(err.message);
        }
      }
    } finally {
      factoryRunning = false;
      updateFactoryStatus();
    }
  }
  let factoryCurrentJob = null;
  function updateFactoryStatus(job = undefined) {
    const el = $('factoryStatus');
    if (!el) return;
    if (job !== undefined) factoryCurrentJob = job;
    if (!factoryRunning) factoryCurrentJob = null;
    job = factoryCurrentJob;
    const pending = factoryQueue.reduce((n, j) => n + (j.to - j.from + 1), 0);
    if (job) el.textContent = `Exportando reels ${job.from + 1}–${job.to + 1}${pending ? ` · ${pending} en cola` : ''}`;
    else if (pending) el.textContent = `${pending} reel(s) en cola`;
    else el.textContent = state.factoryMode ? (state.autoExport ? 'Lista: subí contenido y salen los reels' : 'Lista: crea reels solos (exportás vos)') : 'Apagada';
  }

  async function handleImageFiles(fileList, { autoAddToCurrent = false } = {}) {
    const files = [...fileList].filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif)$/i.test(f.name));
    if (!files.length) {
      toast('Selecciona archivos de imagen válidos (JPG, PNG, WEBP)');
      return;
    }
    const startIdx = state.images.length;
    const loaded = await Promise.all(files.map(loadImageFile));
    const valid = loaded.filter(Boolean);
    state.images.push(...valid);
    updateVideoLibraryUI();

    if (autoAddToCurrent && state.rows.length) {
      const clips = ensureRowClips(state.current);
      valid.forEach((_, offset) => {
        clips.push({ type: 'image', mediaIndex: startIdx + offset, duration: 1.8 });
      });
      state.selectedClipIdx = clips.length - 1;
      activateWorkspaceStep('timelineCard');
      refreshAll();
      drawCurrent(0);
      changed();
      toast(`Se agregaron ${valid.length} foto(s) a la línea de tiempo del reel`);
      return;
    }

    if (state.factoryMode && valid.length >= MIN_AUTO_IMAGES) {
      // Fábrica: cada tanda de fotos nuevas arma su propio reel.
      const newIdx = valid.map((_, k) => startIdx + k);
      const rowIdx = await createAutomatedImageReel(newIdx);
      if (rowIdx >= 0 && state.autoExport) queueFactoryExport(rowIdx, rowIdx);
    } else if (state.images.length >= MIN_AUTO_IMAGES && !state.rows.length) {
      createAutomatedImageReel();
    } else if (state.images.length < MIN_AUTO_IMAGES) {
      const missing = MIN_AUTO_IMAGES - state.images.length;
      toast(`Cargadas ${state.images.length} foto(s). Sube ${missing} más (mín. ${MIN_AUTO_IMAGES}) para crear el reel automático.`);
    } else {
      toast(`${valid.length} foto(s) agregadas. Usa "Armar lote ▾ → Crear reel con fotos".`);
    }
    status(`Biblioteca: ${state.videos.length} video(s) y ${state.images.length} imagen(es).`);
  }

  async function handleVideoFiles(fileList, { autoAddToCurrent = false } = {}) {
    const files = [...fileList].filter(f => f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name));
    if (!files.length) {
      toast('Selecciona archivos de video válidos');
      return;
    }

    const startIdx = state.videos.length;
    const metaPromises = [];
    for (const f of files) {
      const url = URL.createObjectURL(f);
      const entry = { name: f.name, url, width: 0, height: 0, duration: 0 };
      if (f.__ksMeta && typeof f.__ksMeta === 'object') {
        Object.assign(entry, f.__ksMeta);
      }
      state.videos.push(entry);
      const p = inspectVideoMetadata(url).then(meta => {
        Object.assign(entry, meta);
        // Actualizar trimEnd por defecto en clips que aún tenían 0
        state.rows.forEach(r => {
          if (Array.isArray(r.clips)) {
            r.clips.forEach(c => {
              if (c.type === 'video' && state.videos[c.mediaIndex] === entry && (!c.trimEnd || c.trimEnd <= 0)) {
                c.trimEnd = meta.duration || 4;
              }
            });
          }
        });
        updateVideoLibraryUI();
        renderClipTimeline();
      });
      metaPromises.push(p);
    }

    if (autoAddToCurrent && state.rows.length) {
      await Promise.all(metaPromises);
      const clips = ensureRowClips(state.current);
      for (let offset = 0; offset < files.length; offset++) {
        const vIdx = startIdx + offset;
        const v = state.videos[vIdx];
        clips.push({
          type: 'video',
          mediaIndex: vIdx,
          trimStart: 0,
          trimEnd: v.duration > 0.2 ? v.duration : 4
        });
      }
      state.selectedClipIdx = clips.length - 1;
      activateWorkspaceStep('timelineCard');
      updateVideoLibraryUI();
      refreshAll();
      await loadVideo(state.current);
      drawCurrent(0);
      changed();
      toast(`Se agregaron ${files.length} video(s) a este reel (${clips.length} clips en total)`);
      return;
    }

    // Guiones que esperan video (p. ej. recién creados con IA y sin material): primero se llenan
    // esos, en orden; solo los videos que sobran crean reels nuevos. Antes, con «Modo fábrica»,
    // 3 guiones IA + 3 videos daban 6 reels (3 con guiones genéricos) y se exportaban solos.
    const waitingRows = startIdx === 0
      ? state.rows.map((r, i) => ({ r, i })).filter(({ r }) => !(Array.isArray(r.clips) && r.clips.length) && (!r.cfg?.video || r.cfg.video === 'auto'))
      : [];
    if (waitingRows.length) {
      const fillCount = Math.min(waitingRows.length, files.length);
      for (let k = 0; k < fillCount; k++) {
        const { r } = waitingRows[k];
        r.cfg = { ...(r.cfg || {}), video: String(startIdx + k) };
      }
      const rest = files.length - fillCount;
      updateVideoLibraryUI();
      refreshAll();
      await loadVideo(state.current);
      drawCurrent(0);
      changed();
      toast(`🎬 ${fillCount} video(s) asignados a tus guiones${rest > 0 ? ` · ${rest} quedan en la biblioteca` : ''}`);
      if (state.factoryMode && state.autoExport) queueFactoryExport(waitingRows[0].i, waitingRows[fillCount - 1].i);
      return;
    }

    const isFirstBatch = !state.rows.length;
    if (isFirstBatch || state.factoryMode) {
      // Fábrica: cada video nuevo se convierte en su propio reel con guion y plantilla.
      const { ideas, topic: chosenTopic } = await ideasForUpload(files.length, 'video');
      if (isFirstBatch) {
        state.rotate = true;
        state.varietySeed++;
      }
      const firstNew = state.rows.length;
      const stamp = Date.now().toString(36);
      ideas.slice(0, files.length).forEach((idea, idx) => {
        const n = firstNew + idx + 1;
        state.rows.push({
          id: idea.id ? `${idea.id}-${stamp}-${idx}` : `vid-${stamp}-${idx + 1}`,
          topicId: idea.topicId || chosenTopic,
          badge: idea.topic ? idea.topic.split(' ')[0].toUpperCase() : `EDICIÓN ${String(n).padStart(2, '0')}`,
          hook: idea.hook,
          reveal: idea.reveal,
          description: idea.description || '',
          hashtags: idea.hashtags || '',
          cfg: { video: String(startIdx + idx) }
        });
      });
      if (!state.exporting) state.current = firstNew;
      $('to').value = String(state.rows.length);
      const favNote = state.onlyFavorites && state.favorites.length ? ' usando tus ★ favoritas' : ' con plantillas distintas';
      toast(`🏭 ${files.length} reel(s) nuevo(s)${favNote}${state.factoryMode && state.autoExport ? ' · se exportan solos' : ''}`);
      autoMusicForTopic(chosenTopic);
      if (state.factoryMode && state.autoExport) {
        await Promise.all(metaPromises);
        queueFactoryExport(firstNew, state.rows.length - 1);
      }
    } else {
      state.rotate = true;
      clearAutoStyleOverrides();
      state.rows.forEach((r, i) => {
        if (!Array.isArray(r.clips) || !r.clips.length) {
          r.cfg ??= {};
          r.cfg.video = String((startIdx + i) % state.videos.length);
        }
      });
      toast(`${files.length} video(s) agregados a la biblioteca`);
    }

    updateVideoLibraryUI();
    if (state.exporting) {
      // No tocar el reel que se está grabando: solo actualizar la lista.
      renderList();
      changed();
      return;
    }
    refreshAll();
    await loadVideo(state.current);
    drawCurrent(0);
    changed();
    status(`Listos ${state.videos.length} video(s) y ${state.images.length} imagen(es).`);
  }

  async function handleMediaFiles(fileList) {
    const all = [...fileList];
    const vids = all.filter(f => f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name));
    const imgs = all.filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif)$/i.test(f.name));
    if (vids.length) await handleVideoFiles(vids);
    if (imgs.length) await handleImageFiles(imgs);
    if (!vids.length && !imgs.length) {
      toast('Arrastra videos (MP4/MOV/WebM) o imágenes (JPG/PNG/WEBP)');
    }
  }

  function addMediaToCurrentReel(type, mediaIndex, insertAtIdx = null) {
    if (!state.rows.length) {
      state.rows.push({
        id: `reel-${Date.now().toString(36)}`,
        badge: '',
        hook: 'Tu título aquí',
        reveal: 'Tu mensaje aquí',
        description: '',
        hashtags: '',
        clips: [],
        cfg: { clipTransition: 'none', clipSfx: 'none' }
      });
      state.current = 0;
      if ($('to')) $('to').value = '1';
    }
    const clips = ensureRowClips(state.current);
    const clip = type === 'image'
      ? { type: 'image', mediaIndex, duration: 2.5 }
      : { type: 'video', mediaIndex, trimStart: 0, trimEnd: Number((state.videos[mediaIndex]?.duration || 6).toFixed(2)) };
    const at = (insertAtIdx !== null && insertAtIdx >= 0 && insertAtIdx <= clips.length) ? insertAtIdx : clips.length;
    clips.splice(at, 0, clip);
    state.selectedClipIdx = at;
    state.selectedClipIndices.clear();
    syncControls();
    renderList();
    loadVideo(state.current).then(() => drawCurrent(state.scrubT));
    changed();
    toast(type === 'image' ? '🖼 Foto agregada a la línea de tiempo' : '🎬 Video agregado a la línea de tiempo');
  }

  function readDroppedMediaPayload(e) {
    const raw = e.dataTransfer?.getData('application/x-reels-media');
    if (!raw) return null;
    try {
      const p = JSON.parse(raw);
      return (p && (p.type === 'video' || p.type === 'image') && Number.isFinite(Number(p.mediaIndex)))
        ? { type: p.type, mediaIndex: Number(p.mediaIndex) }
        : null;
    } catch { return null; }
  }

  function bindMediaDropTarget(el, getInsertIdx = null) {
    if (!el || el.dataset.mediaDropBound) return;
    el.dataset.mediaDropBound = '1';
    el.addEventListener('dragover', e => {
      if (!e.dataTransfer?.types?.includes('application/x-reels-media')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      el.classList.add('media-drop-active');
    });
    el.addEventListener('dragleave', () => el.classList.remove('media-drop-active'));
    el.addEventListener('drop', e => {
      const payload = readDroppedMediaPayload(e);
      if (!payload) return;
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove('media-drop-active');
      const idx = typeof getInsertIdx === 'function' ? getInsertIdx(e) : null;
      addMediaToCurrentReel(payload.type, payload.mediaIndex, idx);
    });
  }

  /* CapCut-Style Simple Clip Timeline & Video Trimmer UI */
  function renderClipTimeline() {
    const container = $('clipTimeline');
    const hint = $('timelineSummaryHint');
    if (!container) return;
    bindMediaDropTarget(container);
    container.replaceChildren();

    if (!state.rows.length) {
      hint.textContent = '0 clips';
      const empty = document.createElement('div');
      empty.className = 'clip-empty-msg';
      empty.textContent = 'Sube medios arriba o pulsa "+ Sumar clip" para armar la secuencia con transiciones y cortes.';
      container.append(empty);
      $('clipTrimmerPanel').hidden = true;
      $('imageClipPanel').hidden = true;
      renderLayersTimeline();
      return;
    }

    const clips = getClipsForRow(state.current);
    const speed = Number(value(state.current, 'speed')) || 1;
    const totalDur = effectiveReelDuration(state.current);

    if (!clips.length) {
      hint.textContent = `Arte · ${totalDur.toFixed(1)}s`;
      const empty = document.createElement('div');
      empty.className = 'clip-empty-msg';
      empty.textContent = 'Fondo animado activo. Pulsa "+ Sumar clip" para añadir videos o fotos y recortarlos.';
      container.append(empty);
      $('clipTrimmerPanel').hidden = true;
      $('imageClipPanel').hidden = true;
      renderLayersTimeline();
      return;
    }

    state.selectedClipIdx = clamp(state.selectedClipIdx, 0, clips.length - 1);
    hint.textContent = `${clips.length} clip${clips.length === 1 ? '' : 's'} · ${totalDur.toFixed(1)}s`;

    let dragSrcClipIdx = -1;

    clips.forEach((clip, idx) => {
      if (idx > 0) {
        const txBtn = document.createElement('button');
        txBtn.type = 'button';
        const hasCustomCut = Boolean(clip.transition || clip.sfx);
        txBtn.className = 'clip-tx-connector' + (hasCustomCut ? ' has-custom' : '');
        txBtn.textContent = hasCustomCut ? '⚡★' : '⚡';
        const txLabel = P.clipTransitionById[clip.transition || value(state.current, 'clipTransition')]?.label || 'Transición';
        const sfxLabel = P.sfxPresetById?.[clip.sfx || value(state.current, 'clipSfx')]?.label || clip.sfx || 'Auto';
        txBtn.title = `Corte #${idx}: ${txLabel} · SFX: ${sfxLabel} (clic para editar)`;
        txBtn.onclick = () => {
          openCutTxPopover(idx);
          const sfxId = clip.sfx || value(state.current, 'clipSfx') || 'auto';
          const txId = clip.transition || value(state.current, 'clipTransition') || 'crossfade';
          if (SFX) SFX.preview(sfxId, txId, Number(value(state.current, 'sfxVolume') ?? 0.75));
        };
        container.append(txBtn);
      }

      const card = document.createElement('div');
      card.className = 'clip-card' + (idx === state.selectedClipIdx ? ' active' : '') + (state.selectedClipIndices.has(idx) ? ' is-multi-selected' : '');
      card.draggable = clips.length > 1;
      card.ondragstart = e => {
        dragSrcClipIdx = idx;
        card.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(idx));
        }
      };
      card.ondragover = e => {
        if (e.dataTransfer?.types?.includes('application/x-reels-media')) {
          e.preventDefault();
          card.classList.add('drag-over');
          return;
        }
        if (dragSrcClipIdx < 0 || dragSrcClipIdx === idx) return;
        e.preventDefault();
        card.classList.add('drag-over');
      };
      card.ondragleave = () => card.classList.remove('drag-over');
      card.ondrop = e => {
        const mediaPayload = readDroppedMediaPayload(e);
        if (mediaPayload) {
          e.preventDefault();
          e.stopPropagation();
          card.classList.remove('drag-over');
          addMediaToCurrentReel(mediaPayload.type, mediaPayload.mediaIndex, idx + 1);
          return;
        }
        e.preventDefault();
        card.classList.remove('drag-over');
        const fromIdx = dragSrcClipIdx;
        dragSrcClipIdx = -1;
        if (fromIdx < 0 || fromIdx === idx || !state.rows[state.current]?.clips) return;
        const arr = state.rows[state.current].clips;
        const [moved] = arr.splice(fromIdx, 1);
        arr.splice(idx, 0, moved);
        state.selectedClipIdx = idx;
        renderClipTimeline();
        drawCurrent(state.scrubT);
        changed();
        toast(`Clip movido a posición #${idx + 1}`);
      };
      card.ondragend = () => {
        dragSrcClipIdx = -1;
        card.classList.remove('is-dragging');
        container.querySelectorAll('.clip-card.drag-over').forEach(el => el.classList.remove('drag-over'));
      };

      card.onclick = e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          if (state.selectedClipIndices.has(idx)) state.selectedClipIndices.delete(idx);
          else {
            if (!state.selectedClipIndices.size && state.selectedClipIdx >= 0) state.selectedClipIndices.add(state.selectedClipIdx);
            state.selectedClipIndices.add(idx);
          }
          renderClipTimeline();
          return;
        }
        state.selectedClipIndices.clear();
        state.selectedClipIdx = idx;
        // Saltar el scrubber al inicio de este clip para verlo en vivo
        let startAt = 0;
        for (let k = 0; k < idx; k++) startAt += clipEffectiveDuration(clips[k], speed);
        if (clip.type === 'video') {
          state.trimPlayheadSec = Number(clip.trimStart) || 0;
        }
        renderClipTimeline();
        drawCurrent(startAt + 0.05);
      };

      const top = document.createElement('div');
      top.className = 'clip-card-top';

      let thumbEl;
      let clipName = '';
      if (clip.type === 'image' && state.images[clip.mediaIndex]) {
        const im = state.images[clip.mediaIndex];
        thumbEl = document.createElement('img');
        thumbEl.className = 'clip-thumb';
        thumbEl.src = im.url;
        thumbEl.alt = im.name;
        clipName = im.name;
      } else {
        const v = state.videos[clip.mediaIndex];
        thumbEl = document.createElement('div');
        thumbEl.className = 'clip-thumb';
        thumbEl.textContent = '🎬';
        clipName = v ? v.name : `Video ${clip.mediaIndex + 1}`;
      }

      const meta = document.createElement('div');
      meta.className = 'clip-meta';
      const nameEl = document.createElement('span');
      nameEl.className = 'clip-name';
      nameEl.textContent = `${idx + 1}. ${clipName}`;
      const durEl = document.createElement('span');
      durEl.className = 'clip-dur';
      const effDur = clipEffectiveDuration(clip, speed);
      const isMuted = Boolean(clip.muted && clip.keepAudio !== true);
      durEl.textContent = (clip.type === 'video'
        ? `${effDur.toFixed(1)}s · ✂`
        : `${effDur.toFixed(1)}s · 🖼`) + (isMuted ? ' · 🔇' : '');
      meta.append(nameEl, durEl);
      top.append(thumbEl, meta);

      const acts = document.createElement('div');
      acts.className = 'clip-card-actions';

      const mkBtn = (txt, title, cls, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = txt;
        b.title = title;
        if (cls) b.className = cls;
        b.onclick = e => { e.stopPropagation(); fn(); };
        return b;
      };

      acts.append(
        mkBtn('←', 'Mover a la izquierda', '', () => moveClip(idx, -1)),
        mkBtn('→', 'Mover a la derecha', '', () => moveClip(idx, 1)),
        mkBtn('⇄', 'Cambiar por otro video o foto subidos', '', () => window.StudioLibrary.openReplace(idx)),
        ...(clip.type === 'video' ? [mkBtn(isMuted ? '🔇' : '🔊', isMuted ? 'Activar sonido de este clip' : 'Silenciar este clip', 'clip-mute-btn' + (isMuted ? ' is-muted' : ''), () => {
          if (isMuted) delete clip.muted; else { clip.muted = true; if (clip.keepAudio === true) delete clip.keepAudio; }
          renderClipTimeline();
          drawCurrent(state.scrubT);
          changed();
          toast(clip.muted ? `🔇 Clip #${idx + 1} silenciado` : `🔊 Clip #${idx + 1} con sonido`);
        })] : []),
        mkBtn('⧉', 'Duplicar clip', '', () => duplicateClip(idx)),
        mkBtn('×', 'Eliminar clip', 'danger', () => removeClip(idx))
      );

      card.append(top, acts);
      container.append(card);
    });

    renderClipTrimmer();
    renderLayersTimeline();
  }

  /**
   * Reels largos (12 s o más, o varios clips desde 9 s): el gancho dura ~3 s, la revelación queda para el final
   * y el medio se llena con mensajes que cambian en cada corte de clip. Devuelve null si el reel es corto.
   */
  function autoLongTiming(i) {
    const row = state.rows[i];
    if (!row) return null;
    const D = effectiveReelDuration(i);
    const nClips = Array.isArray(row.clips) ? row.clips.length : 0;
    if (!(D >= 12 || (nClips > 1 && D >= 9))) return null;
    const cuts = [];
    if (nClips > 1) {
      const speed = Number(value(i, 'speed')) || 1;
      let acc = 0;
      for (let k = 0; k < nClips - 1; k++) { acc += clipEffectiveDuration(row.clips[k], speed); cuts.push(Number(acc.toFixed(2))); }
    }
    // El gancho dura lo que tarda en leerse (ni un parpadeo ni eterno) y el cierre según el largo de la revelación.
    const hookDuration = clamp(Math.max(readSeconds(row.hook) + 0.3, D * 0.1), 2.4, 4.2);
    const revealStart = Number((D - clamp(readSeconds(row.reveal, 3.8, 6.0), 3.8, Math.max(3.8, D * 0.3))).toFixed(2));
    return { duration: D, hookStart: 0.08, hookDuration, revealStart, revealDuration: Number((D - revealStart).toFixed(2)), cuts };
  }

  /* Multi-Track Texts & Elements Timeline in Stage 3 (Clips & Audio) */
  function getLayerTiming(i, layerKey) {
    const totalDur = Math.max(3, effectiveReelDuration(i));
    const row = state.rows[i];
    const lt = autoLongTiming(i);
    // En reels largos los tiempos automáticos (si la persona no los movió a mano) son los del modo dinámico
    const cfg = lt ? { hookStart: lt.hookStart, hookDuration: lt.hookDuration, revealStart: lt.revealStart, revealDuration: lt.revealDuration, ...(row?.cfg || {}) } : (row?.cfg || {});
    const defaultRevealStart = Math.max(0.85, totalDur * 0.34);

    if (layerKey === 'hook') {
      const start = Number.isFinite(Number(cfg.hookStart)) && cfg.hookStart !== '' && cfg.hookStart !== null && cfg.hookStart !== undefined
        ? clamp(Number(cfg.hookStart), 0, Math.max(0.1, totalDur - 0.5))
        : 0.08;
      // En reel-renderer.js, si no hay hookDuration explícito (ni autoLongTiming), el gancho permanece visible hasta el final.
      const dur = Number(cfg.hookDuration) > 0.2
        ? clamp(Number(cfg.hookDuration), 0.3, totalDur - start)
        : Math.max(0.5, totalDur - start);
      return { start, dur, end: Math.min(totalDur, start + dur), totalDur };
    }
    if (layerKey === 'reveal') {
      const start = Number.isFinite(Number(cfg.revealStart)) && cfg.revealStart !== '' && cfg.revealStart !== null && cfg.revealStart !== undefined
        ? clamp(Number(cfg.revealStart), 0.1, Math.max(0.2, totalDur - 0.4))
        : defaultRevealStart;
      const dur = Number(cfg.revealDuration) > 0.2
        ? clamp(Number(cfg.revealDuration), 0.3, totalDur - start)
        : Math.max(0.6, totalDur - start);
      return { start, dur, end: Math.min(totalDur, start + dur), totalDur };
    }
    if (['badge', 'watermark', 'logo'].includes(layerKey)) {
      const sKey = `${layerKey}Start`;
      const dKey = `${layerKey}Duration`;
      const start = Number.isFinite(Number(cfg[sKey])) && cfg[sKey] !== '' && cfg[sKey] !== null && cfg[sKey] !== undefined
        ? clamp(Number(cfg[sKey]), 0, Math.max(0.1, totalDur - 0.4))
        : 0;
      const dur = Number(cfg[dKey]) > 0.2
        ? clamp(Number(cfg[dKey]), 0.3, totalDur - start)
        : Math.max(0.5, totalDur - start);
      return { start, dur, end: Math.min(totalDur, start + dur), totalDur };
    }
    return { start: 0, dur: totalDur, end: totalDur, totalDur };
  }

  function updateTimelinePlayhead(t, dur) {
    const line = document.getElementById('tlPlayheadLine');
    const tc = $('tlTimecode');
    const playBtn = $('tlPlayBtn');
    const total = Math.max(0.1, dur || effectiveReelDuration(state.current));
    const clamped = clamp(Number(t) || 0, 0, total);
    if (line) line.style.left = `${(clamped / total) * 100}%`;
    if (tc) tc.textContent = `${clamped.toFixed(1)}s / ${total.toFixed(1)}s`;
    if (playBtn) playBtn.textContent = state.playing ? '❚❚' : '▶';
  }

  function openCutTxPopover(clipIdx) {
    const pop = $('cutTxPopover');
    const row = state.rows[state.current];
    if (!pop || !row || !Array.isArray(row.clips) || !row.clips[clipIdx]) return;
    state.editingCutIdx = clipIdx;
    const clip = row.clips[clipIdx];
    const title = $('cutTxTitle');
    if (title) title.textContent = `⚡ Corte #${clipIdx} (Clip ${clipIdx} → Clip ${clipIdx + 1})`;

    const txSel = $('cutTxSelect');
    const sfxSel = $('cutSfxSelect');
    if (txSel) {
      txSel.replaceChildren();
      const globalOpt = document.createElement('option');
      globalOpt.value = '';
      const gTxLabel = P.clipTransitionById?.[value(state.current, 'clipTransition')]?.label || 'Global';
      globalOpt.textContent = `Usar global (${gTxLabel})`;
      txSel.append(globalOpt);
      (P.clipTransitions || []).forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = item.label;
        txSel.append(opt);
      });
      txSel.value = clip.transition || '';
    }
    if ($('cutTxDur')) {
      const d = Number(clip.transitionDur) || Number(value(state.current, 'clipTransitionDur')) || CLIP_TX_DURATION;
      $('cutTxDur').value = String(clamp(d, 0.25, 2.0));
      if ($('cutTxDurVal')) $('cutTxDurVal').textContent = `${Number($('cutTxDur').value).toFixed(2)}s`;
    }
    if (sfxSel) {
      sfxSel.replaceChildren();
      const globalOpt = document.createElement('option');
      globalOpt.value = '';
      const gSfxLabel = P.sfxPresetById?.[value(state.current, 'clipSfx')]?.label || 'Global';
      globalOpt.textContent = `Usar global (${gSfxLabel})`;
      sfxSel.append(globalOpt);
      (P.transitionSounds || P.sfxPresets || []).forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = item.label;
        sfxSel.append(opt);
      });
      sfxSel.value = clip.sfx || '';
    }
    pop.hidden = false;
  }

  let renderedTimelineBars = new Map();

  function adjustSelectedClipsDuration(delta) {
    const clips = getClipsForRow(state.current);
    const idxs = [...state.selectedClipIndices].filter(i => clips[i]);
    if (!idxs.length) return;
    idxs.forEach(i => {
      const c = clips[i];
      if (c.type === 'image') {
        c.duration = Number(clamp((Number(c.duration) || 1.8) + delta, 0.4, 15).toFixed(2));
      } else {
        const full = Math.max(1, clipSourceDuration(c));
        const st = clamp(Number(c.trimStart) || 0, 0, Math.max(0, full - 0.3));
        const curEnd = clamp(Number(c.trimEnd) > 0 ? Number(c.trimEnd) : full, st + 0.3, full);
        c.trimEnd = Number(clamp(curEnd + delta, st + 0.3, full).toFixed(2));
      }
    });
    renderClipTimeline();
    drawCurrent(state.scrubT);
    changed();
  }

  function adjustSelectedLayersTiming(kind, delta) {
    const row = state.rows[state.current];
    if (!row) return;
    const totalDur = Math.max(3, effectiveReelDuration(state.current));
    const keys = [...state.selectedTimelineLayers];
    if (!keys.length) return;
    let maxEnd = 0;
    if (kind === 'matchEnd') {
      keys.forEach(k => {
        const entry = renderedTimelineBars.get(k);
        if (entry) maxEnd = Math.max(maxEnd, Math.min(totalDur, entry.tr.start + entry.tr.dur));
      });
    }
    keys.forEach(k => {
      const entry = renderedTimelineBars.get(k);
      if (!entry) return;
      let ns = entry.tr.start;
      let nd = entry.tr.dur;
      if (kind === 'dur') {
        nd = clamp(Math.round((nd + delta) * 10) / 10, 0.3, Math.max(0.3, totalDur - ns));
      } else if (kind === 'move') {
        ns = clamp(Math.round((ns + delta) * 10) / 10, 0, Math.max(0, totalDur - nd));
      } else if (kind === 'matchEnd' && maxEnd > ns + 0.3) {
        nd = Math.round((maxEnd - ns) * 10) / 10;
      }
      entry.applyTiming(ns, nd, kind === 'move' ? 'move' : 'right');
    });
    renderLayersTimeline();
    drawCurrent(state.scrubT);
    changed();
  }

  function setupLayerBarInteraction(bar, lane, tr, totalDur) {
    const row = state.rows[state.current];
    if (!row) return;
    row.cfg = row.cfg || {};

    const applyTimingFor = (targetTr, nextStart, nextDur, mode) => {
      if (typeof targetTr.onTimingChange === 'function') {
        targetTr.onTimingChange(nextStart, nextDur, mode);
      } else if (targetTr.key === 'hook' || targetTr.key === 'reveal') {
        const startKey = targetTr.key === 'hook' ? 'hookStart' : 'revealStart';
        const durKey = targetTr.key === 'hook' ? 'hookDuration' : 'revealDuration';
        row.cfg[startKey] = nextStart;
        row.cfg[durKey] = nextDur;
      }
    };

    const startDrag = (mode, downEvent) => {
      if (downEvent.ctrlKey || downEvent.metaKey || downEvent.shiftKey) return;
      downEvent.preventDefault();
      downEvent.stopPropagation();
      if (state.playing) cancelPlay();

      const laneRect = lane.getBoundingClientRect();
      if (!laneRect.width) return;
      const startX = downEvent.clientX;
      const origStart = tr.start;
      const origDur = tr.dur;
      const origEnd = Math.min(totalDur, origStart + origDur);
      let moved = false;
      let lastLeadStart = origStart;

      const isMulti = state.selectedTimelineLayers.has(tr.key) && state.selectedTimelineLayers.size > 1;
      const targets = isMulti
        ? [...state.selectedTimelineLayers].map(k => renderedTimelineBars.get(k)).filter(Boolean)
        : [{ bar, tr, applyTiming: (ns, nd, m) => applyTimingFor(tr, ns, nd, m) }];
      const snapshots = targets.map(t => ({
        ...t,
        origStart: t.tr.start,
        origDur: t.tr.dur,
        origEnd: Math.min(totalDur, t.tr.start + t.tr.dur),
        timeSpan: t.bar.querySelector('.layer-bar-time')
      }));

      snapshots.forEach(s => s.bar.classList.add('is-dragging'));

      const onMove = moveEvent => {
        const dx = moveEvent.clientX - startX;
        if (Math.abs(dx) > 3) moved = true;
        const deltaSec = (dx / laneRect.width) * totalDur;

        let leadStart = origStart;
        snapshots.forEach(s => {
          let nextStart = s.origStart;
          let nextDur = s.origDur;

          if (mode === 'move' && s.tr.freeMove) {
            nextStart = clamp(Math.round((s.origStart + deltaSec) * 10) / 10, 0, Math.max(0, totalDur - 0.3));
            nextDur = Math.min(s.origDur, totalDur - nextStart);
          } else if (mode === 'move') {
            nextStart = clamp(Math.round((s.origStart + deltaSec) * 10) / 10, 0, Math.max(0, totalDur - s.origDur));
          } else if (mode === 'left') {
            nextStart = clamp(Math.round((s.origStart + deltaSec) * 10) / 10, 0, Math.max(0, s.origEnd - 0.3));
            nextDur = Math.max(0.3, Math.round((s.origEnd - nextStart) * 10) / 10);
          } else if (mode === 'right') {
            nextDur = clamp(Math.round((s.origDur + deltaSec) * 10) / 10, 0.3, Math.max(0.3, totalDur - s.origStart));
          }

          s.applyTiming(nextStart, nextDur, mode);
          if (s.tr.key === tr.key) {
            leadStart = nextStart;
            lastLeadStart = nextStart;
          }

          const leftPct = clamp((nextStart / totalDur) * 100, 0, 99.6);
          const widthPct = clamp((nextDur / totalDur) * 100, 0.4, 100 - leftPct);
          s.bar.style.left = `${leftPct}%`;
          s.bar.style.width = `${widthPct}%`;
          if (s.timeSpan && !s.tr.key.startsWith('audio:')) {
            s.timeSpan.textContent = `${nextStart.toFixed(1)}s–${Math.min(totalDur, nextStart + nextDur).toFixed(1)}s`;
          }
          if (state.selectedTimelineLayer === s.tr.key) {
            if ($('tlLayerStart')) $('tlLayerStart').value = String(nextStart);
            if ($('tlLayerStartVal')) $('tlLayerStartVal').textContent = `${nextStart.toFixed(1)}s`;
            if ($('tlLayerDuration')) $('tlLayerDuration').value = String(nextDur);
            if ($('tlLayerDurVal')) $('tlLayerDurVal').textContent = `${nextDur.toFixed(1)}s`;
          }
        });
        drawCurrent(clamp(leadStart + 0.12, 0, totalDur));
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        snapshots.forEach(s => s.bar.classList.remove('is-dragging'));
        if (moved) {
          if (mode === 'move' && typeof tr.onMoveEnd === 'function') {
            tr.onMoveEnd(lastLeadStart);
            return;
          }
          state.selectedTimelineLayer = tr.key;
          if (['hook', 'reveal', 'badge', 'watermark', 'logo'].includes(tr.key) || window.StudioItems?.parseKey(tr.key)) {
            state.selectedElement = tr.key;
            syncQuickPreviewControls();
          }
          renderLayersTimeline();
          changed();
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    const hLeft = bar.querySelector('.layer-handle.left');
    const hRight = bar.querySelector('.layer-handle.right');
    if (hLeft) hLeft.addEventListener('pointerdown', e => startDrag('left', e));
    if (hRight) hRight.addEventListener('pointerdown', e => startDrag('right', e));
    bar.addEventListener('pointerdown', e => {
      if (e.target.closest('.layer-handle')) return;
      startDrag('move', e);
    });
  }

  function renderDynBar() {
    const bar = $('tlDynBar');
    if (!bar) return;
    const row = state.rows[state.current];
    bar.replaceChildren();
    if (!row) return;
    row.cfg ??= {};
    row.cfg.dyn ??= randomDynFor(row, state.current);
    DYN_KEYS.forEach(key => {
      const lbl = document.createElement('label');
      lbl.className = 'tl-dyn-opt';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = Boolean(row.cfg.dyn[key]);
      chk.onchange = () => {
        row.cfg.dyn = { ...row.cfg.dyn, [key]: chk.checked };
        if (key === 'beatSync' && chk.checked) {
          if (snapCutsToBeat(state.current)) toast(`🎵 Cortes alineados al ritmo (${currentMusicBpm()} BPM)`);
          else toast('Los cortes al ritmo necesitan al menos 2 clips');
        }
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
      lbl.append(chk, document.createTextNode(` ${DYN_LABELS[key]}`));
      bar.append(lbl);
    });
    const mk = (txt, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mini-btn'; b.textContent = txt; b.title = title; b.onclick = fn; return b; };
    bar.append(
      mk('🎲 Sortear este reel', 'Elegir otra combinación al azar para este reel', () => {
        row.cfg.dyn = randomDynFor(row, state.current, Date.now() % 997);
        if (row.cfg.dyn.beatSync) snapCutsToBeat(state.current);
        renderLayersTimeline(); drawCurrent(state.scrubT); changed();
      }),
      mk('🎲 Variar todo el lote', 'Cada reel del lote sortea su propia combinación', () => {
        const salt = Date.now() % 997;
        state.rows.forEach((r, idx) => {
          r.cfg ??= {};
          r.cfg.dyn = randomDynFor(r, idx, salt);
          if (r.cfg.dyn.beatSync) snapCutsToBeat(idx);
        });
        renderLayersTimeline(); drawCurrent(state.scrubT); changed();
        toast(`⚡ Dinamismo variado en ${state.rows.length} reel(s)`);
      })
    );
  }

  function renderLayersTimeline() {
    renderDynBar();
    // Foto de la fila de clips antes de editar: así la voz y las capas del Director pueden seguir al clip
    window.VoiceEdit?.noteClips?.(state.current);
    const container = $('layersTimeline');
    const hint = $('layersTlDurationHint');
    const insp = $('layerInspectorPanel');
    if (!container) return;
    const prevScrollLeft = container.scrollLeft || 0;
    bindMediaDropTarget(container);
    container.replaceChildren();
    window.StudioAudio?.refreshPanel();

    const row = state.rows[state.current];
    if (!row) {
      if (hint) hint.textContent = 'Sin reel activo';
      if (insp) insp.hidden = true;
      const empty = document.createElement('div');
      empty.className = 'clip-empty-msg';
      empty.textContent = 'Crea o selecciona un reel para editar sus textos, efectos, fuentes y tiempos desde aquí.';
      container.append(empty);
      updateTimelinePlayhead(0, 8);
      return;
    }

    refitAutoRevealStages(state.current);
    const totalDur = Math.max(3, effectiveReelDuration(state.current));
    if (hint) hint.textContent = `0.0s — ${totalDur.toFixed(1)}s`;

    const getTlLabelOffset = () => (window.innerWidth <= 720 ? 116 : 156);
    const zoom = clamp(Number(state.tlZoom) || 1, 1, 20);
    const baseW = Math.max((container.clientWidth || 820) - 20, 560);
    const stageWidthPx = Math.round(baseW * zoom);
    const laneWidthPx = Math.max(200, stageWidthPx - getTlLabelOffset());
    if ($('tlZoomRange')) $('tlZoomRange').value = String(zoom);
    if ($('tlZoomVal')) $('tlZoomVal').textContent = `${Math.round(zoom * 100)}%`;

    const stage = document.createElement('div');
    stage.className = 'tl-zoom-stage';
    stage.style.width = `${stageWidthPx}px`;

    // 1. Regla de tiempo interactiva
    const rulerRow = document.createElement('div');
    rulerRow.className = 'tl-ruler-row';
    const rulerLbl = document.createElement('div');
    rulerLbl.className = 'tl-ruler-label';
    rulerLbl.textContent = 'Tiempo';
    const rulerLane = document.createElement('div');
    rulerLane.className = 'tl-ruler-lane';
    rulerLane.title = 'Clic o arrastra para mover el cabezal en la línea de tiempo';

    const pxPerSec = laneWidthPx / totalDur;
    const stepCandidates = [0.5, 1, 2, 5, 10, 15, 30, 60];
    const stepSec = stepCandidates.find(st => st * pxPerSec >= 44) || 60;
    for (let s = 0; s <= Math.floor(totalDur / stepSec) * stepSec; s += stepSec) {
      const tick = document.createElement('div');
      tick.className = 'tl-tick';
      tick.style.left = `${(s / totalDur) * 100}%`;
      tick.textContent = Number.isInteger(s) ? `${s}s` : `${s.toFixed(1)}s`;
      rulerLane.append(tick);
    }

    const scrubFromPointer = ev => {
      const rect = rulerLane.getBoundingClientRect();
      if (!rect.width) return;
      const ratio = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
      const t = Math.round(ratio * totalDur * 20) / 20;
      if (state.playing) cancelPlay();
      drawCurrent(t);
    };
    rulerLane.addEventListener('pointerdown', e => {
      e.preventDefault();
      scrubFromPointer(e);
      const onMove = mv => scrubFromPointer(mv);
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    rulerRow.append(rulerLbl, rulerLane);
    stage.append(rulerRow);

    const bodyWrap = document.createElement('div');
    bodyWrap.className = 'tl-tracks-body';
    renderedTimelineBars = new Map();

    if (state.selectedTimelineLayers.size > 1 || state.selectedClipIndices.size > 1) {
      const multiBar = document.createElement('div');
      multiBar.id = 'tlMultiBar';
      multiBar.className = 'tl-multi-bar';
      if (state.selectedTimelineLayers.size > 1) {
        const lbl = document.createElement('span');
        lbl.textContent = `✓ ${state.selectedTimelineLayers.size} capas seleccionadas:`;
        const mk = (txt, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mini-btn'; b.textContent = txt; b.title = title; b.onclick = fn; return b; };
        multiBar.append(
          lbl,
          mk('−0.5s', 'Acortar duración de todas', () => adjustSelectedLayersTiming('dur', -0.5)),
          mk('+0.5s', 'Estirar duración de todas', () => adjustSelectedLayersTiming('dur', 0.5)),
          mk('⇄ −0.5s', 'Mover todas antes', () => adjustSelectedLayersTiming('move', -0.5)),
          mk('⇄ +0.5s', 'Mover todas después', () => adjustSelectedLayersTiming('move', 0.5)),
          mk('Igualar fin', 'Estirar todas hasta el final de la más larga', () => adjustSelectedLayersTiming('matchEnd', 0)),
          mk('✕', 'Deseleccionar', () => { state.selectedTimelineLayers.clear(); renderLayersTimeline(); })
        );
      } else {
        const lbl = document.createElement('span');
        lbl.textContent = `✓ ${state.selectedClipIndices.size} clips seleccionados:`;
        const mk = (txt, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mini-btn'; b.textContent = txt; b.title = title; b.onclick = fn; return b; };
        multiBar.append(
          lbl,
          mk('−0.5s', 'Acortar clips seleccionados', () => adjustSelectedClipsDuration(-0.5)),
          mk('+0.5s', 'Estirar clips seleccionados', () => adjustSelectedClipsDuration(0.5)),
          mk('✕', 'Deseleccionar clips', () => { state.selectedClipIndices.clear(); renderClipTimeline(); })
        );
      }
      container.append(multiBar);
    }

    const hookT = getLayerTiming(state.current, 'hook');
    const revT = getLayerTiming(state.current, 'reveal');
    const clips = getClipsForRow(state.current);
    const speed = Number(value(state.current, 'speed')) || 1;

    // 2. Pista visual de Medios (Fotos y Videos separados por fila o vista compacta)
    const cutTimestamps = [];
    if (clips.length > 0) {
      const photosCount = clips.filter(c => c.type === 'image').length;
      const videosCount = clips.length - photosCount;
      const mediaHead = document.createElement('div');
      mediaHead.className = 'tl-media-group-head';

      const useCompactMedia = Boolean(state.tlMediaCollapsed || state.tlMediaCompact);
      const collapseBtn = document.createElement('button');
      collapseBtn.type = 'button';
      collapseBtn.className = 'tl-media-toggle-btn';
      collapseBtn.textContent = `${useCompactMedia ? '▸' : '▼'} Medios (${clips.length}: ${photosCount} foto${photosCount === 1 ? '' : 's'}, ${videosCount} video${videosCount === 1 ? '' : 's'})`;
      collapseBtn.title = useCompactMedia ? 'Expandir filas de fotos y videos' : 'Colapsar filas de fotos y videos en una sola línea';
      collapseBtn.onclick = e => {
        e.stopPropagation();
        if (useCompactMedia) {
          state.tlMediaCollapsed = false;
          state.tlMediaCompact = false;
        } else {
          state.tlMediaCollapsed = true;
        }
        try {
          localStorage.setItem('fabrica_tl_media_collapsed', state.tlMediaCollapsed ? '1' : '0');
          localStorage.setItem('fabrica_tl_media_compact', state.tlMediaCompact ? '1' : '0');
        } catch {}
        renderLayersTimeline();
      };

      const viewToggle = document.createElement('button');
      viewToggle.type = 'button';
      viewToggle.className = `tl-media-chip-btn${state.tlMediaCompact ? ' is-on' : ''}`;
      viewToggle.textContent = state.tlMediaCompact ? 'Vista: Compacta' : 'Vista: Separadas';
      viewToggle.title = 'Alternar entre una fila por foto/video o una sola fila compacta';
      viewToggle.onclick = e => {
        e.stopPropagation();
        state.tlMediaCompact = !state.tlMediaCompact;
        if (!state.tlMediaCompact) state.tlMediaCollapsed = false;
        try {
          localStorage.setItem('fabrica_tl_media_compact', state.tlMediaCompact ? '1' : '0');
          localStorage.setItem('fabrica_tl_media_collapsed', state.tlMediaCollapsed ? '1' : '0');
        } catch {}
        renderLayersTimeline();
      };

      const pauseToggle = document.createElement('button');
      pauseToggle.type = 'button';
      pauseToggle.className = `tl-media-chip-btn tl-pause-toggle${row.cfg?.interleaveTemplate === true ? ' is-on' : ''}`;
      pauseToggle.textContent = row.cfg?.interleaveTemplate === true ? '▧ Pausas ✓' : '▧ + Pausas';
      pauseToggle.title = row.cfg?.interleaveTemplate === true
        ? 'Quitar las plantillas-pausa entre clips'
        : 'Intercalar una plantilla entre cada clip (video → plantilla → imagen → plantilla). Cada pausa puede tener su plantilla y su texto.';
      pauseToggle.onclick = e => {
        e.stopPropagation();
        const on = row.cfg?.interleaveTemplate !== true;
        setInterleaveTemplates(state.current, on);
        renderLayersTimeline();
        drawCurrent(clamp(state.scrubT, 0, effectiveReelDuration(state.current)));
        changed();
        toast(on ? '▧ Pausas activadas: tocá cada barra ▧ para elegir su plantilla y su texto' : 'Pausas entre clips quitadas');
      };

      mediaHead.append(collapseBtn, viewToggle, pauseToggle);
      bodyWrap.append(mediaHead);

      const adjustClipDur = (idx, delta) => {
        const realClips = ensureRowClips(state.current);
        const target = realClips[idx];
        if (!target) return;
        if (target.type === 'image') {
          const cur = Number(target.duration) || 1.8;
          target.duration = Number(clamp(cur + delta, 0.4, 30).toFixed(2));
        } else {
          const full = clipSourceDuration(target);
          const factor = speed * clipSpeedOf(target);
          const s0 = Number(target.trimStart) || 0;
          const e0 = Number(target.trimEnd) > 0 ? Number(target.trimEnd) : full;
          target.trimEnd = Number(clamp(e0 + delta * factor, s0 + 0.3, Math.max(s0 + 0.3, full)).toFixed(2));
        }
        renderClipTimeline();
        drawCurrent(clamp(state.scrubT, 0, effectiveReelDuration(state.current)));
        changed();
      };

      const bindClipSegEvents = (seg, lane, clip, idx, segStart, eff) => {
        setupLayerBarInteraction(seg, lane, {
          key: `clip:${idx}`, start: segStart, dur: eff, draggable: true,
          onTimingChange: (nextStart, nextDur, mode) => {
            const factor = speed * clipSpeedOf(clip);
            if (clip.type === 'image') {
              clip.duration = Number(Math.max(0.4, nextDur).toFixed(2));
            } else {
              const full = clipSourceDuration(clip);
              const oldStart = Number(clip.trimStart) || 0;
              const oldEnd = Number(clip.trimEnd) > 0 ? Number(clip.trimEnd) : full;
              if (mode === 'left') clip.trimStart = Number(clamp(oldEnd - nextDur * factor, 0, oldEnd - 0.3).toFixed(2));
              else if (mode === 'right') clip.trimEnd = Number(clamp(oldStart + nextDur * factor, oldStart + 0.3, full).toFixed(2));
            }
          },
          onMoveEnd: nextStart => {
            if (clips.length < 2) return;
            const center = nextStart + eff * 0.5;
            const entries = mediaTimelineEntries(state.current);
            let cursor = 0;
            let targetIdx = clips.length - 1;
            let bestDist = Infinity;
            for (const entry of entries) {
              const mid = cursor + entry.duration * 0.5;
              if (entry.kind === 'media') {
                const dist = Math.abs(center - mid);
                if (dist < bestDist) {
                  bestDist = dist;
                  targetIdx = entry.clipIndex;
                }
              }
              cursor += entry.duration;
            }
            if (targetIdx !== idx) {
              moveClip(idx, targetIdx - idx);
              toast(`Clip movido a posición #${targetIdx + 1}`);
            } else {
              renderLayersTimeline();
            }
          }
        }, totalDur);
        seg.ondblclick = e => {
          e.preventDefault();
          state.selectedClipIdx = idx;
          state.trimPlayheadSec = (Number(clip.trimStart) || 0) + eff * speed * clipSpeedOf(clip) * 0.5;
          if (e.shiftKey) {
            splitSelectedClip();
            return;
          }
          renderClipTimeline();
          drawCurrent(clamp(segStart + eff * 0.5, 0, totalDur));
        };
        seg.onclick = e => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) {
            if (state.selectedClipIndices.has(idx)) state.selectedClipIndices.delete(idx);
            else {
              if (!state.selectedClipIndices.size && state.selectedClipIdx >= 0) state.selectedClipIndices.add(state.selectedClipIdx);
              state.selectedClipIndices.add(idx);
            }
            renderClipTimeline();
            return;
          }
          state.selectedClipIndices.clear();
          state.selectedClipIdx = idx;
          renderClipTimeline();
          drawCurrent(clamp(segStart + 0.05, 0, totalDur));
        };
      };

      const makeClipBar = (clip, idx, segStart, eff, showRange) => {
        const isImg = clip.type === 'image';
        const kindCls = isImg ? 'layer-clip-photo' : 'layer-clip-video';
        const seg = document.createElement('button');
        seg.type = 'button';
        seg.className = `layer-bar layer-clip-seg ${kindCls} clip-tone-${idx % 4}${idx === state.selectedClipIdx ? ' active' : ''}${state.selectedClipIndices.has(idx) ? ' is-multi-selected' : ''}`;
        const leftPct = clamp((segStart / totalDur) * 100, 0, 99.6);
        const widthPct = clamp((eff / totalDur) * 100, 0.4, 100 - leftPct);
        const widthPx = (widthPct / 100) * laneWidthPx;
        if (widthPx < 28) seg.classList.add('is-compact');
        else if (widthPx < 72) seg.classList.add('is-tight');
        seg.style.left = `${leftPct}%`;
        seg.style.width = `${widthPct}%`;
        const segEnd = Math.min(totalDur, segStart + eff);
        seg.title = `${isImg ? 'Foto' : 'Video'} #${idx + 1} (${segStart.toFixed(1)}s–${segEnd.toFixed(1)}s · ${eff.toFixed(1)}s) · usa los bordes para recortar · doble clic enfoca · Shift+doble clic divide`;
        const segTxt = document.createElement('span');
        segTxt.className = 'layer-bar-text';
        segTxt.textContent = showRange
          ? `#${idx + 1} · ${segStart.toFixed(1)}s–${segEnd.toFixed(1)}s (${eff.toFixed(1)}s)`
          : `#${idx + 1} · ${eff.toFixed(1)}s`;
        const leftHandle = document.createElement('span');
        leftHandle.className = 'layer-handle left';
        leftHandle.title = 'Ajustar inicio del clip';
        const clipDelBtn = document.createElement('span');
        clipDelBtn.className = 'layer-bar-del';
        clipDelBtn.textContent = '✕';
        clipDelBtn.title = `Eliminar ${isImg ? 'Foto' : 'Video'} #${idx + 1}`;
        clipDelBtn.addEventListener('pointerdown', e => e.stopPropagation());
        clipDelBtn.onclick = e => {
          e.stopPropagation();
          removeClip(idx);
        };
        const rightHandle = document.createElement('span');
        rightHandle.className = 'layer-handle right';
        rightHandle.title = 'Ajustar final del clip';
        seg.append(leftHandle, segTxt, clipDelBtn, rightHandle);
        return seg;
      };

      if (useCompactMedia) {
        const clipRowEl = document.createElement('div');
        clipRowEl.className = 'layer-track-row';
        const clipLbl = document.createElement('div');
        clipLbl.className = 'layer-track-label';
        clipLbl.textContent = `🎞 Medios (${clips.length})`;
        const clipLane = document.createElement('div');
        clipLane.className = 'layer-track-lane';
        let acc = 0;
        clips.forEach((clip, idx) => {
          const eff = clipEffectiveDuration(clip, speed);
          if (idx > 0) cutTimestamps.push({ idx, t: acc, clip });
          const seg = makeClipBar(clip, idx, acc, eff, false);
          bindClipSegEvents(seg, clipLane, clip, idx, acc, eff);
          clipLane.append(seg);
          acc += eff;
          if (row.cfg?.interleaveTemplate === true && idx < clips.length - 1) {
            const gapCfg = templateSegmentConfig(row, `between-${idx}`, clamp(Number(row.cfg?.templateGap) || 2.1, 0.8, 4.5));
            if (gapCfg.enabled) acc += gapCfg.duration;
          }
        });
        clipRowEl.append(clipLbl, clipLane);
        bodyWrap.append(clipRowEl);
      } else {
        let acc = 0;
        clips.forEach((clip, idx) => {
          const eff = clipEffectiveDuration(clip, speed);
          const isImg = clip.type === 'image';
          if (idx > 0) cutTimestamps.push({ idx, t: acc, clip });

          const rowEl = document.createElement('div');
          rowEl.className = `layer-track-row tl-media-row${idx === state.selectedClipIdx ? ' is-selected-row' : ''}`;

          const lbl = document.createElement('div');
          lbl.className = `layer-track-label tl-media-label ${isImg ? 'is-photo' : 'is-video'}`;

          const topLine = document.createElement('div');
          topLine.className = 'tl-media-label-top';

          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.className = 'tl-multi-chk';
          chk.checked = state.selectedClipIndices.has(idx);
          chk.title = 'Seleccionar varios medios';
          chk.onchange = () => {
            if (chk.checked) state.selectedClipIndices.add(idx);
            else state.selectedClipIndices.delete(idx);
            renderClipTimeline();
          };

          const thumbSrc = isImg ? (state.images[clip.mediaIndex]?.url || state.images[clip.mediaIndex]?.img?.src || '') : '';
          let thumbEl;
          if (isImg && thumbSrc) {
            thumbEl = document.createElement('img');
            thumbEl.className = 'tl-media-thumb';
            thumbEl.src = thumbSrc;
            thumbEl.alt = '';
          } else {
            thumbEl = document.createElement('span');
            thumbEl.className = `tl-media-thumb is-badge ${isImg ? 'is-photo' : 'is-video'}`;
            thumbEl.textContent = isImg ? '🖼️' : '🎬';
          }

          const nameSpan = document.createElement('span');
          nameSpan.className = 'tl-media-name';
          nameSpan.textContent = `${isImg ? 'Foto' : 'Video'} #${idx + 1}`;
          topLine.append(chk, thumbEl, nameSpan);

          const quickRow = document.createElement('div');
          quickRow.className = 'tl-media-quick';
          const mkMini = (txt, title, disabled, onClick) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'tl-qbtn';
            b.textContent = txt;
            b.title = title;
            b.disabled = disabled;
            b.addEventListener('pointerdown', e => e.stopPropagation());
            b.onclick = e => { e.stopPropagation(); onClick(); };
            return b;
          };
          quickRow.append(
            mkMini('↑', 'Subir orden', idx === 0, () => moveClip(idx, -1)),
            mkMini('↓', 'Bajar orden', idx >= clips.length - 1, () => moveClip(idx, 1)),
            mkMini('−', 'Acortar 0.5s', false, () => adjustClipDur(idx, -0.5)),
            mkMini('+', 'Alargar 0.5s', false, () => adjustClipDur(idx, 0.5))
          );

          lbl.append(topLine, quickRow);

          const lane = document.createElement('div');
          lane.className = 'layer-track-lane';
          const seg = makeClipBar(clip, idx, acc, eff, true);
          bindClipSegEvents(seg, lane, clip, idx, acc, eff);
          lane.append(seg);

          rowEl.append(lbl, lane);
          bodyWrap.append(rowEl);
          acc += eff;
          if (row.cfg?.interleaveTemplate === true && idx < clips.length - 1) {
            const gapCfg = templateSegmentConfig(row, `between-${idx}`, clamp(Number(row.cfg?.templateGap) || 2.1, 0.8, 4.5));
            if (gapCfg.enabled) acc += gapCfg.duration;
          }
        });
      }
    }

    // 3. Pistas de Textos y Capas
    const tracks = [];
    if ((row.hook || '').trim()) {
      tracks.push({
        key: 'hook',
        icon: '🔥',
        label: 'Gancho',
        text: row.hook,
        start: hookT.start,
        dur: hookT.dur,
        cls: 'layer-hook',
        draggable: true
      });
    }
    if ((row.reveal || '').trim()) {
      tracks.push({
        key: 'reveal',
        icon: '💬',
        label: 'Revelación',
        text: row.reveal,
        start: revT.start,
        dur: revT.dur,
        cls: 'layer-reveal',
        draggable: true
      });
    }

    // Segmentos de plantilla persistentes: se editan igual que cualquier capa.
    let mediaCursor = 0;
    mediaTimelineEntries(state.current).forEach(entry => {
      if (entry.kind === 'media') {
        mediaCursor += entry.duration;
        return;
      }
      const segment = entry.segment;
      const start = mediaCursor;
      tracks.push({
        key: `template:${entry.templateId}`,
        icon: '▧',
        label: entry.tail ? 'Plantilla final' : 'Plantilla entre medios',
        text: `${templateSegmentLabel(segment, row)} · ${segment?.hook ? segment.hook.slice(0, 24) : (entry.transition || segment?.transition || 'crossfade')}`,
        start,
        dur: entry.duration,
        cls: 'layer-template-seg',
        draggable: false,
        onTimingChange: (ns, nd) => {
          if (segment) {
            segment.duration = Number(nd.toFixed(2));
          }
        }
      });
      mediaCursor += entry.duration;
    });

    let phraseNum = 0;
    let extraHookNum = 1;
    let extraRevNum = 1;
    (row.cfg?.extraTexts || []).forEach((blk) => {
      const isPhrase = String(blk.id || '').startsWith('gp_txt_');
      const isHk = blk.kind === 'hook';
      const bStart = clamp(Number(blk.start) || 0, 0, Math.max(0, totalDur - 0.3));
      const bDur = clamp(Number(blk.duration) || 2.5, 0.3, totalDur - bStart);
      if (isPhrase) phraseNum++;
      else if (isHk) extraHookNum++;
      else extraRevNum++;
      tracks.push({
        key: `extra:${blk.id}`,
        icon: isPhrase ? '💬' : (isHk ? '🔥' : '💬'),
        label: isPhrase ? `Frase #${phraseNum}` : (isHk ? `Gancho #${extraHookNum}` : `Rev. #${extraRevNum}`),
        text: blk.text || (isPhrase ? '(Frase)' : isHk ? '(Gancho extra)' : '(Revelación extra)'),
        start: bStart,
        dur: bDur,
        cls: isPhrase ? 'layer-phrase' : (isHk ? 'layer-hook' : 'layer-reveal'),
        draggable: true,
        onTimingChange: (ns, nd) => { blk.start = ns; blk.duration = nd; }
      });
    });

    (row.cfg?.stickers || []).forEach((stk, sIdx) => {
      const sStart = clamp(Number(stk.start) || 0, 0, Math.max(0, totalDur - 0.3));
      const sDur = clamp(Number(stk.duration) || 2, 0.3, totalDur - sStart);
      tracks.push({
        key: `emoji:${stk.id}`,
        icon: stk.emoji || '✨',
        label: `Emoji #${sIdx + 1}`,
        text: `${stk.emoji || '✨'} (${stk.transition || 'pop'})`,
        start: sStart,
        dur: sDur,
        cls: 'layer-emoji',
        draggable: true,
        onTimingChange: (ns, nd) => { stk.start = ns; stk.duration = nd; }
      });
    });

    (row.cfg?.dynamicFx || []).forEach((fx, fIdx) => {
      const start = clamp(Number(fx.start) || 0, 0, Math.max(0, totalDur - 0.3));
      const dur = clamp(Number(fx.duration) || 3, 0.3, totalDur - start);
      tracks.push({
        key: `dynamicfx:${fx.id || fIdx}`, icon: '✨', label: `Motion #${fIdx + 1}`,
        text: fx.title || fx.value || fx.preset || 'Efecto Motion Studio', start, dur,
        cls: 'layer-dynamicfx', draggable: true,
        onTimingChange: (ns, nd) => { fx.start = ns; fx.duration = nd; }
      });
    });
    tracks.push(...(window.StudioItems?.timelineTracks(state.current, totalDur) || []));

    if (row.badge && row.badge.trim()) {
      const badgeT = getLayerTiming(state.current, 'badge');
      tracks.push({
        key: 'badge', icon: '🏷', label: 'Etiqueta', text: row.badge,
        start: badgeT.start, dur: badgeT.dur, cls: 'layer-badge', draggable: true,
        onTimingChange: (ns, nd) => { row.cfg ??= {}; row.cfg.badgeStart = ns; row.cfg.badgeDuration = nd; }
      });
    }
    if (state.handle && state.handle.trim() && !row.cfg?.hideWatermark) {
      const wmT = getLayerTiming(state.current, 'watermark');
      tracks.push({
        key: 'watermark', icon: '@', label: 'Marca', text: state.handle,
        start: wmT.start, dur: wmT.dur, cls: 'layer-wm', draggable: true,
        onTimingChange: (ns, nd) => { row.cfg ??= {}; row.cfg.watermarkStart = ns; row.cfg.watermarkDuration = nd; }
      });
    }
    if (state.clientLogoImg && !row.cfg?.hideLogo) {
      const logoT = getLayerTiming(state.current, 'logo');
      tracks.push({
        key: 'logo', icon: '🖼', label: 'Logo', text: 'Logo de marca',
        start: logoT.start, dur: logoT.dur, cls: 'layer-logo', draggable: true,
        onTimingChange: (ns, nd) => { row.cfg ??= {}; row.cfg.logoStart = ns; row.cfg.logoDuration = nd; }
      });
    }

    const CATEGORY_META = [
      { id: 'text', icon: '💬', label: 'Textos / Frases' },
      { id: 'motion', icon: '✨', label: 'Motion' },
      { id: 'template', icon: '▧', label: 'Plantillas' },
      { id: 'emoji', icon: '😄', label: 'Emojis' },
      { id: 'beat', icon: '💥', label: 'Mensajes' },
      { id: 'ks', icon: '🎨', label: 'Capas KS' },
      { id: 'brand', icon: '🏷', label: 'Marca / Logo' },
      { id: 'sub', icon: '📝', label: 'Subtítulos' },
      { id: 'other', icon: '🧩', label: 'Otros' }
    ];
    const classifyTrack = key => {
      const k = String(key || '');
      if (k === 'hook' || k === 'reveal' || k.startsWith('extra:')) return 'text';
      if (k.startsWith('dynamicfx:')) return 'motion';
      if (k.startsWith('template:')) return 'template';
      if (k.startsWith('emoji:')) return 'emoji';
      if (k.startsWith('beat:')) return 'beat';
      if (k.startsWith('ks:')) return 'ks';
      if (k === 'badge' || k === 'watermark' || k === 'logo') return 'brand';
      if (k.startsWith('sub:')) return 'sub';
      return 'other';
    };
    const packCategoryLanes = items => {
      const sorted = [...items].sort((a, b) => (a.start - b.start) || (b.dur - a.dur));
      const lanes = [];
      sorted.forEach(item => {
        const end = item.start + item.dur;
        let placed = false;
        for (const ln of lanes) {
          if (ln.lastEnd <= item.start + 0.05) {
            ln.items.push(item);
            ln.lastEnd = Math.max(ln.lastEnd, end);
            placed = true;
            break;
          }
        }
        if (!placed) lanes.push({ items: [item], lastEnd: end });
      });
      return lanes;
    };

    const groupedTracks = new Map();
    tracks.forEach(tr => {
      const cat = classifyTrack(tr.key);
      if (!groupedTracks.has(cat)) groupedTracks.set(cat, []);
      groupedTracks.get(cat).push(tr);
    });

    CATEGORY_META.forEach(meta => {
      const items = groupedTracks.get(meta.id);
      if (!items || !items.length) return;
      const lanes = packCategoryLanes(items);

      lanes.forEach((ln, laneIdx) => {
        const rowEl = document.createElement('div');
        rowEl.className = 'layer-track-row';

        const lbl = document.createElement('div');
        lbl.className = 'layer-track-label';
        const suffix = lanes.length > 1
          ? (laneIdx === 0 ? '' : ` · ${laneIdx + 1}`)
          : (items.length > 1 ? ` (${items.length})` : '');
        lbl.textContent = `${meta.icon} ${meta.label}${suffix}`;
        lbl.title = `${meta.label}${suffix} (${ln.items.length} elemento${ln.items.length === 1 ? '' : 's'} en esta línea)`;

        const lane = document.createElement('div');
        lane.className = 'layer-track-lane';

        ln.items.forEach(tr => {
          const bar = document.createElement('div');
          bar.role = 'button';
          bar.tabIndex = 0;
          const isMultiSel = state.selectedTimelineLayers.has(tr.key);
          bar.className = `layer-bar ${tr.cls}${tr.draggable ? ' is-draggable' : ''}${state.selectedTimelineLayer === tr.key ? ' active' : ''}${isMultiSel ? ' is-multi-selected' : ''}`;
          const leftPct = clamp((tr.start / totalDur) * 100, 0, 99.6);
          const widthPct = clamp((tr.dur / totalDur) * 100, 0.4, 100 - leftPct);
          const widthPx = (widthPct / 100) * laneWidthPx;
          if (widthPx < 36) bar.classList.add('is-compact');
          else if (widthPx < 84) bar.classList.add('is-tight');
          bar.style.left = `${leftPct}%`;
          bar.style.width = `${widthPct}%`;
          bar.title = tr.draggable
            ? `${tr.label}: ${tr.text}\n${tr.start.toFixed(1)}s–${Math.min(totalDur, tr.start + tr.dur).toFixed(1)}s · Arrastra para mover o bordes para recortar · Ctrl+Clic para seleccionar varios`
            : `${tr.label}: ${tr.text} · Clic para editar`;

          if (tr.draggable) {
            const hLeft = document.createElement('span');
            hLeft.className = 'layer-handle left';
            hLeft.title = 'Arrastra para ajustar inicio';
            bar.append(hLeft);
          }

          const mainSpan = document.createElement('span');
          mainSpan.className = 'layer-bar-text';
          mainSpan.textContent = tr.text;

          const timeSpan = document.createElement('span');
          timeSpan.className = 'layer-bar-time';
          timeSpan.textContent = `${tr.start.toFixed(1)}s–${Math.min(totalDur, tr.start + tr.dur).toFixed(1)}s`;

          bar.append(mainSpan, timeSpan);
          const isDeletable = /^(extra|template|emoji|dynamicfx|beat|ks|audio|sub):/.test(tr.key) || ['hook', 'reveal', 'badge', 'watermark', 'logo'].includes(tr.key);
          if (isDeletable) {
            const delBtn = document.createElement('span');
            delBtn.className = 'layer-bar-del';
            delBtn.textContent = '✕';
            delBtn.title = `Eliminar ${tr.label}`;
            delBtn.addEventListener('pointerdown', e => e.stopPropagation());
            delBtn.onclick = e => {
              e.stopPropagation();
              deleteTimelineItem(tr.key);
            };
            bar.append(delBtn);
          }
          if (tr.draggable) {
            const hRight = document.createElement('span');
            hRight.className = 'layer-handle right';
            hRight.title = 'Arrastra para ajustar duración';
            bar.append(hRight);
            renderedTimelineBars.set(tr.key, {
              bar,
              tr,
              applyTiming: (ns, nd, m) => {
                if (typeof tr.onTimingChange === 'function') tr.onTimingChange(ns, nd, m);
                else if (tr.key === 'hook' || tr.key === 'reveal') {
                  row.cfg ??= {};
                  row.cfg[tr.key === 'hook' ? 'hookStart' : 'revealStart'] = ns;
                  row.cfg[tr.key === 'hook' ? 'hookDuration' : 'revealDuration'] = nd;
                }
              }
            });
            setupLayerBarInteraction(bar, lane, tr, totalDur);
          }

          bar.onclick = e => {
            if (tr.draggable && (e.ctrlKey || e.metaKey || e.shiftKey)) {
              if (state.selectedTimelineLayers.has(tr.key)) state.selectedTimelineLayers.delete(tr.key);
              else {
                if (!state.selectedTimelineLayers.size && state.selectedTimelineLayer) state.selectedTimelineLayers.add(state.selectedTimelineLayer);
                state.selectedTimelineLayers.add(tr.key);
              }
              renderLayersTimeline();
              return;
            }
            state.selectedTimelineLayer = tr.key;
            if (['hook', 'reveal', 'badge', 'watermark', 'logo'].includes(tr.key) || tr.key.startsWith('dynamicfx:') || window.StudioItems?.parseKey(tr.key)) {
              state.selectedElement = tr.key;
              syncQuickPreviewControls();
            }
            renderLayersTimeline();
            drawCurrent(clamp(tr.start + (tr.key.startsWith('beat:') ? 0.45 : 0.12), 0, totalDur));
          };

          lane.append(bar);
        });

        rowEl.append(lbl, lane);
        bodyWrap.append(rowEl);
      });
    });

    // Helper para posicionar marcadores SFX sin desbordar los bordes ni salirse del final del timeline
    const positionSfxPill = (pill, timeSec) => {
      const pct = clamp(((Number(timeSec) || 0) / totalDur) * 100, 0, 100);
      pill.style.left = `${pct}%`;
      pill.classList.toggle('is-edge-start', pct <= 8);
      pill.classList.toggle('is-edge-end', pct >= 88);
    };

    // 4. Pista interactiva de SFX (cortes, textos y SFX libres del creador)
    const textSfxId = value(state.current, 'textSfx') || 'none';
    const globalClipSfxId = value(state.current, 'clipSfx') || 'auto';
    const customSfxList = Array.isArray(row.cfg?.customSfx) ? row.cfg.customSfx : [];
    {
      const sfxRowEl = document.createElement('div');
      sfxRowEl.className = 'layer-track-row';
      const sfxLbl = document.createElement('div');
      sfxLbl.className = 'layer-track-label';
      sfxLbl.textContent = '⚡ SFX';
      const sfxLane = document.createElement('div');
      sfxLane.className = 'layer-sfx-lane';
      sfxLane.title = 'Doble clic para agregar un sonido SFX en ese instante';
      sfxLane.ondblclick = ev => {
        if (ev.target !== sfxLane) return;
        const rect = sfxLane.getBoundingClientRect();
        const tClick = Math.round(clamp((ev.clientX - rect.left) / Math.max(1, rect.width), 0, 0.98) * totalDur * 10) / 10;
        addCustomSfxAt(tClick);
      };

      if (textSfxId !== 'none') {
        const textMarkers = [];
        if (!row.cfg?.textSfxHookOff && (row.hook || '').trim()) textMarkers.push({ kind: 'hook', t: hookT.start, lbl: '🔥' });
        if (!row.cfg?.textSfxRevealOff && (row.reveal || '').trim()) textMarkers.push({ kind: 'reveal', t: revT.start, lbl: '💬' });
        textMarkers.forEach(mk => {
          const pill = document.createElement('button');
          pill.type = 'button';
          pill.className = 'sfx-marker-pill is-text-sfx';
          positionSfxPill(pill, mk.t);
          pill.textContent = `${mk.lbl} ${textSfxId}`;
          pill.title = `SFX de texto (${textSfxId}) en ${mk.t.toFixed(1)}s — Arrastra para mover, clic para editar, ✕ para quitar`;
          const sfxDel = document.createElement('span');
          sfxDel.className = 'sfx-del-btn';
          sfxDel.textContent = '✕';
          sfxDel.title = 'Eliminar este sonido SFX';
          sfxDel.addEventListener('pointerdown', e => e.stopPropagation());
          sfxDel.onclick = e => {
            e.stopPropagation();
            row.cfg ??= {};
            if (mk.kind === 'hook') row.cfg.textSfxHookOff = true;
            else row.cfg.textSfxRevealOff = true;
            renderLayersTimeline();
            drawCurrent(clamp(state.scrubT, 0, totalDur));
            changed();
            toast('SFX de texto eliminado');
          };
          pill.append(sfxDel);
          const promoteTextSfx = (atTime) => {
            row.cfg ??= {};
            if (mk.kind === 'hook') row.cfg.textSfxHookOff = true;
            else row.cfg.textSfxRevealOff = true;
            row.cfg.customSfx ??= [];
            const item = { id: `sfx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, preset: textSfxId, time: atTime };
            row.cfg.customSfx.push(item);
            return item;
          };
          pill.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            e.stopPropagation();
            const rect = sfxLane.getBoundingClientRect();
            if (!rect.width) return;
            const startX = e.clientX;
            let moved = false;
            let currentT = mk.t;
            const onMove = mv => {
              const dx = mv.clientX - startX;
              if (Math.abs(dx) > 3) moved = true;
              currentT = clamp(Math.round((mk.t + (dx / rect.width) * totalDur) * 10) / 10, 0, totalDur - 0.1);
              positionSfxPill(pill, currentT);
            };
            const onUp = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              if (moved) {
                const item = promoteTextSfx(currentT);
                state.selectedTimelineLayer = `sfx:${item.id}`;
                renderLayersTimeline();
                changed();
              }
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          });
          pill.onclick = () => {
            if (SFX) SFX.preview(textSfxId, value(state.current, 'transition'), Number(value(state.current, 'sfxVolume') ?? 0.75) * 0.85);
            const item = promoteTextSfx(mk.t);
            state.selectedTimelineLayer = `sfx:${item.id}`;
            renderLayersTimeline();
            drawCurrent(clamp(mk.t, 0, totalDur));
            changed();
          };
          sfxLane.append(pill);
        });
      }

      cutTimestamps.forEach(cut => {
        const sfxId = cut.clip.sfx || globalClipSfxId;
        const txId = cut.clip.transition || value(state.current, 'clipTransition') || 'crossfade';
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'sfx-marker-pill';
        positionSfxPill(pill, cut.t);
        pill.textContent = `⚡${cut.idx} ${sfxId === 'none' ? 'silencio' : sfxId}`;
        pill.title = `Corte #${cut.idx} (${cut.t.toFixed(1)}s) · ${txId} / ${sfxId} — Clic para editar y probar`;
        if (sfxId !== 'none') {
          const cutDel = document.createElement('span');
          cutDel.className = 'sfx-del-btn';
          cutDel.textContent = '✕';
          cutDel.title = 'Silenciar SFX de este corte';
          cutDel.addEventListener('pointerdown', e => e.stopPropagation());
          cutDel.onclick = e => {
            e.stopPropagation();
            cut.clip.sfx = 'none';
            renderLayersTimeline();
            changed();
            toast(`SFX del corte #${cut.idx} silenciado`);
          };
          pill.append(cutDel);
        }
        pill.onclick = () => {
          openCutTxPopover(cut.idx);
          if (SFX && sfxId !== 'none') SFX.preview(sfxId, txId, Number(value(state.current, 'sfxVolume') ?? 0.75));
          drawCurrent(clamp(cut.t, 0, totalDur));
        };
        sfxLane.append(pill);
      });

      customSfxList.forEach(sfxItem => {
        const pill = document.createElement('button');
        pill.type = 'button';
        const sfxKey = `sfx:${sfxItem.id}`;
        pill.className = `sfx-marker-pill is-custom-sfx${state.selectedTimelineLayer === sfxKey ? ' active' : ''}`;
        positionSfxPill(pill, Number(sfxItem.time) || 0);
        pill.textContent = `🔊 ${sfxItem.preset || 'whoosh'}`;
        pill.title = `SFX libre (${sfxItem.preset}) en ${(Number(sfxItem.time) || 0).toFixed(1)}s — Arrastra para mover, clic para editar`;
        const sfxDel = document.createElement('span');
        sfxDel.className = 'sfx-del-btn';
        sfxDel.textContent = '✕';
        sfxDel.title = 'Eliminar este sonido SFX';
        sfxDel.addEventListener('pointerdown', e => e.stopPropagation());
        sfxDel.onclick = e => {
          e.stopPropagation();
          deleteTimelineItem(sfxKey);
        };
        pill.append(sfxDel);
        pill.addEventListener('pointerdown', e => {
          if (e.button !== 0) return;
          e.stopPropagation();
          const rect = sfxLane.getBoundingClientRect();
          if (!rect.width) return;
          const startX = e.clientX;
          const origT = Number(sfxItem.time) || 0;
          let moved = false;
          const onMove = mv => {
            const dx = mv.clientX - startX;
            if (Math.abs(dx) > 3) moved = true;
            const nt = clamp(Math.round((origT + (dx / rect.width) * totalDur) * 10) / 10, 0, totalDur - 0.1);
            sfxItem.time = nt;
            positionSfxPill(pill, nt);
            if (state.selectedTimelineLayer === sfxKey && $('tlLayerStart')) {
              $('tlLayerStart').value = String(nt);
              if ($('tlLayerStartVal')) $('tlLayerStartVal').textContent = `${nt.toFixed(1)}s`;
            }
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (moved) {
              state.selectedTimelineLayer = sfxKey;
              renderLayersTimeline();
              changed();
            }
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
        pill.onclick = () => {
          state.selectedTimelineLayer = sfxKey;
          if (SFX) SFX.preview(sfxItem.preset || 'whoosh', 'pop', Number(value(state.current, 'sfxVolume') ?? 0.75));
          renderLayersTimeline();
          drawCurrent(clamp(Number(sfxItem.time) || 0, 0, totalDur));
        };
        sfxLane.append(pill);
      });

      sfxRowEl.append(sfxLbl, sfxLane);
      bodyWrap.append(sfxRowEl);
    }

    // 5. Pistas de música, voz en off y subtítulos
    window.StudioAudio?.renderRows(bodyWrap, totalDur);

    // 6. Cabezal (Playhead) unificado
    const phOverlay = document.createElement('div');
    phOverlay.className = 'tl-playhead-overlay';
    const phLine = document.createElement('div');
    phLine.id = 'tlPlayheadLine';
    phLine.className = 'tl-playhead-line';
    const phHead = document.createElement('div');
    phHead.className = 'tl-playhead-head';
    phLine.append(phHead);
    phOverlay.append(phLine);
    bodyWrap.append(phOverlay);

    stage.append(bodyWrap);
    container.append(stage);
    if (zoom <= 1) {
      container.scrollLeft = 0;
    } else if (prevScrollLeft > 0) {
      container.scrollLeft = prevScrollLeft;
    }
    container.classList.toggle('is-pannable', zoom > 1 || container.scrollWidth > container.clientWidth + 2);
    updateTimelinePlayhead(state.scrubT, totalDur);
    renderLayerInspector();
  }

  function renderLayerInspector() {
    const panel = $('layerInspectorPanel');
    if (!panel) return;
    const key = state.selectedTimelineLayer;
    const row = state.rows[state.current];
    if (!key || !row) {
      panel.hidden = true;
      return;
    }

    const totalDur = Math.max(3, effectiveReelDuration(state.current));
    const isKs = key.startsWith('ks:');
    const ksBlk = isKs ? (row.cfg?.ksElements || []).find(x => `ks:${x.id}` === key) : null;
    const isExtra = key.startsWith('extra:');
    const isTemplate = key.startsWith('template:');
    const isEmoji = key.startsWith('emoji:');
    const isSfx = key.startsWith('sfx:');
    const isDynamicFx = key.startsWith('dynamicfx:');
    const extraBlk = isExtra ? (row.cfg?.extraTexts || []).find(x => `extra:${x.id}` === key) : null;
    const templateBlk = isTemplate ? (row.cfg?.templateSegments || []).find(x => `template:${x.id}` === key) : null;
    const emojiBlk = isEmoji ? (row.cfg?.stickers || []).find(x => `emoji:${x.id}` === key) : null;
    const sfxBlk = isSfx ? (row.cfg?.customSfx || []).find(x => `sfx:${x.id}` === key) : null;
    const dynamicFxBlk = isDynamicFx ? (row.cfg?.dynamicFx || []).find(x => `dynamicfx:${x.id}` === key) : null;
    const beatBlk = key.startsWith('beat:') ? window.StudioItems.beats(state.current).find(x => `beat:${x.id}` === key) : null;
    const audioSel = window.StudioAudio?.parseKey(key) || null;
    const isSub = key.startsWith('sub:');
    const subBlk = isSub ? window.StudioAudio?.findSubtitle?.(key) : null;
    const isBeat = Boolean(beatBlk);
    const isAudio = Boolean(audioSel);
    $('layerInspSrcWrap').hidden = !isAudio;
    window.VoiceEdit?.refreshInspector?.(audioSel);

    if ((isKs && !ksBlk) || (key.startsWith('beat:') && !beatBlk) || (key.startsWith('audio:') && !audioSel) || (isSub && !subBlk) || (isExtra && !extraBlk) || (isTemplate && !templateBlk) || (isEmoji && !emojiBlk) || (isSfx && !sfxBlk) || (isDynamicFx && !dynamicFxBlk)) {
      state.selectedTimelineLayer = null;
      panel.hidden = true;
      return;
    }

    const titles = {
      hook: '🔥 Editando Gancho #1 (estilo propio)',
      reveal: '💬 Editando Revelación #1 (estilo propio)',
      badge: '🏷 Editando Etiqueta superior',
      watermark: '@ Editando Marca de agua',
      logo: '🖼 Editando Logo cliente'
    };
    if (isKs) {
      const ksKindLabel = { text: 'Texto KS+', button: 'Botón KS+', badge: 'Etiqueta KS+', brandBlock: 'Bloque Marca KS+', icon: 'Ícono KS+', iconRing: 'Ícono Neón KS+', glowline: 'Línea KS+', logo: 'Logo KS+', photo: 'Foto KS+', brush: 'Pincelada KS+', sparks: 'Chispas KS+', background: 'Fondo KS+' };
      $('layerInspTitle').textContent = `✦ Editando ${ksKindLabel[ksBlk.kind] || 'Elemento KS+'}`;
    } else if (isBeat) {
      $('layerInspTitle').textContent = `${beatBlk.emoji || '💬'} Editando Mensaje dinámico`;
    } else if (isAudio) {
      $('layerInspTitle').textContent = audioSel.kind === 'music' ? '🎵 Editando corte de música' : '🎙 Editando corte de voz en off';
    } else if (isExtra) {
      $('layerInspTitle').textContent = extraBlk.kind === 'hook' ? '🔥 Editando Gancho adicional' : '💬 Editando Revelación adicional';
    } else if (isTemplate) {
      $('layerInspTitle').textContent = '▧ Editando segmento de plantilla';
    } else if (isEmoji) {
      $('layerInspTitle').textContent = `${emojiBlk.emoji || '✨'} Editando Emoji animado`;
    } else if (isSfx) {
      $('layerInspTitle').textContent = `🔊 Editando Sonido SFX (${sfxBlk.preset || 'whoosh'})`;
    } else if (isDynamicFx) {
      $('layerInspTitle').textContent = `✨ Editando Motion Studio · ${dynamicFxBlk.preset || 'efecto'}`;
    } else if (isSub) {
      $('layerInspTitle').textContent = '💬 Editando Subtítulo';
    } else {
      $('layerInspTitle').textContent = titles[key] || `Editando ${key}`;
    }

    const isKsText = isKs && ['text', 'button', 'badge', 'brandBlock'].includes(ksBlk.kind);
    const isBaseLayer = ['hook', 'reveal', 'badge', 'watermark', 'logo'].includes(key);
    const isText = ['hook', 'reveal', 'badge', 'watermark'].includes(key) || isExtra || isBeat || isKsText || isDynamicFx || isSub;
    const isTimed = isBaseLayer || isExtra || isTemplate || isEmoji || isBeat || isAudio || isKs || isDynamicFx || isSub;
    const isStyledText = ['hook', 'reveal'].includes(key) || isExtra;
    const isVisual = isBaseLayer || isExtra || isEmoji || isBeat || isDynamicFx || (isKs && ksBlk.kind !== 'background');

    $('layerInspTextWrap').hidden = !isText || isDynamicFx;
    if ($('layerInspMotionFxWrap')) $('layerInspMotionFxWrap').hidden = !isDynamicFx;
    if ($('layerInspEmojiWrap')) $('layerInspEmojiWrap').hidden = !(isEmoji || isBeat);
    if ($('layerInspSfxWrap')) $('layerInspSfxWrap').hidden = !isSfx;
    if ($('layerInspAudioWrap')) $('layerInspAudioWrap').hidden = audioSel?.kind !== 'music';
    $('layerInspFontWrap').hidden = !(['hook', 'reveal', 'badge', 'watermark'].includes(key) || isExtra || isKsText);
    $('layerInspEffectWrap').hidden = !isStyledText;
    $('layerInspTxWrap').hidden = !(isStyledText || isTemplate || isEmoji || isKs);
    $('layerInspColorWrap').hidden = !(['hook', 'reveal', 'badge', 'watermark'].includes(key) || isExtra || (isKs && !['photo', 'logo'].includes(ksBlk.kind)));
    $('layerInspScaleWrap').hidden = !isVisual;
    $('layerInspStartWrap').hidden = !(isTimed || isSfx);
    $('layerInspDurWrap').hidden = !isTimed;
    $('layerInspResetTiming').hidden = !isBaseLayer;
    if ($('layerInspDeleteBtn')) $('layerInspDeleteBtn').hidden = !(isBaseLayer || isExtra || isTemplate || isEmoji || isSfx || isBeat || isAudio || isKs || isDynamicFx || isSub);

    if (isText) {
      $('tlLayerText').value = isSub
        ? (subBlk.text || '')
        : isKsText
          ? (getEditableText(key) || '')
          : isExtra || isBeat
            ? ((extraBlk || beatBlk).text || '')
            : isDynamicFx ? (dynamicFxBlk.title || dynamicFxBlk.value || '')
            : key === 'watermark' ? (state.handle || '') : (row[key] || '');
    }
    if (isEmoji && $('tlLayerEmoji')) {
      $('tlLayerEmoji').value = emojiBlk.emoji || '✨';
      if ($('tlLayerMotionPreset')) {
        const cat = window.MotionStickers?.CATALOG || [];
        $('tlLayerMotionPreset').hidden = false;
        $('tlLayerMotionPreset').innerHTML = `<option value="">Emoji libre</option>` + cat.map(c => `<option value="${c.id}">${c.label}</option>`).join('');
        $('tlLayerMotionPreset').value = emojiBlk.motionPreset || '';
      }
      fillSelect('tlLayerTransition', [
        { id: 'pop', label: 'Pop elástico' },
        { id: 'fade', label: 'Desvanecer suave' },
        { id: 'zoom', label: 'Zoom entrada/salida' },
        { id: 'slide-up', label: 'Deslizar desde abajo' },
        { id: 'bounce', label: 'Rebote dinámico' },
        { id: 'spin', label: 'Giro suave' }
      ], emojiBlk.transition || 'pop');
    }
    if (isBeat) {
      $('tlLayerEmoji').value = beatBlk.emoji || '';
      if ($('tlLayerMotionPreset')) $('tlLayerMotionPreset').hidden = true;
    }
    if ($('layerInspBeatStyleWrap')) $('layerInspBeatStyleWrap').hidden = !isBeat;
    if (isBeat && window.ReelDynamics?.ALL_STYLES) {
      const RD = window.ReelDynamics;
      $('tlBeatSkin').innerHTML = `<optgroup label="Fondos">${RD.SKINS.map(s => `<option value="${s.id}">${s.label}</option>`).join('')}</optgroup>`
        + `<optgroup label="Botones">${RD.BUTTONS.map(s => `<option value="${s.id}">${s.label}</option>`).join('')}</optgroup>`;
      $('tlBeatSkin').value = beatBlk.skin || (beatBlk.kind === 'cta' ? 'btn-solid' : 'pill');
      $('tlBeatBg').value = /^#[0-9a-f]{6}$/i.test(beatBlk.bg || '') ? beatBlk.bg : '#ffd84d';
      $('tlBeatPos').value = '';
      $('tlBeatAlign').value = beatBlk.align || 'center';
    }
    if (isSfx && $('tlLayerSfxSelect')) {
      fillSelect('tlLayerSfxSelect', P.transitionSounds || P.sfxPresets || [], sfxBlk.preset || 'whoosh');
    }
    if (isDynamicFx && $('tlMotionFxSelect')) {
      const cat = window.DynamicFX?.CATALOG || [];
      $('tlMotionFxSelect').innerHTML = cat.map(item => `<option value="${item.id}">${item.icon || '✨'} ${item.label || item.id}</option>`).join('');
      $('tlMotionFxSelect').value = dynamicFxBlk.preset || '';
      if ($('tlMotionTitle')) $('tlMotionTitle').value = dynamicFxBlk.title || '';
      if ($('tlMotionSubtitle')) $('tlMotionSubtitle').value = dynamicFxBlk.subtitle || '';
      if ($('tlMotionValue')) $('tlMotionValue').value = dynamicFxBlk.value || '';
      if ($('tlMotionBadge')) $('tlMotionBadge').value = dynamicFxBlk.badge || '';
    }
    syncTemplateSegmentEditor(isTemplate ? templateBlk : null, row);
    if (isTemplate) {
      fillSelect('tlLayerTransition', P.transitions, templateBlk.transition || 'crossfade');
    }
    if (isAudio) {
      $('tlLayerSrc').max = String(Math.max(0, Math.floor((audioSel.tr.media.duration || 0) - 0.3)));
      $('tlLayerSrc').value = String(audioSel.clip.srcIn);
      $('tlLayerSrcVal').textContent = `${audioSel.clip.srcIn.toFixed(1)}s`;
    }
    if (isAudio && $('audioFade')) {
      $('audioFade').checked = Boolean(state.audioFade);
    }

    if (isKs && ksBlk) {
      if (isKsText) {
        const ksFonts = [
          { id: 'titulo', label: 'KS+ Título (Montserrat ExtraBold)' },
          { id: 'destacado', label: 'KS+ Destacado (Bold Italic)' },
          { id: 'subtitulo', label: 'KS+ Subtítulo (Poppins Medium)' },
          { id: 'texto', label: 'KS+ Texto (DM Sans)' },
          { id: 'manuscrita', label: 'KS+ Manuscrita (Caveat)' }
        ];
        fillSelect('tlLayerFont', ksFonts, ksBlk.font || (ksBlk.kind === 'text' ? 'titulo' : 'subtitulo'));
      }
      fillSelect('tlLayerTransition', window.KSTemplates?.anims || [
        { id: 'pop', label: 'Pop' },
        { id: 'fade', label: 'Aparecer' },
        { id: 'slide-up', label: 'Subir' },
        { id: 'slide-left', label: 'Entrar de costado' },
        { id: 'zoom', label: 'Zoom' },
        { id: 'none', label: 'Sin animación' }
      ], ksBlk.anim || 'pop');
    }

    if (['hook', 'reveal', 'badge', 'watermark'].includes(key) || isExtra) {
      const isRev = isExtra ? extraBlk.kind === 'reveal' : key === 'reveal';
      const ownStyle = isExtra ? extraBlk : (key === 'hook' ? row.cfg?.hookStyle : key === 'reveal' ? row.cfg?.revealStyle : null);
      const curFont = ownStyle?.font || value(state.current, isRev ? 'bodyFont' : 'font');
      fillSelect('tlLayerFont', isRev ? P.bodyFonts : P.fonts, curFont);
    }
    if (isStyledText) {
      const ownStyle = isExtra ? extraBlk : (key === 'hook' ? row.cfg?.hookStyle : row.cfg?.revealStyle);
      fillSelect('tlLayerEffect', P.textEffects, ownStyle?.textEffect || value(state.current, 'textEffect'));
      fillSelect('tlLayerTransition', P.transitions, ownStyle?.transition || value(state.current, 'transition'));
    }

    if (isVisual) {
      const ov = row.cfg?.layoutOverrides?.[key] || {};
      const ownStyle = isBeat ? beatBlk : isExtra ? extraBlk : isEmoji ? emojiBlk : (key === 'hook' ? row.cfg?.hookStyle : key === 'reveal' ? row.cfg?.revealStyle : null);
      const tpl = P.templateById[value(state.current, 'style')] || P.templates[0];
      const fallbackColor = (key === 'reveal' || extraBlk?.kind === 'reveal') ? (tpl?.secondary || '#dcdcdc')
        : key === 'badge' ? (tpl?.accent || '#d8b26e')
        : (tpl?.fg || '#ffffff');
      const rawCol = (isKs ? ksBlk.color : null) || ownStyle?.color || ov.color || '';
      const col = /^#[0-9a-f]{6}$/i.test(rawCol) ? rawCol : (/^#[0-9a-f]{6}$/i.test(fallbackColor) ? fallbackColor : '#ffffff');
      $('tlLayerColor').value = col;
      const sc = Number((isKs ? ksBlk.scale : null) || ownStyle?.scale || ov.scale) || 1;
      $('tlLayerScale').value = String(sc);
      $('tlLayerScaleVal').textContent = `${sc.toFixed(2)}×`;
    }

    if (isTimed || isSfx) {
      let tStart = 0;
      let tDur = 2;
      if (isKs) {
        tStart = Number(ksBlk.start) || 0;
        tDur = Number(ksBlk.dur) > 0 ? Number(ksBlk.dur) : Math.max(0.5, totalDur - tStart);
      } else if (['hook', 'reveal', 'badge', 'watermark', 'logo'].includes(key)) {
        const timing = getLayerTiming(state.current, key);
        tStart = timing.start;
        tDur = timing.dur;
      } else if (isExtra) {
        tStart = Number(extraBlk.start) || 0;
        tDur = Number(extraBlk.duration) || 2.5;
      } else if (isTemplate) {
        tStart = Number(templateBlk.start) || 0;
        tDur = Number(templateBlk.duration) || 2.1;
      } else if (isEmoji) {
        tStart = Number(emojiBlk.start) || 0;
        tDur = Number(emojiBlk.duration) || 2;
      } else if (isSfx) {
        tStart = Number(sfxBlk.time) || 0;
        tDur = 0.5;
      } else if (isBeat) {
        tStart = Number(beatBlk.start) || 0;
        tDur = Number(beatBlk.dur) || 1.5;
      } else if (isDynamicFx) {
        tStart = Number(dynamicFxBlk.start) || 0;
        tDur = Number(dynamicFxBlk.duration) || 3;
      } else if (isSub) {
        tStart = Number(subBlk.start) || 0;
        tDur = Math.max(0.2, (Number(subBlk.end) || tStart + 0.5) - tStart);
      } else if (isAudio) {
        tStart = audioSel.clip.start;
        tDur = window.ReelAudioTimeline.clipDuration(audioSel.clip, totalDur, audioSel.tr.media.duration, audioSel.tr.loop);
      }
      $('tlLayerStart').max = String(Math.max(0.5, Number((totalDur - 0.2).toFixed(1))));
      $('tlLayerStart').value = String(Number(tStart.toFixed(1)));
      $('tlLayerStartVal').textContent = `${tStart.toFixed(1)}s`;

      $('tlLayerDuration').max = String(Math.max(1, Number(totalDur.toFixed(1))));
      $('tlLayerDuration').value = String(Number(tDur.toFixed(1)));
      $('tlLayerDurVal').textContent = `${tDur.toFixed(1)}s`;
    }

    panel.hidden = false;
  }

  function renderClipTrimmer() {
    const trimPanel = $('clipTrimmerPanel');
    const imgPanel = $('imageClipPanel');
    const clips = getClipsForRow(state.current);
    const clip = clips[state.selectedClipIdx];

    if (!clip) {
      trimPanel.hidden = true;
      imgPanel.hidden = true;
      return;
    }

    if (clip.type === 'image') {
      trimPanel.hidden = true;
      imgPanel.hidden = false;
      const im = state.images[clip.mediaIndex];
      const dur = Number(clip.duration) || 1.8;
      $('imageClipTitle').textContent = `🖼 Foto #${state.selectedClipIdx + 1}: ${im?.name || 'Imagen'}`;
      $('imageClipDuration').value = String(dur);
      $('imageClipDurVal').textContent = `${dur.toFixed(1)}s`;
      return;
    }

    // Clip de video: mostrar recortador estilo CapCut simple
    const vol = Number(clip.volume ?? 1);
    $('clipVolume').value = String(vol);
    $('clipVolumeVal').textContent = `${Math.round(vol * 100)}%`;
    if ($('clipMuteBtn')) {
      const isMuted = Boolean(clip.muted && clip.keepAudio !== true);
      $('clipMuteBtn').textContent = isMuted ? '🔊 Activar sonido' : '🔇 Silenciar este clip';
      $('clipMuteBtn').classList.toggle('is-on', isMuted);
    }
    const csp = clipSpeedOf(clip);
    if ($('clipSpeed')) {
      $('clipSpeed').value = String(csp);
      $('clipSpeedVal').textContent = `${Number(csp.toFixed(2))}×`;
      document.querySelectorAll('#clipSpeedPresets [data-cs]').forEach(b => b.classList.toggle('is-on', Math.abs(Number(b.dataset.cs) - csp) < 0.01));
    }
    imgPanel.hidden = true;
    trimPanel.hidden = false;
    const v = state.videos[clip.mediaIndex];
    const fullDur = Math.max(1, clipSourceDuration(clip));
    const start = clamp(Number(clip.trimStart) || 0, 0, Math.max(0, fullDur - 0.3));
    const end = clamp(Number(clip.trimEnd) > 0 ? Number(clip.trimEnd) : fullDur, start + 0.3, fullDur);
    state.trimPlayheadSec = clamp(state.trimPlayheadSec || start, start, end);

    $('trimClipTitle').textContent = `✂ Recortar / Dividir clip #${state.selectedClipIdx + 1}: ${v?.name || 'Video'}`;
    $('trimStartVal').textContent = `${start.toFixed(1)}s`;
    $('trimEndVal').textContent = `${end.toFixed(1)}s`;
    $('trimDurVal').textContent = `${(end - start).toFixed(1)}s`;

    const startPct = (start / fullDur) * 100;
    const endPct = (end / fullDur) * 100;
    const headPct = (state.trimPlayheadSec / fullDur) * 100;

    $('trimSelectedBar').style.left = `${startPct}%`;
    $('trimSelectedBar').style.width = `${Math.max(2, endPct - startPct)}%`;
    $('trimHandleStart').style.left = `${startPct}%`;
    $('trimHandleEnd').style.left = `${endPct}%`;
    $('trimPlayhead').style.left = `${headPct}%`;
    renderTrimFilmstrip(v, fullDur);
  }

  // Miniaturas de fotogramas dentro de la barra de recorte para ver exactamente dónde cortar
  let trimFilmstripToken = 0;
  function renderTrimFilmstrip(vEntry, fullDur) {
    const strip = $('trimFilmstrip');
    if (!strip || !vEntry?.url) return;
    if (strip.dataset.src === vEntry.url && strip.childElementCount > 0) return;
    strip.dataset.src = vEntry.url;
    strip.replaceChildren();
    if (Array.isArray(vEntry._filmstripFrames) && vEntry._filmstripFrames.length) {
      vEntry._filmstripFrames.forEach(src => {
        const im = document.createElement('img');
        im.src = src;
        im.alt = '';
        strip.append(im);
      });
      return;
    }
    const token = ++trimFilmstripToken;
    const count = Math.min(18, Math.max(8, Math.round(fullDur * 1.2)));
    const probe = document.createElement('video');
    probe.muted = true;
    probe.playsInline = true;
    probe.preload = 'auto';
    if (/^https?:/i.test(String(vEntry.url))) probe.crossOrigin = 'anonymous';
    const canvasThumb = document.createElement('canvas');
    const cctx = canvasThumb.getContext('2d');
    const frames = [];
    let idx = 0;
    const cleanup = () => {
      probe.onloadedmetadata = probe.onseeked = probe.onerror = null;
      try { probe.removeAttribute('src'); probe.load(); } catch (_) {}
    };
    const grabNext = () => {
      if (token !== trimFilmstripToken || !strip.isConnected || idx >= count) {
        if (token === trimFilmstripToken && frames.length) vEntry._filmstripFrames = frames;
        cleanup();
        return;
      }
      const targetT = Math.min(Math.max(0.05, (fullDur * (idx + 0.5)) / count), Math.max(0.05, fullDur - 0.05));
      try { probe.currentTime = targetT; } catch (_) { idx++; grabNext(); }
    };
    probe.onloadedmetadata = () => {
      if (token !== trimFilmstripToken) { cleanup(); return; }
      const th = 54;
      const ratio = probe.videoWidth && probe.videoHeight ? (probe.videoWidth / probe.videoHeight) : (9 / 16);
      canvasThumb.height = th;
      canvasThumb.width = Math.max(24, Math.min(96, Math.round(th * ratio)));
      grabNext();
    };
    probe.onseeked = () => {
      if (token !== trimFilmstripToken) { cleanup(); return; }
      try {
        cctx.drawImage(probe, 0, 0, canvasThumb.width, canvasThumb.height);
        const url = canvasThumb.toDataURL('image/jpeg', 0.62);
        frames.push(url);
        const im = document.createElement('img');
        im.src = url;
        im.alt = '';
        strip.append(im);
      } catch (_) {}
      idx++;
      grabNext();
    };
    probe.onerror = cleanup;
    probe.src = vEntry.url;
  }

  function moveClip(idx, delta) {
    const clips = ensureRowClips(state.current);
    const target = idx + delta;
    if (target < 0 || target >= clips.length) return;
    const [item] = clips.splice(idx, 1);
    clips.splice(target, 0, item);
    state.selectedClipIdx = target;
    syncControls();
    renderList();
    drawCurrent(0);
    changed();
  }

  function duplicateClip(idx) {
    const clips = ensureRowClips(state.current);
    const src = clips[idx];
    if (!src) return;
    clips.splice(idx + 1, 0, { ...src });
    state.selectedClipIdx = idx + 1;
    syncControls();
    renderList();
    drawCurrent(0);
    changed();
    toast('Clip duplicado en la línea de tiempo');
  }

  function removeClip(idx) {
    const clips = ensureRowClips(state.current);
    if (!clips[idx]) return;
    clips.splice(idx, 1);
    if (!clips.length) {
      delete state.rows[state.current].clips;
    }
    state.selectedClipIdx = Math.max(0, Math.min(state.selectedClipIdx, clips.length - 1));
    syncControls();
    renderList();
    drawCurrent(0);
    changed();
  }

  function splitSelectedClip() {
    const clips = ensureRowClips(state.current);
    const clip = clips[state.selectedClipIdx];
    if (!clip || clip.type !== 'video') {
      toast('Selecciona un clip de video para dividirlo');
      return;
    }
    const fullDur = clipSourceDuration(clip);
    const start = clamp(Number(clip.trimStart) || 0, 0, Math.max(0, fullDur - 0.6));
    const end = clamp(Number(clip.trimEnd) > 0 ? Number(clip.trimEnd) : fullDur, start + 0.6, fullDur);
    if (end - start < 0.7) {
      toast('El clip es demasiado corto para dividirlo');
      return;
    }
    let splitAt = state.trimPlayheadSec;
    if (splitAt <= start + 0.3 || splitAt >= end - 0.3) {
      splitAt = (start + end) / 2;
    }
    splitAt = Number(splitAt.toFixed(2));
    const leftClip = { ...clip, trimStart: start, trimEnd: splitAt };
    const rightClip = { ...clip, trimStart: splitAt, trimEnd: end };
    clips.splice(state.selectedClipIdx, 1, leftClip, rightClip);
    state.selectedClipIdx = state.selectedClipIdx + 1;
    state.trimPlayheadSec = splitAt;
    syncControls();
    renderList();
    drawCurrent(state.scrubT);
    changed();
    toast(`✂ Video dividido en ${splitAt.toFixed(1)}s (2 clips con transición)`);
  }

  /* Drawing & Preview Playback */
  function updateTimeUI(t) {
    const dur = effectiveReelDuration(state.current);
    const clampedT = clamp(t, 0, dur);
    $('scrubber').value = String(clampedT / Math.max(0.1, dur));
    $('timeLabel').textContent = `${clampedT.toFixed(1)}s / ${dur.toFixed(1)}s`;
    const revealStart = state.rows.length ? getLayerTiming(state.current, 'reveal').start : Math.max(0.85, dur * 0.34);
    const curRowPhase = state.rows[state.current];
    if (isCarouselRow(curRowPhase)) {
      const carSlides = getCarouselSlides(curRowPhase);
      const sIdx = carSlides.findIndex(s => clampedT >= Number(s.start) && clampedT < Number(s.end));
      const shown = sIdx >= 0 ? sIdx + 1 : (carSlides.length && clampedT >= Number(carSlides[carSlides.length - 1].end) ? carSlides.length : 1);
      $('phaseLabel').textContent = carSlides.length ? `LÁMINA ${shown}/${carSlides.length}` : 'CARRUSEL';
    } else {
      $('phaseLabel').textContent = !state.rows.length
        ? 'EN VIVO'
        : clampedT < revealStart ? 'GANCHO' : 'REVELACIÓN';
    }
    updateTimelinePlayhead(clampedT, dur);
  }

  function drawCurrent(t = 0, renderOpts = {}) {
    // Mientras se graba un reel, solo la grabación puede dibujar en el lienzo:
    // si no, una subida nueva o un clic en la vista previa se colaría en el video.
    if (state.exporting && !renderOpts.exporting) return;
    state.scrubT = t;
    const row = state.rows[state.current] || null;
    const isStaticCar = isCarouselRow(row);
    const o = state.rows.length
      ? options(state.current)
      : { ...state.base, handle: state.handle, watermarkSize: state.watermarkSize };

    // Al medir capas no se tocan los reproductores (buscar/pausar videos de otro reel dejaba la vista previa rota)
    const mediaState = state.rows.length && !renderOpts.measuring ? buildMediaStateFor(state.current, t, renderOpts) : video;
    const hitBoxes = {};

    // Sonido dinámico al aparecer gancho o revelación/cartel (respetando tiempos de la línea de tiempo)
    if (!isStaticCar && (state.playing || renderOpts.exporting) && SFX && o.textSfx && o.textSfx !== 'none' && row) {
      const hookStart = getLayerTiming(state.current, 'hook').start;
      const revealStart = getLayerTiming(state.current, 'reveal').start;
      const phase = t < Math.max(0.02, hookStart) ? '' : t < revealStart ? 'hook' : 'reveal';
      const phaseMuted = (phase === 'hook' && row.cfg?.textSfxHookOff) || (phase === 'reveal' && row.cfg?.textSfxRevealOff);
      if (phase && !phaseMuted && phase !== state.lastTextSfxPhase) {
        state.lastTextSfxPhase = phase;
        const vol = clamp(Number(o.sfxVolume ?? 0.75), 0, 1);
        if (renderOpts.exporting && audioGraph?.ac && audioGraph?.sfxExportGain) {
          SFX.playOnContext(audioGraph.ac, audioGraph.sfxExportGain, o.textSfx, o.transition, vol * 0.85);
        } else if (state.playing) {
          SFX.preview(o.textSfx, o.transition, vol * 0.85);
        }
      }
    }

    // Disparar SFX libres colocados por el creador en la línea de tiempo
    if (!isStaticCar && (state.playing || renderOpts.exporting) && SFX && Array.isArray(row?.cfg?.customSfx) && row.cfg.customSfx.length) {
      state.firedCustomSfxIds ||= new Set();
      if (t < 0.05) state.firedCustomSfxIds.clear();
      const vol = clamp(Number(o.sfxVolume ?? 0.75), 0, 1);
      row.cfg.customSfx.forEach(sfxItem => {
        const sTime = Number(sfxItem.time) || 0;
        if (t >= sTime && t < sTime + 0.35 && !state.firedCustomSfxIds.has(sfxItem.id)) {
          state.firedCustomSfxIds.add(sfxItem.id);
          const preset = sfxItem.preset || 'whoosh';
          if (renderOpts.exporting && audioGraph?.ac && audioGraph?.sfxExportGain) {
            SFX.playOnContext(audioGraph.ac, audioGraph.sfxExportGain, preset, 'pop', vol);
          } else if (state.playing) {
            SFX.preview(preset, 'pop', vol);
          }
        }
      });
    }

    // 🖼 Lámina de feed (plantilla del sector «Feed 4:5» con el formato en Feed): se dibuja en la franja 4:5 y sus
    // textos se mueven, agrandan y editan acá mismo como las capas de un reel (feed-editor.js)
    if (row && window.FeedEditor?.active?.(row, renderOpts)) {
      ctx.setTransform(canvas.width / R.W, 0, 0, canvas.height / R.H, 0, 0);
      let media = null;
      try { media = window.KSLayer?.mediaFor?.(row, t) || null; } catch (_) {}
      try { window.FeedEditor.draw(ctx, row, t, hitBoxes, renderOpts, media); } catch (err) { console.warn('[FeedEditor]', err); }
      // Logo, textos extra y formas de Diseños KS encima de la lámina
      try { window.KSLayer?.draw(ctx, row, t, hitBoxes, renderOpts); } catch (err) { console.warn('[KSLayer]', err); }
      window.KSLayer?.mask(ctx, renderOpts);
      if (!renderOpts.exporting && !state.playing) R.drawOverlay(ctx, hitBoxes, state.selectedElement, state.hoveredElement, state.snapX, state.snapY);
      if (!renderOpts.still) window.StudioAudio?.sync(t, renderOpts); // la lámina de feed también lleva su voz
      if (!renderOpts.exporting && !renderOpts.measuring) { state.lastHitBoxes = hitBoxes; updateTimeUI(t); }
      return hitBoxes;
    }

    // 🎬 Director (reel-director.js): video a pantalla completa y UN texto a la vez; sin capas de plantilla,
    // stickers ni modelos 3D encima (eran los que encimaban los mensajes).
    // Se arma solo en cuanto se ve el reel (antes solo al exportar: la vista previa mostraba la plantilla encimada)
    // Ya no arma el reel por su cuenta: le pasa los reels con guion sin armar a la AI Video Factory
    // (cola + control de calidad), así hay un solo constructor y no dos pisándose.
    // Solo si el usuario lo pidió EN ESTA SESIÓN (al recargar no arranca solo a generar).
    // Los reels "solo fotos limpias" (cleanPhotosOnly) nunca disparan Director automático.
    if (row && !isStaticCar && !row.cfg?.cleanPhotosOnly && state.directorMode === true && window.__reelsDirectorArmed === true && window.ReelDirector && !window.ReelDirector.isOn(row) && !row.__dirTried && !state.exporting && !state._batchRunning) {
      row.__dirTried = true;
      window.__reelsFactory?.produceRows?.().catch(() => {});
    }
    const director = Boolean(window.ReelDirector?.isOn(row));
    if (director) {
      // Las piezas del Director viven en las capas del editor (cfg.beats / dynamicFx / stickers / extraTexts):
      // se dibujan con sus cajas de selección, así se pueden mover y editar como cualquier otra.
      const oClean = { ...o, shade: Number(row.cfg.directorShade ?? 0.12), colorGrade: 'none', bgEffect: 'none', sceneTransition: 'none' };
      R.draw(ctx, row, state.current, t, oClean, mediaState, {
        pixelWidth: renderOpts.pixelWidth || 1080,
        pixelHeight: renderOpts.pixelHeight || 1920,
        showSafeZones: renderOpts.exporting ? false : state.safeZones,
        exporting: Boolean(renderOpts.exporting),
        interactive: false,
        ksActive: true,
        outHitBoxes: hitBoxes,
        onAfterMedia: (c, hb) => {
          try { adaptMotionToFrame(c, row, t); } catch (err) { console.warn('[Motion adapt]', err); }
          try { window.KSLayer?.drawBackdrop?.(c, row, t, hb, renderOpts); } catch (err) { console.warn('[KSLayer backdrop]', err); }
        },
        onDrawKsForeground: c => { try { window.ReelDirector.draw(c, row, t, R.W, R.H, { accent: o.accent, handle: state.handle, hitBoxes: renderOpts.exporting ? null : hitBoxes }); } catch (err) { console.warn('[Director]', err); } }
      });
      const isEditorialReel = Boolean(row?.directorPlan?.editorialMode);
      if (isStaticCar) {
        // Carrusel estático para feed: solo imágenes + placas, sin efectos ni stickers animados.
      } else if (!isEditorialReel) {
        (row.cfg.dynamicFx || []).forEach(fx => {
          try { const box = window.DynamicFX?.draw(ctx, fx, t, R.W, R.H, o.accent || '#ffd84d'); if (box && fx.id) hitBoxes[`dynamicfx:${fx.id}`] = box; } catch (err) { console.warn('[DynamicFX]', err); }
        });
        (row.cfg.stickers || []).forEach((stk, sIdx) => {
          const box = window.MotionStickers?.drawSticker?.(ctx, stk, t, R.W, R.H, sIdx, o.accent || '#ffd84d');
          if (box && stk.id) hitBoxes[`emoji:${stk.id}`] = box;
        });
      } else {
        // En estilo Editorial Carrusel solo dibujar piezas manuales o Motion 3D editoriales programados en ventanas libres
        (row.cfg.dynamicFx || []).filter(fx => fx && ((!fx.auto && !fx.autoDirector) || fx.editorialMotion === true || fx.autoFollowPopup === true || fx.keepInEditorial === true)).forEach(fx => {
          try { const box = window.DynamicFX?.draw(ctx, fx, t, R.W, R.H, o.accent || '#ffd84d'); if (box && fx.id) hitBoxes[`dynamicfx:${fx.id}`] = box; } catch (err) { console.warn('[DynamicFX]', err); }
        });
        (row.cfg.stickers || []).filter(stk => stk && !stk.auto && !stk.autoDirector).forEach((stk, sIdx) => {
          const box = window.MotionStickers?.drawSticker?.(ctx, stk, t, R.W, R.H, sIdx, o.accent || '#ffd84d');
          if (box && stk.id) hitBoxes[`emoji:${stk.id}`] = box;
        });
      }
      // Capas KS (textos, botones, formas) también en los reels del Director: antes no se dibujaban nunca
      try { window.KSLayer?.draw(ctx, row, t, hitBoxes, renderOpts); } catch (err) { console.warn('[KSLayer]', err); }
      const avoidBoxesD = Object.entries(hitBoxes)
        .filter(([k]) => k.startsWith('dynamicfx:') || k.startsWith('beat:'))
        .map(([, b]) => b);
      const subOvD = row?.cfg?.layoutOverrides?.subtitle || {};
      const subCueD = window.StudioAudio?.cueDetailAt?.(t) || window.StudioAudio?.cueAt(t);
      const subBoxD = isEditorialReel && !row?.cfg?.forceKaraokeSubs
        ? null
        : window.ReelSubtitles.draw(ctx, subCueD, {
            W: R.W, H: R.H, dx: Number(subOvD.dx) || 0, dy: Number(subOvD.dy) || 0,
            scale: Number(subOvD.scale) || 1, color: subOvD.color || '#ffffff',
            accent: o.accent || '#ffd84d', highlight: row?.highlight || '',
            styleId: row?.cfg?.subtitleStyle || 'editorial-clean', avoidBoxes: avoidBoxesD
          });
      if (subBoxD) hitBoxes.subtitle = subBoxD;
      if (!renderOpts.exporting && !state.playing) R.drawOverlay(ctx, hitBoxes, state.selectedElement, state.hoveredElement, state.snapX, state.snapY);
      if (!renderOpts.still && !isStaticCar) window.StudioAudio?.sync(t, renderOpts);
      if (!renderOpts.exporting && !renderOpts.measuring) { state.lastHitBoxes = hitBoxes; updateTimeUI(t); syncCarouselPreviewButtons(); }
      if (!renderOpts.measuring && !renderOpts.exporting && !isStaticCar) scheduleLayoutOrganize();
      return hitBoxes;
    }

    const ksActive = Boolean(row?.cfg?.cleanPhotosOnly || row?.cfg?.motionIntegration === 'motion-primary' || (row?.cfg?.ksElements?.length && !row?.cfg?.ksOverlayOnly));
    R.draw(ctx, row, state.current, t, o, mediaState, {
      pixelWidth: renderOpts.pixelWidth || 1080,
      pixelHeight: renderOpts.pixelHeight || 1920,
      showSafeZones: renderOpts.exporting ? false : state.safeZones,
      exporting: Boolean(renderOpts.exporting),
      interactive: false,
      ksActive,
      outHitBoxes: hitBoxes,
      onAfterMedia: (c, hb) => {
        try { adaptMotionToFrame(c, row, t); } catch (err) { console.warn('[Motion adapt]', err); }
        try { window.KSLayer?.drawBackdrop?.(c, row, t, hb, renderOpts); } catch (err) { console.warn('[KSLayer backdrop]', err); }
      },
      onDrawKsForeground: (c, hb) => {
        try { window.KSLayer?.draw(c, row, t, hb, renderOpts); } catch (err) { console.warn('[KSLayer]', err); }
      }
    });
    if (row && window.DynamicFX?.draw && Array.isArray(row.cfg?.dynamicFx)) {
      row.cfg.dynamicFx.forEach(fx => {
        try {
          const box = window.DynamicFX.draw(ctx, fx, t, R.W, R.H, o.accent || '#ffd84d');
          if (box && fx.id) hitBoxes[`dynamicfx:${fx.id}`] = box;
        } catch (err) { console.warn('[DynamicFX]', err); }
      });
    }
    const allStickers = [
      ...(Array.isArray(row?.cfg?.stickers) ? row.cfg.stickers : []),
      ...(row?.cfg?.sticker?.emoji ? [row.cfg.sticker] : [])
    ];
    allStickers.forEach((stk, sIdx) => {
      if (window.MotionStickers?.drawSticker) {
        const box = window.MotionStickers.drawSticker(ctx, stk, t, R.W, R.H, sIdx, o.accent || '#ffd84d');
        if (box && stk.id) hitBoxes[`emoji:${stk.id}`] = box;
        return;
      }
      if (!stk?.emoji) return;
      const sStart = Number(stk.start) || 0;
      const sDur = Math.max(0.2, Number(stk.duration) || 2);
      const sEnd = sStart + sDur;
      if (t < sStart || t >= sEnd) return;
      const inP = clamp((t - sStart) / 0.22, 0, 1);
      const outP = clamp((sEnd - t) / 0.2, 0, 1);
      const alpha = Math.min(inP, outP);
      const tx = stk.transition || 'pop';
      let sc = clamp(Number(stk.scale) || 1, 0.4, 2.5);
      let dx = 0;
      let dy = 0;
      let rot = 0;
      if (tx === 'pop') sc *= inP < 1 ? (0.4 + 0.72 * Math.sin(inP * Math.PI * 0.7)) : (outP < 1 ? 0.6 + 0.4 * outP : 1);
      else if (tx === 'zoom') sc *= Math.min(0.4 + 0.6 * inP, 0.4 + 0.6 * outP);
      else if (tx === 'slide-up') dy = (1 - inP) * R.H * 0.06 - (1 - outP) * R.H * 0.04;
      else if (tx === 'bounce') dy = -Math.abs(Math.sin(inP * Math.PI * 2)) * R.H * 0.025 * (1 - inP);
      else if (tx === 'spin') { rot = (1 - inP) * Math.PI * 0.75 - (1 - outP) * Math.PI * 0.5; sc *= Math.min(inP, outP); }

      const px = R.W * (Number.isFinite(Number(stk.x)) ? Number(stk.x) : 0.5) + (Number(stk.dx) || 0);
      const py = R.H * (Number.isFinite(Number(stk.y)) ? Number(stk.y) : (0.26 + (sIdx % 3) * 0.1)) + (Number(stk.dy) || 0);
      if (stk.id) {
        const half = R.H * 0.095 * (Number(stk.scale) || 1) * 0.62;
        hitBoxes[`emoji:${stk.id}`] = { x: px - half, y: py - half, w: half * 2, h: half * 2 };
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(px + dx, py + dy);
      if (rot) ctx.rotate(rot);
      ctx.scale(sc, sc);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${Math.round(R.H * 0.095)}px system-ui, sans-serif`;
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = R.H * 0.012;
      ctx.fillText(stk.emoji, 0, 0);
      ctx.restore();
    });
    // Diseños KS (ks-layer.js) agregados encima del reel estándar: van DESPUÉS de los widgets Motion y stickers,
    // si no quedaban tapados ("se agregan pero no se ven")
    if (!ksActive) {
      try { window.KSLayer?.draw(ctx, row, t, hitBoxes, renderOpts); } catch (err) { console.warn('[KSLayer]', err); }
    }
    const subOv = row?.cfg?.layoutOverrides?.subtitle || {};
    const avoidBoxes = Object.entries(hitBoxes)
      .filter(([k]) => k.startsWith('dynamicfx:') || k.startsWith('beat:'))
      .map(([, b]) => b);
    let subCue = window.StudioAudio?.cueDetailAt?.(t) || window.StudioAudio?.cueAt(t);
    // Mientras el avatar habla mandan SUS subtítulos (antes la voz en off los tapaba con otra frase sobre la cara)
    if (row?.avatarMode && row?.directorPlan?.subs && window.StudioAudio?.subtitlesOn?.() !== false) {
      const activeInfo = state.rows.length ? resolveTimelineAt(state.current, t) : null;
      if (activeInfo?.clip && isAvatarClip(activeInfo.clip)) {
        const clipSubs = row.directorPlan.subs[activeInfo.clip.mediaIndex];
        const srcT = (Number(activeInfo.clip.trimStart) || 0) + (activeInfo.clipLocalT || 0);
        const hitSub = Array.isArray(clipSubs) && clipSubs.find(x => srcT >= x.start && srcT < x.end + 0.12);
        if (hitSub?.text) subCue = { text: hitSub.text, enterP: 1, exitP: 1 };
      }
    }
    const subBox = row && window.ReelSubtitles.draw(ctx, subCue, {
      W: R.W, H: R.H, dx: Number(subOv.dx) || 0, dy: Number(subOv.dy) || 0,
      scale: Number(subOv.scale) || 1, color: subOv.color || '#ffffff',
      accent: o.accent || '#ffd84d', highlight: row?.highlight || '',
      styleId: row?.cfg?.subtitleStyle || 'editorial-clean', avoidBoxes
    });
    if (subBox) hitBoxes.subtitle = subBox;
    window.KSLayer?.mask(ctx, renderOpts);
    if (row && !renderOpts.exporting && !state.playing) {
      R.drawOverlay(ctx, hitBoxes, state.selectedElement, state.hoveredElement, state.snapX, state.snapY);
    }
    if (!renderOpts.still) window.StudioAudio?.sync(t, renderOpts);

    if (!renderOpts.exporting && !renderOpts.measuring) {
      state.lastHitBoxes = hitBoxes;
      updateTimeUI(t);
    }
    if (!renderOpts.measuring && !renderOpts.exporting) scheduleLayoutOrganize();
    return hitBoxes;
  }

  // ── Organizador de capas (layout-organizer.js): mide las cajas reales dibujando el reel en varios momentos y
  // reubica lo automático que quedó encimado. Corre solo cuando cambian las capas del reel (huella), no en cada cuadro.
  let layoutOrganizeTimer = 0;
  function scheduleLayoutOrganize() {
    const row = state.rows[state.current];
    if (!row?.cfg || !window.LayoutOrganizer || state.playing || state.exporting || layoutOrganizeTimer) return;
    if (row.cfg.layoutSig === window.LayoutOrganizer.signature(row)) return;
    layoutOrganizeTimer = setTimeout(() => { layoutOrganizeTimer = 0; organizeRowLayout(state.current); }, 120);
  }
  function organizeRowLayout(idx, { quiet = false } = {}) {
    const row = state.rows[idx];
    const LO = window.LayoutOrganizer;
    if (!row?.cfg || !LO || state.playing || state.exporting) return null;
    const prevIdx = state.current, prevT = state.scrubT || 0;
    let res = null;
    // La huella se guarda antes: si la medición falla no se reintenta en bucle
    row.cfg.layoutSig = LO.signature(row);
    try {
      state.current = idx;
      const total = effectiveReelDuration(idx) || 10;
      res = LO.organize(row, { W: R.W, H: R.H, total, avatar: rowHasAvatar(row), measure: t => drawCurrent(t, { still: true, measuring: true }) });
      row.cfg.layoutSig = LO.signature(row);
    } catch (err) {
      console.warn('[Organizador de capas]', err);
    } finally {
      state.current = prevIdx;
      drawCurrent(prevT); // la huella ya está guardada: este dibujo no vuelve a disparar el organizador
    }
    if (res && (res.moved || res.removed)) {
      renderLayersTimeline();
      changed();
      if (!quiet && idx === prevIdx) toast(`🧩 Capas ordenadas: ${res.moved} reubicada(s)${res.removed ? `, ${res.removed} quitada(s) por falta de lugar` : ''}`);
    }
    return res;
  }

  function cancelPlay() {
    state.playing = false;
    cancelAnimationFrame(state.raf);
    video.pause();
    pauseAllClipVideos();
    window.StudioAudio?.stop();
    $('play').disabled = false;
    $('play').textContent = '▶ Reproducir';
    $('play').classList.remove('is-playing');
    if ($('tlPlayBtn')) $('tlPlayBtn').textContent = '▶';
  }

  async function startPreview() {
    if (!state.rows.length || state.exporting) return;
    if (state.playing) {
      cancelPlay();
      drawCurrent(state.scrubT);
      return;
    }
    cancelPlay();
    state.selectedElement = null;
    syncQuickPreviewControls();
    state.playing = true;
    $('play').textContent = '❚❚ Pausar';
    $('play').classList.add('is-playing');
    if ($('tlPlayBtn')) $('tlPlayBtn').textContent = '❚❚';
    const isCarPreview = isCarouselRow(state.rows[state.current]);
    if (!isCarPreview) {
      await loadVideo(state.current);
      await window.StudioAudio?.prepare();
    } else {
      pauseAllClipVideos();
      video.pause();
      prevFrameReady = false;
    }
    if (!state.playing) return;

    const dur = effectiveReelDuration(state.current);
    const startOffset = state.scrubT >= dur - 0.15 ? 0 : state.scrubT;
    const startClock = performance.now() - startOffset * 1000;
    state.activeTimelineClipIdx = -1;
    state.lastSfxClipIdx = -1;

    if (!isCarPreview && (video.src || hasMultiClips(state.current) || window.StudioAudio?.hasAudio(state.current))) {
      ensureAudioGraph(true);
      setAudioMonitor(true);
    }

    if (!isCarPreview && !state.rows[state.current]?.clips?.length && video.src) {
      try { video.currentTime = startOffset % (video.duration || dur); } catch (_) {}
      video.play().catch(() => {});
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
    closeInlineTextEditor();
    state.selectedElement = null;
    state.selectedClipIdx = 0;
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
    if (key === 'style') {
      const tpl = P.templateById[rawVal];
      if (tpl) {
        selectTemplateSignature(tpl);
        return;
      }
    }

    const numKeys = ['duration', 'speed', 'grid', 'shade', 'textScale', 'sfxVolume'];
    const v = numKeys.includes(key) ? Number(rawVal) : rawVal;

    if (!state.rows.length) {
      state.base[key] = v;
      updateLabels();
      renderTemplateGrid();
      syncQuickPreviewControls();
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
    syncQuickPreviewControls();
    if (key === 'speed' || key === 'clipTransition' || key === 'clipSfx' || key === 'video') {
      renderClipTimeline();
    }

    if (key === 'video') {
      loadVideo(state.current).then(() => drawCurrent(state.scrubT));
    } else {
      drawCurrent(state.scrubT);
    }
    if (key === 'palette' || key === 'font' || key === 'subtitleStyle') {
      saveClientVisualProfile({ [key]: v });
    }
    changed();
  }

  function shuffleSingleReel() {
    if (!state.rows.length) {
      toast('Carga primero un reel o sube un video arriba');
      return;
    }
    const pool = allowedTemplatePool();
    const seed = Math.floor(Math.random() * 1000) + 1;
    const pick = P.curatedConfigForIndex(state.current + Math.floor(Math.random() * P.templates.length), seed, pool);
    const row = state.rows[state.current];
    const prevVideo = row.cfg?.video;
    const prevOverrides = row.cfg?.layoutOverrides;
    const prevClipTx = row.cfg?.clipTransition;
    const prevClipSfx = row.cfg?.clipSfx;
    row.cfg = { ...(row.cfg || {}), ...pick };
    if (prevVideo !== undefined) row.cfg.video = prevVideo;
    if (prevOverrides !== undefined) row.cfg.layoutOverrides = prevOverrides;
    if (prevClipTx !== undefined) row.cfg.clipTransition = prevClipTx;
    if (prevClipSfx !== undefined) row.cfg.clipSfx = prevClipSfx;
    syncControls();
    renderList();
    drawCurrent(state.scrubT);
    changed();
    toast(`Plantilla: "${P.templateById[pick.style]?.label || pick.style}"`);
  }

  function shuffleSingleScript() {
    if (!state.rows.length) {
      toast('Carga primero un reel o sube un video arriba');
      return;
    }
    if (!window.ReelsIdeaLibrary) {
      toast('Biblioteca de guiones no disponible');
      return;
    }
    const topic = $('ideaTopic')?.value || 'all';
    const candidates = window.ReelsIdeaLibrary.pick(topic, 6);
    const row = state.rows[state.current];
    const picked = candidates.find(x => x.hook !== row.hook) || candidates[0];
    if (!picked) {
      toast('No se encontraron guiones disponibles para este tema');
      return;
    }
    row.badge = picked.badge || (picked.topic ? picked.topic.split(' ')[0].toUpperCase() : row.badge);
    row.hook = picked.hook || '';
    row.hook2 = picked.hook2 || '';
    row.bridge = picked.bridge || '';
    row.problem = picked.problem || '';
    row.development = picked.development || '';
    row.value = picked.value || '';
    row.delivery = picked.delivery || '';
    row.solution = picked.solution || '';
    row.application = picked.application || '';
    row.question = picked.question || picked.interactionQuestion || '';
    row.cta = picked.cta || '';
    row.voiceover = picked.voiceover || '';
    row.messages = Array.isArray(picked.messages) ? picked.messages.slice(0, 10) : [];
    row.contentType = picked.contentType || '';
    row.contentFormat = picked.contentFormat || '';
    row.estimatedDuration = picked.estimatedDuration || undefined;
    row.narrativeMode = narrativeModeForRow(picked, state.current);
    row.cfg ??= {};
    row.cfg.durationMode = 'auto';
    row.reveal = picked.reveal || '';
    row.description = picked.description || `${row.hook} — ${row.reveal}`;
    row.hashtags = picked.hashtags || '';
    syncControls();
    renderList();
    drawCurrent(state.scrubT);
    changed();
    toast(`Guion variado: "${row.badge || 'Banco local'}"`);
  }

  /* ---------- Dinamismo opcional por reel ----------
   * 5 recursos que se pueden prender o apagar en cada reel. Por defecto cada reel sortea 2 o 3
   * (con semilla propia) para que dos videos seguidos del lote no se sientan iguales. */
  const DYN_KEYS = ['punch', 'keyword', 'beatSync', 'storyBar', 'breathe'];
  const DYN_LABELS = { punch: 'Golpe de zoom en el corte', keyword: 'Palabra clave resaltada', beatSync: 'Cortes al ritmo de la música', storyBar: 'Barra por etapas (tipo historias)', breathe: 'Fondo que respira' };
  function randomDynFor(row, idx = 0, salt = 0) {
    let h = salt * 977;
    String(`${row?.id || idx}|${row?.hook || ''}`).split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) >>> 0; });
    const count = 2 + (h % 2);
    let x = h || 1;
    const rnd = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296);
    const picked = new Set(DYN_KEYS.map(k => [k, rnd()]).sort((p, q) => p[1] - q[1]).slice(0, count).map(p => p[0]));
    return Object.fromEntries(DYN_KEYS.map(key => [key, picked.has(key)]));
  }

  function currentMusicBpm() {
    const lib = state.audio?.library;
    const track = (window.ReelMusic?.tracks || []).find(tr => tr.id === lib);
    return Number(track?.bpm) || 120;
  }

  // Lleva cada corte al golpe de música más cercano (cada 2 tiempos) recortando o estirando el clip
  function snapCutsToBeat(i) {
    const row = state.rows[i];
    const clips = row?.clips;
    if (!Array.isArray(clips) || clips.length < 2) return false;
    const speed = Number(value(i, 'speed')) || 1;
    const grid = (60 / currentMusicBpm()) * 2;
    let acc = 0;
    clips.forEach((clip, k) => {
      if (k === clips.length - 1) return;
      const dur = clipEffectiveDuration(clip, speed);
      const target = Math.max(grid, Math.round((acc + dur) / grid) * grid);
      const want = Math.max(0.6, target - acc);
      if (clip.type === 'image') {
        clip.duration = Number(want.toFixed(2));
      } else {
        const factor = speed * clipSpeedOf(clip);
        const full = clipSourceDuration(clip);
        const start = Number(clip.trimStart) || 0;
        clip.trimEnd = Number(clamp(start + want * factor, start + 0.3, full).toFixed(2));
      }
      acc += clipEffectiveDuration(clip, speed);
    });
    row.cfg.dyn = { ...(row.cfg.dyn || {}), beatSync: true, beatBpm: currentMusicBpm() };
    return true;
  }

  function applyAutoMotionKitToRow(row, idx = 0) {
    if (!row) return;
    // Un reel ya armado por el Director tiene su propia composición (títulos, avatar, botón abajo):
    // el kit automático le borraba el botón de cierre y sumaba textos encima.
    if (row.directorPlan?.beats?.length) return;
    row.cfg ??= {};
    row.cfg.interleaveTemplate ??= false;
    row.cfg.templateGap ??= 2.1;
    if (!row.cfg.dyn) row.cfg.dyn = randomDynFor(row, idx);
    if (row.cfg.dyn.beatSync && Array.isArray(row.clips) && row.clips.length > 1 && state.rows[idx] === row) snapCutsToBeat(idx);
    if (Array.isArray(row.motionScenes) && row.motionScenes.length && !row.cfg.ksElements?.some(el => el.motionScene)) {
      materializeMotionStudioElements(row, row.motionScenes);
    }

    // La revelación deja de ser un bloque único: el guion se cuenta en etapas
    // encadenadas (sin pantallas vacías) cuyo tiempo depende de lo que hay que leer.
    if (row.cfg.revealStagesOn !== false && !row.cfg.revealStagesVersion) {
      const stages = planRevealStages(row, idx);
      if (stages.length) {
        const reserved = (row.cfg.extraTexts || []).filter(x => !x.autoRevealStage);
        row.cfg.extraTexts = reserved.concat(stages);
        row.cfg.revealStagesVersion = 'v2';
      }
    }
    if (!state.autoMotionKit) return;
    if (row.cfg.free || row.cfg.style === 'simple-limpio') return;
    const hasManualStickers = Array.isArray(row.cfg.stickers) && row.cfg.stickers.some(s => !s.auto);
    const dur = effectiveReelDuration(idx) || 8;
    const hookEnd = getLayerTiming(idx, 'hook')?.end || Math.min(3.4, dur * 0.32);
    if (!hasManualStickers && window.MotionStickers?.autoGenerateForReel) {
      window.MotionStickers.autoGenerateForReel(row, dur, { replaceAuto: true });
      // Evitar que stickers automáticos se superpongan con el cierre CTA
      const ctaWindowStart = Math.max(0.8, dur - 3.6);
      if (Array.isArray(row.cfg.stickers)) {
        row.cfg.stickers = row.cfg.stickers.filter(s => !s.auto || (Number(s.start) || 0) + (Number(s.duration) || 1.5) <= ctaWindowStart + 0.15);
      }
    }
    if (window.DynamicFX?.autoGenerateForReel) {
      const revealStages = (row.cfg.extraTexts || []).filter(x => x.autoRevealStage);
      const beatsActive = window.StudioItems?.beatsVisible?.(row) ?? Boolean(row.cfg.beatsOn);
      window.DynamicFX.autoGenerateForReel(row, dur, {
        salt: state.motionSalt || 0,
        replaceAuto: true,
        hookEnd,
        revealStages,
        hasRevealStages: revealStages.length > 0,
        hasBeatsCta: beatsActive
      });
    }
    if (row.ksPreset && !row.cfg.ksElements?.length && window.KSLayer?.applyPreset && (row.visualStyle === 'ks-alto-impacto' || row.topicId === 'ks-disenos')) {
      window.KSLayer.applyPreset(row, row.ksPreset);
    }
    // Textos y botones KS automáticos (etiqueta en la mitad y botón en el cierre) donde no tapan nada
    try { window.KSLayer?.autoAccents?.(row, dur); } catch (err) { console.warn('[KS auto]', err); }
  }

  // Escena de Motion Studio → widget animado de la Fábrica (mismas tarjetas, editables y movibles)
  /** El reel muestra un avatar (modo avatar o algún clip de avatar): la mitad de arriba es su cara. */
  function rowHasAvatar(row) {
    return Boolean(row?.avatarMode || (Array.isArray(row?.clips) && row.clips.some(c => isAvatarClip(c))));
  }

  function motionSceneToFx(scene, start, dur, avatar = false) {
    const d = scene?.data || {};
    const join = arr => (Array.isArray(arr) ? arr : []).map(String).filter(Boolean).join(' | ');
    const map = {
      list: ['ms-list', { title: d.title || 'Lo que pasa hoy', subtitle: join(d.items) }],
      checklist: ['ms-checklist', { title: d.title || 'Checklist', subtitle: join(d.items) }],
      steps: ['ms-steps', { title: d.title || '', subtitle: join(d.items) }],
      counter: ['ms-counter', { title: d.cards?.[0]?.label || d.label || 'El dato', value: `${d.cards?.[0]?.prefix || ''}${d.cards?.[0]?.to ?? d.to ?? ''}${d.cards?.[0]?.suffix || d.suffix || ''}`, subtitle: d.note || '' }],
      poll: ['ms-poll', { title: d.title || scene.caption || '', subtitle: join(d.options) }],
      versus: ['ms-versus', { title: d.left?.title || 'Antes', badge: d.right?.title || 'Después', subtitle: join(d.left?.items), value: join(d.right?.items) }],
      stamp: ['ms-stamp', { title: d.text || 'Solución', subtitle: d.sub || '' }],
      quote: ['ms-quote', { title: d.text || d.quote || scene.caption || '', badge: d.tag || '' }],
      cta: ['ms-keyword-cta', { title: d.line || 'Comentá', value: String(d.keyword || 'GUIA').toUpperCase(), subtitle: d.after || '' }]
    };
    const hit = map[scene?.type];
    if (!hit || !window.DynamicFX?.byId?.[hit[0]]) return null;
    return window.DynamicFX.createEffect(hit[0], { ...hit[1], start: Number(start.toFixed(2)), duration: Number(dur.toFixed(2)), x: 0.5, y: avatar ? 0.66 : 0.42, scale: avatar ? 0.78 : 0.92, theme: 'dark', motionScene: true });
  }

  function materializeMotionStudioElements(row, scenes = []) {
    if (!row || !Array.isArray(scenes) || !scenes.length) return;
    row.cfg ??= {};
    const avatar = rowHasAvatar(row);
    // Las tarjetas (lista, checklist, contador, encuesta…) pasan como widgets animados;
    // los títulos siguen como texto de diseño.
    {
      let at = 0;
      const sceneFx = [];
      scenes.slice(0, 12).forEach(scene => {
        const dur = Math.max(0.8, Number(scene?.dur ?? scene?.duration) || 2.8);
        const st = Number.isFinite(Number(scene?.start ?? scene?.t)) ? Number(scene.start ?? scene.t) : at;
        at = st + dur;
        if (scene) scene.__start = st;
        const fx = motionSceneToFx(scene, st, dur, avatar);
        if (fx) { fx.motionScene = true; sceneFx.push(fx); scene.__asFx = true; }
      });
      if (sceneFx.length) row.cfg.dynamicFx = [...(row.cfg.dynamicFx || []).filter(f => !f.motionScene), ...sceneFx];
    }
    const existing = (row.cfg.ksElements || []).filter(el => !el.motionScene);
    let cursor = 0;
    const layers = scenes.filter(scene => scene?.caption && !scene.__asFx).slice(0, 8).map((scene, n) => {
      const dur = Math.max(0.8, Number(scene.dur ?? scene.duration) || 2.8);
      const explicitStart = Number(scene.start ?? scene.t);
      const start = Number.isFinite(explicitStart) ? explicitStart : (Number.isFinite(scene.__start) ? scene.__start : cursor);
      cursor = start + dur;
      const type = String(scene.type || 'title');
      const isCta = type === 'cta' || type === 'poll';
      const isLabel = type === 'stamp' || type === 'counter';
      // Con avatar nada va en la mitad de arriba (la cara): títulos y etiquetas bajan
      const y = isCta ? 0.78 : avatar
        ? (isLabel ? 0.58 : type === 'title' ? 0.6 : 0.68)
        : (isLabel ? 0.38 : (type === 'title' ? 0.27 : 0.53));
      return {
        id: `motion-ks-${row.id || 'reel'}-${n + 1}`,
        motionScene: true,
        kind: isCta ? 'button' : isLabel ? 'badge' : 'text',
        text: clipCaption140(String(scene.caption)),
        font: isCta ? 'subtitulo' : type === 'title' ? 'titulo' : 'texto',
        size: isCta ? 42 : type === 'title' ? 82 : 48,
        x: 0.5, y, maxW: 900, align: 'center',
        color: isCta ? '#0b0712' : '#ffffff',
        gradient: type === 'title', glow: type === 'title',
        style: isCta ? 'filled' : isLabel ? 'outline' : undefined,
        start: Number(start.toFixed(2)), dur: Number(dur.toFixed(2)),
        anim: ['pop', 'slide-up', 'zoom', 'fade'][n % 4]
      };
    });
    const iconLayers = scenes.filter(scene => !scene?.__asFx && ['list', 'checklist', 'versus', 'poll'].includes(scene?.type)).slice(0, 6).map((scene, n) => {
      const start = Number.isFinite(Number(scene.start ?? scene.t)) ? Number(scene.start ?? scene.t) : (Number(scene.__start) || 0);
      return { id: `motion-ks-icon-${row.id || 'reel'}-${n + 1}`, motionScene: true, kind: 'icon', icon: scene.type === 'poll' ? 'chat' : scene.type === 'versus' ? 'target' : 'check', x: 0.18, y: scene.type === 'poll' ? 0.78 : 0.53, size: 62, color: '#c084fc', start: Number(start.toFixed(2)), dur: Math.max(0.8, Number(scene.dur ?? scene.duration) || 2.8), anim: 'pop' };
    });
    row.cfg.ksElements = existing.concat(layers, iconLayers);
    row.cfg.ks = { ...(row.cfg.ks || {}), preset: 'motion-studio', shade: 0, frame: false, streaks: false };
    row.cfg.ksOverlayOnly = true;
  }

  function remixEntireBatch() {
    if (!state.rows.length) {
      toast('Todavía no hay reels en el lote');
      return;
    }
    state.rotate = true;
    state.dynamicBeats = true;
    if ($('dynamicBeatsToggle')) $('dynamicBeatsToggle').checked = true;
    state.varietySeed++;
    clearAutoStyleOverrides();
    state.rows.forEach((r, idx) => {
      delete r.cfg?.beatsOn;
      applyAutoMotionKitToRow(r, idx);
    });
    syncControls();
    renderList();
    renderLayersTimeline();
    drawCurrent(state.scrubT);
    changed();
    toast(state.onlyFavorites && state.favorites.length
      ? `Lote combinado con tus ${state.favorites.length} favorita(s) ★ + dinamismo`
      : '⚡ Lote combinado con estilos variados, beats y stickers');
  }

  /* Persistence & External API */
  function project() {
    return {
      schema: 'fabrica-de-reels/v1',
      name: state.projectName,
      handle: state.handle,
      watermarkSize: state.watermarkSize,
      rotateStyles: state.rotate,
      onlyFavorites: state.onlyFavorites,
      speedFixV2: true,
      factoryMode: state.factoryMode,
      autoExport: state.autoExport,
      premiumMode: state.premiumMode !== false,
      motionAutopilot: state.motionAutopilot !== false,
      dynamicBeats: state.dynamicBeats === true,
      mix: { ...state.mix },
      audioVolume: state.audioVolume,
      favorites: [...state.favorites],
      varietySeed: state.varietySeed,
      defaults: { ...state.base },
      rows: state.rows.map(({ id, topicId, badge, hook, hook2, bridge, scriptSections, problem, development, value, delivery, solution, application, question, contactReason, reveal, cta, description, hashtags, subtitles, cfg, motionScenes, motionSource, narrativeMode, estimatedDuration, contentType, contentTypeCode, pillar, framework, interaction, messages, voiceover, pinnedComment, coverText, highlight, seriesName, screens, gift, commentKeyword, mediaQuery, keywords, production }) => ({
        // Estrategia del guion (Biblia: tipo A–G, pilar, mensajes): sin esto se perdía al guardar/recargar
        contentType, contentTypeCode, pillar, framework, interaction, messages, voiceover, pinnedComment, coverText, highlight, seriesName,
        screens, gift, commentKeyword, mediaQuery, keywords,
        // Estado de producción del reel (cola de la fábrica): sobrevive a recargar para reintentar solo lo que falló
        ...(production ? { production } : {}),
        id,
        topicId: topicId || '',
        badge: badge || '',
        hook,
        hook2,
        bridge,
        scriptSections,
        problem,
        development,
        value,
        delivery,
        solution,
        application,
        question,
        contactReason,
        reveal,
        cta,
        description,
        hashtags,
        subtitles,
        motionScenes,
        motionSource,
        narrativeMode,
        estimatedDuration,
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
    // Si se achicó, borró o movió un clip, la voz en off y las capas del Director se corren con él
    // (sin pisar nunca al avatar que habla); si algo se movió, se vuelve a dibujar la línea de tiempo
    if (state.rows.length && !state.exporting && window.VoiceEdit?.followClips?.(state.current)) {
      renderLayersTimeline();
      drawCurrent(clamp(state.scrubT || 0, 0, effectiveReelDuration(state.current)));
    }
    persist();
    emit('reels:project-change', project());
  }

  function restoreLocal() {
    try {
      const savedFavs = JSON.parse(localStorage.getItem('reels-factory-favorites-v1') || 'null');
      if (Array.isArray(savedFavs)) {
        state.favorites = savedFavs.filter(id => P.templateById[id] || String(id).startsWith('ks:'));
      }
    } catch (_) {}

    try {
      const p = JSON.parse(localStorage.getItem('reels-factory-project-v1') || 'null');
      if (!p || !Array.isArray(p.rows)) return;
      state.projectName = p.name || state.projectName;
      state.handle = p.handle || '';
      state.watermarkSize = clamp(Number(p.watermarkSize) || 14, 8, 36);
      state.rotate = p.rotateStyles !== undefined ? Boolean(p.rotateStyles) : true;
      state.factoryMode = p.factoryMode !== undefined ? Boolean(p.factoryMode) : true;
      state.autoExport = p.autoExport !== undefined ? Boolean(p.autoExport) : true;
      state.premiumMode = p.premiumMode !== undefined ? Boolean(p.premiumMode) : true;
      state.motionAutopilot = p.motionAutopilot !== false;
      state.dynamicBeats = p.dynamicBeats === true;
      state.mix = { ...state.mix, ...p.mix };
      state.audioVolume = Number(p.audioVolume ?? state.audioVolume);
      if (Array.isArray(p.favorites) && p.favorites.length && !state.favorites.length) {
        state.favorites = p.favorites.filter(id => P.templateById[id] || String(id).startsWith('ks:'));
      }
      state.onlyFavorites = Boolean(p.onlyFavorites) && state.favorites.length > 0;
      state.varietySeed = Number(p.varietySeed) || 0;
      state.base = { ...baseDefaults, ...p.defaults };
      // Proyectos guardados con la vieja velocidad por defecto (0.75×) pasan a velocidad normal una sola vez
      if (!p.speedFixV2 && Number(state.base.speed) === 0.75) state.base.speed = 1;
      state.rows = p.rows.map((r, i) => ({
        // Se conserva todo el guion (CTA, segundo gancho, mensajes, pilar, tipo A–G de la Biblia…);
        // antes solo sobrevivían 6 campos al recargar. Los clips no: sus videos (blob:) ya no existen.
        ...Object.fromEntries(Object.entries(r).filter(([k]) => !['clips', 'config', 'cfg'].includes(k))),
        id: String(r.id ?? i + 1),
        topicId: String(r.topicId || ''),
        badge: String(r.badge || ''),
        hook: String(r.hook || ''),
        reveal: String(r.reveal || ''),
        description: String(r.description || ''),
        hashtags: String(r.hashtags || ''),
        subtitles: Array.isArray(r.subtitles) ? r.subtitles : undefined,
        cfg: { ...(r.config || {}) }
      })).filter(r => r.hook || r.cfg.free);
      $('to').value = String(Math.max(1, state.rows.length));
    } catch (_) {}
  }

  /** keepMedia: los reels nuevos reciben los videos/fotos/clips que tenían los reels anteriores (en ronda). */
  function loadRows(rows, { keepMedia = false } = {}) {
    const slots = keepMedia ? state.rows
      .map(r => {
        const cleanClips = Array.isArray(r.clips) && r.clips.length && !r.directorPlan
          ? r.clips.map(c => ({ ...c }))
          : (Array.isArray(r.clips) && r.clips.length
            ? [...new Set(r.clips.filter(c => c.type === 'video' && Number.isFinite(Number(c.mediaIndex))).map(c => Number(c.mediaIndex)))].map(ix => ({
                type: 'video',
                mediaIndex: ix,
                trimStart: 0,
                trimEnd: Number(state.videos[ix]?.duration) || 8
              }))
            : null);
        return { clips: cleanClips, video: r.cfg && Object.hasOwn(r.cfg, 'video') ? r.cfg.video : null };
      })
      .filter(m => m.clips || m.video !== null) : [];
    if (keepMedia) {
      rows = rows.map((r, i) => {
        const cfg = { ...(r.config ?? r.cfg ?? {}) };
        delete cfg.director;
        delete cfg.premiumMode;
        delete cfg.archetype;
        delete cfg.hookLayout;
        delete cfg.subtitleStyle;
        delete cfg.beats;
        delete cfg.beatsOn;
        delete cfg.revealStagesVersion;
        if (Array.isArray(cfg.extraTexts)) cfg.extraTexts = cfg.extraTexts.filter(x => !x?.autoRevealStage);
        if (Array.isArray(cfg.dynamicFx)) cfg.dynamicFx = cfg.dynamicFx.filter(x => !x?.auto);
        if (Array.isArray(cfg.stickers)) cfg.stickers = cfg.stickers.filter(s => !s?.auto && !s?.autoDirector);
        if (Array.isArray(cfg.customSfx)) cfg.customSfx = cfg.customSfx.filter(s => !s?.auto && !s?.autoFx && !s?.autoDirector);
        if ((Array.isArray(r.clips) && r.clips.length) || Object.hasOwn(cfg, 'video')) {
          const clean = { ...r, cfg };
          delete clean.directorPlan;
          delete clean.premiumEvaluation;
          delete clean.__dirTried;
          delete clean.voice;
          delete clean.voiceClips;
          return clean;
        }
        const slot = slots.length ? slots[i % slots.length] : null;
        if (slot?.video !== null && slot?.video !== undefined) cfg.video = slot.video;
        else if (!slot && state.videos.length) cfg.video = String(i % state.videos.length);
        const clean = { ...r, ...(slot?.clips ? { clips: slot.clips.map(c => ({ ...c })) } : {}), cfg };
        delete clean.directorPlan;
        delete clean.premiumEvaluation;
        delete clean.__dirTried;
        delete clean.voice;
        delete clean.voiceClips;
        return clean;
      });
    }
    // Descartar filas de ejemplo («Escribe aquí una frase…») si llegan guiones reales
    const realRows = rows.filter(r => !isPlaceholderRow(r));
    if (realRows.length) rows = realRows;
    state.rows = rows.map((r, i) => ({
      id: String(r.id ?? i + 1),
      badge: String(r.badge ?? r.etiqueta ?? ''),
      hook: String(r.hook ?? r.gancho ?? ''),
      hook2: String(r.hook2 ?? r.gancho2 ?? ''),
      bridge: String(r.bridge ?? r.puente ?? ''),
      scriptSections: r.scriptSections && typeof r.scriptSections === 'object' ? { ...r.scriptSections } : undefined,
      contentType: String(r.contentType ?? r.tipoContenido ?? ''),
      problem: String(r.problem ?? r.problema ?? ''),
      development: String(r.development ?? r.desarrollo ?? ''),
      value: String(r.value ?? r.valor ?? ''),
      solution: String(r.solution ?? r.solucion ?? ''),
      delivery: String(r.delivery ?? r.entrega ?? ''),
      application: String(r.application ?? r.aplicacion ?? r.aplicación ?? ''),
      question: String(r.question ?? r.preguntaInteraccion ?? ''),
      reveal: String(r.reveal ?? r.revelacion ?? ''),
      cta: String(r.cta ?? r.llamadoAccion ?? ''),
      highlight: String(r.highlight ?? r.destacado ?? ''),
      description: String(r.description ?? r.descripcion ?? ''),
      hashtags: String(r.hashtags ?? ''),
      pinnedComment: String(r.pinnedComment ?? r.comentarioFijado ?? ''),
      coverText: String(r.coverText ?? r.textoPortada ?? ''),
      voiceover: String(r.voiceover ?? r.vozEnOff ?? ''),
      estimatedDuration: Number(r.estimatedDuration) || undefined,
      visualResources: String(r.visualResources ?? r.recursosVisuales ?? ''),
      editingStyle: String(r.editingStyle ?? r.estiloEdicion ?? ''),
      musicNotes: String(r.musicNotes ?? r.musicaEfectos ?? ''),
      scenes: Array.isArray(r.scenes ?? r.escenas) ? (r.scenes ?? r.escenas) : undefined,
      pillar: String(r.pillar ?? r.pilar ?? ''),
      framework: String(r.framework ?? r.formato ?? ''),
      interaction: String(r.interaction ?? r.interaccion ?? ''),
      contentFormat: String(r.contentFormat ?? r.formatoAudiovisual ?? ''),
      visualStyle: String(r.visualStyle ?? r.estiloVisual ?? ''),
      suggestedTemplate: String(r.suggestedTemplate ?? r.plantillaSugerida ?? ''),
      ksPreset: String(r.ksPreset ?? ''),
      suggestedStickers: Array.isArray(r.suggestedStickers) ? r.suggestedStickers.slice() : undefined,
      suggestedSfx: Array.isArray(r.suggestedSfx) ? r.suggestedSfx.slice() : undefined,
      beatSkin: String(r.beatSkin ?? ''),
      narrativeMode: String(r.narrativeMode ?? ''),
      motionScenes: Array.isArray(r.motionScenes) ? r.motionScenes : undefined,
      motionSource: String(r.motionSource ?? ''),
      topicId: String(r.topicId ?? ''),
      topic: String(r.topic ?? ''),
      score: r.score || undefined,
      subtitles: Array.isArray(r.subtitles) ? r.subtitles : undefined,
      ...(Array.isArray(r.messages) && r.messages.length ? { messages: r.messages.map(String).slice(0, 10) } : {}),
      // Formato retención (Director): pantallas, regalo, palabra para comentar, búsqueda de B-roll
      ...(Array.isArray(r.screens ?? r.pantallas) && (r.screens ?? r.pantallas).length ? { screens: (r.screens ?? r.pantallas).map(String).slice(0, 5) } : {}),
      ...(Array.isArray(r.assistantBlocks) && r.assistantBlocks.length ? { assistantBlocks: r.assistantBlocks.filter(x => x && x.voice).map(x => ({ title: String(x.title || ''), voice: String(x.voice) })).slice(0, 8) } : {}),
      gift: String(r.gift ?? r.regalo ?? ''),
      commentKeyword: String(r.commentKeyword ?? r.palabraClave ?? ''),
      mediaQuery: String(r.mediaQuery ?? r.busquedaVideo ?? ''),
      keywords: String(r.keywords ?? r.palabrasClave ?? ''),
      contentTypeCode: String(r.contentTypeCode ?? ''),
      ...(Array.isArray(r.clips) && r.clips.length ? { clips: r.clips.map(c => ({ ...c })) } : {}),
      cfg: { ...(r.config ?? r.cfg ?? {}), ...(r.estimatedDuration || r.contentType || r.contentFormat ? { durationMode: 'auto' } : {}) },
    })).filter(r => r.hook || r.cfg.free);
    state.rows.forEach((r, idx) => {
      r.narrativeMode ||= narrativeModeForRow(r, idx);
      applyAutoMotionKitToRow(r, idx);
    });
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

  /* Export WebM Recording (with Multi-Clip Transitions, 100% Quality & Procedural SFX) */
  async function recordOne(i, qualitySpec) {
    const [wStr, rest] = qualitySpec.split('x');
    const [hStr, fpsStr] = rest.split('@');
    const pxW = Number(wStr) || 1080;
    const pxH = Number(hStr) || 1920;
    const fps = Number(fpsStr) || 30;
    const bps = pxW >= 1080 ? (fps >= 60 ? 16_000_000 : 10_000_000) : 6_000_000;

    canvas.width = pxW;
    canvas.height = pxH;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    await loadVideo(i);
    if (state._musicPending) {
      try { await state._musicPending; } catch (_) {}
    }
    if (!state.audio && window.ReelMusic && !isCarouselRow(state.rows[i]) && !state.audioMuted && Number(state.audioVolume) !== 0) {
      await autoMusicForTopic(state.rows[i]?.topicId || state.rows[i]?.topic || state.clientContext?.topic || '').catch(() => {});
    }
    await window.StudioAudio?.prepare();
    // Sonidos de Sound Lab: generarlos antes de grabar para que suenen justo a tiempo
    try { await window.RBSounds?.preloadFrom([state.base, state.rows?.[i], state.current]); } catch (_) {}
    // Dibujar fotograma inicial antes de iniciar captura para un keyframe nítido al 100%
    drawCurrent(0, { pixelWidth: pxW, pixelHeight: pxH, exporting: true, still: true });

    const canvasStream = canvas.captureStream(fps);
    let recorder = null;
    // Pase lo que pase (navegador sin códec, error de dibujo, grabación frenada), no quedan la captura,
    // el grabador, los videos ni el audio andando debajo del próximo reel del lote.
    const cleanup = () => {
      try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch (_) {}
      try { video.pause(); } catch (_) {}
      pauseAllClipVideos();
      window.StudioAudio?.stop();
      canvasStream.getTracks().forEach(t => t.stop());
    };
    try {
    const tracks = [...canvasStream.getVideoTracks()];

    const opts = options(i);
    const needsSfx = (hasMultiClips(i) && (opts.clipSfx || 'auto') !== 'none' && (Number(opts.sfxVolume) ?? 0.75) > 0)
      || ((opts.textSfx || 'none') !== 'none' && (Number(opts.sfxVolume) ?? 0.75) > 0);
    const hasMusic = Boolean(window.StudioAudio?.hasAudio(i));
    const hasSourceVideoAudio = Boolean(video.src && !state.rows[i]?.clips?.length);
    const hasClipVideoAudio = Boolean(state.rows[i]?.clips?.some(clip => clip.type === 'video'));
    let hasAudioTrack = false;

    if (hasMusic || needsSfx || hasSourceVideoAudio || hasClipVideoAudio) {
      const ag = ensureAudioGraph(true);
      if (ag) {
        setAudioMonitor(false);
        if (hasSourceVideoAudio) {
          try { video.currentTime = 0; } catch (_) {}
          video.play().catch(() => {});
        }
        ag.dest.stream.getAudioTracks().forEach(tr => tracks.push(tr));
        hasAudioTrack = true;
      }
    }

    const stream = new MediaStream(tracks);
    const candidates = hasAudioTrack
      ? [
          'video/mp4;codecs=avc1.64002a,mp4a.40.2',
          'video/mp4;codecs=avc1.4d402a,mp4a.40.2',
          'video/mp4;codecs=avc1.42E01E,opus',
          'video/mp4;codecs=avc1,opus',
          'video/webm;codecs=h264,opus',
          'video/webm;codecs=avc1.42E01E,opus',
          'video/mp4;codecs=avc1,mp4a.40.2',
          'video/mp4;codecs=h264,aac',
          'video/webm;codecs=vp8,opus',
          'video/mp4',
          'video/webm;codecs=vp9,opus',
          'video/webm'
        ]
      : [
          'video/mp4;codecs=avc1.64002a',
          'video/mp4;codecs=avc1.4d402a',
          'video/mp4;codecs=avc1',
          'video/mp4;codecs=h264',
          'video/mp4',
          'video/webm;codecs=h264',
          'video/webm;codecs=vp8',
          'video/webm;codecs=vp9',
          'video/webm'
        ];
    const mime = candidates.find(m => MediaRecorder.isTypeSupported(m));
    if (!mime) {
      throw Error('Este navegador no permite exportar video. Usa Chrome o Edge de escritorio.');
    }

    const recOpts = { mimeType: mime, videoBitsPerSecond: bps };
    if (hasAudioTrack) recOpts.audioBitsPerSecond = 256_000;
    recorder = new MediaRecorder(stream, recOpts);
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise(resolve => recorder.onstop = resolve);

    const duration = effectiveReelDuration(i);
    state.activeTimelineClipIdx = -1;
    state.lastSfxClipIdx = -1;
    state.lastTextSfxPhase = '';
    const firstClip = state.rows[i]?.clips?.[0];
    if (firstClip && firstClip.type === 'video' && state.videos[firstClip.mediaIndex]) {
      const firstVid = getClipVideoElement(state.videos[firstClip.mediaIndex]);
      const firstStart = Number(firstClip.trimStart) || 0;
      await new Promise(resolve => {
        let doneWarm = false;
        let onSeeked = null;
        let onCanPlay = null;
        let timer = 0;
        const cleanupWarmup = () => {
          if (doneWarm) return;
          doneWarm = true;
          clearTimeout(timer);
          if (onSeeked) firstVid.removeEventListener('seeked', onSeeked);
          if (onCanPlay) firstVid.removeEventListener('canplay', onCanPlay);
          resolve();
        };
        timer = setTimeout(cleanupWarmup, 1500);
        if (firstVid.readyState >= 2 && Math.abs((firstVid.currentTime || 0) - firstStart) <= 0.1) {
          cleanupWarmup();
          return;
        }
        onSeeked = () => cleanupWarmup();
        if (firstVid.readyState >= 1) {
          firstVid.addEventListener('seeked', onSeeked, { once: true });
          try { firstVid.currentTime = firstStart; } catch (_) { cleanupWarmup(); }
        } else {
          onCanPlay = () => {
            if (Math.abs((firstVid.currentTime || 0) - firstStart) > 0.1 && !firstVid.seeking) {
              firstVid.addEventListener('seeked', onSeeked, { once: true });
              try { firstVid.currentTime = firstStart; } catch (_) { cleanupWarmup(); }
            } else {
              cleanupWarmup();
            }
          };
          firstVid.addEventListener('canplay', onCanPlay, { once: true });
          if (firstVid.networkState === 0) {
            try { firstVid.load(); } catch (_) { cleanupWarmup(); }
          }
        }
      });
    } else if (!state.rows[i]?.clips?.length && video.src) {
      try { video.currentTime = 0; } catch (_) {}
      video.play().catch(() => {});
    }

    recorder.start(250);
    const start = performance.now();
    // Cuántos cuadros se dibujaron de verdad: si el navegador no llega a tiempo, el video sale «a saltos»
    let frames = 0;
    let lastNow = start;
    let maxGap = 0;
    let watchdog = 0;
    let loopDone = false; // si el watchdog corta, el bucle viejo no sigue dibujando encima del reel siguiente
    try {
      await new Promise((resolve, reject) => {
        // Con la pestaña oculta o minimizada el navegador deja de dibujar (requestAnimationFrame se pausa)
        // y la promesa no terminaba nunca: el lote quedaba colgado con el grabador andando.
        watchdog = setInterval(() => {
          if (performance.now() - lastNow > 8000) reject(new Error('La grabación se frenó: el navegador dejó de dibujar (¿pestaña oculta o minimizada?). Grabá con la Fábrica visible.'));
        }, 1000);
        const tick = now => {
          if (loopDone) return;
          try {
            const elapsed = (now - start) / 1000;
            maxGap = Math.max(maxGap, now - lastNow);
            lastNow = now;
            if (state.stop || elapsed >= duration) {
              drawCurrent(duration, { pixelWidth: pxW, pixelHeight: pxH, exporting: true });
              resolve();
              return;
            }
            drawCurrent(elapsed, { pixelWidth: pxW, pixelHeight: pxH, exporting: true });
            frames++;
            requestAnimationFrame(tick);
          } catch (err) {
            reject(err); // un error de dibujo no deja la exportación colgada para siempre
          }
        };
        requestAnimationFrame(tick);
      });
    } finally {
      loopDone = true;
      clearInterval(watchdog);
    }
    const realSecs = Math.max(0.1, (performance.now() - start) / 1000);
    if (state.rows[i]) state.rows[i].lastRender = { fps: Math.round((frames / realSecs) * 10) / 10, targetFps: fps, maxGapMs: Math.round(maxGap), seconds: Math.round(realSecs * 10) / 10, duration: Math.round(Number(duration) * 10) / 10 || 0, at: new Date().toISOString() };

    // Un respiro antes de parar: el último cuadro y la cola del audio llegan al grabador con unos ms de retraso
    await new Promise(r => setTimeout(r, 120));
    recorder.stop();
    // Si el grabador nunca avisa que terminó, no se cuelga el lote: se usa lo que ya llegó
    await Promise.race([done, new Promise(r => setTimeout(r, 8000))]);
    if (!chunks.length) throw new Error('La grabación salió vacía (el navegador no entregó datos del video).');
    return new Blob(chunks, { type: mime });
    } finally {
      cleanup();
    }
  }

  /* Direct Manipulation on Preview Canvas (Drag, Resize, Snap, Double-Click Inline Edit) */
  function getOrInitOverride(elKey) {
    const row = state.rows[state.current];
    if (!row) return null;
    if (window.StudioItems?.parseKey(elKey)) return window.StudioItems.transformFor(elKey);
    if (elKey === 'media') {
      const activeInfo = resolveTimelineAt(state.current, state.scrubT);
      const clip = activeInfo?.clip || getClipsForRow(state.current)[state.selectedClipIdx];
      if (clip) {
        // Tamaño y posición individuales por clip (no afecta a las demás fotos/videos del reel)
        return {
          get dx() { return Number(clip.panBiasX) || 0; },
          set dx(v) { clip.panBiasX = Number(v) || 0; },
          get dy() { return Number(clip.panBiasY) || 0; },
          set dy(v) { clip.panBiasY = Number(v) || 0; },
          get scale() { return Number(clip.zoomBias) || 1; },
          set scale(v) { clip.zoomBias = clamp(Number(v) || 1, 0.5, 3); }
        };
      }
    }
    if (elKey.startsWith('dynamicfx:')) {
      const fx = row.cfg?.dynamicFx?.find(x => `dynamicfx:${x.id}` === elKey);
      if (fx) return fx;
    }
    if (elKey.startsWith('edslide:')) {
      const [, sIdx, field] = elKey.split(':');
      row.cfg ??= {};
      row.cfg.editorialOverrides ??= {};
      row.cfg.editorialOverrides[sIdx] ??= {};
      row.cfg.editorialOverrides[sIdx].pos ??= {};
      row.cfg.editorialOverrides[sIdx].pos[field] ??= { dx: 0, dy: 0, scale: 1 };
      return row.cfg.editorialOverrides[sIdx].pos[field];
    }
    row.cfg ??= {};
    row.cfg.layoutOverrides ??= {};
    row.cfg.layoutOverrides[elKey] ??= { dx: 0, dy: 0, scale: 1 };
    return row.cfg.layoutOverrides[elKey];
  }

  function closeInlineTextEditor() {
    const box = $('inlineTextBox');
    if (box) box.hidden = true;
    state.editingInlineField = null;
  }

  function isTextEditableKey(elKey) {
    if (!elKey) return false;
    if (['hook', 'reveal', 'badge', 'watermark'].includes(elKey)) return true;
    if (elKey.startsWith('extra:') || elKey.startsWith('beat:')) return Boolean(window.StudioItems?.find(elKey));
    if (elKey.startsWith('ks:')) {
      const obj = window.StudioItems?.find(elKey);
      return Boolean(obj && ['text', 'button', 'badge', 'brandBlock'].includes(obj.kind));
    }
    if (elKey.startsWith('dynamicfx:')) return Boolean(state.rows[state.current]?.cfg?.dynamicFx?.find(x => `dynamicfx:${x.id}` === elKey));
    if (elKey.startsWith('edslide:')) return true;
    if (elKey.startsWith('feed:')) return Boolean(window.FeedEditor?.isEditable?.(elKey));
    return false;
  }

  function getEditableText(elKey) {
    const row = state.rows[state.current];
    if (!row || !elKey) return '';
    if (elKey.startsWith('edslide:')) {
      const [, sIdx, field] = elKey.split(':');
      const ov = row.cfg?.editorialOverrides?.[sIdx] || {};
      const sl = (row.directorPlan?.editorialSlides || []).find(s => String(s.index) === String(sIdx));
      return ov[field] !== undefined ? String(ov[field]) : String(sl?.[field] || '');
    }
    if (['hook', 'reveal', 'badge'].includes(elKey)) return row[elKey] || '';
    if (elKey === 'watermark') return state.handle || '';
    if (elKey.startsWith('extra:') || elKey.startsWith('beat:')) {
      return window.StudioItems?.find(elKey)?.text || '';
    }
    if (elKey.startsWith('ks:')) {
      const obj = window.StudioItems?.find(elKey);
      if (!obj) return '';
      if (obj.kind === 'brandBlock' && obj.text == null) {
        const b = window.KSLayer?.brand?.() || {};
        return [b.mono, b.name, b.tagline].filter(Boolean).join('\n');
      }
      return obj.text || '';
    }
    if (elKey.startsWith('dynamicfx:')) {
      const obj = row.cfg?.dynamicFx?.find(x => `dynamicfx:${x.id}` === elKey);
      return obj?.title || obj?.value || '';
    }
    if (elKey.startsWith('feed:')) return window.FeedEditor?.getText?.(row, elKey) || '';
    return '';
  }

  function setEditableText(elKey, val) {
    const row = state.rows[state.current];
    if (!row || !elKey) return false;
    if (['hook', 'reveal', 'badge'].includes(elKey)) {
      row[elKey] = val;
      syncEditorFields();
      renderList();
      return true;
    }
    if (elKey === 'watermark') {
      state.handle = val;
      if ($('handle')) $('handle').value = val;
      if ($('profileAvatar')) $('profileAvatar').textContent = (val.replace(/^@/, '')[0] || '@').toUpperCase();
      return true;
    }
    if (elKey.startsWith('extra:') || elKey.startsWith('beat:') || elKey.startsWith('ks:')) {
      const obj = window.StudioItems?.find(elKey);
      if (!obj) return false;
      obj.text = val;
      return true;
    }
    if (elKey.startsWith('dynamicfx:')) {
      const obj = row.cfg?.dynamicFx?.find(x => `dynamicfx:${x.id}` === elKey);
      if (!obj) return false;
      obj.title = val;
      return true;
    }
    if (elKey.startsWith('edslide:')) {
      const [, sIdx, field] = elKey.split(':');
      row.cfg = row.cfg || {};
      row.cfg.editorialOverrides = row.cfg.editorialOverrides || {};
      row.cfg.editorialOverrides[sIdx] = row.cfg.editorialOverrides[sIdx] || {};
      row.cfg.editorialOverrides[sIdx][field] = val;
      if (field === 'headline' && String(sIdx) === '1') { row.hook = val; delete row.isPlaceholder; }
      window.EditorialCarouselStyle?.rebuildAndRedraw?.(row, state.current);
      syncEditorFields();
      renderList();
      return true;
    }
    if (elKey.startsWith('feed:')) {
      if (!window.FeedEditor?.setText?.(row, elKey, val)) return false;
      feedThumbCache.clear();
      return true;
    }
    return false;
  }

  function openInlineTextEditor(elKey) {
    const row = state.rows[state.current];
    if (!row) return;
    if (!isTextEditableKey(elKey)) return;
    state.editingInlineField = elKey;
    const box = $('inlineTextBox');
    const inp = $('inlineTextInput');
    inp.value = getEditableText(elKey);
    box.hidden = false;
    inp.focus();
    inp.select();
  }

  function canvasLogicalPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * R.W,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * R.H
    };
  }

  function hitTestCorner(pt, box) {
    if (!box) return null;
    const corners = [
      ['nw', box.x, box.y],
      ['ne', box.x + box.w, box.y],
      ['sw', box.x, box.y + box.h],
      ['se', box.x + box.w, box.y + box.h]
    ];
    for (const [id, cx, cy] of corners) {
      if (Math.hypot(pt.x - cx, pt.y - cy) <= 14) return id;
    }
    return null;
  }

  function hitTestElement(pt) {
    const hb = state.lastHitBoxes || {};
    const row = state.rows[state.current];
    const ksEls = row?.cfg?.ksElements || [];
    const backdropIds = new Set(ksEls.filter(e => window.KSTemplates?.isBackdropKind?.(e.kind) || ['background', 'photo', 'brush'].includes(e.kind)).map(e => `ks:${e.id}`));
    const freeFront = Object.keys(hb).filter(k => k.includes(':') && !backdropIds.has(k));
    const freeBack = Object.keys(hb).filter(k => backdropIds.has(k));
    const order = [...freeFront.reverse(), 'subtitle', 'logo', 'badge', 'watermark', 'hook', 'reveal', ...freeBack.reverse()];
    for (const key of order) {
      const b = hb[key];
      if (b && pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
        return key;
      }
    }
    return 'media';
  }

  function setupDirectCanvasInteraction() {
    let dragMode = null; // 'move' | 'resize'
    let dragKey = null;
    let startPt = null;
    let startOv = null;
    let startBox = null;

    canvas.addEventListener('pointerdown', e => {
      if (e.button === 2) return;
      if (!state.rows.length || state.exporting) return;
      if (state.playing) cancelPlay();
      closeInlineTextEditor();

      const pt = canvasLogicalPoint(e);
    if (state.selectedElement) {
      const selBox = state.lastHitBoxes[state.selectedElement];
      const isMediaSel = state.selectedElement === 'media';
      const boxForCorners = isMediaSel ? { x: 10, y: 10, w: R.W - 20, h: R.H - 20 } : selBox;
      const corner = hitTestCorner(pt, boxForCorners);
        if (corner) {
          dragMode = 'resize';
          dragKey = state.selectedElement;
          startPt = pt;
          startBox = { ...boxForCorners };
          const ov = getOrInitOverride(dragKey);
          startOv = { ...ov };
          canvas.classList.add('resizing');
          canvas.setPointerCapture(e.pointerId);
          return;
        }
      }

      // 2) Seleccionar y comenzar a arrastrar el elemento bajo el cursor
      const hit = hitTestElement(pt);
      state.selectedElement = hit;
      if (hit.startsWith('dynamicfx:')) {
        state.selectedTimelineLayer = hit;
        renderLayersTimeline();
      }
      dragMode = 'move';
      dragKey = hit;
      startPt = pt;
      const ov = getOrInitOverride(dragKey);
      startOv = { ...ov };
      canvas.classList.add('dragging');
      canvas.setPointerCapture(e.pointerId);
      syncQuickPreviewControls();
      drawCurrent(state.scrubT);
    });

    canvas.addEventListener('pointermove', e => {
      if (!state.rows.length || state.exporting) return;
      const pt = canvasLogicalPoint(e);

      if (!dragMode) {
        const hit = hitTestElement(pt);
        if (hit !== state.hoveredElement) {
          state.hoveredElement = hit;
          if (!state.playing) drawCurrent(state.scrubT);
        }
        return;
      }

      const ov = getOrInitOverride(dragKey);
      if (!ov) return;

      if (dragMode === 'move') {
        let nextDx = startOv.dx + (pt.x - startPt.x);
        let nextDy = startOv.dy + (pt.y - startPt.y);

        // Imán suave al centro horizontal / vertical
        state.snapX = false;
        state.snapY = false;
        if (Math.abs(nextDx) < 9) {
          nextDx = 0;
          state.snapX = true;
        }
        if (Math.abs(nextDy) < 9) {
          nextDy = 0;
          state.snapY = true;
        }
        const wide = dragKey.includes(':') || dragKey === 'subtitle';
        ov.dx = Math.round(clamp(nextDx, wide ? -R.W : -240, wide ? R.W : 240));
        ov.dy = Math.round(clamp(nextDy, wide ? -R.H : -420, wide ? R.H : 420));
      } else if (dragMode === 'resize' && startBox) {
        const cx = startBox.x + startBox.w / 2;
        const cy = startBox.y + startBox.h / 2;
        const dist0 = Math.max(18, Math.hypot(startPt.x - cx, startPt.y - cy));
        const dist1 = Math.max(12, Math.hypot(pt.x - cx, pt.y - cy));
        const ratio = dist1 / dist0;
        ov.scale = Number(clamp((startOv.scale || 1) * ratio, 0.5, 2.2).toFixed(2));
      }

      drawCurrent(state.scrubT);
    });

    const endDrag = e => {
      if (!dragMode) return;
      dragMode = null;
      dragKey = null;
      state.snapX = false;
      state.snapY = false;
      canvas.classList.remove('dragging', 'resizing');
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      drawCurrent(state.scrubT);
      changed();
    };

    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', () => {
      if (!dragMode && state.hoveredElement) {
        state.hoveredElement = null;
        if (!state.playing) drawCurrent(state.scrubT);
      }
    });

    // Rueda del ratón para escalar suavemente el elemento seleccionado (texto, marca de agua o fondo)
    canvas.addEventListener('wheel', e => {
      if (!state.rows.length || !state.selectedElement || state.exporting) return;
      e.preventDefault();
      const ov = getOrInitOverride(state.selectedElement);
      if (!ov) return;
      const step = e.deltaY < 0 ? 0.06 : -0.06;
      ov.scale = Number(clamp((ov.scale || 1) + step, 0.5, 2.3).toFixed(2));
      drawCurrent(state.scrubT);
      changed();
    }, { passive: false });

    // Doble clic sobre cualquier elemento con texto para editarlo directamente en vista previa
    canvas.addEventListener('dblclick', e => {
      if (!state.rows.length || state.exporting) return;
      const pt = canvasLogicalPoint(e);
      const hit = hitTestElement(pt);
      if (isTextEditableKey(hit)) {
        state.selectedElement = hit;
        if (window.StudioItems?.parseKey(hit) || hit.startsWith('dynamicfx:')) state.selectedTimelineLayer = hit;
        syncQuickPreviewControls();
        renderLayersTimeline();
        openInlineTextEditor(hit);
        return;
      }
      if (window.StudioItems?.parseKey(hit)) {
        state.selectedElement = hit;
        state.selectedTimelineLayer = hit;
        activateWorkspaceStep('timelineCard');
        renderLayersTimeline();
      }
    });

    $('inlineTextInput').addEventListener('input', () => {
      const r = state.rows[state.current];
      const field = state.editingInlineField;
      if (!r || !field) return;
      if (setEditableText(field, $('inlineTextInput').value)) {
        if (state.selectedTimelineLayer === field && $('tlLayerText')) $('tlLayerText').value = $('inlineTextInput').value;
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      }
    });
    $('inlineTextDone').onclick = closeInlineTextEditor;
    $('inlineTextInput').addEventListener('keydown', e => {
      if (e.key === 'Escape') closeInlineTextEditor();
    });

    // Controles de la barra de selección directa en vista previa
    if ($('selColor')) {
      $('selColor').oninput = () => {
        if (!state.selectedElement) return;
        const val = $('selColor').value;
        if (state.selectedElement.startsWith('ks:') || state.selectedElement.startsWith('extra:') || state.selectedElement.startsWith('beat:')) {
          const obj = window.StudioItems?.find(state.selectedElement);
          if (obj) obj.color = val;
        } else {
          const ov = getOrInitOverride(state.selectedElement);
          if (ov) ov.color = val;
        }
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('selFont')) {
      $('selFont').onchange = () => {
        const key = state.selectedElement === 'reveal' ? 'bodyFont' : 'font';
        applySettingChange(key, $('selFont').value);
        syncControls();
      };
    }
    if ($('selEffect')) {
      $('selEffect').onchange = () => {
        applySettingChange('textEffect', $('selEffect').value);
        syncControls();
      };
    }
    if ($('selTransition')) {
      $('selTransition').onchange = () => {
        applySettingChange('transition', $('selTransition').value);
        syncControls();
      };
    }
    if ($('selEditText')) {
      $('selEditText').onclick = () => {
        if (isTextEditableKey(state.selectedElement)) {
          openInlineTextEditor(state.selectedElement);
        }
      };
    }
    $('selScaleUp').onclick = () => {
      if (!state.selectedElement) return;
      const ov = getOrInitOverride(state.selectedElement);
      ov.scale = Number(clamp((ov.scale || 1) + 0.1, 0.5, 2.3).toFixed(2));
      drawCurrent(state.scrubT);
      changed();
    };
    $('selScaleDown').onclick = () => {
      if (!state.selectedElement) return;
      const ov = getOrInitOverride(state.selectedElement);
      ov.scale = Number(clamp((ov.scale || 1) - 0.1, 0.5, 2.3).toFixed(2));
      drawCurrent(state.scrubT);
      changed();
    };
    $('selCenter').onclick = () => {
      if (!state.selectedElement) return;
      const ov = getOrInitOverride(state.selectedElement);
      ov.dx = 0;
      drawCurrent(state.scrubT);
      changed();
    };
    $('selReset').onclick = () => {
      if (!state.selectedElement) return;
      const row = state.rows[state.current];
      const freeItem = window.StudioItems?.find(state.selectedElement);
      if (freeItem) {
        delete freeItem.dx;
        delete freeItem.dy;
        delete freeItem.scale;
      } else if (state.selectedElement === 'media') {
        const clip = resolveTimelineAt(state.current, state.scrubT)?.clip || getClipsForRow(state.current)[state.selectedClipIdx];
        if (clip) {
          delete clip.panBiasX;
          delete clip.panBiasY;
          delete clip.zoomBias;
        }
        if (row?.cfg?.layoutOverrides?.media) delete row.cfg.layoutOverrides.media;
      } else if (row?.cfg?.layoutOverrides) {
        delete row.cfg.layoutOverrides[state.selectedElement];
      }
      drawCurrent(state.scrubT);
      changed();
      toast('Posición y tamaño restablecidos');
    };
    $('selDelete').onclick = () => window.StudioItems.remove(state.selectedElement);
    $('selClose').onclick = () => {
      state.selectedElement = null;
      closeInlineTextEditor();
      syncQuickPreviewControls();
      drawCurrent(state.scrubT);
    };

    /* ============================================================
     * MENÚ CONTEXTUAL (CLIC DERECHO EN EDITOR DE VISTA PREVIA)
     * ============================================================ */
    const ctxMenu = $('previewContextMenu');
    const ctxAnchor = $('previewCtxAnchor');

    function syncPreviewContextMenu() {
      if (!ctxMenu) return;
      const i = state.rows.length ? state.current : 0;
      const el = state.selectedElement || 'hook';
      const isRev = el === 'reveal';
      const names = {
        hook: '🔥 Gancho',
        reveal: '💬 Revelación',
        badge: '🏷 Etiqueta',
        watermark: '@ Marca de agua',
        logo: '🖼 Logo cliente',
        media: '🎬 Fondo / Video'
      };
      if ($('ctxTargetLabel')) $('ctxTargetLabel').textContent = names[el] || (el.startsWith('ks:') ? '✦ Diseño KS+' : '✨ Vista previa');
      if ($('ctxEditText')) $('ctxEditText').hidden = !isTextEditableKey(el);
      if ($('ctxFontLabel')) $('ctxFontLabel').textContent = isRev ? 'Fuente (Revelación)' : 'Fuente (Gancho)';

      fillSelect('ctxStyle', P.templates, state.rows.length ? value(i, 'style') : state.base.style);
      fillSelect('ctxPalette', P.palettes, state.rows.length ? value(i, 'palette') : state.base.palette);
      fillSelect('ctxFont', isRev ? P.bodyFonts : P.fonts, state.rows.length ? value(i, isRev ? 'bodyFont' : 'font') : state.base[isRev ? 'bodyFont' : 'font']);
      fillSelect('ctxTextEffect', P.textEffects, state.rows.length ? value(i, 'textEffect') : state.base.textEffect);
      fillSelect('ctxTransition', P.transitions, state.rows.length ? value(i, 'transition') : state.base.transition);
      fillSelect('ctxSceneTransition', P.sceneTransitions, state.rows.length ? value(i, 'sceneTransition') : state.base.sceneTransition);
      fillSelect('ctxClipTransition', P.clipTransitions, state.rows.length ? value(i, 'clipTransition') : state.base.clipTransition);
      fillSelect('ctxTextSfx', P.sfxPresets, state.rows.length ? value(i, 'textSfx') : state.base.textSfx);
      fillSelect('ctxClipSfx', P.sfxPresets, state.rows.length ? value(i, 'clipSfx') : state.base.clipSfx);

      const ov = state.rows[i]?.cfg?.layoutOverrides?.[el] || {};
      const tpl = P.templateById[state.rows.length ? value(i, 'style') : state.base.style] || P.templates[0];
      const fallbackColor = el === 'reveal' ? (tpl?.secondary || '#dcdcdc')
        : el === 'badge' ? (tpl?.accent || '#d8b26e')
        : (tpl?.fg || '#ffffff');
      if ($('ctxColor')) {
        $('ctxColor').value = /^#[0-9a-f]{6}$/i.test(ov.color || '') ? ov.color : (/^#[0-9a-f]{6}$/i.test(fallbackColor) ? fallbackColor : '#ffffff');
      }
    }

    function openPreviewContextMenu(clientX, clientY) {
      if (!ctxMenu) return;
      if (!state.rows.length) {
        toast('Crea o carga un reel primero para editarlo');
        return;
      }
      syncPreviewContextMenu();

      const menuW = 300;
      const menuH = 420;
      const x = clamp(clientX, 12, Math.max(12, window.innerWidth - menuW - 12));
      const y = clamp(clientY, 12, Math.max(12, window.innerHeight - menuH - 12));

      if (ctxAnchor) {
        ctxAnchor.style.left = `${x}px`;
        ctxAnchor.style.top = `${y}px`;
      }
      ctxMenu.style.left = `${x}px`;
      ctxMenu.style.top = `${y}px`;

      if (typeof ctxMenu.showPopover === 'function') {
        try {
          if (ctxMenu.matches(':popover-open')) ctxMenu.hidePopover();
          ctxMenu.showPopover();
        } catch (_) {
          ctxMenu.classList.add('is-open-fallback');
        }
      } else {
        ctxMenu.classList.add('is-open-fallback');
      }
    }

    function closePreviewContextMenu() {
      if (!ctxMenu) return;
      if (typeof ctxMenu.hidePopover === 'function') {
        try {
          if (ctxMenu.matches(':popover-open')) ctxMenu.hidePopover();
        } catch (_) {}
      }
      ctxMenu.classList.remove('is-open-fallback');
    }

    canvas.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (!state.rows.length || state.exporting) return;
      if (state.playing) cancelPlay();
      const pt = canvasLogicalPoint(e);
      const hit = hitTestElement(pt);
      state.selectedElement = hit;
      syncQuickPreviewControls();
      drawCurrent(state.scrubT);
      openPreviewContextMenu(e.clientX, e.clientY);
    });

    if ($('previewCtxTrigger')) {
      $('previewCtxTrigger').onclick = e => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (!state.selectedElement) state.selectedElement = 'hook';
        openPreviewContextMenu(rect.left, rect.bottom + 8);
      };
    }

    if ($('ctxClose')) $('ctxClose').onclick = closePreviewContextMenu;
    if ($('ctxEditText')) {
      $('ctxEditText').onclick = () => {
        const el = state.selectedElement || 'hook';
        closePreviewContextMenu();
        if (isTextEditableKey(el)) openInlineTextEditor(el);
      };
    }
    if ($('ctxShuffleStyle')) {
      $('ctxShuffleStyle').onclick = () => {
        shuffleSingleStyle();
        syncPreviewContextMenu();
      };
    }
    if ($('ctxCenter')) {
      $('ctxCenter').onclick = () => {
        const el = state.selectedElement || 'hook';
        const ov = getOrInitOverride(el);
        if (ov) { ov.dx = 0; drawCurrent(state.scrubT); changed(); }
      };
    }
    if ($('ctxResetElem')) {
      $('ctxResetElem').onclick = () => {
        const el = state.selectedElement || 'hook';
        const row = state.rows[state.current];
        if (el === 'media') {
          const clip = resolveTimelineAt(state.current, state.scrubT)?.clip || getClipsForRow(state.current)[state.selectedClipIdx];
          if (clip) {
            delete clip.panBiasX;
            delete clip.panBiasY;
            delete clip.zoomBias;
          }
        }
        if (row?.cfg?.layoutOverrides) delete row.cfg.layoutOverrides[el];
        drawCurrent(state.scrubT);
        syncPreviewContextMenu();
        changed();
        toast('Elemento restablecido');
      };
    }
    if ($('ctxColor')) {
      $('ctxColor').oninput = () => {
        const el = state.selectedElement || 'hook';
        const ov = getOrInitOverride(el);
        if (ov) {
          ov.color = $('ctxColor').value;
          syncQuickPreviewControls();
          renderLayerInspector();
          drawCurrent(state.scrubT);
          changed();
        }
      };
    }
    if ($('ctxScaleUp')) {
      $('ctxScaleUp').onclick = () => {
        const el = state.selectedElement || 'hook';
        const ov = getOrInitOverride(el);
        if (ov) {
          ov.scale = Number(clamp((ov.scale || 1) + 0.1, 0.5, 2.3).toFixed(2));
          renderLayerInspector();
          drawCurrent(state.scrubT);
          changed();
        }
      };
    }
    if ($('ctxScaleDown')) {
      $('ctxScaleDown').onclick = () => {
        const el = state.selectedElement || 'hook';
        const ov = getOrInitOverride(el);
        if (ov) {
          ov.scale = Number(clamp((ov.scale || 1) - 0.1, 0.5, 2.3).toFixed(2));
          renderLayerInspector();
          drawCurrent(state.scrubT);
          changed();
        }
      };
    }

    const bindCtxSelect = (domId, cfgKey, extraFn) => {
      if (!$(domId)) return;
      $(domId).onchange = () => {
        applySettingChange(cfgKey, $(domId).value);
        syncControls();
        renderLayersTimeline();
        if (extraFn) extraFn($(domId).value);
      };
    };
    bindCtxSelect('ctxStyle', 'style', () => { renderTemplateGrid(); syncPreviewContextMenu(); });
    bindCtxSelect('ctxPalette', 'palette');
    bindCtxSelect('ctxTextEffect', 'textEffect');
    bindCtxSelect('ctxTransition', 'transition');
    bindCtxSelect('ctxSceneTransition', 'sceneTransition');
    bindCtxSelect('ctxClipTransition', 'clipTransition');
    bindCtxSelect('ctxTextSfx', 'textSfx', val => {
      if (SFX && val && val !== 'none') SFX.preview(val, value(state.current, 'transition'), Number(value(state.current, 'sfxVolume') ?? 0.75));
    });
    bindCtxSelect('ctxClipSfx', 'clipSfx', val => {
      if (SFX && val && val !== 'none') SFX.preview(val, value(state.current, 'clipTransition'), Number(value(state.current, 'sfxVolume') ?? 0.75));
    });
    if ($('ctxFont')) {
      $('ctxFont').onchange = () => {
        const key = state.selectedElement === 'reveal' ? 'bodyFont' : 'font';
        applySettingChange(key, $('ctxFont').value);
        syncControls();
        renderLayersTimeline();
      };
    }
    if ($('ctxTestTextSfx')) {
      $('ctxTestTextSfx').onclick = () => {
        if (SFX) SFX.preview($('ctxTextSfx').value, value(state.current, 'transition'), Number(value(state.current, 'sfxVolume') ?? 0.75));
      };
    }
    if ($('ctxTestClipSfx')) {
      $('ctxTestClipSfx').onclick = () => {
        if (SFX) SFX.preview($('ctxClipSfx').value, value(state.current, 'clipTransition'), Number(value(state.current, 'sfxVolume') ?? 0.75));
      };
    }

    /* ============================================================
     * INSPECTOR EN LÍNEA DE TIEMPO (ETAPA 3: CLIPS Y AUDIO)
     * ============================================================ */
    if ($('layerInspClose')) {
      $('layerInspClose').onclick = () => {
        state.selectedTimelineLayer = null;
        renderLayersTimeline();
      };
    }
    const uid = pfx => `${pfx}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    function addCustomSfxAt(tSec) {
      const row = state.rows[state.current];
      if (!row) return toast('Crea o selecciona un reel primero');
      row.cfg ??= {};
      row.cfg.customSfx ??= [];
      const item = { id: uid('sfx'), time: Math.max(0, Number(tSec) || 0), preset: 'whoosh' };
      row.cfg.customSfx.push(item);
      state.selectedTimelineLayer = `sfx:${item.id}`;
      if (SFX) SFX.preview(item.preset, 'pop', Number(value(state.current, 'sfxVolume') ?? 0.75));
      renderLayersTimeline();
      changed();
      toast(`🔊 SFX agregado en ${item.time.toFixed(1)}s`);
    }

    if ($('tlAddHookBtn')) {
      $('tlAddHookBtn').onclick = () => {
        const row = state.rows[state.current];
        if (!row) return toast('Crea o selecciona un reel primero');
        const totalDur = Math.max(3, effectiveReelDuration(state.current));
        const hookT = getLayerTiming(state.current, 'hook');
        const start = clamp(Math.round((Math.max(state.scrubT, hookT.end + 0.1)) * 10) / 10, 0, Math.max(0, totalDur - 0.8));
        row.cfg ??= {};
        row.cfg.extraTexts ??= [];
        const blk = { id: uid('hk'), kind: 'hook', text: 'Nuevo gancho impactante', start, duration: Math.min(2.8, Math.max(0.8, totalDur - start)) };
        row.cfg.extraTexts.push(blk);
        state.selectedTimelineLayer = `extra:${blk.id}`;
        renderLayersTimeline();
        drawCurrent(start + 0.12);
        changed();
        toast('🔥 Gancho adicional agregado');
      };
    }

    if ($('tlAddRevealBtn')) {
      $('tlAddRevealBtn').onclick = () => {
        const row = state.rows[state.current];
        if (!row) return toast('Crea o selecciona un reel primero');
        const totalDur = Math.max(3, effectiveReelDuration(state.current));
        const revT = getLayerTiming(state.current, 'reveal');
        const start = clamp(Math.round((Math.max(state.scrubT, revT.end + 0.1)) * 10) / 10, 0, Math.max(0, totalDur - 0.8));
        row.cfg ??= {};
        row.cfg.extraTexts ??= [];
        const blk = { id: uid('rv'), kind: 'reveal', text: 'Nueva revelación o llamado a la acción', start, duration: Math.min(3.0, Math.max(0.8, totalDur - start)) };
        row.cfg.extraTexts.push(blk);
        state.selectedTimelineLayer = `extra:${blk.id}`;
        renderLayersTimeline();
        drawCurrent(start + 0.12);
        changed();
        toast('💬 Revelación adicional agregada');
      };
    }

    if ($('tlAddEmojiBtn')) {
      $('tlAddEmojiBtn').onclick = () => {
        const row = state.rows[state.current];
        if (!row) return toast('Crea o selecciona un reel primero');
        const totalDur = Math.max(3, effectiveReelDuration(state.current));
        const start = clamp(Math.round(state.scrubT * 10) / 10, 0, Math.max(0, totalDur - 0.5));
        row.cfg ??= {};
        row.cfg.stickers ??= [];
        const stk = { id: uid('em'), emoji: '✨', start, duration: Math.min(2.0, Math.max(0.5, totalDur - start)), transition: 'pop', scale: 1 };
        row.cfg.stickers.push(stk);
        state.selectedTimelineLayer = `emoji:${stk.id}`;
        renderLayersTimeline();
        drawCurrent(start + 0.15);
        changed();
        toast('😀 Emoji animado agregado');
      };
    }

    if ($('tlAutoMotionStickersBtn')) {
      $('tlAutoMotionStickersBtn').onclick = () => {
        const row = state.rows[state.current];
        if (!row) return toast('Crea o selecciona un reel primero');
        const totalDur = Math.max(3, effectiveReelDuration(state.current));
        if (!window.MotionStickers?.autoGenerateForReel) return toast('Módulo de stickers animados no cargado');
        const res = window.MotionStickers.autoGenerateForReel(row, totalDur, { replaceAuto: true });
        (res.stickers || []).forEach(s => { s.auto = false; });
        (res.sfx || []).forEach(s => { s.auto = false; });
        state.selectedTimelineLayer = res.stickers?.[0]?.id ? `emoji:${res.stickers[0].id}` : null;
        renderLayersTimeline();
        drawCurrent(0.25);
        changed();
        toast('✨ Flechas señalando, cursor haciendo click y emojis animados agregados con SFX');
      };
    }

    if ($('tlAddSfxBtn')) {
      $('tlAddSfxBtn').onclick = () => addCustomSfxAt(Math.round(state.scrubT * 10) / 10);
    }
    initMotionQuickBar();
    initUiThemeSwitch();

    if ($('cutInsertMediaBtn')) {
      $('cutInsertMediaBtn').onclick = () => {
        if (!Number.isInteger(state.editingCutIdx)) return;
        state.insertClipAtIdx = state.editingCutIdx;
        if ($('cutTxPopover')) $('cutTxPopover').hidden = true;
        if ($('addMediaClipToReelBtn')) $('addMediaClipToReelBtn').click();
      };
    }

    if ($('layerInspDeleteBtn')) {
      $('layerInspDeleteBtn').onclick = () => deleteTimelineItem(state.selectedTimelineLayer);
    }

    const getActiveLayerObj = () => {
      const key = state.selectedTimelineLayer;
      const row = state.rows[state.current];
      if (!key || !row) return { key, row, type: null, obj: null };
      if (key.startsWith('audio:')) return { key, row, type: 'audio', obj: null };
      if (key.startsWith('sub:')) return { key, row, type: 'sub', obj: window.StudioAudio?.findSubtitle?.(key) };
      if (key.startsWith('ks:')) return { key, row, type: 'ks', obj: (row.cfg?.ksElements || []).find(x => `ks:${x.id}` === key) };
      if (key.startsWith('beat:')) return { key, row, type: 'beat', obj: window.StudioItems.find(key) };
      if (key.startsWith('extra:')) return { key, row, type: 'extra', obj: (row.cfg?.extraTexts || []).find(x => `extra:${x.id}` === key) };
      if (key.startsWith('template:')) return { key, row, type: 'template', obj: (row.cfg?.templateSegments || []).find(x => `template:${x.id}` === key) };
      if (key.startsWith('emoji:')) return { key, row, type: 'emoji', obj: (row.cfg?.stickers || []).find(x => `emoji:${x.id}` === key) };
      if (key.startsWith('sfx:')) return { key, row, type: 'sfx', obj: (row.cfg?.customSfx || []).find(x => `sfx:${x.id}` === key) };
      if (key.startsWith('dynamicfx:')) return { key, row, type: 'dynamicfx', obj: (row.cfg?.dynamicFx || []).find(x => `dynamicfx:${x.id}` === key) };
      return { key, row, type: 'base', obj: null };
    };

    if ($('tlLayerText')) {
      // El bot aprende de cada corrección: se compara el texto al entrar y al salir del campo.
      let learnBefore = null;
      $('tlLayerText').addEventListener('focus', () => { learnBefore = $('tlLayerText').value; });
      $('tlLayerText').addEventListener('change', () => {
        const { key, type } = getActiveLayerObj();
        const after = $('tlLayerText').value;
        if (learnBefore != null && (['extra', 'beat', 'ks'].includes(type) || key === 'hook')) {
          window.ReelBrain?.learnFromEdit?.({ field: key === 'hook' ? 'hook' : 'screen', before: learnBefore, after });
        }
        learnBefore = after;
      });
      $('tlLayerText').oninput = () => {
        const { key, row, type, obj } = getActiveLayerObj();
        if (!key || !row) return;
        if ((type === 'extra' || type === 'beat' || type === 'ks' || type === 'sub') && obj) {
          obj.text = $('tlLayerText').value;
        } else if (type === 'dynamicfx' && obj) {
          obj.title = $('tlLayerText').value;
        } else if (key === 'watermark') {
          state.handle = $('tlLayerText').value;
          $('handle').value = state.handle;
          $('profileAvatar').textContent = (state.handle.replace(/^@/, '')[0] || '@').toUpperCase();
        } else if (['hook', 'reveal', 'badge'].includes(key)) {
          row[key] = $('tlLayerText').value;
          syncEditorFields();
          renderList();
        }
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    }

    if ($('tlMotionFxSelect')) {
      $('tlMotionFxSelect').onchange = () => {
        const { type, obj } = getActiveLayerObj();
        if (type !== 'dynamicfx' || !obj) return;
        const next = window.DynamicFX?.byId?.[$('tlMotionFxSelect').value];
        if (!next) return;
        const oldPreset = obj.preset;
        obj.preset = next.id;
        obj.modelId = next.id;
        // Los modelos nuevos reciben sólo los textos que no eran valores
        // predeterminados del modelo anterior; el contenido del usuario se conserva.
        if (!obj.title || obj.title === window.DynamicFX?.byId?.[oldPreset]?.defaults?.title) obj.title = next.defaults?.title || obj.title;
        if (!obj.subtitle || obj.subtitle === window.DynamicFX?.byId?.[oldPreset]?.defaults?.subtitle) obj.subtitle = next.defaults?.subtitle || obj.subtitle;
        if (!obj.value || obj.value === window.DynamicFX?.byId?.[oldPreset]?.defaults?.value) obj.value = next.defaults?.value || obj.value;
        if (!obj.badge || obj.badge === window.DynamicFX?.byId?.[oldPreset]?.defaults?.badge) obj.badge = next.defaults?.badge || obj.badge;
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
        toast(`✨ Modelo Motion cambiado a ${next.label || next.id}`);
      };
    }

    // Contenido completo de los modelos Motion Studio: cada tarjeta expone sus
    // cuatro campos visuales (encabezado, secundario, dato/CTA y sello).
    [['tlMotionTitle', 'title'], ['tlMotionSubtitle', 'subtitle'], ['tlMotionValue', 'value'], ['tlMotionBadge', 'badge']].forEach(([id, prop]) => {
      const input = $(id);
      if (!input) return;
      input.oninput = () => {
        const { type, obj } = getActiveLayerObj();
        if (type !== 'dynamicfx' || !obj) return;
        obj[prop] = input.value;
        drawCurrent(state.scrubT);
        changed();
      };
    });

    if ($('tlLayerMotionPreset')) {
      $('tlLayerMotionPreset').onchange = () => {
        const { type, obj } = getActiveLayerObj();
        if (type !== 'emoji' || !obj) return;
        const presetId = $('tlLayerMotionPreset').value;
        obj.motionPreset = presetId || '';
        const item = window.MotionStickers?.byId?.[presetId];
        if (item) {
          obj.emoji = item.emoji || obj.emoji;
          if (item.anim) obj.anim = item.anim;
          if ($('tlLayerEmoji')) $('tlLayerEmoji').value = obj.emoji;
        }
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    }

    if ($('tlLayerEmoji')) {
      $('tlLayerEmoji').oninput = () => {
        const { type, obj } = getActiveLayerObj();
        if (!['emoji', 'beat'].includes(type) || !obj) return;
        obj.emoji = $('tlLayerEmoji').value.trim() || '✨';
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    }
    // Estilo, fondo y posición de los mensajes dinámicos
    const editBeat = fn => {
      const { type, obj } = getActiveLayerObj();
      if (type !== 'beat' || !obj) return;
      fn(obj);
      renderLayersTimeline();
      drawCurrent(state.scrubT);
      changed();
    };
    $('tlBeatSkin')?.addEventListener('change', () => editBeat(o => { o.skin = $('tlBeatSkin').value; }));
    $('tlBeatBg')?.addEventListener('input', () => editBeat(o => { o.bg = $('tlBeatBg').value; }));
    $('tlBeatBgAuto')?.addEventListener('click', () => editBeat(o => { delete o.bg; }));
    $('tlBeatPos')?.addEventListener('change', () => editBeat(o => { if ($('tlBeatPos').value !== '') { o.zone = Number($('tlBeatPos').value); o.dy = 0; } }));
    $('tlBeatAlign')?.addEventListener('change', () => editBeat(o => { o.align = $('tlBeatAlign').value; o.dx = 0; }));
    $('tlBeatShuffle')?.addEventListener('click', () => {
      const RD = window.ReelDynamics;
      const row = state.rows[state.current];
      if (!row || !RD || !window.StudioItems) return;
      const list = window.StudioItems.materializeBeats(state.current);
      const pick = arr => arr[Math.floor(Math.random() * arr.length)];
      const mainSkin = pick(RD.SKINS).id;
      list.forEach(b => {
        b.skin = b.kind === 'cta' ? pick(RD.BUTTONS).id : (Math.random() < 0.7 ? mainSkin : pick(RD.SKINS).id);
        b.zone = Math.floor(Math.random() * RD.ZONES.length);
        b.align = pick(RD.ALIGNS);
        b.dx = 0; b.dy = 0;
      });
      renderLayersTimeline();
      drawCurrent(state.scrubT);
      changed();
      toast('🎲 Mensajes variados: nuevos estilos y posiciones');
    });

    document.querySelectorAll('.emoji-pick-btn').forEach(btn => {
      btn.onclick = () => {
        const { type, obj } = getActiveLayerObj();
        if (!['emoji', 'beat'].includes(type) || !obj) return;
        obj.emoji = btn.dataset.emoji || '✨';
        if ($('tlLayerEmoji')) $('tlLayerEmoji').value = obj.emoji;
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    });

    if ($('tlLayerSfxSelect')) {
      $('tlLayerSfxSelect').onchange = () => {
        const { type, obj } = getActiveLayerObj();
        if (type !== 'sfx' || !obj) return;
        obj.preset = $('tlLayerSfxSelect').value;
        if (SFX) SFX.preview(obj.preset, 'pop', Number(value(state.current, 'sfxVolume') ?? 0.75));
        renderLayersTimeline();
        changed();
      };
    }
    if ($('tlLayerSfxTestBtn')) {
      $('tlLayerSfxTestBtn').onclick = () => {
        const { type, obj } = getActiveLayerObj();
        const preset = (type === 'sfx' && obj) ? obj.preset : ($('tlLayerSfxSelect')?.value || 'whoosh');
        if (SFX) SFX.preview(preset, 'pop', Number(value(state.current, 'sfxVolume') ?? 0.75));
      };
    }

    if ($('tlLayerFont')) {
      $('tlLayerFont').onchange = () => {
        const { key, row, type, obj } = getActiveLayerObj();
        const val = $('tlLayerFont').value;
        if ((type === 'extra' || type === 'ks') && obj) {
          obj.font = val;
        } else if (key === 'hook' || key === 'reveal') {
          row.cfg ??= {};
          const sk = key === 'hook' ? 'hookStyle' : 'revealStyle';
          row.cfg[sk] = { ...(row.cfg[sk] || {}), font: val };
        } else {
          applySettingChange(key === 'reveal' ? 'bodyFont' : 'font', val);
          syncControls();
        }
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('tlLayerEffect')) {
      $('tlLayerEffect').onchange = () => {
        const { key, row, type, obj } = getActiveLayerObj();
        const val = $('tlLayerEffect').value;
        if (type === 'extra' && obj) {
          obj.textEffect = val;
        } else if (key === 'hook' || key === 'reveal') {
          row.cfg ??= {};
          const sk = key === 'hook' ? 'hookStyle' : 'revealStyle';
          row.cfg[sk] = { ...(row.cfg[sk] || {}), textEffect: val };
        } else {
          applySettingChange('textEffect', val);
          syncControls();
        }
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('tlLayerTransition')) {
      $('tlLayerTransition').onchange = () => {
        const { key, row, type, obj } = getActiveLayerObj();
        const val = $('tlLayerTransition').value;
        if (type === 'extra' && obj) {
          obj.transition = val;
        } else if (type === 'template' && obj) {
          obj.transition = val;
        } else if (type === 'ks' && obj) {
          obj.anim = val;
        } else if (type === 'emoji' && obj) {
          obj.transition = val;
        } else if (key === 'hook' || key === 'reveal') {
          row.cfg ??= {};
          const sk = key === 'hook' ? 'hookStyle' : 'revealStyle';
          row.cfg[sk] = { ...(row.cfg[sk] || {}), transition: val };
        } else {
          applySettingChange('transition', val);
          syncControls();
        }
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('tlLayerColor')) {
      $('tlLayerColor').oninput = () => {
        const { key, row, type, obj } = getActiveLayerObj();
        if (!key || !row) return;
        if ((type === 'extra' || type === 'ks') && obj) {
          obj.color = $('tlLayerColor').value;
        } else if (key === 'hook' || key === 'reveal') {
          row.cfg ??= {};
          const sk = key === 'hook' ? 'hookStyle' : 'revealStyle';
          row.cfg[sk] = { ...(row.cfg[sk] || {}), color: $('tlLayerColor').value };
        } else {
          const ov = getOrInitOverride(key);
          if (ov) ov.color = $('tlLayerColor').value;
        }
        syncQuickPreviewControls();
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('tlLayerScale')) {
      $('tlLayerScale').oninput = () => {
        const { key, row, type, obj } = getActiveLayerObj();
        if (!key || !row) return;
        const sc = Number($('tlLayerScale').value) || 1;
        if ((type === 'extra' || type === 'emoji' || type === 'beat' || type === 'ks' || type === 'dynamicfx') && obj) {
          obj.scale = sc;
        } else if (key === 'hook' || key === 'reveal') {
          row.cfg ??= {};
          const sk = key === 'hook' ? 'hookStyle' : 'revealStyle';
          row.cfg[sk] = { ...(row.cfg[sk] || {}), scale: sc };
        } else {
          const ov = getOrInitOverride(key);
          if (ov) ov.scale = sc;
        }
        if ($('tlLayerScaleVal')) $('tlLayerScaleVal').textContent = `${sc.toFixed(2)}×`;
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('tlLayerStart')) {
      $('tlLayerStart').oninput = () => {
        const { key, row, type, obj } = getActiveLayerObj();
        if (!row) return;
        const val = Number($('tlLayerStart').value) || 0;
        if (type === 'audio') {
          window.StudioAudio.editSelected('start', val);
        } else if (type === 'sub' && obj) {
          const prevDur = Math.max(0.2, (Number(obj.end) || 0) - (Number(obj.start) || 0));
          obj.start = Math.round(val * 100) / 100;
          obj.end = Math.round((obj.start + prevDur) * 100) / 100;
        } else if ((type === 'extra' || type === 'template' || type === 'beat' || type === 'emoji' || type === 'ks' || type === 'dynamicfx') && obj) {
          obj.start = val;
        } else if (type === 'sfx' && obj) {
          obj.time = val;
        } else if (['hook', 'reveal', 'badge', 'watermark', 'logo'].includes(key)) {
          row.cfg ??= {};
          row.cfg[`${key}Start`] = val;
        } else return;
        if ($('tlLayerStartVal')) $('tlLayerStartVal').textContent = `${val.toFixed(1)}s`;
        renderLayersTimeline();
        drawCurrent(val + 0.12);
        changed();
      };
    }
    if ($('tlLayerDuration')) {
      $('tlLayerDuration').oninput = () => {
        const { key, row, type, obj } = getActiveLayerObj();
        if (!row) return;
        const val = Math.max(0.3, Number($('tlLayerDuration').value) || 2);
        if (type === 'audio') {
          window.StudioAudio.editSelected('dur', val);
        } else if (type === 'sub' && obj) {
          obj.end = Math.round(((Number(obj.start) || 0) + Math.max(0.2, val)) * 100) / 100;
        } else if ((type === 'beat' || type === 'ks' || type === 'dynamicfx') && obj) {
          obj.dur = val;
        } else if ((type === 'extra' || type === 'template') && obj) {
          obj.duration = val;
        } else if (type === 'emoji' && obj) {
          obj.duration = val;
        } else if (['hook', 'reveal', 'badge', 'watermark', 'logo'].includes(key)) {
          row.cfg ??= {};
          row.cfg[`${key}Duration`] = val;
        } else return;
        if ($('tlLayerDurVal')) $('tlLayerDurVal').textContent = `${val.toFixed(1)}s`;
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('layerInspResetTiming')) {
      $('layerInspResetTiming').onclick = () => {
        const key = state.selectedTimelineLayer;
        const row = state.rows[state.current];
        if (!row || !row.cfg) return;
        if (['hook', 'reveal', 'badge', 'watermark', 'logo'].includes(key)) {
          delete row.cfg[`${key}Start`];
          delete row.cfg[`${key}Duration`];
        }
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
        toast('Tiempos automáticos restablecidos');
      };
    }

    if ($('tlPlayBtn')) {
      $('tlPlayBtn').onclick = () => startPreview();
    }
    const getTlZoomOffset = () => (window.innerWidth <= 720 ? 116 : 156);
    const setTimelineZoom = (nextZoom) => {
      const box = $('layersTimeline');
      const total = Math.max(3, effectiveReelDuration(state.current) || 8);
      const ratio = clamp((Number(state.scrubT) || 0) / total, 0, 1);
      state.tlZoom = clamp(Math.round(Number(nextZoom) * 4) / 4, 1, 20);
      renderLayersTimeline();
      if (box) {
        const laneW = Math.max(200, box.scrollWidth - getTlZoomOffset());
        box.scrollLeft = Math.max(0, ratio * laneW - box.clientWidth * 0.45);
      }
    };
    if ($('tlZoomOutBtn')) $('tlZoomOutBtn').onclick = () => setTimelineZoom((Number(state.tlZoom) || 1) - ((state.tlZoom || 1) > 4 ? 1 : 0.5));
    if ($('tlZoomInBtn')) $('tlZoomInBtn').onclick = () => setTimelineZoom((Number(state.tlZoom) || 1) + ((state.tlZoom || 1) >= 4 ? 1 : 0.5));
    if ($('tlZoomFitBtn')) $('tlZoomFitBtn').onclick = () => {
      state.tlZoom = 1;
      renderLayersTimeline();
      const box = $('layersTimeline');
      if (box) box.scrollLeft = 0;
    };
    if ($('tlZoomRange')) {
      $('tlZoomRange').oninput = e => setTimelineZoom(e.target.value);
    }
    if ($('layersTimeline')) {
      $('layersTimeline').addEventListener('wheel', e => {
        if (e.altKey) return; // Alt + rueda permite scroll vertical normal
        if (e.shiftKey) {
          // Shift + rueda desplaza horizontalmente
          e.preventDefault();
          $('layersTimeline').scrollLeft += e.deltaY || e.deltaX;
          return;
        }
        const box = $('layersTimeline');
        const hasVertScroll = box.scrollHeight > box.clientHeight + 4;
        if (!e.ctrlKey && !e.metaKey && hasVertScroll) {
          return; // con muchas filas, rueda sola hace scroll vertical; Ctrl/Cmd + rueda hace zoom
        }
        if (Math.abs(e.deltaY) > 0) {
          e.preventDefault();
          const offset = getTlZoomOffset();
          const rect = box.getBoundingClientRect();
          const cursorX = clamp(e.clientX - rect.left - offset, 0, Math.max(1, box.clientWidth - offset));
          const oldLaneW = Math.max(200, box.scrollWidth - offset);
          const anchorRatio = clamp((box.scrollLeft + cursorX) / oldLaneW, 0, 1);
          const curZoom = Number(state.tlZoom) || 1;
          const factor = e.deltaY < 0 ? 1.22 : (1 / 1.22);
          state.tlZoom = clamp(Math.round(curZoom * factor * 4) / 4, 1, 20);
          if (state.tlZoom === curZoom) {
            state.tlZoom = clamp(curZoom + (e.deltaY < 0 ? 0.25 : -0.25), 1, 20);
          }
          renderLayersTimeline();
          const newLaneW = Math.max(200, box.scrollWidth - offset);
          box.scrollLeft = Math.max(0, anchorRatio * newLaneW - cursorX);
        }
      }, { passive: false });

      // Pan con click derecho (y cursor de manito) cuando la línea de tiempo tiene zoom o scroll
      {
        const tlBox = $('layersTimeline');
        let tlJustPanned = false;
        tlBox.addEventListener('pointerdown', e => {
          if (e.button !== 2) return;
          const canPan = (Number(state.tlZoom) || 1) > 1
            || tlBox.scrollWidth > tlBox.clientWidth + 2
            || tlBox.scrollHeight > tlBox.clientHeight + 2;
          if (!canPan) return;
          e.preventDefault();
          e.stopPropagation();
          const startX = e.clientX;
          const startY = e.clientY;
          const startSL = tlBox.scrollLeft;
          const startST = tlBox.scrollTop;
          tlJustPanned = false;
          tlBox.classList.add('is-panning');
          try { tlBox.setPointerCapture(e.pointerId); } catch (_) {}
          const onMove = mv => {
            const dx = mv.clientX - startX;
            const dy = mv.clientY - startY;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) tlJustPanned = true;
            tlBox.scrollLeft = startSL - dx;
            tlBox.scrollTop = startST - dy;
          };
          const endPan = () => {
            tlBox.classList.remove('is-panning');
            try { tlBox.releasePointerCapture(e.pointerId); } catch (_) {}
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', endPan);
            window.removeEventListener('pointercancel', endPan);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', endPan);
          window.addEventListener('pointercancel', endPan);
        });
        tlBox.addEventListener('contextmenu', e => {
          if (tlJustPanned || (Number(state.tlZoom) || 1) > 1) {
            e.preventDefault();
            tlJustPanned = false;
          }
        });
      }
    }
    if ($('tlResetTimingsBtn')) {
      $('tlResetTimingsBtn').onclick = () => {
        const row = state.rows[state.current];
        if (!row) return;
        row.cfg = row.cfg || {};
        delete row.cfg.hookStart;
        delete row.cfg.hookDuration;
        delete row.cfg.revealStart;
        delete row.cfg.revealDuration;
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
        toast('Tiempos automáticos restablecidos');
      };
    }
    $('tlSplitAudioBtn').onclick = () => window.StudioAudio.splitSelected();
    $('tlLayerSrc').oninput = () => {
      window.StudioAudio.editSelected('srcIn', $('tlLayerSrc').value);
    };
    const setClipSpeed = val => {
      const clip = ensureRowClips(state.current)[state.selectedClipIdx];
      if (!clip || clip.type !== 'video') return;
      clip.speed = clamp(Number(val) || 1, 0.25, 3);
      if (Math.abs(clip.speed - 1) < 0.01) delete clip.speed;
      renderClipTrimmer();
      renderClipTimeline();
      updateTimeUI(state.scrubT);
      drawCurrent(state.scrubT);
      changed();
    };
    if ($('clipSpeed')) $('clipSpeed').oninput = () => setClipSpeed($('clipSpeed').value);
    document.querySelectorAll('#clipSpeedPresets [data-cs]').forEach(b => { b.onclick = () => setClipSpeed(b.dataset.cs); });
    if ($('clipSpeedAll')) $('clipSpeedAll').onclick = () => {
      const val = clamp(Number($('clipSpeed').value) || 1, 0.25, 3);
      ensureRowClips(state.current).forEach(c => { if (c.type === 'video') { if (Math.abs(val - 1) < 0.01) delete c.speed; else c.speed = val; } });
      renderClipTrimmer(); renderClipTimeline(); updateTimeUI(state.scrubT); drawCurrent(state.scrubT); changed();
      toast(`Velocidad ${val}× en todos los videos de este reel`);
    };
    $('clipVolume').oninput = () => {
      const clip = ensureRowClips(state.current)[state.selectedClipIdx];
      if (!clip) return;
      clip.volume = Number($('clipVolume').value);
      $('clipVolumeVal').textContent = `${Math.round(clip.volume * 100)}%`;
      if (clip.muted && clip.volume > 0) { delete clip.muted; renderClipTrimmer(); renderClipTimeline(); changed(); }
      drawCurrent(state.scrubT);
    };
    if ($('clipMuteBtn')) $('clipMuteBtn').onclick = () => {
      const clip = ensureRowClips(state.current)[state.selectedClipIdx];
      if (!clip || clip.type !== 'video') return;
      if (clip.muted && clip.keepAudio !== true) delete clip.muted; else { clip.muted = true; if (clip.keepAudio === true) delete clip.keepAudio; }
      renderClipTrimmer();
      renderClipTimeline();
      drawCurrent(state.scrubT);
      changed();
    };
    if ($('tlSplitAtPlayheadBtn')) {
      $('tlSplitAtPlayheadBtn').onclick = () => {
        if (state.selectedTimelineLayer?.startsWith('audio:')) return window.StudioAudio.splitSelected();
        const clips = getClipsForRow(state.current);
        if (!clips.length) {
          toast('Agrega un clip de video primero para poder dividirlo.');
          return;
        }
        const speed = Number(value(state.current, 'speed')) || 1;
        let acc = 0;
        let targetIdx = -1;
        let localOffset = 0;
        for (let idx = 0; idx < clips.length; idx++) {
          const eff = clipEffectiveDuration(clips[idx], speed);
          if (state.scrubT >= acc && state.scrubT <= acc + eff) {
            targetIdx = idx;
            localOffset = state.scrubT - acc;
            break;
          }
          acc += eff;
        }
        if (targetIdx < 0 || clips[targetIdx]?.type !== 'video') {
          toast('Sitúa el cabezal sobre un clip de video para dividirlo.');
          return;
        }
        const clip = clips[targetIdx];
        state.selectedClipIdx = targetIdx;
        state.trimPlayheadSec = (Number(clip.trimStart) || 0) + localOffset * speed * clipSpeedOf(clip);
        splitSelectedClip();
      };
    }
    if ($('cutTxClose')) {
      $('cutTxClose').onclick = () => {
        if ($('cutTxPopover')) $('cutTxPopover').hidden = true;
      };
    }
    if ($('cutTxSelect')) {
      $('cutTxSelect').onchange = () => {
        const row = state.rows[state.current];
        const idx = state.editingCutIdx;
        if (!row?.clips?.[idx]) return;
        if ($('cutTxSelect').value) row.clips[idx].transition = $('cutTxSelect').value;
        else delete row.clips[idx].transition;
        renderClipTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('cutTxDur')) {
      $('cutTxDur').oninput = () => {
        const row = state.rows[state.current];
        const idx = state.editingCutIdx;
        if (!row?.clips?.[idx]) return;
        const d = clamp(Number($('cutTxDur').value) || CLIP_TX_DURATION, 0.25, 2.0);
        row.clips[idx].transitionDur = d;
        if ($('cutTxDurVal')) $('cutTxDurVal').textContent = `${d.toFixed(2)}s`;
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('cutSfxSelect')) {
      $('cutSfxSelect').onchange = () => {
        const row = state.rows[state.current];
        const idx = state.editingCutIdx;
        if (!row?.clips?.[idx]) return;
        if ($('cutSfxSelect').value) row.clips[idx].sfx = $('cutSfxSelect').value;
        else delete row.clips[idx].sfx;
        const sfxId = row.clips[idx].sfx || value(state.current, 'clipSfx') || 'auto';
        const txId = row.clips[idx].transition || value(state.current, 'clipTransition') || 'crossfade';
        if (SFX && sfxId !== 'none') SFX.preview(sfxId, txId, Number(value(state.current, 'sfxVolume') ?? 0.75));
        renderClipTimeline();
        changed();
      };
    }
    if ($('cutSfxTestBtn')) {
      $('cutSfxTestBtn').onclick = () => {
        const row = state.rows[state.current];
        const idx = state.editingCutIdx;
        const clip = row?.clips?.[idx];
        const sfxId = clip?.sfx || value(state.current, 'clipSfx') || 'auto';
        const txId = clip?.transition || value(state.current, 'clipTransition') || 'crossfade';
        if (SFX && sfxId !== 'none') SFX.preview(sfxId, txId, Number(value(state.current, 'sfxVolume') ?? 0.75));
      };
    }
  }

  function setupTrimmerInteraction() {
    const track = $('trimTrack');
    const hStart = $('trimHandleStart');
    const hEnd = $('trimHandleEnd');
    if (!track || !hStart || !hEnd) return;

    let trimDrag = null; // 'start' | 'end' | 'playhead'

    const secFromPointer = e => {
      const clips = getClipsForRow(state.current);
      const clip = clips[state.selectedClipIdx];
      const fullDur = Math.max(1, clipSourceDuration(clip));
      const rect = track.getBoundingClientRect();
      const frac = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      return Number((frac * fullDur).toFixed(2));
    };

    const previewVideoAtSec = sec => {
      const clips = getClipsForRow(state.current);
      const clip = clips[state.selectedClipIdx];
      if (!clip || clip.type !== 'video') return;
      const v = state.videos[clip.mediaIndex];
      if (!v) return;
      if (state.activeVideoUrl !== v.url) {
        loadVideoUrl(v.url, Number(value(state.current, 'speed')) || 1, sec).then(() => drawCurrent(state.scrubT));
      } else if (video.readyState >= 2) {
        try { video.currentTime = sec; } catch (_) {}
        drawCurrent(state.scrubT);
      }
    };

    const startDrag = (mode, e) => {
      e.stopPropagation();
      if (!state.rows.length) return;
      if (state.playing) cancelPlay();
      trimDrag = mode;
      track.setPointerCapture(e.pointerId);
      onMove(e);
    };

    const onMove = e => {
      if (!trimDrag) return;
      const clips = ensureRowClips(state.current);
      const clip = clips[state.selectedClipIdx];
      if (!clip || clip.type !== 'video') return;
      const fullDur = Math.max(1, clipSourceDuration(clip));
      const curStart = clamp(Number(clip.trimStart) || 0, 0, Math.max(0, fullDur - 0.3));
      const curEnd = clamp(Number(clip.trimEnd) > 0 ? Number(clip.trimEnd) : fullDur, curStart + 0.3, fullDur);
      const sec = secFromPointer(e);

      if (trimDrag === 'start') {
        clip.trimStart = clamp(sec, 0, Math.max(0, curEnd - 0.35));
        state.trimPlayheadSec = clip.trimStart;
        previewVideoAtSec(clip.trimStart);
      } else if (trimDrag === 'end') {
        clip.trimEnd = clamp(sec, Math.min(fullDur, curStart + 0.35), fullDur);
        state.trimPlayheadSec = clip.trimEnd;
        previewVideoAtSec(clip.trimEnd);
      } else if (trimDrag === 'playhead') {
        state.trimPlayheadSec = clamp(sec, curStart, curEnd);
        previewVideoAtSec(state.trimPlayheadSec);
      }
      renderClipTimeline();
      updateTimeUI(state.scrubT);
    };

    const onEnd = e => {
      if (!trimDrag) return;
      trimDrag = null;
      try { track.releasePointerCapture(e.pointerId); } catch (_) {}
      renderList();
      changed();
    };

    hStart.addEventListener('pointerdown', e => startDrag('start', e));
    hEnd.addEventListener('pointerdown', e => startDrag('end', e));
    track.addEventListener('pointerdown', e => startDrag('playhead', e));
    track.addEventListener('pointermove', onMove);
    track.addEventListener('pointerup', onEnd);
    track.addEventListener('pointercancel', onEnd);
  }

  /* Tabs & Workspace Stage Navigation */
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

    const wsBtns = [...document.querySelectorAll('.ws-step-btn')];
    wsBtns.forEach(btn => {
      btn.onclick = () => {
        if (btn.dataset.wsTarget) activateWorkspaceStep(btn.dataset.wsTarget);
      };
    });

    // Cerrar menús desplegables y popovers al hacer clic fuera o elegir una acción
    document.addEventListener('click', e => {
      document.querySelectorAll('details.menu-dropdown[open], details.quick-style-popover[open]').forEach(d => {
        if (!d.contains(e.target)) d.open = false;
      });
    });
    document.querySelectorAll('details.menu-dropdown .dropdown-panel button').forEach(btn => {
      btn.addEventListener('click', () => {
        const parent = btn.closest('details.menu-dropdown');
        if (parent) parent.open = false;
      });
    });
  }

  /* Event Bindings */
  function bindEvents() {
    setupTabs();
    setupDirectCanvasInteraction();
    setupTrimmerInteraction();

    const settingInputs = [
      ['style', 'style'],
      ['palette', 'palette'],
      ['font', 'font'],
      ['bodyFont', 'bodyFont'],
      ['textMode', 'textMode'],
      ['textEffect', 'textEffect'],
      ['transition', 'transition'],
      ['framing', 'framing'],
      ['cameraMotion', 'cameraMotion'],
      ['sceneTransition', 'sceneTransition'],
      ['clipTransition', 'clipTransition'],
      ['clipTransitionDur', 'clipTransitionDur'],
      ['clipSfx', 'clipSfx'],
      ['textSfx', 'textSfx'],
      ['sfxVolume', 'sfxVolume'],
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
    let applyingAutoDuration = false;
    for (const [domId, key] of settingInputs) {
      $(domId).addEventListener('input', () => {
        applySettingChange(key, $(domId).value);
        if (key === 'duration' && !applyingAutoDuration) {
          state.rows.forEach(r => { if (r.cfg?.durationMode === 'auto') r.cfg.durationMode = 'manual'; });
        }
      });
    }
    // Botones rápidos de velocidad (0.75× · 1× · 1.25× · 1.5× · 2×)
    document.querySelectorAll('#speedPresets [data-speed]').forEach(b => {
      b.onclick = () => {
        $('speed').value = b.dataset.speed;
        $('speed').dispatchEvent(new Event('input'));
        updateLabels();
      };
    });
    // Botones rápidos de duración (10 s · 20 s · 30 s · 45 s · 60 s · Auto guion)
    document.querySelectorAll('#durationPresets [data-dur]').forEach(b => {
      b.onclick = () => {
        let val = Number(b.dataset.dur);
        if (b.dataset.dur === 'auto') {
          const r = state.rows[state.current] || {};
          const fullTxt = r.voiceover || [r.hook, r.hook2, ...(r.messages || []), r.problem, r.development, r.value, r.solution, r.reveal, r.question, r.cta].filter(Boolean).join(' ');
          const words = String(fullTxt || '').trim().split(/\s+/).filter(Boolean).length;
          val = clamp(Math.round(words / 2.3 + 3), 10, 60);
        }
        $('duration').value = String(clamp(val, 5, 60));
        applyingAutoDuration = b.dataset.dur === 'auto';
        $('duration').dispatchEvent(new Event('input'));
        applyingAutoDuration = false;
        if (b.dataset.dur === 'auto') state.rows.forEach(r => { r.cfg ??= {}; r.cfg.durationMode = 'auto'; });
        updateLabels();
      };
    });

    // Atajos rápidos de Fuente y Transición directamente bajo la vista previa
    const stepSelect = (selEl, delta) => {
      const n = selEl.options.length;
      if (!n) return;
      selEl.selectedIndex = (selEl.selectedIndex + delta + n) % n;
      selEl.dispatchEvent(new Event('change'));
    };

    if ($('quickFont')) {
      const applyQuickFont = () => {
        const key = state.selectedElement === 'reveal' ? 'bodyFont' : 'font';
        applySettingChange(key, $('quickFont').value);
        syncControls();
      };
      $('quickFont').addEventListener('change', applyQuickFont);
      if ($('quickFontPrev')) $('quickFontPrev').onclick = () => stepSelect($('quickFont'), -1);
      if ($('quickFontNext')) $('quickFontNext').onclick = () => stepSelect($('quickFont'), 1);
    }

    if ($('quickTransition')) {
      const applyQuickTx = () => {
        const hasClips = Boolean(state.rows[state.current]?.clips?.length > 1);
        const key = hasClips ? 'clipTransition' : 'transition';
        const val = $('quickTransition').value;
        applySettingChange(key, val);
        syncControls();
        if (hasClips && SFX) {
          SFX.preview(value(state.current, 'clipSfx') || 'auto', val, Number(value(state.current, 'sfxVolume') ?? 0.75));
        }
      };
      $('quickTransition').addEventListener('change', applyQuickTx);
      if ($('quickTxPrev')) $('quickTxPrev').onclick = () => stepSelect($('quickTransition'), -1);
      if ($('quickTxNext')) $('quickTxNext').onclick = () => stepSelect($('quickTransition'), 1);
    }

    $('testClipSfx').onclick = () => {
      if (!SFX) return;
      const sfxId = $('clipSfx').value;
      const txId = $('clipTransition').value;
      const vol = Number($('sfxVolume').value);
      SFX.preview(sfxId, txId, vol);
    };

    $('clipSfx').addEventListener('change', () => {
      if (SFX && $('clipSfx').value !== 'none') {
        SFX.preview($('clipSfx').value, $('clipTransition').value, Number($('sfxVolume').value));
      }
    });

    $('uppercaseHook').onchange = () => applySettingChange('uppercaseHook', $('uppercaseHook').checked);
    $('progressBar').onchange = () => applySettingChange('progressBar', $('progressBar').checked);

    $('rotate').onchange = () => {
      state.rotate = $('rotate').checked;
      syncControls();
      renderList();
      drawCurrent(state.scrubT);
      changed();
    };

    // Favoritas y filtro de galería
    $('onlyFavorites').onchange = () => {
      if ($('onlyFavorites').checked && !state.favorites.length) {
        $('onlyFavorites').checked = false;
        toast('Primero marca al menos una plantilla con ★ (o pulsa "★ Sugerir 6 de lujo")');
        return;
      }
      state.onlyFavorites = $('onlyFavorites').checked;
      if (state.onlyFavorites) {
        state.rotate = true;
        clearAutoStyleOverrides();
      }
      syncControls();
      renderList();
      drawCurrent(state.scrubT);
      changed();
      if (state.onlyFavorites) {
        toast(`Todos los reels usarán solo tus ${state.favorites.length} plantilla(s) favorita(s) ★`);
      }
    };

    $('filterAllTpl').onclick = () => { state.tplFilter = 'all'; renderTemplateGrid(); };
    if ($('filterViralTpl')) $('filterViralTpl').onclick = () => { state.tplFilter = 'viral'; renderTemplateGrid(); };
    if ($('filterEditorialTpl')) $('filterEditorialTpl').onclick = () => { state.tplFilter = 'editorial'; renderTemplateGrid(); };
    if ($('filterCardsTpl')) $('filterCardsTpl').onclick = () => { state.tplFilter = 'cards'; renderTemplateGrid(); };
    if ($('filterCreativeTpl')) $('filterCreativeTpl').onclick = () => { state.tplFilter = 'creative'; renderTemplateGrid(); };
    if ($('filterCinemaTpl')) $('filterCinemaTpl').onclick = () => { state.tplFilter = 'cinema'; renderTemplateGrid(); };
    if ($('filterKsTpl')) $('filterKsTpl').onclick = () => { state.tplFilter = 'ks'; renderTemplateGrid(); };
    $('filterFavTpl').onclick = () => { state.tplFilter = 'fav'; renderTemplateGrid(); };

    $('seedFavsBtn').onclick = () => {
      state.favorites = [...new Set([...state.favorites, ...FLAGSHIP_FAVORITES])];
      state.onlyFavorites = true;
      state.rotate = true;
      persistFavorites();
      clearAutoStyleOverrides();
      syncControls();
      renderList();
      drawCurrent(state.scrubT);
      changed();
      toast('6 plantillas de lujo marcadas con ★ y activadas para el lote');
    };

    $('clearFavsBtn').onclick = () => {
      state.favorites = [];
      state.onlyFavorites = false;
      state.tplFilter = 'all';
      persistFavorites();
      syncControls();
      renderList();
      drawCurrent(state.scrubT);
      changed();
      toast('Favoritas limpiadas');
    };

    $('safeZoneToggle').onchange = () => {
      state.safeZones = $('safeZoneToggle').checked;
      drawCurrent(state.scrubT);
    };

    $('scrubber').oninput = () => {
      if (state.playing) cancelPlay();
      const dur = effectiveReelDuration(state.current);
      drawCurrent(Number($('scrubber').value) * dur);
    };

    $('shuffleOne').onclick = shuffleSingleReel;
    $('shuffleScriptOne').onclick = shuffleSingleScript;
    $('remixBatchBtn').onclick = remixEntireBatch;

    $('applyAll').onclick = () => {
      const currentOpts = options(state.current);
      state.rotate = false;
      state.onlyFavorites = false;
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

    $('clearProjectBtn')?.addEventListener('click', () => {
      if (!confirm('¿Empezar de cero? Se borrarán los guiones, reels, capas, diseños aplicados, medios y audio de esta edición.')) return;
      state.videos.forEach(v => { try { URL.revokeObjectURL(v.url); } catch {} });
      state.images.forEach(v => { try { URL.revokeObjectURL(v.url); } catch {} });
      state.rows = [];
      state.current = 0;
      state.videos = [];
      state.images = [];
      state.audio = null;
      state.musicClips = [];
      state.clientLogoDataUrl = '';
      state.clientLogoImg = null;
      state.handle = '';
      state.selectedElement = null;
      state.selectedTimelineLayer = null;
      state.selectedTimelineLayers.clear();
      state.selectedClipIndices.clear();
      state.selectedClipIdx = 0;
      state.base = { ...baseDefaults };
      state.dynamicBeats = false;
      state.autoMotionKit = true;
      try { localStorage.removeItem('reels-factory-project-v1'); } catch {}
      video.removeAttribute('src');
      if ($('handle')) $('handle').value = '';
      updateVideoLibraryUI();
      syncControls();
      renderList();
      renderLayersTimeline();
      drawCurrent(0);
      changed();
      toast('🧹 Edición vacía: podés comenzar de cero');
    });

    // Inline editor
    const bindEditorField = (domId, prop, counterId) => {
      $(domId).addEventListener('input', () => {
        const r = state.rows[state.current];
        if (!r) return;
        r[prop] = $(domId).value;
        if (counterId) $(counterId).textContent = String(r[prop].length);
        renderList();
        drawCurrent(state.scrubT);
        renderBibleUi(r);
        changed();
      });
    };
    bindEditorField('editBadge', 'badge');
    bindEditorField('editHook', 'hook', 'hookChars');
    if ($('editHook2')) bindEditorField('editHook2', 'hook2');
    bindEditorField('editReveal', 'reveal', 'revealChars');
    if ($('editCta')) bindEditorField('editCta', 'cta');
    if ($('editContentType')) {
      $('editContentType').addEventListener('change', () => {
        const r = state.rows[state.current];
        if (!r) return;
        r.contentTypeCode = $('editContentType').value;
        r.contentType = $('editContentType').value;
        renderBibleUi(r);
        changed();
      });
    }
    if ($('editSeriesName')) bindEditorField('editSeriesName', 'seriesName');
    if ($('copyPreprodBtn')) {
      $('copyPreprodBtn').addEventListener('click', async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const r = state.rows[state.current];
        if (!r) return;
        const txt = buildPreprodSheetItems(r).map(([k, v]) => `${k}: ${v}`).join('\n');
        try { await navigator.clipboard.writeText(txt); toast('📋 Ficha de 13 puntos copiada'); } catch { toast('No se pudo copiar'); }
      });
    }
    if ($('editMessages')) {
      let msgsBefore = null;
      $('editMessages').addEventListener('focus', () => { msgsBefore = $('editMessages').value.split('\n').map(x => x.trim()).filter(Boolean); });
      $('editMessages').addEventListener('change', () => {
        const after = $('editMessages').value.split('\n').map(x => x.trim()).filter(Boolean);
        (msgsBefore || []).forEach((b, k) => {
          if (!after.includes(b)) window.ReelBrain?.learnFromEdit?.({ field: 'screen', before: b, after: after[k] || '' });
        });
        msgsBefore = after;
      });
      $('editMessages').addEventListener('input', () => {
        const r = state.rows[state.current];
        if (!r) return;
        r.messages = $('editMessages').value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 10);
        renderList();
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      });
    }
    bindEditorField('editDescription', 'description');
    bindEditorField('editHashtags', 'hashtags');

    if ($('saveScriptToDbBtn')) {
      $('saveScriptToDbBtn').onclick = async () => {
        const r = state.rows[state.current];
        if (!r || !String(r.hook || '').trim()) return toast('Escribí un gancho antes de guardar en la BD');
        const btn = $('saveScriptToDbBtn');
        btn.disabled = true;
        try {
          const enriched = window.ReelsIdeaLibrary?.enrichScript ? window.ReelsIdeaLibrary.enrichScript({ ...r, source: 'manual' }) : { ...r, source: 'manual' };
          const listId = 'manual-guiones-propios';
          const label = '✍️ Guiones propios';
          window.ReelsIdeaLibrary?.appendToList?.({ id: listId, label, source: 'manual', items: [enriched] });
          const syncRes = await window.__reelsSyncDb?.pushScriptsToDb?.({ listId, label, source: 'manual', items: [enriched] });
          state._refreshIdeaTopicsUI?.();
          toast(syncRes?.ok ? `✅ Guardado en BD (${syncRes.savedTo.join(' + ')})` : '✅ Guardado localmente (pendiente de sincronizar)');
        } finally {
          btn.disabled = false;
        }
      };
    }

    if ($('autoScriptDurationBtn')) {
      $('autoScriptDurationBtn').onclick = () => {
        const r = state.rows[state.current];
        if (!r) return toast('Primero creá o seleccioná un reel');
        r.cfg ??= {};
        r.cfg.durationMode = 'auto';
        const dur = effectiveReelDuration(state.current);
        $('duration').value = String(clamp(Math.round(dur), 5, 60));
        updateLabels();
        refreshAll();
        drawCurrent(Math.min(state.scrubT, dur));
        changed();
        toast(`✨ Duración automática aplicada: ${Math.round(dur)} s`);
      };
    }

    // Motion automático: suma escenas animadas, widgets 3D, stickers y sonidos en el momento de cada frase
    const autopilotMotionRow = (row, scenes) => {
      const MA = window.MotionAutopilot;
      if (!MA || !row) return null;
      MA.strip(row.cfg);
      const span = (a, d) => [Number(a) || 0, (Number(a) || 0) + (Number(d) || 2)];
      const busy = [
        ...(row.cfg.dynamicFx || []).map(f => span(f.start, f.duration)),
        // Textos de escena en la zona media (los títulos van arriba y dejan libre el centro)
        ...(row.cfg.ksElements || []).filter(el => el.motionScene && el.kind !== 'icon' && Number(el.y) >= 0.45).map(el => span(el.start, el.dur))
      ];
      const avatar = rowHasAvatar(row);
      const placed = MA.place(row, MA.segmentsFromScenes(scenes), {
        busy, sfxTimes: (row.cfg.customSfx || []).map(x => Number(x.time) || 0), widgetY: avatar ? 0.66 : 0.6, avatar, salt: state.motionSalt || 0
      });
      row.cfg.dynamicFx = [...(row.cfg.dynamicFx || []), ...placed.fx];
      row.cfg.stickers = [...(row.cfg.stickers || []), ...placed.stickers];
      row.cfg.customSfx = [...(row.cfg.customSfx || []), ...placed.sfx];
      return placed;
    };

    /** Escenas de Motion reubicadas en el tiempo real del reel: el plan se calcula por palabras (~35 s) pero un
     *  reel con clips o voz dura lo que dura su material; sin esto las escenas finales (CTA) nunca aparecían. */
    const fitMotionScenes = (scenes, planDur, reelDur) => {
      if (!(reelDur > 1) || !(planDur > 0) || Math.abs(reelDur - planDur) < 0.5) return scenes;
      const k = reelDur / planDur;
      let at = 0;
      return scenes.map(sc => {
        const dur = Math.max(0.8, Number(sc?.dur ?? sc?.duration) || 2.8);
        const st = Number.isFinite(Number(sc?.start ?? sc?.t)) ? Number(sc.start ?? sc.t) : at;
        at = st + dur;
        const nst = Math.min(st * k, Math.max(0, reelDur - 0.8));
        return { ...sc, start: Number(nst.toFixed(2)), dur: Number(Math.max(0.8, Math.min(dur * k, reelDur - nst)).toFixed(2)) };
      });
    };

    const applyMotionNarrativeToRow = (row, idx = state.rows.indexOf(row)) => {
        const plan = window.MotionStudio?.planForFactoryRow?.(row);
        if (!row || !plan) return null;
        // Con avatar o voz ya cargada el guion es el que se dice: Motion solo suma escenas, no reescribe textos
        const keepScript = rowHasAvatar(row) || Boolean(row.voice?.url);
        const ownLength = keepScript || (Array.isArray(row.clips) && row.clips.length > 0);
        const scenes = ownLength && idx >= 0
          ? fitMotionScenes(plan.reel.scenes, Number(plan.reel.duration) || 0, effectiveReelDuration(idx))
          : plan.reel.scenes;
        row.originalConcept ||= { hook: row.hook || '', reveal: row.reveal || '' };
        if (!keepScript) {
        row.hook = plan.hook || row.hook;
        row.hook2 = plan.hook2 || row.hook2;
        row.problem = row.problem || plan.reel.scenes.find(s => s.type === 'list')?.caption || '';
        row.value = row.value || plan.reel.scenes.find(s => s.type === 'checklist')?.caption || '';
        row.solution = row.solution || plan.reel.scenes.find(s => s.type === 'stamp')?.caption || '';
        row.question = plan.reel.scenes.find(s => s.type === 'poll')?.caption || row.question;
        row.cta = plan.reel.scenes.find(s => s.type === 'cta')?.caption || row.cta;
        row.reveal = plan.reel.scenes.filter(s => ['checklist', 'versus', 'cta'].includes(s.type)).map(s => s.caption || s.vo).filter(Boolean).join(' ');
        row.voiceover = plan.voiceover;
        row.description = plan.caption;
        row.hashtags = plan.hashtags || row.hashtags;
        row.messages = plan.reel.scenes.map(s => s.caption || s.vo).filter(Boolean).slice(0, 10);
        row.estimatedDuration = Math.round(plan.reel.duration);
        row.narrativeMode = 'historia';
        } else {
          row.hashtags ||= plan.hashtags || '';
          row.description ||= plan.caption || '';
        }
        row.motionScenes = scenes;
        row.motionSource = 'motion-studio';
        row.cfg ??= {};
        if (!ownLength) row.cfg.durationMode = 'auto';
        // Motion Studio usa una única representación por escena: ksElements.
        // Antes también se creaban extraTexts con los mismos textos y ambas
        // capas se dibujaban juntas, provocando duplicados y superposición.
        row.cfg.extraTexts = (row.cfg.extraTexts || []).filter(x => x && (x.locked === true || (!x.motionScene && !x.autoRevealStage)));
        row.cfg.dynamicFx = (row.cfg.dynamicFx || []).filter(x => x && (x.locked === true || (!x.auto && !x.motionScene && !x.motionAuto)));
        row.cfg.stickers = (row.cfg.stickers || []).filter(x => x && (x.locked === true || (!x.auto && !x.motionAuto)));
        row.cfg.customSfx = (row.cfg.customSfx || []).filter(x => x && (x.locked === true || (!x.autoFx && !x.auto && !x.motionAuto)));
        row.cfg.beats = [];
        row.cfg.beatsOn = false;
        row.cfg.revealStagesOn = false;
        row.cfg.motionIntegration = 'motion-primary';
        // Un diseño KS previo no se mezcla con la narrativa importada.
        // Se guarda para poder recuperarlo si más adelante agregamos "quitar Motion".
        if (Array.isArray(row.cfg.ksElements) && row.cfg.ksElements.length) {
          row.cfg.motionPreviousKs ??= row.cfg.ksElements.map(x => ({ ...x }));
        }
        row.cfg.ksElements = [];
        materializeMotionStudioElements(row, scenes);
        const placed = autopilotMotionRow(row, scenes);
        return { plan, placed };
    };
    const motionSummary = placed => (placed ? ` · ${placed.counts.widgets} widget(s), ${placed.counts.stickers} sticker(s), ${placed.counts.sfx} sonido(s)` : '');
    const refreshAfterMotion = () => {
      renderList();
      syncControls();
      renderLayersTimeline();
      drawCurrent(0);
      changed();
    };

    if ($('applyMotionToFactoryBtn')) {
      $('applyMotionToFactoryBtn').onclick = () => {
        const row = state.rows[state.current];
        if (!row) return toast('Primero creá o seleccioná un reel');
        const out = applyMotionNarrativeToRow(row, state.current);
        if (!out) return toast('Motion Studio todavía no está disponible');
        refreshAfterMotion();
        toast(`🧩 Motion automático aplicado (${Math.round(out.plan.reel.duration)} s)${motionSummary(out.placed)}`);
      };
    }
    if ($('applyMotionToBatchBtn')) {
      $('applyMotionToBatchBtn').onclick = () => {
        if (!state.rows.length) return toast('Todavía no hay reels en el lote');
        let ok = 0;
        state.rows.forEach((row, idx) => { if (applyMotionNarrativeToRow(row, idx)) ok++; });
        if (!ok) return toast('Motion Studio todavía no está disponible');
        refreshAfterMotion();
        toast(`🧩 Motion automático aplicado a ${ok} reel(s) del lote`);
      };
    }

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
    if ($('toggleIdeasBtn')) {
      $('toggleIdeasBtn').onclick = () => {
        const box = $('ideaDetailsBox');
        if (box) box.open = !box.open;
      };
    }
    $('reelSearch').oninput = () => {
      state.searchQuery = $('reelSearch').value;
      renderList();
    };

    $('quickDemoBtn').onclick = () => {
      if (!window.ReelsIdeaLibrary) return;
      const ideas = window.ReelsIdeaLibrary.pick('all', 6);
      state.rotate = true;
      loadRows(ideas.map((x, idx) => ({ ...x, badge: `EDICIÓN 0${idx + 1}` })), { keepMedia: true });
      toast('6 reels de ejemplo listos con diseños distintos');
    };

    // CSV & Project JSON
    $('csvFile').onchange = async e => {
      const f = e.target.files[0];
      const parentMenu = e.target.closest('details.menu-dropdown');
      if (parentMenu) parentMenu.open = false;
      if (!f) return;
      try {
        const rows = parseCSV(await f.text());
        if (!rows.length) throw Error('El CSV no contiene guiones válidos.');
        const listName = f.name.replace(/\.csv$/i, '');
        let savedCsvToDb = false;
        if (window.ReelsIdeaLibrary?.appendToList) {
          // Preguntar la carpeta destino (si se cancela, igual se cargan al proyecto pero no se guardan en BD).
          const target = await pickScriptsFolder({
            desc: `El CSV "${f.name}" trae ${rows.length} guion(es). Elegí en qué carpeta guardarlos en la biblioteca.`,
            suggested: findScriptsFolderByLabel(listName) || { listId: scriptsFolderIdFor(listName), listLabel: listName }
          });
          savedCsvToDb = Boolean(target);
          if (target) {
            const before = window.ReelsIdeaLibrary.getCustomLists().find(l => l.id === target.listId)?.count || 0;
            window.ReelsIdeaLibrary.appendToList({ id: target.listId, label: target.listLabel, source: 'csv', items: rows });
            const fresh = (window.ReelsIdeaLibrary.getCustomLists().find(l => l.id === target.listId)?.items || []).slice(before);
            if (typeof state._refreshIdeaTopicsUI === 'function') state._refreshIdeaTopicsUI();
            if (fresh.length) await window.__reelsSyncDb?.pushScriptsToDb?.({ listId: target.listId, label: target.listLabel, source: 'csv', items: fresh });
          }
        }
        loadRows(rows, { keepMedia: true });
        state.projectName = listName;
        activateWorkspaceStep('scriptsCard');
        status(`Se importaron ${state.rows.length} guiones desde ${f.name}${savedCsvToDb ? ' y se guardaron en la base de datos' : ' (no se guardaron en la biblioteca)'}.`);
        toast(`✅ ${state.rows.length} guiones importados${savedCsvToDb ? ' y guardados en BD' : ''}`);
      } catch (err) {
        status(err.message || 'No se pudo leer el CSV.');
        toast(err.message || 'No se pudo leer el CSV');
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
      const parentMenu = e.target.closest('details.menu-dropdown');
      if (parentMenu) parentMenu.open = false;
      if (!f) return;
      try {
        const p = JSON.parse(await f.text());
        if (!Array.isArray(p.rows)) throw Error('El JSON no contiene una lista rows.');
        state.projectName = p.name || f.name;
        state.handle = p.handle || '';
        state.watermarkSize = clamp(Number(p.watermarkSize) || 14, 8, 36);
        state.rotate = p.rotateStyles !== undefined ? Boolean(p.rotateStyles) : true;
        if (Array.isArray(p.favorites)) {
          state.favorites = p.favorites.filter(id => P.templateById[id] || String(id).startsWith('ks:'));
          persistFavorites();
        }
        state.onlyFavorites = Boolean(p.onlyFavorites) && state.favorites.length > 0;
        state.varietySeed = Number(p.varietySeed) || 0;
        state.base = { ...baseDefaults, ...p.defaults };
        state.mix = { ...state.mix, ...p.mix };
        state.audioVolume = Number(p.audioVolume ?? state.audioVolume);
        loadRows(p.rows);
        toast('Proyecto abierto');
      } catch (err) {
        status('No se pudo abrir el proyecto: ' + err.message);
      }
      e.target.value = '';
    };

    // Botón único unificado para subir videos y/o imágenes
    if ($('mediaFiles')) {
      $('mediaFiles').onchange = e => {
        if (e.target.files.length) handleMediaFiles(e.target.files);
        e.target.value = '';
      };
    }

    $('videoFiles').onchange = e => {
      if (e.target.files.length) handleVideoFiles(e.target.files);
      e.target.value = '';
    };

    $('imageFiles').onchange = e => {
      if (e.target.files.length) handleImageFiles(e.target.files);
      e.target.value = '';
    };

    $('createImageReelBtn').onclick = createAutomatedImageReel;
    $('createMultiVideoReelBtn').onclick = createMultiVideoReel;

    const dz = $('videoDropZone');
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', e => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer?.files?.length) handleMediaFiles(e.dataTransfer.files);
    });

    // Botón unificado para sumar clips (videos y/o fotos) a la línea de tiempo del reel actual
    if ($('addMediaClipToReelBtn')) {
      $('addMediaClipToReelBtn').onclick = () => {
        if (!state.rows.length) addBlankReel();
        const insertIdx = Number.isInteger(state.insertClipAtIdx) ? state.insertClipAtIdx : null;
        state.insertClipAtIdx = null;
        const row = state.rows[state.current];
        const prevLen = Array.isArray(row?.clips) ? row.clips.length : 0;

        const picker = document.createElement('input');
        picker.type = 'file';
        picker.accept = 'video/*,image/*';
        picker.multiple = true;
        picker.onchange = async ev => {
          const all = [...(ev.target.files || [])];
          if (!all.length) return;
          const vids = all.filter(f => f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name));
          const imgs = all.filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif)$/i.test(f.name));
          if (vids.length) await handleVideoFiles(vids, { autoAddToCurrent: true });
          if (imgs.length) await handleImageFiles(imgs, { autoAddToCurrent: true });
          if (insertIdx !== null && Array.isArray(row?.clips) && row.clips.length > prevLen) {
            const added = row.clips.splice(prevLen);
            row.clips.splice(clamp(insertIdx, 0, row.clips.length), 0, ...added);
            state.selectedClipIdx = clamp(insertIdx, 0, row.clips.length - 1);
            renderClipTimeline();
            drawCurrent(state.scrubT);
            changed();
            toast(`Clip insertado en corte #${insertIdx}`);
          }
        };
        picker.click();
      };
    }

    // Botones heredados preservados por compatibilidad
    $('addVideoClipToReelBtn').onclick = () => {
      if (!state.rows.length) addBlankReel();
      const picker = document.createElement('input');
      picker.type = 'file';
      picker.accept = 'video/*';
      picker.multiple = true;
      picker.onchange = ev => {
        if (ev.target.files?.length) {
          handleVideoFiles(ev.target.files, { autoAddToCurrent: true });
        }
      };
      picker.click();
    };

    $('addImagesToReelBtn').onclick = () => {
      if (!state.rows.length) addBlankReel();
      const picker = document.createElement('input');
      picker.type = 'file';
      picker.accept = 'image/*';
      picker.multiple = true;
      picker.onchange = ev => {
        if (ev.target.files?.length) {
          handleImageFiles(ev.target.files, { autoAddToCurrent: true });
        }
      };
      picker.click();
    };

    $('clearReelClipsBtn').onclick = () => {
      const r = state.rows[state.current];
      if (!r) return;
      delete r.clips;
      state.selectedClipIdx = 0;
      syncControls();
      renderList();
      loadVideo(state.current).then(() => drawCurrent(0));
      changed();
      toast('Línea de tiempo restablecida al fondo simple');
    };

    // Controles del recortador / divisor de video y duración de imagen
    $('splitClipBtn').onclick = splitSelectedClip;

    $('resetTrimBtn').onclick = () => {
      const clips = ensureRowClips(state.current);
      const clip = clips[state.selectedClipIdx];
      if (!clip || clip.type !== 'video') return;
      const fullDur = clipSourceDuration(clip);
      clip.trimStart = 0;
      clip.trimEnd = fullDur;
      state.trimPlayheadSec = 0;
      renderClipTimeline();
      updateTimeUI(state.scrubT);
      drawCurrent(state.scrubT);
      changed();
      toast('Recorte restablecido al video completo');
    };

    $('imageClipDuration').oninput = () => {
      const clips = ensureRowClips(state.current);
      const clip = clips[state.selectedClipIdx];
      if (!clip || clip.type !== 'image') return;
      const val = Number($('imageClipDuration').value) || 1.8;
      clip.duration = val;
      $('imageClipDurVal').textContent = `${val.toFixed(1)}s`;
      renderClipTimeline();
      updateTimeUI(state.scrubT);
      changed();
    };

    $('applyImgDurAllBtn').onclick = () => {
      const clips = ensureRowClips(state.current);
      const val = Number($('imageClipDuration').value) || 1.8;
      let count = 0;
      clips.forEach(c => {
        if (c.type === 'image') {
          c.duration = val;
          count++;
        }
      });
      renderClipTimeline();
      updateTimeUI(state.scrubT);
      changed();
      toast(`Duración de ${val.toFixed(1)}s aplicada a ${count} foto(s)`);
    };

    $('autoAssignVideos').onclick = () => {
      if (!state.videos.length) { toast('Primero sube al menos un video con "+ Subir videos"'); return; }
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
          badge: idea.topic ? idea.topic.split(' ')[0].toUpperCase() : `EDICIÓN ${String(idx + 1).padStart(2, '0')}`,
          hook: idea.hook,
          reveal: idea.reveal,
          description: idea.description || '',
          hashtags: idea.hashtags || '',
          cfg: { video: String(idx % state.videos.length) }
        }));
        state.current = 0;
        $('to').value = String(state.rows.length);
      } else {
        clearAutoStyleOverrides();
        state.rows.forEach((r, i) => {
          delete r.clips;
          r.cfg = { video: String(i % state.videos.length) };
        });
      }
      refreshAll();
      loadVideo(state.current).then(() => drawCurrent(0));
      changed();
      toast('Videos distribuidos y estilos variados');
    };

    $('clearVideos').onclick = () => {
      state.videos.forEach(v => URL.revokeObjectURL(v.url));
      state.images.forEach(im => URL.revokeObjectURL(im.url));
      state.videos = [];
      state.images = [];
      state.activeVideoUrl = '';
      video.removeAttribute('src');
      state.rows.forEach(r => {
        if (r.cfg) delete r.cfg.video;
        delete r.clips;
      });
      updateVideoLibraryUI();
      refreshAll();
      changed();
      toast('Videos e imágenes vaciados');
    };

    // Biblioteca de música libre de derechos (sintetizada, sin archivos de terceros)
    if ($('musicLibrary') && window.ReelMusic) {
      const sel = $('musicLibrary');
      window.ReelMusic.tracks.forEach(t => sel.append(new Option(`${t.label} · ${t.bpm} BPM`, t.id)));
      sel.onchange = () => {
        if (!sel.value) return;
        const info = window.ReelMusic.tracks.find(t => t.id === sel.value);
        if ($('musicMood')) $('musicMood').textContent = info?.mood || '';
        applyLibraryMusic(sel.value);
      };
      if ($('musicAutoBtn')) {
        $('musicAutoBtn').onclick = () => {
          const topic = state.rows[state.current]?.topicId || state.clientContext?.topic || '';
          state.varietySeed += 1;
          applyLibraryMusic(window.ReelMusic.suggestFor(topic, state.varietySeed + state.current));
        };
      }
    }
    if ($('factoryModeToggle')) {
      const syncFactoryUi = () => {
        $('factoryModeToggle').checked = state.factoryMode;
        $('autoExportToggle').checked = state.autoExport;
        $('autoExportToggle').disabled = !state.factoryMode;
        if ($('premiumModeToggle')) $('premiumModeToggle').checked = state.premiumMode !== false;
        if ($('motionAutopilotToggle')) $('motionAutopilotToggle').checked = state.motionAutopilot !== false;
        updateFactoryStatus();
      };
      $('factoryModeToggle').onchange = () => { state.factoryMode = $('factoryModeToggle').checked; syncFactoryUi(); changed(); };
      $('autoExportToggle').onchange = () => { state.autoExport = $('autoExportToggle').checked; syncFactoryUi(); changed(); };
      if ($('premiumModeToggle')) {
        $('premiumModeToggle').onchange = () => { state.premiumMode = $('premiumModeToggle').checked; syncFactoryUi(); changed(); };
      }
      if ($('motionAutopilotToggle')) {
        $('motionAutopilotToggle').onchange = () => { state.motionAutopilot = $('motionAutopilotToggle').checked; changed(); };
      }
      syncFactoryUi();
    }
    if ($('dynamicBeatsToggle')) {
      $('dynamicBeatsToggle').checked = state.dynamicBeats === true;
      $('dynamicBeatsToggle').onchange = () => {
        state.dynamicBeats = $('dynamicBeatsToggle').checked;
        state.rows.forEach(r => { delete r.cfg?.beatsOn; });
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('autoMotionKitToggle')) {
      $('autoMotionKitToggle').checked = state.autoMotionKit !== false;
      $('autoMotionKitToggle').onchange = () => {
        state.autoMotionKit = $('autoMotionKitToggle').checked;
        if (state.autoMotionKit) {
          state.rows.forEach((r, idx) => applyAutoMotionKitToRow(r, idx));
        }
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
      };
    }

    if ($('audioFade')) $('audioFade').onchange = () => { state.audioFade = $('audioFade').checked; changed(); };

    // Navigation & Watermark
    $('prev').onclick = () => go(state.current - 1);
    $('next').onclick = () => go(state.current + 1);
    $('play').onclick = startPreview;
    if ($('carPrevSlideBtn')) $('carPrevSlideBtn').onclick = () => stepCarouselSlide(-1);
    if ($('carNextSlideBtn')) $('carNextSlideBtn').onclick = () => stepCarouselSlide(1);
    if ($('carNoBgBtn')) {
      $('carNoBgBtn').onclick = async () => {
        const row = state.rows[state.current];
        if (!isCarouselRow(row)) return;
        row.cfg = { ...(row.cfg || {}), carouselNoBg: !row.cfg?.carouselNoBg };
        if (row.cfg.carouselNoBg) {
          row.clips = [];
        } else if (!row.clips?.length && window.ReelDirector?.prepare) {
          $('carNoBgBtn').disabled = true;
          $('carNoBgBtn').textContent = '⏳ Buscando…';
          try { await window.ReelDirector.prepare(state.current); } catch {}
          $('carNoBgBtn').disabled = false;
        }
        syncCarouselPreviewButtons();
        drawCurrent(state.scrubT || 0);
        changed();
      };
    }

    if ($('testTextSfx')) {
      $('testTextSfx').onclick = () => {
        if (!SFX) return;
        SFX.preview($('textSfx').value, $('transition').value, Number($('sfxVolume').value));
      };
    }

    // Logo de empresa del cliente (subir, guardar por cliente/handle y usar como marca de agua)
    function loadSavedLogoMap() {
      try { return JSON.parse(localStorage.getItem(CLIENT_LOGOS_KEY) || '{}') || {}; }
      catch { return {}; }
    }
    function logoStorageKey() {
      return (state.clientContext?.id || state.handle || 'default').trim().toLowerCase() || 'default';
    }
    function applyClientLogoDataUrl(dataUrl, { persistLogo = false } = {}) {
      state.clientLogoDataUrl = dataUrl || '';
      const thumb = $('clientLogoThumb');
      const clearBtn = $('clearLogoBtn');
      const sliders = $('logoControlsRow');
      if (!dataUrl) {
        state.clientLogoImg = null;
        if (thumb) { thumb.hidden = true; thumb.removeAttribute('src'); }
        if (clearBtn) clearBtn.hidden = true;
        if (sliders) sliders.hidden = true;
        if (persistLogo) {
          const map = loadSavedLogoMap();
          delete map[logoStorageKey()];
          try { localStorage.setItem(CLIENT_LOGOS_KEY, JSON.stringify(map)); } catch (_) {}
        }
        drawCurrent(state.scrubT);
        return;
      }
      const img = new Image();
      img.onload = () => {
        state.clientLogoImg = img;
        if (thumb) { thumb.src = dataUrl; thumb.hidden = false; }
        if (clearBtn) clearBtn.hidden = false;
        if (sliders) sliders.hidden = false;
        drawCurrent(state.scrubT);
      };
      img.src = dataUrl;
      if (persistLogo) {
        const map = loadSavedLogoMap();
        map[logoStorageKey()] = dataUrl;
        map.default = dataUrl;
        try { localStorage.setItem(CLIENT_LOGOS_KEY, JSON.stringify(map)); } catch (_) {}
      }
    }
    function restoreSavedLogo() {
      const map = loadSavedLogoMap();
      const found = map[logoStorageKey()] || map.default || '';
      if (found) applyClientLogoDataUrl(found, { persistLogo: false });
    }
    if ($('logoFile')) {
      $('logoFile').onchange = () => {
        const file = $('logoFile').files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const rawUrl = String(reader.result || '');
          const img = new Image();
          img.onload = () => {
            const maxW = 420;
            const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(img.naturalWidth * scale));
            c.height = Math.max(1, Math.round(img.naturalHeight * scale));
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            const optimized = c.toDataURL('image/png');
            applyClientLogoDataUrl(optimized, { persistLogo: true });
            toast('Logo del cliente guardado como marca de agua');
          };
          img.src = rawUrl;
        };
        reader.readAsDataURL(file);
        $('logoFile').value = '';
      };
    }
    if ($('clearLogoBtn')) {
      $('clearLogoBtn').onclick = () => {
        applyClientLogoDataUrl('', { persistLogo: true });
        toast('Logo eliminado');
      };
    }
    if ($('logoSize')) {
      $('logoSize').oninput = () => {
        state.logoSize = clamp(Number($('logoSize').value) || 74, 32, 180);
        if ($('logoSizeVal')) $('logoSizeVal').textContent = `${state.logoSize} px`;
        drawCurrent(state.scrubT);
        changed();
      };
    }
    if ($('logoOpacity')) {
      $('logoOpacity').oninput = () => {
        state.logoOpacity = clamp(Number($('logoOpacity').value) || 0.85, 0.15, 1);
        if ($('logoOpacityVal')) $('logoOpacityVal').textContent = `${Math.round(state.logoOpacity * 100)}%`;
        drawCurrent(state.scrubT);
        changed();
      };
    }
    restoreSavedLogo();

    // Editor completo y guardado permanente de plantillas
    // Guarda TODA la configuración actual (colores, diseño base, letras, animaciones, encuadre,
    // movimiento, transiciones, efectos y color) dentro de la plantilla. La próxima vez que se use
    // (a mano o en la generación automática) sale con esta configuración.
    function saveCurrentTemplate(asNew = false, fromScratch = false) {
      const i = state.rows.length ? state.current : 0;
      const cur = k => (state.rows.length ? value(i, k) : state.base[k]);
      const curStyle = cur('style');
      const baseTpl = P.templateById[curStyle] || P.templates[0];
      const name = ($('tplEditName')?.value || '').trim() || (asNew ? `${baseTpl.label} (mía)` : baseTpl.label);
      const id = asNew ? `custom-${Date.now().toString(36)}` : baseTpl.id;
      const scaleVal = clamp(Number($('tplEditScale')?.value) || 1, 0.7, 1.45);
      const fg = $('tplEditFg')?.value || baseTpl.fg;
      const secondary = $('tplEditSec')?.value || baseTpl.secondary;
      const accent = $('tplEditAccent')?.value || baseTpl.accent;
      const bg = $('tplEditBg')?.value || baseTpl.tint?.[0] || '#141820';
      const bg2 = $('tplEditBg2')?.value || baseTpl.tint?.[1] || '#0b0e14';
      const layout = $('tplEditLayout')?.value || baseTpl.layout;
      const category = ($('tplEditCategory')?.value || '').trim() || (asNew ? 'Mis plantillas' : baseTpl.category);
      const settingKeys = ['font', 'bodyFont', 'textMode', 'textEffect', 'transition', 'position', 'framing', 'cameraMotion', 'sceneTransition', 'bgEffect', 'colorGrade'];
      const defaults = Object.fromEntries(settingKeys.map(k => [k, cur(k)]).filter(([, v]) => v !== undefined && v !== ''));
      const pal = cur('palette');
      if (pal && pal !== 'auto') defaults.palette = pal;

      const updated = P.saveTemplateOverride({
        ...(fromScratch ? { mode: 'editorial', align: 'center' } : baseTpl),
        id,
        label: name,
        category,
        layout,
        fg,
        secondary,
        accent,
        tint: [bg, bg2],
        scale: scaleVal,
        defaults: { ...(fromScratch ? {} : (baseTpl.defaults || {})), ...defaults }
      });
      if (updated) {
        fillSelect('style', P.templates, updated.id);
        applySettingChange('style', updated.id);
        applySettingChange('textScale', scaleVal);
        applySettingChange('palette', defaults.palette || 'auto');
        renderTemplateGrid();
        syncControls();
        drawCurrent(state.scrubT);
        if ($('tplEditorPanel')) $('tplEditorPanel').dataset.editingId = updated.id;
        if ($('tplEditingLabel')) $('tplEditingLabel').textContent = `Editando: ${updated.label}`;
        toast(asNew ? `✅ Plantilla nueva "${updated.label}" guardada` : `✅ "${updated.label}" actualizada: la próxima vez se usa así`);
      }
    }
    if ($('tplEditScale')) {
      $('tplEditScale').oninput = () => {
        const v = Number($('tplEditScale').value) || 1;
        if ($('tplEditScaleVal')) $('tplEditScaleVal').textContent = `${v.toFixed(2)}×`;
        applySettingChange('textScale', v);
      };
    }
    // Cambios de color/diseño en vivo sobre la vista previa (sin guardar hasta tocar el botón)
    const livePreviewTpl = () => {
      const tpl = P.templateById[state.rows.length ? value(state.current, 'style') : state.base.style];
      if (!tpl || !$('tplEditorPanel')?.open) return;
      tpl.fg = $('tplEditFg').value; tpl.secondary = $('tplEditSec').value; tpl.accent = $('tplEditAccent').value;
      tpl.tint = [$('tplEditBg').value, $('tplEditBg2')?.value || tpl.tint?.[1]];
      if ($('tplEditLayout')?.value) tpl.layout = $('tplEditLayout').value;
      drawCurrent(state.scrubT);
    };
    ['tplEditFg', 'tplEditSec', 'tplEditAccent', 'tplEditBg', 'tplEditBg2', 'tplEditLayout'].forEach(id => $(id)?.addEventListener('input', livePreviewTpl));
    if ($('tplEditorPanel') && $('tplEditLayout') && !$('tplEditLayout').options.length) {
      $('tplEditLayout').innerHTML = (P.layouts || []).map(l => `<option value="${l}">${l}</option>`).join('');
    }
    if ($('saveTplBtn')) $('saveTplBtn').onclick = () => saveCurrentTemplate(false);
    if ($('newScratchTplBtn')) $('newScratchTplBtn').onclick = () => {
      const name = prompt('Nombre de la nueva plantilla:', 'Mi plantilla');
      if (name === null) return;
      if ($('tplEditName')) $('tplEditName').value = name.trim() || 'Mi plantilla';
      if ($('tplEditCategory')) $('tplEditCategory').value = 'Mis plantillas';
      saveCurrentTemplate(true, true);
      toast('✨ Plantilla creada. Elegí el diseño base, colores, letras, animaciones y efectos en las pestañas y tocá "Actualizar plantilla".');
    };
    if ($('resetTplBtn')) $('resetTplBtn').onclick = () => {
      const id = $('tplEditorPanel')?.dataset.editingId;
      if (!id || !confirm('¿Volver esta plantilla a su versión original? Se recarga la Fábrica.')) return;
      P.resetTemplate(id);
      setTimeout(() => location.reload(), 400);
    };
    if ($('restoreDeletedTplBtn')) {
      $('restoreDeletedTplBtn').hidden = !(P.deletedCount?.() > 0);
      $('restoreDeletedTplBtn').onclick = () => {
        P.restoreDeletedTemplates();
        toast('♻️ Plantillas originales restauradas. Recargando…');
        setTimeout(() => location.reload(), 600);
      };
    }
    if ($('saveNewTplBtn')) $('saveNewTplBtn').onclick = () => saveCurrentTemplate(true);

    // Diálogo manual "¿De qué tema es este video?"
    state._promptTopicChoice = (count, info = {}) => new Promise(resolve => {
      const dlg = $('topicPromptDialog');
      if (!dlg || typeof dlg.showModal !== 'function') return resolve(null);
      const noun = info.kind === 'foto' ? 'foto(s)' : 'video(s)';
      if ($('topicPromptDesc')) {
        const slot = window.ReelsIdeaLibrary?.getTimeGreetingSlot?.();
        const who = state.clientContext?.name ? ` de ${state.clientContext.name}` : '';
        $('topicPromptDesc').textContent = `Subiste ${count} ${noun}${who}. Elegí el tema para generar ganchos, mensajes y llamados a la acción acordes, o dejá que la Fábrica elija por vos (hora actual: ${slot?.label || 'Saludo'}).`;
      }
      const sel = $('topicPromptSelect');
      if (sel && info.defaultTopic && [...sel.options].some(o => o.value === info.defaultTopic)) sel.value = info.defaultTopic;
      let done = false;
      const cleanup = result => {
        if (done) return;
        done = true;
        if (dlg.open) dlg.close();
        resolve(result);
      };
      dlg.oncancel = () => cleanup(null);
      $('closeTopicPrompt').onclick = () => cleanup(null);
      $('topicPromptSkip').onclick = () => cleanup(null);
      if ($('topicPromptAutoBtn')) {
        $('topicPromptAutoBtn').onclick = () => cleanup({
          topic: info.autoTopic || 'all',
          customTopic: '',
          useAI: false,
          auto: true
        });
      }
      $('topicPromptLocalBtn').onclick = () => cleanup({
        topic: sel.value,
        customTopic: $('topicPromptCustom').value.trim(),
        useAI: false
      });
      $('topicPromptAiBtn').onclick = () => cleanup({
        topic: sel.value,
        customTopic: $('topicPromptCustom').value.trim(),
        useAI: true
      });
      dlg.showModal();
    });

    $('handle').oninput = () => {
      state.handle = $('handle').value;
      $('profileAvatar').textContent = (state.handle.replace(/^@/, '')[0] || '@').toUpperCase();
      restoreSavedLogo();
      drawCurrent(state.scrubT);
      changed();
    };

    $('watermarkSize').oninput = () => {
      state.watermarkSize = clamp(Number($('watermarkSize').value) || 14, 8, 36);
      updateLabels();
      drawCurrent(state.scrubT);
      changed();
    };

    // Idea Library, Base de Datos CSV Local, Lista Completa de Guiones & Gemini
    const ideaTopic = $('ideaTopic');
    const ideaCount = $('ideaCount');
    const ideaStatus = $('ideaStatus');

    const updateIdeaLimit = () => {
      const theme = window.ReelsIdeaLibrary.themes.find(t => t.id === ideaTopic.value);
      const max = theme ? theme.count : window.ReelsIdeaLibrary.total;
      ideaCount.max = String(Math.max(1, max));
      if (Number(ideaCount.value) > max) ideaCount.value = String(max);
      $('ideaTotal').textContent = `${window.ReelsIdeaLibrary.total.toLocaleString('es-AR')} ideas · ${window.ReelsIdeaLibrary.themes.length} temas`;
    };

    const renderCustomCsvListsBar = () => {
      const bar = $('customCsvListsBar');
      if (!bar || !window.ReelsIdeaLibrary?.getCustomLists) return;
      // Las listas con id de tema base se muestran dentro de ese tema (selector), no como pastilla aparte.
      const baseIds = new Set(window.ReelsIdeaLibrary.baseThemeIds?.() || []);
      const lists = window.ReelsIdeaLibrary.getCustomLists()
        .filter(l => !baseIds.has(l.id))
        .sort((a, b) => b.count - a.count);
      bar.replaceChildren();
      if (!lists.length) {
        bar.hidden = true;
        return;
      }
      bar.hidden = false;
      const title = document.createElement('span');
      title.className = 'custom-csv-title';
      title.textContent = `Tus carpetas (${lists.length}):`;
      bar.append(title);

      // Carpetas con el mismo nombre (p.ej. varias "🤖 IA · Trading"): botón para fusionarlas en una.
      const groups = new Map();
      for (const l of window.ReelsIdeaLibrary.getCustomLists()) {
        const k = baseIds.has(l.id) ? `base:${l.id}` : scriptsFolderNorm(l.label);
        const base = findScriptsFolderByLabel(l.label);
        const key = base && baseIds.has(base.listId) ? `base:${base.listId}` : k;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(l);
      }
      const dupGroups = [...groups.entries()].filter(([, g]) => g.length > 1);
      if (dupGroups.length) {
        const mergeBtn = document.createElement('button');
        mergeBtn.type = 'button';
        mergeBtn.className = 'custom-csv-use';
        mergeBtn.textContent = `🧹 Fusionar ${dupGroups.reduce((n, [, g]) => n + g.length - 1, 0)} carpeta(s) repetida(s)`;
        mergeBtn.title = 'Junta las carpetas que tienen el mismo nombre (o el de un tema) en una sola, sin repetir guiones';
        mergeBtn.onclick = () => {
          let moved = 0;
          for (const [key, g] of dupGroups) {
            const dest = key.startsWith('base:')
              ? { id: key.slice(5), label: '' }
              : [...g].sort((a, b) => b.count - a.count)[0];
            for (const l of g) {
              if (l.id === dest.id) continue;
              moved += window.ReelsIdeaLibrary.moveList(l.id, dest.id, dest.label).moved;
            }
          }
          window.__reelsSyncDb?.pushLibrarySnapshot?.().catch(() => {});
          refreshIdeaTopicsUI();
          if ($('scriptsBrowserDialog')?.open) renderScriptsBrowser();
          toast(`🧹 Carpetas fusionadas (${moved} guiones movidos)`);
        };
        bar.append(mergeBtn);
      }

      const VISIBLE = 8;
      const expanded = bar.dataset.expanded === '1';
      lists.forEach((list, idx) => {
        if (idx >= VISIBLE && !expanded) return;
        const chip = document.createElement('span');
        chip.className = 'custom-csv-chip';

        const moveBtn = document.createElement('button');
        moveBtn.type = 'button';
        moveBtn.className = 'custom-csv-del';
        moveBtn.textContent = '⇄';
        moveBtn.title = `Mover los guiones de "${list.label}" a otra carpeta o tema`;
        moveBtn.onclick = async () => {
          const dest = await pickScriptsFolder({
            title: `⇄ Mover "${list.label}"`,
            desc: `Los ${list.count} guiones de esta carpeta pasan a la que elijas y esta carpeta se borra. Los repetidos no se duplican.`,
            okLabel: 'Mover acá',
            excludeId: list.id
          });
          if (!dest || dest.listId === list.id) return;
          const r = window.ReelsIdeaLibrary.moveList(list.id, dest.listId, dest.listLabel);
          // Sin DELETE aparte: el snapshot lleva el tombstone del origen y el destino juntos (no se pisan).
          window.__reelsSyncDb?.pushLibrarySnapshot?.().catch(() => {});
          refreshIdeaTopicsUI();
          if ($('scriptsBrowserDialog')?.open) renderScriptsBrowser();
          toast(`⇄ ${r.moved} guiones movidos a "${dest.listLabel}"${r.dropped ? ` (${r.dropped} ya estaban)` : ''}`);
        };
        chip.append(moveBtn);

        const useBtn = document.createElement('button');
        useBtn.type = 'button';
        useBtn.className = 'custom-csv-use';
        useBtn.textContent = `📂 ${list.label} (${list.count})`;
        useBtn.title = 'Seleccionar este listado CSV para generar o explorar';
        useBtn.onclick = () => {
          ideaTopic.value = list.id;
          updateIdeaLimit();
          openScriptsBrowser(list.id);
        };

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'custom-csv-del';
        delBtn.textContent = '×';
        delBtn.title = `Eliminar listado "${list.label}" de la base de datos`;
        delBtn.onclick = () => {
          window.ReelsIdeaLibrary.removeCustomList(list.id);
          window.__reelsSyncDb?.deleteListFromDb?.(list.id).catch(() => {});
          refreshIdeaTopicsUI();
          if ($('scriptsBrowserDialog')?.open) renderScriptsBrowser();
          toast(`Listado "${list.label}" eliminado de la BD`);
        };

        chip.append(useBtn, delBtn);
        bar.append(chip);
      });
      if (lists.length > VISIBLE) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'custom-csv-use';
        more.textContent = expanded ? 'Mostrar menos' : `+${lists.length - VISIBLE} más`;
        more.onclick = () => { bar.dataset.expanded = expanded ? '' : '1'; renderCustomCsvListsBar(); };
        bar.append(more);
      }
    };

    const refreshIdeaTopicsUI = (selectId = null) => {
      const prevIdeaVal = selectId || ideaTopic.value || 'all';
      ideaTopic.replaceChildren(new Option(`Todos los temas · ${window.ReelsIdeaLibrary.total.toLocaleString('es-AR')} ideas`, 'all'));
      for (const theme of window.ReelsIdeaLibrary.themes) {
        ideaTopic.append(new Option(`${theme.label} · ${theme.count} ideas`, theme.id));
      }
      if ([...ideaTopic.options].some(o => o.value === prevIdeaVal)) ideaTopic.value = prevIdeaVal;

      const sbTopic = $('sbTopicFilter');
      if (sbTopic) {
        const prevSbVal = selectId || sbTopic.value || 'all';
        sbTopic.replaceChildren(new Option(`Todos los temas (${window.ReelsIdeaLibrary.total.toLocaleString('es-AR')})`, 'all'));
        for (const theme of window.ReelsIdeaLibrary.themes) {
          sbTopic.append(new Option(`${theme.label} (${theme.count})`, theme.id));
        }
        if ([...sbTopic.options].some(o => o.value === prevSbVal)) sbTopic.value = prevSbVal;
      }

      if ($('topicPromptSelect')) {
        const prevTp = $('topicPromptSelect').value;
        $('topicPromptSelect').replaceChildren();
        for (const theme of window.ReelsIdeaLibrary.themes) {
          $('topicPromptSelect').append(new Option(`${theme.label} · ${theme.count} ideas`, theme.id));
        }
        if ([...$('topicPromptSelect').options].some(o => o.value === prevTp)) $('topicPromptSelect').value = prevTp;
      }

      updateIdeaLimit();
      renderCustomCsvListsBar();
    };
    state._refreshIdeaTopicsUI = refreshIdeaTopicsUI;
    window.addEventListener('reels-scripts-library-refresh', () => refreshIdeaTopicsUI());

    ideaTopic.onchange = updateIdeaLimit;
    refreshIdeaTopicsUI('all');

    // Resetear siempre la lista a la cantidad exacta solicitada (sin acumular reels infinitos)
    // Se renuevan solo los TEXTOS: los videos y fotos ya cargados (y los clips armados de cada reel) se conservan.
    const mediaSlotsFromRows = () => state.rows
      .map(r => {
        const cleanClips = Array.isArray(r.clips) && r.clips.length && !r.directorPlan
          ? r.clips.map(c => ({ ...c }))
          : (Array.isArray(r.clips) && r.clips.length
            ? [...new Set(r.clips.filter(c => c.type === 'video' && Number.isFinite(Number(c.mediaIndex))).map(c => Number(c.mediaIndex)))].map(ix => ({
                type: 'video',
                mediaIndex: ix,
                trimStart: 0,
                trimEnd: Number(state.videos[ix]?.duration) || 8
              }))
            : null);
        return {
          clips: cleanClips,
          video: r.cfg && Object.hasOwn(r.cfg, 'video') ? r.cfg.video : null
        };
      })
      .filter(m => m.clips || m.video !== null);
    const setIdeasBatchInProject = (ideas, source, requestedCount) => {
      if (!ideas.length) throw Error('No llegaron ideas para cargar.');
      const exactList = requestedCount > 0 ? ideas.slice(0, requestedCount) : ideas;
      const slots = mediaSlotsFromRows();
      const formatted = exactList.map((x, idx) => {
        const slot = slots.length ? slots[idx % slots.length] : null;
        const cfg = {};
        if (slot?.video !== null && slot?.video !== undefined) cfg.video = slot.video;
        else if (!slot && state.videos.length) cfg.video = String(idx % state.videos.length);
        return {
          ...x,
          id: x.id || `reel-${idx + 1}`,
          badge: x.badge || (x.topic ? x.topic.split(' ')[0].toUpperCase() : `EDICIÓN ${String(idx + 1).padStart(2, '0')}`),
          ...(slot?.clips ? { clips: slot.clips.map(c => ({ ...c })) } : {}),
          cfg
        };
      });
      loadRows(formatted);
      window.ReelsIdeaLibrary?.markUsed?.(exactList.map(x => x.id));
      state.projectName = 'lote-' + new Date().toISOString().slice(0, 10);
      const keptMedia = slots.length || state.videos.length || state.images.length;
      const savedCount = exactList.filter(x => x.custom).length;
      ideaStatus.textContent = `Lote de ${formatted.length} reel(s) de ${source}${savedCount ? ` · ${savedCount} de tus guiones guardados` : ''}${keptMedia ? ' · tus videos y fotos se mantienen' : ''}.`;
      status(`Lote nuevo listo: ${formatted.length} reel(s) con textos nuevos${keptMedia ? ' y los mismos videos/fotos' : ''}.`);
      toast(`✅ ${formatted.length} reel(s) con guiones nuevos${keptMedia ? ' (videos y fotos intactos)' : ''}`);
    };

    const BATCH_PREFS_KEY = 'reels-factory-batch-prefs-v1';
    const readBatchPrefs = () => {
      try {
        const parsed = JSON.parse(localStorage.getItem(BATCH_PREFS_KEY) || 'null');
        return {
          usePixabay: Boolean(parsed?.usePixabay),
          autoProduce: parsed?.autoProduce !== false,
          useVoice: parsed?.useVoice !== false,
          level: parsed?.level === 'fabrica' ? 'fabrica' : 'asistido',
          avatar: ['avatar', 'asistente', 'auto', 'no'].includes(parsed?.avatar) ? parsed.avatar : 'auto'
        };
      } catch {
        return { usePixabay: false, autoProduce: true, useVoice: true, level: 'asistido', avatar: 'auto' };
      }
    };
    const saveBatchPrefs = prefs => {
      try { localStorage.setItem(BATCH_PREFS_KEY, JSON.stringify(prefs)); } catch {}
    };

    const formatDurationEs = ms => {
      const totalSec = Math.max(0, Math.round(ms / 1000));
      if (totalSec < 60) return `${totalSec} s`;
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      return secs ? `${mins} min ${secs} s` : `${mins} min`;
    };

    /** Cartel de carga encima de la vista previa mientras se arma el reel que estás mirando. */
    const previewLoader = (() => {
      let el = null;
      const ensure = () => {
        if (el) return el;
        const host = canvas?.parentElement;
        if (!host) return null;
        if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
        el = document.createElement('div');
        el.className = 'preview-build-loader';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.innerHTML = '<div class="pbl-card"><div class="pbl-spin" aria-hidden="true"></div><strong class="pbl-title"></strong><span class="pbl-step"></span><div class="pbl-bar"><i></i></div><span class="pbl-pct"></span></div>';
        host.appendChild(el);
        return el;
      };
      return {
        show(rowIdx, frac, label) {
          if (rowIdx === null || rowIdx === undefined) return;
          const box = ensure();
          if (!box) return;
          // Solo sobre el reel que se está mirando; en los demás alcanza con la barra del lote
          box.hidden = rowIdx !== state.current;
          const pct = Math.round(clamp(Number(frac) || 0, 0, 1) * 100);
          box.querySelector('.pbl-title').textContent = `Armando el reel ${rowIdx + 1}…`;
          box.querySelector('.pbl-step').textContent = String(label || '').replace(/^Reel \d+:\s*/, '');
          box.querySelector('.pbl-bar i').style.width = `${pct}%`;
          box.querySelector('.pbl-pct').textContent = `${pct}%`;
        },
        hide() { if (el) el.hidden = true; }
      };
    })();

    const batchProgress = (() => {
      const panel = $('batchProgressPanel');
      const titleEl = $('batchProgressTitle');
      const metaEl = $('batchProgressMeta');
      const pctEl = $('batchProgressPct');
      const etaEl = $('batchProgressEta');
      const trackEl = $('batchProgressTrack');
      const fillEl = $('batchProgressFill');
      const detailEl = $('batchProgressDetail');
      const cancelBtn = $('batchProgressCancelBtn');
      const closeBtn = $('batchProgressCloseBtn');
      let stateRun = {
        startedAt: 0,
        total: 0,
        completed: 0,
        currentIdx: 0,
        currentFrac: 0,
        maxPct: 0,
        featuresText: '',
        timerId: null
      };

      const stopTimer = () => {
        if (stateRun.timerId) {
          clearInterval(stateRun.timerId);
          stateRun.timerId = null;
        }
      };

      const renderTick = () => {
        if (!panel || panel.hidden) return;
        const elapsedMs = Math.max(0, Date.now() - stateRun.startedAt);
        const rawOverall = stateRun.total > 0
          ? clamp((stateRun.completed + stateRun.currentFrac) / stateRun.total, 0, 1)
          : 0;
        const pct = Math.max(stateRun.maxPct, Math.min(99, Math.round(rawOverall * 100)));
        stateRun.maxPct = pct;
        if (fillEl) fillEl.style.width = `${pct}%`;
        if (trackEl) trackEl.setAttribute('aria-valuenow', String(pct));
        if (pctEl) pctEl.textContent = `${pct}%`;
        if (metaEl) {
          metaEl.textContent = `Transcurrido: ${formatDurationEs(elapsedMs)} · ${stateRun.completed}/${stateRun.total} listos${stateRun.featuresText ? ` · ${stateRun.featuresText}` : ''}`;
        }
        if (etaEl) {
          if (stateRun.completed >= 1 && elapsedMs >= 1500) {
            const avgPerReel = elapsedMs / stateRun.completed;
            const remainingReels = Math.max(0, stateRun.total - stateRun.completed - stateRun.currentFrac);
            const remainingMs = Math.max(1000, Math.round(avgPerReel * remainingReels));
            etaEl.textContent = `~${formatDurationEs(remainingMs)} restantes`;
          } else if (rawOverall >= 0.12 && elapsedMs >= 2500) {
            const remainingMs = Math.max(1000, Math.round((elapsedMs / rawOverall) - elapsedMs));
            etaEl.textContent = `~${formatDurationEs(remainingMs)} restantes`;
          } else {
            etaEl.textContent = 'Calculando tiempo restante…';
          }
        }
      };

      return {
        start(total, { usePixabay = true, useVoice = true } = {}) {
          if (!panel) return;
          stopTimer();
          const feats = [];
          if (usePixabay) feats.push('videos HD');
          if (useVoice) feats.push('voz neural');
          feats.push('música y subtítulos');
          stateRun = {
            startedAt: Date.now(),
            total,
            completed: 0,
            currentIdx: 0,
            currentFrac: 0,
            maxPct: 2,
            featuresText: feats.join(' + '),
            timerId: null
          };
          panel.classList.remove('is-done', 'is-cancelled');
          panel.classList.add('is-running');
          panel.hidden = false;
          if (cancelBtn) cancelBtn.hidden = false;
          if (closeBtn) closeBtn.hidden = true;
          stateRun.prefix = '🎬 Preparando lote';
          if (titleEl) titleEl.textContent = `${stateRun.prefix}: Reel 1 de ${total}`;
          if (detailEl) detailEl.textContent = 'Iniciando producción del lote…';
          renderTick();
          stateRun.timerId = setInterval(renderTick, 1000);
        },
        /** Cambia el encabezado de la barra (ej. «🏭 AI Video Factory»). */
        label(prefix) {
          stateRun.prefix = String(prefix || '🎬 Preparando lote');
          if (titleEl) titleEl.textContent = `${stateRun.prefix}: Reel ${stateRun.currentIdx + 1} de ${stateRun.total}`;
        },
        step(reelIndex, fraction, detailLabel, rowIdx = null) {
          if (!panel || panel.hidden) return;
          stateRun.currentIdx = reelIndex;
          stateRun.currentFrac = clamp(Number(fraction) || 0, 0, 1);
          if (titleEl) titleEl.textContent = `${stateRun.prefix || '🎬 Preparando lote'}: Reel ${reelIndex + 1} de ${stateRun.total}`;
          previewLoader.show(rowIdx, stateRun.currentFrac, detailLabel);
          if (detailEl && detailLabel) detailEl.textContent = detailLabel;
          renderTick();
        },
        reelDone(completedCount) {
          if (!panel || panel.hidden) return;
          stateRun.completed = completedCount;
          stateRun.currentFrac = 0;
          renderTick();
        },
        finish({ okCount = stateRun.total, failCount = 0 } = {}) {
          previewLoader.hide();
          if (!panel) return;
          stopTimer();
          const elapsedMs = Math.max(0, Date.now() - stateRun.startedAt);
          panel.classList.remove('is-running', 'is-cancelled');
          panel.classList.add(failCount ? 'is-cancelled' : 'is-done');
          if (fillEl) fillEl.style.width = '100%';
          if (trackEl) trackEl.setAttribute('aria-valuenow', '100');
          if (pctEl) pctEl.textContent = '100%';
          if (titleEl) {
            titleEl.textContent = failCount
              ? `⚠️ Lote finalizado: ${okCount} de ${stateRun.total} reels listos (${failCount} con error)`
              : `✅ ¡Lote listo! ${okCount} de ${stateRun.total} reels cargados`;
          }
          if (metaEl) metaEl.textContent = `${okCount}/${stateRun.total} listos${stateRun.featuresText ? ` · ${stateRun.featuresText}` : ''}`;
          if (etaEl) etaEl.textContent = `Completado en ${formatDurationEs(elapsedMs)}`;
          if (detailEl) {
            detailEl.textContent = failCount
              ? 'Algunos reels no pudieron completarse por completo; revisá la lista antes de exportar.'
              : 'Todos los videos, escenas y recursos solicitados ya están listos en vista previa.';
          }
          if (cancelBtn) cancelBtn.hidden = true;
          if (closeBtn) closeBtn.hidden = false;
        },
        cancel() {
          previewLoader.hide();
          if (!panel) return;
          stopTimer();
          const elapsedMs = Math.max(0, Date.now() - stateRun.startedAt);
          panel.classList.remove('is-running', 'is-done');
          panel.classList.add('is-cancelled');
          if (titleEl) titleEl.textContent = `⏹ Carga cancelada (${stateRun.completed} de ${stateRun.total} reels preparados)`;
          if (etaEl) etaEl.textContent = `Detenido a los ${formatDurationEs(elapsedMs)}`;
          if (detailEl) detailEl.textContent = 'Podés revisar los reels ya preparados o crear un lote nuevo.';
          if (cancelBtn) cancelBtn.hidden = true;
          if (closeBtn) closeBtn.hidden = false;
        },
        hide() {
          stopTimer();
          previewLoader.hide();
          if (panel) panel.hidden = true;
        }
      };
    })();

    let activeBatchRunId = 0;
    $('batchProgressCancelBtn')?.addEventListener('click', () => {
      activeBatchRunId++;
      batchProgress.cancel();
      ideaStatus.textContent = '⏹ Carga del lote cancelada.';
      status('⏹ Carga del lote cancelada.');
    });
    $('batchProgressCloseBtn')?.addEventListener('click', () => batchProgress.hide());

    /**
     * Produce UN reel del lote: Premium + control de calidad, dejando su estado en row.production
     * (ProductionQueue). Lo usan el lote y el botón «Reintentar» del tablero. Nunca lanza: devuelve { ok }.
     */
    const PQ = () => window.ProductionQueue;
    const notifyProduction = () => emit('reels:production', { rows: state.rows.length });
    /**
     * Guion flaco → la IA escribe las explicaciones. Muchos guiones de la biblioteca repiten las mismas 1–2 oraciones
     * en todos los campos: el reel quedaba con 2 explicaciones y terminaba sin desarrollar nada. Se le pide a la IA
     * (el mismo generador de «Ideas e IA») un guion del MISMO gancho y se toman sus explicaciones (assistantBlocks).
     * Si la IA no responde, sigue con lo que hay. Nunca lanza.
     */
    const enrichScriptForDirector = async (i, say, { force = false, editorialIssues = [] } = {}) => {
      const row = state.rows[i];
      const AD = window.AssistantDirector;
      if (!row || !AD) return false;
      const need = AD.LENGTHS[AD.lengthOf(row)]?.blocks || 4;
      if (!force && (row.assistantBlocks || []).filter(b => b?.voice).length >= need - 1) return false;
      if (!force && AD.narrationBlocks(row, need).length >= need) return false;
      say?.(force ? '🧠 Ajustando guion e interacción con IA…' : '🧠 El guion es corto: la IA está escribiendo las explicaciones…');
      try {
        const existing = [row.problem, row.development, row.value, row.delivery, row.application, row.reveal]
          .map(x => String(x || '').trim()).filter((x, k, a) => x && a.indexOf(x) === k).join(' ');
        const fixNote = editorialIssues.length ? ` Corregí: ${editorialIssues.map(x => x.code).join(', ')}.` : '';
        const { res } = await localApiFetch('/api/generate-ideas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic: state.clientContext?.topic || row.topicId || row.topic || 'marketing',
            count: 1,
            clientId: state.clientContext?.id || '',
            saveToDb: false,
            targetDuration: AD.lengthOf(row) === 'largo' ? 'largo' : 'medio',
            brief: `Desarrollá a fondo ESTE reel, mismo tema y mismo gancho: «${row.hook || ''}». ${existing} Cerrá la idea con una conclusión concreta y accionable en el último bloque antes del CTA. Prohibido inventar cifras, montos en dólares o porcentajes falsos.${fixNote}`.slice(0, 900),
            useAvatar: Boolean(state.directorMode && ['auto', 'editorial', 'clone_editorial', 'avatar', 'asistente'].includes(row.cfg?.directorStyle || 'auto')),
            learnedHints: window.ReelBrain?.promptHints?.() || '',
            ...(window.KSStrategy?.requestExtras?.() || {})
          })
        });
        const data = await res.json().catch(() => ({}));
        const idea = res.ok ? (data.ideas || [])[0] : null;
        if (!idea) return false;
        const blocks = (idea.assistantBlocks || []).filter(b => b && String(b.voice || '').trim().split(/\s+/).length >= 5);
        if (blocks.length >= 2) row.assistantBlocks = blocks.slice(0, 8);
        // Los campos vacíos o repetidos del guion se completan con los de la IA (el gancho del reel no se toca)
        for (const k of ['problem', 'development', 'value', 'delivery', 'application', 'reveal']) {
          const mine = String(row[k] || '').trim();
          const dup = mine && ['problem', 'development', 'value', 'delivery', 'application', 'reveal'].some(o => o !== k && String(row[o] || '').trim() === mine);
          if ((!mine || dup) && idea[k]) row[k] = idea[k];
        }
        if (idea.interaction && !row.interaction) row.interaction = idea.interaction;
        if (idea.question && !row.question) row.question = idea.question;
        if (idea.commentKeyword && !row.commentKeyword) row.commentKeyword = idea.commentKeyword;
        if (force && idea.hook && editorialIssues.some(x => x.code === 'hook-saludo') && !/^(hola|buen\s+d[ií]a|buenas\s+tardes|buenas\s+noches|bienvenidos?|en\s+este\s+video|hoy\s+te\s+voy\s+a\s+hablar)/i.test(String(idea.hook).trim())) {
          row.hook = String(idea.hook).trim();
        }
        if (force && idea.cta && editorialIssues.some(x => x.code === 'cta-sin-interaccion')) row.cta = idea.cta;
        say?.(`🧠 Guion ampliado: ${AD.narrationBlocks(row, need).length} explicaciones`);
        return true;
      } catch (_) {
        return false;
      }
    };

    const produceOneReel = async (i, { usePixabay = false, useVoice = true, runId = activeBatchRunId, onProgress } = {}) => {
      const row = state.rows[i];
      if (!row) return { ok: false };
      // Si el usuario pidió explícitamente producir este reel con Fábrica/Premium, sale del modo "solo fotos limpias".
      if (row.cfg?.cleanPhotosOnly) delete row.cfg.cleanPhotosOnly;
      PQ()?.mark(row, 'analisis');
      notifyProduction();
      // Con el Director activado, la fábrica arma el video con el Director (avatar / clon + apoyo, asistente,
      // charla…; si no hay cliente hablando, él mismo pasa a Producción Premium). Un solo constructor por reel.
      const viaDirector = state.directorMode === true && window.ReelDirector;
      if (viaDirector) {
        onProgress?.(0.03, 'Revisando que el guion alcance para desarrollar la idea…');
        const scriptCheck = window.ReelQC?.evaluateScript?.(row);
        const editorialIssues = (scriptCheck?.issues || []).filter(x => ['guion-repetitivo', 'cta-sin-interaccion', 'hook-saludo'].includes(x.code));
        if (editorialIssues.length) onProgress?.(0.04, 'Mejorando guion e interacción antes de armar…');
        await enrichScriptForDirector(i, m => { status(`🧠 Reel ${i + 1}: ${m}`); onProgress?.(0.06, m); }, { force: editorialIssues.length > 0, editorialIssues });
      }
      const teamLog = (agent, role, msg, kind = 'info') => {
        try { window.DirectorTeamLog?.push?.(agent, role, msg, kind); } catch (_) {}
      };
      let dirFrac = 0.08;
      const directorOpts = {
        log: m => {
          if (runId !== activeBatchRunId) return;
          status(`🎬 Reel ${i + 1}: ${m}`);
          window.__reelsFactoryNow = { index: i, msg: String(m), at: Date.now() };
          const ms = String(m);
          const who = /pixabay|pexels|material|apoyo|fondo|clip|imagen/i.test(ms) ? ['Renata Silva', 'Arte y Visuales']
            : /voz|graband|asistente|subt|audio|m[uú]sica/i.test(ms) ? ['Diego Ferreyra', 'Voz y Sonido']
            : /guion|gancho|pregunta|idea|nicho/i.test(ms) ? ['Valentina Ríos', 'Guionista']
            : /calidad|nota|qc/i.test(ms) ? ['Bruno Acosta', 'Calidad']
            : ['Tomás Herrera', 'Edición'];
          teamLog(who[0], who[1], `Reel #${i + 1}: ${ms}`, /error|fall|sin |⚠️/i.test(ms) ? 'warn' : 'info');
          const stage = /pixabay|pexels|material|clon|avatar|buscando/i.test(m) ? 'material' : /voz|graband|asistente|subt/i.test(m) ? 'edicion' : null;
          if (stage && row.production?.stage !== stage) { PQ()?.mark(row, stage, m); notifyProduction(); }
          // Avance aproximado según el paso que cuenta el Director (nunca retrocede)
          const k = String(m).match(/explicaci[oó]n (\d+)\/(\d+)/i);
          const f = k ? 0.35 + 0.4 * (Number(k[1]) / Number(k[2]))
            : /pie del avatar|clon del cliente/i.test(m) ? 0.2
            : /material del cliente|pixabay|pexels/i.test(m) ? 0.8
            : /aparece|cortando/i.test(m) ? 0.88
            : /transcrip|subt/i.test(m) ? 0.92 : dirFrac + 0.03;
          dirFrac = Math.min(0.95, Math.max(dirFrac, f));
          onProgress?.(dirFrac, m);
        }
      };
      const premiumOpts = {
        usePixabay,
        useVoice,
        onProgress: (frac, label) => {
          if (runId !== activeBatchRunId) return;
          onProgress?.(frac, label);
          const stage = PQ()?.fromProgress(frac, label);
          if (stage && row.production?.stage !== stage) { PQ().mark(row, stage, label); notifyProduction(); }
        },
        shouldCancel: () => runId !== activeBatchRunId,
        log: m => { if (runId === activeBatchRunId) status(`✨ Reel ${i + 1}: ${m}`); }
      };
      const res = window.DirectorHead
        ? await window.DirectorHead.prepare(i, { viaDirector, directorOpts, premiumOpts }).catch(err => ({ ok: false, error: err?.message || 'Error inesperado' }))
        : viaDirector
          ? await window.ReelDirector.prepare(i, directorOpts).catch(err => ({ ok: false, error: err?.message || 'Error inesperado' }))
          : await window.PremiumProducer.prepareReel(i, premiumOpts).catch(err => ({ ok: false, error: err?.message || 'Error inesperado' }));
      if (res?.cancelled) { PQ()?.mark(row, 'pendiente', 'cancelado'); notifyProduction(); return res; }
      if (!res?.ok) {
        PQ()?.fail(row, res?.error || res?.reason || 'Premium no pudo armar el reel');
        teamLog('Tomás Herrera', 'Edición', `Reel #${i + 1} no se pudo armar: ${res?.error || res?.reason || 'revisar material'}`, 'warn');
        if (window.DirectorHead) window.DirectorHead.learnOutcome(row, i, { ok: false, viaDirector });
        else {
          const brainKey = window.DirectorBrain?.reelKey(row, i);
          if (brainKey) { row.__brainKey = brainKey; window.DirectorBrain.reward(brainKey, 0.15); }
        }
      } else {
        PQ()?.mark(row, 'control');
        const isClipSpoken = ['avatar', 'charla'].includes(row.directorPlan?.style) || Boolean(row.directorPlan?.allowSilent);
        let qcScore = 0;
        if (window.ReelQC) {
          const { report } = window.ReelQC.repair(row, { total: effectiveReelDuration(i), voiceRequired: Boolean(useVoice) && !isClipSpoken, maxDuration: 90, clipDuration: qcClipDuration(i) }); // se pidió voz: si no se generó, el reel no se aprueba (salvo estilos con audio en el clip)
          row.qcReport = report;
          PQ()?.afterQc(row, report);
          if (report.status !== 'rechazado' && row.production) row.production.renderReady = true;
          qcScore = Number(row.production?.qc?.score) || 0;
          const issuesTxt = (report.issues || []).slice(0, 2).map(x => x.message).join(' · ');
          teamLog('Bruno Acosta', 'Calidad', `Reel #${i + 1} calificado ${Math.round(qcScore)}/100 (${report.status})${issuesTxt ? ` — ${issuesTxt}` : ''}`, report.status === 'rechazado' ? 'warn' : 'ok');
        } else {
          PQ()?.mark(row, 'listo');
          if (row.production) row.production.renderReady = true;
          teamLog('Tomás Herrera', 'Edición', `Reel #${i + 1} armado y listo.`, 'ok');
        }
        // Un solo punto de aprendizaje y autocrítica (cabeza única del Director)
        if (window.DirectorHead) {
          window.DirectorHead.learnOutcome(row, i, { ok: true, qcScore, viaDirector });
        } else {
          const brainKey = window.DirectorBrain?.reelKey(row, i);
          if (brainKey) row.__brainKey = brainKey;
          if (brainKey && window.ReelQC) window.DirectorBrain.reward(brainKey, qcScore / 100, { keep: true });
          if (brainKey && window.DirectorMind) {
            try {
              const crit = window.DirectorMind.critique(row, brainKey);
              if (row.directorPlan) row.directorPlan.thoughts = crit.thoughts;
              row.__dirSnapshot = window.DirectorMind.snapshot(row);
            } catch (_) {}
          }
        }
      }
      notifyProduction();
      changed();
      return res;
    };

    /** Reintenta un solo reel con las opciones del último lote, sin rehacer los demás. */
    const retryReel = async i => {
      if (!window.PremiumProducer || !state.rows[i]) return { ok: false };
      if (state._batchRunning || state.exporting) {
        toast('Esperá a que termine el lote o la exportación para reintentar');
        return { ok: false, busy: true };
      }
      const prefs = state.lastBatchPrefs || readBatchPrefs();
      status(`🔁 Reintentando el reel ${i + 1}…`);
      const res = await produceOneReel(i, { ...prefs, runId: activeBatchRunId });
      renderList();
      if (state.current === i) await loadVideo(i).then(() => drawCurrent(state.scrubT || 0));
      toast(res?.ok ? `🔁 Reel ${i + 1}: ${PQ()?.STAGES[state.rows[i].production?.stage]?.label || 'listo'}` : `⚠️ Reel ${i + 1} volvió a fallar: ${state.rows[i].production?.error || ''}`);
      return res;
    };
    /**
     * Director + AI Video Factory: los reels que tienen guion y todavía no están armados pasan por la cola de la
     * fábrica (material → edición → control de calidad), uno por vez y con su estado en el tablero.
     * Los que ya están armados o grabados no se tocan.
     */
    const produceRows = async ({ force = false, autoScripts = false, autoExport = false, rotateScripts = false } = {}) => {
      if (state._batchRunning || state.exporting) { toast('Ya hay un lote o una exportación en marcha'); return { ok: false, busy: true }; }
      const activeTopic = clientTopicId();
      const activeLabel = window.ReelsIdeaLibrary?.themes?.find(x => x.id === activeTopic)?.label || activeTopic || 'general';
      // 1) Si el usuario pidió guiones nuevos para no repetir los reels ya armados, rotar primero
      if (rotateScripts && window.ReelsIdeaLibrary) {
        const topic = activeTopic || $('ideaTopic')?.value || 'all';
        const count = Math.max(1, state.rows.length || Number($('ideaCount')?.value) || 6);
        const currentHooks = new Set(state.rows.map(r => String(r?.hook || '').trim().toLowerCase()).filter(Boolean));
        let freshIdeas = window.ReelsIdeaLibrary.pick(topic, count * 2).filter(x => !currentHooks.has(String(x?.hook || '').trim().toLowerCase())).slice(0, count);
        if (freshIdeas.length >= Math.max(1, Math.min(count, state.rows.length || count))) {
          const label = window.ReelsIdeaLibrary.themes?.find(x => x.id === topic)?.label || topic;
          setIdeasBatchInProject(freshIdeas, `guiones nuevos de ${label}`, freshIdeas.length);
          window.DirectorTeamLog?.push?.('Valentina Ríos', 'Guionista', `Roté a ${freshIdeas.length} guion(es) nuevos de «${label}» para no repetir los anteriores.`, 'ok');
        } else {
          // Si ya se recorrieron los guiones guardados, generar nuevos con IA
          state.rows.forEach(r => { if (r) { delete r.directorPlan; delete r.production; delete r.__dirTried; } });
          window.DirectorTeamLog?.push?.('Valentina Ríos', 'Guionista', `Ya recorrimos la biblioteca de «${activeLabel}». Genero guiones nuevos con las IAs.`, 'info');
          try {
            const genBody = {
              topic: activeTopic || ($('ideaTopic')?.value || 'marketing'),
              count,
              provider: 'auto',
              clientId: state.clientContext?.id || '',
              saveToDb: true,
              targetDuration: $('directorLengthSelect')?.value === 'largo' ? 'largo' : 'corto',
              brief: `${activeLabel}${state.clientContext?.name ? ` · cliente ${state.clientContext.name}` : ''} · evitar repetir estos ganchos: ${[...currentHooks].slice(0, 6).join(' | ')}`,
              learnedHints: window.ReelBrain?.promptHints?.() || '',
              ...(window.KSStrategy?.requestExtras?.() || {})
            };
            const { res } = await localApiFetch('/api/generate-ideas', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(genBody)
            });
            const data = await res.json().catch(() => ({}));
            const generated = Array.isArray(data?.ideas) ? data.ideas : (Array.isArray(data?.scripts) ? data.scripts : []);
            if (res.ok && generated.length) {
              if (window.ReelsIdeaLibrary?.appendToList) {
                const listId = data.dbSaved?.listId || `auto-${activeTopic || 'general'}`;
                const listLabel = data.dbSaved?.label || `IA · ${activeLabel}`;
                window.ReelsIdeaLibrary.appendToList({ id: listId, label: listLabel, source: 'ai', items: generated });
                refreshIdeaTopicsUI?.(listId);
              }
              setIdeasBatchInProject(generated, `IA (${data.provider || 'equipo'})`, generated.length);
              window.DirectorTeamLog?.push?.('Valentina Ríos', 'Guionista', `Creé ${generated.length} guion(es) nuevos con IA para «${activeLabel}».`, 'ok');
            }
          } catch (_) {}
        }
      }
      // 2) Si hay guiones cargados de OTRO nicho, cambiarlos automáticamente por guiones del rubro del cliente
      const offBefore = offTopicRows();
      if (offBefore.length && activeTopic) {
        const swapped = replaceScriptsForClient();
        window.DirectorTeamLog?.push?.('Sofía Mendoza', 'Dirección', `Detecté ${offBefore.length} guion(es) que NO eran de ${activeLabel}. Los reemplacé por ${swapped} guion(es) del rubro del cliente.`, 'warn');
      }
      // Quitar filas vacías o de ejemplo («Escribe aquí una frase…») antes de armar para evitar voz desfasada
      const cleanedRows = state.rows.filter(r => !isPlaceholderRow(r));
      if (cleanedRows.length && cleanedRows.length !== state.rows.length) {
        state.rows = cleanedRows;
        if (state.current >= state.rows.length) state.current = 0;
        renderList();
      }
      const getTodo = () => state.rows.map((r, i) => i).filter(i => {
        const r = state.rows[i];
        if (!r || isCarouselRow(r) || isPlaceholderRow(r) || !String(r.hook || r.voiceover || r.problem || '').trim()) return false; // sin guion real (o es carrusel estático) no hay nada que armar como reel
        // Lo ya armado no se rehace (solo con «Armar todos»); tampoco lo que está grabado
        if (r.production?.stage === 'entregado' && !force) return false;
        return force || !r.directorPlan?.beats?.length;
      });
      let todo = getTodo();
      if (!todo.length && autoScripts && window.ReelsIdeaLibrary) {
        const topic = activeTopic || $('ideaTopic')?.value || 'all';
        const count = Math.max(1, state.rows.length || Number($('ideaCount')?.value) || 6);
        let ideas = window.ReelsIdeaLibrary.pick(topic, count);
        let usedTopic = topic;
        // NUNCA mezclar 'all' (marketing, estética, etc.) cuando el cliente tiene un rubro definido
        if (!ideas.length && !activeTopic && topic !== 'all') {
          ideas = window.ReelsIdeaLibrary.pick('all', count);
          usedTopic = 'all';
        }
        if (ideas.length) {
          const label = window.ReelsIdeaLibrary.themes?.find(x => x.id === usedTopic)?.label || usedTopic;
          setIdeasBatchInProject(ideas, usedTopic === 'all' ? 'la base de datos local' : `guiones de ${label}`, ideas.length);
          window.DirectorTeamLog?.push?.('Valentina Ríos', 'Guionista', `Cargué ${ideas.length} guion(es) de «${label}» para este cliente (desde la biblioteca local).`, 'ok');
          todo = getTodo();
        } else {
          // Autonomía total: si no hay guiones del rubro, Valentina los crea sola con el equipo de IAs
          window.DirectorTeamLog?.push?.('Valentina Ríos', 'Guionista', `Nos quedamos sin guiones de «${activeLabel}». Me pongo a crear ${count} guiones nuevos del rubro con el equipo de IAs (sin frenar la producción).`, 'info');
          status(`✍️ Valentina Ríos creando ${count} guiones nuevos de «${activeLabel}»…`);
          try {
            const genBody = {
              topic: activeTopic || ($('ideaTopic')?.value || 'marketing'),
              count,
              provider: 'auto',
              clientId: state.clientContext?.id || '',
              saveToDb: true,
              targetDuration: $('directorLengthSelect')?.value === 'largo' ? 'largo' : 'corto',
              brief: `${activeLabel}${state.clientContext?.name ? ` · cliente ${state.clientContext.name}` : ''}`,
              learnedHints: window.ReelBrain?.promptHints?.() || '',
              ...(window.KSStrategy?.requestExtras?.() || {})
            };
            const { res } = await localApiFetch('/api/generate-ideas', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(genBody)
            });
            const data = await res.json().catch(() => ({}));
            const generated = Array.isArray(data?.ideas) ? data.ideas : (Array.isArray(data?.scripts) ? data.scripts : []);
            if (!res.ok || !generated.length) throw new Error(data?.error || 'La IA no devolvió guiones nuevos.');
            if (window.ReelsIdeaLibrary?.appendToList) {
              const listId = data.dbSaved?.listId || `auto-${activeTopic || 'general'}`;
              const listLabel = data.dbSaved?.label || `IA · ${activeLabel}`;
              window.ReelsIdeaLibrary.appendToList({ id: listId, label: listLabel, source: 'ai', items: generated });
              refreshIdeaTopicsUI?.(listId);
            }
            setIdeasBatchInProject(generated, `IA (${data.provider || 'equipo'})`, generated.length);
            window.DirectorTeamLog?.push?.('Valentina Ríos', 'Guionista', `Listo: creé y guardé ${generated.length} guion(es) nuevos de «${activeLabel}». Pasamos a producir.`, 'ok');
            todo = getTodo();
          } catch (genErr) {
            window.DirectorTeamLog?.push?.('Valentina Ríos', 'Guionista', `No pude generar guiones nuevos ahora (${genErr?.message || 'sin conexión con IA'}).`, 'warn');
            return { ok: false, count: 0, reason: `No pude crear guiones automáticos para «${activeLabel}» en este momento.` };
          }
        }
      }
      if (!todo.length) return { ok: true, count: 0 };
      window.DirectorTeamLog?.push?.('Sofía Mendoza', 'Dirección', `Arrancamos lote de ${todo.length} reel(s) para rubro «${activeLabel}».`, 'info');
      const runId = ++activeBatchRunId;
      const prefs = state.lastBatchPrefs || readBatchPrefs();
      state._batchRunning = true;
      todo.forEach(i => { state.rows[i].__dirTried = true; PQ()?.mark(state.rows[i], 'pendiente'); });
      notifyProduction();
      // Barra de progreso: qué reel se está armando, qué paso hace, % del lote y tiempo que falta
      batchProgress.start(todo.length, prefs);
      batchProgress.label?.(`🏭 AI Video Factory · armando ${todo.length} reel(s)`);
      $('batchProgressPanel')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      let ok = 0;
      let fail = 0;
      try {
        for (const [n, i] of todo.entries()) {
          if (runId !== activeBatchRunId) break;
          releaseClipVideosExcept(i);
          status(`🏭 AI Video Factory: armando reel ${i + 1} (${n + 1} de ${todo.length})…`);
          batchProgress.step(n, 0.02, `Reel ${i + 1}: leyendo el guion…`, i);
          const res = await produceOneReel(i, { ...prefs, runId, onProgress: (frac, label) => batchProgress.step(n, frac, `Reel ${i + 1}: ${label}`, i) });
          if (runId !== activeBatchRunId) break;
          if (res?.ok) ok++; else fail++;
          batchProgress.reelDone(n + 1);
          if (i === state.current) await loadVideo(i).then(() => drawCurrent(state.scrubT || 0));
          renderList();
          // Armado fluido por partes: libera el navegador entre cada reel para no saturar memoria ni video
          await new Promise(r => requestAnimationFrame(() => setTimeout(r, 140)));
        }
      } finally {
        if (runId === activeBatchRunId) state._batchRunning = false;
      }
      if (runId !== activeBatchRunId) return { ok: false, cancelled: true };
      batchProgress.finish({ okCount: ok, failCount: fail });
      // Cierre automático: el equipo debate el lote en la sala «Fábrica de Reels» y Gemini + Claude actualizan el Cerebro Principal
      try {
        const scores = todo.map(idx => Number(state.rows[idx]?.production?.qc?.score)).filter(n => Number.isFinite(n) && n > 0);
        const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
        const issues = todo.flatMap(idx => (state.rows[idx]?.qcReport?.issues || []).map(x => x.message)).filter(Boolean).slice(0, 4);
        window.KSTeamChat?.reportBatchDone?.({ niche: activeLabel, okCount: ok, failCount: fail, avgScore, issues });
      } catch (_) {}
      if (autoExport && state.autoExport && ok > 0 && typeof state._exportRange === 'function' && !state.exporting && state.rows.length) {
        const ready = state.rows.filter(r => ['listo', 'entregado'].includes(r.production?.stage)).length;
        if (ready) {
          status(`🎥 Director: grabando ${ready} reel(s) aprobados…`);
          state._exportOnlyReady = true;
          try {
            await state._exportRange({ from: 0, to: state.rows.length - 1, autoDownload: true });
          } finally {
            state._exportOnlyReady = false;
          }
          return { ok: true, count: todo.length, done: ok, exported: ready };
        }
        status(`⚠️ AI Video Factory: ${ok}/${todo.length} reel(s) armados, pero ninguno quedó aprobado para grabar. Revisalos en el tablero.`);
        return { ok: true, count: todo.length, done: ok, exported: 0 };
      }
      status(`🏭 AI Video Factory: ${ok}/${todo.length} reel(s) armados. Revisalos en el tablero y tocá Exportar.`);
      return { ok: true, count: todo.length, done: ok };
    };
    /** Rubro del cliente activo (id de tema de la biblioteca: trading, fitness…). */
    const clientTopicId = () => {
      const t = state.clientContext?.topic || '';
      return t && t !== 'all' ? t : '';
    };
    /** Reels cuyo guion salió de OTRO tema (por topicId o por texto del guion incompatible con el rubro). */
    const offTopicRows = () => {
      const t = clientTopicId();
      if (!t) return [];
      const isFinanceNiche = /trading|cripto|finanza|dinero|forex|propfirm/i.test(t);
      const MARKETING_LEAK_RE = /\b(plataforma de anuncios|campa[ñn]as? de branding|clics? se acumulan|pauta publicitaria|p[uú]blico fr[ií]o|agencia de marketing|est[eé]tica|cabina facial|limpieza facial|depilaci[oó]n|restaurante|men[uú] del d[ií]a|gimnasio)\b/i;
      return state.rows.map((r, i) => i).filter(i => {
        const r = state.rows[i];
        if (!r || r.custom || r.production?.stage === 'entregado') return false;
        if (r.topicId && r.topicId !== t) return true;
        if (isFinanceNiche) {
          const txt = `${r.hook || ''} ${r.problem || ''} ${r.development || ''} ${r.reveal || ''} ${r.voiceover || ''}`;
          if (MARKETING_LEAK_RE.test(txt)) return true;
        }
        return false;
      });
    };
    /** Cambia todos los guiones del lote por guiones del rubro del cliente (mismos videos/fotos). */
    const replaceScriptsForClient = () => {
      const t = clientTopicId();
      if (!t || !window.ReelsIdeaLibrary) return 0;
      const label = window.ReelsIdeaLibrary.themes?.find(x => x.id === t)?.label || t;
      const off = offTopicRows();
      let n;
      if (!state.rows.length || off.length === state.rows.length) {
        n = Math.max(1, state.rows.length || Number(ideaCount.value) || 6);
        setIdeasBatchInProject(window.ReelsIdeaLibrary.pick(t, n), `guiones de ${label}`, n);
      } else {
        // Solo se cambian los de otro tema: los reels del rubro (y lo ya producido) quedan como están
        const ideas = window.ReelsIdeaLibrary.pick(t, off.length);
        n = 0;
        off.forEach((i, k) => {
          const idea = ideas[k];
          const r = state.rows[i];
          if (!idea || !r) return;
          const { id, ...text } = idea;
          Object.assign(r, text, { topicId: idea.topicId || t });
          delete r.directorPlan; delete r.production; delete r.__dirTried;
          n++;
        });
        window.ReelsIdeaLibrary.markUsed?.(ideas.map(x => x.id));
        refreshAll();
      }
      if ($('ideaTopic') && [...$('ideaTopic').options].some(o => o.value === t)) $('ideaTopic').value = t;
      changed();
      notifyProduction();
      return n;
    };
    window.__reelsFactory = Object.freeze({ retryReel, produceOneReel, produceRows, offTopicRows, replaceScriptsForClient, clientTopicId });

    const prepareBatchWithPremium = async ({ usePixabay = false, useVoice = true } = {}) => {
      if (!window.PremiumProducer || !state.rows.length) return;
      const runId = ++activeBatchRunId;
      state.premiumMode = true;
      state.factoryMode = true;
      state.lastBatchPrefs = { usePixabay, useVoice };
      state._batchRunning = true;
      const done = () => { if (runId === activeBatchRunId) state._batchRunning = false; };
      const total = state.rows.length;
      let okCount = 0;
      let failCount = 0;
      state.rows.forEach(r => PQ()?.mark(r, 'pendiente'));
      notifyProduction();
      batchProgress.start(total, { usePixabay, useVoice });
      for (let i = 0; i < total; i++) {
        if (runId !== activeBatchRunId) return false;
        ideaStatus.textContent = `✨ Armando reel ${i + 1} de ${total} (escenas, voz y subtítulos)…`;
        status(`✨ Producción Premium: armando reel ${i + 1}/${total}…`);
        batchProgress.step(i, 0.02, 'Iniciando producción del reel…');
        const res = await produceOneReel(i, { usePixabay, useVoice, runId, onProgress: (frac, label) => batchProgress.step(i, frac, label) });
        if (runId !== activeBatchRunId) return false;
        if (res?.ok) okCount++;
        else failCount++;
        batchProgress.reelDone(i + 1);
        if (i === 0) {
          await loadVideo(0).then(() => drawCurrent(0));
        }
        renderList();
      }
      done();
      if (runId !== activeBatchRunId) return false;
      batchProgress.finish({ okCount, failCount });
      ideaStatus.textContent = failCount
        ? `⚠️ Lote terminado: ${okCount} de ${total} reel(s) listos (${failCount} con error).`
        : `✅ Lote de ${total} reel(s) armados y listos en vista previa.`;
      status(failCount
        ? `⚠️ Producción Premium: ${okCount}/${total} reels listos (${failCount} con error).`
        : `✅ ${total} reel(s) armados en Producción Premium.`);
      toast(failCount
        ? `⚠️ ${okCount}/${total} reel(s) listos (${failCount} con error)`
        : `🎬 ${total} reel(s) armados y listos para revisar o exportar`);
      return true;
    };

    /** Opción «Videos del avatar» del lote: el Director arma cada reel con el avatar del cliente (o sin él). */
    const applyBatchAvatarChoice = (choice, { useVoice = true } = {}) => {
      if (!['avatar', 'asistente', 'no'].includes(choice)) return; // automático: decide el Director reel por reel
      if (choice !== 'no') window.__reelsSetDirectorMode?.(true);
      // Las frases del avatar son ganchos sueltos ya grabados: no pueden contar el guion. Con voz en off, el avatar
      // abre y cierra y la voz cuenta la idea entera (estilo asistente); si eso falla, sigue Producción Premium con voz.
      const style = choice === 'no' ? 'auto' : (choice === 'avatar' && useVoice ? 'asistente' : choice);
      state.rows.forEach(r => {
        r.cfg = { ...(r.cfg || {}), directorStyle: style, directorFallback: choice !== 'no' && useVoice };
        if (!r.cfg.directorFallback) delete r.cfg.directorFallback;
        if (choice === 'no') r.avatarMode = false; else delete r.avatarMode;
        delete r.directorPlan; // se vuelve a armar con el estilo nuevo
      });
      if ($('directorStyleSelect') && choice !== 'no') $('directorStyleSelect').value = style;
      if ($('directorModeToggle') && choice !== 'no') $('directorModeToggle').checked = true;
      window.__reelsDirectorArmed = choice !== 'no'; // el usuario pidió el lote: el Director puede trabajar
      changed();
    };

    const runLibraryBatch = ({ usePixabay = false, autoProduce = true, useVoice = true, level = 'asistido', avatar = 'auto' } = {}) => {
      const requested = Math.max(1, Number(ideaCount.value) || 6);
      const ideas = window.ReelsIdeaLibrary.pick(ideaTopic.value, requested);
      setIdeasBatchInProject(ideas, 'la base de datos local', requested);
      applyBatchAvatarChoice(avatar, { useVoice });
      if (autoProduce && window.PremiumProducer) {
        // Nivel «fábrica»: después de armar, graba sola todo el lote (el control de calidad saltea los rechazados)
        prepareBatchWithPremium({ usePixabay, useVoice }).then(completed => {
          if (!completed) return; // lote cancelado o reemplazado: no se graba nada
          if (level !== 'fabrica' || typeof state._exportRange !== 'function' || state.exporting || !state.rows.length) return;
          const ready = state.rows.filter(r => ['listo', 'entregado'].includes(r.production?.stage)).length;
          if (!ready) return toast('Ningún reel pasó el control de calidad: revisalos en el tablero antes de grabar');
          status(`🎥 Nivel fábrica: grabando ${ready} reel(s) aprobados…`);
          state._exportOnlyReady = true; // solo los aprobados: los fallidos y frenados por calidad quedan para revisar
          return Promise.resolve(state._exportRange({ from: 0, to: state.rows.length - 1, autoDownload: true }))
            .finally(() => { state._exportOnlyReady = false; });
        }).catch(err => status(`⚠️ Lote: ${err?.message || err}`));
      } else {
        activeBatchRunId++;
        batchProgress.hide();
      }
    };

    const batchDlg = $('batchOptionsDialog');
    if (batchDlg) {
      const closeDlg = () => { try { batchDlg.close(); } catch { batchDlg.removeAttribute('open'); } };
      $('batchOptionsClose')?.addEventListener('click', closeDlg);
      $('batchOptionsCancel')?.addEventListener('click', closeDlg);
      $('batchOptionsConfirm')?.addEventListener('click', () => {
        const prefs = {
          usePixabay: Boolean($('batchOptPixabay')?.checked),
          autoProduce: Boolean($('batchOptAutoProduce')?.checked),
          useVoice: Boolean($('batchOptVoice')?.checked),
          level: $('batchOptLevel')?.value === 'fabrica' ? 'fabrica' : 'asistido',
          avatar: $('batchOptAvatar')?.value || 'auto'
        };
        saveBatchPrefs(prefs);
        closeDlg();
        try {
          runLibraryBatch(prefs);
        } catch (err) {
          ideaStatus.textContent = err.message;
        }
      });
    }

    $('useLibrary').onclick = () => {
      try {
        if (!batchDlg) {
          runLibraryBatch(readBatchPrefs());
          return;
        }
        const requested = Math.max(1, Number(ideaCount.value) || 6);
        const topicLabel = ideaTopic.options[ideaTopic.selectedIndex]?.textContent || ideaTopic.value;
        const ownCount = state.videos.length;
        if ($('batchOptionsSummary')) {
          $('batchOptionsSummary').textContent = `Vas a crear ${requested} reel(s) de "${topicLabel}"${ownCount ? ` (tenés ${ownCount} video(s) propios cargados)` : ' (sin videos propios cargados aún)'}.`;
        }
        const prefs = readBatchPrefs();
        if ($('batchOptPixabay')) $('batchOptPixabay').checked = prefs.usePixabay;
        if ($('batchOptAutoProduce')) $('batchOptAutoProduce').checked = prefs.autoProduce;
        if ($('batchOptVoice')) $('batchOptVoice').checked = prefs.useVoice;
        if ($('batchOptLevel')) $('batchOptLevel').value = prefs.level;
        if ($('batchOptAvatar')) $('batchOptAvatar').value = prefs.avatar;
        if (typeof batchDlg.showModal === 'function') {
          if (!batchDlg.open) batchDlg.showModal();
        } else {
          batchDlg.setAttribute('open', '');
        }
      } catch (err) {
        ideaStatus.textContent = err.message;
      }
    };

    $('downloadBank').onclick = () => {
      download(new Blob([window.ReelsIdeaLibrary.csv()], { type: 'text/csv;charset=utf-8' }), 'biblioteca-ideas-interactivas.csv');
    };

    const getAiOpts = () => ({
      provider: $('aiProvider')?.value || 'auto',
      ksMode: Boolean($('ideaKsMode')?.checked) || ideaTopic.value === 'ks-disenos'
    });

    $('generateAI').onclick = async () => {
      const count = clamp(Number(ideaCount.value) || 6, 1, 25);
      const { provider, ksMode } = getAiOpts();
      const topic = ideaTopic.value;
      const targetCat = await pickScriptsFolder({
        desc: `La IA va a crear ${count} guion(es). Elegí en qué carpeta guardarlos.`,
        suggested: resolveTargetCategoryForAi({ topic, ksMode })
      });
      if (!targetCat) return;
      $('generateAI').disabled = true;
      ideaStatus.textContent = `${provider === 'chatgpt' ? 'ChatGPT' : provider === 'gemini' ? 'Gemini' : 'La IA (Gemini / ChatGPT)'} está creando exactamente ${count} guion(es)…`;
      try {
        const { res } = await localApiFetch('/api/generate-ideas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic,
            count,
            provider,
            ksMode,
            clientId: state.clientContext?.id || '',
            saveToDb: true,
            listId: targetCat.listId,
            listLabel: targetCat.listLabel,
            targetDuration: $('aiTargetDuration')?.value || 'medio',
            brief: $('ideaBrief').value.trim() || state.clientContext?.name || '',
            learnedHints: window.ReelBrain?.promptHints?.() || '',
            ...(window.KSStrategy?.requestExtras?.() || {})
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Error(data.error || `El generador respondió ${res.status}.`);
        const ideas = data.ideas || [];
        if (ideas.length && window.ReelsIdeaLibrary?.appendToList) {
          const listId = data.dbSaved?.listId || targetCat.listId;
          const listLabel = data.dbSaved?.label || targetCat.listLabel;
          window.ReelsIdeaLibrary.appendToList({ id: listId, label: listLabel, source: 'ai', items: ideas });
          refreshIdeaTopicsUI(listId);
          await window.__reelsSyncDb?.pushScriptsToDb?.({ listId, label: listLabel, source: 'ai', items: ideas });
        }
        setIdeasBatchInProject(ideas, `${data.provider || 'IA'}`, count);
      } catch (err) {
        ideaStatus.textContent = `No se pudo conectar con la IA: ${err.message}. Inicia el servidor local de la agencia (./start-agency-bridge.sh).`;
      } finally {
        $('generateAI').disabled = false;
      }
    };

    // 🤖 Cosecha de guiones: cada ronda le pide a la IA guiones del tema con un ENFOQUE distinto
    // (así nunca repite la misma lista) y los suma a la base de datos sin duplicar ganchos.
    const HARVEST_ANGLES = [
      'Enfoque: errores comunes que la gente comete y cómo evitarlos. Gancho tipo "Si hacés esto, estás perdiendo…".',
      'Enfoque: mitos vs. realidad. Gancho que contradice una creencia popular del rubro.',
      'Enfoque: tutorial rápido en 3 pasos concretos que se puedan aplicar hoy.',
      'Enfoque: historia corta de un cliente típico (sin inventar cifras), con problema, giro y solución.',
      'Enfoque: preguntas frecuentes que hace la gente antes de comprar, respondidas en simple.',
      'Enfoque: antes y después (situación actual vs. situación ideal), cierre pidiendo comentar una palabra.',
      'Enfoque: opinión fuerte que divida aguas y genere debate en comentarios, con respeto.',
      'Enfoque: checklist para guardar ("guardá este reel"), 3 a 5 puntos accionables.',
      'Enfoque: detrás de escena del oficio, cosas que el cliente no ve.',
      'Enfoque: tendencias de este mes del rubro y cómo aprovecharlas.',
      'Enfoque: objeciones de precio y por qué conviene invertir, sin prometer resultados.',
      'Enfoque: humor cotidiano del rubro (situaciones con las que la audiencia se identifica).'
    ];
    const KS_HARVEST_ANGLES = [
      'Enfoque KS+: placa de servicios / beneficios con titular corto de 3-6 palabras y 3 puntos escaneables.',
      'Enfoque KS+: tip práctico de alto impacto visual con etiqueta "TIP" y consejo accionable en 1-2 frases.',
      'Enfoque KS+: oferta / cupos / llamado directo a WhatsApp o DM con botón claro.',
      'Enfoque KS+: error frecuente que frena ventas y cómo corregirlo en una lámina limpia.',
      'Enfoque KS+: frase de autoridad o marca personal que conecte emocionalmente y genere guardados.',
      'Enfoque KS+: antes y después visual del negocio o perfil, cerrando con palabra clave en comentarios.'
    ];
    let harvestCursor = Math.floor(Math.random() * HARVEST_ANGLES.length);
    if ($('harvestScriptsBtn')) {
      $('harvestScriptsBtn').onclick = async () => {
        const topic = ideaTopic.value || 'all';
        const rounds = clamp(Number($('harvestRounds')?.value) || 1, 1, 5);
        const { provider, ksMode } = getAiOpts();
        const targetCat = await pickScriptsFolder({
          desc: `Se van a traer guiones nuevos en ${rounds} ronda(s). Elegí en qué carpeta guardarlos.`,
          suggested: resolveTargetCategoryForAi({ topic, ksMode })
        });
        if (!targetCat) return;
        const listId = targetCat.listId;
        const listLabel = targetCat.listLabel;
        const btn = $('harvestScriptsBtn');
        btn.disabled = true;
        let added = 0;
        const anglesPool = ksMode ? KS_HARVEST_ANGLES : HARVEST_ANGLES;
        try {
          for (let r = 0; r < rounds; r++) {
            const angle = anglesPool[harvestCursor++ % anglesPool.length];
            // En automático todas las rondas van por Gemini (liviano, cupo holgado): ChatGPT gratis corta los prompts largos.
            const roundProvider = provider === 'auto' ? 'gemini' : provider;
            ideaStatus.textContent = `🤖 Ronda ${r + 1}/${rounds} (${roundProvider === 'chatgpt' ? 'ChatGPT' : 'Gemini'}): pidiendo guiones nuevos… (${angle.split('.')[0]})`;
            const brief = `${$('ideaBrief').value.trim() || state.clientContext?.name || ''} ${angle}`.trim().slice(0, 240);
            const { res } = await localApiFetch('/api/generate-ideas', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                topic,
                count: 12,
                brief,
                provider: roundProvider,
                ksMode,
                clientId: state.clientContext?.id || '',
                saveToDb: true,
                targetDuration: $('aiTargetDuration')?.value || 'medio',
                listId,
                listLabel,
                ...(window.KSStrategy?.requestExtras?.() || {})
              })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw Error(data.error || `El generador respondió ${res.status}.`);
            const roundIdeas = data.ideas || [];
            added += window.ReelsIdeaLibrary.appendToList({ id: listId, label: listLabel, source: 'ai', items: roundIdeas });
            if (roundIdeas.length) {
              await window.__reelsSyncDb?.pushScriptsToDb?.({ listId, label: listLabel, source: 'ai', items: roundIdeas });
            }
          }
          refreshIdeaTopicsUI(listId);
          ideaStatus.textContent = `✅ ${added} guiones nuevos guardados en "${listLabel}" (los repetidos se descartan).`;
          toast(`✅ ${added} guiones nuevos en la base de datos`);
        } catch (err) {
          ideaStatus.textContent = `${added ? `Se guardaron ${added} guiones. ` : ''}No se pudo seguir: ${err.message}`;
          if (added) refreshIdeaTopicsUI(listId);
        } finally {
          btn.disabled = false;
        }
      };
    }

    // Cargar archivo CSV desde local e incorporarlo a nuestra base de datos persistente (local + nube + PC)
    async function handleImportCsvToDb(file) {
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = parseCSV(text);
        if (!parsed.length) throw new Error('El CSV está vacío o no tiene guiones válidos.');
        const fileLabel = file.name.replace(/\.csv$/i, '').trim() || 'Listado CSV';
        const target = await pickScriptsFolder({
          desc: `El CSV "${file.name}" trae ${parsed.length} guion(es). Elegí en qué carpeta guardarlos.`,
          suggested: findScriptsFolderByLabel(fileLabel) || { listId: scriptsFolderIdFor(fileLabel), listLabel: fileLabel }
        });
        if (!target) { ideaStatus.textContent = 'Importación cancelada.'; return; }
        const before = window.ReelsIdeaLibrary.getCustomLists().find(l => l.id === target.listId)?.count || 0;
        const newCount = window.ReelsIdeaLibrary.appendToList({ id: target.listId, label: target.listLabel, source: 'csv', items: parsed });
        const listNow = window.ReelsIdeaLibrary.getCustomLists().find(l => l.id === target.listId);
        const added = { id: target.listId, label: target.listLabel, items: listNow ? listNow.items.slice(before) : [] };
        if (!newCount) toast('Todos los guiones del CSV ya estaban en la biblioteca');
        const syncRes = added.items.length
          ? await window.__reelsSyncDb?.pushScriptsToDb?.({ listId: added.id, label: added.label, source: 'csv', items: added.items })
          : { ok: true, savedTo: ['sin cambios'] };
        refreshIdeaTopicsUI(added.id);
        const where = syncRes?.ok ? ` · BD: ${syncRes.savedTo.join(' + ')}` : ' · guardado local (pendiente sync)';
        ideaStatus.textContent = `✅ "${added.label}" incorporado a la base de datos (${added.items.length} guiones${where}).`;
        status(`Listado CSV "${added.label}" guardado en BD (${added.items.length} guiones${where}).`);
        toast(`✅ "${added.label}" guardado en la BD (${added.items.length} guiones)`);
        openScriptsBrowser(added.id);
      } catch (err) {
        ideaStatus.textContent = err.message || 'Error al leer el archivo CSV.';
        toast(err.message || 'No se pudo importar el CSV');
      }
    }

    if ($('csvDbFile')) {
      $('csvDbFile').onchange = async e => {
        const f = e.target.files?.[0];
        if (f) await handleImportCsvToDb(f);
        e.target.value = '';
      };
    }
    if ($('sbCsvDbFile')) {
      $('sbCsvDbFile').onchange = async e => {
        const f = e.target.files?.[0];
        if (f) await handleImportCsvToDb(f);
        e.target.value = '';
      };
    }

    // Aplicar un guion al reel actual SIN modificar la edición en curso (conserva clips, diseño, fuentes, tiempos, etc.)
    function applyScriptWithoutTouchingEdit(script) {
      if (!script) return;
      if (!state.rows.length) {
        addBlankReel();
      }
      const r = state.rows[state.current];
      r.hook = script.hook || '';
      r.hook2 = script.hook2 || '';
      r.bridge = script.bridge || '';
      r.problem = script.problem || '';
      r.development = script.development || '';
      r.value = script.value || '';
      r.delivery = script.delivery || '';
      r.solution = script.solution || '';
      r.application = script.application || '';
      r.question = script.question || script.interactionQuestion || '';
      r.reveal = script.reveal || '';
      r.cta = script.cta || '';
      r.voiceover = script.voiceover || '';
      r.highlight = script.highlight || '';
      r.messages = Array.isArray(script.messages) ? script.messages.slice(0, 10) : [];
      r.description = script.description || '';
      r.hashtags = script.hashtags || '';
      if (script.badge) r.badge = script.badge;
      if (r.cfg?.ksElements?.length) window.KSLayer?.syncFromRowTexts?.(r);

      syncEditorFields();
      renderList();
      renderLayersTimeline();
      drawCurrent(state.scrubT);
      changed();
      toast(`✓ Guion aplicado al Reel #${String(state.current + 1).padStart(2, '0')} sin tocar tu edición`);
    }

    // Modal: Lista completa de guiones
    let sbPageSize = 60;
    let sbFiltered = [];

    function renderScriptsBrowser() {
      const listEl = $('sbList');
      const countEl = $('sbCountLabel');
      const moreBtn = $('sbLoadMoreBtn');
      if (!listEl) return;

      const topicId = $('sbTopicFilter')?.value || 'all';
      const q = ($('sbSearchInput')?.value || '').trim().toLowerCase();
      const allScripts = window.ReelsIdeaLibrary.all();

      sbFiltered = allScripts.filter(item => {
        if (topicId !== 'all') {
          const target = topicId === 'saludo-hora' ? window.ReelsIdeaLibrary.getTimeGreetingSlot().id : topicId;
          if (item.topicId !== target && !String(item.id || '').startsWith(`${target}-`)) return false;
        }
        if (q) {
          const hay = `${item.hook || ''} ${item.reveal || ''} ${item.badge || ''} ${item.hashtags || ''} ${item.topic || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      if (countEl) {
        countEl.textContent = `${sbFiltered.length.toLocaleString('es-AR')} guion${sbFiltered.length === 1 ? '' : 'es'} disponibles`;
      }

      const slice = sbFiltered.slice(0, sbPageSize);
      listEl.replaceChildren();

      if (!slice.length) {
        const empty = document.createElement('div');
        empty.className = 'clip-empty-msg';
        empty.textContent = 'No se encontraron guiones con ese filtro. Prueba otra búsqueda o carga un CSV a la BD.';
        listEl.append(empty);
        if (moreBtn) moreBtn.hidden = true;
        return;
      }

      const frag = document.createDocumentFragment();
      slice.forEach((script, idx) => {
        const card = document.createElement('div');
        card.className = 'sb-item';
        card.setAttribute('role', 'listitem');

        const body = document.createElement('div');
        body.className = 'sb-item-body';

        const top = document.createElement('div');
        top.className = 'sb-item-top';
        const tag = document.createElement('span');
        tag.className = 'sb-item-tag';
        tag.textContent = script.topic || script.badge || `Guion #${idx + 1}`;
        top.append(tag);

        const hookEl = document.createElement('div');
        hookEl.className = 'sb-item-hook';
        hookEl.textContent = script.hook;

        const revEl = document.createElement('div');
        revEl.className = 'sb-item-reveal';
        revEl.textContent = script.reveal || '';

        const badgesEl = document.createElement('div');
        badgesEl.className = 'sb-item-badges';
        if (script.pillar) {
          const p = document.createElement('span');
          p.className = 'sb-mini-pill';
          p.textContent = `Pilar: ${script.pillar}`;
          badgesEl.append(p);
        }
        if (script.suggestedTemplate || script.visualStyle) {
          const t = document.createElement('span');
          t.className = 'sb-mini-pill';
          t.textContent = `Estilo: ${P.templateById[script.suggestedTemplate]?.label || script.suggestedTemplate || script.visualStyle}`;
          badgesEl.append(t);
        }
        if (script.score?.average) {
          const sc = document.createElement('span');
          sc.className = 'sb-mini-pill score-pill';
          sc.textContent = `⭐ ${script.score.average}/10`;
          badgesEl.append(sc);
        }

        body.append(top, hookEl, revEl, badgesEl);

        const actions = document.createElement('div');
        actions.className = 'sb-item-actions';

        const applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.className = 'mini-btn accent-mini';
        applyBtn.textContent = '✓ Aplicar sin tocar edición';
        applyBtn.title = 'Reemplaza solo los textos del reel actual conservando clips, fuentes, efectos y tiempos';
        applyBtn.onclick = () => {
          applyScriptWithoutTouchingEdit(script);
          $('scriptsBrowserDialog')?.close();
        };

        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'mini-btn';
        addBtn.textContent = '+ Nuevo reel';
        addBtn.title = 'Agregar este guion como un reel adicional';
        addBtn.onclick = () => {
          state.rows.push({
            id: script.id || `reel-${Date.now().toString(36)}`,
            badge: script.badge || (script.topic ? script.topic.split(' ')[0].toUpperCase() : `EDICIÓN ${String(state.rows.length + 1).padStart(2, '0')}`),
            hook: script.hook,
            reveal: script.reveal || '',
            description: script.description || '',
            hashtags: script.hashtags || '',
            cfg: {}
          });
          state.current = state.rows.length - 1;
          $('to').value = String(state.rows.length);
          refreshAll();
          loadVideo(state.current).then(() => drawCurrent(0));
          changed();
          toast('Guion agregado como nuevo reel');
        };

        // Editar o borrar el guion de la base de datos
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'mini-btn';
        editBtn.textContent = '✏️ Editar';
        editBtn.onclick = () => {
          if (card.querySelector('.sb-edit')) return;
          const box = document.createElement('div');
          box.className = 'sb-edit';
          box.innerHTML = '<label>Gancho</label><textarea data-k="hook" rows="2"></textarea><label>Revelación</label><textarea data-k="reveal" rows="3"></textarea><label>Hashtags</label><input data-k="hashtags" type="text"><div class="sb-edit-actions"><button type="button" class="mini-btn accent-mini" data-save>💾 Guardar</button><button type="button" class="mini-btn" data-cancel>Cancelar</button></div>';
          box.querySelector('[data-k="hook"]').value = script.hook || '';
          box.querySelector('[data-k="reveal"]').value = script.reveal || '';
          box.querySelector('[data-k="hashtags"]').value = script.hashtags || '';
          box.querySelector('[data-cancel]').onclick = () => box.remove();
          box.querySelector('[data-save]').onclick = () => {
            const patch = Object.fromEntries([...box.querySelectorAll('[data-k]')].map(el => [el.dataset.k, el.value]));
            if (!patch.hook.trim()) return toast('El gancho no puede quedar vacío');
            window.ReelsIdeaLibrary.updateItem(script.id, patch);
            toast('✅ Guion actualizado en la base de datos');
            renderScriptsBrowser();
          };
          body.append(box);
        };
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'mini-btn danger';
        delBtn.textContent = '🗑';
        delBtn.title = 'Borrar este guion de la base de datos';
        delBtn.onclick = () => {
          if (!confirm(`¿Borrar este guion?\n\n"${script.hook}"`)) return;
          window.ReelsIdeaLibrary.deleteItem(script.id);
          refreshIdeaTopicsUI();
          renderScriptsBrowser();
          toast('🗑 Guion borrado');
        };
        if (script.edited) tag.textContent += ' · editado';

        actions.append(applyBtn, addBtn, editBtn, delBtn);
        card.append(body, actions);
        frag.append(card);
      });

      listEl.append(frag);
      if (moreBtn) {
        const remaining = sbFiltered.length - slice.length;
        moreBtn.hidden = remaining <= 0;
        if (remaining > 0) moreBtn.textContent = `Cargar más (${remaining} restantes)`;
      }
    }

    function openScriptsBrowser(preselectTopic = null) {
      const dlg = $('scriptsBrowserDialog');
      if (!dlg) return;
      sbPageSize = 60;
      refreshIdeaTopicsUI(preselectTopic);
      if ($('sbSearchInput')) $('sbSearchInput').value = '';
      renderScriptsBrowser();
      if (typeof dlg.showModal === 'function') {
        if (!dlg.open) dlg.showModal();
      } else {
        dlg.setAttribute('open', '');
      }
    }

    if ($('openScriptsBrowserBtn')) $('openScriptsBrowserBtn').onclick = () => openScriptsBrowser();
    if ($('openScriptsBrowserBtn2')) $('openScriptsBrowserBtn2').onclick = () => openScriptsBrowser(ideaTopic.value);
    if ($('closeScriptsBrowser')) $('closeScriptsBrowser').onclick = () => $('scriptsBrowserDialog')?.close();
    if ($('closeScriptsBrowser2')) $('closeScriptsBrowser2').onclick = () => $('scriptsBrowserDialog')?.close();
    if ($('sbTopicFilter')) {
      $('sbTopicFilter').onchange = () => { sbPageSize = 60; renderScriptsBrowser(); };
    }
    if ($('sbSearchInput')) {
      $('sbSearchInput').oninput = () => { sbPageSize = 60; renderScriptsBrowser(); };
    }
    if ($('sbLoadMoreBtn')) {
      $('sbLoadMoreBtn').onclick = () => { sbPageSize += 80; renderScriptsBrowser(); };
    }
    if ($('sbNewSaveBtn')) {
      $('sbNewSaveBtn').onclick = async () => {
        const hook = ($('sbNewHook')?.value || '').trim();
        const hook2 = ($('sbNewHook2')?.value || '').trim();
        const reveal = ($('sbNewReveal')?.value || '').trim();
        const cta = ($('sbNewCta')?.value || '').trim();
        const label = ($('sbNewListName')?.value || 'Ideas propias').trim() || 'Ideas propias';
        const hashtags = ($('sbNewHashtags')?.value || '').trim();
        if (!hook) return toast('Escribí al menos el gancho principal');
        const btn = $('sbNewSaveBtn');
        btn.disabled = true;
        try {
          const enriched = window.ReelsIdeaLibrary?.enrichScript
            ? window.ReelsIdeaLibrary.enrichScript({ hook, hook2, reveal, cta, hashtags, source: 'manual' })
            : { hook, hook2, reveal, cta, hashtags, source: 'manual' };
          const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'propias';
          // Si ya hay una carpeta (o tema) con ese nombre, la idea va ahí en vez de crear otra.
          const listId = findScriptsFolderByLabel(label)?.listId || `manual-${slug}`;
          window.ReelsIdeaLibrary?.appendToList?.({ id: listId, label, source: 'manual', items: [enriched] });
          const syncRes = await window.__reelsSyncDb?.pushScriptsToDb?.({ listId, label, source: 'manual', items: [enriched] });
          if ($('sbNewHook')) $('sbNewHook').value = '';
          if ($('sbNewHook2')) $('sbNewHook2').value = '';
          if ($('sbNewReveal')) $('sbNewReveal').value = '';
          if ($('sbNewCta')) $('sbNewCta').value = '';
          refreshIdeaTopicsUI(listId);
          renderScriptsBrowser();
          toast(syncRes?.ok ? `✅ Idea guardada en BD (${syncRes.savedTo.join(' + ')})` : '✅ Idea guardada localmente');
        } finally {
          btn.disabled = false;
        }
      };
    }

    localApiFetch('/api/hyperframes/status', { cache: 'no-store' }).then(({ res }) => res.ok ? res.json() : null).then(info => {
      if (!info) return;
      ideaStatus.textContent = info.geminiReady
        ? 'Servidor local de la agencia conectado: Gemini 2.5 Flash y HyperFrames MP4 están listos.'
        : 'Servidor local activo; falta GEMINI_API_KEY en tradeshare. El banco interactivo local sigue disponible.';
    }).catch(() => {});

    // Export batch
    $('stop').onclick = () => {
      state.stop = true;
      status('Deteniendo después del reel actual…');
    };

    async function saveExportedBlobToAgency({ blob, filename, idea, thumbnailDataUrl, format, avatarPhrases = [], durationSec = 0 }) {
      const clientId = String(state.clientContext?.id || '').trim();
      if (!clientId || !blob) return { ok: false, skipped: true };
      const outFormat = format === 'story' ? 'story' : 'reel';
      try {
        const { res } = await localApiFetch(`/api/agency/admin/clients/${encodeURIComponent(clientId)}/reels-factory/save-production`, {
          method: 'POST',
          headers: {
            'Content-Type': String(blob.type || 'video/webm').split(';')[0].trim() || 'video/webm',
            'X-Filename': encodeURIComponent(filename || `${outFormat}_${Date.now()}.webm`),
            'X-Hook': encodeURIComponent(idea?.hook || ''),
            'X-Reveal': encodeURIComponent(idea?.reveal || ''),
            'X-Caption': encodeURIComponent(idea?.description || ''),
            'X-Hashtags': encodeURIComponent(idea?.hashtags || ''),
            'X-Auto-Publish': '1',
            'X-Publish-Now': '0',
            'X-Format': outFormat,
            // Para el ranking de retención: qué dijo el avatar y cuánto dura el reel
            'X-Avatar-Phrases': encodeURIComponent(JSON.stringify(avatarPhrases.slice(0, 6).map(p => String(p).slice(0, 140)))),
            'X-Duration-Sec': String(Number(durationSec) || '')
          },
          body: blob
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success) {
          return { ok: false, error: data?.error || `HTTP ${res.status}` };
        }
        return { ok: true, data };
      } catch (err) {
        return { ok: false, error: err?.message || 'Error de conexión' };
      }
    }

    /* `onItem(item)`: si viene, cada pieza se entrega apenas se graba y NO se guarda el video en memoria
     * (un lote de 30 reels eran más de 2 GB vivos en la página). Lo devuelto trae solo los datos de cada pieza. */
    async function exportRange({ from, to, autoDownload = true, onItem = null, asIs = false, manual = false } = {}) {
      if (!state.rows.length) {
        throw new Error('Sube videos o importa frases antes de exportar.');
      }
      if (!canvas.captureStream || !window.MediaRecorder) {
        throw new Error('Este navegador no soporta grabación WebM. Usa Chrome o Edge de escritorio.');
      }
      const startIdx = clamp(Number(from) || 0, 0, state.rows.length - 1);
      const endIdx = clamp(Number(to ?? (state.rows.length - 1)), 0, state.rows.length - 1);
      if (endIdx < startIdx) {
        throw new Error('El reel final debe ser igual o mayor al inicial.');
      }
      // Exportación manual (asIs): NO reorganizar capas ni modificar nada; exportar tal cual se creó
      if (!asIs) {
        for (let k = startIdx; k <= endIdx; k++) organizeRowLayout(k, { quiet: true });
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
        // Reels, historias o ambos (la historia es la misma pieza 9:16 recortada a 15 s)
        const kinds = state.outKind === 'both' ? ['reel', 'story'] : [state.outKind === 'story' ? 'story' : 'reel'];
        for (let i = startIdx; i <= endIdx && !state.stop; i++) {
          // Carrusel estático de feed: exportar láminas como imágenes JPG 1080×1350 (NO video .mp4).
          if (isCarouselRow(state.rows[i]) && window.KSLayer?.downloadStills) {
            status(`🖼 Exportando carrusel ${i + 1} como imágenes 1080×1350…`);
            await window.KSLayer.downloadStills({ rowsIdx: [i], format: 'feed' });
            continue;
          }
         for (const kind of kinds) {
          if (state.stop) break;
          if (!asIs && !manual && state._exportOnlyReady && !['listo', 'entregado'].includes(state.rows[i]?.production?.stage)) {
            status(`⏭ Reel ${i + 1} no se graba: está «${window.ProductionQueue?.STAGES[state.rows[i]?.production?.stage]?.label || 'sin armar'}».`);
            state._storyPass = false;
            break;
          }
          state._storyPass = kind === 'story';
          state.current = i;
          // Exportación manual (asIs) o reel "solo fotos limpias" (cleanPhotosOnly): nunca re-armar, nunca agregar voz en off, guion, subtítulos, botones ni reparaciones automáticas
          if (!asIs && !state.rows[i]?.cfg?.cleanPhotosOnly) {
            // Producción Audiovisual Premium / Director automático antes de grabar
            const usePremium = state.premiumMode !== false && state.factoryMode && window.PremiumProducer;
            const armed = Boolean(state.rows[i]?.directorPlan?.beats?.length);
            const alreadyReady = state.rows[i]?.production?.renderReady === true || state.rows[i]?.directorPlan?.renderReady === true;
            if (alreadyReady && armed) {
              // Ya aprobado y listo para render: no se re-arma en silencio antes de exportar
            } else if (state.directorMode === true && !armed && window.__reelsFactory?.produceOneReel) {
              // Director activado y reel sin armar: lo arma la AI Video Factory (sin agregar voz en off si no se pidió)
              status(`🏭 AI Video Factory: armando el reel ${i + 1} antes de grabar…`);
              const prep = await window.__reelsFactory.produceOneReel(i, { ...(state.lastBatchPrefs || {}), useVoice: state.lastBatchPrefs ? Boolean(state.lastBatchPrefs.useVoice) : true }).catch(err => ({ ok: false, reason: err.message }));
              if (!prep?.ok) status(`⚠️ Reel ${i + 1}: ${prep?.reason || prep?.error || 'no se pudo armar'}`);
            } else if (usePremium) {
              status(`✨ Producción Premium: armando y evaluando reel ${i + 1}…`);
              const prep = await window.PremiumProducer.ensureQualityBeforeExport(i, {
                usePixabay: state.directorMode === true,
                log: m => status(`✨ Reel ${i + 1}: ${m}`)
              }).catch(err => ({ ok: false, reason: err.message }));
              if (!prep.ok && prep.reason) status(`⚠️ Reel ${i + 1}: ${prep.reason}`);
            } else if (state.directorMode === true && window.ReelDirector && !window.ReelDirector.isOn(state.rows[i])) {
              status(`🎬 Director: armando el reel ${i + 1} (material y textos)…`);
              const prep = await window.ReelDirector.prepare(i, { log: m => status(`🎬 Reel ${i + 1}: ${m}`) }).catch(err => ({ ok: false, reason: err.message }));
              if (!prep.ok) status(`⚠️ Reel ${i + 1}: ${prep.reason} · se graba con la plantilla.`);
            }
            if (!manual && state._exportOnlyReady && !['listo', 'entregado'].includes(state.rows[i]?.production?.stage)) {
              status(`⏭ Reel ${i + 1} no se graba: está «${window.ProductionQueue?.STAGES[state.rows[i]?.production?.stage]?.label || 'sin armar'}».`);
              state._storyPass = false;
              break;
            }
            // VQC: chequeos medibles + reparación segura (no toca lo manual ni lo bloqueado). Queda en row.qcReport
            // y viaja con los metadatos del reel. En modo fábrica un error crítico frena ESE reel, no el lote.
            // Se evalúa una vez por reel (en la primera pasada) y contra el reel completo, no el corte de 15 s de historia
            if (window.ReelQC && state.rows[i] && kind === kinds[0]) {
              const wasStory = state._storyPass;
              state._storyPass = false;
              const fullTotal = effectiveReelDuration(i);
              state._storyPass = wasStory;
              const { report } = window.ReelQC.repair(state.rows[i], {
                total: fullTotal,
                voiceRequired: Boolean(state.rows[i].directorPlan?.premium && (state.rows[i].voice || (state.lastBatchPrefs ? state.lastBatchPrefs.useVoice : true))),
                maxDuration: 90,
                clipDuration: qcClipDuration(i)
              });
              state.rows[i].qcReport = report;
              window.ProductionQueue?.afterQc(state.rows[i], report);
              emit('reels:production', { index: i });
              if (report.repairs.length) status(`🛠 Reel ${i + 1}: ${report.repairs.join(' · ')}`);
              if (report.status === 'rechazado') {
                const why = report.critical.map(x => x.message).join(' ');
                if (!manual && state.factoryMode && state._exportOnlyReady) {
                  status(`⛔ Reel ${i + 1} no se grabó (control de calidad): ${why} Corregilo y volvé a exportar solo ese reel.`);
                  toast(`⛔ Reel ${i + 1} necesita revisión: ${why}`);
                  state._storyPass = false;
                  break; // ni reel ni historia de este reel; el lote sigue con el próximo
                }
                status(`⚠️ Reel ${i + 1}: aviso de calidad (${why}) — se exporta y guarda igual porque lo pediste vos.`);
                toast(`⚠️ Reel ${i + 1}: aviso de calidad (${why}). Se exporta igual.`);
              }
            }
          }
          releaseClipVideosExcept(i);
          await loadVideo(i);
          setCounter();
          renderList();
          syncControls();
          status(`Grabando ${kind === 'story' ? 'historia' : 'reel'} ${i + 1} de ${endIdx + 1} (${P.templateById[value(i, 'style')]?.label || ''})…`);

          let blob;
          window.ProductionQueue?.mark(state.rows[i], 'render', kind === 'story' ? 'historia' : 'reel');
          emit('reels:production', { index: i });
          try { blob = await recordOne(i, quality); }
          catch (err) {
            // Un reel que no se pudo grabar no frena el lote: queda con su error para reintentarlo
            window.ProductionQueue?.fail(state.rows[i], err);
            emit('reels:production', { index: i });
            persist();
            status(`⚠️ Reel ${i + 1} no se pudo grabar: ${err?.message || err}. Sigo con el próximo.`);
            break;
          }
          finally { state._storyPass = false; }
          // Grabación a saltos (el navegador dibujó pocos cuadros): el archivo existe pero no se da por bueno
          const rend = state.rows[i]?.lastRender;
          if (blob && rend && rend.fps < Math.min(20, rend.targetFps * 0.6)) {
            window.ProductionQueue?.needsHuman(state.rows[i], `La grabación salió a ${rend.fps} cuadros/s (se esperaban ${rend.targetFps}): el video se ve a saltos. Grabalo con la pestaña visible y sin otras tareas pesadas.`);
            status(`⚠️ Reel ${i + 1}: grabado a ${rend.fps} cuadros/s, se ve a saltos. Queda para revisar.`);
            emit('reels:production', { index: i });
            persist();
          } else if (blob) { window.ProductionQueue?.mark(state.rows[i], 'entregado', kind === 'story' ? 'historia' : 'reel'); try { window.DirectorMind?.learnFromEdits(state.rows[i], window.DirectorBrain?.nicheOf(state.rows[i])); } catch (_) {} window.DirectorBrain?.reward(window.DirectorBrain.reelKey(state.rows[i], i), 1); emit('reels:production', { index: i }); persist(); }
          let thumbnailDataUrl = '';
          try {
            const thumbCanvas = document.createElement('canvas');
            thumbCanvas.width = 360;
            thumbCanvas.height = 640;
            const tCtx = thumbCanvas.getContext('2d');
            if (tCtx) {
              tCtx.drawImage(canvas, 0, 0, 360, 640);
              thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);
            }
          } catch {}
          const ext = String(blob.type || '').toLowerCase().includes('mp4') ? 'mp4' : 'webm';
          const filename = `${kind === 'story' ? 'historia' : 'reel'}-${String(i + 1).padStart(3, '0')}.${ext}`;
          const idea = state.rows[i] || {};
          // Un reel frenado por calidad (p. ej. grabado a saltos) se descarga para revisarlo, pero NO se programa ni se publica
          const heldForReview = idea.production?.stage === 'intervencion';
          const avatarPhrases = avatarPhrasesOfRow(i);
          const durationSec = Number(state.rows[i]?.lastRender?.duration) || 0;
          const item = { blob, filename, index: i, idea, thumbnailDataUrl, format: kind, heldForReview, avatarPhrases, durationSec };
          if (typeof onItem === 'function') {
            let delivered = null;
            try { delivered = await onItem(item); }
            catch (err) { delivered = { ok: false, error: String(err?.message || err) }; }
            blobs.push({ filename, index: i, idea, format: kind, heldForReview, mime: blob.type, size: blob.size, delivered, avatarPhrases, durationSec });
          } else {
            blobs.push(item);
          }
          if (autoDownload) {
            download(blob, filename);
            if (heldForReview) {
              status(`✋ ${kind === 'story' ? 'Historia' : 'Reel'} ${i + 1} descargado pero no programado: necesita revisión.`);
            } else if (window.parent && window.parent !== window) {
              try {
                window.parent.postMessage({
                  type: 'karen:reels-exported',
                  blob,
                  filename,
                  idea,
                  thumbnailDataUrl,
                  format: kind
                }, '*');
              } catch {}
            } else if (state.clientContext?.id) {
              status(`📅 Programando ${kind === 'story' ? 'historia' : 'reel'} ${i + 1} en la cola…`);
              const saved = await saveExportedBlobToAgency({ blob, filename, idea, thumbnailDataUrl, format: kind, avatarPhrases, durationSec });
              if (saved.ok) {
                status(`✅ ${kind === 'story' ? 'Historia' : 'Reel'} ${i + 1} programado automáticamente.`);
              } else if (!saved.skipped) {
                status(`⚠️ ${kind === 'story' ? 'Historia' : 'Reel'} ${i + 1} descargado, pero no se pudo programar: ${saved.error}`);
              }
            }
          }

          const pct = Math.round(((i - startIdx + 1) / (endIdx - startIdx + 1)) * 100);
          $('progress').value = pct;
          await new Promise(resolve => setTimeout(resolve, 350));
         }
        }

        const manifest = {
          ...project(),
          exports: blobs.map(x => ({
            filename: x.filename,
            index: x.index + 1,
            mime: x.blob?.type ?? x.mime,
            size: x.blob?.size ?? x.size
          }))
        };
        emit('reels:exported', { project: manifest, files: blobs });
        const fmtLabel = blobs.every(x => String(x.blob?.type ?? x.mime ?? '').toLowerCase().includes('mp4')) ? 'MP4 (100% calidad)' : 'video';
        status(`Exportados ${blobs.length} ${fmtLabel}.`);
        return blobs;
      } finally {
        state.exporting = false;
        emit('reels:production', { exportDone: true }); // el tablero vuelve a mostrar «Reintentar»
        $('export').disabled = false;
        $('stop').disabled = true;
        state.stop = false;
        canvas.width = 1080;
        canvas.height = 1920;
        releaseClipVideosExcept(state.current);
        drawCurrent(0);
      }
    }

    // Selector "Qué generar": reels, feed 4:5, historias o ambos (se recuerda)
    try { state.outKind = localStorage.getItem('reels-factory-out-kind') || 'reel'; } catch { state.outKind = 'reel'; }
    const syncOutKind = () => {
      document.querySelectorAll('#outKindGroup [data-kind]').forEach(b => b.classList.toggle('on', b.dataset.kind === state.outKind));
      if ($('export')) $('export').textContent = state.outKind === 'story' ? '● Exportar historias' : state.outKind === 'both' ? '● Exportar reels + historias' : state.outKind === 'feed' ? '● Exportar video 4:5' : '● Exportar reels';
      const ex = $('export'); // ícono + tooltip del rediseño (studio.css dibuja data-ic)
      if (ex) { ex.dataset.ic = state.outKind === 'story' ? 'amp_stories' : state.outKind === 'both' ? 'collections' : state.outKind === 'feed' ? 'crop_portrait' : 'movie'; ex.dataset.tip = ex.textContent.replace(/^●\s*/, ''); }
    };
    document.querySelectorAll('#outKindGroup [data-kind]').forEach(b => {
      b.onclick = () => {
        state.outKind = b.dataset.kind;
        try { localStorage.setItem('reels-factory-out-kind', state.outKind); } catch {}
        syncOutKind();
        if (['reel', 'story', 'feed'].includes(state.outKind)) {
          window.KSLayer?.setFormat?.(state.outKind, { silent: true });
        }
        toast(state.outKind === 'story' ? '📱 Formato: Historias 9:16' : state.outKind === 'feed' ? '🖼 Formato: Feed 4:5' : state.outKind === 'both' ? '✨ Se generará el reel y su versión historia' : '🎬 Formato: Reels 9:16');
      };
    });
    syncOutKind();

    $('export').onclick = async () => {
      try {
        const from = clamp(Number($('from').value) || 1, 1, Math.max(1, state.rows.length)) - 1;
        const to = clamp(Number($('to').value) || state.rows.length, 1, Math.max(1, state.rows.length)) - 1;
        const blobs = await exportRange({ from, to, autoDownload: true, asIs: true, manual: true });
        toast(`¡${blobs.length} pieza(s) exportadas!`);
      } catch (err) {
        status('Error al exportar: ' + err.message);
        toast(err.message);
      }
    };

    /* HyperFrames MP4 Pro Integration (Pure Motion Graphics — No Images/Videos Needed) */
    /**
     * HyperFrames renderiza solo imagen: le pegamos la voz en off (con sus cortes y velocidad) y la música del
     * editor, mezcladas con ducking. Si algo falla, se avisa y queda el MP4 mudo (no se pierde el render).
     */
    async function muxEditorAudioIntoHyperframes(i, data) {
      const r = state.rows[i];
      if (!r?.voice?.url && !state.audio?.url) return data;
      if (!window.ReelAudioMix) return data;
      try {
        const voiceEnd = r?.voice?.url ? window.ReelAudioTimeline.endOf(r.voiceClips?.length ? r.voiceClips : [{ start: 0, srcIn: 0, dur: null }], r.voice.duration) : 0;
        const total = Number(data.videoSeconds) || Math.max(voiceEnd, effectiveReelDuration(i));
        status(`🎚 Mezclando voz y música del reel #${i + 1} en el MP4…`);
        const mix = await window.ReelAudioMix.renderWav({
          total,
          voice: r?.voice,
          voiceClips: r?.voiceClips,
          voiceVolume: state.mix.voice,
          music: state.audio,
          musicClips: state.musicClips,
          musicVolume: state.audioVolume,
          musicFade: state.audioFade
        });
        if (!mix) return data;
        const audioUrl = await window.ReelAudioMix.blobToDataUrl(mix.blob);
        const { res } = await localApiFetch('/api/hyperframes/add-audio', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ storedFilename: data.storedFilename, audioUrl })
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || !out.downloadUrl) throw new Error(out.error || `HTTP ${res.status}`);
        if (voiceEnd > total + 0.25) {
          toast(`⚠️ Reel #${i + 1}: la voz dura ${voiceEnd.toFixed(1)} s y el video HyperFrames ${total.toFixed(1)} s; el final de la voz quedó cortado.`);
        }
        return { ...data, ...out, filename: data.filename, audioMixed: true, audioPeak: mix.peak };
      } catch (err) {
        console.warn('[hyperframes] no se pudo mezclar el audio', err);
        toast(`⚠️ Reel #${i + 1}: el MP4 de HyperFrames salió sin audio (${err?.message || err}).`);
        return data;
      }
    }

    function buildHyperframesPayload(i) {
      const row = state.rows[i] || { hook: 'Tu idea principal aparece aquí', reveal: '', badge: '' };
      const opts = options(i);
      const tpl = P.templateById[opts.style] || P.templates[0];
      const pal = opts.palette && opts.palette !== 'auto'
        ? (P.palettes.find(p => p.id === opts.palette) || tpl)
        : tpl;
      const headFontObj = P.fonts.find(f => f.id === opts.font);
      const bodyFontId = opts.bodyFont && opts.bodyFont !== 'auto' ? opts.bodyFont : (tpl?.defaults?.bodyFont || 'plus-jakarta');
      const bodyFontObj = P.fonts.find(f => f.id === bodyFontId);
      const theme = $('hfTheme')?.value || 'auto';
      const quality = $('exportQuality')?.value || '1080x1920@30';

      const hfDur = Number(opts.duration) || 8;
      const hfBeats = window.StudioItems?.beats(i) || [];
      return {
        beats: hfBeats,
        reelIndex: i,
        hook: row.hook || '',
        reveal: row.reveal || '',
        badge: row.badge || `EDICIÓN ${String(i + 1).padStart(2, '0')}`,
        handle: state.handle || '',
        watermarkSize: state.watermarkSize || 14,
        logoDataUrl: state.clientLogoDataUrl || '',
        logoSize: state.logoSize || 74,
        logoOpacity: state.logoOpacity ?? 0.85,
        duration: Number(opts.duration) || 8,
        style: opts.style || 'editorial',
        theme,
        quality,
        textScale: Number(opts.textScale) || 1,
        uppercaseHook: Boolean(opts.uppercaseHook || tpl?.upper),
        progressBar: opts.progressBar !== false,
        fontStack: headFontObj?.stack || '',
        bodyFontStack: bodyFontObj?.stack || '',
        palette: {
          fg: pal?.fg,
          secondary: pal?.secondary,
          accent: pal?.accent,
          tint: pal?.tint,
          lightCard: Boolean(pal?.lightCard)
        }
      };
    }

    /* Traduce un guion completo (hook / hook2 / problema / desarrollo / mensajes / valor / solución / pregunta / cta)
     * al formato de escenas dinámicas HyperFrames (6 a 10 escenas interactivas). */
    function populateHfBrandSelect() {
      const sel = $('hfBrandStyle');
      const list = window.PostDesigner?.BRAND_LIST || [];
      if (!sel || !list.length || sel.options.length > 1) return;
      const featured = list.filter(b => b.featured);
      const rest = list.filter(b => !b.featured);
      const addGroup = (label, items) => {
        if (!items.length) return;
        const og = document.createElement('optgroup');
        og.label = label;
        items.forEach(b => {
          const opt = document.createElement('option');
          opt.value = b.id;
          opt.textContent = `${b.label}${b.category ? ` · ${b.category}` : ''}`;
          og.appendChild(opt);
        });
        sel.appendChild(og);
      };
      addGroup('★ 15 Estilos Destacados', featured);
      addGroup(`Catálogo extendido (${rest.length} más)`, rest);
    }
    populateHfBrandSelect();

    function pickHfBrand(i) {
      const selVal = $('hfBrandStyle')?.value || 'auto';
      const PD = window.PostDesigner;
      if (selVal !== 'auto' && PD?.BRANDS?.[selVal]) return PD.BRANDS[selVal];
      if (PD?.pickRotatedBrand) return PD.pickRotatedBrand(i + (state.varietySeed || 0));
      return { id: 'noche', accent: '' };
    }

    function wrapTitleLines(text, maxLines = 3) {
      const words = String(text || '').trim().split(/\s+/).filter(Boolean);
      if (!words.length) return ['Tu idea', 'principal'];
      const perLine = Math.max(2, Math.ceil(words.length / maxLines));
      const lines = [];
      for (let i = 0; i < words.length && lines.length < maxLines; i += perLine) lines.push(words.slice(i, i + perLine).join(' '));
      return lines;
    }
    function extractKeyword(...texts) {
      for (const t of texts) {
        const m = String(t || '').match(/["“']([A-ZÁÉÍÓÚÑ0-9]{3,14})["”']/);
        if (m) return m[1];
      }
      return 'INFO';
    }
    function buildScenesPayloadFromRow(i) {
      const row = state.rows[i] || { hook: 'Tu idea principal aparece aquí', reveal: '', badge: '' };
      const opts = options(i);
      const quality = $('exportQuality')?.value || '1080x1920@30';
      const wps = 2.3;
      const readDur = (txt, min, max) => Math.min(max, Math.max(min, (String(txt || '').trim().split(/\s+/).filter(Boolean).length / wps) + 1.0));
      const hookLines = wrapTitleLines(row.hook, 3);
      const hook2Text = row.hook2 || '';
      const msgs = Array.isArray(row.messages) ? row.messages.filter(Boolean) : [];
      const revealParts = String(row.reveal || '').split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
      const keyword = extractKeyword(row.cta, row.reveal).slice(0, 14);
      const brandObj = pickHfBrand(i);

      let scenes = [];
      if (Array.isArray(row.scenes) && row.scenes.length >= 4) {
        scenes = row.scenes.slice(0, 14).map(sc => {
          const t = String(sc.type || 'title');
          if (t === 'title') return { type: 'title', dur: readDur(sc.title || sc.text, 2.6, 4.4), emoji: '😮', caption: clipCaption140(String(sc.title || sc.text || '')), data: { lines: wrapTitleLines(sc.title || sc.text, 3), accent: wrapTitleLines(sc.title || sc.text, 3).slice(-1)[0] } };
          if (t === 'poll') return { type: 'poll', dur: 3.4, emoji: '🗳️', caption: clipCaption140(String(sc.title || '')), data: { title: sc.title || '¿Vos qué elegís?', options: sc.options || ['Sí, me pasa', 'Ya lo resolví'] } };
          if (t === 'quote') return { type: 'quote', dur: readDur(sc.text || sc.title, 3.2, 5.2), emoji: '💡', caption: clipCaption140(String(sc.text || sc.title || '')), data: { tag: row.badge || 'CLAVE', text: sc.text || sc.title || '' } };
          if (t === 'checklist' || t === 'steps') return { type: t, dur: readDur((sc.items || []).join(' '), 3.6, 7.5), emoji: '✅', caption: clipCaption140(String(sc.title || '')), data: { title: sc.title || 'Paso a paso', items: sc.items || [] } };
          if (t === 'cta') return { type: 'cta', dur: readDur(sc.title || row.cta, 3.2, 5), emoji: '👇', caption: clipCaption140(String(row.cta || sc.title || '')), data: { line: 'Comentá', keyword, after: row.interaction || 'y te lo mando por mensaje', user: 'vos' } };
          return { type: 'list', dur: readDur((sc.items || []).join(' '), 3.5, 7), emoji: '💡', caption: clipCaption140(String(sc.title || '')), data: { title: sc.title || 'Puntos clave', tone: 'good', items: sc.items || [sc.text || ''] } };
        });
      } else {
        scenes.push({ type: 'title', dur: readDur(row.hook, 2.8, 4.2), emoji: '😮', caption: clipCaption140(String(row.hook || '')), data: { lines: hookLines, accent: hookLines[hookLines.length - 1] } });
        if (hook2Text) {
          scenes.push({ type: 'title', dur: readDur(hook2Text, 2.4, 3.6), emoji: '👀', caption: clipCaption140(hook2Text), data: { lines: wrapTitleLines(hook2Text, 2), accent: wrapTitleLines(hook2Text, 2).slice(-1)[0] } });
        }
        const problemItems = [row.problem, row.development].filter(Boolean);
        if (problemItems.length) {
          scenes.push({ type: 'list', dur: readDur(problemItems.join(' '), 3.6, 6.5), emoji: '⚠️', caption: clipCaption140(problemItems[0]), data: { title: 'Lo que frena el resultado', tone: 'bad', items: problemItems } });
        } else if (msgs.length >= 2) {
          scenes.push({ type: 'list', dur: readDur(msgs.slice(0, 2).join(' '), 3.5, 6), emoji: '⚠️', caption: clipCaption140(msgs[0]), data: { title: 'Lo que está pasando', tone: 'bad', items: msgs.slice(0, 2) } });
        }
        const stepItems = msgs.length >= 3 ? msgs.slice(problemItems.length ? 0 : 2, 6) : revealParts.slice(0, 3);
        if (stepItems.length > 1) {
          scenes.push({ type: 'checklist', dur: readDur(stepItems.join(' '), 4.0, 7.5), emoji: '✅', caption: clipCaption140(stepItems[0]), data: { title: 'Cómo resolverlo paso a paso', items: stepItems } });
        }
        const valueText = row.solution || row.value || row.reveal || '';
        if (valueText) {
          scenes.push({ type: 'quote', dur: readDur(valueText, 3.2, 5.5), emoji: '💡', caption: clipCaption140(valueText), data: { tag: row.badge || 'SOLUCIÓN', text: valueText } });
        }
        if (row.question) {
          scenes.push({ type: 'poll', dur: 3.4, emoji: '🗳️', caption: clipCaption140(row.question), data: { title: row.question, options: ['Me pasa seguido', 'Ya lo apliqué'] } });
        }
        scenes.push({ type: 'cta', dur: readDur(row.cta || `Comentá ${keyword}`, 3.2, 5), emoji: '👇', caption: clipCaption140(row.cta || `Comentá ${keyword}`), data: { line: 'Comentá', keyword, after: row.interaction || 'y te lo mando por mensaje', user: 'vos' } });
      }
      return {
        engine: 'scenes',
        reelIndex: i,
        scenes,
        brandId: brandObj.id || 'noche',
        brand: { accent: (P.templateById[opts.style] || {}).accent || brandObj.accent || '' },
        handle: state.handle || '',
        quality
      };
    }

    async function checkHyperframesStatus() {
      const pill = $('hfStatusPill');
      if (!pill) return false;
      try {
        const { res } = await localApiFetch('/api/hyperframes/status', { cache: 'no-store' });
        const data = await res.json();
        if (data?.hyperframesReady) {
          pill.textContent = data.geminiReady ? 'Agencia Local: Gemini + MP4 listo' : 'HyperFrames MP4 listo';
          pill.className = 'pill-tag hf-ready';
          return true;
        }
        pill.textContent = 'HyperFrames no instalado';
        pill.className = 'pill-tag hf-offline';
        return false;
      } catch {
        pill.textContent = 'Inicia ./start-agency-bridge.sh';
        pill.className = 'pill-tag hf-offline';
        return false;
      }
    }

    async function previewHyperframesCurrent() {
      if (!state.rows.length) {
        toast('Carga primero al menos 1 guion o reel');
        return;
      }
      const btn = $('hfPreviewBtn');
      if (btn) btn.disabled = true;
      try {
        status('Generando vista previa HTML de HyperFrames…');
        const useScenes = $('hfScenesEngine')?.checked !== false;
        const payload = useScenes ? buildScenesPayloadFromRow(state.current) : buildHyperframesPayload(state.current);
        const { res, baseUrl } = await localApiFetch('/api/hyperframes/preview', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.previewUrl) {
          throw new Error(data.error || 'No se pudo generar la vista previa. Inicia el servidor local de la agencia.');
        }
        window.open(`${baseUrl}${data.previewUrl}`, '_blank', 'noopener');
        status(`Vista previa HyperFrames abierta (${data.theme}). Haz clic en el video para pausar/reanudar.`);
        toast('Vista previa HyperFrames abierta');
      } catch (err) {
        status('Error en vista previa HyperFrames: ' + err.message);
        toast(err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    async function exportHyperframesRange({ from, to, autoDownload = true, asIs = false } = {}) {
      if (!state.rows.length) {
        throw new Error('Primero carga al menos un guion o reel para renderizar.');
      }
      if (state.exporting) {
        throw new Error('Ya hay una exportación en curso.');
      }
      if (state.playing) cancelPlay();

      const startIdx = Math.min(from, to);
      const endIdx = Math.max(from, to);
      const total = endIdx - startIdx + 1;
      if (!asIs) {
        for (let k = startIdx; k <= endIdx; k++) organizeRowLayout(k, { quiet: true });
      }

      state.exporting = true;
      state.stop = false;
      $('export').disabled = true;
      if ($('hfExportBtn')) $('hfExportBtn').disabled = true;
      $('stop').disabled = false;
      $('progress').value = 0;

      const rendered = [];
      try {
        for (let i = startIdx; i <= endIdx && !state.stop; i++) {
          state.current = i;
          setCounter();
          renderList();
          syncControls();

          // HyperFrames solo dibuja escenas de texto: un reel con avatar perdería la cara y la voz del avatar
          if (state.rows[i]?.avatarMode || getClipsForRow(i).some(c => isAvatarClip(c))) {
            status(`⏭ Reel #${i + 1} tiene avatar: HyperFrames no lleva video ni su voz. Exportalo con «Exportar» (grabación normal).`);
            toast(`⏭ Reel #${i + 1} con avatar: exportalo con la grabación normal, no con HyperFrames.`);
            continue;
          }
          const useScenes = $('hfScenesEngine')?.checked !== false;
          const payload = useScenes ? buildScenesPayloadFromRow(i) : buildHyperframesPayload(i);
          payload.filename = `reel-${String(i + 1).padStart(3, '0')}`;
          status(`HyperFrames renderizando MP4 ${i - startIdx + 1}/${total} (Reel #${i + 1} · ${useScenes ? 'escenas dinámicas' : (payload.theme || '')})…`);

          const { res, baseUrl } = await localApiFetch('/api/hyperframes/render', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload)
          });
          let data = await res.json().catch(() => ({}));
          if (!res.ok || !data.downloadUrl) {
            throw new Error(data.error || 'Falló el renderizado con HyperFrames. Inicia el servidor local de la agencia.');
          }
          data = await muxEditorAudioIntoHyperframes(i, data);

          rendered.push({ ...data, index: i, idea: state.rows[i] || {} });

          if (autoDownload) {
            const dlUrl = `${baseUrl}${data.downloadUrl}`;
            const a = document.createElement('a');
            a.href = dlUrl;
            a.download = data.filename;
            document.body.appendChild(a);
            a.click();
            a.remove();

            if ((window.parent && window.parent !== window) || state.clientContext?.id) {
              try {
                const blobRes = await fetch(dlUrl);
                if (!blobRes.ok) {
                  status(`⚠️ ${state.outKind === 'story' ? 'Historia' : 'Reel'} ${i + 1} descargado, pero no se pudo leer el archivo para programarlo (HTTP ${blobRes.status}).`);
                } else {
                  const blob = await blobRes.blob();
                  const idea = state.rows[i] || {};
                  const outFormat = state.outKind === 'story' ? 'story' : 'reel';
                  if (window.parent && window.parent !== window) {
                    window.parent.postMessage({
                      type: 'karen:reels-exported',
                      blob,
                      filename: data.filename,
                      idea,
                      thumbnailDataUrl: '',
                      format: outFormat
                    }, '*');
                  } else {
                    status(`📅 Programando ${outFormat === 'story' ? 'historia' : 'reel'} ${i + 1} en la cola…`);
                    const saved = await saveExportedBlobToAgency({ blob, filename: data.filename, idea, thumbnailDataUrl: '', format: outFormat });
                    if (saved.ok) {
                      status(`✅ ${outFormat === 'story' ? 'Historia' : 'Reel'} ${i + 1} programado automáticamente.`);
                    } else if (!saved.skipped) {
                      status(`⚠️ ${outFormat === 'story' ? 'Historia' : 'Reel'} ${i + 1} descargado, pero no se pudo programar: ${saved.error}`);
                    }
                  }
                }
              } catch (err) {
                status(`⚠️ ${state.outKind === 'story' ? 'Historia' : 'Reel'} ${i + 1} descargado, pero no se pudo programar: ${err?.message || 'error de red'}`);
              }
            }
          }

          const pct = Math.round(((i - startIdx + 1) / total) * 100);
          $('progress').value = pct;
        }

        const manifest = {
          ...project(),
          engine: 'hyperframes',
          exports: rendered.map(x => ({
            filename: x.filename,
            index: x.index + 1,
            mime: 'video/mp4',
            size: x.size,
            theme: x.theme,
            durationMs: x.durationMs
          }))
        };
        emit('reels:exported', { project: manifest, files: rendered, engine: 'hyperframes' });
        status(`¡Listo! ${rendered.length} video(s) MP4 renderizados con HyperFrames.`);
        return rendered;
      } finally {
        state.exporting = false;
        $('export').disabled = false;
        if ($('hfExportBtn')) $('hfExportBtn').disabled = false;
        $('stop').disabled = true;
        state.stop = false;
      }
    }

    if ($('hfPreviewBtn')) $('hfPreviewBtn').onclick = previewHyperframesCurrent;
    if ($('hfExportBtn')) {
      $('hfExportBtn').onclick = async () => {
        try {
          const from = clamp(Number($('from').value) || 1, 1, Math.max(1, state.rows.length)) - 1;
          const to = clamp(Number($('to').value) || state.rows.length, 1, Math.max(1, state.rows.length)) - 1;
          const files = await exportHyperframesRange({ from, to, autoDownload: true, asIs: true });
          toast(`¡${files.length} MP4 renderizado(s) con HyperFrames!`);
        } catch (err) {
          status('Error HyperFrames: ' + err.message);
          toast(err.message);
        }
      };
    }
    state._exportHyperframesRange = exportHyperframesRange;
    state._applyClientLogoDataUrl = applyClientLogoDataUrl;
    state._restoreSavedLogo = restoreSavedLogo;
    checkHyperframesStatus();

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
    state._exportRange = exportRange;
  }

  /* Boot */
  restoreLocal();
  initSelects();
  bindEvents();
  // Al llegar la estrategia del cliente, el semáforo de la Biblia se recalcula con sus datos comprobados
  window.addEventListener('ks:strategy', e => {
    // Si la Fábrica se abrió solo con ?clientId=, el rubro sale de la estrategia del cliente
    const niche = String(e.detail?.niche || '').trim();
    if (niche && !state.clientContext?.niche) {
      const meta = { ...(state.clientContext || {}), name: state.clientContext?.name || e.detail?.businessName || '', niche };
      state.clientContext = { id: state.clientContext?.id || new URLSearchParams(location.search).get('clientId') || 'client', ...meta, topic: normalizeClientTopic(niche, meta) };
      window.__reelsClientTopic = state.clientContext.topic;
      if ($('ideaTopic') && [...$('ideaTopic').options].some(o => o.value === state.clientContext.topic)) $('ideaTopic').value = state.clientContext.topic;
    }
    const r = state.rows[state.current]; if (r) renderBibleUi(r);
  });
  // Detectar contexto automático de cliente desde URL (?client=...&topic=...&handle=...)
  try {
    const qs = new URLSearchParams(window.location.search);
    const qClient = qs.get('client') || qs.get('name');
    const qTopic = qs.get('topic') || qs.get('niche') || qs.get('rubro');
    const qHandle = qs.get('handle');
    if (qClient || qTopic || qHandle) {
      state.clientContext = {
        id: qs.get('clientId') || qHandle || qClient || 'client',
        name: qClient || '',
        handle: qHandle || '',
        niche: qTopic || '',
        topic: normalizeClientTopic(qTopic, { name: qClient, handle: qHandle })
      };
      if (qHandle) {
        state.handle = qHandle.startsWith('@') ? qHandle : `@${qHandle}`;
        if ($('handle')) $('handle').value = state.handle;
      }
      if ($('ideaTopic') && [...$('ideaTopic').options].some(o => o.value === state.clientContext.topic)) {
        $('ideaTopic').value = state.clientContext.topic;
      }
      if (typeof state._restoreSavedLogo === 'function') state._restoreSavedLogo();
    }
  } catch (_) {}

  updateVideoLibraryUI();
  refreshAll();
  if (state.rows.length) {
    loadVideo(state.current).then(() => drawCurrent(0));
  } else {
    drawCurrent(0);
  }
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => drawCurrent(state.scrubT)).catch(() => {});
  }
  // Las fuentes web se descargan recién cuando algo las usa: se precargan todas para que la
  // vista previa y la exportación muestren la cursiva real y no la de respaldo.
  if (document.fonts?.load && window.ReelPresets?.fonts) {
    const families = window.ReelPresets.fonts.map(f => f.stack.split(',')[0].trim());
    Promise.allSettled(families.flatMap(f => [document.fonts.load(`400 32px ${f}`), document.fonts.load(`700 32px ${f}`), document.fonts.load(`italic 700 32px ${f}`)]))
      .then(() => drawCurrent(state.scrubT)).catch(() => {});
  }

  /* ---------- Motion que se adapta al video ----------
   * Antes de que aparezca cada modelo (0,6 s antes), se mira el cuadro del video SIN textos encima:
   * se elige la franja menos cargada (sin tapar caras/objetos ni los textos del reel) y el tema de
   * color que contrasta (tarjeta oscura sobre video claro, clara sobre video oscuro). Se calcula una
   * sola vez por modelo; si lo movés a mano, se respeta tu posición. */
  const adaptProbe = document.createElement('canvas');
  adaptProbe.width = 54;
  adaptProbe.height = 96;
  function adaptMotionToFrame(ctx, row, t) {
    const list = row?.cfg?.dynamicFx;
    if (!Array.isArray(list) || !list.length || !state.rows.length) return;
    const pending = list.filter(fx => (fx.auto || fx.adaptive) && !fx.adapted && fx.adapt !== false
      && !(Number(fx.dx) || Number(fx.dy)) && t >= (Number(fx.start) || 0) - 0.6 && t < (Number(fx.start) || 0) + (Number(fx.duration) || 3));
    if (!pending.length) return;
    // Sin video ni foto de fondo no hay nada que mirar: se deja como está
    if (!getClipsForRow(state.current).length) { pending.forEach(fx => { fx.adapted = true; }); return; }
    // Solo se decide con el clip que va a estar en pantalla cuando aparezca el modelo, y ya cargado
    const nowEntry = resolveTimelineAt(state.current, t);
    const ready = clip => {
      if (!clip) return false;
      if (clip.type === 'image') return Boolean(state.images[clip.mediaIndex]);
      const el = state.videos[clip.mediaIndex]?.el;
      return Boolean(el && el.readyState >= 2);
    };
    const usable = pending.filter(fx => {
      const at = resolveTimelineAt(state.current, Number(fx.start) || 0);
      return at && nowEntry && at.clipIndex === nowEntry.clipIndex && (nowEntry.transitionProgress ?? 1) >= 1 && ready(nowEntry.clip);
    });
    if (!usable.length) return;
    let data;
    try {
      const g = adaptProbe.getContext('2d', { willReadFrequently: true });
      g.drawImage(ctx.canvas, 0, 0, adaptProbe.width, adaptProbe.height);
      data = g.getImageData(0, 0, adaptProbe.width, adaptProbe.height).data;
    } catch { pending.forEach(fx => { fx.adapted = true; }); return; }
    const PW = adaptProbe.width, PH = adaptProbe.height;
    const lum = (x, y) => { const k = (y * PW + x) * 4; return (0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]) / 255; };
    // Carga visual de una franja: contraste + bordes (donde hay caras, objetos o texto del video)
    const band = (y0, y1) => {
      const a = Math.max(0, Math.floor(y0 * PH)), b = Math.min(PH - 1, Math.ceil(y1 * PH));
      let sum = 0, sum2 = 0, edges = 0, n = 0;
      for (let y = a; y <= b; y++) for (let x = 2; x < PW - 2; x++) {
        const v = lum(x, y);
        sum += v; sum2 += v * v; n++;
        if (x > 2) edges += Math.abs(v - lum(x - 1, y));
        if (y > a) edges += Math.abs(v - lum(x, y - 1));
      }
      const mean = sum / Math.max(1, n);
      return { mean, busy: Math.sqrt(Math.max(0, sum2 / Math.max(1, n) - mean * mean)) + (edges / Math.max(1, n)) * 2.2 };
    };
    // Video todavía sin cargar (cuadro negro y liso): se reintenta en el próximo cuadro
    const whole = band(0, 1);
    if (whole.mean < 0.03 && whole.busy < 0.02) return;
    // Zonas de texto del cuadro anterior (gancho, etapas, mensajes, subtítulos)
    const textBoxes = Object.entries(state.lastHitBoxes || {})
      .filter(([k]) => k === 'hook' || k === 'reveal' || k === 'subtitle' || k.startsWith('extra:') || k.startsWith('beat:'))
      .map(([, b]) => [b.y / R.H, (b.y + b.h) / R.H]);
    usable.forEach(fx => {
      const model = window.DynamicFX?.byId?.[fx.preset];
      const half = clamp(0.1 * (Number(fx.scale) || 1), 0.07, 0.17);
      const isLow = (Number(fx.y) || 0.4) >= 0.55;
      // Los de cierre (abajo) se quedan en la franja baja; el resto puede usar toda la altura útil
      const slots = isLow ? [0.6, 0.66, 0.72] : [0.22, 0.29, 0.36, 0.44, 0.56, 0.64];
      let best = Number(fx.y) || 0.4, bestScore = Infinity, bestMean = 0.5;
      slots.forEach(y => {
        const b = band(y - half, y + half);
        let score = b.busy;
        textBoxes.forEach(([a1, b1]) => { if (a1 < y + half && b1 > y - half) score += 1.2; });
        score += Math.abs(y - (Number(fx.y) || 0.4)) * 0.35; // no alejarlo de más de donde estaba pensado
        if (score < bestScore) { bestScore = score; best = y; bestMean = b.mean; }
      });
      fx.y = Number(best.toFixed(3));
      // Tema: en modelos sin tarjeta (texto directo sobre video) el texto va blanco sobre video oscuro/normal;
      // en tarjetas sólidas se invierte para contrastar con el fondo.
      if (!model?.cinematicFx && !model?.social3d) {
        fx.theme = model?.noCard ? (bestMean > 0.72 ? 'cream' : 'dark') : (bestMean > 0.55 ? 'dark' : 'cream');
      }
      fx.adapted = true;
    });
  }

  function addMotionWidgetToCurrent(presetId) {
    if (!state.rows.length) addBlankReel();
    const row = state.rows[state.current];
    if (!row || !window.DynamicFX?.createEffect) return false;
    row.cfg ??= {};
    const model = window.DynamicFX.byId?.[presetId];
    const totalDur = Math.max(1.5, effectiveReelDuration(state.current));
    const dur = Math.min(Number(model?.defaultDur) || 3.2, totalDur);
    const start = clamp(Math.round((Number(state.scrubT) || 0.4) * 10) / 10, 0, Math.max(0, totalDur - Math.min(1.2, dur)));
    // Sale con los textos del guion de ESTE reel (gancho, CTA, palabra clave, pasos…) y con
    // ubicación/colores que se ajustan solos al video (fx.adaptive); si lo movés, manda tu posición.
    const fx = window.DynamicFX.createEffect(presetId, {
      start,
      duration: dur,
      x: Number(model?.defaultX) || .5,
      y: Number(model?.defaultY) || .42,
      scale: Number(model?.defaultScale) || .92,
      ...(window.DynamicFX.textsFor?.(presetId, row) || {})
    });
    fx.adaptive = true;
    row.cfg.dynamicFx = [...(row.cfg.dynamicFx || []), fx];
    state.selectedTimelineLayer = `dynamicfx:${fx.id}`;
    state.selectedElement = `dynamicfx:${fx.id}`;
    renderLayersTimeline();
    drawCurrent(Math.min(totalDur - 0.05, fx.start + 0.45));
    changed();
    toast(`✨ ${model?.label || presetId} agregado en ${fx.start.toFixed(1)}s`);
    return true;
  }

  function initMotionQuickBar() {
    const bar = $('tlMotionQuickBar');
    const tabs = $('tlMotionTabs');
    const chips = $('tlMotionChips');
    const toggle = $('tlMotionToggleBtn');
    if (!bar || !tabs || !chips) return;

    let activeTab = 'mstudio';
    const ksBar = $('tlKsBar');
    const search = $('tlMotionSearch');
    const hint = $('tlAddHint');
    const tabFilter = {
      mstudio: c => Boolean(c.motionScene),
      cinematic: c => Boolean(c.cinematicFx),
      animtext: c => c.category === 'Textos animados' || c.category === 'Elásticos',
      social3d: c => Boolean(c.socialCta && c.social3d),
      social: c => Boolean(c.socialCta && !c.social3d),
      favs: c => Boolean(window.DynamicFX?.isFavorite?.(c.id))
    };
    const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const renderChips = () => {
      const cat = (window.DynamicFX?.CATALOG || []).filter(c => c.category !== 'Ambiente');
      const FX = window.DynamicFX;
      const q = norm(search?.value).trim();
      // Etiquetas de pestañas con el conteo real del catálogo
      tabs.querySelectorAll('[data-motion-tab]').forEach(b => {
        const f = tabFilter[b.dataset.motionTab];
        // "Textos y formas" sin número: ks-layer.js suma sus botones recién cuando arranca
        b.textContent = f ? `${b.dataset.label || b.textContent} (${cat.filter(f).length})` : (b.dataset.label || b.textContent);
      });
      const isKs = activeTab === 'ks';
      chips.hidden = isKs;
      if (ksBar) {
        ksBar.hidden = !isKs;
        ksBar.querySelectorAll('[data-ks-add]').forEach(b => { b.hidden = Boolean(q) && !norm(b.textContent).includes(q); });
      }
      if (hint) hint.textContent = isKs
        ? 'Textos, botones y formas simples. Se agregan arriba de todo en el cabezal; arrastralos en la vista previa para moverlos.'
        : (q ? `Buscando "${search.value.trim()}" en todos los modelos Motion.` : 'Tocá un modelo y se agrega en el cabezal del reel actual. La ☆ lo marca como favorito para los reels automáticos.');
      if (isKs) return;
      // Con búsqueda se busca en todo el catálogo, sin importar la pestaña
      const items = q
        ? cat.filter(c => norm(`${c.label} ${c.desc} ${c.category} ${c.defaults?.title || ''}`).includes(q))
        : cat.filter(tabFilter[activeTab] || tabFilter.mstudio);
      chips.innerHTML = '';
      items.forEach(c => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mini-btn tl-motion-chip';
        btn.dataset.motionAdd = c.id;
        btn.dataset.cat = c.cinematicFx ? 'cinematic' : (c.social3d ? 'social3d' : 'social');
        const presetHint = c.defaults?.title || c.defaults?.value || '';
        btn.title = `${c.desc || c.label}${presetHint ? ` · Preset: ${presetHint}` : ''}`;
        btn.textContent = `${c.icon || '✦'} ${c.label}`;
        const star = document.createElement('span');
        const fav = Boolean(FX?.isFavorite?.(c.id));
        star.className = `tl-motion-star${fav ? ' is-fav' : ''}`;
        star.dataset.motionFav = c.id;
        star.textContent = fav ? '★' : '☆';
        star.title = fav ? 'Quitar de favoritos' : 'Marcar como favorito: los reels automáticos lo van a preferir';
        btn.prepend(star);
        chips.appendChild(btn);
      });
      if (!items.length) {
        const empty = document.createElement('span');
        empty.className = 'tl-motion-empty';
        empty.textContent = activeTab === 'favs'
          ? 'Todavía no hay favoritos. Tocá la ☆ de cualquier modelo para que los reels automáticos lo usen más seguido.'
          : (q ? 'Ningún modelo coincide con esa búsqueda.' : 'Sin modelos en esta pestaña.');
        chips.appendChild(empty);
      }
    };

    tabs.onclick = e => {
      const tabBtn = e.target?.closest?.('[data-motion-tab]');
      if (!tabBtn) return;
      activeTab = tabBtn.dataset.motionTab || 'mstudio';
      tabs.querySelectorAll('.tl-motion-tab').forEach(b => b.classList.toggle('is-active', b === tabBtn));
      if (search) search.value = '';
      renderChips();
    };
    if (search) search.oninput = () => renderChips();
    // Al abrir el panel se recalculan los conteos (ks-layer.js suma sus botones después de este init)
    bar.closest('details')?.addEventListener('toggle', () => renderChips());

    chips.onclick = e => {
      const star = e.target?.closest?.('[data-motion-fav]');
      if (star) {
        e.preventDefault();
        e.stopPropagation();
        const on = window.DynamicFX?.toggleFavorite?.(star.dataset.motionFav);
        const label = window.DynamicFX?.byId?.[star.dataset.motionFav]?.label || star.dataset.motionFav;
        toast(on ? `★ "${label}" en favoritos: los reels automáticos lo van a preferir` : `"${label}" quitado de favoritos`);
        renderChips();
        return;
      }
      const chip = e.target?.closest?.('[data-motion-add]');
      if (!chip) return;
      addMotionWidgetToCurrent(chip.dataset.motionAdd);
    };

    const rerollBtn = $('tlMotionRerollBtn');
    if (rerollBtn) {
      rerollBtn.onclick = () => {
        if (!state.rows.length) { toast('Todavía no hay reels en el lote'); return; }
        state.motionSalt = Date.now() % 100000;
        // Los reels del Director tienen su propio diseño: no se les pisa
        state.rows.forEach((r, idx) => { if (!r.cfg?.director) applyAutoMotionKitToRow(r, idx); });
        renderLayersTimeline();
        drawCurrent(state.scrubT);
        changed();
        const n = window.DynamicFX?.favorites?.().length || 0;
        toast(`✨ Modelos Motion re-elegidos en ${state.rows.length} reel(s)${n ? ` priorizando tus ${n} favorito(s)` : ''}`);
      };
    }

    if (toggle) {
      toggle.onclick = () => {
        const collapsed = bar.classList.toggle('is-collapsed');
        toggle.textContent = collapsed ? '▸' : '▾';
      };
    }

    renderChips();
  }

  function deleteTimelineItem(key) {
    if (!key) return false;
    const row = state.rows[state.current];
    if (key.startsWith('audio:')) {
      state.selectedTimelineLayer = key;
      window.StudioAudio?.removeSelected?.();
      return true;
    }
    if (key.startsWith('sub:')) {
      return Boolean(window.StudioAudio?.removeSubtitle?.(key));
    }
    if (key.startsWith('beat:')) {
      window.StudioItems?.remove?.(key);
      return true;
    }
    if (!row) return false;
    row.cfg ??= {};
    if (key === 'hook' || key === 'reveal' || key === 'badge') {
      row[key] = '';
      syncEditorFields();
      renderList();
    } else if (key === 'watermark') {
      row.cfg.hideWatermark = true;
    } else if (key === 'logo') {
      row.cfg.hideLogo = true;
    } else if (key.startsWith('extra:')) {
      row.cfg.extraTexts = (row.cfg.extraTexts || []).filter(x => `extra:${x.id}` !== key);
    } else if (key.startsWith('template:')) {
      const id = key.slice('template:'.length);
      const segment = (row.cfg.templateSegments || []).find(x => x.id === id);
      if (segment) segment.enabled = false;
    } else if (key.startsWith('emoji:')) {
      row.cfg.stickers = (row.cfg.stickers || []).filter(x => `emoji:${x.id}` !== key);
    } else if (key.startsWith('sfx:')) {
      row.cfg.customSfx = (row.cfg.customSfx || []).filter(x => `sfx:${x.id}` !== key);
    } else if (key.startsWith('dynamicfx:')) {
      row.cfg.dynamicFx = (row.cfg.dynamicFx || []).filter(x => `dynamicfx:${x.id}` !== key);
    } else if (key.startsWith('ks:')) {
      const id = key.slice('ks:'.length);
      row.cfg.ksElements = (row.cfg.ksElements || []).filter(x => x.id !== id);
    } else {
      return false;
    }
    if (state.selectedTimelineLayer === key) state.selectedTimelineLayer = null;
    if (state.selectedElement === key) state.selectedElement = 'hook';
    state.selectedTimelineLayers?.delete?.(key);
    renderLayersTimeline();
    drawCurrent(clamp(state.scrubT, 0, effectiveReelDuration(state.current)));
    changed();
    toast('Elemento eliminado');
    return true;
  }

  function initUiThemeSwitch() {
    document.body.classList.add('ui-v2');
    try { localStorage.setItem('reels-ui-version', 'v2'); } catch {}
  }

  window.ReelStudio = Object.freeze({
    state,
    configKeys: Object.keys(baseDefaults),
    value, toast, download, changed, drawCurrent, effectiveReelDuration, renderLayersTimeline, autoLongTiming,
    setupLayerBarInteraction, registerTimelineBar: (k, entry) => renderedTimelineBars.set(k, entry), ensureRowClips, clipEffectiveDuration, applyLibraryMusic, refreshAll,
    timelineEntries: i => mediaTimelineEntries(i), clipSourceDuration,
    showStep: activateWorkspaceStep,
    speed: () => Number(state.rows.length ? value(state.current, 'speed') : state.base.speed) || 1,
    activeClip: t => (state.rows.length ? resolveTimelineAt(state.current, t)?.clip : null),
    isAvatarClip,
    getAudioGraph: () => audioGraph,
    refreshSelection() {
      syncQuickPreviewControls();
      renderLayersTimeline();
      drawCurrent(state.scrubT);
    },
    refreshTimeline() {
      renderLayersTimeline();
      window.StudioAudio?.refreshPanel();
      drawCurrent(state.scrubT);
    },
    reloadMedia() {
      syncControls();
      renderList();
      loadVideo(state.current).then(() => drawCurrent(state.scrubT));
      changed();
    },
    // Suma archivos a la biblioteca sin que el modo fábrica arme reels nuevos.
    async addToLibrary(files) {
      for (const f of files) {
        if (f.type.startsWith('image/')) {
          const img = await loadImageFile(f);
          if (img) state.images.push(img);
        } else if (f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name)) {
          const url = URL.createObjectURL(f);
          state.videos.push({ name: f.name, url, ...await inspectVideoMetadata(url) });
        }
      }
      updateVideoLibraryUI();
    }
  });

  // Acceso controlado para reel-director.js (material y clips por reel)
  window.__reelsDirectorBridge = Object.freeze({
    row: i => state.rows[i],
    videos: () => state.videos,
    images: () => state.images,
    clientId: () => state.clientContext?.id || '',
    clientMeta: () => {
      if (!state.clientContext) {
        const prof = loadClientVisualProfile({ handle: state.handle });
        return prof ? { handle: state.handle, visualProfile: prof } : null;
      }
      return { ...state.clientContext, visualProfile: state.clientContext.visualProfile || loadClientVisualProfile(state.clientContext) };
    },
    handle: () => state.handle || '',
    directorMode: () => state.directorMode === true,
    motionAutopilot: () => state.motionAutopilot !== false,
    fetch: localApiFetch,
    async addVideos(files) {
      const start = state.videos.length;
      for (const f of files) {
        const url = URL.createObjectURL(f);
        state.videos.push({ name: f.name, url, ...await inspectVideoMetadata(url) });
      }
      updateVideoLibraryUI();
      return files.map((_, k) => start + k);
    },
    // Mismo archivo, reproductor aparte: si dos escenas del reel usan el mismo video, el único
    // <video> tenía que saltar hacia atrás durante la grabación y la escena salía en negro.
    cloneVideo(ix) {
      const src = state.videos[ix];
      if (!src) return -1;
      const { el, audioSource, ...rest } = src;
      state.videos.push({ ...rest, name: `${src.name} (copia)`, isClone: true });
      return state.videos.length - 1;
    },
    refresh(i) {
      refreshAll();
      if (i === state.current) loadVideo(i).then(() => drawCurrent(0));
      changed();
    },
    currentIndex: () => state.current,
    redrawCurrent() {
      drawCurrent(state.scrubT || 0);
      changed();
    },
    seekTo(t) {
      state.scrubT = Math.max(0, Number(t) || 0);
      drawCurrent(state.scrubT);
    },
    // Música de la biblioteca según el rubro (no pisa una canción que ya se haya elegido)
    autoMusic(topicId) { try { return autoMusicForTopic(topicId || state.clientContext?.topic || ''); } catch (_) { return Promise.resolve(null); } },
    setMusicTrack(trackId, arc = null) { return applyLibraryMusic(trackId, { silent: true, arc }); },
    setVoiceAndSubtitles(i, payload) { return window.StudioAudio?.setGeneratedVoiceAndSubtitles?.(i, payload); }
  });
  window.__reelsSetDirectorMode = on => { state.directorMode = Boolean(on); changed(); };

  const clientProfileStorageKey = meta => {
    const id = String(meta?.id || meta?.handle || state.handle || '').trim().toLowerCase().replace(/^@/, '');
    return id ? `reels-factory-client-profile-v1:${id}` : '';
  };
  function loadClientVisualProfile(meta) {
    const key = clientProfileStorageKey(meta);
    if (!key) return null;
    try {
      const p = JSON.parse(localStorage.getItem(key) || 'null');
      return p && typeof p === 'object' ? p : null;
    } catch { return null; }
  }
  function saveClientVisualProfile(patch = {}) {
    const key = clientProfileStorageKey(state.clientContext || { handle: state.handle });
    if (!key) return;
    try {
      const prev = loadClientVisualProfile(state.clientContext || { handle: state.handle }) || {};
      const next = {
        ...prev,
        ...patch,
        watermarkSize: state.watermarkSize,
        logoSize: state.logoSize,
        logoOpacity: state.logoOpacity
      };
      localStorage.setItem(key, JSON.stringify(next));
      if (state.clientContext) state.clientContext.visualProfile = next;
    } catch {}
  }

  window.__reelsClientTopic = state.clientContext?.topic || '';
  Object.defineProperty(window, '__reelsClientId', { configurable: true, get: () => state.clientContext?.id || '' });
  const SAFE_META_KEYS = ['isAvatar', 'isClone', 'singlePhrase', 'phraseText', 'avatarPhrase', 'clonePhrase', 'avatarFn', 'avatarUniversal', 'avatarRole', 'avatarCloser', 'look', 'sharedWardrobe', 'uploadId', 'sourceUrl', 'spokenRole'];
  const pickSafeMeta = meta => {
    if (!meta || typeof meta !== 'object') return null;
    const out = {};
    for (const k of SAFE_META_KEYS) {
      if (meta[k] !== undefined && meta[k] !== null && meta[k] !== '') out[k] = meta[k];
    }
    return Object.keys(out).length ? out : null;
  };
  const buildAvatarSubChunks = (text, duration = 0) => {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const rawDur = Number(duration) || 0;
    const dur = rawDur > 0 ? rawDur : Math.max(3, words.length * 0.4);
    const groups = [];
    for (let k = 0; k < words.length; k += 3) groups.push(words.slice(k, k + 3).join(' '));
    return groups.map((g, k) => ({
      start: +(k * dur / groups.length).toFixed(2),
      end: +((k + 1) * dur / groups.length).toFixed(2),
      text: g
    }));
  };

  window.ReelsFactory = Object.freeze({
    loadRows,
    /* Suma reels nuevos al final sin tocar los existentes (guiones publicitarios) */
    appendRows(list = []) {
      const rows = (Array.isArray(list) ? list : []).filter(r => r && String(r.hook || '').trim());
      if (!rows.length) return 0;
      const ids = new Set(state.rows.map(r => r.id));
      rows.forEach((r, k) => {
        const id = r.id && !ids.has(r.id) ? r.id : `reel-${Date.now().toString(36)}-${k}`;
        ids.add(id);
        state.rows.push({ ...r, id, cfg: r.cfg && typeof r.cfg === 'object' ? r.cfg : {} });
      });
      state.current = state.rows.length - 1;
      if ($('to')) $('to').value = String(state.rows.length);
      refreshAll();
      loadVideo(state.current).then(() => drawCurrent(0));
      changed();
      return rows.length;
    },
    getProject: project,
    addMotionWidget: addMotionWidgetToCurrent,
    setClientContext(meta = null) {
      if (!meta) {
        state.clientContext = null;
        return;
      }
      const resolvedTopic = normalizeClientTopic(meta.topic || meta.niche || meta.rubro || '', meta);
      const savedProf = loadClientVisualProfile(meta);
      state.clientContext = { ...meta, niche: meta.niche || meta.topic || '', topic: resolvedTopic, ...(savedProf ? { visualProfile: savedProf } : {}) };
      if (savedProf) {
        if (Number.isFinite(Number(savedProf.watermarkSize))) state.watermarkSize = clamp(Number(savedProf.watermarkSize), 8, 36);
        if (Number.isFinite(Number(savedProf.logoSize))) state.logoSize = Number(savedProf.logoSize);
        if (Number.isFinite(Number(savedProf.logoOpacity))) state.logoOpacity = Number(savedProf.logoOpacity);
      }
      if (meta.handle) {
        state.handle = String(meta.handle).startsWith('@') ? String(meta.handle) : `@${meta.handle}`;
        if ($('handle')) $('handle').value = state.handle;
        if ($('profileAvatar')) $('profileAvatar').textContent = (state.handle.replace(/^@/, '')[0] || '@').toUpperCase();
      }
      if ($('ideaTopic') && [...$('ideaTopic').options].some(o => o.value === resolvedTopic)) {
        $('ideaTopic').value = resolvedTopic;
      }
      if (meta.logoDataUrl && typeof state._applyClientLogoDataUrl === 'function') {
        state._applyClientLogoDataUrl(meta.logoDataUrl, { persistLogo: true });
      } else if (typeof state._restoreSavedLogo === 'function') {
        state._restoreSavedLogo();
      }
      drawCurrent(state.scrubT);
    },
    setHandle(nextHandle) {
      state.handle = String(nextHandle || '').trim();
      if ($('handle')) $('handle').value = state.handle;
      if ($('profileAvatar')) {
        $('profileAvatar').textContent = (state.handle.replace(/^@/, '')[0] || '@').toUpperCase();
      }
      if (typeof state._restoreSavedLogo === 'function') state._restoreSavedLogo();
      drawCurrent(state.scrubT);
      changed();
    },
    async loadVideosFromUrls(items = [], { replace = false, autoAddToCurrent = false } = {}) {
      const list = Array.isArray(items) ? items.filter(x => x && x.url) : [];
      if (!list.length) return 0;
      if (replace) {
        state.videos.forEach(v => { try { URL.revokeObjectURL(v.url); } catch {} });
        state.videos = [];
        state.rows = [];
      }
      const files = [];
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const res = await fetch(item.url);
        if (!res.ok) throw new Error(`No se pudo descargar el video ${item.name || i + 1}`);
        const blob = await res.blob();
        const filename = item.name || `video-${i + 1}.mp4`;
        const mime = blob.type && blob.type.startsWith('video/') ? blob.type : 'video/mp4';
        const file = new File([blob], filename, { type: mime });
        const safeMeta = pickSafeMeta(item.meta);
        if (safeMeta) file.__ksMeta = safeMeta;
        files.push(file);
      }
      const startIdx = state.videos.length;
      await handleVideoFiles(files, { autoAddToCurrent });
      for (let i = 0; i < list.length; i++) {
        const safeMeta = pickSafeMeta(list[i]?.meta);
        if (state.videos[startIdx + i]) {
          if (safeMeta) Object.assign(state.videos[startIdx + i], safeMeta);
          if (!state.videos[startIdx + i].sourceUrl && list[i]?.url) {
            state.videos[startIdx + i].sourceUrl = list[i].url;
          }
        }
      }
      const activateItem = list.find(it => it && it.activateAvatarMode);
      if (activateItem) {
        const row = state.rows.find(r => Array.isArray(r.clips) && r.clips.some(c => c.type === 'video' && c.mediaIndex >= startIdx && c.mediaIndex < startIdx + files.length)) || state.rows[state.current];
        if (row) {
          row.avatarMode = true;
          const nextSubs = { ...(row.directorPlan?.subs || {}) };
          let hasNewSubs = false;
          for (let i = 0; i < list.length; i++) {
            const it = list[i];
            if (!it?.activateAvatarMode) continue;
            const vIdx = startIdx + i;
            if (Array.isArray(row.clips)) {
              row.clips.forEach(c => {
                if (c.type === 'video' && c.mediaIndex === vIdx) {
                  c.avatar = true;
                  if (c.keepAudio === true) c.muted = false;
                }
              });
            }
            const subText = it.subtitlesText || (i === list.indexOf(activateItem) ? activateItem.subtitlesText : '');
            if (subText) {
              const chunks = buildAvatarSubChunks(subText, state.videos[vIdx]?.duration);
              if (chunks.length) {
                nextSubs[vIdx] = chunks;
                hasNewSubs = true;
              }
            }
          }
          if (hasNewSubs) {
            row.directorPlan = {
              ...(row.directorPlan || {}),
              style: row.directorPlan?.style || 'avatar',
              editable: true,
              subs: nextSubs
            };
          }
        }
      }
      return files.length;
    },
    async applyCharacterBlocks(blocks = []) {
      const list = Array.isArray(blocks) ? blocks.filter(b => b && typeof b === 'object') : [];
      const videoIndexByUrl = new Map();
      state.videos.forEach((v, idx) => {
        if (v?.sourceUrl) videoIndexByUrl.set(v.sourceUrl, idx);
        if (v?.url) videoIndexByUrl.set(v.url, idx);
      });
      let addedAny = false;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        const srcUrl = typeof b.videoUrl === 'string' ? b.videoUrl.trim() : '';
        if (!srcUrl || videoIndexByUrl.has(srcUrl)) continue;
        const res = await fetch(srcUrl);
        if (!res.ok) throw new Error(`No se pudo descargar el video ${b.videoName || i + 1}`);
        const blob = await res.blob();
        const filename = b.videoName || `block-${i + 1}.mp4`;
        const mime = blob.type && blob.type.startsWith('video/') ? blob.type : 'video/mp4';
        const file = new File([blob], filename, { type: mime });
        const safeMeta = pickSafeMeta(b.meta);
        if (safeMeta) file.__ksMeta = safeMeta;
        const objUrl = URL.createObjectURL(file);
        const meta = await inspectVideoMetadata(objUrl);
        const entry = { name: file.name, url: objUrl, sourceUrl: srcUrl, ...meta };
        if (safeMeta) Object.assign(entry, safeMeta);
        const newIdx = state.videos.length;
        state.videos.push(entry);
        videoIndexByUrl.set(srcUrl, newIdx);
        addedAny = true;
      }
      if (addedAny) updateVideoLibraryUI();

      if (!state.rows.length) {
        state.rows.push({
          id: `reel-${Date.now().toString(36)}`,
          hook: String(list.find(b => b.text)?.text || 'Reel con personaje').slice(0, 120),
          cfg: {}
        });
        state.current = 0;
        if ($('to')) $('to').value = '1';
      }
      const row = state.rows[state.current];
      const normalizeOverlay = ov => {
        if (!ov || typeof ov !== 'object') return null;
        if (ov.type !== 'image' && ov.type !== 'video') return null;
        if (ov.mode !== 'split' && ov.mode !== 'pip' && ov.mode !== 'pip-circle' && ov.mode !== 'broll') return null;
        const idx = Number(ov.mediaIndex);
        if (!Number.isInteger(idx) || idx < 0) return null;
        if (ov.type === 'image' && !state.images[idx]) return null;
        if (ov.type === 'video' && !state.videos[idx]) return null;
        const position = ov.position === 'top' ? 'top' : ov.position === 'bottom' ? 'bottom' : undefined;
        const role = typeof ov.role === 'string' && ov.role ? ov.role : undefined;
        return {
          type: ov.type,
          mediaIndex: idx,
          mode: ov.mode,
          ...(position ? { position } : {}),
          ...(role ? { role } : {})
        };
      };
      const resolveVideoIdx = b => {
        if (b.videoUrl && videoIndexByUrl.has(String(b.videoUrl).trim())) {
          return videoIndexByUrl.get(String(b.videoUrl).trim());
        }
        const idx = Number(b.mediaIndex);
        if (Number.isInteger(idx) && idx >= 0 && state.videos[idx]) return idx;
        return -1;
      };

      const clips = [];
      const beats = [];
      const subs = {};
      const skippedBlocks = [];
      let t = 0;
      for (let bi = 0; bi < list.length; bi++) {
        const b = list[bi];
        const kind = b.kind || 'media';
        const ov = normalizeOverlay(b.overlayMedia);
        const text = String(b.text || '');
        const sub = String(b.sub || '');
        if (kind === 'avatar' || kind === 'silent') {
          const mediaIndex = resolveVideoIdx(b);
          if (mediaIndex < 0) { skippedBlocks.push({ index: bi, kind, reason: 'video no encontrado' }); continue; }
          const vDur = Number(state.videos[mediaIndex]?.duration) || 0;
          const dur = Math.max(0.5, Number(b.duration) || (vDur > 0.2 ? vDur : 3));
          const clip = {
            type: 'video',
            mediaIndex,
            trimStart: 0,
            trimEnd: Number(dur.toFixed(2)),
            avatar: true,
            ...(kind === 'silent' ? { muted: true } : {}),
            ...(ov ? { overlayMedia: ov } : {})
          };
          clips.push(clip);
          beats.push({
            kind: kind === 'silent' ? 'silent' : 'avatar',
            start: Number(t.toFixed(2)),
            dur: Number(dur.toFixed(2)),
            src: 0,
            mediaIndex,
            text,
            sub
          });
          if (kind === 'avatar' && text) {
            const chunks = buildAvatarSubChunks(text, dur);
            if (chunks.length) subs[mediaIndex] = chunks;
          }
          t += dur;
        } else if (kind === 'media') {
          const isImg = b.mediaType === 'image';
          if (isImg) {
            const idx = Number(b.mediaIndex);
            if (!Number.isInteger(idx) || idx < 0 || !state.images[idx]) continue;
            const dur = Math.max(0.5, Number(b.duration) || 3);
            clips.push({
              type: 'image',
              mediaIndex: idx,
              duration: Number(dur.toFixed(2)),
              ...(ov ? { overlayMedia: ov } : {})
            });
            beats.push({ kind: 'broll', start: Number(t.toFixed(2)), dur: Number(dur.toFixed(2)), src: 0, mediaIndex: idx, text, sub });
            t += dur;
          } else {
            const mediaIndex = resolveVideoIdx(b);
            if (mediaIndex < 0) { skippedBlocks.push({ index: bi, kind, reason: 'video no encontrado' }); continue; }
            const vDur = Number(state.videos[mediaIndex]?.duration) || 0;
            const dur = Math.max(0.5, Number(b.duration) || (vDur > 0.2 ? Math.min(vDur, 4) : 3));
            const keepAudio = Boolean(b.keepAudio);
            clips.push({
              type: 'video',
              mediaIndex,
              trimStart: 0,
              trimEnd: Number(dur.toFixed(2)),
              keepAudio,
              muted: !keepAudio,
              ...(ov ? { overlayMedia: ov } : {})
            });
            beats.push({ kind: 'broll', start: Number(t.toFixed(2)), dur: Number(dur.toFixed(2)), src: 0, mediaIndex, text, sub });
            t += dur;
          }
        } else if (kind === 'text') {
          const dur = Math.max(0.5, Number(b.duration) || 3);
          const idxNum = Number(b.mediaIndex);
          const explicitImg = b.mediaType === 'image' && Number.isInteger(idxNum) && state.images[idxNum] ? idxNum : -1;
          const explicitVid = (b.videoUrl || b.mediaType === 'video') ? resolveVideoIdx(b) : -1;
          if (explicitImg >= 0) {
            clips.push({ type: 'image', mediaIndex: explicitImg, duration: Number(dur.toFixed(2)), ...(ov ? { overlayMedia: ov } : {}) });
            beats.push({ kind: 'text', start: Number(t.toFixed(2)), dur: Number(dur.toFixed(2)), src: 0, mediaIndex: explicitImg, text, sub });
          } else if (explicitVid >= 0) {
            const keepAudio = Boolean(b.keepAudio);
            clips.push({ type: 'video', mediaIndex: explicitVid, trimStart: 0, trimEnd: Number(dur.toFixed(2)), keepAudio, muted: !keepAudio, ...(ov ? { overlayMedia: ov } : {}) });
            beats.push({ kind: 'text', start: Number(t.toFixed(2)), dur: Number(dur.toFixed(2)), src: 0, mediaIndex: explicitVid, text, sub });
          } else if (state.images.length) {
            clips.push({ type: 'image', mediaIndex: 0, duration: Number(dur.toFixed(2)), ...(ov ? { overlayMedia: ov } : {}) });
            beats.push({ kind: 'text', start: Number(t.toFixed(2)), dur: Number(dur.toFixed(2)), src: 0, mediaIndex: 0, text, sub });
          } else if (state.videos.length) {
            clips.push({ type: 'video', mediaIndex: 0, trimStart: 0, trimEnd: Number(dur.toFixed(2)), muted: true, ...(ov ? { overlayMedia: ov } : {}) });
            beats.push({ kind: 'text', start: Number(t.toFixed(2)), dur: Number(dur.toFixed(2)), src: 0, mediaIndex: 0, text, sub });
          } else {
            beats.push({ kind: 'text', start: Number(t.toFixed(2)), dur: Number(dur.toFixed(2)), src: 0, text, sub });
          }
          t += dur;
        }
      }

      if (!clips.length && !beats.length) {
        throw new Error('Ninguno de los bloques tiene material válido para aplicar al reel.');
      }
      row.clips = clips;
      row.avatarMode = true;
      row.directorPlan = {
        style: 'avatar',
        editable: true,
        beats,
        subs,
        total: Number(t.toFixed(2))
      };
      row.cfg = { ...(row.cfg || {}), director: true, beatsOn: false, beats: [] };
      refreshAll();
      renderLayersTimeline();
      drawCurrent(0);
      changed();
      return { ok: true, clipCount: row.clips.length, skippedBlocks };
    },
    async exportBatch({ autoDownload = false, maxCount = 0, onItem = null } = {}) {
      if (!state.rows.length) throw new Error('No hay reels en la lista para exportar.');
      if (typeof state._exportRange !== 'function') throw new Error('Editor aún inicializando.');
      const total = maxCount > 0 ? Math.min(state.rows.length, maxCount) : state.rows.length;
      return state._exportRange({ from: 0, to: total - 1, autoDownload: Boolean(autoDownload), onItem });
    },
    async exportHyperframesBatch({ autoDownload = true, maxCount = 0 } = {}) {
      if (!state.rows.length) throw new Error('No hay reels en la lista para renderizar.');
      if (typeof state._exportHyperframesRange !== 'function') throw new Error('Editor aún inicializando.');
      const total = maxCount > 0 ? Math.min(state.rows.length, maxCount) : state.rows.length;
      return state._exportHyperframesRange({ from: 0, to: total - 1, autoDownload: Boolean(autoDownload) });
    },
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
    },
    /* --- Usado por las recetas (reel-recipe.js): armar reels sin tocar el editor --- */
    varyCuts(i) { const r = state.rows[i]; if (r?.clips?.length > 1) varyCuts(r.clips, `${r.id}|${r.hook}`); },
    snapCutsToBeat(i) { return snapCutsToBeat(i); },
    regenerateMotion(i) { const r = state.rows[i]; if (r) applyAutoMotionKitToRow(r, i); },
    duration(i) { return effectiveReelDuration(i); },
    select(i) {
      state.current = clamp(Number(i) || 0, 0, Math.max(0, state.rows.length - 1));
      syncControls();
      renderList();
      return loadVideo(state.current).then(() => drawCurrent(0));
    },
    refresh() { refreshAll(); renderLayersTimeline(); drawCurrent(state.scrubT || 0); changed(); }
  });

  /** Calcula y distribuye frases (manuales o automáticas) a lo largo del video del álbum,
   *  usando modelos de motion animado (DynamicFX) o texto editorial (extraTexts). */
  const ALBUM_FX_AUTO_POOL = ['tx-split', 'tx-blur', 'tx-shiny', 'tx-true-focus', 'tx-tech-text', 'tx-decrypt'];
  const ALBUM_TXT_STYLE_MAP = {
    'txt:clean-fade': { textEffect: 'clean', transition: 'fade-up' },
    'txt:glass-pill': { textEffect: 'glass-pill', transition: 'pop' },
    'txt:pill-bg': { textEffect: 'pill-bg', transition: 'slide-up' },
    'txt:gold-foil': { textEffect: 'gold-foil', transition: 'blur-in' },
    'txt:neon-glow': { textEffect: 'neon-glow', transition: 'zoom-in' },
    'txt:hard-shadow': { textEffect: 'hard-shadow', transition: 'pop' },
    'txt:outline': { textEffect: 'outline', transition: 'fade-up' }
  };
  const ALBUM_POS_Y = {
    top: 0.22,
    upper: 0.34,
    center: 0.50,
    lower: 0.68,
    bottom: 0.78
  };
  function albumClipsDuration(clips = [], fallbackPhotoDur = 1.8) {
    if (!Array.isArray(clips) || !clips.length) return 6;
    return clips.reduce((sum, c) => {
      if (!c) return sum;
      if (c.type === 'video') {
        const d = (Number(c.trimEnd) || 4) - (Number(c.trimStart) || 0);
        return sum + Math.max(0.5, d);
      }
      return sum + Math.max(0.3, Number(c.duration) || fallbackPhotoDur);
    }, 0);
  }
  function buildAlbumPhraseOverlays(totalDur, opts = {}) {
    const rawPhrases = (Array.isArray(opts.phrases) ? opts.phrases : [])
      .map(s => String(s || '').trim())
      .filter(Boolean);
    if (!opts.phrasesEnabled || !rawPhrases.length) return { extraTexts: [], dynamicFx: [], dropped: 0 };
    const dur = Math.max(3, Number(totalDur) || 6);
    const usableStart = Math.min(0.4, dur * 0.05);
    const usableEnd = Math.max(usableStart + 1.2, dur - Math.min(0.4, dur * 0.05));
    const availSpan = usableEnd - usableStart;
    const maxFit = Math.max(1, Math.floor(availSpan / 0.6));
    const phrases = rawPhrases.length > maxFit ? rawPhrases.slice(0, maxFit) : rawPhrases;
    const dropped = rawPhrases.length - phrases.length;
    const slotLen = availSpan / phrases.length;
    const posKey = Object.prototype.hasOwnProperty.call(ALBUM_POS_Y, opts.phrasePosition) || opts.phrasePosition === 'alternate'
      ? String(opts.phrasePosition)
      : 'center';
    const rawFont = String(opts.phraseFont || 'plus-jakarta');
    const phraseFont = (!window.ReelPresets?.fontById || window.ReelPresets.fontById[rawFont]) ? rawFont : 'plus-jakarta';
    const rawColor = String(opts.phraseColor || '').trim();
    const phraseColor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(rawColor) ? rawColor : '#ffffff';
    const motion = String(opts.phraseMotion || 'fx:tx-split');
    const useFx = motion.startsWith('fx:') && typeof window.DynamicFX?.createEffect === 'function';
    const stamp = Date.now().toString(36);
    const extraTexts = [];
    const dynamicFx = [];

    phrases.forEach((text, idx) => {
      const gap = Math.min(0.35, slotLen * 0.14);
      const start = Number((usableStart + idx * slotLen + (idx === 0 ? 0 : gap * 0.5)).toFixed(2));
      const rawDur = clamp(slotLen - gap, 0.5, Math.min(4.5, slotLen));
      const maxAvail = Math.max(0.45, dur - 0.1 - start);
      const itemDur = Number(Math.min(rawDur, maxAvail).toFixed(2));
      if (itemDur < 0.45) return;
      const yRatio = posKey === 'alternate'
        ? [0.30, 0.50, 0.70][idx % 3]
        : (ALBUM_POS_Y[posKey] ?? 0.50);

      if (useFx) {
        const presetId = motion === 'fx:auto'
          ? ALBUM_FX_AUTO_POOL[idx % ALBUM_FX_AUTO_POOL.length]
          : motion.slice(3);
        const fx = window.DynamicFX.createEffect(presetId, {
          id: `gp_fx_${stamp}_${idx}`,
          title: text,
          start,
          duration: itemDur,
          x: 0.5,
          y: yRatio,
          scale: 0.92,
          font: phraseFont,
          value: phraseColor,
          theme: 'dark',
          auto: false
        });
        dynamicFx.push(fx);
      } else {
        const stCfg = ALBUM_TXT_STYLE_MAP[motion] || ALBUM_TXT_STYLE_MAP['txt:clean-fade'];
        extraTexts.push({
          id: `gp_txt_${stamp}_${idx}`,
          kind: 'hook',
          text,
          start,
          duration: itemDur,
          font: phraseFont,
          color: phraseColor,
          scale: 1.05,
          yRatio,
          dx: 0,
          dy: 0,
          textEffect: stCfg.textEffect,
          transition: stCfg.transition,
          locked: true
        });
      }
    });
    return { extraTexts, dynamicFx, dropped: dropped + Math.max(0, phrases.length - (extraTexts.length + dynamicFx.length)) };
  }

  /** Aplica las frases configuradas desde el álbum de Google Fotos sobre la fila actual (modo normal). */
  window.__reelsApplyAlbumPhrases = function applyAlbumPhrases(opts = {}) {
    const row = state.rows[state.current];
    if (!row) return 0;
    row.cfg ??= {};
    const effDur = typeof effectiveReelDuration === 'function' ? effectiveReelDuration(state.current) : 0;
    const totalDur = effDur > 0 ? effDur : albumClipsDuration(row.clips, Number(opts.photoDur) || 1.8);
    const overlays = buildAlbumPhraseOverlays(totalDur, opts);
    const count = overlays.extraTexts.length + overlays.dynamicFx.length;
    if (!count) {
      if (opts.phrasesEnabled) toast('No se pudieron ubicar frases: el video es demasiado corto.');
      return 0;
    }
    const prevExtra = Array.isArray(row.cfg.extraTexts) ? row.cfg.extraTexts : [];
    const prevFx = Array.isArray(row.cfg.dynamicFx) ? row.cfg.dynamicFx : [];
    // Reemplaza únicamente frases previas agregadas desde Google Fotos
    row.cfg.extraTexts = [...prevExtra.filter(x => !String(x?.id || '').startsWith('gp_txt_')), ...overlays.extraTexts];
    row.cfg.dynamicFx = [...prevFx.filter(x => !String(x?.id || '').startsWith('gp_fx_')), ...overlays.dynamicFx];
    if (overlays.dropped > 0) {
      toast(`ℹ️ Entraron ${count} frase(s); se omitieron ${overlays.dropped} por la duración del video.`);
    }
    refreshAll();
    drawCurrent(0);
    changed();
    return count;
  };

  /** Importa archivos del álbum de Google Fotos esperando la carga real antes de aplicar frases (sin setTimeout). */
  window.__reelsImportAlbumMedia = async function importAlbumMedia(fileList, opts = {}) {
    await handleMediaFiles(fileList);
    if (!opts.phrasesEnabled) return 0;
    return window.__reelsApplyAlbumPhrases(opts);
  };

  /** Crea un reel puramente visual desde fotos/videos (por ej. álbum de Google Fotos):
   *  sin guion, sin subtítulos, sin botones, sin música automática ni auto-disparo de Fábrica/Director.
   *  Aplica transiciones y efectos visuales automáticos en todas las fotos, y opcionalmente frases en lista. */
  const CLEAN_TX_SOFT = ['crossfade', 'zoom-in', 'zoom-out', 'circle-reveal', 'light-leak'];
  const CLEAN_TX_DYNAMIC = ['whip-up', 'whip-pan', 'scroll-down', 'flash-white', 'spin-zoom', 'wipe-diagonal', 'slide-left', 'zoom-in'];
  window.__reelsCreateCleanAlbumReel = async function createCleanAlbumReel(fileList, opts = {}) {
    const all = [...(fileList || [])];
    const txStyle = opts.txStyle || 'varied';
    const fxStyle = opts.fxStyle || 'vivid-kb';
    const photoDur = clamp(Number(opts.photoDur) || 1.8, 0.5, 10);

    const clips = [];
    const metaPromises = [];
    let addedImages = 0;
    let addedVideos = 0;

    for (const f of all) {
      const isVid = f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name);
      const isImg = f.type.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif)$/i.test(f.name);
      if (isVid) {
        const mediaIndex = state.videos.length;
        const url = URL.createObjectURL(f);
        const entry = { name: f.name, url, width: 0, height: 0, duration: 0 };
        state.videos.push(entry);
        const clip = { type: 'video', mediaIndex, trimStart: 0, trimEnd: 4 };
        clips.push(clip);
        addedVideos++;
        metaPromises.push(inspectVideoMetadata(url).then(meta => {
          Object.assign(entry, meta);
          if (meta.duration > 0.2) clip.trimEnd = Number(meta.duration.toFixed(2));
        }));
      } else if (isImg) {
        const loaded = await loadImageFile(f);
        if (!loaded) continue;
        const mediaIndex = state.images.length;
        state.images.push(loaded);
        clips.push({ type: 'image', mediaIndex, duration: photoDur });
        addedImages++;
      }
    }

    if (!clips.length) {
      toast('No se pudo cargar ningún archivo válido del álbum.');
      return -1;
    }

    if (metaPromises.length) {
      await Promise.allSettled(metaPromises);
      const badVids = clips.filter(c => c.type === 'video' && (!state.videos[c.mediaIndex]?.width || !state.videos[c.mediaIndex]?.duration)).length;
      if (badVids > 0) {
        toast(`⚠️ ${badVids} video(s) no pudieron decodificarse (codec incompatible como HEVC/MOV o descarga inválida).`);
      }
    }

    // Aplicar transiciones automáticas a todas las fotos/clips (excepto el primero que es el arranque)
    const seedKey = `album-${Date.now().toString(36)}-${clips.length}`;
    if (txStyle === 'soft') {
      clips.forEach((c, idx) => { if (idx > 0) c.transition = CLEAN_TX_SOFT[(idx - 1) % CLEAN_TX_SOFT.length]; });
    } else if (txStyle === 'dynamic') {
      clips.forEach((c, idx) => { if (idx > 0) c.transition = CLEAN_TX_DYNAMIC[(idx - 1) % CLEAN_TX_DYNAMIC.length]; });
    } else {
      varyCuts(clips, seedKey);
    }

    const totalDur = albumClipsDuration(clips, photoDur);
    const overlays = buildAlbumPhraseOverlays(totalDur, opts);
    const phraseCount = overlays.extraTexts.length + overlays.dynamicFx.length;

    const row = {
      id: `album-${Date.now().toString(36)}`,
      badge: '',
      hook: '',
      reveal: '',
      description: '',
      hashtags: '',
      clips,
      cfg: {
        cleanPhotosOnly: true,
        clipTransition: txStyle === 'dynamic' ? 'whip-pan' : txStyle === 'soft' ? 'crossfade' : 'zoom-in',
        clipTransitionDur: 0.65,
        clipSfx: 'none',
        framing: fxStyle === 'none' ? 'full' : 'ken-burns',
        cameraMotion: fxStyle === 'none' ? 'still' : (fxStyle === 'soft' ? 'zoom-in-slow' : 'ken-burns'),
        colorGrade: fxStyle === 'vivid-kb' ? 'f-mejorada' : 'none',
        bgEffect: 'none',
        sceneTransition: 'none',
        shade: 0,
        beatsOn: false,
        beats: [],
        extraTexts: overlays.extraTexts,
        stickers: [],
        dynamicFx: overlays.dynamicFx,
        customSfx: [],
        dynamicBeats: false,
        autoMotionKit: false,
        progressBar: false,
        autoContrast: false
      }
    };

    state.rows.push(row);
    $('to').value = String(state.rows.length);
    updateVideoLibraryUI();
    if (state.exporting) {
      renderList();
    } else {
      state.current = state.rows.length - 1;
      state.selectedClipIdx = 0;
      activateWorkspaceStep('timelineCard');
      refreshAll();
      await loadVideo(state.current);
      drawCurrent(0);
    }
    changed();
    if (overlays.dropped > 0) {
      toast(`ℹ️ Entraron ${phraseCount} frase(s); se omitieron ${overlays.dropped} por la duración del video.`);
    }
    status(`✨ Reel limpio creado con ${clips.length} medio(s) (${addedImages} foto(s), ${addedVideos} video(s))${phraseCount ? ` · ${phraseCount} frase(s) ubicadas` : ' · sin guion, subtítulos ni botones'}.`);
    return state.rows.length - 1;
  };
})();
