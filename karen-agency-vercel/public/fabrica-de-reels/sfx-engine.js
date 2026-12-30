/* Motor de sonidos de transición (SFX) procedurales con Web Audio API.
 * 100% local y sin archivos externos: funciona tanto en vista previa en vivo
 * como grabado en la pista de audio del archivo WebM exportado.
 */
(() => {
  'use strict';

  // Sonidos en archivo del pack «Fábrica Motion 03» (assets/motion/sonidos). Se bajan y decodifican una vez;
  // el AudioBuffer sirve en cualquier AudioContext (vista previa y exportación).
  const FILE_SFX = [
    { id: 'pack-whoosh', file: 'whoosh', label: '🎧 Whoosh real (pack)' },
    { id: 'pack-barrido', file: 'barrido', label: '🎧 Barrido real (pack)' },
    { id: 'pack-impacto', file: 'impacto', label: '🎧 Impacto real (pack)' },
    { id: 'pack-pop', file: 'pop', label: '🎧 Pop real (pack)' },
    { id: 'pack-brillo', file: 'brillo', label: '🎧 Brillo real (pack)' }
  ];
  const fileBuffers = new Map();
  const SFX_BASE = (() => { try { return new URL('assets/motion/sonidos/', document.currentScript?.src || location.href).href; } catch { return 'assets/motion/sonidos/'; } })();
  (function loadFileSfx() {
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Off || typeof fetch !== 'function') return;
    let dec;
    try { dec = new Off(2, 44100, 44100); } catch { return; }
    FILE_SFX.forEach(f => {
      fetch(`${SFX_BASE}${f.file}.mp3`).then(r => (r.ok ? r.arrayBuffer() : null))
        .then(b => (b ? dec.decodeAudioData(b) : null))
        .then(buf => { if (buf) fileBuffers.set(f.id, buf); }).catch(() => {});
    });
  })();
  function playFileSfx(ac, destination, id, vol) {
    const buf = fileBuffers.get(id);
    if (!buf) return;
    const src = ac.createBufferSource(), g = ac.createGain();
    src.buffer = buf; g.gain.value = vol;
    src.connect(g); g.connect(destination);
    src.start(ac.currentTime + 0.005);
  }

  const presets = [
    { id: 'auto', label: 'Automático (según transición)' },
    { id: 'whoosh', label: 'Whoosh cinematográfico' },
    { id: 'swoosh', label: 'Swoosh rápido (Whip)' },
    { id: 'whip-crack', label: 'Latigazo rápido (Whip Crack)' },
    { id: 'bass-drop', label: 'Bass Drop profundo (Impacto)' },
    { id: 'cinematic-boom', label: 'Boom cinematográfico' },
    { id: 'riser', label: 'Impacto / Riser ascendente' },
    { id: 'pop', label: 'Pop suave moderno' },
    { id: 'bubble-pop', label: 'Burbuja Pop (Texto/Cartel)' },
    { id: 'ui-click', label: 'Click UI nítido (Botón/Sticker)' },
    { id: 'typewriter-tick', label: 'Tecla mecánica / Typewriter' },
    { id: 'card-flip', label: 'Volteo de tarjeta / Cartel' },
    { id: 'stamp-thud', label: 'Golpe Sello / Póster' },
    { id: 'sparkle', label: 'Chispa mágica (Glamour)' },
    { id: 'chime', label: 'Destello editorial' },
    { id: 'bell-soft', label: 'Campana suave (Notificación)' },
    { id: 'marimba-hit', label: 'Nota Marimba moderna' },
    { id: 'shutter', label: 'Flash / Disparo cámara' },
    { id: 'glitch', label: 'Glitch digital RGB' },
    { id: 'laser-sweep', label: 'Barrido Laser / Tech' },
    { id: 'tape-rewind', label: 'Rebobinado Tape / Retro' },
    { id: 'vinyl-cut', label: 'Corte vinilo / Scratch' },
    { id: 'sparkle-rise', label: '✨ Sparkle Rise moderno' },
    { id: 'notification', label: '📲 Notificación social' },
    { id: 'camera-swipe', label: '📸 Camera Swipe' },
    { id: 'digital-pulse', label: '💠 Pulso digital' },
    { id: 'soft-impact', label: '🥁 Soft Impact' },
    { id: 'glamour-shine', label: '💎 Glamour Shine' },
    { id: 'vinyl-stop', label: '⏪ Vinyl Stop' },
    { id: 'cash-register', label: '💰 Cash Register' },
    { id: 'heartbeat', label: '💓 Heartbeat' },
    { id: 'crowd-cheer', label: '🙌 Crowd Cheer' },
    { id: 'mouse-click', label: '🖱️ Click de mouse nítido' },
    { id: 'double-click', label: '🖱️ Doble click rápido' },
    { id: 'whoosh-fast', label: '💨 Whoosh ultra rápido' },
    { id: 'whoosh-deep', label: '🌪️ Whoosh grave cinematográfico' },
    { id: 'ding-bright', label: '🔔 Ding brillante (Idea)' },
    { id: 'correct-chime', label: '✅ Acierto / Check positivo' },
    { id: 'error-buzz', label: '❌ Error / Alerta corta' },
    { id: 'pop-triple', label: '🫧 Triple Pop rápido' },
    { id: 'finger-snap', label: '🫰 Chasquido de dedos' },
    { id: 'clapping-burst', label: '👏 Aplauso corto' },
    { id: 'dramatic-hit', label: '🎬 Golpe dramático (Braam)' },
    { id: 'sub-drop', label: '🔊 Sub Drop profundo' },
    { id: 'slide-whistle-up', label: '📈 Silbido ascendente' },
    { id: 'countdown-beep', label: '⏱️ Beep cuenta regresiva' },
    { id: 'swipe-up', label: '⬆️ Deslizar arriba (Swipe)' },
    { id: 'magic-wand', label: '🪄 Varita mágica' },
    /* --- Impacto moderno (capas + reverb) --- */
    { id: 'impact-cinematic', label: '💥 Impacto cinematográfico (sub + reverb)' },
    { id: 'whoosh-impact', label: '🌪️💥 Whoosh + golpe' },
    { id: 'swipe-scroll', label: '📱 Swipe de scroll (feed)' },
    { id: 'stack-thump', label: '🗂️ Golpe de tarjeta' },
    { id: 'zoom-punch', label: '🎯 Punch de zoom' },
    { id: 'glitch-stutter', label: '📺 Glitch entrecortado' },
    { id: 'shimmer-reveal', label: '✨ Brillo elegante (Shimmer)' },
    { id: 'deep-braam', label: '🎺 Braam profundo de tráiler' },
    { id: 'riser-snap', label: '🚀 Riser corto + chasquido' },
    { id: 'shake-rumble', label: '🫨 Temblor con golpe' },
    { id: 'pixel-bits', label: '👾 Bits de píxel (8 bits)' },
    /* --- Pack Editorial Trading & Documental --- */
    { id: 'data-tick', label: '📊 Tick preciso de datos / gráfico' },
    { id: 'stamp-slam', label: '🔒 Sello metálico (Cuenta cerrada / Falso)' },
    { id: 'sonar-ping', label: '🐋 Ping profundo (Tensión documental)' },
    { id: 'soft-whoosh-dark', label: '🌑 Whoosh grave sedoso' },
    { id: 'riser-hit-dark', label: '⚡ Riser corto + impacto grave' },
    { id: 'check-crystal', label: '✅ Check cristalino (Plan cumplido)' },
    ...FILE_SFX.map(({ id, label }) => ({ id, label })),
    { id: 'none', label: 'Sin sonido' }
  ];

  const textPresets = [
    { id: 'none', label: 'Sin sonido al aparecer texto' },
    { id: 'pop', label: 'Pop suave moderno' },
    { id: 'bubble-pop', label: 'Burbuja Pop (Viral)' },
    { id: 'pop-triple', label: 'Triple Pop rápido' },
    { id: 'ui-click', label: 'Click UI limpio' },
    { id: 'mouse-click', label: 'Click de mouse nítido' },
    { id: 'double-click', label: 'Doble click rápido' },
    { id: 'typewriter-tick', label: 'Tecla mecánica (Typewriter)' },
    { id: 'card-flip', label: 'Aparición de cartel (Card Flip)' },
    { id: 'stamp-thud', label: 'Golpe Sello / Impacto' },
    { id: 'sparkle', label: 'Chispa mágica (Beauty/Lujo)' },
    { id: 'magic-wand', label: 'Varita mágica' },
    { id: 'chime', label: 'Destello editorial' },
    { id: 'ding-bright', label: 'Ding brillante (Idea)' },
    { id: 'correct-chime', label: 'Acierto / Check positivo' },
    { id: 'bell-soft', label: 'Campana suave (Atención)' },
    { id: 'marimba-hit', label: 'Marimba dinámica' },
    { id: 'finger-snap', label: 'Chasquido de dedos' },
    { id: 'swoosh', label: 'Swoosh entrada rápida' },
    { id: 'zoom-punch', label: 'Punch de zoom (Impacto)' },
    { id: 'shimmer-reveal', label: 'Brillo elegante (Shimmer)' },
    { id: 'stack-thump', label: 'Golpe de tarjeta' },
    { id: 'whoosh-fast', label: 'Whoosh ultra rápido' },
    { id: 'bass-drop', label: 'Bass Drop titular' },
    { id: 'dramatic-hit', label: 'Golpe dramático (Braam)' },
    ...FILE_SFX.filter(f => f.id !== 'pack-barrido').map(({ id, label }) => ({ id, label })),
    ...((window.RBSounds && window.RBSounds.catalog) || []).map(x => ({ id: x.id, label: x.label, group: x.group }))
  ];

  const transitionToSfx = {
    'crossfade': 'whoosh-deep',
    'slide-left': 'swipe-scroll',
    'slide-right': 'swipe-scroll',
    'slide-up': 'swipe-scroll',
    'zoom-in': 'zoom-punch',
    'zoom-out': 'whoosh-impact',
    'whip-pan': 'whoosh-impact',
    'flash-white': 'impact-cinematic',
    'fade-black': 'deep-braam',
    'wipe-diagonal': 'swoosh',
    'circle-reveal': 'shimmer-reveal',
    'glitch-cut': 'glitch-stutter',
    'scroll-down': 'swipe-scroll',
    'scroll-up': 'swipe-scroll',
    'stack-up': 'stack-thump',
    'stack-down': 'stack-thump',
    'whip-up': 'whoosh-impact',
    'whip-down': 'whoosh-impact',
    'slide-down': 'swipe-scroll',
    'spin-zoom': 'whoosh-impact',
    'light-leak': 'shimmer-reveal',
    'film-burn': 'tape-rewind',
    'tx-destello': 'pack-brillo',
    'tx-quemado': 'pack-whoosh',
    'laser-slice': 'laser-sweep',
    'tetris-blocks': 'stack-thump',
    'glass-shatter': 'impact-cinematic',
    'prism-split': 'shimmer-reveal',
    'cube-spin': 'whoosh-impact',
    'portal-iris': 'magic-wand',
    'blinds-3d': 'card-flip',
    'whirl-zoom': 'whoosh-deep',
    'curtain-split': 'swoosh',
    'rgb-wave': 'glitch',
    'diamond-wipe': 'sparkle',
    'shake-cut': 'shake-rumble',
    'zoom-blur': 'whoosh-fast',
    'pixelate': 'pixel-bits',
    'door-open': 'swoosh',
    'stripes': 'whoosh',
    'none': 'none'
  };

  function createNoiseBuffer(ac, durationSec) {
    const length = Math.max(1, Math.floor(ac.sampleRate * durationSec));
    const buffer = ac.createBuffer(1, length, ac.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Ruido suavizado (pinkish) para evitar aspereza metálica
      data[i] = (lastOut + 0.08 * white) / 1.08;
      lastOut = data[i];
      data[i] *= 2.8;
    }
    return buffer;
  }

  // Reverb real (respuesta al impulso generada): da cola y tamaño a los impactos
  const revCache = new WeakMap();
  function reverbSend(ac, out, seconds = 1.6, decay = 3, wet = 0.35) {
    let bank = revCache.get(ac);
    if (!bank) { bank = {}; revCache.set(ac, bank); }
    const key = `${seconds}|${decay}`;
    if (!bank[key]) {
      const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
      const buf = ac.createBuffer(2, len, ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
      bank[key] = buf;
    }
    const conv = ac.createConvolver();
    conv.buffer = bank[key];
    const g = ac.createGain();
    g.gain.value = wet;
    conv.connect(g);
    g.connect(out);
    return conv;
  }
  // Oscilador con caída de tono (base de bombos, subs y golpes)
  function pitchDrop(ac, dest, now, { type = 'sine', from = 120, to = 40, time = 0.4, peak = 0.9, release = 0.8 } = {}) {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + time);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, now + release);
    o.connect(g);
    g.connect(dest);
    o.start(now);
    o.stop(now + release + 0.05);
    return g;
  }
  // Ráfaga de ruido filtrado con envolvente
  function noiseBurst(ac, dest, now, { dur = 0.25, type = 'bandpass', f0 = 800, f1 = 800, q = 1, peak = 0.6, attack = 0.005 } = {}) {
    const src = ac.createBufferSource();
    src.buffer = createNoiseBuffer(ac, dur + 0.05);
    const f = ac.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, now);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), now + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + Math.max(0.003, attack));
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(now);
    src.stop(now + dur + 0.05);
    return g;
  }

  function resolveSfxId(sfxId, transitionId) {
    if (!sfxId || sfxId === 'none') return 'none';
    if (sfxId === 'auto') {
      return transitionToSfx[transitionId] || 'whoosh';
    }
    return sfxId;
  }

  function playOnContext(ac, destination, sfxId, transitionId = 'crossfade', volume = 0.75) {
    const resolved = resolveSfxId(sfxId, transitionId);
    if (resolved === 'none' || !ac || !destination) return;

    const vol = Math.max(0, Math.min(1, Number(volume) || 0.75));
    if (vol <= 0.005) return;
    // Sonidos de Sound Lab (React Bits): se generan con su receta y se tocan en este mismo AudioContext
    if (resolved.startsWith('pack-')) {
      if (fileBuffers.has(resolved)) { playFileSfx(ac, destination, resolved, vol); return; }
      // Todavía no se bajó: suena el equivalente sintético para no quedar en silencio
      const alt = { 'pack-whoosh': 'whoosh', 'pack-barrido': 'swoosh', 'pack-impacto': 'impact-cinematic', 'pack-pop': 'pop', 'pack-brillo': 'sparkle' }[resolved];
      if (alt) { playOnContext(ac, destination, alt, transitionId, vol); return; }
    }
    if (window.RBSounds && window.RBSounds.has(resolved)) { window.RBSounds.play(ac, destination, resolved, vol); return; }

    const now = ac.currentTime + 0.005;
    const master = ac.createGain();
    master.gain.setValueAtTime(vol, now);
    master.connect(destination);

    switch (resolved) {
      case 'whoosh': {
        const dur = 0.42;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, dur);
        const filter = ac.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.setValueAtTime(1.4, now);
        filter.frequency.setValueAtTime(180, now);
        filter.frequency.exponentialRampToValueAtTime(1650, now + dur * 0.45);
        filter.frequency.exponentialRampToValueAtTime(220, now + dur);

        const gain = ac.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.65, now + dur * 0.4);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        src.start(now);
        src.stop(now + dur + 0.02);
        break;
      }

      case 'swoosh': {
        const dur = 0.28;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, dur);
        const filter = ac.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.setValueAtTime(2.6, now);
        filter.frequency.setValueAtTime(320, now);
        filter.frequency.exponentialRampToValueAtTime(3200, now + dur * 0.35);
        filter.frequency.exponentialRampToValueAtTime(420, now + dur);

        const gain = ac.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.8, now + dur * 0.28);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        src.start(now);
        src.stop(now + dur + 0.02);
        break;
      }

      case 'pop': {
        const dur = 0.16;
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.055);
        osc.frequency.exponentialRampToValueAtTime(190, now + dur);

        const gain = ac.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.55, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        osc.connect(gain);
        gain.connect(master);
        osc.start(now);
        osc.stop(now + dur + 0.02);
        break;
      }

      case 'shutter': {
        // Click mecánico + destello de aire corto
        const clickDur = 0.06;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, 0.14);
        const hp = ac.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(1400, now);

        const g1 = ac.createGain();
        g1.gain.setValueAtTime(0.85, now);
        g1.gain.exponentialRampToValueAtTime(0.001, now + clickDur);
        g1.gain.setValueAtTime(0.5, now + 0.065);
        g1.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

        src.connect(hp);
        hp.connect(g1);
        g1.connect(master);
        src.start(now);
        src.stop(now + 0.15);

        const osc = ac.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(980, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.05);
        const g2 = ac.createGain();
        g2.gain.setValueAtTime(0.32, now);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        osc.connect(g2);
        g2.connect(master);
        osc.start(now);
        osc.stop(now + 0.07);
        break;
      }

      case 'glitch': {
        const steps = 4;
        for (let i = 0; i < steps; i++) {
          const st = now + i * 0.042;
          const osc = ac.createOscillator();
          osc.type = i % 2 === 0 ? 'sawtooth' : 'square';
          osc.frequency.setValueAtTime(180 + ((i * 317) % 900), st);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.24, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.036);
          osc.connect(g);
          g.connect(master);
          osc.start(st);
          osc.stop(st + 0.04);
        }
        break;
      }

      case 'riser': {
        const dur = 0.34;
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.75, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g);
        g.connect(master);
        osc.start(now);
        osc.stop(now + dur + 0.02);

        // Capa de aire para dar definición
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, 0.22);
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(900, now);
        const ng = ac.createGain();
        ng.gain.setValueAtTime(0.38, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(master);
        src.start(now);
        src.stop(now + 0.24);
        break;
      }

      case 'chime': {
        const freqs = [880, 1318.5, 1760];
        freqs.forEach((f, idx) => {
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, now + idx * 0.025);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.001, now + idx * 0.025);
          g.gain.linearRampToValueAtTime(0.22 / (idx + 1), now + idx * 0.025 + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.025 + 0.38);
          osc.connect(g);
          g.connect(master);
          osc.start(now + idx * 0.025);
          osc.stop(now + idx * 0.025 + 0.42);
        });
        break;
      }

      case 'vinyl-cut': {
        const dur = 0.22;
        const osc = ac.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + dur * 0.65);
        osc.frequency.exponentialRampToValueAtTime(340, now + dur);

        const g = ac.createGain();
        g.gain.setValueAtTime(0.45, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g);
        g.connect(master);
        osc.start(now);
        osc.stop(now + dur + 0.02);
        break;
      }

      case 'whip-crack': {
        const dur = 0.22;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, dur);
        const filter = ac.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.setValueAtTime(3.2, now);
        filter.frequency.setValueAtTime(600, now);
        filter.frequency.exponentialRampToValueAtTime(4800, now + dur * 0.45);
        filter.frequency.exponentialRampToValueAtTime(900, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.95, now + dur * 0.35);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(filter); filter.connect(g); g.connect(master);
        src.start(now); src.stop(now + dur + 0.02);
        break;
      }

      case 'bass-drop': {
        const dur = 0.55;
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(36, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.9, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.03);
        break;
      }

      case 'cinematic-boom': {
        const dur = 0.72;
        const osc = ac.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(110, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.85, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.03);
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, 0.35);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.setValueAtTime(420, now);
        const ng = ac.createGain();
        ng.gain.setValueAtTime(0.5, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        src.connect(lp); lp.connect(ng); ng.connect(master);
        src.start(now); src.stop(now + 0.37);
        break;
      }

      case 'bubble-pop': {
        const dur = 0.14;
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340, now);
        osc.frequency.exponentialRampToValueAtTime(980, now + dur * 0.65);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.65, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.02);
        break;
      }

      case 'ui-click': {
        const dur = 0.06;
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1500, now);
        osc.frequency.exponentialRampToValueAtTime(620, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.55, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.01);
        break;
      }

      case 'typewriter-tick': {
        const dur = 0.045;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, dur);
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.setValueAtTime(2800, now); bp.Q.setValueAtTime(3, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.7, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(bp); bp.connect(g); g.connect(master);
        src.start(now); src.stop(now + dur + 0.01);
        break;
      }

      case 'card-flip': {
        const dur = 0.16;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, dur);
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.setValueAtTime(1400, now);
        bp.frequency.exponentialRampToValueAtTime(2600, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.55, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(bp); bp.connect(g); g.connect(master);
        src.start(now); src.stop(now + dur + 0.02);
        break;
      }

      case 'stamp-thud': {
        const dur = 0.18;
        const osc = ac.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(210, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.85, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.02);
        break;
      }

      case 'sparkle': {
        [1318, 1760, 2093, 2637].forEach((freq, idx) => {
          const t0 = now + idx * 0.035;
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.24, t0 + 0.012);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
          osc.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.3);
        });
        break;
      }

      case 'bell-soft': {
        [880, 1320].forEach((freq, idx) => {
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(idx === 0 ? 0.36 : 0.14, now + 0.01);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
          osc.connect(g); g.connect(master);
          osc.start(now); osc.stop(now + 0.58);
        });
        break;
      }

      case 'marimba-hit': {
        [523.25, 783.99].forEach((freq, idx) => {
          const t0 = now + idx * 0.055;
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.42, t0 + 0.008);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
          osc.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.24);
        });
        break;
      }

      case 'laser-sweep': {
        const dur = 0.22;
        const osc = ac.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1800, now);
        osc.frequency.exponentialRampToValueAtTime(180, now + dur);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.setValueAtTime(2400, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.28, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(lp); lp.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.02);
        break;
      }

      case 'tape-rewind': {
        const dur = 0.26;
        const osc = ac.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(1450, now + dur);
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.setValueAtTime(1200, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.35, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(bp); bp.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.02);
        break;
      }

      case 'sparkle-rise': {
        [880, 1175, 1480, 1760, 2349].forEach((freq, idx) => {
          const t0 = now + idx * 0.045;
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t0 + 0.14);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.32, t0 + 0.01);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
          osc.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.2);
        });
        break;
      }

      case 'notification': {
        [784, 1046.5].forEach((freq, idx) => {
          const t0 = now + idx * 0.075;
          const osc = ac.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.45, t0 + 0.008);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
          osc.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.24);
        });
        break;
      }

      case 'camera-swipe': {
        const dur = 0.18;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, dur);
        const hp = ac.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(1600, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.65, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(hp); hp.connect(g); g.connect(master);
        src.start(now); src.stop(now + dur + 0.02);
        break;
      }

      case 'digital-pulse': {
        [0, 0.06, 0.12].forEach((off, idx) => {
          const t0 = now + off;
          const osc = ac.createOscillator();
          osc.type = 'square';
          osc.frequency.setValueAtTime(640 + idx * 220, t0);
          const bp = ac.createBiquadFilter();
          bp.type = 'bandpass'; bp.frequency.setValueAtTime(1400, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.28, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.045);
          osc.connect(bp); bp.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.055);
        });
        break;
      }

      case 'soft-impact': {
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(135, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.7, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + 0.26);
        break;
      }

      case 'glamour-shine': {
        [1318.5, 1661.2, 1975.5].forEach((freq, idx) => {
          const t0 = now + idx * 0.03;
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.3, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.38);
          osc.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.4);
        });
        break;
      }

      case 'vinyl-stop': {
        const dur = 0.34;
        const osc = ac.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(45, now + dur);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.setValueAtTime(1100, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.38, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(lp); lp.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.02);
        break;
      }

      case 'cash-register': {
        [1568, 2093].forEach((freq, idx) => {
          const t0 = now + idx * 0.07;
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.45, t0 + 0.006);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
          osc.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.38);
        });
        break;
      }

      case 'heartbeat': {
        [0, 0.19].forEach((off, idx) => {
          const t0 = now + off;
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(idx === 0 ? 78 : 66, t0);
          osc.frequency.exponentialRampToValueAtTime(34, t0 + 0.14);
          const g = ac.createGain();
          g.gain.setValueAtTime(idx === 0 ? 0.8 : 0.6, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
          osc.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.18);
        });
        break;
      }

      case 'crowd-cheer': {
        const dur = 0.55;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, dur);
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.setValueAtTime(0.9, now);
        bp.frequency.setValueAtTime(950, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.42, now + 0.12);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(bp); bp.connect(g); g.connect(master);
        src.start(now); src.stop(now + dur + 0.02);
        break;
      }

      case 'mouse-click': {
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, 0.035);
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.setValueAtTime(3.2, now); bp.frequency.setValueAtTime(2800, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.85, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
        src.connect(bp); bp.connect(g); g.connect(master);
        src.start(now); src.stop(now + 0.035);
        break;
      }

      case 'double-click': {
        [0, 0.085].forEach(off => {
          const t0 = now + off;
          const src = ac.createBufferSource();
          src.buffer = createNoiseBuffer(ac, 0.03);
          const bp = ac.createBiquadFilter();
          bp.type = 'bandpass'; bp.Q.setValueAtTime(3.4, t0); bp.frequency.setValueAtTime(3000, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.8, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.024);
          src.connect(bp); bp.connect(g); g.connect(master);
          src.start(t0); src.stop(t0 + 0.03);
        });
        break;
      }

      case 'whoosh-fast': {
        const dur = 0.17;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, dur);
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.setValueAtTime(2.2, now);
        bp.frequency.setValueAtTime(480, now);
        bp.frequency.exponentialRampToValueAtTime(4200, now + dur * 0.45);
        bp.frequency.exponentialRampToValueAtTime(600, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.85, now + dur * 0.35);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(bp); bp.connect(g); g.connect(master);
        src.start(now); src.stop(now + dur + 0.02);
        break;
      }

      case 'whoosh-deep': {
        const dur = 0.52;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, dur);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(140, now);
        lp.frequency.exponentialRampToValueAtTime(980, now + dur * 0.45);
        lp.frequency.exponentialRampToValueAtTime(160, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.75, now + dur * 0.42);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(lp); lp.connect(g); g.connect(master);
        src.start(now); src.stop(now + dur + 0.02);
        break;
      }

      case 'ding-bright': {
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1760, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.5, now + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + 0.47);
        break;
      }

      case 'correct-chime': {
        [523.25, 659.25, 1046.5].forEach((freq, idx) => {
          const t0 = now + idx * 0.055;
          const osc = ac.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.38, t0 + 0.008);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
          osc.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.26);
        });
        break;
      }

      case 'error-buzz': {
        [190, 155].forEach((freq, idx) => {
          const t0 = now + idx * 0.09;
          const osc = ac.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, t0);
          const lp = ac.createBiquadFilter();
          lp.type = 'lowpass'; lp.frequency.setValueAtTime(650, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.35, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.085);
          osc.connect(lp); lp.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.095);
        });
        break;
      }

      case 'pop-triple': {
        [440, 587, 784].forEach((freq, idx) => {
          const t0 = now + idx * 0.065;
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.45, t0 + 0.045);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.45, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06);
          osc.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.07);
        });
        break;
      }

      case 'finger-snap': {
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, 0.045);
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.setValueAtTime(4.2, now); bp.frequency.setValueAtTime(2100, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.9, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        src.connect(bp); bp.connect(g); g.connect(master);
        src.start(now); src.stop(now + 0.05);
        break;
      }

      case 'clapping-burst': {
        [0, 0.07, 0.14].forEach((off, idx) => {
          const t0 = now + off;
          const src = ac.createBufferSource();
          src.buffer = createNoiseBuffer(ac, 0.055);
          const bp = ac.createBiquadFilter();
          bp.type = 'bandpass'; bp.Q.setValueAtTime(1.5, t0); bp.frequency.setValueAtTime(1500 + idx * 140, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.65, t0);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
          src.connect(bp); bp.connect(g); g.connect(master);
          src.start(t0); src.stop(t0 + 0.06);
        });
        break;
      }

      case 'dramatic-hit': {
        const dur = 0.65;
        const osc = ac.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(110, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + dur);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.setValueAtTime(360, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.75, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(lp); lp.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.02);
        break;
      }

      case 'sub-drop': {
        const dur = 0.7;
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(92, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.9, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.02);
        break;
      }

      case 'slide-whistle-up': {
        const dur = 0.26;
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(1580, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.42, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + dur + 0.02);
        break;
      }

      case 'countdown-beep': {
        const osc = ac.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(980, now);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.42, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(g); g.connect(master);
        osc.start(now); osc.stop(now + 0.13);
        break;
      }

      case 'swipe-up': {
        const dur = 0.22;
        const src = ac.createBufferSource();
        src.buffer = createNoiseBuffer(ac, dur);
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.setValueAtTime(2.0, now);
        bp.frequency.setValueAtTime(350, now);
        bp.frequency.exponentialRampToValueAtTime(2800, now + dur);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.7, now + dur * 0.5);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(bp); bp.connect(g); g.connect(master);
        src.start(now); src.stop(now + dur + 0.02);
        break;
      }

      case 'magic-wand': {
        [1046.5, 1318.5, 1568, 2093, 2637].forEach((freq, idx) => {
          const t0 = now + idx * 0.04;
          const osc = ac.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.32, t0 + 0.008);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
          osc.connect(g); g.connect(master);
          osc.start(t0); osc.stop(t0 + 0.26);
        });
        break;
      }

      /* ===== Impacto moderno: capas + reverb ===== */
      case 'impact-cinematic': {
        const rev = reverbSend(ac, master, 2.2, 2.6, 0.45);
        const sub = pitchDrop(ac, master, now, { from: 110, to: 34, time: 0.7, peak: 0.7, release: 1.3 });
        sub.connect(rev);
        noiseBurst(ac, master, now, { dur: 0.35, type: 'lowpass', f0: 2400, f1: 300, q: 0.7, peak: 0.4 }).connect(rev);
        noiseBurst(ac, master, now, { dur: 0.05, type: 'highpass', f0: 3000, f1: 6000, q: 0.7, peak: 0.5, attack: 0.001 });
        break;
      }
      case 'whoosh-impact': {
        const rev = reverbSend(ac, master, 1.4, 3, 0.3);
        noiseBurst(ac, master, now, { dur: 0.3, type: 'bandpass', f0: 280, f1: 3200, q: 1.6, peak: 0.7, attack: 0.22 }).connect(rev);
        pitchDrop(ac, master, now + 0.24, { from: 95, to: 42, time: 0.3, peak: 0.85, release: 0.7 }).connect(rev);
        noiseBurst(ac, master, now + 0.24, { dur: 0.06, type: 'highpass', f0: 2500, f1: 5000, peak: 0.35, attack: 0.001 });
        break;
      }
      case 'swipe-scroll': {
        // Deslizar de pantalla: aire suave que sube + un tic de "encaje" al final
        noiseBurst(ac, master, now, { dur: 0.2, type: 'highpass', f0: 1400, f1: 5200, q: 0.6, peak: 0.6, attack: 0.07 });
        noiseBurst(ac, master, now, { dur: 0.18, type: 'bandpass', f0: 500, f1: 1400, q: 1.2, peak: 0.45, attack: 0.05 });
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(2100, now + 0.17);
        o.frequency.exponentialRampToValueAtTime(1500, now + 0.2);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, now + 0.17);
        g.gain.exponentialRampToValueAtTime(0.22, now + 0.172);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.21);
        o.connect(g); g.connect(master);
        o.start(now + 0.17); o.stop(now + 0.23);
        break;
      }
      case 'stack-thump': {
        const rev = reverbSend(ac, master, 0.8, 4, 0.2);
        pitchDrop(ac, master, now, { from: 160, to: 58, time: 0.16, peak: 0.9, release: 0.32 }).connect(rev);
        noiseBurst(ac, master, now, { dur: 0.09, type: 'bandpass', f0: 1400, f1: 900, q: 1.1, peak: 0.45, attack: 0.002 });
        break;
      }
      case 'zoom-punch': {
        const rev = reverbSend(ac, master, 1.1, 3.5, 0.28);
        pitchDrop(ac, master, now, { from: 180, to: 44, time: 0.12, peak: 1, release: 0.45 }).connect(rev);
        noiseBurst(ac, master, now, { dur: 0.07, type: 'highpass', f0: 1800, f1: 4200, peak: 0.45, attack: 0.001 }).connect(rev);
        break;
      }
      case 'shake-rumble': {
        pitchDrop(ac, master, now, { type: 'sine', from: 90, to: 32, time: 0.5, peak: 0.85, release: 0.7 });
        for (let k = 0; k < 6; k++) noiseBurst(ac, master, now + k * 0.05, { dur: 0.06, type: 'lowpass', f0: 420, f1: 160, peak: 0.5 - k * 0.06, attack: 0.002 });
        noiseBurst(ac, master, now, { dur: 0.12, type: 'bandpass', f0: 1800, f1: 600, q: 0.8, peak: 0.35 });
        break;
      }
      case 'pixel-bits': {
        [880, 660, 1320, 990, 1760].forEach((f, k) => {
          const t0 = now + k * 0.05;
          const o = ac.createOscillator();
          o.type = 'square';
          o.frequency.setValueAtTime(f, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.045);
          o.connect(g); g.connect(master);
          o.start(t0); o.stop(t0 + 0.05);
        });
        break;
      }
      case 'glitch-stutter': {
        for (let k = 0; k < 7; k++) {
          const t0 = now + k * 0.045;
          const o = ac.createOscillator();
          o.type = 'square';
          o.frequency.setValueAtTime(180 + ((k * 397) % 900), t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.32, t0 + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.035);
          o.connect(g); g.connect(master);
          o.start(t0); o.stop(t0 + 0.04);
          if (k % 2 === 0) noiseBurst(ac, master, t0, { dur: 0.03, type: 'highpass', f0: 3000, f1: 3000, peak: 0.45, attack: 0.001 });
        }
        break;
      }
      case 'shimmer-reveal': {
        const rev = reverbSend(ac, master, 2.4, 2.2, 0.6);
        [1318.5, 1760, 2093, 2637, 3136].forEach((f, k) => {
          const t0 = now + k * 0.045;
          const o = ac.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(f, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.6);
          o.connect(g); g.connect(master); g.connect(rev);
          o.start(t0); o.stop(t0 + 0.65);
        });
        noiseBurst(ac, rev, now, { dur: 0.5, type: 'highpass', f0: 6000, f1: 9000, peak: 0.12, attack: 0.08 });
        break;
      }
      case 'deep-braam': {
        const rev = reverbSend(ac, master, 2.6, 2.4, 0.5);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(260, now);
        lp.frequency.exponentialRampToValueAtTime(1100, now + 0.35);
        lp.frequency.exponentialRampToValueAtTime(300, now + 1.4);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.36, now + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 1.5);
        lp.connect(g); g.connect(master); g.connect(rev);
        [55, 55.6, 82.4].forEach(f => {
          const o = ac.createOscillator();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(f, now);
          o.connect(lp);
          o.start(now); o.stop(now + 1.55);
        });
        pitchDrop(ac, master, now, { from: 70, to: 32, time: 0.8, peak: 0.5, release: 1.3 });
        break;
      }
      case 'riser-snap': {
        noiseBurst(ac, master, now, { dur: 0.42, type: 'bandpass', f0: 400, f1: 6000, q: 2, peak: 0.85, attack: 0.38 });
        const o = ac.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(300, now);
        o.frequency.exponentialRampToValueAtTime(1600, now + 0.4);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.26, now + 0.38);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);
        o.connect(g); g.connect(master);
        o.start(now); o.stop(now + 0.45);
        noiseBurst(ac, master, now + 0.42, { dur: 0.06, type: 'highpass', f0: 2500, f1: 2500, peak: 0.9, attack: 0.001 });
        break;
      }
      case 'data-tick': {
        // Tick ultra limpio y preciso para números, gráficos y checklists (estilo Black Liquidity)
        const o = ac.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(1450, now);
        o.frequency.exponentialRampToValueAtTime(920, now + 0.032);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.24, now + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.038);
        o.connect(g); g.connect(master);
        o.start(now); o.stop(now + 0.045);
        noiseBurst(ac, master, now, { dur: 0.014, type: 'highpass', f0: 3600, f1: 5200, peak: 0.28, attack: 0.001 });
        break;
      }
      case 'stamp-slam': {
        // Golpe metálico seco + sub-grave para sellos ("CUENTA CERRADA", "FALSO")
        const rev = reverbSend(ac, master, 0.9, 3.2, 0.28);
        pitchDrop(ac, master, now, { from: 135, to: 38, time: 0.16, peak: 0.95, release: 0.48 }).connect(rev);
        noiseBurst(ac, master, now, { dur: 0.08, type: 'bandpass', f0: 1100, f1: 420, q: 1.5, peak: 0.72, attack: 0.001 }).connect(rev);
        noiseBurst(ac, master, now, { dur: 0.035, type: 'highpass', f0: 2600, f1: 4800, peak: 0.4, attack: 0.001 });
        break;
      }
      case 'sonar-ping': {
        // Ping profundo con cola suave (ideal storytelling financiero / ballena / liquidez)
        const rev = reverbSend(ac, master, 2.2, 2.4, 0.55);
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(523.25, now);
        o.frequency.exponentialRampToValueAtTime(518, now + 0.65);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.28, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0006, now + 0.9);
        o.connect(g); g.connect(master); g.connect(rev);
        o.start(now); o.stop(now + 0.95);
        break;
      }
      case 'soft-whoosh-dark': {
        // Aire grave y sedoso para transiciones elegantes sin tapar la voz
        noiseBurst(ac, master, now, { dur: 0.26, type: 'lowpass', f0: 950, f1: 220, q: 0.9, peak: 0.55, attack: 0.08 });
        noiseBurst(ac, master, now + 0.03, { dur: 0.2, type: 'bandpass', f0: 420, f1: 1100, q: 1.1, peak: 0.28, attack: 0.07 });
        break;
      }
      case 'riser-hit-dark': {
        // Riser breve ascendente que remata en sub-impacto sobrio
        const rev = reverbSend(ac, master, 1.3, 2.8, 0.32);
        noiseBurst(ac, master, now, { dur: 0.36, type: 'bandpass', f0: 260, f1: 2600, q: 1.8, peak: 0.58, attack: 0.3 });
        pitchDrop(ac, master, now + 0.34, { from: 110, to: 36, time: 0.22, peak: 0.92, release: 0.6 }).connect(rev);
        break;
      }
      case 'check-crystal': {
        // Dos notas limpias ascendentes para reforzar una regla cumplida o acierto
        const rev = reverbSend(ac, master, 1.0, 2.6, 0.28);
        [784, 1046.5].forEach((f, idx) => {
          const t0 = now + idx * 0.075;
          const o = ac.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(f, t0);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.28);
          o.connect(g); g.connect(master); g.connect(rev);
          o.start(t0); o.stop(t0 + 0.32);
        });
        break;
      }

      default:
        break;
    }
  }

  let standaloneCtx = null;
  function preview(sfxId, transitionId = 'crossfade', volume = 0.75) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!standaloneCtx) standaloneCtx = new AudioCtx();
    if (standaloneCtx.state === 'suspended') {
      standaloneCtx.resume().catch(() => {});
    }
    playOnContext(standaloneCtx, standaloneCtx.destination, sfxId, transitionId, volume);
  }

  window.ReelSFX = Object.freeze({
    presets,
    textPresets,
    presetById: Object.fromEntries(presets.map(p => [p.id, p])),
    resolveSfxId,
    playOnContext,
    preview
  });
})();
