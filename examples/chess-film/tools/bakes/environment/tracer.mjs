// Small ray tracer for the light bake: binned BVH over the merged set, closest-hit and any-hit queries.
export function buildBVH(P, I) {
  const n = I.length / 3, B = new Float32Array(n * 6), C = new Float32Array(n * 3), order = new Uint32Array(n);
  for (let t = 0; t < n; t++) { order[t] = t; for (let a = 0; a < 3; a++) { const x = P[I[t * 3] * 3 + a], y = P[I[t * 3 + 1] * 3 + a], z = P[I[t * 3 + 2] * 3 + a]; B[t * 6 + a] = Math.min(x, y, z); B[t * 6 + 3 + a] = Math.max(x, y, z); C[t * 3 + a] = (x + y + z) / 3; } }
  const nodes = new Float32Array(n * 2 * 8), info = new Uint32Array(n * 2 * 2); let used = 1; const stack = [[0, 0, n]];
  while (stack.length) {
    const [id, lo, hi] = stack.pop(), b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], c = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let k = lo; k < hi; k++) { const t = order[k]; for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], B[t * 6 + a]); b[3 + a] = Math.max(b[3 + a], B[t * 6 + 3 + a]); c[a] = Math.min(c[a], C[t * 3 + a]); c[3 + a] = Math.max(c[3 + a], C[t * 3 + a]); } }
    nodes.set(b, id * 8); let ax = 0; for (let a = 1; a < 3; a++) if (c[3 + a] - c[a] > c[3 + ax] - c[ax]) ax = a; const ext = c[3 + ax] - c[ax];
    if (hi - lo <= 4 || ext < 1e-7) { info[id * 2] = lo; info[id * 2 + 1] = (hi - lo) | 0x80000000; continue; }
    const N = 12, cnt = new Array(N).fill(0), bb = Array.from({ length: N }, () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]), bin = (t) => Math.min(N - 1, ((C[t * 3 + ax] - c[ax]) / ext * N) | 0);
    for (let k = lo; k < hi; k++) { const t = order[k], q = bin(t); cnt[q]++; for (let a = 0; a < 3; a++) { bb[q][a] = Math.min(bb[q][a], B[t * 6 + a]); bb[q][3 + a] = Math.max(bb[q][3 + a], B[t * 6 + 3 + a]); } }
    const area = (q) => { const x = q[3] - q[0], y = q[4] - q[1], z = q[5] - q[2]; return x < 0 ? 0 : x * y + y * z + z * x; }, mrg = (p, q) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2]), Math.max(p[3], q[3]), Math.max(p[4], q[4]), Math.max(p[5], q[5])];
    let best = 1e30, at = 0; const E = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], R = []; { let q = E, m = 0; for (let k = N - 1; k > 0; k--) { q = mrg(q, bb[k]); m += cnt[k]; R[k] = area(q) * m; } } { let q = E, m = 0; for (let k = 0; k < N - 1; k++) { q = mrg(q, bb[k]); m += cnt[k]; const s = area(q) * m + R[k + 1]; if (m && m < hi - lo && s < best) { best = s; at = k; } } }
    let i = lo, j = hi - 1; while (i <= j) { if (bin(order[i]) <= at) i++; else { const t = order[i]; order[i] = order[j]; order[j--] = t; } } if (i === lo || i === hi) i = (lo + hi) >> 1;
    const l = used; used += 2; info[id * 2] = l; info[id * 2 + 1] = 0; stack.push([l, lo, i], [l + 1, i, hi]);
  }
  const T = new Float32Array(n * 9); for (let k = 0; k < n; k++) { const t = order[k], a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3; for (let j = 0; j < 3; j++) { T[k * 9 + j] = P[a + j]; T[k * 9 + 3 + j] = P[b + j] - P[a + j]; T[k * 9 + 6 + j] = P[c + j] - P[a + j]; } }
  return { nodes: nodes.slice(0, used * 8), info: info.slice(0, used * 2), order, T };
}

export const hit = { t: 0, tri: -1, u: 0, v: 0, back: false };
const stack = new Uint32Array(96);
/** Closest hit (any = false) or any hit within max. Fills `hit`. */
export function trace(bvh, ox, oy, oz, dx, dy, dz, max, any = false) {
  const { nodes, info, order, T } = bvh, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, best = max, found = false; stack[sp++] = 0;
  while (sp) {
    const id = stack[--sp], q = id * 8; let a = (nodes[q] - ox) * ix, b = (nodes[q + 3] - ox) * ix, lo = Math.min(a, b), hi = Math.max(a, b); a = (nodes[q + 1] - oy) * iy; b = (nodes[q + 4] - oy) * iy; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); a = (nodes[q + 2] - oz) * iz; b = (nodes[q + 5] - oz) * iz; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
    if (hi < Math.max(lo, 0) || lo > best) continue; const m = info[id * 2 + 1], f = info[id * 2];
    if (!m) { const d = ((nodes[f * 8] + nodes[f * 8 + 3] - nodes[f * 8 + 8] - nodes[f * 8 + 11]) * dx + (nodes[f * 8 + 1] + nodes[f * 8 + 4] - nodes[f * 8 + 9] - nodes[f * 8 + 12]) * dy + (nodes[f * 8 + 2] + nodes[f * 8 + 5] - nodes[f * 8 + 10] - nodes[f * 8 + 13]) * dz) > 0; stack[sp++] = d ? f : f + 1; stack[sp++] = d ? f + 1 : f; continue; }
    for (let k = f, e = f + (m & 0x7fffffff); k < e; k++) {
      const w = k * 9, e1x = T[w + 3], e1y = T[w + 4], e1z = T[w + 5], e2x = T[w + 6], e2y = T[w + 7], e2z = T[w + 8], px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
      const inv = 1 / det, sx = ox - T[w], sy = oy - T[w + 1], sz = oz - T[w + 2], u = (sx * px + sy * py + sz * pz) * inv; if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue; const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (t > 1e-4 && t < best) { best = t; found = true; if (any) return true; hit.t = t; hit.tri = order[k]; hit.u = u; hit.v = v; hit.back = det < 0; }
    }
  }
  return found;
}
