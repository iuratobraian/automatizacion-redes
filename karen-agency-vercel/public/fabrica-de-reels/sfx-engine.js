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
    { id: 'pop', label: 'Pop suave moderno' },
    { id: 'shutter', label: 'Flash / Disparo cámara' },
    { id: 'glitch', label: 'Glitch digital RGB' },
    { id: 'riser', label: 'Impacto / Golpe suave' },
    { id: 'chime', label: 'Destello editorial' },
    { id: 'vinyl-cut', label: 'Corte vinilo / Tape' },
    { id: 'none', label: 'Sin sonido de corte' }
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
    presetById: Object.fromEntries(presets.map(p => [p.id, p])),
    resolveSfxId,
    playOnContext,
    preview
  });
})();
