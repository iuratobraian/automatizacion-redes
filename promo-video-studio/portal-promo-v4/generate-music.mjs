import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const BASE = path.resolve(process.cwd(), 'promo-video-studio', 'portal-promo-v4');
const AUDIO_DIR = path.join(BASE, 'audio');
const timeline = JSON.parse(fs.readFileSync(path.join(BASE, 'timeline.json'), 'utf8'));
const DURATION = timeline.totalDuration;
const SR = 48000;
const TOTAL = Math.ceil(SR * DURATION);
const L = new Float32Array(TOTAL);
const R = new Float32Array(TOTAL);

let seed = 918273;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
}
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
function add(i, vl, vr) {
  if (i >= 0 && i < TOTAL) { L[i] += vl; R[i] += vr; }
}

// Fresh 122 BPM Nu-Disco / Uplifting Corporate-House groove in D Major / B Minor
const BPM = 122;
const BEAT = 60 / BPM; // ~0.4918s

function addKick(t0, gain = 0.44) {
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(0.24 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = 48 + 118 * Math.exp(-t * 46);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.exp(-t * 14) * Math.min(1, t / 0.002);
    const click = Math.exp(-t * 290) * 0.20;
    const v = (Math.sin(ph) * env + click * Math.sin(2 * Math.PI * 1400 * t)) * gain;
    add(s0 + i, v, v);
  }
}

function addSnapClap(t0, gain = 0.16) {
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(0.13 * SR);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const n = rand();
    const hp = n - 1.35 * p1 + 0.48 * p2;
    p2 = p1; p1 = n;
    const snap = Math.sin(2 * Math.PI * 1950 * t) * Math.exp(-t * 80) * 0.35;
    const env = Math.exp(-t * 30) * Math.min(1, t / 0.0012);
    add(s0 + i, (hp * 0.8 + snap) * env * gain * 0.96, (hp * 0.8 + snap) * env * gain * 1.04);
  }
}

function addShaker(t0, gain = 0.055, open = false, pan = 0.2) {
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor((open ? 0.16 : 0.045) * SR);
  let p1 = 0, p2 = 0;
  const pl = Math.cos((pan + 1) * Math.PI * 0.25);
  const pr = Math.sin((pan + 1) * Math.PI * 0.25);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const n = rand();
    const hp = n - 1.65 * p1 + 0.68 * p2;
    p2 = p1; p1 = n;
    const env = Math.exp(-t * (open ? 18 : 74)) * Math.min(1, t / 0.001);
    add(s0 + i, hp * env * gain * pl, hp * env * gain * pr);
  }
}

// Bouncy Nu-Disco octave bass
function addFunkBass(t0, dur, midi, gain = 0.26) {
  const hz = midiHz(midi);
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(dur * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const atk = Math.min(1, t / 0.008);
    const rel = Math.min(1, (dur - t) / 0.04);
    const bright = Math.exp(-t * 9);
    const v = (Math.sin(2 * Math.PI * hz * t) * 0.74 + Math.sin(2 * Math.PI * hz * 2 * t) * (0.20 + bright * 0.25) + Math.sin(2 * Math.PI * hz * 3 * t) * bright * 0.12) * atk * rel * gain;
    add(s0 + i, v, v);
  }
}

// Warm Rhodes / Electric Piano Stab Chord
function addRhodesChord(t0, dur, midis, gain = 0.075, pan = 0) {
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(dur * SR);
  const pl = Math.cos((pan + 1) * Math.PI * 0.25);
  const pr = Math.sin((pan + 1) * Math.PI * 0.25);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.008) * Math.exp(-t * 3.2) * Math.min(1, (dur - t) / 0.05);
    const bell = Math.exp(-t * 16);
    let s = 0;
    for (let k = 0; k < midis.length; k++) {
      const hz = midiHz(midis[k]);
      s += (Math.sin(2 * Math.PI * hz * t) * 0.72 + Math.sin(2 * Math.PI * hz * 2 * t) * 0.18 + Math.sin(2 * Math.PI * hz * 7 * t) * 0.06 * bell) / midis.length;
    }
    const trem = 0.88 + 0.12 * Math.sin(2 * Math.PI * 4.5 * t);
    add(s0 + i, s * env * trem * gain * pl, s * env * trem * gain * pr);
  }
}

function addWhoosh(tCenter, dur = 0.48, gain = 0.18) {
  const s0 = Math.floor((tCenter - dur * 0.65) * SR);
  const len = Math.floor(dur * SR);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const p = i / len;
    const env = Math.sin(Math.PI * p) ** 1.6;
    lp += (0.04 + 0.46 * p) * (rand() - lp);
    add(s0 + i, lp * env * gain * (1 - p * 0.3), lp * env * gain * (0.7 + p * 0.3));
  }
}

function addChimeClick(t0, gain = 0.30) {
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(0.08 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 82) * Math.min(1, t / 0.001);
    const v = (Math.sin(2 * Math.PI * 1480 * t) * 0.55 + Math.sin(2 * Math.PI * 2217 * t) * 0.4) * env * gain;
    add(s0 + i, v, v);
  }
}

// Uplifting D Major / B Minor progression: Bm7 -> Gmaj7 -> Dmaj7 -> A6
const PROG = [
  { bass: 47, chord: [59, 62, 66, 69] }, // Bm7
  { bass: 43, chord: [55, 59, 62, 66] }, // Gmaj7
  { bass: 50, chord: [62, 66, 69, 73] }, // Dmaj7
  { bass: 45, chord: [57, 61, 64, 66] }  // A6
];

const barDur = BEAT * 4;
const totalBars = Math.ceil(DURATION / barDur);
for (let bar = 0; bar < totalBars; bar++) {
  const tBar = bar * barDur;
  const ch = PROG[bar % PROG.length];

  // Syncopated Rhodes stabs (1, 2.5, 4)
  addRhodesChord(tBar, BEAT * 1.4, ch.chord, 0.095, -0.25);
  addRhodesChord(tBar + BEAT * 1.5, BEAT * 1.1, ch.chord, 0.085, 0.28);
  addRhodesChord(tBar + BEAT * 3.0, BEAT * 0.95, ch.chord, 0.075, -0.18);

  // Bouncy octave bassline
  addFunkBass(tBar, BEAT * 0.45, ch.bass, 0.26);
  addFunkBass(tBar + BEAT * 0.5, BEAT * 0.4, ch.bass + 12, 0.18);
  addFunkBass(tBar + BEAT * 1.5, BEAT * 0.45, ch.bass, 0.25);
  addFunkBass(tBar + BEAT * 2.0, BEAT * 0.45, ch.bass, 0.26);
  addFunkBass(tBar + BEAT * 2.5, BEAT * 0.4, ch.bass + 12, 0.19);
  addFunkBass(tBar + BEAT * 3.5, BEAT * 0.42, ch.bass + 7, 0.20);

  for (let b = 0; b < 4; b++) {
    const tb = tBar + b * BEAT;
    addKick(tb, 0.42);
    if (b === 1 || b === 3) addSnapClap(tb, 0.15);
    addShaker(tb + BEAT * 0.5, 0.068, true, b % 2 === 0 ? 0.3 : -0.3);
    addShaker(tb + BEAT * 0.25, 0.036, false, -0.35);
    addShaker(tb + BEAT * 0.75, 0.036, false, 0.35);
  }
}

for (let i = 1; i < timeline.scenes.length; i++) {
  addWhoosh(timeline.scenes[i].start, 0.48, 0.18);
}
const cta = timeline.scenes[timeline.scenes.length - 1];
addChimeClick(Math.max(cta.start + 1.0, cta.speechEnd - 0.15), 0.32);
addWhoosh(cta.speechEnd + 0.18, 0.46, 0.18);

// Smooth fade out
const fadeStart = Math.floor((DURATION - 1.0) * SR);
for (let i = fadeStart; i < TOTAL; i++) {
  const p = 1 - (i - fadeStart) / Math.max(1, TOTAL - fadeStart);
  L[i] *= p * p; R[i] *= p * p;
}

const musicWav = path.join(AUDIO_DIR, 'music_bed.wav');
const buf = Buffer.alloc(44 + TOTAL * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + TOTAL * 4, 4);
buf.write('WAVE', 8); buf.write('fmt ', 12);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(TOTAL * 4, 40);
for (let i = 0; i < TOTAL; i++) {
  buf.writeInt16LE(Math.round(Math.max(-0.98, Math.min(0.98, Math.tanh(L[i] * 0.92))) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-0.98, Math.min(0.98, Math.tanh(R[i] * 0.92))) * 32767), 44 + i * 4 + 2);
}
fs.writeFileSync(musicWav, buf);

const voWav = path.join(AUDIO_DIR, 'voiceover_master.wav');
const masterWav = path.join(AUDIO_DIR, 'promo_master.wav');
const filter = [
  '[0:a]volume=0.30[mus]',
  '[1:a]volume=1.22,asplit=2[vo_sc][vo_mix]',
  '[mus][vo_sc]sidechaincompress=threshold=0.035:ratio=5:attack=15:release=270:makeup=1[mus_duck]',
  '[mus_duck][vo_mix]amix=inputs=2:normalize=0:dropout_transition=0,loudnorm=I=-14:TP=-1.2:LRA=9[out]'
].join(';');

execFileSync('ffmpeg', [
  '-y', '-i', musicWav, '-i', voWav,
  '-filter_complex', filter,
  '-map', '[out]',
  '-t', String(DURATION),
  '-ar', '48000', '-ac', '2',
  masterWav
], { stdio: 'pipe' });

console.log(`✅ v4 Master audio ready (Zephyr VO + 122 BPM Nu-Disco + -14 LUFS) → ${masterWav}`);
