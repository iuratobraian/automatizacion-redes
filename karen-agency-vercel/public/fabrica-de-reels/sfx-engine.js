/* Motor de sonidos de transición (SFX) procedurales con Web Audio API.
 * 100% local y sin archivos externos: funciona tanto en vista previa en vivo
 * como grabado en la pista de audio del archivo WebM exportado.
 */
(() => {
  'use strict';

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
    { id: 'whoosh-fast', label: 'Whoosh ultra rápido' },
    { id: 'bass-drop', label: 'Bass Drop titular' },
    { id: 'dramatic-hit', label: 'Golpe dramático (Braam)' }
  ];

  const transitionToSfx = {
    'crossfade': 'whoosh',
    'slide-left': 'swoosh',
    'slide-right': 'swoosh',
    'slide-up': 'swoosh',
    'zoom-in': 'riser',
    'zoom-out': 'whoosh',
    'whip-pan': 'swoosh',
    'flash-white': 'shutter',
    'fade-black': 'whoosh',
    'wipe-diagonal': 'swoosh',
    'circle-reveal': 'pop',
    'glitch-cut': 'glitch',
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
