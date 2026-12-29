/* Biblioteca de música SIN COPYRIGHT para Fábrica de Reels.
 *
 * Las pistas no son archivos de terceros: se SINTETIZAN aquí mismo (osciladores,
 * ruido y envolventes) a partir de progresiones de acordes propias. Son obra
 * original de este proyecto, no usan muestras ni melodías conocidas, así que no
 * generan reclamos de derechos en Instagram, TikTok ni YouTube.
 *
 * API:  ReelMusic.tracks                       -> lista de pistas
 *       await ReelMusic.render(id, seconds)    -> { blob, url, name, id, seconds }
 *       ReelMusic.suggestFor(topicId, seed)    -> id de pista recomendada
 */
(() => {
  const SR = 44100;
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const MINOR = [0, 2, 3, 5, 7, 8, 10];
  const PENTA_MAJ = [0, 2, 4, 7, 9];
  const PENTA_MIN = [0, 3, 5, 7, 10];

  const TRACKS = [
    { id: 'lofi-chill', label: '☕ Lo-fi Chill', mood: 'Relajado, cálido · ideal estética y bienestar', bpm: 78, root: 57, scale: MINOR, prog: [0, 5, 3, 4], swing: 0.12, kick: 'boom', snare: true, hat: 'off8', bass: 'sub', pad: 'soft', keys: 'rhodes', lead: 'bell', vinyl: true, lowpass: 6500 },
    { id: 'upbeat-pop', label: '🎉 Pop Alegre', mood: 'Brillante y positivo · ideal lifestyle y gastronomía', bpm: 112, root: 60, scale: MAJOR, prog: [0, 4, 5, 3], swing: 0, kick: 'four', snare: 'clap', hat: '8th', bass: 'pluck', pad: 'none', keys: 'stab', lead: 'pluck', arp: true },
    { id: 'cinematic-rise', label: '🎬 Cinemático Épico', mood: 'Tensión y crecimiento · ideal ganchos de impacto', bpm: 90, root: 50, scale: MINOR, prog: [0, 5, 2, 6], swing: 0, kick: 'boom', snare: false, hat: 'off', bass: 'sub', pad: 'strings', keys: 'none', lead: 'none', riser: true, timpani: true },
    { id: 'trap-motivacional', label: '🔥 Trap Motivacional', mood: 'Oscuro y potente · ideal trading, fitness y negocios', bpm: 140, root: 55, scale: MINOR, prog: [0, 0, 5, 6], swing: 0, kick: 'trap', snare: 'half', hat: 'roll', bass: '808', pad: 'soft', keys: 'none', lead: 'bell' },
    { id: 'house-energia', label: '⚡ House Energía', mood: 'Ritmo constante · ideal fitness y transformaciones', bpm: 124, root: 57, scale: MINOR, prog: [0, 3, 4, 3], swing: 0, kick: 'four', snare: 'clap', hat: 'off8', bass: 'pluck', pad: 'none', keys: 'stab', lead: 'none', arp: true },
    { id: 'acustico-calido', label: '🌿 Acústico Cálido', mood: 'Cercano y humano · ideal marcas personales', bpm: 96, root: 55, scale: MAJOR, prog: [0, 4, 5, 3], swing: 0.06, kick: 'soft', snare: false, hat: 'shaker', bass: 'sub', pad: 'none', keys: 'pluck', lead: 'none', arp: true },
    { id: 'sunset-chill', label: '🌅 Sunset Chill', mood: 'Aireado y moderno · ideal viajes, inmobiliaria y moda', bpm: 100, root: 52, scale: MAJOR, prog: [0, 2, 5, 4], swing: 0.04, kick: 'soft', snare: true, hat: 'off8', bass: 'sub', pad: 'soft', keys: 'bell', lead: 'bell', arp: true },
    { id: 'corporativo-limpio', label: '💼 Corporativo Limpio', mood: 'Confiable y profesional · ideal finanzas y servicios', bpm: 104, root: 53, scale: MAJOR, prog: [0, 5, 3, 4], swing: 0, kick: 'soft', snare: false, hat: 'off8', bass: 'sub', pad: 'soft', keys: 'piano', lead: 'none' },
    { id: 'minimal-tech', label: '🤖 Minimal Tech', mood: 'Futurista y limpio · ideal IA, software y tutoriales', bpm: 118, root: 53, scale: MINOR, prog: [0, 0, 3, 5], swing: 0, kick: 'four', snare: false, hat: '16th', bass: 'pluck', pad: 'none', keys: 'none', lead: 'pluck', arp: true },
    { id: 'epico-trailer', label: '🏔️ Épico Trailer', mood: 'Grandioso y emocional · ideal historias y antes/después', bpm: 80, root: 48, scale: MINOR, prog: [0, 5, 6, 4], swing: 0, kick: 'boom', snare: 'half', hat: 'off', bass: 'sub', pad: 'strings', keys: 'piano', lead: 'none', riser: true, timpani: true },
    // ---- Estilos agregados (misma síntesis propia, otros ritmos y timbres) ----
    { id: 'reggaeton-urbano', label: '🌴 Reggaetón Urbano', mood: 'Bailable y latino · ideal moda, gastronomía y lifestyle', bpm: 95, root: 57, scale: MINOR, prog: [0, 5, 2, 6], swing: 0, kick: 'four', snare: 'dembow', hat: 'off8', bass: '808', pad: 'none', keys: 'stab', lead: 'pluck' },
    { id: 'afrobeat-sol', label: '☀️ Afrobeat Soleado', mood: 'Groove alegre y cálido · ideal viajes, belleza y marcas personales', bpm: 108, root: 55, scale: MAJOR, prog: [0, 3, 4, 3], swing: 0.08, kick: 'afro', snare: 'clap', hat: 'shaker', bass: 'pluck', pad: 'none', keys: 'bell', lead: 'pluck' },
    { id: 'drum-n-bass', label: '🏁 Drum & Bass', mood: 'Rápido y urgente · ideal tips en lista, deportes y tecnología', bpm: 172, root: 53, scale: MINOR, prog: [0, 5, 3, 6], swing: 0, kick: 'boom', snare: true, hat: '16th', bass: 'sub', pad: 'strings', keys: 'none', lead: 'none', riser: true },
    { id: 'synthwave-retro', label: '🌆 Synthwave Retro', mood: 'Nostálgico ochentoso · ideal tecnología, autos y creadores', bpm: 100, root: 52, scale: MINOR, prog: [0, 5, 6, 4], swing: 0, kick: 'four', snare: true, hat: '8th', bass: 'pluck', pad: 'strings', keys: 'none', lead: 'pluck', arp: true },
    { id: 'jazz-cafe', label: '🎷 Jazz Café', mood: 'Elegante y relajado · ideal cafeterías, gastronomía y servicios premium', bpm: 88, root: 53, scale: MAJOR, prog: [1, 4, 0, 5], swing: 0.22, kick: 'soft', snare: false, hat: 'shaker', bass: 'sub', pad: 'none', keys: 'rhodes', lead: 'bell', lowpass: 7500 },
    { id: 'piano-emotivo', label: '🎹 Piano Emotivo', mood: 'Íntimo y sensible · ideal historias personales y testimonios', bpm: 72, root: 55, scale: MAJOR, prog: [0, 5, 3, 4], swing: 0, kick: 'none', snare: false, hat: 'none', bass: 'sub', pad: 'soft', keys: 'piano', lead: 'bell' },
    { id: 'phonk-drift', label: '🏎️ Phonk Drift', mood: 'Agresivo y viral · ideal fitness, autos y antes/después', bpm: 140, root: 53, scale: MINOR, prog: [0, 0, 6, 5], swing: 0, kick: 'trap', snare: 'half', hat: 'roll', bass: '808', pad: 'none', keys: 'bell', lead: 'none', lowpass: 5200 },
    { id: 'funk-groove', label: '🕺 Funk Groove', mood: 'Divertido y con swing · ideal entretenimiento y humor', bpm: 110, root: 52, scale: MINOR, prog: [0, 3, 0, 4], swing: 0.1, kick: 'boom', snare: 'clap', hat: '16th', bass: 'pluck', pad: 'none', keys: 'stab', lead: 'pluck' },
    { id: 'ambient-calma', label: '🌊 Ambient Calma', mood: 'Suave y espacioso · ideal bienestar, psicología y meditación', bpm: 70, root: 57, scale: MAJOR, prog: [0, 4, 5, 3], swing: 0, kick: 'none', snare: false, hat: 'none', bass: 'sub', pad: 'strings', keys: 'bell', lead: 'none', lowpass: 6000 },
    { id: 'indie-pop', label: '🎸 Indie Pop', mood: 'Fresco y optimista · ideal emprendimientos y detrás de escena', bpm: 120, root: 57, scale: MAJOR, prog: [0, 5, 3, 4], swing: 0, kick: 'four', snare: true, hat: '8th', bass: 'pluck', pad: 'none', keys: 'pluck', lead: 'bell' },
    { id: 'tropical-house', label: '🥥 Tropical House', mood: 'Veraniego y luminoso · ideal turismo, inmobiliaria y eventos', bpm: 104, root: 56, scale: MAJOR, prog: [0, 4, 5, 3], swing: 0.05, kick: 'four', snare: 'clap', hat: 'off8', bass: 'pluck', pad: 'soft', keys: 'bell', lead: 'pluck' },
    { id: 'suspenso-oscuro', label: '🕵️ Suspenso Oscuro', mood: 'Intriga y tensión · ideal mitos, errores y revelaciones', bpm: 84, root: 50, scale: MINOR, prog: [0, 1, 0, 6], swing: 0, kick: 'boom', snare: false, hat: 'off', bass: 'sub', pad: 'strings', keys: 'none', lead: 'none', riser: true, timpani: true, lowpass: 4800 },
    { id: 'dark-pulse-finance', label: '🖤 Pulso Oscuro Trading', mood: 'Minimalista, grave y tenso · ideal trading, propfirms y datos', bpm: 106, root: 50, scale: MINOR, prog: [0, 0, 5, 3], swing: 0, kick: 'boom', snare: false, hat: '16th', bass: 'sub', pad: 'soft', keys: 'none', lead: 'none', riser: true, lowpass: 4200 },
    { id: 'cinema-tension-doc', label: '🐋 Tensión Documental', mood: 'Profundo y narrativo · ideal historias financieras y liquidez', bpm: 82, root: 45, scale: MINOR, prog: [0, 5, 3, 6], swing: 0, kick: 'boom', snare: 'half', hat: 'off', bass: 'sub', pad: 'strings', keys: 'piano', lead: 'none', riser: true, timpani: true, lowpass: 4600 }
  ];

  const TOPIC_TRACKS = {
    trading: ['dark-pulse-finance', 'cinema-tension-doc', 'minimal-tech', 'suspenso-oscuro', 'trap-motivacional', 'cinematic-rise'],
    estetica: ['lofi-chill', 'sunset-chill', 'acustico-calido', 'afrobeat-sol', 'ambient-calma'],
    gastronomia: ['upbeat-pop', 'acustico-calido', 'sunset-chill', 'jazz-cafe', 'reggaeton-urbano'],
    fitness: ['house-energia', 'trap-motivacional', 'upbeat-pop', 'phonk-drift', 'drum-n-bass'],
    inmobiliaria: ['sunset-chill', 'corporativo-limpio', 'cinematic-rise', 'tropical-house', 'jazz-cafe'],
    ia: ['minimal-tech', 'dark-pulse-finance', 'house-energia', 'corporativo-limpio', 'synthwave-retro'],
    finanzas: ['dark-pulse-finance', 'corporativo-limpio', 'cinema-tension-doc', 'minimal-tech', 'suspenso-oscuro'],
    dinero: ['dark-pulse-finance', 'suspenso-oscuro', 'trap-motivacional', 'corporativo-limpio', 'cinema-tension-doc'],
    psicologia: ['acustico-calido', 'lofi-chill', 'sunset-chill', 'piano-emotivo', 'epico-trailer', 'ambient-calma'],
    creadores: ['upbeat-pop', 'house-energia', 'minimal-tech', 'synthwave-retro', 'indie-pop'],
    productividad: ['lofi-chill', 'minimal-tech', 'corporativo-limpio', 'jazz-cafe', 'indie-pop', 'ambient-calma'],
    emprendimiento: ['upbeat-pop', 'epico-trailer', 'house-energia', 'indie-pop', 'afrobeat-sol'],
    marketing: ['upbeat-pop', 'house-energia', 'indie-pop', 'corporativo-limpio', 'funk-groove', 'reggaeton-urbano']
  };

  const ARCHETYPE_TRACKS = {
    educativo: ['dark-pulse-finance', 'minimal-tech', 'corporativo-limpio', 'lofi-chill', 'indie-pop', 'jazz-cafe'],
    comercial: ['sunset-chill', 'acustico-calido', 'upbeat-pop', 'tropical-house', 'afrobeat-sol', 'reggaeton-urbano'],
    emocional: ['cinema-tension-doc', 'acustico-calido', 'lofi-chill', 'epico-trailer', 'piano-emotivo', 'ambient-calma'],
    polemico: ['suspenso-oscuro', 'dark-pulse-finance', 'cinematic-rise', 'trap-motivacional', 'phonk-drift'],
    entretenimiento: ['upbeat-pop', 'house-energia', 'funk-groove', 'reggaeton-urbano', 'drum-n-bass'],
    autoridad: ['cinema-tension-doc', 'dark-pulse-finance', 'corporativo-limpio', 'cinematic-rise', 'minimal-tech', 'piano-emotivo']
  };

  function suggestFor(topicId, seed = 0) {
    const list = TOPIC_TRACKS[topicId] || TRACKS.map(t => t.id);
    return list[Math.abs(Number(seed) || 0) % list.length];
  }

  /** Selección musical acorde al arquetipo narrativo y tema, evitando pistas recientes. */
  function suggestForNarrative({ topicId = '', archetype = '', contentType = '', seed = 0, avoidIds = [] } = {}) {
    const archList = ARCHETYPE_TRACKS[String(archetype || '').toLowerCase()] || [];
    const topicList = TOPIC_TRACKS[String(topicId || '').toLowerCase()] || [];
    const combined = [...new Set([...archList, ...topicList, ...TRACKS.map(t => t.id)])];
    const avoid = new Set((avoidIds || []).filter(Boolean));
    const fresh = combined.filter(id => !avoid.has(id));
    const pool = fresh.length ? fresh : combined;
    return pool[Math.abs(Number(seed) || 0) % pool.length];
  }

  function lcg(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function strHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function chordNotes(root, scale, degree, size = 3, octave = 0) {
    const notes = [];
    for (let i = 0; i < size; i++) {
      const d = degree + i * 2;
      notes.push(root + 12 * octave + 12 * Math.floor(d / 7) + scale[d % 7]);
    }
    return notes;
  }

  async function render(id, seconds = 32, opts = {}) {
    const T = TRACKS.find(t => t.id === id) || TRACKS[0];
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Offline) throw new Error('Este navegador no puede generar música (usa Chrome o Edge).');

    const dur = Math.max(8, Math.min(90, seconds));
    const ctx = new Offline(2, Math.ceil(SR * dur), SR);
    const rnd = lcg(strHash(T.id));
    const beat = 60 / T.bpm;
    const bar = beat * 4;
    const bars = Math.ceil(dur / bar);

    // Buffer de ruido compartido (determinista)
    const nb = ctx.createBuffer(1, SR * 2, SR);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1;

    // Cadena maestra
    const master = ctx.createGain();
    master.gain.value = 0.7;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    comp.attack.value = 0.01;
    comp.release.value = 0.2;
    let tail = master;
    if (T.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = T.lowpass;
      master.connect(lp);
      tail = lp;
    }
    tail.connect(comp);
    comp.connect(ctx.destination);
    // Entrada y salida suaves + micro-silencio estratégico previo a ENTREGA si viene arco narrativo
    master.gain.setValueAtTime(0.0001, 0);
    master.gain.linearRampToValueAtTime(0.7, 0.25);
    const delivStart = Number(opts?.arc?.deliveryStart) || 0;
    if (delivStart > 1.5 && delivStart < dur - 1.5) {
      const dipStart = Math.max(0.4, delivStart - 0.32);
      master.gain.setValueAtTime(0.7, dipStart);
      master.gain.linearRampToValueAtTime(0.14, dipStart + 0.08);
      master.gain.setValueAtTime(0.14, Math.max(dipStart + 0.1, delivStart - 0.04));
      master.gain.linearRampToValueAtTime(0.72, Math.min(dur - 0.1, delivStart + 0.12));
    }
    master.gain.setValueAtTime(0.7, Math.max(0.3, dur - 1.6));
    master.gain.linearRampToValueAtTime(0.0001, dur);

    const bus = (pan = 0, vol = 1) => {
      const g = ctx.createGain();
      g.gain.value = vol;
      if (pan !== 0 && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        g.connect(p);
        p.connect(master);
      } else g.connect(master);
      return g;
    };
    const drumBus = bus(0, 0.9);
    const bassBus = bus(0, 0.85);
    const keysBus = bus(-0.12, 0.55);
    const padBus = bus(0.1, 0.4);
    const leadBus = bus(0.18, 0.4);

    const tone = (type, freq, t, len, vol, dest, o = {}) => {
      if (t >= dur) return;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      if (o.detune) osc.detune.value = o.detune;
      const g = ctx.createGain();
      const a = o.attack ?? 0.005;
      const rel = o.release ?? 0.12;
      const end = t + len + rel;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + a);
      if (o.decay) {
        const decEnd = Math.min(t + a + o.decay, end - 0.03);
        if (decEnd > t + a + 0.005) g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * (o.sustain ?? 0.25)), decEnd);
      }
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      let node = osc;
      if (o.lp) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(o.lp, t);
        if (o.lpEnd) f.frequency.exponentialRampToValueAtTime(o.lpEnd, t + Math.max(0.1, len * 0.9));
        osc.connect(f);
        node = f;
      }
      node.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + len + rel + 0.05);
    };

    const noise = (t, len, vol, dest, filt, freq, q = 0.8) => {
      if (t >= dur) return;
      const src = ctx.createBufferSource();
      src.buffer = nb;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = filt;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.connect(f);
      f.connect(g);
      g.connect(dest);
      src.start(t, rnd() * 1.5);
      src.stop(t + len + 0.02);
    };

    // ---- Percusión ----
    const kick = (t, vol = 0.9, deep = false) => {
      if (t >= dur) return;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(deep ? 120 : 150, t);
      o.frequency.exponentialRampToValueAtTime(deep ? 38 : 46, t + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (deep ? 0.55 : 0.34));
      o.connect(g);
      g.connect(drumBus);
      o.start(t);
      o.stop(t + 0.65);
    };
    const snare = (t, vol = 0.5) => {
      noise(t, 0.17, vol, drumBus, 'bandpass', 1900, 0.7);
      tone('triangle', 190, t, 0.08, vol * 0.55, drumBus, { release: 0.07 });
    };
    const clap = (t, vol = 0.45) => {
      [0, 0.012, 0.026].forEach(d => noise(t + d, 0.09, vol, drumBus, 'bandpass', 1500, 1.1));
      noise(t + 0.03, 0.2, vol * 0.6, drumBus, 'bandpass', 1500, 1.1);
    };
    const hat = (t, vol = 0.18, open = false) => noise(t, open ? 0.2 : 0.045, vol, drumBus, 'highpass', 7500, 0.5);
    const shaker = (t, vol = 0.12) => noise(t, 0.07, vol, drumBus, 'bandpass', 5200, 1.2);
    const timpani = (t, vol = 0.7) => {
      tone('sine', 72, t, 0.5, vol, drumBus, { release: 0.5 });
      noise(t, 0.12, vol * 0.2, drumBus, 'lowpass', 400);
    };

    // ---- Armonía y melodía ----
    const padChord = (notes, t, len) => {
      notes.forEach((n, i) => {
        const f = midi(n);
        if (T.pad === 'strings') {
          [-9, 0, 9].forEach(dt => tone('sawtooth', f, t, len, 0.06, padBus, { attack: 0.6, release: 0.8, detune: dt, lp: 1500, lpEnd: 2600 }));
        } else {
          [-6, 6].forEach(dt => tone('sawtooth', f, t, len, 0.05, padBus, { attack: 0.35, release: 0.6, detune: dt, lp: 900 }));
          tone('sine', f / 2, t, len, 0.07, padBus, { attack: 0.3, release: 0.5 });
        }
        void i;
      });
    };
    const keyNote = (kind, n, t, len, vol = 0.2) => {
      const f = midi(n);
      switch (kind) {
        case 'rhodes':
          tone('sine', f, t, len, vol, keysBus, { decay: 1.3, sustain: 0.2, release: 0.5 });
          tone('sine', f * 2, t, len * 0.4, vol * 0.28, keysBus, { release: 0.2 });
          tone('triangle', f * 0.5, t, len, vol * 0.12, keysBus, { release: 0.4 });
          break;
        case 'piano':
          tone('triangle', f, t, len, vol, keysBus, { decay: 0.9, sustain: 0.15, release: 0.4 });
          tone('sine', f * 2, t, 0.5, vol * 0.3, keysBus, { release: 0.3 });
          tone('sine', f * 3, t, 0.25, vol * 0.12, keysBus, { release: 0.2 });
          break;
        case 'pluck':
          tone('sawtooth', f, t, 0.28, vol * 0.8, keysBus, { lp: 3200, lpEnd: 350, release: 0.18 });
          tone('triangle', f, t, 0.4, vol * 0.5, keysBus, { release: 0.3 });
          break;
        case 'stab':
          tone('sawtooth', f, t, 0.16, vol * 0.5, keysBus, { lp: 2800, lpEnd: 600, release: 0.08 });
          tone('square', f * 1.003, t, 0.16, vol * 0.25, keysBus, { lp: 2200, lpEnd: 500, release: 0.08 });
          break;
        case 'bell':
          tone('sine', f, t, len, vol * 0.9, keysBus, { decay: 1.6, sustain: 0.1, release: 0.7 });
          tone('sine', f * 2.76, t, len * 0.5, vol * 0.25, keysBus, { release: 0.5 });
          break;
        default: break;
      }
    };
    const leadNote = (kind, n, t, len, vol = 0.18) => {
      const f = midi(n);
      if (kind === 'bell') {
        tone('sine', f, t, len, vol, leadBus, { decay: 1.2, sustain: 0.1, release: 0.6 });
        tone('sine', f * 2.76, t, len * 0.4, vol * 0.2, leadBus, { release: 0.4 });
      } else if (kind === 'pluck') {
        tone('square', f, t, 0.22, vol * 0.7, leadBus, { lp: 3500, lpEnd: 500, release: 0.12 });
      }
    };
    const bassNote = (n, t, len) => {
      const f = midi(n);
      if (T.bass === '808') {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f * 1.9, t);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.9, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(len, 0.9));
        o.connect(g);
        g.connect(bassBus);
        o.start(t);
        o.stop(t + Math.min(len, 0.9) + 0.05);
      } else if (T.bass === 'pluck') {
        tone('sawtooth', f, t, len * 0.9, 0.38, bassBus, { lp: 700, lpEnd: 160, release: 0.08 });
        tone('sine', f, t, len, 0.4, bassBus, { release: 0.1 });
      } else {
        tone('sine', f, t, len, 0.55, bassBus, { attack: 0.01, release: 0.18 });
        tone('triangle', f * 2, t, len * 0.5, 0.08, bassBus, { release: 0.1 });
      }
    };

    // Motivo melódico determinista (8 pasos que se repite con variaciones)
    const penta = T.scale === MINOR ? PENTA_MIN : PENTA_MAJ;
    const motif = Array.from({ length: 8 }, (_, i) => (i % 2 === 0 || rnd() > 0.45) ? Math.floor(rnd() * 8) : -1);

    // ---- Secuenciador por compases ----
    for (let b = 0; b < bars; b++) {
      const t0 = b * bar;
      const degree = T.prog[b % T.prog.length];
      const triad = chordNotes(T.root, T.scale, degree, 3, 0);
      const seventh = chordNotes(T.root, T.scale, degree, 4, 0);
      const hasDrums = b >= 1 && b < bars - 1;
      const hasArp = b >= 2;
      const swing = (step) => (step % 2 === 1 ? T.swing * beat * 0.5 : 0);

      if (T.pad !== 'none') padChord(triad.map(n => n + 12), t0, bar * 1.02);

      // Teclas
      if (T.keys !== 'none') {
        if (T.keys === 'stab') {
          [0, 1.5, 2.5].forEach(bt => triad.forEach(n => keyNote('stab', n + 12, t0 + bt * beat, 0.2, 0.14)));
        } else if (T.keys === 'pluck' || T.keys === 'bell') {
          const seq = [triad[0], triad[1], triad[2], triad[1] + 12, triad[2], triad[1], triad[0] + 12, triad[1]];
          seq.forEach((n, i) => keyNote(T.keys, n + 12, t0 + i * beat * 0.5 + swing(i), 0.45, 0.17));
        } else {
          seventh.forEach((n, i) => keyNote(T.keys, n + 12, t0 + i * 0.02 + swing(0), bar * 0.9, 0.17));
          if (T.keys === 'piano') keyNote('piano', seventh[0] + 24, t0 + 2 * beat, bar * 0.4, 0.13);
        }
      }

      // Arpegio (entra desde el compás 3)
      if (T.arp && hasArp && T.keys !== 'pluck' && T.keys !== 'bell') {
        const seq = [triad[0], triad[2], triad[1] + 12, triad[2] + 12];
        for (let i = 0; i < 8; i++) {
          keyNote('pluck', seq[i % 4] + 24, t0 + i * beat * 0.5, 0.2, 0.08);
        }
      }

      // Melodía (desde el compás 3, alterna compases)
      if (T.lead !== 'none' && b >= 2 && b % 2 === 0) {
        motif.forEach((m, i) => {
          if (m < 0) return;
          const oct = 12 * Math.floor(m / penta.length);
          const n = T.root + 24 + oct + penta[m % penta.length];
          leadNote(T.lead, n, t0 + i * beat * 0.5 + swing(i), beat * 0.7);
        });
      }

      // Bajo
      if (T.bass !== 'none') {
        const bn = T.root - 24 + T.scale[degree % 7];
        if (T.bass === '808') {
          bassNote(bn, t0, beat * 1.5);
          bassNote(bn, t0 + beat * 2.5, beat * 1.2);
        } else if (T.bass === 'pluck') {
          for (let i = 0; i < 8; i++) if (i % 2 === 0 || (T.kick === 'four' && i === 3)) bassNote(bn, t0 + i * beat * 0.5, beat * 0.4);
        } else {
          bassNote(bn, t0, beat * 1.9);
          bassNote(bn + (b % 2 ? 7 : 0), t0 + beat * 2, beat * 1.9);
        }
      }

      // Batería
      if (hasDrums) {
        for (let s = 0; s < 8; s++) {
          const t = t0 + s * beat * 0.5 + swing(s);
          const onBeat = s % 2 === 0;
          const beatNo = s / 2;
          if (T.kick === 'four' && onBeat) kick(t, 0.85);
          if (T.kick === 'boom' && (s === 0 || s === 5)) kick(t, 0.8, true);
          if (T.kick === 'soft' && (s === 0 || s === 4)) kick(t, 0.5);
          if (T.kick === 'trap' && (s === 0 || s === 3 || s === 7)) kick(t, 0.9, true);
          if (T.kick === 'afro' && (s === 0 || s === 3 || s === 4 || s === 7)) kick(t, s % 4 === 0 ? 0.8 : 0.5);
          // Dembow: golpe en la «y» del 1 y en el 2 de cada medio compás (tresillo del reggaetón)
          if (T.snare === 'dembow' && (s === 0 || s === 4)) { snare(t + beat * 0.75, 0.34); snare(t + beat * 1.5, 0.36); }
          if (T.snare === true && (beatNo === 1 || beatNo === 3) && onBeat) snare(t, 0.38);
          if (T.snare === 'clap' && (beatNo === 1 || beatNo === 3) && onBeat) clap(t, 0.4);
          if (T.snare === 'half' && s === 4) { snare(t, 0.5); clap(t, 0.3); }
          if (T.hat === '8th') hat(t, onBeat ? 0.12 : 0.2);
          if (T.hat === 'off8' && !onBeat) hat(t, 0.16, s === 7);
          if (T.hat === '16th') { hat(t, 0.1); hat(t + beat * 0.25, 0.07); }
          if (T.hat === 'roll') { hat(t, 0.1); hat(t + beat * 0.25, 0.07); if (s === 6) { hat(t + beat * 0.125, 0.06); hat(t + beat * 0.375, 0.06); } }
          if (T.hat === 'shaker') shaker(t, onBeat ? 0.1 : 0.15);
        }
      }
      if (T.timpani && b % 2 === 0 && b >= 1) { timpani(t0, 0.55); timpani(t0 + beat * 3.5, 0.35); }
      if (T.riser && (b === 3 || b === bars - 3)) {
        const rl = bar;
        const src = ctx.createBufferSource();
        src.buffer = nb;
        src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.Q.value = 1.4;
        f.frequency.setValueAtTime(300, t0);
        f.frequency.exponentialRampToValueAtTime(5500, t0 + rl);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.25, t0 + rl);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + rl + 0.15);
        src.connect(f);
        f.connect(g);
        g.connect(bus(0, 0.8));
        src.start(t0);
        src.stop(t0 + rl + 0.2);
      }
    }

    // Vinilo (crujido suave) para lo-fi
    if (T.vinyl) {
      for (let t = 0.1; t < dur; t += 0.09 + rnd() * 0.25) {
        noise(t, 0.012, 0.03 + rnd() * 0.04, bus(0, 1), 'highpass', 3000, 0.4);
      }
    }

    const buffer = await ctx.startRendering();
    const blob = encodeWav(buffer);
    const url = URL.createObjectURL(blob);
    return { id: T.id, name: `${T.label.replace(/^\S+\s/, '')} (sin copyright)`, seconds: dur, blob, url };
  }

  function encodeWav(buffer) {
    const ch = buffer.numberOfChannels;
    const len = buffer.length;
    const data = new DataView(new ArrayBuffer(44 + len * ch * 2));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF');
    data.setUint32(4, 36 + len * ch * 2, true);
    w(8, 'WAVE');
    w(12, 'fmt ');
    data.setUint32(16, 16, true);
    data.setUint16(20, 1, true);
    data.setUint16(22, ch, true);
    data.setUint32(24, buffer.sampleRate, true);
    data.setUint32(28, buffer.sampleRate * ch * 2, true);
    data.setUint16(32, ch * 2, true);
    data.setUint16(34, 16, true);
    w(36, 'data');
    data.setUint32(40, len * ch * 2, true);
    const chans = [];
    for (let c = 0; c < ch; c++) chans.push(buffer.getChannelData(c));
    let o = 44;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < ch; c++) {
        const v = Math.max(-1, Math.min(1, chans[c][i]));
        data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
        o += 2;
      }
    }
    return new Blob([data], { type: 'audio/wav' });
  }

  window.ReelMusic = Object.freeze({
    tracks: TRACKS.map(({ id, label, mood, bpm }) => ({ id, label, mood, bpm })),
    render,
    suggestFor,
    suggestForNarrative,
    _encodeWav: encodeWav
  });
})();
