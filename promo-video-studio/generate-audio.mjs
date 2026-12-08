import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'promo-video-studio', 'audio');
fs.mkdirSync(OUT_DIR, { recursive: true });
const OUT_WAV = path.join(OUT_DIR, 'karen_promo_master.wav');

const SR = 48000;
const DURATION = 40.0;
const TOTAL_SAMPLES = Math.floor(SR * DURATION);
const L = new Float32Array(TOTAL_SAMPLES);
const R = new Float32Array(TOTAL_SAMPLES);

// Deterministic PRNG for clean noise synthesis
let seed = 133791;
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

// 1. Minimal Tech Kick
function addKick(tSec, gain = 0.42) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.24 * SR);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const freq = 44 + 98 * Math.exp(-t * 42);
    phase += (2 * Math.PI * freq) / SR;
    const env = Math.exp(-t * 14.5) * Math.min(1, t / 0.0025);
    const click = Math.exp(-t * 280) * 0.18;
    const s = (Math.sin(phase) * env + click * Math.sin(2 * Math.PI * 1200 * t)) * gain;
    addSample(start + i, s, s);
  }
}

// 2. Crisp Minimal Hi-Hat / Tick
function addHat(tSec, gain = 0.06, open = false, pan = 0.12) {
  const start = Math.floor(tSec * SR);
  const decay = open ? 16 : 62;
  const len = Math.floor((open ? 0.22 : 0.06) * SR);
  let prev = 0;
  let prev2 = 0;
  const panL = Math.cos((pan + 1) * Math.PI * 0.25);
  const panR = Math.sin((pan + 1) * Math.PI * 0.25);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const n = rand();
    // Simple 2-pole high-pass
    const hp = n - 1.5 * prev + 0.55 * prev2;
    prev2 = prev;
    prev = n;
    const env = Math.exp(-t * decay) * Math.min(1, t / 0.0012);
    const s = hp * env * gain;
    addSample(start + i, s * panL, s * panR);
  }
}

// 3. Soft Tech Rim / Clap
function addRim(tSec, gain = 0.09) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.08 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 58);
    const tone = Math.sin(2 * Math.PI * 820 * t) * 0.5 + Math.sin(2 * Math.PI * 1640 * t) * 0.25;
    const noise = rand() * 0.35 * Math.exp(-t * 90);
    const s = (tone + noise) * env * gain;
    addSample(start + i, s * 0.92, s * 1.08);
  }
}

// 4. Glassy Minimalist Tech Pluck with Stereo Ping-Pong Delay
function addPluck(tSec, midi, gain = 0.13, pan = 0) {
  const hz = midiToHz(midi);
  const len = Math.floor(0.55 * SR);
  const echoes = [
    { dt: 0, g: 1.0, p: pan },
    { dt: 0.375, g: 0.38, p: -pan * 0.85 - 0.35 },
    { dt: 0.75, g: 0.15, p: pan * 0.7 + 0.3 }
  ];
  for (const e of echoes) {
    const start = Math.floor((tSec + e.dt) * SR);
    const panL = Math.cos((Math.max(-1, Math.min(1, e.p)) + 1) * Math.PI * 0.25);
    const panR = Math.sin((Math.max(-1, Math.min(1, e.p)) + 1) * Math.PI * 0.25);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const env = Math.exp(-t * 8.5) * Math.min(1, t / 0.004);
      const fm = Math.sin(2 * Math.PI * hz * 2 * t) * 0.85 * Math.exp(-t * 18);
      const s = (Math.sin(2 * Math.PI * hz * t + fm) * 0.8 + Math.sin(2 * Math.PI * hz * 3 * t) * 0.12 * Math.exp(-t * 22)) * env * gain * e.g;
      addSample(start + i, s * panL, s * panR);
    }
  }
}

// 5. Deep Warm Sidechained Sub-Bass
function addBassNote(tSec, durSec, midi, gain = 0.24, sidechain = true) {
  const hz = midiToHz(midi);
  const start = Math.floor(tSec * SR);
  const len = Math.floor(durSec * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const attack = Math.min(1, t / 0.025);
    const release = Math.min(1, (durSec - t) / 0.06);
    // Sidechain duck every 0.5s beat
    const beatPos = (tSec + t) % 0.5;
    const sc = sidechain ? (0.35 + 0.65 * Math.min(1, beatPos / 0.16)) : 1.0;
    const s = (Math.sin(2 * Math.PI * hz * t) * 0.85 + Math.sin(2 * Math.PI * hz * 2 * t) * 0.15) * attack * release * sc * gain;
    addSample(start + i, s, s);
  }
}

// 6. Lush Warm Ambient Pad
function addPadChord(tSec, durSec, midis, gain = 0.055) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(durSec * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.sin(Math.PI * Math.min(1, t / Math.max(0.4, durSec * 0.35)) * 0.5)
      * Math.min(1, (durSec - t) / Math.max(0.5, durSec * 0.28));
    let sL = 0, sR = 0;
    for (let k = 0; k < midis.length; k++) {
      const hz = midiToHz(midis[k]);
      const d1 = Math.sin(2 * Math.PI * (hz * 0.9985) * t);
      const d2 = Math.sin(2 * Math.PI * (hz * 1.0015) * t);
      const softHarm = Math.sin(2 * Math.PI * hz * 2 * t) * 0.12;
      sL += (d1 * 0.7 + d2 * 0.3 + softHarm);
      sR += (d2 * 0.7 + d1 * 0.3 + softHarm);
    }
    const norm = (gain / midis.length) * env;
    addSample(start + i, sL * norm, sR * norm);
  }
}

// ================= SFX LIBRARY =================

// A. Cinematic Sub Impact
function sfxSubImpact(tSec, gain = 0.52) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.95 * SR);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const freq = 34 + 62 * Math.exp(-t * 9.5);
    phase += (2 * Math.PI * freq) / SR;
    const env = Math.exp(-t * 3.4) * Math.min(1, t / 0.008);
    const air = rand() * Math.exp(-t * 18) * 0.12;
    const s = (Math.sin(phase) * env + air) * gain;
    addSample(start + i, s, s);
  }
}

// B. Smooth Stereo Whoosh (for cuts & slides)
function sfxWhoosh(tSec, dur = 0.42, gain = 0.22, dir = 1) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(dur * SR);
  let lp = 0;
  let hp = 0;
  let prevIn = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.sin(Math.PI * u) * Math.pow(Math.sin(Math.PI * u), 0.7);
    const n = rand();
    // Moving low-pass cutoff
    const cutoff = 0.03 + 0.32 * Math.pow(Math.sin(Math.PI * u), 1.4);
    lp += cutoff * (n - lp);
    hp = 0.92 * (hp + lp - prevIn);
    prevIn = lp;
    const pan = (u * 2 - 1) * 0.75 * dir;
    const panL = Math.cos((pan + 1) * Math.PI * 0.25);
    const panR = Math.sin((pan + 1) * Math.PI * 0.25);
    const s = hp * env * gain;
    addSample(start + i, s * panL, s * panR);
  }
}

// C. Tactile Apple/SaaS UI Click
function sfxUiClick(tSec, gain = 0.26) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(0.045 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 165);
    const s = (
      Math.sin(2 * Math.PI * 2400 * t) * 0.45 +
      Math.sin(2 * Math.PI * 1150 * t) * 0.55 +
      rand() * 0.15 * Math.exp(-t * 320)
    ) * env * gain;
    addSample(start + i, s, s);
  }
}

// D. Delicate Harmonic Pop / Chime
function sfxPopChime(tSec, midi = 81, gain = 0.18) {
  const start = Math.floor(tSec * SR);
  const hz = midiToHz(midi);
  const len = Math.floor(0.38 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 11.5) * Math.min(1, t / 0.004);
    const s = (
      Math.sin(2 * Math.PI * hz * t) * 0.75 +
      Math.sin(2 * Math.PI * hz * 1.5 * t) * 0.25 * Math.exp(-t * 16)
    ) * env * gain;
    addSample(start + i, s * 0.95, s * 1.05);
  }
}

// E. Smooth Airy Riser
function sfxRiser(tSec, dur = 0.95, gain = 0.18) {
  const start = Math.floor(tSec * SR);
  const len = Math.floor(dur * SR);
  let lp = 0;
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.pow(u, 2.2) * Math.min(1, (1 - u) * 18);
    const freq = 220 + 660 * Math.pow(u, 1.8);
    phase += (2 * Math.PI * freq) / SR;
    const n = rand();
    lp += (0.02 + 0.25 * u) * (n - lp);
    const s = (Math.sin(phase) * 0.35 + lp * 0.85) * env * gain;
    addSample(start + i, s * (1 - 0.2 * u), s * (0.8 + 0.2 * u));
  }
}

// F. Delicate Logo Loading Shimmer (34.6s -> 38.3s) + Pure Completion Chime (38.3s)
function sfxLoadingOutro(startSec = 34.6, endSec = 38.3) {
  // Subtle crystalline ascending arpeggio pulses matching the delicate ring trace
  const notes = [69, 72, 76, 79, 81, 84, 88]; // A4, C5, E5, G5, A5, C6, E6
  const span = endSec - startSec;
  notes.forEach((m, idx) => {
    const t = startSec + (idx / notes.length) * span;
    const hz = midiToHz(m);
    const st = Math.floor(t * SR);
    const len = Math.floor(0.9 * SR);
    const pan = -0.35 + (idx / (notes.length - 1)) * 0.7;
    const panL = Math.cos((pan + 1) * Math.PI * 0.25);
    const panR = Math.sin((pan + 1) * Math.PI * 0.25);
    for (let i = 0; i < len; i++) {
      const tt = i / SR;
      const env = Math.exp(-tt * 4.2) * Math.min(1, tt / 0.03);
      const s = (Math.sin(2 * Math.PI * hz * tt) * 0.8 + Math.sin(2 * Math.PI * hz * 2 * tt) * 0.14 * Math.exp(-tt * 8)) * env * 0.085;
      addSample(st + i, s * panL, s * panR);
    }
  });

  // Gentle completion harmonic chord when loading ring completes at 38.3s
  const chord = [69, 76, 81, 88]; // Pure A-major/open fifth luxury bell
  const st = Math.floor(endSec * SR);
  const len = Math.floor(1.65 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 2.1) * Math.min(1, t / 0.015);
    let sL = 0, sR = 0;
    chord.forEach((m, k) => {
      const hz = midiToHz(m);
      const v = Math.sin(2 * Math.PI * hz * t) + Math.sin(2 * Math.PI * hz * 2 * t) * 0.12 * Math.exp(-t * 6);
      sL += v * (k % 2 === 0 ? 1.05 : 0.85);
      sR += v * (k % 2 === 0 ? 0.85 : 1.05);
    });
    const norm = (0.11 / chord.length) * env;
    addSample(st + i, sL * norm, sR * norm);
  }
}

// ================= COMPOSE MUSIC BED (120 BPM, 20 BARS = 40.0s) =================
// Chord progression (each bar = 2.0s)
const PROG = [
  { bass: 45, pad: [57, 64, 67, 71], arp: [69, 72, 76, 79, 76, 72, 71, 67] }, // Am9
  { bass: 41, pad: [53, 60, 64, 69], arp: [65, 69, 72, 76, 72, 69, 64, 69] }, // Fmaj7
  { bass: 38, pad: [50, 57, 60, 64], arp: [62, 65, 69, 72, 76, 72, 69, 65] }, // Dm9
  { bass: 40, pad: [52, 59, 62, 67], arp: [64, 67, 71, 74, 71, 67, 64, 59] }  // Em7
];

for (let bar = 0; bar < 20; bar++) {
  const barT = bar * 2.0;
  const ch = PROG[bar % 4];

  // Ambient Pad (bars 0..17, gentle fade on bar 17)
  if (bar <= 17) {
    const padGain = bar === 17 ? 0.045 : (bar < 2 ? 0.05 : 0.062);
    addPadChord(barT, bar === 17 ? 3.2 : 2.15, ch.pad, padGain);
  }

  // Sub-Bass (bars 2..15 = 4.0s..32.0s)
  if (bar >= 2 && bar <= 15) {
    const isDrop = bar === 15;
    addBassNote(barT, isDrop ? 1.8 : 1.95, ch.bass, isDrop ? 0.18 : 0.24, !isDrop);
  }

  // Minimal Tech Beat (bars 2..14 = 4.0s..30.0s)
  if (bar >= 2 && bar <= 14) {
    for (let beat = 0; beat < 4; beat++) {
      const bt = barT + beat * 0.5;
      addKick(bt, 0.36);
      // Offbeat crisp hat
      addHat(bt + 0.25, 0.055, beat === 3, beat % 2 === 0 ? 0.25 : -0.25);
      // Subtle 16th ghost ticks
      addHat(bt + 0.125, 0.02, false, -0.15);
      if (beat === 1 || beat === 3) {
        addRim(bt, 0.075);
      }
    }
  }

  // Glassy Tech Arpeggio Plucks (bars 0..15)
  if (bar <= 15) {
    const arpGain = bar < 2 ? 0.075 : (bar === 15 ? 0.06 : 0.105);
    for (let step = 0; step < 8; step++) {
      // Leave delicate breathing space on some steps
      if (bar < 2 && step % 2 === 1) continue;
      if (bar === 15 && step > 3) continue;
      const st = barT + step * 0.25;
      const pan = (step % 2 === 0 ? -0.35 : 0.35);
      addPluck(st, ch.arp[step], arpGain, pan);
    }
  }
}

// ================= LAYER FRAME-EXACT SFX =================
// Intro (0.0 - 4.0s)
sfxSubImpact(0.0, 0.48);
sfxPopChime(0.95, 81, 0.14);
sfxWhoosh(3.65, 0.42, 0.22, 1);

// 4 Services Showcase (4.0, 6.0, 8.0, 10.0s)
sfxPopChime(4.02, 76, 0.16);
sfxWhoosh(5.70, 0.36, 0.19, -1);
sfxPopChime(6.02, 79, 0.16);
sfxWhoosh(7.70, 0.36, 0.19, 1);
sfxPopChime(8.02, 81, 0.16);
sfxWhoosh(9.70, 0.36, 0.19, -1);
sfxPopChime(10.02, 84, 0.16);

// Bridge to Client Panel (12.0s)
sfxRiser(11.05, 0.95, 0.17);
sfxSubImpact(12.0, 0.50);
sfxPopChime(12.15, 88, 0.15);
sfxWhoosh(14.68, 0.40, 0.21, 1);

// Client Panel: Metrics & Objectives (15.0 - 21.0s)
sfxUiClick(16.40, 0.28);
sfxPopChime(16.65, 81, 0.15);
sfxUiClick(18.80, 0.26);
sfxPopChime(19.05, 84, 0.14);
sfxWhoosh(20.68, 0.40, 0.21, -1);

// Client Panel: Calendar (21.0 - 26.0s)
sfxUiClick(22.70, 0.28);
sfxPopChime(22.95, 86, 0.15);
sfxWhoosh(25.68, 0.40, 0.21, 1);

// Client Panel: DMs AI & Ecosystem (26.0 - 31.0s)
sfxUiClick(27.90, 0.28);
sfxPopChime(28.15, 88, 0.16);
sfxRiser(30.05, 0.95, 0.17);

// CTA "Contactanos" (31.0 - 34.5s)
sfxSubImpact(31.0, 0.50);
sfxUiClick(33.05, 0.28);
sfxPopChime(33.15, 84, 0.16);
sfxWhoosh(34.20, 0.42, 0.18, 1);

// Delicate Logo Loading Outro (34.5 - 40.0s)
sfxLoadingOutro(34.65, 38.25);

// ================= MASTER SOFT LIMITING & FADE OUT =================
let peak = 0;
for (let i = 0; i < TOTAL_SAMPLES; i++) {
  // Clean 0.35s tail fade at end
  if (i > TOTAL_SAMPLES - Math.floor(0.45 * SR)) {
    const rem = (TOTAL_SAMPLES - i) / (0.45 * SR);
    L[i] *= rem;
    R[i] *= rem;
  }
  // Soft tanh saturation for warm mastering
  L[i] = Math.tanh(L[i] * 1.15);
  R[i] = Math.tanh(R[i] * 1.15);
  const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
  if (a > peak) peak = a;
}

const normGain = peak > 0 ? 0.92 / peak : 1.0;

// Write 16-bit Stereo WAV
const dataBytes = TOTAL_SAMPLES * 4;
const buf = Buffer.alloc(44 + dataBytes);
buf.write('RIFF', 0);
buf.writeUInt32LE(36 + dataBytes, 4);
buf.write('WAVE', 8);
buf.write('fmt ', 12);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20); // PCM
buf.writeUInt16LE(2, 22); // Stereo
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write('data', 36);
buf.writeUInt32LE(dataBytes, 40);

let offset = 44;
for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const sL = Math.max(-1, Math.min(1, L[i] * normGain));
  const sR = Math.max(-1, Math.min(1, R[i] * normGain));
  buf.writeInt16LE(Math.round(sL * 32767), offset);
  buf.writeInt16LE(Math.round(sR * 32767), offset + 2);
  offset += 4;
}

fs.writeFileSync(OUT_WAV, buf);
console.log(`🎵 Master tech-minimalist audio + SFX generated: ${OUT_WAV} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
