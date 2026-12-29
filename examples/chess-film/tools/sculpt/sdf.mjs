// Signed distance sculpting kit. A Shape is { f(x,y,z) -> distance, b: [minx,miny,minz,maxx,maxy,maxz] }.
// Negative is inside. Every method returns a new Shape. Angles are in radians. y is up, characters face +z.
import { noise3, fbm3, worley3, gouges } from './noise.mjs';
export { noise3, fbm3, worley3, gouges };

const { min, max, abs, sqrt, hypot, sin, cos, PI } = Math;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const len3 = (x, y, z) => sqrt(x * x + y * y + z * z);
const big = 1e3;

/** Distance from a point to a bounding box (0 inside). Lower bound of the shape distance. */
function boxDist(b, x, y, z) {
  const dx = x < b[0] ? b[0] - x : x > b[3] ? x - b[3] : 0;
  const dy = y < b[1] ? b[1] - y : y > b[4] ? y - b[4] : 0;
  const dz = z < b[2] ? b[2] - z : z > b[5] ? z - b[5] : 0;
  return sqrt(dx * dx + dy * dy + dz * dz);
}
const grow = (b, r) => [b[0] - r, b[1] - r, b[2] - r, b[3] + r, b[4] + r, b[5] + r];
const joinB = (bs) => { const o = [big, big, big, -big, -big, -big]; for (const b of bs) for (let i = 0; i < 3; i++) { o[i] = min(o[i], b[i]); o[i + 3] = max(o[i + 3], b[i + 3]); } return o; };
const corners = (b) => { const o = []; for (let i = 0; i < 8; i++) o.push([b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]]); return o; };
const boundsOf = (pts) => { const o = [big, big, big, -big, -big, -big]; for (const p of pts) for (let i = 0; i < 3; i++) { o[i] = min(o[i], p[i]); o[i + 3] = max(o[i + 3], p[i]); } return o; };

/** Smooth minimum / maximum. k is roughly the width of the fillet. */
export function smin(a, b, k) { if (k <= 0) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * h * k / 6; }
export const smax = (a, b, k) => -smin(-a, -b, k);

export class Shape {
  constructor(f, b) { this.f = f; this.b = b; }
  // ---- transforms (applied to the shape, in the order you chain them)
  at(x = 0, y = 0, z = 0) { const f = this.f, b = this.b; return new Shape((X, Y, Z) => f(X - x, Y - y, Z - z), [b[0] + x, b[1] + y, b[2] + z, b[3] + x, b[4] + y, b[5] + z]); }
  /** Rotate about the origin: x, then y, then z. */
  rot(rx = 0, ry = 0, rz = 0) {
    const cx = cos(rx), sx = sin(rx), cy = cos(ry), sy = sin(ry), cz = cos(rz), sz = sin(rz);
    // R = Rz * Ry * Rx
    const m = [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx, sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx, -sy, cy * sx, cy * cx];
    const f = this.f;
    const b = boundsOf(corners(this.b).map(([x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z]));
    return new Shape((x, y, z) => f(m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z), b);
  }
  /** Rotate about a given point instead of the origin. */
  rotAt(p, rx, ry, rz) { return this.at(-p[0], -p[1], -p[2]).rot(rx, ry, rz).at(...p); }
  scale(sx, sy = sx, sz = sx) { const f = this.f, k = min(sx, sy, sz), b = this.b; return new Shape((x, y, z) => f(x / sx, y / sy, z / sz) * k, [b[0] * sx, b[1] * sy, b[2] * sz, b[3] * sx, b[4] * sy, b[5] * sz]); }
  /** Keep the +x half of space and reflect it: model one side only. */
  mirrorX() { const f = this.f, b = this.b, m = max(abs(b[0]), abs(b[3])); return new Shape((x, y, z) => f(abs(x), y, z), [-m, b[1], b[2], m, b[4], b[5]]); }
  /** n copies around the y axis. Model the copy near +z; copies must not cross sector borders. */
  radial(n, phase = 0) {
    const f = this.f, b = this.b, a = 2 * PI / n, r = max(...corners(b).map((c) => hypot(c[0], c[2])));
    return new Shape((x, y, z) => { let t = Math.atan2(x, z) - phase; t -= a * Math.round(t / a); const q = hypot(x, z); return f(sin(t) * q, y, cos(t) * q); }, [-r, b[1], -r, r, b[4], r]);
  }
  // ---- surface operations
  round(r) { const f = this.f; return new Shape((x, y, z) => f(x, y, z) - r, grow(this.b, r)); }
  /** Hollow wall of the given thickness, centred on the old surface. */
  shell(t) { const f = this.f; return new Shape((x, y, z) => abs(f(x, y, z)) - t / 2, grow(this.b, t / 2)); }
  /** Move the surface outward by fn(x,y,z). maxAmp must cover the largest |value|. */
  displace(fn, maxAmp = 0.05) { const f = this.f; return new Shape((x, y, z) => { const d = f(x, y, z); return d > maxAmp * 4 || d < -maxAmp * 4 ? d : d - fn(x, y, z); }, grow(this.b, maxAmp)); }
  /** Bend space: fn(x,y,z) returns the point to look up in the unwarped shape. pad grows the bounds. */
  warp(fn, pad = 0.1) { const f = this.f; return new Shape((x, y, z) => { const p = fn(x, y, z); return f(p[0], p[1], p[2]); }, grow(this.b, pad)); }
  /** Twist about y by k radians per unit of height, measured from y0. */
  twist(k, y0 = 0) { const b = this.b, r = max(...corners(b).map((c) => hypot(c[0], c[2]))); return new Shape((x, y, z) => { const a = -k * (y - y0), c = cos(a), s = sin(a); return this.f(c * x + s * z, y, -s * x + c * z); }, [-r, b[1], -r, r, b[4], r]); }
  /** Lean or curve: shift x and z by functions of y. */
  lean(fx, fz, pad = 0.2) { return this.warp((x, y, z) => [x - (fx ? fx(y) : 0), y, z - (fz ? fz(y) : 0)], pad); }
  // ---- booleans
  add(o, k = 0) { return smoothUnion(k, this, o); }
  cut(o, k = 0) { const f = this.f, g = o.f, gb = o.b; return new Shape((x, y, z) => { const d = f(x, y, z); return boxDist(gb, x, y, z) > max(k, -d) + 1e-6 ? d : smax(d, -g(x, y, z), k); }, this.b); }
  keep(o, k = 0) { const f = this.f, g = o.f, a = this.b, b = o.b; return new Shape((x, y, z) => smax(f(x, y, z), g(x, y, z), k), [max(a[0], b[0]), max(a[1], b[1]), max(a[2], b[2]), min(a[3], b[3]), min(a[4], b[4]), min(a[5], b[5])]); }
  /** Cut a groove of the given width and depth where shape o meets this surface. */
  groove(o, width, depth) { const f = this.f, g = o.f; return new Shape((x, y, z) => { const d = f(x, y, z), e = abs(g(x, y, z)) - width; return e < width && abs(d) < depth * 6 ? d + depth * (1 - smoothstep(-width, width, e)) : d; }, this.b); }
  /** Raise a band (piping, hem, trim) where shape o meets this surface. */
  bead(o, width, height) { const f = this.f, g = o.f; return new Shape((x, y, z) => { const d = f(x, y, z), e = abs(g(x, y, z)); return e < width && abs(d) < height * 8 ? d - height * sqrt(max(0, 1 - (e / width) ** 2)) : d; }, grow(this.b, height)); }
}
export const shape = (f, b) => new Shape(f, b);

export function smoothUnion(k, ...shapes) {
  const s = shapes.flat(), n = s.length, fs = s.map((q) => q.f), bs = s.map((q) => q.b);
  return new Shape((x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < n; i++) { if (boxDist(bs[i], x, y, z) > d + k) continue; d = d > 1e8 ? fs[i](x, y, z) : smin(d, fs[i](x, y, z), k); }
    return d;
  }, grow(joinB(bs), k / 6));
}
export const union = (...s) => smoothUnion(0, ...s);
/** Morph between two shapes. */
export const mix = (a, b, t) => new Shape((x, y, z) => lerp(a.f(x, y, z), b.f(x, y, z), t), joinB([a.b, b.b]));

// ---- primitives, centred on the origin unless noted
export const sphere = (r) => new Shape((x, y, z) => len3(x, y, z) - r, [-r, -r, -r, r, r, r]);
export const ellipsoid = (a, b, c) => new Shape((x, y, z) => {
  const k0 = len3(x / a, y / b, z / c), k1 = len3(x / (a * a), y / (b * b), z / (c * c));
  return k1 < 1e-9 ? -min(a, b, c) : k0 * (k0 - 1) / k1;
}, [-a, -b, -c, a, b, c]);
/** Box by full size, with rounded edges of radius r inside that size. */
export const box = (w, h, d, r = 0.01) => { const a = w / 2 - r, b = h / 2 - r, c = d / 2 - r; return new Shape((x, y, z) => { const X = abs(x) - a, Y = abs(y) - b, Z = abs(z) - c; return len3(max(X, 0), max(Y, 0), max(Z, 0)) + min(max(X, Y, Z), 0) - r; }, [-w / 2, -h / 2, -d / 2, w / 2, h / 2, d / 2]); };
export const cylinder = (R, h, r = 0.01) => new Shape((x, y, z) => { const a = hypot(x, z) - R + r, b = abs(y) - h / 2 + r; return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - r; }, [-R, -h / 2, -R, R, h / 2, R]);
/** Ring lying in the xz plane. */
export const torus = (R, r, ry = r) => new Shape((x, y, z) => { const a = hypot(x, z) - R; return ry === r ? hypot(a, y) - r : hypot(a, y * r / ry) * min(1, ry / r) - r * min(1, ry / r); }, [-R - r, -ry, -R - r, R + r, ry, R + r]);
export const capsule = (a, b, r) => roundCone(a, b, r, r);
/** Tapered limb from point a (radius ra) to point b (radius rb). */
export function roundCone(a, b, ra, rb) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz || 1e-12, rr = ra - rb, a2 = max(1e-12, l2 - rr * rr), il2 = 1 / l2;
  return new Shape((x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], Y = px * bx + py * by + pz * bz, Z = Y - l2;
    const cx = px * l2 - bx * Y, cy = py * l2 - by * Y, cz = pz * l2 - bz * Y, x2 = cx * cx + cy * cy + cz * cz, y2 = Y * Y * l2, z2 = Z * Z * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(Z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(Y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - ra;
    return (sqrt(x2 * a2 * il2) + Y * rr) * il2 - ra;
  }, joinB([[a[0] - ra, a[1] - ra, a[2] - ra, a[0] + ra, a[1] + ra, a[2] + ra], [b[0] - rb, b[1] - rb, b[2] - rb, b[0] + rb, b[1] + rb, b[2] + rb]]));
}
/** Half space below a plane through p with outward normal n. Use with keep/cut. */
export function halfSpace(n, p = [0, 0, 0]) { const l = len3(...n), a = n.map((v) => v / l); return new Shape((x, y, z) => (x - p[0]) * a[0] + (y - p[1]) * a[1] + (z - p[2]) * a[2], [-big, -big, -big, big, big, big]); }

// ---- profiles
function polyDist(P) {
  const n = P.length;
  return (x, y) => {
    let d = 1e18, s = 1;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = P[i][0], ay = P[i][1], ex = P[j][0] - ax, ey = P[j][1] - ay, wx = x - ax, wy = y - ay;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-12)), bx = wx - ex * t, by = wy - ey * t;
      const q = bx * bx + by * by; if (q < d) d = q;
      const c1 = y >= ay, c2 = y < P[j][1], c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * sqrt(d);
  };
}
/** Catmull-Rom through 2D or 3D points. */
export function spline(pts, perSeg = 6, closed = false) {
  const n = pts.length, o = [], g = (i) => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)], m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) for (let k = 0; k < perSeg; k++) {
    const t = k / perSeg, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    o.push(b.map((_, q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)));
  }
  if (!closed) o.push([...pts[n - 1]]);
  return o;
}
/** Turned form. profile: [[radius, y], ...] from bottom to top; closed to the axis for you. */
export function lathe(profile, round = 0) {
  const mir = profile.map((p) => [max(p[0] - round, 1e-4), p[1]]), P = [...mir, ...mir.slice().reverse().map((p) => [-p[0], p[1]])], f = polyDist(P);
  const R = max(...profile.map((p) => p[0])), y0 = min(...profile.map((p) => p[1])), y1 = max(...profile.map((p) => p[1]));
  return new Shape((x, y, z) => f(hypot(x, z), y) - round, [-R, y0 - round, -R, R, y1 + round, R]);
}
/** Extrude a closed 2D outline [[x,y],...] along z by depth, centred on z=0, with rounded edges. */
export function extrude(outline, depth, round = 0.01) {
  const f = polyDist(outline), xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  return new Shape((x, y, z) => { const a = f(x, y) + round, b = abs(z) - depth / 2 + round; return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - round; }, [min(...xs), min(...ys), -depth / 2, max(...xs), max(...ys), depth / 2]);
}
/**
 * Sweep along a 3D path (Catmull-Rom through pts). Good for hair locks, manes, folds, straps, arms, horns.
 *   r: radius, or [r0..rn] spread along the path, or t => radius   (half width when flat is used)
 *   flat: thickness / width of the section, 1 = round tube, 0.3 = ribbon. up: the direction of the thin axis.
 *   twist: radians of roll from start to end. bulge t => ... may be folded into r.
 */
export function sweep(pts, { r = 0.02, flat = 1, up = [0, 1, 0], twist = 0, per = 5 } = {}) {
  const P = pts.length > 2 ? spline(pts, per) : pts, n = P.length, rad = typeof r === 'function' ? r : Array.isArray(r) ? (t) => { const u = t * (r.length - 1), i = min(r.length - 2, Math.floor(u)); return lerp(r[i], r[i + 1], u - i); } : () => r;
  const L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
  const T = L.map((l) => l / L[n - 1]), R = T.map(rad), rm = max(...R);
  if (flat === 1) return chain(P, R);
  const seg = [];
  for (let i = 0; i < n - 1; i++) {
    const a = P[i], e = [P[i + 1][0] - a[0], P[i + 1][1] - a[1], P[i + 1][2] - a[2]], l = len3(...e), t = e.map((v) => v / l);
    let u = up.map((v, q) => v - t[q] * (up[0] * t[0] + up[1] * t[1] + up[2] * t[2])); let ul = len3(...u); if (ul < 1e-3) { u = [t[1], -t[0], 0]; ul = len3(...u) || 1; } u = u.map((v) => v / ul);
    seg.push({ a, e, l2: l * l, u });
  }
  return new Shape((x, y, z) => {
    let d = 1e18, bi = 0, bt = 0;
    for (let i = 0; i < n - 1; i++) { const s = seg[i], px = x - s.a[0], py = y - s.a[1], pz = z - s.a[2], t = clamp((px * s.e[0] + py * s.e[1] + pz * s.e[2]) / s.l2); const q = (px - s.e[0] * t) ** 2 + (py - s.e[1] * t) ** 2 + (pz - s.e[2] * t) ** 2; if (q < d) { d = q; bi = i; bt = t; } }
    const s = seg[bi], w = lerp(R[bi], R[bi + 1], bt), g = lerp(T[bi], T[bi + 1], bt);
    // average neighbouring frames so ribbons do not crease at joints
    const nb = seg[clamp(bt > 0.5 ? bi + 1 : bi - 1, 0, n - 2)], m = abs(bt - 0.5);
    let ux = lerp(s.u[0], nb.u[0], m), uy = lerp(s.u[1], nb.u[1], m), uz = lerp(s.u[2], nb.u[2], m); const ul = len3(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const px = x - s.a[0] - s.e[0] * bt, py = y - s.a[1] - s.e[1] * bt, pz = z - s.a[2] - s.e[2] * bt;
    let v = px * ux + py * uy + pz * uz, h = sqrt(max(0, d - v * v));
    if (twist) { const il = 1 / sqrt(s.l2), bx = (s.e[1] * uz - s.e[2] * uy) * il, by = (s.e[2] * ux - s.e[0] * uz) * il, bz = (s.e[0] * uy - s.e[1] * ux) * il, q = px * bx + py * by + pz * bz, a = twist * g, along = max(0, d - v * v - q * q), v2 = v * cos(a) - q * sin(a), q2 = v * sin(a) + q * cos(a); v = v2; h = sqrt(q2 * q2 + along); }
    const c = w * flat, k0 = hypot(h / w, v / c), k1 = hypot(h / (w * w), v / (c * c));
    return k1 < 1e-9 ? -c : k0 * (k0 - 1) / k1;
  }, grow(boundsOf(P), rm));
}
function chain(P, R) {
  const s = []; for (let i = 0; i < P.length - 1; i++) s.push(roundCone(P[i], P[i + 1], R[i], R[i + 1]));
  return smoothUnion(0, ...s);
}
