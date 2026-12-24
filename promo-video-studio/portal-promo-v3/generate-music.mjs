import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const BASE = path.resolve(process.cwd(), 'promo-video-studio', 'portal-promo-v3');
const AUDIO_DIR = path.join(BASE, 'audio');
const timeline = JSON.parse(fs.readFileSync(path.join(BASE, 'timeline.json'), 'utf8'));
const DURATION = timeline.totalDuration;
const SR = 48000;
const TOTAL = Math.ceil(SR * DURATION);
const L = new Float32Array(TOTAL);
const R = new Float32Array(TOTAL);

let seed = 731905;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 4294967296) * 2 - 1;
}
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
function add(i, vl, vr) {
  if (i >= 0 && i < TOTAL) { L[i] += vl; R[i] += vr; }
}

const BPM = 128;
const BEAT = 60 / BPM; // 0.46875s

function addKick(t0, gain = 0.48) {
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(0.24 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = 46 + 135 * Math.exp(-t * 50);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.exp(-t * 15) * Math.min(1, t / 0.002);
    const click = Math.exp(-t * 320) * 0.24;
    const v = (Math.sin(ph) * env + click * Math.sin(2 * Math.PI * 1600 * t)) * gain;
    add(s0 + i, v, v);
  }
}

function addClap(t0, gain = 0.16) {
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(0.14 * SR);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const n = rand();
    const hp = n - 1.3 * p1 + 0.45 * p2;
    p2 = p1; p1 = n;
    const burst = t < 0.025 ? (0.65 + 0.35 * Math.sin(t * 750)) : 1;
    const env = Math.exp(-t * 28) * burst * Math.min(1, t / 0.0015);
    add(s0 + i, hp * env * gain * 0.95, hp * env * gain * 1.05);
  }
}

function addHat(t0, gain = 0.072, open = false, pan = 0.2) {
  const s0 = Math.floor(t0 * SR);
  const decay = open ? 15 : 68;
  const len = Math.floor((open ? 0.2 : 0.05) * SR);
  let p1 = 0, p2 = 0;
  const pl = Math.cos((pan + 1) * Math.PI * 0.25);
  const pr = Math.sin((pan + 1) * Math.PI * 0.25);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const n = rand();
    const hp = n - 1.6 * p1 + 0.62 * p2;
    p2 = p1; p1 = n;
    const env = Math.exp(-t * decay) * Math.min(1, t / 0.001);
    const v = hp * env * gain;
    add(s0 + i, v * pl, v * pr);
  }
}

function addBass(t0, dur, midi, gain = 0.28) {
  const hz = midiHz(midi);
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(dur * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const atk = Math.min(1, t / 0.012);
    const rel = Math.min(1, (dur - t) / 0.045);
    const bpos = (t0 + t) % BEAT;
    const sc = 0.30 + 0.70 * Math.min(1, bpos / 0.14);
    const v = (Math.sin(2 * Math.PI * hz * t) * 0.76 + Math.sin(2 * Math.PI * hz * 2 * t) * 0.24 + Math.tanh(Math.sin(2 * Math.PI * hz * t) * 1.7) * 0.14) * atk * rel * sc * gain;
    add(s0 + i, v, v);
  }
}

function addPluck(t0, midi, gain = 0.105, pan = 0) {
  const hz = midiHz(midi);
  const len = Math.floor(0.38 * SR);
  const taps = [
    { dt: 0, g: 1.0, p: pan },
    { dt: BEAT * 0.75, g: 0.34, p: -pan * 0.85 }
  ];
  for (const tp of taps) {
    const s0 = Math.floor((t0 + tp.dt) * SR);
    const pl = Math.cos((Math.max(-1, Math.min(1, tp.p)) + 1) * Math.PI * 0.25);
    const pr = Math.sin((Math.max(-1, Math.min(1, tp.p)) + 1) * Math.PI * 0.25);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const env = Math.exp(-t * 10.5) * Math.min(1, t / 0.0025);
      const fm = Math.sin(2 * Math.PI * hz * 2 * t) * 1.15 * Math.exp(-t * 18);
      const v = (Math.sin(2 * Math.PI * hz * t + fm) * 0.8 + Math.sin(2 * Math.PI * hz * 3 * t) * 0.18 * Math.exp(-t * 24)) * env * gain * tp.g;
      add(s0 + i, v * pl, v * pr);
    }
  }
}

function addPad(t0, dur, midis, gain = 0.05) {
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(dur * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.25) * Math.min(1, (dur - t) / 0.35);
    const bpos = (t0 + t) % BEAT;
    const sc = 0.55 + 0.45 * Math.min(1, bpos / 0.16);
    let sl = 0, sr = 0;
    for (let k = 0; k < midis.length; k++) {
      const hz = midiHz(midis[k]);
      sl += Math.sin(2 * Math.PI * hz * 0.997 * t) * 0.35;
      sr += Math.sin(2 * Math.PI * hz * 1.003 * t) * 0.35;
    }
    add(s0 + i, sl * env * sc * gain, sr * env * sc * gain);
  }
}

function addWhoosh(tCenter, dur = 0.52, gain = 0.19) {
  const s0 = Math.floor((tCenter - dur * 0.65) * SR);
  const len = Math.floor(dur * SR);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const p = i / len;
    const env = Math.sin(Math.PI * p) ** 1.6;
    const alpha = 0.04 + 0.45 * p;
    lp += alpha * (rand() - lp);
    const v = lp * env * gain;
    add(s0 + i, v * (1 - p * 0.35), v * (0.65 + p * 0.35));
  }
}

function addImpact(t0, gain = 0.30) {
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(0.9 * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const f = 38 + 90 * Math.exp(-t * 10);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.exp(-t * 3.9) * Math.min(1, t / 0.004);
    const v = Math.sin(ph) * env * gain;
    add(s0 + i, v, v);
  }
}

// Crisp UI click SFX when cursor taps Contactanos / tabs
function addUiClick(t0, gain = 0.28) {
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(0.065 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const env = Math.exp(-t * 95) * Math.min(1, t / 0.001);
    const chime = Math.sin(2 * Math.PI * 1320 * t) * 0.55 + Math.sin(2 * Math.PI * 2640 * t) * 0.35;
    const snap = Math.sin(2 * Math.PI * 380 * t) * Math.exp(-t * 180) * 0.4;
    const v = (chime + snap) * env * gain;
    add(s0 + i, v, v);
  }
}

const CHORDS = [
  { bass: 45, pad: [57, 60, 64, 67], arp: [69, 72, 76, 79] }, // Am7
  { bass: 41, pad: [53, 57, 60, 64], arp: [65, 69, 72, 76] }, // Fmaj7
  { bass: 48, pad: [60, 64, 67, 71], arp: [72, 76, 79, 83] }, // Cmaj7
  { bass: 43, pad: [55, 59, 62, 67], arp: [67, 71, 74, 79] }  // G6
];

const barDur = BEAT * 4;
const totalBars = Math.ceil(DURATION / barDur);
for (let bar = 0; bar < totalBars; bar++) {
  const tBar = bar * barDur;
  const ch = CHORDS[bar % CHORDS.length];
  addPad(tBar, barDur, ch.pad, 0.048);
  addBass(tBar, BEAT * 1.9, ch.bass, 0.26);
  addBass(tBar + BEAT * 2, BEAT * 1.9, ch.bass, 0.26);
  for (let b = 0; b < 4; b++) {
    const tb = tBar + b * BEAT;
    addKick(tb, 0.44);
    if (b === 1 || b === 3) addClap(tb, 0.15);
    addHat(tb + BEAT * 0.5, 0.072, true, b % 2 === 0 ? 0.25 : -0.25);
    addHat(tb + BEAT * 0.25, 0.038, false, -0.35);
    addHat(tb + BEAT * 0.75, 0.038, false, 0.35);
    const noteA = ch.arp[(b * 2) % ch.arp.length];
    const noteB = ch.arp[(b * 2 + 1) % ch.arp.length];
    addPluck(tb, noteA, 0.09, (b % 2 === 0 ? -0.35 : 0.35));
    addPluck(tb + BEAT * 0.5, noteB, 0.075, (b % 2 === 0 ? 0.35 : -0.35));
  }
}

// Transition SFX aligned to exact scene cuts
addImpact(0.02, 0.34);
for (let i = 1; i < timeline.scenes.length; i++) {
  const cut = timeline.scenes[i].start;
  addWhoosh(cut, 0.50, 0.18);
  addImpact(cut, 0.26);
}

// UI Click SFX on CTA Contactanos button tap + outro logo hit
const cta = timeline.scenes[timeline.scenes.length - 1];
const clickTime = Math.max(cta.start + 1.0, cta.speechEnd - 0.15);
addUiClick(clickTime, 0.32);
addWhoosh(cta.speechEnd + 0.18, 0.48, 0.18);
addImpact(cta.speechEnd + 0.18, 0.32);

// Fade out over last 1.0s
const fadeStart = Math.floor((DURATION - 1.0) * SR);
for (let i = fadeStart; i < TOTAL; i++) {
  const p = 1 - (i - fadeStart) / Math.max(1, TOTAL - fadeStart);
  L[i] *= p * p;
  R[i] *= p * p;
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
  const sl = Math.max(-0.98, Math.min(0.98, Math.tanh(L[i] * 0.92)));
  const sr = Math.max(-0.98, Math.min(0.98, Math.tanh(R[i] * 0.92)));
  buf.writeInt16LE(Math.round(sl * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(sr * 32767), 44 + i * 4 + 2);
}
fs.writeFileSync(musicWav, buf);

// Sidechain duck music (0.28) cleanly under natural Gemini voice (1.22) + -14 LUFS
const voWav = path.join(AUDIO_DIR, 'voiceover_master.wav');
const masterWav = path.join(AUDIO_DIR, 'promo_master.wav');

const filter = [
  '[0:a]volume=0.28[mus]',
  '[1:a]volume=1.22,asplit=2[vo_sc][vo_mix]',
  '[mus][vo_sc]sidechaincompress=threshold=0.035:ratio=5:attack=15:release=280:makeup=1[mus_duck]',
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

console.log(`✅ Final energetic master audio (Gemini VO + 128 BPM music + click SFX + ducking + -14 LUFS) → ${masterWav}`);
