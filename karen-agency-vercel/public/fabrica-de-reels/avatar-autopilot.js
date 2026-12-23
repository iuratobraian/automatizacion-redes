/* Modo Auto-avatar de la Fábrica de Reels.
 *
 * Regla aprendida (AI Video Factory): cada video de avatar de ~10 s trae 3 frases distintas de ~3 s separadas por
 * pausas. Hay que cortarlo justo en esas pausas y repartir cada frase a lo largo del reel, intercalada con material
 * de apoyo (video de Pexels/Pixabay o imagen):  avatar 1 → apoyo → avatar 2 → apoyo → avatar 3 → apoyo …
 * Mientras se ve el avatar, nada va en la parte superior (para no tapar la cara): eso lo respeta el renderer
 * leyendo `clip.avatar` (ver reel-renderer / app.js).
 *
 * Las funciones puras (findPhraseSegments, buildInterleavedClips) se exportan para los tests de Node.
 */
(function (root) {
  'use strict';

  const PHRASES_PER_AVATAR_VIDEO = 3;
  const FILLER_SECONDS = 2.5;
  const AVATAR_NAME_RE = /(^|[^a-z])avatar([^a-z]|$)/i;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /**
   * Busca dónde empieza y termina cada frase hablada mirando la energía del audio.
   * @param {Float32Array|number[]} samples audio mono
   * @param {number} sampleRate
   * @param {{phrases?:number, minGap?:number, pad?:number, win?:number}} [opts]
   * @returns {{start:number,end:number}[]} un tramo por frase (en segundos), siempre `phrases` tramos si hay audio
   */
  function findPhraseSegments(samples, sampleRate, opts = {}) {
    const phrases = Math.max(1, opts.phrases || PHRASES_PER_AVATAR_VIDEO);
    const minGap = opts.minGap ?? 0.22;
    const pad = opts.pad ?? 0.08;
    const win = opts.win ?? 0.04;
    const total = samples.length / sampleRate;
    if (!samples.length || !(total > 0.3)) return [];

    const hop = Math.max(1, Math.round(win * sampleRate));
    const rms = [];
    for (let i = 0; i < samples.length; i += hop) {
      let sum = 0;
      const end = Math.min(samples.length, i + hop);
      for (let k = i; k < end; k++) sum += samples[k] * samples[k];
      rms.push(Math.sqrt(sum / Math.max(1, end - i)));
    }
    const sorted = [...rms].sort((a, b) => a - b);
    const loud = sorted[Math.floor(sorted.length * 0.9)] || 0;
    const quiet = sorted[Math.floor(sorted.length * 0.1)] || 0;
    const thr = Math.max(quiet * 2, loud * 0.12, 1e-4);
    const voiced = rms.map(v => v > thr);

    const firstV = voiced.indexOf(true);
    const lastV = voiced.lastIndexOf(true);
    const equalSplit = (a, b) => {
      const step = (b - a) / phrases;
      return Array.from({ length: phrases }, (_, i) => ({ start: a + i * step, end: a + (i + 1) * step }));
    };
    if (firstV < 0) return equalSplit(0, total);
    const speechStart = Math.max(0, firstV * win - pad);
    const speechEnd = Math.min(total, (lastV + 1) * win + pad);

    // Silencios internos (entre la primera y la última palabra)
    const gaps = [];
    let runStart = -1;
    for (let i = firstV; i <= lastV + 1; i++) {
      const silent = i <= lastV && !voiced[i];
      if (silent && runStart < 0) runStart = i;
      if (!silent && runStart >= 0) {
        const dur = (i - runStart) * win;
        if (dur >= minGap) gaps.push({ start: runStart * win, end: i * win, dur });
        runStart = -1;
      }
    }
    // Las (frases-1) pausas más largas son los cortes; si faltan, se completa partiendo el tramo más largo.
    const cuts = gaps.sort((a, b) => b.dur - a.dur).slice(0, phrases - 1)
      .sort((a, b) => a.start - b.start);
    let segs = [];
    let from = speechStart;
    for (const g of cuts) {
      segs.push({ start: from, end: Math.min(speechEnd, g.start + pad) });
      from = Math.max(speechStart, g.end - pad);
    }
    segs.push({ start: from, end: speechEnd });
    while (segs.length < phrases) {
      let li = 0;
      segs.forEach((s, i) => { if (s.end - s.start > segs[li].end - segs[li].start) li = i; });
      const s = segs[li];
      const mid = (s.start + s.end) / 2;
      segs.splice(li, 1, { start: s.start, end: mid }, { start: mid, end: s.end });
    }
    return segs.map(s => ({ start: +s.start.toFixed(2), end: +clamp(s.end, s.start + 0.4, total).toFixed(2) }));
  }

  /**
   * Arma la secuencia intercalada: avatar, apoyo, avatar, apoyo…
   * @param {{avatarSegs:{mediaIndex:number,start:number,end:number}[], fillers:{type:'video'|'image',mediaIndex:number,duration?:number}[], fillerSeconds?:number}} p
   */
  function buildInterleavedClips({ avatarSegs = [], fillers = [], fillerSeconds = FILLER_SECONDS } = {}) {
    const clips = [];
    const usedTimes = new Map(); // un mismo video de apoyo avanza (no vuelve a 0: al grabar, saltar atrás sale en negro)
    avatarSegs.forEach((seg, i) => {
      clips.push({
        type: 'video', mediaIndex: seg.mediaIndex, trimStart: seg.start, trimEnd: seg.end,
        avatar: true, avatarPhrase: (seg.phrase ?? i) + 1, transition: 'none', sfx: 'none'
      });
      if (!fillers.length) return;
      // Rotación de apoyos; se saltea un video ya agotado si hay otro apoyo con material sin usar
      const fresh = k => { const c = fillers[k]; return c.type === 'image' || (usedTimes.get(c.mediaIndex) || 0) + 0.3 < (Number(c.duration) > 0.5 ? Number(c.duration) : fillerSeconds); };
      let pick = i % fillers.length;
      for (let n = 0; n < fillers.length && !fresh(pick); n++) pick = (pick + 1) % fillers.length;
      const f = fillers[pick];
      if (f.type === 'image') {
        clips.push({ type: 'image', mediaIndex: f.mediaIndex, duration: fillerSeconds });
      } else {
        const dur = Number(f.duration) > 0.5 ? Number(f.duration) : fillerSeconds;
        const from = usedTimes.get(f.mediaIndex) || 0;
        const start = from + 0.3 < dur ? from : 0;
        const end = Math.min(dur, start + fillerSeconds);
        usedTimes.set(f.mediaIndex, end);
        // El apoyo va sin sonido: la voz del avatar es la que cuenta la idea.
        clips.push({ type: 'video', mediaIndex: f.mediaIndex, trimStart: +start.toFixed(2), trimEnd: +end.toFixed(2), muted: true });
      }
    });
    return clips;
  }

  const isAvatarVideo = v => Boolean(v && (v.isAvatar || AVATAR_NAME_RE.test(String(v.name || ''))));

  const phraseKey = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();

  /**
   * Clon digital: elige `count` clips de UNA frase (carpeta Avatar) para un reel, mezclando videos distintos.
   * Prioriza los menos usados (`uses`: url → veces, guardado entre reels), no repite la misma frase y
   * evita que dos clips salgan del mismo video mientras haya otros. La frase de apertura (índice 0) va primero.
   * Devuelve null si no hay clips de una frase (se usa el video entero como antes).
   */
  function pickAvatarPhraseClips(items = [], { count = PHRASES_PER_AVATAR_VIDEO, uses = {}, sessionUsed = null, rnd = Math.random } = {}) {
    const single = items.filter(x => x && x.url && x.avatarPhrase);
    if (!single.length) return null;
    const scored = single.map(x => ({ x, score: (Number(uses[x.url]) || 0) + (sessionUsed && sessionUsed.has(x.url) ? 50 : 0) + rnd() * 0.9 }))
      .sort((a, b) => a.score - b.score).map(s => s.x);
    const picked = [];
    const phrases = new Set();
    const sources = new Set();
    for (const strictSource of [true, false]) {
      for (const x of scored) {
        if (picked.length >= count) break;
        const pk = phraseKey(x.avatarPhrase);
        if (picked.includes(x) || phrases.has(pk)) continue;
        if (strictSource && x.avatarSourceId && sources.has(x.avatarSourceId)) continue;
        picked.push(x);
        phrases.add(pk);
        if (x.avatarSourceId) sources.add(x.avatarSourceId);
      }
    }
    return picked.sort((a, b) => (a.avatarPhraseIndex ?? 1) - (b.avatarPhraseIndex ?? 1));
  }

  const api = { PHRASES_PER_AVATAR_VIDEO, FILLER_SECONDS, findPhraseSegments, buildInterleavedClips, isAvatarVideo, pickAvatarPhraseClips };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  /* ---------------- Navegador ---------------- */
  const segCache = new Map();

  async function decodeMono(url) {
    const buf = await (await fetch(url)).arrayBuffer();
    const AC = root.AudioContext || root.webkitAudioContext;
    const ac = new AC();
    try {
      const audio = await ac.decodeAudioData(buf);
      const out = new Float32Array(audio.length);
      for (let c = 0; c < audio.numberOfChannels; c++) {
        const d = audio.getChannelData(c);
        for (let i = 0; i < d.length; i++) out[i] += d[i] / audio.numberOfChannels;
      }
      return { samples: out, sampleRate: audio.sampleRate };
    } finally { ac.close?.(); }
  }

  async function phraseSegmentsFor(video) {
    if (segCache.has(video.url)) return segCache.get(video.url);
    let segs;
    // Clip que ya viene cortado en una sola frase (carpeta Avatar): va entero
    const d0 = Number(video.duration) || 0;
    if (video.singlePhrase || /-frase\d/i.test(String(video.name || '')) || (d0 > 0 && d0 < 5)) {
      segs = [{ start: 0, end: Number((d0 || 3).toFixed(2)) }];
      segCache.set(video.url, segs);
      return segs;
    }
    try {
      const { samples, sampleRate } = await decodeMono(video.url);
      segs = findPhraseSegments(samples, sampleRate);
    } catch (_) {
      // Sin pista de audio legible: tercios iguales del video
      const d = Number(video.duration) || 9;
      segs = Array.from({ length: PHRASES_PER_AVATAR_VIDEO }, (_, i) => ({ start: +(i * d / 3).toFixed(2), end: +((i + 1) * d / 3).toFixed(2) }));
    }
    // Los tramos salen del audio: se acotan a la duración del video (pueden diferir unas décimas)
    const vDur = Number(video.duration);
    if (vDur > 0.5) segs = segs.map(s => ({ start: Math.min(s.start, Math.max(0, vDur - 0.5)), end: Math.min(s.end, vDur) }))
      .map(s => ({ start: s.start, end: Math.max(s.end, Math.min(vDur, s.start + 0.4)) }));
    segCache.set(video.url, segs);
    return segs;
  }

  async function run() {
    const S = root.ReelStudio;
    if (!S) return;
    const st = S.state;
    if (!st.rows.length) return S.toast('Primero creá o abrí un reel (o sumá un clip) para armar el modo avatar.');
    const avatarIdx = st.videos.map((v, i) => (isAvatarVideo(v) ? i : -1)).filter(i => i >= 0);
    if (!avatarIdx.length) {
      root.ClientMedia?.open?.();
      return S.toast('🧑 No hay videos de avatar cargados. Traé los "Avatares del cliente" (archivos avatar-…mp4) y volvé a tocar Auto-avatar.');
    }
    const btn = root.document.getElementById('autoAvatarBtn');
    if (btn) btn.disabled = true;
    S.toast('🧑 Buscando las 3 frases de cada avatar…');
    try {
      const avatarSegs = [];
      for (const mi of avatarIdx) {
        const segs = await phraseSegmentsFor(st.videos[mi]);
        segs.forEach((s, k) => avatarSegs.push({ mediaIndex: mi, start: s.start, end: s.end, phrase: k }));
      }
      // Apoyo: lo que ya está en el reel (que no sea avatar) y, si no alcanza, la biblioteca
      const row = st.rows[st.current];
      const seen = new Set();
      const fillers = [];
      const pushFiller = f => { const k = `${f.type}:${f.mediaIndex}`; if (!seen.has(k)) { seen.add(k); fillers.push(f); } };
      (row.clips || []).forEach(c => {
        if (c.type === 'video' && !c.avatar && !isAvatarVideo(st.videos[c.mediaIndex])) pushFiller({ type: 'video', mediaIndex: c.mediaIndex, duration: st.videos[c.mediaIndex]?.duration });
        if (c.type === 'image') pushFiller({ type: 'image', mediaIndex: c.mediaIndex });
      });
      if (fillers.length < avatarSegs.length) {
        st.videos.forEach((v, i) => { if (!isAvatarVideo(v) && !v.isClone) pushFiller({ type: 'video', mediaIndex: i, duration: v.duration }); });
        st.images.forEach((_, i) => pushFiller({ type: 'image', mediaIndex: i }));
      }
      // Máx. 4 reproductores de video al grabar (del 5.º en adelante salen en negro): las imágenes no cuentan
      const usedAvatars = new Set(avatarSegs.map(a => a.mediaIndex)).size;
      let videoSlots = Math.max(1, 4 - usedAvatars);
      const capped = fillers.filter(f => f.type === 'image' || videoSlots-- > 0);
      fillers.length = 0;
      fillers.push(...capped);
      row.clips = buildInterleavedClips({ avatarSegs, fillers });
      row.avatarMode = true;
      // Un plan viejo del Director ya no coincide con estos clips: se descarta
      if (row.cfg?.director) { row.cfg.director = false; delete row.directorPlan; }
      st.selectedClipIdx = 0;
      S.reloadMedia();
      S.refreshAll?.();
      const n = avatarSegs.length;
      S.toast(fillers.length
        ? `🧑 Auto-avatar: ${n} frases intercaladas con ${Math.min(n, fillers.length)} apoyos (avatar → apoyo → avatar…)`
        : `🧑 Auto-avatar: ${n} frases cortadas. Sumá videos de Pexels o imágenes y tocá de nuevo para intercalarlos.`);
    } catch (err) {
      S.toast(`❌ Auto-avatar: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function bind() {
    const btn = root.document.getElementById('autoAvatarBtn');
    if (btn) btn.onclick = run;
  }
  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', bind);
  else bind();
  root.AvatarAutopilot = Object.freeze({ ...api, run, phraseSegmentsFor });
})(typeof window !== 'undefined' ? window : globalThis);
