// Pure helpers for poses and seeded variation. Nothing here reads a clock or Math.random.
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const smoother = (t) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
/** Normalised, clamped progress of p through the window a..b. */
export const span = (p, a, b) => clamp((p - a) / (b - a));
/** Eased progress through a window. */
export const ramp = (p, a, b, ease = smooth) => ease(span(p, a, b));
/** Rises over a..b, holds, falls over c..d. */
export const pulse = (p, a, b, c, d, ease = smooth) => ease(span(p, a, b)) * (1 - ease(span(p, c, d)));
export const easeIn = (t) => clamp(t) ** 3;
export const easeOut = (t) => 1 - (1 - clamp(t)) ** 3;
export const easeInOut = smoother;
export const easeOutBack = (t, s = 1.4) => { t = clamp(t) - 1; return 1 + (s + 1) * t * t * t + s * t * t; };
/** Damped settle that starts at 1 and ends at exactly 0. */
export const settle = (t, cycles = 2, damp = 4) => (t >= 1 ? 0 : t <= 0 ? 1 : Math.exp(-damp * t) * Math.cos(t * cycles * Math.PI * 2) * (1 - t));
/** Keyframes: key(p, [0, a], [0.3, b, easeOut], [1, c]). The ease belongs to the segment that ends there. */
export function key(p, ...k) { if (p <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (p <= k[i][0]) return lerp(k[i - 1][1], k[i][1], (k[i][2] ?? smooth)(span(p, k[i - 1][0], k[i][0]))); return k[k.length - 1][1]; }
export function hash(n, seed = 0) { let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(seed | 0, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
/** Smooth seeded wander in -1..1 as a function of time. */
export function wander(t, seed = 0) { const i = Math.floor(t); return lerp(hash(i, seed), hash(i + 1, seed), smoother(t - i)) * 2 - 1; }
/** Seeded blink: 0 open, 1 shut, as a function of absolute time in seconds. */
export function blink(t, seed = 0, every = 3.6) { const i = Math.floor(t / every), at = (i + 0.15 + 0.7 * hash(i, seed)) * every, d = Math.abs(t - at); return smooth(1 - d / 0.09); }
