/* Sonidos de React Bits Sound Lab (https://reactbits.dev/tools/sound-lab).
 * Licencia: MIT + Commons Clause, © David Haz. Se pueden usar dentro de la app y en los videos que hace
 * (incluso comerciales); no se pueden vender ni repartir sueltos como pack de sonidos.
 * Archivo GENERADO: no editar a mano.
 */
(() => {
  'use strict';




const TAU = Math.PI * 2;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const db = value => Math.pow(10, value / 20);

const random = seed => {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 1831565813) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const filterType = type => (type === 'highpass' || type === 'bandpass' ? type : 'lowpass');

const normalizeTune = (tune = {}) => ({
  pitch: clamp(tune.pitch ?? 0, -24, 24),
  tone: clamp(tune.tone ?? 0, -1, 1),
  length: clamp(tune.length ?? 1, 0.25, 4),
  space: clamp(tune.space ?? 0, -1, 1),
  punch: clamp(tune.punch ?? 0, -1, 1),
  volume: clamp(tune.volume ?? 0, -48, 12),
  variation: clamp(tune.variation ?? 0, 0, 1),
  reverb: tune.reverb
    ? {
        mix: clamp(tune.reverb.mix ?? 0.25, 0, 1),
        decay: clamp(tune.reverb.decay ?? 1.4, 0.1, 12),
        tone: clamp(tune.reverb.tone ?? 0, -1, 1)
      }
    : null,
  echo: tune.echo
    ? {
        time: clamp(tune.echo.time ?? 0.24, 0.01, 2),
        feedback: clamp(tune.echo.feedback ?? 0.35, 0, 0.95),
        mix: clamp(tune.echo.mix ?? 0.25, 0, 1),
        tone: clamp(tune.echo.tone ?? 0, -1, 1),
        pingPong: Boolean(tune.echo.pingPong)
      }
    : null,
  filter: tune.filter
    ? {
        type: filterType(tune.filter.type),
        cutoff: clamp(tune.filter.cutoff ?? 1e3, 20, 2e4),
        resonance: clamp(tune.filter.resonance ?? 0.4, 0, 1),
        sweep: clamp(tune.filter.sweep ?? 0, -1, 1)
      }
    : null,
  chorus: tune.chorus
    ? {
        mix: clamp(tune.chorus.mix ?? 0.5, 0, 1),
        rate: clamp(tune.chorus.rate ?? 0.9, 0.05, 8),
        depth: clamp(tune.chorus.depth ?? 0.5, 0, 1)
      }
    : null,
  lofi: tune.lofi
    ? {
        bits: clamp(Math.round(tune.lofi.bits ?? 5), 2, 16),
        rate: clamp(tune.lofi.rate ?? 6e3, 500, 48e3),
        mix: clamp(tune.lofi.mix ?? 0.7, 0, 1)
      }
    : null
});

const rampShape = (ramp, scaleTime, log) => {
  if (typeof ramp === 'number') return () => ramp;
  if ('points' in ramp) {
    const points = ramp.points.map(([time, value]) => [time * scaleTime, value]);
    return time => {
      if (time <= points[0][0]) return points[0][1];
      for (let i = 1; i < points.length; i += 1) {
        const [t1, v1] = points[i];
        if (time <= t1) {
          const [t0, v0] = points[i - 1];
          const y = t1 > t0 ? (time - t0) / (t1 - t0) : 1;
          const s = y * y * (3 - 2 * y);
          return log && v0 > 0 && v1 > 0 ? v0 * Math.pow(v1 / v0, s) : v0 + (v1 - v0) * s;
        }
      }
      return points[points.length - 1][1];
    };
  }
  const delay = (ramp.delay ?? 0) * scaleTime;
  const span = Math.max(1e-4, (ramp.time ?? 0.1) * scaleTime);
  const curve = ramp.curve ?? 2;
  return time => {
    const y = clamp((time - delay) / span, 0, 1);
    const e = curve >= 1 ? 1 - Math.pow(1 - y, curve) : Math.pow(y, 1 / curve);
    return log && ramp.from > 0 && ramp.to > 0
      ? ramp.from * Math.pow(ramp.to / ramp.from, e)
      : ramp.from + (ramp.to - ramp.from) * e;
  };
};

const envelopeLength = (env, stretch) =>
  ((env.attack ?? 2e-3) + (env.hold ?? 0) + (env.decay ?? 0.2) + ((env.sustain ?? 0) > 0 ? (env.release ?? 0.1) : 0)) *
  stretch;

const envelopeShape = (env, stretch, decayScale = 1) => {
  const attack = Math.max(4e-4, (env.attack ?? 2e-3) * stretch);
  const hold = (env.hold ?? 0) * stretch;
  const decay = Math.max(2e-3, (env.decay ?? 0.2) * stretch * decayScale);
  const sustain = clamp(env.sustain ?? 0, 0, 1);
  const release = Math.max(2e-3, (env.release ?? 0.1) * stretch);
  const k = env.curve ?? 5;
  const rise = env.rise;
  const fall = y => (Math.exp(-k * y) - Math.exp(-k)) / (1 - Math.exp(-k));
  return time => {
    if (time <= 0) return 0;
    if (time < attack) {
      const y = time / attack;
      return rise ? Math.pow(y, rise) : Math.sin((y * Math.PI) / 2);
    }
    let t = time - attack;
    if (t < hold) return 1;
    t -= hold;
    if (t < decay) return sustain + (1 - sustain) * fall(t / decay);
    if (sustain <= 0) return 0;
    t -= decay;
    if (t < release) return sustain * fall(t / release);
    return 0;
  };
};

const applyCurve = (param, shape, start, length, rate, map = v => v) => {
  const steps = clamp(Math.ceil(length * rate), 2, 4096);
  const values = new Float32Array(steps);
  for (let i = 0; i < steps; i += 1) values[i] = map(shape((i / (steps - 1)) * length));
  param.value = values[0];
  param.setValueCurveAtTime(values, start, length);
};

const noiseBuffer = (context, color, length, seed) => {
  const frames = Math.max(1, Math.ceil(length * context.sampleRate));
  const buffer = context.createBuffer(1, frames, context.sampleRate);
  const data = buffer.getChannelData(0);
  const next = random(seed);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let brown = 0;
  const density = 45 / context.sampleRate;
  for (let i = 0; i < frames; i += 1) {
    const white = next() * 2 - 1;
    if (color === 'crackle') {
      data[i] = next() < density ? white * (0.4 + next() * 0.6) : 0;
    } else if (color === 'pink') {
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    } else if (color === 'brown') {
      brown = (brown + 0.02 * white) / 1.02;
      data[i] = brown * 3.5;
    } else {
      data[i] = white;
    }
  }
  return buffer;
};

const impulses = /* @__PURE__ */ new Map();

const impulse = (context, decay, predelay, damp, seed) => {
  const rate = context.sampleRate;
  const key = `${rate}:${decay}:${predelay}:${damp}:${seed}`;
  const known = impulses.get(key);
  if (known) {
    impulses.delete(key);
    impulses.set(key, known);
    return known;
  }
  const length = Math.ceil((decay * 1.15 + predelay) * rate);
  const buffer = context.createBuffer(2, length, rate);
  const taps = [71e-4, 0.0113, 0.0167, 0.0229, 0.0311, 0.0373];
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    const next = random(seed * 31 + channel * 977 + 17);
    let low = 0;
    let energy = 0;
    for (let i = 0; i < length; i += 1) {
      const time = i / rate - predelay;
      if (time < 0) continue;
      const cutoff = damp * Math.pow(0.18, time / decay) + 300;
      const a = 1 - Math.exp((-TAU * cutoff) / rate);
      low += a * (next() * 2 - 1 - low);
      const swell = Math.min(1, time / 4e-3);
      const value = low * Math.exp((-6.9 * time) / decay) * swell;
      data[i] = value;
      energy += value * value;
    }
    taps.forEach((tap, index) => {
      const at = Math.round((predelay + tap * (channel ? 1.13 : 1)) * rate);
      if (at < length) data[at] += (0.5 - index * 0.06) * Math.sqrt(energy / length) * 3;
    });
    let total = 0;
    for (let i = 0; i < length; i += 1) total += data[i] * data[i];
    const scale = 1 / Math.sqrt(Math.max(total, 1e-12));
    for (let i = 0; i < length; i += 1) data[i] *= scale;
  }
  impulses.set(key, buffer);
  if (impulses.size > 8) impulses.delete(impulses.keys().next().value);
  return buffer;
};

const shaper = amount => {
  const curve = new Float32Array(2048);
  const drive = 1 + amount * 6;
  const norm = Math.tanh(drive);
  for (let i = 0; i < curve.length; i += 1) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
};

const filters = layer => (layer.filter ? (Array.isArray(layer.filter) ? layer.filter : [layer.filter]) : []);

const decodePcm = data => {
  const bytes = atob(data);
  const pcm = new Float32Array(bytes.length >> 1);
  for (let i = 0; i < pcm.length; i += 1) {
    const value = bytes.charCodeAt(i * 2) | (bytes.charCodeAt(i * 2 + 1) << 8);
    pcm[i] = (value >= 32768 ? value - 65536 : value) / 32768;
  }
  return pcm;
};

const variantsOf = recipe =>
  recipe.layers.reduce(
    (count, layer) =>
      layer.type === 'sample' ? Math.max(count, (layer.data ?? recipe.samples?.data ?? []).length) : count,
    1
  );

const buildLayer = (context, layer, index, destination, recipe, tune, end, variant) => {
  const rate = context.sampleRate;
  const stretch = tune.length;
  const ratio = Math.pow(2, tune.pitch / 12);
  const start = (layer.at ?? 0) * stretch;
  const env = layer.env ?? { attack: 2e-3, decay: 0.2 };
  const sample = layer.type === 'sample' ? layer : null;
  const bank = sample?.data ? { rate: sample.rate ?? 48e3, data: sample.data } : sample ? recipe.samples : void 0;
  const pcm =
    sample && bank?.data.length ? decodePcm(bank.data[(variant + (sample.offset ?? 0)) % bank.data.length]) : null;
  const speed = sample ? ratio * Math.pow(2, (sample.pitch ?? 0) / 12) : ratio;
  const natural = pcm && bank ? pcm.length / bank.rate / speed : 0;
  const span = Math.min((pcm && !layer.env ? natural : envelopeLength(env, stretch)) + 0.01, end - start);
  if (span <= 0) return;
  const nyquist = rate / 2 - 100;
  let gain = db(layer.gain ?? 0);
  if (layer.punch) gain *= db(tune.punch * 6);
  const output = context.createGain();
  output.gain.value = gain;
  let tail = output;
  if (layer.tremolo) {
    const depth = clamp(layer.tremolo.depth, 0, 1);
    const wobble = context.createGain();
    wobble.gain.value = 1 - depth / 2;
    const lfo = context.createOscillator();
    lfo.frequency.value = layer.tremolo.rate;
    const swing = context.createGain();
    swing.gain.value = depth / 2;
    lfo.connect(swing);
    swing.connect(wobble.gain);
    lfo.start(start);
    lfo.stop(start + span);
    output.connect(wobble);
    tail = wobble;
  }
  filters(layer).forEach(spec => {
    const node = context.createBiquadFilter();
    node.type = spec.type;
    if (spec.gain !== void 0) node.gain.value = spec.gain;
    const freqShape2 = rampShape(spec.freq, stretch, true);
    applyCurve(node.frequency, freqShape2, start, span, 400, value => clamp(value * ratio, 10, nyquist));
    if (spec.q !== void 0) applyCurve(node.Q, rampShape(spec.q, stretch, false), start, span, 200);
    tail.connect(node);
    tail = node;
  });
  if (layer.pan !== void 0) {
    const panner = context.createStereoPanner();
    applyCurve(panner.pan, rampShape(layer.pan, stretch, false), start, span, 200, value => clamp(value, -1, 1));
    tail.connect(panner);
    tail = panner;
  }
  tail.connect(destination);
  const seed = (recipe.seed ?? 1) * 7919 + index * 104729;
  if (layer.type === 'sample') {
    if (!pcm || !bank) return;
    const buffer = context.createBuffer(1, pcm.length, bank.rate);
    buffer.copyToChannel(pcm, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    if (layer.env) {
      const amp = context.createGain();
      applyCurve(amp.gain, envelopeShape(env, stretch), start, span, 600);
      source.connect(amp);
      amp.connect(output);
    } else {
      source.connect(output);
    }
    source.start(start);
    return;
  }
  if (layer.type === 'noise') {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer(context, layer.color ?? 'white', span + 0.05, seed);
    const amp = context.createGain();
    applyCurve(amp.gain, envelopeShape(env, stretch), start, span, 600);
    source.connect(amp);
    amp.connect(output);
    source.start(start);
    source.stop(start + span);
    return;
  }
  const freqShape = rampShape(layer.freq, stretch, true);
  const partials = layer.partials
    ? layer.partials.map(([partialRatio, partialGain, decay]) => [partialRatio, partialGain, decay ?? 1])
    : [[1, 1, 1]];
  const voices = Math.max(1, Math.round(layer.voices ?? 1));
  const spread = layer.detune ?? 0;
  partials.forEach(([partialRatio, partialGain, decayScale], partialIndex) => {
    const amp = context.createGain();
    applyCurve(amp.gain, envelopeShape(env, stretch, decayScale), start, span, 600, value => value * partialGain);
    amp.connect(output);
    for (let voice = 0; voice < voices; voice += 1) {
      const osc = context.createOscillator();
      if (layer.harmonics && !layer.partials) {
        const real = new Float32Array(layer.harmonics.length + 1);
        const imag = new Float32Array(layer.harmonics.length + 1);
        layer.harmonics.forEach((value, harmonic) => {
          imag[harmonic + 1] = value;
        });
        osc.setPeriodicWave(context.createPeriodicWave(real, imag));
      } else {
        osc.type = layer.wave ?? 'sine';
      }
      const offset = voices > 1 ? (voice / (voices - 1) - 0.5) * 2 * spread : 0;
      applyCurve(osc.frequency, freqShape, start, span, 400, value => clamp(value * ratio * partialRatio, 1, nyquist));
      osc.detune.value = offset;
      if (layer.vibrato) {
        const lfo = context.createOscillator();
        const depth = context.createGain();
        lfo.frequency.value = layer.vibrato.rate;
        depth.gain.value = layer.vibrato.depth;
        lfo.connect(depth);
        depth.connect(osc.detune);
        lfo.start(start);
        lfo.stop(start + span);
      }
      if (layer.fm && partialIndex === 0) {
        const fm = layer.fm;
        const mod = context.createOscillator();
        const depth = context.createGain();
        applyCurve(mod.frequency, freqShape, start, span, 400, value => clamp(value * ratio * fm.ratio, 1, nyquist));
        const indexShape = rampShape(fm.index, stretch, false);
        applyCurve(depth.gain, time => indexShape(time) * freqShape(time) * ratio * fm.ratio, start, span, 400);
        mod.connect(depth);
        depth.connect(osc.frequency);
        mod.start(start);
        mod.stop(start + span);
      }
      let target = amp;
      if (voices > 1) {
        const voiceGain = context.createGain();
        voiceGain.gain.value = 1 / Math.sqrt(voices);
        const pan = context.createStereoPanner();
        pan.pan.value = clamp((voice / (voices - 1) - 0.5) * 2 * (recipe.width ?? 0.6), -1, 1);
        voiceGain.connect(pan);
        pan.connect(amp);
        target = voiceGain;
      }
      osc.connect(target);
      osc.start(start);
      osc.stop(start + span);
    }
  });
};

const loudness = (channels, rate) => {
  const window2 = Math.max(1, Math.round(rate * 0.05));
  let best = 0;
  const length = channels[0].length;
  for (let start = 0; start < length; start += Math.round(window2 / 2)) {
    let sum = 0;
    const stop = Math.min(length, start + window2);
    for (let i = start; i < stop; i += 1) {
      for (const data of channels) sum += data[i] * data[i];
    }
    best = Math.max(best, sum / ((stop - start) * channels.length));
  }
  return Math.sqrt(best);
};

const finish = (buffer, recipe, tune) => {
  const rate = buffer.sampleRate;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
  if (recipe.stutter) {
    const next = random((recipe.seed ?? 1) * 131 + 7);
    const slice = Math.max(32, Math.round(recipe.stutter.slice * tune.length * rate));
    const copies = channels.map(data => data.slice());
    for (let start = 0; start < copies[0].length; start += slice) {
      const roll = next();
      const repeat = roll < recipe.stutter.chance;
      const gate = roll > 1 - recipe.stutter.chance * 0.35;
      const from = repeat ? Math.max(0, start - slice) : start;
      channels.forEach((data, channel) => {
        for (let i = 0; i < slice && start + i < data.length; i += 1) {
          const edge = Math.min(1, i / 48, (slice - i) / 48);
          data[start + i] = gate ? 0 : copies[channel][from + i] * edge;
        }
      });
    }
  }
  if (recipe.crush) {
    const levels = Math.pow(2, Math.round(16 - recipe.crush * 12));
    const hold = Math.max(1, Math.round(1 + recipe.crush * 10));
    channels.forEach(data => {
      let held = 0;
      for (let i = 0; i < data.length; i += 1) {
        if (i % hold === 0) held = Math.round(data[i] * levels) / levels;
        data[i] = data[i] * (1 - recipe.crush) + held * recipe.crush;
      }
    });
  }
  if (recipe.reverse) channels.forEach(data => data.reverse());
  const floor = db(-70);
  let first = channels[0].length;
  channels.forEach(data => {
    for (let i = 0; i < first; i += 1) {
      if (Math.abs(data[i]) > floor) {
        first = i;
        break;
      }
    }
  });
  const lead = Math.max(0, first - Math.round(rate * 2e-3));
  if (lead > 0) {
    channels.forEach(data => {
      data.copyWithin(0, lead);
      data.fill(0, data.length - lead);
    });
  }
  let last = 0;
  channels.forEach(data => {
    for (let i = data.length - 1; i > last; i -= 1) {
      if (Math.abs(data[i]) > floor) {
        last = i;
        break;
      }
    }
  });
  const length = Math.min(buffer.length, last + Math.round(rate * 0.02));
  const fadeOut = Math.min(Math.round(rate * 0.02), length);
  const fadeIn = Math.round(rate * 6e-4);
  let mean = 0;
  channels.forEach(data => {
    for (let i = 0; i < length; i += 1) mean += data[i];
  });
  mean /= length * channels.length;
  const level = loudness(channels, rate);
  const target = db(recipe.loudness ?? -16);
  let gain = level > 1e-6 ? target / level : 1;
  let peak = 0;
  channels.forEach(data => {
    for (let i = 0; i < length; i += 1) peak = Math.max(peak, Math.abs(data[i] - mean));
  });
  if (peak * gain > db(-1)) gain = db(-1) / peak;
  gain *= db(tune.volume) * db(recipe.gain ?? 0);
  channels.forEach(data => {
    for (let i = 0; i < data.length; i += 1) {
      if (i >= length) {
        data[i] = 0;
        continue;
      }
      let value = (data[i] - mean) * gain;
      if (i < fadeIn) value *= Math.sin(((i / fadeIn) * Math.PI) / 2);
      const remaining = length - i;
      if (remaining < fadeOut) value *= 0.5 - 0.5 * Math.cos((remaining / fadeOut) * Math.PI);
      data[i] = Math.abs(value) > 0.999 ? Math.sign(value) * 0.999 : value;
    }
  });
  return { buffer, length };
};

const trimmed = (source, length) => {
  if (length >= source.length) return source;
  const buffer = new AudioBuffer({ length, numberOfChannels: source.numberOfChannels, sampleRate: source.sampleRate });
  for (let channel = 0; channel < source.numberOfChannels; channel += 1) {
    buffer.copyToChannel(source.getChannelData(channel).subarray(0, length), channel);
  }
  return buffer;
};

const channelsOf = buffer =>
  Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));

const peakOf = channels => {
  let peak = 0;
  channels.forEach(data => {
    for (let i = 0; i < data.length; i += 1) peak = Math.max(peak, Math.abs(data[i]));
  });
  return peak;
};

const balance = mix => [Math.cos((mix * Math.PI) / 2), Math.sin((mix * Math.PI) / 2)];

const predelayOf = decay => clamp(4e-3 + decay * 6e-3, 4e-3, 0.03);

const addEcho = (context, input, echo) => {
  const [dryLevel, wetLevel] = balance(echo.mix);
  const output = context.createGain();
  const dry = context.createGain();
  dry.gain.value = dryLevel;
  input.connect(dry);
  dry.connect(output);
  const wet = context.createGain();
  wet.gain.value = wetLevel;
  wet.connect(output);
  const send = context.createGain();
  if (echo.pingPong) {
    send.channelCount = 1;
    send.channelCountMode = 'explicit';
  }
  input.connect(send);
  const nyquist = context.sampleRate / 2 - 200;
  const taps = (echo.pingPong ? [-0.7, 0.7] : [0]).map(side => {
    const delay = context.createDelay(2.5);
    delay.delayTime.value = echo.time;
    const damp = context.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = Math.min(nyquist, 4200 * Math.pow(2, echo.tone * 1.6));
    damp.Q.value = 0.5;
    const thin = context.createBiquadFilter();
    thin.type = 'highpass';
    thin.frequency.value = 140;
    thin.Q.value = 0.5;
    const pan = context.createStereoPanner();
    pan.pan.value = side;
    delay.connect(damp);
    damp.connect(thin);
    thin.connect(pan);
    pan.connect(wet);
    return { delay, thin };
  });
  taps.forEach((tap, index) => {
    const feedback = context.createGain();
    feedback.gain.value = echo.feedback;
    tap.thin.connect(feedback);
    feedback.connect(taps[(index + 1) % taps.length].delay);
  });
  send.connect(taps[0].delay);
  return output;
};

const addReverb = (context, input, reverb, seed) => {
  const [dryLevel, wetLevel] = balance(reverb.mix);
  const output = context.createGain();
  const dry = context.createGain();
  dry.gain.value = dryLevel;
  input.connect(dry);
  dry.connect(output);
  const thin = context.createBiquadFilter();
  thin.type = 'highpass';
  thin.frequency.value = 160;
  thin.Q.value = 0.5;
  const convolver = context.createConvolver();
  convolver.normalize = false;
  const damp = Math.min(context.sampleRate / 2 - 500, 6500 * Math.pow(2, reverb.tone * 1.4));
  convolver.buffer = impulse(context, reverb.decay, predelayOf(reverb.decay), damp, seed + 101);
  const wet = context.createGain();
  wet.gain.value = wetLevel;
  input.connect(thin);
  thin.connect(convolver);
  convolver.connect(wet);
  wet.connect(output);
  return output;
};

const addFilter = (context, input, filter, span) => {
  const node = context.createBiquadFilter();
  const nyquist = context.sampleRate / 2 - 200;
  const from = clamp(filter.cutoff, 20, nyquist);
  node.type = filter.type;
  node.Q.value = 0.5 * Math.pow(16, filter.resonance);
  node.frequency.setValueAtTime(from, 0);
  if (filter.sweep !== 0) {
    const to = clamp(filter.cutoff * Math.pow(2, filter.sweep * 4), 20, nyquist);
    node.frequency.exponentialRampToValueAtTime(to, Math.max(0.05, span));
  }
  input.connect(node);
  return node;
};

const sine = (context, phase) =>
  context.createPeriodicWave(new Float32Array([0, Math.sin(phase)]), new Float32Array([0, Math.cos(phase)]));

const addChorus = (context, input, chorus) => {
  const [dryLevel, wetLevel] = balance(chorus.mix);
  const output = context.createGain();
  const dry = context.createGain();
  dry.gain.value = dryLevel;
  input.connect(dry);
  dry.connect(output);
  const wet = context.createGain();
  wet.gain.value = wetLevel;
  wet.connect(output);
  [-0.75, 0.75].forEach((side, index) => {
    const delay = context.createDelay(0.1);
    delay.delayTime.value = 0.014 + index * 5e-3;
    const lfo = context.createOscillator();
    lfo.setPeriodicWave(sine(context, (index * Math.PI) / 2));
    lfo.frequency.value = chorus.rate * (1 + index * 0.13);
    const depth = context.createGain();
    depth.gain.value = 3e-4 + chorus.depth * 27e-4;
    lfo.connect(depth);
    depth.connect(delay.delayTime);
    lfo.start();
    const pan = context.createStereoPanner();
    pan.pan.value = side;
    input.connect(delay);
    delay.connect(pan);
    pan.connect(wet);
  });
  return output;
};

const crunch = (source, lofi) => {
  const rate = source.sampleRate;
  const hold = Math.max(1, rate / lofi.rate);
  const steps = Math.pow(2, lofi.bits - 1);
  const squash = Math.log(256);
  const smooth = 1 - Math.exp((-TAU * Math.min(rate * 0.45, lofi.rate * 0.45)) / rate);
  const [dryLevel, wetLevel] = balance(lofi.mix);
  const buffer = new AudioBuffer({
    length: source.length,
    numberOfChannels: source.numberOfChannels,
    sampleRate: rate
  });
  for (let channel = 0; channel < source.numberOfChannels; channel += 1) {
    const input = source.getChannelData(channel);
    const output = buffer.getChannelData(channel);
    let held = 0;
    let phase = hold;
    let low = 0;
    for (let i = 0; i < input.length; i += 1) {
      phase += 1;
      if (phase >= hold) {
        phase -= hold;
        const level = Math.round((Math.log(1 + 255 * Math.abs(input[i])) / squash) * steps) / steps;
        held = (Math.sign(input[i]) * (Math.pow(256, level) - 1)) / 255;
      }
      low += smooth * (held - low);
      output[i] = input[i] * dryLevel + low * wetLevel;
    }
  }
  return buffer;
};

const settle = (buffer, reference) => {
  const rate = buffer.sampleRate;
  const channels = channelsOf(buffer);
  const source = channelsOf(reference);
  const level = loudness(channels, rate);
  let gain = level > 1e-9 ? loudness(source, rate) / level : 1;
  const ceiling = Math.max(peakOf(source), db(-1));
  const peak = peakOf(channels);
  if (peak * gain > ceiling) gain = ceiling / peak;
  const floor = db(-70);
  let last = 0;
  channels.forEach(data => {
    for (let i = data.length - 1; i > last; i -= 1) {
      if (Math.abs(data[i] * gain) > floor) {
        last = i;
        break;
      }
    }
  });
  const length = Math.min(buffer.length, last + Math.round(rate * 0.02));
  const fade = Math.min(Math.round(rate * 0.02), length);
  channels.forEach(data => {
    for (let i = 0; i < length; i += 1) {
      let value = data[i] * gain;
      const remaining = length - i;
      if (remaining < fade) value *= 0.5 - 0.5 * Math.cos((remaining / fade) * Math.PI);
      data[i] = Math.abs(value) > 0.999 ? Math.sign(value) * 0.999 : value;
    }
  });
  return trimmed(buffer, length);
};

const applyEffects = async (dry, settings, seed) => {
  const echo = settings.echo && settings.echo.mix > 0 ? settings.echo : null;
  const reverb = settings.reverb && settings.reverb.mix > 0 ? settings.reverb : null;
  const chorus = settings.chorus && settings.chorus.mix > 0 ? settings.chorus : null;
  const lofi = settings.lofi && settings.lofi.mix > 0 ? settings.lofi : null;
  const filter = settings.filter;
  if (!echo && !reverb && !chorus && !lofi && !filter) return dry;
  const rate = dry.sampleRate;
  const echoTail = echo ? echo.time * (1 + Math.log(1e-3) / Math.log(Math.max(0.05, echo.feedback))) : 0;
  const reverbTail = reverb ? reverb.decay * 1.15 + predelayOf(reverb.decay) : 0;
  const total = dry.duration + Math.min(12, echoTail) + reverbTail + (chorus ? 0.03 : 0) + 0.05;
  const context = new OfflineAudioContext(dry.numberOfChannels, Math.ceil(total * rate), rate);
  const source = context.createBufferSource();
  source.buffer = lofi ? crunch(dry, lofi) : dry;
  let chain = source;
  if (filter) chain = addFilter(context, chain, filter, dry.duration);
  if (chorus) chain = addChorus(context, chain, chorus);
  if (echo) chain = addEcho(context, chain, echo);
  if (reverb) chain = addReverb(context, chain, reverb, seed);
  chain.connect(context.destination);
  source.start();
  return settle(await context.startRendering(), dry);
};

async function renderSound(recipe, tune = {}, options = {}) {
  const t = normalizeTune(tune);
  const rate = options.sampleRate ?? 48e3;
  const channelCount = options.channels ?? 2;
  const reverb = recipe.reverb;
  const spaceMix = reverb ? clamp(reverb.mix * (t.space < 0 ? 1 + t.space : 1 + t.space * 1.6), 0, 0.9) : 0;
  const spaceDecay = reverb ? reverb.decay * (1 + Math.max(0, t.space) * 0.8) : 0;
  const echoTail = recipe.echo
    ? (recipe.echo.time * Math.log(1e-3)) / Math.log(Math.max(0.05, recipe.echo.feedback))
    : 0;
  const body = recipe.duration * t.length;
  const end = body + (spaceMix > 0 ? spaceDecay * 1.1 + (reverb?.predelay ?? 0) : 0) + echoTail + 0.05;
  const context = new OfflineAudioContext(channelCount, Math.ceil(end * rate), rate);
  const bus = context.createGain();
  const variant = Math.max(0, Math.floor(options.variant ?? 0));
  recipe.layers.forEach((layer, index) => buildLayer(context, layer, index, bus, recipe, t, body, variant));
  const highpass = context.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = recipe.highpass ?? 24;
  highpass.Q.value = 0.6;
  const lowpass = context.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = clamp((recipe.lowpass ?? 16e3) * (1 + t.tone * 0.35), 400, rate / 2 - 200);
  lowpass.Q.value = 0.5;
  const low = context.createBiquadFilter();
  low.type = 'lowshelf';
  low.frequency.value = 280;
  low.gain.value = -t.tone * 4;
  const high = context.createBiquadFilter();
  high.type = 'highshelf';
  high.frequency.value = 3600;
  high.gain.value = t.tone * 7;
  bus.connect(highpass);
  highpass.connect(low);
  low.connect(high);
  high.connect(lowpass);
  let chain = lowpass;
  const drive = clamp((recipe.drive ?? 0) + Math.max(0, t.punch) * 0.25, 0, 1);
  if (drive > 0) {
    const headroom = context.createGain();
    headroom.gain.value = 0.5;
    const shape = context.createWaveShaper();
    shape.curve = shaper(drive);
    shape.oversample = '4x';
    chain.connect(headroom);
    headroom.connect(shape);
    chain = shape;
  }
  const mix = context.createGain();
  chain.connect(mix);
  if (reverb && spaceMix > 0) {
    const convolver = context.createConvolver();
    convolver.normalize = false;
    convolver.buffer = impulse(context, spaceDecay, reverb.predelay ?? 0.01, reverb.damp ?? 6500, recipe.seed ?? 1);
    const wet = context.createGain();
    wet.gain.value = spaceMix * 2.2;
    if (reverb.lowcut) {
      const lowcut = context.createBiquadFilter();
      lowcut.type = 'highpass';
      lowcut.frequency.value = reverb.lowcut;
      lowcut.Q.value = 0.5;
      chain.connect(lowcut);
      lowcut.connect(convolver);
    } else {
      chain.connect(convolver);
    }
    convolver.connect(wet);
    wet.connect(mix);
  }
  if (recipe.echo) {
    const delay = context.createDelay(4);
    delay.delayTime.value = recipe.echo.time * t.length;
    const feedback = context.createGain();
    feedback.gain.value = clamp(recipe.echo.feedback, 0, 0.92);
    const damp = context.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = recipe.echo.damp ?? 4200;
    const wet = context.createGain();
    wet.gain.value = recipe.echo.mix;
    chain.connect(delay);
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    damp.connect(wet);
    wet.connect(mix);
  }
  mix.connect(context.destination);
  const rendered = await context.startRendering();
  const { buffer, length } = finish(rendered, recipe, t);
  return applyEffects(trimmed(buffer, length), t, recipe.seed ?? 1);
}

let sharedContext = null;

let masterVolume = 1;

let muted = false;

const cache = /* @__PURE__ */ new Map();

const ids = /* @__PURE__ */ new WeakMap();

const lastVariant = /* @__PURE__ */ new WeakMap();

let nextId = 1;

const recipeId = recipe => {
  let id = ids.get(recipe);
  if (!id) {
    id = nextId;
    nextId += 1;
    ids.set(recipe, id);
  }
  return id;
};

const audio = () => {
  if (!sharedContext) {
    const Context = window.AudioContext || window.webkitAudioContext;
    sharedContext = new Context({ latencyHint: 'interactive' });
  }
  return sharedContext;
};

const pickVariant = recipe => {
  const count = variantsOf(recipe);
  if (count < 2) return 0;
  const last = lastVariant.get(recipe) ?? -1;
  let next = Math.floor(Math.random() * (last < 0 ? count : count - 1));
  if (last >= 0 && next >= last) next += 1;
  lastVariant.set(recipe, next);
  return next;
};

const bufferFor = (recipe, tune, rate, variant = 0) => {
  const shape = {
    pitch: tune.pitch,
    tone: tune.tone,
    length: tune.length,
    space: tune.space,
    punch: tune.punch,
    reverb: tune.reverb,
    echo: tune.echo,
    filter: tune.filter,
    chorus: tune.chorus,
    lofi: tune.lofi
  };
  const key = `${recipeId(recipe)}:${rate}:${variant}:${JSON.stringify(shape)}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = renderSound(recipe, shape, { sampleRate: rate, variant });
    cache.set(key, pending);
    if (cache.size > 96) cache.delete(cache.keys().next().value);
  }
  return pending;
};

function setSoundVolume(value) {
  masterVolume = clamp(value, 0, 1);
}

function setSoundMuted(value) {
  muted = value;
}

function preloadSound(recipe, tune = {}) {
  if (typeof window === 'undefined') return;
  for (let variant = 0; variant < variantsOf(recipe); variant += 1) {
    bufferFor(recipe, tune, audio().sampleRate, variant).catch(() => void 0);
  }
}

async function playSound(recipe, tune = {}) {
  if (typeof window === 'undefined' || muted || masterVolume <= 0) return;
  const context = audio();
  if (context.state === 'suspended') await context.resume();
  const buffer = await bufferFor(recipe, tune, context.sampleRate, pickVariant(recipe));
  const source = context.createBufferSource();
  source.buffer = buffer;
  const variation = clamp(tune.variation ?? 0, 0, 1);
  if (variation > 0) source.detune.value = (Math.random() * 2 - 1) * variation * 80;
  const gain = context.createGain();
  gain.gain.value = masterVolume * db(clamp(tune.volume ?? 0, -48, 12));
  source.connect(gain);
  gain.connect(context.destination);
  source.start();
  await new Promise(resolve => {
    source.onended = () => resolve();
  });
}


  /* ---- Puente con la Fábrica: catálogo, carga diferida de recetas y reproducción en cualquier AudioContext ---- */
  const CATALOG = [{"id": "rb-pebble", "key": "pebble", "label": "Pebble · Toques", "name": "Pebble", "cat": "tap", "group": "Sound Lab · Toques", "desc": "A soft, rounded tap for primary buttons."}, {"id": "rb-felt", "key": "felt", "label": "Felt · Toques", "name": "Felt", "cat": "tap", "group": "Sound Lab · Toques", "desc": "A muted, padded press for quiet buttons."}, {"id": "rb-nib", "key": "nib", "label": "Nib · Toques", "name": "Nib", "cat": "tap", "group": "Sound Lab · Toques", "desc": "A tiny, gentle tick for small controls."}, {"id": "rb-dew", "key": "dew", "label": "Dew · Toques", "name": "Dew", "cat": "tap", "group": "Sound Lab · Toques", "desc": "A round, liquid pop that lifts as it lands."}, {"id": "rb-puff", "key": "puff", "label": "Puff · Toques", "name": "Puff", "cat": "tap", "group": "Sound Lab · Toques", "desc": "A breathy, toneless tap for minimal interfaces."}, {"id": "rb-plush", "key": "plush", "label": "Plush · Toques", "name": "Plush", "cat": "tap", "group": "Sound Lab · Toques", "desc": "A cushioned press that springs back, for cards and large buttons."}, {"id": "rb-boop", "key": "boop", "label": "Boop · Toques", "name": "Boop", "cat": "tap", "group": "Sound Lab · Toques", "desc": "A playful, rubbery pop for friendly buttons."}, {"id": "rb-tink", "key": "tink", "label": "Tink · Toques", "name": "Tink", "cat": "tap", "group": "Sound Lab · Toques", "desc": "A tiny metallic tap for links and icons."}, {"id": "rb-bead", "key": "bead", "label": "Bead · Selección", "name": "Bead", "cat": "select", "group": "Sound Lab · Selección", "desc": "A small, glassy ping for picking an item."}, {"id": "rb-notch", "key": "notch", "label": "Notch · Selección", "name": "Notch", "cat": "select", "group": "Sound Lab · Selección", "desc": "A soft detent for steppers, sliders and tabs."}, {"id": "rb-halo", "key": "halo", "label": "Halo · Selección", "name": "Halo", "cat": "select", "group": "Sound Lab · Selección", "desc": "A warm confirm for choosing a card."}, {"id": "rb-pluck", "key": "pluck", "label": "Pluck · Selección", "name": "Pluck", "cat": "select", "group": "Sound Lab · Selección", "desc": "A soft string pluck for picking from a list."}, {"id": "rb-dot", "key": "dot", "label": "Dot · Selección", "name": "Dot", "cat": "select", "group": "Sound Lab · Selección", "desc": "A pure, minimal tone for radio buttons."}, {"id": "rb-petal", "key": "petal", "label": "Petal · Selección", "name": "Petal", "cat": "select", "group": "Sound Lab · Selección", "desc": "Two light notes for picking a swatch or card."}, {"id": "rb-marble", "key": "marble", "label": "Marble · Selección", "name": "Marble", "cat": "select", "group": "Sound Lab · Selección", "desc": "A smooth glassy click for carousels and pickers."}, {"id": "rb-clasp", "key": "clasp", "label": "Clasp · Interruptores", "name": "Clasp", "cat": "toggle", "group": "Sound Lab · Interruptores", "desc": "A soft two step click that turns a switch on."}, {"id": "rb-unclasp", "key": "unclasp", "label": "Unclasp · Interruptores", "name": "Unclasp", "cat": "toggle", "group": "Sound Lab · Interruptores", "desc": "The matching release that turns it off."}, {"id": "rb-check", "key": "check", "label": "Check · Interruptores", "name": "Check", "cat": "toggle", "group": "Sound Lab · Interruptores", "desc": "A light wooden tock for checkboxes."}, {"id": "rb-daylight", "key": "daylight", "label": "Daylight · Interruptores", "name": "Daylight", "cat": "toggle", "group": "Sound Lab · Interruptores", "desc": "A bright little rise for switching to light mode."}, {"id": "rb-nightfall", "key": "nightfall", "label": "Nightfall · Interruptores", "name": "Nightfall", "cat": "toggle", "group": "Sound Lab · Interruptores", "desc": "A soft settle for switching to dark mode."}, {"id": "rb-rocker", "key": "rocker", "label": "Rocker · Interruptores", "name": "Rocker", "cat": "toggle", "group": "Sound Lab · Interruptores", "desc": "A sturdy two-part click for big switches."}, {"id": "rb-spring", "key": "spring", "label": "Spring · Interruptores", "name": "Spring", "cat": "toggle", "group": "Sound Lab · Interruptores", "desc": "A playful springy wobble for fun toggles."}, {"id": "rb-bloom", "key": "bloom", "label": "Bloom · Respuestas", "name": "Bloom", "cat": "feedback", "group": "Sound Lab · Respuestas", "desc": "Two warm notes that rise into a success."}, {"id": "rb-crest", "key": "crest", "label": "Crest · Respuestas", "name": "Crest", "cat": "feedback", "group": "Sound Lab · Respuestas", "desc": "A brighter four note lift for bigger wins."}, {"id": "rb-shrug", "key": "shrug", "label": "Shrug · Respuestas", "name": "Shrug", "cat": "feedback", "group": "Sound Lab · Respuestas", "desc": "A gentle falling pair that says not quite."}, {"id": "rb-nudge", "key": "nudge", "label": "Nudge · Respuestas", "name": "Nudge", "cat": "feedback", "group": "Sound Lab · Respuestas", "desc": "A soft double tap that asks for attention."}, {"id": "rb-settle", "key": "settle", "label": "Settle · Respuestas", "name": "Settle", "cat": "feedback", "group": "Sound Lab · Respuestas", "desc": "A single warm note that quietly says done."}, {"id": "rb-shake", "key": "shake", "label": "Shake · Respuestas", "name": "Shake", "cat": "feedback", "group": "Sound Lab · Respuestas", "desc": "A quick muted shake for invalid input."}, {"id": "rb-hint", "key": "hint", "label": "Hint · Respuestas", "name": "Hint", "cat": "feedback", "group": "Sound Lab · Respuestas", "desc": "A neutral, airy tone for tips and info."}, {"id": "rb-undo", "key": "undo", "label": "Undo · Respuestas", "name": "Undo", "cat": "feedback", "group": "Sound Lab · Respuestas", "desc": "A soft rewind for undo and revert."}, {"id": "rb-chime", "key": "chime", "label": "Chime · Avisos", "name": "Chime", "cat": "notify", "group": "Sound Lab · Avisos", "desc": "Three soft bells for a new notification."}, {"id": "rb-lantern", "key": "lantern", "label": "Lantern · Avisos", "name": "Lantern", "cat": "notify", "group": "Sound Lab · Avisos", "desc": "A mellow wooden pair for calm reminders."}, {"id": "rb-ping", "key": "ping", "label": "Ping · Avisos", "name": "Ping", "cat": "notify", "group": "Sound Lab · Avisos", "desc": "One clear bell with a quiet tail."}, {"id": "rb-ripple", "key": "ripple", "label": "Ripple · Avisos", "name": "Ripple", "cat": "notify", "group": "Sound Lab · Avisos", "desc": "Two round blips for an incoming message."}, {"id": "rb-arrive", "key": "arrive", "label": "Arrive · Avisos", "name": "Arrive", "cat": "notify", "group": "Sound Lab · Avisos", "desc": "A soft vibraphone two-tone for someone joining."}, {"id": "rb-cue", "key": "cue", "label": "Cue · Avisos", "name": "Cue", "cat": "notify", "group": "Sound Lab · Avisos", "desc": "A gentle three-note rise for upcoming events."}, {"id": "rb-signal", "key": "signal", "label": "Signal · Avisos", "name": "Signal", "cat": "notify", "group": "Sound Lab · Avisos", "desc": "A clear repeating pulse for time-sensitive alerts."}, {"id": "rb-tine", "key": "tine", "label": "Tine · Avisos", "name": "Tine", "cat": "notify", "group": "Sound Lab · Avisos", "desc": "A plucked kalimba pair for friendly notifications."}, {"id": "rb-swish", "key": "swish", "label": "Swish · Movimiento", "name": "Swish", "cat": "motion", "group": "Sound Lab · Movimiento", "desc": "A short, airy swipe for sliding panels."}, {"id": "rb-breeze", "key": "breeze", "label": "Breeze · Movimiento", "name": "Breeze", "cat": "motion", "group": "Sound Lab · Movimiento", "desc": "A soft rise for opening a sheet or modal."}, {"id": "rb-sweep", "key": "sweep", "label": "Sweep · Movimiento", "name": "Sweep", "cat": "motion", "group": "Sound Lab · Movimiento", "desc": "A falling breath for closing and dismissing."}, {"id": "rb-glide", "key": "glide", "label": "Glide · Movimiento", "name": "Glide", "cat": "motion", "group": "Sound Lab · Movimiento", "desc": "A smooth, rounded slide for tab changes."}, {"id": "rb-flick", "key": "flick", "label": "Flick · Movimiento", "name": "Flick", "cat": "motion", "group": "Sound Lab · Movimiento", "desc": "A very short flick for swipe to dismiss."}, {"id": "rb-unfold", "key": "unfold", "label": "Unfold · Movimiento", "name": "Unfold", "cat": "motion", "group": "Sound Lab · Movimiento", "desc": "A soft flutter that opens up, for expanding sections."}, {"id": "rb-fold", "key": "fold", "label": "Fold · Movimiento", "name": "Fold", "cat": "motion", "group": "Sound Lab · Movimiento", "desc": "The matching flutter that tucks away, for collapsing."}, {"id": "rb-drawer", "key": "drawer", "label": "Drawer · Movimiento", "name": "Drawer", "cat": "motion", "group": "Sound Lab · Movimiento", "desc": "A sliding glide that lands with a soft stop."}, {"id": "rb-keycap", "key": "keycap", "label": "Keycap · Teclado", "name": "Keycap", "cat": "type", "group": "Sound Lab · Teclado", "desc": "Real laptop key presses, a different take on every keystroke."}, {"id": "rb-chiclet", "key": "chiclet", "label": "Chiclet · Teclado", "name": "Chiclet", "cat": "type", "group": "Sound Lab · Teclado", "desc": "Light, low-profile key taps like a modern laptop."}, {"id": "rb-thock", "key": "thock", "label": "Thock · Teclado", "name": "Thock", "cat": "type", "group": "Sound Lab · Teclado", "desc": "Deeper real key presses with a rounded, muted body."}, {"id": "rb-enter", "key": "enter", "label": "Enter · Teclado", "name": "Enter", "cat": "type", "group": "Sound Lab · Teclado", "desc": "A real key press that lands with a soft confirm."}, {"id": "rb-erase", "key": "erase", "label": "Erase · Teclado", "name": "Erase", "cat": "type", "group": "Sound Lab · Teclado", "desc": "A softer key with a little sweep, for delete and backspace."}, {"id": "rb-fill", "key": "fill", "label": "Fill · Teclado", "name": "Fill", "cat": "type", "group": "Sound Lab · Teclado", "desc": "A smooth rising tick for accepting a suggestion."}, {"id": "rb-dawn", "key": "dawn", "label": "Dawn · Sistema", "name": "Dawn", "cat": "system", "group": "Sound Lab · Sistema", "desc": "A rising glow for power on and connect."}, {"id": "rb-dusk", "key": "dusk", "label": "Dusk · Sistema", "name": "Dusk", "cat": "system", "group": "Sound Lab · Sistema", "desc": "A falling fade for power off and disconnect."}, {"id": "rb-seal", "key": "seal", "label": "Seal · Sistema", "name": "Seal", "cat": "system", "group": "Sound Lab · Sistema", "desc": "A soft, settled click for save and lock."}, {"id": "rb-release", "key": "release", "label": "Release · Sistema", "name": "Release", "cat": "system", "group": "Sound Lab · Sistema", "desc": "A soft click that opens into air, for unlock."}, {"id": "rb-plug", "key": "plug", "label": "Plug · Sistema", "name": "Plug", "cat": "system", "group": "Sound Lab · Sistema", "desc": "A rounded click and rise for connecting a device."}, {"id": "rb-unplug", "key": "unplug", "label": "Unplug · Sistema", "name": "Unplug", "cat": "system", "group": "Sound Lab · Sistema", "desc": "The matching fall and click for disconnecting."}, {"id": "rb-ember", "key": "ember", "label": "Ember · Sistema", "name": "Ember", "cat": "system", "group": "Sound Lab · Sistema", "desc": "A dim, flickering tone for low battery."}, {"id": "rb-advance", "key": "advance", "label": "Advance · Navegación", "name": "Advance", "cat": "navigate", "group": "Sound Lab · Navegación", "desc": "A light step up for next and forward."}, {"id": "rb-retreat", "key": "retreat", "label": "Retreat · Navegación", "name": "Retreat", "cat": "navigate", "group": "Sound Lab · Navegación", "desc": "A light step down for back and previous."}, {"id": "rb-tab", "key": "tab", "label": "Tab · Navegación", "name": "Tab", "cat": "navigate", "group": "Sound Lab · Navegación", "desc": "A crisp little flick for switching tabs."}, {"id": "rb-leaf", "key": "leaf", "label": "Leaf · Navegación", "name": "Leaf", "cat": "navigate", "group": "Sound Lab · Navegación", "desc": "A soft paper turn for pages and steps."}, {"id": "rb-dive", "key": "dive", "label": "Dive · Navegación", "name": "Dive", "cat": "navigate", "group": "Sound Lab · Navegación", "desc": "A quick dip for drilling into a folder."}, {"id": "rb-popover", "key": "popover", "label": "Popover · Navegación", "name": "Popover", "cat": "navigate", "group": "Sound Lab · Navegación", "desc": "A tiny lift for opening menus and popovers."}, {"id": "rb-pickup", "key": "pickup", "label": "Pickup · Arrastrar", "name": "Pickup", "cat": "drag", "group": "Sound Lab · Arrastrar", "desc": "A soft lift as an item is picked up."}, {"id": "rb-place", "key": "place", "label": "Place · Arrastrar", "name": "Place", "cat": "drag", "group": "Sound Lab · Arrastrar", "desc": "A gentle landing as an item is placed."}, {"id": "rb-snap", "key": "snap", "label": "Snap · Arrastrar", "name": "Snap", "cat": "drag", "group": "Sound Lab · Arrastrar", "desc": "A quick pull and crisp snap onto a grid or slot."}, {"id": "rb-shuffle", "key": "shuffle", "label": "Shuffle · Arrastrar", "name": "Shuffle", "cat": "drag", "group": "Sound Lab · Arrastrar", "desc": "A light double slide for reordering items."}, {"id": "rb-hover", "key": "hover", "label": "Hover · Arrastrar", "name": "Hover", "cat": "drag", "group": "Sound Lab · Arrastrar", "desc": "A faint glow when a drop target is ready."}, {"id": "rb-rebound", "key": "rebound", "label": "Rebound · Arrastrar", "name": "Rebound", "cat": "drag", "group": "Sound Lab · Arrastrar", "desc": "A springy return when a drag is cancelled."}, {"id": "rb-stack", "key": "stack", "label": "Stack · Arrastrar", "name": "Stack", "cat": "drag", "group": "Sound Lab · Arrastrar", "desc": "A soft cascade as items stack together."}, {"id": "rb-mark", "key": "mark", "label": "Mark · Progreso", "name": "Mark", "cat": "progress", "group": "Sound Lab · Progreso", "desc": "A soft plucked tick for each completed step."}, {"id": "rb-pulse", "key": "pulse", "label": "Pulse · Progreso", "name": "Pulse", "cat": "progress", "group": "Sound Lab · Progreso", "desc": "A calm, breathing pulse while something loads."}, {"id": "rb-uplink", "key": "uplink", "label": "Uplink · Progreso", "name": "Uplink", "cat": "progress", "group": "Sound Lab · Progreso", "desc": "A rising breath and bright ping when an upload finishes."}, {"id": "rb-downlink", "key": "downlink", "label": "Downlink · Progreso", "name": "Downlink", "cat": "progress", "group": "Sound Lab · Progreso", "desc": "A falling breath that lands softly when a download finishes."}, {"id": "rb-second", "key": "second", "label": "Second · Progreso", "name": "Second", "cat": "progress", "group": "Sound Lab · Progreso", "desc": "A dry clock tick for countdowns and timers."}, {"id": "rb-summit", "key": "summit", "label": "Summit · Progreso", "name": "Summit", "cat": "progress", "group": "Sound Lab · Progreso", "desc": "A quick climbing run that blooms when everything is complete."}, {"id": "rb-orbit", "key": "orbit", "label": "Orbit · Progreso", "name": "Orbit", "cat": "progress", "group": "Sound Lab · Progreso", "desc": "A circling shimmer for syncing."}, {"id": "rb-dispatch", "key": "dispatch", "label": "Dispatch · Mensajes", "name": "Dispatch", "cat": "message", "group": "Sound Lab · Mensajes", "desc": "A quick airy lift for sending a message."}, {"id": "rb-bubble", "key": "bubble", "label": "Bubble · Mensajes", "name": "Bubble", "cat": "message", "group": "Sound Lab · Mensajes", "desc": "Two round notes for a message in an open chat."}, {"id": "rb-ellipsis", "key": "ellipsis", "label": "Ellipsis · Mensajes", "name": "Ellipsis", "cat": "message", "group": "Sound Lab · Mensajes", "desc": "Three faint dots for someone typing."}, {"id": "rb-wink", "key": "wink", "label": "Wink · Mensajes", "name": "Wink", "cat": "message", "group": "Sound Lab · Mensajes", "desc": "A bright little pop for adding a reaction."}, {"id": "rb-callout", "key": "callout", "label": "Callout · Mensajes", "name": "Callout", "cat": "message", "group": "Sound Lab · Mensajes", "desc": "A clear rising pair when you are mentioned."}, {"id": "rb-receipt", "key": "receipt", "label": "Receipt · Mensajes", "name": "Receipt", "cat": "message", "group": "Sound Lab · Mensajes", "desc": "Two tiny ticks for delivered and read."}, {"id": "rb-huddle", "key": "huddle", "label": "Huddle · Mensajes", "name": "Huddle", "cat": "message", "group": "Sound Lab · Mensajes", "desc": "A warm rising chord for joining a call."}, {"id": "rb-roll", "key": "roll", "label": "Roll · Multimedia", "name": "Roll", "cat": "media", "group": "Sound Lab · Multimedia", "desc": "A quick spin up for starting playback."}, {"id": "rb-hold", "key": "hold", "label": "Hold · Multimedia", "name": "Hold", "cat": "media", "group": "Sound Lab · Multimedia", "desc": "A soft spin down for pausing playback."}, {"id": "rb-tally", "key": "tally", "label": "Tally · Multimedia", "name": "Tally", "cat": "media", "group": "Sound Lab · Multimedia", "desc": "A clear double beep when recording starts."}, {"id": "rb-wrap", "key": "wrap", "label": "Wrap · Multimedia", "name": "Wrap", "cat": "media", "group": "Sound Lab · Multimedia", "desc": "A falling pair of beeps when recording stops."}, {"id": "rb-shutter", "key": "shutter", "label": "Shutter · Multimedia", "name": "Shutter", "cat": "media", "group": "Sound Lab · Multimedia", "desc": "A soft mechanical shutter for photos and screenshots."}, {"id": "rb-skip", "key": "skip", "label": "Skip · Multimedia", "name": "Skip", "cat": "media", "group": "Sound Lab · Multimedia", "desc": "A quick double flick for skipping tracks."}, {"id": "rb-level", "key": "level", "label": "Level · Multimedia", "name": "Level", "cat": "media", "group": "Sound Lab · Multimedia", "desc": "A tiny tuned detent for volume and value steps."}, {"id": "rb-coin", "key": "coin", "label": "Coin · Celebración", "name": "Coin", "cat": "delight", "group": "Sound Lab · Celebración", "desc": "A bright two-note coin for rewards."}, {"id": "rb-glimmer", "key": "glimmer", "label": "Glimmer · Celebración", "name": "Glimmer", "cat": "delight", "group": "Sound Lab · Celebración", "desc": "A quick sparkle for small wins."}, {"id": "rb-upgrade", "key": "upgrade", "label": "Upgrade · Celebración", "name": "Upgrade", "cat": "delight", "group": "Sound Lab · Celebración", "desc": "A rising power-up for leveling up."}, {"id": "rb-confetti", "key": "confetti", "label": "Confetti · Celebración", "name": "Confetti", "cat": "delight", "group": "Sound Lab · Celebración", "desc": "A soft pop and a shower of sparkles for celebrations."}, {"id": "rb-heart", "key": "heart", "label": "Heart · Celebración", "name": "Heart", "cat": "delight", "group": "Sound Lab · Celebración", "desc": "A warm double pulse for likes and favorites."}, {"id": "rb-streak", "key": "streak", "label": "Streak · Celebración", "name": "Streak", "cat": "delight", "group": "Sound Lab · Celebración", "desc": "A quick wooden run for keeping a streak."}, {"id": "rb-treasure", "key": "treasure", "label": "Treasure · Celebración", "name": "Treasure", "cat": "delight", "group": "Sound Lab · Celebración", "desc": "A warm thump that opens into a shimmering chord."}, {"id": "rb-tide", "key": "tide", "label": "Tide · Subidas (risers)", "name": "Tide", "cat": "risers", "group": "Sound Lab · Subidas (risers)", "desc": "A slow eight second build of air and low drone."}, {"id": "rb-spiral", "key": "spiral", "label": "Spiral · Subidas (risers)", "name": "Spiral", "cat": "risers", "group": "Sound Lab · Subidas (risers)", "desc": "An endless-feeling rise that keeps climbing."}, {"id": "rb-throttle", "key": "throttle", "label": "Throttle · Subidas (risers)", "name": "Throttle", "cat": "risers", "group": "Sound Lab · Subidas (risers)", "desc": "A rising pulse that speeds up into the cut."}, {"id": "rb-aurora", "key": "aurora", "label": "Aurora · Subidas (risers)", "name": "Aurora", "cat": "risers", "group": "Sound Lab · Subidas (risers)", "desc": "A bright, glittering rise of high tones."}, {"id": "rb-swell", "key": "swell", "label": "Swell · Subidas (risers)", "name": "Swell", "cat": "risers", "group": "Sound Lab · Subidas (risers)", "desc": "A reversed cymbal swell that pulls into the hit."}, {"id": "rb-strain", "key": "strain", "label": "Strain · Subidas (risers)", "name": "Strain", "cat": "risers", "group": "Sound Lab · Subidas (risers)", "desc": "A tense, rising string-like swell."}, {"id": "rb-upswing", "key": "upswing", "label": "Upswing · Subidas (risers)", "name": "Upswing", "cat": "risers", "group": "Sound Lab · Subidas (risers)", "desc": "A half second rise for quick cuts."}, {"id": "rb-ascent", "key": "ascent", "label": "Ascent · Subidas (risers)", "name": "Ascent", "cat": "risers", "group": "Sound Lab · Subidas (risers)", "desc": "A soft four second rise of air and warm tone."}, {"id": "rb-lift", "key": "lift", "label": "Lift · Subidas (risers)", "name": "Lift", "cat": "risers", "group": "Sound Lab · Subidas (risers)", "desc": "A quick, airy swell for fast cuts."}, {"id": "rb-glow", "key": "glow", "label": "Glow · Subidas (risers)", "name": "Glow", "cat": "risers", "group": "Sound Lab · Subidas (risers)", "desc": "A warm chord that blooms upward into the cut."}, {"id": "rb-thunder", "key": "thunder", "label": "Thunder · Impactos", "name": "Thunder", "cat": "impacts", "group": "Sound Lab · Impactos", "desc": "A deep cinematic boom with a long rumble."}, {"id": "rb-slam", "key": "slam", "label": "Slam · Impactos", "name": "Slam", "cat": "impacts", "group": "Sound Lab · Impactos", "desc": "A tight, punchy hit for hard cuts."}, {"id": "rb-anvil", "key": "anvil", "label": "Anvil · Impactos", "name": "Anvil", "cat": "impacts", "group": "Sound Lab · Impactos", "desc": "A resonant metallic hit with a ringing tail."}, {"id": "rb-timber", "key": "timber", "label": "Timber · Impactos", "name": "Timber", "cat": "impacts", "group": "Sound Lab · Impactos", "desc": "A dry wooden thud for warm cuts."}, {"id": "rb-crystal", "key": "crystal", "label": "Crystal · Impactos", "name": "Crystal", "cat": "impacts", "group": "Sound Lab · Impactos", "desc": "A clear glassy impact with a shimmering tail."}, {"id": "rb-braam", "key": "braam", "label": "Braam · Impactos", "name": "Braam", "cat": "impacts", "group": "Sound Lab · Impactos", "desc": "A huge low brass-like blast for trailers."}, {"id": "rb-distant", "key": "distant", "label": "Distant · Impactos", "name": "Distant", "cat": "impacts", "group": "Sound Lab · Impactos", "desc": "A far-off boom with a long echo."}, {"id": "rb-velvet", "key": "velvet", "label": "Velvet · Impactos", "name": "Velvet", "cat": "impacts", "group": "Sound Lab · Impactos", "desc": "A soft, round hit with a warm low tail."}, {"id": "rb-cushion", "key": "cushion", "label": "Cushion · Impactos", "name": "Cushion", "cat": "impacts", "group": "Sound Lab · Impactos", "desc": "A muffled, padded thump for gentle cuts."}, {"id": "rb-haze", "key": "haze", "label": "Haze · Impactos", "name": "Haze", "cat": "impacts", "group": "Sound Lab · Impactos", "desc": "A soft low boom that fades into air."}, {"id": "rb-swoop", "key": "swoop", "label": "Swoop · Whooshes", "name": "Swoop", "cat": "whooshes", "group": "Sound Lab · Whooshes", "desc": "A fast, deep swoop with a tonal edge."}, {"id": "rb-whip", "key": "whip", "label": "Whip · Whooshes", "name": "Whip", "cat": "whooshes", "group": "Sound Lab · Whooshes", "desc": "A sharp, quick whip for snappy cuts."}, {"id": "rb-spin", "key": "spin", "label": "Spin · Whooshes", "name": "Spin", "cat": "whooshes", "group": "Sound Lab · Whooshes", "desc": "A whirling whoosh that circles around."}, {"id": "rb-twin", "key": "twin", "label": "Twin · Whooshes", "name": "Twin", "cat": "whooshes", "group": "Sound Lab · Whooshes", "desc": "Two quick passes, one after the other."}, {"id": "rb-gale", "key": "gale", "label": "Gale · Whooshes", "name": "Gale", "cat": "whooshes", "group": "Sound Lab · Whooshes", "desc": "A heavy, wide whoosh with low weight."}, {"id": "rb-silk", "key": "silk", "label": "Silk · Whooshes", "name": "Silk", "cat": "whooshes", "group": "Sound Lab · Whooshes", "desc": "A smooth, silky swish like fabric."}, {"id": "rb-backdraft", "key": "backdraft", "label": "Backdraft · Whooshes", "name": "Backdraft", "cat": "whooshes", "group": "Sound Lab · Whooshes", "desc": "A reversed whoosh that sucks into the cut."}, {"id": "rb-gust", "key": "gust", "label": "Gust · Whooshes", "name": "Gust", "cat": "whooshes", "group": "Sound Lab · Whooshes", "desc": "A full, soft whoosh that passes left to right."}, {"id": "rb-pass", "key": "pass", "label": "Pass · Whooshes", "name": "Pass", "cat": "whooshes", "group": "Sound Lab · Whooshes", "desc": "A light, quick fly by."}, {"id": "rb-drift", "key": "drift", "label": "Drift · Whooshes", "name": "Drift", "cat": "whooshes", "group": "Sound Lab · Whooshes", "desc": "A slow, airy pass with a gentle tail."}, {"id": "rb-rewind", "key": "rewind", "label": "Rewind · Transiciones", "name": "Rewind", "cat": "transitions", "group": "Sound Lab · Transiciones", "desc": "A quick tape rewind for flashbacks."}, {"id": "rb-slowdown", "key": "slowdown", "label": "Slowdown · Transiciones", "name": "Slowdown", "cat": "transitions", "group": "Sound Lab · Transiciones", "desc": "A tape stop that winds the scene down."}, {"id": "rb-wipe", "key": "wipe", "label": "Wipe · Transiciones", "name": "Wipe", "cat": "transitions", "group": "Sound Lab · Transiciones", "desc": "A clean tonal sweep for wipes and slides."}, {"id": "rb-zoom", "key": "zoom", "label": "Zoom · Transiciones", "name": "Zoom", "cat": "transitions", "group": "Sound Lab · Transiciones", "desc": "A punchy zoom-in with a tonal rise and a landing."}, {"id": "rb-dissolve", "key": "dissolve", "label": "Dissolve · Transiciones", "name": "Dissolve", "cat": "transitions", "group": "Sound Lab · Transiciones", "desc": "A soft granular shimmer for fading between scenes."}, {"id": "rb-portal", "key": "portal", "label": "Portal · Transiciones", "name": "Portal", "cat": "transitions", "group": "Sound Lab · Transiciones", "desc": "A swirling warp for magical transitions."}, {"id": "rb-inhale", "key": "inhale", "label": "Inhale · Transiciones", "name": "Inhale", "cat": "transitions", "group": "Sound Lab · Transiciones", "desc": "A soft reversed swell that pulls into the cut."}, {"id": "rb-exhale", "key": "exhale", "label": "Exhale · Transiciones", "name": "Exhale", "cat": "transitions", "group": "Sound Lab · Transiciones", "desc": "A gentle breath out after the cut."}, {"id": "rb-shimmer", "key": "shimmer", "label": "Shimmer · Transiciones", "name": "Shimmer", "cat": "transitions", "group": "Sound Lab · Transiciones", "desc": "A quiet glassy sweep between scenes."}, {"id": "rb-ding", "key": "ding", "label": "Ding · Acentos", "name": "Ding", "cat": "accents", "group": "Sound Lab · Acentos", "desc": "A clean bell ding for highlights."}, {"id": "rb-spark", "key": "spark", "label": "Spark · Acentos", "name": "Spark", "cat": "accents", "group": "Sound Lab · Acentos", "desc": "A tiny electric spark for callouts."}, {"id": "rb-wand", "key": "wand", "label": "Wand · Acentos", "name": "Wand", "cat": "accents", "group": "Sound Lab · Acentos", "desc": "A quick magical flourish."}, {"id": "rb-stroke", "key": "stroke", "label": "Stroke · Acentos", "name": "Stroke", "cat": "accents", "group": "Sound Lab · Acentos", "desc": "A quick marker stroke for underlines and circles."}, {"id": "rb-glint", "key": "glint", "label": "Glint · Acentos", "name": "Glint", "cat": "accents", "group": "Sound Lab · Acentos", "desc": "A bright glint for shiny highlights."}, {"id": "rb-focus", "key": "focus", "label": "Focus · Acentos", "name": "Focus", "cat": "accents", "group": "Sound Lab · Acentos", "desc": "A camera focus whir and confirm beeps for emphasis."}, {"id": "rb-stardust", "key": "stardust", "label": "Stardust · Acentos", "name": "Stardust", "cat": "accents", "group": "Sound Lab · Acentos", "desc": "A few soft twinkles that settle."}, {"id": "rb-reveal", "key": "reveal", "label": "Reveal · Acentos", "name": "Reveal", "cat": "accents", "group": "Sound Lab · Acentos", "desc": "A soft swell into a warm chord for logo reveals."}, {"id": "rb-plunge", "key": "plunge", "label": "Plunge · Caídas", "name": "Plunge", "cat": "drops", "group": "Sound Lab · Caídas", "desc": "A deep sub drop that lands heavy."}, {"id": "rb-descent", "key": "descent", "label": "Descent · Caídas", "name": "Descent", "cat": "drops", "group": "Sound Lab · Caídas", "desc": "A falling noise sweep that settles the energy."}, {"id": "rb-sink", "key": "sink", "label": "Sink · Caídas", "name": "Sink", "cat": "drops", "group": "Sound Lab · Caídas", "desc": "A smooth bass slide down into silence."}, {"id": "rb-quake", "key": "quake", "label": "Quake · Caídas", "name": "Quake", "cat": "drops", "group": "Sound Lab · Caídas", "desc": "A low rumble that drops out from under you."}, {"id": "rb-fall", "key": "fall", "label": "Fall · Caídas", "name": "Fall", "cat": "drops", "group": "Sound Lab · Caídas", "desc": "A falling tone and air for exits."}, {"id": "rb-dip", "key": "dip", "label": "Dip · Caídas", "name": "Dip", "cat": "drops", "group": "Sound Lab · Caídas", "desc": "A quick half second drop for beat cuts."}, {"id": "rb-gravity", "key": "gravity", "label": "Gravity · Caídas", "name": "Gravity", "cat": "drops", "group": "Sound Lab · Caídas", "desc": "A heavy pitch dive with a deep landing."}, {"id": "rb-bitflip", "key": "bitflip", "label": "Bitflip · Glitches", "name": "Bitflip", "cat": "glitches", "group": "Sound Lab · Glitches", "desc": "A short digital stutter."}, {"id": "rb-snow", "key": "snow", "label": "Snow · Glitches", "name": "Snow", "cat": "glitches", "group": "Sound Lab · Glitches", "desc": "A brief burst of soft static."}, {"id": "rb-data", "key": "data", "label": "Data · Glitches", "name": "Data", "cat": "glitches", "group": "Sound Lab · Glitches", "desc": "A quick chirp of digital data."}, {"id": "rb-scramble", "key": "scramble", "label": "Scramble · Glitches", "name": "Scramble", "cat": "glitches", "group": "Sound Lab · Glitches", "desc": "A fast scramble of tones for tech reveals."}, {"id": "rb-tracking", "key": "tracking", "label": "Tracking · Glitches", "name": "Tracking", "cat": "glitches", "group": "Sound Lab · Glitches", "desc": "A wobbly tape glitch like old VHS."}, {"id": "rb-corrupt", "key": "corrupt", "label": "Corrupt · Glitches", "name": "Corrupt", "cat": "glitches", "group": "Sound Lab · Glitches", "desc": "A crunchy digital error hit."}, {"id": "rb-zap", "key": "zap", "label": "Zap · Glitches", "name": "Zap", "cat": "glitches", "group": "Sound Lab · Glitches", "desc": "A quick electric zap."}, {"id": "rb-pixel", "key": "pixel", "label": "Pixel · Glitches", "name": "Pixel", "cat": "glitches", "group": "Sound Lab · Glitches", "desc": "Tiny 8-bit blips for pixel graphics."}, {"id": "rb-nebula", "key": "nebula", "label": "Nebula · Ambientes", "name": "Nebula", "cat": "ambience", "group": "Sound Lab · Ambientes", "desc": "A soft, airy space pad."}, {"id": "rb-calm", "key": "calm", "label": "Calm · Ambientes", "name": "Calm", "cat": "ambience", "group": "Sound Lab · Ambientes", "desc": "A warm, quiet pad for calm scenes."}, {"id": "rb-drizzle", "key": "drizzle", "label": "Drizzle · Ambientes", "name": "Drizzle", "cat": "ambience", "group": "Sound Lab · Ambientes", "desc": "Soft rain on glass."}, {"id": "rb-studio", "key": "studio", "label": "Studio · Ambientes", "name": "Studio", "cat": "ambience", "group": "Sound Lab · Ambientes", "desc": "A quiet room tone to fill silence."}, {"id": "rb-highland", "key": "highland", "label": "Highland · Ambientes", "name": "Highland", "cat": "ambience", "group": "Sound Lab · Ambientes", "desc": "A soft wind with gentle gusts."}, {"id": "rb-deep", "key": "deep", "label": "Deep · Ambientes", "name": "Deep", "cat": "ambience", "group": "Sound Lab · Ambientes", "desc": "A muffled underwater drone with a few bubbles."}, {"id": "rb-nocturne", "key": "nocturne", "label": "Nocturne · Ambientes", "name": "Nocturne", "cat": "ambience", "group": "Sound Lab · Ambientes", "desc": "A dark, slow drone with faint night insects."}, {"id": "rb-caption", "key": "caption", "label": "Caption · Títulos", "name": "Caption", "cat": "titles", "group": "Sound Lab · Títulos", "desc": "Real key clicks for type-on titles."}, {"id": "rb-appear", "key": "appear", "label": "Appear · Títulos", "name": "Appear", "cat": "titles", "group": "Sound Lab · Títulos", "desc": "A soft pop for text popping in."}, {"id": "rb-tickertape", "key": "tickertape", "label": "Tickertape · Títulos", "name": "Tickertape", "cat": "titles", "group": "Sound Lab · Títulos", "desc": "Rapid soft ticks for letter by letter text."}, {"id": "rb-slide", "key": "slide", "label": "Slide · Títulos", "name": "Slide", "cat": "titles", "group": "Sound Lab · Títulos", "desc": "A short tonal slide that lands, for titles moving in."}, {"id": "rb-counter", "key": "counter", "label": "Counter · Títulos", "name": "Counter", "cat": "titles", "group": "Sound Lab · Títulos", "desc": "Fast rising ticks for counting numbers."}, {"id": "rb-banner", "key": "banner", "label": "Banner · Títulos", "name": "Banner", "cat": "titles", "group": "Sound Lab · Títulos", "desc": "A clean sweep and click for lower thirds."}, {"id": "rb-stamp", "key": "stamp", "label": "Stamp · Títulos", "name": "Stamp", "cat": "titles", "group": "Sound Lab · Títulos", "desc": "A firm stamp for bold kinetic text."}, {"id": "rb-vanish", "key": "vanish", "label": "Vanish · Títulos", "name": "Vanish", "cat": "titles", "group": "Sound Lab · Títulos", "desc": "A soft airy fade for text disappearing."}, {"id": "rb-cork", "key": "cork", "label": "Cork · Pops", "name": "Cork", "cat": "pops", "group": "Sound Lab · Pops", "desc": "A round cork pop with a little fizz."}, {"id": "rb-fizz", "key": "fizz", "label": "Fizz · Pops", "name": "Fizz", "cat": "pops", "group": "Sound Lab · Pops", "desc": "A cluster of tiny bubbles."}, {"id": "rb-blop", "key": "blop", "label": "Blop · Pops", "name": "Blop", "cat": "pops", "group": "Sound Lab · Pops", "desc": "A round mouth pop for playful motion graphics."}, {"id": "rb-balloon", "key": "balloon", "label": "Balloon · Pops", "name": "Balloon", "cat": "pops", "group": "Sound Lab · Pops", "desc": "A soft balloon pop without the harshness."}, {"id": "rb-sprout", "key": "sprout", "label": "Sprout · Pops", "name": "Sprout", "cat": "pops", "group": "Sound Lab · Pops", "desc": "A springy little pop for elements appearing."}, {"id": "rb-squeak", "key": "squeak", "label": "Squeak · Pops", "name": "Squeak", "cat": "pops", "group": "Sound Lab · Pops", "desc": "A soft rubber squeak for cute moments."}, {"id": "rb-burble", "key": "burble", "label": "Burble · Pops", "name": "Burble", "cat": "pops", "group": "Sound Lab · Pops", "desc": "A string of bubbles rising."}, {"id": "rb-herald", "key": "herald", "label": "Herald · Remates (stingers)", "name": "Herald", "cat": "stingers", "group": "Sound Lab · Remates (stingers)", "desc": "A short, bright brass-like fanfare."}, {"id": "rb-emblem", "key": "emblem", "label": "Emblem · Remates (stingers)", "name": "Emblem", "cat": "stingers", "group": "Sound Lab · Remates (stingers)", "desc": "A minimal piano-like sting for logos."}, {"id": "rb-verdict", "key": "verdict", "label": "Verdict · Remates (stingers)", "name": "Verdict", "cat": "stingers", "group": "Sound Lab · Remates (stingers)", "desc": "A dark, dramatic hit and chord."}, {"id": "rb-uplift", "key": "uplift", "label": "Uplift · Remates (stingers)", "name": "Uplift", "cat": "stingers", "group": "Sound Lab · Remates (stingers)", "desc": "A bright, uplifting chord swell."}, {"id": "rb-enigma", "key": "enigma", "label": "Enigma · Remates (stingers)", "name": "Enigma", "cat": "stingers", "group": "Sound Lab · Remates (stingers)", "desc": "A curious, unresolved sting."}, {"id": "rb-circuit", "key": "circuit", "label": "Circuit · Remates (stingers)", "name": "Circuit", "cat": "stingers", "group": "Sound Lab · Remates (stingers)", "desc": "A clean electronic logo sting."}, {"id": "rb-punchline", "key": "punchline", "label": "Punchline · Remates (stingers)", "name": "Punchline", "cat": "stingers", "group": "Sound Lab · Remates (stingers)", "desc": "A playful drum sting for comedic beats."}, {"id": "rb-finale", "key": "finale", "label": "Finale · Remates (stingers)", "name": "Finale", "cat": "stingers", "group": "Sound Lab · Remates (stingers)", "desc": "A warm, resolving chord to end a video."}, {"id": "rb-heartbeat", "key": "heartbeat", "label": "Heartbeat · Tensión", "name": "Heartbeat", "cat": "tension", "group": "Sound Lab · Tensión", "desc": "A slow, deep heartbeat for suspense."}, {"id": "rb-clockwork", "key": "clockwork", "label": "Clockwork · Tensión", "name": "Clockwork", "cat": "tension", "group": "Sound Lab · Tensión", "desc": "A steady clock tick that builds unease."}, {"id": "rb-unease", "key": "unease", "label": "Unease · Tensión", "name": "Unease", "cat": "tension", "group": "Sound Lab · Tensión", "desc": "A low, uneasy drone."}, {"id": "rb-stalk", "key": "stalk", "label": "Stalk · Tensión", "name": "Stalk", "cat": "tension", "group": "Sound Lab · Tensión", "desc": "A pulsing low bass for suspense."}, {"id": "rb-suspense", "key": "suspense", "label": "Suspense · Tensión", "name": "Suspense", "cat": "tension", "group": "Sound Lab · Tensión", "desc": "High, trembling tones that hang in the air."}, {"id": "rb-dread", "key": "dread", "label": "Dread · Tensión", "name": "Dread", "cat": "tension", "group": "Sound Lab · Tensión", "desc": "A slow, swelling dark breath."}, {"id": "rb-siren", "key": "siren", "label": "Siren · Tensión", "name": "Siren", "cat": "tension", "group": "Sound Lab · Tensión", "desc": "A distant, soft siren swell."}, {"id": "rb-countdown", "key": "countdown", "label": "Countdown · Tensión", "name": "Countdown", "cat": "tension", "group": "Sound Lab · Tensión", "desc": "Three beeps and a go."}];
  const byId = Object.fromEntries(CATALOG.map(s => [s.id, s]));
  let recipesP = null;
  function loadRecipes() {
    if (window.__RBSoundRecipes) return Promise.resolve(window.__RBSoundRecipes);
    if (!recipesP) {
      recipesP = new Promise((resolve, reject) => {
        const base = document.currentScript?.src || [...document.scripts].find(s => /rb-sounds\.js/.test(s.src))?.src || './rb-sounds.js';
        const el = document.createElement('script');
        el.src = base.replace(/rb-sounds\.js(\?.*)?$/, 'rb-sounds-recipes.js');
        el.onload = () => window.__RBSoundRecipes ? resolve(window.__RBSoundRecipes) : reject(new Error('recetas vacías'));
        el.onerror = () => { recipesP = null; reject(new Error('no cargó rb-sounds-recipes.js')); };
        document.head.appendChild(el);
      });
    }
    return recipesP;
  }
  const buffers = new Map();
  function bufferOf(id) {
    const rate = 48000;
    const s = byId[id];
    if (!s) return Promise.reject(new Error('sonido desconocido: ' + id));
    const key = id + ':' + rate;
    if (!buffers.has(key)) {
      const p = loadRecipes().then(R => renderSound(R[s.key], {}, { sampleRate: rate, variant: 0 }));
      p.catch(() => buffers.delete(key));
      buffers.set(key, p);
      if (buffers.size > 80) buffers.delete(buffers.keys().next().value);
    }
    return buffers.get(key);
  }
  function play(ac, destination, id, volume = 0.75) {
    if (!ac || !destination || !byId[id]) return false;
    bufferOf(id).then(buf => {
      const src = ac.createBufferSource();
      src.buffer = buf;
      const g = ac.createGain();
      g.gain.value = Math.max(0, Math.min(1.5, Number(volume) || 0)) * 1.6;
      src.connect(g); g.connect(destination);
      src.start();
    }).catch(err => console.warn('[Sound Lab]', err.message));
    return true;
  }
  // Prepara de antemano todos los sonidos "rb-..." que aparezcan en un texto/objeto (para exportar sin demoras)
  function preloadFrom(data) {
    let txt = '';
    try { txt = typeof data === 'string' ? data : JSON.stringify(data); } catch (_) { return Promise.resolve(); }
    const ids = [...new Set(txt.match(/rb-[a-z0-9-]+/g) || [])].filter(id => byId[id]);
    return Promise.all(ids.map(id => bufferOf(id).catch(() => null))).then(() => ids.length);
  }
  window.RBSounds = Object.freeze({ catalog: CATALOG, has: id => !!byId[id], byId, play, preloadFrom, bufferOf });
})();
