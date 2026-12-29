// Step 1. Clear dusk sky: single scattering through air, haze and ozone on a round earth, plus an estimate of the light scattered again.
//   node tools/bakes/skybox/sky.mjs     writes assets/skybox/sky.bin (half floats) and sky-table.f32 for the other steps
import { writeFileSync } from 'node:fs';
import { OUT, LUT_W, LUT_H, SUN_ELEVATION, clamp, sstep } from './common.mjs';
const R = 6360, TOP = 6460, BR = [5.802e-3, 13.558e-3, 33.1e-3], BO = [0.65e-3, 1.881e-3, 0.085e-3], BM = 6.5e-3, BMx = 7.2e-3, g = 0.78;
const dens = (h) => [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
/** Transmittance towards the sun from height h with cosine mu of the zenith angle. */
function sunT(h, mu, out) {
  const r = R + h, disc = r * r * (mu * mu - 1) + R * R; if (mu < 0 && disc > 0) return out.fill(0);
  const L = -r * mu + Math.sqrt(r * r * (mu * mu - 1) + TOP * TOP), N = 48; let a = 0, b = 0, c = 0;
  for (let i = 0; i < N; i++) { const s = ((i + 0.5) / N) ** 2 * L, ds = ((i + 1) ** 2 - i * i) / (N * N) * L, d = dens(Math.sqrt(r * r + s * s + 2 * r * mu * s) - R); a += d[0] * ds; b += d[1] * ds; c += d[2] * ds; }
  for (let k = 0; k < 3; k++) out[k] = Math.exp(-(BR[k] * a + BMx * b + BO[k] * c)); return out;
}
const sun = [0, Math.sin(SUN_ELEVATION), Math.cos(SUN_ELEVATION)], tmp = [0, 0, 0];
function march(dir, h0, N, visit) { // visit(position height, sun cosine, ds, [densities], view transmittance rgb)
  const r0 = R + h0, mu = dir[1]; let L = -r0 * mu + Math.sqrt(r0 * r0 * (mu * mu - 1) + TOP * TOP); const dg = r0 * r0 * (mu * mu - 1) + R * R; if (mu < 0 && dg > 0) L = -r0 * mu - Math.sqrt(dg);
  const tau = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const s = ((i + 0.5) / N) ** 2 * L, ds = ((i + 1) ** 2 - i * i) / (N * N) * L, p = [dir[0] * s, r0 + dir[1] * s, dir[2] * s], r = Math.hypot(...p), h = Math.max(0, r - R), d = dens(h), T = [0, 0, 0];
    for (let k = 0; k < 3; k++) { const e = BR[k] * d[0] + BMx * d[1] + BO[k] * d[2]; T[k] = Math.exp(-(tau[k] + e * ds / 2)); tau[k] += e * ds; }
    visit(h, (p[0] * sun[0] + p[1] * sun[1] + p[2] * sun[2]) / r, ds, d, T);
  }
}
// Light scattered more than once, as an isotropic source by height (sun cosine fixed): average the single scattering over a sphere of directions.
const MS = []; for (let i = 0; i < 12; i++) {
  const h = (i / 11) ** 2 * 60, acc = [0, 0, 0], f = [0, 0, 0], n = 48;
  for (let q = 0; q < n; q++) { const y = 1 - 2 * (q + 0.5) / n, a = q * 2.399963, s = Math.sqrt(1 - y * y), dir = [Math.cos(a) * s, y, Math.sin(a) * s];
    march(dir, h + 0.01, 20, (hh, ms, ds, d, T) => { sunT(hh, ms, tmp); for (let k = 0; k < 3; k++) { const sc = (BR[k] * d[0] + BM * d[1]) * ds * T[k]; acc[k] += sc * tmp[k] / (4 * Math.PI) / n; f[k] += sc / n; } }); }
  MS.push([h, acc.map((v, k) => v / (1 - f[k]))]);
}
const ms = (h, k) => { const x = Math.sqrt(clamp(h / 60)) * 11, i = Math.min(10, Math.floor(x)); return MS[i][1][k] + (MS[i + 1][1][k] - MS[i][1][k]) * (x - i); };
function radiance(a, e) {
  const dir = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)], mu = dir[1] * sun[1] + dir[2] * sun[2], L = [0, 0, 0];
  const pr = 3 / (16 * Math.PI) * (1 + mu * mu), pm = 3 / (8 * Math.PI) * (1 - g * g) * (1 + mu * mu) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5);
  march(dir, 0.034, 80, (h, m, ds, d, T) => { sunT(h, m, tmp); for (let k = 0; k < 3; k++) L[k] += T[k] * ds * (tmp[k] * (BR[k] * d[0] * pr + BM * d[1] * pm) + (BR[k] * d[0] + BM * d[1]) * ms(h, k)); });
  return L;
}
const GAIN = 21, T = new Float32Array(LUT_W * LUT_H * 3);
for (let j = 0; j < LUT_H; j++) for (let i = 0; i < LUT_W; i++) {
  const a = (i / (LUT_W - 1)) ** 2 * Math.PI, e = (j / (LUT_H - 1)) ** 2 * Math.PI / 2, L = radiance(a, Math.max(e, 0.0015)).map((v) => v * GAIN);
  // Grade: deepen the side away from the sun and lean it from blue towards teal; keep the warm side warm. AgX takes saturation away later.
  const away = sstep(0.5, 2.6, Math.acos(clamp(Math.cos(e) * Math.cos(a), -1, 1))), y = 0.2126 * L[0] + 0.7152 * L[1] + 0.0722 * L[2], sat = 1.12 + 0.12 * away;
  for (let k = 0; k < 3; k++) L[k] = y + (L[k] - y) * sat;
  const low = Math.exp(-e / 0.16), side = sstep(0.25, 1.3, Math.acos(clamp(Math.cos(e) * Math.cos(a), -1, 1))), high = side * (1 - low); // rose haze on the horizon, teal above it, darker overhead
  L[0] *= 1 - 0.2 * high; L[1] *= (1 - 0.11 * low) * (1 + 0.10 * high); L[2] *= (1.05 + 0.75 * low * side) * (1 - 0.10 * high);
  const m = Math.max(...L); for (let k = 0; k < 3; k++) L[k] = Math.max(L[k], 0.07 * m) * (1 - 0.2 * sstep(0.2, 1.2, e));
  T.set(L, (j * LUT_W + i) * 3);
}
export function toHalf(v) { if (v >= 65504) return 0x7bff; if (v < 6e-8) return 0; const e = Math.floor(Math.log2(v)); if (e < -14) return Math.round(v / 2 ** -24); let m = Math.round((v / 2 ** e - 1) * 1024), x = e + 15; if (m === 1024) { m = 0; x++; } return (x << 10) | m; }
const H = new Uint16Array(LUT_W * LUT_H * 4); for (let i = 0; i < LUT_W * LUT_H; i++) { for (let k = 0; k < 3; k++) H[i * 4 + k] = toHalf(T[i * 3 + k]); H[i * 4 + 3] = 0x3c00; }
writeFileSync(OUT + 'sky.bin', H); writeFileSync(new URL('./sky-table.f32', import.meta.url), T);
// Sunlight by height for the clouds and the land, on the same scale as the table (GAIN times the light above the air).
const light = []; for (let h = 0; h <= 12; h += 0.5) light.push(sunT(h, sun[1], [0, 0, 0]).map((v) => v * GAIN));
const avg = (dirY) => { const s = [0, 0, 0]; let w = 0; for (let q = 0; q < 400; q++) { const y = (q + 0.5) / 400, a = q * 2.399963, c = Math.max(0, dirY * y + (1 - dirY) * 0.5), i = Math.round(Math.sqrt(Math.abs(((a + Math.PI) % (2 * Math.PI)) - Math.PI) / Math.PI) * (LUT_W - 1)), j = Math.round(Math.sqrt(Math.asin(y) / (Math.PI / 2)) * (LUT_H - 1)), o = (j * LUT_W + i) * 3; for (let k = 0; k < 3; k++) s[k] += T[o + k] * c; w += c; } return s.map((v) => v / w); };
writeFileSync(new URL('./light.json', import.meta.url), JSON.stringify({ sunByHalfKm: light, skyAverage: avg(1) }));
const show = (a, e) => { const i = Math.round(Math.sqrt(a / 180) * (LUT_W - 1)), j = Math.round(Math.sqrt(e / 90) * (LUT_H - 1)); return [...T.subarray((j * LUT_W + i) * 3, (j * LUT_W + i) * 3 + 3)].map((v) => v.toFixed(3)).join(' '); };
for (const a of [3, 30, 60, 100, 180]) console.log(a, [1, 5, 15, 40, 90].map((e) => show(a, e)).join(' | ')); console.log('sun', light[0], light[4], 'avg', avg(1));
