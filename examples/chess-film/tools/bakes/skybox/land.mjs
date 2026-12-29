// Step 3. Draws harbour.mjs into a cylinder panorama (-12 to 10 degrees) with a small software rasteriser: sun shadow maps, sky fill, haze, reflections.
//   node tools/bakes/skybox/land.mjs [--fast] [--jobs=4]     writes land-<width>.webp and lights.json
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { OUT, EYE, BAND_LOW, BAND_HIGH, LAND_MAX, LAND_REF_EL, SUN_ELEVATION, clamp, lerp, sstep, fbm, noise, rng, loadTable } from './common.mjs';
const fast = process.argv.includes('--fast'), W = fast ? 4096 : 8192, H = W / 16, SS = fast ? 2 : 4, TILE = 256, PI = Math.PI, SE = Math.sin(SUN_ELEVATION), CE = Math.cos(SUN_ELEVATION), SPAN = BAND_HIGH - BAND_LOW;
// Shadow maps seen from the sun: u = x, v = y cos - z sin. One for the harbour, one for the far land.
const CASC = [{ R: 1900, u: 8192, v: 1200, v0: -170, v1: 330 }, { R: 17000, u: 6144, v: 1400, v0: -1400, v1: 2000 }];
const buffer = (Type, n) => new Type(new SharedArrayBuffer(n * Type.BYTES_PER_ELEMENT));

async function main() {
  const { build } = await import('./harbour.mjs'), t0 = Date.now(), S = build(), nt = S.kind.length, secs = () => ((Date.now() - t0) / 1000).toFixed(0), geo = {};
  for (const k of ['pos', 'tint', 'kind']) { geo[k] = buffer(S[k].constructor, S[k].length); geo[k].set(S[k]); }
  console.log(`${nt} triangles, ${S.lamps.length} lamps, ${secs()} s`);
  const shadow = CASC.map((c) => {
    const M = buffer(Float32Array, c.u * c.v).fill(-1e9), p = geo.pos;
    for (let t = 0; t < nt; t++) {
      const q = []; for (let i = 0; i < 3; i++) { const o = t * 9 + i * 3, x = p[o], y = p[o + 1], z = p[o + 2]; if (Math.abs(x) > c.R || Math.abs(z) > c.R) break; q.push([(x / c.R + 1) / 2 * c.u, (y * CE - z * SE - c.v0) / (c.v1 - c.v0) * c.v, y * SE + z * CE]); } if (q.length < 3) continue;
      const [a, b, d] = q, ar = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]); if (Math.abs(ar) < 1e-9) continue;
      const y1 = Math.min(c.v - 1, Math.floor(Math.max(a[1], b[1], d[1]))), x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))), x1 = Math.min(c.u - 1, Math.floor(Math.max(a[0], b[0], d[0])));
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))); y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const X = x + 0.5 - a[0], Y = y + 0.5 - a[1], w1 = (X * (d[1] - a[1]) - (d[0] - a[0]) * Y) / ar, w2 = ((b[0] - a[0]) * Y - X * (b[1] - a[1])) / ar; if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
        const z = a[2] + w1 * (b[2] - a[2]) + w2 * (d[2] - a[2]), o = y * c.u + x; if (z > M[o]) M[o] = z;
      }
    }
    return M;
  });
  const rgba = buffer(Float32Array, W * H * 4), depth = buffer(Float32Array, W * H), next = buffer(Int32Array, 1), jobs = +(process.argv.find((a) => a.startsWith('--jobs='))?.slice(7) ?? 4);
  await Promise.all(Array.from({ length: jobs }, () => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2), workerData: { geo, shadow, rgba, depth, next } }); w.on('error', no); w.on('exit', ok); })));
  console.log(`drawn in ${secs()} s`);

  for (const [w, q] of fast ? [[4096, 84]] : [[8192, 86], [6144, 85], [4096, 84]]) {
    const k = W / w, h = H / k, o = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = [0, 0, 0, 0]; let n = 0;
      for (let v = Math.floor(y * k); v < (y + 1) * k; v++) for (let u = Math.floor(x * k); u < (x + 1) * k; u++) { const wt = (Math.min(v + 1, (y + 1) * k) - Math.max(v, y * k)) * (Math.min(u + 1, (x + 1) * k) - Math.max(u, x * k)), i = (v * W + u) * 4; for (let j = 0; j < 4; j++) c[j] += rgba[i + j] * wt; n += wt; }
      const i = (y * w + x) * 4, a = c[3] / n; o[i + 3] = Math.round(clamp(a) * 255); if (a > 0.002) for (let j = 0; j < 3; j++) o[i + j] = Math.round(clamp(c[j] / c[3] / LAND_MAX) ** (1 / 2.2) * 255);
    }
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', '-', '-c:v', 'libwebp', '-pix_fmt', 'yuva420p', '-quality', String(q), '-compression_level', '6', '-map_metadata', '-1', '-fflags', '+bitexact', `${OUT}land-${w}.webp`], { input: o, maxBuffer: 1e9 }); if (r.status) throw new Error(r.stderr.toString());
  }

  // Lamps in sight, and their streaks on open water: [azimuth, elevation, cycles, phase, half width, half height, twinkle, sway, r, g, b]
  const lights = [], R = rng(99), f = (v) => +v.toFixed(5), glow = (c, k) => [f(c[0] * k), f(c[1] * k * 0.78), f(c[2] * k * 0.6)], hit = (a, e) => { const x = Math.floor((a / (2 * PI) + 0.5) * W), y = Math.floor((BAND_HIGH - e) / SPAN * H); return y < 0 || y >= H ? 1 : depth[y * W + x]; };
  for (const l of S.lamps) {
    const a = Math.atan2(l.p[0], l.p[2]), d = Math.hypot(l.p[0], l.p[2]), e = Math.atan((l.p[1] - EYE) / d); if (hit(a, e) > 1.004 / d) continue;
    const wide = l.w / d * 0.85, size = Math.max(0.00075, wide), gain = 0.95 * Math.exp(-d / 9000) * Math.min(1, wide / 0.00075), ph = R() * 6.283, cyc = Math.round(lerp(140, 620, R()));
    lights.push([f(a), f(e), cyc, f(ph), f(size), f(size), f(l.twinkle), 0, ...glow(l.color, gain)]);
    if (l.streak && l.p[1] < 30) { const er = -Math.atan((EYE + l.p[1]) / d); if (hit(a, er) === 0 && hit(a, er - 0.004) === 0) lights.push([f(a), f(er - 0.006), cyc + 300, f(ph), f(size * 1.3), f(Math.max(0.010, 2.4 * size)), 0.45, 1, ...glow(l.color, gain * 0.3)]); }
  }
  const lt = JSON.parse(readFileSync(new URL('./light.json', import.meta.url)));
  writeFileSync(OUT + 'lights.json', JSON.stringify({ sun: lt.sunByHalfKm[0].map(f), sky: lt.skyAverage.map(f), lights })); console.log(`${lights.length} light quads, ${secs()} s`);
}

function work() {
  const { geo: { pos, tint, kind }, shadow, rgba, depth, next } = workerData, nt = kind.length, table = loadTable(), { sunByHalfKm: [SUN], skyAverage: SKY } = JSON.parse(readFileSync(new URL('./light.json', import.meta.url)));
  const w = TILE * SS, h = H * SS, FW = W * SS, z0 = new Float32Array(w * h), id0 = new Int32Array(w * h), z1 = new Float32Array(w * h), id1 = new Int32Array(w * h);
  const az = new Float32Array(nt * 3), flat = new Float32Array(nt * 3); for (let i = 0; i < nt * 3; i++) { const x = pos[i * 3], z = pos[i * 3 + 2]; az[i] = (Math.atan2(x, z) / (2 * PI) + 0.5) * FW; flat[i] = Math.hypot(x, z); }
  const row = (y, d) => (BAND_HIGH - Math.atan((y - EYE) / d)) / SPAN * h;
  /** Nearest triangle per sample. Z holds inverse distance. mirror draws the scene upside down under the water. */
  function fill(Z, I, x0, m) {
    Z.fill(0); I.fill(-1);
    for (let t = 0; t < nt; t++) {
      const a = az[t * 3]; let b = az[t * 3 + 1], c = az[t * 3 + 2]; if (b - a > FW / 2) b -= FW; else if (a - b > FW / 2) b += FW; if (c - a > FW / 2) c -= FW; else if (a - c > FW / 2) c += FW;
      for (const sh of [0, -FW, FW]) {
        const ax = a - x0 + sh, bx = b - x0 + sh, cx = c - x0 + sh, lo = Math.min(ax, bx, cx), hi = Math.max(ax, bx, cx); if (hi < 0 || lo >= w) continue;
        const ay = row(pos[t * 9 + 1] * m, flat[t * 3]), by = row(pos[t * 9 + 4] * m, flat[t * 3 + 1]), cy = row(pos[t * 9 + 7] * m, flat[t * 3 + 2]), ar = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(ar) < 1e-7) continue;
        const y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy))), xe = Math.min(w - 1, Math.floor(hi)), xs = Math.max(0, Math.floor(lo)), ia = 1 / flat[t * 3], ib = 1 / flat[t * 3 + 1] - ia, ic = 1 / flat[t * 3 + 2] - ia;
        for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= y1; y++) for (let x = xs; x <= xe; x++) { const X = x + 0.5 - ax, Y = y + 0.5 - ay, u = (X * (cy - ay) - (cx - ax) * Y) / ar, v = ((bx - ax) * Y - X * (by - ay)) / ar; if (u < 0 || v < 0 || u + v > 1) continue; const z = ia + u * ib + v * ic, o = y * w + x; if (z > Z[o]) { Z[o] = z; I[o] = t; } }
      }
    }
  }
  const lit = (x, y, z) => {
    const i = Math.abs(x) < 1880 && Math.abs(z) < 1880 ? 0 : 1, c = CASC[i], M = shadow[i], d = y * SE + z * CE + (i ? 45 : 1.4), u = (x / c.R + 1) / 2 * c.u, v = (y * CE - z * SE - c.v0) / (c.v1 - c.v0) * c.v; let s = 0;
    for (const [p, q] of [[-0.6, -0.4], [0.5, -0.6], [0.6, 0.5], [-0.4, 0.6]]) { const X = Math.floor(u + p), Y = Math.floor(v + q); if (X < 0 || Y < 0 || X >= c.u || Y >= c.v || M[Y * c.u + X] < d) s++; } return s / 4;
  };
  const sideSky = Array.from({ length: 64 }, (_, i) => { const a = (i / 64 * 2 - 1) * PI, s = [0, 0, 0], q = [0, 0, 0]; let n = 0; for (let da = -1.2; da <= 1.21; da += 0.3) for (const e of [0.04, 0.15, 0.35, 0.7]) { table(a + da, e, q); const c = Math.cos(da) * Math.cos(e) ** 2; for (let k = 0; k < 3; k++) s[k] += q[k] * c; n += c; } return s.map((v) => v / n); });
  const ref = [0, 0, 0], al = [0, 0, 0];
  function shade(t, a, r, el, out, mirror) {
    const o = t * 9, x = Math.sin(a) * r, z = Math.cos(a) * r, y = (EYE + Math.tan(el) * r) * (mirror ? -1 : 1), k = kind[t];
    const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2], vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    if (k === 0 ? ny < 0 : -nx * x - nz * z + ny * (EYE - y) < 0) l = -l; nx /= l; ny /= l; nz /= l;
    let ao = 1; for (let c = 0; c < 3; c++) al[c] = tint[t * 3 + c]; const glow = k === 1 && al[0] > 1;
    if (k === 0) { // grass, woods, bare rock on steep ground, stone at the waterline
      const s = Math.min(1, 900 / r), n1 = fbm(x * 0.02 * s, 3, z * 0.02 * s, 4), n2 = noise(x * 0.12 * s, y * 0.1, z * 0.12 * s), rock = sstep(0.80, 0.55, ny), wood = sstep(0.02, 0.3, n1 + 0.2 * n2), edge = sstep(5, 3.4, y);
      al[0] = lerp(lerp(lerp(0.115, 0.05, wood), 0.21, rock), 0.25, edge); al[1] = lerp(lerp(lerp(0.105, 0.058, wood), 0.175, rock), 0.225, edge); al[2] = lerp(lerp(lerp(0.05, 0.03, wood), 0.14, rock), 0.19, edge); for (let c = 0; c < 3; c++) al[c] *= 1 + 0.35 * n2;
      nx += 0.35 * n1; nz += 0.35 * n2; l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    } else if (k === 1) { const g = 1 + 0.10 * noise(x * 0.9, y * 0.7, z * 0.9); for (let c = 0; c < 3; c++) al[c] *= g; if (y < 1.1) ao = 0.6; } else if (k === 2) ao = 0.55 + 0.45 * clamp(ny + 0.6);
    const nl = ny * SE + nz * CE, dif = k === 3 ? Math.max(nl, 0) * 0.7 + 0.35 * Math.max(-nl, 0) : Math.max(nl, 0), sun = dif > 0 ? lit(x + nx * 0.5, y + ny * 0.5, z + nz * 0.5) : 0, side = sideSky[Math.floor((Math.atan2(nx, nz) / (2 * PI) + 1.5) * 64) % 64], haze = 1 - Math.exp(-r / 15000); table(a, LAND_REF_EL, ref);
    for (let c = 0; c < 3; c++) { const L = glow ? al[c] * 0.6 : al[c] * (SUN[c] * 0.8 * dif * sun / PI + ao * (SKY[c] * (0.5 + 0.5 * ny) * 0.9 + side[c] * (1 - Math.abs(ny)) * 0.55 + 0.05)); out[c] = Math.min(LAND_MAX, (L * (1 - haze) + ref[c] * haze * [0.74, 0.92, 1.45][c]) / ref[c]); }
  }
  const out = [0, 0, 0], tile = new Float32Array(TILE * H * 4), part = 1 / SS / SS;
  for (;;) {
    const T = Atomics.add(next, 0, 1); if (T * TILE >= W) break; const x0 = T * TILE * SS; fill(z0, id0, x0, 1); fill(z1, id1, x0, -1); tile.fill(0);
    for (let y = 0; y < H; y++) for (let x = 0; x < TILE; x++) {
      const o = (y * W + T * TILE + x) * 4, q = (y * TILE + x) * 4; let zm = 0;
      for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
        const X = x * SS + i, Y = y * SS + j, s = Y * w + X, a = ((x0 + X + 0.5) / FW - 0.5) * 2 * PI, el = BAND_HIGH - (Y + 0.5) / h * SPAN, sea = el < 0 ? -Math.tan(el) / EYE : 0; // inverse distance to the water
        if (id0[s] >= 0 && z0[s] > sea) { shade(id0[s], a, 1 / z0[s], el, out, false); for (let c = 0; c < 3; c++) rgba[o + c] += out[c] * part; rgba[o + 3] += part; zm = Math.max(zm, z0[s]); }
        else if (sea > 0 && id1[s] >= 0 && z1[s] < sea) { shade(id1[s], a, 1 / z1[s], el, out, true); for (let c = 0; c < 3; c++) tile[q + c] += out[c] * part; tile[q + 3] += part; }
      }
      depth[y * W + T * TILE + x] = zm;
    }
    // Reflections, drawn out by the waves, more so nearer. Composited under the land.
    for (let y = 0; y < H; y++) {
      const el = BAND_HIGH - (y + 0.5) / H * SPAN; if (el >= 0) continue; const spread = -el * 0.09 / SPAN * H + 0.7, n = 11;
      for (let x = 0; x < TILE; x++) {
        const o = (y * W + T * TILE + x) * 4, room = 1 - rgba[o + 3]; if (room < 0.02) continue; const wob = noise((T * TILE + x) * 0.05 * 8192 / W, y * 0.9 * 8192 / W, 3) * spread * 0.9, c = [0, 0, 0, 0]; let wt = 0;
        for (let i = 0; i < n; i++) { const u = (i + 0.5) / n * 2 - 1, yy = Math.round(y + wob + u * spread * 1.6), k = Math.exp(-u * u * 2.2); wt += k; if (yy < 0 || yy >= H) continue; const q = (yy * TILE + x) * 4; for (let j = 0; j < 4; j++) c[j] += tile[q + j] * k; }
        const k = room * 0.62 / wt; if (c[3] > 0) for (let j = 0; j < 4; j++) rgba[o + j] += c[j] * k;
      }
    }
  }
  parentPort.close();
}
if (isMainThread) await main(); else work();
