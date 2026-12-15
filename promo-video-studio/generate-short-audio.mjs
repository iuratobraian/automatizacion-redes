import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'promo-video-studio', 'audio');
fs.mkdirSync(OUT_DIR, { recursive: true });
const OUT_WAV = path.join(OUT_DIR, 'karen_short_15s_master.wav');

const SR = 48000;
const DURATION = 15.0;
const TOTAL_SAMPLES = Math.floor(SR * DURATION);
const L = new Float32Array(TOTAL_SAMPLES);
const R = new Float32Array(TOTAL_SAMPLES);

let seed = 882419;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
}
function midiToHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}
function addSample(idx, valL, valR) {
  if (idx < 0 || idx >= TOTAL_SAMPLES) return;
  L[idx] += valL;
  R[idx] += valR;
}

function addKick(tSec, gain = 0.46) {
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
    addSample(start + i, s, s);
  }
}

function addHat(tSec, gain = 0.065, open = false, pan = 0.15) {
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
    addSample(start + i, s * panL, s * panR);
  }
}

function addRim(tSec, gain = 0.11) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.08 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 54);
    const tone = Math.sin(2 * Math.PI * 860 * t) * 0.5 + Math.sin(2 * Math.PI * 1720 * t) * 0.25;
    const noise = rand() * 0.42 * Math.exp(-t * 85);
    const s = (tone + noise) * env * gain;
    addSample(start + i, s * 0.94, s * 1.06);
  }
}

function addPluck(tSec, midi, gain = 0.13, pan = 0) {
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
      addSample(start + i, s * panL, s * panR);
    }
  }
}

function addBassNote(tSec, durSec, midi, gain = 0.28, sidechain = true) {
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
    addSample(start + i, s, s);
  }
}

function addPadChord(tSec, durSec, midis, gain = 0.07) {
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
    addSample(start + i, sL * norm, sR * norm);
  }
}

function sfxSubImpact(tSec, gain = 0.56) {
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
    addSample(start + i, s, s);
  }
}

function sfxWhoosh(tSec, dur = 0.32, gain = 0.24, dir = 1) {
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
    addSample(start + i, s * panL, s * panR);
  }
}

function sfxTick(tSec, gain = 0.14, pitch = 2100) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.032 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 190);
    const s = (Math.sin(2 * Math.PI * pitch * t) * 0.7 + rand() * 0.3 * Math.exp(-t * 260)) * env * gain;
    addSample(start + i, s, s);
  }
}

function sfxNotifPing(tSec, midi = 86, gain = 0.15) {
  const start = Math.floor(tSec * SR);
  const hz = midiToHz(midi);
  const len = Math.floor(0.24 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 16) * Math.min(1, t / 0.002);
    const s = (Math.sin(2 * Math.PI * hz * t) * 0.8 + Math.sin(2 * Math.PI * hz * 2 * t) * 0.2) * env * gain;
    addSample(start + i, s * 1.05, s * 0.95);
  }
}

function sfxUiClick(tSec, gain = 0.28) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.045 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 165);
    const s = (Math.sin(2 * Math.PI * 2450 * t) * 0.45 + Math.sin(2 * Math.PI * 1180 * t) * 0.55 + rand() * 0.15 * Math.exp(-t * 320)) * env * gain;
    addSample(start + i, s, s);
  }
}

function sfxRiser(tSec, dur = 1.0, gain = 0.22) {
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
    addSample(start + i, s, s);
  }
}

function sfxLoadingOutro(startSec = 13.0, endSec = 14.45) {
  const notes = [69, 76, 81, 84, 88];
  const span = endSec - startSec;
  notes.forEach((m, idx) => {
    const t = startSec + (idx / notes.length) * span;
    const hz = midiToHz(m);
    const st = Math.floor(t * SR);
    const len = Math.floor(0.75 * SR);
    const pan = -0.35 + (idx / (notes.length - 1)) * 0.7;
    const panL = Math.cos((pan + 1) * Math.PI * 0.25);
    const panR = Math.sin((pan + 1) * Math.PI * 0.25);
    for (let i = 0; i < len; i++) {
      const tt = i / SR;
      const env = Math.exp(-tt * 4.5) * Math.min(1, tt / 0.025);
      const s = Math.sin(2 * Math.PI * hz * tt) * env * 0.095;
      addSample(st + i, s * panL, s * panR);
    }
  });
  const chord = [69, 76, 81, 88];
  const st = Math.floor(endSec * SR);
  const len = Math.floor(0.95 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 2.8) * Math.min(1, t / 0.012);
    let sL = 0, sR = 0;
    chord.forEach((m, k) => {
      const v = Math.sin(2 * Math.PI * midiToHz(m) * t);
      sL += v * (k % 2 === 0 ? 1.05 : 0.85);
      sR += v * (k % 2 === 0 ? 0.85 : 1.05);
    });
    const norm = (0.12 / chord.length) * env;
    addSample(st + i, sL * norm, sR * norm);
  }
}

// PHASE 1: URGENT HOOK & PAIN (0.00s - 4.80s)
sfxSubImpact(0.0, 0.56);
for (let i = 0; i < 16; i++) {
  const t = 0.24 + i * 0.24;
  if (t < 4.55) {
    sfxTick(t, i % 2 === 0 ? 0.13 : 0.08, i % 2 === 0 ? 2200 : 1750);
  }
}
sfxNotifPing(1.15, 88, 0.13);
sfxNotifPing(2.35, 91, 0.14);
sfxNotifPing(3.05, 89, 0.14);
sfxWhoosh(2.15, 0.30, 0.22, 1);
addBassNote(0.0, 4.5, 45, 0.16, false);
sfxRiser(3.75, 1.05, 0.22);

// PHASE 2: PIVOT & SOLUTION BEAT DROP (4.80s - 10.56s)
sfxSubImpact(4.80, 0.60);
const SOL_CHORDS = [
  { t: 4.80, dur: 1.92, bass: 45, pad: [57, 64, 67, 71], arp: [69, 72, 76, 79, 76, 72, 71, 67] },
  { t: 6.72, dur: 1.92, bass: 41, pad: [53, 60, 64, 69], arp: [65, 69, 72, 76, 72, 69, 64, 69] },
  { t: 8.64, dur: 1.92, bass: 38, pad: [50, 57, 60, 64], arp: [62, 65, 69, 72, 76, 72, 69, 65] }
];
for (const c of SOL_CHORDS) {
  addBassNote(c.t, c.dur, c.bass, 0.28, true);
  addPadChord(c.t, c.dur + 0.2, c.pad, 0.065);
  c.arp.forEach((m, idx) => {
    addPluck(c.t + idx * 0.24, m, 0.115, idx % 2 === 0 ? -0.35 : 0.35);
  });
}
for (let b = 0; b < 12; b++) {
  const bt = 4.80 + b * 0.48;
  addKick(bt, 0.44);
  addHat(bt + 0.24, 0.065, b % 4 === 3, b % 2 === 0 ? 0.25 : -0.25);
  addHat(bt + 0.12, 0.025, false, -0.15);
  if (b % 2 === 1) addRim(bt, 0.10);
}
sfxWhoosh(5.55, 0.28, 0.22, -1);
sfxUiClick(6.50, 0.28);
sfxNotifPing(6.65, 84, 0.14);
sfxWhoosh(7.85, 0.28, 0.22, 1);
sfxUiClick(8.60, 0.28);
sfxNotifPing(8.75, 88, 0.14);
sfxWhoosh(10.30, 0.32, 0.24, -1);

// PHASE 3: FREEDOM / TIME BACK (10.56s - 12.60s)
addPadChord(10.56, 2.5, [53, 60, 64, 69, 72], 0.075);
sfxNotifPing(10.70, 81, 0.15);
sfxNotifPing(11.18, 88, 0.13);
sfxWhoosh(12.28, 0.30, 0.20, 1);

// PHASE 4: CONTACTANOS CTA + DELICATE LOGO LOADING (12.60s - 15.00s)
sfxUiClick(12.92, 0.28);
sfxLoadingOutro(13.05, 14.42);

let peak = 0;
for (let i = 0; i < TOTAL_SAMPLES; i++) {
  if (i > TOTAL_SAMPLES - Math.floor(0.28 * SR)) {
    const rem = (TOTAL_SAMPLES - i) / (0.28 * SR);
    L[i] *= rem;
    R[i] *= rem;
  }
  L[i] = Math.tanh(L[i] * 1.18);
  R[i] = Math.tanh(R[i] * 1.18);
  const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
  if (a > peak) peak = a;
}
const normGain = peak > 0 ? 0.93 / peak : 1.0;

const dataBytes = TOTAL_SAMPLES * 4;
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
for (let i = 0; i < TOTAL_SAMPLES; i++) {
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * normGain)) * 32767), offset);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * normGain)) * 32767), offset + 2);
  offset += 4;
}

fs.writeFileSync(OUT_WAV, buf);
console.log(`🎵 15s Dynamic Master Audio generated: ${OUT_WAV} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
