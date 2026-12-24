import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'promo-video-studio', 'ks-nuevos-2026', 'audio');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SR = 48000;
let seed = 773195;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
};
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);

function makeBuf(dur) {
  const total = Math.floor(SR * dur);
  return { total, L: new Float32Array(total), R: new Float32Array(total) };
}
function add(b, i, vl, vr) {
  if (i >= 0 && i < b.total) { b.L[i] += vl; b.R[i] += vr; }
}

function saveWav(b, name) {
  let peak = 0;
  const tail = Math.floor(0.30 * SR);
  for (let i = 0; i < b.total; i++) {
    if (i > b.total - tail) {
      const r = (b.total - i) / tail;
      b.L[i] *= r; b.R[i] *= r;
    }
    b.L[i] = Math.tanh(b.L[i] * 1.15);
    b.R[i] = Math.tanh(b.R[i] * 1.15);
    peak = Math.max(peak, Math.abs(b.L[i]), Math.abs(b.R[i]));
  }
  const g = peak > 0 ? 0.92 / peak : 1;
  const bytes = b.total * 4;
  const out = Buffer.alloc(44 + bytes);
  out.write('RIFF', 0); out.writeUInt32LE(36 + bytes, 4); out.write('WAVE', 8);
  out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22);
  out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(bytes, 40);
  let o = 44;
  for (let i = 0; i < b.total; i++) {
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b.L[i] * g)) * 32767), o);
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b.R[i] * g)) * 32767), o + 2);
    o += 4;
  }
  const p = path.join(OUT_DIR, name);
  fs.writeFileSync(p, out);
  console.log(`🎵 Fresh music+SFX saved: ${p}`);
}

// Nu-Disco / Uplifting Electro-House instruments (D Major / B Minor: D, A, Bm, G)
function kick(b, t0, gain = 0.44) {
  const s0 = Math.floor(t0 * SR), len = Math.floor(0.24 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * (48 + 125 * Math.exp(-t * 50))) / SR;
    const v = (Math.sin(ph) * Math.exp(-t * 14) + Math.exp(-t * 280) * 0.22 * Math.sin(2 * Math.PI * 1500 * t)) * Math.min(1, t / 0.002) * gain;
    add(b, s0 + i, v, v);
  }
}

function clap(b, t0, gain = 0.14) {
  const s0 = Math.floor(t0 * SR), len = Math.floor(0.14 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const burst = (t < 0.012 ? 0.9 : t < 0.024 ? 0.6 : 1.0);
    const v = rand() * Math.exp(-t * 26) * burst * gain;
    add(b, s0 + i, v * 0.95, v * 1.05);
  }
}

function hat(b, t0, gain = 0.06, open = false) {
  const s0 = Math.floor(t0 * SR), len = Math.floor((open ? 0.18 : 0.05) * SR);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR, n = rand();
    const hp = n - 1.5 * p1 + 0.55 * p2; p2 = p1; p1 = n;
    const v = hp * Math.exp(-t * (open ? 19 : 70)) * gain;
    add(b, s0 + i, v * 0.85, v * 1.15);
  }
}

function funkyBass(b, t0, dur, midi, gain = 0.24) {
  const hz = midiHz(midi), s0 = Math.floor(t0 * SR), len = Math.floor(dur * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.006) * Math.exp(-t * 5.2) * Math.min(1, (dur - t) / 0.03);
    const s = (Math.sin(2 * Math.PI * hz * t) * 0.72 + Math.sin(2 * Math.PI * hz * 2 * t) * 0.28 + Math.sin(2 * Math.PI * hz * 3 * t) * 0.10 * Math.exp(-t * 14)) * env * gain;
    add(b, s0 + i, s, s);
  }
}

function rhodesChord(b, t0, dur, midis, gain = 0.11) {
  const s0 = Math.floor(t0 * SR), len = Math.floor(dur * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.012) * Math.exp(-t * 2.1) * Math.min(1, (dur - t) / 0.08);
    let sL = 0, sR = 0;
    midis.forEach((m, k) => {
      const hz = midiHz(m);
      const bell = Math.sin(2 * Math.PI * hz * 4 * t) * 0.14 * Math.exp(-t * 18);
      const v = Math.sin(2 * Math.PI * hz * t) + bell;
      sL += v * (k % 2 === 0 ? 1.1 : 0.85);
      sR += v * (k % 2 === 0 ? 0.85 : 1.1);
    });
    const norm = (gain / midis.length) * env;
    add(b, s0 + i, sL * norm, sR * norm);
  }
}

function marimbaLead(b, t0, midi, gain = 0.12, pan = 0) {
  const hz = midiHz(midi), s0 = Math.floor(t0 * SR), len = Math.floor(0.32 * SR);
  const pL = Math.cos((pan + 1) * Math.PI * 0.25), pR = Math.sin((pan + 1) * Math.PI * 0.25);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * 12);
    const s = (Math.sin(2 * Math.PI * hz * t) * 0.85 + Math.sin(2 * Math.PI * hz * 4 * t) * 0.15 * Math.exp(-t * 45)) * env * gain;
    add(b, s0 + i, s * pL, s * pR);
  }
}

// SFX
function impact(b, t0, gain = 0.50) {
  const s0 = Math.floor(t0 * SR), len = Math.floor(0.75 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * (36 + 78 * Math.exp(-t * 12))) / SR;
    const v = (Math.sin(ph) * Math.exp(-t * 4.0) + rand() * 0.14 * Math.exp(-t * 24)) * Math.min(1, t / 0.004) * gain;
    add(b, s0 + i, v, v);
  }
}

function whoosh(b, t0, dur = 0.28, gain = 0.22, dir = 1) {
  const s0 = Math.floor(t0 * SR), len = Math.floor(dur * SR);
  let lp = 0, hp = 0, prev = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len, env = Math.pow(Math.sin(Math.PI * u), 1.5);
    lp += (0.04 + 0.36 * Math.sin(Math.PI * u)) * (rand() - lp);
    hp = 0.92 * (hp + lp - prev); prev = lp;
    const pan = (u * 2 - 1) * 0.75 * dir;
    const s = hp * env * gain;
    add(b, s0 + i, s * Math.cos((pan + 1) * Math.PI * 0.25), s * Math.sin((pan + 1) * Math.PI * 0.25));
  }
}

function chaosPing(b, t0, midi = 86, gain = 0.16) {
  const hz = midiHz(midi), s0 = Math.floor(t0 * SR), len = Math.floor(0.18 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const s = (Math.sin(2 * Math.PI * hz * t) + Math.sin(2 * Math.PI * hz * 1.5 * t) * 0.3) * Math.exp(-t * 20) * Math.min(1, t / 0.002) * gain;
    add(b, s0 + i, s * 1.08, s * 0.92);
  }
}

function cashBell(b, t0, gain = 0.16) {
  chaosPing(b, t0, 88, gain);
  chaosPing(b, t0 + 0.07, 95, gain * 0.9);
}

function riser(b, t0, dur = 0.9, gain = 0.20) {
  const s0 = Math.floor(t0 * SR), len = Math.floor(dur * SR);
  let lp = 0, ph = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    ph += (2 * Math.PI * (220 + 780 * Math.pow(u, 1.8))) / SR;
    lp += (0.02 + 0.28 * u) * (rand() - lp);
    const s = (Math.sin(ph) * 0.35 + lp * 0.85) * Math.pow(u, 2.0) * Math.min(1, (1 - u) * 18) * gain;
    add(b, s0 + i, s, s);
  }
}

function logoRingOutro(b, startSec, endSec) {
  const notes = [69, 74, 78, 81, 86, 90]; // D major 9 luxury shimmer
  notes.forEach((m, idx) => {
    const t = startSec + (idx / notes.length) * (endSec - startSec);
    const hz = midiHz(m), s0 = Math.floor(t * SR), len = Math.floor(0.85 * SR);
    const pan = -0.35 + (idx / (notes.length - 1)) * 0.7;
    const pL = Math.cos((pan + 1) * Math.PI * 0.25), pR = Math.sin((pan + 1) * Math.PI * 0.25);
    for (let i = 0; i < len; i++) {
      const tt = i / SR;
      const s = Math.sin(2 * Math.PI * hz * tt) * Math.exp(-tt * 4.2) * Math.min(1, tt / 0.025) * 0.10;
      add(b, s0 + i, s * pL, s * pR);
    }
  });
  const chord = [69, 74, 81, 86];
  const s0 = Math.floor(endSec * SR), len = Math.floor(1.4 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR, env = Math.exp(-t * 2.2) * Math.min(1, t / 0.012);
    let sL = 0, sR = 0;
    chord.forEach((m, k) => {
      const v = Math.sin(2 * Math.PI * midiHz(m) * t);
      sL += v * (k % 2 === 0 ? 1.05 : 0.85);
      sR += v * (k % 2 === 0 ? 0.85 : 1.05);
    });
    add(b, s0 + i, (sL * 0.12 / chord.length) * env, (sR * 0.12 / chord.length) * env);
  }
}

// D Major Nu-Disco Chords (0.50s beat @ 120 BPM)
const CHORDS = [
  { bass: 38, oct: 50, pad: [62, 66, 69, 73], mel: [74, 78, 81, 78] }, // Dmaj7
  { bass: 45, oct: 57, pad: [64, 69, 73, 76], mel: [76, 81, 85, 81] }, // A6
  { bass: 47, oct: 59, pad: [62, 66, 71, 74], mel: [74, 78, 83, 78] }, // Bm7
  { bass: 43, oct: 55, pad: [62, 67, 71, 74], mel: [74, 79, 83, 79] }  // Gmaj7
];

function buildTrack(durSec, grooveStart, grooveEnd, outroStart, outroEnd, cutTimes, filename) {
  const b = makeBuf(durSec);

  // Chaos Hook (0.0 -> grooveStart)
  impact(b, 0.0, 0.52);
  [0.35, 0.85, 1.35, 1.85, 2.35, 2.85, 3.30].forEach((t, i) => {
    if (t < grooveStart - 0.5) chaosPing(b, t, 84 + (i % 3) * 2, 0.14);
  });
  riser(b, grooveStart - 0.95, 0.95, 0.22);

  // Uplifting Nu-Disco Groove (grooveStart -> grooveEnd)
  impact(b, grooveStart, 0.55);
  const totalBeats = Math.round((grooveEnd - grooveStart) / 0.5);
  for (let beat = 0; beat < totalBeats; beat++) {
    const bt = grooveStart + beat * 0.5;
    const ch = CHORDS[Math.floor(beat / 4) % 4];
    kick(b, bt, 0.42);
    hat(b, bt + 0.25, 0.06, beat % 4 === 3);
    if (beat % 2 === 1) clap(b, bt, 0.13);

    // Syncopated funky octave bass
    funkyBass(b, bt, 0.22, ch.bass, 0.24);
    funkyBass(b, bt + 0.25, 0.20, ch.oct, 0.17);

    // Rhodes stabs on bar start & beat 2.5
    if (beat % 4 === 0) {
      rhodesChord(b, bt, 1.3, ch.pad, 0.11);
      rhodesChord(b, bt + 1.25, 0.65, ch.pad, 0.08);
    }
    // Bright marimba riff
    marimbaLead(b, bt, ch.mel[beat % 4], 0.10, beat % 2 === 0 ? -0.35 : 0.35);
    if (beat % 2 === 0) marimbaLead(b, bt + 0.375, ch.mel[(beat + 1) % 4], 0.075, 0.25);
  }

  // Cuts & UI SFX
  cutTimes.forEach((ct, i) => {
    whoosh(b, ct - 0.14, 0.26, 0.20, i % 2 === 0 ? 1 : -1);
    if (i % 2 === 0) cashBell(b, ct + 0.05, 0.12);
    else chaosPing(b, ct + 0.04, 86, 0.13);
  });

  // Warm release pad into outro
  rhodesChord(b, grooveEnd, 2.5, CHORDS[0].pad, 0.12);
  whoosh(b, outroStart - 0.15, 0.28, 0.18, 1);
  logoRingOutro(b, outroStart + 0.1, outroEnd);

  saveWav(b, filename);
}

// 1. 24.0s Full Agency Master Track
buildTrack(
  24.0,
  4.0,
  17.0,
  20.0,
  23.2,
  [4.0, 6.2, 8.4, 10.6, 12.8, 15.0, 17.0, 19.2],
  'ks_nuevo_24s.wav'
);

// 2. 16.0s Fast Problem->Solution Track
buildTrack(
  16.0,
  4.0,
  11.5,
  13.2,
  15.3,
  [4.0, 6.5, 9.0, 11.5, 12.7],
  'ks_nuevo_16s.wav'
);
