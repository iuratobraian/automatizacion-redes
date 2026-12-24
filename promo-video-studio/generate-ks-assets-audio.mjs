import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'promo-video-studio', 'audio');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SR = 48000;
let seed = 442917;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
}
function midiToHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function createBuffer(durationSec) {
  const total = Math.floor(SR * durationSec);
  return { total, L: new Float32Array(total), R: new Float32Array(total) };
}

function addSample(b, idx, valL, valR) {
  if (idx < 0 || idx >= b.total) return;
  b.L[idx] += valL;
  b.R[idx] += valR;
}

function writeWav(b, filename, fadeTailSec = 0.28) {
  let peak = 0;
  const tailSamples = Math.floor(fadeTailSec * SR);
  for (let i = 0; i < b.total; i++) {
    if (i > b.total - tailSamples) {
      const rem = (b.total - i) / tailSamples;
      b.L[i] *= rem;
      b.R[i] *= rem;
    }
    b.L[i] = Math.tanh(b.L[i] * 1.15);
    b.R[i] = Math.tanh(b.R[i] * 1.15);
    const a = Math.max(Math.abs(b.L[i]), Math.abs(b.R[i]));
    if (a > peak) peak = a;
  }
  const normGain = peak > 0 ? 0.92 / peak : 1.0;
  const dataBytes = b.total * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  let offset = 44;
  for (let i = 0; i < b.total; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b.L[i] * normGain)) * 32767), offset);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b.R[i] * normGain)) * 32767), offset + 2);
    offset += 4;
  }
  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, buf);
  console.log(`🎵 Generated ${outPath} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
}

function addKick(b, tSec, gain = 0.44) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.24 * SR);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const freq = 46 + 115 * Math.exp(-t * 48);
    phase += (2 * Math.PI * freq) / SR;
    const env = Math.exp(-t * 15.5) * Math.min(1, t / 0.002);
    const click = Math.exp(-t * 300) * 0.22;
    const s = (Math.sin(phase) * env + click * Math.sin(2 * Math.PI * 1450 * t)) * gain;
    addSample(b, start + i, s, s);
  }
}

function addHat(b, tSec, gain = 0.065, open = false, pan = 0.15) {
  const start = Math.floor(tSec * SR);
  const decay = open ? 18 : 66;
  const len = Math.floor((open ? 0.20 : 0.055) * SR);
  let prev = 0, prev2 = 0;
  const panL = Math.cos((pan + 1) * Math.PI * 0.25);
  const panR = Math.sin((pan + 1) * Math.PI * 0.25);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const n = rand();
    const hp = n - 1.5 * prev + 0.55 * prev2;
    prev2 = prev; prev = n;
    const env = Math.exp(-t * decay) * Math.min(1, t / 0.001);
    const s = hp * env * gain;
    addSample(b, start + i, s * panL, s * panR);
  }
}

function addRim(b, tSec, gain = 0.10) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.08 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 54);
    const tone = Math.sin(2 * Math.PI * 860 * t) * 0.5 + Math.sin(2 * Math.PI * 1720 * t) * 0.25;
    const noise = rand() * 0.42 * Math.exp(-t * 85);
    const s = (tone + noise) * env * gain;
    addSample(b, start + i, s * 0.94, s * 1.06);
  }
}

function addPluck(b, tSec, midi, gain = 0.12, pan = 0) {
  const hz = midiToHz(midi);
  const len = Math.floor(0.45 * SR);
  const echoes = [
    { dt: 0, g: 1.0, p: pan },
    { dt: 0.36, g: 0.36, p: -pan * 0.85 - 0.3 }
  ];
  for (const e of echoes) {
    const start = Math.floor((tSec + e.dt) * SR);
    const panL = Math.cos((Math.max(-1, Math.min(1, e.p)) + 1) * Math.PI * 0.25);
    const panR = Math.sin((Math.max(-1, Math.min(1, e.p)) + 1) * Math.PI * 0.25);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const env = Math.exp(-t * 9.5) * Math.min(1, t / 0.003);
      const fm = Math.sin(2 * Math.PI * hz * 2 * t) * 0.9 * Math.exp(-t * 18);
      const s = (Math.sin(2 * Math.PI * hz * t + fm) * 0.82 + Math.sin(2 * Math.PI * hz * 3 * t) * 0.14 * Math.exp(-t * 22)) * env * gain * e.g;
      addSample(b, start + i, s * panL, s * panR);
    }
  }
}

function addBassNote(b, tSec, durSec, midi, gain = 0.27, sidechain = true) {
  const hz = midiToHz(midi);
  const start = Math.floor(tSec * SR);
  const len = Math.floor(durSec * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const attack = Math.min(1, t / 0.015);
    const release = Math.min(1, (durSec - t) / 0.05);
    const beatPos = (tSec + t) % 0.48;
    const sc = sidechain ? (0.30 + 0.70 * Math.min(1, beatPos / 0.14)) : 1.0;
    const s = (Math.sin(2 * Math.PI * hz * t) * 0.82 + Math.sin(2 * Math.PI * hz * 2 * t) * 0.20) * attack * release * sc * gain;
    addSample(b, start + i, s, s);
  }
}

function addPadChord(b, tSec, durSec, midis, gain = 0.068) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(durSec * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.sin(Math.PI * Math.min(1, t / 0.45) * 0.5) * Math.min(1, (durSec - t) / 0.55);
    let sL = 0, sR = 0;
    for (let k = 0; k < midis.length; k++) {
      const hz = midiToHz(midis[k]);
      const d1 = Math.sin(2 * Math.PI * (hz * 0.9985) * t);
      const d2 = Math.sin(2 * Math.PI * (hz * 1.0015) * t);
      sL += d1 * 0.7 + d2 * 0.3;
      sR += d2 * 0.7 + d1 * 0.3;
    }
    const norm = (gain / midis.length) * env;
    addSample(b, start + i, sL * norm, sR * norm);
  }
}

function sfxSubImpact(b, tSec, gain = 0.54) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.85 * SR);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const freq = 35 + 75 * Math.exp(-t * 11);
    phase += (2 * Math.PI * freq) / SR;
    const env = Math.exp(-t * 3.8) * Math.min(1, t / 0.005);
    const air = rand() * Math.exp(-t * 22) * 0.14;
    const s = (Math.sin(phase) * env + air) * gain;
    addSample(b, start + i, s, s);
  }
}

function sfxWhoosh(b, tSec, dur = 0.32, gain = 0.23, dir = 1) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(dur * SR);
  let lp = 0, hp = 0, prevIn = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.sin(Math.PI * u) * Math.pow(Math.sin(Math.PI * u), 0.75);
    const n = rand();
    const cutoff = 0.04 + 0.36 * Math.pow(Math.sin(Math.PI * u), 1.3);
    lp += cutoff * (n - lp);
    hp = 0.92 * (hp + lp - prevIn);
    prevIn = lp;
    const pan = (u * 2 - 1) * 0.8 * dir;
    const panL = Math.cos((pan + 1) * Math.PI * 0.25);
    const panR = Math.sin((pan + 1) * Math.PI * 0.25);
    const s = hp * env * gain;
    addSample(b, start + i, s * panL, s * panR);
  }
}

function sfxTick(b, tSec, gain = 0.13, pitch = 2100) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.032 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 190);
    const s = (Math.sin(2 * Math.PI * pitch * t) * 0.7 + rand() * 0.3 * Math.exp(-t * 260)) * env * gain;
    addSample(b, start + i, s, s);
  }
}

function sfxNotifPing(b, tSec, midi = 86, gain = 0.14) {
  const start = Math.floor(tSec * SR);
  const hz = midiToHz(midi);
  const len = Math.floor(0.24 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 16) * Math.min(1, t / 0.002);
    const s = (Math.sin(2 * Math.PI * hz * t) * 0.8 + Math.sin(2 * Math.PI * hz * 2 * t) * 0.2) * env * gain;
    addSample(b, start + i, s * 1.05, s * 0.95);
  }
}

function sfxUiClick(b, tSec, gain = 0.28) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.045 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 165);
    const s = (Math.sin(2 * Math.PI * 2450 * t) * 0.45 + Math.sin(2 * Math.PI * 1180 * t) * 0.55 + rand() * 0.15 * Math.exp(-t * 320)) * env * gain;
    addSample(b, start + i, s, s);
  }
}

function sfxRiser(b, tSec, dur = 1.0, gain = 0.21) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(dur * SR);
  let lp = 0, phase = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.pow(u, 2.0) * Math.min(1, (1 - u) * 20);
    const freq = 200 + 820 * Math.pow(u, 1.9);
    phase += (2 * Math.PI * freq) / SR;
    lp += (0.02 + 0.30 * u) * (rand() - lp);
    const s = (Math.sin(phase) * 0.35 + lp * 0.9) * env * gain;
    addSample(b, start + i, s, s);
  }
}

function sfxLoadingOutro(b, startSec, endSec, gainScale = 1.0) {
  const notes = [69, 72, 76, 79, 81, 84, 88];
  const span = endSec - startSec;
  notes.forEach((m, idx) => {
    const t = startSec + (idx / notes.length) * span;
    const hz = midiToHz(m);
    const st = Math.floor(t * SR);
    const len = Math.floor(0.95 * SR);
    const pan = -0.35 + (idx / (notes.length - 1)) * 0.7;
    const panL = Math.cos((pan + 1) * Math.PI * 0.25);
    const panR = Math.sin((pan + 1) * Math.PI * 0.25);
    for (let i = 0; i < len; i++) {
      const tt = i / SR;
      const env = Math.exp(-tt * 4.1) * Math.min(1, tt / 0.025);
      const s = (Math.sin(2 * Math.PI * hz * tt) * 0.8 + Math.sin(2 * Math.PI * hz * 2 * tt) * 0.14 * Math.exp(-tt * 8)) * env * 0.11 * gainScale;
      addSample(b, st + i, s * panL, s * panR);
    }
  });
  const chord = [69, 76, 81, 88];
  const st = Math.floor(endSec * SR);
  const len = Math.floor(1.45 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 2.2) * Math.min(1, t / 0.012);
    let sL = 0, sR = 0;
    chord.forEach((m, k) => {
      const hz = midiToHz(m);
      const v = Math.sin(2 * Math.PI * hz * t) + Math.sin(2 * Math.PI * hz * 2 * t) * 0.12 * Math.exp(-t * 6);
      sL += v * (k % 2 === 0 ? 1.05 : 0.85);
      sR += v * (k % 2 === 0 ? 0.85 : 1.05);
    });
    const norm = (0.14 * gainScale / chord.length) * env;
    addSample(b, st + i, sL * norm, sR * norm);
  }
}

// ==================== 1. 22s MASTER FULL-AGENCY AUDIO ====================
{
  const b = createBuffer(22.0);
  // Hook & Pain (0.00 - 4.80s)
  sfxSubImpact(b, 0.0, 0.56);
  for (let i = 0; i < 16; i++) {
    const t = 0.24 + i * 0.24;
    if (t < 4.55) sfxTick(b, t, i % 2 === 0 ? 0.13 : 0.08, i % 2 === 0 ? 2200 : 1750);
  }
  sfxNotifPing(b, 1.15, 88, 0.13);
  sfxWhoosh(b, 2.15, 0.30, 0.22, 1);
  sfxNotifPing(b, 2.85, 91, 0.13);
  addBassNote(b, 0.0, 4.5, 45, 0.16, false);
  sfxRiser(b, 3.75, 1.05, 0.22);

  // Beat Drop: 6-pillar KS Marketing Showcase + Client Panel (4.80s - 16.32s = 24 beats @ 0.48s)
  sfxSubImpact(b, 4.80, 0.60);
  const PROG = [
    { t: 4.80, dur: 1.92, bass: 45, pad: [57, 64, 67, 71], arp: [69, 72, 76, 79, 76, 72, 71, 67] },
    { t: 6.72, dur: 1.92, bass: 41, pad: [53, 60, 64, 69], arp: [65, 69, 72, 76, 72, 69, 64, 69] },
    { t: 8.64, dur: 1.92, bass: 38, pad: [50, 57, 60, 64], arp: [62, 65, 69, 72, 76, 72, 69, 65] },
    { t: 10.56, dur: 1.92, bass: 40, pad: [52, 59, 62, 67], arp: [64, 67, 71, 74, 71, 67, 64, 59] },
    { t: 12.48, dur: 1.92, bass: 45, pad: [57, 64, 67, 71], arp: [69, 72, 76, 79, 81, 79, 76, 72] },
    { t: 14.40, dur: 1.92, bass: 41, pad: [53, 60, 64, 69], arp: [65, 69, 72, 76, 79, 76, 72, 69] }
  ];
  for (const c of PROG) {
    addBassNote(b, c.t, c.dur, c.bass, 0.27, true);
    addPadChord(b, c.t, c.dur + 0.18, c.pad, 0.064);
    c.arp.forEach((m, idx) => addPluck(b, c.t + idx * 0.24, m, 0.11, idx % 2 === 0 ? -0.35 : 0.35));
  }
  for (let beat = 0; beat < 24; beat++) {
    const bt = 4.80 + beat * 0.48;
    addKick(b, bt, 0.42);
    addHat(b, bt + 0.24, 0.062, beat % 4 === 3, beat % 2 === 0 ? 0.25 : -0.25);
    addHat(b, bt + 0.12, 0.024, false, -0.15);
    if (beat % 2 === 1) addRim(b, bt, 0.095);
  }
  // Exact cuts for each of the 6 services + live panel proof
  [5.70, 7.20, 8.70, 10.20, 11.70, 13.20, 14.70].forEach((ct, i) => {
    sfxWhoosh(b, ct - 0.14, 0.28, 0.21, i % 2 === 0 ? 1 : -1);
    sfxNotifPing(b, ct + 0.04, 81 + (i % 4) * 2, 0.13);
  });
  sfxUiClick(b, 14.10, 0.28);
  sfxUiClick(b, 15.50, 0.28);

  // Release / Freedom (16.32s - 18.72s)
  sfxSubImpact(b, 16.32, 0.42);
  addPadChord(b, 16.32, 2.8, [53, 60, 64, 69, 72], 0.075);
  sfxNotifPing(b, 16.48, 81, 0.14);
  sfxWhoosh(b, 18.42, 0.30, 0.20, 1);

  // CTA + Delicate Logo Loading Outro (18.72s - 22.00s)
  sfxUiClick(b, 19.12, 0.28);
  sfxWhoosh(b, 19.45, 0.28, 0.18, -1);
  sfxLoadingOutro(b, 19.65, 21.30, 1.0);

  writeWav(b, 'karen_ks_master_22s.wav', 0.35);
}

// ==================== 2. 5s STANDALONE LOGO OUTRO SFX ====================
{
  const b = createBuffer(5.0);
  // Subtle warm pad swell behind the delicate loading ring
  addPadChord(b, 0.05, 4.7, [57, 64, 69, 76], 0.042);
  sfxWhoosh(b, 0.05, 0.45, 0.16, 1);
  sfxLoadingOutro(b, 0.35, 3.55, 1.35);
  writeWav(b, 'ks_logo_cierre_5s.wav', 0.45);
}
