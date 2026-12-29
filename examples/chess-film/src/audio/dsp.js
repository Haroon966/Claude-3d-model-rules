// Shared by every sound file. Plain JavaScript, no Node or browser APIs. Do not edit without telling the other owners.
export const SR = 48000;
/** Seeded random numbers, 0..1. The same seed always gives the same sound. */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const buffer = (seconds) => new Float32Array(Math.ceil(seconds * SR));
/** Adds src into dst at a time in seconds. */
export function mixInto(dst, src, at = 0, gain = 1) { const o = Math.round(at * SR); for (let i = Math.max(0, -o); i < src.length && o + i < dst.length; i++) dst[o + i] += src[i] * gain; return dst; }
export function normalize(x, peak = 0.9) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / m; return x; }
/** Short fades at both ends, so no sound starts or stops with a click. */
export function edges(x, fadeIn = 0.001, fadeOut = 0.01) { const a = Math.round(fadeIn * SR), b = Math.round(fadeOut * SR); for (let i = 0; i < a && i < x.length; i++) x[i] *= i / a; for (let i = 0; i < b && i < x.length; i++) x[x.length - 1 - i] *= i / b; return x; }
