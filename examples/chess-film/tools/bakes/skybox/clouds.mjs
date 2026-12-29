// Step 2. Cloud layers, ray marched on a round earth with the low sun, stored as a ratio to the clear sky.
//   node tools/bakes/skybox/clouds.mjs [--size=2560] [--jobs=4]     writes clouds-<size>.webp for each quality level
// Layers: broken stratocumulus at 1.3 km, a rippled altocumulus sheet at 3.6 km, thin cirrus at 8.5 km.
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { OUT, RATIO_STOPS, SUN_ELEVATION, clamp, lerp, sstep, fbm, noise, discElevation, loadTable } from './common.mjs';
const arg = (k, d) => +(process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d);

if (isMainThread) {
  const S = arg('size', 2560), jobs = arg('jobs', 4), buf = new SharedArrayBuffer(S * S * 12), next = new SharedArrayBuffer(4), t0 = Date.now();
  await Promise.all(Array.from({ length: jobs }, () => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { S, buf, next } }); w.on('error', no); w.on('exit', ok); })));
  const F = new Float32Array(buf); console.log(`marched ${S}x${S} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const [size, q] of S >= 2048 ? [[2048, 88], [1536, 86], [1024, 84]] : [[S, 88]]) {
    const o = Buffer.alloc(size * size * 3), k = S / size; // box filter in linear light, then encode
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const c = [0, 0, 0]; let w = 0;
      for (let v = Math.floor(y * k); v < (y + 1) * k; v++) for (let u = Math.floor(x * k); u < (x + 1) * k; u++) { const i = (v * S + u) * 3, wt = (Math.min(v + 1, (y + 1) * k) - Math.max(v, y * k)) * (Math.min(u + 1, (x + 1) * k) - Math.max(u, x * k)); for (let j = 0; j < 3; j++) c[j] += F[i + j] * wt; w += wt; }
      for (let j = 0; j < 3; j++) o[(y * size + x) * 3 + j] = Math.round(clamp(Math.log2(c[j] / w) / RATIO_STOPS / 2 + 0.5) * 255); }
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${size}x${size}`, '-i', '-', '-c:v', 'libwebp', '-quality', String(q), '-compression_level', '6', '-preset', 'photo', '-map_metadata', '-1', '-fflags', '+bitexact', `${OUT}clouds-${size}.webp`], { input: o, maxBuffer: 1e9 }); if (r.status) throw new Error(r.stderr.toString());
  }
} else {
  const { S, buf, next } = workerData, F = new Float32Array(buf), N = new Int32Array(next), table = loadTable(), R = 6371;
  const { sunByHalfKm, skyAverage } = JSON.parse(readFileSync(new URL('./light.json', import.meta.url)));
  const sunAt = (h, k) => { const x = clamp(h * 2, 0, 23.99), i = Math.floor(x); return lerp(sunByHalfKm[i][k], sunByHalfKm[i + 1][k], x - i); };
  const sx = 0, sy = Math.sin(SUN_ELEVATION), sz = Math.cos(SUN_ELEVATION), warm = table(0.5, 0.05, [0, 0, 0]).slice(), hg = (g, m) => (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * m) ** 1.5);
  // Density by layer: x, z in km, h height above the sea. detail = false skips the fine erosion (used towards the sun).
  const low = (x, z, h, detail) => {
    const u = (h - 1.15) / 0.95; if (u <= 0 || u >= 1) return 0;
    const cover = fbm(x * 0.055 + 3.1, 1.7, z * 0.085 + 8.4, 3) * 0.75 + 0.07 + 0.1 * sstep(15, 60, Math.hypot(x, z)); if (cover < -0.12) return 0;
    let d = fbm(x * 0.42, h * 0.7 + 5, z * 0.52, 3) * 0.55 + cover - 0.16; d -= 0.62 * u * u + 0.22 * sstep(0.16, 0, u); if (d <= -0.05) return 0;
    if (detail) d -= (0.5 + 0.5 * fbm(x * 1.9, h * 2.6, z * 1.9, 5, 0.58)) * 0.36 * (1 - sstep(0.1, 0.5, d)); return clamp(d * 3.2) * 11;
  };
  const mid = (x, z, h, detail) => {
    const u = (h - 3.4) / 0.42; if (u <= 0 || u >= 1) return 0;
    const cover = fbm(x * 0.028 + 40, 6.2, z * 0.04 + 1, 3) + 0.03; if (cover < -0.05) return 0;
    const wx = x + 1.2 * noise(x * 0.12, 3, z * 0.12), wz = z + 1.2 * noise(x * 0.12, 8, z * 0.12);
    let d = noise(wx * 0.95 + wz * 0.2, h * 1.5, wz * 1.35) * 0.42 + noise(wx * 0.3, 4.4, wz * 0.3) * 0.25 + cover * 0.95 + 0.12 - 1.1 * (u - 0.4) ** 2; if (d <= 0) return 0;
    if (detail) d -= (0.5 + 0.5 * fbm(wx * 2.2, h * 5, wz * 3.4, 5, 0.66)) * 0.62; return clamp(d * 1.7) * 3.4;
  };
  const cirrus = (x, z) => { const a = x * 0.8 + z * 0.6, b = z * 0.8 - x * 0.6, w = 2.5 * noise(x * 0.03, 11, z * 0.03), c = fbm(x * 0.02 + 9, 2, z * 0.02 + 5, 2); return sstep(-0.05, 0.6, c + 0.1) * sstep(0.02, 0.75, fbm((a + w) * 0.035, 21, (b + w * 2) * 0.24, 5, 0.58) + 0.2) * 0.3; };
  const shell = (e, h) => { const s = R * Math.sin(e); return Math.sqrt(s * s + 2 * R * h + h * h) - s; };
  function layer(rho, h0, h1, dir, e, m, max, st) {
    const t0 = shell(e, h0), t1 = Math.min(shell(e, h1), t0 + max); if (t0 > 170) return; const n = Math.round(clamp((t1 - t0) / 0.13, 30, 150)), dt = (t1 - t0) / n;
    const a = Math.atan2(dir[0], dir[2]), sunAng = Math.hypot(a * 0.5, e - SUN_ELEVATION) / 0.0175; // keep the disc itself clear: the sun stands in a gap
    const gap = (h0 < 3 ? sstep(1.4, 4, sunAng) : sstep(0.5, 6, sunAng)) * (1 - sstep(0.36, 0.72, e)); // and nothing heavy overhead if (gap <= 0) return;
    for (let i = 0; i < n && st.T > 0.01; i++) {
      const t = t0 + (i + st.j) * dt, x = dir[0] * t, z = dir[2] * t, h = dir[1] * t + (x * x + z * z) / (2 * R), d = rho(x, z, h, true) * gap; if (d <= 0) continue;
      let od = 0, p = 0; for (const q of [0.06, 0.16, 0.34, 0.7, 1.5, 3.2]) { od += rho(x + sx * (p + q) / 2, z + sz * (p + q) / 2, h + sy * (p + q) / 2, false) * (q - p); p = q; }
      let L = 0, A = 1, B = 1; for (let o = 0; o < 4; o++) { L += B * Math.exp(-od * A) * (0.55 * hg(0.78 * A, m) + 0.45 * hg(-0.18 * A, m)); A *= 0.42; B *= 0.62; }
      const up = clamp((h - h0) / (h1 - h0)), al = 1 - Math.exp(-d * dt), far = Math.exp(-t / 52), w = st.T * al;
      for (let k = 0; k < 3; k++) { const amb = skyAverage[k] * (0.5 + 0.75 * up) + warm[k] * 0.1 * (1 - up * 0.6), c = L * sunAt(h, k) * 1.15 + amb; st.L[k] += w * (c * far + st.sky[k] * (1 - far)); } st.T *= 1 - al;
    }
  }
  const st = { L: [0, 0, 0], T: 1, sky: [0, 0, 0], j: 0 };
  for (;;) {
    const y = Atomics.add(N, 0, 1); if (y >= S) break;
    for (let x = 0; x < S; x++) {
      const px = (x + 0.5) / S * 2 - 1, pz = (y + 0.5) / S * 2 - 1, r = Math.hypot(px, pz), o = (y * S + x) * 3; if (r > 1.02) { F[o] = F[o + 1] = F[o + 2] = 1; continue; }
      const e = Math.max(discElevation(r), 0.0012), a = Math.atan2(px, pz), c = Math.cos(e), dir = [Math.sin(a) * c, Math.sin(e), Math.cos(a) * c], m = dir[1] * sy + dir[2] * sz;
      st.L.fill(0); st.T = 1; st.j = 0.25 + 0.5 * (((Math.imul(x * 73856093 ^ y * 19349663, 0x9e3779b1) >>> 8) & 1023) / 1023); table(a, e, st.sky);
      layer(low, 1.15, 2.1, dir, e, m, 26, st); layer(mid, 3.4, 3.82, dir, e, m, 22, st);
      if (st.T > 0.01) { const t = shell(e, 8.5), d = cirrus(dir[0] * t, dir[2] * t) * Math.min(3, 1 / Math.max(dir[1], 0.2)) * 0.7, al = 1 - Math.exp(-d), far = Math.exp(-t / 90), ph = 0.7 * hg(0.7, m) + 0.05;
        for (let k = 0; k < 3; k++) st.L[k] += st.T * al * ((ph * sunAt(8.5, k) * [0.95, 0.74, 0.55][k] + skyAverage[k] * 0.9) * far + st.sky[k] * (1 - far)); st.T *= 1 - al; }
      let top = 0; for (let k = 0; k < 3; k++) { F[o + k] = Math.max(0.13, (st.L[k] + st.T * st.sky[k]) / st.sky[k]); top = Math.max(top, F[o + k]); } if (top > 4) { const f = (4 + 3.8 * (1 - Math.exp(-(top - 4) / 3.8))) / top; for (let k = 0; k < 3; k++) F[o + k] *= f; } // roll off, same hue
    }
  }
  parentPort.close();
}
