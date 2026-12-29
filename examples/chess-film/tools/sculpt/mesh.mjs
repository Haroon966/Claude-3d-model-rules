// Meshing: sparse surface nets, projection to the true surface, quadric simplification, baked surface attributes.
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

/** Mesh a Shape with cells of size `res`. Returns { p: Float64Array, idx: Uint32Array }. */
export function surfaceNets(shape, { res = 0.01, lipschitz = 1.6 } = {}) {
  const f = shape.f, b = shape.b, B = 8, pad = res * 2.5;
  const o = [b[0] - pad, b[1] - pad, b[2] - pad];
  const nb = [0, 1, 2].map((i) => Math.ceil((b[i + 3] - b[i] + 2 * pad) / res / B)), n = nb.map((v) => v * B + 1);
  const total = n[0] * n[1] * n[2];
  if (!(total > 0) || total > 9e7) throw new Error(`grid ${n.join('x')} is too large or empty: raise res, or check the bounds [${b.map((v) => v.toFixed(2))}]`);
  const g = new Float32Array(total).fill(NaN), sx = 1, sy = n[0], sz = n[0] * n[1], half = B * res * 0.5, R = (Math.sqrt(3) * (half + res)) * lipschitz;
  const active = [];
  for (let k = 0; k < nb[2]; k++) for (let j = 0; j < nb[1]; j++) for (let i = 0; i < nb[0]; i++) {
    if (Math.abs(f(o[0] + i * B * res + half, o[1] + j * B * res + half, o[2] + k * B * res + half)) > R) continue;
    active.push([i, j, k]);
    for (let c = 0; c <= B; c++) for (let q = 0; q <= B; q++) for (let a = 0; a <= B; a++) {
      const X = i * B + a, Y = j * B + q, Z = k * B + c, id = X + Y * sy + Z * sz;
      if (g[id] !== g[id]) { const v = f(o[0] + X * res, o[1] + Y * res, o[2] + Z * res); g[id] = v === 0 ? 1e-9 : v; }
    }
  }
  const vert = new Int32Array(total).fill(-1), p = [], idx = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], off = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => (c & 1) * sx + (c >> 1 & 1) * sy + (c >> 2) * sz), val = new Float64Array(8);
  const eachCell = (fn) => { for (const [i, j, k] of active) for (let c = 0; c < B; c++) for (let q = 0; q < B; q++) for (let a = 0; a < B; a++) { const X = i * B + a, Y = j * B + q, Z = k * B + c; fn(X, Y, Z, X + Y * sy + Z * sz); } };
  eachCell((X, Y, Z, id) => {
    let m = 0; for (let c = 0; c < 8; c++) { val[c] = g[id + off[c]]; if (val[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) return;
    let x = 0, y = 0, z = 0, cnt = 0;
    for (const [a, q] of E) { if ((m >> a & 1) === (m >> q & 1)) continue; const t = val[a] / (val[a] - val[q]); x += (a & 1) + ((q & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((q >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((q >> 2) - (a >> 2)) * t; cnt++; }
    vert[id] = p.length / 3; p.push(o[0] + (X + x / cnt) * res, o[1] + (Y + y / cnt) * res, o[2] + (Z + z / cnt) * res);
  });
  const quad = (a, q, c, d, flip) => {
    if (a < 0 || q < 0 || c < 0 || d < 0) return;
    if (flip) [q, d] = [d, q];
    const D = (i, j) => (p[i * 3] - p[j * 3]) ** 2 + (p[i * 3 + 1] - p[j * 3 + 1]) ** 2 + (p[i * 3 + 2] - p[j * 3 + 2]) ** 2;
    if (D(a, c) < D(q, d)) idx.push(a, q, c, a, c, d); else idx.push(q, c, d, q, d, a);
  };
  eachCell((X, Y, Z, id) => {
    const s = g[id] < 0;
    if (Y && Z && s !== g[id + sx] < 0) quad(vert[id - sy - sz], vert[id - sz], vert[id], vert[id - sy], !s);
    if (X && Z && s !== g[id + sy] < 0) quad(vert[id - sx - sz], vert[id - sx], vert[id], vert[id - sz], !s);
    if (X && Y && s !== g[id + sz] < 0) quad(vert[id - sx - sy], vert[id - sy], vert[id], vert[id - sx], !s);
  });
  const m = { p: Float64Array.from(p), idx: Uint32Array.from(idx) };
  project(m, shape, res, 3);
  return m;
}

export function gradient(f, x, y, z, e, out) {
  // tetrahedral differences: four samples
  const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
  out[0] = (a - b - c + d) / (4 * e); out[1] = (-a - b + c + d) / (4 * e); out[2] = (-a + b - c + d) / (4 * e);
  return out;
}
/** Newton steps that pull vertices onto the zero surface, limited to `limit` of travel per step. */
export function project(m, shape, limit, steps = 2) {
  const f = shape.f, G = [0, 0, 0];
  for (let i = 0; i < m.p.length; i += 3) for (let s = 0; s < steps; s++) {
    const x = m.p[i], y = m.p[i + 1], z = m.p[i + 2], d = f(x, y, z); if (Math.abs(d) < 1e-6) break;
    gradient(f, x, y, z, limit * 0.1, G); const l2 = G[0] ** 2 + G[1] ** 2 + G[2] ** 2; if (l2 < 0.02) break;
    const k = clamp(d / l2, -limit * 0.5, limit * 0.5); m.p[i] -= G[0] * k; m.p[i + 1] -= G[1] * k; m.p[i + 2] -= G[2] * k;
  }
}

/** Remove disconnected crumbs smaller than minTris triangles. */
export function dropCrumbs(m, minTris = 60) {
  const n = m.p.length / 3, par = new Int32Array(n).map((_, i) => i), find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let i = 0; i < m.idx.length; i += 3) { const a = find(m.idx[i]); par[find(m.idx[i + 1])] = a; par[find(m.idx[i + 2])] = find(a); }
  const c = new Int32Array(n); for (let i = 0; i < m.idx.length; i += 3) c[find(m.idx[i])]++;
  return compact(m.p, m.idx.filter((_, i) => c[find(m.idx[i - i % 3])] >= minTris));
}
export function compact(p, idx) {
  const map = new Int32Array(p.length / 3).fill(-1), q = []; const out = new Uint32Array(idx.length);
  idx.forEach((v, i) => { if (map[v] < 0) { map[v] = q.length / 3; q.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]); } out[i] = map[v]; });
  return { p: Float64Array.from(q), idx: out };
}

/** Quadric edge collapse down to `target` triangles. weight(x,y,z) > 1 keeps more triangles there. */
export function simplify(m, target, weight) {
  const p = Float64Array.from(m.p), nV = p.length / 3, nT = m.idx.length / 3, T = Uint32Array.from(m.idx);
  if (nT <= target) return { p, idx: T };
  const Q = new Float64Array(nV * 10), alive = new Uint8Array(nT).fill(1), ver = new Int32Array(nV), dead = new Uint8Array(nV), adj = Array.from({ length: nV }, () => []);
  const nrm = (a, b, c) => { const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  for (let t = 0; t < nT; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2], N = nrm(a, b, c), l = Math.hypot(...N); adj[a].push(t); adj[b].push(t); adj[c].push(t); if (l < 1e-20) continue;
    const x = N[0] / l, y = N[1] / l, z = N[2] / l, d = -(x * p[a * 3] + y * p[a * 3 + 1] + z * p[a * 3 + 2]);
    let w = l; if (weight) w *= weight((p[a * 3] + p[b * 3] + p[c * 3]) / 3, (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3, (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3);
    const q = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d]; for (const v of [a, b, c]) for (let i = 0; i < 10; i++) Q[v * 10 + i] += q[i] * w;
  }
  // binary heap of candidate edges
  let cap = nT * 4, hn = 0, hc = new Float64Array(cap), ha = new Int32Array(cap), hb = new Int32Array(cap), hv = new Int32Array(cap);
  const grow = () => { cap *= 2; const G = (A, C) => { const n = new C(cap); n.set(A); return n; }; hc = G(hc, Float64Array); ha = G(ha, Int32Array); hb = G(hb, Int32Array); hv = G(hv, Int32Array); };
  const set = (i, j) => { hc[i] = hc[j]; ha[i] = ha[j]; hb[i] = hb[j]; hv[i] = hv[j]; };
  const push = (c, a, b, v) => { if (hn === cap) grow(); let i = hn++; while (i) { const q = (i - 1) >> 1; if (hc[q] <= c) break; set(i, q); i = q; } hc[i] = c; ha[i] = a; hb[i] = b; hv[i] = v; };
  const pop = () => { hn--; const c = hc[hn], a = ha[hn], b = hb[hn], v = hv[hn]; let i = 0; for (;;) { let k = i * 2 + 1; if (k >= hn) break; if (k + 1 < hn && hc[k + 1] < hc[k]) k++; if (hc[k] >= c) break; set(i, k); i = k; } hc[i] = c; ha[i] = a; hb[i] = b; hv[i] = v; };
  const q = new Float64Array(10), best = [0, 0, 0];
  const err = (x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const solve = (a, b) => {
    for (let i = 0; i < 10; i++) q[i] = Q[a * 10 + i] + Q[b * 10 + i];
    const [A, B, C, D, E, F, G, H, I] = q, c0 = E * H - F * F, c1 = C * F - B * H, c2 = B * F - C * E, det = A * c0 + B * c1 + C * c2, tr = A + E + H;
    const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2], bx = p[b * 3], by = p[b * 3 + 1], bz = p[b * 3 + 2], L = (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2, mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2;
    if (Math.abs(det) > 1e-5 * tr * tr * tr) {
      const x = -(D * c0 + G * c1 + I * c2) / det, y = -(D * c1 + G * (A * H - C * C) + I * (B * C - A * F)) / det, z = -(D * c2 + G * (B * C - A * F) + I * (A * E - B * B)) / det;
      if ((x - mx) ** 2 + (y - my) ** 2 + (z - mz) ** 2 < L) { best[0] = x; best[1] = y; best[2] = z; return Math.max(0, err(x, y, z)) + L * tr * 1e-4; }
    }
    const ea = err(ax, ay, az), eb = err(bx, by, bz), em = err(mx, my, mz);
    if (em <= ea && em <= eb) { best[0] = mx; best[1] = my; best[2] = mz; return Math.max(0, em) + L * tr * 1e-4; }
    if (ea < eb) { best[0] = ax; best[1] = ay; best[2] = az; } else { best[0] = bx; best[1] = by; best[2] = bz; }
    return Math.max(0, Math.min(ea, eb)) + L * tr * 1e-4;
  };
  for (let t = 0; t < nT; t++) for (let e = 0; e < 3; e++) { const a = T[t * 3 + e], b = T[t * 3 + (e + 1) % 3]; if (a < b) push(solve(a, b), a, b, 0); }
  const mark = new Int32Array(nV); let stamp = 0, left = nT, bend = 0.25;
  const flips = (v, other, x, y, z) => {
    for (const t of adj[v]) { if (!alive[t]) continue; const i = T[t * 3], j = T[t * 3 + 1], k = T[t * 3 + 2]; if (i === other || j === other || k === other) continue;
      const N = nrm(i, j, k), sx = p[v * 3], sy = p[v * 3 + 1], sz = p[v * 3 + 2]; p[v * 3] = x; p[v * 3 + 1] = y; p[v * 3 + 2] = z; const M = nrm(i, j, k); p[v * 3] = sx; p[v * 3 + 1] = sy; p[v * 3 + 2] = sz;
      const l = Math.hypot(...M); if (l < 1e-14 || N[0] * M[0] + N[1] * M[1] + N[2] * M[2] < bend * l * Math.hypot(...N)) return true; }
    return false;
  };
  for (let pass = 0; left > target && pass < 4; pass++) {
  if (pass) { // stuck on thin tips: seed the edges again and accept sharper bends
    bend = [0.25, 0, -0.4, -0.9][pass]; hn = 0; ver.fill(0);
    for (let t = 0; t < nT; t++) if (alive[t]) for (let e = 0; e < 3; e++) { const a = T[t * 3 + e], b = T[t * 3 + (e + 1) % 3]; if (a < b) push(solve(a, b), a, b, 0); }
  }
  while (left > target && hn) {
    const a = ha[0], b = hb[0], v = hv[0]; pop();
    if (dead[a] || dead[b] || ver[a] + ver[b] !== v) continue;
    stamp++; let common = 0; for (const t of adj[a]) if (alive[t]) for (let i = 0; i < 3; i++) mark[T[t * 3 + i]] = stamp;
    const seen = new Set(); for (const t of adj[b]) if (alive[t]) for (let i = 0; i < 3; i++) { const u = T[t * 3 + i]; if (u !== a && u !== b && mark[u] === stamp && !seen.has(u)) { seen.add(u); common++; } }
    if (common > (bend < 0 ? 5 : 2)) continue; // late passes may close tiny tunnels
    solve(a, b); const [x, y, z] = best; if (flips(a, b, x, y, z) || flips(b, a, x, y, z)) continue;
    p[a * 3] = x; p[a * 3 + 1] = y; p[a * 3 + 2] = z; dead[b] = 1; ver[a] = Math.max(ver[a], ver[b]) + 1; for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i];
    for (const t of adj[b]) { if (!alive[t]) continue; const o = t * 3; if (T[o] === a || T[o + 1] === a || T[o + 2] === a) { alive[t] = 0; left--; } else { for (let i = 0; i < 3; i++) if (T[o + i] === b) T[o + i] = a; adj[a].push(t); } }
    adj[b] = []; adj[a] = adj[a].filter((t) => alive[t]);
    const nbr = new Set(); for (const t of adj[a]) for (let i = 0; i < 3; i++) { const u = T[t * 3 + i]; if (u !== a) nbr.add(u); }
    for (const u of nbr) push(solve(a, u), a, u, ver[a] + ver[u]);
  }
  }
  return compact(p, T.filter((_, i) => alive[(i - i % 3) / 3]));
}

/** Normals from the distance field; falls back to face normals for raw meshes. crease (degrees) splits hard edges. */
export function normals(m, shape, e, crease = 0) {
  const nV = m.p.length / 3, n = new Float32Array(nV * 3), G = [0, 0, 0], F = new Float32Array(m.idx.length), P = m.p, T = m.idx;
  for (let i = 0; i < T.length; i += 3) { const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3, u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]; F[i] = u[1] * v[2] - u[2] * v[1]; F[i + 1] = u[2] * v[0] - u[0] * v[2]; F[i + 2] = u[0] * v[1] - u[1] * v[0]; for (const k of [a, b, c]) { n[k] += F[i]; n[k + 1] += F[i + 1]; n[k + 2] += F[i + 2]; } }
  if (shape && !crease) for (let i = 0; i < nV * 3; i += 3) { gradient(shape.f, P[i], P[i + 1], P[i + 2], e, G); const l = Math.hypot(...G), k = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; if (l > 0.15 && (G[0] * n[i] + G[1] * n[i + 1] + G[2] * n[i + 2]) / (l * k) > 0.2) { n[i] = G[0]; n[i + 1] = G[1]; n[i + 2] = G[2]; } }
  const unit = (A) => { for (let i = 0; i < A.length; i += 3) { const l = Math.hypot(A[i], A[i + 1], A[i + 2]) || 1; A[i] /= l; A[i + 1] /= l; A[i + 2] /= l; } return A; };
  if (!crease) { m.n = unit(n); return m; }
  const cosC = Math.cos(crease * Math.PI / 180), U = unit(Float32Array.from(F)), adj = Array.from({ length: nV }, () => []), p2 = [], n2 = [], idx = new Uint32Array(T.length);
  for (let i = 0; i < T.length; i++) adj[T[i]].push(i);
  for (let v = 0; v < nV; v++) { const made = []; for (const c of adj[v]) { const f = c - c % 3, N = [0, 0, 0]; for (const d of adj[v]) { const g = d - d % 3; if (U[f] * U[g] + U[f + 1] * U[g + 1] + U[f + 2] * U[g + 2] >= cosC) { N[0] += F[g]; N[1] += F[g + 1]; N[2] += F[g + 2]; } } const l = Math.hypot(...N) || 1; N[0] /= l; N[1] /= l; N[2] /= l; let id = made.find((q) => n2[q * 3] * N[0] + n2[q * 3 + 1] * N[1] + n2[q * 3 + 2] * N[2] > 0.9995); if (id === undefined) { id = p2.length / 3; made.push(id); p2.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); n2.push(...N); } idx[c] = id; } }
  return { p: Float64Array.from(p2), idx, n: Float32Array.from(n2) };
}

const DIRS = (() => { const o = [], N = 14; for (let i = 0; i < N; i++) { const z = 1 - (i + 0.5) / N * 0.92, a = i * 2.399963, r = Math.sqrt(1 - z * z); o.push([Math.cos(a) * r, Math.sin(a) * r, z]); } return o; })();
/** Bake occlusion, cavity, paint mask and edge wear into 4 bytes per vertex. (0,0,0,255) is neutral. */
export function bakeSurface(m, shape, { occluder = shape, ao = 0.18, edge = 0.018, paint } = {}) {
  const nV = m.p.length / 3, out = new Uint8Array(nV * 4);
  for (let i = 0; i < nV; i++) {
    const x = m.p[i * 3], y = m.p[i * 3 + 1], z = m.p[i * 3 + 2], nx = m.n[i * 3], ny = m.n[i * 3 + 1], nz = m.n[i * 3 + 2];
    let occ = 0;
    if (occluder && ao > 0) {
      const s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a, t = [1 + s * nx * nx * a, s * b, -s * nx], u = [b, s + ny * ny * a, -ny]; let w = 0;
      for (const d of DIRS) { const X = t[0] * d[0] + u[0] * d[1] + nx * d[2], Y = t[1] * d[0] + u[1] * d[1] + ny * d[2], Z = t[2] * d[0] + u[2] * d[1] + nz * d[2]; let hit = 0; for (let k = 1; k <= 4; k++) { const r = ao * (k * k) / 16 + ao * 0.03, q = occluder.f(x + X * r, y + Y * r, z + Z * r); hit = Math.max(hit, clamp(1 - q / (r * 0.5)) * (1 - 0.6 * (k - 1) / 3)); if (hit > 0.98) break; } occ += hit * d[2]; w += d[2]; }
      occ = clamp(occ / w);
    }
    let cav = 0, con = 0;
    if (shape) { const f = shape.f, e = edge, c = (f(x + e, y, z) + f(x - e, y, z) + f(x, y + e, z) + f(x, y - e, z) + f(x, y, z + e) + f(x, y, z - e) - 6 * f(x, y, z)) / e; cav = clamp(-c * 0.9 - 0.05); con = clamp(c * 0.6 - 0.18); }
    out[i * 4] = Math.round(occ * 255); out[i * 4 + 1] = Math.round(cav * 255); out[i * 4 + 2] = paint ? Math.round(clamp(paint(x, y, z, nx, ny, nz)) * 255) : 0; out[i * 4 + 3] = 255 - Math.round(con * 255);
  }
  return out;
}
