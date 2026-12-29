// The room the film is played in: a warm workshop at dusk, a clock, a small fire, an old roof, and the harbour behind the window.
// Nothing here is a loop. Every lap of water, crackle and gust is drawn once from a seeded sequence that runs the length of the film.
// The level is the one it is meant to have under the music and effects: about -45 dBFS, so mix it at 1.
import { SR, rng, buffer } from './dsp.js';

const ease = (x) => { const q = Math.min(1, Math.max(0, x)); return q * q * (3 - 2 * q); };
/** A value that wanders between lo and hi, with a new goal every few seconds and no sudden turns. */
function wander(random, lo, hi, short, long) { let from = lo + (hi - lo) * random(), to = lo + (hi - lo) * random(), at = 0, len = short + (long - short) * random(); return (dt) => { at += dt; if (at > len) { at = 0; len = short + (long - short) * random(); from = to; to = lo + (hi - lo) * random(); } return from + (to - from) * ease(at / len); }; }
/** Rings a set of wooden or metal modes with an input signal. modes: [hertz, seconds to fade, level]. */
function ring(x, modes) {
  const y = new Float32Array(x.length);
  for (const [f, t, g] of modes) { const R = 10 ** (-3 / (t * SR)), c = 2 * R * Math.cos(2 * Math.PI * f / SR), b = g * Math.sin(2 * Math.PI * f / SR); let y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b * x[i] + c * y1 - R * R * y2; y2 = y1; y1 = v; y[i] += v; } }
  return y;
}
function dull(x, hz, times = 1) { const k = 1 - Math.exp(-2 * Math.PI * hz / SR); for (let r = 0; r < times; r++) { let y = 0; for (let i = 0; i < x.length; i++) { y += k * (x[i] - y); x[i] = y; } } return x; }
function level(x, peak) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] *= peak / (m || 1) * Math.min(1, i / 24, (x.length - 1 - i) / 960); return x; }

/** One beat of the escapement in its wooden case. */
function tick(seed, tock) { const r = rng(seed), x = buffer(0.16); for (const [at, a] of [[0, 1], [0.009 + 0.002 * r(), 0.45], [0.021, 0.2]]) for (let i = 0; i < 40; i++) x[Math.round(at * SR) + i] += a * (r() - 0.5) * (1 - i / 40); const k = (tock ? 0.86 : 1) * (0.99 + 0.02 * r()); return level(dull(ring(x, [[410 * k, 0.05, 1], [1130 * k, 0.035, 0.5], [2350 * k, 0.02, 0.35], [3900 * k, 0.012, 0.2]]), 3200), 0.017 * (0.88 + 0.24 * r())); }
/** Old timber: it sticks and slips, faster as it gives. */
function creak(seed) {
  const r = rng(seed), T = 0.45 + 0.5 * r(), x = buffer(T + 0.3), lo = 26 + 16 * r(), hi = lo * (1.6 + r()); let t = 0.01;
  while (t < T) { const p = t / T, a = Math.sin(Math.PI * p) ** 0.7 * (0.55 + 0.45 * r()), i0 = Math.round(t * SR); for (let i = 0; i < 30; i++) x[i0 + i] += a * (1 - i / 30); t += (0.75 + 0.5 * r()) / (lo + (hi - lo) * Math.sin(p * 2.4)); }
  const k = 0.85 + 0.35 * r(); return level(dull(ring(x, [[290 * k, 0.05, 1], [640 * k, 0.04, 0.7], [1180 * k, 0.03, 0.4], [1910 * k, 0.02, 0.2]]), 1700), 0.02);
}
/** A few calls of a gull, far out: rising, breaking and falling, with an echo off the quay. */
function gull(seed) {
  const r = rng(seed), calls = 3 + Math.floor(r() * 2), x = buffer(3.4), base = 980 + 160 * r(); let at = 0.02;
  for (let c = 0; c < calls; c++) { const T = 0.24 + 0.14 * r() + (c ? 0 : 0.14), f0 = base * (1 - 0.04 * c), n = Math.round(T * SR), i0 = Math.round(at * SR); let ph = 0; for (let i = 0; i < n; i++) { const p = i / n, f = f0 * (0.82 + 0.42 * Math.sin(Math.PI * Math.min(1, p * 1.25)) - 0.16 * p) * (1 + 0.012 * Math.sin(2 * Math.PI * 34 * i / SR)); ph += 2 * Math.PI * f / SR; x[i0 + i] += Math.sin(Math.PI * p) ** 0.8 * (Math.sin(ph) + 0.45 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph)) * (1 - 0.13 * c); } at += T + 0.1 + 0.12 * r(); }
  for (const [d, g] of [[0.19, 0.3], [0.43, 0.2]]) for (let i = x.length - 1, o = Math.round(d * SR); i >= o; i--) x[i] += g * x[i - o];
  return level(dull(x, 1500, 2), 0.0095);
}
/** A harbour bell on D, a long way off: mostly hum and prime, no clapper. */
function bell(seed) { const r = rng(seed), x = buffer(5), f = 293.66; for (const [m, a, t] of [[0.5, 0.5, 5], [1, 1, 4], [1.19, 0.4, 2.8], [1.5, 0.2, 2], [2, 0.35, 1.8], [2.67, 0.1, 0.9]]) { const w = 2 * Math.PI * f * m / SR, k = 10 ** (-3 / (t * SR)), o = 2 * Math.PI * r(); let e = a; for (let i = 0; i < x.length; i++) { x[i] += e * Math.sin(w * i + o) * (1 - Math.exp(-i / (0.02 * SR))) * (1 + 0.15 * Math.sin(i / SR * 4.1 + m)); e *= k; } } return level(dull(x, 900), 0.0085); }

/** What is placed by hand, in the still moments of the film: [sound, chapter or shot kind, action, which of the two courts, seconds after the cut, seed, pan]. */
export const PLACED = [
  ['gull', 'opening', null, 0, 1.3, 21, -0.7], ['bell', 'king', 'look', 1, 0.25, 22, -0.6], ['creak', 'king', 'move', 0, 0.35, 23, 0.4], ['creak', 'queen', 'idle', 0, 0.9, 24, -0.2],
  ['gull', 'bishop', 'look', 0, 0.3, 25, -0.8], ['creak', 'bishop', 'move', 0, 0.2, 26, 0.6], ['creak', 'knight', 'look', 1, 0.6, 27, -0.5], ['bell', 'rook', 'idle', 0, 0.2, 28, -0.6],
  ['creak', 'rook', 'look', 1, 0.8, 29, 0.3], ['gull', 'pawn', 'look', 1, 0.1, 30, -0.75], ['creak', 'parade', null, 0, 2.6, 31, 0.5],
];
const MAKE = { gull, bell, creak };

/** The sound of the room, exactly as long as the film: [left, right]. */
export function renderRoom(film) {
  const size = Math.round(film.duration * SR), left = new Float32Array(size), right = new Float32Array(size), dt = 32 / SR;
  const put = (x, t, pan) => { const a = (pan + 1) * Math.PI / 4, l = Math.cos(a) * Math.SQRT2, r = Math.sin(a) * Math.SQRT2, o = Math.round(t * SR); for (let i = 0; i < x.length && o + i < size; i++) { left[o + i] += x[i] * l; right[o + i] += x[i] * r; } };

  // Still air: low, a little of it different at each ear. The wind outside leans on the window now and then.
  { const r = rng(1101), air = wander(r, 0.75, 1.25, 3, 8), gust = wander(r, 0, 1, 4, 11), k = 1 - Math.exp(-2 * Math.PI * 170 / SR), h = 1 - Math.exp(-2 * Math.PI * 1400 / SR), low = [0, 0, 0], two = [0, 0, 0], top = [0, 0, 0]; let a = 1, g = 0, da = 0, dg = 0;
    for (let i = 0; i < size; i++) { if (i % 32 === 0) { da = (air(dt) - a) / 32; dg = (gust(dt) - g) / 32; } a += da; g += dg; const out = [0, 0, 0]; for (let c = 0; c < 3; c++) { const n = r() * 2 - 1; low[c] += k * (n - low[c]); two[c] += k * (low[c] - two[c]); top[c] += h * (n - top[c]); out[c] = two[c] * 0.075 * (a + 0.7 * g * g) + top[c] * 0.0022 * a; } left[i] += out[0] * 0.8 + out[1] * 0.6; right[i] += out[0] * 0.8 + out[2] * 0.6; } }
  // Water against the quay: single laps of different size, each with its own pitch and weight.
  { const r = rng(1102); let t = 0.2; while (t < film.duration) { const T = 1.3 + 1.9 * r(), x = buffer(T), rise = 0.25 + 0.25 * r(), f0 = 260 + 330 * r(), a = 0.35 + 0.65 * r() ** 1.5; let y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const p = i / x.length, f = f0 * (1.35 - 0.5 * p), R = 0.985, c = 2 * R * Math.cos(2 * Math.PI * f / SR), v = (r() - 0.5) * 0.02 + c * y1 - R * R * y2; y2 = y1; y1 = v; x[i] = v * a * (p < rise ? ease(p / rise) : ease((1 - p) / (1 - rise))) * 0.0165; } put(dull(x, 900), t, -0.55 + 0.35 * r()); t += T * (0.45 + 0.75 * r()); } }
  // The fire: crackles that come in small flurries, over a faint flutter.
  { const r = rng(1103), busy = wander(r, 0.15, 1, 2, 7), draught = wander(r, 0.3, 1, 0.12, 0.5); let y = 0, z = 0, d = 0, dd = 0;
    for (let i = 0; i < size; i++) { if (i % 32 === 0) dd = (draught(dt) - d) / 32; d += dd; y += 0.03 * (r() - 0.5 - y); z += 0.012 * (y - z); const v = (y - z) * 0.011 * d; left[i] += v * 0.7; right[i] += v * 1.25; }
    let t = 0.5; while (t < film.duration) { const big = r() ** 5, n = Math.round((0.0012 + 0.005 * big) * SR), x = buffer(0.03); for (let i = 0; i < n; i++) x[i] = (r() - 0.5) * (1 - i / n); put(level(dull(ring(x, [[900 + 1900 * r(), 0.008 + 0.012 * big, 1], [2600 + 2200 * r(), 0.006, 0.6]]), 3600), 0.0022 + 0.012 * big), t, 0.45 + 0.35 * r()); let b = 0; for (let q = 0; q < 8; q++) b = busy(0.05); t += -Math.log(1 - 0.98 * r()) * (0.16 + 0.95 * (1 - b)); } }
  // The clock on the wall, one beat a second, a little uneven as old clocks are.
  { const r = rng(1104); for (let n = 0, t = 0.62; t < film.duration - 0.2; n++, t += 1.02 + (n % 2 ? 0.018 : -0.018) + 0.004 * (r() - 0.5)) put(tick(4000 + n, n % 2), t, -0.32); }
  for (const [name, kind, action, court, after, seed, pan] of PLACED) { const shot = film.shots.filter((s) => (s.kind === 'action' ? s.type === kind && s.action === action : s.kind === kind))[court]; if (shot) put(MAKE[name](seed), shot.start + after, pan); }

  for (const c of [left, right]) { let x1 = 0, y = 0; const k = 1 - 2 * Math.PI * 30 / SR; for (let i = 0; i < size; i++) { y = c[i] - x1 + k * y; x1 = c[i]; c[i] = y * ease(i / SR / 0.8) * (1 - ease((i / SR - film.duration + 1.05) / 1.04)); } }
  return [left, right];
}
