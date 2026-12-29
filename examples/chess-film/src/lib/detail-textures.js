// Seeded tileable surface detail. One RGBA texture per kind:
//   R,G tangent normal, B roughness variation, A tone variation (pores, speckle). Mid grey is neutral.
import * as THREE from 'three';

function lattice(seed) {
  const t = new Float32Array(65536);
  let a = (seed * 2654435761) >>> 0;
  for (let i = 0; i < 65536; i++) { a = (a + 0x6d2b79f5) | 0; let r = Math.imul(a ^ (a >>> 15), 1 | a); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; t[i] = ((r ^ (r >>> 14)) >>> 0) / 4294967296; }
  return t;
}
/** Tileable value noise: px, py are integer periods across the tile. u, v in 0..1. Returns 0..1. */
function tnoise(L, u, v, px, py, o = 0) {
  const x = u * px, y = v * py, ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % px) + px) % px, y0 = ((iy % py) + py) % py, x1 = (x0 + 1) % px, y1 = (y0 + 1) % py, h = (a, b) => L[(a * 157 + b * 7919 + o * 31337) & 65535];
  const a = h(x0, y0), b = h(x1, y0), c = h(x0, y1), d = h(x1, y1); return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}
function tfbm(L, u, v, px, py, oct, o = 0) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < oct; i++) { s += a * tnoise(L, u, v, px, py, o + i * 3); n += a; a *= 0.5; px *= 2; py *= 2; } return s / n; }
function tcell(L, u, v, n, o = 0) {
  const x = u * n, y = v * n, ix = Math.floor(x), iy = Math.floor(y); let a = 9, b = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = (ix + i + n) % n, cy = (iy + j + n) % n, k = (cx * 157 + cy * 7919 + o * 31337) & 65535, dx = ix + i + L[k] - x, dy = iy + j + L[(k + 9973) & 65535] - y, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; id = L[(k + 777) & 65535]; } else if (d < b) b = d; }
  return [Math.sqrt(a), Math.sqrt(b), id];
}
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), ss = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// Each kind returns [height, roughness, tone], all 0..1 with 0.5 neutral. `bump` scales height into slope.
const KINDS = {
  woodFine: { bump: 2.2, f: (L, u, v) => { const fib = tfbm(L, u, v, 48, 3, 3), broad = tfbm(L, u, v, 5, 2, 2, 9), p = ss(0.74, 0.86, tnoise(L, u, v, 150, 14, 21)); return [0.55 + (fib - 0.5) * 0.35 - p * 0.28, 0.5 + (broad - 0.5) * 0.7 + p * 0.25, 0.5 + (fib - 0.5) * 0.7 + (broad - 0.5) * 0.5 - p * 0.2]; } },
  woodOpen: { bump: 3.4, f: (L, u, v) => { const fib = tfbm(L, u, v, 40, 3, 3), broad = tfbm(L, u, v, 4, 2, 3, 9), p = ss(0.66, 0.8, tnoise(L, u, v, 110, 9, 21)) * ss(0.35, 0.6, tnoise(L, u, v, 9, 3, 5)); return [0.6 + (fib - 0.5) * 0.4 - p * 0.5, 0.5 + (broad - 0.5) * 0.6 + p * 0.4, 0.5 + (fib - 0.5) * 0.8 + (broad - 0.5) * 0.5 - p * 0.45]; } },
  metal: { bump: 0.9, f: (L, u, v) => { const smudge = tfbm(L, u, v, 4, 4, 4), a = ss(0.8, 0.9, tnoise(L, u + v, v, 7, 190, 3)), b = ss(0.82, 0.92, tnoise(L, u, v - u, 170, 6, 8)), g = tnoise(L, u, v, 180, 180, 5); return [0.5 - a * 0.22 - b * 0.22 + (g - 0.5) * 0.12, 0.5 + (smudge - 0.5) * 1.5 + (a + b) * 0.18, 0.5 + (smudge - 0.5) * 0.7]; } },
  hammered: { bump: 5, f: (L, u, v) => { const [a, b] = tcell(L, u, v, 11), s = tfbm(L, u, v, 5, 5, 4, 4), c = sat(a / b); return [0.3 + c * c * 0.4, 0.5 + (s - 0.5) * 1.1, 0.5 + (s - 0.5) * 0.7]; } },
  leather: { bump: 5, f: (L, u, v) => { const w = (tnoise(L, u, v, 9, 9, 2) - 0.5) * 0.05, [a, b, id] = tcell(L, u + w, v + w, 34), c = ss(0, 0.32, b - a), wear = tfbm(L, u, v, 4, 4, 4, 6), cr = ss(0.03, 0, Math.abs(tfbm(L, u, v, 5, 4, 3, 12) - 0.5)); return [0.25 + c * (0.4 + id * 0.12) - cr * 0.22, 0.62 - c * 0.2 + (wear - 0.5) * 0.8, 0.4 + c * 0.14 + (wear - 0.5) * 0.7 - cr * 0.1]; } },
  stone: { bump: 4.5, f: (L, u, v) => { const n = tfbm(L, u, v, 6, 6, 6), pit = ss(0.72, 0.86, tnoise(L, u, v, 46, 46, 4)), sp = tnoise(L, u, v, 120, 120, 8); return [0.5 + (n - 0.5) * 0.9 - pit * 0.35, 0.5 + (n - 0.5) * 0.5 + pit * 0.2, 0.5 + (n - 0.5) * 0.9 + (sp - 0.5) * 0.28 - pit * 0.2]; } },
  cloth: { bump: 4, f: (L, u, v) => { const n = 56, x = u * n + (tnoise(L, u, v, 24, 24) - 0.5) * 0.35, y = v * n + (tnoise(L, u, v, 24, 24, 7) - 0.5) * 0.35, over = (Math.floor(x) + Math.floor(y)) & 1, a = Math.sin((x - Math.floor(x)) * Math.PI), b = Math.sin((y - Math.floor(y)) * Math.PI), h = over ? a * (0.55 + 0.45 * b) : b * (0.55 + 0.45 * a), f = tfbm(L, u, v, 6, 6, 4, 3); return [0.2 + h * 0.55, 0.5 + (f - 0.5) * 0.4, 0.34 + h * 0.2 + (f - 0.5) * 0.6]; } },
  enamel: { bump: 0.8, f: (L, u, v) => { const o = tfbm(L, u, v, 14, 14, 2), s = tfbm(L, u, v, 4, 4, 4, 5), d = ss(0.9, 0.96, tnoise(L, u, v, 130, 130, 9)); return [0.5 + (o - 0.5) * 0.5 - d * 0.1, 0.5 + (s - 0.5) * 1.2 + d * 0.3, 0.5 + (s - 0.5) * 0.5]; } },
  paper: { bump: 1.6, f: (L, u, v) => { const n = tfbm(L, u, v, 5, 5, 5), f = tfbm(L, u + v * 2, v, 60, 22, 2, 3), sp = ss(0.86, 0.95, tnoise(L, u, v, 90, 90, 6)); return [0.5 + (f - 0.5) * 0.5 + (n - 0.5) * 0.3, 0.5 + (n - 0.5) * 0.4, 0.5 + (n - 0.5) * 0.9 + (f - 0.5) * 0.25 - sp * 0.12]; } },
};
export const DETAIL_KINDS = Object.keys(KINDS);

const cache = new Map();
export function detailTexture(kind, size = 512, seed = 7) {
  const key = `${kind}/${size}/${seed}`; if (cache.has(key)) return cache.get(key);
  const { bump, f } = KINDS[kind], L = lattice(seed + DETAIL_KINDS.indexOf(kind) * 101), H = new Float32Array(size * size), d = new Uint8Array(size * size * 4);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) { const [h, r, t] = f(L, x / size, y / size); H[i] = h; d[i * 4 + 2] = sat(r) * 255; d[i * 4 + 3] = sat(t) * 255; }
  const k = bump * size / 512;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const X = (H[y * size + (x + 1) % size] - H[y * size + (x + size - 1) % size]) * k, Y = (H[((y + 1) % size) * size + x] - H[((y + size - 1) % size) * size + x]) * k, l = 1 / Math.sqrt(X * X + Y * Y + 1);
    d[i * 4] = (0.5 - X * l * 0.5) * 255; d[i * 4 + 1] = (0.5 - Y * l * 0.5) * 255;
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.name = key; t.needsUpdate = true;
  cache.set(key, t); return t;
}
