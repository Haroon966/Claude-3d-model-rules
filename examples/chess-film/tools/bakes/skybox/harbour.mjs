// The harbour as triangles, in metres around the viewer (sea level y = 0). Angles in degrees from the sun, growing to the left as seen.
import { rng, clamp, lerp, sstep, fbm, noise } from './common.mjs';
const D = Math.PI / 180, polar = (a, d, y = 0) => [Math.sin(a * D) * d, y, Math.cos(a * D) * d];
const curve = (pts, x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], sstep(pts[i - 1][0], pts[i][0], x)); return pts.at(-1)[1]; };

// Coasts: edges a0..a1, shoreline distance and hill height by angle, slope length, quay
const COASTS = [
  { a0: -110, a1: -64, shore: [[-110, 640], [-103, 560], [-95, 575], [-85, 610], [-75, 625], [-64, 650]], top: [[-110, 46], [-99, 74], [-88, 92], [-77, 70], [-64, 34]], run: 330, deep: 1500, quay: 1 },
  { a0: 72, a1: 166, shore: [[72, 2300], [95, 1700], [125, 1350], [150, 1700], [166, 2400]], top: [[72, 60], [100, 150], [130, 175], [166, 90]], run: 620, deep: 2600, quay: 0 },
];
// Far land: centre angle, distance, half width in degrees, half depth in metres, height
const FAR = [[-25, 9000, 11, 1800, 250], [-37, 9400, 9, 1500, 135], [-53, 14200, 11, 2200, 250], [-82, 7400, 24, 2300, 470], [-106, 6900, 17, 1900, 330], [-143, 12500, 17, 2400, 380], [-166, 13800, 12, 2200, 210], [13, 12500, 9, 2000, 190], [37, 8200, 9, 1500, 170], [52, 9500, 10, 1700, 260], [120, 6500, 40, 2400, 420], [-37, 3700, 1.9, 190, 30]];

/** Ground height at (angle, distance). Below zero is water. */
export function ground(a, d) {
  let h = -6; const x = Math.sin(a * D) * d, z = Math.cos(a * D) * d;
  for (const c of COASTS) {
    if (a < c.a0 - 6 || a > c.a1 + 6) continue;
    const side = Math.min(a - c.a0, c.a1 - a) * D * d, wob = (c.quay ? 6 * sstep(0, 80, Math.abs(side)) : 90) * fbm(x * 0.004, 3, z * 0.004, 3), back = d - curve(c.shore, a), s = Math.min(back + wob, side * 1.1 + wob * 2 - Math.max(0, back) * 0.55, c.deep - back); // the coast falls away behind its ends
    if (s < -12) continue;
    const top = curve(c.top, a), up = c.quay ? 40 : 8, n = fbm(x * 0.0035 + 4, 1, z * 0.0035, 4);
    let b = sstep(0, up * 0.3, s) * (c.quay ? 3.2 : 9) - 6 * sstep(0, -8, s) + Math.max(0, 1 - Math.exp(-Math.max(0, s - up) / c.run * 1.7)) * top * (1 + 0.42 * n);
    if (s > up) b += 1.4 * fbm(x * 0.03, 7, z * 0.03, 3) * sstep(up, up + 40, s);
    h = Math.max(h, b);
  }
  for (const [ca, cd, wa, wd, top] of FAR) {
    const da = (a - ca) / wa, dd = (d - cd) / wd, q = da * da + dd * dd; if (q > 1.5) continue;
    const n = fbm(x * 0.9 / wd + ca, 2.2, z * 0.9 / wd, 6, 0.52), k = 1 - q + 0.5 * n; if (k <= 0) continue;
    const rid = 1 - Math.abs(noise(x * 1.7 / wd, 9 + ca, z * 1.7 / wd)); h = Math.max(h, top * (0.10 * sstep(0, 0.05, k) + 0.9 * k ** 1.25 * (0.62 + 0.42 * rid)) - 2);
  }
  return h;
}

export function build() {
  const pos = [], tint = [], kind = [], lamps = []; // kind 0 ground, 1 built, 2 foliage, 3 cloth
  const tri = (a, b, c, col, k = 1) => { pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); tint.push(col[0], col[1], col[2]); kind.push(k); };
  const quad = (a, b, c, d, col, k) => { tri(a, b, c, col, k); tri(a, c, d, col, k); };

  // Ground grid: fine in angle, spaced by distance. Cells under water are left out.
  const NA = 4096, rows = []; for (let d = 480; d < 17500; d *= d < 1400 ? 1.007 : 1.013) rows.push(d);
  let prev = null;
  for (const d of rows) {
    const row = new Float32Array(NA + 1); for (let i = 0; i < NA; i++) row[i] = ground(i / NA * 360 - 180, d); row[NA] = row[0];
    if (prev) for (let i = 0; i < NA; i++) {
      const h = [prev.row[i], prev.row[i + 1], row[i + 1], row[i]]; if (Math.max(...h) < -1) continue;
      const a0 = i / NA * 360 - 180, a1 = (i + 1) / NA * 360 - 180; quad(polar(a0, prev.d, h[0]), polar(a1, prev.d, h[1]), polar(a1, d, h[2]), polar(a0, d, h[3]), [0, 0, 0], 0);
    }
    prev = { d, row };
  }

  // Local frames: origin o, z forward (towards the viewer for houses), x right, y up.
  const frame = (o, yaw) => { const s = Math.sin(yaw), c = Math.cos(yaw); return (x, y, z) => [o[0] + x * c + z * s, o[1] + y, o[2] - x * s + z * c]; };
  const box = (F, x0, x1, y0, y1, z0, z1, col, k) => {
    quad(F(x0, y0, z1), F(x1, y0, z1), F(x1, y1, z1), F(x0, y1, z1), col, k); quad(F(x1, y0, z0), F(x0, y0, z0), F(x0, y1, z0), F(x1, y1, z0), col, k);
    quad(F(x1, y0, z1), F(x1, y0, z0), F(x1, y1, z0), F(x1, y1, z1), col, k); quad(F(x0, y0, z0), F(x0, y0, z1), F(x0, y1, z1), F(x0, y1, z0), col, k); quad(F(x0, y1, z1), F(x1, y1, z1), F(x1, y1, z0), F(x0, y1, z0), col, k);
  };
  const gable = (F, w, d, y, rise, col, wall, along = false) => { // ridge along x, or along z
    const W = along ? d : w, Q = along ? w : d, p = along ? (x, yy, z) => F(z, yy, -x) : F, over = 0.35, e = Q / 2 + over, L = W / 2 + over, yo = y - over * rise / (Q / 2);
    quad(p(-L, yo, e), p(L, yo, e), p(L, y + rise, 0), p(-L, y + rise, 0), col); quad(p(L, yo, -e), p(-L, yo, -e), p(-L, y + rise, 0), p(L, y + rise, 0), col);
    tri(p(W / 2, y, Q / 2), p(W / 2, y, -Q / 2), p(W / 2, y + rise, 0), wall); tri(p(-W / 2, y, -Q / 2), p(-W / 2, y, Q / 2), p(-W / 2, y + rise, 0), wall);
  };
  const cone = (o, r, h, n, col, k = 1, r1 = 0) => { const p = (t, q, y) => [o[0] + Math.sin(t) * q, o[1] + y, o[2] + Math.cos(t) * q]; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI; quad(p(a, r, 0), p(b, r, 0), p(b, r1, h), p(a, r1, h), col, k); } };
  const lamp = (p, w, color, twinkle, streak) => lamps.push({ p, w, color, twinkle, streak });

  const R = rng(4711), pick = (l) => l[Math.floor(R() * l.length)];
  const WALL = [[0.62, 0.54, 0.42], [0.68, 0.62, 0.52], [0.55, 0.40, 0.30], [0.60, 0.47, 0.38], [0.44, 0.42, 0.39], [0.66, 0.56, 0.36], [0.50, 0.47, 0.43]];
  const ROOF = [[0.30, 0.13, 0.08], [0.26, 0.12, 0.08], [0.34, 0.16, 0.10], [0.14, 0.14, 0.16], [0.17, 0.16, 0.16]], GLASS = [0.035, 0.04, 0.05], LIT = [1.1, 0.62, 0.26];
  function house(a, d, w, dep, storeys, turn, lit) {
    const g = Math.max(2.5, ground(a, d)), F = frame(polar(a, d, g), a * D + Math.PI + turn), H = storeys * 2.9 + 0.6, wall = pick(WALL).map((c) => c * (0.70 + R() * 0.25)), along = R() < 0.35, front = dep / 2 + 0.12;
    box(F, -w / 2, w / 2, -4, H, -dep / 2, dep / 2, wall); gable(F, w, dep, H, (along ? w : dep) * (0.36 + R() * 0.12), pick(ROOF).map((c) => c * (0.85 + R() * 0.3)), wall, along);
    const cx = (R() - 0.5) * w * 0.6; box(F, cx - 0.5, cx + 0.5, H, H + dep * 0.42 + 1.4, -1.6, -0.6, [0.3, 0.2, 0.16]);
    const pane = (x0, x1, y0, y1, col) => quad(F(x0, y0, front), F(x1, y0, front), F(x1, y1, front), F(x0, y1, front), col), n = Math.max(2, Math.floor((w - 0.8) / 2.3));
    for (let s = 0; s < storeys; s++) for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * (w - 1.6) / n * 1.04, y = 1.0 + s * 2.9, on = R() < lit;
      if (s === 0 && i === Math.floor(n / 2)) { pane(x - 0.55, x + 0.55, 0, 2.2, [0.12, 0.09, 0.07]); continue; }
      pane(x - 0.5, x + 0.5, y, y + 1.5, on ? LIT : GLASS); if (on) lamp(F(x, y + 0.75, front + 0.2), 1.15, [1, 0.56 + R() * 0.12, 0.2 + R() * 0.12], 0.10 + R() * 0.16, d < 700 && R() < 0.5 ? 1 : 0);
    }
  }
  const taken = [], free = (p, r) => taken.every((q) => Math.hypot(q[0] - p[0], q[1] - p[2]) > r + q[2]), shoreAt = (a) => curve(COASTS[0].shore, a), church = polar(-86, 790);
  taken.push([church[0], church[2], 24]);
  // The quay: a nearly closed row of merchants' houses.
  for (let a = -66.2; a > -103;) {
    const w = 7 + R() * 4.5, half = w / shoreAt(a) / D / 2; a -= half;
    if (R() < 0.93) { const d = shoreAt(a) + 33 + R() * 3, p = polar(a, d); house(a, d, w, 11, 2 + Math.floor(R() * 2.6), 0, 0.17); taken.push([p[0], p[2], 6.5]); }
    a -= half + (R() < 0.12 ? 0.55 : 0.02);
  }
  // Behind it, looser up the hill.
  for (let i = 0; i < 2600; i++) {
    const a = -66 - 42 * R(), s = 50 + 330 * R() ** 1.5, d = shoreAt(a) + s, p = polar(a, d); if (R() > 1.1 - s / 420 || (a + 110) * D * d < 60 || !free(p, 6.2)) continue;
    taken.push([p[0], p[2], 6]); house(a, d, 6.5 + R() * 4.5, 6 + R() * 2.5, 1 + Math.floor(R() * 2.2), (R() - 0.5) * 0.7, 0.15);
  }
  { // Church: nave, tower, spire
    const F = frame([church[0], ground(-86, 790), church[2]], -86 * D + Math.PI + 0.9), stone = [0.46, 0.43, 0.38];
    box(F, -13, 13, -4, 9.5, -5.5, 5.5, stone); gable(F, 26, 11, 9.5, 6.5, [0.15, 0.15, 0.17], stone); box(F, 13, 20, -4, 23, -3.5, 3.5, stone); box(F, 12.7, 20.3, 23, 23.7, -3.8, 3.8, [0.4, 0.37, 0.33]);
    const t = F(16.5, 23.7, 0); cone(t, 3.9, 17, 8, [0.13, 0.15, 0.16]); cone([t[0], t[1] + 17, t[2]], 0.12, 2.4, 4, [0.2, 0.17, 0.1]);
    for (let i = -2; i <= 2; i++) quad(F(i * 4.6 - 0.6, 3, 5.7), F(i * 4.6 + 0.6, 3, 5.7), F(i * 4.6 + 0.6, 7.4, 5.7), F(i * 4.6 - 0.6, 7.4, 5.7), GLASS);
    quad(F(15.7, 16, 3.7), F(17.3, 16, 3.7), F(17.3, 20, 3.7), F(15.7, 20, 3.7), GLASS);
  }
  // Trees: irregular crowns between the houses and on the hills.
  for (let i = 0; i < 1500; i++) {
    const near = R() < 0.9, a = near ? -65 - 44 * R() : 75 + 88 * R(), d = near ? shoreAt(a) + 55 + 420 * Math.sqrt(R()) : curve(COASTS[1].shore, a) + 60 + 700 * R(), g = ground(a, d), p = polar(a, d, g);
    if (g < 4 || fbm(p[0] * 0.012, 5, p[2] * 0.012, 2) < -0.08 || (near && !free(p, 2.5))) continue;
    const r = (2.2 + R() * 2.6) * (near ? 1 : 1.5), c = [0.045, 0.06, 0.028].map((v) => v * (0.7 + R() * 0.7)), h = r * (1.1 + R() * 0.7), N = 7, M = 5;
    const V = (u, v) => { const t = u / N * 2 * Math.PI, f = v / M * Math.PI, q = r * (0.86 + 0.3 * noise(Math.sin(t) * 1.7 + i, f * 1.3, Math.cos(t) * 1.7)); return [p[0] + Math.sin(t) * Math.sin(f) * q, p[1] + 1 + h * (1 - Math.cos(f)) * 0.9, p[2] + Math.cos(t) * Math.sin(f) * q]; };
    for (let u = 0; u < N; u++) for (let v = 0; v < M; v++) quad(V(u, v), V((u + 1) % N, v), V((u + 1) % N, v + 1), V(u, v + 1), c, 2);
  }

  function lighthouse(o, h, r) {
    cone(o, r, h, 14, [0.72, 0.68, 0.6], 1, r * 0.68); cone([o[0], o[1] + h, o[2]], r * 0.95, 0.5, 14, [0.2, 0.2, 0.2], 1, r * 0.95); cone([o[0], o[1] + h + 0.5, o[2]], r * 0.5, h * 0.13, 10, [0.9, 0.7, 0.4], 1, r * 0.5); cone([o[0], o[1] + h * 1.13 + 0.5, o[2]], r * 0.66, r * 0.7, 10, [0.22, 0.09, 0.06]);
    lamp([o[0], o[1] + h * 1.07 + 0.5, o[2]], h * 0.16, [1.5, 1.0, 0.55], 0.12, 1);
  }
  { // Breakwater with its light, and two jetties
    const A = polar(-65.5, 655), B = polar(-55.5, 560), N = 60, len = Math.hypot(B[0] - A[0], B[2] - A[2]);
    const q = (t, off, h) => { const o = off + Math.sin(t * Math.PI) * 14; return [lerp(A[0], B[0], t) + o * (B[2] - A[2]) / len, h, lerp(A[2], B[2], t) - o * (B[0] - A[0]) / len]; };
    for (let i = 0; i < N; i++) {
      const y = 3 + 0.25 * noise(i * 0.9, 1, 1), c = [0.3, 0.28, 0.25].map((v) => v * (0.85 + 0.3 * R())), a = i / N, b = (i + 1) / N;
      for (const s of [-1, 1]) quad(q(a, 5.2 * s, -2), q(b, 5.2 * s, -2), q(b, 3 * s, y), q(a, 3 * s, y), c); quad(q(a, -3, y), q(b, -3, y), q(b, 3, y), q(a, 3, y), c.map((v) => v * 1.15));
    }
    cone([B[0], -2, B[2]], 9, 5.4, 14, [0.32, 0.3, 0.27], 1, 7.5); cone([B[0], 3.4, B[2]], 7.5, 0.1, 14, [0.32, 0.3, 0.27]); lighthouse([B[0], 3.4, B[2]], 13, 2.5);
    for (const a of [-74, -89]) {
      const F = frame(polar(a, shoreAt(a) + 4), a * D + Math.PI); box(F, -1.8, 1.8, 1.6, 2.1, 0, 62, [0.2, 0.15, 0.11]);
      for (let i = 1; i < 11; i++) for (const s of [-1.7, 1.7]) box(F, s - 0.2, s + 0.2, -2, 2.9, i * 6, i * 6 + 0.4, [0.14, 0.11, 0.08]);
      box(F, -0.08, 0.08, 2, 4.4, 60.9, 61.1, [0.1, 0.1, 0.1]); lamp(F(0, 4.6, 61), 0.9, [1.2, 0.7, 0.3], 0.2, 1);
    }
  }
  lighthouse(polar(-37, 3700, Math.max(8, ground(-37, 3700))), 24, 4);
  for (const [a, d] of [[92, 1850], [104, 1720], [118, 1500], [121, 1560], [131, 1500], [146, 1850]]) house(a, d, 11, 7, 2, (R() - 0.5) * 0.5, 0.45);

  // Three sided spar between two local points.
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], unit = (p) => { const k = Math.hypot(...p); return p.map((e) => e / k); };
  const strut = (F, a, b, r0, r1, col) => {
    const A = F(...a), B = F(...b), u = unit([B[0] - A[0], B[1] - A[1], B[2] - A[2]]), s = unit(cross(u, Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), w = cross(u, s), P = (o, r, i) => { const t = i * 2.0944; return o.map((e, k) => e + (s[k] * Math.cos(t) + w[k] * Math.sin(t)) * r); };
    for (let i = 0; i < 3; i++) quad(P(A, r0, i), P(A, r0, i + 1), P(B, r1, i + 1), P(B, r1, i), col);
  };
  const WOOD = [0.13, 0.085, 0.05], LINEN = [0.72, 0.66, 0.54], ROPE = [0.05, 0.045, 0.04];
  /** Sailing ship. L hull length, masts [x along the hull as a fraction, height at 44 m], rig 'square' | 'fore', set 0 furled .. 1 full sail. */
  function ship(a, d, heading, L, masts, rig, set, hullCol, bandCol) {
    const F0 = frame(polar(a, d), heading), k = L / 44, F = (x, y, z) => F0(z, y, x), B = L * 0.13, N = 26; // bow at +x
    const st = (i) => { const u = i / N * 2 - 1; return { x: u * L / 2, b: B * (1 - Math.max(0, u) ** 2.6 * 0.97) * (1 - Math.max(0, -u) ** 4 * 0.34), y: (2.9 + 1.5 * Math.max(0, u) ** 2 + 2.7 * Math.max(0, -u) ** 1.7) * k }; };
    const LEV = [[-1.2 * k, 0.62, 0], [0.5 * k, 0.94, 0], [0.45, 1, 1], [0.72, 0.98, 1], [1, 0.9, 1]]; // height (metres, or a share of the rail), width
    const P = (s, l, z) => { const v = LEV[l], y = v[2] ? s.y * v[0] : v[0], u = s.x / L * 2; return F(s.x + y * (u > 0 ? 0.36 * u ** 4 : u < -0.84 ? -0.07 : 0), y, z * s.b * v[1]); };
    for (let i = 0; i < N; i++) { const p = st(i), q = st(i + 1); for (const z of [-1, 1]) for (let l = 0; l < 4; l++) quad(P(p, l, z), P(q, l, z), P(q, l + 1, z), P(p, l + 1, z), l === 2 ? bandCol : hullCol); quad(P(p, 4, -1), P(q, 4, -1), P(q, 4, 1), P(p, 4, 1), [0.24, 0.18, 0.12]); }
    const s0 = st(0), rail = (x) => st((x / L + 0.5) * N).y * 0.92; quad(P(s0, 1, -1), P(s0, 1, 1), P(s0, 4, 1), P(s0, 4, -1), hullCol);
    if (L > 30) for (const z of [-1, 1]) for (let i = 0; i < 3; i++) { const x = s0.x + (1.5 + i * 1.9) * k, zz = z * (st(1.5).b + 0.08), y = s0.y; quad(F(x, y * 0.58, zz), F(x + k, y * 0.58, zz), F(x + k, y * 0.74, zz), F(x, y * 0.74, zz), LIT); lamp(F(x + 0.5 * k, y * 0.66, zz * 1.03), 0.8, [1, 0.58, 0.24], 0.15, 1); }
    if (L > 20) lamp(F(s0.x - 0.8 * k, s0.y + 1.7 * k, 0), 0.8 * Math.max(1, d / 1200), [1.3, 0.75, 0.32], 0.2, 1);
    const bow = [L * 0.5, st(N).y * 0.9, 0], sprit = [L * 0.5 + 9.5 * k, st(N).y + 3.6 * k, 0]; strut(F, bow, sprit, 0.32 * k, 0.12 * k, WOOD);
    masts.forEach(([mx, mh], mi) => {
      const x = mx * L, y0 = rail(x), H = mh * k, X = (y) => x - 0.02 * y, next = masts[mi + 1], b = st((mx + 0.5) * N).b, on = (f) => [X(H * f), H * f, 0];
      strut(F, [x, y0 - 1, 0], on(1), 0.4 * k, 0.1 * k, WOOD); box((p, q, r) => F(X(H * 0.55) + p, H * 0.55 + q, r), -0.9 * k, 0.9 * k, 0, 0.16 * k, -1.3 * k, 1.3 * k, WOOD);
      for (const z of [-1, 1]) { for (let i = 0; i < 5; i++) strut(F, [x - (i - 0.5) * 0.8 * k, y0 + 0.3, z * b * 0.96], on(0.56), 0.045, 0.04, ROPE); for (let i = 0; i < 2; i++) strut(F, [x - (1 + i) * 1.1 * k, H * 0.5, z * 1.1 * k], on(0.86), 0.04, 0.03, ROPE); }
      strut(F, on(0.56), next ? [next[0] * L, rail(next[0] * L), 0] : sprit, 0.05, 0.05, ROPE); strut(F, on(0.88), next ? [next[0] * L, next[1] * k * 0.6, 0] : sprit, 0.04, 0.04, ROPE);
      if (rig === 'square') {
        const ys = [[0.40, 0.23], [0.63, 0.185], [0.82, 0.13]], c = Math.cos(0.35), s = Math.sin(0.35);
        ys.forEach(([f, hw], i) => {
          const y = f * H, W = hw * H, Q = (u, yy, out) => [X(yy) + 0.5 * k + u * s + out * c, yy, u * c - out * s]; strut(F, Q(-W, y, 0), Q(0, y, 0), 0.08 * k, 0.17 * k, WOOD); strut(F, Q(0, y, 0), Q(W, y, 0), 0.17 * k, 0.08 * k, WOOD);
          if (set > 0.3) { if (mi === 0 && i === 0) return; const yb = i ? ys[i - 1][0] * H + 0.5 * k : y0 + 3.2 * k, Wb = i ? ys[i - 1][1] * H * 0.95 : W * 0.95, n = 6, S = (p, q) => { const t = q / 4, e = p / n * 2 - 1; return F(...Q(e * lerp(W * 0.94, Wb, t), lerp(y - 0.2 * k, yb + Math.cos(e * 1.57) * 0.8 * k, t), 2 * k * Math.sin(Math.min(1, t * 1.15) * 2.4) * Math.cos(e * 1.2))); }; for (let u = 0; u < n; u++) for (let v = 0; v < 4; v++) quad(S(u, v), S(u + 1, v), S(u + 1, v + 1), S(u, v + 1), LINEN, 3); }
          else for (let u = 0; u < 8; u++) { const p = -W * 0.92 + u * W * 0.23, r = (0.34 + 0.14 * Math.sin(u * 2.1)) * k * (1 - Math.abs(u - 3.5) * 0.06); strut(F, Q(p, y - 0.12 * k, 0.1), Q(p + W * 0.22, y - 0.12 * k, 0.1), r, r * 0.9, LINEN.map((v) => v * 0.8)); }
        });
      }
      if (rig === 'fore' || mi === 0) {
        const n = 6, top = rig === 'fore' ? 0.88 : 0.5, len = (rig === 'fore' ? 0.30 : 0.24) * L * (masts.length === 1 ? 1.35 : 1), yb = y0 + 2.2 * k; strut(F, [x, yb, 0], [x - len, yb + 0.6 * k, len * 0.25], 0.15 * k, 0.08 * k, WOOD); strut(F, on(top * 0.72), [x - len * 0.72, H * top, len * 0.22], 0.12 * k, 0.06 * k, WOOD);
        if (set > 0.3) { const S = (p, q) => { const s = p / n, t = q / n; return F(x - lerp(len, len * 0.72, t) * s, lerp(yb + 0.3 + s * 0.6 * k, lerp(H * top * 0.72, H * top, s), t), lerp(len * 0.25, len * 0.22, t) * s + 1.1 * k * Math.sin(s * 3.14) * Math.sin(t * 2.6 + 0.3)); }; for (let u = 0; u < n; u++) for (let v = 0; v < n; v++) quad(S(u, v), S(u + 1, v), S(u + 1, v + 1), S(u, v + 1), LINEN, 3); }
      }
      if (!next && set > 0.3) for (const [f, e] of [[0.80, 1], [0.60, 0.55]]) { const t = on(f), c = [lerp(bow[0], sprit[0], e), lerp(bow[1], sprit[1], e), 0]; tri(F(...t), F(...c), F(lerp(t[0], c[0], 0.62), lerp(t[1], c[1], 0.97), 2.2 * k), LINEN, 3); }
    });
  }
  const across = (a, off = 0) => a * D + Math.PI / 2 + off, dark = [0.075, 0.05, 0.035], ochre = [0.42, 0.27, 0.10], cream = [0.5, 0.44, 0.33], THREE_M = [[-0.33, 27], [-0.02, 38], [0.27, 34]], TWO_M = [[-0.2, 40], [0.2, 38]], ONE_M = [[-0.05, 44]];
  for (const [a, d, off, L, masts, rig, set, hull, band] of [
    [-47.5, 480, 0.95, 46, THREE_M, 'square', 0, dark, ochre], [-60.5, 900, -2.25, 34, [[-0.18, 36], [0.22, 34]], 'square', 0, [0.06, 0.06, 0.055], cream], // at anchor
    [-29, 1500, 3.5, 30, TWO_M, 'fore', 1, dark, cream], [-41.5, 2900, 0.5, 42, THREE_M, 'square', 1, dark, ochre], [-23, 4300, 0.2, 44, THREE_M, 'square', 1, dark, dark], [-53, 4800, 3.0, 40, THREE_M, 'square', 1, dark, dark],
    [11, 2600, 0.3, 42, THREE_M, 'square', 1, dark, dark], [30, 1700, 3.6, 24, ONE_M, 'fore', 1, dark, cream], [62, 3100, 0.3, 40, THREE_M, 'square', 1, dark, dark],
    [-128, 1500, 0.4, 30, TWO_M, 'fore', 1, dark, cream], [-152, 3300, 2.8, 44, THREE_M, 'square', 1, dark, ochre], [178, 2400, 0.4, 28, ONE_M, 'fore', 1, dark, cream]]) ship(a, d, across(a, off), L, masts, rig, set, hull, band);
  for (let i = 0; i < 22; i++) { const a = -67.5 - R() * 36, d = shoreAt(a) - 14 - R() * R() * 150, l = 7 + R() * 7; ship(a, d, across(a, (R() - 0.5) * 2.4 + (R() < 0.5 ? Math.PI : 0)), l, [[0.05, 36 + R() * 14]], 'fore', 0, pick([dark, [0.16, 0.2, 0.2], [0.3, 0.1, 0.07], [0.4, 0.36, 0.28]]), pick([cream, ochre, dark])); }
  return { pos: Float32Array.from(pos), tint: Float32Array.from(tint), kind: Uint8Array.from(kind), lamps };
}
