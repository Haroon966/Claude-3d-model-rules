// A captured piece breaks into solid chunks. The sculpt is cut into cells around seeded points, each cut is closed with a face of
// bare wood or stone, and every chunk is then thrown along the blow, bounces, tumbles and comes to rest on its flattest side.
// Where the chunks are depends only on the pose at the blow and the seconds since, so any moment can be drawn on its own.
import * as THREE from 'three';
import { HEIGHTS } from '../constants.js';
import { clamp, lerp, smooth, hash } from '../math.js';
import { courtMaterials } from '../materials.js';

const GRAVITY = 12, BOUNCE = 0.32, SPLINTERS = 18, EDGE = 4.45; // EDGE: chunks stay on the board
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Evenly spread directions, for finding outermost points and resting sides. */
const around = (n) => Array.from({ length: n }, (_, i) => { const y = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996323; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
const OUTER = around(26), SIDES = around(48).map((d) => new THREE.Vector3(...d));

/** Middles of the chunks: spread out, and closer together towards the top, so the base breaks into the largest pieces. */
function seeds(type, seed) {
  const h = HEIGHTS[type], n = Math.round(12 + 7 * h), out = [];
  for (let i = 0; i < n; i++) {
    let best = null, far = -1;
    for (let k = 0; k < 10; k++) {
      const q = i * 40 + k * 4, y = hash(q, seed) ** 0.85, r = Math.sqrt(hash(q + 1, seed)) * lerp(0.33, 0.2, y), a = hash(q + 2, seed) * Math.PI * 2, p = [Math.cos(a) * r, y * h, Math.sin(a) * r];
      const d = out.reduce((m, o) => Math.min(m, Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2])), 9); if (d > far) { far = d; best = p; }
    }
    out.push(best);
  }
  return out;
}

// ---------- cutting. A corner is { q: place in the resting piece, p: place in the mesh, n, b, w: [[bone, weight]], from: vertex it copies the rest from }
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function between(a, b, t) {
  let w = null; if (a.w) { const m = new Map(); for (const [k, v] of a.w) m.set(k, v * (1 - t)); for (const [k, v] of b.w) m.set(k, (m.get(k) ?? 0) + v * t); w = [...m].sort((x, y) => y[1] - x[1]).slice(0, 4); const s = w.reduce((n, x) => n + x[1], 0) || 1; w = w.map(([k, v]) => [k, v / s]); }
  return { q: mix3(a.q, b.q, t), p: mix3(a.p, b.p, t), n: mix3(a.n, b.n, t), b: a.b.map((v, i) => lerp(v, b.b[i], t)), w, from: t < 0.5 ? a.from : b.from };
}
/** Keep the part of a polygon where dot(q, n) <= d. */
function clip(poly, { n, d }) {
  const s = poly.map((v) => dot(v.q, n) - d); if (s.every((x) => x <= 0)) return poly; if (s.every((x) => x > 0)) return []; const out = [];
  poly.forEach((v, i) => { const j = (i + 1) % poly.length; if (s[i] <= 0) out.push(v); if ((s[i] <= 0) !== (s[j] <= 0)) out.push(s[i] <= 0 ? between(v, poly[j], s[i] / (s[i] - s[j])) : between(poly[j], v, s[j] / (s[j] - s[i]))); });
  return out;
}
const comps = (a, i) => { const v = [a.getX(i)]; if (a.itemSize > 1) v.push(a.getY(i)); if (a.itemSize > 2) v.push(a.getZ(i)); if (a.itemSize > 3) v.push(a.getW(i)); return v; };
const put = (a, i, v) => { a.setX(i, v[0] ?? 0); if (a.itemSize > 1) a.setY(i, v[1] ?? 0); if (a.itemSize > 2) a.setZ(i, v[2] ?? 0); if (a.itemSize > 3) a.setW(i, v[3] ?? 0); };

/** Outlines of a cut, from loose segments. */
function loops(segments) {
  const key = (v) => v.q.map((x) => Math.round(x * 2e4)).join(), at = new Map(); const link = (k, s) => { if (!at.has(k)) at.set(k, []); at.get(k).push(s); };
  const all = segments.map(([a, b]) => ({ a, b, ka: key(a), kb: key(b), used: false })).filter((s) => s.ka !== s.kb); for (const s of all) { link(s.ka, s); link(s.kb, s); }
  const out = []; for (const s of all) {
    if (s.used) continue; s.used = true; const ring = [s.a]; let k = s.kb, v = s.b;
    while (k !== s.ka) { ring.push(v); const n = at.get(k).find((q) => !q.used); if (!n) break; n.used = true; const on = n.ka === k; v = on ? n.b : n.a; k = on ? n.kb : n.ka; }
    if (ring.length > 2) out.push(ring);
  }
  return out;
}

/** Cuts every mesh of a resting piece. Returns { cells: [{ parts: [{ source, geometry, material }], outer: [{ part, index }] }], dispose }. */
function cut(sources, places, broken) {
  const N = places.length, planes = places.map((a, i) => places.map((b, j) => { if (i === j) return null; const n = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...n), u = n.map((x) => x / l); return { n: u, d: (dot(u, a) + dot(u, b)) / 2 }; }));
  const cells = places.map(() => ({ parts: [], caps: new Map(), far: OUTER.map(() => -1e9), outer: OUTER.map(() => null) })), made = [], V = new THREE.Vector3();
  // Only chunks that touch inside the piece have a cut between them. Each face is a large square on the plane between two, trimmed by all the others.
  const faces = []; for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {
    const P = planes[a][b], [nx, ny, nz] = P.n, u = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [0, -nz, ny], l = Math.hypot(...u), U = u.map((x) => x / l), W = [ny * U[2] - nz * U[1], nz * U[0] - nx * U[2], nx * U[1] - ny * U[0]], mid = places[a].map((x, k) => (x + places[b][k]) / 2);
    let poly = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([s, t]) => ({ q: mid.map((x, k) => x + U[k] * s + W[k] * t), p: [0, 0, 0], n: [0, 0, 0], b: [0], w: null })); for (let j = 0; j < N && poly.length; j++) if (j !== a && j !== b) poly = clip(poly, planes[a][j]);
    if (poly.length) faces.push({ a, b, P, U, W, box: [0, 1, 2].flatMap((k) => [Math.min(...poly.map((v) => v.q[k])) - 1e-3, Math.max(...poly.map((v) => v.q[k])) + 1e-3]) });
  }
  const reach = (cell, q, part, index) => { for (let k = 0; k < OUTER.length; k++) { const s = q[0] * OUTER[k][0] + q[1] * OUTER[k][1] + q[2] * OUTER[k][2]; if (s > cell.far[k]) { cell.far[k] = s; cell.outer[k] = { part, index }; } } };
  for (const { mesh, rest } of sources) {
    const g = mesh.geometry, A = g.attributes, n = A.position.count, Q = new Float32Array(n * 3), home = new Uint8Array(n), index = g.index, count = index ? index.count : n, skin = A.skinIndex && A.skinWeight;
    for (let i = 0; i < n; i++) {
      V.fromBufferAttribute(A.position, i).applyMatrix4(rest); Q[i * 3] = V.x; Q[i * 3 + 1] = V.y; Q[i * 3 + 2] = V.z; let best = 1e9;
      for (let c = 0; c < N; c++) { const p = places[c], x = V.x - p[0], y = V.y - p[1], z = V.z - p[2], d = x * x + y * y + z * z; if (d < best) { best = d; home[i] = c; } }
    }
    const seen = new Map(), corner = (i) => { let v = seen.get(i); if (!v) seen.set(i, v = { q: [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]], p: comps(A.position, i).slice(0, 3), n: comps(A.normal, i).slice(0, 3), b: A.bake ? comps(A.bake, i) : [0, 0, 0, 1], w: skin ? comps(A.skinIndex, i).map((k, j, all) => [k, (all.w ??= comps(A.skinWeight, i))[j]]).filter((x) => x[1] > 0) : null, from: i }); return v; };
    // the surface: whole triangles keep their vertices, those on a crack are cut
    const lists = places.map(() => []), extra = [], T = new Uint32Array(count); for (let i = 0; i < count; i++) T[i] = index ? index.getX(i) : i;
    for (let i = 0; i < count; i += 3) {
      const a = T[i], b = T[i + 1], c = T[i + 2]; if (home[a] === home[b] && home[b] === home[c]) { lists[home[a]].push(a, b, c); continue; }
      const tri = [corner(a), corner(b), corner(c)];
      for (let k = 0; k < N; k++) { let poly = tri; for (let j = 0; j < N && poly.length; j++) if (j !== k) poly = clip(poly, planes[k][j]); if (poly.length < 3) continue; const first = n + extra.length; extra.push(...poly); for (let j = 2; j < poly.length; j++) lists[k].push(first, first + j - 1, first + j); }
    }
    const shared = {}; for (const [name, a] of Object.entries(A)) {
      const Type = (a.isInterleavedBufferAttribute ? a.data.array : a.array).constructor, size = Type.BYTES_PER_ELEMENT * a.itemSize % 4 ? 4 : a.itemSize, o = new THREE.BufferAttribute(new Type((n + extra.length) * size), size, a.normalized);
      const from = a.isInterleavedBufferAttribute ? a.data.array : a.array, step = a.isInterleavedBufferAttribute ? a.data.stride : a.itemSize, off = a.isInterleavedBufferAttribute ? a.offset : 0; for (let i = 0; i < n; i++) for (let k = 0; k < a.itemSize; k++) o.array[i * size + k] = from[i * step + off + k];
      extra.forEach((v, i) => put(o, n + i, name === 'position' ? v.p : name === 'normal' ? v.n : name === 'bake' ? v.b : name === 'skinIndex' && v.w ? v.w.map((x) => x[0]) : name === 'skinWeight' && v.w ? v.w.map((x) => x[1]) : comps(a, v.from))); shared[name] = o;
    }
    lists.forEach((list, k) => {
      if (!list.length) return; const geo = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(shared)) geo.setAttribute(name, a); geo.setIndex(list); made.push(geo); const part = cells[k].parts.push({ source: mesh, geometry: geo, material: mesh.material }) - 1;
      for (const i of new Set(list)) reach(cells[k], i < n ? [Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]] : extra[i - n].q, part, i);
    });
    // the inside: close each cut between two chunks, once for either side
    const dist = new Float32Array(n), group = skin ? mesh.skeleton : mesh;
    for (const { a, b, P, U, W, box } of faces) {
      const [nx, ny, nz] = P.n, segments = []; for (let i = 0; i < n; i++) dist[i] = Q[i * 3] * nx + Q[i * 3 + 1] * ny + Q[i * 3 + 2] * nz - P.d;
      for (let i = 0; i < count; i += 3) {
        const t0 = T[i], s0 = dist[t0] <= 0, s1 = dist[T[i + 1]] <= 0, s2 = dist[T[i + 2]] <= 0; if (s0 === s1 && s1 === s2) continue; const t = [t0, T[i + 1], T[i + 2]], ends = [];
        for (const [x, y] of [[0, 1], [1, 2], [2, 0]]) { let u = t[x], v = t[y]; if ((dist[u] <= 0) === (dist[v] <= 0)) continue; if (dist[u] > 0) [u, v] = [v, u]; ends.push(between(corner(u), corner(v), dist[u] / (dist[u] - dist[v]))); } segments.push(ends);
      }
      if (!segments.length) continue;
      for (const ring of loops(segments)) {
        if ([0, 1, 2].some((k) => ring.every((v) => v.q[k] < box[k * 2]) || ring.every((v) => v.q[k] > box[k * 2 + 1]))) continue; // an outline elsewhere on the plane
        const flat = ring.map((v) => new THREE.Vector2(dot(v.q, U), dot(v.q, W))); for (const f of THREE.ShapeUtils.triangulateShape(flat, [])) {
          const [x, y, z] = f.map((i) => flat[i]), facing = (y.x - x.x) * (z.y - x.y) - (y.y - x.y) * (z.x - x.x) > 0; let poly = f.map((i) => ring[i]); // U x W = the plane's own direction
          for (let j = 0; j < N && poly.length; j++) if (j !== a && j !== b) poly = clip(poly, planes[a][j]); if (poly.length < 3) continue;
          for (const [k, out] of [[a, 1], [b, -1]]) { const list = (facing === (out > 0)) ? poly : [...poly].reverse(), caps = cells[k].caps; if (!caps.has(group)) caps.set(group, { mesh, corners: [] }); const normal = P.n.map((q) => q * out); for (let j = 2; j < list.length; j++) caps.get(group).corners.push(...[list[0], list[j - 1], list[j]].map((v) => [v, normal])); }
        }
      }
    }
  }
  for (const cell of cells) for (const { mesh, corners } of cell.caps.values()) {
    const m = corners.length, geo = new THREE.BufferGeometry(), inverse = sources.find((s) => s.mesh === mesh).rest.clone().invert(); const pos = new Float32Array(m * 3), nrm = new Float32Array(m * 3), bake = new Uint8Array(m * 4), si = new Uint16Array(m * 4), sw = new Float32Array(m * 4);
    corners.forEach(([v, normal], i) => { pos.set(v.p, i * 3); V.set(...normal).transformDirection(inverse); V.toArray(nrm, i * 3); bake[i * 4 + 3] = 255; v.w?.forEach(([k, w], j) => { si[i * 4 + j] = k; sw[i * 4 + j] = w; }); });
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); geo.setAttribute('bake', new THREE.BufferAttribute(bake, 4, true)); if (mesh.isSkinnedMesh) { geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); }
    made.push(geo); cell.parts.push({ source: mesh, geometry: geo, material: broken });
  }
  return { cells: cells.filter((c) => c.parts.length && c.outer[0]), dispose() { made.forEach((g) => g.dispose()); } };
}

// ---------- flight
/** Share of the way and height above rest at time t, for something let go at height drop with upward speed up. */
function flight(t, drop, up) {
  let at = 0, speed = 1, gone = 0, high = null, v = Math.sqrt(up * up + 2 * GRAVITY * drop), secs = (up + v) / GRAVITY; const legs = [{ secs, up, drop }];
  for (let i = 0; i < 3; i++) { v *= BOUNCE; legs.push({ secs: 2 * v / GRAVITY, up: v, drop: 0 }); } const slide = 0.3;
  let total = 0, s = 1; for (const l of legs) { total += l.secs * s; s *= 0.62; } total += s * slide / 2;
  for (const l of legs) { if (high === null && t < at + l.secs) { const q = t - at; high = Math.max(0, l.drop + l.up * q - GRAVITY * q * q / 2); gone += q * speed; } else if (high === null) gone += l.secs * speed; at += l.secs; speed *= 0.62; }
  if (high === null) { high = 0; const q = clamp((t - at) / slide); gone += speed * slide * (q - q * q / 2); }
  return { way: 1 - (1 - clamp(gone / total)) ** 1.5, high }; // fastest at the blow
}

/** One broken piece at a time per member. type, court: what it is made of. seed: every member breaks in its own way. */
export function createShatter({ type, court, quality, seed, piece }) {
  const group = new THREE.Group(); group.name = `${court}-${type}-broken`; group.visible = false; group.matrixAutoUpdate = false;
  const broken = courtMaterials(court, { quality, variant: seed }).get(type === 'rook' ? 'stone' : 'face', { rough: 0.82, bump: 1.3, toneVar: 0.4 });
  const sets = new Map(), M = new THREE.Matrix4(), I = new THREE.Matrix4(), S = new THREE.Matrix4(), v = new THREE.Vector3(), axis = new THREE.Vector3(), Q = new THREE.Quaternion(), R = new THREE.Quaternion(), F = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0), ONE = new THREE.Quaternion();
  const chip = new THREE.TetrahedronGeometry(1); { const n = chip.attributes.position.count, b = new Uint8Array(n * 4); for (let i = 0; i < n; i++) b[i * 4 + 3] = 255; chip.setAttribute('bake', new THREE.BufferAttribute(b, 4, true)); }
  const splinters = Array.from({ length: SPLINTERS }, (_, i) => {
    const h = (k) => hash(i * 9 + k, seed + 500), size = [0.012 + 0.016 * h(0), 0.03 + 0.05 * h(1) * h(1), 0.012 + 0.012 * h(2)], g = chip.clone().scale(...size), mesh = new THREE.Mesh(g, broken), p = g.attributes.position; g.computeVertexNormals(); mesh.matrixWorldAutoUpdate = mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; group.add(mesh);
    return { mesh, points: Array.from({ length: p.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(p, k)), at: [(h(3) - 0.5) * 0.3, (0.25 + 0.65 * h(4)) * HEIGHTS[type], (h(5) - 0.5) * 0.3] };
  });

  function sources() { const list = []; piece.root.traverse((o) => { if (o.isMesh && o.visible && o.geometry?.attributes.position) list.push(o); }); return list; }
  /** Cut the piece at the detail level it has now. Leaves the piece in its rest pose. */
  function prepare() {
    const meshes = sources(), key = meshes.map((m) => m.geometry.id).join(); if (sets.has(key)) return sets.get(key);
    piece.reset(); piece.root.updateMatrixWorld(true); I.copy(piece.root.matrixWorld).invert(); const made = cut(meshes.map((mesh) => ({ mesh, rest: new THREE.Matrix4().multiplyMatrices(I, mesh.matrixWorld) })), seeds(type, seed), broken), holder = new THREE.Group(); holder.visible = false; group.add(holder);
    const chunks = made.cells.map((cell) => {
      const meshes = cell.parts.map(({ source, geometry, material }) => {
        const m = source.isSkinnedMesh ? new THREE.SkinnedMesh(geometry, material) : new THREE.Mesh(geometry, material); if (m.isSkinnedMesh) { m.bindMode = 'detached'; m.bind(source.skeleton, source.bindMatrix); }
        m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.updateMatrixWorld = () => {}; m.frustumCulled = false; m.castShadow = source.castShadow; m.receiveShadow = true; holder.add(m); return { m, source };
      });
      return { meshes, outer: [...new Map(cell.outer.map((o) => [`${o.part}/${o.index}`, o])).values()], points: [] };
    });
    const set = { holder, chunks, dispose() { holder.removeFromParent(); made.dispose(); } }; sets.set(key, set); if (sets.size > 2) { const [old, s] = sets.entries().next().value; s.dispose(); sets.delete(old); } return set;
  }

  /** The side a chunk comes to rest on is the one that brings its middle lowest. */
  const settle = (points, turn) => { let low = 1e9, side = DOWN; for (const d of SIDES) { let s = -1e9; for (const p of points) s = Math.max(s, p.dot(d)); if (s < low) { low = s; side = d; } } F.setFromUnitVectors(side, DOWN); return Q.setFromAxisAngle(UP, turn).multiply(F).clone(); };

  /** The piece must stand in its pose at the blow, with its world matrices up to date.
   *  e: seconds since. push: [x, z], how far along the blow a chunk may fly. avoid: [[x, z, radius]] bases of the others. gone: 0..1, cleared away.
   *  Returns where the largest chunks are, for their shade on the board: [x, z, lift, radius, strength]. */
  function draw({ e, push, avoid = [], gone = 0 }) {
    const set = prepare(); for (const s of sets.values()) s.holder.visible = s === set; group.visible = gone < 1; if (gone >= 1) return [];
    const root = piece.root.matrixWorld, X = root.elements[12], Z = root.elements[14], far = Math.hypot(...push) || 1, dir = [push[0] / far, push[1] / far], h = HEIGHTS[type], keep = 1 - smooth(gone), items = [];
    for (const c of set.chunks) {
      for (const { m, source } of c.meshes) if (m.isSkinnedMesh) m.bindMatrixInverse.copy(source.matrixWorld).invert(); const at = new THREE.Vector3();
      c.points = c.outer.map(({ part, index }) => { const { m, source } = c.meshes[part], p = new THREE.Vector3().fromBufferAttribute(m.geometry.attributes.position, index); if (m.isSkinnedMesh) m.applyBoneTransform(index, p); return p.applyMatrix4(source.matrixWorld); });
      for (const p of c.points) at.add(p); at.divideScalar(c.points.length); const points = c.points.map((p) => p.sub(at)); items.push({ at, points, size: points.reduce((s, p) => s + p.length(), 0) / points.length, chunk: c });
    }
    for (const s of splinters) items.push({ at: new THREE.Vector3(...s.at).applyMatrix4(root), points: s.points, size: 0.03, splinter: s });
    items.forEach((o, i) => { // where each one is thrown: along the blow, spreading to the sides, the top further than the base
      const r = (k) => hash(i * 11 + k, seed + 77), tall = clamp(o.at.y / h), side = clamp(((o.at.x - X) * -dir[1] + (o.at.z - Z) * dir[0]) * 1.6 + (r(0) - 0.5) * 0.9, -0.8, 0.8), on = far * (0.3 + 0.85 * r(1)) * (0.7 + 0.5 * tall) + (o.splinter ? 0.3 * r(2) : 0), across = side * far * (0.8 + 0.4 * r(3));
      o.end = [o.at.x + dir[0] * on - dir[1] * across, o.at.z + dir[1] * on + dir[0] * across]; o.up = 0.7 + 1.9 * r(4) + 1.1 * tall * r(5) + (o.splinter ? 0.8 : 0); o.turn = (r(6) - 0.5) * 5; o.spins = Math.round((o.size < 0.15 ? 0.6 : 0) + r(7) * 1.3); o.skew = (r(8) - 0.5) * 1.2; o.r = o.size * 0.8;
    });
    for (let round = 0; round < 8; round++) { // lying apart from each other and from the pieces still standing
      if (round < 7) for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const a = items[i], b = items[j], x = b.end[0] - a.end[0], z = b.end[1] - a.end[1], d = Math.hypot(x, z) || 1e-3, w = a.r + b.r; if (d < w) { const k = (w - d) / d / 2; a.end[0] -= x * k; a.end[1] -= z * k; b.end[0] += x * k; b.end[1] += z * k; } }
      for (const o of items) { for (const [x, z, w] of avoid) { const dx = o.end[0] - x || dir[0] * 1e-3, dz = o.end[1] - z || dir[1] * 1e-3, d = Math.hypot(dx, dz), need = w + o.r; if (d < need) { o.end[0] = x + dx / d * need; o.end[1] = z + dz / d * need; } } o.end = o.end.map((q) => clamp(q, -EDGE, EDGE)); }
    }
    const shade = [];
    for (const o of items) {
      const low = Math.min(...o.points.map((p) => p.y)), { way, high } = flight(Math.max(0, e), Math.max(0, o.at.y + low), o.up), rest = settle(o.points, o.turn), dx = o.end[0] - o.at.x, dz = o.end[1] - o.at.z, l = Math.hypot(dx, dz) || 1;
      axis.set(dz / l, o.skew, -dx / l).normalize(); R.slerpQuaternions(ONE, rest, smooth(way)); Q.setFromAxisAngle(axis, o.spins * Math.PI * 2 * way).multiply(R); let support = 1e9; for (const p of o.points) support = Math.min(support, v.copy(p).applyQuaternion(Q).y);
      const x = o.at.x + dx * way, z = o.at.z + dz * way, y = high + (0.002 - support) * keep; M.makeRotationFromQuaternion(Q).scale(v.set(keep, keep, keep)).setPosition(x, y, z);
      if (o.splinter) { o.splinter.mesh.visible = e > 0; o.splinter.mesh.matrixWorld.copy(M); } else { S.makeTranslation(-o.at.x, -o.at.y, -o.at.z); M.multiply(S); for (const { m, source } of o.chunk.meshes) m.matrixWorld.multiplyMatrices(M, source.matrixWorld); shade.push([x, z, high, o.size * 1.1, 0.85 * keep]); }
    }
    return shade.sort((a, b) => b[3] - a[3]).slice(0, 14);
  }
  /** Cut ahead of the blow. The chunks are then drawn twice at no size, which shows nothing but puts them on the graphics card, so the blow does not wait for that. */
  function ready() {
    const set = prepare(); set.warm ??= 2; if (!set.warm) return; set.warm--; M.makeScale(0, 0, 0); for (const s of sets.values()) s.holder.visible = s === set; group.visible = true;
    for (const c of set.chunks) for (const { m } of c.meshes) m.matrixWorld.copy(M); for (const s of splinters) { s.mesh.visible = true; s.mesh.matrixWorld.copy(M); }
  }
  return { group, ready, draw, hide() { group.visible = false; } };
}
