// The mixing desk: places dry sounds in a small wooden room, lays music and room tone under them, and sets the final level.
// Plain JavaScript, no Node or browser APIs. Stereo is [left, right].
import { SR } from './dsp.js';
import { clamp } from '../math.js';
import { VOICES } from './cues.js';

export const db = (x) => 10 ** (x / 20), toDb = (x) => 20 * Math.log10(Math.max(1e-9, x));
/** The sounds closest to plain noise, and one that rings: kept back, in dB. */
const HELD = { cloth: -3, whirl: -3, swing: -3, swish: -3, shine: -3 };
/** Levels of the parts. Music is set to a loudness, effects and room to a gain. The score already makes way for each blow, so it is ducked only a little. trim evens out the six pieces, in dB, set by measurement.
 *  calm lifts the soft sounds of idle and look. blows: the peak level at which blows are held, so the final limiter need not push the music down with them. lead: how much further the music comes up where nobody acts. even: how much of its own swings is taken back. */
export const LEVELS = { effects: -5, calm: { idle: 7, look: 6 }, music: -24, lead: 2.5, even: 0.6, room: 0, duck: 1.5, target: -16.1, ceiling: -1.6, blows: -6.5, trim: { king: 0, queen: 0, bishop: 0.5, knight: 1.5, rook: 0, pawn: 1.5 } };
const stereo = (n) => [new Float32Array(n), new Float32Array(n)];

// ---------- effects
const cache = new Map();
/** One dry sound, made once. */
export function voice({ type, court, sound, seed }) {
  const key = `${type}/${court}/${sound}/${seed}`; let x = cache.get(key); if (!x) cache.set(key, x = VOICES[type].SOUNDS[sound](seed, court)); return x;
}
/** Dry effects and what they send to the room, both stereo. */
export function layCues(cues, seconds) {
  const n = Math.round(seconds * SR), dry = stereo(n), send = stereo(n);
  for (const c of cues) {
    const x = voice(c), g = c.gain * db(LEVELS.effects + LEVELS.trim[c.type] + (HELD[c.sound] ?? 0) + (LEVELS.calm[c.action] ?? 0)) * c.near, start = Math.round(c.t * SR), cut = Math.round((c.until - c.t + 0.05) * SR), fade = 0.3 * SR;
    const a = (c.pan + 1) * Math.PI / 4, amp = [Math.cos(a) * Math.SQRT2 * g, Math.sin(a) * Math.SQRT2 * g], late = [Math.round(Math.max(0, c.pan) * 12), Math.round(Math.max(0, -c.pan) * 12)]; // the far ear hears it up to a quarter of a millisecond later
    const k = 1 - Math.exp(-2 * Math.PI * (4000 + 14000 * clamp((c.near - 0.3) / 0.6)) / SR), wet = 0.8 + 0.5 * (1 - clamp(c.near)); let y = 0;
    for (let i = 0; i < x.length; i++) {
      y += k * (x[i] - y); if (i > cut + fade) break; const v = i > cut ? y * (1 - (i - cut) / fade) : y;
      for (let e = 0; e < 2; e++) { const o = start + i + late[e]; if (o >= 0 && o < n) { dry[e][o] += v * amp[e]; send[e][o] += v * amp[e] * wet; } }
    }
  }
  return { dry, send };
}

/** A small wooden room: a few early reflections from table, wall and shelves, then a short dark tail. Eight delays feeding each other. */
export function room([L, R], { decay = 0.42, level = 0.2 } = {}) {
  const n = L.length, out = stereo(n), LEN = [557, 683, 811, 953, 1103, 1259, 1423, 1607], lines = LEN.map((l) => new Float32Array(l)), at = new Int32Array(8), low = new Float32Array(8), gain = LEN.map((l) => 10 ** (-3 * l / SR / decay));
  const EARLY = [[[211, 0.5], [389, 0.38], [617, -0.3], [881, 0.22]], [[263, 0.48], [347, -0.36], [701, 0.3], [829, 0.2]]], PRE = 288, damp = 0.42, q = new Float32Array(8), hp = [0, 0], hk = 1 - Math.exp(-2 * Math.PI * 140 / SR);
  for (let i = 0; i < n; i++) {
    const l = i >= PRE ? L[i - PRE] : 0, r = i >= PRE ? R[i - PRE] : 0; let sum = 0;
    for (let k = 0; k < 8; k++) { low[k] += (1 - damp) * (lines[k][at[k]] - low[k]); q[k] = low[k]; sum += q[k]; } sum *= 0.25;
    for (let k = 0; k < 8; k++) { lines[k][at[k]] = (q[k] - sum) * gain[k] + (k & 1 ? r : l) * 0.5 + 1e-20; if (++at[k] === LEN[k]) at[k] = 0; }
    for (let e = 0; e < 2; e++) {
      let v = 0; for (let k = e; k < 8; k += 2) v += (k & 2 ? -1 : 1) * q[k]; const s = e ? R : L, o = e ? L : R;
      for (let j = 0; j < 4; j++) { const [d, g] = EARLY[e][j]; if (i >= d) v += (j & 1 ? o : s)[i - d] * g; }
      hp[e] += hk * (v - hp[e]); out[e][i] = (v - hp[e]) * level;
    }
  }
  return out;
}

// ---------- measuring
const biquad = (x, [b0, b1, b2, a1, a2]) => { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
const SHELF = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], HIGH = [1, -2, 1, -1.99004745483398, 0.99007225036621];
/** Loudness by ITU-R BS.1770: integrated, and the loudest three seconds. */
export function loudness(ch) {
  const step = SR / 10, count = Math.floor(ch[0].length / step), power = new Float64Array(count);
  for (const c of ch) { const y = biquad(biquad(c, SHELF), HIGH); for (let b = 0; b < count; b++) { let s = 0; for (let i = b * step; i < (b + 1) * step; i++) s += y[i] * y[i]; power[b] += s / step; } }
  const lufs = (p) => -0.691 + 10 * Math.log10(Math.max(p, 1e-12)), mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length), blocks = [], short = [];
  for (let b = 0; b + 4 <= count; b++) blocks.push((power[b] + power[b + 1] + power[b + 2] + power[b + 3]) / 4); for (let b = 0; b + 30 <= count; b++) short.push(mean([...power.subarray(b, b + 30)]));
  const loud = blocks.filter((p) => lufs(p) > -70), gate = lufs(mean(loud)) - 10; return { integrated: lufs(mean(loud.filter((p) => lufs(p) > gate))), short: lufs(Math.max(1e-12, ...short)), momentary: lufs(Math.max(1e-12, ...blocks)) };
}
const TAPS = 16, PHASES = [1, 2, 3].map((p) => Float64Array.from({ length: TAPS }, (_, i) => { const t = i - TAPS / 2 + 1 - p / 4, w = 0.5 + 0.5 * Math.cos(Math.PI * t / (TAPS / 2)); return Math.sin(Math.PI * t) / (Math.PI * t) * w; }));
/** Highest level at and between the samples, for each sample. */
function peaks(ch) {
  const n = ch[0].length, m = new Float32Array(n);
  for (const x of ch) for (let i = 0; i < n; i++) {
    let p = Math.abs(x[i]); if (p > 0.2 || (i + 1 < n && Math.abs(x[i + 1]) > 0.2)) for (const h of PHASES) { let v = 0; for (let j = 0; j < TAPS; j++) v += h[j] * (x[i + j - TAPS / 2 + 1] ?? 0); v = Math.abs(v); if (v > p) p = v; }
    if (p > m[i]) m[i] = p;
  }
  return m;
}
export const truePeak = (ch) => toDb(peaks(ch).reduce((a, b) => Math.max(a, b), 0));

/** Turns the level down just before a peak and lets it back up slowly. Nothing passes the ceiling. Works in place, returns the most it took away in dB. */
export function limit(ch, ceiling = LEVELS.ceiling, ahead = 0.004, release = 0.12) {
  const n = ch[0].length, top = db(ceiling), W = Math.round(ahead * SR), need = peaks(ch), queue = new Int32Array(n), low = new Float32Array(n); for (let i = 0; i < n; i++) need[i] = need[i] > top ? top / need[i] : 1;
  let a = 0, b = 0; for (let i = 0; i < n + W; i++) { if (i < n) { while (b > a && need[queue[b - 1]] >= need[i]) b--; queue[b++] = i; } const o = i - W; if (o >= 0) { while (queue[a] < o - W) a++; low[o] = need[queue[a]]; } }
  const back = 1 - Math.exp(-1 / (release * SR)); let g = 1, most = 1; for (let i = 0; i < n; i++) { g = Math.min(low[i], g + (1 - g) * back); low[i] = g; }
  let sum = 0; const span = 2 * W + 1, at = (i) => low[i < 0 ? 0 : i >= n ? n - 1 : i]; for (let i = -W; i <= W; i++) sum += at(i);
  for (let i = 0; i < n; i++) { const v = Math.min(1, sum / span); if (v < most) most = v; for (const c of ch) c[i] *= v; sum += at(i + W + 1) - at(i - W); }
  return -toDb(most);
}

// ---------- putting it together
/** How far the music steps back, 0..1, from the level of the effects. Starts slightly before a blow, comes back over half a second. */
function duckCurve([L, R]) {
  const n = L.length, env = new Float32Array(n), up = 1 - Math.exp(-1 / (0.012 * SR)), down = 1 - Math.exp(-1 / (0.3 * SR)), early = Math.round(0.02 * SR); let e = 0;
  for (let i = 0; i < n; i++) { const j = Math.min(n - 1, i + early), v = clamp((Math.max(Math.abs(L[j]), Math.abs(R[j])) - 0.1) / 0.3); e += (v > e ? up : down) * (v - e); env[i] = e; } return env;
}
/** A hand on the music fader: loud passages come down part of the way towards the working level, and the music leads where nobody acts. */
function ride(music, g, leads) {
  const n = music[0].length, step = SR / 10, count = Math.ceil(n / step) + 1, power = new Float64Array(count), out = new Float32Array(n), W = 15;
  for (const c of music) for (let i = 0; i < n; i++) power[Math.floor(i / step)] += (c[i] * g) ** 2 / step;
  const want = Array.from({ length: count }, (_, b) => { let p = 0, k = 0; for (let j = Math.max(0, b - W); j <= Math.min(count - 1, b + W); j++) { p += power[j]; k++; } const over = Math.max(0, 10 * Math.log10(p / k + 1e-12) - LEVELS.music + 1), lead = leads.some(([a, z]) => b / 10 >= a && b / 10 < z) ? LEVELS.lead : 0; return lead - over * LEVELS.even; });
  const soft = want.map((_, b) => { let v = 0, k = 0; for (let j = Math.max(0, b - 5); j <= Math.min(count - 1, b + 5); j++) { v += want[j]; k++; } return db(v / k); });
  for (let i = 0; i < n; i++) { const q = i / step, b = Math.floor(q); out[i] = g * (soft[b] + ((soft[b + 1] ?? soft[b]) - soft[b]) * (q - b)); } return out;
}
const atLoudness = (ch, lufs) => db(lufs - loudness(ch).integrated);

/** cues + optional music and room, all at their working level, before the final gain. leads: [start, end] of passages that belong to the music. Returns the mix and its parts for measuring. */
export function mix({ cues, seconds, music = null, tone = null, leads = [] }) {
  const n = Math.round(seconds * SR), { dry, send } = layCues(cues, seconds), wet = room(send), fx = stereo(n), under = stereo(n), out = stereo(n);
  for (let e = 0; e < 2; e++) for (let i = 0; i < n; i++) fx[e][i] = dry[e][i] + wet[e][i];
  const steps = music ? duckCurve(fx) : null; limit(fx, LEVELS.blows, 0.002, 0.05);
  if (music) { const g = ride(music, atLoudness(music, LEVELS.music), leads), d = steps, least = 1 - db(-LEVELS.duck); for (let e = 0; e < 2; e++) for (let i = 0; i < n; i++) under[e][i] = (music[e][i] ?? 0) * (g[i] ?? 0) * (1 - least * d[i]); }
  const r = db(LEVELS.room); for (let e = 0; e < 2; e++) for (let i = 0; i < n; i++) out[e][i] = fx[e][i] + under[e][i] + (tone ? (tone[e][i] ?? 0) * r : 0);
  return { out, fx, music: under, room: tone?.map((c) => c.map((v) => v * r)) ?? null };
}
/** Final gain and limiter. With a gain given it is used as it is, otherwise the loudness target decides. Works in place. */
export function master(ch, { gain = null, target = LEVELS.target, ceiling = LEVELS.ceiling } = {}) {
  let g = gain ?? target - loudness(ch).integrated, taken = 0; const from = ch.map((c) => c.slice());
  for (let round = 0; round < (gain === null ? 4 : 1); round++) { for (let e = 0; e < 2; e++) for (let i = 0; i < ch[e].length; i++) ch[e][i] = from[e][i] * db(g); taken = limit(ch, ceiling); if (gain !== null) break; const off = target - loudness(ch).integrated; if (Math.abs(off) < 0.1 || round === 3) break; g += off; }
  const last = Math.min(ch[0].length, Math.round(0.02 * SR)); for (const c of ch) for (let i = 0; i < last; i++) { c[c.length - 1 - i] *= i / last; } return { gain: g, taken };
}
