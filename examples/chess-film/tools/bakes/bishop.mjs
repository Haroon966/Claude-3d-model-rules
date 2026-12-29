// Bishop. Hearth Court: a canon with a crook staff and a clasped book. Tide Court: a navigator-priest with an
// armillary staff and a rolled chart. The turned base is built at runtime in src/pieces/bishop.js.
// Every part names a material role; the piece module merges the parts of one pivot into one mesh and keeps the roles apart.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { shape, sphere, ellipsoid, roundCone, capsule, box, torus, cylinder, lathe, extrude, sweep, halfSpace, smoothUnion, union, spline, smoothstep, lerp, gouges, fbm3, noise3, rng, bake } from '../sculpt/index.mjs';
import { join, place, sheet as sheet0, tube as tube0, turn as turn0, block, prism, spike, nail, dome as dome0, thin, pickEven } from './bishop-forms.mjs';

const { sin, cos, PI, atan2, hypot, abs, max, min } = Math, TAU = 2 * PI;
const clamp01 = (x) => max(0, min(1, x));
const rv = ([x, y, z], [a, b, c]) => [x + a, y + b, z + c];

// ---- posture: hips slide towards the staff, shoulders and head hang the other way and forward
const hump = (y, a, b, c) => smoothstep(a, b, y) * (1 - smoothstep(b, c, y));
const Lx = (y) => -0.034 * hump(y, 0.14, 0.52, 0.9) + 0.052 * smoothstep(0.5, 1.02, y);
const Lz = (y) => -0.022 * hump(y, 0.14, 0.55, 0.95) + 0.062 * smoothstep(0.55, 1.04, y);
const pose = (s) => s.lean(Lx, Lz, 0.08);
const pt = (x, y, z) => [x + Lx(y), y, z + Lz(y)];

export const HIPS = [0, 0.13, 0], TORSO = pt(0, 0.74, 0), NECK = pt(0, 1.0, 0), HEAD = [NECK[0], 1.108, NECK[2] + 0.032];
const inHead = (s) => s.at(...HEAD), eyeC = [0.0315, 0.012, 0.0575];
const ELBOW_R = pt(-0.165, 0.825, 0.015), ELBOW_L = pt(0.168, 0.815, 0.02), STAFF = [-0.283, 0, 0.135], GRIP = [STAFF[0], 0.915, STAFF[2]];

/** Radius where a ray from the axis at angle a and height y leaves the surface. */
const ray = (shp, a, y, from = 0.42) => { let r = from; for (let i = 0; i < 120; i++) { const d = shp.f(sin(a) * r, y, cos(a) * r); if (d < 2e-4) break; r -= d * 0.6; if (r < 0) return 0; } return r; };
const onRay = (shp, a, y, out = 0) => { const r = ray(shp, a, y) + out; return pt(sin(a) * r, y, cos(a) * r); };
/** Four-sided pyramid facing +z, for nail heads and lozenges. */
const gemCut = (w, h, d) => shape((x, y, z) => max((abs(x) / w + abs(y) / h + z / d - 1) * 0.8 / hypot(1 / w, 1 / h, 1 / d), -0.002 - z), [-w, -h, -0.003, w, h, d]);
const loop = (P, r, o = {}) => sweep([...P, P[0]], { r, per: 1, ...o });
/** Triangle targets for the three detail levels. */
const T = (n) => [n, max(16, Math.round(n * 0.225)), max(12, Math.round(n * 0.062))];
const band = (y0, y1, R = 0.5) => cylinder(R, y1 - y0, 0.002).at(0, (y0 + y1) / 2, 0);

/**
 * One court at one detail level L. Sculpted parts come from level 0 and are simplified by the baker. Laid-out parts are
 * built again for each level from fewer rows and columns, named <part>_<level>, and the piece module picks the right ones.
 */
function recipe(court, L = 0) {
  const H = court === 'hearth', r = rng(H ? 41 : 77), parts = [], add = (name, pivot, material, shp, res, tris, more = {}) => { if (L === 0) parts.push({ name, pivot, material, shape: shp, res, tris, ...more }); };
  const lay = (name, pivot, material, mesh, more = {}) => { const n = mesh.idx.length / 3; if (n) parts.push({ name: `${name}_${L}`, pivot, material, mesh, tris: [n, L > 0 ? n : 4, L > 1 ? n : 4], ao: 0.06, ...more, occlude: L === 0 && !!more.shape }); };
  // the same calls give coarser meshes at levels 1 and 2; matching counts drop matching columns, so trims stay on their cloth
  const KEEP = [1, 0.38, 0.2][L], few = (n, least) => (L ? min(n, max(least, Math.ceil(n * KEEP))) : n), Lx1 = L < 1, Lx2 = L < 2;
  const sheet = (nu, nv, fn, o = {}) => { const I = pickEven(nu, o.cols?.[L] ?? few(nu, o.wrapU ? 5 : 2), o.wrapU), J = pickEven(nv, o.allRows ? nv : few(nv, o.wrapV ? 4 : 2), o.wrapV); return sheet0(I.length, J.length, (i, j) => fn(I[i], J[j]), o); };
  const tube = (P, o = {}) => { const I = pickEven(P.length, o.cols?.[L] ?? few(P.length, o.closed ? 6 : 3), o.closed), up = o.up && Array.isArray(o.up[0]) ? I.map((i) => o.up[i]) : o.up; return tube0(I.map((i) => P[i]), { ...o, ...(up ? { up } : {}), sides: L ? (o.open ? 2 : 3) : o.sides ?? 5 }); };
  const turn = (prof, sides = 12) => turn0(thin(prof, [0, 0.0016, 0.0045][L]), L ? max(5, Math.round(sides * [0, 0.5, 0.28][L])) : sides), dome = (a, b, s) => dome0(a, b, L ? 4 : s);

  const HEM = [79, 28, 20]; // columns shared by the gown, its beads and its band
  // ================= robe: an outer gown, open in front, over a pleated under-robe with a stole
  const gown = lathe([[0, 0.12], [0.262, 0.12], ...spline([[0.27, 0.15], [0.262, 0.19], [0.232, 0.29], [0.196, 0.42], [0.16, 0.56], [0.132, 0.67], [0.122, 0.76], [0.118, 0.86]], 6), [0, 0.86]], 0.004);
  const foldA = H ? 9 : 11;
  const folds = (x, y, z) => {
    const a = atan2(x, z), low = smoothstep(0.7, 0.2, y), w = a * foldA + 0.9 * sin(a * 2 + 1.1) + 1.6 * noise3(sin(a) * 1.7, y * 1.6, cos(a) * 1.7, 4) + (H ? 0.7 : -1.1) * (0.6 - y);
    const s = sin(w), deep = s > 0 ? Math.pow(s, 0.8) : -Math.pow(-s, 1.7) * 1.25;            // rounded crests, narrow valleys
    return low * 0.0205 * deep + 0.004 * hump(y, 0.52, 0.66, 0.8) * sin(a * 21 + y * 14) + 0.0009 * gouges(x, y, z, 15, 5);
  };
  const gownF = gown.displace(folds, 0.03);
  // opening: narrow at the waist, wide at the hem
  const half = (y) => lerp(0.13, 0.52, Math.pow(smoothstep(0.78, 0.13, y), 0.8));
  const opening = shape((x, y, z) => { const a = atan2(x, z); return (abs(a - 0.05 * sin(y * 9)) - half(y)) * max(0.03, hypot(x, z)) * 0.9; }, [-0.22, 0.05, -0.02, 0.22, 0.95, 0.4]);
  const inner = lathe([[0, 0.12], [0.236, 0.12], ...spline([[0.24, 0.15], [0.232, 0.19], [0.204, 0.29], [0.17, 0.42], [0.136, 0.56], [0.112, 0.67], [0.1, 0.76], [0.098, 0.86]], 6), [0, 0.86]], 0.004)
    .displace((x, y, z) => { const a = atan2(x, z), s = sin(a * 26 + 0.6 * noise3(x * 5, y * 3, z * 5, 9)); return 0.0065 * smoothstep(0.75, 0.25, y) * (s > 0 ? s : s * 1.3) ; }, 0.01);
  const gownOpen = gownF.cut(opening, 0.008);
  const wander9 = (y) => 0.05 * sin(y * 9), gowns = (n, y, out, inset = 0) => { const P = [], U = []; for (let i = 0; i <= n; i++) { const a = wander9(y) + half(y) + inset + i / n * (TAU - 2 * half(y) - 2 * inset); P.push(onRay(gownF, a, y, out)); U.push([sin(a), 0, cos(a)]); } return [P, U]; };
  const beadRing = (y, r0, n, out = 0.0006) => { const [P, up] = gowns(n, y, out); return tube(P, { r: r0, sides: 3, up, open: true, cols: HEM }); };
  const edgeOf = (s) => { const P = [], U = []; for (let i = 0; i <= 22; i++) { const y = lerp(0.143, 0.79, i / 22), a = wander9(y) + s * (half(y) + 0.02); P.push(onRay(gownF, a, y, -0.001)); U.push([sin(a), 0, cos(a)]); } return tube(P, { r: 0.0058, sides: 3, up: U, open: true }); };
  const hemLoz = []; for (let i = 0; i < 17; i++) { const a = half(0.187) + 0.2 + i / 16 * (TAU - 2 * half(0.187) - 0.4), p = onRay(gownF, a, 0.187, 0.0016), q0 = onRay(gownF, a - 0.05, 0.187), q1 = onRay(gownF, a + 0.05, 0.187); hemLoz.push(place(nail(0.0125, 0.0095, 0.0055), p, [-0.1, atan2(-(q1[2] - q0[2]), q1[0] - q0[0]), 0])); }
  { const ys = [[0.133, 0.1475, 0.169, 0.187, 0.205, 0.24, 0.29, 0.35, 0.42, 0.5, 0.58, 0.66, 0.705, 0.75, 0.83], [0.133, 0.169, 0.205, 0.29, 0.42, 0.56, 0.66, 0.705, 0.76, 0.83], [0.133, 0.205, 0.43, 0.705, 0.82]][L], rows = ys.map((y) => gowns(78, y, 0)[0]); lay('gown', 'hips', 'body', sheet(79, ys.length, (i, j) => rows[j][i], { cols: HEM, allRows: true }), { shape: pose(gownOpen), res: 0.0065, ao: 0.18 }); }
  // turned-in facing behind each front edge, so the far flap still has an inside when seen from the side
  if (Lx2) { const ys = [0.135, 0.169, 0.205, 0.29, 0.42, 0.56, 0.66, 0.78], face = (s) => sheet(3, ys.length, (i, j) => { const y = ys[j]; return onRay(gownF, wander9(y) + s * (half(y) + i * 0.2), y, -0.0035 - 0.004 * i); }, { flip: s > 0, cols: [3, 2, 2], allRows: true }); lay('gownFacing', 'hips', 'body', join(face(1), face(-1)), { ao: 0.14 }); }
  lay('gownTrim', 'hips', 'metal', join(beadRing(0.1475, 0.0068, 78, 0.0014), Lx2 ? [beadRing(0.169, 0.0048, 78), beadRing(0.205, 0.0048, 78)] : [], edgeOf(1), edgeOf(-1)));
  if (Lx2) lay('gownNails', 'hips', 'metal', join(hemLoz), { crease: 20 });
  { const rows = [0.169, 0.187, 0.205].map((y) => gowns(78, y, 0.0016)[0]); lay('hemBand', 'hips', 'enamel', sheet(79, 3, (i, j) => rows[j][i], { cols: HEM })); }
  { const ys = [[0.133, 0.17, 0.23, 0.32, 0.43, 0.56, 0.7, 0.8], [0.133, 0.2, 0.32, 0.5, 0.66, 0.8], [0.133, 0.33, 0.58, 0.8]][L], n = 60; lay('underRobe', 'hips', 'cloth', sheet(n + 1, ys.length, (i, j) => { const y = ys[j], a = lerp(-1, 1, i / n) * (half(y) + 0.34); return onRay(inner, a, y, [0, -0.002, -0.007][L]); }, { cols: [61, 23, 13], allRows: true }), { ao: 0.14 }); }
  // stole: two straps following the under-robe, each with an end plate and a fringe of drops
  const strapX = (y) => lerp(0.028, 0.055, smoothstep(0.75, 0.25, y)), strap = shape((x, y, z) => max(abs(abs(x) - strapX(y)) - 0.0185, 0.262 - y, y - 0.84, -z) , [-0.1, 0.25, 0, 0.1, 0.84, 0.4]);
  const smoothIn = lathe([[0, 0.135], ...spline([[0.24, 0.15], [0.232, 0.19], [0.204, 0.29], [0.17, 0.42], [0.136, 0.56], [0.112, 0.67], [0.1, 0.76], [0.098, 0.86]], 6), [0, 0.86]], 0.003);
  const rIn = (y) => { let lo = 0.05, hi = 0.3; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; smoothIn.f(m, y, 0) < 0 ? lo = m : hi = m; } return lo; };
  add('stole', 'hips', H ? 'body' : 'trim', pose(smoothIn.round(0.0095).keep(strap, 0.004)), 0.0045, T(420), { ao: 0.08 });
  const onIn = (x, y, out) => { const R = rIn(y) + out; return pt(x, y, Math.sqrt(R * R - x * x)); }, bits = [], nails = [], plates = [];
  for (const s of [-1, 1]) {
    plates.push(sheet(5, 4, (i, j) => { const y = lerp(0.2985, 0.2625, j / 3), edge = i === 0 || i === 4; return onIn(s * strapX(y) + lerp(-0.0192, 0.0192, clamp01((i - 0.5) / 3)), y, edge ? 0.0085 : 0.0128); }, { flip: true }));
    for (const [y, h] of [[0.319, 0.0032], [0.2985, 0.0026], [0.2635, 0.0026]]) { const P = [], U = []; for (let i = 0; i < 5; i++) { const p = onIn(s * strapX(y) + lerp(-0.0195, 0.0195, i / 4), y, 0.0112); P.push(p); U.push([p[0], 0, p[2]]); } bits.push(tube(P, { r: h, sides: 3, up: U, open: true })); }
    for (const [y, k] of [[0.2805, 0.9], [0.36, 1.15], [0.44, 1], [0.515, 0.85]]) { const p = onIn(s * strapX(y), y, k === 0.9 ? 0.0122 : 0.0092); nails.push(place(nail(0.0112 * k, 0.0155 * k, 0.0062), p, [-0.16, atan2(p[0], p[2]), 0])); }
    if (Lx1) for (let i = 0; i < 5; i++) { const x = s * strapX(0.262) + (i - 2) * 0.0084, a = onIn(x, 0.262, 0.0095); bits.push(place(turn([[0.0004, -0.03], [0.0042, -0.025], [0.0036, -0.013], [0.0026, 0.002]], 6), a, [-0.1, 0, 0])); }
  }
  if (Lx2) lay('stoleMetal', 'hips', 'metal', join(bits)); lay('stolePlates', 'hips', 'metal', join(plates)); if (Lx2) lay('stoleNails', 'hips', 'metal', join(nails), { crease: 20 });

  // ---- girdle and the instrument that hangs from it
  const gy = 0.705, cordP = []; for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, y = gy + 0.012 * sin(a + 0.4), [x, , z] = onRay(gownF, a, y, 0.0065); cordP.push([x, y, z]); }
  const cordU = cordP.map((_, i) => [sin(i / 72 * TAU), 0, cos(i / 72 * TAU)]), rope = (rad, turns) => (t, a) => rad * (1 + 0.2 * cos(2 * a + t * turns * TAU));
  const kn = onRay(gownF, -0.5, gy, 0.012), tail = (da, y1) => {
    const P = [kn], U = []; for (let i = 1; i <= 9; i++) P.push(onRay(gownF, -0.5 + da * i / 9, lerp(gy, y1, i / 9), 0.0095)); for (let i = 0; i <= 9; i++) U.push([-0.45, 0, 0.85]); const e = P[9];
    return [tube(P, { r: rope(0.0062, 2), sides: 6, up: U }), place(turn([[0.0055, 0.012], [0.0105, 0.006], [0.0105, -0.002], [0.0065, -0.008], [0.0095, -0.018], [0.0135, -0.043], [0.011, -0.049], [0.0005, -0.047]].reverse(), 9), e, [-0.12, 0, 0])];
  };
  lay('girdle', 'hips', 'leather', join(tube(cordP, { r: rope(0.0094, 11), sides: 6, up: cordU, closed: true, open: !Lx2, cols: [72, 27, 15] }), Lx2 ? [tail(-0.12, 0.555), tail(0.13, 0.605)] : [], !Lx2 ? [] : place(turn([[0.0005, -0.0155], [0.0135, -0.011], [0.0185, 0], [0.0135, 0.011], [0.0005, 0.0155]], 10), kn, [0, 0, 0.15])), { ao: 0.08 });

  // ================= shoulder cape over both upper arms, with the elbows inside it
  const capeRaw = smoothUnion(0.05,
    lathe([[0, 0.69], [0.2, 0.692], ...spline([[0.199, 0.72], [0.197, 0.755], [0.189, 0.82], [0.166, 0.9], [0.118, 0.965], [0.066, 0.996], [0.054, 1.012]], 6), [0, 1.012]], 0.004).scale(1, 1, 0.86),
    roundCone([-0.115, 0.925, 0], [-0.165, 0.815, 0.018], 0.05, 0.058), roundCone([0.115, 0.925, 0], [0.168, 0.805, 0.022], 0.05, 0.058)), cape0 = capeRaw
    .keep(shape((x, y, z) => (0.765 + 0.05 * smoothstep(0.02, 0.16, z) - 0.035 * smoothstep(-0.02, -0.16, z) - 0.012 * abs(x) / 0.2 - y) * 0.9, [-1, 0.6, -1, 1, 1.2, 1]), 0.006);
  const capeFold = (x, y, z) => { const a = atan2(x, z), low = smoothstep(0.95, 0.78, y), s = sin(a * 10 + 1.4 * noise3(x * 4, y * 3, z * 4, 21) + 0.6); return 0.0085 * low * (s > 0 ? s : s * 1.35); };
  const capeF = cape0.displace(capeFold, 0.013), capeCut = capeF.cut(cape0.displace(capeFold, 0.013).round(-0.014).keep(halfSpace([0, 1, 0], [0, 0.87, 0]), 0.01).add(box(0.5, 0.1, 0.5, 0.001).at(0, 0.67, 0)), 0.003)
    .groove(shape((x, y, z) => (z > 0 ? x : 1), [-1, 0, -1, 1, 2, 1]), 0.0035, 0.006);
  const edgeY = (x, z) => 0.765 + 0.05 * smoothstep(0.02, 0.16, z) - 0.035 * smoothstep(-0.02, -0.16, z) - 0.012 * abs(x) / 0.2;
  const capeLong = capeRaw.displace(capeFold, 0.013), hemC = (up, out, r0, open, sides) => { const P = [], U = []; for (let i = 0; i < 76; i++) { const a = i / 76 * TAU; let r = 0.2, y = 0.77; for (let k = 0; k < 5; k++) { y = edgeY(sin(a) * r, cos(a) * r) + up; r = ray(capeLong, a, y); } P.push(pt(sin(a) * (r + out), y, cos(a) * (r + out))); U.push([sin(a), 0.2, cos(a)]); } return tube(P, { r: r0, up: U, closed: true, open: open || !Lx2, sides, cols: [76, 25, 12] }); };
  const surfZ = (shp, x, y, from = 0.4) => { let z = from; for (let i = 0; i < 90; i++) { const d = shp.f(x, y, z); if (d < 2e-4) break; z -= d * 0.7; } return z; };
  const buttons = []; for (let i = 0; i < 3; i++) { const y = 0.814 + i * 0.024, z = surfZ(capeF, 0.0125, y); buttons.push(place(dome(0.0068, 0.0055, 8), pt(0.0125, y, z), [0.1, 0.05, 0])); }
  { // the cloth itself: rings from hem to neck, plus a turned-under facing so the inside of the hem is closed
    const nA = 76, nR = 12, col = Array.from({ length: nA }, (_, i) => { const a = i / nA * TAU; let r = 0.2, y = 0.77; for (let k = 0; k < 5; k++) { y = edgeY(sin(a) * r, cos(a) * r); r = ray(capeLong, a, y); } const P = []; for (let j = 0; j < nR; j++) { const yy = lerp(y, 1.006, Math.pow(j / (nR - 1), 0.85)), q = ray(capeLong, a, yy); P.push(pt(sin(a) * q, yy, cos(a) * q)); } const m = r - 0.012; return { P, U: [P[0], pt(sin(a) * m, y + 0.004, cos(a) * m), pt(sin(a) * 0.085, 0.845, cos(a) * 0.085)] }; });
    lay('cape', 'torso', 'cloth', sheet(nA, nR, (i, j) => col[i].P[j], { wrapU: true }), { shape: pose(capeF), res: 0.006, ao: 0.18 });
    if (Lx2) lay('capeFacing', 'torso', 'cloth', sheet(nA, 3, (i, j) => col[i].U[j], { wrapU: true, flip: true }), { ao: 0.12 });
    const fr = []; for (let i = 0; i <= 12; i++) { const y = lerp(0.812, 1.0, i / 12); fr.push(pt(0.003, y, surfZ(capeF, 0.003, y) - 0.0008)); } if (Lx2) lay('placket', 'torso', 'cloth', tube(fr, { r: 0.0068, flat: 0.42, sides: 3, up: [0.25, 0.3, 1], open: true }));
  }
  lay('capeTrim', 'torso', 'metal', join(hemC(0.0035, -0.0008, 0.0068, false, 4), Lx2 ? hemC(0.0195, 0.0004, 0.0032, true, 2) : [], Lx1 ? buttons : []));
  // collar
  if (H) {
    const hood = smoothUnion(0.02, torus(0.075, 0.026, 0.022).rot(-0.35, 0, 0).at(0, 0.975, -0.018), sweep([[0.07, 0.975, -0.04], [0.055, 0.94, -0.105], [0, 0.885, -0.15], [-0.055, 0.94, -0.105], [-0.07, 0.975, -0.04]], { r: [0.018, 0.024, 0.03, 0.024, 0.018] }), ellipsoid(0.052, 0.052, 0.026).at(0, 0.93, -0.118));
    add('collar', 'torso', 'cloth', pose(hood), 0.0044, T(900), { lipschitz: 2.6 });
  } else {
    const wing = lathe([[0.066, 0.95], ...spline([[0.074, 0.96], [0.08, 1.0], [0.094, 1.05], [0.112, 1.085]], 5), [0.119, 1.088], [0.106, 1.055], [0.09, 1.0], [0.082, 0.95]], 0.0015)
      .keep(shape((x, y, z) => { const a = abs(atan2(x, -z)); return (y - (1.082 - 0.075 * smoothstep(0.7, 2.7, a)) ) * 0.8; }, [-1, 0, -1, 1, 2, 1]), 0.003).cut(shape((x, y, z) => (0.42 - abs(atan2(x, z))) * -hypot(x, z), [-0.2, 0.8, 0, 0.2, 1.2, 0.2]), 0.004)
      .displace((x, y, z) => 0.0022 * abs(sin(atan2(x, z) * 9)) * smoothstep(0.98, 1.06, y), 0.003);
    add('collar', 'torso', 'leather', pose(wing), 0.0036, T(850), { lipschitz: 2.2 });
  }
  // chain and medallion: a compass rose on the chest
  const my = 0.892, mz = surfZ(capeF, 0, my) + 0.004, links = [];
  for (const s of [-1, 1]) { const at = (a) => onRay(capeF, s * a, my + 0.03 + 0.082 * Math.pow(a / 1.5, 1.45), 0.0032); let a = 0.02, p = at(a); for (let i = 0; i < 24 && a < 1.62; i++) { let b = a; do b += 0.004; while (hypot(...at(b).map((v, k) => v - p[k])) < 0.0098); const q = at(b), d = q.map((v, k) => v - p[k]), l = hypot(...d), yaw = atan2(d[0], d[2]), pitch = Math.acos(d[1] / l); links.push(place(turn([[0.0003, -0.0064], [i % 2 ? 0.0038 : 0.003, 0], [0.0003, 0.0064]], 4), p.map((v, k) => (v + q[k]) / 2), [pitch, yaw, 0])); a = b; p = q; } }
  const star = (n, R, q, h) => shape((x, y, z) => { let a = atan2(x, y); a -= TAU / n * Math.round(a / (TAU / n)); const l = hypot(x, y), u = l * cos(a), v = abs(l * sin(a)); return (z - h * (1 - u / R - v / (R * q))) * 0.6; }, [-R, -R, -0.004, R, R, h]).keep(box(1, 1, 0.05, 0.001).at(0, 0, 0.022));
  const rose = join(turn([[0.0275, -0.004], [0.0305, -0.002], [0.0305, 0.0035], [0.0285, 0.0055], [0.0255, 0.0035], [0.0245, 0.0012], [0.0003, 0.0012]], 24)), disc = place(rose, [0, 0, 0], [PI / 2, 0, 0]);
  const tiltM = (m) => { const q = place(m, [0, my, mz + 0.004], [-0.36, 0, 0]), p = Float64Array.from(q.p); for (let i = 0; i < p.length; i += 3) { const v = pt(p[i], p[i + 1], p[i + 2]); p[i] = v[0]; p[i + 1] = v[1]; p[i + 2] = v[2]; } return { p, idx: q.idx }; };
  lay('medallion', 'torso', 'metal', join(tiltM(disc), !Lx2 ? [] : tiltM(place(turn([[0.0075, -0.0035], [0.0075, 0.0035], [0.0048, 0.0035], [0.0048, -0.0035], [0.0075, -0.0035]], 10), [0, 0.033, 0.001], [PI / 2, 0, 0]))), { crease: 50, ao: 0.03 });
  if (Lx2) lay('medalStar', 'torso', 'metal', tiltM(place(spike(8, [0.0238, 0.0165], 0.0062, 0.0085), [0, 0, 0.0014])), { crease: 20, ao: 0.03 });
  if (Lx1) lay('chain', 'torso', 'metal', join(links), { ao: 0.04 });
  else if (Lx2) { const P = []; for (let i = -10; i <= 10; i++) P.push(onRay(capeF, i / 10 * 1.6, my + 0.03 + 0.082 * Math.pow(abs(i) / 9.4, 1.45), 0.002)); lay('chain', 'torso', 'metal', tube(P, { r: 0.0028, sides: 3, up: [0, 0.3, 1] })); }
  add('medalGem', 'torso', 'gem', pose(ellipsoid(0.0072, 0.0072, 0.006).rot(-0.36, 0, 0).at(0, my + 0.0045, mz + 0.0155)), 0.002, T(90), { ao: 0 });

  // ================= head: long and narrow, hollow cheeks, hooked nose, half-closed eyes, one-sided smirk
  const cheek = ellipsoid(0.02, 0.0135, 0.022).rot(0, 0.5, 0.35).at(0.0485, -0.024, 0.041), browRidge = sweep([[0.009, 0.026, 0.076], [0.032, 0.036, 0.074], [0.061, 0.026, 0.048]], { r: [0.009, 0.0105, 0.007] });
  let face = smoothUnion(0.036, ellipsoid(0.073, 0.095, 0.086).at(0, 0.035, -0.014), ellipsoid(0.048, 0.066, 0.058).at(0, -0.045, 0.014), union(cheek, browRidge).mirrorX())
    .add(roundCone([0, -0.19, -0.03], [0, -0.05, -0.018], 0.04, 0.042), 0.03)
    .add(ellipsoid(0.021, 0.017, 0.02).at(0, -0.094, 0.05), 0.022)
    .cut(ellipsoid(0.022, 0.034, 0.024).rot(0.1, 0.5, -0.1).at(0.069, -0.05, 0.052).mirrorX(), 0.03)
    .cut(ellipsoid(0.024, 0.0155, 0.022).at(0.032, 0.012, 0.079).mirrorX(), 0.014)
    .add(sweep([[0, 0.03, 0.068], [0, 0.012, 0.086], [0, -0.008, 0.102], [0, -0.027, 0.111], [0, -0.04, 0.105]], { r: [0.0085, 0.0098, 0.0125, 0.0125, 0.008] }), 0.013)
    .add(ellipsoid(0.0062, 0.0068, 0.0125).rot(0.3, 0, 0).at(0.0115, -0.0335, 0.0925).mirrorX(), 0.012)
    .cut(ellipsoid(0.0042, 0.0032, 0.007).at(0.0072, -0.0425, 0.096).mirrorX(), 0.003);
  // lower lid and bag, lips, smirk crease
  face = face.add(sphere(0.0205).at(...eyeC).keep(halfSpace([0, 1, -0.25], [0, eyeC[1] - 0.0055, eyeC[2]]), 0.003).mirrorX(), 0.005)
    .add(sweep([[0.019, -0.0125, 0.0695], [0.033, -0.0155, 0.0685], [0.046, -0.0105, 0.0585]], { r: [0.001, 0.0024, 0.001] }).mirrorX(), 0.012)
    .add(sweep([[-0.022, -0.06, 0.063], [0, -0.057, 0.077], [0.028, -0.052, 0.061]], { r: [0.004, 0.0065, 0.004] }), 0.008)
    .add(sweep([[-0.018, -0.074, 0.063], [0, -0.0735, 0.0735], [0.022, -0.067, 0.063]], { r: [0.004, 0.0068, 0.004] }), 0.009)
    .cut(sweep([[-0.029, -0.0715, 0.056], [-0.014, -0.0685, 0.074], [0.002, -0.0665, 0.083], [0.021, -0.0595, 0.072], [0.036, -0.046, 0.0565], [0.0405, -0.038, 0.051]], { r: [0.0018, 0.0032, 0.0036, 0.0036, 0.0032, 0.0014] }), 0.004)
    .add(ellipsoid(0.005, 0.008, 0.005).at(0.0455, -0.04, 0.041), 0.02)
    .cut(sweep([[0.02, -0.03, 0.082], [0.035, -0.042, 0.066], [0.042, -0.056, 0.054]], { r: [0.0015, 0.003, 0.0015] }), 0.009)
    .cut(sweep([[-0.019, -0.03, 0.082], [-0.031, -0.045, 0.066]], { r: [0.0012, 0.0022] }), 0.008)
    .cut(sweep([[0.05, 0.004, 0.066], [0.064, 0.001, 0.05]], { r: [0.001, 0.0014] }).mirrorX(), 0.004);
  const ear = ellipsoid(0.0075, 0.0265, 0.0165).cut(ellipsoid(0.006, 0.019, 0.0105).at(0.0065, 0.002, 0.002), 0.004).add(sweep([[0.003, 0.016, 0.004], [0.006, 0.004, 0.009], [0.004, -0.008, 0.006]], { r: 0.0022 }), 0.003).rot(0.12, -0.42, -0.1).at(0.076, 0.002, 0.002);
  face = face.add(ear.mirrorX(), 0.006).displace((x, y, z) => 0.0007 * gouges(x, y, z, 26, 3), 0.0012);
  add('face', 'head', 'face', inHead(face), 0.0029, [3700, 690, 172], { focus: [{ at: rv(HEAD, [0, -0.01, 0.08]), r: 0.085, w: 6 }], ao: 0.09, edge: 0.01 });
  const ball = turn(Array.from({ length: 6 }, (_, i) => { const a = lerp(-0.15, PI / 2, i / 5); return [max(0.0003, 0.0184 * cos(a)), 0.0184 * sin(a)]; }), 18), pair = (m, rot) => place(join([-1, 1].map((s) => place(m, [s * eyeC[0], eyeC[1], eyeC[2]], rot))), HEAD), gaze = [PI / 2 - 0.03, 0.2, 0];
  lay('eyes', 'head', 'bone', pair(ball, [PI / 2, 0, 0]), { ao: 0.02 });
  if (Lx2) lay('iris', 'head', H ? 'trim' : 'gem', pair(turn([[0.0098, 0.0154], [0.0088, 0.0168], [0.0052, 0.0184]], 16), gaze), { ao: 0 });
  lay('pupil', 'head', 'eye', pair(turn([[0.0058, 0.0176], [0.0044, 0.0189], [0.00002, 0.0194]], 12), gaze), { ao: 0 });
  // hair at the nape and temples, beard: overlapping carved locks, each its own tapered sweep
  const lock = (P, w, up, flat = 0.62, sides = 7, per = 3) => tube(spline(P, per), { r: (t, a) => { const u = t * (w.length - 1), i = min(w.length - 2, Math.floor(u)); return lerp(w[i], w[i + 1], u - i) * (1 + 0.1 * cos(3 * a)); }, flat, up, sides }), locks = [];
  const nL = [13, 9, 5][L]; for (let i = 0; i < nL; i++) { const a = 1.93 + i / (nL - 1) * (TAU - 3.86) + (r() - 0.5) * 0.08, s = sin(a), c = cos(a), end = -0.062 - 0.022 * r() - 0.018 * (abs(a - PI) < 0.9 ? 1 : 0), k = (r() - 0.5) * 0.012; locks.push(lock([[s * 0.072, 0.056, c * 0.084 - 0.014], [s * 0.0775, 0, c * 0.091 - 0.014], [s * 0.07 + k * c, -0.04, c * 0.081 - 0.02], [s * 0.079 - k * c, end, c * 0.095 - 0.022]], [0.017, 0.0195, 0.016, 0.0015].map((w) => w * [1, 1.35, 1.8][L]), [s, 0, c], 0.62, 6, 2)); }
  locks.push(sheet(15, 5, (i, j) => { const a = 1.9 + i / 14 * (TAU - 3.8), y = lerp(-0.058, 0.055, j / 4), q = 0.93 + 0.07 * smoothstep(-0.06, 0, y); return [sin(a) * 0.0755 * q, y, cos(a) * 0.089 * q - 0.014]; }));
  const F = [0, 0.15, 1], beard = H
    ? [[0, 0.0175, 0], [-1, 0.012, 0.02], [1, 0.012, 0.016], [-0.5, 0.0115, 0.008], [0.55, 0.0115, 0.006]].slice(0, [5, 3, 1][L]).map(([s, w, up], i) => lock([[s * 0.0135, -0.083 + up * 0.4, 0.059 - abs(s) * 0.003], [s * 0.0145, -0.106, 0.0735 + (abs(s) === 0.5 || s === 0.55 ? 0.005 : 0)], [s * 0.0095 + 0.004, -0.137 + up, 0.082 + (abs(s) < 0.6 && s ? 0.003 : 0)], [0.014 + s * 0.005, -0.172 + up * 1.5, 0.0955]], [0.01, w, w * 0.72, 0.0012], F, 0.8, 6))
      .concat([1, -1].map((s) => lock([[s * 0.002, -0.0462, 0.0895], [s * 0.018, -0.0482 + (s > 0 ? 0.002 : 0), 0.0815], [s * 0.034, -0.051 + (s > 0 ? 0.006 : 0), 0.0655], [s * 0.046, -0.041 + (s > 0 ? 0.008 : 0), 0.058]], [0.0036, 0.0055, 0.0042, 0.0007], F, 0.85, 6)))
    : [1, -1].map((s) => lock([[s * 0.002, -0.0462, 0.09], [s * 0.02, -0.0505, 0.082], [s * 0.037, -0.077, 0.069], [s * 0.043, -0.125, 0.067], [s * 0.052, -0.17, 0.08]], [0.0036, 0.0072, 0.0068, 0.0052, 0.0007], F, 0.85, 6))
      .concat([[-1, 0.0095], [1, 0.0095], [0, 0.0085], [-0.4, 0.007], [0.45, 0.007]].slice(0, [5, 3, 2][L]).map(([s, w]) => lock([[s * 0.0105, -0.084, 0.059], [s * 0.0125, -0.107, 0.0725 + (s && abs(s) < 1 ? 0.004 : 0)], [s * 0.015, -0.127, 0.079], [s * 0.022, -0.153 + (s === 0 ? 0.018 : 0), 0.0875]], [0.0085, w, w * 0.75, 0.0008], F, 0.8, 6)));
  lay('hair', 'head', 'hair', place(join(locks, beard), HEAD), { ao: 0.08 });
  add('brows', 'brow', 'hair', inHead(union(sweep([[0.009, 0.025, 0.0845], [0.024, 0.0355, 0.0845], [0.044, 0.0415, 0.075], [0.067, 0.029, 0.047]], { r: [0.0042, 0.0062, 0.0052, 0.0014], flat: 0.8 }), sweep([[-0.008, 0.0215, 0.085], [-0.024, 0.0275, 0.0855], [-0.044, 0.0335, 0.0755], [-0.066, 0.026, 0.049]], { r: [0.0045, 0.0062, 0.005, 0.0014], flat: 0.8 })).displace((x, y, z) => 0.0007 * sin(abs(x) * 620 - y * 420), 0.001)), 0.002, T(330), { ao: 0.04 });
  // upper lids: domes that turn about the line through both eyes
  add('lids', 'lids', 'face', inHead(sphere(0.0222).keep(halfSpace([0, -1, 0.0], [0, 0.0042, 0]), 0.002).cut(sphere(0.0184), 0.0005).at(...eyeC).mirrorX()), 0.0017, T(360), { ao: 0.02, edge: 0.004 });

  // ================= mitre: tall lancet with one steep cleft, enamel inside the cut
  const my0 = 0.052, crown = lathe(H
    ? [[0, my0], ...spline([[0.084, my0], [0.0885, 0.09], [0.1, 0.15], [0.1085, 0.215], [0.106, 0.28], [0.092, 0.35], [0.066, 0.425], [0.036, 0.49], [0.013, 0.528]], 6), [0, 0.532]]
    : [[0, my0], ...spline([[0.084, my0], [0.09, 0.09], [0.106, 0.15], [0.117, 0.205], [0.112, 0.265], [0.088, 0.34], [0.058, 0.42], [0.031, 0.49], [0.012, 0.53]], 6), [0, 0.534]], 0.003).scale(1, 1, 1.06);
  const yaw = 0.42, dir = H ? 0.62 : 0.5, ax = 0.034, ay = 0.228, open = 0.16; // the cut runs up and out towards the staff side
  const wedge = extrude([[ax + 0.0045, ay - 0.006], [ax - 0.0045, ay - 0.006], [ax - sin(dir + open) * 0.42, ay + cos(dir + open) * 0.42], [ax - sin(dir - open) * 0.42, ay + cos(dir - open) * 0.42]], 0.6, 0.004).rot(0, yaw, 0);
  const ribs = H ? (x, y, z) => 0.0007 * gouges(x, y, z, 14, 8) : (x, y, z) => 0.0032 * abs(sin(atan2(x, z) * 6)) * hump(y, 0.1, 0.22, 0.46) + 0.0006 * gouges(x, y, z, 14, 8);
  const crownF = crown.displace(ribs, 0.004), crownCut = crownF.cut(wedge, 0.003).cut(ellipsoid(0.079, 0.075, 0.086).at(0, 0.04, -0.004), 0.002);
  add('mitre', 'mitre', 'body', inHead(crownCut), 0.0042, [1500, 420, H ? 254 : 222], { focus: [{ at: rv(HEAD, [-0.02, 0.33, 0]), r: 0.13, w: 2 }] });

  // metalwork: circlet, straps front and back, piping along the cut, finial
  const cyaw = cos(yaw), syaw = sin(yaw), back2 = (u, v, w) => [cyaw * u + syaw * w, v, -syaw * u + cyaw * w];
  const cross = (u, v) => { let a = null, b = null; for (let i = 0; i <= 160; i++) { const w = 0.16 - i * 0.002, p = back2(u, v, w); if (crownF.f(...p) < 0) { a ??= w; b = w; } } return a === null ? null : [a, b]; };
  const frontP = [], backP = [], rim = (s, n) => { const o = []; for (let i = 0; i <= n; i++) { const l = Math.pow(i / n, 1.0) * 0.36, u = ax + s * -0.0045 * -1 - sin(dir - s * open) * l, v = ay - 0.004 + cos(dir - s * open) * l; o.push([u, v]); } return o; };
  for (const [u, v] of [...rim(1, 110).reverse(), ...rim(-1, 110)]) { const c = cross(u, v); if (c) { frontP.push(back2(u, v, c[0])); backP.push(back2(u, v, c[1])); } }
  const thinOut = (P, k = 4) => P.filter((_, i) => i % k === 0 || i === P.length - 1), upOf = (P) => P.map(([x, y, z]) => [x, 0.3 * (y - 0.2), z]);
  const ringP = [...thinOut(frontP), ...thinOut(backP).reverse()], piping = tube(ringP, { r: 0.0056, sides: 5, up: upOf(ringP), closed: true });
  { // enamel lining: two flat walls meeting in the root of the cut, just proud of the wood
    const F = thinOut(frontP, 6), Bk = thinOut(backP, 6), mid = back2(ax - sin(dir) * 0.3, ay + cos(dir) * 0.3, 0); // towards the middle of the opening
    const flat = F.map((f, i) => { const q = [0, 1, 2].map((k) => (f[k] + Bk[i][k]) / 2), n = [mid[0] - q[0], mid[1] - q[1], mid[2] - q[2]], ex = back2(0, 0, 1), a = F[max(0, i - 1)], b = F[min(F.length - 1, i + 1)], ta = back2(0, 0, 0).map((_, k) => (b[k] - a[k])); let m = [ta[1] * ex[2] - ta[2] * ex[1], ta[2] * ex[0] - ta[0] * ex[2], ta[0] * ex[1] - ta[1] * ex[0]]; const l = hypot(...m) || 1; m = m.map((v) => v / l); return m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0 ? m.map((v) => -v) : m; });
    const s = sheet(F.length, 4, (i, j) => [0, 1, 2].map((k) => lerp(F[i][k], Bk[i][k], 0.01 + 0.98 * j / 3) + flat[i][k] * 0.0045 + HEAD[k])), v = (i) => [s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]], [a, b, c] = [v(s.idx[0]), v(s.idx[1]), v(s.idx[2])], u = b.map((q, k) => q - a[k]), w = c.map((q, k) => q - a[k]);
    if ((u[1] * w[2] - u[2] * w[1]) * flat[0][0] + (u[2] * w[0] - u[0] * w[2]) * flat[0][1] + (u[0] * w[1] - u[1] * w[0]) * flat[0][2] < 0) for (let i = 0; i < s.idx.length; i += 3) [s.idx[i], s.idx[i + 1]] = [s.idx[i + 1], s.idx[i]];
    lay('cleft', 'mitre', 'enamel', s, { ao: 0.1 });
  }
  const faceZ = (y, s) => { let z = 0.2; for (let i = 0; i < 80; i++) { const d = crownF.f(0, y, s * z); if (d < 2e-4) break; z -= d * 0.7; } return s * z; };
  const wedgeAt = (y, s) => wedge.f(0, y, faceZ(y, s)), straps = [1, -1].flatMap((s) => { const runs = [[]]; for (let i = 0; i <= 40; i++) { const y = lerp(0.084, 0.505, i / 40); if (wedgeAt(y, s) < 0.004) { if (runs.at(-1).length) runs.push([]); } else runs.at(-1).push([0, y, faceZ(y, s)]); } return runs.filter((q) => q.length > 3).map((q) => { const P = q.filter((_, i) => i % 3 === 0 || i === q.length - 1); return tube(P, { cols: [P.length, P.length, 3], r: (t) => lerp(0.0135, 0.0088, (lerp(P[0][1], P.at(-1)[1], t) - 0.08) / 0.42), flat: 0.34, sides: 5, up: [0, 0, s], open: true }); }); });
  const loz = [1, -1].flatMap((s) => [0.115, 0.148, 0.181, 0.214, 0.247].filter((y) => wedgeAt(y, s) > 0.018).map((y) => { const z = faceZ(y, s), k = (faceZ(y + 0.01, s) - faceZ(y - 0.01, s)) / 0.02; return place(nail(0.0082, 0.013, 0.0062), [0, y, z + s * 0.004], [-Math.atan(s * k), s < 0 ? PI : 0, 0]); }));
  const oval = (m) => { const p = Float64Array.from(m.p); for (let i = 2; i < p.length; i += 3) p[i] *= 1.06; return { p, idx: m.idx }; };
  const circlet = oval(turn([[0.083, 0.051], [0.0895, 0.0505], [0.0925, 0.053], [0.0922, 0.0565], [0.0896, 0.0595], [0.0904, 0.079], [0.0932, 0.0815], [0.0932, 0.0855], [0.09, 0.0885], [0.084, 0.088]], 38));
  const studs = []; for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; if (i % 5 === 0) continue; studs.push(place(dome(0.0056, 0.0046, 7), [sin(a) * 0.0898, 0.069, cos(a) * 0.0952], [0, a, 0])); }
  // compass stars laid onto the curved sides: the star is measured in surface coordinates, so it hugs the wood
  const onCrown = (s, u, v, w) => { const y = 0.165 + v; let x = 0.2; for (let i = 0; i < 90; i++) { const d = crownF.f(x, y, u); if (d < 2e-4) break; x -= d * 0.7; } return [s * (x + w), y, -s * u]; };
  const wrap = (m, s) => { const p = []; for (let i = 0; i < m.p.length; i += 3) p.push(...onCrown(s, m.p[i], m.p[i + 1], m.p[i + 2] + 0.0014)); return { p: Float64Array.from(p), idx: m.idx }; };
  const hoop2 = (s, R) => { const P = [], U = []; for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; P.push(onCrown(s, sin(a) * R, cos(a) * R, 0.0003)); U.push([s, 0, 0]); } return tube(P, { r: 0.0026, sides: 3, up: U, closed: true, open: true }); };
  const finial = turn(H ? [[0.0125, 0.521], [0.0135, 0.527], [0.0072, 0.531], [0.0076, 0.534], [0.0118, 0.5405], [0.0105, 0.548], [0.0045, 0.553], [0.0003, 0.5542]] : [[0.0125, 0.519], [0.0138, 0.526], [0.0062, 0.531], [0.0098, 0.537], [0.0055, 0.547], [0.0003, 0.5585]], 12);
  lay('mitreMetal', 'mitre', 'metal', place(join(piping, circlet, finial, Lx2 ? straps : [], Lx1 ? studs : []), HEAD), { ao: 0.05 });
  if (Lx2) lay('mitreNails', 'mitre', 'metal', place(join(loz), HEAD), { crease: 20 });
  if (Lx2) lay('mitreStars', 'mitre', 'metal', place(join([1, -1].map((s) => wrap(spike(8, [0.0385, 0.0225], 0.0085, 0.0075), s))), HEAD), { crease: 20, ao: 0.04 });
  if (Lx2) lay('mitreHoops', 'mitre', 'metal', place(join([1, -1].map((s) => hoop2(s, 0.0275))), HEAD));
  add('mitreGems', 'mitre', 'gem', inHead(union(...[0, 1, 2, 3].map((i) => ellipsoid(0.0072, 0.0092, 0.0055).rot(0, i * PI / 2, 0).at(sin(i * PI / 2) * 0.0935, 0.069, cos(i * PI / 2) * 0.0995)))), 0.0022, T(200), { ao: 0.02 });
  // the two ribbons at the back
  const rp = H ? [[0.026, 0.07, -0.094], [0.03, 0.03, -0.108], [0.034, -0.03, -0.121], [0.04, -0.09, -0.142], [0.043, -0.135, -0.164]] : [[0.026, 0.07, -0.094], [0.032, 0.035, -0.138], [0.037, -0.01, -0.163], [0.042, -0.08, -0.169], [0.046, -0.15, -0.18]];
  lay('ribbons', 'mitre', 'cloth', place(join([1, -1].map((s) => tube(spline(rp.map((p) => [s * p[0], p[1], p[2]]), 3), { r: (t) => lerp(0.0145, 0.0208, t) * 1.05, flat: 0.17, sides: 6, up: [0, 0.25, 1] }))), HEAD), { ao: 0.09 });
  const re = rp[4], drops = [1, -1].flatMap((s) => [box(0.043, 0.009, 0.0125, 0.002).rot(-0.45, 0, 0).at(s * re[0], re[1] - 0.004, re[2] - 0.001), ...[-2, -1, 0, 1, 2].map((i) => roundCone([s * re[0] + i * 0.0085, re[1] - 0.007, re[2] - 0.002], [s * re[0] + i * 0.0088, re[1] - 0.032, re[2] - 0.008], 0.0025, 0.0042))]);
  add('ribbonEnds', 'mitre', 'metal', inHead(union(...drops)), 0.0026, T(300), { ao: 0.05 });

  // ================= arms: wide sleeves from the elbow, long fingers
  const wristR = [GRIP[0] + 0.036, GRIP[1] - 0.024, GRIP[2] - 0.05], wristL = H ? [0.196, 0.792, 0.176] : [0.226, 0.835, 0.168];
  const sleeve = (E, W, drop, seed) => {
    const d = [W[0] - E[0], W[1] - E[1], W[2] - E[2]], l = hypot(...d), u = d.map((v) => v / l), hl = hypot(u[0], u[2]), h = [u[2] / hl, 0, -u[0] / hl], v = [h[2] * u[1] - h[1] * u[2], h[0] * u[2] - h[2] * u[0], h[1] * u[0] - h[0] * u[1]].map((q, _, A) => (A[1] < 0 ? -q : q));
    const loc = (x, y, z) => { const q = [x - E[0], y - E[1], z - E[2]], D = (w) => q[0] * w[0] + q[1] * w[1] + q[2] * w[2]; return [D(h), D(v), D(u) / l]; }, world = (a, b, t) => [0, 1, 2].map((i) => E[i] + h[i] * a + v[i] * b + u[i] * t * l);
    // oval section: the underside drops away towards the hand, so the cloth hangs open below the wrist
    const sec = (t) => { const g = Math.pow(smoothstep(0.02, 1.0, t), 1.25), top = lerp(0.036, 0.031, clamp01(t)), bot = 0.034 + drop * g; return { rx: 0.036 - 0.003 * g, ry: (top + bot) / 2, c: (top - bot) / 2 }; };
    const end = (b) => 0.93 + b * 1.6, oval = (off) => (x, y, z) => { const [a, b, t] = loc(x, y, z), s = sec(t), X = a / (s.rx - off), Y = (b - s.c) / (s.ry - off), k0 = hypot(X, Y), k1 = hypot(X / (s.rx - off), Y / (s.ry - off)); return k1 < 1e-6 ? -s.rx : k0 * (k0 - 1) / k1; };
    const B = [E[0] - 0.2, E[1] - 0.2, E[2] - 0.2, E[0] + 0.2, E[1] + 0.2, E[2] + 0.25];
    const fold = (x, y, z) => { const [a, b, t] = loc(x, y, z), s = sec(t); return 0.0034 * smoothstep(0.1, 0.7, t) * sin(atan2(a, b - s.c) * 7 + t * 5 + 1.5 * noise3(x * 14, y * 14, z * 14, seed)); };
    const outer = shape((x, y, z) => { const [, b, t] = loc(x, y, z); return max(oval(0)(x, y, z) - fold(x, y, z), (t - end(b)) * l * 0.7, (-0.12 - t) * l); }, B), hollow = shape((x, y, z) => { const [, , t] = loc(x, y, z); return max(oval(0.0115)(x, y, z) - fold(x, y, z), (0.42 - t) * l); }, B);
    const rimP = []; for (let i = 0; i < 30; i++) { const w = i / 30 * TAU; let t = 0.93, p = null; for (let k = 0; k < 8; k++) { const s = sec(t), a = sin(w) * (s.rx - 0.003), b = s.c + cos(w) * (s.ry - 0.003); t = end(b); p = world(a, b, t); } rimP.push(p); }
    return { solid: outer.cut(hollow, 0.002), cuff: tube(rimP, { r: 0.0054, sides: 5, up: u, closed: true }), under: roundCone(world(0, 0, 0.4), world(0, 0, 1.0), 0.0235, 0.0205).displace((x, y, z) => 0.0014 * sin(loc(x, y, z)[2] * l * 420), 0.002) };
  };
  /** Fist around a pole through c along +y, arm arriving from direction (ax, az). side -1 mirrors the finger direction. */
  const fist = (c, arm, pole, side, tilt) => {
    const a0 = atan2(arm[0], arm[1]), F = [], ring = (a, R, y) => [sin(a) * R, y, cos(a) * R];
    for (let i = 0; i < 4; i++) { const y = 0.029 - i * 0.0185, R = pole + 0.0095, rr = 0.0099 - (i === 3 ? 0.0012 : 0) - (i === 0 ? 0.0004 : 0), end = 3.7 - (i === 3 ? 0.35 : 0) - (i === 0 ? 0.25 : 0), P = [], n = 9; for (let k = 0; k <= n; k++) { const t = k / n, a = a0 + side * (0.75 + t * end); P.push(ring(a, R + (k === 0 ? 0.004 : 0) + 0.0018 * (1 - abs(sin(t * PI * 1.5))), y - 0.003 * t)); } F.push(sweep(P, { r: (t) => rr * (1 - 0.2 * t) * (1 + 0.085 * cos(t * PI * 5)), per: 2 })); }
    const palm = smoothUnion(0.016, ellipsoid(0.016, 0.036, 0.024).rot(0, a0 + side * 0.55, 0).at(...ring(a0 + side * 0.3, pole + 0.015, 0.002)), roundCone(ring(a0, pole + 0.018, -0.002), [arm[0] * 1.02, arm[2], arm[1] * 1.02], 0.0195, 0.0165));
    const thumb = sweep([ring(a0 - side * 0.2, pole + 0.017, 0.012), ring(a0 - side * 0.95, pole + 0.014, 0.03), ring(a0 - side * 1.8, pole + 0.0105, 0.036), ring(a0 - side * 2.5, pole + 0.009, 0.037)], { r: [0.0125, 0.0112, 0.0098, 0.0078] });
    const nails = [];
    return smoothUnion(0.0035, smoothUnion(0.007, palm, thumb), ...F, ...nails).cut(cylinder(pole - 0.001, 0.3, 0.001), 0.001).rot(...tilt).at(...c);
  };
  const armR = sleeve(ELBOW_R, wristR, 0.085, 1);
  const handR = fist(GRIP, [wristR[0] - GRIP[0], wristR[2] - GRIP[2], wristR[1] - GRIP[1]], 0.0125, -1, [0, 0, 0]);
  const armTris = [850, 195, 122];
  add('sleeveR', 'armR', 'body', armR.solid, 0.0042, [850, 195, 78]); if (Lx2) lay('cuffR', 'armR', 'metal', armR.cuff); add('underR', 'armR', 'cloth', armR.under, 0.0045, T(90));
  add('handR', 'armR', 'face', handR, 0.0027, [960, 222, 66], { ao: 0.05, edge: 0.008 });

  const armL = sleeve(ELBOW_L, wristL, 0.085, 2);
  add('sleeveL', 'armL', 'body', armL.solid, 0.0042, armTris); if (Lx2) lay('cuffL', 'armL', 'metal', armL.cuff); add('underL', 'armL', 'cloth', armL.under, 0.0045, T(90));
  if (H) {
    // book: boards, rounded spine, page block, corner pieces, clasp. Local: cover faces +z, spine at -x.
    const B = [0.095, 0.8, 0.232], rotB = [-0.18, 0.12, 0.13], W = 0.104, Hh = 0.142, D = 0.036, put = (s) => s.rot(...rotB).at(...B), set = (m) => place(m, B, rotB);
    const spineArc = (g) => Array.from({ length: [9, 6, 4][L] }, (_, i, ) => { const a = PI / 2 + i / [8, 5, 3][L] * PI; return [-W / 2 + 0.003 + cos(a) * (0.011 + g), sin(a) * (D / 2 + g * 0.6)]; }).reverse();
    lay('book', 'armL', 'leather', set(join([1, -1].map((s) => [place(block(W, Hh, 0.0062, 0.0014), [0, 0, s * (D / 2 - 0.003)]), Lx1 ? place(block(W - 0.03, Hh - 0.03, 0.003, 0.0012), [0.003, 0, s * (D / 2 + 0.0008)]) : []]), prism(spineArc(0), -Hh / 2 + 0.001, Hh / 2 - 0.001), !Lx1 ? [] : [-0.048, -0.016, 0.016, 0.048].map((y) => prism(spineArc(0.0024), y - 0.0032, y + 0.0032)))), { crease: 34, ao: 0.08 });
    lay('pages', 'armL', 'pageEdges', set(block(W - 0.008, Hh - 0.012, D - 0.01, 0.0005)), { crease: 34 });
    const tri = (sx, sy) => { const x = sx * (W / 2 + 0.0016), y = sy * (Hh / 2 + 0.0016), o = [[x, y], [x - sx * 0.027, y], [x, y - sy * 0.027]]; return sx * sy > 0 ? o.reverse() : o; }, flatZ = (m, z) => place(m, [0, 0, z], [PI / 2, 0, 0]);
    if (Lx2) lay('bookMetal', 'armL', 'metal', set(join([1, -1].flatMap((sx) => [1, -1].map((sy) => flatZ(prism(tri(sx, -sy), -0.0045, 0.0045), D / 2 - 0.0026))), (Lx1 ? [0.034, -0.034] : [0.034]).map((y) => [place(block(0.034, 0.011, 0.0035, 0.0009), [W / 2 - 0.013, y, D / 2 + 0.0015]), place(block(0.0036, 0.011, D + 0.003, 0.0009), [W / 2 + 0.003, y, 0])]), flatZ(turn([[0.0205, -0.001], [0.0205, 0.002], [0.0185, 0.0036], [0.0165, 0.0028], [0.0003, 0.0028]], 20), D / 2 + 0.0016), place(spike(8, [0.0172, 0.0115], 0.0052, 0.0052), [0, 0, D / 2 + 0.0042]))), { crease: 34 });
    // hand: palm along the fore edge, four fingers across the front cover
    const q = (x, y, z) => [x, y, z], fz = D / 2 + 0.0085, fingers = [0, 1, 2, 3].map((i) => { const y = 0.012 - i * 0.0195, len = [0.05, 0.06, 0.056, 0.042][i]; return sweep([q(W / 2 + 0.013, y * 0.9, -0.002), q(W / 2 + 0.012, y, D / 2 + 0.004), q(W / 2 - 0.006, y + 0.001, fz + 0.0035), q(W / 2 - len * 0.62, y + 0.004, fz + 0.002), q(W / 2 - len, y + 0.007, fz - 0.001)], { r: (t) => 0.0098 * (1 - 0.24 * t) * (1 + 0.08 * cos(t * PI * 5)) }); });
    const thumb = sweep([q(W / 2 + 0.015, 0.014, -0.006), q(W / 2 + 0.01, 0.036, -D / 2 - 0.004), q(W / 2 - 0.018, 0.05, -D / 2 - 0.008)], { r: [0.0115, 0.0105, 0.0078] });
    add('handL', 'armL', 'face', smoothUnion(0.006, put(smoothUnion(0.004, smoothUnion(0.012, ellipsoid(0.0135, 0.037, 0.02).at(W / 2 + 0.0135, -0.014, -0.004), thumb), ...fingers)), roundCone([0.163, 0.79, 0.222], wristL, 0.017, 0.0175)), 0.0027, [960, 222, 66], { ao: 0.05, edge: 0.008 });
  } else {
    // rolled chart held like a baton: spiral ends, cap rings, ribbon tie
    const C = [0.205, 0.862, 0.226], rotC = [0.42, 0, -0.5], R = 0.0205, LEN = 0.262, set = (m) => place(m, C, rotC);
    // a sheet rolled two and a half times: one long spiral with thickness, so the open ends show the turns
    const turns = 2.6, nS = 41, th = 0.0011, spiral = (i, o) => { const u = i / (nS - 1), a = u * turns * TAU, l = lerp(0.0075, R, Math.pow(u, 0.85)) + o; return [sin(a) * l, cos(a) * l]; }, tele = (i) => 0.005 * (1 - i / (nS - 1));
    const wall = (o, flip) => sheet(nS, 2, (i, j) => { const [x, z] = spiral(i, o); return [x, (j ? 1 : -1) * LEN / 2 + tele(i), z]; }, { flip }), rim = (s) => sheet(nS, 2, (i, j) => { const [x, z] = spiral(i, j ? th : -th); return [x, s * LEN / 2 + tele(i), z]; }, { flip: s > 0 }), end = sheet(2, 2, (i, j) => { const [x, z] = spiral(nS - 1, i ? th : -th); return [x, (j ? 1 : -1) * LEN / 2, z]; });
    lay('chart', 'armL', 'parchment', set(join(wall(th, false), wall(-th, true), rim(1), rim(-1), end)), { crease: 40, ao: 0.03 });
    if (Lx2) lay('chartBand', 'armL', 'metal', set(join([-0.092, 0.092].map((y) => turn([[R + 0.001, y - 0.0068], [R + 0.0042, y - 0.0055], [R + 0.0032, y - 0.002], [R + 0.0032, y + 0.002], [R + 0.0042, y + 0.0055], [R + 0.001, y + 0.0068]], 18)))));
    add('handL', 'armL', 'face', smoothUnion(0.006, fist(C, [0.036, -0.044, -0.01], R - 0.002, 1, rotC), roundCone([C[0] + 0.024, C[1] - 0.016, C[2] - 0.034], wristL, 0.0165, 0.0175)), 0.0027, [960, 222, 66], { ao: 0.05, edge: 0.008 });
  }

  // ================= staff, upright in the right fist
  const S = (s) => s.at(...STAFF), foot = 0.135;
  lay('shaft', 'staff', 'trim', place(turn([[0.0116, foot + 0.05], [0.0122, 0.45], [0.0125, 0.7], [0.0125, 0.9], [0.0118, 1.05], [0.0115, 1.2]], 10), STAFF));
  const ferrule = turn([[0.0003, foot], [0.0112, foot], [0.0172, foot + 0.007], [0.0172, foot + 0.022], [0.0135, foot + 0.027], [0.0145, foot + 0.05], [0.0167, foot + 0.054], [0.0122, foot + 0.061]], 12);
  const knop = (y, s = 1) => turn([[0.0122, y - 0.029 * s], [0.0178, y - 0.025 * s], [0.0172, y - 0.019 * s], [0.0138, y - 0.0155 * s], [0.0242 * s, y - 0.002 * s], [0.0242 * s, y + 0.002 * s], [0.0138, y + 0.0155 * s], [0.0172, y + 0.019 * s], [0.0178, y + 0.025 * s], [0.0122, y + 0.03 * s]], 12);
  lay('fittings', 'staff', 'metal', place(join(ferrule, knop(1.165, 1.1), Lx2 ? knop(0.7, 0.62) : []), STAFF), { crease: 50 });
  if (H) {
    // crook: a tapering coil with an octagonal section, small leaves on its back
    const P = [[0, 1.19, 0]], cx = 0.052, cy = 1.335, R0 = 0.07; P.push([-0.004, 1.235, 0], [-0.014, 1.285, 0]); for (let i = 0; i <= 17; i++) { const a = PI + 0.25 - i * 0.43, R = R0 * Math.pow(0.915, i) ; P.push([cx + cos(a) * R, cy + sin(a) * R, 0]); }
    const crook = sweep(P, { r: (t) => lerp(0.0135, 0.0062, smoothstep(0.1, 1, t)), flat: 0.78, up: [0, 0, 1], per: 4 }), leaf = [], Ra = (a) => R0 * Math.pow(0.915, (PI + 0.25 - a) / 0.43); for (let i = 0; i < 6; i++) { const a = PI - 0.05 - i * 0.52, on = (q, o) => [cx + cos(q) * (Ra(q) + o), cy + sin(q) * (Ra(q) + o), 0]; leaf.push(sweep([on(a, 0.004), on(a - 0.2, 0.0125), on(a - 0.4, 0.0165), on(a - 0.5, 0.0245)], { r: [0.0065, 0.0066, 0.0048, 0.001], flat: 0.7, up: [0, 0, 1] })); }
    const end = P[P.length - 1], ro2 = (s) => S(s.rot(0, 0.3, 0));
    add('staffMetal', 'staff', 'metal', ro2(smoothUnion(0.004, crook, ...leaf)), 0.003, T(1300), { ao: 0.06 });
    add('staffGem', 'staff', 'gem', ro2(sphere(0.0165).at(end[0] - 0.001, end[1], 0)), 0.003, T(120), { ao: 0.03 });
  } else {
    // armillary: meridian and horizon rings, tilted ecliptic band, a small globe, a pointer above
    const c = [0, 1.318, 0], hoop = (R, w, t, ...rt) => place(L ? turn0([[R - t, -w / 2], [R + t, -w / 2], [R + t, w / 2], [R - t, w / 2], [R - t, -w / 2]].filter((_, i) => Lx2 || i !== 2), L > 1 ? 9 : 14) : turn([[R - t, -w / 2], [R - t + 0.0004, -w / 2], [R + t, -w / 2 + 0.0008], [R + t, w / 2 - 0.0008], [R + t - 0.0004, w / 2], [R - t, w / 2], [R - t, 0], [R - t, -w / 2]], 32), c, rt);
    lay('sphere', 'staff', 'metal', place(join(hoop(0.083, 0.012, 0.0034, PI / 2, 0.55, 0), hoop(0.0755, 0.011, 0.003, PI / 2, 0.55 + PI / 2, 0), Lx2 ? hoop(0.0765, 0.0175, 0.003, 0.42, 0, 0.1) : [], turn([[0.0034, 1.232], [0.0034, 1.4]], 6),
      turn([[0.0008, 1.397], [0.0108, 1.4], [0.0126, 1.406], [0.006, 1.412], [0.0096, 1.42], [0.0042, 1.446], [0.0003, 1.468]], 10), turn([[0.0145, 1.19], [0.011, 1.205], [0.0125, 1.222], [0.0178, 1.23], [0.0125, 1.239], [0.0003, 1.241]], 10)), STAFF), { crease: 45, ao: 0.04 });
    add('staffGem', 'staff', 'gem', S(sphere(0.0225).at(...c)), 0.003, T(150), { ao: 0.03 });
  }
  return parts;
}

// A child process bakes one part: it needs the sculpted shapes (level 0, for occlusion) and its own level only.
const mine = process.argv.find((a) => a.startsWith('--__part='))?.match(/_(\d)$/)?.[1], levels = process.argv.some((a) => a.startsWith('--__part=')) ? [...new Set([0, +(mine ?? 0)])] : [0, 1, 2];
for (const court of ['hearth', 'tide']) { await bake({
  out: 'bishop', name: `bishop-${court}`, parts: levels.flatMap((l) => recipe(court, l)),
  pivots: {
    body: [0, 0, 0], hips: { at: HIPS, parent: 'body' }, torso: { at: TORSO, parent: 'hips' }, head: { at: NECK, parent: 'torso' },
    mitre: { at: NECK, parent: 'head' }, brow: { at: HEAD, parent: 'head' }, lids: { at: rv(HEAD, [0, eyeC[1], eyeC[2]]), parent: 'head' },
    armR: { at: ELBOW_R, parent: 'torso' }, staff: { at: GRIP, parent: 'armR' }, armL: { at: ELBOW_L, parent: 'torso' },
  },
  anchors: { staffFoot: { at: [STAFF[0], 0.135, STAFF[2]], pivot: 'staff' }, eyes: { at: rv(HEAD, [0, eyeC[1], 0.08]), pivot: 'head' } },
});
  if (!process.argv.some((a) => a.startsWith('--__part='))) for (const l of [0, 1, 2]) dropOtherLevels(fileURLToPath(new URL(`../../assets/bishop/bishop-${court}.lod${l}.vcm`, import.meta.url)), l);
}

/** Each file only needs its own level of the laid-out parts. The others stay in the list as one empty triangle, so every file names the same parts. */
function dropOtherLevels(file, l) {
  if (!existsSync(file)) return; const b = readFileSync(file), jl = b.readUInt32LE(4), pad = (n) => (n + 3) & ~3, h = JSON.parse(b.subarray(8, 8 + jl)), base = 8 + pad(jl), bufs = []; let off = 0;
  const put = (at, bytes) => { const q = Buffer.alloc(pad(bytes)); b.copy(q, 0, base + at, base + at + bytes); bufs.push(q); const o = off; off += q.length; return o; };
  for (const p of h.parts) {
    if (/_\d$/.test(p.name) && !p.name.endsWith(`_${l}`)) { p.verts = 3; p.count = 3; p.wide = false; p.pos = put(p.pos, 24); p.nrm = put(p.nrm, 12); p.bake = put(p.bake, 12); p.idx = off; bufs.push(Buffer.alloc(8)); off += 8; }
    else { p.pos = put(p.pos, p.verts * 8); p.nrm = put(p.nrm, p.verts * 4); p.bake = put(p.bake, p.verts * 4); p.idx = put(p.idx, p.count * (p.wide ? 4 : 2)); }
  }
  const j = Buffer.from(JSON.stringify(h)), head = Buffer.alloc(8); head.write('VCM1'); head.writeUInt32LE(j.length, 4); writeFileSync(file, Buffer.concat([head, j, Buffer.alloc(pad(j.length) - j.length), ...bufs]));
}
