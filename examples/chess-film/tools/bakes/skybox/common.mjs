// Shared by the skybox bakes: seeded noise, the directional mappings (they must match src/skybox.js), and the sky table.
//
// Bake frame: azimuth a is measured from the sun, a = 0 is towards it. dir = (sin a cos e, sin e, cos a cos e), y up.
import { readFileSync } from 'node:fs';
export const OUT = new URL('../../../assets/skybox/', import.meta.url).pathname;
export const SUN_ELEVATION = 2.8 * Math.PI / 180, EYE = 34; // the workshop floor is 34 m above the water
export const LUT_W = 96, LUT_H = 64;
export const DOME_MIN = 0; // elevation at the rim of the cloud disc
export const BAND_LOW = -12 * Math.PI / 180, BAND_HIGH = 10 * Math.PI / 180;
export const RATIO_STOPS = 3; // cloud map stores log2(radiance / sky table) in -3..3
export const LAND_MAX = 1.6, LAND_REF_EL = 1.5 * Math.PI / 180; // land map stores (radiance / table at 1.5 degrees)^(1/2.2), up to 1.6

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const P = new Uint8Array(512), G = new Float32Array(256 * 3);
{ const r = rng(90210), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z); G[i * 3] = Math.cos(a) * s * 1.6; G[i * 3 + 1] = Math.sin(a) * s * 1.6; G[i * 3 + 2] = z * 1.6; } }
/** Gradient noise, about -1..1. */
export function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); x -= X; y -= Y; z -= Z; const xi = X & 255, yi = Y & 255, zi = Z & 255;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
  const A = P[xi] + yi, B = P[xi + 1] + yi, AA = P[A] + zi, AB = P[A + 1] + zi, BA = P[B] + zi, BB = P[B + 1] + zi;
  let g = P[AA] * 3; const a = G[g] * x + G[g + 1] * y + G[g + 2] * z; g = P[BA] * 3; const b = G[g] * (x - 1) + G[g + 1] * y + G[g + 2] * z;
  g = P[AB] * 3; const c = G[g] * x + G[g + 1] * (y - 1) + G[g + 2] * z; g = P[BB] * 3; const d = G[g] * (x - 1) + G[g + 1] * (y - 1) + G[g + 2] * z;
  g = P[AA + 1] * 3; const e = G[g] * x + G[g + 1] * y + G[g + 2] * (z - 1); g = P[BA + 1] * 3; const f = G[g] * (x - 1) + G[g + 1] * y + G[g + 2] * (z - 1);
  g = P[AB + 1] * 3; const h = G[g] * x + G[g + 1] * (y - 1) + G[g + 2] * (z - 1); g = P[BB + 1] * 3; const k = G[g] * (x - 1) + G[g + 1] * (y - 1) + G[g + 2] * (z - 1);
  const p = a + (b - a) * u, q = c + (d - c) * u, r = e + (f - e) * u, s = h + (k - h) * u, m = p + (q - p) * v, n = r + (s - r) * v; return m + (n - m) * w;
}
export function fbm(x, y, z, oct, gain = 0.5) { let s = 0, a = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * noise(x, y, z); n += a; a *= gain; x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; z = z * 2.03 + 9.2; } return s / n; }

// Cloud disc: the zenith is the centre and the horizon the rim, so there is no seam and no pole. More pixels go to the horizon.
export const discRadius = (e) => { const u = clamp(e / (Math.PI / 2)); return 0.985 * (1 - u * (1.45 - 0.45 * u)); };
export const discElevation = (r) => { const k = 1 - Math.min(r / 0.985, 1); return (1.45 - Math.sqrt(1.45 * 1.45 - 1.8 * k)) / 0.9 * Math.PI / 2; };

/** Clear sky radiance at (azimuth from the sun, elevation), bilinear from the baked table. */
export function loadTable() {
  const b = readFileSync(OUT + '../../tools/bakes/skybox/sky-table.f32'), T = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  return (a, e, out) => {
    a = Math.abs(a) % (2 * Math.PI); if (a > Math.PI) a = 2 * Math.PI - a;
    const x = Math.sqrt(a / Math.PI) * (LUT_W - 1), y = Math.sqrt(clamp(e / (Math.PI / 2))) * (LUT_H - 1), i = Math.min(LUT_W - 2, Math.floor(x)), j = Math.min(LUT_H - 2, Math.floor(y)), u = x - i, v = y - j;
    for (let c = 0; c < 3; c++) { const o = (j * LUT_W + i) * 3 + c, q = o + LUT_W * 3; out[c] = (T[o] * (1 - u) + T[o + 3] * u) * (1 - v) + (T[q] * (1 - u) + T[q + 3] * u) * v; } return out;
  };
}
