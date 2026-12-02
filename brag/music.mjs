// An original score for the brag video, synthesised from scratch (no samples, nothing to license).
//
//   node brag/music.mjs   → brag/score.wav (56s, 44.1kHz stereo)
//
// It follows the scenes in index.html:
//   0–5     dreamy pad + music box            (the idea)
//   5–15    minor, warbling tape, low pulse   (the problems)
//   15–18   swell into a hit                  (but now)
//   18–46   bright progression, arp, soft beat, chimes on the stamp and the timer
//   46–52   sparse dusk                        (why)
//   52–56   resolve and fade                   (end card)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SR = 44100;
const DUR = 56;
const N = SR * DUR;
const L = new Float32Array(N);
const R = new Float32Array(N);
const SEND = new Float32Array(N); // reverb send (mono)
const TAU = Math.PI * 2;

const BPM = 90;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// deterministic noise
let seed = 1234567;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;

function add(i, l, r, send = 0) {
  if (i < 0 || i >= N) return;
  L[i] += l; R[i] += r; SEND[i] += send;
}

/** Warm pad: detuned harmonics through a one-pole lowpass, slow attack and release. */
function pad(t0, dur, midi, { vol = 0.05, cutoff = 1800, warble = 0, pan = 0, att = 0.8, rel = 1.2 } = {}) {
  const f = hz(midi);
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor((dur + rel) * SR);
  const a = 1 - Math.exp((-TAU * cutoff) / SR);
  let lp = 0;
  const ph = [0, 0, 0];
  const det = [1, 1.004, 0.997];
  for (let n = 0; n < len; n++) {
    const t = n / SR;
    const w = 1 + warble * Math.sin(TAU * 0.6 * (t0 + t)) * 0.006;
    let x = 0;
    for (let k = 0; k < 3; k++) {
      ph[k] += (f * det[k] * w) / SR;
      const p = TAU * ph[k];
      x += Math.sin(p) + 0.45 * Math.sin(2 * p) + 0.22 * Math.sin(3 * p) + 0.1 * Math.sin(4 * p);
    }
    lp += a * (x - lp);
    const env = Math.min(1, t / att) * (t > dur ? Math.max(0, 1 - (t - dur) / rel) : 1);
    const y = lp * env * vol / 3;
    add(s0 + n, y * (1 - pan) , y * (1 + pan), y * 0.6);
  }
}

/** Music box / bell: inharmonic partials with an exponential decay. */
function bell(t0, midi, { vol = 0.06, decay = 1.6, pan = 0 } = {}) {
  const f = hz(midi);
  const s0 = Math.floor(t0 * SR);
  const len = Math.floor(decay * 3 * SR);
  for (let n = 0; n < len; n++) {
    const t = n / SR;
    const x = Math.sin(TAU * f * t) * Math.exp(-t / decay)
      + 0.35 * Math.sin(TAU * f * 2.01 * t) * Math.exp(-t / (decay * 0.5))
      + 0.12 * Math.sin(TAU * f * 3.98 * t) * Math.exp(-t / (decay * 0.25));
    const y = x * vol * Math.min(1, t / 0.003);
    add(s0 + n, y * (1 - pan), y * (1 + pan), y * 0.9);
  }
}

/** Soft kick: a sine with a falling pitch. */
function kick(t0, vol = 0.32) {
  const s0 = Math.floor(t0 * SR);
  let ph = 0;
  for (let n = 0; n < SR * 0.35; n++) {
    const t = n / SR;
    ph += (48 + 90 * Math.exp(-t * 30)) / SR;
    const y = Math.sin(TAU * ph) * Math.exp(-t * 9) * vol;
    add(s0 + n, y, y, 0);
  }
}

/** Hat: short high-passed noise. */
function hat(t0, vol = 0.035, pan = 0.3) {
  const s0 = Math.floor(t0 * SR);
  let prev = 0;
  for (let n = 0; n < SR * 0.06; n++) {
    const x = rnd();
    const hp = x - prev; prev = x;
    const y = hp * Math.exp(-n / (SR * 0.012)) * vol;
    add(s0 + n, y * (1 - pan), y * (1 + pan), y * 0.3);
  }
}

/** Riser: filtered noise swelling into the hit. */
function riser(t0, dur, vol = 0.08) {
  const s0 = Math.floor(t0 * SR);
  let lp = 0;
  for (let n = 0; n < dur * SR; n++) {
    const p = n / (dur * SR);
    const a = 1 - Math.exp((-TAU * (200 + 6000 * p * p)) / SR);
    lp += a * (rnd() - lp);
    const y = lp * p * p * vol;
    add(s0 + n, y, y, y * 0.8);
  }
}

// ── the score ────────────────────────────────────────────
// chords as MIDI notes (F major world; D minor for the problems)
const Fmaj9 = [53, 57, 60, 64, 67];
const Em7 = [52, 55, 59, 62];
const Dm9 = [50, 53, 57, 60, 64];
const Cmaj7 = [48, 52, 55, 59];
const Bbmaj7 = [46, 50, 53, 57];
const Gm7 = [43, 50, 53, 58];
const A7b9 = [45, 49, 52, 55, 58];
const Csus = [48, 53, 55, 60];

const chord = (t, dur, notes, opts) => notes.forEach((m, i) => pad(t, dur, m, { pan: (i % 2 ? 0.25 : -0.25), ...opts }));

// 0–5 · the idea
chord(0, 4.6, Fmaj9, { vol: 0.05, att: 1.4, rel: 1.4 });
[72, 76, 79, 81, 79, 76, 84, 81].forEach((m, i) => bell(0.6 + i * BEAT * 0.75, m, { vol: 0.045, pan: i % 2 ? 0.3 : -0.3 }));

// 5–15 · the problems: minor, warbling, a slow heartbeat
[[Dm9, 5], [Bbmaj7, 7.5], [Gm7, 10], [A7b9, 12.5]].forEach(([c, t]) => chord(t, 2.5, c, { vol: 0.055, cutoff: 700, warble: 1, att: 0.4, rel: 0.8 }));
for (let t = 5.6; t < 15; t += BEAT * 2) kick(t, 0.22);
// a glitchy blip as each problem box lands (6.3, 8.7, 11.1)
[6.3, 8.7, 11.1].forEach((t) => bell(t, 50, { vol: 0.05, decay: 0.25 }));

// 15–18 · but now
riser(14.6, 3.0, 0.07);
chord(15.4, 2.4, Csus, { vol: 0.04, att: 1.6, rel: 0.4 });
bell(17.6, 77, { vol: 0.07, decay: 2.2 });
bell(17.6, 84, { vol: 0.05, decay: 2.2, pan: 0.4 });

// 18–46 · the fixes and the rework
const PROG = [Fmaj9, Em7, Dm9, Cmaj7];
const ARP = [[65, 69, 72, 76], [64, 67, 71, 74], [62, 65, 69, 72], [60, 64, 67, 71]];
let bar = 0;
for (let t = 17.6; t < 45.8; t += BAR, bar++) {
  const i = bar % 4;
  const end = Math.min(BAR, 45.8 - t);
  chord(t, end, PROG[i], { vol: 0.042, cutoff: 2200, att: 0.3, rel: 0.6 });
  pad(t, end, PROG[i][0] - 12, { vol: 0.09, cutoff: 400, att: 0.05, rel: 0.3 }); // bass
  for (let s = 0; s < 8; s++) {
    const at = t + s * (BEAT / 2);
    if (at >= 45.8) break;
    const note = ARP[i][[0, 1, 2, 3, 2, 1, 2, 3][s]] + (s === 7 && bar % 2 ? 12 : 0);
    bell(at, note + 12, { vol: 0.028, decay: 0.45, pan: s % 2 ? 0.35 : -0.35 });
    if (s % 4 === 0) kick(at, bar < 1 ? 0.2 : 0.28);
    if (s % 2 === 1) hat(at, 0.03, s % 4 === 1 ? 0.35 : -0.35);
  }
}
// accents: the stamp, the timer stopping, the rework dissolve
bell(27.4, 84, { vol: 0.08, decay: 1.4 }); bell(27.42, 88, { vol: 0.05, decay: 1.2, pan: 0.4 });
bell(31.8, 81, { vol: 0.08, decay: 1.6 }); bell(31.84, 88, { vol: 0.05, decay: 1.4, pan: -0.4 });
riser(36.2, 1.6, 0.04);
[38.0, 39.6, 40.3].forEach((t, i) => bell(t, [79, 81, 84][i], { vol: 0.05, decay: 1.2, pan: [-0.4, 0.4, 0][i] }));

// 46–52 · why: sparse dusk
chord(45.8, 6.2, Dm9, { vol: 0.045, cutoff: 900, att: 1.2, rel: 1.0 });
[[47.0, 69], [48.2, 72], [49.0, 77], [50.2, 76]].forEach(([t, m]) => bell(t, m, { vol: 0.05, decay: 2.2 }));

// 52–56 · resolve
chord(52.2, 2.6, Fmaj9, { vol: 0.05, att: 0.6, rel: 1.2 });
pad(52.2, 2.6, 41, { vol: 0.08, cutoff: 400, att: 0.1, rel: 1.2 });
[77, 81, 84, 88].forEach((m, i) => bell(52.6 + i * 0.22, m, { vol: 0.05, decay: 2.4, pan: (i - 1.5) * 0.25 }));

// ── reverb (Schroeder: 4 combs → 2 allpasses), stereo by offset taps ──
function reverb(input, delays, ap) {
  const out = new Float32Array(N);
  for (const [d, fb] of delays) {
    const buf = new Float32Array(d); let k = 0; let lp = 0;
    for (let n = 0; n < N; n++) {
      const y = buf[k];
      lp = 0.7 * y + 0.3 * lp; // damping
      buf[k] = input[n] + lp * fb;
      k = (k + 1) % d;
      out[n] += y / delays.length;
    }
  }
  for (const d of ap) {
    const buf = new Float32Array(d); let k = 0;
    for (let n = 0; n < N; n++) {
      const b = buf[k]; const x = out[n];
      const y = -0.5 * x + b;
      buf[k] = x + 0.5 * y;
      k = (k + 1) % d;
      out[n] = y;
    }
  }
  return out;
}
const revL = reverb(SEND, [[1557, 0.84], [1617, 0.84], [1491, 0.84], [1422, 0.84]], [225, 556]);
const revR = reverb(SEND, [[1580, 0.84], [1640, 0.84], [1514, 0.84], [1445, 0.84]], [248, 579]);

// ── mix, gentle fades, soft-clip, normalise ──
let peak = 0;
for (let n = 0; n < N; n++) {
  const t = n / SR;
  const fade = Math.min(1, t / 0.4) * Math.min(1, (DUR - t) / 2.2);
  L[n] = Math.tanh((L[n] + revL[n] * 0.55) * 1.2) * fade;
  R[n] = Math.tanh((R[n] + revR[n] * 0.55) * 1.2) * fade;
  peak = Math.max(peak, Math.abs(L[n]), Math.abs(R[n]));
}
const gain = 0.89 / peak; // about −1 dBFS

const data = Buffer.alloc(N * 4);
for (let n = 0; n < N; n++) {
  data.writeInt16LE(Math.round(L[n] * gain * 32767), n * 4);
  data.writeInt16LE(Math.round(R[n] * gain * 32767), n * 4 + 2);
}
const header = Buffer.alloc(44);
header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVE', 8);
header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22);
header.writeUInt32LE(SR, 24); header.writeUInt32LE(SR * 4, 28); header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34);
header.write('data', 36); header.writeUInt32LE(data.length, 40);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'score.wav');
fs.writeFileSync(out, Buffer.concat([header, data]));
console.log('wrote', out, `peak gain ${gain.toFixed(2)}`);
