// Seeded, deterministic 3D noise used by the sculpting kit.
export function hash3(x, y, z, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** Seeded generator for bake-time choices (never use Math.random in a bake). */
export function rng(seed = 1) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Smooth value noise in -1..1. */
export function noise3(x, y, z, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const h = (a, b, c) => hash3(ix + a, iy + b, iz + c, seed);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy),
    l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy), fz) * 2 - 1;
}
export function fbm3(x, y, z, octaves = 4, seed = 0) {
  let a = 0.5, s = 0;
  for (let i = 0; i < octaves; i++) { s += a * noise3(x, y, z, seed + i * 17); x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
  return s;
}
/** Cellular noise: returns [F1, F2] distances. F2-F1 near 0 marks cell borders. */
export function worley3(x, y, z, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let a = 9, b = 9;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j, cz = iz + k;
    const dx = cx + hash3(cx, cy, cz, seed) - x, dy = cy + hash3(cx, cy, cz, seed + 1) - y, dz = cz + hash3(cx, cy, cz, seed + 2) - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return [Math.sqrt(a), Math.sqrt(b)];
}
/** Shallow scoops like a carver's gouge: 0 in the scoop centre, 1 on the ridge between scoops. */
export function gouges(x, y, z, scale = 12, seed = 0) {
  const [a, b] = worley3(x * scale, y * scale * 0.55, z * scale, seed);
  const t = Math.min(1, a / Math.max(1e-6, b));
  return t * t;
}
